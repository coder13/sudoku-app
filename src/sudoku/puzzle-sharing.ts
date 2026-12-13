import { isCollectionReference, type CollectionReference } from './collection-reference.ts'
import type { Game } from './game.ts'
import { isFogDefinition, type FogDefinition } from './fog.ts'
import { CLASSIC_GRID, isGridText, isSizedGrid, type SizedGrid } from './grid.ts'
import { isSizedRuleAuthor, isSizedRuleList, type SizedRuleGame } from './sized-rule-game.ts'
import { isAlgebraicCageList, type AlgebraicCage } from './algebraic-cages.ts'
import { isSizedSudokuPadCode } from './sized-sudoku-pad.ts'
import { isPlayablePuzzle, isPuzzleVariantId, type VariantGame } from './variants.ts'
import { whispersLinkCounts } from './whispers-guide.ts'
import { validGivenCellColors, type ImportedCellColors } from './imported-colors.ts'
import { validAuthoredArtwork, type AuthoredMark } from './authored-artwork.ts'
import { isRollPositionText, readRollCode } from './roll-import.ts'
import { validChaosRegionEdgeMarks, type ChaosRegionEdgeMarks } from './chaos-construction.ts'
import { isDeconstructionText, readDeconstructionCode, validDeconstructionPosition } from './deconstruction.ts'
import { validTwoWrongGivens, type TwoWrongGivens } from './two-wrong-givens.ts'
import { minesweeperRuleOf } from './minesweeper.ts'

export type SharedPuzzleDefinition = {
  version: 1
  title: string
  givens: string
  roll?: { code: string }
  deconstruction?: { code: string }
  grid?: SizedGrid
  sizedRules?: SizedRuleGame['rules']
  sizedFog?: FogDefinition
  sizedAuthor?: string
  algebraic?: { rules: readonly AlgebraicCage[] } | { sudokuPad: string }
  variant?: Pick<VariantGame, 'id' | 'puzzle' | 'fog' | 'author'>
  whispersGuide?: true
  givenCellColors?: ImportedCellColors
  authoredArtwork?: readonly AuthoredMark[]
  twoWrongGivens?: TwoWrongGivens
  collection?: CollectionReference
  progress?: { entries: string; shades?: string; doublerMarks?: string; regionEdges?: ChaosRegionEdgeMarks; boxOrigins?: readonly number[]; emptyCells?: readonly number[] }
}

type SharedPuzzlePayload = SharedPuzzleDefinition & {
  sixRules?: SharedPuzzleDefinition['sizedRules']
  sixAuthor?: string
  sixFog?: SharedPuzzleDefinition['sizedFog']
}

export function isSharedPuzzleId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value)
}

export function findSharedAttempt(games: readonly Game[], id: string) {
  return games.find(game => game.sharedPuzzleId === id.toLowerCase())
}

export function sharedPuzzleLink(id: string, origin: string) {
  return `${origin}/?${new URLSearchParams({ share: id })}`
}

