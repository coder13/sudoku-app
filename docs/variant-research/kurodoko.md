# Kurodoko

## Published example

[Mujō Kurodoko by juggler](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?id=000W6U) combines 6×6 Sudoku with Kurodoko. Its rules require that dark cells do not share an edge, all light cells form one orthogonally connected group, and each circled digit in a light cell equals the number of light cells visible in the four orthogonal directions, including the clue cell. Dark cells stop sight. The same semantics match the Kurodoko description in [Eevee's variant reference](https://eev.ee/fyi/variant-sudoku/#pencil-puzzle-hybrids).

## Semantics used by the app

- A circled clue cell stays light. Its digit counts itself and each consecutive light cell north, south, east, and west, stopping at a dark cell or the grid edge. Other clue cells remain light, so they do not stop sight.
- Dark cells cannot share an edge. Diagonal contact is allowed.
- All light cells must be orthogonally connected.
- Shade is a separate position layer. It does not change the cell's Sudoku digit, and Sudoku houses and any other active rules remain in force.

The app's `kurodoko` rule uses the same clue, shade, and connectivity rules. Its published reference is 6×6, while the app's current `VariantPuzzle` engine targets 9×9 puzzles; this source verifies the rule semantics rather than supplying an import fixture. The rule compiles with the ordinary Sudoku houses and other variant constraints in the same puzzle.
