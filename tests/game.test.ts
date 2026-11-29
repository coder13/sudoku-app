import assert from 'node:assert/strict'
import { MINI_GRID, SIX_BOXLESS_GRID } from '../src/sudoku/grid.ts'
import { test } from 'node:test'
import type { VariantPuzzle } from '../src/sudoku/engine.ts'
import { exportPuzzle, parsePuzzle, STARTER, type ShareFormat } from '../src/sudoku/formats.ts'
import { DIFFICULTY_LEVELS } from '../src/sudoku/difficulty.ts'
import { readGame } from '../src/sudoku/storage.ts'
import { recordAction } from '../src/sudoku/action-history.ts'
import { initialChainSketch, pruneChainsAfterMove } from '../src/sudoku/chain-sketch.ts'
import { jigsawLayout, reflectVariant, variantSeeds } from '../src/sudoku/variant-generation.ts'
import { WINDOKU_REGIONS, isPlayablePuzzle, validVariantSave, variantDigitExclusions, variantHouseCells, variantHouseMasks, variantHouseName } from '../src/sudoku/variants.ts'
import {
  applyDeduction, candidateCount, clearCandidateColors, completeCandidateMasks, conflictsOf, enter, fillEntries, hasCandidate, isPuzzleSaved, makeGame, marksOf, onlyCandidate, paintCandidate, redo,
  createPuzzleBookmark, needsInitialCandidates, paintCandidateStroke, replaceCandidates, restartGame, restorePuzzleBookmark, setChaosRegionEdgeMark, setGamePaused, singleFromCandidates, STARTER_GAME, toggleCandidateGroup, undo, valuesOf,
} from '../src/sudoku/game.ts'

test('Pencil groups remove a partial match or add the whole group as one move', () => {
  const cell = 2
  const group = (1 << (2 - 1)) | (1 << (4 - 1))
  const partial = enter(enter(STARTER_GAME, [cell], 'candidate', 2), [cell], 'candidate', 9)
  const removed = toggleCandidateGroup(partial, cell, 'candidate', group)
  assert.deepEqual(marksOf(removed.position.corner[cell]), [9])
  const added = toggleCandidateGroup(removed, cell, 'candidate', group)
  assert.deepEqual(marksOf(added.position.corner[cell]), [2, 4, 9])
  assert.equal(undo(added).position, removed.position)
  assert.equal(undo(removed).position, partial.position)
  assert.equal(toggleCandidateGroup(added, 0, 'candidate', group), added)

  const split = enter(partial, [cell], 'center', 4)
  const clearedCenter = toggleCandidateGroup(split, cell, 'center', group)
  assert.equal(clearedCenter.position.center[cell], 0)
  assert.equal(clearedCenter.position.corner, split.position.corner)
})

test('Jigsaw uses irregular regions for candidate removal and conflicts', () => {
  const givens = '0'.repeat(81)
  const regions = jigsawLayout(variantSeeds.jigsaw.easy![0].regions!)
  const puzzle = { version: 1, givens, regions } as const
  assert.ok(isPlayablePuzzle('jigsaw', puzzle))
  const solution = '387625149165947283924813765712569834853274691496138572539782416648351927271496358'
  const game = { ...makeGame('jigsaw', 'Jigsaw', givens, 'generated'), variant: { id: 'jigsaw' as const, puzzle, solution } }

  const moved = 56
  const regionPeer = 27
  const boxNeighbor = 64
  const withCandidates = enter(game, [regionPeer, boxNeighbor], 'candidate', 1)
  const placed = enter(withCandidates, [moved], 'value', 1)
  assert.equal(hasCandidate(placed.position.center[regionPeer] | placed.position.corner[regionPeer], 1), false)
  assert.equal(hasCandidate(placed.position.center[boxNeighbor] | placed.position.corner[boxNeighbor], 1), true)
  const repeated = [...givens]
  for (const cell of [moved, regionPeer, boxNeighbor]) repeated[cell] = '1'
  assert.deepEqual(conflictsOf(repeated.join(''), puzzle), new Set([moved, regionPeer]))
  const overlapping = { ...regions, regions: regions.regions.map((region, index) => index === 0 ? regions.regions[1] : region) }
  assert.equal(isPlayablePuzzle('jigsaw', { ...puzzle, regions: overlapping }), false)
})

