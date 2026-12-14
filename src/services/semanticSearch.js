import { supabase, isSupabaseConfigured } from './supabaseClient';
import { classifyMovieVibe } from './vibeClassifier';
import { fetchMovieDetailsById } from './tmdb';

const GEMINI_API_KEY =
  import.meta.env.VITE_GEMINI_API_KEY ||
  import.meta.env.VITE_GCP_API_KEY ||
  '';

const EMBEDDING_MODEL = 'gemini-embedding-001';
const EMBEDDING_DIM = 768;

// In-memory cache for query embeddings during the current session
const queryEmbeddingCache = new Map();

// Common film & genre synonym mappings to bridge conceptual vibes to keywords (fallback)
const VIBE_SYNONYMS = {
  'animated': ['animation', 'anime', 'cartoon', 'pixar', 'ghibli', 'stop-motion'],
  'animation': ['animated', 'anime', 'cartoon', 'ghibli'],
  'anime': ['animation', 'animated', 'japan', 'japanese'],
  'scifi': ['science fiction', 'space', 'futuristic', 'alien', 'future'],
  'sci-fi': ['science fiction', 'space', 'futuristic', 'alien', 'future'],
  'horror': ['scary', 'dread', 'creepy', 'spooky', 'slasher', 'haunted', 'blood', 'terror'],
  'scary': ['horror', 'dread', 'terror', 'creepy'],
  'romantic': ['romance', 'love', 'lovers', 'relationship', 'passion', 'heartbreak'],
  'romance': ['romantic', 'love', 'lovers', 'relationship'],
  'funny': ['comedy', 'hilarious', 'humor', 'satire', 'spoof'],
  'comedy': ['funny', 'hilarious', 'humor', 'satiric', 'satire'],
  'thrilling': ['thriller', 'suspense', 'tense', 'tension', 'edge-of-your-seat'],
  'thriller': ['thrilling', 'suspense', 'tense', 'mystery', 'psychological'],
  'action': ['high-octane', 'explosive', 'fight', 'chase', 'combat', 'warrior'],
  'action-packed': ['action', 'explosive', 'stunts'],
  'dark': ['noir', 'neo-noir', 'gritty', 'bleak', 'dystopian', 'somber', 'morbid'],
  'noir': ['neo-noir', 'detective', 'crime', 'shadowy', 'cynical', 'investigation'],
  'neo-noir': ['noir', 'detective', 'crime', 'investigation', 'neon'],
  'crime': ['gangster', 'mafia', 'mob', 'heist', 'detective', 'murder', 'cop', 'police'],
  'mystery': ['detective', 'whodunit', 'investigation', 'puzzle', 'secrets', 'conspiracy'],
  'introspective': ['slow burn', 'philosophical', 'quiet', 'meditative', 'poetic'],
  'sad': ['melancholy', 'melancholic', 'tragic', 'tragedy', 'emotional', 'tearjerker', 'grief'],
  'melancholy': ['sad', 'melancholic', 'somber', 'longing', 'poetic', 'nostalgia'],
  'melancholic': ['melancholy', 'sad', 'somber', 'longing', 'grief'],
  'space': ['interstellar', 'cosmic', 'galaxy', 'astronaut', 'planet', 'sci-fi', 'science fiction'],
  'mind-bending': ['psychological', 'surreal', 'hallucinatory', 'reality', 'twist', 'paradox', 'dream'],
  'superhero': ['comic', 'marvel', 'dc', 'hero', 'villain', 'powers'],
  'historical': ['history', 'period', 'war', 'ancient', 'kingdom', 'century']
};

const STOP_WORDS = new Set([
  'a', 'about', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'for', 'from',
  'how', 'i', 'in', 'is', 'it', 'of', 'on', 'or', 'that', 'the', 'this',
  'to', 'was', 'what', 'when', 'where', 'who', 'will', 'with', 'movie', 'movies', 'film', 'films'
]);

export const isSemanticVectorEnabled = Boolean(isSupabaseConfigured && GEMINI_API_KEY);

function getTmdbId(movie) {
  const raw = movie?.tmdbId ?? movie?.tmdb_id ?? movie?.id;
  const num = Number(raw);
  return Number.isFinite(num) && num > 0 ? num : null;
}

