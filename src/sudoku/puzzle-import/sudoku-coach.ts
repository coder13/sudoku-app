import { readCoachCosmeticLineArtwork, readReviewedCoachArtwork, reviewedCoachFillTitle, validAuthoredArtwork } from '../authored-artwork.ts'
import type { AuthoredMark } from '../authored-artwork.ts'
import { readReviewedCoachCrust } from './coach-crust.ts'
import { readReviewedCoachRowEquations } from './coach-row-equation.ts'
import { readCoachFractionalRegions } from '../coach-fractional-regions.ts'
import { readReviewedCoachAqre } from './coach-aqre.ts'
import { readReviewedCoachTextClues } from './coach-text-clues.ts'
import { readReviewedCoachBoxlessNine } from './coach-boxless-nine.ts'
import { readReviewedCoachEntropyGroupOrder } from '../coach-entropy-group-order.ts'
import { readReviewedCoachEntropyBreaks } from '../coach-entropy-breaks.ts'
import { coachNonogramRules } from '../coach-nonogram.ts'
import { coachSkyscrapersRules } from '../coach-skyscrapers.ts'
import { readCoachKillerNonogram } from './coach-killer-nonogram.ts'
import { readCoachTwoWrongGivens } from './coach-two-wrong-givens.ts'
import { parseCoachEntropyWindowGroups } from '../entropy-window-groups.ts'
import { coachConnectedLines, coachConsecutiveRuns } from '../coach-lines.ts'
import { readCoachColouredLines } from '../coach-coloured-lines.ts'
import { readReviewedCoachTerrain } from './coach-terrain.ts'
import { isCoachWhispersGuide } from '../coach-whispers-guide.ts'
import type { SizedConstraintRule, SizedDifferenceRule, SizedLabeledDotsRule, VariantPuzzle, VariantRule } from '../engine.ts'
import { isFogDefinition, type FogDefinition } from '../fog.ts'
import { normalizeGivens } from '../formats.ts'
import { EMPTY } from '../game.ts'
import { CLASSIC_GRID, connectedGridCells, FIVE_BOXLESS_GRID, gridCellsShareEdge, gridRegionIndex, isGridText, isJigsawGrid, isJigsawSize, isRectangularSize, MINI_GRID, NINE_BOXLESS_GRID, rectangularGridFromRegions, regionsFromMembership, SEVEN_BOXLESS_GRID, SIX_BOXLESS_GRID, type JigsawGrid, type SizedGrid } from '../grid.ts'
import { isHexColor, isImportedColor, validGivenCellColors, validImportedCellColors, type CandidateColors, type ImportedCellColors } from '../imported-colors.ts'
import { readCoachQuickDraw } from '../imported-drawings.ts'
import { createImportedFutoshiki } from '../../futoshiki/imported.ts'
import { createImportedCalcudoku } from '../../calcudoku/imported.ts'
import { isCoachStandaloneLine, readCoachStandaloneLine } from '../coach-standalone-lines.ts'
import { readCoachStandaloneExclusions } from '../coach-standalone-exclusions.ts'
import { readCoachStandaloneExtrema } from '../coach-standalone-extrema.ts'
import type { CageOperator } from '../../calcudoku/engine.ts'
import type { LatinParity } from '../../latin/parity.ts'
import type { LatinKropki, LatinKropkiLayer } from '../../latin/kropki.ts'
import type { LatinDiagonal } from '../../latin/diagonals.ts'
import { emptyNumberPosition, type NumberPosition } from '../../number-puzzles/progress.ts'
import { insideGridColumns, validInsideGridRows } from '../inside-grid.ts'
import { validLetteredQuadruples } from '../lettered-quadruples.ts'
import { decodeLegacyCoach, type LegacyCoachVersion } from '../legacy-coach.ts'
import type { OutsideSide } from '../outside-clues.ts'
import { closedRegionSumCells, regionIndex } from '../region-sum.ts'
import { isSizedRuleList } from '../sized-rule-game.ts'
import { cellsShareEdge } from '../variants.ts'
import { fetchPublishedExport } from './published-link.ts'
import { MAX_DECODED_LENGTH, MAX_IMPORT_LENGTH, hasData, hasMiniBoxes, jigsawLayoutError, makeImportedPuzzle, parseJSON, readRegions, record, sourceHash, sourceHashPrefix } from './shared.ts'
import type { ImportResult, PuzzleImporter } from './types.ts'

const BASE32HEX = '0123456789abcdefghijklmnopqrstuv'
const COACH_BASE62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'
const COACH_CODE = /^SCv([0-9]+)_([0-9]+)_/i
const COACH_WHOLE_PROGRESS = /^32_/
const LEGACY_COACH_CODE = /^SCv([3-6])_/i
const MAX_COACH_PROGRESS_LENGTH = 1_048_576
const COACH_PUZZLE_TOO_LARGE = 'This Sudoku Coach puzzle is too large.'
const COACH_COLLECTION_LINK = /^\/(?:[a-z]{2}\/)?collections\/((?:[a-z0-9-]{1,64}\/){0,3}[a-z0-9-]{1,64})\/s\/([A-Za-z0-9]{1,16})\/?$/
// Retain the 5NW source's visible fills only for the exact reviewed export.
const coachRomeoAndJulietExport = '3582ebf36e054ed53bce1b471d1498a1da51c2af52102146782478564ab4c2d9'
// The reviewed Mini Jigsaw source describes regions that wrap over both board axes.
// Region geometry alone cannot distinguish this topology from ordinary authored regions.
const coachWrappedJigsawExport = '0b2943873942f7ae5b388d0acb2534a5d241a64fb039619115364e6d461ebed3'
// The original 7×7 Skyscrapers puzzle stores its outside clues as cosmetic text.
// Its exact export is enough to establish the meaning when users paste the code
// directly, without the author description supplied by the short-link resolver.
const coachSkyscrapersExport = '77df0b423fed7df15eebccd55543055af4d3b648d5cfaad950098cdaa16879d2'
// The original 6×6 Nonogram also states the rule in its published description.
// Recognize only that exact export when users paste its puzzle code directly.
const coachNonogramExport = 'a93ddbfd210363b5c78ca7ed2fec53a12eaa5d79a99c17a49ce2c534bb3ffb3c'
// DLeM's author description defines its outside digits as first-three-cell
// membership clues. Its zero-valued Little Killer layers only draw arrows.
const coachInsideDigitGroupsExport = '3b05826519fdda35c4c377ed03d4b3ed946cd7c3a63ef64ec46c31caf04d5675'
const coachInsideDigitGroupsSolution = '678243195953718624142965738487531962365492871291876453826157349534689217719324586'
// Exact published exports whose cosmetic shapes and labels encode gameplay rules.
const coachRowIndexerExport = '633e495543d93fb0fc593b64763d219038942e52fccfb6b2ae25b36cba36e500'
const coachBorderSumExport = 'a97e8a9e2f4a951542abc69ed463c8ffec6e11505677f16880f604a317b8c0e2'
const coachSandwichRegionExport = '2baa8ee0eee5380072a3b47f0ae8cd57eddf3ca4b62c163eb0e5f7cb6d068f4e'
const coachSandwichRegionPublishedSolution = '692587143721843965945361287518692734174238659867425391386159472439716528253974816'
const coachThreeLineExport = '5adf6878b6e39cb48a7fd70d2e3ff005f3e4ce30c26f19389a8f6638251644bc'
// Ghje encodes its overlapping 3×3 houses and marks each house center in gray.
const coachBoxlessExtraHousesExport = '12dc759375ab1f855feb38e60bca08806e503a203389215d09bba7598005766a'
const coachThreeLinePublishedSolution = '478263195653491872192758634345827961829316547716945283984172356267539418531684729'
const COACH_FIELDS = new Set([
  'gridSize', 'givenDigits', 'regions', 'givenConstraints', 'meta', 'metaSolver', 'colours',
  'constructorPreviewDigits', 'constructorConstructionParameters', 'quickDrawLineSegments', 'quickDrawSymbols', 'cells', 'acid', 'givenColours', 'user_like',
])
const COACH_PROGRESS_FIELDS = new Set(['userDigits', 'userCellCandidates', 'userBoxCandidates', 'userColours', 'userCellCandidatesColours'])
const COACH_DRAWINGS = ['quickDrawLineSegments', 'quickDrawSymbols', 'cells']

function decodeCoachPathCode(code: string) {
  try {
    return decodeURIComponent(code)
  } catch {
    throw new Error('This Sudoku Coach code could not be opened. Copy the full puzzle code and try again.')
  }
}

const CLUE_STYLING = new Set(['opacity', 'colour', 'shapeSize', 'borderColour', 'borderThickness'])
const LINE_STYLING = new Set(['colour', 'colourSync', 'lineThickness', 'lineEndOffset', 'borderColour', 'borderThickness', 'opacity'])
const COACH_CONSTRAINT_TYPES = new Set([
  'diagonalNegative', 'diagonalPositive', 'antiKnight', 'antiKing', 'nonconsecutive', 'twoCellSum',
  'thermometer', 'arrow', 'pillArrow', 'whisper', 'betweenLine', 'lockoutLine', 'renban', 'entropicLine',
  'modularLine', 'consecutiveLine', 'palindromeLine', 'regionSumLine', 'oddEven', 'odd', 'even', 'minimum',
  'maximum', 'difference', 'ratio', 'greaterLess', 'cage', 'cosmeticCage', 'quadruple', 'sandwich',
  'littleKiller', 'fog', 'cosmeticLine', 'cosmeticShape', 'cosmeticText', 'globalEntropy', 'region',
])
const BULB_STYLING = new Set(['bulbSize', 'bulbBorderThickness', 'bulbBorderColour', 'bulbFillColour'])
function unsupportedClueStyling(settings: unknown) {
  return hasData(settings) && (!record(settings) || Object.keys(settings).some(key => !CLUE_STYLING.has(key)))
}

function readCoachDigitRestrictions(constraint: Record<string, unknown>): VariantRule[] {
  const invalid = new Error('This Sudoku Coach shape layer has unsupported or invalid digit restrictions.')
  const settings = constraint.settings
  if (Object.keys(constraint).some(key => !['id', 'type', 'segments', 'settings'].includes(key)) ||
    hasData(settings) && !record(settings) ||
    record(settings) && (settings.gridSnapToCorners === true || settings.gridSnapToEdges === true ||
      Object.keys(settings).some(key => !['gridSnapToCentres', 'gridSnapToCorners', 'gridSnapToEdges', 'shapeSize', 'opacity', 'colour', 'borderColour', 'borderThickness'].includes(key))) ||
    !Array.isArray(constraint.segments) || !constraint.segments.length) throw invalid
  const groups = new Map<'circle' | 'cross' | 'square', number[]>([['circle', []], ['cross', []], ['square', []]])
  for (const segment of constraint.segments) {
    if (!record(segment) || Object.keys(segment).some(key => !['cells', 'parameters'].includes(key)) ||
      !Array.isArray(segment.cells) || segment.cells.length !== 1 ||
      !Array.isArray(segment.cells[0]) || segment.cells[0].length !== 2 || !record(segment.parameters) ||
      Object.keys(segment.parameters).some(key => key !== 'shape') ||
      !['circle', 'cross', 'square'].includes(String(segment.parameters.shape))) throw invalid
    const [column, row] = segment.cells[0]
    if (typeof column !== 'number' || typeof row !== 'number' ||
      ![column, row].every(value => Number.isInteger(value - .5) && value >= .5 && value <= 8.5)) throw invalid
    groups.get(segment.parameters.shape as 'circle' | 'cross' | 'square')!.push((row - .5) * 9 + column - .5)
  }
  const cells = [...groups.values()].flat()
  if (new Set(cells).size !== cells.length || [...groups.values()].some(group => !group.length)) throw invalid
  return [...groups].map(([shape, cells]) => ({ type: 'digit-restriction', shape, cells,
    digits: shape === 'circle' ? [1, 2, 3] : shape === 'cross' ? [4, 5, 6, 7] : [8, 9] }))
}

function decodeBase32Hex(text: string) {
  const bytes = new Uint8Array(Math.floor(text.length * 5 / 8))
  let bits = 0
  let buffer = 0
  let offset = 0
  for (const letter of text.toLowerCase()) {
    const value = BASE32HEX.indexOf(letter)
    if (value < 0) throw new Error('This Sudoku Coach code contains an invalid character.')
    buffer = (buffer << 5) | value
    bits += 5
    if (bits >= 8) {
      bits -= 8
      bytes[offset++] = (buffer >>> bits) & 255
    }
  }
  if (bits >= 5 || (buffer & ((1 << bits) - 1))) throw new Error('This Sudoku Coach code is incomplete.')
  return bytes
}

async function inflate(bytes: Uint8Array<ArrayBuffer>, limit = MAX_DECODED_LENGTH) {
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate')).getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  const chunks: string[] = []
  let length = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      length += value.byteLength
      if (length > limit) throw new Error(COACH_PUZZLE_TOO_LARGE)
      chunks.push(decoder.decode(value, { stream: true }))
    }
    return chunks.join('') + decoder.decode()
  } finally {
    await reader.cancel().catch(() => {})
  }
}

export async function decodeSudokuCoachPayload(code: string): Promise<Record<string, unknown>> {
  if (code.length > MAX_IMPORT_LENGTH) throw new Error('Paste one puzzle at a time.')
  const compact = code.replace(/\s+/g, '')
  if (COACH_CODE.test(compact) || LEGACY_COACH_CODE.test(compact) || COACH_WHOLE_PROGRESS.test(compact)) code = compact
  const legacy = LEGACY_COACH_CODE.exec(code)
  if (legacy) return decodeLegacyCoach(code.slice(legacy[0].length), legacy[1] as LegacyCoachVersion, MAX_DECODED_LENGTH)
  const wholeProgress = COACH_WHOLE_PROGRESS.exec(code)
  const prefix = COACH_CODE.exec(code)
  if (!wholeProgress && (!prefix || prefix[1] !== '7' || prefix[2] !== '32')) {
    throw new Error('This Sudoku Coach code uses an unsupported format. Copy the puzzle from Sudoku Coach and try again.')
  }
  const bytes = decodeBase32Hex(code.slice((wholeProgress ?? prefix)![0].length))
  const limit = wholeProgress ? MAX_COACH_PROGRESS_LENGTH : MAX_DECODED_LENGTH
  let text: string
  try {
    text = await inflate(bytes, limit)
  } catch (error) {
    if (error instanceof Error && error.message === COACH_PUZZLE_TOO_LARGE) throw error
    throw new Error('This Sudoku Coach code could not be opened. Copy the full puzzle code and try again.')
  }
  let data = parseJSON(text, 'Sudoku Coach', limit)
  if (wholeProgress) {
    const invalid = () => new Error('This Sudoku Coach progress has an invalid puzzle snapshot.')
    if (!record(data) || typeof data.i !== 'number' || !Number.isSafeInteger(data.i) ||
      !Array.isArray(data.a) || data.i < 0 || data.i >= data.a.length || typeof data.a[data.i] !== 'string') throw invalid()
    let snapshot: unknown
    try { snapshot = parseJSON(data.a[data.i], 'Sudoku Coach') }
    catch { throw invalid() }
    if (!record(snapshot) || snapshot.version !== 7) throw invalid()
    const puzzle = { ...snapshot }
    delete puzzle.version
    data = puzzle
  }
  if (!record(data)) throw new Error('This Sudoku Coach puzzle is unreadable.')
  return data
}

async function decodeCoach(code: string): Promise<Record<string, unknown>> {
  const data = await decodeSudokuCoachPayload(code)
  for (const [key, value] of Object.entries(data)) {
    if (!COACH_FIELDS.has(key) && !COACH_PROGRESS_FIELDS.has(key) && hasData(value)) {
      throw new Error(`This Sudoku Coach puzzle uses an unsupported field (${key}).`)
    }
  }
  if (data.givenConstraints !== undefined && !Array.isArray(data.givenConstraints)) {
    throw new Error('This Sudoku Coach puzzle has invalid rules.')
  }
  if (data.colours !== undefined && (!Array.isArray(data.colours) || data.colours.length > COACH_BASE62.length ||
    data.colours.some(colour => typeof colour !== 'string' || !colour))) {
    throw new Error('This Sudoku Coach puzzle has an invalid color palette.')
  }
  if (data.givenColours !== undefined && typeof data.givenColours !== 'string') {
    throw new Error('This Sudoku Coach puzzle has invalid authored colors.')
  }
  for (const field of COACH_PROGRESS_FIELDS) {
    if (data[field] !== undefined && typeof data[field] !== 'string') {
      throw new Error(`This Sudoku Coach progress has an invalid ${field} value.`)
    }
  }
  return data
}

type CoachTypedDeclaration = { globalEntropy: true; adjacentTotals: readonly [7, 13] }
  | { cageTotals: readonly [number, number] }
  | { noAdjacentRatioTwo: true }
type CoachPublication = {
  hasAuthorInstructions: boolean
  title?: string
  authoredSolution?: string
  solution?: string
  authoredRule?: 'x-sum' | 'all-black-dots' | 'line-colours' | 'mirrored-renban' | 'quad-arrows' | 'partial-regions' | 'boxless-extra-houses' | 'inside-grid' | 'lettered-quadruples' | 'neighbor-match' | 'magic-square' | 'unknown-cage-sums' | 'distant-neighbors' | 'entropic-breaks' | 'entropic-group-order' | 'entropy-window-groups' | 'aqre-snake' | 'xv-empty-cosmetic-cage' | 'aqre-plus' | 'reviewed-artwork' | 'wrapped-regions' | 'sized-nonogram' | 'sized-skyscrapers' | 'sized-entropic-runaround' | 'sized-ratio-free-zone' | 'row-indexer' | 'border-sum' | 'sandwich-region' | 'tunnel-thermometer' | 'killer-nonogram'
  declaredRules?: CoachTypedDeclaration
  whispersGuide?: true
}

function isCoachTypedDeclaration(value: unknown): value is CoachTypedDeclaration {
  if (!record(value)) return false
  if (Object.keys(value).length === 1 && Array.isArray(value.cageTotals) && value.cageTotals.length === 2) {
    const [first, second] = value.cageTotals
    return [first, second].every(sum => Number.isInteger(sum) && sum >= 1 && sum <= 45) && first !== second
  }
  if (Object.keys(value).length === 1 && value.noAdjacentRatioTwo === true) return true
  return Object.keys(value).length === 2 && value.globalEntropy === true &&
    Array.isArray(value.adjacentTotals) && value.adjacentTotals.length === 2 &&
    value.adjacentTotals[0] === 7 && value.adjacentTotals[1] === 13
}

const tunnelThermometerCoachExport = '4eb3adbabca5a15df20ccc0ba1382e6fd9985ab6de64e872d4e33ed3dc94c5a7'
const tunnelThermometerSolution = '912745386638912745574638912291574638863291574457863291129457863386129457745386129'
const coachRatioFreeZoneExport = '65f14bc175f4eee667d04eedf8157510caf2963b26614515bd37e2ca82e662b4'
const magicSquareCoachExport = '4de7af4ee0071d371302535620f15328e3ca59ca121e142e71e53bf025951f07'
const unknownCageSumsCoachExport = 'c9b4e2692c037851140027b3f59b7c5ed6706dadfbcf049d01a9973bf74dcb8b'
const unknownCageSumsPublishedSolution = '513879462296154378748623591635291784127348659489567123851936247972415836364782915'
const distantNeighborsCoachExport = '218c74ffea2442270e3873b0e44919ba2be1da43eed50bb104095491508349c1'
// The published AsnF instructions name these authored cosmetic labels as X-Sums.
// Restrict that interpretation to the exact reviewed export, since raw text is otherwise ambiguous.
const authoredAsnFXSumsCoachExport = '40049b467057c5860aea9fd909abd6eba8f1ea3694287117fec71a35041fe259'
// E9uu's exact source export stores its X-Sum totals as cosmetic text.
const authoredE9uuXSumsCoachExport = '9187c347e30b5b85ab6b13e0224dcaf72337b2ea3117030ae995adbd7ca6cb97'
const coachE9uuXSumsSolution = '342651516243435126621435263514154362'
// K95q's description supplies the complete-black-dot rule, which is absent
// from the copied SCv7 payload. Recognize only this reviewed source fingerprint.
const allBlackDotsCoachExport = 'd23c1148acfca2fe7c543a29fc3c4b52bd1aa70d9287fab8088333239d54d4e0'

async function coachConstraintPrefixHash(code: string, data: Record<string, unknown>, count: number) {
  return sourceHashPrefix(code, data, count)
}

