//! Typed rules for a single 9 × 9 grid.

use std::sync::OnceLock;

use crate::{Board, CELLS, SizedDotRelation, SizedLabeledDot};

mod aqre;
mod cages;
mod colored_groups;
mod compile;
#[cfg(any(feature = "generation", test))]
mod generation;
pub(crate) mod global_entropy;
mod killer_nonogram;
mod kurodoko;
mod lines;
mod logical;
mod pairs;
pub(crate) use pairs::PairConstraint;
mod row_indexer;
use row_indexer::CompiledRowIndexer;
mod sandwich_region;
use sandwich_region::CompiledSandwichRegion;
#[cfg(any(feature = "teaching", test))]
mod practice;
mod quadruple;
mod search;
mod symmetry;
mod visibility;
#[cfg(feature = "wasm-api")]
mod wire;

use aqre::AqreConstraint;
pub use aqre::{AqreCount, AqreGivenShade, AqreKind, AqrePositionError, AqreRegion, AqreShade};
use cages::{CageHouseSum, CompiledCage};
use colored_groups::ColoredGroupsConstraint;
pub use colored_groups::ColoredGroupsPositionError;
#[cfg(any(feature = "generation", test))]
pub use generation::{
    GeneratedVariant, MarkerFamily, OutsideClueKind, RuleDependency, VariantClueLayout,
    VariantGenerationError, VariantGenerationOptions, start_variant_generation,
};
use kurodoko::KurodokoConstraint;
pub use kurodoko::KurodokoPositionError;
use lines::{
    DisjointGroupSum, GroupSumChain, GroupSumHouse, GroupSumPhase, LineConstraint, ModularSum,
};
pub(crate) use lines::{
    digit_set_support, reachable_sums, reachable_sums_with_offset, region_sum_ranges,
    sum_support_with_prefix, sum_support_with_prefix_and_offset,
};
pub(crate) use lines::{renban_support, wide_renban_support};
pub use logical::{
    VARIANT_SCORING_VERSION, VariantClueScope, VariantConstraintCheck, VariantConstraintScope,
    VariantDeduction, VariantEntropyAreaProof, VariantEvidence, VariantExclusionPremise,
    VariantGroupLineHouseCase, VariantGroupLineHouseConflict, VariantGroupLineHouseProof,
    VariantGroupOrderBranch, VariantGroupOrderCheck, VariantGroupOrderEliminationProof,
    VariantGroupOrderProof, VariantGroupOrderRefutation, VariantGroupOrderScope,
    VariantGroupSumChainProof, VariantGroupSumLink, VariantGroupSumLinkSource,
    VariantKropkiHouseProof, VariantLineHouseProof, VariantLinkedClueProof, VariantLogicalError,
    VariantLowerPath, VariantMatchingDigitBlock, VariantMatchingDigitCheck,
    VariantMatchingDigitProof, VariantMatchingLayoutCase, VariantMatchingLayoutProof,
    VariantRating, VariantRayHouseProof, VariantRegionSumHouseLine, VariantRegionSumHouseProof,
    VariantRegionSumPart, VariantRegionSumProof, VariantRenbanGroupConflict,
    VariantRenbanGroupPlacement, VariantRenbanGroupProjection, VariantRenbanGroupProof,
    VariantRenbanHouseProof, VariantRenbanSumHouseProof, VariantRenbanSumHouseWitness,
    VariantRenbanSumProof, VariantReplay, VariantSumPairProof, VariantTechnique,
    VariantThermometerHouseProof, VariantTrace, VariantTrialFailure,
};
use pairs::{DigitRestrictionClue, PairClue, ParityClue, PositiveSum};
#[cfg(all(
    feature = "teaching",
    feature = "wasm-api",
    any(target_arch = "wasm32", test, feature = "cli")
))]
pub(crate) use practice::generate_practice_example;
#[cfg(any(feature = "teaching", test))]
pub use practice::{VariantPracticeError, VariantPracticeExercise, variant_practice_examples};
use quadruple::Quadruple;
pub(crate) use search::record_support;
mod lettered_quadruples;
use lettered_quadruples::LetteredQuadruples;
mod neighbor_match;
use neighbor_match::CompiledNeighborMatch;
mod conditional_neighbor;
use conditional_neighbor::CompiledConditionalNeighbor;
mod magic_square;
use magic_square::CompiledMagicSquare;
mod unknown_cage_sums;
pub(crate) use quadruple::QuadrupleSupport;
pub use search::VariantPositionError;
pub(crate) use symmetry::SquareTransform;
pub use symmetry::canonical_variant;
use unknown_cage_sums::CompiledUnknownCageSums;
pub use visibility::{VariantVisibility, VariantVisibilityError};

/// The version of the structured puzzle and position format.
pub const VARIANT_FORMAT_VERSION: u32 = 1;
/// Profile that enables irregular-house wings, grouped links, forcing chains and entropy singles.
pub const REGION_LOGIC_VERSION: u32 = 29;
/// Default maximum nodes for a variant exact search.
pub const DEFAULT_VARIANT_SEARCH_NODES: u32 = crate::SEARCH_LIMIT;

/// Which of the two long diagonals to require as a house.
#[derive(Clone, Copy, Debug, Eq, Hash, Ord, PartialEq, PartialOrd)]
#[cfg_attr(
    feature = "wasm-api",
    derive(serde::Deserialize, serde::Serialize),
    serde(rename_all = "kebab-case")
)]
pub enum Diagonal {
    /// The diagonal from the top-left to the bottom-right cell.
    Main,
    /// The diagonal from the top-right to the bottom-left cell.
    Anti,
}

impl Diagonal {
    fn cells(self) -> [usize; 9] {
        std::array::from_fn(|row| match self {
            Self::Main => row * 10,
            Self::Anti => row * 8 + 8,
        })
    }
}

/// Regions used alongside the rows and columns.
#[derive(Clone, Debug, Default, Eq, Hash, Ord, PartialEq, PartialOrd)]
#[cfg_attr(
    feature = "wasm-api",
    derive(serde::Deserialize, serde::Serialize),
    serde(tag = "type", rename_all = "kebab-case", deny_unknown_fields)
)]
pub enum RegionLayout {
    /// Standard 3 × 3 boxes in row-major order.
    #[default]
    Boxes,
    /// Nine regions that partition the grid. An authored region may have separated pieces.
    Jigsaw {
        /// Regions in caller-supplied order, each with nine cell indices.
        regions: Vec<Vec<usize>>,
    },
    /// A Latin square with only the explicitly marked regions.
    Partial {
        /// Disjoint, orthogonally connected nine-cell regions.
        regions: Vec<Vec<usize>>,
    },
}

/// Which digits a parity rule allows.
#[derive(Clone, Copy, Debug, Eq, Hash, Ord, PartialEq, PartialOrd)]
#[cfg_attr(
    feature = "wasm-api",
    derive(serde::Deserialize, serde::Serialize),
    serde(rename_all = "kebab-case")
)]
pub enum Parity {
    /// The odd digits in the layout.
    Odd,
    /// The even digits in the layout.
    Even,
}

