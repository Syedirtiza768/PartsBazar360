import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Every entry point that boots AppModule either imports the no-workers guard
 * first (the CLIs), or keeps its own worker settings (the API server and the
 * worker). Modules read the worker variables when their files load, so the
 * guard must be the first import. No other test loads these files, so this one
 * reads their source, and it finds the entry points itself, so a new CLI is
 * covered without a change here.
 */

const GUARD = /^import '(\.\/|\.\/src\/)cli-no-workers';$/;
const SERVICE_ENTRYPOINTS = ['main.ts', 'worker.ts'];
const SRC = __dirname;
const API = join(__dirname, '..');

function bootsApp(dir: string): string[] {
  return readdirSync(dir).filter((name) => {
    if (!name.endsWith('.ts') || name.endsWith('.spec.ts')) return false;
    const source = readFileSync(join(dir, name), 'utf8');
    return /NestFactory\.create(ApplicationContext)?\(/.test(source);
  });
}

function firstImport(path: string): string | undefined {
  return readFileSync(path, 'utf8').match(/^import [^\r\n]*/m)?.[0];
}

const entries = [
  ...bootsApp(SRC).map((name) => join(SRC, name)),
  ...bootsApp(API).map((name) => join(API, name)),
];

describe('entry points that boot AppModule', () => {
  it('finds the CLIs and the two service entry points', () => {
    expect(entries.length).toBeGreaterThanOrEqual(20);
  });

  it.each(entries.map((path) => [path.split(/[\\/]/).pop() ?? path, path]))(
    '%s',
    (name, path) => {
      if (SERVICE_ENTRYPOINTS.includes(name)) {
        expect(firstImport(path)).not.toMatch(GUARD);
      } else {
        expect(firstImport(path)).toMatch(GUARD);
      }
    },
  );
});
