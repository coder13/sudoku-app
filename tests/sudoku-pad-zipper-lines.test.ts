import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import lzString from 'lz-string'
import { conflictsOf, enter } from '../src/sudoku/game.ts'
import worker from '../cloudflare/pages/_worker.js'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { prepareImportedPuzzle } from '../src/sudoku/puzzle-preview.ts'
import { parsePuzzleExport, puzzleExportText } from '../src/sudoku/puzzle-sharing.ts'
import { readGame } from '../src/sudoku/storage.ts'
import { useWasmWorker } from './helpers/wasm-worker.ts'

const code = readFileSync(new URL('./fixtures/sudokupad-zipper-lines.fpuz', import.meta.url), 'utf8').trim()
const solution = '314628975287951346695473218576842139149735862823196754931264587452387691768519423'
const zipperLines = [
  [20, 21, 22, 23, 32],
  [24, 33, 42, 51, 50],
  [60, 59, 58, 57, 48],
  [56, 47, 38, 29, 30],
  [14, 15, 16, 25, 34],
  [46, 55, 64, 65, 66],
  [1, 0, 9],
  [71, 80, 79],
]

useWasmWorker()

function assertZipperLines(imported: Awaited<ReturnType<typeof detectPuzzle>>) {
  assert.equal(imported.title, 'Zipper Lines')
  assert.equal(imported.sizedAuthor, 'Philip Newman')
  assert.equal(imported.givens, '300000000000000040000070000500000000009000800000000004000060000050000000000000003')
  assert.equal(imported.authoredSolution, solution)
  assert.ok(imported.variant)
  assert.deepEqual(imported.variant.puzzle.rules, zipperLines.map(cells => ({ type: 'zipper', cells })))
  assert.deepEqual(conflictsOf(solution, imported.variant.puzzle), new Set())
}

function decodePayload() {
  const compressed = decodeURIComponent(code.slice(4)).replaceAll(' ', '+')
  return JSON.parse(lzString.decompressFromBase64(compressed)!) as {
    ruleset: string
    line: { lines: string[][]; outlineC: string; width: number }[]
  }
}

test('imports the published 9×9 Zipper Lines puzzle and preserves its solution', async () => {
  const imported = await detectPuzzle(code)
  assertZipperLines(imported)

  const preview = await prepareImportedPuzzle(code, [], { deferRating: true })
  assert.deepEqual(preview.game.variant?.puzzle, imported.variant?.puzzle)
  assert.equal(preview.game.variant?.solution, solution)

  const played = enter(preview.game, [0], 'value', 3)
  const restored = readGame(played.id, JSON.stringify(played))
  assert.ok(restored)
  assert.deepEqual(restored.variant, played.variant)
  assert.deepEqual(parsePuzzleExport(puzzleExportText(played)).variant, {
    id: 'mixed', puzzle: imported.variant!.puzzle,
  })
})

test('imports the published SudokuPad URL through the Worker', async ({ mock }) => {
  const requests: string[] = []
  mock.method(globalThis, 'fetch', async (input: string | URL | Request, options?: RequestInit) => {
    const url = String(input)
    requests.push(url)
    if (url === '/api/v1/import/sudokupad/yacyceao2d') {
      return worker.fetch(new Request(new URL(url, 'https://sudoku.example'), options), {}, {})
    }
    if (url === 'https://sudokupad.app/api/puzzle/yacyceao2d') return new Response(code)
    return new Response('Not found.', { status: 404 })
  })

  assertZipperLines(await detectPuzzle('https://sudokupad.app/yacyceao2d'))
  assert.deepEqual(requests, [
    '/api/v1/import/sudokupad/yacyceao2d',
    'https://sudokupad.app/api/puzzle/yacyceao2d',
  ])
})

test('rejects undeclared Zipper lines and paths without a center cell', async () => {
  const missingRule = decodePayload()
  missingRule.ruleset = 'Normal sudoku rules apply.'
  await assert.rejects(detectPuzzle(JSON.stringify(missingRule)), /Zipper lines that do not match its ruleset/)

  const missingPaths = decodePayload()
  missingPaths.line = []
  await assert.rejects(detectPuzzle(JSON.stringify(missingPaths)), /Zipper lines that do not match its clues/)

  const missingCenter = decodePayload()
  missingCenter.line[0].lines[0].pop()
  await assert.rejects(detectPuzzle(JSON.stringify(missingCenter)), /invalid colored line path/)
})
