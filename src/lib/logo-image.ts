import { readFile } from "node:fs/promises";
import { join } from "node:path";

// The logo for pictures drawn with next/og (invoice, link preview), which take
// an image as a data URI. Read once.
export const logoDataUri = readFile(join(process.cwd(), "public/images/logo/dollar-wijen-murni.svg")).then(
  (svg) => `data:image/svg+xml;base64,${svg.toString("base64")}`,
);
