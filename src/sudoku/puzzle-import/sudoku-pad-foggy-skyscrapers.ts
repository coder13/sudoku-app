import { CLASSIC_GRID } from '../grid.ts'
import { isFogDefinition, type FogDefinition } from '../fog.ts'
import { isSizedRuleList } from '../sized-rule-game.ts'
import type { SizedConstraintRule } from '../engine.ts'
import { readKropkiDots, readSizedRuleSudokuPad } from '../sized-rule-sudoku-pad.ts'
import type { ImportResult } from './types.ts'

type RecordValue = Record<string, unknown>
type Point = readonly [number, number]

const ID = 'sxsm_pagedo_5a521f584839c1590e0cda53f8bc1244'
const TITLE = 'Foggy Skyscraper Killer Sandwiches Min Max'
const AUTHOR = 'pagedo'
const RULES = `Normal Sudoku rules apply.

Outside the Grid Digits/Clues:
Skyscrapers (Icon: 2 vertical bars) - Each cell represents a ‘skyscraper’ whose height is the digit in that cell. Taller skyscrapers obscure the view of smaller ones. Clues outside the grid tell how many skyscrapers are visible looking across the row or column from the direction of the clue.
Little Killer (Icon: a diagonal arrow) - Clues outside the grid gives the sum of the digits on the indicated diagonal. Digits may repeat along the diagonal if allowed by other rules.
Sandwich sums (Icon: 3 horizontal bars) - Clues outside the grid indicate the sum of the digits between 1 and 9 in that row or column.

Other Rules:
Numbers in a Maximum grey cell with arrows pointing outwards are greater than all orthogonally adjacent cells.
Numbers in a Minimum grey cell with arrows pointing inwards are less than all orthogonally adjacent cells.
Cells joined by an X sum to 10.
Digits joined by a white dot are consecutive. Cells joined by a black dot, one digit is double the other.
Not all Xs or dots are given.
A maximum's outward facing arrow and a minimum's inward facing arrow are hidden by and X and a dot clue respectively. They are still an active maximum and an active minimum clue. They are not cancelled just hidden.
Parts of the board are covered in fog. Placing correct digits in some of the revealed cells will lift more fog and reveal other cells.`

const EXPECTED_RULE_KEYS = ['id', 'metadata', 'foglight', 'triggereffect', 'cages', 'cells', 'regions', 'lines', 'overlays', 'underlays', 'arrows']
// The line paths show which gray cells are Minimum and Maximum clues.
const LINE_GEOMETRY_SIGNATURE = 'd50268ce'
const SHADED_CENTERS = [
  [6.5, 9.5], [8.5, 9.5], [1.5, 2.5], [3.5, 3.5], [2.5, 8.5], [8.5, 10.5], [0.5, 2.5],
  [6.5, 10.5], [0.5, 5.5], [1.5, 5.5], [6.5, 7.5], [5.5, 9.5], [7.5, 9.5], [9.5, 7.5],
  [8.5, 7.5], [3.5, 4.5], [2.5, 1.5], [7.5, 10.5], [2.5, 0.5], [5.5, 10.5], [10.5, 7.5],
] as const satisfies readonly Point[]
const LITTLE_KILLER_CENTERS = [[0.5, 6.5], [10.5, 6.5], [2.5, 10.5], [4.5, 0.5], [8.5, 0.5]] as const satisfies readonly Point[]
const MINIMUM_CENTERS = [[6.5, 9.5], [8.5, 9.5], [1.5, 2.5], [3.5, 3.5], [2.5, 8.5], [1.5, 5.5]] as const satisfies readonly Point[]
const MAXIMUM_CENTERS = [[6.5, 7.5], [5.5, 9.5], [7.5, 9.5], [9.5, 7.5], [3.5, 4.5], [2.5, 1.5]] as const satisfies readonly Point[]
const BAR_CENTERS = [
  [0.1, 8.8], [0.2, 8.8], [0.3, 8.8], [10.1, 6.8], [10.2, 6.8], [10.3, 6.8],
  [2.1, 10.8], [2.2, 10.8], [2.3, 10.8], [4.8, 0.8], [4.9, 0.8], [4.7, 0.8],
  [8.1, 0.8], [8.2, 0.8], [8.3, 0.8],
] as const satisfies readonly Point[]
const OUTSIDE_CLUES = [
  { center: [0.5, 6.5] as Point, value: 8 }, { center: [0.5, 8.5] as Point, value: 8 }, { center: [10.5, 8.5] as Point, value: 2 },
  { center: [10.5, 6.5] as Point, value: 31 }, { center: [2.5, 10.5] as Point, value: 28 }, { center: [4.5, 0.5] as Point, value: 14 },
  { center: [8.5, 0.5] as Point, value: 6 },
]
const ARROW_CLUES = [
  { center: [0.5, 6.5], direction: 'south-east', vector: [1, 1] },
  { center: [10.5, 6.5], direction: 'north-west', vector: [-1, -1] },
  { center: [2.5, 10.5], direction: 'south-west', vector: [1, -1] },
  { center: [4.5, 0.5], direction: 'north-east', vector: [-1, 1] },
  { center: [8.5, 0.5], direction: 'south-east', vector: [1, 1] },
] satisfies { center: Point; direction: 'south-east' | 'north-west' | 'south-west' | 'north-east'; vector: readonly [number, number] }[]
const CONFLICTING_LITTLE_KILLER = [2.5, 10.5] as const satisfies Point
const X_CENTER = [6, 7.5] as const satisfies Point
const SKYLINE_CENTER = [10.25, 8.85] as const satisfies Point
const SKYLINE_BAR_CENTER = [10.3, 8.75] as const satisfies Point

