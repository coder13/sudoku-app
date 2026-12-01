import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { makeGame } from '../src/sudoku/game.ts'
import { parsePuzzleExport, puzzleExportText } from '../src/sudoku/puzzle-sharing.ts'
import { readGame } from '../src/sudoku/storage.ts'
import { restoreSizedRuleGame } from '../src/sudoku/sized-rule-game.ts'

const code = readFileSync(new URL('./fixtures/sudokupad-stalactites-stalagmites.fpuz', import.meta.url), 'utf8').trim()
const solution = '8614752375238614648127355372184641683257325741682746538118356472'
const expected = {
  format: 'SudokuPad',
  givens: '0'.repeat(64),
  grid: { size: 8, boxRows: 2, boxColumns: 4 },
  sizedRules: [
    { type: 'thermometer', cells: [56, 48, 40, 32, 24, 16, 8, 0] },
    { type: 'thermometer', cells: [58, 50, 42, 34, 26, 18] },
    { type: 'thermometer', cells: [62, 54] },
    { type: 'thermometer', cells: [7, 15, 23, 31, 39, 47] },
    { type: 'thermometer', cells: [5, 13, 21, 29] },
    { type: 'thermometer', cells: [59, 51, 43, 35] },
    {
      type: 'kropki',
      consecutive: { pairs: [[9, 17], [10, 11], [41, 40], [12, 4]] },
      ratioTwo: { pairs: [[14, 6]] },
    },
    { type: 'killer-cages', cages: [{ cells: [11, 19], sum: 4 }] },
  ],
  title: 'Stalactites & Stalagmites',
  sizedAuthor: 'Skully571',
  authoredSolution: solution,
}

function snapshot(imported: Awaited<ReturnType<typeof detectPuzzle>>) {
  return {
    format: imported.format,
    givens: imported.givens,
    grid: imported.grid,
    sizedRules: imported.sizedRules,
    title: imported.title,
    sizedAuthor: imported.sizedAuthor,
    authoredSolution: imported.authoredSolution,
  }
}

test('imports the published 8 × 8 SudokuPad puzzle and keeps its authored solution', async ({ mock }) => {
  const direct = await detectPuzzle(code)
  assert.deepEqual(snapshot(direct), { ...expected, format: 'f-puzzles' })

  const fetcher = mock.method(globalThis, 'fetch', async (url: string) => {
    assert.equal(url, '/api/v1/import/sudokupad/8gr2j6ejjr')
    return Response.json({ code })
  })
  const imported = await detectPuzzle('https://sudokupad.app/8gr2j6ejjr')
  assert.deepEqual(snapshot(imported), expected)

  assert.ok(imported.grid && imported.sizedRules && imported.authoredSolution)
  const sized = restoreSizedRuleGame({
    rules: imported.sizedRules,
    solution: imported.authoredSolution,
    author: imported.sizedAuthor,
  }, imported.grid, imported.givens)
  assert.ok(sized, 'the authored completion satisfies the boxes, thermometers, dots, and cage')

  const game = makeGame('sudokupad-8x8-stalactites-stalagmites', imported.title!, imported.givens, 'imported', Date.now(), imported.grid)
  game.sized = sized
  const restored = readGame(game.id, JSON.stringify(game))
  assert.ok(restored)
  assert.deepEqual(restored.sized, sized)

  const shared = parsePuzzleExport(puzzleExportText(game))
  assert.deepEqual(shared.grid, imported.grid)
  assert.deepEqual(shared.sizedRules, imported.sizedRules)
  assert.equal(shared.sizedAuthor, imported.sizedAuthor)
  assert.equal(fetcher.mock.callCount(), 1)
})

test('rejects 8 × 8 F-Puzzles clues without matching rule text or artwork', async () => {
  const grid = Array.from({ length: 8 }, () => Array.from({ length: 8 }, () => ({})))
  const base = { size: 8, grid, ruleset: 'Normal 8x8 sudoku rules apply.' }
  await assert.rejects(detectPuzzle(JSON.stringify({
    ...base,
    thermometer: [{ lines: [['R1C1', 'R1C2']] }],
  })), /rules that do not match its clues/)

  await assert.rejects(detectPuzzle(JSON.stringify({
    ...base,
    killercage: [{ cells: ['R1C1', 'R1C2'], value: '3' }],
  })), /rules that do not match its clues/)

  await assert.rejects(detectPuzzle(JSON.stringify({
    ...base,
    circle: [{ cells: ['R1C1'] }],
  })), /circle artwork/)
})
