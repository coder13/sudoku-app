import type { AuthoredMark } from '../authored-artwork.ts'
import type { PillDigitSource, VariantRule } from '../engine.ts'
import { makeImportedPuzzle, record } from './shared.ts'
import type { ImportResult } from './types.ts'

const TITLE = 'Horse Pill Armor DLC'
const AUTHOR = 'ChinStrap'
const RULES = 'Normal sudoku rules apply on the inner 9x9 grid. \n\nNumbered Rooms: All outside cells on a clue must contain a digit. That digit must also appear in the Nth position looking into the grid in the row/column, where N is the digit in the first position. Some numbered rooms clues have been given.\n\nArrows: Digits on an arrow sum to the 3 digit number formed by reading the pill attached to the arrow, left to right or top to bottom.'
const COLORS = ['#e9bfb9', '#b1cfe8', '#dcbee8', '#8adec4'] as const
const PILL_CELLS: Record<typeof COLORS[number], readonly (readonly [number, number])[]> = {
  '#e9bfb9': [[0, 1], [1, 1], [2, 1]],
  '#b1cfe8': [[1, 10], [2, 10], [3, 10]],
  '#dcbee8': [[1, 0], [2, 0], [3, 0]],
  '#8adec4': [[6, 2], [6, 3], [6, 4]],
}
const MARKERS = [
  [0, 1], [0, 2], [0, 3], [0, 4], [0, 6], [0, 9],
  [1, 0], [2, 0], [3, 0], [4, 0], [4, 10], [5, 0], [6, 0], [7, 0], [7, 10], [8, 0], [9, 0], [9, 10],
  [10, 1], [10, 2], [10, 3], [10, 6], [10, 7], [10, 8],
] as const
const CAPSULE_PATHS = [
  'M69.76 32.00L69.76 160.00A26.24 26.24 0 0 0 122.24 160.00L122.24 32.00A26.24 26.24 0 0 0 69.76 32.00Z',
  'M645.76 96.00L645.76 224.00A26.24 26.24 0 0 0 698.24 224.00L698.24 96.00A26.24 26.24 0 0 0 645.76 96.00Z',
  'M5.76 96.00L5.76 224.00A26.24 26.24 0 0 0 58.24 224.00L58.24 96.00A26.24 26.24 0 0 0 5.76 96.00Z',
  'M160.00 442.24L288.00 442.24A26.24 26.24 0 0 0 288.00 389.76L160.00 389.76A26.24 26.24 0 0 0 160.00 442.24Z',
]

function reject(): never {
  throw new Error('This Horse Pill Armor export contains unsupported puzzle data.')
}

function innerCell(row: number, column: number) {
  if (row < 1 || row > 9 || column < 1 || column > 9) return reject()
  return (row - 1) * 9 + column - 1
}

function numberedRoomCells(row: number, column: number) {
  if (row === 0) return Array.from({ length: 9 }, (_, index) => innerCell(index + 1, column))
  if (row === 10) return Array.from({ length: 9 }, (_, index) => innerCell(9 - index, column))
  if (column === 0) return Array.from({ length: 9 }, (_, index) => innerCell(row, index + 1))
  if (column === 10) return Array.from({ length: 9 }, (_, index) => innerCell(row, 9 - index))
  return reject()
}

function roomDigit(solution: string, row: number, column: number) {
  const cells = numberedRoomCells(row, column)
  const first = Number(solution[cells[0]])
  return Number(solution[cells[first - 1]])
}

function paddedCell(value: unknown): value is Record<string, unknown> {
  return record(value) && Object.keys(value).every(key => key === 'value') &&
    (value.value === undefined || Number.isInteger(value.value) && Number(value.value) >= 1 && Number(value.value) <= 9)
}

