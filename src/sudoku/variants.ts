import { validLetteredQuadruples } from './lettered-quadruples.ts'
import { insideGridColumns, validInsideGridRows } from './inside-grid.ts'
import { isHexColor } from './imported-colors.ts'
import { isFogDefinition, FOG_RULE, type FogDefinition } from './fog.ts'
import { DIFFICULTY_OPTIONS, currentDifficulty, difficultyOptionLabel, type DifficultyPreference } from './difficulty.ts'
import type { Difficulty, PillDigitSource, SizedConstraintRule, VariantClueLayout, VariantHouse, VariantPuzzle, VariantRule } from './engine.ts'
import { validKillerNonogramRule } from './killer-nonogram.ts'
import { lineGroupMask } from './line-groups.ts'
import { lineSkipsCells } from './line-geometry.ts'
import { regionSumParts } from './region-sum.ts'
import { validOutsideRay, outsideClueLabel } from './outside-clues.ts'
import { cloneLayout } from './clone.ts'
import { connectedGridCells, gridDiagonalCells, kropkiDigitExclusions } from './grid.ts'
import { kropkiCompletenessPairs } from './kropki-houses.ts'

export const VARIANTS = {
  classic: {
    name: 'Classic',
    rule: 'Fill each row, column, and box with the digits 1–9 once each.',
  },
  'killer-cages': {
    name: 'Killer',
    rule: 'Digits in each dashed cage must add to the small total in its corner. Digits cannot repeat in a cage.',
  },
  windoku: {
    name: 'Windoku',
    rule: 'Each of the four shaded 3 × 3 regions must also contain the digits 1–9 once each.',
  },
  diagonal: {
    name: 'Diagonal',
    rule: 'Each of the two marked diagonals must also contain the digits 1–9 once each.',
  },
  jigsaw: {
    name: 'Jigsaw',
    rule: 'Fill each row, column, and outlined region with the digits 1–9 once each.',
  },
  'anti-knight': {
    name: 'Anti-Knight',
    rule: 'Cells a chess knight’s move apart cannot share a digit. A knight moves two cells in one direction and one cell across.',
  },
  'anti-king': {
    name: 'Anti-King',
    rule: 'Cells touching at a corner cannot share a digit. Check cells one row and one column apart, including across box or region borders.',
  },
  'non-consecutive': {
    name: 'Non-Consecutive',
    rule: 'Cells sharing an edge cannot contain consecutive digits. Diagonal neighbors are unrestricted by this rule, and 1 and 9 are not consecutive.',
  },
  whispers: {
    name: 'Whispers',
    rule: 'Digits in neighboring cells along a line must differ by at least the line’s minimum. German Whispers uses a minimum of 5; Dutch Whispers uses 4.',
  },
  'global-entropy': {
    name: 'Global Entropy',
    rule: 'Every 2 × 2 area contains a low digit (1–3), a medium digit (4–6) and a high digit (7–9). This includes areas across box or region borders. One group appears twice. Equal digits can repeat diagonally if all other puzzle rules allow it.',
  },
  entropic: {
    name: 'Entropic Lines',
    rule: 'Each three successive positions on an Entropic line contain one low digit (1–3), one medium digit (4–6) and one high digit (7–9). The groups repeat every three positions. Two-cell lines use different groups. Touching paths stay independent.',
  },
  modular: {
    name: 'Modular Lines',
    rule: 'Each three successive positions on a Modular line contain one digit from {1, 4, 7}, one from {2, 5, 8} and one from {3, 6, 9}. These groups have different remainders when divided by 3. The groups repeat every three positions. Two-cell lines use different groups. Touching paths stay independent. Digits may repeat if all other puzzle rules allow it.',
  },
  renban: {
    name: 'Renban',
    rule: 'Each Renban line contains a set of consecutive digits in any order, without repetition. Connected branches of one clue form one set. Overlapping clues stay independent.',
  },
  inequality: {
    name: 'Inequality',
    rule: 'The pointed end of each inequality sign faces the smaller digit. The open end faces the larger digit. A connecting line identifies the two cells when they are farther apart.',
  },
  palindrome: {
    name: 'Palindrome',
    rule: 'Each Palindrome line reads the same in both directions. Cells at matching distances from its ends contain the same digit. The middle cell of an odd-length line has no matching partner.',
  },
  parity: {
    name: 'Odd/Even',
    rule: 'Cells with a circle contain an odd digit (1, 3, 5, 7, or 9). Cells with a square contain an even digit (2, 4, 6, or 8). Unmarked cells allow either.',
  },
  between: {
    name: 'Between Lines',
    rule: 'The digits inside each Between line must lie strictly between the digits in its two circles. The smaller endpoint can be at either end. Interior digits can repeat if the other puzzle rules allow it. Touching lines stay independent.',
  },
  'region-sum': {
    name: 'Region Sum Lines',
    rule: 'Each blue line has parts with the same total of values. Region borders divide the line unless its listed groups say otherwise. Different lines can have different totals.',
  },
  'little-killer': {
    name: 'Little Killer',
    rule: 'Digits along each indicated diagonal must add to its outside total. Follow the arrow through the whole diagonal. Digits may repeat along a diagonal if the other puzzle rules allow it.',
  },
  sandwich: {
    name: 'Sandwich',
    rule: 'An outside clue gives the sum of the digits strictly between 1 and 9 in its row or column. Do not include 1 or 9 in the total. A zero means 1 and 9 are next to each other. Unmarked rows and columns have no Sandwich total.',
  },
  'x-sum': {
    name: 'X-Sums',
    rule: 'An outside clue gives the sum of the first X digits in its direction. The first digit is X and counts toward the sum. For example, a first digit of 3 means the first three cells add to the clue. Unmarked directions have no X-Sum total.',
  },
  skyscrapers: {
    name: 'Skyscrapers',
    rule: 'Each digit is the height of a building. An outside clue counts the buildings visible from that direction. Count the first building and each new tallest building; taller buildings hide shorter ones behind them. Unmarked directions have no visibility clue.',
  },
  clone: {
    name: 'Clone',
    rule: 'Cells with the same Clone letter must contain the same digit. Different letters can contain the same digit if the other puzzle rules allow it.',
  },
  thermometer: {
    name: 'Thermometer',
    rule: 'Digits must increase along each thermometer from the bulb to the tip.',
  },
  arrow: {
    name: 'Arrow',
    rule: 'The digits along each arrow must add to the digit in its circle.',
  },
  kropki: {
    name: 'Kropki',
    rule: 'Digits separated by a white dot are consecutive. Across a black dot, one digit is double the other. Unmarked pairs have no extra rule.',
  },
  xv: {
    name: 'XV',
    rule: 'Digits joined by a V sum to 5. Digits joined by an X sum to 10. Unmarked pairs can have any sum unless a negative rule is stated.',
  },
  'adjacent-total': {
    name: 'Two-cell sums',
    rule: 'Digits joined by a Roman numeral have that total. For example, XV means 15. Unmarked pairs can have any total unless a negative V or X rule is stated.',
  },
  quadruple: {
    name: 'Quadruple',
    rule: 'Each digit printed in a circle must appear in the four surrounding cells. A repeated printed digit needs that many separate cells.',
  },
} as const

export const PUZZLE_VARIANTS = {
  ...VARIANTS,
  kurodoko: {
    name: 'Kurodoko',
    rule: 'Marked clue digits count visible light cells in four directions, including the clue cell; dark cells block sight. Dark cells cannot share an edge, and all light cells must form one connected area.',
  },
  'colored-groups': {
    name: 'Colored Groups',
    rule: 'Use two colors, with every occurrence of a digit sharing one color. Orthogonally connected cells of one color form a group. Each circled digit equals the size of its group.',
  },
  'same-parity-line': {
    name: 'Same-Parity Lines',
    rule: 'All digits along each Same-Parity Line are odd or all are even. Each line chooses either parity, and different lines choose independently.',
  },
  'parity-line': {
    name: 'Alternating-Parity Lines',
    rule: 'Digits on each Alternating-Parity Line switch between odd and even in neighboring cells. Either end may start with either parity.',
  },
  'pill-arrow': {
    name: 'Pill Arrows',
    rule: 'The arrow digits add to the number in the pill, read from hundreds to ones or tens to ones.',
  },
  'numbered-room': {
    name: 'Numbered Rooms',
    rule: 'The digit in the first cell from an outside clue selects a position in that row or column. The selected cell must match the outside clue.',
  },
  'numbered-room-pill-arrow': {
    name: 'Numbered Room Pill Arrows',
    rule: 'Each pill digit comes from a cell or a Numbered Room. The arrow shaft digits add to the number in the pill, read from left to right or top to bottom.',
  },
  'average-arrow': {
    name: 'Average Arrow',
    rule: 'The digit in each circle equals the average of the digits along its arrow.',
  },
  'product-arrow': {
    name: 'Product Arrows',
    rule: 'The digits along each arrow multiply to the digit in its circle. Digits may repeat if the other puzzle rules allow it.',
  },
  lockout: {
    name: 'Lockout Lines',
    rule: 'The two diamonds differ by at least 4. Every interior digit is smaller than both diamonds or larger than both.',
  },
  'slow-thermometer': {
    name: 'Slow Thermometer',
    rule: 'Digits along each Slow Thermometer may stay the same or increase from the bulb to the tip.',
  },
  'alternative-cages': {
    name: 'Alternative Cages',
    rule: 'Digits in each outlined cage do not repeat and add to either printed total.',
  },
  'row-indexer': {
    name: 'Row Indexer',
    rule: 'The digit in each blue cell gives the row where the digit matching that cell’s row appears in the same column.',
  },
  elevator: {
    name: 'Elevators',
    rule: 'Each gray rectangle marks a cell whose digit equals the number of digits visible in that column when looking up from the bottom. A larger digit hides every smaller digit behind it. Digits in the gray cells do not repeat.',
  },
  'border-sum': {
    name: 'Border Sum',
    rule: 'Each outside clue is the sum of the three nearest digits in its row or column.',
  },
  'fast-thermometer': {
    name: 'Fast Thermometer',
    rule: 'Digits along each Fast Thermometer increase from the bulb to the tip by at least the stated minimum at every step.',
  },
  'bulbless-thermometer': {
    name: 'Bulbless Thermometer',
    rule: 'Digits along each Bulbless Thermometer strictly increase or decrease from one end to the other.',
  },
} as const

export function isQuadrupleRule(rule: VariantRule | undefined): rule is Extract<VariantRule, { type: 'quadruple' | 'quadruple-sum' }> {
  return rule?.type === 'quadruple' || rule?.type === 'quadruple-sum'
}

export const QUADRUPLE_SUM_RULE = 'The largest digit around a Quad-Arrows circle equals the sum of the other three.'

export function quadrupleCells(topLeft: number, size = 9): readonly [number, number, number, number] {
  return [topLeft, topLeft + 1, topLeft + size, topLeft + size + 1]
}

export const WINDOKU_REGIONS = [10, 14, 46, 50].map((start) =>
  Array.from({ length: 9 }, (_, index) => start + Math.floor(index / 3) * 9 + index % 3))

export function variantHouseFillCells(rule: VariantRule): readonly number[] {
  if (rule.type === 'diagonal') return gridDiagonalCells(9, rule.diagonal)
  if (rule.type === 'extra-house' && WINDOKU_REGIONS.some(region =>
    region.length === rule.cells.length && region.every(cell => rule.cells.includes(cell)))) return rule.cells
  return []
}

export type VariantId = keyof typeof VARIANTS
export type PlayableVariant = Exclude<VariantId, 'classic'>
export type PuzzleVariantId = keyof typeof PUZZLE_VARIANTS | 'mixed'
export type VariantGame = { id: Exclude<PuzzleVariantId, 'classic'>; puzzle: VariantPuzzle; solution: string; fog?: FogDefinition; author?: string }