export function buildMovieVibeText(movie) {
  const title = movie?.name || movie?.title || movie?.Name || 'Untitled';
  const year = movie?.year || movie?.Year || (movie?.release_date ? String(movie.release_date).slice(0, 4) : '');
  const genres = Array.isArray(movie?.genres)
    ? movie.genres.map(g => (typeof g === 'string' ? g : g?.name)).filter(Boolean).join(', ')
    : (movie?.genre || movie?.Genre || '');
  const director = movie?.director || movie?.Director || '';
  const overview = movie?.overview || movie?.Overview || '';
  const vibeBucket = classifyMovieVibe(movie);

  return [
    `Title: ${title}${year ? ` (${year})` : ''}`,
    genres ? `Genres: ${genres}` : '',
    director ? `Director: ${director}` : '',
    `Aesthetic Tone: ${vibeBucket}`,
    overview ? `Synopsis & Themes: ${overview}` : ''
  ]
    .filter(Boolean)
    .join('. ');
}

function l2Normalize(vec) {
  const norm = Math.sqrt(vec.reduce((sum, v) => sum + v * v, 0));
  if (!norm || norm === 0) return vec;
  return vec.map(v => Number((v / norm).toFixed(6)));
}

export async function generateGeminiEmbedding(text, taskType = 'RETRIEVAL_QUERY') {
  if (!GEMINI_API_KEY || !text?.trim()) return null;

  const cacheKey = `${taskType}:${text.trim().toLowerCase()}`;
  if (taskType === 'RETRIEVAL_QUERY' && queryEmbeddingCache.has(cacheKey)) {
    return queryEmbeddingCache.get(cacheKey);
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${EMBEDDING_MODEL}:embedContent?key=${encodeURIComponent(GEMINI_API_KEY)}`;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: `models/${EMBEDDING_MODEL}`,
      content: { parts: [{ text: text.trim() }] },
      taskType,
      outputDimensionality: EMBEDDING_DIM
    })
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Gemini embedding failed (${res.status}): ${errText}`);
  }

  const data = await res.json();
  const values = data?.embedding?.values;
  if (!Array.isArray(values) || values.length !== EMBEDDING_DIM) {
    throw new Error('Unexpected embedding payload from Gemini');
  }

  // Normalize truncated 768-dim Matryoshka vectors for accurate cosine similarity
  const normalized = l2Normalize(values);

  if (taskType === 'RETRIEVAL_QUERY') {
    queryEmbeddingCache.set(cacheKey, normalized);
  }

  return normalized;
}

/**
 * Checks Supabase `movie_embeddings` for missing watchlist movies and indexes them
 * in small concurrent batches so each film is embedded only once globally.
 */
export async function syncWatchlistEmbeddings(watchlist = [], { onProgress, maxBatch = 25 } = {}) {
  if (!isSemanticVectorEnabled || !Array.isArray(watchlist) || watchlist.length === 0) {
    return { indexed: 0, total: 0 };
  }

  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData?.session) {
    // Only authenticated users can insert into movie_embeddings per RLS
    return { indexed: 0, total: watchlist.length, requiresAuth: true };
  }

  const candidates = watchlist
    .map(movie => ({ movie, tmdbId: getTmdbId(movie) }))
    .filter(item => item.tmdbId !== null);

  if (candidates.length === 0) return { indexed: 0, total: 0 };

  const ids = candidates.map(c => c.tmdbId);
  const { data: existingRows, error: fetchErr } = await supabase
    .from('movie_embeddings')
    .select('tmdb_id')
    .in('tmdb_id', ids);

  if (fetchErr) {
    console.warn('Could not check existing movie_embeddings:', fetchErr.message);
    return { indexed: 0, total: candidates.length };
  }

  const existingSet = new Set((existingRows || []).map(r => Number(r.tmdb_id)));
  const missing = candidates.filter(c => !existingSet.has(c.tmdbId));

  if (missing.length === 0) {
    return { indexed: 0, total: candidates.length, upToDate: true };
  }

  let newlyIndexed = 0;
  const CONCURRENCY = 3;

  for (let i = 0; i < missing.length; i += CONCURRENCY) {
    const chunk = missing.slice(i, i + CONCURRENCY);
    const rowsToInsert = [];

    await Promise.all(
      chunk.map(async ({ movie, tmdbId }) => {
        try {
          const title = movie.name || movie.title || movie.Name || `Movie #${tmdbId}`;
          const vibeText = buildMovieVibeText(movie);
          const embedding = await generateGeminiEmbedding(vibeText, 'RETRIEVAL_DOCUMENT');
          if (embedding) {
            rowsToInsert.push({
              tmdb_id: tmdbId,
              title,
              vibe_text: vibeText,
              poster_path: movie.poster_path || movie.poster || null,
              release_year: String(movie.year || movie.Year || (movie.release_date || '').slice(0, 4) || ''),
              embedding: `[${embedding.join(',')}]`
            });
          }
        } catch (err) {
          console.warn(`Failed embedding movie ${tmdbId}:`, err.message);
        }
      })
    );

    if (rowsToInsert.length > 0) {
      const { error: upsertErr } = await supabase
        .from('movie_embeddings')
        .upsert(rowsToInsert, { onConflict: 'tmdb_id', ignoreDuplicates: true });

      if (!upsertErr) {
        newlyIndexed += rowsToInsert.length;
        onProgress?.({ indexed: newlyIndexed, remaining: missing.length - newlyIndexed });
      }
    }

    if (i + CONCURRENCY < missing.length) {
      await new Promise(resolve => setTimeout(resolve, 300));
    }
  }

  return { indexed: newlyIndexed, total: candidates.length };
}

