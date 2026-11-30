/// <reference lib="webworker" />

import { createEngineHandler } from './engine-protocol'
import type { EngineRequest } from './engine'
import { loadBrowserEngine } from './browser-engine'

const scope = self as unknown as DedicatedWorkerGlobalScope
const handle = createEngineHandler(loadBrowserEngine)

scope.onmessage = async ({ data }: MessageEvent<{ id: number; request: EngineRequest }>) => {
  scope.postMessage(await handle(data))
}
