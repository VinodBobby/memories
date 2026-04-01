import { execa } from 'execa';
import path from 'path';

export interface RawConversionOptions {
  usePreview?: boolean; // Try to use embedded JPEG preview (faster)
  quality?: number; // Output quality (1-100)
}

// RAW format extensions (without leading dot for MIME type checking, with dot for filename checking)
export const RAW_EXTENSIONS = ['cr2', 'cr3', 'nef', 'arw', 'raf', 'orf', 'rw2', 'pef', 'dng', 'raw'] as const;
export const RAW_EXTENSIONS_WITH_DOT = RAW_EXTENSIONS.map(ext => `.${ext}`) as readonly string[];

export function isRawFormat(filename: string): boolean {
  const ext = path.extname(filename).toLowerCase();
  return RAW_EXTENSIONS_WITH_DOT.includes(ext);
}

export async function convertRawToProcessable(
  inputPath: string,
  outputPath: string,
  options: RawConversionOptions = {}
): Promise<void> {
  const { usePreview = true, quality = 95 } = options;

  try {
    // First, try embedded preview if requested (much faster)
    if (usePreview) {
      try {
        await execa('convert', [
          inputPath + '[0]', // Extract first embedded preview
          '-auto-orient',
          '-quality', quality.toString(),
          outputPath,
        ], { timeout: 30000 }); // 30s timeout
        return;
      } catch {
        // Fall back to full conversion if preview extraction fails
      }
    }

    // Full RAW conversion (slower but higher quality)
    await execa('convert', [
      inputPath,
      '-auto-orient',
      '-colorspace', 'sRGB',
      '-quality', quality.toString(),
      outputPath,
    ], { timeout: 120000 }); // 2min timeout for large RAW files
  } catch (error) {
    throw new Error(
      `Failed to convert RAW file: ${error instanceof Error ? error.message : 'Unknown error'}`,
      { cause: error }
    );
  }
}
