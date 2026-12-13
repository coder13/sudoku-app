import lzString from 'lz-string'
import type { SizedConstraintAlternativesRule, SizedConstraintRule, VariantRule } from '../engine.ts'
import { countingCirclesRule } from '../counting-circles.ts'
import { isFogDefinition, type FogDefinition } from '../fog.ts'
import { CLASSIC_GRID, gridCellsShareEdgeOrCorner, gridRegionIndex, isJigsawGrid, isJigsawSize, MINI_GRID, rectangularGridFromRegions, regionsFromMembership, type SizedGrid } from '../grid.ts'
import { closedRegionSumCells } from '../region-sum.ts'
import { isSizedRuleList } from '../sized-rule-game.ts'
import { MAX_DECODED_LENGTH, hasData, hasMiniBoxes, jigsawLayoutError, makeImportedPuzzle, parseJSON, readRegions, record, standardRegion } from './shared.ts'
import { cloneCellColor, coloredCloneShapes, hasColoredCloneRuleset } from './f-puzzles-clone.ts'
import type { ImportResult, PuzzleImporter } from './types.ts'
import { fetchPublishedExport } from './published-link.ts'

export const FP_CODE = /^fpuz(?:zles)?/i
const FPUZZLES_BASE_FIELDS = ['size', 'grid', 'title', 'author', 'ruleset', 'solution', 'successMessage', 'fogofwar', 'foglight', 'cage']
const FPUZZLES_FIELDS = new Set([...FPUZZLES_BASE_FIELDS, 'killercage', 'clone', 'diagonal+', 'diagonal-', 'odd', 'even',
  'antiknight', 'antiking', 'disjointgroups', 'nonconsecutive', 'difference', 'ratio'])
const FPUZZLES_MINI_FIELDS = new Set([...FPUZZLES_FIELDS, 'thermometer', 'arrow', 'quadruple', 'xv', 'line'])
const FPUZZLES_NINE_FIELDS = new Set([...FPUZZLES_FIELDS, 'antiknight', 'antiking', 'disjointgroups', 'nonconsecutive',
  'thermometer', 'arrow', 'palindrome', 'quadruple', 'circle', 'littlekillersum', 'sandwichsum', 'text', 'cage', 'disabledlogic',
  'line', 'minimum', 'maximum', 'xv', 'negative', 'betweenline'])
