import { withHintPreferences } from './hint-preferences.ts'
import { withSolverProfile } from './solver-profile.ts'

export type EngineCapabilities = { classic: true; variants: boolean; generation: boolean; teaching: boolean }

export type Analysis = 'conflict' | 'unsolvable' | 'unique' | 'multiple' | 'search-limit'
// 'unfair' is accepted only for historical saves and legacy input.
export type Difficulty = 'beginner' | 'easy' | 'medium' | 'tricky' | 'hard' | 'very-hard' | 'expert' | 'master' | 'extreme' | 'impossible' | 'unfair'
type SolverOptions = { techniqueOrder?: readonly string[] }
type HintOptions = { disabledTechniques?: readonly string[] }
type CandidatePosition = { values: string; eliminations?: readonly number[] }
type StartingPosition = CandidatePosition & { entries?: string }
type GenerationTarget =
  | ({ type: 'difficulty'; level: Difficulty } & SolverOptions)
  | { type: 'opening'; technique: string }
type RatingTarget =
  | { score?: readonly [number, number]; difficulty?: never }
  | { difficulty: Difficulty; score?: never }
type TechniqueTarget = string | { id: string; mode: 'anywhere' | 'first' | 'exclusive-opening' }
type MatchingOptions = {
  seed: number
  maxAttempts: number
  clues: number | readonly [number, number]
  technique?: TechniqueTarget
  exclude?: readonly string[]
} & RatingTarget & SolverOptions

export type GenerationRequest =
  | { type: 'generate-targeted'; seed: number; maxAttempts: number; target: GenerationTarget; includeRating?: boolean; exclude?: readonly string[] }
  | ({ type: 'generate-constrained'; includeRating?: boolean; templates?: readonly string[] } & MatchingOptions)
  | ({ type: 'generate-from-pool' } & MatchingOptions)
  | VariantGenerationRequest

type GenerationCommand =
  | { type: 'generation-start'; job: number; request: GenerationRequest }
  | { type: 'generation-advance' | 'generation-cancel'; job: number }

export type MarkedPairs = { pairs?: readonly (readonly [number, number])[]; negative?: boolean }
type ClueDirection = 'north' | 'east' | 'south' | 'west'
type DiagonalDirection = 'north-east' | 'south-east' | 'south-west' | 'north-west'
export type PillDigitSource = { type: 'cell'; cell: number }
  | { type: 'numbered-room'; cells: readonly number[] }
export type AmbiguousLineInterpretation = 'entropic' | 'modular' | 'parity-line' | 'renban' | 'whispers' | 'region-sum'

export type VariantRule =
  | { type: 'diagonal'; diagonal: 'main' | 'anti' }
  | { type: 'extra-house'; cells: readonly number[] }
  | { type: 'distinct-cells'; cells: readonly number[]; color?: string }
  | { type: 'consecutive-run'; cells: readonly number[]; color?: string; fromBulb?: boolean }
  | { type: 'inside-grid'; rows: readonly (readonly number[])[] }
  | { type: 'killer-cages'; cages: readonly { cells: readonly number[]; sum: number; showSum?: boolean; ignoredCells?: readonly number[] }[]; coverGrid?: boolean; allowRepeats?: true }
  | { type: 'doublers' }
  | { type: 'halvers' }
  | { type: 'nudges' }
  | { type: 'value-distinct'; clueType: 'whispers' | 'white-dots' | 'black-dots' | 'cages'; cells: readonly number[] }
  | { type: 'zipper'; cells: readonly number[] }
  | { type: 'killer-nonogram'; rows: readonly (readonly number[])[]; columns: readonly (readonly number[])[]; cellValues: string; shadedCells: readonly number[] }
  | { type: 'alternative-cages'; cages: readonly { cells: readonly number[]; sums: readonly [number, number] }[] }
  | { type: 'magic-square'; cells: readonly number[] }
  | { type: 'unknown-cage-sums'; cages: readonly (readonly number[])[]; consecutivePairs: readonly (readonly [number, number])[] }
  | { type: 'row-indexer'; cells: readonly number[] }
  | { type: 'distant-neighbors'; markedCells: readonly number[] }
  | { type: 'knight-pair-relations'; pairs: readonly (readonly [number, number])[] }
  | { type: 'quadruple'; topLeft: number; digits: readonly number[] }
  | { type: 'lettered-quadruples'; clues: readonly import('./lettered-quadruples.ts').LetteredQuadruple[] }
  | { type: 'quadruple-sum'; topLeft: number; digits: readonly number[] }
  | { type: 'parity'; cells: readonly number[]; parity: 'odd' | 'even' }
  | { type: 'digit-restriction'; cells: readonly number[]; digits: readonly number[]; shape: 'circle' | 'cross' | 'square' }
  | { type: 'counting-circles'; cells: readonly number[] }
  | { type: 'clone'; groups: readonly (readonly number[])[] }
  | { type: 'copycat'; lines: readonly [readonly number[], readonly number[]] }
  | { type: 'anti-knight' | 'anti-king' }
  | { type: 'non-consecutive'; except?: readonly (readonly [number, number])[] }
  | { type: 'inequality'; less: number; greater: number }
  | { type: 'minimum' | 'maximum'; cells: readonly number[]; ignoreMarkedNeighbors?: boolean }
  | SizedLabeledDotsRule
  | { type: 'kropki'; consecutive?: MarkedPairs; ratioTwo?: MarkedPairs }
  | { type: 'kropki-completeness'; pairs: readonly (readonly [number, number])[] }
  | { type: 'kropki-counter'; squareCells: readonly number[]; circleCells: readonly number[]; shownWhitePairs: readonly (readonly [number, number])[] }
  | { type: 'anti-kropki'; pairs: readonly (readonly [number, number])[] }
  | { type: 'xv'; five?: MarkedPairs; ten?: MarkedPairs }
  | { type: 'adjacent-total'; cells: readonly [number, number]; sum: number }
  | { type: 'thermometer'; cells: readonly number[] }
  | { type: 'slow-thermometer'; cells: readonly number[] }
  | { type: 'fast-thermometer'; cells: readonly number[]; minStep: 2 | 3 }
  | { type: 'bulbless-thermometer'; cells: readonly number[] }
  | { type: 'between'; cells: readonly number[] }
  | { type: 'lockout'; cells: readonly number[] }
  | { type: 'palindrome'; cells: readonly number[]; segments?: readonly (readonly number[])[] }
  | { type: 'renban'; cells: readonly number[]; segments?: readonly (readonly number[])[]; ignoredCells?: readonly number[] }
  | { type: 'entropic'; cells: readonly number[] }
  | { type: 'modular'; cells: readonly number[] }
  | { type: 'ambiguous-lines'; lines: readonly {
      cells: readonly number[]
      interpretations: readonly AmbiguousLineInterpretation[]
      exactly: 1 | 2
      closed?: boolean
    }[] }
  | { type: 'same-parity-line' | 'parity-line'; cells: readonly number[] }
  | { type: 'global-entropy'; groups?: readonly (readonly number[])[] }
  | { type: 'entropy-window-group'; cells: readonly [number, number, number, number]; group: 'low' | 'middle' | 'high' }
  | { type: 'digit-order'; cells: readonly number[]; digits: readonly number[] }
  | { type: 'forbidden-entropic-connection'; cells: readonly [number, number, number, number] }
  | { type: 'aqre'; kind: 'snake' | 'plus'; regions: readonly {
      cells: readonly number[]
      count?: { type: 'fixed'; value: number } | { type: 'digit-cell'; cell: number }
    }[]; givenShades: readonly { cell: number; shade: 'unshaded' | 'shaded' }[] }
  | { type: 'kurodoko'; clueCells: readonly number[] }
  | { type: 'colored-groups'; clueCells: readonly number[] }
  | { type: 'neighbor-match'; clues: readonly { cell: number; digit: number }[] }
  | { type: 'conditional-neighbor'; triggerDigit: number; alternatives: readonly { rowOffset: number; columnOffset: number; digit: number }[] }
  | { type: 'whispers'; cells: readonly number[]; minDifference: number }
  | { type: 'arrow'; circle: number; cells: readonly number[] }
  | { type: 'double-arrow'; ends: readonly [number, number]; cells: readonly number[] }
  | { type: 'average-arrow'; circle: number; cells: readonly number[] }
  | { type: 'product-arrow'; circle: number; cells: readonly number[] }
  | { type: 'pill-arrow'; pill: readonly [number, number] | readonly [number, number, number]; cells: readonly number[]; fromTens?: boolean; fromHundreds?: boolean }
  | { type: 'numbered-room'; cells: readonly number[]; digit: number }
  | { type: 'numbered-room-pill-arrow'; pill: readonly PillDigitSource[]; shaft: readonly PillDigitSource[] }
  | { type: 'region-sum'; cells: readonly number[]; groupByRegion?: boolean; segments?: readonly (readonly number[])[] }
  | { type: 'sandwich'; direction: ClueDirection; cells: readonly number[]; sum: number }
  | { type: 'sandwich-region'; cells: readonly number[]; clues: readonly { direction: ClueDirection; cells: readonly number[] }[] }
  | { type: 'border-sum'; direction: ClueDirection; cells: readonly number[]; sum: number }
  | { type: 'terrain-sandwich'; direction: ClueDirection; cells: readonly number[]; maximum: number; transforms: readonly { multiplier: number; offset: number }[] }
  | { type: 'x-sum'; direction: ClueDirection; cells: readonly number[]; sum: number }
  | { type: 'little-killer'; direction: DiagonalDirection; cells: readonly number[]; sum: number }
  | { type: 'skyscrapers'; direction: ClueDirection; cells: readonly number[]; count: number }
  | { type: 'elevator'; direction: ClueDirection; cells: readonly number[] }

