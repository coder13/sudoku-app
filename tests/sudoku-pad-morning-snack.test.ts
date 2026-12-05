import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import worker from '../cloudflare/pages/_worker.js'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { decodeSudokuPadPayload } from '../src/sudoku/sized-sudoku-pad.ts'

const sourceCode = readFileSync(new URL('./fixtures/sudokupad-morning-snack.scl', import.meta.url), 'utf8').trim()
const payload = decodeSudokuPadPayload(sourceCode) as { metadata: { solution: string } }

test('imports the published 4×4 Morning snack arrows through the SudokuPad link', async ({ mock }) => {
  const requests: string[] = []
  mock.method(globalThis, 'fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    requests.push(url)
    if (url === 'https://sudokupad.app/api/puzzle/0huzg1afm9') return new Response(sourceCode)
    return worker.fetch(new Request(new URL(url, 'https://sudoku.example'), init), {}, {})
  })

  const imported = await detectPuzzle('https://sudokupad.app/0huzg1afm9')
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, 'Morning snack')
  assert.equal(imported.sizedAuthor?.trim(), 'gUBBLOR')
  assert.deepEqual(imported.grid, { size: 4, boxRows: 2, boxColumns: 2 })
  assert.equal(imported.givens, '0'.repeat(16))
  assert.equal(imported.authoredSolution, payload.metadata.solution)
  assert.equal(imported.authoredSolutionOnly, true)
  assert.deepEqual(requests, [
    '/api/v1/import/sudokupad/0huzg1afm9',
    'https://sudokupad.app/api/puzzle/0huzg1afm9',
  ])

  const arrows = imported.sizedRules?.filter(rule => rule.type === 'arrow') ?? []
  assert.deepEqual(arrows, [
    { type: 'arrow', circle: 8, cells: [5, 2] },
    { type: 'arrow', circle: 15, cells: [10, 6] },
  ])
  assert.ok(arrows.every(rule => rule.type === 'arrow' &&
    rule.cells.reduce((sum, cell) => sum + Number(payload.metadata.solution[cell]), 0) ===
      Number(payload.metadata.solution[rule.circle])))
})
