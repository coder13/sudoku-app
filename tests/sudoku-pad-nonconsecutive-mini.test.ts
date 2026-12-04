import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import worker from '../cloudflare/pages/_worker.js'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { restoreSizedRuleGame } from '../src/sudoku/sized-rule-game.ts'

const code = readFileSync(new URL('./fixtures/sudokupad-nonconsecutive-mini.scl', import.meta.url), 'utf8').trim()
const solution = '531426264153642531315264153642426315'
const grid = { size: 6, boxRows: 2, boxColumns: 3 }
const rules = [
  { type: 'non-consecutive' },
  { type: 'arrow', circle: 25, cells: [19, 13] },
  { type: 'kropki', ratioTwo: { pairs: [[16, 22]] } },
]

function assertImported(imported: Awaited<ReturnType<typeof detectPuzzle>>) {
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, 'Non-Consecutive Mini')
  assert.equal(imported.sizedAuthor, 'NateagXXVII')
  assert.equal(imported.givens, '0'.repeat(36))
  assert.deepEqual(imported.grid, grid)
  assert.deepEqual(imported.sizedRules, rules)
  assert.equal(imported.authoredSolution, solution)
  assert.ok(imported.grid && imported.sizedRules && imported.authoredSolution)
  assert.ok(restoreSizedRuleGame({
    rules: imported.sizedRules,
    solution: imported.authoredSolution,
    author: imported.sizedAuthor,
  }, imported.grid, imported.givens), 'the authored completion satisfies every imported rule')
}

test('imports the published Non-Consecutive Mini puzzle from SCL and its SudokuPad link', async ({ mock }) => {
  assertImported(await detectPuzzle(code))

  const requests: string[] = []
  mock.method(globalThis, 'fetch', async (input: string | URL | Request, options?: RequestInit) => {
    const url = String(input)
    requests.push(url)
    if (url === '/api/v1/import/sudokupad/030wvh0vn7') {
      return worker.fetch(new Request(new URL(url, 'https://sudoku.example'), options), {}, {})
    }
    if (url === 'https://sudokupad.app/api/puzzle/030wvh0vn7') return new Response(code)
    return new Response('Not found.', { status: 404 })
  })

  assertImported(await detectPuzzle('https://sudokupad.app/030wvh0vn7'))
  assert.deepEqual(requests, [
    '/api/v1/import/sudokupad/030wvh0vn7',
    'https://sudokupad.app/api/puzzle/030wvh0vn7',
  ])
})
