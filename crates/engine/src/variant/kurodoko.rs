//! Shade constraints for Kurodoko Sudoku.

use crate::{Board, CELLS, DIGITS, hints::digit_bit};

const LIGHT: u8 = 1;
const DARK: u8 = 2;
const BOTH: u8 = LIGHT | DARK;

/// A contradiction in a Kurodoko shade position.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum KurodokoPositionError {
    /// Shade values must be 0 (unknown), 1 (light), or 2 (dark).
    InvalidShade(usize),
    /// A clue cell must stay light.
    DarkClue(usize),
    /// A clue cannot see the number of light cells shown by its digit.
    ClueCount(usize),
    /// Two dark cells share an edge.
    AdjacentDark(usize),
    /// The forced light cells cannot form one connected area.
    Disconnected,
}

#[derive(Clone, Debug)]
struct Clue {
    cell: usize,
    rays: [Vec<usize>; 4],
}

#[derive(Clone, Debug)]
pub(super) struct KurodokoConstraint {
    clues: Vec<Clue>,
}

impl KurodokoConstraint {
    pub(super) fn compile(clue_cells: &[usize], givens: &Board) -> Result<Self, ()> {
        if clue_cells.is_empty() {
            return Err(());
        }
        let mut seen = [false; CELLS];
        let mut clues = Vec::with_capacity(clue_cells.len());
        for &cell in clue_cells {
            if cell >= CELLS || seen[cell] || givens[cell] == 0 {
                return Err(());
            }
            seen[cell] = true;
            clues.push(Clue {
                cell,
                rays: [
                    ray(cell, -1, 0),
                    ray(cell, 1, 0),
                    ray(cell, 0, -1),
                    ray(cell, 0, 1),
                ],
            });
        }
        Ok(Self { clues })
    }

    pub(super) fn check_partial(
        &self,
        givens: &Board,
        entries: &Board,
        shades: &Board,
    ) -> Result<(), KurodokoPositionError> {
        let mut domains = shade_domains(shades)?;
        let digits = digit_domains(givens, entries);
        self.propagate(&digits, &mut domains)
    }

    pub(super) fn has_completion(
        &self,
        givens: &Board,
        entries: &Board,
        shades: &Board,
        nodes: &mut u32,
    ) -> Option<bool> {
        let domains = shade_domains(shades).ok()?;
        let digits = digit_domains(givens, entries);
        self.search(&digits, domains, nodes)
    }

    pub(super) fn candidate_shades(
        &self,
        givens: &Board,
        entries: &Board,
        shades: &Board,
        nodes: &mut u32,
    ) -> Option<[u8; CELLS]> {
        let mut domains = shade_domains(shades).ok()?;
        let digits = digit_domains(givens, entries);
        self.propagate(&digits, &mut domains).ok()?;
        let mut supported = [0; CELLS];
        for cell in 0..CELLS {
            for shade in [LIGHT, DARK] {
                if domains[cell] & shade == 0 {
                    continue;
                }
                let mut candidate = domains;
                candidate[cell] = shade;
                if self.search(&digits, candidate, nodes)? {
                    supported[cell] |= shade;
                }
            }
            if supported[cell] == 0 {
                return None;
            }
        }
        Some(supported)
    }

    fn search(
        &self,
        digits: &[u16; CELLS],
        mut domains: [u8; CELLS],
        nodes: &mut u32,
    ) -> Option<bool> {
        *nodes = nodes.checked_sub(1)?;
        if self.propagate(digits, &mut domains).is_err() {
            return Some(false);
        }
        let next = domains
            .iter()
            .enumerate()
            .find(|(_, domain)| **domain == BOTH)
            .map(|(cell, _)| cell);
        let Some(cell) = next else {
            return Some(true);
        };
        for shade in [LIGHT, DARK] {
            if domains[cell] & shade == 0 {
                continue;
            }
            let mut child = domains;
            child[cell] = shade;
            match self.search(digits, child, nodes)? {
                true => return Some(true),
                false => {}
            }
        }
        Some(false)
    }

