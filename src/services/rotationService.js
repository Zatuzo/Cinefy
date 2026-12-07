// src/services/rotationService.js
import { supabase } from './supabaseClient';
import {
  fetchMovieMetadataByName,
  fetchMovieDetailsById,
  fetchSimilarMovies,
  fetchMoviesByGenreName,
  fetchDiscoverByGenreIds
} from './tmdb';
import { classifyMovieVibe } from './vibeClassifier';

const FALLBACK_USER_ID = 'f37896a8-190e-4ae6-b441-3c0faebd3570';
const LOCAL_CYCLE_KEY = 'cinefy_rotation_cycle_v1';
const LOCAL_VIBE_CACHE_KEY = 'cinefy_vibe_cache_v1';

const memoryVibeCache = new Map();
let vibeCacheLoaded = false;

function ensureVibeCacheLoaded() {
  if (vibeCacheLoaded) return;
  vibeCacheLoaded = true;
  try {
    const raw = JSON.parse(localStorage.getItem(LOCAL_VIBE_CACHE_KEY) || '{}');
    if (raw && typeof raw === 'object') {
      Object.entries(raw).forEach(([k, v]) => {
        if (v) memoryVibeCache.set(k, v);
      });
    }
  } catch {
    // ignore storage errors
  }
}

function getItemCacheKey(item) {
  const tmdbId = normalizeTmdbId(item);
  if (tmdbId) return `id:${tmdbId}`;
  const title = (item?.title || item?.name || item?.Name || '').trim().toLowerCase();
  const year = item?.year || item?.Year || '';
  return title ? `title:${title}:${year}` : null;
}

function getCachedVibe(item) {
  ensureVibeCacheLoaded();
  const key = getItemCacheKey(item);
  if (key && memoryVibeCache.has(key)) return memoryVibeCache.get(key);
  const vibe = classifyMovieVibe(item);
  if (key) {
    memoryVibeCache.set(key, vibe);
    persistVibeCache();
  }
  return vibe;
}

function setCachedVibe(item, vibe) {
  ensureVibeCacheLoaded();
  const key = getItemCacheKey(item);
  if (key) memoryVibeCache.set(key, vibe);
  const tmdbId = normalizeTmdbId(item);
  if (tmdbId) memoryVibeCache.set(`id:${tmdbId}`, vibe);
  persistVibeCache();
}

function persistVibeCache() {
  try {
    localStorage.setItem(LOCAL_VIBE_CACHE_KEY, JSON.stringify(Object.fromEntries(memoryVibeCache)));
  } catch {
    // ignore storage errors
  }
}

function sampleRandom(list, maxCount = 25) {
  const copy = [...(list || [])];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, maxCount);
}

export const SLOT_VIBES = {
  1: 'kinetic',
  2: 'uncanny',
  3: 'warm'
};

const VIBE_FALLBACK_GENRES = {
  kinetic: ['Action', 'Thriller'],
  uncanny: ['Horror', 'Science Fiction'],
  warm: ['Drama', 'Comedy']
};

const VIBE_DISCOVER_GENRE_IDS = {
  kinetic: '28,53,9648',
  uncanny: '27,878,80',
  warm: '18,35,10749'
};

async function resolveUserId(userId) {
  if (userId) return userId;
  try {
    const { data } = await supabase.auth.getUser();
    if (data?.user?.id) return data.user.id;
  } catch {
    // ignore auth lookup errors
  }
  return FALLBACK_USER_ID;
}

function readLocalCycle() {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_CYCLE_KEY) || 'null');
  } catch {
    return null;
  }
}

