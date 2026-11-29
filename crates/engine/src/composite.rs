//! Sudoku layouts whose component grids share physical cells.

use std::collections::{BTreeMap, BTreeSet};

use crate::{Analysis, Candidate, GridSpec, HintAction, SizedTechnique, sized::region_partition};

mod search;

const MAX_GRIDS: usize = 8;
const MAX_CANVAS: usize = 64;

#[derive(Clone, Debug, Eq, PartialEq)]
#[cfg_attr(feature = "wasm-api", derive(serde::Deserialize, serde::Serialize))]
#[cfg_attr(
    feature = "wasm-api",
    serde(rename_all = "camelCase", deny_unknown_fields)
)]
pub struct CompositeSubgrid {
    pub row: usize,
    pub column: usize,
    #[cfg_attr(feature = "wasm-api", serde(skip_serializing_if = "Option::is_none"))]
    pub box_rows: Option<usize>,
    #[cfg_attr(feature = "wasm-api", serde(skip_serializing_if = "Option::is_none"))]
    pub box_columns: Option<usize>,
    #[cfg_attr(feature = "wasm-api", serde(skip_serializing_if = "Option::is_none"))]
    pub regions: Option<Vec<Vec<usize>>>,
}

impl CompositeSubgrid {
    pub fn boxes_at(row: usize, column: usize, box_rows: usize, box_columns: usize) -> Self {
        Self {
            row,
            column,
            box_rows: Some(box_rows),
            box_columns: Some(box_columns),
            regions: None,
        }
    }

    fn local_regions(&self, size: usize) -> Option<(CompositeHouseKind, Vec<Vec<usize>>)> {
        match (self.box_rows, self.box_columns, &self.regions) {
            (Some(box_rows), Some(box_columns), None)
                if (GridSpec {
                    size,
                    box_rows,
                    box_columns,
                })
                .is_valid() =>
            {
                let mut regions = vec![Vec::with_capacity(size); size];
                for cell in 0..size * size {
                    let region = (cell / size / box_rows) * (size / box_columns)
                        + (cell % size / box_columns);
                    regions[region].push(cell);
                }
                Some((CompositeHouseKind::Box, regions))
            }
            (None, None, Some(regions)) => {
                region_partition(size, regions)?;
                Some((CompositeHouseKind::Region, regions.clone()))
            }
            _ => None,
        }
    }
}

