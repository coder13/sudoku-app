//! Validate puzzle definitions and compile shared topology and rule data.

use std::sync::OnceLock;

use super::{
    AqreConstraint, ColoredGroupsConstraint, CompiledConditionalNeighbor, CompiledKropkiCounter,
    CompiledMagicSquare, CountingCirclesConstraint, CompiledNeighborMatch, CompiledRowIndexer, CompiledSandwichRegion,
    CompiledUnknownCageSums, CompiledVariant, KurodokoConstraint, LetteredQuadruples,
    LineConstraint, PuzzleRule, Quadruple, RegionLayout, VARIANT_FORMAT_VERSION,
    VariantDefinitionError, VariantHouse, VariantHouseKind, VariantPuzzle, cell_mask, cells_in,
    lines::{TerrainSandwichCache, compile_line_sums},
    pairs::{PairCompiler, positive_sums},
};
use crate::{CELLS, DIGITS};

#[derive(Clone, Copy, PartialEq, Eq)]
enum ValueModifier {
    Doubler,
    Halver,
    Nudge,
}

impl VariantPuzzle {
    /// Validate the definition and precompute the topology and constraint data.
    ///
    /// The compiled puzzle can analyze multiple positions with the same givens and rules.
    pub fn compile(&self) -> Result<CompiledVariant, VariantDefinitionError> {
        self.compile_with_regions(true)
    }

    pub(super) fn compile_with_regions(
        &self,
        enforce_regions: bool,
    ) -> Result<CompiledVariant, VariantDefinitionError> {
        self.compile_with_marker_exemptions(enforce_regions, &[], &[])
    }

