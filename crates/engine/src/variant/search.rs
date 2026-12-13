use super::{
    CompiledVariant, CountingCirclesConstraint, cells_in,
    lines::renban_sum::{ContainedJoin, contained_joins},
    pairs::NudgePairRelation,
};
use crate::{
    Analysis, Board, CELLS, DIGITS, PositionSnapshot, Random,
    hints::{digit_bit, digits},
};

/// Position validation or exact search failed under the compiled rules.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum VariantPositionError {
    /// The puzzle conflicts, is unsolvable, or reached its search limit.
    Puzzle(Analysis),
    /// The removal mask at this cell contains bits outside digits 1–9.
    InvalidEliminations(usize),
}

#[derive(Clone)]
pub(super) struct SearchPosition {
    pub board: Board,
    pub masks: [u16; CELLS],
    pub shades: Board,
    /// Bit domains: 1 = ordinary cell, 2 = value modifier, 3 = either.
    pub doubler_domains: Board,
    pub invalid: bool,
}

#[derive(Clone, Copy)]
enum SearchMode<'a> {
    Verify(&'a [ContainedJoin<'a>]),
    PropagateHouses,
    // Keep calibrated sampling and bounded proof eligibility stable.
    PreserveTraversal,
}

impl CompiledVariant {
    /// Combine the givens and placed digits and compute legal candidate masks.
    ///
    /// Cages, cell-pair relations, lines, Quadruples and Global Entropy narrow domains until they stabilize.
    /// Supplied removal masks apply as additional restrictions. Filled cells have
    /// mask zero. Empty cells can have no candidates when the rules conflict.
    pub fn candidates(
        &self,
        entries: &Board,
        eliminations: &[u16; CELLS],
    ) -> Result<[u16; CELLS], VariantPositionError> {
        Ok(self.prepare(entries, eliminations)?.masks)
    }