export function puzzleDefinitionForSharing(game: Game): SharedPuzzlePayload {
  if (game.source === 'draft') throw new Error('Save this puzzle before creating a share link.')
  if (game.roll) return { version: 1, title: game.title, givens: game.givens, roll: { code: game.roll.code } }
  if (game.deconstruction) {
    const hasProgress = /[1-9]/.test(game.position.entries) || Boolean(game.position.boxOrigins?.length || game.position.emptyCells?.length)
    return { version: 1, title: game.title, givens: game.givens, deconstruction: { code: game.deconstruction.code },
      ...(hasProgress && { progress: { entries: game.position.entries,
        boxOrigins: game.position.boxOrigins ?? [], emptyCells: game.position.emptyCells ?? [] } }) }
  }
  const variant = game.variant
  const collection = game.collection && { collectionId: game.collection.collectionId, puzzleId: game.collection.puzzleId }
  const algebraic = game.algebraic?.source ? { sudokuPad: game.algebraic.source.code }
    : game.algebraic ? { rules: game.algebraic.rules } : undefined
  const isChaosConstruction = game.grid?.size === 6 && 'noRegions' in game.grid &&
    game.sized?.rules.some(rule => rule.type === 'chaos-construction')
  const hasKillerNonogram = game.variant?.puzzle.rules?.some(rule => rule.type === 'killer-nonogram') ?? false
  const hasValueModifier = game.variant?.puzzle.rules?.some(rule => rule.type === 'doublers' || rule.type === 'halvers' || rule.type === 'nudges') ?? false
  const minesweeper = minesweeperRuleOf(game.sized?.rules)
  const hasShadeRule = Boolean(minesweeper) || (game.variant?.puzzle.rules?.some(rule =>
    rule.type === 'kurodoko' || rule.type === 'colored-groups' || rule.type === 'killer-nonogram') ?? false)
  const shades = game.position.shades ?? '0'.repeat(game.givens.length)
  const hasShadeProgress = hasShadeRule && /[12]/.test(shades)
  const hasMinesweeperProgress = Boolean(minesweeper && (/[1-9]/.test(game.position.entries) || hasShadeProgress))
  const hasProgress = isChaosConstruction && (/[1-9]/.test(game.position.entries) || Object.keys(game.position.regionEdges ?? {}).length > 0)
  const hasSizedFogProgress = Boolean(game.grid && game.sized?.fog && /[1-9]/.test(game.position.entries))
  const hasKillerNonogramProgress = hasKillerNonogram && (/[1-9]/.test(game.position.entries) || hasShadeProgress)
  const hasValueModifierProgress = hasValueModifier && /[12]/.test(game.position.doublerMarks ?? '')
  const baseProgress = hasMinesweeperProgress ? {
    entries: game.position.entries,
    ...(hasShadeProgress && { shades }),
  } : hasKillerNonogramProgress ? {
    entries: game.position.entries,
    ...(hasShadeProgress && { shades }),
  } : hasShadeProgress ? {
    entries: '0'.repeat(game.givens.length), shades,
  } : hasProgress ? {
    entries: game.position.entries,
    ...(game.position.regionEdges && { regionEdges: game.position.regionEdges }),
  } : hasSizedFogProgress ? { entries: game.position.entries } : undefined
  const progress = hasValueModifierProgress ? {
    ...(baseProgress ?? { entries: '0'.repeat(game.givens.length) }),
    ...(game.position.doublerMarks && /[12]/.test(game.position.doublerMarks) && { doublerMarks: game.position.doublerMarks }),
  } : baseProgress
  return {
    version: 1, title: game.title, givens: game.givens, grid: game.grid,
    variant: variant && { id: variant.id, puzzle: { ...variant.puzzle, givens: game.givens }, ...(variant.fog && { fog: variant.fog }), ...(variant.author && { author: variant.author }) },
    collection,
    ...(game.whispersGuide && { whispersGuide: true }),
    ...(game.givenCellColors && { givenCellColors: game.givenCellColors }),
    ...(game.authoredArtwork && { authoredArtwork: game.authoredArtwork }),
    ...(game.twoWrongGivens && { twoWrongGivens: game.twoWrongGivens }),
    ...(progress && { progress }),
    ...(algebraic && { algebraic }),
    ...(game.sized && (game.grid?.size === 6 && 'boxRows' in game.grid
      ? { sixRules: game.sized.rules, ...(game.sized.author && { sixAuthor: game.sized.author }),
        ...(game.sized.fog && { sixFog: game.sized.fog }) }
      : { sizedRules: game.sized.rules, ...(game.sized.author && { sizedAuthor: game.sized.author }),
        ...(game.sized.fog && { sizedFog: game.sized.fog }) })),
  }
}

export function puzzleExportText(game: Game) {
  return `${JSON.stringify({ ...puzzleDefinitionForSharing(game), format: 'sudoku-app-puzzle' }, null, 2)}\n`
}

