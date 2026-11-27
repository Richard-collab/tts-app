// src/utils/sourceScriptApi.js
// 「查询源话术」接口：根据当前话术名称查询其源话术（该话术由哪个话术复制/派生而来）。
// 数据源：9999 通用表 baize_script.script_trace（白泽话术复制溯源记录），
// 表结构：operate_time / origin_script_name / target_script_name / user_account。

const BASE_URL = 'http://192.168.23.176:9999';
const DATABASE = 'baize_script';
const TABLE = 'script_trace';

/**
 * 查询指定话术的源话术
 * @param {string} scriptName 当前话术名称
 * @returns {Promise<{scriptName: string, operateTime: string} | null>}
 *   源话术名称与复制时间；无溯源记录或查询失败时返回 null
 */
export const fetchSourceScript = async (scriptName) => {
    if (!scriptName) return null;
    try {
        // SQL 字符串拼接需转义单引号（与 calling-performance-hub 的用法一致）
        const escaped = String(scriptName).replace(/'/g, "''");
        // 同一话术可能被复制多次，取 operate_time 最新的一条溯源记录
        const sql = `SELECT origin_script_name, operate_time FROM ${TABLE} `
            + `WHERE target_script_name = '${escaped}' ORDER BY operate_time DESC LIMIT 1`;
        const res = await fetch(`${BASE_URL}/api/outbound/tables/${DATABASE}/${TABLE}/query`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ sql })
        });
        if (!res.ok) {
            console.warn('查询源话术失败:', res.status, await res.text().catch(() => ''));
            return null;
        }
        const payload = await res.json();
        if (payload?.code !== 0) {
            console.warn('查询源话术返回错误:', payload?.message);
            return null;
        }
        const row = payload.data?.rows?.[0];
        if (!row) return null; // 无溯源记录：该话术不是复制而来
        const columns = payload.data?.columns ?? [];
        const record = {};
        columns.forEach((col, idx) => {
            record[col] = row[idx];
        });
        // 溯源表中 origin_script_name 统一带有前导冒号（数据录入格式），使用时需去掉
        const originName = String(record.origin_script_name ?? '').replace(/^:/, '');
        if (!originName) return null;
        return { scriptName: originName, operateTime: record.operate_time };
    } catch (e) {
        console.warn('查询源话术请求失败:', e);
        return null;
    }
};
