# Changelog

What changed in each version that went to production. How versions work:
[docs/releases.md](./docs/releases.md).

## 1.4.0 — in progress

- Wages have one place: Absensi. "Upah Karyawan" can't be picked any more for a
  new expense; "Bayar upah" still writes it in Buku Kas by itself
- The HPP takes the wages from Absensi: what the days worked in the last 30 days
  cost, divided by the recipes made in that time. Wages typed under "Gas, Upah,
  dll." count until there is enough to calculate with, never both
- Gas is its own choice under "Bahan Baku & Produksi", with the number of
  bottles. The HPP takes the price per bottle from the latest purchase; only how
  many recipes one bottle lasts is filled in, once. Gas typed under "Gas, Upah,
  dll." counts until both are known, never both
- "Bahan Baku & Produksi" is marked "Masuk HPP" when choosing what an expense is
  for. Fuel and the driver are selling costs: they lower the profit, not the HPP,
  and are no longer suggested under "Gas, Upah, dll."
- The brand of a stock material can be filled in with an expense too, with the
  brands bought before one tap away. One material keeps one name in the recipes,
  whichever brand is bought
- A shop can be entered as "shop - owner", or as the owner alone when it has no
  name; the forms say so
- Scan Nota never picks a shop of another owner. When it isn't sure, it names the
  shops that look alike and leaves the choice open
- "Lainnya (tulis sendiri)" is now "Tidak ada di daftar (tulis sendiri)", so it
  isn't mixed up with the category "Lain-lain"

## 1.3.0 — 2027-01-02

- Employees have a daily wage. Absensi adds up days worked × wage, and "Bayar
  upah" pays the chosen people and writes the expense in Buku Kas by itself. A
  day can't be paid twice, and a payment can be cancelled. "Rekap Upah" shows
  the totals per month and since the first day
- Gas, wages, electricity and the like count in the HPP of every flavor and in
  Catat Produksi: enter the amount and how many recipes it lasts for, or take it
  from the last 30 days of Buku Kas
- A material counted per piece can be used by weight in a recipe (coconut: stock
  in pcs, recipe in kg), and the other way round, once the average weight of one
  piece is filled in
- Special prices of a shop: only the ones it has are listed, and a new one asks
  for the size, the flavors and the price. No more wide table on the phone
- A nota shows "harga khusus", or the price group, next to a price that is not
  the general one. The shop doesn't see it on the invoice
- "Omset per Toko": sales per shop for a month or a year, and per shop the
  months, what it buys and its latest notas
- A shop's name is always shown in full, on more lines when it is long
- Open admin pages update themselves within seconds when another admin saves
  something. A nota that someone else changed meanwhile is not overwritten

## 1.2.1 — 2027-01-02

- Catat Produksi can be saved when an ingredient is short. Its stock goes below
  zero until the purchase or a stock count is entered; the form says which one

## 1.2.0 — 2027-01-01

- A whole price list can be pasted at once on the Produk page, for the general
  prices and for the price groups together. It is shown before it is saved, and
  sizes and groups that don't exist yet are added

## 1.1.2 — 2027-01-01

- A new database starts with the ten flavors and eight sizes, so a nota can be
  written at once. Prices start empty: fill them in on the Produk page or type
  them in the nota

## 1.1.1 — 2027-01-01

- The installed demo has its own icon (the logo in white on red) and is called
  "Sempe Demo", so it can't be confused with the real app. The real app keeps
  its name and icon
- A new nota on the phone always shows every flavor and size. Those without a
  price were hidden as soon as another one had a price; now they say "belum ada
  harga" and the price can be typed in the nota

## 1.1.0 — 2027-01-01

- A new nota on the phone starts tidier: date and shop on one card, the date
  picked with wheels, and "Scan Nota" at the bottom, in reach of the thumb
- "Catat" in the middle of the phone's bottom bar asks: sale or expense. The home
  has both as buttons, and an expense has its own short screen, where a material
  is picked from a list so its stock goes up too
- "Nota tersimpan" stays on the screen after saving. A nota started from the
  round button jumped back to the list before it could be sent
- On the phone the day, month or year of a page stands out as a light card, and in
  Absensi the employees follow right below it
- Small actions are tinted buttons instead of underlined text
- The year in the footer follows the date in Indonesia
- Every date in the admin is picked with the same day, month and year wheels
- The two photos of the box on the website no longer show a mark in the corner,
  and load faster
- The website's menu shows the new logo instead of the name. The installed app has
  it as its icon and on its start screen. The admin menu, the invoice, the
  login and error pages, the footer and the picture shown with a shared link have
  it too, and the browser tab has the cart from the logo

## 1.0.7 — 2027-01-01

- Security updates of the packages the app is built with, among them the
  connection to the database

## 1.0.6 — 2026-12-31

- The real website no longer shows a way to the admin: no link in the footer, a
  neutral login page that search engines skip, and no mention in `robots.txt`.
  The demo keeps its link

## 1.0.5 — 2026-12-31

- The website's menu is balanced: two links on each side of the name

## 1.0.4 — 2026-12-31

- The website shows its own product instead of stand-in portraits, and leaves out
  the email address until the business has one
- The name of the business instead of a stand-in logo, and no made-up reviews
- "Mbak Sempe" (chat and flavor finder) is off on the real website; `PUBLIC_AI=on`
  brings it back

## 1.0.3 — 2026-12-31

- The app can be built on the older Linux of the hosting

## 1.0.2 — 2026-12-31

- The app can be installed with pnpm 11, the version of the hosting

## 1.0.1 — 2026-12-31

- The normal build command also updates the database on the hosting, which
  doesn't offer another one

## 1.0.0 — 2026-12-31

The first version the business runs on: the web becomes the master book for
2027, with Google Sheets as a protected copy.

### Selling
- Receipts (Nota) on phone and desktop, with an A4 invoice image for WhatsApp;
  an unfinished receipt is kept on the phone
- Shops with price groups and special prices, and what each shop still owes (Piutang)
- Selling price history

### Money
- Daily cash book, one cash balance (Kas), profit and loss, and a yearly recap
- Yearly books in Google Sheets, and the monthly history of the old workbooks

### Production
- Raw materials and packaging with stock counts and price alerts
- Recipes with cost per product (HPP) and the profit of each batch
- Production recorded as it was counted: packages, leftovers and repacking
- Finished goods stock, attendance, production plan, shopping list and the
  target for the Lebaran season

### AI
- Admin assistant that answers from the books, measured with evals
- Photo of a handwritten receipt → draft
- "Mbak Sempe" chat for visitors, and a page that monitors AI use and cost

### Admin
- Phone layout like a banking app, installable, with reminders
- Full backup download, with a tested restore
- Version number in the Akun page and the desktop sidebar
- Admins can sign in straight with Google, without Supabase
- Production can run on ordinary Node.js hosting; its build updates the database first
- Runs on MySQL and MariaDB as well as PostgreSQL, tested to give the same results
- Fixed: two phones adding the same new shop at the same moment no longer gives an error
- Fixed: two phones paying the same debt at the same moment can no longer pay it twice
- Fixed: "Coba lagi" after a lost connection no longer records the same sale, payment or stock twice

### Website
- Orders go through WhatsApp only; the cart and customer accounts are switched off
- New WhatsApp number

### Security
- Next.js security update and security headers
- Admin sessions check the role again every hour
