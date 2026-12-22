// Minimal Google Sheets API client authenticated as a service account.
// The service account can only open files that were shared with its email,
// so the app touches nothing in the owner's Drive except those files.
//
// Env:
//   GOOGLE_SERVICE_ACCOUNT_EMAIL  e.g. sempe-sheets@my-project.iam.gserviceaccount.com
//   GOOGLE_PRIVATE_KEY            the "private_key" from the JSON key file
//                                 (literal "\n" sequences are accepted)

import { SignJWT, importPKCS8 } from "jose";

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const API = "https://sheets.googleapis.com/v4/spreadsheets";
const SCOPE = "https://www.googleapis.com/auth/spreadsheets";

export function serviceAccountEmail(): string | null {
  return process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim() || null;
}

export function isSheetsConfigured(): boolean {
  return !!serviceAccountEmail() && !!process.env.GOOGLE_PRIVATE_KEY?.trim();
}

let cached: { token: string; expires: number } | null = null;

async function accessToken(): Promise<string> {
  if (cached && cached.expires > Date.now() + 60_000) return cached.token;
  const email = serviceAccountEmail();
  const rawKey = process.env.GOOGLE_PRIVATE_KEY;
  if (!email || !rawKey) throw new SheetsError("Google Sheets belum dikonfigurasi di server.");

  const key = await importPKCS8(rawKey.replace(/\\n/g, "\n").trim(), "RS256");
  const assertion = await new SignJWT({ scope: SCOPE })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuer(email)
    .setAudience(TOKEN_URL)
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(key);

  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
    cache: "no-store",
  });
  if (!res.ok) throw new SheetsError("Gagal login ke Google. Periksa kunci service account di server.");
  const json = (await res.json()) as { access_token: string; expires_in: number };
  cached = { token: json.access_token, expires: Date.now() + json.expires_in * 1000 };
  return json.access_token;
}

// Error with a message that is safe to show to the admin.
export class SheetsError extends Error {}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const token = await accessToken();
  const res = await fetch(`${API}/${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...init?.headers },
    cache: "no-store",
  });
  if (res.ok) return (await res.json()) as T;

  const detail = await res.text().catch(() => "");
  console.error("Google Sheets API error", res.status, detail.slice(0, 500));
  if (res.status === 403 || res.status === 404) {
    throw new SheetsError(
      `Spreadsheet tidak bisa dibuka. Pastikan file sudah di-share ke ${serviceAccountEmail()} sebagai Editor.`
    );
  }
  if (res.status === 429) throw new SheetsError("Google sedang membatasi permintaan. Coba lagi sebentar lagi.");
  throw new SheetsError(`Google Sheets menolak permintaan (kode ${res.status}).`);
}

export type SheetProps = { sheetId: number; title: string; index: number };
export type SheetInfo = SheetProps & { protections: string[] }; // descriptions of its protected ranges

export async function getSheets(spreadsheetId: string): Promise<{ title: string; sheets: SheetInfo[] }> {
  const data = await call<{
    properties: { title: string };
    sheets: { properties: SheetProps; protectedRanges?: { description?: string }[] }[];
  }>(
    `${encodeURIComponent(spreadsheetId)}?fields=properties.title,sheets(properties(sheetId,title,index),protectedRanges(description))`
  );
  return {
    title: data.properties.title,
    sheets: data.sheets.map((s) => ({ ...s.properties, protections: (s.protectedRanges ?? []).map((p) => p.description ?? "") })),
  };
}

export type BatchReply = { replies?: { addSheet?: { properties: SheetProps } }[] };

export function batchUpdate(spreadsheetId: string, requests: object[]): Promise<BatchReply> {
  return call<BatchReply>(`${encodeURIComponent(spreadsheetId)}:batchUpdate`, {
    method: "POST",
    body: JSON.stringify({ requests }),
  });
}

// Raw cell values of a whole tab: numbers stay numbers and dates come back as
// serial numbers, the same shape the Excel parser reads.
export async function getTabValues(spreadsheetId: string, tab: string): Promise<unknown[][]> {
  const range = encodeURIComponent(`'${tab.replace(/'/g, "''")}'`);
  const data = await call<{ values?: unknown[][] }>(
    `${encodeURIComponent(spreadsheetId)}/values/${range}?valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=SERIAL_NUMBER`
  );
  return data.values ?? [];
}

// Accept a full Sheets link or a bare ID.
export function parseSpreadsheetId(input: string): string | null {
  const text = input.trim();
  const fromUrl = /\/spreadsheets\/d\/([a-zA-Z0-9_-]{20,})/.exec(text);
  if (fromUrl) return fromUrl[1];
  return /^[a-zA-Z0-9_-]{20,}$/.test(text) ? text : null;
}

export const spreadsheetUrl = (id: string) => `https://docs.google.com/spreadsheets/d/${id}/edit`;
