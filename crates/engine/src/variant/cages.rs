//! Killer cage compilation, exact support, and house-sum geometry.

use super::{
    CompiledVariant, KillerCage, VariantDefinitionError, VariantHouseKind, cell_mask, cells_in,
    digit_sum,
    lines::sum_support,
    search::{SearchPosition, record_support},
};
use crate::{Board, DIGITS, hints::digit_bit};

#[derive(Clone, Debug)]
pub(super) struct CompiledCage {
    pub cells: Vec<usize>,
    pub mask: u128,
    pub sum: u16,
    pub(super) allow_repeats: bool,
    pub(super) doubler_weighted: bool,
    // The source rule and cage within it, for evidence and replay.
    pub reference: [usize; 2],
    pub(super) combinations: Vec<u16>,
}

#[derive(Clone, Debug)]
pub(super) struct CageHouseSum {
    pub house: VariantHouseKind,
    pub cells: Vec<usize>,
    pub sum: u16,
    pub cages: Vec<[usize; 2]>,
    inside_combinations: Option<Vec<u16>>,
}

impl CompiledVariant {
    pub(super) fn add_cage(
        &mut self,
        cage: &KillerCage,
        rule_index: usize,
        cage_index: usize,
        occupied: &mut u128,
        allow_repeats: bool,
        doubler_weighted: bool,
    ) -> Result<(), VariantDefinitionError> {
        let index = self.cages.len();
        if cage.cells.is_empty() || cage.cells.len() > 81 {
            return Err(VariantDefinitionError::InvalidCage(index));
        }
        if doubler_weighted && cage.sum > 90 {
            return Err(VariantDefinitionError::InvalidCageSum(index));
        }
        let drawing_mask =
            cell_mask(&cage.cells).ok_or(VariantDefinitionError::InvalidCage(index))?;
        if drawing_mask.count_ones() as usize != cage.cells.len() || *occupied & drawing_mask != 0 {
            return Err(VariantDefinitionError::OverlappingCage(index));
        }
        let ignored_mask = match cage.ignored_cells.as_deref() {
            Some(cells) => cell_mask(cells).ok_or(VariantDefinitionError::InvalidCage(index))?,
            None => 0,
        };
        if ignored_mask.count_ones() as usize != cage.ignored_cells.as_deref().unwrap_or(&[]).len()
            || ignored_mask & !drawing_mask != 0
        {
            return Err(VariantDefinitionError::InvalidCage(index));
        }
        let cells: Vec<_> = cage
            .cells
            .iter()
            .copied()
            .filter(|cell| ignored_mask & (1u128 << *cell) == 0)
            .collect();
        if cells.is_empty() || cells.len() > 9 {
            return Err(VariantDefinitionError::InvalidCage(index));
        }
        let mask = cell_mask(&cells).ok_or(VariantDefinitionError::InvalidCage(index))?;
        let combinations: Vec<_> = if allow_repeats {
            if !doubler_weighted
                && !(cells.len() as u16..=9 * cells.len() as u16).contains(&cage.sum)
            {
                return Err(VariantDefinitionError::InvalidCageSum(index));
            }
            Vec::new()
        } else {
            let combinations: Vec<_> = digit_sets(cells.len(), cage.sum).collect();
            if combinations.is_empty() && !doubler_weighted {
                return Err(VariantDefinitionError::InvalidCageSum(index));
            }
            combinations
        };
        if !allow_repeats {
            self.add_peers(mask);
        }
        self.cages.push(CompiledCage {
            cells,
            mask,
            sum: cage.sum,
            allow_repeats,
            doubler_weighted,
            reference: [rule_index, cage_index],
            combinations,
        });
        *occupied |= drawing_mask;
        Ok(())
    }

    pub(super) fn cage_house_sum_scopes(&self) -> &[CageHouseSum] {
        if self.cages.is_empty() || !self.doubler_houses.is_empty() {
            return &[];
        }
        self.cage_house_sums.get_or_init(|| {
            let mut scopes = Vec::new();
            for (house, &house_mask) in self.houses.iter().zip(&self.house_masks) {
                let mut interior = house_mask;
                let mut interior_total = 45;
                let mut inside_cages = Vec::new();
                let mut covered = 0;
                let mut covering_total = 0;
                let mut covering_cages = Vec::new();
                for cage in &self.cages {
                    if cage.mask & house_mask == 0 {
                        continue;
                    }
                    if cage.mask & !house_mask == 0 {
                        interior &= !cage.mask;
                        interior_total -= i32::from(cage.sum);
                        inside_cages.push(cage.reference);
                    }
                    covered |= cage.mask;
                    covering_total += i32::from(cage.sum);
                    covering_cages.push(cage.reference);
                }
                let innies = (interior, interior_total, inside_cages, true);
                let outies = (
                    covered & !house_mask,
                    covering_total - 45,
                    covering_cages,
                    false,
                );
                for (residue, sum, cages, inside) in [innies, outies] {
                    if cages.is_empty()
                        || !(1..=9).contains(&residue.count_ones())
                        || !(1..=81).contains(&sum)
                        || !inside && covered & house_mask != house_mask
                    {
                        continue;
                    }
                    let cells: Vec<_> = cells_in(residue).collect();
                    let sum = sum as u16;
                    let inside_combinations =
                        inside.then(|| digit_sets(cells.len(), sum).collect());
                    scopes.push(CageHouseSum {
                        house: house.kind,
                        cells,
                        sum,
                        cages,
                        inside_combinations,
                    });
                }
            }
            scopes
        })
    }
}

