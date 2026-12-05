use super::{MAX_SIZE, SizedGrid};
use crate::hints::digits;
use crate::variant::{KillerCage, digit_set_support, record_support};

#[derive(Debug)]
pub(super) struct Cage {
    pub(super) cells: Vec<usize>,
    sets: Vec<u16>,
    size: usize,
    sum: usize,
    allow_repeats: bool,
}

impl Cage {
    pub(super) fn compile(
        layout: &SizedGrid,
        cage: &KillerCage,
        occupied: &mut [bool; MAX_SIZE * MAX_SIZE],
        allow_repeats: bool,
        value_offset: u8,
    ) -> Option<Self> {
        let size = layout.size();
        let count = cage.cells.len();
        let max_count = if allow_repeats {
            layout.cell_count()
        } else {
            size
        };
        if !(1..=max_count).contains(&count) {
            return None;
        }
        for &cell in &cage.cells {
            if cell >= layout.cell_count() || std::mem::replace(&mut occupied[cell], true) {
                return None;
            }
        }
        let sum = usize::from(cage.sum) + count * usize::from(value_offset);
        let sets: Vec<_> = if allow_repeats {
            if !(count..=count * size).contains(&sum) {
                return None;
            }
            Vec::new()
        } else {
            (1..=layout.digit_mask())
                .filter(|mask| mask.count_ones() as usize == count)
                .filter(|&mask| digits(mask).map(u16::from).sum::<u16>() as usize == sum)
                .collect()
        };
        (allow_repeats || !sets.is_empty()).then(|| Self {
            cells: cage.cells.clone(),
            sets,
            size,
            sum,
            allow_repeats,
        })
    }

    pub(super) fn permits(&self, digits: &[u8]) -> bool {
        let mut used = 0;
        let mut sum = 0usize;
        let mut empty = 0;
        for &cell in &self.cells {
            let digit = digits[cell];
            if digit == 0 {
                empty += 1;
                continue;
            }
            sum += usize::from(digit);
            if self.allow_repeats {
                continue;
            }
            let bit = 1 << (digit - 1);
            if used & bit != 0 {
                return false;
            }
            used |= bit;
        }
        if self.allow_repeats {
            sum + empty <= self.sum && sum + empty * self.size >= self.sum
        } else {
            self.sets.iter().any(|set| used & !set == 0)
        }
    }

    pub(super) fn support(&self, domains: &[u16]) -> [u16; MAX_SIZE] {
        let len = self.cells.len();
        let mut input = [0; MAX_SIZE];
        for (&cell, mask) in self.cells.iter().zip(&mut input) {
            *mask = domains[cell];
        }
        let input = &input[..len];
        let mut support = [0; MAX_SIZE];
        if self.allow_repeats {
            let target = self.sum;
            let mut prefix = vec![vec![false; target + 1]; len + 1];
            prefix[0][0] = true;
            for index in 0..len {
                for sum in 0..=target {
                    if !prefix[index][sum] {
                        continue;
                    }
                    for digit in 1..=self.size {
                        if input[index] & (1 << (digit - 1)) != 0 && sum + digit <= target {
                            prefix[index + 1][sum + digit] = true;
                        }
                    }
                }
            }
            let mut suffix = vec![vec![false; target + 1]; len + 1];
            suffix[len][0] = true;
            for index in (0..len).rev() {
                for sum in 0..=target {
                    if !suffix[index + 1][sum] {
                        continue;
                    }
                    for digit in 1..=self.size {
                        if input[index] & (1 << (digit - 1)) != 0 && sum + digit <= target {
                            suffix[index][sum + digit] = true;
                        }
                    }
                }
            }
            if !prefix[len][target] {
                return support;
            }
            for index in 0..len {
                for digit in 1..=self.size {
                    if input[index] & (1 << (digit - 1)) == 0 || digit > target {
                        continue;
                    }
                    if (0..=target - digit).any(|before| {
                        prefix[index][before] && suffix[index + 1][target - digit - before]
                    }) {
                        support[index] |= 1 << (digit - 1);
                    }
                }
            }
            return support;
        }
        match *input {
            [only] => support[0] = only & self.sets[0],
            [left, right] => {
                for &set in &self.sets {
                    let low = set & set.wrapping_neg();
                    let high = set ^ low;
                    if left & low != 0 && right & high != 0 {
                        support[0] |= low;
                        support[1] |= high;
                    }
                    if left & high != 0 && right & low != 0 {
                        support[0] |= high;
                        support[1] |= low;
                    }
                }
            }
            _ if self.size <= 9 => {
                let mut cache = [None; 512];
                for &set in &self.sets {
                    record_support(set, input, &mut support, &mut cache);
                    if support[..len] == *input {
                        break;
                    }
                }
            }
            _ => {
                for &set in &self.sets {
                    digit_set_support(set, input, &mut support[..len]);
                    if support[..len] == *input {
                        break;
                    }
                }
            }
        }
        support
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn two_cell_support_matches_independent_digit_pairs() {
        let layout = SizedGrid::without_regions(7).unwrap();
        for sum in 3..=13 {
            let cage = Cage::compile(
                &layout,
                &KillerCage {
                    cells: vec![0, 1],
                    sum,
                    ignored_cells: None,
                },
                &mut [false; MAX_SIZE * MAX_SIZE],
                false,
                0,
            )
            .unwrap();
            for left in 0..=layout.digit_mask() {
                for right in 0..=layout.digit_mask() {
                    let mut expected = [0; MAX_SIZE];
                    for a in digits(left) {
                        for b in digits(right) {
                            if a != b && u16::from(a) + u16::from(b) == sum {
                                expected[0] |= 1 << (a - 1);
                                expected[1] |= 1 << (b - 1);
                            }
                        }
                    }
                    assert_eq!(cage.support(&[left, right]), expected);
                }
            }
        }
    }

    #[test]
    fn repeatable_cage_support_allows_duplicate_digits_and_zero_based_totals() {
        let layout = SizedGrid::without_regions(7).unwrap();
        let cage = Cage::compile(
            &layout,
            &KillerCage {
                cells: vec![0, 1],
                sum: 2,
                ignored_cells: None,
            },
            &mut [false; MAX_SIZE * MAX_SIZE],
            true,
            1,
        )
        .unwrap();
        let repeated = 1 << 1;
        let mut expected = [0; MAX_SIZE];
        expected[..2].fill(repeated);
        assert_eq!(cage.support(&[repeated, repeated]), expected);
        assert!(cage.permits(&[2, 2]));
        assert!(!cage.permits(&[2, 3]));
        assert_eq!(cage.support(&[1 << 1, 1 << 2]), [0; MAX_SIZE]);
    }
}
