import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import lzString from 'lz-string'
import { exportPuzzle, STARTER } from '../src/sudoku/formats.ts'
import { WINDOKU_REGIONS, isPlayablePuzzle, variantName, variantRuleDescriptions } from '../src/sudoku/variants.ts'
import { countMixedSolutions } from './helpers/mixed-oracle.ts'
import { mixedFixtures } from './helpers/mixed-fixtures.ts'
import { coachCode as coach } from './helpers/coach-code.ts'
import { jigsawMembership, MINI_GRID, SIX_BOXLESS_GRID } from '../src/sudoku/grid.ts'
import { conflictsOf, EMPTY, enter, makeGame } from '../src/sudoku/game.ts'
import { restoreSizedRuleGame, sizedRuleDescriptions, sizedRuleSections } from '../src/sudoku/sized-rule-game.ts'
import { detectPuzzle, MAX_IMPORT_LENGTH } from '../src/sudoku/puzzle-import.ts'
import { decodeSudokuCoachPayload } from '../src/sudoku/puzzle-import/sudoku-coach.ts'
import { MAX_DECODED_LENGTH } from '../src/sudoku/puzzle-import/shared.ts'
import { jigsawLayout, variantSeeds } from '../src/sudoku/variant-generation.ts'
import type { VariantPuzzle } from '../src/sudoku/engine.ts'

const killerCode = 'SCv7_32_f2ear5619r1j0424vv2ueeb4dmnhrtoafv013t8gml8m9a8dak99187anvhi042qle5n5g57oht8itr6ctujbgskht7vj8pnnc237p5nfpucogqucqpj7jeneb6rubfjfn1c7ipo5t9pfhvlj3jqnia7mehgcpjpnua3lj513ft85jnte3n7v423fstaqjodq8fedkidrmslvul9dhesrv3qbqvrvnfgpcosgap014oa5fef8m0h3a6po9cjgk41tlutgui1fe8dm917g1s5769ddje089io8k85jac8c0ajab210ulnibi91ao8l714o441no0kiolen2rm4keaq02t0ejqbi29maqd7g99lamep49bil33g9ae2gi4ps0d7gkr0b6obeo44ilvng1infda8230vs0hboktfih9u44qph55vaogeashio3b0hugm8nt7ggc1pdstpg8qre9f6f6gigch48112ikkbbtqm20c135u9i36gsbl205bug245l36amr2cma45l5tat2n923rhs3ecl2s9uaqfh1dbb5fvqcd3vh1davtvumbif3m3n9ftur4t4r05u3'
const jigsawCode = 'SCv7_32_f2e6rjmd1b130360u5rsjec7tihmncvjrpg4fsb656skp67287crmbq9lc7b8vp8pm7l5uk2njp6bpj7ga8hpb19udqrjgbod9eajd9ql7vinvhjfl2mrc2k6hnha2uirfk20kaik4lb2him72ccjma1sp3lk9mefibhu0uqt8u65l23bdj15gg6e4k67lcv8mtfbejp19p5qni1r1r21nhsn4'
const shortGrid = STARTER.replace(/\d0{0,5}/g, (run) =>
  '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwx'[Number(run[0]) + 10 * (run.length - 1)])
const wrappedJigsawSource = JSON.parse(readFileSync(new URL('./fixtures/coach-mini-wrapped-jigsaw.json', import.meta.url), 'utf8')) as {
  code: string; title: string
}
const outsideClueSource = JSON.parse(readFileSync(new URL('./fixtures/f-puzzles-outside-clues.json', import.meta.url), 'utf8')) as {
  source: string; title: string; code: string; solution: string; sandwichSum: number; littleKillerSum: number
}
const booleanRulesSource = JSON.parse(readFileSync(new URL('./fixtures/f-puzzles-boolean-rules.json', import.meta.url), 'utf8')) as {
  source: string; exporter: string; title: string; code: string; rules: string[]
}
const arrowSource = JSON.parse(readFileSync(new URL('./fixtures/f-puzzles-arrows.json', import.meta.url), 'utf8')) as {
  source: string; title: string; code: string
}
const twoDigitArrowSource = JSON.parse(readFileSync(new URL('./fixtures/f-puzzles-two-digit-arrows.json', import.meta.url), 'utf8')) as {
  source: string; fPuzzlesSource: string; title: string; author: string; code: string; puzzle: Record<string, unknown>
}
const nineByNineXVSource = JSON.parse(readFileSync(new URL('./fixtures/f-puzzles-nine-by-nine-xv.json', import.meta.url), 'utf8')) as {
  source: string; fPuzzlesSource: string; sudokuPadSource: string; title: string; author: string; code: string
  puzzle: {
    size: number; title: string; author: string; ruleset: string; grid: Array<Array<Record<string, unknown>>>
    ratio: Array<{ cells: [string, string] }>; negative: string[]; xv: Array<{ cells: [string, string]; value: 'V' | 'X' }>
  }
}
const sixBySixEvenArrowSource = JSON.parse(readFileSync(new URL('./fixtures/f-puzzles-six-by-six-even-arrow.json', import.meta.url), 'utf8')) as {
  source: string; fPuzzlesSource: string; title: string; author: string; code: string; puzzle: Record<string, unknown>
}
const eightByEightArrowSource = JSON.parse(readFileSync(new URL('./fixtures/f-puzzles-eight-by-eight-arrow.json', import.meta.url), 'utf8')) as {
  source: string; fPuzzlesSource: string; sudokuPadSource: string; title: string; author: string; code: string
  puzzle: { size: number; title: string; author: string; ruleset: string; grid: Array<Array<Record<string, unknown>>>
    arrow: Array<{ cells: string[]; lines: string[][] }>; solution?: number[] }
}
const palindromeSource = JSON.parse(readFileSync(new URL('./fixtures/f-puzzles-palindromes.json', import.meta.url), 'utf8')) as {
  source: string; title: string; code: string
}
const kropkiSource = JSON.parse(readFileSync(new URL('./fixtures/f-puzzles-kropki.json', import.meta.url), 'utf8')) as {
  source: string; puzzleSource: string; title: string; author: string; code: string
}
const sudokuPadSixBySixKropkiSource = JSON.parse(readFileSync(new URL('./fixtures/sudoku-pad-six-by-six-kropki.json', import.meta.url), 'utf8')) as {
  sudokuPadSource: string; puzzleSource: string; title: string; author: string; code: string
}
const sixBySixQuadArrowsCode = readFileSync(new URL('./fixtures/sudokupad-6x6-quad-arrows.scl', import.meta.url), 'utf8').trim()
const sudokuPadIrregularKillerSource = JSON.parse(readFileSync(new URL('./fixtures/sudoku-pad-six-by-six-irregular-killer.json', import.meta.url), 'utf8')) as {
  sudokuPadSource: string; puzzleSource: string; title: string; author: string; code: string
}
const sudokuPadCascadeSource = JSON.parse(readFileSync(new URL('./fixtures/sudoku-pad-six-by-six-cascade.json', import.meta.url), 'utf8')) as {
  sudokuPadSource: string; puzzleSource: string; title: string; author: string; code: string
}
const sudokuPadKillerBossCode = readFileSync(new URL('./fixtures/sudokupad-8x8-killer-boss.scl', import.meta.url), 'utf8').trim()
const sudokuPadWallSource = JSON.parse(readFileSync(new URL('./fixtures/sudoku-pad-six-by-six-wall.json', import.meta.url), 'utf8')) as {
  sudokuPadSource: string; puzzleSource: string; title: string; author: string; code: string
}
const sudokuPadIrregularKropkiQuadrupleSource = JSON.parse(readFileSync(new URL('./fixtures/sudoku-pad-six-by-six-irregular-kropki.json', import.meta.url), 'utf8')) as {
  sudokuPadSource: string; puzzleSource: string; title: string; author: string; code: string
}
const sudokuPadIrregularPalindromeKropkiSource = JSON.parse(readFileSync(new URL('./fixtures/sudoku-pad-six-by-six-irregular-palindrome-kropki.json', import.meta.url), 'utf8')) as {
  sudokuPadSource: string; puzzleSource: string; title: string; author: string; code: string
}
const quadrupleSource = JSON.parse(readFileSync(new URL('./fixtures/f-puzzles-quadruples.json', import.meta.url), 'utf8')) as {
  source: string; fPuzzlesSource: string; puzzleSource: string; title: string; author: string; code: string
}
const sixBySixKillerSource = JSON.parse(readFileSync(new URL('./fixtures/f-puzzles-six-by-six-killer.json', import.meta.url), 'utf8')) as {
  source: string; fPuzzlesSource: string; sudokuPadSource: string; title: string; code: string; puzzle: Record<string, unknown>
}
const sixBySixXSumSource = JSON.parse(readFileSync(new URL('./fixtures/f-puzzles-six-by-six-xsums.json', import.meta.url), 'utf8')) as {
  source: string; fPuzzlesSource: string; title: string; author: string; code: string; puzzle: Record<string, unknown>
}
const sixBySixRainbowSource = JSON.parse(readFileSync(new URL('./fixtures/f-puzzles-six-by-six-rainbow.json', import.meta.url), 'utf8')) as {
  source: string; fPuzzlesSource: string; sudokuPadSource: string; title: string; code: string; puzzle: Record<string, unknown>
}
const antiKnightKillerSource = JSON.parse(readFileSync(new URL('./fixtures/f-puzzles-anti-knight-killer.json', import.meta.url), 'utf8')) as {
  source: string; fPuzzlesSource: string; sudokuPadSource: string; title: string; author: string; code: string
  puzzle: {
    size: number; title: string; author: string; ruleset: string; antiknight: boolean
    grid: Array<Array<{ given?: boolean; value?: string | number }>>
    killercage: Array<{ cells: string[]; value: string }>; solution: number[]
  }
}

const miniKillerSource = JSON.parse(readFileSync(new URL('./fixtures/f-puzzles-mini-killer.json', import.meta.url), 'utf8')) as {
  source: string; sudokuPadSource: string; title: string; author: string; code: string; puzzle: Record<string, unknown>
}
const nineByNineKillerSource = JSON.parse(readFileSync(new URL('./fixtures/f-puzzles-nine-by-nine-killer.json', import.meta.url), 'utf8')) as {
  source: string; sudokuPadSource: string; title: string; author: string; code: string; puzzle: Record<string, unknown>
}
const nineByNineXSumSource = JSON.parse(readFileSync(new URL('./fixtures/f-puzzles-nine-by-nine-xsums.json', import.meta.url), 'utf8')) as {
  source: string; sudokuPadSource: string; sudokuPadCode: string; title: string; author: string; code: string
  puzzle: Record<string, unknown>
}
const eightByEightSwitchboardSource = JSON.parse(readFileSync(new URL('./fixtures/f-puzzles-eight-by-eight-switchboard.json', import.meta.url), 'utf8')) as {
  source: string; sudokuPadSource: string; fPuzzlesSource: string; title: string; author: string; code: string
  puzzle: {
    size: number; title: string; author: string; ruleset: string; disjointgroups: boolean
    grid: Array<Array<{ given?: boolean; value?: string | number; region?: number }>>
    extraregion: Array<{ cells: string[] }>; thermometer: Array<{ lines: string[][] }>
    difference: Array<{ cells: [string, string]; value: string | number }>; solution: Array<string | number>
  }
}
const miniQuadVSource = JSON.parse(readFileSync(new URL('./fixtures/f-puzzles-mini-quad-v.json', import.meta.url), 'utf8')) as {
  source: string; sudokuPadSource: string; title: string; author: string; code: string
  puzzle: {
    size: number; title: string; author: string; ruleset: string
    grid: Array<Array<{ given?: boolean; value?: string | number }>>
    quadruple: Array<{ cells: string[]; values: number[] }>
    xv: Array<{ cells: [string, string]; value: string }>
  }
}
const miniArrowWhisperSource = JSON.parse(readFileSync(new URL('./fixtures/f-puzzles-mini-arrow-whisper.json', import.meta.url), 'utf8')) as {
  source: string; sudokuPadSource: string; title: string; author: string; code: string
  puzzle: {
    size: number; title: string; author: string; ruleset: string
    grid: Array<Array<Record<string, unknown>>>
    line: Array<{ lines: string[][]; outlineC: string; width: number }>
    arrow: Array<{ cells: string[]; lines: string[][] }>
    solution: number[]
  }
}

test('detects existing formats and compact Classic links', async () => {
  const inputs = [
    [STARTER, 'Text grid'],
    ['```text\n' + exportPuzzle(STARTER, 'grid') + '\n```', 'Text grid'],
    [exportPuzzle(STARTER, 'hodoku'), 'HoDoKu'],
    [`https://example.org/#puzzle=${STARTER}`, 'Puzzle link'],
    [exportPuzzle(STARTER, 'coach'), 'Sudoku Coach'],
    [exportPuzzle(STARTER, 'exchange'), 'Sudoku Exchange'],
    [`https://sudokuexchange.com/play/?s=${shortGrid}&d=1`, 'Sudoku Exchange'],
    [`https://sudokupad.app/scf${shortGrid}`, 'SudokuPad'],
  ]
  for (const [input, format] of inputs) assert.deepEqual(await detectPuzzle(input), { givens: STARTER, format }, input)
})
test('imports SudokuPad Anti-Knight and conditional neighbor rules for Dutch Flatmates', async () => {
  const data = {
    metadata: {
      title: 'Dutch Flatmates', author: 'aqjhs', antiknight: true,
      rules: "Normal sudoku rules apply.\n\nCells one chess knight's move apart may not have the same digit. \n\nDutch Flatmates: Every 5 in the grid must have a '1' directly above it or a '9' directly below it. It may have both, but it doesn't need both.",
    },
    cells: Array.from({ length: 9 }, () => Array.from({ length: 9 }, () => ({}))),
    regions: Array.from({ length: 9 }, (_, box) => Array.from({ length: 9 }, (_, offset) => [
      Math.floor(box / 3) * 3 + Math.floor(offset / 3), (box % 3) * 3 + offset % 3,
    ])),
  }
  const imported = await detectPuzzle('ctc' + lzString.compressToBase64(JSON.stringify(data)))
  assert.equal(imported.format, 'SudokuPad')
  assert.deepEqual(imported.variant?.puzzle.rules, [
    { type: 'anti-knight' },
    { type: 'conditional-neighbor', triggerDigit: 5, alternatives: [
      { rowOffset: -1, columnOffset: 0, digit: 1 }, { rowOffset: 1, columnOffset: 0, digit: 9 },
    ] },
  ])
  assert.deepEqual(variantRuleDescriptions(imported.variant!.puzzle), [
    'Fill each row, column, and box with the digits 1–9 once each.',
    'Cells a chess knight’s move apart cannot share a digit. A knight moves two cells in one direction and one cell across.',
    'Every 5 must have a 1 directly above it or a 9 directly below it. It may have both.',
  ])
  const values = Array(81).fill('0')
  values[40] = '5'
  values[31] = '1'
  assert.equal(conflictsOf(values.join(''), imported.variant!.puzzle).has(40), false)
  values[31] = '2'
  values[49] = '8'
  assert.equal(conflictsOf(values.join(''), imported.variant!.puzzle).has(40), true)
})

test('imports embedded puzzles with no browser location and resolves shares only on the app origin', async t => {
  const priorWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  const origin = 'https://sudoku.example'
  const id = '12345678-1234-4123-8123-123456789abc'
  const fetch = t.mock.method(globalThis, 'fetch', async (path: string) => {
    assert.equal(path, `/api/v1/shares/${id}`)
    return Response.json({ version: 1, title: 'Shared puzzle', givens: STARTER })
  })
  Object.defineProperty(globalThis, 'window', { value: {}, configurable: true })
  try {
    assert.deepEqual(await detectPuzzle(`#puzzle=${STARTER}`), { givens: STARTER, format: 'Puzzle link' })
    await assert.rejects(detectPuzzle(`/?share=${id}`), /link format is not supported/)
    Object.defineProperty(globalThis, 'window', { value: { location: { origin } }, configurable: true })
    await assert.rejects(detectPuzzle(`https://elsewhere.example/?share=${id}`), /link format is not supported/)
    assert.equal((await detectPuzzle(`/?share=${id}`)).sharedPuzzleId, id)
    assert.equal(fetch.mock.callCount(), 1)
  } finally {
    if (priorWindow) Object.defineProperty(globalThis, 'window', priorWindow)
    else Reflect.deleteProperty(globalThis, 'window')
  }
})

test('Mini Sudoku imports text and versioned links and rejects unsupported authored rules', async () => {
  const givens = '0000300201400000'
  const grid = MINI_GRID
  for (const input of [exportPuzzle(givens, 'givens'), exportPuzzle(givens, 'grid', 4), '..|..\n3.|.2\n--+--\n.1|4.\n..|..']) {
    assert.deepEqual(await detectPuzzle(input), { givens, grid, format: 'Text grid' })
  }
  assert.deepEqual(await detectPuzzle('#sized=' + encodeURIComponent(JSON.stringify({ version: 2, givens, grid }))), { givens, grid, format: 'Puzzle link' })
  const data = { gridSize: 4, givenDigits: givens, regions: [0,0,1,1,0,0,1,1,2,2,3,3,2,2,3,3] }
  assert.deepEqual(await detectPuzzle(coach(data)), { givens, grid, format: 'Sudoku Coach' })
  assert.deepEqual((await detectPuzzle(coach({ ...data, givenConstraints: [{ type: 'diagonalNegative', segments: [] }] }))).sizedRules,
    [{ type: 'diagonal', diagonal: 'main' }])
  assert.deepEqual((await detectPuzzle(coach({ ...data, givenConstraints: [{ type: 'antiKnight', segments: [] }] }))).sizedRules,
    [{ type: 'anti-knight' }])
  await assert.rejects(detectPuzzle(coach({ ...data, givenConstraints: [{ type: 'unsupportedRule', segments: [] }] })), /unsupported active rule/)
  const rowRegions = await detectPuzzle(coach({ ...data, regions: [0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3] }))
  assert.equal(rowRegions.grid?.size, 4)
  assert.deepEqual(jigsawMembership(rowRegions.grid as NonNullable<typeof rowRegions.grid>), [0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3])
  await assert.rejects(detectPuzzle(coach({ ...data, regions: [0,0,0,0,1,1,1,1,2,2,2,3,3,3,3,3] })), /four connected regions/)
  const puzzle = { size: 4, ruleset: 'Normal 4×4 Sudoku rules apply.', grid: [
    [{}, {}, {}, {}], [{ given: true, value: 3 }, {}, {}, { given: true, value: 2 }],
    [{}, { given: true, value: 1 }, { given: true, value: 4 }, {}], [{}, {}, {}, {}],
  ] }
  const code = lzString.compressToBase64(JSON.stringify(puzzle))
  assert.deepEqual(await detectPuzzle(`https://sudokupad.app/fpuz${encodeURIComponent(code)}`), { givens, grid, format: 'SudokuPad' })
  assert.deepEqual(await detectPuzzle(JSON.stringify(puzzle)), { givens, grid, format: 'f-puzzles' })
  await assert.rejects(detectPuzzle(JSON.stringify({ ...puzzle, 'diagonal+': true })), /rules that Mini Sudoku cannot import/)
  const rules = [{ type: 'diagonal', diagonal: 'main' }]
  const invalidShare = '#sized=' + encodeURIComponent(JSON.stringify({ version: 2, grid, givens, rules }))
  await assert.rejects(detectPuzzle(invalidShare), /unsupported rules or invalid algebraic cages/)
})

test('F-Puzzles Mini Quadruples preserve their digit sets with Odd clues through every import route', async () => {
  const givens = '0'.repeat(16)
  const source = {
    size: 4,
    ruleset: 'Normal 4×4 Sudoku rules apply. Every cell with a grey circle in it must contain an odd digit. Quadruples: Digits in corner circles must appear in the surrounding four cells.',
    grid: Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => ({}))),
    odd: [{ cell: 'R1C4' }],
    quadruple: [{ cells: ['R1C1', 'R1C2', 'R2C1', 'R2C2'], values: [1, 2, 3, 4] }],
  }
  const code = lzString.compressToBase64(JSON.stringify(source))
  const expected = [
    { type: 'parity', parity: 'odd', cells: [3] },
    { type: 'quadruple', topLeft: 0, digits: [1, 2, 3, 4] },
  ]
  const routes: Array<[string, 'f-puzzles' | 'SudokuPad']> = [
    [JSON.stringify(source), 'f-puzzles'],
    [code, 'f-puzzles'],
    [`https://f-puzzles.com/?load=${encodeURIComponent(code)}`, 'f-puzzles'],
    [`https://sudokupad.app/fpuz${encodeURIComponent(code)}`, 'SudokuPad'],
  ]

  for (const [input, format] of routes) {
    const imported = await detectPuzzle(input)
    assert.equal(imported.format, format)
    assert.equal(imported.givens, givens)
    assert.equal(imported.grid?.size, 4)
    assert.deepEqual(imported.sizedRules, expected)
  }

  const invalidCells = structuredClone(source)
  invalidCells.quadruple[0].cells = ['R1C1', 'R1C2', 'R2C1', 'R3C1']
  await assert.rejects(detectPuzzle(JSON.stringify(invalidCells)), /does not touch four surrounding cells/)

  const invalidDigit = structuredClone(source)
  invalidDigit.quadruple[0].values[0] = 5
  await assert.rejects(detectPuzzle(JSON.stringify(invalidDigit)), /invalid Quadruple digit/)

  const missingRule = structuredClone(source)
  missingRule.ruleset = 'Normal 4×4 Sudoku rules apply.'
  await assert.rejects(detectPuzzle(JSON.stringify(missingRule)), /rules that do not match its Mini grid clues/)
})

