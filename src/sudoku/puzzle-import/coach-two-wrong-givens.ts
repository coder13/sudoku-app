import { record, sourceHash } from './shared.ts'
import type { ImportResult } from './types.ts'

const sourceFingerprint = '5f8f08a955dae7177d52e609846910fa3fb5c2753967371721b7802bf10d1fe2'
const publishedSolution = '426159738185732946739864251214387695398645127657291384963518472842976513571423869'
const sourceGivens = '006500030000030040700000210014000005000600000657200080903018070000070500001003009'

/** Read the reviewed False Alibi export, whose clues are authored text rather than normal givens. */
export async function readCoachTwoWrongGivens(code: string, data: Record<string, unknown>): Promise<ImportResult | undefined> {
  if (await sourceHash(code, data) !== sourceFingerprint) return
  const constraints = data.givenConstraints
  if (data.gridSize !== 9 || data.givenDigits !== undefined || !Array.isArray(constraints) || constraints.length !== 1 ||
    !record(constraints[0]) || constraints[0].type !== 'cosmeticText' || !Array.isArray(constraints[0].segments) ||
    !record(constraints[0].settings) || constraints[0].settings.colour !== '#b5b5b5') {
    throw new Error('The Sudoku Coach two-suspect clues do not match the reviewed source.')
  }

  const givens = Array(81).fill('0')
  for (const segment of constraints[0].segments) {
    if (!record(segment) || !Array.isArray(segment.cells) || segment.cells.length !== 1 ||
      !Array.isArray(segment.cells[0]) || segment.cells[0].length !== 2 || !record(segment.parameters) ||
      Object.keys(segment.parameters).some(key => key !== 'text') || !/^[1-9]$/.test(String(segment.parameters.text))) {
      throw new Error('The Sudoku Coach two-suspect clues are incomplete.')
    }
    const [column, row] = segment.cells[0]
    if (typeof column !== 'number' || typeof row !== 'number' || !Number.isInteger(column - .5) ||
      !Number.isInteger(row - .5) || column < .5 || column > 8.5 || row < .5 || row > 8.5) {
      throw new Error('The Sudoku Coach two-suspect clues have invalid cell positions.')
    }
    const cell = (row - .5) * 9 + column - .5
    if (givens[cell] !== '0') throw new Error('The Sudoku Coach two-suspect clues repeat a cell.')
    givens[cell] = segment.parameters.text as string
  }
  const authoredGivens = givens.join('')
  if (authoredGivens !== sourceGivens) throw new Error('The Sudoku Coach two-suspect clues do not match the reviewed source.')
  return {
    givens: '0'.repeat(81),
    title: 'False Alibi 2: Two suspects',
    twoWrongGivens: { authoredGivens },
    authoredSolution: publishedSolution,
    authoredSolutionOnly: true,
  }
}
