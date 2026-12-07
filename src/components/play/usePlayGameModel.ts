import { useEffect, useMemo, useState } from 'react'
import { FOG_RULE, fogView, sizedFogView } from '../../sudoku/fog'
import { CLASSIC_GRID } from '../../sudoku/grid'
import { coloredGroupsShadeConflicts, completeCandidateMasks, conflictsOf, valueModifierMarkConflicts, hasUniquenessProof, kurodokoShadeConflicts, puzzleIdentity, valuesOf, type Game } from '../../sudoku/game'
import { VARIANTS, variantRuleSections } from '../../sudoku/variants'
import { sizedRuleSections } from '../../sudoku/sized-rule-game'
import { algebraicRules } from '../../sudoku/algebraic-play'
import { minesweeperConflicts, minesweeperRuleOf, minesweeperShadeCandidates, minesweeperShades } from '../../sudoku/minesweeper'
import type { HintPosition } from '../../sudoku/puzzle-help'
import { runEngine } from '../../sudoku/engine'
import { candidateDigitColorSummaries } from './play-model'
import { kurodokoShadeCandidates, variantPosition } from '../../sudoku/variant-play'

/** Derive the immutable puzzle view consumed by Play tools and panels. */
export function usePlayGameModel(game: Game) {
  const { id, givens, difficulty, score, variant, algebraic, sized, grid, source, uniquenessProof } = game
  const gridSize = (grid ?? CLASSIC_GRID).size
  const fog = useMemo(() => fogView(variant, game.position.entries) ??
    (grid && sized ? sizedFogView(grid, sized, game.position.entries, givens) : undefined),
  [variant, grid, sized, givens, game.position.entries])
  const visibleGivens = fog?.givens ?? givens
  const centerCell = Math.floor(gridSize / 2) * gridSize + Math.floor(gridSize / 2)
  const start = fog && !fog.cells.has(centerCell) ? [...fog.cells].find(cell => visibleGivens[cell] === '0') ?? centerCell
    : visibleGivens[centerCell] === '0' ? centerCell : Math.max(0, visibleGivens.indexOf('0'))
  const values = useMemo(() => valuesOf(game), [givens, game.position.entries, variant])
  const { center, corner, eliminations, shades } = game.position
  const minesweeper = minesweeperRuleOf(sized?.rules)
  const cellShades = useMemo(() => variant ? variantPosition(variant, game.position).shades
    : minesweeper ? minesweeperShades(minesweeper, game.position.shades) : undefined,
  [variant, minesweeper, game.position.entries, game.position.shades, game.position.doublerMarks])
  const coloredGroups = variant?.puzzle.rules?.some(rule => rule.type === 'colored-groups') ?? false
  const shadeCandidateGame = useMemo(() => variant ? {
    ...game,
    position: { ...game.position, entries: coloredGroups ? game.position.entries : '0'.repeat(game.position.entries.length) },
  } : null, [game.id, variant, game.givens, game.position.entries, game.position.shades, game.position.doublerMarks, coloredGroups])
  const [shadeCandidateState, setShadeCandidateState] = useState<{
    puzzle: NonNullable<Game['variant']>['puzzle']; shades: string; entries: string; doublerMarks?: string; masks: number[]
  } | null>(null)
  useEffect(() => {
    let current = true
    if (!shadeCandidateGame?.variant?.puzzle.rules?.some(rule => rule.type === 'kurodoko' || rule.type === 'colored-groups') || !cellShades) {
      setShadeCandidateState(null)
      return () => { current = false }
    }
    void kurodokoShadeCandidates(shadeCandidateGame, runEngine).then(masks => {
      if (current && masks) setShadeCandidateState({ puzzle: shadeCandidateGame.variant!.puzzle,
        shades: cellShades, entries: shadeCandidateGame.position.entries, doublerMarks: shadeCandidateGame.position.doublerMarks, masks })
    }).catch(() => {
      if (current) setShadeCandidateState(null)
    })
    return () => { current = false }
  }, [shadeCandidateGame, cellShades])
  const shadeCandidates = shadeCandidateState && shadeCandidateState.puzzle === variant?.puzzle && shadeCandidateState.shades === cellShades
    && shadeCandidateState.entries === shadeCandidateGame?.position.entries && shadeCandidateState.doublerMarks === shadeCandidateGame?.position.doublerMarks
    ? shadeCandidateState.masks : undefined
  const displayedShadeCandidates = minesweeper
    ? minesweeperShadeCandidates(values, minesweeper, game.position.shades) : shadeCandidates
  const displayedCandidates = useMemo(() => completeCandidateMasks(game), [values, center, corner])
  const candidateDigitColors = useMemo(() => candidateDigitColorSummaries({ values, masks: displayedCandidates,
    colors: game.position.candidateColors, gridSize, visibleCells: fog?.cells }),
  [values, displayedCandidates, game.position.candidateColors, gridSize, fog?.cells])
  const puzzle = fog && 'puzzle' in fog ? fog.puzzle : variant?.puzzle
  const sizedRules = fog && 'sizedRules' in fog ? fog.sizedRules : sized?.rules
  const visibleSized = sized && sizedRules !== sized.rules ? { ...sized, rules: sizedRules ?? [] } : sized
  const hintPosition = useMemo<HintPosition>(() => ({
    gameId: id, givens: visibleGivens, values, puzzle: puzzle ?? variant?.puzzle, grid, algebraic, sized: visibleSized, center, corner, eliminations, shades,
    doublerMarks: game.position.doublerMarks,
  }), [id, visibleGivens, values, puzzle, variant?.puzzle, grid, algebraic, visibleSized, center, corner, eliminations, shades, game.position.doublerMarks])
  const conflicts = useMemo(() => {
    const result = conflictsOf(values, puzzle, grid, sizedRules)
    for (const cell of kurodokoShadeConflicts(values, puzzle, game.position.shades)) result.add(cell)
    for (const cell of coloredGroupsShadeConflicts(values, puzzle, game.position.shades)) result.add(cell)
    if (minesweeper) for (const cell of minesweeperConflicts(values, minesweeper, game.position.shades)) result.add(cell)
    for (const cell of valueModifierMarkConflicts(values, puzzle, game.position.doublerMarks)) result.add(cell)
    return result
  }, [values, puzzle, grid, sizedRules, minesweeper, game.position.shades, game.position.doublerMarks])
  const draft = game.source === 'draft'
  const mixedVariant = !grid && variant?.id === 'mixed'
  const ruleSections = useMemo(() => {
    if (puzzle) return variantRuleSections(puzzle, variant?.fog)
    if (algebraic) return [{ id: 'classic' as const, title: 'Algebraic Cages', descriptions: algebraicRules(algebraic) }]
    if (grid) {
      const sections = sizedRuleSections(grid, sized?.rules ?? [])
      if (fog && 'sizedRules' in fog && sections[0]) sections[0] = { ...sections[0], descriptions: [FOG_RULE, ...sections[0].descriptions] }
      return sections
    }
    return [{ id: 'classic' as const, title: 'Normal Sudoku', descriptions: [VARIANTS.classic.rule] }]
  }, [puzzle, variant?.fog, algebraic, grid, sized?.rules, sizedRules, fog])
  const solutionIdentity = useMemo(() => puzzleIdentity({ givens, variant, algebraic, grid, sized }), [givens, variant, algebraic, grid, sized])
  const verifiedOriginal = useMemo(() => hasUniquenessProof({ givens, variant, grid, source, uniquenessProof }),
    [givens, variant, grid, source, uniquenessProof])

  return {
    id, givens, difficulty, score, variant, algebraic, sized, grid, gridSize, source, uniquenessProof,
    generatedWithAuto: game.generatedWithAuto, nonUnique: game.nonUnique,
    fog, visibleGivens, start, values, center, corner, eliminations, displayedCandidates, candidateDigitColors, cellShades,
    shadeCandidates: displayedShadeCandidates,
    sizedRules,
    puzzle, hintPosition, conflicts, draft, mixedVariant, ruleSections, solutionIdentity, verifiedOriginal,
  }
}
