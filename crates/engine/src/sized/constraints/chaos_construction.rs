use super::{MAX_CELLS, SizedGrid};

const JOIN: u8 = 1;
const BOUNDARY: u8 = 2;
const BOTH: u8 = JOIN | BOUNDARY;

/// In Seven, adjacent cells share a region exactly when their digits do not
/// add to seven. Candidate support and region geometry constrain each other.
#[derive(Debug)]
pub(super) struct ChaosConstruction {
    size: usize,
    edges: Vec<[usize; 2]>,
    boundary_clues: Vec<[usize; 2]>,
}

impl ChaosConstruction {
    pub(super) fn compile(layout: &SizedGrid, boundary_clues: &[[usize; 2]]) -> Option<Self> {
        let size = layout.size();
        if size != 6 || layout.has_regions() || boundary_clues.len() > 2 * size * (size - 1) {
            return None;
        }
        let mut seen = [false; MAX_CELLS * MAX_CELLS];
        for &[a, b] in boundary_clues {
            if a >= size * size
                || b >= size * size
                || (a / size).abs_diff(b / size) + (a % size).abs_diff(b % size) != 1
            {
                return None;
            }
            let key = a.min(b) * MAX_CELLS + a.max(b);
            if std::mem::replace(&mut seen[key], true) {
                return None;
            }
        }
        let edges = (0..size * size)
            .flat_map(|cell| {
                let row = cell / size;
                let column = cell % size;
                [
                    (column + 1 < size).then_some([cell, cell + 1]),
                    (row + 1 < size).then_some([cell, cell + size]),
                ]
                .into_iter()
                .flatten()
            })
            .collect();
        Some(Self {
            size,
            edges,
            boundary_clues: boundary_clues.to_vec(),
        })
    }

    /// Return the inferred connected regions for a complete digit grid.
    pub(super) fn partition(&self, digits: &[u8]) -> Option<Vec<Vec<usize>>> {
        if digits.len() < self.size * self.size || digits[..self.size * self.size].contains(&0) {
            return None;
        }
        let mut components = Components::new(self.size * self.size);
        for &[a, b] in &self.edges {
            if digits[a] + digits[b] != 7 {
                components.merge(a, b);
            }
        }
        for &[a, b] in &self.edges {
            if digits[a] + digits[b] == 7 && components.find(a) == components.find(b) {
                return None;
            }
        }
        for &[a, b] in &self.boundary_clues {
            if digits[a] + digits[b] != 7 {
                return None;
            }
        }

        let mut regions: Vec<Vec<usize>> = Vec::with_capacity(self.size);
        let mut roots = Vec::with_capacity(self.size);
        for cell in 0..self.size * self.size {
            let root = components.find(cell);
            if let Some(index) = roots.iter().position(|&known| known == root) {
                regions[index].push(cell);
            } else {
                roots.push(root);
                regions.push(vec![cell]);
            }
        }
        let full = (1u16 << self.size) - 1;
        if regions.iter().any(|region| {
            if region.len() != self.size {
                return true;
            }
            let mut used = 0u16;
            for &cell in region {
                let digit = digits[cell];
                if digit == 0 || digit as usize > self.size {
                    return true;
                }
                let bit = 1 << (digit - 1);
                if used & bit != 0 {
                    return true;
                }
                used |= bit;
            }
            used != full
        }) {
            return None;
        }
        Some(regions)
    }

