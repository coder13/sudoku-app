import type { SizedConstraintAlternativesRule, SizedConstraintRule } from './engine.ts'
import { rectangularGridFromRegions } from './grid.ts'

type ReadQuadrupleOverlays = (overlays: unknown, size: number) => {
  rules: SizedConstraintRule[]
  unused: unknown[]
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function sameNumbers(a: readonly number[], b: readonly number[], tolerance = .002) {
  return a.length === b.length && a.every((value, index) => Math.abs(value - b[index]) <= tolerance)
}

function fail(): never {
  throw new Error('This SudokuPad puzzle has unsupported or incomplete shared Little Killer data.')
}

function readRay(arrow: unknown, size: number) {
  if (!record(arrow) || Object.keys(arrow).some(key => !['wayPoints', 'headLength', 'color', 'thickness'].includes(key)) ||
    Object.keys(arrow).length !== 4 || arrow.headLength !== .15 || arrow.color !== '#000000' || arrow.thickness !== 1.92 ||
    !Array.isArray(arrow.wayPoints) || arrow.wayPoints.length !== 2 ||
    arrow.wayPoints.some(point => !Array.isArray(point) || point.length !== 2 ||
      point.some(value => typeof value !== 'number' || !Number.isFinite(value)))) return fail()

  const [start, end] = arrow.wayPoints as [[number, number], [number, number]]
  const rowStep = end[0] - start[0], columnStep = end[1] - start[1]
  if (!rowStep || Math.abs(Math.abs(rowStep) - Math.abs(columnStep)) > .002) return fail()
  const outside = [
    start[0] < 0 ? 'north' : start[0] > size ? 'south' : undefined,
    start[1] < 0 ? 'west' : start[1] > size ? 'east' : undefined,
  ].filter((edge): edge is 'north' | 'south' | 'east' | 'west' => edge !== undefined)
  if (outside.length !== 1) return fail()
  const edge = outside[0]
  if (edge === 'north' && rowStep <= 0 || edge === 'south' && rowStep >= 0 ||
    edge === 'west' && columnStep <= 0 || edge === 'east' && columnStep >= 0) return fail()

  const lengthSquared = rowStep ** 2 + columnStep ** 2
  const length = Math.sqrt(lengthSquared)
  const centers: { cell: number; progress: number }[] = []
  for (let row = 0; row < size; row++) for (let column = 0; column < size; column++) {
    const deltaRow = row + .5 - start[0], deltaColumn = column + .5 - start[1]
    const progress = (deltaRow * rowStep + deltaColumn * columnStep) / lengthSquared
    const distance = Math.abs(deltaRow * columnStep - deltaColumn * rowStep) / length
    if (progress > 0 && distance <= .002) centers.push({ cell: row * size + column, progress })
  }
  centers.sort((a, b) => a.progress - b.progress)
  const cells = centers.map(({ cell }) => cell)
  const direction = rowStep < 0
    ? columnStep < 0 ? 'north-west' as const : 'north-east' as const
    : columnStep < 0 ? 'south-west' as const : 'south-east' as const
  if (cells.length !== 2) return fail()
  return { direction, cells, edge, start }
}

/** Read Rail Man's published 6×6 puzzle with one unknown, shared Little Killer total. */
export function readSharedLittleKillerSudokuPad(
  data: Record<string, unknown>, readQuadrupleOverlays: ReadQuadrupleOverlays,
) {
  const metadata = data.metadata
  if (!record(metadata) || metadata.title !== '6x6 Quads and Little Killers') return

  const clauses = typeof metadata.rules === 'string'
    ? metadata.rules.trim().replace(/\r\n/g, '\n').split(/\n\s*\n/).map(clause => clause.replace(/\s+/g, ' '))
    : []
  if (clauses.length !== 3 || clauses[0] !== 'Normal 6x6 sudoku rules apply. Place the digits 1 - 6 once in every row, column and box.' ||
    clauses[1] !== 'Quads: Digits in a white circle must appear in the four cells touching the circle.' ||
    clauses[2] !== 'Little Killers: Numbers outside the grid show the sum of digits in the direction of the arrow. ' +
      'Questions marks are values that must be determined by the solver. All question marks represent the same value.' ||
    Object.keys(data).some(key => !['id', 'metadata', 'cages', 'cells', 'regions', 'overlays', 'underlays', 'arrows'].includes(key)) ||
    Object.keys(metadata).some(key => !['source', 'title', 'author', 'rules', 'solution'].includes(key)) ||
    metadata.author !== 'Rail Man' || typeof metadata.solution !== 'string' || !/^[1-6]{36}$/.test(metadata.solution) ||
    typeof metadata.source !== 'string' || !Array.isArray(data.cells) || data.cells.length !== 6 ||
    data.cells.some(row => !Array.isArray(row) || row.length !== 6 || row.some(cell =>
      !record(cell) || Object.keys(cell).length !== 0)) ||
    !Array.isArray(data.regions) || data.regions.length !== 6 ||
    data.regions.some(region => !Array.isArray(region) || region.length !== 6) ||
    !Array.isArray(data.cages) || data.cages.length !== 0) return fail()

  const membership = Array<number>(36).fill(-1)
  for (const [region, coordinates] of data.regions.entries()) for (const point of coordinates as unknown[]) {
    if (!Array.isArray(point) || point.length !== 2 || point.some(value => !Number.isInteger(value)) ||
      point[0] < 0 || point[0] >= 6 || point[1] < 0 || point[1] >= 6) return fail()
    const cell = Number(point[0]) * 6 + Number(point[1])
    if (membership[cell] !== -1) return fail()
    membership[cell] = region
  }
  const grid = rectangularGridFromRegions(6, membership)
  if (!grid || grid.boxRows !== 2 || grid.boxColumns !== 3) return fail()

  const quads = readQuadrupleOverlays(data.overlays, 6)
  if (quads.rules.length !== 5 || quads.unused.length !== 0) return fail()

  if (!Array.isArray(data.arrows) || data.arrows.length !== 3 || !Array.isArray(data.underlays) || data.underlays.length !== 3) return fail()
  const rays = data.arrows.map(arrow => readRay(arrow, 6))
  const edgeSet = new Set(rays.map(ray => ray.edge))
  if (edgeSet.size !== 3 || !['north', 'east', 'west'].every(edge => edgeSet.has(edge as typeof rays[number]['edge']))) return fail()

  const expectedLabels: Record<string, readonly [number, number]> = {
    north: [-.429, 3.5], east: [3.5, 6.5], west: [2.5, -.429],
  }
  const seenLabels = new Set<string>()
  for (const mark of data.underlays) {
    if (!record(mark) || Object.keys(mark).some(key =>
      !['center', 'width', 'height', 'stroke', 'text', 'fontSize', 'color', 'angle', 'rounded'].includes(key)) ||
      Object.keys(mark).length !== 9 || !Array.isArray(mark.center) || mark.center.length !== 2 ||
      mark.center.some(value => typeof value !== 'number' || !Number.isFinite(value)) ||
      mark.width !== 0 || mark.height !== .582 || mark.stroke !== '#ffffff' || mark.text !== '?' ||
      mark.fontSize !== 18 || mark.color !== '#000000' || mark.angle !== 0 || mark.rounded !== true) return fail()
    const center = mark.center as number[]
    const edge = center[0] < 0 ? 'north' : center[0] > 6 ? 'south' : center[1] < 0 ? 'west' : center[1] > 6 ? 'east' : undefined
    const expected = edge && expectedLabels[edge]
    const ray = edge && rays.find(item => item.edge === edge)
    if (!edge || !expected || !sameNumbers(center, expected) || !ray || seenLabels.has(edge) ||
      Math.hypot(center[0] - ray.start[0], center[1] - ray.start[1]) > .35) return fail()
    seenLabels.add(edge)
  }
  if (seenLabels.size !== 3) return fail()

  const minimum = Math.max(...rays.map(ray => ray.cells.length))
  const maximum = Math.min(...rays.map(ray => ray.cells.length * 6))
  if (maximum - minimum + 1 > 16) return fail()
  const choices = Array.from({ length: maximum - minimum + 1 }, (_, index) => {
    const sum = minimum + index
    return rays.map(({ direction, cells }): SizedConstraintRule => ({ type: 'little-killer', direction, cells, sum }))
  })
  const sharedTotal: SizedConstraintAlternativesRule = {
    type: 'constraint-alternatives',
    family: 'shared-little-killer-total',
    choices,
    choiceLabels: choices.map((_, index) => `Shared Little Killer total: ${minimum + index}`),
    displayRules: rays.map(({ direction, cells }) => ({ type: 'outside-text', direction, cells, label: '?' })),
  }

  return {
    grid,
    givens: '0'.repeat(36),
    sizedRules: [...quads.rules, sharedTotal],
    title: String(metadata.title),
    sizedAuthor: String(metadata.author),
    authoredSolution: metadata.solution,
    authoredSolutionOnly: true as const,
  }
}