    fn propagate(
        &self,
        digits: &[u16; CELLS],
        domains: &mut [u8; CELLS],
    ) -> Result<(), KurodokoPositionError> {
        loop {
            let before = *domains;
            for clue in &self.clues {
                domains[clue.cell] &= LIGHT;
                if domains[clue.cell] == 0 {
                    return Err(KurodokoPositionError::DarkClue(clue.cell));
                }
            }

            // Dark cells may not share an edge. Arc consistency on each edge
            // removes dark from the opposite cell as soon as one side is fixed.
            for cell in 0..CELLS {
                let row = cell / 9;
                let column = cell % 9;
                for neighbor in [
                    (column < 8).then_some(cell + 1),
                    (row < 8).then_some(cell + 9),
                ]
                .into_iter()
                .flatten()
                {
                    if domains[cell] == DARK {
                        domains[neighbor] &= LIGHT;
                    }
                    if domains[neighbor] == DARK {
                        domains[cell] &= LIGHT;
                    }
                    if domains[cell] == 0 || domains[neighbor] == 0 {
                        return Err(KurodokoPositionError::AdjacentDark(cell));
                    }
                }
            }

            for clue in &self.clues {
                let clue_digits = digits[clue.cell];
                let original = *domains;
                let options: [Vec<usize>; 4] =
                    std::array::from_fn(|direction| ray_lengths(&clue.rays[direction], &original));
                let mut digit_support = 0u16;
                let mut ray_support: [Vec<u8>; 4] =
                    std::array::from_fn(|direction| vec![0; clue.rays[direction].len()]);
                for &north in &options[0] {
                    for &south in &options[1] {
                        for &west in &options[2] {
                            for &east in &options[3] {
                                let total = 1 + north + south + west + east;
                                if total > 9 || clue_digits & digit_bit(total as u8) == 0 {
                                    continue;
                                }
                                digit_support |= digit_bit(total as u8);
                                let lengths = [north, south, west, east];
                                for direction in 0..4 {
                                    let visible = lengths[direction];
                                    let ray = &clue.rays[direction];
                                    for (offset, &cell) in ray.iter().enumerate() {
                                        let possible = if offset < visible {
                                            LIGHT
                                        } else if offset == visible && visible < ray.len() {
                                            DARK
                                        } else {
                                            original[cell]
                                        };
                                        ray_support[direction][offset] |= possible;
                                    }
                                }
                            }
                        }
                    }
                }
                if digit_support == 0 {
                    return Err(KurodokoPositionError::ClueCount(clue.cell));
                }
                for (direction, ray) in clue.rays.iter().enumerate() {
                    for (offset, &cell) in ray.iter().enumerate() {
                        domains[cell] &= ray_support[direction][offset];
                        if domains[cell] == 0 {
                            return Err(KurodokoPositionError::ClueCount(clue.cell));
                        }
                    }
                }
            }

            if !forced_lights_connect(domains) {
                return Err(KurodokoPositionError::Disconnected);
            }
            // A cell that cannot be dark without disconnecting forced light
            // cells is itself forced light. Repeating this with the other
            // constraints finds further single-cell connectivity deductions.
            for cell in 0..CELLS {
                if domains[cell] == BOTH {
                    let mut dark = *domains;
                    dark[cell] = DARK;
                    if !forced_lights_connect(&dark) {
                        domains[cell] = LIGHT;
                    }
                }
            }
            if *domains == before {
                return Ok(());
            }
        }
    }
}

fn ray(cell: usize, row_step: isize, column_step: isize) -> Vec<usize> {
    let mut result = Vec::new();
    let (mut row, mut column) = (cell as isize / 9, cell as isize % 9);
    loop {
        row += row_step;
        column += column_step;
        if !(0..9).contains(&row) || !(0..9).contains(&column) {
            return result;
        }
        result.push((row * 9 + column) as usize);
    }
}

