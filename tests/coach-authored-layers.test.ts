import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { prepareImportedPuzzle } from '../src/sudoku/puzzle-preview.ts'
import { decodeSudokuCoachPayload } from '../src/sudoku/puzzle-import/sudoku-coach.ts'
import { parseCoachEntropyWindowGroups } from '../src/sudoku/entropy-window-groups.ts'
import { sameAuthoredArtwork, validAuthoredArtwork } from '../src/sudoku/authored-artwork.ts'
import { readCoachCosmeticLineArtwork } from '../src/sudoku/authored-artwork.ts'
import { readReviewedCoachAqre } from '../src/sudoku/puzzle-import/coach-aqre.ts'
import { readReviewedCoachTextClues } from '../src/sudoku/puzzle-import/coach-text-clues.ts'
import { isSolved, makeGame, setAqreShade } from '../src/sudoku/game.ts'
import { variantPosition } from '../src/sudoku/variant-play.ts'
import { parsePuzzleExport, puzzleDefinitionForSharing, puzzleExportText } from '../src/sudoku/puzzle-sharing.ts'
import { readGame } from '../src/sudoku/storage.ts'
import { syncRequest } from '../src/sudoku/sync-engine.ts'
import { syncDatabase } from './helpers/sync-database.ts'
import { isPlayablePuzzle, variantRuleDescriptions } from '../src/sudoku/variants.ts'
import { outsideClueLayout } from '../src/sudoku/outside-clues.ts'
import { coachCode } from './helpers/coach-code.ts'
import { useWasmWorker } from './helpers/wasm-worker.ts'

useWasmWorker()

test('Coach cosmetic grid lines import as artwork without changing the rule set', async () => {
  const line = {
    type: 'cosmeticLine',
    settings: { lineThickness: 7, gridSnapToCentres: false, gridSnapToCorners: true },
    segments: [
      { cells: [[0, 3], [1, 3], [2, 3]], parameters: {} },
      { cells: [[6, 9], [6, 8], [6, 7]], parameters: {} },
    ],
  }
  const secondLayer = {
    type: 'cosmeticLine',
    settings: { lineThickness: 4, gridSnapToCentres: false, gridSnapToCorners: true },
    segments: [{ cells: [[3, 2], [3, 3]], parameters: {} }],
  }
  const imported = await detectPuzzle(coachCode({ givenConstraints: [
    { type: 'antiKnight', segments: [], settings: {} }, line, secondLayer,
  ] }))
  assert.deepEqual(imported.authoredArtwork, [
    { type: 'divider', points: [[0, 3], [1, 3], [2, 3]], thickness: .07 },
    { type: 'divider', points: [[6, 9], [6, 8], [6, 7]], thickness: .07 },
    { type: 'divider', points: [[3, 2], [3, 3]], thickness: .04 },
  ])
  assert.deepEqual(imported.variant?.puzzle.rules?.map(rule => rule.type), ['anti-knight'])

  assert.ok(imported.variant && imported.authoredArtwork)
  const game = {
    ...makeGame('coach-multi-line-artwork', 'Coach line artwork', imported.givens, 'imported', 1),
    variant: { ...imported.variant, solution: '123456789'.repeat(9) }, authoredArtwork: imported.authoredArtwork,
  }
  assert.deepEqual(readGame(game.id, JSON.stringify(game))?.authoredArtwork, imported.authoredArtwork)
  const { sqlite, fetcher } = syncDatabase()
  try {
    const api = syncRequest(undefined, fetcher)
    const { id } = await api<{ id: string }>('shares', 'POST', puzzleDefinitionForSharing(game))
    const shared = await api<{ authoredArtwork: typeof game.authoredArtwork; variant: typeof game.variant }>(`shares/${id}`)
    assert.deepEqual(shared.authoredArtwork, imported.authoredArtwork)
    assert.deepEqual(shared.variant.puzzle.rules, imported.variant.puzzle.rules)
  } finally { sqlite.close() }
})

test('zero-total Coach Little Killer arrows import as artwork beside active Little Killer clues', async () => {
  const source = JSON.parse(readFileSync(new URL('./fixtures/little-killer-symmetrical-inside.json', import.meta.url), 'utf8')) as {
    metadata: { sudoku: string }
  }
  const data = await decodeSudokuCoachPayload(source.metadata.sudoku)
  const [arrows, , renbans] = data.givenConstraints as Record<string, unknown>[]
  const decorativeArrows = arrows.segments as Record<string, unknown>[]
  const code = coachCode({
    ...data,
    givenConstraints: [
      { ...arrows, segments: [...decorativeArrows, { cells: [[0, -1]], parameters: { positive: false, value: 36 } }] },
      renbans,
    ],
  })
  const imported = await detectPuzzle(code)
  const rules = imported.variant?.puzzle.rules
  assert.equal(rules?.filter(rule => rule.type === 'renban').length, 7)
  assert.deepEqual(rules?.filter(rule => rule.type === 'little-killer'), [
    { type: 'little-killer', direction: 'south-east', cells: [1, 11, 21, 31, 41, 51, 61, 71], sum: 36 },
  ])
  assert.equal(imported.authoredArtwork?.length, decorativeArrows.length)
  assert.deepEqual(imported.authoredArtwork?.[0], {
    type: 'arrow', color: 'board-ink', thickness: .06,
    points: [[9.5, -.5], [8.5, .5], [7.5, 1.5], [6.5, 2.5], [5.5, 3.5], [4.5, 4.5],
      [3.5, 5.5], [2.5, 6.5], [1.5, 7.5], [.5, 8.5]],
  })
  assert.equal(validAuthoredArtwork(imported.authoredArtwork), true)
  assert.equal(sameAuthoredArtwork(imported.authoredArtwork, JSON.parse(JSON.stringify(imported.authoredArtwork))), true)

  const exactSource = await detectPuzzle(source.metadata.sudoku)
  assert.equal(exactSource.authoredArtwork?.length, 10)
  assert.ok(exactSource.authoredArtwork?.every(mark => mark.type === 'arrow' && validAuthoredArtwork([mark])))
  assert.equal(exactSource.sizedRules?.filter(rule => rule.type === 'little-killer').length ?? 0, 0)

  const game = {
    ...makeGame('coach-little-killer-arrow-artwork', 'Coach Little Killer arrow artwork', imported.givens, 'imported', 1),
    variant: { ...imported.variant!, solution: '123456789'.repeat(9) },
    authoredArtwork: imported.authoredArtwork,
  }
  assert.deepEqual(readGame(game.id, JSON.stringify(game))?.authoredArtwork, imported.authoredArtwork)
  const shared = parsePuzzleExport(puzzleExportText(game))
  assert.deepEqual(shared.authoredArtwork, imported.authoredArtwork)

  const unsupportedSettings = coachCode({
    ...data,
    givenConstraints: [{ ...arrows, settings: { colour: 'orange' } }, renbans],
  })
  await assert.rejects(detectPuzzle(unsupportedSettings), /cosmetic Little Killer arrow uses an unsupported color/)
})