async function readCoachInsideDigitGroups(code: string, data: Record<string, unknown>) {
  if (!Array.isArray(data.givenConstraints) || data.givenConstraints.length < 3 ||
    await coachConstraintPrefixHash(code, data, 3) !== coachInsideDigitGroupsExport) return
  const invalid = () => new Error('The Symmetrical Inside export does not match its reviewed outside-digit clues.')
  if (data.gridSize !== 9) throw invalid()
  const [arrows, labels, renbans] = data.givenConstraints
  if (!record(arrows) || arrows.type !== 'littleKiller' || Object.keys(arrows).sort().join(',') !== 'id,segments,settings,type' ||
    !record(arrows.settings) || Object.keys(arrows.settings).length !== 0 || !Array.isArray(arrows.segments) ||
    !record(labels) || labels.type !== 'cosmeticText' || Object.keys(labels).sort().join(',') !== 'id,segments,settings,type' ||
    !record(labels.settings) || Object.keys(labels.settings).sort().join(',') !== 'textSize' || labels.settings.textSize !== 55 ||
    !Array.isArray(labels.segments) || !record(renbans) || renbans.type !== 'renban' ||
    Object.keys(renbans).sort().join(',') !== 'id,segments,settings,type' ||
    !record(renbans.settings) || Object.keys(renbans.settings).length !== 0 ||
    !Array.isArray(arrows.segments) || arrows.segments.length !== 10 || labels.segments.length !== arrows.segments.length ||
    data.regions !== undefined && (!Array.isArray(data.regions) || data.regions.length !== 0)) throw invalid()

  const arrowAt = new Map<string, number[]>()
  const artwork: AuthoredMark[] = []
  for (const segment of arrows.segments) {
    if (!record(segment) || Object.keys(segment).sort().join(',') !== 'cells,parameters' ||
      !Array.isArray(segment.cells) || segment.cells.length !== 1 || !Array.isArray(segment.cells[0]) ||
      segment.cells[0].length !== 2 || !segment.cells[0].every(value => Number.isInteger(value) && value >= -1 && value <= 9) ||
      !record(segment.parameters) || Object.keys(segment.parameters).sort().join(',') !== 'positive,value' ||
      typeof segment.parameters.positive !== 'boolean' || segment.parameters.value !== 0) throw invalid()
    const [x, y] = segment.cells[0] as number[]
    if (x >= 0 && x < 9 && y >= 0 && y < 9) throw invalid()
    const inside = (row: number, column: number) => row >= 0 && row < 9 && column >= 0 && column < 9
    let dr = segment.parameters.positive ? -1 : 1, dc = 1
    if (!inside(y + dr, x + dc)) { dr = -dr; dc = -dc }
    if (!inside(y + dr, x + dc)) throw invalid()
    const cells: number[] = []
    for (let offset = 0; offset < 3; offset++) {
      const row = y + dr * (offset + 1), column = x + dc * (offset + 1)
      if (!inside(row, column)) throw invalid()
      cells.push(row * 9 + column)
    }
    arrowAt.set(`${x},${y}`, cells)
    artwork.push({
      type: 'arrow',
      points: [[x + .5, y + .5], ...cells.map(cell => [cell % 9 + .5, Math.floor(cell / 9) + .5] as [number, number])],
      thickness: .06,
      color: 'board-ink',
    })
  }
  if (arrowAt.size !== arrows.segments.length) throw invalid()

  const outsideRules: SizedConstraintRule[] = []
  for (const segment of labels.segments) {
    if (!record(segment) || Object.keys(segment).sort().join(',') !== 'cells,parameters' ||
      !Array.isArray(segment.cells) || segment.cells.length !== 1 || !Array.isArray(segment.cells[0]) ||
      segment.cells[0].length !== 2 || !record(segment.parameters) ||
      Object.keys(segment.parameters).sort().join(',') !== 'text' ||
      typeof segment.parameters.text !== 'string' || !/^[1-9]{1,3}$/.test(segment.parameters.text)) throw invalid()
    const [x, y] = segment.cells[0] as number[]
    if (typeof x !== 'number' || typeof y !== 'number' || !Number.isInteger(x - .5) || !Number.isInteger(y - .5)) throw invalid()
    const cells = arrowAt.get(`${x - .5},${y - .5}`)
    if (!cells) throw invalid()
    const inwardRow = Math.floor(cells[1] / 9) - Math.floor(cells[0] / 9)
    const inwardColumn = cells[1] % 9 - cells[0] % 9
    const direction = inwardRow < 0
      ? inwardColumn < 0 ? 'north-west' : 'north-east'
      : inwardColumn < 0 ? 'south-west' : 'south-east'
    const clue = segment.parameters.text
    const [dr, dc] = direction === 'north-east' ? [-1, 1] : direction === 'south-east' ? [1, 1]
      : direction === 'south-west' ? [1, -1] : [-1, -1]
    const rayCells: number[] = []
    for (let row = Math.floor(cells[0] / 9), column = cells[0] % 9;
      row >= 0 && row < 9 && column >= 0 && column < 9; row += dr, column += dc) rayCells.push(row * 9 + column)
    const firstThreeDigits = [...new Set(Array.from(clue, Number))]
    outsideRules.push({ type: 'outside-text', direction, cells: rayCells, label: clue, firstThreeDigits })
    for (const digit of firstThreeDigits) {
      outsideRules.push({ type: 'digit-count', cells, digit, minimum: 1 })
    }
    arrowAt.delete(`${x - .5},${y - .5}`)
  }
  if ([...arrowAt.keys()].length !== 0) throw invalid()
  const renbanRules = readCoachRules([renbans], { grid: CLASSIC_GRID })
  if (renbanRules.length !== 7 || renbanRules.some(rule => rule.type !== 'renban')) throw invalid()
  const rules = [...renbanRules, ...outsideRules, ...readCoachRules(data.givenConstraints.slice(3), { grid: CLASSIC_GRID })]
  if (!isSizedRuleList(rules, CLASSIC_GRID)) throw invalid()
  const givens = data.givenDigits === undefined ? '0'.repeat(81) : data.givenDigits
  if (typeof givens !== 'string' || !/^[0-9]{81}$/.test(givens)) throw invalid()
  return { givens, grid: CLASSIC_GRID, sizedRules: rules, authoredArtwork: artwork,
    authoredSolution: coachInsideDigitGroupsSolution, authoredSolutionOnly: true as const }
}

async function readCoachMagicSquare(code: string, data: Record<string, unknown>) {
  if (!Array.isArray(data.givenConstraints) || data.givenConstraints.length < 1 ||
    await coachConstraintPrefixHash(code, data, 1) !== magicSquareCoachExport || data.gridSize !== 9) return
  const [layer] = data.givenConstraints
  if (!record(layer) || layer.type !== 'cage' || !Array.isArray(layer.segments) || layer.segments.length !== 13) return
  const unnumbered = layer.segments.filter(segment => record(segment) && record(segment.parameters) &&
    Object.keys(segment.parameters).length === 0)
  if (unnumbered.length !== 4 || !unnumbered.every(segment => record(segment) && Array.isArray(segment.cells) && segment.cells.length === 9)) return
  return { type: 'magic-square' as const, cells: [30, 31, 32, 39, 40, 41, 48, 49, 50] }
}

async function readCoachUnknownCageSums(code: string, data: Record<string, unknown>) {
  if (!Array.isArray(data.givenConstraints) || data.givenConstraints.length < 4 ||
    await coachConstraintPrefixHash(code, data, 4) !== unknownCageSumsCoachExport || data.gridSize !== 9) return
  const layers = data.givenConstraints.filter(record)
  if (layers.length !== data.givenConstraints.length || layers.length < 4) return
  const cageLayers = layers.filter(layer => layer.type === 'cage')
  const textLayers = layers.filter(layer => layer.type === 'cosmeticText')
  if (cageLayers.length !== 1 || textLayers.length !== 1) return
  const [cageLayer] = cageLayers, [textLayer] = textLayers
  if (!Array.isArray(cageLayer.segments) || cageLayer.segments.length !== 15 ||
    !Array.isArray(textLayer.segments) || textLayer.segments.length !== 13 || !record(textLayer.settings) ||
    Object.keys(textLayer.settings).sort().join(',') !== 'gridZoomOut,outlineColour,outlineThickness,textSize' ||
    textLayer.settings.gridZoomOut !== 1 || textLayer.settings.textSize !== 50 ||
    textLayer.settings.outlineColour !== '#e2e2e2' || textLayer.settings.outlineThickness !== 4) return
  const cages: number[][] = []
  const cageAt = new Int8Array(81).fill(-1)
  for (const [cageIndex, segment] of cageLayer.segments.entries()) {
    if (!record(segment) || !Array.isArray(segment.cells) || !segment.cells.length || !record(segment.parameters) ||
      Object.keys(segment.parameters).length) return
    const cells = segment.cells
    if (!cells.every(cell => Number.isInteger(cell) && cell >= 0 && cell < 81) || new Set(cells).size !== cells.length) return
    for (const cell of cells) {
      if (cageAt[cell] !== -1) return
      cageAt[cell] = cageIndex
    }
    cages.push([...cells])
  }
  if (cageAt.some(index => index < 0)) return
  const expectedCMarks = [[7, 4.5], [2, 4.5], [8, .5], [7, .5], [1, 8.5], [3.5, 2], [5.5, 2], [3.5, 7], [5.5, 7]]
  const expectedDecorations = [[9.5, -.5], [-.5, 9.5], [-.5, -.5], [9.5, 9.5]]
  const marks: number[][] = [], decorations: number[][] = []
  for (const segment of textLayer.segments) {
    if (!record(segment) || !Array.isArray(segment.cells) || segment.cells.length !== 1 ||
      !Array.isArray(segment.cells[0]) || segment.cells[0].length !== 2 || !record(segment.parameters) ||
      Object.keys(segment.parameters).length !== 1 || typeof segment.parameters.text !== 'string') return
    const [x, y] = segment.cells[0]
    if (segment.parameters.text === 'C') marks.push([x as number, y as number])
    else if (segment.parameters.text === '') decorations.push([x as number, y as number])
    else return
  }
  const sameCoordinates = (left: readonly (readonly number[])[], right: readonly (readonly number[])[]) =>
    left.length === right.length && new Set(left.map(point => `${point[0]}:${point[1]}`)).size === left.length &&
    right.every(point => left.some(other => point[0] === other[0] && point[1] === other[1]))
  if (!sameCoordinates(marks, expectedCMarks) || !sameCoordinates(decorations, expectedDecorations)) return
  const consecutivePairs: [number, number][] = []
  for (const [x, y] of expectedCMarks) {
    let first: number, second: number
    if (Number.isInteger(x) && Number.isInteger(y - .5) && x >= 1 && x <= 8) {
      const row = y - .5
      first = row * 9 + x - 1
      second = first + 1
    } else if (Number.isInteger(x - .5) && Number.isInteger(y) && y >= 1 && y <= 8) {
      const column = x - .5
      first = (y - 1) * 9 + column
      second = first + 9
    } else return
    const pair: [number, number] = [cageAt[first], cageAt[second]]
    if (pair[0] < 0 || pair[1] < 0 || pair[0] === pair[1]) return
    pair.sort((a, b) => a - b)
    if (consecutivePairs.some(([a, b]) => a === pair[0] && b === pair[1])) return
    consecutivePairs.push(pair)
  }
  consecutivePairs.sort((left, right) => left[0] - right[0] || left[1] - right[1])
  return {
    rule: { type: 'unknown-cage-sums' as const, cages, consecutivePairs },
    authoredSolution: unknownCageSumsPublishedSolution,
  }
}

async function readCoachDistantNeighbors(code: string, data: Record<string, unknown>) {
  if (!Array.isArray(data.givenConstraints) || data.givenConstraints.length < 2 ||
    await coachConstraintPrefixHash(code, data, 2) !== distantNeighborsCoachExport || data.gridSize !== 9) return
  const layers = data.givenConstraints.filter(record)
  if (layers.length !== data.givenConstraints.length) return
  const [region] = layers.filter(layer => layer.type === 'region')
  const [lines] = layers.filter(layer => layer.type === 'cosmeticLine')
  const markedCells = [0, 4, 8, 36, 40, 44, 72, 76, 80]
  if (!region || !lines || Object.keys(region).some(key => !['id', 'type', 'segments', 'settings'].includes(key)) ||
    !Array.isArray(region.segments) || region.segments.length !== 1 || !record(region.segments[0]) ||
    !Array.isArray(region.segments[0].cells) || region.segments[0].cells.length !== markedCells.length ||
    region.segments[0].cells.some((cell, index) => cell !== [80, 76, 72, 36, 40, 44, 8, 4, 0][index]) ||
    !record(region.segments[0].parameters) || Object.keys(region.segments[0].parameters).length !== 0 ||
    !Array.isArray(lines.segments) || lines.segments.length !== 10 || !record(lines.settings) ||
    lines.settings.gridSnapToCorners !== true || lines.settings.gridSnapToCentres !== false) return
  return { type: 'distant-neighbors' as const, markedCells }
}

function readCoachCandidateMasks(value: unknown, size = 9): number[] {
  if (value === undefined || value === '') return Array(size ** 2).fill(0)
  const masks = typeof value === 'string' ? value.split('-') : []
  const maxMask = (1 << (size + 1)) - 2
  if (masks.length !== size ** 2 || masks.some(mask => !/^\d{1,4}$/.test(mask) || Number(mask) > maxMask || Number(mask) % 2)) {
    throw new Error('This Sudoku Coach progress has invalid candidate marks.')
  }
  // Coach stores digit d at bit d. Play stores digit d at bit d - 1.
  return masks.map(mask => Number(mask) >>> 1)
}

function readCoachColorNames(cells: readonly string[], palette: readonly unknown[]): ImportedCellColors | undefined {
  const colors: ImportedCellColors = {}
  for (const [cell, shades] of cells.entries()) {
    if (!shades) continue
    const names = [...shades].map(shade => palette[COACH_BASE62.indexOf(shade)])
    if (!names.every(isImportedColor) || new Set(names).size !== names.length) return
    colors[cell] = names.sort()
  }
  return colors
}

function readCoachPlayerColors(data: Record<string, unknown>, size = 9): ImportedCellColors | undefined {
  const cells = readCoachColourCells(data.colours, data.userColours, size)
  if (!cells) throw new Error('This Sudoku Coach progress has invalid cell colors.')
  if (!cells.length) return
  const colors = readCoachColorNames(cells, data.colours as unknown[])
  if (!colors) throw new Error('This Sudoku Coach progress has invalid or unsupported cell colors.')
  return colors
}

function readCoachCandidateColors(palette: unknown, encoded: unknown, size = 9): CandidateColors<string> | undefined {
  if (encoded === undefined || encoded === '') return
  const marks = typeof encoded === 'string' ? encoded.split('-') : []
  const invalid = () => new Error('This Sudoku Coach progress has invalid or unsupported candidate colors.')
  if (!marks.length || marks.length > size ** 3 || !Array.isArray(palette) || palette.length > COACH_BASE62.length) throw invalid()
  const colors: CandidateColors<string> = {}
  for (const mark of marks) {
    // Coach stores one color for each cell and digit, using a base62 palette index.
    const match = /^(0|[1-9]\d*)\+(0|[1-9]\d*)\+([0-9A-Za-z])$/.exec(mark)
    if (!match) throw invalid()
    const cell = Number(match[1]), digit = Number(match[2]), shade = palette[COACH_BASE62.indexOf(match[3])]
    if (cell >= size ** 2 || digit < 1 || digit > size || !isImportedColor(shade) || colors[cell]?.[digit] !== undefined) throw invalid()
    const cellColors = colors[cell] ??= {}
    cellColors[digit] = shade
  }
  return colors
}

function readCoachProgress(data: Record<string, unknown>, givens: string, size = 9): ImportResult['progress'] {
  const hasNonNineDrawings = size !== 9 && (hasData(data.quickDrawLineSegments) || hasData(data.quickDrawSymbols) ||
    record(data.cells) && Object.keys(data.cells).some(key => key !== 'NaN,NaN'))
  if (hasNonNineDrawings) throw new Error('Quick Draw progress is only supported for 9 × 9 Sudoku Coach imports.')
  const importedDrawings = size === 9 ? readCoachQuickDraw(data) : undefined
  if (!importedDrawings && ![data.userDigits, data.userCellCandidates, data.userBoxCandidates, data.userColours, data.userCellCandidatesColours].some(hasData)) return
  const importedCellColors = readCoachPlayerColors(data, size)
  const importedCandidateColors = readCoachCandidateColors(data.colours, data.userCellCandidatesColours, size)
  const digits = data.userDigits === undefined || data.userDigits === '' ? '0'.repeat(size ** 2) : data.userDigits
  if (typeof digits !== 'string' || digits.length !== size ** 2 || [...digits].some(digit => !/^[0-9]$/.test(digit) || Number(digit) > size)) {
    throw new Error('This Sudoku Coach progress has invalid placed digits.')
  }
  if ([...digits].some((digit, cell) => digit !== '0' && givens[cell] !== '0' && digit !== givens[cell])) {
    throw new Error('The Sudoku Coach progress has a placed digit that replaces a given.')
  }
  const entries = [...digits].map((digit, cell) => givens[cell] === '0' ? digit : '0').join('')
  const center = readCoachCandidateMasks(data.userCellCandidates, size).map((mask, cell) => givens[cell] === '0' ? mask : 0)
  const corner = readCoachCandidateMasks(data.userBoxCandidates, size).map((mask, cell) => givens[cell] === '0' ? mask : 0)
  if (entries !== EMPTY || center.some(Boolean) || corner.some(Boolean) || importedCellColors || importedCandidateColors || importedDrawings) {
    return { entries, center, corner, ...(importedCellColors && { importedCellColors }),
      ...(importedCandidateColors && { importedCandidateColors }), ...(importedDrawings && { importedDrawings }) }
  }
}

function readCoachNumberPosition(data: Record<string, unknown>, givens: string, size: number): NumberPosition | undefined {
  if (![data.userDigits, data.userCellCandidates, data.userBoxCandidates, data.userColours,
    data.userCellCandidatesColours].some(hasData)) return
  const digits = data.userDigits === undefined || data.userDigits === '' ? '0'.repeat(givens.length) : data.userDigits
  if (typeof digits !== 'string' || digits.length !== givens.length || !/^\d+$/.test(digits) ||
    [...digits].some(digit => Number(digit) > size)) {
    throw new Error('This Sudoku Coach progress has invalid placed digits.')
  }
  if ([...digits].some((digit, cell) => digit !== '0' && givens[cell] !== '0' && digit !== givens[cell])) {
    throw new Error('The Sudoku Coach progress has a placed digit that replaces a given.')
  }
  const position = emptyNumberPosition(size ** 2)
  position.values = [...digits].map((digit, cell) => givens[cell] === '0' ? Number(digit) : 0)
  const center = readCoachCandidateMasks(data.userCellCandidates, size)
  const corner = readCoachCandidateMasks(data.userBoxCandidates, size)
  position.notes = center.map((mask, cell) => givens[cell] === '0' ? mask | corner[cell] : 0)
  const importedCellColors = readCoachPlayerColors(data, size)
  const importedCandidateColors = readCoachCandidateColors(data.colours, data.userCellCandidatesColours, size)
  if (importedCellColors) position.importedCellColors = importedCellColors
  if (importedCandidateColors) position.importedCandidateColors = importedCandidateColors
  return position.values.some(Boolean) || position.notes.some(Boolean) || importedCellColors || importedCandidateColors
    ? position : undefined
}

function readCoachParity(layers: readonly unknown[], size: number): LatinParity[] {
  const clues: LatinParity[] = []
  for (const layer of layers) {
    if (!record(layer) || layer.type !== 'odd' && layer.type !== 'even') continue
    if (Object.keys(layer).some(key => !['id', 'type', 'segments', 'settings'].includes(key)) ||
      unsupportedClueStyling(layer.settings) || !Array.isArray(layer.segments)) {
      throw new Error('This Sudoku Coach Odd/Even clue uses unsupported settings.')
    }
    for (const segment of layer.segments) {
      if (!record(segment) || Object.keys(segment).some(key => key !== 'cells' && key !== 'parameters') ||
        !Array.isArray(segment.cells) || segment.cells.length !== 1 || hasData(segment.parameters) ||
        !Number.isInteger(segment.cells[0]) || segment.cells[0] < 0 || segment.cells[0] >= size ** 2) {
        throw new Error('This Sudoku Coach puzzle has an invalid Odd/Even cell.')
      }
      clues.push({ cell: segment.cells[0], parity: layer.type })
    }
  }
  return clues
}

function readCoachInequalities(layers: readonly unknown[]): { less: number; greater: number }[] {
  const inequalities: { less: number; greater: number }[] = []
  for (const layer of layers) {
    if (!record(layer) || layer.type !== 'greaterLess') continue
    if (Object.keys(layer).some(key => !['id', 'type', 'segments', 'settings'].includes(key)) ||
      hasData(layer.settings) || !Array.isArray(layer.segments)) throw new Error('This Sudoku Coach puzzle has an invalid inequality layer.')
    for (const segment of layer.segments) {
      if (!record(segment) || Object.keys(segment).some(key => key !== 'cells' && key !== 'parameters') ||
        !Array.isArray(segment.cells) || segment.cells.length !== 2 ||
        !segment.cells.every(Number.isInteger) || hasData(segment.parameters)) {
        throw new Error('This Sudoku Coach puzzle has an invalid inequality sign.')
      }
      inequalities.push({ less: segment.cells[0], greater: segment.cells[1] })
    }
  }
  return inequalities
}

function readCoachDiagonals(layers: readonly unknown[]): LatinDiagonal[] {
  return readCoachRules(layers.filter(layer => record(layer) &&
    (layer.type === 'diagonalNegative' || layer.type === 'diagonalPositive')), {})
    .flatMap(rule => rule.type === 'diagonal' ? [rule.diagonal] : [])
}

