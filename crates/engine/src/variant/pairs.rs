mod house_support;

use std::{
    collections::{BTreeMap, BTreeSet},
    ops::Range,
    sync::Arc,
};

use super::{
    CompiledVariant, MarkedPairs, Parity, PuzzleRule, VariantDefinitionError, VariantTechnique,
    cell_mask,
};
use crate::{
    CELLS, DIGITS, SizedDotRelation,
    hints::{digit_bit, digits},
};

#[derive(Clone, Copy, Debug)]
pub(super) struct PositiveSum {
    pub rule: usize,
    pub cells: [usize; 2],
    pub total: u8,
    pub xv: bool,
}

#[derive(Clone, Copy, Debug)]
pub(super) enum NudgePairRelation {
    Consecutive,
    RatioTwo,
    MinimumDifference(u8),
}

#[derive(Clone, Copy, Debug)]
pub(super) struct NudgePairConstraint {
    pub cells: [usize; 2],
    pub relation: NudgePairRelation,
}

pub(super) fn positive_sums(rules: &[PuzzleRule]) -> Vec<PositiveSum> {
    let mut sums = Vec::new();
    for (rule, clue) in rules.iter().enumerate() {
        match clue {
            PuzzleRule::AdjacentTotal { cells, sum } => sums.push(PositiveSum {
                rule,
                cells: *cells,
                total: *sum,
                xv: false,
            }),
            PuzzleRule::Xv { five, ten } => {
                for (marks, total) in [(five, 5), (ten, 10)] {
                    sums.extend(marks.pairs.iter().map(|&cells| PositiveSum {
                        rule,
                        cells,
                        total,
                        xv: true,
                    }));
                }
            }
            _ => {}
        }
    }
    sums
}

type Allowed = [u16; 9];
type Relation = fn(u8, u8) -> bool;

#[derive(Clone, Debug)]
pub(crate) struct PairConstraint<const N: usize = 9> {
    pub cells: [usize; 2],
    supports: [[u16; N]; 2],
}

impl<const N: usize> PairConstraint<N> {
    fn new(cells: [usize; 2], forward: [u16; N]) -> Self {
        let mut backward = [0; N];
        for (index, &mask) in forward.iter().enumerate() {
            for digit in digits(mask) {
                backward[usize::from(digit - 1)] |= 1 << index;
            }
        }
        Self {
            cells,
            supports: [forward, backward],
        }
    }

    pub(crate) fn from_relation(
        [first, second]: [usize; 2],
        size: usize,
        relation: impl Fn(u8, u8) -> bool,
    ) -> Self {
        let cells = [first.min(second), first.max(second)];
        let forward = std::array::from_fn(|index| {
            if index >= size {
                return 0;
            }
            let left = index as u8 + 1;
            (1..=size as u8)
                .filter(|&right| {
                    if first < second {
                        relation(left, right)
                    } else {
                        relation(right, left)
                    }
                })
                .fold(0, |mask, right| mask | digit_bit(right))
        });
        Self::new(cells, forward)
    }

    pub fn permits(&self, first: u8, second: u8) -> bool {
        self.supports[0][usize::from(first - 1)] & digit_bit(second) != 0
    }

    pub fn restrict(&self, domains: [u16; 2]) -> [u16; 2] {
        std::array::from_fn(|end| {
            digits(domains[end])
                .filter(|&digit| self.supports[end][usize::from(digit - 1)] & domains[1 - end] != 0)
                .fold(0, |mask, digit| mask | digit_bit(digit))
        })
    }
}

#[derive(Debug)]
pub(super) struct RuleSource {
    pub technique: VariantTechnique,
    pub indices: Vec<usize>,
}

#[derive(Clone, Debug)]
pub(super) struct PairClue {
    pub source: Arc<RuleSource>,
    pub cells: Vec<usize>,
    links: Vec<PairConstraint>,
    pub minimum_step: Option<u8>,
}

impl PairClue {
    pub fn links(&self) -> &[PairConstraint] {
        &self.links
    }

    pub fn binary_relation(&self) -> Option<&PairConstraint> {
        (self.links.len() == 1).then(|| &self.links[0])
    }