export type VariantPuzzle = {
  version: 1
  extendedLogic?: boolean
  logicVersion?: 29
  givens: string
  regions?: { type: 'boxes' } | { type: 'jigsaw'; regions: readonly (readonly number[])[] }
    | { type: 'partial'; regions: readonly (readonly number[])[] }
  rules?: readonly VariantRule[]
}

export type VariantClueLayout =
  | { type: 'killer-cages'; cages: readonly (readonly number[])[]; coverGrid?: boolean }
  | { type: 'killer-cage-sizes'; sizes: readonly number[]; coverGrid?: boolean }
  | { type: 'quadruple'; topLeft: number; clueSize: number }
  | { type: 'parity'; cells: readonly number[] }
  | { type: 'inequality'; cells: readonly [number, number] }
  | { type: 'adjacent-total'; cells: readonly [number, number] }
  | { type: 'markers'; family: 'kropki' | 'xv'; negative?: readonly [boolean, boolean]; count?: number }
  | { type: 'outside'; clue: 'sandwich' | 'border-sum' | 'x-sum' | 'skyscrapers'; direction: ClueDirection; cells: readonly number[] }
  | { type: 'outside'; clue: 'little-killer'; direction: DiagonalDirection; cells: readonly number[] }

export type VariantGenerationRequest = {
  type: 'generate-variant'
  seed: number
  maxAttempts: number
  maxNodes?: number
  template: VariantPuzzle
  derivedClues?: readonly VariantClueLayout[]
  givens: number | readonly [number, number]
  /** Check exactly these given positions from the sampled completion. */
  givenCells?: readonly number[]
  variantClues?: number | readonly [number, number]
  requiredRule?: string
  /** Each selected rule must independently disambiguate the final grid. */
  requiredRules?: readonly string[]
  thinClues?: boolean
  technique?: TechniqueTarget
  techniqueOrder?: readonly string[]
  exclude?: readonly VariantPuzzle[]
} & RatingTarget

export type VariantPosition = {
  puzzle: VariantPuzzle
  entries?: string
  eliminations?: readonly number[]
  shades?: string
  doublerMarks?: string
}

export type VariantVisibility = {
  cells: readonly number[]
  rules: readonly number[]
  completeKropki?: boolean
  completeXv?: boolean
  knownRemovals?: readonly number[]
}

type VariantRequest = {
  type: 'variant'
  position: VariantPosition
} & (
  | { operation: 'analyze'; maxNodes?: number }
  | { operation: 'solve'; maxNodes?: number; seed?: number }
  | { operation: 'solve-unique'; maxNodes?: number }
  | { operation: 'search-lower-grade'; difficulty: Difficulty; maxPositions?: number; techniqueOrder?: readonly string[] }
  | ({ visibility?: VariantVisibility } & (
    | { operation?: 'normalize' }
    | { operation: 'candidates' }
    | { operation: 'shade-candidates' }
    | { operation: 'solve-singles'; displayedCandidates?: readonly number[] }
    | { operation: 'hints'; collection?: number; techniqueOrder?: readonly string[]; limit?: number; preferProgress?: boolean; difficulty?: Difficulty }
    | { operation: 'rate'; techniqueOrder?: readonly string[] }
    | { operation: 'trace'; techniqueOrder?: readonly string[]; stopAfterPlacementIn?: readonly number[]; includeSteps?: boolean }
    | { operation: 'replay-step'; techniqueOrder?: readonly string[]; stepIndex: number }
    | { operation: 'practice-position'; techniqueOrder?: readonly string[]; technique: string }
    | { operation: 'check-practice-move'; technique: string; action: DeductionAction }
  ))
)

export type SizedClassicPosition = {
  version: 2
  grid: { size: number; boxRows: number; boxColumns: number } | { size: number; regions: readonly (readonly number[])[]; wrapAround?: true } | { size: number; noRegions: true }
  digits: readonly number[]
}

type SizedClassicRequest = { type: 'sized-classic'; position: SizedClassicPosition } & (
  | { operation: 'analyze' }
  | { operation: 'candidates' }
  | { operation: 'solve' }
  | { operation: 'next-deduction'; eliminations?: readonly number[] }
  | { operation: 'hints'; eliminations?: readonly number[]; limit?: number }
  | { operation: 'trace'; eliminations?: readonly number[]; singlesOnly?: boolean }
)

export type SizedClassicDeduction = {
  technique: 'naked-single' | 'hidden-single' | 'locked-candidate'
  houses: House[]
  candidates: Candidate[]
  actions: DeductionAction[]
}

export type SizedClassicTracePosition = {
  digits: number[]
  eliminations: number[]
  candidates: number[]
  deduction: SizedClassicDeduction | null
}

export type SizedVariantPosition = SizedClassicPosition & {
  rules: readonly {
    type: 'algebraic-cage'
    cells: readonly number[]
    total: { type: 'fixed'; value: number } | { type: 'variable'; name: string; offset: number }
    label: string
  }[]
}

export type SizedAlgebraicCageRule = SizedVariantPosition['rules'][number]

export type SixGrid = Extract<import('./grid.ts').RectangularGrid, { size: 6 }>
export type SizedDifferenceRule = { type: 'difference'; cells: readonly [number, number]; difference: number }
export type SizedLabeledDotsRule = {
  type: 'labeled-dots'; relation: 'difference' | 'ratio'; marks: readonly { cells: readonly [number, number]; value: number }[]; negative?: boolean
}
export type SizedSumEnd = number | { direction: 'north' | 'east' | 'south' | 'west'; index: number }
export type SizedLinkedDoubleArrow = { type: 'linked-double-arrow'; ends: readonly [SizedSumEnd, SizedSumEnd]; cells: readonly number[] }
export type SizedXSumDot = { type: 'x-sum-dot'; ends: readonly [SizedSumEnd, SizedSumEnd]; relation: 'consecutive' | 'ratio' }
export type SizedNonogramRule = { type: 'nonogram'; axis: 'row' | 'column'; index: number; digits: readonly number[]; runs: readonly number[] }
export type SizedSkyscrapersRule = { type: 'skyscrapers'; direction: ClueDirection; index: number; count: number }
export type SizedCornerKropkiRule = { type: 'corner-kropki'; consecutive?: readonly number[]; ratioTwo?: readonly number[] }
export type SizedProductCageRule = { type: 'product-cage'; cells: readonly number[]; product: number; color?: string }
export type SizedDigitCountRule = { type: 'digit-count'; cells: readonly number[]; digit: number; minimum: number; maximum?: number }
export type SizedConstraintAlternativesRule = {
  type: 'constraint-alternatives'
  family: string
  choices: readonly (readonly SizedConstraintRule[])[]
  choiceLabels?: readonly string[]
  displayRules?: readonly SizedDisplayRule[]
  circleDigits?: readonly number[]
}
export type SizedSumModuloRule = { type: 'sum-modulo'; cells: readonly number[]; modulus: number; remainder: number }
export type SizedOutsideTextRule = {
  type: 'outside-text'; direction: 'north-east' | 'south-east' | 'south-west' | 'north-west'; cells: readonly number[]; label: string
  firstThreeDigits?: readonly number[]
}
export type SizedSourceNoteRule = { type: 'source-note'; title: string; description: string }
export type ChaosConstructionRule = { type: 'chaos-construction'; boundaryClues?: readonly (readonly [number, number])[] }
export type EquationOperator = 'join' | 'add' | 'subtract' | 'multiply' | 'divide' | 'equals'
export type SizedLineType =
  | { type: 'entropic'; groups: readonly (readonly number[])[] }
  | { type: 'region-sum' }
  | { type: 'renban' }

