import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import worker from '../cloudflare/pages/_worker.js'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { prepareImportedPuzzle } from '../src/sudoku/puzzle-preview.ts'
import { restoreSizedRuleGame } from '../src/sudoku/sized-rule-game.ts'
import { useWasmWorker } from './helpers/wasm-worker.ts'

const code = readFileSync(new URL('./fixtures/sudokupad-8x8-dominoes-apartment.scl', import.meta.url), 'utf8').trim()
const solution = '1528374676431582218543673476582142376158586172348754261363128475'
const rules = [
  {
    type: 'xv',
    five: { pairs: [[16, 24], [17, 25]] },
    ten: { pairs: [[59, 60], [33, 41]] },
  },
  {
    type: 'kropki',
    consecutive: { pairs: [[28, 36], [24, 32], [33, 34], [50, 51], [36, 44], [22, 23]] },
    ratioTwo: { pairs: [[16, 17], [34, 42], [10, 18], [2, 10], [51, 52], [51, 59], [60, 61], [39, 47], [6, 14], [21, 22], [56, 57]] },
  },
]

useWasmWorker()

function assertImported(imported: Awaited<ReturnType<typeof detectPuzzle>>) {
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, 'Dominoes Apartment!')
  assert.equal(imported.sizedAuthor, 'Halen McKenzie')
  assert.deepEqual(imported.grid, { size: 8, boxRows: 2, boxColumns: 4 })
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

test('imports the published 8×8 Dominoes Apartment export', async () => {
  assertImported(await detectPuzzle(code))
})

test('imports Dominoes Apartment from its SudokuPad link through Preview', async ({ mock }) => {
  const requests: string[] = []
  mock.method(globalThis, 'fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    requests.push(url)
    if (url === '/api/v1/import/sudokupad/JRLqn2jQpJ') {
      return worker.fetch(new Request(new URL(url, 'https://sudoku.example'), init), {}, {})
    }
    if (url === 'https://sudokupad.app/api/puzzle/JRLqn2jQpJ') return new Response(code)
    return new Response('Not found.', { status: 404 })
  })

  const preview = await prepareImportedPuzzle('https://sudokupad.app/JRLqn2jQpJ', [], {
    deferRating: true,
  })
  assert.deepEqual(preview.game.grid, { size: 8, boxRows: 2, boxColumns: 4 })
  assert.deepEqual(preview.game.sized?.rules, rules)
  assert.equal(preview.game.sized?.solution, solution)
  assert.deepEqual(requests, [
    '/api/v1/import/sudokupad/JRLqn2jQpJ',
    'https://sudokupad.app/api/puzzle/JRLqn2jQpJ',
  ])
})
