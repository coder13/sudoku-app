import lzString from 'lz-string'
import type { SizedConstraintRule, VariantRule } from '../engine.ts'
import { gridRegionIndex, isJigsawGrid, isJigsawSize, MINI_GRID, rectangularGridFromRegions, regionsFromMembership } from '../grid.ts'
import { isSizedRuleList } from '../sized-rule-game.ts'
import { hasData, hasMiniBoxes, jigsawLayoutError, makeImportedPuzzle, parseJSON, readRegions, record, standardRegion } from './shared.ts'
import { cloneCellColor, coloredCloneShapes, hasColoredCloneRuleset } from './f-puzzles-clone.ts'
import type { ImportResult, PuzzleImporter } from './types.ts'

export const FP_CODE = /^fpuz(?:zles)?/i
const FPUZZLES_BASE_FIELDS = ['size', 'grid', 'title', 'author', 'ruleset', 'solution', 'successMessage']
const FPUZZLES_FIELDS = new Set([...FPUZZLES_BASE_FIELDS, 'killercage', 'clone', 'diagonal+', 'diagonal-'])
const FPUZZLES_NINE_FIELDS = new Set([...FPUZZLES_FIELDS, 'thermometer'])
const FPUZZLES_SIX_FIELDS = new Set([...FPUZZLES_FIELDS, 'antiknight', 'arrow'])
const FPUZZLES_EIGHT_FIELDS = new Set([...FPUZZLES_BASE_FIELDS, 'killercage', 'clone', 'diagonal+', 'diagonal-'])
const FPUZZLES_JIGSAW_FIELDS = new Set([...FPUZZLES_BASE_FIELDS, 'antiknight', 'clone', 'thermometer', 'difference', 'ratio', 'negative', 'xv', 'cage', 'highlightConflicts', 'rectangle'])
const PLAIN_RULES = /^\s*(?:(?:normal|standard) (?:classic )?sudoku rules apply[.!]?)?\s*$/i
const FP_JIGSAW_BASE = /^(?:normal|standard) irregular(?: ([34567])\s*[×x]\s*\1)? sudoku rules apply(?:[.:]\s*fill each row, column and region with the digits 1[-–]([34567])\.|[.!])$/i
const FP_JIGSAW_ANTI_KNIGHT_BASE = /^(?:normal|standard) irregular(?: ([34567])\s*[×x]\s*\1)? anti-?knight sudoku rules apply(?:[.:]\s*fill each row, column and region with the digits 1[-–]([34567])\.|[.!])$/i
const FP_FORTRESS_DESCRIPTION = /^Fortress rules apply: Digits in gr[ae]y cells have to be larger than digits in neighboring white cells\.$/i
const FP_JIGSAW_THERMOMETER = /^(?:Digits along a thermometer must strictly increase from the bulb to the end|Thermometers: Digits along a thermometer must increase starting at the bulb)\.$/i
const FP_ANTI_SUM = /^Anti-Sum(?: \((\d{1,2})\))?: Digits in orthogonally (?:adjacent|connected) cells may not sum to (\d{1,2})\.$/i
const FP_JIGSAW_ANTI_KNIGHT = /^Anti-knight Sudoku rules apply\.$/i
const FP_JIGSAW_DOTS = /^A white dot with a number in it implies the difference between two cells\. A black dot with a number in it implies the ratio relationship between two cells\.$/i
const FP_ROW_COLUMN_SUM = /^Diamond-Sum: Digits in cells horizontally connected by a diamond sum to their row index\. Digits in cells vertically connected by a diamond sum to their column index\.(?: (Not all diamonds are given\.))?$/i
const FP_NINE_BASE = /^(?:normal|standard)(?: 9\s*[×x]\s*9)? sudoku rules apply[.!]?\s*/i
const FP_NINE_THERMOMETER = /(?:Digits along thermometers? must increase, starting from the round bulb|Digits on a thermometer must strictly increase from the bulb to the end|Thermometers: Digits along a thermometer must increase starting at the bulb)\.?/ig
const FP_NINE_FAST_THERMOMETER = /(?:Also,?\s*)?Digits along thermometers? must increase by at least (\d+) at each step(?:\s+\([^)]*\))?\.?/ig
const FP_NINE_FAST_THERMOMETER_SHORT = /Fast thermometers?:\s*digits(?: along each thermometer)? must increase by at least (\d+) at each step\.?/ig
const PLAIN_EIGHT_RULES = /^\s*(?:normal|standard) 8\s*[×x]\s*8 sudoku rules apply[.!]?\s*$/i
const PLAIN_MINI_RULES = /^\s*(?:normal|standard) 4\s*[×x]\s*4 sudoku rules apply[.!]?\s*$/i
const FP_NABNER_DESCRIPTION = /^Nabner Lines?: (?:Shown as a gold line, no two digits along a Nabner line can be consecutive, regardless of their position on the line\. Digits may not repeat on Nabner lines|Any two digits on a Nabner line must differ by at least 2)\.$/i
const FP_NABNER_BLACK_KROPKI = /^Kropki dots: Digits in cells joined by a black dot have a ratio of 1:2\.$/i
const FP_BOXED_BULLET = /^The digits 1 to (\d+) must be placed in each row, column and (\d+)\s*[x×](\d+) box without repetition\.$/i

