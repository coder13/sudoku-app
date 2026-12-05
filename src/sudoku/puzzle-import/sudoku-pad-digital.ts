import type { SizedConstraintRule } from '../engine.ts'
import type { ImportResult } from './types.ts'

const DIGITAL_ID = 'penpaa8802ebf5253d9376cc69a0c1ebae236'
const DIGITAL_RULES = 'Normal 6x6 sudoku rules apply.\n\nAll or partial of the segments are given.\nFill 1 ~ 6 once in every row, column, and box.\nThe segments of each numbers are given below.\n\nFor Answer check,\nyou should actually fill the Numbers.'

type Segment = 'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g'
type Point = readonly [number, number]

const DIGIT_SEGMENTS: Record<number, readonly Segment[]> = {
  1: ['b', 'c'],
  2: ['a', 'b', 'g', 'e', 'd'],
  3: ['a', 'b', 'g', 'c', 'd'],
  4: ['f', 'g', 'b', 'c'],
  5: ['a', 'f', 'g', 'c', 'd'],
  6: ['a', 'f', 'g', 'e', 'c', 'd'],
}

const SEGMENT_POINTS: Record<Segment, readonly [Point, Point]> = {
  a: [[.13, .38], [.13, .62]],
  b: [[.21, .69], [.42, .69]],
  c: [[.58, .69], [.79, .69]],
  d: [[.87, .38], [.87, .62]],
  e: [[.58, .32], [.79, .32]],
  f: [[.21, .32], [.42, .32]],
  g: [[.5, .38], [.5, .62]],
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function hasKeys(value: Record<string, unknown>, keys: readonly string[]) {
  return Object.keys(value).length === keys.length && Object.keys(value).every(key => keys.includes(key))
}

function samePoint(actual: unknown, expected: Point, row: number, column: number) {
  return Array.isArray(actual) && actual.length === 2 && actual.every((value, axis) =>
    typeof value === 'number' && Number.isFinite(value) &&
    Math.abs(value - (axis === 0 ? row : column) - expected[axis]) <= .005)
}

function boxRegions(regions: unknown) {
  if (!Array.isArray(regions) || regions.length !== 6) return false
  const expected = [
    [0, 1, 2, 6, 7, 8], [3, 4, 5, 9, 10, 11],
    [12, 13, 14, 18, 19, 20], [15, 16, 17, 21, 22, 23],
    [24, 25, 26, 30, 31, 32], [27, 28, 29, 33, 34, 35],
  ]
  const actual = regions.map(region => Array.isArray(region) && region.length === 6 &&
    region.every(point => Array.isArray(point) && point.length === 2 && point.every(value => Number.isInteger(value)) &&
      Number(point[0]) >= 0 && Number(point[0]) < 6 && Number(point[1]) >= 0 && Number(point[1]) < 6)
    ? region.map((point: number[]) => point[0] * 6 + point[1]).sort((a: number, b: number) => a - b)
    : undefined)
  return actual.every((region, index) => region !== undefined && region.every((cell, cellIndex) => cell === expected[index][cellIndex]))
}

function segmentFor(value: unknown) {
  if (!record(value) || !hasKeys(value, ['wayPoints', 'color', 'thickness']) ||
    value.color !== '#000000' || value.thickness !== 6.7 || !Array.isArray(value.wayPoints) || value.wayPoints.length !== 2) {
    throw new Error('This SudokuPad Digital puzzle has unsupported segment markings.')
  }
  const [first, second] = value.wayPoints
  if (!Array.isArray(first) || !Array.isArray(second) || first.length !== 2 || second.length !== 2 ||
    [...first, ...second].some(point => typeof point !== 'number' || !Number.isFinite(point))) {
    throw new Error('This SudokuPad Digital puzzle has invalid segment geometry.')
  }
  for (let row = 0; row <= 7; row++) for (let column = 0; column < 6; column++) {
    for (const [segment, [a, b]] of Object.entries(SEGMENT_POINTS) as [Segment, readonly [Point, Point]][]) {
      const direct = samePoint(first, a, row, column) && samePoint(second, b, row, column)
      const reverse = samePoint(first, b, row, column) && samePoint(second, a, row, column)
      if (direct || reverse) return { row, column, segment }
    }
  }
  throw new Error('This SudokuPad Digital puzzle has a segment outside its grid or display key.')
}

function isSolution(solution: string) {
  const digits = [...solution].map(Number)
  const everyDigitOnce = (cells: readonly number[]) => new Set(cells.map(cell => digits[cell])).size === 6
  const rows = Array.from({ length: 6 }, (_, row) => Array.from({ length: 6 }, (_, column) => row * 6 + column))
  const columns = Array.from({ length: 6 }, (_, column) => Array.from({ length: 6 }, (_, row) => row * 6 + column))
  const boxes = [0, 1, 2, 3, 4, 5].map(box => {
    const top = Math.floor(box / 2) * 2
    const left = box % 2 * 3
    return Array.from({ length: 6 }, (_, index) => (top + Math.floor(index / 3)) * 6 + left + index % 3)
  })
  return /^[1-6]{36}$/.test(solution) && [...rows, ...columns, ...boxes].every(everyDigitOnce)
}

/** Convert the published seven-segment clues into their exact allowed digit sets. */
export function readSudokuPadDigital(data: Record<string, unknown>): ImportResult | undefined {
  if (!record(data.metadata) || data.metadata.title !== 'Digital') return
  const { metadata } = data
  const fields = ['id', 'metadata', 'cells', 'regions', 'lines', 'underlays', 'cages']
  if (!hasKeys(data, fields) || data.id !== DIGITAL_ID || !hasKeys(metadata, ['title', 'author', 'rules', 'solution']) ||
    metadata.author !== 'rhyrhy' || metadata.rules !== DIGITAL_RULES || typeof metadata.solution !== 'string' ||
    !isSolution(metadata.solution)) {
    throw new Error('This SudokuPad Digital puzzle has unsupported rules or metadata.')
  }
  if (!Array.isArray(data.cells) || data.cells.length !== 6 || data.cells.some(row => !Array.isArray(row) || row.length !== 6 ||
    row.some(cell => !record(cell) || Object.keys(cell).length !== 0)) || !boxRegions(data.regions)) {
    throw new Error('This SudokuPad Digital puzzle needs an empty 6 × 6 grid with 2 × 3 boxes.')
  }
  const [legend] = Array.isArray(data.underlays) ? data.underlays : []
  if (!Array.isArray(data.underlays) || data.underlays.length !== 1 || !record(legend) ||
    !hasKeys(legend, ['class', 'backgroundColor', 'center', 'width', 'height']) || legend.class !== 'board-position' ||
    legend.backgroundColor !== '#FFFFFF00' || JSON.stringify(legend.center) !== '[4,3]' || legend.width !== 6 || legend.height !== 8) {
    throw new Error('This SudokuPad Digital puzzle is missing its display key.')
  }
  const expectedCages = [
    `solution: ${metadata.solution}`,
    'title: Digital',
    'author: rhyrhy',
    `rules: ${DIGITAL_RULES}`,
    'msgcorrect: Congrats!',
  ]
  if (!Array.isArray(data.cages) || data.cages.length !== expectedCages.length || data.cages.some((cage, index) =>
    !record(cage) || !hasKeys(cage, ['value']) || cage.value !== expectedCages[index])) {
    throw new Error('This SudokuPad Digital puzzle contains unsupported cage data.')
  }
  if (!Array.isArray(data.lines) || data.lines.length !== 79) {
    throw new Error('This SudokuPad Digital puzzle is missing its segment clues.')
  }

  const gridSegments = new Map<number, Set<Segment>>()
  const legendSegments = new Map<number, Set<Segment>>()
  for (const line of data.lines) {
    const { row, column, segment } = segmentFor(line)
    const marks = row === 7 ? legendSegments : gridSegments
    const index = row === 7 ? column + 1 : row * 6 + column
    const cellSegments = marks.get(index) ?? new Set<Segment>()
    if (cellSegments.has(segment)) throw new Error('This SudokuPad Digital puzzle repeats a segment clue.')
    cellSegments.add(segment)
    marks.set(index, cellSegments)
  }
  if (legendSegments.size !== 6 || Object.entries(DIGIT_SEGMENTS).some(([digit, segments]) => {
    const actual = legendSegments.get(Number(digit))
    return !actual || actual.size !== segments.length || segments.some(segment => !actual.has(segment))
  })) {
    throw new Error('This SudokuPad Digital puzzle has an incomplete display key.')
  }

  const byDigits = new Map<string, number[]>()
  for (const [cell, segments] of gridSegments) {
    const digits = Object.entries(DIGIT_SEGMENTS).flatMap(([digit, pattern]) =>
      [...segments].every(segment => pattern.includes(segment)) ? [Number(digit)] : [])
    const solutionDigit = Number(metadata.solution[cell])
    if (!digits.length || !digits.includes(solutionDigit)) {
      throw new Error('This SudokuPad Digital puzzle has segment clues that conflict with its solution.')
    }
    const key = digits.join(',')
    byDigits.set(key, [...(byDigits.get(key) ?? []), cell])
  }
  const sizedRules: SizedConstraintRule[] = [...byDigits.entries()].map(([digits, cells]) => ({
    type: 'digit-restriction', shape: 'square', digits: digits.split(',').map(Number), cells,
  }))
  return {
    givens: '0'.repeat(36),
    grid: { size: 6, boxRows: 2, boxColumns: 3 },
    sizedRules,
    title: 'Digital',
    sizedAuthor: 'rhyrhy',
    authoredSolution: metadata.solution,
    authoredSolutionOnly: true,
  }
}