test('saved puzzle state is independent from its source and survives a reset', () => {
  assert.equal(isPuzzleSaved(STARTER_GAME), false)
  assert.equal(isPuzzleSaved({ ...STARTER_GAME, source: 'custom' }), true)
  assert.equal(isPuzzleSaved({ ...STARTER_GAME, source: 'custom', saved: false }), false)

  const reset = restartGame({ ...STARTER_GAME, saved: true, archived: true })
  assert.equal(reset.saved, true)
  assert.equal(reset.archived, true)
})

test('Chaos Construction entries and provisional edges survive undo, redo, and reload', () => {
  const base = {
    ...makeGame('chaos-progress', 'Chaos Construction: Seven', '0'.repeat(36), 'imported', 1, SIX_BOXLESS_GRID),
    sized: { rules: [{ type: 'chaos-construction' as const }], solution: '123456234561345612456123561234612345' },
  }
  const placed = enter(base, [0], 'value', 1)
  const marked = setChaosRegionEdgeMark(placed, 0, 1, 'boundary')
  assert.equal(marked.position.entries[0], '1')
  assert.deepEqual(marked.position.regionEdges, { '0:1': 'boundary' })
  assert.deepEqual(undo(marked).position, placed.position)
  assert.deepEqual(redo(undo(marked)).position, marked.position)

  const reloaded = readGame(marked.id, JSON.stringify(marked))
  assert.equal(reloaded?.position.entries[0], '1')
  assert.deepEqual(reloaded?.position.regionEdges, { '0:1': 'boundary' })
})

test('bookmarks survive saving and reset and restore the grid and sketch as one undo step', () => {
  const entered = enter(enter(STARTER_GAME, [2], 'value', 4), [3], 'center', 6)
  const position = { ...entered.position, shades: '2' + '0'.repeat(80), eliminations: entered.position.corner.map((_, cell) => cell === 3 ? 2 : 0) }
  const chainSketch = initialChainSketch
  const bookmark = createPuzzleBookmark({ ...entered, position, chainSketch }, '  Before the guess  ')
  const saved = readGame(entered.id, JSON.stringify({ ...entered, bookmarks: [bookmark], elapsed: 210 }))!
  assert.equal(saved.bookmarks?.[0]?.name, 'Before the guess')
  assert.equal(restartGame(saved).bookmarks, saved.bookmarks)

  const before = enter(saved, [3], 'value', 6)
  const restored = restorePuzzleBookmark(before, saved.bookmarks![0])
  const next = pruneChainsAfterMove(before, recordAction(before, restored, 'bookmark'))
  assert.deepEqual(next.position, position)
  assert.deepEqual(next.chainSketch, chainSketch)
  assert.equal(next.elapsed, 210)
  assert.equal(next.past.length, before.past.length + 1)
  assert.equal(undo(next).chainSketch, undefined)
  assert.deepEqual(undo(next).position, before.position)
  assert.deepEqual(redo(undo(next)).position, position)
  assert.deepEqual(redo(undo(next)).chainSketch, chainSketch)
  assert.equal(readGame(next.id, JSON.stringify(next))?.actionHistory?.at(-1)?.kind, 'bookmark')
})

test('a puzzle can be paused on open before its first move', () => {
  assert.equal(setGamePaused(STARTER_GAME, true), STARTER_GAME)
  const unopened = setGamePaused(STARTER_GAME, true, { onOpen: true })
  assert.equal(unopened.paused, true)
  assert.equal(unopened.started, false)
  assert.deepEqual(setGamePaused(unopened, false), STARTER_GAME)

  const draft = makeGame('draft', 'Draft', STARTER, 'draft')
  assert.equal(setGamePaused(draft, true, { onOpen: true }), draft)
})