    // Preserve originally marked edges when relaxing a layer of V/X marks or
    // Kropki dots, so its removal cannot strengthen a surviving negative rule.
    pub(super) fn compile_with_marker_exemptions(
        &self,
        enforce_regions: bool,
        xv_exemptions: &[[usize; 2]],
        kropki_exemptions: &[[usize; 2]],
    ) -> Result<CompiledVariant, VariantDefinitionError> {
        if self.version != VARIANT_FORMAT_VERSION {
            return Err(VariantDefinitionError::UnsupportedVersion(self.version));
        }
        if let Some(version) = self.logic_version
            && version != super::REGION_LOGIC_VERSION
        {
            return Err(VariantDefinitionError::UnsupportedVersion(version));
        }
        if let Some(cell) = self.givens.iter().position(|&digit| digit > 9) {
            return Err(VariantDefinitionError::InvalidGiven(cell));
        }

        let mut compiled = CompiledVariant {
            extended_logic: self.extended_logic || self.logic_version.is_some(),
            region_logic: self.logic_version.is_some(),
            givens: self.givens,
            classic_boxes: matches!(self.regions, RegionLayout::Boxes),
            houses: Vec::new(),
            house_masks: Vec::new(),
            search_houses: Vec::new(),
            memberships: std::array::from_fn(|_| Vec::new()),
            peers: [0; CELLS],
            search_degree: [0; CELLS],
            cages: Vec::new(),
            doubler_houses: Vec::new(),
            halvers: false,
            nudges: self
                .rules
                .iter()
                .any(|rule| matches!(rule, PuzzleRule::Nudges {})),
            value_distincts: Vec::new(),
            nudge_pairs: Vec::new(),
            zippers: Vec::new(),
            cage_house_sums: OnceLock::new(),
            rule_proofs: OnceLock::new(),
            allowed_digits: [DIGITS; CELLS],
            pairs: Vec::new(),
            kropki_counters: Vec::new(),
            lines: Vec::new(),
            sandwich_regions: Vec::new(),
            modular_sums: Vec::new(),
            group_sum_houses: Vec::new(),
            group_sum_phases: Vec::new(),
            disjoint_group_sums: Vec::new(),
            group_sum_chains: Vec::new(),
            quadruples: Vec::new(),
            lettered_quadruples: None,
            neighbor_matches: Vec::new(),
            conditional_neighbors: Vec::new(),
            magic_squares: Vec::new(),
            unknown_cage_sums: Vec::new(),
            row_indexers: Vec::new(),
            global_entropy: None,
            global_entropy_groups: [0b000000111, 0b000111000, 0b111000000],
            entropy_window_groups: Vec::new(),
            aqre_rules: Vec::new(),
            kurodoko: None,
            colored_groups: None,
            pair_clues: Vec::new(),
            positive_sums: Vec::new(),
            pair_clue_memberships: std::array::from_fn(|_| Vec::new()),
            parity_clues: Vec::new(),
            digit_restriction_clues: Vec::new(),
            counting_circles: Vec::new(),
            extra_rule_cells: 0,
            kropki_marks: 0..0,
        };

        for i in 0..9 {
            compiled.add_house(
                VariantHouseKind::Row(i),
                std::array::from_fn(|column| 9 * i + column),
            )?;
        }
        for i in 0..9 {
            compiled.add_house(
                VariantHouseKind::Column(i),
                std::array::from_fn(|row| 9 * row + i),
            )?;
        }
        compiled.add_regions(&self.regions)?;
        let primary_house_count = compiled.houses.len();
        if !enforce_regions {
            // Keep the region geometry for Region Sum lines and remove only
            // the all-different rule, for uniqueness comparisons in generation.
            compiled.peers = [0; CELLS];
            for i in 0..18 {
                compiled.add_peers(compiled.house_masks[i]);
            }
        }
        let mut occupied_cages = 0;
        let mut occupied_alternative_cages = 0;
        let mut pairs = PairCompiler::default();
        let mut terrain_sandwich_cache = TerrainSandwichCache::new();
        let mut value_modifier_rule: Option<(usize, ValueModifier)> = None;
        let doubler_weighted_cages = self
            .rules
            .iter()
            .any(|rule| matches!(rule, PuzzleRule::Doublers {}));
        pairs.exempt_edges(xv_exemptions, kropki_exemptions);
        for (index, rule) in self.rules.iter().enumerate() {
            match rule {
                PuzzleRule::Diagonal { diagonal } => {
                    let cells = diagonal.cells();
                    if compiled.nudges {
                        compiled.value_distincts.push(cells.to_vec());
                    } else {
                        compiled.add_house(VariantHouseKind::Diagonal(*diagonal), cells)?;
                    }
                }
                PuzzleRule::ExtraHouse { cells } => {
                    let house = VariantHouseKind::Extra(index);
                    let cells = cells
                        .as_slice()
                        .try_into()
                        .map_err(|_| VariantDefinitionError::InvalidHouse(house))?;
                    compiled.add_house(house, cells)?;
                }
                PuzzleRule::KillerCages {
                    cages,
                    cover_grid,
                    allow_repeats,
                } => {
                    for (cage_index, cage) in cages.iter().enumerate() {
                        compiled.add_cage(
                            cage,
                            index,
                            cage_index,
                            &mut occupied_cages,
                            *allow_repeats,
                            doubler_weighted_cages,
                        )?;
                    }
                    if *cover_grid
                        && cages.iter().map(|cage| cage.cells.len()).sum::<usize>() != CELLS
                    {
                        return Err(VariantDefinitionError::IncompleteCages);
                    }
                }
                PuzzleRule::Doublers {} => {
                    if value_modifier_rule
                        .replace((index, ValueModifier::Doubler))
                        .is_some()
                    {
                        return Err(VariantDefinitionError::InvalidRule(index));
                    }
                }
                PuzzleRule::Halvers {} => {
                    if value_modifier_rule
                        .replace((index, ValueModifier::Halver))
                        .is_some()
                    {
                        return Err(VariantDefinitionError::InvalidRule(index));
                    }
                }
                PuzzleRule::Nudges {} => {
                    if value_modifier_rule
                        .replace((index, ValueModifier::Nudge))
                        .is_some()
                    {
                        return Err(VariantDefinitionError::InvalidRule(index));
                    }
                }
                PuzzleRule::ValueDistinct { clue_type, cells } => {
                    if !compiled.nudges
                        || !matches!(
                            clue_type.as_str(),
                            "whispers" | "white-dots" | "black-dots" | "cages"
                        )
                        || !(2..=10).contains(&cells.len())
                        || cell_mask(cells).is_none()
                    {
                        return Err(VariantDefinitionError::InvalidRule(index));
                    }
                    compiled.value_distincts.push(cells.clone());
                }
                PuzzleRule::DistinctCells { cells, .. } if compiled.nudges => {
                    if !(1..=9).contains(&cells.len()) || cell_mask(cells).is_none() {
                        return Err(VariantDefinitionError::InvalidRule(index));
                    }
                    compiled.value_distincts.push(cells.clone());
                }
                PuzzleRule::Zipper { cells } => {
                    if cells.len() < 3 || cells.len() > CELLS || cell_mask(cells).is_none() {
                        return Err(VariantDefinitionError::InvalidRule(index));
                    }
                    compiled.zippers.push(cells.clone());
                }
                PuzzleRule::KillerNonogram {
                    rows,
                    columns,
                    cell_values,
                    shaded_cells,
                } => {
                    let cages =
                        super::killer_nonogram::compile(rows, columns, cell_values, shaded_cells)
                            .map_err(|_| VariantDefinitionError::InvalidRule(index))?;
                    for (cage_index, cage) in cages.iter().enumerate() {
                        compiled.add_cage(
                            cage,
                            index,
                            cage_index,
                            &mut occupied_cages,
                            false,
                            false,
                        )?;
                    }
                }
                PuzzleRule::AlternativeCages { cages } => {
                    for (cage_index, cage) in cages.iter().enumerate() {
                        let line = LineConstraint::compile_alternative_cage(
                            &mut compiled,
                            index,
                            cage_index,
                            cage,
                            &mut occupied_alternative_cages,
                        )?;
                        compiled.lines.push(line);
                    }
                }
                PuzzleRule::RowIndexer { cells } => {
                    compiled
                        .row_indexers
                        .push(CompiledRowIndexer::compile(index, cells)?);
                }
                PuzzleRule::Elevator { cells, direction } => {
                    compiled
                        .lines
                        .extend(LineConstraint::compile_elevator_rule(index, cells, *direction)?);
                }
                PuzzleRule::GlobalEntropy { groups } => {
                    let groups = if groups.is_empty() {
                        [0b000000111, 0b000111000, 0b111000000]
                    } else {
                        let mut masks = [0u16; 3];
                        let mut seen = 0u16;
                        if groups.len() != 3 {
                            return Err(VariantDefinitionError::InvalidRule(index));
                        }
                        for (group, digits) in groups.iter().enumerate() {
                            if digits.is_empty() {
                                return Err(VariantDefinitionError::InvalidRule(index));
                            }
                            for &digit in digits {
                                if !(1..=9).contains(&digit) || seen & (1 << (digit - 1)) != 0 {
                                    return Err(VariantDefinitionError::InvalidRule(index));
                                }
                                let bit = 1 << (digit - 1);
                                seen |= bit;
                                masks[group] |= bit;
                            }
                        }
                        if seen != 0b111111111 {
                            return Err(VariantDefinitionError::InvalidRule(index));
                        }
                        let mut canonical_masks = masks;
                        canonical_masks.sort_unstable();
                        if canonical_masks != [0b000000111, 0b000111000, 0b111000000] {
                            return Err(VariantDefinitionError::InvalidRule(index));
                        }
                        masks
                    };
                    compiled.global_entropy_groups = groups;
                    compiled.global_entropy.get_or_insert(index);
                }
                PuzzleRule::EntropyWindowGroup { cells, group } => {
                    let [top_left, top_right, bottom_left, bottom_right] = *cells;
                    if top_left >= 72
                        || top_left % 9 >= 8
                        || top_right != top_left + 1
                        || bottom_left != top_left + 9
                        || bottom_right != top_left + 10
                    {
                        return Err(VariantDefinitionError::InvalidRule(index));
                    }
                    compiled.entropy_window_groups.push((index, *cells, *group));
                }
                PuzzleRule::DigitOrder { .. } | PuzzleRule::ForbiddenEntropicConnection { .. } => {
                    let line = LineConstraint::compile(
                        &mut compiled,
                        index,
                        rule,
                        enforce_regions,
                        &mut terrain_sandwich_cache,
                    )?;
                    compiled.lines.push(line);
                }
                PuzzleRule::SandwichRegion { cells, clues } => {
                    compiled.sandwich_regions.push(
                        CompiledSandwichRegion::compile(cells, clues)
                            .map_err(|_| VariantDefinitionError::InvalidRule(index))?,
                    );
                }
                PuzzleRule::AmbiguousLines { lines } => {
                    if lines.is_empty() {
                        return Err(VariantDefinitionError::InvalidRule(index));
                    }
                    for line in lines {
                        let compiled_line =
                            LineConstraint::compile_ambiguous(&compiled, index, line)?;
                        compiled.lines.push(compiled_line);
                    }
                }
                PuzzleRule::Aqre {
                    kind,
                    regions,
                    given_shades,
                } => {
                    if compiled.aqre_rules.len() > 0 {
                        return Err(VariantDefinitionError::InvalidRule(index));
                    }
                    let aqre = AqreConstraint::compile(*kind, regions, given_shades)
                        .map_err(|_| VariantDefinitionError::InvalidRule(index))?;
                    compiled.aqre_rules.push(aqre);
                }
                PuzzleRule::Kurodoko { clue_cells } => {
                    if compiled.kurodoko.is_some() {
                        return Err(VariantDefinitionError::InvalidRule(index));
                    }
                    compiled.kurodoko = Some(
                        KurodokoConstraint::compile(clue_cells, &self.givens)
                            .map_err(|_| VariantDefinitionError::InvalidRule(index))?,
                    );
                }
                PuzzleRule::ColoredGroups { clue_cells } => {
                    if compiled.colored_groups.is_some() {
                        return Err(VariantDefinitionError::InvalidRule(index));
                    }
                    compiled.colored_groups = Some(
                        ColoredGroupsConstraint::compile(clue_cells)
                            .map_err(|_| VariantDefinitionError::InvalidRule(index))?,
                    );
                }
                PuzzleRule::Quadruple { top_left, digits }
                | PuzzleRule::QuadrupleSum { top_left, digits } => {
                    let is_sum = matches!(rule, PuzzleRule::QuadrupleSum { .. });
                    let clue = Quadruple::compile(
                        &compiled,
                        index,
                        *top_left,
                        digits,
                        is_sum,
                        enforce_regions,
                    )?;
                    compiled.quadruples.push(clue);
                }
                PuzzleRule::LetteredQuadruples { clues } => {
                    if compiled.lettered_quadruples.is_some() {
                        return Err(VariantDefinitionError::InvalidRule(index));
                    }
                    compiled.lettered_quadruples = Some(LetteredQuadruples::compile(
                        self,
                        index,
                        clues,
                        enforce_regions,
                    )?);
                }
                PuzzleRule::NeighborMatch { clues } => {
                    compiled
                        .neighbor_matches
                        .extend(CompiledNeighborMatch::compile(index, clues)?);
                }
                PuzzleRule::ConditionalNeighbor {
                    trigger_digit,
                    alternatives,
                } => {
                    compiled
                        .conditional_neighbors
                        .extend(CompiledConditionalNeighbor::compile(
                            index,
                            *trigger_digit,
                            alternatives,
                        )?);
                }
                PuzzleRule::MagicSquare { cells } => {
                    compiled
                        .magic_squares
                        .push(CompiledMagicSquare::compile(index, cells)?);
                }
                PuzzleRule::UnknownCageSums {
                    cages,
                    consecutive_pairs,
                } => {
                    compiled
                        .unknown_cage_sums
                        .push(CompiledUnknownCageSums::compile(
                            index,
                            cages,
                            consecutive_pairs,
                            &mut occupied_cages,
                        )?);
                }
                PuzzleRule::KropkiCounter {
                    square_cells,
                    circle_cells,
                    shown_white_pairs,
                } => {
                    compiled.kropki_counters.extend(compile_kropki_counters(
                        index,
                        square_cells,
                        circle_cells,
                        shown_white_pairs,
                        &compiled.houses,
                    )?);
                }
                PuzzleRule::Arrow { .. }
                | PuzzleRule::DoubleArrow { .. }
                | PuzzleRule::AverageArrow { .. }
                | PuzzleRule::ProductArrow { .. }
                | PuzzleRule::PillArrow { .. }
                | PuzzleRule::NumberedRoom { .. }
                | PuzzleRule::NumberedRoomPillArrow { .. }
                | PuzzleRule::Renban { .. }
                | PuzzleRule::BulblessThermometer { .. }
                | PuzzleRule::ConsecutiveRun { .. }
                | PuzzleRule::DistinctCells { .. }
                | PuzzleRule::InsideGrid { .. }
                | PuzzleRule::Entropic { .. }
                | PuzzleRule::Modular { .. }
                | PuzzleRule::Between { .. }
                | PuzzleRule::Lockout { .. }
                | PuzzleRule::RegionSum { .. }
                | PuzzleRule::Copycat { .. }
                | PuzzleRule::Sandwich { .. }
                | PuzzleRule::BorderSum { .. }
                | PuzzleRule::TerrainSandwich { .. }
                | PuzzleRule::LittleKiller { .. }
                | PuzzleRule::XSum { .. }
                | PuzzleRule::Skyscrapers { .. } => {
                    let line = LineConstraint::compile(
                        &mut compiled,
                        index,
                        rule,
                        enforce_regions,
                        &mut terrain_sandwich_cache,
                    )?;
                    compiled.lines.push(line);
                }
                PuzzleRule::CountingCircles { cells } => {
                    if cells.is_empty() || cell_mask(cells).is_none() {
                        return Err(VariantDefinitionError::InvalidRule(index));
                    }
                    compiled.counting_circles.push(CountingCirclesConstraint {
                        rule: index,
                        cells: cells.clone(),
                    });
                }
                PuzzleRule::Parity { .. }
                | PuzzleRule::DigitRestriction { .. }
                | PuzzleRule::Clone { .. }
                | PuzzleRule::AntiKnight {}
                | PuzzleRule::AntiKing {}
                | PuzzleRule::NonConsecutive { .. }
                | PuzzleRule::DistantNeighbors { .. }
                | PuzzleRule::KnightPairRelations { .. }
                | PuzzleRule::Inequality { .. }
                | PuzzleRule::Minimum { .. }
                | PuzzleRule::Maximum { .. }
                | PuzzleRule::Kropki { .. }
                | PuzzleRule::KropkiCompleteness { .. }
                | PuzzleRule::AntiKropki { .. }
                | PuzzleRule::LabeledDots { .. }
                | PuzzleRule::Xv { .. }
                | PuzzleRule::AdjacentTotal { .. }
                | PuzzleRule::Thermometer { .. }
                | PuzzleRule::SlowThermometer { .. }
                | PuzzleRule::FastThermometer { .. }
                | PuzzleRule::Palindrome { .. }
                | PuzzleRule::Whispers { .. }
                | PuzzleRule::SameParityLine { .. }
                | PuzzleRule::ParityLine { .. } => {
                    pairs.compile_rule(&mut compiled, index, rule)?;
                }
            }
        }

        if compiled.nudges
            && (!matches!(self.regions, RegionLayout::Boxes)
                || self.rules.iter().any(|rule| {
                    !matches!(
                        rule,
                        PuzzleRule::Nudges {}
                            | PuzzleRule::ValueDistinct { .. }
                            | PuzzleRule::DistinctCells { .. }
                            | PuzzleRule::Diagonal { .. }
                            | PuzzleRule::Whispers { .. }
                            | PuzzleRule::Kropki { .. }
                    )
                }))
        {
            let index = self
                .rules
                .iter()
                .position(|rule| matches!(rule, PuzzleRule::Nudges {}))
                .unwrap_or(0);
            return Err(VariantDefinitionError::InvalidRule(index));
        }

        if let Some((index, modifier)) = value_modifier_rule {
            if modifier == ValueModifier::Halver
                && self.rules.iter().any(|rule| {
                    matches!(
                        rule,
                        PuzzleRule::KillerCages { .. }
                            | PuzzleRule::KillerNonogram { .. }
                            | PuzzleRule::AlternativeCages { .. }
                            | PuzzleRule::MagicSquare { .. }
                            | PuzzleRule::UnknownCageSums { .. }
                            | PuzzleRule::Zipper { .. }
                            | PuzzleRule::Xv { .. }
                            | PuzzleRule::AdjacentTotal { .. }
                            | PuzzleRule::Arrow { .. }
                            | PuzzleRule::AverageArrow { .. }
                            | PuzzleRule::ProductArrow { .. }
                            | PuzzleRule::PillArrow { .. }
                            | PuzzleRule::NumberedRoom { .. }
                            | PuzzleRule::NumberedRoomPillArrow { .. }
                            | PuzzleRule::Sandwich { .. }
                            | PuzzleRule::SandwichRegion { .. }
                            | PuzzleRule::BorderSum { .. }
                            | PuzzleRule::TerrainSandwich { .. }
                            | PuzzleRule::LittleKiller { .. }
                            | PuzzleRule::XSum { .. }
                    )
                })
            {
                return Err(VariantDefinitionError::InvalidRule(index));
            }
            compiled.halvers = modifier == ValueModifier::Halver;
            compiled.doubler_houses = compiled
                .houses
                .iter()
                .enumerate()
                .filter_map(|(house_index, house)| match house.kind {
                    VariantHouseKind::Row(_)
                    | VariantHouseKind::Column(_)
                    | VariantHouseKind::Region(_) => Some(house_index),
                    _ => None,
                })
                .collect();
            if compiled.doubler_houses.len() != 27 {
                return Err(VariantDefinitionError::InvalidRule(index));
            }
        } else {
            for (index, cage) in compiled.cages.iter().enumerate() {
                if cage.doubler_weighted
                    && (if cage.allow_repeats {
                        !(cage.cells.len() as u16..=9 * cage.cells.len() as u16).contains(&cage.sum)
                    } else {
                        cage.combinations.is_empty()
                    })
                {
                    return Err(VariantDefinitionError::InvalidCageSum(index));
                }
            }
        }
        pairs.finish(&mut compiled);
        for square in &mut compiled.magic_squares {
            square.use_normal_patterns_when_all_distinct(&compiled.peers);
        }
        // Region geometry can remain available for sum lines after a generation
        // dependency check removes its distinctness rule. Propagate only houses
        // whose cells are actually pairwise excluded by the compiled topology.
        compiled.search_houses = compiled
            .house_masks
            .iter()
            .enumerate()
            .filter_map(|(index, &mask)| {
                cells_in(mask)
                    .all(|cell| {
                        let others = mask & !(1u128 << cell);
                        compiled.peers[cell] & others == others
                    })
                    .then_some(index)
            })
            .collect();
        compiled.positive_sums = positive_sums(&self.rules);
        compile_line_sums(&mut compiled);
        for line in &compiled.lines {
            let mut seen = 0u128;
            for &cell in &line.cells {
                let bit = 1u128 << cell;
                if seen & bit == 0 {
                    compiled.search_degree[cell] += 1;
                    seen |= bit;
                }
            }
        }
        for rule in &compiled.sandwich_regions {
            for cell in cells_in(rule.mask()) {
                compiled.search_degree[cell] += 1;
            }
        }
        for cells in &compiled.value_distincts {
            for &cell in cells {
                compiled.search_degree[cell] += 1;
            }
        }
        compiled.extra_rule_cells = compiled.house_masks[primary_house_count..]
            .iter()
            .copied()
            .chain(compiled.cages.iter().map(|cage| cage.mask))
            .chain(
                compiled
                    .lines
                    .iter()
                    .map(|line| cell_mask(&line.cells).unwrap()),
            )
            .chain(compiled.sandwich_regions.iter().map(|rule| rule.mask()))
            .chain(
                compiled
                    .value_distincts
                    .iter()
                    .map(|cells| cell_mask(cells).unwrap_or(0)),
            )
            .chain(
                compiled
                    .nudge_pairs
                    .iter()
                    .map(|pair| (1u128 << pair.cells[0]) | (1u128 << pair.cells[1])),
            )
            .chain(
                compiled
                    .pair_clues
                    .iter()
                    .map(|clue| cell_mask(&clue.cells).unwrap()),
            )
            .chain(
                compiled
                    .quadruples
                    .iter()
                    .map(|clue| cell_mask(&clue.cells).unwrap()),
            )
            .chain(compiled.parity_clues.iter().map(|clue| 1u128 << clue.cell))
            .chain(
                compiled
                    .digit_restriction_clues
                    .iter()
                    .map(|clue| 1u128 << clue.cell),
            )
            .chain(
                compiled
                    .counting_circles
                    .iter()
                    .map(|clue| cell_mask(&clue.cells).unwrap()),
            )
            .chain(
                compiled
                    .neighbor_matches
                    .iter()
                    .flat_map(|clue| clue.neighbors.iter().map(|&cell| 1u128 << cell)),
            )
            .chain(compiled.conditional_neighbors.iter().flat_map(|clue| {
                std::iter::once(clue.source)
                    .chain(clue.alternatives.iter().map(|&(cell, _)| cell))
                    .map(|cell| 1u128 << cell)
            }))
            .fold(0, |cells, scope| cells | scope);
        if compiled.global_entropy.is_some()
            || compiled.lettered_quadruples.is_some()
            || !compiled.aqre_rules.is_empty()
            || compiled.kurodoko.is_some()
            || compiled.colored_groups.is_some()
        {
            compiled.extra_rule_cells = (1u128 << CELLS) - 1;
        }
        Ok(compiled)
    }
}

