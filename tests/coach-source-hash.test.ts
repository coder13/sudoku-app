import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { test } from 'node:test'
import { sourceHash, sourceHashPrefix } from '../src/sudoku/puzzle-import/shared.ts'

test('reviewed Sudoku Coach recognizers hash puzzle data without player progress', async t => {
  const payload = { givenDigits: '0'.repeat(81), gridSize: 9, userDigits: '1'.repeat(81) }
  let calls = 0
  const digest = globalThis.crypto.subtle.digest.bind(globalThis.crypto.subtle)
  t.mock.method(globalThis.crypto.subtle, 'digest', (algorithm: AlgorithmIdentifier, data: BufferSource) => {
    calls++
    return digest(algorithm, data)
  })

  const first = sourceHash('SCv7_32_source', payload)
  assert.strictEqual(sourceHash('SCv7_32_source', payload), first)
  const fingerprint = `SCv7_32_{"givenDigits":"${'0'.repeat(81)}","gridSize":9}`
  assert.equal(await first, createHash('sha256').update(fingerprint).digest('hex'))
  assert.equal(await sourceHash('SCV7_32_SOURCE', payload), await first)
  assert.equal(await sourceHash('SCv7_32_source', payload), await first)
  assert.equal(calls, 1)

  assert.equal(await sourceHash('SCv8_32_other', payload), createHash('sha256').update(fingerprint.replace('SCv7_', 'SCv8_')).digest('hex'))
  assert.equal(calls, 2, 'changing the Coach format version invalidates the payload cache entry')

  payload.givenDigits = '1'.repeat(81)
  const updatedFingerprint = `SCv7_32_{"givenDigits":"${'1'.repeat(81)}","gridSize":9}`
  assert.equal(await sourceHash('SCv7_32_other', payload), createHash('sha256').update(updatedFingerprint).digest('hex'))
  assert.equal(calls, 3, 'changing puzzle data invalidates the payload cache entry')

  const otherPayload = { gridSize: 9, givenDigits: '1'.repeat(81) }
  assert.equal(await sourceHash('SCv7_32_other', otherPayload), createHash('sha256')
    .update(`SCv7_32_{"givenDigits":"${'1'.repeat(81)}","gridSize":9}`).digest('hex'))
  assert.equal(calls, 3, 'equivalent decoded payloads reuse their content fingerprint')

  const legacyPayload = { gridSize: 9, givenDigits: '0'.repeat(81), userDigits: '1'.repeat(81) }
  assert.equal(await sourceHash('SCv4_y_legacy', legacyPayload), createHash('sha256')
    .update(`SCv4_{"givenDigits":"${'0'.repeat(81)}","gridSize":9}`).digest('hex'))
  assert.equal(calls, 4, 'different Coach formats retain different fingerprints')
})

test('reviewed Coach hashes ignore Quick Draw progress while retaining other cell data', async () => {
  const code = 'SCv7_32_source'
  const puzzle = { gridSize: 9, givenDigits: '0'.repeat(81), cells: { 4: { authoredMark: 'keep' } } }
  const progressed = { ...puzzle, quickDrawLineSegments: { '0/0=>1/1': { colour: 'blue' } },
    quickDrawSymbols: { '1/0.5': { shape: 'cross', colour: 'red' } },
    cells: { 4: { authoredMark: 'keep', quickSymbol: { shape: 'circle', colour: 'green' } },
      'NaN,NaN': { cellCandidates: 3 } } }
  assert.equal(await sourceHash(code, progressed), await sourceHash(code, puzzle))

  const changedPuzzle = { ...progressed, cells: { ...progressed.cells, 4: { authoredMark: 'changed',
    quickSymbol: { shape: 'circle', colour: 'green' } } } }
  assert.notEqual(await sourceHash(code, changedPuzzle), await sourceHash(code, puzzle))
})

test('reviewed Coach prefix checks reuse their digest per payload, code, and prefix length', async t => {
  const payload = {
    givenDigits: '0'.repeat(81),
    givenConstraints: [{ type: 'odd', segments: [{ cells: [0] }] }, { type: 'even', segments: [{ cells: [1] }] }],
  }
  let calls = 0
  const digest = globalThis.crypto.subtle.digest.bind(globalThis.crypto.subtle)
  t.mock.method(globalThis.crypto.subtle, 'digest', (algorithm: AlgorithmIdentifier, data: BufferSource) => {
    calls++
    return digest(algorithm, data)
  })

  const first = sourceHashPrefix('SCv7_32_source', payload, 1)
  assert.strictEqual(sourceHashPrefix('SCv7_32_source', payload, 1), first)
  assert.ok(await first)
  assert.equal(calls, 1)

  const otherVersion = sourceHashPrefix('SCv8_32_source', payload, 1)
  assert.ok(await otherVersion)
  assert.equal(calls, 2, 'a different Coach version must not reuse the prior prefix digest')

  const longerPrefix = sourceHashPrefix('SCv7_32_source', payload, 2)
  assert.ok(await longerPrefix)
  assert.equal(calls, 3, 'a different constraint-prefix length must get its own digest')

  const equivalentPayload = structuredClone(payload)
  assert.equal(await sourceHashPrefix('SCv7_32_source', equivalentPayload, 1), await first)
  assert.equal(calls, 3, 'equivalent prefixes from distinct payload objects reuse their digest')
})

test('reviewed Coach content-hash reuse stays bounded', async t => {
  let calls = 0
  const digest = globalThis.crypto.subtle.digest.bind(globalThis.crypto.subtle)
  t.mock.method(globalThis.crypto.subtle, 'digest', (algorithm: AlgorithmIdentifier, data: BufferSource) => {
    calls++
    return digest(algorithm, data)
  })

  const code = 'SCv7_32_cache-bound'
  const digits = (index: number) => String(index).padStart(81, '0')
  for (let index = 0; index < 70; index++) {
    await sourceHash(code, { givenDigits: digits(index) })
  }
  assert.equal(calls, 70)
  await sourceHash(code, { givenDigits: digits(0) })
  assert.equal(calls, 71, 'old fingerprint entries are evicted instead of growing the cache without bound')
})

test('reviewed Coach prefix cache notices mutations to decoded payloads', async () => {
  const payload = { givenDigits: '0'.repeat(81), givenConstraints: [{ type: 'odd', cells: [0] }] }
  const original = await sourceHashPrefix('SCv7_32_mutable', payload, 1)
  payload.givenDigits = '1'.repeat(81)
  const changed = await sourceHashPrefix('SCv7_32_mutable', payload, 1)
  assert.notEqual(changed, original)
})
