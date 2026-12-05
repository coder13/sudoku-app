import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import lzString from 'lz-string'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { decodeSudokuPadEnvelope } from '../src/sudoku/sized-sudoku-pad.ts'
import { restoreSizedRuleGame } from '../src/sudoku/sized-rule-game.ts'

const sourceCode = readFileSync(new URL('./fixtures/sudokupad-4x4-slow-sudoku.scl', import.meta.url), 'utf8').trim()
const payload = decodeSudokuPadEnvelope(sourceCode) as { metadata: { rules: string; solution: string } }

function encode(data: unknown) {
  return 'scl' + lzString.compressToBase64(JSON.stringify(data))
}

test('imports the published 4×4 slow thermometer puzzle with shared bulbs', async ({ mock }) => {
  mock.method(globalThis, 'fetch', async (url: string) => {
    assert.equal(url, '/api/v1/import/sudokupad/lfjhgr0z5v')
    return Response.json({ code: sourceCode })
  })

  const imported = await detectPuzzle('https://sudokupad.app/lfjhgr0z5v')
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, '4x4 slow sudoku')
  assert.equal(imported.sizedAuthor, 'Daniël Rokven')
  assert.deepEqual(imported.grid, { size: 4, boxRows: 2, boxColumns: 2 })
  assert.equal(imported.givens, '2000000000000000')
  assert.equal(imported.authoredSolution, payload.metadata.solution)
  assert.equal(imported.authoredSolutionOnly, true)
  assert.deepEqual(imported.sizedRules, [
    { type: 'slow-thermometer', cells: [1, 6, 9, 14] },
    { type: 'slow-thermometer', cells: [1, 6, 9, 4] },
    { type: 'slow-thermometer', cells: [8, 5, 10, 7] },
    { type: 'slow-thermometer', cells: [8, 5, 10, 13] },
    { type: 'slow-thermometer', cells: [11, 6] },
    { type: 'slow-thermometer', cells: [2, 5] },
  ])
  assert.ok(imported.grid && imported.sizedRules && imported.authoredSolution)
  assert.ok(restoreSizedRuleGame({
    rules: imported.sizedRules,
    solution: imported.authoredSolution,
    author: imported.sizedAuthor,
  }, imported.grid, imported.givens), 'the published solution satisfies every slow thermometer')

  const missingBaseRule = structuredClone(payload)
  missingBaseRule.metadata.rules = missingBaseRule.metadata.rules.replace(
    'In every row and column the digits from 1 to 4 have to appear atleast once.', '')
  await assert.rejects(detectPuzzle(encode(missingBaseRule)), /authored rules this importer cannot verify/)
})
