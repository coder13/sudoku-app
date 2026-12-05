import { Button, IconButton } from './Button'
import { useCallback, useEffect, useId, useMemo, useState, useSyncExternalStore } from 'react'
import { ChevronDown, ChevronRight, LoaderCircle, X } from 'lucide-react'
import type { TechniqueCatalog } from '../sudoku/engine'
import { completeCandidateMasks, hintEliminations, isSolved, valuesOf, type Game } from '../sudoku/game'
import { SIZED_RULE_TECHNIQUES } from '../sudoku/sized-rule-play'
import { MINI_TECHNIQUES } from '../sudoku/mini-play'
import { ALGEBRAIC_CAGE_TECHNIQUE } from '../sudoku/algebraic-play'
import { MINI_NAME, sizedGridName } from '../sudoku/new-puzzle'
import { HINT_CANDIDATES_ERROR, HINT_ERROR, techniqueLabel } from '../sudoku/hints'
import { addAnalysisAssistance } from '../sudoku/player-rating'
import { roomStore } from '../sudoku/storage'
import { analysisGroupsForCatalog, finderTechniqueOrder, filterAnalysisGroups, TECHNIQUE_FINDER_TITLE, type AnalysisCount, type AnalysisGroup } from '../sudoku/puzzle-analysis'
import { readTechniqueReport, retainTechniqueReport, retryTechniqueReport, startSizedTechniqueReport, startTechniqueReport, subscribeTechniqueReport, techniqueScanKey } from '../sudoku/technique-scan'
import { puzzleTechniqueCatalog, variantHintProblem } from '../sudoku/puzzle-help'
import { variantPosition } from '../sudoku/variant-play'
import { Modal } from './Modal'
import { HIDE_ZERO_TECHNIQUES_KEY } from '../sudoku/preferences'
import { notifySettingsEdit } from '../sudoku/settings-events'
import { usePanelActivity } from './PanelActivity'
import { usePlayPreference } from './usePlayPreference'

const skipScan = () => () => {}

function useHideZeroTechniques() {
  const [hideZero, setHideZero] = useState(true)
  useEffect(() => {
    function refresh(event?: StorageEvent) {
      if (event && (event.storageArea !== localStorage || (event.key !== null && event.key !== HIDE_ZERO_TECHNIQUES_KEY))) return
      try { setHideZero(localStorage.getItem(HIDE_ZERO_TECHNIQUES_KEY) !== 'false') }
      catch { /* The filter still works when storage is unavailable. */ }
    }
    refresh()
    window.addEventListener('storage', refresh)
    return () => window.removeEventListener('storage', refresh)
  }, [])

  function changeHideZero(checked: boolean) {
    setHideZero(checked)
    try { localStorage.setItem(HIDE_ZERO_TECHNIQUES_KEY, String(checked)); notifySettingsEdit() }
    catch { /* Keep the preference for this session. */ }
  }
  return [hideZero, changeHideZero] as const
}

type ScanResults = Readonly<Record<string, AnalysisCount>>
function useVisibleTechniqueReport(key: string, activeOverride?: boolean) {
  const activity = usePanelActivity()
  const active = activeOverride ?? activity === 'active'
  const subscribe = useCallback((notify: () => void) => subscribeTechniqueReport(key, notify), [key])
  const snapshot = () => readTechniqueReport(key)
  const report = useSyncExternalStore(active ? subscribe : skipScan, snapshot, snapshot)
  return { active, report }
}

