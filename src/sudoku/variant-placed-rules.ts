import { permitsLetteredQuadruples } from './lettered-quadruples.ts'
import type { VariantPuzzle, VariantRule } from './engine.ts'
import { regionIndex } from './region-sum.ts'
import { isQuadrupleRule, quadrupleCells } from './variants.ts'

const ALL_DIGITS = 511
const digitMask = (digit: number) => 1 << (digit - 1)
const ODD_DIGITS = 0b101010101
const EVEN_DIGITS = 0b010101010

function thermometerSupport(cells: readonly number[], values: string, minimumStep = 1) {
  const low: number[] = []
  let minimum = 1
  for (const cell of cells) {
    const placed = Number(values[cell])
    if (placed && placed < minimum || minimum > 9) return
    low.push(placed || minimum)
    minimum = (placed || minimum) + minimumStep
  }
  const masks: number[] = []
  let maximum = 9
  for (let i = cells.length - 1; i >= 0; i--) {
    const placed = Number(values[cells[i]])
    const high = placed || maximum
    if (high > maximum || low[i] > high) return
    masks[i] = (1 << high) - digitMask(low[i])
    maximum = high - minimumStep
  }
  return masks
}

function bulblessThermometerSupport(cells: readonly number[], values: string) {
  const rising = thermometerSupport(cells, values)
  const falling = thermometerSupport([...cells].reverse(), values)
  if (!rising && !falling) return
  return cells.map((_, index) => (rising?.[index] ?? 0) | (falling?.[cells.length - index - 1] ?? 0))
}

const quadrupleSums = (() => {
  const assignments: number[][] = []
  for (let a = 1; a <= 7; a++) for (let b = 1; b <= 8 - a; b++) for (let c = 1; c <= 9 - a - b; c++) {
    for (let cell = 0; cell < 4; cell++) {
      const digits = [a, b, c]
      digits.splice(cell, 0, a + b + c)
      assignments.push(digits)
    }
  }
  return assignments
})()

/** Check the printed multiplicities and the primary houses shared by the four cells. */
function quadrupleSupport(cells: readonly number[], required: readonly number[], values: string, regions: VariantPuzzle['regions'], isSum: boolean) {
  const placed = cells.map(cell => Number(values[cell]))
  const region = cells.map(cell => regionIndex(cell, regions))
  const peers = cells.map((cell, i) => cells.flatMap((other, j) => i !== j && (
    Math.floor(cell / 9) === Math.floor(other / 9) || cell % 9 === other % 9 || region[i] >= 0 && region[i] === region[j]
  ) ? [j] : []))
  const support = [0, 0, 0, 0]

  if (placed.some((digit, i) => digit && peers[i].some(other => placed[other] === digit))) return

  if (isSum) {
    for (const digits of quadrupleSums) {
      if (placed.some((digit, i) => digit && digit !== digits[i]) ||
        digits.some((digit, i) => peers[i].some(other => digits[other] === digit))) continue
      const remaining = [...digits]
      if (!required.every(digit => {
        const index = remaining.indexOf(digit)
        if (index < 0) return false
        remaining.splice(index, 1)
        return true
      })) continue
      for (const [i, digit] of digits.entries()) support[i] |= digitMask(digit)
    }
    return support[0] ? support : undefined
  }

  function assign(index: number, used: number) {
    if (index === required.length) {
      // Any unassigned digit can differ from the other three cells. After
      // fixing that digit, each remaining free cell has at most three peers.
      for (let i = 0; i < 4; i++) {
        const digit = placed[i]
        support[i] |= digit ? digitMask(digit) : ALL_DIGITS & ~peers[i].reduce((mask, other) =>
          mask | (placed[other] ? digitMask(placed[other]) : 0), 0)
      }
      return
    }
    const digit = required[index]
    for (let i = 0; i < 4; i++) {
      const previous = placed[i]
      if (used & 1 << i || previous && previous !== digit || peers[i].some(other => placed[other] === digit)) continue
      placed[i] = digit
      assign(index + 1, used | 1 << i)
      placed[i] = previous
    }
  }
  assign(0, 0)
  return support[0] ? support : undefined
}

