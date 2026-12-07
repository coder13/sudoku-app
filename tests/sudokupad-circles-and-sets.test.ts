import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import lzString from 'lz-string'
import worker from '../cloudflare/pages/_worker.js'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { restoreSizedRuleGame } from '../src/sudoku/sized-rule-game.ts'

const sourceUrl = 'https://sudokupad.app/36fdw51b62'
const sourceCode = readFileSync(new URL('./fixtures/sudokupad-circles-and-sets.fpuz', import.meta.url), 'utf8').trim()
type SourceData = Record<string, unknown> & {
  title: string
  solution: (string | number)[]
  circle: Record<string, unknown>[]
  ruleset: string
}
const sourceData = JSON.parse(lzString.decompressFromBase64(decodeURIComponent(sourceCode.slice(4)))!) as SourceData
const solution = sourceData.solution.map(String).join('')

function assertImported(imported: Awaited<ReturnType<typeof detectPuzzle>>, format: 'f-puzzles' | 'SudokuPad') {
  assert.equal(imported.format, format)
  assert.equal(imported.title, 'Circles and Sets')
  assert.equal(imported.sizedAuthor, 'Jeff Wajes')
  assert.equal(imported.givens, '0'.repeat(81))
  assert.deepEqual(imported.grid, { size: 9, boxRows: 3, boxColumns: 3 })
  assert.equal(imported.authoredSolution, solution)
  assert.ok(imported.grid && imported.sizedRules)
  assert.deepEqual(imported.sizedRules.map(rule => rule.type), ['killer-cages', 'constraint-alternatives'])

  const cages = imported.sizedRules.find(rule => rule.type === 'killer-cages')
  assert.ok(cages && cages.type === 'killer-cages')
  assert.deepEqual(cages.cages.map(cage => cage.sum), [24, 12, 15, 18, 37, 23, 9, 28])

  const circles = imported.sizedRules.find(rule => rule.type === 'constraint-alternatives' && rule.family === 'counting-circles')
  assert.ok(circles && circles.type === 'constraint-alternatives')
  assert.ok(circles.choices.length > 1 && circles.choices.length <= 64)
  const marker = circles.displayRules?.find(rule => rule.type === 'digit-restriction')
  assert.ok(marker && marker.type === 'digit-restriction')
  assert.equal(marker.shape, 'circle')
  assert.equal(marker.cells.length, 30)

  const digitCounts = Array(10).fill(0) as number[]
  for (const cell of marker.cells) digitCounts[Number(solution[cell])]++
  for (let digit = 1; digit <= 9; digit++) {
    assert.equal(digitCounts[digit], digitCounts[digit] ? digit : 0)
  }
  const matchingChoices = circles.choices.filter(choice => {
    const restriction = choice.find(rule => rule.type === 'digit-restriction')
    return restriction?.type === 'digit-restriction' &&
      restriction.digits.every(digit => digitCounts[digit] === digit) &&
      Array.from({ length: 9 }, (_, index) => index + 1)
        .filter(digit => digitCounts[digit] === digit).join(',') === restriction.digits.join(',')
  })
  assert.equal(matchingChoices.length, 1)
  assert.ok(restoreSizedRuleGame({ rules: imported.sizedRules, solution }, imported.grid, imported.givens),
    'the authored solution satisfies the circle counts and all Killer cages')
}

test('imports published Circles and Sets from its F-Puzzles export and SudokuPad link', async ({ mock }) => {
  assert.equal(sourceData.title, 'Circles and Sets')
  assertImported(await detectPuzzle(sourceCode), 'f-puzzles')

  const requests: string[] = []
  mock.method(globalThis, 'fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    requests.push(url)
    if (url === '/api/v1/import/sudokupad/36fdw51b62') {
      return worker.fetch(new Request(new URL(url, 'https://sudoku.example'), init), {}, {})
    }
    if (url === 'https://sudokupad.app/api/puzzle/36fdw51b62') return new Response(sourceCode)
    return new Response('Not found.', { status: 404 })
  })

  assertImported(await detectPuzzle(sourceUrl), 'SudokuPad')
  assert.deepEqual(requests, [
    '/api/v1/import/sudokupad/36fdw51b62',
    'https://sudokupad.app/api/puzzle/36fdw51b62',
  ])
})

test('rejects missing, malformed, or undeclared Counting Circles', async () => {
  const withoutCircles = structuredClone(sourceData)
  withoutCircles.circle = []
  await assert.rejects(detectPuzzle(JSON.stringify(withoutCircles)), /Counting Circles rule does not match/)

  const malformedCircle = structuredClone(sourceData)
  malformedCircle.circle[0].width = 0.7
  await assert.rejects(detectPuzzle(JSON.stringify(malformedCircle)), /Counting Circles rule does not match/)

  const undeclaredCircles = structuredClone(sourceData)
  undeclaredCircles.ruleset = undeclaredCircles.ruleset.replace(/\n\nA digit in a circle[^\n]*/, '')
  await assert.rejects(detectPuzzle(JSON.stringify(undeclaredCircles)), /circle clues without a Counting Circles rules declaration/)
})