/// An additional all-different house expressed in a component's local cell indices.
#[derive(Clone, Debug, Eq, PartialEq)]
#[cfg_attr(feature = "wasm-api", derive(serde::Deserialize, serde::Serialize))]
#[cfg_attr(feature = "wasm-api", serde(deny_unknown_fields))]
pub struct CompositeExtraHouse {
    pub grid: usize,
    pub cells: Vec<usize>,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[cfg_attr(feature = "wasm-api", derive(serde::Serialize))]
#[cfg_attr(feature = "wasm-api", serde(rename_all = "kebab-case"))]
pub enum CompositeHouseKind {
    Row,
    Column,
    Box,
    Region,
    Extra,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[cfg_attr(feature = "wasm-api", derive(serde::Serialize))]
pub struct CompositeHouseAlias {
    pub grid: usize,
    pub kind: CompositeHouseKind,
    pub index: usize,
}

#[derive(Debug)]
#[cfg_attr(feature = "wasm-api", derive(serde::Serialize))]
pub struct CompositeHouse {
    pub cells: Vec<usize>,
    pub aliases: Vec<CompositeHouseAlias>,
}

#[derive(Debug, PartialEq, Eq)]
#[cfg_attr(feature = "wasm-api", derive(serde::Serialize))]
pub struct CompositeDeduction {
    pub technique: SizedTechnique,
    pub houses: Vec<usize>,
    pub candidates: Vec<Candidate>,
    pub actions: Vec<HintAction>,
}

#[derive(Debug)]
#[cfg_attr(feature = "wasm-api", derive(serde::Serialize))]
pub struct CompositeHints {
    pub candidates: Vec<u16>,
    pub choices: Vec<CompositeDeduction>,
}

#[derive(Debug)]
#[cfg_attr(feature = "wasm-api", derive(serde::Serialize))]
pub struct CompositeTrace {
    pub digits: Vec<u8>,
    pub steps: Vec<CompositeDeduction>,
}

/// The same canvas coordinate always uses the same cell ID, including in clues.
#[derive(Debug)]
pub struct CompositeGrid {
    size: usize,
    full: u16,
    coordinates: Vec<[usize; 2]>,
    local_cells: Vec<Vec<usize>>,
    houses: Vec<CompositeHouse>,
    memberships: Vec<Vec<usize>>,
}

impl CompositeGrid {
    pub fn new(
        size: usize,
        grids: &[CompositeSubgrid],
        extra_houses: &[CompositeExtraHouse],
    ) -> Option<Self> {
        if grids.is_empty()
            || grids.len() > MAX_GRIDS
            || extra_houses.len() > grids.len() * size.min(16)
        {
            return None;
        }
        let mut origins = BTreeSet::new();
        let mut coordinates = BTreeSet::new();
        let mut local_regions = Vec::with_capacity(grids.len());
        for spec in grids {
            let (row, column) = (spec.row, spec.column);
            if row.checked_add(size)? > MAX_CANVAS
                || column.checked_add(size)? > MAX_CANVAS
                || !origins.insert([row, column])
            {
                return None;
            }
            local_regions.push(spec.local_regions(size)?);
            for row in row..row + size {
                coordinates.extend((column..column + size).map(|column| [row, column]));
            }
        }

        let coordinates: Vec<_> = coordinates.into_iter().collect();
        let cell_ids: BTreeMap<_, _> = coordinates.iter().copied().zip(0..).collect();
        let local_cells: Vec<Vec<_>> = grids
            .iter()
            .map(|grid| {
                (0..size * size)
                    .map(|cell| cell_ids[&[grid.row + cell / size, grid.column + cell % size]])
                    .collect()
            })
            .collect();
        let mut houses: Vec<CompositeHouse> = Vec::new();
        let mut house_ids = BTreeMap::new();
        let mut add_house = |mut cells: Vec<_>, alias| {
            cells.sort_unstable();
            if let Some(&id) = house_ids.get(&cells) {
                let house: &mut CompositeHouse = &mut houses[id];
                house.aliases.push(alias);
            } else {
                house_ids.insert(cells.clone(), houses.len());
                houses.push(CompositeHouse {
                    cells,
                    aliases: vec![alias],
                });
            }
        };
        for (grid, (region_kind, regions)) in local_regions.into_iter().enumerate() {
            let local = &local_cells[grid];
            for index in 0..size {
                add_house(
                    (0..size)
                        .map(|column| local[index * size + column])
                        .collect(),
                    CompositeHouseAlias {
                        grid,
                        kind: CompositeHouseKind::Row,
                        index,
                    },
                );
                add_house(
                    (0..size).map(|row| local[row * size + index]).collect(),
                    CompositeHouseAlias {
                        grid,
                        kind: CompositeHouseKind::Column,
                        index,
                    },
                );
            }
            for (index, cells) in regions.into_iter().enumerate() {
                add_house(
                    cells.into_iter().map(|cell| local[cell]).collect(),
                    CompositeHouseAlias {
                        grid,
                        kind: region_kind,
                        index,
                    },
                );
            }
        }
        for (index, extra) in extra_houses.iter().enumerate() {
            let local = local_cells.get(extra.grid)?;
            if extra.cells.len() != size
                || extra.cells.iter().copied().collect::<BTreeSet<_>>().len() != size
            {
                return None;
            }
            let cells = extra
                .cells
                .iter()
                .map(|&cell| local.get(cell).copied())
                .collect::<Option<Vec<_>>>()?;
            add_house(
                cells,
                CompositeHouseAlias {
                    grid: extra.grid,
                    kind: CompositeHouseKind::Extra,
                    index,
                },
            );
        }

        let mut memberships = vec![Vec::new(); coordinates.len()];
        for (house, unit) in houses.iter().enumerate() {
            for &cell in &unit.cells {
                memberships[cell].push(house);
            }
        }
        Some(Self {
            size,
            full: u16::MAX >> (16 - size),
            coordinates,
            local_cells,
            houses,
            memberships,
        })
    }