function AnalysisTable({
  groups, results, solved, onSelectTechnique, unit = 'Candidates', label = techniqueLabel,
}: {
  groups: readonly AnalysisGroup[]; results: ScanResults; solved: boolean
  onSelectTechnique?: (technique: string) => void; unit?: string; label?: (technique: string) => string
}) {
  const tableId = useId()
  const [expandedGroups, setExpandedGroups] = usePlayPreference('expandedTechniqueGroups')

  function toggleGroup(title: string) {
    setExpandedGroups(current => {
      const expanded = current ?? (groups[0] ? [groups[0].title] : [])
      return expanded.includes(title) ? expanded.filter(group => group !== title) : [...expanded, title]
    })
  }

  return (
    <table className="analysis-table" aria-label={`Available ${unit.toLowerCase()} by technique`}>
      <thead>
        <tr><th scope="col">Technique</th><th scope="col">{unit}</th></tr>
      </thead>
      {groups.map((group, index) => {
        const accordionEnabled = groups.length > 1
        const expanded = !accordionEnabled || (expandedGroups?.includes(group.title) ?? (index === 0))
        const contentId = `${tableId}-group-${index}`
        const controlIds = group.techniques.map((_, rowIndex) => `${contentId}-row-${rowIndex}`).join(' ')
        return <tbody key={group.title}>
          <tr className="analysis-section-row">
            <th scope="rowgroup" colSpan={2}>
              {accordionEnabled
                ? <Button variant="quiet" className="analysis-section-toggle"
                    aria-expanded={expanded} aria-controls={controlIds}
                    onClick={() => toggleGroup(group.title)}>
                    <span>{group.title}</span>
                    {expanded ? <ChevronDown size={16} aria-hidden="true" /> : <ChevronRight size={16} aria-hidden="true" />}
                  </Button>
                : group.title}
            </th>
          </tr>
          {group.techniques.map((technique, rowIndex) => {
            const result = results[technique]
            const count = solved ? 0 : result && 'count' in result ? result.count : null
            return (
              <tr key={technique} id={`${contentId}-row-${rowIndex}`} hidden={!expanded} className="analysis-data-row">
                <th scope="row">
                  {onSelectTechnique && !solved
                    ? <button type="button" className="analysis-technique-link"
                        onClick={() => onSelectTechnique(technique)}
                        disabled={count === 0 || Boolean(result && 'error' in result)}>
                        {label(technique)}
                      </button>
                    : label(technique)}
                </th>
                <td className={count === 0 ? 'analysis-zero' : undefined}>
                  {count !== null ? count
                    : result && 'error' in result
                      ? <span className="analysis-failed" title={result.error} aria-label={`${label(technique)} scan failed`}>Unavailable</span>
                      : <span className="analysis-pending" aria-label={`Scanning ${label(technique)}`}>
                          <LoaderCircle size="1em" className="loading-spinner" aria-hidden="true" />
                        </span>}
                </td>
              </tr>
            )
          })}
        </tbody>
      })}
    </table>
  )
}

type ContentsProps = { game: Game; active?: boolean; onSelectTechnique?: (technique: string) => void }
const algebraicTechniques = [...MINI_TECHNIQUES, ALGEBRAIC_CAGE_TECHNIQUE]

/** The play surface owns this report for as long as the Techniques tool is enabled. */
export function usePuzzleTechniqueReport(game: Game, enabled: boolean, solved = enabled && isSolved(game)) {
  const { grid, sized, algebraic } = game
  const variant = Boolean(game.variant)
  const needsCatalog = enabled && !grid
  const values = useMemo(() => enabled ? valuesOf(game) : '', [enabled, game.givens, game.variant, game.position.entries])
  const eliminations = useMemo(() => enabled
    ? hintEliminations(values, completeCandidateMasks(game), game.position.eliminations, grid?.size) : undefined,
    [enabled, values, grid?.size, game.position.center, game.position.corner, game.position.eliminations])
  const position = useMemo(() => enabled && game.variant ? variantPosition(game.variant, game.position) : undefined,
    [enabled, game.variant, game.position.entries, game.position.eliminations, game.position.shades, game.position.doublerMarks])
  const positionProblem = useMemo(() => position && variantHintProblem(game, values, eliminations),
    [position, values, eliminations])
  const [metadata, setMetadata] = useState<{ variant: boolean; catalog?: TechniqueCatalog; error?: string }>()
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    if (!needsCatalog) return
    let current = true
    void puzzleTechniqueCatalog(variant).then(catalog => {
      if (current) setMetadata({ variant, catalog })
    }, (reason: unknown) => {
      if (current) setMetadata({ variant, error: reason instanceof Error ? reason.message : 'Could not load techniques.' })
    })
    return () => { current = false }
  }, [needsCatalog, variant, retry])
  const catalog = metadata?.variant === variant ? metadata.catalog : undefined
  const catalogError = metadata?.variant === variant ? metadata.error : undefined
  const techniqueOrder = useMemo(() => catalog ? finderTechniqueOrder(catalog) : undefined, [catalog])
  const techniques = sized ? SIZED_RULE_TECHNIQUES : algebraic ? algebraicTechniques : MINI_TECHNIQUES
  const definition = useMemo(() => enabled && grid ? JSON.stringify([grid, sized, algebraic]) : undefined, [enabled, grid, sized, algebraic])
  const key = useMemo(() => definition ? `sized:${definition}:${values}:${eliminations?.join(',') ?? ''}`
    : techniqueScanKey(values, eliminations, position?.puzzle, undefined, techniqueOrder, position?.shades, position?.doublerMarks),
    [definition, values, eliminations, position, techniqueOrder])
  useEffect(() => {
    if (!enabled || solved || positionProblem) return
    if (grid) return retainTechniqueReport(key, () => startSizedTechniqueReport(key, { grid, sized, algebraic, values, eliminations, techniques }))
    if (techniqueOrder) return retainTechniqueReport(key, () => startTechniqueReport(key, values, eliminations, position, techniqueOrder))
  }, [enabled, solved, positionProblem, grid, sized, algebraic, key, values, eliminations, techniques, position, techniqueOrder])

  return { snapshotKey: key, solved, values, techniques, techniqueOrder, positionProblem, catalog, catalogError,
    retryCatalog: () => setRetry(value => value + 1) }
}

