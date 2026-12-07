import type { ImportedCellColors } from './imported-colors.ts'
import { sourceHash, sourceHashPrefix, withoutCoachProgress } from './puzzle-import/shared.ts'

type Point = readonly [x: number, y: number]
type ArtworkColor = string | 'board-ink'

export type AuthoredMark = { type: 'outline'; points: readonly Point[]; thickness: number }
  | { type: 'divider'; points: readonly Point[]; thickness: number }
  | { type: 'line'; points: readonly Point[]; thickness: number; color: ArtworkColor; opacity?: number;
      borderColor?: ArtworkColor; borderThickness?: number }
  | { type: 'arrow'; points: readonly Point[]; thickness: number; color: ArtworkColor }
  | { type: 'cage-caption-offset'; cell: number; offset: number }
  | { type: 'disc'; center: Point; radius: number; color: string; opacity?: number }
  | { type: 'tile'; center: Point; size: number; rotation: number; color: ArtworkColor; opacity: number;
      borderColor?: ArtworkColor; borderThickness?: number }
  | { type: 'text'; center: Point; text: string; size: number; color: ArtworkColor; opacity: number;
      outlineColor: string; outlineThickness: number; offsetY: number }

function record(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function point(value: unknown, corner: boolean): value is Point {
  return Array.isArray(value) && value.length === 2 && value.every(coordinate => typeof coordinate === 'number' &&
    coordinate >= 0 && coordinate <= 9 && Number.isInteger(coordinate - (corner ? 0 : .5)))
}

function size(value: unknown): value is number {
  return typeof value === 'number' && value > 0 && value <= .5
}

function lineThickness(value: unknown): value is number {
  return typeof value === 'number' && value > 0 && value <= 1
}

function artworkOpacity(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 255
}

function artworkPoint(value: unknown): value is Point {
  return Array.isArray(value) && value.length === 2 && value.every(coordinate =>
    typeof coordinate === 'number' && Number.isFinite(coordinate) && coordinate >= -1 && coordinate <= 10)
}

function artworkColor(value: unknown): value is ArtworkColor {
  return value === 'board-ink' || typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
}

export function validAuthoredArtwork(value: unknown): value is readonly AuthoredMark[] {
  return Array.isArray(value) && value.length > 0 && value.length <= 512 && value.every(mark => {
    if (!record(mark)) return false
    if (mark.type === 'line') return Object.keys(mark).length === 4 + (mark.opacity === undefined ? 0 : 1) +
      (mark.borderColor === undefined ? 0 : 2) && (mark.borderColor === undefined) === (mark.borderThickness === undefined) &&
      lineThickness(mark.thickness) && (mark.opacity === undefined || artworkOpacity(mark.opacity)) &&
      (mark.borderColor === undefined || artworkColor(mark.borderColor) && lineThickness(mark.borderThickness) &&
        mark.borderThickness > mark.thickness) &&
      Array.isArray(mark.points) && mark.points.length >= 2 && mark.points.length <= 128 && mark.points.every(artworkPoint) &&
      artworkColor(mark.color)
    if (mark.type === 'outline' || mark.type === 'divider' || mark.type === 'arrow') {
      const { points } = mark
      return Object.keys(mark).length === (mark.type === 'arrow' ? 4 : 3) && size(mark.thickness) &&
        Array.isArray(points) && points.length >= (mark.type === 'outline' ? 4 : 2) &&
        points.length <= 128 && points.every(vertex => mark.type === 'arrow' ? artworkPoint(vertex) : point(vertex, true)) &&
        (mark.type !== 'arrow' || artworkColor(mark.color)) &&
        (mark.type === 'outline'
          ? points[0].every((coordinate: number, axis: number) => coordinate === points.at(-1)![axis])
          : mark.type === 'divider'
            ? points.slice(1).every(([x, y], i) => (x === points[i][0]) !== (y === points[i][1]))
            : true)
    }
    if (mark.type === 'cage-caption-offset') return Object.keys(mark).length === 3 &&
      typeof mark.cell === 'number' && Number.isInteger(mark.cell) && mark.cell >= 0 && mark.cell < 81 &&
      typeof mark.offset === 'number' && Number.isFinite(mark.offset) && mark.offset >= 0 && mark.offset <= 1
    if (mark.type === 'disc') return Object.keys(mark).length === (mark.opacity === undefined ? 4 : 5) && size(mark.radius) &&
      (mark.opacity === undefined || artworkOpacity(mark.opacity)) &&
      point(mark.center, false) && typeof mark.color === 'string' && /^#[0-9a-f]{6}$/i.test(mark.color)
    if (mark.type === 'tile') return Object.keys(mark).length === (mark.borderColor === undefined ? 6 : 8) &&
      (mark.borderColor === undefined) === (mark.borderThickness === undefined) &&
      (mark.borderColor === undefined || artworkColor(mark.borderColor) && typeof mark.borderThickness === 'number' &&
        Number.isFinite(mark.borderThickness) && mark.borderThickness > 0 && mark.borderThickness <= .1) &&
      artworkPoint(mark.center) &&
      typeof mark.size === 'number' && Number.isFinite(mark.size) && mark.size > 0 && mark.size <= 1 &&
      typeof mark.rotation === 'number' && Number.isFinite(mark.rotation) && Math.abs(mark.rotation) <= 360 &&
      typeof mark.opacity === 'number' && Number.isInteger(mark.opacity) && mark.opacity >= 0 && mark.opacity <= 255 &&
      artworkColor(mark.color)
    return mark.type === 'text' && Object.keys(mark).length === 9 && artworkPoint(mark.center) &&
      typeof mark.text === 'string' && mark.text.length > 0 && mark.text.length <= 100 &&
      typeof mark.size === 'number' && Number.isFinite(mark.size) && mark.size > 0 && mark.size <= 2 &&
      typeof mark.opacity === 'number' && Number.isInteger(mark.opacity) && mark.opacity >= 0 && mark.opacity <= 255 &&
      artworkColor(mark.color) &&
      artworkColor(mark.outlineColor) &&
      typeof mark.outlineThickness === 'number' && Number.isFinite(mark.outlineThickness) && mark.outlineThickness >= 0 && mark.outlineThickness <= .1 &&
      typeof mark.offsetY === 'number' && Number.isFinite(mark.offsetY) && Math.abs(mark.offsetY) <= 1
  })
}

export function sameAuthoredArtwork(a?: readonly AuthoredMark[], b?: readonly AuthoredMark[]) {
  if (a === b) return true
  if (!a || !b || a.length !== b.length) return false
  return a.every((mark, index) => {
    const other = b[index]
    if (mark.type !== other.type) return false
    if (mark.type === 'outline' || mark.type === 'divider') return other.type === mark.type &&
      mark.thickness === other.thickness && JSON.stringify(mark.points) === JSON.stringify(other.points)
    if (mark.type === 'arrow') return other.type === 'arrow' && mark.thickness === other.thickness &&
      mark.color === other.color && JSON.stringify(mark.points) === JSON.stringify(other.points)
    if (mark.type === 'line') return other.type === 'line' && mark.thickness === other.thickness &&
      mark.color === other.color && mark.opacity === other.opacity && mark.borderColor === other.borderColor &&
      mark.borderThickness === other.borderThickness && JSON.stringify(mark.points) === JSON.stringify(other.points)
    if (mark.type === 'cage-caption-offset') return other.type === mark.type &&
      mark.cell === other.cell && mark.offset === other.offset
    if (mark.type === 'disc') return other.type === 'disc' && mark.radius === other.radius &&
        mark.color === other.color && mark.opacity === other.opacity &&
        mark.center[0] === other.center[0] && mark.center[1] === other.center[1]
    if (mark.type === 'text') return other.type === 'text' && mark.text === other.text && mark.size === other.size &&
      mark.opacity === other.opacity && mark.color === other.color && mark.outlineColor === other.outlineColor &&
      mark.outlineThickness === other.outlineThickness && mark.offsetY === other.offsetY &&
      mark.center[0] === other.center[0] && mark.center[1] === other.center[1]
    if (mark.type !== 'tile' || other.type !== 'tile') return false
    return mark.size === other.size && mark.rotation === other.rotation &&
      mark.opacity === other.opacity && mark.color === other.color && mark.center[0] === other.center[0] &&
      mark.center[1] === other.center[1] && mark.borderColor === other.borderColor &&
      mark.borderThickness === other.borderThickness
  })
}

// A drawing may carry a rule. Bind each review to its exact source layers,
// independent of player progress. Bento exports also accept appended rules.
// Windoku I outlines four of its typed regions, and Khachkar's discs are artwork.
const reviewedDrawings = new Map<string, { layer: string; title: string; partialRegions?: true; constraintCount?: number }>([
  ['92fb9f50af4684ebef1af0c900d104784c2b9265e9fb48b960f2511cce963804', { layer: 'cosmeticLine', title: 'AJT’s Bento 🍱 flavoured with Entropy', partialRegions: true, constraintCount: 12 }],
  ['925fb0996956769908a041dd7cf20450b1f4d5bbbd873a9dfce8010b256561a1', { layer: 'cosmeticLine', title: 'Non-con 🍱', partialRegions: true, constraintCount: 16 }],
  ['88426e68300e971314123430cdee9a623df296fed7c39fce9635571994d40c96', { layer: 'cosmeticLine', title: 'FUN-ky Bento II 🍱', partialRegions: true, constraintCount: 17 }],
  ['fb7f80c65aca408b1967c405a14b046925ceb62519f474e222d2091d69b495ba', { layer: 'cosmeticLine', title: 'Windoku I', constraintCount: 10 }],
  ['683b64457ad9033e09bc3165664a7fa94564086649a3165fa3ee7a2e1cbd79ce', { layer: 'cosmeticShape', title: 'Khachkar', constraintCount: 3 }],
])

// CS1G uses dense, rotated rectangle layers to spell the author's thank-you.
// Its visible rule list contains the puzzle's active rules; these shapes are art.
const reviewedShapeArtwork = new Map([
  ['b4d73c8354f88c8ea4e1ddf090847808510c1ed3e616bbf89bb115f2009e7abf', 'Thank RP you'],
])
const reviewedShapeArtworkConstraintCount = 7

// 7GQB's exact square-mark layer is retained as artwork. The Coach importer
// also turns those reviewed marks into the puzzle's knight-pair rule.
const reviewedSquareMarkerArtwork = new Map([
  ['1b522faa00bd4721d2454072da44f7dac880b966a4e0584af4d7c221aa7772f1', 'Underpromotion'],
])
const reviewedSquareMarkerArtworkConstraintCount = 1

// Some published short-link titles are not stored in the copied puzzle data.
const reviewedCoachArtworkTitles = new Map([
  ['7050c947c98423d80caa59c3059616d8245ee9f9389aa1ed10e551c8343d7fe2', 'Windoku V'],
])
const reviewedCoachMiniTreesHash = '3c6f4a7833278abd8821ec954e4945f608530a818a55fabf70b285d4bb0bb0f1'

const reviewedTextArtwork = new Map([
  ['babed6a85770d81c9be91fd70f6fa688eba31fc5361639579e82d8030f01cd44',
    { title: 'Sunny with a chance of Entropy', constraintCount: 6 }],
])

// B5mt uses four outside color keys and labels to explain its Whispers guide.
// They are tutorial artwork; the fifteen Whispers paths remain the full rule set.
const reviewedWhispersGuideArtwork = new Map([
  ['b1590101e64077764af0102fbe3039b11ec18e18b6adaee04688b8f332df5758', 7],
])

// These reviews cover the complete authoring data and ordered cell shades.
const reviewedFills = new Map<string, { title: string; constraintCount?: number }>([
  ['fc0d8c24d3f5897483883cbb961b9e2738352ab5689f6b58a7a1ded8629aba8c', { title: 'Hallowteeth', constraintCount: 2 }],
  ['5a500262913542452647e2a3623d6caeff79a00e949ad5c4f83acea306c1f980', { title: 'Sudoku Spider', constraintCount: 1 }],
  ['5b9cb5df490c8ac7e2b55566ef5a0e37c6161f260887484c457baf7e76ad6fc8', { title: 'Pumpkin 2024', constraintCount: 0 }],
  ['3f9c2090ae6dab63a274a4c8dc16711e406bad21e077df0103671470d8e42aa0', { title: 'Halloween Candy 1', constraintCount: 0 }],
  ['6c228123fac384a93b7354da2036675e86a8d16fd5018e023f9e154caef6a5b1', { title: 'Halloween Candy 2', constraintCount: 0 }],
  ['7a700d2049444a0d0dda80de06bebc2d07e13ab5e71064b296b25e8c5cb7b38b', { title: 'Halloween Candy 3', constraintCount: 0 }],
  ['353a05eade0f1a0fb8ffc7a52f7f07f64d82f228831bb3e95b4d70a81d820ba3', { title: 'Halloween Candy 4', constraintCount: 0 }],
  ['8fe3e67f25f6dab7ad9d38f7b5ccab025ed0bbb426fcf7f08d69068f893f4138', { title: 'Halloween Candy 5', constraintCount: 0 }],
  ['2a4b5c827e00b90a8c9447036b0d5b03963c354f2da953f81f72a457db5dc7a7', { title: 'trees?', constraintCount: 8 }],
])

const fieldsOutsideFillReview = new Set([
  'colours', 'givenColours', 'userDigits', 'userCellCandidates', 'userBoxCandidates',
  'userColours', 'userCellCandidatesColours',
])

async function reviewKey(text: string) {
  if (!globalThis.crypto?.subtle) return
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('')
}

export async function reviewedCoachFillTitle(data: Record<string, unknown>, fills: ImportedCellColors) {
  // The palette also holds player shades. The normalized fills retain the
  // author's shades while entries and candidate notes may change separately.
  const progressFree = withoutCoachProgress(data) as Record<string, unknown>
  const definition = Object.fromEntries(Object.entries(progressFree).filter(([key]) => !fieldsOutsideFillReview.has(key)))
  const keyFor = async (source: Record<string, unknown>) => {
    const material = JSON.stringify([source, fills], (_key, value) => record(value)
      ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) : value)
    return reviewKey(material)
  }
  const key = await keyFor(definition)
  const exact = key ? reviewedFills.get(key) : undefined
  if (exact) return exact.title
  const constraints = definition.givenConstraints
  if (!Array.isArray(constraints)) return
  for (const [reviewedKey, review] of reviewedFills) {
    const count = review.constraintCount
    if (count === undefined || constraints.length <= count) continue
    const prefixDefinition = { ...definition }
    if (count === 0) delete prefixDefinition.givenConstraints
    else prefixDefinition.givenConstraints = constraints.slice(0, count)
    const prefix = await keyFor(prefixDefinition)
    if (prefix === reviewedKey) return review.title
  }
}

