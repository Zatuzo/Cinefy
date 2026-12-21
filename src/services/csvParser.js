// src/services/csvParser.js
import { fetchMovieMetadataByName } from './tmdb';

export function parseCSVText(csvText) {
  if (!csvText || typeof csvText !== 'string') return [];
  csvText = csvText.replace(/^\uFEFF/, '');

  const parsedRows = [];
  let currentRow = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const char = csvText[i];

    if (inQuotes) {
      if (char === '"') {
        if (csvText[i + 1] === '"') {
          currentField += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += char;
      }
    } else if (char === '"') {
      inQuotes = true;
    } else if (char === ',') {
      currentRow.push(currentField);
      currentField = '';
    } else if (char === '\r' || char === '\n') {
      if (char === '\r' && csvText[i + 1] === '\n') {
        i++;
      }
      currentRow.push(currentField);
      if (currentRow.some(cell => cell.trim().length > 0)) {
        parsedRows.push(currentRow);
      }
      currentRow = [];
      currentField = '';
    } else {
      currentField += char;
    }
  }

  currentRow.push(currentField);
  if (currentRow.some(cell => cell.trim().length > 0)) {
    parsedRows.push(currentRow);
  }

  if (parsedRows.length === 0) return [];

  // Find header line
  let headerIndex = 0;
  for (let i = 0; i < Math.min(10, parsedRows.length); i++) {
    const lower = parsedRows[i].join(',').toLowerCase();
    if (lower.includes('name') || lower.includes('watched date') || lower.includes('rating') || lower.includes('uri')) {
      headerIndex = i;
      break;
    }
  }

  const headers = parsedRows[headerIndex].map(h => h.replace(/^\uFEFF/, '').trim());
  const rows = [];
  for (let i = headerIndex + 1; i < parsedRows.length; i++) {
    const values = parsedRows[i];
    if (values.length >= headers.length - 2) {
      const obj = {};
      headers.forEach((h, idx) => {
        obj[h] = values[idx] !== undefined ? values[idx].trim() : '';
      });
      rows.push(obj);
    }
  }
  return rows;
}

