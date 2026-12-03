import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import worker from '../cloudflare/pages/_worker.js'
import { enter } from '../src/sudoku/game.ts'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { prepareImportedPuzzle } from '../src/sudoku/puzzle-preview.ts'
import { parsePuzzleExport, puzzleExportText } from '../src/sudoku/puzzle-sharing.ts'
import { readGame } from '../src/sudoku/storage.ts'
import { sizedDigitExclusions } from '../src/sudoku/grid.ts'
import { useWasmWorker } from './helpers/wasm-worker.ts'

const sourceCode = readFileSync(new URL('./fixtures/sudokupad-detached-regions-seven.scl', import.meta.url), 'utf8').trim()
const solution = '6231745231567446735215147362372415614562377562413'

useWasmWorker()

test('imports Detached Regions of Seven through the published link and keeps its constraints on save and share', async ({ mock }) => {
  const requests: string[] = []
  mock.method(globalThis, 'fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    requests.push(url)
    if (url === 'https://sudokupad.app/api/puzzle/okh6idt7fe') return new Response(sourceCode)
    return worker.fetch(new Request(new URL(url, 'https://sudoku.example'), init), {}, {})
  })

  const imported = await detectPuzzle('https://sudokupad.app/okh6idt7fe')
  assert.deepEqual(requests, ['/api/v1/import/sudokupad/okh6idt7fe', 'https://sudokupad.app/api/puzzle/okh6idt7fe'])
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, 'Detached Regions of Seven')
  assert.equal(imported.sizedAuthor, 'Md88keys')
  assert.equal(imported.givens, '0'.repeat(49))
  assert.deepEqual(imported.grid, {
    size: 7,
    notation: 'zero-based',
    regions: [
      [0, 1, 5, 6, 8, 9, 16], [2, 3, 4, 7, 10, 14, 15], [13, 20, 24, 26, 27, 33, 40],
      [11, 17, 18, 22, 23, 29, 30], [21, 34, 39, 41, 46, 47, 48], [12, 19, 25, 31, 32, 37, 38],
      [28, 35, 36, 42, 43, 44, 45],
    ],
  })
  assert.equal(imported.authoredSolution, solution)
  assert.equal(imported.authoredSolutionOnly, true)

  const rules = imported.sizedRules ?? []
  assert.equal(rules.length, 3)
  const cages = rules.find(rule => rule.type === 'killer-cages')
  const xv = rules.find(rule => rule.type === 'xv')
  const antiSum = rules.find(rule => rule.type === 'anti-sum')
  assert.ok(cages && cages.type === 'killer-cages')
  assert.ok(xv && xv.type === 'xv')
  assert.ok(antiSum && antiSum.type === 'anti-sum')
  assert.equal(cages.allowRepeats, true)
  assert.deepEqual(cages.cages, [
    { cells: [1, 2, 3, 8, 9], sum: 5 }, { cells: [18, 19, 20], sum: 5 },
    { cells: [25, 31, 32], sum: 5 }, { cells: [39, 45, 46, 47], sum: 5 },
    { cells: [30, 37], sum: 5 }, { cells: [28, 35, 36], sum: 5 }, { cells: [15, 22], sum: 5 },
  ])
  assert.deepEqual(xv.ten, { pairs: [[42, 43]], negative: true })
  assert.deepEqual(antiSum, {
    type: 'anti-sum',
    sum: 5,
    except: [[1, 2], [1, 8], [2, 3], [2, 9], [8, 9], [18, 19], [19, 20], [25, 32],
      [31, 32], [39, 46], [45, 46], [46, 47], [30, 37], [28, 35], [35, 36], [15, 22]],
  })
  assert.ok(new Set([1, 2, 3, 8, 9].map(cell => solution[cell])).size < 5,
    'the first source cage repeats digits')
  assert.equal(sizedDigitExclusions([antiSum], 1, 2, 2, 7, 1) & (1 << 4), 0,
    'same-cage V exceptions keep legal candidates')
  assert.notEqual(sizedDigitExclusions([antiSum], 0, 1, 2, 7, 1) & (1 << 4), 0,
    'unexcepted edges still enforce the negative V rule')

  const preview = await prepareImportedPuzzle(sourceCode, [], { deferRating: true })
  assert.deepEqual(preview.game.sized?.rules, rules)
  assert.equal(preview.game.sized?.solution, solution)
  const played = enter(preview.game, [0], 'value', Number(solution[0]))
  assert.equal(played.position.entries[0], solution[0])
  const restored = readGame(played.id, JSON.stringify(played))
  assert.ok(restored)
  assert.deepEqual(restored.sized, played.sized)
  const exported = parsePuzzleExport(puzzleExportText(played))
  assert.deepEqual(exported.grid, imported.grid)
  assert.deepEqual(exported.sizedRules, rules)
})
