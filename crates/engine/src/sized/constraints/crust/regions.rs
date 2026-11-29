use std::collections::HashSet;

use super::CrustClue;

#[derive(Clone, Copy, Default, Debug, Eq, Hash, PartialEq)]
struct Cells([u128; 2]);

impl Cells {
    fn of(cell: usize) -> Self {
        let mut value = Self::default();
        value.0[cell / 128] = 1 << (cell % 128);
        value
    }

    fn union(self, other: Self) -> Self {
        Self([self.0[0] | other.0[0], self.0[1] | other.0[1]])
    }

    fn without(self, other: Self) -> Self {
        Self([self.0[0] & !other.0[0], self.0[1] & !other.0[1]])
    }

    fn contains(self, other: Self) -> bool {
        other.without(self).empty()
    }

    fn intersects(self, other: Self) -> bool {
        self.0[0] & other.0[0] != 0 || self.0[1] & other.0[1] != 0
    }

    fn empty(self) -> bool {
        self == Self::default()
    }

    fn indices(self) -> impl Iterator<Item = usize> {
        self.0.into_iter().enumerate().flat_map(|(word, mut mask)| {
            std::iter::from_fn(move || {
                if mask == 0 {
                    return None;
                }
                let cell = mask.trailing_zeros() as usize + 128 * word;
                mask &= mask - 1;
                Some(cell)
            })
        })
    }
}

#[derive(Debug)]
pub(super) struct RegionGeometry {
    adjacency: Vec<Cells>,
    full: Cells,
}

impl RegionGeometry {
    pub(super) fn new(size: usize) -> Self {
        let mut full = Cells::default();
        let adjacency = (0..size * size)
            .map(|cell| {
                full = full.union(Cells::of(cell));
                let (row, column) = (cell / size, cell % size);
                [
                    (row > 0).then(|| cell - size),
                    (row + 1 < size).then_some(cell + size),
                    (column > 0).then(|| cell - 1),
                    (column + 1 < size).then_some(cell + 1),
                ]
                .into_iter()
                .flatten()
                .map(Cells::of)
                .fold(Cells::default(), Cells::union)
            })
            .collect();
        Self { adjacency, full }
    }

    /// Find a partition for fixed digits. An exhausted budget stays distinct
    /// from a grid proved to have no region partition.
    pub(super) fn partition(
        &self,
        size: usize,
        digits: &[u8],
        clues: &[CrustClue],
        shared_region: Option<[usize; 2]>,
        fixed_edges: &[[usize; 2]],
        budget: &mut u32,
    ) -> Result<Option<Vec<Vec<usize>>>, Exhausted> {
        let mut search = RegionSearch {
            size,
            digits,
            geometry: self,
            forbidden: vec![Cells::default(); size * size],
            joined: vec![Cells::default(); size * size],
            groups: vec![Group::default(); size * size],
            required: Vec::new(),
        };
        if !search.add_clues(clues, shared_region, fixed_edges) || !search.connect_required_cells()
        {
            return Ok(None);
        }
        search.restrict_required_edges();
        let mut needed: Vec<_> = search
            .required
            .iter()
            .map(|requirement| requirement.inside)
            .collect();
        let mut found = Vec::with_capacity(size);
        let partition = search.expand_partition(self.full, &mut needed, &mut found, budget)?;
        Ok(partition.then(|| {
            found
                .into_iter()
                .map(|region| region.indices().collect())
                .collect()
        }))
    }

    /// Check whether the current digit domains can still form connected,
    /// all-different regions under already-forced internal and boundary edges.
    /// Budget exhaustion is inconclusive and never rejects the puzzle.
    pub(super) fn possible_partition(
        &self,
        size: usize,
        domains: &[u16],
        internal_edges: &[[usize; 2]],
        boundary_edges: &[[usize; 2]],
        shared_region: Option<[usize; 2]>,
        budget: &mut u32,
    ) -> Result<bool, Exhausted> {
        let mut search = DomainRegionSearch::new(size, domains, self, boundary_edges);
        for &[a, b] in internal_edges {
            search.joined[a] = search.joined[a].union(Cells::of(b));
            search.joined[b] = search.joined[b].union(Cells::of(a));
        }
        if let Some([a, b]) = shared_region {
            search.joined[a] = search.joined[a].union(Cells::of(b));
            search.joined[b] = search.joined[b].union(Cells::of(a));
        }
        if !search.connect_required_cells() {
            return Ok(false);
        }
        search.expand_partition(self.full, budget)
    }
}

