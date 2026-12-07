import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import worker from '../cloudflare/pages/_worker.js'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { assertVariantCompletion } from './helpers/variant-truth.ts'

const source = JSON.parse(readFileSync(new URL('./fixtures/coach-when-cupid-hits.json', import.meta.url), 'utf8'))
const sourceUrl = source.url as string
const sourceApi = 'https://sudoku.coach/beapi/get-sudoku/M6PC'

test('imports When Cupid hits with its encoded Arrow and two Whispers families', async ({ mock }) => {
  const requests: string[] = []
  let description = source.description
  const publication = () => ({
    sudoku_id: 'M6PC', sudoku: source.code, solution: source.solution,
    name: source.title, author: null, host_name: source.author, description,
    custom_constraints: false, blocked: false,
  })
  mock.method(globalThis, 'fetch', async (input: string | URL | Request, options?: RequestInit) => {
    const path = String(input)
    requests.push(path)
    if (path === sourceUrl) return new Response('<script>let mainInitData = []</script>')
    if (path === sourceApi) return Response.json(publication())
    if (path.startsWith('/api/v1/import/')) {
      return worker.fetch(new Request(new URL(path, 'https://sudoku.example'), options), {}, {})
    }
    return new Response('Not found.', { status: 404 })
  })

  const direct = await detectPuzzle(source.code)
  const linked = await detectPuzzle(sourceUrl)
  assert.equal(linked.format, 'Sudoku Coach')
  assert.equal(linked.title, source.title)
  assert.equal(linked.givens, '0'.repeat(81))
  assert.deepEqual(linked.variant, direct.variant)
  assert.deepEqual(linked.variant?.puzzle.rules, [
    { type: 'arrow', circle: 30, cells: [20, 10] },
    { type: 'arrow', circle: 25, cells: [15, 5] },
    { type: 'arrow', circle: 51, cells: [43, 35] },
    { type: 'arrow', circle: 58, cells: [68, 78] },
    { type: 'arrow', circle: 45, cells: [55, 65] },
    { type: 'arrow', circle: 9, cells: [18, 27] },
    { type: 'whispers', cells: [47, 56, 64, 63], minDifference: 5 },
    { type: 'whispers', cells: [28, 19, 11, 12], minDifference: 5 },
    { type: 'whispers', cells: [23, 14, 6, 7], minDifference: 5 },
    { type: 'whispers', cells: [33, 34, 44, 53], minDifference: 5 },
    { type: 'whispers', cells: [60, 69, 77, 76], minDifference: 5 },
    { type: 'whispers', cells: [47, 55, 63], minDifference: 4 },
    { type: 'whispers', cells: [60, 68, 76], minDifference: 4 },
    { type: 'whispers', cells: [33, 43, 53], minDifference: 4 },
    { type: 'whispers', cells: [7, 15, 23], minDifference: 4 },
    { type: 'whispers', cells: [12, 20, 28], minDifference: 4 },
  ])
  assertVariantCompletion(linked.variant!.puzzle, source.solution)
  assert.deepEqual(requests, [
    '/api/v1/import/sudoku-coach/M6PC',
    sourceUrl,
    sourceApi,
  ])

  description += '\nDigits on each Arrow shaft must also increase.'
  requests.length = 0
  await assert.rejects(detectPuzzle(sourceUrl), /author instructions/i)
  assert.deepEqual(requests, [
    '/api/v1/import/sudoku-coach/M6PC',
    sourceUrl,
    sourceApi,
  ])
})