/** Variant rules that automatic solving tools can include. Empty selections use classic Sudoku rules. */
export const VARIANT_TOOL_OPTIONS = [
  { id: 'killer-cages', label: 'Killer cages' },
  { id: 'windoku', label: 'Windoku regions' },
  { id: 'extra-regions', label: 'Other extra regions' },
  { id: 'diagonal', label: 'Diagonal' },
  { id: 'jigsaw', label: 'Jigsaw regions' },
  { id: 'latin-square', label: 'Latin Square' },
  { id: 'inside-grid', label: 'Inside Grid' },
  { id: 'anti-knight', label: 'Anti-Knight' },
  { id: 'anti-king', label: 'Anti-King' },
  { id: 'non-consecutive', label: 'Non-Consecutive' },
  { id: 'thermometer', label: 'Thermometer' },
  { id: 'slow-thermometer', label: 'Slow Thermometer' },
  { id: 'fast-thermometer', label: 'Fast Thermometer' },
  { id: 'bulbless-thermometer', label: 'Bulbless Thermometer' },
  { id: 'arrow', label: 'Arrow' },
  { id: 'average-arrow', label: 'Average Arrow' },
  { id: 'product-arrow', label: 'Product Arrows' },
  { id: 'pill-arrow', label: 'Pill Arrows' },
  { id: 'kropki', label: 'Kropki' },
  { id: 'numbered-dots', label: 'Numbered dots' },
  { id: 'xv', label: 'XV' },
  { id: 'adjacent-total', label: 'Two-cell sums' },
  { id: 'whispers', label: 'Whispers' },
  { id: 'same-parity-line', label: 'Same-Parity Lines' },
  { id: 'parity-line', label: 'Alternating-Parity Lines' },
  { id: 'between', label: 'Between Lines' },
  { id: 'lockout', label: 'Lockout Lines' },
  { id: 'consecutive-run', label: 'Consecutive Lines' },
  { id: 'entropic', label: 'Entropic Lines' },
  { id: 'modular', label: 'Modular Lines' },
  { id: 'ambiguous-lines', label: 'Ambiguous Lines' },
  { id: 'palindrome', label: 'Palindrome' },
  { id: 'renban', label: 'Renban' },
  { id: 'region-sum', label: 'Region Sum Lines' },
  { id: 'inequality', label: 'Inequality' },
  { id: 'minimum-maximum', label: 'Minimum and Maximum' },
  { id: 'parity', label: 'Odd/Even' },
  { id: 'digit-restriction', label: 'Digit restrictions' },
  { id: 'distinct-cells', label: 'Different digits' },
  { id: 'clone', label: 'Clone' },
  { id: 'quadruple', label: 'Quadruple' },
  { id: 'quadruple-sum', label: 'Quad-Arrows' },
  { id: 'lettered-quadruples', label: 'Lettered Quadruples' },
  { id: 'global-entropy', label: 'Global Entropy' },
  { id: 'sandwich', label: 'Sandwich' },
  { id: 'border-sum', label: 'Border Sum' },
  { id: 'x-sum', label: 'X-Sums' },
  { id: 'little-killer', label: 'Little Killer' },
  { id: 'skyscrapers', label: 'Skyscrapers' },
  { id: 'elevator', label: 'Elevators' },
  { id: 'alternative-cages', label: 'Alternative cages' },
  { id: 'row-indexer', label: 'Row Indexer' },
  { id: 'kurodoko', label: 'Kurodoko shading' },
  { id: 'colored-groups', label: 'Colored Groups' },
] as const
export type VariantToolId = typeof VARIANT_TOOL_OPTIONS[number]['id']
const variantToolIds = new Set<string>(VARIANT_TOOL_OPTIONS.map(({ id }) => id))
export function isVariantToolId(value: unknown): value is VariantToolId {
  return typeof value === 'string' && variantToolIds.has(value)
}

function toolForRule(rule: VariantRule): VariantToolId | null {
  if (rule.type === 'extra-house') {
    return WINDOKU_REGIONS.some(region => region.length === rule.cells.length && region.every(cell => rule.cells.includes(cell)))
      ? 'windoku' : 'extra-regions'
  }
  if (rule.type === 'inside-grid') return 'inside-grid'
  if (rule.type === 'minimum' || rule.type === 'maximum') return 'minimum-maximum'
  if (rule.type === 'labeled-dots') return 'numbered-dots'
  if (rule.type === 'terrain-sandwich' || rule.type === 'sandwich-region') return 'sandwich'
  return variantToolIds.has(rule.type) ? rule.type as VariantToolId : null
}

/** Keep classic Sudoku rules and only the selected variant rules. */
export function puzzleForVariantTools(puzzle: VariantPuzzle, enabled: readonly VariantToolId[] = []): VariantPuzzle {
  const selected = new Set(enabled)
  const rules = (puzzle.rules ?? []).filter(rule => {
    const tool = toolForRule(rule)
    return tool !== null && selected.has(tool)
  })
  let regions: VariantPuzzle['regions']
  if (puzzle.regions?.type === 'jigsaw') {
    if (selected.has('jigsaw')) regions = puzzle.regions
  } else if (puzzle.regions?.type === 'partial') {
    if (selected.has('latin-square')) regions = puzzle.regions
    else if (selected.has('extra-regions')) rules.push(...puzzle.regions.regions.map(cells => ({ type: 'extra-house' as const, cells })))
  }
  const { regions: _regions, ...base } = puzzle
  return { ...base, ...(regions ? { regions } : {}), rules }
}

export function isVariantId(value: unknown): value is VariantId {
  return typeof value === 'string' && Object.hasOwn(VARIANTS, value)
}

export function isPuzzleVariantId(value: unknown): value is PuzzleVariantId {
  return value === 'mixed' || typeof value === 'string' && Object.hasOwn(PUZZLE_VARIANTS, value)
}

/** Return a recipe only for variants with calibrated generation support. */
export function generationVariant(variant?: Pick<VariantGame, 'id'>): PlayableVariant | undefined {
  return variant && isVariantId(variant.id) ? variant.id : undefined
}

export function variantDifficulties(_variant?: VariantId): readonly DifficultyPreference[] {
  return DIFFICULTY_OPTIONS
}

export function variantDifficulty(variant: VariantId | undefined, preference: Difficulty): Difficulty
export function variantDifficulty(variant: VariantId | undefined, preference: DifficultyPreference): DifficultyPreference
export function variantDifficulty(_variant: VariantId | undefined, preference: DifficultyPreference): DifficultyPreference {
  return preference === 'auto' ? 'auto' : currentDifficulty(preference)
}

export function variantDifficultyLabel(variant: VariantId | undefined, preference: DifficultyPreference, recommended: Difficulty) {
  return difficultyOptionLabel(preference, variantDifficulty(variant, recommended) as Difficulty)
}

const cells = Array.from({ length: 9 }, (_, i) => i)
const mainDiagonal = cells.map((i) => i * 10)
const antiDiagonal = cells.map((i) => i * 8 + 8)
const activeRenbanCellsCache = new WeakMap<object, readonly number[]>()

export function activeRenbanCells(rule: Extract<VariantRule, { type: 'renban' }>): readonly number[] {
  if (!rule.ignoredCells?.length) return rule.cells
  const cached = activeRenbanCellsCache.get(rule)
  if (cached) return cached
  const ignored = new Set(rule.ignoredCells)
  const active = rule.cells.filter(cell => !ignored.has(cell))
  activeRenbanCellsCache.set(rule, active)
  return active
}

export function hasAuthoredRegions(regions: VariantPuzzle['regions']): regions is Extract<VariantPuzzle['regions'], { type: 'jigsaw' | 'partial' }> {
  return regions?.type === 'jigsaw' || regions?.type === 'partial'
}

export function regionMembership(regions: readonly (readonly number[])[]) {
  const membership = new Array<number>(81)
  regions.forEach((region, index) => region.forEach((cell) => { membership[cell] = index }))
  return membership
}

export function variantHouseCells(house: VariantHouse, puzzle: VariantPuzzle): readonly number[] {
  if ('row' in house) return cells.map((i) => house.row * 9 + i)
  if ('column' in house) return cells.map((i) => i * 9 + house.column)
  if ('diagonal' in house) return house.diagonal === 'main' ? mainDiagonal : antiDiagonal
  if ('extra' in house) {
    const rule = puzzle.rules?.[house.extra]
    return rule?.type === 'extra-house' ? rule.cells : []
  }
  if (hasAuthoredRegions(puzzle.regions)) return puzzle.regions.regions[house.region] ?? []
  const top = Math.floor(house.region / 3) * 27 + (house.region % 3) * 3
  return cells.map((i) => top + Math.floor(i / 3) * 9 + i % 3)
}

function disjointGroupPosition(rule: VariantRule): number | undefined {
  if (rule.type !== 'extra-house' || rule.cells.length !== 9 || new Set(rule.cells).size !== 9) return
  const position = (cell: number) => Math.floor(cell / 9) % 3 * 3 + cell % 3
  const offset = position(rule.cells[0])
  if (rule.cells.every(cell => Number.isInteger(cell) && cell >= 0 && cell < 81 && position(cell) === offset)) return offset
}

export const DISJOINT_GROUPS_RULE = 'Disjoint Groups: cells in the same relative position within each of the nine 3 × 3 blocks also contain the digits 1–9 once each.'

/** Recognize the complete layout without changing its nine typed house rules. */
export function disjointGroupRuleIndices(rules: readonly VariantRule[]): ReadonlySet<number> {
  const groups = rules.flatMap((rule, index) => {
    const position = disjointGroupPosition(rule)
    return position === undefined ? [] : [{ index, position }]
  })
  return new Set(new Set(groups.map(group => group.position)).size === 9 ? groups.map(group => group.index) : [])
}

export function extraRegionName(rules: readonly VariantRule[], index: number): string {
  if (rules[index]?.type !== 'extra-house') return 'extra region'
  const position = disjointGroupPosition(rules[index])
  if (position !== undefined) return `disjoint group at row ${Math.floor(position / 3) + 1}, column ${position % 3 + 1} within each 3 × 3 block`
  return `extra region ${rules.slice(0, index + 1).filter(rule => rule.type === 'extra-house').length}`
}

export function variantHouseName(house: VariantHouse, puzzle: VariantPuzzle) {
  if ('row' in house) return `row ${house.row + 1}`
  if ('column' in house) return `column ${house.column + 1}`
  if ('diagonal' in house) return house.diagonal === 'main' ? 'top-left to bottom-right diagonal' : 'top-right to bottom-left diagonal'
  if ('region' in house) return `${hasAuthoredRegions(puzzle.regions) ? 'region' : 'box'} ${house.region + 1}`
  return extraRegionName(puzzle.rules ?? [], house.extra)
}

/** Candidate masks for logical deductions, before repeating lines or Renbans. */
export function variantLogicalMasks(puzzle: VariantPuzzle, values: string, eliminations?: readonly number[]) {
  const masks = [...values].map((digit, cell) => digit === '0' ? 511 & ~(eliminations?.[cell] ?? 0) : 0)
  const houses: VariantHouse[] = cells.flatMap(i => [{ row: i }, { column: i }])
  const regionCount = hasAuthoredRegions(puzzle.regions) ? puzzle.regions.regions.length : 9
  for (let i = 0; i < regionCount; i++) houses.push({ region: i })
  for (const [index, rule] of (puzzle.rules ?? []).entries()) {
    if (rule.type === 'diagonal') houses.push({ diagonal: rule.diagonal })
    if (rule.type === 'extra-house') houses.push({ extra: index })
  }
  for (const house of houses) {
    const indices = variantHouseCells(house, puzzle)
    let used = 0
    for (const cell of indices) {
      if (values[cell] !== '0') used |= 1 << (Number(values[cell]) - 1)
    }
    for (const cell of indices) masks[cell] &= ~used
  }
  return masks
}

export function variantHouseMasks(puzzle: VariantPuzzle, values: string, eliminations?: readonly number[]) {
  const masks = variantLogicalMasks(puzzle, values, eliminations)
  for (const rule of puzzle.rules ?? []) {
    if (rule.type === 'inside-grid') {
      for (const line of [...rule.rows, ...insideGridColumns(rule.rows)]) {
        const used = line.reduce((mask, cell) => mask | (values[cell] === '0' ? 0 : 1 << (Number(values[cell]) - 1)), 0)
        for (const cell of line) masks[cell] &= ~used
      }
    }
    if (rule.type === 'entropic' || rule.type === 'modular') {
      for (const [i, from] of rule.cells.entries()) if (values[from] !== '0') {
        for (const [j, to] of rule.cells.entries()) if (i % 3 !== j % 3) masks[to] &= ~(1 << (Number(values[from]) - 1))
      }
    }
    if (rule.type === 'renban') {
      const active = activeRenbanCells(rule)
      const used = active.reduce((mask, cell) => mask | (values[cell] === '0' ? 0 : 1 << (Number(values[cell]) - 1)), 0)
      for (const cell of active) masks[cell] &= ~used
    }
  }
  return masks
}

export function variantPeers(puzzle: VariantPuzzle | undefined, a: number, b: number): boolean {
  if (!puzzle || a === b) return false
  return (puzzle.rules ?? []).some((rule) => {
    if (rule.type === 'inequality') return a === rule.less && b === rule.greater || a === rule.greater && b === rule.less
    if (rule.type === 'diagonal') {
      const line = rule.diagonal === 'main' ? mainDiagonal : antiDiagonal
      return line.includes(a) && line.includes(b)
    }
    if (rule.type === 'anti-knight') {
      const rows = Math.abs(Math.floor(a / 9) - Math.floor(b / 9))
      const columns = Math.abs(a % 9 - b % 9)
      return rows * columns === 2
    }
    if (rule.type === 'anti-king') {
      return Math.abs(Math.floor(a / 9) - Math.floor(b / 9)) === 1 && Math.abs(a % 9 - b % 9) === 1
    }
    if (rule.type === 'killer-cages') return rule.cages.some(({ cells, ignoredCells = [] }) =>
      !ignoredCells.includes(a) && !ignoredCells.includes(b) && cells.includes(a) && cells.includes(b))
    if (rule.type === 'alternative-cages') return rule.cages.some(({ cells }) => cells.includes(a) && cells.includes(b))
    if (rule.type === 'extra-house' || rule.type === 'distinct-cells') return rule.cells.includes(a) && rule.cells.includes(b)
    if (rule.type === 'inside-grid') {
      const row = rule.rows.find(row => row.includes(a))
      return row !== undefined && (row.includes(b) || rule.rows.some(other => other[row.indexOf(a)] === b))
    }
    if (rule.type === 'whispers') return rule.cells.some((cell, i) => i > 0 &&
      (cell === a && rule.cells[i - 1] === b || cell === b && rule.cells[i - 1] === a))
    if (rule.type === 'parity-line') return rule.cells.some((cell, i) => i > 0 &&
      (cell === a && rule.cells[i - 1] === b || cell === b && rule.cells[i - 1] === a))
    if (rule.type === 'entropic' || rule.type === 'modular') return rule.cells.includes(a) && rule.cells.includes(b) && rule.cells.indexOf(a) % 3 !== rule.cells.indexOf(b) % 3
    if ((rule.type === 'between' || rule.type === 'lockout') && rule.cells.includes(a) && rule.cells.includes(b)) {
      const ends = [rule.cells[0], rule.cells[rule.cells.length - 1]]
      return ends.includes(a) || ends.includes(b)
    }
    if (rule.type === 'renban') {
      const active = activeRenbanCells(rule)
      return active.includes(a) && active.includes(b)
    }
    if (rule.type === 'thermometer' || rule.type === 'fast-thermometer' || rule.type === 'bulbless-thermometer' || rule.type === 'consecutive-run') return rule.cells.includes(a) && rule.cells.includes(b)
    return false
  })
}

