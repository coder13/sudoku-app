import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import lzString from 'lz-string'
import worker from '../cloudflare/pages/_worker.js'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { fpDecompressedPuzzle } from '../src/sudoku/puzzle-import/f-puzzles.ts'
import { decodeSudokuCoachPayload } from '../src/sudoku/puzzle-import/sudoku-coach.ts'
import { coachCode } from './helpers/coach-code.ts'
import { assertVariantCompletion } from './helpers/variant-truth.ts'

const request = (path: string, options?: RequestInit) =>
  worker.fetch(new Request(`https://sudoku.example/api/v1/import/${path}`, options), {}, {})

test('the worker resolves published codes and metadata only from fixed provider URLs', async (context) => {
  const code = 'SCv4_y0a27b877Y778877Y778877Y778044Y33X44Y33X44Y330_R11I11I3R11I27I18I10R11I51I52R11I68I69R11I70I71R11I7I17R12I4I13I22I31I40I49I58I67I76R14I15I14P1R14I33I42P1R14I34I43P1R15I1I0P2R15I29I38P2R15I2I1P2R15I37I28P2R6I38I37P10R6I43I42P10R6I64I73P5R6I66I67P10R6I74I65P5R6I78I79P10R6I7I6P10_yyyyy0Ac80d0_0Ac80d0_0Ac80d0___y'
  const publication = {
    sudoku_id: '5NW', sudoku: code, name: 'Romeo and Juliet', author: 'Jan Feldmann',
    description: '', blocked: false, custom_constraints: false,
  }
  const responses = [
    new Response('<script>let mainInitData = []</script>'),
    Response.json(publication),
    new Response(' sclN4TEST+K= '),
  ]
  const fetcher = context.mock.method(globalThis, 'fetch', async () => responses.shift()!)
  assert.deepEqual(await (await request('sudoku-coach/5NW')).json(), {
    code, coach: { title: 'Romeo and Juliet', hasAuthorInstructions: false },
  })
  assert.deepEqual(await (await request('sudokupad/abcde12345')).json(), { code: 'sclN4TEST+K=' })
  assert.deepEqual(fetcher.mock.calls.map(call => call.arguments[0]), [
    'https://sudoku.coach/en/s/5NW', 'https://sudoku.coach/beapi/get-sudoku/5NW',
    'https://sudokupad.app/api/puzzle/abcde12345',
  ])
  assert.equal(fetcher.mock.calls[0].arguments[1]?.redirect, 'manual')
  assert.equal(fetcher.mock.calls[1].arguments[1]?.redirect, 'manual')
  assert.equal((await request('other/Ab12')).status, 404)
  assert.equal((await request('sudoku-coach/Ab12/extra')).status, 404)
  assert.equal((await request('sudokupad/Ab%2f12')).status, 404)
  assert.equal((await request('sudokupad/Ab12', { method: 'POST' })).status, 405)
  assert.equal(fetcher.mock.callCount(), 3)
})

test('published SudokuPad Gauntlet imports its compact legacy export', async ({ mock }) => {
  const code = readFileSync(new URL('./fixtures/sudokupad-gauntlet.scl', import.meta.url), 'utf8').trim()
  const compactSource = lzString.decompressFromBase64(code.slice(3))
  assert.ok(compactSource)
  const endpoint = 'https://sudokupad.app/api/puzzle/HjmmTp4M6t'
  const requests: string[] = []
  mock.method(globalThis, 'fetch', async (path: string, options?: RequestInit) => {
    requests.push(path)
    if (path === endpoint) return new Response(compactSource)
    if (path.startsWith('/api/v1/import/')) {
      return worker.fetch(new Request(new URL(path, 'https://sudoku.example'), options), {}, {})
    }
    return new Response('Not found.', { status: 404 })
  })

  const direct = await detectPuzzle(code)
  const linked = await detectPuzzle('https://sudokupad.app/HjmmTp4M6t')
  assert.equal(linked.format, 'SudokuPad')
  assert.equal(linked.title, 'Gauntlet')
  assert.equal(linked.sizedAuthor, 'James Sinclair')
  assert.equal(linked.authoredSolution, '374258196195463827286719534751382649642975318938641275517824963869137452423596781')
  assert.deepEqual(linked.variant?.puzzle, direct.variant?.puzzle)
  const puzzle = linked.variant?.puzzle
  assert.ok(puzzle)
  assert.deepEqual(puzzle.rules.filter(rule => rule.type === 'parity'), [
    { type: 'parity', parity: 'even', cells: [20] },
  ])
  assert.equal(puzzle.rules.filter(rule => rule.type === 'pill-arrow').length, 2)
  const cages = puzzle.rules.find(rule => rule.type === 'killer-cages')
  assert.ok(cages && cages.type === 'killer-cages')
  assert.equal(cages.cages.length, 8)
  assertVariantCompletion(puzzle, linked.authoredSolution!)
  assert.deepEqual(requests, ['/api/v1/import/sudokupad/HjmmTp4M6t', endpoint])
})

test('compact SudokuPad data uses ambiguous-line dispatch on 9×9 grids', async () => {
  const code = readFileSync(new URL('./fixtures/sudokupad-group-theory.scl', import.meta.url), 'utf8').trim()
  const compactSource = lzString.decompressFromBase64(code.slice(3))
  assert.ok(compactSource)

  const imported = await detectPuzzle(`sudokupad-data:${compactSource}`)
  assert.equal(imported.title, 'Photocopied Series #4: Group Theory')
  assert.equal(imported.authoredSolution, '548196372629734518137528649954281736813647295762953481275319864381462957496875123')
  const [ambiguous] = imported.variant?.puzzle.rules ?? []
  assert.ok(ambiguous && ambiguous.type === 'ambiguous-lines')
  assert.equal(ambiguous.lines.length, 8)
  assert.deepEqual(ambiguous.lines.filter(line => line.closed).map(line => line.cells), [
    [16, 17, 8, 7], [23, 33, 24],
  ])
})

test('F-Puzzles short IDs resolve only through a validated TinyURL redirect', async ({ mock }) => {
  const code = 'N4IgzglgXgpi+Bc/BO='
  const fetcher = mock.method(globalThis, 'fetch', async () =>
    new Response(null, { status: 302, headers: {
      Location: `https://www.f-puzzles.com/?load=${code}`,
    } }))
  const response = await request('f-puzzles/yxfutgzs')
  assert.deepEqual(await response.json(), { code })
  assert.equal(fetcher.mock.calls[0].arguments[0], 'https://tinyurl.com/yxfutgzs')
  assert.equal(fetcher.mock.calls[0].arguments[1]?.redirect, 'manual')
  assert.equal((await request('f-puzzles/bad/id')).status, 404)
  assert.equal((await request('f-puzzles/yxfutgzs', { method: 'POST' })).status, 405)
  assert.equal(fetcher.mock.callCount(), 1)

  fetcher.mock.mockImplementation(async () =>
    new Response(null, { status: 302, headers: { Location: 'https://attacker.example/?load=ABC' } }))
  assert.equal((await request('f-puzzles/yxfutgzs')).status, 502)
  fetcher.mock.mockImplementation(async () =>
    new Response(null, { status: 302, headers: { Location: 'https://www.f-puzzles.com/?load=%3Cscript%3E' } }))
  assert.equal((await request('f-puzzles/yxfutgzs')).status, 422)
})

test('F-Puzzles short IDs resolve TinyURL deprecated previews only to F-Puzzles exports', async ({ mock }) => {
  const code = 'N4IgzglgXgpi+Bc/BO='
  const shortUrl = 'https://tinyurl.com/yvquyxq9'
  const previewUrl = 'https://tinyurl.com/preview/deprecated/yvquyxq9'
  const destination = `https://www.f-puzzles.com/?load=${code}`
  const fetcher = mock.method(globalThis, 'fetch', async (url: string) => {
    if (url === shortUrl) return new Response(null, { status: 302, headers: {
      Location: previewUrl, 'x-tinyurl-redirect-type': 'preview',
    } })
    if (url === previewUrl) return new Response(
      `<noscript><meta http-equiv="refresh" content="0;url=${destination}"></noscript>`,
      { headers: { 'Content-Type': 'text/html; charset=utf-8' } })
    return new Response('Not found.', { status: 404 })
  })

  const response = await request('f-puzzles/yvquyxq9')
  assert.deepEqual(await response.json(), { code })
  assert.deepEqual(fetcher.mock.calls.map(call => call.arguments[0]), [shortUrl, previewUrl])
  assert.ok(fetcher.mock.calls.every(call => call.arguments[1]?.redirect === 'manual'))

  fetcher.mock.mockImplementation(async (url: string) => {
    if (url === shortUrl) return new Response(null, { status: 302, headers: {
      Location: previewUrl, 'x-tinyurl-redirect-type': 'preview',
    } })
    return new Response(
      '<noscript><meta http-equiv="refresh" content="0;url=https://attacker.example/?load=ABC"></noscript>',
      { headers: { 'Content-Type': 'text/html' } })
  })
  assert.equal((await request('f-puzzles/yvquyxq9')).status, 502)
})

test('standalone TinyURL links resolve only to supported puzzle sites', async ({ mock }) => {
  let target = 'https://sudokupad.app/dwa3x2ld09'
  const fetcher = mock.method(globalThis, 'fetch', async (_url: string, options?: RequestInit) =>
    new Response(null, { status: 302, headers: { Location: target } }))

  const path = 'short-link/tinyurl/group-theory'
  assert.deepEqual(await (await request(path)).json(), { url: target })
  assert.equal(fetcher.mock.calls[0].arguments[0], 'https://tinyurl.com/group-theory')
  assert.equal(fetcher.mock.calls[0].arguments[1]?.redirect, 'manual')
  assert.equal((await request('short-link/tinyurl/group-theory/extra')).status, 404)
  assert.equal((await request(path, { method: 'POST' })).status, 405)
  assert.equal(fetcher.mock.callCount(), 1)

  target = 'https://attacker.example/collect'
  assert.equal((await request('short-link/tinyurl/outside')).status, 502)
  assert.equal(fetcher.mock.callCount(), 2)
})

test('standalone Bitly links resolve only to supported puzzle sites', async ({ mock }) => {
  let target = 'https://sudokupad.app/dwa3x2ld09'
  const fetcher = mock.method(globalThis, 'fetch', async (_url: string, options?: RequestInit) =>
    new Response(null, { status: 302, headers: { Location: target } }))

  const path = 'short-link/bitly/3TBFcPM'
  assert.deepEqual(await (await request(path)).json(), { url: target })
  assert.equal(fetcher.mock.calls[0].arguments[0], 'https://bit.ly/3TBFcPM')
  assert.equal(fetcher.mock.calls[0].arguments[1]?.redirect, 'manual')
  assert.equal((await request('short-link/bitly/3TBFcPM/extra')).status, 404)
  assert.equal((await request(path, { method: 'POST' })).status, 405)
  assert.equal(fetcher.mock.callCount(), 1)

  target = 'https://attacker.example/collect'
  assert.equal((await request(path)).status, 502)
  assert.equal(fetcher.mock.callCount(), 2)
})

