const DIGITS = 0b111111111
const PAIR_STATES = 100
const STATUS_COUNT = 8
const STATES = PAIR_STATES * STATUS_COUNT
const PAIR_FAILURES = [0b100, 0b010, 0b001] as const

export const AMBIGUOUS_LINE_INTERPRETATION_PAIRS = [
  ['entropic', 'modular'],
  ['entropic', 'parity-line'],
  ['modular', 'parity-line'],
] as const

function state(first: number, second: number, failed: number) {
  return (first * 10 + second) * STATUS_COUNT + failed
}

function advance(current: number, digit: number) {
  const failed = current % STATUS_COUNT
  const pair = Math.floor(current / STATUS_COUNT)
  const first = Math.floor(pair / 10)
  const second = pair % 10
  let nextFailed = failed
  if (second < 9 && (second + 1) % 2 === (digit + 1) % 2) nextFailed |= 0b100
  if (first < 9) {
    const firstBand = Math.floor(first / 3), secondBand = Math.floor(second / 3), band = Math.floor(digit / 3)
    if (firstBand === secondBand || firstBand === band || secondBand === band) nextFailed |= 0b001
    const firstRemainder = first % 3, secondRemainder = second % 3, remainder = digit % 3
    if (firstRemainder === secondRemainder || firstRemainder === remainder || secondRemainder === remainder) nextFailed |= 0b010
  }
  return state(second, digit, nextFailed)
}

/** Exact support for a line where exactly two of its three rules apply. */
export function ambiguousLineSupport(domains: readonly number[], exactly = 2): number[] {
  if (domains.length < 3 || domains.length > 81 || domains.some(mask => !(mask & DIGITS))) return domains.map(() => 0)
  const forward = Array.from({ length: domains.length + 1 }, () => new Uint8Array(STATES))
  forward[0][state(9, 9, 0)] = 1
  for (let index = 0; index < domains.length; index++) {
    for (let current = 0; current < STATES; current++) {
      if (!forward[index][current]) continue
      for (let digit = 0; digit < 9; digit++) {
        if (domains[index] & (1 << digit)) forward[index + 1][advance(current, digit)] = 1
      }
    }
  }

  const backward = Array.from({ length: domains.length + 1 }, () => new Uint8Array(STATES))
  for (let current = 0; current < STATES; current++) {
    const failed = current % STATUS_COUNT
    backward[domains.length][current] = 3 - failed.toString(2).replaceAll('0', '').length === exactly ? 1 : 0
  }
  for (let index = domains.length - 1; index >= 0; index--) {
    for (let current = 0; current < STATES; current++) {
      for (let digit = 0; digit < 9; digit++) {
        if (domains[index] & (1 << digit) && backward[index + 1][advance(current, digit)]) {
          backward[index][current] = 1
          break
        }
      }
    }
  }

  const support = domains.map(() => 0)
  for (let index = 0; index < domains.length; index++) {
    for (let current = 0; current < STATES; current++) {
      if (!forward[index][current]) continue
      for (let digit = 0; digit < 9; digit++) {
        const bit = 1 << digit
        if (domains[index] & bit && backward[index + 1][advance(current, digit)]) support[index] |= bit
      }
    }
  }
  return support
}

/** Candidate support for each exact pair, in `AMBIGUOUS_LINE_INTERPRETATION_PAIRS` order. */
export function ambiguousLineInterpretationPairSupport(domains: readonly number[]): number[][] {
  if (domains.length < 3 || domains.length > 81 || domains.some(mask => !(mask & DIGITS))) {
    return PAIR_FAILURES.map(() => domains.map(() => 0))
  }

  const forward = Array.from({ length: domains.length + 1 }, () => new Uint8Array(STATES))
  forward[0][state(9, 9, 0)] = 1
  for (let index = 0; index < domains.length; index++) {
    for (let current = 0; current < STATES; current++) {
      if (!forward[index][current]) continue
      for (let digit = 0; digit < 9; digit++) {
        if (domains[index] & (1 << digit)) forward[index + 1][advance(current, digit)] = 1
      }
    }
  }

  const backward = PAIR_FAILURES.map(failed => {
    const rows = Array.from({ length: domains.length + 1 }, () => new Uint8Array(STATES))
    for (let current = 0; current < STATES; current++) {
      rows[domains.length][current] = current % STATUS_COUNT === failed ? 1 : 0
    }
    for (let index = domains.length - 1; index >= 0; index--) {
      for (let current = 0; current < STATES; current++) {
        for (let digit = 0; digit < 9; digit++) {
          if (domains[index] & (1 << digit) && rows[index + 1][advance(current, digit)]) {
            rows[index][current] = 1
            break
          }
        }
      }
    }
    return rows
  })

  const support = PAIR_FAILURES.map(() => domains.map(() => 0))
  for (let index = 0; index < domains.length; index++) {
    for (let current = 0; current < STATES; current++) {
      if (!forward[index][current]) continue
      for (let digit = 0; digit < 9; digit++) {
        const bit = 1 << digit
        if (!(domains[index] & bit)) continue
        const next = advance(current, digit)
        for (let pair = 0; pair < PAIR_FAILURES.length; pair++) {
          if (backward[pair][index + 1][next]) support[pair][index] |= bit
        }
      }
    }
  }
  return support
}
