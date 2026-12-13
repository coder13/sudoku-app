import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { prepareImportedPuzzle } from '../src/sudoku/puzzle-preview.ts'
import { makeGame } from '../src/sudoku/game.ts'
import { parsePuzzleExport, puzzleExportText } from '../src/sudoku/puzzle-sharing.ts'
import { readGame } from '../src/sudoku/storage.ts'
import { restoreSizedRuleGame } from '../src/sudoku/sized-rule-game.ts'
import { fpDecompressedPuzzle } from '../src/sudoku/puzzle-import/f-puzzles.ts'
import { kropkiDigitExclusions } from '../src/sudoku/grid.ts'
import { useWasmWorker } from './helpers/wasm-worker.ts'

useWasmWorker()

const code = readFileSync(new URL('./fixtures/sudokupad-stalactites-stalagmites.fpuz', import.meta.url), 'utf8').trim()
const evenKropkiCode = readFileSync(new URL('./fixtures/sudokupad-even-kropki.fpuz', import.meta.url), 'utf8').trim()
const irregularKillerFiveCode = readFileSync(new URL('./fixtures/sudokupad-irregular-killer-5x5.fpuz', import.meta.url), 'utf8').trim()
const irregularKillerSixCode = readFileSync(new URL('./fixtures/sudokupad-irregular-killer-6x6.fpuz', import.meta.url), 'utf8').trim()
const solution = '8614752375238614648127355372184641683257325741682746538118356472'
const evenKropkiSolution = '671384592543291687982756413869543721714829356235617849398165274127438965456972138'
const expected = {
  format: 'SudokuPad',
  givens: '0'.repeat(64),
  grid: { size: 8, boxRows: 2, boxColumns: 4 },
  sizedRules: [
    { type: 'thermometer', cells: [56, 48, 40, 32, 24, 16, 8, 0] },
    { type: 'thermometer', cells: [58, 50, 42, 34, 26, 18] },
    { type: 'thermometer', cells: [62, 54] },
    { type: 'thermometer', cells: [7, 15, 23, 31, 39, 47] },
    { type: 'thermometer', cells: [5, 13, 21, 29] },
    { type: 'thermometer', cells: [59, 51, 43, 35] },
    {
      type: 'kropki',
      consecutive: { pairs: [[9, 17], [10, 11], [41, 40], [12, 4]] },
      ratioTwo: { pairs: [[14, 6]] },
    },
    { type: 'killer-cages', cages: [{ cells: [11, 19], sum: 4 }] },
  ],
  title: 'Stalactites & Stalagmites',
  sizedAuthor: 'Skully571',
  authoredSolution: solution,
}

function snapshot(imported: Awaited<ReturnType<typeof detectPuzzle>>) {
  return {
    format: imported.format,
    givens: imported.givens,
    grid: imported.grid,
    sizedRules: imported.sizedRules,
    title: imported.title,
    sizedAuthor: imported.sizedAuthor,
    authoredSolution: imported.authoredSolution,
  }
}


test('imports F-Puzzles fog fields and cage markers on standard and sized grids', async () => {
  const nine = await detectPuzzle(JSON.stringify({
    size: 9,
    ruleset: 'Normal sudoku rules apply.',
    grid: Array.from({ length: 9 }, () => Array.from({ length: 9 }, () => ({}))),
    fogofwar: ['R5C5'],
    foglight: ['R1C1', 'R9C9'],
    cage: [
      { cells: ['R3C3'], value: 'FOW', fillC: '#ffffff' },
      { cells: ['R2C2'], value: 'FOGLIGHT' },
    ],
  }))
  assert.equal(nine.variant?.id, 'mixed')
  assert.deepEqual([...nine.variant!.fog!.initialCells].sort((a, b) => a - b),
    [0, 10, 11, 12, 19, 20, 21, 28, 29, 30, 31, 32, 39, 40, 41, 48, 49, 50, 80])

  const eightSource: Record<string, unknown> = {
    size: 8,
    ruleset: 'Normal 8x8 sudoku rules apply.',
    grid: Array.from({ length: 8 }, (_, row) => Array.from({ length: 8 }, (_, column) => ({
      region: Math.floor(row / 2) * 2 + Math.floor(column / 4),
    }))),
    fogofwar: ['R1C1'],
  }
  const eight = await detectPuzzle(JSON.stringify(eightSource))
  assert.equal(eight.grid?.size, 8)
  assert.deepEqual(eight.sizedFog?.initialCells, [0, 1, 8, 9])

  await assert.rejects(detectPuzzle(JSON.stringify({
    ...eightSource,
    cage: [{ cells: ['R1C1', 'R1C2'], value: 'FOW' }],
  })), /invalid Fog marker/)
})

