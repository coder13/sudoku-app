import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import lzString from 'lz-string'
import { conflictsOf } from '../src/sudoku/game.ts'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import worker from '../cloudflare/pages/_worker.js'
import { decodeSudokuPadPayload } from '../src/sudoku/sized-sudoku-pad.ts'

const source = JSON.parse(readFileSync(new URL('./fixtures/sudoku-pad-nine-by-nine-kropki-award.json', import.meta.url), 'utf8')) as {
  sudokuPadSource: string
  puzzleSource: string
  title: string
  author: string
  code: string
}

const solution = '158963724342157689976248153584796231239815476617324895893671542421589367765432918'

const expectedRules = [{
  type: 'kropki',
  consecutive: { pairs: [[73, 74], [70, 71], [71, 80], [60, 61], [43, 44], [44, 53], [32, 41], [16, 17]] },
  ratioTwo: { pairs: [[10, 11], [11, 12], [21, 22], [22, 23], [24, 33], [33, 42], [50, 51], [49, 50], [48, 57], [56, 57], [64, 65], [63, 64], [54, 63]] },
}]

function assertImported(imported: Awaited<ReturnType<typeof detectPuzzle>>) {
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, source.title)
  assert.equal(imported.sizedAuthor, source.author)
  assert.equal(imported.givens, '0'.repeat(81))
  assert.deepEqual(imported.variant?.puzzle.rules, expectedRules)
  assert.equal(imported.authoredSolution, solution)
  assert.ok(imported.variant)
  assert.equal(conflictsOf(solution, imported.variant.puzzle).size, 0)
}

test('imports the published 9×9 SudokuPad Kropki puzzle with white and black dots', async () => {
  assert.match(source.sudokuPadSource, /sudokupad\.app\/26wrz3nd8t/)
  assert.match(source.puzzleSource, /logic-masters\.de.*000TRL/)
  assertImported(await detectPuzzle(source.code))
})

test('imports the published Kropki puzzle URL through the Worker', async ({ mock }) => {
  const requests: string[] = []
  mock.method(globalThis, 'fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    requests.push(url)
    if (url === '/api/v1/import/sudokupad/26wrz3nd8t') return Response.json({ code: source.code })
    return worker.fetch(new Request(new URL(url, 'https://sudoku.example'), init), {}, {})
  })

  assertImported(await detectPuzzle(source.sudokuPadSource))
  assert.deepEqual(requests, ['/api/v1/import/sudokupad/26wrz3nd8t'])
})

test('rejects the published export when its black-dot rule is missing', async () => {
  const payload = decodeSudokuPadPayload(source.code) as {
    metadata: { rules: string }
  }
  payload.metadata.rules = payload.metadata.rules.replace(
    'If two adjacent cells are separated by a black dot, one value must be exactly double the other.',
    '',
  )
  const alteredCode = 'scl' + lzString.compressToBase64(JSON.stringify(payload))
  await assert.rejects(detectPuzzle(alteredCode))
})

