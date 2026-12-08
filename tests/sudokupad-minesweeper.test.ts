import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import lzString from 'lz-string'
import worker from '../cloudflare/pages/_worker.js'
import { enter, isSolved, setCellShade } from '../src/sudoku/game.ts'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { prepareImportedPuzzle } from '../src/sudoku/puzzle-preview.ts'
import { parsePuzzleExport, puzzleExportText, puzzleDefinitionForSharing } from '../src/sudoku/puzzle-sharing.ts'
import { readGame } from '../src/sudoku/storage.ts'
import { isSizedRuleList, restoreSizedRuleGame, sizedRuleDescriptions, sizedRulePosition } from '../src/sudoku/sized-rule-game.ts'
import { decodeSudokuPadEnvelope } from '../src/sudoku/sized-sudoku-pad.ts'
import { minesweeperConflicts, minesweeperRuleOf, minesweeperShadeCandidates, minesweeperShades, validMinesweeperCompletion } from '../src/sudoku/minesweeper.ts'
import { useWasmWorker } from './helpers/wasm-worker.ts'

useWasmWorker()

const sourceUrl = 'https://sudokupad.app/1ru4mm2uq3'
const sourceCode = readFileSync(new URL('./fixtures/sudokupad-minesweeper.scl', import.meta.url), 'utf8').trim()
const solution = '521436463152345261612543234615156324'
const completeShades = '222212222211111212211222111121122222'
const givens = '0'.repeat(19) + '1' + '0'.repeat(16)

test('imports the published SudokuPad Minesweeper puzzle with its clear cells and authored grid', async ({ mock }) => {
  const imported = await detectPuzzle(sourceCode)
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, 'Minesweeper')
  assert.equal(imported.sizedAuthor, 'TalkingFredish & Michael Lefkowitz')
  assert.equal(imported.givens, givens)
  assert.deepEqual(imported.grid, { size: 6, boxRows: 2, boxColumns: 3 })
  assert.equal(imported.authoredSolution, solution)
  assert.equal(imported.authoredSolutionOnly, true)
  assert.deepEqual(imported.sizedRules, [{ type: 'minesweeper', clearCells: [19, 29] }])
  assert.ok(imported.grid && imported.sizedRules && isSizedRuleList(imported.sizedRules, imported.grid))
  assert.ok(restoreSizedRuleGame({ rules: imported.sizedRules!, solution }, imported.grid!, givens))
  assert.deepEqual(sizedRulePosition(imported.grid!, { rules: imported.sizedRules! }, solution).rules, [])
  assert.deepEqual(sizedRuleDescriptions(imported.grid!, imported.sizedRules!), [
    'Place each digit from 1 to 6 once in every row, column, and 2 × 3 box.',
    'Mark each cell as a Mine or Cleared.',
    'In each cleared cell, the digit equals the number of mines among its adjacent cells.',
    'Each 2 × 3 box has a different number of mines.',
  ])

  const requests: string[] = []
  mock.method(globalThis, 'fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    requests.push(url)
    if (url === '/api/v1/import/sudokupad/1ru4mm2uq3') {
      return worker.fetch(new Request(new URL(url, 'https://sudoku.example'), init), {}, {})
    }
    if (url === 'https://sudokupad.app/api/puzzle/1ru4mm2uq3') return new Response(sourceCode)
    return new Response('Not found.', { status: 404 })
  })
  const preview = await prepareImportedPuzzle(sourceUrl, [], { deferRating: true })
  assert.equal(preview.game.sized?.solution, solution)
  assert.equal(preview.game.position.shades, undefined)
  assert.deepEqual(requests, [
    '/api/v1/import/sudokupad/1ru4mm2uq3',
    'https://sudokupad.app/api/puzzle/1ru4mm2uq3',
  ])
})

