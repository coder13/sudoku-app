import { sizedSumEndCells, sizedSumEndLabel } from '../sudoku/sized-linked-double-arrow'
import type { SizedConstraintRule, SizedDisplayRule, VariantPuzzle, VariantRule } from '../sudoku/engine'
import { extraRegionName, palindromePartner, quadrupleCells, sumLabel } from '../sudoku/variants'
import { regionSumParts, sizedRegionSumParts } from '../sudoku/region-sum'
import { fractionalRegionWeights } from '../sudoku/fractional-regions'
import { gridDiagonalCells, rowColumnSumTotal, type SizedGrid } from '../sudoku/grid'
import { cloneLayout } from '../sudoku/clone'

const x = (cell: number, size = 9) => cell % size
const y = (cell: number, size = 9) => Math.floor(cell / size)

export function sizedRuleClueLabels(rules: readonly SizedDisplayRule[], grid: SizedGrid) {
  const { size } = grid
  const labels: Set<string>[] = Array.from({ length: size * size }, () => new Set())
  const at = (cell: number) => `row ${y(cell, size) + 1}, column ${x(cell, size) + 1}`
  let renbanNumber = 0, nabnerNumber = 0, regionSumNumber = 0, doubleArrowNumber = 0, splitPeaNumber = 0, productSumNumber = 0, tenLineNumber = 0
  for (const rule of rules) {
    if (rule.type === 'diagonal') {
      for (const cell of gridDiagonalCells(size, rule.diagonal)) labels[cell].add(rule.diagonal === 'main' ? 'top-left diagonal' : 'top-right diagonal')
    } else if (rule.type === 'extra-house') {
      for (const cell of rule.cells) labels[cell].add('extra region')
    } else if (rule.type === 'between') {
      const [first, last] = [rule.cells[0], rule.cells.at(-1)!]
      labels[first].add(`Between line endpoint, other endpoint at ${at(last)}`)
      labels[last].add(`Between line endpoint, other endpoint at ${at(first)}`)
      for (const cell of rule.cells.slice(1, -1)) labels[cell].add(`Between line interior with endpoints at ${at(first)} and ${at(last)}`)
    } else if (rule.type === 'minimum' || rule.type === 'maximum') {
      const minimum = rule.type === 'minimum'
      const name = minimum ? 'Minimum' : 'Maximum'
      const description = rule.shaded && !minimum
        ? `Shaded ${name} mark, larger than each orthogonally adjacent unshaded cell`
        : `${name} mark, ${minimum ? 'smaller' : 'larger'} than each orthogonally adjacent cell`
      for (const cell of rule.cells) labels[cell].add(description)
    } else if (rule.type === 'killer-cages') {
      for (const { cells, sum, ignoredCells = [] } of rule.cages) {
        const ignored = new Set(ignoredCells)
        for (const cell of cells) labels[cell].add(ignored.has(cell)
          ? `Killer cage total ${sum}; this cell is ignored by the cage rule`
          : `Killer cage total ${sum}; this cell counts toward it`)
      }
    } else if (rule.type === 'algebraic-cage') {
      for (const cell of rule.cells) labels[cell].add('Algebraic Killer cage total ' + rule.label + '; the cage digits cannot repeat')
    } else if (rule.type === 'product-cage') {
      for (const cell of rule.cells) labels[cell].add(`product cage with product ${rule.product}`)
    } else if (rule.type === 'digit-count') {
      const corners = [0, size - 1, size * (size - 1), size ** 2 - 1].sort((a, b) => a - b)
      const isCornerGroup = rule.cells.length === corners.length && [...rule.cells].sort((a, b) => a - b)
        .every((cell, index) => cell === corners[index]) && rule.minimum === 1 &&
        (rule.maximum === undefined || rule.maximum === rule.cells.length)
      for (const cell of rule.cells) labels[cell].add(isCornerGroup
        ? `corner cell, at least one corner contains ${rule.digit}`
        : `marked digit-count cell, at least ${rule.minimum} of ${rule.cells.length} contain ${rule.digit}`)
    } else if (rule.type === 'quadruple') {
      const description = 'Quadruple circle with ' + rule.digits.join(', ')
      for (const cell of quadrupleCells(rule.topLeft, size)) labels[cell].add(description)
    } else if (rule.type === 'parity') {
      const odd = rule.parity === 'odd'
      const digits = Array.from({ length: Math.floor((size + Number(odd)) / 2) }, (_, index) => String(index * 2 + (odd ? 1 : 2)))
      const allowed = new Intl.ListFormat('en', { type: 'disjunction' }).format(digits)
      for (const cell of rule.cells) labels[cell].add(`${odd ? 'odd circle' : 'even square'}, digit must be ${allowed}`)
    } else if (rule.type === 'digit-restriction') {
      const allowed = new Intl.ListFormat('en', { type: 'disjunction' }).format(rule.digits.map(String))
      const countingCircle = rule.shape === 'circle' && rule.digits.length === size &&
        [...rule.digits].sort((a, b) => a - b).every((digit, index) => digit === index + 1)
      for (const cell of rule.cells) labels[cell].add(countingCircle ? 'counting circle' : `${rule.shape} digit restriction, allowed ${allowed}`)
    } else if (rule.type === 'zipper') {
      const centerCell = rule.cells.length % 2 ? rule.cells[Math.floor(rule.cells.length / 2)] : undefined
      const total = centerCell === undefined ? 'has the same total as the other pairs' : `adds up to ${at(centerCell)}`
      if (centerCell !== undefined) labels[centerCell].add('Zipper center, gives the total for every pair')
      for (let index = 0; index < Math.floor(rule.cells.length / 2); index++) {
        const left = rule.cells[index], right = rule.cells[rule.cells.length - index - 1]
        labels[left].add(`Zipper pair with ${at(right)}, ${total}`)
        labels[right].add(`Zipper pair with ${at(left)}, ${total}`)
      }
    } else if (rule.type === 'ten-line') {
      tenLineNumber++
      for (const cell of rule.cells) labels[cell].add(`Ten Line ${tenLineNumber}, every cell belongs to a segment that totals 10`)
    } else if (rule.type === 'renban') {
      renbanNumber++
      for (const cell of rule.cells) labels[cell].add(`Renban line ${renbanNumber}, ${rule.cells.length === 1
        ? `one-cell set, any digit 1–${size}` : `${rule.cells.length} different consecutive digits in any order`}`)
    } else if (rule.type === 'nabner') {
      nabnerNumber++
      for (const cell of rule.cells) labels[cell].add(`Nabner line ${nabnerNumber}, any two digits must differ by at least 2`)
    } else if (rule.type === 'region-sum') {
      regionSumNumber++
      for (const [part, cells] of sizedRegionSumParts(rule, grid).entries()) for (const cell of cells) {
        labels[cell].add(`Region Sum line ${regionSumNumber}, ${rule.groupByRegion ? ('regions' in grid ? 'region group' : 'box group') : 'segment'} ${part + 1}`)
      }
    } else if (rule.type === 'arrow') {
      labels[rule.circle].add(`arrow bulb for ${rule.cells.map(at).join('; ')}`)
      for (const cell of rule.cells) labels[cell].add(`arrow shaft from the bulb at ${at(rule.circle)}`)
    } else if (rule.type === 'linked-double-arrow') {
      doubleArrowNumber++
      for (const cell of rule.cells) labels[cell].add(`Double Arrow ${doubleArrowNumber} line`)
      for (const end of rule.ends) {
        if (typeof end === 'number') labels[end].add(`Double Arrow ${doubleArrowNumber} end circle`)
        else labels[sizedSumEndCells(end, size)[0]].add(`First cell of ${sizedSumEndLabel(end, size)}`)
      }
    } else if (rule.type === 'double-arrow') {
      doubleArrowNumber++
      const [a, b] = rule.ends
      labels[a].add(`Double Arrow ${doubleArrowNumber} end circle paired with ${at(b)}`)
      labels[b].add(`Double Arrow ${doubleArrowNumber} end circle paired with ${at(a)}`)
      for (const cell of rule.cells) labels[cell].add(`Double Arrow ${doubleArrowNumber} line`)
    } else if (rule.type === 'split-pea') {
      splitPeaNumber++
      const [a, b] = rule.ends
      labels[a].add(`Split Pea line ${splitPeaNumber} endpoint circle, other endpoint at ${at(b)}`)
      labels[b].add(`Split Pea line ${splitPeaNumber} endpoint circle, other endpoint at ${at(a)}`)
      for (const cell of rule.cells) labels[cell].add(`Split Pea line ${splitPeaNumber} interior, counts toward the two-digit total`)
    } else if (rule.type === 'product-sum') {
      productSumNumber++
      const [a, b] = rule.ends
      labels[a].add(`Product-Sum line ${productSumNumber} square endpoint marker, other endpoint at ${at(b)}`)
      labels[b].add(`Product-Sum line ${productSumNumber} square endpoint marker, other endpoint at ${at(a)}`)
      for (const cell of rule.cells) labels[cell].add(`Product-Sum line ${productSumNumber} interior, digit contributes to the endpoint product`)
    } else if (rule.type === 'adjacent-total') {
      const [a, b] = rule.cells
      labels[a].add(`sum ${rule.sum} with ${at(b)}`)
      labels[b].add(`sum ${rule.sum} with ${at(a)}`)
    } else if (rule.type === 'row-column-sum') {
      for (const [a, b] of rule.pairs) {
        const total = rowColumnSumTotal([a, b], size)
        labels[a].add(`sum diamond with ${at(b)}, total ${total}`)
        labels[b].add(`sum diamond with ${at(a)}, total ${total}`)
      }
    } else if (rule.type === 'difference') {
      const [a, b] = rule.cells
      labels[a].add(`difference of ${rule.difference} with ${at(b)}`)
      labels[b].add(`difference of ${rule.difference} with ${at(a)}`)
    } else if (rule.type === 'labeled-dots') {
      for (const { cells: [a, b], value } of rule.marks) {
        const relation = rule.relation === 'ratio' ? `ratio of 1 to ${value}` : `difference of ${value}`
        labels[a].add(`${relation} with ${at(b)}`)
        labels[b].add(`${relation} with ${at(a)}`)
      }
    } else if (rule.type === 'crust') {
      if (rule.sharedRegion) {
        const [a, b] = rule.sharedRegion
        labels[a].add(`Crust region A, also at ${at(b)}`)
        labels[b].add(`Crust region A, also at ${at(a)}`)
      }
      for (const [a, b] of rule.fixedEdges ?? []) {
        labels[a].add(`fixed Crust region edge with ${at(b)}`)
        labels[b].add(`fixed Crust region edge with ${at(a)}`)
      }
    } else if (rule.type === 'chaos-construction') {
      for (const [a, b] of rule.boundaryClues ?? []) {
        labels[a].add(`authored Chaos Construction boundary with ${at(b)}`)
        labels[b].add(`authored Chaos Construction boundary with ${at(a)}`)
      }
    } else if (rule.type === 'kropki') {
      for (const [marks, color] of [[rule.consecutive, 'white'], [rule.ratioTwo, 'black']] as const) {
        for (const [a, b] of marks?.pairs ?? []) {
          labels[a].add(`${color} dot with ${at(b)}`)
          labels[b].add(`${color} dot with ${at(a)}`)
        }
      }
    } else if (rule.type === 'thermometer') {
      rule.cells.forEach((cell, index) => labels[cell].add(index === 0 ? 'thermometer bulb' : index === rule.cells.length - 1 ? 'thermometer tip' : 'thermometer'))
    } else if (rule.type === 'slow-thermometer') {
      rule.cells.forEach((cell, index) => labels[cell].add(index === 0 ? 'slow thermometer bulb' : index === rule.cells.length - 1 ? 'slow thermometer tip' : 'slow thermometer'))
    } else if (rule.type === 'whispers') {
      for (const cell of rule.cells) labels[cell].add(`Whispers line, neighboring digits differ by at least ${rule.minDifference}`)
    } else if (rule.type === 'parity-line') {
      for (const cell of new Set(rule.cells)) labels[cell].add('Alternating-Parity Line, neighboring digits alternate odd and even')
    } else if (rule.type === 'xv') {
      for (const [pairs, total, marker] of [[rule.five?.pairs ?? [], 5, 'V'], [rule.ten?.pairs ?? [], 10, 'X']] as const) {
        for (const [a, b] of pairs) {
          labels[a].add(`${marker} marker totals ${total} with ${at(b)}`)
          labels[b].add(`${marker} marker totals ${total} with ${at(a)}`)
        }
      }
    } else if (rule.type === 'nonogram') {
      const line = rule.axis === 'row'
        ? Array.from({ length: size }, (_, column) => rule.index * size + column)
        : Array.from({ length: size }, (_, row) => row * size + rule.index)
      const description = `${rule.axis} ${rule.index + 1} Nonogram clue: selected digits ${rule.digits.join(', ')} form consecutive groups of lengths ${rule.runs.join(', ')}`
      for (const cell of line) labels[cell].add(description)
    } else if (rule.type === 'row-equation') {
      const symbols = { add: '+', subtract: 'minus', multiply: 'times', divide: 'divided by', equals: 'equals', join: 'joined to' }
      const explanation = rule.operators.map((operator, index) => `${symbols[operator]} ${at(rule.cells[index + 1])}`).join(', ')
      for (const cell of rule.cells) labels[cell].add(`row equation from ${at(rule.cells[0])}: ${explanation}`)
    } else if (rule.type === 'fractional-regions') {
      rule.pieces.forEach((piece, index) => {
        const name = `fractional region ${String.fromCharCode(65 + index)}`
        for (const [cell, quarters] of fractionalRegionWeights(piece.quarters, size)) {
          labels[cell].add(`${name}, ${quarters}/4 of the cell`)
        }
      })
    }
  }
  return labels.map(items => [...items].join(', '))
}

