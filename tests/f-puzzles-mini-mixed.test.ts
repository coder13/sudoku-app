import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import lzString from 'lz-string'
import worker from '../cloudflare/pages/_worker.js'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'

const fixture = JSON.parse(readFileSync(new URL('./fixtures/f-puzzles-mini-odd-one-out.json', import.meta.url), 'utf8')) as {
  source: string
  title: string
  author: string
  code: string
}

const expectedRules = [
  { type: 'kropki', consecutive: { pairs: [[14, 13]] } },
  { type: 'thermometer', cells: [2, 3, 7] },
  { type: 'thermometer', cells: [8, 9, 13] },
  { type: 'arrow', circle: 10, cells: [6, 5] },
]

test('imports the published 4×4 F-Puzzles Arrow, Thermometer, and Kropki puzzle', async ({ mock }) => {
  const direct = await detectPuzzle(fixture.code)
  assert.equal(direct.format, 'f-puzzles')
  assert.equal(direct.givens, '0'.repeat(16))
  assert.deepEqual(direct.grid, { size: 4, boxRows: 2, boxColumns: 2 })
  assert.deepEqual(direct.sizedRules, expectedRules)
  assert.equal(direct.title, fixture.title)
  assert.equal(direct.sizedAuthor, fixture.author)

  const codeUrl = `https://www.f-puzzles.com/?load=${fixture.code}`
  const shortUrl = 'https://tinyurl.com/2hm32kak'
  const previewUrl = 'https://tinyurl.com/preview/deprecated/2hm32kak'
  const fetcher = mock.method(globalThis, 'fetch', async (url: string, options?: RequestInit) => {
    if (url === '/api/v1/import/f-puzzles/2hm32kak') {
      return worker.fetch(new Request(new URL(url, 'https://sudoku.example'), options), {}, {})
    }
    if (url === shortUrl) {
      return new Response(null, { status: 302, headers: {
        Location: previewUrl, 'x-tinyurl-redirect-type': 'preview',
      } })
    }
    if (url === previewUrl) {
      return new Response(`<noscript><meta http-equiv="refresh" content="0;url=${codeUrl}"></noscript>`,
        { headers: { 'Content-Type': 'text/html; charset=utf-8' } })
    }
    return new Response('Not found.', { status: 404 })
  })

  const loadLink = await detectPuzzle(`https://f-puzzles.com/?load=${encodeURIComponent(fixture.code)}`)
  assert.deepEqual(loadLink.sizedRules, expectedRules)

  const publishedLink = await detectPuzzle(fixture.source)
  assert.equal(publishedLink.format, 'f-puzzles')
  assert.deepEqual(publishedLink.sizedRules, expectedRules)
  assert.equal(publishedLink.title, fixture.title)
  assert.equal(publishedLink.sizedAuthor, fixture.author)
  const requestedUrls = fetcher.mock.calls.map(call => call.arguments[0])
  assert.equal(requestedUrls.length, 3)
  assert.ok(requestedUrls.includes(shortUrl))
  assert.ok(requestedUrls.includes(previewUrl))
  assert.ok(requestedUrls.includes('/api/v1/import/f-puzzles/2hm32kak'))
})

test('rejects a Mini export when Arrow or Thermometer rules do not match its clues', async () => {
  const decoded = lzString.decompressFromBase64(fixture.code)
  assert.ok(decoded)
  const puzzle = JSON.parse(decoded) as { ruleset: string; [key: string]: unknown }
  const withoutArrowRule = puzzle.ruleset.replace(/Arrows?:[^.]+\.(?:\s*Digits may repeat[^.]*\.)?/, '')
  assert.notEqual(withoutArrowRule, puzzle.ruleset)
  await assert.rejects(detectPuzzle(JSON.stringify({ ...puzzle, ruleset: withoutArrowRule })), /rules that do not match/)

  const withoutThermometerRule = puzzle.ruleset.replace(/Thermometers?:[^.]+\./, '')
  assert.notEqual(withoutThermometerRule, puzzle.ruleset)
  await assert.rejects(detectPuzzle(JSON.stringify({ ...puzzle, ruleset: withoutThermometerRule })), /rules that do not match/)
})
