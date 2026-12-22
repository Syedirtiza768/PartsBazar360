/**
 * Import this first in a CLI that runs AppModule and must not consume queued
 * jobs, such as the reconcile scripts. It turns off the ingestion, enrichment,
 * search outbox and bridge workers, which the API container also runs without.
 * It also sets INGESTION_WORKER_IDLE, which keeps the ingestion processor
 * callable while its queue consumer stays idle.
 *
 * Some modules read these variables when their files load and others when they
 * start. Either way this import must come before any other import.
 */
process.env.RUN_INGESTION_WORKER = '0';
process.env.RUN_ENRICHMENT_WORKER = '0';
process.env.RUN_SEARCH_OUTBOX_WORKER = '0';
process.env.INGESTION_WORKER_IDLE = '1';