function fpCellIndex(value: unknown, size = 9) {
  const match = typeof value === 'string' ? /^R([1-9])C([1-9])$/i.exec(value) : null
  if (!match || Number(match[1]) > size || Number(match[2]) > size) {
    throw new Error('This f-puzzles export contains an invalid cell reference.')
  }
  return (Number(match[1]) - 1) * size + Number(match[2]) - 1
}

function fpNabnerRuleClauses(text: unknown) {
  if (typeof text !== 'string') return []
  const clauses = text.trim().replace(/^(Nabner Lines?:)[ \t]*\r?\n[ \t]*-[ \t]+/gim, '$1 ')
    .split(/\r?\n+/).map(part => part.trim().replace(/^-\s+/, '').replace(/\s+/g, ' '))
  const [base, dimensions] = clauses
  const boxed = /^Normal Sudoku rules apply:$/i.test(base ?? '') && FP_BOXED_BULLET.exec(dimensions ?? '')
  if (boxed) {
    const [, size, width, height] = boxed
    clauses.splice(0, 2, `Normal ${size}x${size} sudoku rules apply: Place the digits 1-${size} once each in every row, column, and ${height}x${width} box.`)
  }
  return clauses
}

function fpNabnerRuleset(text: unknown) {
  const [base, ...clauses] = fpNabnerRuleClauses(text)
  if (!/^Normal 6x6 sudoku rules apply: Place the digits 1-6 once each in every row, column, and 2x3 box\.$/i.test(base ?? '') ||
    clauses.filter(clause => FP_NABNER_DESCRIPTION.test(clause)).length !== 1 ||
    clauses.some(clause => !FP_NABNER_DESCRIPTION.test(clause) && !FP_NABNER_BLACK_KROPKI.test(clause)) ||
    clauses.filter(clause => FP_NABNER_BLACK_KROPKI.test(clause)).length > 1) return
  return { blackKropki: clauses.some(clause => FP_NABNER_BLACK_KROPKI.test(clause)) }
}

function fpHasSupportedNabnerRuleset(text: unknown) {
  return fpNabnerRuleset(text) !== undefined
}

function fpNabnerBlackKropki(data: Record<string, unknown>, size: number): [number, number][] {
  if (!Array.isArray(data.ratio) || data.ratio.length === 0 || data.ratio.length > 128) {
    throw new Error('This f-puzzles export has invalid black Kropki dots.')
  }
  const pairs = data.ratio.map(mark => {
    if (!record(mark) || Object.keys(mark).some(key => key !== 'cells' && key !== 'value') ||
      !Array.isArray(mark.cells) || mark.cells.length !== 2 ||
      mark.value !== undefined && mark.value !== '' && mark.value !== 2 && mark.value !== '2') {
      throw new Error('This f-puzzles export has an invalid black Kropki dot.')
    }
    return [fpCellIndex(mark.cells[0], size), fpCellIndex(mark.cells[1], size)] as [number, number]
  })
  const pairKeys = pairs.map(([a, b]) => Math.min(a, b) * size ** 2 + Math.max(a, b))
  if (new Set(pairKeys).size !== pairs.length || pairs.some(([a, b]) =>
    Math.abs(Math.floor(a / size) - Math.floor(b / size)) + Math.abs(a % size - b % size) !== 1)) {
    throw new Error('This f-puzzles export has an invalid black Kropki dot.')
  }
  return pairs
}

function fpNabnerRules(data: Record<string, unknown>, size: number): Extract<SizedConstraintRule, { type: 'nabner' }>[] {
  if (!Array.isArray(data.nabner) || data.nabner.length === 0 || data.nabner.length > 128) {
    throw new Error('This f-puzzles export has invalid Nabner lines.')
  }
  const rules: Extract<SizedConstraintRule, { type: 'nabner' }>[] = []
  for (const clue of data.nabner) {
    if (!record(clue) || Object.keys(clue).length !== 1 || !Array.isArray(clue.lines) || clue.lines.length === 0 ||
      rules.length + clue.lines.length > 128) throw new Error('This f-puzzles export has an invalid Nabner clue.')
    for (const path of clue.lines) {
      if (!Array.isArray(path) || path.length < 2 || path.length > Math.ceil(size / 2)) {
        throw new Error('This f-puzzles export has an invalid Nabner path length.')
      }
      const cells = path.map(cell => fpCellIndex(cell, size))
      if (new Set(cells).size !== cells.length || cells.some((cell, index) => index > 0 &&
        Math.max(Math.abs(Math.floor(cell / size) - Math.floor(cells[index - 1] / size)), Math.abs(cell % size - cells[index - 1] % size)) !== 1)) {
        throw new Error('This f-puzzles export has an invalid Nabner path.')
      }
      rules.push({ type: 'nabner', cells })
    }
  }
  if (!Array.isArray(data.line) || data.line.length === 0 || data.line.length > 128) {
    throw new Error('This f-puzzles export is missing its Nabner line drawings.')
  }
  const byPath = new Map(rules.map(rule => [rule.cells.join(','), rule]))
  const drawn = new Set<string>()
  for (const mark of data.line) {
    if (!record(mark) || mark.fromConstraint !== 'Nabner' || Object.keys(mark).some(key =>
      !['lines', 'outlineC', 'width', 'fromConstraint'].includes(key)) ||
      typeof mark.outlineC !== 'string' || !/^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.test(mark.outlineC) ||
      mark.width !== 0.25 || !Array.isArray(mark.lines) || mark.lines.length === 0) {
      throw new Error('This f-puzzles export has an invalid Nabner line drawing.')
    }
    for (const path of mark.lines) {
      if (!Array.isArray(path)) throw new Error('This f-puzzles export has an invalid Nabner line drawing.')
      const cells = path.map(cell => fpCellIndex(cell, size))
      const forward = cells.join(',')
      const reverse = [...cells].reverse().join(',')
      const key = byPath.has(forward) ? forward : reverse
      const rule = byPath.get(key)
      if (!rule || drawn.has(key) || rule.color !== undefined && rule.color.toLowerCase() !== mark.outlineC.toLowerCase()) {
        throw new Error('This f-puzzles export has a drawing that does not match its Nabner clues.')
      }
      rule.color = mark.outlineC
      drawn.add(key)
    }
  }
  if (drawn.size !== rules.length) throw new Error('This f-puzzles export is missing a Nabner line drawing.')
  return rules
}

