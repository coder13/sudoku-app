import type { MarkedPairs, SizedConstraintRule, VariantPuzzle, VariantRule } from './engine.ts'
import type { SizedGrid } from './grid.ts'
import { validImportedCellColors, type ImportedCellColors } from './imported-colors.ts'
import { cellsShareEdge, quadrupleCells, type VariantGame } from './variants.ts'
import { visibleKropkiCompletenessPairs } from './kropki-houses.ts'

export const FOG_RULE = 'Correct placements reveal more of the grid.'

export type FogRevealTrigger = { triggerCells: readonly number[]; revealCells: readonly number[] }
export type FogDefinition = {
  initialCells: readonly number[]
  cellColors?: ImportedCellColors
  revealTriggers?: readonly FogRevealTrigger[]
}

function validFogCells(value: unknown, size: number): value is readonly number[] {
  return Array.isArray(value) && value.length > 0 && value.length <= size ** 2 &&
    new Set(value).size === value.length && value.every(cell => Number.isInteger(cell) && cell >= 0 && cell < size ** 2)
}

export function isFogDefinition(value: unknown, size = 9): value is FogDefinition {
  if (!value || typeof value !== 'object' || !('initialCells' in value) ||
    Object.keys(value).some(key => key !== 'initialCells' && key !== 'cellColors' && key !== 'revealTriggers')) return false
  const { initialCells, cellColors, revealTriggers } = value as {
    initialCells: unknown; cellColors?: unknown; revealTriggers?: unknown
  }
  return validFogCells(initialCells, size) &&
    (cellColors === undefined || validImportedCellColors(cellColors) && Object.keys(cellColors).every(cell =>
      Number.isInteger(Number(cell)) && Number(cell) >= 0 && Number(cell) < size ** 2))
    && (revealTriggers === undefined || Array.isArray(revealTriggers) && revealTriggers.length > 0 &&
      revealTriggers.length <= 256 && revealTriggers.every(trigger => {
        if (!trigger || typeof trigger !== 'object' ||
          Object.keys(trigger).some(key => key !== 'triggerCells' && key !== 'revealCells')) return false
        const { triggerCells, revealCells } = trigger as { triggerCells?: unknown; revealCells?: unknown }
        return validFogCells(triggerCells, size) && validFogCells(revealCells, size)
      }))
}

const neighborhoods = new Map<number, readonly number[][]>()
function fogNeighborhoods(size: number) {
  const cached = neighborhoods.get(size)
  if (cached) return cached
  const result = Array.from({ length: size ** 2 }, (_, cell) => {
    const row = Math.floor(cell / size)
    const column = cell % size
    const neighbors: number[] = []
    for (let r = Math.max(0, row - 1); r <= Math.min(size - 1, row + 1); r++) {
      for (let c = Math.max(0, column - 1); c <= Math.min(size - 1, column + 1); c++) neighbors.push(r * size + c)
    }
    return neighbors
  })
  neighborhoods.set(size, result)
  return result
}

/** Reveal cells from correct entries, using the source's trigger map when it has one. */
export function revealedFogCells(
  fog: FogDefinition, entries: string, solution: string, givens = '0'.repeat(solution.length), size = Math.sqrt(solution.length),
): ReadonlySet<number> {
  const cells = new Set(fog.initialCells)
  if (fog.revealTriggers) {
    const correct = (cell: number) => givens[cell] !== '0' ? givens[cell] === solution[cell]
      : entries[cell] !== '0' && entries[cell] === solution[cell]
    for (const trigger of fog.revealTriggers) {
      if (trigger.triggerCells.every(correct)) trigger.revealCells.forEach(cell => cells.add(cell))
    }
    return cells
  }
  for (let cell = 0; cell < size ** 2; cell++) {
    if (entries[cell] === '0' || entries[cell] !== solution[cell]) continue
    for (const neighbor of fogNeighborhoods(size)[cell]) cells.add(neighbor)
  }
  return cells
}

