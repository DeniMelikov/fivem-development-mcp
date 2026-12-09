import { Jimp } from 'jimp';
import { describe, expect, it } from 'vitest';
import { decodeDataUri, processImage } from '../src/fivem/image.js';

async function sample(width: number, height: number): Promise<Buffer> {
  return new Jimp({ width, height, color: 0x3366ccff }).getBuffer('image/png');
}

describe('screenshot processing', () => {
  it('decodes data URIs', () => {
    expect(decodeDataUri('data:image/jpeg;base64,AQID')).toEqual(Buffer.from([1, 2, 3]));
    expect(() => decodeDataUri('hello')).toThrow(/data URI/);
  });

  it('shrinks to maxWidth keeping the ratio', async () => {
    const out = await processImage(await sample(1920, 1080), { maxWidth: 960, format: 'jpeg' });
    expect(out).toMatchObject({ width: 960, height: 540, originalWidth: 1920, mimeType: 'image/jpeg' });
  });

  it('crops with fractions of the screen', async () => {
    const out = await processImage(await sample(1000, 500), { crop: { x: 0.5, y: 0, width: 0.5, height: 1 }, maxWidth: 2000, format: 'png' });
    expect(out).toMatchObject({ width: 500, height: 500, mimeType: 'image/png' });
  });
});
