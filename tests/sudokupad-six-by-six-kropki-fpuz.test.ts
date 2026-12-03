import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import worker from '../cloudflare/pages/_worker.js'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { restoreSizedRuleGame } from '../src/sudoku/sized-rule-game.ts'

const fixture = JSON.parse(readFileSync(
  new URL('./fixtures/sudokupad-six-by-six-kropki-12-year-old.json', import.meta.url), 'utf8',
)) as {
  sudokuPadSource: string
  puzzleSource: string
  title: string
  author: string
  code: string
}

const solution = '543612621543356421214356165234432165'
const expectedRules = [{
  type: 'kropki',
  consecutive: { pairs: [[31, 32], [30, 31], [5, 4], [5, 11], [9, 15], [24, 18], [35, 29], [21, 20], [21, 15]] },
  ratioTwo: { pairs: [[1, 7], [7, 8], [16, 17], [25, 31]] },
}]

function assertImported(imported: Awaited<ReturnType<typeof detectPuzzle>>, format: 'SudokuPad' | 'f-puzzles' = 'SudokuPad') {
  assert.equal(imported.format, format)
  assert.equal(imported.title, fixture.title)
  assert.equal(imported.sizedAuthor, fixture.author)
  assert.equal(imported.givens, '0'.repeat(9) + '5' + '0'.repeat(26))
  assert.deepEqual(imported.grid, { size: 6, boxRows: 2, boxColumns: 3 })
  assert.deepEqual(imported.sizedRules, expectedRules)
  assert.equal(imported.authoredSolution, solution)
  assert.ok(imported.grid && imported.sizedRules && imported.authoredSolution)
  assert.ok(restoreSizedRuleGame({
    rules: imported.sizedRules,
    solution: imported.authoredSolution,
    author: imported.sizedAuthor,
  }, imported.grid, imported.givens), 'the published completion satisfies the imported Kropki clues')
}

test('imports the published 6×6 Kropki SudokuPad puzzle from its F-Puzzles export', async ({ mock }) => {
  assert.match(fixture.sudokuPadSource, /sudokupad\.app\/9rrrldi5n2/)
  assert.match(fixture.puzzleSource, /logic-masters\.de.*000TL3/)
  assertImported(await detectPuzzle(fixture.code), 'f-puzzles')

  const requests: string[] = []
  mock.method(globalThis, 'fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    requests.push(url)
    if (url === 'https://sudokupad.app/api/puzzle/9rrrldi5n2') return new Response(fixture.code)
    return worker.fetch(new Request(new URL(url, 'https://sudoku.example'), init), {}, {})
  })

  assertImported(await detectPuzzle(fixture.sudokuPadSource))
  assert.deepEqual(requests, [
    '/api/v1/import/sudokupad/9rrrldi5n2',
    'https://sudokupad.app/api/puzzle/9rrrldi5n2',
  ])
})