function writeLocalCycle(cycle) {
  try {
    if (cycle) {
      localStorage.setItem(LOCAL_CYCLE_KEY, JSON.stringify(cycle));
    } else {
      localStorage.removeItem(LOCAL_CYCLE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

function normalizeTmdbId(item) {
  const candidate = item?.tmdbId ?? item?.tmdb_id ?? item?.id;
  if (typeof candidate === 'number' && Number.isInteger(candidate) && candidate > 0) {
    return candidate;
  }
  if (typeof candidate === 'string' && /^\d+$/.test(candidate.trim())) {
    return parseInt(candidate.trim(), 10);
  }
  return null;
}

async function resolveMovieRecord(item) {
  let tmdbId = normalizeTmdbId(item);
  let meta = null;

  if (tmdbId) {
    const hasRichMeta = Boolean(item?.poster || item?.Poster || item?.posterUrl) && Boolean(item?.director || item?.Director);
    if (!hasRichMeta) {
      meta = await fetchMovieDetailsById(tmdbId);
    }
  } else {
    const title = item?.title || item?.name || item?.Name;
    const year = item?.year || item?.Year;
    if (title) {
      meta = await fetchMovieMetadataByName(title, year);
      tmdbId = meta?.tmdbId || null;
    }
  }

  if (!tmdbId) return null;

  const title = meta?.title || item?.title || item?.name || item?.Name || 'Untitled';
  const year = meta?.year || item?.year || item?.Year || null;
  const runtime = meta?.runtime || item?.runtime || item?.Runtime || 110;
  const director = meta?.director || item?.director || item?.Director || 'Unknown';
  const poster = meta?.poster || item?.poster || item?.Poster || item?.posterUrl || null;
  const genre = meta?.genre || item?.genre || item?.Genre || 'Cinema';
  const genres = meta?.genres || item?.genres || genre.split(',').map((g) => g.trim()).filter(Boolean);

  return {
    ...item,
    id: tmdbId,
    tmdbId,
    title,
    name: title,
    Name: title,
    year,
    Year: year,
    runtime,
    Runtime: runtime,
    director,
    Director: director,
    poster,
    Poster: poster,
    posterUrl: poster,
    genre,
    Genre: genre,
    genres
  };
}

async function cacheMovieVibesInDb(resolvedMovies) {
  const valid = resolvedMovies.filter((m) => m && m.tmdbId);
  if (valid.length === 0) return;

  const rows = valid.map((movie) => {
    const vibe = getCachedVibe(movie);
    setCachedVibe(movie, vibe);
    return {
      tmdb_id: movie.tmdbId,
      vibe_tag: vibe,
      updated_at: new Date().toISOString()
    };
  });

  try {
    await supabase
      .from('movie_vibes')
      .upsert(rows, { onConflict: 'tmdb_id' });
  } catch {
    // non-fatal if offline or RLS blocks write
  }
}

function pickWeightedRandom(list, tasteProfile = null) {
  if (!list || list.length === 0) return null;
  if (!tasteProfile) return pickRandom(list);
  const weights = list.map((item) => scoreCandidateTaste(item, tasteProfile));
  const total = weights.reduce((sum, w) => sum + w, 0);
  if (total <= 0) return pickRandom(list);
  let r = Math.random() * total;
  for (let i = 0; i < list.length; i++) {
    r -= weights[i];
    if (r <= 0) return list[i];
  }
  return list[list.length - 1];
}

function getItemGenres(item) {
  if (Array.isArray(item?.genres) && item.genres.length > 0) {
    return item.genres.map((g) => String(g).trim().toLowerCase()).filter(Boolean);
  }
  const raw = item?.genre || item?.Genre || '';
  return String(raw)
    .split(',')
    .map((g) => g.trim().toLowerCase())
    .filter((g) => g && g !== 'cinema');
}

function getItemDirectors(item) {
  const raw = item?.director || item?.Director || '';
  return String(raw)
    .split(',')
    .map((d) => d.trim().toLowerCase())
    .filter((d) => d && d !== 'unknown' && d !== 'unknown director');
}

function getItemDecade(item) {
  const year = parseInt(item?.year || item?.Year, 10);
  if (!Number.isFinite(year) || year < 1880) return null;
  return Math.floor(year / 10) * 10;
}

function buildTasteProfile(diary = []) {
  const directors = new Map();
  const genres = new Map();
  const decades = new Map();

  for (const entry of diary || []) {
    const rating = Number(entry?.rating ?? entry?.Rating ?? 0);
    if (rating < 4.0) continue;

    for (const d of getItemDirectors(entry)) {
      directors.set(d, (directors.get(d) || 0) + 1);
    }
    for (const g of getItemGenres(entry)) {
      genres.set(g, (genres.get(g) || 0) + 1);
    }
    const dec = getItemDecade(entry);
    if (dec) {
      decades.set(dec, (decades.get(dec) || 0) + 1);
    }
  }

  return { directors, genres, decades };
}

function scoreCandidateTaste(item, profile) {
  if (!profile) return 1;
  let score = 1;

  for (const d of getItemDirectors(item)) {
    const count = profile.directors.get(d) || 0;
    if (count > 0) score += Math.min(6, count * 3);
  }
  for (const g of getItemGenres(item)) {
    const count = profile.genres.get(g) || 0;
    if (count > 0) score += Math.min(4, count * 1.5);
  }
  const dec = getItemDecade(item);
  if (dec && profile.decades.has(dec)) {
    score += Math.min(3, profile.decades.get(dec) * 1.2);
  }

  return score;
}

function matchesRuntimeFilter(item, runtimeFilter = 'all') {
  if (!runtimeFilter || runtimeFilter === 'all') return true;
  const runtime = Number(item?.runtime ?? item?.Runtime ?? 0);
  if (!Number.isFinite(runtime) || runtime <= 0) return false;
  if (runtimeFilter === 'short') return runtime < 105;
  if (runtimeFilter === 'epic') return runtime >= 135;
  return true;
}

function pickRandom(list) {
  if (!list || list.length === 0) return null;
  const idx = Math.floor(Math.random() * list.length);
  return list[idx];
}

async function fetchEmptyWatchlistVibeFallback(targetVibe, excludeIds) {
  const genreIds = VIBE_DISCOVER_GENRE_IDS[targetVibe];
  if (!genreIds) return null;

  const page = Math.floor(Math.random() * 3) + 1;
  const results = await fetchDiscoverByGenreIds(genreIds, 500, page);
  const available = results.filter((m) => {
    const id = normalizeTmdbId(m);
    return id && !excludeIds.has(id);
  });

  const picked = pickRandom(available);
  return picked ? resolveMovieRecord(picked) : null;
}

async function findFallbackMovieForVibe(targetVibe, excludeIds, seedTmdbId) {
  const candidates = [];

  if (seedTmdbId) {
    const similar = await fetchSimilarMovies(seedTmdbId);
    candidates.push(...similar);
  }

  const genreList = VIBE_FALLBACK_GENRES[targetVibe] || ['Drama'];
  for (const gName of genreList) {
    if (candidates.length >= 24) break;
    const byGenre = await fetchMoviesByGenreName(gName);
    candidates.push(...byGenre);
  }

  const filtered = [];
  const seen = new Set(excludeIds);

  for (const c of candidates) {
    const id = normalizeTmdbId(c);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    filtered.push(c);
  }

  const matching = filtered.filter((m) => classifyMovieVibe(m) === targetVibe);
  const picked = pickRandom(matching) || pickRandom(filtered);
  if (!picked) return null;

  return resolveMovieRecord(picked);
}

async function hydrateCycle(cycle, watchlistItems = []) {
  if (!cycle) return null;

  const byId = new Map();
  for (const item of watchlistItems) {
    const id = normalizeTmdbId(item);
    if (id) byId.set(id, item);
  }

  const slotIds = {
    1: cycle.slot_1_tmdb_id,
    2: cycle.slot_2_tmdb_id,
    3: cycle.slot_3_tmdb_id
  };

  const slots = {};
  await Promise.all(
    [1, 2, 3].map(async (slotNum) => {
      const tmdbId = slotIds[slotNum];
      if (!tmdbId) {
        slots[slotNum] = null;
        return;
      }
      const existing = byId.get(tmdbId);
      if (existing) {
        slots[slotNum] = await resolveMovieRecord(existing);
      } else {
        const details = await fetchMovieDetailsById(tmdbId);
        slots[slotNum] = details ? { ...details, id: tmdbId, tmdbId } : { id: tmdbId, tmdbId, title: `Film #${tmdbId}` };
      }
    })
  );

  return {
    ...cycle,
    completed_slots: cycle.completed_slots || { '1': false, '2': false, '3': false },
    slots
  };
}

/**
 * Fetch the most recent active (or latest completed) rotation cycle for a user.
 */
export async function getActiveCycle(userId, watchlistItems = []) {
  const uid = await resolveUserId(userId);

  try {
    const { data, error } = await supabase
      .from('rotation_cycles')
      .select('*')
      .eq('user_id', uid)
      .in('status', ['active', 'completed'])
      .order('created_at', { ascending: false })
      .limit(1);

    if (!error && data && data.length > 0) {
      return hydrateCycle(data[0], watchlistItems);
    }
  } catch {
    // fallback below
  }

  const local = readLocalCycle();
  if (local && local.user_id === uid && local.status !== 'archived') {
    return hydrateCycle(local, watchlistItems);
  }
  return null;
}

/**
 * Generate a new 3-movie vibe-balanced rotation cycle and persist it.
 */
export async function generateRotation(userId, watchlistItems = [], options = {}) {
  const { diary = [], runtimeFilter = 'all' } = options || {};
  const uid = await resolveUserId(userId);
  const tasteProfile = buildTasteProfile(diary);
  const unwatched = (watchlistItems || []).filter(
    (item) => !item?.watched && matchesRuntimeFilter(item, runtimeFilter)
  );
  const samplePool = sampleRandom(unwatched, 25);

  const buckets = {
    kinetic: [],
    uncanny: [],
    warm: []
  };

  for (const item of samplePool) {
    const vibe = getCachedVibe(item);
    if (buckets[vibe]) {
      buckets[vibe].push(item);
    }
  }

  const pickedKeys = new Set();
  const pickedIds = new Set();
  const chosenSlots = {};

  for (const slotNum of [1, 2, 3]) {
    const targetVibe = SLOT_VIBES[slotNum];
    const available = buckets[targetVibe].filter((item) => {
      const key = getItemCacheKey(item);
      const id = normalizeTmdbId(item);
      return (!key || !pickedKeys.has(key)) && (!id || !pickedIds.has(id));
    });

    const candidate = pickWeightedRandom(available, tasteProfile);
    let selected = candidate ? await resolveMovieRecord(candidate) : null;

    if (!selected || (selected.tmdbId && pickedIds.has(selected.tmdbId))) {
      if (buckets[targetVibe].length === 0) {
        selected = await fetchEmptyWatchlistVibeFallback(targetVibe, pickedIds);
      }
      if (!selected || (selected.tmdbId && pickedIds.has(selected.tmdbId))) {
        const seedId = Array.from(pickedIds)[0] || null;
        selected = await findFallbackMovieForVibe(targetVibe, pickedIds, seedId);
      }
    }

    if (candidate) {
      const key = getItemCacheKey(candidate);
      if (key) pickedKeys.add(key);
    }
    if (selected?.tmdbId) {
      pickedIds.add(selected.tmdbId);
    }
    chosenSlots[slotNum] = selected;
  }

  await cacheMovieVibesInDb(Object.values(chosenSlots));

  const newCyclePayload = {
    user_id: uid,
    slot_1_tmdb_id: chosenSlots[1]?.tmdbId || null,
    slot_2_tmdb_id: chosenSlots[2]?.tmdbId || null,
    slot_3_tmdb_id: chosenSlots[3]?.tmdbId || null,
    completed_slots: { '1': false, '2': false, '3': false },
    status: 'active'
  };

  try {
    await supabase
      .from('rotation_cycles')
      .update({ status: 'archived' })
      .eq('user_id', uid)
      .eq('status', 'active');

    const { data, error } = await supabase
      .from('rotation_cycles')
      .insert(newCyclePayload)
      .select()
      .single();

    if (!error && data) {
      writeLocalCycle(data);
      return hydrateCycle(data, watchlistItems);
    }
  } catch {
    // fallback below
  }

  const localCycle = {
    id: `local-${Date.now()}`,
    ...newCyclePayload,
    created_at: new Date().toISOString()
  };
  writeLocalCycle(localCycle);
  return {
    ...localCycle,
    slots: chosenSlots
  };
}

/**
 * Reroll a single slot in an existing rotation cycle.
 */
export async function rerollSlot(cycleId, slotNumber, watchlistItems = [], options = {}) {
  const { diary = [], runtimeFilter = 'all' } = options || {};
  const targetVibe = SLOT_VIBES[slotNumber];
  if (!targetVibe || !cycleId) return null;
  const tasteProfile = buildTasteProfile(diary);

  let currentCycle = null;
  const isLocal = String(cycleId).startsWith('local-');

  if (!isLocal) {
    try {
      const { data, error } = await supabase
        .from('rotation_cycles')
        .select('*')
        .eq('id', cycleId)
        .single();
      if (!error && data) currentCycle = data;
    } catch {
      // fallback below
    }
  }

  if (!currentCycle) {
    const local = readLocalCycle();
    if (local && local.id === cycleId) currentCycle = local;
  }
  if (!currentCycle) return null;

  const excludeIds = new Set(
    [currentCycle.slot_1_tmdb_id, currentCycle.slot_2_tmdb_id, currentCycle.slot_3_tmdb_id].filter(Boolean)
  );

  const unwatched = (watchlistItems || []).filter(
    (item) => !item?.watched && matchesRuntimeFilter(item, runtimeFilter)
  );
  const samplePool = sampleRandom(unwatched, 25);

  const candidates = samplePool.filter((item) => {
    const id = normalizeTmdbId(item);
    if (id && excludeIds.has(id)) return false;
    return getCachedVibe(item) === targetVibe;
  });

  const pickedCandidate = pickWeightedRandom(candidates, tasteProfile);
  let replacement = pickedCandidate ? await resolveMovieRecord(pickedCandidate) : null;

  if (!replacement || (replacement.tmdbId && excludeIds.has(replacement.tmdbId))) {
    if (candidates.length === 0) {
      replacement = await fetchEmptyWatchlistVibeFallback(targetVibe, excludeIds);
    }
    if (!replacement || (replacement.tmdbId && excludeIds.has(replacement.tmdbId))) {
      const seedId = Array.from(excludeIds)[0] || null;
      replacement = await findFallbackMovieForVibe(targetVibe, excludeIds, seedId);
    }
  }

  if (replacement?.tmdbId) {
    await cacheMovieVibesInDb([replacement]);
  }

  if (!replacement?.tmdbId) {
    return hydrateCycle(currentCycle, watchlistItems);
  }

  const slotColumn = `slot_${slotNumber}_tmdb_id`;
  const updatedCompleted = {
    ...(currentCycle.completed_slots || { '1': false, '2': false, '3': false }),
    [String(slotNumber)]: false
  };

  const patch = {
    [slotColumn]: replacement.tmdbId,
    completed_slots: updatedCompleted,
    status: 'active'
  };

  if (!isLocal) {
    try {
      const { data, error } = await supabase
        .from('rotation_cycles')
        .update(patch)
        .eq('id', cycleId)
        .select()
        .single();
      if (!error && data) {
        writeLocalCycle(data);
        return hydrateCycle(data, watchlistItems);
      }
    } catch {
      // fallback below
    }
  }

  const updatedLocal = { ...currentCycle, ...patch };
  writeLocalCycle(updatedLocal);
  return hydrateCycle(updatedLocal, watchlistItems);
}

/**
 * Toggle watched completion for a slot; sets cycle status to 'completed' when all 3 are true.
 */
export async function toggleSlotComplete(cycleId, slotNumber, watchlistItems = []) {
  if (!cycleId) return null;
  let currentCycle = null;
  const isLocal = String(cycleId).startsWith('local-');

  if (!isLocal) {
    try {
      const { data, error } = await supabase
        .from('rotation_cycles')
        .select('*')
        .eq('id', cycleId)
        .single();
      if (!error && data) currentCycle = data;
    } catch {
      // fallback below
    }
  }

  if (!currentCycle) {
    const local = readLocalCycle();
    if (local && local.id === cycleId) currentCycle = local;
  }
  if (!currentCycle) return null;

  const key = String(slotNumber);
  const prevSlots = currentCycle.completed_slots || { '1': false, '2': false, '3': false };
  const nextSlots = {
    ...prevSlots,
    [key]: !Boolean(prevSlots[key])
  };

  const allCompleted = Boolean(nextSlots['1'] && nextSlots['2'] && nextSlots['3']);
  const nextStatus = allCompleted ? 'completed' : 'active';

  const patch = {
    completed_slots: nextSlots,
    status: nextStatus
  };

  if (!isLocal) {
    try {
      const { data, error } = await supabase
        .from('rotation_cycles')
        .update(patch)
        .eq('id', cycleId)
        .select()
        .single();
      if (!error && data) {
        writeLocalCycle(data);
        return hydrateCycle(data, watchlistItems);
      }
    } catch {
      // fallback below
    }
  }

  const updatedLocal = { ...currentCycle, ...patch };
  writeLocalCycle(updatedLocal);
  return hydrateCycle(updatedLocal, watchlistItems);
}


/**
 * Mark any matching active rotation_cycles slot as completed when a film is logged or >=85% watched.
 */
export async function markActiveSlotCompletedByFilm(film, userId = null, watchlistItems = []) {
  if (!film) return null;
  const cycle = userId ? await getActiveCycle(userId, watchlistItems) : readLocalCycle();
  if (!cycle || cycle.status === 'completed') return null;

  const filmTid = Number(film.tmdb_id || film.tmdbId || film.id) || null;
  const filmTitle = (film.name || film.title || film.Name || '').trim().toLowerCase();

  for (const slotNum of [1, 2, 3]) {
    if (cycle.completed_slots?.[String(slotNum)]) continue;
    const slotFilm = cycle[`slot_${slotNum}`];
    if (!slotFilm) continue;
    const slotTid = Number(slotFilm.tmdb_id || slotFilm.tmdbId || slotFilm.id) || null;
    const slotTitle = (slotFilm.name || slotFilm.title || slotFilm.Name || '').trim().toLowerCase();
    const matches = (filmTid && slotTid && filmTid === slotTid) || (filmTitle && slotTitle && filmTitle === slotTitle);
    if (matches) {
      return toggleSlotComplete(cycle.id, slotNum, watchlistItems);
    }
  }
  return null;
}
