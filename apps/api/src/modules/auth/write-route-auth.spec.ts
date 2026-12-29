import { Global, INestApplication, Module } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { PrismaService } from '../../prisma.service';
import { EmailService } from '../email/email.service';
import { SendGridService } from '../email/sendgrid.service';
import { CostAnalysisService } from '../listing-pipeline/cost-analysis.service';
import { ListingPipelineModule } from '../listing-pipeline/listing-pipeline.module';
import { ListingPipelineService } from '../listing-pipeline/listing-pipeline.service';
import { SeoCatalogService } from '../seo/seo-catalog.service';
import { SeoHealthService } from '../seo/seo-health.service';
import { SeoSlugService } from '../seo/seo-slug.service';
import { SeoModule } from '../seo/seo.module';
import { SmsGlobalService } from '../sms/smsglobal.service';
import { AuthService } from './auth.service';

const prisma = {
  canonicalPart: {
    findUnique: jest.fn().mockResolvedValue({ seo: null }),
    update: jest.fn().mockResolvedValue({}),
  },
};

// Stands in for the app's global modules, so the real feature modules (and so
// their guard wiring) can be loaded without a database or mail provider.
@Global()
@Module({
  providers: [
    { provide: PrismaService, useValue: prisma },
    { provide: EmailService, useValue: {} },
    { provide: SendGridService, useValue: {} },
    { provide: SmsGlobalService, useValue: {} },
  ],
  exports: [PrismaService, EmailService, SendGridService, SmsGlobalService],
})
class StubGlobalsModule {}

const auth = {
  verifyToken: (token: string) => ({
    sub: 'u1',
    email: 'user@example.test',
    role: token,
  }),
};
const slugs = { regenerateSlug: jest.fn().mockResolvedValue({ slug: 'new' }) };
const catalog = {
  invalidate: jest.fn(),
  listTaxonomy: jest.fn().mockResolvedValue([]),
};
const health = { inspect: jest.fn().mockResolvedValue({}) };
const pipeline = { enrich: jest.fn().mockRejectedValue(new Error('stub')) };

const WRITE_ROUTES = [
  '/seo/parts/p1/overrides',
  '/seo/parts/p1/regenerate-slug',
  '/seo/cache/invalidate',
  '/listing-pipeline/enrich',
  '/listing-pipeline/validate',
];

const PUBLIC_ROUTES = [
  '/seo/taxonomy',
  '/seo/config',
  '/seo/parts/p1',
  '/listing-pipeline/models',
  '/listing-pipeline/schema',
];

describe('authorization on SEO and listing-pipeline write routes', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [StubGlobalsModule, SeoModule, ListingPipelineModule],
    })
      .overrideProvider(AuthService)
      .useValue(auth)
      .overrideProvider(SeoSlugService)
      .useValue(slugs)
      .overrideProvider(SeoCatalogService)
      .useValue(catalog)
      .overrideProvider(SeoHealthService)
      .useValue(health)
      .overrideProvider(ListingPipelineService)
      .useValue(pipeline)
      .overrideProvider(CostAnalysisService)
      .useValue({})
      .compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => jest.clearAllMocks());

  function expectNoSideEffects() {
    expect(prisma.canonicalPart.update).not.toHaveBeenCalled();
    expect(slugs.regenerateSlug).not.toHaveBeenCalled();
    expect(catalog.invalidate).not.toHaveBeenCalled();
    expect(pipeline.enrich).not.toHaveBeenCalled();
  }

  it.each(WRITE_ROUTES)('rejects an anonymous POST %s', async (route) => {
    await request(app.getHttpServer())
      .post(route)
      .send({ input: {} })
      .expect(401);
    expectNoSideEffects();
  });

  it.each(WRITE_ROUTES)('rejects a non-admin POST %s', async (route) => {
    await request(app.getHttpServer())
      .post(route)
      .set('Authorization', 'Bearer BUYER')
      .send({ input: {} })
      .expect(403);
    expectNoSideEffects();
  });

  it.each(WRITE_ROUTES)('lets an admin through to POST %s', async (route) => {
    const response = await request(app.getHttpServer())
      .post(route)
      .set('Authorization', 'Bearer ADMIN')
      .send({ input: {} });
    expect([401, 403, 404]).not.toContain(response.status);
  });

  it.each(PUBLIC_ROUTES)('keeps GET %s public', async (route) => {
    await request(app.getHttpServer()).get(route).expect(200);
  });
});