impl CompiledVariant {
    fn add_regions(&mut self, regions_layout: &RegionLayout) -> Result<(), VariantDefinitionError> {
        match regions_layout {
            RegionLayout::Boxes => {
                for i in 0..9 {
                    self.add_house(
                        VariantHouseKind::Region(i),
                        std::array::from_fn(|offset| {
                            27 * (i / 3) + 3 * (i % 3) + 9 * (offset / 3) + offset % 3
                        }),
                    )?;
                }
            }
            RegionLayout::Jigsaw { regions } | RegionLayout::Partial { regions } => {
                if regions.len() > 9
                    || matches!(regions_layout, RegionLayout::Jigsaw { .. }) && regions.len() != 9
                {
                    return Err(VariantDefinitionError::InvalidRegionCount);
                }
                let mut covered = 0;
                for (i, region) in regions.iter().enumerate() {
                    let kind = VariantHouseKind::Region(i);
                    let mut cells: [usize; 9] = region
                        .as_slice()
                        .try_into()
                        .map_err(|_| VariantDefinitionError::InvalidHouse(kind))?;
                    let mask =
                        cell_mask(region).ok_or(VariantDefinitionError::InvalidHouse(kind))?;
                    if covered & mask != 0 {
                        return Err(VariantDefinitionError::OverlappingRegion(i));
                    }
                    if matches!(regions_layout, RegionLayout::Partial { .. }) && !connected(mask) {
                        return Err(VariantDefinitionError::DisconnectedRegion(i));
                    }
                    covered |= mask;
                    if self.region_logic {
                        // An imported region can list its cells in any order.
                        cells.sort_unstable();
                    }
                    self.add_house(kind, cells)?;
                }
            }
        }
        Ok(())
    }

