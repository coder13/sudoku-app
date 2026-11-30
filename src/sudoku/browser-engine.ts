import type { EngineExports } from './engine-protocol'
import wasmUrl from './generated/engine.wasm?url'

export async function loadBrowserEngine() {
  const response = await fetch(wasmUrl)
  if (!response.ok) throw new Error('WebAssembly download failed')
  const { instance } = await WebAssembly.instantiate(await response.arrayBuffer())
  return instance.exports as unknown as EngineExports
}
