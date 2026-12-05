import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import worker from '../cloudflare/pages/_worker.js'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { isPlayablePuzzle } from '../src/sudoku/variants.ts'

const fixture = JSON.parse(readFileSync(
  new URL('./fixtures/f-puzzles-nine-by-nine-xv.json', import.meta.url), 'utf8',
)) as {
  fPuzzlesSource: string
  sudokuPadSource: string
  title: string
  author: string
  code: string
  puzzle: {
    size: number
    title: string
    author: string
    ruleset: string
    grid: Array<Array<{ given?: boolean; value?: number | string }>>
    ratio: Array<{ cells: string[] }>
    negative: string[]
    xv: Array<{ cells: string[]; value: 'V' | 'X' }>
  }
}

function cellIndex(cell: string) {
  const match = /^R([1-9])C([1-9])$/.exec(cell)
  assert.ok(match, `Unexpected F-Puzzles cell: ${cell}`)
  return (Number(match[1]) - 1) * 9 + Number(match[2]) - 1
}

function pair(cells: string[]) {
  assert.equal(cells.length, 2)
  return [cellIndex(cells[0]), cellIndex(cells[1])] as [number, number]
}

const fivePairs = fixture.puzzle.xv.filter(clue => clue.value === 'V').map(clue => pair(clue.cells))
const tenPairs = fixture.puzzle.xv.filter(clue => clue.value === 'X').map(clue => pair(clue.cells))
const blackPairs = fixture.puzzle.ratio.map(clue => pair(clue.cells))
const expectedRules = [
  { type: 'kropki', ratioTwo: { pairs: blackPairs } },
  { type: 'xv', five: { pairs: fivePairs, negative: true }, ten: { pairs: tenPairs, negative: true } },
]

function assertImported(imported: Awaited<ReturnType<typeof detectPuzzle>>, format: string) {
  assert.equal(imported.format, format)
  assert.equal(imported.title, fixture.title)
  assert.equal(imported.sizedAuthor, fixture.author)
  assert.equal(imported.givens, '0'.repeat(81))
  const variant = imported.variant
  assert.ok(variant, 'the source imports as a playable variant')
  assert.deepEqual(variant.puzzle.rules, expectedRules)
  assert.ok(isPlayablePuzzle(variant.id, variant.puzzle))
}

test('imports published XV*4.0 from encoded sources and public links', async ({ mock }) => {
  assert.equal(fixture.puzzle.size, 9)
  assert.equal(fixture.puzzle.xv.length, 21)
  assert.equal(fivePairs.length, 4)
  assert.equal(tenPairs.length, 17)
  assert.equal(blackPairs.length, 2)
  assert.deepEqual(fixture.puzzle.negative, ['xv'])

  const directSources = [
    [JSON.stringify(fixture.puzzle), 'f-puzzles'],
    [fixture.code, 'f-puzzles'],
    ['https://f-puzzles.com/?load=' + encodeURIComponent(fixture.code), 'f-puzzles'],
    ['https://sudokupad.app/fpuz' + encodeURIComponent(fixture.code), 'SudokuPad'],
  ] as const
  for (const [source, format] of directSources) assertImported(await detectPuzzle(source), format)

  const requests: string[] = []
  const previewUrl = 'https://tinyurl.com/preview/deprecated/22rox8fx'
  const codeUrl = 'https://www.f-puzzles.com/?load=' + fixture.code
  mock.method(globalThis, 'fetch', async (input: string | URL | Request, options?: RequestInit) => {
    const url = String(input)
    requests.push(url)
    if (url === '/api/v1/import/f-puzzles/22rox8fx' || url === '/api/v1/import/sudokupad/75dcqbg1g9') {
      return worker.fetch(new Request(new URL(url, 'https://sudoku.example'), options), {}, {})
    }
    if (url === 'https://tinyurl.com/22rox8fx') {
      return new Response(null, { status: 302, headers: {
        Location: previewUrl, 'x-tinyurl-redirect-type': 'preview',
      } })
    }
    if (url === previewUrl) return new Response(
      `<noscript><meta http-equiv="refresh" content="0;url=${codeUrl}"></noscript>`,
      { headers: { 'Content-Type': 'text/html; charset=utf-8' } },
    )
    if (url === 'https://sudokupad.app/api/puzzle/75dcqbg1g9') return new Response('fpuz' + fixture.code)
    return new Response('Not found.', { status: 404 })
  })

  assertImported(await detectPuzzle(fixture.fPuzzlesSource), 'f-puzzles')
  assertImported(await detectPuzzle(fixture.sudokuPadSource), 'SudokuPad')
  assert.deepEqual(requests, [
    '/api/v1/import/f-puzzles/22rox8fx',
    'https://tinyurl.com/22rox8fx',
    previewUrl,
    '/api/v1/import/sudokupad/75dcqbg1g9',
    'https://sudokupad.app/api/puzzle/75dcqbg1g9',
  ])
})

test('rejects incomplete XV declarations and unsupported negative settings', async () => {
  const missingVRule = {
    ...fixture.puzzle,
    ruleset: fixture.puzzle.ruleset.replace('Cells connected by an V must sum to 5.\n', ''),
  }
  assert.notEqual(missingVRule.ruleset, fixture.puzzle.ruleset)
  await assert.rejects(detectPuzzle(JSON.stringify(missingVRule)), /rules that do not match its V\/X clues/)

  const missingAllGivenRule = {
    ...fixture.puzzle,
    ruleset: fixture.puzzle.ruleset.replace("All X's and V's are given.\n", ''),
  }
  assert.notEqual(missingAllGivenRule.ruleset, fixture.puzzle.ruleset)
  await assert.rejects(detectPuzzle(JSON.stringify(missingAllGivenRule)), /rules that do not match its V\/X clues/)

  const missingXvClues = { ...fixture.puzzle, xv: [] }
  await assert.rejects(detectPuzzle(JSON.stringify(missingXvClues)), /rules that do not match its V\/X clues/)

  const unsupportedNegative = { ...fixture.puzzle, negative: ['xv', 'antiknight'] }
  await assert.rejects(detectPuzzle(JSON.stringify(unsupportedNegative)), /unsupported negative rule settings/)
})
