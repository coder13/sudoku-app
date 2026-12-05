import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import lzString from 'lz-string'
import worker from '../cloudflare/pages/_worker.js'
import { CLASSIC_GRID } from '../src/sudoku/grid.ts'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { decodeSudokuPadEnvelope } from '../src/sudoku/sized-sudoku-pad.ts'
import { restoreSizedRuleGame } from '../src/sudoku/sized-rule-game.ts'

const sourceCode = readFileSync(new URL('./fixtures/sudokupad-maximum-effort.scl', import.meta.url), 'utf8').trim()
const source = decodeSudokuPadEnvelope(sourceCode) as {
  metadata: { rules: string; solution: string }
}

function encode(data: unknown) {
  return 'scl' + lzString.compressToBase64(JSON.stringify(data))
}

test('imports the published 9×9 Maximum Effort puzzle through its SudokuPad link', async ({ mock }) => {
  const requests: string[] = []
  mock.method(globalThis, 'fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    requests.push(url)
    if (url === 'https://sudokupad.app/api/puzzle/qs53ivj39n') return new Response(sourceCode)
    return worker.fetch(new Request(new URL(url, 'https://sudoku.example'), init), {}, {})
  })

  const imported = await detectPuzzle('https://sudokupad.app/qs53ivj39n')
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, 'Maximum Effort')
  assert.equal(imported.sizedAuthor, 'Chris Napolitano')
  assert.deepEqual(imported.grid, CLASSIC_GRID)
  assert.equal(imported.givens, '040000000' + '0'.repeat(72))
  assert.equal(imported.authoredSolution, source.metadata.solution)
  assert.deepEqual(requests, [
    '/api/v1/import/sudokupad/qs53ivj39n',
    'https://sudokupad.app/api/puzzle/qs53ivj39n',
  ])

  const rules = imported.sizedRules ?? []
  const arrows = rules.filter(rule => rule.type === 'arrow')
  const doubleArrows = rules.filter(rule => rule.type === 'double-arrow')
  const whispers = rules.filter(rule => rule.type === 'whispers')
  const cages = rules.find(rule => rule.type === 'killer-cages')
  assert.equal(arrows.length, 6)
  assert.deepEqual(doubleArrows, [
    { type: 'double-arrow', ends: [56, 24], cells: [48, 40, 32] },
    { type: 'double-arrow', ends: [72, 54], cells: [63] },
    { type: 'double-arrow', ends: [8, 26], cells: [17] },
  ])
  assert.deepEqual(whispers.map(rule => rule.type === 'whispers' ? rule.cells : []), [
    [11, 2, 3, 4, 5, 6, 15],
    [52, 61],
    [25, 34],
    [28, 37, 46],
  ])
  assert.ok(whispers.every(rule => rule.type === 'whispers' && rule.minDifference === 5))
  assert.ok(cages && cages.type === 'killer-cages')
  assert.deepEqual(cages.cages, [{ cells: [12, 13, 14], sum: 7 }])

  const solution = imported.authoredSolution!
  assert.ok(arrows.every(rule => rule.type === 'arrow' &&
    rule.cells.reduce((sum, cell) => sum + Number(solution[cell]), 0) === Number(solution[rule.circle])))
  assert.ok(doubleArrows.every(rule => rule.type === 'double-arrow' &&
    rule.cells.reduce((sum, cell) => sum + Number(solution[cell]), 0) ===
      rule.ends.reduce((sum, cell) => sum + Number(solution[cell]), 0)))
  assert.ok(whispers.every(rule => rule.type === 'whispers' && rule.cells.every((cell, index) =>
    index === 0 || Math.abs(Number(solution[cell]) - Number(solution[rule.cells[index - 1]])) >= rule.minDifference)))
  assert.ok(cages.cages.every(cage => cage.cells.reduce((sum, cell) => sum + Number(solution[cell]), 0) === cage.sum))
  assert.ok(restoreSizedRuleGame({
    rules,
    solution,
    author: imported.sizedAuthor,
  }, imported.grid!, imported.givens), 'the published completion satisfies every imported rule')

  const wrongCageSum = structuredClone(source)
  wrongCageSum.metadata.rules = wrongCageSum.metadata.rules.replace('sum to 7.', 'sum to 8.')
  await assert.rejects(detectPuzzle(encode(wrongCageSum)), /Killer cage does not match its declared size and sum/)
})