test('common short-link providers resolve only to supported puzzle sites', async ({ mock }) => {
  const providers = [
    ['bitly', 'https://bit.ly', 'abc123'],
    ['tco', 'https://t.co', 'abc123'],
    ['isgd', 'https://is.gd', 'abc123'],
    ['vgd', 'https://v.gd', 'abc123'],
    ['shorturlat', 'https://shorturl.at', 'abc123'],
    ['tinycc', 'https://tiny.cc', 'abc123'],
    ['cuttly', 'https://cutt.ly', 'abc123'],
    ['rebrandly', 'https://rebrand.ly', 'abc123'],
  ] as const
  const target = 'https://sudokupad.app/dwa3x2ld09'
  const fetcher = mock.method(globalThis, 'fetch', async () =>
    new Response(null, { status: 302, headers: { Location: target } }))

  for (const [shortener, origin, id] of providers) {
    const response = await request(`short-link/${shortener}/${id}`)
    assert.deepEqual(await response.json(), { url: target })
    const call = fetcher.mock.calls.at(-1)
    assert.equal(call?.arguments[0], `${origin}/${id}`)
    assert.equal(call?.arguments[1]?.redirect, 'manual')
  }
  assert.equal(fetcher.mock.callCount(), providers.length)
  assert.equal((await request('short-link/unknown/abc123')).status, 404)
  assert.equal((await request('short-link/bitly/abc123/extra')).status, 404)
  assert.equal((await request('short-link/bitly/bad%2Fid')).status, 404)
  assert.equal((await request('short-link/bitly/abc123', { method: 'POST' })).status, 405)
  assert.equal(fetcher.mock.callCount(), providers.length)

  fetcher.mock.mockImplementation(async () =>
    new Response(null, { status: 302, headers: { Location: 'https://attacker.example/collect' } }))
  assert.equal((await request('short-link/bitly/outside')).status, 502)
  assert.equal(fetcher.mock.callCount(), providers.length + 1)
})

test('common shortener links import a SudokuPad puzzle through the validated resolver', async ({ mock }) => {
  const groupTheoryCode = readFileSync(new URL('./fixtures/sudokupad-group-theory.scl', import.meta.url), 'utf8').trim()
  const requests: string[] = []
  const providers = [
    ['bit.ly', 'bitly'], ['t.co', 'tco'], ['is.gd', 'isgd'], ['v.gd', 'vgd'],
    ['shorturl.at', 'shorturlat'], ['tiny.cc', 'tinycc'], ['cutt.ly', 'cuttly'], ['rebrand.ly', 'rebrandly'],
  ] as const
  mock.method(globalThis, 'fetch', async (input: string | URL | Request, options?: RequestInit) => {
    const url = String(input)
    requests.push(url)
    if (providers.some(([host]) => url === `https://${host}/group-theory`)) {
      return new Response(null, { status: 302, headers: { Location: 'https://sudokupad.app/dwa3x2ld09' } })
    }
    if (url === 'https://sudokupad.app/api/puzzle/dwa3x2ld09') return new Response(groupTheoryCode)
    if (url.startsWith('/api/v1/import/')) {
      return worker.fetch(new Request(new URL(url, 'https://sudoku.example'), options), {}, {})
    }
    return new Response('Not found.', { status: 404 })
  })

  for (const [host, provider] of providers) {
    const imported = await detectPuzzle(`${host}/group-theory`)
    assert.equal(imported.format, 'SudokuPad')
    assert.equal(imported.title, 'Photocopied Series #4: Group Theory')
    assert.equal(imported.variant?.puzzle.rules[0]?.type, 'ambiguous-lines')
    assert.deepEqual(requests.slice(-4), [
      `/api/v1/import/short-link/${provider}/group-theory`,
      `https://${host}/group-theory`,
      '/api/v1/import/sudokupad/dwa3x2ld09',
      'https://sudokupad.app/api/puzzle/dwa3x2ld09',
    ])
  }
})


test('standalone TinyURL links import SudokuPad and Sudoku Coach puzzle URLs', async ({ mock }) => {
  const groupTheoryCode = readFileSync(new URL('./fixtures/sudokupad-group-theory.scl', import.meta.url), 'utf8').trim()
  const coach = JSON.parse(readFileSync(new URL('./fixtures/sudoku-coach-enigma-Ghje.json', import.meta.url), 'utf8'))
  const requests: string[] = []

  mock.method(globalThis, 'fetch', async (input: string | URL | Request, options?: RequestInit) => {
    const url = String(input)
    requests.push(url)
    if (url === 'https://tinyurl.com/group-theory' || url === 'https://bit.ly/group-theory') {
      return new Response(null, { status: 302, headers: { Location: 'https://sudokupad.app/dwa3x2ld09' } })
    }
    if (url === 'https://tinyurl.com/coach-enigma') {
      return new Response(null, { status: 302, headers: { Location: 'https://sudoku.coach/en/s/Ghje' } })
    }
    if (url === 'https://sudokupad.app/api/puzzle/dwa3x2ld09') return new Response(groupTheoryCode)
    if (url === 'https://sudoku.coach/en/s/Ghje') return new Response('<script>let mainInitData = []</script>')
    if (url === 'https://sudoku.coach/beapi/get-sudoku/Ghje') return Response.json(coach)
    if (url.startsWith('/api/v1/import/')) {
      return worker.fetch(new Request(new URL(url, 'https://sudoku.example'), options), {}, {})
    }
    return new Response('Not found.', { status: 404 })
  })

  const groupTheory = await detectPuzzle('tinyurl.com/group-theory')
  assert.equal(groupTheory.format, 'SudokuPad')
  assert.equal(groupTheory.title, 'Photocopied Series #4: Group Theory')
  assert.equal(groupTheory.variant?.puzzle.rules[0]?.type, 'ambiguous-lines')
  const bitlyPuzzle = await detectPuzzle('bit.ly/group-theory')
  assert.equal(bitlyPuzzle.format, 'SudokuPad')
  assert.equal(bitlyPuzzle.title, 'Photocopied Series #4: Group Theory')
  const coachPuzzle = await detectPuzzle('https://www.tinyurl.com/coach-enigma')
  assert.equal(coachPuzzle.format, 'Sudoku Coach')
  assert.equal(coachPuzzle.title, 'SUDOKU ENIGMA')

  assert.deepEqual(requests, [
    '/api/v1/import/short-link/tinyurl/group-theory',
    'https://tinyurl.com/group-theory',
    '/api/v1/import/sudokupad/dwa3x2ld09',
    'https://sudokupad.app/api/puzzle/dwa3x2ld09',
    '/api/v1/import/short-link/bitly/group-theory',
    'https://bit.ly/group-theory',
    '/api/v1/import/sudokupad/dwa3x2ld09',
    'https://sudokupad.app/api/puzzle/dwa3x2ld09',
    '/api/v1/import/short-link/tinyurl/coach-enigma',
    'https://tinyurl.com/coach-enigma',
    '/api/v1/import/sudoku-coach/Ghje',
    'https://sudoku.coach/en/s/Ghje',
    'https://sudoku.coach/beapi/get-sudoku/Ghje',
  ])
})

test('the published F-Puzzles ?id link imports its source export', async ({ mock }) => {
  const fixture = JSON.parse(readFileSync(new URL('./fixtures/f-puzzles-two-digit-arrows.json', import.meta.url), 'utf8'))
  const shortIdEndpoint = 'https://tinyurl.com/yxfutgzs'
  const codeUrl = `https://www.f-puzzles.com/?load=${fixture.code}`
  const fetcher = mock.method(globalThis, 'fetch', async (path: string, options?: RequestInit) => {
    if (path === '/api/v1/import/f-puzzles/yxfutgzs') {
      return worker.fetch(new Request(new URL(path, 'https://sudoku.example'), options), {}, {})
    }
    if (path === shortIdEndpoint) {
      return new Response(null, { status: 302, headers: { Location: codeUrl } })
    }
    return new Response('Not found.', { status: 404 })
  })

  const imported = await detectPuzzle(fixture.fPuzzlesSource)
  assert.equal(imported.format, 'f-puzzles')
  assert.equal(imported.givens.length, 81)
  assert.equal(imported.givens, '0'.repeat(62) + '3' + '0'.repeat(18))
  assert.equal(imported.variant?.puzzle.rules.length, 11)
  const requestedUrls = fetcher.mock.calls.map(call => call.arguments[0])
  assert.equal(requestedUrls.length, 2)
  assert.ok(requestedUrls.includes('/api/v1/import/f-puzzles/yxfutgzs'))
  assert.ok(requestedUrls.includes(shortIdEndpoint))
})

test('the published 6 × 6 F-Puzzles X-Sums link imports its source export', async ({ mock }) => {
  const fixture = JSON.parse(readFileSync(new URL('./fixtures/f-puzzles-six-by-six-xsums.json', import.meta.url), 'utf8'))
  const shortIdEndpoint = 'https://tinyurl.com/yftuc9m7'
  const codeUrl = `https://www.f-puzzles.com/?load=${fixture.code}`
  const fetcher = mock.method(globalThis, 'fetch', async (path: string, options?: RequestInit) => {
    if (path === '/api/v1/import/f-puzzles/yftuc9m7') {
      return worker.fetch(new Request(new URL(path, 'https://sudoku.example'), options), {}, {})
    }
    if (path === shortIdEndpoint) {
      return new Response(null, { status: 302, headers: { Location: codeUrl } })
    }
    return new Response('Not found.', { status: 404 })
  })

  const imported = await detectPuzzle(fixture.fPuzzlesSource)
  assert.equal(imported.format, 'f-puzzles')
  assert.deepEqual(imported.grid, { size: 6, boxRows: 2, boxColumns: 3 })
  assert.equal(imported.sizedRules?.length, 6)
  assert.equal(imported.title, fixture.title)
  assert.deepEqual(fetcher.mock.calls.map(call => call.arguments[0]), [
    shortIdEndpoint, '/api/v1/import/f-puzzles/yftuc9m7',
  ])
})

test('the published SudokuPad 9 × 9 X-Sums link imports its F-Puzzles export', async ({ mock }) => {
  const fixture = JSON.parse(readFileSync(new URL('./fixtures/f-puzzles-nine-by-nine-xsums.json', import.meta.url), 'utf8'))
  const endpoint = 'https://sudokupad.app/api/puzzle/84msmls60h'
  const requests: string[] = []
  mock.method(globalThis, 'fetch', async (path: string, options?: RequestInit) => {
    requests.push(path)
    if (path === endpoint) return new Response(fixture.sudokuPadCode)
    if (path.startsWith('/api/v1/import/')) {
      return worker.fetch(new Request(new URL(path, 'https://sudoku.example'), options), {}, {})
    }
    return new Response('Not found.', { status: 404 })
  })

  const linked = await detectPuzzle(fixture.sudokuPadSource)
  assert.equal(linked.format, 'SudokuPad')
  assert.equal(linked.title, fixture.title)
  assert.equal(linked.authoredSolution, fixture.puzzle.solution.join(''))
  assert.equal(linked.variant?.puzzle.rules.length, 12)
  assert.deepEqual(requests, ['/api/v1/import/sudokupad/84msmls60h', endpoint])
})

