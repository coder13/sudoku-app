mod group_sums;
pub(super) mod groups;
mod inside_grid;
pub(super) mod ray_houses;
pub(super) mod region_sums;
pub(super) mod renban_sum;

pub(super) use group_sums::{
    DisjointGroupSum, GroupSumChain, GroupSumHouse, GroupSumPhase, ModularSum, compile_line_sums,
};

use std::{collections::HashMap, ops::Range, sync::Arc};

use super::cages::{digit_sets, distinct_support};
use super::{
    AlternativeCage, AmbiguousLine, AmbiguousLineInterpretation, ClueDirection, CompiledVariant,
    PillDigitSource, PuzzleRule, TerrainValueTransform, VariantDefinitionError, VariantHouseKind,
    VariantTechnique, cell_mask,
};
use crate::{
    CELLS, DIGITS,
    hints::{digit_bit, digits},
};

const TERRAIN_SANDWICH_MAX_ROWS: usize = 362_880;
const TERRAIN_SANDWICH_MAX_WORDS: usize = TERRAIN_SANDWICH_MAX_ROWS.div_ceil(u64::BITS as usize);

#[derive(Clone, Debug)]
pub(super) struct LineConstraint {
    pub cells: Vec<usize>,
    pub technique: VariantTechnique,
    pub rule_index: usize,
    kind: LineKind,
}

#[derive(Clone, Debug)]
enum LineKind {
    EqualSums {
        parts: Vec<Range<usize>>,
        distinct_parts: bool,
    },
    Copycat {
        left_len: usize,
    },
    AverageArrow,
    ProductArrow,
    PillArrow {
        pill_len: usize,
    },
    NumberedRoom {
        digit: u8,
    },
    NumberedRoomPillArrow {
        pill: Vec<PillDigitIndices>,
        shaft: Vec<PillDigitIndices>,
    },
    Elevator {
        marker_index: usize,
    },
    Sum(u16),
    Renban,
    ConsecutiveRun {
        from_bulb: bool,
    },
    BulblessThermometer,
    DistinctCells,
    InsideGrid(inside_grid::InsideGrid),
    ThreeGroups(groups::GroupLine),
    AmbiguousLine {
        exactly: u8,
        interpretations: Vec<AmbiguousLineInterpretation>,
        closed: bool,
        region_parts: Vec<Vec<usize>>,
    },
    DigitOrder {
        digits: Vec<u8>,
    },
    ForbiddenEntropicConnection,
    Between,
    Lockout,
    Outside(OutsideClue),
    AlternativeCage {
        combinations: Vec<u16>,
    },
    TerrainSandwich {
        satisfying_rows: Arc<TerrainSandwichRows>,
    },
}

#[derive(Clone, Debug)]
enum PillDigitIndices {
    Cell(usize),
    NumberedRoom([usize; 9]),
}

fn ordered_numbered_room(cells: &[usize]) -> bool {
    if cells.len() != 9 || cells.iter().any(|cell| *cell >= CELLS) {
        return false;
    }
    let first = cells[0];
    let row = first / 9;
    let column = first % 9;
    let unique = cells
        .iter()
        .copied()
        .collect::<std::collections::HashSet<_>>()
        .len()
        == 9;
    unique
        && (cells
            .iter()
            .enumerate()
            .all(|(index, cell)| *cell == row * 9 + index)
            || cells
                .iter()
                .enumerate()
                .all(|(index, cell)| *cell == row * 9 + 8 - index)
            || cells
                .iter()
                .enumerate()
                .all(|(index, cell)| *cell == index * 9 + column)
            || cells
                .iter()
                .enumerate()
                .all(|(index, cell)| *cell == (8 - index) * 9 + column))
}

const AMBIGUOUS_LINE_PAIR_STATES: usize = 100;
const AMBIGUOUS_LINE_STATUS_COUNT: usize = 8;
const AMBIGUOUS_LINE_STATES: usize = AMBIGUOUS_LINE_PAIR_STATES * AMBIGUOUS_LINE_STATUS_COUNT;

fn ambiguous_line_state(first: usize, second: usize, failed: u8) -> usize {
    (first * 10 + second) * AMBIGUOUS_LINE_STATUS_COUNT + usize::from(failed)
}

fn ambiguous_line_advance(state: usize, digit: usize) -> usize {
    let failed = (state % AMBIGUOUS_LINE_STATUS_COUNT) as u8;
    let pair = state / AMBIGUOUS_LINE_STATUS_COUNT;
    let first = pair / 10;
    let second = pair % 10;
    let mut failed = failed;
    if second < 9 && (second + 1) % 2 == (digit + 1) % 2 {
        failed |= 0b100;
    }
    if first < 9 {
        let bands = [first / 3, second / 3, digit / 3];
        if bands[0] == bands[1] || bands[0] == bands[2] || bands[1] == bands[2] {
            failed |= 0b001;
        }
        let remainders = [first % 3, second % 3, digit % 3];
        if remainders[0] == remainders[1]
            || remainders[0] == remainders[2]
            || remainders[1] == remainders[2]
        {
            failed |= 0b010;
        }
    }
    ambiguous_line_state(second, digit, failed)
}

/// Return exact candidate support for the rule that exactly `exactly` of the
/// Entropic, Modular, and alternating-parity interpretations apply.
fn ambiguous_line_support(domains: &[u16], exactly: u8, support: &mut [u16]) {
    if domains.contains(&0) {
        return;
    }
    let length = domains.len();
    let mut forward = vec![vec![false; AMBIGUOUS_LINE_STATES]; length + 1];
    forward[0][ambiguous_line_state(9, 9, 0)] = true;
    for index in 0..length {
        for state in 0..AMBIGUOUS_LINE_STATES {
            if !forward[index][state] {
                continue;
            }
            for digit in 0..9 {
                if domains[index] & (1 << digit) != 0 {
                    forward[index + 1][ambiguous_line_advance(state, digit)] = true;
                }
            }
        }
    }

    let mut backward = vec![vec![false; AMBIGUOUS_LINE_STATES]; length + 1];
    for state in 0..AMBIGUOUS_LINE_STATES {
        let failed = state % AMBIGUOUS_LINE_STATUS_COUNT;
        backward[length][state] = 3 - (failed as u8).count_ones() as u8 == exactly;
    }
    for index in (0..length).rev() {
        for state in 0..AMBIGUOUS_LINE_STATES {
            backward[index][state] = (0..9).any(|digit| {
                domains[index] & (1 << digit) != 0
                    && backward[index + 1][ambiguous_line_advance(state, digit)]
            });
        }
    }

    for index in 0..length {
        for state in 0..AMBIGUOUS_LINE_STATES {
            if !forward[index][state] {
                continue;
            }
            for digit in 0..9 {
                let bit = 1 << digit;
                if domains[index] & bit != 0
                    && backward[index + 1][ambiguous_line_advance(state, digit)]
                {
                    support[index] |= bit;
                }
            }
        }
    }
}

fn whisper_support(domains: &[u16], closed: bool, support: &mut [u16]) {
    if domains.is_empty() || domains.contains(&0) {
        return;
    }
    for first in digits(domains[0]) {
        let mut forward = vec![[false; 10]; domains.len()];
        forward[0][usize::from(first)] = true;
        for index in 1..domains.len() {
            for digit in digits(domains[index]) {
                forward[index][usize::from(digit)] = digits(domains[index - 1]).any(|prior| {
                    forward[index - 1][usize::from(prior)] && prior.abs_diff(digit) >= 5
                });
            }
        }

        let last = domains.len() - 1;
        let mut backward = vec![[false; 10]; domains.len()];
        for digit in digits(domains[last]) {
            backward[last][usize::from(digit)] = !closed || first.abs_diff(digit) >= 5;
        }
        for index in (0..last).rev() {
            for digit in digits(domains[index]) {
                backward[index][usize::from(digit)] = digits(domains[index + 1]).any(|next| {
                    digit.abs_diff(next) >= 5 && backward[index + 1][usize::from(next)]
                });
            }
        }
        for index in 0..domains.len() {
            for digit in digits(domains[index]) {
                if forward[index][usize::from(digit)] && backward[index][usize::from(digit)] {
                    support[index] |= digit_bit(digit);
                }
            }
        }
    }
}

fn region_part_sums(domains: &[u16], positions: &[usize]) -> Vec<bool> {
    let mut sums = vec![false; positions.len() * 9 + 1];
    sums[0] = true;
    let mut maximum = 0;
    for &position in positions {
        let mut next = vec![false; sums.len()];
        for sum in 0..=maximum {
            if !sums[sum] {
                continue;
            }
            for digit in digits(domains[position]) {
                let total = sum + usize::from(digit);
                next[total] = true;
            }
        }
        maximum += 9;
        sums = next;
    }
    sums
}

fn region_sum_support(domains: &[u16], parts: &[Vec<usize>], support: &mut [u16]) {
    if parts.len() < 2 || domains.contains(&0) {
        return;
    }
    let possible: Vec<_> = parts
        .iter()
        .map(|part| region_part_sums(domains, part))
        .collect();
    let maximum = possible.iter().map(Vec::len).max().unwrap_or(0);
    let common: Vec<_> = (0..maximum)
        .filter(|&sum| {
            possible
                .iter()
                .all(|sums| sums.get(sum).copied().unwrap_or(false))
        })
        .collect();
    if common.is_empty() {
        return;
    }

    for (part_index, positions) in parts.iter().enumerate() {
        let length = positions.len();
        let max_sum = length * 9;
        let mut prefix = vec![vec![false; max_sum + 1]; length + 1];
        let mut suffix = vec![vec![false; max_sum + 1]; length + 1];
        prefix[0][0] = true;
        for offset in 0..length {
            for sum in 0..=offset * 9 {
                if prefix[offset][sum] {
                    for digit in digits(domains[positions[offset]]) {
                        prefix[offset + 1][sum + usize::from(digit)] = true;
                    }
                }
            }
        }
        suffix[length][0] = true;
        for offset in (0..length).rev() {
            for sum in 0..=(length - offset - 1) * 9 {
                if suffix[offset + 1][sum] {
                    for digit in digits(domains[positions[offset]]) {
                        suffix[offset][sum + usize::from(digit)] = true;
                    }
                }
            }
        }
        for (offset, &position) in positions.iter().enumerate() {
            for digit in digits(domains[position]) {
                let supported = common.iter().any(|&total| {
                    total >= usize::from(digit)
                        && (0..=offset * 9).any(|before| {
                            prefix[offset][before]
                                && (total - usize::from(digit))
                                    .checked_sub(before)
                                    .is_some_and(|after| {
                                        suffix[offset + 1].get(after).copied().unwrap_or(false)
                                    })
                        })
                });
                if supported {
                    support[position] |= digit_bit(digit);
                }
            }
        }
        let _ = part_index;
    }
}

fn ambiguous_line_rule_count(
    domains: &[u16],
    interpretations: &[AmbiguousLineInterpretation],
    closed: bool,
    region_parts: &[Vec<usize>],
) -> u8 {
    if domains.iter().any(|domain| !domain.is_power_of_two()) {
        return 0;
    }
    let values: Vec<_> = domains
        .iter()
        .map(|domain| domain.trailing_zeros() as u8 + 1)
        .collect();
    interpretations
        .iter()
        .filter(|interpretation| match interpretation {
            AmbiguousLineInterpretation::Renban => {
                let mut seen = 0u16;
                let mut low = u8::MAX;
                let mut high = 0;
                for &digit in &values {
                    let bit = digit_bit(digit);
                    if seen & bit != 0 {
                        return false;
                    }
                    seen |= bit;
                    low = low.min(digit);
                    high = high.max(digit);
                }
                usize::from(high - low + 1) == values.len()
            }
            AmbiguousLineInterpretation::Whispers => {
                values.windows(2).all(|pair| pair[0].abs_diff(pair[1]) >= 5)
                    && (!closed || values[0].abs_diff(*values.last().unwrap()) >= 5)
            }
            AmbiguousLineInterpretation::RegionSum => {
                if region_parts.len() < 2 {
                    return false;
                }
                let mut totals = region_parts.iter().map(|part| {
                    part.iter()
                        .map(|&position| usize::from(values[position]))
                        .sum::<usize>()
                });
                totals
                    .next()
                    .is_some_and(|first| totals.all(|total| total == first))
            }
            _ => false,
        })
        .count() as u8
}

fn ambiguous_line_variant_support(
    domains: &[u16],
    exactly: u8,
    interpretations: &[AmbiguousLineInterpretation],
    closed: bool,
    region_parts: &[Vec<usize>],
    support: &mut [u16],
) {
    if domains.contains(&0) {
        return;
    }
    if domains.iter().all(|domain| domain.is_power_of_two()) {
        if ambiguous_line_rule_count(domains, interpretations, closed, region_parts) == exactly {
            support.copy_from_slice(domains);
        }
        return;
    }

    let mut one_rule_support = vec![0; domains.len()];
    for interpretation in interpretations {
        one_rule_support.fill(0);
        match interpretation {
            AmbiguousLineInterpretation::Renban => {
                renban_support::<9, 512>(domains, &mut one_rule_support);
            }
            AmbiguousLineInterpretation::Whispers => {
                whisper_support(domains, closed, &mut one_rule_support);
            }
            AmbiguousLineInterpretation::RegionSum => {
                region_sum_support(domains, region_parts, &mut one_rule_support);
            }
            _ => {}
        }
        for (supported, &rule_support) in support.iter_mut().zip(&one_rule_support) {
            *supported |= rule_support;
        }
    }
}

#[cfg(test)]
mod ambiguous_line_tests {
    use super::*;

    const COMPLETE_GRID: [u8; CELLS] = [
        5, 3, 4, 6, 7, 8, 9, 1, 2, 6, 7, 2, 1, 9, 5, 3, 4, 8, 1, 9, 8, 3, 4, 2, 5, 6, 7, 8, 5, 9,
        7, 6, 1, 4, 2, 3, 4, 2, 6, 8, 5, 3, 7, 9, 1, 7, 1, 3, 9, 2, 4, 8, 5, 6, 9, 6, 1, 5, 3, 7,
        2, 8, 4, 2, 8, 7, 4, 1, 9, 6, 3, 5, 3, 4, 5, 2, 8, 6, 1, 7, 9,
    ];

    fn ambiguous_line(cells: &[usize]) -> AmbiguousLine {
        AmbiguousLine {
            cells: cells.to_vec(),
            interpretations: [
                AmbiguousLineInterpretation::Entropic,
                AmbiguousLineInterpretation::Modular,
                AmbiguousLineInterpretation::ParityLine,
            ]
            .into(),
            exactly: 2,
            closed: None,
        }
    }

    #[test]
    fn source_rule_pair_support_and_conflict_are_exact() {
        let mut support = [0; 3];
        ambiguous_line_support(&[1, 1 << 3, 1 << 6], 2, &mut support);
        assert_eq!(support, [1, 1 << 3, 1 << 6]);

        support = [0; 3];
        ambiguous_line_support(&[1 << 1, 1 << 3, 1 << 6], 2, &mut support);
        assert_eq!(support, [0; 3]);
    }