function pathCells(points: readonly (readonly [number, number])[]) {
  const snapped = points.map(([row, column]) => [Math.max(0, Math.min(10, Math.round(row - .5))),
    Math.max(0, Math.min(10, Math.round(column - .5)))] as const)
  const cells: (readonly [number, number])[] = []
  for (let index = 0; index < snapped.length - 1; index++) {
    const [row, column] = snapped[index]
    const [nextRow, nextColumn] = snapped[index + 1]
    const dr = nextRow - row
    const dc = nextColumn - column
    const steps = Math.max(Math.abs(dr), Math.abs(dc))
    const segment = dr === 0 || dc === 0
      ? Array.from({ length: steps + 1 }, (_, step) => [row + Math.sign(dr) * step, column + Math.sign(dc) * step] as const)
      : [snapped[index], snapped[index + 1]]
    for (const cell of segment) if (!cells.length || cells.at(-1)![0] !== cell[0] || cells.at(-1)![1] !== cell[1]) cells.push(cell)
  }
  if (snapped.length && !cells.length) cells.push(snapped[0])
  return cells
}

function pillSource([row, column]: readonly [number, number]): PillDigitSource {
  if (row >= 1 && row <= 9 && column >= 1 && column <= 9) return { type: 'cell', cell: innerCell(row, column) }
  return { type: 'numbered-room', cells: numberedRoomCells(row, column) }
}

function shaftSource([row, column]: readonly [number, number]): PillDigitSource | undefined {
  if (row >= 1 && row <= 9 && column >= 1 && column <= 9) return { type: 'cell', cell: innerCell(row, column) }
  if (row === 0 || row === 10 || column === 0 || column === 10) {
    return { type: 'numbered-room', cells: numberedRoomCells(row, column) }
  }
}

function sourceDigit(source: PillDigitSource, solution: string) {
  if (source.type === 'cell') return Number(solution[source.cell])
  const first = Number(solution[source.cells[0]])
  return Number(solution[source.cells[first - 1]])
}

function validateRegions(regions: unknown) {
  if (!Array.isArray(regions) || regions.length !== 9) return reject()
  for (let box = 0; box < 9; box++) {
    const top = Math.floor(box / 3) * 3 + 1
    const left = box % 3 * 3 + 1
    const expected = Array.from({ length: 9 }, (_, index) => [top + Math.floor(index / 3), left + index % 3].join(','))
    const region = regions[box]
    if (!Array.isArray(region) || region.length !== 9 || region.some(point => !Array.isArray(point) || point.length !== 2 ||
      !point.every(Number.isInteger)) || region.map(point => point.join(',')).sort().join(';') !== expected.sort().join(';')) return reject()
  }
}

function validateRowColumnCages(cages: unknown) {
  if (!Array.isArray(cages) || cages.length !== 18) return reject()
  const seen = new Set<string>()
  for (const cage of cages) {
    if (!record(cage) || Object.keys(cage).some(key => !['cells', 'unique', 'hidden', 'type'].includes(key)) ||
      cage.type !== 'rowcol' || cage.unique !== true || cage.hidden !== true || !Array.isArray(cage.cells) || cage.cells.length !== 9) return reject()
    const cells = cage.cells.map(point => {
      if (!Array.isArray(point) || point.length !== 2 || !point.every(Number.isInteger)) return reject()
      return point.join(',')
    })
    const row = Number(cells[0].split(',')[0])
    const column = Number(cells[0].split(',')[1])
    const expected = cells.every(cell => Number(cell.split(',')[0]) === row)
      ? Array.from({ length: 9 }, (_, index) => `${row},${index + 1}`)
      : cells.every(cell => Number(cell.split(',')[1]) === column)
        ? Array.from({ length: 9 }, (_, index) => `${index + 1},${column}`) : []
    if (row < 1 || row > 9 || column < 1 || column > 9 || expected.length !== 9 ||
      new Set(cells).size !== 9 || [...cells].sort().join(';') !== expected.sort().join(';')) return reject()
    const key = expected.join(';')
    if (seen.has(key)) return reject()
    seen.add(key)
  }
  if (seen.size !== 18) return reject()
}

