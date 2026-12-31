// One A4 page of the invoice, drawn on the server by next/og (Satori) into a
// PNG. Satori supports flexbox and a subset of CSS only: every element with
// more than one child needs display:flex, and styles are inline. Fonts: Plus
// Jakarta Sans 400/600/800 (see the image route). How the order is split over
// pages: paginate() in lib/invoice.ts.

import type { CSSProperties, ReactNode } from "react";
import { contact } from "@/lib/contact";
import { rupiahText } from "@/lib/nota";
import { MAX_OTHER_DEBTS, PAGE, invoiceSummary, shortDate, type InvoiceData, type InvoicePage } from "@/lib/invoice";

const C = {
  paper: "#fffdf9",
  ink: "#3d2c1e",
  muted: "#8a7666",
  line: "#eadfd2",
  soft: "#fbf6ef",
  brown: "#8c5a3c",
  terracotta: "#a64b2a",
  gold: "#d4af37",
  olive: "#4a5d4e",
  oliveSoft: "#e5ebe4",
  rose: "#9f1239",
  roseSoft: "#fdecee",
};

const PAD = 80; // side margin, about 13.5 mm on paper
const row: CSSProperties = { display: "flex", flexDirection: "row" };
const col: CSSProperties = { display: "flex", flexDirection: "column" };

function Label({ children }: { children: ReactNode }) {
  return (
    <div style={{ display: "flex", fontSize: 22, fontWeight: 600, letterSpacing: 2, textTransform: "uppercase", color: C.terracotta }}>
      {children}
    </div>
  );
}

function Money({ value, size = 28, weight = 600, color = C.ink }: { value: number; size?: number; weight?: number; color?: string }) {
  return <div style={{ display: "flex", fontSize: size, fontWeight: weight, color }}>{rupiahText(value)}</div>;
}

// The round logo, one SVG that the image route reads and
// gives as a data URI.
function LogoMark({ src, size }: { src: string; size: number }) {
  // eslint-disable-next-line @next/next/no-img-element -- next/image does not work in Satori
  return <img src={src} alt="" width={size} height={size} />;
}

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ ...row, marginTop: 8 }}>
      <div style={{ display: "flex", color: C.muted, marginRight: 14 }}>{label}</div>
      <div style={{ display: "flex", fontWeight: 600 }}>{value}</div>
    </div>
  );
}

// Page 1: brand, address and contact on the left, title and number on the right.
function FullHeader({ d, logo }: { d: InvoiceData; logo: string }) {
  return (
    <div style={{ ...row, justifyContent: "space-between", alignItems: "flex-start" }}>
      <div style={{ ...col, width: 640 }}>
        <div style={{ ...row, alignItems: "center" }}>
          <LogoMark src={logo} size={104} />
          <div style={{ ...col, marginLeft: 22 }}>
            <div style={{ display: "flex", fontSize: 38, fontWeight: 800, color: C.ink }}>Sempe Dollar Murni</div>
            <div style={{ display: "flex", fontSize: 22, color: C.brown, marginTop: 2 }}>Kue Sempe · Temanggung</div>
          </div>
        </div>
        <div style={{ ...col, marginTop: 14, fontSize: 21, color: C.muted, lineHeight: 1.45 }}>
          <div style={{ display: "flex" }}>{contact.address}</div>
          <div style={{ display: "flex", marginTop: 6 }}>WhatsApp {contact.whatsappDisplay}</div>
        </div>
      </div>
      <div style={{ ...col, alignItems: "flex-end" }}>
        <div style={{ display: "flex", fontSize: 66, fontWeight: 800, letterSpacing: 4, color: C.terracotta, lineHeight: 1 }}>INVOICE</div>
        <div style={{ display: "flex", fontSize: 24, fontWeight: 600, color: C.brown, marginTop: 10 }}>Nota Pesanan</div>
        <div style={{ ...col, marginTop: 20, alignItems: "flex-end", fontSize: 22 }}>
          <Meta label="No. Nota" value={d.code || "-"} />
          <Meta label="Tanggal" value={d.date ? shortDate(d.date) : "-"} />
        </div>
      </div>
    </div>
  );
}

// A long shop name is shortened in the one-line header of later pages (page 1
// shows it in full).
const short = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

// Later pages: one line that says whose invoice this is.
function ShortHeader({ d, logo }: { d: InvoiceData; logo: string }) {
  return (
    <div style={{ ...row, justifyContent: "space-between", alignItems: "center" }}>
      <div style={{ ...row, alignItems: "center", width: 700 }}>
        <LogoMark src={logo} size={68} />
        <div style={{ ...col, marginLeft: 16 }}>
          <div style={{ display: "flex", fontSize: 28, fontWeight: 800 }}>Sempe Dollar Murni</div>
          <div style={{ display: "flex", fontSize: 21, color: C.muted }}>{`Kepada ${short(d.customer || "Pembeli", 44)}`}</div>
        </div>
      </div>
      <div style={{ ...col, alignItems: "flex-end", flexShrink: 0 }}>
        <div style={{ display: "flex", fontSize: 34, fontWeight: 800, letterSpacing: 3, color: C.terracotta }}>INVOICE</div>
        <div style={{ display: "flex", fontSize: 21, color: C.muted }}>{`No. Nota ${d.code || "-"} (lanjutan)`}</div>
      </div>
    </div>
  );
}

