import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import worker from '../cloudflare/pages/_worker.js'
import { validAuthoredArtwork } from '../src/sudoku/authored-artwork.ts'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { readSudokuPadForkingPaths } from '../src/sudoku/puzzle-import/sudoku-pad-forking-paths.ts'
import { fromSudokuPad } from '../src/sudoku/puzzle-import/sudoku-pad.ts'
import { isFogDefinition } from '../src/sudoku/fog.ts'
import { decodeSudokuPadEnvelope } from '../src/sudoku/sized-sudoku-pad.ts'
import { isSizedRuleList, restoreSizedRuleGame, sizedRuleDescriptions, sizedRulePosition, sizedRuleSections } from '../src/sudoku/sized-rule-game.ts'

const code = readFileSync(new URL('./fixtures/sudokupad-grid-of-forking-paths.scl', import.meta.url), 'utf8').trim()
const solution = '914568723283147956765239418349726185872451369651983247597814632438692571126375894'

test('imports The grid of forking paths with its central grid, clues, fog, and source completion', () => {
  const imported = fromSudokuPad(code)
  assert.equal(imported.title, 'The grid of forking paths')
  assert.equal(imported.sizedAuthor, 'pdyxs')
  assert.equal(imported.givens, '0'.repeat(81))
  assert.deepEqual(imported.grid, { size: 9, boxRows: 3, boxColumns: 3 })
  assert.equal(imported.authoredSolution, solution)
  assert.equal(imported.authoredSolutionOnly, true)
  assert.deepEqual(imported.sizedRules?.[0], {
    type: 'kropki',
    consecutive: { pairs: [[45, 54], [19, 20], [13, 22]] },
    ratioTwo: { pairs: [[74, 75], [62, 71], [51, 52]] },
  })
  assert.equal(imported.sizedRules?.filter(rule => rule.type === 'source-note').length, 5)
  assert.ok(imported.grid && imported.sizedRules && isSizedRuleList(imported.sizedRules, imported.grid))
  const knightlyParity = imported.sizedRules.find(rule => rule.type === 'constraint-alternatives' && rule.family === 'knightly-parity')
  assert.ok(knightlyParity && knightlyParity.type === 'constraint-alternatives')
  assert.equal(knightlyParity.choices.length, 4)
  assert.deepEqual(knightlyParity.choices[0], [
    { type: 'parity', cells: [18, 29, 37], parity: 'odd' },
    { type: 'parity', cells: [28, 38, 45], parity: 'odd' },
  ])
  const solutionChoices = knightlyParity.choices.filter(choice => choice.every(rule => rule.type === 'parity' &&
    rule.cells.every(cell => Number(solution[cell]) % 2 === (rule.parity === 'odd' ? 1 : 0))))
  assert.equal(solutionChoices.length, 1)
  assert.ok(restoreSizedRuleGame({ rules: imported.sizedRules, solution }, imported.grid, imported.givens))
  const parityDescription = 'A digit in a diamond has the same parity as every same-room digit a knight’s move away.'
  assert.ok(sizedRuleDescriptions(imported.grid, imported.sizedRules).includes(parityDescription))
  assert.equal(sizedRuleSections(imported.grid, imported.sizedRules).find(section => section.title === 'Knightly Parity')?.descriptions[0], parityDescription)
  assert.deepEqual(sizedRulePosition(imported.grid, { rules: imported.sizedRules }, '0'.repeat(81)).rules,
    [imported.sizedRules[0], knightlyParity])
  assert.ok(sizedRuleDescriptions(imported.grid, imported.sizedRules).some(description =>
    description.includes('The source completion conflicts')))

  assert.ok(imported.sizedFog && isFogDefinition(imported.sizedFog))
  assert.equal(imported.sizedFog.initialCells.length, 9)
  assert.equal(imported.sizedFog.revealTriggers?.length, 10)
  assert.equal(new Set([...imported.sizedFog.initialCells,
    ...imported.sizedFog.revealTriggers!.flatMap(trigger => trigger.revealCells)]).size, 81)

  assert.ok(imported.authoredArtwork && validAuthoredArtwork(imported.authoredArtwork))
  assert.equal(imported.authoredArtwork.filter(mark => mark.type === 'line').length, 25)
  assert.equal(imported.authoredArtwork.filter(mark => mark.type === 'arrow').length, 9)
  assert.ok(imported.authoredArtwork.filter(mark => mark.type === 'tile').length > 80)
  assert.ok(imported.sizedRules?.at(-1)?.type === 'source-note' &&
    imported.sizedRules.at(-1).description.includes('not checked'))
})

test('rejects Forking Paths exports whose declared rules change', () => {
  const data = decodeSudokuPadEnvelope(code)
  assert.ok(data && typeof data === 'object' && !Array.isArray(data))
  const altered = structuredClone(data) as Record<string, unknown>
  const metadata = altered.metadata as Record<string, unknown>
  metadata.rules = `${metadata.rules}\nA new rule.`
  assert.throws(() => readSudokuPadForkingPaths(altered), /unsupported Forking Paths data/)
})

test('imports the published Forking Paths link', async ({ mock }) => {
  const endpoint = 'https://sudokupad.app/api/puzzle/z9htu2rinl'
  const requests: string[] = []
  mock.method(globalThis, 'fetch', async (input: string | URL | Request, options?: RequestInit) => {
    const path = String(input)
    requests.push(path)
    if (path === endpoint) return new Response(code)
    if (path.startsWith('/api/v1/import/')) {
      return worker.fetch(new Request(new URL(path, 'https://sudoku.example'), options), {}, {})
    }
    return new Response('Not found.', { status: 404 })
  })

  const imported = await detectPuzzle('https://sudokupad.app/z9htu2rinl')
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, 'The grid of forking paths')
  assert.equal(imported.givens, '0'.repeat(81))
  assert.deepEqual(requests, ['/api/v1/import/sudokupad/z9htu2rinl', endpoint])
})
