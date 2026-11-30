/**
 * Utilities for building Alibaba Cloud (Qwen / CosyVoice) SSML payloads.
 *
 * Spec reference (Model Studio SSML user guide):
 * - All text must be inside <speak></speak>.
 * - <speak> attributes: rate [0.5, 2] (default 1), pitch [0.5, 2] (default 1),
 *   volume integer [0, 100] (default 50). Attribute values take priority
 *   over the corresponding request parameters.
 * - <break time="300ms"/> pause, ms range [50, 10000].
 */

/** Voice values containing this substring use the Qwen SSML pipeline. */
export const QWEN_VOICE_MARK = '千问';

export const isQwenVoice = (voice) => !!voice && voice.includes(QWEN_VOICE_MARK);

/** 火山系音色标记：火山引擎官方音色与豆包音色共用同一套停顿标签格式 */
export const VOLCANO_VOICE_MARKS = ['火山', '豆包'];

/** 判断是否为火山系音色（含火山、豆包），用于停顿标签格式与插入按钮的适配 */
export const isVolcanoVoice = (voice) =>
  !!voice && VOLCANO_VOICE_MARKS.some((mark) => voice.includes(mark));

/** Escape the five XML special characters. */
export const escapeXml = (str) =>
  String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

const parseNum = (val, fallback) => {
  const n = parseFloat(val);
  return Number.isFinite(n) ? n : fallback;
};

const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

/**
 * Map the editor volume scale (0.5 ~ 1.5, 1.0 = normal) to the SSML
 * volume scale ([0, 100] integer, 50 = default) so that 1.0 -> 50.
 */
export const mapVolumeToSsml = (volume) =>
  clamp(Math.round((parseNum(volume, 1) - 0.5) * 100), 0, 100);

/** Map editor pitch (0.1 ~ 2.0) to SSML pitch range [0.5, 2]. */
export const mapPitchToSsml = (pitch) =>
  clamp(parseNum(pitch, 1), 0.5, 2);

/** Map editor speed (0.5 ~ 2.0) to SSML rate range [0.5, 2]. */
export const mapRateToSsml = (speed) =>
  clamp(parseNum(speed, 1), 0.5, 2);

// Tags produced by RichTextEditor serialization that must be kept as raw
// SSML (not escaped) inside the <speak> wrapper.
const TAG_RE = /<break time="(\d+)ms"\s*\/>/g;

/**
 * Build a full SSML document for Qwen voices.
 *
 * Plain text segments are XML-escaped; <break> and <sub> tags already present
 * in the text (produced by the rich text editor) are preserved and their
 * attribute / inner text values are re-escaped safely.
 *
 * @param {string} text - editor-serialized text (may contain <break>/<sub> tags)
 * @param {{speed?: string|number, volume?: string|number, pitch?: string|number}} params
 * @returns {string} SSML document, e.g. <speak rate="1" pitch="1" volume="50">…</speak>
 */
export const buildQwenSsml = (text, { speed, volume, pitch } = {}) => {
  const rate = mapRateToSsml(speed);
  const pitchVal = mapPitchToSsml(pitch);
  const vol = mapVolumeToSsml(volume);

  const src = String(text ?? '');
  let inner = '';
  let lastIndex = 0;
  let match;

  TAG_RE.lastIndex = 0;
  while ((match = TAG_RE.exec(src)) !== null) {
    inner += escapeXml(src.slice(lastIndex, match.index));
    const ms = clamp(parseInt(match[1], 10), 50, 10000);
    inner += `<break time="${ms}ms"/>`;
    lastIndex = match.index + match[0].length;
  }
  inner += escapeXml(src.slice(lastIndex));

  return `<speak rate="${rate}" pitch="${pitchVal}" volume="${vol}">${inner}</speak>`;
};