#[derive(Debug)]
pub(super) struct Exhausted;

fn visit(budget: &mut u32) -> Result<(), Exhausted> {
    *budget = budget.checked_sub(1).ok_or(Exhausted)?;
    Ok(())
}

/// Return the candidate digits that participate in at least one matching for
/// a set of cells that are already known to belong to the same Crust region.
pub(super) fn all_different_support(domains: &[u16], support: &mut [u16]) -> bool {
    if domains.len() > 16 {
        return false;
    }
    if domains.is_empty() {
        return true;
    }
    let union = domains.iter().copied().fold(0, |all, mask| all | mask);
    if (union.count_ones() as usize) < domains.len() {
        return false;
    }
    if union.count_ones() as usize == domains.len() && domains.iter().all(|&mask| mask == union) {
        support[..domains.len()].copy_from_slice(domains);
        return true;
    }
    if !has_digit_matching(domains, None) {
        return false;
    }

    for (cell, &domain) in domains.iter().enumerate() {
        let mut supported = 0;
        let mut remaining = domain;
        while remaining != 0 {
            let digit = 1 << remaining.trailing_zeros();
            remaining &= !digit;
            if has_digit_matching(domains, Some((cell, digit))) {
                supported |= digit;
            }
        }
        if supported == 0 {
            return false;
        }
        support[cell] = supported;
    }
    true
}

pub(super) fn all_different_possible(domains: &[u16]) -> bool {
    domains.len() <= 16 && has_digit_matching(domains, None)
}

#[derive(Clone, Copy, Default)]
struct DomainGroup {
    cells: Cells,
    frontier: Cells,
    forbidden: Cells,
}

struct DomainRegionSearch<'a> {
    size: usize,
    domains: &'a [u16],
    geometry: &'a RegionGeometry,
    forbidden: Vec<Cells>,
    joined: Vec<Cells>,
    groups: Vec<DomainGroup>,
}

impl<'a> DomainRegionSearch<'a> {
    fn new(
        size: usize,
        domains: &'a [u16],
        geometry: &'a RegionGeometry,
        boundary_edges: &[[usize; 2]],
    ) -> Self {
        let mut search = Self {
            size,
            domains,
            geometry,
            forbidden: vec![Cells::default(); size * size],
            joined: vec![Cells::default(); size * size],
            groups: vec![DomainGroup::default(); size * size],
        };
        for &[a, b] in boundary_edges {
            search.ban_edge(a, b);
        }
        search
    }

    fn ban_edge(&mut self, a: usize, b: usize) {
        self.forbidden[a] = self.forbidden[a].union(Cells::of(b));
        self.forbidden[b] = self.forbidden[b].union(Cells::of(a));
    }

    fn connect_required_cells(&mut self) -> bool {
        for root in 0..self.groups.len() {
            if !self.groups[root].cells.empty() {
                continue;
            }
            let mut group = DomainGroup::default();
            let mut next = Cells::of(root);
            while !next.empty() {
                group.cells = group.cells.union(next);
                let mut spread = Cells::default();
                for cell in next.indices() {
                    group.frontier = group
                        .frontier
                        .union(self.geometry.adjacency[cell].without(self.forbidden[cell]));
                    group.forbidden = group.forbidden.union(self.forbidden[cell]);
                    spread = spread.union(self.joined[cell]);
                }
                next = spread.without(group.cells);
            }
            if group.cells.0[0].count_ones() + group.cells.0[1].count_ones() > self.size as u32
                || group.cells.intersects(group.forbidden)
                || !self.all_different_possible(group.cells)
            {
                return false;
            }
            for cell in group.cells.indices() {
                self.groups[cell] = group;
            }
        }
        true
    }

    fn all_different_possible(&self, cells: Cells) -> bool {
        let mut domains = [0; 16];
        let mut length = 0;
        for cell in cells.indices() {
            let Some(&domain) = self.domains.get(cell) else {
                return false;
            };
            if domain == 0 || length == self.size {
                return false;
            }
            domains[length] = domain;
            length += 1;
        }
        all_different_possible(&domains[..length])
    }