test('Coach cosmetic grid line artwork rejects unreviewed settings and geometry', () => {
  const valid = {
    type: 'cosmeticLine', settings: { lineThickness: 7, gridSnapToCentres: false, gridSnapToCorners: true },
    segments: [{ cells: [[0, 3], [1, 3]], parameters: {} }],
  }
  assert.equal(readCoachCosmeticLineArtwork([valid])?.artwork.length, 1)
  assert.equal(readCoachCosmeticLineArtwork([{ ...valid, settings: { ...valid.settings, colour: '#000000' } }]), undefined)
  assert.equal(readCoachCosmeticLineArtwork([{ ...valid, segments: [{ cells: [[0, 3], [1.5, 3]], parameters: {} }] }]), undefined)
  assert.equal(readCoachCosmeticLineArtwork([{ ...valid, segments: [{ cells: [[0, 3], [1, 4]], parameters: {} }] }]), undefined)
  assert.equal(readCoachCosmeticLineArtwork([valid, { ...valid, settings: { ...valid.settings, lineThickness: 0 } }]), undefined)
})

const fixture = JSON.parse(readFileSync(new URL('./fixtures/sudoku-coach-authored-layers.json', import.meta.url), 'utf8')) as {
  examples: { issue: number; id: string; code: string; sourceDescription?: string }[]
}
const magicSquareFixture = JSON.parse(readFileSync(new URL('./fixtures/sudoku-coach-magic-square.json', import.meta.url), 'utf8')) as {
  issue: number; code: string; solution: string
}
const underpromotionFixture = JSON.parse(readFileSync(new URL('./fixtures/coach-underpromotion.json', import.meta.url), 'utf8')) as {
  title: string; code: string; solution: string; sourceDescription: string
}
const outsideBoxFixture = JSON.parse(readFileSync(new URL('./fixtures/coach-outside-of-the-box-9J9J.json', import.meta.url), 'utf8')) as {
  issue: number; code: string; puzzleCode: string; title: string; sourceDescription: string; solution: string
}
const tunnelThermometerFixture = JSON.parse(readFileSync(new URL('./fixtures/sudoku-coach-tunnel-thermometer-7TN4.json', import.meta.url), 'utf8')) as {
  issue: number; code: string; title: string; sourceDescription: string; solution: string; url: string
}

test('Coach Underpromotion square marks import as artwork and playable rules', async () => {
  const imported = await detectPuzzle(underpromotionFixture.code)
  const artwork = imported.authoredArtwork ?? []
  const tiles = artwork.filter(mark => mark.type === 'tile')

  assert.equal(imported.title, underpromotionFixture.title)
  assert.equal(tiles.length, 33)
  assert.equal(tiles.filter(mark => mark.type === 'tile' && mark.borderColor !== undefined).length, 33)
  assert.equal(Object.keys(imported.givenCellColors ?? {}).length, 33)
  assert.deepEqual(tiles.flatMap(mark => mark.type === 'tile' && mark.borderColor !== undefined
    ? [(mark.center[1] - .5) * 9 + mark.center[0] - .5] : []).sort((a, b) => a - b),
  Object.keys(imported.givenCellColors ?? {}).map(Number).sort((a, b) => a - b))
  const pairRule = imported.variant?.puzzle.rules.find(rule => rule.type === 'knight-pair-relations')
  assert.ok(pairRule && pairRule.type === 'knight-pair-relations')
  assert.equal(pairRule.pairs.length, 42)
  assert.ok(imported.variant && isPlayablePuzzle(imported.variant.id, imported.variant.puzzle))
  assert.ok(variantRuleDescriptions(imported.variant.puzzle).some(description =>
    description.includes('knight’s move') && description.includes('sum to 10')))
  assert.match(underpromotionFixture.sourceDescription, /sum to 10/)
  assert.equal(underpromotionFixture.solution.length, 81)
  for (const [a, b] of pairRule.pairs) {
    const left = Number(underpromotionFixture.solution[a])
    const right = Number(underpromotionFixture.solution[b])
    assert.ok(left === right || Math.abs(left - right) === 1 || left + right === 10 || Math.max(left, right) === 2 * Math.min(left, right))
  }
  assert.ok(validAuthoredArtwork(artwork))
  const { game } = await prepareImportedPuzzle(underpromotionFixture.code, [], { deferRating: true })
  assert.deepEqual(game.authoredArtwork, artwork)
  assert.equal(Object.keys(game.givenCellColors ?? {}).length, 33)
  const shared = parsePuzzleExport(puzzleExportText(game))
  assert.deepEqual(shared.authoredArtwork, artwork)
  assert.deepEqual(shared.variant?.puzzle.rules.find(rule => rule.type === 'knight-pair-relations'), pairRule)
})

