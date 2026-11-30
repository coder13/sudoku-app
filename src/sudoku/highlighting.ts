import { placedDigitCounts } from './game.ts'

export type DigitHighlightMatch = 'all' | 'any'
export type DigitHighlight = { mask: number; match: DigitHighlightMatch; pinnedMask?: number }
export const defaultDigitHighlight: DigitHighlight = { mask: 0, match: 'all' }

function highlightWithPins(mask: number, match: DigitHighlightMatch): DigitHighlight {
  return mask ? { mask, pinnedMask: mask, match } : { mask, match }
}

export function togglePinnedDigit(current: DigitHighlight, digit: number, activeDigit?: number | null, match = current.match) {
  const bit = 1 << (digit - 1)
  const selected = current.mask | (activeDigit ? 1 << (activeDigit - 1) : 0)
  return highlightWithPins(current.pinnedMask ? current.pinnedMask ^ bit : selected | bit, match)
}

export function readDigitHighlight(value: (DigitHighlight & { previewDigit?: number }) | undefined): DigitHighlight {
  if (!value || !Number.isInteger(value.mask) || value.mask < 0 || value.mask > 0x1ff) return defaultDigitHighlight
  const { pinnedMask, previewDigit } = value
  const match = value.match === 'any' ? 'any' : 'all'
  if (pinnedMask && Number.isInteger(pinnedMask) && pinnedMask > 0 && pinnedMask <= 0x1ff) {
    // Older saves included one temporary digit alongside the pins.
    const preview = previewDigit && Number.isInteger(previewDigit) && previewDigit >= 1 && previewDigit <= 9 ? 1 << (previewDigit - 1) : 0
    return highlightWithPins(pinnedMask | value.mask | preview, match)
  }
  return { mask: value.mask, match }
}

export function activeHighlightDigit(
  values: string,
  selected: readonly number[],
  active: number,
  selectedDigit?: number | null,
) {
  const cellDigit = selected.includes(active) ? Number(values[active]) : 0
  return selectedDigit || cellDigit || null
}

export function nextIncompleteDigit(values: string, current: number | null, gridSize = 9) {
  const counts = placedDigitCounts(values)
  for (let offset = 0; offset < gridSize; offset++) {
    const digit = ((current ?? 0) + offset) % gridSize + 1
    if (counts[digit] < gridSize) return digit
  }
  return null
}

export function functionKeyDigit(key: string) {
  const match = /^F([1-9])$/i.exec(key)
  return match ? Number(match[1]) : null
}

export function givenDigitAt(givens: string, index: number) {
  const digit = Number(givens[index])
  return digit || null
}

export function onlyGivensSelected(givens: string, selected: readonly number[]) {
  return selected.length > 0 && selected.every((index) => givens[index] !== '0')
}