export type SizedConstraintRule = Extract<VariantRule, { type: 'diagonal' | 'parity' | 'thermometer' | 'slow-thermometer' | 'between' | 'whispers' | 'non-consecutive' | 'inequality' | 'xv' | 'adjacent-total' | 'sandwich' | 'x-sum' | 'renban' | 'kropki' | 'quadruple' | 'arrow' | 'region-sum' | 'extra-house' | 'distinct-cells' | 'killer-cages' | 'modular' | 'little-killer' | 'global-entropy' | 'clone' }>
  | { type: 'minesweeper'; clearCells: readonly number[] }
  | { type: 'minimum' | 'maximum'; cells: readonly number[]; ignoreMarkedNeighbors?: boolean; shaded?: true }
  | { type: 'same-parity-line' | 'parity-line'; cells: readonly number[] }
  | { type: 'palindrome'; cells: readonly number[] }
  | { type: 'line-assignments'; paths: readonly (readonly number[])[]; types: readonly SizedLineType[] }
  | Extract<VariantRule, { type: 'digit-restriction' }>
  | { type: 'anti-knight' | 'anti-king' }
  | { type: 'zipper'; cells: readonly number[] }
  | { type: 'ten-line'; cells: readonly number[]; color?: string }
  | { type: 'nabner'; cells: readonly number[]; color?: string }
  | { type: 'entropic'; cells: readonly number[]; groups: readonly (readonly number[])[] }
  | SizedDifferenceRule | SizedLabeledDotsRule | SizedLinkedDoubleArrow | SizedXSumDot | SizedCornerKropkiRule | SizedNonogramRule | SizedSkyscrapersRule
  | SizedProductCageRule | SizedDigitCountRule | SizedConstraintAlternativesRule | SizedSumModuloRule | SizedOutsideTextRule
  | { type: 'anti-sum'; sum: number; except?: readonly (readonly [number, number])[] }
  | { type: 'row-column-sum'; pairs: readonly (readonly [number, number])[]; requireUnmarked?: boolean }
  | { type: 'row-equation'; cells: readonly number[]; operators: readonly EquationOperator[] }
  | SizedSourceNoteRule
  | { type: 'fractional-regions'; pieces: readonly { quarters: readonly number[]; color: string }[] }
  | { type: 'double-arrow'; ends: readonly [number, number]; cells: readonly number[] }
  | { type: 'split-pea'; ends: readonly [number, number]; cells: readonly number[] }
  | { type: 'product-sum'; ends: readonly [number, number]; cells: readonly number[] }
  | { type: 'all-arrows-given' }
  | { type: 'crust'; clues: readonly { direction: 'north' | 'east' | 'south' | 'west'; cells: readonly number[]; sum: number; crossed?: number }[]; sharedRegion?: readonly [number, number]; fixedEdges?: readonly (readonly [number, number])[] }
  | ChaosConstructionRule
export type SizedDisplayRule = SizedConstraintRule | SizedAlgebraicCageRule
export type SizedConstraintPosition = SizedClassicPosition & { zeroBased?: true; rules: readonly SizedConstraintRule[] }
type SizedConstraintRequest = { type: 'sized-variant'; position: SizedConstraintPosition } & (
  | { operation: 'analyze' | 'solve' | 'solve-unique' | 'candidates' }
  | { operation: 'hints'; eliminations?: readonly number[]; limit: number }
  | { operation: 'trace'; eliminations?: readonly number[]; singlesOnly?: boolean }
)

export type SizedKropkiPair = { cells: [number, number]; relation: 'consecutive' | 'ratio-two'; negative: boolean; value?: number }

export type SizedConstraintStep = { type: 'house'; proof: SizedClassicDeduction }
  | { type: 'quadruple-overlap'; rules: [number, number]; cells: number[]; actions: DeductionAction[] }
  | { type: 'rule'; rule: number; actions: DeductionAction[] }
  | { type: 'kropki'; rule: number; pair: SizedKropkiPair; actions: DeductionAction[] }
  | { type: 'anti-sum'; rule: number; cells: [number, number]; actions: DeductionAction[] }
  | { type: 'row-column-sum'; rule: number; cells: [number, number]; unmarked: boolean; actions: DeductionAction[] }
  | { type: 'coupled-sums'; rules: [number, number]; totals: [number, number][]; actions: DeductionAction[] }
  | { type: 'contradiction'; assumption: Candidate; placements: Candidate[]; failure: SizedConstraintFailure }

type SizedConstraintFailure = { type: 'cell'; cell: number }
  | { type: 'missing-digit' | 'repeated-digit'; house: House; digit: number }
  | { type: 'rule'; rule: number }
  | { type: 'killer-cage'; rule: number; cage: number }
  | { type: 'kropki'; rule: number; pair: SizedKropkiPair }
  | { type: 'anti-sum'; rule: number; cells: [number, number] }
  | { type: 'row-column-sum'; rule: number; cells: [number, number] | null }
  | { type: 'coupled-sums'; rules: [number, number] }

type SizedConstraintTracePosition = Omit<SizedClassicTracePosition, 'deduction'> & { deduction: SizedConstraintStep | null }

export type AlgebraicBounds = {
  variables: Record<string, [number, number]>
  cages: { cage: number; sumLower: number; sumUpper: number }[]
}

export type AlgebraicCageProof = {
  target: number
  bounds: AlgebraicBounds
  totalLower: number
  totalUpper: number
  actions: DeductionAction[]
}

export type AlgebraicStep = { type: 'house'; proof: SizedClassicDeduction } | { type: 'cage'; proof: AlgebraicCageProof }
export type AlgebraicRating = { difficulty: 'easy' | 'medium'; points: number }

export type AlgebraicTracePosition = {
  digits: number[]
  eliminations: number[]
  candidates: number[]
  step: AlgebraicStep | null
}

type SizedVariantRequest = { type: 'sized-variant'; position: SizedVariantPosition } & (
  | { operation: 'analyze' }
  | { operation: 'solve' | 'solve-unique' }
  | { operation: 'rate' }
  | { operation: 'bounds' }
  | { operation: 'hints'; eliminations?: readonly number[]; limit: number }
  | { operation: 'trace'; eliminations?: readonly number[] }
  | { operation: 'cage-proof'; rule: number; eliminations?: readonly number[] }
)

export type CompositeSubgrid = { row: number; column: number } & (
  { boxRows: number; boxColumns: number } | { regions: readonly (readonly number[])[] }
)
export type CompositePosition = {
  version: 1
  size: number
  grids: readonly CompositeSubgrid[]
  digits: readonly number[]
  extraHouses?: readonly { grid: number; cells: readonly number[] }[]
}
export type CompositeLayout = {
  coordinates: [number, number][]
  grids: number[][]
  houses: { cells: number[]; aliases: { grid: number; kind: 'row' | 'column' | 'box' | 'region' | 'extra'; index: number }[] }[]
}
export type CompositeDeduction = {
  technique: 'naked-single' | 'hidden-single' | 'locked-candidate'
  houses: number[]
  candidates: Candidate[]
  actions: DeductionAction[]
}
type CompositeRequest = { type: 'composite'; position: CompositePosition } & (
  | { operation: 'layout' | 'candidates' | 'solve-unique' }
  | { operation: 'hints' | 'trace'; eliminations?: readonly number[]; limit?: number }
)

export type TechniqueCounts = Record<string, { count: number }>

