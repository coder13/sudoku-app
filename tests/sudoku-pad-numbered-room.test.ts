import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import worker from '../cloudflare/pages/_worker.js'
import { validAuthoredArtwork } from '../src/sudoku/authored-artwork.ts'
import { decodeSudokuPadEnvelope } from '../src/sudoku/sized-sudoku-pad.ts'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { readClassicSudokuPad } from '../src/sudoku/puzzle-import/sudoku-pad-classic.ts'
import { fromSudokuPad } from '../src/sudoku/puzzle-import/sudoku-pad.ts'

const code = readFileSync(new URL('./fixtures/sudokupad-clue-quartet-numbered-room.scl', import.meta.url), 'utf8').trim()
const solution = '153629874782354916496718235541236798368197542279845163614572389835961427927483651'

test('imports Numbered Room, alternating parity, inequalities, and shared cells from SudokuPad', async ({ mock }) => {
  const requests: string[] = []
  mock.method(globalThis, 'fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    requests.push(url)
    if (url === 'https://sudokupad.app/api/puzzle/6hzqsmnuuj') return new Response(code)
    return worker.fetch(new Request(new URL(url, 'https://sudoku.example'), init), {}, {})
  })

  const imported = await detectPuzzle('https://sudokupad.app/6hzqsmnuuj')
  assert.deepEqual(requests, ['/api/v1/import/sudokupad/6hzqsmnuuj', 'https://sudokupad.app/api/puzzle/6hzqsmnuuj'])
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, 'Clue Quartet - Numbered Room')
  assert.equal(imported.sizedAuthor, 'Kutsumi Hane')
  assert.equal(imported.givens, '0'.repeat(81))
  assert.equal(imported.authoredSolution, solution)
  assert.ok(validAuthoredArtwork(imported.authoredArtwork))
  assert.equal(imported.authoredArtwork?.length, 14)

  const rules = imported.variant?.puzzle.rules
  assert.deepEqual(rules?.map(rule => rule.type), [
    'numbered-room', 'numbered-room', 'numbered-room', 'numbered-room', 'numbered-room', 'numbered-room', 'numbered-room',
    'inequality', 'inequality',
    'parity-line', 'parity-line', 'parity-line', 'parity-line', 'parity-line',
  ])
  const rooms = rules?.filter(rule => rule.type === 'numbered-room')
  assert.deepEqual(rooms?.map(rule => rule.type === 'numbered-room' && [rule.cells, rule.digit]), [
    [[73, 64, 55, 46, 37, 28, 19, 10, 1], 3],
    [[74, 65, 56, 47, 38, 29, 20, 11, 2], 6],
    [[75, 66, 57, 48, 39, 30, 21, 12, 3], 8],
    [[76, 67, 58, 49, 40, 31, 22, 13, 4], 5],
    [[77, 68, 59, 50, 41, 32, 23, 14, 5], 2],
    [[78, 69, 60, 51, 42, 33, 24, 15, 6], 7],
    [[79, 70, 61, 52, 43, 34, 25, 16, 7], 4],
  ])
  assert.deepEqual(rules?.filter(rule => rule.type === 'inequality'), [
    { type: 'inequality', less: 54, greater: 63 },
    { type: 'inequality', less: 16, greater: 7 },
  ])
  assert.deepEqual(rules?.filter(rule => rule.type === 'parity-line').map(rule => rule.type === 'parity-line' && rule.cells), [
    [17, 26, 35], [27, 18, 9], [36, 45, 55, 56], [44, 53, 61, 60], [66, 67, 68],
  ])
  assert.deepEqual(fromSudokuPad(code).variant?.puzzle, imported.variant?.puzzle)
})