export function hasMarkedPair(pairs: readonly (readonly [number, number])[] | undefined, a: number, b: number) {
  return pairs?.some(([left, right]) => (left === a && right === b) || (left === b && right === a)) ?? false
}

export function cellsShareEdge(a: number, b: number) {
  return Math.abs(Math.floor(a / 9) - Math.floor(b / 9)) + Math.abs(a % 9 - b % 9) === 1
}

export function palindromePartner(cells: readonly number[], cell: number) {
  const index = cells.indexOf(cell)
  if (index < 0 || index === cells.length - 1 - index) return undefined
  return cells[cells.length - 1 - index]
}

const ROMAN_TOTALS = ['III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII']

/** Roman numerals used by the Coach two-cell-sum constructor. */
export function sumLabel(sum: number) {
  return ROMAN_TOTALS[sum - 3] ?? String(sum)
}

type CellExclusionRule = Extract<VariantRule, { type: 'entropic' | 'modular' | 'renban' | 'consecutive-run' | 'adjacent-total' | 'inequality' | 'palindrome' | 'whispers' | 'same-parity-line' | 'parity-line' | 'fast-thermometer' }>
type EdgeExclusionRule = Extract<VariantRule, { type: 'non-consecutive' | 'xv' | 'minimum' | 'maximum' }>
const noCellExclusions: readonly CellExclusionRule[] = []
const ODD_DIGIT_MASK = 0b101010101
const EVEN_DIGIT_MASK = 0b010101010
const exclusionIndexes = new WeakMap<readonly VariantRule[], ReturnType<typeof indexExclusions>>()

// Puzzle definitions share an immutable rule list across Play positions.
function indexExclusions(rules: readonly VariantRule[]) {
  const byCell = Array<CellExclusionRule[] | undefined>(81)
  const edgeRules: EdgeExclusionRule[] = []
  const kropki: Extract<VariantRule, { type: 'kropki' | 'kropki-completeness' | 'labeled-dots' | 'anti-kropki' }>[] = []
  let clones: ReturnType<typeof cloneLayout>['at'] | undefined
  for (const rule of rules) {
    switch (rule.type) {
      case 'kropki': case 'kropki-completeness': case 'labeled-dots': case 'anti-kropki': kropki.push(rule); continue
      case 'xv': case 'non-consecutive': case 'minimum': case 'maximum': edgeRules.push(rule); continue
      case 'clone': clones ??= cloneLayout(rules).at; continue
      case 'entropic': case 'modular': case 'renban': case 'consecutive-run': case 'adjacent-total': case 'palindrome': case 'whispers': case 'same-parity-line': case 'parity-line': case 'fast-thermometer':
      case 'inequality': {
        const cells = rule.type === 'inequality' ? [rule.less, rule.greater]
          : rule.type === 'renban' ? activeRenbanCells(rule) : new Set(rule.cells)
        for (const cell of cells) (byCell[cell] ??= []).push(rule)
      }
    }
  }
  const index = { byCell: byCell.map(local => local?.slice()), edgeRules, kropki, clones }
  exclusionIndexes.set(rules, index)
  return index
}

/** Extra pairwise exclusions beyond the same-digit peers used by the player. */
export function variantDigitExclusions(puzzle: VariantPuzzle | undefined, from: number, to: number, digit: number) {
  const rules = puzzle?.rules
  if (!rules?.length) return 0
  const { byCell, edgeRules, kropki, clones } = exclusionIndexes.get(rules) ?? indexExclusions(rules)
  let excluded = kropki.length ? kropkiDigitExclusions(kropki, from, to, digit, 9) : 0
  const clone = clones?.[from]
  if (clone && clone === clones?.[to]) excluded |= 511 & ~(1 << (digit - 1))
  let v = false, x = false, negativeV = false, negativeX = false
  for (const rule of byCell[from] ?? noCellExclusions) {
    if ((rule.type === 'entropic' || rule.type === 'modular') && rule.cells.includes(to)) {
      const samePhase = rule.cells.indexOf(from) % 3 === rule.cells.indexOf(to) % 3
      const group = lineGroupMask(rule.type, digit)
      excluded |= samePhase ? 511 & ~group : group
    }
    if (rule.type === 'renban' && activeRenbanCells(rule).includes(to)) {
      const activeLength = activeRenbanCells(rule).length
      for (let other = 1; other <= 9; other++) if (Math.abs(digit - other) >= activeLength) excluded |= 1 << (other - 1)
    }
    if (rule.type === 'consecutive-run' && rule.cells.includes(to)) {
      const gap = rule.cells.indexOf(to) - rule.cells.indexOf(from)
      if (rule.fromBulb) {
        const expected = digit + gap
        excluded |= expected >= 1 && expected <= 9 ? 511 & ~(1 << (expected - 1)) : 511
      } else {
        for (let other = 1; other <= 9; other++) if (Math.abs(digit - other) !== Math.abs(gap)) excluded |= 1 << (other - 1)
      }
    }
    if (rule.type === 'fast-thermometer' && rule.cells.includes(to)) {
      const steps = rule.cells.indexOf(to) - rule.cells.indexOf(from)
      const bound = digit + steps * rule.minStep
      for (let other = 1; other <= 9; other++) {
        if (steps > 0 ? other < bound : other > bound) excluded |= 1 << (other - 1)
      }
    }
    if (rule.type === 'adjacent-total' && (rule.cells[0] === from && rule.cells[1] === to || rule.cells[1] === from && rule.cells[0] === to)) {
      v ||= rule.sum === 5
      x ||= rule.sum === 10
      for (let other = 1; other <= 9; other++) if (digit + other !== rule.sum) excluded |= 1 << (other - 1)
    }
    if (rule.type === 'inequality' && (from === rule.less && to === rule.greater || from === rule.greater && to === rule.less)) {
      for (let other = 1; other <= 9; other++) {
        if (from === rule.less ? other <= digit : other >= digit) excluded |= 1 << (other - 1)
      }
    }
    if (rule.type === 'palindrome' && palindromePartner(rule.cells, from) === to) {
      excluded |= 511 & ~(1 << (digit - 1))
    }
    if (rule.type === 'whispers' && rule.cells.some((cell, i) => i > 0 &&
      (cell === from && rule.cells[i - 1] === to || cell === to && rule.cells[i - 1] === from))) {
      for (let other = 1; other <= 9; other++) if (Math.abs(digit - other) < rule.minDifference) excluded |= 1 << (other - 1)
    }
    if (rule.type === 'same-parity-line' && rule.cells.includes(from) && rule.cells.includes(to)) {
      excluded |= digit % 2 ? EVEN_DIGIT_MASK : ODD_DIGIT_MASK
    }
    if (rule.type === 'parity-line' && rule.cells.includes(from) && rule.cells.includes(to)) {
      const distance = Math.abs(rule.cells.indexOf(from) - rule.cells.indexOf(to))
      const sameParity = distance % 2 === 0
      excluded |= sameParity === (digit % 2 === 1) ? EVEN_DIGIT_MASK : ODD_DIGIT_MASK
    }
  }
  if (edgeRules.length && cellsShareEdge(from, to)) for (const rule of edgeRules) {
    if (rule.type === 'xv') {
      v ||= hasMarkedPair(rule.five?.pairs, from, to)
      x ||= hasMarkedPair(rule.ten?.pairs, from, to)
      negativeV ||= rule.five?.negative === true
      negativeX ||= rule.ten?.negative === true
    } else if (rule.type === 'minimum' || rule.type === 'maximum') {
      const fromMarked = rule.cells.includes(from)
      const toMarked = rule.cells.includes(to)
      if (fromMarked && toMarked && !rule.ignoreMarkedNeighbors) return 511
      if (fromMarked === toMarked) continue
      const fromIsSmaller = fromMarked === (rule.type === 'minimum')
      excluded |= fromIsSmaller ? (1 << digit) - 1 : 511 & ~((1 << (digit - 1)) - 1)
    } else if (rule.type === 'non-consecutive' && !hasMarkedPair(rule.except, from, to)) {
      excluded |= (digit > 1 ? 1 << (digit - 2) : 0) | (digit < 9 ? 1 << digit : 0)
    }
  }
  if (v || x || negativeV || negativeX) for (let other = 1; other <= 9; other++) {
    const sum = digit + other
    if (v && sum !== 5 || x && sum !== 10 ||
      !v && !x && (negativeV && sum === 5 || negativeX && sum === 10)) excluded |= 1 << (other - 1)
  }
  return excluded
}

export function nonConsecutiveDescription(puzzle: VariantPuzzle, rule: Extract<VariantRule, { type: 'non-consecutive' }>) {
  const exceptions = rule.except ?? []
  if (!exceptions.length) return PUZZLE_VARIANTS['non-consecutive'].rule
  const marked = exceptions.every(([a, b]) => puzzle.rules?.some(other =>
    other.type === 'kropki' && hasMarkedPair(other.consecutive?.pairs, a, b) ||
    other.type === 'labeled-dots' && other.relation === 'difference' &&
      other.marks.some(({ cells: [left, right] }) => left === a && right === b || left === b && right === a)))
  const reference = (cell: number) => `r${Math.floor(cell / 9) + 1}c${cell % 9 + 1}`
  const detail = marked ? 'The white-dot pairs are exempt from this rule.' :
    `These pairs are exempt: ${exceptions.map(([a, b]) => `${reference(a)} and ${reference(b)}`).join('; ')}.`
  return `${PUZZLE_VARIANTS['non-consecutive'].rule} ${detail}`
}

function validCells(list: unknown, min: number) {
  return Array.isArray(list) && list.length >= min && list.length <= 81 &&
    new Set(list).size === list.length && list.every((cell) => Number.isInteger(cell) && cell >= 0 && cell < 81)
}

function validNumberedRoom(cells: unknown): cells is readonly number[] {
  if (!Array.isArray(cells) || cells.length !== 9 || !validCells(cells, 9)) return false
  const row = Math.floor(cells[0] / 9), column = cells[0] % 9
  return cells.every((cell, index) => cell === row * 9 + index) ||
    cells.every((cell, index) => cell === row * 9 + 8 - index) ||
    cells.every((cell, index) => cell === index * 9 + column) ||
    cells.every((cell, index) => cell === (8 - index) * 9 + column)
}

function validIgnoredCells(ignored: unknown, cells: readonly number[]) {
  if (ignored === undefined) return true
  if (!validCells(ignored, 0)) return false
  const ignoredCells = ignored as number[]
  return ignoredCells.length < cells.length && ignoredCells.every(cell => cells.includes(cell))
}

function validMagicSquareCells(cells: unknown) {
  if (!validCells(cells, 9)) return false
  const indices = cells as number[]
  if (indices.length !== 9) return false
  const rows = indices.map(cell => Math.floor(cell / 9))
  const columns = indices.map(cell => cell % 9)
  const minRow = Math.min(...rows), minColumn = Math.min(...columns)
  return Math.max(...rows) - minRow === 2 && Math.max(...columns) - minColumn === 2 &&
    Array.from({ length: 3 }, (_, row) => Array.from({ length: 3 }, (_, column) =>
      (minRow + row) * 9 + minColumn + column)).flat().every(cell => indices.includes(cell))
}

function validAuthoredRegions(regions: unknown, partial: boolean): boolean {
  if (!Array.isArray(regions) || regions.length > 9 || !partial && regions.length !== 9 ||
    !regions.every((region) => validCells(region, 9) && region.length === 9) ||
    new Set(regions.flat()).size !== 9 * regions.length) return false
  return !partial || regions.every(region => connectedGridCells(region, 9))
}

