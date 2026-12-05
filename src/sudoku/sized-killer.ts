import type { SizedConstraintRule, VariantRule } from './engine.ts'

type KillerRule = Extract<SizedConstraintRule, { type: 'killer-cages' }>
type Cage = KillerRule['cages'][number]
const cageSets = new WeakMap<Cage, { size: number; sum: number; masks: number[] }>()

export function validSizedKillerRule(rule: KillerRule, size: number, occupied: Set<number>, valueOffset = 0) {
  if (Object.keys(rule).some(key => !['type', 'cages', 'coverGrid', 'allowRepeats'].includes(key)) ||
    (rule.coverGrid !== undefined && typeof rule.coverGrid !== 'boolean') ||
    rule.allowRepeats !== undefined && rule.allowRepeats !== true ||
    !Array.isArray(rule.cages) || !rule.cages.length || rule.cages.length > size ** 2) return false
  let count = 0
  for (const item of rule.cages as readonly unknown[]) {
    if (!item || typeof item !== 'object' || Object.keys(item).length !== 2) return false
    const { cells, sum } = item as Partial<Cage>
    if (!Array.isArray(cells) || cells.length === 0 || cells.length > (rule.allowRepeats ? size ** 2 : size) || typeof sum !== 'number' || !Number.isInteger(sum)) return false
    const length = cells.length
    const minimum = rule.allowRepeats
      ? length * (1 - valueOffset)
      : length * (length + 1) / 2 - length * valueOffset
    const maximum = rule.allowRepeats
      ? length * (size - valueOffset)
      : length * (2 * size - length + 1) / 2 - length * valueOffset
    if (sum < minimum || sum > maximum) return false
    for (const cell of cells) {
      if (!Number.isInteger(cell) || cell < 0 || cell >= size ** 2 || occupied.has(cell)) return false
      occupied.add(cell)
      count++
    }
  }
  return !rule.coverGrid || count === size ** 2
}

function possibleDigitSets(cage: Cage, size: number, targetSum: number) {
  const cached = cageSets.get(cage)
  if (cached?.size === size && cached.sum === targetSum) return cached.masks
  const result = []
  for (let mask = 1; mask < 1 << size; mask++) {
    let count = 0, total = 0
    for (let digit = 1; digit <= size; digit++) if (mask & (1 << (digit - 1))) {
      count++
      total += digit
    }
    if (count === cage.cells.length && total === targetSum) result.push(mask)
  }
  cageSets.set(cage, { size, sum: targetSum, masks: result })
  return result
}

function repeatableSumSupport(domains: readonly number[], target: number) {
  const prefix: Set<number>[] = [new Set([0])]
  for (const domain of domains) {
    const sums = new Set<number>()
    for (const sum of prefix.at(-1)!) for (let digit = 1; digit <= 16; digit++) {
      if (domain & (1 << (digit - 1))) sums.add(sum + digit)
    }
    prefix.push(sums)
  }
  const suffix: Set<number>[] = Array.from({ length: domains.length + 1 }, () => new Set())
  suffix[domains.length].add(0)
  for (let index = domains.length - 1; index >= 0; index--) {
    for (const sum of suffix[index + 1]) for (let digit = 1; digit <= 16; digit++) {
      if (domains[index] & (1 << (digit - 1))) suffix[index].add(sum + digit)
    }
  }
  return domains.map((domain, index) => {
    let support = 0
    for (let digit = 1; digit <= 16; digit++) if (domain & (1 << (digit - 1)) &&
      [...prefix[index]].some(before => suffix[index + 1].has(target - before - digit))) support |= 1 << (digit - 1)
    return support
  })
}

export function sizedKillerState(rules: readonly (SizedConstraintRule | VariantRule)[] | undefined, values: string, size: number, valueOffset = 0) {
  if (!rules?.some(rule => rule.type === 'killer-cages')) return
  const allowed = Array<number>(values.length).fill((1 << size) - 1)
  const conflicts = new Set<number>()
  for (const rule of rules) if (rule.type === 'killer-cages') for (const cage of rule.cages) {
    const target = cage.sum + cage.cells.length * valueOffset
    if (rule.allowRepeats) {
      const domains = cage.cells.map(cell => values[cell] === '0' ? allowed[cell] : 1 << (Number(values[cell]) - 1))
      const support = repeatableSumSupport(domains, target)
      if (support.some(mask => !mask)) {
        for (const cell of cage.cells) if (values[cell] !== '0') conflicts.add(cell)
        continue
      }
      cage.cells.forEach((cell, index) => {
        if (values[cell] === '0') allowed[cell] &= support[index]
      })
      continue
    }
    let placed = 0, repeated = false
    for (const cell of cage.cells) {
      const digit = Number(values[cell])
      if (!digit) continue
      const bit = 1 << (digit - 1)
      repeated ||= Boolean(placed & bit)
      placed |= bit
    }
    if (repeated) {
      for (const cell of cage.cells) if (values[cell] !== '0') conflicts.add(cell)
      continue
    }
    let possible = false, remaining = 0
    for (const mask of possibleDigitSets(cage, size, target)) if ((mask & placed) === placed) {
      possible = true
      remaining |= mask & ~placed
    }
    for (const cell of cage.cells) {
      if (values[cell] === '0') allowed[cell] &= remaining
      else if (!possible) conflicts.add(cell)
    }
  }
  return { allowed, conflicts }
}
