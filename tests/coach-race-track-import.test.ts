import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import worker from '../cloudflare/pages/_worker.js'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { restoreSizedRuleGame } from '../src/sudoku/sized-rule-game.ts'

const source = JSON.parse(readFileSync(
  new URL('./fixtures/sudoku-coach-6x6-race-track-9uMo.json', import.meta.url), 'utf8',
)) as {
  sourceUrl: string
  sudoku_id: string
  sudoku: string
  solution: string
  name: string
  author: string | null
  description: string
  custom_constraints: boolean
}

const expectedRules = [
  { type: 'renban', cells: [9, 8, 14, 20, 26, 27] },
  { type: 'renban', cells: [8, 9, 15, 21, 27, 26] },
  { type: 'difference', cells: [26, 20], difference: 1 },
  { type: 'difference', cells: [8, 9], difference: 3 },
  { type: 'difference', cells: [20, 14], difference: 2 },
]

const request = (path: string, options?: RequestInit) =>
  worker.fetch(new Request('https://sudoku.example/api/v1/import/' + path, options), {}, {})

test('imports the published 6×6 Coach Race track code and short link', async ({ mock }) => {
  const endpoint = 'https://sudoku.coach/beapi/get-sudoku/' + source.sudoku_id
  let description = source.description
  const requests: string[] = []
  const publication = () => ({
    sudoku_id: source.sudoku_id,
    sudoku: source.sudoku,
    name: source.name,
    author: source.author,
    blocked: false,
    custom_constraints: source.custom_constraints,
    description,
  })
  const page = () => '<script>let mainInitData = ' +
    JSON.stringify({ specificSudoku: publication() }) + '</script>'
  mock.method(globalThis, 'fetch', async (input: string, options?: RequestInit) => {
    const url = String(input)
    requests.push(url)
    if (url === source.sourceUrl) return new Response(page())
    if (url === endpoint) return Response.json(publication())
    if (url.startsWith('/api/v1/import/')) {
      return worker.fetch(new Request(new URL(url, 'https://sudoku.example'), options), {}, {})
    }
    return new Response('Not found.', { status: 404 })
  })

  const metadata = await (await request('sudoku-coach/' + source.sudoku_id)).json()
  assert.deepEqual(metadata, {
    code: source.sudoku,
    coach: { hasAuthorInstructions: false, title: source.name },
  })

  const imported = await detectPuzzle(source.sourceUrl)
  assert.equal(imported.format, 'Sudoku Coach')
  assert.equal(imported.title, source.name)
  assert.deepEqual(imported.grid, { size: 6, boxRows: 2, boxColumns: 3 })
  assert.equal(imported.givens, '020010000000000005400000000000000003')
  assert.deepEqual(imported.sizedRules, expectedRules)

  const copiedCode = await detectPuzzle(source.sudoku)
  assert.deepEqual(copiedCode.grid, imported.grid)
  assert.equal(copiedCode.givens, imported.givens)
  assert.deepEqual(copiedCode.sizedRules, imported.sizedRules)

  assert.ok(imported.grid && imported.sizedRules)
  const restored = restoreSizedRuleGame({
    rules: imported.sizedRules,
    solution: source.solution,
    author: source.author ?? undefined,
  }, imported.grid, imported.givens)
  assert.ok(restored, 'the published completion satisfies all imported rules')
  assert.ok(requests.includes(source.sourceUrl))
  assert.ok(requests.includes(endpoint))

  description += '\nThe author adds another rule.'
  await assert.rejects(detectPuzzle(source.sourceUrl), /author instructions/)
})
