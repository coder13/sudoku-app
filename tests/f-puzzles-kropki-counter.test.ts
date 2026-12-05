import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import lzString from 'lz-string'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { prepareImportedPuzzle } from '../src/sudoku/puzzle-preview.ts'
import { isPlayablePuzzle } from '../src/sudoku/variants.ts'
import { useWasmWorker } from './helpers/wasm-worker.ts'

useWasmWorker()

const fixture = JSON.parse(readFileSync(new URL('./fixtures/sudokupad-kropki-counter.json', import.meta.url), 'utf8')) as { code: string }
const publishedSolution = '376241985195678234284539617612384579937165428758423196421796853863952741549817362'
type Marker = { cells: string[]; width: number; height: number; baseC: string; outlineC: string; fontC: string }
const source = JSON.parse(lzString.decompressFromBase64(fixture.code.slice(4))!) as Record<string, unknown> & {
  rectangle: Marker[]; circle: Marker[]
}
const cellIndex = (reference: string) => {
  const match = /^R([1-9])C([1-9])$/.exec(reference)
  if (!match) throw new Error(`Invalid fixture cell reference: ${reference}`)
  const [, row, column] = match
  return (Number(row) - 1) * 9 + Number(column) - 1
}

test('imports the published SudokuPad Kropki Counter with irregular regions and visible dots', async () => {
  const imported = await detectPuzzle(fixture.code)
  const puzzle = imported.variant?.puzzle
  assert.ok(puzzle)
  assert.equal(imported.title, 'Kropki counter')
  assert.equal(imported.authoredSolution, publishedSolution)
  assert.equal(puzzle.regions?.type, 'jigsaw')
  assert.equal(puzzle.regions?.type === 'jigsaw' && puzzle.regions.regions.length, 9)
  assert.equal(puzzle.regions?.type === 'jigsaw' && puzzle.regions.regions.every(region => region.length === 9), true)
  assert.equal(isPlayablePuzzle('mixed', puzzle), true)

  const rules = puzzle.rules ?? []
  const counter = rules.find(rule => rule.type === 'kropki-counter')
  assert.ok(counter && counter.type === 'kropki-counter')
  assert.deepEqual(counter.squareCells, source.rectangle.flatMap(marker => marker.cells.map(cellIndex)))
  assert.deepEqual(counter.circleCells, source.circle.flatMap(marker => marker.cells.map(cellIndex)))
  assert.deepEqual(counter.shownWhitePairs, [[72, 73]])
  assert.ok(counter.squareCells.includes(76) && counter.circleCells.includes(76), 'one cell has both counter shapes')
  assert.ok(rules.some(rule => rule.type === 'kropki' && rule.consecutive?.pairs?.some(([a, b]) => a === 72 && b === 73)))
  assert.ok(rules.some(rule => rule.type === 'kropki' && rule.ratioTwo?.pairs?.some(([a, b]) => a === 64 && b === 65)))
  assert.deepEqual(rules.filter(rule => rule.type === 'clone').map(rule => rule.groups), [[[66, 10], [67, 11]]])

  const regions = puzzle.regions
  assert.ok(regions?.type === 'jigsaw')
  const regionAt = new Map(regions.regions.flatMap((cells, index) => cells.map(cell => [cell, index] as const)))
  assert.notEqual(regionAt.get(72), regionAt.get(73), 'the white dot crosses a region boundary')
  assert.equal(counter.squareCells.filter(cell => regionAt.has(cell)).length, counter.squareCells.length)
  assert.equal(counter.circleCells.filter(cell => regionAt.has(cell)).length, counter.circleCells.length)
})

test('imports the published Kropki Counter through validated Preview', async () => {
  const preview = await prepareImportedPuzzle(fixture.code, [], { deferRating: true })
  assert.equal(preview.game.title, 'Kropki counter')
  assert.equal(preview.game.variant?.solution, publishedSolution)
  assert.ok(preview.game.variant?.puzzle.rules?.some(rule => rule.type === 'kropki-counter'))
})

test('rejects Kropki Counter artwork that does not match the declared marker shapes', async () => {
  const badRectangle = source.rectangle.map((marker, index) => index === 0 ? { ...marker, width: 0.25 } : marker)
  await assert.rejects(detectPuzzle(JSON.stringify({ ...source, rectangle: badRectangle })), /not a Kropki Counter marker/)
  await assert.rejects(detectPuzzle(JSON.stringify({ ...source, circle: [] })), /must show every square and circle marker/)
})

test('resolves the published Kropki Counter SudokuPad link', async ({ mock }) => {
  const fetcher = mock.method(globalThis, 'fetch', async (input: string | URL | Request) => {
    assert.equal(String(input), '/api/v1/import/sudokupad/5po1u7lu3e')
    return Response.json({ code: fixture.code })
  })
  const imported = await detectPuzzle('https://sudokupad.app/5po1u7lu3e')
  assert.equal(imported.title, 'Kropki counter')
  assert.equal(fetcher.mock.callCount(), 1)
})