/** Cells where a correct placement can reveal more of the puzzle. */
export function fogRevealPlacements(
  visible: ReadonlySet<number>,
  fog?: FogDefinition,
  entries?: string,
  solution?: string,
  givens = solution ? '0'.repeat(solution.length) : '0'.repeat(81),
  size = solution ? Math.sqrt(solution.length) : 9,
): number[] {
  if (fog?.revealTriggers) {
    if (!entries || !solution) return []
    const correct = (cell: number) => givens[cell] !== '0' ? givens[cell] === solution[cell]
      : entries[cell] !== '0' && entries[cell] === solution[cell]
    const placements = new Set<number>()
    for (const trigger of fog.revealTriggers) {
      if (!trigger.revealCells.some(cell => !visible.has(cell))) continue
      for (const cell of trigger.triggerCells) {
        if (givens[cell] === '0' && entries[cell] === '0' && visible.has(cell) &&
          trigger.triggerCells.every(other => other === cell || correct(other))) placements.add(cell)
      }
    }
    return [...placements]
  }
  return fogNeighborhoods(size).flatMap((neighbors, cell) => neighbors.some(neighbor => !visible.has(neighbor)) ? [cell] : [])
}

/** Hide sized clues until their complete clue is visible. */
export function projectSizedFogRules(rules: readonly SizedConstraintRule[], visible: ReadonlySet<number>, size: number) {
  if (visible.size === size ** 2) return rules
  const allVisible = (cells: readonly number[]) => cells.every(cell => visible.has(cell))
  const allMarksVisible = (marks?: MarkedPairs) => marks?.pairs?.every(allVisible) ?? true
  const completeXv = visible.size === size ** 2 &&
    rules.every(rule => rule.type !== 'xv' || allMarksVisible(rule.five) && allMarksVisible(rule.ten))
  return rules.flatMap((rule): SizedConstraintRule[] => {
    if (rule.type === 'xv') {
      const five = visibleMarks(rule.five, visible, completeXv)
      const ten = visibleMarks(rule.ten, visible, completeXv)
      return five || ten ? [{ type: 'xv', ...(five && { five }), ...(ten && { ten }) }] : []
    }
    if (rule.type === 'kropki') {
      const consecutive = visibleMarks(rule.consecutive, visible, false)
      const ratioTwo = visibleMarks(rule.ratioTwo, visible, false)
      return consecutive || ratioTwo ? [{ type: 'kropki', ...(consecutive && { consecutive }), ...(ratioTwo && { ratioTwo }) }] : []
    }
    if (rule.type === 'arrow') return visible.has(rule.circle) && allVisible(rule.cells) ? [rule] : []
    if ('cells' in rule && allVisible(rule.cells)) return [rule]
    if (rule.type === 'killer-cages') {
      const cages = rule.cages.filter(cage => allVisible(cage.cells))
      return cages.length ? [{ type: 'killer-cages', cages }] : []
    }
    if (rule.type === 'quadruple' && quadrupleCells(rule.topLeft).every(cell => visible.has(cell))) return [rule]
    return []
  })
}

function visiblePaths(path: readonly number[], visible: ReadonlySet<number>): number[][] {
  const runs: number[][] = []
  let run: number[] = []
  for (const cell of path) {
    if (visible.has(cell)) run.push(cell)
    else {
      if (run.length > 1) runs.push(run)
      run = []
    }
  }
  if (run.length > 1) runs.push(run)
  return runs
}

function visibleMarks(marks: MarkedPairs | undefined, visible: ReadonlySet<number>, complete: boolean): MarkedPairs | undefined {
  const pairs = marks?.pairs?.filter(pair => pair.every(cell => visible.has(cell)))
  const negative = complete && marks?.negative === true
  return pairs?.length || negative ? { ...(pairs?.length && { pairs }), ...(negative && { negative }) } : undefined
}