    /// Remove candidates that have no completion with the supplied colors.
    ///
    /// Exact support is bounded by `max_nodes`. If the budget expires while
    /// checking a candidate, that candidate remains available.
    pub fn candidates_with_shades(
        &self,
        entries: &Board,
        eliminations: &[u16; CELLS],
        shades: &Board,
        max_nodes: u32,
    ) -> Result<[u16; CELLS], VariantPositionError> {
        let mut position = self.prepare(entries, eliminations)?;
        position.shades = *shades;
        if self.colored_groups.is_none() {
            return Ok(position.masks);
        }

        let joins: Vec<_> = contained_joins(self).collect();
        let mode = SearchMode::Verify(&joins);
        let mut remaining = max_nodes;
        let mut supported = position.masks;
        'cells: for cell in 0..CELLS {
            for digit in digits(position.masks[cell]) {
                let child = self.propagate_placement_with_mode(&position, cell, digit, mode);
                match self.search(child, 1, &mut remaining, &mut |_| {}, mode, &mut digits) {
                    Some(0) => supported[cell] &= !digit_bit(digit),
                    Some(_) => {}
                    None => {
                        // An exhausted budget cannot prove a candidate false.
                        break 'cells;
                    }
                }
            }
        }
        Ok(supported)
    }

    /// Return candidates while honoring player cell colors and value modifier marks.
    pub fn candidates_with_marks(
        &self,
        entries: &Board,
        eliminations: &[u16; CELLS],
        shades: &Board,
        doubler_marks: &Board,
        max_nodes: u32,
    ) -> Result<[u16; CELLS], VariantPositionError> {
        let mut position = self.prepare_with_doubler_marks(entries, eliminations, doubler_marks)?;
        position.shades = *shades;
        if self.doubler_houses.is_empty() {
            return self.candidates_with_shades(entries, eliminations, shades, max_nodes);
        }

        let mode = SearchMode::Verify(&[]);
        let mut remaining = max_nodes;
        let mut supported = position.masks;
        'cells: for cell in 0..CELLS {
            for digit in digits(position.masks[cell]) {
                let child = self.propagate_placement_with_mode(&position, cell, digit, mode);
                match self.search(child, 1, &mut remaining, &mut |_| {}, mode, &mut digits) {
                    Some(0) => supported[cell] &= !digit_bit(digit),
                    Some(_) => {}
                    None => break 'cells,
                }
            }
        }
        Ok(supported)
    }

    /// Return colors supported by at least one complete Colored Groups solution.
    pub fn colored_groups_shade_candidates(
        &self,
        entries: &Board,
        shades: &Board,
        max_nodes: u32,
    ) -> Result<[u8; CELLS], VariantPositionError> {
        if self.colored_groups.is_none() {
            return Err(VariantPositionError::Puzzle(Analysis::Conflict));
        }
        let mut position = self.prepare(entries, &[0; CELLS])?;
        position.shades = *shades;
        let joins: Vec<_> = contained_joins(self).collect();
        let mode = SearchMode::Verify(&joins);
        let mut remaining = max_nodes;
        let mut supported = [0; CELLS];
        for cell in 0..CELLS {
            let options: &[u8] = match shades[cell] {
                0 => &[1, 2],
                _ => std::slice::from_ref(&shades[cell]),
            };
            for &color in options {
                let mut child = position.clone();
                child.shades[cell] = color;
                match self.search(child, 1, &mut remaining, &mut |_| {}, mode, &mut digits) {
                    Some(0) => {}
                    Some(_) => supported[cell] |= color,
                    None => {
                        return Err(VariantPositionError::Puzzle(Analysis::SearchLimit));
                    }
                }
            }
            if supported[cell] == 0 {
                return Err(VariantPositionError::Puzzle(Analysis::Unsolvable));
            }
        }
        Ok(supported)
    }

    /// Count up to two solutions under all rules and the supplied removal masks.
    ///
    /// Returns a direct conflict as [`Analysis::Conflict`]. Invalid removal masks
    /// are reported separately. The node budget includes the starting position.
    /// Search-only house propagation and distinct-digit Region Sum checks
    /// can complete counts within budgets that previously exhausted. These
    /// checks do not change [`Self::candidates`].
    pub fn analyze(
        &self,
        entries: &Board,
        eliminations: &[u16; CELLS],
        max_nodes: u32,
    ) -> Result<Analysis, VariantPositionError> {
        self.analyze_with_shades(entries, eliminations, &[0; CELLS], max_nodes)
    }

    /// Count solutions while honoring the player's color marks.
    pub fn analyze_with_shades(
        &self,
        entries: &Board,
        eliminations: &[u16; CELLS],
        shades: &Board,
        max_nodes: u32,
    ) -> Result<Analysis, VariantPositionError> {
        self.analyze_with_marks(entries, eliminations, shades, &[0; CELLS], max_nodes)
    }

    /// Count solutions while honoring cell colors and value modifier marks.
    pub fn analyze_with_marks(
        &self,
        entries: &Board,
        eliminations: &[u16; CELLS],
        shades: &Board,
        doubler_marks: &Board,
        max_nodes: u32,
    ) -> Result<Analysis, VariantPositionError> {
        let renban_sums: Vec<_> = contained_joins(self).collect();
        self.analyze_with_mode(
            entries,
            eliminations,
            shades,
            doubler_marks,
            max_nodes,
            SearchMode::Verify(&renban_sums),
            &mut |_| {},
        )
    }

    /// Return a completion only after proving that it is unique.
    ///
    /// This uses the same traversal and node budget as [`Self::analyze`].
    pub fn solve_unique(
        &self,
        entries: &Board,
        eliminations: &[u16; CELLS],
        max_nodes: u32,
    ) -> Result<Board, VariantPositionError> {
        self.solve_unique_with_shades(entries, eliminations, &[0; CELLS], max_nodes)
    }

    /// Return a unique completion while honoring the player's color marks.
    pub fn solve_unique_with_shades(
        &self,
        entries: &Board,
        eliminations: &[u16; CELLS],
        shades: &Board,
        max_nodes: u32,
    ) -> Result<Board, VariantPositionError> {
        self.solve_unique_with_marks(entries, eliminations, shades, &[0; CELLS], max_nodes)
    }

    /// Return a unique completion while honoring cell colors and value modifier marks.
    pub fn solve_unique_with_marks(
        &self,
        entries: &Board,
        eliminations: &[u16; CELLS],
        shades: &Board,
        doubler_marks: &Board,
        max_nodes: u32,
    ) -> Result<Board, VariantPositionError> {
        let mut solution = None;
        let renban_sums: Vec<_> = contained_joins(self).collect();
        let analysis = self.analyze_with_mode(
            entries,
            eliminations,
            shades,
            doubler_marks,
            max_nodes,
            SearchMode::Verify(&renban_sums),
            &mut |board| {
                solution.get_or_insert(board);
            },
        )?;
        if analysis == Analysis::Unique {
            Ok(solution.expect("a completed count of one records its solution"))
        } else {
            Err(VariantPositionError::Puzzle(analysis))
        }
    }

    // Earlier uniqueness success can trigger expensive empty graph searches.
    // Preserve this computational gate while public exact checks grow stronger.
    pub(super) fn analyze_for_proof(
        &self,
        entries: &Board,
        eliminations: &[u16; CELLS],
        max_nodes: u32,
    ) -> Result<Analysis, VariantPositionError> {
        self.analyze_with_mode(
            entries,
            eliminations,
            &[0; CELLS],
            &[0; CELLS],
            max_nodes,
            SearchMode::PreserveTraversal,
            &mut |_| {},
        )
    }

    fn analyze_with_mode(
        &self,
        entries: &Board,
        eliminations: &[u16; CELLS],
        shades: &Board,
        doubler_marks: &Board,
        mut max_nodes: u32,
        mode: SearchMode<'_>,
        receive: &mut impl FnMut(Board),
    ) -> Result<Analysis, VariantPositionError> {
        let mut position = match self.prepare_search_with_marks(
            entries,
            eliminations,
            doubler_marks,
            max_nodes,
            mode,
        ) {
            Ok(position) => position,
            Err(VariantPositionError::Puzzle(analysis)) => return Ok(analysis),
            Err(error) => return Err(error),
        };
        position.shades = *shades;
        let count = self.search(position, 2, &mut max_nodes, receive, mode, &mut digits);
        Ok(match count {
            None => Analysis::SearchLimit,
            Some(0) => Analysis::Unsolvable,
            Some(1) => Analysis::Unique,
            Some(_) => Analysis::Multiple,
        })
    }

    #[cfg(any(feature = "generation", test))]
    pub(super) fn alternative_to(&self, known: &Board, max_nodes: u32) -> Option<Board> {
        let mut alternative = None;
        let joins: Vec<_> = contained_joins(self).collect();
        let status = self
            .analyze_with_mode(
                &[0; CELLS],
                &[0; CELLS],
                &[0; CELLS],
                &[0; CELLS],
                max_nodes,
                SearchMode::Verify(&joins),
                &mut |board| {
                    if board != *known {
                        alternative = Some(board);
                    }
                },
            )
            .ok()?;
        if status == Analysis::Multiple {
            alternative
        } else {
            None
        }
    }

    /// Find one completion under all rules and the supplied removal masks.
    ///
    /// A successful solve may have other completions. Use [`Self::analyze`] to
    /// check uniqueness. The node budget includes the starting position.
    pub fn solve(
        &self,
        entries: &Board,
        eliminations: &[u16; CELLS],
        max_nodes: u32,
    ) -> Result<Board, VariantPositionError> {
        self.solve_with_shades(entries, eliminations, &[0; CELLS], max_nodes)
    }

    /// Find one completion while honoring the player's color marks.
    pub fn solve_with_shades(
        &self,
        entries: &Board,
        eliminations: &[u16; CELLS],
        shades: &Board,
        max_nodes: u32,
    ) -> Result<Board, VariantPositionError> {
        self.solve_with_marks(entries, eliminations, shades, &[0; CELLS], max_nodes)
    }

    /// Find one completion while honoring cell colors and value modifier marks.
    pub fn solve_with_marks(
        &self,
        entries: &Board,
        eliminations: &[u16; CELLS],
        shades: &Board,
        doubler_marks: &Board,
        max_nodes: u32,
    ) -> Result<Board, VariantPositionError> {
        if self.quadruples.is_empty()
            && !self.lines.iter().any(|line| line.supports_distinct_sums())
        {
            return self.complete_with_shades(
                entries,
                eliminations,
                shades,
                doubler_marks,
                max_nodes,
                SearchMode::PropagateHouses,
                digits,
            );
        }
        self.complete_with_shades(
            entries,
            eliminations,
            shades,
            doubler_marks,
            max_nodes,
            SearchMode::Verify(&[]),
            digits,
        )
    }

    pub(super) fn solve_for_proof(
        &self,
        entries: &Board,
        eliminations: &[u16; CELLS],
        max_nodes: u32,
    ) -> Result<Board, VariantPositionError> {
        self.complete_with_shades(
            entries,
            eliminations,
            &[0; CELLS],
            &[0; CELLS],
            max_nodes,
            SearchMode::PropagateHouses,
            digits,
        )
    }

    /// Find one rule-compliant completion by trying candidate digits in seeded order.
    ///
    /// The same position, seed, and node limit give the same result. This can
    /// sample solutions for generation. It does not test uniqueness.
    /// Sampling preserves its established traversal rather than using the
    /// additional house propagation of verification and deterministic solving.
    pub fn solve_seeded(
        &self,
        entries: &Board,
        eliminations: &[u16; CELLS],
        max_nodes: u32,
        seed: u32,
    ) -> Result<Board, VariantPositionError> {
        self.solve_seeded_with_shades(entries, eliminations, &[0; CELLS], max_nodes, seed)
    }

    /// Find one completion in seeded order while honoring the player's color marks.
    pub fn solve_seeded_with_shades(
        &self,
        entries: &Board,
        eliminations: &[u16; CELLS],
        shades: &Board,
        max_nodes: u32,
        seed: u32,
    ) -> Result<Board, VariantPositionError> {
        self.solve_seeded_with_marks(entries, eliminations, shades, &[0; CELLS], max_nodes, seed)
    }

    /// Find one completion in seeded order while honoring both mark layers.
    pub fn solve_seeded_with_marks(
        &self,
        entries: &Board,
        eliminations: &[u16; CELLS],
        shades: &Board,
        doubler_marks: &Board,
        max_nodes: u32,
        seed: u32,
    ) -> Result<Board, VariantPositionError> {
        let mut random = Random::from_seed(seed);
        self.complete_with_shades(
            entries,
            eliminations,
            shades,
            doubler_marks,
            max_nodes,
            SearchMode::PreserveTraversal,
            |mask| {
                // Each recursive call owns its digit order.
                let mut order = [0; 9];
                let len = mask.count_ones() as usize;
                for (slot, digit) in order.iter_mut().zip(digits(mask)) {
                    *slot = digit;
                }
                random.shuffle(&mut order[..len]);
                order.into_iter().take(len)
            },
        )
    }

    fn complete_with_shades<D: Iterator<Item = u8>>(
        &self,
        entries: &Board,
        eliminations: &[u16; CELLS],
        shades: &Board,
        doubler_marks: &Board,
        mut max_nodes: u32,
        mode: SearchMode<'_>,
        mut order: impl FnMut(u16) -> D,
    ) -> Result<Board, VariantPositionError> {
        let mut position =
            self.prepare_search_with_marks(entries, eliminations, doubler_marks, max_nodes, mode)?;
        position.shades = *shades;
        let mut solution = None;
        match self.search(
            position,
            1,
            &mut max_nodes,
            &mut |board| {
                solution = Some(board);
            },
            mode,
            &mut order,
        ) {
            None => Err(VariantPositionError::Puzzle(Analysis::SearchLimit)),
            Some(_) => solution.ok_or(VariantPositionError::Puzzle(Analysis::Unsolvable)),
        }
    }

    /// Visit every completion within the bounds. No partial list is returned.
    pub(super) fn complete_bounded(&self, limit: u8, mut nodes: u32) -> Option<Vec<Board>> {
        let mode = SearchMode::Verify(&[]);
        let position = self
            .prepare_search(&[0; CELLS], &[0; CELLS], nodes, mode)
            .ok()?;
        let mut layouts = Vec::new();
        let count = self.search(
            position,
            limit,
            &mut nodes,
            &mut |board| layouts.push(board),
            mode,
            &mut digits,
        )?;
        (count < limit).then_some(layouts)
    }

    fn prepare_search(
        &self,
        entries: &Board,
        eliminations: &[u16; CELLS],
        max_nodes: u32,
        mode: SearchMode<'_>,
    ) -> Result<SearchPosition, VariantPositionError> {
        self.prepare_search_with_marks(entries, eliminations, &[0; CELLS], max_nodes, mode)
    }

    fn prepare_search_with_marks(
        &self,
        entries: &Board,
        eliminations: &[u16; CELLS],
        doubler_marks: &Board,
        max_nodes: u32,
        mode: SearchMode<'_>,
    ) -> Result<SearchPosition, VariantPositionError> {
        let mut position = self.prepare_with_doubler_marks(entries, eliminations, doubler_marks)?;
        if max_nodes > 0
            && matches!(mode, SearchMode::Verify(_))
            && !self.quadruples.is_empty()
            && position.masks.iter().any(|mask| mask.count_ones() > 1)
        {
            if !self.restrict_quadruple_layouts(&mut position) {
                return Err(VariantPositionError::Puzzle(Analysis::Unsolvable));
            }
            self.restrict_domains(&mut position, mode);
        }
        Ok(position)
    }

    pub(super) fn prepare(
        &self,
        entries: &Board,
        eliminations: &[u16; CELLS],
    ) -> Result<SearchPosition, VariantPositionError> {
        self.prepare_with_doubler_marks(entries, eliminations, &[0; CELLS])
    }

    pub(super) fn prepare_with_doubler_marks(
        &self,
        entries: &Board,
        eliminations: &[u16; CELLS],
        doubler_marks: &Board,
    ) -> Result<SearchPosition, VariantPositionError> {
        if doubler_marks.iter().any(|&mark| mark > 2)
            || self.doubler_houses.is_empty() && doubler_marks.iter().any(|&mark| mark != 0)
        {
            return Err(VariantPositionError::Puzzle(Analysis::Conflict));
        }
        for &house_index in &self.doubler_houses {
            let house = &self.houses[house_index];
            let selected = house
                .cells
                .iter()
                .filter(|&&cell| doubler_marks[cell] == 2)
                .count();
            let available = house
                .cells
                .iter()
                .filter(|&&cell| doubler_marks[cell] != 1)
                .count();
            if selected > 1 || available == 0 {
                return Err(VariantPositionError::Puzzle(Analysis::Conflict));
            }
        }
        if let Some(cell) = eliminations.iter().position(|&mask| mask & !DIGITS != 0) {
            return Err(VariantPositionError::InvalidEliminations(cell));
        }
        let position = PositionSnapshot {
            givens: self.givens,
            entries: *entries,
            eliminations: *eliminations,
        };
        let board = position.values().map_err(VariantPositionError::Puzzle)?;
        let mut masks = std::array::from_fn(|cell| {
            if board[cell] == 0 {
                self.allowed_digits[cell] & !eliminations[cell]
            } else {
                0
            }
        });
        let mut placed = [0; 9];
        for (cell, &digit) in board.iter().enumerate().filter(|&(_, &digit)| digit != 0) {
            let bit = digit_bit(digit);
            let digit_cells = &mut placed[usize::from(digit - 1)];
            if self.allowed_digits[cell] & bit == 0 || self.peers[cell] & *digit_cells != 0 {
                return Err(VariantPositionError::Puzzle(Analysis::Conflict));
            }
            *digit_cells |= 1 << cell;
            for peer in cells_in(self.peers[cell]) {
                masks[peer] &= !bit;
            }
        }
        for cage in &self.cages {
            if !(!self.doubler_houses.is_empty() && cage.doubler_weighted)
                && !cage.permits_placements(&board)
            {
                return Err(VariantPositionError::Puzzle(Analysis::Conflict));
            }
        }
        for pair in &self.pairs {
            let [first, second] = pair.cells.map(|cell| board[cell]);
            if first != 0 && second != 0 && !pair.permits(first, second) {
                return Err(VariantPositionError::Puzzle(Analysis::Conflict));
            }
        }
        for line in &self.lines {
            if self.halvers && line.region_sum_parts().is_some() {
                continue;
            }
            let len = line.cells.len();
            let mut domains = [DIGITS; CELLS];
            let line_domains = &mut domains[..len];
            for (domain, &cell) in line_domains.iter_mut().zip(&line.cells) {
                if board[cell] != 0 {
                    *domain = digit_bit(board[cell]);
                }
            }
            if line_domains.iter().any(|&domain| domain != DIGITS) {
                let mut support = [0; CELLS];
                line.support(line_domains, &mut support[..len]);
                if support[0] == 0 {
                    return Err(VariantPositionError::Puzzle(Analysis::Conflict));
                }
            }
        }
        for clue in &self.quadruples {
            let domains = clue.cells.map(|cell| {
                if board[cell] == 0 {
                    DIGITS
                } else {
                    digit_bit(board[cell])
                }
            });
            if !clue.has_assignment(domains) {
                return Err(VariantPositionError::Puzzle(Analysis::Conflict));
            }
        }
        for (_, cells) in self.entropy_windows() {
            let domains = cells.map(|cell| match board[cell] {
                0 => DIGITS,
                digit => digit_bit(digit),
            });
            if super::global_entropy::support_in_groups(domains, self.global_entropy_groups)[0] == 0
            {
                return Err(VariantPositionError::Puzzle(Analysis::Conflict));
            }
        }
        for (_, cells, group) in self.entropy_group_windows() {
            let domains = cells.map(|cell| match board[cell] {
                0 => DIGITS,
                digit => digit_bit(digit),
            });
            if super::global_entropy::support_repeated_group(domains, group)[0] == 0 {
                return Err(VariantPositionError::Puzzle(Analysis::Conflict));
            }
        }
        if let Some(clue) = &self.lettered_quadruples {
            let domains = board.map(|digit| if digit == 0 { DIGITS } else { digit_bit(digit) });
            if !clue.permits(&domains) {
                return Err(VariantPositionError::Puzzle(Analysis::Conflict));
            }
        }
        let mut position = SearchPosition {
            board,
            masks,
            shades: [0; CELLS],
            doubler_domains: if self.doubler_houses.is_empty() {
                [0; CELLS]
            } else {
                doubler_marks.map(|mark| match mark {
                    1 => 1,
                    2 => 2,
                    _ => 3,
                })
            },
            invalid: false,
        };
        self.restrict_domains(&mut position, SearchMode::PreserveTraversal);
        if position.invalid
            || !self.doubler_houses.is_empty() && position.doubler_domains.contains(&0)
        {
            return Err(VariantPositionError::Puzzle(Analysis::Conflict));
        }
        if self.sandwich_regions.iter().any(|rule| {
            cells_in(rule.mask()).all(|cell| board[cell] != 0) && !rule.permits_complete(&board)
        }) {
            return Err(VariantPositionError::Puzzle(Analysis::Conflict));
        }
        Ok(position)
    }

    fn search<D: Iterator<Item = u8>>(
        &self,
        mut position: SearchPosition,
        limit: u8,
        nodes: &mut u32,
        record: &mut impl FnMut(Board),
        mode: SearchMode<'_>,
        order: &mut impl FnMut(u16) -> D,
    ) -> Option<u8> {
        *nodes = nodes.checked_sub(1)?;
        if position.invalid {
            return Some(0);
        }
        if self.sandwich_regions.iter().any(|rule| {
            cells_in(rule.mask()).all(|cell| position.board[cell] != 0)
                && !rule.permits_complete(&position.board)
        }) {
            return Some(0);
        }
        // MRV already selects a forced cell next. Place it before repeating
        // the complete house scan, which is useful at genuine branch points.
        if !matches!(mode, SearchMode::PreserveTraversal)
            && !position.masks.iter().any(|mask| mask.is_power_of_two())
            && !self.restrict_search_houses(&mut position, mode)
        {
            return Some(0);
        }
        if self.doubler_houses.len() == 27 {
            if position.doubler_domains.contains(&0) {
                return Some(0);
            }
            if let Some(cells) = self.doubler_branch_cells(&position) {
                let mut count = 0;
                for selected in cells {
                    let mut child = position.clone();
                    // Every row has exactly one Doubler. Selecting one cell
                    // fixes the other eight cells in that row as non-Doublers.
                    let row = selected / 9;
                    for cell in row * 9..row * 9 + 9 {
                        child.doubler_domains[cell] = if cell == selected { 2 } else { 1 };
                    }
                    self.restrict_domains(&mut child, mode);
                    count += self.search(child, limit - count, nodes, record, mode, order)?;
                    if count == limit {
                        break;
                    }
                }
                return Some(count);
            }
        }
        let next = position
            .board
            .iter()
            .enumerate()
            .filter(|&(_, &digit)| digit == 0)
            .min_by_key(|&(cell, _)| {
                // At equal MRV and peer degree, prefer cells that participate
                // in more rule lines. Seeded generation keeps row-major ties.
                let degree = if matches!(mode, SearchMode::Verify(_)) {
                    self.peers[cell].count_ones()
                } else {
                    0
                };
                let line_degree = if matches!(mode, SearchMode::Verify(_)) {
                    self.search_degree[cell]
                } else {
                    0
                };
                (
                    position.masks[cell].count_ones(),
                    std::cmp::Reverse(degree),
                    std::cmp::Reverse(line_degree),
                )
            });
        let Some((cell, _)) = next else {
            if self
                .colored_groups
                .as_ref()
                .is_some_and(|rule| !rule.permits_complete(&position.board, &position.shades))
            {
                return Some(0);
            }
            if self
                .neighbor_matches
                .iter()
                .any(|clue| !clue.permits(&position.board))
                || self
                    .conditional_neighbors
                    .iter()
                    .any(|rule| !rule.permits(&position.board))
            {
                return Some(0);
            }
            if self
                .magic_squares
                .iter()
                .any(|square| !square.permits(&position.board))
            {
                return Some(0);
            }
            if self
                .unknown_cage_sums
                .iter()
                .any(|rule| !rule.permits(&position.board))
            {
                return Some(0);
            }
            if self
                .sandwich_regions
                .iter()
                .any(|rule| !rule.permits_complete(&position.board))
            {
                return Some(0);
            }
            if self
                .lettered_quadruples
                .as_ref()
                .is_some_and(|clue| !clue.permits(&position.board.map(digit_bit)))
            {
                return Some(0);
            }
            record(position.board);
            return Some(1);
        };
        let mut count = 0;
        for digit in order(position.masks[cell]) {
            let child = self.propagate_placement_with_mode(&position, cell, digit, mode);
            count += self.search(child, limit - count, nodes, record, mode, order)?;
            if count == limit {
                break;
            }
        }
        Some(count)
    }

    /// Apply one candidate and propagate clue support without branching.
    pub(super) fn propagate_placement(
        &self,
        position: &SearchPosition,
        cell: usize,
        digit: u8,
    ) -> SearchPosition {
        self.propagate_placement_with_mode(position, cell, digit, SearchMode::PreserveTraversal)
    }

    fn propagate_placement_with_mode(
        &self,
        position: &SearchPosition,
        cell: usize,
        digit: u8,
        mode: SearchMode<'_>,
    ) -> SearchPosition {
        let mut child = position.clone();
        child.board[cell] = digit;
        child.masks[cell] = 0;
        let bit = digit_bit(digit);
        for peer in cells_in(self.peers[cell]) {
            child.masks[peer] &= !bit;
        }
        self.restrict_domains(&mut child, mode);
        child
    }

    // Exact search can use forced house domains without changing public
    // candidates or deciding which human techniques the logical solver uses.
    fn restrict_search_houses(&self, position: &mut SearchPosition, mode: SearchMode<'_>) -> bool {
        loop {
            if position.invalid
                || (0..CELLS).any(|cell| position.board[cell] == 0 && position.masks[cell] == 0)
            {
                return false;
            }
            let mut changed = false;
            for &index in &self.search_houses {
                let house = &self.houses[index];
                let (mut placed, mut supported, mut repeated) = (0, 0, 0);
                for &cell in &house.cells {
                    let digit = position.board[cell];
                    if digit != 0 {
                        placed |= digit_bit(digit);
                    }
                    let mask = position.masks[cell];
                    repeated |= supported & mask;
                    supported |= mask;
                }
                let missing = DIGITS & !placed;
                if missing & !supported != 0 {
                    return false;
                }
                let singles = missing & !repeated;
                if singles == 0 {
                    continue;
                }
                for &cell in &house.cells {
                    let forced = position.masks[cell] & singles;
                    if forced != 0 {
                        // Two missing digits cannot both occupy this one cell.
                        if !forced.is_power_of_two() {
                            return false;
                        }
                        if position.masks[cell] == forced {
                            continue;
                        }
                        position.masks[cell] = forced;
                        changed = true;
                    }
                }
            }
            if !changed {
                return true;
            }
            self.restrict_domains(position, mode);
            if position.invalid {
                return false;
            }
        }
    }

    fn restrict_kropki_counters(&self, position: &mut SearchPosition) -> bool {
        let mut changed = false;
        for counter in &self.kropki_counters {
            let domains: [u16; 9] = std::array::from_fn(|index| {
                let cell = counter.cells[index];
                match position.board[cell] {
                    0 => position.masks[cell],
                    digit => digit_bit(digit),
                }
            });
            let mut supported = [0u16; 9];
            let mut found = false;
            for pattern in &counter.patterns {
                if pattern
                    .iter()
                    .zip(domains)
                    .all(|(&digit, domain)| domain & digit_bit(digit) != 0)
                {
                    found = true;
                    for (mask, &digit) in supported.iter_mut().zip(pattern) {
                        *mask |= digit_bit(digit);
                    }
                }
            }
            if !found {
                position.invalid = true;
                return changed;
            }
            for (&cell, &mask) in counter.cells.iter().zip(&supported) {
                if position.board[cell] == 0 && position.masks[cell] != mask {
                    position.masks[cell] = mask;
                    changed = true;
                }
            }
        }
        changed
    }

    fn restrict_domains(&self, position: &mut SearchPosition, mode: SearchMode<'_>) {
        // Verification can join rules with the same assignment. Public
        // candidates and logical gates keep their per-rule support.
        let verify = matches!(mode, SearchMode::Verify(_));
        let join_windows = verify && self.global_entropy.is_some();
        loop {
            if position.invalid {
                return;
            }
            let mut changed = false;
            if !self.doubler_houses.is_empty() {
                changed |= self.restrict_doubler_houses(position);
                if position.doubler_domains.contains(&0) {
                    return;
                }
            }
            for cage in &self.cages {
                if cage.doubler_weighted && !self.doubler_houses.is_empty() {
                    changed |= cage.restrict_with_doublers(position);
                } else {
                    cage.restrict(position);
                }
                if !self.doubler_houses.is_empty() && position.doubler_domains.contains(&0) {
                    return;
                }
            }
            if !self.doubler_houses.is_empty() {
                changed |= self.restrict_doubler_digits(position);
                if position.doubler_domains.contains(&0) {
                    return;
                }
                changed |= self.restrict_nudge_pairs(position);
                if position.invalid || position.doubler_domains.contains(&0) {
                    return;
                }
                changed |= self.restrict_value_distincts(position);
                if position.invalid || position.doubler_domains.contains(&0) {
                    return;
                }
            }
            for pair in &self.pairs {
                let domains = pair.cells.map(|cell| match position.board[cell] {
                    0 => position.masks[cell],
                    digit => digit_bit(digit),
                });
                let supported = pair.restrict(domains);
                for (cell, mask) in pair.cells.into_iter().zip(supported) {
                    if position.board[cell] == 0 && position.masks[cell] != mask {
                        position.masks[cell] = mask;
                        changed = true;
                    }
                }
            }
            if !self.kropki_counters.is_empty() {
                changed |= self.restrict_kropki_counters(position);
                if position.invalid {
                    return;
                }
            }
            for line in &self.lines {
                if self.halvers && line.region_sum_parts().is_some() {
                    continue;
                }
                let len = line.cells.len();
                let mut domains = [0; CELLS];
                let line_domains = &mut domains[..len];
                for (domain, &cell) in line_domains.iter_mut().zip(&line.cells) {
                    *domain = match position.board[cell] {
                        0 => position.masks[cell],
                        digit => digit_bit(digit),
                    };
                }
                let mut support = [0; CELLS];
                if verify {
                    line.support_exact(line_domains, &mut support[..len]);
                } else {
                    line.support(line_domains, &mut support[..len]);
                }
                for (&cell, &mask) in line.cells.iter().zip(&support) {
                    if position.board[cell] == 0 && position.masks[cell] != mask {
                        position.masks[cell] = mask;
                        changed = true;
                    }
                }
            }
            if self.halvers {
                changed |= self.restrict_halver_region_sums(position);
                if position.invalid {
                    return;
                }
            }
            if !self.zippers.is_empty() {
                changed |= self.restrict_zippers(position);
                if position.invalid {
                    return;
                }
            }
            for rule in &self.sandwich_regions {
                let domains = std::array::from_fn(|cell| match position.board[cell] {
                    0 => position.masks[cell],
                    digit => digit_bit(digit),
                });
                let mut support = [0; CELLS];
                rule.support(&domains, &mut support);
                for cell in cells_in(rule.mask()) {
                    if position.board[cell] == 0 && position.masks[cell] != support[cell] {
                        position.masks[cell] = support[cell];
                        changed = true;
                    }
                }
            }
            if let SearchMode::Verify(renban_sums) = mode {
                for join in renban_sums {
                    let cells = join.cells();
                    let mut domains = [0; 9];
                    for (&cell, mask) in cells.iter().zip(&mut domains) {
                        *mask = match position.board[cell] {
                            0 => position.masks[cell],
                            digit => digit_bit(digit),
                        };
                    }
                    let supported = join.support(&domains[..cells.len()]);
                    for (&cell, mask) in cells.iter().zip(supported.masks) {
                        if position.board[cell] == 0 && position.masks[cell] != mask {
                            position.masks[cell] = mask;
                            changed = true;
                        }
                    }
                }
            }
            for clue in &self.quadruples {
                let domains = clue.cells.map(|cell| match position.board[cell] {
                    0 => position.masks[cell],
                    digit => digit_bit(digit),
                });
                let supported = if join_windows {
                    clue.support_with_entropy(domains)
                } else {
                    clue.support(domains)
                };
                for (cell, mask) in clue.cells.into_iter().zip(supported) {
                    if position.board[cell] == 0 && position.masks[cell] != mask {
                        position.masks[cell] = mask;
                        changed = true;
                    }
                }
            }
            if let Some(clue) = &self.lettered_quadruples {
                let domains = std::array::from_fn(|cell| match position.board[cell] {
                    0 => position.masks[cell],
                    digit => digit_bit(digit),
                });
                if let Some(support) = clue.support(&domains) {
                    for (cell, mask) in support.into_iter().enumerate() {
                        if position.board[cell] == 0 && position.masks[cell] != mask {
                            position.masks[cell] = mask;
                            changed = true;
                        }
                    }
                } else if !clue.permits(&domains) {
                    position.masks.fill(0);
                    return;
                }
            }
            for (_, cells) in self.entropy_windows() {
                let domains = cells.map(|cell| match position.board[cell] {
                    0 => position.masks[cell],
                    digit => digit_bit(digit),
                });
                for (cell, mask) in cells
                    .into_iter()
                    .zip(super::global_entropy::support_in_groups(
                        domains,
                        self.global_entropy_groups,
                    ))
                {
                    if position.board[cell] == 0 && position.masks[cell] != mask {
                        position.masks[cell] = mask;
                        changed = true;
                    }
                }
            }
            for (_, cells, group) in self.entropy_group_windows() {
                let domains = cells.map(|cell| match position.board[cell] {
                    0 => position.masks[cell],
                    digit => digit_bit(digit),
                });
                for (cell, mask) in
                    cells
                        .into_iter()
                        .zip(super::global_entropy::support_repeated_group(
                            domains, group,
                        ))
                {
                    if position.board[cell] == 0 && position.masks[cell] != mask {
                        position.masks[cell] = mask;
                        changed = true;
                    }
                }
            }
            for clue in &self.neighbor_matches {
                match clue.restrict(&position.board, &mut position.masks) {
                    Ok(restricted) => changed |= restricted,
                    Err(()) => {
                        position.masks.fill(0);
                        return;
                    }
                }
            }
            for rule in &self.conditional_neighbors {
                match rule.restrict(&position.board, &mut position.masks) {
                    Ok(restricted) => changed |= restricted,
                    Err(()) => {
                        position.masks.fill(0);
                        return;
                    }
                }
            }
            for clue in &self.counting_circles {
                changed |= self.restrict_counting_circles(position, clue);
                if position.invalid {
                    return;
                }
            }
            for square in &self.magic_squares {
                match square.restrict(&position.board, &mut position.masks) {
                    Ok(restricted) => changed |= restricted,
                    Err(()) => {
                        position.masks.fill(0);
                        return;
                    }
                }
            }
            for cage_sums in &self.unknown_cage_sums {
                match cage_sums.restrict(&position.board, &mut position.masks) {
                    Ok(restricted) => changed |= restricted,
                    Err(()) => {
                        position.masks.fill(0);
                        return;
                    }
                }
            }
            for row_indexer in &self.row_indexers {
                match row_indexer.restrict(&position.board, &mut position.masks) {
                    Ok(restricted) => changed |= restricted,
                    Err(()) => {
                        position.masks.fill(0);
                        return;
                    }
                }
            }
            if !changed {
                break;
            }
        }
    }

    fn restrict_counting_circles(
        &self,
        position: &mut SearchPosition,
        clue: &CountingCirclesConstraint,
    ) -> bool {
        let mut changed = false;
        for digit in 1..=9 {
            let bit = digit_bit(digit);
            let placed = clue.cells.iter().filter(|&&cell| position.board[cell] == digit).count();
            let possible: Vec<_> = clue.cells.iter().copied().filter(|&cell| {
                position.board[cell] == 0 && position.masks[cell] & bit != 0
            }).collect();
            if placed > usize::from(digit) ||
                placed > 0 && placed + possible.len() < usize::from(digit) {
                position.invalid = true;
                return changed;
            }
            if placed == 0 && possible.len() < usize::from(digit) || placed == usize::from(digit) {
                for cell in possible {
                    position.masks[cell] &= !bit;
                    changed = true;
                }
            } else if placed > 0 && placed + possible.len() == usize::from(digit) {
                for cell in possible {
                    let supported = position.masks[cell] & bit;
                    changed |= position.masks[cell] != supported;
                    position.masks[cell] = supported;
                }
            }
            if clue.cells.iter().any(|&cell| position.board[cell] == 0 && position.masks[cell] == 0) {
                position.invalid = true;
                return changed;
            }
        }
        changed
    }

    fn restrict_zippers(&self, position: &mut SearchPosition) -> bool {
        let has_doublers = !self.doubler_houses.is_empty();
        let mut changed = false;
        for cells in &self.zippers {
            let mut digit_support = [0u16; CELLS];
            let mut status_support = [0u8; CELLS];
            let center_start = (cells.len() - 1) / 2;
            let center_end = cells.len() / 2;
            let center_cells = if center_start == center_end {
                [Some(cells[center_start]), None]
            } else {
                [Some(cells[center_start]), Some(cells[center_end])]
            };
            let domains = |cell: usize| {
                let digits = match position.board[cell] {
                    0 => position.masks[cell],
                    digit => digit_bit(digit),
                };
                let statuses = if has_doublers {
                    position.doubler_domains[cell]
                } else {
                    1
                };
                (digits, statuses)
            };
            let supports = |first: usize, second: Option<usize>, total: usize| {
                let (first_digits, first_statuses) = domains(first);
                let (second_digits, second_statuses) = second.map_or((0, 1), domains);
                let mut result = (0u16, 0u16, 0u8, 0u8);
                for first_digit in 1..=9 {
                    if first_digits & digit_bit(first_digit) == 0 {
                        continue;
                    }
                    for first_doubler in [1u8, 2] {
                        if first_statuses & first_doubler == 0 {
                            continue;
                        }
                        let first_value =
                            usize::from(first_digit) * if first_doubler == 2 { 2 } else { 1 };
                        if second.is_some() {
                            for second_digit in 1..=9 {
                                if second_digits & digit_bit(second_digit) == 0 {
                                    continue;
                                }
                                for second_doubler in [1u8, 2] {
                                    if second_statuses & second_doubler == 0 {
                                        continue;
                                    }
                                    let second_value = usize::from(second_digit)
                                        * if second_doubler == 2 { 2 } else { 1 };
                                    if first_value + second_value == total {
                                        result.0 |= digit_bit(first_digit);
                                        result.1 |= digit_bit(second_digit);
                                        result.2 |= first_doubler;
                                        result.3 |= second_doubler;
                                    }
                                }
                            }
                        } else if first_value == total {
                            result.0 |= digit_bit(first_digit);
                            result.2 |= first_doubler;
                        }
                    }
                }
                result
            };

            for total in 2..=36 {
                let center_support = supports(center_cells[0].unwrap(), center_cells[1], total);
                if center_support.0 == 0 || center_cells[1].is_some() && center_support.1 == 0 {
                    continue;
                }
                let mut pair_support = Vec::with_capacity(cells.len() / 2);
                let mut supported = true;
                for index in 0..center_start {
                    let pair = supports(cells[index], Some(cells[cells.len() - 1 - index]), total);
                    if pair.0 == 0 || pair.1 == 0 {
                        supported = false;
                        break;
                    }
                    pair_support.push((index, pair));
                }
                if !supported {
                    continue;
                }
                let center_a = center_cells[0].unwrap();
                digit_support[center_a] |= center_support.0;
                status_support[center_a] |= center_support.2;
                if let Some(center_b) = center_cells[1] {
                    digit_support[center_b] |= center_support.1;
                    status_support[center_b] |= center_support.3;
                }
                for (index, pair) in pair_support {
                    let other = cells.len() - 1 - index;
                    digit_support[cells[index]] |= pair.0;
                    digit_support[cells[other]] |= pair.1;
                    status_support[cells[index]] |= pair.2;
                    status_support[cells[other]] |= pair.3;
                }
            }

            for &cell in cells {
                if digit_support[cell] == 0 || has_doublers && status_support[cell] == 0 {
                    position.invalid = true;
                    return true;
                }
                if position.board[cell] == 0 {
                    let next = position.masks[cell] & digit_support[cell];
                    changed |= next != position.masks[cell];
                    position.masks[cell] = next;
                } else if digit_support[cell] & digit_bit(position.board[cell]) == 0 {
                    position.invalid = true;
                    return true;
                }
                if has_doublers {
                    let next = position.doubler_domains[cell] & status_support[cell];
                    changed |= next != position.doubler_domains[cell];
                    position.doubler_domains[cell] = next;
                    if next == 0 {
                        position.invalid = true;
                        return true;
                    }
                }
            }
        }
        changed
    }

    fn restrict_halver_region_sums(&self, position: &mut SearchPosition) -> bool {
        const MAX_SUM_PER_CELL: usize = 18;
        let mut changed = false;
        for line in &self.lines {
            let Some(parts) = line.region_sum_parts() else {
                continue;
            };
            let max_sum = line.cells.len() * MAX_SUM_PER_CELL;
            let mut part_prefixes = Vec::with_capacity(parts.len());
            let mut part_options = Vec::with_capacity(parts.len());
            let mut common_totals = vec![true; max_sum + 1];

            for part in parts {
                let cells = &line.cells[part.clone()];
                let mut options = Vec::with_capacity(cells.len());
                let mut prefix = vec![vec![false; max_sum + 1]; cells.len() + 1];
                prefix[0][0] = true;
                for (index, &cell) in cells.iter().enumerate() {
                    let digit_mask = match position.board[cell] {
                        0 => position.masks[cell],
                        digit => digit_bit(digit),
                    };
                    let statuses = position.doubler_domains[cell];
                    let mut cell_options = Vec::new();
                    for digit in digits(digit_mask) {
                        for status in [1u8, 2] {
                            if statuses & status == 0 {
                                continue;
                            }
                            let contribution = usize::from(digit) * if status == 2 { 1 } else { 2 };
                            cell_options.push((digit, status, contribution));
                            for sum in 0..=max_sum - contribution {
                                if prefix[index][sum] {
                                    prefix[index + 1][sum + contribution] = true;
                                }
                            }
                        }
                    }
                    if cell_options.is_empty() {
                        position.invalid = true;
                        return true;
                    }
                    options.push(cell_options);
                }
                for (total, possible) in common_totals.iter_mut().enumerate() {
                    *possible &= prefix[cells.len()][total];
                }
                part_prefixes.push(prefix);
                part_options.push(options);
            }

            if !common_totals.iter().any(|&possible| possible) {
                position.invalid = true;
                return true;
            }

            for (part_index, part) in parts.iter().enumerate() {
                let cells = &line.cells[part.clone()];
                let options = &part_options[part_index];
                let prefix = &part_prefixes[part_index];
                let mut suffix = vec![vec![false; max_sum + 1]; cells.len() + 1];
                suffix[cells.len()][0] = true;
                for index in (0..cells.len()).rev() {
                    for &(_, _, contribution) in &options[index] {
                        for sum in 0..=max_sum - contribution {
                            if suffix[index + 1][sum] {
                                suffix[index][sum + contribution] = true;
                            }
                        }
                    }
                }

                for (index, &cell) in cells.iter().enumerate() {
                    let mut digit_support = 0u16;
                    let mut status_support = 0u8;
                    for &(digit, status, contribution) in &options[index] {
                        let supported = (0..=max_sum - contribution).any(|before| {
                            prefix[index][before]
                                && (0..=max_sum - before - contribution).any(|after| {
                                    suffix[index + 1][after]
                                        && common_totals[before + contribution + after]
                                })
                        });
                        if supported {
                            digit_support |= digit_bit(digit);
                            status_support |= status;
                        }
                    }
                    if digit_support == 0 || status_support == 0 {
                        position.invalid = true;
                        return true;
                    }
                    if position.board[cell] == 0 {
                        let next = position.masks[cell] & digit_support;
                        changed |= next != position.masks[cell];
                        position.masks[cell] = next;
                    }
                    let next = position.doubler_domains[cell] & status_support;
                    changed |= next != position.doubler_domains[cell];
                    position.doubler_domains[cell] = next;
                }
            }
        }
        changed
    }

    fn restrict_doubler_houses(&self, position: &mut SearchPosition) -> bool {
        let mut changed = false;
        for &house_index in &self.doubler_houses {
            let house = &self.houses[house_index];
            let selected: Vec<_> = house
                .cells
                .iter()
                .copied()
                .filter(|&cell| position.doubler_domains[cell] == 2)
                .collect();
            let possible: Vec<_> = house
                .cells
                .iter()
                .copied()
                .filter(|&cell| position.doubler_domains[cell] & 2 != 0)
                .collect();
            if selected.len() > 1 || possible.is_empty() {
                position.doubler_domains[house.cells[0]] = 0;
                return true;
            }
            if selected.len() == 1 {
                let selected = selected[0];
                for &cell in &house.cells {
                    let next = if cell == selected {
                        2
                    } else {
                        position.doubler_domains[cell] & 1
                    };
                    changed |= next != position.doubler_domains[cell];
                    position.doubler_domains[cell] = next;
                }
            } else if possible.len() == 1 {
                let selected = possible[0];
                position.doubler_domains[selected] = 2;
                changed = true;
            }
        }
        changed
    }

    fn restrict_doubler_digits(&self, position: &mut SearchPosition) -> bool {
        let selected: Vec<_> = (0..CELLS)
            .filter(|&cell| position.doubler_domains[cell] == 2)
            .collect();
        if selected.is_empty() {
            return false;
        }
        let domains: Vec<_> = selected
            .iter()
            .map(|&cell| match position.board[cell] {
                0 => position.masks[cell],
                digit => digit_bit(digit),
            })
            .collect();
        let supported = super::cages::distinct_support(
            &domains,
            (1..=DIGITS).filter(|set| set.count_ones() as usize == selected.len()),
        );
        if supported[..selected.len()].contains(&0) {
            position.doubler_domains[selected[0]] = 0;
            return true;
        }
        let mut changed = false;
        for (&cell, &mask) in selected.iter().zip(&supported[..selected.len()]) {
            if position.board[cell] == 0 {
                changed |= mask != position.masks[cell];
                position.masks[cell] = mask;
            } else if mask & digit_bit(position.board[cell]) == 0 {
                position.doubler_domains[cell] = 0;
                return true;
            }
        }
        changed
    }

    fn restrict_nudge_pairs(&self, position: &mut SearchPosition) -> bool {
        let mut changed = false;
        for pair in &self.nudge_pairs {
            let mut digit_support = [0u16; 2];
            let mut status_support = [0u8; 2];
            for (end, &cell) in pair.cells.iter().enumerate() {
                let digit_mask = match position.board[cell] {
                    0 => position.masks[cell],
                    digit => digit_bit(digit),
                };
                for digit in digits(digit_mask) {
                    for status in [1u8, 2] {
                        if position.doubler_domains[cell] & status == 0 {
                            continue;
                        }
                        let value = digit + u8::from(status == 2);
                        let other_cell = pair.cells[1 - end];
                        let other_digits = match position.board[other_cell] {
                            0 => position.masks[other_cell],
                            other => digit_bit(other),
                        };
                        let supported = digits(other_digits).any(|other_digit| {
                            [1u8, 2].into_iter().any(|other_status| {
                                position.doubler_domains[other_cell] & other_status != 0
                                    && nudge_pair_permits(
                                        pair.relation,
                                        value,
                                        other_digit + u8::from(other_status == 2),
                                    )
                            })
                        });
                        if supported {
                            digit_support[end] |= digit_bit(digit);
                            status_support[end] |= status;
                        }
                    }
                }
            }
            for (end, &cell) in pair.cells.iter().enumerate() {
                if digit_support[end] == 0 || status_support[end] == 0 {
                    position.invalid = true;
                    return true;
                }
                if position.board[cell] == 0 {
                    let next = position.masks[cell] & digit_support[end];
                    changed |= next != position.masks[cell];
                    position.masks[cell] = next;
                } else if digit_support[end] & digit_bit(position.board[cell]) == 0 {
                    position.invalid = true;
                    return true;
                }
                let next = position.doubler_domains[cell] & status_support[end];
                changed |= next != position.doubler_domains[cell];
                position.doubler_domains[cell] = next;
            }
        }
        changed
    }

    fn restrict_value_distincts(&self, position: &mut SearchPosition) -> bool {
        let mut changed = false;
        for cells in &self.value_distincts {
            let options: Vec<Vec<(u8, u8, u8)>> = cells
                .iter()
                .map(|&cell| {
                    let digit_mask = match position.board[cell] {
                        0 => position.masks[cell],
                        digit => digit_bit(digit),
                    };
                    let mut cell_options = Vec::new();
                    for digit in digits(digit_mask) {
                        for status in [1u8, 2] {
                            if position.doubler_domains[cell] & status != 0 {
                                cell_options.push((digit, status, digit + u8::from(status == 2)));
                            }
                        }
                    }
                    cell_options
                })
                .collect();
            let value_domains: Vec<u16> = options
                .iter()
                .map(|cell_options| {
                    cell_options
                        .iter()
                        .fold(0, |mask, &(_, _, value)| mask | (1 << (value - 1)))
                })
                .collect();
            let mut digit_support = vec![0u16; cells.len()];
            let mut status_support = vec![0u8; cells.len()];
            for (index, cell_options) in options.iter().enumerate() {
                for &(digit, status, value) in cell_options {
                    if has_distinct_value_assignment(&value_domains, Some((index, value))) {
                        digit_support[index] |= digit_bit(digit);
                        status_support[index] |= status;
                    }
                }
            }
            for (index, &cell) in cells.iter().enumerate() {
                if digit_support[index] == 0 || status_support[index] == 0 {
                    position.invalid = true;
                    return true;
                }
                if position.board[cell] == 0 {
                    let next = position.masks[cell] & digit_support[index];
                    changed |= next != position.masks[cell];
                    position.masks[cell] = next;
                } else if digit_support[index] & digit_bit(position.board[cell]) == 0 {
                    position.invalid = true;
                    return true;
                }
                let next = position.doubler_domains[cell] & status_support[index];
                changed |= next != position.doubler_domains[cell];
                position.doubler_domains[cell] = next;
            }
        }
        changed
    }

    fn doubler_branch_cells(&self, position: &SearchPosition) -> Option<Vec<usize>> {
        let mut best = None;
        for &house_index in &self.doubler_houses {
            let house = &self.houses[house_index];
            if house
                .cells
                .iter()
                .any(|&cell| position.doubler_domains[cell] == 2)
            {
                continue;
            }
            let candidates: Vec<_> = house
                .cells
                .iter()
                .copied()
                .filter(|&cell| position.doubler_domains[cell] & 2 != 0)
                .collect();
            if candidates.is_empty() {
                return None;
            }
            if best
                .as_ref()
                .is_none_or(|current: &Vec<usize>| candidates.len() < current.len())
            {
                best = Some(candidates);
            }
        }
        best
    }
}

