import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import worker from '../cloudflare/pages/_worker.js'
import { enter, isSolved, setCellShade } from '../src/sudoku/game.ts'
import { killerNonogramCages, killerNonogramShadeString, solveUniqueKillerNonogram, validKillerNonogramRule } from '../src/sudoku/killer-nonogram.ts'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { parsePuzzleExport, puzzleDefinitionForSharing, puzzleExportText } from '../src/sudoku/puzzle-sharing.ts'
import { prepareImportedPuzzle } from '../src/sudoku/puzzle-preview.ts'
import { reflectVariant } from '../src/sudoku/variant-generation.ts'
import { isPlayablePuzzle, variantRuleDescriptions } from '../src/sudoku/variants.ts'
import { readGame } from '../src/sudoku/storage.ts'
import { syncRequest } from '../src/sudoku/sync-engine.ts'
import { syncDatabase } from './helpers/sync-database.ts'
import { useWasmWorker } from './helpers/wasm-worker.ts'

const source = JSON.parse(readFileSync(new URL('./fixtures/coach-killer-nonogram-8wWe.json', import.meta.url), 'utf8')) as {
  title: string; description: string; solution: string; puzzleCode: string
}
const expectedSolution = '138976542649532718752184396384627159296315874571849263963251487817493625425768931'
const rowRuns = [[5, 2], [1, 1], [2, 2], [1, 1, 1, 1, 1], [1, 3, 1], [1, 1, 1, 1, 1], [2, 2], [1, 1], [2, 5]]
const columnRuns = [[1, 3, 2], [1, 1], [1, 2, 2], [1, 1, 1, 1, 1], [1, 3, 1], [1, 1, 1, 1, 1], [2, 2, 1], [1, 1], [2, 3, 1]]

useWasmWorker()

test('imports the reviewed Killer Nonogram from its published Coach page', async ({ mock }) => {
  const url = 'https://sudoku.coach/en/s/8wWe'
  const publication = { sudoku_id: '8wWe', sudoku: source.puzzleCode, name: source.title,
    description: source.description, blocked: false, custom_constraints: true }
  const page = '<script>let mainInitData = ' + JSON.stringify({ specificSudoku: publication }) + '</script>'
  mock.method(globalThis, 'fetch', (path: string, options?: RequestInit) => {
    if (path === url) return Promise.resolve(new Response(page))
    if (typeof path === 'string' && path.startsWith('/api/v1/import/')) {
      return worker.fetch(new Request(new URL(path, 'https://sudoku.example'), options), {}, {})
    }
    return Promise.resolve(new Response('Not found.', { status: 404 }))
  })

  const imported = await detectPuzzle(url)
  assert.equal(imported.format, 'Sudoku Coach')
  assert.equal(imported.title, source.title)
  assert.equal(imported.authoredSolution, expectedSolution)
  assert.ok(imported.variant?.puzzle.rules?.some(rule => rule.type === 'killer-nonogram'))
})

