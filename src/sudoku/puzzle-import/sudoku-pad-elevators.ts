import type { AuthoredMark } from '../authored-artwork.ts'
import type { VariantRule } from '../engine.ts'

function reject(message: string): never {
  throw new Error(message)
}

function record(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function cellIndex(value: unknown) {
  if (!Array.isArray(value) || value.length !== 2 ||
    value.some(coordinate => typeof coordinate !== 'number' || !Number.isInteger(coordinate - .5) || coordinate < .5 || coordinate > 8.5)) {
    return reject('This SudokuPad Elevator marking is outside the grid.')
  }
  return (Number(value[0]) - .5) * 9 + Number(value[1]) - .5
}

export function readSudokuPadElevators(underlays: unknown) {
  if (!Array.isArray(underlays) || underlays.length > 128) {
    return reject('This SudokuPad puzzle is missing its Elevator markings.')
  }
  const cells: number[] = []
  const artwork: AuthoredMark[] = []
  const unused: unknown[] = []
  for (const underlay of underlays) {
    if (!record(underlay) || underlay.backgroundColor !== '#f4f4f499') {
      unused.push(underlay)
      continue
    }
    if (Object.keys(underlay).some(key =>
      !['angle', 'center', 'width', 'height', 'thickness', 'backgroundColor', 'borderColor'].includes(key)) ||
      !Array.isArray(underlay.center) || underlay.center.length !== 2 ||
      !underlay.center.every(value => typeof value === 'number' && Number.isFinite(value)) ||
      underlay.angle !== 0 || underlay.width !== .52 || underlay.height !== .92 || underlay.thickness !== 1.28 ||
      underlay.borderColor !== '#0009') {
      return reject('This SudokuPad export has an unsupported Elevator marking.')
    }
    const cell = cellIndex(underlay.center)
    if (cells.includes(cell) || cells.some(marked => marked % 9 === cell % 9)) {
      return reject('This SudokuPad export repeats an Elevator cell or column.')
    }
    cells.push(cell)
    artwork.push({
      type: 'tile', center: [cell % 9 + .5, Math.floor(cell / 9) + .5], size: .52, rotation: 0,
      color: '#f4f4f4', opacity: 153, borderColor: '#000000', borderThickness: .04,
    })
  }
  if (!cells.length) return reject('This SudokuPad puzzle is missing its Elevator markings.')
  return {
    rules: [{ type: 'elevator', cells, direction: 'south' } satisfies VariantRule],
    artwork,
    remainingUnderlays: unused.length ? unused : undefined,
  }
}