/// Shape used to display a digit restriction clue.
#[derive(Clone, Copy, Debug, Eq, Hash, Ord, PartialEq, PartialOrd)]
#[cfg_attr(
    feature = "wasm-api",
    derive(serde::Deserialize, serde::Serialize),
    serde(rename_all = "kebab-case")
)]
pub enum DigitRestrictionShape {
    Circle,
    Cross,
    Square,
}

#[derive(Clone, Debug)]
pub(super) struct CountingCirclesConstraint {
    pub rule: usize,
    pub cells: Vec<usize>,
}

/// A shade contradiction found in a player position.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum VariantShadeError {
    /// Invalid or inconsistent Aqre shading.
    Aqre(AqrePositionError),
    /// Invalid or inconsistent Kurodoko shading.
    Kurodoko(KurodokoPositionError),
    /// Invalid or inconsistent Colored Groups colors.
    ColoredGroups(ColoredGroupsPositionError),
    /// Shading was supplied for a puzzle without shade rules.
    UnexpectedShade(usize),
}

/// The low, middle, or high digit group in an Entropy area.
#[derive(Clone, Copy, Debug, Eq, Hash, Ord, PartialEq, PartialOrd)]
#[cfg_attr(
    feature = "wasm-api",
    derive(serde::Deserialize, serde::Serialize),
    serde(rename_all = "kebab-case")
)]
pub enum EntropyGroup {
    /// Digits 1–3.
    Low,
    /// Digits 4–6.
    Middle,
    /// Digits 7–9.
    High,
}

/// Marked cell pairs and the optional negative rule for this marker type.
#[derive(Clone, Debug, Default, Eq, Hash, Ord, PartialEq, PartialOrd)]
#[cfg_attr(
    feature = "wasm-api",
    derive(serde::Deserialize, serde::Serialize),
    serde(default, deny_unknown_fields)
)]
pub struct MarkedPairs {
    /// Orthogonally adjacent cell pairs carrying this marker.
    pub pairs: Vec<[usize; 2]>,
    /// Exclude this relationship on adjacent pairs with no marker from the same family.
    pub negative: bool,
}

/// A pill or shaft digit read from a cell or a Numbered Room.
#[derive(Clone, Debug, Eq, Hash, Ord, PartialEq, PartialOrd)]
#[cfg_attr(
    feature = "wasm-api",
    derive(serde::Deserialize, serde::Serialize),
    serde(
        tag = "type",
        rename_all = "kebab-case",
        rename_all_fields = "camelCase",
        deny_unknown_fields
    )
)]
pub enum PillDigitSource {
    /// Read the digit in one grid cell.
    Cell { cell: usize },
    /// Read the digit at the position selected by the first cell, from the edge inward.
    NumberedRoom { cells: Vec<usize> },
}

/// Direction from an outside clue into the grid.
#[derive(Clone, Copy, Debug, Eq, Hash, Ord, PartialEq, PartialOrd)]
#[cfg_attr(
    feature = "wasm-api",
    derive(serde::Deserialize, serde::Serialize),
    serde(rename_all = "kebab-case")
)]
pub enum ClueDirection {
    /// Up one row per cell.
    North,
    /// Up one row and right one column per cell.
    NorthEast,
    /// Right one column per cell.
    East,
    /// Down one row and right one column per cell.
    SouthEast,
    /// Down one row per cell.
    South,
    /// Down one row and left one column per cell.
    SouthWest,
    /// Left one column per cell.
    West,
    /// Up one row and left one column per cell.
    NorthWest,
}

impl ClueDirection {
    const ALL: [Self; 8] = [
        Self::North,
        Self::NorthEast,
        Self::East,
        Self::SouthEast,
        Self::South,
        Self::SouthWest,
        Self::West,
        Self::NorthWest,
    ];

    fn delta(self) -> (i8, i8) {
        match self {
            Self::North => (-1, 0),
            Self::NorthEast => (-1, 1),
            Self::East => (0, 1),
            Self::SouthEast => (1, 1),
            Self::South => (1, 0),
            Self::SouthWest => (1, -1),
            Self::West => (0, -1),
            Self::NorthWest => (-1, -1),
        }
    }
}

/// One circle in a puzzle-wide letter-to-digit key.
#[derive(Clone, Debug, Eq, Hash, Ord, PartialEq, PartialOrd)]
#[cfg_attr(
    feature = "wasm-api",
    derive(serde::Deserialize, serde::Serialize),
    serde(rename_all = "camelCase", deny_unknown_fields)
)]
pub struct LetteredQuadruple {
    /// Top-left cell touching the circle.
    pub top_left: usize,
    /// Each printed letter must occur in a separate cell.
    pub letters: String,
}

/// A printed digit that must occur in at least one orthogonal neighbor.
#[derive(Clone, Copy, Debug, Eq, Hash, Ord, PartialEq, PartialOrd)]
#[cfg_attr(
    feature = "wasm-api",
    derive(serde::Deserialize, serde::Serialize),
    serde(rename_all = "camelCase", deny_unknown_fields)
)]
pub struct NeighborMatchClue {
    /// Cell containing the authored clue label.
    pub cell: usize,
    /// Digit required in an orthogonal neighbor.
    pub digit: u8,
}

/// A relative neighbor option for conditional digit rules.
#[derive(Clone, Copy, Debug, Eq, Hash, Ord, PartialEq, PartialOrd)]
#[cfg_attr(
    feature = "wasm-api",
    derive(serde::Deserialize, serde::Serialize),
    serde(rename_all = "camelCase", deny_unknown_fields)
)]
pub struct ConditionalNeighborAlternative {
    /// Row displacement from the trigger cell.
    pub row_offset: i8,
    /// Column displacement from the trigger cell.
    pub column_offset: i8,
    /// Required digit in the relative cell.
    pub digit: u8,
}

/// An affine value change applied before a Terrain arithmetic rule is checked.
#[derive(Clone, Copy, Debug, Eq, Hash, Ord, PartialEq, PartialOrd)]
#[cfg_attr(
    feature = "wasm-api",
    derive(serde::Deserialize, serde::Serialize),
    serde(rename_all = "camelCase", deny_unknown_fields)
)]
pub struct TerrainValueTransform {
    /// Multiply the base digit by this factor before adding `offset`.
    pub multiplier: i8,
    /// Add this signed amount after multiplication.
    pub offset: i8,
}

/// A line rule that may be one of several interpretations.
#[derive(Clone, Copy, Debug, Eq, Hash, Ord, PartialEq, PartialOrd)]
#[cfg_attr(
    feature = "wasm-api",
    derive(serde::Deserialize, serde::Serialize),
    serde(rename_all = "kebab-case")
)]
pub enum AmbiguousLineInterpretation {
    /// Every three successive cells use low, medium, and high digits.
    Entropic,
    /// Every three successive cells use different remainders modulo three.
    Modular,
    /// Neighboring cells alternate odd and even digits.
    ParityLine,
    /// The path contains a set of consecutive digits in any order.
    Renban,
    /// Neighboring cells differ by at least five.
    Whispers,
    /// Consecutive visits to boxes have equal sums.
    RegionSum,
}