    #[test]
    fn reconstructed_ambiguous_lines_require_exactly_one_interpretation() {
        let interpretations = [
            AmbiguousLineInterpretation::Renban,
            AmbiguousLineInterpretation::Whispers,
            AmbiguousLineInterpretation::RegionSum,
        ];
        let digit_domains = |values: &[u8]| {
            values
                .iter()
                .map(|digit| digit_bit(*digit))
                .collect::<Vec<_>>()
        };

        let renban = digit_domains(&[1, 2, 3, 4]);
        let singleton_parts = vec![vec![0], vec![1], vec![2], vec![3]];
        assert_eq!(
            ambiguous_line_rule_count(&renban, &interpretations, false, &singleton_parts),
            1
        );

        let whispers = digit_domains(&[1, 7, 2, 8]);
        assert_eq!(
            ambiguous_line_rule_count(&whispers, &interpretations, false, &singleton_parts),
            1
        );
        assert_eq!(
            ambiguous_line_rule_count(&whispers, &interpretations, true, &singleton_parts),
            1
        );

        let region_sum = digit_domains(&[1, 8, 4, 5]);
        let two_equal_parts = vec![vec![0, 1], vec![2, 3]];
        assert_eq!(
            ambiguous_line_rule_count(&region_sum, &interpretations, false, &two_equal_parts),
            1
        );

        let multiple = digit_domains(&[1, 4, 2, 3]);
        assert_eq!(
            ambiguous_line_rule_count(&multiple, &interpretations, false, &two_equal_parts),
            2
        );
        let mut support = [0; 4];
        ambiguous_line_variant_support(
            &multiple,
            1,
            &interpretations,
            false,
            &two_equal_parts,
            &mut support,
        );
        assert_eq!(support, [0; 4]);
    }

    #[test]
    fn mixed_line_and_cage_rules_accept_a_complete_grid() {
        let mut puzzle = super::super::VariantPuzzle::classic([0; CELLS]);
        puzzle.rules = vec![
            PuzzleRule::AmbiguousLines {
                lines: vec![ambiguous_line(&[3, 4, 5])],
            },
            PuzzleRule::Entropic {
                cells: vec![12, 4, 14],
            },
            PuzzleRule::KillerCages {
                cages: vec![super::super::KillerCage {
                    cells: vec![0, 1],
                    sum: 8,
                    ignored_cells: None,
                }],
                cover_grid: false,
                allow_repeats: false,
            },
        ];
        let compiled = puzzle.compile().unwrap();
        assert!(compiled.candidates(&COMPLETE_GRID, &[0; CELLS]).is_ok());

        let mut contradictory = super::super::VariantPuzzle::classic([0; CELLS]);
        contradictory.rules.push(PuzzleRule::AmbiguousLines {
            lines: vec![ambiguous_line(&[0, 1, 2])],
        });
        let compiled = contradictory.compile().unwrap();
        let mut entries = [0; CELLS];
        entries[..3].copy_from_slice(&[2, 4, 7]);
        assert!(compiled.candidates(&entries, &[0; CELLS]).is_err());
    }
}

/// Bit-sliced set of satisfying digit permutations for one transformed clue.
#[derive(Debug, Default)]
pub(super) struct TerrainSandwichRows {
    row_count: usize,
    words_per_set: usize,
    /// One bit set for each cell and each of the nine underlying digits.
    by_cell_digit: Vec<u64>,
    full_support: [u16; 9],
}

pub(super) type TerrainSandwichCache =
    HashMap<(i16, [TerrainValueTransform; 9]), Arc<TerrainSandwichRows>>;

impl TerrainSandwichRows {
    fn digit_set(&self, cell: usize, digit: u8) -> &[u64] {
        let start = (cell * 9 + usize::from(digit - 1)) * self.words_per_set;
        &self.by_cell_digit[start..start + self.words_per_set]
    }
}

#[derive(Clone, Copy, Debug)]
enum OutsideClue {
    Sandwich(u8),
    BorderSum(u8),
    XSum(u8),
    Skyscrapers(u8),
}

impl LineConstraint {
    pub(super) fn compile_elevator_rule(
        rule_index: usize,
        markers: &[usize],
        direction: ClueDirection,
    ) -> Result<Vec<Self>, VariantDefinitionError> {
        let invalid = VariantDefinitionError::InvalidRule(rule_index);
        if markers.is_empty() || markers.len() > 9 || cell_mask(markers).is_none() {
            return Err(invalid);
        }
        let vertical = matches!(direction, ClueDirection::North | ClueDirection::South);
        if !vertical && !matches!(direction, ClueDirection::East | ClueDirection::West) {
            return Err(invalid);
        }
        let line_keys = markers.iter().map(|cell| if vertical { cell % 9 } else { cell / 9 });
        if line_keys.collect::<std::collections::HashSet<_>>().len() != markers.len() {
            return Err(invalid);
        }
        let mut lines = Vec::with_capacity(markers.len() + 1);
        for &marker in markers {
            let row = marker / 9;
            let column = marker % 9;
            let cells = match direction {
                ClueDirection::North => (0..9).map(|index| index * 9 + column).collect::<Vec<_>>(),
                ClueDirection::South => (0..9).rev().map(|index| index * 9 + column).collect::<Vec<_>>(),
                ClueDirection::East => (0..9).rev().map(|index| row * 9 + index).collect::<Vec<_>>(),
                ClueDirection::West => (0..9).map(|index| row * 9 + index).collect::<Vec<_>>(),
                _ => return Err(invalid),
            };
            let marker_index = cells.iter().position(|cell| *cell == marker).ok_or(invalid)?;
            lines.push(Self {
                cells,
                kind: LineKind::Elevator { marker_index },
                technique: VariantTechnique::Skyscrapers,
                rule_index,
            });
        }
        if markers.len() > 1 {
            lines.push(Self {
                cells: markers.to_vec(),
                kind: LineKind::DistinctCells,
                technique: VariantTechnique::DistinctCells,
                rule_index,
            });
        }
        Ok(lines)
    }

    /// Candidate exclusions a player can read directly from the edge, without
    /// enumerating the possible rows for an outside clue.
    pub(super) fn simple_outside_conflict(
        &self,
        cell: usize,
        digit: u8,
        board: &crate::Board,
    ) -> bool {
        let LineKind::Outside(clue) = self.kind else {
            return false;
        };
        let Some(index) = self.cells.iter().position(|&c| c == cell) else {
            return false;
        };
        match clue {
            OutsideClue::XSum(total) if index == 0 => {
                // A leading 1 sums only itself. The least two-cell total is 3,
                // and only all nine cells can reach 45.
                (digit == 1) != (total == 1)
                    || total == 3 && digit != 2
                    || (digit == 9) != (total == 45)
            }
            OutsideClue::Skyscrapers(visible) => {
                visible == 9 && digit != index as u8 + 1
                    || index == 0 && (digit > 10 - visible || visible == 1 && digit != 9)
            }
            OutsideClue::Sandwich(total) => {
                let end = index == 0 || index == 8;
                let crust = digit == 1 || digit == 9;
                if total == 35 {
                    return crust != end;
                }
                if end && (2..=4).contains(&total) && digit == total {
                    return true;
                }
                if crust
                    && let Some(other) = self.cells.iter().position(|&c| board[c] == 10 - digit)
                {
                    return (index.abs_diff(other) == 1) != (total == 0);
                }
                false
            }
            _ => false,
        }
    }

    pub(super) fn region_sum_parts(&self) -> Option<&[Range<usize>]> {
        match &self.kind {
            LineKind::EqualSums { parts, .. } if self.technique == VariantTechnique::RegionSum => {
                Some(parts)
            }
            _ => None,
        }
    }

    pub fn little_killer_sum(&self) -> Option<u16> {
        match self.kind {
            LineKind::Sum(total) => Some(total),
            _ => None,
        }
    }

    pub(super) fn group_line(&self) -> Option<&groups::GroupLine> {
        match &self.kind {
            LineKind::ThreeGroups(line) => Some(line),
            _ => None,
        }
    }

