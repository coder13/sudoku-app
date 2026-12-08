import { CLASSIC_GRID } from '../grid.ts'
import type { AuthoredMark } from '../authored-artwork.ts'
import type { SizedConstraintRule } from '../engine.ts'
import type { FogDefinition } from '../fog.ts'
import { readKropkiDots } from '../sized-rule-sudoku-pad.ts'
import type { ImportResult } from './types.ts'
import { record } from './shared.ts'

const TITLE = 'The grid of forking paths'
const AUTHOR = 'pdyxs'
const RULES = `Sudoku: Fill the grid with digits 1 to 9, so that each digit occurs exactly once in every row, every column and every 3x3 box.

Kropki: If there is a white dot between two digits, one digit must be one more than the other. If there is a black dot between two digits, one digit must be twice the other.

Rooms: The grid is divided into rooms, each of which is shaded in a different colour.

Doors: Kropki dots act as doors between rooms. Complete the room you're in and the digits on either side of a door to open a new door.

Diverging paths: At the start of the puzzle, choose to either open only black doors, or only white doors. Only open doors of the opposing colour once you've completed the room in the centre of the puzzle.

Unknowns: Each room is solvable using only the rules you've uncovered to get there - you can ignore any symbols that are unfamiliar.`
const SIZE = 13
const OFFSET = 2
const ROOM_COLORS = new Set(['#0663', '#0633', '#0603', '#6003', '#0363', '#0063'])

function reject(): never {
  throw new Error('This SudokuPad puzzle contains unsupported Forking Paths data.')
}

function hexColor(value: unknown) {
  if (typeof value !== 'string' || !/^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value)) return reject()
  const hex = value.slice(1)
  if (hex.length === 3 || hex.length === 4) return {
    color: `#${hex[0]}${hex[0]}${hex[1]}${hex[1]}${hex[2]}${hex[2]}`.toLowerCase(),
    opacity: hex.length === 4 ? Number.parseInt(`${hex[3]}${hex[3]}`, 16) : 255,
  }
  return { color: `#${hex.slice(0, 6)}`.toLowerCase(), opacity: hex.length === 8 ? Number.parseInt(hex.slice(6), 16) : 255 }
}

function centralCell(row: number, column: number) {
  if (!Number.isInteger(row) || !Number.isInteger(column) || row < OFFSET || row >= OFFSET + 9 ||
    column < OFFSET || column >= OFFSET + 9) return reject()
  return (row - OFFSET) * 9 + column - OFFSET
}

function sourceCell(cell: unknown) {
  if (!Array.isArray(cell) || cell.length !== 2 || !cell.every(Number.isInteger)) return reject()
  return centralCell(cell[0], cell[1])
}

function readRegions(value: unknown) {
  if (!Array.isArray(value) || value.length !== 9) return reject()
  const expected = Array.from({ length: 9 }, (_, box) => {
    const boxRow = Math.floor(box / 3) * 3 + OFFSET
    const boxColumn = box % 3 * 3 + OFFSET
    return Array.from({ length: 9 }, (_, index) => [boxRow + Math.floor(index / 3), boxColumn + index % 3])
      .map(([row, column]) => `${row},${column}`).sort()
  })
  const actual = value.map(region => {
    if (!Array.isArray(region) || region.length !== 9) return reject()
    return region.map(cell => {
      if (!Array.isArray(cell) || cell.length !== 2 || !cell.every(Number.isInteger)) return reject()
      return `${cell[0]},${cell[1]}`
    }).sort()
  })
  if (JSON.stringify(actual.sort((a, b) => a[0]!.localeCompare(b[0]!))) !==
    JSON.stringify(expected.sort((a, b) => a[0]!.localeCompare(b[0]!)))) return reject()
}

function readRoomRectangles(layers: readonly unknown[]) {
  return layers.flatMap(layer => {
    if (!Array.isArray(layer)) return reject()
    return layer.flatMap(mark => {
      if (!record(mark) || typeof mark.backgroundColor !== 'string' || !ROOM_COLORS.has(mark.backgroundColor.toLowerCase())) return []
      if (!Array.isArray(mark.center) || mark.center.length !== 2 ||
        !mark.center.every(value => typeof value === 'number' && Number.isFinite(value)) ||
        typeof mark.width !== 'number' || !Number.isFinite(mark.width) || mark.width <= 0 ||
        typeof mark.height !== 'number' || !Number.isFinite(mark.height) || mark.height <= 0) return reject()
      return [{ row: mark.center[0]!, column: mark.center[1]!, width: mark.width, height: mark.height,
        color: mark.backgroundColor.toLowerCase() }]
    })
  })
}

