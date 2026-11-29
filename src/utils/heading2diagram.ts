/**
 * heading2diagram — TypeScript port of heading2diagram.py (v2.0.0)
 * https://github.com/sekita/heading2diagram
 * MIT License, Copyright (c) 2026 heading2diagram contributors
 *
 * Replaces the ```heading2diagram code fences of a Markdown document with
 * the Mermaid (flowchart / block / ishikawa / pie / venn / quadrantChart) or
 * PlantUML (mindmap / salt) diagram source generated from the "heading
 * format" text inside them. Diagram types and options are written on the
 * opening fence line (block options), e.g. ```heading2diagram -t star --degree 30
 *
 * `runHeading2Diagram` is a line-for-line port of the CLI (`convertDocument`
 * and `processBlock`) and is kept byte-compatible with the Python reference
 * outputs (see `__tests__/utils/heading2diagram.test.ts`). The block options
 * are parsed like the CLI does (shlex + argparse, Python 3.13 behaviour), and
 * every diagnostic message is kept exactly as the original program prints it.
 *
 * The second half of the file (`convertHeadingBlock`, `parseHeadingSettings`,
 * the gallery, …) is the editor-facing API used by the Mermaid node.
 */

// ---------------------------------------------------------------------------
// Constants (diagram types, options, notation tables)
// ---------------------------------------------------------------------------

export const typeIdList = [
  'hier-mind', 'hier-mindlabel', 'hier-block', 'hier-flow', 'fishBone', 'pie', 'venn',
  'table', 'tablec', 'table1', 'table1c', 'table2', 'table2c', 'table3', 'table3c',
  'struct-flow', 'quadrant', 'star', 'genogram',
] as const;
export type HeadingTypeId = (typeof typeIdList)[number];

/** Types generated when a block has no `-t`. */
export const defaultTypeIds: readonly string[] = [
  'hier-mind', 'hier-mindlabel', 'hier-block', 'hier-flow', 'fishBone', 'pie', 'venn',
  'table', 'struct-flow', 'quadrant', 'star',
];
export const tableTypeIds: readonly string[] = [
  'table', 'tablec', 'table1', 'table1c', 'table2', 'table2c', 'table3', 'table3c',
];
export const plantumlTypeIds: ReadonlySet<string> = new Set(['hier-mind', 'hier-mindlabel', ...tableTypeIds]);

export const directionChoices = ['TB', 'TD', 'BT', 'LR', 'RL'] as const;
export const layoutChoices = ['tight', 'normal', 'spacyX', 'spacyY', 'spacyXY', 'spacyPadding'] as const;
export const lineChoices = [
  'dotted', 'solid', 'thick', 'dottedArrow', 'solidArrow', 'thickArrow',
  'solidReverseArrow', 'dottedReverseArrow', 'thickReverseArrow',
  'solidBidirectionalArrow', 'dottedBidirectionalArrow', 'thickBidirectionalArrow',
] as const;
export const arrowDirectionChoices = ['default', 'reverse'] as const;
export const curveChoices = [
  'default', 'linear', 'bumpX', 'bumpY', 'cardinal', 'catmullRom',
  'monotoneX', 'monotoneY', 'natural', 'step',
] as const;

/** Options whose value is one of a fixed list. */
export type ChoiceHeadingOptionName = 'direction' | 'layout' | 'line' | 'arrowDirection' | 'curve';
/** Numeric options of `star`. */
export type NumericHeadingOptionName = 'degree' | 'span' | 'radius' | 'blockWidth';
export type HeadingOptionName = ChoiceHeadingOptionName | NumericHeadingOptionName;
export type HeadingOptions = Record<HeadingOptionName, string>;
export type ExplicitHeadingOptions = Partial<HeadingOptions>;

/** Every option, in the order the CLI defines them. */
export const optionOrder: readonly HeadingOptionName[] = [
  'direction', 'layout', 'line', 'arrowDirection', 'curve', 'degree', 'span', 'radius', 'blockWidth',
];
export const numericOptionNames: readonly NumericHeadingOptionName[] = ['degree', 'span', 'radius', 'blockWidth'];
export const isNumericHeadingOption = (name: string): name is NumericHeadingOptionName =>
  (numericOptionNames as readonly string[]).includes(name);

/**
 * Values offered by the editor for each option. For the choice options this
 * is the full list the CLI accepts; for the numeric `star` options it is a
 * set of presets (any valid number is accepted, see `isValidHeadingOptionValue`).
 * `radius` and `blockWidth` are ratios to the automatically computed values.
 */
export const optionChoices: Record<HeadingOptionName, readonly string[]> = {
  direction: directionChoices,
  layout: layoutChoices,
  line: lineChoices,
  arrowDirection: arrowDirectionChoices,
  curve: curveChoices,
  degree: ['0', '30', '45', '90'],
  span: ['1', '2', '4', '8'],
  radius: ['0.8', '1.2', '1.5', '2'],
  blockWidth: ['0.5', '0.8', '1.2', '1.5'],
};
/** Effective defaults. '' means "automatic" (radius, ratio 1) / ratio 1 (blockWidth). */
export const defaultHeadingOptions: HeadingOptions = {
  direction: 'TB', layout: 'normal', line: 'solid', arrowDirection: 'default', curve: 'default',
  degree: '0', span: '4', radius: '', blockWidth: '',
};
const optionFlags: Record<HeadingOptionName, string> = {
  direction: '--direction', layout: '--layout', line: '--line',
  arrowDirection: '--arrowDirection', curve: '--curve',
  degree: '--degree', span: '--span', radius: '--radius', blockWidth: '--blockWidth',
};
/** Options that affect each diagram type (in CLI order). Types not listed take none. */
export const meaningfulOptions: Record<string, readonly HeadingOptionName[]> = {
  'hier-mind': ['direction', 'layout', 'line'],
  'hier-mindlabel': ['direction', 'layout', 'line'],
  'hier-block': ['direction', 'layout', 'line', 'arrowDirection'],
  'hier-flow': ['direction', 'layout', 'line', 'arrowDirection', 'curve'],
  'struct-flow': ['layout', 'line'],
  star: ['layout', 'line', 'arrowDirection', 'degree', 'span', 'radius', 'blockWidth'],
  genogram: ['layout'],
};

const lineNameMap = new Map<string, string>([
  ['実線', 'solid'], ['点線', 'dotted'], ['太線', 'thick'],
  ['実線矢印', 'solidArrow'], ['点線矢印', 'dottedArrow'], ['太線矢印', 'thickArrow'],
  ['実線逆矢印', 'solidReverseArrow'], ['点線逆矢印', 'dottedReverseArrow'],
  ['太線逆矢印', 'thickReverseArrow'],
  ['実線双方向矢印', 'solidBidirectionalArrow'], ['点線双方向矢印', 'dottedBidirectionalArrow'],
  ['太線双方向矢印', 'thickBidirectionalArrow'],
  ...lineChoices.map((lineStyle): [string, string] => [lineStyle, lineStyle]),
]);

/** (Japanese name, English name, Mermaid notation before / after the text). */
const shapeTable: ReadonlyArray<readonly [string, string, string, string]> = [
  ['四角', 'rect', '["', '"]'],
  ['角丸', 'rounded', '("', '")'],
  ['スタ', 'stadium', '(["', '"])'],
  ['サブ', 'fr-rect', '[["', '"]]'],
  ['円柱', 'cyl', '[("', '")]'],
  ['円形', 'circle', '(("', '"))'],
  ['非対', 'odd', '>"', '"]'],
  ['ひし', 'diam', '{"', '"}'],
  ['六角', 'hex', '{{"', '"}}'],
  ['四右', 'lean-r', '[/"', '"/]'],
  ['四左', 'lean-l', '[\\"', '"\\]'],
  ['台形', 'trap-b', '[/"', '"\\]'],
  ['逆台', 'trap-t', '[\\"', '"/]'],
  ['重円', 'dbl-circ', '((("', '")))'],
  ['無枠', 'borderless', '["', '"]'],
];
const shapeNameMap = new Map<string, string>();
const shapeFormat = new Map<string, readonly [string, string]>();
for (const [jaName, enName, pre, post] of shapeTable) {
  shapeNameMap.set(jaName, enName);
  shapeNameMap.set(enName, enName);
  shapeFormat.set(enName, [pre, post]);
}

const flowSymbols: Record<string, string> = {
  solid: '---', dotted: '-.-', thick: '===',
  solidArrow: '-->', dottedArrow: '-.->', thickArrow: '==>',
};
const blockSymbols: Record<string, string> = {
  solid: '---', dotted: '-.-', thick: '===',
  solidArrow: '--->', dottedArrow: '-.->', thickArrow: '===>',
  solidReverseArrow: '<---', dottedReverseArrow: '<-.-', thickReverseArrow: '<===',
  solidBidirectionalArrow: '<--->', dottedBidirectionalArrow: '<-.->',
  thickBidirectionalArrow: '<===>',
};
const blockReversedSymbols: Record<string, string> = {
  ...blockSymbols,
  solidArrow: '<---', dottedArrow: '<-.-', thickArrow: '<===',
  solidReverseArrow: '--->', dottedReverseArrow: '-.->', thickReverseArrow: '===>',
};
const reverseOrBidirectional: Record<string, string> = {
  solidReverseArrow: 'solid', solidBidirectionalArrow: 'solid',
  dottedReverseArrow: 'dotted', dottedBidirectionalArrow: 'dotted',
  thickReverseArrow: 'thick', thickBidirectionalArrow: 'thick',
};
const arrowStrip: Record<string, string> = {
  ...reverseOrBidirectional,
  solidArrow: 'solid', dottedArrow: 'dotted', thickArrow: 'thick',
};
const flowReverseDirection: Record<string, string> = { TB: 'BT', TD: 'BT', BT: 'TB', LR: 'RL', RL: 'LR' };

const blockSpacyFrontmatter = ['---', 'config:', '  block:', '    padding: 30', '---'];

// star (10.9.1)
const wideCharWidth = 16;
const narrowCharWidth = 9;
const blockPaddingX = 30;
const blockHeight = 40;
const labelPaddingX = 8;
const labelHeight = 24;
const angleWeight = 2.0;
const sizePenalty = 0.5;
const searchRange = 1.5;
/** [minLineLength, labelMargin, minBlockGap, cellGap] per --layout (`tight` has its own placement). */
const starLayoutValues: Record<string, readonly [number, number, number, number]> = {
  normal: [30, 16, 16, 8],
  spacyX: [60, 32, 32, 8],
  spacyY: [60, 32, 32, 8],
  spacyXY: [60, 32, 32, 8],
  spacyPadding: [30, 16, 16, 30],
};
const tightScaleX = 1.2;
const tightScaleY = 1.7;
const tightMaxScale = 1000;

// genogram (10.11)
const genderMap = new Map<string, string>([['m', 'm'], ['ｍ', 'm'], ['f', 'f'], ['ｆ', 'f'], ['q', 'q'], ['ｑ', 'q']]);
const genderShape: Record<string, string> = { m: 'rect', f: 'trap-b', q: 'circle' };
const genderSelfShape: Record<string, string> = { m: 'fr-rect', f: 'hex', q: 'dbl-circ' };
const genogramSeparatorRe = /[&＆](結婚|離婚)/g;

const fullWidthSpace = '　';

// Python's `str.isspace` set: `\s`/`\S` in the reference program's regular
// expressions use it, and it differs slightly from JavaScript's `\s`.
const pyWhitespace = '\\t\\n\\v\\f\\r\\x1c-\\x1f \\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000';
const pyWhitespaceRe = new RegExp(`[${pyWhitespace}]`);