test('#666 imports unknown Sandwich totals as part of the marked digit set', async () => {
  assert.equal(outsideBoxFixture.code, '9J9J')
  assert.equal(outsideBoxFixture.solution.length, 81)
  assert.match(outsideBoxFixture.sourceDescription, /two of the cells of the extra region/)
  const data = await decodeSudokuCoachPayload(outsideBoxFixture.puzzleCode)
  const constraints = data.givenConstraints as Record<string, unknown>[]
  const region = constraints.find(constraint => constraint.type === 'region')
  const sandwich = constraints.find(constraint => constraint.type === 'sandwich')
  const questionMarks = constraints.find(constraint => constraint.type === 'cosmeticText')
  assert.deepEqual((region?.segments as { cells: number[] }[])?.[0]?.cells, [18, 4, 26, 7, 54, 62, 6])
  assert.deepEqual(sandwich?.segments, [])
  assert.deepEqual((questionMarks?.segments as { cells: number[][] }[])?.map(segment => segment.cells[0]), [[1.5, -0.5], [-0.5, 6.5]])
  const imported = await detectPuzzle(outsideBoxFixture.puzzleCode)
  const rule = imported.variant?.puzzle.rules?.find(rule => rule.type === 'sandwich-region')
  assert.ok(rule && rule.type === 'sandwich-region')
  assert.deepEqual(rule.cells, [18, 4, 26, 7, 54, 62, 6])
  assert.deepEqual(rule.clues, [
    { direction: 'south', cells: [1, 10, 19, 28, 37, 46, 55, 64, 73] },
    { direction: 'east', cells: [54, 55, 56, 57, 58, 59, 60, 61, 62] },
  ])
  assert.equal(imported.title, outsideBoxFixture.title)
  assert.equal(imported.authoredSolution, outsideBoxFixture.solution)
  assert.equal(imported.authoredSolutionOnly, true)
  assert.ok(imported.variant && isPlayablePuzzle(imported.variant.id, imported.variant.puzzle))
  assert.ok(variantRuleDescriptions(imported.variant.puzzle).some(description =>
    description.includes('seven marked cells') && description.includes('two Sandwich totals')))
  assert.deepEqual(outsideClueLayout([rule]).clues.map(clue => clue.label), ['?', '?'])
  assert.equal(outsideClueLayout([rule]).clues.length, 2)
  assert.match(outsideBoxFixture.sourceDescription, /sandwich sums of unknown numbers/)
  assert.equal(outsideBoxFixture.solution.length, 81)
})

test('#662 imports the complete tunnel thermometer and source artwork', async () => {
  const imported = await detectPuzzle(tunnelThermometerFixture.code)
  const rules = imported.variant?.puzzle.rules ?? []
  const thermometers = rules.filter(rule => rule.type === 'thermometer' || rule.type === 'bulbless-thermometer')
  const clone = rules.find(rule => rule.type === 'clone')
  const artwork = imported.authoredArtwork ?? []

  assert.equal(imported.title, tunnelThermometerFixture.title)
  assert.deepEqual(rules.map(rule => rule.type), [
    'anti-knight', 'anti-king', 'thermometer', 'bulbless-thermometer', 'bulbless-thermometer',
    'bulbless-thermometer', 'clone',
  ])
  assert.deepEqual(thermometers.map(rule => rule.type), [
    'thermometer', 'bulbless-thermometer', 'bulbless-thermometer', 'bulbless-thermometer',
  ])
  assert.deepEqual(thermometers.map(rule => rule.type === 'thermometer' || rule.type === 'bulbless-thermometer' ? rule.cells : []), [
    [1, 2, 10], [63, 73, 74], [58, 49, 59], [31, 23, 24],
  ])
  assert.deepEqual(clone, { type: 'clone', groups: [[10, 63], [74, 58], [59, 31]] })
  const lines = artwork.filter(mark => mark.type === 'line')
  assert.equal(lines.length, 6)
  assert.deepEqual(lines.map(mark => mark.type === 'line' ? mark.points : []), [
    [[.5, 7.5], [1.5, 8.5], [2.5, 8.5]], [[4.5, 6.5], [4.5, 5.5], [5.5, 6.5]],
    [[4.5, 3.5], [5.5, 2.5], [6.5, 2.5]], [[1.5, 4.5], [1.5, 5.5], [2.5, 4.5]],
    [[7.5, 1.5], [8.5, 2.5], [7.5, 2.5]], [[7.5, 4.5], [8.5, 4.5]],
  ])
  const doors = artwork.filter(mark => mark.type === 'text')
  assert.equal(doors.length, 10)
  assert.deepEqual(doors.map(mark => mark.center), [
    [1.5, 1.5], [.5, 7.5], [2.5, 8.5], [4.5, 6.5], [5.5, 6.5],
    [4.5, 3.5], [1.5, 4.5], [7.5, 1.5], [7.5, 2.5], [7.5, 4.5],
  ])
  assert.ok(validAuthoredArtwork(artwork))
  assert.equal(sameAuthoredArtwork(artwork, [...artwork]), true)
  assert.equal(imported.authoredSolution, tunnelThermometerFixture.solution)
  assert.equal(imported.authoredSolutionOnly, true)
  assert.ok(imported.variant && isPlayablePuzzle(imported.variant.id, imported.variant.puzzle))
  assert.match(tunnelThermometerFixture.sourceDescription, /same digit value it entered with/)

  const { game } = await prepareImportedPuzzle(tunnelThermometerFixture.code, [], { deferRating: true })
  assert.deepEqual(game.authoredArtwork, artwork)
  assert.deepEqual(game.variant?.puzzle.rules, rules)
  const sharedExport = parsePuzzleExport(puzzleExportText(game))
  assert.deepEqual(sharedExport.authoredArtwork, artwork)
  assert.deepEqual(sharedExport.variant?.puzzle.rules, rules)

  const { sqlite, fetcher } = syncDatabase()
  try {
    const api = syncRequest(undefined, fetcher)
    const { id } = await api<{ id: string }>('shares', 'POST', puzzleDefinitionForSharing(game))
    const shared = await api<{ authoredArtwork: typeof artwork; variant: typeof game.variant }>(`shares/${id}`)
    assert.deepEqual(shared.authoredArtwork, artwork)
    assert.deepEqual(shared.variant?.puzzle.rules, rules)
  } finally {
    sqlite.close()
  }
})