fn nudge_pair_permits(relation: NudgePairRelation, first: u8, second: u8) -> bool {
    match relation {
        NudgePairRelation::Consecutive => first.abs_diff(second) == 1,
        NudgePairRelation::RatioTwo => first.max(second) == 2 * first.min(second),
        NudgePairRelation::MinimumDifference(minimum) => first.abs_diff(second) >= minimum,
    }
}

fn has_distinct_value_assignment(domains: &[u16], fixed: Option<(usize, u8)>) -> bool {
    if domains.len() > 10 {
        return false;
    }
    let mut domains = domains.to_vec();
    if let Some((cell, value)) = fixed {
        if !(1..=10).contains(&value) || cell >= domains.len() {
            return false;
        }
        let bit = 1 << (value - 1);
        if domains[cell] & bit == 0 {
            return false;
        }
        domains[cell] = bit;
    }

    fn augment(cell: usize, domains: &[u16], matched: &mut [Option<usize>; 10], seen: &mut u16) -> bool {
        let mut choices = domains[cell] & 0x03ff & !*seen;
        while choices != 0 {
            let value = choices.trailing_zeros() as usize;
            let bit = 1 << value;
            choices &= !bit;
            *seen |= bit;
            if matched[value].is_none_or(|previous| augment(previous, domains, matched, seen)) {
                matched[value] = Some(cell);
                return true;
            }
        }
        false
    }

    let mut matched = [None; 10];
    for cell in 0..domains.len() {
        let mut seen = 0;
        if !augment(cell, &domains, &mut matched, &mut seen) {
            return false;
        }
    }
    true
}