const headingRe = /^(#+)(?:[ \t]+([\s\S]*))?$/;
const headingTypoRe = new RegExp(`^#+[^${pyWhitespace}]`);
const colorRe = /^([\s\S]*):(#(?:[0-9A-Fa-f]{6}|[0-9A-Fa-f]{3}))$/;
const colorTypoRe = new RegExp(`:#[^${pyWhitespace}]*$`);
const modifierRe = /^([^ \t;]*);/;
const numberRe = /^[0-9]+(\.[0-9]+)?$/;
const openFenceRe = /^(`{3,}|~{3,})([\s\S]*)$/;

// ---------------------------------------------------------------------------
// Small helpers mirroring Python semantics
// ---------------------------------------------------------------------------

const isBlank = (ch: string): boolean => ch === ' ' || ch === '\t';

function stripLeft(text: string): string {
  let start = 0;
  while (start < text.length && isBlank(text[start])) start++;
  return text.slice(start);
}

function stripRight(text: string): string {
  let end = text.length;
  while (end > 0 && isBlank(text[end - 1])) end--;
  return text.slice(0, end);
}

/** `text.strip(' \t')`: removes half-width spaces and tabs only. */
const stripBlank = (text: string): string => stripLeft(stripRight(text));

/** `text.strip()` with no argument (every Unicode whitespace character). */
function pyStrip(text: string): string {
  let start = 0;
  let end = text.length;
  while (start < end && pyWhitespaceRe.test(text[start])) start++;
  while (end > start && pyWhitespaceRe.test(text[end - 1])) end--;
  return text.slice(start, end);
}

/** Python's `%` for floats (the result takes the sign of the divisor). */
function pyMod(value: number, divisor: number): number {
  let mod = value % divisor;
  if (mod) {
    if ((divisor < 0) !== (mod < 0)) mod += divisor;
  } else {
    mod = divisor < 0 ? -0 : 0;
  }
  return mod;
}

/** Splits `a` into high and low halves (Dekker) for exact products. */
function splitDouble(a: number): [number, number] {
  const c = 134217729 * a; // 2^27 + 1
  const high = c - (c - a);
  return [high, a - high];
}

/** Exact product `a * b` as an unevaluated sum [product, error]. */
function twoProduct(a: number, b: number): [number, number] {
  const product = a * b;
  const [aHigh, aLow] = splitDouble(a);
  const [bHigh, bLow] = splitDouble(b);
  const error = ((aHigh * bHigh - product) + aHigh * bLow + aLow * bHigh) + aLow * bLow;
  return [product, error];
}

/**
 * `math.hypot(x, y)`. CPython computes it (almost always) correctly rounded;
 * `Math.hypot` may be 1 ulp off, so the sum of squares is kept exact and one
 * corrected Newton step is applied, as CPython does.
 */
function pyHypot(x: number, y: number): number {
  x = Math.abs(x);
  y = Math.abs(y);
  if (x === 0) return y;
  if (y === 0) return x;
  const [xx, xxError] = twoProduct(x, x);
  const [yy, yyError] = twoProduct(y, y);
  const sum = xx + yy;
  const virtual = sum - xx;
  const sumError = (xx - (sum - virtual)) + (yy - virtual);
  const low = sumError + xxError + yyError;
  let root = Math.sqrt(sum + low);
  const [square, squareError] = twoProduct(root, root);
  const residual = ((sum - square) - squareError) + low;
  root += residual / (2 * root);
  return root;
}

/** `sum()` of floats (Python 3.12+ uses Neumaier's compensated summation). */
function pySum(values: number[]): number {
  let total = 0;
  let compensation = 0;
  for (const value of values) {
    const next = total + value;
    if (Math.abs(total) >= Math.abs(value)) compensation += (total - next) + value;
    else compensation += (value - next) + total;
    total = next;
  }
  return total + compensation;
}

const degToRad = Math.PI / 180;
const radToDeg = 180 / Math.PI;

/** Python `format(value, 'g')`. */
function formatG(value: number): string {
  if (value === 0) return Object.is(value, -0) ? '-0' : '0';
  if (!Number.isFinite(value)) return Number.isNaN(value) ? 'nan' : (value > 0 ? 'inf' : '-inf');
  const exponential = value.toExponential(5);
  const exponent = Number(exponential.slice(exponential.indexOf('e') + 1));
  const trimZeros = (text: string): string => (text.includes('.') ? text.replace(/0+$/, '').replace(/\.$/, '') : text);
  if (exponent < -4 || exponent >= 6) {
    const mantissa = trimZeros(exponential.slice(0, exponential.indexOf('e')));
    const sign = exponent < 0 ? '-' : '+';
    return `${mantissa}e${sign}${String(Math.abs(exponent)).padStart(2, '0')}`;
  }
  return trimZeros(value.toFixed(5 - exponent));
}

/** Replaces Unicode decimal digits (e.g. full-width `３`) with ASCII ones, as Python's int()/float() accept them. */
function asciiDigits(text: string): string {
  let result = '';
  for (const ch of text) {
    if (/\p{Nd}/u.test(ch) && !/[0-9]/.test(ch)) {
      // Decimal digit blocks are runs of whole 0-9 sequences.
      let start = ch.codePointAt(0)!;
      while (/\p{Nd}/u.test(String.fromCodePoint(start - 1))) start--;
      result += String((ch.codePointAt(0)! - start) % 10);
    } else {
      result += ch;
    }
  }
  return result;
}

const pyFloatRe = /^[+-]?(?:(?:[0-9](?:_?[0-9])*)?\.[0-9](?:_?[0-9])*|[0-9](?:_?[0-9])*\.?)(?:[eE][+-]?[0-9](?:_?[0-9])*)?$/;
const pyIntRe = /^[+-]?[0-9](?:_?[0-9])*$/;

/** float(text) when it is finite, otherwise null (inf / nan / invalid). */
export function parseFiniteFloat(text: string): number | null {
  const stripped = asciiDigits(pyStrip(text));
  if (!pyFloatRe.test(stripped)) return null;
  const value = Number(stripped.replace(/_/g, ''));
  return Number.isFinite(value) ? value : null;
}

/** int(text), or null when Python would raise ValueError. */
function parsePyInt(text: string): number | null {
  const stripped = asciiDigits(pyStrip(text));
  if (!pyIntRe.test(stripped)) return null;
  return Number(stripped.replace(/_/g, ''));
}

/** East Asian Width "W"/"F" (`unicodedata.east_asian_width`, Unicode 15.1 as in Python 3.13). */
const wideRanges: readonly number[] = [
  0x1100, 0x115f, 0x231a, 0x231b, 0x2329, 0x232a, 0x23e9, 0x23ec, 0x23f0, 0x23f0, 0x23f3, 0x23f3,
  0x25fd, 0x25fe, 0x2614, 0x2615, 0x2648, 0x2653, 0x267f, 0x267f, 0x2693, 0x2693, 0x26a1, 0x26a1,
  0x26aa, 0x26ab, 0x26bd, 0x26be, 0x26c4, 0x26c5, 0x26ce, 0x26ce, 0x26d4, 0x26d4, 0x26ea, 0x26ea,
  0x26f2, 0x26f3, 0x26f5, 0x26f5, 0x26fa, 0x26fa, 0x26fd, 0x26fd, 0x2705, 0x2705, 0x270a, 0x270b,
  0x2728, 0x2728, 0x274c, 0x274c, 0x274e, 0x274e, 0x2753, 0x2755, 0x2757, 0x2757, 0x2795, 0x2797,
  0x27b0, 0x27b0, 0x27bf, 0x27bf, 0x2b1b, 0x2b1c, 0x2b50, 0x2b50, 0x2b55, 0x2b55, 0x2e80, 0x2e99,
  0x2e9b, 0x2ef3, 0x2f00, 0x2fd5, 0x2ff0, 0x303e, 0x3041, 0x3096, 0x3099, 0x30ff, 0x3105, 0x312f,
  0x3131, 0x318e, 0x3190, 0x31e3, 0x31ef, 0x321e, 0x3220, 0x3247, 0x3250, 0x4dbf, 0x4e00, 0xa48c,
  0xa490, 0xa4c6, 0xa960, 0xa97c, 0xac00, 0xd7a3, 0xf900, 0xfaff, 0xfe10, 0xfe19, 0xfe30, 0xfe52,
  0xfe54, 0xfe66, 0xfe68, 0xfe6b, 0xff01, 0xff60, 0xffe0, 0xffe6, 0x16fe0, 0x16fe4,
  0x16ff0, 0x16ff1, 0x17000, 0x187f7, 0x18800, 0x18cd5, 0x18d00, 0x18d08, 0x1aff0, 0x1aff3,
  0x1aff5, 0x1affb, 0x1affd, 0x1affe, 0x1b000, 0x1b122, 0x1b132, 0x1b132, 0x1b150, 0x1b152,
  0x1b155, 0x1b155, 0x1b164, 0x1b167, 0x1b170, 0x1b2fb, 0x1f004, 0x1f004, 0x1f0cf, 0x1f0cf,
  0x1f18e, 0x1f18e, 0x1f191, 0x1f19a, 0x1f200, 0x1f202, 0x1f210, 0x1f23b, 0x1f240, 0x1f248,
  0x1f250, 0x1f251, 0x1f260, 0x1f265, 0x1f300, 0x1f320, 0x1f32d, 0x1f335, 0x1f337, 0x1f37c,
  0x1f37e, 0x1f393, 0x1f3a0, 0x1f3ca, 0x1f3cf, 0x1f3d3, 0x1f3e0, 0x1f3f0, 0x1f3f4, 0x1f3f4,
  0x1f3f8, 0x1f43e, 0x1f440, 0x1f440, 0x1f442, 0x1f4fc, 0x1f4ff, 0x1f53d, 0x1f54b, 0x1f54e,
  0x1f550, 0x1f567, 0x1f57a, 0x1f57a, 0x1f595, 0x1f596, 0x1f5a4, 0x1f5a4, 0x1f5fb, 0x1f64f,
  0x1f680, 0x1f6c5, 0x1f6cc, 0x1f6cc, 0x1f6d0, 0x1f6d2, 0x1f6d5, 0x1f6d7, 0x1f6dc, 0x1f6df,
  0x1f6eb, 0x1f6ec, 0x1f6f4, 0x1f6fc, 0x1f7e0, 0x1f7eb, 0x1f7f0, 0x1f7f0, 0x1f90c, 0x1f93a,
  0x1f93c, 0x1f945, 0x1f947, 0x1f9ff, 0x1fa70, 0x1fa7c, 0x1fa80, 0x1fa88, 0x1fa90, 0x1fabd,
  0x1fabf, 0x1fac5, 0x1face, 0x1fadb, 0x1fae0, 0x1fae8, 0x1faf0, 0x1faf8, 0x20000, 0x2fffd,
  0x30000, 0x3fffd,
];

function isWide(codePoint: number): boolean {
  let low = 0;
  let high = wideRanges.length / 2 - 1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (codePoint < wideRanges[2 * mid]) high = mid - 1;
    else if (codePoint > wideRanges[2 * mid + 1]) low = mid + 1;
    else return true;
  }
  return false;
}

/** `displayWidth` (8.3.2). */
function displayWidth(text: string): number {
  let width = 0;
  for (const ch of text) width += isWide(ch.codePointAt(0)!) ? 2 : 1;
  return width;
}

/** `estimatedTextWidth` for star (10.9.3). */
function estimatedTextWidth(text: string): number {
  let width = 0;
  for (const ch of text) width += isWide(ch.codePointAt(0)!) ? wideCharWidth : narrowCharWidth;
  return width;
}

function roundHalfAway(value: number): number {
  if (value === 0) return 0;
  const sign = value > 0 ? 1 : -1;
  return sign * Math.floor(Math.abs(value) + 0.5) || 0;
}

// ---------------------------------------------------------------------------
// Exceptions / warnings
// ---------------------------------------------------------------------------

/** Ends the conversion with exit status 1. */
class FatalError extends Error {}
/** Error in the block options. */
class BlockOptionError extends Error {}
/** Input condition violation of a diagram type. */
class ConditionError extends Error {}

/** Collects warnings (the same warning is reported only once) and the stderr log. */
export class Reporter {
  private seenMessages = new Set<string>();
  readonly warnings: string[] = [];
  /** Combined stream, formatted exactly like the CLI's stderr. */
  readonly log: string[] = [];

  warn(message: string): void {
    if (this.seenMessages.has(message)) return;
    this.seenMessages.add(message);
    this.warnings.push(message);
    this.log.push('warning: ' + message);
  }
}

// ---------------------------------------------------------------------------
// Data structures
// ---------------------------------------------------------------------------

interface Heading {
  lineNo: number;
  level: number;
  label: string | null;
  lineStyle: string | null;
  shape: string | null;
  text: string;
  color: string | null;
}

interface TreeNode {
  lineNo: number;
  label: string | null;
  lineStyle: string | null;
  shape: string | null;
  text: string;
  color: string | null;
  level: number;
  children: TreeNode[];
  parent: TreeNode | null;
  nodeId: string;
}

/** A heading2diagram block of the document. */
interface Block {
  startLineNo: number;
  optionString: string;
  /** [line number, line] */
  bodyLines: Array<[number, string]>;
  closed: boolean;
}

// ---------------------------------------------------------------------------
// Block options (chapter 3): shlex.split + argparse, as Python 3.13 does them
// ---------------------------------------------------------------------------

/** `shlex.split(text, posix=True)` (no comments, whitespace split). */
function shlexSplit(text: string): string[] {
  const whitespace = ' \t\r\n';
  const quotes = '\'"';
  const tokens: string[] = [];
  let index = 0;
  const read = (): string => (index < text.length ? text[index++] : '');
  let state: string | null = ' ';
  for (;;) {
    let token = '';
    let quoted = false;
    let escapedState = ' ';
    for (;;) {
      const next = read();
      if (state === null) {
        token = '';
        break;
      } else if (state === ' ') {
        if (!next) {
          state = null;
          break;
        } else if (whitespace.includes(next)) {
          if (token || quoted) break;
          continue;
        } else if (next === '\\') {
          escapedState = 'a';
          state = next;
        } else if (quotes.includes(next)) {
          state = next;
        } else {
          token = next;
          state = 'a';
        }
      } else if (quotes.includes(state)) {
        quoted = true;
        if (!next) throw new BlockOptionError('No closing quotation');
        if (next === state) {
          state = 'a';
        } else if (next === '\\' && state === '"') {
          escapedState = state;
          state = next;
        } else {
          token += next;
        }
      } else if (state === '\\') {
        if (!next) throw new BlockOptionError('No escaped character');
        if (quotes.includes(escapedState) && next !== state && next !== escapedState) token += state;
        token += next;
        state = escapedState;
      } else if (state === 'a') {
        if (!next) {
          state = null;
          break;
        } else if (whitespace.includes(next)) {
          state = ' ';
          if (token || quoted) break;
          continue;
        } else if (quotes.includes(next)) {
          state = next;
        } else if (next === '\\') {
          escapedState = 'a';
          state = next;
        } else {
          token += next;
        }
      }
    }
    if (!quoted && token === '') return tokens; // end of input
    tokens.push(token);
  }
}

/** Parsed block options (`parseBlockOptions`). */
export interface BlockOptions {
  /** `-t` types (duplicates removed), or null when `-t` is not given. */
  types: string[] | null;
  direction: string;
  layout: string;
  line: string;
  arrowDirection: string;
  curve: string;
  degree: number;
  span: number;
  radius: number | null;
  blockWidth: number | null;
}

class ArgumentTypeError extends Error {}

function degreeValue(value: string): number {
  const number = parseFiniteFloat(value);
  if (number === null) throw new ArgumentTypeError(`--degree の値 '${value}' は数値でない`);
  return number;
}

function spanValue(value: string): number {
  const number = parsePyInt(value);
  if (number === null || number < 1) throw new ArgumentTypeError(`--span の値 '${value}' は1以上の整数でない`);
  return number;
}

function makePositiveRatio(optionName: string): (value: string) => number {
  return (value: string): number => {
    const number = parseFiniteFloat(value);
    if (number === null || number <= 0) throw new ArgumentTypeError(`${optionName} の値 '${value}' は正の数でない`);
    return number;
  };
}

interface ParserAction {
  dest: keyof BlockOptions;
  optionStrings: string[];
  /** '+' for `-t` (action='extend'), null for a single value. */
  nargs: '+' | null;
  type?: (value: string) => number;
}

const parserActions: ParserAction[] = [
  { dest: 'types', optionStrings: ['-t', '--type'], nargs: '+' },
  { dest: 'direction', optionStrings: ['--direction'], nargs: null },
  { dest: 'layout', optionStrings: ['--layout'], nargs: null },
  { dest: 'line', optionStrings: ['--line'], nargs: null },
  { dest: 'arrowDirection', optionStrings: ['--arrowDirection'], nargs: null },
  { dest: 'curve', optionStrings: ['--curve'], nargs: null },
  { dest: 'degree', optionStrings: ['--degree'], nargs: null, type: degreeValue },
  { dest: 'span', optionStrings: ['--span'], nargs: null, type: spanValue },
  { dest: 'radius', optionStrings: ['--radius'], nargs: null, type: makePositiveRatio('--radius') },
  { dest: 'blockWidth', optionStrings: ['--blockWidth'], nargs: null, type: makePositiveRatio('--blockWidth') },
];
const optionStringActions = new Map<string, ParserAction>();
for (const action of parserActions) for (const optionString of action.optionStrings) optionStringActions.set(optionString, action);

/** argparse's `ArgumentError`: `argument -t/--type: message`, or the bare message. */
class ArgumentError extends Error {
  constructor(action: ParserAction | null, message: string) {
    super(action ? `argument ${action.optionStrings.join('/')}: ${message}` : message);
  }
}

type OptionTuple = [ParserAction | null, string, string | null, string | null];

const negativeNumberRe = /^-\p{Nd}+$|^-\p{Nd}*\.\p{Nd}+$/u;

function partitionEquals(text: string): [string, string | null, string | null] {
  const index = text.indexOf('=');
  return index < 0 ? [text, null, null] : [text.slice(0, index), '=', text.slice(index + 1)];
}

function getOptionTuples(optionString: string): OptionTuple[] {
  const result: OptionTuple[] = [];
  if (optionString[0] === '-' && optionString[1] === '-') {
    const [prefix, sep, explicitArg] = partitionEquals(optionString);
    for (const [candidate, action] of optionStringActions) {
      if (candidate.startsWith(prefix)) result.push([action, candidate, sep, explicitArg]);
    }
  } else {
    const [prefix, sep, explicitArg] = partitionEquals(optionString);
    const shortPrefix = optionString.slice(0, 2);
    const shortExplicitArg = optionString.slice(2);
    for (const [candidate, action] of optionStringActions) {
      if (candidate === shortPrefix) result.push([action, candidate, '', shortExplicitArg]);
      else if (candidate.startsWith(prefix)) result.push([action, candidate, sep, explicitArg]);
    }
  }
  return result;
}

function parseOptional(argString: string): OptionTuple[] | null {
  if (!argString) return null;
  if (argString[0] !== '-') return null;
  const exact = optionStringActions.get(argString);
  if (exact) return [[exact, argString, null, null]];
  if (argString.length === 1) return null;
  const [optionString, sep, explicitArg] = partitionEquals(argString);
  if (sep && optionStringActions.has(optionString)) {
    return [[optionStringActions.get(optionString)!, optionString, sep, explicitArg]];
  }
  const tuples = getOptionTuples(argString);
  if (tuples.length) return tuples;
  if (negativeNumberRe.test(argString)) return null;
  if (argString.includes(' ')) return null;
  return [[null, argString, null, null]];
}

/** `makeBlockOptionParser().parse_args(tokens)` (RaisingArgumentParser). */
function parseArguments(tokens: string[]): BlockOptions {
  const namespace: BlockOptions = {
    types: null, direction: 'TB', layout: 'normal', line: 'solid', arrowDirection: 'default',
    curve: 'default', degree: 0.0, span: 4, radius: null, blockWidth: null,
  };
  try {
    const optionIndices = new Map<number, OptionTuple[]>();
    let pattern = '';
    for (let i = 0; i < tokens.length; i++) {
      if (tokens[i] === '--') {
        pattern += '-' + 'A'.repeat(tokens.length - i - 1);
        break;
      }
      const tuples = parseOptional(tokens[i]);
      if (tuples === null) {
        pattern += 'A';
      } else {
        optionIndices.set(i, tuples);
        pattern += 'O';
      }
    }

    const takeAction = (action: ParserAction, args: string[]): void => {
      const convert = (value: string): unknown => {
        if (!action.type) return value;
        try {
          return action.type(value);
        } catch (exc) {
          if (exc instanceof ArgumentTypeError) throw new ArgumentError(action, exc.message);
          throw exc;
        }
      };
      if (action.nargs === '+') {
        const values = args.map(convert) as string[];
        namespace.types = [...(namespace.types ?? []), ...values];
      } else {
        (namespace as unknown as Record<string, unknown>)[action.dest] = convert(args[0]);
      }
    };

    const matchArgument = (action: ParserAction, selected: string): number => {
      const match = (action.nargs === '+' ? /^(A+)/ : /^(A)/).exec(selected);
      if (!match) {
        throw new ArgumentError(action, action.nargs === '+' ? 'expected at least one argument' : 'expected one argument');
      }
      return match[1].length;
    };

    const extras: string[] = [];
    const consumeOptional = (startIndex: number): number => {
      const tuples = optionIndices.get(startIndex)!;
      if (tuples.length > 1) {
        const options = tuples.map(tuple => tuple[1]).join(', ');
        throw new ArgumentError(null, `ambiguous option: ${tokens[startIndex]} could match ${options}`);
      }
      const [action, , , explicitArg] = tuples[0];
      if (action === null) {
        extras.push(tokens[startIndex]);
        return startIndex + 1;
      }
      if (explicitArg !== null) {
        matchArgument(action, 'A');
        takeAction(action, [explicitArg]);
        return startIndex + 1;
      }
      const start = startIndex + 1;
      const count = matchArgument(action, pattern.slice(start));
      takeAction(action, tokens.slice(start, start + count));
      return start + count;
    };

    let startIndex = 0;
    const maxOptionIndex = optionIndices.size ? Math.max(...optionIndices.keys()) : -1;
    while (startIndex <= maxOptionIndex) {
      let nextOptionIndex = startIndex;
      while (nextOptionIndex <= maxOptionIndex && !optionIndices.has(nextOptionIndex)) nextOptionIndex++;
      if (!optionIndices.has(startIndex)) {
        extras.push(...tokens.slice(startIndex, nextOptionIndex));
        startIndex = nextOptionIndex;
      }
      startIndex = consumeOptional(startIndex);
    }
    extras.push(...tokens.slice(startIndex));
    if (extras.length) throw new BlockOptionError(`unrecognized arguments: ${extras.join(' ')}`);
  } catch (exc) {
    if (exc instanceof ArgumentError) throw new BlockOptionError(exc.message);
    throw exc;
  }
  return namespace;
}

/** `parseBlockOptions`: throws BlockOptionError with the CLI's message. */
function parseBlockOptions(optionString: string): BlockOptions {
  let tokens: string[];
  try {
    tokens = shlexSplit(optionString);
  } catch (exc) {
    if (exc instanceof BlockOptionError) throw new BlockOptionError(`引用符の対応が誤っている（${exc.message}）`);
    throw exc;
  }
  const options = parseArguments(tokens);
  const choiceChecks: Array<[string, string, readonly string[]]> = [
    ['--direction', options.direction, directionChoices],
    ['--layout', options.layout, layoutChoices],
    ['--line', options.line, lineChoices],
    ['--arrowDirection', options.arrowDirection, arrowDirectionChoices],
    ['--curve', options.curve, curveChoices],
  ];
  for (const [optionName, value, choices] of choiceChecks) {
    if (!choices.includes(value)) {
      throw new BlockOptionError(`${optionName} の値 '${value}' は選択肢外である（選択肢: ${choices.join(', ')}）`);
    }
  }
  if (options.types !== null) {
    const uniqueTypes: string[] = [];
    for (const typeId of options.types) {
      if (!(typeIdList as readonly string[]).includes(typeId)) {
        throw new BlockOptionError(`未知の図種ID '${typeId}' が指定された`);
      }
      if (!uniqueTypes.includes(typeId)) uniqueTypes.push(typeId);
    }
    options.types = uniqueTypes;
  }
  return options;
}

// ---------------------------------------------------------------------------
// Markdown code fences (4.0)
// ---------------------------------------------------------------------------

function splitLines(text: string): string[] {
  if (text === '') return [];
  const lines = text.split('\n');
  if (text.endsWith('\n')) lines.pop();
  return lines;
}

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Splits the lines into lines copied unchanged (string) and blocks. */
function scanDocument(lines: string[], reporter: Reporter): Array<string | Block> {
  const items: Array<string | Block> = [];
  let index = 0;
  const lineCount = lines.length;
  while (index < lineCount) {
    const line = lines[index];
    const match = openFenceRe.exec(line);
    if (!match) {
      items.push(line);
      index += 1;
      continue;
    }
    const [, fence, info] = match;
    if (fence[0] === '`' && info.includes('`')) {
      items.push(line);
      index += 1;
      continue;
    }
    const closeRe = new RegExp('^' + escapeRegExp(fence[0]) + '{' + fence.length + ',}[ \\t]*$');
    let endIndex = index + 1;
    while (endIndex < lineCount && !closeRe.test(lines[endIndex])) endIndex += 1;
    const closed = endIndex < lineCount;
    if (!closed) {
      reporter.warn(`${index + 1}行目: コードブロックの終了フェンス行が無いため、ファイル末尾までを本文とする`);
    }
    const infoStripped = stripBlank(info);
    const isTarget = infoStripped === 'heading2diagram' || /^heading2diagram[ \t]/.test(infoStripped);
    if (isTarget) {
      const bodyLines: Array<[number, string]> = [];
      for (let k = index + 1; k < endIndex; k++) bodyLines.push([k + 1, lines[k]]);
      items.push({
        startLineNo: index + 1,
        optionString: infoStripped.slice('heading2diagram'.length),
        bodyLines,
        closed,
      });
    } else {
      const stop = closed ? endIndex + 1 : endIndex;
      items.push(...lines.slice(index, stop));
    }
    index = closed ? endIndex + 1 : lineCount;
  }
  return items;
}

// ---------------------------------------------------------------------------
// Heading lines (4.1)
// ---------------------------------------------------------------------------

function parseContent(content: string, lineNo: number, reporter: Reporter): Omit<Heading, 'lineNo' | 'level'> {
  let label: string | null = null;
  let rest = content;
  if (rest.startsWith('|')) {
    const closeIndex = rest.indexOf('|', 1);
    if (closeIndex < 0) {
      reporter.warn(`${lineNo}行目: ラベルを閉じる「|」が無いため、先頭の「|」を含めてテキストとして扱う`);
    } else {
      const labelText = stripBlank(rest.slice(1, closeIndex));
      rest = rest.slice(closeIndex + 1);
      if (labelText === '') {
        reporter.warn(`${lineNo}行目: ラベルが空（||）のため、ラベル無しとして扱う`);
      } else {
        label = labelText;
      }
    }
  }
  rest = stripBlank(rest);
  let color: string | null = null;
  const colorMatch = colorRe.exec(rest);
  if (colorMatch) {
    rest = colorMatch[1];
    color = colorMatch[2];
  } else if (colorTypoRe.test(rest)) {
    reporter.warn(`${lineNo}行目: 「:#」の後が16進3桁・6桁の色ではない（色の書き間違いの可能性）。テキストの一部として扱う`);
  }
  rest = stripLeft(rest);
  let lineStyle: string | null = null;
  let shape: string | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const modifierMatch = modifierRe.exec(rest);
    if (!modifierMatch) break;
    const name = modifierMatch[1];
    if (lineNameMap.has(name)) {
      if (lineStyle !== null) {
        reporter.warn(`${lineNo}行目: 線種名が2回続いているため、2つ目の「${name};」をテキストの一部として扱う`);
        break;
      }
      lineStyle = lineNameMap.get(name)!;
    } else if (shapeNameMap.has(name)) {
      if (shape !== null) {
        reporter.warn(`${lineNo}行目: 形状名が2回続いているため、2つ目の「${name};」をテキストの一部として扱う`);
        break;
      }
      shape = shapeNameMap.get(name)!;
    } else {
      reporter.warn(`${lineNo}行目: 「${name};」は既知の線種名・形状名ではない（書き間違いの可能性）。テキストの一部として扱う`);
      break;
    }
    rest = stripLeft(rest.slice(modifierMatch[0].length));
  }
  const text = stripBlank(rest);
  return { label, lineStyle, shape, text, color };
}

