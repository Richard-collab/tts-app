// src/utils/synthesisRecordApi.js
// 合成参数日志接口客户端：基于 baize-backend(192.168.23.176:9999) 的通用 Outbound 数据表 API。
// 用途：
//   1. 语料通过合成接口合成并上传白泽成功后，追加一条「语料名称 + 合成参数 + 上传时间」记录（保留全部历史）；
//   2. 上传前按话术 id 查询源话术的最新合成参数，用于参数差异比对。
// 接口文档见 baize-backend/docs/generic-api.md。线上未配置 OUTBOUND_PUSH_SECRET，浏览器可直连（CORS 已放开）。

const BASE_URL = 'http://192.168.23.176:9999';
// 通用表定位：数据库 tts / 表 corpus_synthesis_records
const DATABASE = 'tts';
const TABLE = 'corpus_synthesis_records';

// 建表请求只发送一次（模块级标记）；表已存在时服务端返回 400，同样视为成功
let tableEnsured = false;

/**
 * 获取当前登录用户名（与白泽登录态共用 localStorage，读取方式与 logger.js 保持一致）
 */
const getUsername = () => {
    try {
        const userStr = localStorage.getItem('audioEditor_user');
        if (userStr) {
            return JSON.parse(userStr)?.account || 'Anonymous';
        }
    } catch {
        // 解析失败按匿名处理
    }
    return 'Anonymous';
};

/**
 * 确保通用表已创建（幂等：每会话仅尝试一次，表已存在的报错被忽略）
 */
export const ensureTable = async () => {
    if (tableEnsured) return;
    try {
        const res = await fetch(`${BASE_URL}/api/outbound/tables`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                database: DATABASE,
                datatable: TABLE,
                columns: [
                    { name: 'record_id', type: 'TEXT' },      // 唯一键：客户端生成，保证每次上传追加新记录
                    { name: 'script_id', type: 'INTEGER' },   // 白泽话术 id
                    { name: 'script_name', type: 'TEXT' },    // 白泽话术名称（冗余存储便于排查）
                    { name: 'corpus_name', type: 'TEXT' },    // 语料名称（group.index）
                    { name: 'voice', type: 'TEXT' },          // 音色
                    { name: 'speed', type: 'TEXT' },          // 语速
                    { name: 'volume', type: 'TEXT' },         // 音量
                    { name: 'sample_rate', type: 'TEXT' },    // 采样率
                    { name: 'pitch', type: 'TEXT' },          // 音调
                    { name: 'upload_time', type: 'TEXT' },    // 上传时间（ISO 字符串，含毫秒）
                    { name: 'username', type: 'TEXT' }        // 操作人
                ],
                unique_keys: ['record_id']
            })
        });
        if (res.ok) {
            tableEnsured = true;
            return;
        }
        const body = await res.json().catch(() => null);
        const msg = body?.message || '';
        // 表已存在视为成功；其他错误（如鉴权失败）打印警告并允许下次重试
        if (res.status === 400 && /exist|已存在/i.test(msg)) {
            tableEnsured = true;
        } else {
            console.warn('创建合成参数日志表失败:', res.status, msg);
        }
    } catch (e) {
        console.warn('创建合成参数日志表请求失败:', e);
    }
};

/**
 * 追加合成参数日志记录（fire-and-forget，失败仅打印警告，绝不阻断上传流程）
 * @param {Array<{scriptId: number|string, scriptName: string, corpusName: string,
 *   params: {voice: string, speed: string, volume: string, sampleRate: string, pitch: string}}>} records
 */
export const pushSynthesisRecords = async (records) => {
    if (!records || records.length === 0) return;
    try {
        await ensureTable();
        const uploadTime = new Date().toISOString();
        const username = getUsername();
        const payloadRecords = records.map((r, i) => ({
            // 同一批内用序号兜底，避免毫秒级时间戳 + 随机数仍撞键
            record_id: `${r.scriptId}-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 8)}`,
            script_id: Number(r.scriptId),
            script_name: String(r.scriptName ?? ''),
            corpus_name: String(r.corpusName ?? ''),
            voice: String(r.params?.voice ?? ''),
            speed: String(r.params?.speed ?? ''),
            volume: String(r.params?.volume ?? ''),
            sample_rate: String(r.params?.sampleRate ?? ''),
            pitch: String(r.params?.pitch ?? ''),
            upload_time: uploadTime,
            username
        }));
        const res = await fetch(`${BASE_URL}/api/outbound/tables/${DATABASE}/${TABLE}/push`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ records: payloadRecords })
        });
        if (!res.ok) {
            console.warn('写入合成参数日志失败:', res.status, await res.text().catch(() => ''));
        }
    } catch (e) {
        console.warn('写入合成参数日志请求失败:', e);
    }
};

/**
 * 查询指定话术每个语料的最新一条合成参数记录
 * （按话术名称查询：源话术溯源表 script_trace 只记录话术名称，不含话术 id）
 * @param {string} scriptName 话术名称
 * @returns {Promise<Map<string, {voice: string, speed: string, volume: string, sample_rate: string, pitch: string, upload_time: string}>>}
 *   key 为语料名称；查询失败或无记录时返回空 Map
 */
export const fetchLatestRecordsByScriptName = async (scriptName) => {
    const result = new Map();
    if (!scriptName) return result;
    try {
        await ensureTable();
        // SQL 字符串拼接需转义单引号
        const escaped = String(scriptName).replace(/'/g, "''");
        // SQLite 特性：GROUP BY 搭配 MAX() 时，裸列取自最大值所在行，即每个语料的最新记录
        const sql = `SELECT corpus_name, voice, speed, volume, sample_rate, pitch, MAX(upload_time) AS upload_time `
            + `FROM ${TABLE} WHERE script_name = '${escaped}' GROUP BY corpus_name`;
        const res = await fetch(`${BASE_URL}/api/outbound/tables/${DATABASE}/${TABLE}/query`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ sql })
        });
        if (!res.ok) {
            console.warn('查询合成参数日志失败:', res.status, await res.text().catch(() => ''));
            return result;
        }
        const payload = await res.json();
        if (payload?.code !== 0) {
            console.warn('查询合成参数日志返回错误:', payload?.message);
            return result;
        }
        // 服务端返回 { data: { columns: [...], rows: [[...]] } }，需按列名自行组装成对象
        const columns = payload.data?.columns ?? [];
        const rows = payload.data?.rows ?? [];
        rows.forEach(row => {
            const record = {};
            columns.forEach((col, idx) => {
                record[col] = row[idx];
            });
            if (record.corpus_name) {
                result.set(String(record.corpus_name), record);
            }
        });
    } catch (e) {
        console.warn('查询合成参数日志请求失败:', e);
    }
    return result;
};
