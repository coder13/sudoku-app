mod line;
mod regions;

use super::{MAX_CELLS, MAX_SIZE, SizedGrid};
use crate::Analysis;
use crate::variant::ClueDirection;
use line::{CrustLine, DigitSets, Edges, EndClue};
use regions::{Exhausted, RegionGeometry, all_different_possible, all_different_support};

fn valid_sized_ray(cells: &[usize], direction: ClueDirection, diagonal: bool, size: usize) -> bool {
    let (dr, dc) = match direction {
        ClueDirection::North => (-1, 0),
        ClueDirection::East => (0, 1),
        ClueDirection::South => (1, 0),
        ClueDirection::West => (0, -1),
        ClueDirection::NorthEast => (-1, 1),
        ClueDirection::SouthEast => (1, 1),
        ClueDirection::SouthWest => (1, -1),
        ClueDirection::NorthWest => (-1, -1),
    };
    if (dr != 0 && dc != 0) != diagonal {
        return false;
    }
    let Some(&first) = cells.first().filter(|&&first| first < size * size) else {
        return false;
    };
    let (mut row, mut column) = ((first / size) as isize, (first % size) as isize);
    let in_grid = |row: isize, column: isize| {
        row >= 0 && column >= 0 && row < size as isize && column < size as isize
    };
    if in_grid(row - dr, column - dc) {
        return false;
    }
    for &cell in cells {
        if !in_grid(row, column) || cell != size * row as usize + column as usize {
            return false;
        }
        row += dr;
        column += dc;
    }
    !in_grid(row, column)
}

/// Every possible-connected zone is a union of whole regions, each containing
/// every digit once. Apply the resulting digit-count bounds to its cells.
fn restrict_region_digit_counts(
    size: usize,
    cells: &[usize],
    candidates: &mut [u16],
) -> Option<bool> {
    if cells.len() % size != 0 {
        return None;
    }
    let count_per_digit = cells.len() / size;
    // Whole-board zones already have this exact multiplicity by the row
    // houses. Avoid rebuilding a global matching graph during digit search.
    if (2..size).contains(&count_per_digit) && cells.len() < size * size {
        let domains: Vec<_> = cells.iter().map(|&cell| candidates[cell]).collect();
        let support = regular_digit_support(size, count_per_digit, &domains)?;
        let mut changed = false;
        for (&cell, supported) in cells.iter().zip(support) {
            changed |= candidates[cell] != supported;
            candidates[cell] = supported;
        }
        return Some(changed);
    }

    let mut changed_any = false;
    loop {
        let mut fixed = [0usize; MAX_SIZE];
        let mut available = [0usize; MAX_SIZE];
        for &cell in cells {
            let mask = candidates[cell];
            if mask == 0 {
                return None;
            }
            if mask.count_ones() == 1 {
                fixed[mask.trailing_zeros() as usize] += 1;
            }
            let mut remaining = mask;
            while remaining != 0 {
                let digit = remaining.trailing_zeros() as usize;
                remaining &= remaining - 1;
                available[digit] += 1;
            }
        }
        if (0..size)
            .any(|digit| fixed[digit] > count_per_digit || available[digit] < count_per_digit)
        {
            return None;
        }

        let mut changed = false;
        for digit in 0..size {
            let bit = 1 << digit;
            if fixed[digit] == count_per_digit {
                for &cell in cells {
                    if candidates[cell] != bit && candidates[cell] & bit != 0 {
                        candidates[cell] &= !bit;
                        changed = true;
                        break;
                    }
                }
            } else if available[digit] == count_per_digit {
                for &cell in cells {
                    if candidates[cell] & bit != 0 && candidates[cell] != bit {
                        candidates[cell] = bit;
                        changed = true;
                        break;
                    }
                }
            }
            if changed {
                break;
            }
        }
        if !changed {
            return Some(changed_any);
        }
        changed_any = true;
    }
}

