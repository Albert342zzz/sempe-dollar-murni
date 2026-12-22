// Fill the DEMO database with fake data: `pnpm db:seed-demo`.
//
// DESTRUCTIVE — wipes orders, reports, users, materials, recipes, etc.
// Refuses to run unless:
//   - DEMO_MODE=true, and
//   - the database already carries the demo marker, or is empty
//     (no orders, user profiles or sales reports — i.e. a brand-new project).
// The real production database has data and no marker, so it is always refused.

import "../scripts/load-env.mjs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { DEMO_MARKER, hasDemoMarker, isDemoMode } from "../src/lib/demo/guard";
import { seedDemo } from "../src/lib/demo/seed";
import { galleryItems } from "../src/lib/gallery";
import { processGalleryImage } from "../src/lib/gallery-upload";

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });

async function assertDemoDatabase() {
  if (!isDemoMode()) {
    throw new Error("Refused: DEMO_MODE is not \"true\". This script only runs against the demo database.");
  }
  if (await hasDemoMarker(prisma)) return;

  const [orders, users, reports] = await Promise.all([
    prisma.order.count(),
    prisma.userProfile.count(),
    prisma.salesReport.count(),
  ]);
  if (orders + users + reports > 0) {
    throw new Error(
      `Refused: this database has real-looking data (${orders} orders, ${users} users, ${reports} reports) ` +
        "and no demo marker. Point DATABASE_URL at the demo project."
    );
  }
  // Fresh, empty project: claim it as the demo database.
  await prisma.$executeRawUnsafe(`COMMENT ON SCHEMA public IS '${DEMO_MARKER}'`);
  console.log("Marked this database as the demo database.");
}

// Same as prisma/seed.ts: load the gallery from /public once.
async function seedGalleryIfEmpty() {
  if ((await prisma.galleryImage.count()) > 0) return;
  let order = 0;
  for (const item of galleryItems) {
    if (!/\.(jpe?g|png|webp|gif)$/i.test(item.src)) continue;
    const raw = new Uint8Array(await readFile(path.join(process.cwd(), "public", item.src)));
    const data = await processGalleryImage(raw);
    await prisma.galleryImage.create({ data: { data, mimeType: "image/webp", alt: item.alt, sortOrder: order++ } });
  }
  console.log(`Seeded ${order} gallery images.`);
}

async function main() {
  await assertDemoDatabase();
  const result = await seedDemo(prisma);
  await seedGalleryIfEmpty();
  console.log("Demo seed done:", result);
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e instanceof Error ? e.message : e);
    await prisma.$disconnect();
    process.exit(1);
  });