#[cfg(test)]
mod exact_house_tests {
    use super::*;
    use crate::{PuzzleRule, VariantPuzzle};

    #[test]
    fn retained_regions_do_not_reintroduce_removed_distinctness() {
        let solution = std::array::from_fn(|cell| ((cell / 9 + cell % 9) % 9 + 1) as u8);
        let mut givens = solution;
        givens[3] = 0;
        givens[9] = 0;
        let mut definition = VariantPuzzle::classic(givens);
        // A Latin completion repeats 2 in the first part and has 4 in the
        // second. Both parts must still sum to 4 without the box rule.
        definition.rules.push(PuzzleRule::RegionSum {
            cells: vec![1, 9, 3],
            group_by_region: false,
            segments: None,
        });
        let reduced = definition.compile_with_regions(false).unwrap();
        assert_eq!(reduced.houses.len(), 27);
        assert_eq!(reduced.search_houses.len(), 18);
        assert_eq!(
            reduced.analyze(&[0; CELLS], &[0; CELLS], 3),
            Ok(Analysis::Unique)
        );
        assert_eq!(reduced.solve(&[0; CELLS], &[0; CELLS], 3), Ok(solution));
        assert_eq!(
            definition
                .compile()
                .unwrap()
                .analyze(&[0; CELLS], &[0; CELLS], 1),
            Ok(Analysis::Conflict)
        );
    }
}