function fpSuccessMessageCages(data: Record<string, unknown>) {
  if (data.cage === undefined) return true
  return typeof data.successMessage === 'string' && Array.isArray(data.cage) && data.cage.every(cage =>
    record(cage) && Object.keys(cage).length === 4 && cage.value === `msgcorrect: ${data.successMessage}` &&
    cage.outlineC === '#ffffff00' && cage.fontC === '#ffffff00' &&
    Array.isArray(cage.cells) && cage.cells.length === 1 && cage.cells[0] === 'R1C1')
}

function fpCloneRules(data: Record<string, unknown>, size: number): Extract<VariantRule, { type: 'clone' }>[] {
  if (data.clone === undefined) return []
  if (!Array.isArray(data.clone)) throw new Error('This f-puzzles export has invalid Clone clues.')
  return data.clone.map(clue => {
    if (!record(clue) || Object.keys(clue).some(key => key !== 'cells' && key !== 'cloneCells') ||
      !Array.isArray(clue.cells) || !clue.cells.length || !Array.isArray(clue.cloneCells) || clue.cells.length !== clue.cloneCells.length) {
      throw new Error('This f-puzzles export has invalid Clone clues.')
    }
    const copies = clue.cloneCells.map(cell => fpCellIndex(cell, size))
    const original = clue.cells.map(cell => fpCellIndex(cell, size))
    if (new Set(original).size !== original.length || new Set(copies).size !== copies.length ||
      original.some((cell, index) => cell === copies[index])) throw new Error('This f-puzzles export has invalid Clone clues.')
    return { type: 'clone', groups: original.map((cell, index) => [cell, copies[index]]) }
  })
}

function antiSumFromClause(clause: string, size: number) {
  const match = FP_ANTI_SUM.exec(clause.trim())
  if (!match) return
  const sum = Number(match[2])
  if (sum >= 2 && sum <= 2 * size && (match[1] === undefined || Number(match[1]) === sum)) return sum
}

function fpFortressCells(data: Record<string, unknown>, size: number): number[] | undefined {
  const fortress = jigsawRuleClauses(data.ruleset).slice(1).filter(clause => FP_FORTRESS_DESCRIPTION.test(clause))
  if (!fortress.length) return
  if (fortress.length !== 1 || !Array.isArray(data.maximum) || !data.maximum.length) {
    throw new Error('This Fortress puzzle needs Maximum cells.')
  }
  const cells = new Set<number>()
  for (const clue of data.maximum) {
    if (!record(clue) || Object.keys(clue).length !== 1 || !Object.hasOwn(clue, 'cell')) {
      throw new Error('This Fortress puzzle has an invalid Maximum clue.')
    }
    const cell = fpCellIndex(clue.cell, size)
    if (cells.has(cell)) throw new Error('This Fortress puzzle repeats a Maximum clue.')
    cells.add(cell)
  }
  return [...cells]
}

function fpJigsawMetadata(data: Record<string, unknown>, hasAntiSum: boolean) {
  if (data.highlightConflicts !== undefined && typeof data.highlightConflicts !== 'boolean') return false
  if (hasData(data.xv)) return false
  if (hasData(data.negative)) {
    const flags = data.negative
    if (!(hasAntiSum && Array.isArray(data.xv) && Array.isArray(flags) && flags.length === 1 && flags[0] === 'xv')) return false
  }
  if (!hasData(data.cage)) return true
  return typeof data.successMessage === 'string' && Array.isArray(data.cage) && data.cage.every(cage =>
    record(cage) && Object.keys(cage).length === 4 && cage.value === `msgcorrect: ${data.successMessage}` &&
    cage.outlineC === '#ffffff00' && cage.fontC === '#ffffff00' &&
    Array.isArray(cage.cells) && cage.cells.length === 1 && cage.cells[0] === 'R1C1')
}