    fn expand_partition(&mut self, remaining: Cells, budget: &mut u32) -> Result<bool, Exhausted> {
        let Some(root) = remaining.indices().next() else {
            return Ok(true);
        };
        let group = self.groups[root];
        self.expand_region(
            group.cells,
            group.frontier,
            remaining,
            &mut HashSet::new(),
            budget,
        )
    }

    fn expand_region(
        &mut self,
        members: Cells,
        frontier: Cells,
        remaining: Cells,
        seen: &mut HashSet<Cells>,
        budget: &mut u32,
    ) -> Result<bool, Exhausted> {
        if !seen.insert(members) {
            return Ok(false);
        }
        visit(budget)?;
        let member_count = members.0[0].count_ones() + members.0[1].count_ones();
        if !remaining.contains(members)
            || member_count > self.size as u32
            || !self.all_different_possible(members)
        {
            return Ok(false);
        }
        if member_count == self.size as u32 {
            return self.expand_partition(remaining.without(members), budget);
        }
        for cell in frontier.without(members).indices() {
            let group = self.groups[cell];
            if remaining.contains(group.cells)
                && member_count + group.cells.0[0].count_ones() + group.cells.0[1].count_ones()
                    <= self.size as u32
                && !members.intersects(group.forbidden)
                && self.expand_region(
                    members.union(group.cells),
                    frontier.union(group.frontier),
                    remaining,
                    seen,
                    budget,
                )?
            {
                return Ok(true);
            }
        }
        Ok(false)
    }
}

fn has_digit_matching(domains: &[u16], forced: Option<(usize, u16)>) -> bool {
    let mut allowed = [0u16; 16];
    allowed[..domains.len()].copy_from_slice(domains);
    if let Some((cell, digit)) = forced {
        if allowed[cell] & digit == 0 {
            return false;
        }
        allowed[cell] = digit;
        for (other, domain) in allowed[..domains.len()].iter_mut().enumerate() {
            if other != cell {
                *domain &= !digit;
                if *domain == 0 {
                    return false;
                }
            }
        }
    }

    let mut order = std::array::from_fn::<_, 16, _>(|cell| cell);
    order[..domains.len()].sort_unstable_by_key(|&cell| allowed[cell].count_ones());
    let mut matched = [usize::MAX; 16];
    for &cell in &order[..domains.len()] {
        let mut seen = 0u16;
        if !augment_digit_matching(
            cell,
            &allowed[..domains.len()],
            &mut matched,
            &mut seen,
            forced.map(|(i, _)| i),
        ) {
            return false;
        }
    }
    true
}

fn augment_digit_matching(
    cell: usize,
    domains: &[u16],
    matched: &mut [usize; 16],
    seen: &mut u16,
    locked: Option<usize>,
) -> bool {
    let mut remaining = domains[cell];
    while remaining != 0 {
        let digit_index = remaining.trailing_zeros() as usize;
        let digit = 1 << digit_index;
        remaining &= !digit;
        if *seen & digit != 0 {
            continue;
        }
        *seen |= digit;
        let prior = matched[digit_index];
        if prior == usize::MAX
            || (Some(prior) != locked
                && augment_digit_matching(prior, domains, matched, seen, locked))
        {
            matched[digit_index] = cell;
            return true;
        }
    }
    false
}

struct Count {
    edges: Vec<Cells>,
    possible: Vec<Cells>,
    inside: u8,
}

#[derive(Clone, Copy, Default)]
struct Group {
    cells: Cells,
    frontier: Cells,
    forbidden: Cells,
    digits: u16,
}

struct RegionSearch<'a> {
    size: usize,
    digits: &'a [u8],
    geometry: &'a RegionGeometry,
    forbidden: Vec<Cells>,
    joined: Vec<Cells>,
    groups: Vec<Group>,
    required: Vec<Count>,
}

#[cfg(test)]
mod tests {
    use super::{Cells, Count, Group, RegionGeometry, RegionSearch, all_different_support};

    fn support(domains: &[u16]) -> Option<Vec<u16>> {
        let mut result = vec![0; domains.len()];
        all_different_support(domains, &mut result).then_some(result)
    }