/// One ordered ambiguous path and its permitted line interpretations.
#[derive(Clone, Debug, Eq, Hash, Ord, PartialEq, PartialOrd)]
#[cfg_attr(
    feature = "wasm-api",
    derive(serde::Deserialize, serde::Serialize),
    serde(rename_all = "camelCase", deny_unknown_fields)
)]
pub struct AmbiguousLine {
    /// Cell indices in authored path order.
    pub cells: Vec<usize>,
    /// The possible rule types for this path.
    pub interpretations: Vec<AmbiguousLineInterpretation>,
    /// The exact number of interpretations that apply to this path.
    pub exactly: u8,
    /// Whether the drawn path closes from its last cell to its first.
    #[cfg_attr(
        feature = "wasm-api",
        serde(default, skip_serializing_if = "Option::is_none")
    )]
    pub closed: Option<bool>,
}

/// One outside Sandwich clue that shares its total with a marked region.
#[derive(Clone, Debug, Eq, Hash, Ord, PartialEq, PartialOrd)]
#[cfg_attr(
    feature = "wasm-api",
    derive(serde::Deserialize, serde::Serialize),
    serde(rename_all = "camelCase", deny_unknown_fields)
)]
pub struct SandwichRegionClue {
    /// The complete row or column, ordered from the clue into the grid.
    pub cells: Vec<usize>,
    /// Direction from the clue.
    pub direction: ClueDirection,
}

