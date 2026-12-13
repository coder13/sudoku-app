import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import lzString from 'lz-string'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { makeGame } from '../src/sudoku/game.ts'
import { parsePuzzleExport, puzzleExportText } from '../src/sudoku/puzzle-sharing.ts'
import { readGame } from '../src/sudoku/storage.ts'
import { decodeSizedSudokuPad, decodeSudokuPadEnvelope } from '../src/sudoku/sized-sudoku-pad.ts'
import { readSizedRuleSudokuPad, readSudokuPadXSumDots } from '../src/sudoku/sized-rule-sudoku-pad.ts'
import { isSizedRuleList, restoreSizedRuleGame, sizedRuleDescriptions, sizedRuleSections } from '../src/sudoku/sized-rule-game.ts'
import { fogRevealPlacements, revealedFogCells } from '../src/sudoku/fog.ts'
import { readClassicSudokuPad } from '../src/sudoku/puzzle-import/sudoku-pad-classic.ts'
import { MemoryStorage } from './helpers/memory-storage.ts'
import { syncDatabase } from './helpers/sync-database.ts'

const metadata = {
  title: 'Shared totals',
  author: 'Test author',
  rules: '* Normal 4x4 Sudoku rules apply: Place the digits 1-4 in each row, column, and region.\n' +
    '* Algebraic Killer Cages: Digits in a cage must not repeat and must sum to the total in the top-left corner of the cage. ' +
    '"n" is a positive integer to be determined by the solver.',
}
const input = {
  id: 'fixture',
  metadata,
  cells: Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => ({}))),
  regions: [
    [[0,0],[0,1],[1,0],[1,1]], [[0,2],[0,3],[1,2],[1,3]],
    [[2,0],[2,1],[3,0],[3,1]], [[2,2],[2,3],[3,2],[3,3]],
  ],
  cages: [{ cells: [[1,0],[1,1]], value: 'n+2' }, { cells: [[2,0]], value: 'n-1' }],
}
const encode = (payload: unknown) => 'scl' + lzString.compressToBase64(JSON.stringify(payload))

function permutations(values: number[]): number[][] {
  if (values.length === 1) return [values]
  return values.flatMap((value, index) => permutations(values.filter((_, other) => other !== index))
    .map(rest => [value, ...rest]))
}

function classicFourByFourSolutions() {
  const rows: number[][] = []
  const solutions: number[][] = []
  const rowPermutations = permutations([1, 2, 3, 4])
  function visit() {
    if (rows.length === 4) {
      solutions.push(rows.flat())
      return
    }
    const rowIndex = rows.length
    for (const row of rowPermutations) {
      if (rows.some(previous => row.some((digit, column) => previous[column] === digit))) continue
      if (rowIndex % 2 === 1) {
        const previous = rows[rowIndex - 1]
        if ([0, 2].some(start => new Set([...previous.slice(start, start + 2), ...row.slice(start, start + 2)]).size !== 4)) continue
      }
      rows.push(row)
      visit()
      rows.pop()
    }
  }
  visit()
  return solutions
}

const easyThermoCode = readFileSync(new URL('./fixtures/sudokupad-easy-thermo-1.scl', import.meta.url), 'utf8').trim()
const slowThermo6x6Code = readFileSync(new URL('./fixtures/sudokupad-slow-thermo-6x6.scl', import.meta.url), 'utf8').trim()
const smallSailboatCode = readFileSync(new URL('./fixtures/sudokupad-small-sailboat.scl', import.meta.url), 'utf8').trim()
const betweenLinesCode = readFileSync(new URL('./fixtures/sized-sudokupad-between-lines.scl', import.meta.url), 'utf8').trim()
const mountainClimbingCode = readFileSync(new URL('./fixtures/sudokupad-mountain-climbing.scl', import.meta.url), 'utf8').trim()
const xSumDotCode = readFileSync(new URL('./fixtures/sized-sudokupad-xsums-white-dots.scl', import.meta.url), 'utf8').trim()
const blackXSumDotCode = readFileSync(new URL('./fixtures/sized-sudokupad-xsums-black.scl', import.meta.url), 'utf8').trim()
const fourByFourCountingCirclesCode = readFileSync(new URL('./fixtures/sudokupad-4x4-counting-circles.scl', import.meta.url), 'utf8').trim()
const dynamicFogCode = readFileSync(new URL('./fixtures/sudokupad-dynamic-fog-f64t773m98.scl', import.meta.url), 'utf8').trim()
const simplyArrowsCode = readFileSync(new URL('./fixtures/sudokupad-simply-arrows.scl', import.meta.url), 'utf8').trim()
const sixBySixQuadsParityCode = readFileSync(new URL('./fixtures/sudokupad-6x6-quads-parity-line.scl', import.meta.url), 'utf8').trim()
const entropyZigzagCode = readFileSync(new URL('./fixtures/sudokupad-entropy-zigzag.scl', import.meta.url), 'utf8').trim()
const afternoonSnackCode = readFileSync(new URL('./fixtures/sudokupad-mini-afternoon-snack.scl', import.meta.url), 'utf8').trim()
const warmUpCode = readFileSync(new URL('./fixtures/sudokupad-4x4-warm-up.scl', import.meta.url), 'utf8').trim()
const weightedLibraCode = readFileSync(new URL('./fixtures/sudoku-pad-weighted-libra.scl', import.meta.url), 'utf8').trim()
const sixtyFourCode = readFileSync(new URL('./fixtures/sudokupad-sixty-four.scl', import.meta.url), 'utf8').trim()
const zipperZipperCode = readFileSync(new URL('./fixtures/sudokupad-zipper-zipper.scl', import.meta.url), 'utf8').trim()
const dominoEffectCode = readFileSync(new URL('./fixtures/sudokupad-domino-effect.scl', import.meta.url), 'utf8').trim()
const pointingKnightsCode = readFileSync(new URL('./fixtures/sudokupad-3-pointing-knights.fpuz', import.meta.url), 'utf8').trim()
const entropyLineExamples = JSON.parse(readFileSync(new URL('./fixtures/sudokupad-entropy-lines.json', import.meta.url), 'utf8')) as {
  examples: { id: string; title: string; code: string }[]
}

test('imports and shares The Domino Effect with its shared algebraic Killer total', async ({ mock }) => {
  const imported = await detectPuzzle(dominoEffectCode)
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, 'The Domino Effect')
  assert.equal(imported.sizedAuthor, 'Fenners')
  assert.deepEqual(imported.grid, { size: 8, boxRows: 2, boxColumns: 4 })
  assert.equal(imported.givens, '0000000000010000000000000000000000000000000000000000000000000000')
  assert.equal(imported.authoredSolution, '6432571875814623126738548345217657186432462375813854126721768345')
  assert.equal(imported.authoredSolutionOnly, true)
  assert.deepEqual(imported.sizedRules?.filter(rule => rule.type === 'anti-king' || rule.type === 'anti-knight'), [
    { type: 'anti-king' }, { type: 'anti-knight' },
  ])
  assert.deepEqual(imported.sizedRules?.find(rule => rule.type === 'kropki'), {
    type: 'kropki', consecutive: { pairs: [[6, 14], [53, 61], [1, 2]] },
  })

  const alternatives = imported.sizedRules?.find(rule =>
    rule.type === 'constraint-alternatives' && rule.family === 'shared-algebraic-killer-total')
  assert.ok(alternatives?.type === 'constraint-alternatives')
  assert.equal(alternatives.choices.length, 13)
  assert.deepEqual(alternatives.choiceLabels, Array.from({ length: 13 }, (_, index) => 'X = ' + (index + 6)))
  assert.deepEqual(alternatives.displayRules?.map(rule => rule.type === 'algebraic-cage' ? [rule.cells, rule.label] : null), [
    [[8, 9, 10], 'X+2'], [[27, 35, 36], 'X+1'], [[54, 55, 63], 'X'], [[33, 41, 49], 'X+3'],
  ])
  assert.deepEqual(alternatives.choices.map(branch => {
    const cages = branch.find(rule => rule.type === 'killer-cages')
    return cages?.type === 'killer-cages' ? cages.cages.map(cage => cage.sum) : []
  }), Array.from({ length: 13 }, (_, index) => {
    const value = index + 6
    return [value + 2, value + 1, value, value + 3]
  }))
  assert.equal(isSizedRuleList(alternatives.displayRules, imported.grid!), false,
    'algebraic cages are display clues, not playable rules')
  assert.equal(isSizedRuleList([{
    ...alternatives,
    choices: [alternatives.displayRules!],
  }], imported.grid!), false, 'algebraic cages cannot appear in alternative branches')

  const solutionDigits = [...imported.authoredSolution!].map(Number)
  const matchingTotals = alternatives.choices.flatMap((branch, index) => {
    const cages = branch.find(rule => rule.type === 'killer-cages')
    return cages?.type === 'killer-cages' && cages.cages.every(cage =>
      cage.cells.reduce((sum, cell) => sum + solutionDigits[cell], 0) === cage.sum) ? [alternatives.choiceLabels?.[index]] : []
  })
  assert.deepEqual(matchingTotals, ['X = 18'])
  assert.ok(restoreSizedRuleGame({
    rules: imported.sizedRules!, solution: imported.authoredSolution!, author: imported.sizedAuthor,
  }, imported.grid!, imported.givens), 'the published solution satisfies one shared total')
  assert.ok(sizedRuleDescriptions(imported.grid!, imported.sizedRules!).some(description =>
    description.includes('same positive integer X')))
  assert.equal(sizedRuleSections(imported.grid!, imported.sizedRules!).find(section =>
    section.id === 'constraint-alternatives')?.title, 'Algebraic Killer Cages')

  const game = makeGame('domino-effect', imported.title!, imported.givens, 'imported', Date.now(), imported.grid!)
  game.sized = { rules: imported.sizedRules!, solution: imported.authoredSolution!, author: imported.sizedAuthor }
  const saved = readGame(game.id, JSON.stringify(game))
  assert.ok(saved)
  assert.deepEqual(saved.sized, game.sized)
  const shared = parsePuzzleExport(puzzleExportText(game))
  assert.deepEqual(shared.sizedRules, imported.sizedRules)

  const fetcher = mock.method(globalThis, 'fetch', async (path: string) => {
    assert.equal(path, '/api/v1/import/sudokupad/bfpzhs4003')
    return Response.json({ code: dominoEffectCode })
  })
  const linked = await detectPuzzle('https://sudokupad.app/bfpzhs4003')
  assert.equal(linked.title, imported.title)
  assert.deepEqual(linked.sizedRules, imported.sizedRules)
  assert.equal(fetcher.mock.callCount(), 1)
})

