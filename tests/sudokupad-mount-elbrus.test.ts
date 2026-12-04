import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { fpDecompressedPuzzle, fromFPuzzles } from '../src/sudoku/puzzle-import/f-puzzles.ts'
import { doublerMarkConflicts, makeGame, redo, setDoublerMark, undo } from '../src/sudoku/game.ts'
import { parsePuzzleExport, puzzleExportText, puzzleDefinitionForSharing } from '../src/sudoku/puzzle-sharing.ts'
import { readGame } from '../src/sudoku/storage.ts'
import { isPlayablePuzzle } from '../src/sudoku/variants.ts'
import { variantPosition } from '../src/sudoku/variant-play.ts'

const code = readFileSync(new URL('./fixtures/sudokupad-mount-elbrus.fpuz', import.meta.url), 'utf8').trim()
const solution = '135968274278134965649527183324691758781345692596782341412876539863259417957413826'

test('imports the published Mount Elbrus Killer cages and Doublers as a mixed variant', async ({ mock }) => {
  const direct = await detectPuzzle(code)
  assert.equal(direct.format, 'f-puzzles')
  assert.equal(direct.title, 'Mount Elbrus')
  assert.equal(direct.sizedAuthor, 'Qodec')
  assert.equal(direct.givens, '0'.repeat(81))
  assert.equal(direct.authoredSolution, solution)
  assert.equal(direct.variant?.id, 'mixed')
  assert.deepEqual(direct.variant?.puzzle.rules?.map(rule => rule.type), ['killer-cages', 'doublers'])
  const cages = direct.variant?.puzzle.rules?.find(rule => rule.type === 'killer-cages')
  assert.ok(cages && cages.type === 'killer-cages')
  assert.equal(cages.cages.length, 13)
  assert.equal(isPlayablePuzzle(direct.variant?.id, direct.variant?.puzzle), true)
  const nineCellCage = { type: 'killer-cages', cages: [{ cells: [0, 10, 20, 30, 40, 50, 60, 70, 80], sum: 90 }] } as const
  const highSumRules = { ...direct.variant!.puzzle, rules: [nineCellCage, { type: 'doublers' }] as const }
  assert.equal(isPlayablePuzzle('mixed', highSumRules), true)
  assert.equal(isPlayablePuzzle('mixed', { ...highSumRules, rules: [nineCellCage] }), false)

  const fetcher = mock.method(globalThis, 'fetch', async (url: string) => {
    assert.equal(url, '/api/v1/import/sudokupad/0q1l8638cy')
    return Response.json({ code })
  })
  const linked = await detectPuzzle('https://sudokupad.app/0q1l8638cy')
  assert.equal(linked.format, 'SudokuPad')
  assert.deepEqual(linked.variant?.puzzle, direct.variant?.puzzle)
  assert.equal(linked.authoredSolution, solution)
  assert.equal(fetcher.mock.callCount(), 1)
})

test('does not reinterpret F-Puzzles cage labels for other custom rulesets', () => {
  const decoded = fpDecompressedPuzzle(code.slice(4))
  assert.ok(decoded)
  const data = JSON.parse(decoded) as Record<string, unknown>
  assert.throws(() => fromFPuzzles(JSON.stringify({ ...data, title: 'Other puzzle' }), 'SudokuPad'),
    /custom rules text|unsupported success-message/)
})

test('keeps Doubler marks through undo, saved games, and shared puzzle progress', async () => {
  const imported = await detectPuzzle(code)
  assert.ok(imported.variant)
  const game = {
    ...makeGame('mount-elbrus-mark-test', 'Mount Elbrus', imported.givens, 'imported'),
    variant: { ...imported.variant, solution },
  }
  const marked = setDoublerMark(game, 3, 'doubler')
  assert.equal(marked.position.doublerMarks?.[3], '2')
  assert.equal(variantPosition(marked.variant!, marked.position).doublerMarks, marked.position.doublerMarks)
  assert.equal(undo(marked).position.doublerMarks, undefined)
  assert.equal(redo(undo(marked)).position.doublerMarks?.[3], '2')

  const restored = readGame(game.id, JSON.stringify(marked))
  assert.equal(restored?.position.doublerMarks, marked.position.doublerMarks)

  const definition = puzzleDefinitionForSharing(marked)
  assert.equal(definition.progress?.doublerMarks, marked.position.doublerMarks)
  assert.equal(definition.progress?.entries, '0'.repeat(81))
  const exported = parsePuzzleExport(puzzleExportText(marked))
  assert.equal(exported.progress?.doublerMarks, marked.position.doublerMarks)

  const invalidMarks = '2' + '0'.repeat(2) + '2' + '0'.repeat(77)
  assert.deepEqual([...doublerMarkConflicts(solution, imported.variant.puzzle, invalidMarks)], [0, 3])
  const partialRepeatedMarks = Array(81).fill('0')
  partialRepeatedMarks[0] = '2'
  partialRepeatedMarks[12] = '2'
  assert.deepEqual([...doublerMarkConflicts(solution, imported.variant.puzzle, partialRepeatedMarks.join(''))], [0, 12])
  assert.equal(doublerMarkConflicts(solution, imported.variant.puzzle, marked.position.doublerMarks).size, 0)

  const plain = makeGame('plain-mark-test', 'Classic', '0'.repeat(81), 'imported')
  assert.equal(readGame(plain.id, JSON.stringify({ ...plain,
    position: { ...plain.position, doublerMarks: '2' + '0'.repeat(80) } })), undefined)
})