test('Minesweeper shading checks clue counts, box mine totals, fixed clear cells, and completion', async () => {
  const imported = await detectPuzzle(sourceCode)
  const preview = await prepareImportedPuzzle(sourceCode, [], { deferRating: true })
  const rule = minesweeperRuleOf(imported.sizedRules)
  assert.ok(rule)
  assert.equal(minesweeperShades(rule, undefined)[19], '1')
  assert.equal(minesweeperShades(rule, undefined)[29], '1')
  assert.equal(minesweeperShadeCandidates(givens, rule, undefined)[19], 0)
  assert.equal(minesweeperConflicts(solution, rule, undefined).size, 0)
  assert.equal(validMinesweeperCompletion(solution, rule, completeShades), true)
  assert.equal(minesweeperConflicts(solution, rule, '1'.repeat(36)).size > 0, true,
    'six boxes with zero mines cannot all have different mine totals')

  const fixed = setCellShade(preview.game, 19, 'shaded')
  assert.equal(fixed, preview.game)
  const mine = setCellShade(preview.game, 0, 'shaded')
  assert.equal(mine.position.shades?.[0], '2')
  assert.equal(isSolved({ ...preview.game, position: { ...preview.game.position, entries: '0'.repeat(36), shades: completeShades } }), false,
    'Minesweeper also needs every digit in the player position')

  const entries = [...solution].map((digit, cell) => givens[cell] === '0' ? digit : '0').join('')
  const userMarks = [...completeShades].map((shade, cell) => rule.clearCells.includes(cell) ? '0' : shade).join('')
  const complete = { ...preview.game, position: { ...preview.game.position, entries, shades: userMarks } }
  assert.equal(isSolved(complete), true)
  assert.equal(isSolved({ ...complete, position: { ...complete.position, shades: '1'.repeat(36) } }), false)
})

test('Minesweeper shade and digit progress survives save, reload, and sharing', async () => {
  const preview = await prepareImportedPuzzle(sourceCode, [], { deferRating: true })
  const changed = setCellShade(preview.game, 0, 'shaded')
  const stored = readGame(changed.id, JSON.stringify(changed))
  assert.ok(stored)
  assert.deepEqual(stored.sized, changed.sized)
  assert.equal(stored.position.shades, changed.position.shades)

  const withDigit = setCellShade(enter(stored, [0], 'value', 5), 0, 'shaded')
  const payload = puzzleDefinitionForSharing(withDigit)
  assert.deepEqual(payload.progress, { entries: withDigit.position.entries, shades: withDigit.position.shades })
  const exported = parsePuzzleExport(puzzleExportText(withDigit))
  assert.deepEqual(exported.progress, payload.progress)
  assert.deepEqual(exported.sizedRules, preview.game.sized?.rules)
})

test('rejects edited Minesweeper rules and shared progress that marks a fixed clear cell as a mine', async () => {
  const source = structuredClone(decodeSudokuPadEnvelope(sourceCode)) as Record<string, unknown>
  const metadata = source.metadata as Record<string, unknown>
  metadata.rules = `${String(metadata.rules)}\n- Mines may not share an edge.`
  const changedRules = `scl${lzString.compressToBase64(JSON.stringify(source))}`
  await assert.rejects(detectPuzzle(changedRules), /Minesweeper puzzle has rules/)

  const changedOverlay = structuredClone(decodeSudokuPadEnvelope(sourceCode)) as Record<string, unknown>
  const overlays = changedOverlay.overlays as Record<string, unknown>[]
  overlays[0]!.width = 0.2
  const changedArtwork = `scl${lzString.compressToBase64(JSON.stringify(changedOverlay))}`
  await assert.rejects(detectPuzzle(changedArtwork), /Minesweeper puzzle has rules/)

  const preview = await prepareImportedPuzzle(sourceCode, [], { deferRating: true })
  const progress = setCellShade(preview.game, 0, 'shaded')
  const payload = JSON.parse(puzzleExportText(progress)) as Record<string, unknown>
  const shareProgress = payload.progress as { entries: string; shades: string }
  shareProgress.shades = `${shareProgress.shades.slice(0, 19)}2${shareProgress.shades.slice(20)}`
  assert.throws(() => parsePuzzleExport(JSON.stringify(payload)), /unsupported|invalid/i)
})
