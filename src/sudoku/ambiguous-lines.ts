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

type ReconstructedLineInterpretation = 'renban' | 'whispers' | 'region-sum'
type ReconstructedLineOptions = {
  interpretations: readonly ReconstructedLineInterpretation[]
  cells: readonly number[]
  closed?: boolean
}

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
export function ambiguousLineSupport(domains: readonly number[], exactly = 2, reconstructed?: ReconstructedLineOptions): number[] {
  if (domains.length < 3 || domains.length > 81 || domains.some(mask => !(mask & DIGITS))) return domains.map(() => 0)
  if (reconstructed) return reconstructedAmbiguousLineSupport(domains, exactly, reconstructed)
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

function renbanSupport(domains: readonly number[]) {
  const support = domains.map(() => 0)
  const length = domains.length
  if (length > 9) return support
  for (let first = 0; first + length <= 9; first++) {
    const allowed = ((1 << length) - 1) << first
    const forward = Array.from({ length: length + 1 }, () => new Set<number>())
    forward[0].add(0)
    for (let index = 0; index < length; index++) for (const used of forward[index]) {
      const choices = domains[index] & allowed & ~used
      for (let digit = 0; digit < 9; digit++) if (choices & (1 << digit)) forward[index + 1].add(used | (1 << digit))
    }
    const canFinish = (index: number, used: number, memo = new Map<string, boolean>()): boolean => {
      if (index === length) return used === allowed
      const key = `${index}:${used}`
      if (memo.has(key)) return memo.get(key)!
      const choices = domains[index] & allowed & ~used
      for (let digit = 0; digit < 9; digit++) if (choices & (1 << digit) && canFinish(index + 1, used | (1 << digit), memo)) {
        memo.set(key, true); return true
      }
      memo.set(key, false)
      return false
    }
    const memo = new Map<string, boolean>()
    for (let index = 0; index < length; index++) for (const used of forward[index]) {
      const choices = domains[index] & allowed & ~used
      for (let digit = 0; digit < 9; digit++) {
        const bit = 1 << digit
        if ((choices & bit) && canFinish(index + 1, used | bit, memo)) support[index] |= bit
      }
    }
  }
  return support
}

function whispersSupport(domains: readonly number[], closed: boolean) {
  const support = domains.map(() => 0)
  for (let first = 0; first < 9; first++) {
    const firstBit = 1 << first
    if (!(domains[0] & firstBit)) continue
    const forward = Array.from({ length: domains.length }, () => new Uint8Array(9))
    forward[0][first] = 1
    for (let index = 1; index < domains.length; index++) for (let digit = 0; digit < 9; digit++) {
      if (domains[index] & (1 << digit)) for (let prior = 0; prior < 9; prior++) {
        if (forward[index - 1][prior] && Math.abs(prior - digit) >= 5) { forward[index][digit] = 1; break }
      }
    }
    const last = domains.length - 1
    const backward = Array.from({ length: domains.length }, () => new Uint8Array(9))
    for (let digit = 0; digit < 9; digit++) backward[last][digit] = (domains[last] & (1 << digit)) && (!closed || Math.abs(first - digit) >= 5) ? 1 : 0
    for (let index = last - 1; index >= 0; index--) for (let digit = 0; digit < 9; digit++) {
      if (domains[index] & (1 << digit)) for (let next = 0; next < 9; next++) {
        if (backward[index + 1][next] && Math.abs(digit - next) >= 5) { backward[index][digit] = 1; break }
      }
    }
    for (let index = 0; index < domains.length; index++) for (let digit = 0; digit < 9; digit++) {
      if (forward[index][digit] && backward[index][digit]) support[index] |= 1 << digit
    }
  }
  return support
}

function regionParts(cells: readonly number[], closed: boolean) {
  const parts: number[][] = []
  for (const [index, cell] of cells.entries()) {
    const region = Math.floor(Math.floor(cell / 9) / 3) * 3 + Math.floor(cell % 9 / 3)
    const prior = index > 0 ? cells[index - 1] : undefined
    const priorRegion = prior === undefined ? -1 : Math.floor(Math.floor(prior / 9) / 3) * 3 + Math.floor(prior % 9 / 3)
    if (index === 0 || priorRegion !== region) parts.push([])
    parts.at(-1)!.push(index)
  }
  if (closed && parts.length > 1) {
    const firstRegion = Math.floor(Math.floor(cells[0] / 9) / 3) * 3 + Math.floor(cells[0] % 9 / 3)
    const last = cells.at(-1)!
    const lastRegion = Math.floor(Math.floor(last / 9) / 3) * 3 + Math.floor(last % 9 / 3)
    if (firstRegion === lastRegion) parts[0].push(...parts.pop()!)
  }
  return parts
}

function regionSumSupport(domains: readonly number[], cells: readonly number[], closed: boolean) {
  const support = domains.map(() => 0)
  const parts = regionParts(cells, closed)
  if (parts.length < 2) return support
  const sums = parts.map(part => {
    let reachable = new Set([0])
    for (const index of part) {
      const next = new Set<number>()
      for (const sum of reachable) for (let digit = 0; digit < 9; digit++) if (domains[index] & (1 << digit)) next.add(sum + digit + 1)
      reachable = next
    }
    return reachable
  })
  if (!sums.length) return support
  const common = [...sums[0]].filter(sum => sums.every(part => part.has(sum)))
  for (const positions of parts) for (const position of positions) {
    for (let digit = 0; digit < 9; digit++) if (domains[position] & (1 << digit)) {
      const other = positions.filter(index => index !== position)
      let reachable = new Set([0])
      for (const index of other) {
        const next = new Set<number>()
        for (const sum of reachable) for (let value = 0; value < 9; value++) if (domains[index] & (1 << value)) next.add(sum + value + 1)
        reachable = next
      }
      if (common.some(sum => reachable.has(sum - digit - 1))) support[position] |= 1 << digit
    }
  }
  return support
}

function reconstructedRuleCount(domains: readonly number[], options: ReconstructedLineOptions) {
  if (domains.some(mask => mask === 0 || (mask & (mask - 1)) !== 0)) return 0
  const values = domains.map(mask => Math.log2(mask) + 1)
  const allowed = new Set(options.interpretations)
  let count = 0
  if (allowed.has('renban') && new Set(values).size === values.length && Math.max(...values) - Math.min(...values) + 1 === values.length) count++
  if (allowed.has('whispers') && values.every((digit, index) => index === 0 || Math.abs(digit - values[index - 1]) >= 5) &&
    (!options.closed || Math.abs(values[0] - values.at(-1)!) >= 5)) count++
  if (allowed.has('region-sum')) {
    const totals = regionParts(options.cells, Boolean(options.closed)).map(part => part.reduce((sum, index) => sum + values[index], 0))
    if (totals.length > 1 && totals.every(total => total === totals[0])) count++
  }
  return count
}

function hasReconstructedCompletion(
  domains: readonly number[], exactly: number, options: ReconstructedLineOptions,
): boolean | undefined {
  if (domains.some(mask => !(mask & DIGITS))) return

  const values = Array(domains.length).fill(0)
  const allowed = new Set(options.interpretations)
  const renbanAllowed = domains.length <= 9 && allowed.has('renban')
  const whispersAllowed = allowed.has('whispers')
  const nodeLimit = 10_000
  let nodes = 0
  let exceededLimit = false
  let found = false

  const visit = (index: number, used: number, minimum: number, maximum: number, whispersPossible: boolean) => {
    if (found || exceededLimit) return
    if (++nodes > nodeLimit) {
      exceededLimit = true
      return
    }
    if (index === domains.length) {
      const singletonDomains = values.map(digit => 1 << (digit - 1))
      found = reconstructedRuleCount(singletonDomains, options) === exactly
      return
    }

    for (let digit = 1; digit <= 9; digit++) {
      const bit = 1 << (digit - 1)
      if (!(domains[index] & bit)) continue

      const nextUsed = used | bit
      const nextMinimum = index === 0 ? digit : Math.min(minimum, digit)
      const nextMaximum = index === 0 ? digit : Math.max(maximum, digit)
      const renbanPossible = renbanAllowed && nextUsed === used + bit && nextMaximum - nextMinimum < domains.length
      const nextWhispersPossible = whispersPossible &&
        (index === 0 || Math.abs(values[index - 1] - digit) >= 5)
      if (!renbanPossible && !nextWhispersPossible && !allowed.has('region-sum')) continue

      values[index] = digit
      visit(index + 1, nextUsed, nextMinimum, nextMaximum, nextWhispersPossible)
      if (found || exceededLimit) return
    }
  }

  visit(0, 0, 10, 0, whispersAllowed)
  return exceededLimit ? undefined : found
}

function reconstructedAmbiguousLineSupport(domains: readonly number[], exactly: number, options: ReconstructedLineOptions) {
  if (domains.length !== options.cells.length) return domains.map(() => 0)
  if (domains.every(mask => mask !== 0 && (mask & (mask - 1)) === 0)) {
    return reconstructedRuleCount(domains, options) === exactly ? [...domains] : domains.map(() => 0)
  }
  if (hasReconstructedCompletion(domains, exactly, options) === false) return domains.map(() => 0)

  const support = domains.map(() => 0)
  for (const interpretation of options.interpretations) {
    const current = interpretation === 'renban' ? renbanSupport(domains)
      : interpretation === 'whispers' ? whispersSupport(domains, Boolean(options.closed))
        : regionSumSupport(domains, options.cells, Boolean(options.closed))
    for (let index = 0; index < support.length; index++) support[index] |= current[index]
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
