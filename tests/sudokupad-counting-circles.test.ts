import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import lzString from 'lz-string'
import worker from '../cloudflare/pages/_worker.js'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { decodeSudokuPadEnvelope } from '../src/sudoku/sized-sudoku-pad.ts'
import { restoreSizedRuleGame } from '../src/sudoku/sized-rule-game.ts'
import { sizedRuleCandidates, sizedRuleHintChoices } from '../src/sudoku/sized-rule-play.ts'
import { prepareDetectedPuzzle } from '../src/sudoku/puzzle-preview.ts'
import { useWasmWorker } from './helpers/wasm-worker.ts'

const sourceUrl = 'https://sudokupad.app/QbPRdNNRMH'
const sourceCode = readFileSync(
  new URL('./fixtures/sudokupad-clockwork-counting-circles.scl', import.meta.url), 'utf8',
).trim()

useWasmWorker()

test('#622 imports the published Clockwork link and enforces Counting Circles across the marked cells', async ({ mock }) => {
  const requests: string[] = []
  mock.method(globalThis, 'fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    requests.push(url)
    if (url === 'https://sudokupad.app/api/puzzle/QbPRdNNRMH') return new Response(sourceCode)
    return worker.fetch(new Request(new URL(url, 'https://sudoku.example'), init), {}, {})
  })

  const imported = await detectPuzzle(sourceUrl)
  assert.deepEqual(requests, [
    '/api/v1/import/sudokupad/QbPRdNNRMH',
    'https://sudokupad.app/api/puzzle/QbPRdNNRMH',
  ])
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, 'Clockwork')
  assert.equal(imported.sizedAuthor, 'shamShaman')
  assert.equal(imported.givens, '000010000080000020000000000000000000700000003000090000008000200060001040000050000')
  assert.equal(imported.authoredSolution, '623514897584379621971268354219436785745182963836795412158643279367921548492857136')
  assert.deepEqual(imported.grid, { size: 9, boxRows: 3, boxColumns: 3 })
  assert.ok(imported.grid && imported.sizedRules && imported.authoredSolution)

  const rule = imported.sizedRules.find(rule => rule.type === 'constraint-alternatives' && rule.family === 'counting-circles')
  assert.ok(rule?.type === 'constraint-alternatives')
  assert.equal(rule.choices.length, 23)
  const circleMarks = rule.displayRules?.find(mark => mark.type === 'digit-restriction')
  assert.ok(circleMarks?.type === 'digit-restriction')
  const circleCells = circleMarks.cells
  const solution = imported.authoredSolution
  const circleDigits = [1, 4, 5, 6, 7]
  const matchingBranches = rule.choices.filter(branch => {
    const restriction = branch.find(choice => choice.type === 'digit-restriction')
    const counts = branch.filter(choice => choice.type === 'digit-count')
    return restriction?.type === 'digit-restriction' && restriction.digits.join(',') === circleDigits.join(',') &&
      counts.length === circleDigits.length && counts.every(choice => choice.type === 'digit-count' &&
        choice.minimum === choice.digit && choice.maximum === choice.digit)
  })
  assert.equal(matchingBranches.length, 1)
  const game = restoreSizedRuleGame({ rules: imported.sizedRules, solution }, imported.grid, imported.givens)
  assert.ok(game)

  const preview = await prepareDetectedPuzzle(imported, [], { deferRating: true })
  assert.deepEqual(preview.game.sized?.rules, imported.sizedRules)

  const initialCandidates = await sizedRuleCandidates(game, imported.grid, imported.givens)
  assert.ok(initialCandidates)
  const givenOne = circleCells.find(cell => imported.givens[cell] === '1')
  assert.notEqual(givenOne, undefined)
  for (const cell of circleCells) {
    if (cell !== givenOne) assert.equal(initialCandidates[cell] & 1, 0, `circle cell ${cell} cannot contain a second 1`)
  }

  const fourCells = circleCells.filter(cell => solution[cell] === '4')
  assert.equal(fourCells.length, 4)
  const fourValues = [...imported.givens]
  for (const cell of fourCells) fourValues[cell] = '4'
  const fourCandidates = await sizedRuleCandidates(game, imported.grid, fourValues.join(''))
  assert.ok(fourCandidates)
  for (const cell of circleCells) {
    if (!fourCells.includes(cell)) assert.equal(fourCandidates[cell] & (1 << 3), 0,
      `four 4s across the circles rule out another 4 at cell ${cell}`)
  }

  const overCount = [...imported.givens]
  assert.ok(circleCells.includes(25))
  overCount[25] = '1'
  assert.equal(await sizedRuleCandidates(game, imported.grid, overCount.join('')), null,
    'a second 1 makes its exact count impossible')

  const withoutCounting = restoreSizedRuleGame({
    rules: imported.sizedRules.filter(rule => !(rule.type === 'constraint-alternatives' && rule.family === 'counting-circles')),
    solution,
  }, imported.grid, imported.givens)
  assert.ok(withoutCounting)
  let unattainableCount: string | undefined
  for (const target of circleCells.filter(cell => solution[cell] === '4' && imported.givens[cell] === '0')) {
    for (const digit of circleDigits.filter(value => value !== 4)) {
      const values = [...imported.givens]
      for (const cell of circleCells) values[cell] = solution[cell]
      values[target] = String(digit)
      const candidateState = values.join('')
      if (await sizedRuleCandidates(withoutCounting, imported.grid, candidateState)) {
        unattainableCount = candidateState
        break
      }
    }
    if (unattainableCount) break
  }
  assert.ok(unattainableCount, 'find a state with three circle 4s that is otherwise valid without Counting Circles')
  assert.ok(circleCells.every(cell => unattainableCount[cell] !== '0'))
  assert.equal(circleCells.filter(cell => unattainableCount[cell] === '4').length, 3)
  assert.equal(await sizedRuleCandidates(game, imported.grid, unattainableCount), null,
    'three fixed 4s cannot satisfy the required count of four when every circle is assigned')

  const mostlySolved = Array.from(solution, (digit, cell) =>
    circleCells.includes(cell) && imported.givens[cell] === '0' ? '0' : digit,
  ).join('')
  const mostlySolvedCandidates = await sizedRuleCandidates(game, imported.grid, mostlySolved)
  assert.ok(mostlySolvedCandidates)
  const possibleCircleDigits = new Set<number>()
  for (const cell of circleCells) {
    if (mostlySolved[cell] !== '0') {
      possibleCircleDigits.add(Number(mostlySolved[cell]))
      continue
    }
    for (let digit = 1; digit <= 9; digit++) {
      if (mostlySolvedCandidates[cell] & (1 << (digit - 1))) possibleCircleDigits.add(digit)
    }
  }
  assert.deepEqual([...possibleCircleDigits].sort((a, b) => a - b), circleDigits,
    'the published solution leaves 2, 3, 8, and 9 out of every circle')

  const hintValues = [...imported.givens]
  for (const cell of circleCells) hintValues[cell] = solution[cell]
  const hints = await sizedRuleHintChoices(game, imported.grid, hintValues.join(''))
  assert.ok(hints?.choices.length)
  assert.match(JSON.stringify(hints.choices), /The digits in the circles are 1, 4, 5, 6, and 7/)
  assert.match(JSON.stringify(hints.choices), /Each digit appears in as many circles as the digit says/)
})

