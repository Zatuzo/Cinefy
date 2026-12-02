// src/services/semanticSearch.js

// Common film & genre synonym mappings to bridge conceptual vibes to keywords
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

// Simple Porter-style suffix stemmer for flexible English word matching
function stemWord(word) {
  if (!word || word.length <= 3) return word;
  let w = word.toLowerCase();

  // Common suffixes
  if (w.endsWith('ingly')) return w.slice(0, -5);
  if (w.endsWith('ing')) return w.slice(0, -3);
  if (w.endsWith('edly')) return w.slice(0, -4);
  if (w.endsWith('ated')) return w.slice(0, -2); // animated -> animat
  if (w.endsWith('ation')) return w.slice(0, -3); // animation -> animat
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

  // Expand query with stemmed forms and conceptual synonyms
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

      // Collect all tokens with their source weights
      // Genres & Title carry highest semantic intent for "vibes"
      let totalMatchPoints = 0;
      let matchedAspects = 0;

      const evaluateTerms = (terms, weightMultiplier) => {
        let fieldPoints = 0;
        terms.forEach(t => {
          const stemmedDocWord = stemWord(t);

          // 1. Direct hit with original query terms
          if (querySet.has(t)) {
            fieldPoints += 3.5 * weightMultiplier;
            matchedAspects++;
            return;
          }

          // 2. Stem match (e.g. animated <-> animation, thrills <-> thrilling)
          if (stemmedQueryTerms.has(stemmedDocWord)) {
            fieldPoints += 3.0 * weightMultiplier;
            matchedAspects++;
            return;
          }

          // 3. Synonym hit (e.g. scifi -> space, romantic -> love)
          if (synonymTerms.has(t)) {
            fieldPoints += 2.0 * weightMultiplier;
            matchedAspects++;
            return;
          }

          // 4. Substring / Prefix match for longer roots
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

      // Weight genres heavily (x2.5), titles (x2.0), director (x1.5), overview (x1.0)
      totalMatchPoints += evaluateTerms(genreTerms, 2.5);
      totalMatchPoints += evaluateTerms(titleTerms, 2.0);
      totalMatchPoints += evaluateTerms(directorTerms, 1.5);
      totalMatchPoints += evaluateTerms(overviewTerms, 1.0);

      if (matchedAspects === 0 || totalMatchPoints === 0) {
        return null;
      }

      // Compute normalized 65% - 99% match score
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