const PLAYABLE_RULE_KEYS: Record<VariantRule['type'], readonly string[]> = {
  'little-killer': ['type', 'cells', 'direction', 'sum'],
  sandwich: ['type', 'cells', 'direction', 'sum'],
  'sandwich-region': ['type', 'cells', 'clues'],
  'border-sum': ['type', 'cells', 'direction', 'sum'],
  'terrain-sandwich': ['type', 'cells', 'direction', 'maximum', 'transforms'],
  'x-sum': ['type', 'cells', 'direction', 'sum'],
  skyscrapers: ['type', 'cells', 'direction', 'count'],
  elevator: ['type', 'cells', 'direction'],
  clone: ['type', 'groups'],
  copycat: ['type', 'lines'],
  minimum: ['type', 'cells', 'ignoreMarkedNeighbors'],
  maximum: ['type', 'cells', 'ignoreMarkedNeighbors'],
  inequality: ['type', 'less', 'greater'],
  parity: ['type', 'cells', 'parity'],
  'digit-restriction': ['type', 'cells', 'digits', 'shape'],
  'counting-circles': ['type', 'cells'],
  quadruple: ['type', 'topLeft', 'digits'],
  'quadruple-sum': ['type', 'topLeft', 'digits'],
  'lettered-quadruples': ['type', 'clues'],
  'global-entropy': ['type', 'groups'],
  'entropy-window-group': ['type', 'cells', 'group'],
  'digit-order': ['type', 'cells', 'digits'],
  'forbidden-entropic-connection': ['type', 'cells'],
  aqre: ['type', 'kind', 'regions', 'givenShades'],
  kurodoko: ['type', 'clueCells'],
  'colored-groups': ['type', 'clueCells'],
  'neighbor-match': ['type', 'clues'],
  'conditional-neighbor': ['type', 'triggerDigit', 'alternatives'],
  'magic-square': ['type', 'cells'],
  'unknown-cage-sums': ['type', 'cages', 'consecutivePairs'],
  'alternative-cages': ['type', 'cages'],
  'row-indexer': ['type', 'cells'],
  'distant-neighbors': ['type', 'markedCells'],
  'knight-pair-relations': ['type', 'pairs'],
  'anti-knight': ['type'],
  'anti-king': ['type'],
  'non-consecutive': ['type', 'except'],
  diagonal: ['type', 'diagonal'],
  'extra-house': ['type', 'cells'],
  'inside-grid': ['type', 'rows'],
  'consecutive-run': ['type', 'cells', 'color', 'fromBulb'],
  'distinct-cells': ['type', 'cells', 'color'],
  entropic: ['type', 'cells'],
  modular: ['type', 'cells'],
  'ambiguous-lines': ['type', 'lines'],
  whispers: ['type', 'cells', 'minDifference'],
  'same-parity-line': ['type', 'cells'],
  'parity-line': ['type', 'cells'],
  thermometer: ['type', 'cells'],
  'slow-thermometer': ['type', 'cells'],
  'fast-thermometer': ['type', 'cells', 'minStep'],
  'bulbless-thermometer': ['type', 'cells'],
  between: ['type', 'cells'],
  lockout: ['type', 'cells'],
  'region-sum': ['type', 'cells', 'groupByRegion', 'segments'],
  palindrome: ['type', 'cells', 'segments'],
  renban: ['type', 'cells', 'segments', 'ignoredCells'],
  arrow: ['type', 'circle', 'cells'],
  'double-arrow': ['type', 'ends', 'cells'],
  'average-arrow': ['type', 'circle', 'cells'],
  'product-arrow': ['type', 'circle', 'cells'],
  'pill-arrow': ['type', 'pill', 'cells', 'fromTens', 'fromHundreds'],
  'numbered-room': ['type', 'cells', 'digit'],
  'numbered-room-pill-arrow': ['type', 'pill', 'shaft'],
  'killer-cages': ['type', 'cages', 'coverGrid'],
  doublers: ['type'],
  halvers: ['type'],
  nudges: ['type'],
  'value-distinct': ['type', 'clueType', 'cells'],
  zipper: ['type', 'cells'],
  'killer-nonogram': ['type', 'rows', 'columns', 'cellValues', 'shadedCells'],
  'labeled-dots': ['type', 'relation', 'negative', 'marks'],
  kropki: ['type', 'consecutive', 'ratioTwo'],
  'kropki-completeness': ['type', 'pairs'],
  'kropki-counter': ['type', 'squareCells', 'circleCells', 'shownWhitePairs'],
  'anti-kropki': ['type', 'pairs'],
  'adjacent-total': ['type', 'cells', 'sum'],
  xv: ['type', 'five', 'ten'],
}