/**
 * Performs semantic vector search via Supabase `match_movies` RPC and falls back
 * to local keyword/synonym matching if vector search is unavailable or unindexed.
 */
export async function searchMoviesSemantically(watchlist = [], query = '', { scope = 'watchlist' } = {}) {
  const trimmed = query?.trim();
  if (!trimmed) return { results: [], mode: 'idle' };

  if (isSemanticVectorEnabled) {
    try {
      const queryVec = await generateGeminiEmbedding(trimmed, 'RETRIEVAL_QUERY');
      if (queryVec) {
        const { data, error } = await supabase.rpc('match_movies', {
          query_embedding: `[${queryVec.join(',')}]`,
          match_threshold: 0.42,
          match_count: 40
        });

        if (!error && Array.isArray(data) && data.length > 0) {
          const watchlistById = new Map();
          watchlist.forEach(m => {
            const id = getTmdbId(m);
            if (id !== null) watchlistById.set(id, m);
          });

          const vectorMatches = (
            await Promise.all(
              data.map(async row => {
                const tmdbId = Number(row.tmdb_id);
                const localMovie = watchlistById.get(tmdbId);

                if (scope === 'watchlist' && !localMovie) {
                  return null;
                }

                // Cosine similarity typically sits in [0.42, 0.85] for 768d embeddings;
                // scale cleanly to a 62% - 99% human-readable match badge
                const rawSim = Number(row.similarity || 0);
                const matchScore = Math.max(
                  62,
                  Math.min(99, Math.round(58 + ((rawSim - 0.4) / 0.45) * 40))
                );

                let fallbackMovie = null;
                if (!localMovie) {
                  let posterPath = row.poster_path || null;
                  let releaseYear = row.release_year || '';
                  if (!posterPath) {
                    try {
                      const details = await fetchMovieDetailsById(tmdbId);
                      if (details) {
                        posterPath = details.poster_path || details.poster || null;
                        releaseYear = releaseYear || String(details.year || '');
                      }
                    } catch {
                      // ignore hydration error
                    }
                  }
                  fallbackMovie = {
                    id: tmdbId,
                    tmdbId,
                    name: row.title,
                    title: row.title,
                    overview: row.vibe_text,
                    poster_path: posterPath,
                    poster: posterPath,
                    year: releaseYear,
                    Year: releaseYear
                  };
                }

                return {
                  ...(localMovie || fallbackMovie),
                  matchScore,
                  isVectorMatch: true
                };
              })
            )
          ).filter(Boolean);

          if (vectorMatches.length > 0) {
            return { results: vectorMatches, mode: 'pgvector' };
          }
        }
      }
    } catch (err) {
      console.warn('pgvector search failed, falling back to local matcher:', err.message);
    }
  }

  // Fallback to synchronous keyword/synonym matcher
  return {
    results: searchWatchlistByVibe(watchlist, trimmed),
    mode: 'keyword'
  };
}

// --- Keyword / Stemmer Fallback Matcher ---

