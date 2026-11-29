use serde::{Deserialize, Serialize};
use serde_json::json;

use super::{ResponseValue, ResultValue, puzzle_error, sized::candidate_removals};
use crate::{
    Analysis, CompositeExtraHouse, CompositeGrid, CompositeHouse, CompositeSubgrid, SEARCH_LIMIT,
};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(super) struct Definition {
    version: u8,
    size: usize,
    grids: Vec<CompositeSubgrid>,
    digits: Vec<u8>,
    #[serde(default)]
    extra_houses: Vec<CompositeExtraHouse>,
}

#[derive(Deserialize)]
#[serde(tag = "operation", rename_all = "kebab-case")]
pub(super) enum Operation {
    Layout,
    Candidates,
    SolveUnique,
    Hints {
        eliminations: Option<Vec<u16>>,
        limit: Option<usize>,
    },
    Trace {
        eliminations: Option<Vec<u16>>,
        limit: Option<usize>,
    },
}

#[derive(Serialize)]
struct Layout<'a> {
    coordinates: &'a [[usize; 2]],
    grids: Vec<&'a [usize]>,
    houses: &'a [CompositeHouse],
}

pub(super) fn execute(definition: Definition, operation: Operation) -> ResultValue<ResponseValue> {
    let Definition {
        version,
        size,
        grids,
        digits,
        extra_houses,
    } = definition;
    if version != 1 {
        return Err((
            "unsupported-format",
            "This overlapping grid format is unsupported.",
        ));
    }
    let layout = CompositeGrid::new(size, &grids, &extra_houses).ok_or((
        "invalid-layout",
        "Check the overlapping grid positions and houses.",
    ))?;
    if digits.len() != layout.coordinates().len()
        || digits.iter().any(|&digit| usize::from(digit) > size)
    {
        return Err((
            "invalid-grid",
            "The cell count and digits must match the overlapping grids.",
        ));
    }
    let removals = |value| candidate_removals(value, digits.len(), layout.digit_mask());
    Ok(match operation {
        Operation::Layout => ResponseValue::Json(json!(Layout {
            coordinates: layout.coordinates(),
            grids: (0..grids.len())
                .filter_map(|grid| layout.local_cells(grid))
                .collect(),
            houses: layout.houses(),
        })),
        Operation::Candidates => ResponseValue::Json(json!(layout.candidates(&digits))),
        Operation::SolveUnique => {
            let (analysis, solution) = layout.solve_unique(&digits, SEARCH_LIMIT);
            ResponseValue::Json(match analysis {
                Analysis::Unique => json!({ "status": "unique", "solution": solution }),
                _ => json!({ "status": puzzle_error(analysis).0 }),
            })
        }
        Operation::Hints {
            eliminations,
            limit,
        } => ResponseValue::CompositeHints(layout.hints(
            &digits,
            &removals(eliminations)?,
            limit.unwrap_or(10).min(1024),
        )),
        Operation::Trace {
            eliminations,
            limit,
        } => {
            let eliminations = removals(eliminations)?;
            ResponseValue::CompositeTrace(layout.trace(
                digits,
                eliminations,
                limit.unwrap_or(2048).min(4096),
            ))
        }
    })
}
