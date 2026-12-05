import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import worker from '../cloudflare/pages/_worker.js'
import { validAuthoredArtwork } from '../src/sudoku/authored-artwork.ts'
import type { PillDigitSource } from '../src/sudoku/engine.ts'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { fromSudokuPad } from '../src/sudoku/puzzle-import/sudoku-pad.ts'
import { outsideClueLayout } from '../src/sudoku/outside-clues.ts'
import { isPlayablePuzzle } from '../src/sudoku/variants.ts'

const code = readFileSync(new URL('./fixtures/sudokupad-horse-pill-armor.scl', import.meta.url), 'utf8').trim()
const solution = '125473689394168257786529143453917826879246531612385974248791365561834792937652418'

function sourceDigit(source: PillDigitSource, solved: string) {
  if (source.type === 'cell') return Number(solved[source.cell])
  const first = Number(solved[source.cells[0]])
  return Number(solved[source.cells[first - 1]])
}

test('imports Horse Pill Armor from its published SudokuPad link', async ({ mock }) => {
  const requests: string[] = []
  mock.method(globalThis, 'fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    requests.push(url)
    if (url === 'https://sudokupad.app/api/puzzle/hl4ylsm0pi') return new Response(code)
    return worker.fetch(new Request(new URL(url, 'https://sudoku.example'), init), {}, {})
  })

  const imported = await detectPuzzle('https://sudokupad.app/hl4ylsm0pi')
  assert.deepEqual(requests, ['/api/v1/import/sudokupad/hl4ylsm0pi', 'https://sudokupad.app/api/puzzle/hl4ylsm0pi'])
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, 'Horse Pill Armor DLC')
  assert.equal(imported.variant?.author, 'ChinStrap')
  assert.equal(imported.givens, '0'.repeat(68) + '4' + '0'.repeat(12))
  assert.equal(imported.authoredSolution, solution)
  assert.equal(imported.authoredSolutionOnly, true)
  assert.ok(validAuthoredArtwork(imported.authoredArtwork))
  assert.equal(imported.authoredArtwork?.length, 359)

  const puzzle = imported.variant?.puzzle
  assert.ok(puzzle)
  assert.ok(isPlayablePuzzle('mixed', puzzle))
  assert.deepEqual(puzzle.rules?.map(rule => rule.type), [
    'numbered-room', 'numbered-room', 'numbered-room-pill-arrow', 'numbered-room-pill-arrow',
    'numbered-room-pill-arrow', 'numbered-room-pill-arrow',
  ])
  const rooms = puzzle.rules?.filter(rule => rule.type === 'numbered-room')
  assert.deepEqual(rooms?.map(rule => rule.type === 'numbered-room' && [rule.cells, rule.digit]), [
    [Array.from({ length: 9 }, (_, index) => 45 + index), 5],
    [Array.from({ length: 9 }, (_, index) => 53 - index), 5],
  ])
  const outside = outsideClueLayout(rooms)
  assert.deepEqual(outside.clues.map(clue => clue.label), ['5', '5'])
  assert.deepEqual(outside.depths, { top: 0, right: 0.7, bottom: 0, left: 0.7 })

  const arrows = puzzle.rules?.filter(rule => rule.type === 'numbered-room-pill-arrow')
  assert.ok(arrows?.length === 4 && arrows.every(rule => rule.type === 'numbered-room-pill-arrow'))
  assert.deepEqual(arrows.map(rule => rule.shaft.length), [15, 27, 23, 22])
  assert.deepEqual(arrows.map(rule => Number(rule.pill.map(source => sourceDigit(source, solution)).join(''))), [113, 141, 141, 123])
  assert.deepEqual(arrows.map(rule => rule.shaft.reduce((sum, source) => sum + sourceDigit(source, solution), 0)), [113, 141, 141, 123])

  const direct = fromSudokuPad(code)
  assert.deepEqual(direct.variant?.puzzle, puzzle)
})
