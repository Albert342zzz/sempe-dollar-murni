// The backup file: gzipped lines of JSON (no prisma, no network).
//
//   {"backup":"sempe-dollar-murni","version":1,"createdAt":…,"migration":…,"tables":[…]}
//   {"t":"Flavor","r":{…}}        one line per row, parents before children
//   {"end":true,"rows":123}       missing when the download was cut off

export const BACKUP_NAME = "sempe-dollar-murni";
export const BACKUP_VERSION = 1;

export type BackupHeader = { backup: string; version: number; createdAt: string; migration: string; tables: string[] };
export type Reference = { child: string; parent: string };
export type Backup = { header: BackupHeader; rows: Map<string, string[]>; total: number };

// Tables ordered so that a row's parents are always written before it.
export function parentsFirst(tables: string[], references: Reference[]): string[] {
  const out: string[] = [];
  const left = new Set([...tables].sort());
  while (left.size) {
    const ready = [...left].filter((t) => !references.some((r) => r.child === t && r.parent !== t && left.has(r.parent)));
    if (!ready.length) throw new Error(`Tables refer to each other in a circle: ${[...left].join(", ")}`);
    for (const t of ready) {
      out.push(t);
      left.delete(t);
    }
  }
  return out;
}

// The rows stay JSON text: numbers and dates reach the database exactly as
// they left it, without passing through JavaScript numbers.
export function parseBackup(text: string): Backup {
  const lines = text.split("\n").filter(Boolean);
  const header = JSON.parse(lines[0] ?? "{}") as BackupHeader;
  if (header.backup !== BACKUP_NAME) throw new Error("This is not a backup of this website.");
  if (header.version !== BACKUP_VERSION) throw new Error(`Unknown backup version ${header.version}.`);

  const end = lines.length > 1 ? (JSON.parse(lines[lines.length - 1]) as { end?: boolean; rows?: number }) : {};
  const total = lines.length - 2;
  if (!end.end || end.rows !== total) throw new Error("The backup is incomplete: the download was cut off.");

  const rows = new Map<string, string[]>(header.tables.map((t) => [t, []]));
  for (const line of lines.slice(1, -1)) {
    const m = /^\{"t":"([^"]+)","r":(.*)\}$/.exec(line);
    const list = m && rows.get(m[1]);
    if (!list) throw new Error(`Unreadable line in the backup: ${line.slice(0, 60)}`);
    list.push(m[2]);
  }
  return { header, rows, total };
}

export const headerLine = (h: Omit<BackupHeader, "backup" | "version">) =>
  JSON.stringify({ backup: BACKUP_NAME, version: BACKUP_VERSION, ...h }) + "\n";
export const rowLine = (table: string, json: string) => `{"t":${JSON.stringify(table)},"r":${json}}\n`;
export const endLine = (rows: number) => JSON.stringify({ end: true, rows }) + "\n";