/// Enforce the generalized all-different constraint for a possible zone: each
/// digit must occur exactly `quota` times. A capacitated matching gives a
/// feasible assignment; alternating cycles identify every cell-digit edge
/// that participates in some feasible assignment.
fn regular_digit_support(size: usize, quota: usize, domains: &[u16]) -> Option<Vec<u16>> {
    let count = domains.len();
    let valid_digits = if size == u16::BITS as usize {
        u16::MAX
    } else {
        (1u16 << size) - 1
    };
    if count != size * quota
        || count > MAX_CELLS
        || domains
            .iter()
            .any(|domain| *domain == 0 || domain & !valid_digits != 0)
    {
        return None;
    }
    if domains.iter().all(|&domain| domain == valid_digits) {
        return Some(domains.to_vec());
    }

    let mut order: Vec<_> = (0..count).collect();
    order.sort_unstable_by_key(|&cell| domains[cell].count_ones());
    let mut matched_digit = vec![usize::MAX; count];
    let mut matched_cells = vec![Vec::with_capacity(quota); size];
    for cell in order {
        let mut seen = 0u16;
        if !augment_regular_matching(
            cell,
            size,
            quota,
            domains,
            &mut matched_digit,
            &mut matched_cells,
            &mut seen,
        ) {
            return None;
        }
    }

    // Capacitated matching avoids expanding each digit into `quota` identical
    // slots. Its residual graph has one node per cell and digit.
    let node_count = count + size;
    let mut graph = vec![Vec::new(); node_count];
    for (cell, &domain) in domains.iter().enumerate() {
        let mut remaining = domain;
        while remaining != 0 {
            let digit = remaining.trailing_zeros() as usize;
            let bit = 1 << digit;
            remaining &= !bit;
            let digit_node = count + digit;
            let (from, to) = if matched_digit[cell] == digit {
                (digit_node, cell)
            } else {
                (cell, digit_node)
            };
            graph[from].push(to);
        }
    }

    fn assign_components(
        node: usize,
        graph: &[Vec<usize>],
        next_index: &mut usize,
        indices: &mut [usize],
        lowlinks: &mut [usize],
        stack: &mut Vec<usize>,
        on_stack: &mut [bool],
        components: &mut [usize],
        next_component: &mut usize,
    ) {
        indices[node] = *next_index;
        lowlinks[node] = *next_index;
        *next_index += 1;
        stack.push(node);
        on_stack[node] = true;

        for &next in &graph[node] {
            if indices[next] == usize::MAX {
                assign_components(
                    next,
                    graph,
                    next_index,
                    indices,
                    lowlinks,
                    stack,
                    on_stack,
                    components,
                    next_component,
                );
                lowlinks[node] = lowlinks[node].min(lowlinks[next]);
            } else if on_stack[next] {
                lowlinks[node] = lowlinks[node].min(indices[next]);
            }
        }

        if lowlinks[node] == indices[node] {
            loop {
                let member = stack.pop().expect("Tarjan stack contains the current node");
                on_stack[member] = false;
                components[member] = *next_component;
                if member == node {
                    break;
                }
            }
            *next_component += 1;
        }
    }

    let mut next_index = 0;
    let mut indices = vec![usize::MAX; node_count];
    let mut lowlinks = vec![0; node_count];
    let mut stack = Vec::with_capacity(node_count);
    let mut on_stack = vec![false; node_count];
    let mut components = vec![usize::MAX; node_count];
    let mut next_component = 0;
    for node in 0..node_count {
        if indices[node] == usize::MAX {
            assign_components(
                node,
                &graph,
                &mut next_index,
                &mut indices,
                &mut lowlinks,
                &mut stack,
                &mut on_stack,
                &mut components,
                &mut next_component,
            );
        }
    }

    let mut support = vec![0; count];
    for (cell, &domain) in domains.iter().enumerate() {
        let mut remaining = domain;
        while remaining != 0 {
            let digit = remaining.trailing_zeros() as usize;
            let bit = 1 << digit;
            remaining &= !bit;
            if matched_digit[cell] == digit || components[cell] == components[count + digit] {
                support[cell] |= bit;
            }
        }
        if support[cell] == 0 {
            return None;
        }
    }
    Some(support)
}

