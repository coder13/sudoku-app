import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import worker from '../cloudflare/pages/_worker.js'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'

const code = readFileSync(new URL('./fixtures/sudokupad-simultaneous-region-sum.scl', import.meta.url), 'utf8').trim()
const regionSumLines = [
  [16, 24, 33, 41, 50, 51, 52],
  [38, 29, 21, 12, 2],
  [56, 65, 74, 75, 76, 77],
  [52, 61, 62],
]

test('imports the published Simultaneous Sudoku with Region Sum lines and mixed clues', async context => {
  const endpoint = 'https://sudokupad.app/api/puzzle/mg4y48dr7j'
  const requests: string[] = []
  context.mock.method(globalThis, 'fetch', async (input: string | URL | Request, options?: RequestInit) => {
    const url = String(input)
    requests.push(url)
    if (url === '/api/v1/import/sudokupad/mg4y48dr7j') {
      return worker.fetch(new Request(new URL(url, 'https://sudoku.example'), options), {}, {})
    }
    if (url === endpoint) return new Response(code)
    return new Response('Not found.', { status: 404 })
  })

  const imported = await detectPuzzle('https://sudokupad.app/mg4y48dr7j')
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, 'Simultaneous Sudoku')
  assert.equal(imported.sizedAuthor, 'ivansingo')

  const rules = imported.variant?.puzzle.rules ?? []
  const regionSums = rules.filter(rule => rule.type === 'region-sum')
  assert.deepEqual(regionSums.map(rule => rule.cells), regionSumLines)
  const killer = rules.find(rule => rule.type === 'killer-cages')
  assert.ok(killer && killer.type === 'killer-cages')
  assert.equal(killer.cages.length, 4)
  assert.equal(rules.filter(rule => rule.type === 'arrow').length, 7)
  assert.equal(rules.filter(rule => rule.type === 'xv').length, 1)
  assert.equal(rules.filter(rule => rule.type === 'kropki').length, 1)
  assert.deepEqual(requests, [
    '/api/v1/import/sudokupad/mg4y48dr7j',
    endpoint,
  ])
})
