export const DISCOVERY_GENRES = [
  { id: 28, name: 'Action' },
  { id: 12, name: 'Adventure' },
  { id: 16, name: 'Animation' },
  { id: 35, name: 'Comedy' },
  { id: 80, name: 'Crime' },
  { id: 99, name: 'Documentary' },
  { id: 18, name: 'Drama' },
  { id: 10751, name: 'Family' },
  { id: 14, name: 'Fantasy' },
  { id: 36, name: 'History' },
  { id: 27, name: 'Horror' },
  { id: 10402, name: 'Music' },
  { id: 9648, name: 'Mystery' },
  { id: 10749, name: 'Romance' },
  { id: 878, name: 'Science Fiction' },
  { id: 53, name: 'Thriller' },
  { id: 10752, name: 'War' },
  { id: 37, name: 'Western' }
];

export const DISCOVERY_SORTS = [
  { value: 'popularity.desc', label: 'Most popular' },
  { value: 'vote_average.desc', label: 'Highest rated' },
  { value: 'primary_release_date.desc', label: 'Newest first' }
];

export const DEFAULT_DISCOVERY_PARAMS = {
  query: '',
  genres: [],
  yearFrom: '',
  yearTo: '',
  minRating: '0',
  sortBy: 'popularity.desc'
};

const genreIds = new Set(DISCOVERY_GENRES.map(({ id }) => String(id)));
const sortValues = new Set(DISCOVERY_SORTS.map(({ value }) => value));
const currentYear = new Date().getFullYear();

export function normalizeDiscoveryParams(params = {}) {
  const yearFrom = /^\d{4}$/.test(String(params.yearFrom || ''))
    ? String(Math.min(currentYear, Math.max(1888, Number(params.yearFrom))))
    : '';
  let yearTo = /^\d{4}$/.test(String(params.yearTo || ''))
    ? String(Math.min(currentYear, Math.max(1888, Number(params.yearTo))))
    : '';

  if (yearFrom && yearTo && Number(yearFrom) > Number(yearTo)) {
    yearTo = yearFrom;
  }

  const minRating = ['0', '6', '7', '8'].includes(String(params.minRating))
    ? String(params.minRating)
    : '0';

  return {
    query: String(params.query || '').slice(0, 120),
    genres: [...new Set((Array.isArray(params.genres) ? params.genres : [])
      .map(String)
      .filter((id) => genreIds.has(id)))].sort((a, b) => Number(a) - Number(b)),
    yearFrom,
    yearTo,
    minRating,
    sortBy: sortValues.has(params.sortBy) ? params.sortBy : DEFAULT_DISCOVERY_PARAMS.sortBy
  };
}

export function readDiscoveryParams(search = '') {
  const searchParams = new URLSearchParams(search);
  return normalizeDiscoveryParams({
    query: searchParams.get('q'),
    genres: (searchParams.get('genres') || '').split(',').filter(Boolean),
    yearFrom: searchParams.get('yearFrom'),
    yearTo: searchParams.get('yearTo'),
    minRating: searchParams.get('rating'),
    sortBy: searchParams.get('sort')
  });
}

export function writeDiscoveryParams(searchParams, params) {
  const normalized = normalizeDiscoveryParams(params);
  ['q', 'genres', 'yearFrom', 'yearTo', 'rating', 'sort'].forEach((key) => {
    searchParams.delete(key);
  });

  if (normalized.query) searchParams.set('q', normalized.query);
  if (normalized.genres.length) searchParams.set('genres', normalized.genres.join(','));
  if (normalized.yearFrom) searchParams.set('yearFrom', normalized.yearFrom);
  if (normalized.yearTo) searchParams.set('yearTo', normalized.yearTo);
  if (normalized.minRating !== '0') searchParams.set('rating', normalized.minRating);
  if (normalized.sortBy !== DEFAULT_DISCOVERY_PARAMS.sortBy) {
    searchParams.set('sort', normalized.sortBy);
  }
  return searchParams;
}

export function discoveryReducer(state, action) {
  switch (action.type) {
    case 'SET_PARAMS': {
      const params = normalizeDiscoveryParams({ ...state.params, ...action.patch });
      return {
        ...state,
        params,
        requestId: state.requestId + 1,
        effectVersion: state.effectVersion + 1,
        status: 'loading',
        error: '',
        urlSyncMode: action.historyMode || 'replace'
      };
    }
    case 'HYDRATE_PARAMS':
      return {
        ...state,
        params: normalizeDiscoveryParams(action.params),
        requestId: state.requestId + 1,
        effectVersion: state.effectVersion + 1,
        status: 'loading',
        error: '',
        urlSyncMode: 'none'
      };
    case 'RETRY':
      return {
        ...state,
        effectVersion: state.effectVersion + 1,
        status: 'loading',
        error: ''
      };
    case 'REQUEST_STARTED':
      return { ...state, requestId: action.requestId, status: 'loading', error: '' };
    case 'REQUEST_SUCCEEDED':
      if (action.requestId !== state.requestId) return state;
      return {
        ...state,
        results: action.results,
        committedParams: action.params,
        status: action.results.length ? 'success' : 'empty',
        error: ''
      };
    case 'REQUEST_FAILED':
      if (action.requestId !== state.requestId) return state;
      return {
        ...state,
        params: state.committedParams,
        requestId: state.requestId + 1,
        status: 'error',
        error: action.error,
        urlSyncMode: 'replace'
      };
    case 'URL_SYNCED':
      return state.urlSyncMode === 'none' ? state : { ...state, urlSyncMode: 'none' };
    default:
      return state;
  }
}

export function createDiscoveryState(params) {
  if (!params) {
    params = typeof window === 'undefined'
      ? DEFAULT_DISCOVERY_PARAMS
      : readDiscoveryParams(window.location.search);
  }
  const normalized = normalizeDiscoveryParams(params);
  return {
    params: normalized,
    committedParams: normalized,
    results: [],
    status: 'loading',
    error: '',
    requestId: 0,
    effectVersion: 0,
    urlSyncMode: 'none'
  };
}
