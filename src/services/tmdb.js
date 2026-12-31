// src/services/tmdb.js
import { TMDB_API_KEY, TMDB_BASE_URL, TMDB_IMAGE_BASE, TMDB_BACKDROP_BASE } from '../config';
import { requestTmdbJson, isTmdbAbortError, TmdbError } from './tmdbRequest';
export { TmdbError };

const CACHE_KEY = 'cinefy_tmdb_cache_v3';
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

const GENRE_ID_MAP = {
  'Action': 28,
  'Adventure': 12,
  'Animation': 16,
  'Comedy': 35,
  'Crime': 80,
  'Documentary': 99,
  'Drama': 18,
  'Family': 10751,
  'Fantasy': 14,
  'History': 36,
  'Horror': 27,
  'Music': 10402,
  'Mystery': 9648,
  'Romance': 10749,
  'Science Fiction': 878,
  'Sci-Fi': 878,
  'Thriller': 53,
  'War': 10752,
  'Western': 37
};

let cacheMap = null;
let cacheWriteTimer = null;

function initCacheMap() {
  if (cacheMap) return cacheMap;
  cacheMap = new Map();
  try {
    const raw = JSON.parse(localStorage.getItem(CACHE_KEY) || '{}');
    if (raw && typeof raw === 'object') {
      for (const [k, v] of Object.entries(raw)) {
        const entry = v && typeof v === 'object' && 'value' in v && 'expiresAt' in v
          ? v
          : { value: v, expiresAt: 0 };
        if (entry.expiresAt > Date.now()) cacheMap.set(k, entry);
      }
    }
  } catch {
    // ignore
  }
  return cacheMap;
}

const cacheProxy = new Proxy(
  {},
  {
    get(_, prop) {
      const entry = initCacheMap().get(prop);
      if (!entry) return undefined;
      if (entry.expiresAt <= Date.now()) {
        initCacheMap().delete(prop);
        return undefined;
      }
      return entry.value;
    },
    set(_, prop, value) {
      initCacheMap().set(prop, { value, expiresAt: Date.now() + CACHE_TTL_MS });
      return true;
    }
  }
);

function getCache() {
  return cacheProxy;
}

function setCache() {
  if (cacheWriteTimer) clearTimeout(cacheWriteTimer);
  cacheWriteTimer = setTimeout(() => {
    cacheWriteTimer = null;
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(Object.fromEntries(initCacheMap())));
    } catch {
      // quota exceeded or private mode
    }
  }, 1000);
}

export function sanitizeTitle(title) {
  if (typeof title !== 'string') return '';
  return title
    .replace(/,\s*\d{4}\s*,\s*https?:\/\/.*$/i, '')
    .replace(/^"(.*)"$/, '$1')
    .trim();
}

export async function searchTMDbMovies(query, { signal } = {}) {
  const cleanQuery = sanitizeTitle(query);
  if (!cleanQuery || !TMDB_API_KEY) return [];

  try {
    const url = `${TMDB_BASE_URL}/search/movie?api_key=${TMDB_API_KEY}&query=${encodeURIComponent(cleanQuery)}&include_adult=false`;
    const data = await requestTmdbJson(url, { signal, ttlMs: 5 * 60 * 1000 });
    
    const results = (data.results || []).slice(0, 8).map(m => ({
      id: m.id,
      title: m.title || m.original_title || 'Unknown Film',
      year: m.release_date ? m.release_date.split('-')[0] : 'N/A',
      releaseDate: m.release_date || '',
      overview: m.overview || 'No synopsis available.',
      rating: m.vote_average ? Number(m.vote_average.toFixed(1)) : 0,
      voteCount: m.vote_count || 0,
      posterUrl: m.poster_path ? `${TMDB_IMAGE_BASE}${m.poster_path}` : null,
      backdropUrl: m.backdrop_path ? `${TMDB_BACKDROP_BASE}${m.backdrop_path}` : null
    }));

    return results;
  } catch (err) {
    if (isTmdbAbortError(err)) throw err;
    console.error('TMDb Search Error:', err);
    return [];
  }
}

export function getCachedPosterUrl(name, year) {
  const sanitized = sanitizeTitle(name);
  if (!sanitized) return null;
  const cacheKey = `dossier_meta_${sanitized.toLowerCase()}_${year || ''}`;
  return cacheProxy[cacheKey]?.poster || null;
}

export function getCachedMovieMetadata(name, year) {
  const sanitized = sanitizeTitle(name);
  if (!sanitized) return null;
  const cacheKey = `dossier_meta_${sanitized.toLowerCase()}_${year || ''}`;
  return cacheProxy[cacheKey] || null;
}