export async function readReviewedCoachArtwork(code: string, constraints: readonly unknown[], payload: Record<string, unknown>) {
  let hash = await sourceHash(code, payload)
  if (hash !== reviewedCoachMiniTreesHash && Array.isArray(payload.givenConstraints) &&
    payload.givenConstraints.length > 8) {
    const prefixHash = await sourceHashPrefix(code, payload, 8)
    if (prefixHash === reviewedCoachMiniTreesHash) hash = prefixHash
  }
  if (hash === reviewedCoachMiniTreesHash) {
    const layers = constraints.filter(layer => record(layer) &&
      (layer.type === 'cosmeticLine' || layer.type === 'cosmeticShape'))
    const lineLayers = layers.filter(layer => record(layer) && layer.type === 'cosmeticLine')
    const shapeLayers = layers.filter(layer => record(layer) && layer.type === 'cosmeticShape')
    const lineSpecs = [
      { id: 18, keys: ['opacity', 'colour', 'lineThickness', 'lineEndOffset', 'borderThickness', 'gridSnapToCentres'],
        opacity: 59, colour: '#d4dde4', lineThickness: 34, lineEndOffset: 48, borderThickness: 23, borderColour: '#aaaaaa' },
      { id: 14, keys: ['opacity', 'colour', 'lineThickness', 'lineEndOffset', 'borderColour'],
        opacity: 62, colour: '#5fad47', lineThickness: 100, lineEndOffset: 5, borderThickness: 3, borderColour: '#5fad47' },
    ]
    if (layers.length !== 3 || lineLayers.length !== 2 || shapeLayers.length !== 1) return
    const artwork: AuthoredMark[] = []
    for (const spec of lineSpecs) {
      const layer = lineLayers.find(candidate => record(candidate) && candidate.id === spec.id)
      if (!record(layer) || Object.keys(layer).some(key => !['id', 'type', 'segments', 'settings'].includes(key)) ||
        !record(layer.settings) || Object.keys(layer.settings).length !== spec.keys.length ||
        Object.keys(layer.settings).some(key => !spec.keys.includes(key)) ||
        layer.settings.opacity !== spec.opacity || layer.settings.colour !== spec.colour ||
        layer.settings.lineThickness !== spec.lineThickness || layer.settings.lineEndOffset !== spec.lineEndOffset ||
        (layer.settings.borderThickness ?? spec.borderThickness) !== spec.borderThickness ||
        (layer.settings.borderColour ?? spec.borderColour) !== spec.borderColour ||
        layer.settings.gridSnapToCentres !== (spec.id === 18 ? false : undefined) ||
        !Array.isArray(layer.segments) || layer.segments.length !== 4) return
      const trim = spec.lineEndOffset / 100
      for (const segment of layer.segments) {
        if (!record(segment) || Object.keys(segment).some(key => key !== 'cells' && key !== 'parameters') ||
          !Array.isArray(segment.cells) || segment.cells.length < 2 || !segment.cells.every(artworkPoint) ||
          !record(segment.parameters) || Object.keys(segment.parameters).length !== 0) return
        const points = segment.cells.map(([x, y]) => [x, y] as const)
        const moveEndpoint = (endpoint: Point, toward: Point, amount: number): Point | undefined => {
          const dx = toward[0] - endpoint[0], dy = toward[1] - endpoint[1]
          const distance = Math.hypot(dx, dy)
          if (!distance || amount > distance) return
          return [endpoint[0] + dx / distance * amount, endpoint[1] + dy / distance * amount]
        }
        const start = moveEndpoint(points[0], points[1], trim)
        const end = moveEndpoint(points.at(-1)!, points.at(-2)!, trim)
        if (!start || !end) return
        points[0] = start
        points[points.length - 1] = end
        artwork.push({ type: 'line', points, color: spec.colour, opacity: spec.opacity,
          thickness: (spec.lineThickness - spec.borderThickness) / 100,
          borderColor: spec.borderColour, borderThickness: spec.lineThickness / 100 })
      }
    }
    const sun = shapeLayers[0]
    if (!record(sun) || sun.id !== 16 || Object.keys(sun).some(key => !['id', 'type', 'segments', 'settings'].includes(key)) ||
      !record(sun.settings) || Object.keys(sun.settings).some(key =>
        !['opacity', 'colour', 'shapeSize', 'borderColour', 'borderThickness'].includes(key)) ||
      Object.keys(sun.settings).length !== 5 || sun.settings.opacity !== 105 || sun.settings.colour !== '#ffcb13' ||
      sun.settings.shapeSize !== 66 || sun.settings.borderColour !== '#ff8605' || sun.settings.borderThickness !== 0 ||
      !Array.isArray(sun.segments) || sun.segments.length !== 1) return
    const [sunSegment] = sun.segments
    if (!record(sunSegment) || Object.keys(sunSegment).some(key => key !== 'cells' && key !== 'parameters') ||
      !Array.isArray(sunSegment.cells) || JSON.stringify(sunSegment.cells) !== '[[0.5,0.5]]' ||
      !record(sunSegment.parameters) || Object.keys(sunSegment.parameters).length !== 1 ||
      sunSegment.parameters.shape !== 'circle') return
    artwork.push({ type: 'disc', center: [.5, .5], radius: .33, color: '#ffcb13', opacity: 105 })
    if (!validAuthoredArtwork(artwork)) return
    return { layers, artwork, title: 'trees?' }
  }
  if (!hash || !reviewedSquareMarkerArtwork.has(hash)) {
    const layers = payload.givenConstraints
    if (Array.isArray(layers) && layers.length > reviewedSquareMarkerArtworkConstraintCount) {
      const prefixHash = await sourceHashPrefix(code, payload, reviewedSquareMarkerArtworkConstraintCount)
      if (prefixHash && reviewedSquareMarkerArtwork.has(prefixHash)) hash = prefixHash
    }
  }
  const squareMarkerTitle = hash ? reviewedSquareMarkerArtwork.get(hash) : undefined
  if (squareMarkerTitle) {
    const layers = constraints.filter(layer => record(layer) && layer.type === 'cosmeticShape')
    if (layers.length !== 1 || !record(layers[0]) || Object.keys(layers[0]).some(key =>
      !['id', 'type', 'segments', 'settings'].includes(key)) || !record(layers[0].settings) ||
      Object.keys(layers[0].settings).length !== 0 || !Array.isArray(layers[0].segments) ||
      layers[0].segments.length !== 33) return
    const artwork: AuthoredMark[] = []
    const seen = new Set<string>()
    for (const segment of layers[0].segments) {
      if (!record(segment) || Object.keys(segment).some(key => key !== 'cells' && key !== 'parameters') ||
        !Array.isArray(segment.cells) || segment.cells.length !== 1 || !point(segment.cells[0], false) ||
        !record(segment.parameters) || Object.keys(segment.parameters).length !== 1 ||
        segment.parameters.shape !== 'rect') return
      const [x, y] = segment.cells[0]
      const key = `${x},${y}`
      if (seen.has(key)) return
      seen.add(key)
      artwork.push({ type: 'tile', center: [x, y], size: .6, rotation: 0, color: '#d4e3fa', opacity: 45,
        borderColor: '#aab3c0', borderThickness: .012 })
    }
    if (seen.size !== 33 || !validAuthoredArtwork(artwork)) return
    return { layers, artwork, title: squareMarkerTitle }
  }
  // CS1G's three reviewed shape layers are followed by active rules. A new
  // supported companion appended after those rules must not make the known
  // drawing parse as an unsupported constraint.
  if (!hash || !reviewedShapeArtwork.has(hash)) {
    const layers = payload.givenConstraints
    if (Array.isArray(layers) && layers.length > reviewedShapeArtworkConstraintCount) {
      const prefixHash = await sourceHash(code, {
        ...payload, givenConstraints: layers.slice(0, reviewedShapeArtworkConstraintCount),
      })
      if (prefixHash && reviewedShapeArtwork.has(prefixHash)) hash = prefixHash
    }
  }
  if (!hash || !reviewedTextArtwork.has(hash)) {
    const layers = payload.givenConstraints
    if (Array.isArray(layers)) for (const [reviewedHash, review] of reviewedTextArtwork) {
      if (layers.length <= review.constraintCount) continue
      const prefixHash = await sourceHash(code, { ...payload, givenConstraints: layers.slice(0, review.constraintCount) })
      if (prefixHash === reviewedHash) { hash = reviewedHash; break }
    }
  }
  if (!hash || !reviewedDrawings.has(hash)) {
    const layers = payload.givenConstraints
    if (Array.isArray(layers)) for (const [reviewedHash, review] of reviewedDrawings) {
      const count = review.constraintCount
      if (!count || layers.length <= count) continue
      const prefixHash = await sourceHash(code, { ...payload, givenConstraints: layers.slice(0, count) })
      if (prefixHash === reviewedHash) { hash = reviewedHash; break }
    }
  }
  if (!hash || ![...reviewedWhispersGuideArtwork.keys()].includes(hash)) {
    const layers = payload.givenConstraints
    if (Array.isArray(layers)) for (const [reviewedHash, count] of reviewedWhispersGuideArtwork) {
      if (layers.length <= count) continue
      const prefixHash = await sourceHash(code, { ...payload, givenConstraints: layers.slice(0, count) })
      if (prefixHash === reviewedHash) { hash = reviewedHash; break }
    }
  }
  const whispersGuideArtworkCount = hash ? reviewedWhispersGuideArtwork.get(hash) : undefined
  if (whispersGuideArtworkCount !== undefined) {
    const textLayers = constraints.filter(layer => record(layer) && layer.type === 'cosmeticText')
    const shapeLayers = constraints.filter(layer => record(layer) && layer.type === 'cosmeticShape')
    if (textLayers.length !== 2 || shapeLayers.length !== 4 || constraints.length < whispersGuideArtworkCount) return
    const artwork: AuthoredMark[] = []
    const textSpecs = [
      { settings: { gridZoomOut: 1, gridSnapToCorners: false, textSize: 50 }, labels: [
        { point: [7.5, 9.5], text: '= 4 unique links' }, { point: [7.5, -.5], text: '= 2 unique links' },
        { point: [2.5, -.5], text: '= 1 unique link' }, { point: [2.5, 9.5], text: '= 3 unique links' },
      ] },
      { settings: { gridResolution: 5, gridSnapToCorners: false, textSize: 20, outlineThickness: 1 }, labels: [
        { point: [.5, -.6], text: '1234' }, { point: [.5, -.4], text: '6789' },
        { point: [5.5, -.6], text: '123' }, { point: [5.5, -.4], text: '789' },
        { point: [.5, 9.4], text: '12' }, { point: [.5, 9.6], text: '89' },
        { point: [5.5, 9.4], text: '1' }, { point: [5.5, 9.6], text: '9' },
      ] },
    ] as const
    for (const [index, spec] of textSpecs.entries()) {
      const layer = textLayers[index]
      if (!record(layer) || !record(layer.settings) || !Array.isArray(layer.segments) ||
        JSON.stringify(layer.settings) !== JSON.stringify(spec.settings) || layer.segments.length !== spec.labels.length ||
        Object.keys(layer).some(key => !['id', 'type', 'segments', 'settings'].includes(key))) return
      for (const [labelIndex, label] of spec.labels.entries()) {
        const segment = layer.segments[labelIndex]
        if (!record(segment) || !Array.isArray(segment.cells) || segment.cells.length !== 1 ||
          !Array.isArray(segment.cells[0]) || segment.cells[0].length !== 2 ||
          segment.cells[0][0] !== label.point[0] || segment.cells[0][1] !== label.point[1] ||
          !record(segment.parameters) || Object.keys(segment.parameters).length !== 1 || segment.parameters.text !== label.text) return
        artwork.push({ type: 'text', center: label.point, text: label.text, size: spec.settings.textSize / 200,
          color: 'board-ink', opacity: 255, outlineColor: 'board-ink', outlineThickness: 0, offsetY: 0 })
      }
    }
    const swatches = [
      { color: '#f7e4c5', point: [.5, -.5] }, { color: '#f7f7c5', point: [5.5, -.5] },
      { color: '#def7c5', point: [.5, 9.5] }, { color: '#f7c5f5', point: [5.5, 9.5] },
    ] as const
    for (const [index, swatch] of swatches.entries()) {
      const layer = shapeLayers[index]
      const segment = record(layer) && Array.isArray(layer.segments) ? layer.segments[0] : undefined
      if (!record(layer) || !record(layer.settings) || layer.settings.colour !== swatch.color ||
        Object.keys(layer.settings).length !== 1 || !record(segment) || !Array.isArray(segment.cells) ||
        segment.cells.length !== 1 || !Array.isArray(segment.cells[0]) ||
        segment.cells[0][0] !== swatch.point[0] || segment.cells[0][1] !== swatch.point[1] ||
        !record(segment.parameters) || segment.parameters.shape !== 'rect' || Object.keys(segment.parameters).length !== 1) return
      artwork.push({ type: 'tile', center: swatch.point, size: .45, rotation: 0, color: swatch.color, opacity: 255 })
    }
    const orderedArtwork = [...artwork.filter(mark => mark.type === 'tile'), ...artwork.filter(mark => mark.type === 'text')]
    return validAuthoredArtwork(orderedArtwork) ? {
      layers: [...textLayers, ...shapeLayers], artwork: orderedArtwork, title: 'Whispers Line Basics',
    } : undefined
  }
  const textReview = hash && reviewedTextArtwork.get(hash)
  if (textReview) {
    const layers = constraints.filter(layer => record(layer) && layer.type === 'cosmeticText')
    if (layers.length !== 1 || !record(layers[0])) return
    const layer = layers[0]
    const settings = layer.settings
    const [segment] = Array.isArray(layer.segments) ? layer.segments : []
    if (Object.keys(layer).some(key => !['id', 'type', 'segments', 'settings'].includes(key)) ||
      !record(settings) || settings.positionVerticalOffset !== 7 || settings.opacity !== 188 ||
      settings.colour !== '#ffa852' || settings.textSize !== 91 || settings.outlineColour !== '#f77c00' ||
      settings.outlineThickness !== 1 || Object.keys(settings).some(key =>
        !['positionVerticalOffset', 'opacity', 'colour', 'textSize', 'outlineColour', 'outlineThickness'].includes(key)) ||
      !Array.isArray(layer.segments) || layer.segments.length !== 1 || !record(segment) ||
      Object.keys(segment).some(key => !['cells', 'parameters'].includes(key)) ||
      !Array.isArray(segment.cells) || segment.cells.length !== 1 ||
      !Array.isArray(segment.cells[0]) || segment.cells[0].length !== 2 ||
      segment.cells[0][0] !== 4.5 || segment.cells[0][1] !== 4.5 || !record(segment.parameters) ||
      segment.parameters.text !== 'RP' || Object.keys(segment.parameters).some(key => key !== 'text')) return
    const artwork: AuthoredMark[] = [{ type: 'text', text: segment.parameters.text as string,
      center: [segment.cells[0][0] as number, segment.cells[0][1] as number], size: (settings.textSize as number) / 200,
      color: settings.colour as string, opacity: settings.opacity as number,
      outlineColor: settings.outlineColour as string, outlineThickness: (settings.outlineThickness as number) / 100,
      offsetY: (settings.positionVerticalOffset as number) / 100 }]
    return validAuthoredArtwork(artwork) ? { layers, artwork, title: textReview.title } : undefined
  }
  const reviewedTitle = hash && reviewedShapeArtwork.get(hash)
  if (reviewedTitle) {
    const layers = constraints.filter(layer => record(layer) && layer.type === 'cosmeticShape')
    const expected = [
      { color: '#be3c04', opacity: 8, size: 1, rotation: 0, count: 81 },
      { color: '#f15d1e', opacity: 178, size: .17, rotation: 45, count: 164 },
      { color: '#2142ff', opacity: 195, size: .15, rotation: 45, count: 160 },
    ]
    if (layers.length !== expected.length) return
    const artwork: AuthoredMark[] = []
    for (let index = 0; index < expected.length; index++) {
      const layer = layers[index]
      const spec = expected[index]
      if (!record(layer) || !record(layer.settings) || !Array.isArray(layer.segments) || layer.segments.length !== spec.count) return
      const settings = layer.settings
      if (settings.colour !== spec.color || settings.opacity !== spec.opacity ||
          settings.shapeSize !== spec.size * 100 || settings.borderThickness !== 0 ||
          (settings.shapeRotation ?? 0) !== spec.rotation ||
          Object.keys(settings).some(key => !['gridSnapToCentres', 'gridSnapToEdges', 'opacity', 'colour', 'shapeSize', 'shapeRotation', 'borderThickness'].includes(key))) return
      for (const segment of layer.segments) {
        if (!record(segment) || !Array.isArray(segment.cells) || segment.cells.length !== 1 ||
            !record(segment.parameters) || segment.parameters.shape !== 'rect' ||
            Object.keys(segment.parameters).some(key => key !== 'shape') || !artworkPoint(segment.cells[0])) return
        artwork.push({ type: 'tile', center: segment.cells[0] as Point, size: spec.size,
          rotation: spec.rotation, color: spec.color, opacity: spec.opacity })
      }
    }
    if (!validAuthoredArtwork(artwork)) return
    return { layers, artwork, title: reviewedTitle }
  }
  const rectangularArtwork = readCoachCosmeticShapeArtwork(constraints)
  if (rectangularArtwork) {
    const title = hash && reviewedCoachArtworkTitles.get(hash)
    return { ...rectangularArtwork, ...(title && { title }) }
  }
  const drawn = constraints.filter(layer => record(layer) && (layer.type === 'cosmeticLine' || layer.type === 'cosmeticShape'))
  if (drawn.length !== 1 || !record(drawn[0])) return
  if (!hash) return
  const review = reviewedDrawings.get(hash)
  const layer = drawn[0]
  if (!review || review.layer !== layer.type ||
      !record(layer.settings) || !Array.isArray(layer.segments)) return
  const settings = layer.settings
  const artwork = layer.segments.map(segment => {
    if (!record(segment) || !Array.isArray(segment.cells)) return
    if (review.layer === 'cosmeticLine' && typeof settings.lineThickness === 'number') {
      return { type: review.partialRegions ? 'divider' : 'outline', points: segment.cells, thickness: settings.lineThickness / 100 }
    }
    if (typeof settings.shapeSize === 'number' && segment.cells.length === 1 &&
        record(segment.parameters) && segment.parameters.shape === 'circle') {
      return { type: 'disc', center: segment.cells[0], radius: (settings.shapeSize + 15) / 200, color: settings.colour }
    }
  })
  return validAuthoredArtwork(artwork) ? { layer, artwork, title: review.title, partialRegions: review.partialRegions } : undefined
}

