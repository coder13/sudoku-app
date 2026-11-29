use super::{ProofPosition, VariantDeduction, VariantTechnique};
use crate::CELLS;
use crate::variant::CompiledVariant;

impl CompiledVariant {
    pub(super) fn row_indexer_proofs(
        &self,
        position: &ProofPosition<'_>,
        technique: VariantTechnique,
        proofs: &mut Vec<VariantDeduction>,
    ) {
        for clue in &self.row_indexers {
            let mut supported: [u16; CELLS] = std::array::from_fn(|cell| position.domain(cell));
            if !matches!(clue.restrict(&position.board, &mut supported), Ok(true)) {
                continue;
            }
            let cells = clue.scope();
            if let Some(proof) = position.explain_constraint(
                technique,
                &[clue.rule_index],
                &cells,
                cells.iter().map(|&cell| supported[cell]),
            ) {
                proofs.push(proof);
            }
        }
    }
}