test('imports the published 8 × 8 SudokuPad puzzle and keeps its authored solution', async ({ mock }) => {
  const direct = await detectPuzzle(code)
  assert.deepEqual(snapshot(direct), { ...expected, format: 'f-puzzles' })

  const fetcher = mock.method(globalThis, 'fetch', async (url: string) => {
    assert.equal(url, '/api/v1/import/sudokupad/8gr2j6ejjr')
    return Response.json({ code })
  })
  const imported = await detectPuzzle('https://sudokupad.app/8gr2j6ejjr')
  assert.deepEqual(snapshot(imported), expected)

  assert.ok(imported.grid && imported.sizedRules && imported.authoredSolution)
  const sized = restoreSizedRuleGame({
    rules: imported.sizedRules,
    solution: imported.authoredSolution,
    author: imported.sizedAuthor,
  }, imported.grid, imported.givens)
  assert.ok(sized, 'the authored completion satisfies the boxes, thermometers, dots, and cage')

  const game = makeGame('sudokupad-8x8-stalactites-stalagmites', imported.title!, imported.givens, 'imported', Date.now(), imported.grid)
  game.sized = sized
  const restored = readGame(game.id, JSON.stringify(game))
  assert.ok(restored)
  assert.deepEqual(restored.sized, sized)

  const shared = parsePuzzleExport(puzzleExportText(game))
  assert.deepEqual(shared.grid, imported.grid)
  assert.deepEqual(shared.sizedRules, imported.sizedRules)
  assert.equal(shared.sizedAuthor, imported.sizedAuthor)
  assert.equal(fetcher.mock.callCount(), 1)
})

test('imports the published Even Kropki puzzle with all dots, parity clues, and its solution', async ({ mock }) => {
  const direct = await detectPuzzle(evenKropkiCode)
  assert.equal(direct.format, 'f-puzzles')
  assert.equal(direct.title, 'How do you Even Kropki?')
  assert.equal(direct.sizedAuthor, 'The Bard')
  assert.equal(direct.givens, '000004000' + '0'.repeat(26) + '1' + '0'.repeat(9) + '2' + '0'.repeat(35))
  assert.equal(direct.authoredSolution, evenKropkiSolution)

  const rules = direct.variant?.puzzle.rules ?? []
  const odd = rules.find(rule => rule.type === 'parity' && rule.parity === 'odd')
  const even = rules.find(rule => rule.type === 'parity' && rule.parity === 'even')
  assert.ok(odd && odd.type === 'parity')
  assert.ok(even && even.type === 'parity')
  assert.deepEqual(odd.cells, [1, 9, 71, 79, 7, 17, 63, 73, 21, 57, 59, 42, 29, 33, 47])
  assert.deepEqual(even.cells, [0, 10, 8, 80, 70, 64, 72, 16, 68, 77, 4])

  const kropki = rules.find(rule => rule.type === 'kropki')
  const antiKropki = rules.find(rule => rule.type === 'anti-kropki')
  assert.ok(kropki && kropki.type === 'kropki')
  assert.ok(antiKropki && antiKropki.type === 'anti-kropki')
  assert.deepEqual(kropki.consecutive?.pairs, [[30, 31], [32, 31], [22, 31], [36, 27], [6, 15]])
  assert.deepEqual(kropki.ratioTwo?.pairs, [[31, 40], [40, 49]])
  assert.deepEqual(antiKropki.pairs, [[60, 59], [28, 29], [51, 42], [68, 67]])
  assert.equal(kropkiDigitExclusions(rules, 59, 60, 3, 9), (1 << 1) | (1 << 3))

  const fetcher = mock.method(globalThis, 'fetch', async (url: string) => {
    assert.equal(url, '/api/v1/import/sudokupad/i1i2zzq7sg')
    return Response.json({ code: evenKropkiCode })
  })
  const imported = await detectPuzzle('https://sudokupad.app/i1i2zzq7sg')
  assert.equal(imported.format, 'SudokuPad')
  assert.deepEqual(imported.variant?.puzzle, direct.variant?.puzzle)
  assert.equal(imported.authoredSolution, evenKropkiSolution)
  assert.equal(fetcher.mock.callCount(), 1)

  const preview = await prepareImportedPuzzle(evenKropkiCode, [], { deferRating: true })
  assert.deepEqual(preview.game.variant?.puzzle, direct.variant?.puzzle)
  assert.equal(preview.game.variant?.solution, evenKropkiSolution)
  const restored = readGame(preview.game.id, JSON.stringify(preview.game))
  assert.ok(restored)
  assert.deepEqual(restored.variant, preview.game.variant)
  const shared = parsePuzzleExport(puzzleExportText(preview.game))
  assert.deepEqual(shared.variant, { id: 'mixed', puzzle: preview.game.variant!.puzzle })
})

