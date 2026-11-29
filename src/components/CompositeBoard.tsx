import { memo, useMemo, useRef, type CSSProperties, type KeyboardEvent } from 'react'
import type { CompositeLayout } from '../sudoku/engine'
import { positionSymbol } from '../sudoku/digit-symbols'
import { marksOf } from '../sudoku/game'

type ClueMark = { color: string; labels: string[]; edges: Set<string> }
type HighlightedHouse = { grid: number; cells: readonly number[]; color: string; label?: string; outline?: true }

type Props = {
  layout: CompositeLayout
  givens: readonly number[]
  digits: readonly number[]
  gridNames?: readonly string[]
  highlightedHouses?: readonly HighlightedHouse[]
  candidates?: readonly number[]
  conflicts?: ReadonlySet<number>
  highlighted?: ReadonlySet<number>
  fit?: boolean
  active?: number
  onCell?: (cell: number) => void
  onKeyDown?: (event: KeyboardEvent<HTMLDivElement>) => void
  label?: string
}

const ARROWS = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] } as const

function describeLayout(layout: CompositeLayout, names?: readonly string[]) {
  const height = Math.max(1, ...layout.coordinates.map(([row]) => row + 1))
  const width = Math.max(1, ...layout.coordinates.map(([, column]) => column + 1))
  const idAt = new Map(layout.coordinates.map(([row, column], cell) => [row * width + column, cell]))
  const locations: string[][] = layout.coordinates.map(() => [])
  const regions: number[][] = layout.coordinates.map(() => [])
  const rows: number[][] = Array.from({ length: height }, () => [])
  const at = (row: number, column: number) => column < 0 || column >= width ? undefined : idAt.get(row * width + column)
  layout.coordinates.forEach(([row], cell) => rows[row].push(cell))
  layout.grids.forEach((cells, grid) => {
    const size = Math.sqrt(cells.length)
    cells.forEach((cell, local) => {
      locations[cell].push(`${names?.[grid] ?? `Grid ${grid + 1}`} R${Math.floor(local / size) + 1}C${local % size + 1}`)
    })
  })
  layout.houses.forEach(({ aliases, cells }, index) => {
    if (aliases.some(({ kind }) => kind === 'box' || kind === 'region')) {
      for (const cell of cells) regions[cell].push(index)
    }
  })
  const separated = (cell: number, neighbor: number | undefined) => neighbor === undefined ||
    regions[cell].every(region => !regions[neighbor].includes(region))
  const cellDetails = layout.coordinates.map(([row, column], cell) => ({
    locations: locations[cell],
    left: at(row, column - 1) === undefined,
    top: at(row - 1, column) === undefined,
    right: separated(cell, at(row, column + 1)),
    bottom: separated(cell, at(row + 1, column)),
  }))
  return { height, width, rows, at, cellDetails }
}

// Keep unaffected cells stable when a move changes selection or one digit.
const CompositeCell = memo(function CompositeCell({
  cell, row, column, detail, clue, digit, fixed, mask, selected, tabbable, conflict, hinted, peer, onCell,
}: {
  cell: number
  row: number
  column: number
  detail: ReturnType<typeof describeLayout>['cellDetails'][number]
  clue?: ClueMark
  digit: number
  fixed: boolean
  mask: number
  selected: boolean
  tabbable: boolean
  conflict?: boolean
  hinted?: boolean
  peer: boolean
  onCell?: Props['onCell']
}) {
  const Cell = onCell ? 'button' : 'div'
  const { locations, left, right, top, bottom } = detail
  const visibleCandidates = !digit && mask ? marksOf(mask).map(positionSymbol).join(' ') : ''
  const description = digit ? `${fixed ? 'given' : 'digit'} ${positionSymbol(digit)}` : 'empty'
  return <Cell role="gridcell" className="composite-cell" type={onCell ? 'button' : undefined}
    aria-colindex={column + 1} aria-selected={onCell ? selected : undefined}
    aria-label={[`Row ${row + 1}, column ${column + 1}`, ...locations, ...(clue?.labels ?? []), description,
      visibleCandidates && `candidates ${visibleCandidates}`, conflict && 'conflicting digit'].filter(Boolean).join(', ')}
    tabIndex={onCell ? tabbable ? 0 : -1 : undefined}
    data-composite-cell={cell} data-shared={locations.length > 1 || undefined}
    data-given={fixed || undefined} data-conflict={conflict || undefined}
    data-hint={hinted || undefined} data-peer={peer || undefined}
    data-edge-left={left || undefined} data-edge-top={top || undefined}
    data-edge-right={right || undefined} data-edge-bottom={bottom || undefined}
    data-clue-color={clue?.color} data-clue-edges={clue?.edges.size ? [...clue.edges].join(' ') : undefined}
    onClick={onCell && (() => onCell(cell))} onFocus={onCell && (() => onCell(cell))}
    style={{ gridColumn: column + 1, '--composite-clue-color': clue?.color } as CSSProperties}>
    {digit ? positionSymbol(digit) : visibleCandidates &&
      <span className="composite-candidates" aria-hidden="true">{visibleCandidates}</span>}
  </Cell>
})

