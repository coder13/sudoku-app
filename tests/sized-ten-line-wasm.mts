import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import lzString from 'lz-string'
import { runEngine } from '../src/sudoku/engine.ts'
import { conflictsOf, enter, makeGame, redo, undo } from '../src/sudoku/game.ts'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { sizedRuleDescriptions, sizedRulePosition, verifySizedRulePuzzle } from '../src/sudoku/sized-rule-game.ts'
import { sizedRuleHintChoices, sizedRuleSolutionTrace } from '../src/sudoku/sized-rule-play.ts'
import { decodeSudokuPadEnvelope } from '../src/sudoku/sized-sudoku-pad.ts'
import { readGame } from '../src/sudoku/storage.ts'
import { publishFixture } from './helpers/shared-puzzle.ts'
import { useWasmWorker } from './helpers/wasm-worker.ts'

const { pure, mixed } = JSON.parse(readFileSync(new URL('./fixtures/sized-ten-lines.json', import.meta.url), 'utf8'))
const answer = '462351315264124536653142541623236415'
const mixedAnswer = '562143431625124536653412245361316254'
const paths = [[11, 17, 23, 29, 35], [16, 22, 28, 34], [0, 1], [7, 8, 14], [20, 26, 32, 33, 27], [31, 30, 24, 18, 25]]
const encode = (data: object) => 'scl' + lzString.compressToBase64(JSON.stringify(data))

useWasmWorker()

test('the original Some Ten Lines link replays to its authored solution without an attached answer', async ({ mock }) => {
  const fetch = mock.method(globalThis, 'fetch', async () => Response.json({ code: pure.code }))
  const authored = await detectPuzzle(pure.url)
  mock.restoreAll()
  assert.equal(fetch.mock.calls[0].arguments[0], '/api/v1/import/sudokupad/jngd241kxl')
  assert.equal(authored.authoredSolution, answer)
  const raw = decodeSudokuPadEnvelope(pure.code) as { metadata: { solution?: string } }
  delete raw.metadata.solution
  const puzzle = await detectPuzzle(encode(raw))
  const { givens, grid, sizedRules: rules, title } = puzzle
  assert.equal(title, 'Some Ten Lines')
  assert.equal(puzzle.authoredSolution, undefined)
  assert.ok(grid && rules)
  assert.deepEqual(grid, { size: 6, boxRows: 2, boxColumns: 3 })
  assert.deepEqual(rules, paths.map(cells => ({ type: 'ten-line', cells, color: '#808080ff' })))
  assert.ok(sizedRuleDescriptions(grid, rules).some(description => /Every cell belongs to one segment/.test(description)))
  const sized = await verifySizedRulePuzzle({ grid, givens, rules })
  assert.equal(sized.solution, answer)
  const fullPath = paths[0].map(cell => Number(answer[cell]))
  assert.deepEqual(fullPath, [4, 6, 2, 3, 5])
  const position = sizedRulePosition(grid, sized, givens)
  const candidates = await runEngine({ type: 'sized-variant', operation: 'candidates', position })
  assert.deepEqual(candidates?.slice(0, 2), [40, 40])
  const hint = (await sizedRuleHintChoices(sized, grid, givens))?.choices.find(choice => choice.technique === 'sized-ten-line')
  assert.match(hint?.evidence?.variant?.reason ?? '', /segment totals of 10/)
  const trace = await sizedRuleSolutionTrace(sized, grid, givens)
  assert.equal(trace.status, 'solved')
  assert.equal(trace.board, answer)
  for (const step of trace.steps) for (const action of step.actions) {
    if ('place' in action) assert.equal(String(action.place.digit), answer[action.place.cell])
    else assert.notEqual(String(action.eliminate.digit), answer[action.eliminate.cell])
  }
  assert.deepEqual(conflictsOf('1' + givens.slice(1), undefined, grid, rules), new Set([0]))
  assert.equal(conflictsOf('4' + givens.slice(1), undefined, grid, rules).size, 0)
  const game = { ...makeGame('some-ten-lines', title, givens, 'imported', 0, grid), sized }
  const progressed = enter(game, [0], 'value', 4)
  assert.equal(undo(progressed).position.entries, game.position.entries)
  assert.equal(redo(undo(progressed)).position.entries, progressed.position.entries)
  assert.deepEqual(readGame(game.id, JSON.stringify(progressed))?.sized, sized)
  const shared = await publishFixture(progressed)
  assert.deepEqual('sixRules' in shared ? shared.sixRules : shared.sizedRules, rules)
})

test('a little tenacity xx combines a Ten Line, black dots, and an independent negative X rule', async () => {
  const { grid, givens, sizedRules: rules, authoredSolution } = await detectPuzzle(mixed.code)
  assert.ok(grid && rules)
  assert.deepEqual(rules, [
    { type: 'ten-line', cells: [30, 25, 20, 15, 10, 5], color: '#808080' },
    { type: 'kropki', ratioTwo: { pairs: [[12, 13], [13, 14], [16, 17], [1, 7], [2, 3]] } },
    { type: 'xv', ten: { pairs: [], negative: true } },
  ])
  assert.equal(authoredSolution, mixedAnswer)
  const sized = await verifySizedRulePuzzle({ grid, givens, rules })
  assert.equal(sized.solution, mixedAnswer)
  for (const rule of rules) {
    const position = sizedRulePosition(grid, { rules: rules.filter(other => other !== rule) }, givens)
    assert.equal(await runEngine({ type: 'sized-variant', operation: 'analyze', position }), 'multiple')
  }
  const trace = await sizedRuleSolutionTrace(sized, grid, givens)
  assert.equal(trace.status, 'solved')
  assert.equal(trace.board, mixedAnswer)
})

test('Ten Lines rejects an ambiguous loop and a V with only an X rule', async () => {
  const loop = decodeSudokuPadEnvelope(pure.code) as { lines: { wayPoints: number[][] }[] }
  loop.lines[2].wayPoints.push(loop.lines[2].wayPoints[0])
  await assert.rejects(detectPuzzle(encode(loop)), /incomplete or invalid lines/)
  const v = decodeSudokuPadEnvelope(mixed.code) as { overlays: unknown[] }
  v.overlays.push({ center: [.5, 1], width: .2, height: .2, rounded: true, text: 'V' })
  await assert.rejects(detectPuzzle(encode(v)), /a V without a matching rule/)
})