test('rejects Even Kropki imports when red-dot art and rule text disagree', async () => {
  const decoded = fpDecompressedPuzzle(evenKropkiCode.replace(/^fpuz/i, ''))
  assert.ok(decoded)
  const source = JSON.parse(decoded) as {
    ruleset: string
    circle: Record<string, unknown>[]
    [key: string]: unknown
  }
  const [first, ...rest] = source.circle
  assert.ok(first)
  const firstCells = first.cells as string[]

  await assert.rejects(detectPuzzle(JSON.stringify({
    ...source,
    ruleset: source.ruleset.replace(/Anti-Kropki:[^.]*\.?/, ''),
  })), /Anti-Kropki rules that do not match its red dots/)
  await assert.rejects(detectPuzzle(JSON.stringify({
    ...source,
    circle: [{ ...first, baseC: '#ff0000' }, ...rest],
  })), /unsupported Anti-Kropki artwork/)
  await assert.rejects(detectPuzzle(JSON.stringify({
    ...source,
    circle: [{ ...first, cells: ['R1C1', 'R9C9'] }, ...rest],
  })), /Anti-Kropki dot outside neighboring cells/)
  await assert.rejects(detectPuzzle(JSON.stringify({
    ...source,
    circle: [...source.circle, { ...first, cells: [...firstCells].reverse() }],
  })), /repeats an Anti-Kropki dot/)
})

test('rejects 8 × 8 F-Puzzles clues without matching rule text or artwork', async () => {
  const grid = Array.from({ length: 8 }, () => Array.from({ length: 8 }, () => ({})))
  const base = { size: 8, grid, ruleset: 'Normal 8x8 sudoku rules apply.' }
  await assert.rejects(detectPuzzle(JSON.stringify({
    ...base,
    thermometer: [{ lines: [['R1C1', 'R1C2']] }],
  })), /rules that do not match its clues/)

  await assert.rejects(detectPuzzle(JSON.stringify({
    ...base,
    killercage: [{ cells: ['R1C1', 'R1C2'], value: '3' }],
  })), /rules that do not match its clues/)

  await assert.rejects(detectPuzzle(JSON.stringify({
    ...base,
    circle: [{ cells: ['R1C1'] }],
  })), /circle artwork/)
})

test('imports the published 5×5 and 6×6 irregular Killer puzzles with decorative outlines', async ({ mock }) => {
  const sources = new Map([
    ['/api/v1/import/sudokupad/y3ma72nd0h', irregularKillerFiveCode],
    ['/api/v1/import/sudokupad/ch28c6thj3', irregularKillerSixCode],
  ])
  const fetcher = mock.method(globalThis, 'fetch', async (url: string) => {
    const source = sources.get(url)
    assert.ok(source, `unexpected puzzle import request: ${url}`)
    return Response.json({ code: source })
  })

  const fixtures = [
    { code: irregularKillerFiveCode, id: 'y3ma72nd0h', size: 5, cages: 7, decorativeCells: [7, 8] },
    { code: irregularKillerSixCode, id: 'ch28c6thj3', size: 6, cages: 5, decorativeCells: [0, 1, 2] },
  ] as const
  for (const fixture of fixtures) {
    const direct = await detectPuzzle(fixture.code)
    assert.equal(direct.format, 'f-puzzles')
    assert.equal(direct.grid?.size, fixture.size)
    assert.equal(direct.title, `Irregular killer sudokus: ${fixture.size}x${fixture.size}`)
    const directCages = direct.sizedRules?.find(rule => rule.type === 'killer-cages')
    assert.ok(directCages?.type === 'killer-cages')
    assert.equal(directCages.cages.length, fixture.cages)
    assert.ok(!directCages.cages.some(cage =>
      [...cage.cells].sort((a, b) => a - b).join(',') === fixture.decorativeCells.join(',')))

    const published = await detectPuzzle(`https://sudokupad.app/${fixture.id}`)
    assert.equal(published.format, 'SudokuPad')
    assert.equal(published.grid?.size, fixture.size)
    assert.deepEqual(published.sizedRules, direct.sizedRules)
  }
  assert.equal(fetcher.mock.callCount(), 2)

  const decoded = fpDecompressedPuzzle(irregularKillerFiveCode.replace(/^fpuz/i, ''))
  assert.ok(decoded)
  const source = JSON.parse(decoded) as Record<string, unknown>
  await assert.rejects(detectPuzzle(JSON.stringify({ ...source, title: 'Unrelated 5×5 puzzle' })),
    /without a valid sum/)
})
