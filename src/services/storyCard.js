// src/services/storyCard.js
import { classifyMovieVibe } from './vibeClassifier';

const VIBE_META = {
  kinetic: { label: 'Kinetic', color: '#38bdf8' },
  uncanny: { label: 'Uncanny', color: '#a855f7' },
  warm: { label: 'Warm', color: '#f59e0b' }
};

function computeVibeBreakdown(films = []) {
  const counts = { kinetic: 0, uncanny: 0, warm: 0 };
  for (const film of films) {
    const vibe = classifyMovieVibe(film);
    counts[vibe] = (counts[vibe] || 0) + 1;
  }
  const total = counts.kinetic + counts.uncanny + counts.warm;
  const dominant = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] || 'warm';
  return { counts, total, dominant };
}

export async function generateStoryCard({
  timeframeLabel,
  monthYear,
  aspectRatio = 'story',
  totalFilms = 0,
  totalHours = 0,
  avgRating = null,
  topFilms = [],
  films = []
}) {
  const isBento = aspectRatio === 'bento';
  const width = 1080;
  const height = isBento ? 1350 : 1920;
  const scale = 2;

  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);

  const label = String(timeframeLabel || monthYear || 'REWIND').toUpperCase();

  // Deep cinema background + subtle radial glow
  ctx.fillStyle = '#080b11';
  ctx.fillRect(0, 0, width, height);

  const glow = ctx.createRadialGradient(width * 0.82, 120, 20, width * 0.82, 120, 620);
  glow.addColorStop(0, 'rgba(224, 82, 96, 0.18)');
  glow.addColorStop(1, 'rgba(8, 11, 17, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  // Top accent bar
  ctx.fillStyle = '#e05260';
  ctx.fillRect(0, 0, width, 10);

  // Header badge
  drawRoundedRect(ctx, 64, 56, 360, 42, 21, 'rgba(224, 82, 96, 0.14)', 'rgba(224, 82, 96, 0.45)', 1.5);
  ctx.fillStyle = '#fb7185';
  ctx.font = '800 18px "Plus Jakarta Sans", -apple-system, sans-serif';
  ctx.fillText('CINEFY // MONTHLY REWIND', 86, 83);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 48px "Plus Jakarta Sans", -apple-system, sans-serif';
  ctx.fillText(label, 64, 156);

  // Top 4 Favorites Poster Grid
  const favFilms = topFilms.slice(0, 4);
  const gridX = 64;
  const gridY = 196;
  const gridW = width - 128; // 952
  const gap = 20;
  const posterW = (gridW - gap * 3) / 4; // 223
  const posterH = Math.round(posterW * 1.5); // 335

  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 18px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('TOP 4 FAVORITES', gridX, gridY - 12);

  for (let i = 0; i < 4; i++) {
    const film = favFilms[i];
    const px = gridX + i * (posterW + gap);
    const py = gridY;
    const posterSrc = film?.poster || film?.Poster || film?.posterUrl || null;
    const title = film?.name || film?.title || film?.Name || `Slot ${i + 1}`;
    const ratingVal = film?.rating ?? film?.Rating ?? null;

    let drawn = false;
    if (posterSrc) {
      try {
        const img = await loadImage(posterSrc);
        ctx.save();
        roundRectPath(ctx, px, py, posterW, posterH, 16);
        ctx.clip();
        ctx.drawImage(img, px, py, posterW, posterH);
        ctx.restore();
        drawn = true;
      } catch {
        drawn = false;
      }
    }

    if (!drawn) {
      const grad = ctx.createLinearGradient(px, py, px + posterW, py + posterH);
      grad.addColorStop(0, '#1e293b');
      grad.addColorStop(1, '#0f172a');
      drawRoundedRect(ctx, px, py, posterW, posterH, 16, grad, 'rgba(255,255,255,0.12)', 1.5);

      ctx.fillStyle = '#e2e8f0';
      ctx.font = '700 20px "Plus Jakarta Sans", sans-serif';
      wrapText(ctx, title, px + 16, py + posterH / 2 - 12, posterW - 32, 26, 3);
    } else {
      drawRoundedRect(ctx, px, py, posterW, posterH, 16, null, 'rgba(255,255,255,0.14)', 1.5);
    }

    if (ratingVal !== null && ratingVal !== undefined && Number(ratingVal) > 0) {
      drawRoundedRect(ctx, px + 10, py + posterH - 42, 74, 30, 8, 'rgba(8, 11, 17, 0.82)', 'rgba(251, 191, 36, 0.45)', 1);
      ctx.fillStyle = '#fbbf24';
      ctx.font = '800 16px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(`★ ${Number(ratingVal).toFixed(1)}`, px + 20, py + posterH - 21);
    }
  }

  // Stats Bento Tiles
  const bentoY = gridY + posterH + 40;
  const tileGap = 20;
  const halfW = (gridW - tileGap) / 2;
  const tileH = isBento ? 185 : 230;

  // Tile 1: Films Logged
  drawRoundedRect(ctx, gridX, bentoY, halfW, tileH, 20, 'rgba(255,255,255,0.04)', 'rgba(255,255,255,0.1)', 1.5);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 18px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('FILMS LOGGED', gridX + 28, bentoY + 46);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 68px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(String(totalFilms), gridX + 28, bentoY + 128);

  // Tile 2: Total Hours Watched
  const t2X = gridX + halfW + tileGap;
  drawRoundedRect(ctx, t2X, bentoY, halfW, tileH, 20, 'rgba(255,255,255,0.04)', 'rgba(255,255,255,0.1)', 1.5);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 18px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('HOURS WATCHED', t2X + 28, bentoY + 46);
  ctx.fillStyle = '#fb7185';
  ctx.font = '900 68px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`${Number(totalHours || 0).toFixed(1)}h`, t2X + 28, bentoY + 128);

  // Tile 3: Average Star Rating
  const row2Y = bentoY + tileH + tileGap;
  drawRoundedRect(ctx, gridX, row2Y, halfW, tileH, 20, 'rgba(255,255,255,0.04)', 'rgba(255,255,255,0.1)', 1.5);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 18px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('AVERAGE RATING', gridX + 28, row2Y + 46);
  ctx.fillStyle = '#fbbf24';
  ctx.font = '900 68px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(avgRating !== null && avgRating > 0 ? `★ ${Number(avgRating).toFixed(2)}` : '—', gridX + 28, row2Y + 128);

  // Tile 4: Dominant Aesthetic Vibe + Proportional Color Bar
  const vibe = computeVibeBreakdown(films.length > 0 ? films : favFilms);
  const domMeta = VIBE_META[vibe.dominant] || VIBE_META.warm;
  drawRoundedRect(ctx, t2X, row2Y, halfW, tileH, 20, 'rgba(255,255,255,0.04)', 'rgba(255,255,255,0.1)', 1.5);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 18px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('DOMINANT VIBE', t2X + 28, row2Y + 46);
  ctx.fillStyle = domMeta.color;
  ctx.font = '900 54px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(domMeta.label, t2X + 28, row2Y + 114);

  // Proportional Vibe Bar
  const barX = t2X + 28;
  const barY = row2Y + tileH - 42;
  const barW = halfW - 56;
  const barH = 14;
  drawRoundedRect(ctx, barX, barY, barW, barH, 7, 'rgba(255,255,255,0.08)');
  if (vibe.total > 0) {
    let curX = barX;
    for (const key of ['kinetic', 'uncanny', 'warm']) {
      const segW = Math.round((vibe.counts[key] / vibe.total) * barW);
      if (segW > 0) {
        ctx.fillStyle = VIBE_META[key].color;
        ctx.fillRect(curX, barY, segW, barH);
        curX += segW;
      }
    }
  }

  // Footer Watermark
  ctx.fillStyle = '#64748b';
  ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('cinefy-movie.vercel.app', gridX, height - 48);

  const dataUrl = canvas.toDataURL('image/png');
  const blob = await new Promise(resolve => canvas.toBlob(b => resolve(b), 'image/png'));
  return { blob, dataUrl };
}

export async function generateStoryCardBlob(params) {
  const { blob } = await generateStoryCard(params);
  return blob;
}

function drawRoundedRect(ctx, x, y, width, height, radius, fill, stroke = null, lineWidth = 1) {
  ctx.save();
  ctx.beginPath();
  roundRectPath(ctx, x, y, width, height, radius);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
  ctx.restore();
}

function roundRectPath(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + width - radius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
  ctx.lineTo(x + width, y + height - radius);
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  ctx.lineTo(x + radius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight, maxLines = 3) {
  const words = String(text || '').split(/\s+/);
  let line = '';
  let lineCount = 0;
  for (let i = 0; i < words.length; i++) {
    const testLine = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(testLine).width > maxWidth && line) {
      ctx.fillText(line, x, y + lineCount * lineHeight);
      line = words[i];
      lineCount++;
      if (lineCount >= maxLines - 1) break;
    } else {
      line = testLine;
    }
  }
  if (line) {
    ctx.fillText(line, x, y + lineCount * lineHeight);
  }
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}