function readRoomArtwork(layers: readonly unknown[]) {
  const rectangles = readRoomRectangles(layers)
  const artwork: AuthoredMark[] = []
  const counts = new Map<string, number>()
  for (let row = OFFSET; row < OFFSET + 9; row++) for (let column = OFFSET; column < OFFSET + 9; column++) {
    const matches = rectangles.filter(rectangle => Math.abs(row + .5 - rectangle.row) < rectangle.width / 2 &&
      Math.abs(column + .5 - rectangle.column) < rectangle.height / 2)
    if (!matches.length) continue
    const { color, opacity } = hexColor(matches.at(-1)!.color)
    counts.set(color, (counts.get(color) ?? 0) + 1)
    artwork.push({ type: 'tile', center: [column - OFFSET + .5, row - OFFSET + .5], size: 1, rotation: 0, color, opacity })
  }
  if (counts.size !== ROOM_COLORS.size || artwork.length < 50) return reject()
  return artwork
}

function point(value: unknown): readonly [number, number] {
  if (!Array.isArray(value) || value.length !== 2 || !value.every(item => typeof item === 'number' && Number.isFinite(item)) ||
    value[0] < OFFSET || value[0] > OFFSET + 9 || value[1] < OFFSET || value[1] > OFFSET + 9) return reject()
  return [value[1] - OFFSET, value[0] - OFFSET]
}

function readLineArtwork(lines: unknown, arrows: unknown): AuthoredMark[] {
  if (!Array.isArray(lines) || lines.length !== 25 || !Array.isArray(arrows) || arrows.length !== 9) return reject()
  const artwork: AuthoredMark[] = []
  const lineColors = new Map<string, number>()
  for (const line of lines) {
    if (!record(line) || !Array.isArray(line.wayPoints) || line.wayPoints.length < 2 ||
      Object.keys(line).some(key => !['wayPoints', 'color', 'thickness'].includes(key)) ||
      typeof line.color !== 'string' || typeof line.thickness !== 'number' || line.thickness <= 0) return reject()
    const { color } = hexColor(line.color)
    lineColors.set(color, (lineColors.get(color) ?? 0) + 1)
    artwork.push({ type: 'line', points: line.wayPoints.map(point), thickness: line.thickness / 64, color })
  }
  if (lineColors.get('#000000') !== 7 || lineColors.get('#ffffff') !== 7 || lineColors.get('#aaaaaa') !== 11) return reject()
  for (const arrow of arrows) {
    if (!record(arrow) || !Array.isArray(arrow.wayPoints) || arrow.wayPoints.length < 2 ||
      Object.keys(arrow).some(key => !['wayPoints', 'headLength', 'color', 'thickness'].includes(key)) ||
      typeof arrow.color !== 'string' || typeof arrow.thickness !== 'number' || arrow.thickness <= 0) return reject()
    const { color } = hexColor(arrow.color)
    artwork.push({ type: 'arrow', points: arrow.wayPoints.map(point), thickness: arrow.thickness / 64, color })
  }
  return artwork
}

function readSymbolArtwork(underlays: unknown, overlays: unknown) {
  if (!Array.isArray(underlays) || !Array.isArray(overlays)) return reject()
  const artwork: AuthoredMark[] = []
  for (const mark of underlays) {
    if (!record(mark) || !Array.isArray(mark.center) || mark.center.length !== 2 || !mark.center.every(value => typeof value === 'number')) continue
    const [row, column] = mark.center
    if (row < OFFSET || row > OFFSET + 9 || column < OFFSET || column > OFFSET + 9) continue
    if (mark.angle === 45 && mark.width === .44 && mark.height === .44 && mark.backgroundColor === '#ffffff' &&
      mark.borderColor === '#000000') {
      artwork.push({ type: 'tile', center: [column - OFFSET, row - OFFSET], size: .44, rotation: 45,
        color: '#ffffff', opacity: 255, borderColor: '#000000', borderThickness: .02 })
    } else if (typeof mark.width === 'number' && mark.width === mark.height && mark.width <= .2 &&
      typeof mark.backgroundColor === 'string' && /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(mark.backgroundColor)) {
      const { color, opacity } = hexColor(mark.backgroundColor)
      artwork.push({ type: 'tile', center: [column - OFFSET, row - OFFSET], size: mark.width,
        rotation: 0, color, opacity })
    }
  }
  for (const mark of overlays) {
    if (!record(mark) || mark.angle !== 45 || mark.width !== .22 || mark.height !== .22 || mark.backgroundColor !== '#000000' ||
      !Array.isArray(mark.center) || mark.center.length !== 2 || !mark.center.every(value => typeof value === 'number')) continue
    const [row, column] = mark.center
    if (row < OFFSET || row > OFFSET + 9 || column < OFFSET || column > OFFSET + 9) continue
    artwork.push({ type: 'tile', center: [column - OFFSET, row - OFFSET], size: .22, rotation: 45, color: '#000000', opacity: 255 })
  }
  if (artwork.filter(mark => mark.type === 'tile' && mark.size === .44).length !== 8 ||
    artwork.filter(mark => mark.type === 'tile' && mark.size === .22).length !== 19 ||
    artwork.filter(mark => mark.type === 'tile' && (mark.size === .2 || mark.size === .18)).length !== 24) return reject()
  return artwork
}

