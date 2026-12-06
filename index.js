/**
 * dsh-minimax-usage — host half.
 *
 * Serves one small read-only JSON snapshot of the MiniMax Token Plan quotas.
 * The browser never sees the subscription key: it is resolved on the Host
 * from `ctx.credentials` (Settings → Models) with a process environment
 * fallback, then exchanged for the official usage payload.
 */

const REGIONS = {
  cn: {
    keyRef: 'MINIMAX_CN_API_KEY',
    urls: [
      'https://api.minimaxi.com/v1/token_plan/remains',
      'https://www.minimaxi.com/v1/token_plan/remains',
    ],
  },
  global: {
    keyRef: 'MINIMAX_API_KEY',
    urls: [
      'https://www.minimax.io/v1/token_plan/remains',
      'https://api.minimax.io/v1/token_plan/remains',
    ],
  },
};

const OK_TTL_MS = 60_000;
const ERROR_TTL_MS = 15_000;
const FETCH_TIMEOUT_MS = 8_000;
const ROUTE = '/minimax-usage/api/usage';

const UNCONFIGURED_MESSAGE =
  '未配置 MiniMax 订阅 Key。请在 设置 → 模型 中填写订阅 Key（MINIMAX_CN_API_KEY / MINIMAX_API_KEY）。';
const AUTH_MESSAGE =
  'Key 无效或不是订阅 Key。Token Plan 用量查询必须使用订阅 Key，不能使用普通按量付费 API Key。';

class UsageError extends Error {
  constructor(code, message, status) {
    super(message);
    this.name = 'UsageError';
    this.code = code;
    this.status = status;
  }
}

class UsageService {
  constructor(ctx) {
    this.ctx = ctx;
    this.cache = new Map();
    this.inflight = new Map();
  }

  /**
   * Return the cached snapshot when fresh, otherwise fetch it once.
   * Concurrent callers share one in-flight request per region.
   */
  async snapshot(region) {
    const now = Date.now();
    const hit = this.cache.get(region);
    if (hit !== undefined) {
      const ttl = hit.payload.error === undefined ? OK_TTL_MS : ERROR_TTL_MS;
      if (now - hit.at < ttl) return hit.payload;
    }

    const busy = this.inflight.get(region);
    if (busy !== undefined) return busy;

    const request = this.load(region)
      .then((payload) => {
        this.cache.set(region, { at: Date.now(), payload });
        return payload;
      })
      .finally(() => {
        this.inflight.delete(region);
      });
    this.inflight.set(region, request);
    return request;
  }

  async load(region) {
    const key = await this.resolveKey(region);
    if (key === undefined) {
      return this.failure(region, new UsageError('unconfigured', UNCONFIGURED_MESSAGE));
    }

    try {
      const payload = await fetchRemains(region, key);
      const account = normalizeRemains(payload, region);
      return {
        region,
        ok: true,
        fetchedAt: Date.now(),
        planName: account.planName,
        models: account.models,
      };
    } catch (error) {
      return this.failure(region, toUsageError(error));
    }
  }

  failure(region, error) {
    const previous = this.cache.get(region)?.payload;
    const canReuse =
      error.code !== 'unconfigured' &&
      previous !== undefined &&
      previous.ok === true &&
      Array.isArray(previous.models) &&
      previous.models.length > 0;

    if (canReuse) {
      return {
        ...previous,
        stale: true,
        error: error.message,
        errorCode: error.code,
        ...(error.status === undefined ? {} : { status: error.status }),
      };
    }

    return {
      region,
      ok: false,
      fetchedAt: null,
      models: [],
      error: error.message,
      errorCode: error.code,
      ...(error.status === undefined ? {} : { status: error.status }),
    };
  }

  async resolveKey(region) {
    const { keyRef } = REGIONS[region];

    const credentials = this.ctx.get?.('credentials');
    if (credentials !== undefined && typeof credentials.resolve === 'function') {
      try {
        const hit = await credentials.resolve(keyRef);
        const value = hit?.value;
        if (typeof value === 'string' && value.length > 0) return value;
      } catch {
        // Fall through to the process environment.
      }
    }

    const ambient = process.env[keyRef];
    return typeof ambient === 'string' && ambient.length > 0 ? ambient : undefined;
  }
}

async function fetchRemains(region, key) {
  let lastError;
  for (const url of REGIONS[region].urls) {
    try {
      return await fetchOne(url, key);
    } catch (error) {
      const usageError = toUsageError(error);
      lastError = usageError;
      if (usageError.code !== 'network' && usageError.code !== 'timeout') throw usageError;
    }
  }
  throw lastError ?? new UsageError('network', '无法连接 MiniMax');
}

