import { uploadFailure } from './upload-job-result';

describe('uploadFailure', () => {
  it('names the job when it finished FAILED', () => {
    expect(uploadFailure({ id: 'job1', status: 'FAILED' })).toBe(
      'upload job job1 finished FAILED',
    );
  });

  it.each(['COMPLETED', 'NEEDS_REVIEW', 'PREVIEW_READY', 'PROCESSING'])(
    'is undefined for a %s job',
    (status) => {
      expect(uploadFailure({ id: 'job1', status })).toBeUndefined();
    },
  );

  it('is undefined when there is no job', () => {
    expect(uploadFailure(null)).toBeUndefined();
    expect(uploadFailure(undefined)).toBeUndefined();
  });
});