/** Render overlapping component grids with one focus target per physical cell. */
export function CompositeBoard({
  layout, givens, digits, gridNames, highlightedHouses, candidates, conflicts, highlighted, fit, active, onCell, onKeyDown, label = 'Overlapping Sudoku grid',
}: Props) {
  const grid = useRef<HTMLDivElement>(null)
  const { height, width, rows, at, cellDetails } = useMemo(() => describeLayout(layout, gridNames), [layout, gridNames])
  const clueMarks = useMemo(() => {
    const marks = new Map<number, ClueMark>()
    for (const { grid, cells, color, label, outline } of highlightedHouses ?? []) {
      const physical = new Set(cells.map(local => layout.grids[grid][local]))
      for (const cell of physical) {
        const mark = marks.get(cell) ?? { color, labels: [], edges: new Set<string>() }
        if (label) mark.labels.push(label)
        if (outline) {
          const [row, column] = layout.coordinates[cell]
          if (!physical.has(at(row - 1, column) ?? -1)) mark.edges.add('top')
          if (!physical.has(at(row, column + 1) ?? -1)) mark.edges.add('right')
          if (!physical.has(at(row + 1, column) ?? -1)) mark.edges.add('bottom')
          if (!physical.has(at(row, column - 1) ?? -1)) mark.edges.add('left')
        }
        marks.set(cell, mark)
      }
    }
    return marks
  }, [layout, highlightedHouses, at])
  const peers = useMemo(() => active === undefined ? new Set<number>() :
    new Set(layout.houses.flatMap(({ cells }) => cells.includes(active) ? cells : [])), [layout, active])

  function move(event: KeyboardEvent<HTMLDivElement>) {
    const target = event.target as HTMLElement
    const id = target.dataset.compositeCell
    if (onCell && id !== undefined && Object.hasOwn(ARROWS, event.key)) {
      const [dr, dc] = ARROWS[event.key as keyof typeof ARROWS]
      let [row, column] = layout.coordinates[Number(id)]
      event.preventDefault()
      for (row += dr, column += dc; row >= 0 && row < height && column >= 0 && column < width; row += dr, column += dc) {
        const cell = at(row, column)
        if (cell !== undefined) {
          grid.current?.querySelector<HTMLButtonElement>(`[data-composite-cell="${cell}"]`)?.focus()
          break
        }
      }
    } else onKeyDown?.(event)
  }

  return <div className="composite-board" data-fit={fit || undefined}>
    <div className="composite-grid" role="grid" ref={grid} aria-label={label} aria-readonly={!onCell}
      aria-rowcount={height} aria-colcount={width} onKeyDown={move}
      style={{ '--composite-columns': width } as CSSProperties}>
      {rows.map((cells, row) => <div className="composite-grid-row" role="row" aria-rowindex={row + 1} key={row}>
        {cells.map(cell => <CompositeCell key={cell} cell={cell} row={row} column={layout.coordinates[cell][1]}
          detail={cellDetails[cell]} clue={clueMarks.get(cell)} digit={digits[cell]} fixed={givens[cell] > 0}
          mask={candidates?.[cell] ?? 0} selected={active === cell} tabbable={(active ?? 0) === cell}
          conflict={conflicts?.has(cell)} hinted={highlighted?.has(cell)} peer={peers.has(cell) && active !== cell} onCell={onCell} />)}
      </div>)}
    </div>
  </div>
}
