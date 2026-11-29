import { useEffect, useMemo, useState } from 'react'
import { fogView } from '../../sudoku/fog'
import { CLASSIC_GRID } from '../../sudoku/grid'
import { coloredGroupsShadeConflicts, completeCandidateMasks, conflictsOf, hasUniquenessProof, kurodokoShadeConflicts, puzzleIdentity, valuesOf, type Game } from '../../sudoku/game'
import { VARIANTS, variantRuleSections } from '../../sudoku/variants'
import { sizedRuleSections } from '../../sudoku/sized-rule-game'
import { algebraicRules } from '../../sudoku/algebraic-play'
import type { HintPosition } from '../../sudoku/puzzle-help'
import { runEngine } from '../../sudoku/engine'
import { candidateDigitColorSummaries } from './play-model'
import { kurodokoShadeCandidates, variantPosition } from '../../sudoku/variant-play'

/** Derive the immutable puzzle view consumed by Play tools and panels. */
export function usePlayGameModel(game: Game) {
  const { id, givens, difficulty, score, variant, algebraic, sized, grid, source, uniquenessProof } = game
  const gridSize = (grid ?? CLASSIC_GRID).size
  const fog = useMemo(() => fogView(variant, game.position.entries), [variant, game.position.entries])
  const visibleGivens = fog?.puzzle.givens ?? givens
  const start = fog && !fog.cells.has(40) ? [...fog.cells].find(cell => visibleGivens[cell] === '0') ?? 40
    : visibleGivens[40] === '0' ? 40 : Math.max(0, visibleGivens.indexOf('0'))
  const values = useMemo(() => valuesOf(game), [givens, game.position.entries, variant])
  const { center, corner, eliminations, shades } = game.position
  const cellShades = useMemo(() => variant ? variantPosition(variant, game.position).shades : undefined,
    [variant, game.position.entries, game.position.shades])
  const coloredGroups = variant?.puzzle.rules?.some(rule => rule.type === 'colored-groups') ?? false
  const shadeCandidateGame = useMemo(() => variant ? {
    ...game,
    position: { ...game.position, entries: coloredGroups ? game.position.entries : '0'.repeat(game.position.entries.length) },
  } : null, [game.id, variant, game.givens, game.position.entries, game.position.shades, coloredGroups])
  const [shadeCandidateState, setShadeCandidateState] = useState<{
    puzzle: NonNullable<Game['variant']>['puzzle']; shades: string; entries: string; masks: number[]
  } | null>(null)
  useEffect(() => {
    let current = true
    if (!shadeCandidateGame?.variant?.puzzle.rules?.some(rule => rule.type === 'kurodoko' || rule.type === 'colored-groups') || !cellShades) {
      setShadeCandidateState(null)
      return () => { current = false }
    }
    void kurodokoShadeCandidates(shadeCandidateGame, runEngine).then(masks => {
      if (current && masks) setShadeCandidateState({ puzzle: shadeCandidateGame.variant!.puzzle,
        shades: cellShades, entries: shadeCandidateGame.position.entries, masks })
    }).catch(() => {
      if (current) setShadeCandidateState(null)
    })
    return () => { current = false }
  }, [shadeCandidateGame, cellShades])
  const shadeCandidates = shadeCandidateState && shadeCandidateState.puzzle === variant?.puzzle && shadeCandidateState.shades === cellShades
    && shadeCandidateState.entries === shadeCandidateGame?.position.entries
    ? shadeCandidateState.masks : undefined
  const displayedCandidates = useMemo(() => completeCandidateMasks(game), [values, center, corner])
  const candidateDigitColors = useMemo(() => candidateDigitColorSummaries({ values, masks: displayedCandidates,
    colors: game.position.candidateColors, gridSize, visibleCells: fog?.cells }),
  [values, displayedCandidates, game.position.candidateColors, gridSize, fog?.cells])
  const puzzle = fog?.puzzle ?? variant?.puzzle
  const hintPosition = useMemo<HintPosition>(() => ({
    gameId: id, givens, values, puzzle: variant?.puzzle, grid, algebraic, sized, center, corner, eliminations, shades,
  }), [id, givens, values, variant?.puzzle, grid, algebraic, sized, center, corner, eliminations, shades])
  const conflicts = useMemo(() => {
    const result = conflictsOf(values, puzzle, grid, sized?.rules)
    for (const cell of kurodokoShadeConflicts(values, puzzle, game.position.shades)) result.add(cell)
    for (const cell of coloredGroupsShadeConflicts(values, puzzle, game.position.shades)) result.add(cell)
    return result
  }, [values, puzzle, grid, sized, game.position.shades])
  const draft = game.source === 'draft'
  const mixedVariant = !grid && variant?.id === 'mixed'
  const ruleSections = useMemo(() => {
    if (puzzle) return variantRuleSections(puzzle, variant?.fog)
    if (algebraic) return [{ id: 'classic' as const, title: 'Algebraic Cages', descriptions: algebraicRules(algebraic) }]
    if (grid) return sizedRuleSections(grid, sized?.rules ?? [])
    return [{ id: 'classic' as const, title: 'Normal Sudoku', descriptions: [VARIANTS.classic.rule] }]
  }, [puzzle, variant?.fog, algebraic, grid, sized])
  const solutionIdentity = useMemo(() => puzzleIdentity({ givens, variant, algebraic, grid, sized }), [givens, variant, algebraic, grid, sized])
  const verifiedOriginal = useMemo(() => hasUniquenessProof({ givens, variant, grid, source, uniquenessProof }),
    [givens, variant, grid, source, uniquenessProof])

  return {
    id, givens, difficulty, score, variant, algebraic, sized, grid, gridSize, source, uniquenessProof,
    generatedWithAuto: game.generatedWithAuto, nonUnique: game.nonUnique,
    fog, visibleGivens, start, values, center, corner, eliminations, displayedCandidates, candidateDigitColors, cellShades, shadeCandidates,
    puzzle, hintPosition, conflicts, draft, mixedVariant, ruleSections, solutionIdentity, verifiedOriginal,
  }
}
