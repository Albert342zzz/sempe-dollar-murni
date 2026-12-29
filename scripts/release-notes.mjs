// Reads CHANGELOG.md: the notes of one version, and whether it can be released.
// Headings look like "## 1.0.0 — 2027-01-01", or "## 1.0.0 — in progress".

const RELEASE = /^\d+\.\d+\.\d+$/;

/** @param {string} changelog @param {string} version */
export function section(changelog, version) {
  const lines = changelog.replace(/\r\n/g, "\n").split("\n");
  const start = lines.findIndex((l) => l === `## ${version}` || l.startsWith(`## ${version} `));
  if (start < 0) return null;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => l.startsWith("## "));
  return { heading: lines[start], notes: (end < 0 ? rest : rest.slice(0, end)).join("\n").trim() };
}

/** What still has to be done before this version can go to production, or null.
 * @param {string} changelog @param {string} version @returns {string | null} */
export function problem(changelog, version) {
  if (!RELEASE.test(version)) return `package.json says ${version}: take off the "-rc" part first.`;
  const s = section(changelog, version);
  if (!s) return `CHANGELOG.md has no "## ${version}" section.`;
  if (!/ — \d{4}-\d{2}-\d{2}$/.test(s.heading)) return `CHANGELOG.md: give ${version} its release date ("## ${version} — YYYY-MM-DD").`;
  if (!s.notes) return `CHANGELOG.md: the ${version} section is empty.`;
  return null;
}
