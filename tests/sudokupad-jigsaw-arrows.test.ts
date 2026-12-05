import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import lzString from 'lz-string'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'

const fixture = (size: number) => readFileSync(
  new URL('./fixtures/sudokupad-' + size + 'x' + size + '-irregular-arrows.fpuz', import.meta.url),
  'utf8',
).trim()

const sources = [
  {
    size: 3,
    code: fixture(3),
    regions: [[0, 1, 2], [4, 5, 8], [3, 6, 7]],
    arrows: [{ type: 'arrow', circle: 1, cells: [4, 6] }],
  },
  {
    size: 4,
    code: fixture(4),
    regions: [[0, 1, 4, 8], [2, 3, 5, 6], [9, 10, 12, 13], [7, 11, 14, 15]],
    arrows: [
      { type: 'arrow', circle: 12, cells: [8, 5] },
      { type: 'arrow', circle: 3, cells: [7, 11] },
    ],
  },
  {
    size: 5,
    code: fixture(5),
    regions: [
      [0, 1, 2, 3, 8],
      [5, 6, 10, 15, 20],
      [7, 11, 12, 13, 17],
      [16, 21, 22, 23, 24],
      [4, 9, 14, 18, 19],
    ],
    arrows: [
      { type: 'arrow', circle: 13, cells: [8, 4] },
      { type: 'arrow', circle: 11, cells: [16, 20] },
      { type: 'arrow', circle: 19, cells: [18, 17] },
    ],
  },
  {
    size: 6,
    code: fixture(6),
    url: 'https://sudokupad.app/6c239g1qlj',
    workerPath: '/api/v1/import/sudokupad/6c239g1qlj',
    regions: [
      [0, 1, 2, 3, 6, 7],
      [4, 8, 9, 10, 14, 15],
      [12, 13, 18, 19, 24, 30],
      [5, 11, 16, 17, 22, 23],
      [20, 21, 25, 26, 27, 31],
      [28, 29, 32, 33, 34, 35],
    ],
    arrows: [
      { type: 'arrow', circle: 16, cells: [10, 4] },
      { type: 'arrow', circle: 31, cells: [32, 33] },
      { type: 'arrow', circle: 1, cells: [2, 3] },
      { type: 'arrow', circle: 29, cells: [28, 27] },
      { type: 'arrow', circle: 14, cells: [20, 26] },
    ],
  },
  {
    size: 7,
    code: fixture(7),
    url: 'https://sudokupad.app/ozybp8b1rt',
    workerPath: '/api/v1/import/sudokupad/ozybp8b1rt',
    regions: [
      [0, 1, 7, 8, 14, 15, 16],
      [2, 3, 4, 9, 10, 11, 18],
      [5, 6, 12, 13, 19, 20, 27],
      [17, 22, 23, 24, 25, 26, 31],
      [21, 28, 29, 35, 36, 42, 43],
      [30, 37, 38, 39, 44, 45, 46],
      [32, 33, 34, 40, 41, 47, 48],
    ],
    arrows: [
      { type: 'arrow', circle: 21, cells: [14, 7] },
      { type: 'arrow', circle: 24, cells: [17, 16, 22] },
      { type: 'arrow', circle: 24, cells: [31, 32, 26] },
      { type: 'arrow', circle: 9, cells: [10, 11] },
      { type: 'arrow', circle: 39, cells: [38, 37] },
      { type: 'arrow', circle: 45, cells: [46, 47] },
      { type: 'arrow', circle: 27, cells: [20, 13] },
    ],
  },
]

function directUrl(code: string) {
  return 'https://sudokupad.app/' + encodeURIComponent(code)
}

function alter(code: string, update: (payload: Record<string, unknown>) => void) {
  const decoded = lzString.decompressFromBase64(code.slice(4))
  assert.ok(decoded)
  const payload = JSON.parse(decoded) as Record<string, unknown>
  update(payload)
  return 'fpuz' + lzString.compressToBase64(JSON.stringify(payload))
}

for (const source of sources) {
  test('imports the published ' + source.size + '×' + source.size + ' irregular Arrow puzzle', async ({ mock }) => {
    const url = source.url ?? directUrl(source.code)
    if (source.workerPath) {
      const fetcher = mock.method(globalThis, 'fetch', async (input: string | URL | Request) => {
        assert.equal(String(input), source.workerPath)
        return Response.json({ code: source.code })
      })
      const imported = await detectPuzzle(url)
      assert.equal(fetcher.mock.callCount(), 1)
      assert.equal(imported.format, 'SudokuPad')
      assert.equal(imported.title, 'Irregular arrow sudokus: ' + source.size + 'x' + source.size)
      assert.equal(imported.sizedAuthor, 'Aron Lidé (Aspartagcus)')
      assert.deepEqual(imported.grid, { size: source.size, regions: source.regions })
      assert.equal(imported.givens, '0'.repeat(source.size ** 2))
      assert.deepEqual(imported.sizedRules, source.arrows)
      assert.equal(imported.authoredSolution, undefined)
      return
    }

    const imported = await detectPuzzle(url)
    assert.equal(imported.format, 'SudokuPad')
    assert.equal(imported.title, 'Irregular arrow sudokus: ' + source.size + 'x' + source.size)
    assert.equal(imported.sizedAuthor, 'Aron Lidé (Aspartagcus)')
    assert.deepEqual(imported.grid, { size: source.size, regions: source.regions })
    assert.equal(imported.givens, '0'.repeat(source.size ** 2))
    assert.deepEqual(imported.sizedRules, source.arrows)
    assert.equal(imported.authoredSolution, undefined)
  })
}

test('imports a reversed Arrow path from its circle', async () => {
  const code = sources[2].code
  const reversed = alter(code, payload => {
    const arrows = payload.arrow as { lines: string[][] }[]
    arrows[0].lines[0].reverse()
  })
  const imported = await detectPuzzle(directUrl(reversed))
  assert.deepEqual(imported.sizedRules?.[0], sources[2].arrows[0])
})

test('rejects Arrow metadata without matching rules text', async () => {
  const code = sources[2].code
  const altered = alter(code, payload => {
    payload.ruleset = (payload.ruleset as string).replace(/\n- Arrow rules apply:[^\n]+/, '')
  })
  await assert.rejects(detectPuzzle(directUrl(altered)), /Arrow metadata that does not match its ruleset/)
})

test('rejects an Arrow path with a nonadjacent cell', async () => {
  const code = sources[2].code
  const altered = alter(code, payload => {
    const arrows = payload.arrow as { lines: string[][] }[]
    arrows[0].lines[0] = ['R3C4', 'R2C4', 'R1C1']
  })
  await assert.rejects(detectPuzzle(directUrl(altered)), /invalid Arrow path/)
})

test('accepts known Disabled Logic options and rejects an unknown option', async () => {
  const code = sources[2].code
  const supported = alter(code, payload => {
    payload.disabledlogic = ['tuples', 'pointing', 'fishes', 'wings', 'aic', 'contradictions']
  })
  const imported = await detectPuzzle(directUrl(supported))
  assert.equal(imported.title, 'Irregular arrow sudokus: 5x5')

  const unsupported = alter(code, payload => {
    payload.disabledlogic = ['unsupported']
  })
  await assert.rejects(detectPuzzle(directUrl(unsupported)), /unsupported Disabled Logic settings/)

  const unknownTrueCandidates = alter(code, payload => {
    payload.truecandidatesoptions = ['unsupported']
  })
  await assert.rejects(detectPuzzle(directUrl(unknownTrueCandidates)), /unsupported True Candidates settings/)
})
