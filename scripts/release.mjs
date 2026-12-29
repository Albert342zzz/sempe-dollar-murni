// Used by .github/workflows/release.yml; also works by hand.
//   node scripts/release.mjs check   can the version in package.json be released?
//   node scripts/release.mjs notes   its part of CHANGELOG.md
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { problem, section } from "./release-notes.mjs";

const { version } = JSON.parse(readFileSync("package.json", "utf8"));
const changelog = readFileSync("CHANGELOG.md", "utf8");

if (process.argv[2] === "notes") {
  console.log(section(changelog, version)?.notes ?? "");
} else {
  const tagged = () => execFileSync("git", ["ls-remote", "--tags", "origin", `refs/tags/v${version}`]).toString().trim();
  const why = problem(changelog, version) ?? (tagged() ? `v${version} was released before: raise the version in package.json.` : null);
  if (why) {
    console.error(`Not ready for production. ${why}`);
    process.exit(1);
  }
  console.log(`v${version} can be released.`);
}