async function sharingRequest(path: string, definition?: SharedPuzzlePayload, signal?: AbortSignal): Promise<unknown> {
  const timeout = AbortSignal.timeout(20_000)
  let response: Response
  try {
    response = await fetch(`/api/v1/shares${path}`, {
      method: definition ? 'POST' : 'GET', cache: 'no-store',
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      headers: definition ? { 'Content-Type': 'application/json' } : undefined,
      body: definition && JSON.stringify(definition),
    })
  } catch (error) {
    if (signal?.aborted) throw error
    const message = navigator.onLine ? 'Puzzle sharing is unavailable. Try again in a moment.' : 'Connect to the internet to use puzzle links.'
    throw new Error(message)
  }
  if (response.status === 404 && !definition) throw new Error('This puzzle link is unavailable.')
  const data = await response.json().catch(() => null)
  if (!response.ok || !data) throw new Error(data?.error ?? 'Puzzle sharing is unavailable. Try again in a moment.')
  return data
}

export async function publishSharedPuzzle(game: Game, signal?: AbortSignal): Promise<string> {
  const data = await sharingRequest('', puzzleDefinitionForSharing(game), signal) as { id?: unknown }
  if (!isSharedPuzzleId(data.id)) throw new Error('The sharing service did not return a valid link.')
  return data.id
}

export async function downloadSharedPuzzle(id: string, signal?: AbortSignal): Promise<SharedPuzzleDefinition> {
  if (!isSharedPuzzleId(id)) throw new Error('This puzzle link is invalid.')
  return validatePuzzleDefinition(await sharingRequest(`/${id.toLowerCase()}`, undefined, signal), 'link')
}

export function parsePuzzleExport(text: string): SharedPuzzleDefinition {
  let value: unknown
  try { value = JSON.parse(text) }
  catch { throw new Error('This puzzle export is unreadable. Copy it again and try once more.') }
  if (!value || typeof value !== 'object' || Array.isArray(value) || (value as { format?: unknown }).format !== 'sudoku-app-puzzle') {
    throw new Error('This puzzle export uses an unsupported definition.')
  }
  return validatePuzzleDefinition(value)
}

export function isPuzzleExport(text: string) {
  try {
    const value: unknown = JSON.parse(text)
    return Boolean(value && typeof value === 'object' && !Array.isArray(value) && (value as { format?: unknown }).format === 'sudoku-app-puzzle')
  } catch { return false }
}