export type EngineRequest =
  | { type: 'classic-single-counts'; values: string; eliminations?: readonly number[] }
  | { type: 'variant-technique-counts'; position: VariantPosition; visibility?: VariantVisibility; techniqueOrder: readonly string[] }
  | CompositeRequest
  | SizedClassicRequest
  | SizedVariantRequest
  | SizedConstraintRequest
  | { type: 'generate-jigsaw'; seed: number; difficulty: 'easy' | 'medium'; grid: { size: number; regions: readonly (readonly number[])[] }; exclude?: readonly (readonly number[])[] }
  | { type: 'generate-rectangular'; seed: number; difficulty: 'easy' | 'medium'; grid: import('./grid.ts').RectangularGrid; exclude?: readonly (readonly number[])[] }
  | { type: 'generate-six'; seed: number; difficulty: 'easy' | 'medium'; grid: SixGrid; exclude?: readonly (readonly number[])[] }
  | { type: 'generate-mini'; seed: number; difficulty: 'easy' | 'medium'; exclude?: readonly (readonly number[])[] }
  | { type: 'generate-algebraic'; seed: number; difficulty?: AlgebraicRating['difficulty']; exclude?: readonly SizedVariantPosition[] }
  | { type: 'capabilities' }
  | VariantRequest
  | { type: 'canonical-puzzles'; values: readonly string[] }
  | { type: 'impossible-templates' }
  | { type: 'analyze'; values: string }
  | { type: 'notes'; values: string }
  | { type: 'solve'; values: string }
  | ({ type: 'solve-singles'; displayedCandidates?: readonly number[] } & CandidatePosition)
  | { type: 'generate'; seed: number }
  | ({ type: 'rate'; values: string } & SolverOptions)
  | ({ type: 'logical-solve'; complete?: boolean; includePositions?: boolean; includeStepDetails?: boolean; includeMoveAvailability?: boolean } & StartingPosition & SolverOptions)
  | ({ type: 'replay-eight-digit-overlay'; proof: EightDigitOverlayProof } & StartingPosition)
  | ({ type: 'logical-solve-with-rank'; includePositions?: boolean; rankOptions?: Partial<RankFallbackOptions> } & StartingPosition & SolverOptions)
  | ({ type: 'compare-solve-paths'; technique: string } & StartingPosition & SolverOptions)
  | ({ type: 'alternate-solve-path'; technique: string; maxPositions: number } & StartingPosition & SolverOptions)
  | ({ type: 'practice-position'; technique: string } & StartingPosition & SolverOptions)
  | ({ type: 'check-practice-move'; technique: string; action: DeductionAction } & StartingPosition)
  | ({ type: 'hints'; collection?: number; limit?: number | 'all'; includePatterns?: boolean; preferProgress?: boolean; difficulty?: Difficulty } & CandidatePosition & HintOptions)
  | { type: 'hint-page'; collection: number; index: number; variant?: boolean }
  | { type: 'release-hints'; collection: number }
  | ({ type: 'next-deduction' } & CandidatePosition & HintOptions)
  | ({ type: 'deductions' } & CandidatePosition & SolverOptions)
  | ({ type: 'technique-count'; technique: string; techniqueOrder?: readonly string[] } & CandidatePosition)
  | ({ type: 'prove-rank'; pattern: RankPattern; target: Candidate; nodeBudget: number } & StartingPosition)
  | ({ type: 'discover-rank'; target: Candidate; nodeBudget: number } & StartingPosition)
  | ({ type: 'discover-rank-deductions'; limit?: number; nodeBudget: number; maxNodesPerCandidate: number } & StartingPosition)
  | ({ type: 'rank-deductions'; pattern: RankPattern; nodeBudget: number } & StartingPosition)
  | ({ type: 'replay-rank-proof'; proof: RankProof } & StartingPosition)
  | ({ type: 'rank-proof-effort'; proof: RankProof } & StartingPosition)
  | ({ type: 'classify-actions'; actions: readonly DeductionAction[] } & CandidatePosition)
  | { type: 'opening-techniques'; values: string }
  | { type: 'techniques'; variant?: boolean }
  | { type: 'lesson-examples' }
  | { type: 'practice-examples'; technique: string; variant?: false }
  | { type: 'practice-examples'; technique: string; variant: true }
  | { type: 'generate-practice-example'; technique: string; seed: number; exclude: string; variant?: boolean }
  | GenerationRequest
  | GenerationCommand

export type PuzzleRating = {
  score: { points: number; hardest: string | null; counts: Record<string, number> }
  status: { solved: Difficulty } | 'stalled'
  techniqueOrder: string[]
  scoringVersion: number
}
export type GeneratedPuzzle = { board: string; rating: PuzzleRating }
export type GeneratedVariant = {
  seed: number
  puzzle: VariantPuzzle
  solution: string
  givens: number
  variantClues: number
  rating: VariantRating
  ruleDependencies?: { rule: string; step: number; technique: string; action: DeductionAction; alternative: string }[]
}
type Generated = string | GeneratedPuzzle | GeneratedVariant
type GenerationProgress<T> =
  | { status: 'pending'; attempts: number }
  | { status: 'matched'; attempts: number; puzzle: T }
  | { status: 'exhausted' | 'cancelled'; attempts: number }

export type GenerationOutcome<T> =
  | Exclude<GenerationProgress<T>, { status: 'pending' }>
  | { status: 'invalid'; attempts: 0; code: string; message: string }

export type House = { row: number } | { column: number } | { box: number }
export type Candidate = { cell: number; digit: number }
export type RankConstraint = { cell: number } | { 'house-digit': { house: House; digit: number } }
export type RankPattern = { bases: readonly RankConstraint[]; covers: readonly RankConstraint[] }
export type RankProof = {
  target: Candidate
  pattern: RankPattern
  nodes: readonly { base: number; cases: readonly Candidate[] }[]
}
export type RankProofEffort = {
  version: number
  constraints: number
  cells: number
  candidates: number
  nodes: number
  extraCases: number
  score: number
}
export type RankFallbackOptions = {
  maxSteps: number
  nodeBudget: number
  maxNodesPerScan: number
  maxNodesPerCandidate: number
}
export type RankSolveSearch = {
  nodeBudget: number
  nodesVisited: number
  candidatesExamined: number
  candidatesLimited: number
  complete: boolean
}
export type RankSolveStep =
  | ({ type: 'technique' } & Deduction)
  | { type: 'rank'; proof: RankProof; effort: RankProofEffort; search: RankSolveSearch; actions: [{ eliminate: Candidate }] }
export type RankSolution = {
  board: string
  steps: RankSolveStep[]
  status: 'solved' | 'stalled' | 'rank-step-limit' | 'rank-search-limit'
  techniqueOrder: string[]
  namedScore: PuzzleRating['score']
  namedScoringVersion: number
  rankOptions: RankFallbackOptions
  rankNodesVisited: number
  terminalRankSearch: RankSolveSearch | null
  positions?: PositionSnapshot[]
}
export type RankOutcome = { status: 'proven'; proof: RankProof } | { status: 'compatible' | 'search-limit' }
export type RankDiscovery = { outcome: RankOutcome; effort: RankProofEffort | null; nodesVisited: number }
export type RankDiscoveryScan = RankScan & {
  efforts: RankProofEffort[]
  candidatesExamined: number
  candidatesLimited: number
}
export type RankScan = { proofs: RankProof[]; nodesVisited: number; complete: boolean }
type ConjugatePair = { house: House; cells: [number, number] }
type CandidateLink = {
  from: Candidate
  to: Candidate
  source: { cell: number } | { house: House }
  strength: 'strong' | 'weak'
}
type ColoringReason =
  | 'both-colors'
  | { 'same-color-conflict': [Candidate, Candidate] }
  | { 'emptied-cell': number }
  | { 'emptied-house': { house: House; digit: number } }
export type InferenceNode = { candidate: Candidate } | { group: { digit: number; cells: number[] } }
  | { 'mixed-group': Candidate[] }
type InferenceLink = {
  from: InferenceNode
  to: InferenceNode
  source: CandidateLink['source'] | { firework: number } | { peers: Record<string, never> }
    | { 'variant-house': VariantHouse } | { 'variant-rule': string }
    | { tridagon: { cells: [number, number, number][]; digits: [number, number, number] } }
    | { 'unique-rectangle': { corners: [number, number, number, number]; digits: [number, number] } }
    | { 'almost-locked-set': AlmostLockedSet }
    | { 'almost-locked-set-cell': { set: AlmostLockedSet; cell: number; blocked: number } }
  strength: CandidateLink['strength']
}
type RectangleSupport =
  | { 'extra-candidates': Candidate[] }
  | { subset: { houses: House[]; cells: number[]; digits: number[] } }
  | { 'strong-links': { houses: House[]; digit: number } }
type UniqueLoopSupport = RectangleSupport | { 'hidden-subset': { house: House; cells: number[]; digits: number[] } }
type ForcingLiteral = { candidate: Candidate; truth: boolean }
type ForcingScope =
  | 'guardians'
  | { candidate: Candidate }
  | { cell: number }
  | { house: { house: House; digit: number } }
  | { intersection: { source: House; target: House; digit: number } }
  | { 'naked-pair': { house: House; cells: [number, number]; digits: [number, number] } }
  | { 'hidden-pair': { house: House; cells: [number, number]; digits: [number, number] } }
  | { 'x-wing': { digit: number; bases: [House, House]; covers: [House, House] } }