/** A continuous patch of revealed shading identifies cells in the same group. */
function visibleShadedGroups(cells: readonly number[], visible: ReadonlySet<number>) {
  const remaining = new Set(cells.filter(cell => visible.has(cell)))
  const groups: number[][] = []
  for (const start of remaining) {
    const group = [start]
    remaining.delete(start)
    for (const cell of group) for (const neighbor of remaining) {
      if (cellsShareEdge(cell, neighbor)) {
        remaining.delete(neighbor)
        group.push(neighbor)
      }
    }
    if (group.length >= 2) groups.push(group)
  }
  return groups
}

/** The printed digits that lie entirely outside the fog. */
function visibleQuadrupleDigits(rule: Extract<VariantRule, { type: 'quadruple' | 'quadruple-sum' }>, visible: ReadonlySet<number>) {
  const cells = quadrupleCells(rule.topLeft)
  const count = rule.digits.length
  if (cells.every(cell => visible.has(cell))) return rule.digits
  if (count === 1) return []
  return rule.digits.filter((_, slot) => {
    // The one- and two-digit layouts are vertically centered. In the
    // three-digit layout the last digit is centered across the bottom cells.
    if (count === 2) return visible.has(cells[slot]) && visible.has(cells[slot + 2])
    if (count === 3 && slot === 2) return visible.has(cells[2]) && visible.has(cells[3])
    return visible.has(cells[slot])
  })
}

function extremaNeighbors(cell: number) {
  return [cell >= 9 ? cell - 9 : -1, cell < 72 ? cell + 9 : -1,
    cell % 9 > 0 ? cell - 1 : -1, cell % 9 < 8 ? cell + 1 : -1].filter(other => other >= 0)
}

function extremaVisible(cells: readonly number[], visible: ReadonlySet<number>) {
  return cells.every(cell => visible.has(cell) && extremaNeighbors(cell).every(other => visible.has(other)))
}

