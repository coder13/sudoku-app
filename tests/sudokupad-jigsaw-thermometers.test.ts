import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import lzString from 'lz-string'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'

const fiveByFiveCode = readFileSync(new URL('./fixtures/sudokupad-5x5-irregular-thermometers.fpuz', import.meta.url), 'utf8').trim()
const sevenBySevenCode = readFileSync(new URL('./fixtures/sudokupad-7x7-irregular-thermometers.fpuz', import.meta.url), 'utf8').trim()

const sources = [
  {
    size: 5,
    code: fiveByFiveCode,
    workerPath: undefined,
    url: `https://sudokupad.app/${encodeURIComponent(fiveByFiveCode)}`,
    regions: [
      [0, 1, 2, 3, 8],
      [5, 6, 10, 15, 20],
      [7, 11, 12, 13, 17],
      [16, 21, 22, 23, 24],
      [4, 9, 14, 18, 19],
    ],
    thermometers: [[10, 16], [4, 3], [14, 8], [0, 5], [2, 6], [24, 19], [20, 21, 22]],
  },
  {
    size: 7,
    code: sevenBySevenCode,
    url: 'https://sudokupad.app/uama74jsoz',
    workerPath: '/api/v1/import/sudokupad/uama74jsoz',
    regions: [
      [0, 1, 7, 8, 14, 15, 16],
      [2, 3, 4, 9, 10, 11, 18],
      [5, 6, 12, 13, 19, 20, 27],
      [17, 22, 23, 24, 25, 26, 31],
      [21, 28, 29, 35, 36, 42, 43],
      [30, 37, 38, 39, 44, 45, 46],
      [32, 33, 34, 40, 41, 47, 48],
    ],
    thermometers: [
      [17, 11, 3, 9, 16],
      [31, 37, 45, 39, 32],
      [21, 28, 36, 29, 22],
      [47, 48, 41],
      [8, 1, 0, 7],
      [27, 20, 12, 18, 26],
    ],
  },
]

for (const source of sources) {
  test(`imports the published ${source.size}×${source.size} irregular Thermometer puzzle`, async ({ mock }) => {
    if (source.workerPath) {
      const fetcher = mock.method(globalThis, 'fetch', async (input: string | URL | Request) => {
        assert.equal(String(input), source.workerPath)
        return Response.json({ code: source.code })
      })
      const imported = await detectPuzzle(source.url)
      assert.equal(fetcher.mock.callCount(), 1)
      assert.equal(imported.format, 'SudokuPad')
      assert.equal(imported.title, `Irregular thermo sudokus: ${source.size}x${source.size}`)
      assert.equal(imported.sizedAuthor, 'Aron Lidé (Aspartagcus)')
      assert.deepEqual(imported.grid, { size: source.size, regions: source.regions })
      assert.equal(imported.givens, '0'.repeat(source.size ** 2))
      assert.deepEqual(imported.sizedRules, source.thermometers.map(cells => ({ type: 'thermometer', cells })))
      assert.equal(imported.authoredSolution, undefined)
      return
    }

    const imported = await detectPuzzle(source.url)
    assert.equal(imported.format, 'SudokuPad')
    assert.equal(imported.title, `Irregular thermo sudokus: ${source.size}x${source.size}`)
    assert.equal(imported.sizedAuthor, 'Aron Lidé (Aspartagcus)')
    assert.deepEqual(imported.grid, { size: source.size, regions: source.regions })
    assert.equal(imported.givens, '0'.repeat(source.size ** 2))
    assert.deepEqual(imported.sizedRules, source.thermometers.map(cells => ({ type: 'thermometer', cells })))
    assert.equal(imported.authoredSolution, undefined)
  })
}

test('rejects unknown Disabled Logic settings on an irregular-grid export', async () => {
  const decoded = lzString.decompressFromBase64(fiveByFiveCode.slice(4))
  assert.ok(decoded)
  const payload = JSON.parse(decoded) as Record<string, unknown>
  payload.disabledlogic = ['unsupported']
  const alteredCode = `fpuz${lzString.compressToBase64(JSON.stringify(payload))}`

  await assert.rejects(
    detectPuzzle(`https://sudokupad.app/${encodeURIComponent(alteredCode)}`),
    /unsupported Disabled Logic settings/,
  )
})
