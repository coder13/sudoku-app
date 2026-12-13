import { closedRegionSumCells } from './region-sum.ts'
import { positionSymbol } from './digit-symbols.ts'
import { readCornerKropki } from './corner-kropki.ts'
import { algebraicLabel, parseAlgebraicTotal } from './algebraic-cages.ts'
import { countingCirclesRule } from './counting-circles.ts'
import type { AmbiguousLineInterpretation, SizedConstraintAlternativesRule, SizedConstraintRule, SizedDigitCountRule, SizedLinkedDoubleArrow, SizedLineType, SizedProductCageRule, SizedSumEnd, VariantPuzzle, VariantRule } from './engine.ts'
import { CLASSIC_GRID, FIVE_BOXLESS_GRID, gridCellsShareEdge, gridRegionIndex, isGridText, isJigsawGrid, isJigsawSize, isMiniGrid, isRectangularSize, matchesRectangularRegions, MINI_GRID, rectangularGridFromRegions, regionsFromMembership, SIX_BOXLESS_GRID, type SizedGrid } from './grid.ts'
import { isSizedRuleList } from './sized-rule-game.ts'
import { readDoubleTheCluesSudokuPad } from './sized-doubled-clues.ts'
import { readSharedLittleKillerSudokuPad } from './sized-shared-little-killer.ts'
import type { FogDefinition } from './fog.ts'
import { isPlayablePuzzle } from './variants.ts'
import type { ImportResult } from './puzzle-import/types.ts'

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/** SudokuPad stores authored solutions in a pseudo-cage on some puzzles. */
function isSudokuPadSolutionAnnotation(cage: unknown, solution: unknown) {
  return record(cage) && Object.keys(cage).length === 1 && Object.hasOwn(cage, 'value') &&
    typeof solution === 'string' && cage.value === `solution: ${solution}`
}

export function withoutSudokuPadSolutionAnnotation(cages: unknown, solution: unknown) {
  if (!Array.isArray(cages)) return cages
  const annotations = cages.flatMap((cage, index) => isSudokuPadSolutionAnnotation(cage, solution) ? [index] : [])
  if (!annotations.length) return cages
  if (annotations.length !== 1 || annotations[0] !== cages.length - 1) {
    throw new Error('This SudokuPad export has an invalid solution annotation.')
  }
  return cages.slice(0, -1)
}

export function hasSudokuPadSolutionAnnotation(cages: unknown, solution: unknown): boolean {
  return Array.isArray(cages) && cages.length === 1 && isSudokuPadSolutionAnnotation(cages[0], solution)
}

const JIGSAW_BASE = /^Place the digits (1)[-–](\d+) once each into every row, column,? and region\.$/i
const countingCircleText = String.raw`(?:(?:COUNTING CIRCLES\s+)?(?:A|Any) digit in a circle indicates (?:exactly how many circles contain that digit|how many times that digit appears in circles)\.|Each digit in a circle indicates how many times that digit appears in a circle in the puzzle\.)`
const countingCircleStatement = new RegExp(`^${countingCircleText}$`, 'i')
const countingCircleDeclaration = new RegExp(countingCircleText, 'i')

export function hasSudokuPadCountingCirclesRule(rules: unknown) {
  return typeof rules === 'string' && countingCircleDeclaration.test(rules)
}

export function hasDeclaredSudokuPadJigsaw(rules: unknown) {
  return typeof rules === 'string' && JIGSAW_BASE.test(rules.trim().split(/\r?\n/)[0])
}

function boardCell(value: unknown, size: number, offset = 0) {
  if (!Array.isArray(value) || value.length !== 2 || value.some(coord =>
    typeof coord !== 'number' || !Number.isInteger(coord - offset) || coord < offset || coord >= size + offset)) {
    throw new Error('This SudokuPad puzzle has a clue outside its grid.')
  }
  return (value[0] - offset) * size + value[1] - offset
}

function readFogCellReferences(value: unknown, size: number) {
  if (typeof value !== 'string' || !value.length) throw new Error('This SudokuPad dynamic fog has an invalid cell reference.')
  const references = value.match(/r\d+c\d+/gi)
  if (!references || references.join('') !== value) throw new Error('This SudokuPad dynamic fog has an invalid cell reference.')
  const cells = references.map(reference => boardCell([Number(reference.slice(1, reference.indexOf('c'))) - 1,
    Number(reference.slice(reference.indexOf('c') + 1)) - 1], size))
  if (new Set(cells).size !== cells.length) throw new Error('This SudokuPad dynamic fog repeats a cell reference.')
  return cells
}

function readSudokuPadFog(foglight: unknown, triggereffect: unknown, size: number): FogDefinition {
  if (!Array.isArray(foglight) || !foglight.length || foglight.length > size ** 2 ||
    !Array.isArray(triggereffect) || !triggereffect.length || triggereffect.length > 256) {
    throw new Error('This SudokuPad dynamic fog is missing its starting cells or reveal triggers.')
  }
  const initialCells = foglight.map(cell => boardCell(cell, size))
  if (new Set(initialCells).size !== initialCells.length) throw new Error('This SudokuPad dynamic fog repeats a starting cell.')
  const revealTriggers = triggereffect.map(item => {
    if (!record(item) || Object.keys(item).some(key => key !== 'trigger' && key !== 'effect') ||
      !record(item.trigger) || Object.keys(item.trigger).some(key => key !== 'type' && key !== 'cell') ||
      item.trigger.type !== 'cellvalue' || !record(item.effect) ||
      Object.keys(item.effect).some(key => key !== 'type' && key !== 'cells' && key !== 'ce') ||
      item.effect.type !== 'foglight' || item.effect.cells !== undefined && item.effect.ce !== undefined) {
      throw new Error('This SudokuPad export has an unsupported fog trigger or effect.')
    }
    return {
      triggerCells: readFogCellReferences(item.trigger.cell, size),
      revealCells: readFogCellReferences(item.effect.cells ?? item.effect.ce, size),
    }
  })
  return { initialCells, revealTriggers }
}

function readProductCage(cages: unknown, size: number, expectedProduct: number): SizedProductCageRule {
  if (!Array.isArray(cages) || cages.length !== 1 || !record(cages[0]) ||
    Object.keys(cages[0]).some(key => key !== 'cells' && key !== 'value') || !Array.isArray(cages[0].cells) ||
    cages[0].cells.length < 1 || cages[0].cells.length > size ** 2 ||
    typeof cages[0].value !== 'string' && typeof cages[0].value !== 'number' ||
    !/^\d+$/.test(String(cages[0].value)) || Number(cages[0].value) !== expectedProduct) {
    throw new Error('This SudokuPad product cage does not match its rule text.')
  }
  const cells = cages[0].cells.map(cell => boardCell(cell, size))
  if (new Set(cells).size !== cells.length) throw new Error('This SudokuPad product cage repeats a cell.')
  return { type: 'product-cage', cells, product: expectedProduct }
}

