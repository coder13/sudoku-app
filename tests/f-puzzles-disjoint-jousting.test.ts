import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import lzString from 'lz-string'
import worker from '../cloudflare/pages/_worker.js'
import { conflictsOf } from '../src/sudoku/game.ts'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { isPlayablePuzzle } from '../src/sudoku/variants.ts'

const code = readFileSync(new URL('./fixtures/sudokupad-disjoint-jousting.fpuz', import.meta.url), 'utf8').trim()
const link = 'https://sudokupad.app/rz2fn0mrei'
const sourceUrl = 'https://sudokupad.app/api/puzzle/rz2fn0mrei'

test('imports published Disjoint Jousting with all of its rule clues', async ({ mock }) => {
  const puzzle = JSON.parse(lzString.decompressFromBase64(decodeURIComponent(code.slice(4)))!) as {
    size: number; title: string; author: string; ruleset: string; solution: number[]
    disjointgroups: boolean; arrow: unknown[]; odd: unknown[]
    littlekillersum: unknown[]; killercage: unknown[]
  }
  assert.equal(puzzle.size, 9)
  assert.equal(puzzle.title, 'Disjoint Jousting')
  assert.equal(puzzle.author, 'Meggen033')
  assert.equal(puzzle.disjointgroups, true)
  assert.equal(puzzle.arrow.length, 3)
  assert.equal(puzzle.odd.length, 1)
  assert.equal(puzzle.littlekillersum.length, 4)
  assert.equal(puzzle.killercage.length, 3)

  const direct = await detectPuzzle(code)
  const rules = direct.variant?.puzzle.rules ?? []
  const ruleCounts = rules.reduce<Record<string, number>>((counts, rule) => {
    counts[rule.type] = (counts[rule.type] ?? 0) + 1
    return counts
  }, {})
  assert.equal(direct.format, 'f-puzzles')
  assert.equal(direct.title, puzzle.title)
  assert.equal(direct.sizedAuthor, puzzle.author)
  assert.deepEqual(ruleCounts, {
    'extra-house': 9,
    arrow: 3,
    parity: 1,
    'little-killer': 4,
    'killer-cages': 1,
  })
  assert.equal(direct.authoredSolution, puzzle.solution.map(String).join(''))
  assert.ok(direct.variant && isPlayablePuzzle(direct.variant.id, direct.variant.puzzle))
  assert.equal(conflictsOf(direct.authoredSolution!, direct.variant!.puzzle).size, 0,
    'the published completion satisfies every imported rule')

  const requests: string[] = []
  mock.method(globalThis, 'fetch', async (input: string | URL | Request, options?: RequestInit) => {
    const url = String(input)
    requests.push(url)
    if (url === '/api/v1/import/sudokupad/rz2fn0mrei') {
      return worker.fetch(new Request(new URL(url, 'https://sudoku.example'), options), {}, {})
    }
    if (url === sourceUrl) return new Response(code)
    return new Response('Not found.', { status: 404 })
  })
  const linked = await detectPuzzle(link)
  assert.deepEqual({ givens: linked.givens, variant: linked.variant, authoredSolution: linked.authoredSolution },
    { givens: direct.givens, variant: direct.variant, authoredSolution: direct.authoredSolution })
  assert.deepEqual(requests, ['/api/v1/import/sudokupad/rz2fn0mrei', sourceUrl])

  const unsupportedLittleKillerRule = {
    ...puzzle,
    ruleset: puzzle.ruleset.replace(
      'must sum to the number listed.',
      'must multiply to the number listed.',
    ),
  }
  const invalidCode = lzString.compressToBase64(JSON.stringify(unsupportedLittleKillerRule))
  await assert.rejects(detectPuzzle(invalidCode), /contains custom rules text/)
})