function record(value: unknown): value is RecordValue {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function reject(): never {
  throw new Error('This SudokuPad Foggy Skyscrapers puzzle contains unsupported clues or markings.')
}

function point(value: unknown): value is Point {
  return Array.isArray(value) && value.length === 2 && value.every(coordinate =>
    typeof coordinate === 'number' && Number.isFinite(coordinate))
}

function pointKey(value: Point) {
  return `${value[0]},${value[1]}`
}

function samePointSet(actual: readonly Point[], expected: readonly Point[]) {
  return actual.length === expected.length && new Set(actual.map(pointKey)).size === actual.length &&
    expected.every(value => actual.some(candidate => pointKey(candidate) === pointKey(value)))
}

function lineGeometrySignature(lines: readonly RecordValue[]) {
  const geometry = lines.map(line => JSON.stringify(line.wayPoints)).sort().join('|')
  let hash = 2166136261
  for (const character of geometry) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619)
  return (hash >>> 0).toString(16).padStart(8, '0')
}

function cell(row: number, column: number) {
  if (!Number.isInteger(row) || !Number.isInteger(column) || row < 1 || row > 9 || column < 1 || column > 9) return reject()
  return (row - 1) * 9 + column - 1
}

function fromCanvasCell(index: number) {
  const row = Math.floor(index / 11), column = index % 11
  return cell(row, column)
}

function fromCenter(center: Point) {
  return cell(Math.round(center[0] - 0.5), Math.round(center[1] - 0.5))
}

function readRegions(value: unknown) {
  if (!Array.isArray(value) || value.length !== 9) return reject()
  return value.map(region => {
    if (!Array.isArray(region) || region.length !== 9) return reject()
    return region.map(coordinates => {
      if (!Array.isArray(coordinates) || coordinates.length !== 2 || !coordinates.every(Number.isInteger) ||
        coordinates[0] < 1 || coordinates[0] > 9 || coordinates[1] < 1 || coordinates[1] > 9) return reject()
      return [coordinates[0] - 1, coordinates[1] - 1]
    })
  })
}

function readFogReferences(value: unknown) {
  if (typeof value !== 'string' || !value) return reject()
  const references = [...value.matchAll(/r(\d+)c(\d+)/gi)]
  if (!references.length || references.map(match => match[0]).join('') !== value) return reject()
  const cells = references.flatMap(match => {
    const row = Number(match[1]) - 1, column = Number(match[2]) - 1
    if (row < 1 || row > 9 || column < 1 || column > 9) return []
    return [cell(row, column)]
  })
  if (!cells.length || new Set(cells).size !== cells.length) return reject()
  return cells
}