export async function processLetterboxdFiles(files, onProgress, existing = null) {
  const fileDataMap = {};

  const assignCsvText = (rawPath, text) => {
    const norm = rawPath.replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase();
    const base = norm.split('/').pop() || norm;
    const rows = parseCSVText(text);

    if (norm === 'likes/films.csv' || norm.endsWith('/likes/films.csv')) {
      fileDataMap['likes_films'] = rows;
    } else if (base === 'profile.csv') {
      fileDataMap['profile'] = rows;
    } else if (base === 'diary.csv') {
      fileDataMap['diary'] = rows;
    } else if (base === 'ratings.csv') {
      fileDataMap['ratings'] = rows;
    } else if (base === 'reviews.csv') {
      fileDataMap['reviews'] = rows;
    } else if (base === 'watchlist.csv') {
      fileDataMap['watchlist'] = rows;
    } else if (base === 'watched.csv') {
      fileDataMap['watched'] = rows;
    } else {
      fileDataMap[norm] = rows;
    }
  };

  for (const file of files) {
    const lowerName = file.name.toLowerCase();
    if (lowerName.endsWith('.zip') || file.type === 'application/zip') {
      const { default: JSZip } = await import('jszip');
      const zip = await JSZip.loadAsync(file);
      const entries = Object.entries(zip.files);
      for (const [entryPath, zipEntry] of entries) {
        if (zipEntry.dir) continue;
        const cleanPath = entryPath.replace(/^\/+/, '');
        const lowerPath = cleanPath.toLowerCase();
        if (
          lowerPath.startsWith('deleted/') ||
          lowerPath.startsWith('orphaned/') ||
          lowerPath.startsWith('__macosx/') ||
          cleanPath.split('/').some(seg => seg.startsWith('.'))
        ) {
          continue;
        }
        if (!lowerPath.endsWith('.csv')) continue;
        const text = await zipEntry.async('text');
        assignCsvText(cleanPath, text);
      }
    } else {
      const text = await file.text();
      assignCsvText(file.name, text);
    }
  }

  // 1. Build Review & Rating Lookup Maps from reviews.csv and ratings.csv
  const reviewsMap = new Map();
  const rawReviews = fileDataMap['reviews'] || [];
  rawReviews.forEach(r => {
    const name = (r['Name'] || r['name'] || r['Title'] || '').trim().toLowerCase();
    const year = r['Year'] || r['year'] || '';
    const date = r['Watched Date'] || r['Date'] || '';
    const uri = r['Letterboxd URI'] || r['URI'] || '';
    const reviewText = r['Review'] || r['review'] || '';

    if (name && reviewText) {
      if (uri) reviewsMap.set(uri, reviewText);
      if (date) reviewsMap.set(`${name}_${year}_${date}`, reviewText);
      if (year) reviewsMap.set(`${name}_${year}`, reviewText);
      if (!reviewsMap.has(name)) reviewsMap.set(name, reviewText);
    }
  });

  const ratingsMap = new Map();
  const rawRatings = fileDataMap['ratings'] || [];
  rawRatings.forEach(r => {
    const name = (r['Name'] || r['name'] || r['Title'] || '').trim().toLowerCase();
    const year = r['Year'] || r['year'] || '';
    const uri = r['Letterboxd URI'] || r['URI'] || '';
    const ratingVal = parseFloat(r['Rating'] || r['rating']);

    if (name && !isNaN(ratingVal)) {
      if (uri) ratingsMap.set(uri, ratingVal);
      if (year) ratingsMap.set(`${name}_${year}`, ratingVal);
      if (!ratingsMap.has(name)) ratingsMap.set(name, ratingVal);
    }
  });

  // 2. Base diary entries from diary.csv (or reviews.csv / ratings.csv / watched.csv if diary is omitted)
  const baseRows = fileDataMap['diary'] || fileDataMap['reviews'] || fileDataMap['ratings'] || fileDataMap['watched'] || [];
  if (
    baseRows.length === 0 &&
    !fileDataMap['watchlist'] &&
    !fileDataMap['profile'] &&
    !fileDataMap['likes_films']
  ) {
    return {
      diary: [],
      watchedOnly: [],
      watchlist: [],
      profile: null,
      stats: {
        diaryCount: 0,
        historicalWatchedCount: 0,
        watchlistCount: 0,
        likedCount: 0,
        hasProfile: false
      }
    };
  }

  // Track existing keys to add non-diary review/rating rows
  const seenEntries = new Set();

  let diary = baseRows.map((row, i) => {
    const name = (row['Name'] || row['name'] || row['Title'] || '').trim();
    const cleanName = name.toLowerCase();
    if (!name || cleanName === 'untitled') return null;
    const year = parseInt(row['Year'] || row['year'], 10) || null;
    const dateStr = row['Watched Date'] || row['Date'] || '';
    const uri = row['Letterboxd URI'] || row['URI'] || '';
    const entryKey = `${cleanName}_${year || ''}_${dateStr}`;
    seenEntries.add(entryKey);
    seenEntries.add(`${cleanName}_${year || ''}`);

    let date = null;
    let monthYear = 'Undated';
    let dayOfWeek = 'N/A';

    if (dateStr) {
      const d = new Date(dateStr);
      if (!isNaN(d.getTime())) {
        date = dateStr;
        monthYear = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        dayOfWeek = d.toLocaleDateString('en-US', { weekday: 'long' });
      }
    }

    // Resolve rating
    let rating = parseFloat(row['Rating'] || row['rating']);
    if (isNaN(rating)) {
      rating = ratingsMap.get(uri) || ratingsMap.get(`${cleanName}_${year}`) || ratingsMap.get(cleanName) || null;
    }

    // Resolve review text (from row itself or reviewsMap)
    let review = row['Review'] || row['review'] || '';
    if (!review) {
      review = (uri && reviewsMap.get(uri)) ||
               (dateStr && reviewsMap.get(`${cleanName}_${year}_${dateStr}`)) ||
               (year && reviewsMap.get(`${cleanName}_${year}`)) ||
               reviewsMap.get(cleanName) || '';
    }

    const decade = year ? `${Math.floor(year / 10) * 10}s` : 'N/A';
    const rewatch = row['Rewatch'] === 'Yes' || row['Rewatch'] === 'true' || row['rewatch'] === true;

    return {
      id: `csv_log_${i + 1}_${Date.now()}`,
      name,
      year,
      date,
      monthYear,
      dayOfWeek,
      rating: rating || null,
      decade,
      rewatch,
      director: row['Director'] || '',
      directors: (row['Director'] || '').split(',').map(s => s.trim()).filter(Boolean),
      genre: row['Genres'] || row['Genre'] || '',
      overview: row['Overview'] || '',
      poster: null,
      runtime: 115,
      review
    };
  }).filter(Boolean);

  // If reviews.csv has dated reviews for films not listed in diary.csv, add them
  if (fileDataMap['reviews'] && fileDataMap['diary']) {
    fileDataMap['reviews'].forEach((r, idx) => {
      const name = (r['Name'] || r['name'] || r['Title'] || '').trim();
      const cleanName = name.toLowerCase();
      if (!name || cleanName === 'untitled') return;
      const year = parseInt(r['Year'] || r['year'], 10) || null;
      const dateStr = r['Watched Date'] || r['Date'] || '';
      if (!dateStr) return;
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return;

      const entryKey = `${cleanName}_${year || ''}_${dateStr}`;
      if (!seenEntries.has(entryKey) && !seenEntries.has(`${cleanName}_${year || ''}`)) {
        seenEntries.add(entryKey);
        seenEntries.add(`${cleanName}_${year || ''}`);
        const date = dateStr;
        const monthYear = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        const dayOfWeek = d.toLocaleDateString('en-US', { weekday: 'long' });
        diary.push({
          id: `rev_log_${idx + 1}_${Date.now()}`,
          name,
          year,
          date,
          monthYear,
          dayOfWeek,
          rating: parseFloat(r['Rating'] || r['rating']) || null,
          decade: year ? `${Math.floor(year / 10) * 10}s` : 'N/A',
          rewatch: false,
          director: r['Director'] || '',
          directors: (r['Director'] || '').split(',').map(s => s.trim()).filter(Boolean),
          genre: r['Genres'] || r['Genre'] || '',
          overview: '',
          poster: null,
          runtime: 115,
          review: r['Review'] || r['review'] || ''
        });
      }
    });
  }

  // Build undated historical watchedOnly catalog from watched.csv + ratings.csv (deduplicated by Name + Year)
  let watchedOnly = [];
  const seenWatchedOnly = new Set();
  const historicalSources = [
    ...(fileDataMap['watched'] || []),
    ...(fileDataMap['ratings'] || [])
  ];
  historicalSources.forEach((row, idx) => {
    const name = (row['Name'] || row['name'] || row['Title'] || '').trim();
    if (!name) return;
    const cleanName = name.toLowerCase();
    if (cleanName === 'untitled') return;
    const year = parseInt(row['Year'] || row['year'], 10) || null;
    const keyWithYear = `${cleanName}_${year || ''}`;
    if (seenWatchedOnly.has(keyWithYear)) return;
    seenWatchedOnly.add(keyWithYear);
    seenEntries.add(keyWithYear);

    const uri = row['Letterboxd URI'] || row['URI'] || '';
    let rating = parseFloat(row['Rating'] || row['rating']);
    if (isNaN(rating)) {
      rating = ratingsMap.get(uri) || ratingsMap.get(keyWithYear) || ratingsMap.get(cleanName) || null;
    }

    watchedOnly.push({
      id: `watched_${idx + 1}_${Date.now()}`,
      name,
      year,
      watched: true,
      rating: rating || null,
      decade: year ? `${Math.floor(year / 10) * 10}s` : 'N/A',
      director: row['Director'] || '',
      directors: (row['Director'] || '').split(',').map(s => s.trim()).filter(Boolean),
      genre: row['Genres'] || row['Genre'] || '',
      overview: row['Overview'] || '',
      poster: null
    });
  });

  // Apply likes/films.csv
  const likedSet = new Set();
  (fileDataMap['likes_films'] || []).forEach((row) => {
    const name = (row['Name'] || row['name'] || row['Title'] || '').trim().toLowerCase();
    const year = parseInt(row['Year'] || row['year'], 10) || '';
    if (name) {
      likedSet.add(`${name}_${year}`);
      likedSet.add(name);
    }
  });
  let likedCount = 0;
  if (likedSet.size > 0) {
    diary.forEach((entry) => {
      const clean = (entry.name || '').trim().toLowerCase();
      if (likedSet.has(`${clean}_${entry.year || ''}`) || likedSet.has(clean)) {
        entry.liked = true;
        likedCount++;
      }
    });
    watchedOnly.forEach((entry) => {
      const clean = (entry.name || '').trim().toLowerCase();
      if (likedSet.has(`${clean}_${entry.year || ''}`) || likedSet.has(clean)) {
        entry.liked = true;
      }
    });
  }

  // Sort diary chronologically descending (newest watched dates first)
  diary.sort((a, b) => {
    const da = new Date(a.date || 0);
    const db = new Date(b.date || 0);
    return db - da;
  });


  // 3. Instant Watchlist Parsing (filtering out films already watched/logged)
  const rawWatch = fileDataMap['watchlist'] || [];
  let watchlist = rawWatch
    .filter((row) => {
      const name = (row['Name'] || row['name'] || row['Title'] || '').trim().toLowerCase();
      const year = parseInt(row['Year'] || row['year'], 10) || '';
      return name && name !== 'untitled' && !seenEntries.has(`${name}_${year}`);
    })
    .map((row, i) => {
      const name = (row['Name'] || row['name'] || row['Title'] || '').trim();
      const year = parseInt(row['Year'] || row['year'], 10) || null;

      const findDateField = (r) => {
        const targets = new Set(['date', 'date added', 'date_added', 'added']);
        for (const key of Object.keys(r)) {
          const clean = key.replace(/^\uFEFF/, '').trim().toLowerCase();
          if (targets.has(clean) && r[key]) return r[key].trim();
        }
        return null;
      };

      return {
        id: `watch_${i + 1}_${Date.now()}`,
        name,
        year,
        director: row['Director'] || '',
        directors: (row['Director'] || '').split(',').map(s => s.trim()).filter(Boolean),
        genre: row['Genres'] || row['Genre'] || '',
        overview: row['Overview'] || '',
        poster: null,
        dateAdded: findDateField(row)
      };
    });
  // 3. Optional incremental re-import: drop rows already present in the user's library
  const hasExisting = Boolean(existing && (existing.diary?.length || existing.watchedOnly?.length || existing.watchlist?.length));
  let addedDiaryCount = diary.length;
  let addedWatchedCount = watchedOnly.length;
  let addedWatchlistCount = watchlist.length;
  if (hasExisting) {
    const filmKey = (name, year) => `${(name || '').trim().toLowerCase()}_${year || ''}`;
    const diaryKey = (name, year, date) => `${filmKey(name, year)}|${date || ''}`;

    const existingDiaryKeys = new Set();
    const existingFilmKeys = new Set();
    (existing.diary || []).forEach((e) => {
      const n = e?.name || e?.title || e?.Name || '';
      const y = e?.year || e?.Year || null;
      const d = e?.date || e?.watchedDate || e?.Watched_Date || e?.Date || '';
      existingDiaryKeys.add(diaryKey(n, y, d));
      existingDiaryKeys.add(diaryKey(n, y, ''));
      existingFilmKeys.add(filmKey(n, y));
    });
    (existing.watchedOnly || []).forEach((e) => {
      const n = e?.name || e?.title || e?.Name || '';
      const y = e?.year || e?.Year || null;
      existingFilmKeys.add(filmKey(n, y));
    });
    (existing.watchlist || []).forEach((e) => {
      const n = e?.name || e?.title || e?.Name || '';
      const y = e?.year || e?.Year || null;
      existingFilmKeys.add(filmKey(n, y));
    });

    // Deduplicate incoming rows among themselves first (stable, order-preserving)
    const seenIncomingDiary = new Set();
    const seenIncomingFilm = new Set();
    diary = diary.filter((e) => {
      const dk = diaryKey(e.name, e.year, e.date);
      const fk = filmKey(e.name, e.year);
      // Dated logs dedupe on (name, year, date); undated logs dedupe on (name, year)
      const isDup = seenIncomingDiary.has(dk) ||
        existingDiaryKeys.has(dk) ||
        (!e.date && (seenIncomingDiary.has(`${fk}|`) || existingDiaryKeys.has(`${fk}|`)));
      seenIncomingDiary.add(dk);
      if (!e.date) seenIncomingDiary.add(`${fk}|`);
      return !isDup;
    });

    watchedOnly = watchedOnly.filter((e) => {
      const fk = filmKey(e.name, e.year);
      const isDup = seenIncomingFilm.has(fk) || existingFilmKeys.has(fk) || diary.some((d) => filmKey(d.name, d.year) === fk && !d.date);
      seenIncomingFilm.add(fk);
      return !isDup;
    });

    watchlist = watchlist.filter((e) => {
      const fk = filmKey(e.name, e.year);
      const isDup = seenIncomingFilm.has(fk) || existingFilmKeys.has(fk) || diary.some((d) => filmKey(d.name, d.year) === fk);
      seenIncomingFilm.add(fk);
      return !isDup;
    });

    addedDiaryCount = diary.length;
    addedWatchedCount = watchedOnly.length;
    addedWatchlistCount = watchlist.length;
  }

  // Extract profile.csv if present
  let profile = null;
  const rawProfile = fileDataMap['profile']?.[0];
  if (rawProfile) {
    const favRaw = rawProfile['Favorite Films'] || rawProfile['favorite_films'] || '';
    profile = {
      username: rawProfile['Username'] || rawProfile['username'] || '',
      givenName: rawProfile['Given Name'] || rawProfile['given_name'] || '',
      familyName: rawProfile['Family Name'] || rawProfile['family_name'] || '',
      bio: rawProfile['Bio'] || rawProfile['bio'] || '',
      favoriteFilms: favRaw
        ? favRaw.split(/[\s,]+/).map(s => s.trim()).filter(Boolean)
        : []
    };
  }

  if (onProgress) onProgress(60);

  // 4. Fast Parallel Enrichment for initial films so UI is instantly rich
  const enrichCount = Math.min(diary.length, 24);
  const enrichPromises = [];

  for (let i = 0; i < enrichCount; i++) {
    enrichPromises.push(
      fetchMovieMetadataByName(diary[i].name, diary[i].year).then(meta => {
        if (meta) {
          diary[i].tmdbId = meta.tmdbId || diary[i].tmdbId;
          diary[i].director = meta.director || diary[i].director;
          diary[i].directors = (Array.isArray(meta.directors) && meta.directors.length > 0) ? meta.directors : diary[i].directors;
          diary[i].directorCredits = meta.directorCredits || diary[i].directorCredits;
          diary[i].genre = meta.genre || diary[i].genre || 'Cinema';
          diary[i].genres = (Array.isArray(meta.genres) && meta.genres.length > 0) ? meta.genres : diary[i].genres;
          diary[i].overview = meta.overview || diary[i].overview;
          diary[i].poster = meta.poster || diary[i].poster;
          diary[i].backdrop = meta.backdrop || diary[i].backdrop;
          diary[i].runtime = meta.runtime || 115;
          diary[i].voteAverage = meta.voteAverage;
          diary[i].voteCount = meta.voteCount;
          diary[i].originCountries = meta.originCountries;
          diary[i].originCountry = meta.originCountry;
          diary[i].productionCountries = meta.productionCountries;
          diary[i].originalLanguage = meta.originalLanguage;
          diary[i].spokenLanguages = meta.spokenLanguages;
          diary[i].metaVersion = meta.metaVersion || 2;
        }
      }).catch(() => {})
    );
  }

  // Enrich first 16 watchlist items in parallel
  const watchEnrichCount = Math.min(watchlist.length, 16);
  for (let i = 0; i < watchEnrichCount; i++) {
    enrichPromises.push(
      fetchMovieMetadataByName(watchlist[i].name, watchlist[i].year).then(meta => {
        if (meta) {
          watchlist[i].director = meta.director || watchlist[i].director;
          watchlist[i].genre = meta.genre || watchlist[i].genre || 'Cinema';
          watchlist[i].overview = meta.overview || watchlist[i].overview;
          watchlist[i].poster = meta.poster;
          watchlist[i].backdrop = meta.backdrop;
        }
      }).catch(() => {})
    );
  }

  await Promise.allSettled(enrichPromises);

  if (onProgress) onProgress(100);

  return {
    diary,
    watchedOnly,
    watchlist,
    profile,
    stats: {
      diaryCount: diary.length,
      historicalWatchedCount: watchedOnly.length,
      watchlistCount: watchlist.length,
      likedCount,
      hasProfile: Boolean(profile),
      addedCounts: hasExisting
        ? { diary: addedDiaryCount, watched: addedWatchedCount, watchlist: addedWatchlistCount }
        : null
    }
  };
}
