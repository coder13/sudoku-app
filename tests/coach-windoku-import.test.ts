import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { decodeSudokuCoachPayload } from '../src/sudoku/puzzle-import/sudoku-coach.ts'

const source = JSON.parse(readFileSync(new URL('./fixtures/sudoku-coach-windoku-v.json', import.meta.url), 'utf8')) as {
  source: string; title: string; code: string
}

test('Windoku V imports its jigsaw rules and preserves window shading as artwork', async () => {
  const payload = await decodeSudokuCoachPayload(source.code)
  const imported = await detectPuzzle(source.code)

  assert.equal(imported.title, source.title)
  assert.equal(imported.givens, payload.givenDigits)
  assert.equal(imported.variant?.puzzle.regions?.type, 'jigsaw')
  assert.equal(imported.variant?.puzzle.rules.length, 9)
  assert.ok(imported.variant?.puzzle.rules.every(rule => rule.type === 'extra-house'))
  assert.equal(imported.authoredArtwork?.length, 36)
  assert.ok(imported.authoredArtwork?.every(mark => mark.type === 'tile' && mark.size === 1 &&
    mark.rotation === 0 && mark.color === '#000000' && mark.opacity === 30))
  assert.equal(new Set(imported.authoredArtwork?.flatMap(mark => mark.type === 'tile'
    ? [(mark.center[1] - .5) * 9 + mark.center[0] - .5] : [])).size, 36)
})