/** The puzzle facts the player can use. Exact verification uses the original definition. */
export function projectFogPuzzle(puzzle: VariantPuzzle, visible: ReadonlySet<number>): VariantPuzzle {
  if (visible.size === 81) return puzzle
  const rules = puzzle.rules ?? []
  const allVisible = (cells: readonly number[]) => cells.every(cell => visible.has(cell))
  const allMarksVisible = (marks?: MarkedPairs) => marks?.pairs?.every(allVisible) ?? true
  // A hidden marker can exempt an edge from a negative rule.
  const completeKropki = rules.every(rule => rule.type !== 'kropki' ||
    allMarksVisible(rule.consecutive) && allMarksVisible(rule.ratioTwo))
  const visibleKropkiDots = rules.flatMap(rule => rule.type === 'kropki'
    ? [...(rule.consecutive?.pairs ?? []), ...(rule.ratioTwo?.pairs ?? [])].filter(allVisible) : [])
  const completeXv = rules.every(rule => {
    if (rule.type === 'xv') return allMarksVisible(rule.five) && allMarksVisible(rule.ten)
    if (rule.type === 'adjacent-total' && (rule.sum === 5 || rule.sum === 10)) return allVisible(rule.cells)
    return true
  })
  const shown = rules.flatMap((rule): VariantRule[] => {
    switch (rule.type) {
      case 'parity': {
        const cells = rule.cells.filter(cell => visible.has(cell))
        return cells.length ? [{ ...rule, cells }] : []
      }
      case 'digit-restriction': {
        const cells = rule.cells.filter(cell => visible.has(cell))
        return cells.length ? [{ ...rule, cells }] : []
      }
      case 'killer-cages': {
        const cages = rule.cages.filter(cage => allVisible(cage.cells))
        return cages.length ? [{ type: 'killer-cages', cages }] : []
      }
      case 'alternative-cages': {
        const cages = rule.cages.filter(cage => allVisible(cage.cells))
        return cages.length ? [{ type: 'alternative-cages', cages }] : []
      }
      case 'row-indexer': {
        const cells = rule.cells.filter(cell => visible.has(cell))
        return cells.length ? [{ ...rule, cells }] : []
      }
      case 'double-arrow':
        return allVisible([...rule.ends, ...rule.cells]) ? [rule] : []
      case 'kropki': {
        const consecutive = visibleMarks(rule.consecutive, visible, completeKropki)
        const ratioTwo = visibleMarks(rule.ratioTwo, visible, completeKropki)
        return consecutive || ratioTwo ? [{ type: 'kropki', ...(consecutive && { consecutive }), ...(ratioTwo && { ratioTwo }) }] : []
      }
      case 'kropki-completeness': {
        const pairs = visibleKropkiCompletenessPairs(rule.pairs, visible, visibleKropkiDots)
        return pairs.length ? [{ type: 'kropki-completeness', pairs }] : []
      }
      case 'anti-kropki': {
        const pairs = rule.pairs.filter(pair => allVisible(pair))
        return pairs.length ? [{ type: 'anti-kropki', pairs }] : []
      }
      case 'labeled-dots': {
        const marks = rule.marks.filter(mark => allVisible(mark.cells))
        const negative = rule.negative && rules.every(other => other.type !== 'labeled-dots' ||
          other.relation !== rule.relation || other.marks.every(mark => allVisible(mark.cells)))
        return marks.length || negative ? [{ type: rule.type, relation: rule.relation, marks, ...(negative && { negative }) }] : []
      }
      case 'xv': {
        const five = visibleMarks(rule.five, visible, completeXv)
        const ten = visibleMarks(rule.ten, visible, completeXv)
        return five || ten ? [{ type: 'xv', ...(five && { five }), ...(ten && { ten }) }] : []
      }
      case 'lettered-quadruples': {
        const clues = rule.clues.filter(clue => allVisible(quadrupleCells(clue.topLeft)))
        return clues.length ? [{ ...rule, clues }] : []
      }
      case 'inside-grid': return allVisible(rule.rows.flat()) ? [rule] : []
      case 'distinct-cells':
        return allVisible(rule.cells) ? [rule] : visibleShadedGroups(rule.cells, visible).map(cells => ({ ...rule, cells }))
      case 'consecutive-run':
        if (rule.fromBulb) return allVisible(rule.cells) ? [rule] : []
        return visiblePaths(rule.cells, visible).map(cells => ({ ...rule, cells }))
      case 'whispers':
      case 'modular':
      case 'entropic':
      case 'same-parity-line':
      case 'parity-line':
        // Every contiguous run keeps the original pairwise phase relationships.
        return allVisible(rule.cells) ? [rule] : visiblePaths(rule.cells, visible).map(cells => ({ ...rule, cells }))
      case 'ambiguous-lines': {
        const lines = rule.lines.filter(line => allVisible(line.cells))
        return lines.length ? [{ ...rule, lines }] : []
      }
      case 'copycat':
        return rule.lines.every(allVisible) ? [rule] : []
      case 'clone': {
        const groups = rule.groups.filter(allVisible)
        return groups.length ? [{ ...rule, groups }] : []
      }
      case 'diagonal':
        return allVisible(Array.from({ length: 9 }, (_, i) => rule.diagonal === 'main' ? 10 * i : 8 * (i + 1))) ? [rule] : []
      case 'quadruple': case 'quadruple-sum': {
        const digits = visibleQuadrupleDigits(rule, visible)
        // Each exposed digit must still occur somewhere in the four cells.
        return digits.length ? [{ ...rule, digits }] : []
      }
      case 'inequality':
        return allVisible([rule.less, rule.greater]) ? [rule] : []
      case 'minimum': case 'maximum': {
        if (extremaVisible(rule.cells, visible)) return [rule]
        const skipped = rule.ignoreMarkedNeighbors ? new Set(rule.cells) : undefined
        const minimum = rule.type === 'minimum'
        // A comparison needs both cells visible, including any mark that exempts their shared edge.
        return rule.cells.flatMap(cell => visible.has(cell)
          ? extremaNeighbors(cell).filter(other => visible.has(other) && !skipped?.has(other)).map(other => ({
              type: 'inequality', less: minimum ? cell : other, greater: minimum ? other : cell,
            }))
          : [])
      }
      case 'arrow': case 'average-arrow': case 'product-arrow':
        return visible.has(rule.circle) && allVisible(rule.cells) ? [rule] : []
      case 'pill-arrow':
        return allVisible(rule.pill) && allVisible(rule.cells) ? [rule] : []
      case 'numbered-room':
        return allVisible(rule.cells) ? [rule] : []
      case 'numbered-room-pill-arrow': {
        const sourceCells = (source: typeof rule.pill[number]) => source.type === 'cell' ? [source.cell] : source.cells
        return rule.pill.concat(rule.shaft).every(source => allVisible(sourceCells(source))) ? [rule] : []
      }
      case 'non-consecutive':
        return !rule.except || rule.except.every(allVisible) ? [rule] : []
      case 'anti-knight':
      case 'conditional-neighbor':
      case 'anti-king':
      case 'global-entropy':
      case 'sandwich':
      case 'sandwich-region':
      case 'border-sum':
      case 'little-killer':
      case 'x-sum':
      case 'skyscrapers':
        // The fog covers the grid. Outside labels and their directions are public.
        return [rule]
      case 'aqre':
        // Shading regions and their indicators cross ordinary cell visibility boundaries.
        return rule.regions.every(region => allVisible(region.cells)) ? [rule] : []
      case 'kurodoko':
      case 'colored-groups':
        return allVisible(rule.clueCells) ? [rule] : []
      case 'killer-nonogram':
        return visible.size === 81 ? [rule] : []
      case 'doublers':
      case 'halvers':
      case 'nudges':
        return [rule]
      case 'neighbor-match':
        return rule.clues.every(({ cell }) => {
          const neighbors = [cell - 9, cell + 9, cell - 1, cell + 1].filter(neighbor =>
            neighbor >= 0 && neighbor < 81 &&
            (Math.floor(neighbor / 9) === Math.floor(cell / 9) || neighbor % 9 === cell % 9))
          return visible.has(cell) && allVisible(neighbors)
        }) ? [rule] : []
      case 'unknown-cage-sums':
        return rule.cages.every(allVisible) ? [rule] : []
      case 'distant-neighbors':
        return allVisible(rule.markedCells) ? [rule] : []
      case 'knight-pair-relations': {
        const pairs = rule.pairs.filter(allVisible)
        return pairs.length ? [{ type: rule.type, pairs }] : []
      }
      case 'kropki-counter':
        return []
      default:
        return allVisible(rule.cells) ? [rule] : []
    }
  })
  const givens = [...puzzle.givens].map((digit, cell) => visible.has(cell) ? digit : '0').join('')
  return { ...puzzle, givens, rules: shown }
}