// Normalize TMDb production_countries / spoken_languages payloads into canonical codes.
// Countries -> uppercase ISO-3166 alpha-2; languages -> lowercase ISO-639-1.
// Name fallbacks are kept for odd payloads; consumers normalize again at aggregation.
function mapProductionCountries(list) {
  if (!Array.isArray(list)) return [];
  return list.map(c => {
    const code = String(c?.iso_3166_1 || '').trim().toUpperCase();
    if (code) return code;
    return c?.name || '';
  }).filter(Boolean);
}

function mapSpokenLanguages(list) {
  if (!Array.isArray(list)) return [];
  return list.map(l => {
    const code = String(l?.iso_639_1 || '').trim().toLowerCase();
    if (code) return code;
    return (l?.english_name || l?.name || '').toLowerCase();
  }).filter(Boolean);
}

function mapDirectorCredits(crew) {
  if (!Array.isArray(crew)) return [];
  return crew
    .filter(c => c?.job === 'Director' && c?.name)
    .map(c => ({
      id: c.id ?? null,
      name: c.name,
      profileUrl: c.profile_path ? `${TMDB_IMAGE_BASE}${c.profile_path}` : null
    }));
}

export const META_VERSION = 2;

export async function fetchMovieMetadataByName(name, year, { signal } = {}) {
  const sanitized = sanitizeTitle(name);
  if (!sanitized || !TMDB_API_KEY) {
    return { director: '', directors: [], directorCredits: [], genre: 'Cinema', genres: ['Cinema'], overview: '', poster: null, backdrop: null, runtime: 110, tagline: '', voteAverage: 0, voteCount: 0, cast: [], productionCountries: [], originCountries: [], originCountry: '', originalLanguage: '', spokenLanguages: [], metaVersion: META_VERSION };
  }

  const cleanName = sanitized.toLowerCase();
  const cacheKey = `dossier_meta_${cleanName}_${year || ''}`;
  const cache = getCache();
  if (cache[cacheKey] && (cache[cacheKey].metaVersion || 0) >= META_VERSION) return cache[cacheKey];

  try {
    let url = `${TMDB_BASE_URL}/search/movie?api_key=${TMDB_API_KEY}&query=${encodeURIComponent(sanitized)}`;
    if (year) url += `&year=${year}`;

    const data = await requestTmdbJson(url, { signal, ttlMs: 5 * 60 * 1000 });
    const firstMatch = (data.results || [])[0];
    if (!firstMatch) {
      return { director: '', directors: [], directorCredits: [], genre: 'Cinema', genres: ['Cinema'], overview: '', poster: null, backdrop: null, runtime: 110, tagline: '', voteAverage: 0, voteCount: 0, cast: [], productionCountries: [], originCountry: '', originalLanguage: '', spokenLanguages: [] };
    }

    const detailUrl = `${TMDB_BASE_URL}/movie/${firstMatch.id}?api_key=${TMDB_API_KEY}&append_to_response=credits`;
    const detailData = await requestTmdbJson(detailUrl, { signal, ttlMs: CACHE_TTL_MS });

      const crew = detailData.credits?.crew || [];
      const directorCredits = mapDirectorCredits(crew);
      const directors = directorCredits.map(c => c.name);
      const director = directors.length > 0 ? directors.join(', ') : '';
      const directorId = directorCredits[0]?.id ?? null;
      const genreList = (detailData.genres || []).map(g => g.name);
      const genres = genreList.join(', ') || 'Cinema';
      const poster = detailData.poster_path ? `${TMDB_IMAGE_BASE}${detailData.poster_path}` : (firstMatch.poster_path ? `${TMDB_IMAGE_BASE}${firstMatch.poster_path}` : null);
      const backdrop = detailData.backdrop_path ? `${TMDB_BACKDROP_BASE}${detailData.backdrop_path}` : (firstMatch.backdrop_path ? `${TMDB_BACKDROP_BASE}${firstMatch.backdrop_path}` : null);
      const runtime = detailData.runtime || 110;
      const cast = (detailData.credits?.cast || []).slice(0, 8).map(c => ({
        id: c.id,
        name: c.name,
        character: c.character || '',
        profile_path: c.profile_path || null
      }));
      const tagline = detailData.tagline || '';
      const voteAverage = detailData.vote_average ? Number(detailData.vote_average.toFixed(1)) : (firstMatch.vote_average ? Number(firstMatch.vote_average.toFixed(1)) : 0);
      const voteCount = detailData.vote_count || firstMatch.vote_count || 0;

      const result = {
        tmdbId: firstMatch.id,
        title: detailData.title || firstMatch.title || name,
        year: detailData.release_date ? parseInt(detailData.release_date.split('-')[0], 10) : year,
        director,
        directors,
        directorCredits,
        directorId,
        genre: genres,
        genres: genreList.length > 0 ? genreList : ['Cinema'],
        overview: detailData.overview || firstMatch.overview || '',
        tagline,
        poster,
        backdrop,
        runtime,
        voteAverage,
        voteCount,
        cast,
        productionCountries: mapProductionCountries(detailData.production_countries),
        originCountries: Array.isArray(detailData.origin_country) ? detailData.origin_country : (detailData.origin_country ? [detailData.origin_country] : []),
        originCountry: Array.isArray(detailData.origin_country) ? (detailData.origin_country[0] || mapProductionCountries(detailData.production_countries)[0] || '') : (detailData.origin_country || mapProductionCountries(detailData.production_countries)[0] || ''),
        originalLanguage: detailData.original_language || '',
        spokenLanguages: mapSpokenLanguages(detailData.spoken_languages),
        metaVersion: META_VERSION
      };

    cache[cacheKey] = result;
    setCache(cache);
    return result;
  } catch (err) {
    if (isTmdbAbortError(err)) throw err;
    console.warn('TMDb metadata fetch failed:', err);
    return { director: '', directors: [], directorCredits: [], genre: 'Cinema', genres: ['Cinema'], overview: '', poster: null, backdrop: null, runtime: 110, tagline: '', voteAverage: 0, voteCount: 0, cast: [], productionCountries: [], originCountry: '', originalLanguage: '', spokenLanguages: [] };
  }
}