type TechniqueReportModel = ReturnType<typeof usePuzzleTechniqueReport>

function renderTechniqueReport(props: ContentsProps, model: TechniqueReportModel) {
  return props.game.grid ? <SizedAnalysis {...props} {...model} /> : <StandardAnalysis {...props} {...model} />
}

function StandaloneAnalysis(props: ContentsProps) {
  return renderTechniqueReport(props, usePuzzleTechniqueReport(props.game, true))
}

export function PuzzleAnalysisContents(props: ContentsProps & { model?: TechniqueReportModel }) {
  return props.model ? renderTechniqueReport(props, props.model) : <StandaloneAnalysis {...props} />
}

type ReportViewProps = ContentsProps & { snapshotKey: string; solved: boolean }

function SizedAnalysis({ game, active, snapshotKey, solved, techniques, onSelectTechnique }: ReportViewProps & { techniques: readonly string[] }) {
  const { sized, algebraic, grid } = game
  const { report: { results, failed } } = useVisibleTechniqueReport(snapshotKey, active)
  const [hideZero, setHideZero] = useHideZeroTechniques()
  const categories = sized || algebraic ? analysisGroupsForCatalog(techniques)
    : [{ title: grid ? sizedGridName(grid) : MINI_NAME, techniques: [...techniques] }]
  const groups = filterAnalysisGroups(categories, results, hideZero, solved)
  return <div className="puzzle-analysis-content">
    {failed ? <p role="alert" className="analysis-error">Check the placed digits and candidates, then try again.</p> : <>
      <label className="analysis-zero-filter">
        <input type="checkbox" checked={hideZero} onChange={event => setHideZero(event.target.checked)} />
        Hide techniques with 0 candidates
      </label>
      {groups.length ? <AnalysisTable groups={groups} results={results} solved={solved} onSelectTechnique={onSelectTechnique} />
        : <p className="analysis-empty" role="status">No techniques with candidates.</p>}
    </>}
  </div>
}