const lineFragments = {
  between: 'Between line', lockout: 'Lockout Line', 'consecutive-run': 'Consecutive Line', entropic: 'Entropic line', modular: 'Modular line', palindrome: 'Palindrome line',
  copycat: 'Copycat line',
  'ambiguous-lines': 'Ambiguous line',
  'double-arrow': 'Double Arrow line',
  renban: 'Renban line', 'region-sum': 'Region Sum line', thermometer: 'thermometer', 'slow-thermometer': 'Slow Thermometer', 'bulbless-thermometer': 'Bulbless Thermometer', whispers: 'Whispers line',
  'same-parity-line': 'Same-Parity Line', 'parity-line': 'Alternating-Parity Line',
} as const

/** Describe visible fragments without inferring the clues' covered digits or cells. */
export function fogFragmentLabels(rules: readonly VariantRule[], visible: ReadonlySet<number>) {
  const labels: string[][] = Array.from({ length: 81 }, () => [])
  const addFragment = (cells: readonly number[], description: string) => {
    if (cells.every(cell => visible.has(cell))) return
    for (const cell of new Set(cells)) if (visible.has(cell)) labels[cell].push(description)
  }
  for (const rule of rules) {
    switch (rule.type) {
      case 'killer-cages':
        for (const { cells, sum } of rule.cages) {
          if (cells.every(cell => visible.has(cell))) continue
          const corner = Math.min(...cells)
          for (const cell of cells) if (visible.has(cell)) labels[cell].push(cell === corner
            ? `cage total ${sum}, outline continues under fog` : 'cage outline continues under fog')
        }
        break
      case 'quadruple': case 'quadruple-sum':
        if (!visibleQuadrupleDigits(rule, visible).length) {
          addFragment(quadrupleCells(rule.topLeft), rule.type === 'quadruple-sum' ? 'part of a Quad-Arrows clue' : 'part of a Quadruple clue')
        }
        break
      case 'double-arrow':
        addFragment([...rule.ends, ...rule.cells], `part of a ${lineFragments[rule.type]}`)
        break
      case 'between': case 'lockout': case 'consecutive-run': case 'entropic': case 'modular': case 'palindrome':
      case 'renban': case 'region-sum': case 'thermometer': case 'slow-thermometer': case 'bulbless-thermometer': case 'whispers': case 'same-parity-line': case 'parity-line':
        addFragment(rule.cells, `part of a ${lineFragments[rule.type]}`)
        break
      case 'ambiguous-lines':
        for (const line of rule.lines) addFragment(line.cells, `part of an ${lineFragments[rule.type]}`)
        break
      case 'copycat':
        for (const line of rule.lines) addFragment(line, `part of a ${lineFragments[rule.type]}`)
        break
      case 'fast-thermometer':
        addFragment(rule.cells, `part of a Fast Thermometer with a minimum increase of ${rule.minStep} per step`)
        break
      case 'lettered-quadruples':
        for (const clue of rule.clues) addFragment(quadrupleCells(clue.topLeft), 'part of a lettered Quadruple')
        break
      case 'inside-grid':
        addFragment(rule.rows.flat(), 'part of an Inside Grid')
        break
      case 'distinct-cells':
        addFragment(rule.cells, 'part of a shaded group')
        break
      case 'pill-arrow':
        addFragment([...rule.pill, ...rule.cells], 'part of a Pill Arrow clue')
        break
      case 'numbered-room':
        addFragment(rule.cells, 'part of a Numbered Room clue')
        break
      case 'numbered-room-pill-arrow': {
        const sourceCells = (source: typeof rule.pill[number]) => source.type === 'cell' ? [source.cell] : source.cells
        addFragment([...rule.pill, ...rule.shaft].flatMap(sourceCells), 'part of a Numbered Room Pill Arrow clue')
        break
      }
      case 'arrow': case 'average-arrow': case 'product-arrow':
        addFragment([rule.circle, ...rule.cells], rule.type === 'average-arrow' ? 'part of an Average Arrow clue' :
          rule.type === 'product-arrow' ? 'part of a Product Arrow clue' : 'part of an Arrow clue')
        break
      case 'minimum': case 'maximum':
        if (!extremaVisible(rule.cells, visible)) {
          const name = rule.type === 'minimum' ? 'Minimum mark' : 'Maximum mark'
          for (const cell of rule.cells) if (visible.has(cell)) labels[cell].push(name)
        }
        break
      case 'labeled-dots':
        for (const mark of rule.marks) addFragment(mark.cells, rule.relation === 'ratio' ? 'part of a black dot' : 'part of a white dot')
        break
      case 'kropki':
        for (const pair of rule.consecutive?.pairs ?? []) addFragment(pair, 'part of a white dot')
        for (const pair of rule.ratioTwo?.pairs ?? []) addFragment(pair, 'part of a black dot')
        break
      case 'kropki-completeness': break
      case 'anti-kropki':
        for (const pair of rule.pairs) addFragment(pair, 'part of a red dot')
        break
      case 'xv':
        for (const pair of [...(rule.five?.pairs ?? []), ...(rule.ten?.pairs ?? [])]) addFragment(pair, 'part of a sum clue')
        break
      case 'adjacent-total':
        addFragment(rule.cells, 'part of a sum clue')
        break
      case 'knight-pair-relations':
        for (const pair of rule.pairs) addFragment(pair, 'part of a knight-pair relation')
        break
      case 'inequality':
        addFragment([rule.less, rule.greater], 'part of an inequality sign')
        break
    }
  }
  return labels
}

