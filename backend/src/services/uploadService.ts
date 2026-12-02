import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Storage } from '@google-cloud/storage';
import { config } from '../config/index.js';
import { validateSafePath } from '../middleware/validationMiddleware.js';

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

const MIME_BY_EXT: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.pdf': 'application/pdf',
};

export interface StoredEvidenceResult {
  provider: 'gcs' | 'local';
  objectKey: string;
  evidencePath: string;
}

export interface EvidenceStreamResult {
  found: boolean;
  contentType?: string;
  sizeBytes?: number;
  stream?: NodeJS.ReadableStream;
}

export class UploadService {
  private gcsClient: Storage | null = null;

  private getGcsClient(): Storage {
    if (!this.gcsClient) {
      this.gcsClient = new Storage();
    }
    return this.gcsClient;
  }

  public isValidEvidenceFileName(fileName: string): boolean {
    if (!fileName || fileName.includes('..') || fileName.includes('/') || fileName.includes('\\')) {
      return false;
    }
    return path.basename(fileName) === fileName && /^[a-zA-Z0-9._-]{4,128}$/.test(fileName);
  }

  public isInternalEvidencePath(value: string): boolean {
    if (!value || !value.startsWith('/api/evidence/')) return false;
    const fileName = value.slice('/api/evidence/'.length);
    return this.isValidEvidenceFileName(fileName);
  }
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

  /**
   * Persist validated incident evidence to private Cloud Storage (or local fallback dir in dev).
   */
  public async storeEvidenceBuffer(params: {
    sanitizedFileName: string;
    buffer: Buffer;
    mimeType: string;
    originalName?: string;
  }): Promise<StoredEvidenceResult> {
    if (!this.isValidEvidenceFileName(params.sanitizedFileName)) {
      throw new Error('Invalid sanitized evidence filename');
    }

    const prefix = config.storage.gcsPrefix || 'evidence';
    const objectKey = `${prefix}/${params.sanitizedFileName}`;
    const evidencePath = `/api/evidence/${params.sanitizedFileName}`;

    if (config.storage.provider === 'gcs') {
      if (!config.storage.gcsBucketName) {
        throw new Error('STORAGE_PROVIDER is set to gcs, but GCS_BUCKET_NAME is empty.');
      }

      const file = this.getGcsClient().bucket(config.storage.gcsBucketName).file(objectKey);
      await file.save(params.buffer, {
        resumable: false,
        contentType: params.mimeType,
        metadata: {
          cacheControl: 'private, no-store, max-age=0',
          metadata: {
            originalName: path.basename(params.originalName || params.sanitizedFileName),
          },
        },
      });

      return { provider: 'gcs', objectKey, evidencePath };
    }

    const baseDir = config.storage.localUploadDir;
    await fs.promises.mkdir(baseDir, { recursive: true });
    const pathCheck = validateSafePath(baseDir, params.sanitizedFileName);
    if (!pathCheck.valid || !pathCheck.resolvedPath) {
      throw new Error(pathCheck.reason || 'Unsafe evidence storage path');
    }

    await fs.promises.writeFile(pathCheck.resolvedPath, params.buffer);
    await fs.promises.writeFile(
      `${pathCheck.resolvedPath}.meta.json`,
      JSON.stringify({
        contentType: params.mimeType,
        sizeBytes: params.buffer.length,
        originalName: path.basename(params.originalName || params.sanitizedFileName),
      }),
      'utf8'
    );

    return { provider: 'local', objectKey, evidencePath };
  }

  /**
   * Retrieve a readable stream for private evidence download through authenticated backend routes.
   */
  public async getEvidenceStream(fileName: string): Promise<EvidenceStreamResult> {
    if (!this.isValidEvidenceFileName(fileName)) {
      return { found: false };
    }

    const ext = path.extname(fileName).toLowerCase();
    const fallbackMime = MIME_BY_EXT[ext] || 'application/octet-stream';

    if (config.storage.provider === 'gcs') {
      if (!config.storage.gcsBucketName) {
        throw new Error('STORAGE_PROVIDER is set to gcs, but GCS_BUCKET_NAME is empty.');
      }

      const prefix = config.storage.gcsPrefix || 'evidence';
      const file = this.getGcsClient()
        .bucket(config.storage.gcsBucketName)
        .file(`${prefix}/${fileName}`);
      const [exists] = await file.exists();
      if (!exists) return { found: false };

      const [metadata] = await file.getMetadata();
      return {
        found: true,
        contentType: metadata.contentType || fallbackMime,
        sizeBytes: metadata.size ? Number(metadata.size) : undefined,
        stream: file.createReadStream(),
      };
    }

    const baseDir = config.storage.localUploadDir;
    const pathCheck = validateSafePath(baseDir, fileName);
    if (!pathCheck.valid || !pathCheck.resolvedPath) {
      return { found: false };
    }

    try {
      const stat = await fs.promises.stat(pathCheck.resolvedPath);
      if (!stat.isFile()) return { found: false };

      let contentType = fallbackMime;
      try {
        const metaRaw = await fs.promises.readFile(`${pathCheck.resolvedPath}.meta.json`, 'utf8');
        const meta = JSON.parse(metaRaw);
        if (meta?.contentType) contentType = meta.contentType;
      } catch {
        // Sidecar metadata is optional; fallback MIME from validated extension suffices
      }

      return {
        found: true,
        contentType,
        sizeBytes: stat.size,
        stream: fs.createReadStream(pathCheck.resolvedPath),
      };
    } catch (err: any) {
      if (err?.code === 'ENOENT') return { found: false };
      throw err;
    }
  }
}

export const uploadService = new UploadService();

