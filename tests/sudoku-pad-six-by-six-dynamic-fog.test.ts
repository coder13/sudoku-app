import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import worker from '../cloudflare/pages/_worker.js'
import { enter } from '../src/sudoku/game.ts'
import { fogView, sizedFogView } from '../src/sudoku/fog.ts'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { prepareDetectedPuzzle } from '../src/sudoku/puzzle-preview.ts'
import { parsePuzzleExport, puzzleDefinitionForSharing, puzzleExportText } from '../src/sudoku/puzzle-sharing.ts'
import { readGame } from '../src/sudoku/storage.ts'
import { syncRequest } from '../src/sudoku/sync-engine.ts'
import { syncDatabase } from './helpers/sync-database.ts'
import { useWasmWorker } from './helpers/wasm-worker.ts'

useWasmWorker()

const source = readFileSync(new URL('./fixtures/sudokupad-six-by-six-xv-sums-dynamic-fog.scl', import.meta.url), 'utf8').trim()
const solution = '125643463152534261216435651324342516'

test('imports and preserves SudokuPad 6×6 XV Dynamic Fog through play, save, and share', async ({ mock }) => {
  mock.method(globalThis, 'fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    if (url === 'https://sudokupad.app/api/puzzle/uw0kj03bri') return new Response(source)
    return worker.fetch(new Request(new URL(url, 'https://sudoku.example'), init), {}, {})
  })

  const imported = await detectPuzzle('https://sudokupad.app/uw0kj03bri')
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, 'Experimental sudoku #3: 6x6 XV Sums with Dynamic fog')
  assert.equal(imported.sizedAuthor, 'Sudoku Joker')
  assert.equal(imported.givens, '000003000000000000000000000000000000')
  assert.deepEqual(imported.sizedFog?.initialCells, [5])
  assert.equal(imported.sizedFog?.revealTriggers?.length, 40)
  assert.deepEqual(imported.sizedRules, [{ type: 'xv',
    five: { pairs: [[0, 6], [5, 11], [27, 28], [22, 28]], negative: true },
    ten: { pairs: [[14, 20], [20, 21], [6, 7], [3, 4], [29, 35]], negative: true },
  }])

  const preview = await prepareDetectedPuzzle(imported, [], { deferRating: true })
  assert.ok(preview.game.grid && preview.game.sized)
  assert.equal(preview.game.sized.solution, solution)
  assert.equal(fogView(preview.game.variant), undefined)
  const initialFog = sizedFogView(preview.game.grid, preview.game.sized, preview.game.position.entries, preview.game.givens)
  assert.deepEqual([...initialFog!.cells], [5])
  assert.deepEqual(initialFog!.sizedRules, [])

  const played = enter(preview.game, [11], 'value', Number(solution[11]))
  const revealedFog = sizedFogView(played.grid!, played.sized, played.position.entries, played.givens)
  assert.ok(revealedFog?.cells.has(6) && revealedFog.cells.has(11))
  const visibleXv = revealedFog?.sizedRules.find(rule => rule.type === 'xv')
  assert.deepEqual(visibleXv, { type: 'xv', five: { pairs: [[5, 11]] } })

  const restored = readGame(played.id, JSON.stringify(played))
  assert.ok(restored?.sized?.fog)
  assert.deepEqual(restored.sized.fog, imported.sizedFog)
  assert.equal(restored.position.entries, played.position.entries)

  const definition = puzzleDefinitionForSharing(played)
  assert.deepEqual(definition.sixFog, imported.sizedFog)
  assert.equal(definition.progress?.entries, played.position.entries)
  const exported = parsePuzzleExport(puzzleExportText(played))
  assert.deepEqual(exported.sizedFog, imported.sizedFog)
  assert.deepEqual(exported.progress, definition.progress)

  const { sqlite, fetcher } = syncDatabase()
  try {
    const api = syncRequest(undefined, fetcher)
    const { id } = await api<{ id: string }>('shares', 'POST', definition)
    const shared = await api<typeof definition>(`shares/${id}`)
    assert.deepEqual(shared.sixFog, imported.sizedFog)
    assert.deepEqual(shared.progress, definition.progress)
    const sharedDefinition = parsePuzzleExport(JSON.stringify({ ...shared, format: 'sudoku-app-puzzle' }))
    const sharedPreview = await prepareDetectedPuzzle({ ...sharedDefinition, format: 'Puzzle export' }, [], { deferRating: true })
    assert.deepEqual(sharedPreview.game.sized?.fog, imported.sizedFog)
    assert.equal(sharedPreview.game.position.entries, played.position.entries)
  } finally {
    sqlite.close()
  }

  const completedEntries = [...solution].map((digit, cell) => played.givens[cell] === '0' ? digit : '0').join('')
  const completed = { ...played, position: { ...played.position, entries: completedEntries } }
  const completedFog = sizedFogView(completed.grid!, completed.sized, completed.position.entries, completed.givens)
  assert.equal(completedFog?.cells.size, 36)
  const fullXv = completedFog?.sizedRules.find(rule => rule.type === 'xv')
  assert.equal(fullXv?.type, 'xv')
  if (fullXv?.type === 'xv') {
    assert.equal(fullXv.five?.negative, true)
    assert.equal(fullXv.ten?.negative, true)
  }
})
