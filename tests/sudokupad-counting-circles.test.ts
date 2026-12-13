import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import lzString from 'lz-string'
import worker from '../cloudflare/pages/_worker.js'
import { EngineError, runEngine, type VariantPuzzle } from '../src/sudoku/engine.ts'
import { parsePuzzleExport, puzzleExportText } from '../src/sudoku/puzzle-sharing.ts'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { decodeSudokuPadEnvelope } from '../src/sudoku/sized-sudoku-pad.ts'
import { prepareDetectedPuzzle } from '../src/sudoku/puzzle-preview.ts'
import { variantHintChoice } from '../src/sudoku/variant-hints.ts'
import { readGame } from '../src/sudoku/storage.ts'
import { useWasmWorker } from './helpers/wasm-worker.ts'

const sourceUrl = 'https://sudokupad.app/QbPRdNNRMH'
const sourceCode = readFileSync(
  new URL('./fixtures/sudokupad-clockwork-counting-circles.scl', import.meta.url), 'utf8',
).trim()

useWasmWorker()

async function candidates(puzzle: VariantPuzzle, entries: string) {
  try {
    return await runEngine({ type: 'variant', operation: 'candidates', position: { puzzle, entries } })
  } catch (error) {
    if (error instanceof EngineError && (error.code === 'conflict' || error.code === 'unsolvable')) return null
    throw error
  }
}

function circleEntries(givens: string, circleCells: readonly number[], values: string) {
  const entries = Array<string>(81).fill('0')
  for (const cell of circleCells) if (givens[cell] === '0') entries[cell] = values[cell]
  return entries.join('')
}

test('#622 imports Clockwork as a standard 9×9 variant and keeps its rule through play, hints, saves, and sharing', async ({ mock }) => {
  const requests: string[] = []
  mock.method(globalThis, 'fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    requests.push(url)
    if (url === 'https://sudokupad.app/api/puzzle/QbPRdNNRMH') return new Response(sourceCode)
    return worker.fetch(new Request(new URL(url, 'https://sudoku.example'), init), {}, {})
  })

  const imported = await detectPuzzle(sourceUrl)
  assert.deepEqual(requests, [
    '/api/v1/import/sudokupad/QbPRdNNRMH',
    'https://sudokupad.app/api/puzzle/QbPRdNNRMH',
  ])
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, 'Clockwork')
  assert.equal(imported.sizedAuthor, 'shamShaman')
  assert.equal(imported.givens, '000010000080000020000000000000000000700000003000090000008000200060001040000050000')
  assert.equal(imported.authoredSolution, '623514897584379621971268354219436785745182963836795412158643279367921548492857136')
  assert.equal(imported.grid, undefined)
  assert.equal(imported.sizedRules, undefined)
  assert.deepEqual(imported.variant?.puzzle.rules, [{
    type: 'counting-circles',
    cells: [0, 4, 8, 25, 15, 11, 19, 36, 72, 55, 65, 80, 69, 61, 76, 37, 47, 48, 30, 32, 50, 33, 43],
  }])
  assert.ok(imported.variant)

  const preview = await prepareDetectedPuzzle(imported, [], { deferRating: true })
  const game = preview.game
  assert.equal(game.variant?.solution, imported.authoredSolution)
  assert.deepEqual(game.variant?.puzzle.rules, imported.variant.puzzle.rules)

  const circleCells = imported.variant.puzzle.rules![0].type === 'counting-circles'
    ? imported.variant.puzzle.rules[0].cells : []
  const solution = imported.authoredSolution!
  const mostlySolvedEntries = Array.from(solution, (digit, cell) =>
    imported.givens[cell] === '0' && !circleCells.includes(cell) ? digit : '0',
  ).join('')
  const mostlySolved = await candidates(imported.variant.puzzle, mostlySolvedEntries)
  assert.ok(mostlySolved)
  const possibleCircleDigits = new Set<number>()
  for (const cell of circleCells) {
    if (imported.givens[cell] !== '0') possibleCircleDigits.add(Number(imported.givens[cell]))
    else for (let digit = 1; digit <= 9; digit++) {
      if (mostlySolved[cell] & (1 << (digit - 1))) possibleCircleDigits.add(digit)
    }
  }
  assert.deepEqual([...possibleCircleDigits].sort((a, b) => a - b), [1, 4, 5, 6, 7],
    '2, 3, 8, and 9 can remain absent from the circles')

  const circleDigits = [1, 4, 5, 6, 7]
  const withoutRule: VariantPuzzle = {
    ...imported.variant.puzzle,
    rules: imported.variant.puzzle.rules?.filter(rule => rule.type !== 'counting-circles'),
  }
  let overCountEntries: string | undefined
  for (const cell of circleCells) {
    if (imported.givens[cell] !== '0') continue
    const entries = Array<string>(81).fill('0')
    entries[cell] = '1'
    if (await candidates(withoutRule, entries.join(''))) {
      overCountEntries = entries.join('')
      assert.equal(await candidates(imported.variant.puzzle, overCountEntries), null,
        'a second 1 conflicts with the exact count of one')
      break
    }
  }
  assert.ok(overCountEntries, 'find a second 1 that does not conflict with classic Sudoku')

  let unattainableEntries: string | undefined
  for (const target of circleCells.filter(cell => solution[cell] === '4' && imported.givens[cell] === '0')) {
    for (const digit of circleDigits.filter(value => value !== 4)) {
      const values = Array.from(solution)
      values[target] = String(digit)
      const entries = circleEntries(imported.givens, circleCells, values.join(''))
      if (await candidates(withoutRule, entries)) {
        unattainableEntries = entries
        break
      }
    }
    if (unattainableEntries) break
  }
  assert.ok(unattainableEntries, 'find a position with three 4s that is otherwise valid')
  assert.equal(await candidates(imported.variant.puzzle, unattainableEntries), null,
    'three 4s cannot meet the required count of four when every circle is occupied')

  const hintPuzzle: VariantPuzzle = {
    version: 1,
    givens: '0'.repeat(81),
    rules: [{ type: 'counting-circles', cells: [0, 13, 26] }],
  }
  const hintEntries = `1${'0'.repeat(80)}`
  const deductions = await runEngine({ type: 'variant', operation: 'hints', position: { puzzle: hintPuzzle, entries: hintEntries },
    techniqueOrder: ['counting-circles'], limit: 20 })
  const deduction = deductions.find(hint => hint.technique === 'counting-circles')
  assert.ok(deduction)
  assert.deepEqual(deduction.actions.filter(action => 'eliminate' in action && action.eliminate.digit === 1)
    .map(action => action.eliminate), [
    { cell: 13, digit: 1 }, { cell: 26, digit: 1 },
  ])
  const hint = variantHintChoice(deduction, hintPuzzle)
  assert.match(hint.evidence.variant?.description ?? '', /absent from the circles/i)
  assert.match(hint.evidence.variant?.reason ?? '', /exactly that many circles/i)

  const reloaded = readGame(game.id, JSON.stringify(game))
  assert.deepEqual(reloaded?.variant?.puzzle.rules, imported.variant.puzzle.rules)
  const shared = parsePuzzleExport(puzzleExportText(game))
  assert.deepEqual(shared.variant?.puzzle.rules, imported.variant.puzzle.rules)
})