function readCoachStandaloneRules(layers: readonly unknown[], size: number) {
  const lines = layers.flatMap(layer => !record(layer) || !isCoachStandaloneLine(layer.type)
    ? [] : readCoachStandaloneLine(layer, size))
  let exclusions: import('../../latin/exclusions.ts').LatinExclusion[] = readCoachStandaloneExclusions(layers.filter(layer => record(layer) &&
    ['antiKnight', 'antiKing', 'nonconsecutive'].includes(String(layer.type))), size)
  if (exclusions.includes('nonconsecutive')) {
    const except = [...new Map(layers.flatMap(layer => !record(layer) || layer.type !== 'difference' ? [] :
      readCoachPairMarkers(layer, 'difference').markers
        .filter(marker => marker.amount === 1).map(({ cells: [a, b] }) => [a, b] as const))
      .filter(([a, b]) => Math.abs(Math.floor(a / size) - Math.floor(b / size)) + Math.abs(a % size - b % size) === 1).map(([a, b]) => {
        const pair = [Math.min(a, b), Math.max(a, b)] as const
        return [pair.join(','), pair] as const
      })).values()]
    if (except.length) exclusions = exclusions.map(rule => rule === 'nonconsecutive'
      ? { type: 'nonconsecutive', except } : rule)
  }
  const extrema = readCoachStandaloneExtrema(layers.filter(layer => record(layer) &&
    (layer.type === 'minimum' || layer.type === 'maximum')), size)
  const dotLayers = layers.filter(layer => record(layer) && (layer.type === 'difference' || layer.type === 'ratio'))
  const parsedDots = readCoachRules(dotLayers, {})
  const kropkiRules = parsedDots.filter((rule): rule is Extract<VariantRule, { type: 'kropki' }> => rule.type === 'kropki')
  const numberedDotRules = parsedDots.filter((rule): rule is Extract<VariantRule, { type: 'labeled-dots' }> => rule.type === 'labeled-dots')
  const kropkiLayers: LatinKropkiLayer[] = [
    ...kropkiRules.flatMap(rule => [
      ...(rule.consecutive ? [{ relation: 'consecutive' as const, ...rule.consecutive }] : []),
      ...(rule.ratioTwo ? [{ relation: 'ratioTwo' as const, ...rule.ratioTwo }] : []),
    ]),
    ...numberedDotRules.map(rule => ({ relation: rule.relation, pairs: rule.marks, negative: rule.negative === true })),
  ]
  const repeatedNegativeRelations = new Set((['consecutive', 'ratioTwo', 'difference', 'ratio'] as const).filter(relation => {
    const family = kropkiLayers.filter(layer => layer.relation === relation)
    return family.length > 1 && family.some(layer => layer.negative === true)
  }))
  const mergeMarks = (family: 'consecutive' | 'ratioTwo') => {
    if (repeatedNegativeRelations.has(family)) return
    const declarations = kropkiRules.flatMap(rule => rule[family] ? [rule[family]!] : [])
    if (!declarations.length) return
    const pairs = new Map<string, [number, number]>()
    for (const [a, b] of declarations.flatMap(mark => mark.pairs ?? [])) {
      const pair: [number, number] = [Math.min(a, b), Math.max(a, b)]
      pairs.set(`${pair[0]}:${pair[1]}`, pair)
    }
    return { pairs: [...pairs.values()], negative: declarations.some(mark => mark.negative === true) }
  }
  const mergeNumberedMarks = (relation: 'difference' | 'ratio') => {
    if (repeatedNegativeRelations.has(relation)) return
    const declarations = numberedDotRules.filter(rule => rule.relation === relation)
    if (!declarations.length) return
    const pairs = new Map<string, { cells: [number, number]; value: number }>()
    for (const { cells: [a, b], value } of declarations.flatMap(rule => rule.marks)) {
      const cells: [number, number] = [Math.min(a, b), Math.max(a, b)]
      const key = `${cells[0]}:${cells[1]}`
      const existing = pairs.get(key)
      if (existing && existing.value !== value) {
        throw new Error(`This boxless Sudoku Coach puzzle assigns conflicting numbered ${relation === 'difference' ? 'Difference' : 'Ratio'} values to one edge.`)
      }
      pairs.set(key, { cells, value })
    }
    return { pairs: [...pairs.values()], negative: declarations.some(rule => rule.negative === true) }
  }
  const consecutive = mergeMarks('consecutive')
  const ratioTwo = mergeMarks('ratioTwo')
  const difference = mergeNumberedMarks('difference')
  const ratio = mergeNumberedMarks('ratio')
  const layersToPreserve = kropkiLayers.filter(layer => repeatedNegativeRelations.has(layer.relation))
  const kropki: LatinKropki | undefined = consecutive || ratioTwo || difference || ratio || layersToPreserve.length ? {
    ...(consecutive && { consecutive }), ...(ratioTwo && { ratioTwo }),
    ...(difference && { difference }), ...(ratio && { ratio }),
    ...(layersToPreserve.length && { layers: layersToPreserve }),
  } : undefined
  return { lines, exclusions, extrema, ...(kropki && { kropki }) }
}

const calcudokuSigns = new Map<string, CageOperator>([
  ['+', 'add'], ['x', 'multiply'], ['X', 'multiply'], ['×', 'multiply'], ['*', 'multiply'],
  ['-', 'subtract'], ['−', 'subtract'], ['÷', 'divide'], ['/', 'divide'],
])

function readCoachCalcudokuCages(layers: readonly unknown[], size: number) {
  const cages: { target: number; operator: CageOperator; cells: number[]; distinct?: true }[] = []
  for (const layer of layers) {
    if (!record(layer) || layer.type !== 'cage' && layer.type !== 'cosmeticCage') continue
    if (Object.keys(layer).some(key => !['id', 'type', 'segments', 'settings'].includes(key)) ||
      hasData(layer.settings) || !Array.isArray(layer.segments)) throw new Error('This Sudoku Coach cage layer uses unsupported settings.')
    for (const segment of layer.segments) {
      if (!record(segment) || Object.keys(segment).some(key => key !== 'cells' && key !== 'parameters') ||
        !Array.isArray(segment.cells) || !segment.cells.length ||
        !segment.cells.every(cell => Number.isInteger(cell) && cell >= 0 && cell < size ** 2) ||
        !record(segment.parameters) || Object.keys(segment.parameters).length !== 1 || !('sum' in segment.parameters)) {
        throw new Error('This Sudoku Coach puzzle has an invalid Calcudoku cage.')
      }
      const cells = segment.cells as number[]
      if (layer.type === 'cage') {
        const target = segment.parameters.sum
        if (!Number.isSafeInteger(target) || Number(target) <= 0) throw new Error('This Sudoku Coach puzzle has an invalid Calcudoku target.')
        cages.push({ target: Number(target), operator: cells.length === 1 ? 'equal' : 'add', cells, ...(cells.length > 1 && { distinct: true as const }) })
        continue
      }
      const label = String(segment.parameters.sum)
      const match = /^([1-9][0-9]{0,4})([+xX×*−÷/-])?$/.exec(label)
      if (!match) throw new Error('This Sudoku Coach puzzle has an unsupported Calcudoku cage label.')
      const target = Number(match[1])
      const operator = cells.length === 1 ? 'equal' : match[2] ? calcudokuSigns.get(match[2])
        : layer.type === 'cosmeticCage' ? 'hidden' : 'add'
      if (!operator || cells.length === 1 && match[2]) throw new Error('This Sudoku Coach puzzle has an invalid Calcudoku cage operation.')
      cages.push({ target, operator, cells })
    }
  }
  return cages
}

function readCoachStandalone(data: Record<string, unknown>): ImportResult | undefined {
  if (!Array.isArray(data.regions) || data.regions.length !== 0) return
  const size = data.gridSize
  if (!Number.isInteger(size) || Number(size) < 4 || Number(size) > 9) return
  const rawLayers = data.givenConstraints ?? []
  if (!Array.isArray(rawLayers)) throw new Error('This Sudoku Coach puzzle has invalid rules.')
  if (rawLayers.some(layer => !record(layer) || typeof layer.type !== 'string' || !Array.isArray(layer.segments))) {
    throw new Error('This Sudoku Coach puzzle has invalid rules.')
  }
  const types = rawLayers.flatMap(layer => record(layer) && typeof layer.type === 'string' ? [layer.type] : [])
  const hasInequalities = types.includes('greaterLess')
  const hasCages = types.includes('cage') || types.includes('cosmeticCage')
  const isFutoshiki = hasInequalities || !hasCages
  const isCalcudoku = hasCages
  const supported = isFutoshiki
    ? new Set(['greaterLess', 'odd', 'even', 'diagonalNegative', 'diagonalPositive', 'antiKnight', 'antiKing', 'nonconsecutive', 'difference', 'ratio', 'minimum', 'maximum', 'thermometer', 'renban', 'entropicLine', 'modularLine', 'betweenLine', 'lockoutLine', 'arrow'])
    : new Set(['cage', 'cosmeticCage', 'odd', 'even', 'diagonalNegative', 'diagonalPositive', 'antiKnight', 'antiKing', 'nonconsecutive', 'difference', 'ratio', 'minimum', 'maximum', 'thermometer', 'renban', 'entropicLine', 'modularLine', 'betweenLine', 'lockoutLine', 'arrow'])
  if (types.some(type => !supported.has(type))) {
    // Let the regular importer handle boxless Sudoku variants that combine
    // Futoshiki or Calcudoku with other supported rule families.
    return
  }
  if (COACH_DRAWINGS.some(key => hasData(data[key]))) {
    throw new Error('This boxless Sudoku Coach puzzle uses unsupported authored markings.')
  }
  if (isFutoshiki && isCalcudoku) throw new Error('This Sudoku Coach puzzle mixes Futoshiki signs and Calcudoku cages.')
  const givens = data.givenDigits === undefined ? '0'.repeat(Number(size) ** 2) : data.givenDigits
  if (typeof givens !== 'string' || givens.length !== Number(size) ** 2 || !/^\d+$/.test(givens) ||
    [...givens].some(digit => Number(digit) > Number(size))) throw new Error('This Sudoku Coach puzzle has invalid givens.')
  const position = readCoachNumberPosition(data, givens, Number(size))
  const rawCellColors = readCoachColourCells(data.colours, data.givenColours, Number(size))
  if (!rawCellColors && (hasData(data.givenColours) || hasData(data.colours))) {
    throw new Error('This boxless Sudoku Coach puzzle has invalid authored colors.')
  }
  const givenCellColors = rawCellColors?.length
    ? readCoachColorNames(rawCellColors, Array.isArray(data.colours) ? data.colours : []) : undefined
  if (rawCellColors?.some(Boolean) && !givenCellColors) {
    throw new Error('This boxless Sudoku Coach puzzle has unsupported authored colors.')
  }
  const parity = readCoachParity(rawLayers, Number(size))
  const diagonals = readCoachDiagonals(rawLayers)
  const standaloneRules = readCoachStandaloneRules(rawLayers, Number(size))
  if (isFutoshiki) {
    const futoshiki = createImportedFutoshiki(Number(size), givens, readCoachInequalities(rawLayers), parity, position,
      { diagonals, ...standaloneRules, ...(givenCellColors && { givenCellColors }) })
    return { givens, futoshiki }
  }
  const cages = readCoachCalcudokuCages(rawLayers, Number(size))
  if (!cages.length) throw new Error('This Sudoku Coach puzzle has no Calcudoku cages.')
  const calcudoku = createImportedCalcudoku(Number(size), givens, cages, parity, position,
    { diagonals, ...standaloneRules, ...(givenCellColors && { givenCellColors }) })
  return { givens, calcudoku }
}

function readCoachColourCells(colours: unknown, value: unknown, size = 9): string[] | undefined {
  if (value === undefined || value === '') return []
  if (typeof value !== 'string') return
  const cellColours = value.split(',')
  if (cellColours.length !== size ** 2) return
  if (!cellColours.some(Boolean)) return []
  if (!Array.isArray(colours) || !colours.length || colours.length > COACH_BASE62.length ||
    !colours.every(colour => typeof colour === 'string' && colour.length > 0)) return
  const palette = COACH_BASE62.slice(0, colours.length)
  if (cellColours.some(shades =>
    new Set(shades).size !== shades.length || [...shades].some(shade => !palette.includes(shade)))) return
  return cellColours
}

function coachColoursWithoutExtraHouses(cellColours: string[], rules: readonly VariantRule[]): string[] {
  if (!cellColours.length) return cellColours
  const groups = new Map<string, number[]>()
  for (const [cell, shades] of cellColours.entries()) {
    for (const shade of shades) {
      const group = groups.get(shade)
      if (group) group.push(cell)
      else groups.set(shade, [cell])
    }
  }
  // The built-in region drawing already shows a colour group with this exact membership.
  const houses = rules.filter(rule => rule.type === 'extra-house')
  const covered = new Set<string>()
  for (const [shade, group] of groups) {
    if (group.length === 9 && houses.some(house => house.cells.length === group.length &&
      group.every(cell => house.cells.includes(cell)))) covered.add(shade)
  }
  return covered.size ? cellColours.map(shades => [...shades].filter(shade => !covered.has(shade)).join('')) : cellColours
}

function coachMirroredRenbansMatch(cellColours: readonly string[], rules: readonly VariantRule[], allPalindromes: boolean): boolean {
  const cellSetKey = (cells: readonly number[]) => [...cells].sort((a, b) => a - b).join(',')
  const renbans = new Set(rules.filter(rule => rule.type === 'renban').map(rule => cellSetKey(rule.cells)))
  const palindromes = rules.filter(rule => rule.type === 'palindrome')
  if (!palindromes.length) return false

  const mirrorPairs = new Set<string>()
  for (const { cells } of palindromes) {
    // A Renban on either half applies to both halves through the mirrored digits.
    // Both halves include the middle cell of an odd-length Palindrome.
    const half = Math.ceil(cells.length / 2)
    if (!renbans.has(cellSetKey(cells.slice(0, half))) && !renbans.has(cellSetKey(cells.slice(-half)))) {
      if (allPalindromes) return false
      continue
    }
    for (let index = 0; index < Math.floor(cells.length / 2); index++) {
      mirrorPairs.add(cellSetKey([cells[index], cells[cells.length - 1 - index]]))
    }
  }

  // The same pair of colours selects the two mirrored cells. Individual colours
  // are reused on several pairs, so compare the whole combination on each cell.
  const groups = new Map<string, number[]>()
  for (const [cell, shades] of cellColours.entries()) {
    if (!shades) continue
    const combination = [...shades].sort().join('')
    const group = groups.get(combination)
    if (group) group.push(cell)
    else groups.set(combination, [cell])
  }
  return [...groups.values()].every(cells => mirrorPairs.has(cellSetKey(cells)))
}

function readCoachFog(layers: readonly Record<string, unknown>[]): FogDefinition | undefined {
  if (!layers.length) return
  const visible = new Set<number>()
  const emptyObject = (value: unknown) => value === undefined || record(value) && !Object.keys(value).length
  for (const layer of layers) {
    const { segments, settings } = layer
    const segment = Array.isArray(segments) && segments.length === 1 ? segments[0] : undefined
    const fog = { initialCells: record(segment) ? segment.cells : undefined }
    if (!emptyObject(settings) || Object.keys(layer).some(key => !['id', 'type', 'segments', 'settings'].includes(key)) ||
      !record(segment) || !emptyObject(segment.parameters) || Object.keys(segment).some(key => key !== 'cells' && key !== 'parameters') ||
      !isFogDefinition(fog)) {
      throw new Error('This Sudoku Coach Fog of War layer has invalid or unsupported reveal settings.')
    }
    for (const cell of fog.initialCells) visible.add(cell)
  }
  return { initialCells: [...visible].sort((a, b) => a - b) }
}

function readCoachFogCellColors(fog: FogDefinition, cellColours: readonly string[], palette: readonly unknown[]) {
  const initial = new Set(fog.initialCells)
  const colors: ImportedCellColors = {}
  for (const [cell, codes] of cellColours.entries()) {
    const shades = [...codes].map(code => palette[COACH_BASE62.indexOf(code)])
    // This Jigsaw Fog export paints the entire starting reveal gray. Covered
    // colors become visible as ordinary cell backgrounds when the fog clears.
    if (!shades.every(isImportedColor) ||
      (initial.has(cell) ? shades.length !== 1 || shades[0] !== 'grey' : shades.includes('grey'))) return
    if (shades.length) colors[cell] = shades
  }
  return validImportedCellColors(colors) ? colors : undefined
}

function readCoachCageCaptionOffsets(constraints: readonly unknown[]) {
  return constraints.flatMap(layer => {
    if (!record(layer) || layer.type !== 'cage' || !record(layer.settings) || !Array.isArray(layer.segments)) return []
    const offset = layer.settings.horizontalOffset
    if (typeof offset !== 'number' || !Number.isFinite(offset) || offset < 0 || offset > 100) return []
    return layer.segments.flatMap(segment => {
      if (!record(segment) || !Array.isArray(segment.cells) || !segment.cells.length ||
        !segment.cells.every(cell => Number.isInteger(cell) && Number(cell) >= 0 && Number(cell) < 81)) return []
      return [{ type: 'cage-caption-offset' as const, cell: Math.min(...segment.cells as number[]),
        offset: offset / 100 }]
    })
  })
}

// Coach leaves this rule out of a pasted Quad-Arrows export.
const quadArrowsExport = '79e91e3f2437d79f1f711dfdef45d0c0d1b4c9218b84a2d539cbb7797d145764'
const codeCrackerExport = 'f3e4547984dce224f6194295e4bf116d924557ba6e80e914aff73e91b443a7ff'
const sandwichRollExport = '11c07dda397cac7f667a2a6b2a721eab3513d8598df0926b80acf6329280c80b'
const sunnyEntropyExport = 'babed6a85770d81c9be91fd70f6fa688eba31fc5361639579e82d8030f01cd44'
// The published 220V legend assigns its cosmetic orange and blue paths to
// Entropic and Region Sum rules. The raw SCv7 payload does not carry that text.
const coach220VLineColoursExport = '7cf6d6e8cb55e93db7199f2d9c6c90e64f60dde46df8c1faeca2663316e8f4c5'

// The Rainbow colors repeat the region map. Revival's yellow pattern adds no
// rule. Match the reviewed exports in full because other colors can encode clues.
const reviewedCoachColorExports = new Map<string, { title?: string; constraintCount?: number }>([
  ['3c5e14b3fada38879b5f42667ad02820548f06ea6282db2b98d07edc8cfe3d17', { title: 'Entro Quad Rainbow Jigsaw', constraintCount: 2 }],
  ['b255fa64004bfdd04e71a07ac68863131e8906d992bf77af35af53296d812228', { title: 'Revival', constraintCount: 2 }],
  ['1b522faa00bd4721d2454072da44f7dac880b966a4e0584af4d7c221aa7772f1', { title: 'Underpromotion', constraintCount: 1 }],
  // This puzzle's description uses green cells to illustrate a property of
  // Anti-Knight + Anti-King + Non-Consecutive Sudoku. Keep its fills as visual
  // annotations; the encoded rule layers remain the complete engine rules.
  ['5a9256e784a20ddc80881f0bc008c943aa936c15756490ae877bd367e370327c', { constraintCount: 3 }],
])

function readCoachInsideGrid(constraints: readonly unknown[]): VariantRule[] {
  const invalid = new Error('The export does not match its published Inside Grid and Consecutive Thermometers.')
  const layers = constraints.filter(record)
  if (layers.length !== constraints.length) throw invalid
  const ofType = (type: string) => layers.filter(layer => layer.type === type)
  const regions = readCoachRules(ofType('region'), {})
  const groups = regions.map(region => region.type === 'distinct-cells' ? region.cells : [])
  const size = groups[0]?.length ?? 0
  const rows = groups.slice(0, size)
  const sameCells = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every(cell => b.includes(cell))
  if (!validInsideGridRows(rows) || groups.length !== 2 * size ||
    !insideGridColumns(rows).every(column => groups.slice(size).some(group => sameCells(group, column)))) throw invalid

  const [shape] = ofType('cosmeticShape')
  const diamonds = Array.isArray(shape?.segments) ? shape.segments.map(segment => {
    if (!record(segment) || !Array.isArray(segment.cells) || segment.cells.length !== 1 ||
      !Array.isArray(segment.cells[0]) || segment.cells[0].length !== 2 ||
      !record(segment.parameters) || segment.parameters.shape !== 'rect') throw invalid
    const [x, y] = segment.cells[0]
    if (typeof x !== 'number' || typeof y !== 'number' ||
      ![x, y].every(coordinate => Number.isInteger(coordinate - .5) && coordinate >= .5 && coordinate <= 8.5)) throw invalid
    return (y - .5) * 9 + x - .5
  }) : []
  if (!sameCells(rows.flat(), diamonds) || new Set(diamonds).size !== size * size) throw invalid

  const renbans = readCoachRules(ofType('renban'), {}).filter(rule => rule.type === 'renban')
  const runs = ofType('thermometer').flatMap(layer => {
    const color = record(layer.settings) ? layer.settings.colour : undefined
    if (color !== undefined && !isHexColor(color)) throw invalid
    return readCoachRules([layer], {}).map((rule): VariantRule => {
      if (rule.type !== 'thermometer') throw invalid
      const index = renbans.findIndex(line => sameCells(rule.cells, line.cells))
      if (index < 0) throw invalid
      renbans.splice(index, 1)
      return { type: 'consecutive-run', cells: rule.cells, fromBulb: true, ...(color && { color }) }
    })
  })
  if (renbans.length || !runs.length) throw invalid
  const other = layers.filter(layer => !['region', 'cosmeticShape', 'thermometer', 'renban'].includes(String(layer.type)))
  return [{ type: 'inside-grid', rows }, ...runs, ...readCoachRules(other, {})]
}