    pub fn restrict(&self, domains: &mut [u16; CELLS]) {
        loop {
            let mut changed = false;
            for link in &self.links {
                let prior = link.cells.map(|cell| domains[cell]);
                let supported = link.restrict(prior);
                for (cell, mask) in link.cells.into_iter().zip(supported) {
                    changed |= domains[cell] != mask;
                    domains[cell] = mask;
                }
            }
            if !changed {
                break;
            }
        }
    }
}

#[derive(Clone, Copy, Debug)]
pub(super) struct ParityClue {
    pub rule: usize,
    pub cell: usize,
    pub allowed: u16,
}

#[derive(Clone, Debug)]
pub(super) struct DigitRestrictionClue {
    pub rule: usize,
    pub cell: usize,
    pub allowed: u16,
}

#[derive(Default)]
pub(super) struct PairCompiler {
    clues: Vec<PairClue>,
    kropki: Markers,
    labeled_marked: BTreeMap<(SizedDotRelation, u8), BTreeSet<[usize; 2]>>,
    labeled_negative: BTreeMap<(SizedDotRelation, u8), usize>,
    xv: Markers,
}

#[derive(Default)]
struct Markers {
    marked: BTreeMap<[usize; 2], PositiveMarker>,
    // Generic totals of 5/10 retain their own proof source and exempt this edge
    // from negative XV. They do not create an extra XV deduction.
    exemptions: BTreeSet<[usize; 2]>,
    negative: [bool; 2],
    rule_indices: Vec<usize>,
}

struct PositiveMarker {
    allowed: Allowed,
    rule_indices: Vec<usize>,
}

pub(crate) const KROPKI: [Relation; 2] =
    [|a, b| a.abs_diff(b) == 1, |a, b| a.max(b) == 2 * a.min(b)];
pub(super) const XV: [Relation; 2] = [|a, b| a + b == 5, |a, b| a + b == 10];

impl PairCompiler {
    pub(super) fn exempt_edges(&mut self, xv: &[[usize; 2]], kropki: &[[usize; 2]]) {
        for (markers, edges) in [(&mut self.xv, xv), (&mut self.kropki, kropki)] {
            markers
                .exemptions
                .extend(edges.iter().map(|&[a, b]| [a.min(b), a.max(b)]));
        }
    }

