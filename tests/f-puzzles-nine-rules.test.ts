import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import lzString from 'lz-string'
import worker from '../cloudflare/pages/_worker.js'
import { enter } from '../src/sudoku/game.ts'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { prepareImportedPuzzle } from '../src/sudoku/puzzle-preview.ts'
import { parsePuzzleExport, puzzleExportText } from '../src/sudoku/puzzle-sharing.ts'
import { readGame } from '../src/sudoku/storage.ts'
import { useWasmWorker } from './helpers/wasm-worker.ts'

type Fixture = {
  publishedUrl: string
  code: string
  solution: string
}

const fixture = JSON.parse(readFileSync(new URL('./fixtures/f-puzzles-nine-rules.json', import.meta.url), 'utf8')) as Fixture
const source = JSON.parse(lzString.decompressFromBase64(fixture.code.slice(4))!) as Record<string, unknown>
const expectedSolution = '827936541391584267546172389915268473432719658768453192283695714679341825154827936'

useWasmWorker()

function assertNineRulesPuzzle(imported: Awaited<ReturnType<typeof detectPuzzle>>, format: 'f-puzzles' | 'SudokuPad') {
  assert.equal(imported.format, format)
  assert.equal(imported.title, '9 Rules')
  assert.equal(imported.sizedAuthor, 'alarark50')
  assert.equal(imported.givens, '0'.repeat(66) + '3' + '0'.repeat(14))
  assert.equal(imported.authoredSolution, expectedSolution)

  const rules = imported.variant?.puzzle.rules ?? []
  assert.deepEqual(rules.filter(rule => rule.type === 'whispers').map(rule => ({ cells: rule.cells, minDifference: rule.minDifference })), [
    { cells: [0, 1, 2, 11, 20], minDifference: 5 },
    { cells: [9, 10, 19], minDifference: 5 },
    { cells: [4, 13, 14], minDifference: 4 },
    { cells: [3, 12, 21, 22, 23], minDifference: 4 },
  ])
  assert.deepEqual(rules.filter(rule => rule.type === 'same-parity-line').map(rule => rule.cells), [[61, 52, 43, 34]])
  assert.deepEqual(rules.filter(rule => rule.type === 'minimum').map(rule => rule.cells), [[61, 76]])
  assert.deepEqual(rules.filter(rule => rule.type === 'maximum').map(rule => rule.cells), [[44]])
  assert.deepEqual(rules.filter(rule => rule.type === 'parity' && rule.parity === 'even').map(rule => rule.cells), [[0, 1, 69, 80]])
  assert.deepEqual(rules.filter(rule => rule.type === 'palindrome').map(rule => rule.cells), [[36, 45, 55, 64, 74]])
  assert.deepEqual(rules.filter(rule => rule.type === 'arrow').map(rule => ({ circle: rule.circle, cells: rule.cells })), [
    { circle: 27, cells: [28, 29, 30, 40] },
    { circle: 27, cells: [37, 46] },
  ])
  assert.deepEqual(rules.filter(rule => rule.type === 'kropki').map(rule => ({
    consecutive: rule.consecutive?.pairs,
    ratioTwo: rule.ratioTwo?.pairs,
  })), [{ consecutive: [[70, 79]], ratioTwo: [[13, 14]] }])
  assert.deepEqual(rules.filter(rule => rule.type === 'killer-cages').map(rule => rule.cages), [[
    { cells: [16, 17], sum: 13 },
    { cells: [38, 47], sum: 10 },
  ]])
}

test('imports the published 9 Rules export through F-Puzzles and SudokuPad formats', async () => {
  const code = fixture.code.slice(4)
  const inputs = [
    [JSON.stringify(source), 'f-puzzles'],
    [fixture.code, 'f-puzzles'],
    [`https://f-puzzles.com/?load=${encodeURIComponent(code)}`, 'f-puzzles'],
    [`https://sudokupad.app/fpuz${encodeURIComponent(code)}`, 'SudokuPad'],
  ] as const

  for (const [input, format] of inputs) assertNineRulesPuzzle(await detectPuzzle(input), format)
})

test('imports 9 Rules from its published SudokuPad URL and keeps the completion through Preview, save, and share', async (context) => {
  const requests: string[] = []
  context.mock.method(globalThis, 'fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    requests.push(url)
    if (url === 'https://sudokupad.app/api/puzzle/vpw0lfarmq') return new Response(fixture.code)
    return worker.fetch(new Request(new URL(url, 'https://sudoku.example'), init), {}, {})
  })

  const imported = await detectPuzzle(fixture.publishedUrl)
  assertNineRulesPuzzle(imported, 'SudokuPad')
  assert.deepEqual(requests, [
    '/api/v1/import/sudokupad/vpw0lfarmq',
    'https://sudokupad.app/api/puzzle/vpw0lfarmq',
  ])

  const preview = await prepareImportedPuzzle(fixture.code, [], { deferRating: true })
  assert.equal(preview.game.variant?.solution, expectedSolution)
  const played = enter(preview.game, [0], 'value', Number(expectedSolution[0]))
  const restored = readGame(played.id, JSON.stringify(played))
  assert.ok(restored)
  assert.deepEqual(restored.variant, played.variant)
  assert.equal(restored.position.entries[0], expectedSolution[0])

  const shared = parsePuzzleExport(puzzleExportText(played))
  assert.deepEqual(shared.variant, { id: imported.variant?.id, puzzle: imported.variant?.puzzle })
})

test('rejects 9 Rules exports when a rule declaration and clue artwork disagree', async () => {
  await assert.rejects(detectPuzzle(JSON.stringify({ ...source, minimum: [] })), /Minimum\/Maximum rules that do not match its clues/)
  await assert.rejects(detectPuzzle(JSON.stringify({ ...source, maximum: [] })), /Minimum\/Maximum rules that do not match its clues/)
  await assert.rejects(detectPuzzle(JSON.stringify({
    ...source,
    line: (source.line as Array<Record<string, unknown>>).map((overlay, index) => index === 0
      ? { ...overlay, width: 0.4 }
      : overlay),
  })), /unsupported colored line styling/)
  await assert.rejects(detectPuzzle(JSON.stringify({
    ...source,
    ruleset: (source.ruleset as string).replace('Same Parity Line: Digits along the turquoise line share the same parity.', ''),
  })), /colored line rules that do not match its clues/)
})