#[cfg(test)]
mod kropki_counter_tests {
    use super::*;
    use crate::{MarkedPairs, PuzzleRule, RegionLayout, VariantPuzzle, parse_givens};

    const PUBLISHED_SOLUTION: &str =
        "376241985195678234284539617612384579937165428758423196421796853863952741549817362";

    #[test]
    fn region_counter_digits_restrict_supported_assignments() {
        let mut puzzle = VariantPuzzle::classic([0; CELLS]);
        puzzle.rules.push(PuzzleRule::KropkiCounter {
            square_cells: vec![10],
            circle_cells: vec![1],
            shown_white_pairs: vec![[0, 1]],
        });

        let compiled = puzzle.compile().unwrap();
        let candidates = compiled.candidates(&[0; CELLS], &[0; CELLS]).unwrap();
        assert_eq!(
            crate::hints::digits(candidates[10]).collect::<Vec<_>>(),
            (1..=7).collect::<Vec<_>>(),
        );
        assert_eq!(
            crate::hints::digits(candidates[1]).collect::<Vec<_>>(),
            (1..=4).collect::<Vec<_>>(),
        );
    }

    #[test]
    fn published_kropki_counter_completion_satisfies_all_regions_and_dots() {
        let mut puzzle = VariantPuzzle::classic([0; CELLS]);
        puzzle.regions = RegionLayout::Jigsaw {
            regions: vec![
                vec![0, 1, 2, 10, 11, 19, 20, 28, 29],
                vec![3, 4, 5, 6, 7, 12, 13, 21, 30],
                vec![8, 14, 15, 16, 17, 23, 24, 25, 26],
                vec![9, 18, 27, 36, 37, 45, 46, 47, 48],
                vec![22, 31, 38, 39, 40, 41, 42, 49, 58],
                vec![32, 33, 34, 35, 43, 44, 53, 62, 71],
                vec![50, 59, 67, 68, 73, 74, 75, 76, 77],
                vec![51, 52, 60, 61, 69, 70, 78, 79, 80],
                vec![54, 55, 56, 57, 63, 64, 65, 66, 72],
            ],
        };
        puzzle.rules = vec![
            PuzzleRule::Kropki {
                consecutive: MarkedPairs {
                    pairs: vec![[72, 73]],
                    negative: false,
                },
                ratio_two: MarkedPairs {
                    pairs: vec![[64, 65]],
                    negative: false,
                },
            },
            PuzzleRule::KropkiCounter {
                square_cells: vec![9, 80, 56, 11, 43, 49, 30, 17, 76],
                circle_cells: vec![18, 54, 0, 71, 51, 5, 76],
                shown_white_pairs: vec![[72, 73]],
            },
            PuzzleRule::Clone {
                groups: vec![vec![66, 10], vec![67, 11]],
            },
        ];

        let compiled = puzzle.compile().unwrap();
        let solution = parse_givens(PUBLISHED_SOLUTION).unwrap();
        assert_eq!(compiled.solve(&solution, &[0; CELLS], 100), Ok(solution));
    }
}

