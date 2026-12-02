import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import lzString from 'lz-string'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { decodeSudokuPadEnvelope } from '../src/sudoku/sized-rule-sudoku-pad.ts'
import { restoreSizedRuleGame } from '../src/sudoku/sized-rule-game.ts'

const sourceCode = readFileSync(new URL('./fixtures/sudokupad-4x4-day-3-thermometers.scl', import.meta.url), 'utf8').trim()
const payload = decodeSudokuPadEnvelope(sourceCode) as {
  metadata: { rules: string; solution: string }
  overlays: Record<string, unknown>[]
}

function encode(data: unknown) {
  return 'scl' + lzString.compressToBase64(JSON.stringify(data))
}

test('imports the published 4×4 Day 3: Thermometers puzzle', async ({ mock }) => {
  const fetcher = mock.method(globalThis, 'fetch', async (url: string) => {
    assert.equal(url, '/api/v1/import/sudokupad/feu2753g2g')
    return Response.json({ code: sourceCode })
  })

  const imported = await detectPuzzle('https://sudokupad.app/feu2753g2g')
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, 'Day 3: Thermometers')
  assert.equal(imported.sizedAuthor, 'SharpFox')
  assert.deepEqual(imported.grid, { size: 4, boxRows: 2, boxColumns: 2 })
  assert.equal(imported.givens, '0'.repeat(16))
  assert.equal(imported.authoredSolution, '3124423113422413')
  assert.equal(imported.authoredSolution, payload.metadata.solution)
  assert.equal(imported.authoredSolutionOnly, true)
  assert.deepEqual(imported.sizedRules, [
    { type: 'thermometer', cells: [12, 9] },
    { type: 'thermometer', cells: [14, 11] },
    { type: 'thermometer', cells: [6, 3] },
    { type: 'kropki', consecutive: { pairs: [[11, 15], [0, 4]] } },
  ])
  assert.equal(fetcher.mock.callCount(), 1)

  assert.ok(imported.grid && imported.sizedRules && imported.authoredSolution)
  assert.ok(restoreSizedRuleGame({
    rules: imported.sizedRules,
    solution: imported.authoredSolution,
    author: imported.sizedAuthor,
  }, imported.grid, imported.givens), 'the published solution satisfies each Thermometer and white Kropki dot')

  const undeclaredBlackDot = structuredClone(payload)
  undeclaredBlackDot.overlays.push({
    ...undeclaredBlackDot.overlays[0]!,
    backgroundColor: '#000000',
  })
  await assert.rejects(detectPuzzle(encode(undeclaredBlackDot)), /does not match a declared color rule/)
})
