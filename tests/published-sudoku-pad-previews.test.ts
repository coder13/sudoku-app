import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { prepareImportedPuzzle } from '../src/sudoku/puzzle-preview.ts'
import { useWasmWorker } from './helpers/wasm-worker.ts'

const quadsParityCode = readFileSync(new URL('./fixtures/sudokupad-6x6-quads-parity-line.scl', import.meta.url), 'utf8').trim()
const horsePillArmorCode = readFileSync(new URL('./fixtures/sudokupad-horse-pill-armor.scl', import.meta.url), 'utf8').trim()
const simonCode = readFileSync(new URL('./fixtures/sudokupad-simon.scl', import.meta.url), 'utf8').trim()

useWasmWorker()

test('previews 6 × 6 Quads and a Parity Line with diagonal path steps', async () => {
  const preview = await prepareImportedPuzzle(quadsParityCode, [], { deferRating: true })
  assert.equal(preview.game.sized?.solution, '234165615243342516156324423651561432')
})

test('previews Horse Pill Armor against the authored completion', async () => {
  const preview = await prepareImportedPuzzle(horsePillArmorCode, [], { deferRating: true })
  assert.equal(preview.game.variant?.solution, '125473689394168257786529143453917826879246531612385974248791365561834792937652418')
})

test('previews Simon with its diagonal parity lines', async () => {
  const preview = await prepareImportedPuzzle(simonCode, [], { deferRating: true })
  assert.equal(preview.game.sized?.solution, '526341631425145236264153413562352614')
})
