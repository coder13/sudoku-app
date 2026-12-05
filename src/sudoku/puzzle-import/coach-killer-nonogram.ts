import type { AuthoredMark } from '../authored-artwork.ts'
import type { VariantRule } from '../engine.ts'
import { solveUniqueKillerNonogram, validKillerNonogramRule } from '../killer-nonogram.ts'
import { sourceHash } from './shared.ts'

const sourceFingerprint = 'fbb12242a8d57066badf1c9ba9ad7a8fe87d5dc240538e301abd57413c85cfe7'
const publishedSolution = '138976542649532718752184396384627159296315874571849263963251487817493625425768931'

function record(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function layer(value: unknown, type: string, settings: Record<string, unknown>): value is Record<string, unknown> {
  if (!record(value) || Object.keys(value).sort().join(',') !== 'id,segments,settings,type' || value.type !== type ||
    !record(value.settings) || Object.keys(value.settings).sort().join(',') !== Object.keys(settings).sort().join(',')) return false
  const actualSettings = value.settings
  return Object.keys(settings).every(key => actualSettings[key] === settings[key]) && Array.isArray(value.segments)
}

function readOutsideRuns(value: Record<string, unknown>, axis: 'row' | 'column'): number[][] {
  const lines = Array.from({ length: 9 }, () => [] as { position: number; run: number }[])
  const positions = new Set<string>()
  for (const segment of value.segments as unknown[]) {
    if (!record(segment) || Object.keys(segment).sort().join(',') !== 'cells,parameters' ||
      !Array.isArray(segment.cells) || segment.cells.length !== 1 || !Array.isArray(segment.cells[0]) ||
      segment.cells[0].length !== 2 || !segment.cells[0].every(Number.isFinite) ||
      !record(segment.parameters) || Object.keys(segment.parameters).sort().join(',') !== 'text' ||
      typeof segment.parameters.text !== 'string' || segment.parameters.text !== '' && !/^[1-9]$/.test(segment.parameters.text)) {
      throw new Error('This Sudoku Coach Killer Nonogram export has invalid outside clues.')
    }
    if (!segment.parameters.text) continue
    const [x, y] = segment.cells[0] as number[]
    const indexValue = axis === 'column' ? x - .5 : y - .5
    const position = axis === 'column' ? y : x
    if (!Number.isInteger(indexValue) || indexValue < 0 || indexValue > 8 ||
      (axis === 'column' ? y >= 0 : x >= 0)) {
      throw new Error('This Sudoku Coach Killer Nonogram export has misplaced outside clues.')
    }
    const key = `${indexValue}:${position}`
    if (positions.has(key)) throw new Error('This Sudoku Coach Killer Nonogram export repeats an outside clue position.')
    positions.add(key)
    if (segment.parameters.text) lines[indexValue].push({ position, run: Number(segment.parameters.text) })
  }
  if (lines.some(line => line.length === 0)) throw new Error('This Sudoku Coach Killer Nonogram export is missing an outside clue.')
  return lines.map(line => line.sort((first, second) => first.position - second.position).map(clue => clue.run))
}

export async function readCoachKillerNonogram(code: string, data: Record<string, unknown>) {
  if (await sourceHash(code, data) !== sourceFingerprint) return
  const invalid = () => new Error('This Sudoku Coach Killer Nonogram export does not match its reviewed clues.')
  if (data.gridSize !== 9 || typeof data.givenDigits !== 'string' || !/^[0-9]{81}$/.test(data.givenDigits) ||
    !Array.isArray(data.givenConstraints) || data.givenConstraints.length !== 4) throw invalid()
  const [littleKiller, columnLayer, rowLayer, cellLayer] = data.givenConstraints
  if (!layer(littleKiller, 'littleKiller', {}) ||
    (littleKiller.segments as unknown[]).length !== 0 ||
    !layer(columnLayer, 'cosmeticText', { gridResolution: 2, gridZoomOut: 3, textSize: 40 }) ||
    (columnLayer.segments as unknown[]).length !== 32 ||
    !layer(rowLayer, 'cosmeticText', { gridResolution: 3, gridZoomOut: 3, textSize: 40 }) ||
    (rowLayer.segments as unknown[]).length !== 27 ||
    !layer(cellLayer, 'cosmeticText', { gridSnapToCorners: false, gridSnapToEdges: false, textSize: 30 }) ||
    (cellLayer.segments as unknown[]).length !== 73) throw invalid()

  const columns = readOutsideRuns(columnLayer, 'column')
  const rows = readOutsideRuns(rowLayer, 'row')
  const cellValues = [...data.givenDigits]
  const artwork: AuthoredMark[] = []
  const seenCells = new Set<number>()
  for (const segment of cellLayer.segments as unknown[]) {
    if (!record(segment) || Object.keys(segment).sort().join(',') !== 'cells,parameters' ||
      !Array.isArray(segment.cells) || segment.cells.length !== 1 || !Array.isArray(segment.cells[0]) ||
      segment.cells[0].length !== 2 || !segment.cells[0].every(Number.isFinite) ||
      !record(segment.parameters) || Object.keys(segment.parameters).sort().join(',') !== 'text' ||
      typeof segment.parameters.text !== 'string' || !/^[1-9]$/.test(segment.parameters.text)) throw invalid()
    const [x, y] = segment.cells[0] as number[]
    if (!Number.isInteger(x - .5) || !Number.isInteger(y - .5) || x < .5 || x > 8.5 || y < .5 || y > 8.5) throw invalid()
    const cell = (y - .5) * 9 + x - .5
    if (seenCells.has(cell) || cellValues[cell] !== '0') throw invalid()
    seenCells.add(cell)
    cellValues[cell] = segment.parameters.text
    artwork.push({ type: 'text', center: [x, y] as const, text: segment.parameters.text, size: .15,
      color: 'board-ink', opacity: 255, outlineColor: 'board-ink', outlineThickness: 0, offsetY: 0 })
  }
  if ([...cellValues].some(value => value === '0') || seenCells.size !== 73) throw invalid()
  const shadedCells = solveUniqueKillerNonogram(rows, columns)
  if (!shadedCells) throw invalid()
  const rule: VariantRule = { type: 'killer-nonogram', rows, columns, cellValues: cellValues.join(''), shadedCells }
  if (!validKillerNonogramRule(rule)) throw invalid()
  return { givens: data.givenDigits, rule, artwork, solution: publishedSolution }
}
