// A phone photo made ready for the AI: upright, not larger than needed (cost
// follows the pixels), and without its metadata, which can hold the place where
// it was taken.

import sharp from "sharp";

export const PHOTO_MAX_BYTES = 4 * 1024 * 1024; // Vercel accepts 4.5 MB; the phone shrinks it before sending
const LONG_SIDE = 1568;

export const preparePhoto = (input: Buffer): Promise<Buffer> =>
  sharp(input, { limitInputPixels: 60_000_000 })
    .rotate()
    .resize({ width: LONG_SIDE, height: LONG_SIDE, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 82 })
    .toBuffer();
