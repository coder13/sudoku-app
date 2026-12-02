import type { SizedConstraintAlternativesRule, SizedConstraintRule } from './engine.ts'

type LittleKillerRay = {
  direction: 'north-east' | 'north-west' | 'south-east' | 'south-west'
  cells: number[]
  start: [number, number]
  arrowIndex: number
  sum?: number
  label: string
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function fail(): never {
  throw new Error('This SudokuPad puzzle has unsupported or incomplete Little Killer clues.')
}

function isOutside(point: readonly number[], size: number) {
  return point[0] < 0 || point[0] > size || point[1] < 0 || point[1] > size
}

function readRay(arrow: unknown, size: number, arrowIndex: number): LittleKillerRay | undefined {
  if (!record(arrow) || !Array.isArray(arrow.wayPoints) || arrow.wayPoints.length !== 2 ||
    !Array.isArray(arrow.wayPoints[0]) || arrow.wayPoints[0].length !== 2 ||
    arrow.wayPoints[0].some(value => typeof value !== 'number' || !Number.isFinite(value))) return fail()
  if (!isOutside(arrow.wayPoints[0] as number[], size)) return
  if (!record(arrow) || Object.keys(arrow).some(key => !['wayPoints', 'headLength', 'color', 'thickness'].includes(key)) ||
    !Array.isArray(arrow.wayPoints) || arrow.wayPoints.length !== 2 ||
    arrow.wayPoints.some(point => !Array.isArray(point) || point.length !== 2 ||
      point.some(value => typeof value !== 'number' || !Number.isFinite(value))) ||
    typeof arrow.headLength !== 'number' || arrow.headLength <= 0 ||
    typeof arrow.color !== 'string' || !/^#[\da-f]{3,8}$/i.test(arrow.color) ||
    typeof arrow.thickness !== 'number' || !Number.isFinite(arrow.thickness) || arrow.thickness <= 0) return fail()

  const [start, end] = arrow.wayPoints as [[number, number], [number, number]]
  const arrowheadOutside = isOutside(end, size)

  const rowStep = end[0] - start[0], columnStep = end[1] - start[1]
  if (Math.abs(rowStep) < .001 || Math.abs(columnStep) < .001 ||
    Math.abs(Math.abs(rowStep) - Math.abs(columnStep)) > .002) return fail()
  const lengthSquared = rowStep ** 2 + columnStep ** 2
  const length = Math.sqrt(lengthSquared)
  const centers: { cell: number; progress: number }[] = []
  for (let row = 0; row < size; row++) for (let column = 0; column < size; column++) {
    const deltaRow = row + .5 - start[0], deltaColumn = column + .5 - start[1]
    const progress = (deltaRow * rowStep + deltaColumn * columnStep) / lengthSquared
    const distance = Math.abs(deltaRow * columnStep - deltaColumn * rowStep) / length
    if ((arrowheadOutside ? progress > 1.001 : progress > .001 && progress <= 1.002) && distance <= .002) {
      centers.push({ cell: row * size + column, progress })
    }
  }
  centers.sort((a, b) => a.progress - b.progress)
  const cells = centers.map(({ cell }) => cell)
  if (!cells.length || cells.length > size || new Set(cells).size !== cells.length) return fail()
  const direction = rowStep < 0
    ? columnStep < 0 ? 'north-west' as const : 'north-east' as const
    : columnStep < 0 ? 'south-west' as const : 'south-east' as const
  return { direction, cells, start, arrowIndex, label: '' }
}

function sharedRuleClause(value: string) {
  const normalized = value.replace(/\s+/g, ' ').replace(/^[-*]\s*/, '').trim()
  return /^Little Killers?:\s*Numbers outside the grid show the sum of digits in the direction of the arrow\. Questions? marks are values that must be determined by the solver\. All question marks represent the same value\.?$/i.test(normalized)
}

function readLabel(mark: unknown, size: number) {
  if (!record(mark) || Object.keys(mark).some(key =>
    !['center', 'width', 'height', 'stroke', 'text', 'fontSize', 'color', 'angle', 'rounded'].includes(key)) ||
    Object.keys(mark).length !== 9 || !Array.isArray(mark.center) || mark.center.length !== 2 ||
    mark.center.some(value => typeof value !== 'number' || !Number.isFinite(value)) ||
    mark.width !== 0 || mark.height !== .582 || mark.stroke !== '#ffffff' ||
    typeof mark.text !== 'string' || mark.fontSize !== 18 || mark.color !== '#000000' ||
    mark.angle !== 0 || mark.rounded !== true) return fail()
  const center = mark.center as number[]
  if (!isOutside(center, size)) return
  const label = mark.text.trim()
  if (label !== '?' && !/^\d+$/.test(label)) return fail()
  return { label, center: center as [number, number] }
}

/** Read shared unknown Little Killer totals, then leave the rest for the normal SudokuPad parser. */
export function readSharedLittleKillerSudokuPad(data: Record<string, unknown>) {
  const metadata = data.metadata
  if (!record(metadata) || typeof metadata.rules !== 'string') return
  const rawClauses = metadata.rules.trim().replace(/\r\n/g, '\n').split(/\n\s*\n/)
  const clauses = rawClauses.map(clause => clause.replace(/\s+/g, ' ').trim())
  const littleKillerIndexes = clauses.map((clause, index) => /^[-*]?\s*Little Killers?:/i.test(clause) ? index : -1)
  const sharedIndexes = littleKillerIndexes.filter(index => index >= 0 && /all question marks represent the same value/i.test(clauses[index]!))
  if (!sharedIndexes.length) return
  if (sharedIndexes.length !== 1 || littleKillerIndexes.filter(index => index >= 0).length !== 1 ||
    !sharedRuleClause(clauses[sharedIndexes[0]]!)) return fail()

  const size = Array.isArray(data.cells) ? data.cells.length : 0
  if (!Number.isInteger(size) || size < 4 || size > 16 || !Array.isArray(data.cells) || data.cells.length !== size ||
    data.cells.some(row => !Array.isArray(row) || row.length !== size) ||
    !Array.isArray(data.arrows) || !data.arrows.length || data.arrows.length > 128 ||
    !Array.isArray(data.underlays) || data.underlays.length > 128) return fail()

  const rays: LittleKillerRay[] = []
  const otherArrows: unknown[] = []
  for (const [index, arrow] of data.arrows.entries()) {
    const ray = readRay(arrow, size, index)
    if (ray) rays.push(ray)
    else otherArrows.push(arrow)
  }
  if (!rays.length) return fail()

  const labels: { index: number; label: string; center: [number, number] }[] = []
  const otherUnderlays: unknown[] = []
  for (const [index, mark] of data.underlays.entries()) {
    if (record(mark) && typeof mark.text === 'string' && Array.isArray(mark.center) && mark.center.length === 2 &&
      mark.center.every(value => typeof value === 'number' && Number.isFinite(value)) && isOutside(mark.center as number[], size)) {
      const label = readLabel(mark, size)
      if (!label) return fail()
      labels.push({ index, ...label })
    } else otherUnderlays.push(mark)
  }

  const usedLabels = new Set<number>()
  for (const ray of rays) {
    const matches = labels.filter(label => !usedLabels.has(label.index) &&
      Math.hypot(label.center[0] - ray.start[0], label.center[1] - ray.start[1]) <= .35)
    if (matches.length !== 1) return fail()
    const match = matches[0]!
    usedLabels.add(match.index)
    ray.label = match.label
    if (match.label !== '?') {
      ray.sum = Number(match.label)
      if (!Number.isInteger(ray.sum) || ray.sum < ray.cells.length || ray.sum > ray.cells.length * size) return fail()
    }
  }
  if (labels.some(label => label.label === '?' && !usedLabels.has(label.index))) return fail()

  const unknownRays = rays.filter(ray => ray.label === '?')
  if (!unknownRays.length) return fail()
  const minimum = Math.max(...unknownRays.map(ray => ray.cells.length))
  const maximum = Math.min(...unknownRays.map(ray => ray.cells.length * size))
  if (maximum < minimum || maximum - minimum + 1 > 128) return fail()
  const sharedTotal: SizedConstraintAlternativesRule = {
    type: 'constraint-alternatives',
    family: 'shared-little-killer-total',
    choices: Array.from({ length: maximum - minimum + 1 }, (_, index) => {
      const sum = minimum + index
      return unknownRays.map(({ direction, cells }): SizedConstraintRule => ({ type: 'little-killer', direction, cells, sum }))
    }),
    choiceLabels: Array.from({ length: maximum - minimum + 1 }, (_, index) => `Shared Little Killer total: ${minimum + index}`),
    displayRules: unknownRays.map(({ direction, cells }): SizedConstraintRule => ({ type: 'outside-text', direction, cells, label: '?' })),
  }
  const fixedRules: SizedConstraintRule[] = rays.filter(ray => ray.sum !== undefined).map(({ direction, cells, sum }) => ({
    type: 'little-killer', direction, cells, sum: sum!,
  }))

  const sanitizedClauses = rawClauses.filter((_, index) => index !== sharedIndexes[0]).map(clause => {
    const normalized = clause.replace(/\s+/g, ' ').trim()
    if (normalized === 'Quads: Digits in a white circle must appear in the four cells touching the circle.') {
      return 'Quadruples: Digits appearing in circles placed on grid intersections must appear in the surrounding cells. If a digit appears in a circle more than once, it appears in the surrounding cells more than once.'
    }
    return clause
  })
  const sanitizedData: Record<string, unknown> = {
    ...data,
    metadata: { ...metadata, rules: sanitizedClauses.join('\n\n') },
  }
  if (otherArrows.length) sanitizedData.arrows = otherArrows
  else delete sanitizedData.arrows
  if (otherUnderlays.length) sanitizedData.underlays = otherUnderlays
  else delete sanitizedData.underlays
  return { data: sanitizedData, rules: [...fixedRules, sharedTotal], rays, size }
}
