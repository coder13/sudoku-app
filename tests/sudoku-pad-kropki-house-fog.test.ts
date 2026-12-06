import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import worker from '../cloudflare/pages/_worker.js'
import { conflictsOf } from '../src/sudoku/game.ts'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { projectFogPuzzle } from '../src/sudoku/fog.ts'
import { variantDigitExclusions } from '../src/sudoku/variants.ts'

const code = readFileSync(new URL('./fixtures/sudokupad-kropki-house-fog.scl', import.meta.url), 'utf8').trim()
const solution = '185362974263947581497185263816253749354796812729418635572831496938624157641579328'

test('imports the published fog Kropki puzzle with house-scoped completeness', async () => {
  const imported = await detectPuzzle(code)
  const variant = imported.variant
  assert.ok(variant)
  assert.equal(imported.title, 'Kropki dot not: Fog edidtion')
  assert.equal(imported.sizedAuthor, 'SimonC')
  assert.equal(imported.authoredSolution, solution)
  assert.deepEqual(variant.fog?.initialCells, [27, 18, 9, 0, 1, 2, 11, 20, 19, 10])

  const kropki = variant.puzzle.rules?.find(rule => rule.type === 'kropki')
  const completeness = variant.puzzle.rules?.find(rule => rule.type === 'kropki-completeness')
  assert.ok(kropki && kropki.type === 'kropki')
  assert.ok(completeness && completeness.type === 'kropki-completeness')
  assert.equal(kropki.consecutive?.pairs?.length, 9)
  assert.equal(kropki.ratioTwo?.pairs?.length, 6)
  assert.deepEqual(kropki.consecutive?.pairs, [[37, 38], [20, 29], [64, 73], [53, 62], [62, 71], [71, 80], [43, 44], [78, 79], [33, 42]])
  assert.deepEqual(kropki.ratioTwo?.pairs, [[0, 9], [9, 18], [18, 27], [10, 11], [32, 41], [51, 52]])
  assert.equal(completeness.pairs.length, 91)
  assert.ok(completeness.pairs.some(([a, b]) => a === 1 && b === 2))
  assert.ok(!completeness.pairs.some(([a, b]) => a === 0 && b === 9), 'a marked edge is not a missing-dot edge')
  assert.ok(!completeness.pairs.some(([a, b]) => a === 2 && b === 3), 'an edge crossing two houses is not complete')
  assert.equal(conflictsOf(solution, variant.puzzle).size, 0)

})

test('fog exposes only complete-house restrictions supported by visible dots', async () => {
  const imported = await detectPuzzle(code)
  const variant = imported.variant!
  const opening = projectFogPuzzle(variant.puzzle, new Set(variant.fog!.initialCells))
  const kropki = opening.rules?.find(rule => rule.type === 'kropki')
  const completeness = opening.rules?.find(rule => rule.type === 'kropki-completeness')
  assert.ok(kropki && kropki.type === 'kropki')
  assert.ok(completeness && completeness.type === 'kropki-completeness')
  assert.equal(kropki.ratioTwo?.pairs?.length, 4)
  assert.equal(kropki.consecutive?.pairs?.length ?? 0, 0)
  assert.equal(completeness.pairs.length, 9)
  assert.ok(variantDigitExclusions(opening, 1, 2, 1) & (1 << 1), 'the visible no-dot edge excludes 2')
  assert.equal(variantDigitExclusions(opening, 2, 3, 1), 0, 'a hidden house does not expose a restriction')
})

test('imports the public SudokuPad link through the Worker', async context => {
  context.mock.method(globalThis, 'fetch', async (input: string | URL | Request) => {
    const url = String(input)
    if (url === '/api/v1/import/sudokupad/pp71vg7h8i') return Response.json({ code })
    return worker.fetch(new Request(new URL(url, 'https://sudoku.example')), {}, {})
  })

  const imported = await detectPuzzle('https://sudokupad.app/pp71vg7h8i')
  assert.equal(imported.authoredSolution, solution)
  assert.ok(imported.variant?.puzzle.rules?.some(rule => rule.type === 'kropki-completeness'))
})
