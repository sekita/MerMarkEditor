/**
 * heading2diagram — TypeScript port of heading2diagram.py (v2.2.0)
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
 * As in 2.2.0, the conversion of a document stops at the first error.
 *
 * The second half of the file (`convertHeadingBlock`, `parseHeadingSettings`,
 * the gallery, …) is the editor-facing API used by the Mermaid node.
 */

// ---------------------------------------------------------------------------
// Constants (diagram types, options, notation tables)
// ---------------------------------------------------------------------------

export const tableTypeIds: readonly string[] = [
  'table', 'tablec', 'table1', 'table1c', 'table2', 'table2c', 'table3', 'table3c',
];

export const typeIdList = [
  'hier-mind', 'hier-mindlabel', 'hier-block', 'hier-flow', 'fishBone', 'pie', 'venn',
  'table', 'tablec', 'table1', 'table1c', 'table2', 'table2c', 'table3', 'table3c',
  'struct-flow', 'quadrant', 'star', 'genogram',
] as const;
export type HeadingTypeId = (typeof typeIdList)[number];

/**
 * Types generated when a block has no `-t`. When the input has labels,
 * `hier-mind` is replaced by `hier-mindlabel`.
 */
export const defaultTypeIds: readonly string[] = [
  'hier-mind', 'hier-block', 'hier-flow', 'fishBone', 'pie', 'venn', 'table',
  'struct-flow', 'quadrant', 'star',
];
export const plantumlTypeIds: ReadonlySet<string> = new Set(['hier-mind', 'hier-mindlabel', ...tableTypeIds]);

