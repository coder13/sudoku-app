import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import worker from '../cloudflare/pages/_worker.js'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { restoreSizedRuleGame } from '../src/sudoku/sized-rule-game.ts'

const fixture = JSON.parse(readFileSync(
  new URL('./fixtures/sized-sudokupad-rule-of-eight.json', import.meta.url), 'utf8',
)) as { id: string; source: string; code: string }

const solution = '8215476376435281682435173571284614876325235681745762143841387652'
const expectedRules = [
  { type: 'killer-cages', cages: [{ cells: [27, 28, 35, 36], sum: 16 }] },
  ...[[11, 10, 9, 8], [41, 33, 25, 17], [63, 62, 61, 60], [47, 39, 31, 23]].map(cells => ({ type: 'thermometer', cells })),
  ...[[0, 1, 2, 3], [55, 54, 53, 52], [46, 38, 30, 22], [16, 24, 32, 40]].map(([circle, ...cells]) => ({ type: 'arrow', circle, cells })),
  { type: 'kropki', consecutive: { pairs: [[35, 36], [51, 52]] }, ratioTwo: { pairs: [[27, 28]] } },
]

function assertImported(imported: Awaited<ReturnType<typeof detectPuzzle>>) {
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, 'Rule Of Eight')
  assert.equal(imported.sizedAuthor, 'Duarte Carvalho')
  assert.deepEqual(imported.grid, { size: 8, boxRows: 2, boxColumns: 4 })
  assert.equal(imported.givens, '0'.repeat(64))
  assert.deepEqual(imported.sizedRules, expectedRules)
  assert.equal(imported.authoredSolution, solution)
  assert.equal(imported.authoredSolutionOnly, true)
  assert.ok(imported.grid && imported.sizedRules && imported.authoredSolution)
  assert.ok(restoreSizedRuleGame({
    rules: imported.sizedRules,
    solution: imported.authoredSolution,
    author: imported.sizedAuthor,
  }, imported.grid, imported.givens), 'the published completion satisfies every imported rule')
}

test('imports the published Rule Of Eight export', async () => {
  assertImported(await detectPuzzle(fixture.code))
})

test('imports the published Rule Of Eight URL through the Worker', async ({ mock }) => {
  const requests: string[] = []
  mock.method(globalThis, 'fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    requests.push(url)
    if (url === `https://sudokupad.app/api/puzzle/${fixture.id}`) return new Response(fixture.code)
    return worker.fetch(new Request(new URL(url, 'https://sudoku.example'), init), {}, {})
  })

  assertImported(await detectPuzzle(`https://sudokupad.app/${fixture.id}`))
  assert.deepEqual(requests, [
    `/api/v1/import/sudokupad/${fixture.id}`,
    `https://sudokupad.app/api/puzzle/${fixture.id}`,
  ])
})
