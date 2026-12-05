import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import lzString from 'lz-string'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { restoreSizedRuleGame } from '../src/sudoku/sized-rule-game.ts'

const fixture = readFileSync(new URL('./fixtures/sudokupad-simon.scl', import.meta.url), 'utf8').trim()
const code = fixture.slice(4)
const puzzle = JSON.parse(lzString.decompressFromBase64(code)!) as {
  title: string
  author: string
  ruleset: string
  line: Array<{ lines: string[][]; outlineC: string; width: number }>
  solution: string[]
}
const expectedRules = [
  { type: 'kropki', consecutive: { pairs: [[20, 14]] }, ratioTwo: { pairs: [[15, 21]] } },
  { type: 'whispers', cells: [12, 13, 8, 2], minDifference: 3 },
  { type: 'whispers', cells: [2, 1, 6, 12], minDifference: 3 },
  { type: 'entropic', cells: [18, 24, 31, 32], groups: [[1, 2], [3, 4], [5, 6]] },
  { type: 'entropic', cells: [18, 19, 26, 32], groups: [[1, 2], [3, 4], [5, 6]] },
  { type: 'parity-line', cells: [3, 9, 16, 17] },
  { type: 'parity-line', cells: [3, 4, 11, 17] },
  { type: 'region-sum', cells: [27, 33, 34, 29, 23, 22], segments: [[23, 22, 27, 33, 34, 29, 23]] },
]

test('imports published Simon with each declared line rule and Kropki dots', async () => {
  assert.equal(puzzle.title, 'Simon')
  assert.equal(puzzle.author, 'pieguy')
  assert.match(puzzle.ruleset, /^Place the digits 1 through 6 once in each row, column, and 2x3 box\./)
  assert.deepEqual(JSON.parse(lzString.decompressFromBase64(code)!), puzzle)

  const inputs = [
    [JSON.stringify(puzzle), 'f-puzzles'],
    [code, 'f-puzzles'],
    [`https://f-puzzles.com/?load=${encodeURIComponent(code)}`, 'f-puzzles'],
    [`https://sudokupad.app/fpuz${encodeURIComponent(code)}`, 'SudokuPad'],
  ] as const
  for (const [input, format] of inputs) {
    const imported = await detectPuzzle(input)
    assert.equal(imported.format, format)
    assert.equal(imported.title, 'Simon')
    assert.equal(imported.sizedAuthor, 'pieguy')
    assert.equal(imported.givens, '0'.repeat(36))
    assert.deepEqual(imported.grid, { size: 6, boxRows: 3, boxColumns: 2 })
    assert.deepEqual(imported.sizedRules, expectedRules)
    assert.equal(imported.authoredSolution, '526341631425145236264153413562352614')
    assert.ok(imported.grid && imported.sizedRules && imported.authoredSolution)
    assert.ok(restoreSizedRuleGame({
      rules: imported.sizedRules,
      solution: imported.authoredSolution,
      author: imported.sizedAuthor,
    }, imported.grid, imported.givens), 'the authored solution satisfies every imported rule')
  }
})

test('imports Simon from the published SudokuPad URL', async ({ mock }) => {
  const requests: string[] = []
  mock.method(globalThis, 'fetch', async (input: string | URL | Request) => {
    const url = String(input)
    requests.push(url)
    if (url === '/api/v1/import/sudokupad/t6j44ydzgr') return Response.json({ code: fixture })
    throw new Error(`Unexpected request: ${url}`)
  })

  const imported = await detectPuzzle('https://sudokupad.app/t6j44ydzgr')
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, 'Simon')
  assert.equal(imported.givens, '0'.repeat(36))
  assert.deepEqual(imported.grid, { size: 6, boxRows: 3, boxColumns: 2 })
  assert.deepEqual(imported.sizedRules, expectedRules)
  assert.equal(imported.authoredSolution, '526341631425145236264153413562352614')
  assert.deepEqual(requests, ['/api/v1/import/sudokupad/t6j44ydzgr'])
})

test('rejects Simon when line rules and colored paths do not match', async () => {
  const missingRule = {
    ...puzzle,
    ruleset: puzzle.ruleset.replace('Neighboring digits along the green line differ by at least 3. ', ''),
  }
  await assert.rejects(detectPuzzle(JSON.stringify(missingRule)), /colored line metadata/i)

  const missingLines = {
    ...puzzle,
    line: puzzle.line.filter(line => line.outlineC.toLowerCase() !== '#66ff66'),
  }
  await assert.rejects(detectPuzzle(JSON.stringify(missingLines)), /colored line metadata/i)

  const unknownColor = {
    ...puzzle,
    line: puzzle.line.map((line, index) => index === 0 ? { ...line, outlineC: '#123456' } : line),
  }
  await assert.rejects(detectPuzzle(JSON.stringify(unknownColor)), /unsupported line artwork/i)

  const invalidWidth = {
    ...puzzle,
    line: puzzle.line.map((line, index) => index === 0 ? { ...line, width: 0.31 } : line),
  }
  await assert.rejects(detectPuzzle(JSON.stringify(invalidWidth)), /colored line metadata/i)

  const duplicateRule = {
    ...puzzle,
    ruleset: puzzle.ruleset + ' Neighboring digits along the green line differ by at least 3.',
  }
  await assert.rejects(detectPuzzle(JSON.stringify(duplicateRule)), /repeated or invalid rules text/i)

  const invalidPath = structuredClone(puzzle)
  invalidPath.line[0].lines[0] = ['R3C1', 'R6C6']
  await assert.rejects(detectPuzzle(JSON.stringify(invalidPath)), /invalid colored line path/i)
})
