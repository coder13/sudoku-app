use super::super::{SizedGrid, NO_REGION};
use super::MAX_CELLS;

const TOTAL: usize = 10;
const COMPLETE: u32 = 1 << TOTAL;
const SUBTOTALS: u32 = COMPLETE - 1;
const TABLE_CELLS: usize = 5;

#[derive(Debug)]
pub(super) struct TenLine {
    pub cells: Vec<usize>,
    value_offset: usize,
    digits: u16,
    assignments: Option<Vec<[u16; TABLE_CELLS]>>,
}

impl TenLine {
    pub fn compile(layout: &SizedGrid, cells: &[usize], value_offset: u8) -> Option<Self> {
        let size = layout.size();
        let mut seen = [false; MAX_CELLS];
        if cells.is_empty()
            || cells
                .iter()
                .any(|&cell| cell >= size * size || std::mem::replace(&mut seen[cell], true))
        {
            return None;
        }
        let value_offset = usize::from(value_offset);
        let digits = ((1u32 << size.min(TOTAL + value_offset)) - 1) as u16;
        let mut line = Self {
            cells: cells.to_vec(),
            value_offset,
            digits,
            assignments: None,
        };
        if cells.len() <= TABLE_CELLS && digits.count_ones().pow(cells.len() as u32) <= 10_000 {
            let mut peers = [0u8; TABLE_CELLS];
            for (index, &cell) in cells.iter().enumerate() {
                for (earlier, &other) in cells[..index].iter().enumerate() {
                    if layout.memberships[cell].into_iter().any(|house| {
                        house != NO_REGION && layout.memberships[other].contains(&house)
                    }) {
                        peers[index] |= 1 << earlier;
                    }
                }
            }
            if peers.iter().any(|&mask| mask != 0) {
                let mut assignments = Vec::new();
                line.enumerate(0, 1, &peers, &mut [0; TABLE_CELLS], &mut assignments);
                line.assignments = Some(assignments);
            }
        }
        Some(line)
    }

    fn enumerate(
        &self,
        index: usize,
        state: u32,
        peers: &[u8; TABLE_CELLS],
        digits: &mut [u16; TABLE_CELLS],
        assignments: &mut Vec<[u16; TABLE_CELLS]>,
    ) {
        if index == self.cells.len() {
            if state == COMPLETE {
                assignments.push(*digits);
            }
            return;
        }
        let forbidden = digits[..index]
            .iter()
            .enumerate()
            .filter(|(earlier, _)| peers[index] & (1 << earlier) != 0)
            .fold(0, |mask, (_, digit)| mask | digit);
        for (bit, value) in self.values(self.digits & !forbidden) {
            let next = advance_digit(state, value);
            if next != 0 {
                digits[index] = bit;
                self.enumerate(index + 1, next, peers, digits, assignments);
            }
        }
    }

    fn values(&self, mut mask: u16) -> impl Iterator<Item = (u16, usize)> + '_ {
        mask &= self.digits;
        std::iter::from_fn(move || {
            if mask == 0 {
                return None;
            }
            let index = mask.trailing_zeros() as usize;
            let bit = 1 << index;
            mask ^= bit;
            Some((bit, index + 1 - self.value_offset))
        })
    }

    fn advance(&self, prefix: u32, digits: u16) -> u32 {
        self.values(digits).fold(0, |states, (_, value)| {
            states | advance_digit(prefix, value)
        })
    }

    pub fn permits(&self, digits: &[u8]) -> bool {
        let mut prefix = 1;
        for &cell in &self.cells {
            let rank = digits[cell];
            prefix = self.advance(
                prefix,
                if rank == 0 {
                    self.digits
                } else {
                    1 << (rank - 1)
                },
            );
            if prefix == 0 {
                return false;
            }
        }
        prefix & COMPLETE != 0
    }

    pub fn support(&self, domains: &[u16]) -> Option<[u16; MAX_CELLS]> {
        if let Some(assignments) = &self.assignments {
            let mut support = [0; MAX_CELLS];
            for assignment in assignments {
                if self
                    .cells
                    .iter()
                    .zip(assignment)
                    .all(|(&cell, &digit)| domains[cell] & digit != 0)
                {
                    for (&cell, &digit) in self.cells.iter().zip(assignment) {
                        support[cell] |= digit;
                    }
                }
            }
            return (support[self.cells[0]] != 0).then_some(support);
        }

        let mut prefixes = [0; MAX_CELLS + 1];
        prefixes[0] = 1;
        for (index, &cell) in self.cells.iter().enumerate() {
            let next = self.advance(prefixes[index], domains[cell]);
            if next == 0 {
                return None;
            }
            prefixes[index + 1] = next;
        }
        if prefixes[self.cells.len()] & COMPLETE == 0 {
            return None;
        }

        let mut support = [0; MAX_CELLS];
        let mut suffix = COMPLETE;
        for (index, &cell) in self.cells.iter().enumerate().rev() {
            let mut previous = 0;
            for (bit, value) in self.values(domains[cell]) {
                let (extend, finish) = transition_masks(value);
                let predecessors =
                    ((suffix >> value) & extend) | (u32::from(suffix & COMPLETE != 0) * finish);
                let reachable = prefixes[index] & predecessors;
                if reachable != 0 {
                    support[cell] |= bit;
                    previous |= reachable;
                }
            }
            suffix = previous;
        }
        Some(support)
    }
}

