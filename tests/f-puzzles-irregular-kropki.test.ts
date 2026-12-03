import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'

const fixture = (size: number) => readFileSync(
  new URL(`./fixtures/sudokupad-irregular-kropki-${size}x${size}.fpuz`, import.meta.url),
  'utf8',
).trim()

type Source = {
  size: number; code: string; id?: string; regions: number[][]; white: number[][]; black: number[][]
}

const sources: Source[] = [
  {
    size: 3,
    code: fixture(3),
    regions: [[0, 1, 2], [4, 5, 8], [3, 6, 7]],
    white: [[0, 3]], black: [[4, 7]],
  },
  {
    size: 4,
    code: fixture(4),
    regions: [[0, 1, 4, 8], [2, 3, 5, 6], [9, 10, 12, 13], [7, 11, 14, 15]],
    white: [[6, 7], [0, 1]], black: [[8, 9]],
  },
  {
    size: 5,
    code: fixture(5),
    regions: [[0, 1, 2, 3, 8], [5, 6, 10, 15, 20], [7, 11, 12, 13, 17], [16, 21, 22, 23, 24], [4, 9, 14, 18, 19]],
    white: [[6, 1], [2, 1], [5, 10]], black: [[23, 18], [22, 23], [19, 14]],
  },
  {
    size: 6,
    code: fixture(6),
    id: 'zyn3ovnipy',
    regions: [[0, 1, 2, 3, 6, 7], [4, 8, 9, 10, 14, 15], [12, 13, 18, 19, 24, 30], [5, 11, 16, 17, 22, 23], [20, 21, 25, 26, 27, 31], [28, 29, 32, 33, 34, 35]],
    white: [[32, 33], [14, 20], [0, 6], [25, 26], [19, 25]],
    black: [[21, 15], [3, 2], [29, 35], [10, 9], [16, 10]],
  },
  {
    size: 7,
    code: fixture(7),
    id: 'tas7mfex0f',
    regions: [[0, 1, 7, 8, 14, 15, 16], [2, 3, 4, 9, 10, 11, 18], [5, 6, 12, 13, 19, 20, 27],
      [17, 22, 23, 24, 25, 26, 31], [21, 28, 29, 35, 36, 42, 43], [30, 37, 38, 39, 44, 45, 46],
      [32, 33, 34, 40, 41, 47, 48]],
    white: [[25, 26], [27, 20], [30, 31], [39, 32], [37, 36], [15, 22]],
    black: [[23, 22], [21, 28], [18, 17], [9, 16], [11, 12], [33, 26]],
  },
]

for (const source of sources) {
  test(`imports the published ${source.size}×${source.size} irregular Kropki Sudoku`, async ({ mock }) => {
    if (source.id) {
      const fetcher = mock.method(globalThis, 'fetch', async (path: string) => {
        assert.equal(path, `/api/v1/import/sudokupad/${source.id}`)
        return Response.json({ code: source.code })
      })
      const imported = await detectPuzzle(`https://sudokupad.app/${source.id}`)
      assert.equal(fetcher.mock.callCount(), 1)
      assert.equal(imported.format, 'SudokuPad')
      assert.deepEqual(imported.grid, { size: source.size, regions: source.regions })
      assert.equal(imported.givens, '0'.repeat(source.size ** 2))
      assert.equal(imported.title, `Irregular kropki sudokus: ${source.size}x${source.size}`)
      assert.equal(imported.sizedAuthor, 'Aron Lidé (Aspartagcus)')
      assert.deepEqual(imported.sizedRules, [{
        type: 'kropki', consecutive: { pairs: source.white }, ratioTwo: { pairs: source.black },
      }])
      return
    }

    const imported = await detectPuzzle(`https://sudokupad.app/${encodeURIComponent(source.code)}`)
    assert.equal(imported.format, 'SudokuPad')
    assert.deepEqual(imported.grid, { size: source.size, regions: source.regions })
    assert.equal(imported.givens, '0'.repeat(source.size ** 2))
    assert.equal(imported.title, `Irregular kropki sudokus: ${source.size}x${source.size}`)
    assert.equal(imported.sizedAuthor, 'Aron Lidé (Aspartagcus)')
    assert.deepEqual(imported.sizedRules, [{
      type: 'kropki', consecutive: { pairs: source.white }, ratioTwo: { pairs: source.black },
    }])
  })
}