import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import lzString from 'lz-string'
import worker from '../cloudflare/pages/_worker.js'
import { conflictsOf } from '../src/sudoku/game.ts'
import { sizedDigitExclusions } from '../src/sudoku/grid.ts'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { fromFPuzzles } from '../src/sudoku/puzzle-import/f-puzzles.ts'
import { isSizedRuleList, restoreSizedRuleGame, sizedRuleDescriptions } from '../src/sudoku/sized-rule-game.ts'

const code = readFileSync(new URL('./fixtures/f-puzzles-corner-talk-7x7.fpuz', import.meta.url), 'utf8').trim()

function sourceData() {
  const data = JSON.parse(lzString.decompressFromBase64(code.slice(4))!) as Record<string, unknown>
  return structuredClone(data)
}

test('imports the published 7×7 Corner Talk puzzle and its same-parity dots', async () => {
  const imported = await detectPuzzle(code)
  assert.equal(imported.format, 'f-puzzles')
  assert.equal(imported.title, 'Corner Talk')
  assert.equal(imported.sizedAuthor, 'tsc')
  assert.equal(imported.givens, '0'.repeat(49))
  assert.deepEqual(imported.grid, {
    size: 7,
    regions: [
      [0, 1, 2, 3, 4, 7, 8],
      [5, 6, 12, 13, 20, 27, 34],
      [40, 41, 44, 45, 46, 47, 48],
      [14, 21, 28, 35, 36, 42, 43],
      [17, 24, 25, 26, 32, 33, 39],
      [9, 10, 11, 15, 16, 18, 19],
      [22, 23, 29, 30, 31, 37, 38],
    ],
  })

  const kropki = imported.sizedRules?.find(rule => rule.type === 'kropki')
  const sameParity = imported.sizedRules?.filter(rule => rule.type === 'same-parity-line')
  assert.ok(kropki && kropki.type === 'kropki')
  assert.deepEqual(kropki.consecutive?.pairs, [[44, 45], [42, 43], [43, 44], [34, 33], [27, 34]])
  assert.deepEqual(kropki.ratioTwo?.pairs, [[41, 48], [8, 7], [10, 17]])
  assert.deepEqual(sameParity, [
    { type: 'same-parity-line', cells: [9, 16] },
    { type: 'same-parity-line', cells: [33, 40] },
  ])
  assert.equal(isSizedRuleList(imported.sizedRules, imported.grid), true)
  assert.ok(sizedRuleDescriptions(imported.grid, imported.sizedRules).includes(
    'Every digit on a Same-Parity Line is odd or every digit is even.',
  ))

  const values = Array(49).fill('0')
  values[9] = '1'
  values[16] = '2'
  assert.deepEqual([...conflictsOf(values.join(''), undefined, imported.grid, imported.sizedRules)], [9, 16])
  assert.equal(sizedDigitExclusions(imported.sizedRules, 9, 16, 1, 7), 0b0101010)
})

test('imports the published F-Puzzles link through the Worker route', async ({ mock }) => {
  const id = 'yao3fnbe'
  const loadUrl = `https://f-puzzles.com/?load=${encodeURIComponent(code.slice(4))}`
  mock.method(globalThis, 'fetch', async (input: string | URL | Request, options?: RequestInit) => {
    const url = String(input)
    if (url === `/api/v1/import/f-puzzles/${id}`) {
      return worker.fetch(new Request(new URL(url, 'https://sudoku.example'), options), {}, {})
    }
    if (url === `https://tinyurl.com/${id}`) return new Response(null, { status: 302, headers: { Location: loadUrl } })
    return new Response('Not found.', { status: 404 })
  })

  const imported = await detectPuzzle(`https://f-puzzles.com/?id=${id}`)
  assert.equal(imported.format, 'f-puzzles')
  assert.equal(imported.title, 'Corner Talk')
  assert.deepEqual(imported.sizedRules?.filter(rule => rule.type === 'same-parity-line'), [
    { type: 'same-parity-line', cells: [9, 16] },
    { type: 'same-parity-line', cells: [33, 40] },
  ])
})

test('same-parity dot rules need matching adjacent gray circles', () => {
  const data = sourceData()
  delete data.circle
  assert.throws(() => fromFPuzzles(JSON.stringify(data), 'f-puzzles'), /same-parity dot rules without matching clues/)
})

test('sized same-parity lines validate restored solutions', () => {
  const grid = { size: 4, boxRows: 2, boxColumns: 2 }
  const solution = '1234341221434321'
  const sameParityRule = { type: 'same-parity-line', cells: [0, 4] } as const
  const oppositeParityRule = { type: 'same-parity-line', cells: [0, 1] } as const
  assert.ok(restoreSizedRuleGame({ rules: [sameParityRule], solution }, grid, '0'.repeat(16)))
  assert.equal(restoreSizedRuleGame({ rules: [oppositeParityRule], solution }, grid, '0'.repeat(16)), undefined)
})

test('unsupported gray-circle rules text is rejected', () => {
  const data = sourceData()
  assert.equal(typeof data.ruleset, 'string')
  data.ruleset = (data.ruleset as string).replace(
    /grey dot share the same parity, they are both odd or they are both even\./i,
    'grey circle marker.',
  )
  assert.throws(() => fromFPuzzles(JSON.stringify(data), 'f-puzzles'), /custom rules text/)
})

test('same-parity gray circles reject nonadjacent cells and unrelated styling', () => {
  const nonadjacent = sourceData()
  const circles = nonadjacent.circle as { cells: string[] }[]
  circles[0].cells = ['R3C3', 'R3C5']
  assert.throws(() => fromFPuzzles(JSON.stringify(nonadjacent), 'f-puzzles'), /same-parity dot/)

  const wrongStyle = sourceData()
  const styledCircles = wrongStyle.circle as { baseC: string }[]
  styledCircles[0].baseC = '#ffffff'
  assert.throws(() => fromFPuzzles(JSON.stringify(wrongStyle), 'f-puzzles'), /same-parity dot/)
})