fn ray_lengths(ray: &[usize], domains: &[u8; CELLS]) -> Vec<usize> {
    let mut result = Vec::new();
    for visible in 0..=ray.len() {
        let prefix_is_light = ray[..visible]
            .iter()
            .all(|&cell| domains[cell] & LIGHT != 0);
        let stopped_by_dark = visible == ray.len() || domains[ray[visible]] & DARK != 0;
        if prefix_is_light && stopped_by_dark {
            result.push(visible);
        }
    }
    result
}

fn forced_lights_connect(domains: &[u8; CELLS]) -> bool {
    let Some(start) = domains.iter().position(|&domain| domain == LIGHT) else {
        return false;
    };
    let mut reached = [false; CELLS];
    let mut pending = vec![start];
    reached[start] = true;
    while let Some(cell) = pending.pop() {
        let row = cell / 9;
        let column = cell % 9;
        for neighbor in [
            (row > 0).then_some(cell - 9),
            (row < 8).then_some(cell + 9),
            (column > 0).then_some(cell - 1),
            (column < 8).then_some(cell + 1),
        ]
        .into_iter()
        .flatten()
        {
            if domains[neighbor] & LIGHT != 0 && !reached[neighbor] {
                reached[neighbor] = true;
                pending.push(neighbor);
            }
        }
    }
    domains
        .iter()
        .enumerate()
        .all(|(cell, &domain)| domain != LIGHT || reached[cell])
}

fn shade_domains(shades: &Board) -> Result<[u8; CELLS], KurodokoPositionError> {
    let mut domains = [BOTH; CELLS];
    for (cell, &shade) in shades.iter().enumerate() {
        domains[cell] = match shade {
            0 => BOTH,
            1 => LIGHT,
            2 => DARK,
            _ => return Err(KurodokoPositionError::InvalidShade(cell)),
        };
    }
    Ok(domains)
}

fn digit_domains(givens: &Board, entries: &Board) -> [u16; CELLS] {
    std::array::from_fn(|cell| {
        let digit = if entries[cell] != 0 {
            entries[cell]
        } else {
            givens[cell]
        };
        if digit == 0 { DIGITS } else { digit_bit(digit) }
    })
}

impl super::CompiledVariant {
    /// Whether this definition contains a Kurodoko shade layer.
    pub fn has_kurodoko(&self) -> bool {
        self.kurodoko.is_some()
    }

    /// Check whether the current partial Kurodoko shading has a completion.
    pub fn kurodoko_has_completion(
        &self,
        entries: &Board,
        shades: &Board,
        nodes: &mut u32,
    ) -> Option<bool> {
        self.kurodoko.as_ref().map_or(Some(true), |rule| {
            rule.has_completion(&self.givens, entries, shades, nodes)
        })
    }

    /// Return shade domains supported by at least one complete Kurodoko shading.
    pub fn kurodoko_shade_candidates(
        &self,
        entries: &Board,
        shades: &Board,
        max_nodes: u32,
    ) -> Result<[u8; CELLS], super::VariantPositionError> {
        let Some(rule) = &self.kurodoko else {
            return Err(super::VariantPositionError::Puzzle(
                crate::Analysis::Conflict,
            ));
        };
        let mut nodes = max_nodes;
        match rule.has_completion(&self.givens, entries, shades, &mut nodes) {
            Some(true) => {}
            Some(false) => {
                return Err(super::VariantPositionError::Puzzle(
                    crate::Analysis::Unsolvable,
                ));
            }
            None => {
                return Err(super::VariantPositionError::Puzzle(
                    crate::Analysis::SearchLimit,
                ));
            }
        }
        let mut nodes = max_nodes;
        rule.candidate_shades(&self.givens, entries, shades, &mut nodes)
            .ok_or(super::VariantPositionError::Puzzle(
                crate::Analysis::SearchLimit,
            ))
    }
}