    pub fn compile_rule(
        &mut self,
        puzzle: &mut CompiledVariant,
        index: usize,
        rule: &PuzzleRule,
    ) -> Result<(), VariantDefinitionError> {
        let invalid = VariantDefinitionError::InvalidRule(index);
        let valid_cells = |cells: &[usize], range: std::ops::RangeInclusive<usize>| {
            (range.contains(&cells.len()) && cell_mask(cells).is_some())
                .then_some(())
                .ok_or(invalid)
        };
        let source = |technique| {
            Arc::new(RuleSource {
                technique,
                indices: vec![index],
            })
        };
        match rule {
            PuzzleRule::Parity { cells, parity } => {
                valid_cells(cells, 1..=CELLS)?;
                let allowed = match parity {
                    Parity::Odd => 0b101010101,
                    Parity::Even => 0b010101010,
                };
                for &cell in cells {
                    puzzle.allowed_digits[cell] &= allowed;
                    puzzle.parity_clues.push(ParityClue {
                        rule: index,
                        cell,
                        allowed,
                    });
                }
            }
            PuzzleRule::DigitRestriction { cells, digits, .. } => {
                valid_cells(cells, 1..=CELLS)?;
                if digits.is_empty()
                    || digits.iter().any(|digit| !(1..=9).contains(digit))
                    || digits
                        .iter()
                        .copied()
                        .collect::<std::collections::BTreeSet<_>>()
                        .len()
                        != digits.len()
                {
                    return Err(invalid);
                }
                let allowed = digits
                    .iter()
                    .fold(0, |mask, &digit| mask | digit_bit(digit));
                for &cell in cells {
                    puzzle.allowed_digits[cell] &= allowed;
                    puzzle.digit_restriction_clues.push(DigitRestrictionClue {
                        rule: index,
                        cell,
                        allowed,
                    });
                }
            }
            PuzzleRule::Clone { groups } => {
                let source = source(VariantTechnique::Clone);
                if groups.is_empty() {
                    return Err(invalid);
                }
                for group in groups {
                    valid_cells(group, 2..=CELLS)?;
                    // Equality is transitive. A path connects the group with n−1 links.
                    self.clues.push(path(&source, group, |a, b| a == b));
                }
            }
            PuzzleRule::AntiKnight {} | PuzzleRule::AntiKing {} => {
                let knight = matches!(rule, PuzzleRule::AntiKnight {});
                let source = source(if knight {
                    VariantTechnique::AntiKnight
                } else {
                    VariantTechnique::AntiKing
                });
                for [a, b] in geometric_pairs(|row, col| {
                    if knight {
                        row.max(col) == 2 && row.min(col) == 1
                    } else {
                        row == 1 && col == 1
                    }
                }) {
                    puzzle.peers[a] |= 1 << b;
                    puzzle.peers[b] |= 1 << a;
                    self.clues.push(pair(&source, [a, b], |a, b| a != b));
                }
            }
            PuzzleRule::NonConsecutive { except } => {
                let source = source(VariantTechnique::NonConsecutive);
                let mut excluded = BTreeSet::new();
                for cells in except {
                    valid_cells(cells, 2..=2)?;
                    let [a, b] = *cells;
                    if a.abs_diff(b) != 9 && !(a / 9 == b / 9 && a.abs_diff(b) == 1) {
                        return Err(invalid);
                    }
                    excluded.insert([a.min(b), a.max(b)]);
                }
                for cells in orthogonal_pairs() {
                    if excluded.contains(&cells) {
                        continue;
                    }
                    self.clues
                        .push(pair(&source, cells, |a, b| a.abs_diff(b) != 1));
                }
            }
            PuzzleRule::KnightPairRelations { pairs } => {
                if pairs.is_empty() || pairs.len() > 224 {
                    return Err(invalid);
                }
                let source = source(VariantTechnique::KnightPairRelations);
                let mut seen = BTreeSet::new();
                for &[a, b] in pairs {
                    if a >= CELLS || b >= CELLS || a == b {
                        return Err(invalid);
                    }
                    let row = (a / 9).abs_diff(b / 9);
                    let column = (a % 9).abs_diff(b % 9);
                    if !((row == 1 && column == 2) || (row == 2 && column == 1))
                        || !seen.insert([a.min(b), a.max(b)])
                    {
                        return Err(invalid);
                    }
                    self.clues.push(pair(&source, [a, b], |left, right| {
                        left == right
                            || left.abs_diff(right) == 1
                            || left + right == 10
                            || left.max(right) == 2 * left.min(right)
                    }));
                }
            }
            PuzzleRule::DistantNeighbors { marked_cells } => {
                valid_cells(marked_cells, 9..=9)?;
                let mut identities = [None; 9];
                for &cell in marked_cells {
                    let box_index = (cell / 27) * 3 + cell % 9 / 3;
                    if identities[box_index].replace(cell).is_some() {
                        return Err(invalid);
                    }
                }
                if identities.iter().any(Option::is_none) {
                    return Err(invalid);
                }
                let source = source(VariantTechnique::NonConsecutive);
                let mut add = |first: usize, second: usize, within_one: bool| {
                    self.clues.push(pair(&source, [first, second], move |a, b| {
                        if within_one {
                            a.abs_diff(b) > 1
                        } else {
                            a.abs_diff(b) != 1
                        }
                    }));
                };
                for box_row in 0usize..3 {
                    for box_column in 0usize..3 {
                        let identity = identities[box_row * 3 + box_column].unwrap();
                        let row = identity / 9;
                        let column = identity % 9;
                        for neighbor in [
                            (row > 0).then(|| identity - 9),
                            (row < 8).then(|| identity + 9),
                            (column > 0).then(|| identity - 1),
                            (column < 8).then(|| identity + 1),
                        ]
                        .into_iter()
                        .flatten()
                        {
                            add(identity, neighbor, false);
                        }
                        if box_column < 2 {
                            let other = identities[box_row * 3 + box_column + 1].unwrap();
                            add(identity, other, false);
                            for row in 0..3 {
                                add(27 * box_row + 3 * box_column + row * 9 + 2, other, true);
                                add(
                                    27 * box_row + 3 * (box_column + 1) + row * 9,
                                    identity,
                                    true,
                                );
                            }
                        }
                        if box_row < 2 {
                            let other = identities[(box_row + 1) * 3 + box_column].unwrap();
                            add(identity, other, false);
                            for column in 0..3 {
                                add(27 * box_row + 3 * box_column + 18 + column, other, true);
                                add(27 * (box_row + 1) + 3 * box_column + column, identity, true);
                            }
                        }
                    }
                }
            }
            PuzzleRule::Inequality { less, greater } => {
                let source = source(VariantTechnique::Inequality);
                let cells = [*less, *greater];
                valid_cells(&cells, 2..=2)?;
                self.clues.push(pair(&source, cells, |a, b| a < b));
            }
            PuzzleRule::Minimum {
                cells,
                ignore_marked_neighbors,
            }
            | PuzzleRule::Maximum {
                cells,
                ignore_marked_neighbors,
            } => {
                let source = source(VariantTechnique::Inequality);
                let marked = cell_mask(cells).filter(|&mask| mask != 0).ok_or(invalid)?;
                let minimum = matches!(rule, PuzzleRule::Minimum { .. });
                for [a, b] in orthogonal_pairs() {
                    let a_marked = marked & (1u128 << a) != 0;
                    let b_marked = marked & (1u128 << b) != 0;
                    if a_marked && (!*ignore_marked_neighbors || !b_marked) {
                        self.clues.push(pair(
                            &source,
                            if minimum { [a, b] } else { [b, a] },
                            |a, b| a < b,
                        ));
                    }
                    if b_marked && (!*ignore_marked_neighbors || !a_marked) {
                        self.clues.push(pair(
                            &source,
                            if minimum { [b, a] } else { [a, b] },
                            |a, b| a < b,
                        ));
                    }
                }
            }
            PuzzleRule::Kropki {
                consecutive,
                ratio_two,
            } => {
                if puzzle.nudges {
                    if consecutive.negative || ratio_two.negative {
                        return Err(invalid);
                    }
                    let mut seen = BTreeSet::new();
                    for (marked, relation) in [
                        (consecutive, NudgePairRelation::Consecutive),
                        (ratio_two, NudgePairRelation::RatioTwo),
                    ] {
                        for &[first, second] in &marked.pairs {
                            if first >= CELLS
                                || second >= CELLS
                                || first.abs_diff(second) != 9
                                    && !(first / 9 == second / 9 && first.abs_diff(second) == 1)
                            {
                                return Err(invalid);
                            }
                            let cells = [first.min(second), first.max(second)];
                            if !seen.insert(cells) {
                                return Err(invalid);
                            }
                            puzzle
                                .nudge_pairs
                                .push(NudgePairConstraint { cells, relation });
                        }
                    }
                } else {
                    add_markers(
                        &mut self.kropki,
                        index,
                        [consecutive, ratio_two],
                        KROPKI,
                        invalid,
                    )?;
                }
            }
            PuzzleRule::KropkiCompleteness { pairs } => {
                if pairs.is_empty() || pairs.len() > 144 {
                    return Err(invalid);
                }
                let mut seen = BTreeSet::new();
                for &[first, second] in pairs {
                    let cells = [first, second];
                    valid_cells(&cells, 2..=2)?;
                    if first.abs_diff(second) != 9
                        && !(first / 9 == second / 9 && first.abs_diff(second) == 1)
                    {
                        return Err(invalid);
                    }
                    let edge = [first.min(second), first.max(second)];
                    if !seen.insert(edge) {
                        return Err(invalid);
                    }
                }
                let source = source(VariantTechnique::Kropki);
                for &[first, second] in pairs {
                    self.clues.push(pair(
                        &source,
                        [first.min(second), first.max(second)],
                        |a, b| a.abs_diff(b) != 1 && a.max(b) != 2 * a.min(b),
                    ));
                }
            }
            PuzzleRule::AntiKropki { pairs } => {
                if pairs.is_empty() || pairs.len() > 144 {
                    return Err(invalid);
                }
                let source = source(VariantTechnique::Kropki);
                let mut seen = BTreeSet::new();
                for &[a, b] in pairs {
                    let cells = [a, b];
                    valid_cells(&cells, 2..=2)?;
                    if a.abs_diff(b) != 9 && !(a / 9 == b / 9 && a.abs_diff(b) == 1) {
                        return Err(invalid);
                    }
                    let edge = [a.min(b), a.max(b)];
                    if !seen.insert(edge) {
                        return Err(invalid);
                    }
                    self.clues
                        .push(pair(&source, edge, |left, right| left.abs_diff(right) != 1));
                }
            }
            PuzzleRule::LabeledDots {
                relation,
                marks,
                negative,
            } => {
                let source = source(VariantTechnique::Kropki);
                if marks.len() > 144 || marks.is_empty() && !negative {
                    return Err(invalid);
                }
                let ratio = *relation == SizedDotRelation::Ratio;
                for mark in marks {
                    let [a, b] = mark.cells;
                    valid_cells(&mark.cells, 2..=2)?;
                    if !(a.abs_diff(b) == 9 || a / 9 == b / 9 && a.abs_diff(b) == 1)
                        || !(if ratio { 2..=9 } else { 1..=8 }).contains(&mark.value)
                    {
                        return Err(invalid);
                    }
                    let cells = [a.min(b), a.max(b)];
                    self.labeled_marked
                        .entry((*relation, mark.value))
                        .or_default()
                        .insert(cells);
                    self.clues.push(pair(&source, cells, |x, y| {
                        if ratio {
                            u16::from(x.max(y)) == u16::from(mark.value) * u16::from(x.min(y))
                        } else {
                            x.abs_diff(y) == mark.value
                        }
                    }));
                }
                if *negative {
                    let default_value = if ratio { 2 } else { 1 };
                    self.labeled_negative
                        .entry((*relation, default_value))
                        .or_insert(index);
                }
            }
            PuzzleRule::Xv { five, ten } => {
                add_markers(&mut self.xv, index, [five, ten], XV, invalid)?;
            }
            PuzzleRule::AdjacentTotal { cells, sum } => {
                let source = source(VariantTechnique::AdjacentTotal);
                valid_cells(cells, 2..=2)?;
                let [a, b] = *cells;
                if !(3..=17).contains(sum)
                    || a.abs_diff(b) != 9 && !(a / 9 == b / 9 && a.abs_diff(b) == 1)
                {
                    return Err(invalid);
                }
                if matches!(sum, 5 | 10) {
                    self.xv.exemptions.insert([a.min(b), a.max(b)]);
                }
                // Edge-sharing cells share a row or column, so two equal
                // digits cannot support each other even for an even total.
                self.clues
                    .push(pair(&source, *cells, |a, b| a != b && a + b == *sum));
            }
            PuzzleRule::Thermometer { cells } => {
                let source = source(VariantTechnique::Thermometer);
                valid_cells(cells, 2..=9)?;
                self.clues.push(thermometer_path(&source, cells, 1));
            }
            PuzzleRule::SlowThermometer { cells } => {
                let source = source(VariantTechnique::SlowThermometer);
                valid_cells(cells, 2..=CELLS)?;
                self.clues.push(path(&source, cells, |a, b| a <= b));
            }
            PuzzleRule::FastThermometer { cells, min_step } => {
                let source = source(VariantTechnique::Thermometer);
                valid_cells(cells, 2..=CELLS)?;
                if !(2..=3).contains(min_step) || cells.len() > 8 / usize::from(*min_step) + 1 {
                    return Err(invalid);
                }
                self.clues.push(thermometer_path(&source, cells, *min_step));
            }
            PuzzleRule::Palindrome { cells, segments } => {
                let source = source(VariantTechnique::Palindrome);
                valid_cells(cells, 2..=CELLS)?;
                if !super::drawing_paths_cover(cells, segments) {
                    return Err(invalid);
                }
                let links = cells
                    .iter()
                    .zip(cells.iter().rev())
                    .take(cells.len() / 2)
                    .map(|(&a, &b)| link([a, b], |a, b| a == b))
                    .collect();
                self.clues.push(PairClue {
                    source,
                    cells: cells.clone(),
                    links,
                    minimum_step: None,
                });
            }
            PuzzleRule::Whispers {
                cells,
                min_difference,
            } => {
                let source = source(VariantTechnique::Whispers);
                if !(2..=CELLS + 1).contains(&cells.len())
                    || cells.iter().any(|&cell| cell >= CELLS)
                    || cells.windows(2).any(|pair| pair[0] == pair[1])
                {
                    return Err(invalid);
                }
                if !(1..=8).contains(min_difference) {
                    return Err(invalid);
                }
                if puzzle.nudges {
                    puzzle
                        .nudge_pairs
                        .extend(cells.windows(2).map(|pair| NudgePairConstraint {
                            cells: [pair[0].min(pair[1]), pair[0].max(pair[1])],
                            relation: NudgePairRelation::MinimumDifference(*min_difference),
                        }));
                } else {
                    self.clues.push(path(&source, cells, |a, b| {
                        a.abs_diff(b) >= *min_difference
                    }));
                }
            }
            PuzzleRule::SameParityLine { cells } | PuzzleRule::ParityLine { cells } => {
                let same_parity = matches!(rule, PuzzleRule::SameParityLine { .. });
                let technique = if same_parity {
                    VariantTechnique::SameParityLine
                } else {
                    VariantTechnique::ParityLine
                };
                let source = source(technique);
                if !(2..=CELLS + 1).contains(&cells.len())
                    || cells.iter().any(|&cell| cell >= CELLS)
                    || cells.windows(2).any(|pair| pair[0] == pair[1])
                {
                    return Err(invalid);
                }
                self.clues
                    .push(path(&source, cells, |a, b| (a % 2 == b % 2) == same_parity));
            }
            _ => unreachable!("other constraints compile separately"),
        }
        Ok(())
    }

