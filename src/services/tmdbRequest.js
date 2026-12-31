export class TmdbError extends Error {
  constructor(message, { kind = 'network', status = null, retryAfterMs = null, cause } = {}) {
    super(message, { cause });
    this.name = 'TmdbError';
    this.kind = kind;
    this.status = status;
    this.retryAfterMs = retryAfterMs;
  }
}

export function isTmdbAbortError(error) {
  return error instanceof TmdbError && error.kind === 'abort';
}

const MAX_CONCURRENT_REQUESTS = 4;
const MAX_RATE_LIMIT_RETRIES = 3;
const BASE_RETRY_DELAY_MS = 500;
const MAX_RETRY_DELAY_MS = 8000;
const MAX_CACHED_RESPONSES = 300;
const responseCache = new Map();
const inFlightRequests = new Map();
const requestQueue = [];
let activeRequests = 0;

function pruneResponseCache() {
  const now = Date.now();
  for (const [url, cached] of responseCache) {
    if (cached.expiresAt <= now) responseCache.delete(url);
  }
  while (responseCache.size > MAX_CACHED_RESPONSES) {
    responseCache.delete(responseCache.keys().next().value);
  }
}

function abortError() {
  return new TmdbError('TMDb request was aborted', { kind: 'abort' });
}

function throwIfAborted(signal) {
  if (signal?.aborted) throw abortError();
}

function acquireRequestSlot(signal) {
  throwIfAborted(signal);
  if (activeRequests < MAX_CONCURRENT_REQUESTS) {
    activeRequests += 1;
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    const queued = { resolve, reject, signal, onAbort: null };
    queued.onAbort = () => {
      const index = requestQueue.indexOf(queued);
      if (index !== -1) requestQueue.splice(index, 1);
      reject(abortError());
    };
    signal?.addEventListener('abort', queued.onAbort, { once: true });
    requestQueue.push(queued);
  });
}

function releaseRequestSlot() {
  const next = requestQueue.shift();
  if (next) {
    next.signal?.removeEventListener('abort', next.onAbort);
    if (next.signal?.aborted) {
      next.reject(abortError());
      releaseRequestSlot();
      return;
    }
    next.resolve();
    return;
  }
  activeRequests -= 1;
}

function waitForRetry(delayMs, signal) {
  return new Promise((resolve, reject) => {
    throwIfAborted(signal);
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, delayMs);
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortError());
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function retryDelay(response, retryIndex) {
  const retryAfter = response.headers.get('Retry-After');
  if (retryAfter) {
    const seconds = Number(retryAfter);
    const dateDelay = Date.parse(retryAfter) - Date.now();
    const delay = Number.isFinite(seconds) ? seconds * 1000 : dateDelay;
    if (Number.isFinite(delay) && delay >= 0) return Math.min(delay, MAX_RETRY_DELAY_MS);
  }
  return Math.min(BASE_RETRY_DELAY_MS * (2 ** retryIndex), MAX_RETRY_DELAY_MS);
}

async function fetchJsonWithRetry(url, signal, ttlMs) {
  const cached = responseCache.get(url);
  if (cached && cached.expiresAt > Date.now()) return cached.data;
  if (cached) responseCache.delete(url);

  for (let attempt = 0; ; attempt += 1) {
    throwIfAborted(signal);
    await acquireRequestSlot(signal);
    let response;
    try {
      response = await fetch(url, { signal });
    } catch (cause) {
      if (signal?.aborted || cause?.name === 'AbortError') throw abortError();
      throw new TmdbError('Unable to reach TMDb', { kind: 'network', cause });
    } finally {
      releaseRequestSlot();
    }

    if (response.status === 429 && attempt < MAX_RATE_LIMIT_RETRIES) {
      await waitForRetry(retryDelay(response, attempt), signal);
      continue;
    }
    if (!response.ok) {
      const kind = response.status === 429 ? 'rate_limit' : 'http';
      throw new TmdbError(`TMDb request failed with status ${response.status}`, {
        kind,
        status: response.status,
        retryAfterMs: response.status === 429 ? retryDelay(response, attempt) : null
      });
    }

    let data;
    try {
      data = await response.json();
    } catch (cause) {
      throw new TmdbError('TMDb returned invalid JSON', { kind: 'invalid_response', cause });
    }
    if (ttlMs > 0) responseCache.set(url, { data, expiresAt: Date.now() + ttlMs });
    return data;
  }
}

function subscribeToRequest(entry, signal) {
  throwIfAborted(signal);
  const subscriber = {};
  entry.subscribers.add(subscriber);
  return new Promise((resolve, reject) => {
    let settled = false;
    const release = () => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener('abort', onAbort);
      entry.subscribers.delete(subscriber);
      if (entry.subscribers.size === 0 && inFlightRequests.get(entry.key) === entry) {
        entry.controller.abort();
      }
    };
    const onAbort = () => {
      release();
      reject(abortError());
    };
    signal?.addEventListener('abort', onAbort, { once: true });
    entry.promise.then(
      (data) => {
        if (settled) return;
        release();
        resolve(data);
      },
      (error) => {
        if (settled) return;
        release();
        reject(error);
      }
    );
  });
}

export function requestTmdbJson(url, { signal, ttlMs = 60_000 } = {}) {
  throwIfAborted(signal);
  pruneResponseCache();
  const cached = responseCache.get(url);
  if (cached && cached.expiresAt > Date.now()) return Promise.resolve(cached.data);
  if (cached) responseCache.delete(url);

  let entry = inFlightRequests.get(url);
  if (!entry) {
    const controller = new AbortController();
    entry = { key: url, controller, subscribers: new Set(), promise: null };
    entry.promise = fetchJsonWithRetry(url, controller.signal, ttlMs)
      .finally(() => {
        if (inFlightRequests.get(url) === entry) inFlightRequests.delete(url);
      });
    inFlightRequests.set(url, entry);
  }
  return subscribeToRequest(entry, signal);
}