    pub fn coordinates(&self) -> &[[usize; 2]] {
        &self.coordinates
    }

    /// Map a component's row-major cell indices onto the playable canvas cells.
    pub fn local_cells(&self, grid: usize) -> Option<&[usize]> {
        self.local_cells.get(grid).map(Vec::as_slice)
    }

    pub fn houses(&self) -> &[CompositeHouse] {
        &self.houses
    }

    pub fn digit_mask(&self) -> u16 {
        self.full
    }

    /// Merge per-grid givens and reject two different digits on the same canvas cell.
    pub fn compose_givens(&self, grids: &[Vec<u8>]) -> Option<Vec<u8>> {
        if grids.len() != self.local_cells.len() {
            return None;
        }
        let mut digits = vec![0; self.coordinates.len()];
        for (givens, cells) in grids.iter().zip(&self.local_cells) {
            if givens.len() != cells.len() {
                return None;
            }
            for (&digit, &cell) in givens.iter().zip(cells) {
                if digit == 0 {
                    continue;
                }
                if usize::from(digit) > self.size || digits[cell] != 0 && digits[cell] != digit {
                    return None;
                }
                digits[cell] = digit;
            }
        }
        Some(digits)
    }

    pub fn candidates(&self, digits: &[u8]) -> Option<Vec<u16>> {
        let used = self.used_digits(digits)?;
        Some(
            digits
                .iter()
                .enumerate()
                .map(|(cell, &digit)| {
                    if digit == 0 {
                        self.available(cell, &used)
                    } else {
                        0
                    }
                })
                .collect(),
        )
    }

    pub fn solve_unique(&self, digits: &[u8], node_budget: u32) -> (Analysis, Option<Vec<u8>>) {
        let Some(used) = self.used_digits(digits) else {
            return (Analysis::Conflict, None);
        };
        search::solve(self, digits, &used, node_budget)
    }

    pub fn hints(
        &self,
        digits: &[u8],
        eliminations: &[u16],
        limit: usize,
    ) -> Option<CompositeHints> {
        if eliminations.len() != digits.len()
            || eliminations.iter().any(|mask| mask & !self.full != 0)
        {
            return None;
        }
        let used = self.used_digits(digits)?;
        let candidates: Vec<_> = digits
            .iter()
            .zip(eliminations)
            .enumerate()
            .map(|(cell, (&digit, &removed))| {
                if digit == 0 {
                    self.available(cell, &used) & !removed
                } else {
                    0
                }
            })
            .collect();
        if digits
            .iter()
            .zip(&candidates)
            .any(|(&digit, &mask)| digit == 0 && mask == 0)
            || self
                .houses
                .iter()
                .zip(&used)
                .any(|(house, &placed)| support(house, &candidates).0 | placed != self.full)
        {
            return None;
        }
        let mut choices = Vec::new();
        let mut placements = vec![0; digits.len()];
        for (cell, &mask) in candidates.iter().enumerate() {
            if choices.len() == limit {
                break;
            }
            if mask.is_power_of_two() {
                placements[cell] = mask;
                choices.push(single(SizedTechnique::NakedSingle, cell, mask, vec![]));
            }
        }
        for (index, house) in self.houses.iter().enumerate() {
            if choices.len() == limit {
                break;
            }
            let (seen, repeated) = support(house, &candidates);
            let mut unique = seen & !repeated;
            while unique != 0 && choices.len() < limit {
                let bit = 1 << unique.trailing_zeros();
                unique ^= bit;
                let cell = house
                    .cells
                    .iter()
                    .copied()
                    .find(|&cell| candidates[cell] & bit != 0)?;
                if placements[cell] & bit == 0 {
                    placements[cell] |= bit;
                    choices.push(single(SizedTechnique::HiddenSingle, cell, bit, vec![index]));
                }
            }
        }
        if choices.len() < limit {
            self.locked_candidates(&candidates, limit, &mut choices);
        }
        Some(CompositeHints {
            candidates,
            choices,
        })
    }

