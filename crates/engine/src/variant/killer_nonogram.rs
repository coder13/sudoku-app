use super::KillerCage;
use crate::CELLS;

const LINE_MASKS: usize = 1 << 9;
const SEARCH_LIMIT: usize = 250_000;

fn runs(mask: u16) -> Vec<u8> {
    let mut result = Vec::new();
    let mut length = 0;
    for column in 0..9 {
        if mask & (1 << column) != 0 {
            length += 1;
        } else if length > 0 {
            result.push(length);
            length = 0;
        }
    }
    if length > 0 {
        result.push(length);
    }
    result
}

fn valid_runs(clues: &[u8]) -> bool {
    clues.len() <= 5
        && clues.iter().all(|&length| (1..=9).contains(&length))
        && clues.iter().map(|&length| usize::from(length)).sum::<usize>()
            + clues.len().saturating_sub(1)
            <= 9
}

fn line_masks(clues: &[u8]) -> Vec<u16> {
    if !valid_runs(clues) {
        return Vec::new();
    }
    (0..LINE_MASKS)
        .filter(|&mask| runs(mask as u16).as_slice() == clues)
        .map(|mask| mask as u16)
        .collect()
}

fn unique_solution(rows: &[Vec<u8>], columns: &[Vec<u8>]) -> Option<Vec<usize>> {
    if rows.len() != 9 || columns.len() != 9 || rows.iter().any(|line| !valid_runs(line))
        || columns.iter().any(|line| !valid_runs(line))
    {
        return None;
    }
    let total = |lines: &[Vec<u8>]| {
        lines
            .iter()
            .flatten()
            .map(|&length| usize::from(length))
            .sum::<usize>()
    };
    if total(rows) != total(columns) {
        return None;
    }
    let row_masks: Vec<_> = rows.iter().map(|line| line_masks(line)).collect();
    let column_masks: Vec<_> = columns.iter().map(|line| line_masks(line)).collect();
    if row_masks.iter().any(Vec::is_empty) || column_masks.iter().any(Vec::is_empty) {
        return None;
    }

    fn visit(
        row: usize,
        row_masks: &[Vec<u16>],
        possible_columns: &[Vec<u16>],
        chosen: &mut Vec<u16>,
        solutions: &mut Vec<[u16; 9]>,
        visited: &mut usize,
    ) {
        if solutions.len() > 1 || *visited > SEARCH_LIMIT {
            return;
        }
        for &mask in &row_masks[row] {
            *visited += 1;
            if *visited > SEARCH_LIMIT {
                return;
            }
            let narrowed: Vec<Vec<u16>> = possible_columns
                .iter()
                .enumerate()
                .map(|(column, candidates)| {
                    candidates
                        .iter()
                        .copied()
                        .filter(|candidate| {
                            (candidate & (1 << row) != 0) == (mask & (1 << column) != 0)
                        })
                        .collect()
                })
                .collect();
            if narrowed.iter().any(Vec::is_empty) {
                continue;
            }
            chosen.push(mask);
            if row == 8 {
                solutions.push(chosen.as_slice().try_into().expect("nine row masks"));
            } else {
                visit(row + 1, row_masks, &narrowed, chosen, solutions, visited);
            }
            chosen.pop();
            if solutions.len() > 1 || *visited > SEARCH_LIMIT {
                return;
            }
        }
    }

    let mut solutions = Vec::new();
    let mut visited = 0;
    visit(
        0,
        &row_masks,
        &column_masks,
        &mut Vec::with_capacity(9),
        &mut solutions,
        &mut visited,
    );
    if solutions.len() != 1 || visited > SEARCH_LIMIT {
        return None;
    }
    Some(
        solutions[0]
            .iter()
            .enumerate()
            .flat_map(|(row, &mask)| {
                (0..9)
                    .filter(move |&column| mask & (1 << column) != 0)
                    .map(move |column| row * 9 + column)
            })
            .collect(),
    )
}

pub(super) fn compile(
    rows: &[Vec<u8>],
    columns: &[Vec<u8>],
    cell_values: &str,
    shaded_cells: &[usize],
) -> Result<Vec<KillerCage>, ()> {
    let values = cell_values.as_bytes();
    if values.len() != CELLS || values.iter().any(|value| !(b'1'..=b'9').contains(value))
        || shaded_cells.is_empty()
        || shaded_cells.iter().any(|&cell| cell >= CELLS)
        || shaded_cells.windows(2).any(|pair| pair[0] >= pair[1])
    {
        return Err(());
    }
    if unique_solution(rows, columns).as_deref() != Some(shaded_cells) {
        return Err(());
    }

    let mut is_shaded = [false; CELLS];
    for &cell in shaded_cells {
        is_shaded[cell] = true;
    }
    let mut visited = [false; CELLS];
    let mut cages = Vec::new();
    for &start in shaded_cells {
        if visited[start] {
            continue;
        }
        visited[start] = true;
        let mut pending = vec![start];
        let mut cells = Vec::new();
        while let Some(cell) = pending.pop() {
            cells.push(cell);
            let row = cell / 9;
            let column = cell % 9;
            for neighbor in [
                if row > 0 { Some(cell - 9) } else { None },
                if row < 8 { Some(cell + 9) } else { None },
                if column > 0 { Some(cell - 1) } else { None },
                if column < 8 { Some(cell + 1) } else { None },
            ]
            .into_iter()
            .flatten()
            {
                if is_shaded[neighbor] && !visited[neighbor] {
                    visited[neighbor] = true;
                    pending.push(neighbor);
                }
            }
        }
        cells.sort_unstable();
        let sum = cells
            .iter()
            .map(|&cell| u16::from(values[cell] - b'0'))
            .sum();
        cages.push(KillerCage {
            cells,
            sum,
            ignored_cells: None,
        });
    }
    Ok(cages)
}
