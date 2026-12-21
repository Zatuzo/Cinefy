// src/utils/exportLetterboxd.js
// Export the diary to a Letterboxd-compatible CSV (official import headers).

const HEADERS = ['Title', 'Year', 'WatchedDate', 'Rating', 'Rewatch', 'Review'];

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

export function buildLetterboxdCsv(diary = []) {
  const lines = [HEADERS.join(',')];
  for (const entry of diary) {
    const title = entry?.name || entry?.title || entry?.Name || '';
    if (!title || title.trim().toLowerCase() === 'untitled') continue;
    const year = entry?.year || entry?.Year || '';
    const rating = normalizeExportRating(entry?.rating ?? entry?.Rating);
    const rewatch = isRewatch(entry) ? 'Yes' : 'No';
    const review = entry?.review || entry?.Review || '';
    lines.push([
      escapeCsvField(title.trim()),
      escapeCsvField(year || ''),
      escapeCsvField(getWatchedDate(entry)),
      escapeCsvField(rating),
      escapeCsvField(rewatch),
      escapeCsvField(review)
    ].join(','));
  }
  return lines.join('\n');
}

export function downloadLetterboxdCsv(diary = [], filename) {
  const csv = buildLetterboxdCsv(diary);
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename || `letterboxd-export-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return csv;
}
