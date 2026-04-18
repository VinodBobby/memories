import path from 'path';
import fs from 'fs/promises';
import { createHash } from 'crypto';
import { v4 as uuidv4 } from 'uuid';
import { execa } from 'execa';
import type { VideoProcessingResult } from '@memories/shared';
import { sanitizeFilename } from './filename-utils';

const THUMBNAIL_WIDTH = 300;
const THUMBNAIL_HEIGHT = 300;

export const SUPPORTED_VIDEO_EXTENSIONS = [
  'mp4', 'mov', 'webm', 'avi', 'mkv', 'm4v', 'wmv', 'flv', '3gp',
] as const;

export const SUPPORTED_VIDEO_MIMETYPES = [
  'video/mp4',
  'video/quicktime',
  'video/webm',
  'video/x-msvideo',
  'video/x-matroska',
  'video/x-m4v',
  'video/x-ms-wmv',
  'video/x-flv',
  'video/3gpp',
];

export function isVideoFile(filename: string, mimetype?: string): boolean {
  if (mimetype && mimetype.startsWith('video/')) {
    return true;
  }
  const ext = filename.toLowerCase().split('.').pop();
  return !!ext && (SUPPORTED_VIDEO_EXTENSIONS as readonly string[]).includes(ext);
}

interface VideoMetadata {
  width: number;
  height: number;
  duration: number;
}

async function getVideoMetadata(inputPath: string): Promise<VideoMetadata> {
  const { stdout } = await execa('ffprobe', [
    '-v', 'quiet',
    '-print_format', 'json',
    '-show_format',
    '-show_streams',
    inputPath,
  ], { timeout: 30_000 });

  const probe = JSON.parse(stdout);
  const videoStream = probe.streams?.find((s: { codec_type: string }) => s.codec_type === 'video');

  if (!videoStream) {
    throw new Error('No video stream found in file');
  }

  return {
    width: parseInt(videoStream.width, 10),
    height: parseInt(videoStream.height, 10),
    duration: parseFloat(probe.format?.duration || videoStream.duration || '0'),
  };
}

export async function processVideo(
  inputPath: string,
  originalFilename: string,
  videoDir: string
): Promise<VideoProcessingResult> {
  await ensureDirectory(videoDir);

  const fileId = uuidv4();
  const ext = path.extname(originalFilename);
  const baseName = sanitizeFilename(path.basename(originalFilename, ext));

  const metadata = await getVideoMetadata(inputPath);

  if (metadata.duration <= 0) {
    throw new Error('Invalid video: duration is 0 or could not be determined');
  }

  // Copy original to video storage
  const originalVideoPath = path.join(videoDir, `${fileId}-${baseName}${ext}`);
  await fs.copyFile(inputPath, originalVideoPath);

  // Transcode to MP4 (H.264 + AAC) with faststart for streaming
  const mp4Path = path.join(videoDir, `${fileId}-${baseName}.mp4`);
  const isAlreadyMp4 = ext.toLowerCase() === '.mp4';

  if (isAlreadyMp4) {
    // For MP4 input, just ensure moov atom is at the start for streaming
    await execa('ffmpeg', [
      '-i', inputPath,
      '-c', 'copy',
      '-movflags', '+faststart',
      '-y',
      mp4Path,
    ], { timeout: 300_000 });
  } else {
    await execa('ffmpeg', [
      '-i', inputPath,
      '-c:v', 'libx264',
      '-preset', 'medium',
      '-crf', '23',
      '-c:a', 'aac',
      '-b:a', '128k',
      '-movflags', '+faststart',
      '-y',
      mp4Path,
    ], { timeout: 300_000 });
  }

  // Generate thumbnail from video (frame at 1 second or 10% of duration)
  const thumbnailTime = Math.min(1, metadata.duration * 0.1);
  const thumbnailTempPath = path.join(videoDir, `${fileId}-${baseName}-thumb-temp.jpg`);
  const thumbnailPath = path.join(videoDir, `${fileId}-${baseName}-thumb.webp`);

  await execa('ffmpeg', [
    '-i', inputPath,
    '-ss', thumbnailTime.toString(),
    '-vframes', '1',
    '-vf', `scale=${THUMBNAIL_WIDTH}:${THUMBNAIL_HEIGHT}:force_original_aspect_ratio=increase,crop=${THUMBNAIL_WIDTH}:${THUMBNAIL_HEIGHT}`,
    '-y',
    thumbnailTempPath,
  ], { timeout: 30_000 });

  // Convert thumbnail to WebP using Sharp for consistency
  const sharp = (await import('sharp')).default;
  await sharp(thumbnailTempPath)
    .webp({ quality: 85, effort: 4 })
    .toFile(thumbnailPath);
  await fs.unlink(thumbnailTempPath).catch(() => {});

  // Compute hashes for cache busting
  const [videoHash, thumbnailHash] = await Promise.all([
    computeFileHash(mp4Path),
    computeFileHash(thumbnailPath),
  ]);

  const mp4PathWithHash = path.join(videoDir, `${fileId}-${baseName}-${videoHash}.mp4`);
  const thumbnailPathWithHash = path.join(videoDir, `${fileId}-${baseName}-thumb-${thumbnailHash}.webp`);

  await Promise.all([
    fs.rename(mp4Path, mp4PathWithHash),
    fs.rename(thumbnailPath, thumbnailPathWithHash),
  ]);

  const stats = await fs.stat(mp4PathWithHash);

  // Clean up the temp upload
  await fs.unlink(inputPath).catch(() => {});

  return {
    original_path: path.relative(videoDir, originalVideoPath),
    video_path: path.relative(videoDir, mp4PathWithHash),
    thumbnail_path: path.relative(videoDir, thumbnailPathWithHash),
    width: metadata.width,
    height: metadata.height,
    file_size: stats.size,
    duration: metadata.duration,
  };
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