    fn assignment_support(domains: &[u16]) -> Option<Vec<u16>> {
        fn enumerate(
            cell: usize,
            used: u16,
            domains: &[u16],
            assignment: &mut [u16],
            support: &mut [u16],
            found: &mut bool,
        ) {
            if cell == domains.len() {
                *found = true;
                for (supported, &digit) in support.iter_mut().zip(assignment.iter()) {
                    *supported |= digit;
                }
                return;
            }
            let mut available = domains[cell] & !used;
            while available != 0 {
                let digit = 1 << available.trailing_zeros();
                available &= !digit;
                assignment[cell] = digit;
                enumerate(cell + 1, used | digit, domains, assignment, support, found);
            }
        }

        let mut support = vec![0; domains.len()];
        let mut assignment = vec![0; domains.len()];
        let mut found = false;
        enumerate(0, 0, domains, &mut assignment, &mut support, &mut found);
        found.then_some(support)
    }

    #[test]
    fn forced_crust_groups_apply_matching_support() {
        assert_eq!(
            support(&[0b0011, 0b0011, 0b1111]),
            Some(vec![0b0011, 0b0011, 0b1100])
        );
    }

    #[test]
    fn forced_crust_groups_reject_hall_contradictions() {
        assert_eq!(support(&[0b0011, 0b0011, 0b0011]), None);
        assert_eq!(support(&[0b0001, 0b0010, 0b0010]), None);
    }

    #[test]
    fn matching_support_agrees_with_assignments_for_every_three_cell_domain() {
        for first in 1..16 {
            for second in 1..16 {
                for third in 1..16 {
                    let domains = [first, second, third];
                    assert_eq!(support(&domains), assignment_support(&domains));
                }
            }
        }
    }

    #[test]
    fn impossible_forced_components_are_not_counted_as_possible_internal_edges() {
        let mut groups = vec![Group::default(); 9];
        let singleton = |cell, digit| Group {
            cells: Cells::of(cell),
            digits: 1u16 << digit,
            ..Group::default()
        };
        groups[0] = singleton(0, 0);
        groups[1] = singleton(1, 0);
        groups[2] = Group {
            cells: Cells::of(2).union(Cells::of(8)),
            digits: 0b0011,
            ..Group::default()
        };
        groups[3] = Group {
            cells: Cells::of(3).union(Cells::of(7)),
            digits: 0b1100,
            ..Group::default()
        };
        groups[4] = singleton(4, 1);
        groups[4].forbidden = Cells::of(5);
        groups[5] = singleton(5, 2);
        groups[6] = singleton(6, 3);
        groups[7] = singleton(7, 4);
        let edges = vec![
            Cells::of(0).union(Cells::of(1)),
            Cells::of(2).union(Cells::of(3)),
            Cells::of(4).union(Cells::of(5)),
            Cells::of(6).union(Cells::of(7)),
        ];
        let mut search = RegionSearch {
            size: 3,
            digits: &[1, 2, 3, 1, 2, 3, 1, 2, 3],
            geometry: &RegionGeometry::new(3),
            forbidden: vec![Cells::default(); 9],
            joined: vec![Cells::default(); 9],
            groups,
            required: vec![Count {
                edges: edges.clone(),
                possible: Vec::new(),
                inside: 1,
            }],
        };

        search.restrict_required_edges();

        assert_eq!(search.required[0].possible, vec![edges[3]]);
    }

    #[test]
    fn partial_region_prunes_impossible_required_boundary_counts() {
        let geometry = RegionGeometry::new(3);
        let digits = [1, 1, 2, 3, 1, 2, 3, 1, 2];
        let search = RegionSearch {
            size: 3,
            digits: &digits,
            geometry: &geometry,
            forbidden: vec![Cells::default(); 9],
            joined: vec![Cells::default(); 9],
            groups: vec![Default::default(); 9],
            required: vec![Count {
                edges: vec![
                    Cells::of(0).union(Cells::of(1)),
                    Cells::of(2).union(Cells::of(3)),
                ],
                possible: vec![Cells::of(2).union(Cells::of(3))],
                inside: 1,
            }],
        };
        let remaining = Cells::of(0)
            .union(Cells::of(1))
            .union(Cells::of(2))
            .union(Cells::of(3));
        let equal_digit_edge = Cells::of(0).union(Cells::of(1));
        let distinct_digit_edge = Cells::of(2).union(Cells::of(3));

        assert!(search.required_counts_possible(remaining, Cells::default(), &[1]));
        assert!(!search.required_counts_possible(remaining, Cells::default(), &[2]));
        assert!(!search.required_counts_possible(equal_digit_edge, Cells::default(), &[1]));
        assert!(search.required_counts_possible(distinct_digit_edge, distinct_digit_edge, &[1]));
    }

