// The bucket enforces the same types and size. Checking first gives a clear message
// without waiting for an upload.

export const EVIDENCE_BUCKET = "goal-evidence";
export const MAX_FILE_BYTES = 10 * 1024 * 1024;

const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

/** For the `accept` attribute of a file input. */
export const ACCEPTED_FILE_TYPES = Object.keys(EXTENSIONS).join(",");

/** Why a file can't be used as evidence, or null when it can. */
export function evidenceFileError(file: { type: string; size: number }): string | null {
  if (!Object.hasOwn(EXTENSIONS, file.type)) {
    return "Choose a JPEG, PNG or WebP image, or a PDF.";
  }
  if (file.size > MAX_FILE_BYTES) return "Choose a file of 10 MB or less.";
  if (file.size === 0) return "This file is empty.";
  return null;
}

/**
 * Where to store a file that passed `evidenceFileError`. The user's file name is never
 * part of the path.
 */
export function evidenceFilePath(userId: string, goalId: string, fileType: string): string {
  return `${userId}/${goalId}/${crypto.randomUUID()}.${EXTENSIONS[fileType]}`;
}