export async function fetchMovieDetailsById(tmdbId, { signal } = {}) {
  if (!tmdbId || !TMDB_API_KEY) return null;
  const cacheKey = `dossier_id_${tmdbId}`;
  const cache = getCache();
  if (cache[cacheKey]) return cache[cacheKey];

  try {
    const detailUrl = `${TMDB_BASE_URL}/movie/${tmdbId}?api_key=${TMDB_API_KEY}&append_to_response=credits`;
    const detailData = await requestTmdbJson(detailUrl, { signal, ttlMs: CACHE_TTL_MS });

    const crew = detailData.credits?.crew || [];
    const directorCredits = mapDirectorCredits(crew);
    const directors = directorCredits.map(c => c.name);
    const director = directors.length > 0 ? directors.join(', ') : '';
    const directorId = directorCredits[0]?.id ?? null;
    const genreList = (detailData.genres || []).map(g => g.name);
    const poster = detailData.poster_path ? `${TMDB_IMAGE_BASE}${detailData.poster_path}` : null;
    const backdrop = detailData.backdrop_path ? `${TMDB_BACKDROP_BASE}${detailData.backdrop_path}` : null;
    const cast = (detailData.credits?.cast || []).slice(0, 8).map(c => ({
      id: c.id,
      name: c.name,
      character: c.character || '',
      profile_path: c.profile_path || null
    }));

    const result = {
      tmdbId: detailData.id,
      title: detailData.title || detailData.original_title,
      year: detailData.release_date ? parseInt(detailData.release_date.split('-')[0], 10) : null,
      director,
      directors,
      directorCredits,
      directorId,
      genre: genreList.join(', ') || 'Cinema',
      genres: genreList.length > 0 ? genreList : ['Cinema'],
      overview: detailData.overview || '',
      tagline: detailData.tagline || '',
      poster,
      backdrop,
      runtime: detailData.runtime || 110,
      voteAverage: detailData.vote_average ? Number(detailData.vote_average.toFixed(1)) : 0,
      voteCount: detailData.vote_count || 0,
      cast,
      productionCountries: mapProductionCountries(detailData.production_countries),
      originCountries: Array.isArray(detailData.origin_country) ? detailData.origin_country : (detailData.origin_country ? [detailData.origin_country] : []),
      originCountry: Array.isArray(detailData.origin_country) ? (detailData.origin_country[0] || mapProductionCountries(detailData.production_countries)[0] || '') : (detailData.origin_country || mapProductionCountries(detailData.production_countries)[0] || ''),
      originalLanguage: detailData.original_language || '',
      spokenLanguages: mapSpokenLanguages(detailData.spoken_languages),
      metaVersion: META_VERSION
    };

    cache[cacheKey] = result;
    setCache(cache);
    return result;
  } catch (err) {
    if (isTmdbAbortError(err)) throw err;
    console.error('TMDb ID fetch error:', err);
    return null;
  }
}

const REGIONS_CACHE_KEY = 'cinefy_watch_regions_v1';

export const FALLBACK_WATCH_REGIONS = [
  { iso_3166_1: 'ID', english_name: 'Indonesia' },
  { iso_3166_1: 'US', english_name: 'United States' },
  { iso_3166_1: 'GB', english_name: 'United Kingdom' },
  { iso_3166_1: 'JP', english_name: 'Japan' },
  { iso_3166_1: 'AU', english_name: 'Australia' },
  { iso_3166_1: 'CA', english_name: 'Canada' },
  { iso_3166_1: 'DE', english_name: 'Germany' },
  { iso_3166_1: 'FR', english_name: 'France' },
  { iso_3166_1: 'KR', english_name: 'South Korea' },
  { iso_3166_1: 'SG', english_name: 'Singapore' },
  { iso_3166_1: 'IN', english_name: 'India' },
  { iso_3166_1: 'BR', english_name: 'Brazil' },
  { iso_3166_1: 'ES', english_name: 'Spain' },
  { iso_3166_1: 'IT', english_name: 'Italy' },
  { iso_3166_1: 'NL', english_name: 'Netherlands' }
];