function parseHeadings(block: Block, reporter: Reporter, warnEmpty: boolean): Heading[] {
  const headings: Heading[] = [];
  for (const [lineNo, line] of block.bodyLines) {
    if (stripBlank(line) === '') continue;
    const match = headingRe.exec(line);
    if (match) {
      const level = match[1].length;
      const content = match[2] ?? '';
      const heading: Heading = { lineNo, level, ...parseContent(content, lineNo, reporter) };
      if (heading.text === '' && warnEmpty) {
        reporter.warn(`${lineNo}行目: テキストが空の見出し行である（table系以外の図種では無視し、table系では空セルとして扱う）`);
      }
      headings.push(heading);
    } else if (headingTypoRe.test(line)) {
      reporter.warn(`${lineNo}行目: 「#」の直後に空白が無い（見出し行の書き間違いの可能性）。この行を無視する`);
    } else {
      reporter.warn(`${lineNo}行目: 見出し行でも空行でもないため無視する`);
    }
  }
  return headings;
}

// ---------------------------------------------------------------------------
// Tree (4.2)
// ---------------------------------------------------------------------------

function buildForest(headings: Heading[], includeEmpty: boolean, reporter: Reporter): TreeNode[] {
  const roots: TreeNode[] = [];
  const stack: TreeNode[] = [];
  let previousLevel = 0;
  for (const heading of headings) {
    if (heading.text === '' && !includeEmpty) continue;
    let level = heading.level;
    if (level > previousLevel + 1) {
      reporter.warn(`${heading.lineNo}行目: 見出しのレベルが飛んでいるため、直前の見出し行の節の子（先頭行ならルート）として扱う`);
      level = previousLevel + 1;
    }
    const node: TreeNode = {
      lineNo: heading.lineNo, label: heading.label, lineStyle: heading.lineStyle, shape: heading.shape,
      text: heading.text, color: heading.color, level, children: [], parent: null, nodeId: '',
    };
    stack.length = level - 1;
    if (level === 1) {
      roots.push(node);
    } else {
      const parent = stack[level - 2];
      parent.children.push(node);
      node.parent = parent;
    }
    stack.push(node);
    previousLevel = level;
  }
  return roots;
}

