import assert from 'node:assert/strict'
import { test } from 'node:test'
import { AMBIGUOUS_LINE_INTERPRETATION_PAIRS, ambiguousLineInterpretationPairSupport, ambiguousLineSupport } from '../src/sudoku/ambiguous-lines.ts'

const digits = (...values: number[]) => values.reduce((mask, digit) => mask | 1 << (digit - 1), 0)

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