function readFog(foglight: unknown, triggers: unknown): FogDefinition {
  if (!Array.isArray(foglight) || !Array.isArray(triggers) || !triggers.length || triggers.length > 256) return reject()
  const initialCells = foglight.map(coordinates => {
    if (!Array.isArray(coordinates) || coordinates.length !== 2 || !coordinates.every(Number.isInteger)) return reject()
    return cell(coordinates[0], coordinates[1])
  })
  if (new Set(initialCells).size !== initialCells.length) return reject()
  const revealTriggers = triggers.map(item => {
    if (!record(item) || Object.keys(item).some(key => key !== 'trigger' && key !== 'effect') ||
      !record(item.trigger) || Object.keys(item.trigger).some(key => key !== 'type' && key !== 'cell') ||
      item.trigger.type !== 'cellvalue' || !record(item.effect) ||
      Object.keys(item.effect).some(key => key !== 'type' && key !== 'cells' && key !== 'ce') ||
      item.effect.type !== 'foglight' || item.effect.cells !== undefined && item.effect.ce !== undefined) return reject()
    return {
      triggerCells: readFogReferences(item.trigger.cell),
      revealCells: readFogReferences(item.effect.cells ?? item.effect.ce),
    }
  })
  const fog = { initialCells, revealTriggers }
  if (!isFogDefinition(fog)) return reject()
  return fog
}

function readOutsideNumbers(underlays: readonly RecordValue[]) {
  const clues = underlays.filter(mark => typeof mark.text === 'string')
  if (clues.length !== OUTSIDE_CLUES.length || clues.some(mark =>
    Object.keys(mark).some(key => !['center', 'width', 'height', 'stroke', 'text', 'fontSize', 'color', 'angle', 'rounded'].includes(key)) ||
    !point(mark.center) || mark.width !== 0 || mark.height !== 0.972 || mark.stroke !== '#ffffff' ||
    typeof mark.fontSize !== 'number' || mark.fontSize !== 33 || mark.color !== '#9b60c4ff' || mark.angle !== 0 || mark.rounded !== true ||
    !/^\d+$/.test(mark.text as string))) return reject()
  for (const expected of OUTSIDE_CLUES) {
    if (!clues.some(mark => point(mark.center) && pointKey(mark.center) === pointKey(expected.center) && Number(mark.text) === expected.value)) return reject()
  }
  return new Map(clues.map(mark => [pointKey(mark.center as Point), Number(mark.text)]))
}

function readShadedCells(underlays: readonly RecordValue[], solution: string) {
  const shades = underlays.filter(mark => mark.width === 1 && mark.height === 1 && mark.backgroundColor === '#00000018')
  if (shades.length !== SHADED_CENTERS.length || shades.some(mark =>
    Object.keys(mark).some(key => !['center', 'width', 'height', 'backgroundColor'].includes(key)) || !point(mark.center))) return reject()
  const centers = shades.map(mark => mark.center as Point)
  if (!samePointSet(centers, SHADED_CENTERS)) return reject()
  const inner = centers.filter(([row, column]) => row >= 1.5 && row <= 9.5 && column >= 1.5 && column <= 9.5)
  const minimum: number[] = [], maximum: number[] = []
  for (const center of inner) {
    const row = Math.round(center[0] - 0.5), column = Math.round(center[1] - 0.5)
    const puzzleRow = row - 1, puzzleColumn = column - 1
    const digit = Number(solution[puzzleRow * 9 + puzzleColumn])
    const neighbors = [[puzzleRow - 1, puzzleColumn], [puzzleRow + 1, puzzleColumn],
      [puzzleRow, puzzleColumn - 1], [puzzleRow, puzzleColumn + 1]]
      .filter(([r, c]) => r! >= 0 && r! < 9 && c! >= 0 && c! < 9)
      .map(([r, c]) => Number(solution[r! * 9 + c!]))
    if (neighbors.every(value => digit < value)) minimum.push(cell(row, column))
    else if (neighbors.every(value => digit > value)) maximum.push(cell(row, column))
  }
  const centerCells = (values: readonly Point[]) => values.map(center => fromCenter(center))
  if (inner.length !== 13 || minimum.length !== MINIMUM_CENTERS.length || maximum.length !== MAXIMUM_CENTERS.length ||
    new Set([...minimum, ...maximum]).size !== 12 ||
    JSON.stringify([...minimum].sort((a, b) => a - b)) !== JSON.stringify(centerCells(MINIMUM_CENTERS).sort((a, b) => a - b)) ||
    JSON.stringify([...maximum].sort((a, b) => a - b)) !== JSON.stringify(centerCells(MAXIMUM_CENTERS).sort((a, b) => a - b))) return reject()
  return { minimum, maximum }
}

