import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { deflateSync } from 'node:zlib'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { decodeSudokuCoachPayload } from '../src/sudoku/puzzle-import/sudoku-coach.ts'

const alphabet = '0123456789abcdefghijklmnopqrstuv'
function encodeBase32Hex(bytes: Uint8Array) {
  const bits = Array.from(bytes, byte => byte.toString(2).padStart(8, '0')).join('')
  return bits.match(/.{1,5}/g)!.map(chunk => alphabet[Number.parseInt(chunk.padEnd(5, '0'), 2)]).join('')
}

function wholeProgress(value: unknown) {
  return `32_${encodeBase32Hex(deflateSync(JSON.stringify(value)))}`
}

test('imports the current 9 × 9 Sudoku Coach snapshot from a whole-progress export', async () => {
  const givens = '0'.repeat(81)
  const entries = `${'0'.repeat(4)}7${'0'.repeat(76)}`
  const snapshot = JSON.stringify({ version: 7, gridSize: 9, givenDigits: givens, userDigits: entries })
  // Coach exports the entire undo history. Older snapshots can make the decoded payload exceed
  // the per-puzzle limit even when the active puzzle and its progress are small.
  const code = wholeProgress({ i: 1, a: ['0'.repeat(140_000), snapshot] })

  const imported = await detectPuzzle(code)
  const wrapped = code.match(/.{1,40}/g)!.join('\n  ')
  assert.deepEqual(await detectPuzzle(wrapped), imported)
  assert.equal(imported.format, 'Sudoku Coach')
  assert.equal(imported.givens, givens)
  assert.equal(imported.progress?.entries, entries)
})

test('imports whole-progress Coach links and rejects invalid active snapshots', async () => {
  const snapshot = JSON.stringify({ version: 7, gridSize: 9, givenDigits: '0'.repeat(81) })
  const code = wholeProgress({ i: 0, a: [snapshot] })
  const imported = await detectPuzzle(`https://sudoku.coach/play/${code}`)
  assert.equal(imported.format, 'Sudoku Coach')
  assert.equal(imported.givens, '0'.repeat(81))

  await assert.rejects(detectPuzzle(wholeProgress({ i: 1, a: [snapshot] })), /invalid puzzle snapshot/)
  await assert.rejects(detectPuzzle(wholeProgress({ i: 0, a: ['not JSON'] })), /invalid puzzle snapshot/)
  await assert.rejects(detectPuzzle(wholeProgress({ i: 0, a: [JSON.stringify({ version: 6 })] })), /invalid puzzle snapshot/)
})

test('whole-progress imports preserve a published Fog puzzle and its correct entry', async () => {
  const { examples } = JSON.parse(readFileSync(new URL('./fixtures/modular-coach.json', import.meta.url), 'utf8')) as {
    examples: { url: string; code: string; solution: string }[]
  }
  const source = examples.find(example => example.url.endsWith('/Fnxt'))
  assert.ok(source)

  const original = await detectPuzzle(source.code)
  const payload = await decodeSudokuCoachPayload(source.code)
  const userDigits = Array.from({ length: 81 }, () => '0')
  userDigits[63] = source.solution[63]
  const snapshot = JSON.stringify({ version: 7, ...payload, userDigits: userDigits.join('') })
  const imported = await detectPuzzle(wholeProgress({ i: 0, a: [snapshot] }))

  assert.equal(imported.givens, original.givens)
  assert.deepEqual(imported.variant, original.variant)
  assert.equal(imported.progress?.entries[63], source.solution[63])
  assert.equal(imported.variant?.fog?.initialCells.includes(63), true)
  assert.equal(imported.variant?.puzzle.rules?.length, 17)
})
