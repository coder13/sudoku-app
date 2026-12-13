import type { SizedConstraintAlternativesRule, SizedConstraintRule } from './engine.ts'

export function countingCirclesRule(cells: readonly number[], size: number, circleDigits: readonly number[] = []): SizedConstraintAlternativesRule {
  const choices: SizedConstraintRule[][] = []
  const digits: number[] = []
  const fixedCounts = Array<number>(size + 1).fill(0)
  for (const digit of circleDigits) fixedCounts[digit] = fixedCounts[digit]! + 1
  const totalContents = cells.length + circleDigits.length
  const visit = (digit: number, remaining: number) => {
    if (remaining === 0) {
      const selected = [...digits]
      if (circleDigits.some(value => !selected.includes(value)) || selected.some(value => fixedCounts[value]! > value)) return
      const dynamicDigits = selected.filter(value => value > fixedCounts[value]!)
      if (!dynamicDigits.length) return
      choices.push([
        { type: 'digit-restriction', cells, digits: dynamicDigits, shape: 'circle' },
        ...dynamicDigits.map(value => ({ type: 'digit-count' as const, cells, digit: value,
          minimum: value - fixedCounts[value]!, maximum: value - fixedCounts[value]! })),
      ])
      return
    }
    if (digit > size || remaining < 0) return
    visit(digit + 1, remaining)
    digits.push(digit)
    visit(digit + 1, remaining - digit)
    digits.pop()
  }
  visit(1, totalContents)
  if (!choices.length || choices.length > 64) {
    throw new Error('This Counting Circles puzzle has too many possible digit sets.')
  }
  return {
    type: 'constraint-alternatives',
    family: 'counting-circles',
    choices,
    ...(circleDigits.length && { circleDigits }),
    displayRules: [{ type: 'digit-restriction', cells, digits: Array.from({ length: size }, (_, index) => index + 1), shape: 'circle' }],
  }
}