fn advance_digit(prefix: u32, value: usize) -> u32 {
    let (extend, finish) = transition_masks(value);
    ((prefix & extend) << value) | (u32::from(prefix & finish != 0) * COMPLETE)
}

/// Keep the subtotal before and after the first finished segment in separate
/// sets of bits. A completed line must have at least one whole segment.
fn transition_masks(value: usize) -> (u32, u32) {
    let extend = (SUBTOTALS >> value) * (COMPLETE + 1);
    let finish = if value == 0 {
        0
    } else {
        (1 << (TOTAL - value)) * (COMPLETE + 1)
    };
    (extend, finish)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::GridSpec;

    fn partitions(digits: &[usize]) -> bool {
        if digits.is_empty() {
            return false;
        }
        (1..=digits.len()).any(|split| {
            digits[..split].iter().sum::<usize>() == 10
                && (split == digits.len() || partitions(&digits[split..]))
        })
    }

    #[test]
    fn support_matches_enumeration_of_positive_and_zero_based_partitions() {
        let grid = SizedGrid::new(GridSpec {
            size: 6,
            box_rows: 2,
            box_columns: 3,
        })
        .unwrap();
        for cells in [[0, 9, 13, 22, 26], [0, 6, 12, 18, 24]] {
            for offset in [0, 1] {
                let line = TenLine::compile(&grid, &cells, offset).unwrap();
                for seed in 0..64u64 {
                    let masks = cells.map(|cell| {
                        (((seed * 8303 + 467).rotate_left(cell as u32)
                            ^ (seed * 31337 >> cell % 9))
                            & 63) as u16
                            | 1
                    });
                    let mut domains = [0; 36];
                    for (cell, mask) in cells.into_iter().zip(masks) {
                        domains[cell] = mask;
                    }
                    let mut expected = [0; 5];
                    for mut packed in 0..6usize.pow(5) {
                        let indexes: [usize; 5] = std::array::from_fn(|_| {
                            let index = packed % 6;
                            packed /= 6;
                            index
                        });
                        if (cells[1] != 6
                            || indexes
                                .iter()
                                .enumerate()
                                .all(|(index, digit)| !indexes[..index].contains(digit)))
                            && indexes
                                .iter()
                                .zip(masks)
                                .all(|(&index, mask)| mask & (1 << index) != 0)
                            && partitions(&indexes.map(|index| index + 1 - usize::from(offset)))
                        {
                            for (mask, index) in expected.iter_mut().zip(indexes) {
                                *mask |= 1 << index;
                            }
                        }
                    }
                    let actual = line
                        .support(&domains)
                        .map(|support| std::array::from_fn(|index| support[cells[index]]));
                    assert_eq!(actual, (expected[0] != 0).then_some(expected));
                }
            }
        }
    }

    #[test]
    fn support_accepts_a_line_that_does_not_include_cell_zero() {
        let grid = SizedGrid::new(GridSpec {
            size: 6,
            box_rows: 2,
            box_columns: 3,
        })
        .unwrap();
        let cells = [11, 17, 23, 29, 35];
        let values = [4, 6, 2, 3, 5];
        let line = TenLine::compile(&grid, &cells, 0).unwrap();
        let mut domains = [0; 36];
        for (&cell, &value) in cells.iter().zip(&values) {
            domains[cell] = 1 << (value - 1);
        }

        let support = line.support(&domains).unwrap();
        assert!(cells.iter().all(|&cell| support[cell] == domains[cell]));
    }

    #[test]
    fn support_uses_grid_cell_indexes_for_long_lines_away_from_zero() {
        let grid = SizedGrid::new(GridSpec {
            size: 6,
            box_rows: 2,
            box_columns: 3,
        })
        .unwrap();
        let cells = [30, 25, 20, 15, 10, 5];
        let values = [3, 4, 3, 5, 2, 3];
        let line = TenLine::compile(&grid, &cells, 0).unwrap();
        let mut domains = [0; 36];
        for (&cell, &value) in cells.iter().zip(&values) {
            domains[cell] = 1 << (value - 1);
        }

        let support = line.support(&domains).unwrap();
        assert!(cells.iter().all(|&cell| support[cell] == domains[cell]));
    }

    #[test]
    fn requires_a_segment_and_allows_a_single_ten_on_wide_grids() {
        let grid = SizedGrid::new(GridSpec {
            size: 16,
            box_rows: 4,
            box_columns: 4,
        })
        .unwrap();
        let line = TenLine::compile(&grid, &[0, 1, 2], 1).unwrap();
        assert!(!line.permits(&[1, 1, 1]));
        assert!(line.permits(&[1, 11, 1]));
        assert!(!line.permits(&[1, 12, 1]));
        let line = TenLine::compile(&grid, &[0], 0).unwrap();
        assert_eq!(line.support(&[u16::MAX]).unwrap()[0], 1 << 9);
        assert!(TenLine::compile(&grid, &[1, 2, 1], 0).is_none());
    }
}
