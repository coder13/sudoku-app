import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { fillEntries, makeGame } from '../../src/sudoku/game'
import { SIX_BOXLESS_GRID, NINE_BOXLESS_GRID } from '../../src/sudoku/grid'
import { PreviewRouter } from '../support/frames'
import { solved } from '../support/fixtures'
import { seedRoom } from '../support/story-room'

const sixBoxless = fillEntries({
  ...makeGame('coach-boxless-six', 'Imported 6 × 6 Boxless puzzle', '0'.repeat(36), 'imported', 1),
  grid: SIX_BOXLESS_GRID,
}, '123456234561345612456123561234612345')
const nineBoxless = {
  ...solved,
  id: 'coach-boxless-nine',
  title: 'Imported 9 × 9 Boxless puzzle',
  grid: NINE_BOXLESS_GRID,
}

const meta = {
  title: 'Medium/Puzzles/Puzzle history',
  tags: ['!autodocs'],
  parameters: { layout: 'fullscreen' },
} satisfies Meta
export default meta
type Story = StoryObj<typeof meta>

export const BoxlessSix: Story = {
  render: () => <div className="story-app"><PreviewRouter shell path="/puzzles/solved?variant=boxless-six" /></div>,
  beforeEach: () => { seedRoom([sixBoxless, nineBoxless], sixBoxless.id) },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('combobox', { name: 'Variant' })).toHaveValue('boxless-six')
    await expect(await canvas.findByRole('link', { name: /Imported 6 × 6 Boxless puzzle/ })).toBeVisible()
    await expect(canvas.queryByRole('link', { name: /Imported 9 × 9 Boxless puzzle/ })).toBeNull()
  },
}

export const BoxlessNine: Story = {
  render: () => <div className="story-app"><PreviewRouter shell path="/puzzles/solved?variant=boxless-nine" /></div>,
  beforeEach: () => { seedRoom([sixBoxless, nineBoxless], nineBoxless.id) },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('combobox', { name: 'Variant' })).toHaveValue('boxless-nine')
    await expect(await canvas.findByRole('link', { name: /Imported 9 × 9 Boxless puzzle/ })).toBeVisible()
    await expect(canvas.queryByRole('link', { name: /Imported 6 × 6 Boxless puzzle/ })).toBeNull()
  },
}
