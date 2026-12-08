/**
 * M-11: raw database errors were rendered straight into the interface.
 *
 * Clients saw constraint names, policy violations and schema details. Two
 * problems: it leaks structure that helps an attacker, and "duplicate key value
 * violates unique constraint" tells a real person nothing about what to do.
 *
 * The raw error still goes to the console, so nothing is lost in debugging.
 */

type MaybeError = {
  code?: string;
  message?: string;
  details?: string | null;
} | null;

const BY_CODE: Record<string, string> = {
  '23505': 'That value is already in use.',
  '23503': 'That item no longer exists.',
  '23502': 'Something required was missing.',
  '23514': 'Some of those details are not valid.',
  '42501': 'You do not have permission to do that.',
  '42P01': 'Something went wrong. Please try again.',
  'PGRST116': 'That item could not be found.',
  '22P02': 'Some of those details are not valid.',
};

/** Messages raised deliberately by our own functions, safe to show as-is. */
const SAFE_PATTERNS: RegExp[] = [
  /^Invalid or expired invite code$/i,
  /^Too many attempts/i,
  /^Profile already exists$/i,
  /^Not signed in$/i,
  /^Storage path must sit inside/i,
  /^No stored object at that path$/i,
];

export function toUserMessage(e: MaybeError): string {
  if (!e) return 'Something went wrong.';

  if (e.message && SAFE_PATTERNS.some((p) => p.test(e.message!))) {
    return e.message;
  }

  if (e.code && BY_CODE[e.code]) {
    console.error('[portal]', e);
    return BY_CODE[e.code];
  }

  console.error('[portal]', e);
  return 'Something went wrong. Please try again.';
}

/** Takes the first error of a batch of queries and maps it. */
export function firstUserMessage(...errors: MaybeError[]): string | null {
  const found = errors.find((e) => e);
  return found ? toUserMessage(found) : null;
}

// --- H-06: client-side upload limits -------------------------------------
// Advisory only. The bucket enforces the same rules server-side, because the
// browser is not something we control.

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export const ALLOWED_UPLOAD_TYPES = [
  'application/pdf',
  'image/png',
  'image/jpeg',
  'text/plain',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
];

export const UPLOAD_ACCEPT = '.pdf,.png,.jpg,.jpeg,.txt,.doc,.docx,.xlsx';

/** Returns a message when the file should be rejected, otherwise null. */
export function checkUpload(file: File): string | null {
  if (file.size > MAX_UPLOAD_BYTES) {
    return `That file is ${(file.size / 1024 / 1024).toFixed(1)} MB. The limit is 10 MB.`;
  }
  if (file.type && !ALLOWED_UPLOAD_TYPES.includes(file.type)) {
    return 'That file type is not accepted. Use a PDF, image, text or Office document.';
  }
  return null;
}
