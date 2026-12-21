// src/utils/exportLetterboxd.js
// Export the diary to a Letterboxd-compatible CSV (official import headers).

const HEADERS = ['Title', 'Year', 'tmdbID', 'Rating', 'WatchedDate', 'Rewatch', 'Review', 'Tags'];

function escapeCsvField(value) {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function normalizeExportRating(raw) {
  if (raw === undefined || raw === null || raw === '') return '';
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return '';
  // Accept 10-point TMDb-style ratings and 5-point personal ratings; clamp to 0.5–5.0
  const scaled = n > 5 ? n / 2 : n;
  const clamped = Math.min(5, Math.max(0.5, scaled));
  // Round to nearest 0.5
  return String(Math.round(clamped * 2) / 2);
}

function isRewatch(entry) {
  return entry?.rewatch === true || entry?.Rewatch === 'Yes' || entry?.rewatch === 'Yes' || entry?.Rewatch === true;
}

function getWatchedDate(entry) {
  const d = entry?.date || entry?.watchedDate || entry?.Watched_Date || entry?.Date || '';
  return typeof d === 'string' ? d.slice(0, 10) : '';
}

function getTags(entry) {
  const raw = entry?.tags ?? entry?.Tags ?? '';
  if (Array.isArray(raw)) return raw.filter(Boolean).join(', ');
  return typeof raw === 'string' ? raw : '';
}

export function buildLetterboxdCsv(diary = [], options = {}) {
  const sinceDate = options?.sinceDate ? String(options.sinceDate).slice(0, 10) : '';
  const lines = [HEADERS.join(',')];
  for (const entry of diary) {
    const title = entry?.name || entry?.title || entry?.Name || '';
    if (!title || title.trim().toLowerCase() === 'untitled') continue;
    const watchedDate = getWatchedDate(entry);
    if (sinceDate && (!watchedDate || watchedDate < sinceDate)) continue;
    const year = entry?.year || entry?.Year || '';
    const tmdbID = entry?.tmdbId || entry?.tmdbID || entry?.tmdb_id || '';
    const rating = normalizeExportRating(entry?.rating ?? entry?.Rating);
    const rewatch = isRewatch(entry) ? 'Yes' : 'No';
    const review = entry?.review || entry?.Review || '';
    const tags = getTags(entry);
    lines.push([
      escapeCsvField(title.trim()),
      escapeCsvField(year || ''),
      escapeCsvField(tmdbID || ''),
      escapeCsvField(rating),
      escapeCsvField(watchedDate),
      escapeCsvField(rewatch),
      escapeCsvField(review),
      escapeCsvField(tags)
    ].join(','));
  }
  return lines.join('\n');
}

export function downloadLetterboxdCsv(diary = [], filename, options = {}) {
  const csv = buildLetterboxdCsv(diary, options);
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const sizeBytes = blob.size;
  const exceedsLimit = sizeBytes > 1024 * 1024;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename || `letterboxd-export-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return { csv, sizeBytes, exceedsLimit };
}
