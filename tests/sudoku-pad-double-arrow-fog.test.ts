import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, before, test } from 'node:test'
import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer, type ViteDevServer } from 'vite'
import lzString from 'lz-string'
import worker from '../cloudflare/pages/_worker.js'
import { decodeSudokuPadEnvelope } from '../src/sudoku/sized-sudoku-pad.ts'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { prepareImportedPuzzle } from '../src/sudoku/puzzle-preview.ts'
import { fogView, projectFogPuzzle, type FogView } from '../src/sudoku/fog.ts'
import { runEngine } from '../src/sudoku/engine.ts'
import { assertVariantCompletion } from './helpers/variant-truth.ts'
import { useWasmWorker } from './helpers/wasm-worker.ts'

const code = readFileSync(new URL('./fixtures/sudokupad-double-arrow-fog.scl', import.meta.url), 'utf8').trim()
const source = decodeSudokuPadEnvelope(code) as Record<string, any>
const solution = '485169732263857194791234685176385429832946571954712368548623917629571843317498256'
const expectedDoubleArrows = [
  { ends: [11, 13], cells: [12] },
  { ends: [1, 36], cells: [10, 9, 18, 27] },
  { ends: [46, 39], cells: [37, 38, 29, 30] },
  { ends: [39, 22], cells: [40, 31] },
  { ends: [5, 25], cells: [6, 15, 16] },
  { ends: [53, 62], cells: [44, 43, 52, 61] },
  { ends: [69, 79], cells: [70, 71, 80] },
  { ends: [32, 60], cells: [41, 42, 51] },
]
const expectedArrows = [
  { circle: 4, cells: [3, 2] },
  { circle: 22, cells: [21, 20] },
  { circle: 24, cells: [33, 34] },
  { circle: 67, cells: [68, 59, 58, 49] },
]
const expectedKropki = {
  consecutive: { pairs: [[20, 21], [7, 8], [46, 47], [16, 25], [54, 55], [79, 80], [37, 38], [50, 51]] },
  ratioTwo: { pairs: [[0, 1], [0, 9], [10, 11], [8, 17]] },
}

useWasmWorker()

let viteServer: ViteDevServer
type Component = (props: Record<string, unknown>) => ReactNode
let Board: Component, MobilePanelLayout: Component
before(async () => {
  viteServer = await createServer({ configFile: false, appType: 'custom',
    server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true, include: [] } })
  ;({ Board } = await viteServer.ssrLoadModule('/src/components/Board.tsx'))
  ;({ MobilePanelLayout } = await viteServer.ssrLoadModule('/src/components/MobilePanelLayout.tsx'))
})
after(async () => { await viteServer?.close() })

function encode(sourceData: Record<string, any>) {
  return 'scl' + lzString.compressToBase64(JSON.stringify(sourceData))
}

test('imports the published fogged Double Arrow puzzle with its full solution', async () => {
  const imported = await detectPuzzle(code)
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, 'Double or Single?')
  assert.equal(imported.sizedAuthor, 'FischmitFahrrad')
  assert.equal(imported.givens, '0'.repeat(81))
  assert.equal(imported.authoredSolution, solution)
  assert.deepEqual(imported.variant?.fog?.initialCells, [0, 1, 2, 8, 9, 10, 11, 18, 19, 20])

  const puzzle = imported.variant!.puzzle
  const rules = puzzle.rules ?? []
  assert.deepEqual(rules.filter(rule => rule.type === 'double-arrow').map(({ ends, cells }) => ({ ends, cells })), expectedDoubleArrows)
  assert.deepEqual(rules.filter(rule => rule.type === 'arrow').map(({ circle, cells }) => ({ circle, cells })), expectedArrows)
  assert.deepEqual(rules.find(rule => rule.type === 'kropki'), { type: 'kropki', ...expectedKropki })
  assertVariantCompletion(puzzle, solution)
  assert.equal(await runEngine({ type: 'variant', operation: 'analyze', position: { puzzle, entries: solution } }), 'unique')

  const visible = new Set(Array.from({ length: 81 }, (_, cell) => cell).filter(cell => !imported.variant!.fog!.initialCells.includes(cell)))
  const projected = projectFogPuzzle(puzzle, visible)
  assert.equal(projected.rules?.some(rule => rule.type === 'double-arrow' && rule.ends[0] === 11), false)
  assert.equal(projected.rules?.some(rule => rule.type === 'double-arrow' && rule.ends[0] === 46), true)
})

