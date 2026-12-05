import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import worker from '../cloudflare/pages/_worker.js'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { makeGame, redo, setValueModifierMark, undo, valueModifierMarkConflicts } from '../src/sudoku/game.ts'
import { parsePuzzleExport, puzzleDefinitionForSharing, puzzleExportText } from '../src/sudoku/puzzle-sharing.ts'
import { readGame } from '../src/sudoku/storage.ts'
import { variantPosition } from '../src/sudoku/variant-play.ts'

const code = readFileSync(new URL('./fixtures/sudokupad-halvers-region-sum.scl', import.meta.url), 'utf8').trim()
const solution = '465897231839215746172634895924576183618329457753148629386451972291783564547962318'
const expectedRules = [
  { type: 'region-sum', cells: [18, 9, 0, 10, 2, 3, 4] },
  { type: 'region-sum', cells: [27, 19, 20, 21, 12, 13, 22] },
  { type: 'region-sum', cells: [54, 63, 72, 73, 65, 66, 67] },
  { type: 'region-sum', cells: [55, 46, 47, 48, 49, 39, 40] },
  { type: 'region-sum', cells: [77, 68, 59, 60] },
  { type: 'region-sum', cells: [30, 29, 28] },
  { type: 'region-sum', cells: [14, 6, 7] },
  { type: 'region-sum', cells: [41, 33, 34, 26, 16] },
  { type: 'region-sum', cells: [44, 52, 61, 62] },
  { type: 'halvers' },
]

function assertImported(imported: Awaited<ReturnType<typeof detectPuzzle>>) {
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, 'Just another region sum with halvers sudoku')
  assert.equal(imported.variant?.author, 'Adrian')
  assert.equal(imported.givens, '0'.repeat(81))
  assert.equal(imported.authoredSolution, solution)
  assert.deepEqual(imported.variant?.puzzle.rules, expectedRules)
}

test('imports the published Region Sum Halvers SudokuPad export', async () => {
  assertImported(await detectPuzzle(code))
})

test('imports the published Halvers puzzle through its SudokuPad URL', async context => {
  const requests: string[] = []
  context.mock.method(globalThis, 'fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    requests.push(url)
    if (url === '/api/v1/import/sudokupad/zn4iidzkab') return Response.json({ code })
    return worker.fetch(new Request(new URL(url, 'https://sudoku.example'), init), {}, {})
  })

  assertImported(await detectPuzzle('https://sudokupad.app/zn4iidzkab'))
  assert.deepEqual(requests, ['/api/v1/import/sudokupad/zn4iidzkab'])
})

test('keeps Halver marks through undo, saved games, and shared puzzle progress', async () => {
  const imported = await detectPuzzle(code)
  assert.ok(imported.variant)
  const game = {
    ...makeGame('halver-mark-test', imported.title, imported.givens, 'imported'),
    variant: { ...imported.variant, solution },
  }
  const marked = setValueModifierMark(game, 0, 'modifier')
  assert.equal(marked.position.doublerMarks?.[0], '2')
  assert.equal(variantPosition(marked.variant!, marked.position).doublerMarks, marked.position.doublerMarks)
  assert.equal(undo(marked).position.doublerMarks, undefined)
  assert.equal(redo(undo(marked)).position.doublerMarks?.[0], '2')
  assert.equal(readGame(game.id, JSON.stringify(marked))?.position.doublerMarks, marked.position.doublerMarks)

  const definition = puzzleDefinitionForSharing(marked)
  assert.equal(definition.progress?.doublerMarks, marked.position.doublerMarks)
  assert.equal(parsePuzzleExport(puzzleExportText(marked)).progress?.doublerMarks, marked.position.doublerMarks)
  assert.deepEqual([...valueModifierMarkConflicts(solution, imported.variant.puzzle,
    '22' + '0'.repeat(79))], [0, 1])
})
