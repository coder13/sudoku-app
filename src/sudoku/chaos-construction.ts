import { gridCellsShareEdge } from './grid.ts'

export type ChaosRegionEdgeRelation = 'boundary' | 'join'
export type ChaosRegionEdgeMarks = Readonly<Record<string, ChaosRegionEdgeRelation>>

export function chaosRegionEdgeKey(a: number, b: number) {
  return a < b ? `${a}:${b}` : `${b}:${a}`
}

export function validChaosRegionEdgeMarks(value: unknown, size: number): value is ChaosRegionEdgeMarks {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length > 2 * size * (size - 1)) return false
  return Object.entries(value).every(([key, relation]) => {
    const match = /^(0|[1-9]\d*):(0|[1-9]\d*)$/.exec(key)
    if (!match || (relation !== 'boundary' && relation !== 'join')) return false
    const a = Number(match[1]), b = Number(match[2])
    return a < b && b < size ** 2 && gridCellsShareEdge(a, b, size)
  })
}

/** Decide an edge relation when every remaining digit pair gives the same result. */
export function forcedChaosRegionRelation(left: number, right: number, size = 6): ChaosRegionEdgeRelation | undefined {
  let canJoin = false
  let canSeparate = false
  for (let a = 1; a <= size; a++) {
    if (!(left & (1 << (a - 1)))) continue
    for (let b = 1; b <= size; b++) {
      if (!(right & (1 << (b - 1)))) continue
      if (a + b === size + 1) canSeparate = true
      else canJoin = true
    }
  }
  return canSeparate === canJoin ? undefined : canSeparate ? 'boundary' : 'join'
}

export function chaosRegionEdgeExplanation(a: number, b: number, digitA: number, digitB: number, size = 6) {
  const at = (cell: number) => `R${Math.floor(cell / size) + 1}C${cell % size + 1}`
  const total = digitA + digitB
  return total === size + 1
    ? `${at(a)} and ${at(b)} add to ${size + 1}, so they belong to different regions. Mark a boundary between them.`
    : `${at(a)} and ${at(b)} add to ${total}, so they belong to the same region. Join them across this edge.`
}