export const directionChoices = ['TB', 'TD', 'BT', 'LR', 'RL'] as const;
export const layoutChoices = ['tight', 'normal', 'spacyX', 'spacyY', 'spacyXY', 'spacyPadding'] as const;
export const lineChoices = [
  'solid', 'dotted', 'thick',
  'solidArrow', 'dottedArrow', 'thickArrow',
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
/** Numeric options (`star`). */
export type NumericHeadingOptionName = 'degree';
export type HeadingOptionName = ChoiceHeadingOptionName | NumericHeadingOptionName;
export type HeadingOptions = Record<HeadingOptionName, string>;
export type ExplicitHeadingOptions = Partial<HeadingOptions>;

/** Every option, in the order the CLI defines them. */
export const optionOrder: readonly HeadingOptionName[] = [
  'direction', 'layout', 'line', 'arrowDirection', 'curve', 'degree',
];
export const numericOptionNames: readonly NumericHeadingOptionName[] = ['degree'];
export const isNumericHeadingOption = (name: string): name is NumericHeadingOptionName =>
  (numericOptionNames as readonly string[]).includes(name);

/**
 * Values offered by the editor for each option. For the choice options this
 * is the full list the CLI accepts; for `--degree` it is a set of presets
 * (any finite number is accepted, see `isValidHeadingOptionValue`).
 */
export const optionChoices: Record<HeadingOptionName, readonly string[]> = {
  direction: directionChoices,
  layout: layoutChoices,
  line: lineChoices,
  arrowDirection: arrowDirectionChoices,
  curve: curveChoices,
  degree: ['0', '30', '45', '90'],
};
/** Effective defaults. */
export const defaultHeadingOptions: HeadingOptions = {
  direction: 'TB', layout: 'normal', line: 'solid', arrowDirection: 'default', curve: 'default',
  degree: '0',
};
const optionFlags: Record<HeadingOptionName, string> = {
  direction: '--direction', layout: '--layout', line: '--line',
  arrowDirection: '--arrowDirection', curve: '--curve', degree: '--degree',
};
/** Options that affect each diagram type (in CLI order). Types not listed take none. */
export const meaningfulOptions: Record<string, readonly HeadingOptionName[]> = {
  'hier-mind': ['direction', 'layout', 'line'],
  'hier-mindlabel': ['direction', 'layout', 'line'],
  'hier-block': ['direction', 'layout', 'line', 'arrowDirection'],
  'hier-flow': ['direction', 'layout', 'line', 'arrowDirection', 'curve'],
  'struct-flow': ['layout', 'line'],
  star: ['layout', 'line', 'arrowDirection', 'degree'],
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

const shapeNameMap = new Map<string, string>([
  ['四角', 'rect'], ['角丸', 'rounded'], ['スタ', 'stadium'], ['サブ', 'fr-rect'], ['円柱', 'cyl'],
  ['円形', 'circle'], ['非対', 'odd'], ['ひし', 'diam'], ['六角', 'hex'], ['四右', 'lean-r'],
  ['四左', 'lean-l'], ['台形', 'trap-b'], ['逆台', 'trap-t'], ['重円', 'dbl-circ'], ['無枠', 'borderless'],
]);
for (const shape of [...shapeNameMap.values()]) shapeNameMap.set(shape, shape);

/** Mermaid notation placed before / after the text, per shape. */
const shapeBrackets: Record<string, readonly [string, string]> = {
  rect: ['["', '"]'],
  rounded: ['("', '")'],
  stadium: ['(["', '"])'],
  'fr-rect': ['[["', '"]]'],
  cyl: ['[("', '")]'],
  circle: ['(("', '"))'],
  odd: ['>"', '"]'],
  diam: ['{"', '"}'],
  hex: ['{{"', '"}}'],
  'lean-r': ['[/"', '"/]'],
  'lean-l': ['[\\"', '"\\]'],
  'trap-b': ['[/"', '"\\]'],
  'trap-t': ['[\\"', '"/]'],
  'dbl-circ': ['((("', '")))'],
  borderless: ['["', '"]'],
};

const flowOperators: Record<string, string> = {
  solid: '---', dotted: '-.-', thick: '===',
  solidArrow: '-->', dottedArrow: '-.->', thickArrow: '==>',
};

const blockOperators: Record<string, string> = {
  solid: '---', dotted: '-.-', thick: '===',
  solidArrow: '--->', dottedArrow: '-.->', thickArrow: '===>',
  solidReverseArrow: '<---', dottedReverseArrow: '<-.-', thickReverseArrow: '<===',
  solidBidirectionalArrow: '<--->', dottedBidirectionalArrow: '<-.->',
  thickBidirectionalArrow: '<===>',
};

/** `ARROW_STRIP`: the line style without its arrow. */
const arrowStrip: Record<string, string> = {
  solid: 'solid', dotted: 'dotted', thick: 'thick',
  solidArrow: 'solid', dottedArrow: 'dotted', thickArrow: 'thick',
  solidReverseArrow: 'solid', dottedReverseArrow: 'dotted', thickReverseArrow: 'thick',
  solidBidirectionalArrow: 'solid', dottedBidirectionalArrow: 'dotted', thickBidirectionalArrow: 'thick',
};

const reverseOrBidirectional: ReadonlySet<string> = new Set([
  'solidReverseArrow', 'dottedReverseArrow', 'thickReverseArrow',
  'solidBidirectionalArrow', 'dottedBidirectionalArrow', 'thickBidirectionalArrow',
]);

const flowDirectionReversed: Record<string, string> = { TB: 'BT', TD: 'BT', BT: 'TB', LR: 'RL', RL: 'LR' };

/** `--arrowDirection reverse` in the block notation (5.4). */
const blockReversed: Record<string, string> = {
  solidArrow: 'solidReverseArrow', dottedArrow: 'dottedReverseArrow', thickArrow: 'thickReverseArrow',
  solidReverseArrow: 'solidArrow', dottedReverseArrow: 'dottedArrow', thickReverseArrow: 'thickArrow',
};

// star (10.9)
const gridScaleX = 1.2;
const gridScaleY = 1.7;
const gridMaxScale = 1000;

const fullWidthSpace = '　';

const blockFrontmatter = ['---', 'config:', '  block:', '    padding: 30', '---'];

// Python's `str.isspace` set: `str.strip()` and `\S` in the reference
// program use it, and it differs slightly from JavaScript's `\s`.
const pyWhitespace = '\\t\\n\\v\\f\\r\\x1c-\\x1f \\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000';
const pyWhitespaceRe = new RegExp(`[${pyWhitespace}]`);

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
const pyFloatSpecialRe = /^([+-]?)(inf|infinity|nan)$/i;

/** `float(text)`, or null when Python would raise ValueError (inf / nan are returned as such). */
function pyFloat(text: string): number | null {
  const stripped = asciiDigits(pyStrip(text));
  const special = pyFloatSpecialRe.exec(stripped);
  if (special) {
    if (special[2].toLowerCase() === 'nan') return NaN;
    return special[1] === '-' ? -Infinity : Infinity;
  }
  if (!pyFloatRe.test(stripped)) return null;
  return Number(stripped.replace(/_/g, ''));
}

/** float(text) when it is finite, otherwise null (inf / nan / invalid). */
export function parseFiniteFloat(text: string): number | null {
  const value = pyFloat(text);
  return value !== null && Number.isFinite(value) ? value : null;
}

/** `repr(text)` of a Python str. */
function pyRepr(text: string): string {
  const quote = text.includes("'") && !text.includes('"') ? '"' : "'";
  let result = quote;
  for (const ch of text) {
    const code = ch.codePointAt(0)!;
    if (ch === '\\' || ch === quote) result += '\\' + ch;
    else if (ch === '\t') result += '\\t';
    else if (ch === '\n') result += '\\n';
    else if (ch === '\r') result += '\\r';
    else if (ch !== ' ' && /[\p{C}\p{Z}]/u.test(ch)) {
      if (code < 0x100) result += '\\x' + code.toString(16).padStart(2, '0');
      else if (code < 0x10000) result += '\\u' + code.toString(16).padStart(4, '0');
      else result += '\\U' + code.toString(16).padStart(8, '0');
    } else result += ch;
  }
  return result + quote;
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

function roundHalfAway(value: number): number {
  if (value === 0) return 0;
  const sign = value > 0 ? 1 : -1;
  return sign * Math.floor(Math.abs(value) + 0.5) || 0;
}

// ---------------------------------------------------------------------------
// Block option errors
// ---------------------------------------------------------------------------

/** Error in the block options (`BlockOptionError`). */
class BlockOptionError extends Error {}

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
}

class ArgumentTypeError extends Error {}

/** `parseDegree` (the `type` of `--degree`). */
function parseDegree(value: string): number {
  const number = pyFloat(value);
  if (number === null) throw new ArgumentTypeError(`--degree must be a number: ${pyRepr(value)}`);
  if (!Number.isFinite(number)) throw new ArgumentTypeError(`--degree must be a finite number: ${pyRepr(value)}`);
  return number;
}

interface ParserAction {
  dest: keyof BlockOptions;
  optionStrings: string[];
  /** '+' for `-t` (action='extend'), null for a single value. */
  nargs: '+' | null;
  choices?: readonly string[];
  type?: (value: string) => number;
}

const parserActions: ParserAction[] = [
  { dest: 'types', optionStrings: ['-t', '--type'], nargs: '+', choices: typeIdList },
  { dest: 'direction', optionStrings: ['--direction'], nargs: null, choices: directionChoices },
  { dest: 'layout', optionStrings: ['--layout'], nargs: null, choices: layoutChoices },
  { dest: 'line', optionStrings: ['--line'], nargs: null, choices: lineChoices },
  { dest: 'arrowDirection', optionStrings: ['--arrowDirection'], nargs: null, choices: arrowDirectionChoices },
  { dest: 'curve', optionStrings: ['--curve'], nargs: null, choices: curveChoices },
  { dest: 'degree', optionStrings: ['--degree'], nargs: null, type: parseDegree },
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

/** `createBlockParser().parse_args(tokens)` (BlockArgumentParser). */
function parseArguments(tokens: string[]): BlockOptions {
  const namespace: BlockOptions = {
    types: null, direction: 'TB', layout: 'normal', line: 'solid', arrowDirection: 'default',
    curve: 'default', degree: 0.0,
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
      const values = args.map(convert);
      if (action.choices) {
        for (const value of values) {
          if (!action.choices.includes(value as string)) {
            const choices = action.choices.map(choice => pyRepr(choice)).join(', ');
            throw new ArgumentError(action, `invalid choice: ${pyRepr(value as string)} (choose from ${choices})`);
          }
        }
      }
      if (action.nargs === '+') {
        namespace.types = [...(namespace.types ?? []), ...(values as string[])];
      } else {
        (namespace as unknown as Record<string, unknown>)[action.dest] = values[0];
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
    if (exc instanceof BlockOptionError) throw new BlockOptionError(`cannot split block options: ${exc.message}`);
    throw exc;
  }
  const options = parseArguments(tokens);
  if (options.types !== null && options.types.length) {
    const uniqueTypes: string[] = [];
    for (const typeId of options.types) if (!uniqueTypes.includes(typeId)) uniqueTypes.push(typeId);
    options.types = uniqueTypes;
  }
  return options;
}


// ---------------------------------------------------------------------------
// Shared output helpers
// ---------------------------------------------------------------------------

/** `quoteMermaid` (5.2). */
const quoteText = (text: string): string => text.split('"').join('#quot;');

/** `formatNode`: a node definition in the notation of 4.3. */
function shapeDef(nodeId: string, shape: string | null, text: string): string {
  const [prefix, suffix] = shapeBrackets[shape || 'rect'] ?? shapeBrackets.rect;
  return `${nodeId}${prefix}${quoteText(text)}${suffix}`;
}

/** `formatGridRow`: one block row from its cells (null = empty cell, 10.1). */
function renderRow(cells: ReadonlyArray<string | null>, singleSpace = 'space'): string {
  const parts: string[] = [];
  let run = 0;
  const flush = (): void => {
    if (run) parts.push(run === 1 ? singleSpace : `space:${run}`);
    run = 0;
  };
  for (const cell of cells) {
    if (cell === null) {
      run += 1;
      continue;
    }
    flush();
    parts.push(cell);
  }
  flush();
  return parts.join(' ');
}

/** `styleLinesForNodes`: the style lines of the common color rule (start of chapter 6). */
function styleLinesForNodes(nodes: readonly TreeNode[]): string[] {
  const lines: string[] = [];
  for (const node of nodes) {
    const borderless = node.shape === 'borderless';
    if (node.color && borderless) lines.push(`style ${node.nodeId} fill:${node.color},stroke:none`);
    else if (node.color) lines.push(`style ${node.nodeId} fill:${node.color}`);
    else if (borderless) lines.push(`style ${node.nodeId} fill:none,stroke:none`);
  }
  return lines;
}

/** `blockEdge`: a line in the block notation (5.3, 5.4). */
function blockEdge(left: string, right: string, lineStyle: string, label: string | null, arrowReverse: boolean): string {
  if (arrowReverse) lineStyle = blockReversed[lineStyle] ?? lineStyle;
  const operator = blockOperators[lineStyle];
  if (label) return `${left} -- "${quoteText(label)}" ${operator} ${right}`;
  return `${left} ${operator} ${right}`;
}

/** `spreadsheetLetters`: 0, 1, … → a, b, …, z, aa, ab, … (10.11.4). */
function spreadsheetLetters(index: number): string {
  let letters = '';
  let rest = index + 1;
  while (rest > 0) {
    const remainder = (rest - 1) % 26;
    rest = Math.floor((rest - 1) / 26);
    letters = String.fromCharCode(97 + remainder) + letters;
  }
  return letters;
}

/** `"%02d" % value`. */
const twoDigits = (value: number): string => String(value).padStart(2, '0');

// ---------------------------------------------------------------------------
// Exceptions and messages
// ---------------------------------------------------------------------------

/** `InputError`: the conversion ends with exit status 1 (first error only). */
class InputError extends Error {}
/** `ConditionError`: input condition violation of a diagram type (4.4). */
class ConditionError extends Error {}

/** `Messenger`: warnings and errors as the CLI prints them to stderr. The same warning is printed once. */
class Messenger {
  private readonly seenWarnings = new Set<unknown>();
  /** stderr lines (`warning: ...` / `error: ...`) in emission order. */
  readonly log: string[] = [];
  /** Warning messages (without `warning: `) in emission order. */
  readonly warnings: string[] = [];

  warn(message: string, lineNo: number | null = null, dedupeKey: unknown = null): void {
    const text = lineNo ? `line ${lineNo}: ${message}` : message;
    const key = dedupeKey !== null ? dedupeKey : 'warning: ' + text;
    if (this.seenWarnings.has(key)) return;
    this.seenWarnings.add(key);
    this.warnings.push(text);
    this.log.push('warning: ' + text);
  }

  error(message: string): void {
    this.log.push('error: ' + message);
  }
}

// ---------------------------------------------------------------------------
// Heading lines (4.1) and the tree (4.2)
// ---------------------------------------------------------------------------

/** A node of the heading-format tree (`Node`). */
interface TreeNode {
  lineNo: number;
  label: string | null;
  lineType: string | null;
  shape: string | null;
  text: string;
  color: string | null;
  level: number;
  children: TreeNode[];
  parent: TreeNode | null;
  nodeId: string;
  /** Set by the genogram builder on the nodes of its tree. */
  genoCouple?: GenoCouple | null;
}

/** `ParsedHeading`: a heading line and the result of 4.1. */
interface ParsedHeading {
  lineNo: number;
  level: number;
  /** Content without the surrounding blanks ('' for an empty heading line). */
  content: string;
  label: string | null;
  lineType: string | null;
  shape: string | null;
  text: string;
  color: string | null;
}

const colorPattern = /:#([0-9A-Fa-f]{6}|[0-9A-Fa-f]{3})$/;
const badColorPattern = new RegExp(`:#[^${pyWhitespace}]*$`);
const nameSemicolonPattern = /^([^ \t;]*);/;
const headingPattern = /^(#+)(?:[ \t]+([^\n]*))?$/;
const headingTypoPattern = new RegExp(`^#+[^${pyWhitespace}]`);

/** `parseContent`: splits the content into its attributes (4.1). */
function parseContent(heading: ParsedHeading, warnFn: (message: string) => void): void {
  let rest = heading.content;
  const colorMatch = colorPattern.exec(rest);
  if (colorMatch) {
    heading.color = '#' + colorMatch[1];
    rest = rest.slice(0, colorMatch.index);
  } else if (badColorPattern.test(rest)) {
    warnFn("color specification after ':#' is not 3 or 6 hex digits; treated as part of the text");
  }
  let labelTaken = false;
  for (;;) {
    if (rest.startsWith('|')) {
      if (labelTaken) {
        warnFn('label specified twice; the rest is treated as text');
        break;
      }
      const closeIndex = rest.indexOf('|', 1);
      if (closeIndex < 0) {
        warnFn("label has no closing '|'; treated as text");
        break;
      }
      const labelText = pyStrip(rest.slice(1, closeIndex));
      labelTaken = true;
      if (labelText === '') warnFn("empty label '||'; treated as no label");
      else heading.label = labelText;
      rest = stripLeft(rest.slice(closeIndex + 1));
      continue;
    }
    const match = nameSemicolonPattern.exec(rest);
    if (match) {
      const name = match[1];
      if (lineNameMap.has(name)) {
        if (heading.lineType !== null) {
          warnFn(`line type specified twice ('${name};'); the rest is treated as text`);
          break;
        }
        heading.lineType = lineNameMap.get(name)!;
      } else if (shapeNameMap.has(name)) {
        if (heading.shape !== null) {
          warnFn(`shape specified twice ('${name};'); the rest is treated as text`);
          break;
        }
        heading.shape = shapeNameMap.get(name)!;
      } else {
        warnFn(`unknown line type or shape name '${name};' (possible typo); treated as text`);
        break;
      }
      rest = stripLeft(rest.slice(match[0].length));
      continue;
    }
    break;
  }
  heading.text = pyStrip(rest);
}

/** `line.strip(' \t\v\f') == ''`. */
const isBlankLine = (line: string): boolean => /^[ \t\v\f]*$/.test(line);

/**
 * `scanBodyLines`: the heading lines of a block body.
 * warnModifiers: report the warnings of 4.1 (a type other than genogram is generated).
 * warnEmpty: report empty heading lines (a type other than the table types is generated).
 */
function scanBodyLines(
  bodyLines: readonly string[], firstLineNo: number, messenger: Messenger, warnModifiers: boolean, warnEmpty: boolean,
): ParsedHeading[] {
  const headings: ParsedHeading[] = [];
  bodyLines.forEach((line, offset) => {
    const lineNo = firstLineNo + offset;
    if (isBlankLine(line)) return;
    const match = headingPattern.exec(line);
    if (!match) {
      if (headingTypoPattern.test(line)) {
        messenger.warn("'#' is not followed by a space (possible heading typo); line ignored", lineNo);
      } else {
        messenger.warn('not a heading line; ignored', lineNo);
      }
      return;
    }
    const content = stripBlank(match[2] ?? '');
    const heading: ParsedHeading = {
      lineNo, level: match[1].length, content, label: null, lineType: null, shape: null, text: '', color: null,
    };
    const warnFn = (message: string): void => {
      if (warnModifiers) messenger.warn(message, lineNo);
    };
    if (content === '') {
      if (warnEmpty) {
        messenger.warn('empty heading line: ignored except in table types (treated as an empty cell there)', lineNo);
      }
    } else {
      parseContent(heading, warnFn);
      if (heading.text === '' && warnEmpty) {
        messenger.warn('heading text is empty after parsing: ignored except in table types (treated as an empty cell there)', lineNo);
      }
    }
    headings.push(heading);
  });
  return headings;
}

const newNode = (heading: ParsedHeading, attributes: Partial<TreeNode> & { text: string }): TreeNode => ({
  lineNo: heading.lineNo,
  label: null,
  lineType: null,
  shape: null,
  color: null,
  level: 0,
  children: [],
  parent: null,
  nodeId: '',
  ...attributes,
});

type TreeEntry = [heading: ParsedHeading, node: TreeNode];

/** `buildTree` (4.2). */
function buildTree(entries: readonly TreeEntry[], messenger: Messenger): TreeNode[] {
  const roots: TreeNode[] = [];
  const stack: TreeNode[] = [];
  let previousLevel = 0;
  for (const [heading, node] of entries) {
    let level = heading.level;
    if (level > previousLevel + 1) {
      messenger.warn(`heading level skip (level ${level} after level ${previousLevel}); treated as a child of the previous heading`, heading.lineNo);
      level = previousLevel + 1;
    }
    node.level = level;
    stack.length = Math.min(stack.length, level - 1);
    if (level === 1) {
      roots.push(node);
    } else {
      const parent = stack[level - 2];
      node.parent = parent;
      parent.children.push(node);
    }
    stack.push(node);
    previousLevel = level;
  }
  return roots;
}

/** `assignNodeIds` (5.1). */
function assignNodeIds(roots: readonly TreeNode[]): void {
  const assignChildIds = (node: TreeNode): void => {
    node.children.forEach((child, index) => {
      child.nodeId = `${node.nodeId}_${index + 1}`;
      assignChildIds(child);
    });
  };
  roots.forEach((root, index) => {
    root.nodeId = `N${index + 1}`;
    assignChildIds(root);
  });
}

/** `iterDepthFirst`. */
function iterDepthFirst(roots: readonly TreeNode[]): TreeNode[] {
  const result: TreeNode[] = [];
  const visit = (node: TreeNode): void => {
    result.push(node);
    node.children.forEach(visit);
  };
  roots.forEach(visit);
  return result;
}

/** `iterBreadthFirst` (level order). */
function iterBreadthFirst(roots: readonly TreeNode[]): TreeNode[] {
  const result: TreeNode[] = [];
  let current = [...roots];
  while (current.length) {
    const nextLevel: TreeNode[] = [];
    for (const node of current) {
      result.push(node);
      nextLevel.push(...node.children);
    }
    current = nextLevel;
  }
  return result;
}

const maxDepth = (roots: readonly TreeNode[]): number =>
  iterDepthFirst(roots).reduce((max, node) => Math.max(max, node.level), 0);

/** `Trees`: the three trees built from one block (built on first use). */
class Trees {
  private readonly normalEntries: TreeEntry[] = [];
  private readonly tableEntries: TreeEntry[] = [];
  private readonly genogramEntries: TreeEntry[] = [];
  private normalRoots: TreeNode[] | null = null;
  private tableRoots: TreeNode[] | null = null;
  private genogramRoots: TreeNode[] | null = null;

  constructor(headings: readonly ParsedHeading[], private readonly messenger: Messenger) {
    for (const heading of headings) {
      if (heading.content !== '' && heading.text !== '') {
        this.normalEntries.push([heading, newNode(heading, {
          label: heading.label, lineType: heading.lineType, shape: heading.shape, text: heading.text, color: heading.color,
        })]);
      }
      this.tableEntries.push([heading, newNode(heading, { text: heading.content !== '' ? heading.text : '' })]);
      if (heading.content !== '') this.genogramEntries.push([heading, newNode(heading, { text: heading.content })]);
    }
  }

  normal(): TreeNode[] {
    if (this.normalRoots === null) {
      this.normalRoots = buildTree(this.normalEntries, this.messenger);
      assignNodeIds(this.normalRoots);
    }
    return this.normalRoots;
  }

  table(): TreeNode[] {
    if (this.tableRoots === null) {
      this.tableRoots = buildTree(this.tableEntries, this.messenger);
      assignNodeIds(this.tableRoots);
    }
    return this.tableRoots;
  }

  genogram(): TreeNode[] {
    if (this.genogramRoots === null) this.genogramRoots = buildTree(this.genogramEntries, this.messenger);
    return this.genogramRoots;
  }
}

// ---------------------------------------------------------------------------
// Generation context
// ---------------------------------------------------------------------------

/** `Context`: what a diagram generator needs. */
class Context {
  constructor(
    readonly trees: Trees,
    readonly options: BlockOptions,
    readonly messenger: Messenger,
    readonly fenceLineNo: number,
    readonly explicit: boolean,
  ) {}

  warn(message: string, dedupeKey: unknown = null): void {
    this.messenger.warn(message, this.fenceLineNo, dedupeKey);
  }
}

function requireOneRoot(roots: readonly TreeNode[], typeId: string): void {
  if (roots.length !== 1) {
    throw new ConditionError(`${typeId} requires exactly one root (level-1 heading), found ${roots.length}`);
  }
}

// ---------------------------------------------------------------------------
// hier-mind / hier-mindlabel (6.1, 6.2)
// ---------------------------------------------------------------------------

const hasAnyLabel = (roots: readonly TreeNode[]): boolean => iterDepthFirst(roots).some(node => node.label);

function generateMindmap(ctx: Context, typeId: string, withLabels: boolean): string[] {
  const roots = ctx.trees.normal();
  requireOneRoot(roots, typeId);
  const options = ctx.options;
  const nodes = iterDepthFirst(roots);
  if (nodes.some(node => node.shape && node.shape !== 'borderless' && node.shape !== 'rounded')) {
    ctx.warn(`${typeId}: PlantUML mindmap cannot express node shapes; shape names other than borderless/rounded are ignored`);
  }
  if (nodes.some(node => node.lineType)) {
    ctx.warn(`${typeId}: PlantUML mindmap cannot change the line type per node; line type names are ignored`);
  }
  let direction = options.direction;
  if (direction === 'BT') {
    ctx.warn(`${typeId}: direction BT is not supported by PlantUML mindmap; treated as TB`);
    direction = 'TB';
  }
  let lineStyle = options.line;
  if (!['solid', 'dotted', 'thick'].includes(lineStyle)) {
    ctx.warn(`${typeId}: PlantUML mindmap cannot draw arrows; --line ${lineStyle} is treated as ${arrowStrip[lineStyle]}`);
    lineStyle = arrowStrip[lineStyle];
  }
  if (withLabels && roots[0].label) ctx.warn(`${typeId}: label on the root is ignored`);

  let padding: number;
  let margin: number;
  if (options.layout === 'tight') [padding, margin] = [3, 2];
  else if (options.layout === 'normal') [padding, margin] = [3, 5];
  else [padding, margin] = [5, 10];

  const out = ['@startmindmap', '<style>', 'mindmapDiagram {', '  node {',
    '    RoundCorner 0', `    Padding ${padding}`, `    Margin ${margin}`, '  }'];
  for (const node of nodes) {
    const rounded = node.shape === 'rounded';
    if (rounded || node.color) {
      out.push(`  .${node.nodeId}Node {`);
      if (rounded) out.push('    RoundCorner 8');
      if (node.color) out.push(`    BackgroundColor ${node.color}`);
      out.push('  }');
    }
  }
  if (lineStyle === 'dotted') out.push('  arrow {', '    LineStyle 2-2', '  }');
  else if (lineStyle === 'thick') out.push('  arrow {', '    LineThickness 4', '  }');
  out.push('}', '</style>');
  let vertical: boolean;
  if (direction === 'TB' || direction === 'TD') {
    out.push('top to bottom direction');
    vertical = true;
  } else if (direction === 'LR') {
    out.push('left to right direction');
    vertical = false;
  } else {
    out.push('right to left direction');
    vertical = false;
  }
  let altLabel: string;
  if (lineStyle === 'dotted') altLabel = vertical ? ':' : '…';
  else altLabel = vertical ? '|' : '-';

  const bodyLine = (node: TreeNode, depth: number): string => {
    const stars = '*'.repeat(depth) + (node.shape === 'borderless' ? '_' : '');
    let line = stars + ' ' + node.text;
    if (node.shape === 'rounded' || node.color) line += ` <<${node.nodeId}Node>>`;
    return line;
  };
  const emit = (node: TreeNode, depth: number): void => {
    out.push(bodyLine(node, depth));
    const labelled = withLabels && node.children.some(child => child.label);
    for (const child of node.children) {
      if (labelled) {
        out.push('*'.repeat(depth + 1) + '_ ' + (child.label || altLabel));
        emit(child, depth + 2);
      } else {
        emit(child, depth + 1);
      }
    }
  };
  emit(roots[0], 1);
  out.push('@endmindmap');
  return out;
}

// ---------------------------------------------------------------------------
// hier-flow (6.3)
// ---------------------------------------------------------------------------

/** 5.3.1: flowchart types and struct-flow cannot draw reverse / bidirectional arrows. */
function warnReverseArrows(ctx: Context, typeId: string, nodes: readonly TreeNode[]): void {
  const used = reverseOrBidirectional.has(ctx.options.line)
    || nodes.some(node => node.lineType !== null && reverseOrBidirectional.has(node.lineType));
  if (used) ctx.warn(`${typeId}: this diagram type cannot express reverse or bidirectional arrows; arrows are removed`);
}

const effectiveFlowLine = (lineStyle: string): string =>
  (reverseOrBidirectional.has(lineStyle) ? arrowStrip[lineStyle] : lineStyle);

function generateHierFlow(ctx: Context): string[] {
  const roots = ctx.trees.normal();
  requireOneRoot(roots, 'hier-flow');
  const options = ctx.options;
  const nodes = iterDepthFirst(roots);
  warnReverseArrows(ctx, 'hier-flow', nodes.filter(node => node.level > 1));
  let padding = 8;
  let nodeSpacing = 30;
  let rankSpacing = 30;
  const horizontal = options.direction === 'LR' || options.direction === 'RL';
  const layout = options.layout;
  if (layout === 'tight') {
    nodeSpacing = rankSpacing = 15;
  } else if (layout === 'spacyXY') {
    nodeSpacing = rankSpacing = 50;
  } else if (layout === 'spacyX') {
    if (horizontal) rankSpacing = 50;
    else nodeSpacing = 50;
  } else if (layout === 'spacyY') {
    if (horizontal) nodeSpacing = 50;
    else rankSpacing = 50;
  } else if (layout === 'spacyPadding') {
    padding = 16;
  }
  const out = ['---', 'config:', '  flowchart:', `    padding: ${padding}`,
    `    nodeSpacing: ${nodeSpacing}`, `    rankSpacing: ${rankSpacing}`,
    '    diagramPadding: 5', '---'];
  if (options.curve !== 'default') out.push('%%{init:{"flowchart":{"curve":"' + options.curve + '"}}}%%');
  const reverse = options.arrowDirection === 'reverse';
  const direction = reverse ? flowDirectionReversed[options.direction] : options.direction;
  out.push('flowchart ' + direction);
  const defined = new Set<string>();
  const ref = (node: TreeNode): string => {
    if (defined.has(node.nodeId)) return node.nodeId;
    defined.add(node.nodeId);
    return shapeDef(node.nodeId, node.shape, node.text);
  };
  const root = roots[0];
  if (!root.children.length) out.push(ref(root));
  for (const parent of iterBreadthFirst(roots)) {
    for (const child of parent.children) {
      const lineStyle = effectiveFlowLine(child.lineType || options.line);
      const operator = flowOperators[lineStyle];
      const labelPart = child.label ? `|"${quoteText(child.label)}"|` : '';
      let left: string;
      let right: string;
      if (reverse) {
        left = ref(child);
        right = ref(parent);
      } else {
        left = ref(parent);
        right = ref(child);
      }
      if (labelPart) out.push(`${left} ${operator} ${labelPart}${right}`);
      else out.push(`${left} ${operator} ${right}`);
    }
  }
  const styles = styleLinesForNodes(nodes);
  if (styles.length) out.push('', ...styles);
  return out;
}

// ---------------------------------------------------------------------------
// hier-block (6.4, 10.1–10.4)
// ---------------------------------------------------------------------------

/** `tightLevelCoordinates`: the level coordinates t(L) and T of the tight layout (10.1). */
function tightLevelCoordinates(roots: readonly TreeNode[], depth: number): [Map<number, number>, number] {
  const nodes = iterDepthFirst(roots);
  const coordinate = new Map<number, number>([[1, 1]]);
  for (let level = 1; level < depth; level++) {
    const gap = nodes.some(node => node.level === level + 1 && node.label) ? 1 : 0;
    coordinate.set(level + 1, coordinate.get(level)! + 1 + gap);
  }
  return [coordinate, coordinate.get(depth)!];
}

const gridKey = (row: number, col: number): string => `${row},${col}`;

function generateHierBlock(ctx: Context): string[] {
  const roots = ctx.trees.normal();
  requireOneRoot(roots, 'hier-block');
  const options = ctx.options;
  const nodes = iterDepthFirst(roots);
  const depth = maxDepth(roots);
  // 10.2 positions
  const positions = new Map<string, number>();
  let leafCounter = 0;
  const assign = (node: TreeNode): void => {
    if (!node.children.length) {
      leafCounter += 1;
      positions.set(node.nodeId, leafCounter);
      return;
    }
    node.children.forEach(assign);
    const childPositions = node.children.map(child => positions.get(child.nodeId)!);
    positions.set(node.nodeId, Math.floor((Math.min(...childPositions) + Math.max(...childPositions)) / 2));
  };
  assign(roots[0]);
  const kMax = leafCounter;
  const layout = options.layout;
  const spacyX = layout === 'spacyX' || layout === 'spacyXY';
  const spacyY = layout === 'spacyY' || layout === 'spacyXY';
  const tight = layout === 'tight';
  const [tightCoordinate, tightTotal] = tightLevelCoordinates(roots, depth);
  const direction = options.direction === 'TD' ? 'TB' : options.direction;
  const cellMap = new Map<string, TreeNode>();
  let width: number;
  let rowCount: number;
  if (direction === 'TB' || direction === 'BT') {
    width = spacyX ? 2 * kMax - 1 : kMax;
    if (tight) rowCount = tightTotal;
    else if (spacyY) rowCount = 3 * depth - 2;
    else rowCount = 2 * depth - 1;
    for (const node of nodes) {
      const position = positions.get(node.nodeId)!;
      const col = spacyX ? 2 * position - 1 : position;
      let row: number;
      if (tight) row = tightCoordinate.get(node.level)!;
      else if (spacyY) row = 3 * node.level - 2;
      else row = 2 * node.level - 1;
      if (direction === 'BT') row = rowCount + 1 - row;
      cellMap.set(gridKey(row, col), node);
    }
  } else {
    if (tight) width = tightTotal;
    else if (spacyX) width = 3 * depth - 2;
    else width = 2 * depth - 1;
    rowCount = spacyY ? 2 * kMax - 1 : kMax;
    for (const node of nodes) {
      let col: number;
      if (tight) col = tightCoordinate.get(node.level)!;
      else if (spacyX) col = 3 * node.level - 2;
      else col = 2 * node.level - 1;
      if (direction === 'RL') col = width + 1 - col;
      const position = positions.get(node.nodeId)!;
      const row = spacyY ? 2 * position - 1 : position;
      cellMap.set(gridKey(row, col), node);
    }
  }
  const out: string[] = [];
  if (layout === 'spacyPadding') out.push(...blockFrontmatter);
  out.push('block', `columns ${width}`);
  for (let row = 1; row <= rowCount; row++) {
    const cells: Array<string | null> = [];
    for (let col = 1; col <= width; col++) {
      const node = cellMap.get(gridKey(row, col));
      cells.push(node ? shapeDef(node.nodeId, node.shape, node.text) : null);
    }
    out.push(renderRow(cells));
  }
  const reverse = options.arrowDirection === 'reverse';
  const edges: string[] = [];
  for (const parent of iterBreadthFirst(roots)) {
    for (const child of parent.children) {
      edges.push(blockEdge(parent.nodeId, child.nodeId, child.lineType || options.line, child.label, reverse));
    }
  }
  if (edges.length) out.push('', ...edges);
  const styles = styleLinesForNodes(nodes);
  if (styles.length) out.push('', ...styles);
  return out;
}

// ---------------------------------------------------------------------------
// struct-flow (10.5–10.7)
// ---------------------------------------------------------------------------

function generateStructFlow(ctx: Context): string[] {
  const roots = ctx.trees.normal();
  if (!roots.length) throw new ConditionError('struct-flow requires at least one root');
  const options = ctx.options;
  const nodes = iterDepthFirst(roots);
  warnReverseArrows(ctx, 'struct-flow', roots.length === 1 ? nodes.slice(1) : nodes.filter(node => !(node.level === 1 && node === roots[0])));
  const depth = maxDepth(roots);
  const layout = options.layout;
  const [tightCoordinate, tightTotal] = tightLevelCoordinates(roots, depth);
  let width: number;
  if (layout === 'tight') width = tightTotal;
  else if (layout === 'spacyX' || layout === 'spacyXY') width = 3 * depth - 2;
  else width = 2 * depth - 1;
  const spacyY = layout === 'spacyY' || layout === 'spacyXY';
  const columnOf = (level: number): number => {
    if (layout === 'tight') return tightCoordinate.get(level)!;
    if (layout === 'spacyX' || layout === 'spacyXY') return 3 * level - 2;
    return 2 * level - 1;
  };

  const groups: Array<Array<Map<number, TreeNode>>> = [];
  for (const root of roots) {
    const rows: Array<Map<number, TreeNode>> = [];
    const place = (node: TreeNode, startNewRow: boolean): void => {
      if (startNewRow) rows.push(new Map());
      rows[rows.length - 1].set(columnOf(node.level), node);
      node.children.forEach((child, index) => place(child, index !== 0));
    };
    place(root, true);
    groups.push(rows);
  }
  const out: string[] = [];
  if (layout === 'spacyPadding') out.push(...blockFrontmatter);
  out.push('block', `columns ${width}`);
  const blankRow = renderRow(new Array<null>(width).fill(null));
  groups.forEach((rows, groupIndex) => {
    if (groupIndex > 0) {
      out.push('');
      if (spacyY) out.push(blankRow);
    }
    rows.forEach((rowCells, rowIndex) => {
      if (rowIndex > 0 && spacyY) out.push(blankRow);
      const cells: Array<string | null> = [];
      for (let col = 1; col <= width; col++) {
        const node = rowCells.get(col);
        cells.push(node ? shapeDef(node.nodeId, node.shape, node.text) : null);
      }
      out.push(renderRow(cells));
    });
  });

  const lineOf = (node: TreeNode): string => effectiveFlowLine(node.lineType || options.line);
  const subtreeEdges = (node: TreeNode, edges: string[]): void => {
    node.children.forEach((child, index) => {
      if (child.label) edges.push(blockEdge(node.nodeId, child.nodeId, lineOf(child), child.label, false));
      else if (index === 0) edges.push(blockEdge(node.nodeId, child.nodeId, lineOf(child), null, false));
      else edges.push(blockEdge(node.children[index - 1].nodeId, child.nodeId, lineOf(child), null, false));
      subtreeEdges(child, edges);
    });
  };
  // The segments of the roots are separated by empty lines; a segment without lines is left out.
  const segments: string[][] = [];
  roots.forEach((root, index) => {
    const segment: string[] = [];
    if (index > 0) segment.push(blockEdge(roots[index - 1].nodeId, root.nodeId, lineOf(root), null, false));
    subtreeEdges(root, segment);
    if (segment.length) segments.push(segment);
  });
  for (const segment of segments) out.push('', ...segment);
  const styles = styleLinesForNodes(nodes);
  if (styles.length) out.push('', ...styles);
  return out;
}

// ---------------------------------------------------------------------------
// fishBone (7)
// ---------------------------------------------------------------------------

function generateFishBone(ctx: Context): string[] {
  const roots = ctx.trees.normal();
  requireOneRoot(roots, 'fishBone');
  const out = ['ishikawa-beta'];
  for (const node of iterDepthFirst(roots)) out.push('  '.repeat(node.level) + node.text);
  return out;
}

// ---------------------------------------------------------------------------
// pie (8.1)
// ---------------------------------------------------------------------------

const numberPattern = /^[0-9]+(\.[0-9]+)?$/;

/** Splits at the last ':' and returns [name, number] when the right side is a number. */
function splitNameNumber(text: string): [string, string] | null {
  const index = text.lastIndexOf(':');
  if (index < 0) return null;
  const name = pyStrip(text.slice(0, index));
  const number = pyStrip(text.slice(index + 1));
  if (!numberPattern.test(number)) return null;
  return [name, number];
}

function generatePie(ctx: Context): string[] {
  const roots = ctx.trees.normal();
  requireOneRoot(roots, 'pie');
  const root = roots[0];
  if (!root.children.length) throw new ConditionError('pie requires at least one level-2 heading');
  if (maxDepth(roots) >= 3) throw new ConditionError('pie does not allow level 3 or deeper');
  const slices: Array<[string, string, string | null]> = [];
  for (const child of root.children) {
    const parsed = splitNameNumber(child.text);
    if (parsed === null || parsed[0] === '') {
      throw new ConditionError(`pie requires every level-2 heading to be 'name:number' (line ${child.lineNo})`);
    }
    slices.push([parsed[0], parsed[1], child.color]);
  }
  if (slices.length >= 13) ctx.warn('pie: 13 or more slices; colors are assigned up to the 12th slice');
  const items: string[] = [];
  slices.forEach(([, , color], index) => {
    if (color && index + 1 <= 12) items.push(`"pie${index + 1}":"${color}"`);
  });
  items.push('"pieOpacity":1');
  const out = ['%%{init: {"theme":"base","themeVariables":{'];
  items.forEach((item, index) => out.push('  ' + item + (index < items.length - 1 ? ',' : '')));
  out.push('}}}%%', 'pie showData', 'title ' + root.text);
  for (const [name, number] of slices) out.push(`"${quoteText(name)}" : ${number}`);
  return out;
}

// ---------------------------------------------------------------------------
// venn (8.2)
// ---------------------------------------------------------------------------

function generateVenn(ctx: Context): string[] {
  const roots = ctx.trees.normal();
  const nodes = iterDepthFirst(roots);
  if (maxDepth(roots) > 3) throw new ConditionError('venn allows at most 3 levels');
  const levelOne = nodes.filter(node => node.level === 1);
  const levelTwo = nodes.filter(node => node.level === 2);
  const levelThree = nodes.filter(node => node.level === 3);
  if (levelOne.length < 1 || levelOne.length > 3) {
    throw new ConditionError(`venn requires 1 to 3 level-1 headings, found ${levelOne.length}`);
  }
  if (levelTwo.length > 3) throw new ConditionError(`venn allows at most 3 level-2 headings, found ${levelTwo.length}`);
  if (levelThree.length > 1) throw new ConditionError(`venn allows at most 1 level-3 heading, found ${levelThree.length}`);
  const pairSets = [['N1', 'N2'], ['N1', 'N3'], ['N2', 'N3']];
  const seenSets = new Set<string>();
  let setCount = 0;
  let pairCount = 0;
  const body: string[] = [];
  const styles: string[] = [];
  for (const node of nodes) {
    const parsed = splitNameNumber(node.text);
    const [name, number] = parsed === null ? [pyStrip(node.text), null] : parsed;
    if (name === '') throw new ConditionError(`venn requires a non-empty name (line ${node.lineNo})`);
    const suffix = number !== null ? ':' + number : '';
    let region: string;
    if (node.level === 1) {
      setCount += 1;
      const setId = `N${setCount}`;
      seenSets.add(setId);
      body.push(`  set ${setId}["${quoteText(name)}"]${suffix}`);
      region = setId;
    } else {
      let required: string[];
      if (node.level === 2) {
        required = pairSets[pairCount];
        pairCount += 1;
      } else {
        required = ['N1', 'N2', 'N3'];
      }
      const missing = required.filter(setId => !seenSets.has(setId));
      if (missing.length) {
        throw new ConditionError(`venn: region ${required.join(',')} (line ${node.lineNo}) requires set(s) ${missing.join(',')} to appear before it`);
      }
      region = required.join(',');
      body.push(`  union ${region}["${quoteText(name)}"]${suffix}`);
    }
    if (node.color) styles.push(`  style ${region} fill:${node.color}`);
  }
  const out = ['venn-beta', ...body];
  if (styles.length) out.push('', ...styles);
  return out;
}

// ---------------------------------------------------------------------------
// table types (8.3)
// ---------------------------------------------------------------------------

function generateTable(ctx: Context, typeId: string): string[] {
  const roots = ctx.trees.table();
  if (!roots.length) throw new ConditionError(`${typeId} requires at least one root`);
  if (maxDepth(roots) > 2) throw new ConditionError(`${typeId} does not allow level 3 or deeper`);
  const boldColumn = typeId.length > 5 && /[0-9]/.test(typeId[5]) ? Number(typeId[5]) : 0;
  const centering = typeId.endsWith('c');
  const rows = roots.map(root => [root.text, ...root.children.map(child => child.text)]
    .map(cell => (cell.replace(/[ \t]/g, '') === '' ? fullWidthSpace : cell)));
  const columnWidths = new Map<number, number>();
  for (const cells of rows) {
    cells.forEach((cell, index) => columnWidths.set(index, Math.max(columnWidths.get(index) ?? 0, displayWidth(cell))));
  }
  const out = ['@startsalt', '{#'];
  rows.forEach((cells, rowIndex) => {
    const parts = cells.map((cell, colIndex) => {
      let text = cell;
      if (boldColumn && (rowIndex === 0 || colIndex === boldColumn - 1)) text = '<b>' + text + '</b>';
      if (centering) {
        const pad = columnWidths.get(colIndex)! - displayWidth(cell);
        const count = Math.floor(pad / 2);
        const leftCount = Math.floor(count / 2);
        const rightCount = count - leftCount;
        const isLast = colIndex === cells.length - 1;
        text = fullWidthSpace.repeat(leftCount) + text + (isLast ? '' : fullWidthSpace.repeat(rightCount));
      }
      return text;
    });
    out.push('| ' + parts.join(' | '));
  });
  out.push('}', '@endsalt');
  return out;
}

// ---------------------------------------------------------------------------
// quadrant (9)
// ---------------------------------------------------------------------------

function formatHundredths(value: number): string {
  const text = `${Math.floor(value / 100)}.${twoDigits(value % 100)}`;
  return text.endsWith('0') ? text.slice(0, -1) : text;
}

function generateQuadrant(ctx: Context): string[] {
  const roots = ctx.trees.normal();
  if (roots.length !== 2) throw new ConditionError(`quadrant requires exactly two roots, found ${roots.length}`);
  for (const root of roots) {
    if (root.children.length !== 2) {
      throw new ConditionError(`quadrant requires exactly two level-2 headings under each root (line ${root.lineNo})`);
    }
    for (const child of root.children) {
      if (child.children.length < 1 || child.children.length > 9) {
        throw new ConditionError(`quadrant requires 1 to 9 level-3 headings under each level-2 heading (line ${child.lineNo})`);
      }
    }
  }
  if (maxDepth(roots) > 3) throw new ConditionError('quadrant does not allow level 4 or deeper');
  const quadrantOf = [[3, 2], [4, 1]];
  const secondLevel = new Map<number, TreeNode>();
  roots.forEach((root, rootIndex) => {
    root.children.forEach((child, childIndex) => secondLevel.set(quadrantOf[rootIndex][childIndex], child));
  });
  const out: string[] = [];
  if ([...secondLevel.values()].some(node => node.color)) {
    out.push('---', 'config:', '  themeVariables:');
    for (let number = 1; number <= 4; number++) {
      const color = secondLevel.get(number)!.color;
      if (color) out.push(`    quadrant${number}Fill: "${color}"`);
    }
    out.push('---');
  }
  out.push('quadrantChart');
  out.push(`  x-axis "${quoteText(roots[0].text)}" --> "${quoteText(roots[1].text)}"`);
  out.push(`  y-axis "${quoteText(roots[0].children[0].text)}" --> "${quoteText(roots[0].children[1].text)}"`);
  for (let number = 1; number <= 4; number++) {
    out.push(`  quadrant-${number} "${quoteText(secondLevel.get(number)!.children[0].text)}"`);
  }
  roots.forEach((root, rootIndex) => {
    const x = rootIndex === 0 ? 25 : 75;
    root.children.forEach((child, childIndex) => {
      const base = childIndex === 0 ? 40 : 90;
      child.children.slice(1).forEach((point, offset) => {
        const y = base - 5 * offset;
        out.push(`  "${quoteText(point.text)}": [${formatHundredths(x)}, ${formatHundredths(y)}] radius:0`);
      });
    });
  });
  return out;
}

// ---------------------------------------------------------------------------
// star (10.8–10.10)
// ---------------------------------------------------------------------------

type StarCell = [col: number, row: number];

function spreadValue(value: number, valueSet: ReadonlySet<number>): number {
  if (value > 0) return value + [...valueSet].filter(q => q > 0 && q <= value).length;
  if (value < 0) return value - [...valueSet].filter(q => q >= value && q < 0).length;
  return value;
}

/** `computeStarCells`: the cells (c, r) of the surrounding blocks (10.9.1). */
function computeStarCells(count: number, degree: number, labelled: readonly boolean[], layout: string): StarCell[] {
  let cells: StarCell[] | null = null;
  for (let scale = 1; scale <= gridMaxScale; scale++) {
    const candidate: StarCell[] = [];
    for (let index = 0; index < count; index++) {
      const theta = (degree + 360 * index / count) * (Math.PI / 180);
      const col = roundHalfAway(Math.sin(theta) * gridScaleX * scale);
      const row = roundHalfAway(-Math.cos(theta) * gridScaleY * scale);
      candidate.push([col, row]);
    }
    const unique = new Set(candidate.map(([col, row]) => gridKey(row, col)));
    if (unique.size === count && !unique.has(gridKey(0, 0))) {
      cells = candidate;
      break;
    }
  }
  if (cells === null) throw new ConditionError('star: no placement found within GRID_MAX_SCALE');
  // Step 2: compaction
  const rowValues = [...new Set([0, ...cells.map(([, row]) => row)])].sort((a, b) => a - b);
  const colValues = [...new Set([0, ...cells.map(([col]) => col)])].sort((a, b) => a - b);
  const rowZero = rowValues.indexOf(0);
  const colZero = colValues.indexOf(0);
  cells = cells.map(([col, row]): StarCell => [colValues.indexOf(col) - colZero, rowValues.indexOf(row) - rowZero]);
  // Step 3: room for line labels
  let kUp = 0;
  let kDown = 0;
  let gapLeft = 0;
  let gapRight = 0;
  cells.forEach(([col, row], index) => {
    if (!labelled[index]) return;
    if (row === 0) {
      if (col < 0) gapLeft = 1;
      else if (col > 0) gapRight = 1;
      return;
    }
    if (Math.abs(row) >= Math.abs(col)) {
      if (row < 0) kUp = kUp === 0 ? Math.abs(row) : Math.min(kUp, Math.abs(row));
      else kDown = kDown === 0 ? row : Math.min(kDown, row);
    }
  });
  cells = cells.map(([col, row]): StarCell => {
    if (row < 0 && kUp >= 1 && row <= -kUp) row -= 1;
    else if (row > 0 && kDown >= 1 && row >= kDown) row += 1;
    else if (row === 0) {
      if (col < 0) col -= gapLeft;
      else if (col > 0) col += gapRight;
    }
    return [col, row];
  });
  // Step 4: room between the blocks
  if (layout === 'spacyX' || layout === 'spacyXY') {
    const colSet = new Set([0, ...cells.map(([col]) => col)]);
    cells = cells.map(([col, row]): StarCell => [spreadValue(col, colSet), row]);
  }
  if (layout === 'spacyY' || layout === 'spacyXY') {
    const rowSet = new Set([0, ...cells.map(([, row]) => row)]);
    cells = cells.map(([col, row]): StarCell => [col, spreadValue(row, rowSet)]);
  }
  return cells;
}

function generateStar(ctx: Context): string[] {
  const roots = ctx.trees.normal();
  requireOneRoot(roots, 'star');
  const root = roots[0];
  if (!root.children.length) throw new ConditionError('star requires at least one level-2 heading');
  if (maxDepth(roots) >= 3) throw new ConditionError('star does not allow level 3 or deeper');
  const options = ctx.options;
  const children = root.children;
  const cells = computeStarCells(children.length, options.degree, children.map(child => Boolean(child.label)), options.layout);
  const allCells: StarCell[] = [[0, 0], ...cells];
  const allNodes = [root, ...children];
  const minCol = Math.min(...allCells.map(([col]) => col));
  const maxCol = Math.max(...allCells.map(([col]) => col));
  const minRow = Math.min(...allCells.map(([, row]) => row));
  const maxRow = Math.max(...allCells.map(([, row]) => row));
  const width = maxCol - minCol + 1;
  const cellMap = new Map<string, TreeNode>();
  allCells.forEach(([col, row], index) => cellMap.set(gridKey(row, col), allNodes[index]));
  const out: string[] = [];
  if (options.layout === 'spacyPadding') out.push(...blockFrontmatter);
  out.push('block', `columns ${width}`);
  for (let row = minRow; row <= maxRow; row++) {
    const rowCells: Array<string | null> = [];
    for (let col = minCol; col <= maxCol; col++) {
      const node = cellMap.get(gridKey(row, col));
      rowCells.push(node ? shapeDef(node.nodeId, node.shape, node.text) : null);
    }
    out.push(renderRow(rowCells));
  }
  out.push('');
  const reverse = options.arrowDirection === 'reverse';
  for (const child of children) {
    out.push(blockEdge(root.nodeId, child.nodeId, child.lineType || options.line, child.label, reverse));
  }
  const styles = styleLinesForNodes(allNodes);
  if (styles.length) out.push('', ...styles);
  return out;
}

// ---------------------------------------------------------------------------
// genogram (10.11)
// ---------------------------------------------------------------------------

const genoSex = new Map<string, string>([['m', 'm'], ['f', 'f'], ['q', 'q'], ['ｍ', 'm'], ['ｆ', 'f'], ['ｑ', 'q']]);
/** Node shape per sex identifier (none: only `borderless;`). */
const genoShape = (sex: string | null): string => (sex === 'f' ? 'circle' : sex === 'q' ? 'trap-b' : 'rect');
const genoPrefixes: ReadonlyArray<readonly [string, 'borderless' | 'dotted']> = [
  ['無枠;', 'borderless'], ['borderless;', 'borderless'], ['点線;', 'dotted'], ['dotted;', 'dotted'],
];
const genoSuffixes: ReadonlyArray<readonly [string, 'client' | 'black']> = [
  ['本人', 'client'], ['Client', 'client'], ['黒塗り;', 'black'], ['Black-filled;', 'black'],
];
const genoCohabitMarks: ReadonlyArray<readonly [string, string]> = [
  ['(同)', '(同)'], ['（同）', '(同)'], ['(H)', '(H)'], ['（H）', '(H)'],
];
const genoMultiplePattern = /^([IＩMＭ])([0-9０-９]+);/;

/** Multiple-birth mark `I<n>;` / `M<n>;`: kind, n, and n as Python prints it. */
interface GenoMultiple {
  kind: 'I' | 'M';
  count: number;
  countText: string;
}

const sameMultiple = (a: GenoMultiple | null, b: GenoMultiple | null): boolean =>
  (a === null || b === null) ? a === b : a.kind === b.kind && a.countText === b.countText;

/** `GenoOccurrence`: one person string as read (10.11.2). */
interface GenoOccurrence {
  borderless: boolean;
  dotted: boolean;
  sex: string | null;
  multiple: GenoMultiple | null;
  client: boolean;
  black: boolean;
  cohabitant: boolean;
  display: string;
}

const genoMergeKey = (level: number, occurrence: GenoOccurrence): string => JSON.stringify([
  level, occurrence.sex, occurrence.borderless, occurrence.client, occurrence.black, occurrence.cohabitant, occurrence.display,
]);

const genoMergeable = (occurrence: GenoOccurrence): boolean =>
  occurrence.display !== '' && [...occurrence.display].some(ch => !'✕Xx'.includes(ch));

/** `parseGenoPerson`: null when the string has neither a sex identifier nor `borderless;`. */
function parseGenoPerson(text: string): GenoOccurrence | null {
  const occurrence: GenoOccurrence = {
    borderless: false, dotted: false, sex: null, multiple: null, client: false, black: false, cohabitant: false, display: '',
  };
  let rest = stripBlank(text);
  const takeTokens = <K extends string>(tokens: ReadonlyArray<readonly [string, K]>, set: (kind: K) => void): void => {
    let progressed = true;
    while (progressed) {
      progressed = false;
      for (const [token, kind] of tokens) {
        if (rest.startsWith(token)) {
          set(kind);
          rest = rest.slice(token.length);
          progressed = true;
          break;
        }
      }
    }
  };
  takeTokens(genoPrefixes, (kind) => { occurrence[kind] = true; });
  if (rest && genoSex.has(rest[0])) {
    occurrence.sex = genoSex.get(rest[0])!;
    rest = rest.slice(1);
    const match = genoMultiplePattern.exec(rest);
    if (match) {
      const digits = match[2].replace(/[０-９]/g, ch => String(ch.charCodeAt(0) - 0xff10));
      occurrence.multiple = {
        kind: 'IＩ'.includes(match[1]) ? 'I' : 'M',
        count: Number(digits),
        countText: BigInt(digits).toString(),
      };
      rest = rest.slice(match[0].length);
    }
    takeTokens(genoSuffixes, (kind) => { occurrence[kind] = true; });
  } else if (!occurrence.borderless) {
    return null;
  }
  rest = stripBlank(rest);
  for (const [mark, normalized] of genoCohabitMarks) {
    if (rest.endsWith(mark)) {
      occurrence.cohabitant = true;
      const remaining = stripBlank(rest.slice(0, -mark.length));
      rest = remaining ? remaining + ' ' + normalized : normalized;
      break;
    }
  }
  occurrence.display = rest;
  return occurrence;
}

/** `GenoPerson`: a person after merging. */
class GenoPerson {
  readonly sex: string | null;
  readonly borderless: boolean;
  readonly client: boolean;
  readonly black: boolean;
  readonly cohabitant: boolean;
  readonly display: string;
  childFirst = false;
  personId: string | null = null;
  readonly leftList: GenoCouple[] = [];
  readonly rightList: GenoCouple[] = [];
  readonly couples: GenoCouple[] = [];
  group: GenoFamily | null = null;

  constructor(readonly level: number, occurrence: GenoOccurrence, readonly order: number) {
    this.sex = occurrence.sex;
    this.borderless = occurrence.borderless;
    this.client = occurrence.client;
    this.black = occurrence.black;
    this.cohabitant = occurrence.cohabitant;
    this.display = occurrence.display;
  }
}

/** `GenoCouple`: a couple (after merging). */
class GenoCouple {
  readonly frames: GenoFrame[] = [];
  childGroups: GenoFrame[][] = [];
  symbolIndex: number | null = null;
  nearSide: 'left' | 'right' | null = null;
  coupleId: string | null = null;
  readonly blockCols: Array<[number, number]> = [];
  interval: [number, number] = [0, 0];

  constructor(
    readonly left: GenoPerson,
    readonly right: GenoPerson,
    readonly dotted: boolean,
    readonly relationText: string,
    readonly order: number,
  ) {}

  partner(person: GenoPerson): GenoPerson {
    return person === this.left ? this.right : this.left;
  }

  blockId(groupNumber: number): string {
    return 'M' + this.coupleId!.slice(1) + twoDigits(groupNumber);
  }
}

/** `GenoFrame`: a child of a couple. */
class GenoFrame {
  groupNumber = 0;
  indexInGroup = 0;
  parentCouple: GenoCouple | null = null;
  targetCol: number | null = null;

  constructor(
    readonly person: GenoPerson,
    readonly dotted: boolean,
    readonly multiple: GenoMultiple | null,
    readonly isFirst: boolean,
  ) {}
}

/** `GenoFamily`: the persons of one level joined by couples. */
class GenoFamily {
  couples: GenoCouple[] = [];
  central!: GenoPerson;
  sequence: Array<GenoPerson | GenoCouple> = [];
  home: GenoFrame | null = null;
  number = 0;

  constructor(readonly level: number, readonly persons: GenoPerson[]) {}
}

type GenoItem = ['person', GenoPerson] | ['block', GenoCouple, number] | ['merge', GenoFrame];

/** `GenoUnit`: a placement unit (10.11.5). */
class GenoUnit {
  /** row -> [left, right] */
  occupancy = new Map<number, [number, number]>();
  cells: Array<[number, number, GenoItem]> = [];
  anchor = 0;

  addCell(row: number, col: number, item: GenoItem): void {
    this.cells.push([row, col, item]);
    this.extend(row, col, col);
  }

  extend(row: number, left: number, right: number): void {
    const current = this.occupancy.get(row);
    if (current) {
      current[0] = Math.min(current[0], left);
      current[1] = Math.max(current[1], right);
    } else {
      this.occupancy.set(row, [left, right]);
    }
  }

  shifted(shift: number): GenoUnit {
    const unit = new GenoUnit();
    for (const [row, [left, right]] of this.occupancy) unit.occupancy.set(row, [left + shift, right + shift]);
    unit.cells = this.cells.map(([row, col, item]): [number, number, GenoItem] => [row, col + shift, item]);
    unit.anchor = this.anchor + shift;
    return unit;
  }
}

/** `packUnits`: packs the units from left to right; returns the result and the shift of each unit. */
function packUnits(units: readonly GenoUnit[]): [GenoUnit, number[]] {
  const result = new GenoUnit();
  const shifts: number[] = [];
  units.forEach((unit, index) => {
    let shift: number;
    if (index === 0) {
      shift = 0;
    } else {
      const constraints: number[] = [];
      for (const [row, [left]] of unit.occupancy) {
        const current = result.occupancy.get(row);
        if (current) constraints.push(current[1] - left + 1);
      }
      if (constraints.length) {
        shift = Math.max(...constraints);
      } else {
        // No common generation row (cannot happen): placed right of the whole result.
        shift = Math.max(...[...result.occupancy.values()].map(([, right]) => right))
          - Math.min(...[...unit.occupancy.values()].map(([left]) => left)) + 1;
      }
    }
    shifts.push(shift);
    const moved = unit.shifted(shift);
    result.cells.push(...moved.cells);
    for (const [row, [left, right]] of moved.occupancy) result.extend(row, left, right);
  });
  return [result, shifts];
}

/** `GenogramBuilder` (10.11). */
class GenogramBuilder {
  private readonly roots: TreeNode[];
  private depth = 0;
  private readonly personsByLevel = new Map<number, GenoPerson[]>();
  private readonly couplesByLevel = new Map<number, GenoCouple[]>();
  private readonly familiesByLevel = new Map<number, GenoFamily[]>();
  private readonly rowOrder = new Map<number, GenoFamily[]>();
  private width = 0;
  private readonly grid = new Map<string, GenoItem>();
  private readonly personPos = new Map<GenoPerson, [number, number]>();

  constructor(private readonly ctx: Context) {
    this.roots = ctx.trees.genogram();
  }

  private fail(message: string, lineNo: number): never {
    throw new ConditionError(`genogram: ${message} (heading line ${lineNo})`);
  }

  private sortedLevels<T>(map: Map<number, T>): number[] {
    return [...map.keys()].sort((a, b) => a - b);
  }

  // ---- reading and merging ----
  private analyze(): void {
    if (!this.roots.length) throw new ConditionError('genogram requires at least one root');
    const nodes = iterDepthFirst(this.roots);
    const parsedNodes: Array<[TreeNode, GenoOccurrence[], [boolean, string] | null]> = [];
    const noSex = "a person has neither a sex identifier (m/f/q) nor 'borderless;'";
    for (const node of nodes) {
      const text = node.text;
      const equalCount = text.split('=').length - 1;
      if (equalCount === 1) this.fail("the number of '=' must be 0 or at least 2", node.lineNo);
      if (equalCount >= 2) {
        const first = text.indexOf('=');
        const second = text.lastIndexOf('=');
        let relation = text.slice(first + 1, second);
        const dotted = relation.startsWith('.');
        if (dotted) relation = relation.slice(1);
        const relationText = pyStrip(relation);
        const leftOcc = parseGenoPerson(text.slice(0, first));
        const rightOcc = parseGenoPerson(text.slice(second + 1));
        if (leftOcc === null || rightOcc === null) this.fail(noSex, node.lineNo);
        parsedNodes.push([node, [leftOcc, rightOcc], [dotted, relationText]]);
      } else {
        const occurrence = parseGenoPerson(text);
        if (occurrence === null) this.fail(noSex, node.lineNo);
        if (node.children.length) {
          this.fail('a heading of a single person has children (only a couple heading may have children)', node.lineNo);
        }
        parsedNodes.push([node, [occurrence], null]);
      }
    }
    this.depth = Math.max(...nodes.map(node => node.level));
    const mergeIndex = new Map<string, GenoPerson>();
    const coupleIndex = new Map<GenoPerson, Map<GenoPerson, GenoCouple>>();
    const unionParent = new Map<GenoPerson, GenoPerson>();
    const find = (start: GenoPerson): GenoPerson => {
      let person = start;
      while (unionParent.get(person) !== person) {
        unionParent.set(person, unionParent.get(unionParent.get(person)!)!);
        person = unionParent.get(person)!;
      }
      return person;
    };
    let orderCounter = 0;
    let coupleCounter = 0;
    const getPerson = (level: number, occurrence: GenoOccurrence): [GenoPerson, boolean] => {
      const key = genoMergeKey(level, occurrence);
      const mergeable = genoMergeable(occurrence);
      if (mergeable && mergeIndex.has(key)) return [mergeIndex.get(key)!, false];
      orderCounter += 1;
      const person = new GenoPerson(level, occurrence, orderCounter);
      if (!this.personsByLevel.has(level)) this.personsByLevel.set(level, []);
      this.personsByLevel.get(level)!.push(person);
      unionParent.set(person, person);
      if (mergeable) mergeIndex.set(key, person);
      return [person, true];
    };
    const coupleOf = (a: GenoPerson, b: GenoPerson): GenoCouple | undefined => coupleIndex.get(a)?.get(b);
    const registerCouple = (a: GenoPerson, b: GenoPerson, couple: GenoCouple): void => {
      if (!coupleIndex.has(a)) coupleIndex.set(a, new Map());
      coupleIndex.get(a)!.set(b, couple);
    };

    for (const [node, occurrences, relation] of parsedNodes) {
      const level = node.level;
      const created: boolean[] = [];
      const persons: GenoPerson[] = [];
      for (const occurrence of occurrences) {
        const [person, isNew] = getPerson(level, occurrence);
        persons.push(person);
        created.push(isNew);
      }
      node.genoCouple = null;
      let mainIndex = 0;
      if (relation !== null) {
        const [left, right] = persons;
        if (left === right) this.fail('the couple relations form a cycle (a person is married to themselves)', node.lineNo);
        let couple = coupleOf(left, right);
        if (!couple) {
          if (find(left) === find(right)) this.fail(`the couple relations in level ${level} form a cycle`, node.lineNo);
          unionParent.set(find(left), find(right));
          coupleCounter += 1;
          couple = new GenoCouple(left, right, relation[0], relation[1], coupleCounter);
          registerCouple(left, right, couple);
          registerCouple(right, left, couple);
          if (!this.couplesByLevel.has(level)) this.couplesByLevel.set(level, []);
          this.couplesByLevel.get(level)!.push(couple);
          left.rightList.push(couple);
          right.leftList.push(couple);
          left.couples.push(couple);
          right.couples.push(couple);
        }
        node.genoCouple = couple;
        if (occurrences[0].display === '' && occurrences[1].display !== '') mainIndex = 1;
      }
      if (level >= 2) {
        const parentCouple = node.parent!.genoCouple!;
        const mainPerson = persons[mainIndex];
        const mainOccurrence = occurrences[mainIndex];
        if (created[mainIndex]) mainPerson.childFirst = true;
        if (!parentCouple.frames.some(frame => frame.person === mainPerson)) {
          const frame = new GenoFrame(mainPerson, mainOccurrence.dotted, mainOccurrence.multiple, created[mainIndex]);
          frame.parentCouple = parentCouple;
          parentCouple.frames.push(frame);
        }
      }
    }
    // child groups
    for (const level of this.sortedLevels(this.couplesByLevel)) {
      for (const couple of this.couplesByLevel.get(level)!) this.groupChildren(couple);
    }
    // families
    for (const level of this.sortedLevels(this.personsByLevel)) this.buildFamilies(level);
  }

  private groupChildren(couple: GenoCouple): void {
    const frames = couple.frames;
    const groups: GenoFrame[][] = [];
    let index = 0;
    while (index < frames.length) {
      const frame = frames[index];
      if (frame.multiple === null) {
        groups.push([frame]);
        index += 1;
        continue;
      }
      const { kind, count, countText } = frame.multiple;
      const run = [frame];
      index += 1;
      while (index < frames.length && run.length < count && sameMultiple(frames[index].multiple, frame.multiple)) {
        run.push(frames[index]);
        index += 1;
      }
      if (run.length < count) {
        this.ctx.warn(`genogram: multiple-birth mark ${kind}${countText} expects ${countText} consecutive children but found ${run.length}`, {});
      }
      groups.push(run);
    }
    couple.childGroups = groups;
    groups.forEach((group, groupIndex) => {
      group.forEach((frame, position) => {
        frame.groupNumber = groupIndex + 1;
        frame.indexInGroup = position + 1;
      });
    });
  }

  private buildFamilies(level: number): void {
    const persons = this.personsByLevel.get(level)!;
    const seen = new Set<GenoPerson>();
    const families: GenoFamily[] = [];
    for (const person of [...persons].sort((a, b) => a.order - b.order)) {
      if (seen.has(person)) continue;
      const members: GenoPerson[] = [];
      const stack = [person];
      seen.add(person);
      while (stack.length) {
        const current = stack.pop()!;
        members.push(current);
        for (const couple of current.couples) {
          const other = couple.partner(current);
          if (!seen.has(other)) {
            seen.add(other);
            stack.push(other);
          }
        }
      }
      members.sort((a, b) => a.order - b.order);
      const family = new GenoFamily(level, members);
      for (const member of members) member.group = family;
      family.couples = (this.couplesByLevel.get(level) ?? []).filter(couple => couple.left.group === family);
      let candidates = members;
      if (level >= 2) {
        const childFirst = members.filter(member => member.childFirst);
        if (childFirst.length) candidates = childFirst;
      }
      family.central = [...candidates].sort((a, b) => (b.couples.length - a.couples.length) || (a.order - b.order))[0];
      family.sequence = this.sequence(family.central, null);
      families.push(family);
    }
    const minOrder = (family: GenoFamily): number => Math.min(...family.persons.map(person => person.order));
    families.sort((a, b) => minOrder(a) - minOrder(b));
    families.forEach((family, index) => { family.number = index + 1; });
    this.familiesByLevel.set(level, families);
  }

  private sequence(person: GenoPerson, excluded: GenoCouple | null): Array<GenoPerson | GenoCouple> {
    const items: Array<GenoPerson | GenoCouple> = [];
    for (const couple of person.leftList) {
      if (couple === excluded) continue;
      items.push(...this.sequence(couple.partner(person), couple));
      items.push(couple);
    }
    items.push(person);
    for (const couple of person.rightList) {
      if (couple === excluded) continue;
      items.push(couple);
      items.push(...this.sequence(couple.partner(person), couple));
    }
    return items;
  }

  // ---- IDs ----
  private assignIds(): void {
    for (const level of this.sortedLevels(this.familiesByLevel)) {
      if (level >= 2) {
        for (const couple of this.couplesByLevel.get(level - 1) ?? []) {
          for (const group of couple.childGroups) {
            for (const frame of group) {
              if (!frame.isFirst) continue;
              let childId = couple.coupleId + twoDigits(frame.groupNumber);
              if ((group.length > 1 || frame.multiple !== null) && frame.multiple !== null) {
                childId += `_${frame.indexInGroup}`;
              }
              frame.person.personId = childId;
            }
          }
        }
      }
      for (const family of this.familiesByLevel.get(level)!) {
        // A family without a person first written as a child cannot happen; it is numbered like level 1.
        if (level === 1 || family.central.personId === null) family.central.personId = `N${family.number}`;
        this.assignCoupleSymbols(family);
      }
    }
  }

  private assignCoupleSymbols(family: GenoFamily): void {
    const central = family.central;
    const queue = [central];
    const visited = new Set<GenoPerson>([central]);
    let symbolCounter = 0;
    while (queue.length) {
      const person = queue.shift()!;
      const candidates: Array<[GenoCouple, 'left' | 'right']> = [
        ...person.rightList.map((couple): [GenoCouple, 'left'] => [couple, 'left']),
        ...[...person.leftList].reverse().map((couple): [GenoCouple, 'right'] => [couple, 'right']),
      ];
      for (const [couple, nearSide] of candidates) {
        if (couple.symbolIndex !== null) continue;
        couple.symbolIndex = symbolCounter;
        couple.nearSide = nearSide;
        couple.coupleId = central.personId + spreadsheetLetters(symbolCounter);
        symbolCounter += 1;
        const partner = couple.partner(person);
        if (partner.personId === null) partner.personId = couple.coupleId;
        if (!visited.has(partner)) {
          visited.add(partner);
          queue.push(partner);
        }
      }
    }
    for (const person of family.persons) {
      if (person.personId === null) person.personId = central.personId + '?';
    }
  }

  // ---- layout ----
  private determineHomes(): void {
    this.rowOrder.set(1, [...(this.familiesByLevel.get(1) ?? [])]);
    for (let level = 1; level < this.depth; level++) {
      const nextRow: GenoFamily[] = [];
      for (const family of this.rowOrder.get(level)!) {
        for (const item of family.sequence) {
          if (!(item instanceof GenoCouple)) continue;
          for (const frame of item.frames) {
            const childFamily = frame.person.group!;
            if (childFamily.home === null) {
              childFamily.home = frame;
              nextRow.push(childFamily);
            }
          }
        }
      }
      for (const family of this.familiesByLevel.get(level + 1) ?? []) {
        if (family.home === null && !nextRow.includes(family)) nextRow.push(family);
      }
      this.rowOrder.set(level + 1, nextRow);
    }
  }

  private personUnit(person: GenoPerson): GenoUnit {
    const unit = new GenoUnit();
    unit.addCell(person.level, 0, ['person', person]);
    unit.anchor = 0;
    return unit;
  }

  private frameUnit(frame: GenoFrame): GenoUnit {
    const family = frame.person.group!;
    if (family.home === frame) {
      const unit = family.persons.length === 1 ? this.personUnit(frame.person) : this.familyUnit(family);
      for (const [, col, item] of unit.cells) {
        if (item[0] === 'person' && item[1] === frame.person) unit.anchor = col;
      }
      return unit;
    }
    const unit = new GenoUnit();
    unit.addCell(frame.person.level, 0, ['merge', frame]);
    unit.anchor = 0;
    return unit;
  }

  private childGroupUnit(group: readonly GenoFrame[]): GenoUnit {
    const units = group.map(frame => this.frameUnit(frame));
    const [packed, shifts] = packUnits(units);
    const pick = Math.floor((group.length - 1) / 2);
    packed.anchor = units[pick].anchor + shifts[pick];
    return packed;
  }

  private coupleUnit(couple: GenoCouple, level: number): GenoUnit {
    if (!couple.childGroups.length) {
      const unit = new GenoUnit();
      unit.addCell(level, 0, ['block', couple, 1]);
      return unit;
    }
    const units = couple.childGroups.map(group => this.childGroupUnit(group));
    const [packed, shifts] = packUnits(units);
    units.forEach((unit, index) => packed.addCell(level, unit.anchor + shifts[index], ['block', couple, index + 1]));
    return packed;
  }

  private familyUnit(family: GenoFamily): GenoUnit {
    const units = family.sequence.map(item => (item instanceof GenoCouple ? this.coupleUnit(item, family.level) : this.personUnit(item)));
    return packUnits(units)[0];
  }

  private layout(): void {
    this.determineHomes();
    const topUnits = this.rowOrder.get(1)!.map(family =>
      (family.persons.length === 1 ? this.personUnit(family.persons[0]) : this.familyUnit(family)));
    const [packed] = packUnits(topUnits);
    const occupied = [...packed.occupancy.values()];
    const minLeft = Math.min(...occupied.map(([left]) => left));
    const maxRight = Math.max(...occupied.map(([, right]) => right));
    this.width = maxRight - minLeft + 1;
    for (const [row, cellCol, item] of packed.cells) {
      const col = cellCol - minLeft + 1;
      if (item[0] === 'person') {
        this.grid.set(gridKey(row, col), item);
        this.personPos.set(item[1], [row, col]);
      } else if (item[0] === 'block') {
        this.grid.set(gridKey(row, col), item);
        item[1].blockCols.push([item[2], col]);
      } else {
        item[1].targetCol = col;
      }
    }
    for (const couples of this.couplesByLevel.values()) {
      for (const couple of couples) {
        const cols = couple.blockCols.map(([, col]) => col);
        couple.interval = [Math.min(...cols), Math.max(...cols)];
      }
    }
    this.adjustMerges();
  }

  private orderedCouples(family: GenoFamily): GenoCouple[] {
    return [...family.couples].sort((a, b) => a.symbolIndex! - b.symbolIndex!);
  }

  private adjustMerges(): void {
    const moved = new Set<GenoPerson>();
    for (let level = 1; level < this.depth; level++) {
      for (const family of this.rowOrder.get(level) ?? []) {
        for (const couple of this.orderedCouples(family)) {
          for (const group of couple.childGroups) {
            for (const frame of group) {
              if (frame.person.group!.home === frame) continue;
              this.tryMove(frame, moved);
            }
          }
        }
      }
    }
  }

  private tryMove(frame: GenoFrame, moved: Set<GenoPerson>): void {
    const person = frame.person;
    if (moved.has(person) || frame.targetCol === null) return;
    const [row, current] = this.personPos.get(person)!;
    const target = frame.targetCol;
    const familyCols = person.group!.persons.map(member => this.personPos.get(member)![1]);
    let between: number[];
    if (target > current) {
      if (current !== Math.max(...familyCols)) return;
      between = [];
      for (let col = current + 1; col <= target; col++) between.push(col);
    } else if (target < current) {
      if (current !== Math.min(...familyCols)) return;
      between = [];
      for (let col = target; col < current; col++) between.push(col);
    } else {
      return;
    }
    const rowCouples = this.couplesByLevel.get(row) ?? [];
    for (const col of between) {
      const item = this.grid.get(gridKey(row, col));
      if (item !== undefined && (item[0] === 'person' || item[0] === 'block')) return;
      for (const couple of rowCouples) {
        if (couple.interval[0] <= col && col <= couple.interval[1]) return;
      }
    }
    this.grid.delete(gridKey(row, current));
    this.grid.set(gridKey(row, target), ['person', person]);
    this.personPos.set(person, [row, target]);
    moved.add(person);
    // Only an interval next to the original column is extended.
    for (const couple of person.couples) {
      if (target > current && couple.interval[1] === current - 1) couple.interval[1] = current;
      else if (target < current && couple.interval[0] === current + 1) couple.interval[0] = current;
    }
  }

  // ---- output ----
  private nodeDefinition(item: GenoItem): string {
    if (item[0] === 'person') {
      const person = item[1];
      return shapeDef(person.personId!, genoShape(person.sex), person.display !== '' ? person.display : fullWidthSpace);
    }
    if (item[0] === 'block') {
      const [, couple, number] = item;
      return shapeDef(couple.blockId(number), 'stadium', couple.relationText !== '' ? couple.relationText : fullWidthSpace);
    }
    throw new Error('unexpected genogram grid item');
  }

  private neighborPerson(row: number, start: number, step: number): GenoPerson | null {
    for (let col = start; col >= 1 && col <= this.width; col += step) {
      const item = this.grid.get(gridKey(row, col));
      if (item !== undefined) return item[0] === 'person' ? item[1] : null;
    }
    return null;
  }

  generate(): string[] {
    this.analyze();
    this.assignIds();
    this.layout();
    const layout = this.ctx.options.layout;
    const spacyX = layout === 'spacyX' || layout === 'spacyXY';
    let blankRows: number;
    if (layout === 'tight') blankRows = 0;
    else if (layout === 'spacyY' || layout === 'spacyXY') blankRows = 2;
    else blankRows = 1;
    const outWidth = spacyX ? 2 * this.width - 1 : this.width;
    const out: string[] = [];
    if (layout === 'spacyPadding') out.push(...blockFrontmatter);
    out.push('block', `columns ${outWidth}`);
    for (let row = 1; row <= this.depth; row++) {
      if (row > 1) for (let i = 0; i < blankRows; i++) out.push(`space:${outWidth}`);
      const cells = new Array<string | null>(outWidth).fill(null);
      for (let col = 1; col <= this.width; col++) {
        const item = this.grid.get(gridKey(row, col));
        if (item === undefined) continue;
        const outCol = spacyX ? 2 * col - 1 : col;
        cells[outCol - 1] = this.nodeDefinition(item);
      }
      out.push(renderRow(cells, 'space:1'));
    }
    const chunks: string[][] = [];
    for (let row = 1; row <= this.depth; row++) {
      const families = this.rowOrder.get(row) ?? [];
      for (const family of families) {
        if (!family.couples.length) continue;
        const chunk: string[] = [];
        for (const couple of this.orderedCouples(family)) {
          const operator = couple.dotted ? '-.-' : '---';
          const left = this.neighborPerson(row, couple.interval[0] - 1, -1);
          const right = this.neighborPerson(row, couple.interval[1] + 1, 1);
          const chain: string[] = [];
          if (left !== null) chain.push(left.personId!);
          for (const [number] of [...couple.blockCols].sort((a, b) => a[1] - b[1])) chain.push(couple.blockId(number));
          if (right !== null) chain.push(right.personId!);
          if (couple.nearSide === 'right') chain.reverse();
          for (let i = 0; i + 1 < chain.length; i++) chunk.push(`${chain[i]} ${operator} ${chain[i + 1]}`);
        }
        chunks.push(chunk);
      }
      const parentChild: string[] = [];
      for (const family of families) {
        for (const couple of this.orderedCouples(family)) {
          couple.childGroups.forEach((group, groupIndex) => {
            const blockId = couple.blockId(groupIndex + 1);
            for (const frame of group) {
              const operator = frame.dotted ? '-.-' : '---';
              parentChild.push(`${blockId} ${operator} ${frame.person.personId}`);
            }
            const multiple = group[0].multiple;
            if (multiple !== null && multiple.kind === 'I') {
              for (let i = 0; i + 1 < group.length; i++) {
                const firstPos = this.personPos.get(group[i].person)!;
                const secondPos = this.personPos.get(group[i + 1].person)!;
                if (firstPos[0] === secondPos[0] && Math.abs(firstPos[1] - secondPos[1]) === 1) {
                  parentChild.push(`${group[i].person.personId} --- ${group[i + 1].person.personId}`);
                }
              }
            }
          });
        }
      }
      if (parentChild.length) chunks.push(parentChild);
    }
    for (const chunk of chunks) if (chunk.length) out.push('', ...chunk);
    const styles: string[] = [];
    const positions = [...this.grid.keys()].map(key => key.split(',').map(Number) as [number, number])
      .sort((a, b) => (a[0] - b[0]) || (a[1] - b[1]));
    for (const [row, col] of positions) {
      const item = this.grid.get(gridKey(row, col))!;
      if (item[0] !== 'person') continue;
      const attributes = GenogramBuilder.styleAttributes(item[1]);
      if (attributes.length) styles.push(`style ${item[1].personId} ${attributes.join(',')}`);
    }
    if (styles.length) out.push('', ...styles);
    return out;
  }

  private static styleAttributes(person: GenoPerson): string[] {
    const attributes: string[] = [];
    if (person.black) attributes.push('fill:#000');
    else if (person.cohabitant) attributes.push('fill:#ffd');
    else if (person.borderless) attributes.push('fill:none');
    if (person.black && person.display !== '') attributes.push('color:#fff');
    if (person.borderless) attributes.push('stroke:none');
    if (person.client) attributes.push('stroke-width:8px');
    else if (person.cohabitant) attributes.push('stroke-width:3px');
    return attributes;
  }
}

const generateGenogram = (ctx: Context): string[] => new GenogramBuilder(ctx).generate();

// ---------------------------------------------------------------------------
// Processing a block
// ---------------------------------------------------------------------------

const generators: Record<string, (ctx: Context) => string[]> = {
  'hier-block': generateHierBlock,
  'hier-flow': generateHierFlow,
  fishBone: generateFishBone,
  pie: generatePie,
  venn: generateVenn,
  'struct-flow': generateStructFlow,
  quadrant: generateQuadrant,
  star: generateStar,
  genogram: generateGenogram,
};

/** A heading2diagram block of the document. */
interface Block {
  fenceLineNo: number;
  /** Block options (what follows `heading2diagram` on the opening fence). */
  optionText: string;
  bodyLines: string[];
}

/** One diagram generated from a block. */
export interface HeadingDiagram {
  /** Type actually generated (hier-mind may become hier-mindlabel). */
  typeId: string;
  language: 'mermaid' | 'plantuml';
  /** Diagram source (the content of the fenced block). */
  code: string;
}

/** `processBlock`: the diagrams that replace one block. Throws InputError (the first error). */
function processBlock(block: Block, messenger: Messenger): HeadingDiagram[] {
  const fenceLineNo = block.fenceLineNo;
  let options: BlockOptions;
  try {
    options = parseBlockOptions(block.optionText);
  } catch (exc) {
    if (exc instanceof BlockOptionError) throw new InputError(`line ${fenceLineNo}: block option error: ${pyStrip(exc.message)}`);
    throw exc;
  }
  const explicit = options.types !== null;
  let typeIds: string[];
  if (explicit) {
    typeIds = [];
    for (const typeId of options.types!) if (!typeIds.includes(typeId)) typeIds.push(typeId);
  } else {
    typeIds = [...defaultTypeIds];
  }
  const nonGenogram = typeIds.some(typeId => typeId !== 'genogram');
  const nonTable = typeIds.some(typeId => !tableTypeIds.includes(typeId));
  const headings = scanBodyLines(block.bodyLines, fenceLineNo + 1, messenger, nonGenogram, nonTable);
  // A valid heading line: its text after 4.1 is not empty, or (when genogram is generated) its content is not empty.
  let hasValid = headings.some(heading => heading.content !== '' && heading.text !== '');
  if (typeIds.includes('genogram') && headings.some(heading => heading.content !== '')) hasValid = true;
  if (!hasValid) throw new InputError(`line ${fenceLineNo}: heading2diagram block has no valid heading line`);
  const trees = new Trees(headings, messenger);
  const ctx = new Context(trees, options, messenger, fenceLineNo, explicit);
  const diagrams: HeadingDiagram[] = [];
  for (const typeId of typeIds) {
    let body: string[];
    let generatedType = typeId;
    try {
      if (typeId === 'hier-mind' || typeId === 'hier-mindlabel') {
        const roots = trees.normal();
        if (typeId === 'hier-mind') {
          // Labels anywhere (the root included) switch hier-mind to hier-mindlabel.
          if (hasAnyLabel(roots)) {
            if (explicit) ctx.warn('hier-mind: input has labels (|x|); generated as hier-mindlabel instead');
            body = generateMindmap(ctx, 'hier-mindlabel', true);
            generatedType = 'hier-mindlabel';
          } else {
            body = generateMindmap(ctx, 'hier-mind', false);
          }
        } else {
          body = generateMindmap(ctx, 'hier-mindlabel', true);
        }
      } else if (tableTypeIds.includes(typeId)) {
        body = generateTable(ctx, typeId);
      } else {
        body = generators[typeId](ctx);
      }
    } catch (exc) {
      if (!(exc instanceof ConditionError)) throw exc;
      if (explicit) throw new InputError(`line ${fenceLineNo}: ${typeId}: input condition not satisfied: ${exc.message}`);
      ctx.warn(`${typeId} skipped: input condition not satisfied: ${exc.message}`);
      continue;
    }
    diagrams.push({
      typeId: generatedType,
      language: plantumlTypeIds.has(typeId) ? 'plantuml' : 'mermaid',
      code: body.join('\n'),
    });
  }
  if (!diagrams.length) throw new InputError(`line ${fenceLineNo}: no diagram could be generated for this heading2diagram block`);
  return diagrams;
}

/** The lines that replace a block in the output document. */
function replacementLines(diagrams: readonly HeadingDiagram[]): string[] {
  const replacement: string[] = [];
  diagrams.forEach((diagram, index) => {
    if (index > 0) replacement.push('');
    replacement.push('```' + diagram.language, ...diagram.code.split('\n'), '```');
  });
  return replacement;
}

// ---------------------------------------------------------------------------
// Markdown code fences (4.0)
// ---------------------------------------------------------------------------

const openFencePattern = /^(`{3,}|~{3,})([^\n]*)$/;
const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** `scanDocument`: lines copied unchanged (string) and blocks, in order. */
function scanDocument(lines: readonly string[], messenger: Messenger): Array<string | Block> {
  const segments: Array<string | Block> = [];
  let index = 0;
  const count = lines.length;
  while (index < count) {
    const line = lines[index];
    const match = openFencePattern.exec(line);
    if (match && !(match[1][0] === '`' && match[2].includes('`'))) {
      const fence = match[1];
      const info = match[2];
      let closeIndex: number | null = null;
      const closePattern = new RegExp('^' + escapeRegExp(fence[0]) + `{${fence.length},}[ \\t]*$`);
      for (let scan = index + 1; scan < count; scan++) {
        if (closePattern.test(lines[scan])) {
          closeIndex = scan;
          break;
        }
      }
      let endIndex: number;
      if (closeIndex === null) {
        messenger.warn('code fence opened here has no closing fence; the rest of the file is its body', index + 1);
        endIndex = count;
      } else {
        endIndex = closeIndex + 1;
      }
      const stripped = pyStrip(info);
      if (stripped === 'heading2diagram' || /^heading2diagram[ \t]/.test(stripped)) {
        const bodyEnd = closeIndex !== null ? closeIndex : count;
        segments.push({
          fenceLineNo: index + 1,
          optionText: stripped.slice('heading2diagram'.length),
          bodyLines: lines.slice(index + 1, bodyEnd),
        });
      } else {
        segments.push(...lines.slice(index, endIndex));
      }
      index = endIndex;
      continue;
    }
    segments.push(line);
    index += 1;
  }
  return segments;
}

/** `text.split('\n')` without the empty last element (after universal-newline translation). */
function splitLines(text: string): string[] {
  const lines = text.split('\n');
  if (lines.length && lines[lines.length - 1] === '') lines.pop();
  return lines;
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
  /** Warnings reported while converting this block (`line N: ...`, numbered like the file). */
  warnings: string[];
  /** The error of this block (`line N: ...`), or null. */
  error: string | null;
  /**
   * False for the blocks after the one the CLI stopped at: their `diagrams` /
   * `warnings` / `error` come from converting each of them on its own (for
   * display only; the CLI never gets there and writes no output).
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
  /** Warnings the CLI prints (without `warning: `). */
  warnings: string[];
  /** The error the CLI prints (without `error: `); at most one, since the CLI stops at the first error. */
  errors: string[];
  /** stderr lines (`warning: ...` / `error: ...`) in emission order. */
  log: string[];
}

/** Converts one block with its own messenger: [diagrams, warnings, error]. */
function convertBlockAlone(block: Block): [HeadingDiagram[], string[], string | null] {
  const messenger = new Messenger();
  try {
    return [processBlock(block, messenger), messenger.warnings, null];
  } catch (exc) {
    if (!(exc instanceof InputError)) throw exc;
    return [[], messenger.warnings, exc.message];
  }
}

/**
 * Port of the CLI (`heading2diagram.py INPUT.md`): converts every
 * heading2diagram block of the Markdown document. The text is read the way
 * the CLI reads its input file (universal newlines; a BOM is kept). As in
 * heading2diagram 2.2.0, the conversion stops at the first error and nothing
 * is output; the blocks after it are still converted on their own for display
 * (`processed: false`).
 */
export function runHeading2Diagram(markdown: string): HeadingDiagramRun {
  const messenger = new Messenger();
  const lines = splitLines(markdown.replace(/\r\n?/g, '\n'));
  const segments = scanDocument(lines, messenger);
  const blockSegments = segments.filter((segment): segment is Block => typeof segment !== 'string');
  const blocks: HeadingDocumentBlock[] = blockSegments.map(block => ({
    startLineNo: block.fenceLineNo,
    optionString: block.optionText,
    source: block.bodyLines.join('\n'),
    diagrams: [],
    warnings: [],
    error: null,
    processed: true,
  }));
  const result = (exitCode: number, outputLines: readonly string[]): HeadingDiagramRun => ({
    exitCode,
    outputText: exitCode === 0 && outputLines.length ? outputLines.join('\n') + '\n' : '',
    blocks,
    warnings: [...messenger.warnings],
    errors: messenger.log.filter(line => line.startsWith('error: ')).map(line => line.slice('error: '.length)),
    log: [...messenger.log],
  });
  if (!blockSegments.length) {
    messenger.warn('input file has no heading2diagram block; the input is output as is');
    return result(0, lines);
  }
  const output: string[] = [];
  let blockIndex = 0;
  for (const segment of segments) {
    if (typeof segment === 'string') {
      output.push(segment);
      continue;
    }
    const entry = blocks[blockIndex++];
    const warningCount = messenger.warnings.length;
    try {
      entry.diagrams = processBlock(segment, messenger);
      entry.warnings = messenger.warnings.slice(warningCount);
    } catch (exc) {
      if (!(exc instanceof InputError)) throw exc;
      entry.warnings = messenger.warnings.slice(warningCount);
      entry.error = exc.message;
      messenger.error(exc.message);
      for (let rest = blockIndex; rest < blockSegments.length; rest++) {
        const restEntry = blocks[rest];
        restEntry.processed = false;
        [restEntry.diagrams, restEntry.warnings, restEntry.error] = convertBlockAlone(blockSegments[rest]);
      }
      return result(1, []);
    }
    output.push(...replacementLines(entry.diagrams));
  }
  return result(0, output);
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
 * Block options as heading2diagram (2.0.0 and later) reads them. MerMark Editor up to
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
  return (optionOrder as readonly string[]).includes(name)
    && (optionChoices[name as HeadingOptionName] as readonly string[]).includes(value);
}

/** True when the value has the same effect as leaving the option out. */
function isDefaultOptionValue(name: HeadingOptionName, value: string): boolean {
  if (value === defaultHeadingOptions[name]) return true;
  if (name === 'degree') return parseFiniteFloat(value) === 0;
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
 * Inverse of `parseHeadingSettings` in the heading2diagram 2.x form:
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
  /** The error of the block (at most one: the conversion stops at the first error). */
  errors: string[];
  /** The error, or null when `ok` is true. */
  error: string | null;
}

/** Drops the `line 0: ` prefix of an error about a block converted on its own (warnings with line 0 have none). */
const standaloneMessage = (message: string): string => message.replace(/^line 0: /, '');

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
  const raw = info ?? '';
  const block: Block = {
    fenceLineNo: 0,
    optionText: allowLegacy ? effectiveOptionString(raw) : raw,
    bodyLines: splitLines(source.replace(/\r\n?/g, '\n')),
  };
  const messenger = new Messenger();
  try {
    const diagrams = processBlock(block, messenger);
    return {
      ok: true,
      diagrams,
      replacement: replacementLines(diagrams).join('\n'),
      warnings: [...messenger.warnings],
      errors: [],
      error: null,
    };
  } catch (exc) {
    if (!(exc instanceof InputError)) throw exc;
    const error = standaloneMessage(exc.message);
    return {
      ok: false,
      diagrams: [],
      replacement: '',
      warnings: [...messenger.warnings],
      errors: [error],
      error,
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
      return ['# m黒塗り;祖父=---=f祖母', '## m父(同)=---=f母(同)', '### f姉', '### m本人(同)', '### mI2;弟1', '### mI2;弟2',
        '## f叔母=//=m', '### q'].join('\n');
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
