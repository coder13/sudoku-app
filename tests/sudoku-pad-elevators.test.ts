import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import worker from '../cloudflare/pages/_worker.js'
import { validAuthoredArtwork } from '../src/sudoku/authored-artwork.ts'
import { decodeSudokuPadEnvelope } from '../src/sudoku/sized-sudoku-pad.ts'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { readClassicSudokuPad } from '../src/sudoku/puzzle-import/sudoku-pad-classic.ts'
import { fromSudokuPad } from '../src/sudoku/puzzle-import/sudoku-pad.ts'
import { reflectVariant } from '../src/sudoku/variant-generation.ts'
import { isPlayablePuzzle } from '../src/sudoku/variants.ts'

const code = readFileSync(new URL('./fixtures/sudokupad-going-up.scl', import.meta.url), 'utf8').trim()
const solution = '572493618368215794419786523853971462947362185621854379236149857795638241184527936'

test('imports Elevators and Numbered Rooms from SudokuPad', async ({ mock }) => {
  const requests: string[] = []
  mock.method(globalThis, 'fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    requests.push(url)
    if (url === 'https://sudokupad.app/api/puzzle/mdp/going-up') return new Response(code)
    return worker.fetch(new Request(new URL(url, 'https://sudoku.example'), init), {}, {})
  })

  const imported = await detectPuzzle('https://sudokupad.app/mdp/going-up')
  assert.deepEqual(requests, ['/api/v1/import/sudokupad/mdp/going-up', 'https://sudokupad.app/api/puzzle/mdp/going-up'])
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, 'Going Up?')
  assert.equal(imported.sizedAuthor, 'FullDeck and Missing a Few Cards')
  assert.equal(imported.givens, '070000000000000000000000500000000000000000000000000070000000000000600000000000000')
  assert.equal(imported.authoredSolution, solution)
  assert.ok(validAuthoredArtwork(imported.authoredArtwork))
  assert.equal(imported.authoredArtwork?.length, 7)
  assert.ok(imported.variant)
  assert.ok(isPlayablePuzzle(imported.variant.id, imported.variant.puzzle))

  const rules = imported.variant.puzzle.rules ?? []
  assert.equal(rules[0].type, 'elevator')
  if (rules[0].type !== 'elevator') throw new Error('Missing Elevator rule.')
  assert.equal(rules[0].direction, 'south')
  assert.deepEqual([...rules[0].cells].sort((a, b) => a - b), [3, 9, 22, 34, 42, 46, 65])
  assert.deepEqual(rules[0].cells.map(cell => Number(solution[cell])), [8, 5, 3, 4, 2, 6, 1])

  const rooms = rules.filter(rule => rule.type === 'numbered-room')
  assert.equal(rooms.length, 9)
  assert.deepEqual(rooms[0], { type: 'numbered-room', cells: [72, 73, 74, 75, 76, 77, 78, 79, 80], digit: 1 })
  assert.deepEqual(rooms[8], { type: 'numbered-room', cells: [0, 1, 2, 3, 4, 5, 6, 7, 8], digit: 9 })
  assert.deepEqual(fromSudokuPad(code).variant?.puzzle, imported.variant.puzzle)
})

test('rejects Elevator markings and clues that disagree with the authored solution', () => {
  const source = decodeSudokuPadEnvelope(code) as Record<string, unknown>
  const duplicate = structuredClone(source)
  const underlays = duplicate.underlays as Record<string, unknown>[]
  underlays[1] = { ...underlays[1], center: underlays[0].center }
  assert.throws(() => readClassicSudokuPad(duplicate), /repeats an Elevator cell or column/)

  const wrongSolution = structuredClone(source)
  const metadata = wrongSolution.metadata as Record<string, unknown>
  const original = metadata.solution as string
  metadata.solution = `${original.slice(0, 22)}9${original.slice(23)}`
  assert.throws(() => readClassicSudokuPad(wrongSolution), /does not satisfy an Elevator clue/)
})

test('reflects Elevator directions with all grid symmetries', () => {
  const transpose: Record<string, string> = { north: 'west', east: 'south', south: 'east', west: 'north' }
  const directions = ['north', 'east', 'south', 'west'] as const
  for (const direction of directions) for (let symmetry = 0; symmetry < 8; symmetry++) {
    let expected = direction
    if (symmetry & 1) expected = transpose[expected] as typeof direction
    if (symmetry & 2) expected = ({ north: 'south', south: 'north', east: 'east', west: 'west' } as const)[expected]
    if (symmetry & 4) expected = ({ north: 'north', south: 'south', east: 'west', west: 'east' } as const)[expected]
    const reflected = reflectVariant({ version: 1, givens: '0'.repeat(81), rules: [
      { type: 'elevator', cells: [0], direction },
    ] }, symmetry)
    assert.equal(reflected.rules?.[0].type === 'elevator' ? reflected.rules[0].direction : undefined, expected)
  }
})