export function normalizeWatchRegion(code) {
  if (!code || typeof code !== 'string') return '';
  const upper = code.trim().toUpperCase();
  return upper === 'UK' ? 'GB' : upper;
}

export function getSavedWatchRegion(supportedCodes = null) {
  try {
    const raw = localStorage.getItem('cinefy_region');
    if (raw) {
      const normalized = normalizeWatchRegion(raw);
      if (normalized && normalized !== raw) {
        localStorage.setItem('cinefy_region', normalized);
      }
      if (normalized && (!supportedCodes || supportedCodes.includes(normalized))) {
        return normalized;
      }
    }
  } catch {
    // ignore storage errors
  }
  return 'ID';
}

export async function fetchWatchProviderRegions({ signal } = {}) {
  try {
    const cachedRaw = localStorage.getItem(REGIONS_CACHE_KEY);
    if (cachedRaw) {
      const parsed = JSON.parse(cachedRaw);
      const cached = Array.isArray(parsed)
        ? { regions: parsed, expiresAt: 0 }
        : parsed;
      if (Array.isArray(cached?.regions) && cached.regions.length > 0 && cached.expiresAt > Date.now()) {
        return cached.regions;
      }
    }
  } catch {
    // ignore
  }

  if (!TMDB_API_KEY) return FALLBACK_WATCH_REGIONS;

  try {
    const data = await requestTmdbJson(
      `${TMDB_BASE_URL}/watch/providers/regions?api_key=${TMDB_API_KEY}`,
      { signal, ttlMs: CACHE_TTL_MS }
    );
    const list = (data.results || [])
      .filter((r) => r?.iso_3166_1 && r?.english_name)
      .map((r) => ({ iso_3166_1: normalizeWatchRegion(r.iso_3166_1), english_name: r.english_name }))
      .sort((a, b) => a.english_name.localeCompare(b.english_name));
    if (list.length > 0) {
      try {
        localStorage.setItem(REGIONS_CACHE_KEY, JSON.stringify({
          regions: list,
          expiresAt: Date.now() + CACHE_TTL_MS
        }));
      } catch {
        // ignore quota errors
      }
      return list;
    }
  } catch (err) {
    if (isTmdbAbortError(err)) throw err;
    // offline or error
  }
  return FALLBACK_WATCH_REGIONS;
}

export async function fetchRichMovieDetails(
  tmdbId,
  region = getSavedWatchRegion(),
  { signal } = {}
) {
  if (!tmdbId || !TMDB_API_KEY) return null;
  const normalizedRegion = normalizeWatchRegion(region) || 'ID';
  try {
    const url = `${TMDB_BASE_URL}/movie/${tmdbId}?api_key=${TMDB_API_KEY}&append_to_response=credits,videos,watch/providers`;
    const data = await requestTmdbJson(url, { signal, ttlMs: CACHE_TTL_MS });

    const crew = data.credits?.crew || [];
    const directorCredits = mapDirectorCredits(crew);
    const director = directorCredits.map(c => c.name).join(', ');
    const directorId = directorCredits[0]?.id ?? null;

    const genres = (data.genres || []).map(g => g.name);
    const cast = (data.credits?.cast || []).slice(0, 6).map(c => ({
      id: c.id,
      name: c.name,
      character: c.character || '',
      profile_path: c.profile_path || null
    }));

    const videos = data.videos?.results || [];
    const ytVideos = videos.filter(v => v.site === 'YouTube' && v.key);
    const trailer =
      ytVideos.find(v => v.type === 'Trailer' && v.official) ||
      ytVideos.find(v => v.type === 'Trailer') ||
      ytVideos.find(v => v.type === 'Teaser') ||
      ytVideos[0] ||
      null;
    const trailerKey = trailer ? trailer.key : null;

    const providersByRegion = data['watch/providers']?.results || {};
    const regionData = providersByRegion[normalizedRegion] || providersByRegion.US || {};
    const mapProviders = (list = []) =>
      list.map(p => ({
        id: p.provider_id,
        name: p.provider_name,
        logoUrl: p.logo_path ? `${TMDB_IMAGE_BASE}${p.logo_path}` : null
      }));

    const watchProviders = {
      region: providersByRegion[normalizedRegion] ? normalizedRegion : (providersByRegion.US ? 'US' : normalizedRegion),
      link: regionData.link || null,
      flatrate: mapProviders(regionData.flatrate),
      rent: mapProviders(regionData.rent),
      buy: mapProviders(regionData.buy)
    };

    const result = {
      runtime: data.runtime || 0,
      tagline: data.tagline || '',
      overview: data.overview || '',
      genres: genres.length > 0 ? genres : ['Cinema'],
      director,
      directors: directorCredits.map(c => c.name),
      directorCredits,
      directorId,
      productionCountries: mapProductionCountries(data.production_countries),
      originCountry: data.origin_country || mapProductionCountries(data.production_countries)[0] || '',
      originalLanguage: data.original_language || '',
      spokenLanguages: mapSpokenLanguages(data.spoken_languages),
      voteAverage: data.vote_average ? Number(data.vote_average.toFixed(1)) : 0,
      cast,
      trailerKey,
      watchProviders
    };

    return result;
  } catch (err) {
    if (isTmdbAbortError(err)) throw err;
    console.error('fetchRichMovieDetails error:', err);
    return null;
  }
}