type FogViewBase = { entries: string; cells: ReadonlySet<number>; givens: string; size: number; cellColors?: ImportedCellColors }
export type VariantFogView = FogViewBase & { puzzle: VariantPuzzle }
export type SizedFogView = FogViewBase & { sizedRules: readonly SizedConstraintRule[] }
export type FogView = VariantFogView | SizedFogView
type FogPuzzle = Pick<VariantGame, 'puzzle' | 'fog'> & Partial<Pick<VariantGame, 'solution'>>
const fogViews = new WeakMap<object, FogView>()
const sizedFogViews = new WeakMap<object, { entries: string; givens: string; view: SizedFogView }>()
const emptyEntries = '0'.repeat(81)
const fullFogViews = new Map<number, ReadonlySet<number>>()

function allFogCells(size: number) {
  let cells = fullFogViews.get(size)
  if (!cells) {
    cells = new Set(Array.from({ length: size ** 2 }, (_, cell) => cell))
    fullFogViews.set(size, cells)
  }
  return cells
}

function visibleGivens(givens: string, cells: ReadonlySet<number>) {
  return [...givens].map((digit, cell) => cells.has(cell) ? digit : '0').join('')
}

/** Derive the current view from immutable puzzle data and the saved position. */
export function fogView(variant: FogPuzzle | undefined, entries = emptyEntries): VariantFogView | undefined {
  if (!variant?.fog) return
  const cached = fogViews.get(variant)
  if (cached?.entries === entries && 'puzzle' in cached) return cached
  const { solution } = variant
  const complete = solution && [...solution].every((digit, cell) =>
    digit === (variant.puzzle.givens[cell] === '0' ? entries[cell] : variant.puzzle.givens[cell]))
  const cells = complete ? allFogCells(9) : solution
    ? revealedFogCells(variant.fog, entries, solution, variant.puzzle.givens)
    : new Set(variant.fog.initialCells)
  const { cellColors } = variant.fog
  const puzzle = projectFogPuzzle(variant.puzzle, cells)
  const view: VariantFogView = { entries, cells, size: 9, givens: puzzle.givens, puzzle,
    ...(cellColors && { cellColors: Object.fromEntries(Object.entries(cellColors).filter(([cell]) => cells.has(Number(cell)))) }),
  }
  fogViews.set(variant, view)
  return view
}

