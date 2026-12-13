import type { VariantRule } from '../engine.ts'
import { readKropkiDots, readPath } from '../sized-rule-sudoku-pad.ts'
import { makeImportedPuzzle, record } from './shared.ts'
import { readGivens, readRegions } from './sudoku-pad-classic.ts'
import type { ImportResult } from './types.ts'

const SOURCE_ID = 'sxsm_RMullinix_f469ae946e64558606238fa520a79b1f'
const TITLE = 'Uniqueness, with a Nudge'
const RULES = `Normal Sudoku Rules apply: place the digits 1–9 exactly once in each row, column, and 3×3 box.

Find nine Nudge cells in the grid one in each row, column, and 3×3 box, each containing a different digit.  The value of a Nudge cell is its digit + 1.

Natural cells: A natural (non-Nudge) cell has a value equal to its written digit.

Unique values per clue type: For each clue type below, no value may appear more than once across all clues of that type.  Example: if one cage contains value 4, then no other cage may contain value 4.

German Whispers: Cells joined by a green line must have values that differ by at least 5.

White dots: Cells separated by a white dot have consecutive values.

Black dots: Cells separated by a black dot have values in a 1:2 ratio.

Cages: No value may repeat within a cage.

Blue diagonal: Values along the marked diagonal must not repeat.`

const FIELDS = new Set(['id', 'metadata', 'cages', 'cells', 'regions', 'lines', 'overlays'])
const METADATA_FIELDS = new Set(['source', 'title', 'author', 'rules', 'solution'])

function reject(message: string): never {
  throw new Error(message)
}

function keysMatch(value: Record<string, unknown>, expected: ReadonlySet<string>) {
  return Object.keys(value).every(key => expected.has(key))
}

function sourceCell(value: unknown) {
  if (!Array.isArray(value) || value.length !== 2 ||
    value.some(coordinate => !Number.isInteger(coordinate) || coordinate < 0 || coordinate > 8)) {
    return reject('This SudokuPad Nudge puzzle has an invalid cell reference.')
  }
  return Number(value[0]) * 9 + Number(value[1])
}

function exactCells(value: unknown, expected: readonly number[]) {
  if (!Array.isArray(value)) return false
  const cells = value.map(sourceCell)
  return cells.length === expected.length && cells.every((cell, index) => cell === expected[index])
}

function pathKey(cells: readonly number[]) {
  const forward = cells.join(',')
  const reverse = [...cells].reverse().join(',')
  return forward < reverse ? forward : reverse
}

function uniqueCells(cells: readonly number[]) {
  return [...new Set(cells)].sort((first, second) => first - second)
}

function readCages(value: unknown): { cells: number[][]; rules: VariantRule[] } {
  const fail = (): never => reject('The SudokuPad Nudge cages do not match their published layout.')
  if (!Array.isArray(value) || value.length !== 4) return fail()
  const cageCells: number[][] = []
  for (const cage of value.slice(0, 3)) {
    if (!record(cage) || !keysMatch(cage, new Set(['cells'])) || !Array.isArray(cage.cells)) return fail()
    const cells = cage.cells.map(sourceCell)
    if (!cells.length || new Set(cells).size !== cells.length) return fail()
    cageCells.push(cells)
  }
  const expectedCages = [[34, 35, 43, 52, 53], [6, 7, 8], [14]]
  if (cageCells.some((cells, index) => uniqueCells(cells).join(',') !== expectedCages[index].join(','))) return fail()
  const diagonal = value[3]
  const diagonalCells = Array.from({ length: 9 }, (_, index) => index * 10)
  if (!record(diagonal) || !keysMatch(diagonal, new Set(['cells', 'unique', 'hidden'])) ||
    diagonal.unique !== true || diagonal.hidden !== true || !exactCells(diagonal.cells, diagonalCells)) return fail()
  return {
    cells: cageCells,
    rules: cageCells.map(cells => ({ type: 'distinct-cells' as const, cells })),
  }
}