test('#423 imports the authored Magic Square and unnumbered nine-cell cages', async () => {
  const imported = await detectPuzzle(magicSquareFixture.code)
  const rules = imported.variant?.puzzle.rules
  assert.equal(imported.format, 'Sudoku Coach')
  assert.deepEqual(rules?.find(rule => rule.type === 'magic-square'), {
    type: 'magic-square', cells: [30, 31, 32, 39, 40, 41, 48, 49, 50],
  })
  const cages = rules?.find(rule => rule.type === 'killer-cages')
  assert.equal(cages?.type, 'killer-cages')
  assert.equal(cages?.cages.length, 13)
  assert.deepEqual(cages?.cages.filter(cage => cage.showSum === false), [
    { cells: [6, 7, 15, 24, 25, 26, 33, 35, 42], sum: 45, showSum: false },
    { cells: [48, 49, 50, 59, 68, 77, 78, 79, 80], sum: 45, showSum: false },
    { cells: [27, 28, 29, 30, 31, 32, 36, 37, 38], sum: 45, showSum: false },
    { cells: [0, 1, 2, 3, 9, 12, 19, 20, 21], sum: 45, showSum: false },
  ])
  assert.deepEqual(cages?.cages.filter(cage => cage.showSum === undefined).map(({ cells, sum }) => ({ cells, sum })), [
    { cells: [56, 57, 58, 65, 74], sum: 31 },
    { cells: [62, 71], sum: 10 },
    { cells: [34, 43, 44, 52, 53], sum: 28 },
    { cells: [51, 60], sum: 13 },
    { cells: [16, 17], sum: 6 },
    { cells: [63, 72], sum: 17 },
    { cells: [22, 23], sum: 10 },
    { cells: [45, 54], sum: 5 },
    { cells: [61, 69, 70], sum: 13 },
  ])
  assert.equal(magicSquareFixture.solution.length, 81)
})

test('#423 keeps its Magic Square semantics when a supported rule is appended', async () => {
  const data = await decodeSudokuCoachPayload(magicSquareFixture.code)
  const pair = Array.from({ length: 81 }, (_, cell) => cell).flatMap(cell => {
    const row = Math.floor(cell / 9), column = cell % 9
    return [[row < 8 ? cell + 9 : -1], [column < 8 ? cell + 1 : -1]]
      .filter(([other]) => other >= 0 && Number(magicSquareFixture.solution[cell]) === 2 * Number(magicSquareFixture.solution[other]) ||
        other >= 0 && Number(magicSquareFixture.solution[other]) === 2 * Number(magicSquareFixture.solution[cell]))
      .map(([other]) => [cell, other] as [number, number])
  })[0]
  assert.ok(pair)
  const ratio = { type: 'ratio', segments: [{ cells: pair, parameters: {} }] }
  const imported = await detectPuzzle(coachCode({
    ...data, givenConstraints: [...data.givenConstraints, ratio],
  }))
  const rules = imported.variant?.puzzle.rules ?? []
  assert.ok(rules.some(rule => rule.type === 'magic-square'))
  assert.ok(rules.some(rule => rule.type === 'kropki' && rule.ratioTwo?.pairs.some(([a, b]) => a === pair[0] && b === pair[1])))
})

test('#544 imports XV Entropy when the authored cosmetic cage is empty', async () => {
  const source = fixture.examples.find(example => example.issue === 544)
  assert.ok(source)

  const imported = await detectPuzzle(source.code)

  assert.equal(imported.format, 'Sudoku Coach')
  assert.equal(imported.givens, '0'.repeat(81))
  assert.deepEqual(imported.variant?.puzzle.rules, [
    { type: 'global-entropy' },
    {
      type: 'xv',
      five: { pairs: [[31, 40], [42, 33], [44, 35], [46, 47], [66, 57], [78, 79], [23, 24], [12, 13], [61, 62]] },
      ten: { pairs: [[30, 39], [74, 73], [59, 68], [37, 46], [80, 79], [0, 1], [7, 8], [19, 20], [22, 13]] },
    },
    { type: 'kropki', consecutive: { pairs: [[37, 38]], negative: false } },
  ])
})

