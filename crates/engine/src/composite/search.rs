//! Sparse exact cover for the remaining cell and house-digit requirements.

use crate::{Analysis, Candidate};

use super::CompositeGrid;

#[derive(Clone)]
struct Link {
    left: usize,
    right: usize,
    up: usize,
    down: usize,
    column: usize,
    placement: usize,
}

impl Link {
    fn header(index: usize) -> Self {
        Self {
            left: index,
            right: index,
            up: index,
            down: index,
            column: index,
            placement: 0,
        }
    }
}

pub(super) fn solve(
    layout: &CompositeGrid,
    digits: &[u8],
    used: &[u16],
    budget: u32,
) -> (Analysis, Option<Vec<u8>>) {
    let mut search = Search {
        links: vec![Link::header(0)],
        sizes: vec![0],
        placements: Vec::new(),
        selected: Vec::with_capacity(digits.len()),
        first: Vec::new(),
        count: 0,
        budget,
    };
    let mut blanks: Vec<_> = digits
        .iter()
        .enumerate()
        .filter_map(|(cell, &digit)| (digit == 0).then_some(cell))
        .collect();
    // When two requirements have the same number of choices, start with the
    // cells that constrain the most component houses.
    blanks.sort_by_key(|&cell| std::cmp::Reverse(layout.memberships[cell].len()));
    let mut cell_columns = vec![0; digits.len()];
    for cell in blanks {
        cell_columns[cell] = search.add_column();
    }
    let house_columns: Vec<_> = used
        .iter()
        .map(|&placed| {
            std::array::from_fn::<_, 16, _>(|rank| {
                if layout.full & !placed & (1 << rank) != 0 {
                    search.add_column()
                } else {
                    0
                }
            })
        })
        .collect();

    for (cell, &column) in cell_columns.iter().enumerate() {
        if column == 0 {
            continue;
        }
        let mut allowed = layout.available(cell, used);
        while allowed != 0 {
            let rank = allowed.trailing_zeros() as usize;
            allowed ^= 1 << rank;
            let columns = std::iter::once(column).chain(
                layout.memberships[cell]
                    .iter()
                    .map(|&house| house_columns[house][rank]),
            );
            search.add_placement(
                Candidate {
                    cell,
                    digit: rank as u8 + 1,
                },
                columns,
            );
        }
    }
    if search.visit().is_none() {
        return (Analysis::SearchLimit, None);
    }
    match search.count {
        0 => (Analysis::Unsolvable, None),
        1 => {
            let mut solution = digits.to_vec();
            for choice in search.first {
                let Candidate { cell, digit } = search.placements[choice];
                solution[cell] = digit;
            }
            (Analysis::Unique, Some(solution))
        }
        _ => (Analysis::Multiple, None),
    }
}

struct Search {
    links: Vec<Link>,
    sizes: Vec<usize>,
    placements: Vec<Candidate>,
    selected: Vec<usize>,
    first: Vec<usize>,
    count: u8,
    budget: u32,
}

impl Search {
    fn add_column(&mut self) -> usize {
        let index = self.links.len();
        let left = self.links[0].left;
        self.links.push(Link {
            left,
            right: 0,
            ..Link::header(index)
        });
        self.links[left].right = index;
        self.links[0].left = index;
        self.sizes.push(0);
        index
    }

    fn add_placement(&mut self, candidate: Candidate, columns: impl Iterator<Item = usize>) {
        let placement = self.placements.len();
        self.placements.push(candidate);
        let first = self.links.len();
        let mut left = first;
        for column in columns {
            let index = self.links.len();
            let up = self.links[column].up;
            self.links.push(Link {
                left,
                right: first,
                up,
                down: column,
                column,
                placement,
            });
            self.links[left].right = index;
            self.links[first].left = index;
            self.links[up].down = index;
            self.links[column].up = index;
            self.sizes[column] += 1;
            left = index;
        }
    }

    fn cover(&mut self, column: usize) {
        let Link {
            left,
            right,
            mut down,
            ..
        } = self.links[column];
        self.links[left].right = right;
        self.links[right].left = left;
        while down != column {
            let row = down;
            let mut node = self.links[row].right;
            while node != row {
                let Link {
                    right,
                    up,
                    down,
                    column,
                    ..
                } = self.links[node];
                self.links[up].down = down;
                self.links[down].up = up;
                self.sizes[column] -= 1;
                node = right;
            }
            down = self.links[row].down;
        }
    }

    fn uncover(&mut self, column: usize) {
        let Link {
            left,
            right,
            mut up,
            ..
        } = self.links[column];
        while up != column {
            let row = up;
            let mut node = self.links[row].left;
            while node != row {
                let Link {
                    left,
                    up,
                    down,
                    column,
                    ..
                } = self.links[node];
                self.sizes[column] += 1;
                self.links[up].down = node;
                self.links[down].up = node;
                node = left;
            }
            up = self.links[row].up;
        }
        self.links[left].right = column;
        self.links[right].left = column;
    }

    fn visit(&mut self) -> Option<()> {
        self.budget = self.budget.checked_sub(1)?;
        let mut column = self.links[0].right;
        if column == 0 {
            self.count += 1;
            if self.count == 1 {
                self.first.clone_from(&self.selected);
            }
            return Some(());
        }
        let mut next = self.links[column].right;
        while next != 0 && self.sizes[column] != 0 {
            if self.sizes[next] < self.sizes[column] {
                column = next;
            }
            next = self.links[next].right;
        }
        if self.sizes[column] == 0 {
            return Some(());
        }
        self.cover(column);
        let mut row = self.links[column].down;
        while row != column && self.count < 2 {
            self.selected.push(self.links[row].placement);
            let mut node = self.links[row].right;
            while node != row {
                self.cover(self.links[node].column);
                node = self.links[node].right;
            }
            self.visit()?;
            while self.links[node].left != row {
                node = self.links[node].left;
                self.uncover(self.links[node].column);
            }
            self.selected.pop();
            row = self.links[row].down;
        }
        self.uncover(column);
        Some(())
    }
}
