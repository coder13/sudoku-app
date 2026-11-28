import type { CompositePosition } from './engine.ts'
import { decodeSudokuPadEnvelope } from './sized-sudoku-pad.ts'

const SIZE = 9
const HEIGHT = 12
const WIDTH = 9
const ORIGINS = [0, 3] as const
const MAX_CODE = 10_000
const RULES = /^This puzzle consists of two overlapping 9x9 classic sudoku grids which must be solved together so that normal sudoku rules apply to each grid\. The topmost 9x9 grid \(rows 1-9\) is a valid classic sudoku grid, and so is the bottom 9x9 grid \(rows 4-12\)\.$/i

type RecordValue = Record<string, unknown>

export type RollImport = {
  position: CompositePosition
  title: string
  author?: string
  authoredSolution?: string
}

const record = (value: unknown): value is RecordValue =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function reject(): never {
  throw new Error('This SudokuPad Roll Sudoku has unsupported rules, clues, or layout.')
}

function isRollRules(value: unknown): value is string {
  return typeof value === 'string' && RULES.test(value.trim().replace(/\s+/g, ' '))
}

function onlyKeys(value: RecordValue, allowed: readonly string[]) {
  return Object.keys(value).every(key => allowed.includes(key))
}

function decorativeLines(value: unknown) {
  return value === undefined || Array.isArray(value) && value.every(line => record(line) &&
    onlyKeys(line, ['target', 'thickness', 'color', 'wayPoints']) && line.target === 'overlay' &&
    typeof line.thickness === 'number' && Number.isFinite(line.thickness) && line.thickness > 0 &&
    typeof line.color === 'string' && /^#[0-9a-f]{6,8}$/i.test(line.color) &&
    Array.isArray(line.wayPoints) && line.wayPoints.length >= 2 && line.wayPoints.every(point =>
      Array.isArray(point) && point.length === 2 && point.every((coordinate: unknown) =>
        typeof coordinate === 'number' && Number.isFinite(coordinate))))
}

function decorativeUnderlays(value: unknown) {
  return value === undefined || Array.isArray(value) && value.every(underlay => record(underlay) &&
    onlyKeys(underlay, ['class', 'backgroundColor', 'center', 'width', 'height']) &&
    underlay.class === 'board-position' && typeof underlay.backgroundColor === 'string' &&
    Array.isArray(underlay.center) && underlay.center.length === 2 && underlay.center.every((coordinate: unknown) =>
      typeof coordinate === 'number' && Number.isFinite(coordinate)) &&
    underlay.width === WIDTH && underlay.height === HEIGHT)
}

function decorativeCages(value: unknown) {
  return value === undefined || Array.isArray(value) && value.every(cage => record(cage) &&
    onlyKeys(cage, ['unique', 'hidden', 'cells']) && cage.unique === false && cage.hidden === true &&
    Array.isArray(cage.cells) && cage.cells.length > 0 && cage.cells.every((cell: unknown) =>
      Array.isArray(cell) && cell.length === 2 && Number.isInteger(cell[0]) && cell[0] >= 0 && cell[0] < HEIGHT &&
      Number.isInteger(cell[1]) && cell[1] >= 0 && cell[1] < WIDTH))
}

export function isRollSudokuPadEnvelope(value: unknown): boolean {
  return record(value) && record(value.metadata) && isRollRules(value.metadata.rules)
}

function readGivens(value: unknown): number[] {
  if (!Array.isArray(value) || value.length !== HEIGHT || value.some((row: unknown) => !Array.isArray(row) || row.length !== WIDTH)) return reject()
  return (value as unknown[][]).flatMap(row => row.map((cell: unknown) => {
    if (!record(cell) || Object.keys(cell).some(key => !['given', 'value'].includes(key))) return reject()
    if (cell.value === undefined) return cell.given === true ? reject() : 0
    if (cell.given !== true || typeof cell.value !== 'number' || !Number.isInteger(cell.value) || cell.value < 1 || cell.value > SIZE) return reject()
    return cell.value
  }))
}