function isPlayableRule(rule: VariantRule, allowNudgeDistinctCells = false): boolean {
  if (!rule || typeof rule !== 'object') return false
  if (!Object.hasOwn(PLAYABLE_RULE_KEYS, rule.type) ||
    Object.keys(rule).some(key => !PLAYABLE_RULE_KEYS[rule.type].includes(key))) return false
  switch (rule.type) {
    case 'little-killer': return Object.keys(rule).every(key => ['type', 'cells', 'direction', 'sum'].includes(key)) &&
      Number.isInteger(rule.sum) && validOutsideRay(rule.cells, rule.direction, true) && rule.sum >= rule.cells.length && rule.sum <= rule.cells.length * 9
    case 'sandwich': return Object.keys(rule).every(key => ['type', 'cells', 'direction', 'sum'].includes(key)) &&
      Number.isInteger(rule.sum) && rule.sum >= 0 && rule.sum <= 35 && validOutsideRay(rule.cells, rule.direction)
    case 'sandwich-region': {
      if (!validCells(rule.cells, 7) || rule.cells.length !== 7 ||
        !Array.isArray(rule.clues) || rule.clues.length !== 2 ||
        !rule.clues.every((clue: { direction: string; cells: readonly number[] }) => clue && typeof clue === 'object' &&
          Object.keys(clue).every(key => key === 'direction' || key === 'cells') &&
          validOutsideRay(clue.cells, clue.direction) &&
          ['north', 'east', 'south', 'west'].includes(clue.direction))) return false
      const [first, second] = rule.clues as readonly { direction: string; cells: readonly number[] }[]
      const firstVertical = first.direction === 'north' || first.direction === 'south'
      const secondVertical = second.direction === 'north' || second.direction === 'south'
      return firstVertical !== secondVertical &&
        first.cells.filter(cell => second.cells.includes(cell)).length === 1
    }
    case 'border-sum': return Number.isInteger(rule.sum) && rule.sum >= 6 && rule.sum <= 24 &&
      validOutsideRay(rule.cells, rule.direction)
    case 'terrain-sandwich': return Object.keys(rule).every(key => ['type', 'cells', 'direction', 'maximum', 'transforms'].includes(key)) &&
      Number.isInteger(rule.maximum) && rule.maximum >= -14 && rule.maximum <= 126 &&
      validOutsideRay(rule.cells, rule.direction) && Array.isArray(rule.transforms) && rule.transforms.length === 9 &&
      rule.transforms.every(transform => transform && typeof transform === 'object' &&
        Object.keys(transform).every(key => key === 'multiplier' || key === 'offset') &&
        Number.isInteger(transform.multiplier) && Number.isInteger(transform.offset) &&
        (transform.multiplier === 1 && [-3, 0, 3].includes(transform.offset) || transform.multiplier === 2 && transform.offset === 0))
    case 'x-sum': return Object.keys(rule).every(key => ['type', 'cells', 'direction', 'sum'].includes(key)) &&
      Number.isInteger(rule.sum) && rule.sum >= 1 && rule.sum <= 45 && validOutsideRay(rule.cells, rule.direction)
    case 'skyscrapers': return Object.keys(rule).every(key => ['type', 'cells', 'direction', 'count'].includes(key)) &&
      Number.isInteger(rule.count) && rule.count >= 1 && rule.count <= 9 && validOutsideRay(rule.cells, rule.direction)
    case 'elevator': return Object.keys(rule).every(key => ['type', 'cells', 'direction'].includes(key)) &&
      validCells(rule.cells, 1) && rule.cells.length <= 9 && ['north', 'east', 'south', 'west'].includes(rule.direction) &&
      new Set(rule.cells.map(cell => rule.direction === 'north' || rule.direction === 'south' ? cell % 9 : Math.floor(cell / 9))).size === rule.cells.length
    case 'clone': return Object.keys(rule).every(key => key === 'type' || key === 'groups') &&
      Array.isArray(rule.groups) && rule.groups.length > 0 && rule.groups.every(group => validCells(group, 2))
    case 'copycat': {
      if (!Array.isArray(rule.lines) || rule.lines.length !== 2 ||
        !rule.lines.every(path => validCells(path, 2) && path.slice(1).every((cell, index) => {
          const previous = path[index]
          return Math.max(Math.abs(Math.floor(cell / 9) - Math.floor(previous / 9)), Math.abs(cell % 9 - previous % 9)) === 1
        }))) return false
      const [first, second] = rule.lines
      return first.length === second.length && first.some(cell => !second.includes(cell)) &&
        second.some(cell => !first.includes(cell))
    }
    case 'minimum': case 'maximum': return validCells(rule.cells, 1) &&
      (rule.ignoreMarkedNeighbors === undefined || typeof rule.ignoreMarkedNeighbors === 'boolean')
    case 'inequality': return validCells([rule.less, rule.greater], 2)
    case 'parity': return validCells(rule.cells, 1) && (rule.parity === 'odd' || rule.parity === 'even')
    case 'digit-restriction': return Object.keys(rule).every(key => ['type', 'cells', 'digits', 'shape'].includes(key)) &&
      validCells(rule.cells, 1) && Array.isArray(rule.digits) && rule.digits.length > 0 &&
      rule.digits.every(digit => Number.isInteger(digit) && digit >= 1 && digit <= 9) && new Set(rule.digits).size === rule.digits.length &&
      ['circle', 'cross', 'square'].includes(rule.shape)
    case 'counting-circles': return Object.keys(rule).every(key => key === 'type' || key === 'cells') && validCells(rule.cells, 1)
    case 'quadruple': case 'quadruple-sum': return Number.isInteger(rule.topLeft) && rule.topLeft >= 0 && rule.topLeft < 72 && rule.topLeft % 9 < 8 &&
      Array.isArray(rule.digits) && rule.digits.length >= 1 && rule.digits.length <= 4 &&
      rule.digits.every(digit => Number.isInteger(digit) && digit >= 1 && digit <= 9)
    case 'lettered-quadruples': return Object.keys(rule).length === 2 && validLetteredQuadruples(rule.clues)
    case 'global-entropy': {
      if (Object.keys(rule).some(key => key !== 'type' && key !== 'groups')) return false
      if (rule.groups === undefined) return true
      if (!Array.isArray(rule.groups) || rule.groups.length !== 3 ||
        !rule.groups.every(group => Array.isArray(group) && group.length > 0 &&
          group.every(digit => Number.isInteger(digit) && digit >= 1 && digit <= 9))) return false
      const digits = rule.groups.flat()
      return digits.length === 9 && new Set(digits).size === 9 &&
        digits.every(digit => Number.isInteger(digit) && digit >= 1 && digit <= 9) &&
        rule.groups.map(group => [...group].sort((a, b) => a - b).join(','))
          .sort().join('|') === '1,2,3|4,5,6|7,8,9'
    }
    case 'entropy-window-group': {
      if (Object.keys(rule).some(key => !['type', 'cells', 'group'].includes(key)) ||
        !Array.isArray(rule.cells) || rule.cells.length !== 4 || !['low', 'middle', 'high'].includes(rule.group)) return false
      const [topLeft, topRight, bottomLeft, bottomRight] = rule.cells
      return Number.isInteger(topLeft) && topLeft >= 0 && topLeft < 72 && topLeft % 9 < 8 &&
        topRight === topLeft + 1 && bottomLeft === topLeft + 9 && bottomRight === topLeft + 10
    }
    case 'digit-order': {
      if (Object.keys(rule).some(key => !['type', 'cells', 'digits'].includes(key)) ||
        !Array.isArray(rule.cells) || rule.cells.length !== 9 || !validCells(rule.cells, 9) ||
        !Array.isArray(rule.digits) || rule.digits.length !== 3 || ![[1, 2, 3], [4, 5, 6], [7, 8, 9]].some(group =>
          group.every((digit, index) => rule.digits[index] === digit))) return false
      const row = Math.floor(rule.cells[0] / 9), column = rule.cells[0] % 9
      return rule.cells.every((cell, index) => cell === row * 9 + index) ||
        rule.cells.every((cell, index) => cell === row * 9 + 8 - index) ||
        rule.cells.every((cell, index) => cell === index * 9 + column) ||
        rule.cells.every((cell, index) => cell === (8 - index) * 9 + column)
    }
    case 'forbidden-entropic-connection': return Object.keys(rule).every(key => key === 'type' || key === 'cells') &&
      Array.isArray(rule.cells) && rule.cells.length === 4 && validCells(rule.cells, 4) &&
      rule.cells.slice(1).every((cell, index) => cellsShareEdge(rule.cells[index], cell))
    case 'aqre': {
      if (Object.keys(rule).some(key => !['type', 'kind', 'regions', 'givenShades'].includes(key)) ||
        rule.kind !== 'snake' && rule.kind !== 'plus' || !Array.isArray(rule.regions) || rule.regions.length === 0 ||
        !Array.isArray(rule.givenShades)) return false
      const cells = rule.regions.flatMap(region => region?.cells ?? [])
      if (cells.length !== 81 || new Set(cells).size !== 81 || !cells.every(cell => Number.isInteger(cell) && cell >= 0 && cell < 81)) return false
      if (!rule.regions.every(region => region && Object.keys(region).every(key => ['cells', 'count'].includes(key)) &&
        validCells(region.cells, 1) && connectedGridCells(region.cells, 9) &&
        (region.count === undefined || region.count?.type === 'fixed' && Object.keys(region.count).every(key => ['type', 'value'].includes(key)) &&
          Number.isInteger(region.count.value) && region.count.value >= 0 && region.count.value <= region.cells.length ||
          region.count?.type === 'digit-cell' && Object.keys(region.count).every(key => ['type', 'cell'].includes(key)) &&
          Number.isInteger(region.count.cell) && region.cells.includes(region.count.cell)) &&
        (rule.kind !== 'plus' || region.count?.type === 'digit-cell'))) return false
      const shadeCells = rule.givenShades.map(given => given?.cell)
      return rule.givenShades.every(given => given && Object.keys(given).length === 2 &&
        Number.isInteger(given.cell) && given.cell >= 0 && given.cell < 81 &&
        (given.shade === 'unshaded' || given.shade === 'shaded')) && new Set(shadeCells).size === shadeCells.length
    }
    case 'kurodoko': return Object.keys(rule).every(key => key === 'type' || key === 'clueCells') &&
      validCells(rule.clueCells, 1)
    case 'colored-groups': return Object.keys(rule).every(key => key === 'type' || key === 'clueCells') &&
      validCells(rule.clueCells, 1)
    case 'neighbor-match': return Object.keys(rule).every(key => key === 'type' || key === 'clues') &&
      Array.isArray(rule.clues) && rule.clues.length > 0 && rule.clues.every(clue => clue &&
        Object.keys(clue).every(key => key === 'cell' || key === 'digit') && Number.isInteger(clue.cell) &&
        clue.cell >= 0 && clue.cell < 81 && Number.isInteger(clue.digit) && clue.digit >= 1 && clue.digit <= 9) &&
      new Set(rule.clues.map(clue => clue.cell)).size === rule.clues.length
    case 'conditional-neighbor': return Number.isInteger(rule.triggerDigit) && rule.triggerDigit >= 1 && rule.triggerDigit <= 9 &&
      Array.isArray(rule.alternatives) && rule.alternatives.length > 0 && rule.alternatives.length <= 8 &&
      rule.alternatives.every(alternative => alternative && Object.keys(alternative).every(key => ['rowOffset', 'columnOffset', 'digit'].includes(key)) &&
        Number.isInteger(alternative.rowOffset) && Number.isInteger(alternative.columnOffset) &&
        Math.abs(alternative.rowOffset) + Math.abs(alternative.columnOffset) === 1 &&
        Number.isInteger(alternative.digit) && alternative.digit >= 1 && alternative.digit <= 9) &&
      new Set(rule.alternatives.map(alternative => `${alternative.rowOffset}:${alternative.columnOffset}`)).size === rule.alternatives.length
    case 'magic-square': return Object.keys(rule).every(key => key === 'type' || key === 'cells') && validMagicSquareCells(rule.cells)
    case 'unknown-cage-sums': {
      if (Object.keys(rule).some(key => !['type', 'cages', 'consecutivePairs'].includes(key)) ||
        !Array.isArray(rule.cages) || rule.cages.length !== 15 || !Array.isArray(rule.consecutivePairs)) return false
      const cells = rule.cages.flat()
      return rule.cages.every(cage => validCells(cage, 1) && cage.length <= 9) &&
        cells.length === 81 && new Set(cells).size === 81 &&
        rule.consecutivePairs.every(pair => Array.isArray(pair) && pair.length === 2 &&
          Number.isInteger(pair[0]) && Number.isInteger(pair[1]) && pair[0] >= 0 && pair[0] < 15 &&
          pair[1] >= 0 && pair[1] < 15 && pair[0] !== pair[1]) &&
        new Set(rule.consecutivePairs.map(pair => [...pair].sort((a, b) => a - b).join(':'))).size === rule.consecutivePairs.length
    }
    case 'distant-neighbors': {
      const boxes = Array.from({ length: 9 }, () => 0)
      return Object.keys(rule).every(key => key === 'type' || key === 'markedCells') &&
        Array.isArray(rule.markedCells) && rule.markedCells.length === 9 &&
        rule.markedCells.every(cell => Number.isInteger(cell) && cell >= 0 && cell < 81 &&
          (boxes[Math.floor(cell / 27) * 3 + Math.floor(cell % 9 / 3)]++ === 0)) &&
        boxes.every(count => count === 1)
    }
    case 'knight-pair-relations': {
      if (!Array.isArray(rule.pairs) || rule.pairs.length === 0 || rule.pairs.length > 224) return false
      const keys: string[] = []
      for (const pair of rule.pairs) {
        if (!Array.isArray(pair) || pair.length !== 2 || !validCells(pair, 2)) return false
        const [a, b] = pair
        const rowDistance = Math.abs(Math.floor(a / 9) - Math.floor(b / 9))
        const columnDistance = Math.abs(a % 9 - b % 9)
        if (!((rowDistance === 1 && columnDistance === 2) || (rowDistance === 2 && columnDistance === 1))) return false
        keys.push([a, b].sort((left, right) => left - right).join(':'))
      }
      return new Set(keys).size === keys.length
    }
    case 'anti-knight': case 'anti-king': return true
    case 'non-consecutive': return rule.except === undefined || Array.isArray(rule.except) && rule.except.every(pair =>
      validCells(pair, 2) && pair.length === 2 && cellsShareEdge(pair[0], pair[1]))
    case 'diagonal': return rule.diagonal === 'main' || rule.diagonal === 'anti'
    case 'extra-house': return validCells(rule.cells, 9) && rule.cells.length === 9
    case 'inside-grid': return Object.keys(rule).length === 2 && validInsideGridRows(rule.rows)
    case 'consecutive-run':
      if (rule.fromBulb !== undefined && typeof rule.fromBulb !== 'boolean') return false
      return Object.keys(rule).every(key => ['type', 'cells', 'color', 'fromBulb'].includes(key)) &&
        validCells(rule.cells, 2) && rule.cells.length <= 9 && (rule.color === undefined || isHexColor(rule.color))
    case 'distinct-cells':
      return Object.keys(rule).every(key => ['type', 'cells', 'color'].includes(key)) &&
        validCells(rule.cells, allowNudgeDistinctCells ? 1 : 2) &&
        rule.cells.length <= (allowNudgeDistinctCells ? 9 : 8) && (rule.color === undefined || isHexColor(rule.color))
    case 'value-distinct': return Object.keys(rule).every(key => ['type', 'clueType', 'cells'].includes(key)) &&
      ['whispers', 'white-dots', 'black-dots', 'cages'].includes(rule.clueType) && validCells(rule.cells, 2) && rule.cells.length <= 10
    case 'entropic': case 'modular': return Object.keys(rule).every(key => key === 'type' || key === 'cells') && Array.isArray(rule.cells) && rule.cells.length > 0 &&
      rule.cells.every(cell => Number.isInteger(cell) && cell >= 0 && cell < 81)
    case 'ambiguous-lines': return Object.keys(rule).every(key => key === 'type' || key === 'lines') &&
      Array.isArray(rule.lines) && rule.lines.length > 0 && rule.lines.length <= 81 && rule.lines.every(line => {
        if (!line || typeof line !== 'object' || Object.keys(line).some(key =>
          !['cells', 'interpretations', 'exactly', 'closed'].includes(key)) || !validCells(line.cells, 3) ||
          !Array.isArray(line.interpretations) || line.interpretations.length !== 3 ||
          new Set(line.interpretations).size !== 3 || line.closed !== undefined && typeof line.closed !== 'boolean') return false
        const legacy = line.exactly === 2 && line.closed !== true &&
          ['entropic', 'modular', 'parity-line'].every(type => line.interpretations.includes(type))
        const reconstruction = line.exactly === 1 &&
          ['renban', 'whispers', 'region-sum'].every(type => line.interpretations.includes(type))
        return legacy || reconstruction
      })
    case 'whispers': return Array.isArray(rule.cells) && rule.cells.length >= 2 && rule.cells.length <= 82 &&
      rule.cells.every((cell, i) => Number.isInteger(cell) && cell >= 0 && cell < 81 && (i === 0 || cell !== rule.cells[i - 1])) &&
      Number.isInteger(rule.minDifference) && rule.minDifference >= 1 && rule.minDifference <= 8
    case 'same-parity-line': case 'parity-line': return Array.isArray(rule.cells) && rule.cells.length >= 2 && rule.cells.length <= 82 &&
      rule.cells.every((cell, i) => Number.isInteger(cell) && cell >= 0 && cell < 81 && (i === 0 || cell !== rule.cells[i - 1]))
    case 'thermometer': case 'slow-thermometer': return validCells(rule.cells, 2)
    case 'bulbless-thermometer': return Object.keys(rule).length === 2 && validCells(rule.cells, 2) && rule.cells.length <= 9
    case 'fast-thermometer': return Object.keys(rule).length === 3 && (rule.minStep === 2 || rule.minStep === 3) &&
      validCells(rule.cells, 2) && rule.cells.length <= Math.floor(8 / rule.minStep) + 1
    case 'between': return Object.keys(rule).every(key => key === 'type' || key === 'cells') && validCells(rule.cells, 3)
    case 'lockout': return Object.keys(rule).every(key => key === 'type' || key === 'cells') && validCells(rule.cells, 2)
    case 'region-sum': return Object.keys(rule).every(key => ['type', 'cells', 'groupByRegion', 'segments'].includes(key)) &&
      validCells(rule.cells, 2) && (rule.groupByRegion === undefined || typeof rule.groupByRegion === 'boolean') &&
      (rule.segments === undefined || Array.isArray(rule.segments) && rule.segments.length > 0 &&
        rule.segments.every(path => Array.isArray(path) && path.length > 0 && path.every(cell => Number.isInteger(cell) && rule.cells.includes(cell))) &&
        new Set(rule.segments.flat()).size === rule.cells.length)
    case 'palindrome': case 'renban': return validCells(rule.cells, rule.type === 'renban' ? 1 : 2) &&
      (rule.type !== 'renban' || validIgnoredCells(rule.ignoredCells, rule.cells) &&
        rule.cells.length - (Array.isArray(rule.ignoredCells) ? rule.ignoredCells.length : 0) <= 9) && (rule.segments === undefined ||
      Array.isArray(rule.segments) && rule.segments.length > 0 &&
      rule.segments.every(path => Array.isArray(path) && path.length > 0 &&
        path.every(cell => Number.isInteger(cell) && rule.cells.includes(cell))) &&
      new Set(rule.segments.flat()).size === rule.cells.length)
    case 'arrow': case 'average-arrow': case 'product-arrow': return validCells([rule.circle, ...(Array.isArray(rule.cells) ? rule.cells : [])], 2)
    case 'double-arrow': return Object.keys(rule).every(key => ['type', 'ends', 'cells'].includes(key)) &&
      Array.isArray(rule.ends) && rule.ends.length === 2 && Array.isArray(rule.cells) &&
      rule.cells.length >= 1 && rule.cells.length <= 18 && validCells([...rule.ends, ...rule.cells], 3)
    case 'pill-arrow': {
      if (!Object.keys(rule).every(key => ['type', 'pill', 'cells', 'fromTens', 'fromHundreds'].includes(key)) ||
        !Array.isArray(rule.pill) || ![2, 3].includes(rule.pill.length) || !Array.isArray(rule.cells) ||
        !validCells([...rule.pill, ...rule.cells], 3) || rule.cells.length === 0 ||
        rule.fromTens !== undefined && typeof rule.fromTens !== 'boolean' ||
        rule.fromHundreds !== undefined && typeof rule.fromHundreds !== 'boolean' ||
        rule.fromHundreds === true && rule.pill.length !== 3 || rule.fromHundreds === true && rule.fromTens === true) return false
      const [first, second, third] = rule.pill
      if (rule.pill.length === 2) return Math.abs(Math.floor(first / 9) - Math.floor(second / 9)) <= 1 &&
        Math.abs(first % 9 - second % 9) <= 1
      return Math.floor(first / 9) === Math.floor(second / 9) && Math.floor(second / 9) === Math.floor(third / 9) &&
        Math.abs(first % 9 - second % 9) === 1 && Math.abs(second % 9 - third % 9) === 1 ||
        first % 9 === second % 9 && second % 9 === third % 9 &&
        Math.abs(Math.floor(first / 9) - Math.floor(second / 9)) === 1 && Math.abs(Math.floor(second / 9) - Math.floor(third / 9)) === 1
    }
    case 'numbered-room': return Object.keys(rule).every(key => ['type', 'cells', 'digit'].includes(key)) &&
      Number.isInteger(rule.digit) && rule.digit >= 1 && rule.digit <= 9 && validNumberedRoom(rule.cells)
    case 'numbered-room-pill-arrow': {
      if (Object.keys(rule).some(key => !['type', 'pill', 'shaft'].includes(key)) ||
        !Array.isArray(rule.pill) || ![2, 3].includes(rule.pill.length) ||
        !Array.isArray(rule.shaft) || rule.shaft.length < 1 || rule.shaft.length > 120) return false
      const sources: unknown[] = [...rule.pill, ...rule.shaft]
      const directCells: number[] = []
      const validSource = (source: unknown): source is PillDigitSource => {
        if (!source || typeof source !== 'object' || Array.isArray(source)) return false
        const item = source as Record<string, unknown>
        if (item.type === 'cell') {
          if (Object.keys(item).some(key => key !== 'type' && key !== 'cell') ||
            !Number.isInteger(item.cell) || Number(item.cell) < 0 || Number(item.cell) >= 81) return false
          directCells.push(Number(item.cell))
          return true
        }
        return item.type === 'numbered-room' && Object.keys(item).every(key => key === 'type' || key === 'cells') &&
          validNumberedRoom(item.cells)
      }
      if (!sources.every(validSource)) return false
      const validSources = sources as PillDigitSource[]
      return new Set(directCells).size === directCells.length &&
        validSources.some(source => source.type === 'numbered-room')
    }
    case 'killer-cages': return (rule.coverGrid === undefined || typeof rule.coverGrid === 'boolean') &&
      Array.isArray(rule.cages) && rule.cages.length > 0 && rule.cages.every((cage) =>
      cage && Object.keys(cage).every(key => ['cells', 'sum', 'showSum', 'ignoredCells'].includes(key)) && validCells(cage.cells, 1) &&
      Number.isInteger(cage.sum) && cage.sum >= 1 && cage.sum <= 90 &&
      (cage.showSum === undefined || typeof cage.showSum === 'boolean') && validIgnoredCells(cage.ignoredCells, cage.cells) &&
      cage.cells.length - (Array.isArray(cage.ignoredCells) ? cage.ignoredCells.length : 0) <= 9)
    case 'doublers': return true
    case 'halvers': return true
    case 'nudges': return true
    case 'zipper': return validCells(rule.cells, 3)
    case 'killer-nonogram': return validKillerNonogramRule(rule)
    case 'alternative-cages': {
      if (!Array.isArray(rule.cages) || !rule.cages.length) return false
      const cages = rule.cages as readonly { cells: readonly number[]; sums: readonly [number, number] }[]
      const occupied = new Set<number>()
      return cages.every(cage => {
        if (!cage || Object.keys(cage).some(key => key !== 'cells' && key !== 'sums') ||
          !validCells(cage.cells, 1) || cage.cells.length > 9 || !Array.isArray(cage.sums) || cage.sums.length !== 2 ||
          !cage.sums.every(Number.isInteger) || cage.sums[0] === cage.sums[1]) return false
        const length = cage.cells.length
        const minimum = length * (length + 1) / 2
        const maximum = length * (19 - length) / 2
        if (cage.sums.some((sum: number) => sum < minimum || sum > maximum) || cage.cells.some((cell: number) => occupied.has(cell))) return false
        cage.cells.forEach(cell => occupied.add(cell))
        return true
      })
    }
    case 'row-indexer': return validCells(rule.cells, 1)
    case 'labeled-dots': {
      if (rule.relation !== 'ratio' && rule.relation !== 'difference' ||
        rule.negative !== undefined && typeof rule.negative !== 'boolean') return false
      const ratio = rule.relation === 'ratio'
      return Array.isArray(rule.marks) && rule.marks.length <= 144 && (rule.marks.length > 0 || rule.negative === true) &&
        rule.marks.every(mark => mark && Object.keys(mark).every(key => ['cells', 'value'].includes(key)) &&
          validCells(mark.cells, 2) && mark.cells.length === 2 &&
          cellsShareEdge(mark.cells[0], mark.cells[1]) && Number.isInteger(mark.value) && mark.value >= (ratio ? 2 : 1) && mark.value <= (ratio ? 9 : 8))
    }
    case 'kropki': return [rule.consecutive, rule.ratioTwo].every((marks) => marks === undefined ||
      marks && Object.keys(marks).every(key => ['negative', 'pairs'].includes(key)) &&
      (marks.negative === undefined || typeof marks.negative === 'boolean') &&
      (marks.pairs === undefined || Array.isArray(marks.pairs) &&
        marks.pairs.every((pair) => validCells(pair, 2) && pair.length === 2)))
    case 'kropki-completeness': return Array.isArray(rule.pairs) && rule.pairs.length > 0 && rule.pairs.length <= 144 &&
      rule.pairs.every((pair, index) => validCells(pair, 2) && pair.length === 2 && cellsShareEdge(pair[0], pair[1]) &&
        rule.pairs.slice(0, index).every(prior => prior[0] !== pair[0] || prior[1] !== pair[1]) &&
        rule.pairs.slice(0, index).every(prior => prior[0] !== pair[1] || prior[1] !== pair[0]))
    case 'kropki-counter': {
      const validMarks = (cells: readonly number[]) => validCells(cells, 1) && new Set(cells).size === cells.length
      if (!validMarks(rule.squareCells) || !validMarks(rule.circleCells) ||
        rule.squareCells.length + rule.circleCells.length === 0 || !Array.isArray(rule.shownWhitePairs) ||
        rule.shownWhitePairs.length > 144) return false
      const seen = new Set<number>()
      return rule.shownWhitePairs.every(pair => {
        if (!validCells(pair, 2) || pair.length !== 2 || !cellsShareEdge(pair[0], pair[1])) return false
        const key = Math.min(pair[0], pair[1]) * 81 + Math.max(pair[0], pair[1])
        if (seen.has(key)) return false
        seen.add(key)
        return true
      })
    }
    case 'anti-kropki': return Array.isArray(rule.pairs) && rule.pairs.length > 0 && rule.pairs.length <= 144 &&
      rule.pairs.every((pair, index) => validCells(pair, 2) && pair.length === 2 &&
        cellsShareEdge(pair[0], pair[1]) && rule.pairs.slice(0, index).every(prior =>
          prior[0] !== pair[0] || prior[1] !== pair[1]) &&
        rule.pairs.slice(0, index).every(prior => prior[0] !== pair[1] || prior[1] !== pair[0]))
    case 'adjacent-total': return validCells(rule.cells, 2) && rule.cells.length === 2 && cellsShareEdge(rule.cells[0], rule.cells[1]) &&
      Number.isInteger(rule.sum) && rule.sum >= 3 && rule.sum <= 17
    case 'xv': return [rule.five, rule.ten].every(marks => marks === undefined ||
      marks && Object.keys(marks).every(key => ['negative', 'pairs'].includes(key)) &&
      (marks.negative === undefined || typeof marks.negative === 'boolean') &&
      (marks.pairs === undefined || Array.isArray(marks.pairs) && marks.pairs.every(pair =>
        validCells(pair, 2) && pair.length === 2 && cellsShareEdge(pair[0], pair[1]))))
    default: return false
  }
}

