import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { restoreSizedRuleGame } from '../src/sudoku/sized-rule-game.ts'

const grid = { size: 6, boxRows: 2, boxColumns: 3 }

const sources = [
  {
    id: 'mitbe9yf43', title: '6x6 Thermo', author: 'TVDK', kind: 'thermo',
    givens: '0'.repeat(36), solution: '256143431562324651165324612435543216',
    rules: [
      { type: 'thermometer', cells: [18, 12, 6, 1, 2] },
      { type: 'thermometer', cells: [11, 5, 4] },
      { type: 'thermometer', cells: [23, 16] },
      { type: 'thermometer', cells: [29, 35] },
      { type: 'thermometer', cells: [34, 33, 32, 31] },
      { type: 'thermometer', cells: [20, 15] },
    ],
  },
  {
    id: 'f3ownh9dic', title: '6x6 Renban', author: 'TVDK', kind: 'renban',
    givens: '000001000000000000000000000000002000', solution: '654231123654265143341526536412412365',
    rules: [
      { type: 'renban', cells: [18, 12, 6, 1, 2] },
      { type: 'renban', cells: [19, 14, 8] },
      { type: 'renban', cells: [3, 4] },
      { type: 'renban', cells: [16, 17] },
      { type: 'renban', cells: [21, 27, 26] },
    ],
  },
  {
    id: '68v1n4di20', title: '6x6 Arrow', author: 'TVDK', kind: 'arrows',
    givens: '0'.repeat(36), solution: '326145145632264351531426412563653214',
    rules: [
      { type: 'arrow', circle: 18, cells: [12, 6, 1] },
      { type: 'arrow', circle: 21, cells: [20, 19] },
      { type: 'arrow', circle: 8, cells: [3, 4] },
      { type: 'arrow', circle: 16, cells: [10, 11] },
      { type: 'arrow', circle: 23, cells: [29, 34, 33] },
      { type: 'arrow', circle: 32, cells: [26, 25] },
    ],
  },
  {
    id: '2yastk3l6j', title: '6x6 Region Sum Line', author: 'TVDK', kind: 'region-sum',
    givens: '0'.repeat(36), solution: '514263326514641325253146432651165432',
    rules: [
      { type: 'region-sum', cells: [12, 6, 7, 1] },
      { type: 'region-sum', cells: [13, 19, 25, 31] },
      { type: 'region-sum', cells: [34, 33, 32, 26] },
      { type: 'region-sum', cells: [23, 22, 21, 27, 28] },
      { type: 'region-sum', cells: [10, 11, 17] },
    ],
  },
] as const

for (const source of sources) {
  const code = readFileSync(new URL(`./fixtures/sudokupad-6x6-variant-pack-${source.kind}.scl`, import.meta.url), 'utf8').trim()

  test(`imports the published 6×6 ${source.kind} puzzle through its SudokuPad link`, async ({ mock }) => {
    const fetcher = mock.method(globalThis, 'fetch', async (path: string) => {
      assert.equal(path, `/api/v1/import/sudokupad/${source.id}`)
      return Response.json({ code })
    })

    const imported = await detectPuzzle(`https://sudokupad.app/${source.id}`)
    assert.equal(imported.format, 'SudokuPad')
    assert.equal(imported.title, source.title)
    assert.equal(imported.sizedAuthor, source.author)
    assert.deepEqual(imported.grid, grid)
    assert.equal(imported.givens, source.givens)
    assert.deepEqual(imported.sizedRules, source.rules)
    assert.equal(imported.authoredSolution, source.solution)
    assert.equal(fetcher.mock.callCount(), 1)

    assert.ok(imported.grid && imported.sizedRules && imported.authoredSolution)
    assert.ok(restoreSizedRuleGame({
      rules: imported.sizedRules,
      solution: imported.authoredSolution,
      author: imported.sizedAuthor,
    }, imported.grid, imported.givens), 'the published solution satisfies the imported rules')
  })
}
