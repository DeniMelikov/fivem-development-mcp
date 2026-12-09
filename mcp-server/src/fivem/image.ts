/**
 * Screenshot post-processing: crop and shrink before sending the image to Claude
 * (smaller images cost fewer tokens and are faster). Pure JavaScript (jimp).
 */
import { Jimp } from 'jimp';
import { FivemMcpError } from '../errors.js';

export interface CropFraction {
  /** Left edge, 0 to 1 (fraction of the width). */
  x: number;
  /** Top edge, 0 to 1 (fraction of the height). */
  y: number;
  /** Width, 0 to 1. */
  width: number;
  /** Height, 0 to 1. */
  height: number;
}

export interface ProcessOptions {
  crop?: CropFraction;
  maxWidth: number;
  format: 'jpeg' | 'png';
  /** JPEG quality, 1 to 100. */
  quality?: number;
}

export interface ProcessedImage {
  data: Buffer;
  mimeType: 'image/jpeg' | 'image/png';
  width: number;
  height: number;
  originalWidth: number;
  originalHeight: number;
}

/** Decodes a `data:image/...;base64,...` URI. Exported for tests. */
export function decodeDataUri(uri: string): Buffer {
  const m = /^data:image\/[a-z+]+;base64,(.+)$/i.exec(uri);
  if (!m || !m[1]) throw new FivemMcpError('The screenshot is not a base64 image data URI.', 'SCREENSHOT_BAD_DATA');
  return Buffer.from(m[1], 'base64');
}

export async function processImage(input: Buffer, opts: ProcessOptions): Promise<ProcessedImage> {
  const image = await Jimp.read(input);
  const originalWidth = image.bitmap.width;
  const originalHeight = image.bitmap.height;

  if (opts.crop) {
    const c = opts.crop;
    const x = Math.round(Math.min(Math.max(c.x, 0), 1) * originalWidth);
    const y = Math.round(Math.min(Math.max(c.y, 0), 1) * originalHeight);
    const w = Math.max(1, Math.min(Math.round(c.width * originalWidth), originalWidth - x));
    const h = Math.max(1, Math.min(Math.round(c.height * originalHeight), originalHeight - y));
    image.crop({ x, y, w, h });
  }
  if (image.bitmap.width > opts.maxWidth) image.resize({ w: opts.maxWidth });

  const mimeType = opts.format === 'png' ? 'image/png' : 'image/jpeg';
  const data =
    mimeType === 'image/png' ? await image.getBuffer('image/png') : await image.getBuffer('image/jpeg', { quality: opts.quality ?? 80 });
  return { data, mimeType, width: image.bitmap.width, height: image.bitmap.height, originalWidth, originalHeight };
}
