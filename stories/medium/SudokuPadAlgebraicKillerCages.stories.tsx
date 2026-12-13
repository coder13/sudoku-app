import { useEffect, useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { Board, type BoardContent } from '../../src/components/Board'
import { detectPuzzle } from '../../src/sudoku/puzzle-import'
import dominoEffectCode from '../../tests/fixtures/sudokupad-domino-effect.scl?raw'

const meta = {
  title: 'Medium/Board',
  component: Board,
} satisfies Meta<typeof Board>

export default meta
type Story = StoryObj<typeof meta>

function DominoEffectPreview() {
  const [content, setContent] = useState<BoardContent>()
  useEffect(() => {
    let active = true
    void detectPuzzle(dominoEffectCode.trim()).then(imported => {
      if (active && imported.grid && imported.sizedRules) {
        setContent({
          grid: imported.grid,
          givens: imported.givens,
          values: imported.givens,
          sizedRules: imported.sizedRules,
        })
      }
    })
    return () => { active = false }
  }, [])

  return content ? <div style={{ width: 560, maxWidth: '100%', margin: 'auto' }}><Board content={content} /></div> : null
}

export const SudokuPadAlgebraicKillerCages: Story = {
  args: { content: { givens: '0'.repeat(64), values: '0'.repeat(64) } },
  render: () => <DominoEffectPreview />,
}
