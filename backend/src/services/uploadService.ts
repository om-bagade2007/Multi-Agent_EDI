import crypto from 'crypto';
import path from 'path';

export interface UploadValidationResult {
  valid: boolean;
  sanitizedFileName?: string;
  mimeType?: string;
  sizeBytes?: number;
  reason?: string;
}

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB maximum upload limit

// Dangerous extensions strictly prohibited regardless of MIME header
const PROHIBITED_EXTENSIONS = new Set([
  '.exe',
  '.bat',
  '.cmd',
  '.sh',
  '.php',
  '.phtml',
  '.js',
  '.mjs',
  '.html',
  '.htm',
  '.svg', // SVG can execute inline scripts
  '.vbs',
  '.ps1',
  '.jar',
  '.py',
  '.pl',
]);

export class UploadService {
  /**
   * Validates Magic Bytes of incoming Buffer to prevent MIME-type spoofing
   */
  public verifyMagicBytes(buffer: Buffer): string | null {
    if (!buffer || buffer.length < 4) return null;

    // JPEG: FF D8 FF
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
      return 'image/jpeg';
    }

    // PNG: 89 50 4E 47 (0x89 'P' 'N' 'G')
    if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
      return 'image/png';
    }

    // WEBP: 52 49 46 46 ('R' 'I' 'F' 'F') followed by 'WEBP' at offset 8
    if (
      buffer.length >= 12 &&
      buffer[0] === 0x52 &&
      buffer[1] === 0x49 &&
      buffer[2] === 0x46 &&
      buffer[3] === 0x46 &&
      buffer[8] === 0x57 &&
      buffer[9] === 0x45 &&
      buffer[10] === 0x42 &&
      buffer[11] === 0x50
    ) {
      return 'image/webp';
    }

    // PDF: 25 50 44 46 ('%' 'P' 'D' 'F')
    if (buffer[0] === 0x25 && buffer[1] === 0x50 && buffer[2] === 0x44 && buffer[3] === 0x46) {
      return 'application/pdf';
    }

    return null;
  }

  /**
   * Comprehensive File Upload Sanitization and Verification
   */
  public validateAndProcessUpload(file: {
    originalName: string;
    buffer: Buffer;
    declaredMimeType?: string;
  }): UploadValidationResult {
    // 1. File size check
    if (!file.buffer || file.buffer.length === 0) {
      return { valid: false, reason: 'Uploaded file is empty.' };
    }

    if (file.buffer.length > MAX_UPLOAD_BYTES) {
      return {
        valid: false,
        reason: `File size exceeds maximum permitted quota of 5 MB (Actual: ${(file.buffer.length / 1024 / 1024).toFixed(2)} MB).`,
      };
    }

    // 2. Extension check & path traversal prevention
    const ext = path.extname(file.originalName).toLowerCase();
    if (PROHIBITED_EXTENSIONS.has(ext)) {
      return { valid: false, reason: `File extension ${ext} is strictly prohibited for security reasons.` };
    }

    // 3. Magic byte sniff
    const detectedMime = this.verifyMagicBytes(file.buffer);
    if (!detectedMime) {
      return {
        valid: false,
        reason: 'Invalid file format. Magic byte signature does not match allowed types (JPEG, PNG, WEBP, PDF).',
      };
    }

    if (!ALLOWED_MIME_TYPES.has(detectedMime)) {
      return { valid: false, reason: `Disallowed MIME type: ${detectedMime}` };
    }

    // 4. Generate random cryptographic filename with true extension
    const extensionMap: Record<string, string> = {
      'image/jpeg': '.jpg',
      'image/png': '.png',
      'image/webp': '.webp',
      'application/pdf': '.pdf',
    };

    const safeExt = extensionMap[detectedMime] || ext;
    const randomUuid = crypto.randomUUID();
    const sanitizedFileName = `evidence-${Date.now()}-${randomUuid}${safeExt}`;

    return {
      valid: true,
      sanitizedFileName,
      mimeType: detectedMime,
      sizeBytes: file.buffer.length,
    };
  }
}

export const uploadService = new UploadService();