// One list supplies the wire identifiers and the protocol's supported-rule check.
macro_rules! rules {
    ($(
        $(#[$doc:meta])*
        $variant:ident => $id:literal { $($(#[$field_doc:meta])* $field:ident: $ty:ty),* $(,)? }
    )+) => {
        /// A typed constraint layered on top of rows, columns, and the selected regions.
        #[derive(Clone, Debug, Eq, Hash, Ord, PartialEq, PartialOrd)]
        #[cfg_attr(feature = "wasm-api", derive(serde::Deserialize, serde::Serialize), serde(tag = "type", rename_all_fields = "camelCase", deny_unknown_fields))]
        pub enum PuzzleRule {
            $($(#[$doc])*
            #[cfg_attr(feature = "wasm-api", serde(rename = $id))]
            $variant {$($(#[$field_doc])* $field: $ty),*}),+
        }

        impl PuzzleRule {
            /// Stable wire identifier for the rule family.
            pub const fn id(&self) -> &'static str {
                match self { $(Self::$variant { .. } => $id),+ }
            }

            #[cfg(all(feature = "wasm-api", any(target_arch = "wasm32", test, feature = "cli")))]
            pub(crate) fn supports_id(id: &str) -> bool {
                matches!(id, $($id)|+)
            }
        }
    };
}

rules! {
    /// Require an additional long diagonal to contain each digit once.
    Diagonal => "diagonal" {
        /// Which diagonal to constrain.
        diagonal: Diagonal,
    }
    /// Require an arbitrary set of nine cells to contain each digit once.
    ExtraHouse => "extra-house" {
        /// Cell indices in the house.
        cells: Vec<usize>,
    }
    /// Require a shaded group smaller than a house to contain different digits.
    DistinctCells => "distinct-cells" {
        /// The cells in the group.
        cells: Vec<usize>,
        /// Optional authored shade.
        #[cfg_attr(feature = "wasm-api", serde(default, skip_serializing_if = "Option::is_none"))]
        color: Option<String>,
    }
    /// Require transformed values in a clue family to be distinct.
    ValueDistinct => "value-distinct" {
        /// The clue family whose transformed values must be distinct.
        clue_type: String,
        /// The cells that use one value for each transformed value.
        cells: Vec<usize>,
    }
    /// Add Aqre shading rules to a Sudoku or Latin square.
    Aqre => "aqre" {
        /// Aqre Snake rules or the digit-consecutive Aqre+ rules.
        kind: AqreKind,
        /// Cell regions with optional shaded-cell count clues.
        regions: Vec<AqreRegion>,
        /// Cells whose starting shade is fixed by the author.
        given_shades: Vec<AqreGivenShade>,
    }
    /// Add Kurodoko visibility clues and two-color shading to Sudoku.
    Kurodoko => "kurodoko" {
        /// Given cells whose digits count visible light cells.
        clue_cells: Vec<usize>,
    }
    /// Require equal digits to share a color and circled groups to match their size.
    ColoredGroups => "colored-groups" {
        /// Cells whose same-colored orthogonal group size must match their digit.
        clue_cells: Vec<usize>,
    }
    /// Require all rows and columns of a rotated grid to use the same digit set.
    InsideGrid => "inside-grid" {
        /// Ordered rows of the grid, with each cell identified by its outer index.
        rows: Vec<Vec<usize>>,
    }
    /// Constrain disjoint cages to given sums and distinct digits.
    KillerCages => "killer-cages" {
        /// The cages, which may have gaps between them in a mixed puzzle.
        cages: Vec<KillerCage>,
        /// Require all cells to belong to a cage.
        #[cfg_attr(feature = "wasm-api", serde(default))]
        cover_grid: bool,
        /// Allow digits to repeat within each cage.
        #[cfg_attr(feature = "wasm-api", serde(default, skip_serializing_if = "std::ops::Not::not"))]
        allow_repeats: bool,
    }
    /// Require one Doubler in every row, column, and region, with digits 1–9 used once.
    Doublers => "doublers" {}
    /// Require one Halver in every row, column, and region, with digits 1–9 used once.
    Halvers => "halvers" {}
    /// Require one Nudge in every row, column, and region, with digits 1–9 used once.
    Nudges => "nudges" {}
    /// Require mirrored cells on each path to have equal weighted sums.
    Zipper => "zipper" {
        /// Ordered cells along the line.
        cells: Vec<usize>,
    }
    /// Require two ordered paths to contain the same digit multiset.
    Copycat => "copycat" {
        /// The two paths, in drawing order.
        lines: [Vec<usize>; 2],
    }
    /// Derive distinct-digit Killer cages from a uniquely solved shading Nonogram.
    KillerNonogram => "killer-nonogram" {
        /// Shaded run lengths for each row.
        rows: Vec<Vec<u8>>,
        /// Shaded run lengths for each column.
        columns: Vec<Vec<u8>>,
        /// Small printed values used to sum each derived cage.
        cell_values: String,
        /// Row-major cells shaded by the unique clue solution.
        shaded_cells: Vec<usize>,
    }
    /// Require each cage to use distinct digits with either of its two totals.
    AlternativeCages => "alternative-cages" {
        /// Cages with two possible totals.
        cages: Vec<AlternativeCage>,
    }
    /// A marked cell in row X identifies the row of digit X in its column.
    RowIndexer => "row-indexer" {
        /// Marked cells.
        cells: Vec<usize>,
    }
    /// Require the printed digit occurrences in the four cells touching a circle.
    Quadruple => "quadruple" {
        /// Top-left cell index of the four-cell area.
        top_left: usize,
        /// One to four required digit occurrences, in any order.
        digits: Vec<u8>,
    }
    /// Require a common bijection between printed letters and Sudoku digits.
    LetteredQuadruples => "lettered-quadruples" {
        /// All circles using this key.
        clues: Vec<LetteredQuadruple>,
    }
    /// Require each authored digit to occur in at least one orthogonal neighbor of its clue cell.
    NeighborMatch => "neighbor-match" {
        /// Clue cells and their required neighboring digits.
        clues: Vec<NeighborMatchClue>,
    }
    /// If a cell contains the trigger digit, at least one relative neighbor must contain its listed digit.
    ConditionalNeighbor => "conditional-neighbor" {
        /// Digit that activates the condition in each cell.
        trigger_digit: u8,
        /// Relative positions and the digit required at each position.
        alternatives: Vec<ConditionalNeighborAlternative>,
    }
    /// Require each row, column, and diagonal of a 3 × 3 square to sum to 15.
    MagicSquare => "magic-square" {
        /// The nine cells making up the square.
        cells: Vec<usize>,
    }
    /// Require fifteen distinct, consecutive cage sums with selected adjacent totals.
    UnknownCageSums => "unknown-cage-sums" {
        /// Cell groups for the unsummed cages; these must partition the grid.
        cages: Vec<Vec<usize>>,
        /// Pairs of cage indices whose sums must differ by one.
        consecutive_pairs: Vec<[usize; 2]>,
    }
    /// Apply the published Distant Neighbors relationships to each 3 × 3 box identity.
    DistantNeighbors => "distant-neighbors" {
        /// The identity cells, in box row-major order.
        marked_cells: Vec<usize>,
    }
    /// Require each listed knight-move pair to satisfy one of four digit relations.
    KnightPairRelations => "knight-pair-relations" {
        /// Unordered pairs of cell indices a knight's move apart.
        pairs: Vec<[usize; 2]>,
    }
    /// Constrain a Quadruple's largest digit to the sum of the other three.
    QuadrupleSum => "quadruple-sum" {
        /// Top-left cell index of the four-cell area.
        top_left: usize,
        /// One to four required digit occurrences, in any order.
        digits: Vec<u8>,
    }
    /// Restrict cells to odd or even digits.
    Parity => "parity" {
        /// Affected cell indices.
        cells: Vec<usize>,
        /// Allowed parity.
        parity: Parity,
    }
    /// Restrict marked cells to an authored set of digits.
    DigitRestriction => "digit-restriction" {
        /// Affected cell indices.
        cells: Vec<usize>,
        /// Allowed digits.
        digits: Vec<u8>,
        /// Shape used to draw this clue.
        shape: DigitRestrictionShape,
    }
    /// In the marked cells, a digit appears either zero times or as many times as its digit.
    CountingCircles => "counting-circles" {
        /// Cells marked by Counting Circles.
        cells: Vec<usize>,
    }
    /// Require corresponding cells in cloned shapes to contain matching digits.
    Clone => "clone" {
        /// Each set contains the corresponding cell indices for one shared digit.
        groups: Vec<Vec<usize>>,
    }
    /// A chess knight's move cannot connect equal digits.
    AntiKnight => "anti-knight" {}
    /// A chess king's move cannot connect equal digits.
    AntiKing => "anti-king" {}
    /// Orthogonally adjacent digits cannot differ by one, except on listed edges.
    NonConsecutive => "non-consecutive" {
        /// Exempt unordered edge-sharing pairs. An exception does not require consecutive digits.
        /// Use an additional Kropki rule to require a white dot's difference of one.
        #[cfg_attr(feature = "wasm-api", serde(default, skip_serializing_if = "Vec::is_empty"))]
        except: Vec<[usize; 2]>,
    }
    /// Require the digit in one cell to be less than the digit in another.
    Inequality => "inequality" {
        /// Cell with the smaller digit.
        less: usize,
        /// Cell with the larger digit.
        greater: usize,
    }
    /// Compare each marked cell with its edge neighbors using strict less-than.
    Minimum => "minimum" {
        /// Cells marked by this Minimum layer.
        cells: Vec<usize>,
        /// Omit comparisons between two cells on this layer.
        #[cfg_attr(feature = "wasm-api", serde(default, skip_serializing_if = "std::ops::Not::not"))]
        ignore_marked_neighbors: bool,
    }
    /// Compare each marked cell with its edge neighbors using strict greater-than.
    Maximum => "maximum" {
        /// Cells marked by this Maximum layer.
        cells: Vec<usize>,
        /// Omit comparisons between two cells on this layer.
        #[cfg_attr(feature = "wasm-api", serde(default, skip_serializing_if = "std::ops::Not::not"))]
        ignore_marked_neighbors: bool,
    }
    /// Constrain adjacent digits using Kropki dots.
    Kropki => "kropki" {
        /// White dots for consecutive digits.
        #[cfg_attr(feature = "wasm-api", serde(default))]
        consecutive: MarkedPairs,
        /// Black dots for a ratio of two.
        #[cfg_attr(feature = "wasm-api", serde(default))]
        ratio_two: MarkedPairs,
    }
    /// Forbid both Kropki relationships on adjacent pairs known to have no dot.
    KropkiCompleteness => "kropki-completeness" {
        /// Pairs without a Kropki dot in a house where all dots are given.
        pairs: Vec<[usize; 2]>,
    }
    /// Match each marked cell to the hidden Kropki-dot count in its region.
    KropkiCounter => "kropki-counter" {
        /// Cells whose digits count hidden white dots in their region.
        square_cells: Vec<usize>,
        /// Cells whose digits count all black dots in their region.
        circle_cells: Vec<usize>,
        /// Printed white dots, which do not count as hidden dots.
        shown_white_pairs: Vec<[usize; 2]>,
    }
    /// Forbid consecutive digits on each red Kropki edge.
    AntiKropki => "anti-kropki" {
        /// Orthogonally adjacent pairs that cannot differ by one.
        pairs: Vec<[usize; 2]>,
    }
    /// Constrain adjacent digits using numbered difference or ratio dots.
    LabeledDots => "labeled-dots" {
        /// Relationship indicated by this color of dot.
        relation: SizedDotRelation,
        /// Positive dots and their printed values.
        marks: Vec<SizedLabeledDot>,
        /// Forbid the default relation on edges without a dot of this color.
        #[cfg_attr(feature = "wasm-api", serde(default, skip_serializing_if = "std::ops::Not::not"))]
        negative: bool,
    }
    /// Constrain adjacent digits using V and X markers.
    Xv => "xv" {
        /// V markers for a sum of five.
        #[cfg_attr(feature = "wasm-api", serde(default))]
        five: MarkedPairs,
        /// X markers for a sum of ten.
        #[cfg_attr(feature = "wasm-api", serde(default))]
        ten: MarkedPairs,
    }
    /// Require the digits in two edge-sharing cells to add to the given total.
    /// Totals of five and ten also count as positive V and X marks.
    AdjacentTotal => "adjacent-total" {
        /// Two distinct orthogonally adjacent cell indices, in source order.
        cells: [usize; 2],
        /// Total from three through seventeen.
        sum: u8,
    }
    /// Require digits to increase strictly from the bulb to the tip.
    Thermometer => "thermometer" {
        /// Cell indices in order, starting at the bulb.
        cells: Vec<usize>,
    }
    /// Require digits to stay the same or increase from the bulb to the tip.
    SlowThermometer => "slow-thermometer" {
        /// Cell indices in order, starting at the bulb.
        cells: Vec<usize>,
    }
    /// Require digits to increase by a fixed minimum from the bulb to the tip.
    FastThermometer => "fast-thermometer" {
        /// Cell indices in order, starting at the bulb.
        cells: Vec<usize>,
        /// Minimum increase between each pair of successive cells.
        min_step: u8,
    }
    /// Require digits on a bulb-less thermometer to increase in either direction.
    BulblessThermometer => "bulbless-thermometer" {
        /// Cell indices along the line; either endpoint may be the bulb.
        cells: Vec<usize>,
    }
    /// Require an ordered line to read the same in both directions.
    Palindrome => "palindrome" {
        /// Distinct cell indices in logical order, paired from opposite ends.
        cells: Vec<usize>,
        /// Optional drawing paths when the visible clue has several segments.
        /// Their union must equal `cells`; they do not change the mirrored pairs.
        /// Drawing paths may revisit cells.
        #[cfg_attr(feature = "wasm-api", serde(default, skip_serializing_if = "Option::is_none"))]
        segments: Option<Vec<Vec<usize>>>,
    }
    /// Require neighboring digits along the line to differ by a given amount.
    Whispers => "whispers" {
        /// Ordered walk, including repeated cells at closures or revisits.
        /// At most 82 references, with distinct consecutive cells.
        cells: Vec<usize>,
        /// Minimum difference between consecutive cells on the line.
        min_difference: u8,
    }
    /// Require every digit along the line to share one parity, either odd or even.
    SameParityLine => "same-parity-line" {
        /// Ordered walk; every adjacent pair has the same parity.
        cells: Vec<usize>,
    }
    /// Require neighboring digits along the line to alternate odd and even.
    ParityLine => "parity-line" {
        /// Ordered walk; every adjacent pair has opposite parity.
        cells: Vec<usize>,
    }
    /// Require the path's digits to add to the digit in a circle.
    Arrow => "arrow" {
        /// Index of the circle cell.
        circle: usize,
        /// Distinct cell indices in path order, excluding the circle.
        cells: Vec<usize>,
    }
    /// Require the interior path sum to equal the sum of the two end circles.
    DoubleArrow => "double-arrow" {
        /// The two endpoint circle cells.
        ends: [usize; 2],
        /// Distinct interior cells, in path order.
        cells: Vec<usize>,
    }
    /// Require the path average to equal the digit in its circle.
    AverageArrow => "average-arrow" {
        /// Index of the circle cell.
        circle: usize,
        /// Distinct cell indices in path order, excluding the circle.
        cells: Vec<usize>,
    }
    /// Require the product of the path digits to equal the digit in its circle.
    ProductArrow => "product-arrow" {
        /// Index of the circle cell.
        circle: usize,
        /// Distinct cell indices in path order, excluding the circle.
        cells: Vec<usize>,
    }
    /// Require the path sum to equal the ordered number in a two- or three-cell pill.
    PillArrow => "pill-arrow" {
        /// The hundreds/tens/ones cells in place-value order (or tens/ones for a two-cell pill).
        pill: Vec<usize>,
        /// Distinct path cells in drawing order, excluding the pill cells.
        cells: Vec<usize>,
        /// The arrow leaves the tens cell instead of the ones cell when true.
        #[cfg_attr(feature = "wasm-api", serde(default, skip_serializing_if = "std::ops::Not::not"))]
        from_tens: bool,
        /// The arrow leaves the hundreds cell instead of the ones cell when true.
        #[cfg_attr(feature = "wasm-api", serde(default, skip_serializing_if = "std::ops::Not::not"))]
        from_hundreds: bool,
    }
    /// Require a fixed outside digit to match the digit selected by the first cell of its row or column.
    NumberedRoom => "numbered-room" {
        /// The complete row or column, ordered from the clue edge inward.
        cells: Vec<usize>,
        /// The fixed digit shown outside the grid.
        digit: u8,
    }
    /// Require shaft digits to sum to two or three pill digits read from cells or Numbered Rooms.
    NumberedRoomPillArrow => "numbered-room-pill-arrow" {
        /// Pill digits, ordered hundreds/tens/ones or tens/ones.
        pill: Vec<PillDigitSource>,
        /// Shaft digits in path order, excluding the pill.
        shaft: Vec<PillDigitSource>,
    }
    /// Require a set of consecutive digits in any order without repetition.
    Renban => "renban" {
        /// Distinct cells in logical order, up to the grid's digit count.
        cells: Vec<usize>,
        /// Optional visible paths whose union equals `cells`.
        /// Drawing paths may revisit cells without repeating their digits.
        #[cfg_attr(feature = "wasm-api", serde(default, skip_serializing_if = "Option::is_none"))]
        segments: Option<Vec<Vec<usize>>>,
        /// Cells that are drawn on the line but ignored by this Renban.
        #[cfg_attr(feature = "wasm-api", serde(default, skip_serializing_if = "Option::is_none"))]
        ignored_cells: Option<Vec<usize>>,
    }
    /// Require digits to rise or fall by one at every step along the whole path.
    ConsecutiveRun => "consecutive-run" {
        /// Distinct cells in path order.
        cells: Vec<usize>,
        /// Optional authored line color.
        #[cfg_attr(feature = "wasm-api", serde(default, skip_serializing_if = "Option::is_none"))]
        color: Option<String>,
        /// A bulb fixes the increasing direction to the path order.
        #[cfg_attr(feature = "wasm-api", serde(default, skip_serializing_if = "std::ops::Not::not"))]
        from_bulb: bool,
    }
    /// Require each three successive positions to use low, medium and high digits.
    Entropic => "entropic" {
        /// Ordered walk, retaining closures and revisits. Two positions use different groups.
        /// One position is unrestricted. Every reference must be in the grid.
        cells: Vec<usize>,
    }
    /// Require each three successive positions to use different remainders modulo three.
    Modular => "modular" {
        /// Ordered walk, retaining closures and revisits. Two positions use different groups.
        /// One position is unrestricted. Every reference must be in the grid.
        cells: Vec<usize>,
    }
    /// Require exactly the declared number of line interpretations on each path.
    AmbiguousLines => "ambiguous-lines" {
        /// Ordered paths. Each path retains its own alternatives, including crossings.
        lines: Vec<AmbiguousLine>,
    }
    /// Require one digit from each of three groups in every 2 × 2 area.
    GlobalEntropy => "global-entropy" {
        /// Optional authored digit groups. Omitted groups use the standard 1–3, 4–6, 7–9 split.
        #[cfg_attr(feature = "wasm-api", serde(default, skip_serializing_if = "Vec::is_empty"))]
        groups: Vec<Vec<u8>>,
    }
    /// Require the indicated group to appear twice in a 2 × 2 area, with each other group once.
    EntropyWindowGroup => "entropy-window-group" {
        /// The four cells of one 2 × 2 area in row-major order.
        cells: [usize; 4],
        /// Which entropy group appears twice.
        group: EntropyGroup,
    }
    /// Require an explicit set of digits to occur in ascending order along a directed house.
    DigitOrder => "digit-order" {
        /// The nine cells of a row or column, ordered from the clue side.
        cells: Vec<usize>,
        /// Distinct digits whose positions must increase in the directed cell order.
        digits: Vec<u8>,
    }
    /// Require an apparent connection across a broken Entropic path to fail in at least one crossing triple.
    ForbiddenEntropicConnection => "forbidden-entropic-connection" {
        /// The two cells on either side of the gap and their neighboring line cells, in path order.
        cells: [usize; 4],
    }
    /// Require each interior digit to fall strictly between the endpoint digits.
    Between => "between" {
        /// Cell indices in line order, including both endpoints.
        cells: Vec<usize>,
    }
    /// Endpoints differ by at least four and interior digits lie outside their range.
    Lockout => "lockout" {
        /// Cell indices in line order, including both endpoints.
        cells: Vec<usize>,
    }
    /// Require equal sums in the parts of a line divided by region borders.
    RegionSum => "region-sum" {
        /// Cell indices in line order. The puzzle's boxes or Jigsaw regions divide the line.
        cells: Vec<usize>,
        /// Combine separate visits to the same region into one sum.
        #[cfg_attr(feature = "wasm-api", serde(default))]
        group_by_region: bool,
        /// Optional visible paths whose union equals the logical cells.
        /// Drawing paths may close or revisit cells without changing the sums.
        #[cfg_attr(feature = "wasm-api", serde(default, skip_serializing_if = "Option::is_none"))]
        segments: Option<Vec<Vec<usize>>>,
    }
    /// Require a sum between the 1 and the 9 in a row or column.
    Sandwich => "sandwich" {
        /// The row or column, ordered from the clue into the grid.
        cells: Vec<usize>,
        /// Direction from the clue.
        direction: ClueDirection,
        /// Sum of digits strictly between 1 and 9.
        sum: u16,
    }
    /// Require seven marked digits and two unknown Sandwich totals to use 1–9 once each.
    SandwichRegion => "sandwich-region" {
        /// The seven marked cells.
        cells: Vec<usize>,
        /// The two outside Sandwich clues whose totals complete the marked set.
        clues: Vec<SandwichRegionClue>,
    }
    /// Require the first three cells from an outside clue to add to its total.
    BorderSum => "border-sum" {
        /// The row or column, ordered from the clue into the grid.
        cells: Vec<usize>,
        /// Direction from the clue.
        direction: ClueDirection,
        /// Sum of the first three digits.
        sum: u16,
    }
    /// Require the maximum transformed value sum between any transformed 1/9 pair.
    TerrainSandwich => "terrain-sandwich" {
        /// The complete row or column, ordered from the clue into the grid.
        cells: Vec<usize>,
        /// Direction from the clue.
        direction: ClueDirection,
        /// Maximum transformed sum between any transformed 1 and transformed 9.
        maximum: i16,
        /// Per-cell transforms in the same order as `cells`.
        transforms: Vec<TerrainValueTransform>,
    }
    /// Require the sum of an entire diagonal. Other rules determine whether digits can repeat.
    LittleKiller => "little-killer" {
        /// The diagonal, ordered from the clue into the grid.
        cells: Vec<usize>,
        /// Diagonal direction from the clue.
        direction: ClueDirection,
        /// Sum of all digits on the diagonal.
        sum: u16,
    }
    /// Require a sum of the first X digits of a row or column, where X is the first digit.
    XSum => "x-sum" {
        /// The row or column, ordered from the clue into the grid.
        cells: Vec<usize>,
        /// Direction from the clue.
        direction: ClueDirection,
        /// Sum of the prefix, including its first digit.
        sum: u16,
    }
    /// Count the successive new maximum digits along a row or column.
    Skyscrapers => "skyscrapers" {
        /// The row or column, ordered from the clue into the grid.
        cells: Vec<usize>,
        /// Direction from the clue.
        direction: ClueDirection,
        /// Number of digits visible from the clue.
        count: u8,
    }
    /// Each marked digit equals the number of taller records visible from one side of its row or column.
    Elevator => "elevator" {
        /// Cells whose digits give their line's visibility count; these digits must not repeat.
        cells: Vec<usize>,
        /// Side from which visibility is counted.
        direction: ClueDirection,
    }
}

/// A set of cells whose distinct digits must add to a target.
#[derive(Clone, Debug, Eq, Hash, Ord, PartialEq, PartialOrd)]
#[cfg_attr(
    feature = "wasm-api",
    derive(serde::Deserialize, serde::Serialize),
    serde(deny_unknown_fields)
)]
pub struct KillerCage {
    /// Cell indices in the cage.
    pub cells: Vec<usize>,
    /// Required sum of the digits in the cage.
    pub sum: u16,
    /// Cage cells that are drawn but ignored by this cage rule.
    #[cfg_attr(
        feature = "wasm-api",
        serde(
            rename = "ignoredCells",
            default,
            skip_serializing_if = "Option::is_none"
        )
    )]
    pub ignored_cells: Option<Vec<usize>>,
}

/// A distinct-digit cage with two possible totals.
#[derive(Clone, Debug, Eq, Hash, Ord, PartialEq, PartialOrd)]
#[cfg_attr(
    feature = "wasm-api",
    derive(serde::Deserialize, serde::Serialize),
    serde(deny_unknown_fields)
)]
pub struct AlternativeCage {
    /// Cell indices in the cage.
    pub cells: Vec<usize>,
    /// Either sum allowed for the cage.
    pub sums: [u16; 2],
}

/// Versioned givens and rules for a 9 × 9 Sudoku puzzle.
#[derive(Clone, Debug, Eq, Hash, Ord, PartialEq, PartialOrd)]
#[cfg_attr(
    feature = "wasm-api",
    derive(serde::Deserialize, serde::Serialize),
    serde(deny_unknown_fields)
)]
pub struct VariantPuzzle {
    /// Structured format version.
    pub version: u32,
    /// Replay the extended variant deductions used to construct this puzzle.
    /// Older puzzles retain their established walkthrough and scoring profile.
    #[cfg_attr(
        feature = "wasm-api",
        serde(
            rename = "extendedLogic",
            default,
            skip_serializing_if = "std::ops::Not::not"
        )
    )]
    pub extended_logic: bool,
    /// Pin a newer logical profile for hints and grading. Absent on older puzzles.
    #[cfg_attr(
        feature = "wasm-api",
        serde(
            rename = "logicVersion",
            default,
            skip_serializing_if = "Option::is_none"
        )
    )]
    pub logic_version: Option<u32>,
    /// Fixed digits in row-major order.
    #[cfg_attr(feature = "wasm-api", serde(with = "wire::grid"))]
    pub givens: Board,
    /// Boxes or replacement regions.
    #[cfg_attr(feature = "wasm-api", serde(default))]
    pub regions: RegionLayout,
    /// Additional rules enforced together.
    #[cfg_attr(feature = "wasm-api", serde(default))]
    pub rules: Vec<PuzzleRule>,
}

