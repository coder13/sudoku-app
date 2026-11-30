//! Couples two unknown Sandwich totals to a seven-cell all-different group.

use std::collections::HashMap;

use super::{ClueDirection, SandwichRegionClue, cell_mask, lines::valid_ray};
use crate::{Board, CELLS, DIGITS, hints::digit_bit};

const REGION_MASK_COUNT: usize = 1 << 9;
const SIGNATURE_COUNT: usize = 9 * 9 * REGION_MASK_COUNT;
const ALL_DIGITS: u16 = DIGITS;

#[derive(Clone, Debug)]
pub(super) struct CompiledSandwichRegion {
    cells: [usize; 7],
    lines: [[usize; 9]; 2],
    shared: usize,
}

struct LineSignatures {
    support: Vec<[u16; 9]>,
    masks_by_sum_and_shared_digit: Vec<Vec<u16>>,
}

impl CompiledSandwichRegion {
    pub(super) fn compile(cells: &[usize], clues: &[SandwichRegionClue]) -> Result<Self, ()> {
        if cells.len() != 7 || cell_mask(cells).is_none() || clues.len() != 2 {
            return Err(());
        }
        let mut lines = [[0; 9]; 2];
        let mut vertical = [false; 2];
        for (index, clue) in clues.iter().enumerate() {
            if !valid_ray(&clue.cells, clue.direction, false) {
                return Err(());
            }
            lines[index] = clue.cells.as_slice().try_into().map_err(|_| ())?;
            vertical[index] = matches!(clue.direction, ClueDirection::North | ClueDirection::South);
        }
        if vertical[0] == vertical[1] {
            return Err(());
        }
        let shared = lines[0]
            .iter()
            .copied()
            .find(|cell| lines[1].contains(cell))
            .ok_or(())?;
        let first_mask = cell_mask(&lines[0]).ok_or(())?;
        let second_mask = cell_mask(&lines[1]).ok_or(())?;
        if (first_mask & second_mask).count_ones() != 1 {
            return Err(());
        }
        let cells: [usize; 7] = cells.try_into().map_err(|_| ())?;
        Ok(Self {
            cells,
            lines,
            shared,
        })
    }

    pub(super) fn mask(&self) -> u128 {
        self.cells
            .iter()
            .chain(self.lines.iter().flatten())
            .fold(0, |mask, &cell| mask | (1u128 << cell))
    }

    pub(super) fn support(&self, domains: &[u16; CELLS], output: &mut [u16; CELLS]) {
        let region_positions = std::array::from_fn::<_, 81, _>(|cell| {
            self.cells.iter().position(|&marked| marked == cell)
        });
        let lines = [
            line_signatures(&self.lines[0], self.shared, &region_positions, domains),
            line_signatures(&self.lines[1], self.shared, &region_positions, domains),
        ];
        let line_mask = self
            .lines
            .iter()
            .flatten()
            .fold(0u128, |mask, &cell| mask | (1u128 << cell));
        let remaining_cells: Vec<_> = self
            .cells
            .iter()
            .copied()
            .filter(|&cell| line_mask & (1u128 << cell) == 0)
            .collect();
        let mut remaining_support_cache: HashMap<u16, Option<Vec<u16>>> = HashMap::new();

        for first_sum in 1..=9 {
            let first_sum_bit = digit_bit(first_sum);
            for second_sum in 1..=9 {
                let second_sum_bit = digit_bit(second_sum);
                if first_sum == second_sum {
                    continue;
                }
                let region_digits = ALL_DIGITS & !(first_sum_bit | second_sum_bit);
                for shared_digit in 1..=9 {
                    let first_masks = &(lines[0].masks_by_sum_and_shared_digit
                        [usize::from(first_sum - 1) * 9 + usize::from(shared_digit - 1)]);
                    let second_masks = &(lines[1].masks_by_sum_and_shared_digit
                        [usize::from(second_sum - 1) * 9 + usize::from(shared_digit - 1)]);
                    if first_masks.is_empty() || second_masks.is_empty() {
                        continue;
                    }
                    let shared_region_digit =
                        region_positions[self.shared].map_or(0, |_| digit_bit(shared_digit));
                    for &first_region in first_masks {
                        if first_region & !region_digits != 0 {
                            continue;
                        }
                        for &second_region in second_masks {
                            if first_region & second_region != shared_region_digit {
                                continue;
                            }
                            let used = first_region | second_region;
                            if used & !region_digits != 0 {
                                continue;
                            }
                            let missing = region_digits & !used;
                            if missing.count_ones() as usize != remaining_cells.len() {
                                continue;
                            }
                            let support =
                                remaining_support_cache.entry(missing).or_insert_with(|| {
                                    distinct_assignment_support(&remaining_cells, missing, domains)
                                });
                            let Some(remaining_support) = support else {
                                continue;
                            };
                            let first_index =
                                signature_index(first_sum, shared_digit, first_region);
                            let second_index =
                                signature_index(second_sum, shared_digit, second_region);
                            for (cell, &mask) in
                                self.lines[0].iter().zip(&lines[0].support[first_index])
                            {
                                output[*cell] |= mask;
                            }
                            for (cell, &mask) in
                                self.lines[1].iter().zip(&lines[1].support[second_index])
                            {
                                output[*cell] |= mask;
                            }
                            for (&cell, mask) in remaining_cells.iter().zip(remaining_support) {
                                output[cell] |= *mask;
                            }
                        }
                    }
                }
            }
        }
    }