test('sized SudokuPad definitions retain cage order, labels, offsets, and authored metadata', () => {
  const code = encode(input)
  const decoded = decodeSizedSudokuPad(code)
  assert.equal(decoded.givens, '0'.repeat(16))
  assert.deepEqual(decoded.grid, { size: 4, boxRows: 2, boxColumns: 2 })
  assert.deepEqual(decoded.rules, [
    { type: 'algebraic-cage', cells: [4,5], label: 'n+2', total: { type: 'variable', name: 'n', offset: 2 } },
    { type: 'algebraic-cage', cells: [8], label: 'n-1', total: { type: 'variable', name: 'n', offset: -1 } },
  ])
  assert.equal(decoded.source.code, code)
  assert.equal(decoded.source.rulesText, metadata.rules)
  assert.equal(decoded.source.author, metadata.author)
})

test('#400 imports the original Between Lines export with rectangular box notation and translucent circles', async () => {
  const imported = await detectPuzzle(betweenLinesCode)
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, 'Choose Your Fighter: Between Lines')
  assert.deepEqual(imported.grid, { size: 6, boxRows: 2, boxColumns: 3 })
  assert.equal(imported.givens, '030000000000000000000002000000000000')
  assert.deepEqual(imported.sizedRules, [
    { type: 'between', cells: [16, 22, 28, 34, 33, 27, 21] },
    { type: 'between', cells: [21, 26, 19, 24] },
    { type: 'between', cells: [24, 18, 12, 7] },
    { type: 'between', cells: [7, 8, 9, 4, 5] },
    { type: 'between', cells: [5, 11, 17, 16] },
  ])
  assert.equal(imported.authoredSolution, '634125512364246513351642465231123456')
  assert.equal(imported.authoredSolutionOnly, true)
})

test('#404 imports the original 4 × 4 X-Sum Twins Penpa export and verifies both white dots', async () => {
  const imported = await detectPuzzle(xSumDotCode)
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, '4x4 X-Sum Twins: White Dots')
  assert.equal(imported.sizedAuthor, 'Cale Schoon')
  assert.deepEqual(imported.grid, { size: 4, boxRows: 2, boxColumns: 2 })
  assert.equal(imported.givens, '0'.repeat(16))
  assert.deepEqual(imported.sizedRules, [
    { type: 'x-sum-dot', ends: [{ direction: 'south', index: 1 }, { direction: 'south', index: 2 }], relation: 'consecutive' },
    { type: 'x-sum-dot', ends: [{ direction: 'east', index: 1 }, 4], relation: 'consecutive' },
  ])
  const decoded = decodeSudokuPadEnvelope(xSumDotCode) as Record<string, unknown>
  assert.deepEqual(readSudokuPadXSumDots(decoded), {
    givens: '0'.repeat(16), grid: { size: 4, boxRows: 2, boxColumns: 2 }, sizedRules: imported.sizedRules,
    title: '4x4 X-Sum Twins: White Dots', sizedAuthor: 'Cale Schoon', authoredSolution: '4321213412433412',
    authoredSolutionOnly: true,
  })
})

test('#404 resolves the published X-Sum Twins short link to the same imported rules', async ({ mock }) => {
  const fetcher = mock.method(globalThis, 'fetch', async (url: string) => {
    assert.equal(url, '/api/v1/import/sudokupad/6slam9s9ap')
    return Response.json({ code: xSumDotCode })
  })
  const imported = await detectPuzzle('https://sudokupad.app/6slam9s9ap')
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, '4x4 X-Sum Twins: White Dots')
  assert.equal(imported.sizedAuthor, 'Cale Schoon')
  assert.deepEqual(imported.sizedRules, [
    { type: 'x-sum-dot', ends: [{ direction: 'south', index: 1 }, { direction: 'south', index: 2 }], relation: 'consecutive' },
    { type: 'x-sum-dot', ends: [{ direction: 'east', index: 1 }, 4], relation: 'consecutive' },
  ])
  assert.equal(fetcher.mock.callCount(), 1)
})

test('#404 imports the original 4 × 4 X-Sum Twins Black Dots export', async () => {
  const imported = await detectPuzzle(blackXSumDotCode)
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, '4x4 X-Sum Twins: Black Dots')
  assert.equal(imported.sizedAuthor, 'Cale Schoon')
  assert.deepEqual(imported.grid, { size: 4, boxRows: 2, boxColumns: 2 })
  assert.equal(imported.givens, '0'.repeat(16))
  assert.deepEqual(imported.sizedRules, [
    { type: 'x-sum-dot', ends: [{ direction: 'south', index: 1 }, { direction: 'south', index: 2 }], relation: 'ratio' },
    { type: 'x-sum-dot', ends: [{ direction: 'east', index: 1 }, 4], relation: 'ratio' },
  ])
  assert.equal(imported.authoredSolution, '4231312424131342')
})

test('#404 saves and shares both X-Sum Twins dot relations without losing outside clue endpoints', async () => {
  for (const [id, code] of [['white-dots', xSumDotCode], ['black-dots', blackXSumDotCode]] as const) {
    const imported = await detectPuzzle(code)
    assert.ok(imported.grid && imported.sizedRules && imported.authoredSolution)
    const game = makeGame(`x-sums-${id}`, imported.title!, imported.givens, 'imported', Date.now(), imported.grid)
    game.sized = { rules: imported.sizedRules, solution: imported.authoredSolution, author: imported.sizedAuthor }

    const restored = readGame(game.id, JSON.stringify(game))
    assert.ok(restored, id)
    assert.deepEqual(restored.sized, game.sized, `${id}: saved game`)

    const exported = parsePuzzleExport(puzzleExportText(game))
    assert.deepEqual(exported.grid, imported.grid, `${id}: shared grid`)
    assert.deepEqual(exported.sizedRules, imported.sizedRules, `${id}: shared dot endpoints and relation`)
    assert.equal(exported.sizedAuthor, imported.sizedAuthor, `${id}: shared author`)
  }
})

test('#404 reloads both X-Sum Twins dot relations from the saved puzzle library', async () => {
  const local = new MemoryStorage()
  const keys = ['window', 'localStorage', 'sessionStorage'] as const
  const originals = keys.map(key => Object.getOwnPropertyDescriptor(globalThis, key))
  Object.defineProperties(globalThis, {
    window: { value: {}, configurable: true },
    localStorage: { value: local, configurable: true },
    sessionStorage: { value: new MemoryStorage(), configurable: true },
  })
  try {
    const { roomStore } = await import('../src/sudoku/storage.ts?xsum-twins-library-save')
    for (const [id, code] of [['white-dots', xSumDotCode], ['black-dots', blackXSumDotCode]] as const) {
      const imported = await detectPuzzle(code)
      assert.ok(imported.grid && imported.sizedRules && imported.authoredSolution)
      const game = makeGame(`x-sums-library-${id}`, imported.title!, imported.givens, 'imported', Date.now(), imported.grid)
      game.sized = { rules: imported.sizedRules, solution: imported.authoredSolution, author: imported.sizedAuthor }
      roomStore.add(game)
      roomStore.update(game.id, saved => {
        const cell = imported.givens.indexOf('0')
        const entries = [...saved.position.entries]
        entries[cell] = imported.authoredSolution![cell]
        return {
          ...saved,
          started: true,
          position: { ...saved.position, entries: entries.join('') },
          past: [saved.position],
        }
      })

      const before = roomStore.getSnapshot().games.find(saved => saved.id === game.id)!
      const reloaded = (await import(`../src/sudoku/storage.ts?xsum-twins-library-reload-${id}`)).roomStore.getSnapshot()
      const restored = reloaded.games.find(saved => saved.id === game.id)
      assert.ok(restored, `${id}: imported game survives a library reload`)
      assert.deepEqual(restored.sized, game.sized, `${id}: both outside ends and dot meaning survive reload`)
      assert.deepEqual(restored.position, before.position, `${id}: player entry survives reload`)
      assert.deepEqual(restored.past, before.past, `${id}: undo history survives reload`)
    }
  } finally {
    keys.forEach((key, index) => {
      const descriptor = originals[index]
      if (descriptor) Object.defineProperty(globalThis, key, descriptor)
      else Reflect.deleteProperty(globalThis, key)
    })
  }
})

test('#404 resolves the published black-dot X-Sum Twins short link', async ({ mock }) => {
  const fetcher = mock.method(globalThis, 'fetch', async (url: string) => {
    assert.equal(url, '/api/v1/import/sudokupad/0n497kpnvt')
    return Response.json({ code: blackXSumDotCode })
  })
  const imported = await detectPuzzle('https://sudokupad.app/0n497kpnvt')
  assert.equal(imported.title, '4x4 X-Sum Twins: Black Dots')
  assert.equal(imported.sizedAuthor, 'Cale Schoon')
  assert.deepEqual(imported.sizedRules?.map(rule => rule.type === 'x-sum-dot' ? rule.relation : rule.type), [
    'ratio', 'ratio',
  ])
  assert.equal(imported.authoredSolution, '4231312424131342')
  assert.equal(fetcher.mock.callCount(), 1)
})

test('sized SudokuPad rejects unrepresented rules and geometry', () => {
  assert.throws(() => decodeSizedSudokuPad(encode({ ...input, lines: [{}] })), /unsupported puzzle fields/)
  assert.throws(() => decodeSizedSudokuPad(encode({ ...input, metadata: { ...metadata, rules: metadata.rules + '\n* Antiknight.' } })), /cannot verify/)
  assert.throws(() => decodeSizedSudokuPad(encode({
    ...input, cages: [{ cells: [[0,0]], value: 'log(n)' }],
  })), /unsupported total expression/)
  assert.throws(() => decodeSizedSudokuPad(encode({
    ...input, cages: [{ cells: [[0,0],[0,0]], value: 'n' }],
  })), /same cell twice/)
})

