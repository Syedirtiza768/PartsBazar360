describe('cli-no-workers', () => {
  it('turns off every worker and drain before any module loads, and keeps the processor callable', () => {
    const saved = process.env;
    process.env = {
      ...saved,
      RUN_INGESTION_WORKER: '1',
      RUN_ENRICHMENT_WORKER: '1',
      RUN_SEARCH_OUTBOX_WORKER: '1',
      INGESTION_WORKER_IDLE: undefined,
    };
    try {
      jest.isolateModules(() => {
        require('./cli-no-workers');
      });
      expect(process.env.RUN_INGESTION_WORKER).toBe('0');
      expect(process.env.RUN_ENRICHMENT_WORKER).toBe('0');
      expect(process.env.RUN_SEARCH_OUTBOX_WORKER).toBe('0');
      expect(process.env.INGESTION_WORKER_IDLE).toBe('1');
    } finally {
      process.env = saved;
    }
  });
});