// For one digit subset, the remaining digits determine how many cells
// have been filled. Memoization avoids revisiting permutations of the prefix.
pub(crate) fn record_support<const N: usize, const CACHE: usize>(
    remaining: u16,
    candidates: &[u16],
    support: &mut [u16; N],
    possible: &mut [Option<bool>; CACHE],
) -> bool {
    if remaining == 0 {
        return true;
    }
    if let Some(found) = possible[remaining as usize] {
        return found;
    }
    let cell = candidates.len() - remaining.count_ones() as usize;
    let mut found = false;
    for digit in crate::hints::digits(candidates[cell] & remaining) {
        let bit = digit_bit(digit);
        if record_support(remaining ^ bit, candidates, support, possible) {
            support[cell] |= bit;
            found = true;
        }
    }
    possible[remaining as usize] = Some(found);
    found
}

#[cfg(test)]
mod doubler_tests {
    use super::*;
    use crate::{KillerCage, PuzzleRule, VariantPuzzle, parse_givens};

    const SOLUTION: &str =
        "135968274278134965649527183324691758781345692596782341412876539863259417957413826";

    fn mount_elbrus() -> (CompiledVariant, Board) {
        let solution = parse_givens(SOLUTION).unwrap();
        let cages = [
            ("R1C4 R2C4 R3C4 R4C1 R4C2 R4C3 R4C4", 39),
            ("R9C5 R9C6", 5),
            ("R5C9 R6C9", 3),
            ("R7C5 R8C5", 12),
            ("R5C7 R5C8", 15),
            ("R5C5 R5C6 R6C5", 17),
            ("R6C6 R6C7 R6C8 R7C6 R8C6", 26),
            ("R5C1 R6C1", 19),
            ("R7C2 R7C3 R8C2 R8C3", 15),
            ("R1C1 R1C2 R2C1", 6),
            ("R2C7 R2C8 R3C7 R3C8", 30),
            ("R7C7 R7C8 R8C7", 17),
            ("R1C6", 8),
        ]
        .map(|(cells, sum)| KillerCage {
            cells: cells
                .split_whitespace()
                .map(|cell| {
                    let bytes = cell.as_bytes();
                    usize::from(bytes[1] - b'1') * 9 + usize::from(bytes[3] - b'1')
                })
                .collect(),
            sum,
            ignored_cells: None,
        })
        .to_vec();
        let mut puzzle = VariantPuzzle::classic(solution);
        puzzle.rules = vec![
            PuzzleRule::KillerCages {
                cages,
                cover_grid: false,
                allow_repeats: false,
            },
            PuzzleRule::Doublers {},
        ];
        (puzzle.compile().unwrap(), solution)
    }

