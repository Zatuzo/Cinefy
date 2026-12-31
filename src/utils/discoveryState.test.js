import { describe, expect, it } from 'vitest';
import {
  createDiscoveryState,
  discoveryReducer,
  readDiscoveryParams,
  writeDiscoveryParams
} from './discoveryState';

describe('discovery state', () => {
  it('hydrates and serializes multiple facets without overwriting unrelated URL parameters', () => {
    const params = readDiscoveryParams(
      '?movie=123&q=Moon&genres=878,28&yearFrom=2000&yearTo=2020&rating=7&sort=vote_average.desc'
    );

    expect(params).toMatchObject({
      query: 'Moon',
      genres: ['28', '878'],
      yearFrom: '2000',
      yearTo: '2020',
      minRating: '7',
      sortBy: 'vote_average.desc'
    });
    expect(writeDiscoveryParams(new URLSearchParams('movie=123'), params).toString())
      .toBe('movie=123&q=Moon&genres=28%2C878&yearFrom=2000&yearTo=2020&rating=7&sort=vote_average.desc');
  });

  it('ignores stale responses and rolls failed optimistic controls back to the last successful filters', () => {
    let state = createDiscoveryState();
    state = discoveryReducer(state, {
      type: 'SET_PARAMS',
      patch: { query: 'Arrival', genres: ['878'] }
    });
    const successfulParams = state.params;
    state = discoveryReducer(state, { type: 'REQUEST_STARTED', requestId: 2 });
    state = discoveryReducer(state, {
      type: 'REQUEST_SUCCEEDED',
      requestId: 2,
      params: successfulParams,
      results: [{ id: 1 }]
    });

    state = discoveryReducer(state, {
      type: 'SET_PARAMS',
      patch: { query: 'Blade Runner', genres: [] }
    });
    const failedRequestId = 4;
    const requestVersion = state.effectVersion;
    state = discoveryReducer(state, { type: 'REQUEST_STARTED', requestId: failedRequestId });
    state = discoveryReducer(state, {
      type: 'REQUEST_FAILED',
      requestId: failedRequestId,
      error: 'TMDb unavailable'
    });

    expect(state.params).toEqual(successfulParams);
    expect(state.results).toEqual([{ id: 1 }]);
    expect(state.status).toBe('error');
    expect(state.error).toBe('TMDb unavailable');
    expect(state.effectVersion).toBe(requestVersion);
    expect(discoveryReducer(state, {
      type: 'REQUEST_SUCCEEDED',
      requestId: failedRequestId,
      params: successfulParams,
      results: []
    })).toBe(state);
  });
});