export async function fetchDiscoverByGenreIds(genreIds, voteCountGte = 500, page = 1, { signal } = {}) {
  if (!TMDB_API_KEY || !genreIds) return [];
  const cacheKey = `discover_genres_${genreIds}_vc${voteCountGte}_p${page}`;
  const cache = getCache();
  if (cache[cacheKey]) return cache[cacheKey];

  try {
    const url = `${TMDB_BASE_URL}/discover/movie?api_key=${TMDB_API_KEY}&with_genres=${genreIds}&sort_by=popularity.desc&vote_count.gte=${voteCountGte}&page=${page}`;
    const data = await requestTmdbJson(url, { signal, ttlMs: 5 * 60 * 1000 });

    const results = (data.results || []).slice(0, 20).map(m => ({
      id: m.id,
      tmdbId: m.id,
      name: m.title || m.original_title,
      title: m.title || m.original_title,
      year: m.release_date ? parseInt(m.release_date.split('-')[0], 10) : null,
      director: '',
      genre: 'Cinema',
      overview: m.overview || '',
      rating: m.vote_average ? Number(m.vote_average.toFixed(1)) : 0,
      voteAverage: m.vote_average ? Number(m.vote_average.toFixed(1)) : 0,
      voteCount: m.vote_count || 0,
      poster: m.poster_path ? `${TMDB_IMAGE_BASE}${m.poster_path}` : null,
      posterUrl: m.poster_path ? `${TMDB_IMAGE_BASE}${m.poster_path}` : null,
      backdrop: m.backdrop_path ? `${TMDB_BACKDROP_BASE}${m.backdrop_path}` : null,
      runtime: 115
    }));

    cache[cacheKey] = results;
    setCache(cache);
    return results;
  } catch (err) {
    if (isTmdbAbortError(err)) throw err;
    console.error('fetchDiscoverByGenreIds error:', err);
    return [];
  }
}

export async function fetchDiscoveryMovies({
  query = '',
  genres = [],
  yearFrom = '',
  yearTo = '',
  minRating = '0',
  sortBy = 'popularity.desc',
  signal
} = {}) {
  if (!TMDB_API_KEY) {
    throw new TmdbError('TMDb discovery is unavailable because the API key is not configured.', {
      kind: 'configuration'
    });
  }

  const searchQuery = String(query).trim();
  const params = new URLSearchParams({
    api_key: TMDB_API_KEY,
    include_adult: 'false',
    page: '1'
  });

  if (searchQuery) {
    params.set('query', searchQuery);
  } else {
    params.set('sort_by', sortBy);
    if (genres.length) params.set('with_genres', genres.join(','));
    if (yearFrom) params.set('primary_release_date.gte', `${yearFrom}-01-01`);
    if (yearTo) params.set('primary_release_date.lte', `${yearTo}-12-31`);
    if (Number(minRating) > 0) params.set('vote_average.gte', String(minRating));
  }

  const endpoint = searchQuery ? '/search/movie' : '/discover/movie';
  const url = `${TMDB_BASE_URL}${endpoint}?${params}`;
  const data = await requestTmdbJson(url, { signal, ttlMs: 60 * 1000 });
  const selectedGenres = new Set(genres.map(Number));
  const results = (Array.isArray(data.results) ? data.results : [])
    .filter((movie) => {
      const releaseYear = Number(movie.release_date?.slice(0, 4)) || 0;
      const matchesGenres = !selectedGenres.size || [...selectedGenres].every(
        (id) => movie.genre_ids?.includes(id)
      );
      const matchesYear = (!yearFrom || releaseYear >= Number(yearFrom))
        && (!yearTo || releaseYear <= Number(yearTo));
      const matchesRating = Number(movie.vote_average || 0) >= Number(minRating || 0);
      return matchesGenres && matchesYear && matchesRating;
    })
    .map((movie) => {
      const title = movie.title || movie.original_title || 'Unknown Film';
      const year = movie.release_date ? Number(movie.release_date.slice(0, 4)) || null : null;
      const rating = Number(movie.vote_average || 0);
      return {
        id: movie.id,
        tmdbId: movie.id,
        name: title,
        title,
        year,
        director: '',
        genre: 'Cinema',
        genreIds: movie.genre_ids || [],
        overview: movie.overview || '',
        rating: Number(rating.toFixed(1)),
        voteAverage: Number(rating.toFixed(1)),
        voteCount: movie.vote_count || 0,
        popularity: Number(movie.popularity || 0),
        poster: movie.poster_path ? `${TMDB_IMAGE_BASE}${movie.poster_path}` : null,
        posterUrl: movie.poster_path ? `${TMDB_IMAGE_BASE}${movie.poster_path}` : null,
        backdrop: movie.backdrop_path ? `${TMDB_BACKDROP_BASE}${movie.backdrop_path}` : null,
        runtime: 0
      };
    });

  const comparators = {
    'popularity.desc': (a, b) => b.popularity - a.popularity,
    'vote_average.desc': (a, b) => b.voteAverage - a.voteAverage || b.voteCount - a.voteCount,
    'primary_release_date.desc': (a, b) => (b.year || 0) - (a.year || 0)
  };
  results.sort(comparators[sortBy] || comparators['popularity.desc']);
  return results.slice(0, 24);
}

