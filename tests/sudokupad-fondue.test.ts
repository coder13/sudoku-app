import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import lzString from 'lz-string'
import worker from '../cloudflare/pages/_worker.js'
import type { VariantRule } from '../src/sudoku/engine.ts'
import { conflictsOf } from '../src/sudoku/game.ts'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { isPlayablePuzzle } from '../src/sudoku/variants.ts'

const code = readFileSync(new URL('./fixtures/sudokupad-fondue.fpuz', import.meta.url), 'utf8').trim()
const link = 'https://sudokupad.app/6rmlyf765l'
const sourceUrl = 'https://sudokupad.app/api/puzzle/6rmlyf765l'
const cellIndex = (cell: string) => {
  const match = /^R([1-9])C([1-9])$/.exec(cell)
  assert.ok(match, `Unexpected F-Puzzles cell: ${cell}`)
  return (Number(match[1]) - 1) * 9 + Number(match[2]) - 1
}

test('imports published Fondue with its arrows, Killer cages, Kropki dots, and solution', async ({ mock }) => {
  const puzzle = JSON.parse(lzString.decompressFromBase64(decodeURIComponent(code.slice(4)))!) as {
    size: number
    title: string
    author: string
    ruleset: string
    solution: string[]
    grid: Array<Array<{ given?: boolean }>>
    arrow: Array<{ cells: string[]; lines: string[][] }>
    killercage: Array<{ cells: string[]; value: string }>
    difference: Array<{ cells: string[] }>
    ratio: Array<{ cells: string[] }>
  }
  assert.equal(puzzle.size, 9)
  assert.equal(puzzle.title, 'Fondue')
  assert.equal(puzzle.author, 'Florian Wortmann')
  assert.equal(puzzle.ruleset,
    `Normal Sudoku rules.

Digits along an arrow sum to the digit in that arrow's circle and can include repeats if allowed by the other rules.

Digits in cages sum to the small number in the top left corner of the cage.

Cells connected by a white dot contain consecutive digits. Cells connected by a black dot contain digits in a 1:2 ratio. Not all possible dots are given.`)
  assert.ok(puzzle.grid.flat().every(cell => cell.given !== true))
  assert.equal(puzzle.arrow.length, 8)
  assert.equal(puzzle.killercage.length, 2)
  assert.equal(puzzle.difference.length, 7)
  assert.equal(puzzle.ratio.length, 1)

  const expectedArrows: VariantRule[] = puzzle.arrow.flatMap(arrow => {
    const circle = cellIndex(arrow.cells[0])
    return arrow.lines.map(line => {
      assert.equal(line[0], arrow.cells[0], 'the source path starts at its arrow circle')
      return { type: 'arrow' as const, circle, cells: line.slice(1).map(cellIndex) }
    })
  })
  const expectedKropki: VariantRule = {
    type: 'kropki',
    consecutive: { pairs: puzzle.difference.map(clue => clue.cells.map(cellIndex)) },
    ratioTwo: { pairs: puzzle.ratio.map(clue => clue.cells.map(cellIndex)) },
  }
  const expectedCages: VariantRule = {
    type: 'killer-cages',
    cages: puzzle.killercage.map(cage => ({ cells: cage.cells.map(cellIndex), sum: Number(cage.value) })),
  }
  const expectedRules = [...expectedArrows, expectedKropki, expectedCages]
  const solution = puzzle.solution.join('')

  const direct = await detectPuzzle(code)
  assert.equal(direct.format, 'f-puzzles')
  assert.equal(direct.title, puzzle.title)
  assert.equal(direct.sizedAuthor, puzzle.author)
  assert.equal(direct.givens, '0'.repeat(81))
  assert.equal(direct.authoredSolution, solution)
  assert.deepEqual(direct.variant?.puzzle.rules, expectedRules)
  assert.ok(direct.variant && isPlayablePuzzle(direct.variant.id, direct.variant.puzzle))
  assert.equal(conflictsOf(solution, direct.variant!.puzzle).size, 0,
    'the published completion satisfies every imported rule')

  const requests: string[] = []
  mock.method(globalThis, 'fetch', async (input: string | URL | Request, options?: RequestInit) => {
    const url = String(input)
    requests.push(url)
    if (url === '/api/v1/import/sudokupad/6rmlyf765l') {
      return worker.fetch(new Request(new URL(url, 'https://sudoku.example'), options), {}, {})
    }
    if (url === sourceUrl) return new Response(code)
    return new Response('Not found.', { status: 404 })
  })
  const linked = await detectPuzzle(link)
  assert.equal(linked.format, 'SudokuPad')
  assert.deepEqual(linked.variant?.puzzle.rules, expectedRules)
  assert.equal(linked.authoredSolution, solution)
  assert.deepEqual(requests, [
    '/api/v1/import/sudokupad/6rmlyf765l',
    sourceUrl,
  ])

  const missingWhiteDotRule = {
    ...puzzle,
    ruleset: puzzle.ruleset.replace('Cells connected by a white dot contain consecutive digits. ', ''),
  }
  assert.notEqual(missingWhiteDotRule.ruleset, puzzle.ruleset)
  await assert.rejects(
    detectPuzzle(`fpuz${lzString.compressToBase64(JSON.stringify(missingWhiteDotRule))}`),
    /Kropki dots that do not match its ruleset/,
  )
})
