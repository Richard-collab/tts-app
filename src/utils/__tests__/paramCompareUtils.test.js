// src/utils/__tests__/paramCompareUtils.test.js
// 合成参数比对工具的单元测试
import { describe, it, expect } from 'vitest';
import { compareSynthParams, buildParamDiffs, buildVoiceConsistencyDiffs, SYNTH_PARAM_FIELDS } from '../paramCompareUtils';

// 构造一条源话术日志记录（字段为日志表的 snake_case）
const makeSourceRecord = (overrides = {}) => ({
  voice: 'zhitian_emo',
  speed: '1.0',
  volume: '1.0',
  sample_rate: '8000',
  pitch: '1.0',
  upload_time: '2026-11-25T08:00:00.000Z',
  ...overrides
});

// 构造本次合成参数快照（group.synthParams，camelCase）
const makeCurrentParams = (overrides = {}) => ({
  voice: 'zhitian_emo',
  speed: '1.0',
  volume: '1.0',
  sampleRate: '8000',
  pitch: '1.0',
  ...overrides
});

describe('compareSynthParams', () => {
  it('参数完全一致时返回空差异', () => {
    expect(compareSynthParams(makeSourceRecord(), makeCurrentParams())).toEqual([]);
  });

  it('数值型参数按数值归一比较：1.0 与 1 不视为差异', () => {
    const diffs = compareSynthParams(
      makeSourceRecord({ speed: '1.0', sample_rate: '8000' }),
      makeCurrentParams({ speed: '1', sampleRate: '8000.0' })
    );
    expect(diffs).toEqual([]);
  });

  it('检出单个参数差异并带中文标签', () => {
    const diffs = compareSynthParams(
      makeSourceRecord({ speed: '1.0' }),
      makeCurrentParams({ speed: '1.2' })
    );
    expect(diffs).toHaveLength(1);
    expect(diffs[0]).toEqual({ field: 'speed', label: '语速', sourceValue: '1.0', currentValue: '1.2' });
  });

  it('同时检出多个参数差异', () => {
    const diffs = compareSynthParams(
      makeSourceRecord({ voice: 'voice_a', pitch: '1.0' }),
      makeCurrentParams({ voice: 'voice_b', pitch: '1.5' })
    );
    expect(diffs.map(d => d.label)).toEqual(['音色', '音调']);
  });

  it('字段定义覆盖需求的五项参数', () => {
    expect(SYNTH_PARAM_FIELDS.map(f => f.label)).toEqual(['音色', '语速', '音量', '采样率', '音调']);
  });

  it('入参缺失时返回空差异', () => {
    expect(compareSynthParams(null, makeCurrentParams())).toEqual([]);
    expect(compareSynthParams(makeSourceRecord(), null)).toEqual([]);
  });
});

describe('buildParamDiffs', () => {
  const sourceMap = new Map([
    ['开场白', makeSourceRecord({ speed: '1.0' })],
    ['结束语', makeSourceRecord()]
  ]);

  it('汇总同名语料的参数差异', () => {
    const groups = [
      { index: '开场白', synthParams: makeCurrentParams({ speed: '1.3' }) },
      { index: '结束语', synthParams: makeCurrentParams() }
    ];
    const result = buildParamDiffs(groups, sourceMap);
    expect(result).toHaveLength(1);
    expect(result[0].corpusName).toBe('开场白');
    expect(result[0].diffs[0].label).toBe('语速');
  });

  it('无 synthParams 的组（非本次合成）不参与校验', () => {
    const groups = [{ index: '开场白' }]; // 导入的既有音频，无参数快照
    expect(buildParamDiffs(groups, sourceMap)).toEqual([]);
  });

  it('源话术中无同名语料时不参与校验', () => {
    const groups = [{ index: '新语料', synthParams: makeCurrentParams({ speed: '9.9' }) }];
    expect(buildParamDiffs(groups, sourceMap)).toEqual([]);
  });

  it('源话术无任何日志记录时返回空', () => {
    const groups = [{ index: '开场白', synthParams: makeCurrentParams({ speed: '1.3' }) }];
    expect(buildParamDiffs(groups, new Map())).toEqual([]);
  });
});

describe('buildVoiceConsistencyDiffs', () => {
  // 构造带指定音色的音频组
  const groupWithVoice = (index, voice) => ({ index, synthParams: makeCurrentParams({ voice }) });
  // 构造该话术的历史日志 Map（只需 voice 字段参与基准计算）
  const historyMap = (voices) => new Map(voices.map((v, i) => [`语料${i}`, { voice: v }]));

  it('有历史日志时以日志中的多数音色为基准，检出不同的语料', () => {
    const groups = [groupWithVoice('开场白', '音色A'), groupWithVoice('问答1', '音色B')];
    const { diffs, baseVoice, baseFromHistory } = buildVoiceConsistencyDiffs(
      groups, historyMap(['音色A', '音色A', '音色A'])
    );
    expect(baseVoice).toBe('音色A');
    expect(baseFromHistory).toBe(true);
    expect(diffs).toHaveLength(1);
    expect(diffs[0].corpusName).toBe('问答1');
    expect(diffs[0].diffs[0]).toEqual({ field: 'voice', label: '音色', sourceValue: '音色A', currentValue: '音色B' });
  });

  it('无历史日志时以本批次多数音色为基准（批次内混用场景）', () => {
    const groups = [
      groupWithVoice('开场白', '音色A'),
      groupWithVoice('问答1', '音色A'),
      groupWithVoice('引导加微1', '音色B')
    ];
    const { diffs, baseVoice, baseFromHistory } = buildVoiceConsistencyDiffs(groups, new Map());
    expect(baseVoice).toBe('音色A');
    expect(baseFromHistory).toBe(false);
    expect(diffs).toHaveLength(1);
    expect(diffs[0].corpusName).toBe('引导加微1');
  });

  it('全部一致时无差异', () => {
    const groups = [groupWithVoice('开场白', '音色A'), groupWithVoice('问答1', '音色A')];
    expect(buildVoiceConsistencyDiffs(groups, historyMap(['音色A'])).diffs).toEqual([]);
  });

  it('本次音色与历史日志音色不同时逐条检出（即使批次内统一）', () => {
    const groups = [groupWithVoice('开场白', '音色B'), groupWithVoice('问答1', '音色B')];
    const { diffs, baseFromHistory } = buildVoiceConsistencyDiffs(groups, historyMap(['音色A', '音色A']));
    expect(baseFromHistory).toBe(true);
    expect(diffs).toHaveLength(2);
  });

  it('无 synthParams 的组不参与；空输入返回空', () => {
    expect(buildVoiceConsistencyDiffs([{ index: 'x' }], null).diffs).toEqual([]);
    expect(buildVoiceConsistencyDiffs([], null).diffs).toEqual([]);
  });
});
