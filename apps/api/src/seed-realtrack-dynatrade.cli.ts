/**
 * Re-run RealTrack (Salvage storeId + Blackline) only.
 * Also activates Superior REVIEW→ACTIVE where stock > 0.
 *
 * Dynatrade import is disabled unless SEED_INCLUDE_DYNATRADE=1 and SEED_DYNATRADE_FILE is set.
 *
 *   node dist/src/seed-realtrack-dynatrade.cli.js
 */
import './cli-no-workers';
import 'dotenv/config';
import fs from 'node:fs/promises';
import path from 'node:path';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { PrismaService } from './prisma.service';
import { MerchantUploadsService } from './modules/merchant/uploads.service';
import { IngestionProcessor } from './modules/ingestion/ingestion.processor';
import {
  MARKETPLACE_SELLERS,
  REALTRACK_MARKETPLACE_SELLERS,
} from './modules/seed/marketplace-sellers.config';
import { activateSuperiorInStockOffers } from './modules/seed/activate-superior-offers';
import { uploadFailure } from './modules/seed/upload-job-result';
import { MARKETPLACE_CURRENCY } from './modules/ingestion/listing-eligibility.util';
import { listingLimit } from './modules/seed/seed.config';

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn', 'log'],
  });
  const prisma = app.get(PrismaService);
  const uploads = app.get(MerchantUploadsService);
  const ingestion = app.get(IngestionProcessor);
  const report: any = {
    startedAt: new Date().toISOString(),
    ebaySources: [],
    spreadsheetSources: [],
    errors: [],
  };
  const reportPath = path.resolve(
    process.env.SEED_REPORT_PATH || 'seed-realtrack-dynatrade-report.json',
  );
  // Saved as the run goes, so a run killed mid-import still leaves its progress on disk.
  const saveReport = () =>
    fs.writeFile(reportPath, JSON.stringify(report, null, 2));
  // The file exists from the start of the run, so a run killed at once still leaves a report.
  await saveReport();

  try {
    report.activatedSuperior = await activateSuperiorInStockOffers(prisma);

    for (const store of REALTRACK_MARKETPLACE_SELLERS) {
      try {
        report.ebaySources.push(
          await ingestion.syncStoreComplete(
            store.storeId!,
            listingLimit(),
            store.storeSlug || undefined,
          ),
        );
        await saveReport();
      } catch (error) {
        report.errors.push({
          source: store.name,
          message: error instanceof Error ? error.message : String(error),
        });
        await saveReport();
      }
    }

    const dynatradePath = process.env.SEED_DYNATRADE_FILE;
    const includeDynatrade = process.env.SEED_INCLUDE_DYNATRADE === '1';
    if (includeDynatrade && dynatradePath) {
      try {
        const superior = await prisma.seller.findFirst({
          where: {
            OR: [
              { id: MARKETPLACE_SELLERS.superior.id },
              { name: MARKETPLACE_SELLERS.superior.name },
            ],
          },
        });
        if (!superior) throw new Error('Superior Auto Parts seller not found');
        const buffer = await fs.readFile(dynatradePath);
        // An earlier failed or interrupted job of this file is replaced by processUpload.
        const job = await uploads.processUpload(
          superior.id,
          path.basename(dynatradePath),
          buffer,
          {
            defaultPartSource: 'AFTERMARKET',
            defaultQualityTier: 'NEW',
            defaultCurrency:
              process.env.SEED_DYNATRADE_CURRENCY || MARKETPLACE_CURRENCY,
            // Wait for the rows: the activation below must see them.
            awaitCompletion: true,
          },
        );
        report.spreadsheetSources.push({
          file: path.basename(dynatradePath),
          seller: superior.name,
          jobId: job?.id,
          status: job?.status,
          report: job?.report,
        });
        const failure = uploadFailure(job);
        if (failure) throw new Error(failure);
        await saveReport();
        // The import has just written this job's status, so the sweep must not rewrite it.
        report.activatedSuperiorAfterDynatrade =
          await activateSuperiorInStockOffers(prisma, { sweepJobStatus: false });
      } catch (error) {
        report.errors.push({
          source: 'Dynatrade Stock List',
          message: error instanceof Error ? error.message : String(error),
        });
        await saveReport();
      }
    } else {
      report.spreadsheetSources.push({
        file: 'Dynatrade',
        skipped: true,
        reason: includeDynatrade
          ? 'SEED_DYNATRADE_FILE not set'
          : 'Dynatrade disabled (set SEED_INCLUDE_DYNATRADE=1 to import)',
      });
    }
  } finally {
    report.completedAt = new Date().toISOString();
    await saveReport();
    await app.close();
    console.log(JSON.stringify({ reportPath, ...report }, null, 2));
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
