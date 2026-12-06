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

const code = readFileSync(new URL('./fixtures/sudokupad-magic-centre.scl', import.meta.url), 'utf8').trim()
const solution = '683715429149268753725493186517834692862159347394672815438926571951347268276581934'
const squareCells = [30, 31, 32, 39, 40, 41, 48, 49, 50]
const whisperLines = [
  [3, 12, 22, 23, 14, 4, 3],
  [66, 76, 77, 68, 58, 57, 66],
  [69, 78, 79, 71, 62, 61, 69],
  [42, 51, 52, 44, 35, 34, 42],
  [7, 15, 24, 25, 17, 8, 7],
  [63, 72, 73, 65, 56, 55, 63],
  [36, 45, 46, 38, 29, 28, 36],
  [1, 9, 18, 19, 11, 2, 1],
]

useWasmWorker()

function assertMagicCentre(imported: Awaited<ReturnType<typeof detectPuzzle>>) {
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, 'Magic Centre')
  assert.equal(imported.sizedAuthor, 'James Kopp')
  assert.equal(imported.givens, '0'.repeat(81))
  assert.equal(imported.authoredSolution, solution)
  assert.ok(imported.variant)
  const rules = imported.variant.puzzle.rules ?? []
  assert.deepEqual(rules.find(rule => rule.type === 'magic-square'), { type: 'magic-square', cells: squareCells })
  const whispers = rules.filter(rule => rule.type === 'whispers')
  assert.equal(whispers.length, 8)
  assert.deepEqual(whispers.map(rule => rule.type === 'whispers' ? rule.cells : []), whisperLines)
  assert.ok(whispers.every(rule => rule.type === 'whispers' && rule.minDifference === 5))
  assert.deepEqual(rules.find(rule => rule.type === 'kropki'), {
    type: 'kropki', ratioTwo: { pairs: [[70, 79], [71, 80], [19, 28], [33, 42]] },
  })
  assert.deepEqual(conflictsOf(solution, imported.variant.puzzle), new Set())
}

function encode(payload: unknown) {
  return `scl${lzString.compressToBase64(JSON.stringify(payload))}`
}

test('imports Magic Centre with its Magic Square, Whispers, positive Kropki dots, and solution', async () => {
  const imported = await detectPuzzle(code)
  assertMagicCentre(imported)
  assert.ok(imported.variant)
  const preview = await prepareImportedPuzzle(code, [], { deferRating: true })
  assert.deepEqual(preview.game.variant?.puzzle, imported.variant.puzzle)
  assert.equal(preview.game.variant?.solution, solution)

  const played = enter(preview.game, [0], 'value', 6)
  const restored = readGame(played.id, JSON.stringify(played))
  assert.ok(restored)
  assert.deepEqual(restored.variant, played.variant)
  assert.deepEqual(parsePuzzleExport(puzzleExportText(played)).variant, {
    id: 'mixed', puzzle: imported.variant.puzzle,
  })
})

test('imports Magic Centre through the published SudokuPad URL and Worker', async ({ mock }) => {
  const requests: string[] = []
  mock.method(globalThis, 'fetch', async (input: string | URL | Request, options?: RequestInit) => {
    const url = String(input)
    requests.push(url)
    if (url === '/api/v1/import/sudokupad/pp1t6f58l1') {
      return worker.fetch(new Request(new URL(url, 'https://sudoku.example'), options), {}, {})
    }
    if (url === 'https://sudokupad.app/api/puzzle/pp1t6f58l1') return new Response(code)
    return new Response('Not found.', { status: 404 })
  })

  assertMagicCentre(await detectPuzzle('https://sudokupad.app/pp1t6f58l1'))
  assert.deepEqual(requests, [
    '/api/v1/import/sudokupad/pp1t6f58l1',
    'https://sudokupad.app/api/puzzle/pp1t6f58l1',
  ])
})

test('rejects Magic Centre when its marked box or declared rules do not match', async () => {
  const missingTile = decodeSudokuPadPayload(code) as { underlays: unknown[] }
  missingTile.underlays.pop()
  await assert.rejects(detectPuzzle(encode(missingTile)), /nine gray cell markings/)

  const wrongBox = decodeSudokuPadPayload(code) as { metadata: { rules: string } }
  wrongBox.metadata.rules = wrongBox.metadata.rules.replace('Box 5 is a magic square', 'Box 4 is a magic square')
  await assert.rejects(detectPuzzle(encode(wrongBox)), /does not match its declared box/)

  const missingKropkiRule = decodeSudokuPadPayload(code) as { metadata: { rules: string } }
  missingKropkiRule.metadata.rules = missingKropkiRule.metadata.rules.replace(
    'Cells separated by a black dot are in the ratio 1 to 2. Not all possible black dots are necessarily are given.', '')
  await assert.rejects(detectPuzzle(encode(missingKropkiRule)), /unsupported rules or markings/)

  const wrongLineColor = decodeSudokuPadPayload(code) as { lines: { color: string }[] }
  wrongLineColor.lines[0].color = '#ff0000ff'
  await assert.rejects(detectPuzzle(encode(wrongLineColor)), /unsupported German Whispers line/)
})
