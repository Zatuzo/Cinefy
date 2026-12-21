// src/views/RewindView.jsx
import React, { useState, useMemo, useEffect } from 'react';
import confetti from 'canvas-confetti';
import { Share2, Download, Check, Film, ChevronLeft, ChevronRight, Calendar, Sparkles, Clock, Star, Flame, Award, X } from 'lucide-react';
import { calculateCinematicPersona } from '../data/personas';
import { generateStoryCard } from '../services/storyCard';
import MovieCard from '../components/MovieCard';

function getMonthYear(film) {
  if (film.monthYear && film.monthYear !== 'Undated') return film.monthYear;
  if (film.Month_Year && film.Month_Year !== 'Undated') return film.Month_Year;
  const d = film.date || film.Watched_Date || film.Date;
  if (d && typeof d === 'string' && d.length >= 7) {
    return d.slice(0, 7);
  }
  return null;
}

function formatMonthLabel(monthStr) {
  if (!monthStr || monthStr.length < 7) return monthStr;
  const [year, month] = monthStr.split('-');
  const date = new Date(parseInt(year, 10), parseInt(month, 10) - 1, 1);
  return date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

const normalizeRating = (raw) => {
  if (raw === undefined || raw === null || raw === '') return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return null;
  const scaled = n > 5 ? n / 2 : n;
  return Math.min(5, Math.max(0, scaled));
};

function getFilmDateStr(film) {
  const d = film.date || film.Watched_Date || film.Date;
  if (d && typeof d === 'string' && d.length >= 10) return d.slice(0, 10);
  return null;
}

function getFilmYear(film) {
  const y = parseInt(film.year || film.Year, 10);
  return Number.isFinite(y) && y > 1880 && y <= 2035 ? y : null;
}

function computeVibeBreakdown(films) {
  if (!films || films.length === 0) return { warm: 34, noir: 33, neon: 33 };
  let warm = 0;
  let noir = 0;
  let neon = 0;

  films.forEach((f) => {
    const g = (f.genre || f.Genre || '').toLowerCase();
    if (/(crime|thriller|mystery|horror|noir|war|western)/.test(g)) {
      noir += 1;
    } else if (/(sci-fi|science fiction|action|fantasy|music|documentary)/.test(g)) {
      neon += 1;
    } else {
      warm += 1;
    }
  });

  const total = warm + noir + neon || 1;
  const warmPct = Math.round((warm / total) * 100);
  const noirPct = Math.round((noir / total) * 100);
  const neonPct = Math.max(0, 100 - warmPct - noirPct);
  return { warm: warmPct, noir: noirPct, neon: neonPct };
}

function computeAuteurAndEra(films) {
  const dirCounts = {};
  const years = [];

  films.forEach((f) => {
    const dir = f.director || f.Director;
    if (dir && dir !== 'Unknown Director' && dir !== 'Auteur' && dir !== 'Unknown') {
      dir.split(',').map(d => d.trim()).forEach((d) => {
        if (d && d !== 'Auteur') dirCounts[d] = (dirCounts[d] || 0) + 1;
      });
    }
    const y = getFilmYear(f);
    if (y) years.push(y);
  });

  const sortedDirs = Object.entries(dirCounts).sort((a, b) => b[1] - a[1]);
  const topDirector = sortedDirs[0]?.[0] || 'Various Auteurs';
  const topDirectorCount = sortedDirs[0]?.[1] || 0;
  const distinctDirectors = sortedDirs.length;

  const oldestYear = years.length ? Math.min(...years) : null;
  const newestYear = years.length ? Math.max(...years) : null;
  const eraSpan = oldestYear && newestYear ? newestYear - oldestYear : 0;

  return {
    topDirector,
    topDirectorCount,
    distinctDirectors,
    oldestYear,
    newestYear,
    eraSpan,
    eraLabel: oldestYear && newestYear ? (oldestYear === newestYear ? `${oldestYear}` : `${oldestYear} – ${newestYear}`) : 'N/A'
  };
}

function deriveTastePersona(films, avgRating, auteurInfo) {
  const total = films.length;
  const rewatchCount = films.filter(f => f.rewatch === true || f.Rewatch === 'Yes' || f.rewatch === 'Yes').length;
  const rewatchRatio = total > 0 ? rewatchCount / total : 0;

  if (rewatchRatio >= 0.25) {
    return {
      title: 'Comfort Rewatcher',
      subtitle: `${Math.round(rewatchRatio * 100)}% of screenings were beloved revisits`
    };
  }
  if (auteurInfo.eraSpan >= 30) {
    return {
      title: 'Time-Traveling Cinephile',
      subtitle: `Spanning ${auteurInfo.eraSpan} years of cinema (${auteurInfo.eraLabel})`
    };
  }
  if (avgRating !== null && avgRating >= 4.3) {
    return {
      title: 'Five-Star Maximalist',
      subtitle: `Averaging ★ ${avgRating.toFixed(2)} across ${total} screenings`
    };
  }
  if (auteurInfo.distinctDirectors >= 3 && total >= 8) {
    return {
      title: 'Auteur Explorer',
      subtitle: `${auteurInfo.distinctDirectors} distinct directors across ${total} films`
    };
  }
  return {
    title: 'Midnight Frame Chaser',
    subtitle: `${total} curated screenings · ${auteurInfo.topDirector} leading`
  };
}

function computeStreakAndBinge(films) {
  const dateCounts = {};
  films.forEach((f) => {
    const ds = getFilmDateStr(f);
    if (ds) dateCounts[ds] = (dateCounts[ds] || 0) + 1;
  });

  const sortedDates = Object.keys(dateCounts).sort();
  let longestStreak = sortedDates.length > 0 ? 1 : 0;
  let currentStreak = sortedDates.length > 0 ? 1 : 0;

  for (let i = 1; i < sortedDates.length; i++) {
    const prev = new Date(`${sortedDates[i - 1]}T00:00:00Z`).getTime();
    const curr = new Date(`${sortedDates[i]}T00:00:00Z`).getTime();
    const diffDays = Math.round((curr - prev) / (24 * 60 * 60 * 1000));
    if (diffDays === 1) {
      currentStreak += 1;
      if (currentStreak > longestStreak) longestStreak = currentStreak;
    } else {
      currentStreak = 1;
    }
  }

  const biggestBinge = Object.values(dateCounts).length ? Math.max(...Object.values(dateCounts)) : 0;
  return { dateCounts, longestStreak, biggestBinge };
}

function roundRectPath(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function truncateText(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > maxWidth) {
    t = t.slice(0, -1);
  }
  return `${t}…`;
}

async function generateRewindStoryCard({
  timeframeLabel,
  monthYear,
  isWrapped2026,
  totalFilms,
  totalHours,
  avgRating,
  topFilms,
  films
}) {
  const W = 1080;
  const H = 1920;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // Background
  const bgGrad = ctx.createLinearGradient(0, 0, W, H);
  bgGrad.addColorStop(0, '#0a0d14');
  bgGrad.addColorStop(0.5, '#10141f');
  bgGrad.addColorStop(1, '#080a0f');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // Subtle ruby & gold glows
  const rubyGlow = ctx.createRadialGradient(180, 220, 20, 180, 220, 520);
  rubyGlow.addColorStop(0, 'rgba(251, 54, 64, 0.20)');
  rubyGlow.addColorStop(1, 'rgba(251, 54, 64, 0)');
  ctx.fillStyle = rubyGlow;
  ctx.fillRect(0, 0, W, H);

  const goldGlow = ctx.createRadialGradient(900, 1450, 20, 900, 1450, 520);
  goldGlow.addColorStop(0, 'rgba(245, 196, 81, 0.14)');
  goldGlow.addColorStop(1, 'rgba(245, 196, 81, 0)');
  ctx.fillStyle = goldGlow;
  ctx.fillRect(0, 0, W, H);

  const padX = 72;
  const contentW = W - padX * 2;
  let y = 84;

  // Brand Header
  ctx.fillStyle = '#fb3640';
  ctx.font = '800 24px Inter, system-ui, -apple-system, sans-serif';
  ctx.fillText('CINEFY REWIND', padX, y);

  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.font = '700 22px Inter, system-ui, -apple-system, sans-serif';
  const badgeText = isWrapped2026 ? '2026 WRAPPED' : timeframeLabel.toUpperCase();
  const badgeW = ctx.measureText(badgeText).width;
  ctx.fillText(badgeText, W - padX - badgeW, y);

  y += 66;
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 58px Inter, system-ui, -apple-system, sans-serif';
  ctx.fillText(isWrapped2026 ? '2026 Year in Film' : timeframeLabel, padX, y);

  // KPI Row (3 cards)
  y += 44;
  const kpiGap = 18;
  const kpiW = (contentW - kpiGap * 2) / 3;
  const kpiH = 132;
  const kpis = [
    { label: 'FILMS', value: `${totalFilms}`, color: '#fb3640' },
    { label: 'HOURS', value: `${totalHours.toFixed(1)}`, color: '#ffffff' },
    { label: 'AVG RATING', value: avgRating ? `★ ${avgRating.toFixed(2)}` : 'N/A', color: '#f5c451' }
  ];

  kpis.forEach((kpi, idx) => {
    const kx = padX + idx * (kpiW + kpiGap);
    roundRectPath(ctx, kx, y, kpiW, kpiH, 20);
    ctx.fillStyle = 'rgba(255,255,255,0.04)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.10)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.font = '700 20px Inter, system-ui, -apple-system, sans-serif';
    ctx.fillText(kpi.label, kx + 24, y + 44);

    ctx.fillStyle = kpi.color;
    ctx.font = '900 44px Inter, system-ui, -apple-system, sans-serif';
    ctx.fillText(kpi.value, kx + 24, y + 102);
  });

  // Top Films Section (self-contained typographic cards, zero CORS)
  y += kpiH + 42;
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.font = '800 20px Inter, system-ui, -apple-system, sans-serif';
  ctx.fillText('TOP SCREENINGS', padX, y);
  y += 20;

  const displayTop = (topFilms || []).slice(0, 4);
  const rowH = 74;
  const rowGap = 12;
  displayTop.forEach((film, idx) => {
    const ry = y + idx * (rowH + rowGap);
    roundRectPath(ctx, padX, ry, contentW, rowH, 16);
    ctx.fillStyle = 'rgba(255,255,255,0.035)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = idx === 0 ? '#f5c451' : 'rgba(255,255,255,0.45)';
    ctx.font = '900 26px Inter, system-ui, -apple-system, sans-serif';
    ctx.fillText(`0${idx + 1}`, padX + 22, ry + 46);

    const title = film.name || film.title || film.Name || 'Untitled';
    const yr = getFilmYear(film);
    const label = yr ? `${title} (${yr})` : title;
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 25px Inter, system-ui, -apple-system, sans-serif';
    ctx.fillText(truncateText(ctx, label, contentW - 210), padX + 82, ry + 46);

    const r = normalizeRating(film.rating ?? film.Rating);
    const rText = r ? `★ ${r.toFixed(1)}` : '—';
    ctx.fillStyle = '#f5c451';
    ctx.font = '800 24px Inter, system-ui, -apple-system, sans-serif';
    const rw = ctx.measureText(rText).width;
    ctx.fillText(rText, W - padX - 24 - rw, ry + 46);
  });

  y += Math.max(1, displayTop.length) * (rowH + rowGap) + 28;

  // 1. Vibe Bar + Percentage Legend
  const vibes = computeVibeBreakdown(films);
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.font = '800 20px Inter, system-ui, -apple-system, sans-serif';
  ctx.fillText('CINEMATIC VIBE', padX, y);
  y += 18;

  const barH = 22;
  const warmW = (contentW * vibes.warm) / 100;
  const noirW = (contentW * vibes.noir) / 100;
  const neonW = Math.max(0, contentW - warmW - noirW);

  ctx.save();
  roundRectPath(ctx, padX, y, contentW, barH, 11);
  ctx.clip();
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(padX, y, warmW, barH);
  ctx.fillStyle = '#8b5cf6';
  ctx.fillRect(padX + warmW, y, noirW, barH);
  ctx.fillStyle = '#22d3ee';
  ctx.fillRect(padX + warmW + noirW, y, neonW, barH);
  ctx.restore();

  y += barH + 28;
  const legendItems = [
    { label: `Warm ${vibes.warm}%`, color: '#f59e0b' },
    { label: `Noir ${vibes.noir}%`, color: '#8b5cf6' },
    { label: `Neon ${vibes.neon}%`, color: '#22d3ee' }
  ];
  let lx = padX;
  legendItems.forEach((item, idx) => {
    ctx.beginPath();
    ctx.arc(lx + 7, y - 7, 7, 0, Math.PI * 2);
    ctx.fillStyle = item.color;
    ctx.fill();

    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.font = '700 22px Inter, system-ui, -apple-system, sans-serif';
    ctx.fillText(item.label, lx + 22, y);
    lx += 22 + ctx.measureText(item.label).width;

    if (idx < legendItems.length - 1) {
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.fillText('·', lx + 14, y);
      lx += 36;
    }
  });

  // 2. Taste Persona Card
  y += 34;
  const calculatedPersona = calculateCinematicPersona(films);
  const personaInfo = {
    title: calculatedPersona.name,
    subtitle: calculatedPersona.description || calculatedPersona.tagline || `${films.length} curated screenings`
  };
  const personaH = 134;
  roundRectPath(ctx, padX, y, contentW, personaH, 22);
  const pGrad = ctx.createLinearGradient(padX, y, padX + contentW, y + personaH);
  pGrad.addColorStop(0, 'rgba(251, 54, 64, 0.14)');
  pGrad.addColorStop(1, 'rgba(245, 196, 81, 0.10)');
  ctx.fillStyle = pGrad;
  ctx.fill();
  const bGrad = ctx.createLinearGradient(padX, y, padX + contentW, y + personaH);
  bGrad.addColorStop(0, 'rgba(251, 54, 64, 0.55)');
  bGrad.addColorStop(1, 'rgba(245, 196, 81, 0.45)');
  ctx.strokeStyle = bGrad;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#f5c451';
  ctx.font = '800 18px Inter, system-ui, -apple-system, sans-serif';
  ctx.fillText('TASTE PERSONA', padX + 26, y + 38);

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 34px Inter, system-ui, -apple-system, sans-serif';
  ctx.fillText(personaInfo.title, padX + 26, y + 80);

  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = '600 21px Inter, system-ui, -apple-system, sans-serif';
  ctx.fillText(truncateText(ctx, personaInfo.subtitle, contentW - 52), padX + 26, y + 114);

  // 3. Mini Monthly Calendar Heatmap OR 2026 Sparkline + Streak
  y += personaH + 34;
  const { dateCounts, longestStreak, biggestBinge } = computeStreakAndBinge(films);
  const streakLabel = longestStreak >= 2 ? `Longest Streak: ${longestStreak}d` : `Biggest Binge: ${biggestBinge} in 1d`;

  const heatH = 264;
  roundRectPath(ctx, padX, y, contentW, heatH, 22);
  ctx.fillStyle = 'rgba(255,255,255,0.03)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.09)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.font = '800 20px Inter, system-ui, -apple-system, sans-serif';
  ctx.fillText(isWrapped2026 ? '2026 MONTHLY CADENCE' : 'WATCH CALENDAR', padX + 24, y + 40);

  // Streak / Binge pill badge
  ctx.font = '700 20px Inter, system-ui, -apple-system, sans-serif';
  const pillTextW = ctx.measureText(streakLabel).width;
  const pillW = pillTextW + 28;
  const pillX = padX + contentW - 24 - pillW;
  roundRectPath(ctx, pillX, y + 16, pillW, 34, 17);
  ctx.fillStyle = 'rgba(251, 54, 64, 0.18)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(251, 54, 64, 0.45)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.fillText(streakLabel, pillX + 14, y + 40);

  if (isWrapped2026) {
    // 12-month bar sparkline
    const monthCounts = Array(12).fill(0);
    films.forEach((f) => {
      const my = getMonthYear(f);
      if (my && my.startsWith('2026-')) {
        const mIdx = parseInt(my.slice(5, 7), 10) - 1;
        if (mIdx >= 0 && mIdx < 12) monthCounts[mIdx] += 1;
      }
    });
    const maxM = Math.max(1, ...monthCounts);
    const barAreaX = padX + 28;
    const barAreaW = contentW - 56;
    const barSlotW = barAreaW / 12;
    const maxBarH = 135;
    const baseLineY = y + 210;
    const mLabels = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];

    monthCounts.forEach((cnt, idx) => {
      const bx = barAreaX + idx * barSlotW + 8;
      const bw = barSlotW - 16;
      const bh = cnt === 0 ? 8 : Math.max(18, Math.round((cnt / maxM) * maxBarH));
      roundRectPath(ctx, bx, baseLineY - bh, bw, bh, 6);
      ctx.fillStyle = cnt === 0 ? 'rgba(255,255,255,0.08)' : (cnt === maxM ? '#fb3640' : 'rgba(251, 54, 64, 0.65)');
      ctx.fill();

      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.font = '700 18px Inter, system-ui, -apple-system, sans-serif';
      const lw = ctx.measureText(mLabels[idx]).width;
      ctx.fillText(mLabels[idx], bx + (bw - lw) / 2, baseLineY + 28);
    });
  } else {
    // 7-column (M T W T F S S) mini calendar grid
    const [yrStr, moStr] = (monthYear || '2026-08').split('-');
    const yrNum = parseInt(yrStr, 10) || 2026;
    const moNum = parseInt(moStr, 10) || 8;
    const daysInMonth = new Date(yrNum, moNum, 0).getDate();
    const firstDayJs = new Date(yrNum, moNum - 1, 1).getDay(); // 0=Sun..6=Sat
    const startOffset = (firstDayJs + 6) % 7; // 0=Mon..6=Sun

    const dayHeaders = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
    const gridX = padX + 28;
    const gridW = contentW - 56;
    const colW = gridW / 7;
    const headerY = y + 78;

    dayHeaders.forEach((dh, idx) => {
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.font = '700 18px Inter, system-ui, -apple-system, sans-serif';
      const dw = ctx.measureText(dh).width;
      ctx.fillText(dh, gridX + idx * colW + (colW - dw) / 2, headerY);
    });

    const totalCells = startOffset + daysInMonth;
    const rows = Math.ceil(totalCells / 7);
    const cellSize = Math.min(30, Math.floor((heatH - 96) / rows) - 4);
    const cellStartY = headerY + 14;

    for (let d = 1; d <= daysInMonth; d++) {
      const idx = startOffset + d - 1;
      const col = idx % 7;
      const row = Math.floor(idx / 7);
      const cx = gridX + col * colW + (colW - cellSize) / 2;
      const cy = cellStartY + row * (cellSize + 5);
      const key = `${yrStr}-${String(moNum).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const cnt = dateCounts[key] || 0;

      roundRectPath(ctx, cx, cy, cellSize, cellSize, 7);
      if (cnt === 0) {
        ctx.fillStyle = 'rgba(255,255,255,0.06)';
        ctx.fill();
      } else if (cnt === 1) {
        ctx.fillStyle = 'rgba(251, 54, 64, 0.55)';
        ctx.fill();
      } else {
        ctx.save();
        ctx.shadowColor = 'rgba(251, 54, 64, 0.85)';
        ctx.shadowBlur = 12;
        ctx.fillStyle = '#fb3640';
        ctx.fill();
        ctx.restore();
      }
    }
  }

  // 4. Auteur & Era Span 2-Column Footer Strip
  y += heatH + 26;
  const stripH = 104;
  const stripGap = 16;
  const stripColW = (contentW - stripGap) / 2;

  // Left: Top Director
  roundRectPath(ctx, padX, y, stripColW, stripH, 18);
  ctx.fillStyle = 'rgba(255,255,255,0.035)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.09)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.font = '800 18px Inter, system-ui, -apple-system, sans-serif';
  ctx.fillText('TOP DIRECTOR', padX + 22, y + 36);

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 26px Inter, system-ui, -apple-system, sans-serif';
  const dirLabel = auteurInfo.topDirectorCount > 0
    ? `${auteurInfo.topDirector} (${auteurInfo.topDirectorCount})`
    : auteurInfo.topDirector;
  ctx.fillText(truncateText(ctx, dirLabel, stripColW - 44), padX + 22, y + 76);

  // Right: Era Span
  const rx = padX + stripColW + stripGap;
  roundRectPath(ctx, rx, y, stripColW, stripH, 18);
  ctx.fillStyle = 'rgba(255,255,255,0.035)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.09)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.font = '800 18px Inter, system-ui, -apple-system, sans-serif';
  ctx.fillText('ERA SPAN', rx + 22, y + 36);

  ctx.fillStyle = '#f5c451';
  ctx.font = '800 26px Inter, system-ui, -apple-system, sans-serif';
  ctx.fillText(auteurInfo.eraLabel, rx + 22, y + 76);

  // Footer mark
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.font = '700 20px Inter, system-ui, -apple-system, sans-serif';
  const foot = 'cinefy.app';
  const fw = ctx.measureText(foot).width;
  ctx.fillText(foot, (W - fw) / 2, H - 42);

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  const dataUrl = canvas.toDataURL('image/png');
  return { blob, dataUrl };
}

// ---------- 2026 Wrapped Story Mode ----------

const WRAPPED_SLIDES = [
  { id: 'intro', label: 'Intro' },
  { id: 'totals', label: 'Totals' },
  { id: 'taste', label: 'Taste' },
  { id: 'swing', label: 'Swing' },
  { id: 'month', label: 'Busiest Month' },
  { id: 'director', label: 'Director' },
  { id: 'persona', label: 'Persona' }
];

function loadImgSafe(src) {
  return new Promise((resolve) => {
    if (!src) return resolve(null);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function filmPosterSrc(film) {
  return film?.poster || film?.Poster || film?.posterUrl || film?.poster_path || null;
}

function drawWrappedSlideChrome(ctx, W, H, slideIdx, totalSlides) {
  const padX = 72;
  // Header
  ctx.fillStyle = '#fb3640';
  ctx.font = '800 24px Inter, system-ui, -apple-system, sans-serif';
  ctx.fillText('CINEFY · 2026 WRAPPED', padX, 84);
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.font = '700 22px Inter, system-ui, -apple-system, sans-serif';
  const badge = `${String(slideIdx + 1).padStart(2, '0')} / ${String(totalSlides).padStart(2, '0')}`;
  const bw = ctx.measureText(badge).width;
  ctx.fillText(badge, W - padX - bw, 84);

  // Progress segments
  const segGap = 10;
  const segW = (W - padX * 2 - segGap * (totalSlides - 1)) / totalSlides;
  for (let i = 0; i < totalSlides; i++) {
    const sx = padX + i * (segW + segGap);
    roundRectPath(ctx, sx, 116, segW, 8, 4);
    ctx.fillStyle = i <= slideIdx ? '#fb3640' : 'rgba(255,255,255,0.12)';
    ctx.fill();
  }

  // Footer
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.font = '600 20px Inter, system-ui, -apple-system, sans-serif';
  ctx.fillText('Cinefy Rewind — your 2026 in film', padX, H - 56);
  const foot = `${slideIdx + 1} / ${totalSlides}`;
  const fw = ctx.measureText(foot).width;
  ctx.fillText(foot, W - padX - fw, H - 56);
  return padX;
}

async function exportWrappedSlidePng(stats, slideIdx) {
  const W = 1080;
  const H = 1920;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  const bgGrad = ctx.createLinearGradient(0, 0, W, H);
  bgGrad.addColorStop(0, '#0a0d14');
  bgGrad.addColorStop(0.55, '#10141f');
  bgGrad.addColorStop(1, '#080a0f');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  const rubyGlow = ctx.createRadialGradient(180, 220, 20, 180, 220, 520);
  rubyGlow.addColorStop(0, 'rgba(251, 54, 64, 0.20)');
  rubyGlow.addColorStop(1, 'rgba(251, 54, 64, 0)');
  ctx.fillStyle = rubyGlow;
  ctx.fillRect(0, 0, W, H);

  const goldGlow = ctx.createRadialGradient(900, 1450, 20, 900, 1450, 520);
  goldGlow.addColorStop(0, 'rgba(245, 196, 81, 0.14)');
  goldGlow.addColorStop(1, 'rgba(245, 196, 81, 0)');
  ctx.fillStyle = goldGlow;
  ctx.fillRect(0, 0, W, H);

  const padX = drawWrappedSlideChrome(ctx, W, H, slideIdx, WRAPPED_SLIDES.length);
  const contentW = W - padX * 2;
  let y = 210;

  const slideTitle = (t) => {
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.font = '800 22px Inter, system-ui, -apple-system, sans-serif';
    ctx.fillText(t.toUpperCase(), padX, y);
    y += 70;
  };
  const bigValue = (v, sub) => {
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 120px Inter, system-ui, -apple-system, sans-serif';
    ctx.fillText(v, padX, y);
    y += 130;
    if (sub) {
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.font = '600 26px Inter, system-ui, -apple-system, sans-serif';
      ctx.fillText(sub, padX, y);
      y += 50;
    }
    y += 30;
  };

  if (slideIdx === 0) {
    // Intro + top 4 posters 2x2
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 72px Inter, system-ui, -apple-system, sans-serif';
    ctx.fillText('Your 2026', padX, y);
    y += 90;
    ctx.fillStyle = '#fb3640';
    ctx.font = '900 72px Inter, system-ui, -apple-system, sans-serif';
    ctx.fillText('in Film', padX, y);
    y += 60;
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.font = '600 28px Inter, system-ui, -apple-system, sans-serif';
    ctx.fillText(`${stats.count} screenings · ${stats.hours.toFixed(0)} hours logged`, padX, y);
    y += 70;

    const posters = stats.topPosters.slice(0, 4);
    const gap = 24;
    const tileW = (contentW - gap) / 2;
    const tileH = 430;
    for (let i = 0; i < 4; i++) {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const tx = padX + col * (tileW + gap);
      const ty = y + row * (tileH + gap);
      const film = posters[i];
      roundRectPath(ctx, tx, ty, tileW, tileH, 18);
      ctx.fillStyle = 'rgba(255,255,255,0.04)';
      ctx.fill();
      ctx.save();
      ctx.clip();
      if (film) {
        const src = filmPosterSrc(film);
        const img = await loadImgSafe(src);
        if (img) {
          const ir = img.width / img.height;
          const tr = tileW / tileH;
          let dw = tileW, dh = tileH, dx = tx, dy = ty;
          if (ir > tr) { dw = tileH * ir; dx = tx - (dw - tileW) / 2; }
          else { dh = tileW / ir; dy = ty - (dh - tileH) / 2; }
          ctx.drawImage(img, dx, dy, dw, dh);
        } else {
          ctx.fillStyle = 'rgba(255,255,255,0.05)';
          ctx.fillRect(tx, ty, tileW, tileH);
        }
      }
      ctx.restore();
      // Title overlay
      const shade = ctx.createLinearGradient(0, ty + tileH - 120, 0, ty + tileH);
      shade.addColorStop(0, 'rgba(8,10,15,0)');
      shade.addColorStop(1, 'rgba(8,10,15,0.92)');
      ctx.fillStyle = shade;
      ctx.fillRect(tx, ty + tileH - 120, tileW, 120);
      if (film) {
        const title = film.name || film.title || film.Name || '';
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 24px Inter, system-ui, -apple-system, sans-serif';
        ctx.fillText(truncateText(ctx, title, tileW - 28), tx + 14, ty + tileH - 22);
      }
    }
  } else if (slideIdx === 1) {
    slideTitle('Total Screen Time');
    bigValue(`${stats.count}`, 'films watched in 2026');
    bigValue(`${stats.hours.toFixed(1)}h`, `≈ ${(stats.hours / 24).toFixed(1)} days of cinema`);
  } else if (slideIdx === 2) {
    slideTitle('Your Taste');
    bigValue(stats.topGenre, 'top genre of the year');
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.font = '600 28px Inter, system-ui, -apple-system, sans-serif';
    ctx.fillText(`Favorite era: ${stats.topDecade}`, padX, y);
  } else if (slideIdx === 3) {
    slideTitle('Biggest Rating Swing');
    if (stats.swing) {
      bigValue(stats.swing.label, stats.swing.kind === 'rewatch' ? 'rewatch delta' : 'high vs low');
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.font = '700 30px Inter, system-ui, -apple-system, sans-serif';
      ctx.fillText(truncateText(ctx, stats.swing.highTitle || stats.swing.title || '', contentW), padX, y);
      y += 50;
      if (stats.swing.lowTitle) {
        ctx.fillStyle = 'rgba(255,255,255,0.45)';
        ctx.font = '600 26px Inter, system-ui, -apple-system, sans-serif';
        ctx.fillText(truncateText(ctx, stats.swing.lowTitle, contentW), padX, y);
      }
    } else {
      bigValue('—', 'not enough ratings to compare');
    }
  } else if (slideIdx === 4) {
    slideTitle('Busiest Month');
    bigValue(stats.busiestMonthLabel, `${stats.busiestMonthCount} screenings`);
    // 12-month sparkline
    const maxC = Math.max(...stats.monthCounts, 1);
    const monthsShort = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    const barAreaW = contentW;
    const barAreaH = 320;
    const barGap = 14;
    const barW = (barAreaW - barGap * 11) / 12;
    stats.monthCounts.forEach((c, i) => {
      const bh = Math.max(8, (c / maxC) * barAreaH);
      const bx = padX + i * (barW + barGap);
      const by = y + barAreaH - bh;
      ctx.fillStyle = i === stats.monthCounts.indexOf(Math.max(...stats.monthCounts)) ? '#fb3640' : 'rgba(255,255,255,0.25)';
      roundRectPath(ctx, bx, by, barW, bh, 8);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.font = '600 18px Inter, system-ui, -apple-system, sans-serif';
      ctx.fillText(monthsShort[i], bx + 4, y + barAreaH + 30);
    });
  } else if (slideIdx === 5) {
    slideTitle('Director & Era');
    bigValue(stats.topDirector, `${stats.topDirectorCount} screenings directed`);
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.font = '600 28px Inter, system-ui, -apple-system, sans-serif';
    ctx.fillText(`Cinema span: ${stats.eraLabel}`, padX, y);
  } else {
    // Slide 7: persona + stats recap
    slideTitle('Taste Persona');
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 56px Inter, system-ui, -apple-system, sans-serif';
    const personaTitle = stats.persona?.title || 'Cinephile';
    ctx.fillText(truncateText(ctx, personaTitle, contentW), padX, y);
    y += 90;
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.font = '600 26px Inter, system-ui, -apple-system, sans-serif';
    const personaSub = stats.persona?.subtitle || '';
    const words = personaSub.split(' ');
    let line = '';
    words.forEach((w) => {
      const test = line ? `${line} ${w}` : w;
      if (ctx.measureText(test).width > contentW && line) {
        ctx.fillText(line, padX, y);
        y += 44;
        line = w;
      } else {
        line = test;
      }
    });
    if (line) { ctx.fillText(line, padX, y); y += 44; }
    y += 40;

    const recap = [
      `${stats.count} films`,
      `${stats.hours.toFixed(0)} hours`,
      stats.avgRating ? `★ ${stats.avgRating.toFixed(2)} avg` : null,
      `${stats.topGenre} · ${stats.topDecade}`
    ].filter(Boolean);
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = '700 30px Inter, system-ui, -apple-system, sans-serif';
    ctx.fillText(recap.join('   ·   '), padX, y);
    y += 60;
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.font = '600 22px Inter, system-ui, -apple-system, sans-serif';
    ctx.fillText('Export this slide as PNG from the story player.', padX, y);
  }

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  return blob;
}

function WrappedStoryOverlay({ stats, onClose, onExportSlide, isExporting }) {
  const [slideIdx, setSlideIdx] = useState(0);
  const total = WRAPPED_SLIDES.length;

  const go = (dir) => {
    setSlideIdx((i) => Math.min(total - 1, Math.max(0, i + dir)));
  };

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') { onClose(); return; }
      if (e.key === 'ArrowRight') go(1);
      if (e.key === 'ArrowLeft') go(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const slide = WRAPPED_SLIDES[slideIdx];

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed', inset: 0, zIndex: 1100,
        background: 'rgba(6, 7, 10, 0.82)',
        backdropFilter: 'blur(14px)', WebkitBackdropFilter: 'blur(14px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px'
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%', maxWidth: '520px', maxHeight: '92vh',
          background: 'rgba(14, 17, 24, 0.97)',
          border: '1px solid rgba(255,255,255,0.12)',
          borderRadius: '20px',
          display: 'flex', flexDirection: 'column',
          overflow: 'hidden',
          boxShadow: '0 30px 80px rgba(0,0,0,0.7)'
        }}
      >
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 20px 12px' }}>
          <div>
            <div style={{ fontSize: '11px', fontWeight: 800, letterSpacing: '0.08em', color: 'var(--accent-ruby)', textTransform: 'uppercase' }}>
              2026 Wrapped · Story
            </div>
            <div style={{ fontSize: '15px', fontWeight: 800, color: '#ffffff', marginTop: '2px' }}>
              {slide.label}
              <span style={{ color: 'var(--text-muted)', fontWeight: 600, fontSize: '12px', marginLeft: '8px' }}>
                {slideIdx + 1} / {total}
              </span>
            </div>
          </div>
          <button
            type="button" onClick={onClose} aria-label="Close story"
            style={{
              background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)',
              borderRadius: '8px', width: '34px', height: '34px',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: 'var(--text-secondary)', cursor: 'pointer'
            }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Progress segments */}
        <div style={{ display: 'flex', gap: '6px', padding: '0 20px 12px' }}>
          {WRAPPED_SLIDES.map((s, i) => (
            <div
              key={s.id}
              onClick={() => setSlideIdx(i)}
              style={{
                flex: 1, height: '5px', borderRadius: '3px', cursor: 'pointer',
                background: i <= slideIdx ? 'var(--accent-ruby)' : 'rgba(255,255,255,0.12)',
                transition: 'background 0.2s ease'
              }}
            />
          ))}
        </div>

        {/* Slide stage with tap zones */}
        <div style={{ position: 'relative', flex: 1, minHeight: '380px', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 8px' }}>
          {/* Left tap zone */}
          <button
            type="button" aria-label="Previous slide"
            onClick={() => go(-1)} disabled={slideIdx === 0}
            style={{
              position: 'absolute', left: 0, top: 0, bottom: 0, width: '22%',
              background: 'transparent', border: 'none', cursor: slideIdx === 0 ? 'default' : 'pointer'
            }}
          />
          {/* Right tap zone */}
          <button
            type="button" aria-label="Next slide"
            onClick={() => go(1)} disabled={slideIdx === total - 1}
            style={{
              position: 'absolute', right: 0, top: 0, bottom: 0, width: '22%',
              background: 'transparent', border: 'none', cursor: slideIdx === total - 1 ? 'default' : 'pointer'
            }}
          />

          <WrappedSlideContent stats={stats} slideIdx={slideIdx} />

          {/* Edge arrows */}
          <button
            type="button" onClick={() => go(-1)} disabled={slideIdx === 0}
            style={{
              position: 'absolute', left: '6px', top: '50%', transform: 'translateY(-50%)',
              width: '38px', height: '38px', borderRadius: '50%',
              background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.14)',
              color: '#ffffff', display: 'flex', alignItems: 'center', justifyContent: 'center',
              cursor: slideIdx === 0 ? 'default' : 'pointer', opacity: slideIdx === 0 ? 0.3 : 1
            }}
          >
            <ChevronLeft size={18} />
          </button>
          <button
            type="button" onClick={() => go(1)} disabled={slideIdx === total - 1}
            style={{
              position: 'absolute', right: '6px', top: '50%', transform: 'translateY(-50%)',
              width: '38px', height: '38px', borderRadius: '50%',
              background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.14)',
              color: '#ffffff', display: 'flex', alignItems: 'center', justifyContent: 'center',
              cursor: slideIdx === total - 1 ? 'default' : 'pointer', opacity: slideIdx === total - 1 ? 0.3 : 1
            }}
          >
            <ChevronRight size={18} />
          </button>
        </div>

        {/* Footer actions */}
        <div style={{ display: 'flex', gap: '10px', padding: '14px 20px 18px', borderTop: '1px solid rgba(255,255,255,0.08)' }}>
          <button
            type="button" className="btn-secondary"
            onClick={() => onExportSlide(slideIdx)}
            disabled={isExporting}
            style={{ flex: 1, height: '42px', fontSize: '13px', gap: '6px', justifyContent: 'center' }}
          >
            <Download size={15} />
            <span>{isExporting ? 'Exporting...' : `Save Slide ${slideIdx + 1} PNG`}</span>
          </button>
          {slideIdx === total - 1 && (
            <button
              type="button" className="btn-primary"
              onClick={onExportSlide}
              disabled={isExporting}
              style={{ flex: 1, height: '42px', fontSize: '13px', gap: '6px', justifyContent: 'center' }}
            >
              <Share2 size={15} />
              <span>Share Card PNG</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function WrappedSlideContent({ stats, slideIdx }) {
  const s = stats;
  const container = { width: '100%', maxWidth: '440px', display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: '12px', padding: '8px 4px' };

  if (slideIdx === 0) {
    return (
      <div style={container}>
        <div style={{ fontSize: '12px', fontWeight: 800, letterSpacing: '0.1em', color: 'var(--accent-ruby)', textTransform: 'uppercase' }}>2026 Wrapped</div>
        <div style={{ fontSize: '34px', fontWeight: 900, color: '#ffffff', lineHeight: 1.1 }}>Your year<br />in film</div>
        <div style={{ fontSize: '14px', color: 'var(--text-secondary)' }}>{s.count} screenings · {s.hours.toFixed(0)} hours logged</div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', width: '100%', marginTop: '8px' }}>
          {s.topPosters.slice(0, 4).map((film, i) => {
            const title = film.name || film.title || film.Name || '';
            const poster = film.poster || film.Poster || film.posterUrl || null;
            return (
              <div key={i} style={{ position: 'relative', aspectRatio: '2/3', borderRadius: '10px', overflow: 'hidden', background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}>
                {poster && <img src={poster} alt={title} style={{ width: '100%', height: '100%', objectFit: 'cover' }} loading="lazy" crossOrigin="anonymous" />}
                <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: '18px 10px 8px', background: 'linear-gradient(to top, rgba(8,10,15,0.9), transparent)', fontSize: '11px', fontWeight: 700, color: '#fff', textAlign: 'left', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (slideIdx === 1) {
    return (
      <div style={container}>
        <div style={{ fontSize: '12px', fontWeight: 800, letterSpacing: '0.1em', color: 'var(--accent-gold)', textTransform: 'uppercase' }}>Total Screen Time</div>
        <div style={{ fontSize: '76px', fontWeight: 900, color: '#ffffff', lineHeight: 1 }}>{s.count}</div>
        <div style={{ fontSize: '15px', color: 'var(--text-secondary)' }}>films watched in 2026</div>
        <div style={{ fontSize: '44px', fontWeight: 900, color: 'var(--accent-ruby)', marginTop: '14px' }}>{s.hours.toFixed(1)}h</div>
        <div style={{ fontSize: '14px', color: 'var(--text-secondary)' }}>≈ {(s.hours / 24).toFixed(1)} days of cinema</div>
      </div>
    );
  }

  if (slideIdx === 2) {
    return (
      <div style={container}>
        <div style={{ fontSize: '12px', fontWeight: 800, letterSpacing: '0.1em', color: 'var(--accent-cyan, #38bdf8)', textTransform: 'uppercase' }}>Your Taste</div>
        <div style={{ fontSize: '52px', fontWeight: 900, color: '#ffffff' }}>{s.topGenre}</div>
        <div style={{ fontSize: '15px', color: 'var(--text-secondary)' }}>top genre of the year</div>
        <div style={{ marginTop: '16px', padding: '10px 18px', borderRadius: '999px', background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', fontSize: '14px', color: 'var(--text-secondary)' }}>
          Favorite era: <b style={{ color: '#fff' }}>{s.topDecade}</b>
        </div>
      </div>
    );
  }

  if (slideIdx === 3) {
    return (
      <div style={container}>
        <div style={{ fontSize: '12px', fontWeight: 800, letterSpacing: '0.1em', color: 'var(--accent-gold)', textTransform: 'uppercase' }}>Biggest Rating Swing</div>
        {s.swing ? (
          <>
            <div style={{ fontSize: '46px', fontWeight: 900, color: '#ffffff' }}>{s.swing.label}</div>
            <div style={{ fontSize: '14px', color: 'var(--text-secondary)' }}>{s.swing.kind === 'rewatch' ? 'rewatch delta' : 'highest vs lowest rated'}</div>
            {s.swing.highTitle && (
              <div style={{ marginTop: '14px', fontSize: '14px', color: 'var(--text-secondary)' }}>
                <div style={{ color: '#fff', fontWeight: 700 }}>{s.swing.highTitle}</div>
                {s.swing.lowTitle && <div style={{ marginTop: '4px', opacity: 0.7 }}>{s.swing.lowTitle}</div>}
              </div>
            )}
          </>
        ) : (
          <div style={{ fontSize: '18px', color: 'var(--text-secondary)' }}>Not enough ratings to compare.</div>
        )}
      </div>
    );
  }

  if (slideIdx === 4) {
    const maxC = Math.max(...s.monthCounts, 1);
    const busiestIdx = s.monthCounts.indexOf(Math.max(...s.monthCounts));
    const monthsShort = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    return (
      <div style={{ ...container, maxWidth: '480px' }}>
        <div style={{ fontSize: '12px', fontWeight: 800, letterSpacing: '0.1em', color: 'var(--accent-ruby)', textTransform: 'uppercase' }}>Busiest Month</div>
        <div style={{ fontSize: '40px', fontWeight: 900, color: '#ffffff' }}>{s.busiestMonthLabel}</div>
        <div style={{ fontSize: '14px', color: 'var(--text-secondary)' }}>{s.busiestMonthCount} screenings</div>
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: '6px', width: '100%', height: '120px', marginTop: '18px' }}>
          {s.monthCounts.map((c, i) => (
            <div key={i} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px', height: '100%', justifyContent: 'flex-end' }}>
              <div style={{ width: '100%', height: `${Math.max(6, (c / maxC) * 88)}px`, borderRadius: '4px', background: i === busiestIdx ? 'var(--accent-ruby)' : 'rgba(255,255,255,0.22)' }} />
              <span style={{ fontSize: '9px', color: 'var(--text-muted)' }}>{monthsShort[i]}</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (slideIdx === 5) {
    return (
      <div style={container}>
        <div style={{ fontSize: '12px', fontWeight: 800, letterSpacing: '0.1em', color: '#38bdf8', textTransform: 'uppercase' }}>Director & Era</div>
        <div style={{ fontSize: '34px', fontWeight: 900, color: '#ffffff', lineHeight: 1.15 }}>{s.topDirector}</div>
        <div style={{ fontSize: '14px', color: 'var(--text-secondary)' }}>{s.topDirectorCount} screenings directed</div>
        <div style={{ marginTop: '16px', padding: '10px 18px', borderRadius: '999px', background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', fontSize: '14px', color: 'var(--text-secondary)' }}>
          Cinema span: <b style={{ color: '#fff' }}>{s.eraLabel}</b>
        </div>
      </div>
    );
  }

  // Slide 7: persona + recap
  return (
    <div style={container}>
      <div style={{ fontSize: '12px', fontWeight: 800, letterSpacing: '0.1em', color: 'var(--accent-gold)', textTransform: 'uppercase' }}>Taste Persona</div>
      <div style={{ fontSize: '34px', fontWeight: 900, color: '#ffffff', lineHeight: 1.15 }}>{s.persona?.title || 'Cinephile'}</div>
      <div style={{ fontSize: '14px', color: 'var(--text-secondary)', maxWidth: '340px' }}>{s.persona?.subtitle}</div>
      <div style={{ marginTop: '18px', display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '8px' }}>
        {[`${s.count} films`, `${s.hours.toFixed(0)} hours`, s.avgRating ? `★ ${s.avgRating.toFixed(2)} avg` : null, `${s.topGenre} · ${s.topDecade}`].filter(Boolean).map((chip, i) => (
          <span key={i} style={{ padding: '6px 12px', borderRadius: '999px', background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', fontSize: '12.5px', color: 'var(--text-secondary)' }}>{chip}</span>
        ))}
      </div>
      <div style={{ marginTop: '10px', fontSize: '12px', color: 'var(--text-muted)' }}>Use “Save Slide 7 PNG” or the Share Recap card below.</div>
    </div>
  );
}

export default function RewindView({ diary = [], onSelectMovie }) {
  // Extract all unique months and sort descending
  const months = useMemo(() => {
    const set = new Set();
    diary.forEach(f => {
      const my = getMonthYear(f);
      if (my) set.add(my);
    });
    return Array.from(set).sort().reverse();
  }, [diary]);

  const [selectedMonth, setSelectedMonth] = useState(() => months[0] || '2026-08');
  const [timeframe, setTimeframe] = useState('month'); // 'month' | '30d' | 'all'
  const [modalPeriod, setModalPeriod] = useState('month'); // 'month' | '2026'
  const [aspectRatio, setAspectRatio] = useState('story'); // 'story' | 'bento'
  const [previewCard, setPreviewCard] = useState({ blob: null, dataUrl: '' });
  const [isExporting, setIsExporting] = useState(false);
  const [exportFeedback, setExportFeedback] = useState('');
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);

  const [isWrappedStoryOpen, setIsWrappedStoryOpen] = useState(false);
  const [wrappedSlideExporting, setWrappedSlideExporting] = useState(false);

  // Synchronize selectedMonth if months array changes
  const activeMonth = months.includes(selectedMonth) ? selectedMonth : (months[0] || '2026-08');
  const currentIndex = months.indexOf(activeMonth);

  const handlePrevMonth = () => {
    if (currentIndex < months.length - 1) {
      setSelectedMonth(months[currentIndex + 1]);
    }
  };

  const handleNextMonth = () => {
    if (currentIndex > 0) {
      setSelectedMonth(months[currentIndex - 1]);
    }
  };

  // Filter films for the chosen month
  const monthFilms = useMemo(() => {
    return diary.filter(f => getMonthYear(f) === activeMonth);
  }, [diary, activeMonth]);

  const scopedFilms = useMemo(() => {
    if (timeframe === 'all') return diary;
    if (timeframe === '30d') {
      const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
      return diary.filter(f => {
        const d = f.date || f.Watched_Date || f.Date;
        const ts = d ? new Date(d).getTime() : NaN;
        return !isNaN(ts) && ts >= cutoff;
      });
    }
    return monthFilms;
  }, [diary, monthFilms, timeframe]);

  const timeframeLabel = useMemo(() => {
    if (timeframe === 'all') return 'All Time';
    if (timeframe === '30d') return 'Last 30 Days';
    return formatMonthLabel(activeMonth);
  }, [timeframe, activeMonth]);

  const persona = useMemo(() => calculateCinematicPersona(monthFilms), [monthFilms]);

  // Stats
  const totalFilms = monthFilms.length;
  const totalMins = monthFilms.reduce((acc, f) => acc + (f.runtime || f.Runtime || 110), 0);
  const totalHours = totalMins / 60;
  const ratings = monthFilms.map(f => normalizeRating(f.rating ?? f.Rating)).filter(r => r !== null);
  const meanRating = ratings.length > 0 ? ratings.reduce((a, b) => a + b, 0) / ratings.length : null;

  // Peak Day
  const dayCounts = {};
  monthFilms.forEach(f => {
    const day = f.dayOfWeek || f.Day_of_Week;
    if (day && day !== 'N/A') {
      dayCounts[day] = (dayCounts[day] || 0) + 1;
    }
  });
  const peakDayEntry = Object.entries(dayCounts).sort((a, b) => b[1] - a[1])[0];
  const peakDay = peakDayEntry ? `${peakDayEntry[0]} (${peakDayEntry[1]} films)` : 'Saturday';

  // Top Director
  const dirCounts = {};
  monthFilms.forEach(f => {
    const dir = f.director || f.Director;
    if (dir && dir !== 'Unknown Director' && dir !== 'Auteur' && dir !== 'Unknown') {
      const dirs = dir.split(',').map(d => d.trim());
      dirs.forEach(d => {
        if (d && d !== 'Auteur') dirCounts[d] = (dirCounts[d] || 0) + 1;
      });
    }
  });
  const topDirector = Object.keys(dirCounts).sort((a, b) => dirCounts[b] - dirCounts[a])[0] || 'Various Auteurs';

  // Top Genres
  const genreCounts = {};
  monthFilms.forEach(f => {
    const genre = f.genre || f.Genre;
    if (genre) {
      const gList = genre.split(',').map(g => g.trim()).filter(g => g && g !== 'Cinema');
      gList.forEach(g => { genreCounts[g] = (genreCounts[g] || 0) + 1; });
    }
  });
  const topGenres = Object.keys(genreCounts).sort((a, b) => genreCounts[b] - genreCounts[a]);

  // All month films sorted by rating descending (unique films)
  const sortedMonthFilms = useMemo(() => {
    const sorted = [...monthFilms].sort((a, b) => {
      const rA = normalizeRating(a.rating ?? a.Rating) ?? 0;
      const rB = normalizeRating(b.rating ?? b.Rating) ?? 0;
      return rB - rA;
    });

    const seen = new Set();
    const unique = [];
    for (const film of sorted) {
      const title = (film.name || film.title || film.Name || '').toLowerCase().trim();
      const year = film.year || film.Year || '';
      const key = `${title}_${year}`;
      if (!seen.has(key) && !seen.has(title)) {
        seen.add(key);
        seen.add(title);
        unique.push(film);
      }
    }
    return unique;
  }, [monthFilms]);

  const leadPoster = sortedMonthFilms[0]?.poster || sortedMonthFilms[0]?.Poster || null;

  const scopedStats = useMemo(() => {
    const count = scopedFilms.length;
    const mins = scopedFilms.reduce((acc, f) => acc + (f.runtime || f.Runtime || 110), 0);
    const hrs = mins / 60;
    const rList = scopedFilms.map(f => normalizeRating(f.rating ?? f.Rating)).filter(r => r !== null);
    const avg = rList.length > 0 ? rList.reduce((a, b) => a + b, 0) / rList.length : null;
    const top = [...scopedFilms].sort((a, b) => (normalizeRating(b.rating ?? b.Rating) ?? 0) - (normalizeRating(a.rating ?? a.Rating) ?? 0)).slice(0, 4);
    return { count, hrs, avg, top };
  }, [scopedFilms]);

  const modalFilms = useMemo(() => {
    if (modalPeriod === '2026') {
      return diary.filter(f => {
        const my = getMonthYear(f);
        return my && my.startsWith('2026-');
      });
    }
    return scopedFilms;
  }, [diary, modalPeriod, scopedFilms]);

  const modalStats = useMemo(() => {
    const count = modalFilms.length;
    const mins = modalFilms.reduce((acc, f) => acc + (f.runtime || f.Runtime || 110), 0);
    const hrs = mins / 60;
    const rList = modalFilms.map(f => normalizeRating(f.rating ?? f.Rating)).filter(r => r !== null);
    const avg = rList.length > 0 ? rList.reduce((a, b) => a + b, 0) / rList.length : null;
    const top = [...modalFilms].sort((a, b) => (normalizeRating(b.rating ?? b.Rating) ?? 0) - (normalizeRating(a.rating ?? a.Rating) ?? 0)).slice(0, 4);
    return { count, hrs, avg, top };
  }, [modalFilms]);

  const modalTimeframeLabel = modalPeriod === '2026' ? '2026 Wrapped' : timeframeLabel;

  // Aggregated stats for the 2026 Wrapped story mode (only computed for the 2026 period)
  const wrappedStats = useMemo(() => {
    if (modalPeriod !== '2026') return null;
    const films = modalFilms;

    const mins = films.reduce((acc, f) => acc + (f.runtime || f.Runtime || 110), 0);
    const hours = mins / 60;

    const genreCounts = {};
    const decadeCounts = {};
    const dirCounts = {};
    const monthCounts = Array(12).fill(0);
    const yearCounts = {};
    const years = [];
    let ratingSum = 0;
    let ratingN = 0;

    films.forEach((f) => {
      const g = f.genre || f.Genre || '';
      g.split(',').map(s => s.trim()).filter(s => s && s !== 'Cinema').forEach(gn => {
        genreCounts[gn] = (genreCounts[gn] || 0) + 1;
      });
      const y = getFilmYear(f);
      if (y) {
        years.push(y);
        const dec = `${Math.floor(y / 10) * 10}s`;
        decadeCounts[dec] = (decadeCounts[dec] || 0) + 1;
      }
      const dir = f.director || f.Director;
      if (dir && dir !== 'Unknown Director' && dir !== 'Auteur' && dir !== 'Unknown') {
        dir.split(',').map(d => d.trim()).filter(d => d && d !== 'Auteur').forEach(d => {
          dirCounts[d] = (dirCounts[d] || 0) + 1;
        });
      }
      const my = getMonthYear(f);
      if (my && my.startsWith('2026-')) {
        const mIdx = parseInt(my.slice(5, 7), 10) - 1;
        if (mIdx >= 0 && mIdx < 12) monthCounts[mIdx] += 1;
      }
      const ds = getFilmDateStr(f);
      if (ds && ds.startsWith('2026-')) {
        const yy = ds.slice(0, 4);
        yearCounts[yy] = (yearCounts[yy] || 0) + 1;
      }
      const r = normalizeRating(f.rating ?? f.Rating);
      if (r !== null) { ratingSum += r; ratingN += 1; }
    });

    const topGenre = Object.keys(genreCounts).sort((a, b) => genreCounts[b] - genreCounts[a])[0] || 'Cinema';
    const topDecade = Object.keys(decadeCounts).sort((a, b) => decadeCounts[b] - decadeCounts[a])[0] || 'N/A';
    const topDirectorEntry = Object.entries(dirCounts).sort((a, b) => b[1] - a[1])[0];
    const topDirector = topDirectorEntry?.[0] || 'Various Auteurs';
    const busiestIdx = monthCounts.indexOf(Math.max(...monthCounts));
    const busiestMonthLabel = busiestIdx >= 0 && Math.max(...monthCounts) > 0
      ? new Date(2026, busiestIdx, 1).toLocaleDateString('en-US', { month: 'long' })
      : 'N/A';
    const busiestMonthCount = busiestIdx >= 0 ? monthCounts[busiestIdx] : 0;
    const oldestYear = years.length ? Math.min(...years) : null;
    const newestYear = years.length ? Math.max(...years) : null;
    const avgRating = ratingN > 0 ? ratingSum / ratingN : null;

    // Rating swing: rewatch delta if a rewatched film exists, else highest vs lowest rated
    const byTitle = {};
    let swing = null;
    films.forEach((f) => {
      const title = (f.name || f.title || f.Name || '').toLowerCase().trim();
      const year = getFilmYear(f) || '';
      const key = `${title}_${year}`;
      const r = normalizeRating(f.rating ?? f.Rating);
      const isRewatch = f.rewatch === true || f.Rewatch === 'Yes' || f.rewatch === 'Yes';
      if (!byTitle[key]) byTitle[key] = { first: null, rewatch: null };
      if (isRewatch && r !== null) byTitle[key].rewatch = r;
      else if (r !== null && byTitle[key].first === null) byTitle[key].first = r;
    });
    let bestDelta = null;
    Object.entries(byTitle).forEach(([key, pair]) => {
      if (pair.first !== null && pair.rewatch !== null) {
        const delta = pair.rewatch - pair.first;
        if (!bestDelta || Math.abs(delta) > Math.abs(bestDelta.delta)) {
          bestDelta = { delta, title: key.split('_')[0] };
        }
      }
    });
    if (bestDelta) {
      swing = {
        kind: 'rewatch',
        title: bestDelta.title,
        delta: bestDelta.delta,
        label: `${bestDelta.delta >= 0 ? '+' : ''}${bestDelta.delta.toFixed(1)}★ on rewatch`
      };
    } else {
      const rated = films
        .map(f => ({ f, r: normalizeRating(f.rating ?? f.Rating) }))
        .filter(x => x.r !== null)
        .sort((a, b) => b.r - a.r);
      if (rated.length >= 2) {
        const hi = rated[0];
        const lo = rated[rated.length - 1];
        swing = {
          kind: 'spread',
          title: `${(hi.f.name || hi.f.title || hi.f.Name || 'Top').split(' ')[0]} vs ${(lo.f.name || lo.f.title || lo.f.Name || 'Lowest').split(' ')[0]}`,
          delta: hi.r - lo.r,
          label: `★ ${hi.r.toFixed(1)} → ★ ${lo.r.toFixed(1)}`,
          highTitle: hi.f.name || hi.f.title || hi.f.Name,
          lowTitle: lo.f.name || lo.f.title || lo.f.Name
        };
      }
    }

    const persona = deriveTastePersona(films, avgRating, {
      eraSpan: oldestYear && newestYear ? newestYear - oldestYear : 0,
      eraLabel: oldestYear && newestYear ? `${oldestYear} – ${newestYear}` : 'N/A',
      distinctDirectors: Object.keys(dirCounts).length,
      topDirector
    });

    // Unique top-4 posters by rating then recency
    const seen = new Set();
    const topPosters = [...films]
      .sort((a, b) => (normalizeRating(b.rating ?? b.Rating) ?? 0) - (normalizeRating(a.rating ?? a.Rating) ?? 0))
      .filter(f => {
        const title = (f.name || f.title || f.Name || '').toLowerCase().trim();
        const key = `${title}_${getFilmYear(f) || ''}`;
        if (seen.has(key) || seen.has(title)) return false;
        seen.add(key); seen.add(title);
        return true;
      })
      .slice(0, 4);

    return {
      films,
      count: films.length,
      hours,
      avgRating,
      topGenre,
      topDecade,
      topDirector,
      topDirectorCount: topDirectorEntry?.[1] || 0,
      busiestMonthLabel,
      busiestMonthCount,
      monthCounts,
      oldestYear,
      newestYear,
      eraLabel: oldestYear && newestYear ? `${oldestYear} – ${newestYear}` : 'N/A',
      swing,
      persona,
      topPosters
    };
  }, [modalPeriod, modalFilms]);

  const buildCard = () => {
    const isWrapped2026 = modalPeriod === '2026';
    if (aspectRatio === 'story') {
      return generateRewindStoryCard({
        timeframeLabel: modalTimeframeLabel,
        monthYear: activeMonth,
        isWrapped2026,
        totalFilms: modalStats.count,
        totalHours: modalStats.hrs,
        avgRating: modalStats.avg,
        topFilms: modalStats.top,
        films: modalFilms
      });
    }
    return generateStoryCard({
      timeframeLabel: modalTimeframeLabel,
      monthYear: activeMonth,
      aspectRatio,
      totalFilms: modalStats.count,
      totalHours: modalStats.hrs,
      avgRating: modalStats.avg,
      topFilms: modalStats.top,
      films: modalFilms
    });
  };

  useEffect(() => {
    if (!isShareModalOpen) return undefined;
    let active = true;
    if (modalFilms.length === 0) {
      setPreviewCard({ blob: null, dataUrl: '' });
      return undefined;
    }
    setPreviewCard({ blob: null, dataUrl: '' });
    buildCard().then(res => {
      if (active && res) setPreviewCard(res);
    }).catch(() => {});
    return () => { active = false; };
  }, [isShareModalOpen, modalFilms, modalStats, modalTimeframeLabel, modalPeriod, activeMonth, aspectRatio]);

  useEffect(() => {
    if (!isShareModalOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setIsShareModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isShareModalOpen]);

  const triggerFeedback = (msg) => {
    setExportFeedback(msg);
    setTimeout(() => setExportFeedback(''), 2200);
  };

  const handleDownloadPng = async () => {
    setIsExporting(true);
    try {
      const card = previewCard.blob ? previewCard : await buildCard();
      const url = URL.createObjectURL(card.blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `cinefy_${modalPeriod === '2026' ? '2026_wrapped' : timeframe}_${aspectRatio}.png`;
      link.click();
      URL.revokeObjectURL(url);
      confetti({ particleCount: 40, spread: 55, origin: { y: 0.6 } });
      triggerFeedback('Downloaded!');
    } catch (err) {
      console.error(err);
    } finally {
      setIsExporting(false);
    }
  };

  const handleShareStory = async () => {
    setIsExporting(true);
    try {
      const card = previewCard.blob ? previewCard : await buildCard();

      const file = new File([card.blob], `cinefy_${modalPeriod === '2026' ? '2026_wrapped' : timeframe}_${aspectRatio}.png`, { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: `Cinefy Rewind - ${modalTimeframeLabel}`
        });
        triggerFeedback('Shared!');
      } else if (navigator.clipboard && window.ClipboardItem) {
        await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': card.blob })]);
        triggerFeedback('Copied!');
      } else {
        await handleDownloadPng();
        return;
      }

      confetti({ particleCount: 50, spread: 60, origin: { y: 0.6 } });
    } catch (err) {
      console.error(err);
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportWrappedSlide = async (slideIdx) => {
    if (!wrappedStats) return;
    // Final slide exports the full share card; earlier slides export their own PNG
    if (slideIdx === undefined || slideIdx === WRAPPED_SLIDES.length - 1) {
      await handleDownloadPng();
      return;
    }
    setWrappedSlideExporting(true);
    try {
      const blob = await exportWrappedSlidePng(wrappedStats, slideIdx);
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `cinefy_2026_wrapped_slide_${slideIdx + 1}.png`;
      link.click();
      URL.revokeObjectURL(url);
      confetti({ particleCount: 40, spread: 55, origin: { y: 0.6 } });
      triggerFeedback('Downloaded!');
    } catch (err) {
      console.error(err);
    } finally {
      setWrappedSlideExporting(false);
    }
  };

  return (
    <div>
      {/* 1. Header with Month Stepper Navigator & Share Button */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '28px', flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <h1 style={{ fontSize: '26px', fontWeight: '900', letterSpacing: '-0.02em' }}>Monthly Rewind</h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '14px', marginTop: '3px' }}>
            Viewing recap for <b style={{ color: '#ffffff' }}>{formatMonthLabel(activeMonth)}</b>.
          </p>
        </div>

        {/* Month Stepper Navigator & Share Button */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <button
              className="btn-secondary"
              style={{ width: '44px', height: '44px', padding: 0, justifyContent: 'center' }}
              onClick={handlePrevMonth}
              disabled={currentIndex >= months.length - 1}
              title="Previous Month"
            >
              <ChevronLeft size={18} />
            </button>

            <div style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '10px',
              background: 'var(--bg-card)',
              border: '1px solid var(--border-subtle)',
              borderRadius: 'var(--radius-sm)',
              padding: '0 14px',
              height: '44px'
            }}>
              <Calendar size={16} style={{ color: 'var(--accent-ruby)', flexShrink: 0 }} />
              <select
                value={activeMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  outline: 'none',
                  color: 'var(--text-primary)',
                  fontSize: '13.5px',
                  fontWeight: '800',
                  cursor: 'pointer',
                  padding: '4px 0',
                  margin: 0
                }}
              >
                {months.map(m => {
                  const count = diary.filter(f => getMonthYear(f) === m).length;
                  return (
                    <option key={m} value={m} style={{ background: '#141a24', color: '#ffffff' }}>
                      {formatMonthLabel(m)} ({count} {count === 1 ? 'film' : 'films'})
                    </option>
                  );
                })}
              </select>
            </div>

            <button
              className="btn-secondary"
              style={{ width: '44px', height: '44px', padding: 0, justifyContent: 'center' }}
              onClick={handleNextMonth}
              disabled={currentIndex <= 0}
              title="Next Month"
            >
              <ChevronRight size={18} />
            </button>
          </div>

          <div style={{ display: 'inline-flex', background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-sm)', padding: '3px', gap: '2px' }}>
            {[
              { id: 'month', label: 'This Month' },
              { id: '30d', label: 'Last 30 Days' },
              { id: 'all', label: 'All Time' }
            ].map(opt => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTimeframe(opt.id)}
                style={{
                  background: timeframe === opt.id ? 'var(--accent-ruby)' : 'transparent',
                  color: timeframe === opt.id ? '#ffffff' : 'var(--text-secondary)',
                  border: 'none',
                  borderRadius: '6px',
                  padding: '6px 10px',
                  fontSize: '12px',
                  fontWeight: '700',
                  cursor: 'pointer'
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="btn-primary"
            style={{ height: '44px', padding: '0 18px', fontSize: '13.5px', gap: '6px' }}
            onClick={() => setIsShareModalOpen(true)}
            disabled={scopedFilms.length === 0}
          >
            <Share2 size={15} />
            <span>Share Recap</span>
          </button>
        </div>
      </div>

      {isShareModalOpen && (
        <div
          onClick={() => setIsShareModalOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1000,
            background: 'rgba(6, 7, 10, 0.78)',
            backdropFilter: 'blur(14px)',
            WebkitBackdropFilter: 'blur(14px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px'
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '460px',
              background: 'rgba(18, 20, 26, 0.96)',
              border: '1px solid rgba(255,255,255,0.12)',
              borderRadius: '18px',
              padding: '20px',
              boxShadow: '0 24px 64px rgba(0,0,0,0.65)',
              display: 'flex',
              flexDirection: 'column',
              gap: '16px'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: '15px', fontWeight: '800', color: '#ffffff' }}>
                Share {modalTimeframeLabel} Recap
              </span>
              <button
                type="button"
                onClick={() => setIsShareModalOpen(false)}
                aria-label="Close share modal"
                style={{
                  background: 'rgba(255,255,255,0.06)',
                  border: '1px solid rgba(255,255,255,0.1)',
                  borderRadius: '8px',
                  width: '32px',
                  height: '32px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--text-secondary)',
                  cursor: 'pointer'
                }}
              >
                <X size={16} />
              </button>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <div style={{ display: 'inline-flex', background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-sm)', padding: '3px', gap: '2px' }}>
                {[
                  { id: 'month', label: 'This Month' },
                  { id: '2026', label: '2026 Wrapped' }
                ].map(p => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setModalPeriod(p.id)}
                    style={{
                      background: modalPeriod === p.id ? 'var(--accent-ruby)' : 'transparent',
                      color: modalPeriod === p.id ? '#ffffff' : 'var(--text-secondary)',
                      border: 'none',
                      borderRadius: '6px',
                      padding: '6px 12px',
                      fontSize: '12px',
                      fontWeight: '700',
                      cursor: 'pointer'
                    }}
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              <div style={{ display: 'inline-flex', background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-sm)', padding: '3px', gap: '2px' }}>
                {[
                  { id: 'story', label: '9:16 Story' },
                  { id: 'bento', label: '4:5 Bento' }
                ].map(fmt => (
                  <button
                    key={fmt.id}
                    type="button"
                    onClick={() => setAspectRatio(fmt.id)}
                    style={{
                      background: aspectRatio === fmt.id ? 'rgba(255,255,255,0.12)' : 'transparent',
                      color: aspectRatio === fmt.id ? '#ffffff' : 'var(--text-secondary)',
                      border: 'none',
                      borderRadius: '6px',
                      padding: '6px 12px',
                      fontSize: '12px',
                      fontWeight: '700',
                      cursor: 'pointer'
                    }}
                  >
                    {fmt.label}
                  </button>
                ))}
              </div>
            </div>

            {modalPeriod === '2026' && wrappedStats && (
              <button
                type="button"
                onClick={() => setIsWrappedStoryOpen(true)}
                style={{
                  width: '100%',
                  height: '46px',
                  borderRadius: '12px',
                  border: '1px solid rgba(251, 54, 64, 0.55)',
                  background: 'linear-gradient(135deg, rgba(251,54,64,0.22), rgba(245,196,81,0.14))',
                  color: '#ffffff',
                  fontSize: '14px',
                  fontWeight: 800,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  letterSpacing: '0.02em'
                }}
              >
                <Sparkles size={16} style={{ color: 'var(--accent-gold)' }} />
                <span>▶ Play 2026 Wrapped</span>
              </button>
            )}

            <div style={{
              minHeight: '320px',
              maxHeight: '420px',
              borderRadius: '12px',
              background: 'rgba(255,255,255,0.02)',
              border: '1px solid var(--border-subtle)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '12px'
            }}>
              {previewCard.dataUrl ? (
                <img
                  src={previewCard.dataUrl}
                  alt={`Cinefy ${timeframeLabel} ${aspectRatio} preview`}
                  style={{
                    maxHeight: '396px',
                    maxWidth: '100%',
                    width: 'auto',
                    borderRadius: '10px',
                    boxShadow: '0 16px 40px rgba(0, 0, 0, 0.55)',
                    border: '1px solid rgba(255,255,255,0.1)'
                  }}
                />
              ) : (
                <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
                  Generating preview...
                </span>
              )}
            </div>

            <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="btn-secondary"
                style={{ flex: 1, height: '42px', padding: '0 16px', fontSize: '13px', gap: '6px' }}
                onClick={handleDownloadPng}
                disabled={isExporting || scopedFilms.length === 0}
              >
                {exportFeedback === 'Downloaded!' ? <Check size={15} /> : <Download size={15} />}
                <span>{exportFeedback === 'Downloaded!' ? 'Downloaded!' : 'Download PNG'}</span>
              </button>

              <button
                type="button"
                className="btn-primary"
                style={{ flex: 1, height: '42px', padding: '0 18px', fontSize: '13.5px', gap: '6px' }}
                onClick={handleShareStory}
                disabled={isExporting || scopedFilms.length === 0}
              >
                {exportFeedback && exportFeedback !== 'Downloaded!' ? <Check size={15} /> : <Share2 size={15} />}
                <span>{isExporting ? 'Generating...' : (exportFeedback && exportFeedback !== 'Downloaded!' ? exportFeedback : 'Share')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {isWrappedStoryOpen && wrappedStats && (
        <WrappedStoryOverlay
          stats={wrappedStats}
          onClose={() => setIsWrappedStoryOpen(false)}
          onExportSlide={handleExportWrappedSlide}
          isExporting={wrappedSlideExporting || isExporting}
        />
      )}

      {monthFilms.length === 0 ? (
        <div className="empty-state-card" style={{ padding: '56px 20px' }}>
          <Film size={36} color="var(--text-muted)" style={{ marginBottom: '10px' }} />
          <h3 style={{ fontSize: '18px', fontWeight: '800', color: '#ffffff' }}>No films logged for {formatMonthLabel(activeMonth)}</h3>
          <p style={{ color: 'var(--text-secondary)', fontSize: '13px', marginTop: '4px' }}>
            Choose a different month from the dropdown above to view your rewinds.
          </p>
        </div>
      ) : (
        <>
          {/* 2. Spotify-Wrapped Persona Stage */}
          <div 
            className="hero-stage"
            style={{
              background: 'linear-gradient(135deg, rgba(251, 54, 64, 0.12) 0%, #101520 60%)',
              border: '1px solid var(--border-subtle)',
              marginBottom: '32px'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
              <div>
                <span className="hero-tag">
                  {formatMonthLabel(activeMonth).toUpperCase()} REWIND ARCHETYPE
                </span>
                <h2 className="hero-title" style={{ fontSize: '28px', color: '#ffffff' }}>
                  {persona}
                </h2>
                <p style={{ color: 'var(--text-secondary)', fontSize: '14px', maxWidth: '600px', lineHeight: '1.5' }}>
                  Your cinematic profile for <b>{formatMonthLabel(activeMonth)}</b> based on {totalFilms} screenings. Focused on {topGenres.slice(0, 2).join(' & ') || 'compelling stories'} with direction by {topDirector}.
                </p>
              </div>

              {/* Archetype Badge */}
              <div style={{
                background: 'rgba(251, 54, 64, 0.16)',
                border: '1px solid var(--accent-ruby-border)',
                borderRadius: 'var(--radius-md)',
                padding: '12px 20px',
                display: 'flex',
                alignItems: 'center',
                gap: '10px'
              }}>
                <Sparkles size={20} style={{ color: 'var(--accent-ruby)' }} />
                <div>
                  <div style={{ fontSize: '11px', fontWeight: '800', color: 'var(--accent-ruby)', textTransform: 'uppercase' }}>TOP VIBE</div>
                  <div style={{ fontSize: '14px', fontWeight: '800', color: '#ffffff' }}>{topGenres[0] || 'Cinema'} Devotee</div>
                </div>
              </div>
            </div>

            {/* 3. KPI Grid (4-Metric Stage) */}
            <div className="hero-kpis" style={{ marginTop: '24px' }}>
              <div className="kpi-tile">
                <div className="kpi-label">Total Screenings</div>
                <div className="kpi-value" style={{ color: 'var(--accent-ruby)' }}>{totalFilms} Films</div>
              </div>

              <div className="kpi-tile">
                <div className="kpi-label">Screen Time</div>
                <div className="kpi-value">{totalHours.toFixed(1)} hrs <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: '600' }}>({(totalHours / 24).toFixed(1)} days)</span></div>
              </div>

              <div className="kpi-tile">
                <div className="kpi-label">Average Score</div>
                <div className="kpi-value" style={{ color: 'var(--accent-gold)' }}>{meanRating ? `★ ${meanRating.toFixed(2)}` : 'N/A'}</div>
              </div>

              <div className="kpi-tile">
                <div className="kpi-label">Peak Screening Day</div>
                <div className="kpi-value" style={{ fontSize: '16px', color: '#ffffff' }}>{peakDay}</div>
              </div>
            </div>
          </div>

          {/* 4. Full Month Films Poster Grid */}
          <div className="section-container">
            <div className="section-header">
              <div>
                <h2 className="section-title">Films Logged in {formatMonthLabel(activeMonth)}</h2>
                <p className="section-subtitle">{sortedMonthFilms.length} screenings ranked by your score.</p>
              </div>
            </div>

            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(185px, 1fr))',
              gap: '20px'
            }}>
              {sortedMonthFilms.map((film, idx) => (
                <MovieCard
                  key={film.id || `${film.name}-${idx}`}
                  movie={film}
                  onSelect={onSelectMovie}
                />
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