test('published Simultaneous Sudoku keeps linked Region Sum paths and mixed clues', async ({ mock }) => {
  const code = readFileSync(new URL('./fixtures/sudokupad-simultaneous.fpuz', import.meta.url), 'utf8').trim()
  const endpoint = 'https://sudokupad.app/api/puzzle/mg4y48dr7j'
  const requests: string[] = []
  mock.method(globalThis, 'fetch', async (input: string | URL | Request, options?: RequestInit) => {
    const url = String(input)
    requests.push(url)
    if (url === endpoint) return new Response(code)
    if (url.startsWith('/api/v1/import/')) {
      return worker.fetch(new Request(new URL(url, 'https://sudoku.example'), options), {}, {})
    }
    return new Response('Not found.', { status: 404 })
  })

  const direct = await detectPuzzle(code)
  const linked = await detectPuzzle('https://sudokupad.app/mg4y48dr7j')
  assert.equal(direct.format, 'f-puzzles')
  assert.equal(linked.format, 'SudokuPad')
  assert.equal(linked.title, 'Simultaneous Sudoku')
  assert.equal(linked.sizedAuthor, 'ivansingo')
  assert.equal(linked.givens, '0'.repeat(81))
  assert.equal(linked.authoredSolution, undefined)
  assert.deepEqual(linked.variant, direct.variant)

  const rules = linked.variant?.puzzle.rules ?? []
  assert.deepEqual(rules.filter(rule => rule.type === 'region-sum'), [
    { type: 'region-sum', cells: [16, 24, 33, 41, 50, 51, 52] },
    { type: 'region-sum', cells: [38, 29, 21, 12, 2] },
    { type: 'region-sum', cells: [56, 65, 74, 75, 76, 77] },
    { type: 'region-sum', cells: [52, 61, 62] },
  ])
  assert.deepEqual(rules.filter(rule => rule.type === 'arrow'), [
    { type: 'arrow', circle: 34, cells: [26] },
    { type: 'arrow', circle: 34, cells: [43, 42] },
    { type: 'arrow', circle: 28, cells: [20] },
    { type: 'arrow', circle: 28, cells: [37, 47] },
    { type: 'arrow', circle: 49, cells: [57, 66] },
    { type: 'arrow', circle: 49, cells: [59, 68] },
    { type: 'arrow', circle: 49, cells: [58, 67] },
  ])
  assert.deepEqual(rules.find(rule => rule.type === 'killer-cages'), {
    type: 'killer-cages',
    cages: [
      { cells: [35, 44, 53], sum: 19 },
      { cells: [27, 36], sum: 13 },
      { cells: [45, 46], sum: 12 },
      { cells: [0, 9, 10], sum: 15 },
    ],
  })
  assert.deepEqual(rules.find(rule => rule.type === 'kropki'), {
    type: 'kropki',
    consecutive: { pairs: [[17, 26], [26, 25], [1, 2], [11, 2]] },
  })
  assert.deepEqual(rules.find(rule => rule.type === 'xv'), {
    type: 'xv',
    ten: { pairs: [[15, 6], [7, 8], [19, 18]] },
  })
  assert.deepEqual(requests, [
    '/api/v1/import/sudokupad/mg4y48dr7j',
    endpoint,
  ])

  const decoded = fpDecompressedPuzzle(code.replace(/^fpuz/i, ''))
  assert.ok(decoded)
  const source = JSON.parse(decoded) as Record<string, unknown>
  const ruleset = source.ruleset as string
  await assert.rejects(detectPuzzle(JSON.stringify({
    ...source,
    ruleset: ruleset.replace(/- Region Sum:[^\n]*/, ''),
  })), /Region Sum lines that do not match its ruleset/)
})

test('published SudokuPad paths keep the author namespace and decode a percent-encoded export once', async ({ mock }) => {
  const fetcher = mock.method(globalThis, 'fetch', async () => new Response('fpuzN4A%2FB%2BC%3D'))
  const result = await request('sudokupad/author-name/first-puzzle')
  assert.deepEqual(await result.json(), { code: 'fpuzN4A/B+C=' })
  assert.equal(fetcher.mock.calls[0].arguments[0], 'https://sudokupad.app/api/puzzle/author-name/first-puzzle')
  for (const path of ['a/b/c', 'a//b', 'a%2Fb', 'a/%2Fb']) {
    assert.equal((await request('sudokupad/' + path)).status, 404)
  }
  assert.equal(fetcher.mock.callCount(), 1)
  fetcher.mock.mockImplementation(async () => new Response('fpuzN4A%ZZ'))
  assert.equal((await request('sudokupad/author-name/first-puzzle')).status, 422)
})

test('SudokuPad endless IDs resolve through its CORS-enabled legacy export endpoint', async ({ mock }) => {
  const fetcher = mock.method(globalThis, 'fetch', async () => new Response('sclN4Export+'))
  const response = await request('sudokupad/endless/p8eox828os')
  assert.deepEqual(await response.json(), { code: 'sclN4Export+' })
  assert.equal(fetcher.mock.calls[0].arguments[0], 'https://sudokupad.svencodes.com/ctclegacy/p8eox828os')
})

test('published 6×6 SudokuPad Blizzard preserves its Killer cages, palindrome lines, and solution', async ({ mock }) => {
  const code = readFileSync(new URL('./fixtures/sudokupad-blizzard.scl', import.meta.url), 'utf8').trim()
  const endpoint = 'https://sudokupad.app/api/puzzle/b1ow3wrqvu'
  mock.method(globalThis, 'fetch', (path: string, options?: RequestInit) => {
    if (path === endpoint) return Promise.resolve(new Response(code))
    if (typeof path === 'string' && path.startsWith('/api/v1/import/')) {
      return worker.fetch(new Request(new URL(path, 'https://sudoku.example'), options), {}, {})
    }
    return Promise.resolve(new Response('Not found.', { status: 404 }))
  })

  const direct = await detectPuzzle(code)
  const linked = await detectPuzzle('https://sudokupad.app/b1ow3wrqvu')
  const expectedRules = [{ type: 'killer-cages', cages: [
    { cells: [0, 6], sum: 6 }, { cells: [5, 11, 17], sum: 10 },
    { cells: [30, 31, 32], sum: 8 }, { cells: [29, 35], sum: 9 },
  ] }]
  const expectedPalindromes = [
    [32, 25, 18, 13, 8, 9, 15], [14, 21, 16, 10, 3, 2, 1],
    [20, 27, 22, 17], [33, 28, 23], [7, 12],
  ]
  for (const imported of [direct, linked]) {
    assert.equal(imported.format, 'SudokuPad')
    assert.equal(imported.title, 'Blizzard')
    assert.equal(imported.givens, '0'.repeat(36))
    assert.deepEqual(imported.grid, { size: 6, boxRows: 2, boxColumns: 3 })
    assert.deepEqual(imported.sizedRules.filter(rule => rule.type !== 'palindrome' &&
      !(rule.type === 'constraint-alternatives' && rule.family === 'diagonal-palindrome')), expectedRules)
    const palindromes = imported.sizedRules.flatMap(rule => rule.type === 'constraint-alternatives' && rule.family === 'diagonal-palindrome'
      ? (rule.displayRules ?? []).flatMap(display => display.type === 'palindrome' ? [display.cells] : [])
      : rule.type === 'palindrome' ? [rule.cells] : [])
    assert.deepEqual(palindromes, expectedPalindromes)
    for (const rule of imported.sizedRules) {
      if (rule.type !== 'constraint-alternatives' || rule.family !== 'diagonal-palindrome') continue
      const path = rule.displayRules?.find(display => display.type === 'palindrome')
      assert.ok(path && path.type === 'palindrome')
      assert.deepEqual(rule.choices, [[{ type: 'clone', groups: Array.from(
        { length: Math.floor(path.cells.length / 2) }, (_, index) =>
          [path.cells[index]!, path.cells[path.cells.length - index - 1]!]) }]])
    }
    assert.equal(imported.authoredSolution, '546321123564264135315642652413431256')
    assert.equal(imported.authoredSolutionOnly, true)
  }
  assert.deepEqual(linked, direct)
})

test('SudokuPad compact legacy data uses the same 6×6 rule dispatch as encoded exports', async () => {
  const code = readFileSync(new URL('./fixtures/sudokupad-blizzard.scl', import.meta.url), 'utf8').trim()
  const compactSource = lzString.decompressFromBase64(code.slice(3))
  assert.ok(compactSource)

  const direct = await detectPuzzle(code)
  const compact = await detectPuzzle(`sudokupad-data:${compactSource}`)
  assert.deepEqual(compact, direct)
})

test('the Pages worker does not follow a redirect from a published provider', async ({ mock }) => {
  const fetcher = mock.method(globalThis, 'fetch', async () =>
    new Response(null, { status: 302, headers: { Location: 'https://another.example/puzzle' } }))
  assert.equal((await request('sudokupad/Ab12')).status, 502)
  assert.equal(fetcher.mock.callCount(), 1)
})

test('Coach collection imports resolve only listed IDs under the complete collection path', async ({ mock }) => {
  const path = 'sudoku-coach/collections/halloween-2024'
  const index = 'https://sudoku.coach/beapi/get-collection-hierarchy'
  const upstream = 'https://sudoku.coach/beapi/get-sudoku/675G'
  const code = 'SCv7_32_102aa'
  let publication: object = {
    sudoku_id: '675G', sudoku: code, name: 'Pumpkin 2024', published: false,
    blocked: false, custom_constraints: false, description: '',
  }
  const completePublication = publication
  let hierarchy: object = { id: 'collections', groups: [{ items: [
    { id: 'halloween-2024', groups: [{ items: ['675G'] }] },
    { id: 'daily', groups: [{ items: [{ id: '01', groups: [{ items: ['675G'] }] }] }] },
  ] }] }
  const fetcher = mock.method(globalThis, 'fetch', async (url: string) => {
    assert.ok(url === index || url === upstream)
    return Response.json(url === index ? { hierarchy } : publication)
  })
  for (const unsafe of ['halloween-2024/675G/extra', 'halloween-2024/675G%2F675G', '%2Fhalloween-2024/675G']) {
    assert.equal((await request('sudoku-coach/collections/' + unsafe)).status, 404)
  }
  assert.equal((await request(path + '/675G', { method: 'POST' })).status, 405)
  assert.equal(fetcher.mock.callCount(), 0)
  for (const wrong of [path + '/Unlisted', 'sudoku-coach/collections/other/675G', 'sudoku-coach/collections/daily/675G']) {
    assert.equal((await request(wrong)).status, 404)
  }
  assert.deepEqual(fetcher.mock.calls.map(call => call.arguments[0]), [index, index, index])
  const accepted = { code, coach: { title: 'Pumpkin 2024', hasAuthorInstructions: false } }
  assert.deepEqual(await (await request(path + '/675G')).json(), accepted)
  assert.deepEqual(await (await request('sudoku-coach/collections/daily/01/675G')).json(), accepted)
  publication = { ...completePublication, blocked: true }
  assert.equal((await request(path + '/675G')).status, 404)
  publication = { ...completePublication, sudoku_id: 'Other' }
  assert.equal((await request(path + '/675G')).status, 502)
  publication = { ...completePublication, sudoku: code + '!' }
  assert.equal((await request(path + '/675G')).status, 422)
  publication = { ...completePublication, sudoku: '0'.repeat(81) }
  assert.equal((await request(path + '/675G')).status, 200)
  hierarchy = {}
  assert.equal((await request(path + '/675G')).status, 502)
})