type ForcingBranch = {
  assumption: ForcingLiteral
  steps: { effect: ForcingLiteral; scope: ForcingScope; causes: number[] }[]
  conflict:
    | { opposite: [number, number] }
    | { exhausted: { scope: ForcingScope; causes: number[] } }
    | { cases: [ForcingCase, ForcingCase] }
    | null
}
type ForcingCase = { premises: number[]; branch: ForcingBranch }
type AlmostLockedSet = { cells: number[]; digits: number[] }
type KrakenLink = {
  from: InferenceNode
  to: InferenceNode
  reason: 'exclusion' | { cell: number } | { house: House } | { 'almost-locked-set': AlmostLockedSet }
}
type SectorSubset = { house: House; cells: number[]; digits: number[] }
type SectorLink = { house: House; digits: number[] }
type ExocetCover = { digit: number; cells: number[]; houses: House[] }
type ExocetAssignment = { bases: [number, number]; targets: [number, number] }
type ExocetComponent = { bases: [number, number]; targets: [number, number]; covers: ExocetCover[] }
type ExocetTarget = { cell: number } | { 'conjugate-pair': { digit: number; link: ConjugatePair } }
type GroupedExocetComponent = Omit<ExocetComponent, 'targets'> & { targets: [ExocetTarget, ExocetTarget] }
export type HintTrace = { assumption: string; steps: string[]; conclusion: string }[]
type Evidence =
  | { 'pattern-overlay': {
      digit: number
      scopes: { digit: number; allowed: number[]; supported: number[] }[]
      geometry?: { houses: number[][]; excludedPairs: [number, number][] }
    } }
  | { variant: {
      description: string; reason: string
      /** App display context; native proof data and worker responses stay unchanged. */
      reasonSteps?: string[]
      trace?: HintTrace
      source?: { deduction: VariantDeduction; puzzle: VariantPuzzle }
    } }
  | { cell: number }
  | { house: House }
  | { 'direct-placement': { house: House; premise: Evidence; removed: number[] } }
  | { intersection: { source: House; target: House; cells: number[] } }
  | { pair: { house: House; cells: [number, number]; digits: [number, number] } }
  | { subset: { house: House; cells: number[]; digits: number[]; lockedIn: House | null } }
  | { 'x-wing': { digit: number; bases: [House, House]; covers: [House, House] } }
  | { fish: { digit: number; bases: House[]; covers: House[]; fins: number[] } }
  | { 'complex-fish': { digit: number; bases: House[]; covers: House[]; fins: number[] } }
  | { 'kraken-fish': { digit: number; bases: House[]; covers: House[]; fins: number[]; cover: House | null; branches: KrakenLink[][] } }
  | { wing: { pivot: number; pincers: [number, number]; digits: [number, number, number]; pincerHouses?: (string | undefined)[] } }
  | { 'wxyz-wing': { cells: [number, number, number, number]; digits: [number, number, number, number]; unrestricted: number | null } }
  | { 'w-wing': { wings: [number, number]; link: ConjugatePair; linkedDigit: number; digit: number } }
  | { 'single-digit-chain': { digit: number; links: [ConjugatePair, ConjugatePair]; bridge: [number, number] } }
  | { 'empty-rectangle': { digit: number; row: number; column: number; cells: number[]; link: ConjugatePair } }
  | { chain: { links: CandidateLink[] } }
  | { inference: { links: InferenceLink[] } }
  | { 'unique-rectangle': { corners: [number, number, number, number]; digits: [number, number]; support: RectangleSupport } }
  | { 'unique-loop': { sides: [number[], number[]]; digits: [number, number]; support: UniqueLoopSupport } }
  | { 'bug-plus-one': { cell: number; candidates: [number, number, number]; houses: [House, House, House] } }
  | { 'aligned-exclusion': { cells: number[]; cases: { digits: number[]; reason: { 'repeated-digit': [number, number] } | { 'empty-cell': number } }[] } }
  | { firework: { wings: [number, number]; pivots: { cell: number; digits: number[] }[] } }
  | { 'firework-w-wing': { pivot: number; digits: [number, number]; wings: [number[], number[]]; bivalue: [number, number] } }
  | { 'firework-l-wing': { pivot: number; digits: [number, number]; wings: [number, number]; link: ConjugatePair; linked_digit: number } }
  | { 'firework-als-wing': { pivots: [number, number]; digits: [number, number]; wings: [[number[], number[]], [number[], number[]]]; bivalue: number } }
  | { tridagon: { cells: [number, number, number][]; digits: [number, number, number]; guardians: Candidate[]; branches: ForcingBranch[] } }
  | { forcing: { scope: ForcingScope | null; branches: ForcingBranch[] } }
  | { 'als-xz': { sets: [AlmostLockedSet, AlmostLockedSet]; links: number[] } }
  | { 'als-chain': { sets: AlmostLockedSet[]; links: number[] } }
  | { 'death-blossom': { stem: number; petals: { digit: number; set: AlmostLockedSet }[] } }
  | { 'sue-de-coq': { intersection: number[]; digits: number[]; line: SectorSubset; block: SectorSubset } }
  | { exocet: {
      bases: [number, number]
      targets: [number, number]
      crossLines: [House, House, House]
      covers: ExocetCover[]
      assignments: ExocetAssignment[]
    } }
  | { 'grouped-exocet': {
      bases: [number, number]
      targets: [ExocetTarget, ExocetTarget]
      crossLines: [House, House, House]
      covers: ExocetCover[]
    } }
  | { 'double-exocet': {
      components: [ExocetComponent, ExocetComponent]
      crossLines: [House, House, House]
      jointCrossLineSupport?: boolean
      assignments: [ExocetAssignment, ExocetAssignment][]
    } }
  | { 'grouped-double-exocet': {
      components: [GroupedExocetComponent, GroupedExocetComponent]
      crossLines: [House, House, House]
      rankPattern: RankPattern
    } }
  | { 'sk-loop': { anchors: [number, number, number, number]; arms: number[][]; links: SectorLink[] } }
  | { 'multi-sector-locked-sets': { core: number[]; attachments: number[]; links: SectorLink[] } }
  | { 'multi-coloring': {
    groups: [[Candidate[], Candidate[]], [Candidate[], Candidate[]]]
    links: CandidateLink[]
    bridge: CandidateLink
    other_bridge: CandidateLink | null
  } }
  | { coloring: { colors: [Candidate[], Candidate[]]; links: CandidateLink[]; reason: ColoringReason } }

export type DeductionAction = { place: Candidate } | { eliminate: Candidate }

export type Deduction = {
  technique: string
  evidence: Evidence
  actions: DeductionAction[]
}

export type ProofPattern = { houses: House[]; cells: number[]; candidates: Candidate[] }
export type DeductionProof = Pick<Deduction, 'technique' | 'evidence'> & { pattern: ProofPattern }
export type DeductionMatch = Pick<Deduction, 'actions'> & {
  affectedCells: number[]
  affectedCandidates: Candidate[]
  proofs: DeductionProof[]
}

export type PositionSnapshot = { givens: string; entries: string; eliminations: number[] }
export type LessonPosition = PositionSnapshot & { candidates: number[]; pattern?: ProofPattern }

export type LessonPractice = LessonPosition & { answers: DeductionAction[]; suggestion: DeductionAction }
export type PracticeExercise = LessonPractice & { deduction: Deduction }

export type LessonExample = LessonPosition & {
  deduction: Deduction
  practice: PracticeExercise
}

export type SolvePosition = PositionSnapshot & { candidates?: number[]; pattern?: ProofPattern }

export type MoveAvailability = { easyMoves: number; bottleneck: boolean }
export type EightDigitOverlayProof = {
  omittedDigit: number
  /** Eight layouts in digit order, skipping the omitted digit. */
  layouts: number[][]
}
export type LogicalSolution = {
  board: string
  steps: Deduction[]
  rating: PuzzleRating
  positions?: SolvePosition[]
  moveAvailability?: MoveAvailability[]
  /** The final grid comes from exact verification when logical play has stalled. */
  exact?: true
  /** A verified completion shown separately from the last logical position. */
  exactPosition?: SolvePosition
  completionProof?: EightDigitOverlayProof
  completionActions?: DeductionAction[]
}
export type PathComparison = { withTechnique: LogicalSolution; withoutTechnique: LogicalSolution }
export type AlternatePath =
  | { status: 'found'; positionsSearched: number; path: LogicalSolution }
  | { status: 'no-path' | 'inconclusive'; positionsSearched: number; path: null }
export type ReplayedStep = { before: SolvePosition; deduction: Deduction; after: SolvePosition }
export type HintChoice = Deduction & { pattern?: ProofPattern }
type HintPage<T> = { choices: T[]; available: number; offset: number; candidates?: number[] }
export type HintChoices = { choices: HintChoice[]; available: number; candidates?: number[] }
export type HintStages = { technique: string; pattern: ProofPattern; deduction: Deduction }
export type TechniqueCatalog = {
  defaultOrder: string[]
  difficultyOrder: string[]
  scoringVersion: number
  techniques: { id: string; aliases: string[]; cost: number; difficulty: Difficulty; requiresUniqueSolution: boolean }[]
}

type VariantResult<T extends VariantRequest> =
  T extends { operation: 'analyze' } ? Analysis :
  T extends { operation: 'solve-unique' } ? { status: 'unique'; solution: string } | { status: Exclude<Analysis, 'unique'> } :
  T extends { operation: 'search-lower-grade' } ? {
    status: AlternatePath['status']; positionsSearched: number; steps: VariantDeduction[]
  } :
  T extends { operation: 'solve' | 'solve-singles' } ? string :
  T extends { operation: 'candidates' | 'shade-candidates' } ? number[] :
  T extends { operation: 'hints'; collection: number } ? HintPage<VariantDeduction> :
  T extends { operation: 'hints' } ? VariantDeduction[] :
  T extends { operation: 'rate' } ? VariantRating :
  T extends { operation: 'trace' } ? VariantTrace :
  T extends { operation: 'replay-step' } ? VariantReplay | null :
  T extends { operation: 'practice-position' } ? Required<VariantPosition> | null :
  T extends { operation: 'check-practice-move' } ? VariantDeduction | null :
  Required<VariantPosition>