function fpRowColumnSum(data: Record<string, unknown>, clauses: readonly string[], size: number): SizedConstraintRule | undefined {
  const statements = clauses.map(clause => FP_ROW_COLUMN_SUM.exec(clause)).filter(match => match !== null)
  if (statements.length === 0 && !hasData(data.rectangle)) return
  if (statements.length !== 1 || data.rectangle !== undefined && !Array.isArray(data.rectangle)) {
    throw new Error('This f-puzzles export has unsupported rectangles or diamond rules.')
  }
  const rectangles = Array.isArray(data.rectangle) ? data.rectangle : []
  const pairs = rectangles.map(mark => {
    if (!record(mark) || Object.keys(mark).length !== 7 || !Array.isArray(mark.cells) || mark.cells.length !== 2 ||
      mark.width !== 0.25 || mark.height !== 0.25 || mark.angle !== 45 ||
      mark.baseC !== '#000000' || mark.outlineC !== '#000000' || mark.fontC !== '#000000') {
      throw new Error('This f-puzzles export has a rectangle that the app cannot read as a diamond.')
    }
    return [fpCellIndex(mark.cells[0], size), fpCellIndex(mark.cells[1], size)] as const
  })
  return { type: 'row-column-sum', pairs, ...(statements[0][1] && { requireUnmarked: true }) }
}

function fromFPuzzlesSixBySix(data: Record<string, unknown>, givens: string): ImportResult | undefined {
  const ruleset = typeof data.ruleset === 'string' ? /^Normal 6x6(?: (.*?))? Sudoku rules apply\.$/i.exec(data.ruleset.trim()) : null
  const nabnerRuleset = fpNabnerRuleset(data.ruleset)
  if ((!ruleset && !nabnerRuleset) || !Array.isArray(data.grid) || data.grid.flat().some(cell => record(cell) && cell.region !== undefined)) return

  const declarations = nabnerRuleset ? ['nabner', ...(nabnerRuleset.blackKropki ? ['black-kropki'] : [])] : (ruleset![1] ?? '')
    .replace(/Grey regions are clones, and must contain the same digits in the same relative positions\.?/ig, 'clone')
    .toLowerCase().split(/ and /).filter(Boolean)
  if (declarations.some((rule, index) => !['arrows', 'anti-knight', 'clone', 'nabner', 'black-kropki'].includes(rule) || declarations.indexOf(rule) !== index)) {
    throw new Error('This f-puzzles export contains custom rules text. Import requires rules the app can read from the board.')
  }
  if (data.antiknight !== undefined && typeof data.antiknight !== 'boolean') throw new Error('This f-puzzles export has an invalid Anti-Knight flag.')
  const hasAntiKnight = data.antiknight === true
  const hasArrows = hasData(data.arrow)
  const hasNabner = data.nabner !== undefined
  const hasBlackKropki = nabnerRuleset?.blackKropki === true
  if (hasAntiKnight !== declarations.includes('anti-knight') || hasArrows !== declarations.includes('arrows') ||
    declarations.includes('clone') && !hasData(data.clone) || hasNabner !== declarations.includes('nabner') ||
    hasData(data.ratio) !== hasBlackKropki) {
    throw new Error('This f-puzzles export has rule metadata that does not match its ruleset.')
  }

  const rules: SizedConstraintRule[] = fpCloneRules(data, 6)
  if (hasAntiKnight) rules.push({ type: 'anti-knight' })
  if (hasNabner) {
    if (!fpSuccessMessageCages(data)) throw new Error('This f-puzzles export has unsupported cages alongside Nabner lines.')
    rules.push(...fpNabnerRules(data, 6))
  }
  if (hasBlackKropki) rules.push({ type: 'kropki', ratioTwo: { pairs: fpNabnerBlackKropki(data, 6) } })
  if (hasArrows) {
    if (!Array.isArray(data.arrow) || data.arrow.length > 128) throw new Error('This f-puzzles export has invalid Arrows.')
    for (const arrow of data.arrow) {
      if (!record(arrow) || Object.keys(arrow).some(key => key !== 'lines' && key !== 'cells') ||
        !Array.isArray(arrow.cells) || arrow.cells.length !== 1 || !Array.isArray(arrow.lines) || arrow.lines.length !== 1 ||
        !Array.isArray(arrow.lines[0]) || arrow.lines[0].length < 2 || arrow.lines[0].length > 36) {
        throw new Error('This f-puzzles export has an invalid Arrow.')
      }
      const circle = fpCellIndex(arrow.cells[0], 6)
      const path = arrow.lines[0].map(cell => fpCellIndex(cell, 6))
      const directedPath = path[0] === circle ? path : path[path.length - 1] === circle ? path.slice().reverse() : undefined
      if (!directedPath || directedPath.slice(1).includes(circle) || new Set(directedPath).size !== directedPath.length ||
        directedPath.some((cell, index) => index > 0 &&
          Math.max(Math.abs(Math.floor(cell / 6) - Math.floor(directedPath[index - 1] / 6)), Math.abs(cell % 6 - directedPath[index - 1] % 6)) !== 1)) {
        throw new Error('This f-puzzles export has an invalid Arrow path.')
      }
      rules.push({ type: 'arrow', circle, cells: directedPath.slice(1) })
    }
  }

  const grid = { size: 6, boxRows: 2, boxColumns: 3 } as const
  if (!isSizedRuleList(rules, grid)) throw new Error('This f-puzzles export has invalid sized rules.')
  const solution = Array.isArray(data.solution) && data.solution.length === 36 &&
    data.solution.every(digit => /^(?:[1-6])$/.test(String(digit)))
    ? data.solution.map(String).join('') : undefined
  return { givens, grid, sizedRules: rules,
    ...(typeof data.title === 'string' && data.title.trim() && { title: data.title.trim().slice(0, 72) }),
    ...(typeof data.author === 'string' && data.author.trim() && { sizedAuthor: data.author.trim().slice(0, 72) }),
    ...(solution && { authoredSolution: solution }) }
}