    /// Propagate possible joins and boundaries through connected regions.
    pub(super) fn restrict(&self, candidates: &mut [u16]) -> Option<bool> {
        let count = self.size * self.size;
        let clues: Vec<_> = self
            .edges
            .iter()
            .map(|edge| {
                self.boundary_clues.contains(edge)
                    || self.boundary_clues.contains(&[edge[1], edge[0]])
            })
            .collect();
        let mut edge_domains = vec![BOTH; self.edges.len()];
        for (domain, &clue) in edge_domains.iter_mut().zip(&clues) {
            if clue {
                *domain &= BOUNDARY;
            }
        }

        let mut narrowed = false;
        loop {
            let mut changed = false;
            for (index, &[a, b]) in self.edges.iter().enumerate() {
                let possible = relation_domain(candidates[a], candidates[b], self.size);
                edge_domains[index] &= possible;
                if edge_domains[index] == 0 {
                    return None;
                }
            }

            let mut forced = Components::new(count);
            let mut possible = Components::new(count);
            for (&[a, b], &domain) in self.edges.iter().zip(&edge_domains) {
                if domain & BOUNDARY == 0 {
                    forced.merge(a, b);
                }
                if domain & JOIN != 0 {
                    possible.merge(a, b);
                }
            }

            let mut known = [0u16; MAX_CELLS];
            let mut zone_digits = [0u16; MAX_CELLS];
            for (cell, &mask) in candidates[..count].iter().enumerate() {
                if mask == 0 {
                    return None;
                }
                let component = forced.find(cell);
                let zone = possible.find(cell);
                if forced.sizes[component] > self.size || possible.sizes[zone] % self.size != 0 {
                    return None;
                }
                zone_digits[zone] |= mask;
                if mask.count_ones() == 1 {
                    if known[component] & mask != 0 {
                        return None;
                    }
                    known[component] |= mask;
                }
            }

            for (cell, mask) in candidates[..count].iter_mut().enumerate() {
                let root = forced.find(cell);
                let zone = possible.find(cell);
                if zone_digits[zone].count_ones() as usize != self.size {
                    return None;
                }
                if mask.count_ones() > 1 {
                    let allowed = *mask & !known[root];
                    if allowed == 0 {
                        return None;
                    }
                    changed |= *mask != allowed;
                    narrowed |= *mask != allowed;
                    *mask = allowed;
                }
            }

            for (index, &[a, b]) in self.edges.iter().enumerate() {
                let left = forced.find(a);
                let right = forced.find(b);
                let zone = possible.find(a);
                let exact_zone = zone == possible.find(b) && possible.sizes[zone] == self.size;
                let domain = &mut edge_domains[index];
                let before = *domain;
                if left == right || exact_zone {
                    *domain &= !BOUNDARY;
                } else if forced.sizes[left] + forced.sizes[right] > self.size
                    || known[left] & known[right] != 0
                {
                    *domain &= !JOIN;
                }
                if *domain == 0 {
                    return None;
                }
                changed |= before != *domain;

                let (left_support, right_support) =
                    pair_support(candidates[a], candidates[b], *domain, self.size);
                if left_support == 0 || right_support == 0 {
                    return None;
                }
                changed |= candidates[a] != left_support || candidates[b] != right_support;
                narrowed |= candidates[a] != left_support || candidates[b] != right_support;
                candidates[a] = left_support;
                candidates[b] = right_support;
            }

            if !changed {
                return Some(narrowed);
            }
        }
    }
}

fn relation_domain(left: u16, right: u16, size: usize) -> u8 {
    let mut domain = 0;
    for a in 1..=size {
        if left & (1 << (a - 1)) == 0 {
            continue;
        }
        for b in 1..=size {
            if right & (1 << (b - 1)) == 0 {
                continue;
            }
            domain |= if a + b == size + 1 { BOUNDARY } else { JOIN };
        }
    }
    domain
}

fn pair_support(left: u16, right: u16, domain: u8, size: usize) -> (u16, u16) {
    let mut left_support = 0;
    let mut right_support = 0;
    for a in 1..=size {
        let a_bit = 1 << (a - 1);
        if left & a_bit == 0 {
            continue;
        }
        for b in 1..=size {
            let b_bit = 1 << (b - 1);
            if right & b_bit == 0 {
                continue;
            }
            let relation = if a + b == size + 1 { BOUNDARY } else { JOIN };
            if domain & relation != 0 {
                left_support |= a_bit;
                right_support |= b_bit;
            }
        }
    }
    (left_support, right_support)
}

struct Components {
    parents: [usize; MAX_CELLS],
    sizes: [usize; MAX_CELLS],
}

