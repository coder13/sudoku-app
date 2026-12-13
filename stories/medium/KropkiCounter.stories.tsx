import { useEffect, useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { Board } from '../../src/components/Board'
import { detectPuzzle } from '../../src/sudoku/puzzle-import.ts'
import source from '../../tests/fixtures/sudokupad-kropki-counter.json'

const meta = {
  title: 'Board/Variant Clues/Kropki Counter',
  component: Board,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof Board>

export default meta
type Story = StoryObj<typeof meta>

function KropkiCounterExample() {
  const [puzzle, setPuzzle] = useState<Awaited<ReturnType<typeof detectPuzzle>>>()
  useEffect(() => {
    void detectPuzzle(source.code).then(setPuzzle)
  }, [])
  if (!puzzle?.variant || !puzzle.authoredSolution) return <p>Loading the Kropki Counter puzzle…</p>
  return <div>
    <p>Large squares count hidden white dots in their region. Circles count all black dots in their region.</p>
    <Board
      content={{ givens: puzzle.givens, values: puzzle.authoredSolution, variantPuzzle: puzzle.variant.puzzle }}
      appearance={{ showGuides: true }}
      interaction={{ selected: [76] }}
    />
  </div>
}

export const PublishedPuzzle: Story = {
  args: { content: { givens: '0'.repeat(81), values: '0'.repeat(81) } },
  render: () => <KropkiCounterExample />,
}