function readCoachLetteredQuadruples(constraints: readonly unknown[]): VariantRule[] {
  const invalid = new Error('The export does not match its published lettered Quadruples.')
  const layers = constraints.filter(record)
  if (layers.length !== constraints.length) throw invalid
  const captions = layers.find(layer => layer.type === 'cosmeticText' && record(layer.settings) &&
    layer.settings.gridSnapToCentres === false && layer.settings.gridSnapToEdges === false)
  const circles = layers.find(layer => layer.type === 'cosmeticShape' && record(layer.settings) &&
    layer.settings.gridSnapToCorners === true)
  const corner = (segment: unknown) => {
    if (!record(segment) || !Array.isArray(segment.cells) || segment.cells.length !== 1 ||
      !Array.isArray(segment.cells[0]) || segment.cells[0].length !== 2) throw invalid
    const [x, y] = segment.cells[0]
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 1 || x > 8 || y < 1 || y > 8) throw invalid
    return (y - 1) * 9 + x - 1
  }
  if (!Array.isArray(captions?.segments) || !Array.isArray(circles?.segments)) throw invalid
  const clues = captions.segments.map(segment => ({
    topLeft: corner(segment),
    letters: record(segment) && record(segment.parameters) ? segment.parameters.text : undefined,
  }))
  if (!validLetteredQuadruples(clues)) throw invalid
  const drawn = new Set(circles.segments.map(segment => {
    if (!record(segment) || !record(segment.parameters) || segment.parameters.shape !== 'circle') throw invalid
    return corner(segment)
  }))
  if (drawn.size !== clues.length || clues.some(clue => !drawn.has(clue.topLeft))) throw invalid
  // The original also carries transparent answer letters and decorative
  // text and shapes. Only the paired circles and their visible labels are clues.
  const typed = layers.filter(layer => !['cosmeticText', 'cosmeticShape', 'cosmeticLine'].includes(String(layer.type)))
  return [...readCoachRules(typed, {}), { type: 'lettered-quadruples', clues }]
}

async function readCoachTunnelThermometer(code: string, data: Record<string, unknown>, publication?: CoachPublication | null): Promise<ImportResult | undefined> {
  const claimed = publication?.authoredRule === 'tunnel-thermometer'
  const constraints = data.givenConstraints
  const sourcePrefix = Array.isArray(constraints) && constraints.length >= 5 &&
    constraints.slice(0, 5).map(layer => record(layer) ? layer.type : undefined).join(',') ===
      'antiKnight,antiKing,thermometer,cosmeticLine,cosmeticText'
  if (!claimed && (!code.startsWith('SCv7_32_') || data.gridSize !== 9 || !sourcePrefix)) return
  const fingerprint = await sourceHash(code, data) === tunnelThermometerCoachExport
    ? tunnelThermometerCoachExport
    : Array.isArray(constraints) ? await sourceHashPrefix(code, data, 5) : undefined
  if (fingerprint !== tunnelThermometerCoachExport) {
    if (claimed) throw new Error('This Sudoku Coach tunnel thermometer does not match its reviewed source export.')
    return
  }
  if (publication?.authoredRule && publication.authoredRule !== 'tunnel-thermometer') {
    throw new Error('This Sudoku Coach tunnel thermometer does not match its published rule model.')
  }
  const givens = data.givenDigits
  if (typeof givens !== 'string' || !/^[0-9]{81}$/.test(givens) || !Array.isArray(constraints) || constraints.length < 5) {
    throw new Error('This Sudoku Coach tunnel thermometer has invalid givens or rules.')
  }
  const activeConstraints = [
    ...constraints.slice(0, 5).filter(layer => !record(layer) || layer.type !== 'cosmeticLine' && layer.type !== 'cosmeticText'),
    ...constraints.slice(5),
  ]
  const rules = readCoachRules(activeConstraints, { grid: CLASSIC_GRID })
  rules.push(
    { type: 'bulbless-thermometer', cells: [63, 73, 74] },
    { type: 'bulbless-thermometer', cells: [58, 49, 59] },
    { type: 'bulbless-thermometer', cells: [31, 23, 24] },
    { type: 'clone', groups: [[10, 63], [74, 58], [59, 31]] },
  )
  const imported = makeImportedPuzzle(givens, rules, undefined)
  const artwork: AuthoredMark[] = [
    { type: 'line', points: [[.5, 7.5], [1.5, 8.5], [2.5, 8.5]], thickness: .15, color: '#e9d7fe' },
    { type: 'line', points: [[4.5, 6.5], [4.5, 5.5], [5.5, 6.5]], thickness: .15, color: '#e9d7fe' },
    { type: 'line', points: [[4.5, 3.5], [5.5, 2.5], [6.5, 2.5]], thickness: .15, color: '#e9d7fe' },
    { type: 'line', points: [[1.5, 4.5], [1.5, 5.5], [2.5, 4.5]], thickness: .15, color: '#e9d7fe' },
    { type: 'line', points: [[7.5, 1.5], [8.5, 2.5], [7.5, 2.5]], thickness: .15, color: '#e9d7fe' },
    { type: 'line', points: [[7.5, 4.5], [8.5, 4.5]], thickness: .15, color: '#e9d7fe' },
    ...[[1.5, 1.5], [.5, 7.5], [2.5, 8.5], [4.5, 6.5], [5.5, 6.5],
      [4.5, 3.5], [1.5, 4.5], [7.5, 1.5], [7.5, 2.5], [7.5, 4.5]].map(center => ({
      type: 'text' as const, center: center as [number, number], text: '🚪', size: .69,
      color: '#000000', opacity: 255, outlineColor: '#000000', outlineThickness: 0, offsetY: .255,
    })),
  ]
  if (!validAuthoredArtwork(artwork)) throw new Error('This Sudoku Coach tunnel thermometer has invalid artwork.')
  const progress = readCoachProgress(data, givens)
  return {
    ...imported,
    ...(progress && { progress }),
    authoredArtwork: artwork,
    authoredSolution: tunnelThermometerSolution,
    authoredSolutionOnly: true as const,
    title: publication?.title ?? "Ok, I'm in... here's a Scooby Doo hallway type o' situation",
  }
}

function readPublishedCoachBoxlessExtraHouseCenters(data: Record<string, unknown>): number[] | undefined {
  const constraints = data.givenConstraints
  if (data.gridSize !== 9 || !Array.isArray(data.regions) || data.regions.length !== 0 ||
    typeof data.givenDigits !== 'string' || !/^[0-9]{81}$/.test(data.givenDigits) ||
    !Array.isArray(constraints) || constraints.length !== 17) return
  const centers: number[] = []
  for (const layer of constraints) {
    if (!record(layer) || Object.keys(layer).some(key => !['id', 'type', 'settings', 'segments'].includes(key)) ||
      layer.type !== 'region' || !record(layer.settings) || Object.keys(layer.settings).length !== 1 ||
      layer.settings.colour !== '#ffffff' || !Array.isArray(layer.segments) || layer.segments.length !== 1) return
    const segment = layer.segments[0]
    if (!record(segment) || Object.keys(segment).some(key => key !== 'cells' && key !== 'parameters') ||
      !record(segment.parameters) || Object.keys(segment.parameters).length !== 0) return
    const cells = segment.cells
    if (!Array.isArray(cells) || cells.length !== 9 ||
      !cells.every(cell => typeof cell === 'number' && Number.isInteger(cell) && cell >= 0 && cell < 81) ||
      new Set(cells).size !== 9) return
    const rows = [...new Set(cells.map(cell => Math.floor(cell / 9)))].sort((a, b) => a - b)
    const columns = [...new Set(cells.map(cell => cell % 9))].sort((a, b) => a - b)
    if (rows.length !== 3 || columns.length !== 3 ||
      rows.flatMap(row => columns.map(column => row * 9 + column)).some(cell => !cells.includes(cell))) return
    centers.push(rows[1] * 9 + columns[1])
  }
  if (new Set(centers).size !== 17 || !Array.isArray(data.colours) ||
    data.colours.length !== 1 || data.colours[0] !== 'grey' || typeof data.givenColours !== 'string') return
  const expected = Array.from({ length: 81 }, (_, cell) => centers.includes(cell) ? '0' : '').join(',')
  if (data.givenColours !== expected) return
  return centers
}