    fn add_house(
        &mut self,
        kind: VariantHouseKind,
        cells: [usize; 9],
    ) -> Result<(), VariantDefinitionError> {
        let mask = cell_mask(&cells).ok_or(VariantDefinitionError::InvalidHouse(kind))?;
        let index = self.houses.len();
        for cell in cells {
            self.memberships[cell].push(index);
        }
        self.add_peers(mask);
        self.houses.push(VariantHouse { kind, cells });
        self.house_masks.push(mask);
        Ok(())
    }

    pub(super) fn add_peers(&mut self, mask: u128) {
        for cell in cells_in(mask) {
            self.peers[cell] |= mask & !(1 << cell);
        }
    }
}

fn connected(mask: u128) -> bool {
    let mut visited = 0;
    let mut pending = 1 << mask.trailing_zeros();
    while let Some(cell) = cells_in(pending).next() {
        let bit = 1 << cell;
        pending &= !bit;
        visited |= bit;
        let (row, col) = (cell / 9, cell % 9);
        let mut adjacent = 0;
        if row > 0 {
            adjacent |= bit >> 9;
        }
        if row < 8 {
            adjacent |= bit << 9;
        }
        if col > 0 {
            adjacent |= bit >> 1;
        }
        if col < 8 {
            adjacent |= bit << 1;
        }
        pending |= adjacent & mask & !visited;
    }
    visited == mask
}

