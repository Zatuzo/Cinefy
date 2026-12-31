import { afterEach, describe, expect, it, vi } from 'vitest';
import { requestTmdbJson, TmdbError } from './tmdbRequest';

afterEach(() => {
  vi.useRealTimers();
});

describe('requestTmdbJson fallback states', () => {
  it('deduplicates concurrent requests for the same URL', async () => {
    let resolveFetch;
    const fetchMock = vi.fn(() => new Promise((resolve) => {
      resolveFetch = resolve;
    }));
    vi.stubGlobal('fetch', fetchMock);

    const first = requestTmdbJson('/deduplicated', { ttlMs: 0 });
    const second = requestTmdbJson('/deduplicated', { ttlMs: 0 });
    await Promise.resolve();
    resolveFetch({
      status: 200,
      ok: true,
      headers: { get: () => null },
      json: async () => ({ id: 42 })
    });

    await expect(Promise.all([first, second])).resolves.toEqual([{ id: 42 }, { id: 42 }]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('expires cached responses after their TTL', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({
        status: 200,
        ok: true,
        headers: { get: () => null },
        json: async () => ({ version: 1 })
      })
      .mockResolvedValueOnce({
        status: 200,
        ok: true,
        headers: { get: () => null },
        json: async () => ({ version: 2 })
      });
    vi.stubGlobal('fetch', fetchMock);

    await expect(requestTmdbJson('/ttl', { ttlMs: 100 })).resolves.toEqual({ version: 1 });
    await expect(requestTmdbJson('/ttl', { ttlMs: 100 })).resolves.toEqual({ version: 1 });
    await vi.advanceTimersByTimeAsync(101);
    await expect(requestTmdbJson('/ttl', { ttlMs: 100 })).resolves.toEqual({ version: 2 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('wraps network failures as typed TMDb errors', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));

    await expect(requestTmdbJson('/network-failure', { ttlMs: 0 })).rejects.toMatchObject({
      name: 'TmdbError',
      kind: 'network'
    });
  });

  it('retries rate-limited requests and returns a subsequent successful response', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({
        status: 429,
        ok: false,
        headers: { get: () => '0' }
      })
      .mockResolvedValueOnce({
        status: 200,
        ok: true,
        headers: { get: () => null },
        json: async () => ({ results: ['movie'] })
      });
    vi.stubGlobal('fetch', fetchMock);

    await expect(requestTmdbJson('/rate-limited', { ttlMs: 0 })).resolves.toEqual({
      results: ['movie']
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('surfaces non-retryable HTTP failures with their status', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      status: 503,
      ok: false,
      headers: { get: () => null }
    }));

    await expect(requestTmdbJson('/http-failure', { ttlMs: 0 })).rejects.toMatchObject({
      name: 'TmdbError',
      kind: 'http',
      status: 503
    });
  });

  it('aborts a pending request when its only consumer cancels', async () => {
    vi.stubGlobal('fetch', vi.fn((_url, { signal }) => new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => {
        reject(new DOMException('Aborted', 'AbortError'));
      }, { once: true });
    })));
    const controller = new AbortController();
    const request = requestTmdbJson('/cancelled', { signal: controller.signal, ttlMs: 0 });

    await Promise.resolve();
    controller.abort();

    await expect(request).rejects.toMatchObject({ name: 'TmdbError', kind: 'abort' });
  });
});
