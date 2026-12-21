// src/utils/tastePersona.js
// Shared taste-persona engine used by Analytics, Rewind, and Wrapped surfaces.
// Deterministic, dependency-free: operates on plain film/diary entry objects.

function getFilmName(f) {
  return (f?.name || f?.Name || f?.title || '').trim();
}

function getFilmYear(f) {
  const y = parseInt(f?.year || f?.Year || (f?.release_date || '').slice(0, 4), 10);
  return Number.isNaN(y) ? null : y;
}

function getFilmRating(f) {
  const r = f?.rating ?? f?.Rating;
  const n = Number(r);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function getFilmGenres(f) {
  const raw = f?.genres || f?.genre || f?.Genre;
  if (Array.isArray(raw)) return raw.map(g => String(g).trim()).filter(Boolean);
  if (typeof raw === 'string') {
    return raw.split(',').map(g => g.trim()).filter(g => g && g !== 'Cinema');
  }
  return [];
}

function getFilmDecade(f) {
  let dec = f?.decade || f?.Decade;
  if (!dec) {
    const y = getFilmYear(f);
    if (y) dec = `${Math.floor(y / 10) * 10}s`;
  }
  return dec && dec !== 'N/A' && dec !== 'NaNs' ? dec : null;
}

function getFilmDirectors(f) {
  if (Array.isArray(f?.directors) && f.directors.length > 0) {
    return f.directors.map(d => String(d).trim()).filter(Boolean);
  }
  const dStr = f?.director || f?.Director;
  if (dStr && dStr !== 'Unknown Director' && dStr !== 'Auteur' && dStr !== 'Unknown') {
    return dStr.split(',').map(d => d.trim()).filter(d => d && d !== 'Auteur' && d !== 'Unknown Director');
  }
  return [];
}

function getFilmKey(f, idx) {
  const tmdb = f?.tmdbId ?? f?.tmdb_id;
  if (tmdb) return `tmdb:${tmdb}`;
  const name = getFilmName(f).toLowerCase();
  const year = getFilmYear(f) || '';
  return name ? `title:${name}:${year}` : `idx:${idx}`;
}

/**
 * Deduplicate a mixed collection of catalog + diary entries.
 * Diary entries win over catalog entries for the same film (they carry ratings/dates).
 */
export function buildTasteScope(watchedCatalog = [], diary = []) {
  const map = new Map();
  const push = (f, prefer) => {
    if (!f) return;
    const key = getFilmKey(f, map.size);
    const existing = map.get(key);
    if (!existing) {
      map.set(key, { ...f });
      return;
    }
    if (prefer === 'diary') map.set(key, { ...existing, ...f });
  };
  watchedCatalog.forEach(f => push(f, 'catalog'));
  diary.forEach(f => push(f, 'diary'));
  return Array.from(map.values());
}

/**
 * Compute a taste persona from a collection of films.
 * Returns { label, summary, topGenre, topGenreShare, topDirector, directorCount,
 *           genreSpread, decadeSpread, ratedCount, avgRating, confidence }.
 */
export function getTastePersona(films = []) {
  const list = Array.isArray(films) ? films.filter(Boolean) : [];
  const total = list.length;

  if (total === 0) {
    return {
      label: 'Cinephile in Progress',
      summary: 'Log a few films to reveal your taste persona.',
      topGenre: null,
      topGenreShare: 0,
      topDirector: null,
      directorCount: 0,
      genreSpread: 0,
      decadeSpread: 0,
      ratedCount: 0,
      avgRating: null,
      confidence: 'low'
    };
  }

  // --- Genres ---
  const genreCounts = new Map();
  let categorized = 0;
  list.forEach(f => {
    const gs = getFilmGenres(f);
    if (gs.length > 0) categorized += 1;
    gs.forEach(g => genreCounts.set(g, (genreCounts.get(g) || 0) + 1));
  });
  const sortedGenres = [...genreCounts.entries()].sort((a, b) => b[1] - a[1]);
  const topGenre = sortedGenres[0]?.[0] || null;
  const topGenreCount = sortedGenres[0]?.[1] || 0;
  const topGenreShare = categorized > 0 ? topGenreCount / categorized : 0;
  const genreSpread = sortedGenres.filter(([, c]) => c >= Math.max(2, Math.ceil(total * 0.08))).length;

  // --- Directors (named only when >= 3 films) ---
  const directorCounts = new Map();
  list.forEach(f => {
    getFilmDirectors(f).forEach(d => directorCounts.set(d, (directorCounts.get(d) || 0) + 1));
  });
  const sortedDirectors = [...directorCounts.entries()].sort((a, b) => b[1] - a[1]);
  const topDirectorEntry = sortedDirectors.find(([, c]) => c >= 3);
  const topDirector = topDirectorEntry?.[0] || null;
  const directorCount = topDirectorEntry?.[1] || 0;

  // --- Decades (handles spans back to 1902; clamps outliers via IQR-ish spread) ---
  const decadeCounts = new Map();
  list.forEach(f => {
    const dec = getFilmDecade(f);
    if (dec) decadeCounts.set(dec, (decadeCounts.get(dec) || 0) + 1);
  });
  const sortedDecades = [...decadeCounts.entries()].sort((a, b) => parseInt(a[0], 10) - parseInt(b[0], 10));
  const decades = sortedDecades.map(([d]) => parseInt(d, 10));
  let decadeSpread = sortedDecades.length;
  if (decades.length >= 4) {
    // Trim outlier decades holding < 5% of catalog at both extremes
    const minCount = Math.max(1, Math.floor(total * 0.05));
    let lo = 0;
    let hi = sortedDecades.length - 1;
    while (lo < hi && sortedDecades[lo][1] < minCount) lo += 1;
    while (hi > lo && sortedDecades[hi][1] < minCount) hi -= 1;
    decadeSpread = Math.max(1, hi - lo + 1);
  }
  const topDecade = sortedDecades.length > 0
    ? sortedDecades.reduce((a, b) => (decadeCounts.get(a[0]) || 0) > (decadeCounts.get(b[0]) || 0) ? a : b)[0]
    : null;

  // --- Ratings ---
  const ratings = list.map(getFilmRating).filter(r => r !== null);
  const ratedCount = ratings.length;
  const avgRating = ratedCount > 0 ? ratings.reduce((a, b) => a + b, 0) / ratedCount : null;

  // --- Label ---
  // "Purist" only when one genre dominates (>= 60% of categorized films);
  // otherwise "Eclectic". Director named only at >= 3 films.
  let label;
  const purist = categorized > 0 && topGenreShare >= 0.6;
  if (purist && topGenre) {
    label = `${topGenre} Purist`;
  } else if (topGenre && genreSpread <= 3) {
    label = `${topGenre}-Leaning Eclectic`;
  } else {
    label = 'Eclectic Cinephile';
  }

  const parts = [];
  if (topGenre) parts.push(`leans toward ${topGenre}`);
  if (topDecade) parts.push(`drawn to ${topDecade} cinema`);
  if (topDirector) parts.push(`a ${topDirector} devotee`);
  const summary = parts.length > 0
    ? `Your catalog ${parts.join(', ')}.`
    : 'Your taste is still taking shape.';

  const confidence = total >= 25 ? 'high' : total >= 10 ? 'medium' : 'low';

  return {
    label,
    summary,
    topGenre,
    topGenreShare,
    topDirector,
    directorCount,
    genreSpread,
    decadeSpread,
    topDecade,
    ratedCount,
    avgRating,
    confidence,
    purist
  };
}
