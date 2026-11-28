import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent } from 'react'
import { runEngine, type CompositeDeduction, type CompositeLayout } from '../sudoku/engine'
import { enter, formatTime, isSolved, move, redo, setGamePaused, undo, valuesOf, type Game } from '../sudoku/game'
import { positionDigit } from '../sudoku/digit-symbols'
import { canApplyPuzzleResult, samePuzzleRevision } from '../sudoku/puzzle-revision'
import { puzzleTiming } from '../sudoku/puzzle-timing'
import { readRollCode, ROLL_GRID_NAMES, rollRuleDescriptions } from '../sudoku/roll-import'
import { roomStore } from '../sudoku/storage'
import { Button } from './Button'
import { CompositeBoard } from './CompositeBoard'
import { PuzzleKeypad } from './PuzzleKeypad'
import { usePuzzleTimer } from './usePuzzleTimer'

type RollAttempt = Game & { roll: NonNullable<Game['roll']> }

function keyDigit(key: string, size: number) {
  const digit = positionDigit(key)
  return digit > 0 && digit <= size ? digit : null
}

function useRollLayout(code: string) {
  const puzzle = useMemo(() => readRollCode(code), [code])
  const [result, setResult] = useState<{ code: string; layout?: CompositeLayout; error?: string }>()
  useEffect(() => {
    const request = new AbortController()
    void runEngine({ type: 'composite', operation: 'layout', position: puzzle.position }, { signal: request.signal })
      .then(layout => {
        if (!request.signal.aborted) setResult({ code, layout })
      }, () => {
        if (!request.signal.aborted) setResult({ code, error: 'The Roll Sudoku grid is unavailable. Reopen the puzzle to try again.' })
      })
    return () => request.abort()
  }, [puzzle, code])
  return { puzzle, layout: result?.code === code ? result.layout : undefined, error: result?.code === code ? result.error : undefined }
}

/** Show an imported Roll Sudoku puzzle without enabling edits. */
export function RollPuzzlePreview({ code }: { code: string }) {
  const { puzzle, layout, error } = useRollLayout(code)
  const givens = puzzle.position.digits
  return <>
    {layout ? <CompositeBoard layout={layout} givens={givens} digits={givens}
      gridNames={ROLL_GRID_NAMES} label="Puzzle preview" />
      : error ? <p role="alert">{error}</p> : <p role="status">Loading grid…</p>}
    {puzzle.author && <p>By {puzzle.author}</p>}
    <ul className="import-preview-rules">{rollRuleDescriptions.map(rule => <li key={rule}>{rule}</li>)}</ul>
  </>
}

function playEntry(game: Game, layout: CompositeLayout, cell: number, digit: number, pencil: boolean): Game {
  const changed = enter(game, [cell], pencil ? 'candidate' : 'value', digit, { removeCandidates: false })
  if (changed === game || pencil || digit === 0) return changed
  const peers = new Set(layout.houses.flatMap(house => house.cells.includes(cell) ? house.cells : []))
  const mask = ~(1 << (digit - 1))
  return { ...changed, position: { ...changed.position,
    center: changed.position.center.map((value, index) => peers.has(index) ? value & mask : value),
    corner: changed.position.corner.map((value, index) => peers.has(index) ? value & mask : value) } }
}

function cellReference(layout: CompositeLayout, cell: number) {
  return layout.grids.flatMap((cells, grid) => {
    const local = cells.indexOf(cell)
    return local < 0 ? [] : [`${ROLL_GRID_NAMES[grid].toLowerCase()} grid R${Math.floor(local / 9) + 1}C${local % 9 + 1}`]
  }).join(' and ')
}

function houseReference(layout: CompositeLayout, id: number) {
  const { grid, kind, index } = layout.houses[id].aliases[0]
  const house = kind === 'box' || kind === 'region' ? `box ${index + 1}` : `${kind} ${index + 1}`
  return `${ROLL_GRID_NAMES[grid].toLowerCase()} grid ${house}`
}

function explanation(layout: CompositeLayout, step: CompositeDeduction) {
  const action = step.actions[0]
  if ('place' in action) {
    const { cell, digit } = action.place
    const name = cellReference(layout, cell)
    return step.technique === 'naked-single'
      ? { title: 'Naked Single', text: `${digit} is the only candidate in ${name}. Place ${digit} in ${name}.` }
      : { title: 'Hidden Single', text: `In ${houseReference(layout, step.houses[0])}, ${digit} can go only in ${name}. Place ${digit} in ${name}.` }
  }
  const digit = action.eliminate.digit
  const targets = step.actions.flatMap(change => 'eliminate' in change ? [cellReference(layout, change.eliminate.cell)] : [])
  return { title: 'Locked Candidate',
    text: `In ${houseReference(layout, step.houses[0])}, ${digit} can go only in cells that also belong to ${houseReference(layout, step.houses[1])}. Remove ${digit} from ${targets.join(', ')}.` }
}

