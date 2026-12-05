import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import worker from '../cloudflare/pages/_worker.js'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { restoreSizedRuleGame } from '../src/sudoku/sized-rule-game.ts'

const code = readFileSync(new URL('./fixtures/sudokupad-6x6-all-arrows-given.scl', import.meta.url), 'utf8').trim()
const link = 'https://sudokupad.app/5y1anz3kmc'
const sourceUrl = 'https://sudokupad.app/api/puzzle/5y1anz3kmc'
const solution = '315462462315536124241653124536653241'

test('imports All Arrows Are Given and enforces its complete straight-arrow rule', async ({ mock }) => {
  const direct = await detectPuzzle(code)
  assert.equal(direct.format, 'SudokuPad')
  assert.equal(direct.title, 'All Arrows Are Given')
  assert.equal(direct.givens, '0'.repeat(36))
  assert.deepEqual(direct.grid, { size: 6, boxRows: 2, boxColumns: 3 })
  assert.deepEqual(direct.sizedRules?.filter(rule => rule.type === 'arrow'), [
    { type: 'arrow', circle: 7, cells: [8, 9, 10] },
    { type: 'arrow', circle: 3, cells: [9, 15] },
    { type: 'arrow', circle: 31, cells: [32, 33] },
  ])
  assert.deepEqual(direct.sizedRules?.filter(rule => rule.type === 'all-arrows-given'), [
    { type: 'all-arrows-given' },
  ])
  assert.equal(direct.authoredSolution, solution)
  assert.ok(direct.grid && direct.sizedRules && direct.authoredSolution)
  assert.ok(restoreSizedRuleGame({ rules: direct.sizedRules, solution }, direct.grid, direct.givens))

  const firstArrow = direct.sizedRules.findIndex(rule => rule.type === 'arrow')
  const missingArrowRules = direct.sizedRules.filter((_, index) => index !== firstArrow)
  assert.equal(restoreSizedRuleGame({ rules: missingArrowRules, solution }, direct.grid, direct.givens), undefined)

  mock.method(globalThis, 'fetch', async (input: string | URL | Request, options?: RequestInit) => {
    const url = String(input)
    if (url === '/api/v1/import/sudokupad/5y1anz3kmc') {
      return worker.fetch(new Request(new URL(url, 'https://sudoku.example'), options), {}, {})
    }
    if (url === sourceUrl) return new Response(code)
    return new Response('Not found.', { status: 404 })
  })
  const linked = await detectPuzzle(link)
  assert.deepEqual({ givens: linked.givens, grid: linked.grid, sizedRules: linked.sizedRules,
    authoredSolution: linked.authoredSolution },
  { givens: direct.givens, grid: direct.grid, sizedRules: direct.sizedRules, authoredSolution: direct.authoredSolution })
})