function stemWord(word) {
  if (!word || word.length <= 3) return word;
  let w = word.toLowerCase();

  if (w.endsWith('ingly')) return w.slice(0, -5);
  if (w.endsWith('ing')) return w.slice(0, -3);
  if (w.endsWith('edly')) return w.slice(0, -4);
  if (w.endsWith('ated')) return w.slice(0, -2);
  if (w.endsWith('ation')) return w.slice(0, -3);
  if (w.endsWith('ations')) return w.slice(0, -4);
  if (w.endsWith('ed')) return w.slice(0, -2);
  if (w.endsWith('ies')) return w.slice(0, -3) + 'y';
  if (w.endsWith('es')) return w.slice(0, -2);
  if (w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
  if (w.endsWith('ful')) return w.slice(0, -3);
  if (w.endsWith('ness')) return w.slice(0, -4);
  if (w.endsWith('ment')) return w.slice(0, -4);
  if (w.endsWith('able') || w.endsWith('ible')) return w.slice(0, -4);
  if (w.endsWith('al')) return w.slice(0, -2);
  if (w.endsWith('ic')) return w.slice(0, -2);

  return w;
}

function tokenize(text) {
  return (text || '')
    .toLowerCase()
    .replace(/[^\w\s-]/g, ' ')
    .split(/[\s,/-]+/)
    .map(w => w.trim())
    .filter(w => w.length > 1 && !STOP_WORDS.has(w));
}

export function searchWatchlistByVibe(watchlist = [], query = '') {
  if (!watchlist || watchlist.length === 0 || !query || !query.trim()) {
    return [];
  }

  const rawQueryTerms = tokenize(query);
  if (rawQueryTerms.length === 0) return [];

  const querySet = new Set(rawQueryTerms);
  const stemmedQueryTerms = new Set();
  const synonymTerms = new Set();

  rawQueryTerms.forEach(term => {
    stemmedQueryTerms.add(stemWord(term));
    if (VIBE_SYNONYMS[term]) {
      VIBE_SYNONYMS[term].forEach(syn => {
        tokenize(syn).forEach(st => {
          synonymTerms.add(st);
          stemmedQueryTerms.add(stemWord(st));
        });
      });
    }
  });

  const scored = watchlist
    .map(movie => {
      const title = movie.name || movie.title || movie.Name || '';
      const genre = movie.genre || movie.Genre || '';
      const overview = movie.overview || movie.Overview || '';
      const director = movie.director || movie.Director || '';

      const titleTerms = tokenize(title);
      const genreTerms = tokenize(genre);
      const overviewTerms = tokenize(overview);
      const directorTerms = tokenize(director);

      let totalMatchPoints = 0;
      let matchedAspects = 0;

      const evaluateTerms = (terms, weightMultiplier) => {
        let fieldPoints = 0;
        terms.forEach(t => {
          const stemmedDocWord = stemWord(t);

          if (querySet.has(t)) {
            fieldPoints += 3.5 * weightMultiplier;
            matchedAspects++;
            return;
          }

          if (stemmedQueryTerms.has(stemmedDocWord)) {
            fieldPoints += 3.0 * weightMultiplier;
            matchedAspects++;
            return;
          }

          if (synonymTerms.has(t)) {
            fieldPoints += 2.0 * weightMultiplier;
            matchedAspects++;
            return;
          }

          for (const qt of rawQueryTerms) {
            if (qt.length >= 4 && (t.startsWith(qt) || qt.startsWith(t) || t.includes(qt))) {
              fieldPoints += 1.8 * weightMultiplier;
              matchedAspects++;
              break;
            }
          }
        });
        return fieldPoints;
      };

      totalMatchPoints += evaluateTerms(genreTerms, 2.5);
      totalMatchPoints += evaluateTerms(titleTerms, 2.0);
      totalMatchPoints += evaluateTerms(directorTerms, 1.5);
      totalMatchPoints += evaluateTerms(overviewTerms, 1.0);

      if (matchedAspects === 0 || totalMatchPoints === 0) {
        return null;
      }

      const basePercentage = Math.min(
        99,
        Math.round(55 + (totalMatchPoints / (rawQueryTerms.length * 2.8)) * 30)
      );

      return {
        ...movie,
        matchScore: Math.max(60, Math.min(99, basePercentage))
      };
    })
    .filter(Boolean);

  return scored.sort((a, b) => b.matchScore - a.matchScore);
}
