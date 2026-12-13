import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import worker from '../cloudflare/pages/_worker.js'
import { enter } from '../src/sudoku/game.ts'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { prepareDetectedPuzzle, prepareImportedPuzzle } from '../src/sudoku/puzzle-preview.ts'
import { parsePuzzleExport, puzzleExportText } from '../src/sudoku/puzzle-sharing.ts'
import { readGame } from '../src/sudoku/storage.ts'
import { useWasmWorker } from './helpers/wasm-worker.ts'

const code = readFileSync(new URL('./fixtures/sudokupad-ambiguous-lines.scl', import.meta.url), 'utf8').trim()
const groupTheoryCode = readFileSync(new URL('./fixtures/sudokupad-group-theory.scl', import.meta.url), 'utf8').trim()
const solution = '183456729267893541954271836429568317578319462631724985745632198812947653396185274'
const groupTheorySolution = '548196372629734518137528649954281736813647295762953481275319864381462957496875123'
const sourceLines = [
  [17, 26, 35, 44, 53, 62, 71, 80],
  [79, 78, 77, 76, 75, 74, 73],
  [72, 63, 54, 45, 36, 27, 18, 9],
  [10, 11, 12],
  [19, 28, 37],
  [29, 38, 47],
  [31, 40, 49, 58, 67],
  [68, 69, 70],
  [51, 42, 33],
  [52, 43, 34],
  [0, 1, 2, 3, 4, 5, 6, 7, 8],
]

useWasmWorker()

test('#640 imports the published ambiguous-line puzzle through preview, play, save, and share', async () => {
  const imported = await detectPuzzle(code)
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, "Two Out of Three Ain't Bad")
  assert.equal(imported.givens, '0'.repeat(81))
  assert.equal(imported.authoredSolution, solution)
  assert.equal(imported.authoredSolutionOnly, true)
  assert.equal(imported.variant?.id, 'mixed')

  const rules = imported.variant?.puzzle.rules ?? []
  const cages = rules.find(rule => rule.type === 'killer-cages')
  const ambiguous = rules.find(rule => rule.type === 'ambiguous-lines')
  assert.ok(cages && cages.type === 'killer-cages')
  assert.ok(ambiguous && ambiguous.type === 'ambiguous-lines')
  assert.deepEqual(cages.cages, [
    { cells: [3, 4], sum: 9 },
    { cells: [67, 76], sum: 12 },
    { cells: [72, 73], sum: 12 },
    { cells: [19, 20], sum: 9 },
    { cells: [24, 33], sum: 11 },
  ])
  assert.deepEqual(ambiguous.lines.map(line => line.cells), sourceLines)
  assert.ok(ambiguous.lines.every(line => line.exactly === 2 &&
    line.interpretations.join(',') === 'modular,entropic,parity-line'))
  assert.ok(ambiguous.lines.some(line => line.cells.includes(73)) && cages.cages.some(cage => cage.cells.includes(73)),
    'the published R9C2 crossing keeps its Killer cage and ambiguous line')

  const preview = await prepareImportedPuzzle(code, [], { deferRating: true })
  assert.ok(preview.game.variant)
  assert.deepEqual(preview.game.variant.puzzle, imported.variant?.puzzle)
  assert.equal(preview.game.variant.solution, solution)

  const played = enter(preview.game, [0], 'value', 1)
  assert.equal(played.position.entries[0], '1')
  const restored = readGame(played.id, JSON.stringify(played))
  assert.ok(restored)
  assert.deepEqual(restored.variant, played.variant)
  assert.equal(restored.position.entries, played.position.entries)

  const exported = parsePuzzleExport(puzzleExportText(played))
  assert.deepEqual(exported.variant, { id: 'mixed', puzzle: imported.variant?.puzzle })
})