test('plain published Coach grids are read only from the matching publication and still check instructions', async ({ mock }) => {
  const source = JSON.parse(readFileSync(new URL('./fixtures/coach-plain-grid.json', import.meta.url), 'utf8'))
  const url = 'https://sudoku.coach/en/s/' + source.sudoku_id
  const apiUrl = 'https://sudoku.coach/beapi/get-sudoku/' + source.sudoku_id
  const page = (specificSudoku: object) => '<script>let mainInitData = ' + JSON.stringify({ specificSudoku }) + '</script>'
  let html = page(source)
  mock.method(globalThis, 'fetch', (path: string, options?: RequestInit) => {
    if (path === url) return Promise.resolve(new Response(html))
    if (path === apiUrl) return Promise.resolve(Response.json({}))
    return worker.fetch(new Request(new URL(path, 'https://sudoku.example'), options), {}, {})
  })
  assert.deepEqual(await detectPuzzle(url), { givens: source.sudoku, format: 'Sudoku Coach', title: source.name })
  for (const change of [
    { sudoku_id: 'Different' }, { blocked: true }, { description: null }, { sudoku: undefined },
    { sudoku: [source.sudoku] }, { sudoku: source.sudoku.slice(1) },
  ]) {
    html = page({ ...source, ...change }) + `<div>${source.sudoku}</div>`
    await assert.rejects(detectPuzzle(url), /use Copy → Puzzle/)
  }
  for (const change of [{ description: 'Both main diagonals are extra houses.' }, { custom_constraints: true }]) {
    html = page({ ...source, ...change })
    await assert.rejects(detectPuzzle(url), /author instructions/)
  }
})

test('Ghje imports its overlapping 3×3 houses from the published Coach link and raw code', async ({ mock }) => {
  const source = JSON.parse(readFileSync(new URL('./fixtures/sudoku-coach-enigma-Ghje.json', import.meta.url), 'utf8')) as {
    sudoku_id: string; sudoku: string; name: string; description: string; solution: string
  }
  const url = `https://sudoku.coach/en/s/${source.sudoku_id}`
  const endpoint = `https://sudoku.coach/beapi/get-sudoku/${source.sudoku_id}`
  let description = source.description
  const publication = () => ({
    sudoku_id: source.sudoku_id, sudoku: source.sudoku, name: source.name,
    blocked: false, custom_constraints: false, description,
  })
  const page = () => '<script>let mainInitData = ' + JSON.stringify({ specificSudoku: publication() }) + '</script>'
  const fetcher = mock.method(globalThis, 'fetch', (path: string, options?: RequestInit) => {
    if (path === url) return Promise.resolve(new Response(page()))
    if (path === endpoint) return Promise.resolve(Response.json(publication()))
    if (typeof path === 'string' && path.startsWith('/api/v1/import/')) {
      return worker.fetch(new Request(new URL(path, 'https://sudoku.example'), options), {}, {})
    }
    return Promise.resolve(new Response('Not found.', { status: 404 }))
  })

  const metadata = await (await request('sudoku-coach/Ghje')).json()
  assert.deepEqual(metadata, { code: source.sudoku, coach: {
    hasAuthorInstructions: true, authoredRule: 'boxless-extra-houses', title: source.name,
  } })
  const linked = await detectPuzzle(url)
  const raw = await detectPuzzle(source.sudoku)
  assert.equal(linked.format, 'Sudoku Coach')
  assert.equal(linked.title, source.name)
  assert.deepEqual(linked.variant?.puzzle, raw.variant?.puzzle)
  const puzzle = linked.variant?.puzzle
  assert.ok(puzzle)
  assert.deepEqual(puzzle.regions, { type: 'partial', regions: [] })
  const houses = puzzle.rules?.filter(rule => rule.type === 'extra-house') ?? []
  assert.equal(houses.length, 17)
  assert.ok(houses.every(rule => rule.type === 'extra-house' && rule.cells.length === 9 &&
    new Set(rule.cells).size === 9))
  assertVariantCompletion(puzzle, source.solution)

  description += '\nEvery row follows another hidden rule.'
  const changedMetadata = await (await request('sudoku-coach/Ghje')).json()
  assert.deepEqual(changedMetadata.coach, { hasAuthorInstructions: true, title: source.name })
  await assert.rejects(detectPuzzle(url), /author instructions/)

  const malformed = structuredClone(await decodeSudokuCoachPayload(source.sudoku)) as {
    gridSize: number; regions: unknown[]; givenDigits: string
    givenConstraints: { type: string; settings: Record<string, unknown>; segments: { cells: number[]; parameters: Record<string, unknown> }[] }[]
  }
  malformed.givenConstraints.pop()
  const invalidCode = coachCode(malformed)
  fetcher.mock.mockImplementation(async (path: string) => path === '/api/v1/import/sudoku-coach/Ghje'
    ? Response.json({ code: invalidCode, coach: {
      hasAuthorInstructions: true, authoredRule: 'boxless-extra-houses', title: source.name,
    } })
    : new Response('Not found.', { status: 404 }))
  await assert.rejects(detectPuzzle(url), /does not match its published extra houses/)
})

test('#381 imports the published 6×6 Coach Nonogram from code and short link', async ({ mock }) => {
  const source = JSON.parse(readFileSync(new URL('./fixtures/sized-coach-nonogram.json', import.meta.url), 'utf8')) as {
    sudoku_id: string; sudoku: string; name: string; description: string; solution: string; givenDigits?: string
  }
  const url = `https://sudoku.coach/en/s/${source.sudoku_id}`
  let description = source.description
  const page = () => '<script>let mainInitData = ' + JSON.stringify({ specificSudoku: {
    sudoku_id: source.sudoku_id, sudoku: source.sudoku, name: source.name, blocked: false,
    custom_constraints: true, description,
  } }) + '</script>'
  mock.method(globalThis, 'fetch', (path: string, options?: RequestInit) => {
    if (path === url) return Promise.resolve(new Response(page()))
    if (typeof path === 'string' && path.startsWith('/api/v1/import/')) {
      return worker.fetch(new Request(new URL(path, 'https://sudoku.example'), options), {}, {})
    }
    return Promise.resolve(new Response('Not found.', { status: 404 }))
  })

  const metadata = await (await request('sudoku-coach/8kgS')).json()
  assert.deepEqual(metadata, { code: source.sudoku, coach: {
    hasAuthorInstructions: true, authoredRule: 'sized-nonogram', title: source.name,
  } })
  const imported = await detectPuzzle(url)
  assert.equal(imported.title, source.name)
  assert.deepEqual(imported.grid, { size: 6, noRegions: true })
  assert.equal(imported.givens?.length, 36)
  assert.equal(imported.sizedRules?.filter(rule => rule.type === 'nonogram').length, 12)
  assert.equal(imported.sizedRules?.filter(rule => rule.type === 'renban').length, 7)
  assert.ok(imported.sizedRules?.some(rule => rule.type === 'xv'))
  assert.ok(!imported.sizedRules?.some(rule => rule.type === 'little-killer'))
  assert.ok(imported.grid && imported.sizedRules)
  const copiedCode = await detectPuzzle(source.sudoku)
  assert.deepEqual(copiedCode.grid, imported.grid)
  assert.deepEqual(copiedCode.sizedRules, imported.sizedRules)
  const altered = structuredClone(await decodeSudokuCoachPayload(source.sudoku)) as {
    givenConstraints: { type: string; segments: { parameters: Record<string, unknown> }[] }[]
  }
  altered.givenConstraints.find(layer => layer.type === 'cosmeticText')!.segments[0]!.parameters.text = '9'
  await assert.rejects(detectPuzzle(coachCode({ gridSize: 6, ...altered })))
  description += '\nThe rows also obey another rule.'
  const alteredMetadata = await (await request('sudoku-coach/8kgS')).json()
  assert.deepEqual(alteredMetadata.coach, { hasAuthorInstructions: true, title: source.name })
  await assert.rejects(detectPuzzle(url), /author instructions/)
})

test('GEnq imports its encoded 6×6 rules when the exact note only sets a solve-time challenge', async ({ mock }) => {
  const source = JSON.parse(readFileSync(new URL('./fixtures/sudoku-coach-6x6-thermo.json', import.meta.url), 'utf8')) as {
    sudoku_id: string; sudoku: string; name: string; description: string; reportedSolution: string
  }
  const url = `https://sudoku.coach/en/s/${source.sudoku_id}`
  const endpoint = `https://sudoku.coach/beapi/get-sudoku/${source.sudoku_id}`
  let description = source.description
  const publication = () => ({ sudoku_id: source.sudoku_id, sudoku: source.sudoku, name: source.name,
    blocked: false, custom_constraints: false, description })
  const page = () => '<script>let mainInitData = ' + JSON.stringify({ specificSudoku: publication() }) + '</script>'
  mock.method(globalThis, 'fetch', (path: string, options?: RequestInit) => {
    if (path === url) return Promise.resolve(new Response(page()))
    if (path === endpoint) return Promise.resolve(Response.json(publication()))
    if (typeof path === 'string' && path.startsWith('/api/v1/import/')) {
      return worker.fetch(new Request(new URL(path, 'https://sudoku.example'), options), {}, {})
    }
    return Promise.resolve(new Response('Not found.', { status: 404 }))
  })

  const metadata = await (await request('sudoku-coach/GEnq')).json()
  assert.deepEqual(metadata, { code: source.sudoku, coach: {
    hasAuthorInstructions: false, title: source.name,
  } })
  const imported = await detectPuzzle(url)
  assert.equal(imported.title, source.name)
  assert.deepEqual(imported.grid, { size: 6, boxRows: 2, boxColumns: 3 })
  assert.equal(imported.givens, '000000000000000006400000000000010000')
  assert.deepEqual(imported.sizedRules, [
    { type: 'diagonal', diagonal: 'main' },
    { type: 'parity', cells: [25, 10], parity: 'even' },
    { type: 'thermometer', cells: [12, 6, 0, 1] },
    { type: 'thermometer', cells: [23, 29, 35, 34] },
  ])
  assert.equal(source.reportedSolution.length, 24)

  description += '\nPalindrome lines apply.'
  const changedMetadata = await (await request('sudoku-coach/GEnq')).json()
  assert.equal(changedMetadata.coach.hasAuthorInstructions, true)
  await assert.rejects(detectPuzzle(url), /author instructions/)
})