/** Identify a named recipe when all rules belong to that variant. */
export function variantIdForPuzzle(puzzle: VariantPuzzle): PuzzleVariantId {
  const rules = puzzle.rules ?? []
  if (puzzle.regions?.type === 'partial') return 'mixed'
  if (puzzle.regions?.type === 'jigsaw') return rules.length ? 'mixed' : 'jigsaw'
  if (!rules.length) return 'classic'
  const first = rules[0].type
  if (first === 'extra-house') {
    return rules.length === WINDOKU_REGIONS.length &&
      rules.every(rule => rule.type === 'extra-house') &&
      WINDOKU_REGIONS.every(region => rules.some(rule =>
        rule.type === 'extra-house' && rule.cells.length === 9 && region.every(cell => rule.cells.includes(cell))))
      ? 'windoku' : 'mixed'
  }
  return isPuzzleVariantId(first) && rules.every(rule => rule.type === first) ? first : 'mixed'
}

export function isPlayablePuzzle(id: unknown, puzzle: unknown, fog?: unknown): puzzle is VariantPuzzle {
  if ((!isPuzzleVariantId(id) || id === 'classic') ||
    !puzzle || typeof puzzle !== 'object') return false
  if (Object.keys(puzzle).some(key => !['version', 'givens', 'rules', 'regions', 'extendedLogic', 'logicVersion'].includes(key))) return false
  const { version, givens, rules, regions, extendedLogic, logicVersion } = puzzle as VariantPuzzle
  if (logicVersion !== undefined && logicVersion !== 29) return false
  if (extendedLogic !== undefined && typeof extendedLogic !== 'boolean') return false
  if (version !== 1 || typeof givens !== 'string' || !/^[0-9]{81}$/.test(givens)) return false
  if (regions !== undefined && (!regions || typeof regions !== 'object' || Array.isArray(regions) ||
    Object.keys(regions).some(key => key !== 'type' && !(regions.type !== 'boxes' && key === 'regions')))) return false
  if (regions !== undefined && regions?.type !== 'boxes' &&
    !(hasAuthoredRegions(regions) && validAuthoredRegions(regions.regions, regions.type === 'partial'))) return false
  // A 9×9 grid has 144 shared edges, so the cell count cannot cap its clues.
  // The interchange decoders bound the encoded and decoded input sizes.
  const hasNudges = Array.isArray(rules) && rules.some(rule => rule && typeof rule === 'object' && rule.type === 'nudges')
  if (rules !== undefined && (!Array.isArray(rules) || !rules.every(rule => isPlayableRule(rule, hasNudges)) ||
    rules.filter(rule => rule.type === 'lettered-quadruples').length > 1 ||
    rules.filter(rule => rule.type === 'counting-circles').length > 1 ||
    rules.filter(rule => rule.type === 'kurodoko').length > 1 ||
    rules.filter(rule => rule.type === 'doublers' || rule.type === 'halvers' || rule.type === 'nudges').length > 1 ||
    rules.filter(rule => rule.type === 'kropki-completeness').length > 1)) return false
  const kropkiCompleteness = rules?.find((rule): rule is Extract<VariantRule, { type: 'kropki-completeness' }> =>
    rule.type === 'kropki-completeness')
  if (kropkiCompleteness) {
    const dots = rules?.flatMap(rule => rule.type === 'kropki'
      ? [...(rule.consecutive?.pairs ?? []), ...(rule.ratioTwo?.pairs ?? [])] : []) ?? []
    const dotEdges = new Set(dots.map(([a, b]) => `${Math.min(a, b)}:${Math.max(a, b)}`))
    const activeHouseEdges = new Set(dots.flatMap(([a, b]) =>
      kropkiCompletenessPairs([[a, b]]).map(([x, y]) => `${x}:${y}`)))
    if (!dots.length || kropkiCompleteness.pairs.some(([a, b]) =>
      dotEdges.has(`${Math.min(a, b)}:${Math.max(a, b)}`) || !activeHouseEdges.has(`${Math.min(a, b)}:${Math.max(a, b)}`))) return false
  }
  const hasDoublers = rules?.some(rule => rule.type === 'doublers') ?? false
  const hasHalvers = rules?.some(rule => rule.type === 'halvers') ?? false
  if (rules?.some(rule => rule.type === 'value-distinct') && !hasNudges) return false
  if (hasNudges && (regions !== undefined && regions.type !== 'boxes' || rules?.some(rule =>
    !['nudges', 'value-distinct', 'distinct-cells', 'diagonal', 'whispers', 'kropki'].includes(rule.type)) ||
    rules?.some(rule => rule.type === 'kropki' && (rule.consecutive?.negative || rule.ratioTwo?.negative)))) return false
  if (hasHalvers && (regions !== undefined && regions.type !== 'boxes' || rules?.some(rule =>
    ['killer-cages', 'killer-nonogram', 'alternative-cages', 'magic-square', 'unknown-cage-sums', 'zipper',
      'xv', 'adjacent-total', 'arrow', 'average-arrow', 'product-arrow', 'pill-arrow', 'sandwich',
      'sandwich-region', 'border-sum', 'terrain-sandwich', 'little-killer', 'x-sum'].includes(rule.type)))) return false
  if (rules?.some(rule => rule.type === 'killer-cages' && rule.cages.some((cage: { sum: number }) =>
    cage.sum > (hasDoublers ? 90 : 45)))) return false
  if (rules !== undefined && rules.filter(rule => rule.type === 'colored-groups').length > 1) return false
  if (rules?.some(rule => rule.type === 'kurodoko' && rule.clueCells.some((cell: number) => givens[cell] === '0'))) return false
  if (regions?.type === 'partial' && rules?.some(rule => rule.type === 'region-sum' &&
    rule.cells.some((cell: number) => !regions.regions.some(region => region.includes(cell))))) return false
  const kropkiCounter = rules?.find((rule): rule is Extract<VariantRule, { type: 'kropki-counter' }> => rule.type === 'kropki-counter')
  if (kropkiCounter) {
    if (rules?.filter(rule => rule.type === 'kropki-counter').length !== 1 || regions?.type === 'partial') return false
    const regionByCell = Array<number | undefined>(81)
    if (regions?.type === 'jigsaw') regions.regions.forEach((region, index) => region.forEach(cell => { regionByCell[cell] = index }))
    else for (let cell = 0; cell < 81; cell++) regionByCell[cell] = Math.floor(cell / 27) * 3 + Math.floor(cell % 9 / 3)
    if ([...kropkiCounter.squareCells, ...kropkiCounter.circleCells].some(cell => regionByCell[cell] === undefined)) return false
  }
  const kind = variantIdForPuzzle(puzzle as VariantPuzzle)
  return fog === undefined ? kind !== 'classic' && (id === 'mixed' || kind === id) : id === 'mixed' && isFogDefinition(fog)
}

