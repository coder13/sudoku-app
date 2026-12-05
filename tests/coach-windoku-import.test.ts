import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { hasUniquenessProof } from '../src/sudoku/game.ts'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { decodeSudokuCoachPayload } from '../src/sudoku/puzzle-import/sudoku-coach.ts'
import { prepareImportedPuzzle } from '../src/sudoku/puzzle-preview.ts'
import { coachCode } from './helpers/coach-code.ts'
import { assertVariantCompletion } from './helpers/variant-truth.ts'
import { useWasmWorker } from './helpers/wasm-worker.ts'

const source = JSON.parse(readFileSync(new URL('./fixtures/sudoku-coach-windoku-v.json', import.meta.url), 'utf8')) as {
  source: string; title: string; code: string
}

useWasmWorker()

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

test('Windoku V reaches a verified Preview with its jigsaw rules and window artwork', async () => {
  const imported = await detectPuzzle(source.code)
  const preview = await prepareImportedPuzzle(source.code, [], { deferRating: true })

  assert.ok(preview.game.variant)
  assert.equal(preview.game.variant.puzzle.regions?.type, 'jigsaw')
  assert.equal(preview.game.variant.puzzle.rules.length, 9)
  assert.deepEqual(preview.game.authoredArtwork, imported.authoredArtwork)
  assert.ok(preview.game.variant.solution)
  assert.equal(hasUniquenessProof(preview.game), true)
  assertVariantCompletion(preview.game.variant.puzzle, preview.game.variant.solution)
})

test('styled rectangular Coach shape layers import as generic cosmetic tile artwork', async () => {
  const code = coachCode({
    givenDigits: '0'.repeat(81),
    givenConstraints: [{
      type: 'cosmeticShape',
      settings: {
        gridSnapToCentres: true, opacity: 70, colour: '#123456', shapeSize: 100, borderThickness: 0,
      },
      segments: [{ cells: [[2.5, 3.5]], parameters: { shape: 'rect' } }],
    }],
  })
  const imported = await detectPuzzle(code)

  assert.equal(imported.variant?.puzzle.rules.length ?? 0, 0)
  assert.deepEqual(imported.authoredArtwork, [{
    type: 'tile', center: [2.5, 3.5], size: 1, rotation: 0, color: '#123456', opacity: 70,
  }])
})

test('Coach rectangular shape artwork rejects unsupported positioning settings', async () => {
  const code = coachCode({
    givenDigits: '0'.repeat(81),
    givenConstraints: [{
      type: 'cosmeticShape', settings: { gridSnapToCorners: true, colour: '#123456' },
      segments: [{ cells: [[2.5, 3.5]], parameters: { shape: 'rect' } }],
    }],
  })

  await assert.rejects(detectPuzzle(code), /unsupported or invalid digit restrictions/)
})
