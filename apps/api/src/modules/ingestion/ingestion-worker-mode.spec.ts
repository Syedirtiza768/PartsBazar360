import { ingestionWorkerMode } from './ingestion-worker-mode';

describe('ingestionWorkerMode', () => {
  it('registers the processor and lets it consume the queue by default', () => {
    expect(ingestionWorkerMode({})).toEqual({
      registersProcessor: true,
      consumesQueue: true,
    });
    expect(ingestionWorkerMode({ RUN_INGESTION_WORKER: '1' })).toEqual({
      registersProcessor: true,
      consumesQueue: true,
    });
  });

  it('registers nothing in the API container', () => {
    expect(ingestionWorkerMode({ RUN_INGESTION_WORKER: '0' })).toEqual({
      registersProcessor: false,
      consumesQueue: false,
    });
  });

  it('keeps the processor for a CLI but never lets it consume the queue', () => {
    expect(ingestionWorkerMode({ INGESTION_WORKER_IDLE: '1' })).toEqual({
      registersProcessor: true,
      consumesQueue: false,
    });
    expect(
      ingestionWorkerMode({
        RUN_INGESTION_WORKER: '0',
        INGESTION_WORKER_IDLE: '1',
      }),
    ).toEqual({ registersProcessor: true, consumesQueue: false });
  });

  it('treats any other idle value as off', () => {
    expect(ingestionWorkerMode({ INGESTION_WORKER_IDLE: '0' })).toEqual({
      registersProcessor: true,
      consumesQueue: true,
    });
  });
});
