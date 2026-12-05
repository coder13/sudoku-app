import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { decodeSudokuPadPayload } from '../src/sudoku/sized-sudoku-pad.ts'
import { readSizedRuleSudokuPad } from '../src/sudoku/sized-rule-sudoku-pad.ts'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { prepareDetectedPuzzle } from '../src/sudoku/puzzle-preview.ts'
import { parsePuzzleExport, puzzleExportText } from '../src/sudoku/puzzle-sharing.ts'
import { readGame } from '../src/sudoku/storage.ts'
import { CLASSIC_GRID, sizedSplitPeaState } from '../src/sudoku/grid.ts'
import { verifySizedRulePuzzle } from '../src/sudoku/sized-rule-game.ts'
import { enter } from '../src/sudoku/game.ts'
import { useWasmWorker } from './helpers/wasm-worker.ts'
import { publishFixture } from './helpers/shared-puzzle.ts'

const code = readFileSync(new URL('./fixtures/sudokupad-split-pea.scl', import.meta.url), 'utf8').trim()
const expected = [
  { type: 'split-pea', ends: [25, 6], cells: [26, 20, 13, 7] },
  { type: 'split-pea', ends: [6, 30], cells: [12, 18, 24] },
  { type: 'split-pea', ends: [30, 35], cells: [31, 32, 33, 34] },
  { type: 'split-pea', ends: [15, 17], cells: [21, 27, 28, 22, 23] },
  { type: 'split-pea', ends: [10, 2], cells: [5, 4, 3, 9, 8] },
] as const
const solution = '631452254163362541415236526314143625'

useWasmWorker()

test('imports the published Split Pea puzzle and keeps its shared circles through preview, play, save, and share', async () => {
  const imported = await detectPuzzle(code)
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, 'Give Peas a Chance')
  assert.equal(imported.authoredSolution, solution)
  assert.equal(imported.authoredSolutionOnly, true)
  assert.deepEqual(imported.sizedRules, expected)

  const splitPeas = imported.sizedRules?.filter(rule => rule.type === 'split-pea') ?? []
  assert.equal(splitPeas.length, 5)
  for (const rule of splitPeas) {
    assert.ok(rule.type === 'split-pea')
    const [first, second] = rule.ends.map(cell => Number(solution[cell]))
    const interior = rule.cells.reduce((sum, cell) => sum + Number(solution[cell]), 0)
    assert.ok(interior === 10 * first + second || interior === 10 * second + first)
  }

  const preview = await prepareDetectedPuzzle(imported, [], { deferRating: true })
  assert.deepEqual(preview.game.sized?.rules, expected)
  assert.equal(preview.game.sized?.solution, solution)
  const played = enter(preview.game, [0], 'value', 1)
  const restored = readGame(played.id, JSON.stringify(played))
  assert.ok(restored)
  assert.deepEqual(restored.sized, played.sized)
  assert.deepEqual(parsePuzzleExport(puzzleExportText(played)).sizedRules, expected)
  assert.deepEqual((await publishFixture(played)).sixRules, expected)
})

test('rejects Split Pea text without matching circle-to-circle paths', () => {
  const data = decodeSudokuPadPayload(code) as Record<string, unknown>
  const lines = data.lines as unknown[]
  assert.throws(() => readSizedRuleSudokuPad({ ...data, lines: lines.slice(1) }), /Split Pea circles are missing or disconnected/)
  const metadata = data.metadata as Record<string, unknown>
  assert.throws(() => readSizedRuleSudokuPad({
    ...data,
    metadata: { ...metadata, rules: String(metadata.rules).replace('SPLIT PEAS -', 'Unsupported line rule -') },
  }), /authored rules this importer cannot verify/)
})

test('player candidates sum only the interior cells and flag impossible endpoint totals', () => {
  const rule = { type: 'split-pea', ends: [0, 1], cells: [2, 3] } as const
  const values = [...'0'.repeat(81)]
  values[0] = '3'
  values[1] = '1'
  const state = sizedSplitPeaState([rule], values.join(''), 9)!
  assert.equal(state.allowed[2], 504)
  assert.equal(state.allowed[3], 504)

  values[0] = '8'
  values[1] = '9'
  const impossible = sizedSplitPeaState([rule], values.join(''), 9)!
  assert.deepEqual([...impossible.conflicts], [0, 1])
})

test('the engine validates Split Pea rules on a standard 9×9 grid', async () => {
  const nineByNine = '548196372629734518137528649954281736813647295762953481275319864381462957496875123'
  const rules = [{ type: 'split-pea', ends: [3, 0], cells: [1, 2, 6] }] as const
  const game = await verifySizedRulePuzzle({
    grid: CLASSIC_GRID,
    givens: '0'.repeat(81),
    rules,
    authoredSolution: nineByNine,
    authoredSolutionOnly: true,
  })
  assert.equal(game.solution, nineByNine)
})