function assignNodeIds(roots: TreeNode[]): void {
  const assign = (node: TreeNode, nodeId: string): void => {
    node.nodeId = nodeId;
    node.children.forEach((child, index) => assign(child, `${nodeId}_${index + 1}`));
  };
  roots.forEach((root, index) => assign(root, `N${index + 1}`));
}

function iterDepthFirst(roots: TreeNode[]): TreeNode[] {
  const result: TreeNode[] = [];
  for (const root of roots) {
    const stack = [root];
    while (stack.length) {
      const node = stack.pop()!;
      result.push(node);
      for (let i = node.children.length - 1; i >= 0; i--) stack.push(node.children[i]);
    }
  }
  return result;
}

function iterBreadthFirst(roots: TreeNode[]): TreeNode[] {
  const queue = [...roots];
  for (let position = 0; position < queue.length; position++) queue.push(...queue[position].children);
  return queue;
}

const maxLevel = (roots: TreeNode[]): number =>
  iterDepthFirst(roots).reduce((max, node) => Math.max(max, node.level), 0);

function requireSingleRoot(roots: TreeNode[]): TreeNode {
  if (roots.length !== 1) throw new ConditionError(`ルートがちょうど1個でない（ルートが${roots.length}個ある）`);
  return roots[0];
}

// ---------------------------------------------------------------------------
// Shared output helpers
// ---------------------------------------------------------------------------

const mermaidQuote = (text: string): string => text.split('"').join('#quot;');

function mermaidNodeDef(nodeId: string, text: string, shape: string | null): string {
  const [prefix, suffix] = shapeFormat.get(shape || 'rect')!;
  return nodeId + prefix + mermaidQuote(text) + suffix;
}

const nodeDefinition = (node: TreeNode): string => mermaidNodeDef(node.nodeId, node.text, node.shape);

function flowEdge(left: string, right: string, lineStyle: string, label: string | null): string {
  const symbol = flowSymbols[lineStyle];
  if (label) return `${left} ${symbol} |"${mermaidQuote(label)}"|${right}`;
  return `${left} ${symbol} ${right}`;
}

function blockEdge(left: string, right: string, lineStyle: string, label: string | null, reverse: boolean): string {
  const symbol = (reverse ? blockReversedSymbols : blockSymbols)[lineStyle];
  if (label) return `${left} -- "${mermaidQuote(label)}" ${symbol} ${right}`;
  return `${left} ${symbol} ${right}`;
}

function colorStyleLines(nodes: TreeNode[]): string[] {
  const lines: string[] = [];
  for (const node of nodes) {
    const borderless = node.shape === 'borderless';
    if (node.color && borderless) lines.push(`style ${node.nodeId} fill:${node.color},stroke:none`);
    else if (node.color) lines.push(`style ${node.nodeId} fill:${node.color}`);
    else if (borderless) lines.push(`style ${node.nodeId} fill:none,stroke:none`);
  }
  return lines;
}

function spaceToken(count: number): string | null {
  if (count <= 0) return null;
  return count === 1 ? 'space' : `space:${count}`;
}

/** items: [start column (0-based), span, text] -> one grid row of a block diagram. */
function renderGridRow(items: Array<[number, number, string]>, width: number): string {
  const parts: string[] = [];
  let current = 0;
  for (const [column, span, text] of [...items].sort((a, b) => a[0] - b[0])) {
    const token = spaceToken(column - current);
    if (token) parts.push(token);
    parts.push(text);
    current = column + span;
  }
  const token = spaceToken(width - current);
  if (token) parts.push(token);
  return parts.join(' ');
}

/** Level coordinates t(L) and T for `--layout tight` (10.1). */
function tightLevelCoordinates(roots: TreeNode[], depth: number): { coords: Record<number, number>; total: number } {
  const labeledLevels = new Set<number>();
  for (const node of iterDepthFirst(roots)) {
    if (node.level >= 2 && node.label) labeledLevels.add(node.level);
  }
  const coords: Record<number, number> = { 1: 1 };
  for (let level = 1; level < depth; level++) {
    const gap = labeledLevels.has(level + 1) ? 1 : 0;
    coords[level + 1] = coords[level] + 1 + gap;
  }
  return { coords, total: coords[depth] };
}

/** Everything a generator needs. */
class TypeContext {
  constructor(
    readonly forest: TreeNode[],
    readonly tableForest: TreeNode[] | null,
    readonly options: BlockOptions,
    readonly reporter: Reporter,
    readonly fenceLineNo: number,
  ) {}

  blockLabel(): string {
    return `${this.fenceLineNo}行目のブロック`;
  }

  /** The node's line style (or --line). With `warnTypeId`, reverse / bidirectional arrows are dropped. */
  resolveLineStyle(node: TreeNode | null, warnTypeId?: string): string {
    let lineStyle = node !== null && node.lineStyle ? node.lineStyle : this.options.line;
    if (warnTypeId && lineStyle in reverseOrBidirectional) {
      this.reporter.warn(
        `${this.blockLabel()}: 図種 ${warnTypeId} では逆矢印・双方向矢印を表現できないため、矢印を外した線種として扱う`);
      lineStyle = reverseOrBidirectional[lineStyle];
    }
    return lineStyle;
  }
}

// ---------------------------------------------------------------------------
// hier-mind / hier-mindlabel (6.1, 6.2)
// ---------------------------------------------------------------------------

function generateMindmap(ctx: TypeContext, typeId: string, withLabel: boolean): string[] {
  const root = requireSingleRoot(ctx.forest);
  const { options, reporter } = ctx;
  let direction = options.direction;
  if (direction === 'BT') {
    reporter.warn(`${ctx.blockLabel()}: 図種 ${typeId} では --direction BT はサポートされていないため、TB として扱う`);
    direction = 'TB';
  }
  const directionLine = ({
    TB: 'top to bottom direction', TD: 'top to bottom direction',
    LR: 'left to right direction', RL: 'right to left direction',
  } as Record<string, string>)[direction];
  let lineStyle = options.line;
  if (lineStyle in arrowStrip) {
    reporter.warn(`${ctx.blockLabel()}: 図種 ${typeId} では矢印を表現できないため、--line ${lineStyle} を ${arrowStrip[lineStyle]} として扱う`);
    lineStyle = arrowStrip[lineStyle];
  }
  const nodes = iterDepthFirst([root]);
  if (nodes.some(node => node.shape !== null && node.shape !== 'borderless' && node.shape !== 'rounded')) {
    reporter.warn(`${ctx.blockLabel()}: 図種 ${typeId}: PlantUML mindmapでは枠の形状を表現できない（「無枠」「角丸」以外の形状指定を無視する）`);
  }
  if (nodes.some(node => node.lineStyle)) {
    reporter.warn(`${ctx.blockLabel()}: 図種 ${typeId}: PlantUML mindmapでは節ごとの線種を変更できない（線種名指定を無視する）`);
  }
  if (withLabel && root.label) {
    reporter.warn(`${root.lineNo}行目: 図種 ${typeId} ではルートのラベルを表現できないため無視する`);
  }

  let padding: number;
  let margin: number;
  if (options.layout === 'tight') [padding, margin] = [3, 2];
  else if (options.layout === 'normal') [padding, margin] = [3, 5];
  else [padding, margin] = [5, 10];

  const lines = ['@startmindmap', '<style>', 'mindmapDiagram {', '  node {', '    RoundCorner 0',
    `    Padding ${padding}`, `    Margin ${margin}`, '  }'];
  for (const node of nodes) {
    if (node.shape === 'rounded' || node.color) {
      lines.push(`  .${node.nodeId}Node {`);
      if (node.shape === 'rounded') lines.push('    RoundCorner 8');
      if (node.color) lines.push(`    BackgroundColor ${node.color}`);
      lines.push('  }');
    }
  }
  if (lineStyle === 'dotted') lines.push('  arrow {', '    LineStyle 2-2', '  }');
  else if (lineStyle === 'thick') lines.push('  arrow {', '    LineThickness 4', '  }');
  lines.push('}', '</style>', directionLine);

  const vertical = direction === 'TB' || direction === 'TD';
  const altLabel = vertical ? (lineStyle === 'dotted' ? ':' : '|') : (lineStyle === 'dotted' ? '…' : '-');

  const emit = (node: TreeNode, depth: number): void => {
    const stars = '*'.repeat(depth) + (node.shape === 'borderless' ? '_' : '');
    let line = `${stars} ${node.text}`;
    if (node.shape === 'rounded' || node.color) line += ` <<${node.nodeId}Node>>`;
    lines.push(line);
    const labeledGroup = withLabel && node.children.some(child => child.label);
    for (const child of node.children) {
      if (labeledGroup) {
        lines.push('*'.repeat(depth + 1) + '_ ' + (child.label || altLabel));
        emit(child, depth + 2);
      } else {
        emit(child, depth + 1);
      }
    }
  };

  emit(root, 1);
  lines.push('@endmindmap');
  return lines;
}

// ---------------------------------------------------------------------------
// hier-flow (6.3)
// ---------------------------------------------------------------------------

function generateHierFlow(ctx: TypeContext): string[] {
  const root = requireSingleRoot(ctx.forest);
  const { options } = ctx;
  const direction = options.direction;
  const vertical = direction === 'TB' || direction === 'TD' || direction === 'BT';
  const reverse = options.arrowDirection === 'reverse';
  let padding = 8;
  let nodeSpacing = 30;
  let rankSpacing = 30;
  const layout = options.layout;
  if (layout === 'tight') {
    nodeSpacing = 15;
    rankSpacing = 15;
  } else if (layout === 'spacyXY') {
    nodeSpacing = 50;
    rankSpacing = 50;
  } else if (layout === 'spacyX') {
    if (vertical) nodeSpacing = 50;
    else rankSpacing = 50;
  } else if (layout === 'spacyY') {
    if (vertical) rankSpacing = 50;
    else nodeSpacing = 50;
  } else if (layout === 'spacyPadding') {
    padding = 16;
  }
  const lines = ['---', 'config:', '  flowchart:', `    padding: ${padding}`,
    `    nodeSpacing: ${nodeSpacing}`, `    rankSpacing: ${rankSpacing}`,
    '    diagramPadding: 5', '---'];
  if (options.curve !== 'default') lines.push('%%{init:{"flowchart":{"curve":"' + options.curve + '"}}}%%');
  lines.push('flowchart ' + (reverse ? flowReverseDirection[direction] : direction));

  const defined = new Set<string>();
  const reference = (node: TreeNode): string => {
    if (defined.has(node.nodeId)) return node.nodeId;
    defined.add(node.nodeId);
    return nodeDefinition(node);
  };

  let edgeCount = 0;
  for (const parent of iterBreadthFirst([root])) {
    for (const child of parent.children) {
      const lineStyle = ctx.resolveLineStyle(child, 'hier-flow');
      let left: string;
      let right: string;
      if (reverse) {
        left = reference(child);
        right = reference(parent);
      } else {
        left = reference(parent);
        right = reference(child);
      }
      lines.push(flowEdge(left, right, lineStyle, child.label));
      edgeCount += 1;
    }
  }
  if (edgeCount === 0) {
    ctx.resolveLineStyle(null, 'hier-flow');
    lines.push(nodeDefinition(root));
  }
  const styles = colorStyleLines(iterDepthFirst([root]));
  if (styles.length) lines.push('', ...styles);
  return lines;
}

// ---------------------------------------------------------------------------
// hier-block (6.4, 10.2-10.4)
// ---------------------------------------------------------------------------