test('a started puzzle can be paused and resumed', () => {
  const started = enter(STARTER_GAME, [2], 'candidate', 4)
  const paused = setGamePaused(started, true)
  assert.equal(paused.paused, true)
  assert.equal(setGamePaused(paused, true), paused)
  assert.equal(setGamePaused(paused, false).paused, false)
})

test('candidate matching treats masks as sets', () => {
  const pair = (1 << (2 - 1)) | (1 << (7 - 1))
  assert.equal(candidateCount(pair), 2)
  assert.equal(candidateCount(pair | (1 << (7 - 1))), 2)
  assert.equal(hasCandidate(pair, 2), true)
  assert.equal(hasCandidate(pair, 7), true)
  assert.equal(hasCandidate(pair, 4), false)
})

test('a naked single is the only displayed candidate in its cell', () => {
  assert.equal(onlyCandidate(1 << (4 - 1)), 4)
  assert.equal(onlyCandidate(0), null)
  assert.equal(onlyCandidate((1 << (2 - 1)) | (1 << (7 - 1))), null)
})

test('all share formats round-trip to the original givens', () => {
  const formats: ShareFormat[] = ['givens', 'grid', 'hodoku', 'exchange', 'coach']
  for (const format of formats) {
    assert.equal(parsePuzzle(exportPuzzle(STARTER, format)), STARTER, format)
  }
})

test('older links with a puzzle fragment can still be imported', () => {
  assert.equal(parsePuzzle(`https://example.org/?puzzle=old-attempt#puzzle=${STARTER}`), STARTER)
})

test('HoDoKu player entries are excluded when importing givens', () => {
  const dots = exportPuzzle(STARTER, 'givens')
  const savedGrid = dots.slice(0, 2) + '+4' + dots.slice(3)
  assert.equal(parsePuzzle(`:0000:x:${savedGrid}:123::`), STARTER)
  assert.equal(parsePuzzle(`:x:8:${savedGrid}::::`), STARTER)
  assert.equal(parsePuzzle(`:0603-1:8:${savedGrid}::829::`), STARTER)
  assert.throws(() => parsePuzzle(`:0000:x:${savedGrid}`))
})

test('pasted text grids may have separators and comments', () => {
  const rows = exportPuzzle(STARTER, 'grid').split('\n')
  const separator = '+---+---+---+'
  const bordered = [separator, ...rows.flatMap((row, i) => [
    '|' + row.match(/.{3}/g)!.join('|') + '|',
    ...((i + 1) % 3 ? [] : [separator]),
  ])].join('\n')
  assert.equal(parsePuzzle(bordered + '\n# example'), STARTER)
  assert.throws(() => parsePuzzle('https://example.org/' + STARTER))
  assert.throws(() => parsePuzzle(STARTER + '1'))
})

test('moves preserve givens and undo multiple notes as a single action', () => {
  assert.equal(enter(STARTER_GAME, [0], 'value', 8), STARTER_GAME)
  const marked = enter(STARTER_GAME, [2, 3], 'candidate', 4)
  assert.equal(marked.position.corner[2], 8)
  assert.equal(marked.position.corner[3], 8)
  assert.equal(undo(marked).position, STARTER_GAME.position)
  assert.equal(redo(undo(marked)).position, marked.position)
  const conflict = enter(marked, [2], 'value', 3)
  assert.deepEqual([...conflictsOf(valuesOf(conflict))], [1, 2])
})

test('highlight entry works with one or many selected cells while ordinary value entry remains single-cell', () => {
  assert.equal(enter(STARTER_GAME, [2, 3], 'value', 4), STARTER_GAME)

  const single = enter(STARTER_GAME, [2], 'value', 4, { allowMultipleValues: true })
  assert.equal(single.position.entries[2], '4')

  const filled = enter(STARTER_GAME, [2, 3], 'value', 4, { allowMultipleValues: true })
  assert.equal(filled.position.entries[2], '4')
  assert.equal(filled.position.entries[3], '4')
  assert.deepEqual(undo(filled).position, STARTER_GAME.position)
})