function readLines(value: unknown): { whispers: number[][]; diagonal: number[] } {
  const fail = (): never => reject('The SudokuPad Nudge lines do not match their published layout.')
  if (!Array.isArray(value) || value.length !== 5) return fail()
  const whispers: number[][] = []
  let diagonal: number[] | undefined
  for (const line of value) {
    if (!record(line) || !keysMatch(line, new Set(['wayPoints', 'color', 'thickness']))) return fail()
    if (line.color === '#34bbe6ff' && line.thickness === 1.28) {
      const points = line.wayPoints
      if (diagonal || !Array.isArray(points) || points.length !== 2 ||
        JSON.stringify(points) !== '[[0.01,0.01],[8.99,8.99]]') return fail()
      diagonal = Array.from({ length: 9 }, (_, index) => index * 10)
      continue
    }
    if (line.color !== '#67f067ff' || line.thickness !== 9.6) return fail()
    const cells = readPath(line.wayPoints, 9, 9)
    if (new Set(cells).size !== cells.length) return fail()
    whispers.push(cells)
  }
  const expected = ['38,29,19', '42,33,25', '57,66', '59,68'].map(path => pathKey(path.split(',').map(Number))).sort()
  if (!diagonal || whispers.length !== 4 ||
    whispers.map(pathKey).sort().join('|') !== expected.join('|') ||
    uniqueCells(whispers.flat()).length !== 10) return fail()
  return { whispers, diagonal }
}

export function isSudokuPadNudge(data: Record<string, unknown>) {
  return data.id === SOURCE_ID || record(data.metadata) && data.metadata.title === TITLE
}

export function readSudokuPadNudge(data: Record<string, unknown>): ImportResult {
  const fail = (): never => reject('This SudokuPad Nudge export does not match the published puzzle.')
  if (data.id !== SOURCE_ID || !keysMatch(data, FIELDS) || !record(data.metadata) ||
    !keysMatch(data.metadata, METADATA_FIELDS) || data.metadata.source !== 'SudokuMaker v2026.01.03-f5c5249' ||
    data.metadata.title !== TITLE || data.metadata.author !== 'R. Mullinix' || data.metadata.rules !== RULES ||
    data.metadata.solution !== '491852637783469152256173498879516324514327869632948715965781243148235976327694581') return fail()

  const givens = readGivens(data.cells)
  if (givens !== '0'.repeat(54) + '9' + '0'.repeat(5) + '2' + '0'.repeat(20)) return fail()
  readRegions(data.regions)
  const { cells: cages, rules: cageRules } = readCages(data.cages)
  const { whispers, diagonal } = readLines(data.lines)
  const dots = readKropkiDots(data.overlays, 9)
  if (dots.type !== 'kropki' || dots.consecutive?.pairs?.length !== 4 || dots.ratioTwo?.pairs?.length !== 4) return fail()
  const whiteCells = uniqueCells(dots.consecutive.pairs.flat())
  const blackCells = uniqueCells(dots.ratioTwo.pairs.flat())
  const whisperCells = uniqueCells(whispers.flat())
  if (whiteCells.length > 10 || blackCells.length > 10 ||
    new Set([...dots.consecutive.pairs, ...dots.ratioTwo.pairs].map(pair => [...pair].sort().join(','))).size !== 8) return fail()

  const rules: VariantRule[] = [
    { type: 'nudges' },
    ...cageRules,
    ...whispers.map(cells => ({ type: 'whispers' as const, cells, minDifference: 5 })),
    { type: 'diagonal', diagonal: 'main' },
    { type: 'kropki', consecutive: { pairs: dots.consecutive.pairs }, ratioTwo: { pairs: dots.ratioTwo.pairs } },
    { type: 'value-distinct', clueType: 'whispers', cells: whisperCells },
    { type: 'value-distinct', clueType: 'white-dots', cells: whiteCells },
    { type: 'value-distinct', clueType: 'black-dots', cells: blackCells },
    { type: 'value-distinct', clueType: 'cages', cells: uniqueCells(cages.flat()) },
  ]
  const imported = makeImportedPuzzle(givens, rules, undefined)
  return {
    ...imported,
    title: TITLE,
    sizedAuthor: 'R. Mullinix',
    authoredSolution: String(data.metadata.solution),
  }
}
