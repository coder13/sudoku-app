export type TwoWrongGivens = {
  authoredGivens: string
  confirmedPair?: readonly [number, number]
}

export function swapTwoGivenClues(givens: string, pair: readonly number[]): string | undefined {
  if (!/^[0-9]{81}$/.test(givens) || pair.length !== 2) return
  const [first, second] = pair
  if (!Number.isInteger(first) || !Number.isInteger(second) || first < 0 || second < 0 || first >= 81 || second >= 81 || first >= second ||
    givens[first] === '0' || givens[second] === '0' || givens[first] === givens[second]) return
  const digits = [...givens]
  ;[digits[first], digits[second]] = [digits[second], digits[first]]
  return digits.join('')
}

export function twoWrongGivensForSolution(authoredGivens: string, solution: string): readonly [number, number] | undefined {
  if (!/^[0-9]{81}$/.test(authoredGivens) || !/^[1-9]{81}$/.test(solution)) return
  const mismatches = [...authoredGivens].flatMap((digit, cell) => digit !== '0' && digit !== solution[cell] ? [cell] : [])
  if (mismatches.length !== 2) return
  const [first, second] = mismatches
  if (authoredGivens[first] !== solution[second] || authoredGivens[second] !== solution[first]) return
  return [first, second]
}

export function validTwoWrongGivens(value: unknown, givens: string): value is TwoWrongGivens {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const rule = value as Partial<TwoWrongGivens>
  if (Object.keys(rule).some(key => key !== 'authoredGivens' && key !== 'confirmedPair') ||
    typeof rule.authoredGivens !== 'string' || !/^[0-9]{81}$/.test(rule.authoredGivens) ||
    [...rule.authoredGivens].filter(digit => digit !== '0').length < 2) return false
  if (rule.confirmedPair === undefined) return givens === '0'.repeat(81)
  if (!Array.isArray(rule.confirmedPair) || rule.confirmedPair.length !== 2) return false
  const [first, second] = rule.confirmedPair
  return Number.isInteger(first) && Number.isInteger(second) && first < second &&
    Boolean(swapTwoGivenClues(rule.authoredGivens, [first, second])) &&
    swapTwoGivenClues(rule.authoredGivens, [first, second]) === givens
}