function conflictsIn(layout: CompositeLayout, digits: readonly number[]) {
  const conflicts = new Set<number>()
  for (const { cells } of layout.houses) {
    const previous = new Map<number, number>()
    for (const cell of cells) {
      const digit = digits[cell]
      if (!digit) continue
      const other = previous.get(digit)
      if (other !== undefined) { conflicts.add(other); conflicts.add(cell) }
      previous.set(digit, cell)
    }
  }
  return conflicts
}

/** Play Roll Sudoku with one saved position for both overlapping grids. */
export function RollPlay({ game, modalOpen, pausedOnLaunch = false, onResumeLaunch, onShare }: {
  game: RollAttempt; modalOpen: boolean; pausedOnLaunch?: boolean; onResumeLaunch: () => void; onShare: () => void
}) {
  const { puzzle, layout, error } = useRollLayout(game.roll.code)
  const digits = useMemo(() => [...valuesOf(game)].map(Number), [game.givens, game.position.entries])
  const candidates = useMemo(() => game.position.center.map((mask, index) => mask | game.position.corner[index]),
    [game.position.center, game.position.corner])
  const conflicts = useMemo(() => layout ? conflictsIn(layout, digits) : undefined, [layout, digits])
  const [active, setActive] = useState(() => Math.max(0, game.givens.indexOf('0')))
  const [pencil, setPencil] = useState(false)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [hint, setHint] = useState<{ origin: Game; step: CompositeDeduction }>()
  const pending = useRef<AbortController | null>(null)
  const completed = isSolved(game)
  const paused = game.paused || pausedOnLaunch
  const timing = useSyncExternalStore(puzzleTiming.subscribe, puzzleTiming.getSnapshot, puzzleTiming.getServerSnapshot)
  const activeHint = hint && samePuzzleRevision(hint.origin, game) ? hint.step : undefined
  usePuzzleTimer(game.id, timing.trackTime && !game.timeUntracked && game.started && !paused && !completed && !modalOpen,
    (seconds, id) => roomStore.advanceElapsed(id, seconds), id => roomStore.flushElapsed(id))

  useEffect(() => () => pending.current?.abort(), [game.id])

  function place(digit: number) {
    if (!layout || paused || modalOpen || completed) return
    setMessage('')
    setHint(undefined)
    roomStore.update(game.id, current => playEntry(current, layout, active, digit, pencil))
  }

  function history(direction: 'undo' | 'redo') {
    if (paused || modalOpen) return
    setMessage('')
    setHint(undefined)
    roomStore.update(game.id, direction === 'undo' ? undo : redo)
  }

  function keyboard(event: KeyboardEvent<HTMLDivElement>) {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
      event.preventDefault()
      history(event.shiftKey ? 'redo' : 'undo')
      return
    }
    if (event.altKey || event.metaKey || event.ctrlKey) return
    const digit = keyDigit(event.key, puzzle.position.size)
    if (digit === null && event.key !== 'Backspace' && event.key !== 'Delete') return
    event.preventDefault()
    place(digit ?? 0)
  }

  async function analyze(operation: 'candidates' | 'hints') {
    if (!layout || pending.current || paused || modalOpen) return
    if (conflicts?.size) {
      setMessage('Resolve the conflicting digits first.')
      return
    }
    const signal = new AbortController()
    pending.current = signal
    setBusy(true)
    setMessage('')
    setHint(undefined)
    const origin = game
    const position = { ...puzzle.position, digits }
    const options = { signal: signal.signal }
    const stillCurrent = () => !signal.signal.aborted &&
      canApplyPuzzleResult(origin, roomStore.getSnapshot().games.find(item => item.id === origin.id))
    try {
      if (operation === 'candidates') {
        const masks = await runEngine({ type: 'composite', operation, position }, options)
        if (!stillCurrent()) return
        if (!masks) { setMessage('Candidates are unavailable for this position.'); return }
        const eliminations = origin.position.eliminations
        const corner = masks.map((mask, index) => mask & ~(eliminations?.[index] ?? 0))
        roomStore.update(origin.id, current => canApplyPuzzleResult(origin, current)
          ? move(current, { ...current.position, center: corner.map(() => 0), corner }) : current)
      } else {
        const choices = await runEngine({ type: 'composite', operation, position,
          eliminations: origin.position.eliminations, limit: 1 }, options)
        if (!stillCurrent()) return
        const step = choices?.choices[0]
        if (step) setHint({ origin, step })
        else setMessage('No logical hint is available for this position.')
      }
    } catch {
      if (stillCurrent()) setMessage('The Sudoku engine is unavailable. Try again in a moment.')
    } finally {
      if (pending.current === signal) pending.current = null
      if (!signal.signal.aborted) setBusy(false)
    }
  }

  function applyHint() {
    if (!hint || !layout || paused || modalOpen) return
    const { origin, step } = hint
    const placement = step.actions.find(action => 'place' in action)
    if (placement && 'place' in placement && canApplyPuzzleResult(origin, game)) setActive(placement.place.cell)
    roomStore.update(game.id, current => {
      if (!canApplyPuzzleResult(origin, current)) return current
      if (placement && 'place' in placement) return playEntry(current, layout, placement.place.cell, placement.place.digit, false)
      const eliminations = current.position.eliminations?.slice() ?? digits.map(() => 0)
      const center = current.position.center.slice(), corner = current.position.corner.slice()
      for (const action of step.actions) {
        if (!('eliminate' in action)) continue
        const { cell, digit } = action.eliminate
        const bit = 1 << (digit - 1)
        eliminations[cell] |= bit
        center[cell] &= ~bit
        corner[cell] &= ~bit
      }
      return move(current, { ...current.position, eliminations, center, corner })
    })
    setHint(undefined)
  }

  const highlighted = useMemo(() => activeHint ? new Set(activeHint.candidates.map(candidate => candidate.cell)) : undefined,
    [activeHint])
  const hintText = layout && activeHint ? explanation(layout, activeHint) : undefined

  return <section className="roll-workspace" aria-labelledby="roll-title">
    <header className="roll-heading">
      <h1 id="roll-title">{game.title}</h1>
      {puzzle.author && <p>By {puzzle.author}</p>}
      {timing.showTimer && timing.trackTime && !game.timeUntracked && <span role="timer"
        aria-label={`Elapsed time ${formatTime(game.elapsed)}`}>{formatTime(game.elapsed)}</span>}
      {completed && <h2>Puzzle solved</h2>}
    </header>
    {paused ? <div className="roll-paused">
      <p>Puzzle paused</p>
      <Button variant="primary" onClick={() => {
        roomStore.update(game.id, current => setGamePaused(current, false))
        onResumeLaunch()
      }}>Resume puzzle</Button>
    </div> : layout ? <CompositeBoard layout={layout} givens={puzzle.position.digits} digits={digits}
      candidates={candidates} gridNames={ROLL_GRID_NAMES} active={active} onCell={setActive} onKeyDown={keyboard}
      label="Roll Sudoku grid" conflicts={conflicts} highlighted={highlighted} />
      : error ? <p role="alert">{error}</p> : <p role="status">Loading grid…</p>}
    <aside className="roll-tools" aria-label="Puzzle controls">
      {!paused && layout && <>
        {!completed && <>
          <div className="roll-actions">
            <Button aria-pressed={pencil} onClick={() => setPencil(value => !value)}>Pencil mode</Button>
            <Button onClick={() => place(0)}>Erase</Button>
          </div>
          <PuzzleKeypad label="Place a digit">
            {Array.from({ length: puzzle.position.size }, (_, index) => index + 1).map(digit => <button key={digit}
              className="key" type="button" onClick={() => place(digit)}>{digit}</button>)}
          </PuzzleKeypad>
        </>}
        <div className="roll-actions">
          <Button onClick={() => history('undo')} disabled={!game.past.length}>Undo</Button>
          <Button onClick={() => history('redo')} disabled={!game.future.length}>Redo</Button>
          {!completed && <Button onClick={() => roomStore.update(game.id, current => setGamePaused(current, true))}>Pause</Button>}
        </div>
        {!completed && <div className="roll-actions">
          <Button disabled={busy} onClick={() => void analyze('candidates')}>Generate candidates</Button>
          <Button disabled={busy} onClick={() => void analyze('hints')}>Hint</Button>
        </div>}
      </>}
      <Button onClick={onShare}>Share puzzle</Button>
      {message && <p role="status">{message}</p>}
      {hintText && !paused && <section aria-live="polite">
        <h2>{hintText.title}</h2><p>{hintText.text}</p>
        <Button onClick={applyHint}>Apply hint</Button>
      </section>}
      <details><summary>Rules</summary><ul>{rollRuleDescriptions.map(rule => <li key={rule}>{rule}</li>)}</ul></details>
    </aside>
  </section>
}