type PlacedRule = Extract<VariantRule, { type: 'parity' | 'digit-restriction' | 'thermometer' | 'slow-thermometer' | 'fast-thermometer' | 'bulbless-thermometer' | 'inside-grid' | 'consecutive-run' | 'quadruple' | 'quadruple-sum' | 'lettered-quadruples' }>

/** Local restrictions from placed digits. Other rules still contribute their own checks. */
export function variantPlacedRuleState(puzzle: VariantPuzzle | undefined, values: string) {
  const conditionalNeighbors = puzzle?.rules?.filter((rule): rule is Extract<VariantRule, { type: 'conditional-neighbor' }> => rule.type === 'conditional-neighbor') ?? []
  const parityLines = puzzle?.rules?.filter((rule): rule is Extract<VariantRule, { type: 'same-parity-line' | 'parity-line' }> => rule.type === 'same-parity-line' || rule.type === 'parity-line') ?? []
  const countingCircles = puzzle?.rules?.filter((rule): rule is Extract<VariantRule, { type: 'counting-circles' }> => rule.type === 'counting-circles') ?? []
  const rules = puzzle?.rules?.filter((rule): rule is PlacedRule => rule.type === 'parity' || rule.type === 'digit-restriction' || rule.type === 'thermometer' || rule.type === 'slow-thermometer' || rule.type === 'fast-thermometer' || rule.type === 'bulbless-thermometer' || rule.type === 'inside-grid' || rule.type === 'lettered-quadruples' ||
    rule.type === 'consecutive-run' && rule.fromBulb || isQuadrupleRule(rule))
  if (!rules?.length && !conditionalNeighbors.length && !parityLines.length && !countingCircles.length) return
  const allowed = Array<number>(81).fill(ALL_DIGITS)
  const conflicts = new Set<number>()
  for (const rule of countingCircles) for (let digit = 1; digit <= 9; digit++) {
    const placed = rule.cells.filter(cell => Number(values[cell]) === digit)
    const empty = rule.cells.filter(cell => values[cell] === '0')
    if (placed.length > digit || placed.length > 0 && placed.length + empty.length < digit) {
      for (const cell of placed) conflicts.add(cell)
    } else if (placed.length === digit) {
      for (const cell of empty) allowed[cell] &= ~digitMask(digit)
    } else if (placed.length > 0 && placed.length + empty.length === digit) {
      for (const cell of empty) allowed[cell] &= digitMask(digit)
    } else if (placed.length === 0 && empty.length < digit) {
      for (const cell of empty) allowed[cell] &= ~digitMask(digit)
    }
  }
  for (const rule of conditionalNeighbors) {
    for (let cell = 0; cell < 81; cell++) {
      const row = Math.floor(cell / 9), column = cell % 9
      const options = rule.alternatives.flatMap(alternative => {
        const targetRow = row + alternative.rowOffset, targetColumn = column + alternative.columnOffset
        return targetRow >= 0 && targetRow < 9 && targetColumn >= 0 && targetColumn < 9
          ? [{ cell: targetRow * 9 + targetColumn, digit: alternative.digit }] : []
      })
      const placed = Number(values[cell])
      if (placed === rule.triggerDigit && !options.some(option => Number(values[option.cell]) === option.digit)) conflicts.add(cell)
      else if (values[cell] === '0' && options.length && options.every(option => values[option.cell] !== '0' && Number(values[option.cell]) !== option.digit)) {
        allowed[cell] &= ~digitMask(rule.triggerDigit)
      }
    }
  }
  for (const rule of rules ?? []) {
    if (rule.type === 'parity') {
      const parity = rule.parity === 'odd' ? 0b101010101 : 0b010101010
      for (const cell of rule.cells) {
        if (values[cell] === '0') allowed[cell] &= parity
        else if (!(parity & digitMask(Number(values[cell])))) conflicts.add(cell)
      }
      continue
    }
    if (rule.type === 'digit-restriction') {
      const restriction = rule.digits.reduce((mask, digit) => mask | digitMask(digit), 0)
      for (const cell of rule.cells) {
        if (values[cell] === '0') allowed[cell] &= restriction
        else if (!(restriction & digitMask(Number(values[cell])))) conflicts.add(cell)
      }
      continue
    }
    if (rule.type === 'lettered-quadruples') {
      if (!permitsLetteredQuadruples(rule.clues, values)) {
        for (const clue of rule.clues) for (const cell of quadrupleCells(clue.topLeft)) {
          if (values[cell] !== '0') conflicts.add(cell)
        }
      }
      continue
    }
    if (rule.type === 'inside-grid') {
      const cells = rule.rows.flat()
      const placed = cells.filter(cell => values[cell] !== '0')
      const digits = new Set(placed.map(cell => Number(values[cell])))
      if (digits.size > rule.rows.length) for (const cell of placed) conflicts.add(cell)
      else if (digits.size === rule.rows.length) {
        const mask = [...digits].reduce((mask, digit) => mask | digitMask(digit), 0)
        for (const cell of cells) if (values[cell] === '0') allowed[cell] &= mask
      }
      continue
    }
    if (rule.type === 'consecutive-run') {
      const placed = rule.cells.findIndex(cell => values[cell] !== '0')
      const first = placed === -1 ? 0 : Number(values[rule.cells[placed]]) - placed
      const max = 10 - rule.cells.length
      const invalid = placed !== -1 && (first < 1 || first > max ||
        rule.cells.some((cell, i) => values[cell] !== '0' && Number(values[cell]) !== first + i))
      for (const [i, cell] of rule.cells.entries()) {
        if (invalid && values[cell] !== '0') conflicts.add(cell)
        else if (!invalid && values[cell] === '0') {
          allowed[cell] &= placed === -1 ? ((1 << max) - 1) << i : digitMask(first + i)
        }
      }
      continue
    }
    const isThermometer = rule.type === 'thermometer' || rule.type === 'slow-thermometer' || rule.type === 'fast-thermometer' || rule.type === 'bulbless-thermometer'
    const cells = isThermometer ? rule.cells : quadrupleCells(rule.topLeft)
    const support = isThermometer
      ? rule.type === 'bulbless-thermometer' ? bulblessThermometerSupport(cells, values)
        : thermometerSupport(cells, values, rule.type === 'slow-thermometer' ? 0 : rule.type === 'fast-thermometer' ? rule.minStep : 1)
      : quadrupleSupport(cells, rule.digits, values, puzzle?.regions, rule.type === 'quadruple-sum')
    for (const [i, cell] of cells.entries()) {
      if (!support && values[cell] !== '0') conflicts.add(cell)
      else if (support && values[cell] === '0') allowed[cell] &= support[i]
    }
  }
  let changed = true
  while (changed) {
    changed = false
    for (const rule of parityLines) for (let index = 1; index < rule.cells.length; index++) {
      const left = rule.cells[index - 1], right = rule.cells[index]
      const leftPlaced = values[left] !== '0', rightPlaced = values[right] !== '0'
      const leftDomain = leftPlaced ? digitMask(Number(values[left])) : allowed[left]
      const rightDomain = rightPlaced ? digitMask(Number(values[right])) : allowed[right]
      const leftOdd = leftDomain & ODD_DIGITS, leftEven = leftDomain & EVEN_DIGITS
      const rightOdd = rightDomain & ODD_DIGITS, rightEven = rightDomain & EVEN_DIGITS
      const sameParity = rule.type === 'same-parity-line'
      let leftSupport = 0, rightSupport = 0
      if (sameParity) {
        if (leftOdd && rightOdd) { leftSupport |= leftOdd; rightSupport |= rightOdd }
        if (leftEven && rightEven) { leftSupport |= leftEven; rightSupport |= rightEven }
      } else {
        if (leftOdd && rightEven) { leftSupport |= leftOdd; rightSupport |= rightEven }
        if (leftEven && rightOdd) { leftSupport |= leftEven; rightSupport |= rightOdd }
      }
      if (leftPlaced && !leftSupport) conflicts.add(left)
      else if (!leftPlaced) {
        const next = allowed[left] & leftSupport
        if (next !== allowed[left]) { allowed[left] = next; changed = true }
      }
      if (rightPlaced && !rightSupport) conflicts.add(right)
      else if (!rightPlaced) {
        const next = allowed[right] & rightSupport
        if (next !== allowed[right]) { allowed[right] = next; changed = true }
      }
    }
  }
  return { allowed, conflicts }
}
