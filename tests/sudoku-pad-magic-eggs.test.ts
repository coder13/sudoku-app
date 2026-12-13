import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import lzString from 'lz-string'
import { conflictsOf, enter } from '../src/sudoku/game.ts'
import worker from '../cloudflare/pages/_worker.js'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { prepareImportedPuzzle } from '../src/sudoku/puzzle-preview.ts'
import { parsePuzzleExport, puzzleExportText } from '../src/sudoku/puzzle-sharing.ts'
import { decodeSudokuPadPayload } from '../src/sudoku/sized-sudoku-pad.ts'
import { readGame } from '../src/sudoku/storage.ts'
import { useWasmWorker } from './helpers/wasm-worker.ts'

const code = readFileSync(new URL('./fixtures/sudokupad-magic-eggs.scl', import.meta.url), 'utf8').trim()
const solution = '618479253753621498294583617529316784841297536367854921936145872185762349472938165'
const expectedRules = [
  { type: 'magic-square', cells: [0, 1, 2, 9, 10, 11, 18, 19, 20] },
  { type: 'kropki', ratioTwo: { pairs: [[46, 55], [23, 32]] } },
  { type: 'whispers', cells: [50, 51, 43, 34, 25, 16, 6, 5, 13, 22, 31, 40, 50], minDifference: 5 },
  { type: 'whispers', cells: [28, 29, 39, 48, 57, 66, 74, 73, 63, 54, 45, 36, 28], minDifference: 5 },
  { type: 'renban', cells: [54, 64, 56, 66] },
  { type: 'renban', cells: [13, 23, 15, 25] },
  { type: 'parity', parity: 'odd', cells: [45, 55, 47, 57] },
  { type: 'parity', parity: 'even', cells: [22, 32, 24, 34] },
]

useWasmWorker()

function assertMagicEggs(imported: Awaited<ReturnType<typeof detectPuzzle>>) {
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, 'Magic Eggs')
  assert.equal(imported.sizedAuthor, 'James Kopp')
  assert.equal(imported.givens, '0'.repeat(81))
  assert.equal(imported.authoredSolution, solution)
  assert.ok(imported.variant)
  assert.deepEqual(imported.variant.puzzle.rules, expectedRules)
  assert.deepEqual(conflictsOf(solution, imported.variant.puzzle), new Set())
}

function encode(payload: unknown) {
  return `scl${lzString.compressToBase64(JSON.stringify(payload))}`
}

test('imports Magic Eggs with its Magic Square, all colored lines, Kropki dots, and completion', async () => {
  const imported = await detectPuzzle(code)
  assertMagicEggs(imported)

  const preview = await prepareImportedPuzzle(code, [], { deferRating: true })
  assert.deepEqual(preview.game.variant?.puzzle.rules, expectedRules)
  assert.equal(preview.game.variant?.solution, solution)
})

test('imports Magic Eggs from its published link through the Worker and keeps it through sharing', async ({ mock }) => {
  const requests: string[] = []
  mock.method(globalThis, 'fetch', async (input: string | URL | Request, options?: RequestInit) => {
    const url = String(input)
    requests.push(url)
    if (url === '/api/v1/import/sudokupad/6gv40dsdo2') {
      return worker.fetch(new Request(new URL(url, 'https://sudoku.example'), options), {}, {})
    }
    if (url === 'https://sudokupad.app/api/puzzle/6gv40dsdo2') return new Response(code)
    return new Response('Not found.', { status: 404 })
  })

  const url = 'https://sudokupad.app/6gv40dsdo2'
  const preview = await prepareImportedPuzzle(url, [], { deferRating: true })
  assert.deepEqual(preview.game.variant?.puzzle.rules, expectedRules)
  assert.equal(preview.game.variant?.solution, solution)
  assert.deepEqual(requests, [
    '/api/v1/import/sudokupad/6gv40dsdo2',
    'https://sudokupad.app/api/puzzle/6gv40dsdo2',
  ])

  const played = enter(preview.game, [0], 'value', 6)
  const restored = readGame(played.id, JSON.stringify(played))
  assert.ok(restored)
  assert.deepEqual(restored.variant, played.variant)
  assert.deepEqual(parsePuzzleExport(puzzleExportText(played)).variant, {
    id: 'mixed', puzzle: preview.game.variant?.puzzle,
  })
})

test('rejects Magic Eggs when rule text or clue styling does not match its export', async () => {
  const changedLineColor = decodeSudokuPadPayload(code) as { lines: { color: string }[] }
  changedLineColor.lines[2].color = '#ff0000ff'
  await assert.rejects(detectPuzzle(encode(changedLineColor)), /unsupported colored-line styling/)

  const missingEvenRule = decodeSudokuPadPayload(code) as { metadata: { rules: string } }
  missingEvenRule.metadata.rules = missingEvenRule.metadata.rules.replace('Digits on the blue line are even.', '')
  await assert.rejects(detectPuzzle(encode(missingEvenRule)), /unsupported colored-line styling/)

  const changedKropkiRule = decodeSudokuPadPayload(code) as { metadata: { rules: string } }
  changedKropkiRule.metadata.rules = changedKropkiRule.metadata.rules.replace('black dots are shown', 'black dots are visible')
  await assert.rejects(detectPuzzle(encode(changedKropkiRule)), /authored rules this importer cannot verify/)
})