function readAlgebraicKillerCages(cages: unknown, size: number, variableName: string) {
  if (!Array.isArray(cages) || !cages.length || cages.length > size ** 2) {
    throw new Error('The SudokuPad algebraic Killer cages are missing.')
  }
  const occupied = new Set<number>()
  const parsed = cages.map(cage => {
    if (!record(cage) || Object.keys(cage).some(key => !['cells', 'value', 'unique', 'outlineC', 'fontC'].includes(key)) ||
      !Array.isArray(cage.cells) || cage.cells.length < 1 || cage.cells.length > size || typeof cage.value !== 'string' ||
      cage.unique !== undefined && cage.unique !== true ||
      cage.outlineC !== undefined && (typeof cage.outlineC !== 'string' || !/^#(?:[\da-f]{3,4}|[\da-f]{6}(?:[\da-f]{2})?)$/i.test(cage.outlineC)) ||
      cage.fontC !== undefined && (typeof cage.fontC !== 'string' || !/^#(?:[\da-f]{3,4}|[\da-f]{6}(?:[\da-f]{2})?)$/i.test(cage.fontC))) {
      throw new Error('This SudokuPad export has an unsupported algebraic Killer cage.')
    }
    const cells = cage.cells.map(cell => boardCell(cell, size))
    if (new Set(cells).size !== cells.length || cells.some(cell => occupied.has(cell))) {
      throw new Error('The SudokuPad algebraic Killer cages overlap or repeat a cell.')
    }
    cells.forEach(cell => occupied.add(cell))
    const total = parseAlgebraicTotal(cage.value)
    if (!total || total.type !== 'variable' || total.name !== variableName) {
      throw new Error('The SudokuPad algebraic Killer cages do not use one shared variable.')
    }
    return { type: 'algebraic-cage' as const, cells, total, label: algebraicLabel(total) }
  })
  const minimumVariable = Math.max(1, ...parsed.map(({ cells, total }) =>
    cells.length * (cells.length + 1) / 2 - total.offset))
  const maximumVariable = Math.min(...parsed.map(({ cells, total }) =>
    cells.length * (2 * size - cells.length + 1) / 2 - total.offset))
  if (maximumVariable < minimumVariable || maximumVariable - minimumVariable + 1 > 64) {
    throw new Error('The SudokuPad algebraic Killer cages have no supported shared total.')
  }
  const values = Array.from({ length: maximumVariable - minimumVariable + 1 }, (_, index) => minimumVariable + index)
  return {
    type: 'constraint-alternatives' as const,
    family: 'shared-algebraic-killer-total',
    choices: values.map(value => [{ type: 'killer-cages' as const, cages: parsed.map(({ cells, total }) => ({
      cells, sum: value + total.offset,
    })) }]),
    choiceLabels: values.map(value => `${variableName} = ${value}`),
    displayRules: parsed,
  }
}


function fullCellUnderlay(value: unknown, size: number): value is Record<string, unknown> {
  if (!record(value) || Object.keys(value).some(key =>
    !['center', 'width', 'height', 'backgroundColor', 'stroke'].includes(key)) ||
    value.width !== 1 || value.height !== 1 || typeof value.backgroundColor !== 'string' ||
    value.stroke !== undefined && typeof value.stroke !== 'string') return false
  try {
    boardCell(value.center, size, .5)
    return true
  } catch { return false }
}

function readOddCellUnderlay(underlays: unknown, size: number) {
  if (!Array.isArray(underlays) || underlays.length !== 1 || !record(underlays[0]) ||
    Object.keys(underlays[0]).some(key => !['center', 'width', 'height', 'rounded', 'backgroundColor', 'stroke'].includes(key)) ||
    !Array.isArray(underlays[0].center) || underlays[0].center.length !== 2 ||
    underlays[0].center.some(coordinate => typeof coordinate !== 'number' || !Number.isFinite(coordinate)) ||
    underlays[0].rounded !== true || typeof underlays[0].width !== 'number' ||
    underlays[0].width <= 0 || underlays[0].width > 1 || underlays[0].width !== underlays[0].height ||
    typeof underlays[0].backgroundColor !== 'string' ||
    underlays[0].stroke !== undefined && typeof underlays[0].stroke !== 'string') {
    throw new Error('The SudokuPad odd-cell marker is missing or unsupported.')
  }
  return boardCell(underlays[0].center, size, .5)
}

type GrayOddEvenMarker = { cell: number; parity: 'odd' | 'even'; color: string; underlay: Record<string, unknown> }

function isGrayUnderlayColor(color: string) {
  const match = /^#([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.exec(color)
  if (!match) return false
  const hex = match[1]
  const short = hex.length <= 4
  const channels = short
    ? [hex[0] + hex[0], hex[1] + hex[1], hex[2] + hex[2]].map(value => Number.parseInt(value, 16))
    : [hex.slice(0, 2), hex.slice(2, 4), hex.slice(4, 6)].map(value => Number.parseInt(value, 16))
  const alpha = hex.length === 4 ? Number.parseInt(hex[3] + hex[3], 16)
    : hex.length === 8 ? Number.parseInt(hex.slice(6, 8), 16) : 255
  const visible = channels.map(channel => Math.round((channel * alpha + 255 * (255 - alpha)) / 255))
  return alpha > 0 && visible[0] === visible[1] && visible[1] === visible[2] && visible[0] > 0 && visible[0] < 255
}

export function readGrayOddEvenMarkers(underlays: unknown, size: number): GrayOddEvenMarker[] {
  const fail = (): never => { throw new Error('The SudokuPad gray odd/even markers are missing or unsupported.') }
  if (!Array.isArray(underlays) || !underlays.length || underlays.length > size ** 2) return fail()
  const markers = underlays.map((underlay): GrayOddEvenMarker => {
    if (!record(underlay) || Object.keys(underlay).some(key =>
      !['center', 'width', 'height', 'rounded', 'backgroundColor', 'borderColor', 'stroke'].includes(key)) ||
      !Array.isArray(underlay.center) || underlay.center.length !== 2 ||
      underlay.center.some(value => typeof value !== 'number' || !Number.isFinite(value)) ||
      typeof underlay.width !== 'number' || underlay.width <= 0 || underlay.width > 1 || underlay.width !== underlay.height ||
      underlay.rounded !== undefined && typeof underlay.rounded !== 'boolean' ||
      typeof underlay.backgroundColor !== 'string' || !isGrayUnderlayColor(underlay.backgroundColor) ||
      underlay.borderColor !== undefined && (typeof underlay.borderColor !== 'string' || !/^#[\da-f]{3,8}$/i.test(underlay.borderColor)) ||
      underlay.borderColor !== undefined && underlay.borderColor !== underlay.backgroundColor ||
      underlay.stroke !== undefined && typeof underlay.stroke !== 'string') return fail()
    let cell: number
    try { cell = boardCell(underlay.center, size, .5) } catch { return fail() }
    return {
      cell,
      parity: underlay.rounded === true ? 'odd' : 'even',
      color: underlay.backgroundColor,
      underlay,
    }
  })
  if (new Set(markers.map(marker => marker.cell)).size !== markers.length) return fail()
  return markers
}

function readCountingCircleMarks(overlays: unknown, underlays: unknown, size: number) {
  const fail = (): never => { throw new Error('The SudokuPad Counting Circles are missing or unsupported.') }
  const overlayMarks = overlays === undefined ? [] : overlays
  const underlayMarks = underlays === undefined ? [] : underlays
  if (!Array.isArray(overlayMarks) || !Array.isArray(underlayMarks) ||
    overlayMarks.length + underlayMarks.length > 256) return fail()
  const cells: number[] = []
  const unusedOverlays: unknown[] = []
  const unusedUnderlays: unknown[] = []
  for (const overlay of overlayMarks) {
    if (!record(overlay) || overlay.width !== .85 && overlay.height !== .85) {
      unusedOverlays.push(overlay)
      continue
    }
    if (Object.keys(overlay).some(key => !['center', 'width', 'height', 'borderColor', 'rounded', 'fs', 'text'].includes(key)) ||
      overlay.width !== .85 || overlay.height !== .85 || overlay.rounded !== true ||
      typeof overlay.borderColor !== 'string' || !/^#[\da-f]{3,8}$/i.test(overlay.borderColor) ||
      overlay.fs !== 12 || overlay.text !== '' || !Array.isArray(overlay.center) || overlay.center.length !== 2 ||
      overlay.center.some(value => typeof value !== 'number' || !Number.isFinite(value))) return fail()
    cells.push(boardCell(overlay.center, size, .5))
  }
  for (const underlay of underlayMarks) {
    if (!record(underlay) || underlay.width !== .82 && underlay.height !== .82) {
      unusedUnderlays.push(underlay)
      continue
    }
    if (Object.keys(underlay).some(key => ![
      'center', 'width', 'height', 'thickness', 'stroke', 'angle', 'rounded', 'backgroundColor', 'borderColor',
    ].includes(key)) || Object.keys(underlay).length !== 9 ||
      underlay.width !== .82 || underlay.height !== .82 || underlay.thickness !== 1 || underlay.stroke !== 'none' ||
      underlay.angle !== 0 || underlay.rounded !== true || underlay.backgroundColor !== '#ffffff' ||
      underlay.borderColor !== '#000000' || !Array.isArray(underlay.center) || underlay.center.length !== 2 ||
      underlay.center.some(value => typeof value !== 'number' || !Number.isFinite(value))) return fail()
    cells.push(boardCell(underlay.center, size, .5))
  }
  if (!cells.length || new Set(cells).size !== cells.length) return fail()
  return { cells, unusedOverlays, unusedUnderlays }
}
export function readCountingCircleOverlays(overlays: unknown, size: number) {
  const parsed = readCountingCircleMarks(overlays, undefined, size)
  return { cells: parsed.cells, unused: parsed.unusedOverlays }
}

type FixedCountingCircleArtwork = {
  cells: number[]
  circleDigits: number[]
  tenPairs: [number, number][]
}

function readFixedCountingCircleArtwork(overlays: unknown, underlays: unknown, size: number): FixedCountingCircleArtwork {
  const fail = (): never => { throw new Error('The SudokuPad fixed Counting Circles are missing or unsupported.') }
  if (size !== 6 || !Array.isArray(overlays) || overlays.length !== 10 || !Array.isArray(underlays) || underlays.length !== 4) return fail()

  const cells: number[] = []
  const circleDigits: number[] = []
  const smallCircles: Record<string, unknown>[] = []
  const largeCircles: Record<string, unknown>[] = []
  const printedDigits: { center: number[]; digit: number }[] = []
  for (const overlay of overlays) {
    if (!record(overlay) || !Array.isArray(overlay.center) || overlay.center.length !== 2 ||
      overlay.center.some(value => typeof value !== 'number' || !Number.isFinite(value))) return fail()
    if (overlay.width === .82 && overlay.height === .82) {
      if (Object.keys(overlay).some(key => !['center', 'width', 'height', 'backgroundColor', 'borderColor', 'rounded', 'stroke', 'thickness', 'angle'].includes(key)) ||
        overlay.backgroundColor !== '#FFFFFF' || !['#aaaf', '#000000'].includes(String(overlay.borderColor)) ||
        overlay.rounded !== true || overlay.stroke !== 'none' || overlay.thickness !== 1 || overlay.angle !== 0) return fail()
      cells.push(boardCell(overlay.center, size, .5))
      continue
    }
    if (overlay.width === .34 && overlay.height === .34) {
      if (Object.keys(overlay).some(key => !['center', 'width', 'height', 'stroke', 'text', 'color', 'rounded', 'backgroundColor'].includes(key)) ||
        overlay.stroke !== 'none' || !Number.isInteger(overlay.text) || Number(overlay.text) < 1 || Number(overlay.text) > size ||
        overlay.color !== '#FFFFFF' || overlay.rounded !== true || overlay.backgroundColor !== '#000000') return fail()
      smallCircles.push(overlay)
      circleDigits.push(Number(overlay.text))
      continue
    }
    if (overlay.width === .62 && overlay.height === .62) {
      if (Object.keys(overlay).some(key => !['center', 'width', 'height', 'stroke', 'thickness', 'text', 'rounded', 'backgroundColor', 'borderColor'].includes(key)) ||
        overlay.stroke !== 'none' || overlay.thickness !== 1 || overlay.text !== '' || overlay.rounded !== true ||
        overlay.backgroundColor !== '#FFFFFF' || overlay.borderColor !== '#000000') return fail()
      largeCircles.push(overlay)
      continue
    }
    if (overlay.width === .1 && overlay.height === .1) {
      if (Object.keys(overlay).some(key => !['center', 'width', 'height', 'stroke', 'text'].includes(key)) ||
        overlay.stroke !== 'none' || !Number.isInteger(overlay.text) || Number(overlay.text) < 1 || Number(overlay.text) > size) return fail()
      printedDigits.push({ center: overlay.center, digit: Number(overlay.text) })
      continue
    }
    return fail()
  }
  if (cells.length !== 4 || new Set(cells).size !== cells.length || smallCircles.length !== 1 || largeCircles.length !== 1 || printedDigits.length !== 4) return fail()
  const [largeCircle] = largeCircles
  const largeCenter = largeCircle!.center as number[]
  if (printedDigits.some(({ center }) => Math.abs(center[0]! - largeCenter[0]!) > .12001 || Math.abs(center[1]! - largeCenter[1]!) > .08501) ||
    new Set(printedDigits.map(({ center }) => center.join(','))).size !== printedDigits.length) return fail()
  circleDigits.push(...printedDigits.map(({ digit }) => digit))

  const underlayCircles: number[] = []
  const xBars = new Map<string, { center: number[]; angles: number[] }>()
  let uninterpretedTextCount = 0
  for (const underlay of underlays) {
    if (!record(underlay)) return fail()
    if (underlay.width === .8 && underlay.height === .8) {
      if (Object.keys(underlay).some(key => !['center', 'width', 'height', 'stroke', 'rounded', 'backgroundColor'].includes(key)) ||
        !Array.isArray(underlay.center) || underlay.center.length !== 2 || underlay.stroke !== 'none' ||
        underlay.rounded !== true || underlay.backgroundColor !== '#cccf') return fail()
      underlayCircles.push(boardCell(underlay.center, size, .5))
      continue
    }
    if (underlay.width === .8 && underlay.height === .05) {
      if (Object.keys(underlay).some(key => !['center', 'width', 'height', 'stroke', 'angle', 'backgroundColor'].includes(key)) ||
        !Array.isArray(underlay.center) || underlay.center.length !== 2 || underlay.stroke !== 'none' ||
        ![45, 315].includes(Number(underlay.angle)) || underlay.backgroundColor !== '#aaaf') return fail()
      const key = underlay.center.join(',')
      const bars = xBars.get(key) ?? { center: underlay.center as number[], angles: [] }
      bars.angles.push(Number(underlay.angle))
      xBars.set(key, bars)
      continue
    }
    if (underlay.text === '16') {
      if (Object.keys(underlay).some(key => !['center', 'width', 'height', 'stroke', 'text', 'fontSize', 'color', 'angle', 'rounded'].includes(key)) ||
        JSON.stringify(underlay.center) !== JSON.stringify([4.25, .25]) || underlay.width !== 0 || underlay.height !== .504 ||
        underlay.stroke !== 'none' || underlay.fontSize !== 15 || underlay.color !== '#000000' || underlay.angle !== 0 ||
        underlay.rounded !== true) return fail()
      uninterpretedTextCount++
      continue
    }
    return fail()
  }
  if (underlayCircles.length !== 1 || xBars.size !== 1 || uninterpretedTextCount !== 1 ||
    [...xBars.values()].some(({ angles }) => angles.length !== 2 || new Set(angles).size !== 2)) return fail()
  cells.push(...underlayCircles)
  if (new Set(cells).size !== cells.length) return fail()

  const [{ center }] = [...xBars.values()]
  const [row, column] = center!
  let tenPairs: [number, number][]
  try {
    tenPairs = Number.isInteger(row - .5) && Number.isInteger(column)
      ? [[boardCell([row, column - .5], size, .5), boardCell([row, column + .5], size, .5)]]
      : Number.isInteger(row) && Number.isInteger(column - .5)
        ? [[boardCell([row - .5, column], size, .5), boardCell([row + .5, column], size, .5)]]
        : fail()
  } catch { return fail() }
  return { cells, circleDigits, tenPairs }
}

function readNoRepeatCages(cages: unknown, grid: SizedGrid): SizedConstraintAlternativesRule[] {
  const { size } = grid
  if (!Array.isArray(cages) || !cages.length || cages.length > size ** 2) {
    throw new Error('The SudokuPad no-repeat cages are missing or unsupported.')
  }
  return cages.map(cage => {
    if (!record(cage) || Object.keys(cage).length !== 1 || !Object.hasOwn(cage, 'cells') ||
      !Array.isArray(cage.cells) || cage.cells.length < 2 || cage.cells.length > size) {
      throw new Error('The SudokuPad no-repeat cage is missing or unsupported.')
    }
    const cells = cage.cells.map(cell => boardCell(cell, size))
    if (new Set(cells).size !== cells.length) throw new Error('The SudokuPad no-repeat cage repeats a cell.')
    const connected = new Set([cells[0]!])
    for (let changed = true; changed;) {
      changed = false
      for (const cell of cells) if (!connected.has(cell) && [...connected].some(other => gridCellsShareEdge(cell, other, size))) {
        connected.add(cell)
        changed = true
      }
    }
    if (connected.size !== cells.length) throw new Error('The SudokuPad no-repeat cage is disconnected.')
    const first = cells[0]!
    const sameRow = cells.every(cell => Math.floor(cell / size) === Math.floor(first / size))
    const sameColumn = cells.every(cell => cell % size === first % size)
    const sameRegion = !('noRegions' in grid) && cells.every(cell => gridRegionIndex(grid, cell) === gridRegionIndex(grid, first))
    if (!sameRow && !sameColumn && !sameRegion) {
      throw new Error('The SudokuPad no-repeat cage needs a rule beyond row, column, and region uniqueness.')
    }
    return {
      type: 'constraint-alternatives',
      family: 'no-repeat-cages',
      choices: [[{ type: 'digit-restriction', cells, digits: Array.from({ length: size }, (_, index) => index + 1), shape: 'square' }]],
      displayRules: [{ type: 'distinct-cells', cells }],
    }
  })
}

function readShadedNoRepeatRegions(cages: unknown, underlays: unknown, size: number): SizedConstraintRule[] {
  const fail = (): never => { throw new Error('The SudokuPad shaded no-repeat regions do not match their shading.') }
  if (size !== 6 || !Array.isArray(cages) || cages.length !== 4 || !Array.isArray(underlays)) return fail()
  const regions = cages.map(cage => {
    if (!record(cage) || Object.keys(cage).length !== 3 ||
      Object.keys(cage).some(key => !['cells', 'unique', 'hidden'].includes(key)) ||
      cage.unique !== true || cage.hidden !== true || !Array.isArray(cage.cells) || cage.cells.length !== size) return fail()
    const cells = cage.cells.map(cell => boardCell(cell, size))
    if (new Set(cells).size !== cells.length) return fail()
    return cells
  })
  const owner = new Map<number, number>()
  regions.forEach((cells, region) => cells.forEach(cell => {
    if (owner.has(cell)) fail()
    owner.set(cell, region)
  }))

  const shadedCells = new Set<number>()
  const stripSides = new Map<string, Set<number>>()
  const cornerPatches = new Set<string>()
  let fillColor: string | undefined
  const near = (value: number, expected: number) => Math.abs(value - expected) <= .002
  for (const mark of underlays) {
    if (!record(mark) || Object.keys(mark).some(key => !['center', 'width', 'height', 'backgroundColor'].includes(key)) ||
      !Array.isArray(mark.center) || mark.center.length !== 2 ||
      mark.center.some(value => typeof value !== 'number' || !Number.isFinite(value)) ||
      typeof mark.backgroundColor !== 'string' || !/^#(?:[a-f\d]{3}|[a-f\d]{4}|[a-f\d]{6}|[a-f\d]{8})$/i.test(mark.backgroundColor)) return fail()
    const color = mark.backgroundColor.toLowerCase()
    const alpha = color.length === 5 ? color.slice(4).repeat(2) : color.length === 9 ? color.slice(7) : undefined
    if (alpha === '00' || fillColor !== undefined && fillColor !== color) return fail()
    fillColor = color
    const [row, column] = mark.center as number[]
    if (mark.width === .8 && mark.height === .8) {
      const cell = boardCell(mark.center, size, .5)
      if (shadedCells.has(cell)) return fail()
      shadedCells.add(cell)
      continue
    }
    if (mark.width === .1 && mark.height === .1) {
      const vertexRow = Math.round(row), vertexColumn = Math.round(column)
      if (!near(Math.abs(row - vertexRow), .05) || !near(Math.abs(column - vertexColumn), .05) ||
        vertexRow < 1 || vertexRow >= size || vertexColumn < 1 || vertexColumn >= size) return fail()
      const cellRow = row < vertexRow ? vertexRow - 1 : vertexRow
      const cellColumn = column < vertexColumn ? vertexColumn - 1 : vertexColumn
      const cell = cellRow * size + cellColumn
      const region = owner.get(cell)
      const adjacentCells = [
        (vertexRow - 1) * size + vertexColumn - 1,
        (vertexRow - 1) * size + vertexColumn,
        vertexRow * size + vertexColumn - 1,
        vertexRow * size + vertexColumn,
      ]
      if (region === undefined || adjacentCells.some(adjacent => owner.get(adjacent) !== region)) return fail()
      const key = `${vertexRow}:${vertexColumn}:${cell}`
      if (cornerPatches.has(key)) return fail()
      cornerPatches.add(key)
      continue
    }
    let edge: string, side: number
    if (mark.width === .1 && mark.height === .8 && Number.isInteger(row - .5)) {
      const rowIndex = row - .5
      const boundary = Math.round(column)
      if (rowIndex < 0 || rowIndex >= size || boundary < 1 || boundary >= size || !near(Math.abs(column - boundary), .05)) return fail()
      edge = 'h:' + rowIndex + ':' + boundary
      side = column < boundary ? -1 : 1
    } else if (mark.width === .8 && mark.height === .1 && Number.isInteger(column - .5)) {
      const columnIndex = column - .5
      const boundary = Math.round(row)
      if (columnIndex < 0 || columnIndex >= size || boundary < 1 || boundary >= size || !near(Math.abs(row - boundary), .05)) return fail()
      edge = 'v:' + boundary + ':' + columnIndex
      side = row < boundary ? -1 : 1
    } else return fail()
    const sides = stripSides.get(edge) ?? new Set<number>()
    if (sides.has(side)) return fail()
    sides.add(side)
    stripSides.set(edge, sides)
  }

  if (shadedCells.size !== owner.size || [...owner.keys()].some(cell => !shadedCells.has(cell))) return fail()
  const expectedEdges = new Set<string>()
  regions.forEach(cells => {
    const group = new Set(cells)
    for (const cell of cells) {
      const row = Math.floor(cell / size), column = cell % size
      if (column + 1 < size && group.has(cell + 1)) expectedEdges.add('h:' + row + ':' + (column + 1))
      if (row + 1 < size && group.has(cell + size)) expectedEdges.add('v:' + (row + 1) + ':' + column)
    }
  })
  if (stripSides.size !== expectedEdges.size ||
    [...expectedEdges].some(edge => {
      const sides = stripSides.get(edge)
      return !sides || sides.size !== 2 || !sides.has(-1) || !sides.has(1)
    })) return fail()

  const expectedCornerPatches = new Set<string>()
  for (let row = 1; row < size; row++) {
    for (let column = 1; column < size; column++) {
      const adjacentCells = [
        (row - 1) * size + column - 1,
        (row - 1) * size + column,
        row * size + column - 1,
        row * size + column,
      ]
      const region = owner.get(adjacentCells[0])
      if (region === undefined || adjacentCells.some(cell => owner.get(cell) !== region)) continue
      for (const cell of adjacentCells) expectedCornerPatches.add(`${row}:${column}:${cell}`)
    }
  }
  if (cornerPatches.size !== expectedCornerPatches.size ||
    [...expectedCornerPatches].some(patch => !cornerPatches.has(patch))) return fail()
  return regions.map(cells => ({ type: 'extra-house' as const, cells }))
}

function readQuadrupleOverlays(overlays: unknown, size: number) {
  const fail = (): never => { throw new Error('The SudokuPad Quadruple circle and digits do not match.') }
  if (!Array.isArray(overlays) || !overlays.length || overlays.length > 256) return fail()
  const circleIndexes = overlays.flatMap((mark, index) =>
    record(mark) && (Number(mark.width) > .5 || Number(mark.height) > .5) ? [index] : [])
  if (!circleIndexes.length || circleIndexes.length > size ** 2) return fail()
  const used = new Set<number>()
  const rules: SizedConstraintRule[] = []
  const white = (value: unknown) => typeof value === 'string' && ['#fff', '#ffffff', '#ffffffff'].includes(value.toLowerCase())
  const black = (value: unknown) => typeof value === 'string' && ['#000', '#000000', '#000000ff'].includes(value.toLowerCase())
  const circles: { index: number; center: [number, number]; marks: { digit: number; center: [number, number] }[] }[] = []
  for (const circleIndex of circleIndexes) {
    const circle = overlays[circleIndex]
    if (!record(circle) || Object.keys(circle).some(key =>
      !['center', 'width', 'height', 'thickness', 'text', 'rounded', 'backgroundColor', 'borderColor'].includes(key)) ||
      !Array.isArray(circle.center) || circle.center.length !== 2 ||
      !circle.center.every(value => typeof value === 'number' && Number.isFinite(value) && Number.isInteger(value)) ||
      circle.center[0] < 1 || circle.center[0] >= size || circle.center[1] < 1 || circle.center[1] >= size ||
      circle.width !== .62 || circle.height !== .62 || circle.thickness !== 1.28 || circle.text !== '' ||
      circle.rounded !== true || !white(circle.backgroundColor) || !black(circle.borderColor)) return fail()
    used.add(circleIndex)
    circles.push({ index: circleIndex, center: circle.center as [number, number], marks: [] })
  }
  const digitIndexes = overlays.flatMap((mark, index) => record(mark) && mark.width === .1 && mark.height === .1 &&
    Number.isInteger(mark.text) ? [index] : [])
  for (const index of digitIndexes) {
    const mark = overlays[index]
    if (!record(mark) || Object.keys(mark).some(key => !['center', 'width', 'height', 'text'].includes(key)) ||
      !Array.isArray(mark.center) || mark.center.length !== 2 || !mark.center.every(value => typeof value === 'number' && Number.isFinite(value)) ||
      Number(mark.text) < 1 || Number(mark.text) > size) return fail()
    const [row, column] = mark.center as number[]
    const distances = circles.map(circle => Math.hypot(row - circle.center[0], column - circle.center[1]))
    const nearest = Math.min(...distances)
    const matches = distances.flatMap((distance, circleIndex) => Math.abs(distance - nearest) < 1e-9 ? [circleIndex] : [])
    if (nearest > .2 || matches.length !== 1 || used.has(index)) return fail()
    circles[matches[0]].marks.push({ digit: Number(mark.text), center: mark.center as [number, number] })
    used.add(index)
  }
  const digitLayouts = [
    [[0, 0]],
    [[0, -.085], [0, .085]],
    [[-.12, 0], [.12, 0]],
    [[-.12, -.085], [-.12, .085], [.12, 0]],
    [[-.12, -.085], [-.12, .085], [.12, -.085], [.12, .085]],
  ] as const
  for (const { center: [row, column], marks } of circles) {
    const hasKnownLayout = digitLayouts.some(layout => layout.length === marks.length && layout.every(([rowOffset, columnOffset]) =>
      marks.filter(mark => Math.abs(mark.center[0] - (row + rowOffset)) <= .002 &&
        Math.abs(mark.center[1] - (column + columnOffset)) <= .002).length === 1))
    if (!hasKnownLayout) return fail()
    const topLeft = boardCell([row - 1, column - 1], size)
    rules.push({ type: 'quadruple', topLeft, digits: marks.map(mark => mark.digit) })
  }
  return { rules, unused: overlays.filter((_, index) => !used.has(index)) }
}

function readQuadArrowLines(lines: unknown, quadruples: readonly Extract<SizedConstraintRule, { type: 'quadruple' }>[], size: number) {
  const fail = (): never => { throw new Error('The SudokuPad Quad Arrow lines do not match their Quad circles.') }
  if (!Array.isArray(lines) || !lines.length || lines.length > 128 || !quadruples.length) return fail()
  const point = (value: unknown): value is [number, number] => Array.isArray(value) && value.length === 2 &&
    value.every(coordinate => typeof coordinate === 'number' && Number.isFinite(coordinate))
  const samePoint = (a: readonly number[], b: readonly number[]) => Math.abs(a[0] - b[0]) < .001 && Math.abs(a[1] - b[1]) < .001
  const first = lines[0]
  if (!record(first) || typeof first.color !== 'string' || !/^#[\da-f]{3,8}$/i.test(first.color) ||
    typeof first.thickness !== 'number' || !Number.isFinite(first.thickness) || first.thickness <= 0) return fail()
  const strokes = lines.map(line => {
    if (!record(line) || Object.keys(line).some(key => !['wayPoints', 'color', 'thickness'].includes(key)) ||
      line.color !== first.color || line.thickness !== first.thickness || !Array.isArray(line.wayPoints) ||
      line.wayPoints.length < 2 || line.wayPoints.length > size ** 2 + 4 || !line.wayPoints.every(point)) return fail()
    return line.wayPoints as [number, number][]
  })
  const longStrokes = strokes.flatMap((points, index) => points.length > 2 ? [{ index, points }] : [])
  const shortStrokes = strokes.flatMap((points, index) => points.length === 2 ? [{ index, points }] : [])
  if (!longStrokes.length || !shortStrokes.length || longStrokes.length + shortStrokes.length !== strokes.length) return fail()
  const centers = quadruples.map(rule => [Math.floor(rule.topLeft / size) + 1, rule.topLeft % size + 1] as const)
  const liesOnSegment = (center: readonly number[], from: readonly number[], to: readonly number[]) => {
    const row = to[0] - from[0], column = to[1] - from[1]
    const length = row * row + column * column
    if (!length) return false
    const along = ((center[0] - from[0]) * row + (center[1] - from[1]) * column) / length
    const cross = (center[0] - from[0]) * column - (center[1] - from[1]) * row
    return along > .001 && along < .999 && Math.abs(cross) < .001
  }
  const splitAt = (points: [number, number][], center: readonly number[]) => {
    const exact = points.flatMap((candidate, index) => samePoint(candidate, center) ? [index] : [])
    if (exact.length > 1) return
    if (exact.length === 1) {
      const index = exact[0]
      return [
        ...(index > 0 ? [points.slice(0, index + 1).reverse()] : []),
        ...(index < points.length - 1 ? [points.slice(index)] : []),
      ]
    }
    const segments = points.flatMap((candidate, index) => index < points.length - 1 && liesOnSegment(center, candidate, points[index + 1]) ? [index] : [])
    if (segments.length !== 1) return
    const index = segments[0]
    return [points.slice(0, index + 1).concat([[center[0], center[1]]]).reverse(),
      [[center[0], center[1]], ...points.slice(index + 1)]]
  }
  const isCellCenter = (candidate: readonly number[]) => Number.isInteger(candidate[0] - .5) && Number.isInteger(candidate[1] - .5)
  const cellForCenter = (candidate: readonly number[]) => {
    if (!isCellCenter(candidate)) return fail()
    const row = candidate[0] - .5, column = candidate[1] - .5
    if (row < 0 || row >= size || column < 0 || column >= size) return fail()
    return row * size + column
  }
  const cellsForPath = (path: readonly (readonly number[])[]) => {
    if (path.length < 2 || !Number.isInteger(path[0][0]) || !Number.isInteger(path[0][1]) ||
      !isCellCenter(path[1])) return fail()
    const cells: number[] = []
    for (let index = 1; index < path.length; index++) {
      const from = path[index - 1], to = path[index]
      if (index === 1 && Number.isInteger(from[0]) && Number.isInteger(from[1])) {
        const row = to[0] - from[0], column = to[1] - from[1]
        const distance = Math.abs(row) + .5
        if (Math.abs(Math.abs(row) - Math.abs(column)) > .001 || !Number.isInteger(distance) || distance < 1) return fail()
        for (let step = 0; step < distance; step++) {
          cells.push(cellForCenter([from[0] + Math.sign(row) * (step + .5), from[1] + Math.sign(column) * (step + .5)]))
        }
        continue
      }
      if (!isCellCenter(from) || !isCellCenter(to)) return fail()
      const row = to[0] - from[0], column = to[1] - from[1]
      const distance = Math.max(Math.abs(row), Math.abs(column))
      if (!Number.isInteger(distance) || distance < 1 || row !== 0 && column !== 0 && Math.abs(row) !== Math.abs(column)) return fail()
      for (let step = 1; step <= distance; step++) {
        cells.push(cellForCenter([from[0] + Math.sign(row) * step, from[1] + Math.sign(column) * step]))
      }
    }
    if (!cells.length || cells.length > size ** 2 || new Set(cells).size !== cells.length) return fail()
    return cells
  }
  const usedShortStrokes = new Set<number>()
  const arrowGroups = new Map<number, { digits: readonly number[]; arrows: number[][] }>()
  for (const { points } of longStrokes) {
    const matches = centers.flatMap((center, index) => {
      const split = splitAt(points, center)
      return split ? [{ index, split }] : []
    })
    if (matches.length !== 1) return fail()
    const match = matches[0]
    if (!match) return fail()
    const { index: quadIndex, split } = match
    const quad = quadruples[quadIndex]
    if (!quad) return fail()
    const quadTopLeft = quad.topLeft
    const group = arrowGroups.get(quadTopLeft) ?? { digits: quad.digits, arrows: [] }
    for (const piece of split) {
      if (piece.length < 3 || !samePoint(piece[0], centers[quadIndex])) return fail()
      const tip = piece.at(-2)!
      const embeddedWing = piece.at(-1)!
      if (!isCellCenter(tip) || isCellCenter(embeddedWing)) return fail()
      const head = shortStrokes.filter(stroke => samePoint(stroke.points[0], tip) || samePoint(stroke.points[1], tip))
      if (head.length !== 1) return fail()
      const otherWing = samePoint(head[0].points[0], tip) ? head[0].points[1] : head[0].points[0]
      if (isCellCenter(otherWing) || samePoint(otherWing, embeddedWing)) return fail()
      const beforeTip = piece.at(-3)!
      const forward = [tip[0] - beforeTip[0], tip[1] - beforeTip[1]]
      const wingVectors = [embeddedWing, otherWing].map(wing => [wing[0] - tip[0], wing[1] - tip[1]])
      const lengths = wingVectors.map(([row, column]) => Math.hypot(row, column))
      const projections = wingVectors.map(([row, column]) => row * forward[0] + column * forward[1])
      const crosses = wingVectors.map(([row, column]) => forward[0] * column - forward[1] * row)
      if (lengths.some(length => length < .15 || length > .6) || Math.abs(lengths[0] - lengths[1]) > .01 ||
        projections.some(projection => projection >= 0) || crosses[0] * crosses[1] >= 0) return fail()
      usedShortStrokes.add(head[0].index)
      group.arrows.push(cellsForPath(piece.slice(0, -1)))
    }
    arrowGroups.set(quadTopLeft, group)
  }
  if (usedShortStrokes.size !== shortStrokes.length) return fail()
  let assignments: { cells: number[]; sum: number }[][] = [[]]
  for (const { digits, arrows } of arrowGroups.values()) {
    const totals = [...new Set(digits)]
    if (!arrows.length || arrows.length > totals.length) return fail()
    const choices: number[][] = []
    const visit = (chosen: number[], remaining: number[]) => {
      if (chosen.length === arrows.length) { choices.push(chosen); return }
      for (let index = 0; index < remaining.length; index++) visit([...chosen, remaining[index]], remaining.filter((_, candidate) => candidate !== index))
    }
    visit([], totals)
    assignments = assignments.flatMap(previous => choices.map(choice => [...previous, ...arrows.map((cells, index) => ({ cells, sum: choice[index] }))]))
    if (assignments.length > 64) return fail()
  }
  if (!assignments.length) return fail()
  return { type: 'constraint-alternatives' as const, family: 'quad-arrows', choices: assignments.map(cages => [
    { type: 'killer-cages' as const, cages, allowRepeats: true as const },
  ]) }
}

function overlayPair([row, column]: readonly [number, number], size: number): [number, number] {
  if (Number.isInteger(row) && Number.isInteger(column - .5)) {
    return [boardCell([row - .5, column], size, .5), boardCell([row + .5, column], size, .5)]
  }
  if (Number.isInteger(row - .5) && Number.isInteger(column)) {
    return [boardCell([row, column - .5], size, .5), boardCell([row, column + .5], size, .5)]
  }
  throw new Error('A dot or XV mark must lie between two neighboring cells.')
}

export function readPath(value: unknown, size: number, maxPoints = size) {
  if (!Array.isArray(value) || value.length < 2 || value.length > maxPoints) {
    throw new Error('This SudokuPad export has an invalid line path.')
  }
  const waypoints = value.map(point => boardCell(point, size, 0.5))
  const path = [waypoints[0]]
  for (let index = 1; index < waypoints.length; index++) {
    const from = waypoints[index - 1]
    const to = waypoints[index]
    const rows = Math.floor(to / size) - Math.floor(from / size)
    const columns = to % size - from % size
    const distance = Math.max(Math.abs(rows), Math.abs(columns))
    if (!distance || (rows && columns && Math.abs(rows) !== Math.abs(columns))) {
      throw new Error('This SudokuPad export has an ambiguous line segment.')
    }
    const stride = size * Math.sign(rows) + Math.sign(columns)
    for (let step = 1; step <= distance; step++) path.push(from + stride * step)
  }
  return path
}

const AMBIGUOUS_LINE_INTERPRETATIONS: readonly AmbiguousLineInterpretation[] = ['modular', 'entropic', 'parity-line']
const RECONSTRUCTION_INTERPRETATIONS: readonly AmbiguousLineInterpretation[] = ['renban', 'whispers', 'region-sum']

function readSudokuPadReconstructedLines(data: Record<string, unknown>, metadata: Record<string, unknown>): ImportResult {
  const rules = metadata.rules as string
  const paragraphs = rules.replace(/\r/g, '').trim().split(/\n\s*\n/)
  const introduction = 'You have been gifted a large collection of puzzles from a friend. You sift through them looking for interesting ones and find a photocopy of a puzzle from an old book of puzzles. The original book is nowhere to be found and the photocopy is in black and white. You assume the original had a unique solution, but is it still reconstructible? The rules below are listed for an entire section of puzzles, so you can\'t be sure whether all three line types actually exist in this puzzle:'
  const expectedClauses = [
    '1. Standard sudoku rules apply.',
    '2. Renban: Digits along a purple line form a set of consecutive digits in any order.',
    '3. German whispers: Adjacent digits along a green line have a difference of at least 5.',
    '4. Equal-sum lines: Box borders divide a blue line into multiple segments which have the same sum. Different lines may have different sums.',
  ]
  const clauses = paragraphs[1]?.split('\n').map(clause => clause.trim()) ?? []
  if (metadata.title !== 'Photocopied Series #4: Group Theory' || paragraphs.length !== 3 ||
    paragraphs[0]?.split(/\s+/).join(' ') !== introduction ||
    paragraphs[2]?.split(/\s+/).join(' ') !== 'What is the original solution?' ||
    clauses.length !== expectedClauses.length || clauses.some((clause, index) => clause !== expectedClauses[index])) {
    throw new Error('This SudokuPad puzzle has ambiguous-line rules this importer cannot verify.')
  }

  const fields = ['id', 'metadata', 'cages', 'cells', 'regions', 'lines']
  if (Object.keys(data).some(key => !fields.includes(key)) || typeof data.id !== 'string' || !data.id ||
    Object.keys(metadata).some(key => !['source', 'title', 'author', 'rules', 'solution', 'antiking'].includes(key)) ||
    typeof metadata.title !== 'string' || typeof metadata.author !== 'string' || metadata.antiking !== false ||
    metadata.source !== undefined && typeof metadata.source !== 'string') {
    throw new Error('This SudokuPad ambiguous-line puzzle contains unsupported fields.')
  }
  if (!Array.isArray(data.cells) || data.cells.length !== 9 ||
    data.cells.some(row => !Array.isArray(row) || row.length !== 9)) {
    throw new Error('This SudokuPad ambiguous-line puzzle needs a 9 × 9 grid.')
  }
  const givens = data.cells.flat().map(cell => {
    if (!record(cell) || Object.keys(cell).some(key => key !== 'value') ||
      cell.value !== undefined && !(Number.isInteger(cell.value) && Number(cell.value) >= 1 && Number(cell.value) <= 9)) {
      throw new Error('This SudokuPad ambiguous-line puzzle contains an unsupported cell clue.')
    }
    return String(cell.value ?? 0)
  }).join('')

  const regions = data.regions
  if (!Array.isArray(regions) || regions.length !== 9 || regions.some(region => !Array.isArray(region) || region.length !== 9)) {
    throw new Error('This SudokuPad ambiguous-line puzzle needs standard 3 × 3 boxes.')
  }
  const boxIds = new Set<number>(), seenCells = new Set<number>()
  for (const region of regions as unknown[][]) {
    const boxCells = region.map((coordinates: unknown) => boardCell(coordinates, 9))
    const box = Math.floor(Math.floor(boxCells[0] / 9) / 3) * 3 + Math.floor((boxCells[0] % 9) / 3)
    if (boxIds.has(box) || boxCells.some((cell: number) =>
      Math.floor(Math.floor(cell / 9) / 3) * 3 + Math.floor((cell % 9) / 3) !== box || seenCells.has(cell))) {
      throw new Error('This SudokuPad ambiguous-line puzzle needs standard 3 × 3 boxes.')
    }
    boxIds.add(box)
    boxCells.forEach((cell: number) => seenCells.add(cell))
  }
  if (boxIds.size !== 9 || seenCells.size !== 81) throw new Error('This SudokuPad ambiguous-line puzzle needs standard 3 × 3 boxes.')
  if (!Array.isArray(data.cages) || data.cages.length !== 0) {
    throw new Error('This SudokuPad ambiguous-line puzzle has unsupported cage clues.')
  }
  if (!Array.isArray(data.lines) || data.lines.length < 1 || data.lines.length > 81) {
    throw new Error('This SudokuPad ambiguous-line puzzle is missing its lines.')
  }
  const firstLine = data.lines[0]
  const color = record(firstLine) ? firstLine.color : undefined
  const thickness = record(firstLine) ? firstLine.thickness : undefined
  if (typeof color !== 'string' || !/^#[\da-f]{3,8}$/i.test(color) ||
    typeof thickness !== 'number' || !Number.isFinite(thickness) || thickness <= 0) {
    throw new Error('This SudokuPad ambiguous-line puzzle has invalid line markings.')
  }
  const lines = data.lines.map(line => {
    if (!record(line) || Object.keys(line).some(key => !['wayPoints', 'color', 'thickness'].includes(key)) ||
      line.color !== color || line.thickness !== thickness) {
      throw new Error('This SudokuPad ambiguous-line puzzle has invalid line markings.')
    }
    const cells = readPath(line.wayPoints, 9, 81)
    const closed = cells.length > 2 && cells.at(-1) === cells[0]
    if (closed) cells.pop()
    if (cells.length < 3 || new Set(cells).size !== cells.length) {
      throw new Error('Every ambiguous line must contain at least three different cells.')
    }
    return { cells, exactly: 1 as const, interpretations: RECONSTRUCTION_INTERPRETATIONS, ...(closed && { closed: true }) }
  })
  const solution = metadata.solution
  if (typeof solution !== 'string' || !/^[1-9]{81}$/.test(solution)) {
    throw new Error('This SudokuPad ambiguous-line puzzle has an invalid authored solution.')
  }
  const puzzle: VariantPuzzle = { version: 1, givens, rules: [{ type: 'ambiguous-lines', lines }] }
  return {
    givens,
    variant: { id: 'mixed', puzzle, author: metadata.author.trim().slice(0, 72) || undefined },
    title: metadata.title.trim().slice(0, 72) || undefined,
    authoredSolution: solution,
    ...(solution !== undefined && { authoredSolutionOnly: true as const }),
  }
}

/** Import SudokuPad puzzles that leave each drawn line's rule unresolved. */
export function readSudokuPadAmbiguousLines(data: Record<string, unknown>): ImportResult | undefined {
  const metadata = record(data.metadata) ? data.metadata : undefined
  if (!metadata || typeof metadata.rules !== 'string') return
  if (metadata.title === 'Photocopied Series #4: Group Theory' ||
    /so you can't be sure whether all three line types actually exist in this puzzle/i.test(metadata.rules)) {
    return readSudokuPadReconstructedLines(data, metadata)
  }
  if (!/^\s*[-*]\s*Ambiguous Lines:/im.test(metadata.rules)) return

  const clauses = metadata.rules.split(/\r?\n/).map(line => line.trim()).filter(Boolean)
    .map(line => line.replace(/^[-*]\s+/, '').trim())
  const base = /^Standard sudoku rules apply: The digits 1 through 9 appear in every row, column, and box\.$/i
  const cagesRule = /^(?:Killer )?Cages: Digits in cages must sum to the value shown in the upper left corner of the cage\.$/i
  const ambiguity = /^Ambiguous Lines: Each line in the puzzle is EXACTLY TWO of modular, entropic, or parity\.$/i
  const modular = /^Modular Lines: Any set of three adjacent digits along a modular line has three different remainders when divided by 3\.?$/i
  const entropic = /^Entropic lines: Any set of three adjacent cells along an entropic line must contain a low digit \(123\), a middle digit \(456\), and a high digit \(789\)\.$/i
  const parity = /^Parity Lines: Digits along parity lines alternate odd\/even\.$/i
  const known = [base, cagesRule, ambiguity, modular, entropic, parity]
  const unknown = clauses.filter(clause => !known.some(pattern => pattern.test(clause)) &&
    !/^\*\*Sudoku, Cages, Ambiguous Lines\*\*$/.test(clause) &&
    !/^For more of our puzzles, please visit https:\/\/missingdeck\.net\.?$/i.test(clause))
  if (unknown.length || known.some(pattern => clauses.filter(clause => pattern.test(clause)).length !== 1)) {
    throw new Error('This SudokuPad puzzle has ambiguous-line rules this importer cannot verify.')
  }

  const fields = ['id', 'metadata', 'cages', 'cells', 'regions', 'lines']
  if (Object.keys(data).some(key => !fields.includes(key)) || typeof data.id !== 'string' || !data.id ||
        Object.keys(metadata).some(key => !['source', 'title', 'author', 'rules', 'solution'].includes(key)) ||
    typeof metadata.title !== 'string' || typeof metadata.author !== 'string' ||
    metadata.source !== undefined && typeof metadata.source !== 'string') {
    throw new Error('This SudokuPad ambiguous-line puzzle contains unsupported fields.')
  }

  const cells = data.cells
  if (!Array.isArray(cells) || cells.length !== 9 || cells.some(row => !Array.isArray(row) || row.length !== 9)) {
    throw new Error('This SudokuPad ambiguous-line puzzle needs a 9 × 9 grid.')
  }
  const givens = cells.flat().map(cell => {
    if (!record(cell) || Object.keys(cell).some(key => key !== 'value') ||
      cell.value !== undefined && !(Number.isInteger(cell.value) && Number(cell.value) >= 1 && Number(cell.value) <= 9)) {
      throw new Error('This SudokuPad ambiguous-line puzzle contains an unsupported cell clue.')
    }
    return String(cell.value ?? 0)
  }).join('')

  const regions = data.regions
  if (!Array.isArray(regions) || regions.length !== 9 || regions.some(region => !Array.isArray(region) || region.length !== 9)) {
    throw new Error('This SudokuPad ambiguous-line puzzle needs standard 3 × 3 boxes.')
  }
  const boxIds = new Set<number>()
  const seenCells = new Set<number>()
  for (const region of regions as unknown[][]) {
    const boxCells = region.map((coordinates: unknown) => boardCell(coordinates, 9))
    const box = Math.floor(Math.floor(boxCells[0] / 9) / 3) * 3 + Math.floor((boxCells[0] % 9) / 3)
    if (boxIds.has(box) || boxCells.some((cell: number) =>
      Math.floor(Math.floor(cell / 9) / 3) * 3 + Math.floor((cell % 9) / 3) !== box || seenCells.has(cell))) {
      throw new Error('This SudokuPad ambiguous-line puzzle needs standard 3 × 3 boxes.')
    }
    boxIds.add(box)
    boxCells.forEach((cell: number) => seenCells.add(cell))
  }
  if (boxIds.size !== 9 || seenCells.size !== 81) throw new Error('This SudokuPad ambiguous-line puzzle needs standard 3 × 3 boxes.')

  if (!Array.isArray(data.cages) || data.cages.length < 1 || data.cages.length > 81) {
    throw new Error('The SudokuPad ambiguous-line puzzle is missing its Killer cages.')
  }
  const cageCells = new Set<number>()
  const cages = data.cages.map(cage => {
    if (!record(cage) || Object.keys(cage).length !== 3 || !Array.isArray(cage.cells) ||
      !Number.isInteger(cage.value) || Number(cage.value) < 1 || Number(cage.value) > 45 || cage.unique !== true) {
      throw new Error('This SudokuPad ambiguous-line puzzle has an unsupported Killer cage.')
    }
    const cells = cage.cells.map(cell => boardCell(cell, 9))
    if (!cells.length || new Set(cells).size !== cells.length || cells.some(cell => cageCells.has(cell))) {
      throw new Error('This SudokuPad ambiguous-line puzzle has overlapping or repeated Killer cage cells.')
    }
    cells.forEach(cell => cageCells.add(cell))
    return { cells, sum: Number(cage.value) }
  })

  if (!Array.isArray(data.lines) || !data.lines.length || data.lines.length > 128) {
    throw new Error('The SudokuPad ambiguous-line puzzle is missing its lines.')
  }
  const lineDrawings = data.lines
  const color = record(lineDrawings[0]) ? lineDrawings[0].color : undefined
  if (typeof color !== 'string' || !/^#[\da-f]{3,8}$/i.test(color)) {
    throw new Error('This SudokuPad ambiguous-line puzzle has invalid line markings.')
  }
  const lines = lineDrawings.map(line => {
    if (!record(line) || Object.keys(line).some(key => !['wayPoints', 'color', 'thickness'].includes(key)) ||
      line.color !== color || typeof line.thickness !== 'number' || !Number.isFinite(line.thickness) || line.thickness <= 0) {
      throw new Error('This SudokuPad ambiguous-line puzzle has invalid line markings.')
    }
    const cells = readPath(line.wayPoints, 9, 81)
    if (cells.length < 3 || new Set(cells).size !== cells.length) {
      throw new Error('Every ambiguous line must contain at least three different cells.')
    }
    return { cells, exactly: 2 as const, interpretations: AMBIGUOUS_LINE_INTERPRETATIONS }
  })

  const rules: VariantRule[] = [
    { type: 'killer-cages', cages },
    { type: 'ambiguous-lines', lines },
  ]
  const puzzle: VariantPuzzle = { version: 1, givens, rules }
  const solution = metadata.solution
  if (solution !== undefined && (typeof solution !== 'string' || !/^[1-9]{81}$/.test(solution))) {
    throw new Error('This SudokuPad ambiguous-line puzzle has an invalid authored solution.')
  }
  return {
    givens,
    variant: { id: 'mixed', puzzle },
    title: metadata.title.trim().slice(0, 72) || undefined,
    ...(solution !== undefined && { authoredSolution: solution, authoredSolutionOnly: true as const }),
  }
}

function readLayeredZipper(lines: unknown, overlays: unknown, underlays: unknown, size: number, letter: string) {
  const fail = (): never => { throw new Error('The Zipper paths need matching strokes and center markers.') }
  if (!Array.isArray(lines) || !lines.length || lines.length > 128 ||
    !Array.isArray(overlays) || overlays.length !== lines.length ||
    !Array.isArray(underlays) || underlays.length !== 2) return fail()
  const strokes = lines.map(line => {
    if (!record(line) || Object.keys(line).some(key => !['wayPoints', 'color', 'thickness'].includes(key)) ||
      typeof line.color !== 'string' || !/^#[\da-f]{3,8}$/i.test(line.color) ||
      typeof line.thickness !== 'number' || line.thickness <= 0) return fail()
    return { cells: readPath(line.wayPoints, size, size ** 2), color: line.color, width: line.thickness }
  })
  const widths = [...new Set(strokes.map(stroke => stroke.width))].sort((a, b) => a - b)
  if (widths.length !== 2) return fail()
  const outlines = strokes.filter(stroke => stroke.width === widths[1])
  const interiors = strokes.filter(stroke => stroke.width === widths[0])
  if (outlines.length !== interiors.length) return fail()

  const textKeys = ['center', 'width', 'height', 'stroke', 'text', 'fontSize', 'color', 'angle', 'rounded', 'font-weight']
  const letterAt = (mark: unknown, row: number, col: number) => record(mark) && mark.text === letter &&
    mark.width === 0 && mark.angle === 0 && mark.rounded === true && Array.isArray(mark.center) &&
    mark.center[0] === row && mark.center[1] === col && typeof mark.color === 'string' &&
    Object.keys(mark).every(key => textKeys.includes(key))
  const paletteFrame = (mark: unknown) => record(mark) && Array.isArray(mark.center) && mark.center.length === 2 &&
    mark.center.every(coord => coord === size / 2) && typeof mark.width === 'number' &&
    mark.width === mark.height && mark.width >= size && mark.width <= size + .05 && mark.angle === 0 &&
    typeof mark.backgroundColor === 'string' && Object.keys(mark).every(key =>
      ['center', 'width', 'height', 'thickness', 'angle', 'backgroundColor', 'borderColor'].includes(key))
  if (underlays.filter(paletteFrame).length !== 1 || underlays.filter(mark => letterAt(mark, .5, .5)).length !== 1) return fail()

  const usedOverlays = new Set<number>(), usedInteriors = new Set<number>()
  return outlines.map(({ cells, color }) => {
    if (cells.length < 3 || new Set(cells).size !== cells.length) return fail()
    const interior = interiors.findIndex((stroke, index) => !usedInteriors.has(index) && stroke.cells.length === cells.length &&
      (cells.every((cell, at) => cell === stroke.cells[at]) || cells.every((cell, at) => cell === stroke.cells[cells.length - 1 - at])))
    if (interior < 0) return fail()
    usedInteriors.add(interior)
    const a = cells[Math.floor((cells.length - 1) / 2)], b = cells[Math.floor(cells.length / 2)]
    const row = (Math.floor(a / size) + Math.floor(b / size) + 1) / 2
    const col = (a % size + b % size + 1) / 2
    const ring = overlays.findIndex((mark, index) => !usedOverlays.has(index) && record(mark) &&
      Array.isArray(mark.center) && mark.center[0] === row && mark.center[1] === col &&
      mark.rounded === true && mark.angle === 0 && typeof mark.width === 'number' && mark.width > 0 &&
      mark.width <= .5 && mark.width === mark.height && mark.borderColor === color &&
      mark.backgroundColor === interiors[interior].color && Object.keys(mark).every(key =>
        ['center', 'width', 'height', 'thickness', 'angle', 'rounded', 'backgroundColor', 'borderColor'].includes(key)))
    const text = overlays.findIndex((mark, index) => !usedOverlays.has(index) && letterAt(mark, row, col))
    if (ring < 0 || text < 0) return fail()
    usedOverlays.add(ring)
    usedOverlays.add(text)
    return { type: 'zipper', cells } as const
  })
}

function readZipperZipperLines(lines: unknown, underlays: unknown, size: number) {
  const fail = (): never => { throw new Error('The Zipper paths need matching center markers.') }
  if (!Array.isArray(lines) || lines.length !== 11 || !Array.isArray(underlays) || underlays.length !== 11) return fail()
  const paths = lines.map(line => {
    if (!record(line) || Object.keys(line).length !== 3 ||
      Object.keys(line).some(key => !['wayPoints', 'color', 'thickness'].includes(key)) ||
      line.color !== '#b086e1' || line.thickness !== 10) return fail()
    const cells = readPath(line.wayPoints, size, size ** 2)
    if (cells.length < 3 || cells.length % 2 !== 1 || new Set(cells).size !== cells.length) return fail()
    return cells
  })
  const centers = new Set<number>()
  for (const marker of underlays) {
    if (!record(marker) || Object.keys(marker).length !== 9 ||
      Object.keys(marker).some(key => !['stroke', 'angle', 'center', 'width', 'height', 'thickness', 'rounded', 'backgroundColor', 'borderColor'].includes(key)) ||
      marker.stroke !== 'none' || marker.angle !== 0 || marker.width !== .32 || marker.height !== .32 || marker.thickness !== 1 ||
      marker.rounded !== true || marker.backgroundColor !== '#610dc3' || marker.borderColor !== '#610dc3') return fail()
    const cell = boardCell(marker.center, size, .5)
    if (centers.has(cell)) return fail()
    centers.add(cell)
  }
  const pathCenters = new Set(paths.map(cells => cells[Math.floor(cells.length / 2)]))
  if (centers.size !== paths.length || pathCenters.size !== paths.length ||
    [...pathCenters].some(cell => !centers.has(cell)) || [...centers].some(cell => !pathCenters.has(cell))) return fail()
  return paths.map(cells => ({ type: 'zipper', cells }) as const)
}

function sudokuPadRuleClauses(text: string) {
  text = text.replace(
    /Digits in cells joined by an X sum to 10\.\s*Digits in cells joined by an V sum to 5\.\s*Not all Xs or Vs are necessarily given\./i,
    'XV-Pairs: Cells joined by an X or V must sum to 10(X) or 5(V).',
  )
  text = text.replace(
    /Adjacent digits along a green Whisper (\d+) line must differ by at least \1\./i,
    (_, difference: string) => `German whispers: adjacent digits on a green line must differ by at least ${difference}.`,
  )
  text = text.replace(
    /Cells separated by a black dot have a 1:2 ratio and cells separated by a white dot are consecutive \(Not all dots are given\.\) Cells separated by X sum to ten and cells separated by V sum to 5\./i,
    'Digits separated by a white dot are consecutive. Digits separated by a black dot have a 1:2 ratio. Not all dots are given. XV-Pairs: Cells joined by an X or V must sum to 10(X) or 5(V).',
  )
  const sourceLines = text.trim().split(/\r?\n/).map(line => line.trim().replace(/\s+/g, ' '))
  if (sourceLines.length === 4 &&
    /^Rules: Normal Sudoku rules apply\./i.test(sourceLines[0]) &&
    /^Lines: All lines are both Split-Pea and Product-Sum lines\b/i.test(sourceLines[1]) &&
    /^Split-Pea Lines:/i.test(sourceLines[2]) &&
    /^Product-Sum Lines:/i.test(sourceLines[3])) return sourceLines
  const lines = text.trim().split(/\r?\n/)
  if (lines.length > 1 && lines.every(line => /^\s*-\s*\S/.test(line))) {
    return lines.map(line => line.replace(/^\s*-\s*/, '').trim().replace(/\s+/g, ' '))
  }
  if (lines.some(line => /^\s*•\s+/.test(line))) {
    return lines.filter(line => line.trim()).map(line => line.replace(/^\s*•\s+/, '').trim().replace(/\s+/g, ' '))
  }
  if (!lines.some(line => /^-{3,}/.test(line))) {
  return text.trim().split(/\n\s*\n|(?<=\.)\s+(?=(?:(?:Double Arrows|Standard Arrows|Arrows|The Sun|Falling Rocks|Thermometers?|Quads?|Killer cages|Kropki(?: pairs)?|XV-Pairs|Anti-King|Entropic lines|Both lines are Entropic lines|Between Lines|Dutch whispers|German whispers|Renban|Parity lines?|Palindromes?|Region sum lines|Colored lines):|Cells separated by|Digits separated by|A digit in a (?:gray )?(?:circle|square)|Digits (?:strictly increase along a thermometer|along an arrow sum to the digit in that arrow's circle|an equal distance from the center|on a white dot|along a thermometer increase)|In each cage|The digits in each killer cage|Digits on a PINK line|Digits along the lavender|Nine cells in the grid|Each digit appears in exactly one Doubler|Doublers aren't necessarily on Zipper lines|Not all dots are given|The product of the digits inside the cage|At least one of the four corner cells must contain|(?:Additionally, )?Digits (?:may not|cannot) repeat within a dotted cage|Digits cannot repeat in a cage|If a number is shown, that is the sum of the cage|The digits in each cage add up to the number marked in the top left of each cage|Adjacent digits along (?:green|orange) lines|Along a thermometer|A white dot indicates|The (?:one|two|three|four|five|six|seven|eight|nine|\d+) digits in (?:a|the) killer cage))/i)
      .flatMap(part => part.startsWith('Normal ') ? part.split(/(?<=\.)\s+(?=There are black and white dots in the grid\.)/i) : [part])
      .map(part => part.trim().replace(/\s+/g, ' '))
      .map(part => {
        if (/^XV rule applies: Two digits connected by an X sum to 10, and two digits connected by a V sum to 5\. All possible XV markings are given\.$/i.test(part)) {
          return 'XV-Pairs: Cells joined by an X or V must sum to 10(X) or 5(V). All possible XV markings are given.'
        }
        const sourceRule = /^-\s*(anti-knight|thermometers|xv)\s+(.+)$/i.exec(part)
        if (!sourceRule) return part
        const [, heading, wording] = sourceRule
        if (heading.toLowerCase() === 'anti-knight' && /^digits separated by a knights move in chess must be different$/i.test(wording)) {
          return "Anti-Knight: Cells separated by a chess knight's move cannot contain the same digit."
        }
        if (heading.toLowerCase() === 'thermometers' && /^digits on a thermometer must increase from the bulb to the tip$/i.test(wording)) {
          return 'Along a thermometer, digits strictly increase starting from the bulb end.'
        }
        if (heading.toLowerCase() === 'xv' && /^digits separated by a v must sum to 5, and digits separated by an x must sum to 10$/i.test(wording)) {
          return 'XV-Pairs: Cells joined by an X or V must sum to 10(X) or 5(V).'
        }
        return part
      })
  }
  const clauses: string[] = []
  let current = ''
  for (const line of lines) {
    const section = /^-{3,}\s*(.*)$/.exec(line)
    if (section) {
      if (current.trim()) clauses.push(current.trim().replace(/\s+/g, ' '))
      current = section[1]
    } else current += `${current ? ' ' : ''}${line.trim()}`
  }
  if (current.trim()) clauses.push(current.trim().replace(/\s+/g, ' '))
  return clauses
}

export function readXvAndSandwichOverlays(overlays: unknown, size: number, authoredXv: boolean, authoredSandwich: boolean,
  negativeXv: boolean, negativeX: boolean, hasPositiveXv: boolean) {
  if (overlays !== undefined && (!Array.isArray(overlays) || overlays.length > 4 * size * (size - 1) + 4 * size)) {
    throw new Error('This SudokuPad export has invalid outside or XV clues.')
  }
  const five: [number, number][] = [], ten: [number, number][] = [], sandwiches: SizedConstraintRule[] = []
  const unused: unknown[] = []
  const shapeKeys = ['stroke', 'stroke-width', 'stroke-linejoin', 'center', 'width', 'height', 'rounded', 'text', 'color',
    'backgroundColor', 'borderColor', 'thickness', 'fs', 'fontSize']
  for (const overlay of overlays ?? []) {
    if (!record(overlay) || overlay.text !== 'X' && overlay.text !== 'x' && overlay.text !== 'V' && overlay.text !== 'v' && !Number.isInteger(overlay.text)) {
      unused.push(overlay)
      continue
    }
    if (!record(overlay) || Object.keys(overlay).some(key => !shapeKeys.includes(key)) ||
      overlay.fontSize !== undefined && (typeof overlay.fontSize !== 'number' || !Number.isFinite(overlay.fontSize) || overlay.fontSize <= 0) ||
      overlay.fs !== undefined && (typeof overlay.fs !== 'number' || !Number.isFinite(overlay.fs) || overlay.fs <= 0 || overlay.fs > 64) ||
      overlay['stroke-width'] !== undefined && (typeof overlay['stroke-width'] !== 'number' || !Number.isFinite(overlay['stroke-width']) || overlay['stroke-width'] <= 0) ||
      overlay['stroke-linejoin'] !== undefined && overlay['stroke-linejoin'] !== 'round' &&
        overlay['stroke-linejoin'] !== 'bevel' && overlay['stroke-linejoin'] !== 'miter' ||
      typeof overlay.width !== 'number' || overlay.width <= 0 || typeof overlay.height !== 'number' ||
      overlay.width !== overlay.height || overlay.rounded !== true || !isPoint(overlay.center)) {
      throw new Error('This SudokuPad export has an unsupported clue marking.')
    }
    if (overlay.text === 'X' || overlay.text === 'x' || overlay.text === 'V' || overlay.text === 'v') {
      const isV = overlay.text.toUpperCase() === 'V'
      if (isV && !hasPositiveXv) throw new Error('This SudokuPad export has a V without a matching rule.')
      if (!authoredXv || overlay.width > .5 || overlay.stroke !== undefined && !/^#(?:000|000000|000000ff)$/i.test(String(overlay.stroke)) ||
        overlay.backgroundColor !== undefined && !/^#(?:fff|ffffff|ffffffff)$/i.test(String(overlay.backgroundColor))) {
        throw new Error('This SudokuPad export has an unsupported XV marker.')
      }
      const [row, column] = overlay.center
      let cells: [number, number]
      if (Number.isInteger(row - .5) && Number.isInteger(column)) {
        cells = [boardCell([row, column - .5], size, .5), boardCell([row, column + .5], size, .5)]
      } else if (Number.isInteger(row) && Number.isInteger(column - .5)) {
        cells = [boardCell([row - .5, column], size, .5), boardCell([row + .5, column], size, .5)]
      } else throw new Error('An XV marker must lie between two neighboring cells.')
      const marks = (isV ? five : ten)
      if (marks.some(([a, b]) => a === cells[0] && b === cells[1] || a === cells[1] && b === cells[0])) {
        throw new Error('This SudokuPad export repeats an XV marker.')
      }
      marks.push(cells)
      continue
    }
    if (Number.isInteger(overlay.text)) {
      if (!authoredSandwich || overlay.width !== 1 || overlay.stroke !== undefined && overlay.stroke !== 'none') {
        throw new Error('This SudokuPad export has an unsupported sandwich clue.')
      }
      const [row, column] = overlay.center
      let direction: 'north' | 'east' | 'south' | 'west'
      let cells: number[]
      if (row === -.5 && Number.isInteger(column - .5)) {
        direction = 'south'
        const start = boardCell([.5, column], size, .5)
        cells = Array.from({ length: size }, (_, index) => start + index * size)
      } else if (row === size + .5 && Number.isInteger(column - .5)) {
        direction = 'north'
        const start = boardCell([size - .5, column], size, .5)
        cells = Array.from({ length: size }, (_, index) => start - index * size)
      } else if (column === -.5 && Number.isInteger(row - .5)) {
        direction = 'east'
        const start = boardCell([row, .5], size, .5)
        cells = Array.from({ length: size }, (_, index) => start + index)
      } else if (column === size + .5 && Number.isInteger(row - .5)) {
        direction = 'west'
        const start = boardCell([row, size - .5], size, .5)
        cells = Array.from({ length: size }, (_, index) => start - index)
      } else throw new Error('A sandwich clue must sit on the edge of a row or column.')
      sandwiches.push({ type: 'sandwich', direction, cells, sum: Number(overlay.text) })
      continue
    }
    throw new Error('This SudokuPad export has an unsupported clue marking.')
  }
  if (authoredXv && !five.length && !ten.length && !negativeXv && !negativeX) throw new Error('The SudokuPad XV markers are missing.')
  if (authoredSandwich && !sandwiches.length) throw new Error('The SudokuPad sandwich clue is missing.')
  return {
    rules: [
      ...(five.length || ten.length || negativeXv || negativeX ? [{ type: 'xv',
        ...((five.length || negativeXv) && { five: { pairs: five, ...(negativeXv && { negative: true }) } }),
        ...((ten.length || negativeXv || negativeX) && { ten: { pairs: ten, ...((negativeXv || negativeX) && { negative: true }) } }) } as SizedConstraintRule] : []),
      ...sandwiches,
    ],
    unused: unused.length ? unused : undefined,
  }
}

export function readKropkiDots(overlays: unknown, size: number,
  declaredColors: { white: boolean; black: boolean } = { white: true, black: true }): SizedConstraintRule {
  if (!Array.isArray(overlays) || !overlays.length || overlays.length > 4 * size * (size - 1)) {
    throw new Error('This SudokuPad export has invalid Kropki dots.')
  }
  const consecutive: [number, number][] = [], ratioTwo: [number, number][] = []
  for (const overlay of overlays) {
    if (!record(overlay) || Object.keys(overlay).some(key =>
      !['stroke', 'center', 'width', 'height', 'rounded', 'text', 'color', 'backgroundColor', 'borderColor', 'thickness', 'angle', 'fs'].includes(key)) ||
      overlay.rounded !== true || typeof overlay.width !== 'number' || overlay.width !== overlay.height ||
      overlay.width <= 0 || overlay.width > .5 || overlay.text !== undefined && overlay.text !== '' ||
      overlay.fs !== undefined && (typeof overlay.fs !== 'number' || !Number.isFinite(overlay.fs) || overlay.fs <= 0 || overlay.fs > 64) ||
      overlay.angle !== undefined && overlay.angle !== 0 ||
      overlay.stroke !== undefined && overlay.stroke !== 'none' || !Array.isArray(overlay.center) ||
      overlay.center.length !== 2 || !overlay.center.every(point => typeof point === 'number')) {
      throw new Error('This SudokuPad export has an unsupported dot.')
    }
    const color = typeof overlay.backgroundColor === 'string' ? overlay.backgroundColor.toLowerCase() : ''
    const white = ['#fff', '#ffffff', '#ffffffff'].includes(color)
    const black = ['#000', '#000000', '#000000ff'].includes(color)
    if (!white && !black) throw new Error('A Kropki dot must be white or black.')
    if (white && !declaredColors.white || black && !declaredColors.black) {
      throw new Error('A Kropki dot does not match a declared color rule.')
    }
    const pairs = white ? consecutive : ratioTwo
    const [row, col] = overlay.center
    if (Number.isInteger(row) && Number.isInteger(col - .5)) {
      pairs.push([boardCell([row - .5, col], size, .5), boardCell([row + .5, col], size, .5)])
    } else if (Number.isInteger(row - .5) && Number.isInteger(col)) {
      pairs.push([boardCell([row, col - .5], size, .5), boardCell([row, col + .5], size, .5)])
    } else throw new Error('A Kropki dot must lie between two neighboring cells.')
  }
  return { type: 'kropki', ...(consecutive.length && { consecutive: { pairs: consecutive } }),
    ...(ratioTwo.length && { ratioTwo: { pairs: ratioTwo } }) }
}

const isPoint = (value: unknown): value is [number, number] =>
  Array.isArray(value) && value.length === 2 && value.every(coordinate => typeof coordinate === 'number' && Number.isFinite(coordinate))

function readSunAndRockClues(overlays: unknown[], size: number, hasSun: boolean, hasRocks: boolean) {
  const ratios: [number, number][] = []
  const totals: SizedConstraintRule[] = []
  const unused: unknown[] = []
  for (const overlay of overlays) {
    const fill = record(overlay) && typeof overlay.backgroundColor === 'string' ? overlay.backgroundColor.toLowerCase() : ''
    const sun = hasSun && fill === '#ffc50dff'
    const rock = hasRocks && fill === '#b6b39aff'
    if (!sun && !rock) {
      unused.push(overlay)
      continue
    }
    if (!record(overlay) || Object.keys(overlay).some(key =>
      !['center', 'width', 'height', 'thickness', 'angle', 'rounded', 'backgroundColor', 'borderColor'].includes(key)) ||
      !isPoint(overlay.center) || overlay.rounded !== true || typeof overlay.width !== 'number' ||
      overlay.width !== overlay.height || overlay.width <= 0 || overlay.width > .5) {
      throw new Error('This SudokuPad export has an unsupported colored pair clue.')
    }
    const pair = overlayPair(overlay.center, size)
    if (sun) ratios.push(pair)
    else totals.push({ type: 'adjacent-total', cells: pair, sum: 5 })
  }
  if (hasSun !== Boolean(ratios.length) || hasRocks !== Boolean(totals.length)) {
    throw new Error('The SudokuPad colored pair clues are missing.')
  }
  const rules: SizedConstraintRule[] = ratios.length ? [{ type: 'kropki', ratioTwo: { pairs: ratios } }] : []
  return { rules: [...rules, ...totals], unused }
}

function sudokuPadWhispersMinimum(color: string, statements: readonly { family: string; minimum: number }[]) {
  const normalized = color.toLowerCase()
  if (/^#ffa600(?:ff)?$/.test(normalized)) return statements.find(statement => statement.family === 'Dutch')?.minimum ?? 2
  if (/^#67f067(?:ff)?$/.test(normalized)) return statements.find(statement => statement.family === 'German')?.minimum ?? 3
  if (/^#bbee9f(?:ff)?$/.test(normalized)) return statements.find(statement => statement.family === 'German')?.minimum
  return undefined
}

function readArrowCircles(overlays: unknown[]) {
  return overlays.flatMap((overlay, index) => {
    const backgroundColor = record(overlay) && typeof overlay.backgroundColor === 'string'
      ? overlay.backgroundColor.toLowerCase() : ''
    const isVisibleWhite = /^#(?:fff|ffffff|ffffffff)$/.test(backgroundColor) ||
      /^#fff[0-9a-f]$/.test(backgroundColor) && !backgroundColor.endsWith('0') ||
      /^#ffffff[0-9a-f]{2}$/.test(backgroundColor) && !backgroundColor.endsWith('00')
    if (!record(overlay) || Object.keys(overlay).some(key =>
      !['center', 'width', 'height', 'thickness', 'angle', 'rounded', 'backgroundColor', 'borderColor', 'stroke'].includes(key)) ||
      overlay.stroke !== undefined && overlay.stroke !== 'none' ||
      !isPoint(overlay.center) || !overlay.center.every(coordinate => Number.isInteger(coordinate - .5)) ||
      overlay.rounded !== true || typeof overlay.width !== 'number' || overlay.width !== overlay.height ||
      overlay.width <= 0 || overlay.width > 1 || typeof overlay.borderColor !== 'string' ||
      !isVisibleWhite) return []
    return [{ center: overlay.center, radius: overlay.width / 2, color: overlay.borderColor.toLowerCase(), index }]
  })
}

function readProductSumSquares(overlays: unknown[], size: number, lineColors: ReadonlySet<string>) {
  const fail = (): never => { throw new Error('The SudokuPad Product-Sum squares are missing or unsupported.') }
  const squares: { center: [number, number]; color: string; index: number }[] = []
  for (const [index, overlay] of overlays.entries()) {
    if (!record(overlay) || overlay.rounded === true || typeof overlay.borderColor !== 'string' ||
      !lineColors.has(overlay.borderColor.toLowerCase())) continue
    if (Object.keys(overlay).some(key => !['center', 'width', 'height', 'thickness', 'angle', 'rounded', 'backgroundColor', 'borderColor', 'stroke'].includes(key)) ||
      !Array.isArray(overlay.center) || overlay.center.length !== 2 ||
      !overlay.center.every(value => typeof value === 'number' && Number.isFinite(value)) ||
      overlay.width !== .85 || overlay.height !== .85 || overlay.thickness !== 3.2 || overlay.angle !== 0 ||
      overlay.rounded !== undefined && overlay.rounded !== false ||
      !['#fff', '#ffffff', '#ffffffff'].includes(String(overlay.backgroundColor).toLowerCase()) ||
      overlay.stroke !== undefined && overlay.stroke !== 'none') return fail()
    try {
      boardCell(overlay.center, size, .5)
    } catch { return fail() }
    squares.push({ center: overlay.center as [number, number], color: overlay.borderColor.toLowerCase(), index })
  }
  if (!squares.length || new Set(squares.map(square => `${square.color}:${boardCell(square.center, size, .5)}`)).size !== squares.length) return fail()
  return squares
}

export function readSudokuPadArrowGeometry(arrows: unknown, overlays: unknown[], size: number, maxShaftLength = size) {
  if (!Array.isArray(arrows) || arrows.length === 0 || arrows.length > 128) {
    throw new Error('This SudokuPad export has invalid arrows.')
  }
  const bulbs = readArrowCircles(overlays)
  const used = new Set<number>()
  const paths = arrows.map((arrow: unknown) => {
    if (!record(arrow) || Object.keys(arrow).some(key => !['wayPoints', 'headLength', 'color', 'thickness'].includes(key)) ||
      !Array.isArray(arrow.wayPoints) || arrow.wayPoints.length < 2 || !arrow.wayPoints.every(isPoint) ||
      typeof arrow.color !== 'string' || typeof arrow.thickness !== 'number' || arrow.thickness <= 0 ||
      typeof arrow.headLength !== 'number' || arrow.headLength <= 0) {
      throw new Error('This SudokuPad export has an unsupported arrow.')
    }
    const [start, ...shaft] = arrow.wayPoints
    const color = arrow.color.toLowerCase()
    const nearby = bulbs.filter(bulb =>
      Math.hypot(start[0] - bulb.center[0], start[1] - bulb.center[1]) <= bulb.radius + .035)
    const matchingByColor = nearby.filter(bulb => bulb.color === color)
    const matching = matchingByColor.length ? matchingByColor : nearby
    const matchingCenters = new Set(matching.map(bulb => `${bulb.center[0]}:${bulb.center[1]}`))
    if (matching.length === 0 || matchingCenters.size !== 1) {
      throw new Error('Each SudokuPad arrow must start in exactly one matching bulb.')
    }
    // SudokuPad can export two circle overlays at one cell when an Arrow and
    // a Double Arrow share that circle. Consume one overlay for this Arrow.
    const [bulb] = matching
    const row = shaft[0][0] - bulb.center[0], column = shaft[0][1] - bulb.center[1]
    const length = Math.hypot(row, column)
    const startRow = start[0] - bulb.center[0], startColumn = start[1] - bulb.center[1]
    const along = (startRow * row + startColumn * column) / length
    const across = (startRow * column - startColumn * row) / length
    if (!length || along < -.035 || along > length || Math.abs(across) > .035) {
      throw new Error('A SudokuPad arrow shaft does not align with its bulb.')
    }
    used.add(bulb.index)
    const [circle, ...cells] = readPath([bulb.center, ...shaft], size, maxShaftLength + 1)
    return { circle, cells }
  })
  return { paths, unused: overlays.filter((_, index) => !used.has(index)) }
}

/** Import SudokuPad arrows whose rounded pill spans two or three ordered cells. */
function readSudokuPadPillArrowCapsules(overlays: unknown[], size: number, expectedShortSide = .9, expectedLongInset = .1) {
  const expectedDimensions: [number, number][] = [[expectedShortSide, expectedLongInset]]
  if (expectedShortSide === .9 && expectedLongInset === .1) expectedDimensions.push([.83, .17])
  return overlays.flatMap((overlay, index) => {
    if (!record(overlay) || overlay.rounded !== true || typeof overlay.width !== 'number' ||
      typeof overlay.height !== 'number' || overlay.width === overlay.height) return []
    const allowed = ['center', 'width', 'height', 'angle', 'rounded', 'backgroundColor', 'borderColor', 'borderSize', 'thickness', 'color', 'stroke', 'fs', 'text']
    if (Object.keys(overlay).some(key => !allowed.includes(key)) || !isPoint(overlay.center) ||
      !overlay.center.every(coordinate => coordinate >= .5 && coordinate <= size - .5) ||
      typeof overlay.borderColor !== 'string' || overlay.angle !== undefined &&
        (typeof overlay.angle !== 'number' || !Number.isFinite(overlay.angle)) ||
      overlay.text !== undefined && overlay.text !== '' ||
      overlay.fs !== undefined && (typeof overlay.fs !== 'number' || !Number.isFinite(overlay.fs) || overlay.fs <= 0 || overlay.fs > 256)) {
      throw new Error('This SudokuPad export has an unsupported Pill Arrow capsule.')
    }
    const angle = ((Number(overlay.angle ?? 0) % 180) + 180) % 180
    const rotated = Math.abs(angle - 90) < .01
    if (Math.abs(angle) > .01 && !rotated) throw new Error('This SudokuPad export has an unsupported Pill Arrow angle.')
    const horizontal = (overlay.width > overlay.height) !== rotated
    const longSide = horizontal ? (rotated ? overlay.height : overlay.width) : (rotated ? overlay.width : overlay.height)
    const shortSide = horizontal ? (rotated ? overlay.width : overlay.height) : (rotated ? overlay.height : overlay.width)
    const matchedDimensions = expectedDimensions.find(([expectedShort, expectedInset]) => {
      const length = Math.round(longSide + expectedInset)
      return (length === 2 || length === 3) && Math.abs(longSide - (length - expectedInset)) <= .06 &&
        Math.abs(shortSide - expectedShort) <= .06
    })
    if (!matchedDimensions) {
      throw new Error('This SudokuPad export has an unsupported Pill Arrow capsule size.')
    }
    const length = Math.round(longSide + matchedDimensions[1])
    const [row, column] = overlay.center
    const alignedAxis = (coordinate: number) => Number.isInteger(coordinate - (length % 2 ? .5 : 0))
    if (horizontal && (!Number.isInteger(row - .5) || !alignedAxis(column)) ||
      !horizontal && (!Number.isInteger(column - .5) || !alignedAxis(row))) {
      throw new Error('This SudokuPad Pill Arrow capsule does not align with the grid.')
    }
    const cells = horizontal
      ? Array.from({ length }, (_, step) => Math.floor(row) * size + Math.round(column - .5 - (length - 1) / 2) + step)
      : Array.from({ length }, (_, step) => (Math.round(row - .5 - (length - 1) / 2) + step) * size + Math.floor(column))
    if (cells.some(cell => cell < 0 || cell >= size ** 2 ||
      horizontal && Math.floor(cell / size) !== Math.floor(row) || !horizontal && cell % size !== Math.floor(column))) {
      throw new Error('This SudokuPad Pill Arrow capsule crosses the grid edge.')
    }
    return [{ index, cells, color: overlay.borderColor.toLowerCase() }]
  })
}

export function readSudokuPadPillArrowGeometry(arrows: unknown, overlays: unknown[], size: number) {
  if (!Array.isArray(arrows) || !arrows.length || arrows.length > 128 || !Array.isArray(overlays) || overlays.length > 256) {
    throw new Error('This SudokuPad Pill Arrow is missing its pill or shaft.')
  }
  const capsules = readSudokuPadPillArrowCapsules(overlays, size)
  if (!capsules.length) throw new Error('This SudokuPad Pill Arrow is missing its capsule.')
  const usedCapsules = new Set<number>()
  const pathCells = new Set<number>()
  const paths = arrows.map(arrow => {
    if (!record(arrow) || Object.keys(arrow).some(key => !['wayPoints', 'headLength', 'color', 'thickness'].includes(key)) ||
      !Array.isArray(arrow.wayPoints) || arrow.wayPoints.length < 2 || !arrow.wayPoints.every(isPoint) ||
      typeof arrow.color !== 'string' || typeof arrow.thickness !== 'number' || arrow.thickness <= 0 ||
      typeof arrow.headLength !== 'number' || arrow.headLength <= 0) {
      throw new Error('This SudokuPad export has an unsupported Pill Arrow shaft.')
    }
    const [start, ...shaft] = arrow.wayPoints as [number, number][]
    const arrowColor = (arrow.color as string).toLowerCase()
    const matches = capsules.flatMap(capsule => {
      if (usedCapsules.has(capsule.index) || capsule.color !== arrowColor) return []
      const closest = capsule.cells.map(cell => ({ cell, distance: Math.hypot(
        start[0] - Math.floor(cell / size) - .5, start[1] - cell % size - .5,
      ) })).sort((left, right) => left.distance - right.distance)[0]
      return closest.distance <= .48 ? [{ capsule, closest }] : []
    }).sort((left, right) => left.closest.distance - right.closest.distance)
    if (!matches.length || matches[1]?.closest.distance === matches[0].closest.distance) {
      throw new Error('Each SudokuPad Pill Arrow must begin at one matching capsule.')
    }
    const { capsule, closest } = matches[0]
    const row = Math.floor(closest.cell / size), column = closest.cell % size
    const expanded = readPath([[row + .5, column + .5], ...shaft], size, size ** 2)
    const cells = expanded.slice(1)
    if (!cells.length || new Set(expanded).size !== expanded.length ||
      cells.some(cell => capsule.cells.includes(cell) || pathCells.has(cell))) {
      throw new Error('This SudokuPad Pill Arrow has an invalid or overlapping shaft.')
    }
    const attachIndex = capsule.cells.indexOf(closest.cell)
    const fromHundreds = capsule.cells.length === 3 && attachIndex === 0
    const fromTens = attachIndex === capsule.cells.length - 2
    usedCapsules.add(capsule.index)
    cells.forEach(cell => pathCells.add(cell))
    return { type: 'pill-arrow' as const, pill: capsule.cells as [number, number] | [number, number, number], cells,
      ...(fromHundreds && { fromHundreds: true }), ...(!fromHundreds && fromTens && { fromTens: true }) }
  })
  if (usedCapsules.size !== capsules.length) throw new Error('A SudokuPad Pill Arrow capsule is missing its shaft.')
  const used = new Set(capsules.map(capsule => capsule.index))
  return { paths, unused: overlays.filter((_, index) => !used.has(index)) }
}

/** Import a pill arrow whose shaft also forms one German Whispers line. */
export function readSudokuPadWhisperPillArrowGeometry(lines: unknown, arrows: unknown, underlays: unknown, size: number) {
  if (!Array.isArray(lines) || lines.length !== 2 || !Array.isArray(underlays) || underlays.length !== 1 ||
    !Array.isArray(arrows) || arrows.length !== 1) {
    throw new Error('This SudokuPad German Whisper Arrow has incomplete geometry.')
  }
  const oval = underlays[0]
  if (!record(oval) || Object.keys(oval).some(key =>
    !['center', 'width', 'height', 'thickness', 'angle', 'rounded', 'backgroundColor', 'borderColor'].includes(key)) ||
    typeof oval.backgroundColor !== 'string' || !['#fff', '#ffffff', '#ffffffff'].includes(oval.backgroundColor.toLowerCase()) ||
    typeof oval.borderColor !== 'string' || !['#000', '#000000', '#000000ff'].includes(oval.borderColor.toLowerCase())) {
    throw new Error('This SudokuPad German Whisper Arrow has an unsupported oval.')
  }
  const capsules = readSudokuPadPillArrowCapsules(underlays, size, .82, .18)
  if (capsules.length !== 1 || capsules[0].cells.length !== 3) {
    throw new Error('This SudokuPad German Whisper Arrow needs one three-cell oval.')
  }
  const linePaths = lines.filter((line): line is Record<string, unknown> =>
    record(line) && Array.isArray(line.wayPoints))
  const shaftLines = linePaths.filter(line => (line.wayPoints as unknown[]).length > 2)
  const connectors = linePaths.filter(line => (line.wayPoints as unknown[]).length === 2)
  const lineColor = '#67f067ff'
  const supportedLine = (line: unknown) => record(line) &&
    Object.keys(line).every(key => ['wayPoints', 'color', 'thickness'].includes(key)) &&
    line.color === lineColor && typeof line.thickness === 'number' && line.thickness > 0
  if (linePaths.length !== 2 || shaftLines.length !== 1 || connectors.length !== 1 ||
    linePaths.some(line => !supportedLine(line))) {
    throw new Error('This SudokuPad German Whisper Arrow has unsupported line artwork.')
  }
  const line = shaftLines[0]
  const shaft = readPath(line.wayPoints, size, size ** 2)
  if (shaft.length < 2 || new Set(shaft).size !== shaft.length ||
    shaft.some(cell => capsules[0].cells.includes(cell))) {
    throw new Error('This SudokuPad German Whisper Arrow has an invalid shaft.')
  }
  const adjacent = (first: number, second: number) =>
    Math.abs(Math.floor(first / size) - Math.floor(second / size)) + Math.abs(first % size - second % size) === 1
  const attachmentIndexes = capsules[0].cells.flatMap((cell, index) => adjacent(cell, shaft[0]) ? [index] : [])
  if (attachmentIndexes.length !== 1) throw new Error('This SudokuPad German Whisper Arrow does not attach to its oval.')

  const connector = connectors[0]
  const connectorPoints = connector.wayPoints as [number, number][]
  const firstPoint = (line.wayPoints as [number, number][])[0]
  const connectorEnd = connectorPoints[1]
  const attachedCell = capsules[0].cells[attachmentIndexes[0]]
  const attachCenter: [number, number] = [Math.floor(attachedCell / size) + .5, attachedCell % size + .5]
  const shaftStart: [number, number] = [Math.floor(shaft[0] / size) + .5, shaft[0] % size + .5]
  const toPill = [attachCenter[0] - shaftStart[0], attachCenter[1] - shaftStart[1]]
  const connectorVector = [connectorEnd[0] - shaftStart[0], connectorEnd[1] - shaftStart[1]]
  const distanceSquared = toPill[0] ** 2 + toPill[1] ** 2
  const distanceAlong = (connectorVector[0] * toPill[0] + connectorVector[1] * toPill[1]) / distanceSquared
  const distanceAcross = Math.abs(connectorVector[0] * toPill[1] - connectorVector[1] * toPill[0])
  if (Math.abs(connectorPoints[0][0] - firstPoint[0]) > .001 || Math.abs(connectorPoints[0][1] - firstPoint[1]) > .001 ||
    !Number.isFinite(distanceAlong) || distanceAlong <= 0 || distanceAlong >= 1 || distanceAcross > .001) {
    throw new Error('This SudokuPad German Whisper Arrow has an invalid oval connector.')
  }

  const arrow = arrows[0]
  if (!record(arrow) || Object.keys(arrow).some(key => !['wayPoints', 'headLength', 'color', 'thickness'].includes(key)) ||
    !Array.isArray(arrow.wayPoints) || arrow.wayPoints.length !== 2 || !arrow.wayPoints.every(isPoint) ||
    arrow.color !== lineColor || typeof arrow.headLength !== 'number' || arrow.headLength <= 0 ||
    typeof arrow.thickness !== 'number' || arrow.thickness <= 0) {
    throw new Error('This SudokuPad German Whisper Arrow has an unsupported arrowhead.')
  }
  const [headBase, headTip] = arrow.wayPoints as [number, number][]
  const lastCell = shaft.at(-1)!
  const lastCenter: [number, number] = [Math.floor(lastCell / size) + .5, lastCell % size + .5]
  const insideLastCell = ([row, column]: [number, number]) =>
    Math.floor(row) === Math.floor(lastCell / size) && Math.floor(column) === lastCell % size
  const lastLinePoints = line.wayPoints as [number, number][]
  const finalSegment = [lastLinePoints.at(-1)![0] - lastLinePoints.at(-2)![0],
    lastLinePoints.at(-1)![1] - lastLinePoints.at(-2)![1]]
  const arrowSegment = [headTip[0] - headBase[0], headTip[1] - headBase[1]]
  if (!insideLastCell(headBase) || !insideLastCell(headTip) ||
    Math.abs(lastCenter[0] - lastLinePoints.at(-1)![0]) > .001 || Math.abs(lastCenter[1] - lastLinePoints.at(-1)![1]) > .001 ||
    Math.abs(finalSegment[0] * arrowSegment[1] - finalSegment[1] * arrowSegment[0]) > .001 ||
    finalSegment[0] * arrowSegment[0] + finalSegment[1] * arrowSegment[1] <= 0) {
    throw new Error('This SudokuPad German Whisper Arrow has an invalid arrow direction.')
  }
  const pill = capsules[0].cells as [number, number, number]
  const attachmentIndex = attachmentIndexes[0]
  return {
    line,
    rule: { type: 'pill-arrow' as const, pill, cells: shaft,
      ...(attachmentIndex === 0 && { fromHundreds: true }),
      ...(attachmentIndex === 1 && { fromTens: true }) },
  }
}

/** Import a source that mixes rounded pill heads with single-cell arrow bulbs. */
export function readSudokuPadMixedArrowGeometry(arrows: unknown, overlays: unknown[], size: number,
  oneArrowPerCircle = false) {
  if (!Array.isArray(arrows) || !arrows.length || arrows.length > 128 || !Array.isArray(overlays) || overlays.length > 256) {
    throw new Error('This SudokuPad export has invalid mixed arrows.')
  }
  const capsules = readSudokuPadPillArrowCapsules(overlays, size)
  const capsuleIndexes = new Set(capsules.map(capsule => capsule.index))
  const pillOverlays = overlays.filter((_, index) => capsuleIndexes.has(index))
  const circleOverlays = overlays.filter((_, index) => !capsuleIndexes.has(index))
  const circles = readArrowCircles(circleOverlays)
  const pillArrows: { index: number; arrow: unknown }[] = []
  const circleArrows: { index: number; arrow: unknown }[] = []

  arrows.forEach((arrow, index) => {
    if (!record(arrow) || !Array.isArray(arrow.wayPoints) || arrow.wayPoints.length < 2 ||
      !isPoint(arrow.wayPoints[0]) || typeof arrow.color !== 'string') {
      throw new Error('This SudokuPad export has an unsupported mixed arrow.')
    }
    const start = arrow.wayPoints[0]
    const color = arrow.color.toLowerCase()
    const pillMatches = capsules.filter(capsule => capsule.color === color && capsule.cells.some(cell =>
      Math.hypot(start[0] - Math.floor(cell / size) - .5, start[1] - cell % size - .5) <= .48))
    const nearbyCircles = circles.filter(circle =>
      Math.hypot(start[0] - circle.center[0], start[1] - circle.center[1]) <= circle.radius + .035)
    const matchingCircles = nearbyCircles.filter(circle => circle.color === color)
    const circleMatches = matchingCircles.length ? matchingCircles : nearbyCircles
    if (pillMatches.length && circleMatches.length) {
      throw new Error('This SudokuPad arrow has more than one possible bulb.')
    }
    if (pillMatches.length === 1) pillArrows.push({ index, arrow })
    else if (circleMatches.length === 1) circleArrows.push({ index, arrow })
    else throw new Error('Each SudokuPad arrow must start at exactly one matching bulb.')
  })
  if (!pillArrows.length || !circleArrows.length) throw new Error('This SudokuPad export does not mix pill and circle arrows.')

  const pillParsed = readSudokuPadPillArrowGeometry(pillArrows.map(item => item.arrow), pillOverlays, size)
  const circleParsed = readSudokuPadArrowGeometry(circleArrows.map(item => item.arrow), circleOverlays, size)
  if (oneArrowPerCircle) {
    const circleCells = circleParsed.paths.map(path => path.circle)
    if (circleCells.length !== circles.length || new Set(circleCells).size !== circleCells.length) {
      throw new Error('Each SudokuPad arrow circle must have exactly one outgoing arrow.')
    }
  }

  const paths = new Map<number, { type: 'pill-arrow'; pill: readonly [number, number] | readonly [number, number, number];
    cells: number[]; fromTens?: boolean; fromHundreds?: boolean } | { type: 'arrow'; circle: number; cells: number[] }>()
  pillArrows.forEach((item, index) => paths.set(item.index, pillParsed.paths[index]))
  circleArrows.forEach((item, index) => paths.set(item.index, { type: 'arrow', ...circleParsed.paths[index] }))
  const unusedCircleOverlays = new Set(circleParsed.unused)
  return {
    paths: arrows.map((_, index) => paths.get(index)!),
    unused: overlays.filter((overlay, index) => !capsuleIndexes.has(index) && unusedCircleOverlays.has(overlay)),
  }
}

function readArrows(arrows: unknown, overlays: unknown[], size: number, maxShaftLength = size) {
  const parsed = readSudokuPadArrowGeometry(arrows, overlays, size, maxShaftLength)
  const rules = parsed.paths.map(({ circle, cells }): SizedConstraintRule => ({ type: 'arrow', circle, cells }))
  return { rules, unused: parsed.unused }
}

function isStraightArrow(rule: SizedConstraintRule, size: number) {
  if (rule.type !== 'arrow') return false
  const path = [rule.circle, ...rule.cells]
  const first = path[1]
  const horizontal = Math.floor(path[0] / size) === Math.floor(first / size)
  const vertical = path[0] % size === first % size
  if (horizontal === vertical) return false
  const step = horizontal ? Math.sign(first - path[0]) : Math.sign(first - path[0]) * size
  return path.every((cell, index) => cell === path[0] + step * index)
}

/** Import the reviewed padded Penpa exports for the 4×4 X-Sum Twins puzzles. */
export function readSudokuPadXSumDots(data: Record<string, unknown>) {
  const fields = ['id', 'settings', 'cellSize', 'cells', 'regions', 'lines', 'underlays', 'overlays', 'metadata', 'cages']
  const { id, settings, cellSize, cells, regions, lines, underlays, overlays, metadata, cages } = data
  if (Object.keys(data).some(key => !fields.includes(key)) || typeof id !== 'string' || !id ||
    !record(settings) || Object.keys(settings).length !== 0 ||
    cellSize !== undefined && (typeof cellSize !== 'number' || !Number.isFinite(cellSize) || cellSize <= 0) ||
    !record(metadata) || Object.keys(metadata).some(key => !['title', 'author', 'rules', 'solution'].includes(key)) ||
    !Array.isArray(cages)) {
    throw new Error('This SudokuPad X-Sum export contains unsupported fields.')
  }
  const sourceMetadata: Record<string, unknown> = { ...metadata }
  for (const cage of cages) {
    if (!record(cage) || Object.keys(cage).some(key => key !== 'value') || typeof cage.value !== 'string') {
      throw new Error('This SudokuPad X-Sum export contains an unsupported cage.')
    }
    const match = /^(title|author|rules|solution): ([\s\S]*)$/.exec(cage.value)
    if (!match || sourceMetadata[match[1]] !== undefined && sourceMetadata[match[1]] !== match[2]) {
      throw new Error('This SudokuPad X-Sum export contains unsupported metadata.')
    }
    sourceMetadata[match[1]] = match[2]
  }
  const rulesText = typeof sourceMetadata.rules === 'string'
    ? sourceMetadata.rules.trim().split(/\n\s*\n/).map(clause => clause.replace(/\s+/g, ' ')) : []
  const dotRule = /^Numbers separated by a (white|black) dot (?:are consecutive|have a ratio of 1:2)\. Not all possible dots are necessarily given\.$/i.exec(rulesText[2] ?? '')
  if (rulesText.length !== 3 ||
    !/^Normal 4\s*[x×]\s*4 sudoku rules apply: in the 4\s*[x×]\s*4 grid, place the digits 1-4 once each in every row, column, and box\.$/i.test(rulesText[0]) ||
    !/^X-Sums: numbers outside the grid indicate the sum of the first N digits in that row or column seen from the direction of the clue, where N is the first digit seen by the clue\.$/i.test(rulesText[1]) ||
    !dotRule || (dotRule[1].toLowerCase() === 'white') !== /are consecutive/i.test(rulesText[2])) {
    throw new Error('This SudokuPad X-Sum export has unsupported or incomplete rules.')
  }
  const relation = dotRule[1].toLowerCase() === 'white' ? 'consecutive' : 'ratio'
  if (!Array.isArray(cells) || cells.length !== 5 || cells.some(row => !Array.isArray(row) || row.length !== 5)) {
    throw new Error('This SudokuPad X-Sum export needs its blank padded 5 × 5 grid.')
  }
  const givens: string[] = []
  for (let row = 0; row < 5; row++) for (let column = 0; column < 5; column++) {
    const cell = cells[row][column]
    if (!record(cell) || Object.keys(cell).some(key => key !== 'value') ||
      cell.value !== undefined && (!Number.isInteger(cell.value) || Number(cell.value) < 1 || Number(cell.value) > 4) ||
      (row === 0 || column === 0) && cell.value !== undefined) {
      throw new Error('This SudokuPad X-Sum export must keep its outside cells blank.')
    }
    if (row > 0 && column > 0) givens.push(String(cell.value ?? 0))
  }
  if (!Array.isArray(regions) || regions.length !== 4 || regions.some(region => !Array.isArray(region) || region.length !== 4)) {
    throw new Error('This SudokuPad X-Sum export needs four 2 × 2 boxes inside its padded grid.')
  }
  const boxes = (regions as unknown[][]).map(region => region.map((coordinates: unknown) => boardCell(coordinates, 4, 1)))
  const expectedBoxes: number[][] = Array.from({ length: 4 }, (_, box) => {
    const row = Math.floor(box / 2) * 2 + 1, column = box % 2 * 2 + 1
    return [row * 4 + column - 5, row * 4 + column - 4, (row + 1) * 4 + column - 5, (row + 1) * 4 + column - 4]
  })
  if (boxes.some((box, index) => box.slice().sort((a, b) => a - b).join(',') !== expectedBoxes[index].sort((a, b) => a - b).join(','))) {
    throw new Error('This SudokuPad X-Sum export has unsupported 2 × 2 box geometry.')
  }

  const point = (value: unknown): value is [number, number] =>
    Array.isArray(value) && value.length === 2 && value.every(coordinate => typeof coordinate === 'number' && Number.isFinite(coordinate))
  const samePoint = (a: readonly number[], b: readonly number[]) => a[0] === b[0] && a[1] === b[1]
  const midpoint = (a: readonly number[], b: readonly number[]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
  const clueMarkers: { end: Exclude<SizedSumEnd, number>; center: [number, number]; firstCell: number; firstCenter: [number, number] }[] = []
  const decorative: { target: string; color: string; thickness: number; wayPoints: [number, number][] }[] = []
  if (!Array.isArray(lines) || lines.length !== 11) throw new Error('This SudokuPad X-Sum export has incomplete clue lines.')
  for (const line of lines) {
    if (!record(line) || Object.keys(line).some(key => !['target', 'wayPoints', 'color', 'thickness'].includes(key)) ||
      !Array.isArray(line.wayPoints) || !line.wayPoints.every(point) || typeof line.target !== 'string' ||
      typeof line.color !== 'string' || typeof line.thickness !== 'number' || !Number.isFinite(line.thickness) || line.thickness <= 0) {
      throw new Error('This SudokuPad X-Sum export has an unsupported line marking.')
    }
    const points = line.wayPoints as [number, number][]
    if (line.target === 'overlay' && line.color.toLowerCase() === '#000000' && line.thickness === 1.7 && points.length === 2) {
      const [[r0, c0], [r1, c1]] = points
      if (r0 === 0 && r1 === 1 && c0 === c1 && c0 >= 2 && c0 <= 4) {
        const index = c0 - 1
        clueMarkers.push({ end: { direction: 'south', index }, center: [0.5, c0 + 0.5],
          firstCell: index, firstCenter: [1.5, c0 + 0.5] })
        continue
      }
      if (c0 === 0 && c1 === 1 && r0 === r1 && r0 >= 2 && r0 <= 4) {
        const index = r0 - 1
        clueMarkers.push({ end: { direction: 'east', index }, center: [r0 + 0.5, 0.5],
          firstCell: index * 4, firstCenter: [r0 + 0.5, 1.5] })
        continue
      }
    }
    decorative.push({ target: line.target, color: line.color, thickness: line.thickness, wayPoints: points })
  }
  const markerKeys = clueMarkers.map(({ end }) => `${end.direction}:${end.index}`)
  const expectedMarkers = ['south:1', 'south:2', 'south:3', 'east:1', 'east:2', 'east:3']
  if (markerKeys.length !== 6 || markerKeys.slice().sort().join(',') !== expectedMarkers.sort().join(',')) {
    throw new Error('This SudokuPad X-Sum export has missing or duplicated outside clues.')
  }
  // Only recognize the five non-rule lines present in this published drawing.
  if (decorative.length !== 5 || decorative.filter(line => line.target === 'overlay' && line.color.toLowerCase() === '#000000' &&
    line.thickness === 1.7 && line.wayPoints.length === 7).length !== 1 ||
    decorative.filter(line => line.target === 'cell-grids' && line.color.toLowerCase() === '#ffffff' && line.thickness === 4).length !== 1 ||
    decorative.filter(line => line.target === 'cell-grids' && line.color.toLowerCase() === '#000000' && line.thickness === 7.2).length !== 3) {
    throw new Error('This SudokuPad X-Sum export has unsupported line artwork.')
  }
  if (!Array.isArray(underlays) || underlays.length !== 1 || !record(underlays[0]) ||
    Object.keys(underlays[0]).some(key => !['class', 'backgroundColor', 'center', 'width', 'height'].includes(key)) ||
    underlays[0].class !== 'board-position' || underlays[0].backgroundColor !== '#FFFFFF00' ||
    !samePoint(underlays[0].center as number[], [2.5, 2.5]) || underlays[0].width !== 5 || underlays[0].height !== 5) {
    throw new Error('This SudokuPad X-Sum export has unsupported board artwork.')
  }
  if (!Array.isArray(overlays) || overlays.length !== 2) throw new Error('This SudokuPad X-Sum export needs both dots.')
  const dots = overlays.map(overlay => {
    if (!record(overlay) || Object.keys(overlay).some(key => !['borderSize', 'borderColor', 'backgroundColor', 'rounded', 'center', 'width', 'height'].includes(key)) ||
      overlay.backgroundColor !== (relation === 'consecutive' ? '#FFFFFF' : '#000000') || overlay.rounded !== 1 ||
      (relation === 'consecutive' ? overlay.borderSize !== 1.7 || overlay.borderColor !== '#000000'
        : overlay.borderSize !== undefined || overlay.borderColor !== undefined) ||
      overlay.width !== 0.286 || overlay.height !== 0.286 || !point(overlay.center)) {
      throw new Error('This SudokuPad X-Sum export has an unsupported dot.')
    }
    return overlay.center
  })
  const rules: SizedConstraintRule[] = []
  for (const dot of dots) {
    const possibilities: [SizedSumEnd, SizedSumEnd][] = []
    for (let left = 0; left < clueMarkers.length; left++) for (let right = left + 1; right < clueMarkers.length; right++) {
      const a = clueMarkers[left], b = clueMarkers[right]
      if (a.end.direction === b.end.direction && Math.abs(a.end.index - b.end.index) === 1 &&
        samePoint(midpoint(a.center, b.center), dot)) possibilities.push([a.end, b.end])
    }
    for (const clue of clueMarkers) if (samePoint(midpoint(clue.center, clue.firstCenter), dot)) {
      possibilities.push([clue.end, clue.firstCell])
    }
    if (possibilities.length !== 1) throw new Error('A SudokuPad dot does not identify exactly one X-Sum relation.')
    rules.push({ type: 'x-sum-dot', ends: possibilities[0], relation })
  }
  const solutionText = sourceMetadata.solution
  if (typeof sourceMetadata.title !== 'string' || typeof sourceMetadata.author !== 'string' || typeof solutionText !== 'string' || solutionText.length !== 25) {
    throw new Error('This SudokuPad X-Sum export has invalid source metadata.')
  }
  const solution = Array.from({ length: 4 }, (_, row) => Array.from({ length: 4 }, (_, column) => solutionText[(row + 1) * 5 + column + 1]).join('')).join('')
  if (!isGridText(solution, MINI_GRID) || solution.includes('0') ||
    Array.from({ length: 5 }, (_, row) => Array.from({ length: 5 }, (_, column) => solutionText[row * 5 + column]))
      .some((line, row) => line.some((digit, column) => (row === 0 || column === 0) && digit !== '.'))) {
    throw new Error('This SudokuPad X-Sum export has an invalid padded solution.')
  }
  if (!isSizedRuleList(rules, MINI_GRID)) throw new Error('This SudokuPad X-Sum export has invalid dot constraints.')
  return { givens: givens.join(''), grid: MINI_GRID, sizedRules: rules,
    title: sourceMetadata.title.trim().slice(0, 72), sizedAuthor: sourceMetadata.author.trim().slice(0, 72),
    authoredSolution: solution, authoredSolutionOnly: true as const }
}

function readDetachedRegionsOfSeven(data: Record<string, unknown>): ImportResult | undefined {
  const metadata = record(data.metadata) ? data.metadata : undefined
  if (metadata?.title !== 'Detached Regions of Seven') return
  const expectedRules = 'Place the digits 0-6 once in every row, column, and seven-cell region. Only one marked region has seven orthoganally connected cells. The six remaining regions are split into two orthogonally connected groups of cells (a 2 cell group paired with 5 cell group etc). Digits in a cage may repeat, and sum to 5. X: Orthogonally adjacent pairs of cells that sum to 10 are marked with an X. Negative constraint: All X clues are given. V: Orthogonally adjacent pairs of cells that sum to 5 are marked with a V, except for pairs of cells that live within the same cage. Negative constraint: All V clues (outside of cages or on cage boundaries) are given.'
  const fields = ['id', 'metadata', 'cages', 'cells', 'regions', 'overlays']
  if (Object.keys(data).some(key => !fields.includes(key)) || typeof data.id !== 'string' || !data.id ||
    Object.keys(metadata).some(key => !['source', 'title', 'author', 'rules', 'solution'].includes(key)) ||
    metadata.author !== 'Md88keys' || typeof metadata.rules !== 'string' || metadata.rules.replace(/\s+/g, ' ').trim() !== expectedRules) {
    throw new Error('This SudokuPad puzzle has unsupported Detached Regions of Seven metadata.')
  }
  const { cells: sourceCells, regions: sourceRegions, cages: sourceCages, overlays } = data
  if (!Array.isArray(sourceCells) || sourceCells.length !== 7 ||
    sourceCells.some(row => !Array.isArray(row) || row.length !== 7 || row.some(cell => !record(cell) || Object.keys(cell).length))) {
    throw new Error('Detached Regions of Seven needs a blank 7 × 7 grid.')
  }
  if (!Array.isArray(sourceRegions) || sourceRegions.length !== 7 ||
    sourceRegions.some(region => !Array.isArray(region) || region.length !== 7)) {
    throw new Error('Detached Regions of Seven needs seven seven-cell regions.')
  }
  const regions = (sourceRegions as unknown[][]).map(region => region.map(cell => boardCell(cell, 7)))
  const grid = { size: 7 as const, regions, notation: 'zero-based' as const }
  if (!isJigsawGrid(grid, true)) throw new Error('Detached Regions of Seven has an invalid region layout.')
  const componentSizes = (region: readonly number[]) => {
    const remaining = new Set(region)
    const sizes: number[] = []
    while (remaining.size) {
      const queue = [remaining.values().next().value as number]
      remaining.delete(queue[0])
      for (let index = 0; index < queue.length; index++) {
        for (const cell of [...remaining]) if (gridCellsShareEdge(queue[index], cell, 7)) {
          remaining.delete(cell)
          queue.push(cell)
        }
      }
      sizes.push(queue.length)
    }
    return sizes.sort((a, b) => a - b)
  }
  const components = regions.map(componentSizes)
  if (components.filter(sizes => sizes.length === 1 && sizes[0] === 7).length !== 1 ||
    components.filter(sizes => sizes.length === 2).length !== 6) {
    throw new Error('Detached Regions of Seven has an unsupported region connection pattern.')
  }
  if (!Array.isArray(sourceCages) || sourceCages.length !== 7) {
    throw new Error('Detached Regions of Seven needs seven sum cages.')
  }
  const used = new Set<number>()
  const cages = sourceCages.map(cage => {
    if (!record(cage) || Object.keys(cage).length !== 1 || !Array.isArray(cage.cells) ||
      cage.cells.length < 1 || cage.cells.length > 7) {
      throw new Error('Detached Regions of Seven has an unsupported sum cage.')
    }
    const cells = cage.cells.map(cell => boardCell(cell, 7))
    if (new Set(cells).size !== cells.length || cells.some(cell => used.has(cell))) {
      throw new Error('Detached Regions of Seven has overlapping sum cages.')
    }
    cells.forEach(cell => used.add(cell))
    return { cells, sum: 5 }
  })
  if (!Array.isArray(overlays) || overlays.length !== 1 || !record(overlays[0]) ||
    Object.keys(overlays[0]).length !== 8 ||
    Object.keys(overlays[0]).some(key => !['center', 'width', 'height', 'stroke', 'text', 'fontSize', 'rounded', 'backgroundColor'].includes(key)) ||
    !Array.isArray(overlays[0].center) || overlays[0].center.length !== 2 ||
    overlays[0].center[0] !== 6.5 || overlays[0].center[1] !== 1 || overlays[0].width !== .35 ||
    overlays[0].height !== .35 || overlays[0].stroke !== '#000000' || overlays[0].text !== 'X' ||
    overlays[0].fontSize !== 14 || overlays[0].rounded !== true || overlays[0].backgroundColor !== '#FFFFFF') {
    throw new Error('Detached Regions of Seven must keep its single X clue.')
  }
  const xPair: [number, number] = [6 * 7, 6 * 7 + 1]
  const exceptionKeys = new Set<string>()
  const except: [number, number][] = []
  for (const cage of cages) for (let first = 0; first < cage.cells.length; first++) {
    for (let second = first + 1; second < cage.cells.length; second++) {
      const a = cage.cells[first], b = cage.cells[second]
      if (!gridCellsShareEdge(a, b, 7)) continue
      const pair: [number, number] = a < b ? [a, b] : [b, a]
      const key = `${pair[0]}:${pair[1]}`
      if (!exceptionKeys.has(key)) {
        exceptionKeys.add(key)
        except.push(pair)
      }
    }
  }
  const rawSolution = metadata.solution
  if (typeof rawSolution !== 'string' || !/^[0-6]{49}$/.test(rawSolution)) {
    throw new Error('Detached Regions of Seven has an invalid authored solution.')
  }
  const values = [...rawSolution].map(Number)
  const hasDigitsOnce = (positions: readonly number[]) => new Set(positions.map(cell => values[cell])).size === 7
  if (Array.from({ length: 7 }, (_, row) => Array.from({ length: 7 }, (_, column) => row * 7 + column)).some(row => !hasDigitsOnce(row)) ||
    Array.from({ length: 7 }, (_, column) => Array.from({ length: 7 }, (_, row) => row * 7 + column)).some(column => !hasDigitsOnce(column)) ||
    regions.some(region => !hasDigitsOnce(region)) || cages.some(cage => cage.cells.reduce((sum, cell) => sum + values[cell], 0) !== cage.sum) ||
    values[xPair[0]] + values[xPair[1]] !== 10) {
    throw new Error('Detached Regions of Seven’s authored solution conflicts with its rules.')
  }
  const exceptSet = new Set(except.map(([a, b]) => a * 49 + b))
  for (let cell = 0; cell < 49; cell++) for (const other of [cell % 7 < 6 ? cell + 1 : -1, cell < 42 ? cell + 7 : -1]) {
    if (other >= 0 && !exceptSet.has(cell * 49 + other) && values[cell] + values[other] === 5) {
      throw new Error('Detached Regions of Seven’s authored solution conflicts with its negative V rule.')
    }
  }
  const rules: SizedConstraintRule[] = [
    { type: 'killer-cages', cages, allowRepeats: true },
    { type: 'xv', ten: { pairs: [xPair], negative: true } },
    { type: 'anti-sum', sum: 5, except },
  ]
  if (!isSizedRuleList(rules, grid)) throw new Error('Detached Regions of Seven has unsupported constraints.')
  return {
    givens: '0'.repeat(49), grid, sizedRules: rules,
    title: 'Detached Regions of Seven', sizedAuthor: 'Md88keys',
    authoredSolution: [...rawSolution].map(digit => String(Number(digit) + 1)).join(''),
    authoredSolutionOnly: true,
  }
}

export function readSizedRuleSudokuPad(data: Record<string, unknown>): ImportResult {
  const detachedRegions = readDetachedRegionsOfSeven(data)
  if (detachedRegions) return detachedRegions
  const doubledClues = readDoubleTheCluesSudokuPad(data)
  if (doubledClues) return doubledClues
  const sharedLittleKiller = readSharedLittleKillerSudokuPad(data)
  if (sharedLittleKiller) {
    const imported = readSizedRuleSudokuPad(sharedLittleKiller.data)
    if (!imported?.sizedRules || !imported.grid) throw new Error('This SudokuPad puzzle has incomplete Little Killer clues.')
    const solution = imported.authoredSolution
    if (solution !== undefined) {
      if (solution.length !== sharedLittleKiller.size ** 2 || !/^[1-9]+$/.test(solution)) {
        throw new Error('The SudokuPad authored solution cannot verify its Little Killer clues.')
      }
      const digits = [...solution].map(Number)
      const sumFor = (cells: readonly number[]) => cells.reduce((sum, cell) => sum + digits[cell]!, 0)
      const unknownTotals = sharedLittleKiller.rays.filter(ray => ray.label === '?').map(ray => sumFor(ray.cells))
      if (new Set(unknownTotals).size !== 1 || sharedLittleKiller.rays.some(ray =>
        ray.sum !== undefined && ray.sum !== sumFor(ray.cells))) {
        throw new Error('The SudokuPad authored solution does not match its Little Killer clues.')
      }
    }
    return {
      ...imported,
      sizedRules: [...imported.sizedRules, ...sharedLittleKiller.rules],
      authoredSolutionOnly: true as const,
    }
  }
  const fields = ['id', 'metadata', 'cages', 'cellSize', 'cells', 'regions', 'lines', 'underlays', 'overlays', 'arrows',
    'foglight', 'triggereffect']
  const { cells, metadata, regions, cages, lines, underlays, overlays, arrows } = data
  if (Object.keys(data).some(key => !fields.includes(key)) ||
    data.cellSize !== undefined && (typeof data.cellSize !== 'number' || !Number.isFinite(data.cellSize) || data.cellSize <= 0) ||
    !record(metadata) || typeof metadata.rules !== 'string' ||
    Object.keys(metadata).some(key => !['source', 'title', 'author', 'rules', 'solution', 'msgcorrect', 'antiking', 'antiknight'].includes(key)) ||
    metadata.antiking !== undefined && typeof metadata.antiking !== 'boolean' ||
    metadata.antiknight !== undefined && typeof metadata.antiknight !== 'boolean') {
    throw new Error('This SudokuPad puzzle contains unsupported rules or markings.')
  }
  if (!Array.isArray(cells) || (cells.length !== 4 && cells.length !== 5 && cells.length !== CLASSIC_GRID.size && !isRectangularSize(cells.length) && !isJigsawSize(cells.length)) ||
    cells.some(row => !Array.isArray(row) || row.length !== cells.length)) {
    throw new Error('This SudokuPad export has an invalid grid.')
  }
  const size = cells.length
  const sourceCages = withoutSudokuPadSolutionAnnotation(cages, metadata.solution)
  const sourceRules = metadata.rules.trim()
  const boxlessBase = /^Place the digits 1\s*[-–]\s*(\d+) once in every row and column\.$/i.exec(sourceRules.split(/\r?\n/)[0])
  const noRegionBase = size === 6 && Array.isArray(regions) && regions.length === 0 && Number(boxlessBase?.[1]) === size
  const zeroBase = /^(?:(?:Normal|Standard) (\d+)\s*[x×]\s*(\d+) sudoku rules apply, using the digits 0\s*[-–]\s*(\d+)\.\s*Place the digits 0\s*[-–]\s*\3 once in every row, column,? and (?:bold\s+outlined\s+)?(\d+)\s*[x×]\s*(\d+) (?:box|region)\.|(\d+)\s*[x×]\s*(\d+) sudoku rules apply\.\s*Place the digits 0\s*[-–]\s*(\d+) once in every row, once in every column, and once in every (\d+)\s*[x×]\s*(\d+) box\.)(?:\s+|$)/i.exec(sourceRules)
  const zeroRows = Number(zeroBase?.[1] ?? zeroBase?.[6])
  const zeroColumns = Number(zeroBase?.[2] ?? zeroBase?.[7])
  const zeroMaximum = Number(zeroBase?.[3] ?? zeroBase?.[8])
  const zeroBoxRows = Number(zeroBase?.[4] ?? zeroBase?.[9])
  const zeroBoxColumns = Number(zeroBase?.[5] ?? zeroBase?.[10])
  const minimum = zeroBase ? 0 : 1
  const givens = cells.flat().map(cell => {
    if (!record(cell) || Object.keys(cell).some(key => key !== 'value') ||
      (cell.value !== undefined && !(Number.isInteger(cell.value) && Number(cell.value) >= minimum && Number(cell.value) < size + minimum))) {
      throw new Error('This SudokuPad export has an unsupported cell clue.')
    }
    return cell.value === undefined ? '0' : positionSymbol(Number(cell.value) + 1 - minimum)
  }).join('')
  if (!Array.isArray(regions) || regions.length !== 0 && regions.length !== size || regions.some(box => !Array.isArray(box) || box.length !== size)) {
    throw new Error('This SudokuPad puzzle needs rectangular boxes.')
  }
  const labels: number[] = Array(size ** 2).fill(-1)
  for (const [index, box] of regions.entries()) {
    for (const coordinates of box) {
      const cell = boardCell(coordinates, size)
      if (labels[cell] !== -1) throw new Error('Two SudokuPad boxes share a cell.')
      labels[cell] = index
    }
  }
  const rulesInput = zeroBase ? sourceRules.slice(zeroBase[0].length) : sourceRules
  const rulesText = sudokuPadRuleClauses(rulesInput)
  const dynamicFogRule = /^Dynamic fog: Correct digits will clear fog in that cell and may clear the fog in other cells too\.$/i
  const dynamicFogCount = rulesText.filter(clause => dynamicFogRule.test(clause)).length
  const hasDynamicFog = dynamicFogCount === 1
  const hasFogData = data.foglight !== undefined || data.triggereffect !== undefined
  if (dynamicFogCount > 1 || hasDynamicFog !== hasFogData || hasFogData &&
    (data.foglight === undefined || data.triggereffect === undefined)) {
    throw new Error('This SudokuPad export has inconsistent dynamic fog rules and data.')
  }
  const sizedFog = hasDynamicFog ? readSudokuPadFog(data.foglight, data.triggereffect, size) : undefined
  const jigsawBase = JIGSAW_BASE.exec(rulesText[0])
  const irregularBase = /^Normal irregular sudoku rules apply\.$/i.test(rulesText[0])
  const irregularSizeBase = /^Normal (\d+)\s*[x×]\s*(\d+) irregular sudoku rules apply\.$/i.exec(rulesText[0])
  const irregularJigsawBase = irregularBase || Boolean(irregularSizeBase && Number(irregularSizeBase[1]) === size && Number(irregularSizeBase[2]) === size)
  const irregularRegions = (size === 6 || size === 8) && labels.every(label => label >= 0) && !rectangularGridFromRegions(size, labels)
  const jigsaw = (irregularJigsawBase || jigsawBase && Number(jigsawBase[2]) === size || irregularRegions) && isJigsawSize(size) && labels.every(label => label >= 0)
    ? { size, regions: regionsFromMembership(labels, size) } : undefined
  const rowRegions = size === 5 && new Set(labels).size === size &&
    labels.every((region, cell) => region === labels[Math.floor(cell / size) * size])
  const classicNineRegions = size === CLASSIC_GRID.size && labels.every(label => label >= 0) && (() => {
    const boxes = new Map<number, number>()
    for (const [cell, region] of labels.entries()) {
      const box = Math.floor(Math.floor(cell / size) / CLASSIC_GRID.boxRows) * CLASSIC_GRID.boxRows +
        Math.floor(cell % size / CLASSIC_GRID.boxColumns)
      const knownBox = boxes.get(region)
      if (knownBox !== undefined && knownBox !== box) return false
      boxes.set(region, box)
    }
    return boxes.size === size && new Set(boxes.values()).size === size
  })()
  const grid = noRegionBase ? SIX_BOXLESS_GRID
    : jigsaw && isJigsawGrid(jigsaw) ? jigsaw
      : rowRegions ? FIVE_BOXLESS_GRID
      : classicNineRegions ? CLASSIC_GRID
        : isRectangularSize(size) ? rectangularGridFromRegions(size, labels, zeroBase ? 'zero-based' : undefined) : matchesRectangularRegions(MINI_GRID, labels) ? MINI_GRID : undefined
  if (!grid) throw new Error('This SudokuPad puzzle needs rectangular boxes.')

  // SudokuPad's generic lines and circles are drawing primitives. The rules
  // text identifies what they mean, and the bulb determines direction.
  const base = /^Normal (\d+)[x×](\d+) sudoku rules apply[.:] Place the digits 1(?:\s+to\s+|\s*[–-]\s*)(\d+)(?: once each)? in every row, column,? and (\d+)[x×](\d+) box\.?$/i.exec(rulesText[0])
  const digitsEveryUnitBase = /^Place each of the digits 1\s*[–-]\s*(\d+) in every row, column and (\d+)[x×](\d+) box without repetition\.$/i.exec(rulesText[0])
  const eachBoxBase = /^Normal (\d+)[x×](\d+) sudoku rules apply\. Place the digits 1\s*[–-]\s*(\d+) in each row, column and (\d+)[x×](\d+) box\.$/i.exec(rulesText[0])
  const eachBoxWithoutDimensionsBase = /^Normal (\d+)[x×](\d+) sudoku rules apply\. Place the digits 1\s*[–-]\s*(\d+) in each row,? column and box\.$/i.exec(rulesText[0])
  const placeEachBoxBase = /^Place 1\s*[–-]\s*(\d+) in each row, column and (\d+)[x×](\d+) box\.$/i.exec(rulesText[0])
  const normalBoxBase = /^Normal (\d+)[x×](\d+) sudoku: Place the digits 1\s*[–-]\s*(\d+) in every row, column, and box\.$/i.exec(rulesText[0])
  const explicitBoxBase = /^Normal sudoku rules apply\. Put the digits 1\s*[–-]\s*(\d+) in every row, column and (\d+)[x×](\d+) box\.$/i.exec(rulesText[0])
  const standardBase = /^Normal sudoku rules apply\.?$/i.test(rulesText[0]) && (
    grid === CLASSIC_GRID || grid === MINI_GRID ||
    isRectangularSize(size) && grid !== undefined && 'boxRows' in grid && 'boxColumns' in grid)
  const sourceClassicBase = /^Rules: Normal Sudoku rules apply\. Put the digits 1 to 9 once each into every row, column and box\.$/i.test(rulesText[0]) &&
    size === 9 && grid === CLASSIC_GRID
  const bareBoxBase = /^Place the digits 1[-–](\d+) once each in every row, column,? and (\d+)[x×](\d+) box\.$/i.exec(rulesText[0])
  const plainBoxBase = /^Place the digits 1\s*[–-]\s*(\d+) in the grid so they each appear exactly once in every row, column and box\.$/i.exec(rulesText[0])
  const genericBoxBase = /^Normal (\d+)[x×](\d+) sudoku rules apply[.:] Place the digits 1(?:\s+to\s+|\s*[–-]\s*)(\d+)(?: once(?: each)?)? in every row, column,? and box\.?$/i.exec(rulesText[0])
  const rowColumnBase = /^Normal (\d+)[x×](\d+) sudoku rules apply[.:] Place the digits 1\s*[–-]\s*(\d+)(?: once each)? in every row and column\.?$/i.exec(rulesText[0])
  const rowColumnAtLeastOnceBase = /^Normal (\d+)[x×](\d+) sudoku rules apply:\s*In every row and column the digits from 1 to (\d+) have to appear at ?least once\.$/i.exec(rulesText[0])
  const shortBase = /^(?:Normal|Standard) (\d+)[x×](\d+) sudoku rules apply\.?$/i.exec(rulesText[0])
  const explicitNoRepeatBase = /^Normal (\d+)[x×](\d+) sudoku rules apply\. Place the digits 1 through (\d+) in each empty cell\. Digits must not repeat within the same row, column, or box\.$/i.exec(rulesText[0])
  const semicolonBase = /^Normal (\d+)[x×](\d+) sudoku rules apply;$/i.exec(rulesText[0])
  const boxFirstBase = /^Normal (\d+)[x×](\d+) sudoku rules apply: every row, column and (\d+)[x×](\d+) box contains the digits 1[-–](\d+) exactly once each\.$/i.exec(rulesText[0])
  const compactBase = /^SUDOKU - Fill the grid with the digits 1[-–](\d+) so that no digit repeats in a row, column, or box\.$/i.exec(rulesText[0])
  const markedDiagonalBase = /^Place a digit from 1\s*[-–]\s*(\d+) in each cell such that digits do not repeat in any row, column, outlined box, or the marked diagonal\.$/i.exec(rulesText[0])
  const authoredSizedBase = /^Normal (\d+)[x×](\d+) sudoku rules apply: In every row, column and (?:in )?(?:(\d+)[x×](\d+) )?every box the digits from 1 to (\d+) have to appear at ?least once\.$/i.exec(rulesText[0])
  const clauses = (zeroBase ? rulesText.filter(Boolean) : rulesText.slice(1))
    .filter(clause => !/^Find more puzzles like this at artisanalsudoku\.com\.?$/i.test(clause) &&
      !/^Those are the rules! Good luck!$/i.test(clause) &&
      !/^Those are all the rules\. Do not forget any of them\.$/i.test(clause))
  const thermometer = /^(?:Digits along a thermometer strictly increase from bulb to tip|Digits along a thermometer increase from the bulb end|Digits strictly increase along a thermometer, starting from the bulb to the tip|Thermometer: digits on a thermometer must strictly increase from the bulb to the tip|Thermometers: digits along a thermometer increase from bulb to tip|Thermometers: Digits on a thermometer strictly increase from the bulb to the tip|Thermometers: Digits must increase along the thermometer starting from the bulb|Thermometers: Digits strictly increase in value along a thermometer, starting from the bulb end|Along a thermometer, digits strictly increase starting from the bulb end|Numbers on a thermometer must strictly increase as they move away from the bulb)\.$/i
  const compactThermometer = /^THERMOMETER - Digits increase in value along a thermometer, starting from the bulb end\.(?: They don't have to be adjacent, for example 1-3-4 or 2-4 would be just fine\.)?$/i
  const slowThermometer = /^(?:Slow thermometers?: Digits on a slow thermo increase or stay the same but never decrease|Along SLOW thermometers, digits stay the same or increase as they move away from the bulb)\.$/i
  const renban = /^(?:Digits along a pink line form a set of non-repeating consecutive digits in any order|Renban: purple lines must contain a set of consecutive digits in any order|Digits on a PINK line must form a consecutive series but can appear in any order)\.$/i
  const compactRenban = /^RENBAN - Digits on a purple Renban line must be a set of consecutive, non-repeating digits \(in any order\)\.(?: For example, a length 3 line could have -3-1-2-, but not -1-2-4- or -1-3-1-\.)?$/i
  const isRenban = (clause: string) => renban.test(clause) || compactRenban.test(clause)
  const isThermometer = (clause: string) => thermometer.test(clause) || compactThermometer.test(clause)
  const kropki = /^(?:Digits separated by a white dot are consecutive\. Digits separated by a black dot have a 1:2 ratio\. Not all dots are given|Digits separated by a small white dot are consecutive\. Digits separated by a black dot are in a 1:2 ratio|Kropki: digits separated by a black dot are in an 1:2 ratio \(i\.e\. one digit is double the other\); digits separated by a white dot are consecutive|Kropki: digits separated by a white dot must be consecutive and digits separated by a black dot must be in 1:2 ratio)\.$/i
  const whiteKropki = /^(?:Kropki pairs: digits separated by a white dot are consecutive\.|Cells separated by a white Kropki Dot are consecutive\. May be read in either order\. Eg: \d+-\d+|A white dot indicates,? that the connected digits are consecutive\. Not all dots are necessarily given\.|White Kropki: Digits separated by a white dot are consecutive\. Not all possible dots are shown\.)$/i
  const blackKropki = /^(?:Cells separated by a black Kropki Dot have a ratio of 1:2\. May be read in either order\. Eg: \d+-\d+|Black dots separate two digits where one is double the other\.|Black Kropki: Digits separated by a black dot indicate one digit is double the other\. Not all possible dots are shown\.)$/i
  const compactKropki = /^PARTIAL KROPKI - A white dot between two cells requires that the value in one cell is exactly 1 greater than the value of the other cell\. - A black dot between two cells requires that the value in one cell is exactly double the value of the other cell\.$/i
  const nonConsecutive = /^Non[- ]?Consecutive\s*:\s*Cells that are orthogonally adjacent cannot contain consecutive digits\.?$/i
  const separateWhiteKropki = /^Digits separated by a (?:small )?white dot are consecutive\.?$/i
  const zipperZipperWhiteKropki = /^Digits on a white dot are consecutive\.$/i
  const separateBlackKropki = /^Digits separated by a black dot (?:(?:are in|have) a 1:2 ratio|have a ratio of 1:2)\.?$/i
  const separateWhiteCircleKropki = /^Cells separated by a white dot are consecutive\.?$/i
  const sourceBlackKropki = /^(?:(?:Kropki dots|Kropki Pairs): A black dot between cells indicates cell values with a 2:1 ratio\. Not all dots are shown\.|Black Kropki dots: a black dot indicates one digit is exactly double the other\.)$/i
  const sourceWhiteKropki = /^Kropki: Digits separated by a white dot are consecutive(?:\. Not all dots are given)?\.?$/i
  const zipperZipperRule = /^Digits an equal distance from the center of a lavender 'Zipper Line' sum to the digits in the middle of that line\.$/i
  const zipperZipperDoublerRules = [
    /^Nine cells in the grid \(one per row, column, and box\) are Doublers, which count as double their value on Zipper lines\.$/i,
    /^Each digit appears in exactly one Doubler\.$/i,
    /^Doublers aren't necessarily on Zipper lines\.$/i,
  ]
  const notAllDotsGiven = /^Not all dots are given\.$/i
  const zipperZipper = metadata.title === 'Zipper Zipper' && metadata.author === 'Antiknight' && size === 9 &&
    clauses.filter(clause => zipperZipperRule.test(clause)).length === 1 &&
    zipperZipperDoublerRules.every(pattern => clauses.filter(clause => pattern.test(clause)).length === 1) &&
    clauses.filter(clause => zipperZipperWhiteKropki.test(clause)).length === 1 &&
    clauses.filter(clause => notAllDotsGiven.test(clause)).length === 1
  const oddCellMarker = /^The brown circle contains an odd digit\.?$/i
  const oddCellMarkerCount = clauses.filter(clause => oddCellMarker.test(clause)).length
  const grayOddEvenMarker = /^A digit in a gray circle \(which isn't part of a thermometer\) must be odd and a digit in a gray square is even\.?$/i
  const grayOddEvenMarkerCount = clauses.filter(clause => grayOddEvenMarker.test(clause)).length
  const grayOddCircleMarker = /^Numbers on cells with grey circles not con(?:n)?ected to thermometers must be odd\.?$/i
  const grayOddCircleMarkerCount = clauses.filter(clause => grayOddCircleMarker.test(clause)).length
  const separateWhiteKropkiCount = clauses.filter(clause => separateWhiteKropki.test(clause)).length
  const separateBlackKropkiCount = clauses.filter(clause => separateBlackKropki.test(clause)).length
  const hasKropkiRule = (clause: string) => sourceBlackKropki.test(clause) || sourceWhiteKropki.test(clause) || kropki.test(clause) || compactKropki.test(clause) || whiteKropki.test(clause) || blackKropki.test(clause) ||
    separateWhiteKropki.test(clause) || zipperZipperWhiteKropki.test(clause) || separateBlackKropki.test(clause) || separateWhiteCircleKropki.test(clause)
  const isKropki = (clause: string) => hasKropkiRule(clause) || notAllDotsGiven.test(clause) &&
    (zipperZipper || clauses.some(hasKropkiRule))
  const isCombinedKropki = (clause: string) => kropki.test(clause) || compactKropki.test(clause)
  const hasWhiteKropkiRule = clauses.some(clause => isCombinedKropki(clause) || sourceWhiteKropki.test(clause) || whiteKropki.test(clause) ||
    separateWhiteKropki.test(clause) || zipperZipperWhiteKropki.test(clause) || separateWhiteCircleKropki.test(clause))
  const hasBlackKropkiRule = clauses.some(clause => isCombinedKropki(clause) || sourceBlackKropki.test(clause) ||
    blackKropki.test(clause) || separateBlackKropki.test(clause))
  const cornerKropki = /^There are black and white dots in the grid\. For each dot, consider each pair of diagonally opposite digits surrounding that dot\. For black dots, each diagonal pair have a 1:2 ratio, meaning one is exactly double the other\. For white dots, each diagonal pair is consecutive\.$/i
  const arrow = /^(?:Digits along an arrow sum to the digit in that arrow's circle|Digits along an arrow sum to the digit in a bulb\. Digits may repeat if allowed by other rules|Standard Arrows: digits along an arrow must sum to the number in its attached circle|Arrows\s*:\s*the digits along the arrow must sum to the number in the circled cells|Arrows\s*:\s*digits on an arrow must sum to the digit in the bulb|Arrows\s*:\s*the digits along each arrow must sum to the digit in the circled cell(?:\. Digits may repeat on arrows)?|Arrows\s*:\s*Digits along an arrow's path sum to the value indicated on said arrow's circled cell|Arrows\s*:\s*Digits along an arrow must sum to the digit in the connected circle|Digits on an arrow sum to the digit in the attached circle\. Digits may repeat on an arrow if allowed by other rules|Arrows: numbers along an arrow sum to the number shown in the circled cell)\.$/i
  const allArrowsGiven = /^Arrows in this puzzle point either up, down, left or right, they never change direction, and all such arrows are given\. That is, you could not draw any more of these straight arrows into the finished puzzle grid \(even those that would overlap other arrows or their circles in any possible way\)\.$/i
  const allArrowsGivenCount = clauses.filter(clause => allArrowsGiven.test(clause)).length
  const authoredAllArrowsGiven = allArrowsGivenCount === 1
  const quadArrow = /^Modified Arrows: Digits on an arrow must sum to a value shown in the attached quad circle\. Digits may repeat on arrows if allowed by other rules\.$/i
  const differentQuadArrowTotals = /^If multiple arrows come from the same quad then each arrow must sum to a different value shown in that quad circle\.$/i
  const sun = /^The Sun: Digits separated by the yellow sun must be in a 1:2 ratio\.$/i
  const fallingRocks = /^Falling Rocks: Digits separated by grey rocks must sum to 5\.$/i
  const shadedNoRepeat = /^(?:Digits cannot repeat with a shaded region|Digits cannot repeat within a [a-z]+ shaded area)\.$/i
  const shadedNoRepeatCount = clauses.filter(clause => shadedNoRepeat.test(clause)).length
  const authoredShadedRegions = shadedNoRepeatCount === 1
  const quadruple = /^(?:The four digits in the large white circle must appear in the four cells touching the circle|Quads: Digits in circles must appear in a cell touching the circle|Quads: Digits in a white circle must appear in a square touching that circle|A digit in a circle must appear in one of the four cells the circle touches|Quadruples: Digits appearing in circles placed on grid intersections must appear in the surrounding cells\. If a digit appears in a circle more than once, it appears in the surrounding cells more than once)\.$/i
  const quadrupleCount = clauses.filter(clause => quadruple.test(clause)).length
  const authoredQuadruple = quadrupleCount === 1
  const killer = /^(?:Killer cages: digits in (?:a )?(?:killer )?cage (?:must )?sum to the (?:number|total) (?:in|given in) the top left corner(?: and cannot repeat)?\.|The digits in each killer cage do not repeat and sum to (?:the )?given total in the top left corner(?: of the cage)?\.|In each cage, digits do not repeat and sum to the given total\.|Digits in cages cannot repeat and must sum to the value shown in the upper left corner of the cage\.|Digits in a cage do not repeat and sum to the number in the top left\.|Digits in cages do not repeat, and sum to the given total\.)$/i
  const algebraicKillerClause = /^Killer Cages: Digits in a cage are non-repeating and sum to the value given in the top left of the cage\. The value ([A-Za-z][A-Za-z0-9_]*) must be determined by the solver\.$/i
  const algebraicKillerDeclarations = clauses.flatMap(clause => {
    const match = algebraicKillerClause.exec(clause)
    return match ? [match[1]] : []
  })
  const singleKillerCage = /^The (one|two|three|four|five|six|seven|eight|nine|\d+) digits in (?:a|the) killer cage sum to (\d+)\.$/i
  const numberWords: Record<string, number> = {
    one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  }
  const singleKillerDeclarations = clauses.flatMap(clause => {
    const match = singleKillerCage.exec(clause)
    return match ? [{ cells: numberWords[match[1].toLowerCase()] ?? Number(match[1]), sum: Number(match[2]) }] : []
  })
  const killerNoRepeat = /^(?:(?:Additionally, )?Digits may not repeat within a dotted cage|Digits cannot repeat in a cage)\.$/i
  const noRepeatCage = /^Digits strictly never appear more than once in a cage\.$/i
  const noRepeatCageCount = clauses.filter(clause => noRepeatCage.test(clause)).length
  const authoredNoRepeatCages = noRepeatCageCount === 1
  const killerSums = /^(?:The digits in each cage add up to the number marked in the top left of each cage|If a number is shown, that is the sum of the cage)\.$/i
  const killerNoRepeatCount = clauses.filter(clause => killerNoRepeat.test(clause)).length
  const killerSumsCount = clauses.filter(clause => killerSums.test(clause)).length
  const authoredAlgebraicKiller = algebraicKillerDeclarations.length === 1
  const isKiller = (clause: string) => killer.test(clause) || algebraicKillerClause.test(clause) || singleKillerCage.test(clause) || killerNoRepeat.test(clause) || killerSums.test(clause)
  const authoredKiller = clauses.some(isKiller) || singleKillerDeclarations.length === 1 ||
    killerNoRepeatCount === 1 && killerSumsCount === 1
  const authoredOddCell = oddCellMarkerCount === 1
  const authoredGrayOddEven = grayOddEvenMarkerCount === 1 || grayOddCircleMarkerCount === 1
  const authoredMarkedDiagonal = Number(markedDiagonalBase?.[1]) === size
  const productCageStatement = /^The product of the digits inside the cage is equal to (\d+)\. Digits can repeat within the cage if allowed by other rules\.$/i
  const productStatements = clauses.flatMap(clause => {
    const match = productCageStatement.exec(clause)
    return match ? [Number(match[1])] : []
  })
  const authoredProductCage = productStatements.length === 1
  const cornerDigitStatement = /^At least one of the four corner cells must contain (\d+)\.$/i
  const cornerDigits = clauses.flatMap(clause => {
    const match = cornerDigitStatement.exec(clause)
    return match ? [Number(match[1])] : []
  })
  const fixedCountingCircleStatement = /^Each digit in a circle indicates how many times that digit appears in a circle in the puzzle\.$/i
  const fixedCountingCircleCount = clauses.filter(clause => fixedCountingCircleStatement.test(clause)).length
  const countingCircleExampleStatement = /^(?:COUNTING CIRCLES\s+)?(?:A|Any) digit in a circle indicates exactly how many circles contain that digit\.(?: As an example, if there is a ([1-9]) in any circle, there are exactly (one|two|three|four|five|six|seven|eight|nine) \1s in circles in the puzzle\.)?$/i
  const countingCircleStatements = clauses.flatMap(clause => {
    if (fixedCountingCircleStatement.test(clause)) return []
    const match = countingCircleExampleStatement.exec(clause)
    if (match) return [match]
    return countingCircleStatement.test(clause) ? [undefined] : []
  })
  const countingCircleCount = countingCircleStatements.length + fixedCountingCircleCount
  const validCountingCircleExamples = countingCircleStatements.every(match =>
    !match || match[1] === undefined || numberWords[match[2].toLowerCase()] === Number(match[1]))
  const authoredCountingCircles = countingCircleCount === 1
  const authoredFixedCountingCircles = fixedCountingCircleCount === 1
  if (!validCountingCircleExamples) {
    throw new Error('This SudokuPad export has unsupported Counting Circles rules.')
  }
  if (productStatements.length > 1 || cornerDigits.length > 1 || countingCircleCount > 1 || singleKillerDeclarations.length > 1 ||
    algebraicKillerDeclarations.length > 1 ||
    zeroBase && cornerDigits.length > 0 ||
    productStatements.some(product => !Number.isSafeInteger(product) || product < (zeroBase ? 0 : 1)) ||
    singleKillerDeclarations.some(({ cells, sum }) => !Number.isInteger(cells) || cells < 1 || cells > size ||
      !Number.isInteger(sum) || sum < cells || sum > cells * size) ||
    cornerDigits.some(digit => !Number.isInteger(digit) || digit < 1 || digit > size)) {
    throw new Error('This SudokuPad puzzle has unsupported product-cage rules.')
  }
  let productRule = authoredProductCage ? readProductCage(sourceCages, size, productStatements[0]) : undefined
  let ruleUnderlays: unknown[] | undefined = Array.isArray(underlays) ? underlays : undefined
  const fixedCircleArtwork = authoredFixedCountingCircles
    ? readFixedCountingCircleArtwork(overlays, underlays, size) : undefined
  if (fixedCircleArtwork) ruleUnderlays = []
  if (authoredShadedRegions && (authoredProductCage || authoredKiller)) {
    throw new Error('This SudokuPad export combines shaded regions with an unsupported cage rule.')
  }
  const shadedRegionRules = authoredShadedRegions ? readShadedNoRepeatRegions(sourceCages, underlays, size) : []
  if (authoredShadedRegions) ruleUnderlays = []
  if (productRule) {
    if (!Array.isArray(underlays)) throw new Error('The SudokuPad product-cage shading is missing.')
    const productMarks = underlays.filter(mark => fullCellUnderlay(mark, size))
    const shadedCells = productMarks.map(mark => boardCell((mark as Record<string, unknown>).center, size, .5))
    const productCells = [...productRule.cells].sort((a, b) => a - b)
    const productColor = (productMarks[0] as Record<string, unknown> | undefined)?.backgroundColor
    if (shadedCells.length !== productCells.length ||
      [...shadedCells].sort((a, b) => a - b).some((cell, index) => cell !== productCells[index]) ||
      new Set(productMarks.map(mark => (mark as Record<string, unknown>).backgroundColor)).size !== 1 ||
      typeof productColor !== 'string' || !/^#[\da-f]{3,8}$/i.test(productColor)) {
      throw new Error('The SudokuPad product-cage shading does not match its cells.')
    }
    productRule = { ...productRule, color: productColor }
    ruleUnderlays = underlays.filter(mark => !fullCellUnderlay(mark, size))
  }
  const doubleArrow = /^Double Arrows: (?:Digits along a grey line have the same sum as the sum of the two connected circles|the sum of the digits along a line (?:is|are) equal to the sum of the digits in the circles at either end of that line|digits along a line sum to the same total as the sum of the digits in its attached circles|the sum of the digits along a 'double arrow' line is equal to the sum of the digits in the circled cells at either end of the line)\.?$/i
  const splitPea = /^SPLIT PEAS - Digits on a line between two circles sum to a two digit number written using the digits in the circles\. Example: 3-346-1 is a valid split pea line, as 3\+4\+6=13\.$/i
  const splitPeaRuleCount = clauses.filter(clause => splitPea.test(clause)).length
  const sharedSplitPeaProductSum = /^Lines: All lines are both Split-Pea and Product-Sum lines that share their sum, but have different end-points\.$/i
  const namedSplitPea = /^Split-Pea Lines: The sum of the digits on a line between two circles is equal to a concatenation of the two digits in the circles, in some order\.$/i
  const namedProductSum = /^Product-Sum Lines: The sum of the digits on a line between two squares is equal to the product of the two digits in the squares\.$/i
  const sharedSplitPeaProductSumCount = clauses.filter(clause => sharedSplitPeaProductSum.test(clause)).length
  const namedSplitPeaCount = clauses.filter(clause => namedSplitPea.test(clause)).length
  const namedProductSumCount = clauses.filter(clause => namedProductSum.test(clause)).length
  const hasAnyNamedProductSumRule = sharedSplitPeaProductSumCount + namedSplitPeaCount + namedProductSumCount > 0
  const authoredProductSumNetwork = sharedSplitPeaProductSumCount === 1 && namedSplitPeaCount === 1 && namedProductSumCount === 1
  const authoredSplitPeas = splitPeaRuleCount === 1 || authoredProductSumNetwork
  const authoredProductSums = authoredProductSumNetwork
  if (splitPeaRuleCount > 1 || splitPeaRuleCount > 0 && hasAnyNamedProductSumRule ||
    hasAnyNamedProductSumRule && !authoredProductSumNetwork) {
    throw new Error('This SudokuPad export has incomplete or duplicate Split Pea and Product-Sum rules.')
  }
  const authoredArrows = clauses.some(clause => arrow.test(clause))
  const quadArrowClauseCount = clauses.filter(clause => quadArrow.test(clause)).length
  const differentQuadArrowTotalCount = clauses.filter(clause => differentQuadArrowTotals.test(clause)).length
  const authoredQuadArrows = quadArrowClauseCount === 1 && differentQuadArrowTotalCount === 1
  const authoredSun = clauses.some(clause => sun.test(clause))
  const authoredFallingRocks = clauses.some(clause => fallingRocks.test(clause))
  const authoredDoubleArrows = clauses.some(clause => doubleArrow.test(clause))
  const antiKing = /^Anti[- ]?King:?\s+(?:No two identical digits can be orthogonally or diagonally adjacent to each other|Cells separated by a chess king['’]s move cannot contain the same digit|Digits separated by a chess kings move cannot be the same)\.?$/i
  const printedAntiKing = clauses.some(clause => antiKing.test(clause))
  const authoredAntiKing = metadata.antiking === true || printedAntiKing
  const antiKnight = /^Anti[- ]?Knight:?\s+(?:No two identical digits can be a knight['’]s move apart|Cells separated by a chess knight['’]s move cannot contain the same digit|Cells that are a knight['’]s move apart \(in chess\) cannot contain the same digit|Digits separated by a chess knights move cannot be the same)\.?$/i
  const printedAntiKnight = clauses.some(clause => antiKnight.test(clause))
  const authoredAntiKnight = metadata.antiknight === true || printedAntiKnight
  const entropicLineRule = /^Entropic lines: every 3 consecutive digits along a peach line must contain a low digit \(([\d, ]+)\), a middle digit \(([\d, ]+)\) and a high digit \(([\d, ]+)\)\.$/i
  const namedEntropicRule = /^Both lines are Entropic lines\. Along the lines, they must contain a low \(([\d, ]+)\) middle \(([\d, ]+)\) and high \(([\d, ]+)\) digit in any 3 consecutive cells\. Eg: \d+(?:-\d+)+$/i
  const parseEntropicGroups = (clause: string) => {
    const match = entropicLineRule.exec(clause) ?? namedEntropicRule.exec(clause)
    return match?.slice(1).map(group => group.split(',').map(digit => Number(digit.trim())))
  }
  const entropicClauses = clauses.filter(clause => parseEntropicGroups(clause))
  const entropicGroups = entropicClauses.length === 1 ? parseEntropicGroups(entropicClauses[0]) : undefined
  const authoredEntropic = !!entropicGroups && entropicGroups.length === 3 && entropicGroups.every(group => group.length > 0 && group.every(digit => digit >= 1 && digit <= size)) &&
    entropicGroups.flat().length === size && new Set(entropicGroups.flat()).size === size
  if (entropicClauses.length && !authoredEntropic) throw new Error('This SudokuPad export has invalid Entropic digit groups.')
  const authoredKropki = clauses.some(isKropki)
  const authoredNonConsecutive = clauses.some(clause => nonConsecutive.test(clause))
  const authoredCornerKropki = clauses.some(clause => cornerKropki.test(clause))
  const authoredThermometers = clauses.some(isThermometer)
  const authoredSlowThermometers = clauses.some(clause => slowThermometer.test(clause))
  const compactBulbs = clauses.some(clause => compactThermometer.test(clause)) || authoredThermometers || authoredSlowThermometers
  const authoredRenban = clauses.some(isRenban)
  const regionSum = /^(?:Box borders split region sum lines into segments with the same sum\. Different lines can have different segment sums|Region sum lines: region borders divide blue lines into segments\. The values on each segment have the same sum, though this sum can be different for different lines|Region Sum Lines: The sum of the digits on a line is the same within every region it crosses|Region Sum Lines: The digits on each line sum to the same total in every region that the line passes through|Region sum lines: each blue line is divided by box borders into segments with the same sum of values along each segment)\.$/i
  const halversRule = /^Halvers: One cell in every row, column, and box is a halver\. The value of a halver is half the digit it contains\. Each halver contains a different digit\. The value of a non-halver is its digit\.$/i
  const halversRuleCount = clauses.filter(clause => halversRule.test(clause)).length
  const authoredHalvers = halversRuleCount === 1
  const palindrome = /^(?:Palindromes: digits on a grey line read the same forwards and backwards\.|Digits along a gr[ae]y palindrome line read the same forwards as backwards along the line\.)$/i
  const equidistantPalindrome = /^Grey lines are palindromes, i\.e\. digits equidistant from a grey line's center are always the same\.$/i
  const multiColorPalindrome = /^Lines are palindromes\. Digits must read the same from both ends of a palindrome\. Different color lines are different palindromes\.$/i
  const multiColorPalindromeCount = clauses.filter(clause => multiColorPalindrome.test(clause)).length
  const authoredMultiColorPalindrome = multiColorPalindromeCount === 1
  const parityLine = /^(?:Parity lines?: (?:along a red line, adjacent digits|adjacent digits on the (?:the )?red line) must alternate between odd and even(?: digits)?|Parity Lines: Digits along a red line alternate between odd and even|Colored lines: Digits must alternate between odd and even as you move along a RED line from one end to the other)\.$/i
  const evenZipper = /^Zipper(?: Lines)?: Digits an equal distance to the circled center of a line sum to the same total\.$/i
  const sourceZipperRule = zipperZipperRule
  const squareDigitRule = /^S: The top-left corner contains a square digit \(1 or 4\)\.$/i
  const regionSumCompanion = /^Region Sum Lines: Box borders divide lines into segments with equal sums\.$/i
  const ambiguityClauses = [
    /^\?: The top left corner contains any digit \(1,\s*2,\s*3,\s*4,\s*5 or 6\)\.$/i,
    /^Ambiguity: Assign each line a different line type from Entropic, Region Sum and Renban\. Lines are their assigned type \(and zipper lines\)\.$/i,
    /^==== LINE CONSTRAINTS ===$/i,
    /^Entropic Line: Each run of 3 cells along the assigned line contains a digit from 12, 34 and 56\.$/i,
    /^Region Sum Line: Box borders divide the assigned line into segments with equal sums\.$/i,
    /^Renban Line: Digits don't repeat on the assigned line and form a single consecutive run when sorted\.$/i,
  ]
  const ambiguityZipper = size === 6 && clauses.some(clause => evenZipper.test(clause)) &&
    ambiguityClauses.every(pattern => clauses.some(clause => pattern.test(clause)))
  const authoredRegionSum = !ambiguityZipper && clauses.some(clause => regionSum.test(clause) || regionSumCompanion.test(clause))
  const dualZipper = size === 6 && clauses.some(clause => evenZipper.test(clause)) &&
    clauses.some(clause => squareDigitRule.test(clause)) && clauses.some(clause => regionSumCompanion.test(clause))
  const authoredZipper = zipperZipper || ambiguityZipper || dualZipper || clauses.some(clause => evenZipper.test(clause))
  const whisperStatement = (clause: string) => {
    const german = /^(?:German whisper lines: )?Two cells connected by a German whisper line must have a difference of at least (\d+)\.$/i.exec(clause)
    const dutch = /^(?:Dutch whisper lines: )?Two cells connected by a Dutch whisper line must have a difference of at least (\d+)\.$/i.exec(clause)
    const direct = /^(Dutch|German) whispers: adjacent digits on an? (?:orange|green) line must differ by at least (\d+)\.$/i.exec(clause)
    const coloredLines = /^Adjacent digits along (green|orange) lines must differ by at least (\d+)\.$/i.exec(clause)
    const describedGerman = /^German Whispers: Adjacent digits along each German Whisper line must have a difference of at least (\d+)\. Digits may repeat on the line\.$/i.exec(clause)
    const match = german ?? dutch
    return match ? { family: german ? 'German' : 'Dutch', minimum: Number(match[1]) }
      : direct ? { family: direct[1][0].toUpperCase() + direct[1].slice(1).toLowerCase(), minimum: Number(direct[2]) }
        : coloredLines ? { family: coloredLines[1].toLowerCase() === 'green' ? 'German' : 'Dutch', minimum: Number(coloredLines[2]) }
        : describedGerman ? { family: 'German', minimum: Number(describedGerman[1]) } : undefined
  }
  const whisperStatements = clauses.flatMap(clause => {
    const statement = whisperStatement(clause)
    return statement ? [statement] : []
  })
  const whispersClauses = whisperStatements.map(({ minimum }) => minimum)
  const whisperMinimums = new Map<string, Set<number>>()
  for (const { family, minimum } of whisperStatements) {
    const minimums = whisperMinimums.get(family) ?? new Set<number>()
    minimums.add(minimum)
    whisperMinimums.set(family, minimums)
  }
  const conflictingWhisperMinimums = [...whisperMinimums.values()].some(minimums => minimums.size > 1)
  const whisperDifference = (clause: string) => whisperStatement(clause)?.minimum
  const authoredWhispers = whispersClauses.length > 0
  const authoredPalindrome = authoredMultiColorPalindrome || clauses.some(clause => palindrome.test(clause) || equidistantPalindrome.test(clause))
  const authoredParityLine = clauses.some(clause => parityLine.test(clause))
  const xv = /^(?:XV-Pairs: Cells joined by an X or V must sum to 10\(X\) or 5\(V\)\.(?: All possible XV markings are given\.)?|Cells separated by an X sum to 10\. Not all possible Xs are given\.)$/i
  const completeX = /^X sums: an X connects two digits that sum to 10\. All Xs are given\.$/i
  const positiveXv = /^XV-Pairs: Cells joined by an X or V must sum to 10\(X\) or 5\(V\)\.(?: All possible XV markings are given\.)?$/i
  const hasPositiveXv = clauses.some(clause => positiveXv.test(clause))
  const negativeXv = clauses.some(clause => xv.test(clause) && /All possible XV markings are given\.$/i.test(clause))
  const negativeX = clauses.some(clause => completeX.test(clause))
  const authoredXv = clauses.some(clause => xv.test(clause)) || negativeX
  if (fixedCircleArtwork && !authoredXv) throw new Error('The SudokuPad fixed Counting Circles have an undeclared X marker.')
  const sandwich = /^Sandwich sum: (?:Digits between 1 and (\d+) in the indicated row or column must sum to the indicated value|Clues on the edge of the grid show the sum of the digits sandwiched between the 1 and the (\d+) in that row or column)\.$/i
  const authoredSandwich = clauses.some(clause => {
    const match = sandwich.exec(clause)
    return !!match && Number(match[1] ?? match[2]) === size
  })
  const allTenLines = /^Completely divide each line into (?:one or more )?non-overlapping strings of adjacent digits that sum to 10\.$/i
  const grayTenLines = /^Ten Lines?: (?:Each gr[ae]y line|A gr[ae]y line) (?:must|can) be (?:completely )?divided into (?:one or more )?non-overlapping (?:contiguous )?segments that each sum to 10\.$/i
  const isTenLine = (clause: string) => allTenLines.test(clause) || grayTenLines.test(clause)
  const tenLineClauseCount = clauses.filter(isTenLine).length
  const authoredTen = tenLineClauseCount === 1
  const betweenLine = /^Between Lines: Digits along a grey line must be strictly between the digits in two connected circles\.?$/i
  const authoredBetween = clauses.some(clause => betweenLine.test(clause))
  const isSandwich = (clause: string) => {
    const match = sandwich.exec(clause)
    return !!match && Number(match[1] ?? match[2]) === size
  }
  const authoredAnyThermometers = authoredThermometers || authoredSlowThermometers
  const boxRows = 'boxRows' in grid ? grid.boxRows : undefined
  const boxColumns = 'boxColumns' in grid ? grid.boxColumns : undefined
  const matchesBoxDimensions = (width: string, height: string) =>
    Number(width) === boxColumns && Number(height) === boxRows ||
    Number(width) === boxRows && Number(height) === boxColumns
  const validZeroBase = !!zeroBase && 'notation' in grid && grid.notation === 'zero-based' &&
    zeroRows === size && zeroColumns === size && zeroMaximum === size - 1 &&
    'boxRows' in grid && (zeroBoxRows === grid.boxColumns && zeroBoxColumns === grid.boxRows ||
      zeroBoxRows === grid.boxRows && zeroBoxColumns === grid.boxColumns)
  const validBase = standardBase || sourceClassicBase ? true : zeroBase ? validZeroBase : noRegionBase ? true : digitsEveryUnitBase
    ? Number(digitsEveryUnitBase[1]) === size && matchesBoxDimensions(digitsEveryUnitBase[2], digitsEveryUnitBase[3])
    : jigsawBase ? Number(jigsawBase[2]) === size : irregularJigsawBase
    ? !!jigsaw && isJigsawGrid(jigsaw) : rowColumnBase
    ? rowColumnBase.slice(1, 4).every(part => Number(part) === size)
    : rowColumnAtLeastOnceBase
    ? rowColumnAtLeastOnceBase.slice(1, 4).every(part => Number(part) === size)
    : boxFirstBase
    ? [boxFirstBase[1], boxFirstBase[2], boxFirstBase[5]].every(value => Number(value) === size) &&
      matchesBoxDimensions(boxFirstBase[3], boxFirstBase[4])
    : eachBoxWithoutDimensionsBase
    ? eachBoxWithoutDimensionsBase.slice(1, 4).every(part => Number(part) === size) && 'boxRows' in grid && 'boxColumns' in grid
    : eachBoxBase
    ? [eachBoxBase[1], eachBoxBase[2], eachBoxBase[3]].every(value => Number(value) === size) &&
      matchesBoxDimensions(eachBoxBase[4], eachBoxBase[5])
    : placeEachBoxBase
    ? Number(placeEachBoxBase[1]) === size && matchesBoxDimensions(placeEachBoxBase[2], placeEachBoxBase[3])
    : base
    ? base.slice(1, 4).every(part => Number(part) === size) &&
      matchesBoxDimensions(base[4], base[5])
    : genericBoxBase
    ? Number(genericBoxBase[1]) === size && Number(genericBoxBase[2]) === size && Number(genericBoxBase[3]) === size &&
      'boxRows' in grid && 'boxColumns' in grid
    : plainBoxBase
    ? Number(plainBoxBase[1]) === size && 'boxRows' in grid && 'boxColumns' in grid
    : explicitNoRepeatBase
    ? explicitNoRepeatBase.slice(1, 4).every(part => Number(part) === size) && 'boxRows' in grid && 'boxColumns' in grid
    : normalBoxBase
    ? normalBoxBase.slice(1, 4).every(part => Number(part) === size) && 'boxRows' in grid && 'boxColumns' in grid
    : explicitBoxBase
    ? Number(explicitBoxBase[1]) === size && matchesBoxDimensions(explicitBoxBase[2], explicitBoxBase[3])
    : bareBoxBase
    ? Number(bareBoxBase[1]) === size && matchesBoxDimensions(bareBoxBase[2], bareBoxBase[3])
    : Number(markedDiagonalBase?.[1]) === size || Number(compactBase?.[1]) === size || Number(shortBase?.[1]) === size && Number(shortBase?.[2]) === size ||
      Number(semicolonBase?.[1]) === size && Number(semicolonBase?.[2]) === size ||
      Number(authoredSizedBase?.[1]) === size && Number(authoredSizedBase?.[2]) === size && Number(authoredSizedBase?.[5]) === size &&
      (!authoredSizedBase?.[3] || matchesBoxDimensions(authoredSizedBase[3], authoredSizedBase[4]))
  if (!validBase || tenLineClauseCount > 1 || authoredThermometers && authoredSlowThermometers ||
    (quadArrowClauseCount > 0 || differentQuadArrowTotalCount > 0) &&
      (!authoredQuadArrows || !authoredQuadruple || authoredArrows) ||
    conflictingWhisperMinimums || whispersClauses.some(difference => difference < 1 || difference >= size) ||
    separateWhiteKropkiCount > 1 || separateBlackKropkiCount > 1 ||
    (separateWhiteKropkiCount > 0) !== (separateBlackKropkiCount > 0) ||
    killerNoRepeatCount > 1 || killerSumsCount > 1 || noRepeatCageCount > 1 ||
    (killerNoRepeatCount > 0) !== (killerSumsCount > 0) ||
    oddCellMarkerCount > 1 || grayOddEvenMarkerCount > 1 || grayOddCircleMarkerCount > 1 ||
    grayOddEvenMarkerCount > 0 && grayOddCircleMarkerCount > 0 ||
    oddCellMarkerCount > 0 && (grayOddEvenMarkerCount > 0 || grayOddCircleMarkerCount > 0) ||
    halversRuleCount > 1 ||
    clauses.some(clause => !dynamicFogRule.test(clause) && !isThermometer(clause) && !slowThermometer.test(clause) && !isRenban(clause) && !isKropki(clause) &&
      !arrow.test(clause) && !allArrowsGiven.test(clause) && !quadArrow.test(clause) && !differentQuadArrowTotals.test(clause) && !sun.test(clause) && !fallingRocks.test(clause) && !doubleArrow.test(clause) && !splitPea.test(clause) && !sharedSplitPeaProductSum.test(clause) && !namedSplitPea.test(clause) && !namedProductSum.test(clause) && !regionSum.test(clause) && !regionSumCompanion.test(clause) && !halversRule.test(clause) && !isKiller(clause) &&
      !productCageStatement.test(clause) && !cornerDigitStatement.test(clause) && !shadedNoRepeat.test(clause) && !quadruple.test(clause) &&
      !countingCircleStatement.test(clause) && !countingCircleExampleStatement.test(clause) && !noRepeatCage.test(clause) &&
      !xv.test(clause) && !completeX.test(clause) && !isTenLine(clause) && !isSandwich(clause) && !betweenLine.test(clause) && !cornerKropki.test(clause) && !antiKing.test(clause) && !antiKnight.test(clause) &&
      !parseEntropicGroups(clause) && whisperDifference(clause) === undefined && !palindrome.test(clause) && !equidistantPalindrome.test(clause) && !multiColorPalindrome.test(clause) &&
      !parityLine.test(clause) && !nonConsecutive.test(clause) && !oddCellMarker.test(clause) && !grayOddEvenMarker.test(clause) &&
      !grayOddCircleMarker.test(clause) &&
      !(zipperZipper && (sourceZipperRule.test(clause) || zipperZipperDoublerRules.some(pattern => pattern.test(clause)) || notAllDotsGiven.test(clause))) &&
      !(dualZipper && (evenZipper.test(clause) || squareDigitRule.test(clause) || regionSumCompanion.test(clause))) &&
      !(ambiguityZipper && (evenZipper.test(clause) || ambiguityClauses.some(pattern => pattern.test(clause))))) ||
    metadata.antiking === false && printedAntiKing || metadata.antiknight === false && printedAntiKnight) {
    throw new Error('This SudokuPad puzzle has authored rules this importer cannot verify.')
  }
  const mainDiagonalCells = Array.from({ length: size }, (_, index) => index * (size + 1))
  const hiddenMainDiagonalCages = (Array.isArray(sourceCages) ? sourceCages : []).filter(cage => {
    if (!record(cage) || Object.keys(cage).length !== 3 ||
      Object.keys(cage).some(key => !['cells', 'unique', 'hidden'].includes(key)) ||
      cage.unique !== true || cage.hidden !== true || !Array.isArray(cage.cells) || cage.cells.length !== size) return false
    try {
      const cells = cage.cells.map(cell => boardCell(cell, size))
      return new Set(cells).size === size && mainDiagonalCells.every(cell => cells.includes(cell))
    } catch { return false }
  })
  let killerCages = sourceCages
  if (authoredMarkedDiagonal) {
    const diagonalLines = Array.isArray(lines) && lines.length === 1 && record(lines[0]) &&
      Object.keys(lines[0]).length === 3 && Object.keys(lines[0]).every(key => ['wayPoints', 'color', 'thickness'].includes(key)) &&
      Array.isArray(lines[0].wayPoints) && lines[0].wayPoints.length === 2 &&
      lines[0].wayPoints.every(point => Array.isArray(point) && point.length === 2 && point.every(value => typeof value === 'number' && Number.isFinite(value))) &&
      typeof lines[0].color === 'string' && typeof lines[0].thickness === 'number' && lines[0].thickness > 0 &&
      [[0, 0], [size, size]].every((expected, index) => {
        const forward = Math.abs(Number((lines[0].wayPoints as number[][])[index][0]) - expected[0]) <= .02 &&
          Math.abs(Number((lines[0].wayPoints as number[][])[index][1]) - expected[1]) <= .02
        const reverse = Math.abs(Number((lines[0].wayPoints as number[][])[1 - index][0]) - expected[0]) <= .02 &&
          Math.abs(Number((lines[0].wayPoints as number[][])[1 - index][1]) - expected[1]) <= .02
        return forward || reverse
      })
    if (hiddenMainDiagonalCages.length !== 1 || !diagonalLines) {
      throw new Error('The SudokuPad marked diagonal is missing or unsupported.')
    }
    killerCages = Array.isArray(sourceCages) ? sourceCages.filter((cage: unknown) => cage !== hiddenMainDiagonalCages[0]) : sourceCages
  }
  const parsedCountingCircles = authoredCountingCircles && !authoredFixedCountingCircles
    ? readCountingCircleMarks(overlays, ruleUnderlays, size) : undefined
  let remainingOverlays = dualZipper || ambiguityZipper ? undefined : overlays
  if (parsedCountingCircles) {
    remainingOverlays = parsedCountingCircles.unusedOverlays.length ? parsedCountingCircles.unusedOverlays : undefined
    ruleUnderlays = parsedCountingCircles.unusedUnderlays.length ? parsedCountingCircles.unusedUnderlays : undefined
  }
  const algebraicKillerRule = authoredAlgebraicKiller
    ? readAlgebraicKillerCages(killerCages, size, algebraicKillerDeclarations[0])
    : undefined
  const oddCell = authoredOddCell ? readOddCellUnderlay(ruleUnderlays, size) : undefined
  if (authoredOddCell) ruleUnderlays = undefined
  const grayOddEvenMarkers = authoredGrayOddEven ? readGrayOddEvenMarkers(ruleUnderlays, size) : undefined
  if (grayOddCircleMarkerCount === 1 && grayOddEvenMarkers?.some(marker => marker.parity !== 'odd')) {
    throw new Error('The SudokuPad odd-circle markers are missing or unsupported.')
  }
  const thermometerCells = new Set<number>()
  const seenPalindromes = new Set<string>()
  const rules: SizedConstraintRule[] = []
  if (algebraicKillerRule) rules.push(algebraicKillerRule)
  if (authoredMarkedDiagonal) rules.push({ type: 'diagonal', diagonal: 'main' })
  if (oddCell !== undefined) rules.push({ type: 'parity', parity: 'odd', cells: [oddCell] })
  if (productRule) rules.push(productRule)
  rules.push(...shadedRegionRules)
  if (cornerDigits.length) rules.push({
    type: 'digit-count', cells: [0, size - 1, size * (size - 1), size ** 2 - 1], digit: cornerDigits[0], minimum: 1,
  })
  if (authoredAntiKing) rules.push({ type: 'anti-king' })
  if (authoredAntiKnight) rules.push({ type: 'anti-knight' })
  if (authoredNonConsecutive) rules.push({ type: 'non-consecutive' })
  if (ambiguityZipper) {
    const zipperLines = readLayeredZipper(lines, overlays, ruleUnderlays, size, '?')
    const types: SizedLineType[] = [
      { type: 'entropic', groups: [[1, 2], [3, 4], [5, 6]] },
      { type: 'region-sum' },
      { type: 'renban' },
    ]
    rules.push(...zipperLines, { type: 'line-assignments', paths: zipperLines.map(line => line.cells), types })
  }
  if (dualZipper) {
    for (const zipper of readLayeredZipper(lines, overlays, ruleUnderlays, size, 'S')) {
      rules.push(zipper, { type: 'region-sum', cells: zipper.cells })
    }
    rules.push({ type: 'digit-restriction', cells: [0], digits: [1, 4], shape: 'square' })
  }
  if (zipperZipper) rules.push(...readZipperZipperLines(lines, ruleUnderlays, size))
  if (authoredKiller && !authoredAlgebraicKiller) {
    if (!Array.isArray(killerCages) || !killerCages.length || killerCages.length > size ** 2) throw new Error('The SudokuPad Killer cages are missing.')
    if (singleKillerDeclarations.length === 1 && (killerCages.length !== 1 || !record(killerCages[0]) ||
      !Array.isArray(killerCages[0].cells) || killerCages[0].cells.length !== singleKillerDeclarations[0].cells ||
      killerCages[0].value !== singleKillerDeclarations[0].sum)) {
      throw new Error('The SudokuPad Killer cage does not match its declared size and sum.')
    }
    const noSumCages: SizedConstraintRule[] = []
    const summedCages = killerCages.flatMap(cage => {
      if (!record(cage) || Object.keys(cage).some(key => !['cells', 'value', 'unique', 'outlineC', 'fontC'].includes(key)) ||
        !Array.isArray(cage.cells) || cage.unique !== true ||
        cage.outlineC !== undefined && (typeof cage.outlineC !== 'string' || !/^#(?:[\da-f]{3,4}|[\da-f]{6}(?:[\da-f]{2})?)$/i.test(cage.outlineC)) ||
        cage.fontC !== undefined && (typeof cage.fontC !== 'string' || !/^#(?:[\da-f]{3,4}|[\da-f]{6}(?:[\da-f]{2})?)$/i.test(cage.fontC))) {
        throw new Error('This SudokuPad export has an unsupported Killer cage.')
      }
      const cells = cage.cells.map(cell => boardCell(cell, size))
      if (cage.value === undefined) {
        const optionalSumRule = clauses.some(clause => /^If a number is shown, that is the sum of the cage\.$/i.test(clause))
        if (!optionalSumRule || cells.length !== size || new Set(cells).size !== cells.length) {
          throw new Error('This SudokuPad export has an unsupported unsummed Killer cage.')
        }
        noSumCages.push({ type: 'extra-house', cells })
        return []
      }
      if (typeof cage.value !== 'number') throw new Error('This SudokuPad export has an unsupported Killer cage.')
      return [{ cells, sum: cage.value }]
    })
    if (summedCages.length) rules.push({ type: 'killer-cages', cages: summedCages })
    rules.push(...noSumCages)
  } else if (authoredNoRepeatCages) {
    rules.push(...readNoRepeatCages(sourceCages, grid))
  } else if (!authoredAlgebraicKiller && sourceCages !== undefined && !productRule && !authoredShadedRegions &&
    (!Array.isArray(sourceCages) || sourceCages.length > 0)) {
    throw new Error('This SudokuPad puzzle contains unsupported rules or markings.')
  }
  if (lines !== undefined && (!Array.isArray(lines) || lines.length > 128)) {
    throw new Error('This SudokuPad export has unsupported lines.')
  }
  if (underlays !== undefined && (!Array.isArray(underlays) || underlays.length > 128 ||
    (!authoredAnyThermometers && !dualZipper && !ambiguityZipper && !zipperZipper && !!ruleUnderlays?.length))) {
    throw new Error('This SudokuPad export has unsupported underlays.')
  }
  if (grayOddEvenMarkers) {
    const thermometerBulbs = new Set<Record<string, unknown>>()
    if (authoredAnyThermometers && Array.isArray(lines)) {
      for (const line of lines) {
        if (!record(line) || typeof line.color !== 'string' || !Array.isArray(line.wayPoints)) continue
        const path = readPath(line.wayPoints, size, size)
        const endpoints = [path[0], path.at(-1)]
        const matches = grayOddEvenMarkers.filter(marker => marker.parity === 'odd' && marker.color === line.color &&
          endpoints.includes(marker.cell))
        if (matches.length) {
          for (const marker of matches) thermometerBulbs.add(marker.underlay)
          if (matches.length === 1) for (const cell of path) thermometerCells.add(cell)
        }
      }
    }
    ruleUnderlays = (ruleUnderlays ?? []).filter(underlay => thermometerBulbs.has(underlay as Record<string, unknown>))
  }
  const bulbs = (dualZipper || ambiguityZipper || zipperZipper ? [] : ruleUnderlays ?? []).map(bulb => {
    if (!record(bulb) || Object.keys(bulb).some(key => !['center', 'width', 'height', 'rounded', 'backgroundColor', 'borderColor', 'stroke'].includes(key)) ||
      (bulb.stroke !== undefined && (!compactBulbs || bulb.stroke !== 'none')) || bulb.rounded !== true || typeof bulb.width !== 'number' || bulb.width !== bulb.height || bulb.width <= 0 || bulb.width > 1 ||
      typeof bulb.backgroundColor !== 'string' || bulb.borderColor !== undefined && bulb.borderColor !== bulb.backgroundColor) {
      throw new Error('This SudokuPad export has an unsupported thermometer bulb.')
    }
    return { cell: boardCell(bulb.center, size, 0.5), color: bulb.backgroundColor }
  })
  const usedBulbs = new Set<number>()
  if (authoredCountingCircles) {
    if (fixedCircleArtwork) {
      rules.push(countingCirclesRule(fixedCircleArtwork.cells, size, fixedCircleArtwork.circleDigits))
      remainingOverlays = undefined
    } else if (parsedCountingCircles) {
      rules.push(countingCirclesRule(parsedCountingCircles.cells, size))
    } else {
      throw new Error('This SudokuPad puzzle has unsupported Counting Circles markings.')
    }
  }
  let singleArrows: SizedConstraintRule[] = []
  if (authoredArrows) {
    if (!Array.isArray(remainingOverlays) || remainingOverlays.length > 256) throw new Error('This SudokuPad export has invalid arrow bulbs.')
    const parsed = readArrows(arrows, remainingOverlays, size, zeroBase ? 2 * size - 1 : size)
    singleArrows = parsed.rules
    if (authoredAllArrowsGiven && singleArrows.some(rule => !isStraightArrow(rule, size))) {
      throw new Error('The All Arrows Are Given rule requires straight, orthogonal arrows.')
    }
    remainingOverlays = parsed.unused.length ? parsed.unused : undefined
  } else if (arrows !== undefined) throw new Error('This SudokuPad puzzle contains unsupported rules or markings.')
  if (authoredAllArrowsGiven) rules.push({ type: 'all-arrows-given' })
  if (authoredSun || authoredFallingRocks) {
    if (!Array.isArray(remainingOverlays) || remainingOverlays.length > 256) {
      throw new Error('The SudokuPad colored pair clues are missing.')
    }
    const parsed = readSunAndRockClues(remainingOverlays, size, authoredSun, authoredFallingRocks)
    rules.push(...parsed.rules)
    remainingOverlays = parsed.unused.length ? parsed.unused : undefined
  }
  const doubleCircles = new Map<string, number>()
  const usedDoubleCircles = new Set<number>()
  const splitPeaLineColors = new Set((Array.isArray(lines) ? lines : []).flatMap(line =>
    record(line) && typeof line.color === 'string' ? [line.color.toLowerCase()] : []))
  const splitPeaCircles = authoredSplitPeas && Array.isArray(remainingOverlays)
    ? readArrowCircles(remainingOverlays).filter(circle => circle.radius > .25 && splitPeaLineColors.has(circle.color)) : []
  const splitPeaCircleIndexes = new Set(splitPeaCircles.map(circle => circle.index))
  const usedSplitPeaCircles = new Set<number>()
  const productSumSquares = authoredProductSums
    ? readProductSumSquares(Array.isArray(remainingOverlays) ? remainingOverlays : [], size, splitPeaLineColors)
    : []
  const productSumLineColors = new Set(productSumSquares.map(square => square.color))
  const usedProductSumSquares = new Set<number>()
  if (authoredDoubleArrows && Array.isArray(remainingOverlays) && remainingOverlays.length <= 256) {
    for (const { center, color, index, radius } of readArrowCircles(remainingOverlays)) {
      if (radius <= .25 || splitPeaCircleIndexes.has(index)) continue
      const key = `${color}:${boardCell(center, size, .5)}`
      if (doubleCircles.has(key)) throw new Error('Two Double Arrow circles share a cell and color.')
      doubleCircles.set(key, index)
    }
  }
  const betweenCircles = authoredBetween && Array.isArray(remainingOverlays)
    ? readArrowCircles(remainingOverlays).filter(circle => !splitPeaCircleIndexes.has(circle.index)) : []
  const usedBetweenCircles = new Set<number>()
  const everyStrokeIsTen = clauses.some(clause => allTenLines.test(clause)) &&
    !authoredPalindrome && !authoredParityLine && !authoredZipper && !authoredRegionSum && !authoredRenban &&
    !authoredEntropic && !authoredAnyThermometers && !authoredWhispers && !authoredBetween &&
    !authoredDoubleArrows && !authoredSplitPeas && !authoredProductSums
  const grayStroke = /^#(?:([0-9a-f])\1\1f?|([0-9a-f]{2})\2\2(?:ff)?)$/i
  const explicitGrayTen = clauses.some(clause => grayTenLines.test(clause))
  for (const line of authoredQuadArrows || dualZipper || ambiguityZipper || zipperZipper || authoredMarkedDiagonal ? [] : lines ?? []) {
    if (!record(line) || Object.keys(line).some(key => !['wayPoints', 'color', 'thickness'].includes(key)) ||
      typeof line.color !== 'string' || typeof line.thickness !== 'number' || line.thickness <= 0) {
      throw new Error('This SudokuPad export has an unsupported line.')
    }
    const mayBeRegionSum = authoredRegionSum &&
      ((!authoredAnyThermometers && !authoredRenban && !authoredDoubleArrows && !authoredSplitPeas && !authoredWhispers && !authoredPalindrome && !authoredParityLine) || /^#2ecbff(?:ff)?$/i.test(line.color))
    const mayBeRenban = authoredRenban &&
      ((!authoredAnyThermometers && !authoredRegionSum && !authoredDoubleArrows && !authoredSplitPeas && !authoredWhispers && !authoredPalindrome && !authoredParityLine) || /^#f067f0(?:ff)?$/i.test(line.color))
    const whisperMin = sudokuPadWhispersMinimum(line.color, whisperStatements)
    const mayBeWhispers = authoredWhispers && whisperMin !== undefined && whispersClauses.includes(whisperMin)
    const unrestrictedPalindromeColors = authoredMultiColorPalindrome && !authoredAnyThermometers && !authoredRenban && !authoredRegionSum && !authoredDoubleArrows && !authoredSplitPeas && !authoredWhispers && !authoredParityLine && !authoredBetween && !authoredEntropic && !authoredZipper
    const mayBePalindrome = authoredPalindrome && (unrestrictedPalindromeColors || /^(?:#([a-f\d])\1\1f?|#([a-f\d]{2})\2\2(?:ff)?)$/i.test(line.color))
    const path = readPath(line.wayPoints, size, mayBeRegionSum || mayBePalindrome || authoredDoubleArrows || authoredSplitPeas || authoredProductSums || authoredEntropic || authoredBetween || authoredTen ? size ** 2 + 1 : size)
    if (authoredSplitPeas) {
      const color = line.color.toLowerCase()
      const circleByCell = new Map<number, number>()
      for (const circle of splitPeaCircles) {
        if (circle.color !== color) continue
        const cell = boardCell(circle.center, size, .5)
        if (circleByCell.has(cell)) throw new Error('Two Split Pea circles share a cell and color.')
        circleByCell.set(cell, circle.index)
      }
      const closed = path.length > 2 && path[0] === path.at(-1)
      const cells = closed ? path.slice(0, -1) : path
      const markers = cells.flatMap((cell, index) => {
        const circle = circleByCell.get(cell)
        return circle === undefined ? [] : [{ index, circle }]
      })
      if (markers.length) {
        if (closed || markers.length < 2 || markers[0].index !== 0 || markers.at(-1)!.index !== cells.length - 1) {
          throw new Error('Every Split Pea line must connect its endpoint circles.')
        }
        for (let index = 0; index < markers.length - 1; index++) {
          const start = markers[index].index
          const end = markers[index + 1].index
          const segment = cells.slice(start, end + 1)
          if (segment.length < 3 || new Set(segment).size !== segment.length) {
            throw new Error('Each Split Pea segment needs an interior path with no repeated cells.')
          }
          rules.push({ type: 'split-pea', ends: [segment[0], segment.at(-1)!], cells: segment.slice(1, -1) })
          usedSplitPeaCircles.add(markers[index].circle)
          usedSplitPeaCircles.add(markers[index + 1].circle)
        }
        continue
      }
    }
    if (authoredProductSums && productSumLineColors.has(line.color.toLowerCase())) {
      const color = line.color.toLowerCase()
      const squareByCell = new Map<number, number>()
      for (const square of productSumSquares) {
        if (square.color !== color) continue
        const cell = boardCell(square.center, size, .5)
        if (squareByCell.has(cell)) throw new Error('Two Product-Sum squares share a cell and color.')
        squareByCell.set(cell, square.index)
      }
      const closed = path.length > 2 && path[0] === path.at(-1)
      const cells = closed ? path.slice(0, -1) : path
      const markers = cells.flatMap((cell, index) => {
        const square = squareByCell.get(cell)
        return square === undefined ? [] : [{ index, square }]
      })
      if (markers.length < 2 || closed || markers[0].index !== 0 || markers.at(-1)!.index !== cells.length - 1) {
        throw new Error('Every Product-Sum line must connect its endpoint squares.')
      }
      for (let index = 0; index < markers.length - 1; index++) {
        const start = markers[index].index
        const end = markers[index + 1].index
        const segment = cells.slice(start, end + 1)
        if (segment.length < 3 || new Set(segment).size !== segment.length) {
          throw new Error('Each Product-Sum segment needs an interior path with no repeated cells.')
        }
        rules.push({ type: 'product-sum', ends: [segment[0], segment.at(-1)!], cells: segment.slice(1, -1) })
        usedProductSumSquares.add(markers[index].square)
        usedProductSumSquares.add(markers[index + 1].square)
      }
      continue
    }
    if (authoredBetween) {
      const color = line.color.toLowerCase()
      const circleByCell = new Map<number, number>()
      for (const circle of betweenCircles) {
        if (circle.color !== color) continue
        const cell = boardCell(circle.center, size, .5)
        if (circleByCell.has(cell)) throw new Error('Two Between line circles share a cell and color.')
        circleByCell.set(cell, circle.index)
      }
      const closed = path.length > 2 && path[0] === path.at(-1)
      const cells = closed ? path.slice(0, -1) : path
      if (new Set(cells).size !== cells.length) throw new Error('A Between line path repeats a cell.')
      const markers = cells.flatMap((cell, index) => {
        const circle = circleByCell.get(cell)
        return circle === undefined ? [] : [{ index, circle }]
      })
      if (!markers.length) {
        // Other authored line families may share the same export with Between.
        // Only paths that actually meet a matching circle use this rule.
      } else {
        if (markers.length < (closed ? 3 : 2) || !closed && (markers[0].index !== 0 || markers.at(-1)!.index !== cells.length - 1)) {
          throw new Error('Every Between line segment must connect two marked circles.')
        }
        for (let index = 0; index < markers.length - (closed ? 0 : 1); index++) {
          const start = markers[index].index
          const end = markers[(index + 1) % markers.length].index
          const segment = [cells[start]]
          let cursor = start
          while (cursor !== end) {
            cursor = (cursor + 1) % cells.length
            segment.push(cells[cursor])
            if (segment.length > cells.length) throw new Error('A Between line path has invalid circle order.')
          }
          if (segment.length < 3) throw new Error('Each Between line segment needs an interior cell.')
          rules.push({ type: 'between', cells: segment })
          usedBetweenCircles.add(markers[index].circle)
          usedBetweenCircles.add(markers[(index + 1) % markers.length].circle)
        }
        continue
      }
    }
    if (authoredEntropic && /^#(?:fcaf|fcafff?)$/i.test(line.color)) {
      if (path.length < 3) throw new Error('An Entropic Line must contain at least three cells.')
      rules.push({ type: 'entropic', cells: path, groups: entropicGroups! })
      continue
    }
    if (authoredParityLine && /^#(?:f66f?|ff6666(?:ff)?|f00f?|ff0000(?:ff)?)$/i.test(line.color)) {
      rules.push({ type: 'parity-line', cells: path })
      continue
    }
    if (doubleCircles.size) {
      const color = line.color.toLowerCase()
      const circle = (cell: number) => doubleCircles.get(`${color}:${cell}`)
      const first = circle(path[0])
      if (first !== undefined && circle(path[path.length - 1]) !== undefined) {
        let start = 0
        usedDoubleCircles.add(first)
        for (let index = 1; index < path.length; index++) {
          const endpoint = circle(path[index])
          if (endpoint === undefined) continue
          usedDoubleCircles.add(endpoint)
          rules.push({ type: 'double-arrow', ends: [path[start], path[index]], cells: path.slice(start + 1, index) })
          start = index
        }
        continue
      }
    }
    // This compact export convention uses a darker, unbordered bulb.
    const compactShaft = compactBulbs && /^#(?:ccc|cccccc(?:ff)?)$/i.test(line.color)
    const matching = bulbs.flatMap((bulb, index) => {
      const matchesColor = bulb.color === line.color || (compactShaft && /^#(?:999|999999(?:ff)?)$/i.test(bulb.color))
      return matchesColor && (bulb.cell === path[0] || bulb.cell === path.at(-1)) ? [index] : []
    })
    if (matching.length === 1) {
      const [bulbIndex] = matching
      const bulb = bulbs[bulbIndex]!
      usedBulbs.add(bulbIndex)
      rules.push({ type: authoredSlowThermometers ? 'slow-thermometer' : 'thermometer', cells: bulb.cell === path[0] ? path : path.reverse() })
    } else if (matching.length === 0 && (everyStrokeIsTen || explicitGrayTen && grayStroke.test(line.color)) && !authoredPalindrome) {
      rules.push({ type: 'ten-line', cells: path, color: line.color })
    } else if (matching.length === 0 && mayBeRegionSum) {
      const unique = [...new Set(path)]
      const cells = closedRegionSumCells(unique, [path], cell => gridRegionIndex(grid, cell))
      rules.push({ type: 'region-sum', cells, ...(unique.length !== path.length || cells !== unique ? { segments: [path] } : {}) })
    } else if (matching.length === 0 && mayBeRenban) {
      rules.push({ type: 'renban', cells: path })
    } else if (matching.length === 0 && mayBePalindrome) {
      const reverse = [...path].reverse()
      const key = JSON.stringify(path.join(',') < reverse.join(',') ? path : reverse)
      if (!seenPalindromes.has(key)) {
        seenPalindromes.add(key)
        if (path.some((cell, index) => index > 0 && !gridCellsShareEdge(path[index - 1]!, cell, size))) {
          rules.push({
            type: 'constraint-alternatives',
            family: 'diagonal-palindrome',
            choices: [[{ type: 'clone', groups: Array.from({ length: Math.floor(path.length / 2) }, (_, index) =>
              [path[index]!, path[path.length - index - 1]!]) }]],
            displayRules: [{ type: 'palindrome', cells: path }],
          })
        } else {
          rules.push({ type: 'palindrome', cells: path })
        }
      }
    } else if (matching.length === 0 && mayBeWhispers) {
      rules.push({ type: 'whispers', cells: path, minDifference: whisperMin! })
    } else {
      throw new Error(authoredAnyThermometers ? 'A thermometer bulb must identify exactly one end of its path.'
        : 'This SudokuPad puzzle has markings without supported rules.')
    }
  }
  if (grayOddEvenMarkers) {
    const oddCells = grayOddEvenMarkers.filter(marker => marker.parity === 'odd' && !thermometerCells.has(marker.cell))
      .map(marker => marker.cell).sort((a, b) => a - b)
    const evenCells = grayOddEvenMarkers.filter(marker => marker.parity === 'even')
      .map(marker => marker.cell).sort((a, b) => a - b)
    if (!oddCells.length && !evenCells.length) {
      throw new Error('The SudokuPad gray odd/even markers are missing or unsupported.')
    }
    if (oddCells.length) rules.push({ type: 'parity', parity: 'odd', cells: oddCells })
    if (evenCells.length) rules.push({ type: 'parity', parity: 'even', cells: evenCells })
  }
  rules.push(...singleArrows)
  if (authoredBetween) {
    const unused = betweenCircles.filter(circle => !usedBetweenCircles.has(circle.index))
    if (unused.length) throw new Error('A Between line circle is not connected to a line.')
    if (!rules.some(rule => rule.type === 'between')) throw new Error('The SudokuPad Between lines are missing.')
  }
  if (authoredSplitPeas) {
    const unused = splitPeaCircles.filter(circle => !usedSplitPeaCircles.has(circle.index))
    if (unused.length || !rules.some(rule => rule.type === 'split-pea')) {
      throw new Error('The SudokuPad Split Pea circles are missing or disconnected from a line.')
    }
  }
  if (authoredProductSums) {
    const unused = productSumSquares.filter(square => !usedProductSumSquares.has(square.index))
    if (unused.length || !rules.some(rule => rule.type === 'product-sum')) {
      throw new Error('The SudokuPad Product-Sum squares are missing or disconnected from a line.')
    }
  }
  const usedLineMarkerOverlays = new Set([...usedBetweenCircles, ...usedDoubleCircles, ...usedSplitPeaCircles, ...usedProductSumSquares])
  if (usedLineMarkerOverlays.size && Array.isArray(remainingOverlays)) {
    const unused = remainingOverlays.filter((_, index) => !usedLineMarkerOverlays.has(index))
    remainingOverlays = unused.length ? unused : undefined
  }
  if (fixedCircleArtwork && authoredXv) {
    rules.push({ type: 'xv', ten: { pairs: fixedCircleArtwork.tenPairs } })
  } else if (authoredXv || authoredSandwich) {
    const parsed = readXvAndSandwichOverlays(remainingOverlays, size, authoredXv, authoredSandwich,
      negativeXv, negativeX, hasPositiveXv)
    rules.push(...parsed.rules)
    remainingOverlays = parsed.unused
  }
  if (authoredCornerKropki) {
    if (!Array.isArray(remainingOverlays)) throw new Error('The SudokuPad Quadruple Kropki dots are missing.')
    const parsed = readCornerKropki(remainingOverlays, size)
    rules.push(parsed.rule)
    remainingOverlays = parsed.unused.length ? parsed.unused : undefined
  }
  if (authoredQuadruple) {
    if (!Array.isArray(remainingOverlays)) throw new Error('The SudokuPad Quadruple clues are missing.')
    const parsed = readQuadrupleOverlays(remainingOverlays, size)
    rules.push(...parsed.rules)
    if (authoredQuadArrows) {
      rules.push(readQuadArrowLines(lines, parsed.rules.filter((rule): rule is Extract<SizedConstraintRule, { type: 'quadruple' }> =>
        rule.type === 'quadruple'), size))
    }
    remainingOverlays = parsed.unused.length ? parsed.unused : undefined
  }
  if (authoredKropki) rules.push(readKropkiDots(remainingOverlays, size,
    { white: hasWhiteKropkiRule, black: hasBlackKropkiRule }))
  else if (remainingOverlays !== undefined) throw new Error('This SudokuPad puzzle contains unsupported rules or markings.')
  if (bulbs.some((_, index) => !usedBulbs.has(index)) || authoredThermometers !== rules.some(rule => rule.type === 'thermometer') ||
    authoredSlowThermometers !== rules.some(rule => rule.type === 'slow-thermometer') ||
    authoredWhispers !== rules.some(rule => rule.type === 'whispers') ||
    authoredXv !== rules.some(rule => rule.type === 'xv') || authoredSandwich !== rules.some(rule => rule.type === 'sandwich') ||
    authoredCornerKropki !== rules.some(rule => rule.type === 'corner-kropki') ||
    authoredQuadruple !== rules.some(rule => rule.type === 'quadruple') ||
    authoredQuadArrows !== rules.some(rule => rule.type === 'constraint-alternatives' && rule.family === 'quad-arrows') ||
    authoredCountingCircles !== rules.some(rule => rule.type === 'constraint-alternatives' && rule.family === 'counting-circles') ||
    authoredNoRepeatCages !== rules.some(rule => rule.type === 'constraint-alternatives' && rule.family === 'no-repeat-cages') ||
    authoredShadedRegions !== (shadedRegionRules.length > 0) ||
    shadedNoRepeatCount > 1 || multiColorPalindromeCount > 1 || quadrupleCount > 1 ||
    authoredRenban !== rules.some(rule => rule.type === 'renban') ||
    authoredDoubleArrows !== rules.some(rule => rule.type === 'double-arrow') ||
    authoredSplitPeas !== rules.some(rule => rule.type === 'split-pea') ||
    authoredProductSums !== rules.some(rule => rule.type === 'product-sum') ||
    authoredBetween !== rules.some(rule => rule.type === 'between') ||
    authoredAntiKing !== rules.some(rule => rule.type === 'anti-king') ||
    authoredAntiKnight !== rules.some(rule => rule.type === 'anti-knight') ||
    authoredKiller !== rules.some(rule => rule.type === 'killer-cages' ||
      rule.type === 'constraint-alternatives' && rule.family === 'shared-algebraic-killer-total') ||
    authoredNonConsecutive !== rules.some(rule => rule.type === 'non-consecutive') ||
    authoredEntropic !== rules.some(rule => rule.type === 'entropic') ||
    !!productRule !== rules.some(rule => rule.type === 'product-cage') ||
    !!cornerDigits.length !== rules.some(rule => rule.type === 'digit-count') ||
    authoredPalindrome !== rules.some(rule => rule.type === 'palindrome' ||
      rule.type === 'constraint-alternatives' && rule.family === 'diagonal-palindrome') ||
    authoredAllArrowsGiven !== rules.some(rule => rule.type === 'all-arrows-given') ||
    allArrowsGivenCount > 1 || authoredAllArrowsGiven && (!authoredArrows || size !== 6 || zeroBase) ||
    authoredParityLine !== rules.some(rule => rule.type === 'parity-line') ||
    clauses.some(clause => namedEntropicRule.test(clause)) && rules.filter(rule => rule.type === 'entropic').length !== 2 ||
    authoredRegionSum !== rules.some(rule => rule.type === 'region-sum') ||
    authoredZipper !== rules.some(rule => rule.type === 'zipper') || authoredTen !== rules.some(rule => rule.type === 'ten-line') || !isSizedRuleList(rules, grid) ||
    (isMiniGrid(grid) && !rules.length)) {
    throw new Error('This SudokuPad export has incomplete or invalid lines.')
  }
  const { title, author } = metadata
  const sourceSolution = metadata.solution
  let solution: string | undefined
  if (sourceSolution !== undefined) {
    if (typeof sourceSolution !== 'string' &&
      (typeof sourceSolution !== 'number' || !Number.isSafeInteger(sourceSolution) || sourceSolution < 0)) {
      throw new Error('This SudokuPad export has an invalid authored solution.')
    }
    const sourceDigits = String(sourceSolution)
    solution = zeroBase ? Array.from(sourceDigits, digit =>
      /^\d$/.test(digit) ? positionSymbol(Number(digit) + 1) : '').join('') : sourceDigits
  }
  if (solution !== undefined && (!isGridText(solution, grid) || solution.includes('0'))) {
    throw new Error('This SudokuPad export has an invalid authored solution.')
  }
  if (authoredHalvers) {
    const regionSumRules = rules.filter((rule): rule is Extract<VariantRule, { type: 'region-sum' }> =>
      rule.type === 'region-sum')
    const variantRules: VariantRule[] = [...regionSumRules, { type: 'halvers' }]
    const puzzle: VariantPuzzle = { version: 1, givens, rules: variantRules }
    if (halversRuleCount !== 1 || size !== 9 || grid !== CLASSIC_GRID || !authoredRegionSum ||
      regionSumRules.length !== rules.length || !regionSumRules.length || !isPlayablePuzzle('mixed', puzzle)) {
      throw new Error('This SudokuPad Halvers export has unsupported rules or markings.')
    }
    return {
      givens,
      variant: { id: 'mixed', puzzle, author: typeof author === 'string' ? author.trim().slice(0, 72) || undefined : undefined },
      title: typeof title === 'string' ? title.trim().slice(0, 72) || undefined : undefined,
      authoredSolution: solution,
      ...(solution !== undefined && { authoredSolutionOnly: true as const }),
    }
  }
  if (zipperZipper) {
    const variantRules: VariantRule[] = [
      ...rules.filter((rule): rule is Extract<VariantRule, { type: 'zipper' | 'kropki' }> =>
        rule.type === 'zipper' || rule.type === 'kropki'),
      { type: 'doublers' },
    ]
    const puzzle: VariantPuzzle = { version: 1, givens, rules: variantRules }
    if (rules.filter(rule => rule.type === 'zipper').length !== 11 ||
      rules.some(rule => rule.type !== 'zipper' && rule.type !== 'kropki') ||
      rules.filter(rule => rule.type === 'kropki').length !== 1 || !isPlayablePuzzle('mixed', puzzle)) {
      throw new Error('This Zipper Zipper export has incomplete or invalid clues.')
    }
    return {
      givens,
      variant: { id: 'mixed', puzzle, author: typeof author === 'string' ? author.trim().slice(0, 72) || undefined : undefined },
      title: typeof title === 'string' ? title.trim().slice(0, 72) || undefined : undefined,
      authoredSolution: solution,
      ...(solution !== undefined && { authoredSolutionOnly: true as const }),
    }
  }
  // Validate the published completion against every imported rule; avoid an
  // expensive uniqueness search when a sparse authored puzzle includes it.
  return {
    grid, givens, sizedRules: rules, ...(sizedFog && { sizedFog }),
    title: typeof title === 'string' ? title.trim().slice(0, 72) || undefined : undefined,
    sizedAuthor: typeof author === 'string' ? author.trim().slice(0, 72) || undefined : undefined,
    authoredSolution: solution,
    ...(solution !== undefined && { authoredSolutionOnly: true as const }),
  }
}

type OutsideEnd = { direction: 'north' | 'east' | 'south' | 'west'; index: number }

/** Read the padded Penpa drawing of a Double Arrow with X-Sum end circles. */
export function readLinkedDoubleArrowSudokuPad(data: Record<string, unknown>) {
  const { cells, regions, metadata, overlays, underlays, lines, cages } = data
  if (Object.keys(data).some(key => !['id', 'cells', 'regions', 'metadata', 'overlays', 'underlays', 'lines', 'cages'].includes(key)) ||
    !record(metadata) || Object.keys(metadata).some(key => !['title', 'author', 'rules', 'solution', 'source'].includes(key)) ||
    typeof metadata.rules !== 'string' ||
    cages !== undefined && (!Array.isArray(cages) || cages.length !== 0)) {
    throw new Error('This SudokuPad export has unsupported rules or markings.')
  }
  if (!Array.isArray(regions) || regions.length !== 4 && !isRectangularSize(regions.length)) {
    throw new Error('The outside circles need a supported rectangular Sudoku grid.')
  }
  const size = regions.length
  const canvas = size + 2
  const rulesText = metadata.rules.trim().split(/\n\s*\n/).map(clause => clause.replace(/\s+/g, ' '))
  if (rulesText.length !== 3 || rulesText[0].toLowerCase() !== `normal ${size}x${size} sudoku rules apply.` ||
    !/^The sum of the digits along a line is equal to the sum of the numbers in the circles at either end of the line\.$/i.test(rulesText[1]) ||
    !/^A clue outside the grid is the sum of the first X cells in the corresponding direction, where X is the digit in the cell next to the clue\.$/i.test(rulesText[2])) {
    throw new Error('This SudokuPad export has unsupported outside-clue rules.')
  }

  const insideCell = (canvasCell: number) => {
    const row = Math.floor(canvasCell / canvas)
    const column = canvasCell % canvas
    return row >= 1 && row <= size && column >= 1 && column <= size ? (row - 1) * size + column - 1 : undefined
  }
  if (!Array.isArray(cells) || cells.length !== canvas || cells.some(row => !Array.isArray(row) || row.length !== canvas)) {
    throw new Error('The outside-clue canvas does not match its grid.')
  }
  const givens = cells.flat().flatMap((cell, index) => {
    if (!record(cell) || Object.keys(cell).some(key => key !== 'value') ||
      cell.value !== undefined && (insideCell(index) === undefined || !Number.isInteger(cell.value) || Number(cell.value) < 1 || Number(cell.value) > size)) {
      throw new Error('The outside-clue canvas has an unsupported cell marking.')
    }
    return insideCell(index) === undefined ? [] : String(cell.value ?? 0)
  }).join('')

  const membership = Array<number>(size ** 2).fill(-1)
  for (const [index, region] of regions.entries()) {
    if (!Array.isArray(region) || region.length !== size) throw new Error('An authored region has the wrong size.')
    for (const point of region) {
      const cell = insideCell(boardCell(point, canvas))
      if (cell === undefined || membership[cell] !== -1) throw new Error('An authored region overlaps or lies outside the grid.')
      membership[cell] = index
    }
  }
  const grid = isRectangularSize(size) ? rectangularGridFromRegions(size, membership) : matchesRectangularRegions(MINI_GRID, membership) ? MINI_GRID : undefined
  if (!grid) throw new Error('The outside circles need a supported rectangular Sudoku grid.')

  if (underlays !== undefined && (!Array.isArray(underlays) || underlays.length > 1 ||
    underlays.some(mark => !record(mark) || mark.class !== 'board-position' || mark.backgroundColor !== '#FFFFFF00' ||
      mark.width !== canvas || mark.height !== canvas || boardCell(mark.center, canvas) !== canvas * (canvas / 2) + canvas / 2))) {
    throw new Error('The outside-clue canvas has an unsupported underlay.')
  }
  if (!Array.isArray(overlays) || !overlays.length || overlays.length > 4 * size ||
    !Array.isArray(lines) || !lines.length || lines.length > 128) {
    throw new Error('The outside Double Arrow circles or paths are missing.')
  }

  const circles = new Map<number, { end: OutsideEnd; color: string }>()
  for (const mark of overlays) {
    if (!record(mark) || Object.keys(mark).some(key => !['borderSize', 'borderColor', 'backgroundColor', 'rounded', 'center', 'width', 'height'].includes(key)) ||
      typeof mark.borderSize !== 'number' || mark.borderSize <= 0 || typeof mark.borderColor !== 'string' ||
      typeof mark.backgroundColor !== 'string' || !/^#(?:fff|ffffff)$/i.test(mark.backgroundColor) ||
      mark.rounded !== 1 || typeof mark.width !== 'number' || mark.width <= .5 || mark.width > 1 || mark.width !== mark.height) {
      throw new Error('An outside Double Arrow circle has an unsupported marking.')
    }
    const cell = boardCell(mark.center, canvas, .5)
    const row = Math.floor(cell / canvas), column = cell % canvas
    const corner = (row === 0 || row === canvas - 1) && (column === 0 || column === canvas - 1)
    const end: OutsideEnd | undefined = insideCell(cell) !== undefined || corner
      ? undefined : row === 0 ? { direction: 'south', index: column - 1 }
        : row === canvas - 1 ? { direction: 'north', index: column - 1 }
          : column === 0 ? { direction: 'east', index: row - 1 }
            : { direction: 'west', index: row - 1 }
    if (!end || circles.has(cell)) throw new Error('An outside Double Arrow circle has an invalid position.')
    circles.set(cell, { end, color: mark.borderColor.toLowerCase() })
  }

  const rules: SizedLinkedDoubleArrow[] = []
  const used = new Set<number>()
  for (const line of lines) {
    if (!record(line) || Object.keys(line).some(key => !['target', 'color', 'thickness', 'wayPoints'].includes(key)) ||
      typeof line.color !== 'string' || typeof line.thickness !== 'number' || line.thickness <= 0) {
      throw new Error('The outside-clue canvas has an unsupported line.')
    }
    const { wayPoints } = line
    if (line.target === 'cell-grids' && /^#(?:ffffff|000000)$/i.test(line.color) && Array.isArray(wayPoints) &&
      wayPoints.length >= 2 && wayPoints.every(isPoint) && wayPoints.slice(1).every(([row, column], index) => {
        const [previousRow, previousColumn] = wayPoints[index]
        return row === previousRow && Number.isInteger(row) || column === previousColumn && Number.isInteger(column)
      })) continue
    if (line.target !== 'overlay') throw new Error('The outside-clue canvas has an unsupported drawing.')
    const path = readPath(wayPoints, canvas, canvas ** 2 + 1)
    let start = circles.get(path[0])
    const color = line.color.toLowerCase()
    if (start?.color !== color) throw new Error('A Double Arrow path must start at a matching outside circle.')
    used.add(path[0])
    let interior: number[] = []
    for (const position of path.slice(1)) {
      const cell = insideCell(position)
      if (cell !== undefined) {
        interior.push(cell)
        continue
      }
      const finish = circles.get(position)
      if (finish?.color !== color || finish === start || !interior.length || new Set(interior).size !== interior.length) {
        throw new Error('A Double Arrow path must connect two different outside circles through valid grid cells.')
      }
      rules.push({ type: 'linked-double-arrow', ends: [start.end, finish.end], cells: interior })
      used.add(position)
      start = finish
      interior = []
    }
    if (interior.length) throw new Error('A Double Arrow path must end at an outside circle.')
  }
  if (!rules.length || rules.length > 128 || used.size !== circles.size) throw new Error('An outside circle is missing a Double Arrow path.')

  let authoredSolution: string | undefined
  if (metadata.solution !== undefined) {
    if (typeof metadata.solution !== 'string') throw new Error('The outside-clue canvas has an invalid authored solution.')
    authoredSolution = [...metadata.solution].filter((_, index) => insideCell(index) !== undefined).join('')
    if (metadata.solution.length !== canvas ** 2 || [...metadata.solution].some((digit, index) => insideCell(index) === undefined && digit !== '?') ||
      !isGridText(authoredSolution, grid) || authoredSolution.includes('0')) {
      throw new Error('The outside-clue canvas has an invalid authored solution.')
    }
  }
  const title = typeof metadata.title === 'string' ? metadata.title.trim().slice(0, 72) || undefined : undefined
  const sizedAuthor = typeof metadata.author === 'string' ? metadata.author.trim().slice(0, 72) || undefined : undefined
  return { grid, givens, sizedRules: rules, title, sizedAuthor, authoredSolution }
}

/** Read SudokuPad's native fog plus arrow clues as one playable variant. */
export function readFoggedDoubleArrowSudokuPad(data: Record<string, unknown>): ImportResult | undefined {
  const metadata = data.metadata
  if (!record(metadata) || typeof metadata.rules !== 'string') return undefined
  const fogText = 'The grid is covered in fog. Placing correct digits will clear the fog. No guessing is required.'
  const lineText = 'All lines belong to either standard arrows or double arrows. Arrows travel only orthogonal and neither branch nor overlap.'
  const lines = metadata.rules.trim().split(/\r?\n/).map(line => line.trim().replace(/\s+/g, ' ')).filter(Boolean)
  const hasFog = lines.some(line => line.toLowerCase() === fogText.toLowerCase())
  const hasLineFamily = lines.some(line => line.toLowerCase() === lineText.toLowerCase())
  if (!hasFog && !hasLineFamily) return undefined
  if (!hasFog || !hasLineFamily || !lines.some(line => line.toLowerCase() === 'standard sudoku rules apply.')) {
    throw new Error('This fogged Double Arrow puzzle has incomplete rule text.')
  }

  const cages = data.cages
  if (!Array.isArray(cages)) throw new Error('This fogged Double Arrow puzzle has no initial fog cells.')
  const fogCages = cages.filter(cage => record(cage) && cage.value === 'FOGLIGHT')
  if (!fogCages.length) throw new Error('This fogged Double Arrow puzzle has no initial fog cells.')
  const initialCells = new Set<number>()
  for (const cage of fogCages) {
    if (!record(cage) || Object.keys(cage).some(key => key !== 'cells' && key !== 'value') ||
      !Array.isArray(cage.cells) || !cage.cells.length) {
      throw new Error('This SudokuPad fog marker is malformed.')
    }
    for (const point of cage.cells) {
      const cell = boardCell(point, 9)
      if (initialCells.has(cell)) throw new Error('This SudokuPad fog marker repeats a cell.')
      initialCells.add(cell)
    }
  }

  const normalizedRules = lines
    .filter(line => line.toLowerCase() !== fogText.toLowerCase() && line.toLowerCase() !== lineText.toLowerCase())
    .map(line => line.toLowerCase() === 'standard sudoku rules apply.' ? 'Normal sudoku rules apply.' : line)
    .join('\n')
  const cleanData = {
    ...data,
    cages: cages.filter(cage => !record(cage) || cage.value !== 'FOGLIGHT'),
    metadata: { ...metadata, rules: normalizedRules },
  }
  const parsed = readSizedRuleSudokuPad(cleanData)
  if (parsed.grid !== CLASSIC_GRID || !parsed.sizedRules) {
    throw new Error('This fogged Double Arrow puzzle needs a standard 9 × 9 grid.')
  }

  const rules: VariantRule[] = []
  for (const rule of parsed.sizedRules) {
    if (rule.type === 'arrow' || rule.type === 'double-arrow' || rule.type === 'kropki') rules.push(rule)
    else throw new Error('This fogged Double Arrow puzzle has an unsupported clue.')
  }
  const arrows = rules.filter(rule => rule.type === 'arrow')
  const doubleArrows = rules.filter(rule => rule.type === 'double-arrow')
  const dots = rules.filter(rule => rule.type === 'kropki')
  if (!arrows.length || !doubleArrows.length || !dots.some(rule =>
    rule.type === 'kropki' && (rule.consecutive?.pairs?.length || rule.ratioTwo?.pairs?.length))) {
    throw new Error('This fogged Double Arrow puzzle is missing a declared clue.')
  }

  const pathUses = new Map<number, { endpoints: number; interiors: number }>()
  const paths = [
    ...arrows.map(rule => rule.type === 'arrow' ? [rule.circle, ...rule.cells] : []),
    ...doubleArrows.map(rule => rule.type === 'double-arrow' ? [rule.ends[0], ...rule.cells, rule.ends[1]] : []),
  ]
  for (const path of paths) {
    if (path.length < 2 || new Set(path).size !== path.length) {
      throw new Error('This fogged Double Arrow puzzle has an invalid path.')
    }
    for (const [index, cell] of path.entries()) {
      const use = pathUses.get(cell) ?? { endpoints: 0, interiors: 0 }
      if (index === 0 || index === path.length - 1) use.endpoints++
      else use.interiors++
      pathUses.set(cell, use)
      if (index === 0) continue
      const previous = path[index - 1]
      const distance = Math.abs(Math.floor(cell / 9) - Math.floor(previous / 9)) + Math.abs(cell % 9 - previous % 9)
      if (distance !== 1) throw new Error('This fogged Double Arrow puzzle has a non-orthogonal path.')
    }
  }
  if ([...pathUses.values()].some(use => use.interiors > 1 || use.endpoints > 2 ||
    use.interiors > 0 && use.endpoints > 0)) {
    throw new Error('This fogged Double Arrow puzzle has overlapping or branching paths.')
  }

  const givens = parsed.givens
  return {
    givens,
    variant: { id: 'mixed', puzzle: { version: 1, givens, rules }, fog: { initialCells: [...initialCells].sort((a, b) => a - b) } },
    title: parsed.title,
    sizedAuthor: parsed.sizedAuthor,
    ...(parsed.authoredSolution && { authoredSolution: parsed.authoredSolution }),
  }
}