fn augment_regular_matching(
    cell: usize,
    size: usize,
    quota: usize,
    domains: &[u16],
    matched_digit: &mut [usize],
    matched_cells: &mut [Vec<usize>],
    seen: &mut u16,
) -> bool {
    let mut remaining = domains[cell];
    while remaining != 0 {
        let digit = remaining.trailing_zeros() as usize;
        let bit = 1 << digit;
        remaining &= !bit;
        if digit >= size {
            continue;
        }
        if *seen & bit != 0 {
            continue;
        }
        *seen |= bit;
        if matched_cells[digit].len() < quota {
            let previous_digit = matched_digit[cell];
            if previous_digit != usize::MAX {
                let previous_index = matched_cells[previous_digit]
                    .iter()
                    .position(|&previous| previous == cell)
                    .expect("matched cell appears in its digit's capacity slots");
                matched_cells[previous_digit].swap_remove(previous_index);
            }
            matched_cells[digit].push(cell);
            matched_digit[cell] = digit;
            return true;
        }
        for index in 0..matched_cells[digit].len() {
            let previous = matched_cells[digit][index];
            if augment_regular_matching(
                previous,
                size,
                quota,
                domains,
                matched_digit,
                matched_cells,
                seen,
            ) {
                let previous_digit = matched_digit[cell];
                if previous_digit != usize::MAX {
                    let previous_index = matched_cells[previous_digit]
                        .iter()
                        .position(|&matched| matched == cell)
                        .expect("matched cell appears in its digit's capacity slots");
                    matched_cells[previous_digit].swap_remove(previous_index);
                }
                matched_cells[digit].push(cell);
                matched_digit[cell] = digit;
                return true;
            }
        }
    }
    false
}

fn restrict_possible_zone(size: usize, cells: &[usize], candidates: &mut [u16]) -> Option<bool> {
    let mut narrowed = false;
    if cells.len() == size {
        let mut domains = [0; MAX_SIZE];
        let mut support = [0; MAX_SIZE];
        for (index, &cell) in cells.iter().enumerate() {
            domains[index] = candidates[cell];
        }
        if !all_different_support(&domains[..size], &mut support[..size]) {
            return None;
        }
        for (index, &cell) in cells.iter().enumerate() {
            narrowed |= candidates[cell] != support[index];
            candidates[cell] = support[index];
        }
    }
    narrowed |= restrict_region_digit_counts(size, cells, candidates)?;
    Some(narrowed)
}

/// The total ends at a region boundary. `crossed` counts the earlier
/// boundaries inside the sum, excluding the boundary that ends it.
#[derive(Clone, Debug, Eq, PartialEq)]
#[cfg_attr(
    feature = "wasm-api",
    derive(serde::Deserialize, serde::Serialize),
    serde(deny_unknown_fields)
)]
pub struct CrustClue {
    pub direction: ClueDirection,
    pub cells: Vec<usize>,
    pub sum: u16,
    #[cfg_attr(
        feature = "wasm-api",
        serde(default, skip_serializing_if = "Option::is_none")
    )]
    pub crossed: Option<u8>,
}

#[derive(Debug)]
struct HouseLine {
    cells: Vec<usize>,
    equation: CrustLine,
}

#[derive(Clone, Copy, Debug)]
struct GridEdge {
    line: usize,
    bit: u16,
    cells: [usize; 2],
}

#[derive(Debug)]
pub(super) struct Crust {
    size: usize,
    clues: Vec<CrustClue>,
    shared_region: Option<[usize; 2]>,
    fixed_edges: Vec<[usize; 2]>,
    fixed_edge_domains: Vec<GridEdge>,
    sets: DigitSets,
    lines: Vec<HouseLine>,
    edges: Vec<GridEdge>,
    geometry: RegionGeometry,
}