test('#544 keeps its authored empty cage and imports a companion rule from the published link', async t => {
  const source = fixture.examples.find(example => example.issue === 544)
  assert.ok(source)
  const data = await decodeSudokuCoachPayload(source.code)
  const code = coachCode({ ...data, givenConstraints: [
    ...(data.givenConstraints as unknown[]), { type: 'antiKnight', segments: [], settings: {} },
  ] })
  const fetch = t.mock.method(globalThis, 'fetch', async (path: string) => {
    assert.equal(path, `/api/v1/import/sudoku-coach/${source.id}`)
    return Response.json({ code, coach: {
      hasAuthorInstructions: true, authoredRule: 'xv-empty-cosmetic-cage', title: source.title,
    } })
  })

  const imported = await detectPuzzle(`https://sudoku.coach/en/s/${source.id}`)
  assert.equal(fetch.mock.callCount(), 1)
  assert.ok(imported.variant?.puzzle.rules?.some(rule => rule.type === 'global-entropy'))
  assert.ok(imported.variant?.puzzle.rules?.some(rule => rule.type === 'xv'))
  assert.ok(imported.variant?.puzzle.rules?.some(rule => rule.type === 'kropki'))
  assert.ok(imported.variant?.puzzle.rules?.some(rule => rule.type === 'anti-knight'))
})

test('#542 imports the shape groups, active rules, and authored RP label', async () => {
  const source = fixture.examples.find(example => example.issue === 542)
  assert.ok(source)

  const data = await decodeSudokuCoachPayload(source.code)
  const layers = (data.givenConstraints as { type?: unknown }[]).filter(layer => layer.type === 'cosmeticShape')
  const groups = parseCoachEntropyWindowGroups(layers)

  assert.deepEqual(groups, [
    { cells: [52, 53, 61, 62], group: 'high' },
    { cells: [68, 69, 77, 78], group: 'high' },
    { cells: [25, 26, 34, 35], group: 'high' },
    { cells: [0, 1, 9, 10], group: 'high' },
    { cells: [30, 31, 39, 40], group: 'high' },
    { cells: [70, 71, 79, 80], group: 'middle' },
    { cells: [63, 64, 72, 73], group: 'middle' },
    { cells: [40, 41, 49, 50], group: 'middle' },
    { cells: [2, 3, 11, 12], group: 'middle' },
    { cells: [7, 8, 16, 17], group: 'low' },
    { cells: [18, 19, 27, 28], group: 'low' },
    { cells: [45, 46, 54, 55], group: 'low' },
    { cells: [65, 66, 74, 75], group: 'low' },
    { cells: [5, 6, 14, 15], group: 'low' },
  ])

  const imported = await detectPuzzle(source.code)
  assert.equal(imported.format, 'Sudoku Coach')
  assert.equal(imported.title, 'Sunny with a chance of Entropy')
  assert.equal(imported.givens, '000000000000000000000400000000000010000705000080000000000003000000000000000000000')
  assert.deepEqual(imported.variant?.puzzle.rules?.reduce<Record<string, number>>((counts, rule) => {
    counts[rule.type] = (counts[rule.type] ?? 0) + 1
    return counts
  }, {}), { 'global-entropy': 1, entropic: 8, 'entropy-window-group': 14 })
  assert.deepEqual(imported.authoredArtwork, [{ type: 'text', text: 'RP', center: [4.5, 4.5], size: .455,
    color: '#ffa852', opacity: 188, outlineColor: '#f77c00', outlineThickness: .01, offsetY: .07 }])

  const ratioPair = [0, 1]
  const withRatio = await detectPuzzle(coachCode({ ...(await decodeSudokuCoachPayload(source.code)), givenConstraints: [
    ...data.givenConstraints,
    { type: 'ratio', segments: [{ cells: ratioPair, parameters: {} }] },
  ] }))
  assert.ok(withRatio.variant?.puzzle.rules?.some(rule => rule.type === 'entropy-window-group'))
  assert.ok(withRatio.variant?.puzzle.rules?.some(rule => rule.type === 'kropki' &&
    rule.ratioTwo?.pairs.some(([a, b]) => a === ratioPair[0] && b === ratioPair[1])))

  const emptyCell = imported.givens.indexOf('0')
  const userDigits = Array.from({ length: 81 }, (_, cell) => cell === emptyCell ? '1' : '0').join('')
  const withProgress = await detectPuzzle(coachCode({ ...(await decodeSudokuCoachPayload(source.code)), userDigits }))
  assert.equal(withProgress.progress?.entries[emptyCell], '1')
  assert.equal(withProgress.title, imported.title)
  assert.deepEqual(withProgress.authoredArtwork, imported.authoredArtwork)
})