impl Components {
    fn new(count: usize) -> Self {
        Self {
            parents: std::array::from_fn(|cell| cell),
            sizes: std::array::from_fn(|cell| usize::from(cell < count)),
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
    use super::super::{SizedConstraint, SizedConstraintGrid};
    use super::{BOUNDARY, ChaosConstruction, JOIN, pair_support, relation_domain};
    use crate::sized::SizedGrid;

    #[test]
    fn seven_is_a_boundary_and_other_totals_are_joins() {
        let one = 1u16;
        let six = 1u16 << 5;
        let five = 1u16 << 4;
        assert_eq!(relation_domain(one, six, 6), BOUNDARY);
        assert_eq!(pair_support(one, six, BOUNDARY | JOIN, 6), (one, six));
        assert_eq!(relation_domain(one, five, 6), JOIN);
        assert_eq!(pair_support(one, five, BOUNDARY | JOIN, 6), (one, five));
    }

    #[test]
    fn rejects_a_partition_without_connected_six_cell_regions() {
        let layout = SizedGrid::without_regions(6).unwrap();
        let chaos = ChaosConstruction::compile(&layout, &[]).unwrap();
        let latin = (0..36)
            .map(|cell| (((cell / 6 + cell % 6) % 6) + 1) as u8)
            .collect::<Vec<_>>();

        assert!(chaos.partition(&latin).is_none());
    }

    #[test]
    fn seven_solves_the_sourced_thermometers_into_connected_regions() {
        let layout = SizedGrid::without_regions(6).unwrap();
        let rules = [
            SizedConstraint::ChaosConstruction {
                boundary_clues: vec![],
            },
            SizedConstraint::Thermometer { cells: vec![9, 8] },
            SizedConstraint::Thermometer {
                cells: vec![15, 21, 26],
            },
        ];
        let grid = SizedConstraintGrid::with_layout(layout, &rules).unwrap();
        let digits = grid
            .solve(&[0; 36], 2_000_000)
            .expect("Seven and its published thermometers should admit a completion");
        let regions = grid.inferred_regions(&digits, 1_000_000).unwrap();
        assert_eq!(regions.len(), 6);

        let mut membership = [usize::MAX; 36];
        for (region_index, region) in regions.iter().enumerate() {
            assert_eq!(region.len(), 6);
            assert_eq!(
                region
                    .iter()
                    .map(|&cell| digits[cell])
                    .collect::<std::collections::HashSet<_>>()
                    .len(),
                6
            );
            let region_cells = region
                .iter()
                .copied()
                .collect::<std::collections::HashSet<_>>();
            let mut connected = std::collections::HashSet::from([region[0]]);
            loop {
                let before = connected.len();
                for &cell in &region_cells {
                    if connected.iter().any(|&known| {
                        (cell / 6).abs_diff(known / 6) + (cell % 6).abs_diff(known % 6) == 1
                    }) {
                        connected.insert(cell);
                    }
                }
                if before == connected.len() {
                    break;
                }
            }
            assert_eq!(
                connected.len(),
                region.len(),
                "inferred region must be connected"
            );
            for &cell in region {
                membership[cell] = region_index;
            }
        }
        for cell in 0..36 {
            for neighbor in [cell + 1, cell + 6]
                .into_iter()
                .filter(|&other| other < 36 && (other == cell + 6 || other / 6 == cell / 6))
            {
                assert_eq!(
                    membership[cell] != membership[neighbor],
                    digits[cell] + digits[neighbor] == 7
                );
            }
        }
    }

    #[test]
    fn authored_boundary_requires_a_sum_of_seven() {
        let layout = SizedGrid::without_regions(6).unwrap();
        let chaos = ChaosConstruction::compile(&layout, &[[0, 1]]).unwrap();
        let latin = (0..36)
            .map(|cell| (((cell / 6 + cell % 6) % 6) + 1) as u8)
            .collect::<Vec<_>>();

        assert!(chaos.partition(&latin).is_none());
    }
}