async function fromCoach(code: string, publication?: CoachPublication | null, fromCollection = false): Promise<ImportResult> {
  const data: Record<string, unknown> = /^[0-9]{81}$/.test(code) ? { gridSize: 9, givenDigits: code } : await decodeCoach(code)
  const twoWrongGivens = await readCoachTwoWrongGivens(code, data)
  if (twoWrongGivens) return { ...twoWrongGivens, ...(publication?.title && { title: publication.title }) }
  const killerNonogram = await readCoachKillerNonogram(code, data)
  if (killerNonogram) {
    if (publication?.authoredRule && publication.authoredRule !== 'killer-nonogram') {
      throw new Error('This Sudoku Coach publication has mismatched rule information.')
    }
    const imported = makeImportedPuzzle(killerNonogram.givens, [killerNonogram.rule], undefined)
    const progress = readCoachProgress(data, killerNonogram.givens)
    return { ...imported, title: publication?.title ?? 'Killer Nonogram', authoredArtwork: killerNonogram.artwork,
      authoredSolution: killerNonogram.solution, authoredSolutionOnly: true, ...(progress && { progress }) }
  }
  if (publication?.authoredRule === 'killer-nonogram') {
    throw new Error('The Sudoku Coach export does not match the published Killer Nonogram clues.')
  }
  const tunnelThermometer = await readCoachTunnelThermometer(code, data, publication)
  if (tunnelThermometer) return tunnelThermometer
  const insideDigitGroups = await readCoachInsideDigitGroups(code, data)
  if (insideDigitGroups) {
    const progress = readCoachProgress(data, insideDigitGroups.givens)
    return { ...insideDigitGroups, ...(progress && { progress }), title: publication?.title ?? 'Symmetrical Inside' }
  }
  const terrain = await readReviewedCoachTerrain(data)
  if (terrain) {
    const givens = data.givenDigits === undefined ? EMPTY : data.givenDigits
    if (typeof givens !== 'string' || !/^[0-9]{81}$/.test(givens)) throw new Error('This Sudoku Coach puzzle has invalid givens.')
    const transforms = terrain.cellColors.map(color => color === 'yellow'
      ? { multiplier: 2, offset: 0 }
      : color === 'green' ? { multiplier: 1, offset: 3 }
        : color === 'purple' ? { multiplier: 1, offset: -3 }
          : { multiplier: 1, offset: 0 })
    const rules: VariantRule[] = terrain.clues.map(({ direction, index, maximum }) => {
      const cells = Array.from({ length: 9 }, (_, offset) => direction === 'south' ? offset * 9 + index : index * 9 + offset)
      return { type: 'terrain-sandwich', direction, cells, maximum, transforms: cells.map(cell => transforms[cell]) }
    })
    rules.push(...readCoachRules(terrain.additionalConstraints, { grid: CLASSIC_GRID }))
    const imported = makeImportedPuzzle(givens, rules, undefined)
    const givenCellColors = Object.fromEntries(terrain.cellColors.flatMap((color, cell) => color ? [[cell, [color]]] : []))
    const progress = readCoachProgress(data, givens)
    return { ...imported, givenCellColors, title: publication?.title ?? 'Terrain Variants I: Diamond Sandwich', ...(progress && { progress }) }
  }
  const crust = await readReviewedCoachCrust(code, data)
  if (crust) {
    const grid = crust.size === 6 ? SIX_BOXLESS_GRID : crust.size === 7 ? SEVEN_BOXLESS_GRID : NINE_BOXLESS_GRID
    const direction = { top: 'south', right: 'west', bottom: 'north', left: 'east' } as const
    // Standard Crust outside totals end at the first region boundary. Coach
    // only exports an edge count for the separate Edge-Count variant, where
    // an unlabelled count must remain unconstrained.
    const standardCrust = crust.clues.every(({ crossedEdges }) => crossedEdges === undefined)
    const clues = crust.clues.map(({ side, index, total, crossedEdges }) => {
      const crossed = crossedEdges ?? (standardCrust ? 0 : undefined)
      return {
        direction: direction[side],
        cells: Array.from({ length: crust.size }, (_, offset) => side === 'top' ? offset * crust.size + index
          : side === 'bottom' ? (crust.size - offset - 1) * crust.size + index
            : side === 'left' ? index * crust.size + offset : index * crust.size + crust.size - offset - 1),
        sum: total,
        ...(crossed !== undefined && { crossed }),
      }
    })
    const title = crust.source === 'M6gG' ? '6x6 Crust' : crust.source === 'BKR7' ? 'Crust of Void'
      : crust.source === 'ABjn' ? 'Crust of Edge-Count [7x7]'
        : crust.source === '9Z8C' ? 'Crust of Edge-Count [9x9]' : crust.source === 'F1aa' ? 'Crust of Void [II]' : 'Mini Random Crust #1'
    const givens = '0'.repeat(crust.size ** 2)
    const progress = readCoachProgress(data, givens, crust.size)
    const rules = [{
      type: 'crust', clues,
      ...(crust.sharedRegion && { sharedRegion: crust.sharedRegion }),
      ...(crust.fixedEdges && { fixedEdges: crust.fixedEdges }),
    }, ...readCoachRules(crust.additionalConstraints, { grid })]
    if (!isSizedRuleList(rules, grid)) throw new Error('This Sudoku Coach Crust export contains invalid rules.')
    return { givens, grid, ...(progress && { progress }), sizedRules: rules, title,
      ...(crust.authoredSolution && { authoredSolution: crust.authoredSolution, authoredSolutionOnly: true as const }) }
  }
  const standalone = publication !== null && !publication?.hasAuthorInstructions ? readCoachStandalone(data) : undefined
  if (standalone) return { ...standalone, ...(publication?.title && { title: publication.title }) }
  if (data.gridSize === 4 || isRectangularSize(data.gridSize) || isJigsawSize(data.gridSize)) {
    const reviewedE9uuExport = data.gridSize === 6 &&
      await coachConstraintPrefixHash(code, data, 1) === authoredE9uuXSumsCoachExport
    const reviewedE9uuXSums = reviewedE9uuExport && (!publication || publication.authoredRule === 'x-sum' &&
      publication.authoredSolution === coachE9uuXSumsSolution)
    const reviewedXSums = publication?.authoredRule === 'x-sum' || reviewedE9uuXSums
    const reviewedEntropicRunaround = publication?.authoredRule === 'sized-entropic-runaround' && data.gridSize === 6 &&
      await coachConstraintPrefixHash(code, data, 3) === '80e6ee3c1b96047b9e28201a75d19e68c6886f4bf61e3a01932b9bf4ec274cca'
    const reviewedRatioFreeZone = publication?.authoredRule === 'sized-ratio-free-zone' && data.gridSize === 7 &&
      await sourceHash(code, data) === coachRatioFreeZoneExport
    if (publication?.authoredRule === 'sized-ratio-free-zone' && !reviewedRatioFreeZone) {
      throw new Error('The Sudoku Coach export does not match the published Ratio Free Zone puzzle.')
    }
    const reviewedSkyscrapers = publication?.authoredRule === 'sized-skyscrapers' ||
      await coachConstraintPrefixHash(code, data, 1) === coachSkyscrapersExport
    const reviewedNonogram = publication?.authoredRule === 'sized-nonogram' ||
      await coachConstraintPrefixHash(code, data, 4) === coachNonogramExport
    if (fromCollection && (!publication || publication.hasAuthorInstructions) ||
      publication?.hasAuthorInstructions && publication.authoredRule !== 'wrapped-regions' && publication.authoredRule !== 'sized-nonogram' &&
      publication.authoredRule !== 'sized-skyscrapers' && publication.authoredRule !== 'x-sum' &&
      !reviewedEntropicRunaround && !reviewedRatioFreeZone &&
      !(publication?.declaredRules && 'noAdjacentRatioTwo' in publication.declaredRules)) {
      throw new Error('This puzzle has author instructions. Open it in Sudoku Coach to play with all its rules.')
    }
    const { givens, grid, rules, progress, givenCellColors, authoredArtwork, reviewedTitle } = await readCoachSized(data, code,
      reviewedNonogram, reviewedSkyscrapers,
      reviewedXSums)
    if (publication?.declaredRules && 'noAdjacentRatioTwo' in publication.declaredRules &&
      !rules.some(rule => rule.type === 'kropki' && rule.ratioTwo?.negative === true ||
        rule.type === 'labeled-dots' && rule.relation === 'ratio' && rule.negative === true)) {
      throw new Error('The Sudoku Coach export is missing the negative 2:1 Ratio rule from the published description.')
    }
    const publishedSolution = publication?.solution
    const authoredSolution = publishedSolution && isGridText(publishedSolution, grid) && !publishedSolution.includes('0') &&
      Array.from(givens).every((digit, cell) => digit === '0' || digit === publishedSolution[cell])
      ? publishedSolution : undefined
    if (publication?.hasAuthorInstructions && rules.some(rule => rule.type === 'quadruple')) {
      throw new Error('This puzzle has author instructions. Open it in Sudoku Coach to play with all its rules.')
    }
    const title = publication?.title ?? (reviewedE9uuXSums ? 'L19' : reviewedTitle)
    return { givens, grid, ...(grid.size !== 4 || 'regions' in grid || rules.length ? { sizedRules: rules } : {}), ...(progress && { progress }),
      ...(givenCellColors && { givenCellColors }),
      ...(authoredArtwork && { authoredArtwork }),
      ...(authoredSolution && { authoredSolution, authoredSolutionOnly: true as const }),
      ...(reviewedE9uuXSums && { authoredSolution: coachE9uuXSumsSolution, authoredSolutionOnly: true as const }),
      ...(title && { title }) }
  }
  if (data.gridSize !== 9) {
    throw new Error('Import supports 4 × 4, 5 × 5 Jigsaw, 6 × 6, 7 × 7 Jigsaw, 8 × 8, and 9 × 9 Sudoku Coach grids.')
  }
  if (publication === null) throw new Error('Open this short link in Sudoku Coach, then use Copy → Puzzle.')
  if (publication?.hasAuthorInstructions && !publication.authoredRule && !publication.declaredRules && !publication.whispersGuide) {
    throw new Error('This puzzle has author instructions. Open it in Sudoku Coach to play with all its rules.')
  }
  const givens = data.givenDigits === undefined ? EMPTY : data.givenDigits
  if (typeof givens !== 'string' || !/^[0-9]{81}$/.test(givens)) throw new Error('This Sudoku Coach puzzle has invalid givens.')
  const encodedLayers = data.givenConstraints ?? []
  if (!Array.isArray(encodedLayers)) throw new Error('This Sudoku Coach puzzle has invalid rules.')
  const coachSourceDigest = await sourceHash(code, data)
  const boxlessExtraHouseCenters = coachSourceDigest === coachBoxlessExtraHousesExport
    ? readPublishedCoachBoxlessExtraHouseCenters(data) : undefined
  if ((coachSourceDigest === coachBoxlessExtraHousesExport || publication?.authoredRule === 'boxless-extra-houses') &&
    !boxlessExtraHouseCenters) {
    throw new Error('The Sudoku Coach export does not match its published extra houses.')
  }
  const isFogLayer = (layer: unknown): layer is Record<string, unknown> => record(layer) && layer.type === 'fog'
  let fog = readCoachFog(encodedLayers.filter(isFogLayer))
  const constraints = fog ? encodedLayers.filter(layer => !isFogLayer(layer)) : encodedLayers
  const rowIndexerMatched = coachSourceDigest === coachRowIndexerExport
  const borderSumMatched = coachSourceDigest === coachBorderSumExport
  const sandwichRegionMatched = coachSourceDigest === coachSandwichRegionExport
  const threeLineMatched = coachSourceDigest === coachThreeLineExport
  if (publication?.authoredRule === 'row-indexer' && !rowIndexerMatched) {
    throw new Error('The Sudoku Coach export does not match its published Row Indexer markers.')
  }
  if (publication?.authoredRule === 'border-sum' && !borderSumMatched) {
    throw new Error('The Sudoku Coach export does not match its published Border Sum clues.')
  }
  if (publication?.authoredRule === 'sandwich-region' && !sandwichRegionMatched) {
    throw new Error('The Sudoku Coach export does not match its published Sandwich Region.')
  }
  const sandwichRegion = sandwichRegionMatched ? readCoachSandwichRegion(constraints) : undefined
  const rowIndexerRule = rowIndexerMatched ? readCoachRowIndexer(constraints) : undefined
  const borderSumRules = borderSumMatched ? readCoachBorderSumLayers(constraints) : []
  const boxlessNine = await readReviewedCoachBoxlessNine(code, data)
  if (boxlessNine) {
    if (publication?.hasAuthorInstructions) {
      throw new Error('This puzzle has author instructions. Open it in Sudoku Coach to play with all its rules.')
    }
    const regions: VariantPuzzle['regions'] = { type: 'partial', regions: [] }
    const ruleLayers = constraints.filter(layer => !record(layer) || layer.type !== 'cosmeticLine').map(layer => {
      if (!record(layer) || layer.type !== 'cage' || !Array.isArray(layer.segments) ||
        !layer.segments.every(segment => record(segment) && Array.isArray(segment.cells) &&
          record(segment.parameters) && Object.keys(segment.parameters).length === 0)) return layer
      // These unsummed nine-cell cages impose distinct digits. Their overlap
      // with numbered cages means they must stay separate from Killer totals.
      return { ...layer, type: 'region' }
    })
    const rules = readCoachRules(ruleLayers, { regions })
    const imported = makeImportedPuzzle('0'.repeat(81), rules, regions)
    const progress = readCoachProgress(data, '0'.repeat(81))
    return { ...imported, ...(progress && { progress }), authoredArtwork: boxlessNine.artwork }
  }
  const aqre = await readReviewedCoachAqre(code, data)
  const expectedAqreKind = publication?.authoredRule === 'aqre-snake' ? 'aqre-snake'
    : publication?.authoredRule === 'aqre-plus' ? 'aqre-plus' : undefined
  if (expectedAqreKind && aqre?.source.kind !== expectedAqreKind) {
    throw new Error('The Aqre export does not match its published shading rules.')
  }
  if (publication?.authoredRule === 'xv-empty-cosmetic-cage' &&
    await coachConstraintPrefixHash(code, data, 4) !== '8518f3fb3c90f87ce51db6de41e48f5b84310d2a1277d33dce5d76dab836691c') {
    throw new Error('The XV Entropy export does not match its reviewed empty cage layer.')
  }
  if (aqre) {
    const source = aqre.source
    const regions: VariantPuzzle['regions'] = { type: 'partial', regions: [] }
    const rules: VariantRule[] = readCoachRules(source.otherRules, { regions })
    rules.push(...source.renbanPaths.map(cells => ({ type: 'renban' as const, cells })))
    rules.push({
      type: 'aqre',
      kind: source.kind === 'aqre-plus' ? 'plus' : 'snake',
      regions: source.regions.map(({ cells, count }) => ({
        cells,
        ...(count && { count: count.type === 'digit'
          ? { type: 'digit-cell' as const, cell: count.cell }
          : count }),
      })),
      givenShades: source.givenShades.map(({ cell, color }) => ({
        cell,
        shade: color === 'blue' ? 'shaded' as const : 'unshaded' as const,
      })),
    })
    const imported = makeImportedPuzzle(givens, rules, regions)
    const progress = readCoachProgress(data, source.givens)
    return { ...imported, ...(progress && { progress }), ...(publication?.title && { title: publication.title }) }
  }
  const entropyGroupOrder = await readReviewedCoachEntropyGroupOrder(code, data)
  const entropyBreaks = await readReviewedCoachEntropyBreaks(code, data)
  const sunnyEntropyMatch = await coachConstraintPrefixHash(code, data, 6) === sunnyEntropyExport
  if (publication?.authoredRule === 'entropy-window-groups' && !sunnyEntropyMatch) {
    throw new Error('The Global Entropy export does not match its reviewed shape clues.')
  }
  if (publication?.authoredRule === 'entropic-breaks' && !entropyBreaks) {
    throw new Error('The Entropic Spiral source does not match its published broken-line instructions.')
  }
  if (publication?.authoredRule === 'entropic-group-order' && !entropyGroupOrder) {
    throw new Error('The Entropic Order source does not match its published outside clues.')
  }
  const textClues = await readReviewedCoachTextClues(code, data)
  const magicSquare = await readCoachMagicSquare(code, data)
  const unknownCageSums = await readCoachUnknownCageSums(code, data)
  const distantNeighbors = await readCoachDistantNeighbors(code, data)
  const authoredAsnFXSums = !publication && constraints.some(layer => record(layer) && layer.type === 'cosmeticText') &&
    await coachConstraintPrefixHash(code, data, 1) === authoredAsnFXSumsCoachExport
  const authoredAllBlackDots = !publication && constraints.some(layer => record(layer) && layer.type === 'ratio') &&
    await coachConstraintPrefixHash(code, data, 6) === allBlackDotsCoachExport
  const reviewed220VLineLegend = !publication && constraints.some(layer => record(layer) && layer.type === 'cosmeticLine') &&
    await coachConstraintPrefixHash(code, data, 6) === coach220VLineColoursExport
  if (publication?.authoredRule === 'unknown-cage-sums' && !unknownCageSums) {
    throw new Error('The Sudoku Coach export does not match its published unknown cage totals.')
  }
  if (publication?.authoredRule === 'distant-neighbors' && !distantNeighbors) {
    throw new Error('The Sudoku Coach export does not match its published box identity clues.')
  }
  const artworkData = sunnyEntropyMatch
    ? { ...data, givenConstraints: (data.givenConstraints as unknown[]).slice(0, 6) } : data
  const reviewedArtwork = await readReviewedCoachArtwork(code, constraints, artworkData)
  const underpromotionRule = reviewedArtwork?.title === 'Underpromotion' ? (() => {
    const cells = reviewedArtwork.artwork.flatMap(mark => mark.type === 'tile'
      ? [(mark.center[1] - .5) * 9 + mark.center[0] - .5] : [])
    if (cells.length !== 33 || cells.some(cell => !Number.isInteger(cell) || cell < 0 || cell >= 81) ||
      new Set(cells).size !== cells.length) {
      throw new Error('The Sudoku Coach Underpromotion export has invalid square marks.')
    }
    const pairs: [number, number][] = []
    for (let first = 0; first < cells.length; first++) for (let second = first + 1; second < cells.length; second++) {
      const a = cells[first], b = cells[second]
      const rows = Math.abs(Math.floor(a / 9) - Math.floor(b / 9))
      const columns = Math.abs(a % 9 - b % 9)
      if (rows === 1 && columns === 2 || rows === 2 && columns === 1) pairs.push([a, b])
    }
    if (pairs.length !== 42) throw new Error('The Sudoku Coach Underpromotion export has invalid knight pairs.')
    return { type: 'knight-pair-relations' as const, pairs }
  })() : undefined
  const cosmeticLineArtwork = !borderSumMatched && !reviewedArtwork && !reviewed220VLineLegend
    ? readCoachCosmeticLineArtwork(constraints) : undefined
  const artwork = reviewedArtwork ?? cosmeticLineArtwork
  if (publication?.authoredRule === 'reviewed-artwork' && !artwork?.layers) {
    throw new Error('The CS1G export does not match its reviewed authored artwork.')
  }
  let regions: VariantPuzzle['regions'] = Array.isArray(data.regions) && data.regions.length === 0
    ? { type: 'partial', regions: [] } : readRegions(data.regions)
  if (publication?.authoredRule === 'partial-regions' && !artwork?.partialRegions) {
    throw new Error('The export does not match its published region outlines.')
  }
  const hasQuadruples = constraints.some(layer => record(layer) && layer.type === 'quadruple')
  const declaredLettered = publication?.authoredRule === 'lettered-quadruples'
  const lettered = await coachConstraintPrefixHash(code, data, 12) === sandwichRollExport && (!publication || declaredLettered)
  const guideLayers = !lettered && !sandwichRegionMatched && constraints.some(layer => record(layer) && layer.type === 'whisper') &&
    constraints.some(layer => record(layer) && layer.type === 'cosmeticShape')
    ? constraints.filter(layer => record(layer) && (layer.type === 'cosmeticShape' || layer.type === 'cosmeticText')) : []
  const artworkLayers = artwork && Array.isArray(artwork.layers) ? artwork.layers : artwork ? [artwork.layer] : []
  const cellColours = readCoachColourCells(data.colours, data.givenColours)
  const hasShapeLayer = constraints.some(layer => record(layer) && layer.type === 'cosmeticShape')
  const declaredInsideGrid = publication?.authoredRule === 'inside-grid'
  const exportHash = (!publication && hasQuadruples || declaredInsideGrid || declaredLettered || hasShapeLayer || !fog && cellColours?.some(Boolean))
    ? await (Array.isArray(data.givenConstraints)
      ? sourceHashPrefix(code, data, data.givenConstraints.length)
      : sourceHash(code, data)) : undefined
  const entropyLayers = sunnyEntropyMatch
    ? constraints.slice(0, 6).filter(layer => record(layer) && layer.type === 'cosmeticShape') : []
  const entropyGroups = entropyLayers.length ? parseCoachEntropyWindowGroups(entropyLayers) : undefined
  if (sunnyEntropyMatch && (!entropyGroups || entropyGroups.length !== 14)) {
    throw new Error('The Sudoku Coach export does not match its published Global Entropy shape windows.')
  }
  const textClueLayers = textClues || entropyGroupOrder
    ? constraints.filter(layer => record(layer) && layer.type === 'cosmeticText') : []
  const reviewedLayers = [...artworkLayers, ...entropyLayers, ...textClueLayers,
    ...(unknownCageSums ? constraints.filter(layer => record(layer) && layer.type === 'cosmeticText') : [])]
  const encodedRules = entropyGroupOrder ? entropyGroupOrder.source.otherRules
    : unknownCageSums ? constraints.filter(layer => record(layer) && layer.type !== 'cage' && layer.type !== 'cosmeticText')
    : guideLayers.length ? constraints.filter(layer => !guideLayers.includes(layer))
    : reviewedLayers.length ? constraints.filter(layer => !reviewedLayers.includes(layer)) : constraints
  const insideGrid = await coachConstraintPrefixHash(code, data, 14) === codeCrackerExport && (!publication || declaredInsideGrid)
  if (declaredLettered && !lettered) throw new Error('The export does not match its published lettered Quadruples.')
  if (declaredInsideGrid && !insideGrid) throw new Error('The export does not match its published Inside Grid.')
  const rawQuadArrows = !publication && await coachConstraintPrefixHash(code, data, 1) === quadArrowsExport
  let reviewedColorReview = !fog && !publication?.hasAuthorInstructions && exportHash
    ? reviewedCoachColorExports.get(exportHash) : undefined
  let reviewedColorTitle = reviewedColorReview?.title
  if (!reviewedColorTitle && !fog && !publication?.hasAuthorInstructions && Array.isArray(data.givenConstraints)) {
    for (const [reviewedHash, review] of reviewedCoachColorExports) {
      if (review.constraintCount === undefined || data.givenConstraints.length <= review.constraintCount) continue
      if (await coachConstraintPrefixHash(code, data, review.constraintCount) === reviewedHash) {
        reviewedColorReview = review
        reviewedColorTitle = review.title
        break
      }
    }
  }
  const authoredRule = rawQuadArrows ? 'quad-arrows' : magicSquare ? 'magic-square' : unknownCageSums ? 'unknown-cage-sums' :
    distantNeighbors ? 'distant-neighbors' : authoredAsnFXSums ? 'x-sum' :
      reviewed220VLineLegend ? 'line-colours' : authoredAllBlackDots ? 'all-black-dots' :
        rowIndexerMatched ? 'row-indexer' : borderSumMatched ? 'border-sum' : sandwichRegionMatched ? 'sandwich-region' : publication?.authoredRule
  const sourceRules = rowIndexerMatched
    ? encodedRules.filter(layer => !record(layer) || layer.type !== 'cosmeticShape')
    : borderSumMatched
      ? encodedRules.filter(layer => !record(layer) || layer.type !== 'cosmeticText' && layer.type !== 'cosmeticLine')
      : sandwichRegionMatched
        ? encodedRules.filter(layer => !record(layer) || layer.type !== 'cosmeticShape' && layer.type !== 'cosmeticText' && layer.type !== 'sandwich')
      : distantNeighbors ? encodedRules.filter(layer => !record(layer) || layer.type !== 'cosmeticLine') : encodedRules
  // Lettered Quadruples use decorative text and shapes alongside unrelated
  // guide artwork. Keep their captions and circles while filtering guide art.
  const letteredLayers = constraints.filter(layer => {
    if (!record(layer)) return true
    if (layer.type === 'cosmeticText' && record(layer.settings)) {
      return layer.settings.gridSnapToCentres === false && layer.settings.gridSnapToEdges === false
    }
    if (layer.type === 'cosmeticShape' && record(layer.settings)) return layer.settings.gridSnapToCorners === true
    return !guideLayers.includes(layer)
  })
  const ruleArtwork: AuthoredMark[] = []
  let rules = lettered ? readCoachLetteredQuadruples(letteredLayers)
    : insideGrid ? readCoachInsideGrid(encodedRules) : readCoachRules(sourceRules, { regions, authoredRule, artwork: ruleArtwork })
  if (sandwichRegion) rules.push(sandwichRegion)
  if (textClues) rules.push(textClues.rule)
  if (entropyGroupOrder) rules.push(...entropyGroupOrder.source.orders.map(({ cells, digits }) => ({
    type: 'digit-order' as const, cells: [...cells], digits: [...digits],
  })))
  if (entropyBreaks) rules.push(...entropyBreaks.rules)
  if (magicSquare) rules.push(magicSquare)
  if (unknownCageSums) rules.push(unknownCageSums.rule)
  if (distantNeighbors) rules.push(distantNeighbors)
  if (underpromotionRule) rules.push(underpromotionRule)
  if (rowIndexerRule) rules.push(rowIndexerRule)
  if (borderSumRules.length) rules.push(...borderSumRules)
  if (entropyGroups) rules.push(...entropyGroups.map(group => ({ type: 'entropy-window-group' as const, ...group })))
  const reviewedRomeoAndJuliet = exportHash === coachRomeoAndJulietExport && !publication?.hasAuthorInstructions
  if (artwork?.partialRegions) {
    const marked = rules.filter(rule => rule.type === 'extra-house')
    if (regions?.type !== 'partial' || !marked.length) throw new Error('The Bento puzzle is missing its marked regions.')
    regions = { type: 'partial', regions: marked.map(rule => [...rule.cells].sort((a, b) => a - b)) }
    rules = rules.filter(rule => rule.type !== 'extra-house')
  }
  if (authoredRule === 'quad-arrows' && !rules.some(rule => rule.type === 'quadruple-sum')) {
    throw new Error('This Sudoku Coach Quad-Arrows export is missing its circles.')
  }
  const palette = Array.isArray(data.colours) ? data.colours : []
  const cageCaptionOffsets = readCoachCageCaptionOffsets(constraints)
  const guidePuzzle = { version: 1 as const, givens, regions, rules: rules.filter(rule => rule.type === 'whispers') }
  const whispersGuide = guideLayers.length > 0 && cellColours !== undefined && isCoachWhispersGuide(
    cellColours.map(shade => shade === '' ? '' : shade.length === 1 ? palette[COACH_BASE62.indexOf(shade)] : undefined),
    guideLayers, guidePuzzle,
  )
  if (guideLayers.length > 0 && !whispersGuide || publication?.whispersGuide && !whispersGuide) {
    throw new Error('This Sudoku Coach puzzle has an unsupported Whispers guide.')
  }
  const declaredMirroredRenban = publication?.authoredRule === 'mirrored-renban'
  if (declaredMirroredRenban && (!cellColours || !coachMirroredRenbansMatch(cellColours, rules, true))) {
    throw new Error('The Sudoku Coach export does not match its published mirrored Renban rules and markings.')
  }
  const unsupportedDrawings = publication && COACH_DRAWINGS.some(key => hasData(data[key]) &&
    !(key === 'cells' && boxlessExtraHouseCenters && !readCoachQuickDraw(data)))
  if (unsupportedDrawings || !cellColours) throw new Error('This Sudoku Coach puzzle has unsupported authored markings.')
  const regionLegend = !fog && regions?.type === 'jigsaw' && cellColours.length
    ? readCoachColorNames(cellColours, palette) : undefined
  const reviewedRomeoAndJulietColors = reviewedRomeoAndJuliet ? readCoachColorNames(cellColours, palette) : undefined
  if (reviewedRomeoAndJuliet && !reviewedRomeoAndJulietColors) {
    throw new Error('The Sudoku Coach Romeo and Juliet export has invalid cell colors.')
  }
  const boxlessExtraHouseColors = boxlessExtraHouseCenters ? readCoachColorNames(cellColours, palette) : undefined
  let givenCellColors = boxlessExtraHouseColors ?? reviewedRomeoAndJulietColors ?? (regionLegend &&
    validGivenCellColors(regionLegend, { puzzle: { version: 1, givens, regions } }) ? regionLegend : undefined)
  let fillTitle: string | undefined = givenCellColors
    ? reviewedRomeoAndJuliet ? 'Romeo and Juliet' : reviewedColorTitle : undefined
  if (!givenCellColors && !whispersGuide && !declaredMirroredRenban) {
    const remaining = coachColoursWithoutExtraHouses(cellColours, rules)
    if (remaining.some(Boolean) && !coachMirroredRenbansMatch(remaining, rules, false)) {
      if (!fog && !publication?.hasAuthorInstructions) {
        const plainCollectionArtwork = !rules.length && (!regions || regions.type === 'boxes') &&
          (fromCollection || LEGACY_COACH_CODE.test(code))
        const fills = readCoachColorNames(remaining, palette)
        if (fills && !plainCollectionArtwork) fillTitle = reviewedColorTitle ?? await reviewedCoachFillTitle(data, fills)
        if (plainCollectionArtwork || fillTitle || reviewedColorReview) givenCellColors = fills
      }
      if (!givenCellColors) {
        const cellColors = fog && regions?.type === 'jigsaw' && !publication?.hasAuthorInstructions
          ? readCoachFogCellColors(fog, cellColours, palette) : undefined
        if (!fog || !cellColors) throw new Error('This Sudoku Coach puzzle has unsupported authored markings.')
        fog = { ...fog, cellColors }
      }
    }
  }
  if (authoredRule === 'all-black-dots') {
    const blackLayers = rules.filter((rule): rule is Extract<VariantRule, { type: 'kropki' }> =>
      rule.type === 'kropki' && rule.ratioTwo !== undefined)
    if (!blackLayers.length) {
      throw new Error('The Sudoku Coach export is missing the black Kropki dot layer from the published rules.')
    }
    // Native negative Kropki exempts edges with either color of dot. The
    // author's complete black-dot rule exempts only the black dots.
    if (rules.some(rule => rule.type === 'kropki' && rule.consecutive?.pairs?.length)) {
      throw new Error('This Sudoku Coach puzzle uses white dots with an authored complete black-dot rule.')
    }
    for (const black of blackLayers) black.ratioTwo = { ...black.ratioTwo!, negative: true }
  }
  const declaration = publication?.declaredRules
  if (declaration && 'cageTotals' in declaration) {
    const cages = rules.flatMap(rule => rule.type === 'killer-cages' ? rule.cages : [])
    if (!cages.length || cages.some(cage => !declaration.cageTotals.includes(cage.sum))) {
      throw new Error('The Sudoku Coach cage totals do not match the published description.')
    }
  } else if (declaration && 'globalEntropy' in declaration && (!rules.some(rule => rule.type === 'global-entropy') ||
    !declaration.adjacentTotals.every(sum => rules.some(rule => rule.type === 'adjacent-total' && rule.sum === sum)))) {
    throw new Error('The Sudoku Coach export is missing rules from the published description.')
  } else if (declaration && 'noAdjacentRatioTwo' in declaration &&
    !rules.some(rule => rule.type === 'kropki' && rule.ratioTwo?.negative === true ||
      rule.type === 'labeled-dots' && rule.relation === 'ratio' && rule.negative === true)) {
    throw new Error('The Sudoku Coach export is missing the negative 2:1 Ratio rule from the published description.')
  }
  const imported = makeImportedPuzzle(givens, rules, regions, fog)
  const progress = readCoachProgress(data, givens)
  const title = publication?.title ?? artwork?.title ?? textClues?.title ?? (sandwichRegionMatched ? 'Outside of the Box' : threeLineMatched ? '3-line Puzzle' : undefined) ?? (entropyBreaks && 'Entropic Spiral') ??
    (entropyGroupOrder && 'Entropic Order') ?? fillTitle ??
    (authoredAsnFXSums ? 'X sums #3' : rawQuadArrows ? 'Quad-Arrows' : insideGrid ? 'Code Cracker' : lettered ? 'Sandwich Roll ;)' : undefined)
  const authoredArtwork = [...(artwork?.artwork ?? []), ...(textClues?.artwork ?? []), ...cageCaptionOffsets, ...ruleArtwork]
  return { ...imported, ...(title && { title }), ...(progress && { progress }),
    ...(sandwichRegionMatched && { authoredSolution: coachSandwichRegionPublishedSolution, authoredSolutionOnly: true as const }),
    ...(threeLineMatched && { authoredSolution: coachThreeLinePublishedSolution, authoredSolutionOnly: true as const }),
    ...(unknownCageSums && { authoredSolution: unknownCageSums.authoredSolution, authoredSolutionOnly: true as const }),
    ...(authoredArtwork.length > 0 && { authoredArtwork }),
    ...(whispersGuide && { whispersGuide: true }), ...(givenCellColors && { givenCellColors }) }
}

