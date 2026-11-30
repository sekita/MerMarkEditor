/**
 * heading2diagram — TypeScript port of heading2diagram.py (v2.1.0)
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

const flowOps: Record<string, string> = {
  solid: '---', dotted: '-.-', thick: '===',
  solidArrow: '-->', dottedArrow: '-.->', thickArrow: '==>',
};

const blockOps: Record<string, string> = {
  solid: '---', dotted: '-.-', thick: '===',
  solidArrow: '--->', dottedArrow: '-.->', thickArrow: '===>',
  solidReverseArrow: '<---', dottedReverseArrow: '<-.-', thickReverseArrow: '<===',
  solidBidirectionalArrow: '<--->', dottedBidirectionalArrow: '<-.->',
  thickBidirectionalArrow: '<===>',
};

const arrowFlip: Record<string, string> = {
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
// Exceptions / reporting
// ---------------------------------------------------------------------------

/** Error in the block options. */
class BlockOptionError extends Error {}
/** Input condition violation of a diagram type. */
class ConditionError extends Error {}
/** Error of a whole block (the conversion ends with exit status 1); one message per line. */
class BlockError extends Error {
  constructor(message: string, readonly warnings: readonly string[] = []) {
    super(message);
  }
}

/** Processing state of one heading2diagram block (`BlockContext`). */
class BlockContext {
  private seenWarnings = new Set<string>();
  /** Warning messages of this block, without the `warning: ` prefix. */
  readonly warnings: string[] = [];

  constructor(
    readonly startLine: number,
    readonly explicit: boolean,
    private readonly log: string[],
  ) {}

  /** Reports a warning; the same warning is reported only once per block. */
  warn(message: string): void {
    const text = 'warning: ' + message;
    if (this.seenWarnings.has(text)) return;
    this.seenWarnings.add(text);
    this.warnings.push(message);
    this.log.push(text);
  }

  blockPrefix(): string {
    return `${this.startLine}行目のheading2diagramブロック`;
  }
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
}

class ArgumentTypeError extends Error {}