function readKropki(overlays: unknown): SizedConstraintRule {
  if (!Array.isArray(overlays)) return reject()
  const dots = overlays.filter(mark => record(mark) && mark.rounded === true && typeof mark.width === 'number' && mark.width <= .5 &&
    mark.backgroundColor !== undefined && ['#ffffff', '#000000'].includes(String(mark.backgroundColor).toLowerCase()))
  if (dots.length !== 6) return reject()
  const rule = readKropkiDots(dots, SIZE)
  const convert = (marks: { pairs?: readonly (readonly [number, number])[] } | undefined) => marks?.pairs?.map(([a, b]) =>
    [sourceCell([Math.floor(a / SIZE), a % SIZE]), sourceCell([Math.floor(b / SIZE), b % SIZE])] as const)
  if (rule.type !== 'kropki') return reject()
  const consecutive = convert(rule.consecutive)
  const ratioTwo = convert(rule.ratioTwo)
  if (consecutive?.length !== 3 || ratioTwo?.length !== 3) return reject()
  return { type: 'kropki', consecutive: { pairs: consecutive }, ratioTwo: { pairs: ratioTwo } }
}

function readKnightlyParity(underlays: unknown, overlays: unknown): SizedConstraintRule {
  if (!Array.isArray(underlays) || !Array.isArray(overlays)) return reject()
  const rectangles = readRoomRectangles([underlays, overlays])
  const roomByCell = new Map<number, string>()
  for (let row = OFFSET; row < OFFSET + 9; row++) for (let column = OFFSET; column < OFFSET + 9; column++) {
    const matches = rectangles.filter(rectangle => Math.abs(row + .5 - rectangle.row) < rectangle.width / 2 &&
      Math.abs(column + .5 - rectangle.column) < rectangle.height / 2)
    if (matches.length) roomByCell.set(centralCell(row, column), matches.at(-1)!.color)
  }

  const diamonds = underlays.filter(mark => record(mark) && mark.angle === 45 && mark.width === .44 && mark.height === .44 &&
    mark.backgroundColor === '#ffffff' && mark.borderColor === '#000000')
  if (diamonds.length !== 8) return reject()
  const diamondCells = diamonds.map(mark => {
    if (!record(mark) || !Array.isArray(mark.center) || mark.center.length !== 2 ||
      !mark.center.every(value => typeof value === 'number' && Number.isFinite(value))) return reject()
    return centralCell(Math.floor(mark.center[0]), Math.floor(mark.center[1]))
  })
  if (new Set(diamondCells).size !== diamondCells.length) return reject()

  const pairs = new Map<string, readonly [number, number]>()
  for (const cell of diamondCells) {
    const room = roomByCell.get(cell)
    if (!room) continue
    for (const [other, otherRoom] of roomByCell) {
      const rowDistance = Math.abs(Math.floor(cell / 9) - Math.floor(other / 9))
      const columnDistance = Math.abs(cell % 9 - other % 9)
      if (room === otherRoom && (rowDistance === 1 && columnDistance === 2 || rowDistance === 2 && columnDistance === 1)) {
        const pair = [Math.min(cell, other), Math.max(cell, other)] as const
        pairs.set(`${pair[0]}:${pair[1]}`, pair)
      }
    }
  }
  if (!pairs.size) return reject()

  const parent = new Map<number, number>()
  const find = (cell: number): number => {
    const root = parent.get(cell)
    if (root === undefined) return cell
    if (root === cell) return cell
    const resolved = find(root)
    parent.set(cell, resolved)
    return resolved
  }
  for (const [a, b] of pairs.values()) {
    if (!parent.has(a)) parent.set(a, a)
    if (!parent.has(b)) parent.set(b, b)
    parent.set(find(a), find(b))
  }
  const components = new Map<number, number[]>()
  for (const cell of parent.keys()) {
    const root = find(cell)
    const component = components.get(root) ?? []
    component.push(cell)
    components.set(root, component)
  }
  const groups = [...components.values()].map(cells => cells.sort((a, b) => a - b)).sort((a, b) => a[0]! - b[0]!)
  if (groups.length > 6) return reject()

  const reference = (cell: number) => `R${Math.floor(cell / 9) + 1}C${cell % 9 + 1}`
  const choices = Array.from({ length: 2 ** groups.length }, (_, choice) => groups.map((cells, index) => ({
    type: 'parity' as const,
    cells,
    parity: choice & (1 << index) ? 'even' as const : 'odd' as const,
  })))
  const choiceLabels = choices.map(choice => choice.map(rule => {
    if (rule.type !== 'parity') return reject()
    return `digits in ${new Intl.ListFormat('en').format(rule.cells.map(reference))} are ${rule.parity}`
  }).join('; '))
  return { type: 'constraint-alternatives', family: 'knightly-parity', choices, choiceLabels }
}