test('#547 preserves CS1G authored shape artwork without dropping its active rules', async () => {
  const source = fixture.examples.find(example => example.issue === 547)
  assert.ok(source)

  const imported = await detectPuzzle(source.code)
  const artwork = imported.authoredArtwork

  assert.equal(imported.title, 'Thank RP you')
  assert.ok(artwork)
  assert.equal(artwork.length, 405)
  assert.equal(validAuthoredArtwork(artwork), true)
  assert.deepEqual(artwork.reduce<Record<string, number>>((counts, mark) => {
    if (mark.type === 'tile') counts[mark.color] = (counts[mark.color] ?? 0) + 1
    return counts
  }, {}), { '#be3c04': 81, '#f15d1e': 164, '#2142ff': 160 })
  assert.deepEqual(imported.variant?.puzzle.rules?.reduce<Record<string, number>>((counts, rule) => {
    counts[rule.type] = (counts[rule.type] ?? 0) + 1
    return counts
  }, {}), { palindrome: 5, entropic: 10, kropki: 2 })

  const caseInsensitive = await detectPuzzle(source.code.toUpperCase())
  assert.deepEqual(caseInsensitive.authoredArtwork, artwork)
  assert.deepEqual(caseInsensitive.variant?.puzzle, imported.variant?.puzzle)

  assert.ok(imported.variant)
  const game = {
    ...makeGame('coach-cs1g', imported.title ?? 'Thank RP you', imported.givens, 'imported', 1),
    variant: { ...imported.variant, solution: '123456789'.repeat(9) }, authoredArtwork: artwork,
  }
  assert.deepEqual(readGame(game.id, JSON.stringify(game))?.authoredArtwork, artwork)
  const { sqlite, fetcher } = syncDatabase()
  try {
    const api = syncRequest(undefined, fetcher)
    const definition = puzzleDefinitionForSharing(game)
    const { id } = await api<{ id: string }>('shares', 'POST', definition)
    assert.deepEqual((await api<{ authoredArtwork: typeof artwork }>(`shares/${id}`)).authoredArtwork, artwork)
  } finally { sqlite.close() }
})

test('#547 keeps reviewed artwork when the player adds Quick Draw annotations', async () => {
  const source = fixture.examples.find(example => example.issue === 547)
  assert.ok(source)
  const data = await decodeSudokuCoachPayload(source.code)
  const code = coachCode({ ...data,
    quickDrawLineSegments: { '0/0=>1/1': { colour: 'blue' } },
    quickDrawSymbols: { '1/0.5': { shape: 'cross', colour: 'red' } },
    cells: { 0: { quickSymbol: { shape: 'circle', colour: 'green' } } },
  })
  const imported = await detectPuzzle(code)
  assert.equal(imported.title, 'Thank RP you')
  assert.equal(imported.authoredArtwork?.length, 405)
  assert.deepEqual(imported.progress?.importedDrawings, [
    { shape: 'line', from: [0, 0], to: [1, 1], color: 'blue' },
    { shape: 'cross', at: [1, .5], color: 'red' },
    { shape: 'circle', at: [.5, .5], color: 'green' },
  ])
})

test('#547 keeps its reviewed artwork when a supported rule is appended', async () => {
  const source = fixture.examples.find(example => example.issue === 547)
  assert.ok(source)
  const data = await decodeSudokuCoachPayload(source.code)
  const combined = await detectPuzzle(coachCode({ ...data, givenConstraints: [
    ...(data.givenConstraints as unknown[]), { type: 'antiKnight', segments: [], settings: {} },
  ] }))

  assert.equal(combined.authoredArtwork?.length, 405)
  assert.ok(combined.variant?.puzzle.rules?.some(rule => rule.type === 'palindrome'))
  assert.ok(combined.variant?.puzzle.rules?.some(rule => rule.type === 'anti-knight'))
})

