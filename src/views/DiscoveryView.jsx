import React, { useEffect, useMemo, useReducer, useRef } from 'react';
import { Compass, LoaderCircle, RotateCcw, Search, SlidersHorizontal, X } from 'lucide-react';
import MovieCard from '../components/MovieCard';
import { fetchDiscoveryMovies } from '../services/tmdb';
import {
  createDiscoveryState,
  DEFAULT_DISCOVERY_PARAMS,
  discoveryReducer,
  DISCOVERY_GENRES,
  DISCOVERY_SORTS,
  readDiscoveryParams,
  writeDiscoveryParams
} from '../utils/discoveryState';

const currentYear = new Date().getFullYear();
const yearOptions = Array.from({ length: currentYear - 1887 }, (_, index) => String(currentYear - index));

function hasActiveFilters(params) {
  return Boolean(
    params.query
    || params.genres.length
    || params.yearFrom
    || params.yearTo
    || params.minRating !== '0'
  );
}

function getErrorMessage(error) {
  if (error?.kind === 'rate_limit') return 'TMDb is receiving too many requests. Try again in a moment.';
  if (error?.kind === 'network') return 'Could not reach TMDb. Check your connection and try again.';
  return error?.message || 'Discovery could not be updated.';
}

export default function DiscoveryView({ onSelectMovie }) {
  const [state, dispatch] = useReducer(
    discoveryReducer,
    undefined,
    () => createDiscoveryState(readDiscoveryParams(window.location.search))
  );
  const requestSequence = useRef(0);
  const params = state.params;
  const filtersAreActive = hasActiveFilters(params);
  const activeFilterCount = Number(Boolean(params.query))
    + params.genres.length
    + Number(Boolean(params.yearFrom))
    + Number(Boolean(params.yearTo))
    + Number(params.minRating !== '0');

  const availableEndYears = useMemo(
    () => yearOptions.filter((year) => !params.yearFrom || Number(year) >= Number(params.yearFrom)),
    [params.yearFrom]
  );

  useEffect(() => {
    const handlePopState = () => {
      dispatch({ type: 'HYDRATE_PARAMS', params: readDiscoveryParams(window.location.search) });
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    if (state.urlSyncMode === 'none') return;
    const url = new URL(window.location.href);
    writeDiscoveryParams(url.searchParams, params);
    if (url.href !== window.location.href) {
      const method = state.urlSyncMode === 'push' ? 'pushState' : 'replaceState';
      window.history[method](window.history.state, '', url);
    }
    dispatch({ type: 'URL_SYNCED' });
  }, [params, state.urlSyncMode]);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      const requestId = Math.max(requestSequence.current, state.requestId) + 1;
      requestSequence.current = requestId;
      dispatch({ type: 'REQUEST_STARTED', requestId });

      fetchDiscoveryMovies({
        ...params,
        signal: controller.signal
      }).then((results) => {
        if (!cancelled) {
          dispatch({ type: 'REQUEST_SUCCEEDED', requestId, params, results });
        }
      }).catch((error) => {
        if (!cancelled && error?.kind !== 'abort') {
          dispatch({ type: 'REQUEST_FAILED', requestId, error: getErrorMessage(error) });
        }
      });
    }, 320);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [state.effectVersion]);

  const updateParams = (patch, historyMode = 'push') => {
    dispatch({ type: 'SET_PARAMS', patch, historyMode });
  };

  const resetFilters = () => {
    updateParams(DEFAULT_DISCOVERY_PARAMS);
  };

  const toggleGenre = (id) => {
    const genreId = String(id);
    const genres = params.genres.includes(genreId)
      ? params.genres.filter((selected) => selected !== genreId)
      : [...params.genres, genreId];
    updateParams({ genres });
  };

  return (
    <section className="discovery-view" aria-labelledby="discovery-title">
      <header className="discovery-header">
        <div className="discovery-heading">
          <span className="discovery-mark" aria-hidden="true"><Compass size={22} /></span>
          <div>
            <h1 id="discovery-title">Discover films</h1>
            <p>Find your next favorite across every genre and era.</p>
          </div>
        </div>
        <div className="discovery-result-status" aria-live="polite">
          {state.status === 'loading' && (
            <>
              <LoaderCircle size={15} className="discovery-spinner" />
              <span>{state.results.length ? 'Updating results' : 'Finding films'}</span>
            </>
          )}
          {state.status === 'success' && (
            <span>{state.results.length} {state.results.length === 1 ? 'film' : 'films'}</span>
          )}
        </div>
      </header>

      <div className="discovery-search-row">
        <label className="discovery-search" htmlFor="discovery-query">
          <Search size={19} aria-hidden="true" />
          <input
            id="discovery-query"
            type="search"
            value={params.query}
            maxLength={120}
            placeholder="Search titles, then refine by genre, year, and rating"
            aria-label="Search films"
            onChange={(event) => updateParams({ query: event.target.value }, 'replace')}
          />
          {params.query && (
            <button
              type="button"
              className="discovery-clear-query"
              aria-label="Clear search"
              onClick={() => updateParams({ query: '' }, 'replace')}
            >
              <X size={16} />
            </button>
          )}
        </label>
        <label className="discovery-sort">
          <span>Sort by</span>
          <select
            className="form-select"
            value={params.sortBy}
            onChange={(event) => updateParams({ sortBy: event.target.value })}
            aria-label="Sort results"
          >
            {DISCOVERY_SORTS.map((sort) => (
              <option key={sort.value} value={sort.value}>{sort.label}</option>
            ))}
          </select>
        </label>
      </div>

      <section className="discovery-filters" aria-label="Film filters">
        <div className="discovery-filter-heading">
          <span><SlidersHorizontal size={15} /> Refine</span>
          {activeFilterCount > 0 && (
            <button type="button" className="discovery-reset" onClick={resetFilters}>
              <RotateCcw size={13} /> Clear filters <span>{activeFilterCount}</span>
            </button>
          )}
        </div>

        <div className="discovery-facet">
          <span className="discovery-facet-label">Genres</span>
          <div className="discovery-genre-list" role="group" aria-label="Filter by genre">
            {DISCOVERY_GENRES.map((genre) => {
              const selected = params.genres.includes(String(genre.id));
              return (
                <button
                  key={genre.id}
                  type="button"
                  className={`discovery-genre ${selected ? 'is-selected' : ''}`}
                  aria-pressed={selected}
                  onClick={() => toggleGenre(genre.id)}
                >
                  {genre.name}
                </button>
              );
            })}
          </div>
        </div>

        <div className="discovery-secondary-filters">
          <div className="discovery-facet discovery-year-facet">
            <span className="discovery-facet-label">Release year</span>
            <div className="discovery-range">
              <label>
                <span className="visually-hidden">From year</span>
                <select
                  className="form-select"
                  value={params.yearFrom}
                  onChange={(event) => updateParams({ yearFrom: event.target.value })}
                  aria-label="Release year from"
                >
                  <option value="">Any year</option>
                  {yearOptions.map((year) => <option key={year} value={year}>{year}</option>)}
                </select>
              </label>
              <span aria-hidden="true">to</span>
              <label>
                <span className="visually-hidden">To year</span>
                <select
                  className="form-select"
                  value={params.yearTo}
                  onChange={(event) => updateParams({ yearTo: event.target.value })}
                  aria-label="Release year to"
                >
                  <option value="">Any year</option>
                  {availableEndYears.map((year) => <option key={year} value={year}>{year}</option>)}
                </select>
              </label>
            </div>
          </div>

          <label className="discovery-facet discovery-rating-facet">
            <span className="discovery-facet-label">Minimum rating</span>
            <select
              className="form-select"
              value={params.minRating}
              onChange={(event) => updateParams({ minRating: event.target.value })}
              aria-label="Minimum TMDb rating"
            >
              <option value="0">Any rating</option>
              <option value="6">6.0 and up</option>
              <option value="7">7.0 and up</option>
              <option value="8">8.0 and up</option>
            </select>
          </label>
        </div>
      </section>

      {state.status === 'error' && (
        <div className="discovery-error" role="alert">
          <div>
            <strong>Results could not be updated.</strong>
            <p>{state.error} Your previous filters were restored.</p>
          </div>
          <button type="button" onClick={() => dispatch({ type: 'RETRY' })}>
            Try again
          </button>
        </div>
      )}

      {state.status === 'loading' && state.results.length === 0 && (
        <div className="discovery-loading" role="status">
          <LoaderCircle size={24} className="discovery-spinner" />
          <span>Finding films for you…</span>
        </div>
      )}

      {state.status === 'empty' && (
        <div className="discovery-empty" role="status">
          <div className="discovery-empty-icon">
            {filtersAreActive ? <Search size={21} /> : <Compass size={21} />}
          </div>
          <h2>{filtersAreActive ? 'No films match these filters' : 'Nothing to discover right now'}</h2>
          <p>
            {filtersAreActive
              ? 'Try a different title or loosen one of your filters.'
              : 'We could not find any films to show. Try loading discovery again.'}
          </p>
          {filtersAreActive ? (
            <button type="button" className="discovery-primary-action" onClick={resetFilters}>
              Clear filters
            </button>
          ) : (
            <button type="button" className="discovery-primary-action" onClick={() => dispatch({ type: 'RETRY' })}>
              Try again
            </button>
          )}
        </div>
      )}

      {state.results.length > 0 && (
        <div className={`discovery-results ${state.status === 'loading' ? 'is-updating' : ''}`} aria-busy={state.status === 'loading'}>
          <div className="discovery-results-heading">
            <h2>{params.query ? `Results for “${params.query}”` : 'Explore films'}</h2>
            <span>{state.results.length} shown</span>
          </div>
          <div className="discovery-grid">
            {state.results.map((movie) => (
              <MovieCard
                key={movie.tmdbId}
                movie={movie}
                onSelect={onSelectMovie}
              />
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
