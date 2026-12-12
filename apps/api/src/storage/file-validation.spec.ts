import { BadRequestException } from '@nestjs/common';
import { MAX_CITIZEN_DOCUMENT_BYTES, validateCitizenDocument } from './file-validation';

const file = (buffer: Buffer, originalname = 'proof.pdf', mimetype = 'application/pdf') => ({
  buffer,
  originalname,
  mimetype,
  size: buffer.length,
});
const PDF = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(100, 1)]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(50)]);
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(50)]);

describe('validateCitizenDocument', () => {
  it('accepts PDF, PNG and JPEG by their bytes and computes a SHA-256 checksum', () => {
    const pdf = validateCitizenDocument(file(PDF));
    expect(pdf).toMatchObject({ mimeType: 'application/pdf', extension: 'pdf', sizeBytes: PDF.length });
    expect(pdf.checksumSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(validateCitizenDocument(file(PNG, 'a.png', 'image/png')).mimeType).toBe('image/png');
    expect(validateCitizenDocument(file(JPG, 'a.jpg', 'image/jpeg')).extension).toBe('jpg');
  });

  it('decides the type from content, not the declared name or MIME type', () => {
    const html = Buffer.from('<html><script>alert(1)</script></html>');
    expect(() => validateCitizenDocument(file(html, 'proof.pdf', 'application/pdf'))).toThrow(BadRequestException);
    // A real PNG named .pdf is stored as a PNG.
    expect(validateCitizenDocument(file(PNG, 'proof.pdf', 'application/pdf')).mimeType).toBe('image/png');
  });

  it('rejects a missing, empty or oversized file', () => {
    expect(() => validateCitizenDocument(undefined)).toThrow(BadRequestException);
    expect(() => validateCitizenDocument(file(Buffer.alloc(0)))).toThrow(BadRequestException);
    const big = Buffer.concat([Buffer.from('%PDF-'), Buffer.alloc(MAX_CITIZEN_DOCUMENT_BYTES)]);
    expect(() => validateCitizenDocument(file(big))).toThrow('5 MB');
  });

  it('keeps only a safe display name (no directories)', () => {
    expect(validateCitizenDocument(file(PDF, '../../etc/passwd.pdf')).fileName).toBe('passwd.pdf');
    expect(validateCitizenDocument(file(PDF, 'C:\\x\\..\\id<script>.pdf')).fileName).toBe('id_script_.pdf');
    expect(validateCitizenDocument(file(PDF, '')).fileName).toBe('document.pdf');
  });
});
