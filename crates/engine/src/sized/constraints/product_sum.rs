use crate::variant::{reachable_sums_with_offset, sum_support_with_prefix_and_offset};

use super::{SizedGrid, MAX_SIZE};

const SUM_WORDS: usize = 5;

#[derive(Debug)]
pub(super) struct ProductSum {
    ends: [usize; 2],
    cells: Vec<usize>,
}

impl ProductSum {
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
                let total = usize::from(first - value_offset) * usize::from(second - value_offset);
                if has_sum(&reachable, total) {
                    end_support[0] |= first_mask;
                    end_support[1] |= second_mask;
                    totals[total / u128::BITS as usize] |= 1 << (total % u128::BITS as usize);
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
        line_sum == first * second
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

    fn puzzle() -> (SizedGrid, ProductSum) {
        let grid = SizedGrid::without_regions(9).unwrap();
        let product_sum = ProductSum::compile(&grid, [0, 1], &[2, 3, 4]).unwrap();
        (grid, product_sum)
    }

    #[test]
    fn supports_endpoint_products_from_the_interior_sum() {
        let (_, product_sum) = puzzle();
        let mut candidates = [0; 81];
        candidates[0] = bit(4);
        candidates[1] = bit(4);
        candidates[2] = bit(3);
        candidates[3] = bit(5);
        candidates[4] = bit(8);

        let (ends, line) = product_sum.support(&candidates, 0);
        assert_eq!(ends, [bit(4), bit(4)]);
        assert_eq!(&line[..3], &[bit(3), bit(5), bit(8)]);
        assert!(product_sum.permits(&[4, 4, 3, 5, 8], 0));
    }

    #[test]
    fn rejects_endpoint_pairs_with_an_impossible_product() {
        let (_, product_sum) = puzzle();
        let mut candidates = [0; 81];
        candidates[0] = bit(3);
        candidates[1] = bit(4);
        candidates[2] = bit(1);
        candidates[3] = bit(2);
        candidates[4] = bit(3);

        assert_eq!(product_sum.support(&candidates, 0).0, [0, 0]);
        assert!(!product_sum.permits(&[3, 4, 1, 2, 3], 0));
    }

    #[test]
    fn uses_displayed_zero_based_endpoint_values() {
        let grid = SizedGrid::without_regions(6).unwrap();
        let product_sum = ProductSum::compile(&grid, [0, 1], &[2, 3, 4]).unwrap();
        let mut candidates = [0; 36];
        candidates[0] = bit(5);
        candidates[1] = bit(4);
        candidates[2] = bit(4);
        candidates[3] = bit(5);
        candidates[4] = bit(6);

        assert!(product_sum.permits(&[5, 4, 4, 5, 6], 1));
        assert_eq!(product_sum.support(&candidates, 1).0, [bit(5), bit(4)]);
    }
}