impl VariantPuzzle {
    /// The structured equivalent of an 81-character classic puzzle.
    pub fn classic(givens: Board) -> Self {
        Self {
            version: VARIANT_FORMAT_VERSION,
            extended_logic: false,
            logic_version: None,
            givens,
            regions: RegionLayout::Boxes,
            rules: Vec::new(),
        }
    }

    /// Classic boxes with both long diagonals as additional houses.
    pub fn x_sudoku(givens: Board) -> Self {
        Self {
            rules: [Diagonal::Main, Diagonal::Anti]
                .map(|diagonal| PuzzleRule::Diagonal { diagonal })
                .to_vec(),
            ..Self::classic(givens)
        }
    }

    /// Replace the classic boxes with irregular regions.
    pub fn jigsaw(givens: Board, regions: Vec<Vec<usize>>) -> Self {
        Self {
            regions: RegionLayout::Jigsaw { regions },
            ..Self::classic(givens)
        }
    }

    /// Classic boxes and Killer cages that cover the grid.
    pub fn killer(givens: Board, cages: Vec<KillerCage>) -> Self {
        Self {
            rules: vec![PuzzleRule::KillerCages {
                cages,
                cover_grid: true,
                allow_repeats: false,
            }],
            ..Self::classic(givens)
        }
    }