test('a selected Pen digit toggles only a matching placed digit', () => {
  const options = { toggleValue: true }
  const cell = 7
  const placed = enter(STARTER_GAME, [cell], 'value', 1, options)
  assert.equal(placed.position.entries[cell], '1')
  assert.equal(enter(placed, [cell], 'value', 1), placed)
  assert.equal(enter(placed, [cell], 'value', 2, options).position.entries[cell], '2')
  assert.equal(enter(placed, [0], 'value', 5, options), placed)

  const cleared = enter(placed, [cell], 'value', 1, options)
  assert.equal(cleared.position.entries[cell], '0')
  assert.equal(undo(cleared).position, placed.position)
  assert.equal(redo(undo(cleared)).position, cleared.position)
})

test('highlight candidate input toggles a digit across the selected cells', () => {
  const selection = [2, 3, 18]
  const marked = enter(STARTER_GAME, selection, 'candidate', 7)
  for (const cell of selection) assert.deepEqual(marksOf(marked.position.corner[cell]), [7])

  const cleared = enter(marked, selection, 'candidate', 7)
  for (const cell of selection) assert.equal(cleared.position.corner[cell], 0)
})

test('dragged candidate edits apply the same action to every cell and undo together', () => {
  const initial = enter(STARTER_GAME, [3], 'candidate', 4)
  const first = paintCandidateStroke(initial, initial, [2, 3], 'candidate', 4, 'add')
  assert.equal(hasCandidate(first.position.corner[2], 4), true)
  assert.equal(hasCandidate(first.position.corner[3], 4), true)

  const extended = paintCandidateStroke(first, initial, [2, 3, 18, 0], 'candidate', 4, 'add')
  assert.equal(hasCandidate(extended.position.corner[18], 4), true)
  assert.equal(extended.position.corner[0], 0, 'givens are not editable')
  assert.equal(extended.past.length, initial.past.length + 1)
  assert.deepEqual(undo(extended).position, initial.position)
  assert.deepEqual(redo(undo(extended)).position, extended.position)

  const removed = paintCandidateStroke(extended, extended, [2, 3], 'candidate', 4, 'remove')
  assert.equal(hasCandidate(removed.position.corner[2], 4), false)
  assert.equal(hasCandidate(removed.position.corner[3], 4), false)
  assert.equal(hasCandidate(removed.position.corner[18], 4), true)
  assert.deepEqual(undo(removed).position, extended.position)
})

test('dragged candidate edits respect separate center and corner layouts', () => {
  const initial = enter(STARTER_GAME, [2], 'center', 5)
  const next = paintCandidateStroke(initial, initial, [2, 3], 'corner', 7, 'add')
  assert.equal(hasCandidate(next.position.center[2], 5), true)
  assert.equal(hasCandidate(next.position.corner[2], 7), true)
  assert.equal(hasCandidate(next.position.corner[3], 7), true)
  assert.equal(next.past.length, initial.past.length + 1)
})

test('entering a digit removes peer candidates and undo restores them', () => {
  const bit = 1 << (4 - 1)
  const marked = enter(STARTER_GAME, [2, 3, 18, 40], 'candidate', 4)
  const filled = enter(marked, [2], 'value', 4)

  assert.equal(filled.position.corner[2] & bit, 0, 'filled cell')
  assert.equal(filled.position.corner[3] & bit, 0, 'row peer')
  assert.equal(filled.position.corner[18] & bit, 0, 'box peer')
  assert.equal(filled.position.corner[40] & bit, bit, 'non-peer')
  assert.deepEqual(undo(filled).position, marked.position)
})

