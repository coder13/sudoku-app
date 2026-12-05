import type { VariantRule } from './engine.ts'

export type KillerNonogramRule = Extract<VariantRule, { type: 'killer-nonogram' }>

function runsForMask(mask: number, size: number) {
  const runs: number[] = []
  let length = 0
  for (let column = 0; column < size; column++) {
    if (mask & (1 << column)) length++
    else if (length) {
      runs.push(length)
      length = 0
    }
  }
  if (length) runs.push(length)
  return runs
}

function validRuns(value: unknown, size: number): value is readonly number[] {
  return Array.isArray(value) && value.length <= Math.ceil(size / 2) &&
    value.every(run => Number.isInteger(run) && run > 0 && run <= size) &&
    value.reduce((sum, run) => sum + run, value.length - 1) <= size
}

function lineMasks(runs: readonly number[], size: number) {
  if (!validRuns(runs, size)) return []
  return Array.from({ length: 1 << size }, (_, mask) => mask)
    .filter(mask => JSON.stringify(runsForMask(mask, size)) === JSON.stringify(runs))
}

/** Return the unique shaded-cell set for a binary nonogram, or undefined if it is not unique. */
export function solveUniqueKillerNonogram(
  rows: readonly (readonly number[])[],
  columns: readonly (readonly number[])[],
  size = 9,
): number[] | undefined {
  if (!Number.isInteger(size) || size < 1 || size > 9 || rows.length !== size || columns.length !== size ||
    rows.some(runs => !validRuns(runs, size)) || columns.some(runs => !validRuns(runs, size))) return
  const rowMasks = rows.map(runs => lineMasks(runs, size))
  const columnMasks = columns.map(runs => lineMasks(runs, size))
  if (rowMasks.some(masks => !masks.length) || columnMasks.some(masks => !masks.length)) return
  const shadedCount = (sets: readonly (readonly number[])[]) => sets.reduce((sum, runs) => sum + runs.reduce((line, run) => line + run, 0), 0)
  if (shadedCount(rows) !== shadedCount(columns)) return

  const solutions: number[][] = []
  let visited = 0
  const visit = (row: number, chosen: readonly number[], possibleColumns: readonly (readonly number[])[]) => {
    if (solutions.length > 1 || ++visited > 250_000) return
    for (const mask of rowMasks[row]) {
      const narrowed = possibleColumns.map((possible, column) =>
        possible.filter(candidate => ((candidate >> row) & 1) === ((mask >> column) & 1)))
      if (narrowed.some(possible => !possible.length)) continue
      const next = [...chosen, mask]
      if (row + 1 === size) {
        solutions.push(next.flatMap((line, currentRow) => Array.from({ length: size }, (_, column) =>
          line & (1 << column) ? currentRow * size + column : -1)).filter(cell => cell >= 0))
      } else visit(row + 1, next, narrowed)
      if (solutions.length > 1 || visited > 250_000) return
    }
  }
  visit(0, [], columnMasks)
  if (solutions.length !== 1 || visited > 250_000) return
  return solutions[0]
}

export function killerNonogramCages(rule: Pick<KillerNonogramRule, 'shadedCells' | 'cellValues'>) {
  const remaining = new Set(rule.shadedCells)
  const cages: { cells: number[]; sum: number }[] = []
  while (remaining.size) {
    const first = Math.min(...remaining)
    remaining.delete(first)
    const pending = [first]
    const cells: number[] = []
    while (pending.length) {
      const cell = pending.pop()!
      cells.push(cell)
      const row = Math.floor(cell / 9), column = cell % 9
      const neighbors = [row > 0 ? cell - 9 : -1, row < 8 ? cell + 9 : -1,
        column > 0 ? cell - 1 : -1, column < 8 ? cell + 1 : -1]
      for (const neighbor of neighbors) if (neighbor >= 0 && remaining.delete(neighbor)) pending.push(neighbor)
    }
    cells.sort((a, b) => a - b)
    cages.push({ cells, sum: cells.reduce((sum, cell) => sum + Number(rule.cellValues[cell]), 0) })
  }
  return cages
}

export function killerNonogramShadeString(rule: Pick<KillerNonogramRule, 'shadedCells'>) {
  const shaded = new Set(rule.shadedCells)
  return Array.from({ length: 81 }, (_, cell) => shaded.has(cell) ? '2' : '1').join('')
}

export function killerNonogramRuns(shadedCells: readonly number[]) {
  const shaded = new Set(shadedCells)
  const runs = (cells: readonly number[]) => {
    const line: number[] = []
    let count = 0
    for (const cell of cells) {
      if (shaded.has(cell)) count++
      else if (count) {
        line.push(count)
        count = 0
      }
    }
    if (count) line.push(count)
    return line
  }
  return {
    rows: Array.from({ length: 9 }, (_, row) => runs(Array.from({ length: 9 }, (_, column) => row * 9 + column))),
    columns: Array.from({ length: 9 }, (_, column) => runs(Array.from({ length: 9 }, (_, row) => row * 9 + column))),
  }
}

export function validKillerNonogramRule(value: unknown): value is KillerNonogramRule {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const rule = value as Record<string, unknown>
  const rows = rule.rows
  const columns = rule.columns
  const shadedCells = rule.shadedCells
  if (Object.keys(rule).some(key => !['type', 'rows', 'columns', 'cellValues', 'shadedCells'].includes(key)) ||
    rule.type !== 'killer-nonogram' || !Array.isArray(rows) || rows.length !== 9 ||
    !Array.isArray(columns) || columns.length !== 9 ||
    typeof rule.cellValues !== 'string' || !/^[1-9]{81}$/.test(rule.cellValues) ||
    !Array.isArray(shadedCells) || shadedCells.length === 0 || shadedCells.length > 81 ||
    shadedCells.some(cell => !Number.isInteger(cell) || Number(cell) < 0 || Number(cell) >= 81) ||
    new Set(shadedCells).size !== shadedCells.length ||
    shadedCells.some((cell, index) => index > 0 && Number(cell) <= Number(shadedCells[index - 1]))) return false
  if (!rows.every(runs => validRuns(runs, 9)) || !columns.every(runs => validRuns(runs, 9))) return false
  const rowLines = rows as number[][]
  const columnLines = columns as number[][]
  const solution = solveUniqueKillerNonogram(rowLines, columnLines)
  const cells = shadedCells as number[]
  if (!solution || solution.length !== cells.length ||
    solution.some((cell, index) => cell !== cells[index])) return false
  const derivedRuns = killerNonogramRuns(cells)
  if (JSON.stringify(derivedRuns.rows) !== JSON.stringify(rowLines) ||
    JSON.stringify(derivedRuns.columns) !== JSON.stringify(columnLines)) return false
  return killerNonogramCages(rule as unknown as KillerNonogramRule).every(cage => {
    const length = cage.cells.length
    return length <= 9 && cage.sum >= length * (length + 1) / 2 && cage.sum <= length * (19 - length) / 2
  })
}
