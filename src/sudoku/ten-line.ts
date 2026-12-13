import { positionDigit } from './digit-symbols.ts'

export const TEN_LINE_RULE = 'Split each Ten Line into segments that each add up to 10. Every cell belongs to one segment.'

export function tenLineConflict(cells: readonly number[], values: string, size: number, offset: number) {
  const complete = 1 << 10
  const subtotals = complete - 1
  let states = 1
  for (const cell of cells) {
    const rank = positionDigit(values[cell])
    const lowest = (rank || 1) - offset
    const highest = Math.min(10, (rank || size) - offset)
    let next = 0
    for (let value = lowest; value <= highest; value++) {
      // The high bits track paths that have already finished a segment.
      const extend = (subtotals >> value) * (complete + 1)
      next |= (states & extend) << value
      if (value && states & ((1 << (10 - value)) * (complete + 1))) next |= complete
    }
    states = next
    if (!states) return true
  }
  return (states & complete) === 0
}
