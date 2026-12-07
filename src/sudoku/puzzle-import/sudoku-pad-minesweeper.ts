import type { SizedGrid } from '../grid.ts'
import { isGridText } from '../grid.ts'
import { isMinesweeperRule, type MinesweeperRule } from '../minesweeper.ts'
import { record } from './shared.ts'
import type { ImportResult } from './types.ts'

const TITLE = 'Minesweeper'
const AUTHOR = 'TalkingFredish & Michael Lefkowitz'
const RULES = `Normal 6x6 Sudoku rules apply. (ie place the digits 1 to 6, once each, in every row, column and 2x3 box).

MINESWEEPER
- Shade some cells ('mines') and leave the others unshaded ('cleared'). Two cleared cells are shown (although one of these still needs its digit to be entered).
- Each digit in a cleared cell indicates how many mines are in the (up to 8) surrounding cells.
- No two 2x3 boxes have the same number of mines.`
const CLEAR_COLOR = '#eaeaeaff'
const OVERLAY = { angle: 0, center: [3.05, 6.35], width: 0.1, height: 6.7, backgroundColor: '#a8a8a8ff' }

type ObjectValue = Record<string, unknown>

function reject(): never {
  throw new Error('This SudokuPad Minesweeper puzzle has rules this importer cannot verify.')
}

function cellIndex(value: unknown) {
  if (!Array.isArray(value) || value.length !== 2 || value.some(coordinate =>
    !Number.isInteger(coordinate) || Number(coordinate) < 0 || Number(coordinate) >= 6)) return reject()
  return Number(value[0]) * 6 + Number(value[1])
}

function readBoxes(value: unknown) {
  if (!Array.isArray(value) || value.length !== 6) return reject()
  const expected = Array.from({ length: 6 }, (_, box) => {
    const row = Math.floor(box / 2) * 2, column = box % 2 * 3
    return Array.from({ length: 6 }, (_, offset) => (row + Math.floor(offset / 3)) * 6 + column + offset % 3)
      .sort((a, b) => a - b)
  })
  const boxes = value.map(region => {
    if (!Array.isArray(region) || region.length !== 6) return reject()
    return region.map(cellIndex).sort((a, b) => a - b)
  })
  if (new Set(boxes.flat()).size !== 36 || boxes.some(box => !expected.some(candidate =>
    candidate.every((cell, index) => cell === box[index])))) return reject()
}

function readClearCells(value: unknown): number[] {
  if (!Array.isArray(value)) return reject()
  const markers = value.filter(mark => record(mark) && mark.backgroundColor === CLEAR_COLOR)
  if (markers.length !== 2) return reject()
  const cells = markers.map(mark => {
    if (!record(mark) || Object.keys(mark).length !== 5 || mark.angle !== 0 || mark.width !== 1 || mark.height !== 1 ||
      !Array.isArray(mark.center) || mark.center.length !== 2 || mark.center.some(coordinate =>
        typeof coordinate !== 'number' || !Number.isFinite(coordinate)) ||
      Math.abs(Number(mark.center[0]) % 1 - .5) > .0001 || Math.abs(Number(mark.center[1]) % 1 - .5) > .0001) return reject()
    return cellIndex([Math.floor(Number(mark.center[0])), Math.floor(Number(mark.center[1]))])
  }).sort((a, b) => a - b)
  if (new Set(cells).size !== 2) return reject()
  return cells
}

function hasExpectedOverlay(value: unknown): boolean {
  if (!record(value) || Object.keys(value).length !== 5 || value.angle !== OVERLAY.angle ||
    value.width !== OVERLAY.width || value.height !== OVERLAY.height || value.backgroundColor !== OVERLAY.backgroundColor ||
    !Array.isArray(value.center)) return false
  return value.center.length === 2 && value.center[0] === OVERLAY.center[0] && value.center[1] === OVERLAY.center[1]
}

export function readSudokuPadMinesweeper(data: ObjectValue): ImportResult {
  const metadata = record(data.metadata) ? data.metadata : undefined
  if (!metadata || metadata.title !== TITLE || typeof metadata.rules !== 'string' || metadata.rules.trim() !== RULES ||
    metadata.author !== AUTHOR || typeof metadata.solution !== 'string' || !/^[1-6]{36}$/.test(metadata.solution) ||
    Object.keys(data).some(key => !['id', 'metadata', 'cells', 'regions', 'overlays', 'underlays'].includes(key)) ||
    Object.keys(metadata).some(key => !['source', 'title', 'author', 'rules', 'solution', 'msgcorrect'].includes(key)) ||
    typeof data.id !== 'string' || !data.id || metadata.source !== undefined && typeof metadata.source !== 'string' ||
    metadata.msgcorrect !== undefined && typeof metadata.msgcorrect !== 'string') return reject()

  if (!Array.isArray(data.cells) || data.cells.length !== 6 || data.cells.some(row => !Array.isArray(row) || row.length !== 6)) return reject()
  const givens = data.cells.flatMap(row => row as unknown[]).map((cell, index) => {
    if (!record(cell) || Object.keys(cell).some(key => key !== 'value') ||
      cell.value !== undefined && (!Number.isInteger(cell.value) || Number(cell.value) < 1 || Number(cell.value) > 6) ||
      (index === 19 ? cell.value !== 1 : cell.value !== undefined)) return reject()
    return String(cell.value ?? 0)
  }).join('')
  const grid: SizedGrid = { size: 6, boxRows: 2, boxColumns: 3 }
  const rule: MinesweeperRule = { type: 'minesweeper', clearCells: readClearCells(data.underlays) }
  readBoxes(data.regions)
  if (!isGridText(metadata.solution, grid) || !isMinesweeperRule(rule, grid) ||
    !Array.isArray(data.overlays) || data.overlays.length !== 1 || !hasExpectedOverlay(data.overlays[0])) return reject()

  return {
    givens, grid, sizedRules: [rule], title: TITLE, sizedAuthor: AUTHOR,
    authoredSolution: metadata.solution, authoredSolutionOnly: true,
  }
}