fn compile_kropki_counters(
    rule_index: usize,
    square_cells: &[usize],
    circle_cells: &[usize],
    shown_white_pairs: &[[usize; 2]],
    houses: &[VariantHouse],
) -> Result<Vec<CompiledKropkiCounter>, VariantDefinitionError> {
    let invalid = || VariantDefinitionError::InvalidRule(rule_index);
    if square_cells.is_empty() && circle_cells.is_empty()
        || cell_mask(square_cells).is_none()
        || cell_mask(circle_cells).is_none()
    {
        return Err(invalid());
    }

    let mut shown = [false; CELLS * CELLS];
    for &[first, second] in shown_white_pairs {
        if first >= CELLS || second >= CELLS || first == second {
            return Err(invalid());
        }
        let row_distance = (first / 9).abs_diff(second / 9);
        let column_distance = (first % 9).abs_diff(second % 9);
        if row_distance + column_distance != 1 {
            return Err(invalid());
        }
        let key = first.min(second) * CELLS + first.max(second);
        if shown[key] {
            return Err(invalid());
        }
        shown[key] = true;
    }

    let regions: Vec<_> = houses
        .iter()
        .filter(|house| matches!(house.kind, VariantHouseKind::Region(_)))
        .collect();
    let belongs_to_one_region = |cell: usize| {
        regions
            .iter()
            .filter(|house| house.cells.contains(&cell))
            .count()
            == 1
    };
    if square_cells
        .iter()
        .chain(circle_cells)
        .any(|&cell| !belongs_to_one_region(cell))
    {
        return Err(invalid());
    }

    let mut compiled = Vec::new();
    for region in regions {
        let square_positions: Vec<_> = region
            .cells
            .iter()
            .enumerate()
            .filter_map(|(position, cell)| square_cells.contains(cell).then_some(position))
            .collect();
        let circle_positions: Vec<_> = region
            .cells
            .iter()
            .enumerate()
            .filter_map(|(position, cell)| circle_cells.contains(cell).then_some(position))
            .collect();
        if square_positions.is_empty() && circle_positions.is_empty() {
            continue;
        }
        let patterns =
            kropki_counter_patterns(&region.cells, &square_positions, &circle_positions, &shown);
        if patterns.is_empty() {
            return Err(invalid());
        }
        compiled.push(CompiledKropkiCounter {
            cells: region.cells,
            patterns,
        });
    }
    Ok(compiled)
}

