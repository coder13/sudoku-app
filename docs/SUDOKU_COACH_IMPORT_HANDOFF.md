# Sudoku Coach import work handoff

Branch: `codex/coach-knight-pair`\
Worktree: `/home/cailyn/.codex/worktrees/sudoku-import-parity/sudoku-app`\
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
- Imports the reviewed Underpromotion square markers as artwork and as an
  active rule. Every knight-move pair among the 33 marked cells must match, be
  consecutive, sum to 10, or have a 2-to-1 ratio. The engine, hints, pair
  labels, practice examples, transforms, sharing, and rule validation support
  this disjunction. The exact reviewed square layer remains fingerprinted when
  separate rule layers are appended, so unrelated tile artwork cannot become
  a rule.
- Imports official 9×9 F-Puzzles `sandwichsum` and `littlekillersum` clues
  from both F-Puzzles and SudokuPad F-Puzzles links. Outside coordinates,
  directions, sums, and complete Little Killer rays are validated; malformed
  clues reject the source.
- Imports the official 9×9 F-Puzzles Anti-Knight, Anti-King, Disjoint Groups,
  and Non-Consecutive flags into their existing app rules. The exporter-format
  fixture covers raw JSON, compressed codes, F-Puzzles links, and SudokuPad
  F-Puzzles links. The same fields now map to 4×4 Mini, regular 6×6, and 8×8
  box layouts; synthetic cases cover those sizes through all four routes.
- Imports Meggen033's published 9×9 F-Puzzles [Disjointages](https://sudokupad.app/fr428k48l7).
  It keeps nine Disjoint Groups, eleven Killer cages, seven white Kropki dots,
  two black Kropki dots, and the authored completion. The importer recognizes
  this source's rule wording and checks it against the encoded clues.
- Imports official 9×9 F-Puzzles Arrow clues from raw JSON, compressed codes,
  F-Puzzles links, and SudokuPad links. One circled sum can have multiple
  shaft paths. The importer validates each path and checks that the rules text
  matches the Arrow clue data. Two- and three-cell pill heads read left to
  right or top to bottom. The rules text must declare each pill length, or
  declare that each shaft sums to a two- or three-digit pill value. The shaft's
  attachment sets the hundreds, tens, or ones digit. Tests reject head geometry
  or pill rules that disagree with the clue data.
- Imports Conflux's published [8×8 Arrow Sudoku](https://www.puzzlesforprogress.net/post/117-arrow-sudoku-8-8-norinori-for-enders)
  from raw JSON, compressed code, F-Puzzles links, and SudokuPad links. It
  preserves all seven ordered Arrow paths on a regular 2 × 4 grid and leaves
  the authored solution absent because the source does not provide one.
- Imports official 9×9 F-Puzzles Palindrome lines from raw JSON, compressed
  codes, F-Puzzles links, and SudokuPad links. The source-backed fixture keeps
  its four ordered paths and Anti-Knight rule; line counts in recognized rules
  text are checked against the clue data.