function readCoachPairMarkers(constraint: Record<string, unknown>, kind: 'difference' | 'ratio') {
  const { settings, segments } = constraint
  if (Object.keys(constraint).some(key => !['id', 'type', 'segments', 'settings'].includes(key))) {
    throw new Error(`This Sudoku Coach ${kind} layer has unsupported fields.`)
  }
  if (hasData(settings) && (!record(settings) ||
    Object.keys(settings).some(key => key !== 'negativeConstraint') ||
    settings.negativeConstraint !== undefined && typeof settings.negativeConstraint !== 'boolean')) {
    throw new Error(`This Sudoku Coach puzzle uses unsupported settings for ${kind}.`)
  }
  if (!Array.isArray(segments)) throw new Error(`This Sudoku Coach puzzle has invalid ${kind} markers.`)
  const markers = segments.map(segment => {
    if (!record(segment) || Object.keys(segment).some(key => key !== 'cells' && key !== 'parameters') ||
      !Array.isArray(segment.cells) || segment.cells.length !== 2 ||
      !record(segment.parameters) || Object.keys(segment.parameters).some(key => key !== kind)) {
      throw new Error(`This Sudoku Coach puzzle has an invalid ${kind} marker.`)
    }
    const amount = segment.parameters[kind]
    return { cells: segment.cells as [number, number], amount: amount === undefined ? (kind === 'difference' ? 1 : 2) : amount }
  })
  return { markers, negative: record(settings) && settings.negativeConstraint === true }
}

function coachOutsideRay(side: OutsideSide, index: number, size = 9) {
  const direction = side === 'top' ? 'south' : side === 'bottom' ? 'north' : side === 'left' ? 'east' : 'west'
  const cells = Array.from({ length: size }, (_, i) => side === 'top' ? i * size + index : side === 'bottom' ? (size - 1 - i) * size + index
    : side === 'left' ? index * size + i : index * size + size - 1 - i)
  return { direction, cells } as const
}

function readCoachSandwichRegion(constraints: readonly unknown[]): Extract<VariantRule, { type: 'sandwich-region' }> {
  const invalid = new Error('The Sudoku Coach export does not match the reviewed Sandwich Region clues.')
  const emptyObject = (value: unknown) => record(value) && Object.keys(value).length === 0
  const layers = constraints.filter(record)
  const types = ['region', 'whisper', 'sandwich', 'cosmeticShape', 'cosmeticText']
  if (layers.length !== constraints.length || layers.length !== types.length ||
    types.some(type => layers.filter(layer => layer.type === type).length !== 1)) throw invalid
  const [region] = layers.filter(layer => layer.type === 'region')
  const [sandwich] = layers.filter(layer => layer.type === 'sandwich')
  const [shape] = layers.filter(layer => layer.type === 'cosmeticShape')
  const [text] = layers.filter(layer => layer.type === 'cosmeticText')
  const regionSegment = Array.isArray(region.segments) ? region.segments[0] : undefined
  if (Object.keys(region).sort().join(',') !== 'id,segments,settings,type' ||
    !record(region.settings) || Object.keys(region.settings).sort().join(',') !== 'colour,opacity' ||
    region.settings.colour !== '#ff0000' || region.settings.opacity !== 64 ||
    !Array.isArray(region.segments) || region.segments.length !== 1 || !record(regionSegment) ||
    Object.keys(regionSegment).sort().join(',') !== 'cells,parameters' || !Array.isArray(regionSegment.cells) ||
    regionSegment.cells.length !== 7 || !regionSegment.cells.every(cell => Number.isInteger(cell) && Number(cell) >= 0 && Number(cell) < 81) ||
    new Set(regionSegment.cells).size !== 7 || !emptyObject(regionSegment.parameters) ||
    Object.keys(sandwich).sort().join(',') !== 'id,segments,settings,type' ||
    !Array.isArray(sandwich.segments) || sandwich.segments.length !== 0 || !emptyObject(sandwich.settings)) throw invalid

  const markerPositions = (layer: Record<string, unknown>, marker: 'shape' | 'text') => {
    const settings = layer.settings
    const expectedSettings = marker === 'shape'
      ? { colour: '#ff0000', gridZoomOut: 1, opacity: 64, shapeSize: 100 }
      : { opacity: 82, positionVerticalOffset: 10 }
    if (Object.keys(layer).sort().join(',') !== 'id,segments,settings,type' ||
      !record(settings) || Object.keys(settings).sort().join(',') !== Object.keys(expectedSettings).sort().join(',') ||
      Object.entries(expectedSettings).some(([key, value]) => settings[key] !== value) ||
      !Array.isArray(layer.segments) || layer.segments.length !== 2) throw invalid
    return layer.segments.map(segment => {
      if (!record(segment) || Object.keys(segment).sort().join(',') !== 'cells,parameters' ||
        !Array.isArray(segment.cells) || segment.cells.length !== 1 || !Array.isArray(segment.cells[0]) ||
        segment.cells[0].length !== 2 || !segment.cells[0].every(Number.isFinite) || !record(segment.parameters)) throw invalid
      const [x, y] = segment.cells[0] as [number, number]
      if (marker === 'shape' && (Object.keys(segment.parameters).length !== 1 || segment.parameters.shape !== 'rect') ||
        marker === 'text' && (Object.keys(segment.parameters).length !== 1 || segment.parameters.text !== '?')) throw invalid
      const side: OutsideSide | undefined = x >= .5 && x <= 8.5 && Number.isInteger(x - .5) && y === -.5 ? 'top'
        : x >= .5 && x <= 8.5 && Number.isInteger(x - .5) && y === 9.5 ? 'bottom'
          : y >= .5 && y <= 8.5 && Number.isInteger(y - .5) && x === -.5 ? 'left'
            : y >= .5 && y <= 8.5 && Number.isInteger(y - .5) && x === 9.5 ? 'right' : undefined
      if (!side) throw invalid
      const index = side === 'top' || side === 'bottom' ? x - .5 : y - .5
      return { side, index }
    })
  }
  const positions = markerPositions(shape, 'shape')
  const textPositions = markerPositions(text, 'text')
  if (positions.length !== textPositions.length || positions.some((position, index) =>
    position.side !== textPositions[index].side || position.index !== textPositions[index].index) ||
    positions.some(position => position.side !== 'top' && position.side !== 'left') ||
    new Set(positions.map(({ side, index }) => `${side}:${index}`)).size !== 2) throw invalid
  const clues = positions.map(({ side, index }) => coachOutsideRay(side, index))
  const [top, left] = clues
  if (top.direction !== 'south' || top.cells[0] % 9 !== 1 ||
    left.direction !== 'east' || Math.floor(left.cells[0] / 9) !== 6) throw invalid
  return { type: 'sandwich-region', cells: regionSegment.cells as number[], clues }
}

function readCoachRowIndexer(constraints: readonly unknown[]): Extract<VariantRule, { type: 'row-indexer' }> {
  const invalid = new Error('The Sudoku Coach export does not match its published Row Indexer markers.')
  const layers = constraints.filter((layer): layer is Record<string, unknown> => record(layer) && layer.type === 'cosmeticShape')
  if (layers.length !== 1) throw invalid
  const [layer] = layers
  const settings = layer.settings
  if (Object.keys(layer).some(key => !['id', 'type', 'segments', 'settings'].includes(key)) ||
    !record(settings) || Object.keys(settings).length !== 4 || settings.opacity !== 90 || settings.colour !== '#1a90ff' ||
    settings.shapeSize !== 100 || settings.borderThickness !== 0 || !Array.isArray(layer.segments) || layer.segments.length !== 23) throw invalid
  const cells = layer.segments.map(segment => {
    if (!record(segment) || Object.keys(segment).some(key => key !== 'cells' && key !== 'parameters') ||
      !Array.isArray(segment.cells) || segment.cells.length !== 1 || !Array.isArray(segment.cells[0]) ||
      segment.cells[0].length !== 2 || !record(segment.parameters) || Object.keys(segment.parameters).length !== 1 ||
      segment.parameters.shape !== 'rect') throw invalid
    const [column, row] = segment.cells[0]
    if (typeof column !== 'number' || typeof row !== 'number' ||
      ![column, row].every(value => Number.isInteger(value - .5) && value >= .5 && value <= 8.5)) throw invalid
    return (row - .5) * 9 + column - .5
  })
  if (new Set(cells).size !== cells.length) throw invalid
  return { type: 'row-indexer', cells: cells.sort((a, b) => a - b) }
}

function readCoachBorderSums(constraint: Record<string, unknown>): Extract<VariantRule, { type: 'border-sum' }>[] {
  const invalid = new Error('The Sudoku Coach export does not match its published Border Sum clues.')
  const settings = constraint.settings
  if (constraint.type !== 'cosmeticText' ||
    Object.keys(constraint).some(key => !['id', 'type', 'segments', 'settings'].includes(key)) ||
    !record(settings) || Object.keys(settings).length !== 2 || settings.gridZoomOut !== 1 || settings.textSize !== 75 ||
    !Array.isArray(constraint.segments) || constraint.segments.length !== 16) throw invalid
  const cellCenter = (coordinate: number) => coordinate >= .5 && coordinate <= 8.5 && Number.isInteger(coordinate - .5)
  const clues: Extract<VariantRule, { type: 'border-sum' }>[] = []
  const seen = new Set<string>()
  for (const segment of constraint.segments) {
    if (!record(segment) || Object.keys(segment).some(key => key !== 'cells' && key !== 'parameters') ||
      !Array.isArray(segment.cells) || segment.cells.length !== 1 || !Array.isArray(segment.cells[0]) ||
      segment.cells[0].length !== 2 || !segment.cells[0].every(Number.isFinite) || !record(segment.parameters) ||
      Object.keys(segment.parameters).length !== 1 || typeof segment.parameters.text !== 'string') throw invalid
    const [x, y] = segment.cells[0] as [number, number]
    const side = cellCenter(x) && y === -.5 ? 'top' : cellCenter(x) && y === 9.5 ? 'bottom'
      : cellCenter(y) && x === -.5 ? 'left' : cellCenter(y) && x === 9.5 ? 'right' : undefined
    const sum = Number(segment.parameters.text)
    if (!side || !/^(?:[6-9]|1[0-9]|2[0-4])$/.test(segment.parameters.text) || sum < 6 || sum > 24) throw invalid
    const index = (side === 'top' || side === 'bottom' ? x : y) - .5
    const line = `${side}:${index}`
    if (seen.has(line)) throw invalid
    seen.add(line)
    clues.push({ type: 'border-sum', ...coachOutsideRay(side, index), sum })
  }
  return clues
}

function readCoachAlternativeCages(constraint: Record<string, unknown>): Extract<VariantRule, { type: 'alternative-cages' }> {
  const invalid = new Error('The Sudoku Coach export does not match its published Border Sum cages.')
  const settings = constraint.settings
  if (constraint.type !== 'cosmeticText' ||
    Object.keys(constraint).some(key => !['id', 'type', 'segments', 'settings'].includes(key)) ||
    !record(settings) || Object.keys(settings).length !== 4 || settings.gridResolution !== 4 || settings.textSize !== 35 ||
    settings.outlineColour !== '#000000' || settings.outlineThickness !== 1 ||
    !Array.isArray(constraint.segments) || constraint.segments.length !== 4) throw invalid
  const cages: { cells: number[]; sums: [number, number] }[] = []
  const seen = new Set<number>()
  for (const segment of constraint.segments) {
    if (!record(segment) || Object.keys(segment).some(key => key !== 'cells' && key !== 'parameters') ||
      !Array.isArray(segment.cells) || segment.cells.length !== 1 || !Array.isArray(segment.cells[0]) ||
      segment.cells[0].length !== 2 || !segment.cells[0].every(Number.isFinite) || !record(segment.parameters) ||
      Object.keys(segment.parameters).length !== 1 || typeof segment.parameters.text !== 'string') throw invalid
    const [columnCenter, rowOffset] = segment.cells[0] as [number, number]
    const row = rowOffset - .125
    if (columnCenter < .5 || columnCenter > 8.5 || !Number.isInteger(columnCenter - .5) ||
      row < 0 || row > 8 || !Number.isInteger(row)) throw invalid
    const match = /^(\d{1,2})\/(\d{1,2})$/.exec(segment.parameters.text)
    if (!match) throw invalid
    const sums = match.slice(1).map(Number)
    if (sums.some(sum => sum < 1 || sum > 9) || sums[0] === sums[1]) throw invalid
    const cell = row * 9 + columnCenter - .5
    if (seen.has(cell)) throw invalid
    seen.add(cell)
    cages.push({ cells: [cell], sums: [sums[0], sums[1]] })
  }
  return { type: 'alternative-cages', cages }
}

function readCoachBorderSumLayers(constraints: readonly unknown[]): Extract<VariantRule, { type: 'border-sum' | 'alternative-cages' }>[] {
  const invalid = new Error('The Sudoku Coach export does not match its published Border Sum artwork.')
  const textLayers = constraints.filter((layer): layer is Record<string, unknown> => record(layer) && layer.type === 'cosmeticText')
  const lineLayers = constraints.filter((layer): layer is Record<string, unknown> => record(layer) && layer.type === 'cosmeticLine')
  if (textLayers.length !== 2 || lineLayers.length !== 1) throw invalid
  const [lineLayer] = lineLayers
  const settings = lineLayer.settings
  if (!Array.isArray(lineLayer.segments) || lineLayer.segments.length !== 40 || !record(settings) ||
    Object.keys(settings).length !== 6 || settings.lineThickness !== 4 || settings.borderColour !== '#000000' ||
    settings.borderThickness !== 1 || settings.gridResolution !== 9 || settings.gridSnapToCentres !== false ||
    settings.gridSnapToCorners !== true) throw invalid
  return [...readCoachBorderSums(textLayers[0]), readCoachAlternativeCages(textLayers[1])]
}

function readCoachXSums(constraint: Record<string, unknown>, segments: readonly unknown[], size = 9) {
  const { settings } = constraint
  if (constraint.type !== 'cosmeticText' ||
    Object.keys(constraint).some(key => !['id', 'type', 'segments', 'settings'].includes(key))) {
    throw new Error('This Sudoku Coach X-Sums layer has unsupported fields.')
  }
  if (settings !== undefined && (!record(settings) || Object.keys(settings).some(key =>
    !['gridZoomOut', 'gridSnapToCorners', 'gridSnapToEdges', 'textSize'].includes(key)) ||
    (settings.gridZoomOut !== undefined && settings.gridZoomOut !== 1) ||
    (settings.gridSnapToCorners !== undefined && settings.gridSnapToCorners !== false) ||
    (settings.gridSnapToEdges !== undefined && settings.gridSnapToEdges !== false) ||
    (settings.textSize !== undefined && !(typeof settings.textSize === 'number' && Number.isFinite(settings.textSize) && settings.textSize > 0)))) {
    throw new Error('This Sudoku Coach X-Sums layer uses unsupported settings.')
  }
  const clues: Extract<VariantRule, { type: 'x-sum' }>[] = []
  const outsideLines = new Set<string>()
  const cellCenter = (coordinate: number) => coordinate >= 0.5 && coordinate <= size - 0.5 && Number.isInteger(coordinate - 0.5)
  for (const segment of segments) {
    if (!record(segment) || Object.keys(segment).some(key => key !== 'cells' && key !== 'parameters') ||
      !Array.isArray(segment.cells) || segment.cells.length !== 1 ||
      !Array.isArray(segment.cells[0]) || segment.cells[0].length !== 2 ||
      !segment.cells[0].every(Number.isFinite) || !record(segment.parameters) ||
      Object.keys(segment.parameters).length !== 1 || typeof segment.parameters.text !== 'string') {
      throw new Error('This Sudoku Coach puzzle has an invalid X-Sum label.')
    }
    const { text } = segment.parameters
    if (!text) continue
    const [x, y] = segment.cells[0] as [number, number]
    const side = cellCenter(x) && y === -0.5 ? 'top' : cellCenter(x) && y === size + 0.5 ? 'bottom'
      : cellCenter(y) && x === -0.5 ? 'left' : cellCenter(y) && x === size + 0.5 ? 'right' : undefined
    const sum = Number(text)
    const maximum = size * (size + 1) / 2
    if (!side || !/^[1-9][0-9]?$/.test(text) || sum > maximum) {
      throw new Error(`This Sudoku Coach X-Sum needs a total from 1 through ${maximum} beside a row or column.`)
    }
    const index = (side === 'top' || side === 'bottom' ? x : y) - 0.5
    const line = `${side}:${index}`
    if (outsideLines.has(line)) throw new Error('This Sudoku Coach X-Sums puzzle has multiple totals for the same outside line.')
    outsideLines.add(line)
    clues.push({ type: 'x-sum', ...coachOutsideRay(side, index, size), sum })
  }
  return clues
}

