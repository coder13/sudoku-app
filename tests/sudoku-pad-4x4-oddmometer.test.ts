import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import lzString from 'lz-string'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { decodeSudokuPadEnvelope } from '../src/sudoku/sized-sudoku-pad.ts'
import { restoreSizedRuleGame } from '../src/sudoku/sized-rule-game.ts'

const sourceCode = readFileSync(new URL('./fixtures/sudokupad-4x4-oddmometer.scl', import.meta.url), 'utf8').trim()
const payload = decodeSudokuPadEnvelope(sourceCode) as {
  metadata: { author: string; rules: string; solution: number; title: string }
  underlays: Record<string, unknown>[]
}

function encode(data: unknown) {
  return 'scl' + lzString.compressToBase64(JSON.stringify(data))
}

function isCenteredAt(underlay: Record<string, unknown>, x: number, y: number) {
  return Array.isArray(underlay.center) && underlay.center[0] === x && underlay.center[1] === y
}

test('imports the published 4×4 Oddmometer puzzle', async ({ mock }) => {
  const fetcher = mock.method(globalThis, 'fetch', async (url: string) => {
    assert.equal(url, '/api/v1/import/sudokupad/sw2fmemusl')
    return Response.json({ code: sourceCode })
  })

  const imported = await detectPuzzle('https://sudokupad.app/sw2fmemusl')
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, 'Oddmometer #1 (4x4)')
  assert.equal(imported.sizedAuthor, 'Euphoric Colors')
  assert.deepEqual(imported.grid, { size: 4, boxRows: 2, boxColumns: 2 })
  assert.equal(imported.givens, '0'.repeat(16))
  assert.equal(imported.authoredSolution, '4123324123141432')
  assert.equal(imported.authoredSolution, String(payload.metadata.solution))
  assert.equal(imported.authoredSolutionOnly, true)
  assert.deepEqual(imported.sizedRules, [
    { type: 'thermometer', cells: [10, 5, 0] },
    { type: 'thermometer', cells: [8, 4, 0] },
    { type: 'parity', parity: 'odd', cells: [3, 9] },
  ])
  assert.equal(fetcher.mock.callCount(), 1)

  assert.ok(imported.grid && imported.sizedRules && imported.authoredSolution)
  assert.ok(restoreSizedRuleGame({
    rules: imported.sizedRules,
    solution: imported.authoredSolution,
    author: imported.sizedAuthor,
  }, imported.grid, imported.givens), 'the published solution satisfies the parity rule and both thermometers')
})

test('rejects missing or conflicting Oddmometer circles', async () => {
  const missingOddCircles = structuredClone(payload)
  missingOddCircles.underlays = missingOddCircles.underlays.filter(underlay =>
    !isCenteredAt(underlay, .5, 3.5) && !isCenteredAt(underlay, 2.5, 1.5))
  await assert.rejects(detectPuzzle(encode(missingOddCircles)), /gray odd\/even markers are missing or unsupported/)

  const evenCircle = structuredClone(payload)
  const oddMarker = evenCircle.underlays.find(underlay => isCenteredAt(underlay, .5, 3.5))
  assert.ok(oddMarker)
  oddMarker.rounded = false
  await assert.rejects(detectPuzzle(encode(evenCircle)), /odd-circle markers are missing or unsupported/)
})
