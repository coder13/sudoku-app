import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import worker from '../cloudflare/pages/_worker.js'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { fpDecompressedPuzzle } from '../src/sudoku/puzzle-import/f-puzzles.ts'

const fixture = JSON.parse(readFileSync(
  new URL('./fixtures/f-puzzles-eight-by-eight-zigzag.json', import.meta.url), 'utf8',
)) as { source: string; fPuzzles: string; title: string; author: string; code: string }

const expectedGrid = {
  size: 8,
  regions: [
    [0, 1, 2, 8, 9, 10, 17, 18],
    [3, 4, 5, 11, 19, 20, 27, 35],
    [16, 24, 25, 26, 33, 34, 42, 43],
    [6, 7, 12, 13, 14, 15, 22, 30],
    [32, 40, 41, 48, 49, 50, 56, 57],
    [21, 28, 29, 36, 37, 38, 45, 46],
    [44, 51, 52, 53, 58, 59, 60, 61],
    [23, 31, 39, 47, 54, 55, 62, 63],
  ],
}

const expectedRules = [
  { type: 'palindrome', cells: [29, 21, 20, 19, 26, 35, 34, 33, 32, 40] },
  { type: 'palindrome', cells: [22, 23, 30, 38, 46, 45, 53, 52, 60, 51, 58, 57, 48] },
  { type: 'arrow', circle: 26, cells: [18, 10, 2] },
  { type: 'arrow', circle: 58, cells: [59, 60, 61] },
  { type: 'arrow', circle: 50, cells: [49, 41, 40] },
  { type: 'little-killer', direction: 'north-west', cells: [47, 38, 29, 20, 11, 2], sum: 14 },
  { type: 'diagonal', diagonal: 'anti' },
  { type: 'diagonal', diagonal: 'main' },
]

function assertImported(imported: Awaited<ReturnType<typeof detectPuzzle>>) {
  assert.equal(imported.format, 'f-puzzles')
  assert.equal(imported.title, fixture.title)
  assert.equal(imported.sizedAuthor, fixture.author)
  assert.equal(imported.givens, '0'.repeat(64))
  assert.deepEqual(imported.grid, expectedGrid)
  assert.deepEqual(imported.sizedRules, expectedRules)
  assert.equal(imported.authoredSolution, undefined)
}

test('imports the published irregular 8×8 F-Puzzles Zigzag Sudoku Snack', async ({ mock }) => {
  assert.match(fixture.source, /logic-masters\.de.*000CEC/)
  const decoded = fpDecompressedPuzzle(fixture.code)
  assert.ok(decoded)
  assertImported(await detectPuzzle(decoded))
  assertImported(await detectPuzzle(fixture.code))

  const id = new URL(fixture.fPuzzles).searchParams.get('id')
  assert.ok(id)
  const shortUrl = `https://tinyurl.com/${id}`
  const loadUrl = `https://f-puzzles.com/?load=${encodeURIComponent(fixture.code)}`
  const fetcher = mock.method(globalThis, 'fetch', async (input: string | URL | Request, options?: RequestInit) => {
    const url = String(input)
    if (url === `/api/v1/import/f-puzzles/${id}`) {
      return worker.fetch(new Request(new URL(url, 'https://sudoku.example'), options), {}, {})
    }
    if (url === shortUrl) return new Response(null, { status: 302, headers: { Location: loadUrl } })
    return new Response('Not found.', { status: 404 })
  })

  assertImported(await detectPuzzle(fixture.fPuzzles))
  assert.ok(fetcher.mock.calls.some(call => String(call.arguments[0]) === shortUrl))
})

test('rejects 8×8 exports when a declared Palindrome, diagonal, or Little Killer clue is missing', async () => {
  const decoded = fpDecompressedPuzzle(fixture.code)
  assert.ok(decoded)
  const source = JSON.parse(decoded) as Record<string, unknown>

  await assert.rejects(detectPuzzle(JSON.stringify({ ...source, palindrome: [] })), /rules that do not match/)
  await assert.rejects(detectPuzzle(JSON.stringify({ ...source, 'diagonal-': false })), /rules that do not match/)
  await assert.rejects(detectPuzzle(JSON.stringify({ ...source, littlekillersum: [] })), /rules that do not match/)
})

test('rejects an incomplete regular 8×8 region map', async () => {
  const grid: Array<Array<Record<string, unknown>>> = Array.from({ length: 8 }, (_, row) =>
    Array.from({ length: 8 }, (_, column) => ({ region: Math.floor(row / 2) * 2 + Math.floor(column / 4) })))
  delete grid[0][0].region

  await assert.rejects(detectPuzzle(JSON.stringify({
    size: 8,
    ruleset: 'Normal 8x8 Sudoku rules apply.',
    grid,
  })), /invalid box layout/)
})
