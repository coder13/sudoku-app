import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import worker from '../cloudflare/pages/_worker.js'
import lzString from 'lz-string'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { prepareImportedPuzzle } from '../src/sudoku/puzzle-preview.ts'
import { makeGame, redo, setValueModifierMark, undo, valueModifierMarkConflicts } from '../src/sudoku/game.ts'
import { parsePuzzleExport, puzzleDefinitionForSharing, puzzleExportText } from '../src/sudoku/puzzle-sharing.ts'
import { readGame } from '../src/sudoku/storage.ts'
import { variantPosition } from '../src/sudoku/variant-play.ts'
import { useWasmWorker } from './helpers/wasm-worker.ts'

const code = readFileSync(new URL('./fixtures/sudokupad-nudge.scl', import.meta.url), 'utf8').trim()
const source = JSON.parse(lzString.decompressFromBase64(code.slice(3))!) as Record<string, any>
const solution = '491852637783469152256173498879516324514327869632948715965781243148235976327694581'
const expectedRules = [
  { type: 'nudges' },
  { type: 'distinct-cells', cells: [34, 35, 43, 52, 53] },
  { type: 'distinct-cells', cells: [6, 7, 8] },
  { type: 'distinct-cells', cells: [14] },
  { type: 'whispers', cells: [38, 29, 19], minDifference: 5 },
  { type: 'whispers', cells: [42, 33, 25], minDifference: 5 },
  { type: 'whispers', cells: [57, 66], minDifference: 5 },
  { type: 'whispers', cells: [59, 68], minDifference: 5 },
  { type: 'diagonal', diagonal: 'main' },
  { type: 'kropki', consecutive: { pairs: [[32, 41], [41, 42], [38, 39], [39, 40]] },
    ratioTwo: { pairs: [[12, 21], [3, 12], [32, 33], [29, 30]] } },
  { type: 'value-distinct', clueType: 'whispers', cells: [19, 25, 29, 33, 38, 42, 57, 59, 66, 68] },
  { type: 'value-distinct', clueType: 'white-dots', cells: [32, 38, 39, 40, 41, 42] },
  { type: 'value-distinct', clueType: 'black-dots', cells: [3, 12, 21, 29, 30, 32, 33] },
  { type: 'value-distinct', clueType: 'cages', cells: [6, 7, 8, 14, 34, 35, 43, 52, 53] },
]

useWasmWorker()

function assertImported(imported: Awaited<ReturnType<typeof detectPuzzle>>) {
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, 'Uniqueness, with a Nudge')
  assert.equal(imported.sizedAuthor, 'R. Mullinix')
  assert.equal(imported.givens, '0'.repeat(54) + '9' + '0'.repeat(5) + '2' + '0'.repeat(20))
  assert.equal(imported.authoredSolution, solution)
  assert.deepEqual(imported.variant?.puzzle.rules, expectedRules)
}

test('imports the published Nudge puzzle from its compact SudokuPad export', async () => {
  assertImported(await detectPuzzle(code))
  assertImported(await detectPuzzle(JSON.stringify(source)))
})

test('imports the published Nudge link and checks its authored completion in Preview', async context => {
  const requests: string[] = []
  context.mock.method(globalThis, 'fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    requests.push(url)
    if (url === '/api/v1/import/sudokupad/nrxw0hz4ds') return Response.json({ code })
    return worker.fetch(new Request(new URL(url, 'https://sudoku.example'), init), {}, {})
  })

  assertImported(await detectPuzzle('https://sudokupad.app/nrxw0hz4ds'))
  assert.deepEqual(requests, ['/api/v1/import/sudokupad/nrxw0hz4ds'])
  const preview = await prepareImportedPuzzle(code, [], { deferRating: true })
  assert.deepEqual(preview.game.variant?.puzzle.rules, expectedRules)
  assert.equal(preview.game.variant?.solution, solution)
})

test('keeps Nudge marks through undo, saved games, and shared progress', async () => {
  const imported = await detectPuzzle(code)
  assert.ok(imported.variant)
  const game = {
    ...makeGame('nudge-mark-test', imported.title, imported.givens, 'imported'),
    variant: { ...imported.variant, solution },
  }
  const marked = setValueModifierMark(game, 0, 'modifier')
  assert.equal(marked.position.doublerMarks?.[0], '2')
  assert.equal(variantPosition(marked.variant!, marked.position).doublerMarks, marked.position.doublerMarks)
  assert.equal(undo(marked).position.doublerMarks, undefined)
  assert.equal(redo(undo(marked)).position.doublerMarks?.[0], '2')
  assert.equal(readGame(game.id, JSON.stringify(marked))?.position.doublerMarks, marked.position.doublerMarks)
  assert.equal(puzzleDefinitionForSharing(marked).progress?.doublerMarks, marked.position.doublerMarks)
  assert.equal(parsePuzzleExport(puzzleExportText(marked)).progress?.doublerMarks, marked.position.doublerMarks)
  assert.deepEqual([...valueModifierMarkConflicts(solution, imported.variant.puzzle, '22' + '0'.repeat(79))], [0, 1])
})

test('rejects changed Nudge rules, cage geometry, and diagonal artwork', async () => {
  const changedRules = structuredClone(source)
  changedRules.metadata.rules = changedRules.metadata.rules.replace('digit + 1', 'digit + 2')
  await assert.rejects(detectPuzzle(JSON.stringify(changedRules)), /does not match the published puzzle/)

  const changedCage = structuredClone(source)
  changedCage.cages[0].cells.pop()
  await assert.rejects(detectPuzzle(JSON.stringify(changedCage)), /cages do not match/)

  const changedDiagonal = structuredClone(source)
  changedDiagonal.lines[4].color = '#123456'
  await assert.rejects(detectPuzzle(JSON.stringify(changedDiagonal)), /lines do not match/)
})
