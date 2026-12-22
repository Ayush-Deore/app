import { createHash } from "crypto";

export const MAX_PHOTO_BYTES = 5 * 1024 * 1024; // 5 MB reversible §12 default

export const ALLOWED_IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export type AllowedImageMimeType = (typeof ALLOWED_IMAGE_MIME_TYPES)[number];

const MIME_TO_EXT: Record<AllowedImageMimeType, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export interface ValidatedImage {
  mimeType: AllowedImageMimeType;
  extension: string;
  sizeBytes: number;
  sha256: string;
}

export class MediaValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MediaValidationError";
  }
}

/**
 * Detects real image format from magic bytes rather than trusting file extension or client Content-Type.
 */
export function detectImageMimeFromMagicBytes(
  buffer: Buffer
): AllowedImageMimeType | null {
  if (buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png";
  }

  // WebP: "RIFF" .... "WEBP"
  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }

  return null;
}

export function validateUploadedPhoto(
  buffer: Buffer,
  declaredMimeType?: string | null
): ValidatedImage {
  if (buffer.length === 0) {
    throw new MediaValidationError("Uploaded file is empty");
  }
  if (buffer.length > MAX_PHOTO_BYTES) {
    throw new MediaValidationError(
      `Photo exceeds maximum size of ${MAX_PHOTO_BYTES / (1024 * 1024)} MB`
    );
  }

  const detectedMime = detectImageMimeFromMagicBytes(buffer);
  if (!detectedMime) {
    throw new MediaValidationError(
      "Unsupported or invalid image content. Allowed formats: JPEG, PNG, WebP."
    );
  }

  if (
    declaredMimeType &&
    declaredMimeType !== "" &&
    declaredMimeType !== detectedMime
  ) {
    throw new MediaValidationError(
      `Declared MIME type (${declaredMimeType}) does not match file content (${detectedMime})`
    );
  }

  return {
    mimeType: detectedMime,
    extension: MIME_TO_EXT[detectedMime],
    sizeBytes: buffer.length,
    sha256: createHash("sha256").update(buffer).digest("hex"),
  };
}

export function sanitizeOriginalFileName(name: string): string {
  const base = name.replace(/\\/g, "/").split("/").pop() ?? "photo";
  return base.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120) || "photo";
}

