import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import lzString from 'lz-string'
import worker from '../cloudflare/pages/_worker.js'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { restoreSizedRuleGame } from '../src/sudoku/sized-rule-game.ts'
import { decodeSudokuPadPayload } from '../src/sudoku/sized-sudoku-pad.ts'

const fixture = readFileSync(new URL('./fixtures/sudokupad-6x6-recliners.scl', import.meta.url), 'utf8').trim()
const grid = { size: 6, boxRows: 2, boxColumns: 3 } as const
const solution = '325461461325516234234516643152152643'
const expectedRules = [
  { type: 'anti-knight' },
  { type: 'region-sum', cells: [33, 32, 25] },
  { type: 'region-sum', cells: [21, 20, 13] },
  { type: 'region-sum', cells: [27, 28, 23] },
  { type: 'region-sum', cells: [2, 9, 10] },
]

function assertPublishedPuzzle(imported: Awaited<ReturnType<typeof detectPuzzle>>) {
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, 'Recliners')
  assert.equal(imported.sizedAuthor, 'EvanB')
  assert.equal(imported.givens, '0'.repeat(36))
  assert.deepEqual(imported.grid, grid)
  assert.deepEqual(imported.sizedRules, expectedRules)
  assert.equal(imported.authoredSolution, solution)
  assert.equal(imported.authoredSolutionOnly, true)
  assert.ok(imported.grid && imported.sizedRules && imported.authoredSolution)
  assert.ok(restoreSizedRuleGame({
    rules: imported.sizedRules,
    solution: imported.authoredSolution,
    author: imported.sizedAuthor,
  }, imported.grid, imported.givens), 'the published completion satisfies Anti-Knight and every Region Sum Line')
}

test('imports the published 6×6 Region Sum Lines and Anti-Knight puzzle', async () => {
  assertPublishedPuzzle(await detectPuzzle(fixture))
})

test('imports the published puzzle from its SudokuPad link through the Worker', async ({ mock }) => {
  const requests: string[] = []
  mock.method(globalThis, 'fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    requests.push(url)
    if (url === 'https://sudokupad.app/api/puzzle/63hju9uc0j') return new Response(fixture)
    return worker.fetch(new Request(new URL(url, 'https://sudoku.example'), init), {}, {})
  })

  assertPublishedPuzzle(await detectPuzzle('https://sudokupad.app/63hju9uc0j'))
  assert.deepEqual(requests, [
    '/api/v1/import/sudokupad/63hju9uc0j',
    'https://sudokupad.app/api/puzzle/63hju9uc0j',
  ])
})

test('rejects missing Region Sum rules and contradictory Anti-Knight metadata', async () => {
  const source = decodeSudokuPadPayload(fixture) as { metadata: { rules: string; antiknight: boolean } }
  source.metadata.rules = source.metadata.rules.replace(
    '\n\nRegion Sum Lines: The digits on each line sum to the same total in every region that the line passes through.',
    '',
  )
  await assert.rejects(detectPuzzle(`scl${lzString.compressToBase64(JSON.stringify(source))}`))

  const mismatched = decodeSudokuPadPayload(fixture) as { metadata: { antiknight: boolean } }
  mismatched.metadata.antiknight = false
  await assert.rejects(detectPuzzle(`scl${lzString.compressToBase64(JSON.stringify(mismatched))}`))
})
