use super::MAX_SIZE;
use crate::variant::digit_set_support;

#[derive(Debug)]
pub(super) struct NabnerLine {
    pub cells: Vec<usize>,
    sets: Vec<u16>,
}

impl NabnerLine {
    pub fn compile(size: usize, cells: &[usize]) -> Option<Self> {
        if !(2..=size.div_ceil(2)).contains(&cells.len())
            || cells
                .iter()
                .enumerate()
                .any(|(index, &cell)| cell >= size * size || cells[..index].contains(&cell))
        {
            return None;
        }
        let mut sets = Vec::new();
        add_sets(0, size, cells.len(), 0, &mut sets);
        Some(Self {
            cells: cells.to_vec(),
            sets,
        })
    }

    pub fn permits(&self, digits: &[u8]) -> bool {
        let mut placed = 0u16;
        for rank in self
            .cells
            .iter()
            .map(|&cell| digits[cell])
            .filter(|&rank| rank != 0)
        {
            let bit = 1 << (rank - 1);
            if placed & bit != 0 {
                return false;
            }
            placed |= bit;
        }
        self.sets.iter().any(|&set| set & placed == placed)
    }

    pub fn support(&self, domains: &[u16]) -> Option<[u16; MAX_SIZE]> {
        let mut input = [0; MAX_SIZE];
        let mut union = 0;
        let mut required = 0;
        for (&cell, mask) in self.cells.iter().zip(&mut input) {
            *mask = domains[cell];
            if mask.is_power_of_two() {
                if required & *mask != 0 {
                    return None;
                }
                required |= *mask;
            }
            union |= *mask;
        }
        let length = self.cells.len();
        let input = &input[..length];
        let mut support = [0; MAX_SIZE];
        for &set in &self.sets {
            if set & union == set && set & required == required {
                digit_set_support(set, input, &mut support[..length]);
                if support[..length] == *input {
                    break;
                }
            }
        }
        (support[0] != 0).then_some(support)
    }
}

fn add_sets(first: usize, size: usize, remaining: usize, digits: u16, sets: &mut Vec<u16>) {
    if remaining == 0 {
        sets.push(digits);
        return;
    }
    let end = size - 2 * (remaining - 1);
    for rank in first..end {
        add_sets(rank + 2, size, remaining - 1, digits | (1 << rank), sets);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepted_sets_match_an_independent_mask_check_at_every_size() {
        for size in 3usize..=16 {
            for length in 2..=size.div_ceil(2) {
                let cells: Vec<_> = (0..length).collect();
                let line = NabnerLine::compile(size, &cells).unwrap();
                let mut actual = line.sets;
                actual.sort_unstable();
                let expected = (0..(1u32 << size))
                    .filter(|&mask| mask.count_ones() as usize == length && mask & (mask << 1) == 0)
                    .map(|mask| mask as u16)
                    .collect::<Vec<_>>();
                assert_eq!(actual, expected);
            }
        }
    }

    #[test]
    fn candidate_support_uses_the_entire_line() {
        let line = NabnerLine::compile(6, &[0, 3, 8]).unwrap();
        let mut domains = [63; 9];
        domains[0] = 0b001100;
        let support = line.support(&domains).unwrap();
        assert_eq!(support[..3], [0b001100, 0b110011, 0b110011]);
        domains[3] = 0b000010;
        domains[8] = 0b000100;
        assert!(line.support(&domains).is_none());
    }
}
