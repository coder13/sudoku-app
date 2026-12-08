import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { AMBIGUOUS_LINE_INTERPRETATION_PAIRS, ambiguousLineInterpretationPairSupport, ambiguousLineSupport } from '../src/sudoku/ambiguous-lines.ts'
import { conflictsOf } from '../src/sudoku/game.ts'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import type { VariantPuzzle } from '../src/sudoku/engine.ts'

const digits = (...values: number[]) => values.reduce((mask, digit) => mask | 1 << (digit - 1), 0)
const groupTheoryCode = readFileSync(new URL('./fixtures/sudokupad-group-theory.scl', import.meta.url), 'utf8').trim()

test('ambiguous line support identifies the exact interpretation pair that fits', () => {
  const cases = [
    [digits(1), digits(5), digits(9)], // Entropic and Modular.
    [digits(1), digits(4), digits(7)], // Entropic and alternating parity.
    [digits(1), digits(2), digits(3)], // Modular and alternating parity.
  ]
  const supports = cases.map(domains => ambiguousLineInterpretationPairSupport(domains))
  assert.deepEqual(AMBIGUOUS_LINE_INTERPRETATION_PAIRS, [
    ['entropic', 'modular'],
    ['entropic', 'parity-line'],
    ['modular', 'parity-line'],
  ])
  assert.deepEqual(supports, [
    [[digits(1), digits(5), digits(9)], [0, 0, 0], [0, 0, 0]],
    [[0, 0, 0], [digits(1), digits(4), digits(7)], [0, 0, 0]],
    [[0, 0, 0], [0, 0, 0], [digits(1), digits(2), digits(3)]],
  ])
})

test('an unsupported candidate and an impossible line have no exact interpretation pair', () => {
  const domains = [digits(1, 2), digits(4), digits(7)]
  const support = ambiguousLineInterpretationPairSupport(domains)
  assert.deepEqual(ambiguousLineSupport(domains), [digits(1), digits(4), digits(7)])
  assert.equal(support.every(pair => !(pair[0] & digits(2))), true)

  const contradiction = [digits(2), digits(4), digits(7)]
  assert.deepEqual(ambiguousLineSupport(contradiction), [0, 0, 0])
  assert.equal(ambiguousLineInterpretationPairSupport(contradiction).every(pair => pair.every(mask => mask === 0)), true)
})

test('reconstructed ambiguous lines count Renban, German Whispers, and Region Sum interpretations', () => {
  const interpretations = ['renban', 'whispers', 'region-sum'] as const
  const cases = [
    { digits: [1, 2, 3, 4], cells: [2, 12, 22, 32] },
    { digits: [1, 7, 2, 8], cells: [0, 3, 30, 33], closed: true },
    { digits: [1, 8, 4, 5], cells: [0, 1, 3, 4] },
  ]
  for (const { digits: values, cells, closed } of cases) {
    const domains = values.map(digit => digits(digit))
    assert.deepEqual(ambiguousLineSupport(domains, 1, { interpretations, cells, closed }), domains)
  }

  const twoRules = [1, 4, 2, 3].map(digit => digits(digit))
  assert.deepEqual(ambiguousLineSupport(twoRules, 1, {
    interpretations,
    cells: [0, 1, 3, 4],
  }), [0, 0, 0, 0])
})

test('reconstructed ambiguous lines reject a partial assignment that forces two rules', () => {
  const options = {
    interpretations: ['renban', 'whispers', 'region-sum'],
    cells: [0, 1, 3],
  } as const
  const support = ambiguousLineSupport([digits(1), digits(2), digits(3, 4, 5, 6, 7, 8, 9)], 1, options)
  const validSupport = ambiguousLineSupport([digits(1), digits(8), digits(2, 3)], 1, options)

  assert.deepEqual(support, [0, 0, 0])
  assert.deepEqual(validSupport, [digits(1), digits(8), digits(2, 3)])
})

test('game conflict state rejects entries that leave no exact-one line completion', () => {
  const puzzle: VariantPuzzle = {
    version: 1,
    givens: '0'.repeat(81),
    rules: [{ type: 'ambiguous-lines', lines: [{
      cells: [0, 1, 3], exactly: 1, interpretations: ['renban', 'whispers', 'region-sum'],
    }] }],
  }
  const impossible = Array.from('0'.repeat(81))
  impossible[0] = '1'
  impossible[1] = '2'
  const possible = [...impossible]
  possible[1] = '8'

  assert.deepEqual([...conflictsOf(impossible.join(''), puzzle)], [0, 1])
  assert.deepEqual([...conflictsOf(possible.join(''), puzzle)], [])
})

test('the published Group Theory completion satisfies exactly one rule on every line', async () => {
  const imported = await detectPuzzle(groupTheoryCode)
  const solutionText = imported.authoredSolution
  const rule = imported.variant?.puzzle.rules?.find(candidate => candidate.type === 'ambiguous-lines')
  assert.ok(solutionText)
  assert.ok(rule && rule.type === 'ambiguous-lines')

  for (const line of rule.lines) {
    const domains: number[] = line.cells.map((cell: number) => 1 << (Number(solutionText.charAt(cell)) - 1))
    assert.deepEqual(ambiguousLineSupport(domains, line.exactly, {
      interpretations: line.interpretations as readonly ('renban' | 'whispers' | 'region-sum')[],
      cells: line.cells,
      closed: line.closed,
    }), domains)
  }
})