function fromFPuzzlesJigsaw(data: Record<string, unknown>, size: 3 | 4 | 5 | 6 | 7, labels: readonly unknown[], givens: string): ImportResult {
  const regions: number[][] = Array.from({ length: size }, () => [])
  for (const [cell, label] of labels.entries()) {
    if (typeof label !== 'number' || !Number.isInteger(label) || label < 0 || label >= size) {
      throw new Error('This f-puzzles export has invalid region labels.')
    }
    regions[label].push(cell)
  }
  const grid = { size, regions }
  if (!isJigsawGrid(grid)) throw new Error(jigsawLayoutError(size))
  const rules: SizedConstraintRule[] = []
  const fortressCells = fpFortressCells(data, size)
  if (fortressCells) rules.push({ type: 'maximum', cells: fortressCells, ignoreMarkedNeighbors: true, shaded: true })
  rules.push(...fpCloneRules(data, size))
  if (hasData(data.thermometer)) {
    if (!Array.isArray(data.thermometer)) throw new Error('This f-puzzles export has invalid thermometers.')
    for (const clue of data.thermometer) {
      if (!record(clue) || Object.keys(clue).some(key => key !== 'lines') || !Array.isArray(clue.lines) || !clue.lines.length) {
        throw new Error('This f-puzzles export has invalid thermometers.')
      }
      for (const path of clue.lines) {
        if (!Array.isArray(path)) throw new Error('This f-puzzles export has an invalid thermometer path.')
        rules.push({ type: 'thermometer', cells: path.map(cell => fpCellIndex(cell, size)) })
      }
    }
  }
  for (const relation of ['difference', 'ratio'] as const) {
    const layer = data[relation]
    if (!hasData(layer)) continue
    if (!Array.isArray(layer)) throw new Error('This f-puzzles export has invalid labeled dots.')
    const marks = layer.map(clue => {
      if (!record(clue) || Object.keys(clue).length !== 2 ||
        !Array.isArray(clue.cells) || clue.cells.length !== 2 || !/^[1-9]$/.test(String(clue.value))) {
        throw new Error('This f-puzzles export has an invalid labeled dot.')
      }
      const cells = [fpCellIndex(clue.cells[0], size), fpCellIndex(clue.cells[1], size)] as const
      return { cells, value: Number(clue.value) }
    })
    rules.push({ type: 'labeled-dots', relation, marks })
  }
  const [base, ...clauses] = jigsawRuleClauses(data.ruleset)
  if (data.antiknight !== undefined && typeof data.antiknight !== 'boolean') {
    throw new Error('This f-puzzles export has an invalid Anti-Knight flag.')
  }
  const antiKnightClauses = clauses.filter(clause => FP_JIGSAW_ANTI_KNIGHT.test(clause))
  const hasAntiKnight = data.antiknight === true
  const antiKnightInBase = FP_JIGSAW_ANTI_KNIGHT_BASE.test(base)
  const antiKnightDeclared = antiKnightInBase || antiKnightClauses.length === 1
  if (antiKnightClauses.length > 1 || antiKnightInBase && antiKnightClauses.length > 0 || hasAntiKnight !== antiKnightDeclared) {
    throw new Error('This f-puzzles export has Anti-Knight metadata that does not match its ruleset.')
  }
  if (hasAntiKnight) rules.push({ type: 'anti-knight' })
  const antiSums = clauses.map(clause => antiSumFromClause(clause, size)).filter(sum => sum !== undefined)
  if (!fpJigsawMetadata(data, antiSums.length > 0)) throw new Error('This f-puzzles export includes unsupported XV rules or cages.')
  const diamonds = fpRowColumnSum(data, clauses, size)
  if (diamonds) rules.push(diamonds)
  for (const sum of new Set(antiSums)) rules.push({ type: 'anti-sum', sum })
  if (clauses.some(clause => FP_JIGSAW_THERMOMETER.test(clause)) && !rules.some(rule => rule.type === 'thermometer') ||
    clauses.some(clause => FP_JIGSAW_DOTS.test(clause)) && !rules.some(rule => rule.type === 'labeled-dots') ||
    !isSizedRuleList(rules, grid)) {
    throw new Error('This f-puzzles export has missing or invalid clues.')
  }
  const title = typeof data.title === 'string' ? data.title.trim().slice(0, 72) : ''
  const author = typeof data.author === 'string' ? data.author.trim().slice(0, 72) : ''
  const authoredSolution = Array.isArray(data.solution) && data.solution.every(digit => Number.isInteger(digit) && digit >= 1 && digit <= size)
    ? data.solution.join('') : undefined
  return { givens, grid, sizedRules: rules, ...(title && { title }), ...(author && { sizedAuthor: author }),
    ...(authoredSolution?.length === size ** 2 && { authoredSolution }) }
}

function jigsawRuleClauses(text: unknown) {
  return typeof text === 'string' ? text.trim().split(/\n\s*\n|\n(?=\s*-\s)/)
    .map(line => line.trim().replace(/^-\s+/, '').replace(/\s+/g, ' ')) : []
}