fn kropki_counter_patterns(
    cells: &[usize; 9],
    square_positions: &[usize],
    circle_positions: &[usize],
    shown: &[bool; CELLS * CELLS],
) -> Vec<[u8; 9]> {
    let mut edges = Vec::with_capacity(12);
    for (first_position, &first) in cells.iter().enumerate() {
        let row = first / 9;
        let column = first % 9;
        for second in [
            (column < 8).then_some(first + 1),
            (row < 8).then_some(first + 9),
        ]
        .into_iter()
        .flatten()
        {
            if let Some(second_position) = cells.iter().position(|&cell| cell == second) {
                let key = first.min(second) * CELLS + first.max(second);
                edges.push((first_position, second_position, !shown[key]));
            }
        }
    }

    fn visit(
        position: usize,
        used: u16,
        digits: &mut [u8; 9],
        square_positions: &[usize],
        circle_positions: &[usize],
        edges: &[(usize, usize, bool)],
        patterns: &mut Vec<[u8; 9]>,
    ) {
        if position == 9 {
            let mut white = 0;
            let mut black = 0;
            for &(first, second, hidden_white) in edges {
                let a = digits[first];
                let b = digits[second];
                if hidden_white && a.abs_diff(b) == 1 {
                    white += 1;
                }
                if a.max(b) == a.min(b) * 2 {
                    black += 1;
                }
            }
            if square_positions.iter().all(|&cell| digits[cell] == white)
                && circle_positions.iter().all(|&cell| digits[cell] == black)
            {
                patterns.push(*digits);
            }
            return;
        }
        for digit in 1..=9 {
            let bit = 1 << digit;
            if used & bit == 0 {
                digits[position] = digit as u8;
                visit(
                    position + 1,
                    used | bit,
                    digits,
                    square_positions,
                    circle_positions,
                    edges,
                    patterns,
                );
            }
        }
    }

    let mut patterns = Vec::new();
    visit(
        0,
        0,
        &mut [0; 9],
        square_positions,
        circle_positions,
        &edges,
        &mut patterns,
    );
    patterns
}