test('turning automatic cleanup off preserves peer candidates when a digit is placed', () => {
  const bit = 1 << (4 - 1)
  const marked = enter(STARTER_GAME, [2, 3, 18], 'candidate', 4)
  const masks = Array(81).fill(bit)
  const placements = [
    enter(marked, [2], 'value', 4, { removeCandidates: false }),
    applyDeduction(marked, [{ place: { cell: 2, digit: 4 } }], masks, false),
  ]
  for (const placed of placements) {
    assert.equal(placed.position.entries[2], '4')
    assert.equal(placed.position.corner[2], 0)
    assert.equal(placed.position.corner[3], bit)
    assert.equal(placed.position.corner[18], bit)
    assert.deepEqual(undo(placed).position, marked.position)
  }
})

test('Mini Sudoku cleans up candidates using its grid size when enabled', () => {
  const bit = 1 << (4 - 1)
  const mini = makeGame('mini-cleanup', 'Mini Sudoku', '0'.repeat(16), 'imported', 0, MINI_GRID)
  const marked = enter(mini, [0, 1, 4, 10], 'candidate', 4)
  const digits = '4' + '0'.repeat(15)
  const cleaned = fillEntries(marked, digits)
  const kept = fillEntries(marked, digits, false)
  assert.deepEqual([0, 1, 4, 10].map(cell => cleaned.position.corner[cell]), [0, 0, 0, bit])
  assert.deepEqual([0, 1, 4, 10].map(cell => kept.position.corner[cell]), [0, bit, bit, bit])
})

test('candidate input consolidates legacy center notes into the 3x3 note grid', () => {
  const center = [...STARTER_GAME.position.center]
  center[2] = 1 << (4 - 1)
  const legacy = { ...STARTER_GAME, position: { ...STARTER_GAME.position, center } }
  const updated = enter(legacy, [2], 'candidate', 7)

  assert.equal(updated.position.center[2], 0)
  assert.deepEqual(marksOf(updated.position.corner[2]), [4, 7])
})

test('advanced candidate input keeps center and corner notes separate', () => {
  const centered = enter(STARTER_GAME, [2], 'center', 4)
  const marked = enter(centered, [2], 'corner', 7)

  assert.deepEqual(marksOf(marked.position.center[2]), [4])
  assert.deepEqual(marksOf(marked.position.corner[2]), [7])
  assert.deepEqual(undo(marked).position, centered.position)
})

test('individual candidates in one cell can have different colors alongside a cell color', () => {
  const rose = { cell: 2, digit: 4 }
  const lavender = { cell: 2, digit: 7 }
  const candidates = enter(enter(STARTER_GAME, [2], 'center', 4), [2], 'corner', 7)
  const cell = enter(candidates, [2], 'color', 5)
  const painted = paintCandidate(paintCandidate(cell, rose, 1), lavender, 6)

  assert.deepEqual(painted.position.candidateColors, { 2: { 4: 1, 7: 6 } })
  assert.equal(painted.position.colors[2], 5)
  assert.equal(paintCandidate(painted, lavender, 6), painted)
  assert.equal(paintCandidate(painted, { cell: 2, digit: 9 }, 1), painted)

  const erased = paintCandidate(painted, lavender, 0)
  assert.deepEqual(erased.position.candidateColors, { 2: { 4: 1 } })
  assert.equal(erased.position.corner[2], painted.position.corner[2])
  assert.equal(undo(erased).position, painted.position)
  assert.equal(redo(undo(erased)).position, erased.position)

  const cleared = clearCandidateColors(painted)
  assert.equal(cleared.position.candidateColors, undefined)
  assert.equal(cleared.position.colors[2], 5)
  assert.equal(undo(cleared).position, painted.position)
})

test('candidate colors follow a digit across layouts and are removed with the candidate', () => {
  const candidate = { cell: 2, digit: 4 }
  const marked = paintCandidate(enter(STARTER_GAME, [2], 'center', 4), candidate, 1)
  const both = enter(marked, [2], 'corner', 4)
  const corner = enter(both, [2], 'center', 4)
  assert.equal(corner.position.candidateColors, marked.position.candidateColors)
  assert.equal(enter(corner, [2], 'corner', 4).position.candidateColors, undefined)
  assert.equal(enter(corner, [2], 'value', 7).position.candidateColors, undefined)
  assert.equal(enter(corner, [3], 'value', 4).position.candidateColors, undefined)

  const generated = replaceCandidates(marked, corner.position.corner)
  assert.equal(generated.position.candidateColors, marked.position.candidateColors)
  const removed = replaceCandidates(generated, STARTER_GAME.position.corner, { recordHistory: false })
  assert.equal(removed.position.candidateColors, undefined)
  const eliminated = applyDeduction(generated, [{ eliminate: candidate }], generated.position.corner)
  assert.equal(eliminated.position.candidateColors, undefined)
  assert.equal(undo(eliminated).position, generated.position)
})