function readArrowClues(arrows: unknown, numberClues: ReadonlyMap<string, number>, solution: string) {
  if (!Array.isArray(arrows) || arrows.length !== ARROW_CLUES.length) return reject()
  const rules: SizedConstraintRule[] = []
  const actualCenters: Point[] = []
  let omittedConflictingClue = false
  for (const arrow of arrows) {
    if (!record(arrow) || Object.keys(arrow).some(key => !['wayPoints', 'headLength', 'color', 'thickness'].includes(key)) ||
      !Array.isArray(arrow.wayPoints) || arrow.wayPoints.length !== 2 || !arrow.wayPoints.every(point) ||
      arrow.headLength !== 0.18 || arrow.color !== '#000000' || arrow.thickness !== 3.84) return reject()
    const [[row1, column1], [row2, column2]] = arrow.wayPoints as [Point, Point]
    const rowDirection = Math.sign(row2 - row1), columnDirection = Math.sign(column2 - column1)
    const clue = ARROW_CLUES.find(candidate => candidate.vector[0] === rowDirection && candidate.vector[1] === columnDirection &&
      Math.hypot((row1 + row2) / 2 - candidate.center[0], (column1 + column2) / 2 - candidate.center[1]) < 0.5)
    if (!clue || actualCenters.some(center => pointKey(center) === pointKey(clue.center))) return reject()
    actualCenters.push(clue.center)
    const sum = numberClues.get(pointKey(clue.center))
    if (sum === undefined) return reject()
    const row = Math.round(clue.center[0] - 0.5), column = Math.round(clue.center[1] - 0.5)
    const cells: number[] = []
    for (let r = row + rowDirection, c = column + columnDirection; r >= 1 && r <= 9 && c >= 1 && c <= 9;
      r += rowDirection, c += columnDirection) cells.push(cell(r, c))
    if (!cells.length) return reject()
    const sourceSum = cells.reduce((total, index) => total + Number(solution[index]), 0)
    if (sourceSum !== sum) {
      if (pointKey(clue.center) !== pointKey(CONFLICTING_LITTLE_KILLER) || sum !== 28 || sourceSum !== 48 || omittedConflictingClue) return reject()
      omittedConflictingClue = true
      continue
    }
    rules.push({ type: 'little-killer', direction: clue.direction, cells, sum })
  }
  if (!samePointSet(actualCenters, LITTLE_KILLER_CENTERS)) return reject()
  return { rules, omittedConflictingClue }
}

function readSandwichRules(overlays: readonly RecordValue[], numberClues: ReadonlyMap<string, number>) {
  const bars = overlays.filter(mark => mark.width === 0.09 && mark.height === 0.22)
  if (bars.length !== BAR_CENTERS.length || bars.some(mark =>
    Object.keys(mark).some(key => !['center', 'width', 'height', 'thickness', 'angle', 'backgroundColor', 'borderColor'].includes(key)) ||
    !point(mark.center) || mark.thickness !== 1.28 || mark.angle !== 90 || mark.backgroundColor !== '#FFFFFF' || mark.borderColor !== '#000000')) return reject()
  if (!samePointSet(bars.map(mark => mark.center as Point), BAR_CENTERS)) return reject()
  const specs = [
    { center: [0.5, 8.5] as Point, direction: 'south' as const, index: 7 },
    { center: [10.5, 6.5] as Point, direction: 'north' as const, index: 5 },
    { center: [2.5, 10.5] as Point, direction: 'west' as const, index: 1 },
    { center: [4.5, 0.5] as Point, direction: 'east' as const, index: 3 },
    { center: [8.5, 0.5] as Point, direction: 'east' as const, index: 7 },
  ]
  return specs.map(({ center, direction, index }): SizedConstraintRule => {
    const sum = numberClues.get(pointKey(center))
    if (sum === undefined) return reject()
    const cells = direction === 'south' ? Array.from({ length: 9 }, (_, row) => row * 9 + index)
      : direction === 'north' ? Array.from({ length: 9 }, (_, offset) => (8 - offset) * 9 + index)
        : direction === 'east' ? Array.from({ length: 9 }, (_, column) => index * 9 + column)
          : Array.from({ length: 9 }, (_, offset) => index * 9 + 8 - offset)
    return { type: 'sandwich', direction, cells, sum }
  })
}

