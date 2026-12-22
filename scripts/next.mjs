// Runs the Next.js CLI with the local env file (.env.dev) loaded first:
//   node scripts/next.mjs dev     (what `pnpm dev` runs)
// Next.js itself only reads files named .env / .env.local / .env.development…,
// and a `node --env-file` flag can't be used because Next passes Node flags to
// its child processes through NODE_OPTIONS, where that flag is not allowed.
// Loading the file here, before Next starts, also keeps the values when Next
// reloads its env files during development.
import "./load-env.mjs";

await import("next/dist/bin/next");
