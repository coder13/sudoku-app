import type { AuthoredMark } from '../authored-artwork.ts'
import type { VariantRule } from '../engine.ts'
import type { FogDefinition } from '../fog.ts'
import { WINDOKU_REGIONS } from '../variants.ts'
import { readKropkiDots, readPath, readSudokuPadArrowGeometry, readSudokuPadMixedArrowGeometry, readSudokuPadPillArrowGeometry,
  readSudokuPadWhisperPillArrowGeometry } from '../sized-rule-sudoku-pad.ts'
import { readSudokuPadElevators } from './sudoku-pad-elevators.ts'
import { readSudokuPadNumberedRoomMarkings } from './sudoku-pad-numbered-room.ts'
import { makeImportedPuzzle, record } from './shared.ts'

const FIELDS = new Set(['id', 'metadata', 'cells', 'regions', 'cages', 'overlays', 'underlays', 'lines', 'arrows',
  'windoku', 'diagonal+', 'diagonal-', 'foglight', 'triggereffect'])
const METADATA = new Set(['source', 'title', 'author', 'rules', 'solution', 'msgcorrect', 'antiking', 'antiknight', 'nextpuzzle', 't'])

function reject(message: string): never {
  throw new Error(message)
}

function cellIndex(value: unknown) {
  if (!Array.isArray(value) || value.length !== 2 ||
    value.some(coordinate => !Number.isInteger(coordinate) || coordinate < 0 || coordinate > 8)) {
    return reject('This SudokuPad puzzle has an invalid cell reference.')
  }
  return Number(value[0]) * 9 + Number(value[1])
}

function readGivens(cells: unknown) {
  if (!Array.isArray(cells) || cells.length !== 9 || cells.some(row => !Array.isArray(row) || row.length !== 9)) {
    return reject('This SudokuPad export requires a 9 × 9 grid.')
  }
  return cells.flat().map(cell => {
    if (!record(cell) || Object.keys(cell).some(key => key !== 'value') ||
      cell.value !== undefined && !(Number.isInteger(cell.value) && Number(cell.value) >= 1 && Number(cell.value) <= 9)) {
      return reject('This SudokuPad puzzle contains an unsupported cell clue.')
    }
    return String(cell.value ?? 0)
  }).join('')
}

function readRegions(regions: unknown) {
  if (!Array.isArray(regions) || regions.length !== 9) return reject('This SudokuPad puzzle requires nine 3 × 3 boxes.')
  const seen = new Set<number>()
  for (const region of regions) {
    if (!Array.isArray(region) || region.length !== 9) return reject('This SudokuPad puzzle requires nine 3 × 3 boxes.')
    const cells = region.map(cellIndex)
    const first = cells[0]
    const box = Math.floor(Math.floor(first / 9) / 3) * 3 + Math.floor((first % 9) / 3)
    if (cells.some(cell => Math.floor(Math.floor(cell / 9) / 3) * 3 + Math.floor((cell % 9) / 3) !== box) ||
      cells.some(cell => seen.has(cell))) return reject('This SudokuPad puzzle has invalid 3 × 3 boxes.')
    cells.forEach(cell => seen.add(cell))
  }
  if (seen.size !== 81) return reject('This SudokuPad puzzle has invalid 3 × 3 boxes.')
}

function readFogCellReferences(value: unknown) {
  if (typeof value !== 'string' || !value.length) return reject('This SudokuPad dynamic fog has an invalid cell reference.')
  const references = value.match(/r[1-9]c[1-9]/gi)
  if (!references || references.join('') !== value) return reject('This SudokuPad dynamic fog has an invalid cell reference.')
  const cells = references.map(reference => (Number(reference[1]) - 1) * 9 + Number(reference[3]) - 1)
  if (new Set(cells).size !== cells.length) return reject('This SudokuPad dynamic fog repeats a cell reference.')
  return cells
}

function readSudokuPadFog(foglight: unknown, triggereffect: unknown): FogDefinition {
  if (!Array.isArray(foglight) || !foglight.length || foglight.length > 81 || !Array.isArray(triggereffect) ||
    !triggereffect.length || triggereffect.length > 256) {
    return reject('This SudokuPad dynamic fog is missing its starting cells or reveal triggers.')
  }
  const initialCells = foglight.map(cellIndex)
  if (new Set(initialCells).size !== initialCells.length) return reject('This SudokuPad dynamic fog repeats a starting cell.')
  const revealTriggers = triggereffect.map(item => {
    if (!record(item) || Object.keys(item).some(key => key !== 'trigger' && key !== 'effect') ||
      !record(item.trigger) || Object.keys(item.trigger).some(key => key !== 'type' && key !== 'cell') ||
      item.trigger.type !== 'cellvalue' ||
      !record(item.effect) || Object.keys(item.effect).some(key => key !== 'type' && key !== 'cells' && key !== 'ce') ||
      item.effect.type !== 'foglight' || item.effect.cells !== undefined && item.effect.ce !== undefined) {
      return reject('This SudokuPad export has an unsupported fog trigger or effect.')
    }
    return {
      triggerCells: readFogCellReferences(item.trigger.cell),
      revealCells: readFogCellReferences(item.effect.cells ?? item.effect.ce),
    }
  })
  return { initialCells, revealTriggers }
}