test('generated candidates replace notes as one undoable grid-candidate action', () => {
  const masks = Array(81).fill(0)
  masks[2] = (1 << (4 - 1)) | (1 << (7 - 1))
  masks[0] = 0x1ff
  const centered = enter(STARTER_GAME, [2], 'center', 8)
  const generated = replaceCandidates(centered, masks)

  assert.deepEqual(marksOf(generated.position.corner[2]), [4, 7])
  assert.equal(generated.position.corner[0], 0, 'givens do not receive candidates')
  assert.equal(generated.position.center[2], 0, 'generated candidates use the 3x3 grid')
  assert.deepEqual(undo(generated).position, centered.position)
})

test('automatic candidates do not create an undo step', () => {
  const masks = Array(81).fill(0)
  masks[2] = (1 << (4 - 1)) | (1 << (7 - 1))
  const centered = enter(STARTER_GAME, [2], 'center', 8)
  const generated = replaceCandidates(centered, masks, { recordHistory: false })

  assert.deepEqual(marksOf(generated.position.corner[2]), [4, 7])
  assert.deepEqual(generated.past, centered.past)
  assert.deepEqual(generated.future, [])
})

test('automatic generation only initializes puzzles without existing candidate work', () => {
  const puzzle = makeGame('candidate-initialization', 'Candidate initialization', STARTER, 'custom')
  const masks = Array<number>(81).fill(0)
  masks[2] = (1 << (4 - 1)) | (1 << (7 - 1))
  assert.equal(needsInitialCandidates(puzzle), true)
  assert.equal(needsInitialCandidates(enter(puzzle, [3], 'value', 6)), true)

  const generated = replaceCandidates(puzzle, masks, { recordHistory: false })
  assert.equal(generated.candidatesInitialized, true)
  assert.equal(generated.started, false)
  const edited = enter(generated, [2], 'candidate', 7)
  assert.deepEqual(marksOf(edited.position.corner[2]), [4])
  assert.equal(needsInitialCandidates(edited), false)

  const legacy = { ...enter(edited, [2], 'candidate', 0), candidatesInitialized: undefined }
  assert.equal(needsInitialCandidates(legacy), false, 'older saves can have empty grids with candidate history')
  const changed = enter(legacy, [3], 'value', 6)
  assert.equal(changed.candidatesInitialized, true)
  assert.equal(needsInitialCandidates({ ...changed, past: [], future: [] }), false)

  const undone = undo(enter(puzzle, [2], 'corner', 4))
  assert.equal(needsInitialCandidates({ ...undone, candidatesInitialized: undefined }), false, 'redo can restore legacy candidates')
  assert.equal(needsInitialCandidates(restartGame(edited)), true)
})

test('solving singles fills entries and restores candidates with one undo', () => {
  const marked = enter(STARTER_GAME, [2, 3, 18, 40], 'candidate', 4)
  const nextValues = [...valuesOf(marked)]
  nextValues[2] = '4'
  const solved = fillEntries(marked, nextValues.join(''))

  assert.equal(solved.position.entries[2], '4')
  assert.equal(solved.position.corner[3] & (1 << (4 - 1)), 0)
  assert.equal(solved.position.corner[40] & (1 << (4 - 1)), 1 << (4 - 1))
  assert.deepEqual(undo(solved).position, marked.position)
})

