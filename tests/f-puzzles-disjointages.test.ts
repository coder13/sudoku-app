import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import lzString from 'lz-string'
import worker from '../cloudflare/pages/_worker.js'
import { conflictsOf } from '../src/sudoku/game.ts'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { isPlayablePuzzle } from '../src/sudoku/variants.ts'

const code = readFileSync(new URL('./fixtures/sudokupad-disjointages.fpuz', import.meta.url), 'utf8').trim()
const link = 'https://sudokupad.app/fr428k48l7'
const sourceUrl = 'https://sudokupad.app/api/puzzle/fr428k48l7'
const cellIndex = (cell: string) => {
  const match = /^R([1-9])C([1-9])$/.exec(cell)
  assert.ok(match, `Unexpected F-Puzzles cell: ${cell}`)
  return (Number(match[1]) - 1) * 9 + Number(match[2]) - 1
}

test('imports published Disjointages with its cages and Kropki clues', async ({ mock }) => {
  const puzzle = JSON.parse(lzString.decompressFromBase64(decodeURIComponent(code.slice(4)))!) as {
    size: number; title: string; author: string; ruleset: string; solution: number[]; grid: Array<Array<{ given?: boolean }>>
    disjointgroups: boolean; killercage: Array<{ cells: string[]; value: string }>
    difference: Array<{ cells: string[] }>; ratio: Array<{ cells: string[] }>
  }
  assert.equal(puzzle.size, 9)
  assert.equal(puzzle.title, 'Disjointages')
  assert.equal(puzzle.author, 'Meggen033')
  assert.ok(puzzle.grid.flat().every(cell => cell.given !== true))
  assert.match(puzzle.ruleset, /Disjoint Set: Cells in the same relative position in different boxes cannot contain the same digits\./)
  assert.match(puzzle.ruleset, /Digits in a cage do not repeat and sum to the clue in the top left\./)
  assert.equal(puzzle.disjointgroups, true)
  assert.equal(puzzle.killercage.length, 11)
  assert.equal(puzzle.difference.length, 7)
  assert.equal(puzzle.ratio.length, 2)

  const disjointGroups = Array.from({ length: 9 }, (_, position) => ({
    type: 'extra-house',
    cells: Array.from({ length: 9 }, (_, box) =>
      (Math.floor(box / 3) * 3 + Math.floor(position / 3)) * 9 + box % 3 * 3 + position % 3),
  }))
  const dots = {
    type: 'kropki',
    consecutive: { pairs: puzzle.difference.map(clue => clue.cells.map(cellIndex)) },
    ratioTwo: { pairs: puzzle.ratio.map(clue => clue.cells.map(cellIndex)) },
  }
  const cages = {
    type: 'killer-cages',
    cages: puzzle.killercage.map(cage => ({ cells: cage.cells.map(cellIndex), sum: Number(cage.value) })),
  }
  const expectedRules = [...disjointGroups, dots, cages]
  const direct = await detectPuzzle(code)
  assert.equal(direct.format, 'f-puzzles')
  assert.equal(direct.title, puzzle.title)
  assert.equal(direct.sizedAuthor, puzzle.author)
  assert.equal(direct.givens, '0'.repeat(81))
  assert.deepEqual(direct.variant?.puzzle.rules, expectedRules)
  assert.equal(direct.authoredSolution, puzzle.solution.map(String).join(''))
  assert.ok(direct.variant && isPlayablePuzzle(direct.variant.id, direct.variant.puzzle))
  assert.equal(conflictsOf(direct.authoredSolution!, direct.variant!.puzzle).size, 0,
    'the published completion satisfies every imported rule')

  const requests: string[] = []
  mock.method(globalThis, 'fetch', async (input: string | URL | Request, options?: RequestInit) => {
    const url = String(input)
    requests.push(url)
    if (url === '/api/v1/import/sudokupad/fr428k48l7') {
      return worker.fetch(new Request(new URL(url, 'https://sudoku.example'), options), {}, {})
    }
    if (url === sourceUrl) return new Response(code)
    return new Response('Not found.', { status: 404 })
  })
  const linked = await detectPuzzle(link)
  assert.deepEqual({ givens: linked.givens, variant: linked.variant, authoredSolution: linked.authoredSolution },
    { givens: direct.givens, variant: direct.variant, authoredSolution: direct.authoredSolution })
  assert.deepEqual(requests, ['/api/v1/import/sudokupad/fr428k48l7', sourceUrl])

  const missingDisjointFlag = { ...puzzle, disjointgroups: false }
  const invalidCode = lzString.compressToBase64(JSON.stringify(missingDisjointFlag))
  await assert.rejects(detectPuzzle(invalidCode), /rules that do not match its clues/)
})
