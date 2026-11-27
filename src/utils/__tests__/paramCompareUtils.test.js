// src/utils/__tests__/paramCompareUtils.test.js
// 合成参数比对工具的单元测试
import { describe, it, expect } from 'vitest';
import { compareSynthParams, buildParamDiffs, SYNTH_PARAM_FIELDS } from '../paramCompareUtils';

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