test('published Mini Quad V preserves Quadruple and V clues through every import route', async t => {
  const source = miniQuadVSource
  const puzzle = source.puzzle
  assert.match(source.source, /logic-masters\.de.*000OMK/)
  assert.match(source.sudokuPadSource, /sudokupad\.app\/607raquxii/)
  assert.equal(source.title, puzzle.title)
  assert.equal(source.author, puzzle.author)
  assert.deepEqual(JSON.parse(lzString.decompressFromBase64(source.code)!), puzzle)

  const givens = puzzle.grid.flatMap(row => row.map(cell => cell.given ? String(cell.value) : '0')).join('')
  const expectedRules = [
    { type: 'quadruple', topLeft: 4, digits: [4] },
    { type: 'quadruple', topLeft: 9, digits: [4] },
    { type: 'xv', five: { pairs: [[7, 3]] } },
  ]
  const routes: Array<[string, 'f-puzzles' | 'SudokuPad']> = [
    [JSON.stringify(puzzle), 'f-puzzles'],
    [source.code, 'f-puzzles'],
    [`https://f-puzzles.com/?load=${encodeURIComponent(source.code)}`, 'f-puzzles'],
    [`https://sudokupad.app/fpuz${encodeURIComponent(source.code)}`, 'SudokuPad'],
  ]
  for (const [input, format] of routes) {
    const imported = await detectPuzzle(input)
    assert.equal(imported.format, format)
    assert.equal(imported.givens, givens)
    assert.deepEqual(imported.grid, MINI_GRID)
    assert.deepEqual(imported.sizedRules, expectedRules)
  }

  t.mock.method(globalThis, 'fetch', async (path: string) => {
    assert.equal(path, '/api/v1/import/sudokupad/607raquxii')
    return Response.json({ code: `fpuz${source.code}` })
  })
  const published = await detectPuzzle(source.sudokuPadSource)
  assert.equal(published.givens, givens)
  assert.deepEqual(published.sizedRules, expectedRules)

  const nonAdjacent = structuredClone(puzzle)
  nonAdjacent.xv[0].cells = ['R1C1', 'R4C4']
  await assert.rejects(detectPuzzle(JSON.stringify(nonAdjacent)), /outside neighboring cells/)

  const missingV = structuredClone(puzzle)
  missingV.xv = []
  await assert.rejects(detectPuzzle(JSON.stringify(missingV)), /rules that do not match its Mini grid clues/)

  const missingRule = structuredClone(puzzle)
  missingRule.ruleset = missingRule.ruleset.replace(/Digits separated by a V[^\n]*/, '')
  await assert.rejects(detectPuzzle(JSON.stringify(missingRule)), /rules that do not match its Mini grid clues/)
})

test('published Mini Arrow Whisper imports its green line and both arrows through every route', async () => {
  const source = miniArrowWhisperSource
  const puzzle = source.puzzle
  assert.match(source.source, /reddit\.com\/r\/sudoku\/comments\/1u3m2fl/)
  assert.match(source.sudokuPadSource, /^https:\/\/sudokupad\.app\/fpuz/)
  assert.equal(source.title, puzzle.title)
  assert.equal(source.author, puzzle.author)
  assert.deepEqual(JSON.parse(lzString.decompressFromBase64(source.code)!), puzzle)

  const solution = puzzle.solution.join('')
  const routes: Array<[string, 'f-puzzles' | 'SudokuPad']> = [
    [JSON.stringify(puzzle), 'f-puzzles'],
    [source.code, 'f-puzzles'],
    [`https://f-puzzles.com/?load=${encodeURIComponent(source.code)}`, 'f-puzzles'],
    [source.sudokuPadSource, 'SudokuPad'],
  ]
  for (const [input, format] of routes) {
    const imported = await detectPuzzle(input)
    assert.equal(imported.format, format)
    assert.equal(imported.title, source.title)
    assert.equal(imported.sizedAuthor, source.author)
    assert.equal(imported.givens, '0'.repeat(16))
    assert.deepEqual(imported.grid, MINI_GRID)
    assert.equal(imported.authoredSolution, solution)
    assert.deepEqual(imported.sizedRules, [
      { type: 'whispers', cells: [11, 6, 5, 9], minDifference: 2 },
      { type: 'arrow', circle: 5, cells: [10] },
      { type: 'arrow', circle: 13, cells: [14, 9] },
    ])
    assert.ok(restoreSizedRuleGame({ rules: imported.sizedRules!, solution }, MINI_GRID, imported.givens))
  }

  const missingLine = structuredClone(puzzle)
  missingLine.line = []
  await assert.rejects(detectPuzzle(JSON.stringify(missingLine)), /rules that do not match its Mini grid clues/)

  const missingRule = structuredClone(puzzle)
  missingRule.ruleset = missingRule.ruleset.replace(/\nWhisper:[^\n]*/, '')
  await assert.rejects(detectPuzzle(JSON.stringify(missingRule)), /Whisper lines that do not match its ruleset/)

  const invalidStyle = structuredClone(puzzle)
  invalidStyle.line[0].outlineC = '#00ff00'
  await assert.rejects(detectPuzzle(JSON.stringify(invalidStyle)), /unsupported Whisper line styling/)

  const invalidPath = structuredClone(puzzle)
  invalidPath.line[0].lines[0] = ['R1C1', 'R4C4']
  await assert.rejects(detectPuzzle(JSON.stringify(invalidPath)), /invalid Whisper path/)
})

test('imports fixed 4 × 4 Jigsaw regions from Coach and f-puzzles while retaining Mini Sudoku', async () => {
  const membership = [0, 0, 0, 1, 2, 2, 0, 1, 2, 3, 3, 1, 2, 3, 3, 1]
  const givens = '0000000000000000'
  const coachPuzzle = await detectPuzzle(coach({ gridSize: 4, givenDigits: givens, regions: membership }))
  assert.equal(coachPuzzle.grid?.size, 4)
  assert.deepEqual(jigsawMembership(coachPuzzle.grid as NonNullable<typeof coachPuzzle.grid>), membership)

  const fpuzzles = {
    size: 4,
    ruleset: 'Normal irregular 4x4 Sudoku rules apply.',
    grid: Array.from({ length: 4 }, (_, row) => Array.from({ length: 4 }, (_, column) => {
      const cell = row * 4 + column
      const region = membership[cell]
      return region === row ? {} : { region }
    })),
  }
  const fPuzzle = await detectPuzzle(JSON.stringify(fpuzzles))
  assert.equal(fPuzzle.format, 'f-puzzles')
  assert.equal(fPuzzle.grid?.size, 4)
  assert.deepEqual(jigsawMembership(fPuzzle.grid as NonNullable<typeof fPuzzle.grid>), membership)

  const ordinaryMini = await detectPuzzle(JSON.stringify({
    size: 4,
    ruleset: 'Normal 4×4 Sudoku rules apply.',
    grid: Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => ({}))),
  }))
  assert.deepEqual(ordinaryMini.grid, MINI_GRID)
})

test('imports six-by-six f-puzzles Jigsaw regions with a companion line rule', async () => {
  const labels = [1, 1, 1, 1, 2, 2, 1, 5, 5, 1, 5, 2, 4, 4, 5, 5, 5, 2,
    4, 6, 6, 6, 2, 2, 4, 6, 3, 6, 6, 3, 4, 4, 3, 3, 3, 3]
  const puzzle = {
    size: 6,
    ruleset: 'Normal irregular 6x6 Sudoku rules apply.',
    grid: Array.from({ length: 6 }, (_, row) => Array.from({ length: 6 }, (_, column) => {
      const cell = row * 6 + column
      return { region: labels[cell] - 1, ...(cell === 7 ? { given: true, value: 4 } : {}) }
    })),
    thermometer: [{ lines: [['R1C1', 'R1C2', 'R2C2']] }],
    clone: [{ cells: ['R1C1'], cloneCells: ['R3C3'] }],
  }
  const imported = await detectPuzzle(JSON.stringify(puzzle))
  assert.equal(imported.format, 'f-puzzles')
  assert.equal(imported.givens[7], '4')
  assert.ok(imported.grid && 'regions' in imported.grid)
  assert.deepEqual(jigsawMembership(imported.grid as NonNullable<typeof imported.grid>), labels.map(label => label - 1))
  assert.deepEqual(imported.sizedRules, [
    { type: 'clone', groups: [[0, 14]] },
    { type: 'thermometer', cells: [0, 1, 7] },
  ])
})

test('imports structured Clone pairs on sized f-puzzles grids', async () => {
  const puzzle = {
    size: 6,
    ruleset: 'Normal 6x6 Sudoku rules apply.',
    grid: Array.from({ length: 6 }, () => Array.from({ length: 6 }, () => ({}))),
    clone: [
      { cells: ['R1C1', 'R1C2'], cloneCells: ['R2C4', 'R2C5'] },
      { cells: ['R2C4'], cloneCells: ['R3C6'] },
    ],
  }
  const imported = await detectPuzzle(JSON.stringify(puzzle))
  assert.equal(imported.grid?.size, 6)
  assert.deepEqual(imported.sizedRules, [
    { type: 'clone', groups: [[0, 9], [1, 10]] },
    { type: 'clone', groups: [[9, 17]] },
  ])
  const conflicting = Array(36).fill('0')
  conflicting[0] = '1'
  conflicting[9] = '2'
  assert.deepEqual(conflictsOf(conflicting.join(''), undefined, imported.grid!, imported.sizedRules), new Set([0, 9]))
  const game = { ...makeGame('sized-clone', 'Sized Clone', imported.givens, 'imported', 1, imported.grid!),
    sized: { rules: imported.sizedRules!, solution: '0'.repeat(36) } }
  const noted = enter(enter(game, [9], 'candidate', 1), [9], 'candidate', 2)
  const placed = enter(noted, [0], 'value', 1)
  assert.equal(placed.position.corner[9], 1)
  await assert.rejects(detectPuzzle(JSON.stringify({
    ...puzzle, clone: [{ cells: ['R1C1'], cloneCells: ['R7C5'] }],
  })), /invalid cell reference/i)
  const mini = await detectPuzzle(JSON.stringify({
    size: 4,
    ruleset: 'Normal 4×4 Sudoku rules apply.',
    grid: Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => ({}))),
    clone: [{ cells: ['R1C1'], cloneCells: ['R4C4'] }],
  }))
  assert.deepEqual(mini.sizedRules, [{ type: 'clone', groups: [[0, 15]] }])
})

test('the published Mini Jigsaw 3 short link retains its wrapped regions and companion rules', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async (path: string) => {
    assert.equal(path, '/api/v1/import/sudoku-coach/DMnw')
    return Response.json({ code: wrappedJigsawSource.code, coach: {
      hasAuthorInstructions: true, authoredRule: 'wrapped-regions', title: wrappedJigsawSource.title,
    } })
  })

  const linked = await detectPuzzle('https://sudoku.coach/en/s/DMnw')
  const copied = await detectPuzzle(wrappedJigsawSource.code)

  assert.equal(fetch.mock.callCount(), 1)
  assert.equal(linked.format, 'Sudoku Coach')
  assert.equal(linked.title, wrappedJigsawSource.title)
  assert.deepEqual(linked, { ...copied, title: wrappedJigsawSource.title })
  assert.deepEqual(linked.sizedRules?.map(rule => rule.type), ['whispers', 'region-sum'])
  assert.equal(linked.givens, '0'.repeat(16))
  assert.equal(linked.grid?.size, 4)
  assert.ok(linked.grid && 'regions' in linked.grid)
})

test('the reviewed wrapped Mini Jigsaw keeps its topology when a supported rule is appended', async () => {
  const data = await decodeSudokuCoachPayload(wrappedJigsawSource.code)
  const combined = await detectPuzzle(coach({ ...data, givenConstraints: [
    ...(data.givenConstraints as unknown[]), { type: 'antiKnight', segments: [], settings: {} },
  ] }))

  assert.equal(combined.grid?.size, 4)
  assert.ok(combined.grid && 'wrapAround' in combined.grid && combined.grid.wrapAround)
  assert.deepEqual(combined.sizedRules?.map(rule => rule.type), ['whispers', 'region-sum', 'anti-knight'])
})

test('an unrelated 4 × 4 Jigsaw with regions crossing the flat edges does not gain wraparound rules', async () => {
  const regions = [0, 1, 1, 0, 0, 1, 1, 0, 2, 3, 3, 2, 2, 3, 3, 2]
  const imported = await detectPuzzle(coach({ gridSize: 4, givenDigits: '0'.repeat(16), regions }))
  assert.deepEqual(imported.grid && 'regions' in imported.grid ? imported.grid.regions : undefined,
    [[0, 3, 4, 7], [1, 2, 5, 6], [8, 11, 12, 15], [9, 10, 13, 14]])
  assert.ok(imported.grid && 'regions' in imported.grid)
  assert.equal(imported.grid.wrapAround, undefined)
})

test('imports line-wrapped Sudoku Coach codes without changing their decoded puzzle', async () => {
  const expected = await detectPuzzle(killerCode)
  const wrapped = killerCode.match(/.{1,40}/g)!.join('\n  ')
  assert.deepEqual(await detectPuzzle(wrapped), expected)
  assert.deepEqual(await detectPuzzle(`\n${wrapped}\n`), expected)
  assert.deepEqual(await decodeSudokuCoachPayload(wrapped), await decodeSudokuCoachPayload(killerCode))
  assert.deepEqual(await detectPuzzle(`https://sudoku.coach/en/play/%53Cv7_32_${killerCode.slice('SCv7_32_'.length)}`), expected)
})

test('imports the supplied Killer grid from a Sudoku Coach code or link', async () => {
  const puzzle = await detectPuzzle(killerCode)
  assert.equal(puzzle.format, 'Sudoku Coach')
  assert.equal(puzzle.givens, '000000300' + '0'.repeat(72))
  assert.equal(puzzle.variant?.id, 'killer-cages')
  const rule = puzzle.variant.puzzle.rules?.[0]
  assert.equal(rule?.type, 'killer-cages')
  assert.equal(rule.cages.length, 36)
  assert.deepEqual(rule.cages[0], { cells: [0, 9], sum: 10 })
  assert.deepEqual(rule.cages.at(-1), { cells: [79, 80], sum: 11 })
  assert.equal(new Set(rule.cages.flatMap(({ cells }) => cells)).size, 81)
  assert.equal(rule.cages.reduce((sum, cage) => sum + cage.sum, 0), 405)
  assert.deepEqual(await detectPuzzle(`sudoku.coach/en/play/${killerCode}`), puzzle)
  assert.deepEqual(await detectPuzzle(`https://sudoku.coach/en/solver/${killerCode}`), puzzle)
  const shared = `https://example.org/#variant=${encodeURIComponent(JSON.stringify(puzzle.variant))}`
  assert.deepEqual(await detectPuzzle(shared), { ...puzzle, format: 'Puzzle link' })
})

test('keeps the givens and irregular regions of a Jigsaw grid', async () => {
  const puzzle = await detectPuzzle(jigsawCode)
  assert.equal(puzzle.givens, '000000350080000200000090030100600000020000000000000000000000090000400005971005000')
  assert.equal(puzzle.variant?.id, 'jigsaw')
  const regions = puzzle.variant.puzzle.regions
  assert.equal(regions?.type, 'jigsaw')
  assert.equal(regions.regions.length, 9)
  assert.deepEqual(regions.regions[0], [0, 1, 2, 3, 10, 11, 12, 19, 28])
  assert.equal(new Set(regions.regions.flat()).size, 81)
})

test('keeps 9 × 9 Coach Current State digits and both kinds of candidates separate from givens and rules', async () => {
  const editable = [...STARTER].flatMap((digit, cell) => digit === '0' ? [cell] : [])
  const [placedCell, candidateCell, cornerOnlyCell] = editable
  const givenCell = [...STARTER].findIndex(digit => digit !== '0')
  const entries = [...EMPTY]
  entries[placedCell] = '1'
  const center = Array<number>(81).fill(0)
  const corner = Array<number>(81).fill(0)
  center[candidateCell] = 1 | 256
  corner[candidateCell] = 16
  corner[cornerOnlyCell] = 511
  const userDigits = [...entries]
  userDigits[givenCell] = STARTER[givenCell]
  const state = await detectPuzzle(coach({
    givenDigits: STARTER,
    userDigits: userDigits.join(''),
    userCellCandidates: center.map(mask => mask << 1).join('-'),
    userBoxCandidates: corner.map(mask => mask << 1).join('-'),
    givenConstraints: [
      { type: 'diagonalNegative', segments: [], settings: {} },
      { type: 'diagonalPositive', segments: [], settings: {} },
    ],
  }))
  assert.equal(state.givens, STARTER)
  assert.equal(state.variant?.puzzle.givens, STARTER)
  assert.deepEqual(state.progress, { entries: entries.join(''), center, corner })
  assert.deepEqual(state.variant?.puzzle.rules, [
    { type: 'diagonal', diagonal: 'main' },
    { type: 'diagonal', diagonal: 'anti' },
  ])
  assert.equal((await detectPuzzle(coach({}))).givens, EMPTY)
  assert.deepEqual(await detectPuzzle(coach({ givenDigits: STARTER, meta: { puzzleName: 'Classic puzzle' } })),
    { givens: STARTER, format: 'Sudoku Coach' })
  for (const [type, cells, rule] of [
    ['antiKnight', [], { type: 'anti-knight' }],
    ['thermometer', [0, 10, 11], { type: 'thermometer', cells: [0, 10, 11] }],
    ['arrow', [0, 10, 11], { type: 'arrow', circle: 0, cells: [10, 11] }],
  ] as const) {
    const puzzle = await detectPuzzle(coach({ givenDigits: STARTER,
      givenConstraints: [{ type, segments: cells.length ? [{ cells, parameters: {} }] : [], settings: {} }] }))
    assert.deepEqual(puzzle.variant?.puzzle.rules, [rule])
  }
})

test('Coach Current State keeps multiple player colors separate from the authored region', async () => {
  const house = [0, 1, 2, 9, 10, 11, 18, 19, 27]
  const givenConstraints = [{ type: 'region', segments: [{ cells: house }] }]
  const givenColours = Array.from({ length: 81 }, (_, cell) => house.includes(cell) ? '0' : '').join(',')
  const marks = Array<string>(81).fill('')
  marks[0] = '21'
  marks[80] = '3'
  const data = { givenDigits: STARTER, givenConstraints, givenColours,
    colours: ['green', 'blueHeavy', 'cyan', '#6c5ce7'], userColours: marks.join(',') }
  const imported = await detectPuzzle(coach(data))
  assert.deepEqual(imported.variant?.puzzle.rules, [{ type: 'extra-house', cells: house }])
  assert.deepEqual(imported.progress, {
    entries: EMPTY, center: Array(81).fill(0), corner: Array(81).fill(0),
    importedCellColors: { 0: ['blueHeavy', 'cyan'], 80: ['#6c5ce7'] },
  })
  assert.equal((await detectPuzzle(coach({ ...data, userColours: ','.repeat(80) }))).progress, undefined)
  assert.equal((await detectPuzzle(coach({ ...data, userColours: undefined }))).progress, undefined)
  for (const userColours of ['1', '4' + ','.repeat(80), '11' + ','.repeat(80)]) {
    await assert.rejects(detectPuzzle(coach({ ...data, userColours })), /invalid cell colors/)
  }
  await assert.rejects(detectPuzzle(coach({ ...data, colours: ['green', 'var(--custom)', 'cyan', '#6c5ce7'] })),
    /invalid or unsupported cell colors/)
})

test('Coach Current State decodes candidate colors without changing either candidate style', async () => {
  const palette = ['blueHeavy', 'orangeHeavy', ...Array(8).fill('blue'), '#542aff']
  const masks = [4, 32, ...Array(79).fill(0)].join('-')
  const data = { colours: palette, userCellCandidates: masks, userBoxCandidates: masks, userCellCandidatesColours: '0+2+0-1+5+1-80+9+A' }
  const { progress } = await detectPuzzle(coach(data))
  assert.deepEqual(progress?.importedCandidateColors, { 0: { 2: 'blueHeavy' }, 1: { 5: 'orangeHeavy' }, 80: { 9: '#542aff' } })
  assert.deepEqual(progress?.center, [2, 16, ...Array(79).fill(0)])
  assert.deepEqual(progress?.corner, progress?.center)
  assert.deepEqual((await detectPuzzle(coach({ colours: palette, userCellCandidatesColours: '80+9+A' }))).progress, {
    entries: EMPTY, center: Array(81).fill(0), corner: Array(81).fill(0), importedCandidateColors: { 80: { 9: '#542aff' } },
  })
  for (const userCellCandidatesColours of ['81+2+0', '0+0+0', '0+2+B', '0+2+0-0+2+1', '0+2+0-', '00+2+0']) {
    await assert.rejects(detectPuzzle(coach({ ...data, userCellCandidatesColours })), /invalid or unsupported candidate colors/)
  }
  await assert.rejects(detectPuzzle(coach({ ...data, colours: ['var(--bad)'] })), /invalid or unsupported candidate colors/)
})

test('Coach Current State preserves Quick Draw lines, edge crosses, and cell symbols', async () => {
  const diagonal = { type: 'diagonalNegative', segments: [] }
  const data = {
    givenDigits: STARTER, givenConstraints: [diagonal],
    quickDrawLineSegments: {
      '0.5/0.5=>2.5/3.5': { colour: 'blueHeavy' },
      '0/1=>1/1': { colour: '#3af89c' },
      '-0.5/0.5=>0.5/0.5': { colour: 'grey' },
    },
    quickDrawSymbols: { '1/0.5': { shape: 'cross', colour: 'redHeavy' } },
    cells: {
      0: { quickSymbol: { shape: 'circle', colour: 'greenHeavy' } },
      40: { quickSymbol: { shape: 'square', colour: 'orangeHeavy' } },
      80: { quickSymbol: { shape: 'cross', colour: 'purpleHeavy' } },
    },
  }
  const result = await detectPuzzle(coach(data))
  assert.equal(result.givens, STARTER)
  assert.deepEqual(result.variant?.puzzle.rules, [{ type: 'diagonal', diagonal: 'main' }])
  assert.deepEqual(result.progress, {
    entries: EMPTY, center: Array(81).fill(0), corner: Array(81).fill(0),
    importedDrawings: [
      { shape: 'line', from: [.5, .5], to: [2.5, 3.5], color: 'blueHeavy' },
      { shape: 'line', from: [0, 1], to: [1, 1], color: '#3af89c' },
      { shape: 'line', from: [-.5, .5], to: [.5, .5], color: 'grey' },
      { shape: 'cross', at: [1, .5], color: 'redHeavy' },
      { shape: 'circle', at: [.5, .5], color: 'greenHeavy' },
      { shape: 'square', at: [4.5, 4.5], color: 'orangeHeavy' },
      { shape: 'cross', at: [8.5, 8.5], color: 'purpleHeavy' },
    ],
  })
  for (const override of [
    { quickDrawLineSegments: { '1.2/1=>1/1': { colour: 'red' } } },
    { quickDrawLineSegments: { '1/1=>1/1': { colour: 'red' } } },
    { quickDrawLineSegments: { '0/0=>1/1': { colour: 'var(--unsafe)' } } },
    { quickDrawSymbols: { '1/1': { shape: 'cross', colour: 'red' } } },
    { quickDrawSymbols: { '1/0.5': { shape: 'circle', colour: 'red' } } },
    { cells: { 81: data.cells[0] } },
    { cells: { 0: { ...data.cells[0], predefinedLetters: 'A' } } },
    { cells: { 0: { quickSymbol: { shape: 'triangle', colour: 'red' } } } },
  ]) await assert.rejects(detectPuzzle(coach({ ...data, ...override })), /invalid or unsupported Quick Draw/)
})