test('published SudokuPad links accept Counting Circles and Killer rule wording', async ({ mock }) => {
  const payload = decodeSudokuPadEnvelope(sourceCode) as {
    metadata: { rules: string }
    cages: unknown[]
  }
  const originalRules = payload.metadata.rules
  payload.metadata.rules = originalRules.replace(
    'A digit in a circle indicates exactly how many circles contain that digit.',
    'A digit in a circle indicates how many times that digit appears in circles.',
  ) + '\nIn each cage, digits do not repeat and sum to the given total.'
  assert.notEqual(payload.metadata.rules, originalRules)
  payload.cages = [{ cells: [[0, 0], [0, 1]], value: 8, unique: true }]
  const alternateCode = `scl${lzString.compressToBase64(JSON.stringify(payload))}`

  const requests: string[] = []
  mock.method(globalThis, 'fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    requests.push(url)
    if (url === 'https://sudokupad.app/api/puzzle/QbPRdNNRMH') return new Response(alternateCode)
    return worker.fetch(new Request(new URL(url, 'https://sudoku.example'), init), {}, {})
  })

  const imported = await detectPuzzle(sourceUrl)
  assert.deepEqual(requests, [
    '/api/v1/import/sudokupad/QbPRdNNRMH',
    'https://sudokupad.app/api/puzzle/QbPRdNNRMH',
  ])
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, 'Clockwork')
  assert.ok(imported.sizedRules?.some(rule => rule.type === 'constraint-alternatives' && rule.family === 'counting-circles'))
  assert.ok(imported.sizedRules?.some(rule => rule.type === 'killer-cages' && rule.cages.length === 1))
})