const FPUZZLES_NINE_KROPKI_COUNTER_FIELDS = new Set([...FPUZZLES_NINE_FIELDS, 'rectangle'])
const FPUZZLES_SIX_FIELDS = new Set([...FPUZZLES_FIELDS, 'arrow', 'thermometer', 'palindrome', 'line', 'text'])
const FPUZZLES_SIX_NO_RULESET_FIELDS = new Set([...FPUZZLES_BASE_FIELDS, 'odd', 'even', 'arrow'])
const FPUZZLES_EIGHT_FIELDS = new Set([...FPUZZLES_FIELDS, 'thermometer', 'arrow', 'palindrome', 'littlekillersum', 'circle', 'line', 'extraregion'])
const FPUZZLES_JIGSAW_FIELDS = new Set([...FPUZZLES_BASE_FIELDS, 'diagonal+', 'diagonal-', 'antiknight', 'clone', 'thermometer', 'arrow', 'difference', 'ratio', 'negative', 'xv', 'cage', 'highlightConflicts', 'rectangle', 'odd', 'even', 'quadruple', 'text', 'killercage', 'line', 'circle'])
const PLAIN_RULES = /^\s*(?:(?:normal|standard) (?:classic )?sudoku rules apply[.!]?)?\s*$/i
const FP_JIGSAW_BASE = /^(?:normal|standard) irregular(?: ([34567])\s*[×x]\s*\1)? sudoku rules apply(?:[.:]\s*fill each row, column and region with the digits 1[-–]([34567])\.|[.!])$/i
const FP_JIGSAW_ANTI_KNIGHT_BASE = /^(?:normal|standard) irregular(?: ([34567])\s*[×x]\s*\1)? anti-?knight sudoku rules apply(?:[.:]\s*fill each row, column and region with the digits 1[-–]([34567])\.|[.!])$/i
const FP_FORTRESS_DESCRIPTION = /^Fortress rules apply: Digits in gr[ae]y cells have to be larger than digits in neighboring white cells\.$/i
const FP_JIGSAW_THERMOMETER = /^(?:Digits along a thermometer must strictly increase from the bulb to the end|Thermometers: Digits along a thermometer must increase starting at the bulb|Thermometer rules apply: The digits on a thermometer has to increase moving from the bulb to the tip)\.$/i
const FP_JIGSAW_ARROW = /^Arrow rules apply: The digits on an arrow sum to the value of the digit in the circle of that arrow\.$/i
const FP_JIGSAW_NATURAL_ARROW = /^Digits on an arrow sum to the digit in the circle from which the arrow emerges\.$/i
const FP_JIGSAW_BOTH_DIAGONALS = /^On the main diagonals digits do not repeat\.$/i
const FP_JIGSAW_QUADRUPLE = /^Quadruple:\s*each of the numbers in the white circles must appear at least once in the four surrounding cells\.?$/i
const FP_JIGSAW_INEQUALITY = /^The greater than symbol indicates which cell contains the greater digit\.?$/i
const FP_ANTI_SUM = /^Anti-Sum(?: \((\d{1,2})\))?: Digits in orthogonally (?:adjacent|connected) cells may not sum to (\d{1,2})\.$/i
const FP_JIGSAW_NO_SUM = /^No(\d{1,2})\s*[-:]\s*Orthogonally connected cells may not sum to (\d{1,2})\.?$/i
const FP_JIGSAW_ANTI_KNIGHT = /^Anti-knight Sudoku rules apply\.$/i
const FP_JIGSAW_DOTS = /^A white dot with a number in it implies the difference between two cells\. A black dot with a number in it implies the ratio relationship between two cells\.$/i
const FP_JIGSAW_SAME_PARITY_DOT = /(?:(?:gray|grey) dots? (?:share|indicate) (?:the )?same parity(?:,\s*they are both odd or they are both even)?|(?:digits|cells) separated by (?:a )?(?:gray|grey) dot (?:share|have) (?:the )?same parity)\.?/i
const FP_JIGSAW_KILLER = /^(?:Killer Cages?\s*[-:]\s*Digits may not repeat and must sum to the given total|Killer cage rules apply:\s*Digits in a cage sum to the number in the cage\.\s*Digits may not repeat in a cage)\.?$/i
const FP_JIGSAW_WHISPERS = /^Whispers?\s*[-:]\s*Adjacent cells must differ by at least (\d+)\.?$/i
const FP_JIGSAW_ODD_CIRCLE = /^Circle\s*[-:]\s*This must be an odd digit\.?$/i
const FP_KROPKI_HEADER = /(?:Classic )?Kropki(?: pair)? rules apply:?|Kropki Dots?(?: Rules?)?:?|(?<!Anti[- ])Kropki:/ig
const FP_KROPKI_WHITE = [
  /A white dot between two cells indicates that their values differ by 1\.?/ig,
  /A white dot between cells indicates cells with consecutive values\.?/ig,
  /digits separated by a white dot are consecutive\.?/ig,
  /cells separated by a white dot must be consecutive\.?/ig,
  /cells connected by a white dot are consecutive\.?/ig,
  /A white dot separates two digits that are consecutive\.?/ig,
  /(?:digits|cells) separated by a white dot contain consecutive digits\.?/ig,
  /(?:digits|cells) separated by a white dot must contain consecutive digits\.?/ig,
  /(?:digits|cells) on either side of a white dot (?:are|must be) consecutive\.?/ig,
  /(?:digits|cells) linked with a white dot are consecutive\.?/ig,
  /(?:digits|cells) sep(?:a|e)rated (?:by|with) a white dot (?:are|must be) consecutive(?: \(difference of 1\))?\.?/ig,
  /(?:digits|cells) separated by a white dot (?:have|must have) (?:a )?difference of (?:1|one)\.?/ig,
  /Cells connected by a white dot contain consecutive digits\.?/ig,
  /The two digits separated by a white dot differ by exactly 1\.?/ig,
  /consecutive cells \(difference of 1\) are marked with a white dot\.?/ig,
  /(?:digits|cells) on (?:a )?white dots? (?:are|must be) consecutive\.?/ig,
  /(?:digits|cells) connected by a white dot are consecutive\.?/ig,
]
const FP_KROPKI_BLACK = [
  /A black dot between two cells indicates that their values are in a 2:1 ratio\.?/ig,
  /A black dot between cells indicates cell values with a 2:1 ratio\.?/ig,
  /digits separated by a black dot have the ratio 1:2\.?/ig,
  /(?:a )?cell connected by an? black dot must be in a 1:2 ratio\.?/ig,
  /A black dot separates two digits such that one is twice the other\.?/ig,
  /(?:digits|cells) separated by a black dot contain digits in a ratio of 1 to 2\.?/ig,
  /(?:digits|cells) linked with a black dot have a ratio of (?:1:2|2:1)\.?/ig,
  /(?:digits|cells) separated by a black dot (?:have|must have) (?:a )?(?:ratio(?: of)? )?(?:1:2|2:1)(?: ratio)?\.?/ig,
  /(?:digits|cells) separated by a black dot (?:are|must be) in (?:a )?(?:1:2|2:1)(?: ratio)?\.?/ig,
  /Cells connected by a black dot contain digits in a 1:2 ratio\.?/ig,
  /cells with ratio (?:1:2|2:1) are marked with a black dot\.?/ig,
  /across a black dot, one digit is double the other\.?/ig,
  /(?:digits|cells) on (?:a )?black dots? (?:are|must be) in (?:a )?(?:1:2|2:1)(?: ratio)?\.?/ig,
]
const FP_KROPKI_NOT_ALL_GIVEN = /not all (?:possible )?(?:white and black )?dots are (?:necessarily )?given\.?|not necessarily all (?:possible )?(?:white and black )?dots are drawn(?: in)?\.?|there is no negative constraint,\s*<<but>>\s*the total number of dots would be \d+ if all possible dots were given\.?|no negative constraint,\s*(?:so )?not all (?:existing )?(?:white and black )?dots are given\.?/ig
const FP_KROPKI_ALL_GIVEN = /all (?:possible )?(?:white and black )?dots are given\.?/ig
const FP_ROW_COLUMN_SUM = /^Diamond-Sum: Digits in cells horizontally connected by a diamond sum to their row index\. Digits in cells vertically connected by a diamond sum to their column index\.(?: (Not all diamonds are given\.))?$/i
const FP_NINE_BASE = /^(?:normal|standard)(?: 9\s*[×x]\s*9)? sudoku rules(?: apply)?(?:,\s*place the digits 1-9 in each row, column, and box)?[.!]?\s*/i
const FP_NINE_CLASSIC_BASE = /^classic sudoku rules apply\. every row, column and 3x3 box must contain digits 1-9 exactly once\.\s*/i
const FP_NINE_DESCRIPTION_INTRO = /^This is a puzzle with standard (Killer Sudoku and Anti-Knight Sudoku|Anti-Knight Sudoku and Killer Sudoku|Killer Sudoku|Anti-Knight Sudoku) rules\.\s*/i
const FP_NINE_DESCRIPTION_BASE = /^Place a digit in each cell of the grid\. Each row, column, and outlined 3 by 3 box must contain each of the digits 1, \.{3}, 9 exactly once\.\s*/i
const FP_NINE_SUDOKU_BASE = /^Sudoku: Each row, column, and region indicated by thick borders in the grid must contain the digits 1 to 9 once each\.\s*/i
const FP_NINE_TEN_LINES_RULE = /Ten Lines:\s*Each line consists of one or more contiguous groups of cells, each of which sums to 10\. These groups of cells cannot overlap\. Digits may repeat freely on lines and even within sums\.?/ig
const FP_NINE_LINES_HEADER = /^Lines:\s*/i
const FP_NINE_THERMOMETER = /(?:Digits along thermometers? must increase, starting from the round bulb|Digits on a thermometer must strictly increase from the bulb to the end|Thermometers: Digits along a thermometer must increase starting at the bulb)\.?/ig
const FP_NINE_BETWEEN_LINE_RULE = /(?:Between Lines?:\s*(?:Digits along a gr[ae]y line must be strictly between the digits in the attached circles|Digits along a line must have values strictly between (?:the )?values in the circles on the ends of that line|Digits along lines must be numerically between digits in (?:the )?circles at either end|Digits on each line must have a value between the digits in the circles at both ends of the line|Digits on a line connecting two circles must be strictly between the digits in those circles)|Normal Between Lines? rules apply)\.?/ig
const FP_NINE_FAST_THERMOMETER = /(?:Also,?\s*)?Digits along thermometers? must increase by at least (\d+) at each step(?:\s+\([^)]*\))?\.?/ig
const FP_NINE_FAST_THERMOMETER_SHORT = /Fast thermometers?:\s*digits(?: along each thermometer)? must increase by at least (\d+) at each step\.?/ig
const FP_NINE_ARROW_RULE = /(?:Arrows?:\s*)?(?:Numbers along (?:an )?arrows? must sum to the number shown in the circled cells|Digits along an arrow sum to (?:the value in the corresponding circle|the total in the circled cell)|Digits along an arrow sum to the digit in that arrow's circle(?: and can include repeats if allowed by the other rules)?|Digits along an arrow must add up to the total in the attached circle|The digits along each arrow must sum to the digit in the circled cell)\.?/ig
const FP_NINE_PILL_ARROW_RULE = /When the circle contains (two|three) digits, read them as a single \1-digit number from left to right\.?/ig
const FP_NINE_PILL_ARROW_SUM_RULE = /Digits along each arrow sum to the (two|three)-digit number shown in the attached pill\.?/ig
const FP_NINE_WHISPERS_RULE = /(?:German Whispers:\s*digits along each green line have a difference of at least (\d+) to their neighbor(?:\(s\)|s)?|German Whisper Lines:\s*Along a green line, two adjacent digits must have a difference of at least (\d+))\.?/ig
const FP_NINE_ZIPPER_RULE = /(?:(?:Along each line, every pair of digits that are equally distant from the center cell on the line, must sum to whatever value appears in that center cell|Zipper Lines?:\s*Digits an equal distance (?:from|to) (?:the )?(?:circled )?cent(?:er|re)(?: cell)? of (?:the )?line (?:must )?sum to (?:the same total|(?:the )?digit (?:in|at) (?:the )?cent(?:er|re)(?: cell)?(?: of (?:the )?line)?))\.(?:\s*(?:For instance|For example),\s*[^.]+\.)?)|(?:(?:Zipper line:\s*)?Digits an equal distance from the center of a zipper line must sum to the digit in the middle of that line\.?)/ig
const FP_NINE_DUTCH_WHISPERS_RULE = /Dutch Whisper Lines:\s*Along an orange line, two adjacent digits must have a difference of at least (\d+)\.?/ig
const FP_NINE_MINIMUM_MAXIMUM_RULE = /Minimum\/Maximum:\s*Digits in cells with four arrows facing inward are smaller than all orthogonally connected digits\. Digits in cells with four arrows facing outward are greater than all orthogonally connected digits\.?/ig
const FP_NINE_SAME_PARITY_LINE_RULE = /Same Parity Line:\s*Digits along the turquoise line share the same parity\.?/ig
const FP_NINE_REGION_SUM_RULE = /Region Sum:\s*A blue line has the same sum along each line segment in a 3\s*[×x]\s*3 box(?:\s*\(i\.e\., [^)]+\))?\. The total may vary for different lines and different segments in a box are not summed together(?:,\s*i\.e\., [^.]+)?\.?/ig
const FP_NINE_PALINDROME_RULE = /(?:Palindrome:\s*)?(?:The (?:(\d+|one|two|three|four|five|six|seven|eight|nine|ten) )?(?:gray|grey) lines? (?:is|are) (?:a )?palindromes?\b|The (?:gray|grey) line reads the same way from both ends\b)/ig
const FP_NINE_PALINDROME_DETAILS_RULE = /Palindrome line:\s*The digits on (?:a )?palindrome line read the same in both directions\.?/ig
const FP_NINE_ZIPPER_LINE_RULE = /The lavender line is a Zipper line\.?/ig
const FP_NINE_COPYCAT_RULE = /Copycat:\s*The two lines have the same composition of digits\. E\.g\. if one line has two 3s, five 4s and a 9, then so does the other\. The order of the digits is not necessarily the same on the two lines\.?/ig
const FP_SIX_THERMOMETER_RULE = /Digits along the therm?ometers? must be in ascending order beginning at the bulb\.?/ig
const FP_SIX_PALINDROME_RULE = /The\s+(one|two|three|four|five|six|seven|eight|nine|ten|\d{1,2})\s+simple lines?\s+on\s+(?:the\s+)?grid\s+(?:is|are)\s+palindromes?(?:\s+and can be read the same in both directions)?\.?/ig
const FP_SIX_X_SUM_RULE = /X-Sums:\s*clues outside the grid are X-Sums\. They represent the sum of the first X digits in the row or column where X is the first number along that row or column\.?/ig
const FP_SIX_WHISPERS_RULE = /Neighboring digits along the green line differ by at least 3\.?/ig
const FP_SIX_PARITY_LINE_RULE = /Digits along the red line alternate between even and odd\.?/ig
const FP_SIX_ENTROPIC_LINE_RULE = /Any set of 3 consecutive cells along a yellow line must include a digit from \[12\], a digit from \[34\], and a digit from \[56\]\.?/ig
const FP_SIX_REGION_SUM_RULE = /Box borders divide the blue line into segments with the same sum\.?/ig
const FP_NINE_X_SUM_RULE = /(?:X-Sums:\s*clues outside the grid are X-Sums\. They represent the sum of the first X digits in the row or column where X is the first number along that row or column|A clue outside the grid gives the sum of the first X digits of that row or column from the direction of the clue, where X is the digit placed in the cell next to the clue)\.?/ig
const FP_NINE_XV_TEN_RULE = /(?:XV:\s*)?(?:Cells connected by an? X must sum to 10|Digits separated by an? X sum to 10)\.?/ig
const FP_NINE_XV_FIVE_RULE = /(?:XV:\s*)?(?:Cells connected by an? V must sum to 5|Digits separated by an? V sum to 5)\.?/ig
const FP_NINE_XV_ALL_GIVEN_RULE = /(?:XV:\s*)?All X(?:['’]?s)? and V(?:['’]?s)? are given\.?/ig
const FP_NINE_XV_NOT_ALL_GIVEN_RULE = /(?:XV:\s*)?Not all (?:possible )?(?:X(?:['’]?s)?|V(?:['’]?s)?) are (?:necessarily )?given\.?/ig
const FP_NINE_QUADRUPLE_RULE = /(?:Quadruples?:\s*)?Digits in (?:corner )?circles? must (?:appear|be present) in the surrounding four cells(?:, in some order)?\.?/ig
const FP_NINE_ANTI_KNIGHT_RULE = /(?:Anti[- ]Knight(?: (?:Sudoku )?constraint| Sudoku rules apply)|Two cells separated by a knight(?:'|’)s move(?: \(as in chess\))? cannot contain the same digit)\.?/ig
const FP_NINE_DISJOINT_GROUPS_RULE = /Disjoint (?:Set|Groups):\s*Cells in the same relative position in different boxes cannot contain the same digits\.?/ig
const FP_NINE_LITTLE_KILLER_RULE = /Digits along diagonals pointed to by arrows outside the grid must sum to the number listed\. Digits may repeat along the diagonal if allowed by normal Sudoku rules\.?/ig
const FP_NINE_KILLER_RULE = /(?:Killer:\s*)?Digits in cages (?:(?:cannot|must not) repeat and )?(?:must )?sum to (?:the total given|the indicated totals?|the value shown in the (?:upper left )?corner of (?:the )?cage)\.?|Digits in cages sum to the small number in the top left corner of the cage\.?|Digits in a cage do not repeat and sum to the clue in the top left\.?|In each cage, digits do not repeat and sum to the given total\.?|Killer cages:\s*digits in each cage add up to the given number\.?|Killer Cages:\s*The digits in cages add up to the number in the upper left corner of the cage\.?/ig
const FP_NINE_KILLER_SMALL_NUMBER_RULE = /(?:Killer:\s*)?In cages, digits cannot repeat and must sum to the small number\.?/ig
const FP_NINE_COUNTING_CIRCLES_RULE = /A digit in a circle indicates (?:how many times that digit appears in circles|exactly how many circles contain that digit)\.?/ig
const FP_NINE_DESCRIPTION_KILLER_RULE = /In the grid, there are some cages surrounded by dashed lines\. The digits within a cage must sum to the number written in the upper-left corner of the cage\. Digits may not repeat within a cage\./ig
const FP_NINE_ODD_RULE = /(?:every )?cell with (?:a )?(?:(?:gray|grey|the) )?circle(?: in it)? must contain an odd digit|cells? in (?:gray|grey) circles? must contain odd digits?|cells? with (?:a )?(?:(?:gray|grey|the) )?circles? must contain odd digits?|(?:digits?|numbers?) in (?:a )?(?:gray|grey) circles? (?:are|must be|have to be) odd\b|(?:digits?|numbers?) in (?:gray|grey) circles? (?:must be|have to be) odd\b|(?:every|each|one|a) (?:gray|grey )?circle cell must (?:contain|be) (?:an? )?odd digits?|(?:every|each|one|a) (?:gray|grey )?circle cell (?:has to be|must be) odd\b|cells? with a filled circle must be odd\b/ig
const FP_NINE_EVEN_RULE = /(?:every )?cell with (?:a )?(?:(?:gray|grey|the) )?square(?: in it)? must contain an even digit|cells? in (?:gray|grey) squares? must contain even digits?|cells? with (?:a )?(?:(?:gray|grey|the) )?squares? must contain even digits?|(?:digits?|numbers?) in (?:a )?cell with (?:a )?(?:gray|grey) square (?:are|must be|have to be) even\b|(?:digits?|numbers?) in (?:a )?(?:gray|grey) squares? (?:are|must be|have to be) even\b|(?:digits?|numbers?) in (?:gray|grey) squares? (?:must be|have to be) even\b|(?:every|each|one|a) (?:gray|grey )?square cell must (?:contain|be) (?:an? )?even digits?|(?:every|each|one|a) (?:gray|grey )?square cell (?:has to be|must be) even\b/ig
const FP_NINE_PARITY_HEADER = /\b(?:Odd,\s*Even|Even\/Odd):\s*/ig
const FP_NINE_ANTI_KROPKI_RULE = /Anti[- ]Kropki:\s*(?:digits?|numbers?) between (?:a )?red dots? (?:cannot|must not|can't) be consecutive\b[.!]?/ig
const PLAIN_EIGHT_RULES = /^\s*(?:normal|standard) 8\s*[×x]\s*8 sudoku rules apply[.!]?\s*$/i
const FP_EIGHT_THERMOMETER_RULE = /(?:(?:Thermos?:|Thermo's:)\s*)?Digits (?:on (?:a )?thermos? increase from the bulb to the tip|have to strictly count up from the bulb)\.?/ig
const FP_EIGHT_ARROW_RULE = /In addition, circled cells give the sum of all the cells on their arrow\. For example, if the digits on an arrow were 2 and 3, the circled cell would have to be 5\. Digits on arrows may repeat\.?/ig
const FP_EIGHT_KILLER_RULE = /Digits in (?:the )?cages? (?:must )?sum to (?:the )?cages? total\.?/ig
const FP_EIGHT_DIAGONALS_RULE = /On the main diagonals digits do not repeat\.?/ig
const FP_EIGHT_PALINDROME_RULE = /Digits on a gr[ae]y line form a palindrome, i\.e\. they read the same forward and backward\.?/ig
const FP_EIGHT_LITTLE_KILLER_RULE = /Digits on a marked diagonal sum to the little killer clue outside the grid\.\s*\(If there is no conflict with other rules, digits on such a diagonal may repeat\.\)/ig
const FP_EIGHT_NATURAL_ARROW_RULE = /Digits on an arrow sum to the digit in the circle from which the arrow emerges\./ig
const FP_EIGHT_COSMETIC_THERMO_RULE = /The colou?red thermos? are strictly for cosmetic purposes,? and do not affect the puzzle[!.]?/ig
const FP_EIGHT_DISJOINT_GROUPS_RULE = /Disjoint Groups:\s*Cells that appear in the same position relative to their default regions must not contain the same number\.?/ig
const FP_MINI_THERMOMETER_RULE = /Thermometers?:\s*Digits along a thermometer must strictly increase from the bulb end\.?/ig
const FP_MINI_ARROW_RULE = /(?:Arrows?:\s*Digits along an arrow sum to the number in the attached circle\.?\s*(?:Digits may repeat on an arrow if allowed by other rules\.?)?|Arrow:\s*the digit in a circle equals the sum of the digits along its attached arrow\.?)/ig
const FP_MINI_WHISPERS_RULE = /Whisper:\s*adjacent digits along a green line differ by at least (\d+)\.?/ig
const FP_MINI_QUADRUPLE_RULE = /Digits in the circle clues must appear at least once in the surrounding four cells\.?/ig
const FP_MINI_XV_RULE = /Digits separated by a V sum to 5\.?\s*(?:Not all V clues are necessarily given\.?)?/ig
const PLAIN_MINI_RULES = /^\s*(?:normal|standard) 4\s*[×x]\s*4 sudoku rules apply[.!]?\s*$/i
const FP_NABNER_DESCRIPTION = /^Nabner Lines?: (?:Shown as a gold line, no two digits along a Nabner line can be consecutive, regardless of their position on the line\. Digits may not repeat on Nabner lines|Any two digits on a Nabner line must differ by at least 2)\.$/i
const FP_NABNER_BLACK_KROPKI = /^Kropki dots: Digits in cells joined by a black dot have a ratio of 1:2\.$/i
const FP_BOXED_BULLET = /^The digits 1 to (\d+) must be placed in each row, column and (\d+)\s*[x×](\d+) box without repetition\.$/i
const FP_NINE_NABNER_RULESET = /^Normal Sudoku Rules Apply\. Along green lines, digits may not repeat and consecutive digits may not appear\.$/i

function fpCellIndex(value: unknown, size = 9) {
  const match = typeof value === 'string' ? /^R([1-9])C([1-9])$/i.exec(value) : null
  if (!match || Number(match[1]) > size || Number(match[2]) > size) {
    throw new Error('This f-puzzles export contains an invalid cell reference.')
  }
  return (Number(match[1]) - 1) * size + Number(match[2]) - 1
}

function fpNabnerRuleClauses(text: unknown) {
  if (typeof text !== 'string') return []
  const clauses = text.trim().replace(/^(Nabner Lines?:)[ \t]*\r?\n[ \t]*-[ \t]+/gim, '$1 ')
    .split(/\r?\n+/).map(part => part.trim().replace(/^-\s+/, '').replace(/\s+/g, ' '))
  const [base, dimensions] = clauses
  const boxed = /^Normal Sudoku rules apply:$/i.test(base ?? '') && FP_BOXED_BULLET.exec(dimensions ?? '')
  if (boxed) {
    const [, size, width, height] = boxed
    clauses.splice(0, 2, `Normal ${size}x${size} sudoku rules apply: Place the digits 1-${size} once each in every row, column, and ${height}x${width} box.`)
  }
  return clauses
}

function fpNabnerRuleset(text: unknown) {
  const [base, ...clauses] = fpNabnerRuleClauses(text)
  if (!/^Normal 6x6 sudoku rules apply: Place the digits 1-6 once each in every row, column, and 2x3 box\.$/i.test(base ?? '') ||
    clauses.filter(clause => FP_NABNER_DESCRIPTION.test(clause)).length !== 1 ||
    clauses.some(clause => !FP_NABNER_DESCRIPTION.test(clause) && !FP_NABNER_BLACK_KROPKI.test(clause)) ||
    clauses.filter(clause => FP_NABNER_BLACK_KROPKI.test(clause)).length > 1) return
  return { blackKropki: clauses.some(clause => FP_NABNER_BLACK_KROPKI.test(clause)) }
}

function fpNineNabnerRuleset(text: unknown) {
  return typeof text === 'string' && FP_NINE_NABNER_RULESET.test(text.trim())
}

function fpNabnerBlackKropki(data: Record<string, unknown>, size: number): [number, number][] {
  if (!Array.isArray(data.ratio) || data.ratio.length === 0 || data.ratio.length > 128) {
    throw new Error('This f-puzzles export has invalid black Kropki dots.')
  }
  const pairs = data.ratio.map(mark => {
    if (!record(mark) || Object.keys(mark).some(key => key !== 'cells' && key !== 'value') ||
      !Array.isArray(mark.cells) || mark.cells.length !== 2 ||
      mark.value !== undefined && mark.value !== '' && mark.value !== 2 && mark.value !== '2') {
      throw new Error('This f-puzzles export has an invalid black Kropki dot.')
    }
    return [fpCellIndex(mark.cells[0], size), fpCellIndex(mark.cells[1], size)] as [number, number]
  })
  const pairKeys = pairs.map(([a, b]) => Math.min(a, b) * size ** 2 + Math.max(a, b))
  if (new Set(pairKeys).size !== pairs.length || pairs.some(([a, b]) =>
    Math.abs(Math.floor(a / size) - Math.floor(b / size)) + Math.abs(a % size - b % size) !== 1)) {
    throw new Error('This f-puzzles export has an invalid black Kropki dot.')
  }
  return pairs
}

function fpNabnerRules(data: Record<string, unknown>, size: number): Extract<SizedConstraintRule, { type: 'nabner' }>[] {
  if (!Array.isArray(data.nabner) || data.nabner.length === 0 || data.nabner.length > 128) {
    throw new Error('This f-puzzles export has invalid Nabner lines.')
  }
  const rules: Extract<SizedConstraintRule, { type: 'nabner' }>[] = []
  for (const clue of data.nabner) {
    if (!record(clue) || Object.keys(clue).length !== 1 || !Array.isArray(clue.lines) || clue.lines.length === 0 ||
      rules.length + clue.lines.length > 128) throw new Error('This f-puzzles export has an invalid Nabner clue.')
    for (const path of clue.lines) {
      if (!Array.isArray(path) || path.length < 2 || path.length > Math.ceil(size / 2)) {
        throw new Error('This f-puzzles export has an invalid Nabner path length.')
      }
      const cells = path.map(cell => fpCellIndex(cell, size))
      if (new Set(cells).size !== cells.length || cells.some((cell, index) => index > 0 &&
        Math.max(Math.abs(Math.floor(cell / size) - Math.floor(cells[index - 1] / size)), Math.abs(cell % size - cells[index - 1] % size)) !== 1)) {
        throw new Error('This f-puzzles export has an invalid Nabner path.')
      }
      rules.push({ type: 'nabner', cells })
    }
  }
  if (!Array.isArray(data.line) || data.line.length === 0 || data.line.length > 128) {
    throw new Error('This f-puzzles export is missing its Nabner line drawings.')
  }
  const byPath = new Map(rules.map(rule => [rule.cells.join(','), rule]))
  const drawn = new Set<string>()
  for (const mark of data.line) {
    if (!record(mark) || mark.fromConstraint !== 'Nabner' || Object.keys(mark).some(key =>
      !['lines', 'outlineC', 'width', 'fromConstraint'].includes(key)) ||
      typeof mark.outlineC !== 'string' || !/^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.test(mark.outlineC) ||
      mark.width !== 0.25 || !Array.isArray(mark.lines) || mark.lines.length === 0) {
      throw new Error('This f-puzzles export has an invalid Nabner line drawing.')
    }
    for (const path of mark.lines) {
      if (!Array.isArray(path)) throw new Error('This f-puzzles export has an invalid Nabner line drawing.')
      const cells = path.map(cell => fpCellIndex(cell, size))
      const forward = cells.join(',')
      const reverse = [...cells].reverse().join(',')
      const key = byPath.has(forward) ? forward : reverse
      const rule = byPath.get(key)
      if (!rule || drawn.has(key) || rule.color !== undefined && rule.color.toLowerCase() !== mark.outlineC.toLowerCase()) {
        throw new Error('This f-puzzles export has a drawing that does not match its Nabner clues.')
      }
      rule.color = mark.outlineC
      drawn.add(key)
    }
  }
  if (drawn.size !== rules.length) throw new Error('This f-puzzles export is missing a Nabner line drawing.')
  return rules
}

type FPFogCageData = { cells: number[]; allFogMarkers: boolean }

function fpFogCageData(value: unknown, size: number): FPFogCageData {
  if (value === undefined || value === null || value === false || value === '') {
    return { cells: [], allFogMarkers: true }
  }
  if (!Array.isArray(value)) return { cells: [], allFogMarkers: false }
  if (value.length > size ** 2 * 2) throw new Error('This f-puzzles export has too many Fog markers.')
  const cells = new Set<number>()
  let allFogMarkers = true
  for (const cage of value) {
    if (!record(cage) || cage.value !== 'FOW' && cage.value !== 'FOGLIGHT') {
      allFogMarkers = false
      continue
    }
    if (!Array.isArray(cage.cells) ||
      cage.cells.length > size ** 2 || cage.value === 'FOW' && cage.cells.length !== 1) {
      throw new Error('This f-puzzles export has an invalid Fog marker.')
    }
    const markerCells = cage.cells.map(cell => fpCellIndex(cell, size))
    for (const cell of markerCells) {
      if (cage.value === 'FOGLIGHT') {
        cells.add(cell)
        continue
      }
      const row = Math.floor(cell / size)
      const column = cell % size
      for (let r = Math.max(0, row - 1); r <= Math.min(size - 1, row + 1); r++) {
        for (let c = Math.max(0, column - 1); c <= Math.min(size - 1, column + 1); c++) cells.add(r * size + c)
      }
    }
  }
  return { cells: [...cells], allFogMarkers }
}

function fpNonFogCages(value: unknown): unknown[] {
  if (!Array.isArray(value)) return hasData(value) ? [value] : []
  return value.filter(cage => !record(cage) || cage.value !== 'FOW' && cage.value !== 'FOGLIGHT')
}

function fpFog(data: Record<string, unknown>, size: number, cageData: FPFogCageData): FogDefinition | undefined {
  const visible = new Set<number>(cageData.cells)
  for (const field of ['fogofwar', 'foglight'] as const) {
    const value = data[field]
    if (value === undefined || value === null) continue
    if (!Array.isArray(value) || value.length > size ** 2) {
      throw new Error(`This f-puzzles export has invalid ${field} markers.`)
    }
    for (const rawCell of value) {
      const cell = fpCellIndex(rawCell, size)
      if (field === 'foglight') {
        visible.add(cell)
        continue
      }
      const row = Math.floor(cell / size)
      const column = cell % size
      for (let r = Math.max(0, row - 1); r <= Math.min(size - 1, row + 1); r++) {
        for (let c = Math.max(0, column - 1); c <= Math.min(size - 1, column + 1); c++) visible.add(r * size + c)
      }
    }
  }
  if (!visible.size) return
  const fog = { initialCells: [...visible] }
  if (!isFogDefinition(fog, size)) throw new Error('This f-puzzles export has invalid Fog markers.')
  return fog
}

function fpParityDeclarations(text: string) {
  const oddMatches = text.match(FP_NINE_ODD_RULE) ?? []
  const evenMatches = text.match(FP_NINE_EVEN_RULE) ?? []
  if (oddMatches.length > 1 || evenMatches.length > 1) return
  const remainder = text.replace(FP_NINE_ODD_RULE, '').replace(FP_NINE_EVEN_RULE, '')
  return { oddDeclared: oddMatches.length === 1, evenDeclared: evenMatches.length === 1, remainder }
}

function fpAntiKropkiRules(value: unknown, size: number, declared: boolean): Extract<VariantRule, { type: 'anti-kropki' }>[] {
  const present = hasData(value)
  if (declared !== present) throw new Error('This f-puzzles export has Anti-Kropki rules that do not match its red dots.')
  if (!present) return []
  if (!Array.isArray(value) || value.length > 144) {
    throw new Error('This f-puzzles export has invalid Anti-Kropki dots.')
  }
  const pairs: [number, number][] = []
  const seen = new Set<number>()
  for (const dot of value) {
    if (!record(dot) || Object.keys(dot).some(key => !['cells', 'baseC', 'outlineC', 'fontC', 'width', 'height'].includes(key)) ||
      !Array.isArray(dot.cells) || dot.cells.length !== 2 ||
      typeof dot.baseC !== 'string' || !/^#ff0019$/i.test(dot.baseC) ||
      typeof dot.outlineC !== 'string' || !/^#000000$/i.test(dot.outlineC) ||
      typeof dot.fontC !== 'string' || !/^#000000$/i.test(dot.fontC) ||
      dot.width !== 0.3 || dot.height !== 0.3) {
      throw new Error('This f-puzzles export has unsupported Anti-Kropki artwork.')
    }
    const cells = [fpCellIndex(dot.cells[0], size), fpCellIndex(dot.cells[1], size)] as [number, number]
    const rowDistance = Math.abs(Math.floor(cells[0] / size) - Math.floor(cells[1] / size))
    const columnDistance = Math.abs(cells[0] % size - cells[1] % size)
    if (rowDistance + columnDistance !== 1) {
      throw new Error('This f-puzzles export has an Anti-Kropki dot outside neighboring cells.')
    }
    const key = Math.min(cells[0], cells[1]) * size ** 2 + Math.max(cells[0], cells[1])
    if (seen.has(key)) throw new Error('This f-puzzles export repeats an Anti-Kropki dot.')
    seen.add(key)
    pairs.push(cells)
  }
  return [{ type: 'anti-kropki', pairs }]
}

function fpNineCountingCircles(value: unknown, size: number, declared: boolean) {
  if (!declared) {
    if (Array.isArray(value) && value.some(circle => record(circle) && Array.isArray(circle.cells) && circle.cells.length === 1)) {
      throw new Error('This f-puzzles export has circle clues without a Counting Circles rules declaration.')
    }
    return { remaining: value }
  }
  const fail = (): never => { throw new Error('This f-puzzles Counting Circles rule does not match its circle clues.') }
  if (!Array.isArray(value) || value.length < 1 || value.length > size ** 2) return fail()
  const cells: number[] = []
  const remaining: unknown[] = []
  for (const circle of value) {
    if (!record(circle) || !Array.isArray(circle.cells) || circle.cells.length !== 1) {
      remaining.push(circle)
      continue
    }
    if (Object.keys(circle).some(key => !['cells', 'baseC', 'outlineC', 'fontC', 'width', 'height'].includes(key)) ||
      typeof circle.baseC !== 'string' || !/^#ffffff$/i.test(circle.baseC) ||
      typeof circle.outlineC !== 'string' || !/^#000000$/i.test(circle.outlineC) ||
      typeof circle.fontC !== 'string' || !/^#000000$/i.test(circle.fontC) ||
      circle.width !== .8 || circle.height !== .8) return fail()
    try {
      cells.push(fpCellIndex(circle.cells[0], size))
    } catch { return fail() }
  }
  if (!cells.length || new Set(cells).size !== cells.length) return fail()
  return { rule: countingCirclesRule(cells, size), remaining: remaining.length ? remaining : undefined }
}

type FPKropkiDeclarations = {
  whiteDeclared: boolean
  blackDeclared: boolean
  allDotsGiven: boolean
  hasRules: boolean
  remainder: string
}
const FP_NO_KROPKI_DECLARATIONS: FPKropkiDeclarations = {
  whiteDeclared: false, blackDeclared: false, allDotsGiven: false, hasRules: false, remainder: '',
}

function fpKropkiRuleset(text: string): FPKropkiDeclarations | undefined {
  let remainder = text
  let duplicate = false
  const strip = (pattern: RegExp) => {
    let count = 0
    remainder = remainder.replace(pattern, () => { count++; return ' ' })
    if (count > 1) duplicate = true
    return count > 0
  }
  const header = strip(FP_KROPKI_HEADER)
  const whiteDeclared = FP_KROPKI_WHITE.map(strip).some(Boolean)
  const blackDeclared = FP_KROPKI_BLACK.map(strip).some(Boolean)
  const genericKropki = header && !whiteDeclared && !blackDeclared
  let notAllDotsGivenCount = 0
  remainder = remainder.replace(FP_KROPKI_NOT_ALL_GIVEN, () => { notAllDotsGivenCount++; return ' ' })
  const notAllDotsGiven = notAllDotsGivenCount > 0
  const allDotsGiven = strip(FP_KROPKI_ALL_GIVEN)
  if (duplicate || notAllDotsGivenCount > 2 || notAllDotsGivenCount > 1 && !(whiteDeclared && blackDeclared) ||
    allDotsGiven && !whiteDeclared && !blackDeclared || notAllDotsGiven && !whiteDeclared && !blackDeclared) return
  return { whiteDeclared: whiteDeclared || genericKropki, blackDeclared: blackDeclared || genericKropki,
    allDotsGiven, hasRules: header || whiteDeclared || blackDeclared || allDotsGiven || notAllDotsGiven, remainder }
}

function fpKropkiCounterRuleset(value: unknown): FPKropkiDeclarations | undefined {
  if (typeof value !== 'string') return
  const lines = value.split(/\r?\n/).map(line => line.replace(/\s+/g, ' ').trim()).filter(Boolean)
  if (lines.length !== 7 ||
    !/^Irregular sudoku rules apply\. Place the digits 1 to 9 in each row, column, and region\.$/i.test(lines[0]) ||
    !/^Clones: Each colored shape is a clone\. Digits must appear in identical positions in each copy of a clone\.$/i.test(lines[1]) ||
    !/^Kropki counter: Digits in cells containing a big white square indicate how many \(hidden\) white kropki dots are in that region\.(?: For example, if R[1-9]C[1-9] is a [1-9], there are exactly [1-9] white dots in the region that contain the cell R[1-9]C[1-9]\.)?$/i.test(lines[3]) ||
    !/^Digits in cells containing a big white circle indicate how many \(hidden or shown\) black kropki dots are in that region\. All squares and circles are given\.$/i.test(lines[4]) ||
    !/^The location of white\/black dots in a region is to be determined by the solver\.$/i.test(lines[5]) ||
    !/^To clarify: white\/black kropki dot on the border of regions do not count in any region\. Adjacent 1 and 2 count as both white and black kropki dots\.$/i.test(lines[6])) return
  const dots = fpKropkiRuleset(lines[2])
  if (!dots?.hasRules || !dots.whiteDeclared || !dots.blackDeclared || dots.allDotsGiven ||
    dots.remainder.replace(/[\s.,;:()\-–—]/g, '')) return
  return dots
}

type FPDotRule = Extract<VariantRule, { type: 'kropki' | 'labeled-dots' }>

function fpDotRules(data: Record<string, unknown>, size: number, declarations = FP_NO_KROPKI_DECLARATIONS): FPDotRule[] {
  const defaultPairs = { difference: [] as [number, number][], ratio: [] as [number, number][] }
  const labeledMarks = { difference: [] as { cells: [number, number]; value: number }[], ratio: [] as { cells: [number, number]; value: number }[] }
  const fieldHasMarks = { difference: false, ratio: false }

  for (const relation of ['difference', 'ratio'] as const) {
    const layer = data[relation]
    if (layer === undefined || layer === null) continue
    if (!Array.isArray(layer) || layer.length > 2 * size * (size - 1)) {
      throw new Error('This f-puzzles export has invalid Kropki dots.')
    }
    const seen = new Set<number>()
    for (const clue of layer) {
      if (!record(clue) || Object.keys(clue).some(key => key !== 'cells' && key !== 'value') ||
        !Array.isArray(clue.cells) || clue.cells.length !== 2 || Object.hasOwn(clue, 'value') && typeof clue.value !== 'string' && typeof clue.value !== 'number') {
        throw new Error('This f-puzzles export has an invalid Kropki dot.')
      }
      const cells = [fpCellIndex(clue.cells[0], size), fpCellIndex(clue.cells[1], size)] as [number, number]
      const rowDistance = Math.abs(Math.floor(cells[0] / size) - Math.floor(cells[1] / size))
      const columnDistance = Math.abs(cells[0] % size - cells[1] % size)
      if (cells[0] === cells[1] || rowDistance + columnDistance !== 1) {
        throw new Error('This f-puzzles export has a Kropki dot outside neighboring cells.')
      }
      const key = Math.min(cells[0], cells[1]) * size ** 2 + Math.max(cells[0], cells[1])
      if (seen.has(key)) throw new Error('This f-puzzles export repeats a Kropki dot.')
      seen.add(key)
      fieldHasMarks[relation] = true

      const value = Object.hasOwn(clue, 'value')
        ? typeof clue.value === 'number' && Number.isSafeInteger(clue.value) ? clue.value
          : typeof clue.value === 'string' && /^[1-9]\d*$/.test(clue.value) ? Number(clue.value) : NaN
        : relation === 'difference' ? 1 : 2
      if (!Number.isSafeInteger(value) || (relation === 'difference' ? value < 1 || value >= size : value < 2 || value > size)) {
        throw new Error('This f-puzzles export has an invalid Kropki dot value.')
      }
      if (!Object.hasOwn(clue, 'value')) defaultPairs[relation].push(cells)
      else labeledMarks[relation].push({ cells, value })
    }
  }

  if (declarations.hasRules && (fieldHasMarks.difference && !declarations.whiteDeclared ||
    fieldHasMarks.ratio && !declarations.blackDeclared)) {
    throw new Error('This f-puzzles export has Kropki dots that do not match its ruleset.')
  }
  if (declarations.allDotsGiven && (labeledMarks.difference.length || labeledMarks.ratio.length)) {
    throw new Error('This f-puzzles export combines numbered dots with an all-dots-given Kropki rule.')
  }

  const whiteNegative = declarations.allDotsGiven && declarations.whiteDeclared
  const blackNegative = declarations.allDotsGiven && declarations.blackDeclared
  const rules: FPDotRule[] = []
  if (defaultPairs.difference.length || defaultPairs.ratio.length || whiteNegative || blackNegative) {
    rules.push({ type: 'kropki',
      ...((defaultPairs.difference.length || whiteNegative) ? { consecutive: { pairs: defaultPairs.difference, ...(whiteNegative && { negative: true }) } } : {}),
      ...((defaultPairs.ratio.length || blackNegative) ? { ratioTwo: { pairs: defaultPairs.ratio, ...(blackNegative && { negative: true }) } } : {}),
    })
  }
  for (const relation of ['difference', 'ratio'] as const) {
    if (labeledMarks[relation].length) rules.push({ type: 'labeled-dots', relation, marks: labeledMarks[relation] })
  }
  return rules
}

function fpStandardRuleset(value: unknown, size: number) {
  if (value === undefined || value === null || value === '') return { oddDeclared: false, evenDeclared: false, ...FP_NO_KROPKI_DECLARATIONS }
  if (typeof value !== 'string') return
  const base = new RegExp(`^\\s*(?:normal|standard)(?:\\s+${size}\\s*[×x]\\s*${size})? sudoku rules apply[.!]?\\s*`, 'i').exec(value)
  if (!base) return
  const parity = fpParityDeclarations(value.slice(base[0].length))
  if (!parity) return
  const kropki = fpKropkiRuleset(parity.remainder)
  if (!kropki || kropki.remainder.replace(/\b(?:additionally|in addition|and|also)\b/ig, '').replace(/[\s.,;:()\-–—]/g, '')) return
  return { ...parity, ...kropki }
}

function fpEightRuleset(value: unknown) {
  const noDeclarations = {
    oddDeclared: false, evenDeclared: false, ...FP_NO_KROPKI_DECLARATIONS,
    thermometersDeclared: false, arrowsDeclared: false, arrowBaseDeclared: false, killerDeclared: false, standardBaseDeclared: false,
    extraRegionCount: undefined as number | undefined, labeledDifferenceDeclared: false, disjointGroupsDeclared: false,
    diagonalsDeclared: false, palindromesDeclared: false, littleKillerDeclared: false,
  }
  if (value === undefined || value === null || value === '') return noDeclarations
  if (typeof value !== 'string') return
  const normalized = value.replace(/\r\n?/g, '\n').replace(/^[ \t]*[-*•][ \t]*/gm, '')
  const base = /^\s*(?:(?:normal|standard)(?:\s+irregular)?(?:\s+8\s*[×x]\s*8)?(?:\s+arrow)?|8\s*[×x]\s*8) sudoku rules apply[.!]?\s*/i.exec(normalized)
  if (!base) return
  let declarationsText = normalized.slice(base[0].length)
  const baseDetails = /\(Place the digits 1 to 8 with no repeats in each row, column, and 2x4 box\.\)|i\.e\. each row, column and region has to contain the digits from 1 to 8\.?/ig
  const baseDetailCount = declarationsText.match(baseDetails)?.length ?? 0
  if (baseDetailCount > 1) return
  declarationsText = declarationsText.replace(baseDetails, ' ').replace(/^\s*\d+[.)]\s*/gm, ' ')
  const parity = fpParityDeclarations(declarationsText)
  if (!parity) return
  let remainder = parity.remainder
  const diagonalsDeclared = remainder.match(FP_EIGHT_DIAGONALS_RULE) ?? []
  const palindromesDeclared = remainder.match(FP_EIGHT_PALINDROME_RULE) ?? []
  const littleKillerDeclared = remainder.match(FP_EIGHT_LITTLE_KILLER_RULE) ?? []
  if (diagonalsDeclared.length > 1 || palindromesDeclared.length > 1 || littleKillerDeclared.length > 1) return
  remainder = remainder.replace(FP_EIGHT_DIAGONALS_RULE, ' ').replace(FP_EIGHT_PALINDROME_RULE, ' ')
    .replace(FP_EIGHT_LITTLE_KILLER_RULE, ' ')
  const regionCounts: number[] = []
  remainder = remainder.replace(/Regions?:\s*(?:The )?digits (?:can't|cannot|must not) repeat in the (\d+) extra regions?\.?/ig,
    (_match, count: string) => { regionCounts.push(Number(count)); return ' ' })
  if (regionCounts.length > 1 || regionCounts.some(count => !Number.isInteger(count) || count < 1 || count > 8)) return
  const extraRegionCount = regionCounts[0]
  let labeledDifferenceDeclared = false
  let labeledDifferenceCount = 0
  remainder = remainder.replace(/Dots?:\s*Numbers in white dots indicate the difference between (?:the )?2 cells\.?/ig,
    () => { labeledDifferenceCount++; labeledDifferenceDeclared = true; return ' ' })
  if (labeledDifferenceCount > 1) return
  const kropki = fpKropkiRuleset(remainder)
  if (!kropki) return
  remainder = kropki.remainder
  const strip = (pattern: RegExp) => {
    let count = 0
    remainder = remainder.replace(pattern, () => { count++; return ' ' })
    return count
  }
  const arrowsDeclared = strip(FP_EIGHT_ARROW_RULE) + strip(FP_JIGSAW_ARROW) + strip(FP_EIGHT_NATURAL_ARROW_RULE)
  const thermometersDeclared = strip(FP_EIGHT_THERMOMETER_RULE)
  const killerDeclared = strip(FP_EIGHT_KILLER_RULE)
  const cosmeticThermos = strip(FP_EIGHT_COSMETIC_THERMO_RULE)
  const disjointGroups = strip(FP_EIGHT_DISJOINT_GROUPS_RULE)
  if (arrowsDeclared > 1 || thermometersDeclared > 1 || killerDeclared > 1 || cosmeticThermos > 1 || disjointGroups > 1 ||
    remainder.replace(/\b(?:additionally|in addition|and|also)\b/ig, '').replace(/[\s.,;:()\-–—]/g, '')) return
  if (labeledDifferenceDeclared && kropki.whiteDeclared) return
  const arrowBaseDeclared = /\barrow\s+sudoku\s+rules\s+apply/i.test(base[0])
  return { ...parity, ...kropki,
    whiteDeclared: kropki.whiteDeclared || labeledDifferenceDeclared,
    hasRules: kropki.hasRules || labeledDifferenceDeclared,
    thermometersDeclared: thermometersDeclared === 1, arrowsDeclared: arrowsDeclared === 1, arrowBaseDeclared,
    killerDeclared: killerDeclared === 1,
    standardBaseDeclared: true, extraRegionCount, labeledDifferenceDeclared,
    disjointGroupsDeclared: disjointGroups === 1,
    diagonalsDeclared: diagonalsDeclared.length === 1,
    palindromesDeclared: palindromesDeclared.length === 1,
    littleKillerDeclared: littleKillerDeclared.length === 1 }
}

function fpEightExtraRegions(value: unknown, size: number): Extract<VariantRule, { type: 'extra-house' }>[] {
  if (!hasData(value)) return []
  if (!Array.isArray(value) || value.length > size) {
    throw new Error('This 8 × 8 f-puzzles export has invalid extra regions.')
  }
  const seen = new Set<string>()
  return value.map(region => {
    if (!record(region) || Object.keys(region).some(key => key !== 'cells') || !Array.isArray(region.cells)) {
      throw new Error('This 8 × 8 f-puzzles export has an invalid extra region.')
    }
    const cells = region.cells.map(cell => fpCellIndex(cell, size))
    if (cells.length !== size || new Set(cells).size !== size) {
      throw new Error('This 8 × 8 f-puzzles export has an extra region without eight distinct cells.')
    }
    const key = [...cells].sort((left, right) => left - right).join(',')
    if (seen.has(key)) throw new Error('This 8 × 8 f-puzzles export repeats an extra region.')
    seen.add(key)
    return { type: 'extra-house', cells }
  })
}

function fpMiniRuleset(value: unknown) {
  if (value === undefined || value === null || value === '') {
    const standard = fpStandardRuleset(value, MINI_GRID.size)
    return standard && { ...standard, killerDeclared: false, thermometersDeclared: false, arrowsDeclared: false,
      whispersDeclared: false, quadruplesDeclared: false, xvDeclared: false }
  }
  if (typeof value !== 'string') return
  const text = value.trim()
  const base = /^(?:Sudoku:\s*)?(?:normal|standard) sudoku rules apply:\s*place the digits? 1[-–]4 once each in every row, column, and 2\s*[×x]\s*2 box\.?\s*/i.exec(text) ??
    /^(?:Sudoku:\s*)?(?:normal|standard) sudoku rules apply[.!]\s*The digits? 1 (?:to|through) 4 must be placed in each row, column,? and 2\s*[×x]\s*2 box without repetition\.\s*/i.exec(text) ??
    /^(?:Sudoku:\s*)?(?:normal|standard) 4\s*[×x]\s*4 sudoku rules apply:\s*Place the digits? 1[-–]4 in every row, column, and box\.?\s*/i.exec(text) ??
    /^(?:Sudoku:\s*)?(?:normal|standard) 4\s*[×x]\s*4 sudoku rules apply:\s*The digits 1 through 4 appear in every row, column, and 2x2 box\.\s*/i.exec(text) ??
    /^(?:each|every) row,?\s*column,?\s*and\s*2\s*[×x]\s*2 box contains the digits? 1 (?:to|through) 4 once each\.\s*/i.exec(text) ??
    /^(?:Sudoku:\s*)?(?:normal|standard)(?: 4\s*[×x]\s*4)? sudoku rules apply[.!]?(?:\s+|$)/i.exec(text)
  if (!base) return
  let remainder = text.slice(base[0].length)
  const killerDeclarations = remainder.match(/Cages: Digits in cages cannot repeat and must sum to the value shown in the upper left corner of the cage\.?/ig) ?? []
  if (killerDeclarations.length > 1) return
  const killerDeclared = killerDeclarations.length === 1
  remainder = remainder.replace(/Cages: Digits in cages cannot repeat and must sum to the value shown in the upper left corner of the cage\.?/ig, ' ')
  const thermometerDeclarations = remainder.match(FP_MINI_THERMOMETER_RULE) ?? []
  const arrowDeclarations = remainder.match(FP_MINI_ARROW_RULE) ?? []
  const whispersDeclarations = Array.from(remainder.matchAll(FP_MINI_WHISPERS_RULE), match => Number(match[1]))
  const quadrupleDeclarations = [...(remainder.match(FP_NINE_QUADRUPLE_RULE) ?? []), ...(remainder.match(FP_MINI_QUADRUPLE_RULE) ?? [])]
  const xvDeclarations = remainder.match(FP_MINI_XV_RULE) ?? []
  if (thermometerDeclarations.length > 1 || arrowDeclarations.length > 1 || whispersDeclarations.length > 1 ||
    whispersDeclarations.some(difference => difference < 1 || difference > 3) || quadrupleDeclarations.length > 1 || xvDeclarations.length > 1) return
  remainder = remainder.replace(FP_MINI_THERMOMETER_RULE, ' ').replace(FP_MINI_ARROW_RULE, ' ')
    .replace(FP_MINI_WHISPERS_RULE, ' ')
    .replace(FP_NINE_QUADRUPLE_RULE, ' ').replace(FP_MINI_QUADRUPLE_RULE, ' ').replace(FP_MINI_XV_RULE, ' ')
  const standard = fpStandardRuleset(`Standard 4x4 sudoku rules apply. ${remainder}`, MINI_GRID.size)
  return standard && { ...standard, killerDeclared,
    thermometersDeclared: thermometerDeclarations.length === 1, arrowsDeclared: arrowDeclarations.length === 1,
    whispersDeclared: whispersDeclarations.length === 1, whispersMinDifference: whispersDeclarations[0],
    quadruplesDeclared: quadrupleDeclarations.length === 1, xvDeclared: xvDeclarations.length === 1 }
}

function fpMiniWhispers(value: unknown, minDifference: number | undefined): Extract<VariantRule, { type: 'whispers' }>[] {
  if (!hasData(value)) return []
  if (minDifference === undefined || !Number.isInteger(minDifference) || minDifference < 1 || minDifference > 3) {
    throw new Error('This Mini f-puzzles export has Whisper lines that do not match its ruleset.')
  }
  if (!Array.isArray(value) || value.length > 128) throw new Error('This Mini f-puzzles export has invalid Whisper lines.')
  const rules: Extract<VariantRule, { type: 'whispers' }>[] = []
  for (const overlay of value) {
    if (!record(overlay) || Object.keys(overlay).some(key => !['lines', 'outlineC', 'width'].includes(key)) ||
      typeof overlay.outlineC !== 'string' || overlay.outlineC.toLowerCase() !== '#67e067' || overlay.width !== 0.25 ||
      !Array.isArray(overlay.lines) || !overlay.lines.length || overlay.lines.length > 128 - rules.length) {
      throw new Error('This Mini f-puzzles export has unsupported Whisper line styling.')
    }
    for (const path of overlay.lines) {
      if (!Array.isArray(path) || path.length < 2 || path.length > 16) {
        throw new Error('This Mini f-puzzles export has an invalid Whisper path.')
      }
      const cells = path.map(cell => fpCellIndex(cell, MINI_GRID.size))
      if (new Set(cells).size !== cells.length || cells.some((cell, index) => index > 0 &&
        Math.max(Math.abs(Math.floor(cell / 4) - Math.floor(cells[index - 1] / 4)), Math.abs(cell % 4 - cells[index - 1] % 4)) !== 1)) {
        throw new Error('This Mini f-puzzles export has an invalid Whisper path.')
      }
      rules.push({ type: 'whispers', cells, minDifference })
    }
  }
  return rules
}

function fpMiniXV(value: unknown, size: number): Extract<VariantRule, { type: 'xv' }>[] {
  if (!hasData(value)) return []
  if (!Array.isArray(value) || value.length > 2 * size * (size - 1)) {
    throw new Error('This 4 × 4 f-puzzles export has invalid V/X clues.')
  }
  const five: [number, number][] = []
  const ten: [number, number][] = []
  const seen = new Set<number>()
  for (const clue of value) {
    if (!record(clue) || Object.keys(clue).some(key => key !== 'cells' && key !== 'value') ||
      !Array.isArray(clue.cells) || clue.cells.length !== 2 || clue.value !== 'V' && clue.value !== 'X') {
      throw new Error('This 4 × 4 f-puzzles export has an invalid V/X clue.')
    }
    const cells = [fpCellIndex(clue.cells[0], size), fpCellIndex(clue.cells[1], size)] as [number, number]
    const rowDistance = Math.abs(Math.floor(cells[0] / size) - Math.floor(cells[1] / size))
    const columnDistance = Math.abs(cells[0] % size - cells[1] % size)
    if (cells[0] === cells[1] || rowDistance + columnDistance !== 1) {
      throw new Error('This 4 × 4 f-puzzles export has a V/X clue outside neighboring cells.')
    }
    const key = Math.min(cells[0], cells[1]) * size ** 2 + Math.max(cells[0], cells[1])
    if (seen.has(key)) throw new Error('This 4 × 4 f-puzzles export repeats a V/X clue.')
    seen.add(key)
    ;(clue.value === 'V' ? five : ten).push(cells)
  }
  if (!five.length && !ten.length) return []
  return [{ type: 'xv', ...(five.length && { five: { pairs: five } }), ...(ten.length && { ten: { pairs: ten } }) }]
}

function fpNineXV(value: unknown, negativeValue: unknown, size: number, declared: {
  xvFiveDeclared: boolean; xvTenDeclared: boolean; xvAllGivenDeclared: boolean
}): Extract<VariantRule, { type: 'xv' }>[] {
  const negativeFlags = negativeValue === undefined || negativeValue === null ? [] : negativeValue
  if (!Array.isArray(negativeFlags) || negativeFlags.length > 1 || negativeFlags.some(flag => flag !== 'xv')) {
    throw new Error('This f-puzzles export has unsupported negative rule settings.')
  }
  const negative = negativeFlags.includes('xv')
  const five: [number, number][] = []
  const ten: [number, number][] = []
  const seen = new Set<number>()
  if (hasData(value)) {
    if (!Array.isArray(value) || value.length > 2 * size * (size - 1)) {
      throw new Error('This f-puzzles export has invalid V/X clues.')
    }
    for (const clue of value) {
      if (!record(clue) || Object.keys(clue).some(key => key !== 'cells' && key !== 'value') ||
        !Array.isArray(clue.cells) || clue.cells.length !== 2 || clue.value !== 'V' && clue.value !== 'X') {
        throw new Error('This f-puzzles export has an invalid V/X clue.')
      }
      const cells = [fpCellIndex(clue.cells[0], size), fpCellIndex(clue.cells[1], size)] as [number, number]
      const rowDistance = Math.abs(Math.floor(cells[0] / size) - Math.floor(cells[1] / size))
      const columnDistance = Math.abs(cells[0] % size - cells[1] % size)
      if (cells[0] === cells[1] || rowDistance + columnDistance !== 1) {
        throw new Error('This f-puzzles export has a V/X clue outside neighboring cells.')
      }
      const key = Math.min(cells[0], cells[1]) * size ** 2 + Math.max(cells[0], cells[1])
      if (seen.has(key)) throw new Error('This f-puzzles export repeats a V/X clue.')
      seen.add(key)
      ;(clue.value === 'V' ? five : ten).push(cells)
    }
  }
  if (declared.xvFiveDeclared !== (five.length > 0) || declared.xvTenDeclared !== (ten.length > 0) ||
    declared.xvAllGivenDeclared !== negative) {
    throw new Error('This f-puzzles export has rules that do not match its V/X clues.')
  }
  if (!five.length && !ten.length && !negative) return []
  return [{ type: 'xv',
    ...((five.length || negative) && { five: { pairs: five, ...(negative && { negative: true }) } }),
    ...((ten.length || negative) && { ten: { pairs: ten, ...(negative && { negative: true }) } }),
  }]
}

function fpRulesetMissing(value: unknown) {
  return value === undefined || value === null || typeof value === 'string' && value.trim() === ''
}

function fpSixRuleset(value: unknown) {
  if (typeof value !== 'string') return
  const normalized = value.trim()
  if (/^(?:normal|standard)\s+(?:kropki(?:\s+6\s*[×x]\s*6)?|6\s*[×x]\s*6\s+kropki)\s+rules apply[.!]?$/i.test(normalized)) {
    return { declarationsText: 'Kropki rules apply', explicitStandardBoxes: false }
  }
  const explicitSixBySixBase = /^Place the digits 1 through 6 once in each row, column, and 2x3 box\.\s*/i.exec(normalized)
  if (explicitSixBySixBase) return { declarationsText: normalized.slice(explicitSixBySixBase[0].length), explicitStandardBoxes: true }
  if (/^(?:normal|standard)\s+irregular\b/i.test(value.trim())) return
  const match = /^(?:[-*•][ \t]*)?(?:normal|standard)(?: 6x6)?(?:\s+([\s\S]*?))?\s+sudoku rules apply[.!]?(?:\s*([\s\S]*))?$/i.exec(value.trim())
  if (!match) return
  const declarationsText = (match[1] ?? '') + ' ' + (match[2] ?? '')
  const cleanedDeclarations = declarationsText.replace(
    /^\s*\(Place a digit in each cell such that each row, column, and outlined region contains each digit from 1\s*[-–]\s*6 exactly once\.\)\s*/i,
    '',
  )
  return { declarationsText: cleanedDeclarations, explicitStandardBoxes: false }
}

function fpSixDeclaredCount(value: string) {
  const words: Record<string, number> = {
    one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  }
  const normalized = value.trim().toLowerCase()
  const count = words[normalized] ?? Number(normalized)
  if (!Number.isInteger(count) || count < 1 || count > 36) {
    throw new Error('This f-puzzles export has an invalid Palindrome path count.')
  }
  return count
}

function fpLinePaths(value: unknown, size: number, type: 'thermometer' | 'palindrome' | 'between', allowDiagonalThermometers = false): number[][] {
  const name = type === 'thermometer' ? 'thermometer' : type === 'palindrome' ? 'Palindrome' : 'Between Line'
  if (!Array.isArray(value) || value.length > 128) throw new Error('This f-puzzles export has invalid ' + name + ' clues.')
  const paths: number[][] = []
  for (const clue of value) {
    if (!record(clue) || Object.keys(clue).some(key => key !== 'lines') ||
      !Array.isArray(clue.lines) || clue.lines.length === 0) {
      throw new Error('This f-puzzles export has invalid ' + name + ' clues.')
    }
    for (const path of clue.lines) {
      const minimumPathLength = type === 'between' ? 3 : 2
      if (paths.length >= 128 || !Array.isArray(path) || path.length < minimumPathLength || path.length > size ** 2) {
        throw new Error('This f-puzzles export has an invalid ' + name + ' path.')
      }
      const cells = path.map(cell => fpCellIndex(cell, size))
      if (new Set(cells).size !== cells.length || cells.some((cell, index) => {
        if (index === 0) return false
        const previous = cells[index - 1]
        const rowDistance = Math.abs(Math.floor(cell / size) - Math.floor(previous / size))
        const columnDistance = Math.abs(cell % size - previous % size)
        return type === 'thermometer' && !allowDiagonalThermometers
          ? rowDistance + columnDistance !== 1
          : Math.max(rowDistance, columnDistance) !== 1
      })) {
        throw new Error('This f-puzzles export has an invalid ' + name + ' path.')
      }
      paths.push(cells)
    }
  }
  return paths
}

function fpSixNoRepeatCages(data: Record<string, unknown>, size: number): Extract<SizedConstraintRule, { type: 'extra-house' }>[] {
  const value = data.killercage
  if (!Array.isArray(value) || value.length === 0 || value.length > size ** 2) {
    throw new Error('This f-puzzles export has invalid no-repeat cages.')
  }
  return value.map((cage: unknown) => {
    if (!record(cage) || Object.keys(cage).some(key => key !== 'cells') || !Array.isArray(cage.cells)) {
      throw new Error('This f-puzzles export has an invalid no-repeat cage.')
    }
    const cells = cage.cells.map(cell => fpCellIndex(cell, size))
    if (cells.length !== size || new Set(cells).size !== size) {
      throw new Error('This f-puzzles export has a no-repeat cage that does not fill the grid with distinct cells.')
    }
    return { type: 'extra-house', cells }
  })
}

function fpSixLineOverlays(value: unknown, size: number, palindromes: readonly number[][]) {
  if (value === undefined || value === null) return
  if (!Array.isArray(value) || value.length > 128) {
    throw new Error('This f-puzzles export has unsupported line artwork.')
  }
  const canonicalPath = (cells: readonly number[]) => {
    const forward = cells.join(',')
    const reverse = [...cells].reverse().join(',')
    return forward < reverse ? forward : reverse
  }
  const knownPaths = new Set(palindromes.map(canonicalPath))
  const seenPaths = new Set<string>()
  for (const overlay of value) {
    if (!record(overlay) || Object.keys(overlay).some(key => !['lines', 'outlineC', 'width'].includes(key)) ||
      overlay.outlineC !== '#7A7A7A' || overlay.width !== 0.5 ||
      !Array.isArray(overlay.lines) || overlay.lines.length !== 1 || !Array.isArray(overlay.lines[0])) {
      throw new Error('This f-puzzles export has unsupported line artwork.')
    }
    const cells = overlay.lines[0].map(cell => fpCellIndex(cell, size))
    if (cells.length < 2 || cells.length > size ** 2 || new Set(cells).size !== cells.length ||
      cells.some((cell, index) => {
        if (index === 0) return false
        const previous = cells[index - 1]
        return Math.max(
          Math.abs(Math.floor(cell / size) - Math.floor(previous / size)),
          Math.abs(cell % size - previous % size),
        ) !== 1
      })) {
      throw new Error('This f-puzzles export has invalid line artwork.')
    }
    const key = canonicalPath(cells)
    if (!knownPaths.has(key) || seenPaths.has(key)) {
      throw new Error('This f-puzzles export has line artwork that is not a redundant Palindrome overlay.')
    }
    seenPaths.add(key)
  }
}

function fpMergeSixRegionSumPaths(paths: readonly number[][]) {
  const joined = paths.map(path => [...path])
  let changed = true
  while (changed) {
    changed = false
    outer: for (let first = 0; first < joined.length; first++) {
      const a = joined[first]
      if (a.length > 2 && a[0] === a.at(-1)) continue
      for (let second = first + 1; second < joined.length; second++) {
        const b = joined[second]
        if (b.length > 2 && b[0] === b.at(-1)) continue
        for (const left of [a, [...a].reverse()]) {
          for (const right of [b, [...b].reverse()]) {
            if (left.at(-1) !== right[0]) continue
            joined[first] = [...left, ...right.slice(1)]
            joined.splice(second, 1)
            changed = true
            break outer
          }
        }
      }
    }
  }
  const occupied = new Set<number>()
  for (const path of joined) {
    const closed = path.length > 2 && path[0] === path.at(-1)
    const cells = closed ? path.slice(0, -1) : path
    if (new Set(cells).size !== cells.length || cells.some(cell => {
      if (occupied.has(cell)) return true
      occupied.add(cell)
      return false
    })) throw new Error('This f-puzzles export has intersecting Region Sum paths.')
  }
  return joined
}

function fpSixColoredLines(
  value: unknown,
  declared: Readonly<Record<'whispers' | 'parity-line' | 'entropic' | 'region-sum', boolean>>,
  grid: { size: 6; boxRows: 2; boxColumns: 3 } | { size: 6; boxRows: 3; boxColumns: 2 },
) {
  const lineTypes = new Map<string, 'whispers' | 'parity-line' | 'entropic' | 'region-sum'>([
    ['#66ff66', 'whispers'],
    ['#ff3333', 'parity-line'],
    ['#eeee00', 'entropic'],
    ['#7777ff', 'region-sum'],
  ])
  const rules: SizedConstraintRule[] = []
  const otherLines: unknown[] = []
  const regionSumPaths: number[][] = []
  const counts = { whispers: 0, 'parity-line': 0, entropic: 0, 'region-sum': 0 }
  if (value === undefined || value === null) value = []
  if (!Array.isArray(value) || value.length > 128) {
    throw new Error('This f-puzzles export has unsupported colored line clues.')
  }
  for (const overlay of value) {
    if (!record(overlay)) throw new Error('This f-puzzles export has an invalid colored line.')
    const color = typeof overlay.outlineC === 'string' ? overlay.outlineC.toLowerCase() : ''
    const type = lineTypes.get(color)
    if (!type) {
      otherLines.push(overlay)
      continue
    }
    if (Object.keys(overlay).some(key => !['lines', 'outlineC', 'width'].includes(key)) ||
      overlay.width !== 0.3 || !Array.isArray(overlay.lines) || overlay.lines.length === 0 ||
      overlay.lines.length > 128 - counts.whispers - counts['parity-line'] - counts.entropic - counts['region-sum']) {
      throw new Error('This f-puzzles export has invalid colored line metadata.')
    }
    for (const path of overlay.lines) {
      if (!Array.isArray(path) || path.length < (type === 'entropic' ? 3 : 2) ||
        path.length > (type === 'region-sum' ? 37 : 36)) {
        throw new Error('This f-puzzles export has an invalid colored line path.')
      }
      const cells = path.map(cell => fpCellIndex(cell, 6))
      const closed = type === 'region-sum' && cells.length > 2 && cells[0] === cells.at(-1)
      const uniqueCells = closed ? cells.slice(0, -1) : cells
      if (new Set(uniqueCells).size !== uniqueCells.length || cells.some((cell, index) => {
        if (index === 0) return false
        const previous = cells[index - 1]
        return Math.max(
          Math.abs(Math.floor(cell / 6) - Math.floor(previous / 6)),
          Math.abs(cell % 6 - previous % 6),
        ) !== 1
      })) {
        throw new Error('This f-puzzles export has an invalid colored line path.')
      }
      counts[type]++
      if (type === 'whispers') rules.push({ type, cells, minDifference: 3 })
      else if (type === 'parity-line') rules.push({ type, cells })
      else if (type === 'entropic') rules.push({ type, cells, groups: [[1, 2], [3, 4], [5, 6]] })
      else regionSumPaths.push(cells)
    }
  }
  for (const type of ['whispers', 'parity-line', 'entropic', 'region-sum'] as const) {
    if (declared[type] !== (counts[type] > 0)) {
      throw new Error('This f-puzzles export has colored line metadata that does not match its ruleset.')
    }
  }
  for (const path of fpMergeSixRegionSumPaths(regionSumPaths)) {
    const closed = path.length > 2 && path[0] === path.at(-1)
    const cells = closed ? path.slice(0, -1) : path
    if (new Set(cells.map(cell => gridRegionIndex(grid, cell))).size < 2) {
      throw new Error('This f-puzzles Region Sum path does not cross a box border.')
    }
    const normalized = closedRegionSumCells(cells, [path], cell => gridRegionIndex(grid, cell))
    rules.push({ type: 'region-sum', cells: normalized, ...(closed || normalized !== cells ? { segments: [path] } : {}) })
  }
  return { rules, otherLines }
}

function fpEightThermometerArtwork(lineValue: unknown, circleValue: unknown, size: number, paths: readonly number[][]) {
  const canonicalPath = (cells: readonly number[]) => {
    const forward = cells.join(',')
    const reverse = [...cells].reverse().join(',')
    return forward < reverse ? forward : reverse
  }
  const knownPaths = new Set(paths.map(canonicalPath))
  if (hasData(lineValue)) {
    if (!Array.isArray(lineValue) || lineValue.length !== knownPaths.size) {
      throw new Error('This 8 × 8 f-puzzles export has unsupported line artwork.')
    }
    const seenPaths = new Set<string>()
    for (const overlay of lineValue) {
      if (!record(overlay) || Object.keys(overlay).some(key => !['lines', 'outlineC', 'width'].includes(key)) ||
        overlay.outlineC !== undefined && typeof overlay.outlineC !== 'string' ||
        overlay.width !== undefined && (typeof overlay.width !== 'number' || !Number.isFinite(overlay.width) || overlay.width <= 0) ||
        !Array.isArray(overlay.lines) || overlay.lines.length !== 1) {
        throw new Error('This 8 × 8 f-puzzles export has unsupported line artwork.')
      }
      const overlayPaths = fpLinePaths([{ lines: overlay.lines }], size, 'thermometer', true)
      const key = canonicalPath(overlayPaths[0])
      if (!knownPaths.has(key) || seenPaths.has(key)) {
        throw new Error('This 8 × 8 f-puzzles export has line artwork that does not match a thermometer.')
      }
      seenPaths.add(key)
    }
    if (seenPaths.size !== knownPaths.size) {
      throw new Error('This 8 × 8 f-puzzles export has incomplete thermometer line artwork.')
    }
  }

  const knownBulbs = new Set(paths.map(path => path[0]))
  if (hasData(circleValue)) {
    if (!Array.isArray(circleValue) || circleValue.length !== knownBulbs.size) {
      throw new Error('This 8 × 8 f-puzzles export has unsupported circle artwork.')
    }
    const seenBulbs = new Set<number>()
    for (const circle of circleValue) {
      if (!record(circle) || Object.keys(circle).some(key => !['cells', 'baseC', 'outlineC', 'fontC', 'width', 'height'].includes(key)) ||
        !Array.isArray(circle.cells) || circle.cells.length !== 1 ||
        ['baseC', 'outlineC', 'fontC'].some(key => circle[key] !== undefined && typeof circle[key] !== 'string') ||
        ['width', 'height'].some(key => circle[key] !== undefined &&
          (typeof circle[key] !== 'number' || !Number.isFinite(circle[key]) || circle[key] <= 0))) {
        throw new Error('This 8 × 8 f-puzzles export has unsupported circle artwork.')
      }
      const bulb = fpCellIndex(circle.cells[0], size)
      if (!knownBulbs.has(bulb) || seenBulbs.has(bulb)) {
        throw new Error('This 8 × 8 f-puzzles export has a circle that does not match a thermometer bulb.')
      }
      seenBulbs.add(bulb)
    }
    if (seenBulbs.size !== knownBulbs.size) {
      throw new Error('This 8 × 8 f-puzzles export has incomplete thermometer bulb artwork.')
    }
  }
}

function fpParityData(data: Record<string, unknown>, size: number) {
  const oddRules = fpParity(data.odd, 'odd', size)
  const evenRules = fpParity(data.even, 'even', size)
  const conflict = oddRules.some(odd => odd.type === 'parity' && evenRules.some(even => even.type === 'parity' &&
    odd.cells.some(cell => even.cells.includes(cell))))
  if (conflict) throw new Error('This f-puzzles export has Odd and Even clues that mark the same cell.')
  return { oddRules, evenRules, rules: [...oddRules, ...evenRules] }
}

function requireParityMetadata(data: Record<string, unknown>, size: number, declarations: { oddDeclared: boolean; evenDeclared: boolean }) {
  if (!declarations.oddDeclared && !declarations.evenDeclared) return fpParityData(data, size)
  const parity = fpParityData(data, size)
  if (declarations.oddDeclared !== Boolean(parity.oddRules.length) || declarations.evenDeclared !== Boolean(parity.evenRules.length)) {
    throw new Error('This f-puzzles export has Odd/Even metadata that does not match its clues.')
  }
  return parity
}

type FPBooleanRule = Extract<VariantRule, { type: 'anti-knight' | 'anti-king' | 'extra-house' | 'non-consecutive' }>

function fpSizedBooleanRules(data: Record<string, unknown>, size: number, boxRows: number, boxColumns: number): FPBooleanRule[] {
  const fields = [
    ['antiknight', 'Anti-Knight'], ['antiking', 'Anti-King'],
    ['disjointgroups', 'Disjoint Groups'], ['nonconsecutive', 'Non-Consecutive'],
  ] as const
  for (const [field, name] of fields) {
    if (data[field] !== undefined && typeof data[field] !== 'boolean') {
      throw new Error(`This f-puzzles export has an invalid ${name} flag.`)
    }
  }

  const rules: FPBooleanRule[] = []
  if (data.antiknight === true) rules.push({ type: 'anti-knight' })
  if (data.antiking === true) rules.push({ type: 'anti-king' })
  if (data.disjointgroups === true) {
    const boxesAcross = size / boxColumns
    for (let position = 0; position < size; position++) {
      const cells = Array.from({ length: size }, (_, box) => {
        const row = Math.floor(box / boxesAcross) * boxRows + Math.floor(position / boxColumns)
        const column = box % boxesAcross * boxColumns + position % boxColumns
        return row * size + column
      })
      rules.push({ type: 'extra-house', cells })
    }
  }
  if (data.nonconsecutive === true) rules.push({ type: 'non-consecutive' })
  return rules
}

const FP_DECORATIVE_JIGSAW_KILLER_CAGES = [
  { size: 5, title: 'Irregular killer sudokus: 5x5', author: 'Aron Lidé (Aspartagcus)', count: 8, cells: [7, 8] },
  { size: 6, title: 'Irregular killer sudokus: 6x6', author: 'Aron Lidé (Aspartagcus)', count: 6, cells: [0, 1, 2] },
] as const

function fpDecorativeJigsawKillerCages(data: Record<string, unknown>, size: number): Set<string> {
  // The author confirms these unsummed outlines in the 5×5 and 6×6 puzzles are decorative.
  const source = FP_DECORATIVE_JIGSAW_KILLER_CAGES.find(candidate =>
    candidate.size === size && candidate.title === data.title && candidate.author === data.author &&
    Array.isArray(data.killercage) && data.killercage.length === candidate.count)
  return new Set(source ? [source.cells.join(',')] : [])
}

function fpSizedKillerCages(data: Record<string, unknown>, size: number, decorativeCages = new Set<string>()): Extract<SizedConstraintRule, { type: 'killer-cages' }>[] {
  const value = data.killercage
  if (value === undefined || value === null) return []
  if (!Array.isArray(value) || value.length > size ** 2) throw new Error('This f-puzzles export has invalid Killer cages.')
  const cages = value.flatMap((cage: unknown) => {
    if (!record(cage) || Object.keys(cage).some(key => key !== 'cells' && key !== 'value') || !Array.isArray(cage.cells)) {
      throw new Error('This f-puzzles export has an invalid Killer cage.')
    }
    const cells = cage.cells.map(cell => fpCellIndex(cell, size))
    const shape = [...cells].sort((a, b) => a - b).join(',')
    if (cage.value === undefined && decorativeCages.delete(shape)) return []
    if (!/^[0-9]{1,2}$/.test(String(cage.value))) throw new Error('This f-puzzles export has a Killer cage without a valid sum.')
    return { cells, sum: Number(cage.value) }
  })
  return cages.length ? [{ type: 'killer-cages', cages }] : []
}

function fpOutsidePoint(value: unknown, size: number) {
  const match = typeof value === 'string' ? /^R(0|[1-9]\d?)C(0|[1-9]\d?)$/i.exec(value) : null
  if (!match) throw new Error('This f-puzzles export has an invalid outside clue cell.')
  const row = Number(match[1]) - 1
  const column = Number(match[2]) - 1
  const inside = row >= 0 && row < size && column >= 0 && column < size
  if (inside || row < -1 || row > size || column < -1 || column > size) {
    throw new Error('This f-puzzles export has an invalid outside clue cell.')
  }
  return { row, column }
}

function fpClueSum(value: unknown, minimum: number, maximum: number, name: string) {
  const sum = typeof value === 'number' && Number.isSafeInteger(value) ? value
    : typeof value === 'string' && /^(?:0|[1-9]\d*)$/.test(value) ? Number(value) : NaN
  if (!Number.isSafeInteger(sum) || sum < minimum || sum > maximum) {
    throw new Error(`This f-puzzles export has an invalid ${name} clue.`)
  }
  return sum
}

function fpSandwichClues(value: unknown, size: number): Extract<VariantRule, { type: 'sandwich' }>[] {
  if (!hasData(value)) return []
  if (!Array.isArray(value) || value.length > 4 * size) throw new Error('This f-puzzles export has invalid Sandwich clues.')
  const seen = new Set<string>()
  return value.map(clue => {
    if (!record(clue) || Object.keys(clue).some(key => key !== 'cell' && key !== 'value')) {
      throw new Error('This f-puzzles export has an invalid Sandwich clue.')
    }
    const { row, column } = fpOutsidePoint(clue.cell, size)
    const key = `${row}:${column}`
    if (seen.has(key)) throw new Error('This f-puzzles export repeats a Sandwich clue cell.')
    seen.add(key)
    let direction: 'north' | 'east' | 'south' | 'west'
    let cells: number[]
    if (row === -1 && column >= 0 && column < size) {
      direction = 'south'
      cells = Array.from({ length: size }, (_, index) => index * size + column)
    } else if (row === size && column >= 0 && column < size) {
      direction = 'north'
      cells = Array.from({ length: size }, (_, index) => (size - 1 - index) * size + column)
    } else if (column === -1 && row >= 0 && row < size) {
      direction = 'east'
      cells = Array.from({ length: size }, (_, index) => row * size + index)
    } else if (column === size && row >= 0 && row < size) {
      direction = 'west'
      cells = Array.from({ length: size }, (_, index) => row * size + size - 1 - index)
    } else {
      throw new Error('This f-puzzles export has a Sandwich clue outside a row or column.')
    }
    const sum = fpClueSum(clue.value, 0, size * (size - 1) / 2 - 1, 'Sandwich')
    return { type: 'sandwich', direction, cells, sum }
  })
}

const FP_LITTLE_KILLER_RAYS = {
  UR: { direction: 'north-east', rowStep: -1, columnStep: 1 },
  DR: { direction: 'south-east', rowStep: 1, columnStep: 1 },
  DL: { direction: 'south-west', rowStep: 1, columnStep: -1 },
  UL: { direction: 'north-west', rowStep: -1, columnStep: -1 },
} as const

function fpLittleKillerClues(value: unknown, size: number): Extract<VariantRule, { type: 'little-killer' }>[] {
  if (!hasData(value)) return []
  if (!Array.isArray(value) || value.length > 128) throw new Error('This f-puzzles export has invalid Little Killer clues.')
  const seen = new Set<string>()
  return value.map(clue => {
    if (!record(clue) || Object.keys(clue).some(key => !['cell', 'cells', 'direction', 'value'].includes(key)) ||
      !Array.isArray(clue.cells) || clue.cells.length === 0 || clue.cells.length > size) {
      throw new Error('This f-puzzles export has an invalid Little Killer clue.')
    }
    const { row, column } = fpOutsidePoint(clue.cell, size)
    const ray = typeof clue.direction === 'string' && Object.hasOwn(FP_LITTLE_KILLER_RAYS, clue.direction)
      ? FP_LITTLE_KILLER_RAYS[clue.direction as keyof typeof FP_LITTLE_KILLER_RAYS] : undefined
    if (!ray) throw new Error('This f-puzzles export has an invalid Little Killer direction.')
    const key = `${row}:${column}:${clue.direction}`
    if (seen.has(key)) throw new Error('This f-puzzles export repeats a Little Killer ray.')
    seen.add(key)
    const expected: number[] = []
    for (let r = row + ray.rowStep, c = column + ray.columnStep;
      r >= 0 && r < size && c >= 0 && c < size;
      r += ray.rowStep, c += ray.columnStep) expected.push(r * size + c)
    const cells = clue.cells.map(cell => fpCellIndex(cell, size))
    if (!expected.length || cells.length !== expected.length || cells.some((cell, index) => cell !== expected[index])) {
      throw new Error('This f-puzzles export has an incomplete or invalid Little Killer ray.')
    }
    const sum = fpClueSum(clue.value, 1, size ** 2, 'Little Killer')
    return { type: 'little-killer', direction: ray.direction, cells, sum }
  })
}

function fpXSumTextClues(data: Record<string, unknown>, size: number, declared: boolean, textSize: number): Extract<SizedConstraintRule, { type: 'x-sum' }>[] {
  const present = hasData(data.text)
  if (declared !== present) throw new Error('This f-puzzles export has X-Sum rules that do not match its text clues.')
  if (!present) return []
  if (!Array.isArray(data.text) || data.text.length > 4 * size) {
    throw new Error('This f-puzzles export has invalid X-Sum text clues.')
  }
  const seen = new Set<string>()
  return data.text.map(clue => {
    if (!record(clue) || Object.keys(clue).length !== 4 ||
      Object.keys(clue).some(key => !['cells', 'value', 'fontC', 'size'].includes(key)) ||
      !Array.isArray(clue.cells) || clue.cells.length !== 1 || clue.fontC !== '#000000' || clue.size !== textSize) {
      throw new Error('This f-puzzles export has an unsupported X-Sum text clue.')
    }
    const { row, column } = fpOutsidePoint(clue.cells[0], size)
    const key = `${row}:${column}`
    if (seen.has(key)) throw new Error('This f-puzzles export repeats an X-Sum text clue.')
    seen.add(key)
    let direction: 'north' | 'east' | 'south' | 'west'
    let cells: number[]
    if (row === -1 && column >= 0 && column < size) {
      direction = 'south'
      cells = Array.from({ length: size }, (_, index) => index * size + column)
    } else if (row === size && column >= 0 && column < size) {
      direction = 'north'
      cells = Array.from({ length: size }, (_, index) => (size - 1 - index) * size + column)
    } else if (column === -1 && row >= 0 && row < size) {
      direction = 'east'
      cells = Array.from({ length: size }, (_, index) => row * size + index)
    } else if (column === size && row >= 0 && row < size) {
      direction = 'west'
      cells = Array.from({ length: size }, (_, index) => row * size + size - 1 - index)
    } else {
      throw new Error('This f-puzzles X-Sum clue must sit beside a row or column.')
    }
    const sum = fpClueSum(clue.value, 1, size * (size + 1) / 2, 'X-Sum')
    return { type: 'x-sum', direction, cells, sum }
  })
}

function fpCloneRules(data: Record<string, unknown>, size: number): Extract<VariantRule, { type: 'clone' }>[] {
  if (data.clone === undefined) return []
  if (!Array.isArray(data.clone)) throw new Error('This f-puzzles export has invalid Clone clues.')
  return data.clone.flatMap(clue => {
    if (!record(clue) || Object.keys(clue).some(key => key !== 'cells' && key !== 'cloneCells') ||
      !Array.isArray(clue.cells) || !clue.cells.length || !Array.isArray(clue.cloneCells) || clue.cells.length !== clue.cloneCells.length) {
      throw new Error('This f-puzzles export has invalid Clone clues.')
    }
    const copies = clue.cloneCells.map(cell => fpCellIndex(cell, size))
    const original = clue.cells.map(cell => fpCellIndex(cell, size))
    if (new Set(original).size !== original.length || new Set(copies).size !== copies.length) {
      throw new Error('This f-puzzles export has invalid Clone clues.')
    }
    if (original.every((cell, index) => cell === copies[index])) return []
    if (original.some((cell, index) => cell === copies[index])) throw new Error('This f-puzzles export has invalid Clone clues.')
    return [{ type: 'clone' as const, groups: original.map((cell, index) => [cell, copies[index]]) }]
  })
}

function fpKropkiCounterCells(value: unknown, shape: 'square' | 'circle', size: number) {
  if (!Array.isArray(value) || value.length === 0 || value.length > size ** 2) {
    throw new Error('This Kropki Counter export must show every square and circle marker.')
  }
  const cells = value.map(marker => {
    if (!record(marker) || Object.keys(marker).length !== 6 ||
      Object.keys(marker).some(key => !['cells', 'baseC', 'outlineC', 'fontC', 'width', 'height'].includes(key)) ||
      !Array.isArray(marker.cells) || marker.cells.length !== 1 || marker.width !== 0.5 || marker.height !== 0.5 ||
      typeof marker.baseC !== 'string' || !/^#ffffff$/i.test(marker.baseC) ||
      typeof marker.outlineC !== 'string' || !/^#000000$/i.test(marker.outlineC) ||
      typeof marker.fontC !== 'string' || !/^#000000$/i.test(marker.fontC)) {
      throw new Error(`This f-puzzles ${shape} is not a Kropki Counter marker.`)
    }
    return fpCellIndex(marker.cells[0], size)
  })
  if (new Set(cells).size !== cells.length) throw new Error(`This f-puzzles export repeats a Kropki Counter ${shape}.`)
  return cells
}

function antiSumFromClause(clause: string, size: number) {
  const match = FP_ANTI_SUM.exec(clause.trim())
  if (match) {
    const sum = Number(match[2])
    if (sum >= 2 && sum <= 2 * size && (match[1] === undefined || Number(match[1]) === sum)) return sum
  }
  const noSum = FP_JIGSAW_NO_SUM.exec(clause.trim())
  if (noSum) {
    const sum = Number(noSum[2])
    if (Number(noSum[1]) === sum && sum >= 2 && sum <= 2 * size) return sum
  }
}

function fpJigsawWhispers(value: unknown, size: number, minDifference: number | undefined): SizedConstraintRule[] {
  if (!hasData(value)) return []
  if (minDifference === undefined || !Number.isInteger(minDifference) || minDifference < 1 || minDifference >= size) {
    throw new Error('This f-puzzles export has Whisper lines that do not match its ruleset.')
  }
  if (!Array.isArray(value) || value.length > 128) throw new Error('This f-puzzles export has invalid Whisper lines.')
  const rules: SizedConstraintRule[] = []
  for (const overlay of value) {
    if (!record(overlay) || Object.keys(overlay).some(key => !['lines', 'outlineC', 'width'].includes(key)) ||
      typeof overlay.outlineC !== 'string' || !/^#[\da-f]{6}(?:[\da-f]{2})?$/i.test(overlay.outlineC) ||
      typeof overlay.width !== 'number' || !Number.isFinite(overlay.width) || overlay.width <= 0 || overlay.width > 2 ||
      !Array.isArray(overlay.lines) || !overlay.lines.length || overlay.lines.length > 128 - rules.length) {
      throw new Error('This f-puzzles export has unsupported Whisper line styling.')
    }
    for (const path of overlay.lines) {
      if (!Array.isArray(path) || path.length < 2 || path.length > size ** 2) {
        throw new Error('This f-puzzles export has an invalid Whisper path.')
      }
      const cells = path.map(cell => fpCellIndex(cell, size))
      if (new Set(cells).size !== cells.length || cells.some((cell, index) =>
        index > 0 && !gridCellsShareEdgeOrCorner(cells[index - 1], cell, size))) {
        throw new Error('This f-puzzles export has an invalid Whisper path.')
      }
      rules.push({ type: 'whispers', cells, minDifference })
    }
  }
  return rules
}

function fpJigsawCircleRules(value: unknown, size: number, oddDeclared: boolean, sameParityDotDeclared: boolean): SizedConstraintRule[] {
  if (!hasData(value)) {
    if (oddDeclared) throw new Error('This f-puzzles export has Odd Circle rules that do not match its clues.')
    if (sameParityDotDeclared) throw new Error('This f-puzzles export has same-parity dot rules without matching clues.')
    return []
  }
  if (!Array.isArray(value) || value.length > size ** 2 + 2 * size * (size - 1)) {
    throw new Error('This f-puzzles export has invalid circle clues.')
  }
  const oddCells: number[] = []
  const sameParityDots: [number, number][] = []
  const seenOddCells = new Set<number>()
  const seenDots = new Set<string>()
  for (const circle of value) {
    if (!record(circle) || Object.keys(circle).some(key =>
      !['cells', 'baseC', 'outlineC', 'fontC', 'width', 'height'].includes(key)) ||
      !Array.isArray(circle.cells) || circle.cells.length < 1 || circle.cells.length > 2 ||
      ['baseC', 'outlineC', 'fontC'].some(key => circle[key] !== undefined && typeof circle[key] !== 'string') ||
      ['width', 'height'].some(key => circle[key] !== undefined &&
        (typeof circle[key] !== 'number' || !Number.isFinite(circle[key]) || circle[key] <= 0))) {
      throw new Error('This f-puzzles export has an invalid circle clue.')
    }
    if (circle.cells.length === 1) {
      if (!oddDeclared) throw new Error('This f-puzzles export has circle clues without matching Odd Circle rules.')
      const cell = fpCellIndex(circle.cells[0], size)
      if (seenOddCells.has(cell)) throw new Error('This f-puzzles export repeats an Odd Circle clue.')
      seenOddCells.add(cell)
      oddCells.push(cell)
      continue
    }

    if (!sameParityDotDeclared) throw new Error('This f-puzzles export has circle clues without matching same-parity dot rules.')
    if (typeof circle.baseC !== 'string' || circle.baseC.toLowerCase() !== '#c4c4c4' ||
      typeof circle.outlineC !== 'string' || circle.outlineC.toLowerCase() !== '#000000' ||
      typeof circle.fontC !== 'string' || circle.fontC.toLowerCase() !== '#000000' || circle.width !== 0.3 || circle.height !== 0.3) {
      throw new Error('This f-puzzles export has an unsupported same-parity dot style.')
    }
    const cells = circle.cells.map(cell => fpCellIndex(cell, size)) as [number, number]
    const rowDistance = Math.abs(Math.floor(cells[0] / size) - Math.floor(cells[1] / size))
    const columnDistance = Math.abs(cells[0] % size - cells[1] % size)
    if (rowDistance + columnDistance !== 1) {
      throw new Error('This f-puzzles export has a same-parity dot outside neighboring cells.')
    }
    const key = [cells[0], cells[1]].sort((left, right) => left - right).join(':')
    if (seenDots.has(key)) throw new Error('This f-puzzles export repeats a same-parity dot.')
    seenDots.add(key)
    sameParityDots.push([Math.min(...cells), Math.max(...cells)])
  }
  if (oddDeclared && !oddCells.length) throw new Error('This f-puzzles export has Odd Circle rules that do not match its clues.')
  if (sameParityDotDeclared && !sameParityDots.length) {
    throw new Error('This f-puzzles export has same-parity dot rules without matching clues.')
  }
  return [
    ...(oddCells.length ? [{ type: 'parity' as const, cells: oddCells, parity: 'odd' as const }] : []),
    ...sameParityDots.map(cells => ({ type: 'same-parity-line' as const, cells })),
  ]
}
function fpFortressCells(data: Record<string, unknown>, size: number): number[] | undefined {
  const fortress = jigsawRuleClauses(data.ruleset).slice(1).filter(clause => FP_FORTRESS_DESCRIPTION.test(clause))
  if (!fortress.length) return
  if (fortress.length !== 1 || !Array.isArray(data.maximum) || !data.maximum.length) {
    throw new Error('This Fortress puzzle needs Maximum cells.')
  }
  const cells = new Set<number>()
  for (const clue of data.maximum) {
    if (!record(clue) || Object.keys(clue).length !== 1 || !Object.hasOwn(clue, 'cell')) {
      throw new Error('This Fortress puzzle has an invalid Maximum clue.')
    }
    const cell = fpCellIndex(clue.cell, size)
    if (cells.has(cell)) throw new Error('This Fortress puzzle repeats a Maximum clue.')
    cells.add(cell)
  }
  return [...cells]
}

function fpSuccessMessage(data: Record<string, unknown>) {
  if (data.successMessage !== undefined && typeof data.successMessage !== 'string') return false
  const cages = fpNonFogCages(data.cage)
  if (!cages.length) return true
  return typeof data.successMessage === 'string' && cages.every(cage =>
    record(cage) && Object.keys(cage).length === 4 && cage.value === `msgcorrect: ${data.successMessage}` &&
    cage.outlineC === '#ffffff00' && cage.fontC === '#ffffff00' &&
    Array.isArray(cage.cells) && cage.cells.length === 1 && cage.cells[0] === 'R1C1')
}

const FP_MOUNT_ELBRUS_RULES = [
  'Sudoku: Each row, column, and region indicated by thick borders in the grid must contain the digits 1 to 9 once each.',
  'Killer cages: An area surrounded by a dashed line is a killer cage. Digits in a cage cannot repeat, and they sum to the number in the upper left corner.',
  'Doublers: Nine cells in the grid are doublers. A digit in such a cell counts as double its value towards killer cage sums. There is exactly one doubler in each row, column, and box, and they form a set of the digits 1 to 9.',
]

function fpMountElbrus(data: Record<string, unknown>) {
  if (data.title !== 'Mount Elbrus' || data.author !== 'Qodec' || data.successMessage !== undefined ||
    typeof data.ruleset !== 'string') return false
  const rules = data.ruleset.replace(/\r\n?/g, '\n').split('\n')
    .map(line => line.trim().replace(/^(?:[-*•]|\d+[.)])\s*/, '')).filter(Boolean)
  return rules.length === FP_MOUNT_ELBRUS_RULES.length && rules.every((rule, index) => rule === FP_MOUNT_ELBRUS_RULES[index])
}

function fpMountElbrusCages(data: Record<string, unknown>) {
  const cageLabels = fpNonFogCages(data.cage)
  if (!Array.isArray(data.grid) || data.grid.length !== 9 || cageLabels.length !== 13 ||
    !Array.isArray(data.killercage) || data.killercage.length !== 2 ||
    !Array.isArray(data.solution) || data.solution.length !== 81 || !data.solution.every(digit => /^[1-9]$/.test(String(digit)))) {
    throw new Error('This Mount Elbrus export is missing its Killer cage labels or authored solution.')
  }
  const cages = cageLabels.map((raw) => {
    if (!record(raw) || Object.keys(raw).length !== 4 || !['cells', 'value', 'outlineC', 'fontC'].every(key => Object.hasOwn(raw, key)) ||
      raw.outlineC !== '#000000' || raw.fontC !== '#000000' || typeof raw.value !== 'string' || !/^[1-9]\d?$/.test(raw.value) ||
      Number(raw.value) > 54 ||
      !Array.isArray(raw.cells) || raw.cells.length < 1 || raw.cells.length > 9) {
      throw new Error('This Mount Elbrus export has an unsupported Killer cage label.')
    }
    const cells = raw.cells.map(cell => fpCellIndex(cell, 9))
    if (new Set(cells).size !== cells.length || Math.min(...cells) !== cells[0]) {
      throw new Error('This Mount Elbrus export has a repeated cell or misplaced Killer cage label.')
    }
    return { cells, sum: Number(raw.value) }
  })
  const occupied = new Set<number>()
  for (const cage of cages) for (const cell of cage.cells) {
    if (occupied.has(cell)) throw new Error('This Mount Elbrus export overlaps Killer cages.')
    occupied.add(cell)
  }
  const cageShapes = cages.map(cage => [...cage.cells].sort((a, b) => a - b).join(','))
  const outlines = data.killercage.map((raw) => {
    if (!record(raw) || Object.keys(raw).length !== 1 || !Array.isArray(raw.cells) || raw.cells.length < 1) {
      throw new Error('This Mount Elbrus export has an unsupported Killer cage outline.')
    }
    const cells = raw.cells.map(cell => fpCellIndex(cell, 9))
    if (new Set(cells).size !== cells.length) throw new Error('This Mount Elbrus export repeats a Killer cage outline cell.')
    return [...cells].sort((a, b) => a - b).join(',')
  })
  if (new Set(outlines).size !== 2 || outlines.some(shape => !cageShapes.includes(shape))) {
    throw new Error('This Mount Elbrus export has cage outlines that do not match its labels.')
  }
  for (let cell = 0; cell < 81; cell++) {
    const row = data.grid[Math.floor(cell / 9)]
    if (!Array.isArray(row) || row.length !== 9) throw new Error('This Mount Elbrus export has an invalid grid.')
    const source = row[cell % 9]
    if (!record(source) || source.given === true || source.value !== undefined ||
      source.region !== undefined && source.region !== standardRegion(cell)) {
      throw new Error('This Mount Elbrus export has givens or nonstandard regions.')
    }
  }
  return cages
}

const FP_DISABLED_LOGIC = new Set(['tuples', 'pointing', 'fishes', 'wings', 'aic', 'contradictions'])

function fpDisabledLogic(value: unknown) {
  return value === undefined || Array.isArray(value) && value.length <= FP_DISABLED_LOGIC.size &&
    value.every((option, index) => typeof option === 'string' && FP_DISABLED_LOGIC.has(option) && value.indexOf(option) === index)
}

const FP_TRUE_CANDIDATE_OPTIONS = new Set(['colored', 'logical'])

function fpTrueCandidateOptions(value: unknown) {
  return value === undefined || Array.isArray(value) && value.length <= FP_TRUE_CANDIDATE_OPTIONS.size &&
    value.every((option, index) => typeof option === 'string' && FP_TRUE_CANDIDATE_OPTIONS.has(option) && value.indexOf(option) === index)
}

function fpJigsawMetadata(data: Record<string, unknown>, hasAntiSum: boolean) {
  if (data.highlightConflicts !== undefined && typeof data.highlightConflicts !== 'boolean') return false
  if (hasData(data.xv)) return false
  if (hasData(data.negative)) {
    const flags = data.negative
    if (!(hasAntiSum && Array.isArray(data.xv) && Array.isArray(flags) && flags.length === 1 && flags[0] === 'xv')) return false
  }
  return fpSuccessMessage(data)
}

function fpRowColumnSum(data: Record<string, unknown>, clauses: readonly string[], size: number): SizedConstraintRule | undefined {
  const statements = clauses.map(clause => FP_ROW_COLUMN_SUM.exec(clause)).filter(match => match !== null)
  if (statements.length === 0 && !hasData(data.rectangle)) return
  if (statements.length !== 1 || data.rectangle !== undefined && !Array.isArray(data.rectangle)) {
    throw new Error('This f-puzzles export has unsupported rectangles or diamond rules.')
  }
  const rectangles = Array.isArray(data.rectangle) ? data.rectangle : []
  const pairs = rectangles.map(mark => {
    if (!record(mark) || Object.keys(mark).length !== 7 || !Array.isArray(mark.cells) || mark.cells.length !== 2 ||
      mark.width !== 0.25 || mark.height !== 0.25 || mark.angle !== 45 ||
      mark.baseC !== '#000000' || mark.outlineC !== '#000000' || mark.fontC !== '#000000') {
      throw new Error('This f-puzzles export has a rectangle that the app cannot read as a diamond.')
    }
    return [fpCellIndex(mark.cells[0], size), fpCellIndex(mark.cells[1], size)] as const
  })
  return { type: 'row-column-sum', pairs, ...(statements[0][1] && { requireUnmarked: true }) }
}

function fromFPuzzlesNabnerSixBySix(
  data: Record<string, unknown>,
  givens: string,
  fog: FogDefinition | undefined,
  nabnerRuleset: { blackKropki: boolean },
): ImportResult {
  if (data.nabner === undefined || hasData(data.ratio) !== nabnerRuleset.blackKropki) {
    throw new Error('This f-puzzles export has rule metadata that does not match its ruleset.')
  }
  if (!fpSuccessMessage(data)) throw new Error('This f-puzzles export has unsupported cages alongside Nabner lines.')
  const grid = { size: 6, boxRows: 2, boxColumns: 3 } as const
  const rules: SizedConstraintRule[] = fpNabnerRules(data, 6)
  if (nabnerRuleset.blackKropki) {
    rules.push({ type: 'kropki', ratioTwo: { pairs: fpNabnerBlackKropki(data, 6) } })
  }
  if (!isSizedRuleList(rules, grid)) throw new Error('This f-puzzles export has invalid sized rules.')
  const solution = Array.isArray(data.solution) && data.solution.length === 36 &&
    data.solution.every(digit => /^[1-6]$/.test(String(digit)))
    ? data.solution.map(String).join('') : undefined
  return { givens, grid, sizedRules: rules, ...(fog && { sizedFog: fog }),
    ...(typeof data.title === 'string' && data.title.trim() && { title: data.title.trim().slice(0, 72) }),
    ...(typeof data.author === 'string' && data.author.trim() && { sizedAuthor: data.author.trim().slice(0, 72) }),
    ...(solution && { authoredSolution: solution }) }
}

function fromFPuzzlesSixBySix(data: Record<string, unknown>, givens: string, fog?: FogDefinition): ImportResult | undefined {
  const nabnerRuleset = fpNabnerRuleset(data.ruleset)
  if (nabnerRuleset) return fromFPuzzlesNabnerSixBySix(data, givens, fog, nabnerRuleset)
  const rulesetMissing = fpRulesetMissing(data.ruleset)
  const sourceRuleset = rulesetMissing ? { declarationsText: '', explicitStandardBoxes: false } : fpSixRuleset(data.ruleset)
  const hasRegionMetadata = Array.isArray(data.grid) && data.grid.flat().some(cell => record(cell) && cell.region !== undefined)
  if (!sourceRuleset || !Array.isArray(data.grid) || hasRegionMetadata && sourceRuleset.explicitStandardBoxes !== true) return
  const grid = sourceRuleset.explicitStandardBoxes
    ? { size: 6, boxRows: 3, boxColumns: 2 } as const
    : { size: 6, boxRows: 2, boxColumns: 3 } as const
  if (rulesetMissing && Object.entries(data).some(([key, value]) =>
    hasData(value) && !FPUZZLES_SIX_NO_RULESET_FIELDS.has(key))) {
    throw new Error('This f-puzzles export has extra clues without rules text.')
  }

  const killerDeclarations = sourceRuleset.declarationsText.match(/Killer: Digits in cages cannot repeat and must sum to the total given\.?/ig) ?? []
  const noRepeatCageDeclarations = sourceRuleset.declarationsText.match(/Digits inside the cages may not repeat\.?/ig) ?? []
  if (killerDeclarations.length > 1 || noRepeatCageDeclarations.length > 1 ||
    killerDeclarations.length + noRepeatCageDeclarations.length > 1) {
    throw new Error('This f-puzzles export contains repeated or invalid Killer rules text.')
  }
  const killerDeclared = killerDeclarations.length === 1
  const noRepeatCagesDeclared = noRepeatCageDeclarations.length === 1
  const thermometerDeclarations = sourceRuleset.declarationsText.match(FP_SIX_THERMOMETER_RULE) ?? []
  const palindromeDeclarations = Array.from(sourceRuleset.declarationsText.matchAll(FP_SIX_PALINDROME_RULE))
  const xSumDeclarations = sourceRuleset.declarationsText.match(FP_SIX_X_SUM_RULE) ?? []
  const whispersDeclarations = sourceRuleset.declarationsText.match(FP_SIX_WHISPERS_RULE) ?? []
  const parityLineDeclarations = sourceRuleset.declarationsText.match(FP_SIX_PARITY_LINE_RULE) ?? []
  const entropicLineDeclarations = sourceRuleset.declarationsText.match(FP_SIX_ENTROPIC_LINE_RULE) ?? []
  const regionSumDeclarations = sourceRuleset.declarationsText.match(FP_SIX_REGION_SUM_RULE) ?? []
  if (thermometerDeclarations.length > 1 || palindromeDeclarations.length > 1 || xSumDeclarations.length > 1 ||
    whispersDeclarations.length > 1 || parityLineDeclarations.length > 1 || entropicLineDeclarations.length > 1 || regionSumDeclarations.length > 1) {
    throw new Error('This f-puzzles export contains repeated or invalid rules text.')
  }
  const thermometerDeclared = thermometerDeclarations.length === 1
  const palindromeDeclaredCount = palindromeDeclarations.length ? fpSixDeclaredCount(palindromeDeclarations[0][1]) : 0
  const xSumsDeclared = xSumDeclarations.length === 1
  const remainder = sourceRuleset.declarationsText
    .replace(/Killer: Digits in cages cannot repeat and must sum to the total given\.?/ig, ' ')
    .replace(/Digits inside the cages may not repeat\.?/ig, ' ')
    .replace(FP_SIX_THERMOMETER_RULE, ' ')
    .replace(FP_SIX_PALINDROME_RULE, ' ')
    .replace(FP_SIX_X_SUM_RULE, ' ')
    .replace(FP_SIX_WHISPERS_RULE, ' ')
    .replace(FP_SIX_PARITY_LINE_RULE, ' ')
    .replace(FP_SIX_ENTROPIC_LINE_RULE, ' ')
    .replace(FP_SIX_REGION_SUM_RULE, ' ')
  const kropki = fpKropkiRuleset(remainder)
  if (!kropki) throw new Error('This f-puzzles export contains repeated or invalid Kropki rules text.')
  const parsedParity = fpParityDeclarations(kropki.remainder)
  if (!parsedParity) throw new Error('This f-puzzles export contains custom rules text. Import requires rules the app can read from the board.')
  const declarations = parsedParity.remainder
    .replace(/^[ \t]*[-*•][ \t]*/gm, ' ')
    .replace(/anti[\s-]+knight/ig, 'anti-knight')
    .replace(/anti[\s-]+king/ig, 'anti-king')
    .replace(/disjoint[\s-]+groups/ig, 'disjoint-groups')
    .replace(/non[\s-]*consecutive/ig, 'non-consecutive')
    .replace(/Grey regions are clones, and must contain the same digits in the same relative positions\.?/ig, 'clone')
    .replace(/\b(?:additionally|in addition|and)\b/ig, ' ')
    .replace(/[,.!:;]/g, ' ').toLowerCase().split(/\s+/).filter(Boolean)
  if (declarations.some((rule, index) => !['arrows', 'anti-knight', 'anti-king', 'disjoint-groups', 'non-consecutive', 'clone'].includes(rule) || declarations.indexOf(rule) !== index)) {
    throw new Error('This f-puzzles export contains custom rules text. Import requires rules the app can read from the board.')
  }
  const booleanRules = fpSizedBooleanRules(data, 6, grid.boxRows, grid.boxColumns)
  const hasAntiKnight = data.antiknight === true
  const hasAntiKing = data.antiking === true
  const hasDisjointGroups = data.disjointgroups === true
  const hasNonConsecutive = data.nonconsecutive === true
  const hasArrows = hasData(data.arrow)
  const hasKillerCages = hasData(data.killercage)
  const parity = requireParityMetadata(data, 6, parsedParity)
  const xSumClues = fpXSumTextClues(data, 6, xSumsDeclared, 0.5)
  const thermometerPaths = hasData(data.thermometer) ? fpLinePaths(data.thermometer, 6, 'thermometer') : []
  const palindromePaths = hasData(data.palindrome) ? fpLinePaths(data.palindrome, 6, 'palindrome') : []
  const coloredLines = fpSixColoredLines(data.line, {
    whispers: whispersDeclarations.length === 1,
    'parity-line': parityLineDeclarations.length === 1,
    entropic: entropicLineDeclarations.length === 1,
    'region-sum': regionSumDeclarations.length === 1,
  }, grid)
  if (thermometerDeclared !== Boolean(thermometerPaths.length) || palindromeDeclaredCount !== palindromePaths.length) {
    throw new Error('This f-puzzles export has line metadata that does not match its clues.')
  }
  fpSixLineOverlays(coloredLines.otherLines, 6, palindromePaths)
  if (!rulesetMissing && (declarations.includes('anti-knight') && !hasAntiKnight ||
    declarations.includes('anti-king') && !hasAntiKing ||
    declarations.includes('disjoint-groups') && !hasDisjointGroups ||
    declarations.includes('non-consecutive') && !hasNonConsecutive ||
    hasArrows !== declarations.includes('arrows') ||
    (killerDeclared || noRepeatCagesDeclared) !== hasKillerCages ||
    declarations.includes('clone') && !hasData(data.clone))) {
    throw new Error('This f-puzzles export has rule metadata that does not match its ruleset.')
  }

  const rules: SizedConstraintRule[] = fpCloneRules(data, 6)
  rules.push(...booleanRules)
  rules.push(...parity.rules)
  rules.push(...fpDotRules(data, 6, kropki))
  rules.push(...xSumClues)
  rules.push(...coloredLines.rules)
  if (killerDeclared) rules.push(...fpSizedKillerCages(data, 6))
  if (noRepeatCagesDeclared) rules.push(...fpSixNoRepeatCages(data, 6))
  if (hasArrows) {
    if (!Array.isArray(data.arrow) || data.arrow.length > 128) throw new Error('This f-puzzles export has invalid Arrows.')
    let shaftCount = 0
    for (const arrow of data.arrow) {
      if (!record(arrow) || Object.keys(arrow).some(key => key !== 'lines' && key !== 'cells') ||
        !Array.isArray(arrow.cells) || arrow.cells.length !== 1 || !Array.isArray(arrow.lines) ||
        arrow.lines.length < 1 || arrow.lines.length > 128 - shaftCount) {
        throw new Error('This f-puzzles export has an invalid Arrow.')
      }
      const circle = fpCellIndex(arrow.cells[0], 6)
      for (const line of arrow.lines) {
        if (!Array.isArray(line) || line.length < 2 || line.length > 36) {
          throw new Error('This f-puzzles export has an invalid Arrow.')
        }
        const path = line.map(cell => fpCellIndex(cell, 6))
        const directedPath = path[0] === circle ? path : path[path.length - 1] === circle ? path.slice().reverse() : undefined
        if (!directedPath || directedPath.slice(1).includes(circle) || new Set(directedPath).size !== directedPath.length ||
          directedPath.some((cell, index) => index > 0 &&
            Math.max(Math.abs(Math.floor(cell / 6) - Math.floor(directedPath[index - 1] / 6)), Math.abs(cell % 6 - directedPath[index - 1] % 6)) !== 1)) {
          throw new Error('This f-puzzles export has an invalid Arrow path.')
        }
        rules.push({ type: 'arrow', circle, cells: directedPath.slice(1) })
      }
      shaftCount += arrow.lines.length
    }
  }
  for (const cells of thermometerPaths) rules.push({ type: 'thermometer', cells })
  for (const cells of palindromePaths) rules.push({ type: 'palindrome', cells })

  if (!isSizedRuleList(rules, grid)) throw new Error('This f-puzzles export has invalid sized rules.')
  const solution = Array.isArray(data.solution) && data.solution.length === 36 &&
    data.solution.every(digit => /^[1-6]$/.test(String(digit)))
    ? data.solution.map(String).join('') : undefined
  return { givens, grid, sizedRules: rules, ...(fog && { sizedFog: fog }),
    ...(typeof data.title === 'string' && data.title.trim() && { title: data.title.trim().slice(0, 72) }),
    ...(typeof data.author === 'string' && data.author.trim() && { sizedAuthor: data.author.trim().slice(0, 72) }),
    ...(solution && { authoredSolution: solution }) }
}

function fpJigsawArrows(value: unknown, size: number): Extract<VariantRule, { type: 'arrow' }>[] {
  if (!hasData(value)) return []
  if (!Array.isArray(value) || value.length > 128) throw new Error('This f-puzzles export has invalid Arrows.')
  const rules: Extract<VariantRule, { type: 'arrow' }>[] = []
  for (const arrow of value) {
    if (!record(arrow) || Object.keys(arrow).some(key => key !== 'lines' && key !== 'cells') ||
      !Array.isArray(arrow.cells) || arrow.cells.length !== 1 || !Array.isArray(arrow.lines) || !arrow.lines.length ||
      arrow.lines.length > 128 || rules.length + arrow.lines.length > 128 ||
      arrow.lines.some(line => !Array.isArray(line) || line.length < 2 || line.length > size ** 2)) {
      throw new Error('This f-puzzles export has an invalid Arrow.')
    }
    const circle = fpCellIndex(arrow.cells[0], size)
    for (const line of arrow.lines as unknown[][]) {
      const path = line.map(cell => fpCellIndex(cell, size))
      const startsAtCircle = path[0] === circle
      const endsAtCircle = path[path.length - 1] === circle
      const directedPath = startsAtCircle && !endsAtCircle ? path
        : endsAtCircle && !startsAtCircle ? path.slice().reverse() : undefined
      if (!directedPath || directedPath.slice(1).includes(circle) || new Set(directedPath).size !== directedPath.length ||
        directedPath.some((cell, index) => index > 0 &&
          Math.max(Math.abs(Math.floor(cell / size) - Math.floor(directedPath[index - 1] / size)),
            Math.abs(cell % size - directedPath[index - 1] % size)) !== 1)) {
        throw new Error('This f-puzzles export has an invalid Arrow path.')
      }
      rules.push({ type: 'arrow', circle, cells: directedPath.slice(1) })
    }
  }
  return rules
}

function fpJigsawQuadruples(value: unknown, size: number): SizedConstraintRule[] {
  if (!hasData(value)) return []
  if (!Array.isArray(value) || value.length > 128) throw new Error('This f-puzzles export has invalid Quadruples.')
  return value.map(clue => {
    if (!record(clue) || Object.keys(clue).some(key => key !== 'cells' && key !== 'values') ||
      !Array.isArray(clue.cells) || clue.cells.length !== 4 ||
      !Array.isArray(clue.values) || clue.values.length < 1 || clue.values.length > 4) {
      throw new Error('This f-puzzles export has an invalid Quadruple.')
    }
    const cells = clue.cells.map(cell => fpCellIndex(cell, size))
    const rows = [...new Set(cells.map(cell => Math.floor(cell / size)))].sort((a, b) => a - b)
    const columns = [...new Set(cells.map(cell => cell % size))].sort((a, b) => a - b)
    if (new Set(cells).size !== 4 || rows.length !== 2 || columns.length !== 2 ||
      rows[1] - rows[0] !== 1 || columns[1] - columns[0] !== 1) {
      throw new Error('This f-puzzles export has a Quadruple that does not touch four surrounding cells.')
    }
    const topLeft = rows[0] * size + columns[0]
    const expectedCells = [topLeft, topLeft + 1, topLeft + size, topLeft + size + 1]
    if (cells.some(cell => !expectedCells.includes(cell))) {
      throw new Error('This f-puzzles export has a Quadruple that does not touch four surrounding cells.')
    }
    const digits = clue.values.map(digit => typeof digit === 'number' && Number.isInteger(digit) && digit >= 1 && digit <= size
      ? digit : NaN)
    if (digits.some(Number.isNaN)) throw new Error('This f-puzzles export has an invalid Quadruple digit.')
    return { type: 'quadruple', topLeft, digits }
  })
}

function fpJigsawInequalities(value: unknown, size: number): SizedConstraintRule[] {
  if (!hasData(value)) return []
  if (!Array.isArray(value) || value.length > 128) throw new Error('This f-puzzles export has invalid inequality clues.')
  return value.map(clue => {
    if (!record(clue) || Object.keys(clue).some(key => !['cells', 'value', 'fontC', 'size', 'angle'].includes(key)) ||
      Object.keys(clue).length !== 5 || !Array.isArray(clue.cells) || clue.cells.length !== 2 ||
      !['<', '>'].includes(String(clue.value)) || clue.fontC !== '#000000' || clue.size !== 0.65 ||
      ![0, 90, 180, 270].includes(Number(clue.angle))) {
      throw new Error('This f-puzzles export has an inequality clue that the app cannot read.')
    }
    const [first, second] = clue.cells.map(cell => fpCellIndex(cell, size))
    const firstRow = Math.floor(first / size), firstColumn = first % size
    const secondRow = Math.floor(second / size), secondColumn = second % size
    const angle = Number(clue.angle)
    const horizontal = firstRow === secondRow && Math.abs(firstColumn - secondColumn) === 1
    const vertical = firstColumn === secondColumn && Math.abs(firstRow - secondRow) === 1
    if (horizontal !== (angle % 180 === 0) || vertical !== (angle % 180 === 90)) {
      throw new Error('This f-puzzles export has an inequality symbol that does not match its cells.')
    }
    const symbol = clue.value
    const reverse = angle === 180 || angle === 270
    const lessAtFirst = symbol === '<' !== reverse
    const less = lessAtFirst ? first : second
    const greater = lessAtFirst ? second : first
    return { type: 'inequality', less, greater }
  })
}

function fpUsesBoxRegionDefaults(grid: unknown, size: 4 | 6) {
  if (!Array.isArray(grid) || grid.length !== size) return false
  const valid = (fallback: (cell: number) => number) => {
    const regions: number[][] = Array.from({ length: size }, () => [])
    let index = 0
    for (const row of grid) {
      if (!Array.isArray(row) || row.length !== size) return false
      for (const cell of row) {
        if (!record(cell)) return false
        const label = cell.region === undefined ? fallback(index) : cell.region
        if (typeof label !== 'number' || !Number.isInteger(label) || label < 0 || label >= size) return false
        regions[label].push(index++)
      }
    }
    return isJigsawGrid({ size, regions })
  }
  const rowRegionsValid = valid(cell => Math.floor(cell / size))
  const boxGrid = size === 4
    ? { size: 4, boxRows: 2, boxColumns: 2 } as const
    : { size: 6, boxRows: 2, boxColumns: 3 } as const
  const boxRegionsValid = valid(cell => gridRegionIndex(boxGrid, cell))
  return !rowRegionsValid && boxRegionsValid
}

function fromFPuzzlesJigsaw(data: Record<string, unknown>, size: 3 | 4 | 5 | 6 | 7 | 8, labels: readonly unknown[], givens: string, fog?: FogDefinition): ImportResult {
  const regions: number[][] = Array.from({ length: size }, () => [])
  for (const [cell, label] of labels.entries()) {
    if (typeof label !== 'number' || !Number.isInteger(label) || label < 0 || label >= size) {
      throw new Error('This f-puzzles export has invalid region labels.')
    }
    regions[label].push(cell)
  }
  const grid = { size, regions }
  if (!isJigsawGrid(grid)) throw new Error(jigsawLayoutError(size))
  const [base, ...clauses] = jigsawRuleClauses(data.ruleset)
  const kropkiClauses = clauses.filter(clause => fpKropkiRuleset(clause)?.hasRules)
  const kropkiDeclarations = fpKropkiRuleset(kropkiClauses.join(' ')) ?? FP_NO_KROPKI_DECLARATIONS
  const rules: SizedConstraintRule[] = []
  const killerDeclarations = clauses.filter(clause => FP_JIGSAW_KILLER.test(clause))
  const killerRules = fpSizedKillerCages(data, size, fpDecorativeJigsawKillerCages(data, size))
  if (killerDeclarations.length > 1 || Boolean(killerDeclarations.length) !== Boolean(killerRules.length)) {
    throw new Error('This f-puzzles export has Killer rules that do not match its cages.')
  }
  const whisperDeclarations = clauses.flatMap(clause => {
    const match = FP_JIGSAW_WHISPERS.exec(clause)
    return match ? [Number(match[1])] : []
  })
  if (whisperDeclarations.length > 1) throw new Error('This f-puzzles export has repeated Whisper rules text.')
  const whispers = fpJigsawWhispers(data.line, size, whisperDeclarations[0])
  if (Boolean(whisperDeclarations.length) !== Boolean(whispers.length)) {
    throw new Error('This f-puzzles export has Whisper rules that do not match its clues.')
  }
  const circleDeclarations = clauses.filter(clause => FP_JIGSAW_ODD_CIRCLE.test(clause))
  if (circleDeclarations.length > 1) throw new Error('This f-puzzles export has repeated Odd Circle rules text.')
  const sameParityDotDeclarationCount = clauses.reduce((count, clause) => count + fpJigsawSameParityDotRuleCount(clause), 0)
  if (sameParityDotDeclarationCount > 1) throw new Error('This f-puzzles export has repeated same-parity dot rules text.')
  const circleRules = fpJigsawCircleRules(data.circle, size, circleDeclarations.length === 1, sameParityDotDeclarationCount === 1)
  const quadrupleDeclarations = clauses.filter(clause => FP_JIGSAW_QUADRUPLE.test(clause))
  const inequalityDeclarations = clauses.filter(clause => FP_JIGSAW_INEQUALITY.test(clause))
  const quadruples = fpJigsawQuadruples(data.quadruple, size)
  const inequalities = fpJigsawInequalities(data.text, size)
  if (quadrupleDeclarations.length > 1 || Boolean(quadrupleDeclarations.length) !== Boolean(quadruples.length) ||
    inequalityDeclarations.length > 1 || Boolean(inequalityDeclarations.length) !== Boolean(inequalities.length)) {
    throw new Error('This f-puzzles export has rules that do not match its Quadruple and inequality clues.')
  }
  rules.push(...quadruples, ...inequalities)
  rules.push(...killerRules, ...whispers, ...circleRules)
  const arrowDeclarations = clauses.filter(clause => FP_JIGSAW_ARROW.test(clause) || FP_JIGSAW_NATURAL_ARROW.test(clause))
  if (arrowDeclarations.length > 1 || Boolean(arrowDeclarations.length) !== hasData(data.arrow)) {
    throw new Error('This f-puzzles export has Arrow metadata that does not match its ruleset.')
  }
  rules.push(...fpJigsawArrows(data.arrow, size))
  for (const key of ['diagonal+', 'diagonal-']) {
    if (data[key] !== undefined && typeof data[key] !== 'boolean') {
      throw new Error('This f-puzzles export has an invalid diagonal.')
    }
  }
  const diagonalDeclarations = clauses.filter(clause => FP_JIGSAW_BOTH_DIAGONALS.test(clause))
  const hasAntiDiagonal = data['diagonal+'] === true
  const hasMainDiagonal = data['diagonal-'] === true
  const hasBothDiagonals = diagonalDeclarations.length === 1
  if (diagonalDeclarations.length > 1 || hasAntiDiagonal !== hasBothDiagonals || hasMainDiagonal !== hasBothDiagonals) {
    throw new Error('This f-puzzles export has diagonal metadata that does not match its ruleset.')
  }
  if (hasAntiDiagonal) rules.push({ type: 'diagonal', diagonal: 'anti' })
  if (hasMainDiagonal) rules.push({ type: 'diagonal', diagonal: 'main' })
  const parityDeclarations = fpParityDeclarations(jigsawRuleClauses(data.ruleset).slice(1).join(' '))
  if (!parityDeclarations) throw new Error('This f-puzzles export has repeated Odd/Even rules text.')
  const parity = requireParityMetadata(data, size, parityDeclarations)
  rules.push(...parity.rules)
  rules.push(...fpDotRules(data, size, kropkiDeclarations))
  const fortressCells = fpFortressCells(data, size)
  if (fortressCells) rules.push({ type: 'maximum', cells: fortressCells, ignoreMarkedNeighbors: true, shaded: true })
  rules.push(...fpCloneRules(data, size))
  if (hasData(data.thermometer)) {
    if (!Array.isArray(data.thermometer)) throw new Error('This f-puzzles export has invalid thermometers.')
    for (const clue of data.thermometer) {
      if (!record(clue) || Object.keys(clue).some(key => key !== 'lines') || !Array.isArray(clue.lines) || !clue.lines.length) {
        throw new Error('This f-puzzles export has invalid thermometers.')
      }
      for (const path of clue.lines) {
        if (!Array.isArray(path)) throw new Error('This f-puzzles export has an invalid thermometer path.')
        rules.push({ type: 'thermometer', cells: path.map(cell => fpCellIndex(cell, size)) })
      }
    }
  }
  if (data.antiknight !== undefined && typeof data.antiknight !== 'boolean') {
    throw new Error('This f-puzzles export has an invalid Anti-Knight flag.')
  }
  const antiKnightClauses = clauses.filter(clause => FP_JIGSAW_ANTI_KNIGHT.test(clause))
  const hasAntiKnight = data.antiknight === true
  const antiKnightInBase = FP_JIGSAW_ANTI_KNIGHT_BASE.test(base)
  const antiKnightDeclared = antiKnightInBase || antiKnightClauses.length === 1
  if (antiKnightClauses.length > 1 || antiKnightInBase && antiKnightClauses.length > 0 || hasAntiKnight !== antiKnightDeclared) {
    throw new Error('This f-puzzles export has Anti-Knight metadata that does not match its ruleset.')
  }
  if (hasAntiKnight) rules.push({ type: 'anti-knight' })
  const antiSums = clauses.map(clause => antiSumFromClause(clause, size)).filter(sum => sum !== undefined)
  if (!fpJigsawMetadata(data, antiSums.length > 0)) throw new Error('This f-puzzles export includes unsupported XV rules or cages.')
  const diamonds = fpRowColumnSum(data, clauses, size)
  if (diamonds) rules.push(diamonds)
  for (const sum of new Set(antiSums)) rules.push({ type: 'anti-sum', sum })
  if (clauses.some(clause => FP_JIGSAW_THERMOMETER.test(clause)) && !rules.some(rule => rule.type === 'thermometer') ||
    clauses.some(clause => FP_JIGSAW_DOTS.test(clause)) && !rules.some(rule => rule.type === 'labeled-dots') ||
    !isSizedRuleList(rules, grid)) {
    throw new Error('This f-puzzles export has missing or invalid clues.')
  }
  const title = typeof data.title === 'string' ? data.title.trim().slice(0, 72) : ''
  const author = typeof data.author === 'string' ? data.author.trim().slice(0, 72) : ''
  const authoredSolution = Array.isArray(data.solution) && data.solution.every(digit =>
    (typeof digit === 'number' && Number.isInteger(digit) || typeof digit === 'string' && /^[1-8]$/.test(digit)) &&
    Number(digit) >= 1 && Number(digit) <= size)
    ? data.solution.map(String).join('') : undefined
  return { givens, grid, sizedRules: rules, ...(fog && { sizedFog: fog }), ...(title && { title }), ...(author && { sizedAuthor: author }),
    ...(authoredSolution?.length === size ** 2 && { authoredSolution }) }
}

function jigsawRuleClauses(text: unknown) {
  const source = typeof text === 'string'
    ? text.trim().replace(/\n\s*Inspired by https:\/\/logic-masters\.de\/Raetselportal\/Raetsel\/zeigen\.php\?id=\w+\s*$/i, '')
    : ''
  const numberedSource = source.replace(/^[❶❷❸❹❺❻❼❽❾❿]\s*/u, '')
  const digitsBase = /^irregular ([34567])\s*[×x]\s*\1 sudoku rules apply:\s*the digits 1[-–]\1 must appear exactly once in every row, column and region\.?\s*([\s\S]*)$/i.exec(numberedSource)
  if (digitsBase) {
    const clauses = digitsBase[2].trim().split(/\n(?=[❷❸❹❺❻❼❽❾❿])|\n\s*\n/u)
      .map(clause => clause.trim().replace(/^[❷❸❹❺❻❼❽❾❿]\s*/u, '').replace(/\s+/g, ' ')
        .replace(/Cells separated by a\s*-\s*white dot contain consecutive digits\.?/i,
          'Digits separated by a white dot contain consecutive digits.')
        .replace(/-\s*black dot contain digits with a 1:2 ratio\.?/i,
          'Digits separated by a black dot have the ratio 1:2.'))
      .filter(Boolean)
    return ['Normal irregular ' + digitsBase[1] + 'x' + digitsBase[1] + ' Sudoku rules apply.', ...clauses]
  }
  const naturalBase = /^(normal|standard) irregular ([34567])\s*[×x]\s*\2 sudoku rules apply, i\.e\. each row, column and region has to contain the digits from 1 to ([34567])\.\s*([\s\S]*)$/i.exec(source)
  if (naturalBase && naturalBase[2] === naturalBase[3]) {
    const clauses = naturalBase[4].trim().split(/(?<=\.)\s+(?=[A-Z])/u).filter(Boolean)
    return [`${naturalBase[1]} irregular ${naturalBase[2]}x${naturalBase[2]} Sudoku rules apply.`, ...clauses]
  }
  return source ? source.split(/\n\s*\n|\n(?=\s*(?:-\s|🎲))/u)
    .map(line => line.trim().replace(/^[❶❷❸❹❺❻❼❽❾❿]\s*/, '').replace(/^🎲\s*/u, '').replace(/^-\s+/, '').replace(/\s+/g, ' ')) : []
}

function fpJigsawSameParityDotRuleCount(text: string) {
  return text.match(new RegExp(FP_JIGSAW_SAME_PARITY_DOT.source, 'ig'))?.length ?? 0
}

function fpJigsawSameParityDotRuleset(text: string) {
  if (fpJigsawSameParityDotRuleCount(text) !== 1) return false
  const remainingText = text.replace(new RegExp(FP_JIGSAW_SAME_PARITY_DOT.source, 'ig'), ' ')
  const kropki = fpKropkiRuleset(remainingText)
  const remainder = kropki?.hasRules ? kropki.remainder : remainingText
  return !remainder.replace(/\b(?:additionally|in addition|and|also)\b/ig, '').replace(/[\s.,;:()*\-–—]/g, '')
}

function knownJigsawRuleset(text: string, size: number) {
  const [base, ...clauses] = jigsawRuleClauses(text)
  const match = FP_JIGSAW_BASE.exec(base) ?? FP_JIGSAW_ANTI_KNIGHT_BASE.exec(base)
  const sizes = match?.slice(1).filter(value => value !== undefined)
  const standardFive = size === 5 && /^(?:normal|standard) 5\s*[×x]\s*5 sudoku rules apply[.!]?$/i.test(base)
  const standardSeven = size === 7 && /^(?:normal|standard)\s*\(7\s*[×x]\s*7\)\s+sudoku rules apply[.!]?$/i.test(base)
  return (standardFive || standardSeven || !!sizes?.length && sizes.every(value => Number(value) === size)) && clauses.every(clause => {
    const parity = fpParityDeclarations(clause)
    const parityClause = parity && (parity.oddDeclared || parity.evenDeclared) &&
      !parity.remainder.replace(/\b(?:additionally|in addition|and)\b/ig, '').replace(/[\s.,;:()\-–—]/g, '')
    const kropki = fpKropkiRuleset(clause)
    const kropkiClause = kropki?.hasRules && !kropki.remainder.replace(/\b(?:additionally|in addition|and|also)\b/ig, '').replace(/[\s.,;:()*\-–—]/g, '')
    const sameParityDotClause = fpJigsawSameParityDotRuleset(clause)
    return FP_JIGSAW_ANTI_KNIGHT.test(clause) || FP_JIGSAW_THERMOMETER.test(clause) || FP_JIGSAW_ARROW.test(clause) || FP_JIGSAW_NATURAL_ARROW.test(clause) ||
      FP_JIGSAW_BOTH_DIAGONALS.test(clause) || FP_JIGSAW_DOTS.test(clause) || kropkiClause || FP_ROW_COLUMN_SUM.test(clause) ||
      FP_FORTRESS_DESCRIPTION.test(clause) || antiSumFromClause(clause, size) !== undefined || FP_JIGSAW_KILLER.test(clause) ||
      FP_JIGSAW_WHISPERS.test(clause) || FP_JIGSAW_ODD_CIRCLE.test(clause) || parityClause || sameParityDotClause ||
      FP_JIGSAW_QUADRUPLE.test(clause) || FP_JIGSAW_INEQUALITY.test(clause)
  })
}

function nineRuleset(value: unknown): {
  thermometersDeclared: boolean; minStep?: 2 | 3; whispersMinDifference?: number; dutchWhispersMinDifference?: number
  minimumMaximumDeclared: boolean; sameParityLineDeclared: boolean; regionSumDeclared: boolean; betweenLinesDeclared: boolean; zipperDeclared: boolean; copycatDeclared: boolean; arrowsDeclared: boolean; twoDigitArrowsDeclared: boolean
  pillArrowDigits: (2 | 3)[]; palindromeCount?: number; palindromesDeclared: boolean; antiKnightDeclared: boolean; tenLinesDeclared: boolean
  oddDeclared: boolean; evenDeclared: boolean; antiKropkiDeclared: boolean; disjointGroupsDeclared: boolean
  quadruplesDeclared: boolean; killerDeclared: boolean; countingCirclesDeclared: boolean; xSumsDeclared: boolean
  xvFiveDeclared: boolean; xvTenDeclared: boolean; xvAllGivenDeclared: boolean; kropki: FPKropkiDeclarations
} | undefined {
  if (value === undefined || value === null || value === '') {
    return { thermometersDeclared: false, arrowsDeclared: false, twoDigitArrowsDeclared: false, pillArrowDigits: [], palindromesDeclared: false, antiKnightDeclared: false,
      oddDeclared: false, evenDeclared: false, antiKropkiDeclared: false, disjointGroupsDeclared: false, quadruplesDeclared: false, killerDeclared: false, xSumsDeclared: false,
      xvFiveDeclared: false, xvTenDeclared: false, xvAllGivenDeclared: false, countingCirclesDeclared: false, tenLinesDeclared: false,
      minimumMaximumDeclared: false, sameParityLineDeclared: false, regionSumDeclared: false, betweenLinesDeclared: false, zipperDeclared: false, copycatDeclared: false, kropki: FP_NO_KROPKI_DECLARATIONS }
  }
  if (typeof value !== 'string') return
  let text = value.replace(/\r\n?/g, '\n').replace(/^[ \t]*(?:[•*]|-|\d+[.)])[ \t]*/gm, '')
    .replace(/\s+/g, ' ').trim().replace(/^Happy New Year!\s*/i, '').replace(/^In this Odd\/Even Sudoku,\s*/i, '')
  if (!text || PLAIN_RULES.test(text)) {
    return { thermometersDeclared: false, arrowsDeclared: false, twoDigitArrowsDeclared: false, pillArrowDigits: [], palindromesDeclared: false, antiKnightDeclared: false,
      oddDeclared: false, evenDeclared: false, antiKropkiDeclared: false, disjointGroupsDeclared: false, quadruplesDeclared: false, killerDeclared: false, xSumsDeclared: false,
      xvFiveDeclared: false, xvTenDeclared: false, xvAllGivenDeclared: false, countingCirclesDeclared: false, tenLinesDeclared: false,
      minimumMaximumDeclared: false, sameParityLineDeclared: false, regionSumDeclared: false, betweenLinesDeclared: false, zipperDeclared: false, copycatDeclared: false, kropki: FP_NO_KROPKI_DECLARATIONS }
  }
  const descriptionIntro = FP_NINE_DESCRIPTION_INTRO.exec(text)
  const introducedRules = descriptionIntro?.[1] ?? ''
  if (descriptionIntro) text = text.slice(descriptionIntro[0].length)
  const base = FP_NINE_BASE.exec(text) ?? FP_NINE_CLASSIC_BASE.exec(text) ?? FP_NINE_DESCRIPTION_BASE.exec(text) ?? FP_NINE_SUDOKU_BASE.exec(text)
  if (!base) return
  let remainder = text.slice(base[0].length).trim()
  const tenLineDeclarations = remainder.match(FP_NINE_TEN_LINES_RULE) ?? []
  remainder = remainder.replace(FP_NINE_TEN_LINES_RULE, '')
  remainder = remainder.replace(FP_NINE_LINES_HEADER, '')
  const whisperDeclarations: number[] = []
  remainder = remainder.replace(FP_NINE_WHISPERS_RULE, (_rule, existingDifference: string | undefined, sourceDifference: string | undefined) => {
    whisperDeclarations.push(Number(existingDifference ?? sourceDifference))
    return ''
  })
  const dutchWhisperDeclarations: number[] = []
  remainder = remainder.replace(FP_NINE_DUTCH_WHISPERS_RULE, (_rule, difference: string) => {
    dutchWhisperDeclarations.push(Number(difference))
    return ''
  })
  const minimumMaximumDeclarations = remainder.match(FP_NINE_MINIMUM_MAXIMUM_RULE) ?? []
  remainder = remainder.replace(FP_NINE_MINIMUM_MAXIMUM_RULE, '')
  const sameParityLineDeclarations = remainder.match(FP_NINE_SAME_PARITY_LINE_RULE) ?? []
  remainder = remainder.replace(FP_NINE_SAME_PARITY_LINE_RULE, '')
  const regionSumDeclarations = remainder.match(FP_NINE_REGION_SUM_RULE) ?? []
  remainder = remainder.replace(FP_NINE_REGION_SUM_RULE, '')
  const betweenLineDeclarations = remainder.match(FP_NINE_BETWEEN_LINE_RULE) ?? []
  remainder = remainder.replace(FP_NINE_BETWEEN_LINE_RULE, '')
  const zipperDeclarations = remainder.match(FP_NINE_ZIPPER_RULE) ?? []
  remainder = remainder.replace(FP_NINE_ZIPPER_RULE, '')
  const zipperLineDeclarations = remainder.match(FP_NINE_ZIPPER_LINE_RULE) ?? []
  remainder = remainder.replace(FP_NINE_ZIPPER_LINE_RULE, '')
  const zipperDeclarations = remainder.match(FP_NINE_ZIPPER_RULE) ?? []
  remainder = remainder.replace(FP_NINE_ZIPPER_RULE, '')
  if (zipperLineDeclarations.length !== zipperDeclarations.length) return
  const copycatDeclarations = remainder.match(FP_NINE_COPYCAT_RULE) ?? []
  remainder = remainder.replace(FP_NINE_COPYCAT_RULE, '')
  const parityHeaders = remainder.match(FP_NINE_PARITY_HEADER) ?? []
  const parityHeaderRequiresBoth = /\bOdd,\s*Even:/i.test(remainder)
  remainder = remainder.replace(FP_NINE_PARITY_HEADER, ' ')
  let thermometersDeclared = false
  remainder = remainder.replace(FP_NINE_THERMOMETER, () => { thermometersDeclared = true; return '' })
  const steps: number[] = []
  remainder = remainder.replace(FP_NINE_FAST_THERMOMETER, (_rule, step: string) => {
    steps.push(Number(step)); thermometersDeclared = true; return ''
  })
  remainder = remainder.replace(FP_NINE_FAST_THERMOMETER_SHORT, (_rule, step: string) => {
    steps.push(Number(step)); thermometersDeclared = true; return ''
  })
  let arrowsDeclared = false
  const pillArrowDigits: (2 | 3)[] = []
  const declarePillArrowDigits = (digits: string) => {
    const length = digits.toLowerCase() === 'two' ? 2 : 3
    if (!pillArrowDigits.includes(length)) pillArrowDigits.push(length)
  }
  remainder = remainder.replace(FP_NINE_PILL_ARROW_SUM_RULE, (_rule, digits: string) => {
    declarePillArrowDigits(digits)
    arrowsDeclared = true
    return ''
  })
  remainder = remainder.replace(FP_NINE_PILL_ARROW_RULE, (_rule, digits: string) => {
    declarePillArrowDigits(digits)
    return ''
  })
  remainder = remainder.replace(FP_NINE_ARROW_RULE, () => { arrowsDeclared = true; return '' })
  const palindromeDeclarations: Array<number | undefined> = []
  remainder = remainder.replace(FP_NINE_PALINDROME_RULE, (_rule, count: string | undefined) => {
    const words: Record<string, number> = {
      one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
    }
    const parsed = count === undefined ? undefined : /^\d+$/.test(count) ? Number(count) : words[count.toLowerCase()]
    palindromeDeclarations.push(parsed)
    return ''
  })
  const palindromeDetails = remainder.match(FP_NINE_PALINDROME_DETAILS_RULE) ?? []
  remainder = remainder.replace(FP_NINE_PALINDROME_DETAILS_RULE, '')
  if (!palindromeDeclarations.length && palindromeDetails.length === 1) palindromeDeclarations.push(undefined)
  const quadrupleRules = remainder.match(FP_NINE_QUADRUPLE_RULE) ?? []
  remainder = remainder.replace(FP_NINE_QUADRUPLE_RULE, '')
  const killerRules = [
    ...(remainder.match(FP_NINE_KILLER_RULE) ?? []),
    ...(remainder.match(FP_NINE_KILLER_SMALL_NUMBER_RULE) ?? []),
    ...(remainder.match(FP_NINE_DESCRIPTION_KILLER_RULE) ?? []),
  ]
  remainder = remainder.replace(FP_NINE_KILLER_RULE, '').replace(FP_NINE_KILLER_SMALL_NUMBER_RULE, '')
    .replace(FP_NINE_DESCRIPTION_KILLER_RULE, '')
  const countingCircleRules = remainder.match(FP_NINE_COUNTING_CIRCLES_RULE) ?? []
  remainder = remainder.replace(FP_NINE_COUNTING_CIRCLES_RULE, '')
  const antiKnightRules = remainder.match(FP_NINE_ANTI_KNIGHT_RULE) ?? []
  remainder = remainder.replace(FP_NINE_ANTI_KNIGHT_RULE, '')
  const disjointGroupsRules = remainder.match(FP_NINE_DISJOINT_GROUPS_RULE) ?? []
  remainder = remainder.replace(FP_NINE_DISJOINT_GROUPS_RULE, '')
  const littleKillerRules = remainder.match(FP_NINE_LITTLE_KILLER_RULE) ?? []
  remainder = remainder.replace(FP_NINE_LITTLE_KILLER_RULE, '')
  const xSumRules = remainder.match(FP_NINE_X_SUM_RULE) ?? []
  remainder = remainder.replace(FP_NINE_X_SUM_RULE, '')
  const xvTenRules = remainder.match(FP_NINE_XV_TEN_RULE) ?? []
  remainder = remainder.replace(FP_NINE_XV_TEN_RULE, '')
  const xvFiveRules = remainder.match(FP_NINE_XV_FIVE_RULE) ?? []
  remainder = remainder.replace(FP_NINE_XV_FIVE_RULE, '')
  const xvAllGivenRules = remainder.match(FP_NINE_XV_ALL_GIVEN_RULE) ?? []
  remainder = remainder.replace(FP_NINE_XV_ALL_GIVEN_RULE, '')
  const xvNotAllGivenRules = remainder.match(FP_NINE_XV_NOT_ALL_GIVEN_RULE) ?? []
  remainder = remainder.replace(FP_NINE_XV_NOT_ALL_GIVEN_RULE, '')
  const parityDeclarations = fpParityDeclarations(remainder)
  if (!parityDeclarations) return
  if (parityHeaders.length > 1 || parityHeaderRequiresBoth &&
    !(parityDeclarations.oddDeclared && parityDeclarations.evenDeclared)) return
  remainder = parityDeclarations.remainder
  const oddDeclared = parityDeclarations.oddDeclared
  const evenDeclared = parityDeclarations.evenDeclared
  const kropki = fpKropkiRuleset(remainder)
  if (!kropki) return
  remainder = kropki.remainder
  const antiKropkiRules = remainder.match(FP_NINE_ANTI_KROPKI_RULE) ?? []
  if (antiKropkiRules.length > 1) return
  remainder = remainder.replace(FP_NINE_ANTI_KROPKI_RULE, ' ')
  remainder = remainder.replace(/\b(?:additionally|in addition|and)\b/ig, '')
  const minStep = steps[0]
  if (steps.some(step => step !== minStep) || minStep !== undefined && minStep !== 2 && minStep !== 3 ||
    whisperDeclarations.length > 1 || whisperDeclarations.some(difference => !Number.isInteger(difference) || difference < 1 || difference > 8) ||
    dutchWhisperDeclarations.length > 1 || dutchWhisperDeclarations.some(difference => !Number.isInteger(difference) || difference < 1 || difference > 8) ||
    minimumMaximumDeclarations.length > 1 || sameParityLineDeclarations.length > 1 || regionSumDeclarations.length > 1 || betweenLineDeclarations.length > 1 ||
    zipperLineDeclarations.length > 1 || zipperDeclarations.length > 1 || copycatDeclarations.length > 1 || palindromeDetails.length > 1 ||
    palindromeDeclarations.length > 1 || palindromeDeclarations.some(count => count !== undefined && (!Number.isInteger(count) || count < 1 || count > 128)) ||
    zipperDeclarations.length > 1 || tenLineDeclarations.length > 1 ||
    quadrupleRules.length > 1 || killerRules.length > 1 || countingCircleRules.length > 1 || xSumRules.length > 1 ||
    xvTenRules.length > 1 || xvFiveRules.length > 1 || xvAllGivenRules.length > 1 || xvNotAllGivenRules.length > 1 ||
    xvNotAllGivenRules.length > 0 && (xvAllGivenRules.length > 0 || !xvTenRules.length && !xvFiveRules.length) ||
    antiKnightRules.length > 1 || disjointGroupsRules.length > 1 || littleKillerRules.length > 1 ||
    remainder.replace(/[\s.,;:()\-–—]/g, '')) return
  return { thermometersDeclared, ...(minStep !== undefined && { minStep: minStep as 2 | 3 }),
    ...(whisperDeclarations[0] !== undefined && { whispersMinDifference: whisperDeclarations[0] }), arrowsDeclared, pillArrowDigits,
    ...(dutchWhisperDeclarations[0] !== undefined && { dutchWhispersMinDifference: dutchWhisperDeclarations[0] }),
    minimumMaximumDeclared: minimumMaximumDeclarations.length === 1, sameParityLineDeclared: sameParityLineDeclarations.length === 1,
    regionSumDeclared: regionSumDeclarations.length === 1,
    betweenLinesDeclared: betweenLineDeclarations.length === 1,
    zipperDeclared: zipperLineDeclarations.length === 1 && zipperDeclarations.length === 1,
    copycatDeclared: copycatDeclarations.length === 1,
    ...(palindromeDeclarations[0] !== undefined && { palindromeCount: palindromeDeclarations[0] }),
    palindromesDeclared: palindromeDeclarations.length === 1,
    antiKnightDeclared: antiKnightRules.length === 1 || /Anti-Knight Sudoku/i.test(introducedRules),
    disjointGroupsDeclared: disjointGroupsRules.length === 1,
    oddDeclared, evenDeclared, antiKropkiDeclared: antiKropkiRules.length === 1, quadruplesDeclared: quadrupleRules.length === 1,
    killerDeclared: killerRules.length === 1 || /Killer Sudoku/i.test(introducedRules),
    countingCirclesDeclared: countingCircleRules.length === 1, xSumsDeclared: xSumRules.length === 1,
    xvFiveDeclared: xvFiveRules.length === 1, xvTenDeclared: xvTenRules.length === 1,
    xvAllGivenDeclared: xvAllGivenRules.length === 1, kropki,
    tenLinesDeclared: tenLineDeclarations.length === 1 }
}

function fpNineTenLines(value: unknown, declared: boolean) {
  const empty = { rules: [] as Extract<SizedConstraintRule, { type: 'ten-line' }>[], remaining: value }
  if (!declared) return empty
  if (!Array.isArray(value) || value.length > 128) {
    throw new Error('This f-puzzles export has Ten Lines that do not match its rules.')
  }
  const grayLines = value.filter(overlay =>
    record(overlay) && typeof overlay.outlineC === 'string' && overlay.outlineC.toLowerCase() === '#bbbbbb')
  if (!grayLines.length) throw new Error('This f-puzzles export has Ten Lines that do not match its rules.')
  const rules: Extract<SizedConstraintRule, { type: 'ten-line' }>[] = []
  for (const overlay of grayLines) {
    if (!record(overlay) || Object.keys(overlay).some(key => !['lines', 'outlineC', 'width'].includes(key)) ||
      overlay.width !== 0.25 || !Array.isArray(overlay.lines) || !overlay.lines.length ||
      rules.length + overlay.lines.length > 128) {
      throw new Error('This f-puzzles export has invalid Ten Line clues.')
    }
    let paths: number[][]
    try { paths = fpLinePaths([{ lines: overlay.lines }], 9, 'palindrome') } catch {
      throw new Error('This f-puzzles export has an invalid Ten Line path.')
    }
    rules.push(...paths.map(cells => ({ type: 'ten-line' as const, cells, color: '#bbbbbb' })))
  }
  const remaining = value.filter(overlay => !grayLines.includes(overlay))
  return { rules, remaining: remaining.length ? remaining : undefined }
}

function fpNineStyledLines(value: unknown, minDifferences: { german?: number; dutch?: number; zipper?: boolean; regionSum?: boolean }, zipperDeclared: boolean) {
  const empty = { rules: [] as VariantRule[], zipperPaths: [] as number[][], germanWhispers: false, dutchWhispers: false, sameParityLine: false, zipper: false, regionSum: false }
  if (!hasData(value)) return empty
  if (!Array.isArray(value) || value.length > 128) throw new Error('This f-puzzles export has invalid colored lines.')
  const germanWhispersOnly = minDifferences.german !== undefined && minDifferences.dutch === undefined
  const styles: Record<string, { width: number; type: 'german' | 'dutch' | 'same-parity' | 'zipper' | 'zipper-path' | 'region-sum' }> = {
    '#90fc6c': { width: 0.4, type: 'german' },
    '#66ff66': { width: 0.3, type: 'german' },
    '#75f204': { width: 0.5, type: 'german' },
    '#ff8000': { width: 0.5, type: 'dutch' },
    '#94ffc2': { width: 0.25, type: 'same-parity' },
    '#cdb1ec': { width: 0.15625, type: 'zipper' },
    '#dd88ff': { width: 0.3, type: 'zipper-path' },
    '#008ff2': { width: 0.25, type: 'region-sum' },
  }
  const result = { ...empty }
  const regionSumPaths: number[][] = []
  for (const overlay of value) {
    const color = record(overlay) && typeof overlay.outlineC === 'string' ? overlay.outlineC.toLowerCase() : ''
    const style = styles[color]
    if (!record(overlay) || Object.keys(overlay).some(key => !['lines', 'outlineC', 'width'].includes(key)) ||
      !style || overlay.width !== style.width || !Array.isArray(overlay.lines) || !overlay.lines.length ||
      result.rules.length + result.zipperPaths.length + regionSumPaths.length + overlay.lines.length > 128) {
      throw new Error(germanWhispersOnly
        ? 'This f-puzzles export has unsupported German Whispers line styling.'
        : 'This f-puzzles export has unsupported colored line styling.')
    }
    for (const path of overlay.lines) {
      if (!Array.isArray(path) || path.length < (style.type === 'zipper' ? 3 : 2) || path.length > (style.type === 'region-sum' ? 82 : 81) ||
        style.type === 'zipper' && path.length % 2 !== 1) {
        throw new Error(germanWhispersOnly && style.type === 'german'
          ? 'This f-puzzles export has an invalid German Whispers path.'
          : 'This f-puzzles export has an invalid colored line path.')
      }
      const cells = path.map(cell => fpCellIndex(cell, 9))
      const closedRegionSum = style.type === 'region-sum' && cells.length > 2 && cells[0] === cells.at(-1)
      const uniqueCells = closedRegionSum ? cells.slice(0, -1) : cells
      if (new Set(uniqueCells).size !== uniqueCells.length || cells.some((cell, index) => {
        if (index === 0) return false
        const previous = cells[index - 1]
        return Math.max(
          Math.abs(Math.floor(cell / 9) - Math.floor(previous / 9)),
          Math.abs(cell % 9 - previous % 9),
        ) !== 1
      })) {
        throw new Error(germanWhispersOnly && style.type === 'german'
          ? 'This f-puzzles export has an invalid German Whispers path.'
          : 'This f-puzzles export has an invalid colored line path.')
      }
      if (style.type === 'german') {
        if (minDifferences.german === undefined) throw new Error('This f-puzzles export has German Whispers rules that do not match its clues.')
        result.germanWhispers = true
        result.rules.push({ type: 'whispers', cells, minDifference: minDifferences.german })
      } else if (style.type === 'dutch') {
        if (minDifferences.dutch === undefined) throw new Error('This f-puzzles export has Dutch Whispers rules that do not match its clues.')
        result.dutchWhispers = true
        result.rules.push({ type: 'whispers', cells, minDifference: minDifferences.dutch })
      } else if (style.type === 'zipper') {
        if (minDifferences.zipper !== true) throw new Error('This f-puzzles export has Zipper lines that do not match its ruleset.')
        result.zipper = true
        result.rules.push({ type: 'zipper', cells })
      } else if (style.type === 'zipper-path') {
        if (!zipperDeclared) throw new Error('This f-puzzles export has Zipper lines that do not match its ruleset.')
        result.zipperPaths.push(cells)
      } else if (style.type === 'region-sum') {
        if (minDifferences.regionSum !== true) throw new Error('This f-puzzles export has Region Sum lines that do not match its ruleset.')
        result.regionSum = true
        regionSumPaths.push(cells)
      } else {
        result.sameParityLine = true
        result.rules.push({ type: 'same-parity-line', cells })
      }
    }
  }
  for (const path of regionSumPaths) {
    const closed = path.length > 2 && path[0] === path.at(-1)
    const cells = closed ? path.slice(0, -1) : path
    const regionOf = (cell: number) => gridRegionIndex(CLASSIC_GRID, cell)
    if (new Set(cells.map(regionOf)).size < 2) {
      throw new Error('This f-puzzles Region Sum path does not cross a box border.')
    }
    const normalized = closedRegionSumCells(cells, [path], regionOf)
    result.rules.push({ type: 'region-sum', cells: normalized, ...(closed || normalized !== cells ? { segments: [path] } : {}) })
  }
  return result
}

function fpNineZipperMarkers(value: unknown, size: number, declared: boolean) {
  if (!hasData(value)) {
    if (declared) throw new Error('This f-puzzles export has Zipper rules that do not match its clues.')
    return { centers: [] as number[], otherCircles: [] as unknown[] }
  }
  if (!Array.isArray(value) || value.length > 144) throw new Error('This f-puzzles export has invalid circle clues.')
  const centers: number[] = []
  const otherCircles: unknown[] = []
  for (const circle of value) {
    const lavender = record(circle) && [circle.baseC, circle.outlineC].some(color =>
      typeof color === 'string' && color.toLowerCase() === '#dd88ff')
    if (!lavender) {
      otherCircles.push(circle)
      continue
    }
    if (!declared || !record(circle) || Object.keys(circle).some(key => !['cells', 'baseC', 'outlineC', 'fontC', 'width', 'height'].includes(key)) ||
      !Array.isArray(circle.cells) || circle.cells.length !== 1 ||
      typeof circle.baseC !== 'string' || circle.baseC.toLowerCase() !== '#dd88ff' ||
      typeof circle.outlineC !== 'string' || circle.outlineC.toLowerCase() !== '#dd88ff' ||
      typeof circle.fontC !== 'string' || circle.fontC.toLowerCase() !== '#000000' ||
      circle.width !== 0.35 || circle.height !== 0.35) {
      throw new Error('This f-puzzles export has unsupported Zipper center artwork.')
    }
    centers.push(fpCellIndex(circle.cells[0], size))
  }
  if (declared !== (centers.length === 1)) throw new Error('This f-puzzles export has Zipper rules that do not match its clues.')
  return { centers, otherCircles }
}

function fpNineZipperPaths(paths: readonly number[][], centers: readonly number[], declared: boolean): Extract<VariantRule, { type: 'zipper' }>[] {
  if (!declared) {
    if (paths.length) throw new Error('This f-puzzles export has Zipper rules that do not match its clues.')
    return []
  }
  if (!paths.length || centers.length !== 1) throw new Error('This f-puzzles export has Zipper rules that do not match its clues.')
  const neighbors = new Map<number, Set<number>>()
  const edges = new Set<number>()
  for (const path of paths) for (let index = 1; index < path.length; index++) {
    const first = path[index - 1], second = path[index]
    const key = Math.min(first, second) * 81 + Math.max(first, second)
    if (edges.has(key)) throw new Error('This f-puzzles export has overlapping Zipper segments.')
    edges.add(key)
    for (const [cell, neighbor] of [[first, second], [second, first]]) {
      const linked = neighbors.get(cell) ?? new Set<number>()
      linked.add(neighbor)
      if (linked.size > 2) throw new Error('This f-puzzles export has a branching Zipper line.')
      neighbors.set(cell, linked)
    }
  }
  const ends = [...neighbors].filter(([, linked]) => linked.size === 1).map(([cell]) => cell)
  if (ends.length !== 2 || [...neighbors.values()].some(linked => linked.size < 1)) {
    throw new Error('This f-puzzles export has an invalid Zipper line.')
  }
  const cells: number[] = []
  const seen = new Set<number>()
  let previous = -1
  let current = Math.min(...ends)
  while (!seen.has(current)) {
    cells.push(current)
    seen.add(current)
    const next = [...neighbors.get(current)!].find(cell => cell !== previous)
    if (next === undefined) break
    previous = current
    current = next
  }
  const center = centers[0]
  if (seen.size !== neighbors.size || cells.length < 3 || cells.length % 2 !== 1 ||
    cells[Math.floor(cells.length / 2)] !== center || !seen.has(center)) {
    throw new Error('This f-puzzles export has a Zipper center that does not match its line.')
  }
  return [{ type: 'zipper', cells }]
}

function fpNineMinimumMaximum(value: unknown, type: 'minimum' | 'maximum'): VariantRule[] {
  if (!hasData(value)) return []
  if (!Array.isArray(value) || value.length > 81) throw new Error(`This f-puzzles export has invalid ${type} clues.`)
  const cells = new Set<number>()
  for (const clue of value) {
    if (!record(clue) || Object.keys(clue).length !== 1 || !Object.hasOwn(clue, 'cell')) {
      throw new Error(`This f-puzzles export has an invalid ${type} clue.`)
    }
    const cell = fpCellIndex(clue.cell, 9)
    if (cells.has(cell)) throw new Error(`This f-puzzles export repeats a ${type} clue.`)
    cells.add(cell)
  }
  return cells.size ? [{ type, cells: [...cells] }] : []
}

function fpNineThermometers(value: unknown, globalMinStep?: 2 | 3): VariantRule[] {
  if (!hasData(value)) return []
  if (!Array.isArray(value) || value.length > 128) throw new Error('This f-puzzles export has invalid thermometers.')
  const rules: VariantRule[] = []
  for (const clue of value) {
    if (!record(clue) || Object.keys(clue).some(key => !['lines', 'type', 'minStep'].includes(key)) ||
      !Array.isArray(clue.lines) || !clue.lines.length ||
      clue.type !== undefined && clue.type !== 'thermometer' && clue.type !== 'fast-thermometer' ||
      clue.minStep !== undefined && clue.minStep !== 2 && clue.minStep !== 3) {
      throw new Error('This f-puzzles export has invalid thermometers.')
    }
    if (clue.type === 'thermometer' && clue.minStep !== undefined) throw new Error('A regular thermometer cannot have a minimum step.')
    const fast = clue.type === 'fast-thermometer' || clue.type === undefined && (clue.minStep !== undefined || globalMinStep !== undefined)
    const minStep = fast ? (clue.minStep ?? globalMinStep ?? 2) as 2 | 3 : undefined
    for (const path of clue.lines) {
      if (!Array.isArray(path)) throw new Error('This f-puzzles export has an invalid thermometer path.')
      const cells = path.map(cell => fpCellIndex(cell, 9))
      const maximumLength = fast ? Math.floor(8 / minStep!) + 1 : 9
      if (cells.length < 2 || cells.length > maximumLength || new Set(cells).size !== cells.length) {
        throw new Error('This f-puzzles export has an invalid thermometer path.')
      }
      rules.push(fast ? { type: 'fast-thermometer', cells, minStep: minStep! } : { type: 'thermometer', cells })
    }
  }
  return rules
}

function fpNineBetweenLines(value: unknown): Extract<VariantRule, { type: 'between' }>[] {
  if (!hasData(value)) return []
  return fpLinePaths(value, 9, 'between').map(cells => ({ type: 'between', cells }))
}

function fpNineArrows(value: unknown): VariantRule[] {
  if (!hasData(value)) return []
  if (!Array.isArray(value) || value.length > 128) throw new Error('This f-puzzles export has invalid Arrows.')
  const rules: VariantRule[] = []
  for (const arrow of value) {
    if (!record(arrow) || Object.keys(arrow).some(key => key !== 'lines' && key !== 'cells') ||
      !Array.isArray(arrow.cells) || ![1, 2, 3].includes(arrow.cells.length) || !Array.isArray(arrow.lines) || !arrow.lines.length ||
      arrow.lines.length > 128 || rules.length + arrow.lines.length > 128 ||
      arrow.lines.some(line => !Array.isArray(line) || line.length < 2 || line.length > 81)) {
      throw new Error('This f-puzzles export has an invalid Arrow.')
    }
    const head = arrow.cells.map(cell => fpCellIndex(cell))
    const firstRow = Math.floor(head[0] / 9)
    const firstColumn = head[0] % 9
    const horizontalHead = head.every((cell, index) => Math.floor(cell / 9) === firstRow && cell % 9 === firstColumn + index)
    const verticalHead = head.every((cell, index) => cell === head[0] + index * 9)
    if (new Set(head).size !== head.length || head.length > 1 && !horizontalHead && !verticalHead) {
      throw new Error('This f-puzzles export has an invalid Arrow.')
    }
    for (const line of arrow.lines as unknown[][]) {
      const path = line.map((cell: unknown) => fpCellIndex(cell))
      const startsAtHead = head.includes(path[0])
      const endsAtHead = head.includes(path[path.length - 1])
      const directedPath = startsAtHead && !endsAtHead ? path
        : endsAtHead && !startsAtHead ? path.slice().reverse() : undefined
      if (!directedPath || directedPath.slice(1).some(cell => head.includes(cell)) ||
        new Set(directedPath).size !== directedPath.length ||
        directedPath.some((cell: number, index: number) => index > 0 &&
          Math.max(Math.abs(Math.floor(cell / 9) - Math.floor(directedPath[index - 1] / 9)), Math.abs(cell % 9 - directedPath[index - 1] % 9)) !== 1)) {
        throw new Error('This f-puzzles export has an invalid Arrow path.')
      }
      if (head.length === 1) rules.push({ type: 'arrow', circle: head[0], cells: directedPath.slice(1) })
      else {
        const pill = head as [number, number] | [number, number, number]
        rules.push({ type: 'pill-arrow', pill, cells: directedPath.slice(1),
          ...(pill.length === 3 && directedPath[0] === pill[0] && { fromHundreds: true }),
          ...(directedPath[0] === pill[pill.length - 2] && { fromTens: true }) })
      }
    }
  }
  return rules
}

function fpNineQuadruples(value: unknown): VariantRule[] {
  if (!hasData(value)) return []
  if (!Array.isArray(value) || value.length > 128) throw new Error('This f-puzzles export has invalid Quadruples.')
  return value.map(clue => {
    if (!record(clue) || Object.keys(clue).some(key => key !== 'cells' && key !== 'values') ||
      !Array.isArray(clue.cells) || clue.cells.length !== 4 ||
      !Array.isArray(clue.values) || clue.values.length < 1 || clue.values.length > 4) {
      throw new Error('This f-puzzles export has an invalid Quadruple.')
    }
    const cells = clue.cells.map(cell => fpCellIndex(cell))
    const rows = [...new Set(cells.map(cell => Math.floor(cell / 9)))]
    const columns = [...new Set(cells.map(cell => cell % 9))]
    if (new Set(cells).size !== 4 || rows.length !== 2 || columns.length !== 2 ||
      Math.abs(rows[0] - rows[1]) !== 1 || Math.abs(columns[0] - columns[1]) !== 1) {
      throw new Error('This f-puzzles export has a Quadruple that does not touch four surrounding cells.')
    }
    const topLeft = Math.min(...rows) * 9 + Math.min(...columns)
    const expectedCells = [topLeft, topLeft + 1, topLeft + 9, topLeft + 10]
    if (cells.some(cell => !expectedCells.includes(cell))) {
      throw new Error('This f-puzzles export has a Quadruple that does not touch four surrounding cells.')
    }
    const digits = clue.values.map(value => typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 9
      ? value : NaN)
    if (digits.some(Number.isNaN)) throw new Error('This f-puzzles export has an invalid Quadruple digit.')
    return { type: 'quadruple', topLeft, digits }
  })
}

function fpNinePalindromes(value: unknown): VariantRule[] {
  if (!hasData(value)) return []
  if (!Array.isArray(value) || value.length > 128) throw new Error('This f-puzzles export has invalid Palindromes.')
  return value.map(clue => {
    if (!record(clue) || Object.keys(clue).some(key => key !== 'lines') ||
      !Array.isArray(clue.lines) || clue.lines.length !== 1 || !Array.isArray(clue.lines[0])) {
      throw new Error('This f-puzzles export has an invalid Palindrome.')
    }
    const cells = clue.lines[0].map(cell => fpCellIndex(cell))
    if (cells.length < 2 || cells.length > 81 || new Set(cells).size !== cells.length) {
      throw new Error('This f-puzzles export has an invalid Palindrome path.')
    }
    return { type: 'palindrome', cells }
  })
}

function fpParity(value: unknown, parity: 'odd' | 'even', size: number): Extract<VariantRule, { type: 'parity' }>[] {
  if (!hasData(value)) return []
  if (!Array.isArray(value) || value.length > size ** 2) throw new Error(`This f-puzzles export has invalid ${parity} clues.`)
  const cells: number[] = []
  const seen = new Set<number>()
  for (const clue of value) {
    if (!record(clue)) throw new Error(`This f-puzzles export has an invalid ${parity} clue.`)
    const keys = Object.keys(clue)
    let references: unknown[]
    if (parity === 'odd') {
      if (keys.length !== 1 || keys[0] !== 'cell') throw new Error(`This f-puzzles export has an invalid ${parity} clue.`)
      references = [clue.cell]
    } else if (keys.length === 1 && keys[0] === 'cell') {
      references = [clue.cell]
    } else if (keys.length === 1 && keys[0] === 'cells' && Array.isArray(clue.cells) && clue.cells.length > 0 && clue.cells.length <= size ** 2) {
      references = clue.cells
    } else {
      throw new Error(`This f-puzzles export has an invalid ${parity} clue.`)
    }
    for (const reference of references) {
      if (cells.length >= size ** 2) throw new Error(`This f-puzzles export has too many ${parity} clue cells.`)
      const cell = fpCellIndex(reference, size)
      if (seen.has(cell)) throw new Error(`This f-puzzles export repeats an ${parity} clue cell.`)
      seen.add(cell)
      cells.push(cell)
    }
  }
  return cells.length ? [{ type: 'parity', cells, parity }] : []
}

export function fpDecompressedPuzzle(value: string): string | undefined {
  const decoded = lzString.decompressFromBase64(value)
  if (typeof decoded !== 'string' || !decoded || decoded.length > MAX_DECODED_LENGTH) return
  try {
    const puzzle: unknown = JSON.parse(decoded)
    if (record(puzzle) && Number.isInteger(puzzle.size) && Array.isArray(puzzle.grid)) return decoded
  } catch { /* Keep searching for a valid slash repair. */ }
}

function fpSlashPositions(value: string) {
  const positions: number[] = []
  for (let index = 0; index < value.length; index++) {
    if (value[index] === '/' && (index === 0 || value[index - 1] !== '/') &&
      (index + 1 === value.length || value[index + 1] !== '/')) positions.push(index)
  }
  return positions
}

function repairFPuzzleSlashes(value: string): string | undefined {
  if (!fpSlashPositions(value).length) return
  let checks = 0
  const maxChecks = 400
  const insert = (candidate: string, remaining: number): string | undefined => {
    if (remaining <= 0) return
    for (const position of fpSlashPositions(candidate)) {
      if (checks >= maxChecks) return
      const repaired = candidate.slice(0, position) + '/' + candidate.slice(position)
      checks++
      if (remaining === 1) {
        const decoded = fpDecompressedPuzzle(repaired)
        if (decoded) return decoded
      } else {
        const decoded = insert(repaired, remaining - 1)
        if (decoded) return decoded
      }
    }
  }
  for (let count = 1; checks < maxChecks; count++) {
    const decoded = insert(value, count)
    if (decoded) return decoded
  }
}

function decodeFPuzzlesPayload(input: string, format: 'f-puzzles' | 'SudokuPad' = 'f-puzzles'): unknown {
  if (input.startsWith('{')) return parseJSON(input, format)
  let code = ''
  try { code = decodeURIComponent(input).replaceAll(' ', '+') } catch { /* The code was not valid URI text. */ }
  // f-puzzles uses LZ-String Base64. Limit compressed input before decoding it.
  const decoded = /^[A-Za-z0-9+/=]{1,10000}$/.test(code)
    ? lzString.decompressFromBase64(code) ?? repairFPuzzleSlashes(code) ?? '' : ''
  return parseJSON(decoded, format)
}

export function fromFPuzzles(input: string, format: 'f-puzzles' | 'SudokuPad'): ImportResult {
  return fromFPuzzlesData(decodeFPuzzlesPayload(input, format))
}

function fromFPuzzlesData(data: unknown): ImportResult {
  if (!record(data) || !isJigsawSize(data.size) && data.size !== 8 && data.size !== 9 || !Array.isArray(data.grid) || data.grid.length !== data.size) {
    throw new Error('Import supports 3 × 3 through 8 × 8 Jigsaw, plus 9 × 9 f-puzzles grids.')
  }
  const size = data.size
  const nineNabnerRuleset = size === 9 && fpNineNabnerRuleset(data.ruleset)
  const fogCages = fpFogCageData(data.cage, size)
  const fog = fpFog(data, size, fogCages)
  const mini = size === MINI_GRID.size
  const eight = size === 8
  const eightSourceRules = eight ? fpEightRuleset(data.ruleset) : undefined
  const defaultEightRegions = eight ? Array.from({ length: 64 }, (_, index) =>
    Math.floor(Math.floor(index / 8) / 2) * 2 + Math.floor((index % 8) / 4)) : undefined
  const eightLabels = size === 8 && data.grid.every((row: unknown) => Array.isArray(row) && row.length === 8)
    ? data.grid.flatMap((row: unknown[]) => row.map((cell: unknown) => record(cell) ? cell.region : undefined))
    : []
  const validEightRegion = (label: unknown): label is number => typeof label === 'number' && Number.isInteger(label) && label >= 0 && label < 8
  const noEightRegionLabels = eightLabels.length === 64 && eightLabels.every(label => label === undefined)
  const canUseDefaultEightRegions = eightSourceRules?.standardBaseDeclared && eightLabels.length === 64 &&
    eightLabels.every(label => label === undefined || validEightRegion(label))
  const completedEightRegions = canUseDefaultEightRegions
    ? eightLabels.map((label, index) => label === undefined ? defaultEightRegions![index] : label)
    : undefined
  const useDefaultEightRegions = completedEightRegions !== undefined && (noEightRegionLabels ||
    !rectangularGridFromRegions(8, completedEightRegions))
  const explicitEightRegions = eightLabels.length === 64 && eightLabels.every(validEightRegion)
    ? eightLabels
    : useDefaultEightRegions ? completedEightRegions : undefined
  const irregularEight = explicitEightRegions !== undefined && !rectangularGridFromRegions(8, explicitEightRegions)
  const miniLabels = mini ? data.grid.flatMap((row, rowIndex) => Array.isArray(row) ? row.map((cell, columnIndex) =>
    record(cell) && cell.region !== undefined ? cell.region : Math.floor(rowIndex / 2) * 2 + Math.floor(columnIndex / 2)) : []) : []
  const sixSourceRuleset = size === 6 && typeof data.ruleset === 'string' ? fpSixRuleset(data.ruleset) : undefined
  const sixNabnerRuleset = size === 6 ? fpNabnerRuleset(data.ruleset) : undefined
  const sixRegionValues = size === 6 ? data.grid.flatMap((row: unknown) =>
    Array.isArray(row) ? row.map(cell => record(cell) ? cell.region : undefined) : []) : []
  const hasSixRegionData = sixRegionValues.some(value => value !== undefined)
  // The source writes 2 × 3 as box width × height; its region hints confirm three rows by two columns.
  const sixBoxGrid = sixNabnerRuleset
    ? { size: 6, boxRows: 2, boxColumns: 3 } as const
    : sixSourceRuleset?.explicitStandardBoxes
      ? { size: 6, boxRows: 3, boxColumns: 2 } as const
      : { size: 6, boxRows: 2, boxColumns: 3 } as const
  const sixRegionValuesMatchBoxes = sixRegionValues.every((value, cell) =>
    value === undefined || value === gridRegionIndex(sixBoxGrid, cell))
  if ((sixSourceRuleset?.explicitStandardBoxes || sixNabnerRuleset) && hasSixRegionData && !sixRegionValuesMatchBoxes) {
    throw new Error('This f-puzzles export has region data that conflicts with its explicit 2 × 3 box rules.')
  }
  const regularSix = size === 6 && (fpRulesetMissing(data.ruleset) || sixSourceRuleset !== undefined || sixNabnerRuleset !== undefined) &&
    (!hasSixRegionData || (sixSourceRuleset?.explicitStandardBoxes === true || sixNabnerRuleset !== undefined) && sixRegionValuesMatchBoxes)
  const fortressCells = isJigsawSize(size) && size !== 8 ? fpFortressCells(data, size) : undefined
  const kropkiCounterRules = size === 9 ? fpKropkiCounterRuleset(data.ruleset) : undefined
  const defaultRowRegions = size === 3 || size === 5 || size === 7
  const jigsaw = defaultRowRegions || Boolean(fortressCells) || (size === 8 ? irregularEight
    : isJigsawSize(size) && (size !== 4 || !hasMiniBoxes(miniLabels)) && !regularSix)
  if (hasData(data.cage) && size !== 9 && !jigsaw && !fogCages.allFogMarkers && !sixNabnerRuleset) {
    throw new Error('This f-puzzles export has unsupported cage artwork.')
  }
  const boxJigsawDefaults = jigsaw && (size === 4 || size === 6) &&
    (Boolean(fortressCells) || fpUsesBoxRegionDefaults(data.grid, size))
  const fields = nineNabnerRuleset
    ? new Set([...FPUZZLES_BASE_FIELDS, 'nabner', 'line'])
    : sixNabnerRuleset
    ? new Set([...FPUZZLES_BASE_FIELDS, 'nabner', 'line', ...(sixNabnerRuleset.blackKropki ? ['ratio'] : [])])
    : fortressCells
    ? new Set([...FPUZZLES_JIGSAW_FIELDS, 'maximum', 'disabledlogic'])
    : regularSix ? FPUZZLES_SIX_FIELDS : eight ? FPUZZLES_EIGHT_FIELDS : jigsaw ? FPUZZLES_JIGSAW_FIELDS
      : size === 9 ? kropkiCounterRules ? FPUZZLES_NINE_KROPKI_COUNTER_FIELDS : FPUZZLES_NINE_FIELDS
        : mini ? FPUZZLES_MINI_FIELDS : FPUZZLES_FIELDS
  for (const [key, value] of Object.entries(data)) {
    if (key === 'disabledlogic') {
      if (fpDisabledLogic(value)) continue
      if (fortressCells && Array.isArray(value) && value.every(option => option === 'contradictions')) continue
      if (hasData(value)) throw new Error('This f-puzzles export has unsupported Disabled Logic settings.')
      continue
    }
    if (key === 'truecandidatesoptions') {
      if (fpTrueCandidateOptions(value)) continue
      if (hasData(value)) throw new Error('This f-puzzles export has unsupported True Candidates settings.')
      continue
    }
    if (!fields.has(key) && hasData(value)) throw new Error(`This f-puzzles rule is not supported yet (${key}).`)
  }
  const coloredCloneRuleset = size === 9 && hasColoredCloneRuleset(data.ruleset)
  const coloredCounterArtwork = Boolean(kropkiCounterRules && data.grid.flat().some(cell =>
    record(cell) && (cell.c !== undefined || cell.cArray !== undefined)))
  const coloredClone = coloredCloneRuleset || coloredCounterArtwork
  const mountElbrus = size === 9 && fpMountElbrus(data)
  const nineSourceRules = size === 9
    ? mountElbrus ? { ...nineRuleset(undefined)!, killerDeclared: true } : nineRuleset(data.ruleset)
    : undefined
  const simpleSourceRules = mini ? fpMiniRuleset(data.ruleset) : eight ? eightSourceRules : undefined
  if (!coloredClone && hasData(data.ruleset) && (typeof data.ruleset !== 'string' ||
    !PLAIN_RULES.test(data.ruleset) && !regularSix && !(mini && PLAIN_MINI_RULES.test(data.ruleset)) &&
    !(mini && simpleSourceRules !== undefined) && !(eight && simpleSourceRules !== undefined) &&
    !(eight && PLAIN_EIGHT_RULES.test(data.ruleset)) && !(jigsaw && knownJigsawRuleset(data.ruleset, size)) &&
    !(size === 9 && (nineSourceRules !== undefined || kropkiCounterRules !== undefined)) && !nineNabnerRuleset && !mountElbrus)) {
    throw new Error('This f-puzzles export contains custom rules text. Import requires rules the app can read from the board.')
  }
  const labels: unknown[] = []
  const digits: string[] = []
  const coloredCells = coloredClone ? new Map<number, string>() : undefined
  const fortressShaded = new Set<number>()
  for (const row of data.grid) {
    if (!Array.isArray(row) || row.length !== size) throw new Error('This f-puzzles export has an invalid grid.')
    for (const cell of row) {
      if (!record(cell) || cell.given && (!/^[1-9]$/.test(String(cell.value)) || Number(cell.value) > size)) {
        throw new Error('This f-puzzles export has invalid givens.')
      }
      const index = digits.length
      if (coloredCells) {
        const shade = cloneCellColor(cell)
        if (shade) coloredCells.set(index, shade)
      }
      for (const [key, value] of Object.entries(cell)) {
        if (coloredClone && (key === 'c' || key === 'cArray')) continue
        if (key === 'c' && fortressCells && typeof value === 'string') {
          if (/^#a8a8a8$/i.test(value)) fortressShaded.add(index)
          else if (!/^#ffffff$/i.test(value)) throw new Error('This Fortress puzzle has an unsupported cell color.')
          continue
        }
        if (!['value', 'given', 'region', 'centerPencilMarks', 'cornerPencilMarks'].includes(key) && hasData(value)) {
          throw new Error(`This f-puzzles cell clue is not supported yet (${key}).`)
        }
      }
      // F-Puzzles omits labels for default regions. Keep row defaults on 3×3, 5×5, and 7×7.
      // For 4×4 and 6×6 Jigsaw grids, infer boxes only when row defaults are invalid.
      const region = eight ? useDefaultEightRegions ? defaultEightRegions![index] : undefined
        : defaultRowRegions ? Math.floor(index / size)
          : jigsaw && boxJigsawDefaults && size === 4 ? gridRegionIndex({ size: 4, boxRows: 2, boxColumns: 2 }, index)
            : jigsaw && boxJigsawDefaults && size === 6 ? gridRegionIndex({ size: 6, boxRows: 2, boxColumns: 3 }, index)
              : jigsaw ? Math.floor(index / size)
                : mini ? Math.floor(index / 8) * 2 + Math.floor(index % 4 / 2)
                  : standardRegion(index)
      labels.push(cell.region === undefined ? region : cell.region)
      digits.push(cell.given ? String(cell.value) : '0')
    }
  }
  if (fortressCells && (fortressShaded.size !== fortressCells.length || fortressCells.some(cell => !fortressShaded.has(cell)))) {
    throw new Error('This Fortress puzzle has gray cells that do not match its Maximum clues.')
  }
  if (size === 6) {
    const regular = fromFPuzzlesSixBySix(data, digits.join(''), fog)
    if (regular) return regular
  }
  if (nineNabnerRuleset) {
    if (!fpSuccessMessage(data)) throw new Error('This f-puzzles export has unsupported success-message metadata.')
    const sizedRules = fpNabnerRules(data, 9)
    if (!isSizedRuleList(sizedRules, CLASSIC_GRID)) throw new Error('This f-puzzles export has invalid sized rules.')
    const authoredSolution = Array.isArray(data.solution) && data.solution.length === 81 &&
      data.solution.every(digit => /^[1-9]$/.test(String(digit))) ? data.solution.map(String).join('') : undefined
    return { givens: digits.join(''), grid: CLASSIC_GRID, sizedRules,
      ...(fog && { sizedFog: fog }),
      ...(typeof data.title === 'string' && data.title.trim() && { title: data.title.trim().slice(0, 72) }),
      ...(typeof data.author === 'string' && data.author.trim() && { sizedAuthor: data.author.trim().slice(0, 72) }),
      ...(authoredSolution && { authoredSolution }) }
  }
  if (jigsaw && isJigsawSize(size) && !eight) return fromFPuzzlesJigsaw(data, size, labels, digits.join(''), fog)
  if (mini) {
    if (!hasMiniBoxes(labels)) throw new Error('Mini Sudoku import requires four 2 × 2 boxes.')
    if (['diagonal+', 'diagonal-'].some(key => hasData(data[key]))) {
      throw new Error('This 4 × 4 f-puzzles grid has rules that Mini Sudoku cannot import yet.')
    }
    const killerDeclared = simpleSourceRules && 'killerDeclared' in simpleSourceRules ? simpleSourceRules.killerDeclared : false
    if (killerDeclared !== hasData(data.killercage)) {
      throw new Error('This f-puzzles export has rule metadata that does not match its clues.')
    }
    const thermometerPaths = hasData(data.thermometer) ? fpLinePaths(data.thermometer, size, 'thermometer') : []
    const arrows = fpJigsawArrows(data.arrow, size)
    const declaredWhisperDifference = simpleSourceRules && 'whispersMinDifference' in simpleSourceRules
      ? simpleSourceRules.whispersMinDifference : undefined
    const whisperDifference = typeof declaredWhisperDifference === 'number' ? declaredWhisperDifference : undefined
    const whispers = fpMiniWhispers(data.line, whisperDifference)
    const quadruples = fpJigsawQuadruples(data.quadruple, size)
    const xvRules = fpMiniXV(data.xv, size)
    if (!simpleSourceRules || !('arrowsDeclared' in simpleSourceRules) ||
      simpleSourceRules.thermometersDeclared !== (thermometerPaths.length > 0) ||
      simpleSourceRules.arrowsDeclared !== (arrows.length > 0) ||
      !('whispersDeclared' in simpleSourceRules) || simpleSourceRules.whispersDeclared !== (whispers.length > 0) ||
      simpleSourceRules.quadruplesDeclared !== (quadruples.length > 0) ||
      simpleSourceRules.xvDeclared !== (xvRules.length > 0)) {
      throw new Error('This f-puzzles export has rules that do not match its Mini grid clues.')
    }
    const parity = requireParityMetadata(data, size, simpleSourceRules ?? { oddDeclared: false, evenDeclared: false })
    const rules = [...fpCloneRules(data, size), ...fpSizedBooleanRules(data, size, 2, 2), ...parity.rules,
      ...fpDotRules(data, size, simpleSourceRules), ...whispers,
      ...thermometerPaths.map(cells => ({ type: 'thermometer' as const, cells })), ...arrows, ...quadruples, ...xvRules,
      ...fpSizedKillerCages(data, size)]
    if (rules.length && !isSizedRuleList(rules, MINI_GRID)) throw new Error('This 4 × 4 f-puzzles grid has invalid rules.')
    const title = typeof data.title === 'string' ? data.title.trim().slice(0, 72) : ''
    const author = typeof data.author === 'string' ? data.author.trim().slice(0, 72) : ''
    const authoredSolution = Array.isArray(data.solution) && data.solution.length === size ** 2 &&
      data.solution.every(digit => /^[1-4]$/.test(String(digit))) ? data.solution.map(String).join('') : undefined
    const metadata = { ...(title && { title }), ...(author && { sizedAuthor: author }),
      ...(authoredSolution && { authoredSolution }) }
    if (rules.length) return { ...metadata, givens: digits.join(''), grid: MINI_GRID, sizedRules: rules, ...(fog && { sizedFog: fog }) }
    return { ...metadata, givens: digits.join(''), grid: MINI_GRID, ...(fog && { sizedFog: fog }) }
  }
  const rules: VariantRule[] = []
  let countingCircleRule: SizedConstraintAlternativesRule | undefined
  let tenLineRules: Extract<SizedConstraintRule, { type: 'ten-line' }>[] = []
  if (eight) {
    const thermometerPaths = hasData(data.thermometer) ? fpLinePaths(data.thermometer, size, 'thermometer', true) : []
    const palindromePaths = hasData(data.palindrome) ? fpLinePaths(data.palindrome, size, 'palindrome', true) : []
    const arrows = fpJigsawArrows(data.arrow, size)
    const littleKillerRules = fpLittleKillerClues(data.littlekillersum, size)
    const extraRegions = fpEightExtraRegions(data.extraregion, size)
    if (!eightSourceRules || eightSourceRules.thermometersDeclared !== Boolean(thermometerPaths.length) ||
      eightSourceRules.arrowBaseDeclared && !eightSourceRules.arrowsDeclared ||
      eightSourceRules.arrowsDeclared !== Boolean(arrows.length) ||
      eightSourceRules.diagonalsDeclared !== (data['diagonal+'] === true && data['diagonal-'] === true) ||
      (data['diagonal+'] === true) !== (data['diagonal-'] === true) ||
      eightSourceRules.palindromesDeclared !== Boolean(palindromePaths.length) ||
      eightSourceRules.littleKillerDeclared !== Boolean(littleKillerRules.length) ||
      eightSourceRules.killerDeclared !== hasData(data.killercage) ||
      eightSourceRules.standardBaseDeclared && eightSourceRules.extraRegionCount !== undefined &&
        eightSourceRules.extraRegionCount !== extraRegions.length) {
      throw new Error('This 8 × 8 f-puzzles export has rules that do not match its clues.')
    }
    fpEightThermometerArtwork(data.line, data.circle, size, thermometerPaths)
    const thermometers = thermometerPaths.map(cells => ({ type: 'thermometer' as const, cells }))
    const parity = requireParityMetadata(data, size, eightSourceRules)
    const dotRules = fpDotRules(data, size, eightSourceRules)
    if (eightSourceRules.labeledDifferenceDeclared && (!Array.isArray(data.difference) || !data.difference.length ||
      data.difference.some(clue => !record(clue) || !Object.hasOwn(clue, 'value')))) {
      throw new Error('This 8 × 8 f-puzzles export has labeled dots that do not match its ruleset.')
    }
    rules.push(...thermometers, ...palindromePaths.map(cells => ({ type: 'palindrome' as const, cells })),
      ...arrows, ...parity.rules, ...dotRules, ...extraRegions)
  }
  if (size === 9) {
    if (!fpSuccessMessage(data) && !mountElbrus) throw new Error('This f-puzzles export has unsupported success-message metadata.')
    for (const [field, name] of [['antiknight', 'Anti-Knight'], ['antiking', 'Anti-King'],
      ['disjointgroups', 'Disjoint Groups'], ['nonconsecutive', 'Non-Consecutive']] as const) {
      if (data[field] !== undefined && typeof data[field] !== 'boolean') {
        throw new Error(`This f-puzzles export has an invalid ${name} flag.`)
      }
    }
    if (data.antiknight === true) rules.push({ type: 'anti-knight' })
    if (data.antiking === true) rules.push({ type: 'anti-king' })
    if (data.disjointgroups === true) {
      for (let position = 0; position < 9; position++) {
        const cells = Array.from({ length: 9 }, (_, box) => {
          const row = Math.floor(box / 3) * 3 + Math.floor(position / 3)
          const column = box % 3 * 3 + position % 3
          return row * 9 + column
        })
        rules.push({ type: 'extra-house', cells })
      }
    }
    if (data.nonconsecutive === true) rules.push({ type: 'non-consecutive' })
    const tenLines = fpNineTenLines(data.line, nineSourceRules?.tenLinesDeclared ?? false)
    tenLineRules = tenLines.rules
    const styledLines = fpNineStyledLines(tenLines.remaining, {
      german: nineSourceRules?.whispersMinDifference,
      dutch: nineSourceRules?.dutchWhispersMinDifference,
      zipper: nineSourceRules?.zipperDeclared,
      regionSum: nineSourceRules?.regionSumDeclared,
    }, nineSourceRules?.zipperDeclared ?? false)
    const zipperMarkers = fpNineZipperMarkers(data.circle, size, styledLines.zipperPaths.length > 0)
    const zipperRules = fpNineZipperPaths(styledLines.zipperPaths, zipperMarkers.centers, styledLines.zipperPaths.length > 0)
    const germanWhispersMismatch = (nineSourceRules?.whispersMinDifference !== undefined) !== styledLines.germanWhispers
    const dutchWhispersMismatch = (nineSourceRules?.dutchWhispersMinDifference !== undefined) !== styledLines.dutchWhispers
    if (germanWhispersMismatch) {
      throw new Error('This f-puzzles export has German Whispers rules that do not match its clues.')
    }
    if (dutchWhispersMismatch) {
      throw new Error('This f-puzzles export has Dutch Whispers rules that do not match its clues.')
    }
    if (Boolean(nineSourceRules?.sameParityLineDeclared) !== styledLines.sameParityLine) {
      throw new Error('This f-puzzles export has colored line rules that do not match its clues.')
    }
    if (Boolean(nineSourceRules?.zipperDeclared) !== Boolean(styledLines.zipper || zipperRules.length)) {
      throw new Error('This f-puzzles export has Zipper lines that do not match its clues.')
    }
    if (Boolean(nineSourceRules?.tenLinesDeclared) !== Boolean(tenLines.rules.length)) {
      throw new Error('This f-puzzles export has Ten Lines that do not match its clues.')
    }
    if (Boolean(nineSourceRules?.regionSumDeclared) !== styledLines.regionSum) {
      throw new Error('This f-puzzles export has Region Sum rules that do not match its clues.')
    }
    const minimumRules = fpNineMinimumMaximum(data.minimum, 'minimum')
    const maximumRules = fpNineMinimumMaximum(data.maximum, 'maximum')
    if (Boolean(nineSourceRules?.minimumMaximumDeclared) !== Boolean(minimumRules.length) ||
      Boolean(nineSourceRules?.minimumMaximumDeclared) !== Boolean(maximumRules.length)) {
      throw new Error('This f-puzzles export has Minimum/Maximum rules that do not match its clues.')
    }
    const hasThermometerData = hasData(data.thermometer)
    const thermometerRules = fpNineThermometers(data.thermometer, nineSourceRules?.minStep)
    const arrowRules = fpNineArrows(data.arrow)
    const pillArrowDigits = new Set(arrowRules.flatMap(rule => rule.type === 'pill-arrow' ? [rule.pill.length as 2 | 3] : []))
    const declaredPillArrowDigits = new Set(nineSourceRules?.pillArrowDigits ?? [])
    const pillArrowRulesMismatch = pillArrowDigits.size !== declaredPillArrowDigits.size ||
      [...pillArrowDigits].some(digits => !declaredPillArrowDigits.has(digits))
    const palindromeRules = fpNinePalindromes(data.palindrome)
    if (nineSourceRules?.copycatDeclared && (palindromeRules.length !== 1 || zipperRules.length !== 1 ||
      palindromeRules[0].type !== 'palindrome' || palindromeRules[0].cells.length !== zipperRules[0].cells.length)) {
      throw new Error('This f-puzzles export has Copycat lines that do not match its rules.')
    }
    const copycatRules: VariantRule[] = nineSourceRules?.copycatDeclared
      ? [{ type: 'copycat', lines: [palindromeRules[0].type === 'palindrome' ? palindromeRules[0].cells : [], zipperRules[0].cells] }]
      : []
    const betweenRules = fpNineBetweenLines(data.betweenline)
    const quadrupleRules = fpNineQuadruples(data.quadruple)
    const xSumRules = fpXSumTextClues(data, size, nineSourceRules?.xSumsDeclared ?? false, 0.7)
    const xvRules = fpNineXV(data.xv, data.negative, size, {
      xvFiveDeclared: nineSourceRules?.xvFiveDeclared ?? false,
      xvTenDeclared: nineSourceRules?.xvTenDeclared ?? false,
      xvAllGivenDeclared: nineSourceRules?.xvAllGivenDeclared ?? false,
    })
    const { oddRules, evenRules } = fpParityData(data, size)
    const countingCircles = fpNineCountingCircles(kropkiCounterRules ? undefined : zipperMarkers.otherCircles, size, nineSourceRules?.countingCirclesDeclared ?? false)
    const dotRules = fpDotRules(data, size, kropkiCounterRules ?? nineSourceRules?.kropki)
    countingCircleRule = countingCircles.rule
    const antiKropkiRules = kropkiCounterRules ? [] : fpAntiKropkiRules(countingCircles.remaining, size, nineSourceRules?.antiKropkiDeclared ?? false)
    const parityDeclared = Boolean(nineSourceRules?.oddDeclared || nineSourceRules?.evenDeclared)
    const conflictingParityCells = oddRules.some(odd => odd.type === 'parity' && evenRules.some(even => even.type === 'parity' &&
      odd.cells.some(cell => even.cells.includes(cell))))
    if (conflictingParityCells) throw new Error('This f-puzzles export has Odd and Even clues that mark the same cell.')
    if (nineSourceRules?.thermometersDeclared && !hasThermometerData ||
      hasThermometerData && !nineSourceRules?.thermometersDeclared ||
      nineSourceRules?.minStep !== undefined && !thermometerRules.some(rule => rule.type === 'fast-thermometer') ||
      nineSourceRules?.arrowsDeclared && !hasData(data.arrow) ||
      hasData(data.arrow) && !nineSourceRules?.arrowsDeclared ||
      pillArrowRulesMismatch ||
      nineSourceRules?.palindromesDeclared && !palindromeRules.length ||
      nineSourceRules?.palindromeCount !== undefined && nineSourceRules.palindromeCount !== palindromeRules.length ||
      styledLines.zipper && zipperRules.length ||
      nineSourceRules?.copycatDeclared && copycatRules.length !== 1 ||
      nineSourceRules?.quadruplesDeclared && !quadrupleRules.length ||
      hasData(data.quadruple) && !nineSourceRules?.quadruplesDeclared ||
      nineSourceRules?.killerDeclared && !hasData(data.killercage) ||
      nineSourceRules?.disjointGroupsDeclared && data.disjointgroups !== true ||
      Boolean(nineSourceRules?.betweenLinesDeclared) !== Boolean(betweenRules.length) ||
      nineSourceRules?.antiKnightDeclared && data.antiknight !== true ||
      nineSourceRules?.oddDeclared && !oddRules.length ||
      nineSourceRules?.evenDeclared && !evenRules.length ||
      parityDeclared && (nineSourceRules?.oddDeclared !== Boolean(oddRules.length) || nineSourceRules?.evenDeclared !== Boolean(evenRules.length))) {
      throw new Error('This f-puzzles export has rules that do not match its clues.')
    }
    rules.push(...styledLines.rules, ...zipperRules, ...minimumRules, ...maximumRules, ...thermometerRules, ...arrowRules, ...palindromeRules, ...copycatRules, ...betweenRules, ...quadrupleRules, ...oddRules, ...evenRules,
      ...dotRules, ...antiKropkiRules, ...xSumRules, ...xvRules)
    if (kropkiCounterRules) {
      const squareCells = fpKropkiCounterCells(data.rectangle, 'square', size)
      const circleCells = fpKropkiCounterCells(data.circle, 'circle', size)
      const shownWhitePairs = dotRules.flatMap(rule => rule.type === 'kropki' ? rule.consecutive?.pairs ?? [] : [])
      rules.push({ type: 'kropki-counter', squareCells, circleCells, shownWhitePairs })
    }
  }
  rules.push(...fpCloneRules(data, size))
  rules.push(...fpLittleKillerClues(data.littlekillersum, size))
  rules.push(...fpSandwichClues(data.sandwichsum, size))
  for (const key of ['diagonal+', 'diagonal-']) {
    if (data[key] !== undefined && typeof data[key] !== 'boolean') throw new Error('This f-puzzles export has an invalid diagonal.')
  }
  if (data['diagonal+'] === true) rules.push({ type: 'diagonal', diagonal: 'anti' })
  if (data['diagonal-'] === true) rules.push({ type: 'diagonal', diagonal: 'main' })
  const coloredArtwork = coloredCells && coloredCloneShapes(coloredCells)
  const authoredClone = coloredCloneRuleset ? coloredArtwork : undefined
  if (authoredClone) rules.push(...authoredClone.rules)
  if (mountElbrus) {
    rules.push({ type: 'killer-cages', cages: fpMountElbrusCages(data) }, { type: 'doublers' })
  } else if (hasData(data.killercage)) {
    if (!Array.isArray(data.killercage)) throw new Error('This f-puzzles export has invalid Killer cages.')
    const cages = data.killercage.flatMap((cage: unknown) => {
      if (!record(cage) || !Array.isArray(cage.cells)) throw new Error('This f-puzzles export has an invalid Killer cage.')
      const cells = cage.cells.map(cell => fpCellIndex(cell, size))
      // These publications use unsummed outlines around the colored Clone cells.
      if (authoredClone && Object.keys(cage).length === 1 &&
        authoredClone.outlines.delete([...cells].sort((a, b) => a - b).join(','))) return []
      if (!/^[0-9]{1,2}$/.test(String(cage.value))) {
        throw new Error('This f-puzzles export has a Killer cage without a valid sum.')
      }
      return [{ cells, sum: Number(cage.value) }]
    })
    if (cages.length) rules.push({ type: 'killer-cages', cages })
  }
  if (eight) {
    const explicitRegions = labels.every((label): label is number => typeof label === 'number' && Number.isInteger(label) && label >= 0 && label < 8)
      ? labels as number[] : undefined
    if (!explicitRegions) throw new Error('This 8 × 8 puzzle has an invalid box layout.')
    const rectangular = rectangularGridFromRegions(8, explicitRegions)
    const grid: SizedGrid = rectangular ?? { size: 8, regions: regionsFromMembership(explicitRegions, 8) }
    if (!rectangular && !isJigsawGrid(grid)) throw new Error('This 8 × 8 puzzle has an invalid region layout.')
    const boxRows = 'boxRows' in grid ? grid.boxRows : 2
    const boxColumns = 'boxColumns' in grid ? grid.boxColumns : 4
    const booleanRules = fpSizedBooleanRules(data, 8, boxRows, boxColumns)
    if (eightSourceRules?.disjointGroupsDeclared && data.disjointgroups !== true) {
      throw new Error('This 8 × 8 f-puzzles export has Disjoint Groups that do not match its ruleset.')
    }
    rules.push(...booleanRules)
    if (!isSizedRuleList(rules, grid)) throw new Error('This 8 × 8 f-puzzles puzzle contains invalid rules.')
    const title = typeof data.title === 'string' ? data.title.trim().slice(0, 72) : ''
    const author = typeof data.author === 'string' ? data.author.trim().slice(0, 72) : ''
    const solutionField = Array.isArray(data.solution) && data.solution.length === size ** 2 &&
      data.solution.every(digit => /^[1-8]$/.test(String(digit))) ? data.solution.map(String).join('') : undefined
    const solutionCells = data.grid.flat() as unknown[]
    const gridSolution = solutionCells.every(cell => record(cell) && /^[1-8]$/.test(String(cell.value)))
      ? solutionCells.map(cell => String((cell as Record<string, unknown>).value)).join('') : undefined
    const authoredSolution = solutionField ?? gridSolution
    return { givens: digits.join(''), grid, sizedRules: rules, ...(fog && { sizedFog: fog }), ...(title && { title }), ...(author && { sizedAuthor: author }),
      ...(authoredSolution && { authoredSolution }) }
  }
  const regions = readRegions(labels)
  const title = typeof data.title === 'string' ? data.title.trim().slice(0, 72) : ''
  const author = typeof data.author === 'string' ? data.author.trim().slice(0, 72) : ''
  const solutionField = Array.isArray(data.solution) && data.solution.length === 81 &&
    data.solution.every(digit => /^[1-9]$/.test(String(digit)))
    ? data.solution.map(String).join('') : undefined
  const gridSolution = size === 9 && data.grid.flat().every(cell =>
    record(cell) && /^[1-9]$/.test(String(cell.value)) && Object.keys(cell).every(key => key === 'value' || key === 'given'))
    ? data.grid.flatMap(row => row.map((cell: Record<string, unknown>) => String(cell.value))).join('')
    : undefined
  const authoredSolution = solutionField ?? gridSolution
  if (tenLineRules.length) {
    if (regions?.type === 'jigsaw') {
      throw new Error('This F-Puzzles Ten Lines puzzle needs a regular 9 × 9 grid.')
    }
    const grid: SizedGrid = CLASSIC_GRID
    const sizedRules: unknown[] = [...rules, ...tenLineRules, ...(countingCircleRule ? [countingCircleRule] : [])]
    if (!isSizedRuleList(sizedRules, grid)) {
      throw new Error('This F-Puzzles Ten Lines puzzle has an unsupported rule combination.')
    }
    return { givens: digits.join(''), grid, sizedRules, ...(fog && { sizedFog: fog }), ...(title && { title }),
      ...(author && { sizedAuthor: author }), ...(authoredSolution && { authoredSolution }) }
  }
  if (countingCircleRule) {
    if (regions?.type === 'jigsaw') {
      throw new Error('This F-Puzzles Counting Circles puzzle needs a regular 9 × 9 grid.')
    }
    const grid: SizedGrid = CLASSIC_GRID
    const sizedRules: unknown[] = [...rules, countingCircleRule]
    if (!isSizedRuleList(sizedRules, grid)) {
      throw new Error('This f-puzzles Counting Circles puzzle has an unsupported rule combination.')
    }
    return { givens: digits.join(''), grid, sizedRules, ...(fog && { sizedFog: fog }), ...(title && { title }),
      ...(author && { sizedAuthor: author }), ...(authoredSolution && { authoredSolution }) }
  }
  const imported = makeImportedPuzzle(digits.join(''), rules, regions, fog)
  return {
    ...imported,
    ...(coloredArtwork && { givenCellColors: coloredArtwork.givenCellColors }),
    ...(title && { title }),
    ...(author && { sizedAuthor: author }),
    ...(authoredSolution && { authoredSolution }),
  }
}

export const fPuzzles = {
  format: 'f-puzzles',
  links: {
    domains: ['f-puzzles.com'],
    async read(url) {
      const loads = url.searchParams.getAll('load')
      const ids = url.searchParams.getAll('id')
      if (loads.length === 1 && ids.length === 0) return fromFPuzzles(loads[0], 'f-puzzles')
      if (loads.length === 0 && ids.length === 1 && /^[A-Za-z0-9_-]{1,32}$/.test(ids[0])) {
        const { code } = await fetchPublishedExport('f-puzzles', ids[0])
        return fromFPuzzles(code, 'f-puzzles')
      }
      return fromFPuzzles('', 'f-puzzles')
    },
  },
  readText(text) {
    if (FP_CODE.test(text)) return fromFPuzzles(text.replace(FP_CODE, ''), 'f-puzzles')
  },
  readUnmarkedText(text) {
    if (/^N4[A-Za-z0-9+/=]+$/.test(text)) return fromFPuzzles(text, 'f-puzzles')
    if (!text.startsWith('{')) return
    let data: unknown
    try { data = JSON.parse(text) } catch { return }
    if (record(data) && 'size' in data && 'grid' in data) return fromFPuzzlesData(data)
  },
} as const satisfies PuzzleImporter