function readFog(data: Record<string, unknown>): FogDefinition {
  if (!Array.isArray(data.foglight) || data.foglight.length !== 25 || !Array.isArray(data.triggereffect) ||
    data.triggereffect.length !== 10) return reject()
  const initialCells = data.foglight.flatMap(cell => {
    if (!Array.isArray(cell) || cell.length !== 2 || !cell.every(value => Number.isInteger(value) && value >= 0 && value < SIZE)) return reject()
    const [row, column] = cell
    return row >= OFFSET && row < OFFSET + 9 && column >= OFFSET && column < OFFSET + 9 ? [centralCell(row, column)] : []
  })
  if (!initialCells.length || new Set(initialCells).size !== initialCells.length) return reject()
  const references = (value: unknown) => {
    if (typeof value !== 'string' || !value || !/^r\d+c\d+(?:,?r\d+c\d+)*$/i.test(value)) return reject()
    const matches = value.match(/r\d+c\d+/gi)
    if (!matches || matches.join('').toLowerCase() !== value.replaceAll(',', '').toLowerCase()) return reject()
    return matches.flatMap(reference => {
      const row = Number(/^r(\d+)/i.exec(reference)![1]) - 1
      const column = Number(/c(\d+)/i.exec(reference)![1]) - 1
      if (row < 0 || row >= SIZE || column < 0 || column >= SIZE) return reject()
      return row >= OFFSET && row < OFFSET + 9 && column >= OFFSET && column < OFFSET + 9
        ? [centralCell(row, column)] : []
    })
  }
  const revealTriggers = data.triggereffect.flatMap(item => {
    if (!record(item) || !record(item.trigger) || item.trigger.type !== 'cellvalue' ||
      !record(item.effect) || item.effect.type !== 'foglight') return reject()
    const triggerCells = references(item.trigger.cell)
    const revealCells = references(item.effect.cells ?? item.effect.ce)
    return triggerCells.length && revealCells.length ? [{ triggerCells, revealCells }] : []
  })
  const covered = new Set([...initialCells, ...revealTriggers.flatMap(trigger => trigger.revealCells)])
  if (!revealTriggers.length || covered.size !== 81 || revealTriggers.some(trigger =>
    new Set(trigger.triggerCells).size !== trigger.triggerCells.length || new Set(trigger.revealCells).size !== trigger.revealCells.length)) return reject()
  return { initialCells, revealTriggers }
}