    /// Classic boxes and the four inner Windoku houses.
    pub fn windoku(givens: Board) -> Self {
        let mut puzzle = Self::classic(givens);
        for top in [1, 5] {
            for left in [1, 5] {
                let cells = (0..9).map(|i| (top + i / 3) * 9 + left + i % 3).collect();
                puzzle.rules.push(PuzzleRule::ExtraHouse { cells });
            }
        }
        puzzle
    }

    /// Classic boxes and nine houses with one corresponding cell from each box.
    pub fn disjoint_groups(givens: Board) -> Self {
        let rules = (0..9)
            .map(|offset| PuzzleRule::ExtraHouse {
                cells: (0..9)
                    .map(|group| group / 3 * 27 + group % 3 * 3 + offset / 3 * 9 + offset % 3)
                    .collect(),
            })
            .collect();
        Self {
            rules,
            ..Self::classic(givens)
        }
    }

    /// Classic boxes with Anti-Knight, Anti-King, and orthogonal Non-Consecutive rules.
    pub fn miracle(givens: Board) -> Self {
        Self {
            rules: vec![
                PuzzleRule::AntiKnight {},
                PuzzleRule::AntiKing {},
                PuzzleRule::NonConsecutive { except: vec![] },
            ],
            ..Self::classic(givens)
        }
    }
}