export function decodeRollSudokuPad(value: unknown): RollImport {
  if (!record(value) || Object.keys(value).some(key => !['id', 'cells', 'metadata', 'regions', 'cages', 'lines', 'underlays'].includes(key)) ||
    !record(value.metadata) || !onlyKeys(value.metadata, ['title', 'author', 'rules', 'solution', 'source', 'norowcol']) ||
    !isRollRules(value.metadata.rules) || value.metadata.norowcol === true ||
    (value.metadata.norowcol !== undefined && typeof value.metadata.norowcol !== 'boolean') ||
    (value.metadata.source !== undefined && typeof value.metadata.source !== 'string') ||
    (value.id !== undefined && typeof value.id !== 'string') || value.regions !== undefined ||
    !decorativeCages(value.cages) || !decorativeLines(value.lines) || !decorativeUnderlays(value.underlays)) return reject()
  const digits = readGivens(value.cells)
  const metadataSolution = value.metadata.solution
  if (metadataSolution !== undefined && (typeof metadataSolution !== 'string' ||
    metadataSolution.length !== HEIGHT * WIDTH || !/^[1-9]+$/.test(metadataSolution))) return reject()
  if ((value.metadata.title !== undefined && typeof value.metadata.title !== 'string') ||
    (value.metadata.author !== undefined && typeof value.metadata.author !== 'string')) return reject()
  const title = typeof value.metadata.title === 'string' && value.metadata.title.trim()
    ? value.metadata.title.trim().slice(0, 72) : 'Roll Sudoku'
  const author = typeof value.metadata.author === 'string' && value.metadata.author.trim()
    ? value.metadata.author.trim().slice(0, 72) : undefined
  return {
    title,
    ...(author && { author }),
    ...(typeof metadataSolution === 'string' && { authoredSolution: metadataSolution }),
    position: {
      version: 1,
      size: SIZE,
      grids: ORIGINS.map(row => ({ row, column: 0, boxRows: 3, boxColumns: 3 })),
      digits,
    },
  }
}

const decoded = new Map<string, RollImport>()

export function readRollCode(code: string): RollImport {
  const previous = decoded.get(code)
  if (previous) return previous
  if (code.length > MAX_CODE || !/^(?:scl|ctc)[A-Za-z0-9+/=]+$/i.test(code)) return reject()
  const puzzle = decodeRollSudokuPad(decodeSudokuPadEnvelope(code))
  if (decoded.size === 8) decoded.delete(decoded.keys().next().value!)
  decoded.set(code, puzzle)
  return puzzle
}

export function isRollPositionText(value: unknown): value is string {
  return typeof value === 'string' && value.length === HEIGHT * WIDTH && /^[0-9]+$/.test(value)
}

export function validRollSolution(puzzle: RollImport, solution: string): boolean {
  const { position, authoredSolution } = puzzle
  if (!/^[1-9]{108}$/.test(solution) || position.digits.some((digit, cell) => digit !== 0 && digit !== Number(solution[cell])) ||
    (authoredSolution !== undefined && authoredSolution !== solution)) return false
  const validHouse = (cells: number[]) => new Set(cells.map(cell => solution[cell])).size === SIZE
  for (const origin of ORIGINS) {
    const cell = (row: number, column: number) => (origin + row) * WIDTH + column
    for (let index = 0; index < SIZE; index++) {
      if (!validHouse(Array.from({ length: SIZE }, (_, offset) => cell(index, offset))) ||
        !validHouse(Array.from({ length: SIZE }, (_, offset) => cell(offset, index)))) return false
    }
    for (let boxRow = 0; boxRow < 3; boxRow++) for (let boxColumn = 0; boxColumn < 3; boxColumn++) {
      if (!validHouse(Array.from({ length: SIZE }, (_, offset) =>
        cell(boxRow * 3 + Math.floor(offset / 3), boxColumn * 3 + offset % 3)))) return false
    }
  }
  return true
}

export const ROLL_GRID_NAMES = ['Top', 'Bottom'] as const
export const rollRuleDescriptions = [
  'Each grid follows classic Sudoku rules. The top grid covers rows 1–9, and the bottom grid covers rows 4–12.',
  'Cells in the overlap belong to both grids and have one digit and one set of candidates.',
] as const