/** Import explicitly styled rectangular Coach shapes as visual tile artwork. */
export function readCoachCosmeticShapeArtwork(constraints: readonly unknown[]) {
  const artwork: AuthoredMark[] = []
  const layers: Record<string, unknown>[] = []
  for (const candidate of constraints) {
    if (!record(candidate) || candidate.type !== 'cosmeticShape' || !Array.isArray(candidate.segments) ||
      !candidate.segments.length || !candidate.segments.every(segment => record(segment) &&
        record(segment.parameters) && segment.parameters.shape === 'rect')) continue

    const layer = candidate
    const settings = layer.settings
    const visualSettings = new Set(['opacity', 'colour', 'shapeSize', 'shapeRotation', 'borderColour', 'borderThickness'])
    if (!record(settings) || !Object.keys(settings).some(key => visualSettings.has(key)) ||
      Object.keys(layer).some(key => !['id', 'type', 'segments', 'settings'].includes(key)) ||
      Object.keys(settings).some(key => ![
        ...visualSettings, 'gridSnapToCentres',
      ].includes(key)) ||
      settings.gridSnapToCentres !== undefined && settings.gridSnapToCentres !== true ||
      settings.gridSnapToCorners === true || settings.gridSnapToEdges === true) return

    const color = settings.colour ?? '#000000'
    const opacity = settings.opacity ?? 255
    const size = typeof settings.shapeSize === 'number' ? settings.shapeSize / 100 : 1
    const rotation = settings.shapeRotation ?? 0
    const borderThickness = settings.borderThickness
    const borderColor = settings.borderColour
    if (!artworkColor(color) || color === 'board-ink' ||
      typeof opacity !== 'number' || !Number.isInteger(opacity) || opacity < 0 || opacity > 255 ||
      typeof size !== 'number' || !Number.isFinite(size) || size <= 0 || size > 1 ||
      typeof rotation !== 'number' || !Number.isFinite(rotation) || Math.abs(rotation) > 360 ||
      borderThickness !== undefined && (typeof borderThickness !== 'number' || !Number.isFinite(borderThickness) || borderThickness < 0 || borderThickness > 10) ||
      borderThickness !== undefined && borderThickness > 0 && !artworkColor(borderColor) ||
      borderThickness !== undefined && borderThickness > 0 && borderColor === 'board-ink' ||
      (borderThickness === undefined || borderThickness === 0) && borderColor !== undefined) return

    // Low-opacity, full-cell rectangles are background shading. Rotated or
    // smaller rectangles can encode authored rules (for example, an Inside
    // Grid), so leave those layers for their rule decoder.
    if (size !== 1 || rotation !== 0 || opacity > 100 || borderThickness !== undefined && borderThickness !== 0) continue

    const layerArtwork: AuthoredMark[] = []
    if (!Array.isArray(layer.segments)) return
    for (const segment of layer.segments) {
      if (!record(segment) || Object.keys(segment).some(key => key !== 'cells' && key !== 'parameters') ||
        !Array.isArray(segment.cells) || segment.cells.length !== 1 || !point(segment.cells[0], false) ||
        !record(segment.parameters) || Object.keys(segment.parameters).some(key => key !== 'shape') ||
        segment.parameters.shape !== 'rect') return
      layerArtwork.push({ type: 'tile', center: segment.cells[0] as Point, size, rotation, color, opacity,
        ...(typeof borderColor === 'string' && typeof borderThickness === 'number' && borderThickness > 0 && {
          borderColor, borderThickness: borderThickness / 100,
        }) })
    }
    if (!validAuthoredArtwork(layerArtwork)) return
    artwork.push(...layerArtwork)
    layers.push(layer)
  }
  return layers.length && validAuthoredArtwork(artwork) ? { layers, artwork } : undefined
}