    pub fn compile(
        puzzle: &mut CompiledVariant,
        index: usize,
        rule: &PuzzleRule,
        enforce_regions: bool,
        terrain_sandwich_cache: &mut TerrainSandwichCache,
    ) -> Result<Self, VariantDefinitionError> {
        let invalid = VariantDefinitionError::InvalidRule(index);
        let (cells, kind, technique) = match rule {
            PuzzleRule::Arrow { circle, cells } => {
                if !(1..=9).contains(&cells.len()) {
                    return Err(invalid);
                }
                let cells: Vec<_> = std::iter::once(*circle)
                    .chain(cells.iter().copied())
                    .collect();
                let ranges = vec![0..1, 1..cells.len()];
                (
                    cells,
                    LineKind::EqualSums {
                        parts: ranges,
                        distinct_parts: false,
                    },
                    VariantTechnique::Arrow,
                )
            }
            PuzzleRule::DoubleArrow { ends, cells } => {
                if !(1..=18).contains(&cells.len()) {
                    return Err(invalid);
                }
                let cells: Vec<_> = ends.iter().copied().chain(cells.iter().copied()).collect();
                let ranges = vec![0..2, 2..cells.len()];
                (
                    cells,
                    LineKind::EqualSums {
                        parts: ranges,
                        distinct_parts: false,
                    },
                    VariantTechnique::Arrow,
                )
            }
            PuzzleRule::AverageArrow { circle, cells } => {
                if !(1..=9).contains(&cells.len()) {
                    return Err(invalid);
                }
                let cells: Vec<_> = std::iter::once(*circle)
                    .chain(cells.iter().copied())
                    .collect();
                (
                    cells,
                    LineKind::AverageArrow,
                    VariantTechnique::AverageArrow,
                )
            }
            PuzzleRule::ProductArrow { circle, cells } => {
                if !(1..=9).contains(&cells.len()) {
                    return Err(invalid);
                }
                let cells: Vec<_> = std::iter::once(*circle)
                    .chain(cells.iter().copied())
                    .collect();
                (
                    cells,
                    LineKind::ProductArrow,
                    VariantTechnique::ProductArrow,
                )
            }
            PuzzleRule::PillArrow {
                pill,
                cells,
                from_tens,
                from_hundreds,
            } => {
                let valid_pill = match pill.as_slice() {
                    [tens, ones] => {
                        (tens / 9).abs_diff(ones / 9) <= 1 && (tens % 9).abs_diff(ones % 9) <= 1
                    }
                    [hundreds, tens, ones] => {
                        (hundreds / 9 == tens / 9
                            && tens / 9 == ones / 9
                            && (hundreds % 9).abs_diff(tens % 9) == 1
                            && (tens % 9).abs_diff(ones % 9) == 1)
                            || (hundreds % 9 == tens % 9
                                && tens % 9 == ones % 9
                                && (hundreds / 9).abs_diff(tens / 9) == 1
                                && (tens / 9).abs_diff(ones / 9) == 1)
                    }
                    _ => false,
                };
                if !valid_pill
                    || cells.is_empty()
                    || *from_hundreds && (pill.len() != 3 || *from_tens)
                {
                    return Err(invalid);
                }
                let cells = pill.iter().chain(cells).copied().collect();
                (
                    cells,
                    LineKind::PillArrow {
                        pill_len: pill.len(),
                    },
                    VariantTechnique::PillArrow,
                )
            }
            PuzzleRule::NumberedRoom { cells, digit } => {
                if !(1..=9).contains(digit) || !ordered_numbered_room(cells) {
                    return Err(invalid);
                }
                (
                    cells.clone(),
                    LineKind::NumberedRoom { digit: *digit },
                    VariantTechnique::NumberedRoom,
                )
            }
            PuzzleRule::NumberedRoomPillArrow { pill, shaft } => {
                if !(2..=3).contains(&pill.len())
                    || shaft.is_empty()
                    || shaft.len() > 120
                    || !pill
                        .iter()
                        .chain(shaft)
                        .any(|source| matches!(source, PillDigitSource::NumberedRoom { .. }))
                {
                    return Err(invalid);
                }
                let mut cells = Vec::new();
                let mut direct_cells = Vec::new();
                let mut compile_sources = |sources: &[PillDigitSource]| {
                    sources
                        .iter()
                        .map(|source| match source {
                            PillDigitSource::Cell { cell } => {
                                if *cell >= CELLS || direct_cells.contains(cell) {
                                    return Err(invalid);
                                }
                                direct_cells.push(*cell);
                                let local = cells
                                    .iter()
                                    .position(|existing| existing == cell)
                                    .unwrap_or_else(|| {
                                        cells.push(*cell);
                                        cells.len() - 1
                                    });
                                Ok(PillDigitIndices::Cell(local))
                            }
                            PillDigitSource::NumberedRoom { cells: room } => {
                                if !ordered_numbered_room(room) {
                                    return Err(invalid);
                                }
                                let local = room
                                    .iter()
                                    .map(|cell| {
                                        cells
                                            .iter()
                                            .position(|existing| existing == cell)
                                            .unwrap_or_else(|| {
                                                cells.push(*cell);
                                                cells.len() - 1
                                            })
                                    })
                                    .collect::<Vec<_>>();
                                let local: [usize; 9] = local.try_into().map_err(|_| invalid)?;
                                Ok(PillDigitIndices::NumberedRoom(local))
                            }
                        })
                        .collect::<Result<Vec<_>, _>>()
                };
                let pill = compile_sources(pill)?;
                let shaft = compile_sources(shaft)?;
                drop(compile_sources);
                (
                    cells,
                    LineKind::NumberedRoomPillArrow { pill, shaft },
                    VariantTechnique::NumberedRoomPillArrow,
                )
            }
            PuzzleRule::Renban {
                cells,
                segments,
                ignored_cells,
            } => {
                if cell_mask(cells).is_none() || !super::drawing_paths_cover(cells, segments) {
                    return Err(invalid);
                }
                let ignored_mask = match ignored_cells.as_deref() {
                    Some(ignored) => {
                        let mask = cell_mask(ignored).ok_or(invalid)?;
                        if mask.count_ones() as usize != ignored.len()
                            || ignored.iter().any(|cell| !cells.contains(cell))
                        {
                            return Err(invalid);
                        }
                        mask
                    }
                    None => 0,
                };
                let visible: Vec<_> = cells
                    .iter()
                    .copied()
                    .filter(|cell| ignored_mask & (1u128 << *cell) == 0)
                    .collect();
                if !(1..=9).contains(&visible.len()) {
                    return Err(invalid);
                }
                puzzle.add_peers(cell_mask(&visible).ok_or(invalid)?);
                (visible, LineKind::Renban, VariantTechnique::Renban)
            }
            PuzzleRule::ConsecutiveRun { cells, color, .. }
            | PuzzleRule::DistinctCells { cells, color } => {
                let run = matches!(rule, PuzzleRule::ConsecutiveRun { .. });
                let maximum = if run { 9 } else { 8 };
                if !(2..=maximum).contains(&cells.len())
                    || color.as_deref().is_some_and(|color| {
                        !matches!(color.len(), 4 | 5 | 7 | 9)
                            || !color.starts_with('#')
                            || !color.as_bytes()[1..].iter().all(u8::is_ascii_hexdigit)
                    })
                {
                    return Err(invalid);
                }
                puzzle.add_peers(cell_mask(cells).ok_or(invalid)?);
                let (kind, technique) = match rule {
                    PuzzleRule::ConsecutiveRun { from_bulb, .. } => (
                        LineKind::ConsecutiveRun {
                            from_bulb: *from_bulb,
                        },
                        VariantTechnique::ConsecutiveRun,
                    ),
                    _ => (LineKind::DistinctCells, VariantTechnique::DistinctCells),
                };
                (cells.clone(), kind, technique)
            }
            PuzzleRule::BulblessThermometer { cells } => {
                if !(2..=9).contains(&cells.len()) {
                    return Err(invalid);
                }
                puzzle.add_peers(cell_mask(cells).ok_or(invalid)?);
                (
                    cells.clone(),
                    LineKind::BulblessThermometer,
                    VariantTechnique::BulblessThermometer,
                )
            }
            PuzzleRule::InsideGrid { rows } => {
                let grid = inside_grid::InsideGrid::compile(puzzle, rows).ok_or(invalid)?;
                (
                    rows.iter().flatten().copied().collect(),
                    LineKind::InsideGrid(grid),
                    VariantTechnique::InsideGrid,
                )
            }
            PuzzleRule::Entropic { cells } | PuzzleRule::Modular { cells } => {
                let (partition, technique) = if matches!(rule, PuzzleRule::Entropic { .. }) {
                    (groups::DigitGroups::Entropic, VariantTechnique::Entropic)
                } else {
                    (groups::DigitGroups::Modular, VariantTechnique::Modular)
                };
                let (cells, line) = groups::GroupLine::compile(cells, partition).ok_or(invalid)?;
                // Different phases cannot contain the same digit. Equal phases
                // share only a digit group and remain free to repeat digits.
                for (i, &a) in cells.iter().enumerate() {
                    for (j, &b) in cells.iter().enumerate() {
                        if line.different_phases(i, j) {
                            puzzle.peers[a] |= 1 << b;
                        }
                    }
                }
                (cells, LineKind::ThreeGroups(line), technique)
            }
            PuzzleRule::Copycat { lines } => {
                let valid_path = |cells: &[usize]| {
                    (2..=CELLS).contains(&cells.len())
                        && cell_mask(cells)
                            .is_some_and(|mask| mask.count_ones() as usize == cells.len())
                        && cells.windows(2).all(|pair| {
                            (pair[0] / 9)
                                .abs_diff(pair[1] / 9)
                                .max((pair[0] % 9).abs_diff(pair[1] % 9))
                                == 1
                        })
                };
                if !valid_path(&lines[0])
                    || !valid_path(&lines[1])
                    || lines[0].len() != lines[1].len()
                {
                    return Err(invalid);
                }
                let left: Vec<_> = lines[0]
                    .iter()
                    .copied()
                    .filter(|cell| !lines[1].contains(cell))
                    .collect();
                let right: Vec<_> = lines[1]
                    .iter()
                    .copied()
                    .filter(|cell| !lines[0].contains(cell))
                    .collect();
                if left.is_empty() || left.len() != right.len() {
                    return Err(invalid);
                }
                let left_len = left.len();
                let cells = left.into_iter().chain(right).collect();
                (
                    cells,
                    LineKind::Copycat { left_len },
                    VariantTechnique::Copycat,
                )
            }
            PuzzleRule::DigitOrder { cells, digits } => {
                let row = cells.first().map(|cell| cell / 9).ok_or(invalid)?;
                let column = cells.first().map(|cell| cell % 9).ok_or(invalid)?;
                let is_row = cells.iter().all(|cell| cell / 9 == row)
                    && (cells
                        .iter()
                        .enumerate()
                        .all(|(index, cell)| *cell == row * 9 + index)
                        || cells
                            .iter()
                            .enumerate()
                            .all(|(index, cell)| *cell == row * 9 + 8 - index));
                let is_column = cells.iter().all(|cell| cell % 9 == column)
                    && (cells
                        .iter()
                        .enumerate()
                        .all(|(index, cell)| *cell == index * 9 + column)
                        || cells
                            .iter()
                            .enumerate()
                            .all(|(index, cell)| *cell == (8 - index) * 9 + column));
                if cells.len() != 9
                    || (!is_row && !is_column)
                    || digits.len() != 3
                    || !matches!(digits.as_slice(), [1, 2, 3] | [4, 5, 6] | [7, 8, 9])
                {
                    return Err(invalid);
                }
                (
                    cells.clone(),
                    LineKind::DigitOrder {
                        digits: digits.clone(),
                    },
                    VariantTechnique::DigitOrder,
                )
            }
            PuzzleRule::ForbiddenEntropicConnection { cells } => {
                let connected = cells.windows(2).all(|pair| {
                    (pair[0] / 9).abs_diff(pair[1] / 9) + (pair[0] % 9).abs_diff(pair[1] % 9) == 1
                });
                if !connected {
                    return Err(invalid);
                }
                (
                    cells.to_vec(),
                    LineKind::ForbiddenEntropicConnection,
                    VariantTechnique::Entropic,
                )
            }
            PuzzleRule::Between { cells } => {
                if cells.len() < 3 {
                    return Err(invalid);
                }
                (cells.clone(), LineKind::Between, VariantTechnique::Between)
            }
            PuzzleRule::Lockout { cells } => {
                if cells.len() < 2 {
                    return Err(invalid);
                }
                (cells.clone(), LineKind::Lockout, VariantTechnique::Lockout)
            }
            PuzzleRule::RegionSum {
                cells,
                group_by_region,
                segments,
            } => {
                if !super::drawing_paths_cover(cells, segments) {
                    return Err(invalid);
                }
                cell_mask(cells).ok_or(invalid)?;
                if cells
                    .iter()
                    .any(|&cell| puzzle.primary_region(cell).is_none())
                {
                    return Err(invalid);
                }
                let mut cells = cells.clone();
                let segments = region_sum_ranges(
                    &mut cells,
                    |cell| puzzle.primary_region(cell).unwrap(),
                    *group_by_region,
                );
                // A line within one region still has a visible path. Its sole
                // group already satisfies equality of the group totals.
                let distinct_parts = enforce_regions
                    && segments.len() > 1
                    && segments.iter().any(|part| part.len() > 1);
                (
                    cells,
                    LineKind::EqualSums {
                        parts: segments,
                        distinct_parts,
                    },
                    VariantTechnique::RegionSum,
                )
            }
            PuzzleRule::LittleKiller {
                cells,
                direction,
                sum,
            } => {
                if !valid_ray(cells, *direction, true)
                    || !(cells.len() as u16..=9 * cells.len() as u16).contains(sum)
                {
                    return Err(invalid);
                }
                (
                    cells.clone(),
                    LineKind::Sum(*sum),
                    VariantTechnique::LittleKiller,
                )
            }
            PuzzleRule::Sandwich {
                cells,
                direction,
                sum,
            } => {
                if *sum > 35 || !valid_ray(cells, *direction, false) {
                    return Err(invalid);
                }
                (
                    cells.clone(),
                    LineKind::Outside(OutsideClue::Sandwich(*sum as u8)),
                    VariantTechnique::Sandwich,
                )
            }
            PuzzleRule::BorderSum {
                cells,
                direction,
                sum,
            } => {
                if !(6..=24).contains(sum) || !valid_ray(cells, *direction, false) {
                    return Err(invalid);
                }
                (
                    cells.clone(),
                    LineKind::Outside(OutsideClue::BorderSum(*sum as u8)),
                    VariantTechnique::BorderSum,
                )
            }
            PuzzleRule::TerrainSandwich {
                cells,
                direction,
                maximum,
                transforms,
            } => {
                let Ok(transforms) = <[TerrainValueTransform; 9]>::try_from(transforms.as_slice())
                else {
                    return Err(invalid);
                };
                if !valid_ray(cells, *direction, false)
                    || !(-14..=126).contains(maximum)
                    || transforms.iter().any(|transform| {
                        !((transform.multiplier == 1 && matches!(transform.offset, -3 | 0 | 3))
                            || (transform.multiplier == 2 && transform.offset == 0))
                    })
                {
                    return Err(invalid);
                }
                let satisfying_rows = terrain_sandwich_cache
                    .entry((*maximum, transforms))
                    .or_insert_with(|| Arc::new(terrain_sandwich_rows(*maximum, &transforms)))
                    .clone();
                (
                    cells.clone(),
                    LineKind::TerrainSandwich { satisfying_rows },
                    VariantTechnique::Sandwich,
                )
            }
            PuzzleRule::XSum {
                cells,
                direction,
                sum,
            } => {
                if !(1..=45).contains(sum) || !valid_ray(cells, *direction, false) {
                    return Err(invalid);
                }
                (
                    cells.clone(),
                    LineKind::Outside(OutsideClue::XSum(*sum as u8)),
                    VariantTechnique::XSum,
                )
            }
            PuzzleRule::Skyscrapers {
                cells,
                direction,
                count,
            } => {
                if !(1..=9).contains(count) || !valid_ray(cells, *direction, false) {
                    return Err(invalid);
                }
                (
                    cells.clone(),
                    LineKind::Outside(OutsideClue::Skyscrapers(*count)),
                    VariantTechnique::Skyscrapers,
                )
            }
            _ => unreachable!("other constraints compile separately"),
        };
        cell_mask(&cells).ok_or(invalid)?;
        Ok(Self {
            cells,
            kind,
            technique,
            rule_index: index,
        })
    }

    pub(super) fn compile_alternative_cage(
        puzzle: &mut CompiledVariant,
        rule_index: usize,
        cage_index: usize,
        cage: &AlternativeCage,
        occupied: &mut u128,
    ) -> Result<Self, VariantDefinitionError> {
        let invalid = VariantDefinitionError::InvalidRule(rule_index);
        if !(1..=9).contains(&cage.cells.len()) || cage.sums[0] == cage.sums[1] {
            return Err(invalid);
        }
        let mask = cell_mask(&cage.cells).ok_or(invalid)?;
        if mask.count_ones() as usize != cage.cells.len() || *occupied & mask != 0 {
            return Err(VariantDefinitionError::InvalidCage(cage_index));
        }
        let mut combinations: Vec<_> = cage
            .sums
            .iter()
            .flat_map(|&sum| digit_sets(cage.cells.len(), sum))
            .collect();
        combinations.sort_unstable();
        combinations.dedup();
        if combinations.is_empty() {
            return Err(VariantDefinitionError::InvalidCageSum(cage_index));
        }
        puzzle.add_peers(mask);
        *occupied |= mask;
        Ok(Self {
            cells: cage.cells.clone(),
            kind: LineKind::AlternativeCage { combinations },
            technique: VariantTechnique::AlternativeCage,
            rule_index,
        })
    }

    pub(super) fn compile_ambiguous(
        puzzle: &CompiledVariant,
        index: usize,
        line: &AmbiguousLine,
    ) -> Result<Self, VariantDefinitionError> {
        let invalid = VariantDefinitionError::InvalidRule(index);
        let legacy = [
            AmbiguousLineInterpretation::Entropic,
            AmbiguousLineInterpretation::Modular,
            AmbiguousLineInterpretation::ParityLine,
        ];
        let reconstructed = [
            AmbiguousLineInterpretation::Renban,
            AmbiguousLineInterpretation::Whispers,
            AmbiguousLineInterpretation::RegionSum,
        ];
        let mut interpretations = line.interpretations.clone();
        interpretations.sort_unstable();
        let is_legacy =
            line.exactly == 2 && line.closed != Some(true) && interpretations.as_slice() == legacy;
        let is_reconstructed = line.exactly == 1 && interpretations.as_slice() == reconstructed;
        if !(3..=CELLS).contains(&line.cells.len())
            || cell_mask(&line.cells).is_none()
            || (!is_legacy && !is_reconstructed)
        {
            return Err(invalid);
        }
        let closed = line.closed.unwrap_or(false);
        let mut region_parts: Vec<Vec<usize>> = Vec::new();
        if is_reconstructed {
            let regions: Vec<_> = line
                .cells
                .iter()
                .map(|&cell| puzzle.primary_region(cell).ok_or(invalid))
                .collect::<Result<_, _>>()?;
            for (position, region) in regions.iter().copied().enumerate() {
                if region_parts.is_empty()
                    || regions[*region_parts.last().unwrap().last().unwrap()] != region
                {
                    region_parts.push(vec![position]);
                } else {
                    region_parts.last_mut().unwrap().push(position);
                }
            }
            if closed && region_parts.len() > 1 && regions[0] == *regions.last().unwrap() {
                let last = region_parts.pop().unwrap();
                region_parts[0].extend(last);
            }
        }
        Ok(Self {
            cells: line.cells.clone(),
            kind: LineKind::AmbiguousLine {
                exactly: line.exactly,
                interpretations,
                closed,
                region_parts,
            },
            technique: VariantTechnique::AmbiguousLine,
            rule_index: index,
        })
    }

    pub(super) fn group_phases(&self) -> Option<(&[usize], [u16; 3])> {
        let LineKind::ThreeGroups(line) = &self.kind else {
            return None;
        };
        let (phases, partition) = line.phases()?;
        Some((phases, partition.masks()))
    }

    pub fn visit_group_house_removals(
        &self,
        puzzle: &CompiledVariant,
        domains: &[u16],
        basic_support: &[u16],
        mut visit: impl FnMut(VariantHouseKind, [usize; 2], [u16; 2], [u16; 2]),
    ) {
        let LineKind::ThreeGroups(line) = &self.kind else {
            return;
        };
        if basic_support.contains(&0) {
            return;
        }
        for (i, &a) in self.cells.iter().enumerate() {
            for (j, &b) in self.cells.iter().enumerate().skip(i + 1) {
                if puzzle.peers[a] & (1u128 << b) == 0 {
                    continue;
                }
                let pair_domains = [domains[i], domains[j]];
                let [left, right] = line.house_pair_removals(i, j, pair_domains);
                let removals = [left & basic_support[i], right & basic_support[j]];
                if removals == [0, 0] || left == pair_domains[0] || right == pair_domains[1] {
                    continue;
                }
                if let Some(house) = puzzle.shared_enforced_house(a, &[b]) {
                    visit(house, [a, b], pair_domains, removals);
                }
            }
        }
    }

    pub fn visit_group_house_triplets(
        &self,
        puzzle: &CompiledVariant,
        domains: &[u16; CELLS],
        basic_support: &[u16],
        narrow: u128,
        mut visit: impl FnMut(VariantHouseKind, [usize; 4], [u16; 4], u16),
    ) {
        let LineKind::ThreeGroups(line) = &self.kind else {
            return;
        };
        if self.cells.len() < 3 || basic_support.contains(&0) {
            return;
        }
        let scope = self
            .cells
            .iter()
            .fold(0, |mask, &cell| mask | (1u128 << cell));
        let outside = narrow & !scope;
        if outside == 0 {
            return;
        }
        for &house in &puzzle.search_houses {
            let shared = puzzle.house_masks[house] & scope;
            let third = puzzle.house_masks[house] & outside;
            if shared.count_ones() < 2 || third == 0 {
                continue;
            }
            for (i, &a) in self.cells.iter().enumerate() {
                if shared & (1u128 << a) == 0 {
                    continue;
                }
                for (j, &b) in self.cells.iter().enumerate().skip(i + 1) {
                    if shared & (1u128 << b) == 0 || !line.different_phases(i, j) {
                        continue;
                    }
                    for other in super::cells_in(third) {
                        if domains[other] & !(domains[a] | domains[b]) != 0 {
                            continue;
                        }
                        let blocked = line.house_triplet_removals(
                            i,
                            j,
                            [domains[a], domains[b], domains[other]],
                        );
                        if blocked == 0 {
                            continue;
                        }
                        for (target, &cell) in self.cells.iter().enumerate() {
                            let removals = basic_support[target] & blocked;
                            if removals != 0
                                && removals != basic_support[target]
                                && line.different_phases(target, i)
                                && line.different_phases(target, j)
                            {
                                visit(
                                    puzzle.houses[house].kind,
                                    [cell, a, b, other],
                                    [domains[cell], domains[a], domains[b], domains[other]],
                                    removals,
                                );
                            }
                        }
                    }
                }
            }
        }
    }