/// A versioned puzzle with placed digits and established candidate removals.
#[derive(Clone, Debug, Eq, PartialEq)]
#[cfg_attr(
    feature = "wasm-api",
    derive(serde::Deserialize, serde::Serialize),
    serde(deny_unknown_fields)
)]
pub struct VariantPosition {
    /// The puzzle and rules for this position.
    pub puzzle: VariantPuzzle,
    /// Digits placed since the start.
    #[cfg_attr(
        feature = "wasm-api",
        serde(default = "wire::empty_grid", with = "wire::grid")
    )]
    pub entries: Board,
    /// Candidate removals, with bit 0 for digit 1 through bit 8 for digit 9.
    #[cfg_attr(
        feature = "wasm-api",
        serde(default = "wire::empty_masks", with = "wire::masks")
    )]
    pub eliminations: [u16; CELLS],
    /// Shade or color marks: 0 unknown, 1 first/light, and 2 second/dark.
    #[cfg_attr(
        feature = "wasm-api",
        serde(default = "wire::empty_grid", with = "wire::shades")
    )]
    pub shades: Board,
    /// Player marks for inferred Doubler cells: 0 unknown, 1 not a Doubler, 2 a Doubler.
    #[cfg_attr(
        feature = "wasm-api",
        serde(
            default = "wire::empty_grid",
            with = "wire::shades",
            rename = "doublerMarks",
            skip_serializing_if = "wire::is_empty_grid"
        )
    )]
    pub doubler_marks: Board,
}

impl VariantPosition {
    /// Start from the givens with no placed digits or candidate removals.
    pub fn new(puzzle: VariantPuzzle) -> Self {
        Self {
            puzzle,
            entries: [0; CELLS],
            eliminations: [0; CELLS],
            shades: [0; CELLS],
            doubler_marks: [0; CELLS],
        }
    }

    fn record_actions(&mut self, actions: &[crate::HintAction]) {
        crate::position::record_actions(&mut self.entries, &mut self.eliminations, actions);
    }
}

/// Identity of a house in the compiled rule set.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[cfg_attr(
    feature = "wasm-api",
    derive(serde::Serialize),
    serde(rename_all = "kebab-case")
)]
pub enum VariantHouseKind {
    /// Row index.
    Row(usize),
    /// Column index.
    Column(usize),
    /// Standard box or irregular region index.
    Region(usize),
    /// A declared diagonal.
    Diagonal(Diagonal),
    /// The index of the rule that defines this house.
    Extra(usize),
}

/// A compiled house with nine cells that must contain distinct digits.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct VariantHouse {
    /// Identity of the house within the rule set.
    pub kind: VariantHouseKind,
    /// Cell indices in the house.
    pub cells: [usize; 9],
}