function readThermometers(
  lines: unknown,
  underlays: unknown,
  defaultType: 'thermometer' | 'slow-thermometer' | 'fast-thermometer' | 'bulbless-thermometer',
  requireExplicitTypes = false,
  hasStandardRule = defaultType === 'thermometer',
  hasSlowRule = defaultType === 'slow-thermometer',
  hasFastRule = defaultType === 'fast-thermometer',
  defaultMinStep: 2 | 3 = 2,
  hasBulblessRule = defaultType === 'bulbless-thermometer',
): VariantRule[] {
  if (!Array.isArray(lines) || !lines.length || lines.length > 128 || underlays !== undefined &&
    (!Array.isArray(underlays) || underlays.length > 128)) {
    return reject('This SudokuPad thermometer is missing its line or bulb.')
  }
  const bulbs = (Array.isArray(underlays) ? underlays : []).map(mark => {
    if (!record(mark) || Object.keys(mark).some(key => !['center', 'width', 'height', 'rounded', 'backgroundColor', 'stroke'].includes(key)) ||
      !Array.isArray(mark.center) || mark.center.length !== 2 ||
      mark.center.some(coordinate => typeof coordinate !== 'number' || !Number.isInteger(coordinate - .5)) ||
      mark.rounded !== true || typeof mark.width !== 'number' || mark.width <= 0 || mark.width > 1 || mark.width !== mark.height ||
      typeof mark.backgroundColor !== 'string' || mark.stroke !== undefined && mark.stroke !== 'none') {
      return reject('This SudokuPad export has an unsupported thermometer bulb.')
    }
    return { cell: cellIndex([mark.center[0] - .5, mark.center[1] - .5]), color: mark.backgroundColor.toLowerCase() }
  })
  if (new Set(bulbs.map(bulb => bulb.cell)).size !== bulbs.length) return reject('Two SudokuPad thermometer bulbs overlap.')
  const rules = lines.map(line => {
    if (!record(line) || Object.keys(line).some(key => !['wayPoints', 'color', 'thickness', 'slow', 'type', 'minStep'].includes(key)) ||
      line.slow !== undefined && typeof line.slow !== 'boolean' ||
      line.type !== undefined && line.type !== 'thermometer' && line.type !== 'slow-thermometer' && line.type !== 'fast-thermometer' && line.type !== 'bulbless-thermometer' ||
      line.minStep !== undefined && line.minStep !== 2 && line.minStep !== 3 ||
      line.type === 'bulbless-thermometer' && (line.slow !== undefined || line.minStep !== undefined) ||
      typeof line.color !== 'string' || typeof line.thickness !== 'number' || line.thickness <= 0) {
      return reject('This SudokuPad export has an unsupported thermometer line.')
    }
    const explicitType = line.type ?? (line.slow === true ? 'slow-thermometer' : line.slow === false ? 'thermometer' :
      line.minStep !== undefined ? 'fast-thermometer' : undefined)
    if (requireExplicitTypes && !explicitType) return reject('This SudokuPad puzzle needs a type for each thermometer path.')
    const type = explicitType ?? defaultType
    if (line.minStep !== undefined && type !== 'fast-thermometer') return reject('A regular thermometer cannot have a minimum step.')
    const minStep = type === 'fast-thermometer' ? (line.minStep ?? defaultMinStep) : undefined
    const maximumLength = type === 'slow-thermometer' ? 81 : type === 'fast-thermometer' ? Math.floor(8 / minStep!) + 1 : 9
    const path = readPath(line.wayPoints, 9, maximumLength)
    if (path.length < 2 || new Set(path).size !== path.length) return reject('This SudokuPad thermometer has an invalid path.')
    if (type === 'bulbless-thermometer') return { type, cells: path }
    const color = line.color.toLowerCase()
    const ends = [path[0], path[path.length - 1]]
    const matching = bulbs.flatMap((bulb, index) => bulb.color === color && ends.includes(bulb.cell) ? [index] : [])
    if (matching.length !== 1) return reject('Each SudokuPad thermometer needs one matching bulb at an end of its line.')
    const [bulbIndex] = matching
    const [bulb] = bulbs.splice(bulbIndex, 1)
    const cells = bulb.cell === path[0] ? path : path.reverse()
    return type === 'fast-thermometer' ? { type, cells, minStep: minStep! } : { type, cells }
  })
  if (bulbs.length) return reject('A SudokuPad thermometer bulb is missing its line.')
  if (rules.some(rule => rule.type === 'thermometer') !== hasStandardRule ||
    rules.some(rule => rule.type === 'slow-thermometer') !== hasSlowRule ||
    rules.some(rule => rule.type === 'fast-thermometer') !== hasFastRule ||
    rules.some(rule => rule.type === 'bulbless-thermometer') !== hasBulblessRule) {
    return reject('This SudokuPad export has inconsistent thermometer rules and paths.')
  }
  return rules
}

function readCages(cages: unknown) {
  if (!Array.isArray(cages) || !cages.length || cages.length > 81) return reject('This SudokuPad puzzle has an invalid list of Killer cages.')
  const used = new Set<number>()
  const result = cages.map(cage => {
    if (!record(cage) || Object.keys(cage).some(key => !['cells', 'value', 'unique'].includes(key)) ||
      !Array.isArray(cage.cells) || typeof cage.value !== 'number' || !Number.isInteger(cage.value) ||
      cage.value < 1 || cage.value > 45 || cage.unique !== true) {
      return reject('This SudokuPad export has an unsupported Killer cage.')
    }
    const cells = cage.cells.map(cellIndex)
    if (!cells.length || new Set(cells).size !== cells.length || cells.some(cell => used.has(cell))) {
      return reject('This SudokuPad export has overlapping or invalid Killer cages.')
    }
    cells.forEach(cell => used.add(cell))
    return { cells, sum: Number(cage.value) }
  })
  return { type: 'killer-cages', cages: result } as const
}

function readQuadruples(overlays: unknown) {
  if (!Array.isArray(overlays) || !overlays.length || overlays.length > 256) {
    return reject('This SudokuPad puzzle has invalid Quadruple clues.')
  }
  const markFields = ['center', 'width', 'height', 'rounded', 'text', 'backgroundColor', 'borderColor', 'borderSize', 'thickness', 'color', 'stroke']
  const centered = (mark: Record<string, unknown>): mark is Record<string, unknown> & { center: [number, number] } =>
    Array.isArray(mark.center) && mark.center.length === 2 && mark.center.every(coordinate => typeof coordinate === 'number' && Number.isFinite(coordinate))
  const topLeft = (center: readonly number[]) => {
    const [row, column] = center
    if (!Number.isInteger(row) || !Number.isInteger(column) || row < 1 || row > 8 || column < 1 || column > 8) {
      return reject('A SudokuPad Quadruple clue must sit between four cells.')
    }
    return (row - 1) * 9 + column - 1
  }
  const circles: Record<string, unknown>[] = []
  const numbers: Record<string, unknown>[] = []
  const direct: { topLeft: number; digits: number[] }[] = []
  for (const mark of overlays) {
    if (!record(mark) || Object.keys(mark).some(key => !markFields.includes(key)) || !centered(mark)) {
      return reject('This SudokuPad export has an unsupported Quadruple clue.')
    }
    if (typeof mark.text === 'number' && Number.isInteger(mark.text) && mark.text >= 1 && mark.text <= 9 &&
      mark.width === 0.1 && mark.height === 0.1) {
      numbers.push(mark)
    } else if (mark.text === '' && mark.rounded === true && mark.width === 0.62 && mark.height === 0.62 &&
      typeof mark.backgroundColor === 'string' && mark.backgroundColor.toLowerCase() === '#ffffff' &&
      typeof mark.borderColor === 'string' && mark.borderColor.toLowerCase() === '#000000') {
      circles.push(mark)
    } else if (typeof mark.text === 'string' && /^[1-9]{1,4}$/.test(mark.text)) {
      direct.push({ topLeft: topLeft(mark.center), digits: [...mark.text].map(Number) })
    } else return reject('This SudokuPad export has an unsupported Quadruple clue.')
  }
  if (direct.length && (circles.length || numbers.length) || !direct.length && (!circles.length || !numbers.length)) {
    return reject('This SudokuPad export has an unsupported Quadruple clue.')
  }
  if (direct.length) return direct.map(rule => ({ type: 'quadruple', ...rule } as const))

  const assigned = new Map<Record<string, unknown>, number[]>()
  for (const circle of circles) assigned.set(circle, [])
  for (const mark of numbers) {
    const [row, column] = mark.center as number[]
    const matches = circles.map(circle => {
      const [circleRow, circleColumn] = circle.center as number[]
      return { circle, distance: Math.hypot(row - circleRow, column - circleColumn) }
    }).filter(({ distance }) => distance <= 0.2).sort((left, right) => left.distance - right.distance)
    if (!matches.length || matches[1]?.distance === matches[0].distance) {
      return reject('This SudokuPad export has a number that does not belong to one Quadruple circle.')
    }
    assigned.get(matches[0].circle)?.push(mark.text as number)
  }
  return circles.map(circle => {
    const digits = assigned.get(circle) ?? []
    if (!digits.length || digits.length > 4) return reject('This SudokuPad export has an invalid Quadruple circle.')
    return { type: 'quadruple' as const, topLeft: topLeft(circle.center as number[]), digits }
  })
}