const RULE_NAMES: Record<VariantRule['type'], string> = {
  clone: VARIANTS.clone.name,
  copycat: 'Copycat',
  'region-sum': VARIANTS['region-sum'].name,
  entropic: PUZZLE_VARIANTS.entropic.name,
  modular: PUZZLE_VARIANTS.modular.name,
  'ambiguous-lines': 'Ambiguous Lines',
  'little-killer': VARIANTS['little-killer'].name,
  sandwich: VARIANTS.sandwich.name,
  'sandwich-region': 'Sandwich Region',
  'border-sum': PUZZLE_VARIANTS['border-sum'].name,
  'terrain-sandwich': 'Terrain Sandwich',
  'x-sum': VARIANTS['x-sum'].name,
  skyscrapers: VARIANTS.skyscrapers.name,
  elevator: PUZZLE_VARIANTS.elevator.name,
  'global-entropy': PUZZLE_VARIANTS['global-entropy'].name,
  'entropy-window-group': 'Global Entropy shape',
  'digit-order': 'Digit order',
  'forbidden-entropic-connection': 'Broken Entropic connection',
  aqre: 'Aqre',
  kurodoko: PUZZLE_VARIANTS.kurodoko.name,
  'colored-groups': PUZZLE_VARIANTS['colored-groups'].name,
  'neighbor-match': 'Neighbor Match',
  'conditional-neighbor': 'Conditional Neighbors',
  'magic-square': 'Magic Square',
  'unknown-cage-sums': 'Unique Cages',
  'alternative-cages': PUZZLE_VARIANTS['alternative-cages'].name,
  'row-indexer': PUZZLE_VARIANTS['row-indexer'].name,
  'distant-neighbors': 'Distant Neighbors',
  'knight-pair-relations': 'Knight Pair Relations',
  renban: PUZZLE_VARIANTS.renban.name,
  'adjacent-total': PUZZLE_VARIANTS['adjacent-total'].name,
  xv: PUZZLE_VARIANTS.xv.name,
  inequality: PUZZLE_VARIANTS.inequality.name,
  minimum: 'Minimum',
  maximum: 'Maximum',
  'labeled-dots': 'Numbered dots',
  'kropki-completeness': 'Kropki House Completeness',
  'kropki-counter': 'Kropki Counter',
  'extra-house': 'Extra regions',
  'distinct-cells': 'Shaded groups',
  'inside-grid': 'Inside Grid',
  'lettered-quadruples': 'Lettered Quadruples',
  'consecutive-run': 'Consecutive Lines',
  diagonal: VARIANTS.diagonal.name,
  'killer-cages': VARIANTS['killer-cages'].name,
  doublers: 'Doublers',
  halvers: 'Halvers',
  nudges: 'Nudges',
  'value-distinct': 'Unique clue values',
  zipper: 'Zipper Lines',
  'killer-nonogram': 'Killer Nonogram',
  'anti-knight': VARIANTS['anti-knight'].name,
  thermometer: VARIANTS.thermometer.name,
  'slow-thermometer': PUZZLE_VARIANTS['slow-thermometer'].name,
  'fast-thermometer': PUZZLE_VARIANTS['fast-thermometer'].name,
  'bulbless-thermometer': PUZZLE_VARIANTS['bulbless-thermometer'].name,
  arrow: VARIANTS.arrow.name,
  'double-arrow': 'Double Arrow',
  'average-arrow': PUZZLE_VARIANTS['average-arrow'].name,
  'product-arrow': PUZZLE_VARIANTS['product-arrow'].name,
  'pill-arrow': PUZZLE_VARIANTS['pill-arrow'].name,
  'numbered-room': PUZZLE_VARIANTS['numbered-room'].name,
  'numbered-room-pill-arrow': PUZZLE_VARIANTS['numbered-room-pill-arrow'].name,
  kropki: VARIANTS.kropki.name,
  'anti-kropki': 'Anti-Kropki',
  whispers: PUZZLE_VARIANTS.whispers.name,
  'same-parity-line': PUZZLE_VARIANTS['same-parity-line'].name,
  'parity-line': PUZZLE_VARIANTS['parity-line'].name,
  palindrome: PUZZLE_VARIANTS.palindrome.name,
  between: PUZZLE_VARIANTS.between.name,
  lockout: PUZZLE_VARIANTS.lockout.name,
  quadruple: PUZZLE_VARIANTS.quadruple.name,
  'quadruple-sum': 'Quad-Arrows',
  parity: PUZZLE_VARIANTS.parity.name,
  'digit-restriction': 'Digit Restrictions',
  'counting-circles': 'Counting Circles',
  'anti-king': PUZZLE_VARIANTS['anti-king'].name,
  'non-consecutive': PUZZLE_VARIANTS['non-consecutive'].name,
}

/** Describe the active puzzle independently of its generation recipe. */
export function variantName(variant?: Pick<VariantGame, 'id' | 'puzzle' | 'fog'>): string {
  if (!variant) return VARIANTS.classic.name
  if (variant.fog) return 'Fog of War'
  if (variant.id !== 'mixed') return PUZZLE_VARIANTS[variant.id].name
  const { rules, regions } = variant.puzzle
  const names = [
    ...(regions?.type === 'jigsaw' ? [VARIANTS.jigsaw.name] : regions?.type === 'partial' ? ['Latin square'] : []),
    ...(rules?.map(rule => RULE_NAMES[rule.type]) ?? []),
  ]
  return [...new Set(names)].filter(Boolean).join(' + ')
}

export type VariantRuleSectionId = 'classic' | 'jigsaw' | 'partial-regions' | VariantRule['type'] | SizedConstraintRule['type']
export type VariantRuleSection = { id: VariantRuleSectionId; title: string; descriptions: string[] }

function baseRuleSection(puzzle: VariantPuzzle): VariantRuleSection {
  if (puzzle.regions?.type === 'partial') {
    const descriptions = ['Each row and column contains the digits 1–9 once each.']
    if (puzzle.regions.regions.length) descriptions.push('Each marked region also contains the digits 1–9 once each.')
    return { id: 'partial-regions', title: 'Latin Square', descriptions }
  }
  if (puzzle.regions?.type === 'jigsaw') {
    const descriptions: string[] = [VARIANTS.jigsaw.rule]
    if (puzzle.regions.regions.some(region => !connectedGridCells(region, 9))) {
      descriptions.push('Pieces with matching colors or letters belong to one region.')
    }
    return { id: 'jigsaw', title: 'Jigsaw Sudoku', descriptions }
  }
  return { id: 'classic', title: 'Normal Sudoku', descriptions: [VARIANTS.classic.rule] }
}

