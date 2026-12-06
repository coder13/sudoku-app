import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import worker from '../cloudflare/pages/_worker.js'
import { enter, isSolved } from '../src/sudoku/game.ts'
import { prepareImportedPuzzle } from '../src/sudoku/puzzle-preview.ts'
import { parsePuzzleExport, puzzleExportText } from '../src/sudoku/puzzle-sharing.ts'
import { readGame } from '../src/sudoku/storage.ts'
import { publishFixture } from './helpers/shared-puzzle.ts'
import { useWasmWorker } from './helpers/wasm-worker.ts'

const source = JSON.parse(readFileSync(new URL('./fixtures/f-puzzles-mini-quad-v.json', import.meta.url), 'utf8')) as {
  sudokuPadSource: string
  title: string
  author: string
  code: string
}

const expectedGrid = { size: 4, boxRows: 2, boxColumns: 2 }
const expectedRules = [
  { type: 'quadruple', topLeft: 4, digits: [4] },
  { type: 'quadruple', topLeft: 9, digits: [4] },
  { type: 'xv', five: { pairs: [[7, 3]] } },
]

useWasmWorker()

test('imports published Quad V through Preview, Play, save, and share', async context => {
  const requests: string[] = []
  context.mock.method(globalThis, 'fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    requests.push(url)
    if (url === '/api/v1/import/sudokupad/607raquxii') {
      return worker.fetch(new Request(new URL(url, 'https://sudoku.example'), init), {}, {})
    }
    if (url === 'https://sudokupad.app/api/puzzle/607raquxii') {
      return new Response(`fpuz${source.code}`)
    }
    return new Response('Not found.', { status: 404 })
  })

  const { game, format } = await prepareImportedPuzzle(source.sudokuPadSource, [], { deferRating: true })
  assert.equal(format, 'SudokuPad')
  assert.equal(game.title, source.title)
  assert.equal(game.grid?.size, expectedGrid.size)
  assert.deepEqual(game.grid, expectedGrid)
  assert.equal(game.sized?.author, source.author)
  assert.deepEqual(game.sized?.rules, expectedRules)
  assert.equal(game.sized?.solution.length, 16)
  assert.equal(isSolved({
    ...game,
    position: { ...game.position, entries: game.sized!.solution },
  }), true)

  const cell = game.givens.indexOf('0')
  assert.ok(cell >= 0)
  const played = enter(game, [cell], 'value', Number(game.sized!.solution[cell]))
  assert.equal(played.position.entries[cell], game.sized!.solution[cell])

  const restored = readGame(played.id, JSON.stringify(played))
  assert.ok(restored)
  assert.deepEqual(restored.grid, expectedGrid)
  assert.deepEqual(restored.sized?.rules, expectedRules)
  assert.equal(restored.sized?.solution, game.sized?.solution)
  assert.equal(restored.position.entries, played.position.entries)

  const exported = parsePuzzleExport(puzzleExportText(played))
  assert.deepEqual(exported.grid, expectedGrid)
  assert.deepEqual(exported.sizedRules, expectedRules)

  const shared = await publishFixture(played)
  assert.deepEqual(shared.grid, expectedGrid)
  assert.deepEqual(shared.sizedRules, expectedRules)
  assert.equal(shared.givens, game.givens)
  assert.deepEqual(requests, [
    '/api/v1/import/sudokupad/607raquxii',
    'https://sudokupad.app/api/puzzle/607raquxii',
  ])
})
