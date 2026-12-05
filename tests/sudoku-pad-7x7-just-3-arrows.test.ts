import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { restoreSizedRuleGame } from '../src/sudoku/sized-rule-game.ts'

const sourceCode = readFileSync(new URL('./fixtures/sudokupad-7x7-just-3-arrows.scl', import.meta.url), 'utf8').trim()
const solution = '7654213376215443765211537642214376554213766215437'
const grid = {
  size: 7,
  regions: [[0,1,2,3,4,5,7],[6,13,20,27,33,34,40],[41,43,44,45,46,47,48],[8,14,15,21,28,35,42],[9,10,16,22,23,29,36],[11,17,18,24,30,31,37],[12,19,25,26,32,38,39]],
}

test('imports the published 7×7 Just 3 arrows SudokuPad puzzle', async () => {
  const imported = await detectPuzzle(sourceCode)

  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, 'Just 3 arrows')
  assert.equal(imported.sizedAuthor, 'Adem Jaziri')
  assert.equal(imported.givens, '0'.repeat(49))
  assert.deepEqual(imported.grid, grid)
  assert.deepEqual(imported.sizedRules, [
    { type: 'arrow', circle: 36, cells: [29, 28, 21] },
    { type: 'arrow', circle: 12, cells: [19, 20, 27] },
    { type: 'arrow', circle: 48, cells: [47, 46] },
  ])
  assert.equal(imported.authoredSolution, solution)

  assert.ok(imported.grid && imported.sizedRules && imported.authoredSolution)
  assert.ok(restoreSizedRuleGame({
    rules: imported.sizedRules,
    solution: imported.authoredSolution,
    author: imported.sizedAuthor,
  }, grid, imported.givens), 'the published solution satisfies the imported grid and Arrow rules')
})
