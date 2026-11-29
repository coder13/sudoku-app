# Rule-specific invisible cells

## Published examples

[Invisible Renban by ClashCode](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?chlang=en&id=000IZF) shades cells as part of its Cave and Japanese Sums rules, then applies a Renban rule to every row and column. The Renban sequence consists of the digits in the unshaded cells along that row or column. The row or column supplies the complete path; the shading determines which cells contribute to that clue.

[Zirconium by Nicolas Duhail](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?id=000RWY) demonstrates that line constraints can read a transformed value layer while the underlying Sudoku digits continue to follow Sudoku rules. This is adjacent evidence for keeping rule participation attached to each clue instead of changing the cell's Sudoku value.

[Eevee's variant reference](https://eev.ee/fyi/variant-sudoku/#pencil-puzzle-hybrids) describes the general invisibility pattern: cells of a particular color may be skipped by another rule, including Killer totals and Renban lines.

## Semantics used by the app

- A Killer cage keeps its authored outline and total. Cells listed in `ignoredCells` remain Sudoku cells and remain part of the drawn cage path, but do not count toward that cage's sum or no-repeat rule.
- A Renban keeps its complete authored path and any segment geometry. Cells listed in `ignoredCells` remain Sudoku cells and remain part of the drawn path, but do not count toward the consecutive, non-repeating set.
- The ignored set belongs to one clue. Another clue or normal Sudoku houses still reads those cells normally.
- Source colors are compiled into each clue's ignored-cell list. The app stores the resulting rule data with the puzzle, so the same cells remain ignored after sharing or reload.

This models the rule-specific effect without treating a cell as empty or changing its Sudoku digit. The current source example fixes participation through authored shading; this implementation stores the resulting mask directly on each affected clue.
