import { cornerKropkiAllows, cornerKropkiKinds, cornerPairs, validCornerKropki } from './corner-kropki.ts'
import { sizedQuadrupleState, validSizedQuadruple } from './sized-quadruple.ts'
import { PUZZLE_VARIANTS } from './variants.ts'
import { isSizedSumEnd, linkedDoubleArrowConflicts, sizedSumEndCells, sizedSumEndKey } from './sized-linked-double-arrow.ts'
import { nonogramState, validNonogramRule } from './sized-nonogram.ts'
import { skyscrapersState, validSizedSkyscrapersRule } from './sized-skyscrapers.ts'
import { runEngine, type EngineRequest, type EngineResult, type EngineRunner, type MarkedPairs, type SizedConstraintPosition, type SizedConstraintRule } from './engine.ts'
import { conflictsOf } from './game.ts'
import { isGridText, gridCellsShareEdge, gridCellsShareEdgeOrCorner, gridDiagonalCells, gridValueOffset, kropkiDigitExclusions, rowColumnSumTotal, sizedClassicPosition, type SizedGrid } from './grid.ts'
import { positionDigit, positionText } from './digit-symbols.ts'
import { sizedRegionSumParts } from './region-sum.ts'
import { tenLineConflict, TEN_LINE_RULE } from './ten-line.ts'
import { sizedKillerState, validSizedKillerRule } from './sized-killer.ts'
import { validation } from './puzzle-validation.ts'
import { validRowEquation } from './row-equation.ts'
import { FRACTIONAL_REGIONS_DESCRIPTION, validFractionalRegions } from './fractional-regions.ts'
import { algebraicLabel, parseAlgebraicTotal } from './algebraic-cages.ts'
import { isMinesweeperRule } from './minesweeper.ts'
import type { VariantRuleSection } from './variants.ts'
import { isFogDefinition, type FogDefinition } from './fog.ts'

export type SizedRuleDefinition = { grid: SizedGrid; givens: string; rules: readonly SizedConstraintRule[]; author?: string; fog?: FogDefinition; authoredSolution?: string; authoredSolutionOnly?: true }
export type SizedRuleGame = Pick<SizedRuleDefinition, 'rules' | 'author' | 'fog'> & { solution: string }

export function isSizedRuleAuthor(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= 72
}

function validSizedSandwich(rule: Record<string, unknown>, size: number, valueOffset: number) {
  if (Object.keys(rule).some(key => !['type', 'cells', 'direction', 'sum'].includes(key)) || Object.keys(rule).length !== 4 ||
    !['north', 'east', 'south', 'west'].includes(String(rule.direction)) ||
    !Array.isArray(rule.cells) || rule.cells.length !== size ||
    rule.cells.some(cell => !Number.isInteger(cell) || Number(cell) < 0 || Number(cell) >= size ** 2) ||
    new Set(rule.cells).size !== size || !Number.isInteger(rule.sum) || Number(rule.sum) < 0 ||
    Number(rule.sum) > (size - 2) * (size + 1 - 2 * valueOffset) / 2) return false
  const cells = rule.cells as number[]
  const first = cells[0]
  const direction = rule.direction
  return direction === 'north' ? Math.floor(first / size) === size - 1 && cells.every((cell, index) => cell === first - index * size)
    : direction === 'south' ? Math.floor(first / size) === 0 && cells.every((cell, index) => cell === first + index * size)
      : direction === 'east' ? first % size === 0 && cells.every((cell, index) => cell === first + index)
        : first % size === size - 1 && cells.every((cell, index) => cell === first - index)
}

function validKropkiMarks(value: unknown, size: number): value is MarkedPairs {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
    Object.keys(value).some(key => key !== 'pairs' && key !== 'negative')) return false
  const { negative, pairs } = value as MarkedPairs
  return (negative === undefined || typeof negative === 'boolean') &&
    (pairs === undefined || Array.isArray(pairs) && pairs.length <= 2 * size * (size - 1) &&
      pairs.every(pair => Array.isArray(pair) && pair.length === 2 &&
        pair.every(cell => Number.isInteger(cell) && cell >= 0 && cell < size ** 2) &&
        gridCellsShareEdge(pair[0], pair[1], size)))
}

export function isSizedRuleList(value: unknown, grid: SizedGrid, displayOnly = false): value is SizedRuleDefinition['rules'] {
  return isSizedRuleListWithDisplayRules(value, grid, displayOnly)
}