const BASE_RULE = /^(?:(?:standard|normal|regular)(?: 9\s*[x×]\s*9)? sudoku rules apply[.:]?|Classic Sudoku: Every row, column and 3x3 box must contain every number from 1 to 9\.?|Normal Sudoku rules apply, i\.e\., each row, column, and 3×3 box must contain the digits 1-9 exactly once\. Additionally:)$/i
const NONCONSECUTIVE_RULE = /^Nonconsecutive: Any two orthogonally adjacent cells cannot contain consecutive digits\.?$/i
const ANTI_KNIGHT_RULE = /^(?:Anti-Knight: ?)?Cells one chess knight['’]s move apart may not have the same digit\.?$/i
const DUTCH_FLATMATES_RULE = /^Dutch Flatmates: Every 5 in the grid must have a ['’]?1['’]? directly above it or a ['’]?9['’]? directly below it\. It may have both, but it doesn['’]?t need both\.?$/i
const QUADRUPLE_RULE = /^Quadruples: Digits in white circles must be present at least once in the cells the clue touches\. If a digit appears more than once in a circle, it must be present at least that many times in the cells the clue touches\.?$/i
const KILLER_RULES = [
  /^Killer Cages: Digits in a cage may not repeat and must sum to the number in the top left corner of that cage\.?$/i,
  /^Killer cages: digits in a killer cage must sum to the number in the top left corner and cannot repeat\.?$/i,
]
const WINDOKU_RULE = /^Windoku: there are 4 indicated additional 3x3 regions\.?$/i
const SAME_PARITY_LINE_RULE = /^Digits along lines have the same parity\.?$/i
const X_SUDOKU_RULE = /^X-sudoku: digits cannot repeat along major diagonals\.?$/i
const AVERAGE_ARROW_RULES = [
  /^Some arrow shapes are in the grid; the number in the circled cell is equal to the average of all numbers along the arrow\.?(?:\s*\(For example,[^)]+\))?\.?$/i,
  /^(?:Average Arrows?:\s*)?(?:The )?(?:digit|number) (?:in|inside) (?:each )?(?:circle|bulb) (?:is|equals) the average of the digits (?:along|on|in) (?:each )?arrow(?: shaft)?s?\.?$/i,
  /^(?:The )?circled (?:digit|number) (?:is|equals) the average of the digits (?:along|on|in) (?:each )?arrow(?: shaft)?s?\.?$/i,
  /^Digits (?:along|on|in) (?:each )?arrows? average to the (?:digit|number) (?:in|inside) (?:each )?(?:circle|bulb)\.?$/i,
]
const PRODUCT_ARROW_RULES = [
  /^(?:The )?digits (?:along|on|in) (?:each )?arrows? multiply to (?:produce|give|equal) (?:the )?(?:product|digit) shown in (?:its|their|the) (?:circle|bulb)s?\.?$/i,
  /^(?:Product Arrows?:\s*)?(?:The )?(?:digit|number|product) (?:in|inside|shown in) (?:each )?(?:circle|bulb) (?:is|equals) the product of the digits (?:along|on|in) (?:each )?arrow(?: shaft)?s?\.?$/i,
]
const PILL_ARROW_RULES = [
  /^(?:The )?digits (?:along|on) (?:each )?arrows?(?: shaft)? (?:sum to|add to) (?:the )?(?:(?:two|three|2|3)-digit )?number (?:shown )?(?:in|inside) (?:the )?(?:attached )?pills?\.?$/i,
]
const GERMAN_WHISPER_ARROW_RULE = /^Adjacent digits on the Green German Whisper Arrow have a difference of five or more\.?$/i
const PILL_WHISPER_ARROW_RULE = /^The sum of the digits on the Green German Whisper Arrow equals? the three[- ]digit number in the attached oval\.?$/i
const WHISPER_ARROW_OVAL_NOTE = /^Note: Digits in the oval are not on the arrow, and do not have to follow German Whisper rules\.?$/i
const THERMOMETER_RULE = /^Digits on a thermometer must increase from the bulb to the end\.?$/i
const BULBLESS_THERMOMETER_RULE = /^Bulbless Thermometers?: Along grey lines, the digits must be in ascending or descending order \(i\.e\. the missing bulb must be at one end of the line\)\.?$/i
const KROPKI_RULE = /^Kropki: Two digits separated by a white dot are consecutive\.?$/i
const KROPKI_BLACK_RULE = /^Kropki: Two digits separated by a black dot have a 1:2 ratio\.?$/i
const KROPKI_PAIR_RULES = /^If two adjacent cells are separated by a white dot, the difference between their values must be exactly 1\.?\s*If two adjacent cells are separated by a black dot, one value must be exactly double the other\.?\s*Not all dots are given\.?$/i
const FAST_THERMOMETER_RULE = /^Also,?\s*digits along thermometers? must increase by at least ([23]) at each step(?:\s+\([^)]*\))?\.?$/i
const THERMOMETER_RULES = [
  THERMOMETER_RULE,
  /^Digits along thermometers? must increase, starting from the round bulb\.?$/i,
]
const SLOW_THERMOMETER_RULES = [
  /^Slow[- ]Thermo(?:meters?)?$/i,
  /^\(O\) Bulbs\s*(?:<=|≤)\s*Tips\s*\(\s*I\s*\)$/i,
  /^Digits mustn['’]?t decrease along thermometers from bulb to tip\.?$/i,
  /^(?:\.\.\.|…)\s*Digits may therefore repeat along thermometers\.?$/i,
  /^Colours are merely aesthetic and not part of the puzzle\.?$/i,
  /^Slow thermometers?: Digits on a slow thermo increase or stay the same but never decrease\.?$/i,
]

function readWindokuUnderlays(underlays: unknown) {
  if (!Array.isArray(underlays) || underlays.length !== WINDOKU_REGIONS.length) {
    return reject('This SudokuPad Windoku has incomplete region markings.')
  }
  const centers = WINDOKU_REGIONS.map(cells => [
    cells.reduce((sum, cell) => sum + Math.floor(cell / 9), 0) / cells.length + .5,
    cells.reduce((sum, cell) => sum + cell % 9, 0) / cells.length + .5,
  ])
  const found = new Set<string>()
  for (const mark of underlays) {
    if (!record(mark) || Object.keys(mark).some(key => !['center', 'width', 'height', 'backgroundColor'].includes(key)) ||
      !Array.isArray(mark.center) || mark.center.length !== 2 || mark.width !== 3 || mark.height !== 3 ||
      typeof mark.backgroundColor !== 'string' || !/^#[0-9a-f]{6}$/i.test(mark.backgroundColor)) {
      return reject('This SudokuPad Windoku has unsupported region markings.')
    }
    const coordinates = mark.center as number[]
    const center = centers.find(([row, column]) => row === coordinates[0] && column === coordinates[1])
    if (!center) return reject('This SudokuPad Windoku has unsupported region markings.')
    found.add(center.join(','))
  }
  if (found.size !== centers.length) return reject('This SudokuPad Windoku has overlapping region markings.')
}

function readDiagonalLines(lines: unknown) {
  if (!Array.isArray(lines) || lines.length !== 2) return reject('This SudokuPad X-Sudoku has incomplete diagonal markings.')
  const diagonals = new Set<string>()
  for (const line of lines) {
    if (!record(line) || Object.keys(line).some(key => !['wayPoints', 'color', 'thickness'].includes(key)) ||
      typeof line.color !== 'string' || typeof line.thickness !== 'number' || line.thickness <= 0 ||
      !Array.isArray(line.wayPoints) || line.wayPoints.length !== 2 ||
      line.wayPoints.some(point => !Array.isArray(point) || point.length !== 2 || point.some(n => typeof n !== 'number'))) {
      return reject('This SudokuPad X-Sudoku has unsupported diagonal markings.')
    }
    const points = line.wayPoints as number[][]
    const key = points[0][0] === 0 && points[0][1] === 0 && points[1][0] === 9 && points[1][1] === 9 ||
      points[1][0] === 0 && points[1][1] === 0 && points[0][0] === 9 && points[0][1] === 9 ? 'main'
      : points[0][0] === 0 && points[0][1] === 9 && points[1][0] === 9 && points[1][1] === 0 ||
        points[1][0] === 0 && points[1][1] === 9 && points[0][0] === 9 && points[0][1] === 0 ? 'anti' : undefined
    if (!key || diagonals.has(key)) return reject('This SudokuPad X-Sudoku has unsupported diagonal markings.')
    diagonals.add(key)
  }
  if (!diagonals.has('main') || !diagonals.has('anti')) return reject('This SudokuPad X-Sudoku has incomplete diagonal markings.')
}

function readSameParityLines(lines: unknown): VariantRule[] {
  if (!Array.isArray(lines) || !lines.length || lines.length > 128) {
    return reject('This SudokuPad Same-Parity Lines puzzle is missing its line paths.')
  }
  return lines.map(line => {
    if (!record(line) || Object.keys(line).some(key => !['wayPoints', 'color', 'thickness'].includes(key)) ||
      typeof line.color !== 'string' || typeof line.thickness !== 'number' || line.thickness <= 0) {
      return reject('This SudokuPad export has an unsupported Same-Parity Line.')
    }
    const cells = readPath(line.wayPoints, 9, 82)
    if (cells.length < 2 || new Set(cells).size !== cells.length) {
      return reject('This SudokuPad Same-Parity Line has an invalid path.')
    }
    return { type: 'same-parity-line', cells }
  })
}

const OUTSIDE_CLUE_RULE = /^A clue X outside the grid indicates that X must appear in the N-th cell in that direction, where N is the digit in the cell immediately next to the clue\.?$/i
const SHARED_CELLS_RULE = /^Shaded cells must share the same digit across all four puzzles\. All shared cells are given\.?$/i
const OTHER_QUARTET_CLUES_NOTE = /^\(The other three clues: Skyscrapers, Sandwich, and X-Triplet Average\)$/i
const ALTERNATING_PARITY_RULE = /^Digits along red lines alternate between odd and even\.?$/i
const INEQUALITY_RULE = /^Inequality signs between two cells point towards the smaller digit\.?$/i
const ELEVATORS_RULE = /^Elevators: Digits in elevators \(grey rectangles\) tell how many digits can be seen in that column, looking up from the bottom\. Larger digits hide smaller digits from view\. Digits do not repeat in elevators\.?$/i
const NUMBERED_ROOMS_RULE = /^Numbered Rooms?: A clue outside the grid indicates the digit which has to be placed in the Nth cell in the corresponding direction, where N is the digit placed in the first cell in that direction\.?$/i

function readGermanWhispers(lines: unknown, minDifference: number): VariantRule[] {
  if (!Array.isArray(lines) || !lines.length || lines.length > 128) {
    return reject('This SudokuPad German Whispers puzzle is missing its line paths.')
  }
  return lines.map(line => {
    if (!record(line) || Object.keys(line).some(key => !['wayPoints', 'color', 'thickness'].includes(key)) ||
      typeof line.color !== 'string' || !/^#67f067(?:ff)?$/i.test(line.color) ||
      typeof line.thickness !== 'number' || line.thickness <= 0) {
      return reject('This SudokuPad export has an unsupported German Whispers line.')
    }
    const cells = readPath(line.wayPoints, 9, 82)
    if (cells.length < 2 || cells.some((cell, index) => index > 0 && cell === cells[index - 1])) {
      return reject('This SudokuPad German Whispers line has an invalid path.')
    }
    return { type: 'whispers', cells, minDifference }
  })
}

function germanWhispersDifference(clause: string) {
  const match = /^Adjacent digits along green German Whispers lines must differ by at least ([1-8])\. All possible German Whispers lines are given\.?$/i.exec(clause)
  return match ? Number(match[1]) : undefined
}

function isDynamicFogDescription(clause: string) {
  return /^The grid is covered in dynamic fog\. Entering a correct digit will clear fog in an unknown number of other cells in the grid\. No guessing is necessary to complete this puzzle\.?$/i.test(clause) ||
    /^Shaded cells are hidden\. When a cell is filled with the correct digit it may reveal other shaded cells\. No guessing is required\.?$/i.test(clause)
}

function normalizeClassicRuleHeadings(clauses: string[]) {
  if (clauses[0] === '**Sudoku, Elevators, Numbered Rooms**') {
    clauses = clauses.slice(1).map(clause => clause.replace(/^-\s*/, ''))
    clauses[0] = clauses[0]?.replace(/^Standard 9x9 sudoku: The digits 1 through 9 appear in every row, column, and box without repetition\.?$/i,
      'Standard 9x9 sudoku rules apply.') ?? clauses[0]
  }
  const normalized: string[] = []
  for (let index = 0; index < clauses.length; index++) {
    const clause = clauses[index]
    const detail = clauses[index + 1]
    if (index === 0 && clause === 'Normal Sudoku rules apply:' &&
      detail === 'Each row, column, and 3x3 box must contain the numbers 1-9 once.') {
      normalized.push('Normal 9x9 sudoku rules apply.')
      index++
    } else if (index === 0 && clause === '🔲 Normal 9×9 sudoku rules apply:' &&
      detail === 'Place the digits 1–9 in every row, column, and 3×3 box.') {
      normalized.push('Normal 9x9 sudoku rules apply.')
      index++
    } else if (clause === '➶ Arrows:' &&
      /^Digits along an arrow sum to the digit in the attached circle \(Digits on arrow['’]s circle are read left to right, top to bottom\)\.$/i.test(detail ?? '')) {
      normalized.push('SudokuPad mixed pill and circle arrows.')
      index++
    } else if (clause === '⚪ White Kropki dots:' &&
      /^A white dot between cells means the digits are consecutive\. Not all dots are shown\.$/i.test(detail ?? '')) {
      normalized.push('Kropki: Two digits separated by a white dot are consecutive.')
      index++
    } else if (/^Kropki rules?:?$/i.test(clause) && KROPKI_PAIR_RULES.test(detail ?? '')) {
      normalized.push('Kropki: Two digits separated by a white dot are consecutive.')
      normalized.push('Kropki: Two digits separated by a black dot have a 1:2 ratio.')
      index++
    } else if (clause === '🌫️ Dynamic Fog of War:' && isDynamicFogDescription(detail ?? '')) {
      normalized.push('Dynamic fog:', detail!)
      index++
    } else normalized.push(clause)
  }
  return normalized
}

function readFogMaskCage(cages: unknown, hasDynamicFog: boolean) {
  if (!Array.isArray(cages)) return undefined
  const indexes = cages.flatMap((cage, index) => record(cage) && cage.value === 'Foglight' ? [index] : [])
  if (!indexes.length) return undefined
  if (!hasDynamicFog || indexes.length !== 1) return reject('This SudokuPad export has an unsupported fog mask.')
  const [index] = indexes
  const marker = cages[index]
  if (!record(marker) || Object.keys(marker).some(key => key !== 'cells' && key !== 'value') ||
    !Array.isArray(marker.cells) || marker.cells.length === 0 || marker.cells.length >= 81) {
    return reject('This SudokuPad export has an invalid fog mask.')
  }
  const hidden = marker.cells.map(cellIndex)
  if (new Set(hidden).size !== hidden.length) return reject('This SudokuPad fog mask repeats a cell.')
  const hiddenCells = new Set(hidden)
  return {
    initialCells: Array.from({ length: 81 }, (_, cell) => cell).filter(cell => !hiddenCells.has(cell))
      .map(cell => [Math.floor(cell / 9), cell % 9]),
    cages: cages.filter((_, cageIndex) => cageIndex !== index),
  }
}

function readColoredGroupCircles(overlays: unknown) {
  if (!Array.isArray(overlays) || !overlays.length || overlays.length > 128) {
    return reject('This SudokuPad Colored Groups puzzle is missing its circles.')
  }
  const cells = overlays.map(mark => {
    if (!record(mark) || Object.keys(mark).some(key =>
      !['center', 'width', 'height', 'thickness', 'rounded', 'backgroundColor', 'borderColor'].includes(key)) ||
      !Array.isArray(mark.center) || mark.center.length !== 2 ||
      !mark.center.every(coordinate => typeof coordinate === 'number' && Number.isFinite(coordinate)) ||
      !mark.center.every(coordinate => Number.isInteger(coordinate - .5)) ||
      mark.rounded !== true || typeof mark.width !== 'number' || mark.width !== mark.height ||
      mark.width <= 0 || mark.width > 1 || typeof mark.backgroundColor !== 'string' ||
      !/^#(?:fff|ffffff|ffffffff)$/i.test(mark.backgroundColor)) {
      return reject('This SudokuPad Colored Groups puzzle has an unsupported circle.')
    }
    return cellIndex([Number(mark.center[0]) - .5, Number(mark.center[1]) - .5])
  })
  if (new Set(cells).size !== cells.length) return reject('Two SudokuPad Colored Groups circles share a cell.')
  return cells
}

function coloredGroupsRuleClauses(clauses: readonly string[]) {
  const sameDigitColor = clauses.some(clause => /same digit/i.test(clause) && /same colou?r/i.test(clause))
  const connectedGroupSize = clauses.some(clause => /orthogonally connected|connected (?:same.colou?r|colou?red) group/i.test(clause) &&
    /circle|group size|size of (?:the )?group/i.test(clause))
  return sameDigitColor && connectedGroupSize
}

function isColoredGroupsRuleClause(clause: string) {
  return /same digit/i.test(clause) && /same colou?r/i.test(clause) ||
    /orthogonally connected|connected (?:same.colou?r|colou?red) group/i.test(clause) &&
      /circle|group size|size of (?:the )?group/i.test(clause)
}

export function readClassicSudokuPad(data: Record<string, unknown>) {
  if (Object.keys(data).some(key => !FIELDS.has(key)) || data.id !== undefined && typeof data.id !== 'string' || !record(data.metadata) ||
    Object.keys(data.metadata).some(key => !METADATA.has(key)) ||
    typeof data.metadata.rules !== 'string' && (!Array.isArray(data.metadata.rules) || data.metadata.rules.some(rule => typeof rule !== 'string')) ||
    ['title', 't', 'author', 'nextpuzzle', 'solution'].some(key => (data.metadata as Record<string, unknown>)[key] !== undefined && typeof (data.metadata as Record<string, unknown>)[key] !== 'string') ||
    data.metadata.antiking !== undefined && typeof data.metadata.antiking !== 'boolean' ||
    data.metadata.antiknight !== undefined && typeof data.metadata.antiknight !== 'boolean' ||
    ['windoku', 'diagonal+', 'diagonal-'].some(key => data[key] !== undefined && typeof data[key] !== 'boolean')) {
    return reject('This SudokuPad export contains unsupported puzzle fields.')
  }
  const givens = readGivens(data.cells)
  readRegions(data.regions)
  const rulesText = Array.isArray(data.metadata.rules) ? data.metadata.rules.join('\n') : data.metadata.rules as string
  const rawClauses = rulesText.trim().split(/\n+/).map(clause => clause.replace(/\s+/g, ' ').trim()).filter(Boolean)
  const clauses = normalizeClassicRuleHeadings(rawClauses)
  if (!clauses.length || !BASE_RULE.test(clauses[0])) return reject('This SudokuPad puzzle has authored rules this importer cannot verify.')
  const rules: VariantRule[] = []
  const hasColoredGroups = coloredGroupsRuleClauses(clauses.slice(1))
  let hasNonconsecutive = false
  let hasQuadruples = false
  let hasKillerCages = false
  let hasAntiKing = false
  let hasAntiKnight = false
  let hasDutchFlatmates = false
  let hasKropki = false
  let hasBlackKropki = false
  let hasThermometers = false
  let hasSlowThermometers = false
  let hasFastThermometers = false
  let hasBulblessThermometers = false
  let fastMinimumStep: 2 | 3 = 2
  let hasWindoku = false
  let hasXSudoku = false
  let hasSameParityLines = false
  let numberedRoomHeading = false
  let hasNumberedRoom = false
  let hasElevators = false
  let sharedCellsHeading = false
  let hasSharedCells = false
  let hasOtherQuartetCluesNote = false
  let alternatingParityHeading = false
  let hasAlternatingParityLines = false
  let inequalityHeading = false
  let hasInequality = false
  let hasDynamicFog = false
  let hasDynamicFogDescription = false
  let hasGermanWhispersHeading = false
  let germanWhispersMinDifference: number | undefined
  let hasGermanWhisperArrow = false
  let hasPillWhisperArrowNote = false
  let hasAverageArrow = false
  let hasProductArrow = false
  let hasPillArrows = false
  let hasPillWhisperArrow = false
  let hasMixedPillAndCircleArrows = false
  let hasOneArrowPerCircleNote = false
  for (const clause of clauses.slice(1)) {
    if (/^Dynamic fog:?$/i.test(clause) && !hasDynamicFog) {
      hasDynamicFog = true
    } else if (isDynamicFogDescription(clause) && !hasDynamicFogDescription) {
      hasDynamicFogDescription = true
    } else if (clause === 'SudokuPad mixed pill and circle arrows.' && !hasPillArrows) {
      hasPillArrows = true
      hasMixedPillAndCircleArrows = true
    } else if (/^⚠️ Note: There are only three red arrows and each circle has exactly one arrow leading out of it\.$/i.test(clause) &&
      !hasOneArrowPerCircleNote) {
      hasOneArrowPerCircleNote = true
    } else if (/^German Whispers:?$/i.test(clause) && !hasGermanWhispersHeading) {
      hasGermanWhispersHeading = true
      // The next clause contains the line rule and its minimum difference.
    } else if (GERMAN_WHISPER_ARROW_RULE.test(clause) && !hasGermanWhisperArrow) {
      hasGermanWhisperArrow = true
      germanWhispersMinDifference = 5
    } else if (PILL_WHISPER_ARROW_RULE.test(clause) && !hasPillArrows) {
      hasPillArrows = true
      hasPillWhisperArrow = true
    } else if (WHISPER_ARROW_OVAL_NOTE.test(clause) && hasGermanWhisperArrow && hasPillWhisperArrow && !hasPillWhisperArrowNote) {
      hasPillWhisperArrowNote = true
    } else if (germanWhispersDifference(clause) !== undefined && germanWhispersMinDifference === undefined) {
      germanWhispersMinDifference = germanWhispersDifference(clause)
    } else if (NONCONSECUTIVE_RULE.test(clause) && !hasNonconsecutive) {
      hasNonconsecutive = true
      rules.push({ type: 'non-consecutive' })
    } else if (/^Digits a knights move and kings move away from each other cannot be the same\.?$/i.test(clause)) {
      hasAntiKing = true
      hasAntiKnight = true
    } else if (ANTI_KNIGHT_RULE.test(clause)) {
      hasAntiKnight = true
    } else if (/^Anti[- ]King: Cells a chess king['’]s move apart may not have the same digit\.?$/i.test(clause)) {
      hasAntiKing = true
    } else if (DUTCH_FLATMATES_RULE.test(clause) && !hasDutchFlatmates) {
      hasDutchFlatmates = true
    } else if ((/^Digits separated by a white dot are consecutive\. All dots are given\.?$/i.test(clause) || KROPKI_RULE.test(clause)) && !hasKropki) {
      hasKropki = true
    } else if (KROPKI_BLACK_RULE.test(clause) && !hasBlackKropki) {
      hasBlackKropki = true
    } else if (BULBLESS_THERMOMETER_RULE.test(clause) && !hasBulblessThermometers) {
      hasBulblessThermometers = true
    } else if (THERMOMETER_RULES.some(pattern => pattern.test(clause)) && !hasThermometers) {
      hasThermometers = true
    } else if (!hasFastThermometers && FAST_THERMOMETER_RULE.test(clause)) {
      hasFastThermometers = true
      fastMinimumStep = Number(FAST_THERMOMETER_RULE.exec(clause)![1]) as 2 | 3
    } else if (SLOW_THERMOMETER_RULES.some(pattern => pattern.test(clause))) {
      hasSlowThermometers = true
    } else if (QUADRUPLE_RULE.test(clause) && !hasQuadruples) {
      hasQuadruples = true
    } else if (KILLER_RULES.some(pattern => pattern.test(clause)) && !hasKillerCages) {
      hasKillerCages = true
    } else if (WINDOKU_RULE.test(clause) && !hasWindoku) {
      hasWindoku = true
    } else if (X_SUDOKU_RULE.test(clause) && !hasXSudoku) {
      hasXSudoku = true
    } else if (clause === 'Numbered Room:' && !numberedRoomHeading) {
      numberedRoomHeading = true
    } else if (OUTSIDE_CLUE_RULE.test(clause) && numberedRoomHeading && !hasNumberedRoom) {
      hasNumberedRoom = true
    } else if (NUMBERED_ROOMS_RULE.test(clause) && !hasNumberedRoom) {
      numberedRoomHeading = true
      hasNumberedRoom = true
    } else if (ELEVATORS_RULE.test(clause) && !hasElevators) {
      hasElevators = true
    } else if (clause === 'Shared Cells:' && !sharedCellsHeading) {
      sharedCellsHeading = true
    } else if (SHARED_CELLS_RULE.test(clause) && sharedCellsHeading && !hasSharedCells) {
      hasSharedCells = true
    } else if (OTHER_QUARTET_CLUES_NOTE.test(clause) && hasSharedCells && !hasOtherQuartetCluesNote) {
      hasOtherQuartetCluesNote = true
    } else if (clause === 'Odd/Even lines:' && !alternatingParityHeading) {
      alternatingParityHeading = true
    } else if (ALTERNATING_PARITY_RULE.test(clause) && alternatingParityHeading && !hasAlternatingParityLines) {
      hasAlternatingParityLines = true
    } else if (clause === 'Inequality:' && !inequalityHeading) {
      inequalityHeading = true
    } else if (INEQUALITY_RULE.test(clause) && inequalityHeading && !hasInequality) {
      hasInequality = true
    } else if (SAME_PARITY_LINE_RULE.test(clause) && !hasSameParityLines) {
      hasSameParityLines = true
    } else if (AVERAGE_ARROW_RULES.some(pattern => pattern.test(clause)) && !hasAverageArrow) {
      hasAverageArrow = true
    } else if (PRODUCT_ARROW_RULES.some(pattern => pattern.test(clause)) && !hasProductArrow) {
      hasProductArrow = true
    } else if (PILL_ARROW_RULES.some(pattern => pattern.test(clause)) && !hasPillArrows) {
      hasPillArrows = true
    } else if (hasColoredGroups && isColoredGroupsRuleClause(clause)) {
      // The connected components use orthogonal adjacency. The two-color
      // assignments are player progress and are stored in the shade layer.
    } else return reject('This SudokuPad puzzle has authored rules this importer cannot verify.')
  }
  if (numberedRoomHeading !== hasNumberedRoom || sharedCellsHeading !== hasSharedCells ||
    alternatingParityHeading !== hasAlternatingParityLines || inequalityHeading !== hasInequality ||
    hasOtherQuartetCluesNote && !hasSharedCells) {
    return reject('This SudokuPad export has incomplete Numbered Room, shared-cell, parity-line, or inequality rules.')
  }
  if (hasAverageArrow && hasProductArrow || hasPillArrows && (hasAverageArrow || hasProductArrow)) {
    return reject('This SudokuPad export does not identify which arrows use each operation.')
  }
  if (hasGermanWhisperArrow !== hasPillWhisperArrow || hasGermanWhisperArrow !== hasPillWhisperArrowNote) {
    return reject('This SudokuPad export has incomplete German Whisper Arrow rules.')
  }
  if (hasMixedPillAndCircleArrows !== hasOneArrowPerCircleNote) {
    return reject('This SudokuPad export has inconsistent mixed arrow rules.')
  }
  const fogMask = readFogMaskCage(data.cages, hasDynamicFog)
  if (fogMask && data.foglight !== undefined) return reject('This SudokuPad export has conflicting dynamic fog data.')
  const foglight = fogMask?.initialCells ?? data.foglight
  const hasFogData = foglight !== undefined || data.triggereffect !== undefined
  if (hasDynamicFog !== hasDynamicFogDescription || hasDynamicFog !== hasFogData ||
    hasFogData && (foglight === undefined || data.triggereffect === undefined)) {
    return reject('This SudokuPad export has inconsistent dynamic fog rules and data.')
  }
  const fog = hasDynamicFog ? readSudokuPadFog(foglight, data.triggereffect) : undefined
  if (!hasPillWhisperArrow && hasGermanWhispersHeading !== (germanWhispersMinDifference !== undefined) ||
    hasPillWhisperArrow && hasGermanWhispersHeading) {
    return reject('This SudokuPad export has inconsistent German Whispers rules and paths.')
  }
  let remainingOverlays = data.overlays
  let remainingUnderlays = data.underlays
  let remainingLines = data.lines
  let authoredArtwork: AuthoredMark[] = []
  let whisperArrowLine: Record<string, unknown> | undefined
  if (hasElevators) {
    const parsed = readSudokuPadElevators(remainingUnderlays)
    rules.push(...parsed.rules)
    remainingUnderlays = parsed.remainingUnderlays
    authoredArtwork.push(...parsed.artwork)
  }
  if (hasNumberedRoom || hasSharedCells || hasAlternatingParityLines || hasInequality) {
    if ((hasAlternatingParityLines || hasInequality) &&
      (hasSameParityLines || hasXSudoku || hasThermometers || hasSlowThermometers || hasFastThermometers ||
        hasBulblessThermometers || germanWhispersMinDifference !== undefined)) {
      return reject('This SudokuPad export combines line rules this importer cannot separate.')
    }
    const parsed = readSudokuPadNumberedRoomMarkings(remainingOverlays, remainingLines, remainingUnderlays, {
      hasNumberedRoom, hasAlternatingParityLines, hasSharedCells, hasInequality,
    })
    rules.push(...parsed.rules)
    remainingOverlays = parsed.unusedOverlays
    remainingLines = parsed.remainingLines
    remainingUnderlays = parsed.remainingUnderlays
    authoredArtwork.push(...parsed.artwork)
  }
  if (hasColoredGroups) {
    rules.push({ type: 'colored-groups', clueCells: readColoredGroupCircles(remainingOverlays) })
    remainingOverlays = undefined
  }
  if (hasPillArrows) {
    if (hasPillWhisperArrow) {
      const parsed = readSudokuPadWhisperPillArrowGeometry(data.lines, data.arrows, data.underlays, 9)
      rules.push(parsed.rule)
      whisperArrowLine = parsed.line
      remainingUnderlays = undefined
    } else if (!Array.isArray(data.overlays) || data.overlays.length > 256) {
      return reject('This SudokuPad Pill Arrow is missing its capsule.')
    } else if (hasMixedPillAndCircleArrows) {
      if (!Array.isArray(data.arrows) || data.arrows.filter(arrow => record(arrow) && typeof arrow.color === 'string' &&
        arrow.color.toLowerCase() === '#f33d12ff').length !== 3) {
        return reject('This SudokuPad puzzle needs exactly three red arrows.')
      }
      const parsed = readSudokuPadMixedArrowGeometry(data.arrows, data.overlays, 9, hasOneArrowPerCircleNote)
      rules.push(...parsed.paths)
      remainingOverlays = parsed.unused
    } else {
      const parsed = readSudokuPadPillArrowGeometry(data.arrows, data.overlays, 9)
      rules.push(...parsed.paths)
      remainingOverlays = parsed.unused
    }
  } else if (hasAverageArrow || hasProductArrow) {
    if (!Array.isArray(data.overlays) || data.overlays.length > 256) {
      return reject(`This SudokuPad ${hasProductArrow ? 'Product Arrow' : 'Average Arrow'} is missing its circle.`)
    }
    const parsed = readSudokuPadArrowGeometry(data.arrows, data.overlays, 9)
    rules.push(...parsed.paths.map(({ circle, cells }) => ({ type: hasProductArrow ? 'product-arrow' as const : 'average-arrow' as const, circle, cells })))
    remainingOverlays = parsed.unused
  }
  if (hasWindoku !== (data.windoku === true) || hasXSudoku !== (data['diagonal+'] === true && data['diagonal-'] === true) ||
    (data['diagonal+'] === true) !== (data['diagonal-'] === true)) {
    return reject('This SudokuPad export has inconsistent Windoku or X-Sudoku rules.')
  }
  if (data.metadata.antiking === false && hasAntiKing || data.metadata.antiknight === false && hasAntiKnight) {
    return reject('This SudokuPad puzzle has inconsistent Anti-King or Anti-Knight rules.')
  }
  hasAntiKing ||= data.metadata.antiking === true
  hasAntiKnight ||= data.metadata.antiknight === true
  if (hasSameParityLines && (hasXSudoku || hasThermometers || hasSlowThermometers || hasFastThermometers || hasBulblessThermometers) ||
    hasAlternatingParityLines && hasSameParityLines ||
    germanWhispersMinDifference !== undefined && (hasSameParityLines || hasXSudoku || hasThermometers || hasSlowThermometers ||
      hasFastThermometers || hasBulblessThermometers)) {
    return reject('This SudokuPad export combines line rules this importer cannot separate.')
  }
  if (hasAntiKing) rules.push({ type: 'anti-king' })
  if (hasAntiKnight) rules.push({ type: 'anti-knight' })
  if (hasDutchFlatmates) rules.push({ type: 'conditional-neighbor', triggerDigit: 5, alternatives: [
    { rowOffset: -1, columnOffset: 0, digit: 1 }, { rowOffset: 1, columnOffset: 0, digit: 9 },
  ] })
  if (hasWindoku) rules.push(...WINDOKU_REGIONS.map(cells => ({ type: 'extra-house' as const, cells })))
  if (data['diagonal+'] === true) rules.push({ type: 'diagonal', diagonal: 'anti' }, { type: 'diagonal', diagonal: 'main' })
  if (hasKropki || hasBlackKropki) {
    const dots = readKropkiDots(remainingOverlays, 9, { white: hasKropki, black: hasBlackKropki })
    if (dots.type !== 'kropki' || !dots.consecutive?.pairs?.length && !dots.ratioTwo?.pairs?.length) {
      return reject('This SudokuPad puzzle has unsupported Kropki dots.')
    }
    rules.push(dots)
  }
  const thermometerLines = Array.isArray(remainingLines) ? remainingLines.filter(record) : []
  const hasTypedStandardThermometers = thermometerLines.some(line => line.type === 'thermometer' || line.slow === false)
  hasFastThermometers ||= thermometerLines.some(line => line.type === 'fast-thermometer' || line.minStep !== undefined)
  hasSlowThermometers ||= thermometerLines.some(line => line.type === 'slow-thermometer' || line.slow === true)
  hasBulblessThermometers ||= thermometerLines.some(line => line.type === 'bulbless-thermometer')
  const hasStandardThermometers = hasFastThermometers
    ? hasTypedStandardThermometers
    : hasThermometers || hasTypedStandardThermometers
  if (hasStandardThermometers || hasSlowThermometers || hasFastThermometers || hasBulblessThermometers) {
    const types = [
      hasStandardThermometers && 'thermometer',
      hasSlowThermometers && 'slow-thermometer',
      hasFastThermometers && 'fast-thermometer',
      hasBulblessThermometers && 'bulbless-thermometer',
    ].filter((type): type is 'thermometer' | 'slow-thermometer' | 'fast-thermometer' | 'bulbless-thermometer' => Boolean(type))
    const defaultType = types.length === 1 ? types[0] : 'thermometer'
    const requireExplicitTypes = types.length > 1
    rules.push(...readThermometers(
      remainingLines, remainingUnderlays, defaultType, requireExplicitTypes, hasStandardThermometers, hasSlowThermometers,
      hasFastThermometers, fastMinimumStep, hasBulblessThermometers,
    ))
  }
  else {
    if (hasWindoku && Array.isArray(remainingUnderlays) && remainingUnderlays.length) readWindokuUnderlays(remainingUnderlays)
    else if (remainingUnderlays !== undefined && (!Array.isArray(remainingUnderlays) || remainingUnderlays.length)) {
      return reject('This SudokuPad puzzle contains unsupported rules or markings.')
    }
    if (germanWhispersMinDifference !== undefined) rules.push(...readGermanWhispers(
      whisperArrowLine ? [whisperArrowLine] : data.lines, germanWhispersMinDifference))
    else if (hasXSudoku && Array.isArray(remainingLines) && remainingLines.length) readDiagonalLines(remainingLines)
    else if (hasSameParityLines) rules.push(...readSameParityLines(remainingLines))
    else if (remainingLines !== undefined && (!Array.isArray(remainingLines) || remainingLines.length)) {
      return reject('This SudokuPad puzzle contains unsupported rules or markings.')
    }
  }
  if (hasQuadruples) rules.push(...readQuadruples(remainingOverlays))
  else if (!hasKropki && !hasBlackKropki && remainingOverlays !== undefined && (!Array.isArray(remainingOverlays) || remainingOverlays.length)) {
    return reject('This SudokuPad puzzle contains unsupported rules or markings.')
  }
  if (!hasAverageArrow && !hasProductArrow && !hasPillArrows && data.arrows !== undefined && (!Array.isArray(data.arrows) || data.arrows.length)) {
    return reject('This SudokuPad puzzle contains unsupported rules or markings.')
  }
  const sourceCages = fogMask?.cages ?? data.cages
  if (hasKillerCages) rules.push(readCages(sourceCages))
  else if (sourceCages !== undefined && (!Array.isArray(sourceCages) || sourceCages.length)) {
    return reject('This SudokuPad puzzle contains unsupported rules or markings.')
  }
  const imported = makeImportedPuzzle(givens, rules, undefined, fog)
  const rawSolution = data.metadata.solution
  if (rawSolution !== undefined && (typeof rawSolution !== 'string' || !/^[0-9]{81}$/.test(rawSolution) || rawSolution.includes('0'))) {
    return reject('This SudokuPad puzzle has an invalid solution.')
  }
  const title = typeof data.metadata.title === 'string' ? data.metadata.title
    : typeof data.metadata.t === 'string' ? data.metadata.t : undefined
  const author = typeof data.metadata.author === 'string' ? data.metadata.author : undefined
  const solution = rawSolution
  if (solution) for (const rule of rules) {
    if (rule.type === 'numbered-room') {
      const first = Number(solution[rule.cells[0]])
      if (Number(solution[rule.cells[first - 1]]) !== rule.digit) {
        return reject('This SudokuPad authored solution does not satisfy its Numbered Room clue.')
      }
    } else if (rule.type === 'parity-line') {
      if (rule.cells.some((cell, index) => index > 0 &&
        Number(solution[rule.cells[index - 1]]) % 2 === Number(solution[cell]) % 2)) {
        return reject('This SudokuPad authored solution does not alternate parity along a red line.')
      }
    } else if (rule.type === 'inequality' && Number(solution[rule.less]) >= Number(solution[rule.greater])) {
      return reject('This SudokuPad authored solution does not satisfy an inequality sign.')
    } else if (rule.type === 'elevator') {
      const elevatorDigits = rule.cells.map(cell => Number(solution[cell]))
      if (new Set(elevatorDigits).size !== elevatorDigits.length) {
        return reject('This SudokuPad authored solution repeats a digit in its Elevators.')
      }
      for (const cell of rule.cells) {
        const row = Math.floor(cell / 9)
        const column = cell % 9
        const cells = rule.direction === 'south' ? Array.from({ length: 9 }, (_, index) => (8 - index) * 9 + column)
          : rule.direction === 'north' ? Array.from({ length: 9 }, (_, index) => index * 9 + column)
          : rule.direction === 'east' ? Array.from({ length: 9 }, (_, index) => row * 9 + 8 - index)
          : Array.from({ length: 9 }, (_, index) => row * 9 + index)
        let tallest = 0
        let visible = 0
        for (const visibleCell of cells) {
          const digit = Number(solution[visibleCell])
          if (digit > tallest) {
            tallest = digit
            visible++
          }
        }
        if (Number(solution[cell]) !== visible) return reject('This SudokuPad authored solution does not satisfy an Elevator clue.')
      }
    }
  }
  return {
    ...imported,
    ...(typeof title === 'string' && title && { title }),
    ...(typeof author === 'string' && author && { sizedAuthor: author }),
    ...(solution && { authoredSolution: solution }),
    ...(authoredArtwork.length && { authoredArtwork }),
  }
}