function validatePuzzleDefinition(value: unknown, source: 'link' | 'export' = 'export'): SharedPuzzleDefinition {
  const unsupported = source === 'link' ? 'This link uses an unsupported puzzle definition.' : 'This puzzle export uses an unsupported definition.'
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(unsupported)
  }
  const data = value as Partial<SharedPuzzlePayload>
  const allowedKeys = [
    'version', 'title', 'givens', 'roll', 'deconstruction', 'variant', 'collection', 'grid', 'algebraic', 'sixRules', 'sixAuthor',
    'sixFog', 'sizedRules', 'sizedAuthor', 'sizedFog', 'whispersGuide', 'givenCellColors', 'authoredArtwork', 'twoWrongGivens',
    'progress',
    ...(source === 'export' ? ['format'] : []),
  ]
  if (Object.keys(data).some(key => !allowedKeys.includes(key))) throw new Error(unsupported)
  const { version, title, givens, roll, deconstruction, variant, collection, grid, algebraic, sixRules, sixAuthor, sixFog, sizedFog: regularFog, whispersGuide,
    givenCellColors, authoredArtwork, twoWrongGivens, progress } = data
  if (deconstruction !== undefined) {
    const code = deconstruction && typeof deconstruction === 'object' && !Array.isArray(deconstruction) &&
      Object.keys(deconstruction).length === 1 && typeof deconstruction.code === 'string' ? deconstruction.code : undefined
    let puzzle: ReturnType<typeof readDeconstructionCode> | undefined
    if (code) {
      try { puzzle = readDeconstructionCode(code) } catch { /* Unsupported source definition. */ }
    }
    const validProgress = progress === undefined || typeof givens === 'string' && validDeconstructionPosition(progress, givens)
    if (version !== 1 || typeof title !== 'string' || !title.trim() || title.length > 72 || !code || !puzzle ||
      !isDeconstructionText(givens) || puzzle.givens !== givens || !validProgress ||
      Object.keys(data).some(key => !['version', 'title', 'givens', 'deconstruction', 'progress', ...(source === 'export' ? ['format'] : [])].includes(key))) {
      throw new Error(unsupported)
    }
    return { version, title, givens, deconstruction: { code }, ...(progress && { progress }) }
  }
  if (roll !== undefined) {
    let matches = false
    const code = roll && typeof roll === 'object' && !Array.isArray(roll) && Object.keys(roll).length === 1 &&
      typeof roll.code === 'string' ? roll.code : undefined
    if (code && isRollPositionText(givens)) {
      try { matches = readRollCode(code).position.digits.join('') === givens } catch { matches = false }
    }
    if (version !== 1 || typeof title !== 'string' || !title.trim() || title.length > 72 || !code ||
      !isRollPositionText(givens) || !matches ||
      Object.keys(data).some(key => !['version', 'title', 'givens', 'roll', ...(source === 'export' ? ['format'] : [])].includes(key))) {
      throw new Error(unsupported)
    }
    return { version, title, givens, roll: { code } }
  }
  const legacy = sixRules !== undefined || sixAuthor !== undefined || sixFog !== undefined
  const sizedRules = legacy ? sixRules : data.sizedRules
  const sizedAuthor = legacy ? sixAuthor : data.sizedAuthor
  const sizedFog = legacy ? sixFog : regularFog
  if (version !== 1 || typeof title !== 'string' || !title.trim() || title.length > 72 ||
    (grid !== undefined && (!isSizedGrid(grid) || variant !== undefined)) || !isGridText(givens, grid ?? CLASSIC_GRID) ||
    (algebraic !== undefined && (grid?.size !== 4 || !validSharedAlgebraic(algebraic))) ||
    (legacy && (grid?.size !== 6 || data.sizedRules !== undefined || data.sizedAuthor !== undefined || data.sizedFog !== undefined)) ||
    (grid && (grid.size !== 4 || 'regions' in grid) && sizedRules === undefined) ||
    (sizedRules !== undefined && (!grid || algebraic !== undefined || !isSizedRuleList(sizedRules, grid) ||
      (grid.size === 4 && !('regions' in grid) && !sizedRules.length))) ||
    (sizedAuthor !== undefined && (!sizedRules || !isSizedRuleAuthor(sizedAuthor))) ||
    (sizedFog !== undefined && (!grid || !sizedRules || !isFogDefinition(sizedFog, grid.size))) ||
    (progress !== undefined && !validSharedProgress(progress, givens, grid, sizedRules,
      Boolean(grid?.size === 6 && 'noRegions' in grid && sizedRules?.some(rule => rule.type === 'chaos-construction')), variant,
      Boolean(sizedFog))) ||
    (variant !== undefined && (!hasOnlyKeys(variant, ['id', 'puzzle', 'fog', 'author']) || !isPuzzleVariantId(variant.id) ||
      variant.author !== undefined && (typeof variant.author !== 'string' || !variant.author.length || variant.author.length > 72) ||
      !isPlayablePuzzle(variant.id, variant.puzzle, variant.fog) || variant.puzzle.givens !== givens)) ||
    (whispersGuide !== undefined && (whispersGuide !== true || variant?.id !== 'whispers' || !whispersLinkCounts(variant.puzzle))) ||
    (givenCellColors !== undefined && (variant?.fog !== undefined ||
      !validGivenCellColors(givenCellColors, variant, grid))) ||
    (authoredArtwork !== undefined && ((grid === undefined && variant?.fog !== undefined) ||
      !validAuthoredArtwork(authoredArtwork))) ||
    (twoWrongGivens !== undefined && (grid !== undefined || variant !== undefined || algebraic !== undefined ||
      sizedRules !== undefined || !validTwoWrongGivens(twoWrongGivens, givens) ||
      twoWrongGivens.confirmedPair === undefined && progress !== undefined)) ||
    (collection !== undefined && !isCollectionReference(collection))) {
    throw new Error(unsupported)
  }
  return { version, title, givens, variant, collection, grid, sizedRules, sizedAuthor, ...(sizedFog && { sizedFog }),
    ...(algebraic && { algebraic }), ...(whispersGuide && { whispersGuide }), ...(givenCellColors && { givenCellColors }),
    ...(authoredArtwork && { authoredArtwork }), ...(twoWrongGivens && { twoWrongGivens }), ...(progress && { progress }) }
}

