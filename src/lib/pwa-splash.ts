// The iPhone shows its own start image while the installed app opens, and only
// one that matches the screen exactly. Android makes its start screen from the
// icons in public/app.webmanifest. Portrait only, like the app itself.
// Width and height in CSS pixels, then the pixel ratio.
const IPHONES = [
  [375, 667, 2], // SE, 8
  [414, 896, 2], // XR, 11
  [375, 812, 3], // X, 11 Pro, 12 mini, 13 mini
  [390, 844, 3], // 12, 13, 14
  [393, 852, 3], // 14 Pro, 15, 16
  [402, 874, 3], // 16 Pro, 17
  [414, 896, 3], // 11 Pro Max
  [420, 912, 3], // Air
  [428, 926, 3], // 12 Pro Max, 14 Plus
  [430, 932, 3], // 14 Pro Max, 15 Plus, 16 Plus
  [440, 956, 3], // 16 Pro Max, 17 Pro Max
] as const;

export const splashImages = IPHONES.map(([width, height, ratio]) => ({
  url: `/pwa/splash/${width * ratio}x${height * ratio}.png`,
  media: `(device-width: ${width}px) and (device-height: ${height}px) and (-webkit-device-pixel-ratio: ${ratio}) and (orientation: portrait)`,
}));
