import 'reflect-metadata';

/** The key that @Processor stores its worker options under. */
const WORKER_METADATA = 'bullmq:worker_metadata';

/**
 * Loads the processor file with the given environment, so its decorator reads
 * that environment. The module registry is isolated so each load runs again.
 */
function loadProcessor(env: Record<string, string | undefined>): any {
  const saved = process.env;
  process.env = { ...saved, ...env };
  try {
    let processor: any;
    jest.isolateModules(() => {
      processor = require('./ingestion.processor').IngestionProcessor;
    });
    return processor;
  } finally {
    process.env = saved;
  }
}

describe('IngestionProcessor worker options', () => {
  it('lets its worker consume the queue in a worker process', () => {
    const processor = loadProcessor({
      RUN_INGESTION_WORKER: undefined,
      INGESTION_WORKER_IDLE: undefined,
    });
    expect(Reflect.getMetadata(WORKER_METADATA, processor)).toMatchObject({
      concurrency: 2,
      autorun: true,
    });
  });

  it('does not start its worker when a reconcile CLI calls it', () => {
    const processor = loadProcessor({
      RUN_INGESTION_WORKER: '0',
      INGESTION_WORKER_IDLE: '1',
    });
    expect(Reflect.getMetadata(WORKER_METADATA, processor)).toMatchObject({
      concurrency: 2,
      autorun: false,
    });
  });
});