const reference = (cell: number) => `row ${y(cell) + 1}, column ${x(cell) + 1}`

export function variantCellLabels(rules: readonly VariantRule[], regions?: VariantPuzzle['regions']) {
  const labels: string[][] = Array.from({ length: 81 }, () => [])
  const usesNudgeValues = rules.some(rule => rule.type === 'nudges')
  for (const set of cloneLayout(rules).sets) for (const cell of set.cells) labels[cell].push(
    `Clone ${set.label}, same digit as ${set.cells.filter(other => other !== cell).map(reference).join('; ')}`)
  for (const [index, rule] of rules.entries()) {
    switch (rule.type) {
      case 'minimum': case 'maximum': {
        const minimum = rule.type === 'minimum'
        const label = minimum ? 'Minimum mark, smaller than its compared edge neighbors' : 'Maximum mark, larger than its compared edge neighbors'
        for (const cell of rule.cells) labels[cell].push(label)
        break
      }
      case 'labeled-dots':
        for (const { cells: [a, b], value } of rule.marks) {
          const clue = rule.relation === 'ratio' ? `black dot, ratio ${value} to 1` : `white dot, difference ${value}`
          labels[a].push(`${clue} with ${reference(b)}`)
          labels[b].push(`${clue} with ${reference(a)}`)
        }
        break
      case 'anti-kropki':
        for (const [a, b] of rule.pairs) {
          labels[a].push(`red dot with ${reference(b)}`)
          labels[b].push(`red dot with ${reference(a)}`)
        }
        break
      case 'inequality':
        labels[rule.less].push(`inequality, smaller than ${reference(rule.greater)}`)
        labels[rule.greater].push(`inequality, larger than ${reference(rule.less)}`)
        break
      case 'adjacent-total': {
        const [a, b] = rule.cells
        const describe = (cell: number) => `${sumLabel(rule.sum)} clue, sum ${rule.sum} with ${reference(cell)}`
        if (!labels[a].includes(describe(b))) labels[a].push(describe(b))
        if (!labels[b].includes(describe(a))) labels[b].push(describe(a))
        break
      }
      case 'xv':
        for (const [sum, marks] of [[5, rule.five], [10, rule.ten]] as const) for (const [a, b] of marks?.pairs ?? []) {
          const describe = (cell: number) => `${sum === 5 ? 'V' : 'X'} clue, sum ${sum} with ${reference(cell)}`
          if (!labels[a].includes(describe(b))) labels[a].push(describe(b))
          if (!labels[b].includes(describe(a))) labels[b].push(describe(a))
        }
        break
      case 'non-consecutive':
        for (const [a, b] of rule.except ?? []) {
          labels[a].push(`Non-Consecutive exception with ${reference(b)}`)
          labels[b].push(`Non-Consecutive exception with ${reference(a)}`)
        }
        break
      case 'parity':
        for (const cell of rule.cells) labels[cell].push(rule.parity === 'odd'
          ? 'odd circle, digit must be 1, 3, 5, 7, or 9'
          : 'even square, digit must be 2, 4, 6, or 8')
        break
      case 'digit-restriction':
        for (const cell of rule.cells) labels[cell].push(`${rule.shape} shape, only digits ${rule.digits.join(', ')}`)
        break
      case 'counting-circles':
        for (const cell of rule.cells) labels[cell].push('counting circle, digit count matches its digit')
        break
      case 'kropki-counter':
        for (const cell of rule.squareCells) labels[cell].push('Kropki Counter white square, digit equals hidden white dots in its region')
        for (const cell of rule.circleCells) labels[cell].push('Kropki Counter white circle, digit equals all black dots in its region')
        break
      case 'entropy-window-group': {
        const [low, high] = rule.group === 'low' ? [1, 3] : rule.group === 'middle' ? [4, 6] : [7, 9]
        for (const cell of rule.cells) labels[cell].push(`Global Entropy 2 by 2 window, digits ${low} to ${high} appear twice`)
        break
      }
      case 'lettered-quadruples':
        for (const { topLeft, letters } of rule.clues) for (const cell of quadrupleCells(topLeft)) {
          labels[cell].push(`Lettered Quadruple ${[...letters].join(', ')}, circle touching ${reference(topLeft)} and its three neighbors`)
        }
        break
      case 'quadruple': case 'quadruple-sum':
        for (const cell of quadrupleCells(rule.topLeft)) labels[cell].push(
          `${rule.type === 'quadruple-sum' ? 'Quad-Arrows' : 'Quadruple'} ${rule.digits.join(', ')}, circle touching ${reference(rule.topLeft)} and its three neighbors; repeated digits need separate cells` +
          (rule.type === 'quadruple-sum' ? '; largest digit equals the sum of the other three' : ''))
        break
      case 'diagonal': {
        const main = rule.diagonal === 'main'
        for (let i = 0; i < 9; i++) {
          labels[main ? i * 10 : i * 8 + 8].push(`${main ? 'top-left' : 'top-right'} diagonal${usesNudgeValues ? ', Nudge values must differ' : ''}`)
        }
        break
      }
      case 'distinct-cells':
        for (const cell of rule.cells) labels[cell].push(usesNudgeValues ? 'Shaded group, all values differ' : 'Shaded group, all digits differ')
        break
      case 'kurodoko':
        for (const cell of rule.clueCells) labels[cell].push('Kurodoko clue, counts visible light cells in its row and column, including itself, stopping at dark cells')
        break
      case 'colored-groups':
        for (const cell of rule.clueCells) labels[cell].push('Colored Groups circle, digit equals the size of its orthogonally connected same-color group')
        break
      case 'inside-grid':
        rule.rows.forEach((row, i) => row.forEach((cell, j) =>
          labels[cell].push(`Inside Grid row ${i + 1}, column ${j + 1}`)))
        break
      case 'consecutive-run':
        for (const cell of rule.cells) labels[cell].push(rule.fromBulb
          ? `Consecutive Thermometer from the bulb at ${reference(rule.cells[0])}, digits increase by one at each step`
          : `Consecutive Line from ${reference(rule.cells[0])} to ${reference(rule.cells.at(-1)!)}, digits increase by one from one end to the other`)
        break
      case 'extra-house':
        for (const cell of rule.cells) labels[cell].push(`${extraRegionName(rules, index)}, digits 1–9 once each`)
        break
      case 'killer-cages':
        for (const { cells, sum, ignoredCells = [] } of rule.cages) {
          const corner = reference(Math.min(...cells))
          const ignored = new Set(ignoredCells)
          for (const cell of cells) labels[cell].push(ignored.has(cell)
            ? `Killer cage at ${corner}, total ${sum}; this cell is ignored by the cage rule`
            : `Killer cage at ${corner}, total ${sum}; this cell counts toward the cage rule`)
        }
        break
      case 'killer-nonogram':
        for (let row = 0; row < 9; row++) for (let column = 0; column < 9; column++) {
          const cell = row * 9 + column
          labels[cell].push(`Killer Nonogram printed value ${rule.cellValues[cell]} contributes to the total of its shaded group`)
        }
        break
      case 'alternative-cages':
        for (const { cells, sums } of rule.cages) {
          const corner = reference(Math.min(...cells))
          const totals = new Intl.ListFormat('en', { type: 'disjunction' }).format(sums.map(String))
          for (const cell of cells) labels[cell].push(`Alternative cage at ${corner}; digits do not repeat and total ${totals}`)
        }
        break
      case 'row-indexer':
        for (const cell of rule.cells) {
          const row = y(cell) + 1
          labels[cell].push(`Row Indexer blue marker in row ${row}; its digit gives the row containing ${row} in this column`)
        }
        break
      case 'knight-pair-relations':
        for (const [a, b] of rule.pairs) {
          const describe = (cell: number) => `Knight-pair relation with ${reference(cell)}: same digit, consecutive digits, sum 10, or one is double the other`
          labels[a].push(describe(b))
          labels[b].push(describe(a))
        }
        break
      case 'distant-neighbors':
        for (let box = 0; box < rule.markedCells.length; box++) {
          const cell = rule.markedCells[box]
          labels[cell].push(`Distant Neighbors identity cell for box row ${Math.floor(box / 3) + 1}, box column ${box % 3 + 1}; its digit identifies that box`)
          const row = y(cell), column = x(cell)
          for (const neighbor of [column > 0 ? cell - 1 : -1, column < 8 ? cell + 1 : -1,
            row > 0 ? cell - 9 : -1, row < 8 ? cell + 9 : -1]) {
            if (neighbor >= 0) labels[neighbor].push(`Distant Neighbors: cannot be consecutive to the identity digit at ${reference(cell)}`)
          }
        }
        break
      case 'unknown-cage-sums':
        rule.cages.forEach((cells, cage) => {
          const pairLabels = rule.consecutivePairs.flatMap(([first, second]) => first === cage ? [second] : second === cage ? [first] : [])
            .map(other => `C link to cage ${other + 1}; the two unknown totals differ by 1`)
          for (const cell of cells) labels[cell].push(`Unknown-sum cage ${cage + 1}, digits do not repeat${pairLabels.length ? `; ${pairLabels.join('; ')}` : ''}`)
        })
        break
      case 'whispers':
        for (const cell of new Set(rule.cells)) {
          const neighbors = new Set(rule.cells.flatMap((other, i) => i > 0
            ? other === cell ? [rule.cells[i - 1]] : rule.cells[i - 1] === cell ? [other] : [] : []))
          labels[cell].push(`Whispers line, minimum ${usesNudgeValues ? 'value' : 'digit'} difference ${rule.minDifference} with ${[...neighbors].map(reference).join(' and ')}`)
        }
        break
      case 'same-parity-line':
        for (const cell of new Set(rule.cells)) labels[cell].push('Same-Parity Line, every digit is odd or every digit is even')
        break
      case 'parity-line':
        for (const cell of new Set(rule.cells)) {
          const neighbors = new Set(rule.cells.flatMap((other, i) => i > 0
            ? other === cell ? [rule.cells[i - 1]] : rule.cells[i - 1] === cell ? [other] : [] : []))
          labels[cell].push(`Alternating-Parity Line, neighboring digits alternate odd and even with ${[...neighbors].map(reference).join(' and ')}`)
        }
        break
      case 'entropic': {
        const number = rules.slice(0, index + 1).filter(rule => rule.type === 'entropic').length
        for (const cell of new Set(rule.cells)) labels[cell].push(`Entropic line ${number}, ${rule.cells.length === 1 ? 'one-cell path, any digit 1–9' : rule.cells.length === 2 ? 'two positions from different low (1–3), medium (4–6) or high (7–9) groups' : 'every three successive positions contain a low (1–3), medium (4–6) and high (7–9) digit'}`)
        break
      }
      case 'forbidden-entropic-connection':
        for (const cell of rule.cells.slice(1, 3)) labels[cell].push(`Broken Entropic connection to ${reference(rule.cells[rule.cells[1] === cell ? 2 : 1])}; the two adjacent triples may not both contain one low, one middle, and one high digit`)
        break
      case 'modular': {
        const number = rules.slice(0, index + 1).filter(rule => rule.type === 'modular').length
        for (const cell of new Set(rule.cells)) labels[cell].push(`Modular line ${number}, ${rule.cells.length === 1 ? 'one-cell path, any digit 1–9' : rule.cells.length === 2 ? 'two positions from different groups {1, 4, 7}, {2, 5, 8} or {3, 6, 9}' : 'every three successive positions contain one digit from each group {1, 4, 7}, {2, 5, 8} and {3, 6, 9}'}`)
        break
      }
      case 'ambiguous-lines': {
        const names = {
          entropic: 'Entropic', modular: 'Modular', 'parity-line': 'Alternating-Parity',
          renban: 'Renban', whispers: 'German Whispers', 'region-sum': 'Equal-Sum',
        }
        const format = new Intl.ListFormat('en', { type: 'conjunction' })
        const offset = rules.slice(0, index).reduce((count, prior) =>
          count + (prior.type === 'ambiguous-lines' ? prior.lines.length : 0), 0)
        rule.lines.forEach((line, lineIndex) => {
          const interpretations = format.format(line.interpretations.map(type => names[type]))
          for (const cell of new Set(line.cells)) labels[cell].push(
            `Ambiguous line ${offset + lineIndex + 1}, exactly ${line.exactly} of ${interpretations} apply across the whole path${line.closed ? ', including its closing link' : ''}`)
        })
        break
      }
      case 'renban': {
        const number = rules.slice(0, index + 1).filter(rule => rule.type === 'renban').length
        const ignored = new Set(rule.ignoredCells ?? [])
        const length = rule.cells.length - ignored.size
        for (const cell of rule.cells) labels[cell].push(ignored.has(cell)
          ? `Renban line ${number}, ignored cell; does not count toward its consecutive set`
          : `Renban line ${number}, ${length === 1 ? 'one-cell set, any digit 1–9' : `${length} different consecutive digits in any order`}`)
        break
      }
      case 'palindrome':
        for (const cell of rule.cells) {
          const partner = palindromePartner(rule.cells, cell)
          labels[cell].push(partner === undefined ? 'Palindrome middle cell, no matching partner'
            : `Palindrome line, same digit as ${reference(partner)}`)
        }
        break
      case 'copycat':
        rule.lines.forEach((path, pathIndex) => {
          const other = rule.lines[1 - pathIndex]
          for (const cell of path) labels[cell].push(
            `Copycat line ${pathIndex + 1}, same digit counts as the line from ${reference(other[0])} to ${reference(other.at(-1)!)}; order can differ`)
        })
        break
      case 'region-sum': {
        const number = rules.slice(0, index + 1).filter(rule => rule.type === 'region-sum').length
        for (const [part, cells] of regionSumParts(rule, regions).entries()) for (const cell of cells) labels[cell].push(
          `Region Sum line ${number}, part ${part + 1}, same total as the other parts; ${rule.groupByRegion ? 'visits to each region are combined' : 'separate visits stay separate'}`)
        break
      }
      case 'zipper': {
        const centerCell = rule.cells.length % 2 ? rule.cells[Math.floor(rule.cells.length / 2)] : undefined
        const total = centerCell === undefined ? 'has the same total as the other pairs' : `adds up to ${reference(centerCell)}`
        if (centerCell !== undefined) labels[centerCell].push('Zipper center, gives the total for every pair; count twice if it is a Doubler')
        for (let index = 0; index < Math.floor(rule.cells.length / 2); index++) {
          const left = rule.cells[index], right = rule.cells[rule.cells.length - index - 1]
          labels[left].push(`Zipper pair with ${reference(right)}, ${total}; count any Doubler digit twice`)
          labels[right].push(`Zipper pair with ${reference(left)}, ${total}; count any Doubler digit twice`)
        }
        break
      }
      case 'between': {
        const ends = [rule.cells[0], rule.cells[rule.cells.length - 1]]
        const number = rules.slice(0, index + 1).filter(rule => rule.type === 'between').length
        for (const cell of rule.cells) labels[cell].push(ends.includes(cell)
          ? `Between line ${number} endpoint circle, other endpoint at ${reference(ends.find(end => end !== cell)!)}`
          : `Between line ${number} interior, digit strictly between the circles at ${ends.map(reference).join(' and ')}`)
        break
      }
      case 'lockout': {
        const ends = [rule.cells[0], rule.cells.at(-1)!]
        for (const cell of rule.cells) labels[cell].push(ends.includes(cell)
          ? `Lockout diamond, difference of at least 4 with ${reference(ends.find(end => end !== cell)!)}`
          : `Lockout interior, digit below both or above both diamonds at ${ends.map(reference).join(' and ')}`)
        break
      }
      case 'thermometer':
        rule.cells.forEach((cell, index) => {
          labels[cell].push(index === 0 ? 'thermometer bulb' :
            `thermometer cell ${index + 1} of ${rule.cells.length} from the bulb at ${reference(rule.cells[0])}`)
        })
        break
      case 'fast-thermometer':
        rule.cells.forEach((cell, index) => {
          const position = index === 0 ? 'bulb' : index === rule.cells.length - 1 ? 'tip' : `cell ${index + 1} of ${rule.cells.length}`
          labels[cell].push(`Fast Thermometer ${position}, minimum increase ${rule.minStep} per step, from the bulb at ${reference(rule.cells[0])}`)
        })
        break
      case 'bulbless-thermometer':
        rule.cells.forEach((cell, index) => labels[cell].push(
          `Bulbless Thermometer cell ${index + 1} of ${rule.cells.length}; digits increase or decrease along the line`))
        break
      case 'arrow':
        labels[rule.circle].push(`arrow circle, path through ${rule.cells.map(reference).join('; ')}`)
        for (const cell of rule.cells) labels[cell].push(`arrow path from the circle at ${reference(rule.circle)}`)
        break
      case 'double-arrow': {
        const [first, second] = rule.ends
        for (const cell of rule.ends) labels[cell].push(`Double Arrow end circle paired with ${reference(cell === first ? second : first)}`)
        for (const cell of rule.cells) labels[cell].push('Double Arrow line; its digits sum to the digits in the two end circles')
        break
      }
      case 'average-arrow':
        labels[rule.circle].push(`Average Arrow circle, path through ${rule.cells.map(reference).join('; ')}`)
        for (const cell of rule.cells) labels[cell].push(`Average Arrow path from the circle at ${reference(rule.circle)}`)
        break
      case 'product-arrow':
        labels[rule.circle].push(`Product Arrow circle, product of path through ${rule.cells.map(reference).join('; ')}`)
        for (const cell of rule.cells) labels[cell].push(`Product Arrow path from the circle at ${reference(rule.circle)}`)
        break
      case 'pill-arrow': {
        const places = rule.pill.length === 3 ? ['hundreds', 'tens', 'ones'] : ['tens', 'ones']
        rule.pill.forEach((cell, index) => {
          const otherDigits = new Intl.ListFormat('en', { type: 'conjunction' }).format(rule.pill
            .map((other, otherIndex) => otherIndex === index ? undefined : `${places[otherIndex]} digit at ${reference(other)}`)
            .filter((description): description is string => Boolean(description)))
          labels[cell].push(`Pill Arrow ${places[index]} digit, ${otherDigits}`)
        })
        const number = rule.pill.length === 3 ? 'three-digit' : 'two-digit'
        for (const cell of rule.cells) labels[cell].push(`Pill Arrow path, sum equals the ${number} number in ${rule.pill.map(reference).join(', ')}`)
        break
      }
      case 'numbered-room': {
        const first = reference(rule.cells[0])
        for (const cell of rule.cells) labels[cell].push(
          `Numbered Room clue ${rule.digit}; ${first} selects a position from the outside end, which must contain ${rule.digit}`)
        break
      }
      case 'numbered-room-pill-arrow': {
        const places = rule.pill.length === 3 ? ['hundreds', 'tens', 'ones'] : ['tens', 'ones']
        const pill = rule.pill.map((source, index) => source.type === 'cell'
          ? `${places[index]} digit in ${reference(source.cell)}`
          : `${places[index]} digit from the Numbered Room at ${reference(source.cells[0])}`)
        for (const [index, source] of rule.pill.entries()) {
          const clueCells = source.type === 'cell' ? [source.cell] : source.cells
          for (const cell of clueCells) labels[cell].push(source.type === 'cell'
            ? `Pill Arrow ${places[index]} digit`
            : `Pill Arrow ${places[index]} digit from the Numbered Room at ${reference(source.cells[0])}`)
        }
        for (const source of rule.shaft) {
          const clueCells = source.type === 'cell' ? [source.cell] : source.cells
          for (const cell of clueCells) labels[cell].push(`Arrow shaft digit sums to the pill number from ${pill.join(', ')}`)
        }
        break
      }
      case 'kropki':
        for (const [marks, color] of [[rule.consecutive, 'white'], [rule.ratioTwo, 'black']] as const) {
          for (const [a, b] of marks?.pairs ?? []) {
            const relation = color === 'white' ? 'consecutive' : 'in a 1:2 ratio'
            const label = usesNudgeValues ? `${color} dot, values ${relation} with` : `${color} dot with`
            labels[a].push(`${label} ${reference(b)}`)
            labels[b].push(`${label} ${reference(a)}`)
          }
        }
        break
      default: break
    }
  }
  return labels
}