function generateHierBlock(ctx: TypeContext): string[] {
  const root = requireSingleRoot(ctx.forest);
  const { options } = ctx;
  const layout = options.layout;
  const direction = options.direction === 'TD' ? 'TB' : options.direction;
  const reverse = options.arrowDirection === 'reverse';
  const depth = maxLevel([root]);

  const positions = new Map<string, number>();
  let leafCounter = 0;
  const assignPosition = (node: TreeNode): void => {
    if (!node.children.length) {
      leafCounter += 1;
      positions.set(node.nodeId, leafCounter);
      return;
    }
    for (const child of node.children) assignPosition(child);
    const childPositions = node.children.map(child => positions.get(child.nodeId)!);
    positions.set(node.nodeId, Math.floor((Math.min(...childPositions) + Math.max(...childPositions)) / 2));
  };
  assignPosition(root);
  const leafCount = leafCounter;
  const { coords: tightCoords, total: tightTotal } = tightLevelCoordinates([root], depth);
  const spacyX = layout === 'spacyX' || layout === 'spacyXY';
  const spacyY = layout === 'spacyY' || layout === 'spacyXY';

  let width: number;
  let rowCount: number;
  let cellOf: (node: TreeNode) => [number, number];
  const levels = Array.from({ length: depth }, (_, i) => i + 1);
  if (direction === 'TB' || direction === 'BT') {
    width = spacyX ? 2 * leafCount - 1 : leafCount;
    let rowOfLevel: Record<number, number>;
    if (layout === 'tight') {
      rowOfLevel = Object.fromEntries(levels.map(level => [level, tightCoords[level]]));
      rowCount = tightTotal;
    } else if (spacyY) {
      rowOfLevel = Object.fromEntries(levels.map(level => [level, 3 * level - 2]));
      rowCount = 3 * depth - 2;
    } else {
      rowOfLevel = Object.fromEntries(levels.map(level => [level, 2 * level - 1]));
      rowCount = 2 * depth - 1;
    }
    if (direction === 'BT') {
      const total = rowCount;
      rowOfLevel = Object.fromEntries(levels.map(level => [level, total + 1 - rowOfLevel[level]]));
    }
    cellOf = (node) => {
      const position = positions.get(node.nodeId)!;
      return [rowOfLevel[node.level], spacyX ? 2 * position - 1 : position];
    };
  } else {
    let columnOfLevel: Record<number, number>;
    if (layout === 'tight') {
      columnOfLevel = Object.fromEntries(levels.map(level => [level, tightCoords[level]]));
      width = tightTotal;
    } else if (spacyX) {
      columnOfLevel = Object.fromEntries(levels.map(level => [level, 3 * level - 2]));
      width = 3 * depth - 2;
    } else {
      columnOfLevel = Object.fromEntries(levels.map(level => [level, 2 * level - 1]));
      width = 2 * depth - 1;
    }
    if (direction === 'RL') {
      const total = width;
      columnOfLevel = Object.fromEntries(levels.map(level => [level, total + 1 - columnOfLevel[level]]));
    }
    rowCount = spacyY ? 2 * leafCount - 1 : leafCount;
    cellOf = (node) => {
      const position = positions.get(node.nodeId)!;
      return [spacyY ? 2 * position - 1 : position, columnOfLevel[node.level]];
    };
  }

  const rows: Array<Array<[number, number, string]>> = Array.from({ length: rowCount }, () => []);
  for (const node of iterDepthFirst([root])) {
    const [row, column] = cellOf(node);
    rows[row - 1].push([column - 1, 1, nodeDefinition(node)]);
  }

  const lines: string[] = [];
  if (layout === 'spacyPadding') lines.push(...blockSpacyFrontmatter);
  lines.push('block', `columns ${width}`);
  lines.push(...rows.map(items => renderGridRow(items, width)));
  const edges: string[] = [];
  for (const parent of iterBreadthFirst([root])) {
    for (const child of parent.children) {
      edges.push(blockEdge(parent.nodeId, child.nodeId, ctx.resolveLineStyle(child), child.label, reverse));
    }
  }
  if (edges.length) lines.push('', ...edges);
  const styles = colorStyleLines(iterDepthFirst([root]));
  if (styles.length) lines.push('', ...styles);
  return lines;
}

// ---------------------------------------------------------------------------
// fishBone (chapter 7)
// ---------------------------------------------------------------------------

function generateFishBone(ctx: TypeContext): string[] {
  const root = requireSingleRoot(ctx.forest);
  const lines = ['ishikawa-beta'];
  for (const node of iterDepthFirst([root])) lines.push('  '.repeat(node.level) + node.text);
  return lines;
}

// ---------------------------------------------------------------------------
// pie (8.1)
// ---------------------------------------------------------------------------

function generatePie(ctx: TypeContext): string[] {
  const root = requireSingleRoot(ctx.forest);
  const slices = root.children;
  if (!slices.length) throw new ConditionError('レベル2の節が1個も無い');
  if (maxLevel([root]) >= 3) throw new ConditionError('レベル3以上の節が存在する');
  const parsedSlices: Array<[string, string, string | null]> = [];
  for (const node of slices) {
    const text = node.text;
    const colonIndex = text.lastIndexOf(':');
    const name = colonIndex >= 0 ? stripBlank(text.slice(0, colonIndex)) : '';
    const value = colonIndex >= 0 ? stripBlank(text.slice(colonIndex + 1)) : '';
    if (colonIndex < 0 || !numberRe.test(value) || name === '') {
      throw new ConditionError(`${node.lineNo}行目のレベル2の節「${text}」が「名称:数値」形式でない`);
    }
    parsedSlices.push([name, value, node.color]);
  }
  if (parsedSlices.length >= 13) {
    ctx.reporter.warn(`${ctx.blockLabel()}: 図種 pie のスライスが13個以上ある（色は12個目まで割り当て、13個目以降の色指定は無視する）`);
  }
  const themeItems: string[] = [];
  parsedSlices.slice(0, 12).forEach(([, , color], index) => {
    if (color) themeItems.push(`"pie${index + 1}":"${color}"`);
  });
  themeItems.push('"pieOpacity":1');
  const lines = ['%%{init: {"theme":"base","themeVariables":{'];
  themeItems.forEach((item, index) => lines.push('  ' + item + (index < themeItems.length - 1 ? ',' : '')));
  lines.push('}}}%%');
  lines.push('pie showData');
  lines.push('title ' + root.text);
  for (const [name, value] of parsedSlices) lines.push(`"${mermaidQuote(name)}" : ${value}`);
  return lines;
}

// ---------------------------------------------------------------------------
// venn (8.2)
// ---------------------------------------------------------------------------

function generateVenn(ctx: TypeContext): string[] {
  const roots = ctx.forest;
  const nodes = iterDepthFirst(roots);
  if (maxLevel(roots) > 3) throw new ConditionError('レベル4以上の節が存在する（レベルは3以下）');
  const level1Count = nodes.filter(node => node.level === 1).length;
  const level2Count = nodes.filter(node => node.level === 2).length;
  const level3Count = nodes.filter(node => node.level === 3).length;
  if (!(level1Count >= 1 && level1Count <= 3)) throw new ConditionError(`レベル1の節が${level1Count}個ある（1個以上3個以下）`);
  if (level2Count > 3) throw new ConditionError(`レベル2の節が${level2Count}個ある（高々3個）`);
  if (level3Count > 1) throw new ConditionError(`レベル3の節が${level3Count}個ある（高々1個）`);
  const level2Sets = [[1, 2], [1, 3], [2, 3]];
  const bodyLines: string[] = [];
  const styleLines: string[] = [];
  let seenSets = 0;
  let seenLevel2 = 0;
  for (const node of nodes) {
    const text = node.text;
    const colonIndex = text.lastIndexOf(':');
    let number: string | null = null;
    let name = text;
    if (colonIndex >= 0) {
      const candidate = stripBlank(text.slice(colonIndex + 1));
      if (numberRe.test(candidate)) {
        number = candidate;
        name = text.slice(0, colonIndex);
      }
    }
    name = stripBlank(name);
    if (name === '') throw new ConditionError(`${node.lineNo}行目の節の名称が空である`);
    let region: string;
    let line: string;
    if (node.level === 1) {
      seenSets += 1;
      region = `N${seenSets}`;
      line = `  set ${region}["${mermaidQuote(name)}"]`;
    } else {
      let required: number[];
      if (node.level === 2) {
        required = level2Sets[seenLevel2];
        seenLevel2 += 1;
      } else {
        required = [1, 2, 3];
      }
      if (Math.max(...required) > seenSets) {
        const needed = required.map(k => `N${k}`).join('・');
        throw new ConditionError(`${node.lineNo}行目の節に対応する集合（${needed}）がその節より前にすべて出現していない`);
      }
      region = required.map(k => `N${k}`).join(',');
      line = `  union ${region}["${mermaidQuote(name)}"]`;
    }
    if (number !== null) line += ':' + number;
    bodyLines.push(line);
    if (node.color) styleLines.push(`  style ${region} fill:${node.color}`);
  }
  const lines = ['venn-beta', ...bodyLines];
  if (styleLines.length) lines.push('', ...styleLines);
  return lines;
}

// ---------------------------------------------------------------------------
// table types (8.3)
// ---------------------------------------------------------------------------

function generateTable(ctx: TypeContext, typeId: string): string[] {
  const roots = ctx.tableForest!;
  if (!roots.length) throw new ConditionError('ルートが1個も無い');
  if (maxLevel(roots) >= 3) throw new ConditionError('レベル3以上の節が存在する（レベルは2以下）');
  const boldColumn = typeId.length > 5 && /[0-9]/.test(typeId[5]) ? Number(typeId[5]) : null;
  const centering = typeId.endsWith('c');
  const tableRows: string[][] = [];
  for (const root of roots) {
    const cells = [root.text, ...root.children.map(child => child.text)]
      .map(cell => (cell.replace(/[ \t]/g, '') === '' ? fullWidthSpace : cell));
    tableRows.push(cells);
  }
  const columnWidths = new Map<number, number>();
  for (const cells of tableRows) {
    cells.forEach((cell, columnIndex) => {
      columnWidths.set(columnIndex, Math.max(columnWidths.get(columnIndex) ?? 0, displayWidth(cell)));
    });
  }
  const lines = ['@startsalt', '{#'];
  tableRows.forEach((cells, rowIndex) => {
    const outCells: string[] = [];
    cells.forEach((cell, columnIndex) => {
      let text = cell;
      if (boldColumn !== null && (rowIndex === 0 || columnIndex === boldColumn - 1)) text = `<b>${text}</b>`;
      if (centering) {
        const padWidth = columnWidths.get(columnIndex)! - displayWidth(cell);
        const padCount = Math.floor(padWidth / 2);
        const leftCount = Math.floor(padCount / 2);
        let rightCount = padCount - leftCount;
        if (columnIndex === cells.length - 1) rightCount = 0;
        text = fullWidthSpace.repeat(leftCount) + text + fullWidthSpace.repeat(rightCount);
      }
      outCells.push(text);
    });
    lines.push('| ' + outCells.join(' | '));
  });
  lines.push('}', '@endsalt');
  return lines;
}

// ---------------------------------------------------------------------------
// struct-flow (10.5-10.6)
// ---------------------------------------------------------------------------

function generateStructFlow(ctx: TypeContext): string[] {
  const roots = ctx.forest;
  const { options } = ctx;
  const layout = options.layout;
  const depth = maxLevel(roots);
  const { coords: tightCoords, total: tightTotal } = tightLevelCoordinates(roots, depth);
  const levels = Array.from({ length: depth }, (_, i) => i + 1);
  let columnOfLevel: Record<number, number>;
  let width: number;
  if (layout === 'tight') {
    columnOfLevel = Object.fromEntries(levels.map(level => [level, tightCoords[level]]));
    width = tightTotal;
  } else if (layout === 'spacyX' || layout === 'spacyXY') {
    columnOfLevel = Object.fromEntries(levels.map(level => [level, 3 * level - 2]));
    width = 3 * depth - 2;
  } else {
    columnOfLevel = Object.fromEntries(levels.map(level => [level, 2 * level - 1]));
    width = 2 * depth - 1;
  }
  const spacyY = layout === 'spacyY' || layout === 'spacyXY';
  const blankRow = renderGridRow([], width);

  const groups: Array<Array<Array<[number, number, string]>>> = [];
  for (const root of roots) {
    const rows: Array<Array<[number, number, string]>> = [];
    const visit = (node: TreeNode, sameRow: boolean): void => {
      if (!sameRow) rows.push([]);
      rows[rows.length - 1].push([columnOfLevel[node.level] - 1, 1, nodeDefinition(node)]);
      node.children.forEach((child, index) => visit(child, index === 0));
    };
    visit(root, false);
    groups.push(rows);
  }

  const lines: string[] = [];
  if (layout === 'spacyPadding') lines.push(...blockSpacyFrontmatter);
  lines.push('block', `columns ${width}`);
  groups.forEach((rows, groupIndex) => {
    if (groupIndex > 0) {
      lines.push('');
      if (spacyY) lines.push(blankRow);
    }
    rows.forEach((items, rowIndex) => {
      if (rowIndex > 0 && spacyY) lines.push(blankRow);
      lines.push(renderGridRow(items, width));
    });
  });

  const edges: string[] = [];
  const visitEdges = (node: TreeNode): void => {
    node.children.forEach((child, index) => {
      const lineStyle = ctx.resolveLineStyle(child, 'struct-flow');
      const source = child.label || index === 0 ? node : node.children[index - 1];
      edges.push(blockEdge(source.nodeId, child.nodeId, lineStyle, child.label, false));
      visitEdges(child);
    });
  };
  roots.forEach((root, rootIndex) => {
    if (rootIndex > 0) {
      if (edges.length) edges.push('');
      const lineStyle = ctx.resolveLineStyle(root, 'struct-flow');
      edges.push(blockEdge(roots[rootIndex - 1].nodeId, root.nodeId, lineStyle, null, false));
    }
    visitEdges(root);
  });
  if (options.line in reverseOrBidirectional) ctx.resolveLineStyle(null, 'struct-flow');
  if (edges.length) lines.push('', ...edges);
  const styles = colorStyleLines(iterDepthFirst(roots));
  if (styles.length) lines.push('', ...styles);
  return lines;
}

// ---------------------------------------------------------------------------
// quadrant (chapter 9)
// ---------------------------------------------------------------------------

function formatHundredths(value: number): string {
  if (value % 10 === 0) return `${Math.floor(value / 100)}.${Math.floor((value % 100) / 10)}`;
  return `${Math.floor(value / 100)}.${String(value % 100).padStart(2, '0')}`;
}

