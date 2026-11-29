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
// https://github.com/sekita/heading2diagram/tree/main/examples (v2.0.0).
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
    expect(result.warnings).toEqual(['入力ファイルにheading2diagramブロックが1つも無いため、入力をそのまま出力する']);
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
      "1行目のブロック: ブロックオプションのエラー: --layout の値 'wide' は選択肢外である"
      + '（選択肢: tight, normal, spacyX, spacyY, spacyXY, spacyPadding）',
    ]);
    expect(result.log).toEqual(['error: ' + result.errors[0]]);
  });

  it('fails an explicitly requested type whose condition is violated', () => {
    const result = runHeading2Diagram(doc('-t hier-flow', '# A\n# B'));
    expect(result.exitCode).toBe(1);
    expect(result.errors).toEqual(['1行目のブロック: 図種 hier-flow の入力条件を満たさない: ルートがちょうど1個でない（ルートが2個ある）']);
    expect(result.blocks[0].error).toBe(result.errors[0]);
  });

  it('generates every applicable default type when -t is left out', () => {
    const result = runHeading2Diagram(doc('', '# A\n## B\n### C'));
    expect(result.exitCode).toBe(0);
    expect(result.blocks[0].diagrams.map(d => d.typeId)).toEqual(['hier-mind', 'hier-block', 'hier-flow', 'fishBone', 'struct-flow']);
    expect(result.warnings).toContain('1行目のブロック: 図種 star の入力条件を満たさない: レベル3以上の節が存在する（この図種をスキップする）');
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
      'warning: 5行目: 「#」の直後に空白が無い（見出し行の書き間違いの可能性）。この行を無視する',
      'warning: 6行目: 見出し行でも空行でもないため無視する',
      'warning: 2行目: 見出しのレベルが飛んでいるため、直前の見出し行の節の子（先頭行ならルート）として扱う',
      'warning: 4行目: 見出しのレベルが飛んでいるため、直前の見出し行の節の子（先頭行ならルート）として扱う',
    ]);
  });

  it('reads CR / CRLF line ends and keeps full-width blank lines as text lines', () => {
    const result = runHeading2Diagram('```heading2diagram -t fishBone\r# A\r\n## B\n　\n## C\n```');
    expect(result.outputText).toBe('```mermaid\nishikawa-beta\n  A\n    B\n    C\n```\n');
    expect(result.warnings).toEqual(['4行目: 見出し行でも空行でもないため無視する']);
  });

  it('treats an unclosed block as running to the end of the file', () => {
    const result = runHeading2Diagram('text\n```heading2diagram -t fishBone\n# A\n');
    expect(result.outputText).toBe('text\n```mermaid\nishikawa-beta\n  A\n```\n');
    expect(result.warnings).toEqual(['2行目: コードブロックの終了フェンス行が無いため、ファイル末尾までを本文とする']);
  });

  it('switches hier-mind to hier-mindlabel when labels are present', () => {
    const result = runHeading2Diagram(doc('-t hier-mind', '# A\n## |x|B'));
    expect(result.warnings).toEqual(['1行目のブロック: 入力にラベル（|x|）が含まれるため、hier-mind に代えて hier-mindlabel として生成する']);
    expect(result.blocks[0].diagrams[0]).toMatchObject({ typeId: 'hier-mindlabel', language: 'plantuml' });
  });

  it('does not treat object prototype names as modifiers', () => {
    const result = runHeading2Diagram(doc('-t fishBone', '# constructor;A'));
    expect(result.outputText).toBe('```mermaid\nishikawa-beta\n  constructor;A\n```\n');
  });

  it('measures full-width characters as two columns when centring tables', () => {
    const result = runHeading2Diagram(doc('-t tablec', '# 項目\n## A\n# x\n## 長い値です'));
    expect(result.blocks[0].diagrams[0].code).toBe('@startsalt\n{#\n| 項目 | 　　A\n| x　 | 長い値です\n}\n@endsalt');
  });
});