/** `finiteFloat` (the `type` of `--degree`). */
function finiteFloat(value: string): number {
  const number = pyFloat(value);
  if (number === null) throw new ArgumentTypeError(`数値でない値: ${pyRepr(value)}`);
  if (!Number.isFinite(number)) throw new ArgumentTypeError(`有限の数値でない値: ${pyRepr(value)}`);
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
  { dest: 'degree', optionStrings: ['--degree'], nargs: null, type: finiteFloat },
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
    if (exc instanceof BlockOptionError) throw new BlockOptionError(`引用符の対応の誤り（${exc.message}）`);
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

const quoteText = (text: string): string => text.split('"').join('#quot;');

const spaceToken = (count: number): string => (count === 1 ? 'space' : `space:${count}`);

/** One block row from its cells (node definition, or null for an empty cell). */
function renderRow(cells: Array<string | null | undefined>): string {
  const parts: string[] = [];
  let run = 0;
  for (const cell of cells) {
    if (cell === null || cell === undefined) {
      run += 1;
    } else {
      if (run) {
        parts.push(spaceToken(run));
        run = 0;
      }
      parts.push(cell);
    }
  }
  if (run) parts.push(spaceToken(run));
  return parts.join(' ');
}

const cellKey = (row: number, col: number): string => `${row},${col}`;

/** Grid rows from a map of `row,col` (1-based) -> node definition. */
function renderGrid(cellMap: Map<string, string>, rowCount: number, colCount: number): string[] {
  const lines: string[] = [];
  for (let row = 1; row <= rowCount; row++) {
    const cells: Array<string | undefined> = [];
    for (let col = 1; col <= colCount; col++) cells.push(cellMap.get(cellKey(row, col)));
    lines.push(renderRow(cells));
  }
  return lines;
}

function shapeDef(nodeId: string, text: string, shape: string | null): string {
  const [prefix, suffix] = shapeBrackets[shape || 'rect'];
  return `${nodeId}${prefix}${quoteText(text)}${suffix}`;
}

function baseLineStyle(style: string): string {
  for (const base of ['solid', 'dotted', 'thick']) if (style.startsWith(base)) return base;
  return style;
}

const isArrowStyle = (style: string): boolean => style.includes('Arrow');

const isReverseOrBidirectional = (style: string): boolean =>
  style.includes('Reverse') || style.includes('Bidirectional');

function flowEdge(left: string, right: string, style: string, label: string | null): string {
  const op = flowOps[style];
  if (label !== null) return `${left} ${op} |"${quoteText(label)}"|${right}`;
  return `${left} ${op} ${right}`;
}

function blockEdge(left: string, right: string, style: string, label: string | null, reverseArrow = false): string {
  if (reverseArrow) style = arrowFlip[style] ?? style;
  const op = blockOps[style];
  if (label !== null) return `${left} -- "${quoteText(label)}" ${op} ${right}`;
  return `${left} ${op} ${right}`;
}

// ---------------------------------------------------------------------------
// Tree
// ---------------------------------------------------------------------------

/** A parsed heading line (`Entry`). */
interface Entry {
  lineNo: number;
  level: number;
  label: string | null;
  lineStyle: string | null;
  shape: string | null;
  text: string;
  color: string | null;
}

/** A node of the tree (`Node`). */
interface TreeNode {
  lineNo: number;
  label: string | null;
  lineStyle: string | null;
  shape: string | null;
  text: string;
  color: string | null;
  level: number;
  children: TreeNode[];
  nodeId: string;
}

function iterDfs(roots: TreeNode[]): TreeNode[] {
  const result: TreeNode[] = [];
  const stack = [...roots].reverse();
  while (stack.length) {
    const node = stack.pop()!;
    result.push(node);
    for (let i = node.children.length - 1; i >= 0; i--) stack.push(node.children[i]);
  }
  return result;
}

function iterBfsEdges(roots: TreeNode[]): Array<[TreeNode, TreeNode]> {
  const edges: Array<[TreeNode, TreeNode]> = [];
  const queue = [...roots];
  for (let index = 0; index < queue.length; index++) {
    const parent = queue[index];
    for (const child of parent.children) {
      edges.push([parent, child]);
      queue.push(child);
    }
  }
  return edges;
}

function buildTree(entries: Entry[], includeEmpty: boolean, ctx: BlockContext): TreeNode[] {
  const roots: TreeNode[] = [];
  const stack: TreeNode[] = [];
  let prevLevel = 0;
  for (const entry of entries) {
    if (!includeEmpty && entry.text === '') continue;
    let level = entry.level;
    if (level > prevLevel + 1) {
      const newLevel = prevLevel + 1;
      if (prevLevel === 0) {
        ctx.warn(`${entry.lineNo}行目: ブロック先頭の見出し行のレベルが${level}である`
          + '（レベル飛び）。ルート（レベル1）として扱う');
      } else {
        ctx.warn(`${entry.lineNo}行目: レベル飛び（レベル${prevLevel}の次にレベル${level}）。`
          + `直前の見出し行の子（レベル${newLevel}）として扱う`);
      }
      level = newLevel;
    }
    const node: TreeNode = {
      lineNo: entry.lineNo, label: entry.label, lineStyle: entry.lineStyle, shape: entry.shape,
      text: entry.text, color: entry.color, level, children: [], nodeId: '',
    };
    if (level === 1) roots.push(node);
    else stack[level - 2].children.push(node);
    stack.length = level - 1;
    stack.push(node);
    prevLevel = level;
  }
  assignNodeIds(roots);
  return roots;
}

function assignNodeIds(roots: TreeNode[]): void {
  const assign = (node: TreeNode, nodeId: string): void => {
    node.nodeId = nodeId;
    node.children.forEach((child, index) => assign(child, `${nodeId}_${index + 1}`));
  };
  roots.forEach((root, index) => assign(root, `N${index + 1}`));
}

const maxLevel = (roots: TreeNode[]): number =>
  iterDfs(roots).reduce((max, node) => Math.max(max, node.level), 0);

// ---------------------------------------------------------------------------
// Heading lines (4.1)
// ---------------------------------------------------------------------------

const colorPattern = /:#([0-9A-Fa-f]{6}|[0-9A-Fa-f]{3})$/;
const colorTypoPattern = new RegExp(`:#[^${pyWhitespace}]*$`);
const namePattern = /^([^ \t;]*);/;

type RawHeading = [lineNo: number, level: number, content: string];

/** Classifies the body lines into heading lines (lineNo, level, content). */
function scanHeadingLines(bodyLines: Array<[number, string]>, ctx: BlockContext): RawHeading[] {
  const raws: RawHeading[] = [];
  for (const [lineNo, text] of bodyLines) {
    if (pyStrip(text) === '') continue;
    const match = /^#+/.exec(text);
    if (match) {
      const level = match[0].length;
      const rest = text.slice(match[0].length);
      if (rest === '') {
        raws.push([lineNo, level, '']);
        continue;
      }
      if (rest[0] === ' ' || rest[0] === '\t') {
        raws.push([lineNo, level, stripBlank(rest)]);
        continue;
      }
      ctx.warn(`${lineNo}行目: 「#」の直後に空白が無い（見出し行の書き間違いの可能性）。この行を無視する`);
      continue;
    }
    ctx.warn(`${lineNo}行目: 見出し行でも空行でもない行を無視する`);
  }
  return raws;
}

/** Parses the content of a heading line into its attributes. */
function parseContent(
  content: string, genogramMode: boolean, lineNo: number, warnings: string[],
): Omit<Entry, 'lineNo' | 'level'> {
  let label: string | null = null;
  let lineStyle: string | null = null;
  let shape: string | null = null;
  let color: string | null = null;
  let rest = content;
  const colorMatch = colorPattern.exec(rest);
  if (colorMatch) {
    color = '#' + colorMatch[1];
    rest = rest.slice(0, colorMatch.index);
  } else if (colorTypoPattern.test(rest)) {
    warnings.push(`${lineNo}行目: 「:#」の後が16進3桁または6桁でない（色の書き間違いの可能性）。テキストの一部として扱う`);
  }

  let labelTaken = false;
  let lineTaken = false;
  let shapeTaken = false;
  let gotAny = false;
  for (;;) {
    if (rest.startsWith('|')) {
      if (genogramMode && gotAny) break;
      if (labelTaken) {
        warnings.push(`${lineNo}行目: ラベルが2回以上指定されている。2個目以降をテキストの一部として扱う`);
        break;
      }
      const closeIndex = rest.indexOf('|', 1);
      if (closeIndex < 0) {
        warnings.push(`${lineNo}行目: ラベルの閉じ「|」が無い。「|」以降をテキストの一部として扱う`);
        break;
      }
      const labelText = pyStrip(rest.slice(1, closeIndex));
      if (labelText === '') warnings.push(`${lineNo}行目: ラベルが空である。ラベル無しとして扱う`);
      else label = labelText;
      labelTaken = true;
      gotAny = true;
      rest = stripLeft(rest.slice(closeIndex + 1));
      continue;
    }
    const nameMatch = namePattern.exec(rest);
    if (nameMatch) {
      const name = nameMatch[1];
      if (lineNameMap.has(name)) {
        if (lineTaken) {
          warnings.push(`${lineNo}行目: 線種名が2回以上指定されている（${name}）。2回目以降をテキストの一部として扱う`);
          break;
        }
        lineStyle = lineNameMap.get(name)!;
        lineTaken = true;
      } else if (shapeNameMap.has(name)) {
        if (shapeTaken) {
          warnings.push(`${lineNo}行目: 形状名が2回以上指定されている（${name}）。2回目以降をテキストの一部として扱う`);
          break;
        }
        shape = shapeNameMap.get(name)!;
        shapeTaken = true;
      } else {
        warnings.push(`${lineNo}行目: 未知の線種名・形状名「${name};」（書き間違いの可能性）。テキストの一部として扱う`);
        break;
      }
      gotAny = true;
      rest = stripLeft(rest.slice(nameMatch[0].length));
      continue;
    }
    break;
  }
  return { label, lineStyle, shape, text: pyStrip(rest), color };
}

function parseEntries(raws: RawHeading[], genogramMode: boolean): { entries: Entry[]; warnings: string[] } {
  const entries: Entry[] = [];
  const warnings: string[] = [];
  for (const [lineNo, level, content] of raws) {
    let entry: Entry = { lineNo, level, label: null, lineStyle: null, shape: null, text: '', color: null };
    if (content !== '') entry = { lineNo, level, ...parseContent(content, genogramMode, lineNo, warnings) };
    entries.push(entry);
  }
  return { entries, warnings };
}

// ---------------------------------------------------------------------------
// Mermaid style lines shared by the diagram types (start of chapter 6)
// ---------------------------------------------------------------------------

function commonStyleLines(roots: TreeNode[]): string[] {
  const lines: string[] = [];
  for (const node of iterDfs(roots)) {
    const borderless = node.shape === 'borderless';
    if (node.color && borderless) lines.push(`style ${node.nodeId} fill:${node.color},stroke:none`);
    else if (node.color) lines.push(`style ${node.nodeId} fill:${node.color}`);
    else if (borderless) lines.push(`style ${node.nodeId} fill:none,stroke:none`);
  }
  return lines;
}

function appendSection(lines: string[], section: string[]): void {
  if (section.length) lines.push('', ...section);
}

function requireSingleRoot(roots: TreeNode[]): void {
  if (roots.length !== 1) throw new ConditionError(`ルートがちょうど1個であること（ルートが${roots.length}個ある）`);
}

type Generator = (roots: TreeNode[], opts: BlockOptions, ctx: BlockContext, typeId: string) => string[];

// ---------------------------------------------------------------------------
// hier-mind / hier-mindlabel (6.1, 6.2)
// ---------------------------------------------------------------------------

const mindmapDirectionLines: Record<string, string> = {
  TB: 'top to bottom direction', TD: 'top to bottom direction',
  LR: 'left to right direction', RL: 'right to left direction',
};

const generateMindmap: Generator = (roots, opts, ctx, typeId) => {
  requireSingleRoot(roots);
  const allNodes = iterDfs(roots);
  const hasLabel = allNodes.some(node => node.label);
  if (typeId === 'hier-mind' && hasLabel) {
    if (ctx.explicit) {
      ctx.warn(`${ctx.blockPrefix()}: hier-mind の入力にラベルが含まれるため、hier-mindlabel として生成する`);
    }
    typeId = 'hier-mindlabel';
  }

  let direction = opts.direction;
  if (direction === 'BT') {
    ctx.warn(`${ctx.blockPrefix()}: ${typeId}: PlantUML mindmapでは方向 BT はサポートされていない。TB として扱う`);
    direction = 'TB';
  }
  const directionLine = mindmapDirectionLines[direction];

  let lineStyle = opts.line;
  if (isArrowStyle(lineStyle)) {
    ctx.warn(`${ctx.blockPrefix()}: ${typeId}: PlantUML mindmapでは矢印を表現できない。`
      + `--line ${lineStyle} を ${baseLineStyle(lineStyle)} として扱う`);
    lineStyle = baseLineStyle(lineStyle);
  }

  if (allNodes.some(node => !(node.shape === null || node.shape === 'rounded' || node.shape === 'borderless'))) {
    ctx.warn(`${ctx.blockPrefix()}: ${typeId}: PlantUML mindmapでは枠の形状を表現できない。`
      + '形状の指定（無枠・角丸を除く）を無視する');
  }
  if (allNodes.some(node => node.lineStyle)) {
    ctx.warn(`${ctx.blockPrefix()}: ${typeId}: PlantUML mindmapでは節ごとの線種を変更できない。線種名の指定を無視する`);
  }
  if (roots[0].label) ctx.warn(`${roots[0].lineNo}行目: ${typeId}: ルートのラベルを無視する`);

  let padding: number;
  let margin: number;
  if (opts.layout === 'tight') [padding, margin] = [3, 2];
  else if (opts.layout === 'normal') [padding, margin] = [3, 5];
  else [padding, margin] = [5, 10];

  const lines = ['@startmindmap', '<style>', 'mindmapDiagram {', '  node {', '    RoundCorner 0',
    `    Padding ${padding}`, `    Margin ${margin}`, '  }'];
  for (const node of allNodes) {
    const rounded = node.shape === 'rounded';
    if (rounded || node.color) {
      lines.push(`  .${node.nodeId}Node {`);
      if (rounded) lines.push('    RoundCorner 8');
      if (node.color) lines.push(`    BackgroundColor ${node.color}`);
      lines.push('  }');
    }
  }
  if (lineStyle === 'dotted') lines.push('  arrow {', '    LineStyle 2-2', '  }');
  else if (lineStyle === 'thick') lines.push('  arrow {', '    LineThickness 4', '  }');
  lines.push('}', '</style>', directionLine);

  let altLabel: string;
  if (direction === 'LR' || direction === 'RL') altLabel = lineStyle === 'dotted' ? '…' : '-';
  else altLabel = lineStyle === 'dotted' ? ':' : '|';

  const nodeLine = (node: TreeNode, depth: number): string => {
    const stars = '*'.repeat(depth) + (node.shape === 'borderless' ? '_' : '');
    const suffix = (node.shape === 'rounded' || node.color) ? ` <<${node.nodeId}Node>>` : '';
    return `${stars} ${node.text}${suffix}`;
  };

  const emit = (node: TreeNode, depth: number): void => {
    lines.push(nodeLine(node, depth));
    const labeledGroup = node.children.some(child => child.label);
    for (const child of node.children) {
      if (labeledGroup) {
        lines.push('*'.repeat(depth + 1) + '_ ' + (child.label || altLabel));
        emit(child, depth + 2);
      } else {
        emit(child, depth + 1);
      }
    }
  };

  emit(roots[0], 1);
  lines.push('@endmindmap');
  return lines;
};

// ---------------------------------------------------------------------------
// hier-flow (6.3)
// ---------------------------------------------------------------------------

function warnReverseOrBidirectional(roots: TreeNode[], opts: BlockOptions, ctx: BlockContext, typeId: string): void {
  const used = isReverseOrBidirectional(opts.line)
    || iterDfs(roots).some(node => node.lineStyle && isReverseOrBidirectional(node.lineStyle));
  if (used) {
    ctx.warn(`${ctx.blockPrefix()}: ${typeId}: この図種では逆矢印・双方向矢印を表現できない。矢印を外した線種として扱う`);
  }
}

function effectiveLine(node: TreeNode, opts: BlockOptions, stripReverse: boolean): string {
  let style = node.lineStyle || opts.line;
  if (stripReverse && isReverseOrBidirectional(style)) style = baseLineStyle(style);
  return style;
}

const flowReverseDirection: Record<string, string> = { TB: 'BT', TD: 'BT', BT: 'TB', LR: 'RL', RL: 'LR' };

const generateHierFlow: Generator = (roots, opts, ctx, typeId) => {
  requireSingleRoot(roots);
  warnReverseOrBidirectional(roots, opts, ctx, typeId);

  const direction = opts.direction;
  const vertical = direction === 'TB' || direction === 'TD' || direction === 'BT';
  let padding = 8;
  let nodeSpacing = 30;
  let rankSpacing = 30;
  if (opts.layout === 'tight') {
    nodeSpacing = 15;
    rankSpacing = 15;
  } else if (opts.layout === 'spacyXY') {
    nodeSpacing = 50;
    rankSpacing = 50;
  } else if (opts.layout === 'spacyX') {
    if (vertical) nodeSpacing = 50;
    else rankSpacing = 50;
  } else if (opts.layout === 'spacyY') {
    if (vertical) rankSpacing = 50;
    else nodeSpacing = 50;
  } else if (opts.layout === 'spacyPadding') {
    padding = 16;
  }

  const reverse = opts.arrowDirection === 'reverse';
  const outDirection = reverse ? flowReverseDirection[direction] : direction;

  const lines = ['---', 'config:', '  flowchart:', `    padding: ${padding}`,
    `    nodeSpacing: ${nodeSpacing}`, `    rankSpacing: ${rankSpacing}`,
    '    diagramPadding: 5', '---'];
  if (opts.curve !== 'default') lines.push(`%%{init:{"flowchart":{"curve":"${opts.curve}"}}}%%`);
  lines.push(`flowchart ${outDirection}`);

  const defined = new Set<string>();
  const ref = (node: TreeNode): string => {
    if (defined.has(node.nodeId)) return node.nodeId;
    defined.add(node.nodeId);
    return shapeDef(node.nodeId, node.text, node.shape);
  };

  const root = roots[0];
  const edges = iterBfsEdges(roots);
  if (!edges.length) lines.push(ref(root));
  for (const [parent, child] of edges) {
    const style = effectiveLine(child, opts, true);
    let left: string;
    let right: string;
    if (reverse) {
      left = ref(child);
      right = ref(parent);
    } else {
      left = ref(parent);
      right = ref(child);
    }
    lines.push(flowEdge(left, right, style, child.label));
  }
  appendSection(lines, commonStyleLines(roots));
  return lines;
};

// ---------------------------------------------------------------------------
// Level coordinates for --layout tight (10.1)
// ---------------------------------------------------------------------------

function tightLevelCoords(roots: TreeNode[], depth: number): [Record<number, number>, number] {
  const labeledLevels = new Set<number>();
  for (const node of iterDfs(roots)) if (node.label && node.level >= 2) labeledLevels.add(node.level);
  const coords: Record<number, number> = { 1: 1 };
  for (let level = 1; level < depth; level++) {
    const gap = labeledLevels.has(level + 1) ? 1 : 0;
    coords[level + 1] = coords[level] + 1 + gap;
  }
  return [coords, coords[depth]];
}

// ---------------------------------------------------------------------------
// hier-block (6.4, 10.2-10.4)
// ---------------------------------------------------------------------------

const generateHierBlock: Generator = (roots, opts) => {
  requireSingleRoot(roots);
  const root = roots[0];
  const depth = maxLevel(roots);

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

  const layout = opts.layout;
  const spacyX = layout === 'spacyX' || layout === 'spacyXY';
  const spacyY = layout === 'spacyY' || layout === 'spacyXY';
  const tight = layout === 'tight';
  const [tightCoords, tightTotal] = tightLevelCoords(roots, depth);
  const direction = opts.direction === 'TD' ? 'TB' : opts.direction;

  let width: number;
  let rowCount: number;
  let cellOf: (node: TreeNode) => [number, number];
  if (direction === 'TB' || direction === 'BT') {
    width = spacyX ? 2 * leafCount - 1 : leafCount;
    if (tight) rowCount = tightTotal;
    else if (spacyY) rowCount = 3 * depth - 2;
    else rowCount = 2 * depth - 1;
    cellOf = (node) => {
      const pos = positions.get(node.nodeId)!;
      const col = spacyX ? 2 * pos - 1 : pos;
      const level = node.level;
      let row: number;
      if (tight) row = tightCoords[level];
      else if (spacyY) row = 3 * level - 2;
      else row = 2 * level - 1;
      if (direction === 'BT') row = rowCount + 1 - row;
      return [row, col];
    };
  } else {
    if (tight) width = tightTotal;
    else if (spacyX) width = 3 * depth - 2;
    else width = 2 * depth - 1;
    rowCount = spacyY ? 2 * leafCount - 1 : leafCount;
    cellOf = (node) => {
      const pos = positions.get(node.nodeId)!;
      const row = spacyY ? 2 * pos - 1 : pos;
      const level = node.level;
      let col: number;
      if (tight) col = tightCoords[level];
      else if (spacyX) col = 3 * level - 2;
      else col = 2 * level - 1;
      if (direction === 'RL') col = width + 1 - col;
      return [row, col];
    };
  }

  const cellMap = new Map<string, string>();
  for (const node of iterDfs(roots)) {
    const [row, col] = cellOf(node);
    cellMap.set(cellKey(row, col), shapeDef(node.nodeId, node.text, node.shape));
  }

  const lines: string[] = [];
  if (layout === 'spacyPadding') lines.push(...blockFrontmatter);
  lines.push('block', `columns ${width}`);
  lines.push(...renderGrid(cellMap, rowCount, width));
  const reverse = opts.arrowDirection === 'reverse';
  const edgeLines = iterBfsEdges(roots).map(([parent, child]) =>
    blockEdge(parent.nodeId, child.nodeId, effectiveLine(child, opts, false), child.label, reverse));
  appendSection(lines, edgeLines);
  appendSection(lines, commonStyleLines(roots));
  return lines;
};

// ---------------------------------------------------------------------------
// fishBone (7)
// ---------------------------------------------------------------------------

const generateFishBone: Generator = (roots) => {
  requireSingleRoot(roots);
  const lines = ['ishikawa-beta'];
  for (const node of iterDfs(roots)) lines.push('  '.repeat(node.level) + node.text);
  return lines;
};

// ---------------------------------------------------------------------------
// pie (8.1)
// ---------------------------------------------------------------------------

const numberPattern = /^[0-9]+(\.[0-9]+)?$/;

/** Splits at the last ':'; returns [name, number] when the right side is a number. */
function splitNameNumber(text: string): [string, string] | null {
  const index = text.lastIndexOf(':');
  if (index < 0) return null;
  const name = pyStrip(text.slice(0, index));
  const number = pyStrip(text.slice(index + 1));
  if (!numberPattern.test(number)) return null;
  return [name, number];
}

const generatePie: Generator = (roots, _opts, ctx) => {
  requireSingleRoot(roots);
  const root = roots[0];
  if (!root.children.length) throw new ConditionError('レベル2の節が1個以上あること');
  const slices: Array<[string, string, string | null]> = [];
  for (const child of root.children) {
    if (child.children.length) {
      throw new ConditionError(`レベル3以上が存在しないこと（${child.children[0].lineNo}行目）`);
    }
    const parsed = splitNameNumber(child.text);
    if (parsed === null || parsed[0] === '') {
      throw new ConditionError(`全レベル2節が「名称:数値」形式であること（${child.lineNo}行目）`);
    }
    slices.push([parsed[0], parsed[1], child.color]);
  }
  if (slices.length >= 13) {
    ctx.warn(`${ctx.blockPrefix()}: pie: スライスが${slices.length}個ある。`
      + '色は12個目まで割り当て、13個目以降の色指定は無視する');
  }
  const themeItems: string[] = [];
  slices.forEach(([, , color], index) => {
    if (color && index + 1 <= 12) themeItems.push(`"pie${index + 1}":"${color}"`);
  });
  themeItems.push('"pieOpacity":1');
  const lines = ['%%{init: {"theme":"base","themeVariables":{'];
  themeItems.forEach((item, index) => lines.push('  ' + item + (index < themeItems.length - 1 ? ',' : '')));
  lines.push('}}}%%');
  lines.push('pie showData');
  lines.push(`title ${root.text}`);
  for (const [name, number] of slices) lines.push(`"${quoteText(name)}" : ${number}`);
  return lines;
};

// ---------------------------------------------------------------------------
// venn (8.2)
// ---------------------------------------------------------------------------

const vennLevel2Sets: ReadonlyArray<readonly [number, number]> = [[1, 2], [1, 3], [2, 3]];

const generateVenn: Generator = (roots) => {
  const counts: Record<number, number> = { 1: 0, 2: 0, 3: 0 };
  const body: string[] = [];
  const styles: string[] = [];
  for (const node of iterDfs(roots)) {
    if (node.level > 3) throw new ConditionError(`レベルは3以下であること（${node.lineNo}行目）`);
    const parsed = splitNameNumber(node.text);
    let name: string;
    let number: string | null;
    if (parsed === null) [name, number] = [pyStrip(node.text), null];
    else [name, number] = parsed;
    if (name === '') throw new ConditionError(`全節の名称が空でないこと（${node.lineNo}行目）`);
    counts[node.level] += 1;
    const index = counts[node.level];
    let region: string;
    let line: string;
    if (node.level === 1) {
      if (index > 3) throw new ConditionError(`レベル1は高々3個であること（${node.lineNo}行目）`);
      region = `N${index}`;
      line = `  set ${region}["${quoteText(name)}"]`;
    } else if (node.level === 2) {
      if (index > 3) throw new ConditionError(`レベル2は高々3個であること（${node.lineNo}行目）`);
      const sets = vennLevel2Sets[index - 1];
      if (counts[1] < Math.max(...sets)) {
        throw new ConditionError(`対応集合の出現: ${index}番目のレベル2には集合 N${sets[0]}・N${sets[1]} `
          + `がその前に出現していること（${node.lineNo}行目）`);
      }
      region = `N${sets[0]},N${sets[1]}`;
      line = `  union ${region}["${quoteText(name)}"]`;
    } else {
      if (index > 1) throw new ConditionError(`レベル3は高々1個であること（${node.lineNo}行目）`);
      if (counts[1] < 3) {
        throw new ConditionError('対応集合の出現: レベル3には集合 N1・N2・N3 が'
          + `その前に出現していること（${node.lineNo}行目）`);
      }
      region = 'N1,N2,N3';
      line = `  union ${region}["${quoteText(name)}"]`;
    }
    if (number !== null) line += `:${number}`;
    body.push(line);
    if (node.color) styles.push(`  style ${region} fill:${node.color}`);
  }
  if (counts[1] < 1) throw new ConditionError('レベル1は1個以上であること');
  const lines = ['venn-beta', ...body];
  appendSection(lines, styles);
  return lines;
};

// ---------------------------------------------------------------------------
// table types (8.3)
// ---------------------------------------------------------------------------

const generateTable: Generator = (roots, _opts, _ctx, typeId) => {
  if (!roots.length) throw new ConditionError('ルートが1個以上あること');
  let rows: string[][] = [];
  for (const root of roots) {
    for (const child of root.children) {
      if (child.children.length) {
        throw new ConditionError(`レベル3以上が存在しないこと（${child.children[0].lineNo}行目）`);
      }
    }
    rows.push([root.text, ...root.children.map(child => child.text)]);
  }
  rows = rows.map(row => row.map(cell => (cell.replace(/[ \t]/g, '') === '' ? fullWidthSpace : cell)));

  const boldColumn = /^[0-9]$/.test(typeId.slice(5, 6)) ? Number(typeId[5]) : null;
  const centering = typeId.endsWith('c');

  const columnWidths = new Map<number, number>();
  for (const row of rows) {
    row.forEach((cell, index) => {
      columnWidths.set(index + 1, Math.max(columnWidths.get(index + 1) ?? 0, displayWidth(cell)));
    });
  }

  const lines = ['@startsalt', '{#'];
  rows.forEach((row, rowIndex) => {
    const cellStrings: string[] = [];
    row.forEach((cell, index) => {
      const col = index + 1;
      let text = cell;
      if (boldColumn !== null && (rowIndex === 0 || col === boldColumn)) text = `<b>${text}</b>`;
      if (centering) {
        const pad = columnWidths.get(col)! - displayWidth(cell);
        const quarter = Math.floor(pad / 2);
        const left = Math.floor(quarter / 2);
        let right = quarter - left;
        if (col === row.length) right = 0;
        text = fullWidthSpace.repeat(left) + text + fullWidthSpace.repeat(right);
      }
      cellStrings.push(text);
    });
    lines.push('| ' + cellStrings.join(' | '));
  });
  lines.push('}', '@endsalt');
  return lines;
};

// ---------------------------------------------------------------------------
// struct-flow (10.5-10.7)
// ---------------------------------------------------------------------------

const generateStructFlow: Generator = (roots, opts, ctx, typeId) => {
  if (!roots.length) throw new ConditionError('ルートが1個以上あること');
  warnReverseOrBidirectional(roots, opts, ctx, typeId);
  const depth = maxLevel(roots);
  const layout = opts.layout;
  const spacyX = layout === 'spacyX' || layout === 'spacyXY';
  const spacyY = layout === 'spacyY' || layout === 'spacyXY';
  const [tightCoords, tightTotal] = tightLevelCoords(roots, depth);
  let width: number;
  if (layout === 'tight') width = tightTotal;
  else if (spacyX) width = 3 * depth - 2;
  else width = 2 * depth - 1;

  const colOf = (level: number): number => {
    if (layout === 'tight') return tightCoords[level];
    if (spacyX) return 3 * level - 2;
    return 2 * level - 1;
  };

  const groups: Array<Array<Map<number, string>>> = [];
  for (const root of roots) {
    const groupRows: Array<Map<number, string>> = [];
    const walk = (node: TreeNode, newRow: boolean): void => {
      if (newRow) groupRows.push(new Map());
      groupRows[groupRows.length - 1].set(colOf(node.level), shapeDef(node.nodeId, node.text, node.shape));
      node.children.forEach((child, index) => walk(child, index !== 0));
    };
    walk(root, true);
    groups.push(groupRows);
  }

  const lines: string[] = [];
  if (layout === 'spacyPadding') lines.push(...blockFrontmatter);
  lines.push('block', `columns ${width}`);
  const fullSpace = spaceToken(width);
  groups.forEach((groupRows, groupIndex) => {
    if (groupIndex > 0) {
      lines.push('');
      if (spacyY) lines.push(fullSpace);
    }
    groupRows.forEach((rowCells, rowIndex) => {
      if (rowIndex > 0 && spacyY) lines.push(fullSpace);
      const cells: Array<string | undefined> = [];
      for (let col = 1; col <= width; col++) cells.push(rowCells.get(col));
      lines.push(renderRow(cells));
    });
  });

  const edgeLines: string[] = [];
  const walkEdges = (node: TreeNode): void => {
    node.children.forEach((child, index) => {
      const source = (child.label !== null || index === 0) ? node : node.children[index - 1];
      const style = effectiveLine(child, opts, true);
      edgeLines.push(blockEdge(source.nodeId, child.nodeId, style, child.label));
      walkEdges(child);
    });
  };

  roots.forEach((root, rootIndex) => {
    if (rootIndex > 0) {
      if (edgeLines.length) edgeLines.push('');
      const style = effectiveLine(root, opts, true);
      edgeLines.push(blockEdge(roots[rootIndex - 1].nodeId, root.nodeId, style, null));
    }
    walkEdges(root);
  });
  appendSection(lines, edgeLines);
  appendSection(lines, commonStyleLines(roots));
  return lines;
};

// ---------------------------------------------------------------------------
// quadrant (9)
// ---------------------------------------------------------------------------

/** `formatCoord` for a value given in hundredths (25 -> '0.25', 40 -> '0.4'). */
function formatHundredths(value: number): string {
  if (value % 10 === 0) return `${Math.floor(value / 100)}.${Math.floor((value % 100) / 10)}`;
  return `${Math.floor(value / 100)}.${String(value % 100).padStart(2, '0')}`;
}

const generateQuadrant: Generator = (roots) => {
  if (roots.length !== 2) throw new ConditionError(`ルートがちょうど2個であること（ルートが${roots.length}個ある）`);
  for (const root of roots) {
    if (root.children.length !== 2) {
      throw new ConditionError(`レベル2の節が各ルートにちょうど2個であること（${root.lineNo}行目）`);
    }
    for (const child of root.children) {
      if (!(child.children.length >= 1 && child.children.length <= 9)) {
        throw new ConditionError(`レベル3の節が各レベル2節に1個以上9個以下であること（${child.lineNo}行目）`);
      }
      for (const grandChild of child.children) {
        if (grandChild.children.length) {
          throw new ConditionError(`レベル4以上が存在しないこと（${grandChild.children[0].lineNo}行目）`);
        }
      }
    }
  }
  const [first, second] = roots;
  const quadrantOf: Record<number, TreeNode> = {
    3: first.children[0], 2: first.children[1],
    4: second.children[0], 1: second.children[1],
  };
  const lines: string[] = [];
  if ([1, 2, 3, 4].some(k => quadrantOf[k].color)) {
    lines.push('---', 'config:', '  themeVariables:');
    for (const k of [1, 2, 3, 4]) {
      if (quadrantOf[k].color) lines.push(`    quadrant${k}Fill: "${quadrantOf[k].color}"`);
    }
    lines.push('---');
  }
  lines.push('quadrantChart');
  lines.push(`  x-axis "${quoteText(first.text)}" --> "${quoteText(second.text)}"`);
  lines.push(`  y-axis "${quoteText(first.children[0].text)}" --> "${quoteText(first.children[1].text)}"`);
  for (const k of [1, 2, 3, 4]) lines.push(`  quadrant-${k} "${quoteText(quadrantOf[k].children[0].text)}"`);
  roots.forEach((root, rootIndex) => {
    const xValue = rootIndex === 0 ? 25 : 75;
    root.children.forEach((child, childIndex) => {
      const baseY = childIndex === 0 ? 40 : 90;
      child.children.slice(1).forEach((point, offset) => {
        const yValue = baseY - 5 * offset;
        lines.push(`  "${quoteText(point.text)}": [${formatHundredths(xValue)}, ${formatHundredths(yValue)}] radius:0`);
      });
    });
  });
  return lines;
};

// ---------------------------------------------------------------------------
// star (10.8-10.10)
// ---------------------------------------------------------------------------

type StarCell = [col: number, row: number];

/** Maps the values with blocks (and 0) to consecutive integers, keeping 0 at 0. */
function compactAxis(values: number[]): Map<number, number> {
  const ordered = [...new Set([...values, 0])].sort((a, b) => a - b);
  const zeroIndex = ordered.indexOf(0);
  return new Map(ordered.map((value, index) => [value, index - zeroIndex]));
}

function expandAxis(values: number[], allValues: number[]): number[] {
  const present = [...new Set([...allValues, 0])];
  return values.map((value) => {
    if (value > 0) return value + present.filter(q => q > 0 && q <= value).length;
    if (value < 0) return value - present.filter(q => q >= value && q < 0).length;
    return 0;
  });
}

function computeStarCells(children: TreeNode[], degree: number, layout: string): StarCell[] {
  const count = children.length;
  let cells: StarCell[] | null = null;
  for (let scale = 1; scale <= gridMaxScale; scale++) {
    const candidate: StarCell[] = [];
    for (let index = 1; index <= count; index++) {
      const theta = (degree + 360 * (index - 1) / count) * (Math.PI / 180);
      const col = roundHalfAway(Math.sin(theta) * gridScaleX * scale);
      const row = roundHalfAway(-Math.cos(theta) * gridScaleY * scale);
      candidate.push([col, row]);
    }
    const unique = new Set(candidate.map(([col, row]) => cellKey(row, col)));
    if (unique.size === count && !unique.has(cellKey(0, 0))) {
      cells = candidate;
      break;
    }
  }
  if (cells === null) throw new ConditionError(`拡大率 m が ${gridMaxScale} を超えても配置が得られない（10.9.1）`);

  // Step 2: remove rows / columns without blocks
  const colMap = compactAxis(cells.map(([col]) => col));
  const rowMap = compactAxis(cells.map(([, row]) => row));
  cells = cells.map(([col, row]): StarCell => [colMap.get(col)!, rowMap.get(row)!]);

  // Step 3: space for line labels
  let kUp = 0;
  let kDown = 0;
  let gapLeft = 0;
  let gapRight = 0;
  const upCandidates: number[] = [];
  const downCandidates: number[] = [];
  children.forEach((child, index) => {
    if (child.label === null) return;
    const [col, row] = cells![index];
    if (row === 0) {
      if (col < 0) gapLeft = 1;
      else if (col > 0) gapRight = 1;
    } else if (Math.abs(row) >= Math.abs(col)) {
      if (row < 0) upCandidates.push(-row);
      else downCandidates.push(row);
    }
  });
  if (upCandidates.length) kUp = Math.min(...upCandidates);
  if (downCandidates.length) kDown = Math.min(...downCandidates);
  cells = cells.map(([col, row]): StarCell => {
    if (row === 0) {
      if (col < 0) col -= gapLeft;
      else if (col > 0) col += gapRight;
    } else if (kUp >= 1 && row <= -kUp) {
      row -= 1;
    } else if (kDown >= 1 && row >= kDown) {
      row += 1;
    }
    return [col, row];
  });

  // Step 4: space between blocks
  if (layout === 'spacyX' || layout === 'spacyXY') {
    const cols = cells.map(([col]) => col);
    const newCols = expandAxis(cols, cols);
    cells = cells.map(([, row], index): StarCell => [newCols[index], row]);
  }
  if (layout === 'spacyY' || layout === 'spacyXY') {
    const rows = cells.map(([, row]) => row);
    const newRows = expandAxis(rows, rows);
    cells = cells.map(([col], index): StarCell => [col, newRows[index]]);
  }
  return cells;
}

const generateStar: Generator = (roots, opts) => {
  requireSingleRoot(roots);
  const root = roots[0];
  if (!root.children.length) throw new ConditionError('レベル2の節が1個以上あること');
  for (const child of root.children) {
    if (child.children.length) {
      throw new ConditionError(`レベル3以上が存在しないこと（${child.children[0].lineNo}行目）`);
    }
  }
  const cells = computeStarCells(root.children, opts.degree, opts.layout);
  const allCells: StarCell[] = [[0, 0], ...cells];
  const minCol = Math.min(...allCells.map(([col]) => col));
  const maxCol = Math.max(...allCells.map(([col]) => col));
  const minRow = Math.min(...allCells.map(([, row]) => row));
  const maxRow = Math.max(...allCells.map(([, row]) => row));
  const width = maxCol - minCol + 1;
  const cellMap = new Map<string, string>();
  cellMap.set(cellKey(0 - minRow + 1, 0 - minCol + 1), shapeDef(root.nodeId, root.text, root.shape));
  root.children.forEach((child, index) => {
    const [col, row] = cells[index];
    cellMap.set(cellKey(row - minRow + 1, col - minCol + 1), shapeDef(child.nodeId, child.text, child.shape));
  });

  const lines: string[] = [];
  if (opts.layout === 'spacyPadding') lines.push(...blockFrontmatter);
  lines.push('block', `columns ${width}`);
  lines.push(...renderGrid(cellMap, maxRow - minRow + 1, width));
  const reverse = opts.arrowDirection === 'reverse';
  const edgeLines = root.children.map(child =>
    blockEdge(root.nodeId, child.nodeId, effectiveLine(child, opts, false), child.label, reverse));
  appendSection(lines, edgeLines);
  appendSection(lines, commonStyleLines(roots));
  return lines;
};

// ---------------------------------------------------------------------------
// genogram (10.11)
// ---------------------------------------------------------------------------

const genderMap = new Map<string, string>([['m', 'm'], ['ｍ', 'm'], ['f', 'f'], ['ｆ', 'f'], ['q', 'q'], ['ｑ', 'q']]);
const genderShape: Record<string, string> = { m: 'rect', f: 'trap-b', q: 'circle' };
const separatorPattern = /[&＆](結婚|離婚)/g;

class Person {
  deceased = false;
  emphasis = false;
  principal = false;
  nodeId = '';

  constructor(readonly gender: string, readonly displayText: string, readonly textless: boolean) {}

  definition(): string {
    return shapeDef(this.nodeId, this.displayText, genderShape[this.gender]);
  }

  styleLine(): string | null {
    if (this.deceased && this.emphasis) return `style ${this.nodeId} fill:#000,color:#fff,stroke-width:3px`;
    if (this.deceased) return `style ${this.nodeId} fill:#000,color:#fff`;
    if (this.principal && this.emphasis) return `style ${this.nodeId} fill:#ff0,stroke-width:9px`;
    if (this.principal) return `style ${this.nodeId} stroke-width:9px`;
    if (this.emphasis) return `style ${this.nodeId} fill:#ff0,stroke-width:3px`;
    return null;
  }
}

function parsePerson(text: string, lineNo: number): Person {
  text = stripBlank(text);
  if (text === '' || !genderMap.has(text[0])) {
    throw new ConditionError(`${lineNo}行目: 人物「${text}」が性別記号（m / f / q）で始まらない`);
  }
  const gender = genderMap.get(text[0])!;
  const namePart = stripBlank(text.slice(1));
  const textless = namePart === '' || (namePart.length === 1 && genderMap.get(namePart) === gender);
  const person = new Person(gender, textless ? fullWidthSpace : namePart, textless);
  if (!textless) {
    const display = namePart;
    person.deceased = display.startsWith('亡');
    person.emphasis = display.endsWith('＊');
    let core = person.emphasis ? display.slice(0, -1) : display;
    core = core.split('\\n')[0];
    person.principal = core === '本人';
  }
  return person;
}

class Household {
  readonly left: Person;
  readonly right: Person | null;
  readonly divorce: boolean = false;
  readonly couple: boolean;
  readonly mainIsLeft: boolean;
  readonly main: Person;
  readonly spouse: Person | null;
  readonly marriageId: string | null;
  readonly anchorId: string;
  children: Household[] = [];
  readonly extent: number;
  width = 0;
  anchor = 0;
  childBases: number[] = [];
  mainCol = 0;

  constructor(readonly node: TreeNode) {
    const matches = [...node.text.matchAll(separatorPattern)];
    if (matches.length > 1) {
      throw new ConditionError(`${node.lineNo}行目: 1つの節に区切り（&結婚 / &離婚）が`
        + `${matches.length}個ある（高々1個であること）`);
    }
    const nodeId = node.nodeId;
    if (matches.length) {
      const match = matches[0];
      this.left = parsePerson(node.text.slice(0, match.index), node.lineNo);
      this.right = parsePerson(node.text.slice(match.index! + match[0].length), node.lineNo);
      this.divorce = match[1] === '離婚';
      this.couple = true;
      this.mainIsLeft = !(this.left.textless && !this.right.textless);
      this.main = this.mainIsLeft ? this.left : this.right;
      this.spouse = this.mainIsLeft ? this.right : this.left;
      this.main.nodeId = nodeId;
      this.spouse.nodeId = nodeId + 's';
      this.marriageId = 'M' + nodeId.slice(1);
      this.anchorId = this.marriageId;
    } else {
      this.left = parsePerson(node.text, node.lineNo);
      this.right = null;
      this.couple = false;
      this.mainIsLeft = true;
      this.main = this.left;
      this.spouse = null;
      this.main.nodeId = nodeId;
      this.marriageId = null;
      this.anchorId = nodeId;
    }
    this.extent = this.couple ? 1 : 0;
  }

  marriageDefinition(): string {
    return this.divorce ? `${this.marriageId}(("//"))` : `${this.marriageId}((" "))`;
  }
}

function layoutHousehold(house: Household): void {
  for (const child of house.children) layoutHousehold(child);
  const extent = house.extent;
  const kids = house.children;
  let bases: number[];
  let total: number;
  let anchor: number;
  if (kids.length) {
    bases = [];
    total = 0;
    for (const child of kids) {
      bases.push(total);
      total += child.width;
    }
    const last = kids.length - 1;
    anchor = Math.floor((bases[0] + kids[0].mainCol + bases[last] + kids[last].mainCol) / 2);
  } else {
    bases = [];
    total = 0;
    anchor = extent;
  }
  const shift = Math.max(0, extent - anchor);
  bases = bases.map(base => base + shift);
  anchor += shift;
  const width = kids.length ? Math.max(total + shift, anchor + extent + 1) : 2 * extent + 1;
  house.childBases = bases;
  house.anchor = anchor;
  house.width = width;
  if (house.couple) house.mainCol = house.mainIsLeft ? anchor - 1 : anchor + 1;
  else house.mainCol = anchor;
}

const genogramSpacers: Record<string, number> = {
  tight: 0, normal: 1, spacyX: 1, spacyY: 2, spacyXY: 2, spacyPadding: 1,
};

const generateGenogram: Generator = (roots, opts) => {
  requireSingleRoot(roots);

  const build = (node: TreeNode): Household => {
    const house = new Household(node);
    house.children = node.children.map(build);
    return house;
  };

  const rootHouse = build(roots[0]);
  layoutHousehold(rootHouse);

  const placements: Array<[level: number, col: number, definition: string]> = [];
  const place = (house: Household, base: number): void => {
    const level = house.node.level;
    const anchorCol = base + house.anchor + 1;
    if (house.couple) {
      placements.push([level, anchorCol - 1, house.left.definition()]);
      placements.push([level, anchorCol, house.marriageDefinition()]);
      placements.push([level, anchorCol + 1, house.right!.definition()]);
    } else {
      placements.push([level, anchorCol, house.main.definition()]);
    }
    house.children.forEach((child, index) => place(child, base + house.childBases[index]));
  };

  place(rootHouse, 0);
  const gridWidth = rootHouse.width;
  const depth = Math.max(...placements.map(([level]) => level));

  const layout = opts.layout;
  const spacers = genogramSpacers[layout];
  const doubleCols = layout === 'spacyX' || layout === 'spacyXY';
  const width = doubleCols ? 2 * gridWidth - 1 : gridWidth;

  const rowsByLevel = new Map<number, Map<number, string>>();
  for (const [level, col, definition] of placements) {
    const outCol = doubleCols ? 2 * col - 1 : col;
    if (!rowsByLevel.has(level)) rowsByLevel.set(level, new Map());
    rowsByLevel.get(level)!.set(outCol, definition);
  }

  const lines: string[] = [];
  if (layout === 'spacyPadding') lines.push(...blockFrontmatter);
  lines.push('block', `columns ${width}`);
  for (let level = 1; level <= depth; level++) {
    if (level > 1) for (let i = 0; i < spacers; i++) lines.push(spaceToken(width));
    const rowCells = rowsByLevel.get(level) ?? new Map<number, string>();
    const cells: Array<string | undefined> = [];
    for (let col = 1; col <= width; col++) cells.push(rowCells.get(col));
    lines.push(renderRow(cells));
  }

  const internalEdges = (house: Household): string[] => {
    if (!house.couple) return [];
    return [`${house.main.nodeId} --- ${house.marriageId}`, `${house.marriageId} --- ${house.spouse!.nodeId}`];
  };

  const edgeLines = internalEdges(rootHouse);
  const queue = [rootHouse];
  for (let index = 0; index < queue.length; index++) {
    const parent = queue[index];
    for (const child of parent.children) {
      edgeLines.push(`${parent.anchorId} --- ${child.main.nodeId}`);
      edgeLines.push(...internalEdges(child));
      queue.push(child);
    }
  }
  appendSection(lines, edgeLines);

  const styleLines: string[] = [];
  const collectStyles = (house: Household): void => {
    for (const person of [house.main, house.spouse]) {
      if (person !== null) {
        const styleLine = person.styleLine();
        if (styleLine) styleLines.push(styleLine);
      }
    }
    if (house.couple) styleLines.push(`style ${house.marriageId} fill:${house.divorce ? '#fff' : '#000'}`);
    for (const child of house.children) collectStyles(child);
  };
  collectStyles(rootHouse);
  appendSection(lines, styleLines);
  return lines;
};

// ---------------------------------------------------------------------------
// Blocks
// ---------------------------------------------------------------------------

const generators: Record<string, Generator> = {
  'hier-mind': generateMindmap,
  'hier-mindlabel': generateMindmap,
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
for (const tableType of tableTypeIds) generators[tableType] = generateTable;

/** A heading2diagram block of the document. */
interface Block {
  startLine: number;
  /** Block options (what follows `heading2diagram` on the opening fence). */
  options: string;
  /** [line number, line] */
  body: Array<[number, string]>;
}

/** One diagram generated from a block. */
export interface HeadingDiagram {
  /** Type actually generated (hier-mind may become hier-mindlabel). */
  typeId: string;
  language: 'mermaid' | 'plantuml';
  /** Diagram source (the content of the fenced block). */
  code: string;
}

/**
 * `processBlock`: the diagrams that replace the block. Warnings go to `ctx`
 * (created with the block's line number); throws BlockError.
 */
function processBlock(block: Block, log: string[]): { diagrams: HeadingDiagram[]; warnings: string[] } {
  const startLine = block.startLine;
  let opts: BlockOptions;
  try {
    opts = parseBlockOptions(block.options);
  } catch (exc) {
    if (exc instanceof BlockOptionError) {
      throw new BlockError(`${startLine}行目のheading2diagramブロック: ブロックオプションのエラー: ${exc.message}`);
    }
    throw exc;
  }

  const explicit = Boolean(opts.types && opts.types.length);
  const ctx = new BlockContext(startLine, explicit, log);
  const fail = (message: string): never => {
    throw new BlockError(message, ctx.warnings);
  };
  const raws = scanHeadingLines(block.body, ctx);

  const targetTypes = explicit ? [...opts.types!] : [...defaultTypeIds];
  const needsNormalParse = targetTypes.some(typeId => typeId !== 'genogram');
  const needsGenogram = targetTypes.includes('genogram');

  const { entries, warnings: normalWarnings } = parseEntries(raws, false);
  if (needsNormalParse) for (const message of normalWarnings) ctx.warn(message);
  let genogramEntries: Entry[] | null = null;
  if (needsGenogram) {
    const parsed = parseEntries(raws, true);
    genogramEntries = parsed.entries;
    for (const message of parsed.warnings) ctx.warn(message);
  }

  const validEntries = needsNormalParse ? entries : genogramEntries!;
  if (!validEntries.some(entry => entry.text !== '')) fail(`${startLine}行目のheading2diagramブロック: 有効な見出し行が1行も無い`);

  if (targetTypes.some(typeId => !tableTypeIds.includes(typeId))) {
    for (const entry of entries) {
      if (entry.text === '') {
        ctx.warn(`${entry.lineNo}行目: 内容（テキスト）が空の見出し行である`
          + '（table系以外の図種では無視し、table系では空セルとして扱う）');
      }
    }
  }

  const trees = new Map<string, TreeNode[]>();
  const getTree = (kind: string): TreeNode[] => {
    if (!trees.has(kind)) {
      if (kind === 'table') trees.set(kind, buildTree(entries, true, ctx));
      else if (kind === 'genogram') trees.set(kind, buildTree(genogramEntries!, false, ctx));
      else trees.set(kind, buildTree(entries, false, ctx));
    }
    return trees.get(kind)!;
  };

  if (!explicit) {
    const hasLabel = iterDfs(getTree('normal')).some(node => node.label);
    if (hasLabel) targetTypes[0] = 'hier-mindlabel';
  }

  const diagrams: HeadingDiagram[] = [];
  const errors: string[] = [];
  for (const typeId of targetTypes) {
    let roots: TreeNode[];
    if (tableTypeIds.includes(typeId)) roots = getTree('table');
    else if (typeId === 'genogram') roots = getTree('genogram');
    else roots = getTree('normal');
    let bodyLines: string[];
    try {
      bodyLines = generators[typeId](roots, opts, ctx, typeId);
    } catch (exc) {
      if (!(exc instanceof ConditionError)) throw exc;
      const message = `${startLine}行目のheading2diagramブロック: 図種 ${typeId} の入力条件違反: ${exc.message}`;
      if (explicit) errors.push(message);
      else ctx.warn(message + '。この図種をスキップする');
      continue;
    }
    const generatedType = typeId === 'hier-mind' && iterDfs(roots).some(node => node.label) ? 'hier-mindlabel' : typeId;
    diagrams.push({
      typeId: generatedType,
      language: plantumlTypeIds.has(typeId) ? 'plantuml' : 'mermaid',
      code: bodyLines.join('\n'),
    });
  }

  if (errors.length) fail(errors.join('\n'));
  if (!diagrams.length) fail(`${startLine}行目のheading2diagramブロック: 生成できた図種が1つも無い`);
  return { diagrams, warnings: ctx.warnings };
}

/** The lines that replace a block in the output document. */
function replacementLines(diagrams: HeadingDiagram[]): string[] {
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

const openFencePattern = /^(`{3,}|~{3,})([\s\S]*)$/;
const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Splits the input lines into lines copied unchanged (string) and blocks. */
function scanDocument(lines: string[], log: string[]): Array<string | Block> {
  const segments: Array<string | Block> = [];
  let index = 0;
  const total = lines.length;
  while (index < total) {
    const line = lines[index];
    const match = openFencePattern.exec(line);
    if (match && !(match[1][0] === '`' && match[2].includes('`'))) {
      const fenceChar = match[1][0];
      const fenceCount = match[1].length;
      const info = match[2];
      const closePattern = new RegExp('^' + escapeRegExp(fenceChar) + '{' + fenceCount + ',}[ \\t]*$');
      let endIndex: number | null = null;
      for (let j = index + 1; j < total; j++) {
        if (closePattern.test(lines[j])) {
          endIndex = j;
          break;
        }
      }
      let bodyEnd: number;
      let nextIndex: number;
      if (endIndex === null) {
        log.push(`warning: ${index + 1}行目: コードブロックの終了フェンス行が無いままファイル末尾に達した。`
          + 'ファイル末尾までを本文とする');
        bodyEnd = total;
        nextIndex = total;
      } else {
        bodyEnd = endIndex;
        nextIndex = endIndex + 1;
      }
      const stripped = stripBlank(info);
      const isTarget = stripped === 'heading2diagram' || /^heading2diagram[ \t]/.test(stripped);
      if (isTarget) {
        const body: Array<[number, string]> = [];
        for (let j = index + 1; j < bodyEnd; j++) body.push([j + 1, lines[j]]);
        segments.push({ startLine: index + 1, options: stripped.slice('heading2diagram'.length), body });
      } else {
        segments.push(...lines.slice(index, nextIndex));
      }
      index = nextIndex;
      continue;
    }
    segments.push(line);
    index += 1;
  }
  return segments;
}

/** `content.split('\n')` without the empty last element (after universal-newline translation). */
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
  /** Warnings of this block, numbered like the file. */
  warnings: string[];
  /** Errors of this block, numbered like the file (one per line), or null. */
  error: string | null;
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
 * the CLI reads its input file (universal newlines; a BOM is kept). Every
 * block is converted and every error is reported; on error nothing is output.
 */
export function runHeading2Diagram(markdown: string): HeadingDiagramRun {
  const log: string[] = [];
  const lines = splitLines(markdown.replace(/\r\n?/g, '\n'));
  const segments = scanDocument(lines, log);
  const outputLines: string[] = [];
  const blocks: HeadingDocumentBlock[] = [];
  let hasError = false;
  for (const segment of segments) {
    if (typeof segment === 'string') {
      outputLines.push(segment);
      continue;
    }
    const entry: HeadingDocumentBlock = {
      startLineNo: segment.startLine,
      optionString: segment.options,
      source: segment.body.map(([, line]) => line).join('\n'),
      diagrams: [],
      warnings: [],
      error: null,
    };
    blocks.push(entry);
    try {
      const result = processBlock(segment, log);
      entry.diagrams = result.diagrams;
      entry.warnings = result.warnings;
      outputLines.push(...replacementLines(result.diagrams));
    } catch (exc) {
      if (!(exc instanceof BlockError)) throw exc;
      hasError = true;
      entry.error = exc.message;
      entry.warnings = [...exc.warnings];
      for (const message of exc.message.split('\n')) log.push('error: ' + message);
    }
  }
  if (!hasError && !blocks.length) log.push('warning: 入力ファイルにheading2diagramブロックが1つも無い。入力をそのまま出力する');
  const warnings = log.filter(line => line.startsWith('warning: ')).map(line => line.slice('warning: '.length));
  const errors = log.filter(line => line.startsWith('error: ')).map(line => line.slice('error: '.length));
  if (hasError) return { exitCode: 1, outputText: '', blocks, warnings, errors, log };
  const outputText = outputLines.length ? outputLines.join('\n') + '\n' : '';
  return { exitCode: 0, outputText, blocks, warnings, errors, log };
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
  /** Every error of the block (several when several `-t` types fail). */
  errors: string[];
  /** `errors` joined with newlines, or null when `ok` is true. */
  error: string | null;
}

/** Drops the `0行目のheading2diagramブロック: ` prefix of messages about a block converted on its own. */
const standaloneMessage = (message: string): string => message.replace(/^0行目のheading2diagramブロック: /, '');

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
    startLine: 0,
    options: allowLegacy ? effectiveOptionString(raw) : raw,
    body: splitLines(source.replace(/\r\n?/g, '\n')).map((line, index): [number, string] => [index + 1, line]),
  };
  try {
    const { diagrams, warnings } = processBlock(block, []);
    return {
      ok: true,
      diagrams,
      replacement: replacementLines(diagrams).join('\n'),
      warnings: warnings.map(standaloneMessage),
      errors: [],
      error: null,
    };
  } catch (exc) {
    if (!(exc instanceof BlockError)) throw exc;
    const errors = exc.message.split('\n').map(standaloneMessage);
    return {
      ok: false,
      diagrams: [],
      replacement: '',
      warnings: exc.warnings.map(standaloneMessage),
      errors,
      error: errors.join('\n'),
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
