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
  const [aspectRatio, setAspectRatio] = useState('story'); // 'story' | 'bento'
  const [previewCard, setPreviewCard] = useState({ blob: null, dataUrl: '' });
  const [isExporting, setIsExporting] = useState(false);
  const [exportFeedback, setExportFeedback] = useState('');
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);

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

  useEffect(() => {
    if (!isShareModalOpen) return undefined;
    let active = true;
    if (scopedFilms.length === 0) {
      setPreviewCard({ blob: null, dataUrl: '' });
      return undefined;
    }
    setPreviewCard({ blob: null, dataUrl: '' });
    generateStoryCard({
      timeframeLabel,
      monthYear: activeMonth,
      aspectRatio,
      totalFilms: scopedStats.count,
      totalHours: scopedStats.hrs,
      avgRating: scopedStats.avg,
      topFilms: scopedStats.top,
      films: scopedFilms
    }).then(res => {
      if (active && res) setPreviewCard(res);
    }).catch(() => {});
    return () => { active = false; };
  }, [isShareModalOpen, scopedFilms, scopedStats, timeframeLabel, activeMonth, aspectRatio]);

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
      const card = previewCard.blob ? previewCard : await generateStoryCard({
        timeframeLabel,
        monthYear: activeMonth,
        aspectRatio,
        totalFilms: scopedStats.count,
        totalHours: scopedStats.hrs,
        avgRating: scopedStats.avg,
        topFilms: scopedStats.top,
        films: scopedFilms
      });
      const url = URL.createObjectURL(card.blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `cinefy_${timeframe}_${aspectRatio}.png`;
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
      const card = previewCard.blob ? previewCard : await generateStoryCard({
        timeframeLabel,
        monthYear: activeMonth,
        aspectRatio,
        totalFilms: scopedStats.count,
        totalHours: scopedStats.hrs,
        avgRating: scopedStats.avg,
        topFilms: scopedStats.top,
        films: scopedFilms
      });

      const file = new File([card.blob], `cinefy_${timeframe}_${aspectRatio}.png`, { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: `Cinefy Rewind - ${timeframeLabel}`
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
                Share {timeframeLabel} Recap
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

            <div style={{ display: 'flex', justifyContent: 'center' }}>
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
