import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Every entry point that boots AppModule either imports the no-workers guard
 * first (the CLIs), or keeps its own worker settings (the API server and the
 * worker). Modules read the worker variables when their files load, so the
 * guard must be the first import. No other test loads these files, so this one
 * reads their source. It looks for entry points in every folder under src and in
 * the apps/api root, so a new CLI is checked wherever it is placed.
 */

const GUARD = /^import '(\.\/|\.\/src\/)cli-no-workers';$/;
const SERVICE_ENTRYPOINTS = ['main.ts', 'worker.ts'];
// Left out of the guard on purpose: its processor is registered only outside the
// api container, so the api container refuses to run it.
const UNGUARDED = ['backfill-targeted-listings.cli.ts'];
// Matches create and createApplicationContext, with generics and line breaks.
const BOOTS_APP =
  /NestFactory\s*\.\s*create(ApplicationContext)?\s*(<[^>]*>)?\s*\(/;
const SRC = __dirname;
const API = join(__dirname, '..');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      return name === 'node_modules' ? [] : sourceFiles(path);
    }
    return name.endsWith('.ts') && !name.endsWith('.spec.ts') ? [path] : [];
  });
}

function firstImport(path: string): string | undefined {
  return readFileSync(path, 'utf8').match(/^import [^\r\n]*/m)?.[0];
}

const bootsApp = (path: string): boolean =>
  BOOTS_APP.test(readFileSync(path, 'utf8'));

const apiRootFiles = readdirSync(API)
  .filter((name) => name.endsWith('.ts') && !name.endsWith('.spec.ts'))
  .map((name) => join(API, name));

const entries = [...sourceFiles(SRC), ...apiRootFiles].filter(bootsApp);

describe('entry points that boot AppModule', () => {
  it('finds the CLIs and the two service entry points', () => {
    expect(entries.length).toBeGreaterThanOrEqual(20);
  });

  it('matches the create forms a CLI could use', () => {
    expect(
      BOOTS_APP.test('NestFactory.createApplicationContext(AppModule)'),
    ).toBe(true);
    expect(
      BOOTS_APP.test('NestFactory.create<INestApplication>(AppModule)'),
    ).toBe(true);
    expect(
      BOOTS_APP.test('NestFactory\n  .createApplicationContext(AppModule)'),
    ).toBe(true);
    expect(BOOTS_APP.test("const label = 'NestFactory is a class';")).toBe(
      false,
    );
  });

  it.each(entries.map((path) => [path.split(/[\\/]/).pop() ?? path, path]))(
    '%s',
    (name, path) => {
      if (SERVICE_ENTRYPOINTS.includes(name) || UNGUARDED.includes(name)) {
        expect(firstImport(path)).not.toMatch(GUARD);
      } else {
        expect(firstImport(path)).toMatch(GUARD);
      }
    },
  );
});