test('published 6 × 6 SudokuPad imports keep their combined rules and authored solutions', async () => {
  const zigZagSnack = await detectPuzzle(slowThermo6x6Code)
  assert.equal(zigZagSnack.format, 'SudokuPad')
  assert.equal(zigZagSnack.title, '6x6 Zig Zag Snack')
  assert.equal(zigZagSnack.givens, '0'.repeat(36))
  assert.deepEqual(zigZagSnack.grid, { size: 6, boxRows: 2, boxColumns: 3 })
  assert.deepEqual(zigZagSnack.sizedRules, [
    { type: 'slow-thermometer', cells: [33, 26, 21, 14, 9, 2] },
    { type: 'slow-thermometer', cells: [32, 27, 20, 15, 8, 3] },
    { type: 'xv', five: { pairs: [[7, 8], [21, 22], [19, 20], [21, 27], [33, 34]] }, ten: { pairs: [[2, 8]] } },
    { type: 'sandwich', direction: 'south', cells: [3, 9, 15, 21, 27, 33], sum: 6 },
  ])
  assert.equal(zigZagSnack.authoredSolution, '326541514632145263632415263154451326')

  const smallSailboat = await detectPuzzle(smallSailboatCode)
  assert.equal(smallSailboat.format, 'SudokuPad')
  assert.equal(smallSailboat.title, 'Small Sailboat')
  assert.deepEqual(smallSailboat.grid, { size: 6, boxRows: 2, boxColumns: 3 })
  assert.deepEqual(smallSailboat.sizedRules, [
    { type: 'thermometer', cells: [24, 31, 32, 33, 34, 29] },
    { type: 'whispers', cells: [26, 20, 14, 8, 2, 7, 12, 13], minDifference: 2 },
    { type: 'whispers', cells: [27, 21, 15, 16], minDifference: 3 },
    { type: 'whispers', cells: [15, 9, 3, 10, 17], minDifference: 3 },
    { type: 'sandwich', direction: 'west', cells: [5, 4, 3, 2, 1, 0], sum: 2 },
  ])
  assert.equal(smallSailboat.authoredSolution, '536214412563365142241635154326623451')

  const source = decodeSudokuPadEnvelope(smallSailboatCode) as { metadata: { rules: string }; [key: string]: unknown }
  assert.throws(() => readSizedRuleSudokuPad({ ...source, metadata: { ...source.metadata,
    rules: `${source.metadata.rules}\n-----German whisper lines:\nTwo cells connected by a German whisper line must have a difference of at least 2.`,
  } }), /authored rules this importer cannot verify/)
})