describe('heading2diagram block options (shlex + argparse)', () => {
  const error = (info: string): string | undefined => runHeading2Diagram(doc(info, '# C\n## A')).errors[0];

  it('reports the messages of the CLI', () => {
    expect(error('-t star --degree abc')).toBe("1行目のブロック: ブロックオプションのエラー: argument --degree: --degree の値 'abc' は数値でない");
    expect(error('-t star --span 0')).toBe("1行目のブロック: ブロックオプションのエラー: argument --span: --span の値 '0' は1以上の整数でない");
    expect(error('-t star --radius -1')).toBe("1行目のブロック: ブロックオプションのエラー: argument --radius: --radius の値 '-1' は正の数でない");
    expect(error('-t star --direction XX')).toBe("1行目のブロック: ブロックオプションのエラー: --direction の値 'XX' は選択肢外である（選択肢: TB, TD, BT, LR, RL）");
    expect(error("'unclosed")).toBe('1行目のブロック: ブロックオプションのエラー: 引用符の対応が誤っている（No closing quotation）');
    expect(error('-t --dir LR')).toBe('1行目のブロック: ブロックオプションのエラー: argument -t/--type: expected at least one argument');
    expect(error('--l tight')).toBe('1行目のブロック: ブロックオプションのエラー: ambiguous option: --l could match --layout, --line');
    expect(error('-t bogus')).toBe("1行目のブロック: ブロックオプションのエラー: 未知の図種ID 'bogus' が指定された");
    expect(error('hier-flow')).toBe('1行目のブロック: ブロックオプションのエラー: unrecognized arguments: hier-flow');
  });

  it('accepts abbreviations, `=` values, attached short values and negative numbers', () => {
    const result = runHeading2Diagram(doc('-tstar --lay=normal --deg -30 --span=2', '# C\n## A\n## B'));
    expect(result.exitCode).toBe(0);
    expect(result.blocks[0].diagrams[0].code).toContain('N1_1["A"]:2');
  });

  it('accepts the numbers Python accepts', () => {
    expect(isValidHeadingOptionValue('degree', '-22.5')).toBe(true);
    expect(isValidHeadingOptionValue('degree', '1e1')).toBe(true);
    expect(isValidHeadingOptionValue('degree', '３０')).toBe(true);
    expect(isValidHeadingOptionValue('degree', 'inf')).toBe(false);
    expect(isValidHeadingOptionValue('span', '2.0')).toBe(false);
    expect(isValidHeadingOptionValue('radius', '0')).toBe(false);
    expect(isValidHeadingOptionValue('blockWidth', '1.5')).toBe(true);
    expect(isValidHeadingOptionValue('line', 'thickBidirectionalArrow')).toBe(true);
    expect(isValidHeadingOptionValue('layout', '30')).toBe(false);
  });
});

