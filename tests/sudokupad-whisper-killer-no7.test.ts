import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import lzString from 'lz-string'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { restoreSizedRuleGame } from '../src/sudoku/sized-rule-game.ts'

const sourceUrl = 'https://sudokupad.app/vis5st1q5m'
const sourceCode = readFileSync(new URL('./fixtures/sudokupad-whisper-killer-no7.fpuz', import.meta.url), 'utf8').trim()
const compressed = decodeURIComponent(sourceCode.slice(4))
const source = JSON.parse(lzString.decompressFromBase64(compressed)!) as Record<string, unknown>

const solution = '4175362135462757462317263154263741564215733512746'
const regions = [
  [0, 1, 2, 3, 4, 11, 12],
  [5, 6, 13, 19, 20, 26, 27],
  [7, 8, 9, 10, 15, 17, 18],
  [14, 16, 21, 22, 23, 24, 25],
  [28, 29, 30, 31, 32, 33, 34],
  [35, 36, 42, 43, 44, 45, 46],
  [37, 38, 39, 40, 41, 47, 48],
]
const rules = [
  { type: 'killer-cages', cages: [{ cells: [36, 37, 44], sum: 7 }, { cells: [18, 25, 32], sum: 7 }] },
  { type: 'whispers', cells: [21, 22, 23], minDifference: 4 },
  { type: 'whispers', cells: [14, 7, 15, 8], minDifference: 4 },
  { type: 'whispers', cells: [11, 12, 13, 20, 26, 33], minDifference: 4 },
  { type: 'parity', cells: [9], parity: 'odd' },
  { type: 'anti-sum', sum: 7 },
]

test('published 7×7 Whisper Killer No7 imports all rules and its authored solution', async ({ mock }) => {
  assert.equal(source.size, 7)
  assert.equal(source.title, 'Whisper Killer No7')
  assert.equal(source.author, 'Tinker Troy')

  const routes = [
    [JSON.stringify(source), 'f-puzzles'],
    [compressed, 'f-puzzles'],
    [sourceCode, 'f-puzzles'],
    [`https://f-puzzles.com/?load=${encodeURIComponent(compressed)}`, 'f-puzzles'],
    [`https://sudokupad.app/fpuz${encodeURIComponent(compressed)}`, 'SudokuPad'],
  ] as const
  for (const [input, format] of routes) {
    const imported = await detectPuzzle(input)
    assert.equal(imported.format, format)
    assert.equal(imported.title, 'Whisper Killer No7')
    assert.equal(imported.sizedAuthor, 'Tinker Troy')
    assert.equal(imported.givens, '0'.repeat(49))
    assert.equal(imported.authoredSolution, solution)
    assert.deepEqual(imported.grid?.regions, regions)
    assert.deepEqual(imported.sizedRules, rules)
    assert.ok(imported.grid)
    assert.ok(restoreSizedRuleGame({ rules: imported.sizedRules!, solution }, imported.grid, imported.givens))
  }

  mock.method(globalThis, 'fetch', async (path: string) => {
    assert.equal(path, '/api/v1/import/sudokupad/vis5st1q5m')
    return Response.json({ code: sourceCode })
  })
  const published = await detectPuzzle(sourceUrl)
  assert.equal(published.format, 'SudokuPad')
  assert.equal(published.authoredSolution, solution)
  assert.deepEqual(published.grid?.regions, regions)
  assert.deepEqual(published.sizedRules, rules)
  assert.ok(published.grid)
  assert.ok(restoreSizedRuleGame({ rules: published.sizedRules!, solution }, published.grid, published.givens))
})
