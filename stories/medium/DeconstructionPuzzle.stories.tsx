import { useEffect, useSyncExternalStore } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { DeconstructionPlay, DeconstructionPuzzlePreview } from '../../src/components/DeconstructionPuzzle'
import { makeGame, type Game } from '../../src/sudoku/game'
import { readDeconstructionCode } from '../../src/sudoku/deconstruction'
import { roomStore, seedRoom } from '../support/story-room'
import source from '../../tests/fixtures/sudokupad-deconstruction.scl?raw'

const code = source.trim()
const puzzle = readDeconstructionCode(code)
const baseGame = makeGame('deconstruction-story', puzzle.title, puzzle.givens, 'imported', 0, undefined, undefined, { code })
const entries = `1${'0'.repeat(120)}`
const game = { ...baseGame, deconstruction: { code }, position: { ...baseGame.position, entries, boxOrigins: [0, 3, 6], emptyCells: [9] } }

function InteractiveDeconstruction() {
  useEffect(() => { seedRoom([game], game.id) }, [])
  const room = useSyncExternalStore(roomStore.subscribe, roomStore.getSnapshot, roomStore.getServerSnapshot)
  const current = room.games.find(item => item.id === game.id) ?? game
  return <DeconstructionPlay game={current as Game & { deconstruction: { code: string } }} modalOpen={false}
    onResumeLaunch={() => {}} onShare={() => {}} />
}

const meta = {
  title: 'Medium/Puzzles/Deconstruction Sudoku',
  component: DeconstructionPuzzlePreview,
  args: { code },
  parameters: { docs: { description: { component: 'Use the read-only preview for import and shared-link summaries. DeconstructionPlay owns box selection, outside-cell marks, digit entry, history, and its responsive play controls.' } } },
} satisfies Meta<typeof DeconstructionPuzzlePreview>
export default meta

type Story = StoryObj<typeof meta>

export const ImportedPuzzle: Story = {}
export const InteractivePlay: Story = { render: () => <InteractiveDeconstruction /> }
export const NarrowPlay: Story = {
  render: () => <div style={{ inlineSize: 'min(100%, 24rem)' }}><InteractiveDeconstruction /></div>,
}
