import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import lzString from 'lz-string'
import { conflictsOf } from '../src/sudoku/game.ts'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { isPlayablePuzzle } from '../src/sudoku/variants.ts'

const sourceUrl = 'https://sudokupad.app/uazbkfjb2w'
const sourceCode = readFileSync(new URL('./fixtures/sudokupad-mounting-pressure.fpuz', import.meta.url), 'utf8').trim()
const compressed = decodeURIComponent(sourceCode.slice(4))
const puzzle = JSON.parse(lzString.decompressFromBase64(compressed)!) as {
  size: number
  title: string
  author: string
  ruleset: string
  grid: Array<Array<{ given?: boolean; value?: string | number }>>
  betweenline: Array<{ lines: string[][] }>
  solution: number[]
}

const betweenPaths = [
  [27, 19, 20, 10, 11, 3],
  [5, 15, 16, 24, 25, 35],
  [62, 52, 51, 42, 32],
  [54, 46, 37, 38, 30],
  [4, 13, 22, 32],
  [5, 14, 23],
  [62, 61, 69, 77],
  [54, 55, 65, 75],
]
const expectedRules = betweenPaths.map(cells => ({ type: 'between', cells }))
const solution = puzzle.solution.join('')
const givens = puzzle.grid.flatMap(row => row.map(cell => cell.given ? String(cell.value) : '0')).join('')

test('published F-Puzzles Between Lines imports through every link form', async ({ mock }) => {
  assert.equal(puzzle.size, 9)
  assert.equal(puzzle.title, 'Mounting Pressure')
  assert.equal(puzzle.author, 'Blashyrkh')
  assert.equal(puzzle.betweenline.length, betweenPaths.length)
  assert.equal(solution.length, 81)

  const routes = [
    [JSON.stringify(puzzle), 'f-puzzles'],
    [compressed, 'f-puzzles'],
    [sourceCode, 'f-puzzles'],
    [`https://f-puzzles.com/?load=${encodeURIComponent(compressed)}`, 'f-puzzles'],
    [`https://sudokupad.app/fpuz${encodeURIComponent(compressed)}`, 'SudokuPad'],
  ] as const
  for (const [input, format] of routes) {
    const imported = await detectPuzzle(input)
    assert.equal(imported.format, format)
    assert.equal(imported.title, puzzle.title)
    assert.equal(imported.sizedAuthor, puzzle.author)
    assert.equal(imported.givens, givens)
    assert.equal(imported.authoredSolution, solution)
    assert.deepEqual(imported.variant?.puzzle.rules, expectedRules)
    assert.ok(imported.variant && isPlayablePuzzle(imported.variant.id, imported.variant.puzzle))
    assert.equal(conflictsOf(solution, imported.variant!.puzzle).size, 0)
  }

  mock.method(globalThis, 'fetch', async (path: string) => {
    assert.equal(path, '/api/v1/import/sudokupad/uazbkfjb2w')
    return Response.json({ code: sourceCode })
  })
  const published = await detectPuzzle(sourceUrl)
  assert.equal(published.format, 'SudokuPad')
  assert.equal(published.givens, givens)
  assert.deepEqual(published.variant?.puzzle.rules, expectedRules)
  assert.equal(conflictsOf(solution, published.variant!.puzzle).size, 0)
})

test('F-Puzzles Between Lines accepts published rule wording and rejects mismatches', async () => {
  const wordings = [
    'Between Lines: Digits along a grey line must be strictly between the digits in the attached circles.',
    'Between Lines: Digits along a line must have values strictly between the values in the circles on the ends of that line.',
    'Between Lines: Digits along lines must be numerically between digits in circles at either end.',
    'Between Lines: Digits on each line must have a value between the digits in the circles at both ends of the line.',
    'Between lines: Digits on a line connecting two circles must be strictly between the digits in those circles.',
    'Normal Between line rules apply.',
  ]
  for (const wording of wordings) {
    const source = { ...puzzle, ruleset: `Normal sudoku rules apply.\n\n${wording}` }
    assert.deepEqual((await detectPuzzle(JSON.stringify(source))).variant?.puzzle.rules, expectedRules, wording)
  }

  const missingRule = { ...puzzle, ruleset: 'Normal sudoku rules apply.' }
  await assert.rejects(detectPuzzle(JSON.stringify(missingRule)), /rules that do not match its clues/)

  const missingLines = { ...puzzle, betweenline: [] }
  await assert.rejects(detectPuzzle(JSON.stringify(missingLines)), /rules that do not match its clues/)

  const nonAdjacentPath = structuredClone(puzzle)
  nonAdjacentPath.betweenline[0].lines[0] = ['R4C1', 'R3C3', 'R2C2']
  await assert.rejects(detectPuzzle(JSON.stringify(nonAdjacentPath)), /invalid Between Line path/)

  const twoCellPath = structuredClone(puzzle)
  twoCellPath.betweenline[0].lines[0] = ['R4C1', 'R3C2']
  await assert.rejects(detectPuzzle(JSON.stringify(twoCellPath)), /invalid Between Line path/)

  const unsupportedStyling = structuredClone(puzzle) as typeof puzzle & { betweenline: Array<{ lines: string[][]; color: string }> }
  unsupportedStyling.betweenline[0].color = '#999999'
  await assert.rejects(detectPuzzle(JSON.stringify(unsupportedStyling)), /invalid Between Line clues/)
})