test('GJBz imports its encoded 6×6 rules when the exact note describes its difficulty', async ({ mock }) => {
  const fixture = JSON.parse(readFileSync(new URL('./fixtures/little-killer-between-GJBz.json', import.meta.url), 'utf8')) as {
    source: string
    metadata: {
      sudoku_id: string; sudoku: string; solution: string; name: string; description: string
      blocked: boolean; custom_constraints: boolean
    }
  }
  const { source, metadata: published } = fixture
  let description = published.description
  const publication = () => ({ ...published, description })
  const page = () => '<script>let mainInitData = ' + JSON.stringify({ specificSudoku: publication() }) + '</script>'
  mock.method(globalThis, 'fetch', (path: string, options?: RequestInit) => {
    if (path === source) return Promise.resolve(new Response(page()))
    if (typeof path === 'string' && path.startsWith('/api/v1/import/')) {
      return worker.fetch(new Request(new URL(path, 'https://sudoku.example'), options), {}, {})
    }
    return Promise.resolve(new Response('Not found.', { status: 404 }))
  })

  const response = await request('sudoku-coach/GJBz')
  assert.deepEqual(await response.json(), { code: published.sudoku, coach: {
    hasAuthorInstructions: false, solution: published.solution, title: published.name,
  } })
  const linked = await detectPuzzle(source)
  const copiedCode = await detectPuzzle(published.sudoku)
  assert.equal(linked.format, 'Sudoku Coach')
  assert.equal(linked.title, published.name)
  assert.deepEqual(linked.grid, { size: 6, boxRows: 2, boxColumns: 3 })
  assert.deepEqual(linked.sizedRules, copiedCode.sizedRules)
  assert.equal(linked.sizedRules?.length, 5)

  description += '\nThe puzzle also follows another rule.'
  assert.deepEqual((await (await request('sudoku-coach/GJBz')).json()).coach, {
    hasAuthorInstructions: true, solution: published.solution, title: published.name,
  })
  await assert.rejects(detectPuzzle(source), /author instructions/)
})

test('9ZMr imports the published Modular Curtain and its exact Difference markers', async ({ mock }) => {
  const { examples } = JSON.parse(readFileSync(new URL('./fixtures/modular-coach.json', import.meta.url), 'utf8')) as {
    examples: { url: string; title: string; description: string; code: string; solution: string }[]
  }
  const source = examples.find(example => example.url.endsWith('/9ZMr'))
  assert.ok(source)
  const page = '<script>let mainInitData = ' + JSON.stringify({ specificSudoku: {
    sudoku_id: '9ZMr', sudoku: source.code, name: source.title, blocked: false,
    custom_constraints: false, description: source.description,
  } }) + '</script>'
  const fetcher = mock.method(globalThis, 'fetch', (path: string, options?: RequestInit) => {
    if (path === source.url) return Promise.resolve(new Response(page))
    if (typeof path === 'string' && path.startsWith('/api/v1/import/')) {
      return worker.fetch(new Request(new URL(path, 'https://sudoku.example'), options), {}, {})
    }
    return Promise.resolve(new Response('Not found.', { status: 404 }))
  })

  const linked = await detectPuzzle(source.url)
  const copiedCode = await detectPuzzle(source.code)
  assert.equal(linked.format, 'Sudoku Coach')
  assert.equal(linked.title, source.title)
  assert.deepEqual(linked.variant?.puzzle, copiedCode.variant?.puzzle)
  assert.ok(linked.variant?.puzzle)
  const puzzle = linked.variant.puzzle
  const differenceMarks = (puzzle.rules ?? []).flatMap(rule =>
    rule.type === 'labeled-dots' && rule.relation === 'difference' ? rule.marks : [])
  assert.equal(differenceMarks.length, 36)
  assert.ok(differenceMarks.every(mark => mark.value === 3))
  assert.ok(puzzle.rules?.some(rule => rule.type === 'modular'))
  assertVariantCompletion(puzzle, source.solution)
  const requested = fetcher.mock.calls.map(call => call.arguments[0])
  assert.equal(requested.length, 2)
  assert.ok(requested.includes('/api/v1/import/sudoku-coach/9ZMr'))
  assert.ok(requested.includes(source.url))
})

test('GYTv imports the published Modular Colouring source with every encoded rule', async ({ mock }) => {
  const { examples } = JSON.parse(readFileSync(new URL('./fixtures/modular-coach.json', import.meta.url), 'utf8')) as {
    examples: { url: string; title: string; description: string; code: string; solution: string }[]
  }
  const source = examples.find(example => example.url.endsWith('/GYTv'))
  assert.ok(source)
  const page = '<script>let mainInitData = ' + JSON.stringify({ specificSudoku: {
    sudoku_id: 'GYTv', sudoku: source.code, name: source.title, blocked: false,
    custom_constraints: false, description: source.description,
  } }) + '</script>'
  const fetcher = mock.method(globalThis, 'fetch', (path: string, options?: RequestInit) => {
    if (path === source.url) return Promise.resolve(new Response(page))
    if (typeof path === 'string' && path.startsWith('/api/v1/import/')) {
      return worker.fetch(new Request(new URL(path, 'https://sudoku.example'), options), {}, {})
    }
    return Promise.resolve(new Response('Not found.', { status: 404 }))
  })

  const linked = await detectPuzzle(source.url)
  const copiedCode = await detectPuzzle(source.code)
  assert.equal(linked.format, 'Sudoku Coach')
  assert.equal(linked.title, source.title)
  assert.deepEqual(linked.variant?.puzzle, copiedCode.variant?.puzzle)
  assert.ok(linked.variant?.puzzle)
  const puzzle = linked.variant.puzzle
  const inventory = (puzzle.rules ?? []).reduce<Record<string, number>>((counts, rule) => {
    counts[rule.type] = (counts[rule.type] ?? 0) + 1
    return counts
  }, {})
  assert.deepEqual(inventory, {
    modular: 6, 'consecutive-run': 8, 'labeled-dots': 1, 'adjacent-total': 1,
  })
  const differenceMarks = (puzzle.rules ?? []).flatMap(rule =>
    rule.type === 'labeled-dots' && rule.relation === 'difference' ? rule.marks : [])
  assert.equal(differenceMarks.length, 7)
  assert.ok(differenceMarks.every(mark => mark.value === 3))
  assert.deepEqual((puzzle.rules ?? []).flatMap(rule => rule.type === 'adjacent-total' ? [rule.sum] : []), [11])
  assertVariantCompletion(puzzle, source.solution)
  const requested = fetcher.mock.calls.map(call => call.arguments[0])
  assert.equal(requested.length, 2)
  assert.ok(requested.includes('/api/v1/import/sudoku-coach/GYTv'))
  assert.ok(requested.includes(source.url))
})

test('#382 imports the published 7×7 Coach Skyscrapers clues from code and short link', async ({ mock }) => {
  const source = JSON.parse(readFileSync(new URL('./fixtures/skyscrapers-coach-9W3o.json', import.meta.url), 'utf8')) as {
    metadata: { sudoku_id: string; sudoku: string; name: string; description: string; solution: string }
  }
  const url = `https://sudoku.coach/en/s/${source.metadata.sudoku_id}`
  let description = source.metadata.description
  const page = () => '<script>let mainInitData = ' + JSON.stringify({ specificSudoku: {
    sudoku_id: source.metadata.sudoku_id, sudoku: source.metadata.sudoku, name: source.metadata.name, blocked: false,
    custom_constraints: true, description,
  } }) + '</script>'
  mock.method(globalThis, 'fetch', (path: string, options?: RequestInit) => {
    if (path === url) return Promise.resolve(new Response(page()))
    if (typeof path === 'string' && path.startsWith('/api/v1/import/')) {
      return worker.fetch(new Request(new URL(path, 'https://sudoku.example'), options), {}, {})
    }
    return Promise.resolve(new Response('Not found.', { status: 404 }))
  })

  const metadata = await (await request('sudoku-coach/9W3o')).json()
  assert.deepEqual(metadata, { code: source.metadata.sudoku, coach: {
    hasAuthorInstructions: true, authoredRule: 'sized-skyscrapers', title: source.metadata.name,
  } })
  const imported = await detectPuzzle(url)
  assert.equal(imported.title, source.metadata.name)
  assert.deepEqual(imported.grid, { size: 7, noRegions: true })
  assert.equal(imported.givens?.length, 49)
  assert.equal(imported.sizedRules?.filter(rule => rule.type === 'skyscrapers').length, 12)
  assert.deepEqual(imported.sizedRules?.filter(rule => rule.type === 'skyscrapers').map(rule =>
    rule.type === 'skyscrapers' ? [rule.direction, rule.index, rule.count] : []), [
    ['north', 3, 3], ['north', 5, 2], ['east', 4, 4], ['west', 2, 5], ['north', 4, 2],
    ['east', 1, 3], ['east', 2, 3], ['east', 6, 5], ['south', 5, 4], ['south', 0, 4],
    ['west', 5, 5], ['west', 0, 3],
  ])
  const copiedCode = await detectPuzzle(source.metadata.sudoku)
  assert.deepEqual(copiedCode.grid, imported.grid)
  assert.deepEqual(copiedCode.sizedRules, imported.sizedRules)
  description += '\nA decorative label was changed.'
  await assert.rejects(detectPuzzle(url), /author instructions/)
})

test('collection exports cannot drop author instructions from sized grids', async ({ mock }) => {
  const base = 'https://sudoku.coach'
  const id = 'Mini'
  const code = coachCode({ gridSize: 4, givenDigits: '0234341221434321' })
  const puzzle = { sudoku_id: id, sudoku: code, name: 'Four-cell boxes', blocked: false, custom_constraints: false, description: '' }
  let description = ''
  mock.method(globalThis, 'fetch', (path: string, options?: RequestInit) => {
    if (path === base + '/beapi/get-collection-hierarchy') return Promise.resolve(Response.json({
      hierarchy: { id: 'collections', groups: [{ items: [{ id: 'mini', groups: [{ items: [id] }] }] }] },
    }))
    if (path === base + '/beapi/get-sudoku/' + id) return Promise.resolve(Response.json({ ...puzzle, description }))
    return worker.fetch(new Request(new URL(path, 'https://sudoku.example'), options), {}, {})
  })
  const url = base + '/en/collections/mini/s/' + id
  const imported = await detectPuzzle(url)
  assert.equal(imported.grid?.size, 4)
  assert.equal(imported.title, puzzle.name)
  description = 'Digits in shaded positions count twice.'
  await assert.rejects(detectPuzzle(url), /author instructions|could not be opened|incomplete/)
})

test('the worker bounds stream reads and rejects ambiguous or unavailable sources', async (context) => {
  let cancelled = false
  const chunk = new Uint8Array(14_000)
  const large = new Response(new ReadableStream({
    pull(controller) { controller.enqueue(chunk) },
    cancel() { cancelled = true },
  }))
  const responses = [
    large,
    new Response('SCv7_32_102aa SCv7_32_102ab'),
    Response.json({}),
    new Response(null, { status: 404 }),
  ]
  context.mock.method(globalThis, 'fetch', async () => responses.shift()!)
  assert.equal((await request('sudokupad/oversized')).status, 413)
  assert.equal(cancelled, true)
  assert.equal((await request('sudoku-coach/Dupe')).status, 422)
  assert.equal((await request('sudoku-coach/Lost')).status, 404)
})

