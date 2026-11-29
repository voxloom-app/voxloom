# #204 delta design review: cc3a28c → 8218fd2

- **Head:** `8218fd2d4f1c741fbe2f01ea228615d064f7dab3` (tree `30ad9f42`), base main `16aac98`. My PASS at cc3a28c is void.
- **Method:** read-only, plain `gh`/git. The box had been reset, so I ran `tools-doctor` (OK) and reinstalled dependencies with `npm ci`.

## Verdict: **PASS**
This covers the badge, the label and the six-segment filter at 8218fd2. Nothing is requested.

Still owed: the Mac on-device check, including the History filter at 640px + Large text. Merging is Kyle's call.

## 1. Diff
**No rebase.** `16aac98..8218fd2` is `cc3a28c` plus one commit, `8218fd2` "Bump history to v3 so older builds refuse Pasted rows". The base is unchanged, so there's no base noise. Files changed in that commit:

| Area | Change | Design/UI relevance |
|---|---|---|
| `src/styles/history.css` | `+.history-tools .seg { flex-wrap: wrap; max-width: 100%; }` with a comment | The **only app-UI change**. It's my nit 1, verbatim. |
| `src/services/history/format.ts` | `HISTORY_FILE_VERSION` 2→3; readable versions [1,2,3] | Not UI. History format v3 is Kyle's decision B (6:08 PM ET on 11-27, recorded in the PR body). |
| `src-tauri/src/history/encrypted.rs` (+ tests) | The encrypted store accepts version 3 | Not UI. |
| `PRIVACY.md` | +4 lines: "History written by this version uses format version 3, which adds the Pasted result. Versions that read only formats 1 and 2 refuse it and leave the file untouched, so they show no history until you upgrade again." | **User-facing doc copy, not app UI.** Accurate, plain and consistent with "Pasted". No change needed. |
| `tests/unit/*` | New historyV3 tests and v3 expectations | — |

- `Badge.tsx`, `History.tsx`, `HistoryRow.tsx`, `ui-display.css`, `messages.ts` and the docs/README are **unchanged** since cc3a28c. No in-app strings changed.
- Dev's claim holds for the app UI. The other user-facing change is the PRIVACY.md paragraph above, and it's fine.
- **Side effect, not a regression:** on upgrade, every v2 file now goes through the existing backup-then-migrate path, which v1 already used. If the backup fails, the existing toast "History file version 2 needs migration (backup failed: no file was backed up; file left untouched)" appears and History is empty. I saw this with a mock that has no backup command (`renders/` aren't affected, because the final renders use a v3 file). In the real app the backup command exists, and `historyV3`/`preHydrateDictation` cover this path. It belongs on the Mac/QA upgrade check, which the PR already lists.

**CI:** 16/16 pass, **CodeQL included** ("Analyze (swift)" now passes). `gh pr view` reports the PR as MERGEABLE. Locally, `vitest` at 8218fd2 gives 2798 passed, 2 skipped.

## 2. Renders (`renders/`, 2x, light and dark)
- **Builds:** `r8218-*` (8218fd2, v3 history file) and `cc3-*` (cc3a28c, the same rows in a v2 file).
- **History rows:** Inserted, Pasted, Copied, Failed, legacy Unverified, and Unverified with `mayHaveInserted`.
- **Shots per config:** `-tools-all`, `-tools-pasted` (Pasted selected), `-tools-pasted-focus` (keyboard focus ring) and `-page-pasted` (filtered list).
- **Measurements:** `meta-*.json`.

| Config | Filter rows | Filter / content width | Truncated | Overlaps search or list | Horizontal scroll |
|---|---|---|---|---|---|
| 1120 | 1 | 389 / 389, same row as search | none | no | no |
| 640, normal text | 1 | 389 / 420 | none | no | no |
| 640, Large text | **1** | 419.5 / 420 (0.5 px spare) | none | no | no |
| Forced: 640 at `--ts 1.3` | **2** (5 + "Unverified") | 420 / 420 | none | no | no (cc3a28c: **clipped "Unverif…" plus horizontal scroll**) |
| Forced: 560 (below `minWidth`) + Large | **2** (5 + "Unverified") | 340 / 340 | none | no | no (cc3a28c: clipped plus horizontal scroll) |

- **Normal sizes do not wrap.** 1120, 640 and 640 + Large text are **pixel-identical to cc3a28c** in all four shots, light and dark. See `parity-vs-cc3a28c.txt`.
- **The forced wrap is clean** (`compare-wrap-2x.png`):
  - The grey track grows to two rows, keeping its 2px padding and 8px radius.
  - The second row starts at the same left edge (204 px). The row gap is 2px, the same as the gap between segments.
  - The segments keep their 6px rounding and 32px height, and every segment stays inside the track.
  - Nothing overlaps the search box above or the list below (12px gap to the list, unchanged).
  - The selected segment and its focus ring render correctly on either row.
  - A single "Unverified" segment sits alone on row 2 at these sizes. That's acceptable for a fallback that only appears beyond Large text or below the minimum window width.
- **Pasted selected:** the filtered list shows only the Pasted row on both heads.

## Files
- `REVIEW-8218fd2.md`
- `delta-src.diff`, `pr204-body.md`
- `renders/` with `meta-r8218.json` and `meta-cc3.json`
- `parity-vs-cc3a28c.txt`, `compare-wrap-2x.png`
- `shoot-delta.cjs`

The full-cc3a28c review folder (`/workspace/pr204-review/REVIEW.md` and its renders) was lost in the box reset. Its REVIEW.md stays pinned on `review-assets/pr-204` at `6e1d3f7`.