function readHorsePillArmorArtwork(data: Record<string, unknown>, markers: ReadonlySet<string>) {
  if (!Array.isArray(data.underlays) || data.underlays.length !== MARKERS.length) return reject()
  const artwork: AuthoredMark[] = []
  const actualMarkers = new Set<string>()
  for (const underlay of data.underlays) {
    if (!record(underlay) || Object.keys(underlay).some(key => !['center', 'width', 'height', 'backgroundColor', 'rounded'].includes(key)) ||
      !Array.isArray(underlay.center) || underlay.center.length !== 2 || !underlay.center.every(Number.isFinite) ||
      underlay.width !== 1 || underlay.height !== 1 || underlay.backgroundColor !== '#e3e9eeff' || underlay.rounded !== false) return reject()
    const column = Math.round(Number(underlay.center[0]) - .5)
    const row = Math.round(Number(underlay.center[1]) - .5)
    const key = `${row},${column}`
    if (!markers.has(key) || actualMarkers.has(key)) return reject()
    actualMarkers.add(key)
    artwork.push({ type: 'tile', center: [column - 1, row - 1], size: 1, rotation: 0, color: '#e3e9ee', opacity: 255 })
  }
  if (actualMarkers.size !== markers.size) return reject()

  if (!Array.isArray(data.lines) || data.lines.length !== 331) return reject()
  const waypointLines: Record<string, unknown>[] = []
  const capsules: Record<string, unknown>[] = []
  for (const line of data.lines) {
    if (!record(line) || line.target !== 'overlay') return reject()
    if (Array.isArray(line.wayPoints)) {
      const allowed = ['wayPoints', 'color', 'thickness', 'target', 'stroke-linecap', 'stroke-linejoin']
      if (Object.keys(line).some(key => !allowed.includes(key)) || typeof line.color !== 'string' ||
        !/^#[0-9a-f]{6}$/i.test(line.color) || typeof line.thickness !== 'number' || line.thickness <= 0 ||
        !line.wayPoints.every(point => Array.isArray(point) && point.length === 2 && point.every(value =>
          typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 11))) return reject()
      waypointLines.push(line)
      artwork.push({ type: 'line', points: line.wayPoints.map(([row, column]) => [column - 1, row - 1] as const),
        thickness: line.thickness / 64, color: line.color })
      continue
    }
    if (typeof line.d !== 'string' || !CAPSULE_PATHS.includes(line.d) ||
      !['#FFFFFF', ...COLORS].includes(String(line.color)) || line.thickness !== (line.color === '#FFFFFF' ? 11 : 5)) return reject()
    capsules.push(line)
  }
  if (waypointLines.length !== 323 || capsules.length !== 8 ||
    CAPSULE_PATHS.some(path => capsules.filter(capsule => capsule.d === path).length !== 2) ||
    COLORS.some(color => waypointLines.filter(line => line.color === color && (line.wayPoints as unknown[]).length > 3).length !== 1)) return reject()
  for (const color of COLORS) for (const [row, column] of PILL_CELLS[color]) {
    const filledCapsule = capsules.find(capsule => capsule.color === color && typeof capsule.fill === 'string')
    if (!filledCapsule || filledCapsule.fill !== `${color}4d`) return reject()
    artwork.push({ type: 'tile', center: [column - 1, row - 1], size: 1, rotation: 0, color,
      opacity: 77, borderColor: '#FFFFFF', borderThickness: .08 })
  }
  return { artwork, waypointLines }
}