    #[test]
    fn partial_domains_allow_only_connected_all_different_region_partitions() {
        let geometry = RegionGeometry::new(3);
        let domains = [0b111; 9];
        let vertical_boundaries = (0..3)
            .flat_map(|column| (0..2).map(move |row| [row * 3 + column, (row + 1) * 3 + column]))
            .collect::<Vec<_>>();
        let horizontal_regions = (0..3)
            .flat_map(|row| (0..2).map(move |column| [row * 3 + column, row * 3 + column + 1]))
            .collect::<Vec<_>>();
        let all_boundaries = vertical_boundaries
            .iter()
            .copied()
            .chain(horizontal_regions.iter().copied())
            .collect::<Vec<_>>();

        assert!(
            geometry
                .possible_partition(3, &domains, &[], &[], None, &mut 100)
                .unwrap()
        );
        assert!(matches!(
            geometry.possible_partition(3, &domains, &[], &[], None, &mut 0),
            Err(_)
        ));
        assert_eq!(
            geometry
                .possible_partition(
                    3,
                    &domains,
                    &horizontal_regions,
                    &vertical_boundaries,
                    None,
                    &mut 100,
                )
                .unwrap(),
            true
        );
        assert_eq!(
            geometry
                .possible_partition(3, &domains, &[], &vertical_boundaries, None, &mut 100)
                .unwrap(),
            true
        );
        assert!(
            !geometry
                .possible_partition(3, &domains, &[], &all_boundaries, None, &mut 100)
                .unwrap()
        );
        assert_eq!(
            geometry
                .possible_partition(
                    3,
                    &[0b001; 9],
                    &horizontal_regions,
                    &vertical_boundaries,
                    None,
                    &mut 100,
                )
                .unwrap(),
            false
        );
    }
}

