//! Row Indexer marker relationships.

use super::{VariantDefinitionError, cell_mask};
use crate::{Board, CELLS, hints::digit_bit};

#[derive(Clone, Debug)]
pub(super) struct CompiledRowIndexer {
    pub(super) rule_index: usize,
    pub(super) cells: Vec<usize>,
}

impl CompiledRowIndexer {
    pub(super) fn compile(
        rule_index: usize,
        cells: &[usize],
    ) -> Result<Self, VariantDefinitionError> {
        let Some(mask) = cell_mask(cells) else {
            return Err(VariantDefinitionError::InvalidRule(rule_index));
        };
        if cells.is_empty() || mask.count_ones() as usize != cells.len() {
            return Err(VariantDefinitionError::InvalidRule(rule_index));
        }
        Ok(Self {
            rule_index,
            cells: cells.to_vec(),
        })
    }

    pub(super) fn scope(&self) -> Vec<usize> {
        let mut scope = Vec::new();
        for &cell in &self.cells {
            let column = cell % 9;
            for row in 0..9 {
                let target = row * 9 + column;
                if !scope.contains(&target) {
                    scope.push(target);
                }
            }
        }
        scope
    }

    /// Keep marker digits and the indicated row positions in mutual support.
    pub(super) fn restrict(&self, board: &Board, masks: &mut [u16; CELLS]) -> Result<bool, ()> {
        let mut changed = false;
        for &marker in &self.cells {
            let row_digit = (marker / 9 + 1) as u8;
            let column = marker % 9;
            let marker_domain = if board[marker] == 0 {
                masks[marker]
            } else {
                digit_bit(board[marker])
            };
            let required = digit_bit(row_digit);
            let mut supported_rows = 0u16;
            for row in 0..9 {
                let marker_digit = (row + 1) as u8;
                let target = row * 9 + column;
                let target_domain = if board[target] == 0 {
                    masks[target]
                } else {
                    digit_bit(board[target])
                };
                if marker_domain & digit_bit(marker_digit) != 0 && target_domain & required != 0 {
                    supported_rows |= digit_bit(marker_digit);
                }
            }
            if supported_rows == 0 {
                return Err(());
            }
            if board[marker] == 0 && masks[marker] != supported_rows {
                masks[marker] &= supported_rows;
                if masks[marker] == 0 {
                    return Err(());
                }
                changed = true;
            }
            for row in 0..9 {
                let target = row * 9 + column;
                if supported_rows & digit_bit((row + 1) as u8) != 0 {
                    continue;
                }
                if board[target] == row_digit {
                    return Err(());
                }
                if board[target] == 0 && masks[target] & required != 0 {
                    masks[target] &= !required;
                    if masks[target] == 0 {
                        return Err(());
                    }
                    changed = true;
                }
            }
        }
        Ok(changed)
    }
}