    pub(super) fn supports_distinct_sums(&self) -> bool {
        matches!(
            self.kind,
            LineKind::EqualSums {
                distinct_parts: true,
                ..
            }
        )
    }

    pub(super) fn support_exact(&self, domains: &[u16], support: &mut [u16]) {
        if let LineKind::EqualSums {
            parts,
            distinct_parts: true,
        } = &self.kind
        {
            if !domains.contains(&0) {
                region_sums::distinct_support(parts, domains, support);
            }
        } else {
            self.support(domains, support);
        }
    }

    // Domains and support are in the same order as cells.
    pub fn support(&self, domains: &[u16], support: &mut [u16]) {
        debug_assert_eq!(domains.len(), self.cells.len());
        debug_assert_eq!(support.len(), domains.len());
        if domains.contains(&0) {
            return;
        }
        match &self.kind {
            LineKind::EqualSums {
                parts: segments, ..
            } => {
                let totals = segments.iter().fold(u128::MAX, |totals, range| {
                    totals & reachable(&domains[range.clone()])
                });
                if totals != 0 {
                    for range in segments {
                        sum_support(&domains[range.clone()], totals, &mut support[range.clone()]);
                    }
                }
            }
            LineKind::Copycat { left_len } => {
                copycat_support(&domains[..*left_len], &domains[*left_len..], support)
            }
            LineKind::AverageArrow => average_arrow_support(domains, support),
            LineKind::ProductArrow => product_arrow_support(domains, support),
            LineKind::PillArrow { pill_len } => pill_arrow_support(domains, support, *pill_len),
            LineKind::NumberedRoom { digit } => numbered_room_support(domains, support, *digit),
            LineKind::NumberedRoomPillArrow { pill, shaft } => {
                numbered_room_pill_arrow_support(domains, support, pill, shaft)
            }
            LineKind::Elevator { marker_index } => {
                for target in 1..=9 {
                    let bit = digit_bit(target);
                    if domains[*marker_index] & bit == 0 {
                        continue;
                    }
                    let mut constrained = domains.to_vec();
                    constrained[*marker_index] = bit;
                    OutsideClue::Skyscrapers(target).record_support(
                        DIGITS,
                        [0, 0],
                        &constrained,
                        support,
                        &mut HashMap::new(),
                    );
                }
            }
            LineKind::Sum(total) => sum_support(domains, 1 << total, support),
            LineKind::Renban => renban_support::<9, 512>(domains, support),
            LineKind::ConsecutiveRun { from_bulb } => {
                consecutive_run_support(domains, support, *from_bulb)
            }
            LineKind::BulblessThermometer => bulbless_thermometer_support(domains, support),
            LineKind::InsideGrid(grid) => grid.support(domains, support),
            LineKind::DistinctCells => {
                let union = domains.iter().fold(0, |union, mask| union | mask);
                let mut set = union;
                while set != 0 {
                    if set.count_ones() as usize == domains.len() {
                        digit_set_support(set, domains, support);
                        if support == domains {
                            break;
                        }
                    }
                    set = (set - 1) & union;
                }
            }
            LineKind::ThreeGroups(line) => line.support(domains, support),
            LineKind::AmbiguousLine {
                exactly,
                interpretations,
                closed,
                region_parts,
            } => {
                if interpretations[0] == AmbiguousLineInterpretation::Entropic {
                    ambiguous_line_support(domains, *exactly, support)
                } else {
                    ambiguous_line_variant_support(
                        domains,
                        *exactly,
                        interpretations,
                        *closed,
                        region_parts,
                        support,
                    )
                }
            }
            LineKind::DigitOrder { digits } => digit_order_support(digits, domains, support),
            LineKind::ForbiddenEntropicConnection => {
                forbidden_entropic_connection_support(domains, support)
            }
            LineKind::Between => endpoint_support(domains, support, false),
            LineKind::Lockout => endpoint_support(domains, support, true),
            LineKind::Outside(clue) => {
                if domains.iter().all(|mask| mask.is_power_of_two()) {
                    if clue.permits_fixed_row(domains) {
                        for (supported, &domain) in support.iter_mut().zip(domains) {
                            *supported |= domain;
                        }
                    }
                } else {
                    clue.record_support(DIGITS, [0, 0], domains, support, &mut HashMap::new());
                }
            }
            LineKind::AlternativeCage { combinations } => {
                support.copy_from_slice(
                    &distinct_support(domains, combinations.iter().copied())[..domains.len()],
                );
            }
            LineKind::TerrainSandwich { satisfying_rows } => {
                terrain_sandwich_support(satisfying_rows, domains, support)
            }
        }
    }
}

fn copycat_support(left: &[u16], right: &[u16], support: &mut [u16]) {
    let size = left.len();
    debug_assert_eq!(size, right.len());
    debug_assert_eq!(support.len(), size * 2);
    if size == 0 || right.len() != size || support.len() != size * 2 {
        return;
    }
    let edges: Vec<Vec<usize>> = left
        .iter()
        .map(|&left_domain| {
            right
                .iter()
                .enumerate()
                .filter_map(|(index, &right_domain)| {
                    (left_domain & right_domain != 0).then_some(index)
                })
                .collect()
        })
        .collect();
    if edges.iter().any(Vec::is_empty) {
        return;
    }

    fn augment(
        left_index: usize,
        edges: &[Vec<usize>],
        matched_right: &mut [usize],
        seen: &mut [bool],
    ) -> bool {
        for &right_index in &edges[left_index] {
            if seen[right_index] {
                continue;
            }
            seen[right_index] = true;
            if matched_right[right_index] == usize::MAX
                || augment(matched_right[right_index], edges, matched_right, seen)
            {
                matched_right[right_index] = left_index;
                return true;
            }
        }
        false
    }

    let mut order: Vec<_> = (0..size).collect();
    order.sort_unstable_by_key(|&index| edges[index].len());
    let mut matched_right = vec![usize::MAX; size];
    for left_index in order {
        if !augment(
            left_index,
            &edges,
            &mut matched_right,
            &mut vec![false; size],
        ) {
            return;
        }
    }

    // An unmatched edge belongs to a perfect matching when its alternating
    // cycle reaches back to the left cell that owns the matched right cell.
    let mut reachable = vec![vec![false; size]; size];
    for (left_index, candidates) in edges.iter().enumerate() {
        for &right_index in candidates {
            let owner = matched_right[right_index];
            if owner != left_index {
                reachable[left_index][owner] = true;
            }
        }
    }
    for (index, row) in reachable.iter_mut().enumerate() {
        row[index] = true;
    }
    for via in 0..size {
        let from_via = reachable[via].clone();
        for from in 0..size {
            if reachable[from][via] {
                for (to, &connected) in from_via.iter().enumerate() {
                    if connected {
                        reachable[from][to] = true;
                    }
                }
            }
        }
    }

    for (left_index, candidates) in edges.iter().enumerate() {
        for &right_index in candidates {
            let owner = matched_right[right_index];
            if owner == left_index || reachable[owner][left_index] {
                let common = left[left_index] & right[right_index];
                support[left_index] |= common;
                support[size + right_index] |= common;
            }
        }
    }
}

fn bulbless_thermometer_support(domains: &[u16], support: &mut [u16]) {
    let mut increasing = [0; 9];
    increasing_support(domains, &mut increasing[..domains.len()]);

    let mut reversed_domains = [0; 9];
    for (target, &source) in reversed_domains.iter_mut().zip(domains.iter().rev()) {
        *target = source;
    }
    let mut decreasing = [0; 9];
    increasing_support(
        &reversed_domains[..domains.len()],
        &mut decreasing[..domains.len()],
    );

    for index in 0..domains.len() {
        support[index] |= increasing[index] | decreasing[domains.len() - index - 1];
    }
}

