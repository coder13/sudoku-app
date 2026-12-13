import type { SizedConstraintRule } from './engine.ts'
import type { SizedGrid } from './grid.ts'

export type MinesweeperRule = Extract<SizedConstraintRule, { type: 'minesweeper' }>

export function isMinesweeperRule(value: unknown, grid: SizedGrid): value is MinesweeperRule {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const rule = value as Record<string, unknown>
  return Object.keys(rule).length === 2 && rule.type === 'minesweeper' && grid.size === 6 &&
    'boxRows' in grid && grid.boxRows === 2 && grid.boxColumns === 3 &&
    Array.isArray(rule.clearCells) && rule.clearCells.length >= 1 && rule.clearCells.length <= 36 &&
    rule.clearCells.every(cell => Number.isInteger(cell) && Number(cell) >= 0 && Number(cell) < 36) &&
    new Set(rule.clearCells).size === rule.clearCells.length
}

export function minesweeperRuleOf(rules: readonly SizedConstraintRule[] | undefined) {
  return rules?.find((rule): rule is MinesweeperRule => rule.type === 'minesweeper')
}

export function minesweeperShades(rule: MinesweeperRule, marks: string | undefined): string {
  const shades = [...(marks && /^[012]{36}$/.test(marks) ? marks : '0'.repeat(36))]
  for (const cell of rule.clearCells) shades[cell] = '1'
  return shades.join('')
}

function neighbors(cell: number) {
  const row = Math.floor(cell / 6), column = cell % 6
  const result: number[] = []
  for (let otherRow = Math.max(0, row - 1); otherRow <= Math.min(5, row + 1); otherRow++) {
    for (let otherColumn = Math.max(0, column - 1); otherColumn <= Math.min(5, column + 1); otherColumn++) {
      if (otherRow !== row || otherColumn !== column) result.push(otherRow * 6 + otherColumn)
    }
  }
  return result
}

function boxes() {
  return Array.from({ length: 6 }, (_, box) => {
    const firstRow = Math.floor(box / 2) * 2
    const firstColumn = box % 2 * 3
    return Array.from({ length: 6 }, (_, offset) =>
      (firstRow + Math.floor(offset / 3)) * 6 + firstColumn + offset % 3)
  })
}

export function minesweeperConflicts(values: string, rule: MinesweeperRule, marks: string | undefined): Set<number> {
  const conflicts = new Set<number>()
  if (values.length !== 36 || !/^[0-6]{36}$/.test(values) || marks !== undefined && !/^[012]{36}$/.test(marks)) {
    return new Set(Array.from({ length: 36 }, (_, cell) => cell))
  }
  const stored = marks ?? '0'.repeat(36)
  const shades = [...minesweeperShades(rule, stored)]
  for (const cell of rule.clearCells) if (stored[cell] === '2') conflicts.add(cell)

  for (let cell = 0; cell < 36; cell++) {
    if (shades[cell] !== '1' || values[cell] === '0') continue
    const around = neighbors(cell)
    const knownMines = around.filter(other => shades[other] === '2').length
    const unknown = around.filter(other => shades[other] === '0').length
    const clue = Number(values[cell])
    if (clue < knownMines || clue > knownMines + unknown) conflicts.add(cell)
  }

  const completeBoxes = boxes().flatMap(cells => cells.every(cell => shades[cell] !== '0')
    ? [{ cells, mines: cells.filter(cell => shades[cell] === '2').length }]
    : [])
  for (let first = 0; first < completeBoxes.length; first++) for (let second = first + 1; second < completeBoxes.length; second++) {
    const a = completeBoxes[first]!, b = completeBoxes[second]!
    if (a.mines !== b.mines) continue
    for (const cell of [...a.cells, ...b.cells]) conflicts.add(cell)
  }
  return conflicts
}

export function minesweeperShadeCandidates(values: string, rule: MinesweeperRule, marks: string | undefined): number[] {
  const shades = minesweeperShades(rule, marks)
  return Array.from({ length: 36 }, (_, cell) => {
    if (shades[cell] !== '0') return 0
    let mask = 0
    for (const [shade, bit] of [['1', 1], ['2', 2]] as const) {
      const next = shades.slice(0, cell) + shade + shades.slice(cell + 1)
      if (!minesweeperConflicts(values, rule, next).size) mask |= bit
    }
    return mask
  })
}

export function validMinesweeperCompletion(values: string, rule: MinesweeperRule, marks: string | undefined): boolean {
  if (!/^[1-6]{36}$/.test(values)) return false
  const shades = minesweeperShades(rule, marks)
  return /^[12]{36}$/.test(shades) && !minesweeperConflicts(values, rule, marks).size
}