function generateQuadrant(ctx: TypeContext): string[] {
  const roots = ctx.forest;
  if (roots.length !== 2) throw new ConditionError(`ルートがちょうど2個でない（ルートが${roots.length}個ある）`);
  for (const root of roots) {
    if (root.children.length !== 2) throw new ConditionError(`${root.lineNo}行目のルートのレベル2の節がちょうど2個でない`);
    for (const child of root.children) {
      if (!(child.children.length >= 1 && child.children.length <= 9)) {
        throw new ConditionError(`${child.lineNo}行目のレベル2の節のレベル3の節が1個以上9個以下でない`);
      }
    }
  }
  if (maxLevel(roots) >= 4) throw new ConditionError('レベル4以上の節が存在する');
  const quadrantOf: Record<string, number> = { '0,0': 3, '0,1': 2, '1,0': 4, '1,1': 1 };
  const quadrantNodes: Record<number, TreeNode> = {};
  roots.forEach((root, rootIndex) => {
    root.children.forEach((child, childIndex) => {
      quadrantNodes[quadrantOf[`${rootIndex},${childIndex}`]] = child;
    });
  });
  const lines: string[] = [];
  const fills: string[] = [];
  for (let k = 1; k <= 4; k++) {
    if (quadrantNodes[k].color) fills.push(`    quadrant${k}Fill: "${quadrantNodes[k].color}"`);
  }
  if (fills.length) lines.push('---', 'config:', '  themeVariables:', ...fills, '---');
  lines.push('quadrantChart');
  lines.push(`  x-axis "${mermaidQuote(roots[0].text)}" --> "${mermaidQuote(roots[1].text)}"`);
  lines.push(`  y-axis "${mermaidQuote(roots[0].children[0].text)}" --> `
    + `"${mermaidQuote(roots[0].children[1].text)}"`);
  for (let k = 1; k <= 4; k++) lines.push(`  quadrant-${k} "${mermaidQuote(quadrantNodes[k].children[0].text)}"`);
  roots.forEach((root, rootIndex) => {
    const xValue = rootIndex === 0 ? 25 : 75;
    root.children.forEach((child, childIndex) => {
      const baseY = childIndex === 0 ? 40 : 90;
      child.children.slice(1).forEach((point, offset) => {
        const yValue = baseY - 5 * offset;
        lines.push(`  "${mermaidQuote(point.text)}": `
          + `[${formatHundredths(xValue)}, ${formatHundredths(yValue)}] radius:0`);
      });
    });
  });
  return lines;
}

// ---------------------------------------------------------------------------
// star (10.8-10.9)
// ---------------------------------------------------------------------------

function estimatedBlockSize(node: TreeNode): [number, number] {
  const textWidth = estimatedTextWidth(node.text);
  const shape = node.shape || 'rect';
  if (shape === 'cyl') return [textWidth + 6, 43 + 0.18 * textWidth];
  if (shape === 'circle') {
    const diameter = pyHypot(textWidth, labelHeight) + 6;
    return [diameter, diameter];
  }
  if (shape === 'dbl-circ') {
    const diameter = pyHypot(textWidth, labelHeight) + 24;
    return [diameter, diameter];
  }
  if (shape === 'diam') return [textWidth + 38, textWidth + 38];
  return [textWidth + blockPaddingX, blockHeight];
}

const starAngles = (degree: number, count: number): number[] =>
  Array.from({ length: count }, (_, i) => degree + (360 * i) / count);

type StarCell = [number, number];

function searchStarPlacement(center: TreeNode, peripherals: TreeNode[], options: BlockOptions, span: number): StarCell[] {
  const [minLineLength, labelMargin, minBlockGap, cellGap] = starLayoutValues[options.layout];
  const blockWidthRatio = options.blockWidth !== null ? options.blockWidth : 1;
  const sizes = [center, ...peripherals].map(estimatedBlockSize);
  const naturalWidth = Math.max(...sizes.map(size => size[0])) * blockWidthRatio;
  const cellHeight = Math.max(...sizes.map(size => size[1]));
  const columnWidth = naturalWidth / span;
  const colPitch = columnWidth + cellGap;
  const rowPitch = cellHeight + cellGap;
  const drawnWidth = columnWidth * span + cellGap * (span - 1);
  const needs: Array<[number, number]> = peripherals.map(node => (node.label
    ? [estimatedTextWidth(node.label) + labelPaddingX + 2 * labelMargin, labelHeight + 2 * labelMargin]
    : [minLineLength, minLineLength]));
  const count = peripherals.length;
  const degree = options.degree;
  const angles = starAngles(degree, count);

  const cellsFor = (radius: number): StarCell[] => angles.map((angle): StarCell => {
    const theta = angle * degToRad;
    const x = radius * Math.sin(theta);
    const y = -radius * Math.cos(theta);
    return [roundHalfAway(x / colPitch), roundHalfAway(y / rowPitch)];
  });

  const gaps = (cellA: StarCell, cellB: StarCell): [number, number] => [
    Math.abs(cellA[0] - cellB[0]) * colPitch - drawnWidth,
    Math.abs(cellA[1] - cellB[1]) * rowPitch - cellHeight,
  ];

  const isValid = (cells: StarCell[], relaxed: boolean): boolean => {
    for (let index = 0; index < cells.length; index++) {
      const [gapX, gapY] = gaps(cells[index], [0, 0]);
      if (relaxed) {
        if (!(gapX >= 0 || gapY >= 0)) return false;
      } else if (!(gapX >= needs[index][0] || gapY >= needs[index][1])) {
        return false;
      }
    }
    const threshold = relaxed ? 0 : minBlockGap;
    for (let i = 0; i < count; i++) {
      for (let j = i + 1; j < count; j++) {
        const [gapX, gapY] = gaps(cells[i], cells[j]);
        if (!(gapX >= threshold || gapY >= threshold)) return false;
      }
    }
    return true;
  };

  const distortion = (cells: StarCell[]): number => {
    const step = 360 / count;
    const deltas: number[] = [];
    const rhos: number[] = [];
    cells.forEach(([column, row], index) => {
      const realX = column * colPitch;
      const realY = row * rowPitch;
      const alpha = pyMod(Math.atan2(realX, -realY) * radToDeg, 360);
      const tau = pyMod(degree + step * index, 360);
      const diff = Math.abs(alpha - tau) % 360;
      deltas.push(Math.min(diff, 360 - diff));
      rhos.push(pyHypot(realX, realY));
    });
    const meanRho = pySum(rhos) / rhos.length;
    return angleWeight * Math.max(...deltas) / step + (Math.max(...rhos) - Math.min(...rhos)) / meanRho;
  };

  const radiusStep = Math.min(colPitch, rowPitch) / 8;
  let firstRadius: number | null = null;
  let bestCells: StarCell[] | null = null;
  let bestScore = 0;
  let bestRadius = 0;
  for (let k = 0; ; k++) {
    const radius = rowPitch + k * radiusStep;
    if (radius > rowPitch * 1000) throw new ConditionError('放射状の有効な配置が見つからない');
    const cells = cellsFor(radius);
    if (isValid(cells, false)) {
      if (firstRadius === null) firstRadius = radius;
      const score = distortion(cells) + sizePenalty * (radius / firstRadius - 1);
      if (bestCells === null || score < bestScore - 1e-9) {
        bestCells = cells;
        bestScore = score;
        bestRadius = radius;
      }
    }
    if (firstRadius !== null && radius > firstRadius * searchRange) break;
  }

  if (options.radius === null) return bestCells!;
  const radius = bestRadius * options.radius;
  const cells = cellsFor(radius);
  if (!isValid(cells, true)) {
    throw new ConditionError(
      `--radius の倍率ではブロックどうしが重なる（間隔が0px未満となる。指定された倍率: ${formatG(options.radius)}）`);
  }
  return cells;
}

function tightStarPlacement(peripherals: TreeNode[], degree: number): StarCell[] {
  const count = peripherals.length;
  const angles = starAngles(degree, count);
  let cells: StarCell[] | null = null;
  for (let scale = 1; scale <= tightMaxScale; scale++) {
    const candidate = angles.map((angle): StarCell => {
      const theta = angle * degToRad;
      return [roundHalfAway(Math.sin(theta) * tightScaleX * scale), roundHalfAway(-Math.cos(theta) * tightScaleY * scale)];
    });
    const keys = new Set(candidate.map(([column, row]) => `${column},${row}`));
    if (keys.size === count && !keys.has('0,0')) {
      cells = candidate;
      break;
    }
  }
  if (cells === null) throw new ConditionError('--layout tight の放射状の配置が見つからない');
  // Step 2: remove the rows / columns without blocks
  const usedRows = [...new Set([...cells.map(([, row]) => row), 0])].sort((a, b) => a - b);
  const usedColumns = [...new Set([...cells.map(([column]) => column), 0])].sort((a, b) => a - b);
  const rowZero = usedRows.indexOf(0);
  const columnZero = usedColumns.indexOf(0);
  const rowMap = new Map(usedRows.map((row, index) => [row, index - rowZero]));
  const columnMap = new Map(usedColumns.map((column, index) => [column, index - columnZero]));
  cells = cells.map(([column, row]): StarCell => [columnMap.get(column)!, rowMap.get(row)!]);
  // Step 3: room for the line labels
  let gapUp = 0;
  let gapDown = 0;
  let gapLeft = 0;
  let gapRight = 0;
  peripherals.forEach((node, index) => {
    if (!node.label) return;
    const [column, row] = cells![index];
    if (row < 0) gapUp = 1;
    else if (row > 0) gapDown = 1;
    else if (column < 0) gapLeft = 1;
    else if (column > 0) gapRight = 1;
  });
  return cells.map(([column, row]): StarCell => {
    if (row < 0) row -= gapUp;
    else if (row > 0) row += gapDown;
    else if (column < 0) column -= gapLeft;
    else if (column > 0) column += gapRight;
    return [column, row];
  });
}

function generateStar(ctx: TypeContext): string[] {
  const center = requireSingleRoot(ctx.forest);
  const peripherals = center.children;
  if (!peripherals.length) throw new ConditionError('レベル2の節が1個も無い');
  if (maxLevel([center]) >= 3) throw new ConditionError('レベル3以上の節が存在する');
  const { options } = ctx;
  const tight = options.layout === 'tight';
  let span: number;
  let cells: StarCell[];
  if (tight) {
    span = 1;
    cells = tightStarPlacement(peripherals, options.degree);
  } else {
    span = options.span;
    cells = searchStarPlacement(center, peripherals, options, span);
  }
  const placed: Array<[TreeNode, StarCell]> = [[center, [0, 0]], ...peripherals.map((node, i): [TreeNode, StarCell] => [node, cells[i]])];
  const minColumn = Math.min(...placed.map(([, cell]) => cell[0]));
  const endColumn = Math.max(...placed.map(([, cell]) => cell[0])) + span;
  const width = endColumn - minColumn;
  const minRow = Math.min(...placed.map(([, cell]) => cell[1]));
  const maxRow = Math.max(...placed.map(([, cell]) => cell[1]));
  const suffix = span >= 2 ? `:${span}` : '';
  const lines: string[] = [];
  if (options.layout === 'spacyPadding') lines.push(...blockSpacyFrontmatter);
  lines.push('block', `columns ${width}`);
  for (let row = minRow; row <= maxRow; row++) {
    const items = placed
      .filter(([, cell]) => cell[1] === row)
      .map(([node, cell]): [number, number, string] => [cell[0] - minColumn, span, nodeDefinition(node) + suffix]);
    lines.push(renderGridRow(items, width));
  }
  lines.push('');
  const reverse = options.arrowDirection === 'reverse';
  for (const node of peripherals) {
    lines.push(blockEdge(center.nodeId, node.nodeId, ctx.resolveLineStyle(node), node.label, reverse));
  }
  const styles = colorStyleLines([center, ...peripherals]);
  if (styles.length) lines.push('', ...styles);
  return lines;
}

// ---------------------------------------------------------------------------
// genogram (10.11)
// ---------------------------------------------------------------------------

class Person {
  nodeId = '';

  constructor(
    readonly gender: string,
    readonly displayText: string,
    readonly noText: boolean,
    readonly deceased: boolean,
    readonly emphasized: boolean,
    readonly isSelf: boolean,
  ) {}

  get shape(): string {
    return (this.isSelf ? genderSelfShape : genderShape)[this.gender];
  }

  definition(): string {
    return mermaidNodeDef(this.nodeId, this.displayText, this.shape);
  }

  styleLine(): string | null {
    if (this.deceased && this.emphasized) return `style ${this.nodeId} fill:#000,color:#fff,stroke-width:3px`;
    if (this.deceased) return `style ${this.nodeId} fill:#000,color:#fff`;
    if (this.emphasized) return `style ${this.nodeId} fill:#ff0,stroke-width:3px`;
    return null;
  }
}

function parsePerson(text: string, lineNo: number): Person {
  const personText = stripBlank(text);
  if (personText === '' || !genderMap.has(personText[0])) {
    throw new ConditionError(`${lineNo}行目の節: 人物「${personText}」が性別記号で始まらない（性別記号は m / f / q）`);
  }
  const gender = genderMap.get(personText[0])!;
  const namePart = stripBlank(personText.slice(1));
  const noText = namePart === '' || (namePart.length === 1 && genderMap.get(namePart) === gender);
  if (noText) return new Person(gender, fullWidthSpace, true, false, false, false);
  const deceased = namePart.startsWith('亡');
  const emphasized = namePart.endsWith('＊');
  const core = emphasized ? namePart.slice(0, -1) : namePart;
  const selfPart = core.split('\\n')[0];
  return new Person(gender, namePart, false, deceased, emphasized, selfPart === '本人');
}

class Household {
  readonly primary: Person;
  readonly spouse: Person | null;
  readonly marriageId: string;
  readonly extent: number;

  constructor(
    readonly node: TreeNode,
    readonly left: Person,
    readonly right: Person | null,
    readonly marriageKind: string | null,
  ) {
    if (right === null) {
      this.primary = left;
      this.spouse = null;
    } else if (left.noText && !right.noText) {
      this.primary = right;
      this.spouse = left;
    } else {
      this.primary = left;
      this.spouse = right;
    }
    this.primary.nodeId = node.nodeId;
    if (this.spouse !== null) this.spouse.nodeId = node.nodeId + 's';
    this.marriageId = 'M' + node.nodeId.slice(1);
    this.extent = right === null ? 0 : 1;
  }

  get anchorId(): string {
    return this.right !== null ? this.marriageId : this.primary.nodeId;
  }

  marriageDefinition(): string {
    return this.marriageId + (this.marriageKind === '結婚' ? '((" "))' : '(("//"))');
  }
}

