import type { VariantPuzzle } from './engine.ts'
import { skyscrapersLineSupport } from './skyscrapers.ts'

/** Candidate support for marked cells whose digits equal bottom-up visibility counts. */
export function elevatorsState(puzzle: VariantPuzzle | undefined, values: string) {
  const rules = puzzle?.rules?.filter((rule): rule is Extract<typeof rule, { type: 'elevator' }> => rule.type === 'elevator')
  if (!rules?.length) return
  const allowed = Array<number>(81).fill(511)
  const conflicts = new Set<number>()
  for (const rule of rules) {
    const used = new Map<number, number[]>()
    for (const cell of rule.cells) if (values[cell] !== '0') {
      const digit = Number(values[cell])
      used.set(digit, [...(used.get(digit) ?? []), cell])
    }
    for (const duplicates of used.values()) if (duplicates.length > 1) duplicates.forEach(cell => conflicts.add(cell))
    const usedDigits = [...used.keys()].reduce((mask, digit) => mask | 1 << (digit - 1), 0)
    for (const marker of rule.cells) {
      const row = Math.floor(marker / 9)
      const column = marker % 9
      const cells = rule.direction === 'south' ? Array.from({ length: 9 }, (_, index) => (8 - index) * 9 + column)
        : rule.direction === 'north' ? Array.from({ length: 9 }, (_, index) => index * 9 + column)
          : rule.direction === 'east' ? Array.from({ length: 9 }, (_, index) => row * 9 + 8 - index)
            : Array.from({ length: 9 }, (_, index) => row * 9 + index)
      const markerIndex = cells.indexOf(marker)
      const domains = cells.map(cell => values[cell] === '0' ? 511 : 1 << (Number(values[cell]) - 1))
      let supported = Array<number>(9).fill(0)
      for (let digit = 1; digit <= 9; digit++) {
        const bit = 1 << (digit - 1)
        if ((values[marker] !== '0' && Number(values[marker]) !== digit) || (values[marker] === '0' && usedDigits & bit)) continue
        const forced = [...domains]
        forced[markerIndex] = bit
        const lineSupport = skyscrapersLineSupport(forced, digit)
        if (lineSupport[markerIndex]) supported = supported.map((mask, index) => mask | lineSupport[index])
      }
      cells.forEach((cell, index) => {
        allowed[cell] &= supported[index]
        if (!supported[index] && values[cell] !== '0') conflicts.add(cell)
      })
      if (values[marker] === '0') allowed[marker] &= ~usedDigits
    }
  }
  return { allowed, conflicts }
}