impl Crust {
    pub(super) fn compile(
        layout: &SizedGrid,
        clues: &[CrustClue],
        shared_region: Option<[usize; 2]>,
        fixed_edges: &[[usize; 2]],
    ) -> Option<Self> {
        let size = layout.size();
        if clues.is_empty() || clues.len() > 4 * size {
            return None;
        }
        let mut ends = vec![[None; 2]; 2 * size];
        for clue in clues {
            if !valid_sized_ray(&clue.cells, clue.direction, false, size)
                || !(1..=(size * (size + 1) / 2) as u16).contains(&clue.sum)
                || clue.crossed.is_some_and(|count| usize::from(count) >= size)
            {
                return None;
            }
            let start = clue.cells[0];
            let (line, end) = match clue.direction {
                ClueDirection::East => (start / size, 0),
                ClueDirection::West => (start / size, 1),
                ClueDirection::South => (size + start % size, 0),
                ClueDirection::North => (size + start % size, 1),
                _ => return None,
            };
            if ends[line][end]
                .replace(EndClue {
                    total: clue.sum,
                    crossed: clue.crossed,
                })
                .is_some()
            {
                return None;
            }
        }
        let sets = DigitSets::new(size);
        let lines: Vec<_> = ends
            .into_iter()
            .enumerate()
            .map(|(line, ends)| HouseLine {
                cells: if line < size {
                    (line * size..(line + 1) * size).collect()
                } else {
                    (line - size..size * size).step_by(size).collect()
                },
                equation: CrustLine::compile(&sets, ends),
            })
            .collect();
        let edges: Vec<GridEdge> = lines
            .iter()
            .enumerate()
            .flat_map(|(line, house)| {
                house
                    .cells
                    .windows(2)
                    .enumerate()
                    .map(move |(edge, cells)| GridEdge {
                        line,
                        bit: 1 << edge,
                        cells: [cells[0], cells[1]],
                    })
            })
            .collect();
        if shared_region.is_some_and(|[a, b]| a >= size * size || b >= size * size || a == b) {
            return None;
        }
        let mut fixed_edge_domains = Vec::with_capacity(fixed_edges.len());
        for &[a, b] in fixed_edges {
            if a >= size * size
                || b >= size * size
                || (a / size).abs_diff(b / size) + (a % size).abs_diff(b % size) != 1
            {
                return None;
            }
            let edge = edges
                .iter()
                .find(|edge| edge.cells == [a, b] || edge.cells == [b, a])?;
            if fixed_edge_domains
                .iter()
                .any(|prior: &GridEdge| prior.line == edge.line && prior.bit == edge.bit)
            {
                return None;
            }
            fixed_edge_domains.push(*edge);
        }
        Some(Self {
            size,
            clues: clues.to_vec(),
            shared_region,
            fixed_edges: fixed_edges.to_vec(),
            fixed_edge_domains,
            sets,
            lines,
            edges,
            geometry: RegionGeometry::new(size),
        })
    }

    pub(super) fn partition(
        &self,
        ranks: &[u8],
        budget: &mut u32,
    ) -> Result<Option<Vec<Vec<usize>>>, Analysis> {
        self.geometry
            .partition(
                self.size,
                ranks,
                &self.clues,
                self.shared_region,
                &self.fixed_edges,
                budget,
            )
            .map_err(|_| Analysis::SearchLimit)
    }

    /// Propagate digit candidates and possible region boundaries in both
    /// directions until the houses and connected components agree.
    pub(super) fn restrict(&self, candidates: &mut [u16]) -> Option<bool> {
        let mut boundaries = [Edges::open(self.size); 2 * MAX_SIZE];
        for edge in &self.fixed_edge_domains {
            boundaries[edge.line].internal &= !edge.bit;
        }
        let mut narrower = false;
        loop {
            let mut changed = false;
            for (line, edges) in self.lines.iter().zip(&mut boundaries) {
                let mut input = [0; MAX_SIZE];
                for (&cell, mask) in line.cells.iter().zip(&mut input) {
                    *mask = candidates[cell];
                }
                let (digits, supported) =
                    line.equation
                        .support(&self.sets, &input[..self.size], *edges)?;
                changed |= *edges != supported;
                *edges = supported;
                for (&cell, mask) in line.cells.iter().zip(digits) {
                    narrower |= candidates[cell] != mask;
                    changed |= candidates[cell] != mask;
                    candidates[cell] = mask;
                }
            }
            let (region_edges, region_digits) =
                self.restrict_regions(&mut boundaries, candidates)?;
            narrower |= region_digits;
            if !changed && !region_edges && !region_digits {
                let mut internal_edges = Vec::new();
                let mut boundary_edges = Vec::new();
                for edge in &self.edges {
                    let status = boundaries[edge.line];
                    if status.boundary & edge.bit == 0 {
                        internal_edges.push(edge.cells);
                    }
                    if status.internal & edge.bit == 0 {
                        boundary_edges.push(edge.cells);
                    }
                }
                let mut budget = 256;
                match self.geometry.possible_partition(
                    self.size,
                    &candidates[..self.size * self.size],
                    &internal_edges,
                    &boundary_edges,
                    self.shared_region,
                    &mut budget,
                ) {
                    Ok(false) => return None,
                    Ok(true) | Err(Exhausted) => {}
                }
                return Some(narrower);
            }
        }
    }