test('applying a hint places its digit and clears it from peer candidates in one move', () => {
  const marked = enter(STARTER_GAME, [37, 40], 'candidate', 5)
  const masks = Array(81).fill(0)
  masks[40] = 1 << 4
  const placed = applyDeduction(marked, [{ place: { cell: 40, digit: 5 } }], masks)

  assert.equal(placed.position.entries[40], '5')
  assert.equal(placed.position.corner[37], 0)
  assert.equal(undo(placed).position, marked.position)
})

test('applying a hint records every removal and keeps it out of regenerated candidates', () => {
  const masks = Array(81).fill(0)
  masks[2] = (1 << 0) | (1 << 1) | (1 << 3)
  masks[3] = (1 << 1) | (1 << 5)
  const marked = enter(enter(STARTER_GAME, [2], 'center', 2), [2], 'corner', 4)
  const applied = applyDeduction(marked, [
    { eliminate: { cell: 2, digit: 2 } },
    { eliminate: { cell: 3, digit: 2 } },
  ], masks)

  assert.equal(applied.position.entries, marked.position.entries)
  assert.equal(applied.position.center[2], 0)
  assert.deepEqual(marksOf(applied.position.corner[2]), [4])
  assert.deepEqual(marksOf(applied.position.corner[3]), [6])
  assert.deepEqual(marksOf(replaceCandidates(applied, masks).position.corner[2]), [1, 4])
  assert.equal(undo(applied).position, marked.position)
  assert.equal(redo(undo(applied)).position, applied.position)
})

test('single detection prefers naked singles and finds hidden singles', () => {
  const masks = Array(81).fill(0)
  masks[0] = 1 << (4 - 1)
  masks[1] = (1 << (4 - 1)) | (1 << (7 - 1))
  assert.deepEqual(singleFromCandidates('0'.repeat(81), masks), [0, 4])

  masks[0] |= 1 << (7 - 1)
  masks[1] = (1 << (4 - 1)) | (1 << (8 - 1))
  assert.deepEqual(singleFromCandidates('0'.repeat(81), masks), [0, 7])
})

test('a complete displayed candidate grid can drive hidden-single detection', () => {
  const game = makeGame('candidate-grid', 'Candidate grid', '0'.repeat(81), 'generated')
  const corner = Array(81).fill(0x1ff)
  for (let index = 0; index < 9; index++) corner[index] &= ~(1 << (3 - 1))
  corner[1] = (1 << (3 - 1)) | (1 << (5 - 1))
  const withCandidates = { ...game, position: { ...game.position, corner } }

  const displayed = completeCandidateMasks(withCandidates)
  assert.ok(displayed)
  assert.deepEqual(singleFromCandidates(valuesOf(withCandidates), displayed), [1, 3])

  corner[2] = 0
  assert.equal(completeCandidateMasks({ ...game, position: { ...game.position, corner } }), null)
})

test('Windoku peers, conflicts, and saved games include all four extra regions', () => {
  const rules = WINDOKU_REGIONS.map(cells => ({ type: 'extra-house' as const, cells }))
  const puzzle = { version: 1 as const, givens: '0'.repeat(81), rules }
  assert.ok(isPlayablePuzzle('windoku', puzzle))
  assert.deepEqual(Object.keys(variantSeeds.windoku), DIFFICULTY_LEVELS)
  for (let symmetry = 1; symmetry < 8; symmetry++) {
    assert.ok(isPlayablePuzzle('windoku', reflectVariant(puzzle, symmetry)))
  }
  assert.equal(isPlayablePuzzle('windoku', { ...puzzle, rules: rules.slice(1) }), false)
  assert.equal(isPlayablePuzzle('windoku', { ...puzzle, rules: [rules[0], rules[0], rules[2], rules[3]] }), false)
  const game = makeGame('windoku', 'Windoku', puzzle.givens, 'imported')
  const solution = '418265793362897451579341862645189237893726145721534986286913574937452618154678329'
  assert.ok(validVariantSave({ id: 'windoku', puzzle, solution }, puzzle.givens))
  const collision = [...puzzle.givens]
  collision[10] = collision[30] = '5'
  assert.equal(conflictsOf(collision.join('')).size, 0)
  assert.deepEqual([...conflictsOf(collision.join(''), puzzle)].sort((a, b) => a - b), [10, 30])
  const masks = Array(81).fill(511)
  for (const cell of WINDOKU_REGIONS[0]) if (cell !== 30) masks[cell] &= ~(1 << 8)
  const mixed = { ...puzzle, rules: [{ type: 'parity' as const, parity: 'even' as const, cells: [0] }, ...rules] }
  assert.deepEqual(singleFromCandidates(valuesOf(game), masks, undefined, mixed), [30, 9])
  assert.deepEqual(variantHouseCells({ extra: 1 }, mixed), WINDOKU_REGIONS[0])
  assert.equal(variantHouseName({ extra: 1 }, mixed), 'extra region 1')
  assert.deepEqual(variantHouseCells({ extra: 0 }, mixed), [])
  collision[30] = '0'
  assert.equal(variantHouseMasks(mixed, collision.join(''))[30] & (1 << 4), 0)
})