export async function fetchDiscoverByGenre(genreName, options) {
  return fetchMoviesByGenreName(genreName, options);
}

export async function fetchMoviesByGenreName(genreName, { signal } = {}) {
  if (!TMDB_API_KEY || !genreName) return [];
  const genreId = GENRE_ID_MAP[genreName] || 18;
  const cacheKey = `discover_genre_${genreId}`;
  const cache = getCache();
  if (cache[cacheKey]) return cache[cacheKey];

  try {
    const url = `${TMDB_BASE_URL}/discover/movie?api_key=${TMDB_API_KEY}&with_genres=${genreId}&sort_by=popularity.desc&vote_count.gte=120&page=1`;
    const data = await requestTmdbJson(url, { signal, ttlMs: 5 * 60 * 1000 });

    const results = (data.results || []).slice(0, 24).map(m => ({
      id: m.id,
      tmdbId: m.id,
      name: m.title || m.original_title,
      title: m.title || m.original_title,
      year: m.release_date ? parseInt(m.release_date.split('-')[0], 10) : null,
      director: '',
      genre: genreName,
      overview: m.overview || '',
      rating: m.vote_average ? Number(m.vote_average.toFixed(1)) : 0,
      voteAverage: m.vote_average ? Number(m.vote_average.toFixed(1)) : 0,
      voteCount: m.vote_count || 0,
      poster: m.poster_path ? `${TMDB_IMAGE_BASE}${m.poster_path}` : null,
      posterUrl: m.poster_path ? `${TMDB_IMAGE_BASE}${m.poster_path}` : null,
      backdrop: m.backdrop_path ? `${TMDB_BACKDROP_BASE}${m.backdrop_path}` : null,
      runtime: 115
    }));

    cache[cacheKey] = results;
    setCache(cache);
    return results;
  } catch (err) {
    if (isTmdbAbortError(err)) throw err;
    console.error('fetchMoviesByGenreName error:', err);
    return [];
  }
}

export async function fetchMoviesByYear(year, { signal } = {}) {
  if (!TMDB_API_KEY || !year) return [];
  const yearNum = parseInt(year, 10);
  if (!yearNum || isNaN(yearNum)) return [];

  const cacheKey = `discover_year_${yearNum}`;
  const cache = getCache();
  if (cache[cacheKey]) return cache[cacheKey];

  try {
    const url = `${TMDB_BASE_URL}/discover/movie?api_key=${TMDB_API_KEY}&primary_release_year=${yearNum}&sort_by=popularity.desc&vote_count.gte=80&page=1`;
    const data = await requestTmdbJson(url, { signal, ttlMs: 5 * 60 * 1000 });

    const results = (data.results || []).slice(0, 24).map(m => ({
      id: m.id,
      tmdbId: m.id,
      name: m.title || m.original_title,
      title: m.title || m.original_title,
      year: yearNum,
      director: '',
      genre: 'Cinema',
      overview: m.overview || '',
      rating: m.vote_average ? Number(m.vote_average.toFixed(1)) : 0,
      voteAverage: m.vote_average ? Number(m.vote_average.toFixed(1)) : 0,
      voteCount: m.vote_count || 0,
      poster: m.poster_path ? `${TMDB_IMAGE_BASE}${m.poster_path}` : null,
      posterUrl: m.poster_path ? `${TMDB_IMAGE_BASE}${m.poster_path}` : null,
      backdrop: m.backdrop_path ? `${TMDB_BACKDROP_BASE}${m.backdrop_path}` : null,
      runtime: 115
    }));

    cache[cacheKey] = results;
    setCache(cache);
    return results;
  } catch (err) {
    if (isTmdbAbortError(err)) throw err;
    console.error('fetchMoviesByYear error:', err);
    return [];
  }
}


