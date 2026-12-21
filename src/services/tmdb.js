// src/services/tmdb.js
import { TMDB_API_KEY, TMDB_BASE_URL, TMDB_IMAGE_BASE, TMDB_BACKDROP_BASE } from '../config';

const CACHE_KEY = 'cinefy_tmdb_cache_v3';
const personFilmographyCache = new Map();
const richMovieCache = new Map();
const inFlightMetadata = new Map();

const MAX_CONCURRENT_TMDB = 4;
let activeTmdbRequests = 0;
const tmdbQueue = [];

function enqueueTmdbFetch(url) {
  return new Promise((resolve, reject) => {
    const run = () => {
      activeTmdbRequests++;
      fetch(url)
        .then(resolve, reject)
        .finally(() => {
          activeTmdbRequests--;
          const next = tmdbQueue.shift();
          if (next) next();
        });
    };
    if (activeTmdbRequests < MAX_CONCURRENT_TMDB) {
      run();
    } else {
      tmdbQueue.push(run);
    }
  });
}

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
        cacheMap.set(k, v);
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
      return initCacheMap().get(prop);
    },
    set(_, prop, value) {
      initCacheMap().set(prop, value);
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

export async function searchTMDbMovies(query) {
  const cleanQuery = sanitizeTitle(query);
  if (!cleanQuery || !TMDB_API_KEY) return [];

  const cacheKey = `search_${cleanQuery.toLowerCase()}`;
  const cache = getCache();
  if (cache[cacheKey]) return cache[cacheKey];

  try {
    const url = `${TMDB_BASE_URL}/search/movie?api_key=${TMDB_API_KEY}&query=${encodeURIComponent(cleanQuery)}&include_adult=false`;
    const res = await fetch(url);
    if (!res.ok) return [];
    const data = await res.json();
    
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

    cache[cacheKey] = results;
    setCache(cache);
    return results;
  } catch (err) {
    console.error('TMDb Search Error:', err);
    return [];
  }
}

export function getCachedPosterUrl(name, year) {
  const sanitized = sanitizeTitle(name);
  if (!sanitized) return null;
  const cacheKey = `dossier_meta_${sanitized.toLowerCase()}_${year || ''}`;
  return initCacheMap().get(cacheKey)?.poster || null;
}

export function getCachedMovieMetadata(name, year) {
  const sanitized = sanitizeTitle(name);
  if (!sanitized) return null;
  const cacheKey = `dossier_meta_${sanitized.toLowerCase()}_${year || ''}`;
  return initCacheMap().get(cacheKey) || null;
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

export async function fetchMovieMetadataByName(name, year) {
  const sanitized = sanitizeTitle(name);
  if (!sanitized || !TMDB_API_KEY) {
    return { director: '', directors: [], directorCredits: [], genre: 'Cinema', genres: ['Cinema'], overview: '', poster: null, backdrop: null, runtime: 110, tagline: '', voteAverage: 0, voteCount: 0, cast: [], productionCountries: [], originCountries: [], originCountry: '', originalLanguage: '', spokenLanguages: [], metaVersion: META_VERSION };
  }

  const cleanName = sanitized.toLowerCase();
  const cacheKey = `dossier_meta_${cleanName}_${year || ''}`;
  const cache = getCache();
  if (cache[cacheKey] && (cache[cacheKey].metaVersion || 0) >= META_VERSION) return cache[cacheKey];

  if (inFlightMetadata.has(cacheKey)) {
    return inFlightMetadata.get(cacheKey);
  }

  const promise = (async () => {
    try {
      let url = `${TMDB_BASE_URL}/search/movie?api_key=${TMDB_API_KEY}&query=${encodeURIComponent(sanitized)}`;
      if (year) url += `&year=${year}`;
      
      const res = await enqueueTmdbFetch(url);
      if (!res.ok) throw new Error('Search failed');
      const data = await res.json();
      const firstMatch = (data.results || [])[0];
      if (!firstMatch) {
        return { director: '', directors: [], directorCredits: [], genre: 'Cinema', genres: ['Cinema'], overview: '', poster: null, backdrop: null, runtime: 110, tagline: '', voteAverage: 0, voteCount: 0, cast: [], productionCountries: [], originCountry: '', originalLanguage: '', spokenLanguages: [] };
      }

      const detailUrl = `${TMDB_BASE_URL}/movie/${firstMatch.id}?api_key=${TMDB_API_KEY}&append_to_response=credits`;
      const detailRes = await enqueueTmdbFetch(detailUrl);
      const detailData = await detailRes.json();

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
      console.warn('TMDb metadata fetch failed:', err);
      return { director: '', directors: [], directorCredits: [], genre: 'Cinema', genres: ['Cinema'], overview: '', poster: null, backdrop: null, runtime: 110, tagline: '', voteAverage: 0, voteCount: 0, cast: [], productionCountries: [], originCountry: '', originalLanguage: '', spokenLanguages: [] };
    } finally {
      inFlightMetadata.delete(cacheKey);
    }
  })();

  inFlightMetadata.set(cacheKey, promise);
  return promise;
}

export async function fetchMovieDetailsById(tmdbId) {
  if (!tmdbId || !TMDB_API_KEY) return null;
  const cacheKey = `dossier_id_${tmdbId}`;
  const cache = getCache();
  if (cache[cacheKey]) return cache[cacheKey];

  try {
    const detailUrl = `${TMDB_BASE_URL}/movie/${tmdbId}?api_key=${TMDB_API_KEY}&append_to_response=credits`;
    const res = await fetch(detailUrl);
    if (!res.ok) return null;
    const detailData = await res.json();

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

export async function fetchWatchProviderRegions() {
  try {
    const cachedRaw = localStorage.getItem(REGIONS_CACHE_KEY);
    if (cachedRaw) {
      const parsed = JSON.parse(cachedRaw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore
  }

  if (!TMDB_API_KEY) return FALLBACK_WATCH_REGIONS;

  try {
    const res = await fetch(`${TMDB_BASE_URL}/watch/providers/regions?api_key=${TMDB_API_KEY}`);
    if (!res.ok) return FALLBACK_WATCH_REGIONS;
    const data = await res.json();
    const list = (data.results || [])
      .filter((r) => r?.iso_3166_1 && r?.english_name)
      .map((r) => ({ iso_3166_1: normalizeWatchRegion(r.iso_3166_1), english_name: r.english_name }))
      .sort((a, b) => a.english_name.localeCompare(b.english_name));
    if (list.length > 0) {
      try {
        localStorage.setItem(REGIONS_CACHE_KEY, JSON.stringify(list));
      } catch {
        // ignore quota errors
      }
      return list;
    }
  } catch {
    // offline or error
  }
  return FALLBACK_WATCH_REGIONS;
}

export async function fetchRichMovieDetails(
  tmdbId,
  region = getSavedWatchRegion()
) {
  if (!tmdbId || !TMDB_API_KEY) return null;
  const normalizedRegion = normalizeWatchRegion(region) || 'ID';
  const cacheKey = `${tmdbId}_${normalizedRegion}`;
  if (richMovieCache.has(cacheKey)) return richMovieCache.get(cacheKey);

  try {
    const url = `${TMDB_BASE_URL}/movie/${tmdbId}?api_key=${TMDB_API_KEY}&append_to_response=credits,videos,watch/providers`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = await res.json();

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

    richMovieCache.set(cacheKey, result);
    return result;
  } catch (err) {
    console.error('fetchRichMovieDetails error:', err);
    return null;
  }
}

export async function fetchDiscoverByGenreIds(genreIds, voteCountGte = 500, page = 1) {
  if (!TMDB_API_KEY || !genreIds) return [];
  const cacheKey = `discover_genres_${genreIds}_vc${voteCountGte}_p${page}`;
  const cache = getCache();
  if (cache[cacheKey]) return cache[cacheKey];

  try {
    const url = `${TMDB_BASE_URL}/discover/movie?api_key=${TMDB_API_KEY}&with_genres=${genreIds}&sort_by=popularity.desc&vote_count.gte=${voteCountGte}&page=${page}`;
    const res = await fetch(url);
    if (!res.ok) return [];
    const data = await res.json();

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
    console.error('fetchDiscoverByGenreIds error:', err);
    return [];
  }
}

export async function fetchDiscoverByGenre(genreName) {
  return fetchMoviesByGenreName(genreName);
}

export async function fetchMoviesByGenreName(genreName) {
  if (!TMDB_API_KEY || !genreName) return [];
  const genreId = GENRE_ID_MAP[genreName] || 18;
  const cacheKey = `discover_genre_${genreId}`;
  const cache = getCache();
  if (cache[cacheKey]) return cache[cacheKey];

  try {
    const url = `${TMDB_BASE_URL}/discover/movie?api_key=${TMDB_API_KEY}&with_genres=${genreId}&sort_by=popularity.desc&vote_count.gte=120&page=1`;
    const res = await fetch(url);
    if (!res.ok) return [];
    const data = await res.json();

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
    console.error('fetchMoviesByGenreName error:', err);
    return [];
  }
}

export async function fetchMoviesByYear(year) {
  if (!TMDB_API_KEY || !year) return [];
  const yearNum = parseInt(year, 10);
  if (!yearNum || isNaN(yearNum)) return [];

  const cacheKey = `discover_year_${yearNum}`;
  const cache = getCache();
  if (cache[cacheKey]) return cache[cacheKey];

  try {
    const url = `${TMDB_BASE_URL}/discover/movie?api_key=${TMDB_API_KEY}&primary_release_year=${yearNum}&sort_by=popularity.desc&vote_count.gte=80&page=1`;
    const res = await fetch(url);
    if (!res.ok) return [];
    const data = await res.json();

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
export async function fetchPersonFilmography(personIdOrName, preferredRole = '') {
  const isNumericId =
    typeof personIdOrName === 'number' ||
    (typeof personIdOrName === 'string' && /^\d+$/.test(personIdOrName.trim()));

  if (isNumericId) {
    const personId = Number(personIdOrName);
    if (!personId || !TMDB_API_KEY) return [];
    if (personFilmographyCache.has(personId)) {
      return personFilmographyCache.get(personId);
    }

    try {
      const url = `${TMDB_BASE_URL}/person/${personId}/movie_credits?api_key=${TMDB_API_KEY}`;
      const res = await fetch(url);
      if (!res.ok) return [];
      const data = await res.json();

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

      personFilmographyCache.set(personId, movies);
      return movies;
    } catch (err) {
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
    const searchRes = await fetch(searchUrl);
    if (!searchRes.ok) return { person: null, movies: [] };
    const searchData = await searchRes.json();
    const firstPerson = (searchData.results || [])[0];
    if (!firstPerson) return { person: null, movies: [] };

    // 2. Fetch Full Person Details + Movie Credits
    const detailUrl = `${TMDB_BASE_URL}/person/${firstPerson.id}?api_key=${TMDB_API_KEY}&append_to_response=movie_credits`;
    const detailRes = await fetch(detailUrl);
    if (!detailRes.ok) return { person: null, movies: [] };
    const detailData = await detailRes.json();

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
    console.error('fetchPersonFilmography error:', err);
    return { person: null, movies: [] };
  }
}

export async function fetchSimilarMovies(tmdbId, movieName = '', year = null) {
  if (!TMDB_API_KEY) return [];

  let targetId = tmdbId;
  if (!targetId && movieName) {
    const meta = await fetchMovieMetadataByName(movieName, year);
    targetId = meta?.tmdbId;
  }

  if (!targetId) return [];

  const cacheKey = `similar_movies_${targetId}`;
  const cache = getCache();
  if (cache[cacheKey]) return cache[cacheKey];

  try {
    // Try recommendations first, fallback to similar
    let url = `${TMDB_BASE_URL}/movie/${targetId}/recommendations?api_key=${TMDB_API_KEY}&page=1`;
    let res = await fetch(url);
    let data = res.ok ? await res.json() : null;

    if (!data || !data.results || data.results.length === 0) {
      url = `${TMDB_BASE_URL}/movie/${targetId}/similar?api_key=${TMDB_API_KEY}&page=1`;
      res = await fetch(url);
      data = res.ok ? await res.json() : null;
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
    console.error('fetchSimilarMovies error:', err);
    return [];
  }
}
