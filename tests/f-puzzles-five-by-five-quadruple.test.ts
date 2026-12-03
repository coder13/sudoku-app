import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import lzString from 'lz-string'
import worker from '../cloudflare/pages/_worker.js'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'

const fixture = JSON.parse(readFileSync(
  new URL('./fixtures/f-puzzles-five-by-five-yes-it-does.json', import.meta.url), 'utf8',
)) as { source: string; fPuzzles: string; title: string; author: string; code: string }

const expectedRules = [
  { type: 'quadruple', topLeft: 15, digits: [2, 4] },
  { type: 'quadruple', topLeft: 18, digits: [4] },
  { type: 'inequality', less: 0, greater: 5 },
  { type: 'kropki', consecutive: { pairs: [[16, 17], [21, 22], [23, 22], [17, 18], [8, 13], [10, 5]] } },
]

function assertImported(imported: Awaited<ReturnType<typeof detectPuzzle>>) {
  assert.equal(imported.format, 'f-puzzles')
  assert.equal(imported.title, fixture.title)
  assert.equal(imported.sizedAuthor, fixture.author)
  assert.equal(imported.givens, '0'.repeat(25))
  assert.deepEqual(imported.grid, {
    size: 5,
    regions: [[0, 1, 2, 3, 4], [5, 6, 7, 8, 9], [10, 11, 12, 13, 14], [15, 16, 17, 18, 19], [20, 21, 22, 23, 24]],
  })
  assert.deepEqual(imported.sizedRules, expectedRules)
  assert.equal(imported.authoredSolution, undefined)
}

test('imports the published 5×5 F-Puzzles Quadruple, Kropki, and inequality puzzle', async () => {
  assert.match(fixture.source, /logic-masters\.de.*000651/)
  assertImported(await detectPuzzle(fixture.code))

  const loadLink = await detectPuzzle(`https://f-puzzles.com/?load=${encodeURIComponent(fixture.code)}`)
  assertImported(loadLink)
})

test('imports the published F-Puzzles ID through its TinyURL preview', async ({ mock }) => {
  const shortUrl = 'https://tinyurl.com/yjp9zvv7'
  const previewUrl = 'https://tinyurl.com/preview/deprecated/yjp9zvv7'
  const codeUrl = `https://www.f-puzzles.com/?load=${fixture.code}`
  const fetcher = mock.method(globalThis, 'fetch', async (input: string | URL | Request, options?: RequestInit) => {
    const url = String(input)
    if (url === '/api/v1/import/f-puzzles/yjp9zvv7') {
      return worker.fetch(new Request(new URL(url, 'https://sudoku.example'), options), {}, {})
    }
    if (url === shortUrl) return new Response(null, { status: 302, headers: {
      Location: previewUrl, 'x-tinyurl-redirect-type': 'preview',
    } })
    if (url === previewUrl) return new Response(
      `<noscript><meta http-equiv="refresh" content="0;url=${codeUrl}"></noscript>`,
      { headers: { 'Content-Type': 'text/html; charset=utf-8' } },
    )
    return new Response('Not found.', { status: 404 })
  })

  assertImported(await detectPuzzle(fixture.fPuzzles))
  const requested = fetcher.mock.calls.map(call => String(call.arguments[0]))
  assert.ok(requested.includes(shortUrl))
  assert.ok(requested.includes(previewUrl))
  assert.ok(requested.includes('/api/v1/import/f-puzzles/yjp9zvv7'))
})

test('rejects 5×5 exports whose Quadruple or inequality rules do not match their clues', async () => {
  const decoded = lzString.decompressFromBase64(fixture.code)
  assert.ok(decoded)
  const puzzle = JSON.parse(decoded) as {
    ruleset: string
    text: Array<{ angle: number }>
    [key: string]: unknown
  }

  const withoutQuadrupleRule = puzzle.ruleset.replace(
    '❷ Quadruple: each of the numbers in the white circles must appear at least once in the four surrounding cells',
    '',
  )
  assert.notEqual(withoutQuadrupleRule, puzzle.ruleset)
  await assert.rejects(detectPuzzle(JSON.stringify({ ...puzzle, ruleset: withoutQuadrupleRule })), /rules that do not match/)

  await assert.rejects(detectPuzzle(JSON.stringify({ ...puzzle, text: [] })), /rules that do not match/)
  await assert.rejects(detectPuzzle(JSON.stringify({
    ...puzzle,
    text: puzzle.text.map(clue => ({ ...clue, angle: 0 })),
  })), /inequality symbol that does not match its cells/)
})