    fn restrict_regions(
        &self,
        boundaries: &mut [Edges],
        candidates: &mut [u16],
    ) -> Option<(bool, bool)> {
        let size = self.size;
        let count = size * size;
        let mut forced = Components::new();
        let mut possible = Components::new();
        for edge in &self.edges {
            let [a, b] = edge.cells;
            let domain = boundaries[edge.line];
            if domain.boundary & edge.bit == 0 {
                forced.merge(a, b);
            }
            if domain.internal & edge.bit != 0 {
                possible.merge(a, b);
            }
        }

        let mut known = [0u16; MAX_CELLS];
        let mut forced_digits = [0u16; MAX_CELLS];
        let mut zone_digits = [0u16; MAX_CELLS];
        for (cell, &digit) in candidates[..count].iter().enumerate() {
            if digit == 0 {
                return None;
            }
            let component = forced.find(cell);
            let zone = possible.find(cell);
            if forced.sizes[component] > size || possible.sizes[zone] % size != 0 {
                return None;
            }
            forced_digits[component] |= digit;
            zone_digits[zone] |= digit;
            if digit.count_ones() == 1 {
                if known[component] & digit != 0 {
                    return None;
                }
                known[component] |= digit;
            }
        }

        let mut forced_cells = [usize::MAX; MAX_CELLS];
        let mut next_cell = [usize::MAX; MAX_CELLS];
        let mut possible_cells = [usize::MAX; MAX_CELLS];
        let mut next_possible_cell = [usize::MAX; MAX_CELLS];
        for cell in 0..count {
            let root = forced.find(cell);
            next_cell[cell] = forced_cells[root];
            forced_cells[root] = cell;
            let zone = possible.find(cell);
            next_possible_cell[cell] = possible_cells[zone];
            possible_cells[zone] = cell;
        }

        let mut narrowed = false;
        for root in 0..count {
            if forced.find(root) != root || forced.sizes[root] <= 1 {
                continue;
            }
            let mut cells = [0usize; MAX_SIZE];
            let mut domains = [0u16; MAX_SIZE];
            let mut cell_count = 0;
            let mut cell = forced_cells[root];
            while cell != usize::MAX {
                cells[cell_count] = cell;
                domains[cell_count] = candidates[cell];
                cell_count += 1;
                cell = next_cell[cell];
            }
            let mut support = [0u16; MAX_SIZE];
            if !all_different_support(&domains[..cell_count], &mut support[..cell_count]) {
                return None;
            }
            for index in 0..cell_count {
                let cell = cells[index];
                let mask = support[index];
                narrowed |= candidates[cell] != mask;
                candidates[cell] = mask;
            }
        }

        let mut zone_cells = [0usize; MAX_CELLS];
        for zone in 0..count {
            if possible.find(zone) != zone {
                continue;
            }
            let mut cell_count = 0;
            let mut cell = possible_cells[zone];
            while cell != usize::MAX {
                zone_cells[cell_count] = cell;
                cell_count += 1;
                cell = next_possible_cell[cell];
            }
            narrowed |= restrict_possible_zone(size, &zone_cells[..cell_count], candidates)?;
        }

        for (cell, mask) in candidates[..count].iter_mut().enumerate() {
            let root = forced.find(cell);
            let zone = possible.find(cell);
            if zone_digits[zone].count_ones() as usize != size {
                return None;
            }
            if mask.count_ones() > 1 {
                let allowed = *mask & !known[root];
                if allowed == 0 {
                    return None;
                }
                narrowed |= *mask != allowed;
                *mask = allowed;
            }
        }

        let mut changed = false;
        for edge in &self.edges {
            let [left, right] = edge.cells;
            let [a, b] = [forced.find(left), forced.find(right)];
            let zone = possible.find(left);
            let exact_zone = zone == possible.find(right) && possible.sizes[zone] == size;
            let domain = &mut boundaries[edge.line];
            let before = *domain;
            if a == b || exact_zone {
                domain.boundary &= !edge.bit;
            } else {
                let total_size = forced.sizes[a] + forced.sizes[b];
                let can_share_region = if total_size > size || known[a] & known[b] != 0 {
                    false
                } else if total_size == 2 {
                    true
                } else {
                    let digit_count = (forced_digits[a] | forced_digits[b]).count_ones() as usize;
                    match digit_count.cmp(&total_size) {
                        std::cmp::Ordering::Greater => true,
                        std::cmp::Ordering::Less => false,
                        std::cmp::Ordering::Equal => {
                            let mut domains = [0; MAX_SIZE];
                            let mut length = 0;
                            for component in [a, b] {
                                let mut cell = forced_cells[component];
                                while cell != usize::MAX {
                                    domains[length] = candidates[cell];
                                    length += 1;
                                    cell = next_cell[cell];
                                }
                            }
                            all_different_possible(&domains[..length])
                        }
                    }
                };
                if !can_share_region {
                    domain.internal &= !edge.bit;
                }
            }
            if (domain.boundary | domain.internal) & edge.bit == 0 {
                return None;
            }
            changed |= before != *domain;
        }
        Some((changed, narrowed))
    }
}