    fn authored_doubler_marks() -> Board {
        let mut marks = [1; CELLS];
        for cell in [3, 16, 19, 35, 36, 50, 60, 65, 76] {
            marks[cell] = 2;
        }
        marks
    }

    #[test]
    fn published_region_sum_halver_completion_has_one_modifier_assignment() {
        let solution = parse_givens(
            "465897231839215746172634895924576183618329457753148629386451972291783564547962318",
        )
        .unwrap();
        let paths = [
            vec![18, 9, 0, 10, 2, 3, 4],
            vec![27, 19, 20, 21, 12, 13, 22],
            vec![54, 63, 72, 73, 65, 66, 67],
            vec![55, 46, 47, 48, 49, 39, 40],
            vec![77, 68, 59, 60],
            vec![30, 29, 28],
            vec![14, 6, 7],
            vec![41, 33, 34, 26, 16],
            vec![44, 52, 61, 62],
        ];
        let mut puzzle = VariantPuzzle::classic(solution);
        puzzle.rules = paths
            .into_iter()
            .map(|cells| PuzzleRule::RegionSum {
                cells,
                group_by_region: false,
                segments: None,
            })
            .chain([PuzzleRule::Halvers {}])
            .collect();
        let compiled = puzzle.compile().unwrap();
        assert_eq!(
            compiled.analyze(&solution, &[0; CELLS], 100_000),
            Ok(Analysis::Unique)
        );
        assert_eq!(
            compiled.solve_unique(&solution, &[0; CELLS], 100_000),
            Ok(solution)
        );
        let mut selected_halver_is_supported = false;
        for cell in 0..CELLS {
            let mut marks = [0; CELLS];
            marks[cell] = 2;
            if compiled.analyze_with_marks(&solution, &[0; CELLS], &[0; CELLS], &marks, 100_000)
                == Ok(Analysis::Unique)
            {
                selected_halver_is_supported = true;
                break;
            }
        }
        assert!(selected_halver_is_supported);
    }

