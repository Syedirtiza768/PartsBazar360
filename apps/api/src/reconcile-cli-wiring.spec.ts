import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The reconcile CLIs load AppModule, and modules read the worker variables when
 * their files load. So the no-workers guard must be the first import of each
 * CLI. No other test loads these files, so this one reads their source.
 */
describe('reconcile CLIs', () => {
  it.each([
    'reconcile-realtrack-reports.cli.ts',
    'reconcile-active-listings.cli.ts',
  ])('%s imports the no-workers guard first', (file) => {
    const source = readFileSync(join(__dirname, file), 'utf8');
    const firstImport = source.match(/^import [^\r\n]*/m)?.[0];
    expect(firstImport).toBe("import './cli-no-workers';");
  });
});