describe('heading2diagram 2.0.0 features', () => {
  it('places star blocks with --radius as a ratio', () => {
    const result = runHeading2Diagram(doc('-t star --radius 0.3', '# Center\n## A\n## |label|solidArrow;B\n## C'));
    expect(result.outputText).toBe('```mermaid\nblock\ncolumns 8\nspace:2 N1_1["A"]:4 space:2\nspace:2 N1["Center"]:4 space:2\n'
      + 'N1_3["C"]:4 N1_2["B"]:4\n\nN1 --- N1_1\nN1 -- "label" ---> N1_2\nN1 --- N1_3\n```\n');
  });

  it('packs star blocks with --layout tight', () => {
    const result = runHeading2Diagram(doc('-t star --layout tight', '# Center\n## A\n## |label|solidReverseArrow;B\n## C'));
    expect(result.outputText).toBe('```mermaid\nblock\ncolumns 3\nspace N1_1["A"] space\nspace N1["Center"] space\nspace:3\n'
      + 'N1_3["C"] space N1_2["B"]\n\nN1 --- N1_1\nN1 -- "label" <--- N1_2\nN1 --- N1_3\n```\n');
  });

  it('draws reverse and bidirectional arrows in hier-block, and warns in hier-flow', () => {
    expect(runHeading2Diagram(doc('-t hier-block', '# A\n## 実線逆矢印;B\n## 点線双方向矢印;C')).blocks[0].diagrams[0].code)
      .toContain('N1 <--- N1_1\nN1 <-.-> N1_2');
    const flow = runHeading2Diagram(doc('-t hier-flow', '# A\n## 実線双方向矢印;B'));
    expect(flow.blocks[0].diagrams[0].code).toContain('N1["A"] --- N1_1["B"]');
    expect(flow.warnings).toEqual(['1行目のブロック: 図種 hier-flow では逆矢印・双方向矢印を表現できないため、矢印を外した線種として扱う']);
  });

  it('draws a genogram', () => {
    const result = runHeading2Diagram(doc('-t genogram', '# m亡祖父&結婚f祖母\n## m父&結婚f母\n### m本人＊\n### f妹\n## f叔母&離婚m\n### q'));
    expect(result.exitCode).toBe(0);
    const code = result.blocks[0].diagrams[0].code;
    expect(code.split('\n').slice(0, 3)).toEqual(['block', 'columns 6', 'N1["亡祖父"] M1((" ")) N1s[/"祖母"\\] space:3']);
    expect(code).toContain('space N1_1_1[["本人＊"]] N1_1_2[/"妹"\\] space N1_2_1(("　")) space');
    expect(code).toContain('style N1 fill:#000,color:#fff\nstyle M1 fill:#000');
    expect(code).toContain('style N1_1_1 fill:#ff0,stroke-width:3px\nstyle M1_2 fill:#fff');
  });

  it('requires gender symbols in a genogram', () => {
    expect(runHeading2Diagram(doc('-t genogram', '# x')).errors).toEqual([
      '1行目のブロック: 図種 genogram の入力条件を満たさない: 2行目の節: 人物「x」が性別記号で始まらない（性別記号は m / f / q）',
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
    expect(parseHeadingSettings('-t star --span x')).toEqual({
      settings: null, error: "argument --span: --span の値 'x' は1以上の整数でない", legacy: false,
    });
  });

  it('builds canonical block options', () => {
    expect(buildHeadingInfo({ types: ['hier-flow'], options: { direction: 'LR', layout: 'normal', degree: '30' } }))
      .toBe('-t hier-flow --direction LR');
    expect(buildHeadingInfo({ types: ['star'], options: { degree: ' 30 ', span: '4', radius: '1', blockWidth: '1.5' } }))
      .toBe('-t star --degree 30 --blockWidth 1.5');
    expect(buildHeadingInfo({ types: null, options: { direction: 'LR' } })).toBe('--direction LR');
    expect(buildHeadingInfo({ types: ['genogram'], options: { layout: 'tight', line: 'dotted' } })).toBe('-t genogram --layout tight');
  });

  it('round-trips block options', () => {
    for (const info of ['-t hier-flow --direction LR --curve step', '-t star --degree 30 --span 2 --radius 1.2', '-t fishBone pie', '--layout tight']) {
      expect(buildHeadingInfo(parseHeadingSettings(info).settings!)).toBe(info);
    }
  });

  it('converts a block on its own, numbering lines from the first body line', () => {
    const result = convertHeadingBlock('# A\nnot a heading\n## |x|B', '-t hier-mind');
    expect(result.ok).toBe(true);
    expect(result.warnings).toEqual([
      '2行目: 見出し行でも空行でもないため無視する',
      '入力にラベル（|x|）が含まれるため、hier-mind に代えて hier-mindlabel として生成する',
    ]);
    expect(result.replacement.startsWith('```plantuml\n@startmindmap')).toBe(true);
  });

  it('returns the violated condition as an error', () => {
    expect(convertHeadingBlock('# A\n# B', '-t hier-flow').error).toBe('図種 hier-flow の入力条件を満たさない: ルートがちょうど1個でない（ルートが2個ある）');
    expect(convertHeadingBlock('# A', '-t star --span x').error).toBe("ブロックオプションのエラー: argument --span: --span の値 'x' は1以上の整数でない");
  });

  it('lists the types a source can be drawn as', () => {
    expect(validHeadingTypes('# m父&結婚f母\n## m本人')).toContain('genogram');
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
    expect(items.filter(item => item.optionName === 'radius').map(item => item.label)).toEqual(['0.8', '1.2', '1.5', '2']);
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
