use crate::variant::{reachable_sums_with_offset, sum_support_with_prefix_and_offset};

use super::{SizedGrid, MAX_SIZE};

const SUM_WORDS: usize = 5;

#[derive(Debug)]
pub(super) struct SplitPea {
    pub(super) ends: [usize; 2],
    pub(super) cells: Vec<usize>,
}

impl SplitPea {
    pub(super) fn compile(layout: &SizedGrid, ends: [usize; 2], cells: &[usize]) -> Option<Self> {
        if layout.size() > 9
            || ends[0] == ends[1]
            || ends.iter().any(|&cell| cell >= layout.cell_count())
            || !(1..=2 * layout.size()).contains(&cells.len())
            || cells.iter().enumerate().any(|(index, &cell)| {
                cell >= layout.cell_count()
                    || ends.contains(&cell)
                    || cells[..index].contains(&cell)
            })
        {
            return None;
        }

        Some(Self {
            ends,
            cells: cells.to_vec(),
        })
    }

    pub(super) fn support(
        &self,
        candidates: &[u16],
        value_offset: u8,
    ) -> ([u16; 2], [u16; 2 * MAX_SIZE]) {
        let end_domains = self.ends.map(|cell| candidates[cell]);
        let mut line_domains = [0; 2 * MAX_SIZE];
        for (&cell, domain) in self.cells.iter().zip(&mut line_domains) {
            *domain = candidates[cell];
        }

        let line = &line_domains[..self.cells.len()];
        let reachable = reachable_sums_with_offset::<SUM_WORDS>(line, value_offset);
        let mut end_support = [0; 2];
        let mut totals = [0; SUM_WORDS];
        for (first, first_mask) in digits(end_domains[0]).map(|digit| (digit, 1 << (digit - 1))) {
            for (second, second_mask) in
                digits(end_domains[1]).map(|digit| (digit, 1 << (digit - 1)))
            {
                let a = usize::from(first - value_offset);
                let b = usize::from(second - value_offset);
                for total in [10 * a + b, 10 * b + a] {
                    if has_sum(&reachable, total) {
                        end_support[0] |= first_mask;
                        end_support[1] |= second_mask;
                        totals[total / u128::BITS as usize] |= 1 << (total % u128::BITS as usize);
                    }
                }
            }
        }

        let mut line_support = [0; 2 * MAX_SIZE];
        let mut prefix = [[0; SUM_WORDS]; 2 * MAX_SIZE + 1];
        sum_support_with_prefix_and_offset(
            line,
            totals,
            &mut line_support[..self.cells.len()],
            &mut prefix,
            value_offset,
        );
        (end_support, line_support)
    }

    pub(super) fn permits(&self, digits: &[u8], value_offset: u8) -> bool {
        if self.ends.iter().any(|&cell| digits[cell] == 0)
            || self.cells.iter().any(|&cell| digits[cell] == 0)
        {
            return false;
        }
        let first = usize::from(digits[self.ends[0]] - value_offset);
        let second = usize::from(digits[self.ends[1]] - value_offset);
        let line_sum = self
            .cells
            .iter()
            .map(|&cell| usize::from(digits[cell] - value_offset))
            .sum::<usize>();
        line_sum == 10 * first + second || line_sum == 10 * second + first
    }
}

fn digits(mut mask: u16) -> impl Iterator<Item = u8> {
    std::iter::from_fn(move || {
        if mask == 0 {
            return None;
        }
        let bit = mask & mask.wrapping_neg();
        mask ^= bit;
        Some(bit.trailing_zeros() as u8 + 1)
    })
}

fn has_sum(sums: &[u128; SUM_WORDS], sum: usize) -> bool {
    sums.get(sum / u128::BITS as usize)
        .is_some_and(|word| word & (1 << (sum % u128::BITS as usize)) != 0)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn bit(digit: u8) -> u16 {
        1 << (digit - 1)
    }

    fn puzzle() -> (SizedGrid, SplitPea) {
        let grid = SizedGrid::without_regions(9).unwrap();
        let split_pea = SplitPea::compile(&grid, [0, 1], &[2, 3, 4]).unwrap();
        (grid, split_pea)
    }

    #[test]
    fn supports_a_single_feasible_endpoint_order() {
        let (_, split_pea) = puzzle();
        let mut candidates = [0; 81];
        candidates[0] = bit(1);
        candidates[1] = bit(2);
        candidates[2] = bit(3);
        candidates[3] = bit(4);
        candidates[4] = bit(5);

        let (ends, line) = split_pea.support(&candidates, 0);
        assert_eq!(ends, [bit(1), bit(2)]);
        assert_eq!(&line[..3], &[bit(3), bit(4), bit(5)]);
        assert!(split_pea.permits(&[1, 2, 3, 4, 5], 0));
    }

    #[test]
    fn supports_both_endpoint_orders_when_both_totals_are_reachable() {
        let (_, split_pea) = puzzle();
        let mut candidates = [0; 81];
        candidates[0] = bit(1) | bit(2);
        candidates[1] = bit(1) | bit(2);
        candidates[2] = 0b1_1111_1111;
        candidates[3] = 0b1_1111_1111;
        candidates[4] = 0b1_1111_1111;

        let (ends, _) = split_pea.support(&candidates, 0);
        assert_eq!(ends, [bit(1) | bit(2), bit(1) | bit(2)]);
        assert!(split_pea.permits(&[1, 2, 3, 4, 5], 0));
        assert!(split_pea.permits(&[2, 1, 6, 7, 8], 0));
    }

    #[test]
    fn rejects_an_unreachable_total_and_sums_only_interior_cells() {
        let (_, split_pea) = puzzle();
        let mut impossible = [0; 81];
        impossible[0] = bit(1);
        impossible[1] = bit(2);
        impossible[2] = bit(1);
        impossible[3] = bit(1);
        impossible[4] = bit(1);
        assert_eq!(split_pea.support(&impossible, 0).0, [0, 0]);

        let long =
            SplitPea::compile(&SizedGrid::without_regions(9).unwrap(), [0, 1], &[2, 3, 4]).unwrap();
        assert!(long.permits(&[3, 1, 3, 4, 6], 0));
        assert!(!long.permits(&[3, 1, 3, 4, 7], 0));
    }

    #[test]
    fn rejects_grids_without_single_digit_endpoints() {
        let grid = SizedGrid::without_regions(10).unwrap();
        assert!(SplitPea::compile(&grid, [0, 1], &[2]).is_none());
    }
}