/** Import a strictly cosmetic, grid-corner-snapped Coach line as board artwork. */
export function readCoachCosmeticLineArtwork(constraints: readonly unknown[]) {
  const layers = constraints.filter(layer => record(layer) && layer.type === 'cosmeticLine')
  if (!layers.length) return
  const artwork: AuthoredMark[] = []
  for (const layer of layers) {
    if (!record(layer)) return
    const { settings, segments } = layer
    if (Object.keys(layer).some(key => !['id', 'type', 'segments', 'settings'].includes(key)) ||
      !record(settings) || Object.keys(settings).some(key =>
        !['lineThickness', 'gridSnapToCentres', 'gridSnapToCorners'].includes(key)) ||
      settings.gridSnapToCentres !== false || settings.gridSnapToCorners !== true ||
      typeof settings.lineThickness !== 'number' || !Number.isFinite(settings.lineThickness) ||
      settings.lineThickness <= 0 || settings.lineThickness > 50 || !Array.isArray(segments) || !segments.length) return
    const thickness = settings.lineThickness / 100
    for (const segment of segments) {
      if (!record(segment) || Object.keys(segment).some(key => key !== 'cells' && key !== 'parameters') ||
        !Array.isArray(segment.cells) || segment.cells.length < 2 ||
        segment.cells.some(vertex => !point(vertex, true)) ||
        segment.parameters !== undefined && (!record(segment.parameters) || Object.keys(segment.parameters).length > 0)) return
      artwork.push({ type: 'divider', points: segment.cells as Point[], thickness })
    }
  }
  if (!validAuthoredArtwork(artwork)) return
  return layers.length === 1
    ? { layer: layers[0], layers: undefined, artwork, title: undefined, partialRegions: undefined }
    : { layers, artwork, title: undefined, partialRegions: undefined }
}
