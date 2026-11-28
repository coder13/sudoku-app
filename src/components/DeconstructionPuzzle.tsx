import { useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent, type Ref } from 'react'
import { formatTime, isSolved, move, redo, setGamePaused, undo, type Game } from '../sudoku/game'
import { positionDigit } from '../sudoku/digit-symbols'
import {
  canAddDeconstructionBox, deconstructionBoxCells, deconstructionBoxForCell, deconstructionConflicts,
  readDeconstructionCode, validDeconstructionPosition, type DeconstructionPuzzle,
} from '../sudoku/deconstruction'
import { puzzleTiming } from '../sudoku/puzzle-timing'
import { roomStore } from '../sudoku/storage'
import { Button } from './Button'
import { PuzzleKeypad } from './PuzzleKeypad'
import { usePuzzleTimer } from './usePuzzleTimer'

const ruleDescriptions = [
  'Find nine non-overlapping 3 × 3 boxes in the 11 × 11 grid. Cells outside those boxes are empty.',
  'Each box contains 1–9 once each. Digits do not repeat in any row or column.',
  'In each killer cage, digits in the boxes add to its clue and do not repeat. Cells outside the boxes do not count.',
]

type BoardProps = {
  puzzle: DeconstructionPuzzle
  givens: string
  digits: string
  origins: readonly number[]
  emptyCells: readonly number[]
  active?: number
  conflicts?: ReadonlySet<number>
  interactive?: boolean
  onCell?: (cell: number) => void
  onKeyDown?: (event: KeyboardEvent<HTMLDivElement>) => void
  rootRef?: Ref<HTMLDivElement>
  label: string
}

function DeconstructionBoard({ givens, digits, origins, emptyCells, active = -1, conflicts,
  puzzle, interactive = false, onCell, onKeyDown, rootRef, label }: BoardProps) {
  const boxForCell = useMemo(() => {
    const boxes = Array.from({ length: 121 }, () => -1)
    deconstructionBoxCells(origins).forEach((cells, index) => cells.forEach(cell => { boxes[cell] = index }))
    return boxes
  }, [origins])
  const cageForCell = useMemo(() => {
    const cells = Array.from({ length: 121 }, () => -1)
    puzzle.cages.forEach((cage, index) => cage.cells.forEach(cell => { cells[cell] = index }))
    return cells
  }, [puzzle])
  const cageLabel = useMemo(() => new Map(puzzle.cages.map(cage => [cage.labelCell, cage.sum])), [puzzle])

  function cellLabel(cell: number) {
    const row = Math.floor(cell / 11) + 1
    const column = cell % 11 + 1
    const region = boxForCell[cell] >= 0 ? `in box ${boxForCell[cell] + 1}`
      : emptyCells.includes(cell) ? 'known outside the boxes' : 'undecided'
    const digit = digits[cell] === '0' ? 'blank' : `digit ${digits[cell]}`
    const clue = givens[cell] !== '0' ? ', given digit' : ''
    const cage = cageLabel.has(cell) ? `, cage total ${cageLabel.get(cell)}` : ''
    return `Row ${row}, column ${column}, ${digit}${clue}, ${region}${cage}`
  }

  function renderCell(cell: number) {
    const row = Math.floor(cell / 11), column = cell % 11
    const boxIndex = boxForCell[cell]
    const cageIndex = cageForCell[cell]
    const cage = cageIndex < 0 ? undefined : puzzle.cages[cageIndex]
    const edges = [
      ['top', cell - 11, row === 0], ['right', cell + 1, column === 10],
      ['bottom', cell + 11, row === 10], ['left', cell - 1, column === 0],
    ] as const
    const classes = ['deconstruction-cell']
    if (boxIndex >= 0) classes.push('box-member')
    if (emptyCells.includes(cell)) classes.push('known-empty')
    if (boxIndex < 0 && !emptyCells.includes(cell)) classes.push('undecided')
    if (givens[cell] !== '0') classes.push('given')
    if (cell === active) classes.push('active')
    if (conflicts?.has(cell)) classes.push('conflict')
    for (const [side, neighbor, outside] of edges) {
      if (boxIndex >= 0 && (outside || boxForCell[neighbor] !== boxIndex)) classes.push(`box-edge-${side}`)
      if (cage && (outside || cageForCell[neighbor] !== cageIndex)) classes.push(`cage-edge-${side}`)
    }
    const content = <>
      {cageLabel.has(cell) && <small className="deconstruction-cage-label" aria-hidden="true">{cageLabel.get(cell)}</small>}
      <span>{digits[cell] === '0' ? '' : digits[cell]}</span>
    </>
    if (!interactive) return <div key={cell} className={classes.join(' ')} role="gridcell" aria-rowindex={row + 1}
      aria-colindex={column + 1} aria-label={cellLabel(cell)}>{content}</div>
    return <button key={cell} type="button" className={classes.join(' ')} role="gridcell" data-cell={cell}
      aria-rowindex={row + 1} aria-colindex={column + 1} aria-label={cellLabel(cell)} aria-selected={cell === active}
      tabIndex={cell === active ? 0 : -1} onClick={() => onCell?.(cell)} onFocus={() => onCell?.(cell)}>{content}</button>
  }

  const cells = Array.from({ length: 121 }, (_, cell) => cell)
  return <div className="deconstruction-board-frame">
    <div className="deconstruction-board" role="grid" aria-label={label} aria-rowcount={11} aria-colcount={11}
      ref={rootRef} onKeyDown={onKeyDown}>
      {Array.from({ length: 11 }, (_, row) => <div className="deconstruction-row" role="row" key={row}>
        {cells.slice(row * 11, row * 11 + 11).map(renderCell)}
      </div>)}
    </div>
  </div>
}