struct Components {
    parents: [usize; MAX_CELLS],
    sizes: [usize; MAX_CELLS],
}

impl Components {
    fn new() -> Self {
        Self {
            parents: std::array::from_fn(|cell| cell),
            sizes: [1; MAX_CELLS],
        }
    }

    fn find(&mut self, mut cell: usize) -> usize {
        while cell != self.parents[cell] {
            self.parents[cell] = self.parents[self.parents[cell]];
            cell = self.parents[cell];
        }
        cell
    }

    fn merge(&mut self, a: usize, b: usize) {
        let (mut a, mut b) = (self.find(a), self.find(b));
        if a == b {
            return;
        }
        if self.sizes[a] < self.sizes[b] {
            std::mem::swap(&mut a, &mut b);
        }
        self.parents[b] = a;
        self.sizes[a] += self.sizes[b];
    }
}

#[cfg(test)]
mod tests {
    use super::super::{MAX_CELLS, MAX_SIZE};
    use super::{
        Crust, GridEdge, line::DigitSets, regions::RegionGeometry, regular_digit_support,
        restrict_possible_zone, restrict_region_digit_counts,
    };
    use crate::sized::constraints::crust::line::Edges;

    #[test]
    fn regular_zone_support_matches_exhaustive_small_domain_oracle() {
        fn enumerate(
            cell: usize,
            size: usize,
            domains: &[u16],
            counts: &mut [usize],
            assignment: &mut [usize],
            support: &mut [u16],
        ) {
            if cell == domains.len() {
                if counts.iter().all(|&count| count == 0) {
                    for (index, &digit) in assignment.iter().enumerate() {
                        support[index] |= 1 << digit;
                    }
                }
                return;
            }
            for digit in 0..size {
                if domains[cell] & (1 << digit) != 0 && counts[digit] > 0 {
                    counts[digit] -= 1;
                    assignment[cell] = digit;
                    enumerate(cell + 1, size, domains, counts, assignment, support);
                    counts[digit] += 1;
                }
            }
        }

        for quota in [2, 3] {
            let length = 2 * quota;
            for encoded in 0..3usize.pow(length as u32) {
                let mut value = encoded;
                let domains: Vec<_> = (0..length)
                    .map(|_| {
                        let domain = (value % 3 + 1) as u16;
                        value /= 3;
                        domain
                    })
                    .collect();
                let mut expected = vec![0; domains.len()];
                enumerate(
                    0,
                    2,
                    &domains,
                    &mut [quota; 2],
                    &mut vec![0; domains.len()],
                    &mut expected,
                );
                let expected = expected.iter().any(|&mask| mask != 0).then_some(expected);
                assert_eq!(
                    regular_digit_support(2, quota, &domains),
                    expected,
                    "{domains:?}"
                );
            }
        }

        // Sample three-digit domains with both capacities against the same
        // exhaustive assignment oracle used for the smaller complete space.
        let mut state = 0x6d2b_79f5u32;
        for quota in [2, 3] {
            for _ in 0..256 {
                let domains = (0..3 * quota)
                    .map(|_| {
                        state = state.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
                        ((state >> 16) % 7 + 1) as u16
                    })
                    .collect::<Vec<_>>();
                let mut expected = vec![0; domains.len()];
                enumerate(
                    0,
                    3,
                    &domains,
                    &mut [quota; 3],
                    &mut vec![0; domains.len()],
                    &mut expected,
                );
                let expected = expected.iter().any(|&mask| mask != 0).then_some(expected);
                assert_eq!(
                    regular_digit_support(3, quota, &domains),
                    expected,
                    "three-region quota {quota} {domains:?}"
                );
            }
        }
    }

