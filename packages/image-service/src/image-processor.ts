import sharp from 'sharp';
import path from 'path';
import fs from 'fs/promises';
import { createHash } from 'crypto';
import { v4 as uuidv4 } from 'uuid';
import type { ImageProcessingResult } from '@memories/shared';
import { isRawFormat, convertRawToProcessable } from './raw-converter';
import { sanitizeFilename } from './filename-utils';

const THUMBNAIL_WIDTH = 600;
const THUMBNAIL_HEIGHT = 600;
const WEBP_QUALITY = 95; // Default quality for large images
const WEBP_QUALITY_SMALL = 100; // Keep small images at full quality
const THUMBNAIL_QUALITY = 90; // Default quality for large thumbnails
const THUMBNAIL_QUALITY_SMALL = 100; // Keep small-image thumbnails at full quality
const MAX_WEBP_WIDTH = 1920; // Max width for full-size WebP to reduce file size
const MAX_WEBP_HEIGHT = 1920; // Max height for full-size WebP
const SMALL_IMAGE_THRESHOLD = 1920; // Images at or below this size keep full quality
const SMALL_FILE_THRESHOLD_KB = 1024; // Files at or below 1MB keep full quality
export const IMAGE_PROCESSING_SPEC_VERSION = 1;

type ImageDerivativeResult = Omit<ImageProcessingResult, 'original_path'>;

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

  await fs.copyFile(inputPath, originalProcessedPath);

  const result = await generateImageDerivatives(
    inputPath,
    originalFilename,
    processedDir,
    fileId
  );

  return {
    original_path: path.relative(processedDir, originalProcessedPath),
    ...result,
  };
}

export async function generateImageDerivatives(
  inputPath: string,
  originalFilename: string,
  processedDir: string,
  fileId = uuidv4()
): Promise<ImageDerivativeResult> {
  await ensureDirectory(processedDir);

  const ext = path.extname(originalFilename);
  const baseName = sanitizeFilename(path.basename(originalFilename, ext));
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

  // Create base image instance with auto-orientation from EXIF metadata
  let baseImage: ReturnType<typeof sharp>;
  try {
    baseImage = sharp(actualInputPath).rotate();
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
  let metadata: Awaited<ReturnType<typeof baseImage.metadata>>;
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

  // Account for EXIF orientation: orientations 5-8 swap width/height
  const orientation = metadata.orientation || 1;
  const isRotated = orientation >= 5 && orientation <= 8;
  const outputWidth = isRotated ? metadata.height! : metadata.width!;
  const outputHeight = isRotated ? metadata.width! : metadata.height!;

  // Check original file size to determine if it's already a small/low-quality image
  const originalStats = await fs.stat(inputPath);
  const originalSizeKB = originalStats.size / 1024;
  const isSmallFile = originalSizeKB <= SMALL_FILE_THRESHOLD_KB;

  try {
    // Determine if image is small (already below threshold dimensions)
    // Small images should preserve quality better
    const isSmallImage =
      (outputWidth <= SMALL_IMAGE_THRESHOLD &&
        outputHeight <= SMALL_IMAGE_THRESHOLD) ||
      isSmallFile; // Also consider file size

    // Create optimized WebP with max dimensions to reduce file size
    // If image is larger than MAX_WEBP_WIDTH/HEIGHT, resize it while maintaining aspect ratio
    // If image is already small, don't resize it to preserve quality
    // For SVG, always rasterize to max dimensions
    const shouldResize =
      isSvg || // Always resize SVG to rasterize
      (!isSmallImage &&
        (outputWidth > MAX_WEBP_WIDTH ||
          outputHeight > MAX_WEBP_HEIGHT));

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
      webp_path: path.relative(processedDir, webpPathWithHash),
      thumbnail_path: path.relative(processedDir, thumbnailPathWithHash),
      width: outputWidth,
      height: outputHeight,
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
  const { createReadStream } = await import('fs');
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    const stream = createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex').substring(0, 16)));
    stream.on('error', reject);
  });
}

async function ensureDirectory(dir: string): Promise<void> {
  try {
    await fs.access(dir);
  } catch {
    await fs.mkdir(dir, { recursive: true });
  }
}