fn increasing_support(domains: &[u16], support: &mut [u16]) {
    let mut forward = [0; 9];
    let mut backward = [0; 9];
    forward[0] = domains[0];
    for index in 1..domains.len() {
        for digit in digits(domains[index]) {
            let smaller = digit_bit(digit) - 1;
            if forward[index - 1] & smaller != 0 {
                forward[index] |= digit_bit(digit);
            }
        }
    }
    backward[domains.len() - 1] = domains[domains.len() - 1];
    for index in (0..domains.len() - 1).rev() {
        for digit in digits(domains[index]) {
            let larger = DIGITS & !(digit_bit(digit) | (digit_bit(digit) - 1));
            if backward[index + 1] & larger != 0 {
                backward[index] |= digit_bit(digit);
            }
        }
    }
    for index in 0..domains.len() {
        support[index] |= forward[index] & backward[index];
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
struct TerrainSandwichState {
    prefix: i16,
    min_prefix_after_one: i16,
    min_prefix_after_nine: i16,
    maximum: i16,
}

impl TerrainSandwichState {
    const INITIAL: Self = Self {
        prefix: 0,
        min_prefix_after_one: i16::MAX,
        min_prefix_after_nine: i16::MAX,
        maximum: i16::MIN,
    };

    fn advance(self, digit: u8, transform: TerrainValueTransform, target: i16) -> Option<Self> {
        let value =
            i16::from(digit) * i16::from(transform.multiplier) + i16::from(transform.offset);
        let mut maximum = self.maximum;
        if value == 9 && self.min_prefix_after_one != i16::MAX {
            maximum = maximum.max(self.prefix - self.min_prefix_after_one);
        }
        if value == 1 && self.min_prefix_after_nine != i16::MAX {
            maximum = maximum.max(self.prefix - self.min_prefix_after_nine);
        }
        if maximum > target {
            return None;
        }

        let prefix = self.prefix + value;
        Some(Self {
            prefix,
            min_prefix_after_one: if value == 1 {
                self.min_prefix_after_one.min(prefix)
            } else {
                self.min_prefix_after_one
            },
            min_prefix_after_nine: if value == 9 {
                self.min_prefix_after_nine.min(prefix)
            } else {
                self.min_prefix_after_nine
            },
            maximum,
        })
    }
}

fn terrain_sandwich_rows(
    target: i16,
    transforms: &[TerrainValueTransform; 9],
) -> TerrainSandwichRows {
    let mut rows = Vec::with_capacity(4096);
    terrain_sandwich_collect_rows(
        target,
        transforms,
        DIGITS,
        TerrainSandwichState::INITIAL,
        &mut [0; 9],
        &mut rows,
    );
    let words_per_set = rows.len().div_ceil(u64::BITS as usize);
    let mut by_cell_digit = vec![0; 81 * words_per_set];
    let mut full_support = [0; 9];
    for (row_index, &row) in rows.iter().enumerate() {
        let word = row_index / u64::BITS as usize;
        let bit = 1_u64 << (row_index % u64::BITS as usize);
        for (cell, supported) in full_support.iter_mut().enumerate() {
            let digit = ((row >> (cell * 4)) & 0xf) as u8;
            *supported |= digit_bit(digit);
            let set = (cell * 9 + usize::from(digit - 1)) * words_per_set + word;
            by_cell_digit[set] |= bit;
        }
    }
    TerrainSandwichRows {
        row_count: rows.len(),
        words_per_set,
        by_cell_digit,
        full_support,
    }
}

fn terrain_sandwich_collect_rows(
    target: i16,
    transforms: &[TerrainValueTransform; 9],
    remaining: u16,
    state: TerrainSandwichState,
    assignment: &mut [u8; 9],
    rows: &mut Vec<u64>,
) {
    if remaining == 0 {
        if state.maximum == target {
            rows.push(
                assignment
                    .iter()
                    .enumerate()
                    .fold(0, |packed, (index, digit)| {
                        packed | (u64::from(*digit) << (index * 4))
                    }),
            );
        }
        return;
    }
    let index = 9 - remaining.count_ones() as usize;
    for digit in digits(remaining) {
        let bit = digit_bit(digit);
        let Some(next) = state.advance(digit, transforms[index], target) else {
            continue;
        };
        assignment[index] = digit;
        terrain_sandwich_collect_rows(target, transforms, remaining ^ bit, next, assignment, rows);
    }
}

fn terrain_sandwich_support(rows: &TerrainSandwichRows, domains: &[u16], support: &mut [u16]) {
    debug_assert_eq!(domains.len(), 9);
    if rows
        .full_support
        .iter()
        .zip(domains)
        .all(|(&possible, &domain)| possible & !domain == 0)
    {
        for (supported, &possible) in support.iter_mut().zip(&rows.full_support) {
            *supported |= possible;
        }
        return;
    }

    let words = rows.words_per_set;
    debug_assert!(words <= TERRAIN_SANDWICH_MAX_WORDS);
    let mut matching_rows = [u64::MAX; TERRAIN_SANDWICH_MAX_WORDS];
    let last_word_mask = if rows.row_count % u64::BITS as usize == 0 {
        u64::MAX
    } else {
        (1_u64 << (rows.row_count % u64::BITS as usize)) - 1
    };
    matching_rows[words - 1] = last_word_mask;
    let mut filtered = false;
    for (cell, &domain) in domains.iter().enumerate() {
        let excluded = rows.full_support[cell] & !domain;
        if excluded == 0 {
            continue;
        }
        filtered = true;
        for digit in digits(excluded) {
            for (word_index, matching) in matching_rows[..words].iter_mut().enumerate() {
                *matching &= !rows.digit_set(cell, digit)[word_index];
            }
        }
        if matching_rows[..words].iter().all(|&word| word == 0) {
            return;
        }
    }
    debug_assert!(filtered);

    for cell in 0..9 {
        for digit in digits(domains[cell] & rows.full_support[cell]) {
            if matching_rows[..words]
                .iter()
                .zip(rows.digit_set(cell, digit))
                .any(|(&matching, &digit_rows)| matching & digit_rows != 0)
            {
                support[cell] |= digit_bit(digit);
            }
        }
    }
}

fn digit_order_transition(digits: &[u8], state: usize, digit: u8) -> Option<usize> {
    match digits.iter().position(|&ordered| ordered == digit) {
        Some(position) if position == state => Some(state + 1),
        Some(_) => None,
        None => Some(state),
    }
}

/// A break is valid when joining its neighboring segments would fail either crossing triple.
fn forbidden_entropic_connection_support(domains: &[u16], support: &mut [u16]) {
    debug_assert_eq!(domains.len(), 4);
    for a in 1..=9 {
        let a_bit = 1 << (a - 1);
        if domains[0] & a_bit == 0 {
            continue;
        }
        for b in 1..=9 {
            let b_bit = 1 << (b - 1);
            if domains[1] & b_bit == 0 {
                continue;
            }
            for c in 1..=9 {
                let c_bit = 1 << (c - 1);
                if domains[2] & c_bit == 0 {
                    continue;
                }
                let first_is_entropic = (a - 1) / 3 != (b - 1) / 3
                    && (a - 1) / 3 != (c - 1) / 3
                    && (b - 1) / 3 != (c - 1) / 3;
                for d in 1..=9 {
                    let d_bit = 1 << (d - 1);
                    if domains[3] & d_bit == 0 {
                        continue;
                    }
                    let second_is_entropic = (b - 1) / 3 != (c - 1) / 3
                        && (b - 1) / 3 != (d - 1) / 3
                        && (c - 1) / 3 != (d - 1) / 3;
                    if !first_is_entropic || !second_is_entropic {
                        support[0] |= a_bit;
                        support[1] |= b_bit;
                        support[2] |= c_bit;
                        support[3] |= d_bit;
                    }
                }
            }
        }
    }
}

/// Keep only assignments where every selected digit occurs once in ascending path order.
fn digit_order_support(digits: &[u8], domains: &[u16], support: &mut [u16]) {
    // Compiled Digit Order rules have nine cells and three ordered digits.
    const MAX_CELLS: usize = 9;
    const MAX_STATES: usize = 4;
    debug_assert!(domains.len() <= MAX_CELLS);
    debug_assert!(digits.len() < MAX_STATES);
    let states = digits.len() + 1;
    let mut forward = [[false; MAX_STATES]; MAX_CELLS + 1];
    forward[0][0] = true;
    for (index, &domain) in domains.iter().enumerate() {
        for state in 0..states {
            if !forward[index][state] {
                continue;
            }
            for digit in 1..=9 {
                if domain & (1 << (digit - 1)) == 0 {
                    continue;
                }
                if let Some(next) = digit_order_transition(digits, state, digit) {
                    forward[index + 1][next] = true;
                }
            }
        }
    }

    let mut backward = [[false; MAX_STATES]; MAX_CELLS + 1];
    backward[domains.len()][digits.len()] = true;
    for index in (0..domains.len()).rev() {
        for state in 0..states {
            for digit in 1..=9 {
                if domains[index] & (1 << (digit - 1)) == 0 {
                    continue;
                }
                if digit_order_transition(digits, state, digit)
                    .is_some_and(|next| backward[index + 1][next])
                {
                    backward[index][state] = true;
                    break;
                }
            }
        }
    }

    if !forward[domains.len()][digits.len()] {
        return;
    }
    for (index, &domain) in domains.iter().enumerate() {
        for state in 0..states {
            if !forward[index][state] {
                continue;
            }
            for digit in 1..=9 {
                let mask = 1 << (digit - 1);
                if domain & mask == 0 {
                    continue;
                }
                if digit_order_transition(digits, state, digit)
                    .is_some_and(|next| backward[index + 1][next])
                {
                    support[index] |= mask;
                }
            }
        }
    }
}

#[cfg(test)]
mod digit_order_tests {
    use super::*;

    fn enumerate(digits: &[u8], domains: &[u16]) -> Vec<u16> {
        fn visit(
            digits: &[u8],
            domains: &[u16],
            index: usize,
            state: usize,
            assignment: &mut Vec<u8>,
            support: &mut [u16],
        ) {
            if index == domains.len() {
                if state == digits.len() {
                    for (slot, digit) in support.iter_mut().zip(assignment.iter()) {
                        *slot |= digit_bit(*digit);
                    }
                }
                return;
            }
            for digit in 1..=9 {
                if domains[index] & digit_bit(digit) == 0 {
                    continue;
                }
                if let Some(next) = digit_order_transition(digits, state, digit) {
                    assignment.push(digit);
                    visit(digits, domains, index + 1, next, assignment, support);
                    assignment.pop();
                }
            }
        }
        let mut support = vec![0; domains.len()];
        visit(digits, domains, 0, 0, &mut Vec::new(), &mut support);
        support
    }

    #[test]
    fn candidate_support_matches_exhaustive_assignments() {
        let digits = [1, 2];
        let domains: Vec<u16> = (1..8).collect();
        for a in &domains {
            for b in &domains {
                for c in &domains {
                    let input = [*a, *b, *c];
                    let mut actual = [0; 3];
                    digit_order_support(&digits, &input, &mut actual);
                    assert_eq!(
                        actual.as_slice(),
                        enumerate(&digits, &input).as_slice(),
                        "{input:?}"
                    );
                }
            }
        }
    }
}

#[cfg(test)]
mod copycat_tests {
    use super::copycat_support;

    fn exhaustive(left: &[u16], right: &[u16]) -> Vec<u16> {
        let mut support = vec![0; left.len() + right.len()];
        for a in 1..=3 {
            for b in 1..=3 {
                for c in 1..=3 {
                    for d in 1..=3 {
                        let assignment = [a, b, c, d];
                        let domains = [left[0], left[1], right[0], right[1]];
                        if assignment
                            .iter()
                            .zip(domains)
                            .any(|(&digit, domain)| domain & (1 << (digit - 1)) == 0)
                        {
                            continue;
                        }
                        let mut left_counts = [0; 4];
                        let mut right_counts = [0; 4];
                        left_counts[a] += 1;
                        left_counts[b] += 1;
                        right_counts[c] += 1;
                        right_counts[d] += 1;
                        if left_counts == right_counts {
                            for (slot, digit) in support.iter_mut().zip(assignment) {
                                *slot |= 1 << (digit - 1);
                            }
                        }
                    }
                }
            }
        }
        support
    }

    #[test]
    fn candidate_support_matches_exhaustive_equal_multisets() {
        for a in 1..8 {
            for b in 1..8 {
                for c in 1..8 {
                    for d in 1..8 {
                        let left = [a, b];
                        let right = [c, d];
                        let domains = [a, b, c, d];
                        let mut support = [0; 4];
                        copycat_support(&left, &right, &mut support);
                        assert_eq!(support.as_slice(), exhaustive(&left, &right), "{domains:?}");
                    }
                }
            }
        }
    }
}

pub(crate) fn renban_support<const N: usize, const CACHE: usize>(
    domains: &[u16],
    support: &mut [u16],
) {
    match *domains {
        [single] => support[0] = single,
        [a, b] => support.copy_from_slice(&[a & (b << 1 | b >> 1), b & (a << 1 | a >> 1)]),
        [a, b, c] => {
            // For each ascending order of the cells, align all three masks
            // with the smallest digit. Shift the matches back to each cell.
            let abc = a & (b >> 1) & (c >> 2);
            let acb = a & (c >> 1) & (b >> 2);
            let bac = b & (a >> 1) & (c >> 2);
            let bca = b & (c >> 1) & (a >> 2);
            let cab = c & (a >> 1) & (b >> 2);
            let cba = c & (b >> 1) & (a >> 2);
            support.copy_from_slice(&[
                abc | acb | ((bac | cab) << 1) | ((bca | cba) << 2),
                bac | bca | ((abc | cba) << 1) | ((acb | cab) << 2),
                cab | cba | ((acb | bca) << 1) | ((abc | bac) << 2),
            ]);
        }
        _ => {
            let len = domains.len();
            let mut matches = [0; N];
            for first in 0..=N - len {
                let interval = ((1 << len) - 1) << first;
                super::search::record_support(interval, domains, &mut matches, &mut [None; CACHE]);
            }
            support.copy_from_slice(&matches[..len]);
        }
    }
}

/// Support an ordered sequence that can increase from either end.
fn consecutive_run_support(domains: &[u16], support: &mut [u16], from_bulb: bool) {
    let length = domains.len();
    let directions: &[bool] = if from_bulb { &[false] } else { &[false, true] };
    for first in 0..=9 - length {
        for &reverse in directions {
            let digit_at = |i| 1u16 << (first + if reverse { length - 1 - i } else { i });
            if domains
                .iter()
                .enumerate()
                .all(|(i, domain)| domain & digit_at(i) != 0)
            {
                for (i, mask) in support.iter_mut().enumerate() {
                    *mask |= digit_at(i);
                }
            }
        }
    }
}

/// Record all edges of perfect matchings for each possible consecutive interval.
/// Wider grids use matching and reachability to avoid exponential digit caches.
pub(crate) fn wide_renban_support(size: usize, domains: &[u16], support: &mut [u16]) {
    let length = domains.len();
    let full_interval = u16::MAX >> (u16::BITS as usize - length);
    for start in 0..=size - length {
        let interval = full_interval << start;
        digit_set_support(interval, domains, support);
        if support == domains {
            break;
        }
    }
}

/// Add candidate edges that belong to a perfect matching with this digit set.
pub(crate) fn digit_set_support(set: u16, domains: &[u16], support: &mut [u16]) -> bool {
    let length = domains.len();
    debug_assert_eq!(length, set.count_ones() as usize);
    let mut owners = [usize::MAX; u16::BITS as usize];
    if !(0..length).all(|cell| match_digit(domains, set, cell, &mut owners, &mut 0)) {
        return false;
    }

    let reachable = &mut [0u16; u16::BITS as usize][..length];
    for (cell, (links, domain)) in reachable.iter_mut().zip(domains).enumerate() {
        *links = 1 << cell;
        for digit in digits(domain & set) {
            *links |= 1 << owners[usize::from(digit - 1)];
        }
    }
    for pivot in 0..length {
        let through = reachable[pivot];
        for links in reachable.iter_mut() {
            if *links & (1 << pivot) != 0 {
                *links |= through;
            }
        }
    }
    for (cell, (mask, domain)) in support.iter_mut().zip(domains).enumerate() {
        for digit in digits(domain & set) {
            // This edge can appear when it closes an alternating cycle.
            if reachable[owners[usize::from(digit - 1)]] & (1 << cell) != 0 {
                *mask |= digit_bit(digit);
            }
        }
    }
    true
}

fn match_digit(
    domains: &[u16],
    interval: u16,
    cell: usize,
    owners: &mut [usize; u16::BITS as usize],
    visited: &mut u16,
) -> bool {
    let mut available = domains[cell] & interval;
    while available & !*visited != 0 {
        let digit = (available & !*visited).trailing_zeros() as usize;
        let bit = 1 << digit;
        *visited |= bit;
        available &= !bit;
        if owners[digit] == usize::MAX
            || match_digit(domains, interval, owners[digit], owners, visited)
        {
            owners[digit] = cell;
            return true;
        }
    }
    false
}

// A ray must start on the edge, follow the declared direction and run to the
// opposite edge. This also bounds the length of each sum passed to the bitset.
pub(super) fn valid_ray(cells: &[usize], direction: ClueDirection, diagonal: bool) -> bool {
    let (dr, dc) = direction.delta();
    if (dr != 0 && dc != 0) != diagonal {
        return false;
    }
    let Some(&first) = cells.first().filter(|&&first| first < CELLS) else {
        return false;
    };
    let (mut r, mut c) = ((first / 9) as i8, (first % 9) as i8);
    let in_grid = |r, c| (0..9).contains(&r) && (0..9).contains(&c);
    if in_grid(r - dr, c - dc) {
        return false;
    }
    for &cell in cells {
        if !in_grid(r, c) || cell != 9 * r as usize + c as usize {
            return false;
        }
        r += dr;
        c += dc;
    }
    !in_grid(r, c)
}

/// Partition a line into consecutive region visits or one group per region.
pub(crate) fn region_sum_ranges(
    cells: &mut [usize],
    region: impl Fn(usize) -> usize,
    group_by_region: bool,
) -> Vec<Range<usize>> {
    if group_by_region {
        cells.sort_by_key(|&cell| region(cell));
    }
    let mut start = 0;
    cells
        .chunk_by(|&a, &b| region(a) == region(b))
        .map(|run| {
            let range = start..start + run.len();
            start = range.end;
            range
        })
        .collect()
}

fn add_value<const WORDS: usize>(
    sums: [u128; WORDS],
    domain: u16,
    value_offset: u8,
) -> [u128; WORDS] {
    let mut next = [0; WORDS];
    for digit in digits(domain) {
        let value = u32::from(digit - value_offset);
        for word in 0..WORDS {
            next[word] |= sums[word] << value;
            if word > 0 && value != 0 {
                next[word] |= sums[word - 1] >> (128 - value);
            }
        }
    }
    next
}

fn reachable(domains: &[u16]) -> u128 {
    reachable_sums::<1>(domains)[0]
}

pub(crate) fn reachable_sums<const WORDS: usize>(domains: &[u16]) -> [u128; WORDS] {
    reachable_sums_with_offset(domains, 0)
}

pub(crate) fn reachable_sums_with_offset<const WORDS: usize>(
    domains: &[u16],
    value_offset: u8,
) -> [u128; WORDS] {
    let mut empty = [0; WORDS];
    empty[0] = 1;
    domains
        .iter()
        .copied()
        .fold(empty, |sums, domain| add_value(sums, domain, value_offset))
}

pub(super) fn sum_support(domains: &[u16], totals: u128, support: &mut [u16]) {
    sum_support_with_prefix(domains, [totals], support, &mut [[0]; 10]);
}

pub(crate) fn sum_support_with_prefix<const WORDS: usize>(
    domains: &[u16],
    totals: [u128; WORDS],
    support: &mut [u16],
    prefix: &mut [[u128; WORDS]],
) -> [u128; WORDS] {
    sum_support_with_prefix_and_offset(domains, totals, support, prefix, 0)
}

pub(crate) fn sum_support_with_prefix_and_offset<const WORDS: usize>(
    domains: &[u16],
    totals: [u128; WORDS],
    support: &mut [u16],
    prefix: &mut [[u128; WORDS]],
    value_offset: u8,
) -> [u128; WORDS] {
    prefix[0] = [0; WORDS];
    prefix[0][0] = 1;
    for (i, &domain) in domains.iter().enumerate() {
        prefix[i + 1] = add_value(prefix[i], domain, value_offset);
    }
    let matched: [u128; WORDS] =
        std::array::from_fn(|word| prefix[domains.len()][word] & totals[word]);
    if matched.iter().all(|&word| word == 0) {
        return matched;
    }

    // Move from the allowed totals back toward the empty prefix. A digit
    // has support if its shift matches a reachable sum before this cell.
    let mut allowed = totals;
    for (i, &domain) in domains.iter().enumerate().rev() {
        let mut previous = [0; WORDS];
        let mut supported = 0;
        for digit in digits(domain) {
            let value = u32::from(digit - value_offset);
            let mut fits = false;
            for word in 0..WORDS {
                let mut shifted = allowed[word] >> value;
                if word + 1 < WORDS {
                    if value != 0 {
                        shifted |= allowed[word + 1] << (128 - value);
                    }
                }
                fits |= prefix[i][word] & shifted != 0;
                previous[word] |= shifted;
            }
            if fits {
                supported |= digit_bit(digit);
            }
        }
        support[i] = supported;
        allowed = previous;
    }
    matched
}

fn pill_arrow_support(domains: &[u16], support: &mut [u16], pill_len: usize) {
    if pill_len == 2 {
        let mut totals = 0u128;
        for tens in digits(domains[0]) {
            for ones in digits(domains[1]) {
                totals |= 1 << (10 * usize::from(tens) + usize::from(ones));
            }
        }
        let [matched] = sum_support_with_prefix(
            &domains[2..],
            [totals],
            &mut support[2..],
            &mut [[0]; CELLS],
        );
        for tens in digits(domains[0]) {
            for ones in digits(domains[1]) {
                if matched & (1 << (10 * usize::from(tens) + usize::from(ones))) != 0 {
                    support[0] |= digit_bit(tens);
                    support[1] |= digit_bit(ones);
                }
            }
        }
    } else {
        let mut totals = [0u128; 8];
        for hundreds in digits(domains[0]) {
            for tens in digits(domains[1]) {
                for ones in digits(domains[2]) {
                    let total =
                        100 * usize::from(hundreds) + 10 * usize::from(tens) + usize::from(ones);
                    totals[total / 128] |= 1 << (total % 128);
                }
            }
        }
        let matched = sum_support_with_prefix(
            &domains[3..],
            totals,
            &mut support[3..],
            &mut [[0; 8]; CELLS],
        );
        for hundreds in digits(domains[0]) {
            for tens in digits(domains[1]) {
                for ones in digits(domains[2]) {
                    let total =
                        100 * usize::from(hundreds) + 10 * usize::from(tens) + usize::from(ones);
                    if matched[total / 128] & (1 << (total % 128)) != 0 {
                        support[0] |= digit_bit(hundreds);
                        support[1] |= digit_bit(tens);
                        support[2] |= digit_bit(ones);
                    }
                }
            }
        }
    }
}

fn numbered_room_support(domains: &[u16], support: &mut [u16], digit: u8) {
    for first in digits(domains[0]) {
        let target = usize::from(first - 1);
        if target == 0 && first != digit || domains[target] & digit_bit(digit) == 0 {
            continue;
        }
        support[0] |= digit_bit(first);
        support[target] |= digit_bit(digit);
        for (index, &domain) in domains.iter().enumerate() {
            if index != 0 && index != target {
                support[index] |= domain;
            }
        }
    }
}

#[derive(Clone, Copy)]
struct PillDigitOption {
    digit: u8,
    first: (usize, u8),
    second: Option<(usize, u8)>,
}

fn pill_digit_options(source: &PillDigitIndices, domains: &[u16]) -> Vec<PillDigitOption> {
    match source {
        PillDigitIndices::Cell(cell) => digits(domains[*cell])
            .map(|digit| PillDigitOption {
                digit,
                first: (*cell, digit),
                second: None,
            })
            .collect(),
        PillDigitIndices::NumberedRoom(cells) => {
            let first_cell = cells[0];
            let mut options = Vec::new();
            for first_digit in digits(domains[first_cell]) {
                let target = cells[usize::from(first_digit - 1)];
                for digit in digits(domains[target]) {
                    if target == first_cell && digit != first_digit {
                        continue;
                    }
                    options.push(PillDigitOption {
                        digit,
                        first: (first_cell, first_digit),
                        second: Some((target, digit)),
                    });
                }
            }
            options
        }
    }
}

fn apply_pill_digit_options(
    source: &PillDigitIndices,
    options: &[PillDigitOption],
    supported_digits: u16,
    domains: &[u16],
    support: &mut [u16],
) {
    match source {
        PillDigitIndices::Cell(cell) => {
            for option in options {
                if supported_digits & digit_bit(option.digit) != 0 {
                    support[*cell] |= digit_bit(option.digit);
                }
            }
        }
        PillDigitIndices::NumberedRoom(cells) => {
            for option in options {
                if supported_digits & digit_bit(option.digit) == 0 {
                    continue;
                }
                support[option.first.0] |= digit_bit(option.first.1);
                let (target, digit) = option.second.expect("Numbered Room options have a target");
                support[target] |= digit_bit(digit);
                for cell in cells {
                    if *cell != option.first.0 && *cell != target {
                        support[*cell] |= domains[*cell];
                    }
                }
            }
        }
    }
}

fn merge_pill_source_support(
    source: &PillDigitIndices,
    source_support: &[u16],
    source_counts: &[usize],
    merged: &mut [bool],
    support: &mut [u16],
) {
    let mut merge_cell = |cell: usize| {
        if source_counts[cell] > 1 {
            if merged[cell] {
                support[cell] &= source_support[cell];
            } else {
                support[cell] = source_support[cell];
                merged[cell] = true;
            }
        } else {
            support[cell] |= source_support[cell];
        }
    };
    match source {
        PillDigitIndices::Cell(cell) => merge_cell(*cell),
        PillDigitIndices::NumberedRoom(cells) => {
            for &cell in cells {
                merge_cell(cell);
            }
        }
    }
}

fn numbered_room_pill_arrow_support(
    domains: &[u16],
    support: &mut [u16],
    pill: &[PillDigitIndices],
    shaft: &[PillDigitIndices],
) {
    let pill_options: Vec<_> = pill
        .iter()
        .map(|source| pill_digit_options(source, domains))
        .collect();
    let shaft_options: Vec<_> = shaft
        .iter()
        .map(|source| pill_digit_options(source, domains))
        .collect();
    let pill_digits: Vec<_> = pill_options
        .iter()
        .map(|options| {
            options
                .iter()
                .fold(0, |mask, option| mask | digit_bit(option.digit))
        })
        .collect();
    let shaft_digits: Vec<_> = shaft_options
        .iter()
        .map(|options| {
            options
                .iter()
                .fold(0, |mask, option| mask | digit_bit(option.digit))
        })
        .collect();
    if pill_digits
        .iter()
        .chain(&shaft_digits)
        .any(|mask| *mask == 0)
    {
        return;
    }

    let max_sum = 9 * shaft.len();
    let mut prefix = vec![vec![false; max_sum + 1]; shaft.len() + 1];
    prefix[0][0] = true;
    for (index, mask) in shaft_digits.iter().enumerate() {
        for sum in 0..=9 * index {
            if !prefix[index][sum] {
                continue;
            }
            for digit in digits(*mask) {
                prefix[index + 1][sum + usize::from(digit)] = true;
            }
        }
    }
    let mut suffix = vec![vec![false; max_sum + 1]; shaft.len() + 1];
    suffix[shaft.len()][0] = true;
    for index in (0..shaft.len()).rev() {
        for sum in 0..=9 * (shaft.len() - index - 1) {
            if !suffix[index + 1][sum] {
                continue;
            }
            for digit in digits(shaft_digits[index]) {
                suffix[index][sum + usize::from(digit)] = true;
            }
        }
    }

    fn accept_totals(
        index: usize,
        total: usize,
        choices: &mut [u8],
        pill_digits: &[u16],
        reachable_shaft: &[bool],
        accepted: &mut [bool],
        supported_pill: &mut [u16],
    ) {
        if index == pill_digits.len() {
            if total < accepted.len() && total < reachable_shaft.len() && reachable_shaft[total] {
                accepted[total] = true;
                for (source, digit) in choices.iter().copied().enumerate() {
                    supported_pill[source] |= digit_bit(digit);
                }
            }
            return;
        }
        for digit in digits(pill_digits[index]) {
            choices[index] = digit;
            let place = 10usize.pow((pill_digits.len() - index - 1) as u32);
            let value = usize::from(digit) * place;
            accept_totals(
                index + 1,
                total + value,
                choices,
                pill_digits,
                reachable_shaft,
                accepted,
                supported_pill,
            );
        }
    }

    let mut accepted_totals = vec![false; 1000];
    let mut supported_pill = vec![0u16; pill.len()];
    let mut choices = vec![0u8; pill.len()];
    accept_totals(
        0,
        0,
        &mut choices,
        &pill_digits,
        &prefix[shaft.len()],
        &mut accepted_totals,
        &mut supported_pill,
    );

    let mut supported_shaft = vec![0u16; shaft.len()];
    for index in 0..shaft.len() {
        let mut other_sums = vec![false; max_sum + 1];
        for left in 0..=9 * index {
            if !prefix[index][left] {
                continue;
            }
            for right in 0..=9 * (shaft.len() - index - 1) {
                if suffix[index + 1][right] {
                    other_sums[left + right] = true;
                }
            }
        }
        for digit in digits(shaft_digits[index]) {
            let value = usize::from(digit);
            if (0..=max_sum - value).any(|sum| other_sums[sum] && accepted_totals[sum + value]) {
                supported_shaft[index] |= digit_bit(digit);
            }
        }
    }

    let mut source_counts = vec![0; domains.len()];
    for source in pill.iter().chain(shaft) {
        match source {
            PillDigitIndices::Cell(cell) => source_counts[*cell] += 1,
            PillDigitIndices::NumberedRoom(cells) => {
                for &cell in cells {
                    source_counts[cell] += 1;
                }
            }
        }
    }
    let mut merged = vec![false; domains.len()];
    for ((source, options), digits) in pill.iter().zip(&pill_options).zip(supported_pill) {
        let mut source_support = vec![0; domains.len()];
        apply_pill_digit_options(source, options, digits, domains, &mut source_support);
        merge_pill_source_support(
            source,
            &source_support,
            &source_counts,
            &mut merged,
            support,
        );
    }
    for ((source, options), digits) in shaft.iter().zip(&shaft_options).zip(supported_shaft) {
        let mut source_support = vec![0; domains.len()];
        apply_pill_digit_options(source, options, digits, domains, &mut source_support);
        merge_pill_source_support(
            source,
            &source_support,
            &source_counts,
            &mut merged,
            support,
        );
    }
}

fn average_arrow_support(domains: &[u16], support: &mut [u16]) {
    let shaft = &domains[1..];
    let shaft_length = shaft.len();
    let mut circle_support = 0;
    let mut shaft_support = vec![0; shaft_length];

    for circle in digits(domains[0]) {
        let total = usize::from(circle) * shaft_length;
        let mut support_for_total = vec![0; shaft_length];
        sum_support(shaft, 1 << total, &mut support_for_total);
        if support_for_total.iter().all(|&mask| mask == 0) {
            continue;
        }
        circle_support |= digit_bit(circle);
        for (supported, candidate_support) in shaft_support.iter_mut().zip(support_for_total) {
            *supported |= candidate_support;
        }
    }

    support[0] = circle_support;
    support[1..].copy_from_slice(&shaft_support);
}

fn product_arrow_support(domains: &[u16], support: &mut [u16]) {
    let shaft = &domains[1..];
    let mut prefix = vec![0u16; shaft.len() + 1];
    let mut suffix = vec![0u16; shaft.len() + 1];
    prefix[0] = 1 << 1;
    for (index, &domain) in shaft.iter().enumerate() {
        for product in 1..=9 {
            if prefix[index] & (1 << product) == 0 {
                continue;
            }
            for digit in digits(domain) {
                let next = product * usize::from(digit);
                if next <= 9 {
                    prefix[index + 1] |= 1 << next;
                }
            }
        }
    }
    suffix[shaft.len()] = 1 << 1;
    for index in (0..shaft.len()).rev() {
        for product in 1..=9 {
            if suffix[index + 1] & (1 << product) == 0 {
                continue;
            }
            for digit in digits(shaft[index]) {
                let next = product * usize::from(digit);
                if next <= 9 {
                    suffix[index] |= 1 << next;
                }
            }
        }
    }

    let mut circle_support = 0;
    for circle in digits(domains[0]) {
        if prefix[shaft.len()] & (1 << usize::from(circle)) != 0 {
            circle_support |= digit_bit(circle);
        }
    }
    support[0] |= circle_support;

    for (index, &domain) in shaft.iter().enumerate() {
        for digit in digits(domain) {
            let mut supported = false;
            'products: for circle in digits(circle_support) {
                for left in 1..=9 {
                    if prefix[index] & (1 << left) == 0 {
                        continue;
                    }
                    for right in 1..=9 {
                        if suffix[index + 1] & (1 << right) != 0
                            && left * usize::from(digit) * right == usize::from(circle)
                        {
                            supported = true;
                            break 'products;
                        }
                    }
                }
            }
            if supported {
                support[index + 1] |= digit_bit(digit);
            }
        }
    }
}

fn endpoint_support(domains: &[u16], support: &mut [u16], lockout: bool) {
    let last = domains.len() - 1;
    for left in digits(domains[0]) {
        for right in digits(domains[last]) {
            let lower = left.min(right);
            let upper = left.max(right);
            let interior = if lockout {
                if upper - lower < 4 {
                    continue;
                }
                (digit_bit(lower) - 1) | (DIGITS & !((1 << upper) - 1))
            } else {
                (digit_bit(upper) - 1) & !((1 << lower) - 1)
            };
            if domains[1..last]
                .iter()
                .any(|&domain| domain & interior == 0)
            {
                continue;
            }
            support[0] |= digit_bit(left);
            support[last] |= digit_bit(right);
            for i in 1..last {
                support[i] |= domains[i] & interior;
            }
        }
    }
}

impl OutsideClue {
    // A fixed row has only one sequence to check. Reuse the same transitions
    // as the candidate search without building a memo table.
    fn permits_fixed_row(self, domains: &[u16]) -> bool {
        let mut remaining = DIGITS;
        let mut state = [0, 0];
        for &bit in domains {
            if remaining & bit == 0 {
                return false;
            }
            let digit = bit.trailing_zeros() as u8 + 1;
            let Some(next) = self.advance(remaining, digit, state) else {
                return false;
            };
            remaining ^= bit;
            state = next;
        }
        remaining == 0
    }

    // Every row or column is a permutation of 1–9. The digits remaining and
    // the incremental clue state determine which suffixes are possible.
    fn record_support(
        self,
        remaining: u16,
        state: [u8; 2],
        domains: &[u16],
        support: &mut [u16],
        cache: &mut HashMap<(u16, [u8; 2]), bool>,
    ) -> bool {
        if remaining == 0 {
            return true;
        }
        if let Some(&found) = cache.get(&(remaining, state)) {
            return found;
        }
        let cell = domains.len() - remaining.count_ones() as usize;
        let mut found = false;
        for digit in digits(domains[cell] & remaining) {
            let bit = digit_bit(digit);
            if let Some(next) = self.advance(remaining, digit, state)
                && self.record_support(remaining ^ bit, next, domains, support, cache)
            {
                support[cell] |= bit;
                found = true;
            }
        }
        cache.insert((remaining, state), found);
        found
    }

    fn advance(self, remaining: u16, digit: u8, [value, length]: [u8; 2]) -> Option<[u8; 2]> {
        const BREAD: u16 = 0b100000001;
        let bit = digit_bit(digit);
        match self {
            Self::Sandwich(target) if (remaining & BREAD).count_ones() == 1 => {
                if bit & BREAD != 0 {
                    (value == target).then_some([0, 0])
                } else {
                    (value + digit <= target).then_some([value + digit, 0])
                }
            }
            Self::Sandwich(_) => Some([0, 0]),
            Self::XSum(target) => {
                let first = remaining == DIGITS;
                let left = if first { digit } else { length };
                match left {
                    0 => Some([0, 0]),
                    1 => (value + digit == target).then_some([0, 0]),
                    _ => (value + digit < target).then_some([value + digit, left - 1]),
                }
            }
            Self::BorderSum(target) => {
                if length >= 3 {
                    Some([target, 3])
                } else {
                    let total = value + digit;
                    if length == 2 {
                        (total == target).then_some([target, 3])
                    } else {
                        (total < target).then_some([total, length + 1])
                    }
                }
            }
            Self::Skyscrapers(target) => {
                let highest = (DIGITS ^ remaining).checked_ilog2();
                let visible = value + u8::from(highest.is_none_or(|max| bit > 1 << max));
                if remaining & digit_bit(9) != 0 && digit != 9 {
                    (visible < target).then_some([visible, 0])
                } else {
                    (visible == target).then_some([visible, 0])
                }
            }
        }
    }
}

#[cfg(test)]
mod sum_support_tests {
    use super::sum_support;

    fn enumerate(
        domains: &[u16],
        targets: &[usize],
        chosen: &mut Vec<usize>,
        total: usize,
        support: &mut [u16],
    ) {
        if chosen.len() == domains.len() {
            if targets.contains(&total) {
                for (cell, &digit) in chosen.iter().enumerate() {
                    support[cell] |= 1 << (digit - 1);
                }
            }
            return;
        }
        for digit in 1..=9 {
            if domains[chosen.len()] & (1 << (digit - 1)) != 0 {
                chosen.push(digit);
                enumerate(domains, targets, chosen, total + digit, support);
                chosen.pop();
            }
        }
    }

    fn check(domains: &[u16], targets: &[usize]) {
        let mut expected = vec![0; domains.len()];
        enumerate(domains, targets, &mut vec![], 0, &mut expected);
        let totals = targets.iter().fold(0, |mask, &target| mask | (1 << target));
        let mut actual = vec![0; domains.len()];
        sum_support(domains, totals, &mut actual);
        assert_eq!(actual, expected, "{domains:?} with totals {targets:?}");
    }

    #[test]
    fn candidate_support_matches_direct_sum_enumeration() {
        for a in [0, 1, 3, 40, 320, 511] {
            for b in [1, 5, 10, 64, 384, 511] {
                for c in [0, 2, 7, 80, 256, 511] {
                    for targets in [&[][..], &[3], &[6, 15, 23], &[11, 19, 27, 127]] {
                        check(&[a, b, c], targets);
                    }
                }
            }
        }
        check(&[], &[0, 127]);
        check(&[511], &[0, 2, 9, 127]);
        check(&[384; 9], &[72, 76, 81, 127]);
        check(&[384; 9], &[76]);
    }
}

#[cfg(test)]
mod numbered_room_tests {
    use super::*;

    #[test]
    fn numbered_room_selects_the_position_from_its_first_cell() {
        let mut puzzle = super::super::VariantPuzzle::classic([0; 81]);
        puzzle.rules.push(PuzzleRule::NumberedRoom {
            cells: (0..9).collect(),
            digit: 5,
        });
        let compiled = puzzle.compile().unwrap();
        let mut entries = [0; 81];
        entries[0] = 3;
        let candidates = compiled.candidates(&entries, &[0; 81]).unwrap();
        assert_eq!(candidates[2], digit_bit(5));

        entries[2] = 4;
        assert!(compiled.candidates(&entries, &[0; 81]).is_err());
    }

    #[test]
    fn numbered_room_pill_arrow_reads_room_and_cell_sources() {
        let mut puzzle = super::super::VariantPuzzle::classic([0; 81]);
        puzzle.rules.push(PuzzleRule::NumberedRoomPillArrow {
            pill: vec![
                PillDigitSource::NumberedRoom {
                    cells: (0..9).collect(),
                },
                PillDigitSource::Cell { cell: 9 },
            ],
            shaft: vec![
                PillDigitSource::Cell { cell: 18 },
                PillDigitSource::Cell { cell: 19 },
            ],
        });
        let compiled = puzzle.compile().unwrap();
        let mut entries = [0; 81];
        entries[0] = 1;
        entries[9] = 2;
        entries[19] = 7;
        let candidates = compiled.candidates(&entries, &[0; 81]).unwrap();
        assert_eq!(candidates[18], digit_bit(5));

        entries[18] = 4;
        assert!(compiled.candidates(&entries, &[0; 81]).is_err());
    }

    #[test]
    fn numbered_room_pill_arrow_supports_three_digit_pills() {
        let mut puzzle = super::super::VariantPuzzle::classic([0; 81]);
        puzzle.rules.push(PuzzleRule::NumberedRoomPillArrow {
            pill: vec![
                PillDigitSource::NumberedRoom {
                    cells: (0..9).collect(),
                },
                PillDigitSource::Cell { cell: 1 },
                PillDigitSource::Cell { cell: 2 },
            ],
            shaft: (9..27)
                .chain([28, 31, 32, 33, 34])
                .map(|cell| PillDigitSource::Cell { cell })
                .collect(),
        });
        let compiled = puzzle.compile().unwrap();
        let entries: [u8; 81] = "123456789456789123789123456234567891567891234891234567345678912678912345912345678"
            .bytes()
            .map(|digit| digit - b'0')
            .collect::<Vec<_>>()
            .try_into()
            .unwrap();

        assert!(compiled.candidates(&entries, &[0; 81]).is_ok());
    }

    #[test]
    fn numbered_room_pill_arrow_intersects_overlapping_source_cells() {
        let mut puzzle = super::super::VariantPuzzle::classic([0; 81]);
        puzzle.rules.push(PuzzleRule::NumberedRoomPillArrow {
            pill: vec![
                PillDigitSource::NumberedRoom {
                    cells: (0..9).map(|row| row * 9).collect(),
                },
                PillDigitSource::Cell { cell: 9 },
            ],
            shaft: vec![
                PillDigitSource::Cell { cell: 18 },
                PillDigitSource::Cell { cell: 19 },
            ],
        });
        let compiled = puzzle.compile().unwrap();
        let mut entries = [0; 81];
        entries[0] = 1;
        entries[9] = 2;
        entries[19] = 7;
        let candidates = compiled.candidates(&entries, &[0; 81]).unwrap();
        assert_eq!(candidates[18], digit_bit(5));
    }

    #[test]
    fn numbered_room_rules_reject_incomplete_rooms_and_missing_dynamic_sources() {
        let mut puzzle = super::super::VariantPuzzle::classic([0; 81]);
        puzzle.rules.push(PuzzleRule::NumberedRoom {
            cells: (0..8).collect(),
            digit: 5,
        });
        assert!(puzzle.compile().is_err());

        puzzle.rules.clear();
        puzzle.rules.push(PuzzleRule::NumberedRoomPillArrow {
            pill: vec![
                PillDigitSource::Cell { cell: 0 },
                PillDigitSource::Cell { cell: 1 },
            ],
            shaft: vec![PillDigitSource::Cell { cell: 2 }],
        });
        assert!(puzzle.compile().is_err());
    }

    #[cfg(feature = "wasm-api")]
    #[test]
    fn numbered_room_pill_arrow_wire_round_trip_preserves_sources() {
        let rule = PuzzleRule::NumberedRoomPillArrow {
            pill: vec![
                PillDigitSource::NumberedRoom {
                    cells: (0..9).collect(),
                },
                PillDigitSource::Cell { cell: 9 },
            ],
            shaft: vec![
                PillDigitSource::Cell { cell: 18 },
                PillDigitSource::Cell { cell: 19 },
            ],
        };
        let wire = serde_json::to_value(&rule).unwrap();
        assert_eq!(wire["type"], "numbered-room-pill-arrow");
        assert_eq!(wire["pill"][0]["type"], "numbered-room");
        assert_eq!(serde_json::from_value::<PuzzleRule>(wire).unwrap(), rule);
    }
}

#[cfg(test)]
mod renban_support_tests {
    use super::*;

    // Independent digit enumeration. A valid completed set has no repeats and
    // max − min = length − 1, regardless of the order in which cells are drawn.
    fn enumerate(size: u8, domains: &[u16]) -> Vec<u16> {
        fn visit(size: u8, domains: &[u16], chosen: &mut Vec<u8>, support: &mut [u16]) {
            if chosen.len() == domains.len() {
                if chosen.iter().max().unwrap() - chosen.iter().min().unwrap()
                    == domains.len() as u8 - 1
                {
                    for (cell, &digit) in chosen.iter().enumerate() {
                        support[cell] |= 1 << (digit - 1)
                    }
                }
                return;
            }
            for digit in 1..=size {
                if domains[chosen.len()] & (1 << (digit - 1)) == 0 || chosen.contains(&digit) {
                    continue;
                }
                chosen.push(digit);
                visit(size, domains, chosen, support);
                chosen.pop();
            }
        }
        let mut support = vec![0; domains.len()];
        visit(size, domains, &mut vec![], &mut support);
        support
    }

    fn check(domains: &[u16]) {
        let constraint = LineConstraint {
            cells: (0..domains.len()).collect(),
            technique: VariantTechnique::Renban,
            rule_index: 0,
            kind: LineKind::Renban,
        };
        let mut support = vec![0; domains.len()];
        constraint.support(domains, &mut support);
        assert_eq!(support, enumerate(9, domains), "{domains:?}");
    }

    #[test]
    fn every_two_cell_domain_pair_matches_unordered_consecutive_digits() {
        for left in 0..=511 {
            for right in 0..=511 {
                check(&[left, right])
            }
        }
    }

    #[test]
    fn three_cell_domains_and_long_ranges_match_independent_assignments() {
        let windows = (1..=7).map(|first| [first, first + 1, first + 2]);
        for labels in windows.chain([[2, 4, 7], [2, 3, 8]]) {
            let masks: Vec<_> = (0..8)
                .map(|subset| {
                    labels.iter().enumerate().fold(0, |mask, (i, &digit)| {
                        mask | if subset & (1 << i) != 0 {
                            1 << (digit - 1)
                        } else {
                            0
                        }
                    })
                })
                .collect();
            for &a in &masks {
                for &b in &masks {
                    for &c in &masks {
                        check(&[a, b, c])
                    }
                }
            }
        }
        for domains in [
            vec![511],
            vec![511; 3],
            vec![0b000_000_111, 0b001_000_001, 0b000_000_110],
            vec![0b111_000_111, 0b111_000_101, 0b110_000_111],
            vec![511; 9],
            vec![3, 3, 3, 511],
            vec![15; 4],
            vec![1, 2, 4, 8, 16, 32, 64, 128, 256],
            vec![384, 384, 32, 16, 8, 4, 2, 1],
        ] {
            check(&domains)
        }
    }

    #[test]
    fn wide_renban_support_matches_independent_assignments() {
        let mut seed = 71u32;
        for size in [10, 12, 16] {
            let all = u16::MAX >> (16 - size);
            for length in 4..=7 {
                for _ in 0..80 {
                    let domains: Vec<_> = (0..length)
                        .map(|_| {
                            seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
                            ((seed >> 16) as u16) & ((seed >> 5) as u16) & all
                        })
                        .collect();
                    let mut support = vec![0; length];
                    wide_renban_support(size, &domains, &mut support);
                    assert_eq!(support, enumerate(size as u8, &domains), "{domains:?}");
                }
            }
        }
    }

    #[test]
    fn a_full_sixteen_digit_line_filters_unmatchable_edges() {
        let mut domains = [u16::MAX; 16];
        domains[..2].fill(3);
        let mut support = [0; 16];
        wide_renban_support(16, &domains, &mut support);
        assert_eq!(support[..2], [3, 3]);
        assert_eq!(support[2..], [u16::MAX ^ 3; 14]);

        domains[2] = 3;
        support.fill(0);
        wide_renban_support(16, &domains, &mut support);
        assert_eq!(support, [0; 16]);
    }
}

#[cfg(test)]
mod fixed_outside_tests {
    use super::*;

    #[test]
    fn elementary_edge_exclusions_agree_with_complete_row_support() {
        let clues = (1..=45)
            .map(OutsideClue::XSum)
            .chain((0..=35).map(OutsideClue::Sandwich))
            .chain((1..=9).map(OutsideClue::Skyscrapers));
        for clue in clues {
            let technique = match clue {
                OutsideClue::XSum(_) => VariantTechnique::XSum,
                OutsideClue::Sandwich(_) => VariantTechnique::Sandwich,
                OutsideClue::BorderSum(_) => VariantTechnique::BorderSum,
                OutsideClue::Skyscrapers(_) => VariantTechnique::Skyscrapers,
            };
            let line = LineConstraint {
                cells: (0..9).collect(),
                technique,
                rule_index: 0,
                kind: LineKind::Outside(clue),
            };
            for placed in [0, 1, 9] {
                let mut board = [0; CELLS];
                board[3] = placed;
                let domains: [u16; 9] = std::array::from_fn(|cell| {
                    if board[cell] == 0 {
                        DIGITS
                    } else {
                        digit_bit(board[cell])
                    }
                });
                let mut support = [0; 9];
                line.support(&domains, &mut support);
                for cell in 0..9 {
                    for digit in digits(support[cell]) {
                        assert!(
                            !line.simple_outside_conflict(cell, digit, &board),
                            "{clue:?} {cell} {digit}"
                        );
                    }
                }
            }
        }
    }

    #[test]
    fn outside_clues_check_fixed_rows_and_reject_duplicate_digits() {
        let board = [2, 1, 3, 4, 9, 5, 7, 8, 6];
        for (technique, clues) in [
            (
                VariantTechnique::Sandwich,
                [OutsideClue::Sandwich(7), OutsideClue::Sandwich(8)],
            ),
            (
                VariantTechnique::XSum,
                [OutsideClue::XSum(3), OutsideClue::XSum(4)],
            ),
            (
                VariantTechnique::Skyscrapers,
                [OutsideClue::Skyscrapers(4), OutsideClue::Skyscrapers(5)],
            ),
        ] {
            for (clue, expected) in clues.into_iter().zip([true, false]) {
                let line = LineConstraint {
                    cells: (0..9).collect(),
                    technique,
                    rule_index: 0,
                    kind: LineKind::Outside(clue),
                };
                let domains = board.map(digit_bit);
                let mut searched = [0; 9];
                clue.record_support(DIGITS, [0, 0], &domains, &mut searched, &mut HashMap::new());
                let mut fixed = [0; 9];
                line.support(&domains, &mut fixed);
                assert_eq!(fixed, searched);
                assert_eq!(fixed[0] != 0, expected);

                let mut duplicate = domains;
                duplicate[1] = duplicate[0];
                let mut support = [0; 9];
                line.support(&duplicate, &mut support);
                assert_eq!(support, [0; 9]);
            }
        }
    }

    #[test]
    fn elevator_counts_visibility_from_its_marker_and_rejects_wrong_marker_digit() {
        let lines = LineConstraint::compile_elevator_rule(0, &[72], ClueDirection::South).unwrap();
        assert_eq!(lines.len(), 1);
        let line = &lines[0];
        assert_eq!(line.cells, (0..9).rev().map(|row| row * 9).collect::<Vec<_>>());

        // From the bottom, 4, 5, and 8 are visible before 9. The other heights
        // are hidden behind 9, so the bottom marker must contain 4.
        let visible_column = [4, 5, 8, 9, 7, 6, 3, 2, 1];
        let domains = visible_column.map(digit_bit);
        let mut support = [0; 9];
        line.support(&domains, &mut support);
        assert_eq!(support, domains);

        let mut wrong_marker = domains;
        wrong_marker[0] = digit_bit(3);
        support.fill(0);
        line.support(&wrong_marker, &mut support);
        assert_eq!(support, [0; 9]);
    }
}

#[cfg(test)]
mod terrain_sandwich_tests {
    use super::*;

    #[test]
    fn terrain_sandwich_compilation_reuses_exact_matching_tables() {
        let identity = TerrainValueTransform {
            multiplier: 1,
            offset: 0,
        };
        let rule =
            |column, maximum, transforms: [TerrainValueTransform; 9]| PuzzleRule::TerrainSandwich {
                cells: (0..9usize).map(|row| row * 9 + column).collect(),
                direction: ClueDirection::South,
                maximum,
                transforms: transforms.to_vec(),
            };
        let mut changed_transforms = [identity; 9];
        changed_transforms[0].offset = 3;
        let compiled = crate::variant::VariantPuzzle {
            version: crate::variant::VARIANT_FORMAT_VERSION,
            logic_version: None,
            extended_logic: false,
            givens: [0; CELLS],
            regions: crate::variant::RegionLayout::Boxes,
            rules: vec![
                rule(0, 35, [identity; 9]),
                rule(1, 35, [identity; 9]),
                rule(2, 34, [identity; 9]),
                rule(3, 35, changed_transforms),
            ],
        }
        .compile()
        .unwrap();
        let rows = compiled
            .lines
            .iter()
            .map(|line| match &line.kind {
                LineKind::TerrainSandwich { satisfying_rows } => satisfying_rows,
                _ => unreachable!(),
            })
            .collect::<Vec<_>>();

        assert!(Arc::ptr_eq(rows[0], rows[1]));
        assert!(!Arc::ptr_eq(rows[0], rows[2]));
        assert!(!Arc::ptr_eq(rows[0], rows[3]));
    }

    fn transformed_sandwich_maximum(
        digits: &[u8; 9],
        transforms: &[TerrainValueTransform; 9],
    ) -> Option<i16> {
        let values: [i16; 9] = std::array::from_fn(|index| {
            i16::from(digits[index]) * i16::from(transforms[index].multiplier)
                + i16::from(transforms[index].offset)
        });
        let mut maximum = None;
        for one in 0..9 {
            if values[one] != 1 {
                continue;
            }
            for nine in 0..9 {
                if values[nine] != 9 || one == nine {
                    continue;
                }
                let low = one.min(nine);
                let high = one.max(nine);
                let sum = values[low + 1..high].iter().sum();
                maximum = Some(maximum.map_or(sum, |current: i16| current.max(sum)));
            }
        }
        maximum
    }

    fn brute_support(
        target: i16,
        transforms: &[TerrainValueTransform; 9],
        domains: &[u16; 9],
    ) -> [u16; 9] {
        fn visit(
            index: usize,
            used: u16,
            target: i16,
            transforms: &[TerrainValueTransform; 9],
            domains: &[u16; 9],
            digits: &mut [u8; 9],
            support: &mut [u16; 9],
        ) {
            if index == 9 {
                if transformed_sandwich_maximum(digits, transforms) == Some(target) {
                    for (cell, &digit) in digits.iter().enumerate() {
                        support[cell] |= digit_bit(digit);
                    }
                }
                return;
            }
            for digit in 1..=9 {
                let bit = digit_bit(digit);
                if domains[index] & bit != 0 && used & bit == 0 {
                    digits[index] = digit;
                    visit(
                        index + 1,
                        used | bit,
                        target,
                        transforms,
                        domains,
                        digits,
                        support,
                    );
                }
            }
        }

        let mut support = [0; 9];
        visit(0, 0, target, transforms, domains, &mut [0; 9], &mut support);
        support
    }

    #[test]
    fn terrain_sandwich_support_matches_permutation_oracle_with_multiple_breads_and_negative_values()
     {
        let identity = TerrainValueTransform {
            multiplier: 1,
            offset: 0,
        };
        let transforms = [
            TerrainValueTransform {
                multiplier: 1,
                offset: 3,
            },
            TerrainValueTransform {
                multiplier: 1,
                offset: -3,
            },
            TerrainValueTransform {
                multiplier: 2,
                offset: 0,
            },
            identity,
            TerrainValueTransform {
                multiplier: 1,
                offset: 3,
            },
            identity,
            TerrainValueTransform {
                multiplier: 1,
                offset: -3,
            },
            TerrainValueTransform {
                multiplier: 2,
                offset: 0,
            },
            identity,
        ];
        let authored = [6, 4, 2, 3, 7, 5, 1, 8, 9];
        let target = transformed_sandwich_maximum(&authored, &transforms).unwrap();
        assert!(target > 0);

        let domains = [DIGITS; 9];
        let expected = brute_support(target, &transforms, &domains);
        let mut actual = [0; 9];
        let satisfying_rows = terrain_sandwich_rows(target, &transforms);
        terrain_sandwich_support(&satisfying_rows, &domains, &mut actual);
        assert_eq!(actual, expected);
        for salt in 0..6 {
            let narrowed: [u16; 9] = std::array::from_fn(|index| {
                digit_bit(authored[index])
                    | digit_bit(((authored[index] + salt + index as u8) % 9) + 1)
                    | digit_bit(((authored[index] + salt + index as u8 + 4) % 9) + 1)
            });
            let expected = brute_support(target, &transforms, &narrowed);
            let mut actual = [0; 9];
            terrain_sandwich_support(&satisfying_rows, &narrowed, &mut actual);
            assert_eq!(actual, expected, "salt {salt}");
        }

        let mut wrong = [0; 9];
        let wrong_rows = terrain_sandwich_rows(target + 1, &transforms);
        terrain_sandwich_support(&wrong_rows, &domains, &mut wrong);
        assert_eq!(wrong, brute_support(target + 1, &transforms, &domains));
    }

    #[test]
    fn terrain_sandwich_fixed_rows_require_the_maximum_not_any_matching_pair() {
        let transforms = [
            TerrainValueTransform {
                multiplier: 1,
                offset: 3,
            },
            TerrainValueTransform {
                multiplier: 1,
                offset: -3,
            },
            TerrainValueTransform {
                multiplier: 2,
                offset: 0,
            },
            TerrainValueTransform {
                multiplier: 1,
                offset: 0,
            },
            TerrainValueTransform {
                multiplier: 1,
                offset: 3,
            },
            TerrainValueTransform {
                multiplier: 1,
                offset: 0,
            },
            TerrainValueTransform {
                multiplier: 1,
                offset: -3,
            },
            TerrainValueTransform {
                multiplier: 2,
                offset: 0,
            },
            TerrainValueTransform {
                multiplier: 1,
                offset: 0,
            },
        ];
        let digits = [6, 4, 2, 3, 7, 5, 1, 8, 9];
        let maximum = transformed_sandwich_maximum(&digits, &transforms).unwrap();
        let domains = digits.map(digit_bit);
        let mut support = [0; 9];
        let satisfying_rows = terrain_sandwich_rows(maximum, &transforms);
        terrain_sandwich_support(&satisfying_rows, &domains, &mut support);
        assert_eq!(support, domains);
        support.fill(0);
        let other_rows = terrain_sandwich_rows(maximum - 1, &transforms);
        terrain_sandwich_support(&other_rows, &domains, &mut support);
        assert_eq!(support, [0; 9]);
    }

    #[test]
    fn terrain_sandwich_rule_compiles_and_checks_a_fixed_row() {
        let transforms = vec![
            TerrainValueTransform {
                multiplier: 1,
                offset: 3,
            },
            TerrainValueTransform {
                multiplier: 1,
                offset: -3,
            },
            TerrainValueTransform {
                multiplier: 2,
                offset: 0,
            },
            TerrainValueTransform {
                multiplier: 1,
                offset: 0,
            },
            TerrainValueTransform {
                multiplier: 1,
                offset: 3,
            },
            TerrainValueTransform {
                multiplier: 1,
                offset: 0,
            },
            TerrainValueTransform {
                multiplier: 1,
                offset: -3,
            },
            TerrainValueTransform {
                multiplier: 2,
                offset: 0,
            },
            TerrainValueTransform {
                multiplier: 1,
                offset: 0,
            },
        ];
        let row = [6, 4, 2, 3, 7, 5, 1, 8, 9];
        let maximum =
            transformed_sandwich_maximum(&row, transforms.as_slice().try_into().unwrap()).unwrap();
        let mut entries = [0; 81];
        entries[..9].copy_from_slice(&row);
        let mut puzzle = super::super::VariantPuzzle::classic([0; 81]);
        puzzle.rules.push(PuzzleRule::TerrainSandwich {
            cells: (0..9).collect(),
            direction: ClueDirection::East,
            maximum,
            transforms: transforms.clone(),
        });
        let compiled = puzzle.compile().unwrap();
        assert!(compiled.candidates(&entries, &[0; 81]).is_ok());
        let deductions = compiled
            .deductions(&[0; 81], &[0; 81], VariantTechnique::Sandwich)
            .unwrap();
        assert!(!deductions.is_empty());
        for deduction in deductions {
            assert_eq!(deduction.technique, VariantTechnique::Sandwich);
            let crate::VariantEvidence::Constraint {
                rules,
                cells,
                domains,
            } = deduction.evidence
            else {
                panic!("Terrain Sandwich deductions must include constraint evidence");
            };
            assert_eq!(rules, [0]);
            assert_eq!(cells, (0..9).collect::<Vec<_>>());
            assert_eq!(domains.len(), 9);
            for action in deduction.actions {
                let candidate = action.candidate();
                assert_ne!(row[candidate.cell], candidate.digit);
            }
        }
        puzzle.rules[0] = PuzzleRule::TerrainSandwich {
            cells: (0..9).collect(),
            direction: ClueDirection::East,
            maximum: maximum - 1,
            transforms,
        };
        assert!(
            puzzle
                .compile()
                .unwrap()
                .candidates(&entries, &[0; 81])
                .is_err()
        );
    }

    #[cfg(feature = "wasm-api")]
    #[test]
    fn terrain_sandwich_accepts_the_published_d8hp_solution_and_rejects_a_changed_clue() {
        let source: serde_json::Value = serde_json::from_str(include_str!(
            "../../../../tests/fixtures/coach-terrain.json"
        ))
        .unwrap();
        let solution: [u8; 81] = source["source"]["solution"]
            .as_str()
            .unwrap()
            .bytes()
            .map(|digit| digit - b'0')
            .collect::<Vec<_>>()
            .try_into()
            .unwrap();
        let colors: Vec<_> = source["payload"]["givenColours"]
            .as_str()
            .unwrap()
            .split(',')
            .collect();
        assert_eq!(colors.len(), 81);

        let transform_for = |color: &str| match color {
            "0" => TerrainValueTransform {
                multiplier: 1,
                offset: 3,
            },
            "1" => TerrainValueTransform {
                multiplier: 1,
                offset: -3,
            },
            "2" => TerrainValueTransform {
                multiplier: 2,
                offset: 0,
            },
            "" => TerrainValueTransform {
                multiplier: 1,
                offset: 0,
            },
            color => panic!("unexpected Terrain color {color:?}"),
        };
        let clues = source["payload"]["givenConstraints"][0]["segments"]
            .as_array()
            .unwrap();
        assert_eq!(clues.len(), 15);
        let rules: Vec<_> = clues
            .iter()
            .map(|clue| {
                let [x, y]: [f64; 2] = clue["cells"][0]
                    .as_array()
                    .unwrap()
                    .iter()
                    .map(|coordinate| coordinate.as_f64().unwrap())
                    .collect::<Vec<_>>()
                    .try_into()
                    .unwrap();
                let maximum: i16 = clue["parameters"]["text"]
                    .as_str()
                    .unwrap()
                    .parse()
                    .unwrap();
                let (cells, direction) = if x == -0.5 {
                    let row = (y - 0.5) as usize;
                    (
                        (row * 9..row * 9 + 9).collect::<Vec<_>>(),
                        ClueDirection::East,
                    )
                } else {
                    let column = (x - 0.5) as usize;
                    (
                        (0..9).map(|row| row * 9 + column).collect::<Vec<_>>(),
                        ClueDirection::South,
                    )
                };
                let transforms: Vec<_> = cells
                    .iter()
                    .map(|&cell| transform_for(colors[cell]))
                    .collect();
                let row: [u8; 9] = cells
                    .iter()
                    .map(|&cell| solution[cell])
                    .collect::<Vec<_>>()
                    .try_into()
                    .unwrap();
                assert_eq!(
                    transformed_sandwich_maximum(&row, transforms.as_slice().try_into().unwrap()),
                    Some(maximum)
                );
                PuzzleRule::TerrainSandwich {
                    cells,
                    direction,
                    maximum,
                    transforms,
                }
            })
            .collect();

        let mut puzzle = super::super::VariantPuzzle::classic([0; 81]);
        puzzle.rules = rules;
        let ratio_pair = (0..81)
            .find_map(|cell| {
                let row = cell / 9;
                let column = cell % 9;
                let neighbors = [
                    (column < 8).then_some(cell + 1),
                    (row < 8).then_some(cell + 9),
                ];
                neighbors.into_iter().flatten().find_map(|other| {
                    let left = solution[cell];
                    let right = solution[other];
                    (left.max(right) == 2 * left.min(right)).then_some([cell, other])
                })
            })
            .expect("the published solution has an orthogonal 1:2 pair");
        puzzle.rules.push(PuzzleRule::Kropki {
            consecutive: Default::default(),
            ratio_two: super::super::MarkedPairs {
                pairs: vec![ratio_pair],
                negative: false,
            },
        });
        let compiled = puzzle.compile().unwrap();
        assert!(compiled.candidates(&solution, &[0; 81]).is_ok());
        let candidates = compiled.candidates(&[0; 81], &[0; 81]).unwrap();
        assert!(
            solution
                .iter()
                .enumerate()
                .all(|(cell, digit)| { candidates[cell] & (1 << (digit - 1)) != 0 })
        );

        let incompatible_pair = (0..81)
            .find_map(|cell| {
                let row = cell / 9;
                let column = cell % 9;
                let neighbors = [
                    (column < 8).then_some(cell + 1),
                    (row < 8).then_some(cell + 9),
                ];
                neighbors.into_iter().flatten().find_map(|other| {
                    let left = solution[cell];
                    let right = solution[other];
                    (left.max(right) != 2 * left.min(right)).then_some([cell, other])
                })
            })
            .expect("the published solution has an orthogonal non-ratio-two pair");
        let mut terrain_only = puzzle.clone();
        terrain_only.rules.pop();
        assert!(
            terrain_only
                .compile()
                .unwrap()
                .candidates(&solution, &[0; 81])
                .is_ok()
        );
        let mut contradictory = puzzle.clone();
        let Some(PuzzleRule::Kropki { ratio_two, .. }) = contradictory.rules.last_mut() else {
            unreachable!();
        };
        ratio_two.pairs = vec![incompatible_pair];
        assert!(
            contradictory
                .compile()
                .unwrap()
                .candidates(&solution, &[0; 81])
                .is_err()
        );

        let PuzzleRule::TerrainSandwich { maximum, .. } = &mut puzzle.rules[0] else {
            unreachable!();
        };
        *maximum += 1;
        assert!(
            puzzle
                .compile()
                .unwrap()
                .candidates(&solution, &[0; 81])
                .is_err()
        );
    }

    #[test]
    fn terrain_sandwich_rejects_invalid_geometry_transforms_and_bounds() {
        let identity = TerrainValueTransform {
            multiplier: 1,
            offset: 0,
        };
        let transforms = vec![identity; 9];
        let rule = |cells: Vec<usize>, maximum, transforms: Vec<TerrainValueTransform>| {
            PuzzleRule::TerrainSandwich {
                cells,
                direction: ClueDirection::East,
                maximum,
                transforms,
            }
        };
        for invalid in [
            rule((0..8).collect(), 0, transforms.clone()),
            rule((0..9).rev().collect(), 0, transforms.clone()),
            rule((0..9).collect(), -15, transforms.clone()),
            rule((0..9).collect(), 127, transforms.clone()),
            rule(
                (0..9).collect(),
                0,
                vec![
                    TerrainValueTransform {
                        multiplier: 3,
                        offset: 0,
                    };
                    9
                ],
            ),
            rule(
                (0..9).collect(),
                0,
                vec![
                    TerrainValueTransform {
                        multiplier: 2,
                        offset: 3,
                    };
                    9
                ],
            ),
        ] {
            let mut puzzle = super::super::VariantPuzzle::classic([0; 81]);
            puzzle.rules.push(invalid);
            assert!(puzzle.compile().is_err());
        }
    }

    #[cfg(feature = "wasm-api")]
    #[test]
    fn terrain_sandwich_wire_round_trip_preserves_signed_transforms() {
        let rule = PuzzleRule::TerrainSandwich {
            cells: (0..9).collect(),
            direction: ClueDirection::East,
            maximum: -1,
            transforms: vec![
                TerrainValueTransform {
                    multiplier: 1,
                    offset: -3,
                };
                9
            ],
        };
        let wire = serde_json::to_value(&rule).unwrap();
        assert_eq!(wire["type"], "terrain-sandwich");
        assert_eq!(wire["maximum"], -1);
        assert_eq!(wire["transforms"][0]["offset"], -3);
        assert_eq!(serde_json::from_value::<PuzzleRule>(wire).unwrap(), rule);
    }
}
