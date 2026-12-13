import { isJigsawSize, isRectangularSize, SIX_BOXLESS_GRID } from '../grid.ts'
import { decodeSizedSudokuPad, decodeSudokuPadEnvelope, normalizeSudokuPadText } from '../sized-sudoku-pad.ts'
import { hasDeclaredSudokuPadJigsaw, hasSudokuPadCountingCirclesRule, hasSudokuPadSolutionAnnotation, readFoggedDoubleArrowSudokuPad, readLinkedDoubleArrowSudokuPad, readSizedRuleSudokuPad, readSudokuPadAmbiguousLines, readSudokuPadXSumDots } from '../sized-rule-sudoku-pad.ts'
import { digitRuns } from './digit-runs.ts'
import { FP_CODE, fromFPuzzles } from './f-puzzles.ts'
import { fetchPublishedExport } from './published-link.ts'
import { readClassicSudokuPad } from './sudoku-pad-classic.ts'
import { readSudokuPadHorsePillArmor } from './sudoku-pad-horse-pill-armor.ts'
import { readSudokuPadDigital } from './sudoku-pad-digital.ts'
import { isSudokuPadNudge, readSudokuPadNudge } from './sudoku-pad-nudge.ts'
import { isSudokuPadFoggySkyscrapers, readSudokuPadFoggySkyscrapers } from './sudoku-pad-foggy-skyscrapers.ts'
import { readSudokuPadMinesweeper } from './sudoku-pad-minesweeper.ts'
import { isSudokuPadForkingPaths, readSudokuPadForkingPaths } from './sudoku-pad-forking-paths.ts'
import { decodeRollSudokuPad, isRollSudokuPadEnvelope } from '../roll-import.ts'
import { isDeconstructionSudokuPadEnvelope, readDeconstructionSudokuPad } from '../deconstruction.ts'
import { record } from './shared.ts'
import type { ImportResult, PuzzleImporter } from './types.ts'

const publishedId = /^[A-Za-z0-9_-]{1,64}(?:\/[A-Za-z0-9_-]{1,64})?$/
const chaosConstructionSevenId = 'xqp0zvrs5f'
const compactSudokuPadDataPrefix = 'sudokupad-data:'

function chaosConstructionSeven(): ImportResult {
  return {
    givens: '0'.repeat(36),
    grid: SIX_BOXLESS_GRID,
    sizedRules: [
      { type: 'chaos-construction' },
      { type: 'thermometer', cells: [9, 8] },
      { type: 'thermometer', cells: [15, 21, 26] },
    ],
    sizedAuthor: 'Phistomefel',
    title: 'Chaos Construction: Seven',
  }
}

function fromSudokuPadData(data: unknown, code: string): ImportResult {
  if (isSudokuPadForkingPaths(data)) return readSudokuPadForkingPaths(data)
  if (record(data) && record(data.metadata) && typeof data.metadata.rules === 'string' &&
    /\bminesweeper\b/i.test(data.metadata.rules)) return readSudokuPadMinesweeper(data)
  if (record(data) && (data.id === 'sxsm_ChinStrap_318d071f97b30885a289f7176a572720' ||
    record(data.metadata) && data.metadata.title === 'Horse Pill Armor DLC')) return readSudokuPadHorsePillArmor(data)
  if (isRollSudokuPadEnvelope(data)) {
    const puzzle = decodeRollSudokuPad(data)
    return { givens: puzzle.position.digits.join(''), title: puzzle.title, roll: { code }, authoredSolution: puzzle.authoredSolution }
  }
  if (isDeconstructionSudokuPadEnvelope(data)) {
    const puzzle = readDeconstructionSudokuPad(data, code)
    return { givens: puzzle.givens, title: puzzle.title, deconstruction: { code } }
  }
  if (isSudokuPadFoggySkyscrapers(data)) return readSudokuPadFoggySkyscrapers(data)
  if (record(data)) {
    if (isSudokuPadNudge(data)) return readSudokuPadNudge(data)
    const ambiguousLines = readSudokuPadAmbiguousLines(data)
    if (ambiguousLines) return ambiguousLines
    const digital = readSudokuPadDigital(data)
    if (digital) return digital
  }
  if (record(data) && Array.isArray(data.cells) && data.cells.length === 9 &&
    record(data.metadata) && data.metadata.title === 'Zipper Zipper') {
    return readSizedRuleSudokuPad(data)
  }
  if (record(data) && Array.isArray(data.cells) && data.cells.length === 9 &&
    record(data.metadata) && typeof data.metadata.rules === 'string' &&
    /(?:^|\n)-?Halvers:/i.test(data.metadata.rules)) {
    return readSizedRuleSudokuPad(data)
  }
  if (record(data) && Array.isArray(data.cells) && data.cells.length === 9 &&
    record(data.metadata) && typeof data.metadata.rules === 'string' &&
    (/\bDouble Arrows:/i.test(data.metadata.rules) ||
      hasSudokuPadCountingCirclesRule(data.metadata.rules) &&
        !/(?:COUNTING CIRCLES\s+)?A digit in a circle indicates exactly how many circles contain that digit\.?/i.test(data.metadata.rules) ||
      /(?:^|\n)Product-Sum Lines:/i.test(data.metadata.rules))) {
    const foggedDoubleArrow = readFoggedDoubleArrowSudokuPad(data)
    if (foggedDoubleArrow) return foggedDoubleArrow
    return { ...readSizedRuleSudokuPad(data) }
  }
  if (record(data) && Array.isArray(data.cells) && data.cells.length === 9) {
    return readClassicSudokuPad(data)
  }
  if (record(data) && Array.isArray(data.cells) && data.cells.length === 5 && Array.isArray(data.regions) && data.regions.length === 4 &&
    (record(data.metadata) && typeof data.metadata.rules === 'string' && /X-Sums:\s*numbers outside the grid/i.test(data.metadata.rules) ||
      Array.isArray(data.cages) && data.cages.some(cage => record(cage) && typeof cage.value === 'string' && /^rules: .*X-Sums:/is.test(cage.value)))) {
    return readSudokuPadXSumDots(data)
  }
  if (record(data) && Array.isArray(data.cells) && Array.isArray(data.regions) &&
    (data.regions.length === 4 || isRectangularSize(data.regions.length)) && data.cells.length === data.regions.length + 2) {
    return { ...readLinkedDoubleArrowSudokuPad(data) }
  }
  if (record(data) && Array.isArray(data.cells) &&
    (!(Array.isArray(data.cages) && data.cages.some(cage => record(cage) && typeof cage.value === 'string')) ||
      data.cells.length >= 6 || record(data.metadata) && (
        hasSudokuPadSolutionAnnotation(data.cages, data.metadata.solution) ||
        typeof data.metadata.rules === 'string' && /The product of the digits inside the cage is equal to \d+\./i.test(data.metadata.rules))) &&
    (isRectangularSize(data.cells.length) || isJigsawSize(data.cells.length) ||
      data.cells.length === 4 && (hasDeclaredSudokuPadJigsaw(record(data.metadata) ? data.metadata.rules : undefined) ||
        ['lines', 'underlays', 'overlays', 'arrows'].some(field => Object.hasOwn(data, field))))) {
    return { ...readSizedRuleSudokuPad(data) }
  }
  const { givens, grid, rules, source } = decodeSizedSudokuPad(code, data)
  return { givens, grid, algebraic: { rules, source } }
}