function validSolution(value: unknown, givens: string, kropki: SizedConstraintRule) {
  if (typeof value !== 'string' || value.length !== SIZE ** 2 || !/^[1-9.]+$/.test(value)) return reject()
  for (let row = 0; row < SIZE; row++) for (let column = 0; column < SIZE; column++) {
    if ((row < OFFSET || row >= OFFSET + 9 || column < OFFSET || column >= OFFSET + 9) && value[row * SIZE + column] !== '.') return reject()
  }
  const solution = Array.from({ length: 9 }, (_, row) => value.slice((row + OFFSET) * SIZE + OFFSET, (row + OFFSET) * SIZE + OFFSET + 9)).join('')
  if (!/^[1-9]{81}$/.test(solution) || [...givens].some((digit, cell) => digit !== '0' && digit !== solution[cell])) return reject()
  const houses = [
    ...Array.from({ length: 9 }, (_, row) => Array.from({ length: 9 }, (_, column) => row * 9 + column)),
    ...Array.from({ length: 9 }, (_, column) => Array.from({ length: 9 }, (_, row) => row * 9 + column)),
    ...Array.from({ length: 9 }, (_, box) => Array.from({ length: 9 }, (_, index) =>
      (Math.floor(box / 3) * 3 + Math.floor(index / 3)) * 9 + box % 3 * 3 + index % 3)),
  ]
  if (houses.some(house => new Set(house.map(cell => solution[cell])).size !== 9) || kropki.type !== 'kropki') return reject()
  const check = (pairs: readonly (readonly [number, number])[] | undefined, test: (a: number, b: number) => boolean) =>
    pairs?.every(([a, b]) => test(Number(solution[a]), Number(solution[b]))) ?? true
  if (!check(kropki.consecutive?.pairs, (a, b) => Math.abs(a - b) === 1) ||
    !check(kropki.ratioTwo?.pairs, (a, b) => a === 2 * b || b === 2 * a)) return reject()
  return solution
}

export function readSudokuPadForkingPaths(data: Record<string, unknown>): ImportResult {
  const allowedFields = ['id', 'metadata', 'cells', 'regions', 'underlays', 'overlays', 'lines', 'arrows', 'foglight', 'triggereffect']
  if (Object.keys(data).some(key => !allowedFields.includes(key)) ||
    data.id !== 'sxsm_pdyxs_5cac6d2cc83032aba06da85c0573914e' || !record(data.metadata) ||
    Object.keys(data.metadata).some(key => !['source', 'author', 'rules', 'solution', 'title'].includes(key)) ||
    data.metadata.title !== TITLE || data.metadata.author !== AUTHOR || data.metadata.rules !== RULES ||
    typeof data.metadata.source !== 'string' || !data.metadata.source.startsWith('Sudoku Maker v') ||
    !Array.isArray(data.underlays) || data.underlays.length !== 48 || !Array.isArray(data.overlays) || data.overlays.length !== 60 ||
    !Array.isArray(data.cells) || data.cells.length !== SIZE || data.cells.some(row => !Array.isArray(row) || row.length !== SIZE ||
      row.some(cell => !record(cell) || Object.keys(cell).length !== 0))) return reject()
  readRegions(data.regions)
  const givens = '0'.repeat(81)
  const kropki = readKropki(data.overlays)
  const knightlyParity = readKnightlyParity(data.underlays, data.overlays)
  const solution = validSolution(data.metadata.solution, givens, kropki)
  const notes: SizedConstraintRule[] = [
    { type: 'source-note', title: 'Fibonacci Thermometers', description: 'Digits do not decrease from the bulb. From the third cell onward, each digit equals the sum of the previous two.' },
    { type: 'source-note', title: 'Common Differences', description: 'Marked pairs in one room have the same absolute difference. That difference may change from room to room.' },
    knightlyParity,
    { type: 'source-note', title: 'Difference Thermometers', description: 'The absolute differences between consecutive digits strictly increase from the bulb.' },
    { type: 'source-note', title: 'Internal Skyscrapers', description: 'An arrow digit gives the number of taller digits visible in each marked direction, within the same room. Do not count the arrow cell.' },
    { type: 'source-note', title: 'Import notes', description: 'The source completion conflicts with its Fibonacci and Difference Thermometer marks. Custom line and arrow clues remain artwork and are not checked. Rule notes appear at once; the source’s door-based reveal flow is not preserved.' },
  ]
  const authoredArtwork = [readRoomArtwork([data.underlays, data.overlays]), readLineArtwork(data.lines, data.arrows),
    readSymbolArtwork(data.underlays, data.overlays)].flat()
  if (authoredArtwork.length > 512) return reject()
  return { givens, grid: CLASSIC_GRID, sizedRules: [kropki, ...notes], sizedAuthor: AUTHOR, title: TITLE,
    authoredSolution: solution, authoredSolutionOnly: true, sizedFog: readFog(data), authoredArtwork }
}

export function isSudokuPadForkingPaths(data: unknown): data is Record<string, unknown> {
  return record(data) && record(data.metadata) && data.metadata.title === TITLE
}