/** Read-only 11 × 11 preview for imported and shared Deconstruction Sudoku puzzles. */
export function DeconstructionPuzzlePreview({ code }: { code: string }) {
  const puzzle = useMemo(() => readDeconstructionCode(code), [code])
  return <>
    <DeconstructionBoard puzzle={puzzle} givens={puzzle.givens} digits={puzzle.givens} origins={[]} emptyCells={[]}
      label="Deconstruction Sudoku preview" />
    <p>By {puzzle.author}</p>
    <ul className="import-preview-rules">{ruleDescriptions.map(rule => <li key={rule}>{rule}</li>)}</ul>
  </>
}

type DeconstructionAttempt = Game & { deconstruction: NonNullable<Game['deconstruction']> }

/** Play Deconstruction Sudoku with saved box membership and digit progress. */
export function DeconstructionPlay({ game, modalOpen, pausedOnLaunch = false, onResumeLaunch, onShare }: {
  game: DeconstructionAttempt
  modalOpen: boolean
  pausedOnLaunch?: boolean
  onResumeLaunch: () => void
  onShare: () => void
}) {
  const puzzle = useMemo(() => readDeconstructionCode(game.deconstruction.code), [game.deconstruction.code])
  const [active, setActive] = useState(() => Math.max(0, game.givens.indexOf('0')))
  const boardRoot = useRef<HTMLDivElement>(null)
  const digits = useMemo(() => [...game.givens].map((digit, cell) => digit === '0' ? game.position.entries[cell] : digit).join(''),
    [game.givens, game.position.entries])
  const origins = game.position.boxOrigins ?? []
  const emptyCells = game.position.emptyCells ?? []
  const conflicts = useMemo(() => deconstructionConflicts(puzzle, origins, digits), [puzzle, origins, digits])
  const completed = isSolved(game)
  const paused = game.paused || pausedOnLaunch
  const timing = useSyncExternalStore(puzzleTiming.subscribe, puzzleTiming.getSnapshot, puzzleTiming.getServerSnapshot)
  const selectedBox = deconstructionBoxForCell(origins, active)
  const selectedOrigin = selectedBox ? origins.find(origin => selectedBox.includes(origin)) : undefined
  const canRemoveBox = selectedBox !== undefined && !selectedBox.some(cell => game.givens[cell] !== '0')
  usePuzzleTimer(game.id, timing.trackTime && game.started && !game.timeUntracked && !paused && !completed && !modalOpen,
    (seconds, id) => roomStore.advanceElapsed(id, seconds), id => roomStore.flushElapsed(id))

  function place(digit: number) {
    if (paused || modalOpen || completed || !Number.isInteger(digit) || digit < 0 || digit > 9 || !selectedBox || game.givens[active] !== '0') return
    roomStore.update(game.id, current => {
      const box = deconstructionBoxForCell(current.position.boxOrigins ?? [], active)
      if (current.paused || isSolved(current) || !box || current.givens[active] !== '0') return current
      const value = String(digit)
      const entries = current.position.entries.slice(0, active) + value + current.position.entries.slice(active + 1)
      return entries === current.position.entries ? current : move(current, { ...current.position, entries })
    })
  }

  function addBox() {
    if (paused || modalOpen || completed) return
    roomStore.update(game.id, current => {
      const currentOrigins = current.position.boxOrigins ?? []
      const currentEmpty = current.position.emptyCells ?? []
      if (!canAddDeconstructionBox(currentOrigins, currentEmpty, active)) return current
      return move(current, { ...current.position, boxOrigins: [...currentOrigins, active] })
    })
  }

  function removeBox() {
    if (paused || modalOpen || completed || selectedOrigin === undefined || !canRemoveBox) return
    roomStore.update(game.id, current => {
      const currentOrigins = current.position.boxOrigins ?? []
      const box = deconstructionBoxCells([selectedOrigin])[0]
      if (!currentOrigins.includes(selectedOrigin) || box.some(cell => current.givens[cell] !== '0')) return current
      const entries = [...current.position.entries]
      box.forEach(cell => { entries[cell] = '0' })
      return move(current, { ...current.position, boxOrigins: currentOrigins.filter(origin => origin !== selectedOrigin), entries: entries.join('') })
    })
  }

  function toggleEmpty() {
    if (paused || modalOpen || completed || selectedBox || game.givens[active] !== '0') return
    roomStore.update(game.id, current => {
      const currentOrigins = current.position.boxOrigins ?? []
      const currentEmpty = current.position.emptyCells ?? []
      const next = currentEmpty.includes(active) ? currentEmpty.filter(cell => cell !== active) : [...currentEmpty, active]
      if (!validDeconstructionPosition({ entries: current.position.entries, boxOrigins: currentOrigins, emptyCells: next }, current.givens)) return current
      return move(current, { ...current.position, emptyCells: next })
    })
  }

  function history(direction: 'undo' | 'redo') {
    if (paused || modalOpen) return
    roomStore.update(game.id, direction === 'undo' ? undo : redo)
  }

  function keyboard(event: KeyboardEvent<HTMLDivElement>) {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
      event.preventDefault()
      history(event.shiftKey ? 'redo' : 'undo')
      return
    }
    if (paused || modalOpen || completed) return
    if (event.altKey || event.metaKey || event.ctrlKey) return
    const row = Math.floor(active / 11), column = active % 11
    const next = event.key === 'ArrowUp' ? row > 0 ? active - 11 : active
      : event.key === 'ArrowDown' ? row < 10 ? active + 11 : active
        : event.key === 'ArrowLeft' ? column > 0 ? active - 1 : active
          : event.key === 'ArrowRight' ? column < 10 ? active + 1 : active : undefined
    if (next !== undefined) {
      event.preventDefault()
      setActive(next)
      requestAnimationFrame(() => rootFocusCell(next))
      return
    }
    const digit = positionDigit(event.key)
    if (digit > 0 && digit <= 9) {
      event.preventDefault()
      place(digit)
    } else if (event.key === 'Backspace' || event.key === 'Delete' || event.key === '0') {
      event.preventDefault()
      place(0)
    }
  }

  function rootFocusCell(cell: number) {
    boardRoot.current?.querySelector<HTMLButtonElement>(`[data-cell="${cell}"]`)?.focus({ preventScroll: true })
  }

  const mayMarkEmpty = !selectedBox && game.givens[active] === '0'
  const selectedIsEmpty = emptyCells.includes(active)
  const canAdd = origins.length < 9 && canAddDeconstructionBox(origins, emptyCells, active)

  return <section className="deconstruction-workspace" aria-labelledby="deconstruction-title">
    <header className="deconstruction-heading">
      <h1 id="deconstruction-title">{game.title}</h1>
      <p>By {puzzle.author}</p>
      {timing.showTimer && timing.trackTime && !game.timeUntracked && <span role="timer"
        aria-label={`Elapsed time ${formatTime(game.elapsed)}`}>{formatTime(game.elapsed)}</span>}
      {completed && <h2>Puzzle solved</h2>}
    </header>
    {paused ? <div className="deconstruction-paused">
      <p>Puzzle paused</p>
      <Button variant="primary" onClick={() => {
        roomStore.update(game.id, current => setGamePaused(current, false))
        onResumeLaunch()
      }}>Resume puzzle</Button>
    </div> : <>
      <div className="deconstruction-board-area">
        <DeconstructionBoard puzzle={puzzle} givens={game.givens} digits={digits} origins={origins} emptyCells={emptyCells} active={active}
          conflicts={conflicts} interactive onCell={setActive} onKeyDown={keyboard} rootRef={boardRoot}
          label="Deconstruction Sudoku grid" />
        <ul className="deconstruction-legend" aria-label="Grid markings">
          <li><span className="legend-box" />Box</li><li><span className="legend-empty" />Outside</li>
          <li><span className="legend-undecided" />Undecided</li><li><span className="legend-cage" />Killer cage</li>
        </ul>
      </div>
    </>}
    <aside className="deconstruction-tools" aria-label="Puzzle controls">
      <p className="deconstruction-progress">Boxes located: {origins.length} of 9</p>
      {!paused && !completed && <>
        <h2>Locate the boxes</h2>
        <p>Selected cell: R{Math.floor(active / 11) + 1}C{active % 11 + 1}</p>
        <p>Select a cell, then add the 3 × 3 box whose top-left corner is that cell.</p>
        <div className="roll-actions">
          <Button onClick={addBox} disabled={!canAdd}>Add box from selected cell</Button>
          <Button onClick={removeBox} disabled={!canRemoveBox}>Remove selected box</Button>
        </div>
        <div className="roll-actions">
          <Button onClick={toggleEmpty} disabled={!mayMarkEmpty}>
            {selectedIsEmpty ? 'Mark cell undecided' : 'Mark cell outside the boxes'}
          </Button>
        </div>
        <h2>Enter digits</h2>
        {selectedBox && game.givens[active] === '0' ? <PuzzleKeypad label="Place a digit">
          {Array.from({ length: 9 }, (_, index) => index + 1).map(digit => <button key={digit} className="key" type="button"
            onClick={() => place(digit)}>{digit}</button>)}
        </PuzzleKeypad> : <p>Select a cell inside a box to enter a digit.</p>}
        {selectedBox && game.givens[active] === '0' && <Button onClick={() => place(0)}>Erase selected digit</Button>}
        <div className="roll-actions">
          <Button onClick={() => history('undo')} disabled={!game.past.length}>Undo</Button>
          <Button onClick={() => history('redo')} disabled={!game.future.length}>Redo</Button>
          <Button onClick={() => roomStore.update(game.id, current => setGamePaused(current, true))}>Pause</Button>
        </div>
      </>}
      <Button onClick={onShare}>Share puzzle</Button>
      <details><summary>Rules</summary><ul>{ruleDescriptions.map(rule => <li key={rule}>{rule}</li>)}</ul></details>
    </aside>
  </section>
}
