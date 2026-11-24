const BASE_URL = 'http://ai.api.bountech.com/aiprod';

// ---------- Auth-expired handling ----------
// When a Baize API call returns 403 (token expired/invalid), we notify the
// registered handler (usually the login dialog in useBaizeAuth) so the user
// can re-login and get a fresh token.
let authExpiredHandler = null;

export function setAuthExpiredHandler(handler) {
    authExpiredHandler = handler;
    console.log('[baizeApi] auth-expired handler registered');
}

function notifyAuthExpired(detail) {
    console.warn('[baizeApi] auth expired detected, notifying handler', detail);
    if (typeof authExpiredHandler === 'function') {
        try {
            authExpiredHandler();
        } catch (e) {
            console.error('authExpiredHandler error', e);
        }
    } else {
        console.error('[baizeApi] auth expired but NO handler registered!');
    }
}

/**
 * Heuristically decide whether an error response means the Baize token
 * expired / is invalid. The proxy may surface this as an HTTP 403, or as
 * HTTP 200 with a business error body, so we check both.
 */
function isAuthError(status, data) {
    if (status === 401 || status === 403) return true;
    if (!data || typeof data !== 'object') return false;
    const code = data.code ?? data.status;
    if (code === 401 || code === 403 || code === '401' || code === '403') return true;
    const msg = String(data.msg || data.message || '');
    return /token|登录|登陆|鉴权|授权|未授权|失效/i.test(msg);
}

/**
 * Parse the error response body (best-effort) and throw a descriptive Error.
 * Triggers the auth-expired flow when the response looks like a 403.
 */
async function throwApiError(response, fallbackMsg) {
    let errorData = {};
    try {
        errorData = await response.json();
    } catch {
        // body wasn't JSON, ignore
    }

    if (isAuthError(response.status, errorData)) {
        notifyAuthExpired({ url: response.url, status: response.status, body: errorData });
    }

    throw new Error(
        (errorData && (errorData.msg || errorData.message)) ||
        `${fallbackMsg}: ${response.status}`
    );
}

// Login
export async function login(username, password) {
  const formData = new FormData();
  formData.append('account', username);
  formData.append('password', password);

  // User provided specific endpoint for login in snippet
  // ${BASE_URL}/AiSpeech/admin/login
  const url = `${BASE_URL}/AiSpeech/admin/login`;

  // NOTE: For login, we might need proxy too if CORS is an issue,
  // but user's snippet didn't use proxy for login, so we try direct first.
  // Actually, snippet in edit.html used direct fetch.
  // But subsequent snippets used /api/proxy/get.
  // We'll try direct first as per snippet.

  try {
      const response = await fetch(url, {
          method: 'POST',
          body: formData
      });

      if (!response.ok) {
          const text = await response.text();
          throw new Error(`Login failed: ${response.status} ${text}`);
      }
      return await response.json();
  } catch (e) {
      console.error("Login error", e);
      throw e;
  }
}