    #[test]
    fn two_region_zone_matching_enforces_digit_capacity() {
        let mut candidates = [0b011; 4].into_iter().chain([0b111; 2]).collect::<Vec<_>>();
        assert_eq!(
            restrict_possible_zone(3, &(0..6).collect::<Vec<_>>(), &mut candidates),
            Some(true)
        );
        assert_eq!(&candidates[..4], &[0b011; 4]);
        assert_eq!(&candidates[4..], &[0b100; 2]);

        let mut impossible = [0b011; 5].into_iter().chain([0b111]).collect::<Vec<_>>();
        assert_eq!(
            restrict_possible_zone(3, &(0..6).collect::<Vec<_>>(), &mut impossible),
            None
        );
    }

    #[test]
    fn three_region_zone_matching_enforces_digit_capacity() {
        // The first six cells can use digits 1–3; the last six can use only
        // 3–4. Since the latter group fills all slots for digits 3 and 4, the
        // first group must split evenly between 1 and 2. Matching removes 3
        // even though no digit is individually fixed or saturated.
        let mut candidates = [0b0111; 6]
            .into_iter()
            .chain([0b1100; 6])
            .collect::<Vec<_>>();
        assert_eq!(
            restrict_possible_zone(4, &(0..12).collect::<Vec<_>>(), &mut candidates),
            Some(true)
        );
        assert_eq!(&candidates[..6], &[0b0011; 6]);
        assert_eq!(&candidates[6..], &[0b1100; 6]);
    }

    #[test]
    fn four_region_zone_matching_enforces_digit_capacity() {
        // Six cells exhaust the six available slots for digits 1 and 2.
        // Exact matching removes both digits from the other six cells, which
        // the per-digit lower and upper bounds cannot infer.
        let mut candidates = [0b0011; 6]
            .into_iter()
            .chain([0b1111; 6])
            .collect::<Vec<_>>();
        assert_eq!(
            restrict_possible_zone(4, &(0..12).collect::<Vec<_>>(), &mut candidates),
            Some(true)
        );
        assert_eq!(&candidates[..6], &[0b0011; 6]);
        assert_eq!(&candidates[6..], &[0b1100; 6]);

        let mut impossible = [0b0011; 7]
            .into_iter()
            .chain([0b1111; 5])
            .collect::<Vec<_>>();
        assert_eq!(
            restrict_possible_zone(4, &(0..12).collect::<Vec<_>>(), &mut impossible),
            None
        );
    }

    #[test]
    fn forced_region_group_filters_candidates_through_matching_support() {
        let size = 4;
        let mut edges = Vec::new();
        for row in 0..size {
            for column in 0..size - 1 {
                let cell = row * size + column;
                edges.push(GridEdge {
                    line: row,
                    bit: 1 << column,
                    cells: [cell, cell + 1],
                });
            }
        }
        for column in 0..size {
            for row in 0..size - 1 {
                let cell = row * size + column;
                edges.push(GridEdge {
                    line: size + column,
                    bit: 1 << row,
                    cells: [cell, cell + size],
                });
            }
        }
        let crust = Crust {
            size,
            clues: Vec::new(),
            shared_region: None,
            fixed_edges: Vec::new(),
            fixed_edge_domains: Vec::new(),
            sets: DigitSets::new(size),
            lines: Vec::new(),
            edges,
            geometry: RegionGeometry::new(size),
        };
        let mut boundaries = [Edges::open(size); 2 * MAX_SIZE];
        for edge in &crust.edges {
            if edge.cells == [0, 1] || edge.cells == [1, 5] {
                boundaries[edge.line].boundary &= !edge.bit;
            }
        }
        let mut candidates = [0b1111; MAX_CELLS];
        candidates[0] = 0b0011;
        candidates[1] = 0b0011;

        assert_eq!(
            crust.restrict_regions(&mut boundaries, &mut candidates),
            Some((false, true))
        );
        assert_eq!(candidates[5], 0b1100);
    }