test('ignores 9 × 9 Coach candidate marks without a cell coordinate', async () => {
  for (const cellCandidates of [0, 511]) {
    const imported = await detectPuzzle(coach({ givenDigits: STARTER, cells: { 'NaN,NaN': { cellCandidates } } }))
    assert.equal(imported.format, 'Sudoku Coach')
    assert.equal(imported.givens, STARTER)
    assert.equal(imported.progress, undefined)
  }
  for (const cellCandidates of [-1, 1.5, 512]) {
    await assert.rejects(detectPuzzle(coach({ cells: { 'NaN,NaN': { cellCandidates } } })), /invalid or unsupported Quick Draw/)
  }
})

test('accepts empty Coach Current State and reports malformed progress separately from givens', async () => {
  const emptyMasks = Array(81).fill('0').join('-')
  assert.deepEqual(await detectPuzzle(coach({
    givenDigits: STARTER, userDigits: EMPTY, userCellCandidates: emptyMasks, userBoxCandidates: '',
  })), { givens: STARTER, format: 'Sudoku Coach' })
  const wrongGiven = [...EMPTY]
  const givenCell = [...STARTER].findIndex(digit => digit !== '0')
  wrongGiven[givenCell] = STARTER[givenCell] === '1' ? '2' : '1'
  await assert.rejects(detectPuzzle(coach({ givenDigits: STARTER, userDigits: wrongGiven.join('') })), /replaces a given/)
  await assert.rejects(detectPuzzle(coach({ givenDigits: STARTER, userDigits: '123' })), /invalid placed digits/)
  for (const mask of ['2-4', '1024' + emptyMasks.slice(1), '513' + emptyMasks.slice(1), '0x2' + emptyMasks.slice(1)]) {
    await assert.rejects(detectPuzzle(coach({ givenDigits: STARTER, userBoxCandidates: mask })), /invalid candidate marks/)
  }
})

test('imports Windoku regions and keeps them through sharing', async () => {
  const givenConstraints = WINDOKU_REGIONS.map(cells => ({
    type: 'region', segments: [{ cells, parameters: {} }],
    settings: { opacity: 255, colour: '#d68a8a', shapeSize: 100, borderColour: '#aaaaaa', borderThickness: 0 },
  }))
  const source = coach({ givenDigits: '000000070700000056000590000000000300040001090016000000000000800003254000007100000', givenConstraints })
  const imported = await detectPuzzle(source)
  assert.equal(imported.variant?.id, 'windoku')
  assert.deepEqual(imported.variant.puzzle.rules, WINDOKU_REGIONS.map(cells => ({ type: 'extra-house', cells })))
  const shared = 'https://example.org/#variant=' + encodeURIComponent(JSON.stringify(imported.variant))
  assert.deepEqual(await detectPuzzle(shared), { ...imported, format: 'Puzzle link' })
  const partial = await detectPuzzle(coach({ givenConstraints: givenConstraints.slice(1) }))
  assert.equal(partial.variant?.id, 'mixed')
  assert.deepEqual(partial.variant.puzzle.rules, WINDOKU_REGIONS.slice(1).map(cells => ({ type: 'extra-house', cells })))
  const repeated = await detectPuzzle(coach({ givenConstraints: [
    ...givenConstraints, { type: 'region', segments: [{ cells: WINDOKU_REGIONS[0], parameters: {} }] },
  ] }))
  assert.equal(repeated.variant?.id, 'mixed')
  assert.equal(repeated.variant.puzzle.rules?.length, 5)
  const short = WINDOKU_REGIONS[0].slice(1)
  const shaded = await detectPuzzle(coach({ givenConstraints: [{
    type: 'region', segments: [{ cells: short, parameters: {} }],
  }] }))
  assert.equal(shaded.variant?.id, 'mixed')
  assert.deepEqual(shaded.variant.puzzle.rules, [{ type: 'distinct-cells', cells: short }])
  await assert.rejects(detectPuzzle(coach({ givenConstraints: [{ type: 'region', segments: [
    { cells: [...short, short[0]], parameters: {} },
  ] }] })), /unsupported or invalid/)
})

test('opens f-puzzles links, raw exports, and SudokuPad f-puzzles links', async () => {
  const grid = Array.from({ length: 9 }, (_, row) => Array.from({ length: 9 }, (_, column) => {
    const value = Number(STARTER[row * 9 + column])
    return value ? { value, given: true } : { value: 8, centerPencilMarks: [1, 2] }
  }))
  const json = JSON.stringify({ size: 9, grid, ruleset: 'Normal sudoku rules apply.' })
  const code = lzString.compressToBase64(json)
  const parsed = { givens: STARTER, format: 'f-puzzles' }
  assert.deepEqual(await detectPuzzle(json), parsed)
  assert.deepEqual(await detectPuzzle(code), parsed)
  assert.deepEqual(await detectPuzzle(`https://f-puzzles.com/?load=${encodeURIComponent(code)}`), parsed)
  assert.deepEqual(await detectPuzzle(`https://sudokupad.app/fpuzzles${encodeURIComponent(code)}`), { ...parsed, format: 'SudokuPad' })
  const result = await detectPuzzle(JSON.stringify({ size: 9, grid, killercage: [{ cells: ['R1C1', 'R1C2'], value: '8' }] }))
  assert.deepEqual(result.variant?.puzzle.rules, [{ type: 'killer-cages', cages: [{ cells: [0, 1], sum: 8 }] }])
  const fogged = await detectPuzzle(JSON.stringify({ size: 9, grid, fogofwar: ['R1C1'] }))
  assert.equal(fogged.variant?.id, 'mixed')
  assert.deepEqual(fogged.variant?.fog?.initialCells, [0, 1, 9, 10])
})

test('reports unsupported or damaged codes without treating them as Classic', async ({ mock }) => {
  await assert.rejects(detectPuzzle('SCv6_32_0000'), /unsupported format/)
  await assert.rejects(detectPuzzle('SCv7_32_zzzz'), /invalid character/)
  await assert.rejects(detectPuzzle('SCv7_32_0000'), /could not be opened/)
  await assert.rejects(detectPuzzle(coach({ givenConstraints: null })), /invalid rules/)
  await assert.rejects(detectPuzzle(coach({ colours: null })), /invalid color palette/)
  await assert.rejects(detectPuzzle(coach({ colours: 'not-a-palette' })), /invalid color palette/)
  await assert.rejects(detectPuzzle(coach({ givenColours: null })), /invalid authored colors/)
  for (const field of ['userDigits', 'userCellCandidates', 'userBoxCandidates', 'userColours', 'userCellCandidatesColours']) {
    await assert.rejects(detectPuzzle(coach({ [field]: null })), new RegExp(`invalid ${field} value`))
  }
  await assert.rejects(detectPuzzle(coach({ userFutureProgress: { selectedDigit: 4 } })), /unsupported field \(userFutureProgress\)/)
  mock.method(globalThis, 'fetch', async (path: string) => {
    assert.ok(['/api/v1/import/sudokupad/example-share-id', '/api/v1/import/sudokupad/endless/p8eox828os', '/api/v1/import/sudoku-coach/DMnw'].includes(path))
    return Response.json({ error: 'The published puzzle could not be found.' }, { status: 404 })
  })
  await assert.rejects(detectPuzzle('https://sudoku.coach/en/s/DMnw'), /published puzzle could not be found/)
  await assert.rejects(detectPuzzle('https://sudokupad.app/example-share-id'), /published puzzle could not be found/)
  await assert.rejects(detectPuzzle(coach({ givenConstraints: [{ type: 'globalModularity', segments: [] }] })), /unsupported rule type \(globalModularity\)/)
  await assert.rejects(detectPuzzle(coach({ givenConstraints: [{ type: 'cage', segments: [] }] })), /no Killer cages/)
  await assert.rejects(detectPuzzle(coach({ givenConstraints: [
    { type: 'antiKnight', segments: [] },
    { type: 'globalModularity', segments: [] },
  ] })), /unsupported rule type \(globalModularity\)/)
  await assert.rejects(detectPuzzle('x'.repeat(MAX_IMPORT_LENGTH + 1)), /one puzzle at a time/)
  const oversizedExport = JSON.stringify({ format: 'sudoku-app-puzzle', version: 1, title: 'Large export',
    givens: STARTER, padding: 'x'.repeat(MAX_DECODED_LENGTH) })
  await assert.rejects(detectPuzzle(oversizedExport), /one puzzle at a time/)
})

test('authored mixed fixtures require their rules and have independently verified completions', () => {
  for (const [name, { puzzle, solution }] of Object.entries(mixedFixtures)) {
    const full = countMixedSolutions(puzzle)
    assert.equal(full.count, 1, name)
    assert.equal(full.solution, solution, name)
    assert.equal(countMixedSolutions({ ...puzzle, rules: puzzle.rules?.filter(rule => rule.type !== 'killer-cages') }).count, 2, name)
    if (name === 'x-killer') assert.equal(countMixedSolutions({
      ...puzzle, rules: puzzle.rules?.filter(rule => rule.type !== 'diagonal'),
    }).count, 2)
  }
})

test('Coach, f-puzzles, and native share links preserve the complete mixed puzzle', async () => {
  for (const fixture of Object.values(mixedFixtures)) {
    for (const source of [fixture.coach, fixture.fpuzzles]) {
      const imported = await detectPuzzle(source)
      assert.equal(imported.variant?.id, 'mixed')
      // f-puzzles stores unordered diagonal flags; Coach stores an ordered constraint list.
      const expected = structuredClone(fixture.puzzle)
      if (source === fixture.fpuzzles && expected.rules?.[0]?.type === 'diagonal') {
        expected.rules = [expected.rules[1], expected.rules[0], ...expected.rules.slice(2)]
      }
      assert.deepEqual(imported.variant.puzzle, expected)
      assert.equal(isPlayablePuzzle('mixed', imported.variant.puzzle), true)
      const link = 'https://example.org/#variant=' + encodeURIComponent(JSON.stringify(imported.variant))
      assert.deepEqual(await detectPuzzle(link), { ...imported, format: 'Puzzle link' })
    }
  }
  assert.equal(variantName({ id: 'mixed', puzzle: mixedFixtures['x-killer'].puzzle }), 'Diagonal + Killer')
  assert.equal(variantName({ id: 'mixed', puzzle: mixedFixtures['jigsaw-killer'].puzzle }), 'Jigsaw + Killer')
})

test('mixed imports preserve interleaved rule indices and explain every rule family', async () => {
  const constraints = [
    { type: 'cage', segments: [{ cells: [10, 11], parameters: { sum: 3 } }], settings: {} },
    { type: 'region', segments: [{ cells: WINDOKU_REGIONS[0], parameters: {} }], settings: {} },
    { type: 'diagonalPositive', segments: [], settings: {} },
    { type: 'thermometer', segments: [{ cells: [0, 1, 2], parameters: {} }], settings: {} },
    { type: 'arrow', segments: [{ cells: [4, 13, 14], parameters: {} }], settings: {} },
    { type: 'antiKnight', segments: [], settings: {} },
  ]
  const imported = await detectPuzzle(coach({ givenConstraints: constraints }))
  assert.equal(imported.variant?.id, 'mixed')
  assert.deepEqual(imported.variant.puzzle.rules, [
    { type: 'killer-cages', cages: [{ cells: [10, 11], sum: 3 }] },
    { type: 'extra-house', cells: WINDOKU_REGIONS[0] },
    { type: 'diagonal', diagonal: 'anti' },
    { type: 'thermometer', cells: [0, 1, 2] },
    { type: 'arrow', circle: 4, cells: [13, 14] },
    { type: 'anti-knight' },
  ])
  const descriptions = variantRuleDescriptions(imported.variant.puzzle)
  for (const rule of ['extra region', 'top-right to bottom-left', 'cage', 'thermometer', 'arrow', 'knight']) {
    assert.ok(descriptions.some(description => description.toLowerCase().includes(rule)), rule)
  }
  assert.equal(isPlayablePuzzle('killer-cages', imported.variant.puzzle), false)
  for (const invalid of [
    { type: 'extra-house', cells: [...WINDOKU_REGIONS[0].slice(1), WINDOKU_REGIONS[0][1]] },
    { type: 'thermometer', cells: [0, 81] },
    { type: 'arrow', circle: 4, cells: [4] },
    { type: 'parity', parity: 'neither', cells: [0] },
  ]) assert.equal(isPlayablePuzzle('mixed', { ...imported.variant.puzzle, rules: [...imported.variant.puzzle.rules!, invalid] }), false)
})

test('Coach white and black dot layers keep independent negative flags and shared edges', async () => {
  const imported = await detectPuzzle(coach({ givenConstraints: [
    { type: 'difference', segments: [{ cells: [7, 8], parameters: {} }], settings: { negativeConstraint: true } },
    { type: 'ratio', segments: [{ cells: [8, 7], parameters: { ratio: 2 } }], settings: { negativeConstraint: false } },
  ] }))
  assert.equal(imported.variant?.id, 'kropki')
  assert.deepEqual(imported.variant.puzzle.rules, [
    { type: 'kropki', consecutive: { pairs: [[7, 8]], negative: true } },
    { type: 'kropki', ratioTwo: { pairs: [[8, 7]], negative: false } },
  ])
  const rules = variantRuleDescriptions(imported.variant.puzzle)
  assert.ok(rules.includes('Digits in cells sharing an edge without a Kropki dot cannot be consecutive.'))
  assert.ok(!rules.includes('For cells sharing an edge without a Kropki dot, neither digit can be twice the other.'))
  const numbered = await detectPuzzle(coach({ givenConstraints: [
    { type: 'difference', segments: [{ cells: [7, 8], parameters: { difference: 2 } }] },
    { type: 'ratio', segments: [{ cells: [7, 8], parameters: { ratio: 3 } }], settings: { negativeConstraint: true } },
    { type: 'ratio', segments: [{ cells: [18, 19], parameters: { ratio: 2 } }] },
  ] }))
  assert.deepEqual(numbered.variant?.puzzle.rules, [
    { type: 'labeled-dots', relation: 'difference', marks: [{ cells: [7, 8], value: 2 }] },
    { type: 'labeled-dots', relation: 'ratio', marks: [{ cells: [7, 8], value: 3 }], negative: true },
    { type: 'labeled-dots', relation: 'ratio', marks: [{ cells: [18, 19], value: 2 }] },
  ])
  for (const constraint of [
    { type: 'difference', segments: [{ cells: [7, 8], parameters: { difference: 9 } }], settings: {} },
    { type: 'ratio', segments: [{ cells: [7, 8], parameters: { ratio: 1 } }], settings: {} },
    { type: 'ratio', segments: [{ cells: [7, 7], parameters: {} }], settings: {} },
    { type: 'ratio', segments: [{ cells: [7, 8], parameters: {} }], settings: { negativeConstraint: 'true' } },
  ]) await assert.rejects(detectPuzzle(coach({ givenConstraints: [constraint] })), /invalid|unsupported|must be a whole number/)
})

test('every Classic share format round-trips sparse and dense grids without player progress', async () => {
  let state = 0x13579bdf
  const random = () => (state = Math.imul(state, 1664525) + 1013904223 >>> 0)
  const grids = [EMPTY, '123456789'.repeat(9), STARTER,
    ...Array.from({ length: 80 }, () => Array.from({ length: 81 }, () => String(random() % 10)).join(''))]
  for (const givens of grids) {
    for (const format of ['givens', 'grid', 'hodoku', 'exchange', 'coach'] as const) {
      assert.equal((await detectPuzzle(exportPuzzle(givens, format))).givens, givens, format)
    }
  }
})

test('native fragments take precedence over provider codes and provider domains match exactly', async () => {
  const imported = { givens: STARTER, format: 'Puzzle link' }
  const fragment = '#puzzle=' + STARTER
  for (const input of [
    'https://f-puzzles.com/?load=unreadable' + fragment,
    'www.Sudoku.Coach/en/play/SCv6_32_0000' + fragment,
    'https://sudokupad.app/sclunsupported' + fragment,
  ]) {
    assert.deepEqual(await detectPuzzle(input), imported)
  }
  await assert.rejects(
    detectPuzzle('https://sudoku.coach.example/en/play/' + STARTER),
    /link format is not supported/,
  )
  await assert.rejects(detectPuzzle('{"puzzle":"other-format"}'), /Enter exactly 81 cells/)
})

test('supported SudokuPad hosts, compact codes, and encoded f-puzzles exports preserve givens', async () => {
  const grid = Array.from({ length: 9 }, (_, row) => Array.from({ length: 9 }, (_, column) => {
    const value = Number(STARTER[row * 9 + column])
    return value ? { value, given: true } : {}
  }))
  const code = lzString.compressToBase64(JSON.stringify({ size: 9, grid }))
  for (const host of ['sudokupad.app', 'beta.sudokupad.app', 'sudokupad.svencodes.com', 'app.crackingthecryptic.com']) {
    for (const payload of [`scf${shortGrid}`, `fpuz${encodeURIComponent(code)}`, `fpuzzles${encodeURIComponent(code)}`]) {
      const imported = await detectPuzzle(`https://${host}/${payload}/`)
      assert.equal(imported.givens, STARTER, `${host}/${payload}`)
      assert.equal(imported.format, 'SudokuPad')
    }
  }
  for (const input of [`scf${shortGrid}`, `fpuz${code}`, `fpuzzles${code}`]) {
    assert.equal((await detectPuzzle(input)).givens, STARTER, input)
  }
})

test('imports the published Chaos Construction: Seven puzzle and thermometers', async () => {
  const puzzle = await detectPuzzle('https://sudokupad.app/xqp0zvrs5f')
  assert.equal(puzzle.format, 'SudokuPad')
  assert.equal(puzzle.title, 'Chaos Construction: Seven')
  assert.equal(puzzle.sizedAuthor, 'Phistomefel')
  assert.equal(puzzle.givens, '0'.repeat(36))
  assert.deepEqual(puzzle.grid, SIX_BOXLESS_GRID)
  assert.deepEqual(puzzle.sizedRules, [
    { type: 'chaos-construction' },
    { type: 'thermometer', cells: [9, 8] },
    { type: 'thermometer', cells: [15, 21, 26] },
  ])
})

test('SudokuPad endless links preserve Windoku and X-Sudoku rules', async ({ mock }) => {
  const grid = Array.from({ length: 9 }, (_, row) => `[${Array.from({ length: 9 }, (_, column) =>
    row === 0 && column === 0 ? '{v:8}' : '{}').join(',')}]`).join(',')
  const boxes = Array.from({ length: 9 }, (_, box) => `[${Array.from({ length: 9 }, (_, offset) => {
    const row = Math.floor(box / 3) * 3 + Math.floor(offset / 3)
    const column = box % 3 * 3 + offset % 3
    return `[${row},${column}]`
  }).join(',')}]`).join(',')
  const windokuMarks = [[2.5, 2.5], [2.5, 6.5], [6.5, 2.5], [6.5, 6.5]]
    .map(([row, column]) => `{ct:[${row},${column}],w:3,h:3,c2:CFCFCF}`).join(',')
  const metadata = "metadata:{rules:['Normal sudoku rules apply.','Windoku: there are 4 indicated additional 3x3 regions.','X-sudoku: digits cannot repeat along major diagonals.'],author:'sudokusolver.nl',t:'X4Q-Sudoku',nextpuzzle:'endless/zt5zmk2jnc'}"
  const compact = `{id:'ewA4r0aP13sPxwAjutK7w2',${metadata},windoku:t,'diagonal+':t,'diagonal-':t,ce:[${grid}],re:[${boxes}],u:[${windokuMarks}],l:[{wp:[[0,0],[9,9]],c:34BBE6,th:2},{wp:[[0,9],[9,0]],c:34BBE6,th:2}]}`
  const code = 'scl' + lzString.compressToBase64(compact)
  mock.method(globalThis, 'fetch', async (path: string) => {
    assert.equal(path, '/api/v1/import/sudokupad/endless/p8eox828os')
    return Response.json({ code })
  })

  const puzzle = await detectPuzzle('https://sudokupad.app/endless/p8eox828os')
  assert.equal(puzzle.format, 'SudokuPad')
  assert.equal(puzzle.givens, '8' + '0'.repeat(80))
  assert.equal(puzzle.title, 'X4Q-Sudoku')
  assert.equal(puzzle.variant?.puzzle.rules?.length, 6)
  assert.equal(isPlayablePuzzle('mixed', puzzle.variant!.puzzle), true)
})

test('internal sharing round-trips all eight playable variants and fragment-only links', async () => {
  const puzzle = (extra: Partial<VariantPuzzle>): VariantPuzzle => ({ version: 1, givens: EMPTY, ...extra })
  const variants = [
    { id: 'killer-cages', puzzle: puzzle({ rules: [{ type: 'killer-cages', cages: [{ cells: [0, 1], sum: 3 }] }] }) },
    { id: 'windoku', puzzle: puzzle({ rules: WINDOKU_REGIONS.map(cells => ({ type: 'extra-house' as const, cells })) }) },
    { id: 'diagonal', puzzle: puzzle({ rules: [{ type: 'diagonal', diagonal: 'main' }, { type: 'diagonal', diagonal: 'anti' }] }) },
    { id: 'jigsaw', puzzle: puzzle({ regions: jigsawLayout(variantSeeds.jigsaw.easy![0].regions!) }) },
    { id: 'anti-knight', puzzle: puzzle({ rules: [{ type: 'anti-knight' }] }) },
    { id: 'thermometer', puzzle: puzzle({ rules: [{ type: 'thermometer', cells: [0, 1, 2] }] }) },
    { id: 'arrow', puzzle: puzzle({ rules: [{ type: 'arrow', circle: 0, cells: [9, 10] }] }) },
    { id: 'kropki', puzzle: puzzle({ rules: [{ type: 'kropki', consecutive: { pairs: [[0, 1]] }, ratioTwo: { pairs: [[9, 10]] } }] }) },
  ]
  for (const variant of variants) {
    assert.ok(isPlayablePuzzle(variant.id, variant.puzzle), variant.id)
    const fragment = '#variant=' + encodeURIComponent(JSON.stringify(variant))
    for (const input of [fragment, `https://example.org/${fragment}`]) {
      assert.deepEqual(await detectPuzzle(input), { givens: EMPTY, format: 'Puzzle link', variant }, variant.id)
    }
  }
  const jigsaw = variants.find(variant => variant.id === 'jigsaw')!
  assert.equal(isPlayablePuzzle(jigsaw.id, { ...jigsaw.puzzle,
    regions: { ...jigsaw.puzzle.regions!, futureRegionSemantics: true },
  }), false)
  assert.equal((await detectPuzzle('#puzzle=' + STARTER)).givens, STARTER)
})