async function fetchOne(url, key) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${key}`,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });

    const text = await response.text();
    let body;
    if (text.trim().length > 0) {
      try {
        body = JSON.parse(text);
      } catch {
        body = undefined;
      }
    }

    if (!response.ok) throw httpError(response.status, body);
    if (body === undefined) throw new UsageError('payload', '无法解析用量数据');
    return body;
  } catch (error) {
    if (error instanceof UsageError) throw error;
    if (error?.name === 'AbortError') throw new UsageError('timeout', '查询超时');
    const cause = causeMessage(error);
    throw new UsageError(
      'network',
      cause === undefined ? '无法连接 MiniMax' : `无法连接 MiniMax（${cause}）`,
    );
  } finally {
    clearTimeout(timer);
  }
}

function httpError(status, body) {
  const message = statusMessageOf(body);
  if (status === 401 || status === 403 || isAuthMessage(message)) {
    return new UsageError('auth', AUTH_MESSAGE, status);
  }
  if (typeof message === 'string' && message.length > 0) {
    return new UsageError('http', message, status);
  }
  return new UsageError('http', `查询失败 (HTTP ${status})`, status);
}

function normalizeRemains(payload, region) {
  const root = asRecord(payload);
  if (root === undefined) throw new UsageError('payload', '无法解析用量数据');

  const base = asRecord(root.base_resp);
  const statusCode = asNumber(base?.status_code);
  const statusMessage = asString(base?.status_msg);
  if (statusCode !== undefined && statusCode !== 0) {
    if (statusCode === 1004 || statusCode === 2049 || isAuthMessage(statusMessage ?? '')) {
      throw new UsageError('auth', AUTH_MESSAGE);
    }
    throw new UsageError('api', statusMessage ?? `MiniMax 返回错误 (${statusCode})`);
  }

  const rows = modelRowsOf(root);
  if (rows === undefined) throw new UsageError('payload', '无模型配额数据');

  const models = [];
  for (const row of rows) {
    const model = normalizeModel(row);
    if (model !== undefined) models.push(model);
  }
  if (models.length === 0) throw new UsageError('payload', '无模型配额数据');

  return {
    region,
    planName: planNameOf(root, rows),
    models,
  };
}

function normalizeModel(row) {
  const name = asString(row.model_name) ?? asString(row.name) ?? asString(row.model);
  if (name === undefined) return undefined;

  const intervalRemainingPercent = remainingPercent(row, 'interval');
  const weeklyRemainingPercent = remainingPercent(row, 'weekly');
  const intervalRemainsTimeMs = remainsMs(row, 'interval');
  const weeklyRemainsTimeMs = remainsMs(row, 'weekly');
  const now = Date.now();

  return {
    name,
    included: isIncluded(row),
    ...optionalNumber('intervalRemainingPercent', intervalRemainingPercent),
    ...optionalNumber('weeklyRemainingPercent', weeklyRemainingPercent),
    ...optionalNumber('intervalRemainsTimeMs', intervalRemainsTimeMs),
    ...optionalNumber('weeklyRemainsTimeMs', weeklyRemainsTimeMs),
    ...optionalNumber('intervalEndAt', endAt(row, 'interval', now, intervalRemainsTimeMs)),
    ...optionalNumber('weeklyEndAt', endAt(row, 'weekly', now, weeklyRemainsTimeMs)),
  };
}

function remainingPercent(row, windowName) {
  const percent = pickNumber(row, [
    `current_${windowName}_remaining_percent`,
    `${windowName}_remaining_percent`,
    `current_${windowName}_remain_percent`,
  ]);
  if (percent !== undefined) return clamp(percent, 0, 100);

  const remaining = pickNumber(row, [
    `current_${windowName}_remaining_count`,
    `current_${windowName}_remains_count`,
    `${windowName}_remaining_count`,
    `${windowName}_remains_count`,
  ]);
  const total = pickNumber(row, [
    `current_${windowName}_total_count`,
    `${windowName}_total_count`,
  ]);
  if (remaining !== undefined && total !== undefined && total > 0) {
    return clamp((remaining / total) * 100, 0, 100);
  }

  // The legacy remains API calls the remaining quota "usage_count".
  const usageAsRemaining = pickNumber(row, [
    `current_${windowName}_usage_count`,
    `${windowName}_usage_count`,
  ]);
  if (usageAsRemaining !== undefined && total !== undefined && total > 0) {
    return clamp((usageAsRemaining / total) * 100, 0, 100);
  }

  return undefined;
}

function remainsMs(row, windowName) {
  const keys =
    windowName === 'interval'
      ? ['remains_time', 'current_interval_remains_time', 'interval_remains_time']
      : ['weekly_remains_time', 'current_weekly_remains_time'];
  const value = pickNumber(row, keys);
  if (value === undefined || value < 0) return undefined;
  return value;
}

function endAt(row, windowName, now, remainsTimeMs) {
  const raw = pickNumber(row, [
    windowName === 'interval' ? 'end_time' : 'weekly_end_time',
    `current_${windowName}_end_time`,
    `${windowName}_end_time`,
  ]);
  const normalized = normalizeEpochMs(raw);
  if (normalized !== undefined) return normalized;
  if (remainsTimeMs !== undefined) return now + remainsTimeMs;
  return undefined;
}

function isIncluded(row) {
  const quotas = [
    row.current_interval_quota,
    row.current_weekly_quota,
    row.interval_quota,
    row.weekly_quota,
    row.quota,
  ]
    .map(asNumber)
    .filter((value) => value !== undefined);
  if (quotas.length === 0) return true;
  return quotas.some((value) => value > 0);
}

function planNameOf(root, rows) {
  const fromRoot =
    asString(root.current_subscribe_title) ??
    asString(root.plan_name) ??
    asString(root.subscribe_title) ??
    asString(root.plan);
  if (fromRoot !== undefined) return fromRoot;

  for (const row of rows) {
    const fromRow =
      asString(row.current_subscribe_title) ??
      asString(row.plan_name) ??
      asString(row.subscribe_title) ??
      asString(row.plan);
    if (fromRow !== undefined) return fromRow;
  }
  return undefined;
}

function modelRowsOf(root) {
  const data = asRecord(root.data);
  const raw =
    root.model_remains ??
    root.models ??
    data?.model_remains ??
    data?.models ??
    (Array.isArray(root.data) ? root.data : undefined);
  if (!Array.isArray(raw)) return undefined;
  return raw.filter((row) => asRecord(row) !== undefined);
}

function statusMessageOf(body) {
  const root = asRecord(body);
  if (root === undefined) return undefined;
  const base = asRecord(root.base_resp);
  return (
    asString(base?.status_msg) ??
    asString(root.message) ??
    asString(root.error)
  );
}

function isAuthMessage(message) {
  return /cookie is missing|log in again|unauthorized|invalid api key|invalid token|status_code["\s:]*1004|not a subscription/i.test(
    message,
  );
}

function normalizeEpochMs(value) {
  if (value === undefined || value <= 0) return undefined;
  if (value > 1e12) return value;
  if (value > 1e9) return value * 1000;
  return undefined;
}

function pickNumber(row, keys) {
  for (const key of keys) {
    const value = asNumber(row[key]);
    if (value !== undefined) return value;
  }
  return undefined;
}

function optionalNumber(key, value) {
  return value === undefined ? {} : { [key]: value };
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function asRecord(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return undefined;
  return value;
}

function asNumber(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

function asString(value) {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function causeMessage(error) {
  const cause = error?.cause;
  if (cause instanceof Error) return cause.message;
  if (typeof cause === 'string' && cause.length > 0) return cause;
  return undefined;
}

function toUsageError(error) {
  if (error instanceof UsageError) return error;
  const message = error instanceof Error ? error.message : String(error);
  return new UsageError('unknown', message.length > 0 ? message : '查询失败');
}

function sendJson(response, status, body) {
  response.statusCode = status;
  response.setHeader('Content-Type', 'application/json; charset=utf-8');
  response.setHeader('Cache-Control', 'no-store');
  response.end(JSON.stringify(body));
}

function createHandler(service) {
  return (request, response) => {
    let region;
    try {
      region = new URL(String(request.url ?? ''), 'http://127.0.0.1').searchParams.get('region');
    } catch {
      region = null;
    }

    if (region !== 'cn' && region !== 'global') {
      sendJson(response, 400, { errorCode: 'region', error: 'unknown region' });
      return;
    }

    const method = String(request.method ?? 'GET').toUpperCase();
    if (method !== 'GET' && method !== 'HEAD') {
      sendJson(response, 405, { errorCode: 'method', error: 'method not allowed' });
      return;
    }

    service
      .snapshot(region)
      .then((payload) => sendJson(response, 200, payload))
      .catch((error) => {
        sendJson(response, 200, {
          region,
          ok: false,
          fetchedAt: null,
          models: [],
          errorCode: 'unknown',
          error: error instanceof Error ? error.message : String(error),
        });
      });
  };
}

/**
 * Mount the usage route on the Host web server.
 * @param ctx - Host plugin context.
 */
export function apply(ctx) {
  const service = new UsageService(ctx);

  if (typeof ctx.inject !== 'function') {
    console.warn('[dsh-minimax-usage] ctx.inject unavailable; usage route disabled');
    return;
  }

  ctx.inject(['webServer'], (scope) => {
    const server = scope.get('webServer');
    if (server === undefined || typeof server.register !== 'function') {
      console.warn('[dsh-minimax-usage] webServer unavailable; usage route disabled');
      return;
    }

    scope.effect(
      () => server.register({
        kind: 'exact',
        path: ROUTE,
        handler: createHandler(service),
      }),
      'dsh-minimax-usage: status route',
    );
  });
}