test('published Mini Kropki and German Whispers imports keep their source rules', async ({ mock }) => {
  const fetcher = mock.method(globalThis, 'fetch', async (path: string) => {
    assert.equal(path, '/api/v1/import/sudokupad/0ofttjtwvv')
    return Response.json({ code: afternoonSnackCode })
  })
  const imported = await detectPuzzle('https://sudokupad.app/0ofttjtwvv')
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, 'Afternoon snack')
  assert.equal(imported.sizedAuthor, 'gUBBLOR')
  assert.equal(imported.givens, '0'.repeat(16))
  assert.deepEqual(imported.grid, { size: 4, boxRows: 2, boxColumns: 2 })
  assert.deepEqual(imported.sizedRules, [
    { type: 'whispers', cells: [8, 5, 6, 3], minDifference: 2 },
    { type: 'whispers', cells: [11, 14], minDifference: 2 },
    { type: 'whispers', cells: [0, 1], minDifference: 2 },
    { type: 'kropki', ratioTwo: { pairs: [[5, 6]] } },
  ])
  assert.equal(imported.authoredSolution, '1432324141232314')
  assert.ok(imported.grid && imported.sizedRules && imported.authoredSolution)

  const sized = restoreSizedRuleGame({
    rules: imported.sizedRules,
    solution: imported.authoredSolution,
    author: imported.sizedAuthor,
  }, imported.grid, imported.givens)
  assert.ok(sized, 'the published solution satisfies all three Whisper paths and the black dot')

  const game = makeGame('sudokupad-mini-afternoon-snack', imported.title!, imported.givens, 'imported', Date.now(), imported.grid)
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

test('published Mini The warm-up imports its Quadruple, parity, and Renban rules', async ({ mock }) => {
  const fetcher = mock.method(globalThis, 'fetch', async (url: string) => {
    assert.equal(url, '/api/v1/import/sudokupad/i0rhb8e13a')
    return Response.json({ code: warmUpCode })
  })
  const imported = await detectPuzzle('https://sudokupad.app/i0rhb8e13a')
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, 'The warm-up')
  assert.equal(imported.sizedAuthor, 'FireTruckFuel')
  assert.equal(imported.givens, '0'.repeat(16))
  assert.deepEqual(imported.grid, { size: 4, boxRows: 2, boxColumns: 2 })
  assert.deepEqual(imported.sizedRules, [
    { type: 'parity-line', cells: [12, 13, 9] },
    { type: 'parity-line', cells: [14, 15, 11] },
    { type: 'renban', cells: [1, 0, 4] },
    { type: 'renban', cells: [3, 2, 6] },
    { type: 'quadruple', topLeft: 5, digits: [1, 1, 3, 3] },
  ])
  assert.equal(imported.authoredSolution, '3421213443121243')
  assert.ok(imported.grid && imported.sizedRules && imported.authoredSolution)

  const sized = restoreSizedRuleGame({
    rules: imported.sizedRules,
    solution: imported.authoredSolution,
    author: imported.sizedAuthor,
  }, imported.grid, imported.givens)
  assert.ok(sized, 'the published solution satisfies each line and Quadruple clue')

  const game = makeGame('sudokupad-mini-the-warm-up', imported.title!, imported.givens, 'imported', Date.now(), imported.grid)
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

test('published 6 × 6 Quads and a Parity Line imports and keeps its solution when saved or shared', async ({ mock }) => {
  const fetcher = mock.method(globalThis, 'fetch', async (url: string) => {
    assert.equal(url, '/api/v1/import/sudokupad/jy5ta2n8p9')
    return Response.json({ code: sixBySixQuadsParityCode })
  })
  const imported = await detectPuzzle('https://sudokupad.app/jy5ta2n8p9')
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, '6x6 Quads and a Parity Line')
  assert.equal(imported.sizedAuthor, 'Rail Man')
  assert.deepEqual(imported.grid, { size: 6, boxRows: 2, boxColumns: 3 })
  assert.equal(imported.givens, '0'.repeat(36))
  assert.deepEqual(imported.sizedRules, [
    { type: 'parity-line', cells: [24, 18, 13, 8, 9, 16, 23, 29] },
    { type: 'thermometer', cells: [30, 31] },
    { type: 'thermometer', cells: [35, 34] },
    { type: 'quadruple', topLeft: 13, digits: [4, 5, 6] },
    { type: 'quadruple', topLeft: 15, digits: [1, 2, 3] },
    { type: 'quadruple', topLeft: 4, digits: [4, 5, 6] },
    { type: 'quadruple', topLeft: 0, digits: [1, 2, 3] },
    { type: 'quadruple', topLeft: 26, digits: [1, 3, 4, 6] },
  ])
  assert.equal(imported.authoredSolution, '234165615243342516156324423651561432')
  assert.ok(imported.grid && imported.sizedRules && imported.authoredSolution)

  const sized = restoreSizedRuleGame({
    rules: imported.sizedRules,
    solution: imported.authoredSolution,
    author: imported.sizedAuthor,
  }, imported.grid, imported.givens)
  assert.ok(sized, 'the authored solution satisfies every imported rule')

  const game = makeGame('sudokupad-6x6-quads-parity-line', imported.title!, imported.givens, 'imported', Date.now(), imported.grid)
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

test('published Entropy Zigzag imports its full 6 × 6 mixed rule set', async ({ mock }) => {
  const fetcher = mock.method(globalThis, 'fetch', async (url: string) => {
    assert.equal(url, '/api/v1/import/sudokupad/ua0shvo1dt')
    return Response.json({ code: entropyZigzagCode })
  })
  const imported = await detectPuzzle('https://sudokupad.app/ua0shvo1dt')
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, 'Entropy Zigzag')
  assert.equal(imported.sizedAuthor, 'Tinnifer')
  assert.equal(imported.givens, '0'.repeat(36))
  assert.deepEqual(imported.grid, { size: 6, boxRows: 2, boxColumns: 3 })
  assert.deepEqual(imported.sizedRules, [
    { type: 'anti-king' },
    { type: 'killer-cages', cages: [{ cells: [4, 5], sum: 6 }, { cells: [24, 30], sum: 6 }] },
    { type: 'entropic', cells: [32, 25, 19, 12, 6, 1], groups: [[1, 2], [3, 4], [5, 6]] },
    { type: 'kropki', consecutive: { pairs: [[34, 35]] } },
  ])
  assert.equal(imported.authoredSolution, '634251125364561423342615213546456132')
  assert.ok(imported.grid && imported.sizedRules && imported.authoredSolution)

  const direct = await detectPuzzle(entropyZigzagCode)
  assert.deepEqual(direct.sizedRules, imported.sizedRules)
  assert.equal(direct.authoredSolution, imported.authoredSolution)

  const sized = restoreSizedRuleGame({
    rules: imported.sizedRules,
    solution: imported.authoredSolution,
    author: imported.sizedAuthor,
  }, imported.grid, imported.givens)
  assert.ok(sized, 'the authored solution satisfies every imported rule')
  const game = makeGame('sudokupad-entropy-zigzag', imported.title!, imported.givens, 'imported', Date.now(), imported.grid)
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

test('published SudokuPad Sixty-Four imports its irregular grid and complete rule set', async ({ mock }) => {
  const fetcher = mock.method(globalThis, 'fetch', async (url: string) => {
    assert.equal(url, '/api/v1/import/sudokupad/blobz/sixty-four')
    return Response.json({ code: sixtyFourCode })
  })
  const imported = await detectPuzzle('https://sudokupad.app/blobz/sixty-four')
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, 'Sixty-Four')
  assert.equal(imported.sizedAuthor, 'Blobz')
  assert.equal(imported.givens, '0'.repeat(64))
  assert.deepEqual(imported.grid, {
    size: 8,
    regions: [
      [0, 1, 8, 9, 16, 17, 24, 25],
      [32, 33, 40, 41, 48, 49, 56, 57],
      [2, 3, 4, 5, 10, 11, 12, 13],
      [18, 19, 26, 27, 34, 35, 42, 43],
      [50, 51, 52, 53, 58, 59, 60, 61],
      [20, 21, 28, 29, 36, 37, 44, 45],
      [6, 7, 14, 15, 22, 23, 30, 31],
      [38, 39, 46, 47, 54, 55, 62, 63],
    ],
  })
  const slowThermometers = imported.sizedRules?.filter(rule => rule.type === 'slow-thermometer') ?? []
  assert.deepEqual(slowThermometers.map(rule => rule.cells), [
    [10, 17, 25, 33, 41, 50, 43, 35, 26],
    [22, 29, 36, 37, 38, 46, 54],
  ])
  const killer = imported.sizedRules?.find(rule => rule.type === 'killer-cages')
  assert.ok(killer)
  assert.deepEqual(killer.cages, [
    { cells: [0, 1], sum: 8 },
    { cells: [2, 3, 4], sum: 18 },
    { cells: [11, 12, 13, 19, 21], sum: 25 },
  ])
  const kropki = imported.sizedRules?.find(rule => rule.type === 'kropki')
  assert.ok(kropki)
  assert.deepEqual(kropki.ratioTwo, { pairs: [[50, 51], [54, 55]] })
  assert.equal(imported.authoredSolution, '3548621748153726715426386281734583274561543618722763518416728453')

  const sized = restoreSizedRuleGame({
    rules: imported.sizedRules!,
    solution: imported.authoredSolution!,
    author: imported.sizedAuthor,
  }, imported.grid!, imported.givens)
  assert.ok(sized, 'the published solution satisfies every imported rule')
  const game = makeGame('sudokupad-sixty-four', imported.title!, imported.givens, 'imported', Date.now(), imported.grid!)
  game.sized = sized
  const reloaded = readGame(game.id, JSON.stringify(game))
  assert.ok(reloaded)
  assert.deepEqual(reloaded.sized, sized)
  const shared = parsePuzzleExport(puzzleExportText(game))
  assert.deepEqual(shared.grid, imported.grid)
  assert.deepEqual(shared.sizedRules, imported.sizedRules)
  assert.equal(shared.sizedAuthor, imported.sizedAuthor)
  assert.equal(fetcher.mock.callCount(), 1)
})

test('#396 imports the published Anti-King and Region Sum combination with its solution annotation', async () => {
  const imported = await detectPuzzle(weightedLibraCode)
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, 'Weighted Libra')
  assert.equal(imported.sizedAuthor, 'vguardiano')
  assert.equal(imported.givens, '000000030060000000000000060030000000')
  assert.deepEqual(imported.grid, { size: 6, boxRows: 2, boxColumns: 3 })
  assert.deepEqual(imported.sizedRules, [
    { type: 'anti-king' },
    { type: 'region-sum', cells: [19, 20, 13, 7, 8, 9, 10, 16, 21, 22] },
    { type: 'region-sum', cells: [25, 26, 27, 28] },
  ])
  assert.equal(imported.authoredSolution, '621345435261216453543126162534354612')

  const source = decodeSudokuPadEnvelope(weightedLibraCode) as Record<string, unknown>
  assert.throws(() => readSizedRuleSudokuPad({ ...source,
    cages: [{ value: 'solution: 123' }],
  }), /unsupported rules or markings/)
})

test('published 6 × 6 Entropic Line imports preserve Anti-King, paths, and authored solutions', async () => {
  const paths = [
    [[32, 25, 19, 12, 6, 1]],
    [[13, 19, 25, 31], [23, 17, 11, 5]],
  ]
  for (const [index, example] of entropyLineExamples.examples.entries()) {
    const imported = await detectPuzzle(example.code)
    assert.equal(imported.format, 'SudokuPad', example.id)
    assert.equal(imported.title, example.title)
    assert.deepEqual(imported.grid, { size: 6, boxRows: 2, boxColumns: 3 })
    if (example.id === 'ua0shvo1dt') assert.ok(imported.sizedRules?.some(rule => rule.type === 'anti-king'), `${example.id} has Anti-King`)
    const entropic = imported.sizedRules?.filter(rule => rule.type === 'entropic') ?? []
    assert.equal(entropic.length, example.id === '590b62qlwt' ? 2 : 1, `${example.id} line count`)
    assert.deepEqual(entropic.map(rule => rule.cells), paths[index])
    assert.ok(entropic.every(rule => rule.type === 'entropic' && rule.groups.flat().length === 6))
    assert.ok(imported.authoredSolution)
  }
})

function thermoExport(boxRows: 2 | 3) {
  const boxColumns = 6 / boxRows
  return {
    id: 'thermometer-fixture',
    metadata: {
      title: 'Straight stretches', author: 'Test author',
      rules: `Normal 6x6 sudoku rules apply. Place the digits 1 to 6 in every row, column and ${boxRows}x${boxColumns} box.\n\n` +
        'Digits along a thermometer strictly increase from bulb to tip.',
    },
    cells: Array.from({ length: 6 }, (_, row) => Array.from({ length: 6 }, (_, column) =>
      row === 0 && column === 0 ? { value: 1 } : {})),
    regions: Array.from({ length: 6 }, (_, box) => Array.from({ length: 6 }, (_, cell) => [
      Math.floor(box / boxRows) * boxRows + Math.floor(cell / boxColumns),
      box % boxRows * boxColumns + cell % boxColumns,
    ])),
    lines: [{ wayPoints: [[0.5, 3.5], [0.5, 0.5]], color: '#ccc', thickness: 19.2 }],
    underlays: [{ center: [0.5, 0.5], rounded: true, width: 0.8, height: 0.8, backgroundColor: '#ccc' }],
  }
}

test('6 × 6 SudokuPad thermometers follow the bulb and fill skipped collinear cells', async () => {
  for (const boxRows of [2, 3] as const) {
    const imported = await detectPuzzle(encode(thermoExport(boxRows)))
    assert.equal(imported.givens, '1' + '0'.repeat(35))
    assert.deepEqual(imported.grid, { size: 6, boxRows, boxColumns: 6 / boxRows })
    assert.deepEqual(imported.sizedRules, [{ type: 'thermometer', cells: [0, 1, 2, 3] }])
    assert.equal(imported.sizedAuthor, 'Test author')
  }
})

test('#394 imports SudokuPad Anti-Knight metadata alongside sized companion rules', async () => {
  const base = thermoExport(2)
  const source = { ...base, metadata: { ...base.metadata, antiknight: true } }
  const imported = await detectPuzzle(encode(source))
  assert.deepEqual(imported.sizedRules, [
    { type: 'anti-knight' },
    { type: 'thermometer', cells: [0, 1, 2, 3] },
  ])
})

test('#394 imports the published 6 × 6 f-puzzles Anti-Knight and Arrow combination', async ({ mock }) => {
  const imported = await detectPuzzle(pointingKnightsCode)
  assert.equal(imported.format, 'f-puzzles')
  assert.equal(imported.title, '3 Pointing Knights')
  assert.equal(imported.sizedAuthor, 'Plok')
  assert.equal(imported.givens, '0'.repeat(36))
  assert.deepEqual(imported.grid, { size: 6, boxRows: 2, boxColumns: 3 })
  assert.deepEqual(imported.sizedRules, [
    { type: 'anti-knight' },
    { type: 'arrow', circle: 18, cells: [13, 8, 3] },
    { type: 'arrow', circle: 28, cells: [21, 14, 7] },
    { type: 'arrow', circle: 32, cells: [27, 22, 17] },
  ])
  assert.equal(imported.authoredSolution, '456321321654612543543216234165165432')

  const fetch = mock.method(globalThis, 'fetch', async (path: string) => {
    assert.equal(path, '/api/v1/import/sudokupad/uzqvdilyi5')
    return Response.json({ code: pointingKnightsCode })
  })
  const linked = await detectPuzzle('https://sudokupad.app/uzqvdilyi5')
  assert.equal(linked.format, 'SudokuPad')
  assert.deepEqual(linked.sizedRules, imported.sizedRules)
  assert.equal(fetch.mock.callCount(), 1)
})

test('#388 imports the published zero-based 10 × 10 Mountain Climbing export', async () => {
  const imported = await detectPuzzle(mountainClimbingCode)
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, 'Mountain Climbing')
  assert.equal(imported.sizedAuthor, 'Fenners')
  assert.equal(imported.givens, '0'.repeat(100))
  assert.deepEqual(imported.grid, { size: 10, boxRows: 2, boxColumns: 5, notation: 'zero-based' })
  const rules = imported.sizedRules ?? []
  assert.deepEqual(rules[0], { type: 'kropki', ratioTwo: { pairs: [[8, 9]] } })
  assert.deepEqual(rules.filter(rule => rule.type === 'adjacent-total'), [
    { type: 'adjacent-total', cells: [61, 62], sum: 5 },
    { type: 'adjacent-total', cells: [57, 58], sum: 5 },
    { type: 'adjacent-total', cells: [13, 23], sum: 5 },
    { type: 'adjacent-total', cells: [3, 4], sum: 5 },
    { type: 'adjacent-total', cells: [90, 91], sum: 5 },
  ])
  const arrows = rules.filter(rule => rule.type === 'arrow')
  assert.equal(arrows.length, 10)
  assert.deepEqual(arrows[0], {
    type: 'arrow', circle: 80,
    cells: [71, 61, 52, 42, 33, 23, 14, 4, 5, 15, 26, 36, 47, 57, 68, 78, 89],
  })
  assert.equal(arrows[0].cells.length, 17)
  assert.equal(arrows[6].circle, arrows[7].circle, 'two arrow shafts share their authored bulb')
  assert.equal(imported.authoredSolution?.length, 100)
})

test('#439 parses the published 6 × 6 10K product cage and corner requirement', async () => {
  const code = readFileSync(new URL('./fixtures/sudokupad-10k.scl', import.meta.url), 'utf8').trim()
  const imported = await detectPuzzle(code)
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, '10K')
  assert.equal(imported.authoredSolution, '314265265314652143143652431526526431')
  assert.deepEqual(imported.grid, { size: 6, boxRows: 2, boxColumns: 3 })
  assert.deepEqual(imported.sizedRules, [
    { type: 'product-cage', cells: [8, 10, 13, 14, 15, 16, 22, 26, 27, 28], product: 10_000, color: '#ffbfffff' },
    { type: 'digit-count', cells: [0, 5, 30, 35], digit: 3, minimum: 1 },
  ])
})

