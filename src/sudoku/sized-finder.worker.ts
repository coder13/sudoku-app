/// <reference lib="webworker" />

import { algebraicHintChoices } from './algebraic-play'
import { loadBrowserEngine } from './browser-engine'
import { EngineError, type EngineRunner, type TechniqueCounts } from './engine'
import { runStructuredRequest } from './engine-protocol'
import type { SizedTechniqueScan } from './technique-scan'
import { miniHintChoices } from './mini-play'
import { sizedRuleHintChoices } from './sized-rule-play'

const scope = self as unknown as DedicatedWorkerGlobalScope

scope.onmessage = async ({ data }: MessageEvent<SizedTechniqueScan>) => {
  try {
    const wasm = await loadBrowserEngine()
    const run: EngineRunner = async request => {
      const result = runStructuredRequest(wasm, request)
      if ('error' in result) throw new EngineError(result.error, result.code)
      return result.value
    }
    const { grid, sized, algebraic, values, eliminations, techniques } = data
    const hints = sized ? await sizedRuleHintChoices(sized, grid, values, eliminations, run)
      : algebraic ? await algebraicHintChoices(algebraic, values, eliminations, run)
        : await miniHintChoices(values, eliminations, run)
    if (!hints) { scope.postMessage(null); return }
    const targets = new Map(techniques.map(id => [id, new Set<number>()]))
    for (const { technique, actions } of hints.choices) {
      for (const action of actions) {
        const { cell, digit } = 'place' in action ? action.place : action.eliminate
        targets.get(technique)?.add(cell * grid.size + digit)
      }
    }
    const counts: TechniqueCounts = Object.fromEntries(Array.from(targets, ([id, cells]) => [id, { count: cells.size }]))
    scope.postMessage(counts)
  } catch { scope.postMessage(null) }
  finally { scope.close() }
}
