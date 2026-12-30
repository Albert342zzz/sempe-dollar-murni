# Versions and releases

Demo and production share one series of numbers. The demo is ahead: a version
is tried out there as a candidate (`-rc`), then released to production.

| Stage | Demo | Production |
| --- | --- | --- |
| Before go-live | 1.0.0-rc.1 | older code, no number |
| Go-live | 1.0.0 | **1.0.0** |
| New work on the demo | 1.1.0-rc.1 | 1.0.0 |
| Released | 1.1.0 | **1.1.0** |

The number is `version` in `package.json`. The admin shows it on the Akun page
(phone) and at the bottom of the sidebar (desktop); a candidate also shows its
Git commit, because many changes share one `-rc` number.

Which part goes up ([semantic versioning](https://semver.org)):

| | When | Example |
| --- | --- | --- |
| 1.0.**1** | only small fixes | a new WhatsApp number |
| 1.**1**.0 | something new | selling price history |
| **2**.0.0 | a big change in how the business uses it | the WhatsApp agent |

## While working on the demo

- [ ] First change after a release: raise the version (`1.1.0-rc.1`) and add
      `## 1.1.0 — in progress` to `CHANGELOG.md`
- [ ] Every change somebody would notice gets a line there. The repo is public:
      no real names, shops or amounts

## Releasing

1. On `demo`, in one pull request: take `-rc.1` off the version in
   `package.json`, and put the date in the changelog heading
   (`## 1.1.0 — 2027-02-01`).
2. Merge `demo` into the release branch and open the pull request to `main`.
   "Version is ready" fails while the version is still a candidate, has no
   dated notes, or was released before.
3. Back up the production database (Akun → Unduh cadangan).
4. Merge. Hostinger builds `main`; `pnpm build:hosting` applies the pending
   migrations first, and when one fails the old version stays online. The
   Release workflow makes the tag (`v1.1.0`) and the GitHub Release from the
   changelog.
5. Check that the admin shows the new number.

An urgent fix while the demo already has newer work: branch from `main`, raise
the last number (1.0.1), pull request to `main`, then merge `main` into `demo`.

## Going back

Hostinger → the website → Deployments → an earlier one → roll back (it keeps the
last two). On the demo: Vercel → Deployments → Promote. That brings back the code,
not the data: the database keeps its newer tables and entries. Restore a backup
only if the data itself is wrong; it loses everything entered after it.