test('f-puzzles preserves diagonal directions, Killer cages, and irregular region labels', async () => {
  const regions = jigsawLayout(variantSeeds.jigsaw.easy![0].regions!)
  const membership = Array<number>(81)
  regions.regions.forEach((cells, index) => cells.forEach(cell => { membership[cell] = index + 1 }))
  const grid = Array.from({ length: 9 }, (_, row) => Array.from({ length: 9 }, (_, column) => ({
    region: membership[row * 9 + column],
  })))
  assert.deepEqual((await detectPuzzle(JSON.stringify({ size: 9, grid }))).variant?.puzzle.regions, regions)
  const plain = grid.map(row => row.map(() => ({})))
  const diagonals = await detectPuzzle(JSON.stringify({ size: 9, grid: plain, 'diagonal+': true, 'diagonal-': true }))
  assert.deepEqual(diagonals.variant?.puzzle.rules, [{ type: 'diagonal', diagonal: 'anti' }, { type: 'diagonal', diagonal: 'main' }])
  const killer = await detectPuzzle(JSON.stringify({ size: 9, grid: plain, killercage: [{ cells: ['r1c1', 'r1c2'], value: 3 }] }))
  assert.deepEqual(killer.variant?.puzzle.rules, [{ type: 'killer-cages', cages: [{ cells: [0, 1], sum: 3 }] }])
})

test('imports the published 6 × 6 F-Puzzles Killer puzzle through every link form', async () => {
  assert.match(sixBySixKillerSource.source, /GAS_Leak_32/)
  assert.match(sixBySixKillerSource.fPuzzlesSource, /f-puzzles\.com/)
  assert.match(sixBySixKillerSource.sudokuPadSource, /sudokupad\.app\/fpuz/)
  assert.deepEqual(JSON.parse(lzString.decompressFromBase64(sixBySixKillerSource.code)!), sixBySixKillerSource.puzzle)

  const expectedCages = [
    { cells: [10, 16], sum: 4 },
    { cells: [19, 25], sum: 11 },
    { cells: [21, 27], sum: 10 },
    { cells: [8, 14], sum: 3 },
    { cells: [22, 23], sum: 5 },
    { cells: [12, 13], sum: 9 },
  ]
  const expected = {
    givens: '0'.repeat(36), format: 'SudokuPad',
    grid: { size: 6, boxRows: 2, boxColumns: 3 },
    sizedRules: [{ type: 'killer-cages', cages: expectedCages }],
    title: sixBySixKillerSource.title, sizedAuthor: '???',
    authoredSolution: '326145541236632514154623263451415362',
  }
  for (const input of [
    JSON.stringify(sixBySixKillerSource.puzzle),
    sixBySixKillerSource.code,
    `https://f-puzzles.com/?load=${encodeURIComponent(sixBySixKillerSource.code)}`,
    `https://sudokupad.app/fpuzzles${encodeURIComponent(sixBySixKillerSource.code)}`,
    sixBySixKillerSource.sudokuPadSource,
  ]) {
    const imported = await detectPuzzle(input)
    assert.deepEqual({ ...imported, format: 'SudokuPad' }, expected)
  }
})

test('rejects 6 × 6 Killer clues that do not match the F-Puzzles ruleset', async () => {
  const puzzle = sixBySixKillerSource.puzzle
  const missingCages = { ...puzzle, killercage: undefined }
  await assert.rejects(detectPuzzle(JSON.stringify(missingCages)), /metadata that does not match/)
  const missingDeclaration = { ...puzzle, ruleset: 'Normal 6x6 sudoku rules apply.' }
  await assert.rejects(detectPuzzle(JSON.stringify(missingDeclaration)), /metadata that does not match/)
  const invalidCage = { ...puzzle, killercage: [{ cells: ['R2C5', 'R3C5'], value: '99' }] }
  await assert.rejects(detectPuzzle(JSON.stringify(invalidCage)), /invalid sized rules/)
})

test('imports the published 6 × 6 F-Puzzles X-Sums through every route', async () => {
  assert.match(sixBySixXSumSource.source, /logic-masters\.de.*0006SB/)
  assert.match(sixBySixXSumSource.fPuzzlesSource, /f-puzzles\.com.*id=yftuc9m7/)
  assert.deepEqual(JSON.parse(lzString.decompressFromBase64(sixBySixXSumSource.code)!), sixBySixXSumSource.puzzle)

  const expectedRules = [
    { type: 'x-sum', direction: 'north', cells: [34, 28, 22, 16, 10, 4], sum: 6 },
    { type: 'x-sum', direction: 'north', cells: [32, 26, 20, 14, 8, 2], sum: 10 },
    { type: 'x-sum', direction: 'east', cells: [6, 7, 8, 9, 10, 11], sum: 15 },
    { type: 'x-sum', direction: 'west', cells: [5, 4, 3, 2, 1, 0], sum: 14 },
    { type: 'x-sum', direction: 'west', cells: [29, 28, 27, 26, 25, 24], sum: 1 },
    { type: 'x-sum', direction: 'east', cells: [18, 19, 20, 21, 22, 23], sum: 8 },
  ]
  const inputs = [
    [JSON.stringify(sixBySixXSumSource.puzzle), 'f-puzzles'],
    [sixBySixXSumSource.code, 'f-puzzles'],
    [`https://f-puzzles.com/?load=${encodeURIComponent(sixBySixXSumSource.code)}`, 'f-puzzles'],
    [`https://sudokupad.app/fpuz${encodeURIComponent(sixBySixXSumSource.code)}`, 'SudokuPad'],
  ] as const
  for (const [input, format] of inputs) {
    const imported = await detectPuzzle(input)
    assert.equal(imported.format, format)
    assert.equal(imported.givens, '0'.repeat(36))
    assert.deepEqual(imported.grid, { size: 6, boxRows: 2, boxColumns: 3 })
    assert.deepEqual(imported.sizedRules, expectedRules)
    assert.equal(imported.title, sixBySixXSumSource.title)
    assert.equal(imported.sizedAuthor, sixBySixXSumSource.author)
  }
})

test('rejects 6 × 6 X-Sum text that does not match its rules and clues', async () => {
  const puzzle = sixBySixXSumSource.puzzle
  await assert.rejects(detectPuzzle(JSON.stringify({ ...puzzle, text: undefined })), /rules that do not match its text clues/)
  await assert.rejects(detectPuzzle(JSON.stringify({ ...puzzle, ruleset: 'Normal sudoku rules apply.' })), /rules that do not match its text clues/)

  const text = puzzle.text as Array<Record<string, unknown>>
  const unsupportedText = { ...puzzle, text: [{ ...text[0], fontC: '#ff0000' }, ...text.slice(1)] }
  await assert.rejects(detectPuzzle(JSON.stringify(unsupportedText)), /unsupported X-Sum text clue/)
  const insideGrid = { ...puzzle, text: [{ ...text[0], cells: ['R1C1'] }, ...text.slice(1)] }
  await assert.rejects(detectPuzzle(JSON.stringify(insideGrid)), /invalid outside clue cell/)
  const invalidSum = { ...puzzle, text: [{ ...text[0], value: '22' }, ...text.slice(1)] }
  await assert.rejects(detectPuzzle(JSON.stringify(invalidSum)), /invalid X-Sum clue/)
  const duplicateClue = { ...puzzle, text: [...text, text[0]] }
  await assert.rejects(detectPuzzle(JSON.stringify(duplicateClue)), /repeats an X-Sum text clue/)
})

test('imports the published 9 × 9 F-Puzzles X-Sums through JSON and encoded routes', async () => {
  const source = nineByNineXSumSource
  assert.match(source.source, /logic-masters\.de.*000F7W/)
  assert.match(source.sudokuPadSource, /sudokupad\.app\/84msmls60h/)
  assert.deepEqual(JSON.parse(lzString.decompressFromBase64(source.code)!), source.puzzle)
  assert.equal(source.sudokuPadCode, `fpuz${source.code}`)

  const expectedRules = [
    { type: 'x-sum', direction: 'east', cells: [0, 1, 2, 3, 4, 5, 6, 7, 8], sum: 15 },
    { type: 'x-sum', direction: 'east', cells: [9, 10, 11, 12, 13, 14, 15, 16, 17], sum: 16 },
    { type: 'x-sum', direction: 'east', cells: [18, 19, 20, 21, 22, 23, 24, 25, 26], sum: 20 },
    { type: 'x-sum', direction: 'east', cells: [27, 28, 29, 30, 31, 32, 33, 34, 35], sum: 40 },
    { type: 'x-sum', direction: 'south', cells: [5, 14, 23, 32, 41, 50, 59, 68, 77], sum: 22 },
    { type: 'x-sum', direction: 'south', cells: [7, 16, 25, 34, 43, 52, 61, 70, 79], sum: 11 },
    { type: 'x-sum', direction: 'west', cells: [53, 52, 51, 50, 49, 48, 47, 46, 45], sum: 25 },
    { type: 'x-sum', direction: 'west', cells: [62, 61, 60, 59, 58, 57, 56, 55, 54], sum: 35 },
    { type: 'x-sum', direction: 'west', cells: [71, 70, 69, 68, 67, 66, 65, 64, 63], sum: 37 },
    { type: 'x-sum', direction: 'west', cells: [80, 79, 78, 77, 76, 75, 74, 73, 72], sum: 39 },
    { type: 'x-sum', direction: 'north', cells: [75, 66, 57, 48, 39, 30, 21, 12, 3], sum: 14 },
    { type: 'x-sum', direction: 'north', cells: [73, 64, 55, 46, 37, 28, 19, 10, 1], sum: 23 },
  ]
  const inputs = [
    [JSON.stringify(source.puzzle), 'f-puzzles'],
    [source.code, 'f-puzzles'],
    [`https://f-puzzles.com/?load=${encodeURIComponent(source.code)}`, 'f-puzzles'],
    [source.sudokuPadCode, 'f-puzzles'],
    [`https://sudokupad.app/fpuz${encodeURIComponent(source.code)}`, 'SudokuPad'],
  ] as const
  for (const [input, format] of inputs) {
    const imported = await detectPuzzle(input)
    assert.equal(imported.format, format)
    assert.equal(imported.givens, '0'.repeat(81))
    assert.equal(imported.title, source.title)
    assert.equal(imported.sizedAuthor, source.author)
    assert.equal(imported.authoredSolution, '428175639376498512591236874745861923963752481812943765289614357134587296657329148')
    assert.equal(imported.variant?.puzzle.rules.length, expectedRules.length)
    assert.deepEqual(imported.variant?.puzzle.rules, expectedRules)
  }
})

test('rejects 9 × 9 X-Sum text that does not match the declared rule', async () => {
  const source = nineByNineXSumSource.puzzle
  await assert.rejects(detectPuzzle(JSON.stringify({ ...source, text: undefined })), /rules that do not match its text clues/)
  await assert.rejects(detectPuzzle(JSON.stringify({ ...source, ruleset: 'Normal sudoku rules apply.' })), /rules that do not match its text clues/)

  const text = source.text as Array<Record<string, unknown>>
  await assert.rejects(detectPuzzle(JSON.stringify({ ...source, text: [{ ...text[0], fontC: '#ff0000' }, ...text.slice(1)] })),
    /unsupported X-Sum text clue/)
  await assert.rejects(detectPuzzle(JSON.stringify({ ...source, text: [{ ...text[0], size: 0.5 }, ...text.slice(1)] })),
    /unsupported X-Sum text clue/)
  await assert.rejects(detectPuzzle(JSON.stringify({ ...source, text: [{ ...text[0], cells: ['R1C1'] }, ...text.slice(1)] })),
    /invalid outside clue cell/)
  await assert.rejects(detectPuzzle(JSON.stringify({ ...source, text: [{ ...text[0], value: '46' }, ...text.slice(1)] })),
    /invalid X-Sum clue/)
  await assert.rejects(detectPuzzle(JSON.stringify({ ...source, text: [...text, text[0]] })), /repeats an X-Sum text clue/)
})


test('imports the published 6 × 6 F-Puzzles Rainbow puzzle through JSON, compressed, F-Puzzles, and SudokuPad routes', async () => {
  assert.match(sixBySixRainbowSource.source, /logic-masters\.de/)
  assert.match(sixBySixRainbowSource.fPuzzlesSource, /f-puzzles\.com\/\?id=yg9agewr/)
  assert.match(sixBySixRainbowSource.sudokuPadSource, /sudokupad\.app\/fpuz/)
  assert.deepEqual(JSON.parse(lzString.decompressFromBase64(sixBySixRainbowSource.code)!), sixBySixRainbowSource.puzzle)

  const expectedRules = [
    { type: 'kropki', consecutive: { pairs: [[18, 12], [30, 24], [6, 0], [16, 22], [9, 3], [34, 28], [26, 27], [14, 13], [19, 13]] } },
    { type: 'extra-house', cells: [1, 2, 3, 4, 5, 10] },
    { type: 'extra-house', cells: [28, 31, 32, 33, 34, 35] },
    { type: 'extra-house', cells: [13, 14, 15, 19, 20, 21] },
    { type: 'thermometer', cells: [26, 25] },
    { type: 'palindrome', cells: [10, 17] },
    { type: 'palindrome', cells: [23, 28] },
    { type: 'palindrome', cells: [15, 16, 11] },
    { type: 'palindrome', cells: [21, 22, 29] },
  ]
  const inputs = [
    [JSON.stringify(sixBySixRainbowSource.puzzle), 'f-puzzles'],
    [sixBySixRainbowSource.code, 'f-puzzles'],
    ['https://f-puzzles.com/?load=' + encodeURIComponent(sixBySixRainbowSource.code), 'f-puzzles'],
    ['https://sudokupad.app/fpuz' + encodeURIComponent(sixBySixRainbowSource.code), 'SudokuPad'],
  ] as const
  for (const [input, format] of inputs) {
    const imported = await detectPuzzle(input)
    assert.equal(imported.format, format)
    assert.equal(imported.givens, '0'.repeat(36))
    assert.deepEqual(imported.grid, { size: 6, boxRows: 2, boxColumns: 3 })
    assert.deepEqual(imported.sizedRules, expectedRules)
    assert.equal(imported.title, sixBySixRainbowSource.title)
    assert.equal(imported.sizedAuthor, 'AutumnFrog')
    assert.equal(imported.authoredSolution, undefined)
  }
})

test('rejects incomplete 6 × 6 no-repeat cages, mismatched line metadata, and unrelated line artwork', async () => {
  const puzzle = sixBySixRainbowSource.puzzle
  const cages = puzzle.killercage as Array<{ cells: string[] }>
  const missingCages = { ...puzzle, killercage: undefined }
  await assert.rejects(detectPuzzle(JSON.stringify(missingCages)), /metadata/i)

  const missingCageRule = { ...puzzle, ruleset: (puzzle.ruleset as string).replace(/\n\n - Digits inside the cages may not repeat/, '') }
  await assert.rejects(detectPuzzle(JSON.stringify(missingCageRule)), /metadata/i)

  const missingThermometer = { ...puzzle, thermometer: undefined }
  await assert.rejects(detectPuzzle(JSON.stringify(missingThermometer)), /line metadata/i)

  const palindromes = puzzle.palindrome as Array<Record<string, unknown>>
  const missingPalindrome = { ...puzzle, palindrome: palindromes.slice(1) }
  await assert.rejects(detectPuzzle(JSON.stringify(missingPalindrome)), /line metadata/i)

  const mismatchedDotRule = { ...puzzle, ruleset: (puzzle.ruleset as string).replace(/Cells seperated (?:by|with) a white dot must be consecutive/, 'Digits separated by a black dot must have ratio 1:2') }
  await assert.rejects(detectPuzzle(JSON.stringify(mismatchedDotRule)), /Kropki dots that do not match/i)

  const incompleteCage = { ...puzzle, killercage: [{ cells: cages[0].cells.slice(0, 5) }] }
  await assert.rejects(detectPuzzle(JSON.stringify(incompleteCage)), /no-repeat cage/i)

  const lines = puzzle.line as Array<Record<string, unknown>>
  const unrelatedLine = { ...puzzle, line: [{ ...lines[0], lines: [['R1C1', 'R1C2']] }] }
  await assert.rejects(detectPuzzle(JSON.stringify(unrelatedLine)), /line artwork/i)
})

test('imports the published 9 × 9 F-Puzzles Killer puzzle through every link form', async ({ mock }) => {
  assert.match(nineByNineKillerSource.source, /GAS_Leak_50/)
  assert.match(nineByNineKillerSource.sudokuPadSource, /sudokupad\.app\/0qbt11p1jt/)
  assert.deepEqual(JSON.parse(lzString.decompressFromBase64(nineByNineKillerSource.code)!), nineByNineKillerSource.puzzle)

  const source = nineByNineKillerSource.puzzle
  const sourceCages = source.killercage as Array<{ cells: string[]; value: string }>
  const cages = sourceCages.map(cage => ({
    cells: cage.cells.map(cell => {
      const [, row, column] = /^R(\d+)C(\d+)$/i.exec(cell)!
      return (Number(row) - 1) * 9 + Number(column) - 1
    }),
    sum: Number(cage.value),
  }))
  const expectedRules = [{ type: 'killer-cages', cages }]
  const encoded = nineByNineKillerSource.code
  const routes = [
    [JSON.stringify(source), 'f-puzzles'],
    [encoded, 'f-puzzles'],
    [`https://f-puzzles.com/?load=${encodeURIComponent(encoded)}`, 'f-puzzles'],
    [`https://sudokupad.app/fpuz${encodeURIComponent(encoded)}`, 'SudokuPad'],
  ] as const
  for (const [input, format] of routes) {
    const imported = await detectPuzzle(input)
    assert.equal(imported.format, format)
    assert.equal(imported.givens, '0'.repeat(81))
    assert.deepEqual(imported.variant?.puzzle.rules, expectedRules)
  }

  mock.method(globalThis, 'fetch', async (path: string) => {
    assert.equal(path, '/api/v1/import/sudokupad/0qbt11p1jt')
    return Response.json({ code: `fpuz${encoded}` })
  })
  const published = await detectPuzzle(nineByNineKillerSource.sudokuPadSource)
  assert.equal(published.format, 'SudokuPad')
  assert.equal(published.givens, '0'.repeat(81))
  assert.deepEqual(published.variant?.puzzle.rules, expectedRules)

  const missingCages = { ...source, killercage: undefined }
  await assert.rejects(detectPuzzle(JSON.stringify(missingCages)), /rules that do not match its clues/)
})

test('published F-Puzzles Anti-Knight Killer preserves both rules through every route', async ({ mock }) => {
  const source = antiKnightKillerSource
  const puzzle = source.puzzle
  assert.match(source.source, /logic-masters\.de.*0003FA/)
  assert.match(source.fPuzzlesSource, /f-puzzles\.com.*id=232cnf5s/)
  assert.match(source.sudokuPadSource, /sudokupad\.app\/yj5lbk20uw/)
  assert.equal(puzzle.title, source.title)
  assert.equal(puzzle.author, source.author)
  assert.deepEqual(JSON.parse(lzString.decompressFromBase64(source.code)!), puzzle)
  assert.equal(puzzle.size, 9)
  assert.equal(puzzle.killercage.length, 8)
  assert.equal(puzzle.solution.length, 81)

  const cellIndex = (reference: string) => {
    const match = /^R(\d+)C(\d+)$/.exec(reference)
    assert.ok(match)
    return (Number(match[1]) - 1) * 9 + Number(match[2]) - 1
  }
  const cages = puzzle.killercage.map(cage => ({
    cells: cage.cells.map(cellIndex),
    sum: Number(cage.value),
  }))
  const expectedRules = [{ type: 'anti-knight' }, { type: 'killer-cages', cages }]
  const givens = Array(81).fill('0') as string[]
  puzzle.grid.forEach((row, rowIndex) => row.forEach((cell, columnIndex) => {
    if (cell.given) givens[rowIndex * 9 + columnIndex] = String(cell.value)
  }))
  assert.equal(givens.join(''), '0'.repeat(60) + '1' + '0'.repeat(20))

  const routes = [
    [JSON.stringify(puzzle), 'f-puzzles'],
    [source.code, 'f-puzzles'],
    ['https://f-puzzles.com/?load=' + encodeURIComponent(source.code), 'f-puzzles'],
    ['https://sudokupad.app/fpuz' + encodeURIComponent(source.code), 'SudokuPad'],
  ] as const
  for (const [input, format] of routes) {
    const imported = await detectPuzzle(input)
    assert.equal(imported.format, format)
    assert.equal(imported.givens, givens.join(''))
    assert.deepEqual(imported.variant?.puzzle.rules, expectedRules)
  }

  mock.method(globalThis, 'fetch', async (path: string) => {
    if (path === '/api/v1/import/f-puzzles/232cnf5s') return Response.json({ code: source.code })
    if (path === '/api/v1/import/sudokupad/yj5lbk20uw') return Response.json({ code: 'fpuz' + source.code })
    assert.fail('unexpected source request: ' + path)
  })
  const fPuzzlesLink = await detectPuzzle(source.fPuzzlesSource)
  const sudokuPadLink = await detectPuzzle(source.sudokuPadSource)
  for (const imported of [fPuzzlesLink, sudokuPadLink]) {
    assert.equal(imported.givens, givens.join(''))
    assert.deepEqual(imported.variant?.puzzle.rules, expectedRules)
  }
  assert.equal(fPuzzlesLink.format, 'f-puzzles')
  assert.equal(sudokuPadLink.format, 'SudokuPad')

  await assert.rejects(detectPuzzle(JSON.stringify({ ...puzzle, killercage: undefined })), /rules that do not match its clues/)
  await assert.rejects(detectPuzzle(JSON.stringify({ ...puzzle, antiknight: false })), /rules that do not match its clues/)
})

test('imports the published Mini Killer puzzle through every F-Puzzles and SudokuPad route', async ({ mock }) => {
  assert.match(miniKillerSource.source, /Cygnet_Sudoku_Volume_3/)
  assert.match(miniKillerSource.sudokuPadSource, /sudokupad\.app\/3g63968c7c/)
  assert.equal(miniKillerSource.puzzle.title, miniKillerSource.title)
  assert.equal(miniKillerSource.puzzle.author, miniKillerSource.author)
  assert.deepEqual(JSON.parse(lzString.decompressFromBase64(miniKillerSource.code)!), miniKillerSource.puzzle)

  const cages = [
    { cells: [12, 13, 14], sum: 9 },
    { cells: [7, 11, 15], sum: 8 },
    { cells: [1, 2, 3], sum: 9 },
    { cells: [4, 8], sum: 6 },
    { cells: [6, 10], sum: 4 },
  ]
  const expectedRules = [{ type: 'killer-cages', cages }]
  const routes = [
    [JSON.stringify(miniKillerSource.puzzle), 'f-puzzles'],
    [miniKillerSource.code, 'f-puzzles'],
    [`https://f-puzzles.com/?load=${encodeURIComponent(miniKillerSource.code)}`, 'f-puzzles'],
    [`https://sudokupad.app/fpuz${encodeURIComponent(miniKillerSource.code)}`, 'SudokuPad'],
  ] as const
  for (const [input, format] of routes) {
    const imported = await detectPuzzle(input)
    assert.equal(imported.format, format)
    assert.equal(imported.grid?.size, 4)
    assert.deepEqual(imported.sizedRules, expectedRules)
  }

  mock.method(globalThis, 'fetch', async (path: string) => {
    assert.equal(path, '/api/v1/import/sudokupad/3g63968c7c')
    return Response.json({ code: `fpuz${miniKillerSource.code}` })
  })
  const published = await detectPuzzle(miniKillerSource.sudokuPadSource)
  assert.equal(published.format, 'SudokuPad')
  assert.deepEqual(published.sizedRules, expectedRules)

  const puzzle = miniKillerSource.puzzle
  await assert.rejects(detectPuzzle(JSON.stringify({ ...puzzle, killercage: undefined })), /metadata that does not match/)
  await assert.rejects(detectPuzzle(JSON.stringify({ ...puzzle, ruleset: 'Normal 4x4 Sudoku rules apply.' })), /metadata that does not match/)
  await assert.rejects(detectPuzzle(JSON.stringify({ ...puzzle, killercage: [{ cells: ['R4C1', 'R4C2'], value: '99' }] })), /invalid rules/)
})

