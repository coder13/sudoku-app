import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import worker from '../cloudflare/pages/_worker.js'
import { isFogDefinition } from '../src/sudoku/fog.ts'
import { decodeSudokuPadEnvelope } from '../src/sudoku/sized-sudoku-pad.ts'
import { isSizedRuleList } from '../src/sudoku/sized-rule-game.ts'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { fromSudokuPad } from '../src/sudoku/puzzle-import/sudoku-pad.ts'
import { readSudokuPadFoggySkyscrapers } from '../src/sudoku/puzzle-import/sudoku-pad-foggy-skyscrapers.ts'
import { prepareImportedPuzzle } from '../src/sudoku/puzzle-preview.ts'
import { useWasmWorker } from './helpers/wasm-worker.ts'

const code = readFileSync(new URL('./fixtures/sudokupad-foggy-skyscrapers.scl', import.meta.url), 'utf8').trim()
const publishedSolution = '847219356965438217132756984286143795751692438493875621524387169378961542619524873'

useWasmWorker()

test('imports Foggy Skyscraper Killer Sandwiches with its rules and fog', () => {
  const imported = fromSudokuPad(code)
  const rules = imported.sizedRules ?? []
  assert.equal(imported.title, 'Foggy Skyscraper Killer Sandwiches Min Max')
  assert.equal(imported.sizedAuthor, 'pagedo')
  assert.deepEqual(imported.grid, { size: 9, boxRows: 3, boxColumns: 3 })
  assert.equal(imported.givens, '000000000000008207000000000000000000000000000000000000000000000000000000000000000')
  assert.equal(imported.authoredSolution, publishedSolution)
  assert.equal(imported.authoredSolutionOnly, true)
  assert.ok(imported.grid && isSizedRuleList(rules, imported.grid))
  assert.deepEqual(rules.map(rule => rule.type), [
    'minimum', 'maximum', 'little-killer', 'little-killer', 'little-killer', 'little-killer',
    'sandwich', 'sandwich', 'sandwich', 'sandwich', 'sandwich', 'skyscrapers', 'xv', 'kropki', 'source-note',
  ])

  const killers = rules.filter(rule => rule.type === 'little-killer')
  assert.deepEqual(killers.map(rule => rule.type === 'little-killer' ? rule.sum : 0), [8, 31, 14, 6])
  assert.ok(rules.at(-1)?.type === 'source-note' && rules.at(-1).description.includes('import omits this clue'))

  const sandwiches = rules.filter(rule => rule.type === 'sandwich')
  assert.equal(sandwiches.length, 5)
  assert.deepEqual(sandwiches.map(rule => rule.type === 'sandwich' ? rule.sum : 0), [8, 31, 28, 14, 6])
  const skyscrapers = rules.find(rule => rule.type === 'skyscrapers')
  assert.deepEqual(skyscrapers, { type: 'skyscrapers', direction: 'south', index: 7, count: 2 })
  const kropki = rules.find(rule => rule.type === 'kropki')
  assert.ok(kropki?.type === 'kropki')
  assert.equal(kropki.consecutive?.pairs.length, 6)
  assert.equal(kropki.ratioTwo?.pairs.length, 4)

  assert.ok(imported.sizedFog && isFogDefinition(imported.sizedFog))
  assert.equal(imported.sizedFog.initialCells.length, 2)
  assert.equal(imported.sizedFog.revealTriggers?.length, 12)
  assert.equal(new Set([...imported.sizedFog.initialCells,
    ...imported.sizedFog.revealTriggers!.flatMap(trigger => trigger.revealCells)]).size, 81)
})

test('rejects Foggy Skyscrapers exports whose declared rules change', () => {
  const data = decodeSudokuPadEnvelope(code)
  assert.ok(data && typeof data === 'object' && !Array.isArray(data))
  const altered = structuredClone(data) as Record<string, unknown>
  const metadata = altered.metadata as Record<string, unknown>
  metadata.rules = `${metadata.rules}\nA new rule.`
  assert.throws(() => readSudokuPadFoggySkyscrapers(altered), /unsupported clues or markings/)

  const changedArrow = structuredClone(data) as Record<string, unknown>
  const lines = changedArrow.lines as { wayPoints: number[][] }[]
  lines[0]!.wayPoints[0]![0]! += 0.01
  assert.throws(() => readSudokuPadFoggySkyscrapers(changedArrow), /unsupported clues or markings/)
})

test('prepares Foggy Skyscrapers from its imported rules', async () => {
  const preview = await prepareImportedPuzzle(code, [], { deferRating: true })
  assert.equal(preview.game.sized?.solution.length, 81)
  assert.equal(preview.game.sized?.solution, publishedSolution)
  assert.deepEqual(preview.game.sized?.rules, fromSudokuPad(code).sizedRules)
  assert.equal(preview.game.sized?.fog?.revealTriggers.length, 12)
})

test('imports the published Foggy Skyscrapers link', async ({ mock }) => {
  const endpoint = 'https://sudokupad.app/api/puzzle/np9oafaltp'
  const requests: string[] = []
  mock.method(globalThis, 'fetch', async (input: string | URL | Request, options?: RequestInit) => {
    const path = String(input)
    requests.push(path)
    if (path === endpoint) return new Response(code)
    if (path.startsWith('/api/v1/import/')) {
      return worker.fetch(new Request(new URL(path, 'https://sudoku.example'), options), {}, {})
    }
    return new Response('Not found.', { status: 404 })
  })

  const imported = await detectPuzzle('https://sudokupad.app/np9oafaltp')
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, 'Foggy Skyscraper Killer Sandwiches Min Max')
  assert.equal(imported.authoredSolution, publishedSolution)
  assert.deepEqual(requests, ['/api/v1/import/sudokupad/np9oafaltp', endpoint])
})
