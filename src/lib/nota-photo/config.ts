// Is reading nota photos switched on? Apart from read.ts, so a page can ask
// without loading the AI SDK. Only Claude reads photos (see read.ts).
export const isPhotoReadingOn = (env: Record<string, string | undefined> = process.env) => Boolean(env.ANTHROPIC_API_KEY) && env.NOTA_PHOTO !== "off";