/** Derive a sized-grid fog view from the saved solution and entry string. */
export function sizedFogView(
  grid: Pick<SizedGrid, 'size'>,
  sized: { rules: readonly SizedConstraintRule[]; solution?: string; fog?: FogDefinition } | undefined,
  entries = '0'.repeat(grid.size ** 2),
  givens = '0'.repeat(grid.size ** 2),
): SizedFogView | undefined {
  if (!sized?.fog) return
  const cached = sizedFogViews.get(sized)
  if (cached?.entries === entries && cached.givens === givens) return cached.view
  const complete = sized.solution !== undefined && [...sized.solution].every((digit, cell) =>
    digit === (givens[cell] === '0' ? entries[cell] : givens[cell]))
  const cells = complete ? allFogCells(grid.size) : sized.solution
    ? revealedFogCells(sized.fog, entries, sized.solution, givens, grid.size)
    : new Set(sized.fog.initialCells)
  const view: SizedFogView = {
    entries, cells, size: grid.size, givens: visibleGivens(givens, cells),
    sizedRules: projectSizedFogRules(sized.rules, cells, grid.size),
  }
  sizedFogViews.set(sized, { entries, givens, view })
  return view
}

export function playVariantPuzzle(variant: VariantGame | undefined, entries?: string): VariantPuzzle | undefined {
  return fogView(variant, entries)?.puzzle ?? variant?.puzzle
}



