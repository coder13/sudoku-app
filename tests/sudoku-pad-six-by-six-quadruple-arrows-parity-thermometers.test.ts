import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import lzString from 'lz-string'
import worker from '../cloudflare/pages/_worker.js'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { restoreSizedRuleGame } from '../src/sudoku/sized-rule-game.ts'

const fixture = readFileSync(new URL('./fixtures/sudokupad-6x6-quadruple-arrows-parity-thermometers.scl', import.meta.url), 'utf8').trim()
const solution = '253416461235632154145623316542524361'
const expectedRules = [
  { type: 'parity-line', cells: [8, 14, 20] },
  { type: 'parity-line', cells: [34, 35] },
  { type: 'thermometer', cells: [9, 10, 11, 5] },
  { type: 'arrow', circle: 24, cells: [25, 31] },
  { type: 'arrow', circle: 27, cells: [22, 23] },
  { type: 'quadruple', topLeft: 8, digits: [1, 1, 2, 2] },
  { type: 'quadruple', topLeft: 20, digits: [5, 5, 6, 6] },
]

function assertPublishedPuzzle(imported: Awaited<ReturnType<typeof detectPuzzle>>) {
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, 'Double, Double, Toil and Trouble')
  assert.equal(imported.sizedAuthor, 'Gincal')
  assert.equal(imported.givens, '0'.repeat(36))
  assert.deepEqual(imported.grid, { size: 6, boxRows: 2, boxColumns: 3 })
  assert.deepEqual(imported.sizedRules, expectedRules)
  assert.equal(imported.authoredSolution, solution)
  assert.ok(imported.grid && imported.sizedRules && imported.authoredSolution)
  assert.ok(restoreSizedRuleGame({
    rules: imported.sizedRules,
    solution: imported.authoredSolution,
    author: imported.sizedAuthor,
  }, imported.grid, imported.givens), 'the published completion satisfies every imported rule')
}

test('imports the published 6×6 Quadruple, Arrow, Thermometer, and Parity Line puzzle', async () => {
  const imported = await detectPuzzle(fixture)
  assertPublishedPuzzle(imported)
})

test('imports the published 6×6 puzzle from its SudokuPad URL', async ({ mock }) => {
  const requests: string[] = []
  mock.method(globalThis, 'fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    requests.push(url)
    if (url === 'https://sudokupad.app/api/puzzle/xurpsi8h5e') return new Response(fixture)
    return worker.fetch(new Request(new URL(url, 'https://sudoku.example'), init), {}, {})
  })

  const imported = await detectPuzzle('https://sudokupad.app/xurpsi8h5e')
  assertPublishedPuzzle(imported)
  assert.deepEqual(requests, [
    '/api/v1/import/sudokupad/xurpsi8h5e',
    'https://sudokupad.app/api/puzzle/xurpsi8h5e',
  ])
})

test('rejects the export when the published Quadruple rule omits its repeated-digit condition', async () => {
  const source = JSON.parse(lzString.decompressFromBase64(fixture.slice(3))!) as {
    metadata: { rules: string }
  }
  source.metadata.rules = source.metadata.rules.replace(
    ' If a digit appears in a circle more than once, it appears in the surrounding cells more than once.',
    '',
  )
  const altered = `scl${lzString.compressToBase64(JSON.stringify(source))}`
  await assert.rejects(detectPuzzle(altered))
})
