import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { decodeSudokuPadPayload } from '../src/sudoku/sized-sudoku-pad.ts'
import { readSizedRuleSudokuPad } from '../src/sudoku/sized-rule-sudoku-pad.ts'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { prepareDetectedPuzzle } from '../src/sudoku/puzzle-preview.ts'
import { parsePuzzleExport, puzzleExportText } from '../src/sudoku/puzzle-sharing.ts'
import { readGame } from '../src/sudoku/storage.ts'
import { CLASSIC_GRID, sizedProductSumState } from '../src/sudoku/grid.ts'
import { verifySizedRulePuzzle } from '../src/sudoku/sized-rule-game.ts'
import { enter } from '../src/sudoku/game.ts'
import { useWasmWorker } from './helpers/wasm-worker.ts'
import { publishFixture } from './helpers/shared-puzzle.ts'

const code = readFileSync(new URL('./fixtures/sudokupad-split-pea-product-sum.scl', import.meta.url), 'utf8').trim()
const solution = '935217684726348951184965732273186495651492873849573126598631247317824569462759318'
const expected = [
  { type: 'product-sum', ends: [72, 46], cells: [63, 54, 45] },
  { type: 'product-sum', ends: [46, 75], cells: [47, 48, 57, 66] },
  { type: 'product-sum', ends: [46, 34], cells: [37, 38, 39, 40, 41, 42, 43] },
  { type: 'product-sum', ends: [34, 28], cells: [35, 26, 17, 8, 7, 6, 5, 4, 3, 2, 1, 0, 9, 18, 27] },
  { type: 'product-sum', ends: [28, 12], cells: [19, 20, 21] },
  { type: 'product-sum', ends: [12, 32], cells: [13, 22, 31] },
  { type: 'product-sum', ends: [58, 71], cells: [68, 77, 78, 79, 70, 61] },
  { type: 'split-pea', ends: [64, 36], cells: [63, 54, 45] },
  { type: 'split-pea', ends: [36, 44], cells: [37, 38, 39, 40, 41, 42, 43] },
  { type: 'split-pea', ends: [44, 36], cells: [35, 26, 17, 8, 7, 6, 5, 4, 3, 2, 1, 0, 9, 18, 27] },
  { type: 'split-pea', ends: [10, 30], cells: [19, 20, 21] },
  { type: 'split-pea', ends: [30, 14], cells: [31, 22, 13] },
  { type: 'split-pea', ends: [56, 67], cells: [47, 48, 57, 66] },
  { type: 'split-pea', ends: [67, 62], cells: [68, 77, 78, 79, 70, 61] },
] as const

useWasmWorker()

test('imports the published Product-Sum and Split Pea network through preview, play, save, and share', async () => {
  const imported = await detectPuzzle(code)
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, 'Split-Pea Production Network')
  assert.equal(imported.sizedAuthor, 'Oddlyeven')
  assert.equal(imported.authoredSolution, solution)
  assert.equal(imported.authoredSolutionOnly, true)
  assert.deepEqual(imported.sizedRules, expected)

  for (const rule of expected) {
    const [first, second] = rule.ends.map(cell => Number(solution[cell]))
    const interior = rule.cells.reduce((sum, cell) => sum + Number(solution[cell]), 0)
    if (rule.type === 'product-sum') assert.equal(interior, first * second)
    else assert.ok(interior === 10 * first + second || interior === 10 * second + first)
  }

  const preview = await prepareDetectedPuzzle(imported, [], { deferRating: true })
  assert.deepEqual(preview.game.sized?.rules, expected)
  assert.equal(preview.game.sized?.solution, solution)
  const played = enter(preview.game, [0], 'value', 1)
  const restored = readGame(played.id, JSON.stringify(played))
  assert.ok(restored)
  assert.deepEqual(restored.sized, played.sized)
  assert.deepEqual(parsePuzzleExport(puzzleExportText(played)).sizedRules, expected)
  assert.deepEqual((await publishFixture(played)).sizedRules, expected)
})

test('requires all Product-Sum rules and their matching square endpoints', () => {
  const data = decodeSudokuPadPayload(code) as Record<string, unknown>
  const metadata = data.metadata as Record<string, unknown>
  assert.throws(() => readSizedRuleSudokuPad({
    ...data,
    metadata: { ...metadata, rules: String(metadata.rules).replace('Product-Sum Lines:', 'Unsupported Lines:') },
  }), /authored rules this importer cannot verify/)

  const overlays = data.overlays as Record<string, unknown>[]
  const square = overlays.findIndex(overlay => overlay.rounded !== true && overlay.borderColor === '#8ba9b4ff')
  assert.notEqual(square, -1)
  assert.throws(() => readSizedRuleSudokuPad({ ...data, overlays: overlays.filter((_, index) => index !== square) }),
    /Product-Sum line must connect its endpoint squares/)
})

test('Product-Sum candidates match the endpoint product and flag impossible totals', () => {
  const rule = { type: 'product-sum', ends: [0, 1], cells: [2, 3] } as const
  const values = [...'0'.repeat(81)]
  values[0] = '3'
  values[1] = '4'
  const state = sizedProductSumState([rule], values.join(''), 9)!
  assert.equal(state.allowed[2], 508)
  assert.equal(state.allowed[3], 508)

  values[0] = '8'
  values[1] = '9'
  const impossible = sizedProductSumState([rule], values.join(''), 9)!
  assert.deepEqual([...impossible.conflicts], [0, 1])
})

test('the engine verifies the authored completion against the complete line network', async () => {
  const parsed = readSizedRuleSudokuPad(decodeSudokuPadPayload(code) as Record<string, unknown>)
  assert.ok(parsed.grid)
  assert.ok(parsed.sizedRules)
  const game = await verifySizedRulePuzzle({
    grid: CLASSIC_GRID,
    givens: parsed.givens,
    rules: parsed.sizedRules,
    authoredSolution: solution,
    authoredSolutionOnly: true,
  })
  assert.equal(game.solution, solution)
})
