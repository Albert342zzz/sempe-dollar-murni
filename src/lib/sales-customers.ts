// The shop list ("Daftar toko"). Names typed on receipts are matched without
// caring about case or extra spaces, so "Mawar Indah" and "mawar  indah" are the
// same shop.

import { prisma } from "@/lib/prisma";
import { cleanCustomerName, customerKey } from "@/lib/customer-key";

export { cleanCustomerName, customerKey };

type Db = Pick<typeof prisma, "salesCustomer">;

// The customer id for a typed name, adding the shop to the list when new.
// Empty names stay unlinked.
export async function customerIdFor(name: string, db: Db = prisma): Promise<number | null> {
  const clean = cleanCustomerName(name);
  if (!clean) return null;
  const c = await db.salesCustomer.upsert({
    where: { key: customerKey(clean) },
    create: { name: clean, key: customerKey(clean) },
    update: {},
    select: { id: true },
  });
  return c.id;
}

// Ids for many names at once (Excel upload, Sheets import).
export async function customerIdsFor(names: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  for (const name of new Set(names.map(cleanCustomerName).filter(Boolean))) {
    const id = await customerIdFor(name);
    if (id) out.set(customerKey(name), id);
  }
  return out;
}