    pub fn finish(mut self, puzzle: &mut CompiledVariant) {
        puzzle.kropki_marks = finish_markers(
            &mut self.clues,
            self.kropki,
            VariantTechnique::Kropki,
            KROPKI,
        );
        finish_markers(&mut self.clues, self.xv, VariantTechnique::Xv, XV);
        for ((relation, value), index) in std::mem::take(&mut self.labeled_negative) {
            let marked = self
                .labeled_marked
                .get(&(relation, value))
                .cloned()
                .unwrap_or_default();
            let source = Arc::new(RuleSource {
                technique: VariantTechnique::Kropki,
                indices: vec![index],
            });
            let ratio = relation == SizedDotRelation::Ratio;
            for cells in orthogonal_pairs().filter(|edge| !marked.contains(edge)) {
                self.clues.push(pair(&source, cells, |a, b| {
                    let matches = if ratio {
                        u16::from(a.max(b)) == u16::from(value) * u16::from(a.min(b))
                    } else {
                        a.abs_diff(b) == value
                    };
                    a != b && !matches
                }));
            }
        }
        let mut allowed = BTreeMap::<_, Allowed>::new();
        for clue in &self.clues {
            // The chess rules already contribute to the exact solver's peer table.
            if matches!(
                clue.source.technique,
                VariantTechnique::AntiKnight | VariantTechnique::AntiKing
            ) {
                continue;
            }
            for link in &clue.links {
                for (mask, other) in allowed
                    .entry(link.cells)
                    .or_insert([DIGITS; 9])
                    .iter_mut()
                    .zip(link.supports[0])
                {
                    *mask &= other;
                }
            }
        }
        puzzle.pairs = allowed
            .into_iter()
            .map(|(cells, mut forward)| {
                let [first, second] = cells;
                if (puzzle.peers[first] >> second) & 1 != 0 {
                    for (index, mask) in forward.iter_mut().enumerate() {
                        *mask &= !(1 << index);
                    }
                }
                PairConstraint::new(cells, forward)
            })
            .collect();
        for (index, clue) in self.clues.iter().enumerate() {
            for &cell in &clue.cells {
                puzzle.pair_clue_memberships[cell].push(index);
            }
        }
        puzzle.pair_clues = self.clues;
    }
}