function readSkyline(overlays: readonly RecordValue[], underlays: readonly RecordValue[], numberClues: ReadonlyMap<string, number>): SizedConstraintRule {
  const marks = overlays.filter(mark => mark.width === 0.09 && mark.height === 0.32)
  if (marks.length !== 1 || Object.keys(marks[0]!).some(key =>
    !['center', 'width', 'height', 'thickness', 'angle', 'backgroundColor', 'borderColor'].includes(key)) ||
    !point(marks[0]!.center) || pointKey(marks[0]!.center) !== pointKey(SKYLINE_CENTER) ||
    marks[0]!.thickness !== 1.28 || marks[0]!.angle !== 0 || marks[0]!.backgroundColor !== '#FFFFFF' ||
    marks[0]!.borderColor !== '#000000') return reject()
  const bars = underlays.filter(mark => mark.width === 0.09 && mark.height === 0.22)
  if (bars.length !== 1 || Object.keys(bars[0]!).some(key =>
    !['center', 'width', 'height', 'thickness', 'angle', 'backgroundColor', 'borderColor'].includes(key)) ||
    !point(bars[0]!.center) || pointKey(bars[0]!.center as Point) !== pointKey(SKYLINE_BAR_CENTER) ||
    bars[0]!.thickness !== 1.28 || bars[0]!.angle !== 0 || bars[0]!.backgroundColor !== '#FFFFFF' ||
    bars[0]!.borderColor !== '#000000') return reject()
  const count = numberClues.get(pointKey([10.5, 8.5]))
  if (count !== 2) return reject()
  return { type: 'skyscrapers', direction: 'south', index: 7, count }
}

function readKropki(overlays: readonly RecordValue[]): SizedConstraintRule {
  const dots = overlays.filter(mark => mark.rounded === true && mark.text === '' &&
    (mark.backgroundColor === '#FFFFFF' || mark.backgroundColor === '#000000'))
  if (dots.length !== 10) return reject()
  const parsed = readKropkiDots(dots, 11, { white: true, black: true })
  if (parsed.type !== 'kropki') return reject()
  const mapPairs = (pairs?: readonly (readonly [number, number])[]) => pairs?.map(([a, b]) => [fromCanvasCell(a), fromCanvasCell(b)] as const)
  const consecutive = mapPairs(parsed.consecutive?.pairs)
  const ratioTwo = mapPairs(parsed.ratioTwo?.pairs)
  if (consecutive?.length !== 6 || ratioTwo?.length !== 4) return reject()
  return { type: 'kropki', ...(consecutive && { consecutive: { pairs: consecutive } }), ...(ratioTwo && { ratioTwo: { pairs: ratioTwo } }) }
}

function readX(overlays: readonly RecordValue[]): SizedConstraintRule {
  const marks = overlays.filter(mark => mark.text === 'X')
  if (marks.length !== 1 || Object.keys(marks[0]!).some(key =>
    !['center', 'width', 'height', 'stroke', 'text', 'fontSize', 'rounded', 'backgroundColor'].includes(key)) ||
    !point(marks[0]!.center) || pointKey(marks[0]!.center) !== pointKey(X_CENTER) ||
    marks[0]!.width !== 0.35 || marks[0]!.height !== 0.35 || marks[0]!.stroke !== '#000000' ||
    marks[0]!.fontSize !== 14 || marks[0]!.rounded !== true || marks[0]!.backgroundColor !== '#FFFFFF') return reject()
  return { type: 'xv', ten: { pairs: [[cell(5, 7), cell(6, 7)]] } }
}

export function isSudokuPadFoggySkyscrapers(data: unknown): data is RecordValue {
  return record(data) && data.id === ID
}

