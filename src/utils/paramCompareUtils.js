// src/utils/paramCompareUtils.js
// 合成参数比对工具（纯函数）：用于上传前将本次语料的合成参数与源话术日志中的参数逐项比对。

// 参与比对的参数定义：field 为日志表/记录字段名，label 为界面展示的中文名，numeric 表示按数值归一比较
export const SYNTH_PARAM_FIELDS = [
    { field: 'voice', label: '音色', numeric: false },
    { field: 'speed', label: '语速', numeric: true },
    { field: 'volume', label: '音量', numeric: true },
    { field: 'sample_rate', label: '采样率', numeric: true },
    { field: 'pitch', label: '音调', numeric: true }
];

// 本次合成参数快照（group.synthParams，camelCase）与日志表字段（snake_case）的映射
const CURRENT_KEY_MAP = {
    voice: 'voice',
    speed: 'speed',
    volume: 'volume',
    sample_rate: 'sampleRate',
    pitch: 'pitch'
};

/**
 * 判断两个参数值是否相等：数值型参数用 Number() 归一（避免 '1.0' 与 '1' 误报），其余按字符串比较
 */
const isParamEqual = (fieldDef, sourceValue, currentValue) => {
    if (fieldDef.numeric) {
        const a = Number(sourceValue);
        const b = Number(currentValue);
        // 任一侧无法解析为数字时退化为字符串比较
        if (Number.isFinite(a) && Number.isFinite(b)) {
            return a === b;
        }
    }
    return String(sourceValue ?? '') === String(currentValue ?? '');
};

/**
 * 比较单条语料的源话术参数与本次合成参数
 * @param {object} sourceRecord 源话术日志记录（字段为 snake_case：voice/speed/volume/sample_rate/pitch）
 * @param {object} currentParams 本次合成参数快照（group.synthParams：voice/speed/volume/sampleRate/pitch）
 * @returns {Array<{field: string, label: string, sourceValue: string, currentValue: string}>} 差异列表，空数组表示一致
 */
export const compareSynthParams = (sourceRecord, currentParams) => {
    const diffs = [];
    if (!sourceRecord || !currentParams) return diffs;
    for (const fieldDef of SYNTH_PARAM_FIELDS) {
        const sourceValue = sourceRecord[fieldDef.field];
        const currentValue = currentParams[CURRENT_KEY_MAP[fieldDef.field]];
        if (!isParamEqual(fieldDef, sourceValue, currentValue)) {
            diffs.push({
                field: fieldDef.field,
                label: fieldDef.label,
                sourceValue: String(sourceValue ?? ''),
                currentValue: String(currentValue ?? '')
            });
        }
    }
    return diffs;
};

/**
 * 汇总所有待上传语料与源话术日志的参数差异
 * @param {Array} audioGroups 待上传的音频组（仅检查有 synthParams 的组，即本次通过合成接口生成的语料）
 * @param {Map<string, object>} sourceRecordsMap 源话术日志记录 Map（key 为语料名称）
 * @returns {Array<{corpusName: string, diffs: Array}>} 存在差异的语料列表，空数组表示无需提示
 */
export const buildParamDiffs = (audioGroups, sourceRecordsMap) => {
    const result = [];
    if (!Array.isArray(audioGroups) || !sourceRecordsMap || sourceRecordsMap.size === 0) {
        return result;
    }
    for (const group of audioGroups) {
        // 非本次合成的语料（无参数快照，如导入的既有音频）不参与校验
        if (!group?.synthParams) continue;
        // 本次语料名称在源话术中未找到同名语料时不参与校验
        const sourceRecord = sourceRecordsMap.get(String(group.index));
        if (!sourceRecord) continue;
        const diffs = compareSynthParams(sourceRecord, group.synthParams);
        if (diffs.length > 0) {
            result.push({ corpusName: String(group.index), diffs });
        }
    }
    return result;
};

// 取数组中出现次数最多的值（众数），用于确定基准音色；并列时取先出现的
const modeValue = (values) => {
    const counts = new Map();
    let best = '';
    let bestCount = 0;
    for (const v of values) {
        const c = (counts.get(v) || 0) + 1;
        counts.set(v, c);
        if (c > bestCount) {
            best = v;
            bestCount = c;
        }
    }
    return best;
};

/**
 * 音色一致性检查：同一话术的音色应保持统一。
 * 基准音色优先取该话术上传日志中出现最多的音色；无历史日志时取本批次中出现最多的音色。
 * @param {Array} audioGroups 待上传的音频组（仅检查有 synthParams.voice 的组）
 * @param {Map<string, object>|null} ownRecordsMap 该话术自身的最新日志 Map（fetchLatestRecordsByScriptName 的返回），无历史传 null/空 Map
 * @returns {{diffs: Array<{corpusName: string, diffs: Array}>, baseVoice: string, baseFromHistory: boolean}}
 *   diffs 为音色与基准不一致的语料列表；baseFromHistory 表示基准是否来自上传日志
 */
export const buildVoiceConsistencyDiffs = (audioGroups, ownRecordsMap) => {
    const candidates = (Array.isArray(audioGroups) ? audioGroups : [])
        .filter(g => g?.synthParams?.voice);
    if (candidates.length === 0) {
        return { diffs: [], baseVoice: '', baseFromHistory: false };
    }
    const historyVoices = ownRecordsMap
        ? [...ownRecordsMap.values()].map(r => String(r?.voice ?? '')).filter(Boolean)
        : [];
    const baseFromHistory = historyVoices.length > 0;
    const baseVoice = modeValue(
        baseFromHistory ? historyVoices : candidates.map(g => String(g.synthParams.voice))
    );
    const diffs = [];
    for (const group of candidates) {
        const voice = String(group.synthParams.voice);
        if (voice !== baseVoice) {
            diffs.push({
                corpusName: String(group.index),
                diffs: [{ field: 'voice', label: '音色', sourceValue: baseVoice, currentValue: voice }]
            });
        }
    }
    return { diffs, baseVoice, baseFromHistory };
};