test('imports the published puzzle through the SudokuPad route and preview', async ({ mock }) => {
  const requests: string[] = []
  mock.method(globalThis, 'fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    requests.push(url)
    if (url === 'https://sudokupad.app/api/puzzle/4ncfqkv4t4') return new Response(code)
    return worker.fetch(new Request(new URL(url, 'https://sudoku.example'), init), {}, {})
  })

  const preview = await prepareImportedPuzzle('https://sudokupad.app/4ncfqkv4t4', [], { deferRating: true })
  assert.deepEqual(preview.game.variant?.puzzle.rules?.filter(rule => rule.type === 'double-arrow').length, 8)
  assert.equal(preview.game.variant?.solution, solution)
  assert.deepEqual(requests, [
    '/api/v1/import/sudokupad/4ncfqkv4t4',
    'https://sudokupad.app/api/puzzle/4ncfqkv4t4',
  ])
})

test('shows visible Double Arrows and fog fragments on desktop and mobile', async () => {
  const { game } = await prepareImportedPuzzle(code, [], { deferRating: true })
  assert.ok(game.variant)
  const labelAt = (html: string, cell: number) =>
    html.match(new RegExp(`data-cell="${cell}"[^>]+aria-label="([^"]+)"`))?.[1] ?? ''
  const render = (fog: FogView) => {
    const board = createElement(Board, { variantPuzzle: game.variant!.puzzle, givens: game.givens,
      values: game.position.entries, fog, showGuides: true })
    const mobile = createElement(MobilePanelLayout, { puzzleId: 'double-arrow', rearranging: false,
      onRearrangingChange() {}, blocked: false, withHint: false, panels: { puzzle: { title: 'Puzzle', content: board } } })
    return [renderToStaticMarkup(board), renderToStaticMarkup(mobile)]
  }

  const initial = fogView(game.variant)
  assert.ok(initial)
  for (const html of render(initial)) {
    assert.equal([...html.matchAll(/data-double-arrow/g)].length, 8)
    assert.match(labelAt(html, 11), /part of a Double Arrow line/)
    assert.match(labelAt(html, 39), /covered by fog/)
  }

  const visible = new Set(Array.from({ length: 81 }, (_, cell) => cell).filter(cell => cell !== 13))
  const puzzle = projectFogPuzzle(game.variant.puzzle, visible)
  const expanded: FogView = { entries: game.position.entries, cells: visible, givens: puzzle.givens, size: 9, puzzle }
  for (const html of render(expanded)) {
    assert.match(labelAt(html, 46), /Double Arrow end circle paired with row 5, column 4/)
    assert.match(labelAt(html, 13), /covered by fog/)
  }
})

test('rejects incomplete rules, invalid fog cells, and overlapping clue paths', async () => {
  const incomplete = structuredClone(source)
  incomplete.metadata.rules = incomplete.metadata.rules.replace(
    'All lines belong to either standard arrows or double arrows. Arrows travel only orthogonal and neither branch nor overlap.\n', '')
  await assert.rejects(detectPuzzle(encode(incomplete)), /incomplete rule text/)

  const invalidFog = structuredClone(source)
  invalidFog.cages[0].cells[0] = [9, 9]
  await assert.rejects(detectPuzzle(encode(invalidFog)), /outside its grid/)

  const overlapping = structuredClone(source)
  overlapping.lines.push(structuredClone(overlapping.lines[0]))
  await assert.rejects(detectPuzzle(encode(overlapping)), /overlapping or branching paths/)
})