/// Invalid configuration of the versioned puzzle definition.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum VariantDefinitionError {
    /// This compiler does not support the format version.
    UnsupportedVersion(u32),
    /// A given digit exceeds 9 at the supplied cell index.
    InvalidGiven(usize),
    /// The Jigsaw layout is missing regions or has extra regions.
    InvalidRegionCount,
    /// A house has the wrong size, repeats a cell, or references a cell outside the grid.
    InvalidHouse(VariantHouseKind),
    /// One of the marked regions in a partial layout contains disconnected cells.
    DisconnectedRegion(usize),
    /// Two irregular regions share a cell.
    OverlappingRegion(usize),
    /// A cage contains invalid or repeated cells, or has an invalid size.
    InvalidCage(usize),
    /// A cage overlaps another cage.
    OverlappingCage(usize),
    /// No distinct digits can satisfy the cage sum for its size.
    InvalidCageSum(usize),
    /// A rule requires a cage in every cell, but its cages leave gaps.
    IncompleteCages,
    /// A rule has invalid, repeated, or insufficient cell references or an invalid parameter.
    InvalidRule(usize),
}

/// Validated topology and rule data reusable across positions of one puzzle.
#[derive(Clone, Debug)]
pub struct CompiledVariant {
    extended_logic: bool,
    region_logic: bool,
    givens: Board,
    classic_boxes: bool,
    houses: Vec<VariantHouse>,
    house_masks: Vec<u128>,
    search_houses: Vec<usize>,
    memberships: [Vec<usize>; CELLS],
    peers: [u128; CELLS],
    search_degree: [u16; CELLS],
    cages: Vec<CompiledCage>,
    doubler_houses: Vec<usize>,
    halvers: bool,
    nudges: bool,
    value_distincts: Vec<Vec<usize>>,
    nudge_pairs: Vec<pairs::NudgePairConstraint>,
    zippers: Vec<Vec<usize>>,
    cage_house_sums: OnceLock<Vec<CageHouseSum>>,
    rule_proofs: OnceLock<logical::RuleProofIndex>,
    allowed_digits: [u16; CELLS],
    pairs: Vec<PairConstraint>,
    kropki_counters: Vec<CompiledKropkiCounter>,
    lines: Vec<LineConstraint>,
    sandwich_regions: Vec<CompiledSandwichRegion>,
    modular_sums: Vec<ModularSum>,
    group_sum_houses: Vec<GroupSumHouse>,
    group_sum_phases: Vec<GroupSumPhase>,
    disjoint_group_sums: Vec<DisjointGroupSum>,
    group_sum_chains: Vec<GroupSumChain>,
    quadruples: Vec<Quadruple>,
    lettered_quadruples: Option<LetteredQuadruples>,
    neighbor_matches: Vec<CompiledNeighborMatch>,
    conditional_neighbors: Vec<CompiledConditionalNeighbor>,
    magic_squares: Vec<CompiledMagicSquare>,
    unknown_cage_sums: Vec<CompiledUnknownCageSums>,
    row_indexers: Vec<CompiledRowIndexer>,
    global_entropy: Option<usize>,
    global_entropy_groups: [u16; 3],
    entropy_window_groups: Vec<(usize, [usize; 4], EntropyGroup)>,
    aqre_rules: Vec<AqreConstraint>,
    kurodoko: Option<KurodokoConstraint>,
    colored_groups: Option<ColoredGroupsConstraint>,
    pair_clues: Vec<PairClue>,
    positive_sums: Vec<PositiveSum>,
    pair_clue_memberships: [Vec<usize>; CELLS],
    parity_clues: Vec<ParityClue>,
    digit_restriction_clues: Vec<DigitRestrictionClue>,
    counting_circles: Vec<CountingCirclesConstraint>,
    extra_rule_cells: u128,
    kropki_marks: std::ops::Range<usize>,
}

#[derive(Clone, Debug)]
pub(super) struct CompiledKropkiCounter {
    pub(super) cells: [usize; 9],
    pub(super) patterns: Vec<[u8; 9]>,
}

impl CompiledVariant {
    fn shared_enforced_house(&self, first: usize, others: &[usize]) -> Option<VariantHouseKind> {
        let cells = others.iter().fold(0, |mask, &cell| mask | (1u128 << cell));
        self.memberships[first]
            .iter()
            .find(|&&index| {
                self.house_masks[index] & cells == cells
                    && self.search_houses.binary_search(&index).is_ok()
            })
            .map(|&index| self.houses[index].kind)
    }

    fn are_primary_peers(&self, first: usize, second: usize, enforce_regions: bool) -> bool {
        first != second
            && (first / 9 == second / 9
                || first % 9 == second % 9
                || enforce_regions
                    && self
                        .primary_region(first)
                        .is_some_and(|region| self.primary_region(second) == Some(region)))
    }

    fn primary_region(&self, cell: usize) -> Option<usize> {
        let &house = self.memberships[cell].get(2)?;
        if let VariantHouseKind::Region(region) = self.houses[house].kind {
            Some(region)
        } else {
            None
        }
    }

    /// Original givens of the compiled puzzle.
    pub fn givens(&self) -> &Board {
        &self.givens
    }

    /// Houses in stable order, with rows, columns, and regions followed by extra houses.
    pub fn houses(&self) -> &[VariantHouse] {
        &self.houses
    }

    /// Indices into `houses()` of the houses containing the cell.
    pub fn houses_at(&self, cell: usize) -> Option<&[usize]> {
        self.memberships.get(cell).map(Vec::as_slice)
    }

    /// Common cells of two houses. An invalid house index returns `None`.
    pub fn intersection(&self, first: usize, second: usize) -> Option<impl Iterator<Item = usize>> {
        Some(cells_in(
            *self.house_masks.get(first)? & *self.house_masks.get(second)?,
        ))
    }

    /// Cells that cannot share a digit with this cell, including cage peers.
    pub fn peers(&self, cell: usize) -> Option<impl Iterator<Item = usize>> {
        self.peers.get(cell).copied().map(cells_in)
    }
}

// Drawing geometry must name exactly the logical cells. Repeated visits do not
// add a second occurrence of a digit to a set or a mirrored line.
fn drawing_paths_cover(cells: &[usize], segments: &Option<Vec<Vec<usize>>>) -> bool {
    let Some(segments) = segments else {
        return true;
    };
    !segments.is_empty()
        && segments
            .iter()
            .all(|path| !path.is_empty() && path.iter().all(|&cell| cell < CELLS))
        && Some(
            segments
                .iter()
                .flatten()
                .fold(0u128, |mask, &cell| mask | (1 << cell)),
        ) == cell_mask(cells)
}

pub(crate) fn cell_mask(cells: &[usize]) -> Option<u128> {
    cells.iter().try_fold(0, |mask, &cell| {
        if cell >= CELLS {
            return None;
        }
        let bit = 1 << cell;
        (mask & bit == 0).then_some(mask | bit)
    })
}

fn cells_in(mut mask: u128) -> impl Iterator<Item = usize> {
    std::iter::from_fn(move || {
        if mask == 0 {
            return None;
        }
        let cell = mask.trailing_zeros() as usize;
        mask &= mask - 1;
        Some(cell)
    })
}

fn digit_sum(mask: u16) -> u16 {
    crate::hints::digits(mask).map(u16::from).sum()
}


