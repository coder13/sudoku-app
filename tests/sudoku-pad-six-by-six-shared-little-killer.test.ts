import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import lzString from 'lz-string'
import worker from '../cloudflare/pages/_worker.js'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { restoreSizedRuleGame, sizedRuleDescriptions, sizedRuleSections } from '../src/sudoku/sized-rule-game.ts'
import { sizedRuleHintChoices } from '../src/sudoku/sized-rule-play.ts'
import { useWasmWorker } from './helpers/wasm-worker.ts'

useWasmWorker()

const fixture = readFileSync(new URL('./fixtures/sudokupad-6x6-quads-little-killers.scl', import.meta.url), 'utf8').trim()
const grid = { size: 6, boxRows: 2, boxColumns: 3 } as const
const solution = '543216261435315642624153152364436521'
const expectedRays = [
  { type: 'little-killer', direction: 'north-east', cells: [6, 1] },
  { type: 'little-killer', direction: 'south-west', cells: [29, 34] },
  { type: 'little-killer', direction: 'south-east', cells: [4, 11] },
]

function assertImported(imported: Awaited<ReturnType<typeof detectPuzzle>>) {
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, '6x6 Quads and Little Killers')
  assert.equal(imported.sizedAuthor, 'Rail Man')
  assert.deepEqual(imported.grid, grid)
  assert.equal(imported.givens, '0'.repeat(36))
  assert.equal(imported.authoredSolution, solution)
  assert.equal(imported.authoredSolutionOnly, true)
  assert.ok(imported.sizedRules)

  const quadruples = imported.sizedRules.filter(rule => rule.type === 'quadruple')
  assert.equal(quadruples.length, 5)
  const shared = imported.sizedRules.find(rule => rule.type === 'constraint-alternatives')
  assert.ok(shared && shared.type === 'constraint-alternatives')
  assert.equal(shared.family, 'shared-little-killer-total')
  assert.equal(shared.choices.length, 11)
  assert.deepEqual(shared.choices.map(choice => choice[0]?.type === 'little-killer' ? choice[0].sum : undefined),
    Array.from({ length: 11 }, (_, index) => index + 2))
  assert.ok(shared.choices.every(choice => choice.length === 3 && choice.every(rule => rule.type === 'little-killer') &&
    choice.every(rule => rule.type === 'little-killer' && rule.sum === choice[0].sum)))
  assert.deepEqual(shared.choices[0]?.map(({ type, direction, cells }) => ({ type, direction, cells })), expectedRays)
  assert.deepEqual(shared.displayRules, expectedRays.map(({ direction, cells }) => ({ type: 'outside-text', direction, cells, label: '?' })))

  const solutionSums = expectedRays.map(({ cells }) => cells.reduce((sum, cell) => sum + Number(solution[cell]), 0))
  assert.deepEqual(solutionSums, [6, 6, 6])
  assert.ok(shared.choices.some(choice => choice[0]?.type === 'little-killer' && choice[0].sum === solutionSums[0]))
  assert.ok(restoreSizedRuleGame({ rules: imported.sizedRules, solution, author: imported.sizedAuthor }, grid, imported.givens))
  assert.ok(sizedRuleDescriptions(grid, imported.sizedRules).some(rule => rule.includes('same total')))
  assert.equal(sizedRuleSections(grid, imported.sizedRules).find(section => section.id === 'constraint-alternatives')?.title, 'Little Killer')
}

test('imports the published 6×6 Quadruples and shared unknown Little Killer total', async () => {
  const imported = await detectPuzzle(fixture)
  assertImported(imported)
})

test('imports the published puzzle from its SudokuPad link through the Worker', async ({ mock }) => {
  const requests: string[] = []
  mock.method(globalThis, 'fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    requests.push(url)
    if (url === 'https://sudokupad.app/api/puzzle/sg8fj7me1i') return new Response(fixture)
    return worker.fetch(new Request(new URL(url, 'https://sudoku.example'), init), {}, {})
  })

  const imported = await detectPuzzle('https://sudokupad.app/sg8fj7me1i')
  assertImported(imported)
  assert.deepEqual(requests, [
    '/api/v1/import/sudokupad/sg8fj7me1i',
    'https://sudokupad.app/api/puzzle/sg8fj7me1i',
  ])
})

test('combines shared unknown totals with other supported rules without a title fingerprint', async () => {
  const decoded = await import('../src/sudoku/sized-sudoku-pad.ts')
  const payload = decoded.decodeSudokuPadPayload(fixture) as {
    metadata: Record<string, unknown>
    arrows: unknown[]
    underlays: unknown[]
  }
  const clauses = String(payload.metadata.rules).split(/\n\s*\n/)
  payload.metadata.title = 'Another published title'
  payload.metadata.author = 'Another author'
  payload.metadata.antiknight = true
  delete payload.metadata.solution
  payload.metadata.rules = [...clauses,
    'Anti-Knight: Cells separated by a chess knight\'s move cannot contain the same digit.'].join('\n\n')

  const imported = await detectPuzzle('scl' + lzString.compressToBase64(JSON.stringify(payload)))
  assert.equal(imported.title, 'Another published title')
  assert.equal(imported.sizedAuthor, 'Another author')
  assert.ok(imported.sizedRules?.some(rule => rule.type === 'anti-knight'))
  assert.ok(imported.sizedRules?.some(rule => rule.type === 'constraint-alternatives' &&
    rule.family === 'shared-little-killer-total'))
  assert.equal(imported.sizedRules?.filter(rule => rule.type === 'quadruple').length, 5)
})

test('uses the filled clues to identify the shared total in hints', async () => {
  const imported = await detectPuzzle(fixture)
  assert.ok(imported.grid && imported.sizedRules && imported.authoredSolution)
  const restored = restoreSizedRuleGame({
    rules: imported.sizedRules,
    solution: imported.authoredSolution,
    author: imported.sizedAuthor,
  }, imported.grid, imported.givens)
  assert.ok(restored)
  const partial = solution.slice(0, 6) + '0' + solution.slice(7)
  const hints = await sizedRuleHintChoices(restored, grid, partial)
  assert.ok(hints?.choices.some(choice => 'variant' in choice.evidence &&
    choice.evidence.variant.description.includes('shared Little Killer total must be 6')))
})

test('rejects the export when its shared-total rule or one question mark is missing', async () => {
  const decoded = await import('../src/sudoku/sized-sudoku-pad.ts')
  const payload = decoded.decodeSudokuPadPayload(fixture) as { metadata: { rules: string }; underlays: unknown[] }
  const alteredRule = JSON.stringify(payload).replace('All question marks represent the same value.', 'Each question mark is independent.')
  await assert.rejects(detectPuzzle('scl' + lzString.compressToBase64(alteredRule)))

  payload.underlays.pop()
  await assert.rejects(detectPuzzle('scl' + lzString.compressToBase64(JSON.stringify(payload))))
})
