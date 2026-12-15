import { describe, it, expect } from 'vitest';
import {
  buildHeadingGallery,
  buildHeadingInfo,
  convertHeadingBlock,
  convertHeadingType,
  headingTypesLabel,
  isValidHeadingOptionValue,
  meaningfulOptionsFor,
  parseHeadingSettings,
  runHeading2Diagram,
  validHeadingTypes,
} from '../../utils/heading2diagram';

// Inputs and reference outputs copied verbatim from
// https://github.com/sekita/heading2diagram/tree/main/examples (v2.2.0).
const fixtures = import.meta.glob('../fixtures/heading2diagram/*.md', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const fixture = (name: string): string => {
  const text = fixtures[`../fixtures/heading2diagram/${name}`];
  if (text === undefined) throw new Error(`missing fixture ${name}`);
  return text.replace(/\r\n/g, '\n');
};

// Same as tests/test_examples.py in the reference repository: every
// exampleN.md converts to exactly outN.md (Japanese and English).
const referenceCases = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
  .flatMap(n => ['', '_en'].map((suffix): [string, string] => [`example${n}${suffix}.md`, `out${n}${suffix}.md`]));

/** A document with one block. */
const doc = (info: string, body: string): string => `\`\`\`heading2diagram${info ? ' ' + info : ''}\n${body}\n\`\`\`\n`;

describe('heading2diagram port (document conversion)', () => {
  it.each(referenceCases)('%s -> %s matches the reference output', (input, output) => {
    const result = runHeading2Diagram(fixture(input));
    expect(result.errors).toEqual([]);
    expect(result.exitCode).toBe(0);
    expect(result.outputText).toBe(fixture(output));
  });

  it('copies a document without blocks and warns', () => {
    const text = '# 見出し\n\n本文\n\n```text\n# そのまま\n```\n';
    const result = runHeading2Diagram(text);
    expect(result.exitCode).toBe(0);
    expect(result.outputText).toBe(text);
    expect(result.warnings).toEqual(['input file has no heading2diagram block; the input is output as is']);
  });

  it('replaces only the blocks (not the ones inside a longer fence)', () => {
    const text = '前の文\n\n```heading2diagram -t fishBone\n# 結果\n## 要因\n```\n\n'
      + '````markdown\n```heading2diagram -t fishBone\n# 置き換えない\n```\n````\n';
    const result = runHeading2Diagram(text);
    expect(result.outputText).toBe('前の文\n\n```mermaid\nishikawa-beta\n  結果\n    要因\n```\n\n'
      + '````markdown\n```heading2diagram -t fishBone\n# 置き換えない\n```\n````\n');
    expect(result.blocks.map(block => block.startLineNo)).toEqual([3]);
  });

  it('fails on an invalid block option and writes nothing', () => {
    const result = runHeading2Diagram(doc('-t star --layout wide', '# 中心\n## 周囲'));
    expect(result.exitCode).toBe(1);
    expect(result.outputText).toBe('');
    expect(result.errors).toEqual([
      "line 1: block option error: argument --layout: invalid choice: 'wide' "
      + "(choose from 'tight', 'normal', 'spacyX', 'spacyY', 'spacyXY', 'spacyPadding')",
    ]);
    expect(result.log).toEqual(['error: ' + result.errors[0]]);
  });

  it('fails an explicitly requested type whose condition is violated', () => {
    const result = runHeading2Diagram(doc('-t hier-flow', '# A\n# B'));
    expect(result.exitCode).toBe(1);
    expect(result.errors).toEqual(['line 1: hier-flow: input condition not satisfied: hier-flow requires exactly one root (level-1 heading), found 2']);
    expect(result.blocks[0].error).toBe(result.errors[0]);
  });

  it('stops at the first error and converts the later blocks only for display', () => {
    const result = runHeading2Diagram('```heading2diagram -t pie\n# 表題\n## 数値なし\n```\n\n'
      + '```heading2diagram -t quadrant\n# 軸\n```\n\n```heading2diagram -t fishBone\n# A\n```\n');
    expect(result.exitCode).toBe(1);
    expect(result.outputText).toBe('');
    expect(result.errors).toEqual([
      "line 1: pie: input condition not satisfied: pie requires every level-2 heading to be 'name:number' (line 3)",
    ]);
    expect(result.log).toEqual(['error: ' + result.errors[0]]);
    expect(result.blocks.map(block => block.processed)).toEqual([true, false, false]);
    expect(result.blocks[1].error).toBe('line 6: quadrant: input condition not satisfied: quadrant requires exactly two roots, found 1');
    expect(result.blocks.map(block => block.diagrams.length)).toEqual([0, 0, 1]);

    const several = runHeading2Diagram(doc('-t pie quadrant', '# 表題\n## 数値なし'));
    expect(several.errors).toHaveLength(1);
    expect(several.blocks[0].error).toBe(several.errors[0]);
  });

  it('generates every applicable default type when -t is left out', () => {
    const result = runHeading2Diagram(doc('', '# A\n## B\n### C'));
    expect(result.exitCode).toBe(0);
    expect(result.blocks[0].diagrams.map(d => d.typeId)).toEqual(['hier-mind', 'hier-block', 'hier-flow', 'fishBone', 'struct-flow']);
    expect(result.warnings).toContain('line 1: star skipped: input condition not satisfied: star does not allow level 3 or deeper');
  });

  it('emits several diagrams for several -t types', () => {
    const result = runHeading2Diagram(doc('-t fishBone pie', '# A\n## B:1'));
    expect(result.outputText).toBe('```mermaid\nishikawa-beta\n  A\n    B:1\n```\n\n'
      + '```mermaid\n%%{init: {"theme":"base","themeVariables":{\n  "pieOpacity":1\n}}}%%\npie showData\ntitle A\n"B" : 1\n```\n');
  });

  it('numbers warnings by document line and repairs level jumps', () => {
    const result = runHeading2Diagram(doc('-t struct-flow', '### A\n# B\n### C\n#D\nnot a heading'));
    expect(result.exitCode).toBe(0);
    expect(result.log).toEqual([
      "warning: line 5: '#' is not followed by a space (possible heading typo); line ignored",
      'warning: line 6: not a heading line; ignored',
      'warning: line 2: heading level skip (level 3 after level 0); treated as a child of the previous heading',
      'warning: line 4: heading level skip (level 3 after level 1); treated as a child of the previous heading',
    ]);
    expect(result.blocks[0].warnings).toEqual(result.warnings);
  });

  it('reads CR / CRLF line ends and treats only half-width blanks as blank lines', () => {
    const result = runHeading2Diagram('```heading2diagram -t fishBone\r# A\r\n## B\n \t\n## C\n```');
    expect(result.outputText).toBe('```mermaid\nishikawa-beta\n  A\n    B\n    C\n```\n');
    expect(result.warnings).toEqual([]);
    const fullWidth = runHeading2Diagram('```heading2diagram -t fishBone\r# A\r\n## B\n　\n## C\n```');
    expect(fullWidth.outputText).toBe(result.outputText);
    expect(fullWidth.warnings).toEqual(['line 4: not a heading line; ignored']);
  });

  it('treats an unclosed block as running to the end of the file', () => {
    const result = runHeading2Diagram('text\n```heading2diagram -t fishBone\n# A\n');
    expect(result.outputText).toBe('text\n```mermaid\nishikawa-beta\n  A\n```\n');
    expect(result.warnings).toEqual(['line 2: code fence opened here has no closing fence; the rest of the file is its body']);
  });

  it('switches hier-mind to hier-mindlabel when labels are present', () => {
    const result = runHeading2Diagram(doc('-t hier-mind', '# A\n## |x|B'));
    expect(result.warnings).toEqual(['line 1: hier-mind: input has labels (|x|); generated as hier-mindlabel instead']);
    expect(result.blocks[0].diagrams[0]).toMatchObject({ typeId: 'hier-mindlabel', language: 'plantuml' });
  });

  it('does not treat object prototype names as modifiers', () => {
    const result = runHeading2Diagram(doc('-t fishBone', '# constructor;A'));
    expect(result.outputText).toBe('```mermaid\nishikawa-beta\n  constructor;A\n```\n');
  });

  it('reads element attributes written in any order', () => {
    const result = runHeading2Diagram(doc('-t hier-block', '# A\n## 六角;|x|実線矢印;B\n## 点線;サブ;C:#f00'));
    expect(result.warnings).toEqual([]);
    expect(result.blocks[0].diagrams[0].code).toBe('block\ncolumns 2\nN1["A"] space\nspace:2\nN1_1{{"B"}} N1_2[["C"]]\n\n'
      + 'N1 -- "x" ---> N1_1\nN1 -.- N1_2\n\nstyle N1_2 fill:#f00');
  });

  it('measures full-width characters as two columns when centring tables', () => {
    const result = runHeading2Diagram(doc('-t tablec', '# 項目\n## A\n# x\n## 長い値です'));
    expect(result.blocks[0].diagrams[0].code).toBe('@startsalt\n{#\n| 項目 | 　　A\n| x　 | 長い値です\n}\n@endsalt');
  });
});

describe('heading2diagram block options (shlex + argparse)', () => {
  const error = (info: string): string | undefined => runHeading2Diagram(doc(info, '# C\n## A')).errors[0];
  const prefix = 'line 1: block option error: ';

  it('reports the messages of the CLI', () => {
    expect(error('-t star --degree abc')).toBe(prefix + "argument --degree: --degree must be a number: 'abc'");
    expect(error('-t star --degree inf')).toBe(prefix + "argument --degree: --degree must be a finite number: 'inf'");
    expect(error(`-t star --degree "it's"`)).toBe(prefix + `argument --degree: --degree must be a number: "it's"`);
    expect(error('-t star --direction XX')).toBe(prefix + "argument --direction: invalid choice: 'XX' (choose from 'TB', 'TD', 'BT', 'LR', 'RL')");
    expect(error("'unclosed")).toBe(prefix + 'cannot split block options: No closing quotation');
    expect(error('-t --dir LR')).toBe(prefix + 'argument -t/--type: expected at least one argument');
    expect(error('--l tight')).toBe(prefix + 'ambiguous option: --l could match --layout, --line');
    expect(error('-t bogus')).toBe(prefix + "argument -t/--type: invalid choice: 'bogus' (choose from 'hier-mind', 'hier-mindlabel', "
      + "'hier-block', 'hier-flow', 'fishBone', 'pie', 'venn', 'table', 'tablec', 'table1', 'table1c', 'table2', 'table2c', "
      + "'table3', 'table3c', 'struct-flow', 'quadrant', 'star', 'genogram')");
    expect(error('hier-flow')).toBe(prefix + 'unrecognized arguments: hier-flow');
  });

  it('rejects the star options removed in 2.1.0', () => {
    expect(error('-t star --span 2')).toBe(prefix + 'unrecognized arguments: --span 2');
    expect(error('-t star --radius 1.5')).toBe(prefix + 'unrecognized arguments: --radius 1.5');
    expect(error('-t star --blockWidth 1.2')).toBe(prefix + 'unrecognized arguments: --blockWidth 1.2');
  });

  it('accepts abbreviations, `=` values, attached short values and negative numbers', () => {
    const result = runHeading2Diagram(doc('-tstar --lay=normal --deg -30', '# C\n## A\n## B'));
    expect(result.exitCode).toBe(0);
    expect(result.blocks[0].diagrams[0].code).toBe('block\ncolumns 3\nN1_1["A"] space:2\nspace N1["C"] space\nspace:2 N1_2["B"]\n\n'
      + 'N1 --- N1_1\nN1 --- N1_2');
  });

  it('accepts the numbers Python accepts', () => {
    expect(isValidHeadingOptionValue('degree', '-22.5')).toBe(true);
    expect(isValidHeadingOptionValue('degree', '1e1')).toBe(true);
    expect(isValidHeadingOptionValue('degree', '３０')).toBe(true);
    expect(isValidHeadingOptionValue('degree', 'inf')).toBe(false);
    expect(isValidHeadingOptionValue('span', '2')).toBe(false);
    expect(isValidHeadingOptionValue('line', 'thickBidirectionalArrow')).toBe(true);
    expect(isValidHeadingOptionValue('layout', '30')).toBe(false);
  });
});

describe('heading2diagram 2.x features', () => {
  it('places star blocks on a compact grid (normal and tight are the same)', () => {
    const expected = '```mermaid\nblock\ncolumns 3\nspace N1_1["A"] space\nspace N1["Center"] space\nspace:3\n'
      + 'N1_3["C"] space N1_2["B"]\n\nN1 --- N1_1\nN1 -- "label" <--- N1_2\nN1 --- N1_3\n```\n';
    const body = '# Center\n## A\n## |label|solidReverseArrow;B\n## C';
    expect(runHeading2Diagram(doc('-t star', body)).outputText).toBe(expected);
    expect(runHeading2Diagram(doc('-t star --layout tight', body)).outputText).toBe(expected);
  });

  it('keeps a column free for a label on the center row', () => {
    expect(runHeading2Diagram(doc('-t star --degree 90', '# C\n## |l|A\n## B')).blocks[0].diagrams[0].code)
      .toBe('block\ncolumns 4\nN1_2["B"] N1["C"] space N1_1["A"]\n\nN1 -- "l" --- N1_1\nN1 --- N1_2');
  });

  it('spreads star blocks with --layout spacyXY', () => {
    const result = runHeading2Diagram(doc('-t star --layout spacyXY', '# Center\n## A\n## |label|solidArrow;B\n## C'));
    expect(result.outputText).toBe('```mermaid\nblock\ncolumns 5\nspace:2 N1_1["A"] space:2\nspace:5\nspace:2 N1["Center"] space:2\n'
      + 'space:5\nspace:5\nN1_3["C"] space:3 N1_2["B"]\n\nN1 --- N1_1\nN1 -- "label" ---> N1_2\nN1 --- N1_3\n```\n');
  });

  it('draws reverse and bidirectional arrows in hier-block, and warns in hier-flow', () => {
    expect(runHeading2Diagram(doc('-t hier-block', '# A\n## 実線逆矢印;B\n## 点線双方向矢印;C')).blocks[0].diagrams[0].code)
      .toContain('N1 <--- N1_1\nN1 <-.-> N1_2');
    const flow = runHeading2Diagram(doc('-t hier-flow', '# A\n## 実線双方向矢印;B'));
    expect(flow.blocks[0].diagrams[0].code).toContain('N1["A"] --- N1_1["B"]');
    expect(flow.warnings).toEqual(['line 1: hier-flow: this diagram type cannot express reverse or bidirectional arrows; arrows are removed']);
  });

  it('draws a genogram, marking the client with a very thick border', () => {
    const result = runHeading2Diagram(doc('-t genogram', '# m黒塗り;祖父=---=f祖母\n## m父(同)=---=f母(同)\n### m本人\n### f妹\n## f叔母=//=m\n### q'));
    expect(result.exitCode).toBe(0);
    expect(result.warnings).toEqual([]);
    const code = result.blocks[0].diagrams[0].code;
    expect(code.split('\n').slice(0, 3)).toEqual(['block', 'columns 8', 'N1["祖父"] M1a01(["---"]) space:3 M1a02(["---"]) N1a(("祖母")) space:1']);
    expect(code).toContain('space:2 N1a01a01["　"] N1a01a02(("妹")) space:2 N1a02a01[/"　"\\] space:1');
    expect(code).toContain('N1a02 --- M1a02a01\nM1a02a01 --- N1a02a');
    expect(code).toContain('style N1 fill:#000,color:#fff\nstyle N1a01 fill:#ffd,stroke-width:3px\n'
      + 'style N1a01a fill:#ffd,stroke-width:3px\nstyle N1a01a01 stroke-width:8px');
    expect(runHeading2Diagram(doc('-t genogram', '# m本人=---=f')).blocks[0].diagrams[0].code)
      .toBe('block\ncolumns 3\nN1["　"] M1a01(["---"]) N1a(("　"))\n\nN1 --- M1a01\nM1a01 --- N1a\n\nstyle N1 stroke-width:8px');
  });

  it('warns about an incomplete multiple birth in a genogram', () => {
    const result = runHeading2Diagram(doc('-t genogram', '# m父=---=f母\n## mI2;兄'));
    expect(result.exitCode).toBe(0);
    expect(result.warnings).toEqual(['line 1: genogram: multiple-birth mark I2 expects 2 consecutive children but found 1']);
    expect(result.blocks[0].diagrams[0].code).toContain('space:1 N1a01_1["兄"] space:1');
  });

  it('requires sex identifiers in a genogram, and children only under couples', () => {
    expect(runHeading2Diagram(doc('-t genogram', '# x')).errors).toEqual([
      "line 1: genogram: input condition not satisfied: genogram: a person has neither a sex identifier (m/f/q) nor 'borderless;' (heading line 2)",
    ]);
    expect(runHeading2Diagram(doc('-t genogram', '# m父\n## m子')).errors).toEqual([
      'line 1: genogram: input condition not satisfied: genogram: a heading of a single person has children '
      + '(only a couple heading may have children) (heading line 2)',
    ]);
  });
});

describe('heading2diagram editor API', () => {
  it('parses block options into types and the option values as written', () => {
    expect(parseHeadingSettings(' -t hier-flow --direction LR --layout=tight')).toEqual({
      settings: { types: ['hier-flow'], options: { direction: 'LR', layout: 'tight' } }, error: null, legacy: false,
    });
    expect(parseHeadingSettings('-t star hier-flow --deg -30').settings).toEqual({ types: ['star', 'hier-flow'], options: { degree: '-30' } });
    expect(parseHeadingSettings('').settings).toEqual({ types: null, options: {} });
  });

  it('reads the pre-2.0 MerMark form (type without -t)', () => {
    expect(parseHeadingSettings(' hier-flow --direction LR')).toEqual({
      settings: { types: ['hier-flow'], options: { direction: 'LR' } }, error: null, legacy: true,
    });
    expect(convertHeadingBlock('# A\n## B', ' fishBone').diagrams[0].code).toBe('ishikawa-beta\n  A\n    B');
  });

  it('reports block option errors without throwing', () => {
    expect(parseHeadingSettings('-t star --degree x')).toEqual({
      settings: null, error: "argument --degree: --degree must be a number: 'x'", legacy: false,
    });
    expect(parseHeadingSettings('-t star --span 2').error).toBe('unrecognized arguments: --span 2');
  });

  it('builds canonical block options', () => {
    expect(buildHeadingInfo({ types: ['hier-flow'], options: { direction: 'LR', layout: 'normal', degree: '30' } }))
      .toBe('-t hier-flow --direction LR');
    expect(buildHeadingInfo({ types: ['star'], options: { degree: ' 30 ', layout: 'spacyXY' } }))
      .toBe('-t star --layout spacyXY --degree 30');
    expect(buildHeadingInfo({ types: ['star'], options: { degree: '0.0' } })).toBe('-t star');
    expect(buildHeadingInfo({ types: null, options: { direction: 'LR' } })).toBe('--direction LR');
    expect(buildHeadingInfo({ types: ['genogram'], options: { layout: 'tight', line: 'dotted' } })).toBe('-t genogram --layout tight');
  });

  it('round-trips block options', () => {
    for (const info of ['-t hier-flow --direction LR --curve step', '-t star --layout spacyX --degree 30', '-t fishBone pie', '--layout tight']) {
      expect(buildHeadingInfo(parseHeadingSettings(info).settings!)).toBe(info);
    }
  });

  it('converts a block on its own, numbering lines from the first body line', () => {
    const result = convertHeadingBlock('# A\nnot a heading\n## |x|B', '-t hier-mind');
    expect(result.ok).toBe(true);
    expect(result.warnings).toEqual([
      'line 2: not a heading line; ignored',
      'hier-mind: input has labels (|x|); generated as hier-mindlabel instead',
    ]);
    expect(result.replacement.startsWith('```plantuml\n@startmindmap')).toBe(true);
  });

  it('returns the violated condition as an error', () => {
    expect(convertHeadingBlock('# A\n# B', '-t hier-flow').error)
      .toBe('hier-flow: input condition not satisfied: hier-flow requires exactly one root (level-1 heading), found 2');
    expect(convertHeadingBlock('# A', '-t star --span 2').error).toBe('block option error: unrecognized arguments: --span 2');
    const several = convertHeadingBlock('# 表題\n## 数値なし', '-t pie quadrant');
    expect(several.errors).toEqual([
      "pie: input condition not satisfied: pie requires every level-2 heading to be 'name:number' (line 2)",
    ]);
    expect(several.error).toBe(several.errors[0]);
  });

  it('lists the types a source can be drawn as', () => {
    expect(validHeadingTypes('# m父=---=f母\n## m本人')).toContain('genogram');
    expect(validHeadingTypes('# A\n## B')).toContain('star');
    expect(validHeadingTypes('# A\n## B')).not.toContain('genogram');
  });

  it('names the options that apply to the selected types', () => {
    expect(meaningfulOptionsFor(['genogram'])).toEqual(['layout']);
    expect(meaningfulOptionsFor(['struct-flow', 'hier-flow'])).toEqual(['direction', 'layout', 'line', 'arrowDirection', 'curve']);
    expect(meaningfulOptionsFor(['pie'])).toEqual([]);
    expect(headingTypesLabel(null)).toBe('auto');
    expect(headingTypesLabel(['fishBone', 'pie'])).toBe('fishBone + pie');
  });
});

describe('heading2diagram gallery', () => {
  const source = '# A\n## B\n## C';

  it('lists every applicable type with the current options', () => {
    const items = buildHeadingGallery(source, { types: ['hier-flow'], options: { direction: 'LR' } });
    const types = items.filter(item => item.group === 'type');
    expect(types.map(item => item.label)).toEqual(expect.arrayContaining(['hier-flow', 'hier-block', 'star', 'struct-flow']));
    expect(types.find(item => item.label === 'hier-flow')).toMatchObject({ current: true, settings: { types: ['hier-flow'], options: { direction: 'LR' } } });
    expect(types.find(item => item.label === 'struct-flow')!.settings.options).toEqual({});
  });

  it('varies one option at a time for a single selected type', () => {
    const items = buildHeadingGallery(source, { types: ['star'], options: {} });
    const lines = items.filter(item => item.optionName === 'line');
    expect(lines).toHaveLength(12);
    expect(items.filter(item => item.optionName === 'degree').map(item => item.label)).toEqual(['0', '30', '45', '90']);
    expect(items.some(item => item.optionName === ('radius' as string))).toBe(false);
    expect(lines.find(item => item.label === 'solid')!.current).toBe(true);
  });

  it('offers no option cards for several types or auto', () => {
    expect(buildHeadingGallery(source, { types: ['star', 'hier-flow'], options: {} }).some(item => item.group === 'option')).toBe(false);
    expect(buildHeadingGallery(source, { types: null, options: {} }).some(item => item.group === 'option')).toBe(false);
  });

  it('converts a single type for cards', () => {
    expect(convertHeadingType(source, 'fishBone').diagrams[0].code).toBe('ishikawa-beta\n  A\n    B\n    C');
  });
});