fn add_markers(
    markers: &mut Markers,
    rule_index: usize,
    rules: [&MarkedPairs; 2],
    relations: [Relation; 2],
    invalid: VariantDefinitionError,
) -> Result<(), VariantDefinitionError> {
    markers.rule_indices.push(rule_index);
    for (kind, rule) in rules.into_iter().enumerate() {
        markers.negative[kind] |= rule.negative;
        for &[first, second] in &rule.pairs {
            if first >= CELLS
                || second >= CELLS
                || first.abs_diff(second) != 9
                    && !(first / 9 == second / 9 && first.abs_diff(second) == 1)
            {
                return Err(invalid);
            }
            let link = link([first, second], relations[kind]);
            let positive = markers
                .marked
                .entry(link.cells)
                .or_insert_with(|| PositiveMarker {
                    allowed: [DIGITS; 9],
                    rule_indices: Vec::new(),
                });
            if positive.rule_indices.last() != Some(&rule_index) {
                positive.rule_indices.push(rule_index);
            }
            for (allowed, other) in positive.allowed.iter_mut().zip(link.supports[0]) {
                *allowed &= other;
            }
        }
    }
    Ok(())
}

fn finish_markers(
    clues: &mut Vec<PairClue>,
    markers: Markers,
    technique: VariantTechnique,
    relations: [Relation; 2],
) -> Range<usize> {
    if markers.negative.into_iter().any(|active| active) {
        let source = Arc::new(RuleSource {
            technique,
            indices: markers.rule_indices,
        });
        for cells in orthogonal_pairs()
            .filter(|pair| !markers.marked.contains_key(pair) && !markers.exemptions.contains(pair))
        {
            clues.push(pair(&source, cells, |a, b| {
                markers
                    .negative
                    .into_iter()
                    .zip(relations)
                    .all(|(active, relation)| !active || !relation(a, b))
            }));
        }
    }
    let start = clues.len();
    for (cells, marker) in markers.marked {
        let source = Arc::new(RuleSource {
            technique,
            indices: marker.rule_indices,
        });
        clues.push(PairClue {
            source,
            cells: cells.to_vec(),
            links: vec![PairConstraint::new(cells, marker.allowed)],
            minimum_step: None,
        });
    }
    start..clues.len()
}

