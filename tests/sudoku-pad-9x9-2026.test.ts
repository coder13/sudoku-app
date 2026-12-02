import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import worker from '../cloudflare/pages/_worker.js'
import lzString from 'lz-string'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { prepareImportedPuzzle } from '../src/sudoku/puzzle-preview.ts'
import { useWasmWorker } from './helpers/wasm-worker.ts'

const fixture = readFileSync(new URL('./fixtures/sudokupad-9x9-2026-whispers-killer-kropki.fpuz', import.meta.url), 'utf8').trim()
const source = JSON.parse(lzString.decompressFromBase64(fixture.slice(4))!) as Record<string, any>
const solution = '143659782726138459598274631461827593957341268382965147679413825814592376235786914'
const expectedRules = [
  { type: 'whispers', cells: [9, 10, 19, 27, 36, 45, 46], minDifference: 5 },
  { type: 'whispers', cells: [47, 38, 29, 20, 21, 30, 39, 48, 57, 56], minDifference: 5 },
  { type: 'whispers', cells: [31, 32, 41, 49, 58, 67, 68], minDifference: 5 },
  { type: 'whispers', cells: [60, 61, 70, 79, 78, 69], minDifference: 5 },
  { type: 'whispers', cells: [43, 51, 60, 69], minDifference: 5 },
  { type: 'kropki', consecutive: { pairs: [[2, 1], [24, 33]] }, ratioTwo: { pairs: [[1, 10], [2, 11]] } },
  {
    type: 'killer-cages',
    cages: [
      { cells: [54, 63, 64, 72, 73], sum: 20 },
      { cells: [74, 75, 76, 77], sum: 26 },
      { cells: [3, 4, 5], sum: 20 },
      { cells: [6, 7, 8, 17], sum: 26 },
      { cells: [44, 53, 62, 71], sum: 26 },
      { cells: [22, 23, 24, 25], sum: 20 },
    ],
  },
]

useWasmWorker()

function assertPuzzle(imported: Awaited<ReturnType<typeof detectPuzzle>>) {
  assert.equal(imported.title, '2026')
  assert.equal(imported.sizedAuthor, 'DocLogic')
  assert.equal(imported.givens, '0'.repeat(81))
  assert.equal(imported.authoredSolution, solution)
  assert.deepEqual(imported.variant?.puzzle.rules, expectedRules)
}

test('imports the published 9×9 Whispers, Killer, and Kropki puzzle from its F-Puzzles export', async () => {
  assertPuzzle(await detectPuzzle(fixture))
  assertPuzzle(await detectPuzzle(JSON.stringify(source)))
})

test('imports the published puzzle through its SudokuPad URL and validates its completion in Preview', async (context) => {
  const requests: string[] = []
  context.mock.method(globalThis, 'fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    requests.push(url)
    if (url === 'https://sudokupad.app/api/puzzle/2tudariabx') return new Response(fixture)
    return worker.fetch(new Request(new URL(url, 'https://sudoku.example'), init), {}, {})
  })

  const imported = await detectPuzzle('https://sudokupad.app/2tudariabx')
  assertPuzzle(imported)
  assert.deepEqual(requests, [
    '/api/v1/import/sudokupad/2tudariabx',
    'https://sudokupad.app/api/puzzle/2tudariabx',
  ])

  const preview = await prepareImportedPuzzle(fixture, [], { deferRating: true })
  assert.deepEqual(preview.game.variant?.puzzle.rules, expectedRules)
  assert.equal(preview.game.variant?.solution, solution)
})

test('rejects German Whispers metadata that does not match the line layer', async () => {
  const withoutRule = structuredClone(source)
  withoutRule.ruleset = withoutRule.ruleset.replace(/German Whispers:[^\n]+\n/, '')
  await assert.rejects(detectPuzzle(JSON.stringify(withoutRule)), /German Whispers rules that do not match its clues/)

  const withoutLines = structuredClone(source)
  delete withoutLines.line
  await assert.rejects(detectPuzzle(JSON.stringify(withoutLines)), /German Whispers rules that do not match its clues/)
})

test('rejects unsupported Whispers styling and nonadjacent paths', async () => {
  const unknownStyle = structuredClone(source)
  unknownStyle.line[0].outlineC = '#123456'
  await assert.rejects(detectPuzzle(JSON.stringify(unknownStyle)), /unsupported German Whispers line styling/)

  const nonadjacent = structuredClone(source)
  nonadjacent.line[0].lines[0] = ['R2C1', 'R3C3']
  await assert.rejects(detectPuzzle(JSON.stringify(nonadjacent)), /invalid German Whispers path/)
})