    pub(super) fn permits_complete(&self, board: &Board) -> bool {
        let first_sum = sandwich_total(&self.lines[0].map(|cell| board[cell]));
        let second_sum = sandwich_total(&self.lines[1].map(|cell| board[cell]));
        if !(1..=9).contains(&first_sum)
            || !(1..=9).contains(&second_sum)
            || first_sum == second_sum
        {
            return false;
        }
        let mut used = 0;
        for &cell in &self.cells {
            let bit = digit_bit(board[cell]);
            if used & bit != 0 {
                return false;
            }
            used |= bit;
        }
        used | digit_bit(first_sum) | digit_bit(second_sum) == ALL_DIGITS
    }
}

fn line_signatures(
    cells: &[usize; 9],
    shared: usize,
    region_positions: &[Option<usize>; CELLS],
    domains: &[u16; CELLS],
) -> LineSignatures {
    let mut support = vec![[0; 9]; SIGNATURE_COUNT];
    let mut order = std::array::from_fn::<_, 9, _>(|index| index);
    order.sort_unstable_by_key(|&index| domains[cells[index]].count_ones());
    let shared_index = cells.iter().position(|&cell| cell == shared).unwrap();
    let mut values = [0; 9];
    enumerate_line(
        0,
        &order,
        cells,
        shared_index,
        region_positions,
        domains,
        0,
        &mut values,
        &mut support,
    );
    let mut masks_by_sum_and_shared_digit = vec![Vec::new(); 81];
    for sum in 1..=9 {
        for shared_digit in 1..=9 {
            let bucket = &mut masks_by_sum_and_shared_digit
                [usize::from(sum - 1) * 9 + usize::from(shared_digit - 1)];
            for region_mask in 0..REGION_MASK_COUNT {
                let index = signature_index(sum, shared_digit, region_mask as u16);
                if support[index][0] != 0 {
                    bucket.push(region_mask as u16);
                }
            }
        }
    }
    LineSignatures {
        support,
        masks_by_sum_and_shared_digit,
    }
}

#[allow(clippy::too_many_arguments)]
fn enumerate_line(
    depth: usize,
    order: &[usize; 9],
    cells: &[usize; 9],
    shared_index: usize,
    region_positions: &[Option<usize>; CELLS],
    domains: &[u16; CELLS],
    used: u16,
    values: &mut [u8; 9],
    support: &mut [[u16; 9]],
) {
    if depth == 9 {
        let one = values.iter().position(|&digit| digit == 1).unwrap();
        let nine = values.iter().position(|&digit| digit == 9).unwrap();
        let (start, end) = if one < nine { (one, nine) } else { (nine, one) };
        let sum: u8 = values[start + 1..end].iter().sum();
        if !(1..=9).contains(&sum) {
            return;
        }
        let shared_digit = values[shared_index];
        let region_mask = cells.iter().enumerate().fold(0u16, |mask, (index, &cell)| {
            region_positions[cell].map_or(mask, |_| mask | digit_bit(values[index]))
        });
        let signature = signature_index(sum, shared_digit, region_mask);
        for (index, &digit) in values.iter().enumerate() {
            support[signature][index] |= digit_bit(digit);
        }
        return;
    }
    let position = order[depth];
    let cell = cells[position];
    let mut candidates = domains[cell] & !used;
    while candidates != 0 {
        let bit = candidates & candidates.wrapping_neg();
        candidates &= !bit;
        let digit = bit.trailing_zeros() as u8 + 1;
        values[position] = digit;
        enumerate_line(
            depth + 1,
            order,
            cells,
            shared_index,
            region_positions,
            domains,
            used | bit,
            values,
            support,
        );
    }
}