test('Coach publication metadata belongs to the requested puzzle and preserves authored-rule boundaries', async ({ mock }) => {
  const code = 'SCv7_32_102aa'
  const publication = {
    sudoku_id: 'Ab12', sudoku: code, name: '  Puzzle title  ',
    description: '', blocked: false, custom_constraints: false,
  }
  const page = (specificSudoku: object) => '<script>let mainInitData = ' + JSON.stringify({ specificSudoku }) + '</script>'
  const pageUrl = 'https://sudoku.coach/en/s/Ab12'
  const apiUrl = 'https://sudoku.coach/beapi/get-sudoku/Ab12'
  const pages = [
    page(publication),
    page({ ...publication, description: 'Digits in colored cells have different values.' }),
    page({ ...publication, custom_constraints: true }),
    page({ ...publication, sudoku_id: 'Other' }),
    page({ ...publication, blocked: true }),
    page({ ...publication, description: null }),
    page(publication) + page(publication),
  ]
  mock.method(globalThis, 'fetch', async (url: string) => {
    if (url === pageUrl) return new Response(pages.shift()!)
    if (url === apiUrl) return Response.json({})
    assert.fail(`Unexpected fetch ${url}`)
  })
  assert.deepEqual(await (await request('sudoku-coach/Ab12')).json(),
    { code, coach: { title: 'Puzzle title', hasAuthorInstructions: false } })
  for (let i = 0; i < 2; i++) {
    assert.deepEqual(await (await request('sudoku-coach/Ab12')).json(),
      { code, coach: { title: 'Puzzle title', hasAuthorInstructions: true } })
  }
  while (pages.length) assert.equal((await request('sudoku-coach/Ab12')).status, 422)
})

test('Coach wrapped-region metadata is tied to the exact Mini Jigsaw source and wording', async ({ mock }) => {
  const source = JSON.parse(readFileSync(new URL('./fixtures/coach-mini-wrapped-jigsaw.json', import.meta.url), 'utf8'))
  let description = source.description
  const url = 'https://sudoku.coach/en/s/DMnw'
  const page = () => '<script>let mainInitData = ' + JSON.stringify({ specificSudoku: {
    sudoku_id: 'DMnw', sudoku: source.code, name: source.title, blocked: false,
    custom_constraints: false, description,
  } }) + '</script>'
  mock.method(globalThis, 'fetch', async () => new Response(page()))
  assert.deepEqual(await (await request('sudoku-coach/DMnw')).json(), {
    code: source.code,
    coach: { hasAuthorInstructions: true, authoredRule: 'wrapped-regions', title: source.title },
  })
  description += '. Other adjacent cells also wrap.'
  assert.deepEqual(await (await request('sudoku-coach/DMnw')).json(), {
    code: source.code, coach: { hasAuthorInstructions: true, title: source.title },
  })
})

test('Cmki short-link import retains its complete 6×6 rules only for the reviewed export and note', async ({ mock }) => {
  const source = JSON.parse(readFileSync(new URL('./fixtures/modular-coach.json', import.meta.url), 'utf8')).examples
    .find((example: { url: string }) => example.url.endsWith('/Cmki'))
  assert.ok(source)
  const url = source.url
  let code = source.code
  let description = source.description
  const page = () => '<script>let mainInitData = ' + JSON.stringify({ specificSudoku: {
    sudoku_id: 'Cmki', sudoku: code, name: source.title, blocked: false,
    custom_constraints: true, description,
  } }) + '</script>'
  mock.method(globalThis, 'fetch', (path: string, options?: RequestInit) => path === url
    ? Promise.resolve(new Response(page()))
    : typeof path === 'string' && path.startsWith('/api/v1/import/')
      ? worker.fetch(new Request(new URL(path, 'https://sudoku.example'), options), {}, {})
      : Promise.resolve(new Response('Not found.', { status: 404 })))

  const imported = await detectPuzzle(url)
  assert.equal(imported.format, 'Sudoku Coach')
  assert.equal(imported.title, source.title)
  assert.deepEqual(imported.givens, '0'.repeat(36))
  assert.equal(imported.grid?.size, 6)
  assert.equal(imported.sizedRules?.filter(rule => rule.type === 'whispers').length, 2)
  assert.equal(imported.sizedRules?.filter(rule => rule.type === 'xv').length, 1)
  assert.equal(imported.sizedRules?.filter(rule => rule.type === 'modular').length, 4)

  description += '\nCells in the shaded region also form a Renban line.'
  await assert.rejects(detectPuzzle(url), /author instructions/i)
  description = source.description
  code = source.code.slice(0, 10) + (source.code[10] === '0' ? '1' : '0') + source.code.slice(11)
  await assert.rejects(detectPuzzle(url), /author instructions|unsupported|invalid|could not be opened/i)
})

test('the reviewed Neighbor Match short link keeps its author rule and rejects changed context', async ({ mock }) => {
  const authored = JSON.parse(readFileSync(new URL('./fixtures/sudoku-coach-authored-layers.json', import.meta.url), 'utf8')) as {
    examples: { issue: number; code: string; sourceDescription?: string }[]
  }
  const source = authored.examples.find(example => example.issue === 545)
  assert.ok(source?.code && source.sourceDescription)
  const code = source.code
  const url = 'https://sudoku.coach/en/s/CGrN'
  const description = source.sourceDescription
  let sourceCode = code
  let sourceDescription = description
  const page = () => '<script>let mainInitData = ' + JSON.stringify({ specificSudoku: {
    sudoku_id: 'CGrN', sudoku: sourceCode, name: 'Raumploximentroplaner', blocked: false,
    custom_constraints: false, description: sourceDescription,
  } }) + '</script>'
  mock.method(globalThis, 'fetch', (path: string, options?: RequestInit) => {
    if (path === url) return Promise.resolve(new Response(page()))
    if (typeof path === 'string' && path.startsWith('/api/v1/import/')) {
      return worker.fetch(new Request(new URL(path, 'https://sudoku.example'), options), {}, {})
    }
    return new Response('Not found.', { status: 404 })
  })

  const imported = await detectPuzzle(url)
  assert.equal(imported.title, 'Raumploximentroplaner')
  assert.equal(imported.variant?.puzzle.rules?.filter(rule => rule.type === 'neighbor-match').length, 1)
  sourceDescription += '\nThe digits in blue cells must also be even.'
  await assert.rejects(detectPuzzle(url), /author instructions/)
  sourceDescription = description
  sourceCode = code.slice(0, 8) + (code[8] === '0' ? '1' : '0') + code.slice(9)
  await assert.rejects(detectPuzzle(url), /author instructions|could not be opened|incomplete/)
})

test('Entropic Spiral and Entropic Order short links retain their authored mathematical rules', async ({ mock }) => {
  const { examples: entropyExamples } = JSON.parse(readFileSync(new URL('./fixtures/entropic-coach.json', import.meta.url), 'utf8')) as {
    examples: { url: string; title: string; code: string; solution: string }[]
  }
  const { examples: globalExamples } = JSON.parse(readFileSync(new URL('./fixtures/global-entropy-coach.json', import.meta.url), 'utf8')) as {
    examples: { url: string; title: string; code: string; solution: string }[]
  }
  const sources = [
    { source: entropyExamples.find(example => example.url.endsWith('/LEjN'))!,
      description: 'Wherever the entropic spiral line is broken, it is impossible to connect. i.e. the line is only broken at points where linear entropy is broken',
      authoredRule: 'forbidden-entropic-connection', expectedRules: 16 },
    { source: globalExamples.find(example => example.url.endsWith('/7nms'))!,
      description: 'Clues outside the grid incicate, that the three digits of an entropic group (Low/Medium/High) must be placed in increasing order in the corresponding row or column seen from the clue.',
      authoredRule: 'digit-order', expectedRules: 7 },
  ]
  let active: typeof sources[number]
  let activeCode = sources[0].source.code
  let description = ''
  const page = () => '<script>let mainInitData = ' + JSON.stringify({ specificSudoku: {
    sudoku_id: active.source.url.split('/').at(-1), sudoku: activeCode, name: active.source.title,
    blocked: false, custom_constraints: true, description,
  } }) + '</script>'
  mock.method(globalThis, 'fetch', (path: string, options?: RequestInit) => path === active.source.url
    ? Promise.resolve(new Response(page()))
    : typeof path === 'string' && path.startsWith('/api/v1/import/')
      ? worker.fetch(new Request(new URL(path, 'https://sudoku.example'), options), {}, {})
      : Promise.resolve(new Response('Not found.', { status: 404 })))

  for (const item of sources) {
    assert.ok(item.source)
    active = item
    activeCode = item.source.code
    description = item.description

    const linked = await detectPuzzle(item.source.url)
    const raw = await detectPuzzle(item.source.code)
    assert.equal(linked.title, item.source.title)
    assert.deepEqual(linked.variant?.puzzle, raw.variant?.puzzle)
    assert.equal(linked.variant?.puzzle.rules?.filter(rule => rule.type === item.authoredRule).length, item.expectedRules)

    description += '\nDigits in purple cells count twice.'
    await assert.rejects(detectPuzzle(item.source.url), /author instructions/i)
    description = item.description
    activeCode = item.source.code.slice(0, 10) + (item.source.code[10] === '0' ? '1' : '0') + item.source.code.slice(11)
    await assert.rejects(detectPuzzle(item.source.url), /author instructions|does not match|could not be opened/i)
  }
})