export type VariantHouse = { row: number } | { column: number } | { region: number }
  | { diagonal: 'main' | 'anti' }
  /** Index into the full puzzle rule list. */
  | { extra: number }
export type VariantExclusionPremise =
  | { type: 'cell'; cell: number; domain: number }
  | { type: 'house'; house: VariantHouse; digit: number; cells: number[] }
export type VariantGroupSumLink = {
  candidate: Candidate
  domain: number
  source:
    | { type: 'line'; rule: number; anchor: [number, number] | null }
    | { type: 'sum'; rule: number; total: number }
    | { type: 'house'; house: VariantHouse }
}
type VariantRenbanGroupConflict = { house: VariantHouse; cells: number[]; digits: number }
type VariantRenbanGroupProjection = { rule: number; cells: number[]; domains: number[]; supported: number[] }

type VariantConstraintCheck = {
  scope: { type: 'house'; house: VariantHouse } | { type: 'pair'; rules: number[] } | { type: 'line'; rule: number }
  cells: number[]
  domains: number[]
  supported: number[]
}
type VariantMatchingDigitCheck = {
  house: VariantHouse
  forced: number[]
  blocked: { cell: number; matched: number; placed: number; house: VariantHouse }[]
}

export type VariantDeduction = {
  technique: string
  actions: DeductionAction[]
  evidence:
    | { type: 'single'; candidate: Candidate; house: VariantHouse | null }
    | { type: 'rule-single'; candidate: Candidate; house: VariantHouse; excluded: number; witness: number | null; rules: number[]; entropyWindow?: [number, number] }
    | { type: 'cage-sum'; house: VariantHouse | null; cages: [number, number][]; sum: number; cells: number[]; domains: number[] }
    | { type: 'sum-pair'; rules: [number, number]; cells: [number, number, number, number]; totals: [number, number]; domains: [number, number, number, number]; house: VariantHouse; houses: VariantHouse[] }
    | { type: 'group-line-phase-sum'; rules: [number, number]; cells: [number, number, number, number]; domains: [number, number, number, number]; total: number; house: VariantHouse }
    | { type: 'group-sum-implication'; assumption: Candidate; links: VariantGroupSumLink[]; conflict: VariantHouse }
    | { type: 'group-line-house-triplet'; rule: number; house: VariantHouse; cells: [number, number, number, number]; domains: [number, number, number, number] }
    | { type: 'group-line-disjoint-sum'; rules: [number, number]; cells: [number, number, number, number]; domains: [number, number, number, number]; houses: VariantHouse[]; total: number }
    | { type: 'group-line-sum-chain'; rules: [number, number, number]; house?: VariantHouse; houses?: VariantHouse[]; cells: [number, number, number, number]; domains: [number, number, number, number]; totals: [number, number]; supported: [number, number, number, number]; locked: number }
    | { type: 'group-line-sum-house'; rules: [number, number]; house: VariantHouse; cells: [number, number, number]; domains: [number, number, number]; total: number }
    | { type: 'group-line-house'; rule: number; house: VariantHouse; cells: [number, number]; domains: [number, number] }
    | { type: 'group-line-house-support'; rule: number; lineCells: number[]; lineDomains: number[]; phases: number[];
      house: VariantHouse; cells: number[]; domains: number[]; supported: number[];
      cases: { groups: number[]; conflict: { cells: number[]; digits: number } | null }[] }
    | { type: 'region-sum-distinct'; rule: number; parts: { cells: number[]; domains: number[]; totals: number[] }[];
      commonTotals: number[] }
    | { type: 'kropki-house'; rules: number[]; pair: [number, number]; house: VariantHouse;
      cells: number[]; domains: number[]; tested: number; locked: number; rejected: number[] }
    | { type: 'thermometer-house'; rule: number; house: VariantHouse; lineCells: number[]; lineDomains: number[];
      cells: number[]; domains: number[]; tested: number; rejected: number[] }
    | { type: 'region-sum-house'; house: VariantHouse;
      lines: { rule: number; inRegion: number; parts: { cells: number[]; domains: number[]; totals: number[] }[];
        commonTotals: number[]; remainingTotals: number[] }[];
      remainder: number[]; remainderDomains: number[] }
    | { type: 'linked-clue'; assumption: Candidate; checks: VariantConstraintCheck[]; conflict: VariantConstraintCheck;
      houseConflict?: { cells: number[]; digits: number } }
    | { type: 'matching-digit'; digit: number; assumed: number[]; initiallyPlaced: number[];
      checks: VariantMatchingDigitCheck[]; conflict: VariantMatchingDigitCheck }
    | { type: 'matching-layout'; digit: number; target: Candidate;
      cases: { cells: number[]; contradicted: boolean; checks: VariantConstraintCheck[] }[] }
    | { type: 'group-order'; rule: number; cells: number[]; domains: number[]; phases: number[];
      remaining: number[][];
      rejected: { groups: number[]; checks: VariantConstraintCheck[]; conflict: VariantConstraintCheck;
        houseConflict?: { cells: number[]; digits: number } }[] }
    | { type: 'group-order-elimination'; rule: number; cells: number[]; domains: number[]; phases: number[];
      branches: { groups: number[]; checks: VariantConstraintCheck[] }[] }
    | { type: 'line-houses'; rules: number[]; cells: number[]; domains: number[]; supported: number[]; houses: VariantHouse[]; assignments: number }
    | { type: 'entropy-areas'; rules: number[]; windows: [number, number, number, number][]; cells: number[]; domains: number[]; supported: number[]; houses: VariantHouse[] }
    | { type: 'ray-houses'; rules: number[]; cells: number[]; domains: number[]; houses: VariantHouse[]; supported: number[] }
    | { type: 'renban-group-counts'; assumption: Candidate; initial: VariantRenbanGroupProjection[];
      placement: { line: VariantRenbanGroupProjection; rejected: [number, VariantRenbanGroupConflict][]; candidate: Candidate } | null;
      subsequent: VariantRenbanGroupProjection[]; conflict: VariantRenbanGroupConflict }
    | { type: 'renban-house-support'; rule: number; lineLength: number; house: VariantHouse; cells: number[]; domains: number[];
      supported: number[]; starts: number; pairedCell: number | null }
    | { type: 'renban-sum'; rules: [number, number]; cells: number[]; domains: number[]; supported: number[]; starts: number }
    | { type: 'renban-sum-house'; rules: [number, number, number]; cells: number[]; domains: number[];
        house: VariantHouse; shared: number; restricted: number; supported: number[];
        witness: { candidate: Candidate; sharedDigit: number; containedStart: number | null;
          otherStart: number; restrictedDigits: number } | null }
    | { type: 'constraint'; rules: number[]; cells: number[]; domains: number[] }
    | { type: 'quadruple-lock'; clues: [{ rules: number[]; cells: number[] }, { rules: number[]; cells: number[] }]; houses: [VariantHouse, VariantHouse]; sites: [number[], number[]]; digit: number }
    | { type: 'locked-digit'; clue: { rules: number[]; cells: number[] }; target: VariantHouse; cells: number[]; domains: number[]; digit: number }
    | { type: 'intersection'; source: VariantHouse; target: VariantHouse; cells: number[]; digit: number }
    | { type: 'peer-lock'; house: VariantHouse; digit: number; conflicts: [number, VariantConstraintCheck['scope']][] }
    | { type: 'rule-forcing'; assumption: Candidate; placements?: [Candidate, VariantHouse | null][]; contradiction:
        { type: 'empty-cell'; cell: number } | { type: 'missing-digit'; house: VariantHouse; digit: number } }
    | { type: 'exclusion'; premise: VariantExclusionPremise; rules: number[]; houses: VariantHouse[] }
    | { type: 'classic'; proof: Evidence; swapCells: number[] }
}
export type VariantRating = Pick<PuzzleRating, 'status' | 'techniqueOrder' | 'scoringVersion'> & {
  regions: NonNullable<VariantPuzzle['regions']>
  rules: VariantRule[]
  points: number
  counts: Record<string, number>
  hardest: string | null
}
export type VariantTrace = {
  start: Required<VariantPosition>
  end: Required<VariantPosition>
  rating: VariantRating
  steps: VariantDeduction[]
}
export type VariantReplay = {
  before: Required<VariantPosition>
  after: Required<VariantPosition>
  deduction: VariantDeduction
}
export type VariantPracticeExercise = {
  position: Required<VariantPosition>
  candidates: number[]
  answers: DeductionAction[]
  suggestion: DeductionAction
  deduction: VariantDeduction
}

type SizedCompletion = { digits: number[]; variables: Record<string, number> }
type SizedUniqueSolution = { status: 'unique'; solution: SizedCompletion } | { status: Exclude<Analysis, 'unique'> }