test('official f-puzzles outside-clue exports import through F-puzzles and SudokuPad links', async () => {
  assert.match(outsideClueSource.source, /f-puzzles\.com/)
  const source = JSON.parse(lzString.decompressFromBase64(outsideClueSource.code)!)
  assert.equal(source.title, outsideClueSource.title)
  assert.deepEqual(source.littlekillersum, [{
    cell: 'R0C0', cells: ['R1C1', 'R2C2', 'R3C3', 'R4C4', 'R5C5', 'R6C6', 'R7C7', 'R8C8', 'R9C9'],
    direction: 'DR', value: String(outsideClueSource.littleKillerSum),
  }])
  assert.deepEqual(source.sandwichsum, [{ cell: 'R0C1', value: String(outsideClueSource.sandwichSum) }])

  const expectedRules = [
    { type: 'little-killer', direction: 'south-east', cells: [0, 10, 20, 30, 40, 50, 60, 70, 80], sum: outsideClueSource.littleKillerSum },
    { type: 'sandwich', direction: 'south', cells: [0, 9, 18, 27, 36, 45, 54, 63, 72], sum: outsideClueSource.sandwichSum },
  ]
  const inputs = [
    [JSON.stringify(source), 'f-puzzles'],
    [outsideClueSource.code, 'f-puzzles'],
    [`https://f-puzzles.com/?load=${encodeURIComponent(outsideClueSource.code)}`, 'f-puzzles'],
    [`https://sudokupad.app/fpuz${encodeURIComponent(outsideClueSource.code)}`, 'SudokuPad'],
  ] as const
  for (const [input, format] of inputs) {
    const imported = await detectPuzzle(input)
    assert.equal(imported.format, format)
    assert.equal(imported.givens, outsideClueSource.solution)
    assert.deepEqual(imported.variant?.puzzle.rules, expectedRules)
    assert.ok(imported.variant && isPlayablePuzzle(imported.variant.id, imported.variant.puzzle))
    assert.equal(conflictsOf(imported.givens, imported.variant!.puzzle).size, 0)
  }

  await assert.rejects(detectPuzzle(JSON.stringify({ ...source,
    sandwichsum: [{ cell: 'R5C5', value: String(outsideClueSource.sandwichSum) }],
  })), /invalid outside clue cell/)
  await assert.rejects(detectPuzzle(JSON.stringify({ ...source,
    littlekillersum: [{ ...source.littlekillersum[0], cells: source.littlekillersum[0].cells.slice(1) }],
  })), /incomplete or invalid Little Killer ray/)
})

test('official 9×9 F-Puzzles arrows import through JSON, compressed code, and both link paths', async () => {
  assert.match(arrowSource.source, /f-puzzles\.com.*1\.11\.3/)
  const source = JSON.parse(lzString.decompressFromBase64(arrowSource.code)!)
  assert.equal(source.title, arrowSource.title)
  assert.match(source.ruleset, /Numbers along an arrow must sum to the number shown in the circled cells\./)
  assert.deepEqual(source.arrow, [
    { cells: ['R1C1'], lines: [['R1C1', 'R2C2', 'R3C3']] },
    { cells: ['R9C9'], lines: [['R7C7', 'R8C8', 'R9C9']] },
  ])

  const expectedRules = [
    { type: 'arrow', circle: 0, cells: [10, 20] },
    { type: 'arrow', circle: 80, cells: [70, 60] },
  ]
  const inputs = [
    [JSON.stringify(source), 'f-puzzles'],
    [arrowSource.code, 'f-puzzles'],
    [`https://f-puzzles.com/?load=${encodeURIComponent(arrowSource.code)}`, 'f-puzzles'],
    [`https://sudokupad.app/fpuz${encodeURIComponent(arrowSource.code)}`, 'SudokuPad'],
  ] as const
  for (const [input, format] of inputs) {
    const imported = await detectPuzzle(input)
    assert.equal(imported.format, format)
    assert.equal(imported.givens, '0'.repeat(81))
    assert.deepEqual(imported.variant?.puzzle.rules, expectedRules)
    assert.ok(imported.variant && isPlayablePuzzle(imported.variant.id, imported.variant.puzzle))
  }

  const multipleShafts = await detectPuzzle(JSON.stringify({
    ...source,
    arrow: [
      { ...source.arrow[0], lines: [...source.arrow[0].lines, ['R1C1', 'R1C2']] },
      source.arrow[1],
    ],
  }))
  assert.deepEqual(multipleShafts.variant?.puzzle.rules, [
    ...expectedRules.slice(0, 1), { type: 'arrow', circle: 0, cells: [1] }, ...expectedRules.slice(1),
  ])

  const mixed = await detectPuzzle(JSON.stringify({ ...source,
    ruleset: source.ruleset + '\n\n- Digits on a thermometer must strictly increase from the bulb to the end.',
    thermometer: [{ lines: [['R1C3', 'R2C3', 'R3C3']] }],
  }))
  assert.deepEqual(mixed.variant?.puzzle.rules, [
    { type: 'thermometer', cells: [2, 11, 20] }, ...expectedRules,
  ])

  await assert.rejects(detectPuzzle(JSON.stringify({ ...source, arrow: [] })), /rules that do not match its clues/)
  await assert.rejects(detectPuzzle(JSON.stringify({ ...source, ruleset: 'Normal 9x9 Sudoku rules apply.' })),
    /rules that do not match its clues/)
  await assert.rejects(detectPuzzle(JSON.stringify({ ...source,
    arrow: [{ cells: ['R1C1'], lines: [['R1C1', 'R3C3']] }],
  })), /invalid Arrow path/)
  await assert.rejects(detectPuzzle(JSON.stringify({ ...source,
    arrow: [{ cells: ['R1C1', 'R1C2'], lines: [['R1C1', 'R2C2']] }],
  })), /rules that do not match its clues/)
})

test('published F-Puzzles Carry the Three imports two-digit Arrow circles', async () => {
  assert.match(twoDigitArrowSource.source, /logic-masters\.de.*0004ME/)
  assert.match(twoDigitArrowSource.fPuzzlesSource, /f-puzzles\.com\/\?id=yxfutgzs/)
  const source = twoDigitArrowSource.puzzle
  assert.equal(source.title, twoDigitArrowSource.title)
  assert.equal(source.author, twoDigitArrowSource.author)
  assert.deepEqual(JSON.parse(lzString.decompressFromBase64(twoDigitArrowSource.code)!), source)
  const ruleset = source.ruleset as string
  assert.match(ruleset, /When the circle contains two digits, read them as a single two-digit number from left to right\./)
  assert.match(ruleset, /The two digits separated by a white dot differ by exactly 1\./)
  const sourceArrows = source.arrow as Array<{ cells: string[]; lines: string[][] }>
  assert.equal(sourceArrows.length, 10)
  assert.ok(sourceArrows.every(arrow => arrow.cells.length === 2))

  const cellIndex = (reference: string) => {
    const match = /^R(\d+)C(\d+)$/.exec(reference)
    assert.ok(match)
    return (Number(match[1]) - 1) * 9 + Number(match[2]) - 1
  }
  const arrowShapes = [
    { pill: ['R1C4', 'R1C5'], path: ['R1C4', 'R2C3', 'R3C2', 'R3C3', 'R2C4', 'R3C4', 'R3C5', 'R2C5'], fromTens: true },
    { pill: ['R4C1', 'R4C2'], path: ['R4C2', 'R5C2', 'R5C1', 'R6C1', 'R6C2', 'R7C2', 'R7C1', 'R8C1'], fromTens: false },
    { pill: ['R1C1', 'R1C2'], path: ['R1C2', 'R1C3', 'R2C2', 'R2C1', 'R3C1'], fromTens: false },
    { pill: ['R4C7', 'R4C8'], path: ['R4C7', 'R5C7', 'R6C7', 'R7C7', 'R7C8', 'R6C8', 'R5C9'], fromTens: true },
    { pill: ['R1C8', 'R1C9'], path: ['R1C9', 'R2C9', 'R3C8', 'R4C9', 'R5C8', 'R6C9', 'R7C9'], fromTens: false },
    { pill: ['R1C6', 'R1C7'], path: ['R1C6', 'R2C6', 'R3C6', 'R3C7', 'R2C7', 'R2C8', 'R3C9'], fromTens: true },
    { pill: ['R9C8', 'R9C9'], path: ['R9C9', 'R8C9', 'R8C8', 'R8C7', 'R9C7', 'R9C6', 'R8C6'], fromTens: false },
    { pill: ['R9C2', 'R9C3'], path: ['R9C2', 'R9C1', 'R8C2', 'R8C3', 'R8C4', 'R9C4', 'R9C5', 'R8C5'], fromTens: true },
    { pill: ['R4C5', 'R4C6'], path: ['R4C6', 'R5C6', 'R6C6', 'R7C6', 'R7C5', 'R6C5', 'R7C4'], fromTens: false },
    { pill: ['R4C3', 'R4C4'], path: ['R4C3', 'R5C3', 'R6C3', 'R7C3', 'R6C4', 'R5C4', 'R5C5'], fromTens: true },
  ]
  const expectedRules = [
    ...arrowShapes.map(({ pill, path, fromTens }) => ({
      type: 'pill-arrow',
      pill: pill.map(cellIndex),
      cells: path.slice(1).map(cellIndex),
      ...(fromTens && { fromTens: true }),
    })),
    { type: 'kropki', consecutive: { pairs: [[cellIndex('R6C3'), cellIndex('R6C4')]] } },
  ]
  const expectedGivens = '0'.repeat(62) + '3' + '0'.repeat(18)
  const inputs = [
    [JSON.stringify(source), 'f-puzzles'],
    [twoDigitArrowSource.code, 'f-puzzles'],
    [`https://f-puzzles.com/?load=${encodeURIComponent(twoDigitArrowSource.code)}`, 'f-puzzles'],
    [`https://sudokupad.app/fpuz${encodeURIComponent(twoDigitArrowSource.code)}`, 'SudokuPad'],
  ] as const
  for (const [input, format] of inputs) {
    const imported = await detectPuzzle(input)
    assert.equal(imported.format, format)
    assert.equal(imported.givens, expectedGivens)
    assert.deepEqual(imported.variant?.puzzle.rules, expectedRules)
    assert.ok(imported.variant && isPlayablePuzzle(imported.variant.id, imported.variant.puzzle))
  }

  const invalidPill = { ...source, arrow: [
    { ...sourceArrows[0], cells: ['R1C4', 'R2C5'] }, ...sourceArrows.slice(1),
  ] }
  await assert.rejects(detectPuzzle(JSON.stringify(invalidPill)), /invalid Arrow/)
  const missingPillRule = { ...source,
    ruleset: ruleset.replace(' When the circle contains two digits, read them as a single two-digit number from left to right.', ''),
  }
  await assert.rejects(detectPuzzle(JSON.stringify(missingPillRule)), /rules that do not match its clues/)
})

test('F-Puzzles Arrow pills support two- and three-cell heads in either orientation', async () => {
  const source = structuredClone(twoDigitArrowSource.puzzle) as {
    title: string; ruleset: string; arrow: Array<{ cells: string[]; lines: string[][] }>
  }
  source.title = 'Two- and Three-Cell Arrow Pills'
  source.ruleset = source.ruleset.replace(
    'When the circle contains two digits, read them as a single two-digit number from left to right.',
    'When the circle contains two digits, read them as a single two-digit number from left to right. ' +
      'When the circle contains three digits, read them as a single three-digit number from left to right.',
  )
  source.arrow = [
    { cells: ['R1C1', 'R1C2', 'R1C3'], lines: [['R1C1', 'R2C1', 'R3C1']] },
    { cells: ['R4C9', 'R5C9', 'R6C9'], lines: [['R6C9', 'R6C8', 'R6C7']] },
    { cells: ['R8C2', 'R8C3', 'R8C4'], lines: [['R8C3', 'R7C3', 'R6C3']] },
    { cells: ['R9C5', 'R9C6'], lines: [['R9C6', 'R8C6', 'R7C6']] },
  ]
  const code = lzString.compressToBase64(JSON.stringify(source))
  const expectedArrows = [
    { type: 'pill-arrow', pill: [0, 1, 2], cells: [9, 18], fromHundreds: true },
    { type: 'pill-arrow', pill: [35, 44, 53], cells: [52, 51] },
    { type: 'pill-arrow', pill: [64, 65, 66], cells: [56, 47], fromTens: true },
    { type: 'pill-arrow', pill: [76, 77], cells: [68, 59] },
  ]

  for (const input of [
    JSON.stringify(source),
    code,
    `https://f-puzzles.com/?load=${encodeURIComponent(code)}`,
    `https://sudokupad.app/fpuz${encodeURIComponent(code)}`,
  ]) {
    const imported = await detectPuzzle(input)
    const rules = imported.variant?.puzzle.rules.filter(rule => rule.type === 'pill-arrow')
    assert.deepEqual(rules, expectedArrows)
  }

  const pillSumWordingSource = structuredClone(source)
  pillSumWordingSource.ruleset = 'Normal sudoku rules apply. ' +
    'Digits along each arrow sum to the three-digit number shown in the attached pill. ' +
    'When the circle contains three digits, read them as a single three-digit number from left to right. ' +
    'The two digits separated by a white dot differ by exactly 1.'
  pillSumWordingSource.arrow = [structuredClone(source.arrow[0])]
  const pillSumWordingImport = await detectPuzzle(JSON.stringify(pillSumWordingSource))
  assert.deepEqual(
    pillSumWordingImport.variant?.puzzle.rules.filter(rule => rule.type === 'pill-arrow'),
    expectedArrows.slice(0, 1),
  )

  const missingThreeDigitRule = structuredClone(source)
  missingThreeDigitRule.ruleset = missingThreeDigitRule.ruleset.replace(
    'When the circle contains three digits, read them as a single three-digit number from left to right.', '',
  )
  await assert.rejects(detectPuzzle(JSON.stringify(missingThreeDigitRule)), /rules that do not match its clues/)

  const mismatchedPillRule = structuredClone(source)
  mismatchedPillRule.ruleset = mismatchedPillRule.ruleset.replace(
    'When the circle contains two digits, read them as a single two-digit number from left to right.', '',
  ).replace(
    'When the circle contains three digits, read them as a single three-digit number from left to right.',
    'When the circle contains two digits, read them as a single two-digit number from left to right.',
  )
  await assert.rejects(detectPuzzle(JSON.stringify(mismatchedPillRule)), /rules that do not match its clues/)

  const invalidPill = structuredClone(source)
  invalidPill.arrow[0].cells = ['R1C1', 'R1C2', 'R2C2']
  await assert.rejects(detectPuzzle(JSON.stringify(invalidPill)), /invalid Arrow/)
})

test('official F-Puzzles Palindrome lines import with Anti-Knight through all routes', async () => {
  assert.match(palindromeSource.source, /f-puzzles\.com.*1\.11\.3/)
  const source = JSON.parse(lzString.decompressFromBase64(palindromeSource.code)!)
  assert.equal(source.title, '1-2-`21')
  assert.match(source.ruleset, /The four grey lines are Palindromes\./)
  assert.match(source.ruleset, /Anti-Knight constraint\./)
  assert.equal(source.palindrome.length, 4)

  const expectedRules = [
    { type: 'anti-knight' },
    { type: 'palindrome', cells: [23, 15, 7] },
    { type: 'palindrome', cells: [4, 14, 24, 34] },
    { type: 'palindrome', cells: [72, 64, 56, 48, 40] },
    { type: 'palindrome', cells: [55, 47] },
  ]
  const expectedGivens = '000000000018700000020600000034500000000000000000009200000080030000070040000006500'
  const inputs = [
    [JSON.stringify(source), 'f-puzzles'],
    [palindromeSource.code, 'f-puzzles'],
    [`https://f-puzzles.com/?load=${encodeURIComponent(palindromeSource.code)}`, 'f-puzzles'],
    [`https://sudokupad.app/fpuz${encodeURIComponent(palindromeSource.code)}`, 'SudokuPad'],
  ] as const
  for (const [input, format] of inputs) {
    const imported = await detectPuzzle(input)
    assert.equal(imported.format, format)
    assert.equal(imported.givens, expectedGivens)
    assert.deepEqual(imported.variant?.puzzle.rules, expectedRules)
    assert.ok(imported.variant && isPlayablePuzzle(imported.variant.id, imported.variant.puzzle))
  }

  const withoutOptionalRulesText = await detectPuzzle(JSON.stringify({
    ...source, ruleset: 'Normal Sudoku rules apply.', antiknight: false,
  }))
  assert.deepEqual(withoutOptionalRulesText.variant?.puzzle.rules, expectedRules.slice(1))

  await assert.rejects(detectPuzzle(JSON.stringify({ ...source,
    ruleset: source.ruleset.replace('four grey lines', 'five grey lines'),
  })), /rules that do not match its clues/)
  await assert.rejects(detectPuzzle(JSON.stringify({ ...source, antiknight: false })), /rules that do not match its clues/)
  await assert.rejects(detectPuzzle(JSON.stringify({ ...source,
    palindrome: [{ lines: [['R3C6', 'R2C7', 'R3C6']] }],
  })), /invalid Palindrome path/)
  await assert.rejects(detectPuzzle(JSON.stringify({ ...source,
    palindrome: [{ ...source.palindrome[0], lines: [...source.palindrome[0].lines, ...source.palindrome[1].lines] }],
  })), /invalid Palindrome/)
  await assert.rejects(detectPuzzle(JSON.stringify({ ...source, palindrome: [] })), /rules that do not match its clues/)
})

test('published F-Puzzles XV*4.0 preserves marked and negative XV rules through every route', async ({ mock }) => {
  const source = nineByNineXVSource
  const puzzle = source.puzzle
  assert.match(source.source, /logic-masters\.de.*000KTU/)
  assert.match(source.fPuzzlesSource, /f-puzzles\.com.*id=22rox8fx/)
  assert.match(source.sudokuPadSource, /sudokupad\.app\/75dcqbg1g9/)
  assert.equal(source.title, puzzle.title)
  assert.equal(source.author, puzzle.author)
  assert.deepEqual(JSON.parse(lzString.decompressFromBase64(source.code)!), puzzle)
  assert.equal(puzzle.size, 9)
  assert.equal(puzzle.xv.length, 21)
  assert.deepEqual(puzzle.negative, ['xv'])
  assert.match(puzzle.ruleset, /All X's and V's are given\./)

  const fivePairs = [[12, 3], [24, 25], [78, 79], [64, 55]]
  const tenPairs = [[0, 1], [4, 3], [7, 8], [21, 20], [20, 29], [37, 36], [48, 57], [67, 58], [60, 59],
    [34, 43], [51, 42], [53, 52], [53, 62], [80, 79], [77, 76], [56, 65], [73, 64]]
  const expectedRules = [
    { type: 'kropki', ratioTwo: { pairs: [[9, 10], [36, 45]] } },
    { type: 'xv', five: { pairs: fivePairs, negative: true }, ten: { pairs: tenPairs, negative: true } },
  ]
  const routes: Array<[string, 'f-puzzles' | 'SudokuPad']> = [
    [JSON.stringify(puzzle), 'f-puzzles'],
    [source.code, 'f-puzzles'],
    [`https://f-puzzles.com/?load=${encodeURIComponent(source.code)}`, 'f-puzzles'],
    [`https://sudokupad.app/fpuz${encodeURIComponent(source.code)}`, 'SudokuPad'],
  ]
  for (const [input, format] of routes) {
    const imported = await detectPuzzle(input)
    assert.equal(imported.format, format)
    assert.equal(imported.givens, '0'.repeat(81))
    assert.ok(imported.variant)
    assert.deepEqual(imported.variant.puzzle.rules, expectedRules)
  }

  mock.method(globalThis, 'fetch', async (path: string) => {
    if (path === '/api/v1/import/f-puzzles/22rox8fx') return Response.json({ code: source.code })
    if (path === '/api/v1/import/sudokupad/75dcqbg1g9') return Response.json({ code: `fpuz${source.code}` })
    throw new Error(`Unexpected published import path: ${path}`)
  })
  const fPuzzlesPublished = await detectPuzzle(source.fPuzzlesSource)
  assert.equal(fPuzzlesPublished.format, 'f-puzzles')
  assert.deepEqual(fPuzzlesPublished.variant?.puzzle.rules, expectedRules)
  const sudokuPadPublished = await detectPuzzle(source.sudokuPadSource)
  assert.equal(sudokuPadPublished.format, 'SudokuPad')
  assert.deepEqual(sudokuPadPublished.variant?.puzzle.rules, expectedRules)

  const missingNegative = { ...puzzle, negative: [] }
  await assert.rejects(detectPuzzle(JSON.stringify(missingNegative)), /rules that do not match its V\/X clues/)
  const missingAllGiven = { ...puzzle, ruleset: puzzle.ruleset.replace("All X's and V's are given.", '') }
  await assert.rejects(detectPuzzle(JSON.stringify(missingAllGiven)), /rules that do not match its V\/X clues/)
  const missingXvRule = { ...puzzle, ruleset: puzzle.ruleset.replace('Cells connected by an X must sum to 10.\n', '') }
  await assert.rejects(detectPuzzle(JSON.stringify(missingXvRule)), /rules that do not match its V\/X clues/)
  const invalidNegative = { ...puzzle, negative: ['xv', 'kropki'] }
  await assert.rejects(detectPuzzle(JSON.stringify(invalidNegative)), /unsupported negative rule settings/)
})

