export type KropkiPair = readonly [number, number]

function edgeKey([first, second]: KropkiPair) {
  return `${Math.min(first, second)}:${Math.max(first, second)}`
}

function houseKeys([first, second]: KropkiPair) {
  const keys: string[] = []
  if (Math.floor(first / 9) === Math.floor(second / 9)) keys.push(`row:${Math.floor(first / 9)}`)
  if (first % 9 === second % 9) keys.push(`column:${first % 9}`)
  const firstBox = Math.floor(first / 27) * 3 + Math.floor(first % 9 / 3)
  const secondBox = Math.floor(second / 27) * 3 + Math.floor(second % 9 / 3)
  if (firstBox === secondBox) keys.push(`box:${firstBox}`)
  return keys
}

/** Edges without a dot in any row, column, or box that contains a Kropki dot. */
export function kropkiCompletenessPairs(markedPairs: readonly KropkiPair[]) {
  const activeHouses = new Set(markedPairs.flatMap(houseKeys))
  const markedEdges = new Set(markedPairs.map(edgeKey))
  const pairs: [number, number][] = []
  for (let cell = 0; cell < 81; cell++) {
    const row = Math.floor(cell / 9)
    const column = cell % 9
    const neighbors = [column < 8 ? cell + 1 : -1, row < 8 ? cell + 9 : -1].filter(other => other >= 0)
    for (const other of neighbors) {
      const pair: [number, number] = [cell, other]
      if (houseKeys(pair).some(house => activeHouses.has(house)) && !markedEdges.has(edgeKey(pair))) pairs.push(pair)
    }
  }
  return pairs
}

/** Keep only complete-house restrictions supported by the currently visible dots and cells. */
export function visibleKropkiCompletenessPairs(
  completenessPairs: readonly KropkiPair[], visible: ReadonlySet<number>, visibleDots: readonly KropkiPair[],
) {
  const activeHouses = new Set(visibleDots.filter(([first, second]) => visible.has(first) && visible.has(second)).flatMap(houseKeys))
  return completenessPairs.filter(([first, second]) => visible.has(first) && visible.has(second) &&
    houseKeys([first, second]).some(house => activeHouses.has(house)))
}