test('published SudokuPad links accept Counting Circles and Killer rule wording', async ({ mock }) => {
  const payload = decodeSudokuPadEnvelope(sourceCode) as {
    metadata: { rules: string }
    cages: unknown[]
  }
  const originalRules = payload.metadata.rules
  payload.metadata.rules = originalRules.replace(
    'A digit in a circle indicates exactly how many circles contain that digit.',
    'A digit in a circle indicates how many times that digit appears in circles.',
  ) + '\nIn each cage, digits do not repeat and sum to the given total.'
  assert.notEqual(payload.metadata.rules, originalRules)
  payload.cages = [{ cells: [[0, 0], [0, 1]], value: 8, unique: true }]
  const alternateCode = `scl${lzString.compressToBase64(JSON.stringify(payload))}`

  const requests: string[] = []
  mock.method(globalThis, 'fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    requests.push(url)
    if (url === 'https://sudokupad.app/api/puzzle/QbPRdNNRMH') return new Response(alternateCode)
    return worker.fetch(new Request(new URL(url, 'https://sudoku.example'), init), {}, {})
  })

  const imported = await detectPuzzle(sourceUrl)
  assert.deepEqual(requests, [
    '/api/v1/import/sudokupad/QbPRdNNRMH',
    'https://sudokupad.app/api/puzzle/QbPRdNNRMH',
  ])
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, 'Clockwork')
  assert.ok(imported.sizedRules?.some(rule => rule.type === 'constraint-alternatives' && rule.family === 'counting-circles'))
  assert.ok(imported.sizedRules?.some(rule => rule.type === 'killer-cages' && rule.cages.length === 1))
})
