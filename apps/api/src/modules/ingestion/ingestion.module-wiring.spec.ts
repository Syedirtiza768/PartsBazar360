import 'reflect-metadata';

/** Nest stores a module's providers under this key. */
const PROVIDERS_KEY = 'providers';

/**
 * Whether IngestionModule registers IngestionProcessor under the given
 * environment. The module registry is isolated so the module's gate runs again.
 */
function registersProcessor(env: Record<string, string | undefined>): boolean {
  const saved = process.env;
  process.env = { ...saved, ...env };
  try {
    let registered = false;
    jest.isolateModules(() => {
      const { IngestionProcessor } = require('./ingestion.processor');
      const { IngestionModule } = require('./ingestion.module');
      const providers: unknown[] = Reflect.getMetadata(
        PROVIDERS_KEY,
        IngestionModule,
      );
      registered = providers.includes(IngestionProcessor);
    });
    return registered;
  } finally {
    process.env = saved;
  }
}

describe('IngestionModule', () => {
  it('registers the processor in a worker process', () => {
    expect(
      registersProcessor({
        RUN_INGESTION_WORKER: undefined,
        INGESTION_WORKER_IDLE: undefined,
      }),
    ).toBe(true);
  });

  it('registers no processor in the API container', () => {
    expect(
      registersProcessor({
        RUN_INGESTION_WORKER: '0',
        INGESTION_WORKER_IDLE: undefined,
      }),
    ).toBe(false);
  });

  it('registers the processor in a reconcile CLI, where its worker stays idle', () => {
    expect(
      registersProcessor({
        RUN_INGESTION_WORKER: '0',
        INGESTION_WORKER_IDLE: '1',
      }),
    ).toBe(true);
  });
});