impl CageHouseSum {
    pub(super) fn support(&self, domains: &[u16]) -> [u16; 9] {
        if let Some(sets) = &self.inside_combinations {
            distinct_support(domains, sets.iter().copied())
        } else {
            let mut support = [0; 9];
            sum_support(domains, 1 << self.sum, &mut support);
            support
        }
    }
}

impl CompiledCage {
    pub(super) fn permits_placements(&self, board: &Board) -> bool {
        if self.allow_repeats {
            let mut sum = 0u16;
            let mut empty = 0u16;
            for &cell in &self.cells {
                if board[cell] == 0 {
                    empty += 1;
                } else {
                    sum += u16::from(board[cell]);
                }
            }
            return sum + empty <= self.sum && sum + 9 * empty >= self.sum;
        }
        let fixed = self.cells.iter().fold(0, |mask, &cell| match board[cell] {
            0 => mask,
            digit => mask | digit_bit(digit),
        });
        self.combinations.iter().any(|&set| set & fixed == fixed)
    }

    pub(super) fn support(&self, domains: &[u16]) -> [u16; 9] {
        self.support_with_placed_digits(domains, 0, 0)
    }

    fn support_with_placed_digits(&self, domains: &[u16], fixed: u16, fixed_sum: u16) -> [u16; 9] {
        if self.allow_repeats {
            let mut support = [0; 9];
            let Some(target) = self.sum.checked_sub(fixed_sum) else {
                return support;
            };
            if target < 128 {
                sum_support(domains, 1 << target, &mut support[..domains.len()]);
            }
            return support;
        }
        distinct_support(
            domains,
            self.combinations
                .iter()
                .copied()
                .filter(|&set| set & fixed == fixed)
                .map(|set| set & !fixed),
        )
    }

    pub(super) fn restrict(&self, position: &mut SearchPosition) {
        let mut candidates = [0; 9];
        let mut open = [0; 9];
        let mut fixed = 0;
        let mut fixed_sum = 0;
        let mut len = 0;
        for &cell in &self.cells {
            let digit = position.board[cell];
            if digit == 0 {
                open[len] = cell;
                candidates[len] = position.masks[cell];
                len += 1;
            } else {
                fixed |= digit_bit(digit);
                fixed_sum += u16::from(digit);
            }
        }
        if len == 0 {
            return;
        }

        let support = self.support_with_placed_digits(&candidates[..len], fixed, fixed_sum);
        for (index, &cell) in open[..len].iter().enumerate() {
            position.masks[cell] &= support[index];
        }
    }

    /// Propagate a Killer total when Doubler status is still a domain.
    pub(super) fn restrict_with_doublers(&self, position: &mut SearchPosition) -> bool {
        let cells: Vec<_> = self.cells.iter().copied().collect();
        let mut options: Vec<Vec<DoublerChoice>> = cells
            .iter()
            .map(|&cell| {
                let digits = if position.board[cell] == 0 {
                    position.masks[cell]
                } else {
                    digit_bit(position.board[cell])
                };
                let mut choices = Vec::new();
                for digit in crate::hints::digits(digits) {
                    for status in [1, 2] {
                        if position.doubler_domains[cell] & status != 0 {
                            choices.push(DoublerChoice {
                                digit,
                                status,
                                contribution: u16::from(digit) * if status == 2 { 2 } else { 1 },
                            });
                        }
                    }
                }
                choices
            })
            .collect();
        if options.iter().any(Vec::is_empty) {
            position.doubler_domains[self.cells[0]] = 0;
            return true;
        }

        // Small domains first makes the memo table much sparser for ordinary cages.
        let mut order: Vec<_> = (0..cells.len()).collect();
        order.sort_by_key(|&index| options[index].len());
        let cells: Vec<_> = order.iter().map(|&index| cells[index]).collect();
        options = order
            .into_iter()
            .map(|index| options[index].clone())
            .collect();

        let digit_states = if self.allow_repeats { 1 } else { 1 << 9 };
        let sum_states = usize::from(self.sum) + 1;
        let mut memo = vec![-1i8; (cells.len() + 1) * digit_states * sum_states];
        let possible = can_finish_doubler_cage(
            0,
            0,
            0,
            self.sum,
            self.allow_repeats,
            &options,
            digit_states,
            sum_states,
            &mut memo,
        );
        if !possible {
            position.doubler_domains[self.cells[0]] = 0;
            return true;
        }

        let mut seen = vec![false; memo.len()];
        let mut supported_digits = [0u16; 9];
        let mut supported_status = [0u8; 9];
        collect_doubler_cage_support(
            0,
            0,
            0,
            self.sum,
            self.allow_repeats,
            &options,
            digit_states,
            sum_states,
            &mut memo,
            &mut seen,
            &mut supported_digits,
            &mut supported_status,
        );

        let mut changed = false;
        for (index, &cell) in cells.iter().enumerate() {
            if position.board[cell] == 0 {
                let next = position.masks[cell] & supported_digits[index];
                changed |= next != position.masks[cell];
                position.masks[cell] = next;
            } else if supported_digits[index] & digit_bit(position.board[cell]) == 0 {
                position.doubler_domains[cell] = 0;
                return true;
            }
            let next = position.doubler_domains[cell] & supported_status[index];
            changed |= next != position.doubler_domains[cell];
            position.doubler_domains[cell] = next;
        }
        changed
    }
}