function parseHousehold(node: TreeNode): Household {
  const separators = [...node.text.matchAll(genogramSeparatorRe)];
  if (separators.length > 1) {
    throw new ConditionError(`${node.lineNo}行目の節: 1つの節に区切り（&結婚 / &離婚）が2個以上ある`);
  }
  if (!separators.length) return new Household(node, parsePerson(node.text, node.lineNo), null, null);
  const separator = separators[0];
  const start = separator.index!;
  const left = parsePerson(node.text.slice(0, start), node.lineNo);
  const right = parsePerson(node.text.slice(start + separator[0].length), node.lineNo);
  return new Household(node, left, right, separator[1]);
}

function generateGenogram(ctx: TypeContext): string[] {
  const root = requireSingleRoot(ctx.forest);
  const nodes = iterDepthFirst([root]);
  const households = new Map<string, Household>();
  for (const node of nodes) households.set(node.nodeId, parseHousehold(node));
  const layout = ctx.options.layout;

  const subtreeWidth = new Map<string, number>();
  const anchorColumn = new Map<string, number>();
  const childBases = new Map<string, number[]>();
  const primaryColumn = new Map<string, number>();

  const layoutNode = (node: TreeNode): void => {
    const household = households.get(node.nodeId)!;
    const extent = household.extent;
    for (const child of node.children) layoutNode(child);
    let bases: number[] = [];
    let total = 0;
    for (const child of node.children) {
      bases.push(total);
      total += subtreeWidth.get(child.nodeId)!;
    }
    let anchor: number;
    if (node.children.length) {
      const first = node.children[0];
      const last = node.children[node.children.length - 1];
      anchor = Math.floor((bases[0] + primaryColumn.get(first.nodeId)!
        + bases[bases.length - 1] + primaryColumn.get(last.nodeId)!) / 2);
    } else {
      anchor = extent;
    }
    const shift = Math.max(0, extent - anchor);
    bases = bases.map(base => base + shift);
    anchor += shift;
    const width = node.children.length ? Math.max(total + shift, anchor + extent + 1) : 2 * extent + 1;
    subtreeWidth.set(node.nodeId, width);
    anchorColumn.set(node.nodeId, anchor);
    childBases.set(node.nodeId, bases);
    if (household.right === null) primaryColumn.set(node.nodeId, anchor);
    else if (household.primary === household.left) primaryColumn.set(node.nodeId, anchor - 1);
    else primaryColumn.set(node.nodeId, anchor + 1);
  };

  layoutNode(root);
  const width = subtreeWidth.get(root.nodeId)!;
  const depth = maxLevel([root]);
  const rowCells: Record<number, Array<[number, string]>> = {};
  for (let level = 1; level <= depth; level++) rowCells[level] = [];

  const placeNode = (node: TreeNode, base: number): void => {
    const household = households.get(node.nodeId)!;
    const anchor = base + anchorColumn.get(node.nodeId)!;
    if (household.right === null) {
      rowCells[node.level].push([anchor, household.primary.definition()]);
    } else {
      rowCells[node.level].push([anchor - 1, household.left.definition()]);
      rowCells[node.level].push([anchor, household.marriageDefinition()]);
      rowCells[node.level].push([anchor + 1, household.right.definition()]);
    }
    const bases = childBases.get(node.nodeId)!;
    node.children.forEach((child, index) => placeNode(child, base + bases[index]));
  };

  placeNode(root, 0);
  const spacyX = layout === 'spacyX' || layout === 'spacyXY';
  const blankCount = ({ tight: 0, spacyY: 2, spacyXY: 2 } as Record<string, number>)[layout] ?? 1;
  const gridWidth = spacyX ? 2 * width - 1 : width;
  const lines: string[] = [];
  if (layout === 'spacyPadding') lines.push(...blockSpacyFrontmatter);
  lines.push('block', `columns ${gridWidth}`);
  const blankRow = renderGridRow([], gridWidth);
  for (let level = 1; level <= depth; level++) {
    if (level > 1) for (let i = 0; i < blankCount; i++) lines.push(blankRow);
    const items = rowCells[level].map(([column, text]): [number, number, string] => [spacyX ? 2 * column : column, 1, text]);
    lines.push(renderGridRow(items, gridWidth));
  }

  const edges: string[] = [];
  const householdEdges = (household: Household): void => {
    if (household.right !== null) {
      edges.push(`${household.primary.nodeId} --- ${household.marriageId}`);
      edges.push(`${household.marriageId} --- ${household.spouse!.nodeId}`);
    }
  };
  householdEdges(households.get(root.nodeId)!);
  for (const parent of iterBreadthFirst([root])) {
    const parentHousehold = households.get(parent.nodeId)!;
    for (const child of parent.children) {
      const childHousehold = households.get(child.nodeId)!;
      edges.push(`${parentHousehold.anchorId} --- ${childHousehold.primary.nodeId}`);
      householdEdges(childHousehold);
    }
  }
  if (edges.length) lines.push('', ...edges);

  const styles: string[] = [];
  for (const node of nodes) {
    const household = households.get(node.nodeId)!;
    for (const person of [household.primary, household.spouse]) {
      const styleLine = person?.styleLine();
      if (styleLine) styles.push(styleLine);
    }
    if (household.right !== null) {
      const fill = household.marriageKind === '結婚' ? '#000' : '#fff';
      styles.push(`style ${household.marriageId} fill:${fill}`);
    }
  }
  if (styles.length) lines.push('', ...styles);
  return lines;
}

// ---------------------------------------------------------------------------
// Blocks
// ---------------------------------------------------------------------------

function generateType(ctx: TypeContext, typeId: string): string[] {
  if (typeId === 'hier-mind') return generateMindmap(ctx, typeId, false);
  if (typeId === 'hier-mindlabel') return generateMindmap(ctx, typeId, true);
  if (typeId === 'hier-flow') return generateHierFlow(ctx);
  if (typeId === 'hier-block') return generateHierBlock(ctx);
  if (typeId === 'fishBone') return generateFishBone(ctx);
  if (typeId === 'pie') return generatePie(ctx);
  if (typeId === 'venn') return generateVenn(ctx);
  if (tableTypeIds.includes(typeId)) return generateTable(ctx, typeId);
  if (typeId === 'struct-flow') return generateStructFlow(ctx);
  if (typeId === 'quadrant') return generateQuadrant(ctx);
  if (typeId === 'star') return generateStar(ctx);
  if (typeId === 'genogram') return generateGenogram(ctx);
  throw new Error(typeId);
}

/** One diagram generated from a block. */
export interface HeadingDiagram {
  /** Type actually generated (hier-mind may become hier-mindlabel). */
  typeId: string;
  language: 'mermaid' | 'plantuml';
  /** Diagram source (the content of the fenced block). */
  code: string;
}

/** `processBlock`: the diagrams that replace the block (throws FatalError). */
function processBlock(block: Block, reporter: Reporter): HeadingDiagram[] {
  let options: BlockOptions;
  try {
    options = parseBlockOptions(block.optionString);
  } catch (exc) {
    if (exc instanceof BlockOptionError) {
      throw new FatalError(`${block.startLineNo}行目のブロック: ブロックオプションのエラー: ${exc.message}`);
    }
    throw exc;
  }
  const explicit = options.types !== null;
  const targets = explicit ? [...options.types!] : [...defaultTypeIds];
  const warnEmpty = targets.some(typeId => !tableTypeIds.includes(typeId));
  const headings = parseHeadings(block, reporter, warnEmpty);
  const forest = buildForest(headings, false, reporter);
  if (!forest.length) throw new FatalError(`${block.startLineNo}行目のブロック: 有効な見出し行が1行も無い`);
  assignNodeIds(forest);
  let tableForest: TreeNode[] | null = null;
  if (targets.some(typeId => tableTypeIds.includes(typeId))) tableForest = buildForest(headings, true, reporter);
  const ctx = new TypeContext(forest, tableForest, options, reporter, block.startLineNo);
  const hasLabel = iterDepthFirst(forest).some(node => node.label);

  let resolvedTargets: string[];
  if (explicit) {
    resolvedTargets = targets.map((typeId) => {
      if (typeId === 'hier-mind' && hasLabel) {
        reporter.warn(`${block.startLineNo}行目のブロック: 入力にラベル（|x|）が含まれるため、hier-mind に代えて hier-mindlabel として生成する`);
        return 'hier-mindlabel';
      }
      return typeId;
    });
  } else {
    resolvedTargets = defaultTypeIds.filter(typeId =>
      !(typeId === 'hier-mind' && hasLabel) && !(typeId === 'hier-mindlabel' && !hasLabel));
  }

  const diagrams: HeadingDiagram[] = [];
  for (const typeId of resolvedTargets) {
    let bodyLines: string[];
    try {
      bodyLines = generateType(ctx, typeId);
    } catch (exc) {
      if (!(exc instanceof ConditionError)) throw exc;
      const message = `${block.startLineNo}行目のブロック: 図種 ${typeId} の入力条件を満たさない: ${exc.message}`;
      if (explicit) throw new FatalError(message);
      reporter.warn(message + '（この図種をスキップする）');
      continue;
    }
    diagrams.push({ typeId, language: plantumlTypeIds.has(typeId) ? 'plantuml' : 'mermaid', code: bodyLines.join('\n') });
  }
  if (!diagrams.length) throw new FatalError(`${block.startLineNo}行目のブロック: 生成できた図種が1つも無い`);
  return diagrams;
}

/** The lines that replace a block in the output document. */
function replacementLines(diagrams: HeadingDiagram[]): string[] {
  const replacement: string[] = [];
  diagrams.forEach((diagram, index) => {
    if (index > 0) replacement.push('');
    replacement.push('```' + diagram.language, ...splitLines(diagram.code + '\n'), '```');
  });
  return replacement;
}

/** One block of the document and what it was converted to. */
export interface HeadingDocumentBlock {
  /** Line number of the opening fence (1-based). */
  startLineNo: number;
  /** Block options as written after `heading2diagram`. */
  optionString: string;
  /** Heading text (the block body). */
  source: string;
  /** Generated diagrams (empty when the block has an error). */
  diagrams: HeadingDiagram[];
  /** Error of this block, numbered like the file. */
  error: string | null;
  /**
   * False for the blocks after the one the CLI stopped at: their `diagrams` /
   * `error` come from converting each of them on its own (for display only;
   * the CLI never gets there and writes no output).
   */
  processed: boolean;
}

export interface HeadingDiagramRun {
  /** 0 on success, 1 on error (same as the CLI's exit status). */
  exitCode: number;
  /** Exactly what the CLI writes to stdout / the `-o` file ('' on failure). */
  outputText: string;
  /** The heading2diagram blocks of the document, in order. */
  blocks: HeadingDocumentBlock[];
  warnings: string[];
  errors: string[];
  /** stderr lines (`warning: ...` / `error: ...`) in emission order. */
  log: string[];
}

/**
 * Port of the CLI (`heading2diagram.py INPUT.md`): converts every
 * heading2diagram block of the Markdown document. The text is read the way
 * the CLI reads its input file (universal newlines; a BOM is kept).
 */
export function runHeading2Diagram(markdown: string): HeadingDiagramRun {
  const reporter = new Reporter();
  const errors: string[] = [];
  const log = (): string[] => [...reporter.log, ...errors.map(message => 'error: ' + message)];
  const lines = splitLines(markdown.replace(/\r\n?/g, '\n'));
  const items = scanDocument(lines, reporter);
  const blockItems = items.filter((item): item is Block => typeof item !== 'string');
  const blocks: HeadingDocumentBlock[] = blockItems.map(block => ({
    startLineNo: block.startLineNo,
    optionString: block.optionString,
    source: block.bodyLines.map(([, line]) => line).join('\n'),
    diagrams: [],
    error: null,
    processed: true,
  }));
  if (!blockItems.length) reporter.warn('入力ファイルにheading2diagramブロックが1つも無いため、入力をそのまま出力する');
  const outputLines: string[] = [];
  let blockIndex = 0;
  for (const item of items) {
    if (typeof item === 'string') {
      outputLines.push(item);
      continue;
    }
    const entry = blocks[blockIndex++];
    try {
      entry.diagrams = processBlock(item, reporter);
    } catch (exc) {
      if (!(exc instanceof FatalError)) throw exc;
      entry.error = exc.message;
      errors.push(exc.message);
      for (let rest = blockIndex; rest < blockItems.length; rest++) {
        const restEntry = blocks[rest];
        restEntry.processed = false;
        try {
          restEntry.diagrams = processBlock(blockItems[rest], new Reporter());
        } catch (restExc) {
          if (!(restExc instanceof FatalError)) throw restExc;
          restEntry.error = restExc.message;
        }
      }
      return { exitCode: 1, outputText: '', blocks, warnings: reporter.warnings, errors, log: log() };
    }
    outputLines.push(...replacementLines(entry.diagrams));
  }
  const outputText = outputLines.length ? outputLines.join('\n') + '\n' : '';
  return { exitCode: 0, outputText, blocks, warnings: reporter.warnings, errors, log: log() };
}

// ---------------------------------------------------------------------------
// Editor-facing API
// ---------------------------------------------------------------------------

/** Fence language that marks a heading-format block in a Markdown document. */
export const HEADING_FENCE_LANGUAGE = 'heading2diagram';

/** Type used for new blocks. */
export const DEFAULT_HEADING_TYPE: HeadingTypeId = 'hier-flow';

/** Types whose output Mermaid can render (everything else is PlantUML). */
export const mermaidHeadingTypeIds: readonly string[] = typeIdList.filter(id => !plantumlTypeIds.has(id));

export const isHeadingTypeId = (value: unknown): value is HeadingTypeId =>
  typeof value === 'string' && (typeIdList as readonly string[]).includes(value);

