import sharp from 'sharp';
import path from 'path';
import fs from 'fs/promises';
import { createHash } from 'crypto';
import { v4 as uuidv4 } from 'uuid';
import type { ImageProcessingResult } from '@memories/shared';
import { isRawFormat, convertRawToProcessable } from './raw-converter';

const THUMBNAIL_WIDTH = 300;
const THUMBNAIL_HEIGHT = 300;
const WEBP_QUALITY = 85; // Default quality for large images
const WEBP_QUALITY_SMALL = 100; // Keep small images at full quality
const THUMBNAIL_QUALITY = 85; // Default quality for large thumbnails
const THUMBNAIL_QUALITY_SMALL = 100; // Keep small-image thumbnails at full quality
const MAX_WEBP_WIDTH = 1920; // Max width for full-size WebP to reduce file size
const MAX_WEBP_HEIGHT = 1920; // Max height for full-size WebP
const SMALL_IMAGE_THRESHOLD = 1920; // Images at or below this size keep full quality
const SMALL_FILE_THRESHOLD_KB = 1024; // Files at or below 1MB keep full quality

/**
 * Sanitizes a filename for NTFS compatibility and removes invalid UTF-8 characters.
 * This prevents filesystem corruption and encoding issues on NTFS drives.
 */
function sanitizeFilename(filename: string): string {
  // First, try to handle invalid UTF-8 by converting to valid UTF-8
  // This handles cases where the filename contains invalid byte sequences
  let sanitized: string;
  try {
    // Decode as UTF-8, replacing invalid sequences
    sanitized = Buffer.from(filename, 'utf8').toString('utf8');
  } catch {
    // If that fails, try latin1 as fallback
    try {
      sanitized = Buffer.from(filename, 'latin1').toString('utf8');
    } catch {
      // Last resort: use the original and sanitize aggressively
      sanitized = filename;
    }
  }

  // Remove invalid UTF-8 replacement characters (ï¿½ = U+FFFD)
  sanitized = sanitized.replace(/\uFFFD/g, '');

  // Remove control characters (Unicode category Cc)
  sanitized = sanitized.replace(/[\p{Cc}]/gu, '');

  // Remove NTFS reserved characters (windows_names handles most, but be safe)
  // These can cause issues even with windows_names option
  sanitized = sanitized.replace(/[<>:"|?*]/g, '');

  // Remove problematic characters that can cause encoding issues
  // Single quotes and dollar signs can cause issues in some contexts
  sanitized = sanitized.replace(/['$]/g, '_');

  // Remove leading/trailing spaces and dots (NTFS doesn't allow these)
  sanitized = sanitized.trim().replace(/^\.+|\.+$/g, '');

  // Replace multiple consecutive spaces/underscores with single underscore
  sanitized = sanitized.replace(/[\s_]+/g, '_');

  // Ensure filename is not empty
  if (!sanitized || sanitized.length === 0) {
    sanitized = 'image';
  }

  // Limit length to prevent filesystem issues (NTFS max is 255, but be conservative)
  if (sanitized.length > 200) {
    sanitized = sanitized.substring(0, 200);
  }

  return sanitized;
}

export async function processImage(
  inputPath: string,
  originalFilename: string,
  uploadDir: string,
  processedDir: string
): Promise<ImageProcessingResult> {
  await ensureDirectory(processedDir);

  const fileId = uuidv4();
  const ext = path.extname(originalFilename);
  const baseName = sanitizeFilename(path.basename(originalFilename, ext));

  const originalProcessedPath = path.join(
    processedDir,
    `${fileId}-${baseName}${ext}`
  );
  const webpPath = path.join(processedDir, `${fileId}-${baseName}.webp`);
  const thumbnailPath = path.join(
    processedDir,
    `${fileId}-${baseName}-thumb.webp`
  );

  // Detect if input is SVG
  const isSvg =
    ext.toLowerCase() === '.svg' ||
    originalFilename.toLowerCase().endsWith('.svg');

  // Check for RAW formats that need conversion
  const isRaw = isRawFormat(originalFilename);

  // Convert RAW to TIFF if needed
  let actualInputPath = inputPath;
  let convertedTiffPath: string | null = null;

  if (isRaw) {
    convertedTiffPath = path.join(
      processedDir,
      `${fileId}-${baseName}-converted.tiff`
    );
    try {
      await convertRawToProcessable(inputPath, convertedTiffPath, {
        usePreview: true, // Use embedded preview for speed
        quality: 95,
      });
      actualInputPath = convertedTiffPath;
    } catch (error) {
      // Clean up on failure
      if (convertedTiffPath) {
        await fs.unlink(convertedTiffPath).catch(() => {});
      }
      throw new Error(
        `Failed to convert RAW file: ${error instanceof Error ? error.message : 'Unknown error'}`,
        { cause: error }
      );
    }
  }

  // Create base image instance
  let baseImage: sharp.Sharp;
  try {
    baseImage = sharp(actualInputPath);
  } catch (error) {
    // Clean up converted file if it exists
    if (convertedTiffPath) {
      await fs.unlink(convertedTiffPath).catch(() => {});
    }
    const message =
      'Failed to process image format. Sharp library may not support this format. ' +
      'Supported formats: JPEG, PNG, GIF, WebP, SVG, TIFF, BMP, AVIF, HEIF/HEIC (including Live Photo sequences). ' +
      `Error: ${error instanceof Error ? error.message : 'Unknown error'}`;
    throw new Error(message, { cause: error });
  }

  // Get metadata - for SVG, Sharp will rasterize to get dimensions
  let metadata: sharp.Metadata;
  try {
    metadata = await baseImage.metadata();
  } catch (error) {
    // Clean up converted file if it exists
    if (convertedTiffPath) {
      await fs.unlink(convertedTiffPath).catch(() => {});
    }
    const message =
      'Failed to read image metadata. The file may be corrupted or in an unsupported format. ' +
      `Error: ${error instanceof Error ? error.message : 'Unknown error'}`;
    throw new Error(message, { cause: error });
  }

  // Handle cases where dimensions might not be available (corrupted files)
  if (!metadata.width || !metadata.height) {
    // Clean up converted file if it exists
    if (convertedTiffPath) {
      await fs.unlink(convertedTiffPath).catch(() => {});
    }
    throw new Error(
      'Unable to determine image dimensions. The file may be corrupted or in an unsupported format.'
    );
  }

  // Check original file size to determine if it's already a small/low-quality image
  const originalStats = await fs.stat(inputPath);
  const originalSizeKB = originalStats.size / 1024;
  const isSmallFile = originalSizeKB <= SMALL_FILE_THRESHOLD_KB;

  await fs.copyFile(inputPath, originalProcessedPath);

  try {
    // Determine if image is small (already below threshold dimensions)
    // Small images should preserve quality better
    const isSmallImage =
      (metadata.width! <= SMALL_IMAGE_THRESHOLD &&
        metadata.height! <= SMALL_IMAGE_THRESHOLD) ||
      isSmallFile; // Also consider file size

    // Create optimized WebP with max dimensions to reduce file size
    // If image is larger than MAX_WEBP_WIDTH/HEIGHT, resize it while maintaining aspect ratio
    // If image is already small, don't resize it to preserve quality
    // For SVG, always rasterize to max dimensions
    const shouldResize =
      isSvg || // Always resize SVG to rasterize
      (!isSmallImage &&
        (metadata.width! > MAX_WEBP_WIDTH ||
          metadata.height! > MAX_WEBP_HEIGHT));

    let webpImage = baseImage.clone();
    if (shouldResize) {
      webpImage = webpImage.resize(MAX_WEBP_WIDTH, MAX_WEBP_HEIGHT, {
        fit: 'inside', // Maintain aspect ratio, fit within bounds
        withoutEnlargement: true, // Don't enlarge if smaller than max
      });
    }

    // Use higher quality for small images to preserve their quality
    // Use standard quality for large images (they can afford compression)
    const webpQuality = isSmallImage ? WEBP_QUALITY_SMALL : WEBP_QUALITY;

    await webpImage
      .webp({
        quality: webpQuality,
        effort: 4, // Balance between compression and speed (0-6, 4 is good default)
      })
      .toFile(webpPath);

    // Create thumbnail
    await baseImage
      .clone()
      .resize(THUMBNAIL_WIDTH, THUMBNAIL_HEIGHT, {
        fit: 'cover',
        position: 'center',
        kernel: 'lanczos3', // Better quality resampling for downscaling
      })
      .webp({
        quality: isSmallImage ? THUMBNAIL_QUALITY_SMALL : THUMBNAIL_QUALITY,
        effort: 4,
      })
      .toFile(thumbnailPath);

    // Compute content hashes for cache busting
    const [webpHash, thumbnailHash] = await Promise.all([
      computeFileHash(webpPath),
      computeFileHash(thumbnailPath),
    ]);

    // Rename files to include hash for cache busting
    const webpPathWithHash = path.join(
      processedDir,
      `${fileId}-${baseName}-${webpHash}.webp`
    );
    const thumbnailPathWithHash = path.join(
      processedDir,
      `${fileId}-${baseName}-thumb-${thumbnailHash}.webp`
    );

    await Promise.all([
      fs.rename(webpPath, webpPathWithHash),
      fs.rename(thumbnailPath, thumbnailPathWithHash),
    ]);

    const stats = await fs.stat(webpPathWithHash);

    return {
      original_path: path.relative(processedDir, originalProcessedPath),
      webp_path: path.relative(processedDir, webpPathWithHash),
      thumbnail_path: path.relative(processedDir, thumbnailPathWithHash),
      width: metadata.width,
      height: metadata.height,
      file_size: stats.size,
    };
  } finally {
    // Clean up converted TIFF if it was created
    if (convertedTiffPath) {
      await fs.unlink(convertedTiffPath).catch(() => {
        // Ignore cleanup errors
      });
    }
  }
}

async function computeFileHash(filePath: string): Promise<string> {
  const fileBuffer = await fs.readFile(filePath);
  return createHash('sha256').update(fileBuffer).digest('hex').substring(0, 16);
}

async function ensureDirectory(dir: string): Promise<void> {
  try {
    await fs.access(dir);
  } catch {
    await fs.mkdir(dir, { recursive: true });
  }
}