test('imports the archived Group Theory export and keeps its three rule choices and closed lines', async () => {
  const imported = await detectPuzzle(groupTheoryCode)
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, 'Photocopied Series #4: Group Theory')
  assert.equal(imported.givens, '0'.repeat(81))
  assert.equal(imported.authoredSolution, groupTheorySolution)
  assert.equal(imported.authoredSolutionOnly, true)
  assert.equal(imported.variant?.author, 'Gabriel Kammer')
  const rules = imported.variant?.puzzle.rules ?? []
  assert.equal(rules.length, 1)
  const ambiguous = rules[0]
  assert.ok(ambiguous && ambiguous.type === 'ambiguous-lines')
  assert.equal(ambiguous.lines.length, 8)
  assert.deepEqual(ambiguous.lines.map(line => line.cells), [
    [74, 65, 55, 54, 64, 63, 73, 72],
    [53, 52, 42, 41, 32, 31, 22, 12, 3],
    [16, 17, 8, 7],
    [68, 67, 58, 48, 38, 37, 28],
    [75, 66, 57, 56, 47, 46, 45],
    [60, 59, 49, 39, 29, 20],
    [50, 40, 30],
    [23, 33, 24],
  ])
  assert.deepEqual(ambiguous.lines.filter(line => line.closed).map(line => line.cells), [[16, 17, 8, 7], [23, 33, 24]])
  assert.ok(ambiguous.lines.every(line => line.exactly === 1 &&
    line.interpretations.join(',') === 'renban,whispers,region-sum'))

  const preview = await prepareDetectedPuzzle(imported, [], { deferRating: true })
  assert.equal(preview.sourceTitle, 'Photocopied Series #4: Group Theory')
  assert.deepEqual(preview.game.variant?.puzzle, imported.variant?.puzzle)
  assert.equal(preview.game.variant?.solution, groupTheorySolution)
  const played = enter(preview.game, [0], 'value', 5)
  const restored = readGame(played.id, JSON.stringify(played))
  assert.ok(restored)
  assert.deepEqual(restored.variant, played.variant)
  const exported = parsePuzzleExport(puzzleExportText(played))
  assert.deepEqual(exported.variant, { id: 'mixed', puzzle: imported.variant?.puzzle, author: 'Gabriel Kammer' })
})

test('imports the current Group Theory puzzle at its reused SudokuPad link', async ({ mock }) => {
  const requests: string[] = []
  mock.method(globalThis, 'fetch', async (input: string | URL | Request, options?: RequestInit) => {
    const url = String(input)
    requests.push(url)
    if (url === '/api/v1/import/sudokupad/dwa3x2ld09') {
      return worker.fetch(new Request(new URL(url, 'https://sudoku.example'), options), {}, {})
    }
    if (url === 'https://sudokupad.app/api/puzzle/dwa3x2ld09') return new Response(groupTheoryCode)
    return new Response('Not found.', { status: 404 })
  })

  let linked: Awaited<ReturnType<typeof detectPuzzle>> | undefined
  const preview = await prepareImportedPuzzle('https://sudokupad.app/dwa3x2ld09', [], {
    deferRating: true,
    onDecoded: imported => { linked = imported },
  })
  assert.equal(preview.sourceTitle, 'Photocopied Series #4: Group Theory')
  const archived = await detectPuzzle(groupTheoryCode)
  assert.ok(linked)
  assert.equal(linked.format, 'SudokuPad')
  assert.equal(linked.title, 'Photocopied Series #4: Group Theory')
  assert.equal(linked.authoredSolution, groupTheorySolution)
  assert.deepEqual(linked.variant, archived.variant)
  assert.deepEqual(preview.game.variant?.puzzle, archived.variant?.puzzle)
  assert.equal(preview.game.variant?.solution, groupTheorySolution)

  const played = enter(preview.game, [0], 'value', 5)
  const restored = readGame(played.id, JSON.stringify(played))
  assert.ok(restored)
  assert.deepEqual(restored.variant, played.variant)
  assert.deepEqual(parsePuzzleExport(puzzleExportText(played)).variant, {
    id: 'mixed',
    puzzle: archived.variant?.puzzle,
    author: 'Gabriel Kammer',
  })
  assert.deepEqual(requests, [
    '/api/v1/import/sudokupad/dwa3x2ld09',
    'https://sudokupad.app/api/puzzle/dwa3x2ld09',
  ])
})
