import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import lzString from 'lz-string'
import worker from '../cloudflare/pages/_worker.js'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'

const fixture = JSON.parse(readFileSync(new URL('./fixtures/f-puzzles-mini-kropki.json', import.meta.url), 'utf8')) as {
  source: string
  title: string
  author: string
  code: string
}

const expectedRules = [{
  type: 'kropki',
  consecutive: { pairs: [[1, 0], [3, 2], [5, 6]] },
  ratioTwo: { pairs: [[3, 7], [15, 14], [8, 12]] },
}]

test('imports the published 4×4 F-Puzzles Kropki puzzle through its short link', async ({ mock }) => {
  const direct = await detectPuzzle(fixture.code)
  assert.equal(direct.format, 'f-puzzles')
  assert.equal(direct.givens, '0'.repeat(16))
  assert.deepEqual(direct.grid, { size: 4, boxRows: 2, boxColumns: 2 })
  assert.deepEqual(direct.sizedRules, expectedRules)
  assert.equal(direct.title, fixture.title)
  assert.equal(direct.sizedAuthor, fixture.author)

  const loadLink = await detectPuzzle('https://f-puzzles.com/?load=' + encodeURIComponent(fixture.code))
  assert.deepEqual(loadLink.sizedRules, expectedRules)

  const shortUrl = 'https://tinyurl.com/yvquyxq9'
  const previewUrl = 'https://tinyurl.com/preview/deprecated/yvquyxq9'
  const codeUrl = 'https://www.f-puzzles.com/?load=' + fixture.code
  const fetcher = mock.method(globalThis, 'fetch', async (url: string, options?: RequestInit) => {
    if (url === '/api/v1/import/f-puzzles/yvquyxq9') {
      return worker.fetch(new Request(new URL(url, 'https://sudoku.example'), options), {}, {})
    }
    if (url === shortUrl) return new Response(null, { status: 302, headers: {
      Location: previewUrl, 'x-tinyurl-redirect-type': 'preview',
    } })
    if (url === previewUrl) return new Response(
      '<noscript><meta http-equiv="refresh" content="0;url=' + codeUrl + '"></noscript>',
      { headers: { 'Content-Type': 'text/html; charset=utf-8' } })
    return new Response('Not found.', { status: 404 })
  })

  const published = await detectPuzzle(fixture.source)
  assert.equal(published.format, 'f-puzzles')
  assert.deepEqual(published.sizedRules, expectedRules)
  assert.equal(published.title, fixture.title)
  assert.equal(published.sizedAuthor, fixture.author)
  const requestedUrls = fetcher.mock.calls.map(call => String(call.arguments[0]))
  assert.ok(requestedUrls.includes(shortUrl))
  assert.ok(requestedUrls.includes(previewUrl))
  assert.ok(requestedUrls.includes('/api/v1/import/f-puzzles/yvquyxq9'))
})

test('rejects the Mini Kropki source when its black-dot rule is missing', async () => {
  const decoded = lzString.decompressFromBase64(fixture.code)
  assert.ok(decoded)
  const puzzle = JSON.parse(decoded) as { ruleset: string; [key: string]: unknown }
  const withoutBlackDotRule = puzzle.ruleset.replace(
    'Cells separated by a black dot contain digits in a ratio of 1 to 2.',
    '',
  )
  assert.notEqual(withoutBlackDotRule, puzzle.ruleset)
  await assert.rejects(
    detectPuzzle(JSON.stringify({ ...puzzle, ruleset: withoutBlackDotRule })),
    /Kropki dots that do not match its ruleset/,
  )
})