test('published F-Puzzles Quadruples preserve every clue through all import routes', async ({ mock }) => {
  const source = JSON.parse(lzString.decompressFromBase64(quadrupleSource.code)!)
  assert.equal(source.title, quadrupleSource.title)
  assert.equal(source.author, quadrupleSource.author)
  assert.equal(source.size, 9)
  assert.equal(source.quadruple.length, 12)
  assert.match(source.ruleset, /Digits in corner circles must appear in the surrounding four cells, in some order\./)
  const expected = [
    { type: 'quadruple', topLeft: 3, digits: [6, 7, 8] },
    { type: 'quadruple', topLeft: 9, digits: [1, 7, 8, 9] },
    { type: 'quadruple', topLeft: 13, digits: [2, 3, 4, 5] },
    { type: 'quadruple', topLeft: 20, digits: [1, 2, 3, 4] },
    { type: 'quadruple', topLeft: 23, digits: [3, 5, 7, 9] },
    { type: 'quadruple', topLeft: 33, digits: [3, 4, 5, 6] },
    { type: 'quadruple', topLeft: 37, digits: [6, 7, 8, 9] },
    { type: 'quadruple', topLeft: 47, digits: [2, 4, 6, 8] },
    { type: 'quadruple', topLeft: 50, digits: [4, 5, 6, 7] },
    { type: 'quadruple', topLeft: 57, digits: [5, 6, 7, 8] },
    { type: 'quadruple', topLeft: 61, digits: [1, 2, 3, 9] },
    { type: 'quadruple', topLeft: 67, digits: [1, 2, 3] },
  ]
  const routes: Array<[string, 'f-puzzles' | 'SudokuPad']> = [
    [JSON.stringify(source), 'f-puzzles'],
    [quadrupleSource.code, 'f-puzzles'],
    [`https://f-puzzles.com/?load=${encodeURIComponent(quadrupleSource.code)}`, 'f-puzzles'],
    [`https://sudokupad.app/fpuz${encodeURIComponent(quadrupleSource.code)}`, 'SudokuPad'],
  ]
  for (const [input, format] of routes) {
    const imported = await detectPuzzle(input)
    assert.equal(imported.format, format)
    assert.equal(imported.variant?.id, 'quadruple')
    assert.deepEqual(imported.variant?.puzzle.rules?.filter(rule => rule.type === 'quadruple')
      .map(rule => ({ type: rule.type, topLeft: rule.topLeft, digits: rule.digits }))
      .sort((left, right) => left.topLeft - right.topLeft), expected)
  }

  mock.method(globalThis, 'fetch', async (path: string) => {
    assert.equal(path, '/api/v1/import/sudokupad/philip-newman/20240810-quadruples-sudoku')
    return Response.json({ code: `fpuz${quadrupleSource.code}` })
  })
  const publishedLink = await detectPuzzle(quadrupleSource.source)
  assert.equal(publishedLink.format, 'SudokuPad')
  assert.deepEqual(publishedLink.variant?.puzzle.rules?.filter(rule => rule.type === 'quadruple')
    .map(rule => ({ type: rule.type, topLeft: rule.topLeft, digits: rule.digits }))
    .sort((left, right) => left.topLeft - right.topLeft), expected)

  const invalidCells = structuredClone(source)
  invalidCells.quadruple[0].cells = ['R1C1', 'R1C2', 'R2C1', 'R3C1']
  await assert.rejects(detectPuzzle(JSON.stringify(invalidCells)), /does not touch four surrounding cells/)
  const invalidDigit = structuredClone(source)
  invalidDigit.quadruple[0].values[0] = 0
  await assert.rejects(detectPuzzle(JSON.stringify(invalidDigit)), /invalid Quadruple digit/)
  const missingRuleText = structuredClone(source)
  missingRuleText.ruleset = 'Normal sudoku rules apply.'
  await assert.rejects(detectPuzzle(JSON.stringify(missingRuleText)), /rules that do not match its clues/)
  const missingClues = structuredClone(source)
  missingClues.quadruple = []
  await assert.rejects(detectPuzzle(JSON.stringify(missingClues)), /rules that do not match its clues/)
})

test('F-Puzzles Odd and Even cell markers import through all routes', async () => {
  const givens: Array<[number, number, number]> = [
    [1, 2, 2], [1, 3, 3], [2, 1, 1], [2, 4, 4], [3, 4, 5], [4, 2, 7], [4, 3, 6],
    [6, 7, 1], [6, 8, 6], [7, 6, 5], [8, 6, 8], [8, 9, 5], [9, 7, 6], [9, 8, 3],
  ]
  const grid = Array.from({ length: 9 }, () => Array.from({ length: 9 }, () => ({ given: false, value: '' })))
  for (const [row, column, value] of givens) grid[row - 1][column - 1] = { given: true, value: String(value) }
  const source = {
    size: 9, title: 'Odd/Even Sudoku',
    ruleset: 'In this Odd/Even Sudoku, normal Sudoku rules apply. Additionally, every cell with a grey circle in it must contain an odd digit, and every cell with a grey square in it must contain an even digit.',
    grid,
    odd: ['R2C6', 'R2C7', 'R2C8', 'R3C6', 'R3C8', 'R4C6', 'R4C7', 'R4C8'].map(cell => ({ cell })),
    even: [
      { cells: ['R6C2', 'R6C3', 'R6C4'] }, { cell: 'R7C2' }, { cell: 'R7C4' },
      { cell: 'R8C2' }, { cell: 'R8C3' }, { cell: 'R8C4' },
    ],
  }
  const code = lzString.compressToBase64(JSON.stringify(source))
  const expectedRules = [
    { type: 'parity', parity: 'odd', cells: [14, 15, 16, 23, 25, 32, 33, 34] },
    { type: 'parity', parity: 'even', cells: [46, 47, 48, 55, 57, 64, 65, 66] },
  ]
  const expectedGivens = '023000000100400000000500000076000000000000000000000160000005000000008005000000630'
  const inputs = [
    [JSON.stringify(source), 'f-puzzles'],
    [code, 'f-puzzles'],
    [`https://f-puzzles.com/?load=${encodeURIComponent(code)}`, 'f-puzzles'],
    [`https://sudokupad.app/fpuz${encodeURIComponent(code)}`, 'SudokuPad'],
  ] as const
  for (const [input, format] of inputs) {
    const imported = await detectPuzzle(input)
    assert.equal(imported.format, format)
    assert.equal(imported.givens, expectedGivens)
    assert.deepEqual(imported.variant?.puzzle.rules, expectedRules)
    assert.ok(imported.variant && isPlayablePuzzle(imported.variant.id, imported.variant.puzzle))
  }

  const withoutOptionalRulesText = await detectPuzzle(JSON.stringify({ ...source, ruleset: 'Normal Sudoku rules apply.' }))
  assert.deepEqual(withoutOptionalRulesText.variant?.puzzle.rules, expectedRules)
  await assert.rejects(detectPuzzle(JSON.stringify({ ...source, odd: [] })), /rules that do not match its clues/)
  await assert.rejects(detectPuzzle(JSON.stringify({ ...source, ruleset: source.ruleset.replace(/, and every cell[\s\S]+$/, '') })),
    /rules that do not match its clues/)
  await assert.rejects(detectPuzzle(JSON.stringify({ ...source, odd: [{ cells: ['R2C6'] }] })), /invalid odd clue/)
  await assert.rejects(detectPuzzle(JSON.stringify({ ...source, odd: [...source.odd, source.odd[0]] })), /repeats an odd clue cell/)
  await assert.rejects(detectPuzzle(JSON.stringify({ ...source, even: [{ cells: ['R6C2', 'R6C2'] }] })), /repeats an even clue cell/)
  await assert.rejects(detectPuzzle(JSON.stringify({ ...source, even: [{ cell: 'R2C6' }] })), /Odd and Even clues that mark the same cell/)
  await assert.rejects(detectPuzzle(JSON.stringify({ ...source, ruleset: source.ruleset.replace('grey circle', 'colored circle') })),
    /custom rules text/)
})

test('F-Puzzles Odd and Even markers import on Mini, 6×6, Jigsaw, and 8×8 grids', async () => {
  const mini = {
    size: 4,
    ruleset: 'Normal 4×4 Sudoku rules apply. Additionally, each grey circle cell must contain an odd digit and each square cell must contain an even digit.',
    grid: Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => ({}))),
    odd: [{ cell: 'R1C1' }], even: [{ cell: 'R4C4' }],
  }
  const miniImport = await detectPuzzle(JSON.stringify(mini))
  assert.equal(miniImport.grid?.size, 4)
  assert.deepEqual(miniImport.sizedRules, [
    { type: 'parity', parity: 'odd', cells: [0] }, { type: 'parity', parity: 'even', cells: [15] },
  ])

  const sixBySix = {
    size: 6,
    ruleset: 'Normal 6x6 Arrows and each square cell must contain an even digit Sudoku rules apply.',
    grid: Array.from({ length: 6 }, () => Array.from({ length: 6 }, () => ({}))),
    even: [{ cell: 'R6C6' }],
    arrow: [{ cells: ['R1C3'], lines: [['R1C1', 'R1C2', 'R1C3']] }],
  }
  const sixCode = lzString.compressToBase64(JSON.stringify(sixBySix))
  const sixImports = await Promise.all([
    detectPuzzle(JSON.stringify(sixBySix)),
    detectPuzzle(`https://f-puzzles.com/?load=${encodeURIComponent(sixCode)}`),
  ])
  for (const imported of sixImports) {
    assert.equal(imported.grid?.size, 6)
    assert.deepEqual(imported.sizedRules, [
      { type: 'parity', parity: 'even', cells: [35] }, { type: 'arrow', circle: 2, cells: [1, 0] },
    ])
  }

  const membership = [0, 0, 0, 1, 2, 2, 0, 1, 2, 3, 3, 1, 2, 3, 3, 1]
  const jigsaw = {
    size: 4,
    ruleset: 'Normal irregular 4x4 Sudoku rules apply.\n\n- Each circle cell must contain an odd digit.\n- Each square cell must contain an even digit.',
    grid: Array.from({ length: 4 }, (_, row) => Array.from({ length: 4 }, (_, column) => {
      const region = membership[row * 4 + column]
      return region === row ? {} : { region }
    })),
    odd: [{ cell: 'R1C2' }], even: [{ cells: ['R4C3', 'R4C4'] }],
  }
  const jigsawImport = await detectPuzzle(JSON.stringify(jigsaw))
  assert.equal(jigsawImport.grid?.size, 4)
  assert.deepEqual(jigsawImport.sizedRules, [
    { type: 'parity', parity: 'odd', cells: [1] }, { type: 'parity', parity: 'even', cells: [14, 15] },
  ])
  for (const size of [3, 5, 6, 7]) {
    const irregular = {
      size,
      ruleset: `Normal irregular ${size}x${size} Sudoku rules apply.\n\n- Each circle cell must contain an odd digit.\n- Each square cell must contain an even digit.`,
      grid: Array.from({ length: size }, () => Array.from({ length: size }, () => ({}))),
      odd: [{ cell: 'R1C1' }], even: [{ cell: `R${size}C${size}` }],
    }
    const imported = await detectPuzzle(JSON.stringify(irregular))
    assert.equal(imported.grid?.size, size)
    assert.deepEqual(imported.sizedRules, [
      { type: 'parity', parity: 'odd', cells: [0] }, { type: 'parity', parity: 'even', cells: [size ** 2 - 1] },
    ])
  }

  const eightByEight = {
    size: 8,
    ruleset: 'Standard 8×8 Sudoku rules apply. Every circle cell must contain an odd digit.',
    grid: Array.from({ length: 8 }, (_, row) => Array.from({ length: 8 }, (_, column) => ({ region: Math.floor(row / 2) * 2 + Math.floor(column / 4) }))),
    odd: [{ cell: 'R1C1' }, { cell: 'R2C2' }],
  }
  const eightImport = await detectPuzzle(JSON.stringify(eightByEight))
  assert.equal(eightImport.grid?.size, 8)
  assert.deepEqual(eightImport.sizedRules, [{ type: 'parity', parity: 'odd', cells: [0, 9] }])

  await assert.rejects(detectPuzzle(JSON.stringify({ ...mini, even: [] })), /Odd\/Even metadata that does not match/)
  await assert.rejects(detectPuzzle(JSON.stringify({ ...eightByEight, odd: [{ cell: 'R9C1' }] })), /invalid cell reference/)
})

test('F-Puzzles 9×9 boolean rules preserve Anti-Knight, Anti-King, Disjoint Groups, and Non-Consecutive', async () => {
  assert.match(booleanRulesSource.source, /f-puzzles\.com/)
  assert.equal(booleanRulesSource.exporter, 'F-Puzzles 1.11.3')
  const source = JSON.parse(lzString.decompressFromBase64(booleanRulesSource.code)!)
  assert.deepEqual(booleanRulesSource.rules.map(rule => source[rule.replaceAll('-', '')]), [true, true, true, true])

  const disjointGroups = Array.from({ length: 9 }, (_, position) => ({
    type: 'extra-house',
    cells: Array.from({ length: 9 }, (_, box) =>
      (Math.floor(box / 3) * 3 + Math.floor(position / 3)) * 9 + box % 3 * 3 + position % 3),
  }))
  const expectedRules = [
    { type: 'anti-knight' }, { type: 'anti-king' }, ...disjointGroups, { type: 'non-consecutive' },
  ]
  const inputs = [
    [JSON.stringify(source), 'f-puzzles'],
    [booleanRulesSource.code, 'f-puzzles'],
    [`https://f-puzzles.com/?load=${encodeURIComponent(booleanRulesSource.code)}`, 'f-puzzles'],
    [`https://sudokupad.app/fpuz${encodeURIComponent(booleanRulesSource.code)}`, 'SudokuPad'],
  ] as const
  for (const [input, format] of inputs) {
    const imported = await detectPuzzle(input)
    assert.equal(imported.format, format)
    assert.equal(imported.givens, '0'.repeat(81))
    assert.deepEqual(imported.variant?.puzzle.rules, expectedRules)
    assert.ok(imported.variant && isPlayablePuzzle(imported.variant.id, imported.variant.puzzle))
  }

  for (const field of ['antiknight', 'antiking', 'disjointgroups', 'nonconsecutive']) {
    await assert.rejects(detectPuzzle(JSON.stringify({ ...source, [field]: 1 })), /invalid .* flag/)
  }
})

test('published 8×8 Switchboard preserves extra regions, diagonal thermometers, labeled dots, and Disjoint Groups', async ({ mock }) => {
  const source = eightByEightSwitchboardSource
  const puzzle = source.puzzle
  assert.match(source.source, /logic-masters\.de.*000B9Q/)
  assert.match(source.fPuzzlesSource, /f-puzzles\.com.*id=2frn5mnr/)
  assert.match(source.sudokuPadSource, /sudokupad\.app\/5cslppeuft/)
  assert.equal(source.title, puzzle.title)
  assert.equal(source.author, puzzle.author)
  assert.deepEqual(JSON.parse(lzString.decompressFromBase64(source.code)!), puzzle)
  assert.equal(puzzle.size, 8)
  assert.equal(puzzle.extraregion.length, 4)
  assert.equal(puzzle.thermometer.length, 6)
  assert.equal(puzzle.difference.length, 4)
  assert.equal(puzzle.disjointgroups, true)
  assert.equal(puzzle.solution.length, 64)

  const cellIndex = (reference: string) => {
    const match = /^R(\d+)C(\d+)$/.exec(reference)
    assert.ok(match)
    return (Number(match[1]) - 1) * 8 + Number(match[2]) - 1
  }
  const thermometers = puzzle.thermometer.flatMap(clue => clue.lines).map(cells => ({
    type: 'thermometer', cells: cells.map(cellIndex),
  }))
  const labeledDots = [{
    type: 'labeled-dots', relation: 'difference',
    marks: puzzle.difference.map(clue => ({ cells: clue.cells.map(cellIndex), value: Number(clue.value) })),
  }]
  const extraRegions = puzzle.extraregion.map(region => ({ type: 'extra-house', cells: region.cells.map(cellIndex) }))
  const disjointGroups = Array.from({ length: 8 }, (_, position) => ({
    type: 'extra-house',
    cells: Array.from({ length: 8 }, (_, box) => {
      const row = Math.floor(box / 2) * 2 + Math.floor(position / 4)
      const column = box % 2 * 4 + position % 4
      return row * 8 + column
    }),
  }))
  const expectedRules = [...thermometers, ...labeledDots, ...extraRegions, ...disjointGroups]
  const givens = puzzle.grid.flatMap(row => row.map(cell => cell.given ? String(cell.value) : '0')).join('')
  const routes: Array<[string, 'f-puzzles' | 'SudokuPad']> = [
    [JSON.stringify(puzzle), 'f-puzzles'],
    [source.code, 'f-puzzles'],
    [`https://f-puzzles.com/?load=${encodeURIComponent(source.code)}`, 'f-puzzles'],
    [`https://sudokupad.app/fpuz${encodeURIComponent(source.code)}`, 'SudokuPad'],
  ]
  for (const [input, format] of routes) {
    const imported = await detectPuzzle(input)
    assert.equal(imported.format, format)
    assert.equal(imported.givens, givens)
    assert.equal(imported.grid?.size, 8)
    assert.equal(imported.grid?.boxRows, 2)
    assert.equal(imported.grid?.boxColumns, 4)
    assert.deepEqual(imported.sizedRules, expectedRules)
    assert.equal(imported.authoredSolution, puzzle.solution.map(String).join(''))
  }

  mock.method(globalThis, 'fetch', async (path: string) => {
    if (path === '/api/v1/import/f-puzzles/2frn5mnr') return Response.json({ code: source.code })
    if (path === '/api/v1/import/sudokupad/5cslppeuft') return Response.json({ code: `fpuz${source.code}` })
    assert.fail('unexpected source request: ' + path)
  })
  for (const url of [source.fPuzzlesSource, source.sudokuPadSource]) {
    const imported = await detectPuzzle(url)
    assert.equal(imported.givens, givens)
    assert.deepEqual(imported.sizedRules, expectedRules)
    assert.equal(imported.authoredSolution, puzzle.solution.map(String).join(''))
  }

  const shortExtraRegion = structuredClone(puzzle)
  shortExtraRegion.extraregion[0].cells.pop()
  await assert.rejects(detectPuzzle(JSON.stringify(shortExtraRegion)), /extra region without eight distinct cells/)

  const repeatedExtraRegion = structuredClone(puzzle)
  repeatedExtraRegion.extraregion[1].cells = [...repeatedExtraRegion.extraregion[0].cells]
  await assert.rejects(detectPuzzle(JSON.stringify(repeatedExtraRegion)), /repeats an extra region/)

  const wrongExtraRegionCount = structuredClone(puzzle)
  wrongExtraRegionCount.ruleset = wrongExtraRegionCount.ruleset.replace('4 extra regions', '3 extra regions')
  await assert.rejects(detectPuzzle(JSON.stringify(wrongExtraRegionCount)), /rules that do not match its clues/)

  const missingDotClues = structuredClone(puzzle)
  missingDotClues.difference = []
  await assert.rejects(detectPuzzle(JSON.stringify(missingDotClues)), /labeled dots that do not match its ruleset/)

  const missingDisjointFlag = structuredClone(puzzle)
  missingDisjointFlag.disjointgroups = false
  await assert.rejects(detectPuzzle(JSON.stringify(missingDisjointFlag)), /Disjoint Groups that do not match its ruleset/)

  const invalidThermometer = structuredClone(puzzle)
  invalidThermometer.thermometer[1].lines[0][3] = 'R4C6'
  await assert.rejects(detectPuzzle(JSON.stringify(invalidThermometer)), /invalid thermometer path/)
})

test('published 8×8 Arrow Sudoku preserves all paths through F-Puzzles and SudokuPad routes', async ({ mock }) => {
  const source = eightByEightArrowSource
  const puzzle = source.puzzle
  assert.match(source.source, /puzzlesforprogress\.net\/post\/117-arrow-sudoku-8-8-norinori-for-enders/)
  assert.match(source.fPuzzlesSource, /f-puzzles\.com\/\?id=22xn9shb/)
  assert.match(source.sudokuPadSource, /sudokupad\.app\/009uyffo43/)
  assert.equal(source.title, puzzle.title)
  assert.equal(source.author, puzzle.author)
  assert.deepEqual(JSON.parse(lzString.decompressFromBase64(source.code)!), puzzle)
  assert.equal(puzzle.size, 8)
  assert.equal(puzzle.arrow.length, 7)
  assert.equal(puzzle.solution, undefined)

  const expectedRules = [
    { type: 'arrow', circle: 3, cells: [12, 19, 28, 35, 42, 49] },
    { type: 'arrow', circle: 27, cells: [34, 41] },
    { type: 'arrow', circle: 43, cells: [36, 29, 38] },
    { type: 'arrow', circle: 44, cells: [37, 30] },
    { type: 'arrow', circle: 25, cells: [18, 11, 4] },
    { type: 'arrow', circle: 46, cells: [53, 60] },
    { type: 'arrow', circle: 21, cells: [14] },
  ]
  const routes: Array<[string, 'f-puzzles' | 'SudokuPad']> = [
    [JSON.stringify(puzzle), 'f-puzzles'],
    [source.code, 'f-puzzles'],
    [`https://f-puzzles.com/?load=${encodeURIComponent(source.code)}`, 'f-puzzles'],
    [`https://sudokupad.app/fpuz${encodeURIComponent(source.code)}`, 'SudokuPad'],
  ]
  for (const [input, format] of routes) {
    const imported = await detectPuzzle(input)
    assert.equal(imported.format, format)
    assert.equal(imported.givens, '0'.repeat(64))
    assert.equal(imported.grid?.size, 8)
    assert.equal(imported.grid?.boxRows, 2)
    assert.equal(imported.grid?.boxColumns, 4)
    assert.deepEqual(imported.sizedRules, expectedRules)
    assert.equal(imported.title, source.title)
    assert.equal(imported.sizedAuthor, source.author)
    assert.equal(imported.authoredSolution, undefined)
  }

  mock.method(globalThis, 'fetch', async (path: string) => {
    if (path === '/api/v1/import/f-puzzles/22xn9shb') return Response.json({ code: source.code })
    if (path === '/api/v1/import/sudokupad/009uyffo43') return Response.json({ code: `fpuz${source.code}` })
    assert.fail('unexpected source request: ' + path)
  })
  for (const url of [source.fPuzzlesSource, source.sudokuPadSource]) {
    const imported = await detectPuzzle(url)
    assert.deepEqual(imported.sizedRules, expectedRules)
    assert.equal(imported.authoredSolution, undefined)
  }

  const noRuleText = structuredClone(puzzle)
  noRuleText.ruleset = 'Normal 8x8 sudoku rules apply. (Place the digits 1 to 8 with no repeats in each row, column, and 2x4 box.)'
  await assert.rejects(detectPuzzle(JSON.stringify(noRuleText)), /rules that do not match its clues/)

  const noArrows = structuredClone(puzzle)
  noArrows.arrow = []
  await assert.rejects(detectPuzzle(JSON.stringify(noArrows)), /rules that do not match its clues/)

  const invalidPath = structuredClone(puzzle)
  invalidPath.arrow[0].lines[0][1] = 'R8C8'
  await assert.rejects(detectPuzzle(JSON.stringify(invalidPath)), /invalid Arrow path/)
})

