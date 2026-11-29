# Colored Groups

## Published example

[Colored Groups by shye](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?chlang=en&id=000PKG) establishes the rule used by the `colored-groups` variant. Its [SudokuPad puzzle](https://sudokupad.app/5q0hvt6ytp) provides the grid and circle locations.

## Semantics

- Shade every cell with one of two colors. Cells containing the same digit use the same color; different digits may share a color.
- A group is an orthogonally connected component of cells with one color. Diagonal contact does not connect cells. One color can form multiple separate groups.
- Each circled cell contains the size of its connected group. If a component contains multiple circles, each circled digit equals that component's size.
- Group membership does not impose an all-different rule or a digit sum. Standard Sudoku and all other active rules continue to apply.

The source uses solver-entered coloring, so the puzzle model stores circle cells and the existing position shade layer stores coloring progress. The engine checks whether a digit completion has a compatible coloring and uses completed colored groups to constrain their circle digits.
