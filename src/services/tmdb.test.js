import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  FALLBACK_WATCH_REGIONS,
  fetchWatchProviderRegions,
  searchTMDbMovies
} from './tmdb';

afterEach(() => {
  localStorage.removeItem('cinefy_watch_regions_v1');
});

describe('TMDb consumer fallbacks', () => {
  it('returns an empty search result when TMDb is unavailable', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));

    await expect(searchTMDbMovies(`offline ${Date.now()}`)).resolves.toEqual([]);
  });

  it('returns supported fallback watch regions when the request fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));

    await expect(fetchWatchProviderRegions()).resolves.toEqual(FALLBACK_WATCH_REGIONS);
  });
});