test('the reviewed #542–547 Coach links preserve authored rules and art without accepting changed context', async ({ mock }) => {
  const { examples } = JSON.parse(readFileSync(new URL('./fixtures/sudoku-coach-authored-layers.json', import.meta.url), 'utf8')) as {
    examples: { issue: number; id: string; title: string; code: string }[]
  }
  const descriptions = new Map<number, string>([
    [542, 'A small entropy snack for Raumplaner, to thank you for all your wonderful contributions to the community 🤗 Like a regular Entropy puzzle, every 2x2 box contains at least a low, middle and high digit. The shapes tell you which digit group appears twice in that 2x2 box. Low digits: green squares Middle digits: purple hexagon High digits: pink circles'],
    [543, 'A special puzzle to thank Raumplaner for all of his amazing puzzles <3 SE 2.3 Aqre: - colour some cells blue so that all blue cells form one connected group - Regions with cosmetic numbers must contain the indicated count of blue cells, and it is allowed to colour the numbered cells --> These regions are NOT sudoku regions, it\'s a latin square puzzle! - The digits in cells with a circle also indicate the amount of blue cells in that region - There may not exist a run of four or more consecutive blue or orange cells horizontally or vertically anywhere in the grid'],
    [544, 'My first time trying to set a sudoku with these constraints, inspired by Raumplaner!'],
    [546, 'A Special Puzzle made as "Thank you" sign for the @Raumplaner\'s efforts in the community. (Aqre+) Rules= - Shade some cells so that all shaded cells form one orthoronally connected area. - Regions with numbers (given) must contain the indicated amount of shaded cells. - No Row or Column run of four or more consecutive cells may be entirely shaded, nor entirely unshaded. - If a Given digit (indicator) is in a shaded cell, then the shaded digits in its region must be a consecutive sequence of digits, in any order. Just to clarify/remind: there is no normal Regions, so digits are allowed to repeat inside marked regions, within the limits of other rules. Credits: Thanks @Aeb for giving an valuable Feedback to the puzzle.'],
    [547, 'This puzzle is a thank you to Raumplaner, who always makes nice puzzles for us. Since I love his Palindrome coloring puzzles, this is my try at creating one for him. Thank you Raumplaner and I hope you (and of course everyone else as well) enjoys it 🍀 Big thanks also to h4nv and GenevieveArchbaker for testing and to Charly for organizing this :)'],
  ])
  const items = [542, 543, 544, 546, 547].map(issue => {
    const source = examples.find(example => example.issue === issue)!
    return { issue, source, description: descriptions.get(issue)! }
  })
  let active = items[0]
  let activeCode = active.source.code
  let description = active.description
  const page = () => '<script>let mainInitData = ' + JSON.stringify({ specificSudoku: {
    sudoku_id: active.source.id, sudoku: activeCode, name: active.source.title,
    blocked: false, custom_constraints: true, description,
  } }) + '</script>'
  mock.method(globalThis, 'fetch', (path: string, options?: RequestInit) => path === `https://sudoku.coach/en/s/${active.source.id}`
    ? Promise.resolve(new Response(page()))
    : typeof path === 'string' && path.startsWith('/api/v1/import/')
      ? worker.fetch(new Request(new URL(path, 'https://sudoku.example'), options), {}, {})
      : Promise.resolve(new Response('Not found.', { status: 404 })))

  for (const item of items) {
    active = item
    activeCode = item.source.code
    description = item.description
    const linked = await detectPuzzle(`https://sudoku.coach/en/s/${item.source.id}`)
    const raw = await detectPuzzle(item.source.code)
    assert.equal(linked.title, item.source.title)
    assert.deepEqual(linked.variant?.puzzle, raw.variant?.puzzle, `issue #${item.issue}`)
    assert.deepEqual(linked.authoredArtwork, raw.authoredArtwork, `issue #${item.issue} artwork`)

    description += '\nAn extra rule applies to purple cells.'
    await assert.rejects(detectPuzzle(`https://sudoku.coach/en/s/${item.source.id}`), /author instructions/i)
    description = item.description
    activeCode = item.source.code.slice(0, 10) + (item.source.code[10] === '0' ? '1' : '0') + item.source.code.slice(11)
    await assert.rejects(detectPuzzle(`https://sudoku.coach/en/s/${item.source.id}`), /author instructions|does not match|could not be opened/i)
  }
})

test('the reviewed Magic Square short link preserves the authored rule and rejects altered source data', async ({ mock }) => {
  const source = JSON.parse(readFileSync(new URL('./fixtures/sudoku-coach-magic-square.json', import.meta.url), 'utf8')) as {
    code: string; title: string; description: string; url: string
  }
  let sudoku = source.code
  let description = source.description
  const page = () => '<script>let mainInitData = ' + JSON.stringify({ specificSudoku: {
    sudoku_id: '7uYV', sudoku, name: source.title, blocked: false,
    custom_constraints: true, description,
  } }) + '</script>'
  mock.method(globalThis, 'fetch', (url: string, options?: RequestInit) => url === source.url
    ? Promise.resolve(new Response(page()))
    : typeof url === 'string' && url.startsWith('/api/v1/import/')
      ? worker.fetch(new Request(new URL(url, 'https://sudoku.example'), options), {}, {})
      : Promise.resolve(new Response('Not found.', { status: 404 })))

  const linked = await detectPuzzle(source.url)
  const raw = await detectPuzzle(source.code)
  assert.deepEqual(linked.variant, raw.variant)
  assert.deepEqual(linked.variant?.puzzle.rules?.find(rule => rule.type === 'magic-square'), {
    type: 'magic-square', cells: [30, 31, 32, 39, 40, 41, 48, 49, 50],
  })
  description += '\nDigits in red cells count twice.'
  await assert.rejects(detectPuzzle(source.url), /author instructions/i)
  description = source.description
  sudoku = source.code.slice(0, 10) + (source.code[10] === '0' ? '1' : '0') + source.code.slice(11)
  await assert.rejects(detectPuzzle(source.url), /author instructions|could not be opened|incomplete/i)
})

test('Unique Cages III short-link imports keep its authored totals and C links', async ({ mock }) => {
  const source = JSON.parse(readFileSync(new URL('./fixtures/sudoku-coach-unknown-cage-totals.json', import.meta.url), 'utf8')) as {
    code: string; title: string; description: string; url: string
  }
  let description = source.description
  const page = () => '<script>let mainInitData = ' + JSON.stringify({ specificSudoku: {
    sudoku_id: 'EZjn', sudoku: source.code, name: source.title, blocked: false,
    custom_constraints: true, description,
  } }) + '</script>'
  mock.method(globalThis, 'fetch', (url: string, options?: RequestInit) => url === source.url
    ? Promise.resolve(new Response(page()))
    : typeof url === 'string' && url.startsWith('/api/v1/import/')
      ? worker.fetch(new Request(new URL(url, 'https://sudoku.example'), options), {}, {})
      : Promise.resolve(new Response('Not found.', { status: 404 })))

  const linked = await detectPuzzle(source.url)
  const raw = await detectPuzzle(source.code)
  assert.deepEqual(linked.variant, raw.variant)
  assert.equal(linked.variant?.puzzle.rules?.some(rule => rule.type === 'unknown-cage-sums'), true)
  description += '\nDigits in red cells count twice.'
  await assert.rejects(detectPuzzle(source.url), /author instructions/i)
})

test('Distant Neighbors short-link imports keep the box identity declaration', async ({ mock }) => {
  const source = JSON.parse(readFileSync(new URL('./fixtures/sudoku-coach-distant-neighbors.json', import.meta.url), 'utf8')) as {
    code: string; title: string; description: string; url: string
  }
  let description = source.description
  const page = () => '<script>let mainInitData = ' + JSON.stringify({ specificSudoku: {
    sudoku_id: 'F5mq', sudoku: source.code, name: source.title, blocked: false,
    custom_constraints: true, description,
  } }) + '</script>'
  mock.method(globalThis, 'fetch', (url: string, options?: RequestInit) => url === source.url
    ? Promise.resolve(new Response(page()))
    : typeof url === 'string' && url.startsWith('/api/v1/import/')
      ? worker.fetch(new Request(new URL(url, 'https://sudoku.example'), options), {}, {})
      : Promise.resolve(new Response('Not found.', { status: 404 })))

  const linked = await detectPuzzle(source.url)
  const raw = await detectPuzzle(source.code)
  assert.deepEqual(linked.variant, raw.variant)
  assert.equal(linked.variant?.puzzle.rules?.some(rule => rule.type === 'distant-neighbors'), true)
  description += '\nDigits in red cells count twice.'
  await assert.rejects(detectPuzzle(source.url), /author instructions/i)
})

test('Coach author notes never bypass custom constraints or extra instructions', async ({ mock }) => {
  const { examples } = JSON.parse(readFileSync(new URL('./fixtures/modular-coach.json', import.meta.url), 'utf8'))
  const source = examples.find(({ url }: { url: string }) => url.endsWith('/HCHW'))
  const publication = { sudoku_id: 'HCHW', sudoku: source.code, name: source.title,
    description: source.description, blocked: false, custom_constraints: false }
  let specificSudoku = publication
  mock.method(globalThis, 'fetch', (url: string, options?: RequestInit) => url.startsWith('https://sudoku.coach/en/s/')
    ? Promise.resolve(new Response('<script>let mainInitData = ' + JSON.stringify({ specificSudoku }) + '</script>'))
    : worker.fetch(new Request(new URL(url, 'https://sudoku.example'), options), {}, {}))

  const expectAuthorInstructions = async (hasAuthorInstructions: boolean) => {
    const { sudoku_id, sudoku, name } = specificSudoku
    assert.deepEqual(await (await request(`sudoku-coach/${sudoku_id}`)).json(),
      { code: sudoku, coach: { title: name, hasAuthorInstructions } })
  }
  await expectAuthorInstructions(false)
  specificSudoku = { ...publication, sudoku_id: 'Ab12', description: 'Let’s go!\r\n Have fun.' }
  await expectAuthorInstructions(false)
  for (const override of [
    { custom_constraints: true },
    { custom_constraints: true, description: 'Have fun!' },
    { description: publication.description + '\nDigits count twice in purple cells.' },
    { description: 'Have fun! Digits count twice in purple cells.' },
    { description: 'Good luck!\nDigits count twice in purple cells.' },
    { sudoku_id: 'Ab12' },
  ]) {
    specificSudoku = { ...publication, ...override }
    await expectAuthorInstructions(true)
  }

  // A safe greeting still leaves the puzzle's encoded rule checks in charge.
  specificSudoku = { ...publication, description: 'Enjoy!', sudoku: coachCode({ givenConstraints: [{ type: 'fog', segments: [] }] }) }
  await assert.rejects(detectPuzzle(source.url), /Fog of War layer has invalid or unsupported reveal settings/)
})

test('reviewed Quadruple publications import by short link with their complete rules', async ({ mock }) => {
  const load = (name: string) => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'))
  const { examples } = load('global-entropy-coach')
  const cases = [
    [load('quadruple-coach-impossible'), "They'll tell you this puzzle ain't got no start. You just gotta poke around.\nIf you're like me you'll get ~5 digits then think it's over. But if you look very carefully you'll see there are two more digits to place right away."],
    [load('quadruple-coach-quadcage'), 'inspired by one of Raumplaner’s quad puzzles. :) enjoy!'],
    [examples.find(({ url }: { url: string }) => url.endsWith('/A2s7')), 'The only way I could find to solve without brute force was to use the hint I give in the comments. Let me know if you find another way!'],
    [examples.find(({ url }: { url: string }) => url.endsWith('/CJhv')), 'There is maybe one sneaky ish trick that might make this a 7/10. Let me know if you need a hint :)'],
  ] as const
  let specificSudoku: object
  mock.method(globalThis, 'fetch', async (url: string, options?: RequestInit) => url.startsWith('https://sudoku.coach/en/s/')
    ? new Response('<script>let mainInitData = ' + JSON.stringify({ specificSudoku }) + '</script>')
    : worker.fetch(new Request(new URL(url, 'https://sudoku.example'), options), {}, {}))

  for (const [source, description] of cases) {
    const sudoku = source.code ?? source.coach
    const data = { sudoku_id: source.url.split('/').at(-1), sudoku, name: source.title,
      description, blocked: false, custom_constraints: false }
    specificSudoku = data
    const linked = await detectPuzzle(source.url)
    assert.equal(linked.title, source.title)
    assert.ok(linked.variant)
    assert.deepEqual(linked.variant, (await detectPuzzle(sudoku)).variant)
    specificSudoku = { ...data, description: description + '\nDigits in colored cells count twice.' }
    await assert.rejects(detectPuzzle(source.url), /author instructions/i)
  }
})