function readCoachRules(constraints: unknown, { regions, grid, authoredRule, artwork }: {
  regions?: VariantPuzzle['regions']; grid?: SizedGrid; authoredRule?: CoachPublication['authoredRule']; artwork?: AuthoredMark[]
} = {}): VariantRule[] {
  if (!Array.isArray(constraints)) throw new Error('This Sudoku Coach puzzle has invalid rules.')
  const rules: VariantRule[] = []
  const numbered = new Set(constraints.flatMap(constraint => {
    if (!record(constraint) || constraint.type !== 'ratio' && constraint.type !== 'difference') return []
    const { type } = constraint
    const defaultValue = type === 'ratio' ? 2 : 1
    return readCoachPairMarkers(constraint, type).markers.some(mark => mark.amount !== defaultValue) ? [type] : []
  }))
  const drawnLines: Record<string, unknown>[] = []
  for (const constraint of constraints) {
    if (!record(constraint) || !Array.isArray(constraint.segments) || typeof constraint.type !== 'string') {
      throw new Error('This Sudoku Coach puzzle has invalid rules.')
    }
    if (!COACH_CONSTRAINT_TYPES.has(constraint.type)) {
      throw new Error(`This Sudoku Coach puzzle uses an unsupported rule type (${constraint.type}).`)
    }
    // Sudoku Coach's `oddEven` layer is a legacy cell-mark format. Its
    // segments are not the alternating-line representation used by the app.
    // Reject it until the original encoded cell parities can be preserved.
    if (constraint.type === 'oddEven') {
      throw new Error('This Sudoku Coach Odd/Even layer uses an unsupported legacy format.')
    }
    if (constraint.type !== 'consecutiveLine' &&
      Object.keys(constraint).some(key => !['id', 'type', 'segments', 'settings'].includes(key))) {
      throw new Error(`This Sudoku Coach rule has unsupported fields (${constraint.type}).`)
    }
    if (constraint.segments.some(segment => !record(segment) ||
      Object.keys(segment).some(key => key !== 'cells' && key !== 'parameters'))) {
      throw new Error(`This Sudoku Coach rule has unsupported segment fields (${constraint.type}).`)
    }
    // These layers contribute nothing when the export contains no paths or labels.
    if ((constraint.type === 'consecutiveLine' || constraint.type === 'cosmeticCage' || !grid && constraint.type === 'cosmeticText') &&
      constraint.segments.length === 0 &&
      (constraint.settings === undefined || record(constraint.settings) && Object.keys(constraint.settings).length === 0) &&
      Object.keys(constraint).every(key => ['id', 'type', 'segments', 'settings'].includes(key))) continue
    if (constraint.type === 'cosmeticText' && authoredRule === 'x-sum') {
      rules.push(...readCoachXSums(constraint, constraint.segments, grid?.size ?? 9))
      continue
    }
    if (constraint.type === 'cosmeticLine' && authoredRule === 'line-colours') {
      drawnLines.push(constraint)
      continue
    }
    if (!['region', 'consecutiveLine', 'difference', 'ratio', 'odd', 'even', 'whisper', 'thermometer', 'arrow', 'pillArrow', 'betweenLine', 'lockoutLine', 'regionSumLine', 'palindromeLine', 'renban', 'entropicLine', 'modularLine', 'sandwich', 'littleKiller', 'cage', 'cosmeticShape'].includes(constraint.type) && hasData(constraint.settings)) throw new Error(`This Sudoku Coach puzzle uses unsupported settings for ${constraint.type}.`)
    if (constraint.type === 'cosmeticShape') {
      rules.push(...readCoachDigitRestrictions(constraint))
    } else if (constraint.type === 'minimum' || constraint.type === 'maximum') {
      const { type, segments } = constraint
      if (Object.keys(constraint).some(key => !['id', 'type', 'segments', 'settings'].includes(key))) {
        throw new Error(`This Sudoku Coach puzzle has an invalid ${type} layer.`)
      }
      const cells = segments.map(segment => {
        if (!record(segment) || !Array.isArray(segment.cells) || segment.cells.length !== 1 || hasData(segment.parameters)) {
          throw new Error(`This Sudoku Coach puzzle has an invalid ${type} cell.`)
        }
        return segment.cells[0]
      })
      if (cells.length) rules.push({ type, cells, ignoreMarkedNeighbors: true })
    } else if (constraint.type === 'odd' || constraint.type === 'even') {
      if (unsupportedClueStyling(constraint.settings)) throw new Error('This Sudoku Coach Odd/Even clue uses unsupported settings.')
      if (!constraint.segments.length) throw new Error('This Sudoku Coach puzzle has no Odd/Even cells.')
      const cells: number[] = []
      for (const segment of constraint.segments) {
        if (!record(segment) || !Array.isArray(segment.cells) || segment.cells.length !== 1 || hasData(segment.parameters)) {
          throw new Error('This Sudoku Coach puzzle has an invalid Odd/Even cell.')
        }
        cells.push(segment.cells[0])
      }
      rules.push({ type: 'parity', cells, parity: constraint.type })
    } else if (constraint.type === 'littleKiller') {
      if (hasData(constraint.settings) && (!record(constraint.settings) || Object.keys(constraint.settings).some(key => key !== 'colour'))) {
        throw new Error('This Sudoku Coach Little Killer clue uses unsupported settings.')
      }
      if (!constraint.segments.length) throw new Error('This Sudoku Coach puzzle has no Little Killer clues.')
      for (const segment of constraint.segments) {
        if (!record(segment) || !Array.isArray(segment.cells) || segment.cells.length !== 1 || !Array.isArray(segment.cells[0]) ||
          segment.cells[0].length !== 2 || !segment.cells[0].every(value => Number.isInteger(value) && value >= -1 && value <= 9) ||
          !record(segment.parameters) || Object.keys(segment.parameters).some(key => key !== 'positive' && key !== 'value') ||
          typeof segment.parameters.positive !== 'boolean' || !Number.isInteger(segment.parameters.value) || Number(segment.parameters.value) < 0) {
          throw new Error('This Sudoku Coach puzzle has an invalid or cosmetic Little Killer clue.')
        }
        const [x, y] = segment.cells[0] as number[]
        const inside = (row: number, column: number) => row >= 0 && row < 9 && column >= 0 && column < 9
        if (inside(y, x)) throw new Error('This Sudoku Coach Little Killer clue must start outside the grid.')
        let dr = segment.parameters.positive ? -1 : 1, dc = 1
        if (!inside(y + dr, x + dc)) { dr = -dr; dc = -dc }
        if (!inside(y + dr, x + dc)) throw new Error('This Sudoku Coach Little Killer arrow misses the grid.')
        const cells: number[] = []
        const points: [number, number][] = [[x + .5, y + .5]]
        for (let row = y + dr, column = x + dc; inside(row, column); row += dr, column += dc) {
          cells.push(row * 9 + column)
          points.push([column + .5, row + .5])
        }
        const direction = dr < 0 ? dc < 0 ? 'north-west' : 'north-east' : dc < 0 ? 'south-west' : 'south-east'
        const sum = Number(segment.parameters.value)
        if (sum === 0) {
          if (!artwork) throw new Error('This Sudoku Coach puzzle has an invalid or cosmetic Little Killer clue.')
          const settings = constraint.settings
          if (settings !== undefined && (!record(settings) || Object.keys(settings).some(key => key !== 'colour'))) {
            throw new Error('This Sudoku Coach cosmetic Little Killer arrow uses unsupported settings.')
          }
          const sourceColor = record(settings) ? settings.colour : undefined
          if (sourceColor !== undefined && (typeof sourceColor !== 'string' || !/^#[0-9a-f]{6}$/i.test(sourceColor))) {
            throw new Error('This Sudoku Coach cosmetic Little Killer arrow uses an unsupported color.')
          }
          artwork.push({ type: 'arrow', points, thickness: .06, color: typeof sourceColor === 'string' ? sourceColor : 'board-ink' })
        } else {
          rules.push({ type: 'little-killer', direction, cells, sum })
        }
      }
    } else if (constraint.type === 'sandwich') {
      const settings = constraint.settings
      if (hasData(settings) && (!record(settings) || Object.keys(settings).some(key => key !== 'outsideLevel' && key !== 'textColour') ||
        settings.outsideLevel !== undefined && settings.outsideLevel !== 1)) {
        throw new Error('This Sudoku Coach Sandwich clue uses unsupported settings.')
      }
      if (!constraint.segments.length) throw new Error('This Sudoku Coach puzzle has no Sandwich clues.')
      for (const segment of constraint.segments) {
        if (!record(segment) || !Array.isArray(segment.cells) || segment.cells.length || !record(segment.parameters) ||
          Object.keys(segment.parameters).some(key => !['side', 'index', 'value'].includes(key))) {
          throw new Error('This Sudoku Coach puzzle has an invalid Sandwich clue.')
        }
        const { side, index, value } = segment.parameters
        if (typeof side !== 'string' || !['top', 'right', 'bottom', 'left'].includes(side) || !Number.isInteger(index) || Number(index) < 0 || Number(index) > 8 ||
          !Number.isInteger(value) || Number(value) < 0 || Number(value) > 35) throw new Error('This Sudoku Coach puzzle has an invalid Sandwich clue.')
        const size = grid?.size ?? 9
        const maximum = (size * (size + 1)) / 2 - size - 1
        if (typeof side !== 'string' || !['top', 'right', 'bottom', 'left'].includes(side) || !Number.isInteger(index) || Number(index) < 0 || Number(index) >= size ||
          !Number.isInteger(value) || Number(value) < 0 || Number(value) > maximum) throw new Error('This Sudoku Coach puzzle has an invalid Sandwich clue.')
        rules.push({ type: 'sandwich', ...coachOutsideRay(side as OutsideSide, Number(index), size), sum: Number(value) })
      }
    } else if (constraint.type === 'quadruple') {
      if (grid && !constraint.segments.length) throw new Error('This Sudoku Coach puzzle has no Quadruple clues.')
      const size = grid?.size ?? 9
      for (const segment of constraint.segments) {
        if (!record(segment) || !Array.isArray(segment.cells) || segment.cells.length !== 1 ||
          !record(segment.parameters) || Object.keys(segment.parameters).some(key => key !== 'digits') ||
          typeof segment.parameters.digits !== 'string' || !/^[1-9]{1,4}$/.test(segment.parameters.digits) ||
          [...segment.parameters.digits].some(digit => Number(digit) > size)) {
          throw new Error('This Sudoku Coach puzzle has an invalid Quadruple clue.')
        }
        rules.push({ type: authoredRule === 'quad-arrows' ? 'quadruple-sum' : 'quadruple',
          topLeft: segment.cells[0], digits: [...segment.parameters.digits].map(Number) })
      }
    } else if (constraint.type === 'cage') {
      const { settings } = constraint
      if (hasData(settings) && (grid || !record(settings) || Object.keys(settings).some(key => key !== 'horizontalOffset') ||
        typeof settings.horizontalOffset !== 'number' || !Number.isFinite(settings.horizontalOffset) ||
        settings.horizontalOffset < 0 || settings.horizontalOffset > 100)) {
        throw new Error('This Sudoku Coach puzzle uses unsupported settings for cage.')
      }
      const cages = constraint.segments.map((segment: unknown) => {
        if (!record(segment) || !Array.isArray(segment.cells) || !record(segment.parameters)) {
          throw new Error('This Sudoku Coach puzzle has an invalid Killer cage.')
        }
        const sum = segment.parameters.sum
        const unnumberedNineCellCage = authoredRule === 'magic-square' &&
          Object.keys(segment.parameters).length === 0 && segment.cells.length === 9
        if (!unnumberedNineCellCage &&
          (Object.keys(segment.parameters).length !== 1 || typeof sum !== 'number')) {
          throw new Error('This Sudoku Coach puzzle has an invalid Killer cage.')
        }
        return unnumberedNineCellCage
          ? { cells: segment.cells, sum: 45, showSum: false }
          : { cells: segment.cells, sum: sum as number }
      })
      if (!cages.length) throw new Error('This Sudoku Coach puzzle has no Killer cages.')
      rules.push({ type: 'killer-cages', cages })
    } else if (constraint.type === 'diagonalPositive' || constraint.type === 'diagonalNegative' || constraint.type === 'antiKnight' || constraint.type === 'antiKing' || constraint.type === 'nonconsecutive' || constraint.type === 'globalEntropy') {
      if (constraint.segments.length) throw new Error(`This Sudoku Coach puzzle uses unsupported cells for ${constraint.type}.`)
      if (constraint.type === 'globalEntropy') rules.push({ type: 'global-entropy' })
      else if (constraint.type === 'antiKnight') rules.push({ type: 'anti-knight' })
      else if (constraint.type === 'antiKing') rules.push({ type: 'anti-king' })
      else if (constraint.type === 'nonconsecutive') rules.push({ type: 'non-consecutive' })
      else rules.push({ type: 'diagonal', diagonal: constraint.type === 'diagonalNegative' ? 'main' : 'anti' })
    } else if (constraint.type === 'twoCellSum') {
      if (!constraint.segments.length) throw new Error('This Sudoku Coach puzzle has no two-cell sum clues.')
      const five: [number, number][] = [], ten: [number, number][] = []
      const totals: Extract<VariantRule, { type: 'adjacent-total' }>[] = []
      for (const segment of constraint.segments) {
        if (!record(segment) || !Array.isArray(segment.cells) || segment.cells.length !== 2 ||
          !record(segment.parameters) || Object.keys(segment.parameters).some(key => key !== 'sum')) {
          throw new Error('This Sudoku Coach puzzle has an invalid two-cell sum clue.')
        }
        const sum = segment.parameters.sum
        if (typeof sum !== 'number' || !Number.isInteger(sum) || sum < 3 || sum > 17) throw new Error('This Sudoku Coach two-cell sum must be an integer from 3 through 17.')
        if (sum === 5) five.push(segment.cells as [number, number])
        else if (sum === 10) ten.push(segment.cells as [number, number])
        else totals.push({ type: 'adjacent-total', cells: segment.cells as [number, number], sum })
      }
      if (five.length || ten.length) rules.push({ type: 'xv', ...(five.length > 0 && { five: { pairs: five } }), ...(ten.length > 0 && { ten: { pairs: ten } }) })
      rules.push(...totals)
    } else if (constraint.type === 'greaterLess') {
      if (!constraint.segments.length) throw new Error('This Sudoku Coach puzzle has no inequality signs.')
      for (const segment of constraint.segments) {
        if (!record(segment) || !Array.isArray(segment.cells) || segment.cells.length !== 2 || hasData(segment.parameters)) {
          throw new Error('This Sudoku Coach puzzle has an invalid inequality sign.')
        }
        rules.push({ type: 'inequality', less: segment.cells[0], greater: segment.cells[1] })
      }
    } else if (constraint.type === 'difference' || constraint.type === 'ratio') {
      const kind = constraint.type
      const { markers, negative } = readCoachPairMarkers(constraint, kind)
      if (numbered.has(kind)) {
        const size = grid?.size ?? 9
        const min = kind === 'ratio' ? 2 : 1
        const max = kind === 'ratio' ? size : size - 1
        const marks = markers.map(({ cells, amount }) => {
          if (typeof amount !== 'number' || !Number.isInteger(amount) || amount < min || amount > max) {
            throw new Error(`A ${kind} marker must be a whole number between ${min} and ${max}.`)
          }
          return { cells, value: amount }
        })
        if (marks.length || negative) rules.push({ type: 'labeled-dots', relation: kind, marks, ...(negative && { negative }) })
      } else {
        const marks = { pairs: markers.map(({ cells }) => cells), negative }
        rules.push(kind === 'difference'
          ? { type: 'kropki', consecutive: marks }
          : { type: 'kropki', ratioTwo: marks })
      }
    } else if (constraint.type === 'region') {
      const settings = constraint.settings
      if (unsupportedClueStyling(settings)) {
        throw new Error('This Sudoku Coach extra region uses unsupported settings.')
      }
      if (!constraint.segments.length) throw new Error('This Sudoku Coach puzzle has no extra regions.')
      const color = record(settings) ? settings.colour : undefined
      for (const segment of constraint.segments) {
        if (!record(segment) || !Array.isArray(segment.cells) || hasData(segment.parameters)) {
          throw new Error('This Sudoku Coach puzzle has an invalid extra region.')
        }
        if (grid || segment.cells.length === 9) {
          rules.push({ type: 'extra-house', cells: segment.cells })
        } else {
          if (color !== undefined && !isHexColor(color)) throw new Error('This Sudoku Coach shaded group uses an unsupported color.')
          rules.push({ type: 'distinct-cells', cells: segment.cells, ...(color && { color }) })
        }
      }
    } else if (constraint.type === 'consecutiveLine') {
      const settings = constraint.settings
      const color = record(settings) ? settings.colour : undefined
      if (Object.keys(constraint).some(key => !['id', 'type', 'segments', 'settings'].includes(key)) ||
        hasData(settings) && (!record(settings) || Object.keys(settings).some(key => !LINE_STYLING.has(key))) ||
        color !== undefined && !isHexColor(color)) {
        throw new Error('This Sudoku Coach Consecutive Line uses unsupported settings.')
      }
      const size = grid?.size ?? 9
      const paths = constraint.segments.map((segment: unknown) => {
        if (!record(segment) || !Array.isArray(segment.cells) || segment.cells.length < 2 || hasData(segment.parameters) ||
          segment.cells.some(cell => !Number.isInteger(cell) || cell < 0 || cell >= size ** 2)) {
          throw new Error('This Sudoku Coach puzzle has an invalid Consecutive Line segment.')
        }
        return segment.cells as number[]
      })
      for (const cells of coachConsecutiveRuns(paths, size)) rules.push({ type: 'consecutive-run', cells, ...(color && { color }) })
    } else if (constraint.type === 'palindromeLine' || constraint.type === 'renban' || constraint.type === 'regionSumLine') {
      const name = constraint.type === 'renban' ? 'Renban' : constraint.type === 'regionSumLine' ? 'Region Sum' : 'Palindrome'
      const settings = constraint.settings
      if (hasData(settings) && (!record(settings) || Object.keys(settings).some(key => !LINE_STYLING.has(key)))) {
        throw new Error(`This Sudoku Coach ${name} line uses unsupported settings.`)
      }
      if (!constraint.segments.length) throw new Error(`This Sudoku Coach puzzle has no ${name} cells.`)
      const paths = constraint.segments.map((segment: unknown) => {
        if (!record(segment) || !Array.isArray(segment.cells) || !segment.cells.length || hasData(segment.parameters) ||
          segment.cells.some(cell => !Number.isInteger(cell) || cell < 0 || cell >= 81)) {
          throw new Error(`This Sudoku Coach puzzle has an invalid ${name} segment.`)
        }
        return segment.cells as number[]
      })
      for (const line of coachConnectedLines(paths)) {
        if (constraint.type !== 'regionSumLine') {
          rules.push({ type: constraint.type === 'renban' ? 'renban' : 'palindrome', ...line })
          continue
        }
        const drawing = line.segments ?? [line.cells]
        const cells = closedRegionSumCells(line.cells, drawing, cell => grid
          ? gridRegionIndex(grid, cell) : regionIndex(cell, regions))
        rules.push({ type: 'region-sum', cells, groupByRegion: false,
          ...(line.segments || cells !== line.cells ? { segments: drawing } : {}) })
      }
    } else if (constraint.type === 'entropicLine' || constraint.type === 'modularLine') {
      const name = constraint.type === 'entropicLine' ? 'Entropic' : 'Modular'
      if (hasData(constraint.settings) && (!record(constraint.settings) || Object.keys(constraint.settings).some(key => !LINE_STYLING.has(key)))) {
        throw new Error(`This Sudoku Coach ${name} line uses unsupported settings.`)
      }
      if (!constraint.segments.length) throw new Error(`This Sudoku Coach puzzle has no ${name} cells.`)
      // Coach jX1r7/jX1r8 compile each segment independently. Touching paths
      // must not use the connected-component grouping of Renban/Palindrome.
      for (const segment of constraint.segments) {
        if (!record(segment) || !Array.isArray(segment.cells) || !segment.cells.length || hasData(segment.parameters) ||
          segment.cells.some(cell => !Number.isInteger(cell) || cell < 0 || cell >= 81)) {
          throw new Error(`This Sudoku Coach puzzle has an invalid ${name} path.`)
        }
        rules.push({ type: constraint.type === 'entropicLine' ? 'entropic' : 'modular', cells: segment.cells })
      }
    } else if (constraint.type === 'betweenLine' || constraint.type === 'lockoutLine') {
      const lockout = constraint.type === 'lockoutLine'
      const name = lockout ? 'Lockout' : 'Between'
      const settings = constraint.settings
      if (hasData(settings) && (!record(settings) || Object.keys(settings).some(key =>
        !LINE_STYLING.has(key) && !BULB_STYLING.has(key)))) {
        throw new Error(`This Sudoku Coach ${name} line uses unsupported settings.`)
      }
      if (!constraint.segments.length && !lockout) throw new Error('This Sudoku Coach puzzle has no Between lines.')
      for (const segment of constraint.segments) {
        if (!record(segment) || !Array.isArray(segment.cells) || segment.cells.length < (lockout ? 2 : 3) || hasData(segment.parameters)) {
          throw new Error(`This Sudoku Coach puzzle has an invalid ${name} line.`)
        }
        rules.push({ type: lockout ? 'lockout' : 'between', cells: segment.cells })
      }
    } else if (constraint.type === 'whisper') {
      const settings = constraint.settings
      if (hasData(settings) && (!record(settings) || Object.keys(settings).some(key => key !== 'difference' && !LINE_STYLING.has(key)))) {
        throw new Error('This Sudoku Coach Whispers line uses unsupported settings.')
      }
      const difference = record(settings) ? settings.difference ?? 5 : 5
      if (!Number.isInteger(difference) || Number(difference) < 1 || Number(difference) > 8 || !constraint.segments.length) {
        throw new Error('This Sudoku Coach Whispers line has an unsupported minimum difference or no cells.')
      }
      for (const segment of constraint.segments) {
        if (!record(segment) || !Array.isArray(segment.cells) || hasData(segment.parameters)) {
          throw new Error('This Sudoku Coach puzzle has an unsupported Whispers line.')
        }
        rules.push({ type: 'whispers', cells: segment.cells, minDifference: Number(difference) })
      }
    } else if (constraint.type === 'pillArrow') {
      const settings = constraint.settings
      if (hasData(settings) && (!record(settings) || Object.keys(settings).some(key => !LINE_STYLING.has(key) && !BULB_STYLING.has(key) && key !== 'arrowHeadLength'))) {
        throw new Error('This Sudoku Coach Pill Arrow uses unsupported settings.')
      }
      for (const segment of constraint.segments) {
        if (!record(segment) || !Array.isArray(segment.cells) || segment.cells.length < 3 || hasData(segment.parameters)) {
          throw new Error('This Sudoku Coach puzzle has an invalid Pill Arrow.')
        }
        const [first, start, ...cells] = segment.cells
        // Coach reads its two pill digits in row-major order even when drawn in reverse.
        const fromTens = start < first
        rules.push({ type: 'pill-arrow', pill: fromTens ? [start, first] : [first, start], cells, ...(fromTens && { fromTens }) })
      }
    } else if (constraint.type === 'thermometer' || constraint.type === 'arrow') {
      const settings = constraint.settings
      if (hasData(settings) && (!record(settings) || Object.keys(settings).some(key =>
        !LINE_STYLING.has(key) && (constraint.type === 'thermometer'
          ? key !== 'bulbSize' : !BULB_STYLING.has(key) && key !== 'arrowHeadLength')))) {
        throw new Error(`This Sudoku Coach ${constraint.type} uses unsupported settings.`)
      }
      if (!constraint.segments.length) throw new Error(`This Sudoku Coach puzzle has no cells for ${constraint.type}.`)
      for (const segment of constraint.segments) {
        if (!record(segment) || !Array.isArray(segment.cells) || hasData(segment.parameters)) {
          throw new Error(`This Sudoku Coach puzzle has an unsupported ${constraint.type}.`)
        }
        if (constraint.type === 'thermometer') rules.push({ type: 'thermometer', cells: segment.cells })
        else {
          const [circle, ...cells] = segment.cells
          rules.push({ type: 'arrow', circle, cells })
        }
      }
    } else {
      throw new Error(`This Sudoku Coach rule is not supported yet (${constraint.type}).`)
    }
  }
  if (authoredRule === 'line-colours') {
    if (!(['entropic', 'modular', 'region-sum'] as const).every(type => rules.some(rule => rule.type === type))) {
      throw new Error('This Sudoku Coach export is missing a rule from its published line legend.')
    }
    rules.push(...readCoachColouredLines(drawnLines, regions))
  } else if (authoredRule === 'x-sum') {
    const clues = rules.filter(rule => rule.type === 'x-sum')
    if (!clues.length) throw new Error('This Sudoku Coach X-Sums puzzle has no outside totals.')
    if (new Set(clues.map(rule => `${rule.direction}:${rule.cells[0]}`)).size !== clues.length) {
      throw new Error('This Sudoku Coach puzzle has multiple X-Sums for the same side of a row or column.')
    }
  }
  // Coach exempts white-dot edges from its global Non-Consecutive rule.
  const whiteDots = rules.flatMap(rule => rule.type === 'kropki' ? rule.consecutive?.pairs ?? []
    : rule.type === 'labeled-dots' && rule.relation === 'difference' ? rule.marks.map(mark => mark.cells) : [])
  const exceptions = [...new Map(whiteDots.filter(([a, b]) => cellsShareEdge(a, b)).map(([a, b]) => {
    const pair = [Math.min(a, b), Math.max(a, b)] as const
    return [pair.join(','), pair] as const
  })).values()]
  if (exceptions.length) for (const [index, rule] of rules.entries()) {
    if (rule.type === 'non-consecutive') rules[index] = { ...rule, except: exceptions }
  }
  return rules
}

/** Decode a six-by-six Coach export without dropping active rules. */
export async function decodeCoachSix(code: string) {
  const data = await decodeCoach(code)
  if (data.gridSize !== 6) throw new Error('This Sudoku Coach puzzle does not have a 6 × 6 grid.')
  return readCoachSized(data)
}

async function readCoachSized(data: Record<string, unknown>, code?: string, publishedNonogram = false, publishedSkyscrapers = false,
  publishedXSums = false) {
  const { gridSize: size, regions } = data
  if (publishedNonogram && (size !== 6 || !Array.isArray(regions) || regions.length !== 0)) {
    throw new Error('The published Sudoku Coach Nonogram export does not match its reviewed 6 × 6 Latin square.')
  }
  if (publishedSkyscrapers && (size !== 7 || !Array.isArray(regions) || regions.length !== 0)) {
    throw new Error('The published Sudoku Coach Skyscrapers export does not match its reviewed 7 × 7 Latin square.')
  }
  const nonogramRules = publishedNonogram
    ? coachNonogramRules(Array.isArray(data.givenConstraints) ? data.givenConstraints : [], 6,
      'Fill the 6×6 grid with numbers 1 to 6 so that:\nEach number appears exactly once per row and once per column (Latin square rule).\nNumbers outside the grid indicate groups of consecutive even numbers (2, 4, 6) in that row or column. (For example, a clue "2 1" means a group of 2 even numbers followed later by a single even number.)\nGroups of even numbers are separated by at least one odd number (1, 3, 5).')
    : []
  const skyscrapersRules = publishedSkyscrapers
    ? coachSkyscrapersRules(Array.isArray(data.givenConstraints) ? data.givenConstraints : [], 7,
      'Skyscrapers: Digits displayed on the grid also represent heights of "skyscrapers". Larger values being taller skyscrapers than smaller ones. Clues outside the grid indicate the number of "skyscrapers" visible from that direction.')
    : []
  const fractionalRegions = code ? await readCoachFractionalRegions(code, data, Number(size)) : undefined
  const rowEquations = code && size === 5
    ? await readReviewedCoachRowEquations(data.givenConstraints, 5) : undefined
  if (regions !== undefined && (!Array.isArray(regions) || !regions.every(label => Number.isInteger(label) && label >= 0))) {
    throw new Error('This Sudoku Coach puzzle has invalid regions.')
  }
  const labels = Array.isArray(regions) ? regions : undefined
  const distinct = isJigsawSize(size) && labels ? [...new Set<number>(labels)] : []
  const explicit = isJigsawSize(size) && labels?.length === size ** 2 && distinct.length === size
    ? { size, regions: regionsFromMembership(labels.map(label => distinct.indexOf(label)), size) } : undefined
  const wrappedExplicit = code && await coachConstraintPrefixHash(code, data, 2) === coachWrappedJigsawExport && explicit &&
    explicit.regions.some(region => !connectedGridCells(region, Number(size))) &&
    explicit.regions.every(region => connectedGridCells(region, Number(size), true))
    ? { ...explicit, wrapAround: true as const } satisfies JigsawGrid
    : explicit
  const rectangular = isRectangularSize(size) && labels ? rectangularGridFromRegions(size, labels) : undefined
  const grid = size === 4 ? labels === undefined || hasMiniBoxes(labels) ? MINI_GRID : isJigsawGrid(wrappedExplicit, true) ? wrappedExplicit : undefined
    : size === 9 && labels === undefined ? CLASSIC_GRID
    : size === 5 && labels?.length === 0 && (fractionalRegions || rowEquations) ? FIVE_BOXLESS_GRID
    : publishedNonogram ? SIX_BOXLESS_GRID
    : size === 7 && labels?.length === 0 ? SEVEN_BOXLESS_GRID
      : rectangular ?? (isJigsawSize(size) && isJigsawGrid(wrappedExplicit, true) ? wrappedExplicit : undefined)
  if (!grid) throw new Error(size === 4 && labels !== undefined && !hasMiniBoxes(labels) ? jigsawLayoutError(4)
    : size === 4 ? 'Mini Sudoku import requires four 2 × 2 boxes.'
      : isJigsawSize(size) ? jigsawLayoutError(size)
      : size === 8 ? 'Import requires eight rectangular boxes of 2 × 4 or 4 × 2 cells.'
        : 'Import requires six rectangular boxes of 2 × 3 or 3 × 2 cells.')
  const givens = data.givenDigits === undefined ? '0'.repeat(grid.size ** 2) : data.givenDigits
  if (typeof givens !== 'string' || !isGridText(givens, grid)) throw new Error('This Sudoku Coach puzzle has invalid givens.')
  const progress = readCoachProgress(data, givens, grid.size)
  const rawCellColors = readCoachColourCells(data.colours, data.givenColours, grid.size)
  const palette = Array.isArray(data.colours) ? data.colours : []
  const paletteIsForPlayerProgress = Boolean(progress && (hasData(data.userColours) || hasData(data.userCellCandidatesColours)) &&
    !hasData(data.givenColours) && !rawCellColors?.some(Boolean))
  const regionLegend = rawCellColors?.length && 'regions' in grid
    ? readCoachColorNames(rawCellColors, palette) : undefined
  let givenCellColors = regionLegend && validGivenCellColors(regionLegend, undefined, grid) ? regionLegend : undefined
  let reviewedTitle: string | undefined
  if (!givenCellColors && (hasData(data.givenColours) || hasData(data.colours) && !paletteIsForPlayerProgress)) {
    const fills = rawCellColors?.length ? readCoachColorNames(rawCellColors, palette) : undefined
    reviewedTitle = fills ? await reviewedCoachFillTitle(data, fills) : undefined
    if (!fills || !reviewedTitle) throw new Error('This Sudoku Coach puzzle has unsupported authored markings.')
    givenCellColors = fills
  }
  if (COACH_DRAWINGS.some(key => hasData(data[key])) && !progress?.importedDrawings ||
    (hasData(data.givenColours) && !givenCellColors) || (hasData(data.colours) && !givenCellColors && !paletteIsForPlayerProgress)) {
    throw new Error('This Sudoku Coach puzzle has unsupported authored markings.')
  }
  const constraints = data.givenConstraints === undefined ? [] : data.givenConstraints
  if (!Array.isArray(constraints)) throw new Error('This Sudoku Coach puzzle has invalid rules.')
  const reviewedArtwork = code ? await readReviewedCoachArtwork(code, constraints, data) : undefined
  const active = constraints.filter(rule => !fractionalRegions?.artwork.has(rule) &&
    !reviewedArtwork?.layers?.includes(rule) &&
    !(rowEquations && record(rule) && (rule.type === 'cosmeticCage' || rule.type === 'cosmeticText')) && !(record(rule) &&
    ['odd', 'even', 'thermometer', 'palindromeLine', 'renban'].includes(String(rule.type)) &&
    Object.keys(rule).every(key => ['id', 'type', 'segments', 'settings'].includes(key)) &&
    Array.isArray(rule.segments) && rule.segments.length === 0 &&
    (rule.settings === undefined || rule.settings === null || record(rule.settings) && Object.keys(rule.settings).length === 0)))
  const supported = ['diagonalNegative', 'diagonalPositive', 'antiKnight', 'antiKing', 'nonconsecutive', 'greaterLess', 'cage', 'region', 'odd', 'even', 'thermometer', 'palindromeLine', 'betweenLine', 'renban', 'difference', 'ratio', 'arrow', 'regionSumLine', 'whisper', 'quadruple', 'modularLine', 'twoCellSum', 'littleKiller', 'sandwich', 'globalEntropy', ...(publishedNonogram || publishedSkyscrapers || publishedXSums ? ['cosmeticText'] : [])]
  if (active.some(rule => !record(rule) || !supported.includes(String(rule.type)))) {
    throw new Error(`This ${grid.size} × ${grid.size} Sudoku Coach export includes an unsupported active rule.`)
  }
  const ruleLayers = publishedNonogram || publishedSkyscrapers ? active.filter(rule => !record(rule) || rule.type !== 'cosmeticText') : active
  const rules = ruleLayers.flatMap((constraint): (VariantRule | SizedConstraintRule | SizedDifferenceRule | SizedLabeledDotsRule)[] => {
    if (publishedXSums && record(constraint) && constraint.type === 'cosmeticText') {
      if (!Array.isArray(constraint.segments)) throw new Error('This Sudoku Coach X-Sums layer has invalid labels.')
      return readCoachXSums(constraint, constraint.segments, Number(size))
    }
    if (record(constraint) && constraint.type === 'globalEntropy') {
      if (Object.keys(constraint).some(key => !['id', 'type', 'segments', 'settings'].includes(key)) ||
        !Array.isArray(constraint.segments) || constraint.segments.length !== 0) {
        throw new Error('This Sudoku Coach Global Entropy layer has unsupported cells or fields.')
      }
      const settings = constraint.settings
      if (hasData(settings) && (!record(settings) || Object.keys(settings).some(key => key !== 'groups'))) {
        throw new Error('This Sudoku Coach Global Entropy layer has unsupported settings.')
      }
      const groups = record(settings) && Array.isArray(settings.groups) ? settings.groups : undefined
      if (!groups || groups.length !== 3 || groups.some(group => !Array.isArray(group) ||
        group.length === 0 || group.some(digit => !Number.isInteger(digit) || digit < 1 || digit > grid.size)) ||
        groups.flat().length !== grid.size || new Set(groups.flat()).size !== grid.size) {
        throw new Error('This Sudoku Coach Global Entropy layer needs three explicit digit groups on this grid.')
      }
      return [{ type: 'global-entropy', ...(groups && { groups }) }]
    }
    if (record(constraint) && constraint.type === 'greaterLess') {
      if (Object.keys(constraint).some(key => !['id', 'type', 'segments', 'settings'].includes(key)) ||
        hasData(constraint.settings) || !Array.isArray(constraint.segments)) {
        throw new Error('This Sudoku Coach puzzle has an inequality layer with unsupported fields or settings.')
      }
      if (constraint.segments.length === 0) throw new Error('This Sudoku Coach puzzle has no inequality signs.')
      return constraint.segments.map(segment => {
        if (!record(segment) || Object.keys(segment).some(key => key !== 'cells' && key !== 'parameters') ||
          !Array.isArray(segment.cells) || segment.cells.length !== 2 || hasData(segment.parameters) ||
          segment.cells.some(cell => !Number.isInteger(cell) || cell < 0 || cell >= grid.size ** 2) || segment.cells[0] === segment.cells[1] ||
          !gridCellsShareEdge(segment.cells[0], segment.cells[1], grid.size)) throw new Error('This Sudoku Coach puzzle has an invalid inequality sign.')
        return { type: 'inequality', less: segment.cells[0], greater: segment.cells[1] }
      })
    }
    if (record(constraint) && constraint.type === 'nonconsecutive') {
      if (Object.keys(constraint).some(key => !['id', 'type', 'segments', 'settings'].includes(key)) ||
        !Array.isArray(constraint.segments) || constraint.segments.length !== 0 || hasData(constraint.settings)) {
        throw new Error('This Sudoku Coach Non-Consecutive layer uses unsupported settings or cells.')
      }
      const except = constraints.flatMap(layer => {
        if (!record(layer) || layer.type !== 'difference') return []
        const { markers } = readCoachPairMarkers(layer, 'difference')
        return markers.filter(marker => marker.amount === 1 && Number.isInteger(marker.cells[0]) && Number.isInteger(marker.cells[1]) &&
          marker.cells.every(cell => cell >= 0 && cell < grid.size ** 2) && gridCellsShareEdge(marker.cells[0], marker.cells[1], grid.size))
          .map(({ cells: [a, b] }) => [Math.min(a, b), Math.max(a, b)] as const)
      })
      return [{ type: 'non-consecutive', ...(except.length && { except }) }]
    }
    if (record(constraint) && constraint.type === 'littleKiller' && publishedNonogram &&
      Array.isArray(constraint.segments) && constraint.segments.length === 0 &&
      (!hasData(constraint.settings) || record(constraint.settings) && Object.keys(constraint.settings).length === 0)) return []
    if (record(constraint) && constraint.type === 'littleKiller') return readCoachSizedLittleKiller(constraint, grid.size)
    if (!record(constraint) || constraint.type !== 'difference' && constraint.type !== 'ratio') return readCoachRules([constraint], { grid })
    const relation = constraint.type
    const { markers, negative } = readCoachPairMarkers(constraint, relation)
    const ratio = relation === 'ratio'
    if (markers.every(({ amount }) => amount === (ratio ? 2 : 1))) {
      const layer = { pairs: markers.map(({ cells }) => cells), negative }
      return [ratio ? { type: 'kropki', ratioTwo: layer } : { type: 'kropki', consecutive: layer }]
    }
    const minimum = ratio ? 2 : 1, maximum = ratio ? grid.size : grid.size - 1
    const marks = markers.map(({ cells, amount }) => {
      if (typeof amount !== 'number' || !Number.isInteger(amount) || amount < minimum || amount > maximum) {
        throw new Error(`A ${ratio ? 'Ratio' : 'Difference'} marker on this grid must be a whole number between ${minimum} and ${maximum}.`)
      }
      return { cells, value: amount }
    })
    return ratio || negative ? [{ type: 'labeled-dots', relation, marks, negative }]
      : marks.map(({ cells, value }) => ({ type: 'difference', cells, difference: value }))
  })
  if (rowEquations) rules.push(...rowEquations)
  rules.push(...nonogramRules, ...skyscrapersRules)
  if (fractionalRegions) rules.push(fractionalRegions.rule)
  const xSumLines = new Set<string>()
  for (const rule of rules) {
    if (rule.type !== 'x-sum') continue
    const line = rule.direction === 'north' || rule.direction === 'south'
      ? `${rule.direction}:${rule.cells[0] % grid.size}`
      : `${rule.direction}:${Math.floor(rule.cells[0] / grid.size)}`
    if (xSumLines.has(line)) throw new Error('This Sudoku Coach X-Sums puzzle has multiple totals for the same outside line.')
    xSumLines.add(line)
  }
  if (publishedXSums && !rules.some(rule => rule.type === 'x-sum')) {
    throw new Error('This Sudoku Coach X-Sums puzzle has no outside totals.')
  }
  if (!isSizedRuleList(rules, grid)) throw new Error('This Sudoku Coach export contains invalid rules.')
  const artworkTitle = reviewedTitle ?? reviewedArtwork?.title
  return { version: 2 as const, grid, givens, rules, ...(progress && { progress }),
    ...(givenCellColors && { givenCellColors }), ...(reviewedArtwork?.artwork && { authoredArtwork: reviewedArtwork.artwork }),
    ...(artworkTitle && { reviewedTitle: artworkTitle }) }
}

function readCoachSizedLittleKiller(constraint: Record<string, unknown>, size: number): VariantRule[] {
  if (Object.keys(constraint).some(key => !['id', 'type', 'segments', 'settings'].includes(key)) ||
    hasData(constraint.settings) && (!record(constraint.settings) || Object.keys(constraint.settings).some(key => key !== 'colour'))) {
    throw new Error('This Sudoku Coach Little Killer clue uses unsupported settings.')
  }
  if (!Array.isArray(constraint.segments) || constraint.segments.length === 0) throw new Error('This Sudoku Coach puzzle has no Little Killer clues.')
  return constraint.segments.map(segment => {
    if (!record(segment) || Object.keys(segment).some(key => key !== 'cells' && key !== 'parameters') ||
      !Array.isArray(segment.cells) || segment.cells.length !== 1 || !Array.isArray(segment.cells[0]) ||
      segment.cells[0].length !== 2 || !segment.cells[0].every(value => Number.isInteger(value) && value >= -1 && value <= size) ||
      !record(segment.parameters) || Object.keys(segment.parameters).some(key => key !== 'positive' && key !== 'value') ||
      typeof segment.parameters.positive !== 'boolean' || !Number.isInteger(segment.parameters.value) || Number(segment.parameters.value) < 1) {
      throw new Error('This Sudoku Coach puzzle has an invalid or cosmetic Little Killer clue.')
    }
    const [x, y] = segment.cells[0] as number[]
    const inside = (row: number, column: number) => row >= 0 && row < size && column >= 0 && column < size
    if (inside(y, x)) throw new Error('This Sudoku Coach Little Killer clue must start outside the grid.')
    let dr = segment.parameters.positive ? -1 : 1, dc = 1
    if (!inside(y + dr, x + dc)) { dr = -dr; dc = -dc }
    if (!inside(y + dr, x + dc)) throw new Error('This Sudoku Coach Little Killer arrow misses the grid.')
    const cells: number[] = []
    for (let row = y + dr, column = x + dc; inside(row, column); row += dr, column += dc) cells.push(row * size + column)
    const direction = dr < 0 ? dc < 0 ? 'north-west' : 'north-east' : dc < 0 ? 'south-west' : 'south-east'
    const sum = Number(segment.parameters.value)
    if (sum < cells.length || sum > size * cells.length) throw new Error('This Sudoku Coach Little Killer clue has an impossible sum.')
    return { type: 'little-killer', direction, cells, sum }
  })
}

function readPublication(coach: unknown): CoachPublication | null {
  return record(coach) && typeof coach.hasAuthorInstructions === 'boolean'
    ? { hasAuthorInstructions: coach.hasAuthorInstructions,
      ...((coach.authoredRule === 'x-sum' || coach.authoredRule === 'all-black-dots' ||
        coach.authoredRule === 'line-colours' || coach.authoredRule === 'mirrored-renban' || coach.authoredRule === 'quad-arrows' || coach.authoredRule === 'partial-regions' || coach.authoredRule === 'boxless-extra-houses' || coach.authoredRule === 'inside-grid' || coach.authoredRule === 'lettered-quadruples' || coach.authoredRule === 'neighbor-match' || coach.authoredRule === 'magic-square' || coach.authoredRule === 'unknown-cage-sums' || coach.authoredRule === 'distant-neighbors' || coach.authoredRule === 'entropic-breaks' || coach.authoredRule === 'entropic-group-order' || coach.authoredRule === 'entropy-window-groups' || coach.authoredRule === 'aqre-snake' || coach.authoredRule === 'xv-empty-cosmetic-cage' || coach.authoredRule === 'aqre-plus' || coach.authoredRule === 'reviewed-artwork' || coach.authoredRule === 'wrapped-regions' || coach.authoredRule === 'sized-nonogram' || coach.authoredRule === 'sized-skyscrapers' || coach.authoredRule === 'sized-entropic-runaround' || coach.authoredRule === 'row-indexer' || coach.authoredRule === 'border-sum' || coach.authoredRule === 'sandwich-region' || coach.authoredRule === 'tunnel-thermometer') && { authoredRule: coach.authoredRule }),
      ...(coach.authoredRule === 'killer-nonogram' && { authoredRule: coach.authoredRule }),
      ...(coach.authoredRule === 'sized-ratio-free-zone' && { authoredRule: coach.authoredRule }),
      ...(coach.authoredRule === 'x-sum' && coach.authoredSolution === coachE9uuXSumsSolution &&
        { authoredSolution: coach.authoredSolution }),
      ...(typeof coach.solution === 'string' && /^[1-9]{9,81}$/.test(coach.solution) &&
        Number.isInteger(Math.sqrt(coach.solution.length)) && { solution: coach.solution }),
      ...(isCoachTypedDeclaration(coach.declaredRules) && { declaredRules: coach.declaredRules }),
      ...(coach.whispersGuide === true && { whispersGuide: true }),
      title: typeof coach.title === 'string' ? coach.title.trim().slice(0, 72) : undefined }
    : null
}

export const sudokuCoach = {
  format: 'Sudoku Coach',
  links: {
    domains: ['sudoku.coach'],
    async read(url) {
      const collection = COACH_COLLECTION_LINK.exec(url.pathname)
      if (collection) {
        const [, path, id] = collection
        const { code, coach } = await fetchPublishedExport('sudoku-coach', `collections/${path}/${id}`)
        return fromCoach(code, readPublication(coach), true)
      }
      const id = url.pathname.match(/^\/(?:[a-z]{2}\/)?s\/([A-Za-z0-9]{1,16})\/?$/i)?.[1]
      if (id) {
        const { code, coach } = await fetchPublishedExport('sudoku-coach', id)
        return fromCoach(code, readPublication(coach))
      }
      const code = url.pathname.match(/^\/(?:[a-z]{2}\/)?(?:play|solver|construct)\/([^/]+)\/?$/i)?.[1] ?? ''
      const decodedCode = decodeCoachPathCode(code)
      if (decodedCode.toLowerCase().startsWith('scv') || COACH_WHOLE_PROGRESS.test(decodedCode)) return fromCoach(decodedCode)
      if (/^[0-4.]{16}$/.test(decodedCode)) return { givens: decodedCode.replaceAll('.', '0'), grid: MINI_GRID }
      if (/^[0-9.]{81}$/.test(decodedCode)) return { givens: normalizeGivens(decodedCode) }
      throw new Error('This Sudoku Coach link does not contain a puzzle code. Open it and use Copy → Puzzle.')
    },
  },
  readText(text) {
    if (text.toLowerCase().startsWith('scv') || COACH_WHOLE_PROGRESS.test(text)) return fromCoach(text)
  },
} as const satisfies PuzzleImporter
