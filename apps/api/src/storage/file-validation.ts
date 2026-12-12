import { BadRequestException } from '@nestjs/common';
import { createHash } from 'crypto';

/** Largest citizen document accepted (identity proofs, deeds, certificates). */
export const MAX_CITIZEN_DOCUMENT_BYTES = 5 * 1024 * 1024;

export interface UploadedFileLike {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

export interface ValidatedFile {
  fileName: string;
  mimeType: 'application/pdf' | 'image/jpeg' | 'image/png';
  extension: 'pdf' | 'jpg' | 'png';
  sizeBytes: number;
  checksumSha256: string;
  buffer: Buffer;
}

/**
 * Accepts only PDF, JPEG and PNG, decided by the file's own bytes (magic numbers), never by the
 * name or the client-declared type alone, and within the size limit.
 */
export function validateCitizenDocument(file: UploadedFileLike | undefined | null): ValidatedFile {
  if (!file || !file.buffer || file.size === 0 || file.buffer.length === 0) {
    throw new BadRequestException('A document file is required (PDF, JPEG or PNG).');
  }
  if (file.buffer.length > MAX_CITIZEN_DOCUMENT_BYTES) {
    throw new BadRequestException('The document is larger than the 5 MB limit.');
  }

  const b = file.buffer;
  let detected: Pick<ValidatedFile, 'mimeType' | 'extension'> | null = null;
  if (b.length >= 5 && b.subarray(0, 5).toString('latin1') === '%PDF-') {
    detected = { mimeType: 'application/pdf', extension: 'pdf' };
  } else if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) {
    detected = { mimeType: 'image/jpeg', extension: 'jpg' };
  } else if (
    b.length >= 8 &&
    b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    detected = { mimeType: 'image/png', extension: 'png' };
  }
  if (!detected) {
    throw new BadRequestException('Only PDF, JPEG or PNG documents are accepted.');
  }

  return {
    ...detected,
    fileName: sanitizeFileName(file.originalname, detected.extension),
    sizeBytes: b.length,
    checksumSha256: createHash('sha256').update(b).digest('hex'),
    buffer: b,
  };
}

/** A display name only (never used as a storage path): no directories or control characters. */
function sanitizeFileName(name: string | undefined, extension: string): string {
  const base = (name || '')
    .split(/[\\/]/)
    .pop()!
    .replace(/[^\w.\- ()]/g, '_')
    .replace(/^\.+/, '')
    .slice(0, 120)
    .trim();
  return base || `document.${extension}`;
}