#[derive(Clone, Copy)]
struct DoublerChoice {
    digit: u8,
    status: u8,
    contribution: u16,
}

fn doubler_cage_state(
    index: usize,
    used: u16,
    sum: u16,
    digit_states: usize,
    sum_states: usize,
) -> usize {
    (index * digit_states + used as usize) * sum_states + usize::from(sum)
}

fn can_finish_doubler_cage(
    index: usize,
    used: u16,
    sum: u16,
    target: u16,
    allow_repeats: bool,
    options: &[Vec<DoublerChoice>],
    digit_states: usize,
    sum_states: usize,
    memo: &mut [i8],
) -> bool {
    if sum > target {
        return false;
    }
    if index == options.len() {
        return sum == target;
    }
    let state = doubler_cage_state(
        index,
        if allow_repeats { 0 } else { used },
        sum,
        digit_states,
        sum_states,
    );
    if memo[state] >= 0 {
        return memo[state] == 1;
    }
    for choice in &options[index] {
        let bit = digit_bit(choice.digit);
        if !allow_repeats && used & bit != 0 || sum + choice.contribution > target {
            continue;
        }
        if can_finish_doubler_cage(
            index + 1,
            if allow_repeats { 0 } else { used | bit },
            sum + choice.contribution,
            target,
            allow_repeats,
            options,
            digit_states,
            sum_states,
            memo,
        ) {
            memo[state] = 1;
            return true;
        }
    }
    memo[state] = 0;
    false
}

#[allow(clippy::too_many_arguments)]
fn collect_doubler_cage_support(
    index: usize,
    used: u16,
    sum: u16,
    target: u16,
    allow_repeats: bool,
    options: &[Vec<DoublerChoice>],
    digit_states: usize,
    sum_states: usize,
    memo: &mut [i8],
    seen: &mut [bool],
    supported_digits: &mut [u16; 9],
    supported_status: &mut [u8; 9],
) {
    if index == options.len() || sum > target {
        return;
    }
    let state = doubler_cage_state(
        index,
        if allow_repeats { 0 } else { used },
        sum,
        digit_states,
        sum_states,
    );
    if seen[state] {
        return;
    }
    seen[state] = true;
    for choice in &options[index] {
        let bit = digit_bit(choice.digit);
        if !allow_repeats && used & bit != 0 || sum + choice.contribution > target {
            continue;
        }
        let next_used = if allow_repeats { 0 } else { used | bit };
        let next_sum = sum + choice.contribution;
        if !can_finish_doubler_cage(
            index + 1,
            next_used,
            next_sum,
            target,
            allow_repeats,
            options,
            digit_states,
            sum_states,
            memo,
        ) {
            continue;
        }
        supported_digits[index] |= bit;
        supported_status[index] |= choice.status;
        collect_doubler_cage_support(
            index + 1,
            next_used,
            next_sum,
            target,
            allow_repeats,
            options,
            digit_states,
            sum_states,
            memo,
            seen,
            supported_digits,
            supported_status,
        );
    }
}

pub(super) fn digit_sets(size: usize, sum: u16) -> impl Iterator<Item = u16> {
    (1..=DIGITS).filter(move |set| set.count_ones() as usize == size && digit_sum(*set) == sum)
}

pub(super) fn distinct_support(domains: &[u16], sets: impl Iterator<Item = u16>) -> [u16; 9] {
    let mut support = [0; 9];
    // A digit set only supports a candidate if its digits can be assigned to the cells.
    for set in sets {
        record_support(set, domains, &mut support, &mut [None; 512]);
    }
    support
}