test('the direct sized importer still reads the saved Clockwork SCL export', async () => {
  const code = readFileSync(new URL('./fixtures/sudokupad-clockwork-counting-circles.scl', import.meta.url), 'utf8').trim()
  const imported = readSizedRuleSudokuPad(decodeSudokuPadEnvelope(code) as Record<string, unknown>)
  assert.equal(imported.title, 'Clockwork')
  assert.equal(imported.sizedAuthor, 'shamShaman')
  assert.equal(imported.givens, '000010000080000020000000000000000000700000003000090000008000200060001040000050000')
  assert.equal(imported.authoredSolution, '623514897584379621971268354219436785745182963836795412158643279367921548492857136')
  assert.deepEqual(imported.grid, { size: 9, boxRows: 3, boxColumns: 3 })

  const rule = imported.sizedRules?.find(rule => rule.type === 'constraint-alternatives' && rule.family === 'counting-circles')
  assert.ok(rule?.type === 'constraint-alternatives')
  assert.equal(rule.choices.length, 23)
  const circleMarks = rule.displayRules?.find(mark => mark.type === 'digit-restriction')
  assert.ok(circleMarks?.type === 'digit-restriction')
  assert.deepEqual(circleMarks, {
    type: 'digit-restriction',
    cells: [0, 4, 8, 25, 15, 11, 19, 36, 72, 55, 65, 80, 69, 61, 76, 37, 47, 48, 30, 32, 50, 33, 43],
    digits: [1, 2, 3, 4, 5, 6, 7, 8, 9],
    shape: 'circle',
  })

  const circleCounts = Array(9).fill(0) as number[]
  for (const cell of circleMarks.cells) circleCounts[Number(imported.authoredSolution![cell]) - 1]++
  const circleDigits = circleCounts.flatMap((count, index) => count ? [index + 1] : [])
  assert.deepEqual(circleDigits, [1, 4, 5, 6, 7])
  assert.deepEqual(circleCounts, [1, 0, 0, 4, 5, 6, 7, 0, 0])
  const matchingBranches = rule.choices.filter(branch => {
    const restriction = branch.find(choice => choice.type === 'digit-restriction')
    const counts = branch.filter(choice => choice.type === 'digit-count')
    return restriction?.type === 'digit-restriction' && restriction.digits.join(',') === circleDigits.join(',') &&
      counts.map(choice => choice.digit).sort((a, b) => a - b).every((digit, index) => digit === circleDigits[index]) &&
      counts.length === circleDigits.length
  })
  assert.equal(matchingBranches.length, 1)
  const selectedRestriction = matchingBranches[0].find(choice => choice.type === 'digit-restriction')
  assert.ok(selectedRestriction?.type === 'digit-restriction')
  assert.deepEqual(selectedRestriction.digits, circleDigits)

  const description = 'A digit in a circle indicates exactly how many circles contain that digit.'
  assert.ok(sizedRuleDescriptions(imported.grid!, imported.sizedRules!).includes(description))
  assert.equal(sizedRuleSections(imported.grid!, imported.sizedRules!).find(section => section.id === 'constraint-alternatives')?.title, 'Counting Circles')

  const sized = restoreSizedRuleGame({ rules: imported.sizedRules!, solution: imported.authoredSolution! }, imported.grid!, imported.givens)
  assert.ok(sized, 'the saved solution satisfies one exact Counting Circles digit set')
  assert.equal(restoreSizedRuleGame({ rules: [{ type: 'digit-count', cells: circleMarks.cells, digit: 2, minimum: 2, maximum: 2 }],
    solution: imported.authoredSolution! }, imported.grid!, imported.givens), undefined,
  'saved solutions must satisfy exact digit counts')
  const game = makeGame('sudokupad-counting-circles', imported.title!, imported.givens, 'imported', Date.now(), imported.grid!)
  game.sized = sized
  const restored = readGame(game.id, JSON.stringify(game))
  assert.ok(restored)
  assert.deepEqual(restored.sized, sized)
  const shared = parsePuzzleExport(puzzleExportText(game))
  assert.deepEqual(shared.sizedRules, imported.sizedRules)
})

test('imports the published 4 × 4 Introduction to Counting Circles puzzle', async ({ mock }) => {
  const imported = await detectPuzzle(fourByFourCountingCirclesCode)
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, 'Introduction to Counting Circles')
  assert.equal(imported.sizedAuthor, 'Michael Lefkowitz')
  assert.deepEqual(imported.grid, { size: 4, boxRows: 2, boxColumns: 2 })
  assert.equal(imported.authoredSolution, '3421124341322314')
  assert.equal(imported.givens, '0'.repeat(16))
  assert.deepEqual(imported.sizedRules, [{
    type: 'constraint-alternatives',
    family: 'counting-circles',
    choices: [[
      { type: 'digit-restriction', cells: [12, 8, 15, 7, 6, 13, 5, 0, 1], digits: [2, 3, 4], shape: 'circle' },
      { type: 'digit-count', cells: [12, 8, 15, 7, 6, 13, 5, 0, 1], digit: 2, minimum: 2, maximum: 2 },
      { type: 'digit-count', cells: [12, 8, 15, 7, 6, 13, 5, 0, 1], digit: 3, minimum: 3, maximum: 3 },
      { type: 'digit-count', cells: [12, 8, 15, 7, 6, 13, 5, 0, 1], digit: 4, minimum: 4, maximum: 4 },
    ]],
    displayRules: [{
      type: 'digit-restriction', cells: [12, 8, 15, 7, 6, 13, 5, 0, 1],
      digits: [1, 2, 3, 4], shape: 'circle',
    }],
  }])
  assert.ok(restoreSizedRuleGame({ rules: imported.sizedRules!, solution: imported.authoredSolution! }, imported.grid!, imported.givens))

  const game = makeGame('sudokupad-counting-circles-mini', imported.title!, imported.givens, 'imported', Date.now(), imported.grid!)
  game.sized = { rules: imported.sizedRules!, solution: imported.authoredSolution!, author: imported.sizedAuthor }
  const restored = readGame(game.id, JSON.stringify(game))
  assert.ok(restored)
  assert.deepEqual(restored.sized, game.sized)
  assert.deepEqual(parsePuzzleExport(puzzleExportText(game)).sizedRules, imported.sizedRules)

  const fetcher = mock.method(globalThis, 'fetch', async (url: string) => {
    assert.equal(url, '/api/v1/import/sudokupad/etg05f8sm8')
    return Response.json({ code: fourByFourCountingCirclesCode })
  })
  const linked = await detectPuzzle('https://sudokupad.app/etg05f8sm8')
  assert.deepEqual(linked.sizedRules, imported.sizedRules)
  assert.equal(fetcher.mock.callCount(), 1)
})

test('rejects malformed 4 × 4 Counting Circles marks and examples', async () => {
  const source = decodeSudokuPadEnvelope(fourByFourCountingCirclesCode) as Record<string, unknown>
  const metadata = source.metadata as Record<string, unknown>
  const underlays = source.underlays as Record<string, unknown>[]
  await assert.rejects(detectPuzzle(encode({
    ...source,
    underlays: underlays.map((underlay, index) => index === 0 ? { ...underlay, borderColor: '#ffffff' } : underlay),
  })), /Counting Circles are missing or unsupported/)
  await assert.rejects(detectPuzzle(encode({
    ...source,
    underlays: underlays.map((underlay, index) => index === 0 ? { ...underlay, width: .81 } : underlay),
  })), /Counting Circles are missing or unsupported/)
  await assert.rejects(detectPuzzle(encode({
    ...source,
    underlays: underlays.map((underlay, index) => {
      if (index !== 0) return underlay
      const missingBorder = { ...underlay }
      delete missingBorder.borderColor
      return missingBorder
    }),
  })), /Counting Circles are missing or unsupported/)
  await assert.rejects(detectPuzzle(encode({
    ...source,
    metadata: { ...metadata, rules: String(metadata.rules).replace('exactly two 2s', 'exactly three 2s') },
  })), /unsupported Counting Circles rules/)
})

test('#439 parses an exact zero-product cage on a zero-based grid', async () => {
  const size = 6
  const source = {
    metadata: {
      title: 'Zero Product',
      rules: 'Normal 6x6 sudoku rules apply, using the digits 0-5. Place the digits 0-5 once in every row, column, and 2x3 box.\n\n' +
        'The product of the digits inside the cage is equal to 0. Digits can repeat within the cage if allowed by other rules.',
    },
    cells: Array.from({ length: size }, () => Array.from({ length: size }, () => ({}))),
    regions: Array.from({ length: size }, (_, box) => Array.from({ length: size }, (_, cell) => [
      Math.floor(box / 2) * 2 + Math.floor(cell / 3), box % 2 * 3 + cell % 3,
    ])),
    cages: [{ cells: [[0,0],[1,1]], value: '0' }],
    underlays: [[0,0],[1,1]].map(([row, column]) => ({
      center: [row + .5, column + .5], width: 1, height: 1, backgroundColor: '#ffbfffff',
    })),
  }
  const imported = await detectPuzzle(encode(source))
  assert.deepEqual(imported.grid, { size: 6, boxRows: 2, boxColumns: 3, notation: 'zero-based' })
  assert.deepEqual(imported.sizedRules, [{ type: 'product-cage', cells: [0, 7], product: 0, color: '#ffbfffff' }])

  const positive = await detectPuzzle(encode({
    ...source,
    metadata: { ...source.metadata, rules: source.metadata.rules.replace('equal to 0.', 'equal to 1.') },
    cages: [{ cells: [[0,0],[1,1]], value: '1' }],
  }))
  assert.deepEqual(positive.sizedRules, [{ type: 'product-cage', cells: [0, 7], product: 1, color: '#ffbfffff' }])
})

test('#388 synthetic zero-based export parses a 17-cell Arrow and colored companion pairs', () => {
  const size = 10
  const source = {
    metadata: {
      rules: 'Normal 10x10 sudoku rules apply, using the digits 0-9. Place the digits 0-9 once in every row, column, and 2x5 box. ' +
        'Arrows: Digits on an arrow must sum to the digit in the bulb. The Sun: Digits separated by the yellow sun must be in a 1:2 ratio. ' +
        'Falling Rocks: Digits separated by grey rocks must sum to 5.',
    },
    cells: Array.from({ length: size }, () => Array.from({ length: size }, () => ({}))),
    regions: Array.from({ length: size }, (_, box) => Array.from({ length: size }, (_, cell) => [
      Math.floor(box / 2) * 2 + Math.floor(cell / 5), box % 2 * 5 + cell % 5,
    ])),
    arrows: [{ wayPoints: [[0.5, 0.65], ...Array.from({ length: 9 }, (_, column) => [0.5, column + 1.5]),
      ...Array.from({ length: 8 }, (_, column) => [1.5, 9.5 - column])], color: '#123456', thickness: 0.1, headLength: 0.2 }],
    overlays: [
      { center: [0.5, 0.5], width: 0.4, height: 0.4, rounded: true, backgroundColor: '#ffffffff', borderColor: '#123456' },
      { center: [0.5, 2], width: 0.3, height: 0.3, rounded: true, backgroundColor: '#ffc50dff' },
      { center: [0.5, 3], width: 0.3, height: 0.3, rounded: true, backgroundColor: '#b6b39aff' },
    ],
  }

  const imported = readSizedRuleSudokuPad(source)
  assert.deepEqual(imported.grid, { size: 10, boxRows: 2, boxColumns: 5, notation: 'zero-based' })
  assert.deepEqual(imported.sizedRules, [
    { type: 'kropki', ratioTwo: { pairs: [[1, 2]] } },
    { type: 'adjacent-total', cells: [2, 3], sum: 5 },
    { type: 'arrow', circle: 0, cells: [1, 2, 3, 4, 5, 6, 7, 8, 9, 19, 18, 17, 16, 15, 14, 13, 12] },
  ])
})