test('published 6×6 F-Puzzles Even Arrow preserves all five shafts', async () => {
  assert.match(sixBySixEvenArrowSource.source, /logic-masters\.de.*000E5I/)
  assert.match(sixBySixEvenArrowSource.fPuzzlesSource, /f-puzzles\.com\/\?id=27w94swq/)
  assert.equal(sixBySixEvenArrowSource.author, 'William Cheese')
  const source = sixBySixEvenArrowSource.puzzle
  assert.equal(source.ruleset, undefined)
  assert.deepEqual(source.even, [{ cell: 'R6C2' }])
  const arrows = source.arrow as Array<{ cells: string[]; lines: string[][] }>
  assert.equal(arrows.length, 3)
  assert.equal(arrows.reduce((count, arrow) => count + arrow.lines.length, 0), 5)

  const expectedRules = [
    { type: 'parity', parity: 'even', cells: [31] },
    { type: 'arrow', circle: 8, cells: [13, 19] },
    { type: 'arrow', circle: 8, cells: [3, 4] },
    { type: 'arrow', circle: 21, cells: [28, 34] },
    { type: 'arrow', circle: 21, cells: [14, 13] },
    { type: 'arrow', circle: 30, cells: [31, 32] },
  ]
  const inputs = [
    [JSON.stringify(source), 'f-puzzles'],
    [sixBySixEvenArrowSource.code, 'f-puzzles'],
    [`https://f-puzzles.com/?load=${encodeURIComponent(sixBySixEvenArrowSource.code)}`, 'f-puzzles'],
    [`https://sudokupad.app/fpuz${encodeURIComponent(sixBySixEvenArrowSource.code)}`, 'SudokuPad'],
  ] as const
  for (const [input, format] of inputs) {
    const imported = await detectPuzzle(input)
    assert.equal(imported.format, format)
    assert.deepEqual(imported.grid, { size: 6, boxRows: 2, boxColumns: 3 })
    assert.deepEqual(imported.sizedRules, expectedRules)
  }
})

test('F-Puzzles Kropki dots preserve positive marks and complete-dot rules through all routes', async () => {
  assert.match(kropkiSource.source, /f-puzzles\.com/)
  assert.match(kropkiSource.puzzleSource, /logic-masters\.de/)
  const source = JSON.parse(lzString.decompressFromBase64(kropkiSource.code)!)
  assert.equal(source.title, kropkiSource.title)
  assert.equal(source.author, kropkiSource.author)
  assert.match(source.ruleset, /all possible dots are given/i)

  const givens = Array(81).fill('0')
  givens[30] = '1'
  givens[62] = '2'
  givens[75] = '4'
  const expectedRules = [{ type: 'kropki',
    consecutive: { pairs: [[79, 80], [61, 60], [67, 66], [64, 55], [7, 6]], negative: true },
    ratioTwo: { pairs: [[36, 37], [12, 13], [31, 22], [22, 23], [49, 50], [66, 57], [70, 79]], negative: true },
  }]
  const inputs = [
    [JSON.stringify(source), 'f-puzzles'],
    [kropkiSource.code, 'f-puzzles'],
    [`https://f-puzzles.com/?load=${encodeURIComponent(kropkiSource.code)}`, 'f-puzzles'],
    [`https://sudokupad.app/fpuz${encodeURIComponent(kropkiSource.code)}`, 'SudokuPad'],
  ] as const
  for (const [input, format] of inputs) {
    const imported = await detectPuzzle(input)
    assert.equal(imported.format, format)
    assert.equal(imported.givens, givens.join(''))
    assert.deepEqual(imported.variant?.puzzle.rules, expectedRules)
    assert.ok(imported.variant && isPlayablePuzzle(imported.variant.id, imported.variant.puzzle))
  }

  const wrongMetadata = structuredClone(source)
  wrongMetadata.ruleset = wrongMetadata.ruleset.replace(/cells with ratio 1:2 are marked with a black dot/i, '')
  await assert.rejects(detectPuzzle(JSON.stringify(wrongMetadata)), /Kropki dots that do not match its ruleset/)
  await assert.rejects(detectPuzzle(JSON.stringify({ ...source, difference: [{ cells: ['R9C8', 'R8C9'] }] })), /Kropki dot outside neighboring cells/)
  await assert.rejects(detectPuzzle(JSON.stringify({ ...source, difference: [...source.difference, { cells: ['R9C9', 'R9C8'] }] })), /repeats a Kropki dot/)
  await assert.rejects(detectPuzzle(JSON.stringify({ ...source, difference: [{ cells: ['R9C8', 'R9C9'], value: 10 }] })), /invalid Kropki dot value/)
  await assert.rejects(detectPuzzle(JSON.stringify({ ...source, ratio: [{ cells: ['R5C1', 'R5C2'], value: 3 }] })), /numbered dots with an all-dots-given/)
})

test('published 6×6 SudokuPad Kropki preserves its native dots and published link', async ({ mock }) => {
  assert.match(sudokuPadSixBySixKropkiSource.sudokuPadSource, /sudokupad\.app\/izy7jz9hzh/)
  assert.match(sudokuPadSixBySixKropkiSource.puzzleSource, /logic-masters\.de/)
  const source = sudokuPadSixBySixKropkiSource
  const expectedRules = [{ type: 'kropki',
    consecutive: { pairs: [[12, 18], [14, 20], [21, 27], [16, 17]] },
    ratioTwo: { pairs: [[0, 6], [0, 1], [26, 32], [29, 35], [22, 23], [27, 33]] },
  }]
  const direct = await detectPuzzle(source.code)
  assert.equal(direct.format, 'SudokuPad')
  assert.equal(direct.title, source.title)
  assert.equal(direct.sizedAuthor, source.author)
  assert.equal(direct.givens, '0'.repeat(36))
  assert.deepEqual(direct.grid, { size: 6, boxRows: 2, boxColumns: 3 })
  assert.deepEqual(direct.sizedRules, expectedRules)

  mock.method(globalThis, 'fetch', async (path: string) => {
    assert.equal(path, '/api/v1/import/sudokupad/izy7jz9hzh')
    return Response.json({ code: source.code })
  })
  const linked = await detectPuzzle(source.sudokuPadSource)
  assert.equal(linked.format, 'SudokuPad')
  assert.deepEqual({ givens: linked.givens, grid: linked.grid, sizedRules: linked.sizedRules },
    { givens: direct.givens, grid: direct.grid, sizedRules: direct.sizedRules })
})

test('published 6×6 SudokuPad irregular Killer preserves every region and cage', async ({ mock }) => {
  const source = sudokuPadIrregularKillerSource
  assert.match(source.sudokuPadSource, /sudokupad\.app\/flaxt1c8jt/)
  assert.match(source.puzzleSource, /logic-masters\.de.*0003YH/)
  const puzzle = JSON.parse(lzString.decompressFromBase64(source.code.slice(3))!)
  assert.equal(puzzle.metadata.title, source.title)
  assert.equal(puzzle.metadata.author, source.author)
  assert.equal(puzzle.regions.length, 6)
  assert.equal(puzzle.cages.length, 7)

  const expectedGrid = {
    size: 6,
    regions: [
      [0, 1, 2, 3, 4, 10], [5, 11, 16, 17, 22, 23],
      [6, 7, 8, 13, 14, 19], [9, 15, 20, 21, 27, 28],
      [12, 18, 24, 25, 30, 31], [26, 29, 32, 33, 34, 35],
    ],
  }
  const expectedRules = [{ type: 'killer-cages', cages: [
    { cells: [0, 1, 2, 6], sum: 16 },
    { cells: [3, 4, 5, 11], sum: 14 },
    { cells: [7, 13, 14, 15], sum: 14 },
    { cells: [16, 17, 22, 23], sum: 14 },
    { cells: [20, 21, 27, 28], sum: 17 },
    { cells: [24, 25, 30, 31], sum: 13 },
    { cells: [32, 33, 34, 35], sum: 17 },
  ] }]

  const direct = await detectPuzzle(source.code)
  assert.equal(direct.format, 'SudokuPad')
  assert.equal(direct.title, source.title)
  assert.equal(direct.sizedAuthor, source.author)
  assert.equal(direct.givens, '0'.repeat(36))
  assert.deepEqual(direct.grid, expectedGrid)
  assert.deepEqual(direct.sizedRules, expectedRules)
  assert.equal(direct.authoredSolution, puzzle.metadata.solution)
  assert.equal(direct.authoredSolutionOnly, true)

  const repack = (data: unknown) => 'scl' + lzString.compressToBase64(JSON.stringify(data))
  await assert.rejects(detectPuzzle(repack({
    ...puzzle,
    metadata: { ...puzzle.metadata, rules: puzzle.metadata.rules.replace(
      'Additionally, digits may not repeat within a dotted cage. ', '') },
  })))
  await assert.rejects(detectPuzzle(repack({
    ...puzzle,
    metadata: { ...puzzle.metadata, rules: puzzle.metadata.rules.replace(
      'The digits in each cage add up to the number marked in the top left of each cage.', '') },
  })))
  await assert.rejects(detectPuzzle(repack({
    ...puzzle, regions: puzzle.regions.map((region: number[][], index: number) =>
      index === 0 ? region.slice(1) : region),
  })))

  mock.method(globalThis, 'fetch', async (path: string) => {
    assert.equal(path, '/api/v1/import/sudokupad/flaxt1c8jt')
    return Response.json({ code: source.code })
  })
  const linked = await detectPuzzle(source.sudokuPadSource)
  assert.equal(linked.format, 'SudokuPad')
  assert.deepEqual({ givens: linked.givens, grid: linked.grid, sizedRules: linked.sizedRules, authoredSolution: linked.authoredSolution },
    { givens: direct.givens, grid: direct.grid, sizedRules: direct.sizedRules, authoredSolution: direct.authoredSolution })
})

test('published 6×6 SudokuPad Cascade preserves its diagonal, cages, Kropki dot, and odd cell', async ({ mock }) => {
  const source = sudokuPadCascadeSource
  assert.match(source.sudokuPadSource, /sudokupad\.app\/a11h5icrc1/)
  assert.match(source.puzzleSource, /logic-masters\.de.*000OAM/)
  const puzzle = JSON.parse(lzString.decompressFromBase64(source.code.slice(3))!)
  assert.equal(puzzle.metadata.title, source.title)
  assert.equal(puzzle.metadata.author, source.author)
  assert.equal(puzzle.regions.length, 6)
  assert.equal(puzzle.cages.length, 5)

  const direct = await detectPuzzle(source.code)
  assert.equal(direct.format, 'SudokuPad')
  assert.equal(direct.title, source.title)
  assert.equal(direct.sizedAuthor, source.author)
  assert.equal(direct.givens, '0'.repeat(36))
  assert.deepEqual(direct.grid, { size: 6, boxRows: 3, boxColumns: 2 })
  assert.deepEqual(direct.sizedRules, [
    { type: 'diagonal', diagonal: 'main' },
    { type: 'parity', parity: 'odd', cells: [26] },
    { type: 'killer-cages', cages: [
      { cells: [6, 7, 12], sum: 6 },
      { cells: [14, 15, 21], sum: 6 },
      { cells: [17, 23], sum: 9 },
      { cells: [18, 19, 20], sum: 11 },
    ] },
    { type: 'kropki', consecutive: { pairs: [[33, 34]] } },
  ])
  assert.equal(direct.authoredSolution, puzzle.metadata.solution)
  assert.equal(direct.authoredSolutionOnly, true)

  const repack = (data: unknown) => 'scl' + lzString.compressToBase64(JSON.stringify(data))
  await assert.rejects(detectPuzzle(repack({
    ...puzzle, cages: puzzle.cages.filter((cage: Record<string, unknown>) => !cage.hidden),
  })), /marked diagonal/)
  await assert.rejects(detectPuzzle(repack({ ...puzzle, underlays: [] })), /odd-cell marker/)
  await assert.rejects(detectPuzzle(repack({
    ...puzzle, metadata: { ...puzzle.metadata, rules: puzzle.metadata.rules.replace('• Cells separated by a white dot are consecutive.\n', '') },
  })))

  mock.method(globalThis, 'fetch', async (path: string) => {
    assert.equal(path, '/api/v1/import/sudokupad/a11h5icrc1')
    return Response.json({ code: source.code })
  })
  const linked = await detectPuzzle(source.sudokuPadSource)
  assert.equal(linked.format, 'SudokuPad')
  assert.deepEqual({ givens: linked.givens, grid: linked.grid, sizedRules: linked.sizedRules, authoredSolution: linked.authoredSolution },
    { givens: direct.givens, grid: direct.grid, sizedRules: direct.sizedRules, authoredSolution: direct.authoredSolution })
})

test('published 8×8 SudokuPad Killer Boss preserves parity markers around thermometer bulbs', async ({ mock }) => {
  const sourceUrl = 'https://sudokupad.app/htmf7ezvl4'
  const puzzle = JSON.parse(lzString.decompressFromBase64(sudokuPadKillerBossCode.slice(3))!)
  assert.equal(puzzle.metadata.title, 'Day 18: Killer Boss')
  assert.equal(puzzle.metadata.author, 'SharpFox')

  const direct = await detectPuzzle(sudokuPadKillerBossCode)
  assert.equal(direct.format, 'SudokuPad')
  assert.equal(direct.title, 'Day 18: Killer Boss')
  assert.equal(direct.sizedAuthor, 'SharpFox')
  assert.equal(direct.givens, '0'.repeat(64))
  assert.deepEqual(direct.grid, { size: 8, boxRows: 2, boxColumns: 4 })
  assert.equal(direct.authoredSolution, puzzle.metadata.solution)
  assert.deepEqual(direct.sizedRules?.filter(rule => rule.type === 'parity'), [
    { type: 'parity', parity: 'odd', cells: [19, 23, 60] },
    { type: 'parity', parity: 'even', cells: [0] },
  ])
  assert.deepEqual(direct.sizedRules?.filter(rule => rule.type === 'thermometer').map(rule => rule.cells), [
    [2, 9], [62, 55],
  ])
  const cages = direct.sizedRules?.find(rule => rule.type === 'killer-cages')
  assert.ok(cages?.type === 'killer-cages')
  assert.equal(cages.cages.length, 7)
  assert.ok(direct.grid && direct.authoredSolution && restoreSizedRuleGame(
    { rules: direct.sizedRules!, solution: direct.authoredSolution }, direct.grid, direct.givens))

  const repack = (data: unknown) => 'scl' + lzString.compressToBase64(JSON.stringify(data))
  await assert.rejects(detectPuzzle(repack({
    ...puzzle,
    underlays: puzzle.underlays.map((underlay: Record<string, unknown>, index: number) =>
      index === 0 ? { ...underlay, center: [.25, .5] } : underlay),
  })), /gray odd\/even markers/)

  mock.method(globalThis, 'fetch', async (path: string) => {
    assert.equal(path, '/api/v1/import/sudokupad/htmf7ezvl4')
    return Response.json({ code: sudokuPadKillerBossCode })
  })
  const linked = await detectPuzzle(sourceUrl)
  assert.deepEqual({ givens: linked.givens, grid: linked.grid, sizedRules: linked.sizedRules, authoredSolution: linked.authoredSolution },
    { givens: direct.givens, grid: direct.grid, sizedRules: direct.sizedRules, authoredSolution: direct.authoredSolution })
})

test('published 6×6 SudokuPad wall preserves its irregular regions, Anti-Knight, thermometer, and XV marks', async ({ mock }) => {
  const source = sudokuPadWallSource
  assert.match(source.sudokuPadSource, /sudokupad\.app\/6ql4y81f8o/)
  assert.match(source.puzzleSource, /logic-masters\.de.*000J73/)
  const puzzle = JSON.parse(lzString.decompressFromBase64(source.code.slice(3))!)
  assert.equal(puzzle.metadata.title, source.title)
  assert.equal(puzzle.metadata.author, source.author)
  assert.equal(puzzle.regions.length, 6)

  const expectedGrid = {
    size: 6,
    regions: [
      [0, 1, 2, 6, 7, 12], [8, 13, 14, 19, 20, 26], [3, 4, 5, 10, 11, 17],
      [18, 24, 25, 30, 31, 32], [9, 15, 16, 21, 22, 27], [23, 28, 29, 33, 34, 35],
    ],
  }
  const expectedRules = [
    { type: 'anti-knight' },
    { type: 'thermometer', cells: [33, 34, 29] },
    { type: 'xv', five: { pairs: [[24, 30]] }, ten: { pairs: [[34, 35]] } },
  ]
  const direct = await detectPuzzle(source.code)
  assert.equal(direct.format, 'SudokuPad')
  assert.equal(direct.title, source.title)
  assert.equal(direct.sizedAuthor, source.author)
  assert.equal(direct.givens, '000002000000000000000000000000000000')
  assert.deepEqual(direct.grid, expectedGrid)
  assert.deepEqual(direct.sizedRules, expectedRules)
  assert.equal(direct.authoredSolution, puzzle.metadata.solution)
  assert.equal(direct.authoredSolutionOnly, true)

  const repack = (data: unknown) => 'scl' + lzString.compressToBase64(JSON.stringify(data))
  await assert.rejects(detectPuzzle(repack({ ...puzzle, regions: puzzle.regions.map((region: number[][], index: number) =>
    index === 0 ? region.slice(1) : region) })))
  await assert.rejects(detectPuzzle(repack({ ...puzzle, metadata: { ...puzzle.metadata, antiknight: false } })))

  mock.method(globalThis, 'fetch', async (path: string) => {
    assert.equal(path, '/api/v1/import/sudokupad/6ql4y81f8o')
    return Response.json({ code: source.code })
  })
  const linked = await detectPuzzle(source.sudokuPadSource)
  assert.equal(linked.format, 'SudokuPad')
  assert.deepEqual({ givens: linked.givens, grid: linked.grid, sizedRules: linked.sizedRules, authoredSolution: linked.authoredSolution },
    { givens: direct.givens, grid: direct.grid, sizedRules: direct.sizedRules, authoredSolution: direct.authoredSolution })
})

test('published 6×6 SudokuPad Quad Arrows preserve their distinct Quad totals', async ({ mock }) => {
  const source = sixBySixQuadArrowsCode
  const puzzle = JSON.parse(lzString.decompressFromBase64(source.slice(3))!)
  assert.equal(puzzle.metadata.title, '6x6 Quads and Arrows')
  assert.equal(puzzle.metadata.author, 'Rail Man')
  assert.equal(puzzle.lines.length, 10)
  assert.equal(puzzle.overlays.length, 12)

  const direct = await detectPuzzle(source)
  assert.equal(direct.format, 'SudokuPad')
  assert.equal(direct.title, '6x6 Quads and Arrows')
  assert.equal(direct.sizedAuthor, 'Rail Man')
  assert.equal(direct.givens, '0'.repeat(36))
  assert.deepEqual(direct.grid, { size: 6, boxRows: 2, boxColumns: 3 })
  assert.deepEqual(direct.sizedRules?.filter(rule => rule.type === 'quadruple'), [
    { type: 'quadruple', topLeft: 13, digits: [5, 6] },
    { type: 'quadruple', topLeft: 15, digits: [4, 5] },
    { type: 'quadruple', topLeft: 4, digits: [4, 5] },
    { type: 'quadruple', topLeft: 28, digits: [3, 4] },
  ])
  const alternative = direct.sizedRules?.find(rule => rule.type === 'constraint-alternatives' && rule.family === 'quad-arrows')
  assert.ok(alternative && alternative.type === 'constraint-alternatives')
  assert.equal(alternative.choices.length, 16)
  const cages = alternative.choices.map(choice => {
    const rule = choice.find(item => item.type === 'killer-cages')
    assert.ok(rule && rule.type === 'killer-cages' && rule.allowRepeats)
    return rule.cages
  })
  assert.deepEqual(cages[0]?.map(cage => cage.cells), [[14, 8, 2], [19, 24], [16, 11], [21, 26], [4, 9], [34, 33]])
  assert.deepEqual(new Set(cages.map(choice => choice.slice(0, 2).map(cage => cage.sum).join(','))), new Set(['5,6', '6,5']))
  assert.deepEqual(new Set(cages.map(choice => choice.slice(2, 4).map(cage => cage.sum).join(','))), new Set(['4,5', '5,4']))
  assert.deepEqual(new Set(cages.map(choice => choice[4]?.sum)), new Set([4, 5]))
  assert.deepEqual(new Set(cages.map(choice => choice[5]?.sum)), new Set([3, 4]))
  assert.equal(direct.authoredSolution, '413625562341251436346152124563635214')
  assert.equal(direct.authoredSolutionOnly, true)
  const solutionDigits = [...direct.authoredSolution!].map(Number)
  assert.ok(cages.some(choice => choice.every(cage => cage.cells.reduce((sum, cell) => sum + solutionDigits[cell]!, 0) === cage.sum)))
  assert.ok(restoreSizedRuleGame({ rules: direct.sizedRules!, solution: direct.authoredSolution! }, direct.grid!, direct.givens))
  const description = "Each arrow's digits add to one of the digits in its Quadruple circle. Arrows from the same circle must have different totals. Digits may repeat along an arrow when other rules allow."
  assert.ok(sizedRuleDescriptions(direct.grid!, direct.sizedRules!).includes(description))
  assert.ok(sizedRuleSections(direct.grid!, direct.sizedRules!).some(section => section.title === 'Quadruple Arrows'))

  const repack = (data: unknown) => 'scl' + lzString.compressToBase64(JSON.stringify(data))
  await assert.rejects(detectPuzzle(repack({ ...puzzle, lines: puzzle.lines.slice(1) })), /Quad Arrow lines/)
  await assert.rejects(detectPuzzle(repack({ ...puzzle, metadata: { ...puzzle.metadata,
    rules: puzzle.metadata.rules.replace(/If multiple arrows come from the same quad[^\n]+\n?/, '') } })), /cannot verify/)

  mock.method(globalThis, 'fetch', async (path: string) => {
    assert.equal(path, '/api/v1/import/sudokupad/refrke2tmt')
    return Response.json({ code: source })
  })
  const linked = await detectPuzzle('https://sudokupad.app/refrke2tmt')
  assert.equal(linked.format, 'SudokuPad')
  assert.deepEqual({ givens: linked.givens, grid: linked.grid, sizedRules: linked.sizedRules,
    authoredSolution: linked.authoredSolution }, { givens: direct.givens, grid: direct.grid, sizedRules: direct.sizedRules,
    authoredSolution: direct.authoredSolution })
})

