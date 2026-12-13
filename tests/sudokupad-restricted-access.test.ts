import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import lzString from 'lz-string'
import worker from '../cloudflare/pages/_worker.js'
import { revealedFogCells } from '../src/sudoku/fog.ts'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { readClassicSudokuPad } from '../src/sudoku/puzzle-import/sudoku-pad-classic.ts'
import { normalizeCompactSudokuPad, parseCompactSudokuPad } from '../src/sudoku/sudoku-pad-compact.ts'
import { assertVariantCompletion } from './helpers/variant-truth.ts'

const sourceUrl = 'https://sudokupad.app/2iaiw4r5o5'
const sourceCode = readFileSync(new URL('./fixtures/sudokupad-restricted-access.scl', import.meta.url), 'utf8').trim()
const solution = '175462839634978125289531476927814653361759284458326917893245761512697348746183592'
const initialCells = [0, 2, 4, 7, 15, 16, 23, 24, 31, 32, 33, 37, 40, 43, 47, 48, 49, 56, 57, 64, 65, 73, 76, 78, 80]

function decodedSource() {
  const decoded = lzString.decompressFromBase64(sourceCode.slice(3))
  assert.ok(decoded)
  return normalizeCompactSudokuPad(parseCompactSudokuPad(decoded)) as Record<string, unknown>
}

function assertImported(imported: Awaited<ReturnType<typeof detectPuzzle>>) {
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, 'Restricted Access')
  assert.equal(imported.sizedAuthor, "Kennet's Dad")
  assert.equal(imported.givens, '005' + '0'.repeat(75) + '5' + '00')
  assert.equal(imported.authoredSolution, solution)
  assert.ok(imported.variant)
  assert.equal(imported.variant.id, 'mixed')
  assertVariantCompletion(imported.variant.puzzle, solution)

  const rules = imported.variant.puzzle.rules ?? []
  assert.deepEqual(rules.find(rule => rule.type === 'diagonal'), { type: 'diagonal', diagonal: 'main' })
  assert.deepEqual(rules.find(rule => rule.type === 'parity'), {
    type: 'parity', parity: 'even', cells: [37, 43, 76, 4, 47, 33],
  })
  assert.deepEqual(rules.find(rule => rule.type === 'xv'), {
    type: 'xv',
    ten: { pairs: [[60, 69], [68, 69]] },
    five: { pairs: [[64, 73], [56, 65], [56, 57], [48, 57], [48, 49], [31, 32], [23, 32], [23, 24], [15, 24], [7, 16]], negative: true },
  })
  assert.deepEqual(rules.find(rule => rule.type === 'kropki'), {
    type: 'kropki', ratioTwo: { pairs: [[45, 54], [26, 35]] },
  })
  assert.deepEqual([...imported.variant.fog!.initialCells].sort((a, b) => a - b), initialCells)
  assert.equal(imported.variant.fog!.revealTriggers, undefined)
  const entries = Array(81).fill('0')
  entries[0] = solution[0]
  const revealed = revealedFogCells(imported.variant.fog!, entries.join(''), solution, imported.givens)
  for (const cell of [0, 1, 9, 10]) assert.ok(revealed.has(cell))
}

test('imports Restricted Access from its saved export and published SudokuPad route', async ({ mock }) => {
  const requests: string[] = []
  mock.method(globalThis, 'fetch', async (input: string | URL | Request, options?: RequestInit) => {
    const url = String(input)
    requests.push(url)
    if (url === 'https://sudokupad.app/api/puzzle/2iaiw4r5o5') return new Response(sourceCode)
    if (url.startsWith('/api/v1/import/')) {
      return worker.fetch(new Request(new URL(url, 'https://sudoku.example'), options), {}, {})
    }
    return new Response('Not found.', { status: 404 })
  })

  const direct = await detectPuzzle(sourceCode)
  const linked = await detectPuzzle(sourceUrl)
  assertImported(direct)
  assertImported(linked)
  assert.deepEqual(linked.variant, direct.variant)
  assert.deepEqual(requests, [
    '/api/v1/import/sudokupad/2iaiw4r5o5',
    'https://sudokupad.app/api/puzzle/2iaiw4r5o5',
  ])
})

test('rejects incomplete or mismatched Restricted Access rule markings', () => {
  const source = decodedSource()
  const metadata = source.metadata as Record<string, unknown>
  const rules = metadata.rules as string
  const cages = source.cages as Record<string, unknown>[]
  const overlays = source.overlays as Record<string, unknown>[]
  const underlays = source.underlays as Record<string, unknown>[]

  const noGiftMessage = structuredClone(source)
  delete (noGiftMessage.metadata as Record<string, unknown>).giftmessage
  assert.throws(() => readClassicSudokuPad(noGiftMessage), /authored rules/)

  const noFog = structuredClone(source)
  noFog.cages = (noFog.cages as Record<string, unknown>[]).filter(cage => cage.value !== 'foglight')
  assert.throws(() => readClassicSudokuPad(noFog), /inconsistent dynamic fog/)

  const badDiagonal = structuredClone(source)
  badDiagonal.lines = [{ ...((source.lines as Record<string, unknown>[])[0]), wayPoints: [[0.01, 8.99], [8.99, 0.01]] }]
  assert.throws(() => readClassicSudokuPad(badDiagonal), /negative diagonal/)

  const missingSquare = structuredClone(source)
  missingSquare.underlays = underlays.slice(1)
  assert.throws(() => readClassicSudokuPad(missingSquare), /blue-square parity/)

  const missingV = structuredClone(source)
  missingV.overlays = overlays.filter(overlay => overlay.text !== 'V')
  assert.throws(() => readClassicSudokuPad(missingV), /XV markers/)

  const missingVRule = structuredClone(source)
  ;(missingVRule.metadata as Record<string, unknown>).rules = rules.replace(
    'ALL V clues are given and visible from the outset of the puzzle. ', '',
  )
  assert.throws(() => readClassicSudokuPad(missingVRule), /incomplete Restricted Access rules/)

  const malformedFogGroup = structuredClone(source)
  ;(malformedFogGroup.cages as Record<string, unknown>[])[1] = { ...cages[1], cells: [[9, 0]] }
  assert.throws(() => readClassicSudokuPad(malformedFogGroup), /invalid cell reference/)

  const duplicateFogCell = structuredClone(source)
  const fogCells = cages[1].cells as unknown[][]
  ;(duplicateFogCell.cages as Record<string, unknown>[])[1] = { ...cages[1], cells: [...fogCells, fogCells[0]] }
  assert.throws(() => readClassicSudokuPad(duplicateFogCell), /fog mask repeats a cell/)
})