test('#87 imports an f-puzzles Jigsaw and Anti-Knight combination without dropping either rule', async () => {
  const decoded = lzString.decompressFromBase64(pointingKnightsCode.slice(4))
  assert.ok(decoded)
  const source = JSON.parse(decoded)
  delete source.arrow
  source.ruleset = 'Normal irregular 6x6 Antiknight Sudoku rules apply.'
  source.solution = Array.from('456321321654612543543216234165165432', Number)
  for (const row of source.grid) for (const [column, cell] of row.entries()) cell.region = column

  const code = 'fpuz' + lzString.compressToBase64(JSON.stringify(source))
  const imported = await detectPuzzle(code)
  assert.deepEqual(imported.grid, {
    size: 6,
    regions: Array.from({ length: 6 }, (_, column) => Array.from({ length: 6 }, (_, row) => row * 6 + column)),
  })
  assert.deepEqual(imported.sizedRules, [{ type: 'anti-knight' }])
  assert.equal(imported.authoredSolution, '456321321654612543543216234165165432')

  source.antiknight = false
  await assert.rejects(detectPuzzle('fpuz' + lzString.compressToBase64(JSON.stringify(source))), /Anti-Knight metadata/)
})

test('Easy Thermo 1 imports its original wording and named publication link', async ({ mock }) => {
  const imported = await detectPuzzle(easyThermoCode)
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.givens, '0'.repeat(16))
  assert.deepEqual(imported.grid, { size: 4, boxRows: 2, boxColumns: 2 })
  assert.deepEqual(imported.sizedRules, [
    { type: 'thermometer', cells: [8, 4, 5] },
    { type: 'thermometer', cells: [13, 14, 15] },
  ])
  assert.equal(imported.title, 'Easy Thermo 1')
  assert.equal(imported.sizedAuthor, 'addie')

  const classic = classicFourByFourSolutions()
  assert.equal(classic.length, 288)
  const thermometers = imported.sizedRules!.filter(rule => rule.type === 'thermometer')
  const matching = classic.filter(solution => thermometers.every(rule =>
    rule.cells.every((cell, index) => index === 0 || solution[rule.cells[index - 1]] < solution[cell])))
  assert.deepEqual(matching.map(solution => solution.join('')), ['1234341223414123'])
  assert.equal(imported.authoredSolution, matching[0].join(''))

  const source = JSON.parse(lzString.decompressFromBase64(easyThermoCode.slice(3))!)
  const slowThermo = encode({ ...source,
    metadata: { ...source.metadata, rules: source.metadata.rules.replace('increase from bulb to tip', 'increase or stay the same from bulb to tip') },
  })
  await assert.rejects(detectPuzzle(slowThermo), /authored rules this importer cannot verify/)

  const fetch = mock.method(globalThis, 'fetch', async (path: string) => {
    assert.ok([
      '/api/v1/import/sudokupad/rin34es86q',
      '/api/v1/import/sudokupad/james-sinclair/easy-thermo-1',
    ].includes(path))
    return Response.json({ code: easyThermoCode })
  })
  const shortLink = await detectPuzzle('https://sudokupad.app/rin34es86q')
  assert.deepEqual(shortLink.sizedRules, imported.sizedRules)
  const linked = await detectPuzzle('https://sudokupad.app/james-sinclair/easy-thermo-1?setting-hidecolours=1')
  assert.equal(linked.title, 'Easy Thermo 1')
  assert.equal(linked.sizedAuthor, 'addie')
  assert.deepEqual(linked.sizedRules, imported.sizedRules)
  assert.equal(fetch.mock.callCount(), 2)
})

test('compact SudokuPad thermometers can use a darker bulb and still follow its endpoint', async () => {
  const makeExport = (bulb: string, clause: string) => 'scl' + lzString.compressToBase64(String.raw`{
    ce:[[,,,],[,,,],[,,,],[,,,]],
    re:[[[0,0],[0,1],[1,0],[1,1]],[[0,2],[0,3],[1,2],[1,3]],[[2,0],[2,1],[3,0],[3,1]],[[2,2],[2,3],[3,2],[3,3]]],
    ca:[{v:'rules: SUDOKU\n- Fill the grid with the digits 1-4 so that no digit repeats in a row, column, or box.\n\nTHERMOMETER\n- ${clause}'}],
    l:[{wp:[[0.5,0.5],[2.5,0.5]],c:'#ccc',th:19}],
    u:[{stroke:'none',ct:[2.5,0.5],w:0.8,h:0.8,r:t,c2:'${bulb}'}]
  }`)
  const strict = 'Digits increase in value along a thermometer, starting from the bulb end.'
  const imported = await detectPuzzle(makeExport('#999', strict))
  assert.deepEqual(imported.sizedRules, [{ type: 'thermometer', cells: [8, 4, 0] }])
  await assert.rejects(detectPuzzle(makeExport('#f00', strict)), /exactly one end/)
  await assert.rejects(detectPuzzle(makeExport('#999', 'Digits can stay the same along a thermometer.')), /authored rules/)
})

test('6 × 6 SudokuPad rejects ambiguous bulbs, unknown companion rules, and altered region geometry', async () => {
  const source = thermoExport(2)
  await assert.rejects(detectPuzzle(encode({ ...source,
    underlays: [{ ...source.underlays[0], center: [0.5, 1.5] }],
  })), /exactly one end/)
  await assert.rejects(detectPuzzle(encode({ ...source,
    lines: [{ ...source.lines[0], wayPoints: [[0.5, 0.5], [1.5, 3.5]] }],
  })), /ambiguous line segment/)
  await assert.rejects(detectPuzzle(encode({ ...source,
    metadata: { ...source.metadata, rules: source.metadata.rules + '\n\nKnight moves have different digits.' },
  })), /authored rules/)
  await assert.rejects(detectPuzzle(encode({ ...source, overlays: [{}] })), /unsupported rules or markings/)
  source.regions[0][0] = source.regions[1][0]
  await assert.rejects(detectPuzzle(encode(source)), /share a cell/)
})

test('6 × 6 SudokuPad lines combine Renban with a thermometer and expand skipped cells', async () => {
  const source = thermoExport(3)
  const pink = { wayPoints: [[1.5, 0.5], [1.5, 2.5]], color: '#f067f0ff', thickness: 19.2 }
  const clause = 'Digits along a pink line form a set of non-repeating consecutive digits in any order.'
  const imported = await detectPuzzle(encode({ ...source, lines: [pink, ...source.lines],
    metadata: { ...source.metadata, rules: source.metadata.rules + '\n\n' + clause } }))
  assert.deepEqual(imported.sizedRules, [
    { type: 'renban', cells: [6, 7, 8] },
    { type: 'thermometer', cells: [0, 1, 2, 3] },
  ])
  const pure = await detectPuzzle(encode({ ...source, lines: [pink], underlays: [],
    metadata: { ...source.metadata, rules: source.metadata.rules.split('\n\n')[0] + '\n\n' + clause } }))
  assert.deepEqual(pure.sizedRules, [{ type: 'renban', cells: [6, 7, 8] }])
})

test('6 × 6 SudokuPad splits a closed Between stroke at marked endpoint circles', async () => {
  const source = thermoExport(2)
  const path = [0, 1, 2, 3, 4, 5, 11, 17, 23, 29, 35, 34, 33, 32, 31, 30, 24, 18, 12, 6, 0]
  const toPoint = (cell: number) => [Math.floor(cell / 6) + .5, cell % 6 + .5]
  const circles = [0, 4, 23, 33, 24].map(cell => ({
    center: toPoint(cell), width: .4, height: .4, rounded: true,
    backgroundColor: '#fff', borderColor: '#ccc',
  }))
  const imported = await detectPuzzle(encode({
    ...source,
    metadata: { ...source.metadata, rules: source.metadata.rules.split('\n\n')[0] +
      ' Between Lines: Digits along a grey line must be strictly between the digits in two connected circles.' },
    lines: [{ wayPoints: [toPoint(path[0]), toPoint(path[5]), toPoint(path[10]), toPoint(path[15]), toPoint(path[20])], color: '#ccc', thickness: 4 }],
    underlays: [], overlays: circles,
  }))
  assert.deepEqual(imported.sizedRules, [
    { type: 'between', cells: [0, 1, 2, 3, 4] },
    { type: 'between', cells: [4, 5, 11, 17, 23] },
    { type: 'between', cells: [23, 29, 35, 34, 33] },
    { type: 'between', cells: [33, 32, 31, 30, 24] },
    { type: 'between', cells: [24, 18, 12, 6, 0] },
  ])
})

test('6 × 6 SudokuPad splits open Between paths and rejects unmatched endpoint circles', async () => {
  const source = thermoExport(2)
  const metadataWithBetween = { ...source.metadata, rules: source.metadata.rules.split('\n\n')[0] +
    ' Between Lines: Digits along a grey line must be strictly between the digits in two connected circles.' }
  const circle = (cell: number) => ({ center: [Math.floor(cell / 6) + .5, cell % 6 + .5],
    width: .4, height: .4, rounded: true, backgroundColor: '#fff', borderColor: '#ccc' })
  const line = { wayPoints: [[.5, .5], [.5, 4.5]], color: '#ccc', thickness: 4 }
  const valid = await detectPuzzle(encode({ ...source, metadata: metadataWithBetween, lines: [line], underlays: [],
    overlays: [circle(0), circle(2), circle(4)] }))
  assert.deepEqual(valid.sizedRules, [
    { type: 'between', cells: [0, 1, 2] }, { type: 'between', cells: [2, 3, 4] },
  ])
  await assert.rejects(detectPuzzle(encode({ ...source, metadata: metadataWithBetween, lines: [line], underlays: [],
    overlays: [circle(0), circle(2), circle(4), circle(5)] })), /circle|marked/)
})