function StandardAnalysis({ game, active: activeOverride, onSelectTechnique, snapshotKey, solved, values, techniqueOrder,
  positionProblem, catalog, catalogError, retryCatalog }: ReportViewProps & {
  values: string; techniqueOrder?: readonly string[]; positionProblem?: ReturnType<typeof variantHintProblem>
  catalog?: TechniqueCatalog; catalogError?: string; retryCatalog: () => void
}) {
  const { active, report: { results } } = useVisibleTechniqueReport(snapshotKey, activeOverride)
  const [hideZero, changeHideZero] = useHideZeroTechniques()
  const groups = useMemo(() => analysisGroupsForCatalog(catalog?.techniques.map(({ id }) => id) ?? []), [catalog])
  const completed = Object.keys(results).length
  const total = groups.reduce((count, group) => count + group.techniques.length, 0)
  const visibleGroups = filterAnalysisGroups(groups, results, hideZero, solved)
  const hasResults = completed > 0

  useEffect(() => {
    if (!active || solved || !catalog || !hasResults) return
    roomStore.update(game.id, (latest) => {
      if (latest.source === 'draft' || isSolved(latest)) return latest
      const latestValues = valuesOf(latest)
      if (latestValues !== values) return latest
      const masks = hintEliminations(latestValues, completeCandidateMasks(latest), latest.position.eliminations)
      const latestPosition = latest.variant && variantPosition(latest.variant, latest.position)
      if (techniqueScanKey(latestValues, masks, latestPosition?.puzzle, undefined, techniqueOrder, latestPosition?.shades, latestPosition?.doublerMarks) !== snapshotKey) return latest
      const attempt = latest.ratingAttempt
      const ratingAttempt = attempt && addAnalysisAssistance(attempt)
      return latest.analysisUsed && ratingAttempt === attempt ? latest
        : { ...latest, analysisUsed: true, ratingAttempt }
    })
  }, [active, solved, catalog, hasResults, game.id, values, techniqueOrder, snapshotKey])

  return (
    <div className="puzzle-analysis-content">
      {positionProblem && <div role="alert" className="analysis-error">
        <p>{(positionProblem === 'invalid-eliminations' ? HINT_CANDIDATES_ERROR : HINT_ERROR).text}</p>
      </div>}
      {catalogError && <div role="alert" className="analysis-error">
        <p>{catalogError}</p>
        <Button onClick={retryCatalog}>Try again</Button>
      </div>}
      {catalog && !positionProblem && <>
        <label className="analysis-zero-filter">
          <input type="checkbox" checked={hideZero} onChange={(event) => changeHideZero(event.target.checked)} />
          Hide techniques with 0 candidates
        </label>
        {visibleGroups.length
          ? <AnalysisTable groups={visibleGroups} results={results} solved={solved} onSelectTechnique={onSelectTechnique} />
          : <p className="analysis-empty" role="status">No techniques with candidates.</p>}
        {!solved && completed === total && Object.values(results).some((result) => 'error' in result) &&
          <Button onClick={() => retryTechniqueReport(snapshotKey)}>Retry failed scans</Button>}
      </>}
    </div>
  )
}

export function PuzzleAnalysisCard({ game, close, onSelectTechnique }: {
  game: Game; close: () => void; onSelectTechnique?: (technique: string) => void
}) {
  return (
    <section className="surface puzzle-analysis-card" aria-label={TECHNIQUE_FINDER_TITLE}>
      <div className="puzzle-analysis-card-heading">
        <h2>{TECHNIQUE_FINDER_TITLE}</h2>
        <IconButton type="button" variant="quiet" onClick={close} aria-label={`Close ${TECHNIQUE_FINDER_TITLE.toLowerCase()}`}
          title="Close card"><X size={18} /></IconButton>
      </div>
      <div className="puzzle-analysis-card-body">
        <PuzzleAnalysisContents game={game} onSelectTechnique={onSelectTechnique} />
      </div>
    </section>
  )
}

type PlacementAnalysisProps = {
  title: string
  techniques: readonly string[]
  counts: ReadonlyMap<string, number>
  solved: boolean
  unit?: string
  problem?: string
  onSelectTechnique: (technique: string) => void
}

export function PlacementAnalysis({ title, techniques, counts, solved, unit = 'Placements', problem, onSelectTechnique }: PlacementAnalysisProps) {
  const [hideZero, setHideZero] = useHideZeroTechniques()
  const results = Object.fromEntries(techniques.map(technique => [technique, { count: counts.get(technique) ?? 0 }]))
  const groups = filterAnalysisGroups([{ title, techniques: [...techniques] }], results, hideZero, solved)
  return <div className="puzzle-analysis-content">
    {problem ? <p className="analysis-error" role="alert">{problem}</p> : <>
      <label className="analysis-zero-filter">
        <input type="checkbox" checked={hideZero} onChange={event => setHideZero(event.target.checked)} />
        Hide techniques with 0 {unit.toLowerCase()}
      </label>
      {groups.length ? <AnalysisTable groups={groups} results={results} solved={solved} unit={unit}
        label={technique => technique} onSelectTechnique={onSelectTechnique} />
        : <p className="analysis-empty" role="status">No techniques with {unit.toLowerCase()}.</p>}
    </>}
  </div>
}

export function PuzzleAnalysis(props: (ContentsProps | PlacementAnalysisProps) & { close: () => void }) {
  return (
    <Modal title={TECHNIQUE_FINDER_TITLE} onClose={props.close} className="puzzle-analysis-dialog">
      {'game' in props ? <PuzzleAnalysisContents {...props} /> : <PlacementAnalysis {...props} />}
    </Modal>
  )
}