test('#543 and #546 import their Aqre shading, regions, and companion clues', async () => {
  const snake = fixture.examples.find(example => example.issue === 543)
  const aqrePlus = fixture.examples.find(example => example.issue === 546)
  assert.ok(snake && aqrePlus)
  const snakeData = await decodeSudokuCoachPayload(snake.code)
  const plusData = await decodeSudokuCoachPayload(aqrePlus.code)
  const parsedSnake = await readReviewedCoachAqre(snake.code, snakeData)
  const parsedPlus = await readReviewedCoachAqre(aqrePlus.code, plusData)

  assert.ok(parsedSnake && parsedPlus)
  assert.equal(parsedSnake.source.kind, 'aqre-snake')
  assert.equal(parsedSnake.source.givens, snakeData.givenDigits)
  assert.deepEqual(parsedSnake.source.palette, ['orange', 'blue'])
  assert.equal(parsedSnake.source.givenColours.length, 81)
  assert.deepEqual(parsedSnake.source.givenShades.reduce<Record<string, number>>((counts, { color }) => {
    counts[color] = (counts[color] ?? 0) + 1
    return counts
  }, {}), { orange: 9, blue: 7 })
  assert.equal(parsedSnake.source.boundaryPaths.length, 27)
  assert.equal(parsedSnake.source.regions.length, 22)
  assert.deepEqual(parsedSnake.source.regions.flatMap(region => region.count?.type === 'fixed' ? [region.count.value] : []).sort((a, b) => a - b), [0, 0, 0, 0, 2, 4])
  assert.equal(parsedSnake.source.regions.filter(region => region.count?.type === 'digit').length, 15)
  assert.deepEqual(parsedSnake.source.regions.flatMap(region => region.cells).sort((a, b) => a - b), Array.from({ length: 81 }, (_, cell) => cell))
  assert.deepEqual(parsedSnake.source.countLabels.map(({ text }) => text), ['', '4', '0', '2', '0', '0', '0'])
  assert.equal(parsedSnake.source.circleIndicators.length, 15)
  assert.equal(parsedSnake.source.circleIndicators[0].cell, 10)
  assert.deepEqual(parsedSnake.source.otherRules.map(rule =>
    rule && typeof rule === 'object' && 'type' in rule ? String(rule.type) : '').sort(),
  ['difference', 'entropicLine', 'ratio'])
  assert.equal(parsedPlus.source.kind, 'aqre-plus')
  assert.equal(parsedPlus.source.givens, plusData.givenDigits)
  assert.equal(parsedPlus.source.boundaryPaths.length, 18)
  assert.equal(parsedPlus.source.renbanPaths.length, 6)
  assert.equal(parsedPlus.source.regions.length, 16)
  assert.deepEqual(parsedPlus.source.regions.flatMap(region => region.cells).sort((a, b) => a - b), Array.from({ length: 81 }, (_, cell) => cell))
  assert.ok(parsedPlus.source.regions.every(region => region.count?.type === 'digit' && region.cells.includes(region.count.cell)))
  assert.deepEqual(parsedPlus.source.regions.map(region => region.count?.type === 'digit'
    ? Number(parsedPlus.source.givens[region.count.cell]) : 0), [3, 2, 1, 3, 4, 3, 2, 1, 6, 2, 2, 3, 4, 3, 2, 1])
  assert.deepEqual(parsedPlus.source.otherRules, [])
  for (const source of [parsedSnake.source, parsedPlus.source]) {
    const puzzle = {
      version: 1 as const,
      givens: source.givens,
      regions: { type: 'partial' as const, regions: [] },
      rules: [{
        type: 'aqre' as const,
        kind: source.kind === 'aqre-plus' ? 'plus' as const : 'snake' as const,
        regions: source.regions.map(({ cells, count }) => ({
          cells,
          ...(count && { count: count.type === 'digit'
            ? { type: 'digit-cell' as const, cell: count.cell }
            : count }),
        })),
        givenShades: source.givenShades.map(({ cell, color }) => ({ cell, shade: color === 'blue' ? 'shaded' as const : 'unshaded' as const })),
      }],
    }
    assert.equal(isPlayablePuzzle('mixed', puzzle), true)
  }
  const importedSnake = await detectPuzzle(snake.code)
  const importedPlus = await detectPuzzle(aqrePlus.code)
  assert.equal(importedSnake.format, 'Sudoku Coach')
  assert.equal(importedPlus.format, 'Sudoku Coach')
  for (const [imported, kind] of [[importedSnake, 'snake'], [importedPlus, 'plus']] as const) {
    const puzzle = imported.variant?.puzzle
    assert.ok(puzzle)
    const aqreRule = puzzle.rules?.find(rule => rule.type === 'aqre')
    assert.equal(aqreRule?.type, 'aqre')
    if (aqreRule?.type === 'aqre') assert.equal(aqreRule.kind, kind)
    assert.equal(puzzle.regions?.type, 'partial')
    assert.deepEqual(puzzle.regions?.type === 'partial' ? puzzle.regions.regions : undefined, [])
  }
  const importedSnakeRules = importedSnake.variant?.puzzle.rules ?? []
  assert.ok(importedSnakeRules.some(rule => rule.type === 'entropic'))
  const importedDots = importedSnakeRules.filter(rule => rule.type === 'kropki')
  assert.ok(importedDots.some(rule => rule.type === 'kropki' && rule.consecutive?.pairs.length))
  assert.ok(importedDots.some(rule => rule.type === 'kropki' && rule.ratioTwo?.pairs.length))
  const importedPlusRules = importedPlus.variant?.puzzle.rules ?? []
  assert.equal(importedPlusRules.filter(rule => rule.type === 'renban').length, 6)
  const importedSnakeAqre = importedSnakeRules.find(rule => rule.type === 'aqre')
  assert.equal(importedSnakeAqre?.type === 'aqre' ? importedSnakeAqre.givenShades.length : -1, 16)

  const progressCell = importedSnake.givens.indexOf('0')
  const userDigits = Array.from({ length: 81 }, (_, cell) => cell === progressCell ? '1' : '0').join('')
  const progressedCode = coachCode({ ...snakeData, userDigits })
  const progressedImport = await detectPuzzle(progressedCode)
  assert.equal(progressedImport.progress?.entries[progressCell], '1')
  assert.equal(progressedImport.variant?.puzzle.rules?.some(rule => rule.type === 'aqre'), true)
  const { game } = await prepareImportedPuzzle(progressedCode)
  assert.equal(game.position.entries[progressCell], '1')
  assert.equal(game.variant?.puzzle.rules?.some(rule => rule.type === 'aqre'), true)
})

test('#543 retains supported companion rules appended after its reviewed Aqre layers', async () => {
  const source = fixture.examples.find(example => example.issue === 543)
  assert.ok(source)
  const data = await decodeSudokuCoachPayload(source.code)
  const ratio = { type: 'ratio', segments: [{ cells: [0, 1], parameters: {} }] }
  const imported = await detectPuzzle(coachCode({ ...data, givenConstraints: [...data.givenConstraints, ratio] }))
  const rules = imported.variant?.puzzle.rules
  assert.ok(rules?.some(rule => rule.type === 'aqre'))
  assert.ok(rules?.some(rule => rule.type === 'kropki' && rule.ratioTwo?.pairs.some(([a, b]) => a === 0 && b === 1)))
})

test('Aqre import rejects off-grid artwork coordinates instead of changing its regions', async () => {
  const source = fixture.examples.find(example => example.issue === 543)
  assert.ok(source)
  const lineData = await decodeSudokuCoachPayload(source.code)
  const line = (lineData.givenConstraints as Record<string, unknown>[]).find(layer => layer.type === 'cosmeticLine')
  assert.ok(line && Array.isArray(line.segments))
  const lineSegments = line.segments as { cells: number[][] }[]
  lineSegments[0].cells[0][0] += .5
  assert.equal(await readReviewedCoachAqre(source.code, lineData), undefined)

  const labelData = await decodeSudokuCoachPayload(source.code)
  const text = (labelData.givenConstraints as Record<string, unknown>[]).find(layer => layer.type === 'cosmeticText')
  assert.ok(text && Array.isArray(text.segments))
  const textSegments = text.segments as { cells: number[][] }[]
  textSegments[0].cells[0][0] = 9
  assert.equal(await readReviewedCoachAqre(source.code, labelData), undefined)
})

