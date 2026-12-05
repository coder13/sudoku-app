import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import lzString from 'lz-string'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { decodeSudokuPadPayload } from '../src/sudoku/sized-sudoku-pad.ts'

const sourceCode = readFileSync(new URL('./fixtures/sudokupad-german-whisper-arrow.scl', import.meta.url), 'utf8').trim()
const payload = decodeSudokuPadPayload(sourceCode) as { metadata: { solution: string; rules: string } }

function encode(data: unknown) {
  return 'scl' + lzString.compressToBase64(JSON.stringify(data))
}

test('imports the published three-cell German Whisper Arrow through the SudokuPad link', async ({ mock }) => {
  mock.method(globalThis, 'fetch', async (path: string) => {
    assert.equal(path, '/api/v1/import/sudokupad/moofxmkgtt')
    return Response.json({ code: sourceCode })
  })

  const imported = await detectPuzzle('https://sudokupad.app/moofxmkgtt')
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, 'German Whisper Arrow')
  assert.equal(imported.sizedAuthor?.trim(), 'Md88keys')
  assert.equal(imported.givens, '0'.repeat(80) + '3')

  const rules = imported.variant?.puzzle.rules
  assert.ok(rules)
  const arrow = rules.find(rule => rule.type === 'pill-arrow')
  const whisper = rules.find(rule => rule.type === 'whispers')
  assert.ok(arrow && arrow.type === 'pill-arrow')
  assert.ok(whisper && whisper.type === 'whispers')
  assert.deepEqual(arrow.pill, [24, 25, 26])
  assert.equal(arrow.fromTens, true)
  assert.deepEqual(whisper.cells, arrow.cells)
  assert.equal(whisper.minDifference, 5)

  const solution = payload.metadata.solution
  assert.equal(arrow.cells.reduce((sum, cell) => sum + Number(solution[cell]), 0),
    Number(arrow.pill.map(cell => solution[cell]).join('')))
  assert.ok(whisper.cells.every((cell, index) => index === 0 ||
    Math.abs(Number(solution[cell]) - Number(solution[whisper.cells[index - 1]])) >= whisper.minDifference))

  const missingOvalNote = structuredClone(decodeSudokuPadPayload(sourceCode)) as typeof payload
  missingOvalNote.metadata.rules = missingOvalNote.metadata.rules.replace(
    'Note: Digits in the oval are not on the arrow, and do not have to follow German Whisper rules.', '')
  await assert.rejects(detectPuzzle(encode(missingOvalNote)), /incomplete German Whisper Arrow rules/)
})