    /// Return the final position and replayable steps using physical cell IDs.
    pub fn trace(
        &self,
        mut digits: Vec<u8>,
        mut eliminations: Vec<u16>,
        limit: usize,
    ) -> Option<CompositeTrace> {
        let mut steps = Vec::new();
        if limit == 0 {
            self.hints(&digits, &eliminations, 0)?;
        }
        while steps.len() < limit {
            let Some(step) = self.hints(&digits, &eliminations, 1)?.choices.pop() else {
                break;
            };
            for action in &step.actions {
                match *action {
                    HintAction::Place(Candidate { cell, digit }) => digits[cell] = digit,
                    HintAction::Eliminate(Candidate { cell, digit }) => {
                        eliminations[cell] |= 1 << (digit - 1)
                    }
                }
            }
            steps.push(step);
        }
        Some(CompositeTrace { digits, steps })
    }

    fn used_digits(&self, digits: &[u8]) -> Option<Vec<u16>> {
        if digits.len() != self.coordinates.len() {
            return None;
        }
        let mut used = vec![0; self.houses.len()];
        for (cell, &digit) in digits.iter().enumerate() {
            if digit == 0 {
                continue;
            }
            if usize::from(digit) > self.size {
                return None;
            }
            let bit = 1 << (digit - 1);
            for &house in &self.memberships[cell] {
                if used[house] & bit != 0 {
                    return None;
                }
                used[house] |= bit;
            }
        }
        Some(used)
    }

    fn available(&self, cell: usize, used: &[u16]) -> u16 {
        self.full
            & !self.memberships[cell]
                .iter()
                .fold(0, |mask, &house| mask | used[house])
    }

    fn locked_candidates(
        &self,
        masks: &[u16],
        limit: usize,
        choices: &mut Vec<CompositeDeduction>,
    ) {
        for (source, house) in self.houses.iter().enumerate() {
            for digit in 1..=self.size as u8 {
                let bit = 1 << (digit - 1);
                let cells: Vec<_> = house
                    .cells
                    .iter()
                    .copied()
                    .filter(|&cell| masks[cell] & bit != 0)
                    .collect();
                if cells.len() < 2 {
                    continue;
                }
                for &target in &self.memberships[cells[0]] {
                    if target == source
                        || cells[1..]
                            .iter()
                            .any(|&cell| !self.memberships[cell].contains(&target))
                    {
                        continue;
                    }
                    let actions: Vec<_> = self.houses[target]
                        .cells
                        .iter()
                        .copied()
                        .filter(|&cell| {
                            masks[cell] & bit != 0 && house.cells.binary_search(&cell).is_err()
                        })
                        .map(|cell| HintAction::Eliminate(Candidate { cell, digit }))
                        .collect();
                    if !actions.is_empty() {
                        choices.push(CompositeDeduction {
                            technique: SizedTechnique::LockedCandidate,
                            houses: vec![source, target],
                            candidates: cells
                                .iter()
                                .map(|&cell| Candidate { cell, digit })
                                .collect(),
                            actions,
                        });
                        if choices.len() == limit {
                            return;
                        }
                    }
                }
            }
        }
    }
}

fn support(house: &CompositeHouse, masks: &[u16]) -> (u16, u16) {
    let (mut seen, mut repeated) = (0, 0);
    for &cell in &house.cells {
        repeated |= seen & masks[cell];
        seen |= masks[cell];
    }
    (seen, repeated)
}

fn single(
    technique: SizedTechnique,
    cell: usize,
    bit: u16,
    houses: Vec<usize>,
) -> CompositeDeduction {
    let candidate = Candidate {
        cell,
        digit: bit.trailing_zeros() as u8 + 1,
    };
    CompositeDeduction {
        technique,
        houses,
        candidates: vec![candidate],
        actions: vec![HintAction::Place(candidate)],
    }
}
