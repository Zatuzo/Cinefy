// src/services/vibeClassifier.js

const KINETIC_GENRE_IDS = new Set([28, 53, 16, 9648]); // Action, Thriller, Animation, Mystery
const UNCANNY_GENRE_IDS = new Set([27, 878, 80]); // Horror, Science Fiction, Crime
const WARM_GENRE_IDS = new Set([18, 10751, 10749, 35, 99]); // Drama, Family, Romance, Comedy, Documentary

const KINETIC_GENRE_NAMES = new Set(['action', 'thriller', 'animation', 'mystery']);
const UNCANNY_GENRE_NAMES = new Set(['horror', 'sci-fi', 'science fiction', 'crime', 'noir', 'film-noir']);
const WARM_GENRE_NAMES = new Set(['drama', 'family', 'romance', 'comedy', 'documentary']);

const HIGH_TENSION_KEYWORDS = [
  'chase', 'heist', 'escape', 'assassin', 'explosion', 'revenge',
  'martial arts', 'race against time', 'survival', 'hostage', 'espionage',
  'shootout', 'fast-paced', 'tension', 'adrenaline', 'conspiracy', 'mission',
  'car chase', 'spy', 'combat'
];

const UNCANNY_KEYWORDS = [
  'surreal', 'psychological', 'dream', 'nightmare', 'dystopia', 'paranoid',
  'hallucination', 'noir', 'occult', 'supernatural', 'mind-bending',
  'uncanny', 'existential', 'cult', 'alien', 'cyberpunk', 'time loop',
  'serial killer', 'madness', 'haunted'
];

function extractGenreTokens(movie) {
  const names = new Set();
  const ids = new Set();

  if (Array.isArray(movie?.genre_ids)) {
    movie.genre_ids.forEach((id) => {
      if (typeof id === 'number') ids.add(id);
    });
  }

  if (Array.isArray(movie?.genres)) {
    movie.genres.forEach((g) => {
      if (typeof g === 'string') {
        names.add(g.trim().toLowerCase());
      } else if (g && typeof g === 'object') {
        if (g.name) names.add(String(g.name).trim().toLowerCase());
        if (typeof g.id === 'number') ids.add(g.id);
      }
    });
  } else if (typeof movie?.genres === 'string') {
    movie.genres.split(',').forEach((g) => {
      const clean = g.trim().toLowerCase();
      if (clean) names.add(clean);
    });
  }

  const rawGenre = movie?.genre || movie?.Genre;
  if (typeof rawGenre === 'string') {
    rawGenre.split(',').forEach((g) => {
      const clean = g.trim().toLowerCase();
      if (clean) names.add(clean);
    });
  }

  return { names, ids };
}

function extractKeywordsText(movie) {
  const raw = movie?.keywords?.keywords || movie?.keywords?.results || movie?.keywords;
  if (Array.isArray(raw)) {
    return raw
      .map((k) => (typeof k === 'string' ? k : k?.name || ''))
      .join(' ')
      .toLowerCase();
  }
  if (typeof raw === 'string') {
    return raw.toLowerCase();
  }
  return '';
}

/**
 * Classifies a TMDB/Cinefy movie object into 'kinetic' | 'uncanny' | 'warm'.
 * @param {object} movie
 * @returns {'kinetic' | 'uncanny' | 'warm'}
 */
export function classifyMovieVibe(movie) {
  if (!movie || typeof movie !== 'object') return 'warm';

  const { names, ids } = extractGenreTokens(movie);
  const keywordsText = extractKeywordsText(movie);
  const runtime = Number(movie.runtime ?? movie.Runtime ?? movie.runtime_minutes ?? 0);

  const hasUncannyKeyword = UNCANNY_KEYWORDS.some((kw) => keywordsText.includes(kw));
  if (hasUncannyKeyword) {
    return 'uncanny';
  }

  let kineticScore = 0;
  let uncannyScore = 0;
  let warmScore = 0;

  ids.forEach((id) => {
    if (UNCANNY_GENRE_IDS.has(id)) uncannyScore += 1;
    if (KINETIC_GENRE_IDS.has(id)) kineticScore += 1;
    if (WARM_GENRE_IDS.has(id)) warmScore += 1;
  });

  names.forEach((name) => {
    if (UNCANNY_GENRE_NAMES.has(name)) uncannyScore += 1;
    if (KINETIC_GENRE_NAMES.has(name)) kineticScore += 1;
    if (WARM_GENRE_NAMES.has(name)) warmScore += 1;
  });

  if (uncannyScore > 0) return 'uncanny';

  const hasHighTensionKeyword = HIGH_TENSION_KEYWORDS.some((kw) => keywordsText.includes(kw));
  if (runtime > 0 && runtime <= 105 && hasHighTensionKeyword) {
    return 'kinetic';
  }

  if (hasHighTensionKeyword) kineticScore += 1;

  if (kineticScore > 0) return 'kinetic';
  if (warmScore > 0) return 'warm';

  return 'warm';
}