export function readSudokuPadHorsePillArmor(data: Record<string, unknown>): ImportResult {
  if (Object.keys(data).some(key => !['id', 'metadata', 'cells', 'regions', 'cages', 'lines', 'overlays', 'arrows', 'underlays'].includes(key)) ||
    data.id !== 'sxsm_ChinStrap_318d071f97b30885a289f7176a572720' || !record(data.metadata) ||
    data.metadata.title !== TITLE || data.metadata.author !== AUTHOR || data.metadata.rules !== RULES ||
    data.metadata.antiking !== false || data.metadata.norowcol !== true ||
    Object.keys(data.metadata).some(key => !['source', 'title', 'author', 'rules', 'antiking', 'solution', 'norowcol'].includes(key)) ||
    !Array.isArray(data.cells) || data.cells.length !== 11 || data.cells.some(row => !Array.isArray(row) || row.length !== 11) ||
    !Array.isArray(data.overlays) || data.overlays.length !== 0 || !Array.isArray(data.arrows) || data.arrows.length !== 0) return reject()
  if (typeof data.metadata.source !== 'string' || !/^SudokuMaker v\d{4}\.\d{2}\.\d{2}-[a-f0-9]+$/.test(data.metadata.source) ||
    typeof data.metadata.solution !== 'string' || !/^[1-9.]{121}$/.test(data.metadata.solution)) return reject()

  const digits: string[] = []
  for (let row = 0; row < 11; row++) for (let column = 0; column < 11; column++) {
    const cell = data.cells[row][column]
    if (!paddedCell(cell)) return reject()
    const value = Number(cell.value ?? 0)
    const allowedGiven = row === 6 && (column === 0 || column === 10) && value === 5 || row === 8 && column === 6 && value === 4
    if (value && !allowedGiven) return reject()
    if (row >= 1 && row <= 9 && column >= 1 && column <= 9) digits.push(String(value))
  }
  const givens = digits.join('')
  const metadata = data.metadata as Record<string, unknown>
  const encodedSolution = metadata.solution as string
  const solution = Array.from({ length: 9 }, (_, row) => encodedSolution.slice((row + 1) * 11 + 1, (row + 1) * 11 + 10)).join('')
  if (!/^[1-9]{81}$/.test(solution) || [...givens].some((digit, cell) => digit !== '0' && digit !== solution[cell])) return reject()
  validateRegions(data.regions)
  validateRowColumnCages(data.cages)

  const markers = new Set(MARKERS.map(([row, column]) => `${row},${column}`))
  const { artwork, waypointLines } = readHorsePillArmorArtwork(data, markers)
  const fixedRoom = (row: number, column: number, digit: number): VariantRule => ({
    type: 'numbered-room', cells: numberedRoomCells(row, column), digit,
  })
  const rules: VariantRule[] = [fixedRoom(6, 0, 5), fixedRoom(6, 10, 5)]
  for (const color of COLORS) {
    const pillCells = PILL_CELLS[color]
    const pill = pillCells.map(pillSource)
    const pillSet = new Set(pillCells.map(([row, column]) => `${row},${column}`))
    const line = waypointLines.find(item => item.color === color && (item.wayPoints as unknown[]).length > 3)
    if (!line || !Array.isArray(line.wayPoints)) return reject()
    const shaft = pathCells(line.wayPoints as (readonly [number, number])[])
      .filter(([row, column]) => !pillSet.has(`${row},${column}`))
      .flatMap((cell): PillDigitSource[] => {
        const source = shaftSource(cell)
        return source ? [source] : []
      })
    if (!shaft.length || shaft.length > 120 || ![...pill, ...shaft].some(source => source.type === 'numbered-room')) return reject()
    rules.push({ type: 'numbered-room-pill-arrow', pill, shaft })
  }

  for (const rule of rules) {
    if (rule.type === 'numbered-room') {
      const first = solution[rule.cells[0]]
      if (Number(solution[rule.cells[Number(first) - 1]]) !== rule.digit) return reject()
    } else if (rule.type === 'numbered-room-pill-arrow') {
      const pill = Number(rule.pill.map(source => sourceDigit(source, solution)).join(''))
      const sum = rule.shaft.reduce((total, source) => total + sourceDigit(source, solution), 0)
      if (sum !== pill) return reject()
    }
  }
  const imported = makeImportedPuzzle(givens, rules, undefined)
  if (!imported.variant) return reject()
  return { ...imported, variant: { ...imported.variant, author: AUTHOR }, title: TITLE,
    authoredSolution: solution, authoredSolutionOnly: true, authoredArtwork: artwork }
}
