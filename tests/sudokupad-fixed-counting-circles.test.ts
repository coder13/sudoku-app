import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import worker from '../cloudflare/pages/_worker.js'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { sizedRuleDescriptions, restoreSizedRuleGame } from '../src/sudoku/sized-rule-game.ts'
import { sizedRuleCandidates } from '../src/sudoku/sized-rule-play.ts'
import { useWasmWorker } from './helpers/wasm-worker.ts'

useWasmWorker()

const sourceUrl = 'https://sudokupad.app/yiaonocy5d'
const sourceCode = readFileSync(new URL('./fixtures/sudokupad-fixed-counting-circles.scl', import.meta.url), 'utf8').trim()
const solution = '426153315264163542254631542316631425'

async function assertImported(imported: Awaited<ReturnType<typeof detectPuzzle>>) {
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, '...What?')
  assert.equal(imported.sizedAuthor, 'Michael Lefkowitz')
  assert.equal(imported.givens, '0'.repeat(36))
  assert.deepEqual(imported.grid, { size: 6, boxRows: 2, boxColumns: 3 })
  assert.equal(imported.authoredSolution, solution)
  assert.ok(imported.grid && imported.sizedRules)

  const circles = imported.sizedRules.find(rule => rule.type === 'constraint-alternatives' && rule.family === 'counting-circles')
  assert.ok(circles && circles.type === 'constraint-alternatives')
  assert.deepEqual(circles.circleDigits, [4, 3, 4, 4, 3])
  const marker = circles.displayRules?.find(rule => rule.type === 'digit-restriction')
  assert.ok(marker && marker.type === 'digit-restriction')
  assert.deepEqual([...marker.cells].sort((a, b) => a - b), [1, 12, 22, 33, 34])

  const totalCounts = Array(7).fill(0) as number[]
  for (const cell of marker.cells) totalCounts[Number(solution[cell])]++
  for (const digit of circles.circleDigits) totalCounts[digit]++
  for (let digit = 1; digit <= 6; digit++) {
    assert.equal(totalCounts[digit], totalCounts[digit] ? digit : 0)
  }
  const matchingChoices = circles.choices.filter(choice => {
    const restriction = choice.find(rule => rule.type === 'digit-restriction')
    return restriction?.type === 'digit-restriction' &&
      restriction.digits.every(digit => totalCounts[digit] > 0) &&
      Array.from({ length: 6 }, (_, index) => index + 1)
        .filter(digit => totalCounts[digit] > 0).join(',') === restriction.digits.join(',')
  })
  assert.equal(matchingChoices.length, 1)

  const cage = imported.sizedRules.find(rule => rule.type === 'constraint-alternatives' && rule.family === 'no-repeat-cages')
  assert.ok(cage && cage.type === 'constraint-alternatives')
  const cageMark = cage.displayRules?.find(rule => rule.type === 'distinct-cells')
  assert.ok(cageMark && cageMark.type === 'distinct-cells')
  assert.deepEqual(cageMark.cells, [24, 25, 26, 27])
  const xv = imported.sizedRules.find(rule => rule.type === 'xv')
  assert.ok(xv && xv.type === 'xv')
  assert.deepEqual(xv.ten?.pairs, [[20, 21]])
  const palindromePaths = new Set(imported.sizedRules.flatMap(rule => rule.type === 'constraint-alternatives'
    ? (rule.displayRules ?? []).flatMap(display => display.type === 'palindrome'
      ? [JSON.stringify([...display.cells].sort((a, b) => a - b))] : [])
    : rule.type === 'palindrome' ? [JSON.stringify([...rule.cells].sort((a, b) => a - b))] : []))
  assert.equal(palindromePaths.size, 2)
  assert.match(sizedRuleDescriptions(imported.grid, imported.sizedRules).join(' '),
    /printed circle digits are 4, 3, 4, 4, and 3\. Count them with the digits in the circled cells\./)
  const game = restoreSizedRuleGame({ rules: imported.sizedRules, solution }, imported.grid, imported.givens)
  assert.ok(game,
    'the authored solution satisfies the circle counts, no-repeat cage, X, and palindrome rules')
  assert.ok(await sizedRuleCandidates(game, imported.grid, imported.givens),
    'the imported rules, including diagonal palindrome lines, are available to the sized-grid engine')
}

test('imports fixed Counting Circles from the published SudokuPad puzzle', async ({ mock }) => {
  await assertImported(await detectPuzzle(sourceCode))

  const requests: string[] = []
  mock.method(globalThis, 'fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    requests.push(url)
    if (url === '/api/v1/import/sudokupad/yiaonocy5d') {
      return worker.fetch(new Request(new URL(url, 'https://sudoku.example'), init), {}, {})
    }
    if (url === 'https://sudokupad.app/api/puzzle/yiaonocy5d') return new Response(sourceCode)
    return new Response('Not found.', { status: 404 })
  })

  await assertImported(await detectPuzzle(sourceUrl))
  assert.deepEqual(requests, [
    '/api/v1/import/sudokupad/yiaonocy5d',
    'https://sudokupad.app/api/puzzle/yiaonocy5d',
  ])
})