impl RegionSearch<'_> {
    fn restrict_required_edges(&mut self) {
        let groups = &self.groups;
        let size = self.size;
        for requirement in &mut self.required {
            requirement.possible = requirement
                .edges
                .iter()
                .copied()
                .filter(|edge| {
                    let mut cells = edge.indices();
                    let (Some(a), Some(b)) = (cells.next(), cells.next()) else {
                        return false;
                    };
                    let left = groups[a];
                    let right = groups[b];
                    if left.cells == right.cells {
                        return true;
                    }
                    left.digits & right.digits == 0
                        && left.cells.0[0].count_ones()
                            + left.cells.0[1].count_ones()
                            + right.cells.0[0].count_ones()
                            + right.cells.0[1].count_ones()
                            <= size as u32
                        && !left.forbidden.intersects(right.cells)
                        && !right.forbidden.intersects(left.cells)
                })
                .collect();
        }
    }

    fn ban_edge(&mut self, a: usize, b: usize) {
        self.forbidden[a] = self.forbidden[a].union(Cells::of(b));
        self.forbidden[b] = self.forbidden[b].union(Cells::of(a));
    }

    fn add_clues(
        &mut self,
        clues: &[CrustClue],
        shared_region: Option<[usize; 2]>,
        fixed_edges: &[[usize; 2]],
    ) -> bool {
        for clue in clues {
            let mut total = 0;
            let Some(last) = clue.cells.iter().position(|&cell| {
                total += u16::from(self.digits[cell]);
                total >= clue.sum
            }) else {
                return false;
            };
            if total != clue.sum {
                return false;
            }
            if last + 1 < self.size {
                self.ban_edge(clue.cells[last], clue.cells[last + 1]);
            }
            if let Some(crossed) = clue.crossed {
                let Some(inside) = last.checked_sub(usize::from(crossed)) else {
                    return false;
                };
                if crossed == 0 {
                    for pair in clue.cells[..=last].windows(2) {
                        self.joined[pair[0]] = self.joined[pair[0]].union(Cells::of(pair[1]));
                        self.joined[pair[1]] = self.joined[pair[1]].union(Cells::of(pair[0]));
                    }
                } else if inside == 0 {
                    for pair in clue.cells[..=last].windows(2) {
                        self.ban_edge(pair[0], pair[1]);
                    }
                } else {
                    let edges = clue.cells[..=last]
                        .windows(2)
                        .map(|pair| Cells::of(pair[0]).union(Cells::of(pair[1])))
                        .collect::<Vec<_>>();
                    self.required.push(Count {
                        edges,
                        possible: Vec::new(),
                        inside: inside as u8,
                    });
                }
            }
        }
        if let Some([a, b]) = shared_region {
            self.joined[a] = self.joined[a].union(Cells::of(b));
            self.joined[b] = self.joined[b].union(Cells::of(a));
        }
        for &[a, b] in fixed_edges {
            self.ban_edge(a, b);
        }
        true
    }

    fn connect_required_cells(&mut self) -> bool {
        for root in 0..self.groups.len() {
            if !self.groups[root].cells.empty() {
                continue;
            }
            let mut group = Group::default();
            let mut next = Cells::of(root);
            while !next.empty() {
                group.cells = group.cells.union(next);
                let mut spread = Cells::default();
                for cell in next.indices() {
                    let digit = 1 << (self.digits[cell] - 1);
                    if group.digits & digit != 0 {
                        return false;
                    }
                    group.digits |= digit;
                    group.frontier = group.frontier.union(self.geometry.adjacency[cell]);
                    group.forbidden = group.forbidden.union(self.forbidden[cell]);
                    spread = spread.union(self.joined[cell]);
                }
                next = spread.without(group.cells);
            }
            if group.cells.without(group.forbidden) != group.cells {
                return false;
            }
            for cell in group.cells.indices() {
                self.groups[cell] = group;
            }
        }
        true
    }

    fn expand_partition(
        &mut self,
        remaining: Cells,
        needed: &mut [u8],
        found: &mut Vec<Cells>,
        budget: &mut u32,
    ) -> Result<bool, Exhausted> {
        if !self.required_counts_possible(remaining, Cells::default(), needed) {
            return Ok(false);
        }
        let Some(root) = remaining.indices().find(|&cell| self.digits[cell] == 1) else {
            return Ok(remaining.empty() && needed.iter().all(|&count| count == 0));
        };
        let group = self.groups[root];
        self.expand_region(
            group.cells,
            group.digits,
            group.frontier,
            remaining,
            needed,
            found,
            &mut HashSet::new(),
            budget,
        )
    }

    fn expand_region(
        &mut self,
        members: Cells,
        used: u16,
        frontier: Cells,
        remaining: Cells,
        needed: &mut [u8],
        found: &mut Vec<Cells>,
        seen: &mut HashSet<Cells>,
        budget: &mut u32,
    ) -> Result<bool, Exhausted> {
        if !seen.insert(members) {
            return Ok(false);
        }
        visit(budget)?;
        if !self.required_counts_possible(remaining, members, needed) {
            return Ok(false);
        }
        if used.count_ones() as usize == self.size {
            let counts: Vec<_> = self
                .required
                .iter()
                .map(|requirement| {
                    requirement
                        .edges
                        .iter()
                        .filter(|&&edge| members.contains(edge))
                        .count() as u8
                })
                .collect();
            if !remaining.contains(members)
                || needed
                    .iter()
                    .zip(&counts)
                    .any(|(&target, &count)| target < count)
            {
                return Ok(false);
            }
            for (target, count) in needed.iter_mut().zip(&counts) {
                *target -= count;
            }
            found.push(members);
            if self.expand_partition(remaining.without(members), needed, found, budget)? {
                return Ok(true);
            }
            found.pop();
            for (target, count) in needed.iter_mut().zip(counts) {
                *target += count;
            }
            return Ok(false);
        }
        for cell in frontier.without(members).indices() {
            let group = self.groups[cell];
            if remaining.contains(group.cells)
                && used & group.digits == 0
                && members.without(group.forbidden) == members
                && self.expand_region(
                    members.union(group.cells),
                    used | group.digits,
                    frontier.union(group.frontier),
                    remaining,
                    needed,
                    found,
                    seen,
                    budget,
                )?
            {
                return Ok(true);
            }
        }
        Ok(false)
    }

    fn required_counts_possible(&self, remaining: Cells, members: Cells, needed: &[u8]) -> bool {
        self.required
            .iter()
            .zip(needed)
            .all(|(requirement, &target)| {
                let already_inside = requirement
                    .edges
                    .iter()
                    .filter(|&&edge| members.contains(edge))
                    .count();
                let still_possible = requirement
                    .possible
                    .iter()
                    .filter(|&&edge| remaining.contains(edge))
                    .count();
                usize::from(target) >= already_inside && usize::from(target) <= still_possible
            })
    }
}