function describedVariantRules(puzzle: VariantPuzzle) {
  const rules = puzzle.rules ?? []
  const disjoint = disjointGroupRuleIndices(rules)
  const hasNudges = rules.some(rule => rule.type === 'nudges')
  return rules.map((rule, index) => {
    const descriptions: string[] = []
    switch (rule.type) {
      case 'copycat':
        descriptions.push('The two Copycat lines contain the same number of each digit, in any order.')
        break
      case 'knight-pair-relations':
        descriptions.push('For every marked pair a knight’s move apart, at least one condition holds: the digits match, differ by 1, sum to 10, or one is double the other.')
        break
      case 'little-killer':
        descriptions.push(VARIANTS['little-killer'].rule, outsideClueLabel(rule))
        break
      case 'sandwich':
        descriptions.push(VARIANTS.sandwich.rule, outsideClueLabel(rule))
        break
      case 'sandwich-region':
        descriptions.push('The seven marked cells and the two Sandwich totals contain digits 1–9 once each. Each question mark is the sum of the digits between 1 and 9 in its row or column.')
        break
      case 'border-sum':
        descriptions.push(PUZZLE_VARIANTS['border-sum'].rule, outsideClueLabel(rule))
        break
      case 'terrain-sandwich':
        descriptions.push('Each cell has a transformed value: yellow doubles its digit, green adds 3, purple subtracts 3, and uncolored cells keep their digit. For each outside clue, use transformed 1 and 9 endpoints and add the transformed values between them. If several endpoint pairs qualify, use the largest sum.', outsideClueLabel(rule))
        break
      case 'x-sum':
        descriptions.push(VARIANTS['x-sum'].rule, outsideClueLabel(rule))
        break
      case 'double-arrow':
        descriptions.push('The sum along each Double Arrow line equals the sum of its two end circles.')
        break
      case 'skyscrapers':
        descriptions.push(VARIANTS.skyscrapers.rule, outsideClueLabel(rule))
        break
      case 'elevator':
        descriptions.push(`Each marked cell’s digit gives the number of buildings visible in its ${rule.direction === 'north' || rule.direction === 'south' ? 'column' : 'row'} when looking ${rule.direction === 'south' ? 'up from the bottom' : rule.direction === 'north' ? 'down from the top' : rule.direction === 'east' ? 'left from the right' : 'right from the left'}. A larger digit hides every smaller digit behind it. Elevator digits do not repeat.`)
        break
      case 'clone':
        descriptions.push(VARIANTS.clone.rule)
        for (const set of cloneLayout(puzzle.rules).sets) descriptions.push(`Clone ${set.label}: ${set.cells
          .map(cell => `R${Math.floor(cell / 9) + 1}C${cell % 9 + 1}`).join(', ')} must contain the same digit.`)
        break
      case 'global-entropy':
        descriptions.push(PUZZLE_VARIANTS['global-entropy'].rule)
        break
      case 'entropy-window-group': {
        const group = rule.group === 'low' ? 'low (1–3)' : rule.group === 'middle' ? 'middle (4–6)' : 'high (7–9)'
        descriptions.push(`In each marked 2 × 2 window, the four cells contain at least one low, middle, and high digit. The ${group} shape shows which digit group appears twice.`)
        break
      }
      case 'digit-order': {
        const first = rule.cells[0], last = rule.cells.at(-1)!
        const step = rule.cells[1] - first
        const side = step === 9 ? 'top' : step === -9 ? 'bottom' : step === 1 ? 'left' : 'right'
        const house = first % 9 === last % 9
          ? `column ${first % 9 + 1}` : `row ${Math.floor(first / 9) + 1}`
        descriptions.push(`The ${rule.digits.join(', ')} in ${house} appear in ascending order from the ${side}.`)
        break
      }
      case 'forbidden-entropic-connection':
        descriptions.push('Across this broken connection, at least one of the two triples cannot contain one low, one middle, and one high digit.')
        break
      case 'entropic':
        descriptions.push(PUZZLE_VARIANTS.entropic.rule)
        break
      case 'modular':
        descriptions.push(PUZZLE_VARIANTS.modular.rule)
        break
      case 'ambiguous-lines': {
        const name: Record<string, string> = {
          entropic: 'Entropic',
          modular: 'Modular',
          'parity-line': 'Alternating-Parity',
          renban: 'Renban',
          whispers: 'German Whispers',
          'region-sum': 'Equal-Sum',
        }
        const format = new Intl.ListFormat('en', { type: 'conjunction' })
        const lineOffset = rules.slice(0, index).reduce((count, prior) =>
          count + (prior.type === 'ambiguous-lines' ? prior.lines.length : 0), 0)
        rule.lines.forEach((line, lineIndex) => {
          const interpretations = format.format(line.interpretations.map(type => name[type]))
          descriptions.push(`Ambiguous line ${lineOffset + lineIndex + 1}: exactly ${line.exactly} of ${interpretations} apply to the whole line${line.closed ? ', including the closing link' : ''}.`)
        })
        break
      }
      case 'between':
        descriptions.push(PUZZLE_VARIANTS.between.rule)
        if (lineSkipsCells(rule.cells)) {
          descriptions.push('A dashed Between connector skips cells. Only the endpoint circles and cells with a small dot belong to that line.')
        }
        break
      case 'pill-arrow':
        descriptions.push(PUZZLE_VARIANTS['pill-arrow'].rule)
        break
      case 'numbered-room':
        descriptions.push(PUZZLE_VARIANTS['numbered-room'].rule)
        break
      case 'numbered-room-pill-arrow':
        descriptions.push(PUZZLE_VARIANTS['numbered-room-pill-arrow'].rule)
        break
      case 'average-arrow':
        descriptions.push(PUZZLE_VARIANTS['average-arrow'].rule)
        break
      case 'product-arrow':
        descriptions.push(PUZZLE_VARIANTS['product-arrow'].rule)
        break
      case 'lockout':
        descriptions.push(PUZZLE_VARIANTS.lockout.rule)
        if (lineSkipsCells(rule.cells)) {
          descriptions.push('A dashed Lockout connector skips cells. Only the endpoint diamonds and cells with a small dot belong to that line.')
        }
        break
      case 'region-sum': {
        descriptions.push(VARIANTS['region-sum'].rule)
        const number = puzzle.rules!.slice(0, index + 1).filter(rule => rule.type === 'region-sum').length
        if (regionSumParts(rule, puzzle.regions).length === 1) {
          descriptions.push('This line stays in one region, so there is only one total.')
        } else if (rule.segments) {
          const at = (cell: number) => `R${Math.floor(cell / 9) + 1}C${cell % 9 + 1}`
          descriptions.push(`Region Sum line ${number}: ${regionSumParts(rule, puzzle.regions)
            .map(part => part.map(at).join(' + ')).join(' = ')}. Each listed group has the same total.`)
        } else descriptions.push(`Region Sum line ${number}: ${rule.groupByRegion
          ? 'combine all visits to the same region into one total; each visited region has the same total.'
          : 'each separate visit to a region has the same total.'}`)
        if ((rule.segments ?? [rule.cells]).some(path => lineSkipsCells(path))) descriptions.push(
          'A dashed Region Sum connector skips cells. Only cells with a small dot belong to that line.')
        break
      }
      case 'consecutive-run':
        descriptions.push(rule.fromBulb
          ? 'Digits along a Consecutive Thermometer increase by one at each step from the bulb to the tip.'
          : 'Digits along a Consecutive Line increase by one from one end to the other.')
        break
      case 'slow-thermometer':
        descriptions.push(PUZZLE_VARIANTS['slow-thermometer'].rule)
        break
      case 'fast-thermometer':
        descriptions.push(`Fast Thermometer: digits increase by at least ${rule.minStep} at each step from the bulb to the tip.`)
        break
      case 'bulbless-thermometer':
        descriptions.push(PUZZLE_VARIANTS['bulbless-thermometer'].rule)
        break
      case 'inside-grid':
        descriptions.push(`The diamonds form a rotated ${rule.rows.length} × ${rule.rows.length} grid. Every row and column of that grid uses the same set of ${rule.rows.length} different digits.`)
        break
      case 'distinct-cells':
        descriptions.push(hasNudges ? 'The cells in each shaded group have different values.' : 'The cells in each shaded group contain different digits.')
        break
      case 'value-distinct': {
        const clueName = {
          whispers: 'German Whispers',
          'white-dots': 'white-dot',
          'black-dots': 'black-dot',
          cages: 'cage',
        }[rule.clueType]
        descriptions.push(`Values across all ${clueName} clues must be different.`)
        break
      }
      case 'kurodoko':
        descriptions.push(PUZZLE_VARIANTS.kurodoko.rule)
        break
      case 'colored-groups':
        descriptions.push(PUZZLE_VARIANTS['colored-groups'].rule)
        break
      case 'killer-nonogram':
        descriptions.push('Shade cells to match the row and column Nonogram clues. Each group of orthogonally connected shaded cells forms a Killer cage, and its total equals the printed small values in those cells.')
        break
      case 'renban':
        descriptions.push(PUZZLE_VARIANTS.renban.rule)
        if (rule.ignoredCells?.length) descriptions.push(`This Renban ignores ${new Intl.ListFormat('en', { type: 'conjunction' }).format(
          rule.ignoredCells.map(cell => `R${Math.floor(cell / 9) + 1}C${cell % 9 + 1}`))}.`)
        break
      case 'inequality':
        descriptions.push(PUZZLE_VARIANTS.inequality.rule)
        break
      case 'minimum': case 'maximum': {
        const [label, comparison] = rule.type === 'minimum' ? ['Minimum', 'lower'] : ['Maximum', 'higher']
        descriptions.push(`A ${label} digit is ${comparison} than every digit in a cell that shares an edge with it.`)
        if (rule.ignoreMarkedNeighbors) descriptions.push(`Two adjacent cells marked by the same ${label} clue layer skip their shared comparison.`)
        break
      }
      case 'adjacent-total':
        descriptions.push(PUZZLE_VARIANTS['adjacent-total'].rule)
        break
      case 'xv':
        descriptions.push(PUZZLE_VARIANTS.xv.rule)
        if (rule.five?.negative) descriptions.push('Digits in cells sharing an edge without a V or X cannot sum to 5.')
        if (rule.ten?.negative) descriptions.push('Digits in cells sharing an edge without a V or X cannot sum to 10.')
        break
      case 'non-consecutive':
        descriptions.push(nonConsecutiveDescription(puzzle, rule))
        break
      case 'anti-king':
        descriptions.push(PUZZLE_VARIANTS['anti-king'].rule)
        break
      case 'parity':
        descriptions.push(rule.parity === 'odd'
          ? 'Cells with a circle contain an odd digit: 1, 3, 5, 7, or 9.'
          : 'Cells with a square contain an even digit: 2, 4, 6, or 8.')
        break
      case 'digit-restriction': {
        const digits = new Intl.ListFormat('en', { type: 'conjunction' }).format(rule.digits.map(String))
        descriptions.push(`${rule.shape[0].toUpperCase()}${rule.shape.slice(1)} cells allow only ${digits}.`)
        break
      }
      case 'counting-circles':
        descriptions.push('A digit may be absent from the circles. If it appears, it appears in exactly as many circles as its digit.')
        break
      case 'whispers': {
        const at = (cell: number) => `r${Math.floor(cell / 9) + 1}c${cell % 9 + 1}`
        descriptions.push(`Whispers line from ${at(rule.cells[0])} to ${at(rule.cells.at(-1)!)}: neighboring ${hasNudges ? 'values' : 'digits'} along it must differ by at least ${rule.minDifference}.`)
        break
      }
      case 'same-parity-line':
        descriptions.push(PUZZLE_VARIANTS['same-parity-line'].rule)
        break
      case 'parity-line':
        descriptions.push(PUZZLE_VARIANTS['parity-line'].rule)
        break
      case 'palindrome':
        descriptions.push(PUZZLE_VARIANTS.palindrome.rule)
        if (rule.segments) descriptions.push(`This Palindrome clue pairs ${new Intl.ListFormat('en', { type: 'conjunction' }).format(
          rule.cells.slice(0, Math.floor(rule.cells.length / 2)).map((cell, i) => {
            const at = (site: number) => `r${Math.floor(site / 9) + 1}c${site % 9 + 1}`
            return `${at(cell)} with ${at(rule.cells[rule.cells.length - 1 - i])}`
          }))}.`)
        break
      case 'lettered-quadruples':
        descriptions.push('Each letter stands for the same digit throughout the puzzle. Different letters stand for different digits.',
          'Each letter in a circle needs a separate cell among the four surrounding cells.')
        break
      case 'neighbor-match':
        descriptions.push(...rule.clues.map(({ cell, digit }) =>
          `Neighbor-match clue ${digit} in R${Math.floor(cell / 9) + 1}C${cell % 9 + 1}: at least one orthogonally adjacent cell contains ${digit}.`))
        break
      case 'conditional-neighbor': {
        const names = rule.alternatives.map(({ rowOffset, columnOffset, digit }) =>
          `a ${digit} directly ${rowOffset < 0 ? 'above it' : rowOffset > 0 ? 'below it' : columnOffset < 0 ? 'to its left' : 'to its right'}`)
        const choices = new Intl.ListFormat('en', { type: 'disjunction' }).format(names)
        descriptions.push(`Every ${rule.triggerDigit} must have ${choices}. It may have both.`)
        break
      }
      case 'magic-square':
        descriptions.push('The three rows, three columns, and two diagonals in the marked 3 × 3 area each sum to 15.')
        break
      case 'unknown-cage-sums':
        descriptions.push('Cages have unknown totals, and digits cannot repeat within a cage. The 15 cage totals form a consecutive sequence with no repeats. A C link between two cages means their totals differ by 1.')
        break
      case 'alternative-cages':
        descriptions.push(PUZZLE_VARIANTS['alternative-cages'].rule)
        for (const { cells, sums } of rule.cages) {
          const corner = cells.reduce((smallest, cell) => Math.min(smallest, cell))
          descriptions.push(`Alternative cage at R${Math.floor(corner / 9) + 1}C${corner % 9 + 1} can total ${sums[0]} or ${sums[1]}.`)
        }
        break
      case 'row-indexer':
        descriptions.push(PUZZLE_VARIANTS['row-indexer'].rule)
        break
      case 'distant-neighbors':
        descriptions.push('The digit in each marked cell gives the identity of its 3 × 3 box.')
        descriptions.push('Boxes that share an edge cannot have consecutive identities.')
        descriptions.push('Digits in cells orthogonally next to a marked cell cannot be consecutive.')
        descriptions.push('For boxes that share an edge, the three cells along each facing border cannot contain a digit equal to, one below, or one above the neighboring box’s identity.')
        break
      case 'quadruple': case 'quadruple-sum':
        descriptions.push(PUZZLE_VARIANTS.quadruple.rule)
        if (rule.type === 'quadruple-sum') descriptions.push(QUADRUPLE_SUM_RULE)
        break
      case 'diagonal':
        descriptions.push(hasNudges
          ? `Values along the ${rule.diagonal === 'main' ? 'top-left to bottom-right' : 'top-right to bottom-left'} diagonal must all differ.`
          : `The ${rule.diagonal === 'main' ? 'top-left to bottom-right' : 'top-right to bottom-left'} diagonal must also contain the digits 1–9 once each.`)
        break
      case 'extra-house':
        descriptions.push(disjoint.has(index) ? DISJOINT_GROUPS_RULE : 'Each shaded extra region must also contain the digits 1–9 once each.')
        break
      case 'labeled-dots':
        descriptions.push(rule.relation === 'ratio'
          ? 'Across a numbered black dot, multiply the smaller digit by the number on the dot to get the larger digit. An unnumbered black dot means double.'
          : 'A numbered white dot gives the difference between its two digits. An unnumbered white dot means the digits are consecutive.')
        if (rule.negative) descriptions.push(rule.relation === 'ratio'
          ? 'If an edge has no black dot, neither digit can be twice the other.'
          : 'If an edge has no white dot, its digits cannot be consecutive.')
        break
      case 'kropki': {
        const marked = [
          rule.consecutive?.pairs?.length && `${hasNudges ? 'Values' : 'Digits'} separated by a white dot are consecutive.`,
          rule.ratioTwo?.pairs?.length && `Across a black dot, one ${hasNudges ? 'value' : 'digit'} is double the other.`,
        ].filter(Boolean).join(' ')
        if (marked) descriptions.push(marked)
        if (rule.consecutive?.negative) descriptions.push('Digits in cells sharing an edge without a Kropki dot cannot be consecutive.')
        if (rule.ratioTwo?.negative) descriptions.push('For cells sharing an edge without a Kropki dot, neither digit can be twice the other.')
        break
      }
      case 'kropki-completeness':
        descriptions.push('In each row, column, or box with a Kropki dot, neighboring cells without a dot cannot be consecutive or have a 1:2 ratio.')
        break
      case 'kropki-counter':
        descriptions.push('Each big square digit equals the number of hidden white Kropki dots inside its region.')
        descriptions.push('Each big circle digit equals the number of black Kropki dots inside its region, including shown dots.')
        descriptions.push('All square and circle markers are shown.')
        descriptions.push('A Kropki dot on a region boundary counts in neither region. Adjacent 1 and 2 count as both white and black dots.')
        break
      case 'anti-kropki':
        descriptions.push('Digits joined by a red dot cannot be consecutive.')
        break
      case 'doublers':
        descriptions.push('There is one Doubler in each row, column, and box. The nine Doubler cells contain the digits 1–9 once each. A Doubler digit counts twice in Killer cage totals and Zipper Line pairs.')
        break
      case 'halvers':
        descriptions.push('There is one Halver in each row, column, and box. The nine Halver cells contain the digits 1–9 once each. A Halver cell has half its digit value. Every other cell has its digit value. Region Sum lines use these values.')
        break
      case 'nudges':
        descriptions.push('There is one Nudge in each row, column, and box.',
          'The nine Nudge cells contain the digits 1–9 once each.',
          'A Nudge cell’s value is one greater than its digit. Every other cell’s value equals its digit.')
        break
      case 'zipper':
        descriptions.push(rule.cells.length % 2
          ? 'Digits the same distance from the center add to the center digit. Count a Doubler digit twice on this line.'
          : 'Digits the same distance from the center have the same total as the two middle digits. Count a Doubler digit twice on this line.')
        break
      default:
        if (isVariantId(rule.type)) descriptions.push(VARIANTS[rule.type].rule)
    }
    if (rule.type === 'killer-cages') {
      for (const cage of rule.cages) if (cage.ignoredCells?.length) {
        descriptions.push(`This Killer cage ignores ${new Intl.ListFormat('en', { type: 'conjunction' }).format(
          cage.ignoredCells.map(cell => `R${Math.floor(cell / 9) + 1}C${cell % 9 + 1}`))}.`)
      }
    }
    return { id: rule.type, descriptions }
  })
}

/** Explain every active rule, including the direction and negative dot clues. */
export function variantRuleDescriptions(puzzle: VariantPuzzle, fog?: FogDefinition): string[] {
  return [...new Set([...(fog ? [FOG_RULE] : []), ...baseRuleSection(puzzle).descriptions, ...describedVariantRules(puzzle).flatMap(rule => rule.descriptions)])]
}

export function variantRuleSections(puzzle: VariantPuzzle, fog?: FogDefinition): VariantRuleSection[] {
  const sections = new Map<VariantRuleSectionId, VariantRuleSection>()
  const base = baseRuleSection(puzzle)
  sections.set(base.id, fog ? { ...base, descriptions: [FOG_RULE, ...base.descriptions] } : base)
  for (const { id, descriptions } of describedVariantRules(puzzle)) {
    if (!descriptions.length) continue
    const current = sections.get(id)
    if (current) current.descriptions = [...new Set([...current.descriptions, ...descriptions])]
    else sections.set(id, { id, title: id === 'killer-cages' ? 'Killer Sudoku' : RULE_NAMES[id], descriptions })
  }
  return [...sections.values()]
}

function hasPairClues(rules: VariantPuzzle['rules'], layouts: readonly VariantClueLayout[]) {
  return rules?.some(rule => rule.type === 'kropki' || rule.type === 'kropki-completeness' || rule.type === 'anti-kropki' || rule.type === 'xv' || rule.type === 'adjacent-total' || rule.type === 'inequality')
    || layouts.some(layout => layout.type === 'adjacent-total' || layout.type === 'inequality' || layout.type === 'markers')
}

export function hasBetweenAndPairClues(rules: VariantPuzzle['rules'], layouts: readonly VariantClueLayout[] = []) {
  return Boolean(rules?.some(rule => rule.type === 'between') && hasPairClues(rules, layouts))
}

export function hasMatchingAndPairClues(rules: VariantPuzzle['rules'], layouts: readonly VariantClueLayout[] = []) {
  return Boolean(rules?.some(rule => rule.type === 'palindrome' || rule.type === 'clone') && hasPairClues(rules, layouts))
}

export function hasPrintedKropki(rules: VariantPuzzle['rules']) {
  return Boolean(rules?.some(rule => rule.type === 'kropki' &&
    (rule.consecutive?.pairs?.length || rule.ratioTwo?.pairs?.length)) ||
    rules?.some(rule => rule.type === 'kropki-completeness' && rule.pairs.length) ||
    rules?.some(rule => rule.type === 'anti-kropki' && rule.pairs.length))
}

export function validVariantSave(variant: unknown, givens: string): variant is VariantGame {
  if (!variant || typeof variant !== 'object') return false
  const { id, puzzle, solution, fog, author } = variant as VariantGame
  return isPlayablePuzzle(id, puzzle, fog) && puzzle.givens === givens && typeof solution === 'string' &&
    /^[1-9]{81}$/.test(solution) && [...givens].every((digit, cell) => digit === '0' || digit === solution[cell]) &&
    (author === undefined || typeof author === 'string' && author.length > 0 && author.length <= 72)
}


