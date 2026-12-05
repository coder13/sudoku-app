import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import lzString from 'lz-string'
import worker from '../cloudflare/pages/_worker.js'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { restoreSizedRuleGame } from '../src/sudoku/sized-rule-game.ts'

const fixture = JSON.parse(readFileSync(
  new URL('./fixtures/sudokupad-mini-kropki.json', import.meta.url), 'utf8',
)) as {
  sudokuPadSource: string
  title: string
  author: string
  code: string
}

const solution = '3412124321344321'
const expectedRules = [{
  type: 'kropki',
  consecutive: { pairs: [[15, 14], [14, 13], [6, 10]] },
  ratioTwo: { pairs: [[12, 8], [8, 9], [6, 5]] },
}]

const nativeFixture = {
  url: 'https://sudokupad.app/a6punvcs3r',
  title: 'Kropki Quadruple: Tutorial (1/4)',
  author: 'BlueToast001',
  code: readFileSync(new URL('./fixtures/sudokupad-4x4-kropki.scl', import.meta.url), 'utf8').trim(),
}
const nativeSolution = '4213312424311342'
const nativeExpectedRules = [{
  type: 'kropki',
  consecutive: { pairs: [[0, 4], [11, 15]] },
  ratioTwo: { pairs: [[0, 1], [1, 2], [14, 15]] },
}]

function assertImported(imported: Awaited<ReturnType<typeof detectPuzzle>>, format: 'SudokuPad' | 'f-puzzles' = 'SudokuPad') {
  assert.equal(imported.format, format)
  assert.equal(imported.title, fixture.title)
  assert.equal(imported.sizedAuthor, fixture.author)
  assert.equal(imported.givens, '0'.repeat(16))
  assert.deepEqual(imported.grid, { size: 4, boxRows: 2, boxColumns: 2 })
  assert.deepEqual(imported.sizedRules, expectedRules)
  assert.equal(imported.authoredSolution, solution)
  assert.ok(imported.grid && imported.sizedRules && imported.authoredSolution)
  assert.ok(restoreSizedRuleGame({
    rules: imported.sizedRules,
    solution: imported.authoredSolution,
    author: imported.sizedAuthor,
  }, imported.grid, imported.givens), 'the published completion satisfies the imported Kropki clues')
}

test('imports the published Mini Kropki SudokuPad puzzle', async ({ mock }) => {
  assert.match(fixture.sudokuPadSource, /sudokupad\.app\/mt0b2jsjl8/)
  assertImported(await detectPuzzle(fixture.code), 'f-puzzles')

  const requests: string[] = []
  mock.method(globalThis, 'fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    requests.push(url)
    if (url === 'https://sudokupad.app/api/puzzle/mt0b2jsjl8') return new Response(fixture.code)
    return worker.fetch(new Request(new URL(url, 'https://sudoku.example'), init), {}, {})
  })

  assertImported(await detectPuzzle(fixture.sudokuPadSource))
  assert.deepEqual(requests, [
    '/api/v1/import/sudokupad/mt0b2jsjl8',
    'https://sudokupad.app/api/puzzle/mt0b2jsjl8',
  ])
})

test('rejects the Mini Kropki export when a declared dot rule is missing', async () => {
  const decoded = lzString.decompressFromBase64(fixture.code.slice(4))
  assert.ok(decoded)
  const puzzle = JSON.parse(decoded) as { ruleset: string; [key: string]: unknown }
  const withoutBlackDotRule = puzzle.ruleset.replace(
    'Cells separated by a black dot have a 1:2 ratio.',
    '',
  )
  assert.notEqual(withoutBlackDotRule, puzzle.ruleset)

  await assert.rejects(
    detectPuzzle(JSON.stringify({ ...puzzle, ruleset: withoutBlackDotRule })),
    /Kropki dots that do not match its ruleset/,
  )
})

test('imports the published native Mini Kropki SudokuPad export', async ({ mock }) => {
  const requests: string[] = []
  mock.method(globalThis, 'fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    requests.push(url)
    if (url === 'https://sudokupad.app/api/puzzle/a6punvcs3r') return new Response(nativeFixture.code)
    return worker.fetch(new Request(new URL(url, 'https://sudoku.example'), init), {}, {})
  })

  const pasted = await detectPuzzle(nativeFixture.code)
  const linked = await detectPuzzle(nativeFixture.url)
  for (const imported of [pasted, linked]) {
    assert.equal(imported.format, 'SudokuPad')
    assert.equal(imported.title, nativeFixture.title)
    assert.equal(imported.sizedAuthor, nativeFixture.author)
    assert.equal(imported.givens, '0'.repeat(16))
    assert.deepEqual(imported.grid, { size: 4, boxRows: 2, boxColumns: 2 })
    assert.deepEqual(imported.sizedRules, nativeExpectedRules)
    assert.equal(imported.authoredSolution, nativeSolution)
    assert.ok(imported.grid && imported.sizedRules && imported.authoredSolution)
    assert.ok(restoreSizedRuleGame({
      rules: imported.sizedRules,
      solution: imported.authoredSolution,
      author: imported.sizedAuthor,
    }, imported.grid, imported.givens), 'the published completion satisfies every Kropki dot')
  }
  assert.deepEqual(requests, [
    '/api/v1/import/sudokupad/a6punvcs3r',
    'https://sudokupad.app/api/puzzle/a6punvcs3r',
  ])
})