test('published 6×6 SudokuPad irregular Kropki Quadruple preserves every rule', async ({ mock }) => {
  const source = sudokuPadIrregularKropkiQuadrupleSource
  assert.match(source.sudokuPadSource, /sudokupad\.app\/pd058hxjp8/)
  assert.match(source.puzzleSource, /logic-masters\.de.*000OUO/)
  const puzzle = JSON.parse(lzString.decompressFromBase64(source.code.slice(3))!)
  assert.equal(puzzle.metadata.title, source.title)
  assert.equal(puzzle.metadata.author, source.author)
  assert.deepEqual(puzzle.regions, [])
  assert.equal(puzzle.cages.length, 4)
  assert.equal(puzzle.overlays.length, 15)
  assert.equal(puzzle.underlays.length, 64)

  const expectedRules = [
    { type: 'extra-house', cells: [6, 7, 1, 8, 9, 15] },
    { type: 'extra-house', cells: [4, 10, 11, 16, 22, 21] },
    { type: 'extra-house', cells: [29, 28, 34, 27, 20, 26] },
    { type: 'extra-house', cells: [31, 25, 24, 19, 13, 14] },
    { type: 'quadruple', topLeft: 14, digits: [1, 6, 6, 5] },
    { type: 'kropki',
      consecutive: { pairs: [[13, 14], [21, 22], [26, 32], [3, 9], [29, 35], [24, 30]] },
      ratioTwo: { pairs: [[20, 26], [9, 15], [12, 13], [22, 23]] },
    },
  ]
  const direct = await detectPuzzle(source.code)
  assert.equal(direct.format, 'SudokuPad')
  assert.equal(direct.title, source.title)
  assert.equal(direct.sizedAuthor, source.author)
  assert.equal(direct.givens, '0'.repeat(36))
  assert.deepEqual(direct.grid, { size: 6, noRegions: true })
  assert.deepEqual(direct.sizedRules, expectedRules)
  assert.equal(direct.authoredSolution, '315426254361421635136542563214642153')
  assert.equal(direct.authoredSolutionOnly, true)

  const repack = (data: unknown) => 'scl' + lzString.compressToBase64(JSON.stringify(data))
  await assert.rejects(detectPuzzle(repack({ ...puzzle, cages: puzzle.cages.slice(1) })), /shaded no-repeat regions/)
  await assert.rejects(detectPuzzle(repack({ ...puzzle, underlays: puzzle.underlays.slice(1) })), /shaded no-repeat regions/)
  await assert.rejects(detectPuzzle(repack({ ...puzzle, underlays: [...puzzle.underlays.slice(0, 1), ...puzzle.underlays.slice(2)] })), /shaded no-repeat regions/)
  await assert.rejects(detectPuzzle(repack({ ...puzzle, overlays: puzzle.overlays.slice(0, -1) })), /Quadruple circle and digits/)
  await assert.rejects(detectPuzzle(repack({
    ...puzzle, metadata: { ...puzzle.metadata, rules: puzzle.metadata.rules.replace('Digits cannot repeat with a shaded region.\n\n', '') },
  })), /unsupported rules or markings/)

  mock.method(globalThis, 'fetch', async (path: string) => {
    assert.equal(path, '/api/v1/import/sudokupad/pd058hxjp8')
    return Response.json({ code: source.code })
  })
  const linked = await detectPuzzle(source.sudokuPadSource)
  assert.equal(linked.format, 'SudokuPad')
  assert.deepEqual({ givens: linked.givens, grid: linked.grid, sizedRules: linked.sizedRules, authoredSolution: linked.authoredSolution },
    { givens: direct.givens, grid: direct.grid, sizedRules: direct.sizedRules, authoredSolution: direct.authoredSolution })
})

test('published 6×6 SudokuPad irregular Palindrome Kropki preserves every rule', async ({ mock }) => {
  const source = sudokuPadIrregularPalindromeKropkiSource
  assert.match(source.sudokuPadSource, /sudokupad\.app\/ej044qtnln/)
  assert.match(source.puzzleSource, /logic-masters\.de.*000ORD/)
  const puzzle = JSON.parse(lzString.decompressFromBase64(source.code.slice(3))!)
  assert.equal(puzzle.metadata.title, source.title)
  assert.equal(puzzle.metadata.author, source.author)
  assert.deepEqual(puzzle.regions, [])
  assert.equal(puzzle.cages.length, 4)
  assert.equal(puzzle.lines.length, 2)
  assert.equal(puzzle.overlays.length, 7)
  assert.equal(puzzle.underlays.length, 88)

  const expectedRules = [
    { type: 'extra-house', cells: [7, 2, 12, 13, 14, 8] },
    { type: 'extra-house', cells: [10, 17, 3, 9, 15, 16] },
    { type: 'extra-house', cells: [25, 18, 32, 26, 20, 19] },
    { type: 'extra-house', cells: [28, 33, 23, 22, 21, 27] },
    { type: 'kropki',
      consecutive: { pairs: [[8, 14], [20, 26], [25, 26], [28, 29], [23, 29], [29, 35]] },
      ratioTwo: { pairs: [[7, 8]] },
    },
  ]
  const direct = await detectPuzzle(source.code)
  assert.equal(direct.format, 'SudokuPad')
  assert.equal(direct.title, source.title)
  assert.equal(direct.sizedAuthor, source.author)
  assert.equal(direct.givens, '0'.repeat(36))
  assert.deepEqual(direct.grid, { size: 6, noRegions: true })
  assert.deepEqual(direct.sizedRules.filter(rule => rule.type !== 'palindrome' &&
    !(rule.type === 'constraint-alternatives' && rule.family === 'diagonal-palindrome')), expectedRules)
  const palindromes = direct.sizedRules.flatMap(rule => rule.type === 'constraint-alternatives' && rule.family === 'diagonal-palindrome'
    ? (rule.displayRules ?? []).flatMap(display => display.type === 'palindrome' ? [display.cells] : [])
    : rule.type === 'palindrome' ? [rule.cells] : [])
  assert.deepEqual(palindromes, [[28, 21, 14, 7], [25, 20, 15, 10]])
  for (const rule of direct.sizedRules) {
    if (rule.type !== 'constraint-alternatives' || rule.family !== 'diagonal-palindrome') continue
    const path = rule.displayRules?.find(display => display.type === 'palindrome')
    assert.ok(path && path.type === 'palindrome')
    assert.deepEqual(rule.choices, [[{ type: 'clone', groups: Array.from(
      { length: Math.floor(path.cells.length / 2) }, (_, index) =>
        [path.cells[index]!, path.cells[path.cells.length - index - 1]!]) }]])
  }
  assert.equal(direct.authoredSolution, '362415236154415326623541154632541263')
  assert.equal(direct.authoredSolutionOnly, true)

  const repack = (data: unknown) => 'scl' + lzString.compressToBase64(JSON.stringify(data))
  const cornerPatch = puzzle.underlays.findIndex((mark: Record<string, unknown>) => mark.width === .1 && mark.height === .1)
  assert.notEqual(cornerPatch, -1)
  await assert.rejects(detectPuzzle(repack({
    ...puzzle, underlays: puzzle.underlays.filter((_: unknown, index: number) => index !== cornerPatch),
  })), /shaded no-repeat regions/)
  await assert.rejects(detectPuzzle(repack({
    ...puzzle, underlays: puzzle.underlays.map((mark: Record<string, unknown>, index: number) =>
      index === 0 ? { ...mark, backgroundColor: '#0003' } : mark),
  })), /shaded no-repeat regions/)
  await assert.rejects(detectPuzzle(repack({
    ...puzzle, metadata: { ...puzzle.metadata, rules: puzzle.metadata.rules.replace(
      'Lines are palindromes. Digits must read the same from both ends of a palindrome. Different color lines are different palindromes.\n\n', '') },
  })), /markings without supported rules/)
  await assert.rejects(detectPuzzle(repack({
    ...puzzle, metadata: { ...puzzle.metadata, rules: puzzle.metadata.rules.replace(
      'Digits cannot repeat within a blue shaded area.\n\n', '') },
  })), /unsupported rules or markings/)
  await assert.rejects(detectPuzzle(repack({
    ...puzzle, metadata: { ...puzzle.metadata, rules: puzzle.metadata.rules.replace(
      'Digits separated by a black dot are in a 1:2 ratio', '') },
  })), /authored rules/)

  mock.method(globalThis, 'fetch', async (path: string) => {
    assert.equal(path, '/api/v1/import/sudokupad/ej044qtnln')
    return Response.json({ code: source.code })
  })
  const linked = await detectPuzzle(source.sudokuPadSource)
  assert.equal(linked.format, 'SudokuPad')
  assert.deepEqual({ givens: linked.givens, grid: linked.grid, sizedRules: linked.sizedRules, authoredSolution: linked.authoredSolution },
    { givens: direct.givens, grid: direct.grid, sizedRules: direct.sizedRules, authoredSolution: direct.authoredSolution })
})

test('F-Puzzles Kropki dots map to Mini, regular, Jigsaw, and 8×8 grids', async () => {
  const cases = [
    {
      size: 4,
      ruleset: 'Normal 4×4 Sudoku rules apply.',
      grid: Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => ({}))),
      difference: [{ cells: ['R1C1', 'R1C2'] }],
      ratio: [{ cells: ['R2C2', 'R3C2'] }],
      expectedRules: [{ type: 'kropki', consecutive: { pairs: [[0, 1]] }, ratioTwo: { pairs: [[5, 9]] } }],
    },
    {
      size: 6,
      ruleset: 'Normal 6x6 Sudoku rules apply.',
      grid: Array.from({ length: 6 }, () => Array.from({ length: 6 }, () => ({}))),
      difference: [{ cells: ['R1C1', 'R1C2'] }],
      ratio: [{ cells: ['R2C2', 'R3C2'] }],
      expectedRules: [{ type: 'kropki', consecutive: { pairs: [[0, 1]] }, ratioTwo: { pairs: [[7, 13]] } }],
    },
    {
      size: 4,
      ruleset: 'Normal irregular 4x4 Sudoku rules apply.\n\n- Classic Kropki rules apply:\n- Cells with ratio 1:2 are marked with a black dot.\n- Consecutive cells (difference of 1) are marked with a white dot.',
      grid: Array.from({ length: 4 }, (_, row) => Array.from({ length: 4 }, (_, column) => {
        const membership = [0, 0, 0, 1, 2, 2, 0, 1, 2, 3, 3, 1, 2, 3, 3, 1]
        return { region: membership[row * 4 + column] }
      })),
      difference: [{ cells: ['R1C1', 'R1C2'] }],
      ratio: [{ cells: ['R2C2', 'R3C2'] }],
      expectedRules: [{ type: 'kropki', consecutive: { pairs: [[0, 1]] }, ratioTwo: { pairs: [[5, 9]] } }],
    },
    {
      size: 8,
      ruleset: 'Standard 8×8 Sudoku rules apply.',
      grid: Array.from({ length: 8 }, (_, row) => Array.from({ length: 8 }, (_, column) => ({ region: Math.floor(row / 2) * 2 + Math.floor(column / 4) }))),
      difference: [{ cells: ['R1C1', 'R1C2'], value: 2 }],
      ratio: [{ cells: ['R2C2', 'R3C2'] }],
      expectedRules: [
        { type: 'kropki', ratioTwo: { pairs: [[9, 17]] } },
        { type: 'labeled-dots', relation: 'difference', marks: [{ cells: [0, 1], value: 2 }] },
      ],
    },
  ]

  for (const { expectedRules, ...source } of cases) {
    const code = lzString.compressToBase64(JSON.stringify(source))
    const inputs = [
      [JSON.stringify(source), 'f-puzzles'],
      [code, 'f-puzzles'],
      [`https://f-puzzles.com/?load=${encodeURIComponent(code)}`, 'f-puzzles'],
      [`https://sudokupad.app/fpuz${encodeURIComponent(code)}`, 'SudokuPad'],
    ] as const
    for (const [input, format] of inputs) {
      const imported = await detectPuzzle(input)
      assert.equal(imported.format, format)
      assert.deepEqual(imported.variant?.puzzle.rules ?? imported.sizedRules, expectedRules)
    }
  }
})

test('F-Puzzles boolean rules map to Mini, 6×6, and 8×8 grids', async () => {
  const disjointGroups = (size: number, boxRows: number, boxColumns: number) =>
    Array.from({ length: size }, (_, position) => ({
      type: 'extra-house',
      cells: Array.from({ length: size }, (_, box) => {
        const boxesAcross = size / boxColumns
        const row = Math.floor(box / boxesAcross) * boxRows + Math.floor(position / boxColumns)
        const column = box % boxesAcross * boxColumns + position % boxColumns
        return row * size + column
      }),
    }))
  const cases = [
    { size: 4, ruleset: 'Normal 4×4 Sudoku rules apply.', grid: Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => ({}))), boxRows: 2, boxColumns: 2 },
    { size: 6, ruleset: 'Normal 6x6 Sudoku rules apply.', grid: Array.from({ length: 6 }, () => Array.from({ length: 6 }, () => ({}))), boxRows: 2, boxColumns: 3 },
    { size: 8, ruleset: 'Standard 8×8 Sudoku rules apply.', grid: Array.from({ length: 8 }, (_, row) => Array.from({ length: 8 }, (_, column) =>
      ({ region: Math.floor(row / 2) * 2 + Math.floor(column / 4) }))), boxRows: 2, boxColumns: 4 },
  ] as const
  for (const { size, ruleset, grid, boxRows, boxColumns } of cases) {
    const source = { size, ruleset, grid, antiknight: true, antiking: true, disjointgroups: true, nonconsecutive: true }
    const expectedRules = [
      { type: 'anti-knight' }, { type: 'anti-king' }, ...disjointGroups(size, boxRows, boxColumns), { type: 'non-consecutive' },
    ]
    const code = lzString.compressToBase64(JSON.stringify(source))
    const inputs = [
      [JSON.stringify(source), 'f-puzzles'],
      [code, 'f-puzzles'],
      [`https://f-puzzles.com/?load=${encodeURIComponent(code)}`, 'f-puzzles'],
      [`https://sudokupad.app/fpuz${encodeURIComponent(code)}`, 'SudokuPad'],
    ] as const
    for (const [input, format] of inputs) {
      const imported = await detectPuzzle(input)
      assert.equal(imported.format, format)
      assert.deepEqual(imported.sizedRules, expectedRules)
    }
    for (const field of ['antiknight', 'antiking', 'disjointgroups', 'nonconsecutive']) {
      await assert.rejects(detectPuzzle(JSON.stringify({ ...source, [field]: 1 })), /invalid .* flag/)
    }
  }
})

test('f-puzzles preserves all outside clue directions', async () => {
  const source = JSON.parse(lzString.decompressFromBase64(outsideClueSource.code)!)
  const solution = outsideClueSource.solution
  const lineSum = (cells: number[]) => {
    const digits = cells.map(cell => Number(solution[cell]))
    const endpoints = [digits.indexOf(1), digits.indexOf(9)].sort((a, b) => a - b)
    return digits.slice(endpoints[0] + 1, endpoints[1]).reduce((sum, digit) => sum + digit, 0)
  }
  const sandwichLines = [
    { cell: 'R0C1', cells: [0, 9, 18, 27, 36, 45, 54, 63, 72], direction: 'south' },
    { cell: 'R10C2', cells: [73, 64, 55, 46, 37, 28, 19, 10, 1], direction: 'north' },
    { cell: 'R3C0', cells: [18, 19, 20, 21, 22, 23, 24, 25, 26], direction: 'east' },
    { cell: 'R4C10', cells: [35, 34, 33, 32, 31, 30, 29, 28, 27], direction: 'west' },
  ] as const
  const sandwichClues = sandwichLines.map(clue => ({ cell: clue.cell, value: String(lineSum(clue.cells)) }))
  const littleKillerRays = [
    { cell: 'R10C1', cells: [73, 65, 57, 49, 41, 33, 25, 17], wireDirection: 'UR', direction: 'north-east' },
    { cell: 'R0C0', cells: [0, 10, 20, 30, 40, 50, 60, 70, 80], wireDirection: 'DR', direction: 'south-east' },
    { cell: 'R0C10', cells: [8, 16, 24, 32, 40, 48, 56, 64, 72], wireDirection: 'DL', direction: 'south-west' },
    { cell: 'R10C10', cells: [80, 70, 60, 50, 40, 30, 20, 10, 0], wireDirection: 'UL', direction: 'north-west' },
  ] as const
  const littleKillerClues = littleKillerRays.map(clue => ({
    cell: clue.cell,
    cells: clue.cells.map(cell => `R${Math.floor(cell / 9) + 1}C${cell % 9 + 1}`),
    direction: clue.wireDirection,
    value: String(clue.cells.reduce((sum, cell) => sum + Number(solution[cell]), 0)),
  }))
  const imported = await detectPuzzle(JSON.stringify({ ...source, sandwichsum: sandwichClues, littlekillersum: littleKillerClues }))
  assert.deepEqual(imported.variant?.puzzle.rules?.filter(rule => rule.type === 'sandwich').map(rule => [rule.direction, rule.cells, rule.sum]),
    sandwichLines.map(({ cells, direction }) => [direction, cells, lineSum(cells)]))
  assert.deepEqual(imported.variant?.puzzle.rules?.filter(rule => rule.type === 'little-killer').map(rule => [rule.direction, rule.cells, rule.sum]),
    littleKillerRays.map(({ cells, direction }) => [direction, cells, cells.reduce((sum, cell) => sum + Number(solution[cell]), 0)]))
  assert.equal(conflictsOf(imported.givens, imported.variant!.puzzle).size, 0)
})

test('malformed formats reject invalid dimensions, regions, rules, givens, and URL data', async () => {
  const grid = Array.from({ length: 9 }, () => Array.from({ length: 9 }, () => ({})))
  const invalid = [
    '', '1'.repeat(80), '1'.repeat(82), '0'.repeat(MAX_IMPORT_LENGTH + 1),
    'https://example.org/#variant=%7B', 'https://example.org/#variant=' + encodeURIComponent(JSON.stringify({ id: 'classic', puzzle: { version: 1, givens: EMPTY } })),
    'https://example.org/#variant=' + encodeURIComponent(JSON.stringify({ id: 'anti-knight', puzzle: { version: 1, givens: EMPTY, rules: [{ type: 'anti-knight' }] }, futureVariantSemantics: true })),
    'https://example.org/#puzzle=' + STARTER + '1',
    'https://sudokuexchange.com/play/?s=zzzz', 'https://sudokupad.app/sclunsupported',
    'https://f-puzzles.com/?load=not_a_compressed_puzzle',
    JSON.stringify({ size: 8, grid }), JSON.stringify({ size: 9, grid: grid.slice(1) }),
    JSON.stringify({ size: 9, grid: grid.map(row => row.slice(1)) }),
    JSON.stringify({ size: 9, grid, 'diagonal+': 'true' }),
    JSON.stringify({ size: 9, grid, killercage: [{ cells: ['R0C1'], value: 3 }] }),
    JSON.stringify({ size: 9, grid, killercage: [{ cells: ['R1C1'], value: 0 }] }),
    JSON.stringify({ size: 9, grid, ruleset: 'Digits on a red line add to 10.' }),
    coach({ gridSize: 6 }), coach({ givenDigits: '0'.repeat(80) }), coach({ regions: Array(81).fill(0) }),
    coach({ givenConstraints: [{ type: 'thermometer', settings: { unknownRule: true }, segments: [{ cells: [0, 1], parameters: {} }] }] }),
    coach({ givenConstraints: [{ type: 'thermometer', segments: [{ cells: [0, 0], parameters: {} }] }] }),
    coach({ givenConstraints: [{ type: 'arrow', segments: [{ cells: [0], parameters: {} }] }] }),
  ]
  for (const input of invalid) await assert.rejects(detectPuzzle(input), Error, input.slice(0, 100))
})

test('malformed percent escapes in Sudoku Coach puzzle links return an import error', async () => {
  await assert.rejects(detectPuzzle('https://sudoku.coach/en/play/SCv7_32_%E0%A4%A'),
    /Sudoku Coach code could not be opened/)
})

test('compressed puzzles enforce the decoded-size limit without committing a partial grid', async () => {
  const coachCode = coach({ givenDigits: STARTER, meta: { title: 'x'.repeat(128_001) } })
  const grid = Array.from({ length: 9 }, () => Array.from({ length: 9 }, () => ({})))
  const fpCode = lzString.compressToBase64(JSON.stringify({ size: 9, grid, title: 'x'.repeat(128_001) }))
  assert.ok(coachCode.length < MAX_IMPORT_LENGTH)
  assert.ok(fpCode.length < MAX_IMPORT_LENGTH)
  await assert.rejects(detectPuzzle(coachCode), /Sudoku Coach puzzle is too large/)
  await assert.rejects(detectPuzzle(fpCode), /unreadable/)
})

test('deterministic malformed-input stress run always resolves to a validated grid or a bounded error', async () => {
  let state = 0x2468ace0
  const alphabet = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ:/%#?=&+_{}[]\\\n'
  const random = () => (state = Math.imul(state, 1103515245) + 12345 >>> 0)
  for (let sample = 0; sample < 500; sample++) {
    const input = Array.from({ length: random() % 180 }, () => alphabet[random() % alphabet.length]).join('')
    let imported
    try {
      imported = await detectPuzzle(input)
    } catch (error) {
      assert.ok(error instanceof Error)
      assert.ok(error.message.length > 0 && error.message.length < 300)
      continue
    }
    assert.match(imported.givens, /^[0-9]{81}$/)
    if (imported.variant) assert.ok(isPlayablePuzzle(imported.variant.id, imported.variant.puzzle))
  }
})

test('Coach joins Consecutive Line segments into runs and preserves short shaded groups', async () => {
  const consecutive = (paths: number[][], colour = '#9a77c4') => ({
    type: 'consecutiveLine', settings: { colour },
    segments: paths.map(cells => ({ cells, parameters: {} })),
  })
  const input = coach({ givenConstraints: [
    consecutive([[1, 2], [0, 1], [20, 30]]),
    { type: 'region', segments: [{ cells: [3, 42], parameters: {} }], settings: { colour: '#0cd3ed' } },
  ] })
  const { variant } = await detectPuzzle(input)
  assert.deepEqual(variant?.puzzle.rules, [
    { type: 'consecutive-run', cells: [2, 1, 0], color: '#9a77c4' },
    { type: 'consecutive-run', cells: [20, 30], color: '#9a77c4' },
    { type: 'distinct-cells', cells: [3, 42], color: '#0cd3ed' },
  ])
  for (const paths of [[[0, 1], [1, 2], [2, 0]], [[0, 1], [1, 2], [1, 3]]]) {
    await assert.rejects(detectPuzzle(coach({ givenConstraints: [consecutive(paths)] })), /must form a path/)
  }
  await assert.rejects(detectPuzzle(coach({ givenConstraints: [consecutive([[0, 1]], 'var(--line)')] })),
    /unsupported settings/)
})
