import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import worker from '../cloudflare/pages/_worker.js'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { restoreSizedRuleGame } from '../src/sudoku/sized-rule-game.ts'

const fixture = JSON.parse(readFileSync(
  new URL('./fixtures/sudoku-pad-six-by-six-wall.json', import.meta.url), 'utf8',
)) as { sudokuPadSource: string; title: string; author: string; code: string }
const solution = '643512524163152634436251361425215346'
const grid = {
  size: 6,
  regions: [
    [0, 1, 2, 6, 7, 12],
    [8, 13, 14, 19, 20, 26],
    [3, 4, 5, 10, 11, 17],
    [18, 24, 25, 30, 31, 32],
    [9, 15, 16, 21, 22, 27],
    [23, 28, 29, 33, 34, 35],
  ],
}
const rules = [
  { type: 'anti-knight' },
  { type: 'thermometer', cells: [33, 34, 29] },
  { type: 'xv', five: { pairs: [[24, 30]] }, ten: { pairs: [[34, 35]] } },
]

function assertImported(imported: Awaited<ReturnType<typeof detectPuzzle>>) {
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, fixture.title)
  assert.equal(imported.sizedAuthor, fixture.author)
  assert.equal(imported.givens, '000002000000000000000000000000000000')
  assert.deepEqual(imported.grid, grid)
  assert.deepEqual(imported.sizedRules, rules)
  assert.equal(imported.authoredSolution, solution)
  assert.ok(imported.grid && imported.sizedRules && imported.authoredSolution)
  assert.ok(restoreSizedRuleGame({
    rules: imported.sizedRules,
    solution: imported.authoredSolution,
    author: imported.sizedAuthor,
  }, imported.grid, imported.givens), 'the published completion satisfies every imported rule')
}

test('imports the published 6×6 Wall puzzle from its SCL code and link', async ({ mock }) => {
  const direct = await detectPuzzle(fixture.code)
  assertImported(direct)

  const requests: string[] = []
  mock.method(globalThis, 'fetch', async (input: string | URL | Request, options?: RequestInit) => {
    const url = String(input)
    requests.push(url)
    if (url === '/api/v1/import/sudokupad/6ql4y81f8o') {
      return worker.fetch(new Request(new URL(url, 'https://sudoku.example'), options), {}, {})
    }
    if (url === 'https://sudokupad.app/api/puzzle/6ql4y81f8o') return new Response(fixture.code)
    return new Response('Not found.', { status: 404 })
  })

  const linked = await detectPuzzle(fixture.sudokuPadSource)
  assertImported(linked)
  assert.deepEqual(requests, [
    '/api/v1/import/sudokupad/6ql4y81f8o',
    'https://sudokupad.app/api/puzzle/6ql4y81f8o',
  ])
})