    #[test]
    fn forced_region_groups_with_no_joint_matching_cannot_be_joined() {
        let size = 4;
        let mut edges = Vec::new();
        for row in 0..size {
            for column in 0..size - 1 {
                let cell = row * size + column;
                edges.push(GridEdge {
                    line: row,
                    bit: 1 << column,
                    cells: [cell, cell + 1],
                });
            }
        }
        for column in 0..size {
            for row in 0..size - 1 {
                let cell = row * size + column;
                edges.push(GridEdge {
                    line: size + column,
                    bit: 1 << row,
                    cells: [cell, cell + size],
                });
            }
        }
        let crust = Crust {
            size,
            clues: Vec::new(),
            shared_region: None,
            fixed_edges: Vec::new(),
            fixed_edge_domains: Vec::new(),
            sets: DigitSets::new(size),
            lines: Vec::new(),
            edges,
            geometry: RegionGeometry::new(size),
        };
        let mut boundaries = [Edges::open(size); 2 * MAX_SIZE];
        for edge in &crust.edges {
            if edge.cells == [0, 1] || edge.cells == [5, 6] {
                boundaries[edge.line].boundary &= !edge.bit;
            }
        }
        let mut candidates = [0b1111; MAX_CELLS];
        candidates[0] = 0b0011;
        candidates[1] = 0b0011;
        candidates[5] = 0b0011;
        candidates[6] = 0b1100;

        assert!(
            crust
                .restrict_regions(&mut boundaries, &mut candidates)
                .is_some()
        );
        let edge = crust
            .edges
            .iter()
            .find(|edge| edge.cells == [1, 5])
            .unwrap();
        assert_ne!(boundaries[edge.line].boundary & edge.bit, 0);
        assert_eq!(boundaries[edge.line].internal & edge.bit, 0);
    }

    #[test]
    fn possible_crust_zones_respect_their_region_digit_multiplicity() {
        let mut candidates = vec![0b0011; 2];
        candidates.extend([0b1110; 6]);
        assert_eq!(
            restrict_region_digit_counts(4, &(0..8).collect::<Vec<_>>(), &mut candidates),
            Some(true)
        );
        assert_eq!(&candidates[..2], &[0b0001; 2]);

        let mut too_many_forced = [
            0b0001, 0b0001, 0b0001, 0b0010, 0b0010, 0b0100, 0b0100, 0b1000,
        ];
        assert_eq!(
            restrict_region_digit_counts(4, &(0..8).collect::<Vec<_>>(), &mut too_many_forced),
            None
        );
        let mut too_few_possible = [
            0b0001, 0b0010, 0b0010, 0b0100, 0b0100, 0b1000, 0b1000, 0b1110,
        ];
        assert_eq!(
            restrict_region_digit_counts(4, &(0..8).collect::<Vec<_>>(), &mut too_few_possible),
            None
        );
    }

    #[test]
    fn single_region_possible_zone_applies_matching_support() {
        let mut candidates = [0b0011, 0b0011, 0b0111, 0b1111];
        assert_eq!(
            restrict_possible_zone(4, &[0, 1, 2, 3], &mut candidates),
            Some(true)
        );
        assert_eq!(&candidates[2..], &[0b0100, 0b1000]);
    }

    #[test]
    fn crust_region_propagation_uses_possible_zone_digit_multiplicity() {
        let size = 4;
        let mut edges = Vec::new();
        for row in 0..size {
            for column in 0..size - 1 {
                let cell = row * size + column;
                edges.push(GridEdge {
                    line: row,
                    bit: 1 << column,
                    cells: [cell, cell + 1],
                });
            }
        }
        for column in 0..size {
            for row in 0..size - 1 {
                let cell = row * size + column;
                edges.push(GridEdge {
                    line: size + column,
                    bit: 1 << row,
                    cells: [cell, cell + size],
                });
            }
        }
        let crust = Crust {
            size,
            clues: Vec::new(),
            shared_region: None,
            fixed_edges: Vec::new(),
            fixed_edge_domains: Vec::new(),
            sets: DigitSets::new(size),
            lines: Vec::new(),
            edges,
            geometry: RegionGeometry::new(size),
        };
        let mut boundaries = [Edges::open(size); 2 * MAX_SIZE];
        for edge in &crust.edges {
            if edge.cells[0] / size == 1 && edge.cells[1] / size == 2 {
                boundaries[edge.line].internal &= !edge.bit;
            }
        }
        let mut candidates = [0b1111; MAX_CELLS];
        candidates[0] = 0b0011;
        candidates[5] = 0b0011;
        for cell in 0..8 {
            if cell != 0 && cell != 5 {
                candidates[cell] = 0b1110;
            }
        }

        assert_eq!(
            crust.restrict_regions(&mut boundaries, &mut candidates),
            Some((false, true))
        );
        assert_eq!(candidates[0], 0b0001);
        assert_eq!(candidates[5], 0b0001);
    }
}
