import type { AlgebraicDefinition } from '../algebraic-game.ts'
import type { AuthoredMark } from '../authored-artwork.ts'
import type { CollectionReference } from '../collection-reference.ts'
import type { Position } from '../game.ts'
import type { SizedGrid } from '../grid.ts'
import type { ImportedCellColors } from '../imported-colors.ts'
import type { SizedRuleGame } from '../sized-rule-game.ts'
import type { FogDefinition } from '../fog.ts'
import type { VariantGame } from '../variants.ts'
import type { FutoshikiEntry } from '../../futoshiki/catalog.ts'
import type { CalcudokuEntry } from '../../calcudoku/catalog.ts'
import type { TwoWrongGivens } from '../two-wrong-givens.ts'

export type ImportResult = {
  givens: string
  roll?: { code: string }
  deconstruction?: { code: string }
  futoshiki?: FutoshikiEntry
  calcudoku?: CalcudokuEntry
  variant?: Pick<VariantGame, 'id' | 'puzzle' | 'fog' | 'author'>
  grid?: SizedGrid
  sizedRules?: SizedRuleGame['rules']
  sizedFog?: FogDefinition
  sizedAuthor?: string
  authoredSolution?: string
  authoredSolutionOnly?: true
  requiresUniqueSolution?: true
  algebraic?: AlgebraicDefinition
  title?: string
  sharedPuzzleId?: string
  collection?: CollectionReference
  progress?: Pick<Position, 'entries' | 'center' | 'corner'> & Partial<Pick<Position,
    'shades' | 'doublerMarks' | 'importedCellColors' | 'importedCandidateColors' | 'importedDrawings' | 'regionEdges' | 'boxOrigins' | 'emptyCells'>>
  givenCellColors?: ImportedCellColors
  authoredArtwork?: readonly AuthoredMark[]
  twoWrongGivens?: TwoWrongGivens
  whispersGuide?: true
}

type ReadResult = ImportResult | Promise<ImportResult> | undefined

export type PuzzleImporter = {
  format: string
  links?: {
    domains: readonly string[]
    absoluteOnly?: readonly string[]
    read: (url: URL) => ReadResult
  }
  readText?: (text: string) => ReadResult
  // Legacy formats without a distinct marker get a chance after specific readers.
  readUnmarkedText?: (text: string) => ReadResult
}
