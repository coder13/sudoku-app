import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import lzString from 'lz-string'
import worker from '../cloudflare/pages/_worker.js'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { restoreSizedRuleGame } from '../src/sudoku/sized-rule-game.ts'

const code = readFileSync(new URL('./fixtures/sudokupad-7x7-irregular-arrows-diagonal.fpuz', import.meta.url), 'utf8').trim()
const link = 'https://sudokupad.app/q8g5lbobv9'
const sourceUrl = 'https://sudokupad.app/api/puzzle/q8g5lbobv9'
const grid = {
  size: 7,
  regions: [
    [0, 7, 8, 14, 15, 16, 22],
    [1, 2, 3, 4, 9, 10, 11],
    [5, 6, 12, 13, 17, 18, 19],
    [20, 23, 24, 25, 26, 27, 33],
    [32, 34, 39, 40, 41, 47, 48],
    [21, 28, 29, 30, 35, 36, 42],
    [31, 37, 38, 43, 44, 45, 46],
  ],
}

test('imports the published 7×7 Arrow Sudoku Snack with both diagonals', async ({ mock }) => {
  const puzzle = JSON.parse(lzString.decompressFromBase64(decodeURIComponent(code.slice(4)))!) as {
    size: number; title: string; author: string; solution: number[]; arrow: unknown[]
    'diagonal+': boolean; 'diagonal-': boolean
  }
  assert.equal(puzzle.size, 7)
  assert.equal(puzzle.title, 'Arrow Sudoku Snack')
  assert.equal(puzzle.author, 'sujoyku')
  assert.equal(puzzle.arrow.length, 4)
  assert.equal(puzzle['diagonal+'], true)
  assert.equal(puzzle['diagonal-'], true)

  const direct = await detectPuzzle(code)
  assert.equal(direct.format, 'f-puzzles')
  assert.equal(direct.title, puzzle.title)
  assert.equal(direct.sizedAuthor, puzzle.author)
  assert.equal(direct.givens, '0'.repeat(49))
  assert.deepEqual(direct.grid, grid)
  assert.deepEqual(direct.sizedRules?.filter(rule => rule.type === 'arrow'), [
    { type: 'arrow', circle: 8, cells: [9, 10, 11] },
    { type: 'arrow', circle: 40, cells: [39, 38, 37] },
    { type: 'arrow', circle: 36, cells: [28, 22, 16] },
    { type: 'arrow', circle: 12, cells: [20, 26, 32] },
  ])
  assert.deepEqual(direct.sizedRules?.filter(rule => rule.type === 'diagonal'), [
    { type: 'diagonal', diagonal: 'anti' },
    { type: 'diagonal', diagonal: 'main' },
  ])
  assert.equal(direct.authoredSolution, puzzle.solution.map(String).join(''))
  assert.ok(direct.grid && direct.sizedRules && direct.authoredSolution)
  assert.ok(restoreSizedRuleGame({ rules: direct.sizedRules, solution: direct.authoredSolution, author: direct.sizedAuthor },
    direct.grid, direct.givens), 'the published completion satisfies the irregular regions, arrows, and both diagonals')

  const requests: string[] = []
  mock.method(globalThis, 'fetch', async (input: string | URL | Request, options?: RequestInit) => {
    const url = String(input)
    requests.push(url)
    if (url === '/api/v1/import/sudokupad/q8g5lbobv9') {
      return worker.fetch(new Request(new URL(url, 'https://sudoku.example'), options), {}, {})
    }
    if (url === sourceUrl) return new Response(code)
    return new Response('Not found.', { status: 404 })
  })
  const linked = await detectPuzzle(link)
  assert.deepEqual({ givens: linked.givens, grid: linked.grid, sizedRules: linked.sizedRules,
    authoredSolution: linked.authoredSolution },
  { givens: direct.givens, grid: direct.grid, sizedRules: direct.sizedRules, authoredSolution: direct.authoredSolution })
  assert.deepEqual(requests, ['/api/v1/import/sudokupad/q8g5lbobv9', sourceUrl])

  const unsupportedText = JSON.parse(lzString.decompressFromBase64(decodeURIComponent(code.slice(4)))!) as Record<string, unknown>
  unsupportedText.ruleset = (unsupportedText.ruleset as string).replace('On the main diagonals digits do not repeat.', '')
  await assert.rejects(detectPuzzle(lzString.compressToBase64(JSON.stringify(unsupportedText))), /diagonal metadata that does not match its ruleset/)
})