function knownJigsawRuleset(text: string, size: number) {
  const [base, ...clauses] = jigsawRuleClauses(text)
  const match = FP_JIGSAW_BASE.exec(base) ?? FP_JIGSAW_ANTI_KNIGHT_BASE.exec(base)
  const sizes = match?.slice(1).filter(value => value !== undefined)
  return !!sizes?.length && sizes.every(value => Number(value) === size) && clauses.every(clause =>
    FP_JIGSAW_ANTI_KNIGHT.test(clause) || FP_JIGSAW_THERMOMETER.test(clause) || FP_JIGSAW_DOTS.test(clause) || FP_ROW_COLUMN_SUM.test(clause) ||
    FP_FORTRESS_DESCRIPTION.test(clause) || antiSumFromClause(clause, size) !== undefined)
}

function fastThermometerRuleset(value: unknown): { declared: boolean; minStep?: 2 | 3 } | undefined {
  if (value === undefined || value === null || value === '') return { declared: false }
  if (typeof value !== 'string') return
  const text = value.replace(/\s+/g, ' ').trim()
  if (!text || PLAIN_RULES.test(text)) return { declared: false }
  const base = FP_NINE_BASE.exec(text)
  if (!base) return
  let remainder = text.slice(base[0].length).trim()
  let declared = false
  remainder = remainder.replace(FP_NINE_THERMOMETER, () => { declared = true; return '' })
  const steps: number[] = []
  remainder = remainder.replace(FP_NINE_FAST_THERMOMETER, (_rule, step: string) => {
    steps.push(Number(step)); declared = true; return ''
  })
  remainder = remainder.replace(FP_NINE_FAST_THERMOMETER_SHORT, (_rule, step: string) => {
    steps.push(Number(step)); declared = true; return ''
  })
  const minStep = steps[0]
  if (steps.some(step => step !== minStep) || minStep !== undefined && minStep !== 2 && minStep !== 3 ||
    remainder.replace(/[\s.,;:()\-–—]/g, '')) return
  return { declared, ...(minStep !== undefined && { minStep: minStep as 2 | 3 }) }
}

function fpNineThermometers(value: unknown, globalMinStep?: 2 | 3): VariantRule[] {
  if (!hasData(value)) return []
  if (!Array.isArray(value) || value.length > 128) throw new Error('This f-puzzles export has invalid thermometers.')
  const rules: VariantRule[] = []
  for (const clue of value) {
    if (!record(clue) || Object.keys(clue).some(key => !['lines', 'type', 'minStep'].includes(key)) ||
      !Array.isArray(clue.lines) || !clue.lines.length ||
      clue.type !== undefined && clue.type !== 'thermometer' && clue.type !== 'fast-thermometer' ||
      clue.minStep !== undefined && clue.minStep !== 2 && clue.minStep !== 3) {
      throw new Error('This f-puzzles export has invalid thermometers.')
    }
    if (clue.type === 'thermometer' && clue.minStep !== undefined) throw new Error('A regular thermometer cannot have a minimum step.')
    const fast = clue.type === 'fast-thermometer' || clue.type === undefined && (clue.minStep !== undefined || globalMinStep !== undefined)
    const minStep = fast ? (clue.minStep ?? globalMinStep ?? 2) as 2 | 3 : undefined
    for (const path of clue.lines) {
      if (!Array.isArray(path)) throw new Error('This f-puzzles export has an invalid thermometer path.')
      const cells = path.map(cell => fpCellIndex(cell, 9))
      const maximumLength = fast ? Math.floor(8 / minStep!) + 1 : 9
      if (cells.length < 2 || cells.length > maximumLength || new Set(cells).size !== cells.length) {
        throw new Error('This f-puzzles export has an invalid thermometer path.')
      }
      rules.push(fast ? { type: 'fast-thermometer', cells, minStep: minStep! } : { type: 'thermometer', cells })
    }
  }
  return rules
}

export function decodeFPuzzlesPayload(input: string, format: 'f-puzzles' | 'SudokuPad' = 'f-puzzles'): unknown {
  if (input.startsWith('{')) return parseJSON(input, format)
  let code = ''
  try { code = decodeURIComponent(input).replaceAll(' ', '+') } catch { /* The code was not valid URI text. */ }
  // f-puzzles uses LZ-String Base64. Limit compressed input before decoding it.
  const decoded = /^[A-Za-z0-9+/=]{1,10000}$/.test(code) ? lzString.decompressFromBase64(code) : ''
  return parseJSON(decoded, format)
}

export function fromFPuzzles(input: string, format: 'f-puzzles' | 'SudokuPad'): ImportResult {
  return fromFPuzzlesData(decodeFPuzzlesPayload(input, format))
}