test('rejects Numbered Room markings that disagree with the authored solution', () => {
  const source = decodeSudokuPadEnvelope(code) as Record<string, unknown>
  const changedClue = structuredClone(source)
  const clueOverlays = changedClue.overlays as Record<string, unknown>[]
  clueOverlays[0] = { ...clueOverlays[0], text: 4 }
  assert.throws(() => readClassicSudokuPad(changedClue), /does not satisfy its Numbered Room clue/)

  const changedInequality = structuredClone(source)
  const inequalityOverlays = changedInequality.overlays as Record<string, unknown>[]
  const sign = inequalityOverlays.find(overlay => overlay.text === 'v')!
  Object.assign(sign, { angle: sign.angle === 0 ? 180 : 0 })
  assert.throws(() => readClassicSudokuPad(changedInequality), /does not match its sign|does not satisfy an inequality sign/)

  const changedSharedCell = structuredClone(source)
  const underlays = changedSharedCell.underlays as Record<string, unknown>[]
  underlays[0] = { ...underlays[0], backgroundColor: '#ff0000' }
  assert.throws(() => readClassicSudokuPad(changedSharedCell), /unsupported shared-cell or inequality marking/)
})

test('reads Numbered Room clues from each grid edge', () => {
  const source = decodeSudokuPadEnvelope(code) as Record<string, unknown>
  const top = structuredClone(source)
  const topOverlays = top.overlays as Record<string, unknown>[]
  topOverlays[0] = { ...topOverlays[0], center: [-.5, 1.5], text: 6 }
  const topPuzzle = readClassicSudokuPad(top)
  const topRoom = topPuzzle.variant?.puzzle.rules?.find(rule => rule.type === 'numbered-room')
  assert.deepEqual(topRoom, { type: 'numbered-room', cells: [1, 10, 19, 28, 37, 46, 55, 64, 73], digit: 6 })

  const left = structuredClone(source)
  const leftOverlays = left.overlays as Record<string, unknown>[]
  leftOverlays[0] = { ...leftOverlays[0], center: [.5, -.5], text: 1 }
  const leftPuzzle = readClassicSudokuPad(left)
  const leftRoom = leftPuzzle.variant?.puzzle.rules?.find(rule => rule.type === 'numbered-room')
  assert.deepEqual(leftRoom, { type: 'numbered-room', cells: [0, 1, 2, 3, 4, 5, 6, 7, 8], digit: 1 })

  const right = structuredClone(source)
  const rightOverlays = right.overlays as Record<string, unknown>[]
  rightOverlays[0] = { ...rightOverlays[0], center: [.5, 9.5], text: 9 }
  const rightPuzzle = readClassicSudokuPad(right)
  const rightRoom = rightPuzzle.variant?.puzzle.rules?.find(rule => rule.type === 'numbered-room')
  assert.deepEqual(rightRoom, { type: 'numbered-room', cells: [8, 7, 6, 5, 4, 3, 2, 1, 0], digit: 9 })
})

test('reads horizontal inequalities when the SudokuPad sign turns toward a smaller digit', () => {
  const source = decodeSudokuPadEnvelope(code) as Record<string, unknown>
  const horizontal = structuredClone(source)
  const overlays = horizontal.overlays as Record<string, unknown>[]
  const sign = overlays.find(overlay => overlay.text === 'v' && Array.isArray(overlay.center) && overlay.center[0] === 7)!
  Object.assign(sign, { center: [6.5, 1], angle: 270 })
  const lines = horizontal.lines as Record<string, unknown>[]
  const line = lines.find(mark => mark.color === '#FFFFFF')!
  Object.assign(line, { wayPoints: [[6.5, .5], [6.5, 1.5]] })
  const underlays = horizontal.underlays as Record<string, unknown>[]
  const background = underlays.find(mark => mark.backgroundColor === '#FFFFFF' &&
    Array.isArray(mark.center) && mark.center[0] === 6.5)!
  Object.assign(background, { center: [6.5, 1.5] })

  const puzzle = readClassicSudokuPad(horizontal)
  assert.deepEqual(puzzle.variant?.puzzle.rules?.filter(rule => rule.type === 'inequality'), [
    { type: 'inequality', less: 55, greater: 54 },
    { type: 'inequality', less: 16, greater: 7 },
  ])
})