test('published Quadruples with Min/Max or numbered dots preserve the full definition by short link', async ({ mock }) => {
  const sources = JSON.parse(readFileSync(new URL('./fixtures/quadruple-coach-mixed-rules.json', import.meta.url), 'utf8')) as {
    url: string; title: string; coach: string; description?: string
  }[]
  let changedNote = false
  mock.method(globalThis, 'fetch', async (url: string, options?: RequestInit) => {
    if (!url.startsWith('https://sudoku.coach/en/s/')) return worker.fetch(new Request(new URL(url, 'https://sudoku.example'), options), {}, {})
    const source = sources.find(source => source.url === url)
    assert.ok(source)
    const specificSudoku = { sudoku_id: url.split('/').at(-1), sudoku: source.coach, name: source.title,
      description: changedNote ? source.description + '\nDigits count twice in purple cells.' : source.description ?? '',
      blocked: false, custom_constraints: false }
    return new Response('<script>let mainInitData = ' + JSON.stringify({ specificSudoku }) + '</script>')
  })
  for (const source of sources) {
    const raw = await detectPuzzle(source.coach)
    const linked = await detectPuzzle(source.url)
    assert.ok(raw.variant)
    assert.equal(linked.title, source.title)
    assert.deepEqual(linked.variant, raw.variant)
  }
  changedNote = true
  await assert.rejects(detectPuzzle(sources.find(source => source.description)!.url), /author/i)
})

test('the published X-Sums declaration must describe the complete rules', async ({ mock }) => {
  const { metadata } = JSON.parse(readFileSync(new URL('./fixtures/x-sum-AsnF.json', import.meta.url), 'utf8'))
  const codes = [
    metadata.description.replaceAll('\n', '\r\n'),
    metadata.description.replace('sum of the first', 'product of the first'),
    metadata.description + '\nRed cells count twice.',
  ]
  mock.method(globalThis, 'fetch', async () => new Response(
    '<script>let mainInitData = ' + JSON.stringify({ specificSudoku: { ...metadata, description: codes.shift() } }) + '</script>'))
  const expected = { code: metadata.sudoku, coach: {
    title: metadata.name, hasAuthorInstructions: true, solution: metadata.solution,
  } }
  assert.deepEqual(await (await request('sudoku-coach/AsnF')).json(),
    { ...expected, coach: { ...expected.coach, authoredRule: 'x-sum' } })
  while (codes.length) assert.deepEqual(await (await request('sudoku-coach/AsnF')).json(), expected)
})

test('the import worker recognizes the published 6×6 Coach X-Sums wording', async ({ mock }) => {
  const { metadata } = JSON.parse(readFileSync(
    new URL('./fixtures/sized-coach-xsums-E9uu.json', import.meta.url), 'utf8')) as {
      metadata: { sudoku_id: string; sudoku: string; name: string; description: string; custom_constraints: boolean }
    }
  const descriptions = [
    metadata.description,
    metadata.description.replace('first X numbers', 'first X digits'),
    metadata.description + '\nOdd cells must contain odd digits.',
  ]
  const page = (description: string) => '<script>let mainInitData = ' + JSON.stringify({
    specificSudoku: { ...metadata, description },
  }) + '</script>'
  mock.method(globalThis, 'fetch', async () => new Response(page(descriptions.shift()!)))
  const expected = { code: metadata.sudoku, coach: {
    title: metadata.name, hasAuthorInstructions: true, authoredRule: 'x-sum', authoredSolution: metadata.solution,
    solution: metadata.solution,
  } }
  assert.deepEqual(await (await request('sudoku-coach/E9uu')).json(), expected)
  while (descriptions.length) {
    assert.deepEqual(await (await request('sudoku-coach/E9uu')).json(), {
      code: metadata.sudoku, coach: { title: metadata.name, hasAuthorInstructions: true, solution: metadata.solution },
    })
  }
})

test('#404 the Coach import worker connects a mocked sized X-Sums publication to its structured clues', async ({ mock }) => {
  const solution = '123456456123234561561234345612612345'
  const regions = Array.from({ length: 36 }, (_, cell) =>
    Math.floor(Math.floor(cell / 6) / 2) * 2 + Math.floor((cell % 6) / 3) + 1)
  const code = coachCode({ gridSize: 6, givenDigits: solution, regions, givenConstraints: [
    { type: 'cosmeticText', settings: {}, segments: [
      { cells: [[-0.5, 2.5]], parameters: { text: '5' } },
    ] },
    { type: 'thermometer', settings: {}, segments: [{ cells: [0, 1, 2], parameters: {} }] },
  ] })
  const description = [
    'Variant Rules (X-Sums):',
    '- Clues outside the grid indicate the sum of the first X digits in the corresponding direction.',
    '- X is the first digit in the corresponding direction.',
  ].join('\n')
  const publication = {
    sudoku_id: 'Ab12', sudoku: code, name: 'Six by six X-Sums', description,
    blocked: false, custom_constraints: true,
  }
  const page = '<script>let mainInitData = ' + JSON.stringify({ specificSudoku: publication }) + '</script>'
  mock.method(globalThis, 'fetch', async (url: string | URL, options?: RequestInit) => {
    if (String(url) === 'https://sudoku.coach/en/s/Ab12') return new Response(page)
    if (String(url) === '/api/v1/import/sudoku-coach/Ab12') {
      return worker.fetch(new Request(new URL(String(url), 'https://sudoku.example'), options), {}, {})
    }
    assert.fail(`Unexpected fetch ${String(url)}`)
  })

  const imported = await detectPuzzle('https://sudoku.coach/en/s/Ab12')
  assert.equal(imported.format, 'Sudoku Coach')
  assert.equal(imported.title, publication.name)
  assert.deepEqual(imported.sizedRules, [
    { type: 'x-sum', direction: 'east', cells: [12, 13, 14, 15, 16, 17], sum: 5 },
    { type: 'thermometer', cells: [0, 1, 2] },
  ])
})


test('a Coach legend can declare already encoded rules without accepting extra instructions', async ({ mock }) => {
  const { examples } = JSON.parse(readFileSync(new URL('./fixtures/global-entropy-coach.json', import.meta.url), 'utf8'))
  const source = examples.find(({ url }: { url: string }) => url.endsWith('HqJ9'))
  const publication = { sudoku_id: 'HqJ9', sudoku: source.code, name: source.title,
    description: source.description, blocked: false, custom_constraints: false }
  const examplesToCheck = [
    publication,
    { ...publication, description: publication.description + '\nAll black dots are given.' },
    { ...publication, description: publication.description.replace('XIII = 13', 'XIII = 14') },
    { ...publication, custom_constraints: true },
  ]
  mock.method(globalThis, 'fetch', async () => new Response(
    '<script>let mainInitData = ' + JSON.stringify({ specificSudoku: examplesToCheck.shift() }) + '</script>'))
  const expected = { code: source.code, coach: { title: source.title, hasAuthorInstructions: true } }
  assert.deepEqual(await (await request('sudoku-coach/HqJ9')).json(),
    { ...expected, coach: { ...expected.coach, declaredRules: { globalEntropy: true, adjacentTotals: [7, 13] } } })
  while (examplesToCheck.length) assert.deepEqual(await (await request('sudoku-coach/HqJ9')).json(), expected)
})


test('a complete black-dot declaration never absorbs unrelated author instructions', async ({ mock }) => {
  const code = 'SCv7_32_102aa'
  const publication = { sudoku_id: 'K95q', sudoku: code, name: 'Complete black dots',
    blocked: false, custom_constraints: false }
  const descriptions = [
    'All possible black dots are given',
    'Not all black dots are given.',
    'All black dots are given except in row 1.',
    'All black dots are given.\nDots also count diagonally.',
  ]
  mock.method(globalThis, 'fetch', async () => new Response(
    '<script>let mainInitData = ' + JSON.stringify({ specificSudoku: { ...publication, description: descriptions.shift() } }) + '</script>'))
  const expected = { code, coach: { title: publication.name, hasAuthorInstructions: true } }
  assert.deepEqual(await (await request('sudoku-coach/K95q')).json(),
    { ...expected, coach: { ...expected.coach, authoredRule: 'all-black-dots' } })
  while (descriptions.length) assert.deepEqual(await (await request('sudoku-coach/K95q')).json(), expected)
})

test('the mirrored Renban publication accepts only encoded halves and matching pair colours', async ({ mock }) => {
  const { examples } = JSON.parse(readFileSync(new URL('./fixtures/entropic-coach.json', import.meta.url), 'utf8'))
  const source = examples.find(({ url }: { url: string }) => url.endsWith('/Ksy3'))
  const palindrome = { type: 'palindromeLine', segments: [{ cells: [0, 10, 20, 30, 40] }] }
  const renban = { type: 'renban', segments: [{ cells: [40, 30, 20] }] }
  const palette = ['red', 'green', 'blue']
  const cellColours = new Map([[0, '01'], [10, '02'], [30, '20'], [40, '10']])
  const coloursAtCells = () => Array.from({ length: 81 }, (_, i) => cellColours.get(i) ?? '').join(',')
  const data = { colours: palette, givenColours: coloursAtCells(), givenConstraints: [palindrome, renban] }
  const publication = { sudoku_id: 'Ksy3', sudoku: coachCode(data), name: source.title,
    description: source.description.replaceAll('\n', '\r\n'), custom_constraints: false, blocked: false }
  let specificSudoku = publication
  mock.method(globalThis, 'fetch', (url: string, options?: RequestInit) => url === source.url
    ? Promise.resolve(new Response('<script>let mainInitData = ' + JSON.stringify({ specificSudoku }) + '</script>'))
    : worker.fetch(new Request(new URL(url, 'https://sudoku.example'), options), {}, {}))

  const imported = await detectPuzzle(source.url)
  assert.deepEqual((await detectPuzzle(publication.sudoku)).variant, imported.variant)
  assert.deepEqual(imported.variant?.puzzle.rules, [
    { type: 'palindrome', cells: [0, 10, 20, 30, 40] },
    { type: 'renban', cells: [40, 30, 20] },
  ])

  for (const givenConstraints of [[palindrome], [palindrome, { ...renban, segments: [{ cells: [40, 30] }] }], [renban]]) {
    specificSudoku = { ...publication, sudoku: coachCode({ ...data, givenConstraints }) }
    await assert.rejects(detectPuzzle(source.url), /does not match its published mirrored Renban/)
    await assert.rejects(detectPuzzle(specificSudoku.sudoku), /unsupported authored markings/)
  }

  cellColours.set(20, cellColours.get(40)!)
  cellColours.delete(40)
  specificSudoku = { ...publication, sudoku: coachCode({ ...data, givenColours: coloursAtCells() }) }
  await assert.rejects(detectPuzzle(source.url), /does not match its published mirrored Renban/)
  await assert.rejects(detectPuzzle(specificSudoku.sudoku), /unsupported authored markings/)

  for (const override of [
    { description: publication.description + '\nRed cells also count twice.' },
    { custom_constraints: true },
  ]) {
    specificSudoku = { ...publication, ...override }
    await assert.rejects(detectPuzzle(source.url), /has author instructions/)
  }
})
