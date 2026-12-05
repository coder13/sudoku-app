import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import lzString from 'lz-string'
import { conflictsOf, enter, makeGame, redo, undo } from '../src/sudoku/game.ts'
import { runEngine } from '../src/sudoku/engine.ts'
import { sizedDigitExclusions } from '../src/sudoku/grid.ts'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { prepareSharedPuzzle } from '../src/sudoku/puzzle-preview.ts'
import { publishSharedPuzzle } from '../src/sudoku/puzzle-sharing.ts'
import { isSizedRuleList, sizedRulePosition, verifySizedRulePuzzle } from '../src/sudoku/sized-rule-game.ts'
import { sizedRuleHintChoices, sizedRuleSolutionTrace } from '../src/sudoku/sized-rule-play.ts'
import { readGame } from '../src/sudoku/storage.ts'
import { syncDatabase } from './helpers/sync-database.ts'
import { useWasmWorker } from './helpers/wasm-worker.ts'

const { url, code } = JSON.parse(readFileSync(new URL('./fixtures/sized-nabner.json', import.meta.url), 'utf8'))
const answer = '526314341265163542452136635421214653'
const paths = [[30, 24, 18], [12, 7, 2], [13, 8, 3], [9, 16, 23], [10, 17], [15, 22, 29]]
const nineByNineUrl = 'https://sudokupad.app/ghtic0mwad'
const nineByNineCode = readFileSync(new URL('./fixtures/sudokupad-nabner-9x9.fpuz', import.meta.url), 'utf8').trim()
const nineByNinePaths = [
  [2, 3, 4], [10, 11, 12], [18, 19, 20], [6, 15, 24], [16, 25, 34], [60, 61, 62],
  [70, 69, 68], [76, 77, 78], [56, 65, 74], [46, 55, 64], [54, 45, 36], [26, 35, 44],
]
const decode = () => JSON.parse(lzString.decompressFromBase64(code.slice('fpuz'.length)))
const decodeNineByNine = () => JSON.parse(lzString.decompressFromBase64(nineByNineCode.slice('fpuz'.length)))
const encode = (data: object) => 'fpuz' + lzString.compressToBase64(JSON.stringify(data))

useWasmWorker()

test('the published Nabner SudokuPad link imports every gold line and solves with the full rule', async ({ mock }) => {
  const { sqlite, fetcher } = syncDatabase()
  try {
    const fetch = mock.method(globalThis, 'fetch', async () => Response.json({ code }))
    const imported = await detectPuzzle(url)
    mock.restoreAll()

    assert.equal(fetch.mock.calls[0].arguments[0], '/api/v1/import/sudokupad/dtjn17n3so')
    assert.equal(imported.title, "Nabner's Journeyman")
    assert.equal(imported.sizedAuthor, 'Dicalfalous')
    assert.equal(imported.authoredSolution, answer)
    assert.equal(imported.givens, '000004000060000500000000000000200000')
    assert.deepEqual(imported.grid, { size: 6, boxRows: 2, boxColumns: 3 })
    assert.deepEqual(imported.sizedRules, paths.map(cells => ({ type: 'nabner', cells, color: '#C9C883' })))

    const { grid, givens, sizedRules: rules } = imported
    assert.ok(grid && rules)
    assert.equal(isSizedRuleList(rules, grid), true)
    const puzzle = await verifySizedRulePuzzle({ grid, givens, rules })
    assert.equal(puzzle.solution, answer)
    assert.equal(await runEngine({ type: 'sized-variant', operation: 'analyze', position: sizedRulePosition(grid, { rules }, givens) }), 'unique')
    assert.equal(sizedDigitExclusions(rules, 30, 18, 2, 6), 0b111)
    assert.equal(conflictsOf(givens.slice(0, 18) + '3' + givens.slice(19), undefined, grid, rules).has(30), true)
    assert.equal(conflictsOf(givens.slice(0, 18) + '4' + givens.slice(19), undefined, grid, rules).size, 0)

    const hints = await sizedRuleHintChoices(puzzle, grid, givens)
    assert.ok(hints?.choices.some(choice => choice.technique === 'sized-nabner'))
    const trace = await sizedRuleSolutionTrace(puzzle, grid, givens)
    assert.equal(trace.status, 'solved')
    assert.equal(trace.board, answer)

    const game = { ...makeGame('nabner-journeyman', imported.title ?? '', givens, 'imported', 0, grid), sized: puzzle }
    const progressed = enter(game, [18], 'value', 4)
    assert.equal(undo(progressed).position.entries, game.position.entries)
    assert.equal(redo(undo(progressed)).position.entries, progressed.position.entries)
    assert.deepEqual(readGame(progressed.id, JSON.stringify(progressed))?.sized, puzzle)

    mock.method(globalThis, 'fetch', (path: string | URL | Request, options?: RequestInit) =>
      fetcher(new URL(String(path), 'https://sudoku.test').href, options))
    const shared = await prepareSharedPuzzle(await publishSharedPuzzle(progressed), [], new AbortController().signal)
    assert.deepEqual(shared.game.sized, puzzle)
  } finally {
    mock.restoreAll()
    sqlite.close()
  }
})