- Imports F-Puzzles Odd and Even cell markers on every grid size already
  supported by the importer: 4×4 Mini, 3×3 through 7×7 Jigsaw, regular 6×6,
  8×8, and 9×9. The public SudokuPad decoder confirms the source shapes
  (`odd[].cell` and `even[].cell` or `even[].cells`). The source-backed 9×9
  GAS Leak 5 fixture covers raw JSON, compressed codes, and both link routes.
  Schema-based cases cover Mini, regular 6×6 with an Arrow, Jigsaw, and 8×8.
  The 6×6 Arrow scenario follows the published
  [6x6 Even arrow sudoku](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?id=000E5I)
  rules, but its payload is synthetic rather than the original export.
  Tests reject malformed, repeated, conflicting, out-of-range, or declared
  rules that do not match the marker data. Sources:
  [GAS Leak 5](https://sudokutheory.com/gas/leaks/GAS_Leak_05_-_August_26_2021_-_September_14_2021.pdf)
  and the [SudokuPad F-Puzzles decoder](https://github.com/SudokuPad/sudokutools/blob/f538286431c7b9b2741dba2f6160665c167d4d88/src/fpuzzlesdecoder.js).
- Imports F-Puzzles Kropki dots on every supported grid size. Unnumbered white
  and black dots become consecutive and 2:1 ratio rules; numbered dots keep
  their values. Recognized “all possible dots are given” text becomes negative
  Kropki rules. The published 9×9 Classic Kropki Sudoku covers raw JSON,
  compressed codes, F-Puzzles links, and SudokuPad links. A published Mini
  4×4 F-Puzzles source adds both white and black dots; synthetic cases cover
  regular 6×6, Jigsaw, and 8×8 grids. Published native 6×6 SudokuPad Kropki
  sources import both standard 2×3 boxes and a boxless grid with shaded
  regions. The latter also has a Quadruple and positive Kropki dots. The
  boxless source says not all dots are given, so its import does not add a
  negative Kropki rule. Invalid edges, duplicate dots, values, and mismatched
  rules text are rejected. The
  F-Puzzles ID Worker follows TinyURL's deprecated preview only when its
  response marks the redirect as a preview. It bounds the HTML, reads its
  no-script meta refresh, and accepts only one F-Puzzles `load` value. Sources:
  [Classic Kropki Sudoku](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?id=00050K),
  [Beginner Series, Kropki Sudoku](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?id=000FIC),
  and the [6×6 Kropki Pairs source](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?id=000RIQ). The published [Mini 4×4 SudokuPad source](https://sudokupad.app/mt0b2jsjl8) also covers both dot types with an authored completion. The
  F-Puzzles decoder mapping follows the [SudokuPad F-Puzzles decoder](https://github.com/SudokuPad/sudokutools/blob/f538286431c7b9b2741dba2f6160665c167d4d88/src/fpuzzlesdecoder.js).
- The published native 9×9 SudokuPad Kropki source imports both white and black
  dots. Its “not all dots are given” rule keeps the imported pairs positive.
- Imports Florian Wortmann's published [Fondue](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?id=0008N9) from its [SudokuPad link](https://sudokupad.app/6rmlyf765l). The parser recognizes the source's repeatable-Arrow note, Killer cage totals, and Kropki wording. Tests check eight Arrows, two cages, eight dots, the authored solution, and the published route.
- Imports Killer cages on standard 6×6 grids when the rules text declares
  non-repeating cage digits and cage sums. The published 6×6 puzzle from
  [GAS Leak 32](https://sudokutheory.com/gas/leaks/GAS_Leak_32_-_September_2023.pdf)
  preserves all six cages through its encoded SudokuPad source and supported
  F-Puzzles link forms. Rules text and cage data must match.
- Imports the published 6×6 F-Puzzles X-Sums puzzle from
  [Logic Masters](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?chlang=en&id=0006SB).
  It maps six outside text clues to complete row and column rays. Missing,
  malformed, duplicate, or mismatched X-Sum clues reject the import.
- Imports the published 9×9 F-Puzzles X-Sums puzzle from
  [Logic Masters](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?id=000F7W)
  and the [SudokuPad link](https://sudokupad.app/84msmls60h). It maps all 12
  outside text clues to complete row and column rays. Missing declarations,
  malformed text, duplicate clues, and sums outside the valid range reject the
  import.
- Imports the published 6×6 Sudoku Coach [Crust](https://sudoku.coach/en/s/M6gG)
  export. It maps all 24 positioned outside totals to complete boxless row and
  column rays that stop at the first inferred region boundary, and preserves
  the published completion. Altered clue layers do not match the reviewed
  source fingerprint.
- Imports Killer cages on Mini 4×4 grids when the source states the standard
  4×4 rules and explicitly declares the cage rule. The published [Super
  Killer](https://sudokupad.app/3g63968c7c) source preserves all five cages
  through raw JSON, compressed code, F-Puzzles links, and SudokuPad links.
  Imports reject missing cage clues or mismatched rules text.
- Imports the published March 17, 2025 9×9 Killer puzzle from [GAS Leak
  50](https://sudokutheory.com/gas/leaks/GAS_Leak_50_-_March_2025.pdf). Its
  twenty cages import through raw JSON, compressed code, F-Puzzles links, and
  the published [SudokuPad puzzle](https://sudokupad.app/0qbt11p1jt). The
  source's “Digits in cages sum to the indicated totals” declaration is
  recognized and checked against the cage data.
- Imports official F-Puzzles 9×9 Quadruple clues as four surrounding cells and
  their printed digit multiset. The published 12-clue Philip Newman source
  covers raw JSON, compressed code, F-Puzzles links, and SudokuPad `fpuz`
  links. Clues with invalid geometry, digits, or rules text are rejected.
  Source: [GAS Leak 43](https://sudokutheory.com/gas/leaks/GAS_Leak_43_-_August_2024.pdf).
- Reduces Jigsaw region and related-cell tint opacity to 20% so ordinary digit
  highlights remain visible. The 5×5 Storybook previews were approved. The
  9×9 Coach preview now loads and has been visually checked against the
  published board.
- Imports the published SudokuPad [Photocopied Series #4: Group Theory](https://sudokupad.app/dwa3x2ld09) source. It models each gray path as exactly one of Renban, German Whispers, or Equal-Sum. It validates the published completion against all eight lines; the puzzle can have multiple solutions. The published-link regression covers Preview, Play, save/reload, and export.
- Imports James Sinclair's published SudokuPad [Gauntlet](https://sudokupad.app/HjmmTp4M6t) from its legacy compact API response and compressed code. The importer keeps two two-digit Pill Arrows, eight Killer cages, the Even cell, and the authored completion.
- Legacy compact SudokuPad payloads use the same puzzle-kind and grid-size dispatch as encoded `scl`/`ctc` exports. Tests cover the Gauntlet public API route and compact-marker dispatch for the 6×6 Blizzard and 9×9 Group Theory sources.
- Imports James Kopp's published SudokuPad [Magic Centre](https://sudokupad.app/pp1t6f58l1). It keeps the Magic Square in Box 5, eight green Whispers lines, four positive black Kropki dots, and the authored solution. It checks the gray cell markings against the declared box. Unmarked black pairs impose no rule.
- Imports Philip Newman's published SudokuPad [Zipper Lines](https://sudokupad.app/yacyceao2d) from its embedded F-Puzzles export. It recognizes the Zipper rule text and preserves all eight line paths and the authored solution.
- Imports the published SudokuPad [Maximum Effort](https://sudokupad.app/qs53ivj39n) source. It preserves six standard Arrows, three Double Arrows, four German Whispers paths, one three-cell Killer cage, and the authored completion.
- Imports the published SudokuPad “On your marks, Get set, Whisper” puzzle with 83 dynamic fog reveal triggers and 13 German Whispers paths. Correct entries reveal linked cells, including chained triggers, and the trigger map survives public sharing and reopening.
- Imports Rail Man's published [6x6 Quads and a Parity Line](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?id=000OO8) from its SudokuPad link. The import keeps five Quadruple clues with three or four digits, diagonal steps on the Parity Line, two Thermometers, and the authored solution.
- Imports SharpFox's published 8×8 SudokuPad [Day 18: Killer Boss](https://sudokupad.app/htmf7ezvl4). It keeps gray circle and square parity marks. It excludes two circles that serve as Thermometer bulbs. It preserves both Thermometers, seven Killer cages, and the authored solution.
- Tracks 132 preserved Coach source codes, including three explicit rejection
  controls for exports whose rules cannot be reconstructed safely.
- Imports Sudoku Coach [3-line Puzzle](https://sudoku.coach/en/s/H8Fe). The
  German Whispers, Entropic, and Region Sum paths remain separate rules. Its
  reviewed export fingerprint supplies the published completion for Preview.
- Imports Sudoku Coach [Modular Curtain](https://sudoku.coach/en/s/9ZMr). Its 36
  encoded Difference markers each require an exact difference of 3. The Worker
  recognizes the published time estimate and solving hint as context.
- Imports Sudoku Coach [Modular Colouring](https://sudoku.coach/en/s/GYTv). It keeps
  six Modular Lines, eight Consecutive Lines, seven Difference markers of 3,
  one two-cell sum of 11, and the published completion.

## Verification

- The Coach import/Preview suite covers 132 source codes, whole-import
  rejection controls, public sharing/reopen paths, and unknown-field mutation
  checks. Its first full run found that 9J9J exhausted Preview's search limit
  and that the share Worker rejected its rule. The importer now provides the
  published completion for validation, and the Worker validates the outside
  clues.
- The published `dwa3x2ld09` export matches its fixture byte-for-byte. Its regression resolves the link through the Worker, checks all eight ambiguous paths, and validates the published completion against every rule. The puzzle has multiple valid solutions, so the importer keeps that completion without requiring uniqueness. It covers Import Preview, Play, save/reload, and export.
- The `HjmmTp4M6t` regression resolves SudokuPad's compact API response through the Worker and compares its imported puzzle with the compressed code. It checks both Pill Arrows, all eight Killer cages, the Even cell, and the authored completion against every rule.
- The `pp1t6f58l1` regression imports Magic Centre through the Worker. It checks Box 5, all eight Whispers paths, four positive black dots, and the authored solution. It rejects missing markings, a mismatched box, missing dot rules, or a changed line color.
- The `yacyceao2d` regression imports the embedded F-Puzzles export through the Worker. It checks all eight Zipper paths and the authored solution through Import Preview, Play, save/reload, and sharing. It rejects undeclared Zipper paths and lines without a center cell.
- The `Disjointages` regression imports its published link through the Worker, checks all nine Disjoint Groups, eleven Killer cages, and nine positive Kropki dots, and validates the authored completion against every rule.
- The 9ZMr short-link regression resolves the published page through the Worker,
  compares the full rule definition with pasted source code, checks all 36 exact
  difference-3 markers, and validates the published completion.
- The GYTv regression resolves the published page through the Worker and compares
  its rules with the pasted code. It checks all six Modular Lines, eight
  Consecutive Lines, seven Difference markers of 3, the total of 11, and the
  published completion.
- The 8×8 Rule Of Eight regression imports its published link through the Worker. It checks all rules and the authored completion. The existing Wasm regression checks hints, solving, and shared export.
- The Maximum Effort test imports the published link through the Worker. It checks each Arrow, Double Arrow, Whisper path, the Killer cage sum, and the authored completion. It rejects a cage total that conflicts with the source clue.
- Four published 6×6 Variant Pack regressions import the Thermo, Renban, Arrow, and Region Sum Line links. They check 2×3 boxes, exact paths, givens, authored completions, and rule validity; all four focused tests pass.
- The published German Whisper Arrow regression imports the source Worker route, checks the three-cell arrow sum and German Whisper differences against its authored solution, and rejects a missing explanatory oval rule. The Morning snack regression checks both repeat-allowed 4×4 arrows against the published completion and covers save/reload and shared export. Both focused test commands pass locally.
- The published 4×4 slow SudokuPad regression checks the Worker route, one given, all six slow thermometer paths (including two pairs sharing bulbs), the authored completion, and rejection when the base rule is removed. The focused test passes locally.
- The Day 3: Thermometers regression checks three strict Thermometers, two positive white Kropki dots, and the authored completion. It rejects an undeclared black dot.
- The Dynamic Fog source tests cover 83 triggers, all 13 German Whispers paths, chained reveal behavior, share/reopen, and preview/play. The focused SudokuPad suite passes 33/33; `npm run check` and the targeted Dynamic Fog Wasm test pass.
- The published `jy5ta2n8p9` test checks all five Quadruple clues, both Thermometers, the diagonal Parity Line, and the authored completion. The solution passes sized-rule validation and survives save/reload and shared export.

- The published 6×6 Coach Crust source imports from its copied code and short
  link. Tests preserve all 24 totals, validate the authored completion as the
  unique engine solution, and check public sharing and reopening.
- Coach authored-layer tests cover Underpromotion rule import/share and the
  9J9J rule, outside-clue labels, and published completion. The Wasm-backed
  Knight Pair Relations practice test, Rust engine contract, TypeScript
  `tsc --noEmit`, Rust formatting check, and `git diff --check` pass. The
  new technique also has a Learn article and verified practice puzzle.
- The official F-Puzzles 1.11.3 outside-clue fixture imports through raw JSON,
  compressed code, F-Puzzles links, and SudokuPad links. Tests cover each
  orthogonal and diagonal direction and reject incomplete rays.
- The F-Puzzles 1.11.3 boolean-rule fixture imports Anti-Knight, Anti-King,
  Disjoint Groups, and Non-Consecutive through those same four routes. The
  synthetic 4×4 Mini, 6×6, and 8×8 cases cover those routes as well. The
  puzzle-import suite passes 46/46 and `tsc --noEmit` passes.
- The official F-Puzzles 1.11.3 Arrow fixture covers forward and reverse paths,
  all four import routes, multiple shafts from one circle, mixed Thermometer
  rules, and invalid paths, multi-cell heads, or rule metadata.
- The official F-Puzzles 1.11.3 Palindrome fixture comes from the published
  “1-2-'21 Palindrome” puzzle. Tests cover all four import routes, all four
  ordered lines, Anti-Knight metadata, a mismatched line count, malformed
  paths, and line-only imports when optional rules text is absent. The
  puzzle-import suite passes 43/43 and `tsc --noEmit` passes.
- F-Puzzles Odd and Even tests cover the published 9×9 example through raw
  JSON, compressed code, F-Puzzles links, and SudokuPad links. A published 6×6
  Even Arrow source adds one Even marker and five Arrow shafts. Its F-Puzzles
  export has no ruleset text, so the importer accepts only its known Arrow and
  Even fields. Schema-based tests cover Mini, Jigsaw, and 8×8 grids.
  Tests reject malformed markers, duplicate or overlapping cells, out-of-range
  references, and rules text that does not match the markers.
- The published Classic Kropki Sudoku imports through raw JSON, compressed
  code, F-Puzzles links, and SudokuPad links. Cross-size tests cover Mini,
  regular 6×6, Jigsaw, and 8×8. Invalid marker geometry, duplicate marks,
  out-of-range values, inconsistent rules text, and numbered dots combined
  with a complete-dot rule are rejected. The published native 6×6 SudokuPad
  Kropki source also imports by code and published link, preserving four white
  dots, six black dots, and 2×3 boxes. The puzzle-import suite passes 54/54,
  `tsc --noEmit` passes, and `git diff --check` passes.
- The published 9×9 native SudokuPad [Kropki award](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?id=000TRL)
  imports by code and published link. Tests check all eight white and thirteen
  black dot pairs, its authored solution, and rejection when the black-dot
  rule is missing.
- The published 9×9 F-Puzzles Quadruples export preserves all twelve clues
  through JSON, compressed code, F-Puzzles links, and SudokuPad `fpuz` links.
  Invalid clue geometry and digits, missing clue data, and mismatched rules
  text are rejected. The puzzle-import suite passes 49/49.
- The published 6×6 GAS Leak 32 Killer puzzle preserves all six cages through
  raw JSON, compressed code, F-Puzzles links, the SudokuPad F-Puzzles route,
  and its published SudokuPad URL. Tests reject missing cages, missing rules
  text, and cage sums outside the 6×6 range.
- The published 6×6 F-Puzzles X-Sums puzzle preserves all six clue sums through
  raw JSON, compressed code, F-Puzzles `?load=` and `?id=` links, and SudokuPad
  `fpuz` links. Tests reject missing rules, missing clues, invalid clue cells,
  duplicate clues, and sums outside the 6×6 range.
- The published 9×9 F-Puzzles X-Sums puzzle preserves all 12 clues through raw
  JSON, compressed code, F-Puzzles `?load=` links, SudokuPad `fpuz` links, and
  its published SudokuPad URL. Tests reject missing declarations, malformed
  clues, duplicate clues, and invalid sums. The puzzle-import suite passes
  67/67; the public import suite passes 33/33; `git diff --check` passes.
- The published 4×4 Super Killer preserves all five cages through raw JSON,
  compressed code, F-Puzzles links, and its published SudokuPad URL. Tests
  reject missing cages, missing rules text, and cage sums outside the 4×4
  range. The puzzle-import suite passes 53/53; `tsc --noEmit` and
  `git diff --check` pass.
- The published 9×9 GAS Leak 50 Killer preserves all twenty cages through raw
  JSON, compressed code, F-Puzzles links, the SudokuPad F-Puzzles route, and
  its published SudokuPad URL. Tests reject cage-sum rules text with missing
  cage data. The puzzle-import suite passes 53/53; `tsc --noEmit` and
  `git diff --check` pass.
- `cargo check --locked -p sudoku-app-engine --no-default-features --features
  variants --all-targets` passes; the practice-example assertion is gated on
  the teaching feature.
- Before this Quadruple follow-up, Cloudflare Pages and the Sudoku engine
  workflow passed on PR head `d2355fd`; the final Wasm, action-history, and
  collections verification reported 914 passing tests. Rerun CI after this
  follow-up and check the current PR head before merge.
- On PR head `641e28c`, [Cloudflare Pages run 1287](https://github.com/coder13/sudoku-app/actions/runs/46503033460) and [Sudoku engine run 1355](https://github.com/coder13/sudoku-app/actions/runs/46503033494) passed. The Wasm app suite includes 9J9J Preview validation and public share/reopen.
- On code head `a594b71`, [Cloudflare Pages run 1291](https://github.com/coder13/sudoku-app/actions/runs/46521551424) and [Sudoku engine run 1359](https://github.com/coder13/sudoku-app/actions/runs/46521551401) passed, including final Wasm verification and native all-features Rust tests.
- F1aa “Crust of Void [II]” reaches validated Preview with bounded partial
  domain pruning, but Preview success does not prove uniqueness. Its source
  provides no completion. Prior solver experiments are recorded in the local
  queue and were reverted when they did not improve this case.

- On code head `58a235d`, [Cloudflare Pages run 1351](https://github.com/coder13/sudoku-app/actions/runs/46814913143) and [Sudoku engine run 1419](https://github.com/coder13/sudoku-app/actions/runs/46814913160) passed. They cover the npm suite, Wasm contracts, all-features Rust tests, desktop checks, and Cloudflare build.

## Issue and source queue

- #644 is closed by merged PR #643. Its M38Z import regression is included in
  the corpus. The current PR generalizes the rectangular artwork handling.
- #7 remains open: coverage is a reviewed corpus, not every Coach puzzle or
  every mixed-rule combination.
- The published 6×6 Coach [Race track](https://sudoku.coach/en/s/9uMo) now imports by
  code and short link. It preserves two overlapping Renban paths and exact
  difference clues 1, 2, and 3. The published completion satisfies all five
  imported constraints. The Worker accepts only the exact estimate/hint note;
  changed page text still rejects as author instructions.
- A published 4×4 SudokuPad Arrow source now covers two circle arrows, an
  explicit repeat allowance, and an authored completion on a Mini grid.
- #666 (Outside of the Box / 9J9J) has the exact public export and solution
  in `tests/fixtures/coach-outside-of-the-box-9J9J.json`. Its seven marked
  region cells and the question-mark clues at C2 and R7 form one rule. The
  seven marked digits and the two Sandwich totals use 1–9 once each. The import
  validates the published layer structure, and the engine links the totals to
  the marked cells during candidate search and completion checks. Preview
  validates the published solution against the rule without exhaustive
  uniqueness search. The share Worker validates the outside clues. The published
  solution confirms C2 totals 6 and R7 totals 5.
  [Source puzzle](https://sudoku.coach/en/s/9J9J).
- #663 (Underpromotion / 7GQB) now imports the custom disjunctive knight-pair
  rule. The official completion satisfies all 42 pair constraints. Rule
  instructions and practice play are covered.
- Standard 9×9 F-Puzzles/SudokuPad Little Killer and Sandwich exports now
  import. Published native 6×6 SudokuPad sources cover the 6×6 Variant Pack's
  Thermo, Renban, Arrow, and Region Sum Line puzzles, plus irregular Killer,
  Kropki, and other mixed rules. Published 5×5 and 7×7 irregular Thermometer
  sources now extend native SudokuPad coverage across those grid sizes. The
  published irregular Arrow pack now covers F-Puzzles Jigsaw sizes 3×3 through
  7×7.
- The published 7×7 [Arrow Sudoku Snack](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?id=000DEY) now
  preserves its plain-language Arrow rules and rules for both diagonals through its
  [SudokuPad link](https://sudokupad.app/q8g5lbobv9). The regression checks all
  four Arrow paths, all irregular regions, and the authored completion.
- The published 6×6 [Digital](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?chlang=en&id=000OXU)
  puzzle also imports through its [SudokuPad link](https://sudokupad.app/p1wgoar72f).
  Its seven-segment cell clues become digit restrictions, checked against the
  authored solution.
- Legacy SudokuPad hosts (`sudokupad.svencodes.com` and
  `app.crackingthecryptic.com`) now accept `/puzzle/{code}` and `/sudoku/{id}`
  or `/sudoku/{author}/{slug}` links. The importer reads embedded SCL/CTC codes
  or resolves the ID through the existing public-import Worker. `ctclegacy/{id}`
  maps to its `endless/{id}` route. The canonical and beta hosts resolve the
  same `/sudoku/` aliases.
- Imports published 9×9 F-Puzzles Between Lines through raw JSON, compressed
  code, F-Puzzles links, SudokuPad `fpuz` links, and its published short link.
  It preserves all eight paths and validates the authored solution.
- A published native 6×6 SudokuPad source adds custom-drawn arrows linked to
  Quadruple totals. The import checks six paths, preserves all 16 valid total
  assignments, and validates the authored solution.
- A published 8×8 SudokuPad [Rule Of Eight](https://sudokupad.app/5ktofhd5zt)
  source adds a regular 2×4 grid with Arrows, Thermometers, a Killer cage, and
  both Kropki dot colors. Tests cover the Worker route, authored completion,
  hints, solving, and sharing.
- The published 6×6 SudokuPad Wall source now has a regression for its
  irregular regions, given, Anti-Knight rule, thermometer, two XV clues,
  and authored completion through SCL and its published link.
- A published 6×6 SudokuPad source titled “Non-Consecutive Mini” now imports
  its non-consecutive rule, Arrow, black Kropki dot, and authored completion.
- Other native formats, F-Puzzles rules and grid sizes, and mixed-rule
  combinations still need source coverage.
- F-Puzzles Kropki supports Mini, regular 6×6, Jigsaw, and 8×8 grids through
  published 4×4 and 6×6 sources plus synthetic schema cases. Published native
  6×6 SudokuPad sources also cover rectangular boxes and a boxless grid with
  shaded no-repeat regions, a Quadruple, and positive Kropki dots. More
  F-Puzzles sizes and mixed-rule combinations still need source coverage. A
  published native 9×9 SudokuPad source now covers both dot colors.
- F-Puzzles Odd and Even markers import on the supported grid sizes. A
  published 6×6 Even Arrow puzzle now covers a mixed rule layout. Other
  cross-size combinations still need source coverage.
- F-Puzzles Quadruple has published source coverage on 9×9 and 5×5. The 5×5
  source combines two Quadruples with six positive Kropki dots and an inequality.
  Native 6×6 SudokuPad sources cover shaded no-repeat regions with Kropki dots,
  plus a regular grid with Parity Line and Thermometers. Other sizes and
  combinations still need source coverage.
- F-Puzzles Killer cages have source coverage on Mini 4×4, regular 6×6, and
  standard 9×9. A published 9×9 Anti-Knight Killer source now covers their
  combination. Other sizes and mixed-rule combinations still need source
  coverage.
- F-Puzzles Palindrome line import now has published 9×9 and 6×6 sources. The
  6×6 Rainbow source combines Palindromes with Kropki dots, a thermometer, and
  no-repeat cages. A native SudokuPad 6×6 source adds two differently colored
  Palindrome paths with shaded regions and Kropki dots. Other grid sizes and
  combinations still need source coverage.
- F-Puzzles Arrow groups with two-cell circled sums and SudokuPad pill arrows
  with three-cell oval totals now have published 9×9 sources. The latter source
  combines its arrow with a German Whispers line. Other three-digit total
  conventions and more mixed-rule combinations still need source coverage.
- A native 8×8 SudokuPad source now combines odd and even circle and square
  marks with Thermometers and Killer cages. Gray circles on thermometer paths
  do not mark odd cells.
- #662's 7TN4 tunnel thermometer now imports as four rising segments joined
  by three equal-digit pairs. The three descending decoys and ten door labels
  stay visible as source artwork, and Preview checks the published solution.
- #664 Killer Nonogram now imports its row and column clues, candidate values,
  authored solution, and unique shading pattern. Its derived cages and shade
  progress survive Play, save/reload, and sharing.
- #665 False Alibi 2: Two suspects imports as a two-stage puzzle. The printed
  clue digits stay as artwork until the player confirms the unique swap; the
  confirmed pair survives saves and sharing.
- The two user-provided mixed-rule source exports involving cosmetic lines
  remain verified in the local regression suite; raw private task data stays
  out of this handoff and out of public issue comments.

## 6×6 SudokuPad shaded-region Kropki Quadruple

The published [6x6 Irregular Kropki 2](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?id=000OUO) by Rail Man uses row and column houses without boxes. Four shaded groups each contain six cells that cannot repeat. Its large white circle lists 1, 6, 6, and 5 for the four cells that touch it. Six white dots mark consecutive digits, and four black dots mark a 1:2 ratio. SudokuPad publishes the puzzle at [pd058hxjp8](https://sudokupad.app/pd058hxjp8).

The importer checks each group against both its shaded cell tiles and the border strips between neighboring cells. It imports the groups as extra houses, reads the four printed digits as a Quadruple, and keeps the marked Kropki dots positive. Tests cover the encoded export and published link; missing shaded cells, border strips, or Quadruple digits reject the whole import.

## 6×6 SudokuPad irregular Palindrome Kropki

The published [6x6 Irregular Palindrome Kropki](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?id=000ORD) by Rail Man uses row and column houses without boxes. Four shaded regions each contain six cells that cannot repeat. Two diagonal lines in different colors are separate Palindromes. Six white dots mark consecutive digits, and one black dot marks a 1:2 ratio. SudokuPad publishes the puzzle at [ej044qtnln](https://sudokupad.app/ej044qtnln).

The importer checks each region against its shaded cell tiles, border strips, and interior corner patches. It accepts the colored Palindrome paths only with the source's explicit rule text and keeps every positive Kropki dot. It requires both separate white-dot and black-dot rule statements. Tests cover the encoded export and published link; missing shading, a mixed fill color, missing rule text, or one Kropki statement reject the whole import.

## 6×6 SudokuPad irregular Killer

The published [6x6 Irregular Killer](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?id=0003YH) by logopolys has six irregular regions, seven no-repeat cages, and an authored solution. SudokuPad publishes it at [flaxt1c8jt](https://sudokupad.app/flaxt1c8jt).

The importer accepts the source's “Normal irregular sudoku rules apply” declaration only when the encoded regions form a complete valid 6×6 Jigsaw. It requires both separate cage statements for no-repeat and cage sums, then checks all seven totals. Tests cover the source code and published link, and reject incomplete regions or either missing cage statement.

## 6×6 SudokuPad Wall

The published [Wall](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?chlang=en&id=000J73) by lunatism has six irregular regions, a given at R1C6, Anti-Knight, one thermometer, and one X plus one V clue. The export includes its authored completion. SudokuPad publishes it at [6ql4y81f8o](https://sudokupad.app/6ql4y81f8o).

The regression checks the complete region layout, given, each rule, the published link, and the completion against all imported rules.

## 6×6 SudokuPad Cascade

The published [Cascade](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?id=000OAM) by Wisteria Fall combines a main diagonal, four Killer cages, one white Kropki pair, and a marked odd cell. SudokuPad publishes it at [a11h5icrc1](https://sudokupad.app/a11h5icrc1).

The importer reads the bullet-form rules, checks the diagonal line against SudokuPad's hidden no-repeat cage, and keeps the four sum cages, dot, odd-cell marker, regular 2×3 boxes, and authored solution. The source code and published link are covered. Removing a clue declaration or its corresponding marker rejects the import.

## 6×6 SudokuPad Non-Consecutive Mini

The published [Non-Consecutive Mini](https://sudokupad.app/030wvh0vn7) by NateagXXVII uses a regular 2×3 box grid. Despite its title, its export is 6×6. It combines orthogonal non-consecutive digits, one Arrow, and one positive black Kropki dot. The export includes an authored completion.

The importer reads the source's standard-grid wording from its explicit regions and preserves the non-consecutive rule alongside the Arrow and Kropki clue. The regression checks the SCL code, Worker route, exact rule data, and authored completion against every imported rule.

## 6×6 F-Puzzles Rainbow source

The published [6x6 Rainbow Sudoku](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?chlang=en&id=0006WZ) adds a mixed 6×6 source with white Kropki dots, no-repeat cages, a thermometer, and four Palindrome paths. Each no-repeat cage contains all six cells of a full house, so it maps exactly to an extra house. The two cosmetic line overlays are accepted only when they duplicate a Palindrome path with the published style.

The importer requires each rule statement to match its clue data. It rejects incomplete no-repeat cages and cosmetic lines that do not match Palindrome paths. F-Puzzles publishes this source at [yg9agewr](https://f-puzzles.com/?id=yg9agewr).

## 9×9 F-Puzzles XV*4.0

NurglesGift's published [XV*4.0](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?id=000KTU) has 17 X clues, four V clues, two black Kropki dots, and no givens. Its rules declare that every X and V is marked.

The regression covers raw JSON, compressed code, F-Puzzles `?load=` and SudokuPad `fpuz` links, and both published links. It checks all 21 XV pairs, both Kropki pairs, and the negative XV setting. Missing rule declarations, missing XV clues, or unsupported negative flags reject the import.

## 9×9 F-Puzzles two-digit Arrow source

The published [Carry the Three](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?chlang=en&id=0004ME) by clover uses ten two-cell arrow totals, read left to right, and one white Kropki pair. The F-Puzzles export records each pill's cells in reading order; arrow shafts attach to either end, so the importer maps them to existing Pill Arrow rules. The puzzle has one given digit at R7C9.

The fixture preserves the F-Puzzles `?id=yxfutgzs` link and its encoded export. Tests cover raw JSON, compressed code, F-Puzzles `?load=` and `?id=` links, and SudokuPad `fpuz` links. The Worker resolves an F-Puzzles ID through TinyURL. It accepts only an HTTPS root link to F-Puzzles with one valid `load` code.

## 9×9 F-Puzzles Anti-Knight Killer source

The published [Anti-Knight Killer Sudoku](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?id=0003FA) by trivial171 combines standard 9×9 Sudoku, non-repeating sum cages, and Anti-Knight. Its F-Puzzles link is ?id=232cnf5s; SudokuPad publishes the same export at [yj5lbk20uw](https://sudokupad.app/yj5lbk20uw).

The import reads the author's prose rules and checks them against the one given digit, eight cage sums, and Anti-Knight flag. The fixture covers raw JSON, compressed data, F-Puzzles ?load= and ?id= links, the SudokuPad fpuz route, and the published SudokuPad link. Missing cage or Anti-Knight clues reject the source.

## 9×9 F-Puzzles Between Lines

The published [Mounting Pressure](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?id=000JNW) by Blashyrkh has one given, eight Between paths, and an authored solution. SudokuPad publishes the F-Puzzles export at [uazbkfjb2w](https://sudokupad.app/uazbkfjb2w).

The importer preserves each endpoint and every cell along the paths. It checks the ruleset against the Between clues and validates the authored solution. The regression covers raw JSON, compressed code, F-Puzzles `?load=`, SudokuPad `fpuz` code, and the published link. It rejects missing rules, missing clues, invalid paths, and unsupported styling.

## 6×6 SudokuPad Quads and a Parity Line

The published [6x6 Quads and a Parity Line](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?id=000OO8) by Rail Man uses regular 2×3 boxes, five Quadruple circles, one red Parity Line, and two Thermometers. Four circles show three digits; the fifth shows four. The parity path contains diagonal steps. SudokuPad publishes the puzzle at [jy5ta2n8p9](https://sudokupad.app/jy5ta2n8p9).

The importer matches each printed digit to its nearest circle and keeps one to four digits per clue. It accepts diagonal steps on Parity Lines and recognizes this source's rules text. The published-link test verifies every rule and the authored solution, then checks save/reload and shared export.

## Mini 4×4 SudokuPad Kropki

The published [Intro to Kropki Dots](https://sudokupad.app/mt0b2jsjl8) by Nash uses standard 2×2 boxes, three white dots, and three black dots. Its rules say not all dots are necessarily given, so the imported dots remain positive clues. The export includes an authored completion.

The importer recognizes the source's base-grid wording and its note that not all dots are necessarily given, so the dots remain positive clues. The regression checks the raw `fpuz` export and the published SudokuPad Worker route. It verifies the six exact dot pairs, 4×4 grid, and authored solution.

The published [Kropki Quadruple: Tutorial (1/4)](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?chlang=en&id=000SU8) by BlueToast001 has a native SudokuPad SCL export at [a6punvcs3r](https://sudokupad.app/a6punvcs3r). Its rules define a standard 4×4 grid, three black dots, and two white dots. The title includes “Quadruple,” but the source does not define a Quadruple rule. Its rules say that not all possible dots are shown, and the export includes the published completion.

The importer accepts the source's explicit base-grid and dot-rule wording, while it ignores only the exact “Those are the rules! Good luck!” sign-off. The regression checks all five dot pairs, the Worker route, and the authored completion.

## 5×5 F-Puzzles Quadruple, Kropki, and inequality

The published [Yes it Does. This Does with 20](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?id=000651) by tsc is available on F-Puzzles as [yjp9zvv7](https://f-puzzles.com/?id=yjp9zvv7). Its 5×5 grid has five row regions, two Quadruple clues, six positive white Kropki dots, and one vertical inequality. The rules state that unmarked dots have no negative meaning.

The fixture preserves the compressed export. Tests cover the direct code, the F-Puzzles `?load=` route, and the published `?id=` route through the Worker and TinyURL preview. They check the clue geometry and rules text, and reject missing or misdirected inequality clues. The source has no authored completion.

## Mini SudokuPad German Whispers and Kropki

The published [Afternoon snack](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?id=000TT8) by gUBBLOR is a 4×4 Sudoku with standard 2×2 boxes, three German Whispers paths, and one black Kropki dot. The paths require an adjacent difference of 2. The black dot marks a positive 2:1 pair, and the source says that not all dots are shown. SudokuPad publishes the puzzle at [0ofttjtwvv](https://sudokupad.app/0ofttjtwvv).

The importer now recognizes the source's explicit 4×4 base, Whisper wording, and Kropki wording. Its regression checks all three paths, the dot pair, the authored solution, the published Worker route, save/reload, and shared export. This adds published Mini coverage for a mixed-rule puzzle; other sizes and combinations still need source coverage.

## Mini 4×4 SudokuPad Morning snack

The published [Morning snack](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?id=000TT7) by gUBBLOR is a 4×4 SudokuPad puzzle with two circle arrows. Its rule text allows repeated digits along an arrow, and the export includes an authored completion. The ordered shafts are R2C2→R1C3 from the R3C1 circle and R3C3→R2C3 from the R4C4 circle.

The importer recognizes the repeat allowance and checks both arrow sums against the completion. The regression imports the published link through the Worker and checks the 2×2 grid, both ordered shafts, and both totals. [SudokuPad source](https://sudokupad.app/0huzg1afm9)

## Mini 4×4 SudokuPad Arrow Whisper

The published [arrow-whisper June 12th 2026](https://sudokupad.app/fpuzN4IgzglgXgpiBcAWANCA5gJwgEwQbT1AxjQgHsA7BABgF9kiTyr46GRjTKEBGexriz4BdZIQ5NurfhME0ZnZrwWShtUeMVSATCrnxd7LSwDMepfDMaBFwzZ3mpZo6oRXRIAC4RPAGzjwIACGGBhkAO4AtOEAFhBgAA4wGAAEAFIArhQwKTzanjEp2tTaAGwgqEEZBWQYCCAx2AkVHBn%2BYDCe9QBytQC2Qb4pYBnYZADWGSkYbTBgKUEJCb4AnvApy0EAxjkFOdgQpJ7zPIDIBIgplDspMNuFEBQ3AG7JK9MRyClbZL4ZfRSfIIUbBFADr2hSACMyAAPAB0AB0KABBUIRdZ7FIHI4pB4LL4QDBbfw3ACOGUG80xIz6lwAZilMdifPNBpQ0LjjgtPJ47jAQSEwuFERQAOpxRLJdZBbAAK22MAonixhxZC187PxmBgipSvge%2BwgdLpyShbyCyv8QTAyu0cJaYB%2B1QseB4yG0yBMyBQXpQbo9HrdPu9nvdyB4Hn12XwoCjc3weBAACUTABhRAtJPaVMmTPZ7SZtMF4QeMjVOOp%2BoAYlKAHYAKLUOstcI4Ao0OHaACs6kqaPCMZAO18vjA%2BGT%2BZAkYNY%2FgBAnqYLqBTOanwhkw9H46TiEXU9Qcdn853e%2BXu9zy6La%2FUtCAA%3D%3D) combines two Arrow shafts with a green Whisper line whose neighboring digits differ by at least 2.

The Mini importer keeps the exact line path and both arrow shafts, checks the published completion against all three rules, and rejects missing rule text or unsupported line styling. The regression covers raw JSON, compressed F-Puzzles code, the F-Puzzles `?load=` route, and the SudokuPad link.

## Mini 4×4 SudokuPad 4x4 slow sudoku

The published [4x4 slow sudoku](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?chlang=en&id=000GAZ) by kierownik has one given, six slow thermometers, and an authored completion. Its rule text says digits 1–4 appear at least once in every row and column, and the export includes four 2×2 boxes. Two bulb cells each start a pair of thermometers.

The importer keeps all six ordered paths and allows a bulb to start more than one slow thermometer. Tests check the published link, exact paths, authored completion, and rejection when the base rule is removed. [SudokuPad source](https://sudokupad.app/lfjhgr0z5v)

## Mini 4×4 SudokuPad Day 3: Thermometers

The published [Day 3: Thermometers](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?id=000QDV) by SharpFox uses a 4 × 4 grid, three Thermometers, and two white Kropki dots. The source says that it does not give every possible dot. SudokuPad publishes it at [feu2753g2g](https://sudokupad.app/feu2753g2g).

The importer reads each Thermometer from its bulb and checks both white dots against the authored completion. It rejects a black dot because the source declares only white dots. Tests cover the published Worker route, exact clue paths, the authored completion, and rejection of an undeclared black dot.

## 8×8 SudokuPad Stalactites & Stalagmites

The published [Stalactites & Stalagmites](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?id=000UTX) by Skully571 also appears at [8gr2j6ejjr](https://sudokupad.app/8gr2j6ejjr). Its 8 × 8 grid uses 2 × 4 boxes, six Thermometers, four positive white Kropki dots, one positive black Kropki dot, and one Killer cage. Its colored line overlays match the Thermometer paths.

The published export drops one slash from its compressed code. The decoder restores a slash only when the result has a valid F-Puzzles grid. The source repeats “not all dots are given” in its white-dot and black-dot rules, so the importer accepts one statement for each declared type. Tests check the rules, the authored solution, the published SudokuPad URL, save/reload, and sharing.

## 8×8 SudokuPad Rule Of Eight

The published [Rule Of Eight](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?chlang=en&id=000SQR) by Duarte Carvalho is available at [5ktofhd5zt](https://sudokupad.app/5ktofhd5zt). It uses standard 2×4 boxes, four Arrows, four Thermometers, one Killer cage, and three positive Kropki pairs. The SCL export includes an authored completion.

The source regression imports the published link through the Worker. It checks all rules and validates the completion. The existing Wasm regression checks hints, exact solving, and shared export.

## 8×8 SudokuPad A Dot of Killer Heat

Chip Sounder's [A Dot of Killer Heat](https://sudokupad.app/j1609txzkd) uses regular 2 × 4 boxes, ten Thermometers, one white and one black Kropki dot, and two Killer cages. One cage has a sum; the other has eight cells and no sum. The SCL export includes an authored completion.

The importer checks both cage rules and all marked paths. It keeps the unsummed no-repeat cage as an all-different region. It also preserves the authored solution.

## 8×8 SudokuPad Sixty-Four

The published [Sixty-Four](https://sudokupad.app/blobz/sixty-four) by Blobz is an irregular 8 × 8 Sudoku with three Killer cages, two slow thermometers, and two black Kropki dots. One slow thermometer has nine cells, so equal digits can appear on the line.

The importer preserves all eight regions, the author's title and name, the cages, both line paths, both dots, and the authored solution. Tests cover the published link, saving and reopening, puzzle export, unique engine analysis, and F-Puzzles imports with the same irregular regions.

## 9×9 SudokuPad Even Kropki

The published [How do you Even Kropki?](https://sudokupad.app/i1i2zzq7sg) by The Bard combines Odd and Even cells with white, black, and red Kropki dots. White dots require consecutive digits. Black dots require a 1:2 ratio. Red dots forbid consecutive digits.

The importer matches red circle artwork to the declared Anti-Kropki rule. The engine enforces the red edges, and the shared definition retains them. Tests cover the authored solution, candidate exclusions, invalid artwork, mismatched rule text, Preview, save/reload, and the published route.

## 6×6 SudokuPad Entropy Zigzag

The published [Entropy Zigzag (6×6)](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?id=000NLI) by Tinnifer is available at [ua0shvo1dt](https://sudokupad.app/ua0shvo1dt). It combines Anti-King, two Killer cages, an Entropic Line, and a white Kropki dot.

The regression imports the published link and raw SCL export, checks every rule and the authored solution, then verifies save/reload and shared export.

## 9×9 SudokuPad Simply Arrows

The published [Simply Arrows](https://sudokupad.app/1qsy5zo2ri) by Riccardo uses a standard 9×9 grid, five two-cell pill arrows, four circle arrows, nine white Kropki dots, and Dynamic Fog.

The source has one given and an authored solution. Each arrow head has one outgoing arrow. Three red shafts match the source note. The export stores 36 hidden cells in a `Foglight` cage and has 87 reveal triggers.

The importer converts the hidden cells to the initial visible set. It checks each arrow path and Kropki pair against the published solution. The regression checks Worker import, save/reload, sharing, and fog data. Duplicate fog cells and changed arrow notes reject the import.

## 9×9 SudokuPad German Whisper Arrow

The published [German Whisper Arrow](https://sudokupad.app/moofxmkgtt) by Md88keys has one green line whose 35 cells form both a German Whispers path and an arrow shaft. A separate arrowhead sits at the shaft end. The arrow total is printed in a three-cell white oval joined to the shaft by a short green connector; the digits in the oval are excluded from both rules.

The importer requires all three source text rules and the published line, connector, arrowhead, and oval geometry. The regression imports the published Worker route, checks the three-cell total and Whisper differences against the authored solution, and rejects an export with the explanatory oval note removed. [Logic Masters source](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?chlang=en&id=000PFB)

## 6×6 SudokuPad Variant Pack

TVDK's published [6×6 Variant Pack](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?chlang=en&id=000RIQ) links to four additional native SudokuPad puzzles: [Thermo](https://sudokupad.app/mitbe9yf43), [Renban](https://sudokupad.app/f3ownh9dic), [Arrow](https://sudokupad.app/68v1n4di20), and [Region Sum Line](https://sudokupad.app/2yastk3l6j). Each uses a regular 6×6 grid with 2×3 boxes and includes an authored completion.

The regressions check every ordered path and validate each published completion against the imported rules. This extends native 6×6 coverage across four line families.

## 9×9 SudokuPad Maximum Effort

Chris Napolitano's published [Maximum Effort](https://sudokupad.app/qs53ivj39n) uses one 9×9 given, six standard Arrows, three Double Arrows, four German Whispers paths, and one three-cell Killer cage. The Killer cage sums to 7.

The importer checks the standard 3×3 regions and maps the puzzle to the classic 9×9 grid. Tests import the published link, check the authored completion against each rule, and reject a cage total that conflicts with the clue.

## 5×5 and 7×7 Irregular Thermometers

The published [Irregular thermometer sudoku puzzle pack](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?chlang=en&id=00081I) by Aspartagcus includes 5×5 and 7×7 SudokuPad puzzles. The 5×5 source is an encoded SudokuPad F-Puzzles link; the 7×7 puzzle is published at [uama74jsoz](https://sudokupad.app/uama74jsoz). Both exports include irregular regions, ordered Thermometer paths, and the `disabledlogic: ["contradictions"]` field.

The importer recognizes the pack's Thermometer wording and known Disabled Logic options while rejecting unknown settings. The regressions check exact regions and every ordered path through the direct 5×5 link and the 7×7 Worker route.

## 3×3 to 7×7 Irregular Arrow Sudoku

Aspartagcus's published [Irregular arrow sudoku puzzle pack](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?chlang=en&id=0007ZG) contains five irregular SudokuPad/F-Puzzles puzzles. Each uses the same rule: digits on each arrow shaft sum to the digit in its circle. The 7×7 puzzle has two shafts from one circle.

The importer recognizes the Arrow rules text, keeps each ordered shaft and circle, validates adjacency and path geometry, and requires the clue metadata to match the rules. Tests check the exact regions and paths for 3×3 through 7×7, including the published short-link Worker routes. The parser also accepts the published F-Puzzles solver settings and rejects unknown settings.

## 4×4 F-Puzzles Kropki source

The published [Beginner Series, Kropki Sudoku](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?id=000FIC) by SimplePurpleFrog uses standard 2×2 boxes, three white dots, and three black dots. Its F-Puzzles link is [yvquyxq9](https://f-puzzles.com/?id=yvquyxq9). The source says not all possible dots are given, although that note is missing from the F-Puzzles rules text, so the imported dots remain positive clues.

The importer recognizes the source's standard-grid description, Kropki heading, and white/black-dot rules. The regression covers compressed code, F-Puzzles `?load=`, and the published `?id=` route through TinyURL's deprecated preview. It checks the six exact dot pairs and rejects the source when its black-dot rule declaration is removed.

## 6×6 SudokuPad Kropki from an F-Puzzles export

The published [Kropki made by 12-year-old](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?id=000TL3) source by pindsvin098 is published on SudokuPad as [9rrrldi5n2](https://sudokupad.app/9rrrldi5n2). Its F-Puzzles export has one given, nine white dots, four black dots, and an authored completion. The rules text says “Normal kropki 6x6 rules apply.”

The importer reads that generic Kropki declaration as both standard dot types, keeps the default 2×3 boxes, and preserves all dot pairs and the authored completion. The regression imports the raw F-Puzzles code and the published SudokuPad link through the Worker, then checks the completion against the imported rules.

## 9×9 native SudokuPad Kropki

The published [Kropki award](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?id=000TRL) by gwai77 is available on SudokuPad as [26wrz3nd8t](https://sudokupad.app/26wrz3nd8t). It uses standard 9×9 Sudoku with 13 black dots and eight white dots. The rules say not all dots are given, so the import keeps only the positive dot pairs.

The importer recognizes the split 9×9 base-rule description and combined white/black Kropki wording. Tests check raw `scl` code, the published Worker route, all 21 exact dot pairs, the authored solution, and rejection when the black-dot rule is missing.

## 9×9 SudokuPad 9 Rules

The published [9 Rules](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?id=000TCY) by alarark50 is available on SudokuPad at [vpw0lfarmq](https://sudokupad.app/vpw0lfarmq). It combines Minimum and Maximum cells, German Whispers with a minimum difference of 5, Dutch Whispers with a minimum difference of 4, Killer cages, positive white and black Kropki dots, two Arrows from one circle, Even cells, a Palindrome, and a Same Parity Line. Its F-Puzzles grid contains one given and a completed authored solution.

The importer checks the exact Minimum and Maximum cell fields and matches each colored line style and ruleset declaration. It keeps the authored completion from the filled grid. Regression coverage includes raw JSON, compressed F-Puzzles code, F-Puzzles and SudokuPad fpuz links, the published Worker route, Preview, save/reload, sharing, and rejection of mismatched clues or artwork.

## 9×9 Sudoku Coach Modular Curtain

Bluejay's [Modular Curtain](https://sudoku.coach/en/s/9ZMr) has 36 Difference
markers. Each pair has an exact digit difference of 3. The source also has
Modular Lines and a published completion.

The Worker treats the published time estimate and solving hint as context.
The regression compares the imported short link with the pasted code and checks
the completion against every imported rule.

## 9×9 Sudoku Coach Modular Colouring

The published [Modular Colouring](https://sudoku.coach/en/s/GYTv) by cyboogie
combines six Modular Lines, eight Consecutive Lines, seven Difference markers
of 3, and one two-cell sum of 11. Its source fixture includes the completed
grid.

The Worker regression compares the published link with the pasted code,
checks every rule, and validates the completion against the imported puzzle.

## Published colored Clone sources

The published [Legs in a Snare](https://sudokupad.app/gdsmnii13o) by Bill
Murphy and [Hello There](https://sudokupad.app/philip-newman/20260424-hello-there)
by Philip Newman are preserved in `tests/fixtures/clone-murphy.json` and
`tests/fixtures/clone-newman.json`. Both exports encode matching regions
through colored cells and their Clone rules text. Newman’s export also has
four unsummed cage outlines.

The F-Puzzles importer checks that every colored shape has a matching copy
with the same relative cells. It accepts an unsummed cage outline only when
its cells exactly match one of those colored shapes. It keeps the colors,
turns each matching position into an equality rule, and rejects mismatched
outlines, custom rules, or incomplete copies. The regression checks both
original exports as JSON and compressed codes, F-Puzzles `?load=` links,
SudokuPad F-Puzzles links, and their published SudokuPad links. PDF controls
provide independently checked Clone layouts and printed solutions.

Official F-Puzzles 1.11.3 also supports typed Clone objects with parallel
`cells` and `cloneCells` arrays. The importer handles those through raw and
compressed exports and encoded links. These controls cover two published 9×9
sources; they do not establish support for every Clone export. General
Standalone links from TinyURL, Bitly, t.co, is.gd, v.gd, ShortURL.at, Tiny.cc,
Cuttly, and Rebrandly resolve to supported puzzle sites. The Worker accepts only
F-Puzzles, Sudoku Coach, and SudokuPad destinations. Other shortener hosts and
additional native SudokuPad formats remain open.

## Published Disjointages

Meggen033's published [Disjointages](https://sudokupad.app/fr428k48l7) uses
standard 9×9 Sudoku rules with Disjoint Groups, no-repeat Killer cages, and
positive white and black Kropki dots. Its F-Puzzles rules use the phrases
“Disjoint Set” and “sum to the clue in the top left.” The importer recognizes
these declarations and checks the Disjoint Set flag before preserving the
nine groups and all marked clues.

The fixture preserves the live SudokuPad F-Puzzles export. The regression
imports it directly and through the published Worker route, then checks the
authored solution against rows, columns, boxes, Disjoint Groups, cages, and
Kropki dots.

Local checks pass: the source test (1/1), puzzle-import suite (74/74), current
Group Theory link regression (1/1), F-Puzzles XV suite (2/2), Classic Kropki
suite (3/3), and `git diff --check`. `npm run check` passes the catalog and
collections steps, then TypeScript reports missing generated files:
`src/sudoku/generated/classic-generation-techniques.json` and
`src/sudoku/generated/lesson-aliases.json`.

## Published Disjoint Jousting

Meggen033's [Disjoint Jousting](https://sudokupad.app/rz2fn0mrei) uses Disjoint
Groups, outside diagonal sums, Arrows, an odd circle, and Killer cages. The
F-Puzzles rules describe the outside sums as digits along diagonals pointed to
by arrows outside the grid. The importer recognizes that wording and imports the
Little Killer clues, along with the Arrow and odd-cell declarations.

The fixture preserves the published SudokuPad export. Its regression imports
the puzzle through the Worker route, checks all nine Disjoint Groups, three
Arrows, four outside sums, one odd cell, and three cages, then checks the
authored completion against every imported rule. It also rejects changed Little
Killer wording that the importer cannot read.

## 6×6 SudokuPad All Arrows Are Given

Kainapple's published [All Arrows Are Given](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?chlang=en&id=000Q8X) is available on SudokuPad at [5y1anz3kmc](https://sudokupad.app/5y1anz3kmc). It uses a regular 6×6 grid, three standard Arrows, and a global rule: every straight Arrow that satisfies the sum rule is shown, including arrows that overlap other arrows or circles.

The importer preserves the three ordered paths and the completeness rule. The engine checks each unmarked straight path against the authored completion and propagates the rule during play. The regression imports the published Worker route, verifies the authored completion, and rejects the completion when one given Arrow is omitted.

## F-Puzzles Fog

F-Puzzles encodes fog with `fogofwar` lamps, `foglight` cells, and `FOW` or
`FOGLIGHT` cage markers. The [SudokuPad decoder](https://github.com/SudokuPad/sudokutools/blob/f538286431c7b9b2741dba2f6160665c167d4d88/src/fpuzzlesdecoder.js)
expands each lamp to a 3×3 neighborhood and reads `FOGLIGHT` cells directly.
The importer maps these clues into the existing fog model for 9×9 and sized
puzzles.

The regression covers standard 9×9 and sized 8×8 imports, both direct fields,
both cage markers, edge clipping, and an invalid `FOW` marker. On PR head
`945b4da`, [Cloudflare Pages run 1478](https://github.com/coder13/sudoku-app/actions/runs/47415046513)
and [Sudoku engine run 1546](https://github.com/coder13/sudoku-app/actions/runs/47415045467)
passed.

## Takeover notes

This update was prepared from `/home/cailyn/.codex/worktrees/sudokupad-group-theory/sudoku-app`. That checkout has local changes and its `HEAD` does not match the PR branch. Do not stage, reset, or commit from it. Read each file from the current PR branch before editing, and use the GitHub integration with the expected branch SHA to publish follow-up commits. Leave unrelated local changes out of the PR.

## Current Sudoku Coach short links

Some current Sudoku Coach pages serve an empty `mainInitData` shell. Other pages may expose a code without a valid matching publication record. The Worker now reads `/beapi/get-sudoku/<id>` whenever page metadata is missing or invalid, and returns a linked puzzle only when its code and publication metadata match.

The regression uses the live [Romeo and Juliet puzzle](https://sudoku.coach/en/s/5NW), verifies the page-shell/API route, and rejects missing or mismatched publication data.


The published [Little killer and between lines part 3](https://sudoku.coach/en/s/GJBz) is a 6 × 6 puzzle with three Little Killer clues and two Between Lines. Its description has one difficulty comment; the Worker allows that exact note only for the reviewed source. The regression verifies the public-link fallback and checks the authored completion against all five rules.

## Published SudokuPad Magic Eggs import

James Kopp's published [Magic Eggs](https://sudokupad.app/6gv40dsdo2) uses a Magic Square in Box 1. It has two green German Whispers loops and two purple Renban lines. It also has one blue Even line, one orange Odd line, and two black Kropki dots. The rules say that not all black dots are shown.

The live API export matches `tests/fixtures/sudokupad-magic-eggs.scl` byte for byte. It has no gray underlays for the Magic Square, so the importer uses the named box. It maps each colored path to its declared line rule. It preserves fixed parity on the blue and orange paths.

The regression checks all six ordered paths, both dots, and the authored completion. It imports the published link through the Worker. It checks Preview, save/reload, and sharing. It rejects changed Kropki text, missing line declarations, and unsupported line colors.

The app supports Ten Lines in the engine, editor, and importers. The import tests cover SudokuPad's published “Some Ten Lines” puzzle and the direct F-Puzzles link for “Ten-Oh.” The Ten-Oh test checks all 30 line paths and its authored solution. More published Ten Lines examples remain untested.
