// The version shown in the admin (docs/releases.md). The number is the one in
// package.json; "-rc.1" at the end means it is still being tried out on the
// demo. Many changes share one rc number, so there the Git commit is shown too.
// Server only: the browser gets the finished label.
import { version } from "../../package.json";

export function versionLabel(v: string, commit?: string): string {
  return v.includes("-") && commit ? `${v} (${commit.slice(0, 7)})` : v;
}

// Vercel sets the commit of every deployment; locally there is none.
export const appVersion = () => versionLabel(version, process.env.VERCEL_GIT_COMMIT_SHA);