function getTomorrowEndString() {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const yyyy = tomorrow.getFullYear();
    const mm = String(tomorrow.getMonth() + 1).padStart(2, '0');
    const dd = String(tomorrow.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd} 23:59:59`;
}

// Fetch Scripts
// 后端 status 为必填枚举（STOP/ACTIVE/PREVIEW/VERIFY/EDIT/REJECT），无法传空全量拉取，
// 因此并发请求所有状态后在客户端按 id 去重合并，实现全量拉取
const ALL_SCRIPT_STATUSES = ['STOP', 'ACTIVE', 'PREVIEW', 'VERIFY', 'EDIT', 'REJECT'];
export { ALL_SCRIPT_STATUSES };

// 六个话术状态对应的中文展示标签
const SCRIPT_STATUS_LABELS = {
  STOP: '已停用',
  ACTIVE: '已启用',
  PREVIEW: '预览中',
  VERIFY: '验听中',
  EDIT: '编辑中',
  REJECT: '已驳回',
};
export { SCRIPT_STATUS_LABELS };

/**
 * 拉取话术列表。
 * @param {string} token - 登录 token
 * @param {string[]} [statuses=ALL_SCRIPT_STATUSES] - 需要拉取的话术状态列表；
 *        后端 status 为必填枚举，因此按所选状态分别请求后在客户端合并去重。
 *        传入空数组时直接返回空列表，不发请求。
 */
export async function fetchScripts(token, statuses = ALL_SCRIPT_STATUSES) {
    // 未选择任何状态时直接返回空结果，避免无意义的请求
    if (!Array.isArray(statuses) || statuses.length === 0) {
        return { code: '2000', data: [] };
    }

    const targetUrl = `${BASE_URL}/AiSpeech/scriptEditor/findAllScriptInPermission`;

    // 并发拉取所选状态的剧本列表
    const results = await Promise.all(statuses.map(async (status) => {
        const proxyUrl = `/api/proxy/post?url=${encodeURIComponent(targetUrl)}`;

        const body = {
            status: status,
            startTime: '2010-01-01 00:00:00',
            endTime: getTomorrowEndString(),
        };

        const response = await fetch(proxyUrl, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'token': token
            },
            body: JSON.stringify(body)
        });

        if (!response.ok) {
            await throwApiError(response, `Fetch scripts failed (status=${status})`);
        }
        const result = await response.json();
        if (isAuthError(response.status, result)) {
            notifyAuthExpired({ url: response.url, status: response.status, body: result });
        }
        return result;
    }));

    // 合并所有状态的结果并按 id 去重，保持调用方期望的返回结构 { code, data }
    const merged = new Map();
    for (const result of results) {
        if (String(result.code) === '2000' && Array.isArray(result.data)) {
            for (const item of result.data) {
                merged.set(item.id, item);
            }
        }
    }
    return { code: '2000', data: Array.from(merged.values()) };
}

// Fetch Corpus for Script
export async function fetchScriptCorpus(token, scriptId) {
    const targetUrl = `${BASE_URL}/AiSpeech/scriptCorpus/audioList`;
    const proxyUrl = `/api/proxy/post?url=${encodeURIComponent(targetUrl)}`;

    console.log(`Fetching corpus from: ${proxyUrl} for scriptId: ${scriptId}`);

    const response = await fetch(proxyUrl, {
        method: 'POST',
        headers: {
            'accept': '*/*',
            'content-type': 'application/json',
            'token': token
        },
        body: JSON.stringify({ scriptId: scriptId })
    });

    if (!response.ok) {
        await throwApiError(response, 'Fetch corpus failed');
    }
    const result = await response.json();
    if (isAuthError(response.status, result)) {
        notifyAuthExpired({ url: response.url, status: response.status, body: result });
    }
    return result;
}

// Upload Audio
export async function uploadAudio(token, contentId, wavBlob, filename) {
    // Ensure filename is provided
    if (!filename) {
        console.warn('uploadAudio: filename missing, defaulting to audio.wav');
        filename = 'audio.wav';
    }
    console.log('Uploading audio:', filename);
    console.log(filename);

    const targetUrl = `${BASE_URL}/AiSpeech/scriptCorpus/importSingle?contentId=${contentId}`;
    const proxyUrl = `/api/proxy/post?url=${encodeURIComponent(targetUrl)}`;

    console.log(`Uploading audio to: ${proxyUrl} for contentId: ${contentId}`);

    const formData = new FormData();
    formData.append('file', wavBlob, filename);

    const response = await fetch(proxyUrl, {
        method: 'POST',
        headers: {
            'token': token
        },
        body: formData
    });

    if (!response.ok) {
        // Pass specific error message if available; triggers auth-expired on 403
        await throwApiError(response, 'Upload audio failed');
    }
    return await response.json();
}

// Update Text
export async function updateScriptText(token, contentId, corpusId, scriptId, newText) {
    const targetUrl = `${BASE_URL}/AiSpeech/scriptCorpus/updateOneCorpusContent`;
    const proxyUrl = `/api/proxy/post?url=${encodeURIComponent(targetUrl)}`;

    console.log(`[Placeholder] Updating text for contentId ${contentId} to: "${newText}"`);

    const content = newText;

        const response = await fetch(proxyUrl, {
        method: 'POST',
        headers: {
            'token': token,
            'content-type': 'application/json'
        },
        body: JSON.stringify({ 
            content: content,
            contentId: contentId,
            corpusId: corpusId,
            scriptId: scriptId,

        })
    });

    if (!response.ok) {
        // Pass specific error message if available; triggers auth-expired on 403
        await throwApiError(response, 'Update content text failed');
    }
    return await response.json();
}

// Lock Script
export async function lockScript(token, scriptId) {
    const http_url = `${BASE_URL}/AiSpeech/scriptEditor/lockOneScript?scriptId=${scriptId}`;
    // 发送POST请求
    const response = await fetch(`/api/proxy/post?url=${encodeURIComponent(http_url)}`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'token': token
        },
        body: JSON.stringify({}),
    });

    if (!response.ok) {
        await throwApiError(response, `HTTP错误`);
    }

    const result = await response.json();

    if (result.code === '2000') {
        return result;
    }
    // Token expired/invalid reported in body
    if (isAuthError(response.status, result)) {
        notifyAuthExpired({ url: response.url, status: response.status, body: result });
    }
    throw new Error(result.msg || '话术锁定失败');
}

// Unlock Script
export async function unlockScript(token, scriptId) {
    const http_url = `${BASE_URL}/AiSpeech/scriptEditor/unLockOneScript?scriptId=${scriptId}`;

    // 发送POST请求
    const response = await fetch(`/api/proxy/post?url=${encodeURIComponent(http_url)}`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'token': token
        },
        body: JSON.stringify({}),
    });

    if (!response.ok) {
        await throwApiError(response, `HTTP错误`);
    }

    const result = await response.json();

    if (result.code === '2000') {
        return result;
    }
    // Token expired/invalid reported in body
    if (isAuthError(response.status, result)) {
        notifyAuthExpired({ url: response.url, status: response.status, body: result });
    }
    throw new Error(result.msg || '话术解锁失败');
}

// Verify Audio (mark as played / listened)
export async function verifyAudio(token, contentId) {
    const targetUrl = `${BASE_URL}/AiSpeech/scriptCorpus/updatePlayedAudio?id=${contentId}`;
    const proxyUrl = `/api/proxy/post?url=${encodeURIComponent(targetUrl)}`;

    const response = await fetch(proxyUrl, {
        method: 'POST',
        headers: {
            'token': token
        }
    });

    if (!response.ok) {
        await throwApiError(response, 'Verify audio failed');
    }

    return await response.json();
}

// Helper: AudioBuffer to WAV (from provided snippet or existing code)
// We already have bufferToWave in TtsEditor.jsx, we can reuse or duplicate.
// Since this is a service file, maybe it shouldn't depend on DOM specific things unless necessary.
// But TtsEditor.jsx has the logic. We'll pass the blob from the component.

// Fetch Remote Audio (via Proxy)
export async function fetchRemoteAudio(audioUrl) {
    if (!audioUrl) return null;

    // Check if the URL is already a proxy URL or local
    if (audioUrl.startsWith('blob:') || audioUrl.startsWith('data:')) {
        const response = await fetch(audioUrl);
        return await response.blob();
    }

    const proxyUrl = `/api/proxy/get?url=${encodeURIComponent(audioUrl)}`;
    console.log(`Fetching remote audio via proxy: ${proxyUrl}`);

    const response = await fetch(proxyUrl, {
        method: 'GET',
        headers: {
            'accept': '*/*',
        },
    });

    if (!response.ok) {
        throw new Error(`Fetch audio failed: ${response.status}`);
    }
    return await response.blob();
}
