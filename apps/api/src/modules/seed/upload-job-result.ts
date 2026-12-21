/**
 * processUpload resolves normally when every row of a file is invalid, and its job then ends
 * FAILED. A seed has to check for that, or it records the file as imported. Returns the error
 * message for a FAILED job, or undefined.
 */
export function uploadFailure(
  job: { id: string; status: string } | null | undefined,
): string | undefined {
  return job?.status === 'FAILED'
    ? `upload job ${job.id} finished FAILED`
    : undefined;
}
