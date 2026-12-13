import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import worker from '../cloudflare/pages/_worker.js'
import { enter } from '../src/sudoku/game.ts'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { prepareImportedPuzzle } from '../src/sudoku/puzzle-preview.ts'
import { parsePuzzleExport, puzzleExportText } from '../src/sudoku/puzzle-sharing.ts'
import { readGame } from '../src/sudoku/storage.ts'
import { restoreSizedRuleGame } from '../src/sudoku/sized-rule-game.ts'
import { useWasmWorker } from './helpers/wasm-worker.ts'

const code = readFileSync(new URL('./fixtures/sudokupad-table-tennis.scl', import.meta.url), 'utf8').trim()
const solution = '8523461746172835647813521235874627516483384652717164352853827164'
const grid = { size: 8, boxRows: 2, boxColumns: 4, notation: 'zero-based' as const }
const rules = [
  ...[
    [9, 10, 11, 12, 13, 14],
    [11, 20, 29],
    [12, 19, 26],
    [57, 58, 59, 60, 61, 62],
  ].map(cells => ({ type: 'whispers', cells, minDifference: 5 })),
  {
    type: 'xv',
    five: { pairs: [[1, 2], [3, 4], [5, 6], [49, 50], [51, 52], [53, 54], [35, 43], [44, 45]] },
    ten: { pairs: [[7, 15], [33, 34], [37, 38]] },
  },
]

useWasmWorker()

function assertImported(imported: Awaited<ReturnType<typeof detectPuzzle>>) {
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, 'Table Tennis')
  assert.equal(imported.sizedAuthor, 'pagedo')
  assert.deepEqual(imported.grid, grid)
  assert.equal(imported.givens, '0'.repeat(64))
  assert.deepEqual(imported.sizedRules, rules)
  assert.equal(imported.authoredSolution, solution)
  assert.equal(imported.authoredSolutionOnly, true)
  assert.ok(imported.grid && imported.sizedRules && imported.authoredSolution)
  assert.ok(restoreSizedRuleGame({
    rules: imported.sizedRules,
    solution: imported.authoredSolution,
    author: imported.sizedAuthor,
  }, imported.grid, imported.givens), 'the published completion satisfies every imported rule')
}

test('imports zero-based Table Tennis from SudokuPad and preserves it through Preview, Play, save, and share', async ({ mock }) => {
  const requests: string[] = []
  mock.method(globalThis, 'fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    requests.push(url)
    if (url === '/api/v1/import/sudokupad/574chrr9e2') {
      return worker.fetch(new Request(new URL(url, 'https://sudoku.example'), init), {}, {})
    }
    if (url === 'https://sudokupad.app/api/puzzle/574chrr9e2') return new Response(code)
    return new Response('Not found.', { status: 404 })
  })

  const preview = await prepareImportedPuzzle('https://sudokupad.app/574chrr9e2', [], { deferRating: true })
  const imported = await detectPuzzle(code)
  assertImported(imported)
  assert.deepEqual(preview.game.grid, grid)
  assert.deepEqual(preview.game.sized?.rules, rules)
  assert.equal(preview.game.sized?.solution, solution)
  assert.equal(preview.game.position.entries, '0'.repeat(64))
  assert.deepEqual(requests, [
    '/api/v1/import/sudokupad/574chrr9e2',
    'https://sudokupad.app/api/puzzle/574chrr9e2',
  ])

  const played = enter(preview.game, [0], 'value', Number(solution[0]))
  assert.equal(played.position.entries[0], solution[0])
  const restored = readGame(played.id, JSON.stringify(played))
  assert.ok(restored)
  assert.deepEqual(restored.grid, grid)
  assert.deepEqual(restored.sized, played.sized)
  const exported = parsePuzzleExport(puzzleExportText(played))
  assert.deepEqual(exported.grid, grid)
  assert.deepEqual(exported.sizedRules, rules)
})
