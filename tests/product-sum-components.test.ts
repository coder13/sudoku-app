import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { after, before, test } from 'node:test'
import { createServer, type ViteDevServer } from 'vite'
import { readFileSync } from 'node:fs'
import { decodeSudokuPadPayload } from '../src/sudoku/sized-sudoku-pad.ts'
import { readSizedRuleSudokuPad } from '../src/sudoku/sized-rule-sudoku-pad.ts'

const code = readFileSync(new URL('./fixtures/sudokupad-split-pea-product-sum.scl', import.meta.url), 'utf8').trim()
let Board: (props: Record<string, unknown>) => ReturnType<typeof createElement>
let server: ViteDevServer

before(async () => {
  server = await createServer({ configFile: false, appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true, include: [] } })
  ;({ Board } = await server.ssrLoadModule('/src/components/Board.tsx'))
})
after(async () => { await server?.close() })

test('Product-Sum squares and Split Pea circles render with accessible cell descriptions', () => {
  const imported = readSizedRuleSudokuPad(decodeSudokuPadPayload(code) as Record<string, unknown>)
  assert.ok(imported.grid)
  assert.ok(imported.sizedRules)
  const html = renderToStaticMarkup(createElement(Board, {
    grid: imported.grid,
    givens: imported.givens,
    values: imported.givens,
    sizedRules: imported.sizedRules,
    showGuides: true,
  }))
  assert.equal([...html.matchAll(/data-product-sum="true"/g)].length, 7)
  assert.equal([...html.matchAll(/data-split-pea="true"/g)].length, 7)
  assert.equal([...html.matchAll(/data-product-sum-ends="true"/g)].length, 1)
  const squareEnds = html.match(/<g[^>]*data-product-sum-ends="true">([\s\S]*?)<\/g>/)?.[1] ?? ''
  assert.equal([...squareEnds.matchAll(/<rect\b/g)].length, 9)
  const circleEnds = html.match(/<g[^>]*data-split-pea-ends="true">([\s\S]*?)<\/g/)?.[1] ?? ''
  assert.equal([...circleEnds.matchAll(/<circle\b/g)].length, 9)
  assert.match(html, /Product-Sum line 1 square endpoint marker, other endpoint at row 6, column 2/)
  assert.match(html, /Product-Sum line 1 interior, digit contributes to the endpoint product/)
})