export function fromSudokuPad(code: string): ImportResult {
  if (/^scf/i.test(code)) return digitRuns(code.slice(3), 'SudokuPad')
  if (FP_CODE.test(code)) return fromFPuzzles(code.replace(FP_CODE, ''), 'SudokuPad')
  if (code.startsWith(compactSudokuPadDataPrefix)) {
    return fromSudokuPadData(normalizeSudokuPadText(code.slice(compactSudokuPadDataPrefix.length)), code)
  }
  if (/^(scl|ctc)/i.test(code)) return fromSudokuPadData(decodeSudokuPadEnvelope(code), code)
  throw new Error('This SudokuPad link does not contain the puzzle data. For Classic puzzles, copy the 81 givens.')
}

export const sudokuPad = {
  format: 'SudokuPad',
  links: {
    domains: ['sudokupad.app', 'beta.sudokupad.app', 'sudokupad.svencodes.com', 'app.crackingthecryptic.com'],
    absoluteOnly: ['sudokupad.svencodes.com', 'app.crackingthecryptic.com'],
    async read(url) {
      const host = url.hostname.replace(/^www\./, '')
      const path = url.pathname.slice(1).replace(/\/$/, '')
      const pathCode = decodeURIComponent(path)
      const code = pathCode || url.searchParams.get('puzzleid') || ''
      if (host === 'sudokupad.svencodes.com' || host === 'app.crackingthecryptic.com') {
        const directPuzzle = /^puzzle\/(.+)$/i.exec(pathCode)
        if (directPuzzle) return fromSudokuPad(directPuzzle[1])
        const linkedSudoku = /^sudoku\/(.+)$/i.exec(pathCode)?.[1]
        if (linkedSudoku && publishedId.test(linkedSudoku) && !/%2f/i.test(path)) {
          return fromSudokuPad((await fetchPublishedExport('sudokupad', linkedSudoku)).code)
        }
        const linkedEndless = /^ctclegacy\/([A-Za-z0-9_-]{1,64})$/i.exec(pathCode)
        if (linkedEndless) {
          return fromSudokuPad((await fetchPublishedExport('sudokupad', `endless/${linkedEndless[1]}`)).code)
        }
      }
      if ((host === 'sudokupad.app' || host === 'beta.sudokupad.app') && !/%2f/i.test(path)) {
        const linkedPuzzle = /^sudoku\/(.+)$/i.exec(pathCode)?.[1]
        if (linkedPuzzle && publishedId.test(linkedPuzzle)) {
          return fromSudokuPad((await fetchPublishedExport('sudokupad', linkedPuzzle)).code)
        }
      }
      if ((host === 'sudokupad.app' || host === 'beta.sudokupad.app') && code === chaosConstructionSevenId) return chaosConstructionSeven()
      if ((host === 'sudokupad.app' || host === 'beta.sudokupad.app') && !/%2f/i.test(path) && publishedId.test(code) &&
        !/^(?:scl|ctc|scf|fpuz)/i.test(code)) return fromSudokuPad((await fetchPublishedExport('sudokupad', code)).code)
      return fromSudokuPad(code)
    },
  },
  readText(text) {
    if (text.startsWith(compactSudokuPadDataPrefix) || /^(scf|scl|ctc)/i.test(text)) return fromSudokuPad(text)
    if (text.startsWith('{')) {
      let data: unknown
      try { data = JSON.parse(text) } catch { return }
      if (record(data) && isSudokuPadNudge(data)) return readSudokuPadNudge(data)
    }
  },
} as const satisfies PuzzleImporter