test('compact SudokuPad retains empty cells, escaped metadata, and drawing layers', () => {
  const encoded = 'scl' + lzString.compressToBase64("{id:'compact',ca:[{v:'author: A\\'B'},{v:'rules: First\\nSecond'}],ce:[[,{v:3},,]],cs:50,u:[{ct:[0.5,0.5],r:t,c2:#0}],o:[{ct:[1,0.5],c1:#F,c2:001122}]}")
  const decoded = decodeSudokuPadEnvelope(encoded) as Record<string, unknown>
  assert.deepEqual(decoded.cells, [[{}, { value: 3 }, {}, {}]])
  assert.deepEqual(decoded.metadata, { author: "A'B", rules: 'First\nSecond' })
  const titledCages = decodeSudokuPadEnvelope('scl' + lzString.compressToBase64(
    "{id:'compact',metadata:{t:'Sixty-Four',author:'Blobz'},ce:[[,,]],ca:[{ce:[[0,0],[0,1]],v:8,unique:t}]}"
  )) as Record<string, unknown>
  assert.deepEqual(titledCages.metadata, { title: 'Sixty-Four', author: 'Blobz' })
  assert.deepEqual(titledCages.cages, [{ cells: [[0, 0], [0, 1]], value: 8, unique: true }])
  assert.deepEqual(decoded.underlays, [{ center: [0.5, 0.5], rounded: true, backgroundColor: '#000000' }])
  assert.deepEqual(decoded.overlays, [{ center: [1, 0.5], borderColor: '#ffffff', backgroundColor: '#001122' }])

  for (const malformed of [
    "{ce:[[,,,]],cells:[]}",
    "{ce:[[,,,]],ca:[{v:'title: A'},{v:'title: B'}]}",
    "{ce:[[,,,]],metadata:{author:'A'},ca:[{v:'author: B'}]}",
    "{ce:[[,,,]],metadata:'bad',ca:[]}",
    "{ce:[[,,,]],ce:[]}",
    "{ce:[[,,,]]}junk",
  ]) assert.throws(() => decodeSudokuPadEnvelope('scl' + lzString.compressToBase64(malformed)), /does not contain a supported puzzle export/)
})

test('published Zipper Zipper imports weighted Zipper lines and inferred Doublers', async () => {
  const decoded = decodeSudokuPadEnvelope(zipperZipperCode) as { metadata: Record<string, string> }
  assert.equal(decoded.metadata.title, 'Zipper Zipper')
  assert.equal(decoded.metadata.author, 'Antiknight')
  assert.equal(decoded.metadata.solution, '495217638671834925283695174716529483829463751534781296948376512357142869162958347')
  const imported = await detectPuzzle(zipperZipperCode)
  assert.equal(imported.title, 'Zipper Zipper')
  assert.equal(imported.authoredSolution, decoded.metadata.solution)
  assert.equal(imported.authoredSolutionOnly, true)
  assert.equal(imported.variant?.puzzle.rules?.filter(rule => rule.type === 'zipper').length, 11)
  assert.equal(imported.variant?.puzzle.rules?.some(rule => rule.type === 'doublers'), true)
  assert.equal(imported.variant?.author, 'Antiknight')
  assert.equal(imported.variant?.puzzle.rules?.some(rule => rule.type === 'kropki' && rule.consecutive?.pairs?.length === 1), true)
  const game = makeGame('zipper-zipper', 'Zipper Zipper', imported.givens, 'imported')
  game.variant = { ...imported.variant!, solution: imported.authoredSolution! }
  const shared = parsePuzzleExport(puzzleExportText(game))
  assert.equal(shared.variant?.author, 'Antiknight')

  const source = decodeSudokuPadEnvelope(zipperZipperCode) as { metadata: Record<string, string>; lines: Record<string, unknown>[] }
  const changedRule = { ...source, metadata: { ...source.metadata,
    rules: source.metadata.rules.replace("Doublers aren't necessarily on Zipper lines.", 'Doublers are always on Zipper lines.') } }
  await assert.rejects(detectPuzzle(encode(changedRule)), /authored rules this importer cannot verify/)
  const changedLine = { ...source, lines: [{ ...source.lines[0], thickness: 9 }, ...source.lines.slice(1)] }
  await assert.rejects(detectPuzzle(encode(changedLine)), /matching center markers/)
})

test('sized SudokuPad uses midpoint overlays for positive Kropki dots', async () => {
  const { lines, underlays, ...source } = thermoExport(2)
  source.metadata.rules = source.metadata.rules.split('\n\n')[0] + '\n\n' +
    'Digits separated by a white dot are consecutive.\nDigits separated by a black dot have a 1:2 ratio.\nNot all dots are given.'
  const overlay = { rounded: true, width: .34, height: .34, text: '' }
  const overlays = [{ ...overlay, center: [1, .5], backgroundColor: '#fff' },
    { ...overlay, center: [1.5, 1], backgroundColor: '#000' }]
  assert.deepEqual((await detectPuzzle(encode({ ...source, overlays }))).sizedRules,
    [{ type: 'kropki', consecutive: { pairs: [[0, 6]] }, ratioTwo: { pairs: [[6, 7]] } }])
  await assert.rejects(detectPuzzle(encode({ ...source, overlays: [{ ...overlays[0], center: [1, 1] }] })), /between two neighboring cells/)
  await assert.rejects(detectPuzzle(encode({ ...source, overlays: [{ ...overlays[0], text: '2' }] })), /unsupported dot/)
})

test('sized SudokuPad aligns shortened arrow paths to bulbs and preserves companion dots', async () => {
  const { lines, underlays, ...source } = thermoExport(2)
  source.metadata.rules = source.metadata.rules.split('\n\n')[0] + '\n\n' +
    'Digits along an arrow sum to the digit in a bulb. Digits may repeat if allowed by other rules.\n\n' +
    'Digits separated by a white dot are consecutive.\nDigits separated by a black dot have a 1:2 ratio.\nNot all dots are given.'
  const bulb = { center: [0.5, 0.5], width: .82, height: .82, rounded: true, backgroundColor: '#fff', borderColor: '#aaaf' }
  const dot = { center: [1.5, 1], width: .34, height: .34, rounded: true, backgroundColor: '#fff' }
  const arrow = { wayPoints: [[0.5, .899], [0.5, 2.5], [1.5, 3.5]], headLength: .35, color: '#aaaf', thickness: 3.2 }
  const code = (arrows = [arrow], overlays = [dot, bulb]) => encode({ ...source, arrows, overlays })
  assert.deepEqual((await detectPuzzle(code())).sizedRules, [
    { type: 'arrow', circle: 0, cells: [1, 2, 9] }, { type: 'kropki', consecutive: { pairs: [[6, 7]] } },
  ])
  await assert.rejects(detectPuzzle(code([arrow], [dot])), /exactly one matching bulb/)
  await assert.rejects(detectPuzzle(code([{ ...arrow, wayPoints: [[.88, .5], ...arrow.wayPoints.slice(1)] }])), /does not align/)
  await assert.rejects(detectPuzzle(code([arrow], [dot, bulb, { ...bulb, center: [1.5, 1.5] }])), /between two neighboring cells|unsupported dot/)
})

test('SudokuPad Region Sum keeps box visits and authored line geometry beside other rules', async () => {
  const { lines, underlays, ...source } = thermoExport(2)
  source.metadata.rules = source.metadata.rules.split('\n\n')[0] + '\n\n' +
    'Box borders split region sum lines into segments with the same sum. Different lines can have different segment sums.\n\n' +
    'Digits along a pink line form a set of non-repeating consecutive digits in any order.'
  const blue = { wayPoints: [[0.5, 1.5], [0.5, 3.5], [1.5, 3.5], [1.5, 2.5], [0.5, 1.5]], color: '#2ecbff', thickness: 10 }
  const pink = { wayPoints: [[1.5, 0.5], [1.5, 2.5]], color: '#f067f0', thickness: 10 }
  assert.deepEqual((await detectPuzzle(encode({ ...source, lines: [blue, pink] }))).sizedRules, [
    { type: 'region-sum', cells: [3, 9, 8, 1, 2], segments: [[1, 2, 3, 9, 8, 1]] },
    { type: 'renban', cells: [6, 7, 8] },
  ])
  await assert.rejects(detectPuzzle(encode({ ...source, lines: [{ ...blue, color: '#bada55' }, pink] })), /markings without supported rules/)
})

test('SudokuPad imports the Zipper and Region Sum layered source with its square digit key', async () => {
  const fixture = JSON.parse(readFileSync(new URL('./fixtures/zipper-region-sum.json', import.meta.url), 'utf8')) as {
    code: string; solution: string
  }
  const imported = await detectPuzzle(fixture.code)
  assert.equal(imported.authoredSolution, fixture.solution)
  assert.deepEqual(imported.sizedRules, [
    { type: 'zipper', cells: [2, 7, 13, 12] },
    { type: 'region-sum', cells: [2, 7, 13, 12] },
    { type: 'zipper', cells: [9, 3, 4, 11, 16, 22, 21, 26, 31, 24] },
    { type: 'region-sum', cells: [9, 3, 4, 11, 16, 22, 21, 26, 31, 24] },
    { type: 'digit-restriction', cells: [0], digits: [1, 4], shape: 'square' },
  ])
})

test('SudokuPad imports classic 9 × 9 Nonconsecutive, Quadruple, and Killer clues', async () => {
  const regions = Array.from({ length: 9 }, (_, box) => Array.from({ length: 9 }, (_, cell) => [
    Math.floor(box / 3) * 3 + Math.floor(cell / 3), box % 3 * 3 + cell % 3,
  ]))
  const data = {
    id: 'classic-nine',
    metadata: {
      title: '3s and 4s', author: 'addie',
      rules: 'Standard 9x9 sudoku rules apply.\n' +
        'Nonconsecutive: Any two orthogonally adjacent cells cannot contain consecutive digits.\n' +
        'Quadruples: Digits in white circles must be present at least once in the cells the clue touches. If a digit appears more than once in a circle, it must be present at least that many times in the cells the clue touches.\n' +
        'Killer Cages: Digits in a cage may not repeat and must sum to the number in the top left corner of that cage.',
    },
    cells: Array.from({ length: 9 }, () => Array.from({ length: 9 }, () => ({}))),
    regions,
    cages: [{ cells: [[0, 0], [0, 1]], value: 3, unique: true }],
    overlays: [
      ...[[1, 3], [4, 6], [5, 3], [8, 6], [2, 5], [7, 4], [7, 2], [2, 8]].map(center => ({
        center, width: .62, height: .62, thickness: 1.28, rounded: true, text: '',
        backgroundColor: '#FFFFFF', borderColor: '#000000',
      })),
      ...[
        [[1, 2.915], 3], [[1, 3.085], 4],
        [[4, 5.915], 3], [[4, 6.085], 4],
        [[5, 2.915], 3], [[5, 3.085], 4],
        [[8, 5.915], 3], [[8, 6.085], 4],
        [[2, 5], 3], [[7, 4], 4], [[7, 2], 3], [[2, 8], 4],
      ].map(([center, text]) => ({ center, width: .1, height: .1, text })),
    ],
  }
  const imported = await detectPuzzle(encode(data))
  assert.equal(imported.givens, '0'.repeat(81))
  assert.equal(imported.title, '3s and 4s')
  assert.deepEqual(imported.variant?.puzzle.rules, [
    { type: 'non-consecutive' },
    { type: 'quadruple', topLeft: 2, digits: [3, 4] },
    { type: 'quadruple', topLeft: 32, digits: [3, 4] },
    { type: 'quadruple', topLeft: 38, digits: [3, 4] },
    { type: 'quadruple', topLeft: 68, digits: [3, 4] },
    { type: 'quadruple', topLeft: 13, digits: [3] },
    { type: 'quadruple', topLeft: 57, digits: [4] },
    { type: 'quadruple', topLeft: 55, digits: [3] },
    { type: 'quadruple', topLeft: 16, digits: [4] },
    { type: 'killer-cages', cages: [{ cells: [0, 1], sum: 3 }] },
  ])
  await assert.rejects(detectPuzzle(encode({ ...data, metadata: { ...data.metadata, rules: data.metadata.rules + '\nThermometers must increase.' } })),
    /authored rules this importer cannot verify/)
})