test('Aqre player shades are stored separately, reversible, and sent to the engine', () => {
  const puzzle = {
    version: 1 as const, givens: '0'.repeat(81), regions: { type: 'partial' as const, regions: [] },
    rules: [{ type: 'aqre' as const, kind: 'snake' as const,
      regions: Array.from({ length: 9 }, (_, row) => ({ cells: Array.from({ length: 9 }, (_, col) => row * 9 + col) })),
      givenShades: [{ cell: 0, shade: 'shaded' as const }] }],
  }
  const base = makeGame('aqre-shades', 'Aqre', puzzle.givens, 'imported', 1)
  const game = { ...base, variant: { id: 'mixed' as const, puzzle, solution: '1'.repeat(81) } }
  assert.equal(variantPosition(game.variant, game.position).shades?.[0], '2')
  const shaded = setAqreShade(game, 1, 'shaded')
  assert.equal(shaded.position.shades?.[1], '2')
  assert.equal(setAqreShade(shaded, 0, 'unshaded'), shaded)
  assert.equal(variantPosition(game.variant, shaded.position).shades?.[1], '2')
  const latinCompletion = Array.from({ length: 81 }, (_, cell) =>
    String((Math.floor(cell / 9) + cell % 9) % 9 + 1)).join('')
  const completedShades = [
    '111011101', '101110111', '011101110', '110111011', '111011101',
    '101110111', '011101110', '110111011', '111011101',
  ].join('').replaceAll('1', '2').replaceAll('0', '1')
  const completedDigits = { ...shaded, position: { ...shaded.position, entries: latinCompletion, shades: completedShades } }
  assert.equal(isSolved(completedDigits), true)
  assert.equal(isSolved({ ...completedDigits, position: { ...completedDigits.position, shades: '0'.repeat(81) } }), false)
  assert.equal(isSolved({ ...completedDigits, position: { ...completedDigits.position, shades: '2'.repeat(81) } }), false)
})

test('#545 imports authored neighbor-match clues with calibrated text positions', async () => {
  const source = fixture.examples.find(example => example.issue === 545)
  assert.ok(source)
  assert.equal(source.sourceDescription, 'Each given clue number indicates that the digit must match at least one of its orthogonal neighbors. Thanks to Raumplaner for introducing my to this constraint!')
  const data = await decodeSudokuCoachPayload(source.code)
  const parsed = await readReviewedCoachTextClues(source.code, data)
  assert.ok(parsed)
  assert.deepEqual(parsed.source.settings, {
    gridResolution: 4, positionVerticalOffset: 8, colour: '#ff8080', textSize: 39,
  })
  assert.equal(parsed.source.givens, '0'.repeat(81))
  assert.equal(parsed.source.clues.length, 17)
  assert.deepEqual(parsed.source.clues[0], { point: [8.125, 3.75], text: '6' })
  assert.deepEqual(parsed.source.clues.at(-1), { point: [5.125, 2.75], text: '8' })
  assert.deepEqual(parsed.source.otherRules.map(rule =>
    rule && typeof rule === 'object' && 'type' in rule ? String(rule.type) : ''), ['entropicLine'])
  assert.deepEqual(parsed.rule.clues[0], { cell: 35, digit: 6 })
  assert.deepEqual(parsed.rule.clues.at(-1), { cell: 23, digit: 8 })
  assert.deepEqual(parsed.artwork[0], {
    type: 'text', center: [8.125, 3.75], text: '6', size: .195, color: '#ff8080', opacity: 255,
    outlineColor: '#ff8080', outlineThickness: 0, offsetY: .08,
  })
  const imported = await detectPuzzle(source.code)
  assert.equal(imported.title, 'Raumploximentroplaner')
  assert.equal(imported.givens, parsed.source.givens)
  assert.equal(imported.authoredArtwork?.length, 17)
  assert.deepEqual(imported.variant?.puzzle.rules.filter(rule => rule.type === 'neighbor-match'), [parsed.rule])
})

test('#545 retains supported companion rules beside its authored clues and Entropic Line', async () => {
  const source = fixture.examples.find(example => example.issue === 545)
  assert.ok(source)
  const data = await decodeSudokuCoachPayload(source.code)
  const ratio = { type: 'ratio', segments: [{ cells: [0, 1], parameters: {} }] }
  const code = coachCode({ ...data, givenConstraints: [...data.givenConstraints, ratio] })
  const imported = await detectPuzzle(code)
  const rules = imported.variant?.puzzle.rules
  assert.ok(rules?.some(rule => rule.type === 'neighbor-match'))
  assert.ok(rules?.some(rule => rule.type === 'entropic'))
  assert.ok(rules?.some(rule => rule.type === 'kropki' && rule.ratioTwo?.pairs.some(([a, b]) => a === 0 && b === 1)))
})

test('#542 recognizes case-insensitive Base32hex and rejects changed puzzle data', async () => {
  const source = fixture.examples.find(example => example.issue === 542)
  assert.ok(source)
  const original = await detectPuzzle(source.code)
  const upperCase = await detectPuzzle(source.code.toUpperCase())
  assert.deepEqual(upperCase.variant?.puzzle, original.variant?.puzzle)

  const changed = source.code.slice(0, 10) + (source.code[10] === '0' ? '1' : '0') + source.code.slice(11)
  await assert.rejects(detectPuzzle(changed))
})