// Column widths of the order table.
const W = { no: 64, qty: 100, price: 210, amount: 240 };

function OrderTable({ rows }: { rows: InvoicePage["rows"] }) {
  return (
    <div style={{ ...col, marginTop: 34, borderRadius: 18, overflow: "hidden", border: `2px solid ${C.line}` }}>
      <div style={{ ...row, background: C.terracotta, color: "#fff", fontSize: 22, fontWeight: 600, padding: "20px 24px" }}>
        <div style={{ display: "flex", width: W.no }}>No</div>
        <div style={{ display: "flex", flexGrow: 1 }}>Pesanan</div>
        <div style={{ display: "flex", width: W.qty, justifyContent: "center" }}>Qty</div>
        <div style={{ display: "flex", width: W.price, justifyContent: "flex-end" }}>Harga</div>
        <div style={{ display: "flex", width: W.amount, justifyContent: "flex-end" }}>Jumlah</div>
      </div>
      {rows.map(({ no, line: l }, i) => (
        <div
          key={no}
          style={{
            ...row,
            alignItems: "center",
            padding: "18px 24px",
            fontSize: 25,
            background: no % 2 ? C.paper : C.soft,
            borderTop: i ? `1px solid ${C.line}` : "none",
          }}
        >
          <div style={{ display: "flex", width: W.no, color: C.muted }}>{no}</div>
          {/* gap (not a margin), so a size that wraps to line 2 isn't indented */}
          <div style={{ ...row, flexGrow: 1, flexWrap: "wrap", width: 1, paddingRight: 16, columnGap: 10 }}>
            <div style={{ display: "flex", fontWeight: 600 }}>{l.name}</div>
            <div style={{ display: "flex", color: C.brown }}>{l.size}</div>
          </div>
          <div style={{ display: "flex", width: W.qty, justifyContent: "center", fontWeight: 600 }}>{l.qty}</div>
          <div style={{ display: "flex", width: W.price, justifyContent: "flex-end", color: C.muted }}>{rupiahText(l.unitPrice)}</div>
          <div style={{ display: "flex", width: W.amount, justifyContent: "flex-end", fontWeight: 600 }}>{rupiahText(l.amount)}</div>
        </div>
      ))}
    </div>
  );
}

// Total, payment status, the shop's other unpaid receipts and the note.
function Closing({ d, hasTable }: { d: InvoiceData; hasTable: boolean }) {
  const s = invoiceSummary(d);
  const shownDebts = d.otherDebts.slice(0, MAX_OTHER_DEBTS);
  const hiddenDebts = d.otherDebts.slice(MAX_OTHER_DEBTS);
  return (
    <div style={{ ...col }}>
      <div style={{ ...row, justifyContent: "flex-end", marginTop: hasTable ? 28 : 34 }}>
        <div
          style={{
            ...row,
            width: 600,
            justifyContent: "space-between",
            alignItems: "center",
            background: C.ink,
            color: "#fff",
            borderRadius: 18,
            padding: "22px 28px",
          }}
        >
          <div style={{ display: "flex", fontSize: 24, fontWeight: 600, letterSpacing: 2 }}>TOTAL</div>
          <Money value={s.total} size={38} weight={800} color="#fff" />
        </div>
      </div>

      {s.paidOff ? (
        <div style={{ ...row, justifyContent: "flex-end", marginTop: 20 }}>
          <div
            style={{
              display: "flex",
              padding: "12px 26px",
              borderRadius: 999,
              border: `3px solid ${C.olive}`,
              color: C.olive,
              background: C.oliveSoft,
              fontSize: 26,
              fontWeight: 800,
              letterSpacing: 3,
            }}
          >
            LUNAS
          </div>
        </div>
      ) : (
        <div style={{ ...row, justifyContent: "flex-end", marginTop: 20 }}>
          <div style={{ ...col, width: 600, fontSize: 24 }}>
            <div style={{ ...row, justifyContent: "space-between", padding: "0 28px" }}>
              <div style={{ display: "flex", color: C.muted }}>Sudah dibayar</div>
              <Money value={s.paid} size={26} />
            </div>
            <div
              style={{
                ...row,
                justifyContent: "space-between",
                alignItems: "center",
                marginTop: 14,
                padding: "16px 28px",
                borderRadius: 16,
                background: C.roseSoft,
                color: C.rose,
              }}
            >
              <div style={{ display: "flex", fontWeight: 600 }}>Belum dibayar</div>
              <Money value={s.remaining} size={30} weight={800} color={C.rose} />
            </div>
          </div>
        </div>
      )}

      {d.otherDebts.length > 0 && (
        <div style={{ ...col, marginTop: 40, padding: "26px 30px", borderRadius: 20, border: `2px solid ${C.line}`, background: C.soft }}>
          <Label>Tagihan lain yang belum lunas</Label>
          <div style={{ display: "flex", fontSize: 20, color: C.muted, marginTop: 6 }}>Per {shortDate(d.asOf)}</div>
          <div style={{ ...col, marginTop: 14 }}>
            {shownDebts.map((o, i) => (
              <div
                key={i}
                style={{ ...row, justifyContent: "space-between", alignItems: "center", height: 58, fontSize: 23, borderTop: i ? `1px solid ${C.line}` : "none" }}
              >
                <div style={{ ...row }}>
                  <div style={{ display: "flex", fontWeight: 600 }}>{o.label}</div>
                  {o.date && <div style={{ display: "flex", color: C.muted, marginLeft: 12 }}>{shortDate(o.date)}</div>}
                </div>
                <Money value={o.remaining} size={24} />
              </div>
            ))}
            {hiddenDebts.length > 0 && (
              <div
                style={{ ...row, justifyContent: "space-between", height: 50, alignItems: "center", fontSize: 22, color: C.muted, borderTop: `1px solid ${C.line}` }}
              >
                <div style={{ display: "flex" }}>{`+ ${hiddenDebts.length} tagihan lain`}</div>
                <div style={{ display: "flex" }}>{rupiahText(hiddenDebts.reduce((t, o) => t + o.remaining, 0))}</div>
              </div>
            )}
          </div>
          <div style={{ ...row, justifyContent: "space-between", alignItems: "center", marginTop: 16, paddingTop: 18, borderTop: `2px solid ${C.ink}` }}>
            <div style={{ display: "flex", fontSize: 24, fontWeight: 800 }}>Total semua yang belum dibayar</div>
            <Money value={s.owedAll} size={32} weight={800} color={C.rose} />
          </div>
        </div>
      )}

      {d.note.trim() && (
        <div style={{ ...col, marginTop: 36 }}>
          <Label>Catatan</Label>
          <div style={{ display: "flex", fontSize: 23, color: C.ink, marginTop: 10, lineHeight: 1.5 }}>{d.note.trim()}</div>
        </div>
      )}
    </div>
  );
}