test('imports the published Killer Nonogram clues, candidate values, and derived cages', async () => {
  assert.equal(source.solution, expectedSolution)
  const imported = await detectPuzzle(source.puzzleCode)
  assert.equal(imported.format, 'Sudoku Coach')
  assert.equal(imported.title, source.title)
  assert.equal(imported.authoredSolution, expectedSolution)
  assert.equal(imported.authoredSolutionOnly, true)
  assert.equal(imported.givens, '008006000000000000000000000300000009000000000500000003000000000000000000000700900')
  assert.equal(imported.authoredArtwork?.length, 73)

  const rule = imported.variant?.puzzle.rules?.find(rule => rule.type === 'killer-nonogram')
  assert.ok(rule && rule.type === 'killer-nonogram')
  assert.deepEqual(rule.rows, rowRuns)
  assert.deepEqual(rule.columns, columnRuns)
  assert.equal(rule.cellValues.length, 81)
  assert.equal(solveUniqueKillerNonogram(rule.rows, rule.columns)?.join(','), rule.shadedCells.join(','))
  assert.equal(validKillerNonogramRule(rule), true)
  assert.equal(isPlayablePuzzle('mixed', imported.variant!.puzzle), true)
  assert.match(variantRuleDescriptions(imported.variant!.puzzle).join(' '), /orthogonally connected shaded cells forms a Killer cage/i)
  for (let symmetry = 0; symmetry < 8; symmetry++) {
    const reflected = reflectVariant(imported.variant!.puzzle, symmetry)
    const reflectedRule = reflected.rules?.find(rule => rule.type === 'killer-nonogram')
    assert.ok(reflectedRule && reflectedRule.type === 'killer-nonogram')
    assert.equal(validKillerNonogramRule(reflectedRule), true, `symmetry ${symmetry} keeps clues and shades aligned`)
  }
  assert.deepEqual(killerNonogramCages(rule), [
    { cells: [1, 2, 3, 4, 5], sum: 33 },
    { cells: [7, 8, 17], sum: 14 },
    { cells: [9], sum: 6 },
    { cells: [20, 21, 29], sum: 7 },
    { cells: [23, 24, 33], sum: 8 },
    { cells: [27, 36, 45], sum: 10 },
    { cells: [31, 39, 40, 41, 49], sum: 15 },
    { cells: [35, 44, 53], sum: 16 },
    { cells: [47, 56, 57], sum: 6 },
    { cells: [51, 59, 60], sum: 7 },
    { cells: [63, 72, 73], sum: 14 },
    { cells: [71], sum: 5 },
    { cells: [75, 76, 77, 78, 79], sum: 33 },
  ])
})

test('Killer Nonogram play requires the exact shading and round-trips the rule', async () => {
  const imported = await detectPuzzle(source.puzzleCode)
  const rule = imported.variant?.puzzle.rules?.find(rule => rule.type === 'killer-nonogram')
  assert.ok(rule && rule.type === 'killer-nonogram')
  const preview = await prepareImportedPuzzle(source.puzzleCode, [], { deferRating: true })
  assert.equal(preview.game.variant?.solution, expectedSolution)
  assert.deepEqual(preview.game.variant?.puzzle, imported.variant?.puzzle)

  const markedGiven = setCellShade(preview.game, 2, 'shaded')
  assert.equal(markedGiven.position.shades?.[2], '2', 'a given digit cell can also be shaded')

  let completed = preview.game
  for (let cell = 0; cell < imported.givens.length; cell++) {
    if (imported.givens[cell] === '0') completed = enter(completed, [cell], 'value', Number(expectedSolution[cell]))
  }
  assert.equal(isSolved(completed), false, 'the Sudoku completion alone does not finish the puzzle')

  const expectedShades = killerNonogramShadeString(rule)
  let wrongShades = completed
  for (let cell = 0; cell < expectedShades.length; cell++) {
    wrongShades = setCellShade(wrongShades, cell, cell === 0 ? 'shaded' : expectedShades[cell] === '2' ? 'shaded' : 'unshaded')
  }
  assert.equal(isSolved(wrongShades), false, 'one incorrect shade blocks completion')

  let finished = completed
  for (let cell = 0; cell < expectedShades.length; cell++) {
    finished = setCellShade(finished, cell, expectedShades[cell] === '2' ? 'shaded' : 'unshaded')
  }
  assert.equal(isSolved(finished), true)
  const restored = readGame(finished.id, JSON.stringify(finished))
  assert.ok(restored)
  assert.deepEqual(restored.variant, finished.variant)
  assert.equal(restored.position.shades, expectedShades)

  const exported = parsePuzzleExport(puzzleExportText(finished))
  assert.deepEqual(exported.variant, { id: 'mixed', puzzle: imported.variant?.puzzle })
  assert.deepEqual(exported.progress, { entries: finished.position.entries, shades: expectedShades })

  const { sqlite, fetcher } = syncDatabase()
  try {
    const api = syncRequest(undefined, fetcher)
    const definition = puzzleDefinitionForSharing(finished)
    const { id } = await api<{ id: string }>('shares', 'POST', definition)
    assert.deepEqual(await api(`shares/${id}`), JSON.parse(JSON.stringify(definition)))
  } finally {
    sqlite.close()
  }
})
