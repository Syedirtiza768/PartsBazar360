/** One reviewed correction, as a line of the fix file. */
export type CatalogueFix =
  | {
      kind: 'condition';
      offerId: string;
      partId: string;
      before: Origin;
      after: Origin;
      evidence: string;
    }
  | { kind: 'description'; partId: string; condition: 'NEW'; evidence: string }
  | {
      kind: 'weight';
      partId: string;
      /** What the part held at the review. */
      before: number | null;
      /** The weight its RealTrack shipping policy states. */
      weightKg: number;
      evidence: string;
    }
  | {
      kind: 'photo';
      partId: string;
      photoUrl: string;
      reason: string;
      detail: string;
      /** DONOR_CAR labels the photo as the car the part came from. Default: BLOCKED. */
      status?: 'BLOCKED' | 'DONOR_CAR';
    };

export interface Origin {
  condition: string;
  partType: string;
  partSource: string;
}

/** The sentence an earlier import wrote on every Superior listing. */
const USED_SENTENCE = 'Condition: Used. Salvaged OEM part.';

/** The description with the used-part sentence corrected, or null if it has none. */
export function correctedDescription(
  description: string | null,
  partType: string,
): string | null {
  if (!description?.includes(USED_SENTENCE)) return null;
  return description
    .split(USED_SENTENCE)
    .join(
      partType === 'AFTERMARKET'
        ? 'Condition: New. Aftermarket part.'
        : 'Condition: New.',
    );
}

/** True when the row still holds what the review saw. */
export function unchanged(
  current: Record<string, unknown>,
  expected: Record<string, unknown>,
): boolean {
  return Object.entries(expected).every(
    ([key, value]) => (current[key] ?? null) === (value ?? null),
  );
}

/** Reads a fix file, and refuses the whole file if any line is malformed. */
export function parseFixes(text: string): CatalogueFix[] {
  return text
    .split(/\r?\n/)
    .filter((line) => line.trim())
    .map((line, index) => {
      const fix = JSON.parse(line) as CatalogueFix;
      const valid =
        (fix.kind === 'condition' &&
          fix.offerId &&
          fix.partId &&
          fix.before?.condition &&
          fix.after?.condition &&
          fix.evidence) ||
        (fix.kind === 'description' && fix.partId && fix.evidence) ||
        (fix.kind === 'weight' &&
          fix.partId &&
          fix.weightKg > 0 &&
          fix.before !== undefined &&
          fix.evidence) ||
        (fix.kind === 'photo' &&
          fix.partId &&
          fix.photoUrl &&
          fix.reason &&
          ['BLOCKED', 'DONOR_CAR', undefined].includes(fix.status));
      if (!valid) throw new Error(`Line ${index + 1} is not a valid fix`);
      return fix;
    });
}
