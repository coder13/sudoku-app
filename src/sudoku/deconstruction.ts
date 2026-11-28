import { decodeSudokuPadEnvelope } from './sized-sudoku-pad.ts'

export const DECONSTRUCTION_SIZE = 11
export const DECONSTRUCTION_BOX_SIZE = 3
export const DECONSTRUCTION_BOX_COUNT = 9

export type DeconstructionCage = { cells: readonly number[]; sum: number; labelCell: number }
export type DeconstructionPuzzle = {
  code: string
  givens: string
  title: string
  author: string
  rules: string
  cages: readonly DeconstructionCage[]
}
export type DeconstructionPosition = {
  boxOrigins: readonly number[]
  emptyCells: readonly number[]
  entries: string
}

const RULES = 'Contained within the grid are nine non-overlapping 3x3 square regions, which must be located. Each region contains the digits 1 to 9 once each such that no digit repeats in any row or column of the grid. Cells outside regions do not contain digits. The digits in each cage sum to the clue in the top left corner, and may not repeat. Cages may include cells outside regions.'
const CODE_LIMIT = 10_000
const decoded = new Map<string, DeconstructionPuzzle>()

type RecordValue = Record<string, unknown>

function record(value: unknown): value is RecordValue {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function fail(): never {
  throw new Error('This SudokuPad Deconstruction puzzle has unsupported rules, clues, or layout.')
}

function onlyKeys(value: RecordValue, allowed: readonly string[]) {
  return Object.keys(value).every(key => allowed.includes(key))
}

function validVideoData(value: unknown) {
  return value === undefined || Array.isArray(value) && value.length <= 64 && value.every(item => record(item) &&
    onlyKeys(item, ['id', 'publishedAt', 't', 'dur']) && typeof item.id === 'string' && item.id.length <= 32 &&
    typeof item.publishedAt === 'string' && Number.isFinite(Date.parse(item.publishedAt)) &&
    typeof item.t === 'string' && item.t.length <= 160 && Number.isFinite(item.dur) && Number(item.dur) >= 0)
}

export function isDeconstructionSudokuPadEnvelope(value: unknown): boolean {
  return record(value) && record(value.metadata) && typeof value.metadata.rules === 'string' &&
    value.metadata.rules.replace(/\s+/g, ' ').trim() === RULES
}

function readCell(cell: unknown) {
  if (!record(cell) || !onlyKeys(cell, ['value']) ||
    cell.value !== undefined && !(Number.isInteger(cell.value) && Number(cell.value) >= 1 && Number(cell.value) <= 9)) return fail()
  return String(cell.value ?? 0)
}

export function readDeconstructionSudokuPad(data: unknown, code: string): DeconstructionPuzzle {
  if (!record(data) || !onlyKeys(data, ['id', 'metadata', 'cells', 'cages', 'vd']) ||
    typeof data.id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(data.id) || !record(data.metadata) ||
    !onlyKeys(data.metadata, ['source', 'title', 'author', 'rules', 'solution']) ||
    !isDeconstructionSudokuPadEnvelope(data) || !validVideoData(data.vd) ||
    !Array.isArray(data.cells) || data.cells.length !== DECONSTRUCTION_SIZE ||
    data.cells.some(row => !Array.isArray(row) || row.length !== DECONSTRUCTION_SIZE) ||
    !Array.isArray(data.cages) || data.cages.length < 1 || data.cages.length > DECONSTRUCTION_SIZE ** 2 ||
    typeof code !== 'string' || code.length > CODE_LIMIT || !/^(?:scl|ctc)[A-Za-z0-9+/=]+$/i.test(code)) return fail()

  const { title, author, rules } = data.metadata
  if (typeof title !== 'string' || !title.trim() || title.length > 72 ||
    typeof author !== 'string' || !author.trim() || author.length > 72 || typeof rules !== 'string') return fail()

  const givens = data.cells.flatMap(row => (row as unknown[]).map(readCell)).join('')
  const cageCells = new Set<number>()
  const cages = data.cages.map(value => {
    if (!record(value) || !onlyKeys(value, ['fontC', 'outlineC', 'cells', 'value']) ||
      value.fontC !== undefined && (typeof value.fontC !== 'string' || !/^#[\da-f]{3,8}$/i.test(value.fontC)) ||
      value.outlineC !== undefined && (typeof value.outlineC !== 'string' || !/^#[\da-f]{3,8}$/i.test(value.outlineC)) ||
      !Array.isArray(value.cells) || value.cells.length < 1 || value.cells.length > DECONSTRUCTION_SIZE ** 2 ||
      !Number.isInteger(value.value) || Number(value.value) < 1 || Number(value.value) > 45) return fail()
    const cells = value.cells.map(coordinate => {
      if (!Array.isArray(coordinate) || coordinate.length !== 2 ||
        coordinate.some(item => !Number.isInteger(item) || Number(item) < 0 || Number(item) >= DECONSTRUCTION_SIZE)) return fail()
      const [row, column] = coordinate as [number, number]
      const cell = row * DECONSTRUCTION_SIZE + column
      if (cageCells.has(cell)) return fail()
      cageCells.add(cell)
      return cell
    })
    if (new Set(cells).size !== cells.length) return fail()
    return { cells, sum: Number(value.value), labelCell: cells[0] }
  })
  if (data.metadata.solution !== undefined && (typeof data.metadata.solution !== 'string' ||
    data.metadata.solution.length !== DECONSTRUCTION_SIZE ** 2 || !/^[0-9]{121}$/.test(data.metadata.solution))) return fail()

  return { code, givens, title: title.trim(), author: author.trim(), rules: RULES, cages }
}

export function readDeconstructionCode(code: string): DeconstructionPuzzle {
  const cached = decoded.get(code)
  if (cached) return cached
  const puzzle = readDeconstructionSudokuPad(decodeSudokuPadEnvelope(code), code)
  if (decoded.size >= 8) decoded.delete(decoded.keys().next().value!)
  decoded.set(code, puzzle)
  return puzzle
}

export function deconstructionBoxCells(origins: readonly number[]): number[][] {
  return origins.map(origin => {
    const row = Math.floor(origin / DECONSTRUCTION_SIZE)
    const column = origin % DECONSTRUCTION_SIZE
    return Array.from({ length: DECONSTRUCTION_BOX_SIZE ** 2 }, (_, offset) =>
      (row + Math.floor(offset / DECONSTRUCTION_BOX_SIZE)) * DECONSTRUCTION_SIZE +
      column + offset % DECONSTRUCTION_BOX_SIZE)
  })
}

export function deconstructionBoxForCell(origins: readonly number[], cell: number) {
  return deconstructionBoxCells(origins).find(box => box.includes(cell))
}

export function validDeconstructionBoxOrigins(value: unknown, complete = false): value is readonly number[] {
  if (!Array.isArray(value) || value.length > DECONSTRUCTION_BOX_COUNT || complete && value.length !== DECONSTRUCTION_BOX_COUNT ||
    value.some(origin => !Number.isInteger(origin) || origin < 0 || origin >= DECONSTRUCTION_SIZE ** 2 ||
      Math.floor(Number(origin) / DECONSTRUCTION_SIZE) > DECONSTRUCTION_SIZE - DECONSTRUCTION_BOX_SIZE ||
      Number(origin) % DECONSTRUCTION_SIZE > DECONSTRUCTION_SIZE - DECONSTRUCTION_BOX_SIZE) || new Set(value).size !== value.length) return false
  const used = new Set<number>()
  for (const box of deconstructionBoxCells(value as number[])) for (const cell of box) {
    if (used.has(cell)) return false
    used.add(cell)
  }
  return true
}

export function canAddDeconstructionBox(origins: readonly number[], emptyCells: readonly number[], origin: number) {
  return validDeconstructionBoxOrigins([...origins, origin]) &&
    !deconstructionBoxCells([...origins, origin]).at(-1)!.some(cell => emptyCells.includes(cell))
}

export function validDeconstructionEmptyCells(value: unknown, origins: readonly number[]): value is readonly number[] {
  if (!Array.isArray(value) || value.length > DECONSTRUCTION_SIZE ** 2 ||
    value.some(cell => !Number.isInteger(cell) || cell < 0 || cell >= DECONSTRUCTION_SIZE ** 2) || new Set(value).size !== value.length) return false
  const boxCells = new Set(deconstructionBoxCells(origins).flat())
  return value.every(cell => !boxCells.has(cell))
}

export function isDeconstructionText(value: unknown): value is string {
  return typeof value === 'string' && value.length === DECONSTRUCTION_SIZE ** 2 && /^[0-9]{121}$/.test(value)
}

export function validDeconstructionPosition(value: unknown, givens = '0'.repeat(DECONSTRUCTION_SIZE ** 2)): value is DeconstructionPosition {
  if (!record(value) || !onlyKeys(value, ['boxOrigins', 'emptyCells', 'entries']) || !isDeconstructionText(givens) ||
    !validDeconstructionBoxOrigins(value.boxOrigins) || !validDeconstructionEmptyCells(value.emptyCells, value.boxOrigins) ||
    !isDeconstructionText(value.entries)) return false
  const active = new Set(deconstructionBoxCells(value.boxOrigins).flat())
  return value.emptyCells.every(cell => givens[cell] === '0') &&
    [...value.entries].every((digit, cell) => active.has(cell) || digit === '0') &&
    [...value.entries].every((digit, cell) => givens[cell] === '0' || digit === '0')
}

export function validDeconstructionCompletion(puzzle: DeconstructionPuzzle, origins: readonly number[], digits: string): boolean {
  if (!validDeconstructionBoxOrigins(origins, true) || digits.length !== DECONSTRUCTION_SIZE ** 2 ||
    !/^[0-9]{121}$/.test(digits)) return false
  const boxes = deconstructionBoxCells(origins)
  const active = new Set(boxes.flat())
  if ([...digits].some((digit, cell) => active.has(cell) ? digit === '0' || digit > '9' : digit !== '0')) return false
  const uniqueDigits = (cells: readonly number[]) => new Set(cells.map(cell => digits[cell])).size === cells.length
  for (const box of boxes) if (!uniqueDigits(box) || new Set(box.map(cell => digits[cell])).size !== 9) return false
  for (let index = 0; index < DECONSTRUCTION_SIZE; index++) {
    const row = Array.from({ length: DECONSTRUCTION_SIZE }, (_, column) => index * DECONSTRUCTION_SIZE + column).filter(cell => active.has(cell))
    const column = Array.from({ length: DECONSTRUCTION_SIZE }, (_, row) => row * DECONSTRUCTION_SIZE + index).filter(cell => active.has(cell))
    if (!uniqueDigits(row) || !uniqueDigits(column)) return false
  }
  for (const cage of puzzle.cages) {
    const cells = cage.cells.filter(cell => active.has(cell))
    if (!cells.length || new Set(cells.map(cell => digits[cell])).size !== cells.length ||
      cells.reduce((sum, cell) => sum + Number(digits[cell]), 0) !== cage.sum) return false
  }
  return true
}

export function deconstructionConflicts(puzzle: DeconstructionPuzzle, origins: readonly number[], digits: string): Set<number> {
  const conflicts = new Set<number>()
  if (digits.length !== DECONSTRUCTION_SIZE ** 2) return conflicts
  const boxes = deconstructionBoxCells(origins)
  const active = new Set(boxes.flat())
  for (let cell = 0; cell < digits.length; cell++) if (!active.has(cell) && digits[cell] !== '0') conflicts.add(cell)
  const duplicateCells = (cells: readonly number[]) => {
    const seen = new Map<string, number>()
    for (const cell of cells) {
      const digit = digits[cell]
      if (digit === '0') continue
      const previous = seen.get(digit)
      if (previous !== undefined) { conflicts.add(previous); conflicts.add(cell) }
      else seen.set(digit, cell)
    }
  }
  boxes.forEach(duplicateCells)
  for (let index = 0; index < DECONSTRUCTION_SIZE; index++) {
    duplicateCells(Array.from({ length: DECONSTRUCTION_SIZE }, (_, column) => index * DECONSTRUCTION_SIZE + column).filter(cell => active.has(cell)))
    duplicateCells(Array.from({ length: DECONSTRUCTION_SIZE }, (_, row) => row * DECONSTRUCTION_SIZE + index).filter(cell => active.has(cell)))
  }
  for (const cage of puzzle.cages) {
    const cells = cage.cells.filter(cell => active.has(cell) && digits[cell] !== '0')
    const digitsInCage = new Map<string, number>()
    let total = 0
    for (const cell of cells) {
      const digit = digits[cell]
      const previous = digitsInCage.get(digit)
      if (previous !== undefined) { conflicts.add(previous); conflicts.add(cell) }
      else digitsInCage.set(digit, cell)
      total += Number(digit)
    }
    if (total > cage.sum) for (const cell of cells) conflicts.add(cell)
  }
  return conflicts
}

