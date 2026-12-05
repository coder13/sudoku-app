import type { AuthoredMark } from '../authored-artwork.ts'
import type { VariantRule } from '../engine.ts'
import { readPath } from '../sized-rule-sudoku-pad.ts'

type InequalityRule = Extract<VariantRule, { type: 'inequality' }>

type MarkingOptions = {
  hasNumberedRoom: boolean
  hasAlternatingParityLines: boolean
  hasSharedCells: boolean
  hasInequality: boolean
}

function reject(message: string): never {
  throw new Error(message)
}

function record(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function cellIndex(value: unknown) {
  if (!Array.isArray(value) || value.length !== 2 ||
    value.some(coordinate => !Number.isInteger(coordinate) || coordinate < 0 || coordinate > 8)) {
    return reject('This SudokuPad puzzle has an invalid cell reference.')
  }
  return Number(value[0]) * 9 + Number(value[1])
}

function halfCoordinate(value: number) {
  return Number.isInteger(value - .5)
}

function roomCells(row: number, column: number) {
  const rowInside = row >= .5 && row <= 8.5 && halfCoordinate(row)
  const columnInside = column >= .5 && column <= 8.5 && halfCoordinate(column)
  const rowIndex = Math.round(row - .5)
  const columnIndex = Math.round(column - .5)
  if (row === -.5 && columnInside) return Array.from({ length: 9 }, (_, index) => cellIndex([index, columnIndex]))
  if (row === 9.5 && columnInside) return Array.from({ length: 9 }, (_, index) => cellIndex([8 - index, columnIndex]))
  if (column === -.5 && rowInside) return Array.from({ length: 9 }, (_, index) => cellIndex([rowIndex, index]))
  if (column === 9.5 && rowInside) return Array.from({ length: 9 }, (_, index) => cellIndex([rowIndex, 8 - index]))
  return reject('A SudokuPad Numbered Room clue must sit on one edge of the grid.')
}

function inequalityPairKey(cells: readonly number[]) {
  return [...cells].sort((left, right) => left - right).join(':')
}

function readNumberedRoomOverlays(overlays: unknown, hasNumberedRoom: boolean, hasInequality: boolean) {
  if (!Array.isArray(overlays) || overlays.length > 256) {
    return reject('This SudokuPad puzzle is missing its Numbered Room or inequality markings.')
  }
  const rooms: VariantRule[] = []
  const inequalities: InequalityRule[] = []
  const unused: unknown[] = []
  const roomPaths = new Set<string>()
  const inequalityPairs = new Set<string>()
  for (const overlay of overlays) {
    if (!record(overlay)) return reject('This SudokuPad export has an unsupported Numbered Room or inequality marking.')
    if (typeof overlay.text === 'number') {
      if (!hasNumberedRoom) {
        unused.push(overlay)
        continue
      }
      if (Object.keys(overlay).some(key =>
        !['center', 'width', 'height', 'text', 'fontSize', 'fs', 'color', 'rounded'].includes(key)) ||
        !Array.isArray(overlay.center) || overlay.center.length !== 2 ||
        !overlay.center.every(value => typeof value === 'number' && Number.isFinite(value)) ||
        overlay.width !== 1 || overlay.height !== 1 || !Number.isInteger(overlay.text) || overlay.text < 1 || overlay.text > 9 ||
        (overlay.fontSize ?? overlay.fs) !== 32 || overlay.fontSize !== undefined && overlay.fs !== undefined ||
        overlay.color !== '#000000' || overlay.rounded !== true) {
        return reject('This SudokuPad export has an unsupported Numbered Room clue.')
      }
      const [row, column] = overlay.center as number[]
      const cells = roomCells(row, column)
      const key = cells.join(':')
      if (roomPaths.has(key)) return reject('This SudokuPad export repeats a Numbered Room clue.')
      roomPaths.add(key)
      rooms.push({ type: 'numbered-room', cells, digit: overlay.text })
      continue
    }
    if (overlay.text === 'v') {
      if (!hasInequality) {
        unused.push(overlay)
        continue
      }
      if (Object.keys(overlay).some(key =>
        !['center', 'width', 'height', 'stroke', 'text', 'fontSize', 'color', 'angle', 'rounded'].includes(key)) ||
        !Array.isArray(overlay.center) || overlay.center.length !== 2 ||
        !overlay.center.every(value => typeof value === 'number' && Number.isFinite(value)) ||
        overlay.width !== 0 || overlay.height !== .504 || overlay.stroke !== '#ffffff' || overlay.fontSize !== 15 ||
        overlay.color !== '#000000' || overlay.rounded !== true || ![0, 90, 180, 270].includes(Number(overlay.angle))) {
        return reject('This SudokuPad export has an unsupported inequality sign.')
      }
      const [row, column] = overlay.center as number[]
      let pair: number[]
      let less: number
      let greater: number
      if (Number.isInteger(row) && row >= 1 && row <= 8 && halfCoordinate(column) && column >= .5 && column <= 8.5 &&
        (overlay.angle === 0 || overlay.angle === 180)) {
        const columnIndex = Math.round(column - .5)
        const above = cellIndex([row - 1, columnIndex])
        const below = cellIndex([row, columnIndex])
        pair = [above, below]
        less = overlay.angle === 0 ? below : above
        greater = overlay.angle === 0 ? above : below
      } else if (halfCoordinate(row) && row >= .5 && row <= 8.5 && Number.isInteger(column) && column >= 1 && column <= 8 &&
        (overlay.angle === 90 || overlay.angle === 270)) {
        const rowIndex = Math.round(row - .5)
        const left = cellIndex([rowIndex, column - 1])
        const right = cellIndex([rowIndex, column])
        pair = [left, right]
        less = overlay.angle === 90 ? left : right
        greater = overlay.angle === 90 ? right : left
      } else {
        return reject('This SudokuPad inequality sign must sit between neighboring cells and point along their shared edge.')
      }
      const key = inequalityPairKey(pair)
      if (inequalityPairs.has(key)) return reject('This SudokuPad export repeats an inequality sign.')
      inequalityPairs.add(key)
      inequalities.push({ type: 'inequality', less, greater })
      continue
    }
    unused.push(overlay)
  }
  if (hasNumberedRoom && !rooms.length || hasInequality && !inequalities.length) {
    return reject('This SudokuPad puzzle is missing a declared Numbered Room or inequality clue.')
  }
  return { rooms, inequalities, inequalityPairs, unused }
}

function readNumberedRoomLines(lines: unknown, hasAlternatingParity: boolean, inequalityPairs: ReadonlySet<string>) {
  if (!Array.isArray(lines) || !lines.length || lines.length > 128) {
    return reject('This SudokuPad puzzle is missing its alternating-parity or inequality lines.')
  }
  const parityRules: VariantRule[] = []
  const inequalityLines = new Set<string>()
  for (const line of lines) {
    if (!record(line) || Object.keys(line).some(key => !['wayPoints', 'color', 'thickness'].includes(key)) ||
      typeof line.color !== 'string' || typeof line.thickness !== 'number' || line.thickness <= 0) {
      return reject('This SudokuPad puzzle has an unsupported alternating-parity or inequality line.')
    }
    if (line.color.toLowerCase() === '#f66f') {
      if (!hasAlternatingParity || line.thickness !== 9.6) return reject('This SudokuPad export has an undeclared red line.')
      const cells = readPath(line.wayPoints, 9, 82)
      if (new Set(cells).size !== cells.length) return reject('This SudokuPad alternating-parity line repeats a cell.')
      parityRules.push({ type: 'parity-line', cells })
      continue
    }
    if (line.color.toLowerCase() === '#ffffff') {
      if (!inequalityPairs.size || line.thickness !== 19.2) return reject('This SudokuPad export has an undeclared white line.')
      const cells = readPath(line.wayPoints, 9, 2)
      if (cells.length !== 2 || ![1, 9].includes(Math.abs(cells[0] - cells[1]))) {
        return reject('This SudokuPad inequality line does not join neighboring cells.')
      }
      const key = inequalityPairKey(cells)
      if (!inequalityPairs.has(key) || inequalityLines.has(key)) return reject('This SudokuPad inequality line does not match its sign.')
      inequalityLines.add(key)
      continue
    }
    return reject('This SudokuPad puzzle has an unsupported alternating-parity or inequality line.')
  }
  if (hasAlternatingParity && !parityRules.length || inequalityLines.size !== inequalityPairs.size) {
    return reject('This SudokuPad export has incomplete alternating-parity or inequality lines.')
  }
  return parityRules
}

function readNumberedRoomUnderlays(underlays: unknown, hasSharedCells: boolean, inequalities: readonly InequalityRule[]) {
  if (!Array.isArray(underlays) || underlays.length > 128) {
    return reject('This SudokuPad puzzle is missing its shared-cell or inequality markings.')
  }
  const artwork: AuthoredMark[] = []
  const sharedCells = new Set<number>()
  const inequalityCells = new Set<number>()
  const lessCells = new Set(inequalities.map(rule => rule.less))
  for (const underlay of underlays) {
    if (!record(underlay) || !Array.isArray(underlay.center) || underlay.center.length !== 2 ||
      !underlay.center.every(value => typeof value === 'number' && Number.isFinite(value))) {
      return reject('This SudokuPad export has an unsupported shared-cell or inequality marking.')
    }
    const [row, column] = underlay.center as number[]
    if (!halfCoordinate(row) || row < .5 || row > 8.5 || !halfCoordinate(column) || column < .5 || column > 8.5) {
      return reject('This SudokuPad marking must sit inside the grid.')
    }
    const cell = cellIndex([Math.round(row - .5), Math.round(column - .5)])
    if (underlay.backgroundColor === '#0002') {
      if (!hasSharedCells || Object.keys(underlay).some(key =>
        !['center', 'width', 'height', 'backgroundColor'].includes(key)) || underlay.width !== 1 || underlay.height !== 1 ||
        sharedCells.has(cell)) return reject('This SudokuPad export has an unsupported shared-cell marking.')
      sharedCells.add(cell)
      artwork.push({ type: 'tile', center: [column - .5, row - .5], size: 1, rotation: 0, color: '#000000', opacity: 34 })
      continue
    }
    if (underlay.backgroundColor === '#FFFFFF') {
      if (!inequalities.length || Object.keys(underlay).some(key =>
        !['center', 'width', 'height', 'rounded', 'backgroundColor'].includes(key)) || underlay.width !== .8 ||
        underlay.height !== .8 || underlay.rounded !== true || !lessCells.has(cell) || inequalityCells.has(cell)) {
        return reject('This SudokuPad inequality background does not match its sign.')
      }
      inequalityCells.add(cell)
      continue
    }
    return reject('This SudokuPad export has an unsupported shared-cell or inequality marking.')
  }
  if (hasSharedCells && !sharedCells.size || !hasSharedCells && sharedCells.size ||
    inequalities.length !== inequalityCells.size) {
    return reject('This SudokuPad export has incomplete shared-cell or inequality markings.')
  }
  return artwork
}

export function readSudokuPadNumberedRoomMarkings(
  overlays: unknown,
  lines: unknown,
  underlays: unknown,
  options: MarkingOptions,
) {
  const parsedOverlays = options.hasNumberedRoom || options.hasInequality
    ? readNumberedRoomOverlays(overlays, options.hasNumberedRoom, options.hasInequality)
    : { rooms: [], inequalities: [], inequalityPairs: new Set<string>(), unused: overlays }
  const parityRules = options.hasAlternatingParityLines || options.hasInequality
    ? readNumberedRoomLines(lines, options.hasAlternatingParityLines, parsedOverlays.inequalityPairs)
    : []
  const artwork = options.hasSharedCells || options.hasInequality
    ? readNumberedRoomUnderlays(underlays, options.hasSharedCells, parsedOverlays.inequalities)
    : []
  const consumesLines = options.hasAlternatingParityLines || options.hasInequality
  const consumesUnderlays = options.hasSharedCells || options.hasInequality
  return {
    rules: [...parsedOverlays.rooms, ...parsedOverlays.inequalities, ...parityRules],
    unusedOverlays: parsedOverlays.unused,
    remainingLines: consumesLines ? undefined : lines,
    remainingUnderlays: consumesUnderlays ? undefined : underlays,
    artwork,
  }
}