fn pair(
    source: &Arc<RuleSource>,
    cells: [usize; 2],
    relation: impl Fn(u8, u8) -> bool,
) -> PairClue {
    PairClue {
        source: Arc::clone(source),
        cells: cells.to_vec(),
        links: vec![link(cells, relation)],
        minimum_step: None,
    }
}

fn path(source: &Arc<RuleSource>, cells: &[usize], relation: impl Fn(u8, u8) -> bool) -> PairClue {
    let links = cells
        .windows(2)
        .map(|pair| link([pair[0], pair[1]], &relation))
        .collect();
    PairClue {
        source: Arc::clone(source),
        // A walk may revisit a cell. Keep every edge, with one domain and
        // assignment variable per distinct cell.
        cells: cells.iter().copied().fold(Vec::new(), |mut scope, cell| {
            if !scope.contains(&cell) {
                scope.push(cell);
            }
            scope
        }),
        links,
        minimum_step: None,
    }
}

fn thermometer_path(source: &Arc<RuleSource>, cells: &[usize], minimum_step: u8) -> PairClue {
    let links = cells
        .windows(2)
        .map(|pair| {
            link([pair[0], pair[1]], |a, b| {
                u16::from(a) + u16::from(minimum_step) <= u16::from(b)
            })
        })
        .collect();
    PairClue {
        source: Arc::clone(source),
        cells: cells.to_vec(),
        links,
        minimum_step: Some(minimum_step),
    }
}