function isSizedRuleListWithDisplayRules(value: unknown, grid: SizedGrid, displayOnly: boolean): value is SizedRuleDefinition['rules'] {
  const { size } = grid
  if (!Array.isArray(value) || value.length > 128) return false
  if (value.filter(rule => rule && typeof rule === 'object' && !Array.isArray(rule) && rule.type === 'minesweeper').length > 1) return false
  const occupiedCages = new Set<number>()
  return value.filter(rule => rule?.type === 'all-arrows-given').length <= 1 && value.every(rule => {
    if (!rule || typeof rule !== 'object' || Array.isArray(rule)) return false
    if (rule.type === 'minesweeper') return isMinesweeperRule(rule, grid)
    if (rule.type === 'all-arrows-given') return Object.keys(rule).length === 1 && size === 6 && gridValueOffset(grid) === 0
    if (rule.type === 'constraint-alternatives') {
      const hasAlgebraicDisplayCage = Array.isArray(rule.displayRules) && rule.displayRules.some((item: unknown) =>
        !!item && typeof item === 'object' && !Array.isArray(item) && (item as { type?: unknown }).type === 'algebraic-cage')
      if (hasAlgebraicDisplayCage !== (rule.family === 'shared-algebraic-killer-total')) return false
      return Object.keys(rule).every(key => ['type', 'family', 'choices', 'choiceLabels', 'displayRules', 'circleDigits'].includes(key)) &&
        (rule.circleDigits === undefined || rule.family === 'counting-circles' && Array.isArray(rule.circleDigits) &&
          rule.circleDigits.length > 0 && rule.circleDigits.length <= size ** 2 &&
          rule.circleDigits.every((digit: unknown) => Number.isInteger(digit) && Number(digit) >= 1 && Number(digit) <= size)) &&
        typeof rule.family === 'string' && /^[a-z][a-z0-9-]{0,31}$/i.test(rule.family) &&
        Array.isArray(rule.choices) && rule.choices.length >= 1 && rule.choices.length <= 64 &&
        (rule.choiceLabels === undefined || Array.isArray(rule.choiceLabels) && rule.choiceLabels.length === rule.choices.length &&
          rule.choiceLabels.every((label: unknown) => typeof label === 'string' && !!label.trim() && label.length <= 96)) &&
        rule.choices.every((choice: unknown) => Array.isArray(choice) && choice.length > 0 && choice.length <= 128 &&
          choice.every((item: unknown) => !!item && typeof item === 'object' && !Array.isArray(item) &&
            (item as { type?: unknown }).type !== 'constraint-alternatives' && (item as { type?: unknown }).type !== 'minesweeper') && isSizedRuleListWithDisplayRules(choice, grid, false)) &&
        (rule.displayRules === undefined || Array.isArray(rule.displayRules) && rule.displayRules.length > 0 &&
          rule.displayRules.every((item: unknown) => !!item && typeof item === 'object' && !Array.isArray(item) &&
            (item as { type?: unknown }).type !== 'constraint-alternatives' && (item as { type?: unknown }).type !== 'minesweeper') && isSizedRuleListWithDisplayRules(rule.displayRules, grid, true))
    }
    if (rule.type === 'algebraic-cage') {
      const total = rule.total
      const label = typeof rule.label === 'string' ? rule.label : ''
      const parsed = parseAlgebraicTotal(label)
      if (!displayOnly || Object.keys(rule).length !== 4 ||
        Object.keys(rule).some(key => !['type', 'cells', 'total', 'label'].includes(key)) ||
        !Array.isArray(rule.cells) || rule.cells.length < 1 || rule.cells.length > size ||
        rule.cells.some((cell: number) => !Number.isInteger(cell) || cell < 0 || cell >= size ** 2 || occupiedCages.has(cell)) ||
        new Set(rule.cells).size !== rule.cells.length || !parsed || algebraicLabel(parsed) !== label ||
        !total || typeof total !== 'object' || Array.isArray(total) ||
        parsed.type === 'fixed' && (Object.keys(total).length !== 2 || total.type !== 'fixed' || total.value !== parsed.value) ||
        parsed.type === 'variable' && (Object.keys(total).length !== 3 || total.type !== 'variable' ||
          total.name !== parsed.name || total.offset !== parsed.offset)) return false
      rule.cells.forEach((cell: number) => occupiedCages.add(cell))
      return true
    }
    if (rule.type === 'source-note') return Object.keys(rule).length === 3 && size === 9 &&
      typeof rule.title === 'string' && !!rule.title.trim() && rule.title.length <= 72 &&
      typeof rule.description === 'string' && !!rule.description.trim() && rule.description.length <= 320
    if (rule.type === 'outside-text') {
      const cells = Array.isArray(rule.cells) ? rule.cells as number[] : []
      if (Object.keys(rule).some(key => !['type', 'direction', 'cells', 'label', 'firstThreeDigits'].includes(key)) ||
        Object.keys(rule).length !== (rule.firstThreeDigits === undefined ? 4 : 5) ||
        typeof rule.label !== 'string' || !rule.label.trim() || rule.label.length > 16 ||
        !['north-east', 'south-east', 'south-west', 'north-west'].includes(String(rule.direction)) ||
        cells.length < 1 || cells.length > size || cells.some(cell => !Number.isInteger(cell) || cell < 0 || cell >= size ** 2) ||
        new Set(cells).size !== cells.length ||
        rule.firstThreeDigits !== undefined && (!Array.isArray(rule.firstThreeDigits) ||
          rule.firstThreeDigits.length < 1 || rule.firstThreeDigits.length > 3 ||
          rule.firstThreeDigits.some((digit: unknown) => !Number.isInteger(digit) || Number(digit) < 1 || Number(digit) > size) ||
          new Set(rule.firstThreeDigits).size !== rule.firstThreeDigits.length ||
          cells.length < 3 || !/^[1-9]{1,3}$/.test(rule.label) ||
          JSON.stringify([...new Set(Array.from(rule.label, Number))]) !== JSON.stringify(rule.firstThreeDigits))) return false
      const [dr, dc] = rule.direction === 'north-east' ? [-1, 1] : rule.direction === 'south-east' ? [1, 1]
        : rule.direction === 'south-west' ? [1, -1] : [-1, -1]
      const first = cells[0], row = Math.floor(first / size), column = first % size
      return (row - dr < 0 || row - dr >= size || column - dc < 0 || column - dc >= size) &&
        cells.every((cell, index) => cell === (row + dr * index) * size + column + dc * index) &&
        (row + dr * cells.length < 0 || row + dr * cells.length >= size || column + dc * cells.length < 0 || column + dc * cells.length >= size)
    }
    if (rule.type === 'minimum' || rule.type === 'maximum') {
      const allowedKeys = rule.type === 'maximum'
        ? ['type', 'cells', 'ignoreMarkedNeighbors', 'shaded'] : ['type', 'cells', 'ignoreMarkedNeighbors']
      return Object.keys(rule).every(key => allowedKeys.includes(key)) &&
        (rule.ignoreMarkedNeighbors === undefined || typeof rule.ignoreMarkedNeighbors === 'boolean') &&
        (rule.shaded === undefined || rule.type === 'maximum' && rule.shaded === true) &&
        Array.isArray(rule.cells) && rule.cells.length > 0 && rule.cells.length <= size ** 2 &&
        rule.cells.every((cell: unknown) => Number.isInteger(cell) && Number(cell) >= 0 && Number(cell) < size ** 2) &&
        new Set(rule.cells).size === rule.cells.length
    }
    if (rule.type === 'fractional-regions') return Object.keys(rule).length === 2 &&
      'noRegions' in grid && validFractionalRegions(rule.pieces, size, 0)
    if (rule.type === 'little-killer') {
      const cells = Array.isArray(rule.cells) ? rule.cells as number[] : []
      const direction = rule.direction
      if (Object.keys(rule).length !== 4 || typeof direction !== 'string' || !['north-east', 'south-east', 'south-west', 'north-west'].includes(direction) ||
        cells.length < 1 || cells.length > size ||
        cells.some((cell: number) => !Number.isInteger(cell) || cell < 0 || cell >= size ** 2) ||
        new Set(cells).size !== cells.length || !Number.isInteger(rule.sum) || Number(rule.sum) < cells.length || Number(rule.sum) > size * cells.length) return false
      const [dr, dc] = direction === 'north-east' ? [-1, 1] : direction === 'south-east' ? [1, 1]
        : direction === 'south-west' ? [1, -1] : [-1, -1]
      const first = cells[0]
      const row = Math.floor(first / size), column = first % size
      if (row - dr >= 0 && row - dr < size && column - dc >= 0 && column - dc < size) return false
      return cells.every((cell: number, index: number) => cell === (row + dr * index) * size + column + dc * index) &&
        (row + dr * rule.cells.length < 0 || row + dr * rule.cells.length >= size ||
          column + dc * rule.cells.length < 0 || column + dc * rule.cells.length >= size)
    }
    if (rule.type === 'sum-modulo') {
      const cells = Array.isArray(rule.cells) ? rule.cells as number[] : []
      if (Object.keys(rule).length !== 4 || !Number.isInteger(rule.modulus) || rule.modulus < 2 || rule.modulus > 16 ||
        !Number.isInteger(rule.remainder) || rule.remainder < 0 || rule.remainder >= rule.modulus ||
        cells.length === 0 || cells.length > size ||
        cells.some(cell => !Number.isInteger(cell) || cell < 0 || cell >= size ** 2) || new Set(cells).size !== cells.length) return false
      if (cells.length === 1) return true
      const first = cells[0], row = Math.floor(first / size), column = first % size
      const dr = Math.sign(Math.floor(cells[1] / size) - row), dc = Math.sign(cells[1] % size - column)
      return Math.abs(Math.floor(cells[1] / size) - row) === 1 && Math.abs(cells[1] % size - column) === 1 &&
        cells.every((cell, index) => cell === (row + dr * index) * size + column + dc * index) &&
        (row + dr * cells.length < 0 || row + dr * cells.length >= size || column + dc * cells.length < 0 || column + dc * cells.length >= size)
    }
    if (rule.type === 'crust') {
      if (Object.keys(rule).some(key => !['type', 'clues', 'sharedRegion', 'fixedEdges'].includes(key)) ||
        !Array.isArray(rule.clues) || rule.clues.length === 0 ||
        rule.clues.length > 4 * size || !('noRegions' in grid)) return false
      const validEdgePair = (value: unknown): value is readonly [number, number] => Array.isArray(value) && value.length === 2 &&
        value.every(cell => Number.isInteger(cell) && cell >= 0 && cell < size ** 2) && value[0] !== value[1] &&
        gridCellsShareEdge(value[0], value[1], size)
      if (rule.sharedRegion !== undefined && (!Array.isArray(rule.sharedRegion) || rule.sharedRegion.length !== 2 ||
        rule.sharedRegion.some((cell: unknown) => !Number.isInteger(cell) || typeof cell !== 'number' || cell < 0 || cell >= size ** 2) ||
        rule.sharedRegion[0] === rule.sharedRegion[1])) return false
      if (rule.fixedEdges !== undefined && (!Array.isArray(rule.fixedEdges) || rule.fixedEdges.length > 2 * size * (size - 1) ||
        !rule.fixedEdges.every(validEdgePair) ||
        new Set(rule.fixedEdges.map(([a, b]: [number, number]) => `${Math.min(a, b)}:${Math.max(a, b)}`)).size !== rule.fixedEdges.length)) return false
      const seen = new Set<string>()
      return rule.clues.every((clue: unknown) => {
        if (!clue || typeof clue !== 'object' || Array.isArray(clue)) return false
        const item = clue as Record<string, unknown>
        if (Object.keys(item).some(key => !['direction', 'cells', 'sum', 'crossed'].includes(key)) ||
          !['north', 'east', 'south', 'west'].includes(String(item.direction)) ||
          !Array.isArray(item.cells) || item.cells.length !== size ||
          item.cells.some(cell => !Number.isInteger(cell) || Number(cell) < 0 || Number(cell) >= size ** 2) ||
          !Number.isInteger(item.sum) || Number(item.sum) < 1 || Number(item.sum) > size * (size + 1) / 2 ||
          item.crossed !== undefined && (!Number.isInteger(item.crossed) || Number(item.crossed) < 0 || Number(item.crossed) >= size)) return false
        const cells = item.cells as number[]
        const direction = item.direction
        const first = cells[0]
        const valid = direction === 'north' ? Math.floor(first / size) === size - 1 && cells.every((cell, i) => cell === first - i * size)
          : direction === 'south' ? Math.floor(first / size) === 0 && cells.every((cell, i) => cell === first + i * size)
            : direction === 'east' ? first % size === 0 && cells.every((cell, i) => cell === first + i)
              : first % size === size - 1 && cells.every((cell, i) => cell === first - i)
        const key = `${direction}:${first}`
        if (!valid || seen.has(key)) return false
        seen.add(key)
        return true
      })
    }
    if (rule.type === 'chaos-construction') {
      const validEdgePair = (value: unknown): value is readonly [number, number] => Array.isArray(value) && value.length === 2 &&
        value.every(cell => Number.isInteger(cell) && cell >= 0 && cell < size ** 2) && value[0] !== value[1] &&
        gridCellsShareEdge(value[0], value[1], size)
      if (Object.keys(rule).some(key => !['type', 'boundaryClues'].includes(key)) ||
        !('noRegions' in grid) || size !== 6 ||
        rule.boundaryClues !== undefined && (!Array.isArray(rule.boundaryClues) || rule.boundaryClues.length > 2 * size * (size - 1) ||
          !rule.boundaryClues.every(validEdgePair) ||
          new Set(rule.boundaryClues.map(([a, b]: [number, number]) => `${Math.min(a, b)}:${Math.max(a, b)}`)).size !== rule.boundaryClues.length)) return false
      return true
    }
    if (rule.type === 'anti-knight' || rule.type === 'anti-king') return Object.keys(rule).length === 1
    if (rule.type === 'same-parity-line' || rule.type === 'parity-line') return Object.keys(rule).length === 2 && Array.isArray(rule.cells) &&
      rule.cells.length >= 2 && rule.cells.length <= size ** 2 &&
      rule.cells.every((cell: unknown) => Number.isInteger(cell) && Number(cell) >= 0 && Number(cell) < size ** 2) &&
      new Set(rule.cells).size === rule.cells.length && rule.cells.every((cell: number, index: number) =>
        index === 0 || gridCellsShareEdgeOrCorner(rule.cells[index - 1], cell, size))
    if (rule.type === 'palindrome') return Object.keys(rule).length === 2 && Array.isArray(rule.cells) &&
      rule.cells.length >= 2 && rule.cells.length <= size ** 2 &&
      rule.cells.every((cell: unknown) => Number.isInteger(cell) && Number(cell) >= 0 && Number(cell) < size ** 2) &&
      new Set(rule.cells).size === rule.cells.length && rule.cells.every((cell: number, index: number) =>
        index === 0 || gridCellsShareEdgeOrCorner(rule.cells[index - 1], cell, size))
    if (rule.type === 'clone') return Object.keys(rule).length === 2 && Array.isArray(rule.groups) &&
      rule.groups.length > 0 && rule.groups.length <= size ** 2 && rule.groups.every((group: unknown) =>
        Array.isArray(group) && group.length >= 2 && group.length <= size ** 2 &&
        group.every((cell: unknown) => Number.isInteger(cell) && Number(cell) >= 0 && Number(cell) < size ** 2) &&
        new Set(group).size === group.length)
    if (rule.type === 'digit-restriction') return Object.keys(rule).every(key =>
      ['type', 'cells', 'digits', 'shape'].includes(key)) && Array.isArray(rule.cells) && rule.cells.length > 0 &&
      rule.cells.every((cell: unknown) => Number.isInteger(cell) && Number(cell) >= 0 && Number(cell) < size ** 2) &&
      new Set(rule.cells).size === rule.cells.length && Array.isArray(rule.digits) && rule.digits.length > 0 &&
      rule.digits.every((digit: unknown) => Number.isInteger(digit) && Number(digit) >= 1 && Number(digit) <= size) &&
      new Set(rule.digits).size === rule.digits.length && ['circle', 'cross', 'square'].includes(rule.shape)
    if (rule.type === 'zipper') return Object.keys(rule).length === 2 &&
      Array.isArray(rule.cells) && rule.cells.length >= 3 && rule.cells.length <= size ** 2 &&
      rule.cells.every((cell: unknown) => Number.isInteger(cell) && Number(cell) >= 0 && Number(cell) < size ** 2) &&
      new Set(rule.cells).size === rule.cells.length
    if (rule.type === 'ten-line') return Object.keys(rule).every(key => key === 'type' || key === 'cells' || key === 'color') &&
      Array.isArray(rule.cells) && rule.cells.length > 0 && rule.cells.length <= size ** 2 &&
      rule.cells.every((cell: unknown) => Number.isInteger(cell) && Number(cell) >= 0 && Number(cell) < size ** 2) &&
      new Set(rule.cells).size === rule.cells.length && rule.cells.every((cell: number, index: number) =>
        index === 0 || gridCellsShareEdgeOrCorner(rule.cells[index - 1], cell, size)) &&
      (rule.color === undefined || typeof rule.color === 'string' && /^#[\da-f]{3,8}$/i.test(rule.color))
    if (rule.type === 'nabner') return Object.keys(rule).every(key => ['type', 'cells', 'color'].includes(key)) &&
      Array.isArray(rule.cells) && rule.cells.length >= 2 && rule.cells.length <= Math.ceil(size / 2) &&
      rule.cells.every((cell: unknown) => Number.isInteger(cell) && Number(cell) >= 0 && Number(cell) < size ** 2) &&
      new Set(rule.cells).size === rule.cells.length &&
      (rule.color === undefined || typeof rule.color === 'string' && /^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.test(rule.color))
    if (rule.type === 'line-assignments') {
      if (Object.keys(rule).length !== 3 || !Array.isArray(rule.paths) || !Array.isArray(rule.types) ||
        rule.paths.length !== rule.types.length || rule.types.length < 2 || rule.types.length > 3) return false
      const paths = rule.paths as unknown[]
      const samePath = (a: unknown[], b: unknown[]) => a.length === b.length && a.every((cell, index) => cell === b[index])
      if (!paths.every(path => Array.isArray(path) && path.length >= 2 && path.length <= size ** 2 &&
        path.every(cell => Number.isInteger(cell) && Number(cell) >= 0 && Number(cell) < size ** 2) &&
        new Set(path).size === path.length) || paths.some((path, index) => paths.slice(0, index).some(previous =>
        samePath(path as unknown[], previous as unknown[]) || samePath(path as unknown[], [...previous as unknown[]].reverse())))) return false
      const kinds = new Set<string>()
      return (rule.types as unknown[]).every(type => {
        if (!type || typeof type !== 'object' || Array.isArray(type)) return false
        const item = type as Record<string, unknown>
        if (item.type === 'entropic') {
          if (Object.keys(item).length !== 2 || !Array.isArray(item.groups) || item.groups.length !== 3 ||
            !item.groups.every(group => Array.isArray(group) && group.length > 0 && group.every(digit =>
              Number.isInteger(digit) && Number(digit) >= 1 && Number(digit) <= size))) return false
          const digits = item.groups.flat() as number[]
          if (digits.length !== size || new Set(digits).size !== size) return false
        } else if (item.type === 'region-sum') {
          if (Object.keys(item).length !== 1 || 'noRegions' in grid) return false
        } else if (item.type === 'renban') {
          if (Object.keys(item).length !== 1) return false
        } else return false
        if (kinds.has(String(item.type))) return false
        kinds.add(String(item.type))
        return true
      })
    }
    if (rule.type === 'entropic') {
      if (Object.keys(rule).some(key => !['type', 'cells', 'groups'].includes(key)) ||
        !Array.isArray(rule.cells) || rule.cells.length < 3 || rule.cells.length > size ** 2 + 1 ||
        rule.cells.some((cell: unknown) => !Number.isInteger(cell) || Number(cell) < 0 || Number(cell) >= size ** 2) ||
        !Array.isArray(rule.groups) || rule.groups.length !== 3 ||
        !rule.groups.every((group: unknown) => Array.isArray(group) && group.length > 0 &&
          group.every((digit: unknown) => Number.isInteger(digit) && Number(digit) >= 1 && Number(digit) <= size))) return false
      const digits = rule.groups.flat() as number[]
      return digits.length === size && new Set(digits).size === size
    }
    if (rule.type === 'product-cage') {
      const valueOffset = gridValueOffset(grid)
      return Object.keys(rule).every(key => ['type', 'cells', 'product', 'color'].includes(key)) && Array.isArray(rule.cells) && rule.cells.length > 0 &&
        rule.cells.length <= size ** 2 && rule.cells.every((cell: unknown) =>
          Number.isInteger(cell) && Number(cell) >= 0 && Number(cell) < size ** 2) &&
        new Set(rule.cells).size === rule.cells.length && Number.isSafeInteger(rule.product) &&
        Number(rule.product) >= (valueOffset ? 0 : 1) &&
        (rule.color === undefined || typeof rule.color === 'string' && /^#[\da-f]{3,8}$/i.test(rule.color))
    }
    if (rule.type === 'digit-count') {
      return Object.keys(rule).every(key => ['type', 'cells', 'digit', 'minimum', 'maximum'].includes(key)) &&
        Array.isArray(rule.cells) && rule.cells.length > 0 && rule.cells.length <= size ** 2 &&
        rule.cells.every((cell: unknown) => Number.isInteger(cell) && Number(cell) >= 0 && Number(cell) < size ** 2) &&
        new Set(rule.cells).size === rule.cells.length && Number.isInteger(rule.digit) &&
        rule.digit >= 1 && rule.digit <= size && Number.isInteger(rule.minimum) &&
        rule.minimum >= 1 && rule.minimum <= rule.cells.length &&
        (rule.maximum === undefined || Number.isInteger(rule.maximum) &&
          rule.maximum >= rule.minimum && rule.maximum <= rule.cells.length)
    }
    if (rule.type === 'killer-cages') return validSizedKillerRule(rule, size, occupiedCages, gridValueOffset(grid))
    if (rule.type === 'quadruple') return validSizedQuadruple(rule, size)
    if (rule.type === 'nonogram') return validNonogramRule(rule, size)
    if (rule.type === 'skyscrapers') return validSizedSkyscrapersRule(rule, size)
    if (rule.type === 'diagonal') {
      return Object.keys(rule).length === 2 && (rule.diagonal === 'main' || rule.diagonal === 'anti')
    }
    if (rule.type === 'global-entropy') {
      if (Object.keys(rule).some(key => key !== 'type' && key !== 'groups')) return false
      if (rule.groups === undefined) return size === 9
      if (!Array.isArray(rule.groups) || rule.groups.length !== 3 ||
        !rule.groups.every((group: unknown) => Array.isArray(group) && group.length > 0 &&
          group.every((digit: unknown) => Number.isInteger(digit) && Number(digit) >= 1 && Number(digit) <= size))) return false
      const digits = rule.groups.flat() as number[]
      return digits.length === size && new Set(digits).size === size &&
        digits.every(digit => Number.isInteger(digit) && digit >= 1 && digit <= size)
    }
    if (rule.type === 'non-consecutive') {
      return Object.keys(rule).every(key => key === 'type' || key === 'except') &&
        (rule.except === undefined || Array.isArray(rule.except) && rule.except.length <= 2 * size * (size - 1) &&
          rule.except.every((pair: unknown) => Array.isArray(pair) && pair.length === 2 &&
            pair.every(cell => Number.isInteger(cell) && cell >= 0 && cell < size ** 2) && gridCellsShareEdge(pair[0], pair[1], size)) &&
          new Set(rule.except.map(([a, b]: [number, number]) => Math.min(a, b) * size ** 2 + Math.max(a, b))).size === rule.except.length)
    }
    if (rule.type === 'inequality') return Object.keys(rule).length === 3 &&
      Number.isInteger(rule.less) && rule.less >= 0 && rule.less < size ** 2 &&
      Number.isInteger(rule.greater) && rule.greater >= 0 && rule.greater < size ** 2 && rule.less !== rule.greater &&
      gridCellsShareEdge(rule.less, rule.greater, size)
    if (rule.type === 'anti-sum') {
      const valueOffset = gridValueOffset(grid)
      return Object.keys(rule).every(key => ['type', 'sum', 'except'].includes(key)) && Number.isInteger(rule.sum) &&
        rule.sum >= 2 * (1 - valueOffset) && rule.sum <= 2 * (size - valueOffset) &&
        (rule.except === undefined || Array.isArray(rule.except) && rule.except.length <= 2 * size * (size - 1) &&
          rule.except.every((pair: unknown) => Array.isArray(pair) && pair.length === 2 &&
            pair.every(cell => Number.isInteger(cell) && cell >= 0 && cell < size ** 2) &&
            pair[0] !== pair[1] && gridCellsShareEdge(pair[0], pair[1], size)) &&
          new Set(rule.except.map(([a, b]: [number, number]) => Math.min(a, b) * size ** 2 + Math.max(a, b))).size === rule.except.length)
    }
    if (rule.type === 'row-column-sum') {
      return Object.keys(rule).every(key => key === 'type' || key === 'pairs' || key === 'requireUnmarked') &&
        (rule.requireUnmarked === undefined || typeof rule.requireUnmarked === 'boolean') &&
        Array.isArray(rule.pairs) && rule.pairs.length <= 2 * size * (size - 1) &&
        (rule.pairs.length > 0 || rule.requireUnmarked === true) &&
        rule.pairs.every((pair: unknown) => Array.isArray(pair) && pair.length === 2 &&
          pair.every(cell => Number.isInteger(cell) && cell >= 0 && cell < size ** 2) && gridCellsShareEdge(pair[0], pair[1], size)) &&
        new Set(rule.pairs.map(([a, b]: [number, number]) => Math.min(a, b) * size ** 2 + Math.max(a, b))).size === rule.pairs.length
    }
    if (rule.type === 'row-equation') return validRowEquation(rule, size)
    if (rule.type === 'kropki') {
      return Object.keys(rule).every(key => ['type', 'consecutive', 'ratioTwo'].includes(key)) &&
        [rule.consecutive, rule.ratioTwo].every(marks => marks === undefined || validKropkiMarks(marks, size))
    }
    if (rule.type === 'corner-kropki') return validCornerKropki(rule, size)
    if (rule.type === 'xv') {
      if (Object.keys(rule).some(key => !['type', 'five', 'ten'].includes(key)) ||
        rule.five !== undefined && !validKropkiMarks(rule.five, size) ||
        rule.ten !== undefined && !validKropkiMarks(rule.ten, size) ||
        ![rule.five, rule.ten].some(marks => (marks as MarkedPairs | undefined)?.pairs?.length ||
          (marks as MarkedPairs | undefined)?.negative)) return false
      const marks = [rule.five, rule.ten].flatMap(value => (value as MarkedPairs | undefined)?.pairs ?? [])
      return new Set(marks.map(([a, b]) => Math.min(a, b) * size ** 2 + Math.max(a, b))).size === marks.length
    }
    if (rule.type === 'adjacent-total') return Object.keys(rule).length === 3 &&
      Array.isArray(rule.cells) && rule.cells.length === 2 &&
      rule.cells.every((cell: unknown) => Number.isInteger(cell) && Number(cell) >= 0 && Number(cell) < size ** 2) &&
      rule.cells[0] !== rule.cells[1] && gridCellsShareEdge(rule.cells[0], rule.cells[1], size) &&
      Number.isInteger(rule.sum) && Number(rule.sum) >= 3 && Number(rule.sum) <= 2 * size - 1
    if (rule.type === 'whispers') {
      const cells: unknown[] = Array.isArray(rule.cells) ? rule.cells : []
      return Object.keys(rule).length === 3 && Number.isInteger(rule.minDifference) &&
        Number(rule.minDifference) >= 1 && Number(rule.minDifference) < size && Array.isArray(rule.cells) &&
        cells.length >= 2 && cells.length <= size ** 2 &&
        cells.every(cell => typeof cell === 'number' && Number.isInteger(cell) && cell >= 0 && cell < size ** 2) &&
        cells.every((cell, index) => index === 0 || cell !== cells[index - 1])
    }
    if (rule.type === 'sandwich') return validSizedSandwich(rule as Record<string, unknown>, size, gridValueOffset(grid))
    if (rule.type === 'x-sum') {
      const valueOffset = gridValueOffset(grid)
      if (Object.keys(rule).some(key => !['type', 'cells', 'direction', 'sum'].includes(key)) ||
        Object.keys(rule).length !== 4 || !['north', 'east', 'south', 'west'].includes(String(rule.direction)) ||
        !Array.isArray(rule.cells) || rule.cells.length !== size ||
        rule.cells.some((cell: unknown) => typeof cell !== 'number' || !Number.isInteger(cell) || cell < 0 || cell >= size ** 2) ||
        !Number.isInteger(rule.sum) || Number(rule.sum) < 1 - valueOffset ||
        Number(rule.sum) > size * (size + 1 - 2 * valueOffset) / 2) return false
      const cells = rule.cells as number[]
      const first = cells[0]
      const direction = rule.direction
      return direction === 'north' ? Math.floor(first / size) === size - 1 && cells.every((cell, index) => cell === first - index * size)
        : direction === 'south' ? Math.floor(first / size) === 0 && cells.every((cell, index) => cell === first + index * size)
          : direction === 'east' ? first % size === 0 && cells.every((cell, index) => cell === first + index)
            : first % size === size - 1 && cells.every((cell, index) => cell === first - index)
    }
    if (rule.type === 'labeled-dots') {
      const ratio = rule.relation === 'ratio'
      return Object.keys(rule).every(key => ['type', 'relation', 'marks', 'negative'].includes(key)) &&
        (ratio || rule.relation === 'difference') &&
        (rule.negative === undefined || typeof rule.negative === 'boolean') &&
        Array.isArray(rule.marks) && rule.marks.length <= 2 * size * (size - 1) &&
        (rule.marks.length > 0 || rule.negative === true) && rule.marks.every((mark: { cells?: unknown; value?: unknown }) =>
          mark && typeof mark === 'object' && Object.keys(mark).length === 2 &&
          Array.isArray(mark.cells) && mark.cells.length === 2 &&
          mark.cells.every((cell: unknown) => typeof cell === 'number' && Number.isInteger(cell) && cell >= 0 && cell < size ** 2) &&
          gridCellsShareEdge(mark.cells[0], mark.cells[1], size) &&
          typeof mark.value === 'number' && Number.isInteger(mark.value) && (ratio ? mark.value >= 2 && mark.value <= size : mark.value >= 1 && mark.value < size))
    }
    if (rule.type === 'x-sum-dot') {
      const ends: unknown = rule.ends
      if (Object.keys(rule).length !== 3 || !['consecutive', 'ratio'].includes(String(rule.relation)) ||
        !Array.isArray(ends) || ends.length !== 2 || !ends.every(end => isSizedSumEnd(end, size)) ||
        ends.every(end => typeof end === 'number') || sizedSumEndKey(ends[0]) === sizedSumEndKey(ends[1])) return false
      const rays = ends.map(end => sizedSumEndCells(end, size))
      const overlap = rays[0].filter(cell => rays[1].includes(cell))
      if (overlap.length > 1) return false
      if (typeof ends[0] === 'number' || typeof ends[1] === 'number') {
        const digit = typeof ends[0] === 'number' ? ends[0] : ends[1]
        const xSumRay = typeof ends[0] === 'number' ? rays[1] : rays[0]
        if (xSumRay[0] !== digit) return false
      } else {
        const vertical = (end: { direction: string }) => end.direction === 'north' || end.direction === 'south'
        if (vertical(ends[0]) !== vertical(ends[1]) || overlap.length) return false
      }
      return true
    }
    const cells: unknown = rule.cells
    if (!Array.isArray(cells) || cells.length > size ** 2 ||
      !cells.every(cell => Number.isInteger(cell) && cell >= 0 && cell < size ** 2)) return false
    if (rule.type === 'arrow') {
      const maxShaftLength = gridValueOffset(grid) === 1 ? 2 * size - 1 : size
      return Object.keys(rule).length === 3 && cells.length >= 1 && cells.length <= maxShaftLength &&
        Number.isInteger(rule.circle) && rule.circle >= 0 && rule.circle < size ** 2 &&
        !cells.includes(rule.circle) && new Set(cells).size === cells.length
    }
    if (rule.type === 'modular') return size === 6 && Object.keys(rule).length === 2 && cells.length >= 3 && cells.length <= size ** 2
    if (rule.type === 'linked-double-arrow') {
      const ends: unknown = rule.ends
      return Object.keys(rule).length === 3 && cells.length >= 1 && new Set(cells).size === cells.length &&
        Array.isArray(ends) && ends.length === 2 && ends.every(end => isSizedSumEnd(end, size)) &&
        ends.some(end => typeof end !== 'number') && sizedSumEndKey(ends[0]) !== sizedSumEndKey(ends[1]) &&
        ends.every(end => typeof end !== 'number' || !cells.includes(end))
    }
    if (rule.type === 'double-arrow') {
      return Object.keys(rule).length === 3 && cells.length >= 1 && cells.length <= 2 * size &&
        Array.isArray(rule.ends) && rule.ends.length === 2 &&
        rule.ends.every((end: unknown) => typeof end === 'number' && Number.isInteger(end) && end >= 0 && end < size ** 2) &&
        new Set([...rule.ends, ...cells]).size === cells.length + 2
    }
    if (rule.type === 'split-pea') {
      return size <= 9 && Object.keys(rule).length === 3 && cells.length >= 1 && cells.length <= 2 * size &&
        Array.isArray(rule.ends) && rule.ends.length === 2 &&
        rule.ends.every((end: unknown) => typeof end === 'number' && Number.isInteger(end) && end >= 0 && end < size ** 2) &&
        new Set([...rule.ends, ...cells]).size === cells.length + 2
    }
    if (rule.type === 'product-sum') {
      return size <= 9 && Object.keys(rule).length === 3 && cells.length >= 1 && cells.length <= 2 * size &&
        Array.isArray(rule.ends) && rule.ends.length === 2 &&
        rule.ends.every((end: unknown) => typeof end === 'number' && Number.isInteger(end) && end >= 0 && end < size ** 2) &&
        new Set([...rule.ends, ...cells]).size === cells.length + 2
    }
    if (rule.type === 'difference') {
      return Object.keys(rule).length === 3 && cells.length === 2 && gridCellsShareEdge(cells[0], cells[1], size) &&
        Number.isInteger(rule.difference) && rule.difference >= 1 && rule.difference < size
    }
    if (rule.type === 'between') return Object.keys(rule).length === 2 && cells.length >= 3 &&
      cells.length <= size ** 2 && new Set(cells).size === cells.length
    if (rule.type === 'extra-house') return Object.keys(rule).length === 2 && cells.length === size && new Set(cells).size === size
    if (rule.type === 'distinct-cells') return displayOnly && Object.keys(rule).every(key => key === 'type' || key === 'cells' || key === 'color') &&
      cells.length >= 2 && cells.length <= size && new Set(cells).size === cells.length &&
      (rule.color === undefined || typeof rule.color === 'string' && /^#[\da-f]{3,8}$/i.test(rule.color))
    if (rule.type === 'parity') {
      return Object.keys(rule).length === 3 && cells.length > 0 && (rule.parity === 'even' || rule.parity === 'odd')
    }
    if (!cells.length || new Set(cells).size !== cells.length ||
      (rule.type !== 'region-sum' && rule.type !== 'slow-thermometer' && cells.length > size)) return false
    if (rule.type === 'thermometer' || rule.type === 'slow-thermometer') return Object.keys(rule).length === 2 && cells.length >= 2
    if (rule.type === 'region-sum') {
      if (Object.keys(rule).some(key => !['type', 'cells', 'segments', 'groupByRegion'].includes(key)) ||
        (rule.groupByRegion !== undefined && typeof rule.groupByRegion !== 'boolean') ||
        'noRegions' in grid || sizedRegionSumParts(rule, grid).length < 2) return false
    } else if (rule.type !== 'renban' || Object.keys(rule).some(key => !['type', 'cells', 'segments'].includes(key))) return false
    if (rule.segments === undefined) return true
    const segments: unknown = rule.segments
    if (!Array.isArray(segments) || segments.length === 0 || segments.length > 128 ||
      segments.some(part => !Array.isArray(part) || part.length === 0 || part.length > 128 ||
        part.some(cell => !cells.includes(cell)))) return false
    return new Set(segments.flat()).size === cells.length
  })
}

export function expandSizedRuleAlternatives(rules: readonly SizedConstraintRule[], limit = 256): SizedConstraintRule[][] | undefined {
  return expandSizedRuleAlternativeBranches(rules, limit)?.map(branch => branch.rules)
}

export function expandSizedRuleAlternativeBranches(
  rules: readonly SizedConstraintRule[], limit = 256,
): { rules: SizedConstraintRule[]; choices: number[] }[] | undefined {
  let branches: { rules: SizedConstraintRule[]; choices: number[] }[] = [{ rules: [], choices: [] }]
  for (const rule of rules) {
    if (rule.type !== 'constraint-alternatives') {
      for (const branch of branches) branch.rules.push(rule)
      continue
    }
    if (branches.length * rule.choices.length > limit) return undefined
    branches = branches.flatMap(branch => rule.choices.map((choice, index) => ({
      rules: [...branch.rules, ...choice], choices: [...branch.choices, index],
    })))
  }
  return branches
}

export async function runSizedRuleAlternatives<T extends EngineRequest>(
  request: T, run: EngineRunner = runEngine,
): Promise<EngineResult<T>[]> {
  if (!('position' in request) || !('rules' in request.position)) return [await run(request)]
  const rules = request.position.rules as readonly SizedConstraintRule[]
  const branches = expandSizedRuleAlternatives(rules)
  if (!branches) throw new Error('This puzzle has too many clue interpretations to check safely.')
  return Promise.all(branches.map(branch => run({
    ...request, position: { ...request.position, rules: branch },
  } as T)))
}

export function sizedRulePosition(grid: SizedGrid, { rules }: Pick<SizedRuleGame, 'rules'>, values: string): SizedConstraintPosition {
  return { ...sizedClassicPosition(grid, values), rules: rules.filter(rule =>
    rule.type !== 'outside-text' && rule.type !== 'source-note' && rule.type !== 'minesweeper'),
    ...('notation' in grid && grid.notation === 'zero-based' && { zeroBased: true }) }
}

/** Display-only outside text is omitted from engine requests; map its rule IDs back to the saved list. */
export function sizedRuleSourceIndex(rules: SizedRuleGame['rules'], engineIndex: number) {
  let index = -1
  for (let sourceIndex = 0; sourceIndex < rules.length; sourceIndex++) {
    if (rules[sourceIndex]!.type === 'outside-text' || rules[sourceIndex]!.type === 'source-note' || rules[sourceIndex]!.type === 'minesweeper') continue
    if (++index === engineIndex) return sourceIndex
  }
  throw new RangeError('The sized engine returned an unknown rule index.')
}

export async function verifySizedRulePuzzle({ grid, givens, rules, author, fog, authoredSolution, authoredSolutionOnly }: SizedRuleDefinition, run: EngineRunner = runEngine): Promise<SizedRuleGame> {
  if (!isSizedRuleList(rules, grid) || fog !== undefined && !isFogDefinition(fog, grid.size)) {
    throw new Error('This grid has invalid or unsupported rules.')
  }
  if (authoredSolutionOnly && authoredSolution !== undefined) {
    await verifyAuthoredSizedSolution(grid, givens, rules, authoredSolution, run)
    return { rules, solution: authoredSolution, ...(isSizedRuleAuthor(author) && { author }), ...(fog && { fog }) }
  }
  const position = sizedRulePosition(grid, { rules }, givens)
  const results = await runSizedRuleAlternatives({ type: 'sized-variant', operation: 'solve-unique', position }, run)
  const unique = results.flatMap(result => result.status === 'unique' ? [result.solution.digits] : [])
  const distinctSolutions = new Map(unique.map(digits => [digits.join(''), digits]))
  if (results.some(result => result.status === 'multiple') || distinctSolutions.size > 1) {
    if (authoredSolution === undefined) throw new Error(validation.multiple.text)
    await verifyAuthoredSizedSolution(grid, givens, rules, authoredSolution, run)
    return { rules, solution: authoredSolution, ...(isSizedRuleAuthor(author) && { author }), ...(fog && { fog }) }
  }
  if (results.some(result => result.status === 'search-limit')) throw new Error(validation['search-limit'].text)
  if (!distinctSolutions.size) {
    if (results.some(result => result.status === 'unsolvable')) throw new Error(validation.unsolvable.text)
    throw new Error('This puzzle has conflicting givens or rules.')
  }
  const solution = positionText([...distinctSolutions.values()][0])
  if (authoredSolution !== undefined && solution !== authoredSolution) {
    throw new Error('The authored solution conflicts with the puzzle’s rules.')
  }
  return { rules, solution, ...(isSizedRuleAuthor(author) && { author }), ...(fog && { fog }) }
}

async function verifyAuthoredSizedSolution(grid: SizedGrid, givens: string, rules: SizedRuleGame['rules'], authoredSolution: string, run: EngineRunner) {
  if (!isGridText(authoredSolution, grid) || authoredSolution.includes('0') ||
    Array.from(givens).some((digit, cell) => digit !== '0' && digit !== authoredSolution[cell])) {
    throw new Error('The authored solution conflicts with the puzzle’s rules.')
  }
  const completions = await runSizedRuleAlternatives({ type: 'sized-variant', operation: 'analyze', position:
    sizedRulePosition(grid, { rules }, authoredSolution) }, run)
  if (!completions.some(completion => completion === 'unique')) {
    throw new Error('The authored solution conflicts with the puzzle’s rules.')
  }
}

export function restoreSizedRuleGame({ rules, solution, author, fog }: SizedRuleGame, grid: SizedGrid, givens: string): SizedRuleGame | undefined {
  const valueOffset = gridValueOffset(grid)
  const digit = (cell: number) => positionDigit(solution[cell]) - valueOffset
  if (!isSizedRuleList(rules, grid) || fog !== undefined && !isFogDefinition(fog, grid.size) ||
    (grid.size === 4 && !('regions' in grid) && !rules.length) || !isGridText(solution, grid) || solution.includes('0') ||
    Array.from(givens).some((digit, cell) => digit !== '0' && digit !== solution[cell]) ||
    conflictsOf(solution, undefined, grid).size) return
  if (rules.some(rule => rule.type === 'all-arrows-given') && allArrowsGivenConflict(solution, rules, grid.size)) return
  for (const rule of rules) {
    if (rule.type === 'constraint-alternatives') {
      if (!rule.choices.some(choice => restoreSizedRuleGame({ rules: choice, solution, author, fog }, grid, givens))) return
    } else if (rule.type === 'sum-modulo') {
      const sum = rule.cells.reduce((total, cell) => total + digit(cell), 0)
      if (sum % rule.modulus !== rule.remainder) return
    } else if (rule.type === 'adjacent-total') {
      if (digit(rule.cells[0]) + digit(rule.cells[1]) !== rule.sum) return
    } else if (rule.type === 'corner-kropki') {
      for (const kind of cornerKropkiKinds) for (const corner of rule[kind] ?? []) {
        if (cornerPairs(corner, grid.size).some(([a, b]) =>
          !cornerKropkiAllows(digit(a), digit(b), kind))) return
      }
    } else if (rule.type === 'diagonal') {
      if (new Set(gridDiagonalCells(grid.size, rule.diagonal).map(cell => solution[cell])).size !== grid.size) return
    } else if (rule.type === 'extra-house') {
      if (new Set(rule.cells.map(cell => solution[cell])).size !== grid.size) return
    } else if (rule.type === 'distinct-cells') {
      if (new Set(rule.cells.map(cell => solution[cell])).size !== rule.cells.length) return
    } else if (rule.type === 'digit-count') {
      const count = rule.cells.filter(cell => digit(cell) === rule.digit).length
      if (count < rule.minimum || count > (rule.maximum ?? rule.cells.length)) return
    } else if (rule.type === 'parity') {
      if (rule.cells.some(cell => digit(cell) % 2 !== (rule.parity === 'odd' ? 1 : 0))) return
    } else if (rule.type === 'same-parity-line') {
      if (rule.cells.some((cell, index) => index > 0 && digit(cell) % 2 !== digit(rule.cells[index - 1]) % 2)) return
    } else if (rule.type === 'parity-line') {
      if (rule.cells.some((cell, index) => index > 0 && digit(cell) % 2 === digit(rule.cells[index - 1]) % 2)) return
    } else if (rule.type === 'palindrome') {
      if (rule.cells.some((cell, index) => index < Math.floor(rule.cells.length / 2) &&
        solution[cell] !== solution[rule.cells[rule.cells.length - index - 1]])) return
    } else if (rule.type === 'clone') {
      if (rule.groups.some(group => group.some(cell => solution[cell] !== solution[group[0]!]))) return
    } else if (rule.type === 'digit-restriction') {
      if (rule.cells.some(cell => !rule.digits.includes(digit(cell)))) return
    } else if (rule.type === 'zipper') {
      const pairTotals = Array.from({ length: Math.floor(rule.cells.length / 2) }, (_, index) =>
        digit(rule.cells[index]) + digit(rule.cells[rule.cells.length - index - 1]))
      if (new Set(pairTotals).size > 1 || rule.cells.length % 2 &&
        pairTotals.some(total => total !== digit(rule.cells[Math.floor(rule.cells.length / 2)]))) return
    } else if (rule.type === 'ten-line') {
      if (tenLineConflict(rule.cells, solution, grid.size, valueOffset)) return
    } else if (rule.type === 'renban') {
      const digits = rule.cells.map(cell => positionDigit(solution[cell]))
      if (new Set(digits).size !== digits.length || Math.max(...digits) - Math.min(...digits) !== digits.length - 1) return
    } else if (rule.type === 'nabner') {
      const digits = rule.cells.map(cell => positionDigit(solution[cell])).sort((a, b) => a - b)
      if (digits.some((digit, index) => index > 0 && digit - digits[index - 1] < 2)) return
    } else if (rule.type === 'region-sum') {
      const totals = sizedRegionSumParts(rule, grid).map(part => part.reduce((total, cell) => total + digit(cell), 0))
      if (new Set(totals).size !== 1) return
    } else if (rule.type === 'x-sum') {
      const first = digit(rule.cells[0])
      if (rule.cells.slice(0, first).reduce((total, cell) => total + digit(cell), 0) !== rule.sum) return
    } else if (rule.type === 'x-sum-dot') {
      const total = (end: number | { direction: 'north' | 'east' | 'south' | 'west'; index: number }) => {
        if (typeof end === 'number') return digit(end)
        const ray = sizedSumEndCells(end, grid.size)
        const count = digit(ray[0])
        return ray.slice(0, count).reduce((sum, cell) => sum + digit(cell), 0)
      }
      const [a, b] = rule.ends.map(total)
      if (rule.relation === 'consecutive' ? Math.abs(a - b) !== 1 : a !== 2 * b && b !== 2 * a) return
    } else if (rule.type === 'linked-double-arrow') {
      if (linkedDoubleArrowConflicts(rule, solution, grid.size)) return
    } else if (rule.type === 'split-pea') {
      const total = (cells: readonly number[]) => cells.reduce((sum, cell) => sum + digit(cell), 0)
      const [first, second] = rule.ends.map(digit)
      const interior = total(rule.cells)
      if (interior !== 10 * first + second && interior !== 10 * second + first) return
    } else if (rule.type === 'product-sum') {
      const [first, second] = rule.ends.map(digit)
      if (rule.cells.reduce((sum, cell) => sum + digit(cell), 0) !== first * second) return
    } else if (rule.type === 'arrow' || rule.type === 'double-arrow') {
      const ends = rule.type === 'arrow' ? [rule.circle] : rule.ends
      const total = (cells: readonly number[]) => cells.reduce((sum, cell) => sum + digit(cell), 0)
      if (total(rule.cells) !== total(ends)) return
    } else if (rule.type === 'anti-sum') {
      const { size } = grid
      const except = new Set(rule.except?.map(([a, b]) => Math.min(a, b) * size ** 2 + Math.max(a, b)) ?? [])
      for (let cell = 0; cell < size ** 2; cell++) {
        const value = digit(cell)
        if (cell % size < size - 1 && !except.has(cell * size ** 2 + cell + 1) && value + digit(cell + 1) === rule.sum ||
          cell < size * (size - 1) && !except.has(cell * size ** 2 + cell + size) && value + digit(cell + size) === rule.sum) return
      }
    } else if (rule.type === 'row-column-sum') {
      const { size } = grid
      const matches = (pair: readonly [number, number]) => digit(pair[0]) + digit(pair[1]) === rowColumnSumTotal(pair, size)
      if (!rule.pairs.every(matches)) return
      if (rule.requireUnmarked) {
        const marked = new Set(rules.flatMap(layer => layer.type === 'row-column-sum'
          ? layer.pairs.map(([a, b]) => Math.min(a, b) * size ** 2 + Math.max(a, b)) : []))
        const qualifies = (a: number, b: number) => !marked.has(a * size ** 2 + b) && matches([a, b])
        if (![...solution].some((_, cell) => (cell % size < size - 1 && qualifies(cell, cell + 1)) ||
          (cell < size * (size - 1) && qualifies(cell, cell + size)))) return
      }
    } else if (rule.type === 'difference') {
      const [a, b] = rule.cells
      if (Math.abs(positionDigit(solution[a]) - positionDigit(solution[b])) !== rule.difference) return
    } else if (rule.type === 'thermometer' && rule.cells.some((cell, index) => index > 0 && solution[cell] <= solution[rule.cells[index - 1]])) return
    else if (rule.type === 'slow-thermometer' && rule.cells.some((cell, index) => index > 0 && solution[cell] < solution[rule.cells[index - 1]])) return
    else if (rule.type === 'between' && rule.cells.slice(1, -1).some(cell => {
      const value = digit(cell)
      const first = digit(rule.cells[0]), last = digit(rule.cells.at(-1)!)
      return value <= Math.min(first, last) || value >= Math.max(first, last)
    })) return
    else if (rule.type === 'whispers' && rule.cells.some((cell, index) => index > 0 &&
      Math.abs(digit(cell) - digit(rule.cells[index - 1])) < rule.minDifference)) return
    else if (rule.type === 'xv' || rule.type === 'sandwich') {
      if (rule.type === 'xv') {
        const invalid = (pairs: MarkedPairs | undefined, total: number) => pairs?.pairs?.some(([a, b]) => digit(a) + digit(b) !== total)
        if (invalid(rule.five, 5) || invalid(rule.ten, 10)) return
        if (rule.five?.negative || rule.ten?.negative) {
          const markedFive = new Set(rule.five?.pairs?.map(([a, b]) => Math.min(a, b) * grid.size ** 2 + Math.max(a, b)) ?? [])
          const markedTen = new Set(rule.ten?.pairs?.map(([a, b]) => Math.min(a, b) * grid.size ** 2 + Math.max(a, b)) ?? [])
          for (let cell = 0; cell < grid.size ** 2; cell++) {
            const neighbors = [cell % grid.size < grid.size - 1 ? cell + 1 : -1, cell + grid.size < grid.size ** 2 ? cell + grid.size : -1]
            for (const other of neighbors.filter(value => value >= 0)) {
              const key = cell * grid.size ** 2 + other
              const sum = digit(cell) + digit(other)
              if (rule.five?.negative && !markedFive.has(key) && sum === 5 || rule.ten?.negative && !markedTen.has(key) && sum === 10) return
            }
          }
        }
      } else {
        const one = rule.cells.findIndex(cell => positionDigit(solution[cell]) === 1)
        const high = rule.cells.findIndex(cell => positionDigit(solution[cell]) === grid.size)
        if (one < 0 || high < 0 || rule.cells.slice(Math.min(one, high) + 1, Math.max(one, high))
          .reduce((sum, cell) => sum + digit(cell), 0) !== rule.sum) return
      }
    }
  }
  if (nonogramState(rules, solution, grid.size)?.conflicts.size) return
  if (skyscrapersState(rules, solution, grid.size)?.conflicts.size) return
  if (sizedKillerState(rules, solution, grid.size, gridValueOffset(grid))?.conflicts.size || sizedQuadrupleState(rules, solution, grid.size)?.conflicts.size) return
  if (rules.some(rule => rule.type === 'kropki' || rule.type === 'labeled-dots')) {
    const { size } = grid
    for (let cell = 0; cell < size ** 2; cell++) {
      const digit = positionDigit(solution[cell])
      const neighbors = [cell + 1, cell + size]
      if (neighbors.some(other => other < size ** 2 &&
        kropkiDigitExclusions(rules, cell, other, digit, size, valueOffset) & 1 << (positionDigit(solution[other]) - 1))) return
    }
  }
  return { rules, solution, ...(isSizedRuleAuthor(author) && { author }), ...(fog && { fog }) }
}

function allArrowsGivenConflict(solution: string, rules: readonly SizedConstraintRule[], size: number) {
  const arrows = rules.filter((rule): rule is Extract<SizedConstraintRule, { type: 'arrow' }> => rule.type === 'arrow')
  const digit = (cell: number) => positionDigit(solution[cell])
  for (let circle = 0; circle < size ** 2; circle++) {
    const row = Math.floor(circle / size), column = circle % size
    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
      const cells: number[] = []
      for (let distance = 1; distance < size; distance++) {
        const nextRow = row + dr * distance, nextColumn = column + dc * distance
        if (nextRow < 0 || nextRow >= size || nextColumn < 0 || nextColumn >= size) break
        cells.push(nextRow * size + nextColumn)
        const isGiven = arrows.some(arrow => arrow.circle === circle && arrow.cells.length === cells.length &&
          arrow.cells.every((cell, index) => cell === cells[index]))
        if (!isGiven && cells.reduce((sum, cell) => sum + digit(cell), 0) === digit(circle)) return true
      }
    }
  }
  return false
}

export function sizedRuleDescriptions(grid: SizedGrid, rules: SizedRuleGame['rules']) {
  const group = 'regions' in grid ? 'region' : 'box'
  const clues = new Set<string>()
  for (const rule of rules) {
    if (rule.type === 'minesweeper') {
      clues.add('Mark each cell as a Mine or Cleared.')
      clues.add('In each cleared cell, the digit equals the number of mines among its adjacent cells.')
      clues.add('Each 2 × 3 box has a different number of mines.')
    }
    else if (rule.type === 'constraint-alternatives' && rule.family === 'quad-arrows')
      clues.add("Each arrow's digits add to one of the digits in its Quadruple circle. Arrows from the same circle must have different totals. Digits may repeat along an arrow when other rules allow.")
    else if (rule.type === 'constraint-alternatives' && rule.family === 'shared-little-killer-total')
      clues.add('Each Little Killer clue shows the sum of the digits along its arrow. All question marks show the same total.')
    else if (rule.type === 'constraint-alternatives' && rule.family === 'counting-circles') {
      const base = 'A digit in a circle indicates how many times it appears in all circles.'
      clues.add(rule.circleDigits?.length
        ? `${base} The printed circle digits are ${new Intl.ListFormat('en').format(rule.circleDigits.map(String))}. Count them with the digits in the circled cells.`
        : 'A digit in a circle indicates exactly how many circles contain that digit.')
    }
    else if (rule.type === 'constraint-alternatives' && rule.family === 'shared-algebraic-killer-total') {
      const cage = rule.displayRules?.find(item => item.type === 'algebraic-cage')
      const variable = cage?.type === 'algebraic-cage' && cage.total.type === 'variable' ? cage.total.name : 'X'
      clues.add('Each Killer cage label shows a total based on the same positive integer ' + variable +
        '. Solve for ' + variable + '. Digits in each cage cannot repeat.')
    }
    else if (rule.type === 'constraint-alternatives' && rule.family === 'no-repeat-cages')
      clues.add('Digits in each marked cage must be different.')
    else if (rule.type === 'constraint-alternatives' && rule.family === 'diagonal-palindrome')
      clues.add('Digits on each marked palindrome line read the same in both directions.')
    else if (rule.type === 'constraint-alternatives' && rule.family === 'knightly-parity')
      clues.add('A digit in a diamond has the same parity as every same-room digit a knight’s move away.')
    else if (rule.type === 'diagonal') clues.add(`Place each digit from 1 to ${grid.size} once on the ${rule.diagonal === 'main' ? 'top-left to bottom-right' : 'top-right to bottom-left'} diagonal.`)
    else if (rule.type === 'extra-house') clues.add(`Place each digit from 1 to ${grid.size} once in each marked extra region.`)
    else if (rule.type === 'distinct-cells') clues.add('Digits in each marked cage must be different.')
    else if (rule.type === 'killer-cages') clues.add(rule.allowRepeats
      ? 'Digits in each cage add to its printed total. Repeats are allowed.'
      : 'Digits in a cage add to its printed total and cannot repeat.')
    else if (rule.type === 'product-cage') clues.add(`The digits in each shaded product cage multiply to ${rule.product}. Repeats are allowed when other rules permit them.`)
    else if (rule.type === 'digit-count') {
      const corners = [0, grid.size - 1, grid.size * (grid.size - 1), grid.size ** 2 - 1].sort((a, b) => a - b)
      if (rule.cells.length === corners.length && [...rule.cells].sort((a, b) => a - b).every((cell, index) => cell === corners[index]) &&
        rule.minimum === 1 && (rule.maximum === undefined || rule.maximum === rule.cells.length)) {
        clues.add(`At least one of the four corner cells must contain ${rule.digit}.`)
      } else clues.add(`At least ${rule.minimum} ${rule.minimum === 1 ? 'cell' : 'cells'} in the marked group${rule.minimum > 1 ? `, and no more than ${rule.maximum ?? rule.cells.length}` : ''} contain${rule.minimum === 1 ? 's' : ''} ${rule.digit}.`)
    }
    else if (rule.type === 'quadruple') clues.add(PUZZLE_VARIANTS.quadruple.rule)
    else if (rule.type === 'parity') clues.add(rule.parity === 'odd' ? 'A circle marks an odd digit.' : 'A square marks an even digit.')
    else if (rule.type === 'digit-restriction') clues.add(`Marked ${rule.shape} cells can contain only ${new Intl.ListFormat('en').format(rule.digits.map(String))}.`)
    else if (rule.type === 'zipper') clues.add(rule.cells.length % 2
      ? 'Each pair of cells equally far from the Zipper center has a total equal to the center digit.'
      : 'Each pair of cells equally far from the Zipper center has the same total as every other pair.')
    else if (rule.type === 'ten-line') clues.add(TEN_LINE_RULE)
    else if (rule.type === 'renban') clues.add('The cells on each Renban line contain different consecutive digits in any order.')
    else if (rule.type === 'nabner') clues.add('Any two digits on a Nabner line must differ by at least 2.')
    else if (rule.type === 'region-sum') clues.add(rule.groupByRegion
      ? `The digits on a Region Sum line have the same total in each ${group}. All cells in the same ${group} count together.`
      : `${group === 'region' ? 'Region' : 'Box'} borders split a Region Sum line into segments with the same total. If the line returns to a ${group}, that visit is a separate segment.`)
    else if (rule.type === 'linked-double-arrow') {
      clues.add('The digits on each Double Arrow line add up to the two end-circle values.')
      clues.add('An outside end circle is an X-Sum. The first digit tells how many cells to add from that end, including the first cell.')
    }
    else if (rule.type === 'double-arrow') clues.add('The digits along each Double Arrow add up to the sum of the digits in its two end circles.')
    else if (rule.type === 'split-pea') clues.add('The digits between the two circles add to a two-digit number formed by the digits in the circles, in either order.')
    else if (rule.type === 'product-sum') clues.add('The interior digits on each Product-Sum line add to the product of its endpoint digits.')
    else if (rule.type === 'arrow') clues.add('The digits along each arrow add up to the digit in its bulb. The same digit can appear more than once along an arrow if the other rules allow it.')
    else if (rule.type === 'all-arrows-given') clues.add('Every straight arrow that satisfies the Arrow rule is shown, including arrows that overlap other arrows or their circles.')
    else if (rule.type === 'row-column-sum') {
      clues.add('Across a horizontal diamond, the digits add to their row number. Across a vertical diamond, they add to their column number.')
      if (rule.requireUnmarked) clues.add('At least one edge without a diamond must also have digits that add to its row or column number.')
    }
    else if (rule.type === 'anti-sum') {
      const cages = rules.filter(candidate => candidate.type === 'killer-cages')
      const sameCageExceptions = !!rule.except?.length && rule.except.every(([a, b]) =>
        cages.some(candidate => candidate.cages.some(cage => cage.cells.includes(a) && cage.cells.includes(b))))
      clues.add(rule.except?.length
        ? `Digits in cells that share an edge cannot add to ${rule.sum}, except for ${sameCageExceptions ? 'pairs within the same cage' : 'the excepted pairs'}.`
        : `Digits in cells that share an edge cannot add to ${rule.sum}.`)
    }
    else if (rule.type === 'crust') clues.add('Each row and column forms part of one inferred region. Outside totals add digits up to the first region boundary; an edge count gives how many region boundaries the line crosses before its total ends.')
    else if (rule.type === 'chaos-construction') clues.add('In Chaos Construction: Seven, each connected region contains 1–6 once each. Two orthogonally adjacent cells belong to different regions exactly when their digits add to 7; otherwise they must share a region.')
    else if (rule.type === 'difference') clues.add('The number on each Difference marker gives the exact difference between its two digits.')
    else if (rule.type === 'labeled-dots') {
      if (rule.marks.length) clues.add(rule.relation === 'ratio'
        ? 'The number on a black dot gives the ratio between its two digits.'
        : 'The number on a white dot gives the exact difference between its two digits.')
      if (rule.negative) clues.add(rule.relation === 'ratio'
        ? 'An edge without a labeled black dot cannot have one digit double the other.'
        : 'An edge without a labeled white dot cannot separate consecutive digits.')
    }
    else if (rule.type === 'thermometer') clues.add('Digits strictly increase from the bulb to the tip of each thermometer.')
    else if (rule.type === 'same-parity-line') clues.add('Every digit on a Same-Parity Line is odd or every digit is even.')
    else if (rule.type === 'slow-thermometer') clues.add('Digits increase or stay the same from the bulb to the tip of each slow thermometer.')
    else if (rule.type === 'whispers') clues.add(`Neighboring digits on each Whispers line differ by at least ${rule.minDifference}.`)
    else if (rule.type === 'sandwich') {
      const valueOffset = gridValueOffset(grid)
      clues.add(`The digits between ${1 - valueOffset} and ${grid.size - valueOffset} in the marked ${rule.direction === 'north' || rule.direction === 'south' ? 'column' : 'row'} add to the outside clue.`)
    }
    else if (rule.type === 'minimum' || rule.type === 'maximum') {
      const minimum = rule.type === 'minimum'
      if (rule.shaded && !minimum) clues.add('Each shaded cell has a higher digit than every unshaded cell that shares an edge with it.')
      else {
        clues.add(`Each ${minimum ? 'Minimum' : 'Maximum'} cell has a ${minimum ? 'lower' : 'higher'} digit than every orthogonally adjacent cell.`)
        if (rule.ignoreMarkedNeighbors) clues.add(`Adjacent cells with the same ${minimum ? 'Minimum' : 'Maximum'} mark skip this comparison.`)
      }
    }
    else if (rule.type === 'x-sum') clues.add(`The first digit seen from the ${rule.direction} side tells how many digits to add, including that first digit. The total equals the outside clue.`)
    else if (rule.type === 'x-sum-dot') clues.add(rule.relation === 'consecutive'
      ? 'The totals shown by the two connected X-Sum clues are consecutive.'
      : 'The totals shown by the two connected X-Sum clues have a 1:2 ratio.')
    else if (rule.type === 'nonogram') {
      const otherDigits = Array.from({ length: grid.size }, (_, index) => index + 1).filter(digit => !rule.digits.includes(digit))
      clues.add(`The outside clue lists the lengths of consecutive runs of selected digits (${rule.digits.join(', ')}) in its row or column. Separate two runs with at least one digit outside that set (${otherDigits.join(', ')}).`)
    }
    else if (rule.type === 'row-equation') clues.add('Each marked row equation must be true. Multiplication and division come before addition and subtraction; evaluate operations of equal precedence from left to right. Adjacent digits joined without an operator form one multi-digit number.')
    else if (rule.type === 'source-note') clues.add(rule.description)
    else if (rule.type === 'fractional-regions') clues.add(FRACTIONAL_REGIONS_DESCRIPTION)
    else if (rule.type === 'skyscrapers') clues.add('Each outside clue shows how many buildings are visible from that side of its row or column. A digit is visible when it is taller than every digit between it and that side.')
    else if (rule.type === 'xv') clues.add('Digits joined by V add to 5. Digits joined by X add to 10.')
    else if (rule.type === 'adjacent-total') clues.add('The digits joined by each numbered sum clue add to its total.')
    else if (rule.type === 'between') clues.add('Each interior digit on a Between line lies strictly between the digits at its two endpoints.')
    else if (rule.type === 'kropki') {
      if (rule.consecutive?.pairs?.length) clues.add('Digits separated by a white dot are consecutive.')
      if (rule.ratioTwo?.pairs?.length) clues.add('Across a black dot, one digit is double the other.')
      if (rule.consecutive?.negative) clues.add('An unmarked edge cannot separate consecutive digits.')
      if (rule.ratioTwo?.negative) clues.add('An unmarked edge cannot have one digit double the other.')
    }
  }
  const houses = 'noRegions' in grid ? 'row and column'
    : `row, column, and ${'regions' in grid ? 'region' : `${grid.boxRows} × ${grid.boxColumns} box`}`
  return [`Place each digit from 1 to ${grid.size} once in every ${houses}.`, ...clues]
}

const SIZED_RULE_TITLES: Partial<Record<SizedConstraintRule['type'], string>> = {
  'killer-cages': 'Killer Sudoku', 'product-cage': 'Product Cages', 'digit-count': 'Digit Count',
  'extra-house': 'Extra Regions', 'distinct-cells': 'No-Repeat Cages', 'slow-thermometer': 'Slow Thermometers', 'linked-double-arrow': 'Linked Double Arrows',
  'double-arrow': 'Double Arrows', 'split-pea': 'Split Pea Lines', 'row-column-sum': 'Row and Column Sums', 'anti-sum': 'Anti-Sum',
  'product-sum': 'Product-Sum Lines',
  'all-arrows-given': 'All Arrows Are Given',
  'x-sum-dot': 'X-Sum Totals', 'row-equation': 'Row Equations', 'fractional-regions': 'Fractional Regions',
  'labeled-dots': 'Numbered Dots', 'corner-kropki': 'Corner Kropki', 'same-parity-line': 'Same-Parity Lines', 'parity-line': 'Parity Lines',
  'ten-line': 'Ten Lines', 'line-assignments': 'Line Rules', 'outside-text': 'Outside Clues', 'sum-modulo': 'Sum Modulo',
  'source-note': 'Puzzle Instructions',
  minesweeper: 'Minesweeper',
}

function sizedRuleTitle(type: SizedConstraintRule['type']) {
  return SIZED_RULE_TITLES[type] ?? type.split('-').map(word => word[0].toUpperCase() + word.slice(1)).join(' ')
}

/** Group sized-grid rules into the same named sections used by the rules dialog and docked panel. */
export function sizedRuleSections(grid: SizedGrid, rules: SizedRuleGame['rules']): VariantRuleSection[] {
  const baseDescription = sizedRuleDescriptions(grid, [])[0]
  const sections: VariantRuleSection[] = [{
    id: 'regions' in grid ? 'jigsaw' : 'classic',
    title: 'regions' in grid ? 'Jigsaw Sudoku' : 'Normal Sudoku',
    descriptions: [baseDescription],
  }]
  const byId = new Map(sections.map(section => [section.id, section]))
  for (const rule of rules) {
    const title = rule.type === 'source-note' ? rule.title : rule.type === 'constraint-alternatives' && rule.family === 'quad-arrows'
      ? 'Quadruple Arrows' : rule.type === 'constraint-alternatives' && rule.family === 'shared-little-killer-total'
      ? 'Little Killer' : rule.type === 'constraint-alternatives' && rule.family === 'counting-circles'
        ? 'Counting Circles' : rule.type === 'constraint-alternatives' && rule.family === 'shared-algebraic-killer-total'
          ? 'Algebraic Killer Cages' : rule.type === 'constraint-alternatives' && rule.family === 'no-repeat-cages'
          ? 'No-Repeat Cages' : rule.type === 'constraint-alternatives' && rule.family === 'knightly-parity'
            ? 'Knightly Parity' : rule.type === 'constraint-alternatives' && rule.family === 'diagonal-palindrome'
              ? 'Palindrome Lines' : sizedRuleTitle(rule.type)
    const descriptions = sizedRuleDescriptions(grid, [rule]).slice(1)
    if (!descriptions.length) descriptions.push(`Follow the marked ${title.toLowerCase()} clues.`)
    const id = rule.type
    const current = byId.get(id)
    if (current) current.descriptions = [...new Set([...current.descriptions, ...descriptions])]
    else {
      const section = { id, title, descriptions: [...new Set(descriptions)] }
      sections.push(section)
      byId.set(id, section)
    }
  }
  return sections
}