export type EngineResult<T extends EngineRequest> =
  T extends { type: 'capabilities' } ? EngineCapabilities :
  T extends { type: 'classic-single-counts' | 'variant-technique-counts' } ? TechniqueCounts :
  T extends VariantRequest ? VariantResult<T> :
  T extends CompositeRequest ? (
    T['operation'] extends 'layout' ? CompositeLayout :
    T['operation'] extends 'solve-unique' ? { status: 'unique'; solution: number[] } | { status: Exclude<Analysis, 'unique'> } :
    T['operation'] extends 'hints' ? { candidates: number[]; choices: CompositeDeduction[] } | null :
    T['operation'] extends 'trace' ? { digits: number[]; steps: CompositeDeduction[] } | null :
    number[] | null
  ) :
  T extends SizedClassicRequest ? (
    T['operation'] extends 'analyze' ? Analysis :
    T['operation'] extends 'next-deduction' ? SizedClassicDeduction | null :
    T['operation'] extends 'hints' ? { candidates: number[]; choices: SizedClassicDeduction[] } | null :
    T['operation'] extends 'trace' ? SizedClassicTracePosition[] | null :
    number[] | null
  ) :
  T extends SizedConstraintRequest ? (
    T['operation'] extends 'analyze' ? Analysis :
    T['operation'] extends 'solve' ? SizedCompletion | null :
    T['operation'] extends 'solve-unique' ? SizedUniqueSolution :
    T['operation'] extends 'hints' ? { candidates: number[]; choices: SizedConstraintStep[] } | null :
    T['operation'] extends 'trace' ? SizedConstraintTracePosition[] | null :
    number[] | null
  ) :
  T extends SizedVariantRequest ? (
    T['operation'] extends 'analyze' ? Analysis :
    T['operation'] extends 'solve' ? SizedCompletion | null :
    T['operation'] extends 'solve-unique' ? SizedUniqueSolution :
    T['operation'] extends 'rate' ? AlgebraicRating | null :
    T['operation'] extends 'bounds' ? AlgebraicBounds | null :
    T['operation'] extends 'hints' ? { candidates: number[]; choices: AlgebraicStep[] } | null :
    T['operation'] extends 'trace' ? AlgebraicTracePosition[] | null :
    AlgebraicCageProof | null
  ) :
  T extends { type: 'generate-mini' | 'generate-six' | 'generate-rectangular' | 'generate-jigsaw' } ? number[] :
  T extends { type: 'generate-algebraic' } ? SizedVariantPosition :
  T extends { type: 'analyze' } ? Analysis :
  T extends { type: 'notes' } ? number[] | null :
  T extends { type: 'canonical-puzzles' | 'impossible-templates' } ? string[] :
  T extends { type: 'solve' } ? string | null :
  T extends { type: 'rate' } ? PuzzleRating :
  T extends { type: 'logical-solve' } ? LogicalSolution :
  T extends { type: 'replay-eight-digit-overlay' } ? boolean :
  T extends { type: 'logical-solve-with-rank' } ? RankSolution :
  T extends { type: 'compare-solve-paths' } ? PathComparison :
  T extends { type: 'alternate-solve-path' } ? AlternatePath :
  T extends { type: 'practice-position' } ? LessonPosition | null :
  T extends { type: 'check-practice-move' } ? Deduction | null :
  T extends { type: 'release-hints' } ? null :
  T extends { type: 'hint-page'; variant: true } ? HintPage<VariantDeduction> :
  T extends { type: 'hint-page' } ? HintPage<HintChoice> :
  T extends { type: 'hints'; collection: number } ? HintPage<HintChoice> :
  T extends { type: 'hints' } ? HintChoices :
  T extends { type: 'next-deduction' } ? HintStages | null :
  T extends { type: 'deductions' } ? DeductionMatch[] :
  T extends { type: 'technique-count' } ? number :
  T extends { type: 'prove-rank' } ? RankOutcome :
  T extends { type: 'discover-rank' } ? RankDiscovery :
  T extends { type: 'discover-rank-deductions' } ? RankDiscoveryScan :
  T extends { type: 'rank-deductions' } ? RankScan :
  T extends { type: 'replay-rank-proof' } ? boolean :
  T extends { type: 'rank-proof-effort' } ? RankProofEffort | null :
  T extends { type: 'classify-actions' } ? (string | null)[] :
  T extends { type: 'opening-techniques' } ? string[] :
  T extends { type: 'techniques' } ? TechniqueCatalog :
  T extends { type: 'generate-targeted' | 'generate-constrained'; includeRating: true } ? GeneratedPuzzle :
  T extends { type: 'generate-from-pool' } ? GeneratedPuzzle :
  T extends { type: 'generate-variant' } ? GeneratedVariant :
  T extends { type: GenerationCommand['type'] } ? GenerationProgress<Generated> :
  T extends { type: 'lesson-examples' } ? Record<string, LessonExample> :
  T extends { type: 'practice-examples'; variant: true } ? VariantPracticeExercise[] :
  T extends { type: 'generate-practice-example'; variant: true } ? VariantPracticeExercise :
  T extends { type: 'generate-practice-example' } ? PracticeExercise :
  T extends { type: 'practice-examples' } ? PracticeExercise[] : string

export type EnginePayload = { value: EngineResult<EngineRequest> } | { error: string; code?: string }
export type EngineResponse = { id: number } & EnginePayload

export function replayStep<Step, Position extends PositionSnapshot>(
  trace: { steps: readonly Step[]; positions?: readonly Position[] },
  index: number,
): { before: Position; deduction: Step; after: Position } | null {
  if (!Number.isInteger(index) || index < 0) return null
  const before = trace.positions?.[index]
  const after = trace.positions?.[index + 1]
  const deduction = trace.steps[index]
  return before && after && deduction ? { before, deduction, after } : null
}

export class EngineError extends Error {
  readonly code?: string

  constructor(message: string, code?: string) {
    super(message)
    this.name = 'EngineError'
    this.code = code
  }
}

export type EngineRunOptions = {
  interactive?: boolean
  background?: boolean
  signal?: AbortSignal
  /** Keep only the newest waiting request for this caller. Active work is unchanged. */
  latestKey?: object | string | symbol
}

export type EngineRunner = <T extends EngineRequest>(request: T, options?: EngineRunOptions) => Promise<EngineResult<T>>

type PendingRequest = {
  request: EngineRequest
  latestKey?: EngineRunOptions['latestKey']
  resolve: (value: unknown) => void
  reject: (error: Error) => void
  cleanup: () => void
}

type EngineConnection = {
  worker?: Worker
  active?: number
  pending: Map<number, PendingRequest>
  owned?: boolean
  closed?: Error
  prepared?: boolean
}

function isEngineResponse(value: unknown): value is EngineResponse {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
    !Number.isSafeInteger((value as { id?: unknown }).id)) return false
  const response = value as Record<string, unknown>
  if (Object.hasOwn(response, 'error')) {
    return typeof response.error === 'string' &&
      (response.code === undefined || typeof response.code === 'string') && !Object.hasOwn(response, 'value')
  }
  return Object.hasOwn(response, 'value')
}

const candidateEngine: EngineConnection = { pending: new Map() }
const metadataEngine: EngineConnection = { pending: new Map() }
const playEngine: EngineConnection = { pending: new Map() }
const generationEngine: EngineConnection = { pending: new Map() }
const historyEngine: EngineConnection = { pending: new Map() }
const techniqueEngine: EngineConnection = { pending: new Map() }
const techniqueDetailEngine: EngineConnection = { pending: new Map() }
let requestId = 0
let generationId = 0

function connect(connection: EngineConnection) {
  const { pending } = connection
  const instance = new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' })
  instance.onmessage = ({ data }: MessageEvent<EngineResponse>) => {
    if (connection.worker !== instance) return
    if (!isEngineResponse(data)) {
      closeConnection(connection, new Error('The Sudoku engine returned an invalid response. Try again.'))
      return
    }
    if (connection.active !== data.id) return
    const request = pending.get(data.id)
    connection.active = undefined
    pending.delete(data.id)
    if (request) {
      request.cleanup()
      if ('error' in data) request.reject(new EngineError(data.error, data.code))
      else request.resolve(data.value)
    }
    dispatchNext(connection)
  }
  instance.onerror = () => {
    if (connection.worker === instance) closeConnection(connection, new Error('The Sudoku engine could not start. Try again.'))
  }
  instance.onmessageerror = () => {
    if (connection.worker === instance) closeConnection(connection, new Error('The Sudoku engine response could not be read. Try again.'))
  }
  return instance
}

function closeConnection(connection: EngineConnection, error: Error) {
  connection.worker?.terminate()
  connection.worker = undefined
  connection.active = undefined
  for (const request of connection.pending.values()) {
    request.cleanup()
    request.reject(error)
  }
  connection.pending.clear()
}

