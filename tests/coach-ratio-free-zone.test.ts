import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import worker from '../cloudflare/pages/_worker.js'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { decodeSudokuCoachPayload } from '../src/sudoku/puzzle-import/sudoku-coach.ts'
import { coachCode } from './helpers/coach-code.ts'

const request = (path: string, options?: RequestInit) =>
  worker.fetch(new Request(`https://sudoku.example/api/v1/import/${path}`, options), {}, {})

test('9UHP imports its published negative adjacent Ratio rule only when it is encoded', async ({ mock }) => {
  const source = JSON.parse(readFileSync(new URL('./fixtures/coach-ratio-free-zone.json', import.meta.url), 'utf8')) as {
    url: string; title: string; author: string; description: string; code: string; solution: string
  }
  const endpoint = 'https://sudoku.coach/beapi/get-sudoku/9UHP'
  let code = source.code
  let description = source.description
  const requests: string[] = []
  const publication = () => ({ sudoku_id: '9UHP', sudoku: code, name: source.title, blocked: false,
    custom_constraints: false, description })
  const page = () => '<script>let mainInitData = ' + JSON.stringify({ specificSudoku: publication() }) + '</script>'
  mock.method(globalThis, 'fetch', (input: string | URL | Request, options?: RequestInit) => {
    const path = String(input)
    requests.push(path)
    if (path === source.url) return Promise.resolve(new Response(page()))
    if (path === endpoint) return Promise.resolve(Response.json(publication()))
    if (path.startsWith('/api/v1/import/')) {
      return worker.fetch(new Request(new URL(path, 'https://sudoku.example'), options), {}, {})
    }
    return Promise.resolve(new Response('Not found.', { status: 404 }))
  })

  const metadata = await (await request('sudoku-coach/9UHP')).json()
  assert.deepEqual(metadata, { code, coach: { hasAuthorInstructions: true,
    authoredRule: 'sized-ratio-free-zone', declaredRules: { noAdjacentRatioTwo: true }, title: source.title } })

  const direct = await detectPuzzle(code)
  const linked = await detectPuzzle(source.url)
  assert.equal(linked.format, 'Sudoku Coach')
  assert.equal(linked.title, source.title)
  assert.deepEqual(linked.grid, direct.grid)
  assert.deepEqual(linked.sizedRules, direct.sizedRules)
  assert.deepEqual(linked.sizedRules?.filter(rule => rule.type === 'kropki'), [
    { type: 'kropki', ratioTwo: { pairs: [], negative: true } },
  ])
  assert.deepEqual(linked.sizedRules?.filter(rule => rule.type === 'adjacent-total').map(rule =>
    rule.type === 'adjacent-total' ? [rule.cells, rule.sum] : []), [
    [[14, 21], 6], [[29, 22], 4], [[27, 34], 9], [[26, 19], 11], [[3, 4], 4], [[44, 45], 7],
  ])

  const size = 7
  const digits = [...source.solution].map(Number)
  assert.equal(digits.length, size * size)
  const houses = [
    ...Array.from({ length: size }, (_, row) => Array.from({ length: size }, (_, column) => row * size + column)),
    ...Array.from({ length: size }, (_, column) => Array.from({ length: size }, (_, row) => row * size + column)),
    ...(linked.grid && 'regions' in linked.grid ? linked.grid.regions : []),
  ]
  assert.equal(houses.length, size * 3)
  for (const house of houses) assert.equal(new Set(house.map(cell => digits[cell])).size, size)
  for (let cell = 0; cell < digits.length; cell++) {
    const neighbors = [cell % size < size - 1 ? cell + 1 : -1, cell < digits.length - size ? cell + size : -1]
      .filter(neighbor => neighbor >= 0)
    for (const neighbor of neighbors) assert.ok(digits[cell] !== 2 * digits[neighbor] && digits[neighbor] !== 2 * digits[cell])
  }
  for (const rule of linked.sizedRules ?? []) if (rule.type === 'adjacent-total') {
    assert.equal(digits[rule.cells[0]] + digits[rule.cells[1]], rule.sum)
  }
  assert.equal(requests.filter(path => path === source.url).length, 2)

  description += '\nDigits in the marked cells must also be even.'
  const changedMetadata = await (await request('sudoku-coach/9UHP')).json()
  assert.deepEqual(changedMetadata, { code, coach: { hasAuthorInstructions: true, title: source.title } })
  await assert.rejects(detectPuzzle(source.url), /author instructions/)

  description = source.description
  const decoded = structuredClone(await decodeSudokuCoachPayload(source.code)) as {
    gridSize: number; givenConstraints: { type: string; [key: string]: unknown }[]
  }
  const before = decoded.givenConstraints.length
  decoded.givenConstraints = decoded.givenConstraints.filter(layer => layer.type !== 'ratio')
  assert.ok(decoded.givenConstraints.length < before)
  code = coachCode(decoded)
  await assert.rejects(detectPuzzle(source.url), /missing the negative 2:1 Ratio rule/)
})
