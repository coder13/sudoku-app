# Sudoku Coach import work handoff

Branch: `codex/coach-knight-pair`\
Worktree: `/Users/cailyn/.codex/worktrees/sudoku-coach-import`\
Base: `origin/main` at `4d1f376d3ce5e9c28dbdc5a46260b69337776158` when prepared.

This PR gathers the import work currently in the dedicated worktree. It is an
incremental compatibility effort, not a claim that every Sudoku Coach puzzle
imports. The parser should preserve every encoded rule or reject the whole
source. Prefer reusable structural decoding; use an exact source fingerprint
only when the export omits authored meaning or an identity such as its title.

## Included changes

- Imports explicitly styled, translucent, full-cell, unrotated rectangular
  `cosmeticShape` layers as generic cosmetic tile artwork. The decoder leaves
  other shapes available to semantic decoders and rejects unsupported corner
  snapping and invalid geometry. Synthetic unrelated-shape tests cover this
  rule; the complete Coach corpus covers semantic decoders such as Code
  Cracker's Inside Grid.
- Preserves the reviewed M38Z Windoku V artwork while keeping its title source
  fingerprint separate from generic artwork interpretation.
- Preserves cosmetic tile borders through authored-artwork validation, game
  storage, share import, the Cloudflare share endpoint, and SVG rendering.
  This allows classic 9×9 artwork to round-trip without pretending the artwork
  is an engine rule.
- Imports the reviewed Underpromotion square markers as visual overlays only,
  according to the user's explicit direction. The export's marker pattern and
  source description do not become a disjunctive engine constraint. Its
  reviewed source identity is used only to retain the title and distinguish
  this authored visual meaning from arbitrary colored cells.
- Reduces Jigsaw region and related-cell tint opacity to 20% so ordinary digit
  highlights remain visible. The 5×5 Storybook previews were approved. A new
  9×9 Coach preview was added to match the published board; the current
  Storybook session remains stuck on its loading message and that preview has
  not been visually verified.
- Updates the Coach import corpus expectations to 126 preserved source codes.

## Local verification

- Full Coach import/Preview smoke: 13 tests passed against 126 exports. This
  covers whole-import rejection controls, supported Preview preparation,
  public sharing/reopen paths, and unknown-field mutation checks.
- TypeScript `tsc --noEmit` and `git diff --check` passed after the latest
  `origin/main` merge and Storybook story addition.
- The full application suite and focused import/engine/Wasm contracts passed
  in the preceding verification pass documented in the private local queue.
- `npm run check` previously stopped at `build:collections` with an `EPERM`
  unlink error in this managed worktree; the worktree is outside the writable
  project root. TypeScript itself passed. Re-run CI checks on the PR runner.
- F1aa “Crust of Void [II]” reaches validated Preview with bounded partial
  domain pruning, but Preview success does not prove uniqueness. Its source
  provides no completion. Prior solver experiments are recorded in the local
  queue and were reverted when they did not improve this case.

## Issue and source queue

- #644 is closed by merged PR #643. Its M38Z import regression is included in
  the corpus. The current PR generalizes the rectangular artwork handling.
- #7 remains open: coverage is a reviewed corpus, not every Coach puzzle or
  every mixed-rule combination.
- #666 (Outside of the Box / 9J9J) still needs the exact Copy → Puzzle export
  to establish the mapping between its two extra-region cells and sandwich
  clues. The public page describes the authored rule, but the export code is
  not present in the issue or comments as of this handoff. Do not guess the
  mapping; continue other imports meanwhile.
- #663 (Underpromotion / 7GQB) describes the custom knight-pair relation as a
  mathematical rule. The user explicitly requested treating this as a
  cosmetic overlay only, so this PR preserves markers visually and does not
  add an engine rule. Resolve the issue scope with that direction in mind.
- #662 tunnel thermometers, #664 Killer Nonogram, and #665 two-wrong-givens
  are larger semantic/model gaps; no partial import should be accepted.
- The two user-provided mixed-rule source exports involving cosmetic lines
  remain verified in the local regression suite; raw private task data stays
  out of this handoff and out of public issue comments.

## Takeover notes

The branch already includes the current `origin/main` merge. Keep this
permanent worktree current with `origin/main` before adding follow-up work.
Continue in this worktree, never in the user's primary checkout. The private
`.coach-import-todo.md` contains additional local source and performance notes;
it and the untracked `node_modules` directory must not be staged. The
Underpromotion fixture is intentional and should be committed.

Before merge, run the required CI checks and review the pending 9×9 Storybook
preview. If that story cannot load, fix or remove that demonstration and verify
the 20% Jigsaw fill using the approved 5×5 preview before merging the CSS.