function connectionFor(request: EngineRequest, options: EngineRunOptions) {
  // Candidates must not queue behind a rating, hint search, or full solve.
  if (request.type === 'notes' || request.type === 'solve-singles' ||
    ('operation' in request && (request.operation === 'candidates' || request.operation === 'solve-singles')) ||
    (request.type === 'sized-variant' && request.operation === 'hints' && request.limit === 0) ||
    ('singlesOnly' in request && request.singlesOnly)) return candidateEngine
  switch (request.type) {
    case 'techniques':
    case 'capabilities':
    case 'lesson-examples':
      return metadataEngine
    case 'generate':
    case 'generate-mini':
    case 'generate-six':
    case 'generate-rectangular':
    case 'generate-jigsaw':
    case 'generate-algebraic':
    case 'generate-constrained':
    case 'generate-targeted':
    case 'generate-from-pool':
    case 'generate-variant':
    case 'generate-practice-example':
    case 'generation-start':
    case 'generation-advance':
    case 'generation-cancel':
    case 'impossible-templates':
    case 'canonical-puzzles':
      return generationEngine
    case 'technique-count': return techniqueEngine
    case 'deductions': return options.interactive ? techniqueDetailEngine : historyEngine
    case 'classify-actions': return historyEngine
    default: return options.interactive ? techniqueDetailEngine : options.background ? historyEngine : playEngine
  }
}

export function runEngine<T extends EngineRequest>(request: T, options: EngineRunOptions = {}): Promise<EngineResult<T>> {
  return sendRequest(connectionFor(request, options), request, options)
}

let idleGenerationConnection: EngineConnection | undefined

/** Give a search exclusive use of a worker so cancellation can stop active Wasm. */
export async function withGenerationWorker<Result>(
  signal: AbortSignal,
  search: (run: <T extends EngineRequest>(request: T) => Promise<EngineResult<T>>) => Promise<Result>,
): Promise<Result> {
  signal.throwIfAborted()
  const connection: EngineConnection = idleGenerationConnection ?? { pending: new Map() }
  idleGenerationConnection = undefined
  let cancel!: () => void
  const cancelled = new Promise<never>((_, reject) => {
    cancel = () => {
      closeConnection(connection, signal.reason)
      reject(signal.reason)
    }
  })
  signal.addEventListener('abort', cancel, { once: true })
  try {
    const result = await Promise.race([search(request => {
      signal.throwIfAborted()
      return sendRequest(connection, request)
    }), cancelled])
    signal.throwIfAborted()
    return result
  } finally {
    signal.removeEventListener('abort', cancel)
    if (connection.worker) {
      if (!connection.pending.size && !idleGenerationConnection) idleGenerationConnection = connection
      else closeConnection(connection, new DOMException('Generation worker closed.', 'AbortError'))
    }
  }
}

/** Own a worker for a cancelable workflow. Keep paged hint calls in the same session. */
export function createEngineSession({ prepared = false }: { prepared?: boolean } = {}) {
  const connection: EngineConnection = { pending: new Map(), owned: true, prepared }
  const run: EngineRunner = (request, options) => sendRequest(connection, request, options)
  return {
    run,
    close() {
      connection.closed ??= new DOMException('Engine session closed.', 'AbortError')
      closeConnection(connection, connection.closed)
    },
  }
}

export type EngineSession = ReturnType<typeof createEngineSession>

// Each visible board owns its synchronous Wasm work. Closing it interrupts even
// an in-flight forcing search without cancelling another board or action history.
let idleCountConnection: EngineConnection | undefined

export function createCountWorker(values: string, eliminations: readonly number[] | undefined,
  position?: VariantPosition, visibility?: VariantVisibility, techniqueOrder?: readonly string[],
) {
  let connection: EngineConnection | undefined
  let batch: Promise<TechniqueCounts> | undefined

  function acquire() {
    if (!connection) {
      connection = idleCountConnection ?? { pending: new Map() }
      idleCountConnection = undefined
    }
    return connection
  }

  function countVariant(position: VariantPosition, order: readonly string[]) {
    return sendRequest(acquire(), { type: 'variant-technique-counts', position: { ...position, eliminations },
      ...(visibility && { visibility }), techniqueOrder: order })
  }

  function countBatch() {
    batch ??= (position ? countVariant(position, techniqueOrder ?? [])
      : sendRequest(acquire(), { type: 'classic-single-counts', values, eliminations })).catch(error => {
      batch = undefined
      throw error
    })
    return batch
  }

  return {
    countBatch,
    count(technique: string) {
      if (!position) return sendRequest(acquire(), {
        type: 'technique-count', values, eliminations, technique,
        ...(techniqueOrder && { techniqueOrder }),
      })
      const counts = techniqueOrder?.includes(technique) ? countBatch() : countVariant(position, [...(techniqueOrder ?? []), technique])
      return counts.then(results => results[technique]?.count ?? 0)
    },
    close() {
      if (!connection) return
      if (!connection.pending.size && !idleCountConnection) idleCountConnection = connection
      else closeConnection(connection, new DOMException('Technique scan closed.', 'AbortError'))
      connection = undefined
    },
  }
}

function dispatchNext(connection: EngineConnection) {
  if (connection.active !== undefined || connection.closed) return
  const next = connection.pending.entries().next().value
  if (!next) return
  const [id, pending] = next
  try {
    connection.worker ??= connect(connection)
    connection.active = id
    connection.worker.postMessage({ id, request: omitPresentationMetadata(pending.request) })
  } catch (error) {
    closeConnection(connection, error instanceof Error ? error : new Error(String(error)))
  }
}

// Presentation-only import metadata is retained by the app but must not be
// sent to the strict Rust puzzle schema.
function omitPresentationMetadata(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(omitPresentationMetadata)
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(Object.entries(value)
    .filter(([key]) => key !== 'showSum')
    .map(([key, nested]) => [key, omitPresentationMetadata(nested)]))
}

function sendRequest<T extends EngineRequest>(connection: EngineConnection, request: T, { signal, latestKey }: EngineRunOptions = {}): Promise<EngineResult<T>> {
  return new Promise((resolve, reject) => {
    if (connection.closed || signal?.aborted) {
      reject(connection.closed ?? new DOMException('Engine request cancelled.', 'AbortError'))
      return
    }
    if (latestKey !== undefined) {
      for (const [id, pending] of connection.pending) {
        if (id === connection.active || pending.latestKey !== latestKey) continue
        pending.cleanup()
        pending.reject(new DOMException('Engine request superseded.', 'AbortError'))
        connection.pending.delete(id)
      }
    }
    const id = ++requestId
    const abort = () => {
      const error = new DOMException('Engine request cancelled.', 'AbortError')
      if (connection.owned && connection.active === id) {
        // Wasm is synchronous: only terminating its owned worker can interrupt it.
        connection.closed = error
        closeConnection(connection, error)
        return
      }
      const pending = connection.pending.get(id)
      if (!pending) return
      pending.cleanup()
      pending.reject(error)
      connection.pending.delete(id)
      // An active shared request still occupies the worker until its response.
      dispatchNext(connection)
    }
    connection.pending.set(id, {
      request: connection.prepared ? request : withHintPreferences(withSolverProfile(request)), latestKey,
      resolve: (value) => resolve(value as EngineResult<T>), reject,
      cleanup: () => signal?.removeEventListener('abort', abort),
    })
    signal?.addEventListener('abort', abort, { once: true })
    dispatchNext(connection)
  })
}

/** Run a targeted search with an attempt count and an interruptible owned worker. */
export async function runGeneration<T extends GenerationRequest>(
  request: T,
  { signal, onProgress }: { signal?: AbortSignal; onProgress?: (attempts: number) => void } = {},
): Promise<GenerationOutcome<EngineResult<T>>> {
  if (signal?.aborted) return { status: 'cancelled', attempts: 0 }
  const session = createEngineSession()
  const job = ++generationId
  let current: GenerationProgress<Generated> | undefined
  try {
    current = await session.run({ type: 'generation-start', job, request }, { signal })
    while (current.status === 'pending') {
      const previous = current.attempts
      current = signal?.aborted
        ? await session.run({ type: 'generation-cancel', job })
        : await session.run({ type: 'generation-advance', job }, { signal })
      if (current.attempts > previous) onProgress?.(current.attempts)
    }
    if (signal?.aborted) return { status: 'cancelled', attempts: current.attempts }
    return current as GenerationOutcome<EngineResult<T>>
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') return { status: 'cancelled', attempts: current?.attempts ?? 0 }
    if (!current && error instanceof EngineError && error.code && error.code !== 'generation-active') {
      return { status: 'invalid', attempts: 0, code: error.code, message: error.message }
    }
    throw error
  } finally {
    if (current?.status === 'pending') {
      await session.run({ type: 'generation-cancel', job }).catch(() => {})
    }
    session.close()
  }
}