/** Block options as a `data-heading-info` value (URI-encoded, quotes included). */
export const encodeHeadingInfo = (info: string): string => encodeURIComponent(info).replace(/'/g, '%27');

/** True when `info` (what follows ```heading2diagram) uses the pre-2.0 form `TYPE [--option ...]`. */
function isLegacyInfo(info: string): boolean {
  const first = /^[ \t]*([^ \t]+)/.exec(info)?.[1];
  return isHeadingTypeId(first);
}

/**
 * Block options as heading2diagram 2.0.0 reads them. MerMark Editor up to
 * the heading2diagram 1.1.0 integration wrote the type without `-t`
 * (```heading2diagram hier-flow --direction LR); such blocks are read as if
 * `-t` were there.
 */
function effectiveOptionString(info: string): string {
  return isLegacyInfo(info) ? ` -t ${stripLeft(info)}` : info;
}

/** Diagram types and options of a block, as edited in the node editor. */
export interface HeadingSettings {
  /** `-t` types, or null for "every type the input satisfies" (no `-t`). */
  types: string[] | null;
  options: ExplicitHeadingOptions;
}

export interface ParsedHeadingInfo {
  /** null when the block options cannot be parsed (see `error`). */
  settings: HeadingSettings | null;
  /** The block option error the CLI would report, or null. */
  error: string | null;
  /** Written in the pre-2.0 form (`TYPE ...` without `-t`). */
  legacy: boolean;
}

/** Option values as written (argparse keeps the last of repeated options). */
function explicitOptionStrings(tokens: string[]): ExplicitHeadingOptions {
  const result: ExplicitHeadingOptions = {};
  for (let i = 0; i < tokens.length; i++) {
    const tuples = parseOptional(tokens[i]);
    if (!tuples || tuples.length !== 1 || !tuples[0][0]) continue;
    const [action, , , explicitArg] = tuples[0];
    if (action.dest === 'types') continue;
    const value = explicitArg ?? tokens[i + 1];
    if (explicitArg === null) i++;
    if (value !== undefined) result[action.dest as HeadingOptionName] = value;
  }
  return result;
}

/** Parses the text after ```heading2diagram (`-t hier-flow --direction LR`). */
export function parseHeadingSettings(info: string | null | undefined): ParsedHeadingInfo {
  const raw = info ?? '';
  const legacy = isLegacyInfo(raw);
  const optionString = effectiveOptionString(raw);
  try {
    const options = parseBlockOptions(optionString);
    const explicitOptions = explicitOptionStrings(shlexSplit(optionString));
    return { settings: { types: options.types, options: explicitOptions }, error: null, legacy };
  } catch (exc) {
    if (exc instanceof BlockOptionError) return { settings: null, error: exc.message, legacy };
    throw exc;
  }
}

/** True when the CLI accepts `value` for the option. */
export function isValidHeadingOptionValue(name: string, value: unknown): boolean {
  if (typeof value !== 'string') return false;
  if (name === 'degree') return parseFiniteFloat(value) !== null;
  if (name === 'span') {
    const number = parsePyInt(value);
    return number !== null && number >= 1;
  }
  if (name === 'radius' || name === 'blockWidth') {
    const number = parseFiniteFloat(value);
    return number !== null && number > 0;
  }
  return (optionOrder as readonly string[]).includes(name)
    && (optionChoices[name as HeadingOptionName] as readonly string[]).includes(value);
}

/** True when the value has the same effect as leaving the option out. */
function isDefaultOptionValue(name: HeadingOptionName, value: string): boolean {
  if (value === defaultHeadingOptions[name]) return true;
  if (name === 'degree') return parseFiniteFloat(value) === 0;
  if (name === 'span') return parsePyInt(value) === 4;
  if (name === 'radius' || name === 'blockWidth') return parseFiniteFloat(value) === 1;
  return false;
}

/** Options that affect at least one of the types (`null` = the default set). */
export function meaningfulOptionsFor(types: readonly string[] | null): HeadingOptionName[] {
  const targets = types ?? defaultTypeIds;
  return optionOrder.filter(name => targets.some(typeId => (meaningfulOptions[typeId] ?? []).includes(name)));
}

/** Drops values that are invalid, equal to the default, or do not apply to the types. */
export function normaliseHeadingOptions(types: readonly string[] | null, options: ExplicitHeadingOptions): ExplicitHeadingOptions {
  const result: ExplicitHeadingOptions = {};
  for (const name of meaningfulOptionsFor(types)) {
    const value = options[name];
    if (value === undefined) continue;
    const trimmed = isNumericHeadingOption(name) ? pyStrip(value) : value;
    if (isValidHeadingOptionValue(name, trimmed) && !isDefaultOptionValue(name, trimmed)) result[name] = trimmed;
  }
  return result;
}

/** `shlex.quote`. */
function shellQuote(text: string): string {
  if (text === '') return "''";
  if (/^[\w@%+=:,./-]+$/.test(text)) return text;
  return "'" + text.replace(/'/g, `'"'"'`) + "'";
}

/**
 * Inverse of `parseHeadingSettings` in the heading2diagram 2.0.0 form:
 * `-t hier-flow --direction LR`. Options equal to the default, or meaningless
 * for the types, are dropped.
 */
export function buildHeadingInfo(settings: HeadingSettings): string {
  const parts: string[] = [];
  if (settings.types && settings.types.length) parts.push('-t', ...settings.types);
  const normalised = normaliseHeadingOptions(settings.types, settings.options);
  for (const name of optionOrder) {
    const value = normalised[name];
    if (value !== undefined) parts.push(optionFlags[name], shellQuote(value));
  }
  return parts.join(' ');
}

/** Block options for a single type. */
export const headingInfoFor = (typeId: string, options: ExplicitHeadingOptions = {}): string =>
  buildHeadingInfo({ types: [typeId], options });

export interface HeadingConversion {
  ok: boolean;
  /** Generated diagrams, in output order (empty when `ok` is false). */
  diagrams: HeadingDiagram[];
  /** What replaces the block in the CLI output (fenced diagram sources), '' when `ok` is false. */
  replacement: string;
  warnings: string[];
  error: string | null;
}

/** Drops the `0行目のブロック: ` prefix of messages about a block converted on its own. */
const standaloneMessage = (message: string): string => message.replace(/^0行目のブロック: /, '');

/**
 * Converts one heading-format block for the editor, exactly as the CLI would
 * convert it inside a document. Line numbers in the messages count from the
 * first line of `source` (1). Unless `allowLegacy` is false, the pre-2.0
 * MerMark form (`TYPE ...` without `-t`) is read as if `-t` were there.
 */
export function convertHeadingBlock(
  source: string,
  info: string | null | undefined,
  { allowLegacy = true }: { allowLegacy?: boolean } = {},
): HeadingConversion {
  const reporter = new Reporter();
  const raw = info ?? '';
  const block: Block = {
    startLineNo: 0,
    optionString: allowLegacy ? effectiveOptionString(raw) : raw,
    bodyLines: splitLines(source.replace(/\r\n?/g, '\n')).map((line, index): [number, string] => [index + 1, line]),
    closed: true,
  };
  try {
    const diagrams = processBlock(block, reporter);
    return {
      ok: true,
      diagrams,
      replacement: replacementLines(diagrams).join('\n'),
      warnings: reporter.warnings.map(standaloneMessage),
      error: null,
    };
  } catch (exc) {
    if (!(exc instanceof FatalError)) throw exc;
    return {
      ok: false,
      diagrams: [],
      replacement: '',
      warnings: reporter.warnings.map(standaloneMessage),
      error: standaloneMessage(exc.message),
    };
  }
}

/** Converts `source` as a single type (gallery cards, type picker). */
export const convertHeadingType = (source: string, typeId: string, options: ExplicitHeadingOptions = {}): HeadingConversion =>
  convertHeadingBlock(source, headingInfoFor(typeId, options));

/** Types whose input condition the given source satisfies (drives the type picker). */
export function validHeadingTypes(source: string): string[] {
  return typeIdList.filter(typeId => convertHeadingType(source, typeId).ok);
}

/** Short label of a block's types for badges: `hier-flow`, `hier-flow + star`, or `auto`. */
export function headingTypesLabel(types: readonly string[] | null): string {
  return types && types.length ? types.join(' + ') : 'auto';
}

export const DEFAULT_HEADING_SOURCE = [
  '# 会議の準備',
  '## 議題の確定',
  '## 資料作成',
  '### 前回議事録',
  '### 実績データ',
  '## 会場手配',
].join('\n');

const hierarchySample = [
  '# サブ;会議の準備',
  '## 議題の確定',
  '## スタ;資料作成:#FAF',
  '### 前回議事録',
  '### 実績データ',
  '## 六角;会場手配:#0FF',
  '### |参加者確定|実線矢印;日程調整',
  '### |会場確定|実線矢印;備品確認',
].join('\n');
const tableSample = ['# 区分', '## 名称', '## 備考', '# Ａ', '## りんご', '## 胃腸によい', '# Ｂ', '## みかん', '## 冬'].join('\n');

/** A small input that satisfies the type's condition (from the reference repository's examples). */
export function headingSampleFor(typeId: string): string {
  if (tableTypeIds.includes(typeId)) return tableSample;
  switch (typeId) {
    case 'fishBone':
      return ['# 図表作成が容易', '## 環境構築が容易', '### 標準仕様', '### 低コスト',
        '## 操作が容易', '### 直感的', '### 構造がわかりやすい'].join('\n');
    case 'pie':
      return ['# 作業時間の内訳', '## 資料作成:60:#aff', '## 会場手配:40:#afa', '## 日程調整:30:#ffa', '## 議題の確定:15:#faa'].join('\n');
    case 'venn':
      return ['# 紙:30:#f88', '# 電子:20:#88f', '## 紙と電子:10', '# 音声:#5f5',
        '## 紙と音声:5', '## 電子と音声:5', '### 三つとも'].join('\n');
    case 'quadrant':
      return ['# 費用が低い', '## 効果が小さい:#fee', '### 見送り', '### 現状維持', '## 効果が大きい:#efe', '### 優先実施', '### 試行導入',
        '# 費用が高い', '## 効果が小さい:#fef', '### 中止', '### 縮小', '## 効果が大きい:#eff', '### 段階導入', '### フェーズ展開'].join('\n');
    case 'star':
      return ['# 円形;会議の準備:#ffd', '## 議題の確定', '## |前回議事録|実線矢印;資料作成',
        '## |参加者確定|実線矢印;サブ;会場手配:#0FF', '## |会場確定|点線矢印;日程調整', '## 角丸;備品確認'].join('\n');
    case 'genogram':
      return ['# m亡祖父&結婚f祖母', '## m父&結婚f母', '### m本人＊', '### f妹', '## f叔母&離婚m', '### q'].join('\n');
    default:
      return hierarchySample;
  }
}

// ---------------------------------------------------------------------------
// Gallery (compare the same source under several types / options)
// ---------------------------------------------------------------------------

export interface HeadingGalleryItem {
  /** Stable key for list rendering. */
  key: string;
  /** `type`: one card per diagram type; `option`: one value of one option changed. */
  group: 'type' | 'option';
  /** For `option` cards, the option that differs from the current settings. */
  optionName: HeadingOptionName | null;
  /** Settings the card applies when chosen (defaults omitted). */
  settings: HeadingSettings;
  /** Short caption (`hier-block`, `LR`, `tight`, ...). */
  label: string;
  /** Equals the settings currently being edited. */
  current: boolean;
  conversion: HeadingConversion;
}

const sameOptions = (a: ExplicitHeadingOptions, b: ExplicitHeadingOptions): boolean =>
  optionOrder.every(name => a[name] === b[name]);
const sameTypes = (a: readonly string[] | null, b: readonly string[] | null): boolean =>
  (a === null || b === null) ? a === b : a.length === b.length && a.every((typeId, i) => typeId === b[i]);

/**
 * Builds the cards of the comparison gallery for one heading-format source:
 *
 * - `type` cards: every type whose input condition the source satisfies,
 *   using the current options where they apply. `hier-mind` is left out when
 *   the source has labels, because it would be generated as `hier-mindlabel`.
 * - `option` cards (only when exactly one type is selected): each value of
 *   each option the type understands, changing that single option.
 */
export function buildHeadingGallery(source: string, current: HeadingSettings): HeadingGalleryItem[] {
  const items: HeadingGalleryItem[] = [];
  const currentOptions = normaliseHeadingOptions(current.types, current.options);

  for (const typeId of typeIdList) {
    const options = normaliseHeadingOptions([typeId], current.options);
    const conversion = convertHeadingType(source, typeId, options);
    if (!conversion.ok || conversion.diagrams[0]?.typeId !== typeId) continue;
    items.push({
      key: `type:${typeId}`,
      group: 'type',
      optionName: null,
      settings: { types: [typeId], options },
      label: typeId,
      current: sameTypes(current.types, [typeId]) && sameOptions(options, currentOptions),
      conversion,
    });
  }

  const single = current.types && current.types.length === 1 ? current.types[0] : null;
  if (single) {
    for (const optionName of meaningfulOptions[single] ?? []) {
      for (const value of optionChoices[optionName]) {
        const options = normaliseHeadingOptions([single], { ...currentOptions, [optionName]: value });
        items.push({
          key: `option:${optionName}:${value}`,
          group: 'option',
          optionName,
          settings: { types: [single], options },
          label: value,
          current: sameOptions(options, currentOptions),
          conversion: convertHeadingType(source, single, options),
        });
      }
    }
  }
  return items;
}

/** Preference order used when a type has to be picked automatically. */
const suggestionOrder: readonly HeadingTypeId[] = ['hier-flow', 'struct-flow', 'quadrant', 'venn', 'pie', 'table'];

/**
 * Picks a type the source can be drawn as: `hier-flow` for a single tree,
 * `struct-flow` for several roots, then the more specialised types.
 * Falls back to `hier-flow` (which then reports why it cannot be drawn).
 */
export function suggestHeadingType(source: string): HeadingTypeId {
  for (const typeId of suggestionOrder) {
    if (convertHeadingType(source, typeId).ok) return typeId;
  }
  return DEFAULT_HEADING_TYPE;
}