// Credits that are not actual acting/crew work and should not appear in filmographies
const NON_ACTING_CREDIT_RE = /^(thanks|thank you|self|himself|herself|archive footage)\b/i;

function isNonActingCredit(credit) {
  const character = typeof credit?.character === 'string' ? credit.character.trim() : '';
  const job = typeof credit?.job === 'string' ? credit.job.trim() : '';
  if (NON_ACTING_CREDIT_RE.test(character)) return true;
  // Crew rows whose job is a thank-you/self credit rather than a production role
  if (job && NON_ACTING_CREDIT_RE.test(job)) return true;
  return false;
}
export async function fetchPersonFilmography(personIdOrName, preferredRole = '', { signal } = {}) {
  const isNumericId =
    typeof personIdOrName === 'number' ||
    (typeof personIdOrName === 'string' && /^\d+$/.test(personIdOrName.trim()));

  if (isNumericId) {
    const personId = Number(personIdOrName);
    if (!personId || !TMDB_API_KEY) return [];
    try {
      const url = `${TMDB_BASE_URL}/person/${personId}/movie_credits?api_key=${TMDB_API_KEY}`;
      const data = await requestTmdbJson(url, { signal, ttlMs: CACHE_TTL_MS });

      const byId = new Map();
      for (const m of (data.cast || [])) {
        if (!m?.id) continue;
        if (isNonActingCredit(m)) continue;
        if (!byId.has(m.id)) {
          byId.set(m.id, {
            id: m.id,
            title: m.title || m.original_title || 'Unknown Title',
            poster_path: m.poster_path || null,
            release_date: m.release_date || '',
            character: m.character || '',
            job: '',
            vote_average: m.vote_average ? Number(m.vote_average.toFixed(1)) : 0,
            popularity: m.popularity || 0
          });
        }
      }

      for (const m of (data.crew || [])) {
        if (!m?.id) continue;
        const existing = byId.get(m.id);
        if (existing) {
          if (!existing.job && m.job) existing.job = m.job;
        } else {
          byId.set(m.id, {
            id: m.id,
            title: m.title || m.original_title || 'Unknown Title',
            poster_path: m.poster_path || null,
            release_date: m.release_date || '',
            character: '',
            job: m.job || '',
            vote_average: m.vote_average ? Number(m.vote_average.toFixed(1)) : 0,
            popularity: m.popularity || 0
          });
        }
      }

      const movies = Array.from(byId.values())
        .sort((a, b) => (b.popularity || 0) - (a.popularity || 0))
        .map(({ popularity, ...rest }) => rest);

      return movies;
    } catch (err) {
      if (isTmdbAbortError(err)) throw err;
      console.error('fetchPersonFilmography error:', err);
      return [];
    }
  }

  const name = personIdOrName;
  if (!TMDB_API_KEY || !name || typeof name !== 'string' || !name.trim()) {
    return { person: null, movies: [] };
  }

  const cleanName = name.trim().toLowerCase();
  const cacheKey = `person_filmography_${cleanName}_${preferredRole}`;
  const cache = getCache();
  if (cache[cacheKey]) return cache[cacheKey];

  try {
    // 1. Search for Person
    const searchUrl = `${TMDB_BASE_URL}/search/person?api_key=${TMDB_API_KEY}&query=${encodeURIComponent(name.trim())}&include_adult=false`;
    const searchData = await requestTmdbJson(searchUrl, { signal, ttlMs: 5 * 60 * 1000 });
    const firstPerson = (searchData.results || [])[0];
    if (!firstPerson) return { person: null, movies: [] };

    // 2. Fetch Full Person Details + Movie Credits
    const detailUrl = `${TMDB_BASE_URL}/person/${firstPerson.id}?api_key=${TMDB_API_KEY}&append_to_response=movie_credits`;
    const detailData = await requestTmdbJson(detailUrl, { signal, ttlMs: CACHE_TTL_MS });

    const personInfo = {
      id: detailData.id,
      name: detailData.name || firstPerson.name,
      biography: detailData.biography || '',
      knownForDepartment: detailData.known_for_department || firstPerson.known_for_department || 'Acting',
      birthday: detailData.birthday || '',
      placeOfBirth: detailData.place_of_birth || '',
      profileUrl: detailData.profile_path ? `${TMDB_IMAGE_BASE}${detailData.profile_path}` : (firstPerson.profile_path ? `${TMDB_IMAGE_BASE}${firstPerson.profile_path}` : null)
    };

    const credits = detailData.movie_credits || {};
    let rawMovies = [];

    const isDirectorRole = preferredRole === 'Director' || personInfo.knownForDepartment === 'Directing';
    if (isDirectorRole && credits.crew) {
      const directingCrew = credits.crew.filter(c => c.job === 'Director');
      if (directingCrew.length > 0) {
        rawMovies = directingCrew;
      } else {
        rawMovies = [...(credits.cast || []), ...(credits.crew || [])];
      }
    } else {
      rawMovies = credits.cast && credits.cast.length > 0 ? credits.cast : (credits.crew || []);
    }

    // Drop non-acting credits (Thanks, Self, Archive Footage, etc.)
    rawMovies = rawMovies.filter(m => !isNonActingCredit(m));

    // Deduplicate by Movie ID
    const seenMovieIds = new Set();
    const uniqueMovies = [];
    for (const m of rawMovies) {
      if (!seenMovieIds.has(m.id)) {
        seenMovieIds.add(m.id);
        uniqueMovies.push(m);
      }
    }

    // Sort by popularity and vote count
    uniqueMovies.sort((a, b) => {
      const popA = (a.popularity || 0) * (a.vote_count || 1);
      const popB = (b.popularity || 0) * (b.vote_count || 1);
      return popB - popA;
    });

    const movies = uniqueMovies.slice(0, 32).map(m => ({
      id: m.id,
      tmdbId: m.id,
      name: m.title || m.original_title,
      title: m.title || m.original_title,
      year: m.release_date ? parseInt(m.release_date.split('-')[0], 10) : null,
      director: isDirectorRole ? personInfo.name : '',
      genre: 'Cinema',
      overview: m.overview || '',
      rating: m.vote_average ? Number(m.vote_average.toFixed(1)) : 0,
      voteAverage: m.vote_average ? Number(m.vote_average.toFixed(1)) : 0,
      voteCount: m.vote_count || 0,
      character: m.character || '',
      job: m.job || (isDirectorRole ? 'Director' : 'Actor'),
      poster: m.poster_path ? `${TMDB_IMAGE_BASE}${m.poster_path}` : null,
      posterUrl: m.poster_path ? `${TMDB_IMAGE_BASE}${m.poster_path}` : null,
      backdrop: m.backdrop_path ? `${TMDB_BACKDROP_BASE}${m.backdrop_path}` : null,
      runtime: 115
    }));

    const result = { person: personInfo, movies };
    cache[cacheKey] = result;
    setCache(cache);
    return result;
  } catch (err) {
    if (isTmdbAbortError(err)) throw err;
    console.error('fetchPersonFilmography error:', err);
    return { person: null, movies: [] };
  }
}