function validSharedProgress(value: unknown, givens: string, grid: SizedGrid | undefined, sizedRules: unknown, chaos: boolean,
  variant: SharedPuzzleDefinition['variant'], sizedFog: boolean): value is NonNullable<SharedPuzzleDefinition['progress']> {
  const rules = variant?.puzzle?.rules
  const kurodokoRules = Array.isArray(rules) ? rules.filter((rule): rule is Extract<NonNullable<VariantGame['puzzle']['rules']>[number], { type: 'kurodoko' }> =>
    Boolean(rule && typeof rule === 'object' && rule.type === 'kurodoko' && Array.isArray(rule.clueCells))) : []
  const coloredGroupsRules = Array.isArray(rules) ? rules.filter((rule): rule is Extract<NonNullable<VariantGame['puzzle']['rules']>[number], { type: 'colored-groups' }> =>
    Boolean(rule && typeof rule === 'object' && rule.type === 'colored-groups' && Array.isArray(rule.clueCells))) : []
  const killerNonogramRules = Array.isArray(rules) ? rules.filter((rule): rule is Extract<NonNullable<VariantGame['puzzle']['rules']>[number], { type: 'killer-nonogram' }> =>
    Boolean(rule && typeof rule === 'object' && rule.type === 'killer-nonogram')) : []
  const minesweeperRules = Array.isArray(sizedRules) ? sizedRules.filter(rule =>
    Boolean(rule && typeof rule === 'object' && !Array.isArray(rule) && (rule as { type?: unknown }).type === 'minesweeper')) : []
  if (minesweeperRules.length === 1 && grid?.size === 6 && 'boxRows' in grid && grid.boxRows === 2 && grid.boxColumns === 3 &&
    value && typeof value === 'object' && !Array.isArray(value)) {
    const progress = value as Record<string, unknown>
    const entries = progress.entries
    const shades = progress.shades
    const clearCells = (minesweeperRules[0] as { clearCells?: unknown }).clearCells
    if (!hasOnlyKeys(progress, ['entries', 'shades']) || !isGridText(entries, grid) ||
      [...entries].some((digit, cell) => givens[cell] !== '0' && digit !== '0') ||
      shades !== undefined && (typeof shades !== 'string' || !/^[012]{36}$/.test(shades) ||
        Array.isArray(clearCells) && clearCells.some(cell => shades[Number(cell)] === '2')) ||
      !/[1-9]/.test(entries) && !(typeof shades === 'string' && /[12]/.test(shades))) return false
    return true
  }
  const valueModifierRule = Array.isArray(rules) && rules.some(rule => rule && typeof rule === 'object' &&
    (rule.type === 'doublers' || rule.type === 'halvers' || rule.type === 'nudges'))
  if (valueModifierRule && givens.length === 81 && value && typeof value === 'object' && !Array.isArray(value)) {
    const progress = value as Record<string, unknown>
    const entries = progress.entries
    const shades = progress.shades
    const doublerMarks = progress.doublerMarks
    const hasShadeRule = Array.isArray(rules) && rules.some(rule => rule && typeof rule === 'object' &&
      ['aqre', 'kurodoko', 'colored-groups', 'killer-nonogram'].includes(String(rule.type)))
    if (!hasOnlyKeys(progress, ['entries', 'shades', 'doublerMarks']) || typeof entries !== 'string' || !/^[0-9]{81}$/.test(entries) ||
      [...entries].some((digit, cell) => givens[cell] !== '0' && digit !== '0') ||
      shades !== undefined && (!hasShadeRule || typeof shades !== 'string' || !/^[012]{81}$/.test(shades) || !/[12]/.test(shades)) ||
      doublerMarks !== undefined && (typeof doublerMarks !== 'string' || !/^[012]{81}$/.test(doublerMarks) || !/[12]/.test(doublerMarks)) ||
      !/[1-9]/.test(entries) && !(typeof shades === 'string' && /[12]/.test(shades)) &&
        !(typeof doublerMarks === 'string' && /[12]/.test(doublerMarks))) return false
    return true
  }
  if (killerNonogramRules.length === 1 && kurodokoRules.length === 0 && coloredGroupsRules.length === 0 &&
    givens.length === 81 && value && typeof value === 'object' && !Array.isArray(value)) {
    const progress = value as Record<string, unknown>
    const entries = progress.entries
    const shades = progress.shades
    if (!hasOnlyKeys(progress, ['entries', 'shades']) || typeof entries !== 'string' || !/^[0-9]{81}$/.test(entries) ||
      [...entries].some((digit, cell) => givens[cell] !== '0' && digit !== '0') ||
      shades !== undefined && (typeof shades !== 'string' || !/^[012]{81}$/.test(shades) || !/[12]/.test(shades)) ||
      !/[1-9]/.test(entries) && !(typeof shades === 'string' && /[12]/.test(shades))) return false
    return true
  }
  const hasOneShadeRule = (kurodokoRules.length === 1 && coloredGroupsRules.length === 0) ||
    (coloredGroupsRules.length === 1 && kurodokoRules.length === 0)
  if (hasOneShadeRule && givens.length === 81 && value && typeof value === 'object' && !Array.isArray(value)) {
    const progress = value as Record<string, unknown>
    const shades = progress.shades
    if (!hasOnlyKeys(progress, ['entries', 'shades']) || progress.entries !== '0'.repeat(givens.length) ||
      typeof shades !== 'string' || !/^[012]{81}$/.test(shades) || !/[12]/.test(shades) ||
      kurodokoRules.length === 1 && kurodokoRules[0].clueCells.some(cell => shades[cell] === '2')) return false
    return true
  }
  if (sizedFog && grid && value && typeof value === 'object' && !Array.isArray(value)) {
    const progress = value as Record<string, unknown>
    const entries = progress.entries
    return hasOnlyKeys(progress, ['entries']) && isGridText(entries, grid) && /[1-9]/.test(entries) &&
      [...entries].every((digit, cell) => givens[cell] === '0' || digit === '0')
  }
  if (!chaos || grid?.size !== 6 || !('noRegions' in grid) || !value || typeof value !== 'object' || Array.isArray(value)) return false
  const progress = value as Record<string, unknown>
  if (Object.keys(progress).some(key => !['entries', 'regionEdges'].includes(key)) ||
    !isGridText(progress.entries, grid) || [...String(progress.entries)].some((digit, cell) => givens[cell] !== '0' && digit !== '0')) return false
  return progress.regionEdges === undefined || validChaosRegionEdgeMarks(progress.regionEdges, grid.size)
}

function hasOnlyKeys(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).every(key => keys.includes(key)))
}

function validSharedAlgebraic(value: unknown): value is NonNullable<SharedPuzzleDefinition['algebraic']> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== 1) return false
  return 'sudokuPad' in value ? isSizedSudokuPadCode(value.sudokuPad) : 'rules' in value && isAlgebraicCageList(value.rules)
}
