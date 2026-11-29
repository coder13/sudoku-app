//! Two-color connected groups whose circled cells show their group size.

use crate::{Board, CELLS};

const FIRST_COLOR: u8 = 1;
const SECOND_COLOR: u8 = 2;

/// A contradiction in a Colored Groups color position.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ColoredGroupsPositionError {
    /// Color values must be 0 (unknown), 1, or 2.
    InvalidColor(usize),
    /// One digit has been assigned both colors.
    ConflictingDigitColor(usize),
    /// No digit-to-color assignment satisfies the circled group sizes.
    GroupSize(usize),
}

#[derive(Clone, Debug)]
pub(super) struct ColoredGroupsConstraint {
    clue_cells: Vec<usize>,
}

impl ColoredGroupsConstraint {
    pub(super) fn compile(clue_cells: &[usize]) -> Result<Self, ()> {
        if clue_cells.is_empty() {
            return Err(());
        }
        let mut seen = [false; CELLS];
        for &cell in clue_cells {
            if cell >= CELLS || seen[cell] {
                return Err(());
            }
            seen[cell] = true;
        }
        Ok(Self {
            clue_cells: clue_cells.to_vec(),
        })
    }

    pub(super) fn check_partial(
        &self,
        givens: &Board,
        entries: &Board,
        colors: &Board,
    ) -> Result<(), ColoredGroupsPositionError> {
        if let Some(cell) = colors.iter().position(|&color| color > SECOND_COLOR) {
            return Err(ColoredGroupsPositionError::InvalidColor(cell));
        }

        let values = std::array::from_fn(|cell| {
            if entries[cell] == 0 {
                givens[cell]
            } else {
                entries[cell]
            }
        });
        let mut digit_colors = [0; 10];
        for (cell, (&digit, &color)) in values.iter().zip(colors).enumerate() {
            if digit == 0 || digit > 9 || color == 0 {
                continue;
            }
            let assigned = &mut digit_colors[usize::from(digit)];
            if *assigned != 0 && *assigned != color {
                return Err(ColoredGroupsPositionError::ConflictingDigitColor(cell));
            }
            *assigned = color;
        }

        if values.iter().all(|&digit| digit != 0) && !self.permits_complete(&values, colors) {
            return Err(ColoredGroupsPositionError::GroupSize(self.clue_cells[0]));
        }
        Ok(())
    }

    pub(super) fn permits_complete(&self, values: &Board, known_colors: &Board) -> bool {
        // Complementing every digit color preserves all connected groups, so
        // the full 512 assignments are small enough to check directly.
        'assignment: for assignment in 0u16..512 {
            let mut colors = [0; CELLS];
            for (cell, &digit) in values.iter().enumerate() {
                if digit == 0 || digit > 9 {
                    continue 'assignment;
                }
                colors[cell] = if assignment & (1 << (digit - 1)) == 0 {
                    FIRST_COLOR
                } else {
                    SECOND_COLOR
                };
                if known_colors[cell] != 0 && known_colors[cell] != colors[cell] {
                    continue 'assignment;
                }
            }

            let mut visited = [false; CELLS];
            let mut component_sizes = [0; CELLS];
            for start in 0..CELLS {
                if visited[start] {
                    continue;
                }
                let mut component = Vec::new();
                let mut pending = vec![start];
                visited[start] = true;
                while let Some(cell) = pending.pop() {
                    let row = cell / 9;
                    let column = cell % 9;
                    for neighbor in [
                        if row > 0 { Some(cell - 9) } else { None },
                        if row < 8 { Some(cell + 9) } else { None },
                        if column > 0 { Some(cell - 1) } else { None },
                        if column < 8 { Some(cell + 1) } else { None },
                    ]
                    .into_iter()
                    .flatten()
                    {
                        if colors[neighbor] == colors[start] && !visited[neighbor] {
                            visited[neighbor] = true;
                            component.push(neighbor);
                            pending.push(neighbor);
                        }
                    }
                }
                let size = component.len() + 1;
                component_sizes[start] = size;
                for cell in component {
                    component_sizes[cell] = size;
                }
            }
            for &clue in &self.clue_cells {
                if usize::from(values[clue]) != component_sizes[clue] {
                    continue 'assignment;
                }
            }
            return true;
        }
        false
    }
}

impl super::CompiledVariant {
    /// Whether this definition contains a Colored Groups rule.
    pub fn has_colored_groups(&self) -> bool {
        self.colored_groups.is_some()
    }
}