fn link([first, second]: [usize; 2], relation: impl Fn(u8, u8) -> bool) -> PairConstraint {
    PairConstraint::from_relation([first, second], 9, relation)
}

pub(super) fn orthogonal_pairs() -> impl Iterator<Item = [usize; 2]> {
    geometric_pairs(|rows, columns| rows + columns == 1)
}

fn geometric_pairs(
    matches: impl Fn(usize, usize) -> bool + Copy,
) -> impl Iterator<Item = [usize; 2]> {
    (0..CELLS).flat_map(move |first| {
        (first + 1..CELLS).filter_map(move |second| {
            matches(
                (first / 9).abs_diff(second / 9),
                (first % 9).abs_diff(second % 9),
            )
            .then_some([first, second])
        })
    })
}

#[cfg(test)]
mod distant_neighbors_tests {
    use super::super::{PuzzleRule, VariantPuzzle};
    use crate::CELLS;

    fn clue_for(puzzle: &crate::variant::CompiledVariant, cells: [usize; 2]) -> &super::PairClue {
        puzzle
            .pair_clues
            .iter()
            .find(|clue| clue.cells == cells || clue.cells == [cells[1], cells[0]])
            .unwrap_or_else(|| {
                panic!(
                    "missing {cells:?} in {:?}",
                    puzzle
                        .pair_clues
                        .iter()
                        .map(|clue| &clue.cells)
                        .collect::<Vec<_>>()
                )
            })
    }

