import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import worker from '../cloudflare/pages/_worker.js'
import { enter } from '../src/sudoku/game.ts'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { fpDecompressedPuzzle, fromFPuzzles } from '../src/sudoku/puzzle-import/f-puzzles.ts'
import { prepareImportedPuzzle } from '../src/sudoku/puzzle-preview.ts'
import { parsePuzzleExport, puzzleExportText } from '../src/sudoku/puzzle-sharing.ts'
import { readGame } from '../src/sudoku/storage.ts'
import { isPlayablePuzzle } from '../src/sudoku/variants.ts'
import { useWasmWorker } from './helpers/wasm-worker.ts'

const code = readFileSync(new URL('./fixtures/sudokupad-copycat.fpuz', import.meta.url), 'utf8').trim()
const solution = '276941358495238167138765249329486571547312986861597432983174625654829713712653894'
const palindrome = [72, 63, 64, 56, 47, 37, 28, 20, 12, 4, 5, 6, 7, 16, 17]
const zipper = [30, 21, 22, 23, 15, 24, 33, 43, 52, 60, 69, 77, 67, 57, 65]
const expectedRules = [
  { type: 'zipper', cells: zipper },
  { type: 'palindrome', cells: palindrome },
  { type: 'copycat', lines: [palindrome, zipper] },
  { type: 'kropki', consecutive: { pairs: [[40, 41]] }, ratioTwo: { pairs: [[13, 22], [25, 24]] } },
]

useWasmWorker()

function assertCopycatSolution(imported: Awaited<ReturnType<typeof detectPuzzle>>) {
  assert.equal(imported.title, 'Copycat')
  assert.equal(imported.sizedAuthor, 'Phistomefel')
  assert.equal(imported.givens, '0'.repeat(81))
  assert.equal(imported.authoredSolution, solution)
  assert.deepEqual(imported.variant?.puzzle.rules, expectedRules)
  assert.ok(imported.variant)
  const counts = (path: readonly number[]) => Array.from({ length: 10 }, (_, digit) =>
    path.filter(cell => Number(solution[cell]) === digit).length)
  assert.deepEqual(counts(palindrome), counts(zipper))
  assert.equal(isPlayablePuzzle(imported.variant.id, imported.variant.puzzle), true)
}

test('imports Copycat from F-Puzzles code and validates its authored completion in Preview', async () => {
  const data = fpDecompressedPuzzle(code.slice(4))
  assert.ok(data)
  assertCopycatSolution(await detectPuzzle(code))
  assertCopycatSolution(await detectPuzzle(data))

  const preview = await prepareImportedPuzzle(code, [], { deferRating: true })
  assert.deepEqual(preview.game.variant?.puzzle.rules, expectedRules)
  assert.equal(preview.game.variant?.solution, solution)

  const played = enter(preview.game, [0], 'value', 2)
  const restored = readGame(played.id, JSON.stringify(played))
  assert.ok(restored)
  assert.deepEqual(restored.variant, played.variant)
  assert.deepEqual(parsePuzzleExport(puzzleExportText(played)).variant, {
    id: 'mixed',
    puzzle: preview.game.variant?.puzzle,
  })
})

test('imports the published Copycat link through the Worker', async ({ mock }) => {
  const requests: string[] = []
  mock.method(globalThis, 'fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    requests.push(url)
    if (url === 'https://sudokupad.app/api/puzzle/myxmj3f1g9') return new Response(code)
    return worker.fetch(new Request(new URL(url, 'https://sudoku.example'), init), {}, {})
  })

  assertCopycatSolution(await detectPuzzle('https://sudokupad.app/myxmj3f1g9'))
  assert.deepEqual(requests, [
    '/api/v1/import/sudokupad/myxmj3f1g9',
    'https://sudokupad.app/api/puzzle/myxmj3f1g9',
  ])
})

test('rejects Copycat rules or artwork that do not match the clues', () => {
  const data = JSON.parse(fpDecompressedPuzzle(code.slice(4))!) as Record<string, any>
  const changedCopycatText = structuredClone(data)
  changedCopycatText.ruleset = changedCopycatText.ruleset.replace('Copycat:', 'Same Multiset:')
  assert.throws(() => fromFPuzzles(JSON.stringify(changedCopycatText), 'f-puzzles'), /custom rules text/)

  const missingZipperSegment = structuredClone(data)
  missingZipperSegment.line.shift()
  assert.throws(() => fromFPuzzles(JSON.stringify(missingZipperSegment), 'f-puzzles'), /Zipper/)
})

test('rejects malformed Copycat paths from playable puzzle data', async () => {
  const imported = await detectPuzzle(code)
  assert.ok(imported.variant)
  const copycat = imported.variant.puzzle.rules?.find(rule => rule.type === 'copycat')
  assert.ok(copycat && copycat.type === 'copycat')
  assert.equal(isPlayablePuzzle('mixed', {
    ...imported.variant.puzzle,
    rules: [{ ...copycat, lines: [copycat.lines[0], copycat.lines[1].slice(1)] }],
  }), false)
})