    #[test]
    fn halvers_reject_weighted_rules_without_value_semantics() {
        let mut puzzle = VariantPuzzle::classic([0; CELLS]);
        puzzle.rules = vec![
            PuzzleRule::RegionSum {
                cells: vec![0, 1, 2],
                group_by_region: false,
                segments: None,
            },
            PuzzleRule::Zipper {
                cells: vec![0, 1, 2],
            },
            PuzzleRule::Halvers {},
        ];
        assert!(puzzle.compile().is_err());
    }

    #[test]
    fn published_mount_elbrus_completion_has_one_weighted_doubler_assignment() {
        let (compiled, solution) = mount_elbrus();
        assert_eq!(
            compiled.analyze(&solution, &[0; CELLS], 100_000),
            Ok(Analysis::Unique)
        );
        assert_eq!(
            compiled.solve_unique(&solution, &[0; CELLS], 100_000),
            Ok(solution)
        );
        assert_eq!(
            compiled.analyze_with_marks(
                &solution,
                &[0; CELLS],
                &[0; CELLS],
                &authored_doubler_marks(),
                100_000
            ),
            Ok(Analysis::Unique)
        );
    }

    #[test]
    fn published_zipper_zipper_completion_has_one_weighted_doubler_assignment() {
        let solution = parse_givens(
            "495217638671834925283695174716529483829463751534781296948376512357142869162958347",
        )
        .unwrap();
        let paths = [
            vec![60, 69, 78],
            vec![61, 70, 79],
            vec![62, 71, 80],
            vec![0, 1, 2],
            vec![9, 10, 11],
            vec![18, 19, 20],
            vec![56, 55, 54, 64, 72, 73, 74],
            vec![23, 32, 33],
            vec![46, 47, 48, 57, 67],
            vec![29, 30, 39, 40, 49, 58, 59],
            vec![5, 14, 24],
        ];
        let mut puzzle = VariantPuzzle::classic(solution);
        puzzle.rules = paths
            .into_iter()
            .map(|cells| PuzzleRule::Zipper { cells })
            .chain([PuzzleRule::Doublers {}])
            .collect();
        let compiled = puzzle.compile().unwrap();
        assert_eq!(
            compiled.analyze(&solution, &[0; CELLS], 100_000),
            Ok(Analysis::Unique)
        );
    }

    #[test]
    fn doubler_marks_conflict_when_two_cells_in_a_row_are_selected() {
        let (compiled, solution) = mount_elbrus();
        let mut marks = authored_doubler_marks();
        marks[0] = 2;
        assert_eq!(
            compiled.analyze_with_marks(&solution, &[0; CELLS], &[0; CELLS], &marks, 100_000),
            Ok(Analysis::Conflict)
        );
    }

    #[test]
    fn partial_doubler_marks_conflict_when_selected_cells_repeat_a_digit() {
        let (compiled, solution) = mount_elbrus();
        let mut marks = [0; CELLS];
        marks[0] = 2;
        marks[12] = 2;
        assert_eq!(
            compiled.analyze_with_marks(&solution, &[0; CELLS], &[0; CELLS], &marks, 100_000),
            Ok(Analysis::Conflict)
        );
    }

    #[test]
    fn killer_total_validation_uses_the_doubler_rule() {
        let solution = parse_givens(SOLUTION).unwrap();
        let cage = KillerCage {
            cells: vec![0, 1],
            sum: 25,
            ignored_cells: None,
        };
        let mut ordinary = VariantPuzzle::classic(solution);
        ordinary.rules = vec![PuzzleRule::KillerCages {
            cages: vec![cage.clone()],
            cover_grid: false,
            allow_repeats: false,
        }];
        assert!(matches!(
            ordinary.compile(),
            Err(crate::VariantDefinitionError::InvalidCageSum(0))
        ));

        let mut doubled = ordinary;
        doubled.rules.push(PuzzleRule::Doublers {});
        assert!(doubled.compile().is_ok());

        let mut high_weighted_total = VariantPuzzle::classic(solution);
        high_weighted_total.rules = vec![
            PuzzleRule::KillerCages {
                cages: vec![KillerCage {
                    cells: (0..9).map(|row| row * 10).collect(),
                    sum: 90,
                    ignored_cells: None,
                }],
                cover_grid: false,
                allow_repeats: false,
            },
            PuzzleRule::Doublers {},
        ];
        assert!(high_weighted_total.compile().is_ok());
    }
}


#[cfg(test)]
mod nudge_tests {
    use super::*;
    use crate::{Diagonal, MarkedPairs, PuzzleRule, VariantPuzzle, parse_givens};

    const SOLUTION: &str =
        "491852637783469152256173498879516324514327869632948715965781243148235976327694581";
    const NUDGE_CELLS: [usize; 9] = [8, 10, 21, 29, 43, 49, 60, 68, 72];

    fn published_nudge() -> (CompiledVariant, Board) {
        let solution = parse_givens(SOLUTION).unwrap();
        let mut givens = [0; CELLS];
        givens[54] = 9;
        givens[60] = 2;
        let mut puzzle = VariantPuzzle::classic(givens);
        puzzle.rules = vec![
            PuzzleRule::Nudges {},
            PuzzleRule::DistinctCells {
                cells: vec![34, 35, 43, 52, 53],
                color: None,
            },
            PuzzleRule::DistinctCells {
                cells: vec![6, 7, 8],
                color: None,
            },
            PuzzleRule::DistinctCells {
                cells: vec![14],
                color: None,
            },
            PuzzleRule::Whispers {
                cells: vec![38, 29, 19],
                min_difference: 5,
            },
            PuzzleRule::Whispers {
                cells: vec![42, 33, 25],
                min_difference: 5,
            },
            PuzzleRule::Whispers {
                cells: vec![57, 66],
                min_difference: 5,
            },
            PuzzleRule::Whispers {
                cells: vec![59, 68],
                min_difference: 5,
            },
            PuzzleRule::Diagonal {
                diagonal: Diagonal::Main,
            },
            PuzzleRule::Kropki {
                consecutive: MarkedPairs {
                    pairs: vec![[32, 41], [41, 42], [38, 39], [39, 40]],
                    negative: false,
                },
                ratio_two: MarkedPairs {
                    pairs: vec![[12, 21], [3, 12], [32, 33], [29, 30]],
                    negative: false,
                },
            },
            PuzzleRule::ValueDistinct {
                clue_type: "whispers".into(),
                cells: vec![19, 25, 29, 33, 38, 42, 57, 59, 66, 68],
            },
            PuzzleRule::ValueDistinct {
                clue_type: "white-dots".into(),
                cells: vec![32, 38, 39, 40, 41, 42],
            },
            PuzzleRule::ValueDistinct {
                clue_type: "black-dots".into(),
                cells: vec![3, 12, 21, 29, 30, 32, 33],
            },
            PuzzleRule::ValueDistinct {
                clue_type: "cages".into(),
                cells: vec![6, 7, 8, 14, 34, 35, 43, 52, 53],
            },
        ];
        (puzzle.compile().unwrap(), solution)
    }

    fn authored_nudge_marks() -> Board {
        let mut marks = [1; CELLS];
        for cell in NUDGE_CELLS {
            marks[cell] = 2;
        }
        marks
    }

    #[test]
    fn nudge_distinct_value_matching_handles_hall_sets_and_fixed_choices() {
        assert!(has_distinct_value_assignment(&[0b0011, 0b0011, 0b1100], None));
        assert!(!has_distinct_value_assignment(&[0b0001, 0b0001], None));
        assert!(has_distinct_value_assignment(&[0b0011, 0b0110, 0b1100], Some((0, 2))));
        assert!(!has_distinct_value_assignment(&[0b0001, 0b0011], Some((1, 1))));
    }

    #[test]
    fn published_nudge_completion_satisfies_transformed_value_rules() {
        let (compiled, solution) = published_nudge();
        assert_eq!(
            compiled.analyze_with_marks(
                &solution,
                &[0; CELLS],
                &[0; CELLS],
                &authored_nudge_marks(),
                100_000,
            ),
            Ok(Analysis::Unique)
        );
        assert_eq!(
            compiled.analyze(&solution, &[0; CELLS], 100_000),
            Ok(Analysis::Unique)
        );
    }

    #[test]
    fn nudge_marks_conflict_when_one_house_has_two_selected_cells() {
        let (compiled, solution) = published_nudge();
        let mut marks = authored_nudge_marks();
        marks[0] = 2;
        assert_eq!(
            compiled.analyze_with_marks(&solution, &[0; CELLS], &[0; CELLS], &marks, 100_000),
            Ok(Analysis::Conflict)
        );
    }
}
