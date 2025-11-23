import sharp from 'sharp';
import path from 'path';
import fs from 'fs/promises';
import { v4 as uuidv4 } from 'uuid';
import type { ImageProcessingResult } from '@memories/shared';

const THUMBNAIL_WIDTH = 300;
const THUMBNAIL_HEIGHT = 300;
const WEBP_QUALITY = 85;

export async function processImage(
  inputPath: string,
  originalFilename: string,
  uploadDir: string,
  processedDir: string
): Promise<ImageProcessingResult> {
  await ensureDirectory(processedDir);

  const fileId = uuidv4();
  const ext = path.extname(originalFilename);
  const baseName = path.basename(originalFilename, ext);

  const originalProcessedPath = path.join(
    processedDir,
    `${fileId}-${baseName}${ext}`
  );
  const webpPath = path.join(processedDir, `${fileId}-${baseName}.webp`);
  const thumbnailPath = path.join(
    processedDir,
    `${fileId}-${baseName}-thumb.webp`
  );

  const image = sharp(inputPath);
  const metadata = await image.metadata();

  if (!metadata.width || !metadata.height) {
    throw new Error('Invalid image dimensions');
  }

  await fs.copyFile(inputPath, originalProcessedPath);

  await image
    .webp({ quality: WEBP_QUALITY })
    .toFile(webpPath);

  await image
    .resize(THUMBNAIL_WIDTH, THUMBNAIL_HEIGHT, {
      fit: 'cover',
      position: 'center',
    })
    .webp({ quality: 75 })
    .toFile(thumbnailPath);

  const stats = await fs.stat(webpPath);

  return {
    original_path: path.relative(processedDir, originalProcessedPath),
    webp_path: path.relative(processedDir, webpPath),
    thumbnail_path: path.relative(processedDir, thumbnailPath),
    width: metadata.width,
    height: metadata.height,
    file_size: stats.size,
  };
}

async function ensureDirectory(dir: string): Promise<void> {
  try {
    await fs.access(dir);
  } catch {
    await fs.mkdir(dir, { recursive: true });
  }
}