test('a 6 × 6 source can combine Nabner lines with black Kropki dots', async () => {
  const raw = decode()
  raw.nabner.splice(1, 1)
  raw.line.splice(1, 1)
  raw.ratio = [{ cells: ['R4C5', 'R4C6'] }]
  raw.ruleset += '\n\nKropki dots: Digits in cells joined by a black dot have a ratio of 1:2.'
  const { grid, givens, sizedRules: rules } = await detectPuzzle(encode(raw))
  assert.ok(grid && rules)
  assert.deepEqual(rules.at(-1), { type: 'kropki', ratioTwo: { pairs: [[22, 23]] } })
  const puzzle = await verifySizedRulePuzzle({ grid, givens, rules })
  assert.equal(puzzle.solution, answer)
  for (const type of ['nabner', 'kropki']) {
    const position = sizedRulePosition(grid, { rules: rules.filter(rule => rule.type !== type) }, givens)
    assert.equal(await runEngine({ type: 'sized-variant', operation: 'analyze', position }), 'multiple')
  }
})

test('the published 9 × 9 SudokuPad Nabner puzzle imports every line and keeps its unique solution', async ({ mock }) => {
  const { sqlite, fetcher } = syncDatabase()
  try {
    const fetch = mock.method(globalThis, 'fetch', async () => Response.json({ code: nineByNineCode }))
    const imported = await detectPuzzle(nineByNineUrl)
    mock.restoreAll()

    assert.equal(fetch.mock.calls[0].arguments[0], '/api/v1/import/sudokupad/ghtic0mwad')
    assert.equal(imported.title, 'Nabner Lines')
    assert.equal(imported.sizedAuthor, 'Bill Murphy')
    assert.equal(imported.authoredSolution, undefined)
    assert.equal(imported.givens, '008020300020500070704000006000000000800000002000000000400000603030005080007080200')
    assert.deepEqual(imported.grid, { size: 9, boxRows: 3, boxColumns: 3 })
    assert.deepEqual(imported.sizedRules, nineByNinePaths.map(cells => ({ type: 'nabner', cells, color: '#C9C883' })))

    const pasted = await detectPuzzle(nineByNineCode)
    const json = await detectPuzzle(JSON.stringify(decodeNineByNine()))
    for (const directImport of [pasted, json]) {
      assert.equal(directImport.givens, imported.givens)
      assert.deepEqual(directImport.grid, imported.grid)
      assert.deepEqual(directImport.sizedRules, imported.sizedRules)
    }

    const { grid, givens, sizedRules: rules } = imported
    assert.ok(grid && rules)
    assert.equal(isSizedRuleList(rules, grid), true)
    const puzzle = await verifySizedRulePuzzle({ grid, givens, rules })
    assert.equal(puzzle.solution.length, 81)
    assert.equal(await runEngine({ type: 'sized-variant', operation: 'analyze', position: sizedRulePosition(grid, { rules }, givens) }), 'unique')

    const game = { ...makeGame('nabner-lines-9x9', imported.title ?? '', givens, 'imported', 0, grid), sized: puzzle }
    const progressed = enter(game, [0], 'value', Number(puzzle.solution[0]))
    assert.equal(undo(progressed).position.entries, game.position.entries)
    assert.equal(redo(undo(progressed)).position.entries, progressed.position.entries)
    assert.deepEqual(readGame(progressed.id, JSON.stringify(progressed))?.sized, puzzle)

    mock.method(globalThis, 'fetch', (path: string | URL | Request, options?: RequestInit) =>
      fetcher(new URL(String(path), 'https://sudoku.test').href, options))
    const shared = await prepareSharedPuzzle(await publishSharedPuzzle(progressed), [], new AbortController().signal)
    assert.deepEqual(shared.game.sized, puzzle)
  } finally {
    mock.restoreAll()
    sqlite.close()
  }
})

test('Nabner import rejects rules text, drawings, and visible cages that disagree with the source rule', async () => {
  const alteredRules = decode()
  alteredRules.ruleset += '\n\nAll Nabner clues are false.'
  await assert.rejects(detectPuzzle(encode(alteredRules)))

  const alteredDrawing = decode()
  alteredDrawing.line[0].lines[0][2] = 'R4C2'
  await assert.rejects(detectPuzzle(encode(alteredDrawing)), /does not match its Nabner clues/)

  const visibleCage = decode()
  visibleCage.cage[0].outlineC = '#000000'
  await assert.rejects(detectPuzzle(encode(visibleCage)), /unsupported cages alongside Nabner lines/)

  const missingDrawing = decode()
  missingDrawing.line.pop()
  await assert.rejects(detectPuzzle(encode(missingDrawing)), /missing a Nabner line drawing/)
})

test('9 × 9 Nabner import rejects changed rules, changed drawings, and unsupported rules', async () => {
  const raw = decodeNineByNine()

  const alteredRules = structuredClone(raw)
  alteredRules.ruleset += ' All green lines also sum to 10.'
  await assert.rejects(detectPuzzle(encode(alteredRules)))

  const alteredDrawing = structuredClone(raw)
  alteredDrawing.line[0].lines[0][2] = 'R2C3'
  await assert.rejects(detectPuzzle(encode(alteredDrawing)), /does not match its Nabner clues/)

  const unsupportedRule = structuredClone(raw)
  unsupportedRule.antiknight = true
  await assert.rejects(detectPuzzle(encode(unsupportedRule)), /not supported yet \(antiknight\)/)
})
