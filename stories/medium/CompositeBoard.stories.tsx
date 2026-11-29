import { useEffect, useState, type KeyboardEvent } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { CompositeBoard } from '../../src/components/CompositeBoard'
import { Button } from '../../src/components/Button'
import { PuzzleKeypad } from '../../src/components/PuzzleKeypad'
import { RollPuzzlePreview } from '../../src/components/RollPuzzle'
import { positionDigit } from '../../src/sudoku/digit-symbols'
import { runEngine, type CompositeLayout } from '../../src/sudoku/engine'
import { readRollCode, ROLL_GRID_NAMES } from '../../src/sudoku/roll-import'
import source from '../../tests/fixtures/sudokupad-roll.scl?raw'

const puzzle = readRollCode(source.trim())

function keyDigit(key: string, size: number) {
  const digit = positionDigit(key)
  return digit > 0 && digit <= size ? digit : null
}

function RollExample() {
  const [layout, setLayout] = useState<CompositeLayout>()
  const [active, setActive] = useState(0)
  const [digits, setDigits] = useState(puzzle.position.digits)
  const [candidates, setCandidates] = useState<readonly number[]>()
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    void runEngine({ type: 'composite', operation: 'layout', position: puzzle.position }, { signal: controller.signal })
      .then(setLayout, () => { if (!controller.signal.aborted) setError('The grid could not be loaded.') })
    return () => controller.abort()
  }, [])

  function place(digit: number) {
    if (puzzle.position.digits[active]) return
    setDigits(current => current.map((value, cell) => cell === active ? digit : value))
  }

  function keyboard(event: KeyboardEvent<HTMLDivElement>) {
    const digit = keyDigit(event.key, puzzle.position.size)
    if (digit === null && event.key !== 'Backspace' && event.key !== 'Delete') return
    event.preventDefault()
    place(digit ?? 0)
  }

  async function showCandidates() {
    const masks = await runEngine({ type: 'composite', operation: 'candidates',
      position: { ...puzzle.position, digits } })
    setCandidates(masks ?? undefined)
  }

  if (error) return <p role="alert">{error}</p>
  if (!layout) return <p role="status">Loading grid…</p>
  return <>
    <CompositeBoard layout={layout} givens={puzzle.position.digits} digits={digits} gridNames={ROLL_GRID_NAMES}
      candidates={candidates} active={active} onCell={setActive} onKeyDown={keyboard} label="Roll Sudoku grid" />
    <div style={{ inlineSize: 'min(100%, 13rem)', marginBlock: '1rem' }}>
      <PuzzleKeypad label="Place a digit">
        {Array.from({ length: puzzle.position.size }, (_, index) => index + 1).map(digit => <button key={digit} className="key" type="button"
          onClick={() => place(digit)}>{digit}</button>)}
      </PuzzleKeypad>
    </div>
    <Button variant="quiet" onClick={() => void showCandidates()}>Generate candidates</Button>
  </>
}

const meta = { title: 'Medium/Grid/Overlapping Sudoku grids', component: RollExample } satisfies Meta<typeof RollExample>
export default meta
type Story = StoryObj<typeof meta>

export const RollSudoku: Story = { args: {} }
export const RollSudokuNarrow: Story = {
  render: () => <div style={{ inlineSize: 'min(100%, 22rem)' }}><RollExample /></div>,
}
export const ImportedRollSudoku: Story = { render: () => <RollPuzzlePreview code={source.trim()} /> }