export function readSudokuPadFoggySkyscrapers(data: RecordValue): ImportResult {
  if (Object.keys(data).length !== EXPECTED_RULE_KEYS.length || Object.keys(data).some(key => !EXPECTED_RULE_KEYS.includes(key)) ||
    !record(data.metadata) || Object.keys(data.metadata).length !== 5 ||
    Object.keys(data.metadata).some(key => !['source', 'title', 'author', 'rules', 'solution'].includes(key)) ||
    data.metadata.source !== 'Sudoku Maker v2025.05.11-efb8022' || data.metadata.title !== TITLE ||
    data.metadata.author !== AUTHOR || typeof data.metadata.rules !== 'string' ||
    data.metadata.rules.replace('Cells joined by an X sum to 10. \n', 'Cells joined by an X sum to 10.\n') !== RULES ||
    !Array.isArray(data.cells) || data.cells.length !== 11 || data.cells.some(row => !Array.isArray(row) || row.length !== 11) ||
    !Array.isArray(data.cages) || data.cages.length !== 0 || !Array.isArray(data.lines) || data.lines.length !== 58 ||
    data.lines.some(line => !record(line) || Object.keys(line).some(key => !['wayPoints', 'color', 'thickness'].includes(key)) ||
      !Array.isArray(line.wayPoints) || line.wayPoints.length !== 3 || !line.wayPoints.every(point) ||
      line.color !== '#000000' || line.thickness !== 1.92) ||
    !Array.isArray(data.overlays) || data.overlays.length !== 27 || !Array.isArray(data.underlays) ||
    !Array.isArray(data.regions) || data.regions.length !== 9 ||
    typeof data.metadata.solution !== 'string' || data.metadata.solution.length !== 121) return reject()

  if (lineGeometrySignature(data.lines as RecordValue[]) !== LINE_GEOMETRY_SIGNATURE) return reject()

  const sourceSolution = (data.metadata as RecordValue).solution as string
  const sourceRows = Array.from({ length: 11 }, (_, row) => sourceSolution.slice(row * 11, row * 11 + 11))
  if (sourceRows[0] !== '...........' || sourceRows[10] !== '...........' ||
    sourceRows.some(row => row[0] !== '.' || row[10] !== '.') ||
    sourceRows.slice(1, 10).some(row => !/^\.[1-9]{9}\.$/.test(row))) return reject()
  const solution = sourceRows.slice(1, 10).map(row => row.slice(1, 10)).join('')
  const cells = (data.cells as unknown[][]).slice(1, 10).map(row => row.slice(1, 10))
  const regions = readRegions(data.regions)
  const base = readSizedRuleSudokuPad({
    id: ID,
    metadata: { source: 'SudokuPad', title: TITLE, author: AUTHOR, rules: 'Normal Sudoku rules apply.', solution },
    cells,
    regions,
    cages: [],
  })
  if (!base.grid || base.grid.size !== CLASSIC_GRID.size || base.authoredSolution !== solution) return reject()

  const underlays = data.underlays as unknown[]
  if (underlays.length !== SHADED_CENTERS.length + OUTSIDE_CLUES.length + 1 || underlays.some(mark => !record(mark))) return reject()
  const typedUnderlays = underlays as RecordValue[]
  const numberClues = readOutsideNumbers(typedUnderlays)
  const extrema = readShadedCells(typedUnderlays, solution)
  const overlays = data.overlays as unknown[]
  if (overlays.some(mark => !record(mark))) return reject()
  const typedOverlays = overlays as RecordValue[]
  const littleKillers = readArrowClues(data.arrows, numberClues, solution)
  const rules: SizedConstraintRule[] = [
    { type: 'minimum', cells: extrema.minimum },
    { type: 'maximum', cells: extrema.maximum },
    ...littleKillers.rules,
    ...readSandwichRules(typedOverlays, numberClues),
    readSkyline(typedOverlays, typedUnderlays, numberClues),
    readX(typedOverlays),
    readKropki(typedOverlays),
  ]
  const fog = readFog(data.foglight, data.triggereffect)
  const sizedRules = littleKillers.omittedConflictingClue ? [...rules, {
    type: 'source-note' as const,
    title: 'Source clue',
    description: 'The Little Killer clue on the right side of row 2 says 28, but its diagonal sums to 48 in the published completion. The import omits this clue.',
  }] : rules
  if (!isSizedRuleList(sizedRules, base.grid)) return reject()
  return {
    ...base,
    grid: base.grid,
    sizedRules,
    sizedFog: fog,
    title: TITLE,
    sizedAuthor: AUTHOR,
  }
}