fn signature_index(sum: u8, shared_digit: u8, region_mask: u16) -> usize {
    (usize::from(sum - 1) * 9 + usize::from(shared_digit - 1)) * REGION_MASK_COUNT
        + usize::from(region_mask)
}

fn distinct_assignment_support(
    cells: &[usize],
    required: u16,
    domains: &[u16; CELLS],
) -> Option<Vec<u16>> {
    if required.count_ones() as usize != cells.len() {
        return None;
    }
    let mut order: Vec<_> = (0..cells.len()).collect();
    order.sort_unstable_by_key(|&index| (domains[cells[index]] & required).count_ones());
    let mut support = vec![0; cells.len()];
    enumerate_distinct_assignment(0, &order, cells, required, 0, domains, &mut support);
    support.iter().all(|&mask| mask != 0).then_some(support)
}

fn enumerate_distinct_assignment(
    depth: usize,
    order: &[usize],
    cells: &[usize],
    required: u16,
    used: u16,
    domains: &[u16; CELLS],
    support: &mut [u16],
) -> bool {
    if depth == order.len() {
        return used == required;
    }
    let index = order[depth];
    let mut candidates = domains[cells[index]] & required & !used;
    let mut any = false;
    while candidates != 0 {
        let bit = candidates & candidates.wrapping_neg();
        candidates &= !bit;
        if enumerate_distinct_assignment(
            depth + 1,
            order,
            cells,
            required,
            used | bit,
            domains,
            support,
        ) {
            support[index] |= bit;
            any = true;
        }
    }
    any
}

fn sandwich_total(line: &[u8; 9]) -> u8 {
    let one = line.iter().position(|&digit| digit == 1).unwrap();
    let nine = line.iter().position(|&digit| digit == 9).unwrap();
    let (start, end) = if one < nine { (one, nine) } else { (nine, one) };
    line[start + 1..end].iter().sum()
}

#[cfg(test)]
mod tests {
    use super::*;

    const SOLUTION: &str =
        "692587143721843965945361287518692734174238659867425391386159472439716528253974816";
    const REGION: [usize; 7] = [18, 4, 26, 7, 54, 62, 6];

    fn rule() -> CompiledSandwichRegion {
        CompiledSandwichRegion::compile(
            &REGION,
            &[
                SandwichRegionClue {
                    cells: (0..9).map(|row| row * 9 + 1).collect(),
                    direction: ClueDirection::South,
                },
                SandwichRegionClue {
                    cells: (0..9).map(|column| 54 + column).collect(),
                    direction: ClueDirection::East,
                },
            ],
        )
        .unwrap()
    }

    fn solution() -> Board {
        std::array::from_fn(|cell| SOLUTION.as_bytes()[cell] - b'0')
    }

    #[test]
    fn published_solution_uses_each_digit_once_across_cells_and_totals() {
        let rule = rule();
        let board = solution();
        assert!(rule.permits_complete(&board));

        let mut changed = board;
        changed[18] = 6;
        assert!(!rule.permits_complete(&changed));
    }

    #[test]
    fn support_removes_a_region_digit_used_by_an_unknown_total() {
        let rule = rule();
        let board = solution();
        let mut domains = board.map(digit_bit);
        domains[18] |= digit_bit(6);
        let mut support = [0; CELLS];

        rule.support(&domains, &mut support);

        assert_eq!(support[18], digit_bit(9));
    }

    #[test]
    fn support_rejects_repeated_region_digits_across_the_clue_lines() {
        let cells = [10, 54, 55, 57, 60, 61, 62];
        let rule = CompiledSandwichRegion::compile(
            &cells,
            &[
                SandwichRegionClue {
                    cells: (0..9).map(|row| row * 9 + 1).collect(),
                    direction: ClueDirection::South,
                },
                SandwichRegionClue {
                    cells: (0..9).map(|column| 54 + column).collect(),
                    direction: ClueDirection::East,
                },
            ],
        )
        .unwrap();
        let mut board = solution();
        board[10] = 4;
        board[19] = 2;
        assert!(!rule.permits_complete(&board));

        let domains = board.map(digit_bit);
        let mut support = [0; CELLS];
        rule.support(&domains, &mut support);
        assert!(support.iter().all(|&mask| mask == 0));
    }

    #[test]
    fn compile_rejects_two_clues_on_the_same_axis() {
        let clues = [
            SandwichRegionClue {
                cells: (0..9).map(|row| row * 9 + 1).collect(),
                direction: ClueDirection::South,
            },
            SandwichRegionClue {
                cells: (0..9).map(|row| row * 9 + 2).collect(),
                direction: ClueDirection::South,
            },
        ];
        assert!(CompiledSandwichRegion::compile(&REGION, &clues).is_err());
    }
}