    #[test]
    fn box_identity_rules_cover_markers_and_both_sides_of_each_border() {
        let puzzle = VariantPuzzle {
            version: 1,
            extended_logic: false,
            logic_version: None,
            givens: [0; CELLS],
            regions: super::super::RegionLayout::Boxes,
            rules: vec![PuzzleRule::DistantNeighbors {
                marked_cells: vec![0, 4, 8, 36, 40, 44, 72, 76, 80],
            }],
        }
        .compile()
        .unwrap();

        let marker_neighbor = clue_for(&puzzle, [0, 1]).binary_relation().unwrap();
        assert!(!marker_neighbor.permits(3, 4));
        assert!(marker_neighbor.permits(3, 5));

        let adjacent_identities = clue_for(&puzzle, [0, 4]).binary_relation().unwrap();
        assert!(!adjacent_identities.permits(3, 4));
        assert!(adjacent_identities.permits(3, 5));

        let left_face_to_neighbor = clue_for(&puzzle, [2, 4]).binary_relation().unwrap();
        assert!(!left_face_to_neighbor.permits(4, 3));
        assert!(left_face_to_neighbor.permits(4, 6));

        let right_face_to_neighbor = clue_for(&puzzle, [0, 3]).binary_relation().unwrap();
        assert!(!right_face_to_neighbor.permits(3, 3));
        assert!(!right_face_to_neighbor.permits(3, 4));
        assert!(right_face_to_neighbor.permits(3, 5));
    }
}

#[cfg(test)]
mod anti_kropki_tests {
    use super::super::{PuzzleRule, VariantDefinitionError, VariantPuzzle};
    use crate::CELLS;

    #[test]
    fn red_dots_forbid_consecutive_digits_on_marked_edges() {
        let mut puzzle = VariantPuzzle::classic([0; CELLS]);
        puzzle.rules.push(PuzzleRule::AntiKropki {
            pairs: vec![[0, 1], [10, 11]],
        });
        let compiled = puzzle.compile().unwrap();
        let clue = compiled
            .pair_clues
            .iter()
            .find(|clue| clue.cells == [0, 1])
            .unwrap();
        let relation = clue.binary_relation().unwrap();
        assert!(!relation.permits(3, 4));
        assert!(relation.permits(3, 5));
    }

    #[test]
    fn red_dots_reject_duplicate_or_non_adjacent_edges() {
        for pairs in [vec![[0, 1], [1, 0]], vec![[0, 10]]] {
            let mut puzzle = VariantPuzzle::classic([0; CELLS]);
            puzzle.rules.push(PuzzleRule::AntiKropki { pairs });
            assert!(matches!(
                puzzle.compile(),
                Err(VariantDefinitionError::InvalidRule(0))
            ));
        }
    }
}

