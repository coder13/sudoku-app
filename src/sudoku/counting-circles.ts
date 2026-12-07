import type { SizedConstraintAlternativesRule, SizedConstraintRule } from './engine.ts'

export function countingCirclesRule(cells: readonly number[], size: number): SizedConstraintAlternativesRule {
  const choices: SizedConstraintRule[][] = []
  const digits: number[] = []
  const visit = (digit: number, remaining: number) => {
    if (remaining === 0) {
      const selected = [...digits]
      choices.push([
        { type: 'digit-restriction', cells, digits: selected, shape: 'circle' },
        ...selected.map(value => ({ type: 'digit-count' as const, cells, digit: value, minimum: value, maximum: value })),
      ])
      return
    }
    if (digit > size || remaining < 0) return
    visit(digit + 1, remaining)
    digits.push(digit)
    visit(digit + 1, remaining - digit)
    digits.pop()
  }
  visit(1, cells.length)
  if (!choices.length || choices.length > 64) {
    throw new Error('This Counting Circles puzzle has too many possible digit sets.')
  }
  return {
    type: 'constraint-alternatives',
    family: 'counting-circles',
    choices,
    displayRules: [{ type: 'digit-restriction', cells, digits: Array.from({ length: size }, (_, index) => index + 1), shape: 'circle' }],
  }
}