function fromFPuzzlesData(data: unknown): ImportResult {
  if (!record(data) || !isJigsawSize(data.size) && data.size !== 8 && data.size !== 9 || !Array.isArray(data.grid) || data.grid.length !== data.size) {
    throw new Error('Import supports 3 × 3 through 7 × 7 Jigsaw, plus 8 × 8 and 9 × 9 f-puzzles grids.')
  }
  const size = data.size
  const mini = size === MINI_GRID.size
  const nabnerRuleText = fpHasSupportedNabnerRuleset(data.ruleset)
  const hasNabnerMetadata = data.nabner !== undefined || data.line !== undefined || nabnerRuleText
  const miniLabels = mini ? data.grid.flatMap((row, rowIndex) => Array.isArray(row) ? row.map((cell, columnIndex) =>
    record(cell) && cell.region !== undefined ? cell.region : Math.floor(rowIndex / 2) * 2 + Math.floor(columnIndex / 2)) : []) : []
  const regularSix = size === 6 && typeof data.ruleset === 'string' &&
    /^Normal 6x6(?: [\s\S]+)? Sudoku rules apply\.$/i.test(data.ruleset.trim()) &&
    !data.grid.flat().some(cell => record(cell) && cell.region !== undefined) || size === 6 && nabnerRuleText &&
    !data.grid.flat().some(cell => record(cell) && cell.region !== undefined)
  const fortressCells = isJigsawSize(size) ? fpFortressCells(data, size) : undefined
  const defaultRowRegions = size === 3 || size === 5 || size === 7
  const jigsaw = defaultRowRegions || Boolean(fortressCells) || isJigsawSize(size) && (size !== 4 || !hasMiniBoxes(miniLabels)) && !regularSix
  const eight = size === 8
  const nabnerRuleset = fpNabnerRuleset(data.ruleset)
  const fields = fortressCells
    ? new Set([...FPUZZLES_JIGSAW_FIELDS, 'maximum', 'disabledlogic'])
    : regularSix ? hasNabnerMetadata ? new Set([...FPUZZLES_SIX_FIELDS, 'nabner', 'line', 'cage', ...(nabnerRuleset?.blackKropki ? ['ratio'] : [])]) : FPUZZLES_SIX_FIELDS
      : jigsaw ? FPUZZLES_JIGSAW_FIELDS : eight ? FPUZZLES_EIGHT_FIELDS
      : size === 9 ? FPUZZLES_NINE_FIELDS : FPUZZLES_FIELDS
  for (const [key, value] of Object.entries(data)) {
    if (fortressCells && key === 'disabledlogic' && Array.isArray(value) && value.every(option => option === 'contradictions')) continue
    if (key === 'cage' && hasNabnerMetadata && !fpSuccessMessageCages(data)) throw new Error('This f-puzzles export has unsupported cages alongside Nabner lines.')
    if (!fields.has(key) && hasData(value)) throw new Error(`This f-puzzles rule is not supported yet (${key}).`)
  }
  const coloredClone = size === 9 && hasColoredCloneRuleset(data.ruleset)
  const nineThermometerRules = size === 9 ? fastThermometerRuleset(data.ruleset) : undefined
  if (!coloredClone && hasData(data.ruleset) && (typeof data.ruleset !== 'string' ||
    !PLAIN_RULES.test(data.ruleset) && !regularSix && !(mini && PLAIN_MINI_RULES.test(data.ruleset)) &&
    !(eight && PLAIN_EIGHT_RULES.test(data.ruleset)) && !(jigsaw && knownJigsawRuleset(data.ruleset, size)) &&
    !(size === 9 && nineThermometerRules !== undefined))) {
    throw new Error('This f-puzzles export contains custom rules text. Import requires rules the app can read from the board.')
  }
  const labels: unknown[] = []
  const digits: string[] = []
  const coloredCells = coloredClone ? new Map<number, string>() : undefined
  const fortressShaded = new Set<number>()
  for (const row of data.grid) {
    if (!Array.isArray(row) || row.length !== size) throw new Error('This f-puzzles export has an invalid grid.')
    for (const cell of row) {
      if (!record(cell) || cell.given && (!/^[1-9]$/.test(String(cell.value)) || Number(cell.value) > size)) {
        throw new Error('This f-puzzles export has invalid givens.')
      }
      const index = digits.length
      if (coloredCells) {
        const shade = cloneCellColor(cell)
        if (shade) coloredCells.set(index, shade)
      }
      for (const [key, value] of Object.entries(cell)) {
        if (coloredClone && (key === 'c' || key === 'cArray')) continue
        if (key === 'c' && fortressCells && typeof value === 'string') {
          if (/^#a8a8a8$/i.test(value)) fortressShaded.add(index)
          else if (!/^#ffffff$/i.test(value)) throw new Error('This Fortress puzzle has an unsupported cell color.')
          continue
        }
        if (!['value', 'given', 'region', 'centerPencilMarks', 'cornerPencilMarks'].includes(key) && hasData(value)) {
          throw new Error(`This f-puzzles cell clue is not supported yet (${key}).`)
        }
      }
      // On these Jigsaw grids, f-puzzles omits labels for the default row regions.
      const region = defaultRowRegions ? Math.floor(index / size)
        : jigsaw && fortressCells && size === 4 ? gridRegionIndex({ size, boxRows: 2, boxColumns: 2 }, index)
          : jigsaw && fortressCells && size === 6 ? gridRegionIndex({ size, boxRows: 2, boxColumns: 3 }, index)
            : jigsaw ? Math.floor(index / size)
              : mini ? Math.floor(index / 8) * 2 + Math.floor(index % 4 / 2)
                : eight ? undefined : standardRegion(index)
      labels.push(cell.region === undefined ? region : cell.region)
      digits.push(cell.given ? String(cell.value) : '0')
    }
  }
  if (fortressCells && (fortressShaded.size !== fortressCells.length || fortressCells.some(cell => !fortressShaded.has(cell)))) {
    throw new Error('This Fortress puzzle has gray cells that do not match its Maximum clues.')
  }
  if (size === 6) {
    const regular = fromFPuzzlesSixBySix(data, digits.join(''))
    if (regular) return regular
  }
  if (jigsaw && isJigsawSize(size)) return fromFPuzzlesJigsaw(data, size, labels, digits.join(''))
  if (mini) {
    if (!hasMiniBoxes(labels)) throw new Error('Mini Sudoku import requires four 2 × 2 boxes.')
    if (['killercage', 'diagonal+', 'diagonal-'].some(key => hasData(data[key]))) {
      throw new Error('This 4 × 4 f-puzzles grid has rules that Mini Sudoku cannot import yet.')
    }
    const clones = fpCloneRules(data, size)
    if (clones.length && !isSizedRuleList(clones, MINI_GRID)) throw new Error('This 4 × 4 f-puzzles grid has invalid Clone clues.')
    if (clones.length) return { givens: digits.join(''), grid: MINI_GRID, sizedRules: clones }
    return { givens: digits.join(''), grid: MINI_GRID }
  }
  const rules: VariantRule[] = []
  if (size === 9) {
    const hasThermometerData = hasData(data.thermometer)
    const thermometerRules = fpNineThermometers(data.thermometer, nineThermometerRules?.minStep)
    if (nineThermometerRules?.declared && !hasThermometerData || hasThermometerData && !nineThermometerRules ||
      nineThermometerRules?.minStep !== undefined && !thermometerRules.some(rule => rule.type === 'fast-thermometer')) {
      throw new Error('This f-puzzles export has thermometer rules that do not match its clues.')
    }
    rules.push(...thermometerRules)
  }
  rules.push(...fpCloneRules(data, size))
  for (const key of ['diagonal+', 'diagonal-']) {
    if (data[key] !== undefined && typeof data[key] !== 'boolean') throw new Error('This f-puzzles export has an invalid diagonal.')
  }
  if (data['diagonal+'] === true) rules.push({ type: 'diagonal', diagonal: 'anti' })
  if (data['diagonal-'] === true) rules.push({ type: 'diagonal', diagonal: 'main' })
  const authoredClone = coloredCells && coloredCloneShapes(coloredCells)
  if (authoredClone) rules.push(...authoredClone.rules)
  if (hasData(data.killercage)) {
    if (!Array.isArray(data.killercage)) throw new Error('This f-puzzles export has invalid Killer cages.')
    const cages = data.killercage.flatMap((cage: unknown) => {
      if (!record(cage) || !Array.isArray(cage.cells)) throw new Error('This f-puzzles export has an invalid Killer cage.')
      const cells = cage.cells.map(cell => fpCellIndex(cell, size))
      // These publications use unsummed outlines around the colored Clone cells.
      if (authoredClone && Object.keys(cage).length === 1 &&
        authoredClone.outlines.delete([...cells].sort((a, b) => a - b).join(','))) return []
      if (!/^[0-9]{1,2}$/.test(String(cage.value))) {
        throw new Error('This f-puzzles export has a Killer cage without a valid sum.')
      }
      return [{ cells, sum: Number(cage.value) }]
    })
    if (cages.length) rules.push({ type: 'killer-cages', cages })
  }
  if (eight) {
    const grid = labels.every((label): label is number => typeof label === 'number' && Number.isInteger(label) && label >= 0)
      ? rectangularGridFromRegions(8, labels) : undefined
    if (!grid) throw new Error('This 8 × 8 puzzle needs explicit 2 × 4 or 4 × 2 boxes.')
    if (!isSizedRuleList(rules, grid)) throw new Error('This 8 × 8 f-puzzles puzzle contains invalid rules.')
    const title = typeof data.title === 'string' ? data.title.trim().slice(0, 72) : ''
    const author = typeof data.author === 'string' ? data.author.trim().slice(0, 72) : ''
    return { givens: digits.join(''), grid, sizedRules: rules, ...(title && { title }), ...(author && { sizedAuthor: author }) }
  }
  const imported = makeImportedPuzzle(digits.join(''), rules, readRegions(labels))
  if (!authoredClone) return imported
  const title = typeof data.title === 'string' ? data.title.trim().slice(0, 72) : ''
  return { ...imported, givenCellColors: authoredClone.givenCellColors, ...(title && { title }) }
}

export const fPuzzles = {
  format: 'f-puzzles',
  links: {
    domains: ['f-puzzles.com'],
    read: url => fromFPuzzles(url.searchParams.get('load') ?? '', 'f-puzzles'),
  },
  readText(text) {
    if (FP_CODE.test(text)) return fromFPuzzles(text.replace(FP_CODE, ''), 'f-puzzles')
  },
  readUnmarkedText(text) {
    if (/^N4[A-Za-z0-9+/=]+$/.test(text)) return fromFPuzzles(text, 'f-puzzles')
    if (!text.startsWith('{')) return
    let data: unknown
    try { data = JSON.parse(text) } catch { return }
    if (record(data) && 'size' in data && 'grid' in data) return fromFPuzzlesData(data)
  },
} as const satisfies PuzzleImporter
