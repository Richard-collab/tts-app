import { describe, it, expect } from 'vitest';
import {
  isQwenVoice,
  isVolcanoVoice,
  escapeXml,
  mapVolumeToSsml,
  mapPitchToSsml,
  mapRateToSsml,
  buildQwenSsml,
} from '../ssmlUtils';

describe('isQwenVoice', () => {
  it('matches voices containing 千问', () => {
    expect(isQwenVoice('Qwen音色-千问')).toBe(true);
    expect(isQwenVoice('千问')).toBe(true);
  });

  it('rejects other voices and empty values', () => {
    expect(isQwenVoice('YD音色1-MinMax')).toBe(false);
    expect(isQwenVoice('LAX音色-阿里')).toBe(false);
    expect(isQwenVoice('')).toBe(false);
    expect(isQwenVoice(undefined)).toBe(false);
  });
});

describe('isVolcanoVoice', () => {
  it('matches voices containing 火山 or 豆包', () => {
    // 火山官方音色与豆包音色共用同一套停顿标签格式
    expect(isVolcanoVoice('YD音色1-火山')).toBe(true);
    expect(isVolcanoVoice('清甜桃桃-豆包')).toBe(true);
    expect(isVolcanoVoice('豆包')).toBe(true);
  });

  it('rejects other voices and empty values', () => {
    expect(isVolcanoVoice('YD音色1-MinMax')).toBe(false);
    expect(isVolcanoVoice('Qwen音色-千问')).toBe(false);
    expect(isVolcanoVoice('')).toBe(false);
    expect(isVolcanoVoice(undefined)).toBe(false);
  });
});

describe('escapeXml', () => {
  it('escapes the five special characters', () => {
    expect(escapeXml(`<a> & "b" 'c'</a>`)).toBe(
      '&lt;a&gt; &amp; &quot;b&quot; &apos;c&apos;&lt;/a&gt;'
    );
  });
});

describe('parameter mapping', () => {
  it('maps editor volume 0.5~1.5 to SSML 0~100 with 1.0 -> 50', () => {
    expect(mapVolumeToSsml('0.5')).toBe(0);
    expect(mapVolumeToSsml('1.0')).toBe(50);
    expect(mapVolumeToSsml('1.5')).toBe(100);
  });

  it('clamps volume into [0, 100]', () => {
    expect(mapVolumeToSsml('3')).toBe(100);
    expect(mapVolumeToSsml('0')).toBe(0);
  });

  it('clamps pitch into [0.5, 2]', () => {
    expect(mapPitchToSsml('0.1')).toBe(0.5);
    expect(mapPitchToSsml('1.0')).toBe(1);
    expect(mapPitchToSsml('2.0')).toBe(2);
  });

  it('clamps rate into [0.5, 2]', () => {
    expect(mapRateToSsml('0.1')).toBe(0.5);
    expect(mapRateToSsml('1.2')).toBe(1.2);
    expect(mapRateToSsml('5')).toBe(2);
  });
});

describe('buildQwenSsml', () => {
  it('wraps plain text in a speak element with mapped attributes', () => {
    const ssml = buildQwenSsml('你好世界', { speed: '1.0', volume: '1.0', pitch: '1.0' });
    expect(ssml).toBe('<speak rate="1" pitch="1" volume="50">你好世界</speak>');
  });

  it('escapes XML special characters in plain text', () => {
    const ssml = buildQwenSsml('a<b & c>d "e"', {});
    expect(ssml).toBe(
      '<speak rate="1" pitch="1" volume="50">a&lt;b &amp; c&gt;d &quot;e&quot;</speak>'
    );
  });

  it('keeps break tags and clamps their duration to [50, 10000]ms', () => {
    const ssml = buildQwenSsml('你好<break time="300ms"/>世界', {});
    expect(ssml).toBe(
      '<speak rate="1" pitch="1" volume="50">你好<break time="300ms"/>世界</speak>'
    );
    const clamped = buildQwenSsml('<break time="20ms"/>', {});
    expect(clamped).toBe('<speak rate="1" pitch="1" volume="50"><break time="50ms"/></speak>');
  });

  it('treats unrecognized tags as plain text and escapes them', () => {
    const ssml = buildQwenSsml('你好<sub alias="x">行</sub>卡', {});
    expect(ssml).toBe(
      '<speak rate="1" pitch="1" volume="50">你好&lt;sub alias=&quot;x&quot;&gt;行&lt;/sub&gt;卡</speak>'
    );
  });

  it('handles multiple break tags mixed with text', () => {
    const text = '开始<break time="500ms"/>中间<break time="1000ms"/>结束';
    const ssml = buildQwenSsml(text, {});
    expect(ssml).toBe(
      '<speak rate="1" pitch="1" volume="50">开始<break time="500ms"/>中间<break time="1000ms"/>结束</speak>'
    );
  });

  it('handles empty text', () => {
    expect(buildQwenSsml('', {})).toBe('<speak rate="1" pitch="1" volume="50"></speak>');
    expect(buildQwenSsml(undefined, {})).toBe('<speak rate="1" pitch="1" volume="50"></speak>');
  });
});