test('the published Dynamic Fog and German Whispers puzzle imports with its reveal chain', async ({ mock }) => {
  const fetcher = mock.method(globalThis, 'fetch', async (path: string) => {
    assert.equal(path, '/api/v1/import/sudokupad/f64t773m98')
    return Response.json({ code: dynamicFogCode })
  })
  const imported = await detectPuzzle('https://sudokupad.app/f64t773m98')
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, 'On your marks, Get set, Whisper')
  assert.equal(imported.sizedAuthor, 'Sudoku Joker')
  assert.equal(imported.authoredSolution, '128937465359468721674512398795123846831654972462789513217895634983246157546371289')
  assert.equal(fetcher.mock.callCount(), 1)

  const whispers = imported.variant?.puzzle.rules?.filter(rule => rule.type === 'whispers')
  assert.equal(whispers?.length, 13)
  assert.ok(whispers?.every(rule => rule.type === 'whispers' && rule.minDifference === 5))
  const fog = imported.variant?.fog
  assert.deepEqual(fog?.initialCells, [10])
  assert.equal(fog?.revealTriggers?.length, 83)

  const solution = imported.authoredSolution!
  const givens = imported.givens
  const empty = '0'.repeat(81)
  const enter = (entries: string, cell: number, digit: string) => entries.slice(0, cell) + digit + entries.slice(cell + 1)
  const wrongDigit = String(Number(solution[10]) % 9 + 1)
  assert.deepEqual([...revealedFogCells(fog!, enter(empty, 10, wrongDigit), solution, givens)].sort((a, b) => a - b), [10, 74])
  assert.deepEqual(fogRevealPlacements(new Set([10, 74]), fog, empty, solution, givens), [10])

  const first = enter(empty, 10, solution[10])
  assert.deepEqual([...revealedFogCells(fog!, first, solution, givens)].sort((a, b) => a - b), [10, 40, 74])
  assert.deepEqual(fogRevealPlacements(new Set([10, 40, 74]), fog, first, solution, givens), [40])
  const second = enter(first, 40, solution[40])
  assert.deepEqual([...revealedFogCells(fog!, second, solution, givens)].sort((a, b) => a - b), [10, 40, 70, 74])
  assert.deepEqual(fogRevealPlacements(new Set([10, 40, 70, 74]), fog, second, solution, givens), [70])
  const third = enter(second, 70, solution[70])
  assert.equal(revealedFogCells(fog!, third, solution, givens).size, 81)

  const { sqlite, fetcher: workerFetch } = syncDatabase()
  try {
    const definition = {
      version: 1,
      title: imported.title,
      givens,
      variant: {
        id: imported.variant!.id,
        puzzle: { version: 1, givens, rules: imported.variant!.puzzle.rules },
        fog,
      },
    }
    const created = await workerFetch('/api/v1/shares', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(definition),
    })
    assert.equal(created.status, 201, await created.clone().text())
    const { id } = await created.json() as { id: string }
    const reopened = await workerFetch(`/api/v1/shares/${id}`)
    assert.equal(reopened.status, 200)
    const reopenedDefinition = await reopened.json()
    assert.deepEqual(reopenedDefinition, JSON.parse(JSON.stringify(definition)))
    const shared = await detectPuzzle(JSON.stringify({ ...definition, format: 'sudoku-app-puzzle' }))
    assert.deepEqual(shared.variant?.fog, fog)
    assert.deepEqual(shared.variant?.puzzle.rules, imported.variant?.puzzle.rules)
  } finally { sqlite.close() }

  const decoded = decodeSudokuPadEnvelope(dynamicFogCode) as Record<string, unknown>
  assert.throws(() => readClassicSudokuPad({
    ...decoded,
    triggereffect: [{ trigger: { type: 'cellvalue', cell: 'r2c2' }, effect: { type: 'foglight', cells: 'r2c2r2c2' } }],
  }), /repeats a cell reference/)
})

test('the published Simply Arrows import keeps mixed arrows, Kropki dots, and Dynamic Fog', async ({ mock }) => {
  const fetcher = mock.method(globalThis, 'fetch', async (path: string) => {
    assert.equal(path, '/api/v1/import/sudokupad/1qsy5zo2ri')
    return Response.json({ code: simplyArrowsCode })
  })
  const imported = await detectPuzzle('https://sudokupad.app/1qsy5zo2ri')
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, 'Simply Arrows')
  assert.equal(imported.sizedAuthor, 'Riccardo')
  assert.equal(imported.givens, `${'0'.repeat(35)}7${'0'.repeat(45)}`)
  assert.equal(imported.authoredSolution, '271498653689523714435176928964315287328647195157982436546239871893761542712854369')
  assert.equal(fetcher.mock.callCount(), 1)

  const rules = imported.variant?.puzzle.rules ?? []
  const arrows = rules.filter(rule => rule.type === 'arrow' || rule.type === 'pill-arrow')
  assert.deepEqual(arrows, [
    { type: 'pill-arrow', pill: [3, 12], cells: [2, 1, 0, 9, 18, 19, 20, 11, 10], fromTens: true },
    { type: 'pill-arrow', pill: [30, 39], cells: [21, 22, 23, 14, 5, 4, 13], fromTens: true },
    { type: 'pill-arrow', pill: [57, 66], cells: [49, 50, 41, 32, 31, 40], fromTens: true },
    { type: 'arrow', circle: 59, cells: [58, 67] },
    { type: 'arrow', circle: 76, cells: [77, 68] },
    { type: 'arrow', circle: 60, cells: [69, 78] },
    { type: 'arrow', circle: 80, cells: [71, 62, 52, 42, 33] },
    { type: 'pill-arrow', pill: [25, 26], cells: [34, 43, 53, 44], fromTens: true },
    { type: 'pill-arrow', pill: [45, 46], cells: [54, 55, 56], fromTens: true },
  ])

  const solution = imported.authoredSolution!
  for (const arrow of arrows) {
    const total = arrow.cells.reduce((sum, cell) => sum + Number(solution[cell]), 0)
    const target = arrow.type === 'arrow' ? Number(solution[arrow.circle])
      : Number(arrow.pill.map(cell => solution[cell]).join(''))
    assert.equal(total, target, 'the published solution satisfies every arrow')
  }
  const kropki = rules.find(rule => rule.type === 'kropki')
  assert.ok(kropki && kropki.type === 'kropki')
  assert.deepEqual(kropki.consecutive?.pairs, [
    [66, 67], [76, 77], [51, 52], [6, 7], [47, 56], [38, 47], [73, 74], [65, 74], [63, 72],
  ])
  assert.ok(kropki.consecutive?.pairs.every(([left, right]) =>
    Math.abs(Number(solution[left]) - Number(solution[right])) === 1))

  const fog = imported.variant?.fog
  assert.deepEqual(fog?.initialCells, [
    6, 7, 8, 15, 16, 17, 24, 25, 26, 27, 28, 29, 33, 34, 35, 36, 37, 38, 42, 43, 44, 45, 46, 47,
    51, 52, 53, 54, 55, 56, 60, 61, 62, 63, 64, 65, 69, 70, 71, 72, 73, 74, 78, 79, 80,
  ])
  assert.equal(fog?.revealTriggers?.length, 87)
  assert.ok(imported.variant)

  const game = makeGame('sudokupad-simply-arrows', imported.title!, imported.givens, 'imported')
  game.variant = { ...imported.variant!, solution: imported.authoredSolution! }
  const restored = readGame(game.id, JSON.stringify(game))
  assert.ok(restored)
  assert.deepEqual(restored.variant, game.variant)

  const shared = parsePuzzleExport(puzzleExportText(game))
  assert.deepEqual(shared.variant?.puzzle.rules, rules)
  assert.deepEqual(shared.variant?.fog, fog)

  const { sqlite, fetcher: workerFetch } = syncDatabase()
  try {
    const definition = {
      version: 1,
      title: imported.title,
      givens: imported.givens,
      variant: {
        id: imported.variant!.id,
        puzzle: { version: 1, givens: imported.givens, rules },
        fog,
      },
    }
    const created = await workerFetch('/api/v1/shares', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(definition),
    })
    assert.equal(created.status, 201, await created.clone().text())
    const { id } = await created.json() as { id: string }
    const reopened = await workerFetch(`/api/v1/shares/${id}`)
    assert.equal(reopened.status, 200)
    assert.deepEqual(await reopened.json(), JSON.parse(JSON.stringify(definition)))
  } finally { sqlite.close() }

  const decoded = decodeSudokuPadEnvelope(simplyArrowsCode) as Record<string, unknown>
  const cages = decoded.cages as { cells: number[][]; value: string }[]
  assert.throws(() => readClassicSudokuPad({
    ...decoded,
    cages: [{ ...cages[0], cells: [...cages[0].cells, cages[0].cells[0]] }],
  }), /repeats a cell/)
  const metadata = decoded.metadata as { rules: string }
  assert.throws(() => readClassicSudokuPad({
    ...decoded,
    metadata: { ...decoded.metadata as object, rules: metadata.rules.replace('only three red arrows', 'only two red arrows') },
  }), /authored rules this importer cannot verify/)
})
