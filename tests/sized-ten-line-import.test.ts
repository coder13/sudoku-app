import assert from 'node:assert/strict'
import { test } from 'node:test'
import lzString from 'lz-string'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { decodeSudokuPadEnvelope } from '../src/sudoku/sized-sudoku-pad.ts'
import fixture from './fixtures/sized-ten-lines.json' with { type: 'json' }

const encode = (data: object) => `scl${lzString.compressToBase64(JSON.stringify(data))}`

test('imports pure and mixed SudokuPad Ten Lines sources', async () => {
  const pure = await detectPuzzle(fixture.pure.code)
  assert.equal(pure.title, 'Some Ten Lines')
  assert.deepEqual(pure.grid, { size: 6, boxRows: 2, boxColumns: 3 })
  assert.equal(pure.sizedRules?.length, 6)
  assert.ok(pure.sizedRules?.every(rule => rule.type === 'ten-line' && rule.color === '#808080ff'))
  assert.equal(pure.authoredSolution, '462351315264124536653142541623236415')

  const mixed = await detectPuzzle(fixture.mixed.code)
  assert.deepEqual(mixed.sizedRules, [
    { type: 'ten-line', cells: [30, 25, 20, 15, 10, 5], color: '#808080' },
    { type: 'xv', ten: { pairs: [], negative: true } },
    { type: 'kropki', ratioTwo: { pairs: [[12, 13], [13, 14], [16, 17], [1, 7], [2, 3]] } },
  ])
  assert.equal(mixed.authoredSolution, '562143431625124536653412245361316254')
})

test('rejects a repeated Ten Line cell and a V without a matching rule', async () => {
  const loop = decodeSudokuPadEnvelope(fixture.pure.code) as { lines: { wayPoints: number[][] }[] }
  loop.lines[2].wayPoints.push(loop.lines[2].wayPoints[0])
  await assert.rejects(detectPuzzle(encode(loop)), /incomplete or invalid lines/)

  const v = decodeSudokuPadEnvelope(fixture.mixed.code) as { overlays: unknown[] }
  v.overlays.push({ center: [.5, 1], width: .2, height: .2, rounded: true, text: 'V' })
  await assert.rejects(detectPuzzle(encode(v)), /a V without a matching rule/)
})

test('imports the published SudokuPad Ten-Oh F-Puzzles puzzle', async () => {
  const puzzle = await detectPuzzle(fixture.tenOh.url)
  assert.equal(puzzle.title, 'Ten-Oh')
  assert.equal(puzzle.sizedAuthor, 'Qodec')
  assert.equal(puzzle.grid.size, 9)
  const tenLines = puzzle.sizedRules?.filter(rule => rule.type === 'ten-line')
  assert.equal(tenLines?.length, 30)
  assert.deepEqual(tenLines?.[0], { type: 'ten-line', cells: [54, 63, 72, 73], color: '#bbbbbb' })
  assert.equal(puzzle.authoredSolution, '672548913489213675531697482294175368718364529356829741965481237147932856823756194')
})

