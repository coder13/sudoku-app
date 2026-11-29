import type { VariantPuzzle } from './engine.ts'

type PillArrowRule = Extract<NonNullable<VariantPuzzle['rules']>[number], { type: 'pill-arrow' }>

/** Place values in authored pill order, from its first (highest) digit to its last. */
export function pillArrowPlaces(length: number) {
  return Array.from({ length }, (_, index) => 10 ** (length - index - 1))
}

/** The cell where the shaft joins a pill, preserving the two-cell format. */
export function pillArrowAttachmentCell(rule: PillArrowRule) {
  return rule.pill[rule.fromHundreds ? 0 : rule.fromTens ? rule.pill.length - 2 : rule.pill.length - 1]
}

/** Sum support for placed digits. Houses are checked separately. */
export function pillArrowState(puzzle: VariantPuzzle | undefined, values: string) {
  const clues = puzzle?.rules?.filter(rule => rule.type === 'pill-arrow')
  if (!clues?.length) return
  const allowed = Array<number>(81).fill(511)
  const conflicts = new Set<number>()
  for (const { pill, cells } of clues) {
    const sum = cells.reduce((total, cell) => total + Number(values[cell]), 0)
    const empty = cells.filter(cell => values[cell] === '0')
    const places = pillArrowPlaces(pill.length)
    const pillMasks = Array<number>(pill.length).fill(0)
    let pathMask = 0
    const visit = (index: number, target: number) => {
      if (index < pill.length) {
        const placed = Number(values[pill[index]])
        for (let digit = 1; digit <= 9; digit++) {
          if (placed && placed !== digit) continue
          visit(index + 1, target + digit * places[index])
        }
        return
      }
      const remaining = target - sum
      if (remaining < empty.length || remaining > 9 * empty.length) return
      pill.forEach((cell, position) => { pillMasks[position] |= 1 << (Math.floor(target / places[position]) % 10 - 1) })
      if (empty.length) for (let digit = 1; digit <= 9; digit++) {
        const rest = remaining - digit
        if (rest >= empty.length - 1 && rest <= 9 * (empty.length - 1)) pathMask |= 1 << (digit - 1)
      }
    }
    visit(0, 0)
    pill.forEach((cell, index) => { allowed[cell] &= pillMasks[index] })
    for (const cell of empty) allowed[cell] &= pathMask
    if (pillMasks.some(mask => !mask)) for (const cell of [...pill, ...cells]) if (values[cell] !== '0') conflicts.add(cell)
  }
  return { allowed, conflicts }
}