test('9×9 Kropki checks every positive and negative pairing, including split marker layers', () => {
  const givens = '0'.repeat(81)
  for (let positive = 0; positive < 4; positive++) for (let negative = 0; negative < 4; negative++) {
    const puzzle: VariantPuzzle = { version: 1, givens, rules: [
      { type: 'kropki', consecutive: { negative: Boolean(negative & 1), pairs: positive & 1 ? [[0, 1]] : [] } },
      { type: 'kropki', ratioTwo: { negative: Boolean(negative & 2), pairs: positive & 2 ? [[1, 0]] : [] } },
    ] }
    for (let a = 1; a <= 9; a++) for (let b = 1; b <= 9; b++) {
      const consecutive = Math.abs(a - b) === 1
      const double = Math.max(a, b) === 2 * Math.min(a, b)
      const permitted = positive ? (!(positive & 1) || consecutive) && (!(positive & 2) || double)
        : (!(negative & 1) || !consecutive) && (!(negative & 2) || !double)
      assert.equal(hasCandidate(variantDigitExclusions(puzzle, 0, 1, a), b), !permitted,
        `positive=${positive} negative=${negative} digits=${a},${b}`)
      assert.equal(hasCandidate(variantDigitExclusions(puzzle, 1, 0, b), a), !permitted)
    }
    assert.equal(variantDigitExclusions(puzzle, 0, 80, 1), 0)
  }
})

test('Kropki placement highlights only actual conflicts and cleans both Pencil modes with undo', () => {
  const givens = '0'.repeat(81)
  const puzzle: VariantPuzzle = { version: 1, givens, rules: [
    { type: 'kropki', consecutive: { negative: true } },
    { type: 'kropki', ratioTwo: { pairs: [[0, 1]] } },
  ] }
  const solution = '123456789456789123789123456234567891567891234891234567345678912678912345912345678'
  const game = { ...makeGame('kropki', 'Kropki', givens, 'imported'), variant: { id: 'kropki' as const, puzzle, solution } }
  let prepared = game
  for (const mode of ['center', 'corner'] as const) {
    for (const digit of [2, 3]) prepared = enter(prepared, [1, 9], mode, digit)
  }
  const next = enter(prepared, [0], 'value', 1)
  for (const mask of [next.position.center, next.position.corner]) {
    assert.equal(mask[1], 1 << 1)
    assert.equal(mask[9], 1 << 2)
  }
  assert.deepEqual(undo(next).position, prepared.position)
  assert.deepEqual(redo(undo(next)).position, next.position)
  assert.deepEqual(fillEntries(prepared, valuesOf(next)).position, next.position)
  assert.deepEqual(conflictsOf('12' + '0'.repeat(79), puzzle), new Set())
  assert.deepEqual(conflictsOf('13' + '0'.repeat(79), puzzle), new Set([0, 1]))
  assert.deepEqual(conflictsOf('1' + '0'.repeat(8) + '2' + '0'.repeat(71), puzzle), new Set([0, 9]))
})