export async function fetchSimilarMovies(tmdbId, movieName = '', year = null, { signal } = {}) {
  if (!TMDB_API_KEY) return [];

  let targetId = tmdbId;
  if (!targetId && movieName) {
    const meta = await fetchMovieMetadataByName(movieName, year, { signal });
    targetId = meta?.tmdbId;
  }

  if (!targetId) return [];

  const cacheKey = `similar_movies_${targetId}`;
  const cache = getCache();
  if (cache[cacheKey]) return cache[cacheKey];

  try {
    // Try recommendations first, fallback to similar
    let url = `${TMDB_BASE_URL}/movie/${targetId}/recommendations?api_key=${TMDB_API_KEY}&page=1`;
    let data;
    try {
      data = await requestTmdbJson(url, { signal, ttlMs: 5 * 60 * 1000 });
    } catch (err) {
      if (isTmdbAbortError(err)) throw err;
    }

    if (!data || !data.results || data.results.length === 0) {
      url = `${TMDB_BASE_URL}/movie/${targetId}/similar?api_key=${TMDB_API_KEY}&page=1`;
      data = await requestTmdbJson(url, { signal, ttlMs: 5 * 60 * 1000 });
    }

    if (!data || !data.results) return [];

    const results = (data.results || []).slice(0, 12).map(m => ({
      id: m.id,
      tmdbId: m.id,
      name: m.title || m.original_title,
      title: m.title || m.original_title,
      year: m.release_date ? parseInt(m.release_date.split('-')[0], 10) : null,
      director: '',
      genre: 'Cinema',
      overview: m.overview || '',
      rating: m.vote_average ? Number(m.vote_average.toFixed(1)) : 0,
      voteAverage: m.vote_average ? Number(m.vote_average.toFixed(1)) : 0,
      voteCount: m.vote_count || 0,
      poster: m.poster_path ? `${TMDB_IMAGE_BASE}${m.poster_path}` : null,
      posterUrl: m.poster_path ? `${TMDB_IMAGE_BASE}${m.poster_path}` : null,
      backdrop: m.backdrop_path ? `${TMDB_BACKDROP_BASE}${m.backdrop_path}` : null,
      runtime: 115
    }));

    cache[cacheKey] = results;
    setCache(cache);
    return results;
  } catch (err) {
    if (isTmdbAbortError(err)) throw err;
    console.error('fetchSimilarMovies error:', err);
    return [];
  }
}
