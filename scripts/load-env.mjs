// Loads the local env file, .env.dev (it points at the DEMO database), for
// Prisma, the seeds and the scripts. Import it first, before anything that
// reads process.env when it loads:   import "../scripts/load-env.mjs";
//
// Values that are already set win, so `node scripts/with-env.mjs .env.prod …`
// still runs against production. Next.js gets the file from the `dev` and
// `start` scripts in package.json, through scripts/next.mjs.
// On Vercel there is no file: its Environment Variables are used.
import { fileURLToPath } from "node:url";
import { config } from "dotenv";

config({ path: fileURLToPath(new URL("../.env.dev", import.meta.url)), quiet: true });
