import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import lzString from 'lz-string'
import worker from '../cloudflare/pages/_worker.js'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { decodeSudokuPadEnvelope } from '../src/sudoku/sized-sudoku-pad.ts'
import { restoreSizedRuleGame } from '../src/sudoku/sized-rule-game.ts'

const fixture = JSON.parse(readFileSync(
  new URL('./fixtures/sudokupad-8x8-killer-heat.json', import.meta.url), 'utf8',
)) as { source: string; id: string; title: string; author: string; code: string }
const solution = '1456873238725164762438158531642762471358518342764715268323687541'
const encode = (payload: unknown) => 'scl' + lzString.compressToBase64(JSON.stringify(payload))
type KillerHeatPayload = { metadata: { rules: string }; cages: Array<{ cells: number[][]; value?: number; unique?: boolean }> }
const rules = [
  { type: 'killer-cages', cages: [{ cells: [35, 43], sum: 10 }] },
  { type: 'extra-house', cells: [29, 36, 37, 38, 45, 46, 53, 54] },
  ...[
    [41, 33, 26, 19, 12], [7, 6, 5, 4], [7, 15, 23, 31], [0, 8, 16, 24],
    [0, 1, 2, 3], [56, 48, 40, 32], [56, 57, 58, 59], [63, 55, 47, 39],
    [63, 62, 61, 60], [22, 30, 37, 44, 51],
  ].map(cells => ({ type: 'thermometer', cells })),
  { type: 'kropki', consecutive: { pairs: [[61, 62]] }, ratioTwo: { pairs: [[22, 30]] } },
]

function assertImported(imported: Awaited<ReturnType<typeof detectPuzzle>>) {
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, fixture.title)
  assert.equal(imported.sizedAuthor, fixture.author)
  assert.deepEqual(imported.grid, { size: 8, boxRows: 2, boxColumns: 4 })
  assert.equal(imported.givens, '0'.repeat(64))
  assert.deepEqual(imported.sizedRules, rules)
  assert.equal(imported.authoredSolution, solution)
  assert.equal(imported.authoredSolutionOnly, true)
  assert.ok(imported.grid && imported.sizedRules && imported.authoredSolution)
  assert.ok(restoreSizedRuleGame({
    rules: imported.sizedRules,
    solution: imported.authoredSolution,
    author: imported.sizedAuthor,
  }, imported.grid, imported.givens), 'the published completion satisfies every imported rule')
}

test('imports the published A Dot of Killer Heat SCL export', async () => {
  assertImported(await detectPuzzle(fixture.code))
})

test('imports the published A Dot of Killer Heat URL through the Worker', async ({ mock }) => {
  const requests: string[] = []
  mock.method(globalThis, 'fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    requests.push(url)
    if (url === `https://sudokupad.app/api/puzzle/${fixture.id}`) return new Response(fixture.code)
    return worker.fetch(new Request(new URL(url, 'https://sudoku.example'), init), {}, {})
  })

  assertImported(await detectPuzzle(fixture.source))
  assert.deepEqual(requests, [
    `/api/v1/import/sudokupad/${fixture.id}`,
    `https://sudokupad.app/api/puzzle/${fixture.id}`,
  ])
})

test('rejects incomplete rules or geometry for the unsummed Killer cage', async () => {
  const source = decodeSudokuPadEnvelope(fixture.code) as KillerHeatPayload
  const missingRule = structuredClone(source)
  missingRule.metadata.rules = missingRule.metadata.rules.replace('If a number is shown, that is the sum of the cage. ', '')
  await assert.rejects(detectPuzzle(encode(missingRule)), /authored rules/)

  const incompleteRegion = structuredClone(source)
  incompleteRegion.cages[0].cells.pop()
  await assert.rejects(detectPuzzle(encode(incompleteRegion)), /unsupported unsummed Killer cage/)
})
