/**
 * What this process does with the BullMQ `ingestion` queue, decided from the
 * environment when the modules load:
 *
 * - API container (RUN_INGESTION_WORKER=0): the processor is not registered.
 * - Worker (the default): the processor is registered and consumes the queue.
 * - CLIs (INGESTION_WORKER_IDLE=1, set by cli-no-workers.ts): the processor is
 *   registered so the CLI can call it directly, but its worker never consumes
 *   the queue.
 */
export interface IngestionWorkerMode {
  /** Whether IngestionProcessor is registered with the Nest container. */
  registersProcessor: boolean;
  /** Whether the BullMQ worker starts consuming the queue when it is created. */
  consumesQueue: boolean;
}

export function ingestionWorkerMode(
  env: NodeJS.ProcessEnv = process.env,
): IngestionWorkerMode {
  const worker = env.RUN_INGESTION_WORKER !== '0';
  const idle = env.INGESTION_WORKER_IDLE === '1';
  return {
    registersProcessor: worker || idle,
    consumesQueue: worker && !idle,
  };
}