export default function InvoiceImage({ data: d, page: p, logo }: { data: InvoiceData; page: InvoicePage; logo: string }) {
  return (
    <div style={{ ...col, width: PAGE.width, height: PAGE.height, background: C.paper, color: C.ink, fontFamily: "Jakarta" }}>
      <div style={{ display: "flex", height: 14, background: C.terracotta }} />

      <div style={{ ...col, flexGrow: 1, padding: `48px ${PAD}px 0` }}>
        {p.first ? <FullHeader d={d} logo={logo} /> : <ShortHeader d={d} logo={logo} />}
        <div style={{ display: "flex", height: 2, background: C.line, marginTop: p.first ? 36 : 28 }} />

        {p.first && (
          <div style={{ ...col, marginTop: 30 }}>
            <Label>Kepada</Label>
            <div style={{ display: "flex", fontSize: 38, fontWeight: 800, marginTop: 10 }}>{d.customer || "Pembeli"}</div>
            {d.customerContact && <div style={{ display: "flex", fontSize: 22, color: C.muted, marginTop: 6 }}>{d.customerContact}</div>}
          </div>
        )}

        {p.rows.length > 0 && <OrderTable rows={p.rows} />}
        {p.last && <Closing d={d} hasTable={p.rows.length > 0} />}

        {/* Push the footer to the bottom of the page */}
        <div style={{ display: "flex", flexGrow: 1 }} />

        {p.last ? (
          <div style={{ ...col, alignItems: "center", paddingTop: 40 }}>
            <div style={{ display: "flex", fontSize: 28, fontWeight: 800, color: C.ink }}>Terima kasih atas pesanannya!</div>
            <div style={{ display: "flex", fontSize: 20, color: C.muted, marginTop: 8 }}>
              {`Pertanyaan soal pesanan: WhatsApp ${contact.whatsappDisplay}`}
            </div>
          </div>
        ) : (
          <div style={{ display: "flex", justifyContent: "center", fontSize: 22, fontWeight: 600, color: C.brown, paddingTop: 30 }}>
            Bersambung ke halaman berikutnya
          </div>
        )}
        <div style={{ ...row, justifyContent: "flex-end", alignItems: "center", height: 40, fontSize: 19, color: C.muted, margin: "10px 0 14px" }}>
          {p.count > 1 ? `Halaman ${p.page} dari ${p.count}` : ""}
        </div>
      </div>

      <div style={{ ...row, height: 26 }}>
        <div style={{ display: "flex", flexGrow: 3, background: C.terracotta }} />
        <div style={{ display: "flex", flexGrow: 1, background: C.gold }} />
        <div style={{ display: "flex", flexGrow: 1, background: C.brown }} />
      </div>
    </div>
  );
}
