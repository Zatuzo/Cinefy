// src/views/AnalyticsView.jsx
import React, { useState, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { 
  BarChart2, 
  Calendar, 
  Film, 
  Star, 
  TrendingUp, 
  Award, 
  Sparkles, 
  X, 
  Clock, 
  Layers, 
  CheckCircle2,
  Compass,
  ArrowUpRight,
  Repeat,
  Zap,
  Globe,
  Languages
} from 'lucide-react';
import MovieCard from '../components/MovieCard';
import { DAY_ORDER } from '../config';
import { buildTasteScope, getTastePersona } from '../utils/tastePersona';

const MONTH_FULL_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

function formatMonthLabel(monthStr) {
  if (!monthStr || monthStr.length < 7) return monthStr;
  const [year, month] = monthStr.split('-');
  const monthIdx = parseInt(month, 10) - 1;
  return `${MONTH_FULL_NAMES[monthIdx] || month} ${year}`;
}

export default function AnalyticsView({ diary = [], watchedCatalog = [], watchlist = [], onSelectMovie, onNavigateWatchlist }) {
  // 1. Time Range Filter: 'ALL' | '12M' | 'YTD' | '90D'
  const [timeRange, setTimeRange] = useState('ALL');
  const [hoveredDataPoint, setHoveredDataPoint] = useState(null);
  const [showUnchangedRewatches, setShowUnchangedRewatches] = useState(false);

  // 2. Universal Click-to-Drill-Down "Inspected Collection" Modal State
  const [drillDown, setDrillDown] = useState({
    isOpen: false,
    title: '',
    subtitle: '',
    films: []
  });

  // Calculate filtered diary based on selected time-range
  const filteredDiary = useMemo(() => {
    if (!diary || diary.length === 0) return [];
    if (timeRange === 'ALL') return diary;

    // Find the latest date in the diary to anchor relative date filters
    let latestTimestamp = 0;
    diary.forEach(f => {
      const d = f.date || f.Watched_Date || f.Date;
      if (d) {
        const ts = new Date(d).getTime();
        if (ts > latestTimestamp) latestTimestamp = ts;
      }
    });

    if (latestTimestamp === 0) latestTimestamp = Date.now();
    const anchorDate = new Date(latestTimestamp);
    const anchorYear = anchorDate.getFullYear().toString();

    return diary.filter(f => {
      const d = f.date || f.Watched_Date || f.Date;
      if (!d) return false;
      const filmDate = new Date(d);
      const filmTimestamp = filmDate.getTime();

      if (timeRange === '12M') {
        const oneYearAgo = latestTimestamp - (365 * 24 * 60 * 60 * 1000);
        return filmTimestamp >= oneYearAgo;
      }
      if (timeRange === 'YTD') {
        return d.startsWith(anchorYear);
      }
      if (timeRange === '90D') {
        const ninetyDaysAgo = latestTimestamp - (90 * 24 * 60 * 60 * 1000);
        return filmTimestamp >= ninetyDaysAgo;
      }
      return true;
    });
  }, [diary, timeRange]);

  // Two explicit, single-source-of-truth arrays:
  // 1. uniqueWatchedFilms: deduplicated union of watchedCatalog + diary (diary wins on duplicates)
  //    Drives Decades, Genres, Rating Curve, 5★ count, Mean Rating, Burn-Down, Top Directors, Countries/Languages, You vs TMDB, Persona.
  const uniqueWatchedFilms = useMemo(
    () => buildTasteScope(watchedCatalog, diary),
    [watchedCatalog, diary]
  );
  // 2. diaryScreenings: dated diary entries only (drives Activity Trend, Weekly Rhythm, heatmap, Total Screenings).
  const diaryScreenings = useMemo(
    () => diary.filter(f => Boolean(f?.date || f?.Watched_Date || f?.Date) && f?.monthYear !== 'Undated' && f?.Month_Year !== 'Undated'),
    [diary]
  );
  const tasteScope = uniqueWatchedFilms;

  // Shared taste-persona engine (also used by Rewind/Wrapped surfaces)
  const persona = useMemo(() => getTastePersona(uniqueWatchedFilms), [uniqueWatchedFilms]);

  // Distinct month coverage of dated diary entries — used to hide redundant timeframe pills
  const distinctDiaryMonths = useMemo(() => {
    const set = new Set();
    diary.forEach(f => {
      const my = f.monthYear || f.Month_Year || (f.date || f.Watched_Date || f.Date || '').slice(0, 7);
      if (my && my.length === 7 && my !== 'Undated') set.add(my);
    });
    return set.size;
  }, [diary]);
  const showTimeFilters = distinctDiaryMonths >= 2;

  // Helper to trigger drill-down modal
  const openDrillDown = (title, categoryLabel, matchingFilms) => {
    if (!matchingFilms || matchingFilms.length === 0) return;

    // Sort matching films by date descending
    const sorted = [...matchingFilms].sort((a, b) => {
      const dA = new Date(a.date || a.Watched_Date || a.Date || 0);
      const dB = new Date(b.date || b.Watched_Date || b.Date || 0);
      return dB - dA;
    });

    const totalMins = sorted.reduce((acc, f) => acc + (f.runtime || f.Runtime || 110), 0);
    const totalHours = (totalMins / 60).toFixed(1);
    const ratings = sorted.filter(f => f.rating || f.Rating).map(f => Number(f.rating || f.Rating));
    const avgRating = ratings.length > 0 ? (ratings.reduce((a, b) => a + b, 0) / ratings.length).toFixed(2) : null;

    const subtitle = `${sorted.length} ${sorted.length === 1 ? 'film' : 'films'} • ${totalHours} hrs total${avgRating ? ` • Mean ★ ${avgRating}` : ''}${categoryLabel ? ` (${categoryLabel})` : ''}`;

    setDrillDown({
      isOpen: true,
      title,
      subtitle,
      films: sorted
    });
  };

  // Close drill-down modal
  const closeDrillDown = () => {
    setDrillDown(prev => ({ ...prev, isOpen: false }));
  };

  // KPI Calculations (Total Screenings & Watch Time from filteredDiary; Mean Rating & 5★ from uniqueWatchedFilms)
  const totalCount = diaryScreenings.length;
  const totalMinutes = filteredDiary.reduce((acc, f) => acc + (f.runtime || f.Runtime || 110), 0);
  const totalHours = (totalMinutes / 60).toFixed(1);
  const ratingsList = uniqueWatchedFilms.filter(f => f.rating || f.Rating).map(f => Number(f.rating || f.Rating));
  const meanRating = ratingsList.length > 0 ? (ratingsList.reduce((a, b) => a + b, 0) / ratingsList.length).toFixed(2) : 'N/A';
  const numericMean = ratingsList.length > 0 ? ratingsList.reduce((a, b) => a + b, 0) / ratingsList.length : 0;
  const perfect5Count = uniqueWatchedFilms.filter(f => Number(f.rating || f.Rating) === 5).length;

  // 1. Star Rating Distribution (0.5 to 5.0)
  const ratingBuckets = {
    '0.5': [], '1.0': [], '1.5': [], '2.0': [], '2.5': [],
    '3.0': [], '3.5': [], '4.0': [], '4.5': [], '5.0': []
  };
  let totalRatedCount = 0;

  tasteScope.forEach(f => {
    const r = f.rating || f.Rating;
    if (r) {
      const key = Number(r).toFixed(1);
      if (ratingBuckets[key]) {
        ratingBuckets[key].push(f);
        totalRatedCount += 1;
      }
    }
  });
  const maxRatingCount = Math.max(...Object.values(ratingBuckets).map(b => b.length), 1);

  const isDatedEntry = (f) => Boolean(f?.date) && f?.dayOfWeek !== 'N/A' && f?.Day_of_Week !== 'N/A' && f?.monthYear !== 'Undated' && f?.Month_Year !== 'Undated';

  // 2. Monthly Trend Distribution
  const monthGroups = {};
  filteredDiary.forEach(f => {
    if (!isDatedEntry(f)) return;
    const my = f.monthYear || f.Month_Year || (f.date || '').slice(0, 7);
    if (my && my.length === 7 && my !== 'Undated') {
      if (!monthGroups[my]) monthGroups[my] = [];
      monthGroups[my].push(f);
    }
  });
  const sortedMonths = Object.keys(monthGroups).sort().slice(-12);
  const maxMonthCount = Math.max(...sortedMonths.map(m => monthGroups[m].length), 1);

  // 3. Decades Breakdown
  const decadeGroups = {};
  tasteScope.forEach(f => {
    let dec = f.decade || f.Decade;
    if (!dec && f.year) {
      const y = parseInt(f.year, 10);
      if (!isNaN(y)) dec = `${Math.floor(y / 10) * 10}s`;
    }
    if (dec && dec !== 'N/A' && dec !== 'NaNs') {
      if (!decadeGroups[dec]) decadeGroups[dec] = [];
      decadeGroups[dec].push(f);
    }
  });
  const sortedDecades = Object.keys(decadeGroups).sort();
  const maxDecadeCount = Math.max(...Object.values(decadeGroups).map(g => g.length), 1);
  const topDecade = sortedDecades.length > 0 ? sortedDecades.reduce((a, b) => (decadeGroups[a]?.length || 0) > (decadeGroups[b]?.length || 0) ? a : b) : '2020s';

  // 4. Day of the Week Rhythm
  const dayGroups = {};
  DAY_ORDER.forEach(d => { dayGroups[d] = []; });
  filteredDiary.forEach(f => {
    if (!isDatedEntry(f)) return;
    const day = f.dayOfWeek || f.Day_of_Week;
    if (day && dayGroups[day]) {
      dayGroups[day].push(f);
    }
  });
  const maxDayCount = Math.max(...Object.values(dayGroups).map(g => g.length), 1);

  // 5. Top Directors Leaderboard
  const directorMap = {};
  uniqueWatchedFilms.forEach(f => {
    const dirs = Array.isArray(f.directors) && f.directors.length > 0
      ? f.directors
      : (f.director || f.Director || '').split(',').map(s => s.trim()).filter(Boolean);
    dirs.forEach(d => {
      if (d && d !== 'Auteur' && d !== 'Unknown Director' && d !== 'Unknown') {
        if (!directorMap[d]) directorMap[d] = [];
        directorMap[d].push(f);
      }
    });
  });
  const topDirectors = Object.keys(directorMap)
    .map(name => {
      const films = directorMap[name];
      const rated = films.filter(f => f.rating || f.Rating);
      const avg = rated.length > 0 ? rated.reduce((a, b) => a + Number(b.rating || b.Rating), 0) / rated.length : null;
      return {
        name,
        films,
        count: films.length,
        avgRating: avg
      };
    })
    .sort((a, b) => b.count - a.count || (b.avgRating || 0) - (a.avgRating || 0))
    .slice(0, 8);

  // 6. Top Genres Matrix
  const genreMap = {};
  tasteScope.forEach(f => {
    const genres = Array.isArray(f.genres) && f.genres.length > 0
      ? f.genres
      : (f.genre || f.Genre || '').split(',').map(g => g.trim());
    genres.forEach(g => {
      if (g && g !== 'Cinema') {
        if (!genreMap[g]) genreMap[g] = [];
        genreMap[g].push(f);
      }
    });
  });
  const topGenres = Object.keys(genreMap)
    .map(name => {
      const films = genreMap[name];
      const rated = films.filter(f => f.rating || f.Rating);
      const avg = rated.length > 0 ? rated.reduce((a, b) => a + Number(b.rating || b.Rating), 0) / rated.length : null;
      return { name, films, count: films.length, avgRating: avg };
    })
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);
  const leadingGenre = topGenres[0]?.name || 'Drama';

  // 7. Critic Persona & Taste DNA Calculation
  const criticPersona = useMemo(() => {
    let generosity = 'Balanced Critic';
    let generosityDesc = 'Even-handed ratings distribution across your logged screenings.';

    if (numericMean >= 4.0) {
      generosity = 'Enthusiastic Cinephile';
      generosityDesc = 'Ratings trend exceptionally high with a strong passion for celebrating film craft.';
    } else if (numericMean < 3.3) {
      generosity = 'Tough Evaluator';
      generosityDesc = 'Demanding and rigorous standards before awarding top star ratings.';
    }

    const archetype = persona.label || `${topDecade} ${leadingGenre} Purist`;

    return {
      generosity,
      generosityDesc,
      archetype,
      summary: persona.summary,
      purist: persona.purist
    };
  }, [numericMean, topDecade, leadingGenre, persona]);

  // 8. Rewatch Rating Shifts
  const rewatchShifts = useMemo(() => {
    const groups = {};
    diary.forEach(f => {
      const tmdbKey = f.tmdbId || f.tmdb_id;
      const titleKey = (f.name || f.Name || f.title || '').trim().toLowerCase();
      const key = tmdbKey ? `tmdb:${tmdbKey}` : (titleKey ? `title:${titleKey}` : null);
      if (!key) return;
      if (!groups[key]) groups[key] = [];
      groups[key].push(f);
    });

    return Object.values(groups)
      .filter(entries => entries.length >= 2)
      .map(entries => {
        const sorted = [...entries].sort((a, b) => {
          const dA = new Date(a.date || a.Watched_Date || a.Date || 0).getTime();
          const dB = new Date(b.date || b.Watched_Date || b.Date || 0).getTime();
          return dA - dB;
        });
        const first = sorted[0];
        const latest = sorted[sorted.length - 1];
        const rated = sorted.filter(e => e.rating || e.Rating);
        const firstRating = rated.length > 0 ? Number(rated[0].rating || rated[0].Rating) : null;
        const latestRating = rated.length > 0 ? Number(rated[rated.length - 1].rating || rated[rated.length - 1].Rating) : null;
        const delta = firstRating !== null && latestRating !== null ? Number((latestRating - firstRating).toFixed(1)) : null;

        return {
          title: latest.name || latest.Name || latest.title || 'Untitled',
          year: latest.year || latest.Year,
          count: sorted.length,
          firstRating,
          latestRating,
          delta,
          latestEntry: latest,
          latestDate: latest.date || latest.Watched_Date || latest.Date || ''
        };
      })
      .sort((a, b) => {
        const absA = a.delta !== null ? Math.abs(a.delta) : -1;
        const absB = b.delta !== null ? Math.abs(b.delta) : -1;
        if (absB !== absA) return absB - absA;
        return new Date(b.latestDate || 0).getTime() - new Date(a.latestDate || 0).getTime();
      })
      .slice(0, 8);
  }, [diary]);

  // 9. Watchlist Burn-Down Velocity (uses uniqueWatchedFilms — never double-counts rewatches)
  const burnDownData = useMemo(() => {
    const buildStats = (extractKeys) => {
      const map = {};
      uniqueWatchedFilms.forEach(f => {
        extractKeys(f).forEach(k => {
          if (!map[k]) map[k] = { name: k, watched: 0, remaining: 0 };
          map[k].watched += 1;
        });
      });
      watchlist.forEach(f => {
        extractKeys(f).forEach(k => {
          if (!map[k]) map[k] = { name: k, watched: 0, remaining: 0 };
          map[k].remaining += 1;
        });
      });

      const items = Object.values(map)
        .map(item => {
          const total = item.watched + item.remaining;
          const pctCleared = total > 0 ? Math.round((item.watched / total) * 100) : 0;
          return { ...item, total, pctCleared };
        })
        .filter(item => item.total >= 2)
        .sort((a, b) => b.total - a.total)
        .slice(0, 6);

      const fastest = items
        .filter(i => i.watched > 0)
        .sort((a, b) => b.pctCleared - a.pctCleared || b.watched - a.watched)[0] || null;

      return { items, fastest };
    };

    const genres = buildStats(f => {
      if (Array.isArray(f.genres) && f.genres.length > 0) return f.genres;
      const gStr = f.genre || f.Genre;
      if (!gStr) return [];
      return gStr.split(',').map(g => g.trim()).filter(g => g && g !== 'Cinema');
    });

    const decades = buildStats(f => {
      const y = parseInt(f.year || f.Year || (f.release_date || '').slice(0, 4), 10);
      if (!y || Number.isNaN(y)) return [];
      return [`${Math.floor(y / 10) * 10}s`];
    });

    return { genres, decades };
  }, [uniqueWatchedFilms, watchlist]);

  // 10. Average rating per decade (taste scope)
  const decadeAvgRating = {};
  Object.keys(decadeGroups).forEach(dec => {
    const rated = decadeGroups[dec].filter(f => f.rating || f.Rating);
    if (rated.length > 0) {
      decadeAvgRating[dec] = rated.reduce((a, b) => a + Number(b.rating || b.Rating), 0) / rated.length;
    }
  });

  // Director profile photos harvested from TMDb credits metadata
  const directorPhotos = {};
  tasteScope.forEach(f => {
    (f.directorCredits || []).forEach(dc => {
      if (dc?.name && dc.profileUrl && !directorPhotos[dc.name]) {
        directorPhotos[dc.name] = dc.profileUrl;
      }
    });
  });

  // 11. You vs TMDB: user rating (5pt) vs TMDb vote average (10pt -> /2)
  const youVsTmdb = useMemo(() => {
    const rows = tasteScope
      .map(f => {
        const user = Number(f.rating || f.Rating);
        const tmdb = Number(f.voteAverage || f.vote_average);
        if (!user || !tmdb) return null;
        const tmdb5 = tmdb / 2;
        return {
          name: f.name || f.Name || f.title || 'Untitled',
          year: f.year || f.Year,
          user,
          tmdb: Number(tmdb5.toFixed(1)),
          delta: Number((user - tmdb5).toFixed(2))
        };
      })
      .filter(Boolean);

    if (rows.length === 0) {
      return { count: 0, avgDelta: null, topLikes: [], topDislikes: [] };
    }
    const avgDelta = rows.reduce((a, r) => a + r.delta, 0) / rows.length;
    const byDelta = [...rows].sort((a, b) => b.delta - a.delta);
    return {
      count: rows.length,
      avgDelta: Number(avgDelta.toFixed(2)),
      topLikes: byDelta.slice(0, 3),
      topDislikes: byDelta.slice(-3).reverse()
    };
  }, [tasteScope]);

  // 12. Countries & languages of origin (taste scope)
  const LANGUAGE_LABELS = {
    en: 'English', ja: 'Japanese', ko: 'Korean', fr: 'French', es: 'Spanish',
    de: 'German', it: 'Italian', pt: 'Portuguese', zh: 'Chinese', hi: 'Hindi',
    nl: 'Dutch', sv: 'Swedish', no: 'Norwegian', da: 'Danish', fi: 'Finnish',
    pl: 'Polish', ru: 'Russian', tr: 'Turkish', ar: 'Arabic', he: 'Hebrew',
    th: 'Thai', id: 'Indonesian', cs: 'Czech', hu: 'Hungarian', ro: 'Romanian',
    el: 'Greek', uk: 'Ukrainian', vi: 'Vietnamese', tl: 'Filipino'
  };
  const langLabel = (code) => {
    if (!code) return '';
    const lower = String(code).toLowerCase();
    return LANGUAGE_LABELS[lower] || (code.length <= 3 ? code.toUpperCase() : code);
  };
  const originStats = useMemo(() => {
    const countries = {};
    const languages = {};
    const bump = (map, key) => { if (key) map[key] = (map[key] || 0) + 1; };
    tasteScope.forEach(f => {
      const pcs = Array.isArray(f.productionCountries) ? f.productionCountries : [];
      const origins = Array.isArray(f.originCountries) ? f.originCountries : [];
      const single = f.originCountry ? [f.originCountry] : [];
      [...new Set([...origins, ...single, ...pcs].filter(Boolean))].forEach(c => bump(countries, c));
      (f.spokenLanguages || []).forEach(l => bump(languages, l));
      if (f.originalLanguage) bump(languages, f.originalLanguage);
    });
    const top = (map, n) => Object.entries(map)
      .sort((a, b) => b[1] - a[1])
      .slice(0, n)
      .map(([name, count]) => ({ name, count }));
    return {
      countries: top(countries, 8),
      languages: top(languages, 8).map(l => ({ ...l, name: langLabel(l.name) }))
    };
  }, [tasteScope]);

  // 13. Weekly rhythm extras: year heatmap, busiest weekday, longest streak
  const rhythmExtras = useMemo(() => {
    const dayCount = {};
    diary.forEach(f => {
      const d = f.date || f.Watched_Date || f.Date;
      if (!d) return;
      const dt = new Date(d);
      if (Number.isNaN(dt.getTime())) return;
      const key = dt.toISOString().slice(0, 10);
      dayCount[key] = (dayCount[key] || 0) + 1;
    });
    const dates = Object.keys(dayCount).sort();
    if (dates.length === 0) {
      return { heatmap: [], busiestWeekday: null, longestStreak: 0 };
    }

    const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const dowCount = {};
    dates.forEach(k => {
      const dw = new Date(`${k}T00:00:00`).getDay();
      dowCount[dw] = (dowCount[dw] || 0) + dayCount[k];
    });
    const busiestEntry = Object.entries(dowCount).sort((a, b) => b[1] - a[1])[0];
    const busiestWeekday = busiestEntry ? { name: DAY_NAMES[Number(busiestEntry[0])], count: busiestEntry[1] } : null;

    let streak = 0;
    let longestStreak = 0;
    let prevTime = null;
    dates.forEach(k => {
      const t = new Date(`${k}T00:00:00`).getTime();
      if (prevTime !== null && t - prevTime === 86400000) streak += 1;
      else streak = 1;
      longestStreak = Math.max(longestStreak, streak);
      prevTime = t;
    });

    // Last 26 weeks heatmap ending at the most recent screening date
    const endDate = new Date(`${dates[dates.length - 1]}T00:00:00`);
    const endDay = endDate.getDay(); // 0=Sun
    const offsetToMonday = (endDay + 6) % 7;
    const gridEnd = new Date(endDate.getTime() - offsetToMonday * 86400000);
    const totalDays = 26 * 7;
    const gridStart = new Date(gridEnd.getTime() - (totalDays - 1) * 86400000);
    const heatmap = [];
    for (let i = 0; i < totalDays; i += 1) {
      const d = new Date(gridStart.getTime() + i * 86400000);
      const key = d.toISOString().slice(0, 10);
      heatmap.push({ date: key, count: dayCount[key] || 0 });
    }

    return { heatmap, busiestWeekday, longestStreak };
  }, [diary]);

  // Rewatch list respects the "hide unchanged" toggle
  const visibleRewatchShifts = showUnchangedRewatches
    ? rewatchShifts
    : rewatchShifts.filter(item => item.delta !== 0);

  if (uniqueWatchedFilms.length === 0 && diaryScreenings.length === 0) {
    return (
      <div style={{ textAlign: 'center', padding: '56px 20px', background: '#141a24', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)' }}>
        <BarChart2 size={32} color="var(--text-muted)" style={{ marginBottom: '10px' }} />
        <h3 style={{ fontSize: '16px', color: 'var(--text-primary)' }}>No diary data available</h3>
        <p style={{ color: 'var(--text-muted)', fontSize: '13px', marginTop: '4px' }}>
          Log entries or upload your Letterboxd export to view analytics.
        </p>
      </div>
    );
  }

  return (
    <div>
      {/* 1. Header & Minimalist Time-Range Filter Bar */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '16px',
        marginBottom: '28px',
        borderBottom: '1px solid var(--border-subtle)',
        paddingBottom: '18px'
      }}>
        <div>
          <h1 style={{ fontSize: '26px', fontWeight: '900', letterSpacing: '-0.02em' }}>Taste Analytics</h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '14px', marginTop: '4px' }}>
            {uniqueWatchedFilms.length} films · {diaryScreenings.length} screenings — viewing habits and cinema intelligence.
          </p>
        </div>

        {/* Minimalist Time Filter Pills (hidden when diary spans a single month) */}
        {showTimeFilters && (
        <div style={{
          display: 'inline-flex',
          alignItems: 'center',
          background: '#141a24',
          border: '1px solid var(--border-subtle)',
          borderRadius: 'var(--radius-full)',
          padding: '4px',
          gap: '4px'
        }}>
          {[
            { id: 'ALL', label: 'All Time' },
            { id: '12M', label: 'Past 12 Months' },
            { id: 'YTD', label: 'This Year' },
            { id: '90D', label: 'Last 90 Days' }
          ].map(tab => {
            const isSelected = timeRange === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setTimeRange(tab.id)}
                style={{
                  background: isSelected ? 'var(--accent-ruby)' : 'transparent',
                  color: isSelected ? '#ffffff' : 'var(--text-secondary)',
                  border: 'none',
                  borderRadius: 'var(--radius-full)',
                  padding: '7px 16px',
                  fontSize: '13px',
                  fontWeight: '800',
                  letterSpacing: '0.02em',
                  cursor: 'pointer',
                  transition: 'all 0.16s ease',
                  boxShadow: isSelected ? '0 2px 10px rgba(251, 54, 64, 0.4)' : 'none'
                }}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
        )}
      </div>

      {/* 2. Dynamic Critic Persona Banner (Taste DNA) */}
      <div 
        style={{
          background: 'linear-gradient(135deg, rgba(251, 54, 64, 0.08) 0%, #101520 60%)',
          border: '1px solid var(--border-subtle)',
          borderRadius: 'var(--radius-lg)',
          padding: '24px',
          marginBottom: '28px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '20px',
          cursor: 'pointer',
          transition: 'all var(--transition-fast)'
        }}
        onClick={() => openDrillDown('Taste DNA Defining Masterpieces', 'Films with ★ 4.5+ ratings shaping your taste profile', tasteScope.filter(f => Number(f.rating || f.Rating) >= 4.5))}
        onMouseEnter={(e) => { e.currentTarget.style.borderColor = 'var(--accent-ruby-border)'; e.currentTarget.style.transform = 'translateY(-2px)'; }}
        onMouseLeave={(e) => { e.currentTarget.style.borderColor = 'var(--border-subtle)'; e.currentTarget.style.transform = 'translateY(0)'; }}
      >
        <div>
          <div style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            color: 'var(--accent-ruby)',
            fontSize: '11px',
            fontWeight: '800',
            letterSpacing: '0.08em',
            textTransform: 'uppercase',
            marginBottom: '6px'
          }}>
            <Sparkles size={13} />
            <span>CRITIC PERSONA & TASTE DNA</span>
          </div>

          <h2 style={{ fontSize: '22px', fontWeight: '900', color: '#ffffff', letterSpacing: '-0.01em', marginBottom: '4px' }}>
            {criticPersona.archetype} • {criticPersona.generosity}
          </h2>

          <p style={{ fontSize: '13px', color: 'var(--text-secondary)', maxWidth: '640px', lineHeight: '1.5' }}>
            {criticPersona.summary || criticPersona.generosityDesc} {criticPersona.generosityDesc}
          </p>
        </div>

        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          background: 'rgba(251, 54, 64, 0.12)',
          border: '1px solid var(--accent-ruby-border)',
          color: '#ffffff',
          padding: '10px 18px',
          borderRadius: 'var(--radius-full)',
          fontSize: '13px',
          fontWeight: '800'
        }}>
          <span>Inspect Taste DNA</span>
          <ArrowUpRight size={15} style={{ color: 'var(--accent-ruby)' }} />
        </div>
      </div>

      {/* 3. Interactive KPI Ribbon Stage */}
      <div className="hero-stage" style={{ marginBottom: '28px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
          <span className="hero-tag">
            {timeRange === 'ALL' ? 'ALL TIME SUMMARY' : timeRange === '12M' ? 'PAST 12 MONTHS' : timeRange === 'YTD' ? 'YEAR TO DATE' : 'LAST 90 DAYS'}
          </span>
          <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: '600' }}>
            Click any metric to drill down
          </span>
        </div>

        <div className="hero-kpis" style={{ marginTop: '16px' }}>
          {/* Total Screenings KPI */}
          <div
            className="kpi-tile"
            onClick={() => openDrillDown(`All Screenings (${timeRange === 'ALL' ? 'All Time' : timeRange})`, '', filteredDiary)}
            style={{ cursor: 'pointer', transition: 'border-color var(--transition-fast), transform var(--transition-fast)' }}
            onMouseEnter={(e) => { e.currentTarget.style.borderColor = 'var(--accent-ruby)'; e.currentTarget.style.transform = 'translateY(-2px)'; }}
            onMouseLeave={(e) => { e.currentTarget.style.borderColor = 'var(--border-subtle)'; e.currentTarget.style.transform = 'translateY(0)'; }}
          >
            <div className="kpi-label">Total Screenings</div>
            <div className="kpi-value" style={{ color: 'var(--accent-ruby)' }}>{totalCount}</div>
          </div>

          {/* Watch Time KPI */}
          <div
            className="kpi-tile"
            onClick={() => openDrillDown('Watch Time Breakdown', 'All logged feature films sorted by runtime', [...filteredDiary].sort((a, b) => (parseInt(b.runtime || b.Runtime || 0, 10) - parseInt(a.runtime || a.Runtime || 0, 10))))}
            style={{ cursor: 'pointer', transition: 'border-color var(--transition-fast), transform var(--transition-fast)' }}
            onMouseEnter={(e) => { e.currentTarget.style.borderColor = 'var(--accent-cyan)'; e.currentTarget.style.transform = 'translateY(-2px)'; }}
            onMouseLeave={(e) => { e.currentTarget.style.borderColor = 'var(--border-subtle)'; e.currentTarget.style.transform = 'translateY(0)'; }}
          >
            <div className="kpi-label">Watch Time</div>
            <div className="kpi-value">{totalHours} hrs</div>
          </div>

          {/* Mean Rating KPI */}
          <div
            className="kpi-tile"
            onClick={() => openDrillDown('Rated Films', `All rated unique films sorted by score`, [...uniqueWatchedFilms.filter(f => f.rating || f.Rating)].sort((a, b) => Number(b.rating || b.Rating) - Number(a.rating || a.Rating)))}
            style={{ cursor: 'pointer', transition: 'border-color var(--transition-fast), transform var(--transition-fast)' }}
            onMouseEnter={(e) => { e.currentTarget.style.borderColor = 'var(--accent-gold)'; e.currentTarget.style.transform = 'translateY(-2px)'; }}
            onMouseLeave={(e) => { e.currentTarget.style.borderColor = 'var(--border-subtle)'; e.currentTarget.style.transform = 'translateY(0)'; }}
          >
            <div className="kpi-label">Mean Rating</div>
            <div className="kpi-value" style={{ color: 'var(--accent-gold)' }}>★ {meanRating}</div>
          </div>

          {/* 5-Star Masterpieces KPI */}
          <div
            className="kpi-tile"
            onClick={() => openDrillDown('5-Star Masterpieces', 'Perfect ★ 5.0 Score', uniqueWatchedFilms.filter(f => Number(f.rating || f.Rating) === 5))}
            style={{ cursor: 'pointer', transition: 'border-color var(--transition-fast), transform var(--transition-fast)' }}
            onMouseEnter={(e) => { e.currentTarget.style.borderColor = 'var(--accent-gold)'; e.currentTarget.style.transform = 'translateY(-2px)'; }}
            onMouseLeave={(e) => { e.currentTarget.style.borderColor = 'var(--border-subtle)'; e.currentTarget.style.transform = 'translateY(0)'; }}
          >
            <div className="kpi-label">5★ Masterpieces</div>
            <div className="kpi-value" style={{ color: 'var(--accent-gold)' }}>{perfect5Count} films</div>
          </div>
        </div>
      </div>

      {/* 4. Row 1: Rating Distribution Histogram & Monthly Activity Trend */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(420px, 1fr))', gap: '24px', marginBottom: '28px' }}>
        
        {/* GRAPH 1: Star Rating Distribution (Clickable Bars) */}
        <div style={{ background: '#141a24', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', padding: '24px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Star size={18} color="var(--accent-gold)" fill="var(--accent-gold)" />
              <h3 style={{ fontSize: '16px', fontWeight: '800' }}>Rating Curve</h3>
            </div>
          </div>

          {/* Bar Chart Area */}
          <div style={{ display: 'flex', alignItems: 'flex-end', height: '170px', gap: '10px', paddingBottom: '28px', position: 'relative' }}>
            {Object.keys(ratingBuckets).map(rating => {
              const bucket = ratingBuckets[rating];
              const count = bucket.length;
              const heightPct = (count / maxRatingCount) * 100;
              const isHovered = hoveredDataPoint === `rating_${rating}`;

              return (
                <div
                  key={rating}
                  style={{
                    flex: 1,
                    height: '100%',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'flex-end',
                    alignItems: 'center',
                    position: 'relative',
                    cursor: count > 0 ? 'pointer' : 'default'
                  }}
                  onMouseEnter={() => setHoveredDataPoint(`rating_${rating}`)}
                  onMouseLeave={() => setHoveredDataPoint(null)}
                  onClick={() => count > 0 && openDrillDown(`Films Rated ★ ${rating}`, `${count} films logged`, bucket)}
                >
                  {/* Tooltip on Hover */}
                  {isHovered && count > 0 && (
                    <div style={{
                      position: 'absolute',
                      top: '-32px',
                      background: '#1c2433',
                      border: '1px solid var(--border-hover)',
                      color: '#ffffff',
                      padding: '4px 10px',
                      borderRadius: '6px',
                      fontSize: '11px',
                      fontWeight: '800',
                      whiteSpace: 'nowrap',
                      zIndex: 10,
                      boxShadow: '0 6px 16px rgba(0,0,0,0.7)'
                    }}>
                      ★ {rating}: {count} {count === 1 ? 'film' : 'films'} ({Math.round((count / (totalRatedCount || 1)) * 100)}%) • Click to inspect
                    </div>
                  )}

                  <div
                    style={{
                      width: '100%',
                      height: `${Math.max(heightPct, count > 0 ? 6 : 2)}%`,
                      background: isHovered && count > 0
                        ? 'var(--accent-ruby)'
                        : count > 0
                          ? 'var(--accent-ruby-subtle)'
                          : 'rgba(255, 255, 255, 0.02)',
                      borderTop: count > 0 ? '2px solid var(--accent-ruby)' : '1px solid transparent',
                      borderRadius: '3px 3px 0 0',
                      transition: 'all 0.16s ease',
                      boxShadow: isHovered && count > 0 ? '0 0 12px var(--accent-ruby-glow)' : 'none'
                    }}
                  />
                  {count > 0 && (
                    <div style={{
                      position: 'absolute',
                      bottom: `calc(${Math.max(heightPct, 6)}% + 5px)`,
                      fontSize: '10px',
                      fontWeight: '800',
                      color: isHovered ? '#ffffff' : 'var(--text-secondary)',
                      pointerEvents: 'none'
                    }}>
                      {count}
                    </div>
                  )}
                  <div style={{
                    position: 'absolute',
                    bottom: '-22px',
                    fontSize: '11px',
                    color: count > 0 ? 'var(--text-secondary)' : 'var(--text-muted)',
                    fontWeight: count > 0 ? '700' : '500'
                  }}>
                    {rating}
                  </div>
                </div>
              );
            })}
            {/* Dashed mean-rating reference line */}
            {persona.avgRating && (() => {
              const meanIdx = Math.min(9, Math.max(0, Math.round((persona.avgRating - 0.5) / 0.5)));
              const leftPct = ((meanIdx + 0.5) / 10) * 100;
              return (
                <div style={{
                  position: 'absolute',
                  top: '0px',
                  bottom: '28px',
                  left: `calc(${leftPct}% - 1px)`,
                  borderLeft: '2px dashed var(--accent-gold)',
                  pointerEvents: 'none',
                  zIndex: 5
                }}>
                  <span style={{
                    position: 'absolute',
                    top: '-2px',
                    left: '5px',
                    fontSize: '10px',
                    fontWeight: '800',
                    color: 'var(--accent-gold)',
                    whiteSpace: 'nowrap'
                  }}>
                    μ {persona.avgRating.toFixed(2)}
                  </span>
                </div>
              );
            })()}
          </div>
        </div>

        {/* GRAPH 2: Monthly Activity Trendline (Clickable Months) */}
        <div style={{ background: '#141a24', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', padding: '24px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <TrendingUp size={18} color="var(--accent-ruby)" />
              <h3 style={{ fontSize: '16px', fontWeight: '800' }}>Activity Trend</h3>
            </div>
          </div>

          {/* SVG Area / Line Chart with Clickable Targets */}
          <div style={{ position: 'relative', height: '170px' }}>
            {sortedMonths.length > 1 ? (
              <svg viewBox="0 0 400 130" style={{ width: '100%', height: '100%', overflow: 'visible' }}>
                <defs>
                  <linearGradient id="areaGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--accent-ruby)" stopOpacity="0.38" />
                    <stop offset="100%" stopColor="var(--accent-ruby)" stopOpacity="0.0" />
                  </linearGradient>
                </defs>

                {/* Grid Lines */}
                <line x1="0" y1="25" x2="400" y2="25" stroke="var(--border-subtle)" strokeDasharray="3 3" />
                <line x1="0" y1="65" x2="400" y2="65" stroke="var(--border-subtle)" strokeDasharray="3 3" />
                <line x1="0" y1="105" x2="400" y2="105" stroke="var(--border-subtle)" />

                {/* Path calculation */}
                {(() => {
                  const pts = sortedMonths.map((m, i) => {
                    const x = (i / (sortedMonths.length - 1)) * 380 + 10;
                    const films = monthGroups[m] || [];
                    const val = films.length;
                    const y = 105 - ((val / maxMonthCount) * 80);
                    return { x, y, val, m, films };
                  });
                  const peak = pts.length > 0 ? pts.reduce((a, b) => (b.val > a.val ? b : a), pts[0]) : null;
                  const now = new Date();
                  const currentMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

                  const linePath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
                  const areaPath = `${linePath} L ${pts[pts.length - 1].x} 105 L ${pts[0].x} 105 Z`;

                  return (
                    <>
                      <path d={areaPath} fill="url(#areaGradient)" />
                      <path d={linePath} fill="none" stroke="var(--accent-ruby)" strokeWidth="3" strokeLinecap="round" />
                      {pts.map((p, i) => {
                        const isHovered = hoveredDataPoint === `month_${p.m}`;
                        const isCurrentMonth = p.m === currentMonthKey;

                        return (
                          <g
                            key={i}
                            style={{ cursor: 'pointer' }}
                            onMouseEnter={() => setHoveredDataPoint(`month_${p.m}`)}
                            onMouseLeave={() => setHoveredDataPoint(null)}
                            onClick={() => openDrillDown(`Screenings in ${formatMonthLabel(p.m)}`, `${p.val} films`, p.films)}
                          >
                            <circle
                              cx={p.x}
                              cy={p.y}
                              r={isHovered ? 7 : 4.5}
                              fill={isCurrentMonth ? '#1e293b' : (isHovered ? 'var(--accent-ruby)' : '#0a0d14')}
                              stroke={isCurrentMonth ? '#64748b' : 'var(--accent-ruby)'}
                              strokeWidth={isHovered ? 3 : 2.5}
                              strokeDasharray={isCurrentMonth ? '3 2' : undefined}
                              style={{ transition: 'all 0.15s ease' }}
                            />
                            {/* Invisible wider click target */}
                            <circle cx={p.x} cy={p.y} r={16} fill="transparent" />
                          </g>
                        );
                      })}
                      {peak && (
                        <text
                          x={peak.x}
                          y={Math.max(peak.y - 12, 10)}
                          textAnchor="middle"
                          fontSize="10"
                          fontWeight="800"
                          fill="var(--accent-ruby)"
                        >
                          {peak.val} {peak.val === 1 ? 'film' : 'films'}
                        </text>
                      )}
                      {pts.filter(p => p.m === currentMonthKey).map(p => (
                        <text
                          key={`cur-${p.m}`}
                          x={p.x}
                          y={115}
                          textAnchor="middle"
                          fontSize="9"
                          fontWeight="700"
                          fill="#64748b"
                        >
                          in progress
                        </text>
                      ))}
                    </>
                  );
                })()}
              </svg>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: 'var(--text-muted)', fontSize: '13px' }}>
                Log more months to view activity trendline
              </div>
            )}

            {/* Bottom Month Labels */}
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '10px', fontSize: '11px', color: 'var(--text-muted)', fontWeight: '600' }}>
              <span style={{ cursor: 'pointer' }} onClick={() => sortedMonths[0] && openDrillDown(`Screenings in ${formatMonthLabel(sortedMonths[0])}`, '', monthGroups[sortedMonths[0]])}>
                {sortedMonths[0] ? formatMonthLabel(sortedMonths[0]) : ''}
              </span>
              <span style={{ cursor: 'pointer' }} onClick={() => sortedMonths[Math.floor(sortedMonths.length / 2)] && openDrillDown(`Screenings in ${formatMonthLabel(sortedMonths[Math.floor(sortedMonths.length / 2)])}`, '', monthGroups[sortedMonths[Math.floor(sortedMonths.length / 2)]])}>
                {sortedMonths[Math.floor(sortedMonths.length / 2)] ? formatMonthLabel(sortedMonths[Math.floor(sortedMonths.length / 2)]) : ''}
              </span>
              <span style={{ cursor: 'pointer' }} onClick={() => sortedMonths[sortedMonths.length - 1] && openDrillDown(`Screenings in ${formatMonthLabel(sortedMonths[sortedMonths.length - 1])}`, '', monthGroups[sortedMonths[sortedMonths.length - 1]])}>
                {sortedMonths[sortedMonths.length - 1] ? formatMonthLabel(sortedMonths[sortedMonths.length - 1]) : ''}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* 5. Row 2: Decade Distribution & Weekly Viewing Rhythm */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(420px, 1fr))', gap: '24px', marginBottom: '28px' }}>
        
        {/* GRAPH 3: Decade Distribution (Clickable Rows) */}
        <div style={{ background: '#141a24', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', padding: '24px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Film size={18} color="var(--accent-ruby)" />
              <h3 style={{ fontSize: '16px', fontWeight: '800' }}>Decade Distribution</h3>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {sortedDecades.map(decade => {
              const films = decadeGroups[decade] || [];
              const count = films.length;
              const pct = count > 0 ? Math.max(6, (count / maxDecadeCount) * 100) : 0;
              const isHovered = hoveredDataPoint === `decade_${decade}`;

              return (
                <div
                  key={decade}
                  onClick={() => openDrillDown(`${decade} Cinema Collection`, `${count} films logged`, films)}
                  onMouseEnter={() => setHoveredDataPoint(`decade_${decade}`)}
                  onMouseLeave={() => setHoveredDataPoint(null)}
                  style={{
                    cursor: 'pointer',
                    padding: '6px 8px',
                    borderRadius: 'var(--radius-sm)',
                    background: isHovered ? '#1b2434' : 'transparent',
                    transition: 'background var(--transition-fast)'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                    <span style={{ fontWeight: '800', color: isHovered ? 'var(--accent-ruby)' : 'var(--text-primary)' }}>{decade}</span>
                    <span style={{ fontWeight: '700' }}>
                      {count} {count === 1 ? 'film' : 'films'}
                      {decadeAvgRating[decade] ? <span style={{ color: 'var(--accent-gold)', fontWeight: '800' }}> · ★{decadeAvgRating[decade].toFixed(1)} avg</span> : null}
                    </span>
                  </div>
                  <div style={{ width: '100%', height: '8px', background: '#070a10', borderRadius: '4px', overflow: 'hidden', boxShadow: 'inset 0 1px 2px rgba(0,0,0,0.6)' }}>
                    <div
                      style={{
                        width: `${pct}%`,
                        height: '100%',
                        background: isHovered ? '#ff6470' : 'var(--accent-ruby)',
                        borderRadius: '4px',
                        boxShadow: '0 0 6px rgba(251, 54, 64, 0.35)',
                        transition: 'background var(--transition-fast)'
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* GRAPH 4: Day of the Week Rhythm (Clickable Columns) */}
        <div style={{ background: '#141a24', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', padding: '24px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Calendar size={18} color="var(--accent-gold)" />
              <h3 style={{ fontSize: '16px', fontWeight: '800' }}>Weekly Viewing Rhythm</h3>
            </div>
          </div>

          {/* Vertical Columns for Days of the Week */}
          <div style={{ display: 'flex', alignItems: 'flex-end', height: '150px', gap: '12px', paddingBottom: '24px', position: 'relative' }}>
            {DAY_ORDER.map((day, dayIndex) => {
              const films = dayGroups[day] || [];
              const count = films.length;
              const pct = (count / maxDayCount) * 100;
              const isHovered = hoveredDataPoint === `day_${day}`;
              const tooltipHorizontal = dayIndex === 0
                ? { left: 0 }
                : dayIndex === DAY_ORDER.length - 1
                  ? { right: 0 }
                  : { left: '50%', transform: 'translateX(-50%)' };

              return (
                <div
                  key={day}
                  style={{
                    flex: 1,
                    height: '100%',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'flex-end',
                    alignItems: 'center',
                    position: 'relative',
                    cursor: count > 0 ? 'pointer' : 'default'
                  }}
                  onMouseEnter={() => setHoveredDataPoint(`day_${day}`)}
                  onMouseLeave={() => setHoveredDataPoint(null)}
                  onClick={() => count > 0 && openDrillDown(`${day} Screenings`, `${count} films watched`, films)}
                >
                  {/* Tooltip on Hover */}
                  {isHovered && count > 0 && (
                    <div style={{
                      position: 'absolute',
                      bottom: `${Math.min(Math.max(pct, 10) + 6, 82)}%`,
                      ...tooltipHorizontal,
                      background: '#1c2433',
                      border: '1px solid var(--border-hover)',
                      color: '#ffffff',
                      padding: '4px 10px',
                      borderRadius: '6px',
                      fontSize: '11px',
                      fontWeight: '800',
                      whiteSpace: 'nowrap',
                      pointerEvents: 'none',
                      zIndex: 10,
                      boxShadow: '0 6px 16px rgba(0,0,0,0.7)'
                    }}>
                      {day}: {count} {count === 1 ? 'film' : 'films'} • Click to inspect
                    </div>
                  )}

                  <div
                    style={{
                      width: '100%',
                      height: `${Math.max(pct, count > 0 ? 8 : 3)}%`,
                      background: isHovered && count > 0
                        ? 'var(--accent-gold)'
                        : count > 0
                          ? 'var(--accent-gold-subtle)'
                          : 'rgba(255, 255, 255, 0.02)',
                      borderTop: count > 0 ? '2px solid var(--accent-gold)' : '1px solid transparent',
                      borderRadius: '3px 3px 0 0',
                      transition: 'all 0.16s ease',
                      boxShadow: isHovered && count > 0 ? '0 0 12px rgba(245, 158, 11, 0.4)' : 'none'
                    }}
                  />
                  <div style={{
                    position: 'absolute',
                    bottom: '-22px',
                    fontSize: '11px',
                    color: isHovered && count > 0 ? '#ffffff' : 'var(--text-muted)',
                    fontWeight: isHovered || count > 0 ? '700' : '500'
                  }}>
                    {day.slice(0, 3)}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Rhythm stats + last-26-weeks activity heatmap */}
          <div style={{ marginTop: '36px', borderTop: '1px solid var(--border-subtle)', paddingTop: '16px' }}>
            <div style={{ display: 'flex', gap: '20px', flexWrap: 'wrap', marginBottom: '14px', fontSize: '12px', color: 'var(--text-secondary)' }}>
              {rhythmExtras.busiestWeekday && (
                <span>
                  Busiest: <b style={{ color: 'var(--text-primary)' }}>{rhythmExtras.busiestWeekday.name}s</b> ({rhythmExtras.busiestWeekday.count} {rhythmExtras.busiestWeekday.count === 1 ? 'screening' : 'screenings'})
                </span>
              )}
              <span>
                Longest streak: <b style={{ color: 'var(--text-primary)' }}>{rhythmExtras.longestStreak} {rhythmExtras.longestStreak === 1 ? 'day' : 'days'}</b>
              </span>
            </div>

            {rhythmExtras.heatmap.length > 0 && (
              <div style={{ overflowX: 'auto', paddingBottom: '4px' }}>
                <div style={{ display: 'flex', gap: '3px', minWidth: '540px' }}>
                  {Array.from({ length: Math.ceil(rhythmExtras.heatmap.length / 7) }, (_, w) => (
                    <div key={w} style={{ display: 'flex', flexDirection: 'column', gap: '3px', flex: 1 }}>
                      {rhythmExtras.heatmap.slice(w * 7, w * 7 + 7).map(cell => (
                        <div
                          key={cell.date}
                          title={`${cell.date}: ${cell.count} ${cell.count === 1 ? 'screening' : 'screenings'}`}
                          style={{
                            aspectRatio: '1',
                            borderRadius: '2px',
                            background: cell.count === 0
                              ? '#0e121a'
                              : `rgba(251, 54, 64, ${Math.min(1, 0.3 + cell.count * 0.18)})`
                          }}
                        />
                      ))}
                    </div>
                  ))}
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10px', color: 'var(--text-muted)', marginTop: '6px' }}>
                  <span>{rhythmExtras.heatmap[0]?.date}</span>
                  <span>Last 26 weeks</span>
                  <span>{rhythmExtras.heatmap[rhythmExtras.heatmap.length - 1]?.date}</span>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 6. Row 3: Top Genres Breakdown (Clickable Genre Badges) */}
      <div style={{ background: '#141a24', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', padding: '24px', marginBottom: '28px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '18px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Layers size={18} color="var(--accent-cyan)" />
            <h3 style={{ fontSize: '16px', fontWeight: '800' }}>Favorite Genres</h3>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          {topGenres.map(g => (
            <button
              key={g.name}
              onClick={() => openDrillDown(`${g.name} Films`, `${g.count} films in your collection`, g.films)}
              className="btn-secondary"
              style={{
                borderRadius: 'var(--radius-full)',
                padding: '8px 16px',
                fontSize: '13px',
                fontWeight: '700',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                cursor: 'pointer'
              }}
            >
              <span>{g.name}</span>
              <span style={{
                background: '#1e2838',
                color: '#ffffff',
                fontSize: '11px',
                fontWeight: '800',
                padding: '2px 7px',
                borderRadius: '10px'
              }}>
                {g.count}
              </span>
              {g.avgRating ? (
                <span style={{ color: 'var(--accent-gold)', fontSize: '11px', fontWeight: '800', display: 'inline-flex', alignItems: 'center', gap: '2px' }}>
                  <Star size={10} fill="currentColor" />{g.avgRating.toFixed(1)}
                </span>
              ) : null}
            </button>
          ))}
        </div>
      </div>

      {/* 7. Row 4: Top Directors Leaderboard (Clickable Director Cards) */}
      <div style={{ background: '#141a24', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', padding: '24px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Award size={18} color="var(--accent-gold)" />
            <h3 style={{ fontSize: '16px', fontWeight: '800' }}>Top Directors</h3>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '14px' }}>
          {topDirectors.map((d, idx) => (
            <div
              key={d.name}
              onClick={() => openDrillDown(`Directed by ${d.name}`, `${d.count} films logged`, d.films)}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '14px 18px',
                borderRadius: 'var(--radius-sm)',
                background: '#0e121a',
                border: '1px solid var(--border-subtle)',
                cursor: 'pointer',
                transition: 'all var(--transition-fast)'
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.borderColor = 'var(--border-hover)';
                e.currentTarget.style.background = '#161e2b';
                e.currentTarget.style.transform = 'translateY(-2px)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.borderColor = 'var(--border-subtle)';
                e.currentTarget.style.background = '#0e121a';
                e.currentTarget.style.transform = 'translateY(0)';
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
                {directorPhotos[d.name] ? (
                  <img
                    src={directorPhotos[d.name]}
                    alt={d.name}
                    loading="lazy"
                    style={{
                      width: '40px',
                      height: '40px',
                      borderRadius: '50%',
                      objectFit: 'cover',
                      border: '2px solid var(--border-subtle)',
                      flexShrink: 0
                    }}
                  />
                ) : (
                  <div style={{
                    width: '40px',
                    height: '40px',
                    borderRadius: '50%',
                    background: 'linear-gradient(135deg, var(--accent-ruby-subtle), #1a2334)',
                    border: '2px solid var(--border-subtle)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '15px',
                    fontWeight: '900',
                    color: 'var(--accent-ruby)',
                    flexShrink: 0
                  }}>
                    {d.name.charAt(0).toUpperCase()}
                  </div>
                )}
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '14px', fontWeight: '800', color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    #{idx + 1} {d.name}
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                    {d.count} {d.count === 1 ? 'film' : 'films'} logged
                  </div>
                </div>
              </div>

              {d.avgRating && (
                <div style={{
                  background: 'var(--accent-gold-subtle)',
                  color: 'var(--accent-gold)',
                  padding: '4px 10px',
                  borderRadius: '4px',
                  fontSize: '12px',
                  fontWeight: '800',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '3px'
                }}>
                  <Star size={11} fill="currentColor" />
                  <span>{d.avgRating.toFixed(1)}</span>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* =========================================================
          7B. TASTE EVOLUTION: REWATCH SHIFTS & WATCHLIST BURN-DOWN
          ========================================================= */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))',
        gap: '20px',
        marginTop: '24px',
        marginBottom: '24px'
      }}>
        {/* Card 1: Rewatch Rating Shifts */}
        <div style={{
          background: '#141a24',
          border: '1px solid var(--border-subtle)',
          borderRadius: 'var(--radius-md)',
          padding: '22px'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Repeat size={16} color="var(--accent-gold)" />
              <h3 style={{ fontSize: '15px', fontWeight: '800', color: 'var(--text-primary)' }}>
                Rewatch Rating Shifts
              </h3>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <button
                onClick={() => setShowUnchangedRewatches(prev => !prev)}
                style={{
                  background: showUnchangedRewatches ? 'rgba(251,54,64,0.15)' : 'transparent',
                  border: `1px solid ${showUnchangedRewatches ? 'var(--accent-ruby-border)' : 'var(--border-subtle)'}`,
                  color: showUnchangedRewatches ? 'var(--accent-ruby)' : 'var(--text-muted)',
                  borderRadius: 'var(--radius-full)',
                  padding: '3px 10px',
                  fontSize: '11px',
                  fontWeight: '700',
                  cursor: 'pointer'
                }}
              >
                {showUnchangedRewatches ? 'Showing unchanged' : 'Hide 0.0'}
              </button>
              <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                {visibleRewatchShifts.length} {visibleRewatchShifts.length === 1 ? 'film' : 'films'}
              </span>
            </div>
          </div>

          {visibleRewatchShifts.length === 0 ? (
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', padding: '12px 0' }}>
              No rewatched films logged yet.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {visibleRewatchShifts.map((item, idx) => {
                const deltaColor = item.delta > 0
                  ? '#10b981'
                  : item.delta < 0
                    ? '#fb3640'
                    : 'var(--text-muted)';
                const deltaLabel = item.delta === null
                  ? `${item.count}x`
                  : item.delta > 0
                    ? `+${item.delta.toFixed(1)}`
                    : item.delta < 0
                      ? item.delta.toFixed(1)
                      : '0.0';

                return (
                  <div
                    key={`${item.title}-${idx}`}
                    onClick={() => onSelectMovie && onSelectMovie(item.latestEntry)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '12px',
                      padding: '10px 14px',
                      borderRadius: 'var(--radius-sm)',
                      background: '#0e121a',
                      border: '1px solid var(--border-subtle)',
                      cursor: 'pointer',
                      transition: 'all var(--transition-fast)'
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.borderColor = 'var(--border-hover)';
                      e.currentTarget.style.background = '#161e2b';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.borderColor = 'var(--border-subtle)';
                      e.currentTarget.style.background = '#0e121a';
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{
                        fontSize: '13px',
                        fontWeight: '700',
                        color: 'var(--text-primary)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis'
                      }}>
                        {item.title} {item.year ? <span style={{ color: 'var(--text-muted)', fontWeight: '500' }}>({item.year})</span> : null}
                      </div>
                      <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                        {item.firstRating !== null && item.latestRating !== null
                          ? `${item.firstRating.toFixed(1)}★ → ${item.latestRating.toFixed(1)}★`
                          : `Revisited ${item.count} times`}
                      </div>
                    </div>

                    <div style={{
                      flexShrink: 0,
                      padding: '3px 9px',
                      borderRadius: '4px',
                      fontSize: '12px',
                      fontWeight: '800',
                      color: deltaColor,
                      background: 'rgba(255, 255, 255, 0.04)',
                      border: '1px solid var(--border-subtle)'
                    }}>
                      {deltaLabel}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Card 2: Watchlist Burn-Down Velocity */}
        <div style={{
          background: '#141a24',
          border: '1px solid var(--border-subtle)',
          borderRadius: 'var(--radius-md)',
          padding: '22px'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px', flexWrap: 'wrap', gap: '8px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Zap size={16} color="var(--accent-ruby)" />
              <h3 style={{ fontSize: '15px', fontWeight: '800', color: 'var(--text-primary)' }}>
                Watchlist Burn-Down Velocity
              </h3>
            </div>
            {(burnDownData.genres.fastest || burnDownData.decades.fastest) && (
              <span style={{
                fontSize: '11px',
                fontWeight: '700',
                color: '#10b981',
                background: 'rgba(16, 185, 129, 0.12)',
                padding: '3px 8px',
                borderRadius: 'var(--radius-full)'
              }}>
                Fastest: {(burnDownData.genres.fastest?.pctCleared ?? -1) >= (burnDownData.decades.fastest?.pctCleared ?? -1)
                  ? `${burnDownData.genres.fastest.name} (${burnDownData.genres.fastest.pctCleared}%)`
                  : `${burnDownData.decades.fastest.name} (${burnDownData.decades.fastest.pctCleared}%)`}
              </span>
            )}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '16px' }}>
            {[
              { label: 'Top Genres', data: burnDownData.genres, kind: 'genre' },
              { label: 'Top Decades', data: burnDownData.decades, kind: 'decade' }
            ].map(section => (
              <div key={section.label}>
                <div style={{ fontSize: '11px', fontWeight: '700', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '10px' }}>
                  {section.label}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {section.data.items.map(item => {
                    const isFastest = section.data.fastest?.name === item.name;
                    return (
                      <div
                        key={item.name}
                        onClick={() => onNavigateWatchlist && onNavigateWatchlist({ [section.kind]: item.name })}
                        style={{ cursor: onNavigateWatchlist ? 'pointer' : 'default' }}
                        title={onNavigateWatchlist ? `View ${item.name} in Watchlist` : undefined}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', marginBottom: '4px' }}>
                          <span style={{ fontWeight: isFastest ? '800' : '600', color: isFastest ? '#10b981' : 'var(--text-primary)' }}>
                            {item.name}
                          </span>
                          <span style={{ color: 'var(--text-secondary)', fontSize: '11px' }}>
                            {item.watched}/{item.total} ({item.pctCleared}% cleared)
                          </span>
                        </div>
                        <div style={{
                          height: '6px',
                          borderRadius: 'var(--radius-full)',
                          background: '#0e121a',
                          overflow: 'hidden',
                          border: '1px solid var(--border-subtle)'
                        }}>
                          <div style={{
                            width: `${item.pctCleared}%`,
                            height: '100%',
                            background: isFastest ? '#10b981' : 'var(--accent-ruby)',
                            borderRadius: 'var(--radius-full)',
                            transition: 'width 0.3s ease'
                          }} />
                        </div>
                      </div>
                    );
                  })}
                </div>

              </div>
            ))}
          </div>
        </div>
      </div>
      {/* =========================================================
          7C. YOU VS TMDB & COUNTRIES / LANGUAGES
          ========================================================= */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))',
        gap: '20px',
        marginBottom: '24px'
      }}>
        {/* Card 3: You vs TMDB Rating Delta */}
        <div style={{
          background: '#141a24',
          border: '1px solid var(--border-subtle)',
          borderRadius: 'var(--radius-md)',
          padding: '22px'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Compass size={16} color="var(--accent-cyan)" />
              <h3 style={{ fontSize: '15px', fontWeight: '800', color: 'var(--text-primary)' }}>
                You vs TMDB
              </h3>
            </div>
            <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
              {youVsTmdb.count} {youVsTmdb.count === 1 ? 'film' : 'films'} rated
            </span>
          </div>

          {youVsTmdb.count === 0 ? (
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', padding: '12px 0' }}>
              Rate more logged films to compare your scores against TMDb consensus.
            </p>
          ) : (
            <>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginBottom: '16px' }}>
                <span style={{
                  fontSize: '28px',
                  fontWeight: '900',
                  color: youVsTmdb.avgDelta >= 0 ? '#10b981' : '#fb3640'
                }}>
                  {youVsTmdb.avgDelta >= 0 ? '+' : ''}{youVsTmdb.avgDelta?.toFixed(2)}
                </span>
                <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                  avg delta vs TMDb (5-pt scale) across {youVsTmdb.count} films
                </span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                <div>
                  <div style={{ fontSize: '11px', fontWeight: '800', color: '#10b981', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '8px' }}>
                    You rate higher
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {youVsTmdb.topLikes.map((r, i) => (
                      <div key={`like-${i}`} style={{ fontSize: '12px' }}>
                        <div style={{ fontWeight: '700', color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {r.name} {r.year ? <span style={{ color: 'var(--text-muted)', fontWeight: '500' }}>({r.year})</span> : null}
                        </div>
                        <div style={{ color: 'var(--text-secondary)' }}>
                          You {r.user.toFixed(1)}★ · TMDB {r.tmdb.toFixed(1)}★ · <span style={{ color: '#10b981', fontWeight: '700' }}>+{r.delta.toFixed(1)}</span>
                        </div>
                      </div>
                    ))}
                    {youVsTmdb.topLikes.length === 0 && <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>None</span>}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '11px', fontWeight: '800', color: '#fb3640', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '8px' }}>
                    TMDB rates higher
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {youVsTmdb.topDislikes.map((r, i) => (
                      <div key={`dis-${i}`} style={{ fontSize: '12px' }}>
                        <div style={{ fontWeight: '700', color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {r.name} {r.year ? <span style={{ color: 'var(--text-muted)', fontWeight: '500' }}>({r.year})</span> : null}
                        </div>
                        <div style={{ color: 'var(--text-secondary)' }}>
                          You {r.user.toFixed(1)}★ · TMDB {r.tmdb.toFixed(1)}★ · <span style={{ color: '#fb3640', fontWeight: '700' }}>{r.delta.toFixed(1)}</span>
                        </div>
                      </div>
                    ))}
                    {youVsTmdb.topDislikes.length === 0 && <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>None</span>}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Card 4: Countries & Languages */}
        <div style={{
          background: '#141a24',
          border: '1px solid var(--border-subtle)',
          borderRadius: 'var(--radius-md)',
          padding: '22px'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px', flexWrap: 'wrap', gap: '8px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Globe size={16} color="var(--accent-gold)" />
              <h3 style={{ fontSize: '15px', fontWeight: '800', color: 'var(--text-primary)' }}>
                Countries & Languages
              </h3>
            </div>
            {(originStats.countries.length === 0 && originStats.languages.length === 0) && (
              <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                Metadata pending — keep watching to hydrate titles
              </span>
            )}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
            <div>
              <div style={{ fontSize: '11px', fontWeight: '800', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '10px', display: 'flex', alignItems: 'center', gap: '5px' }}>
                <Globe size={12} /> Origin Countries
              </div>
              {originStats.countries.length === 0 ? (
                <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>No country data yet.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {originStats.countries.map((c, i) => {
                    const maxCount = originStats.countries[0]?.count || 1;
                    return (
                      <div key={c.name}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', marginBottom: '3px' }}>
                          <span style={{ fontWeight: i === 0 ? '800' : '600', color: 'var(--text-primary)' }}>{c.name}</span>
                          <span style={{ color: 'var(--text-secondary)' }}>{c.count}</span>
                        </div>
                        <div style={{ height: '4px', borderRadius: 'var(--radius-full)', background: '#0e121a', overflow: 'hidden' }}>
                          <div style={{ width: `${Math.max(8, (c.count / maxCount) * 100)}%`, height: '100%', background: 'var(--accent-gold)', borderRadius: 'var(--radius-full)' }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
            <div>
              <div style={{ fontSize: '11px', fontWeight: '800', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '10px', display: 'flex', alignItems: 'center', gap: '5px' }}>
                <Languages size={12} /> Languages
              </div>
              {originStats.languages.length === 0 ? (
                <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>No language data yet.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {originStats.languages.map((l, i) => {
                    const maxCount = originStats.languages[0]?.count || 1;
                    return (
                      <div key={l.name}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', marginBottom: '3px' }}>
                          <span style={{ fontWeight: i === 0 ? '800' : '600', color: 'var(--text-primary)' }}>{l.name}</span>
                          <span style={{ color: 'var(--text-secondary)' }}>{l.count}</span>
                        </div>
                        <div style={{ height: '4px', borderRadius: 'var(--radius-full)', background: '#0e121a', overflow: 'hidden' }}>
                          <div style={{ width: `${Math.max(8, (l.count / maxCount) * 100)}%`, height: '100%', background: 'var(--accent-cyan)', borderRadius: 'var(--radius-full)' }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* =========================================================
          8. UNIVERSAL CLICK-TO-DRILL-DOWN MODAL
          ========================================================= */}
      {drillDown.isOpen && createPortal(
        <div className="modal-backdrop" onClick={closeDrillDown}>
          <div
            className="modal-content"
            style={{ width: '1080px', maxWidth: '95vw', maxHeight: '88vh', display: 'flex', flexDirection: 'column' }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div style={{
              display: 'flex',
              alignItems: 'flex-start',
              justifyContent: 'space-between',
              marginBottom: '20px',
              borderBottom: '1px solid var(--border-subtle)',
              paddingBottom: '16px'
            }}>
              <div>
                <h2 style={{ fontSize: '24px', fontWeight: '900', color: '#ffffff', letterSpacing: '-0.02em' }}>
                  {drillDown.title}
                </h2>
                <p style={{ color: 'var(--text-secondary)', fontSize: '13px', marginTop: '3px' }}>
                  {drillDown.subtitle}
                </p>
              </div>

              <button
                onClick={closeDrillDown}
                style={{
                  background: 'rgba(255, 255, 255, 0.06)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: '50%',
                  width: '36px',
                  height: '36px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--text-secondary)',
                  cursor: 'pointer',
                  transition: 'all var(--transition-fast)'
                }}
                onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(251, 54, 64, 0.2)'; e.currentTarget.style.color = '#ffffff'; }}
                onMouseLeave={(e) => { e.currentTarget.style.background = 'rgba(255, 255, 255, 0.06)'; e.currentTarget.style.color = 'var(--text-secondary)'; }}
              >
                <X size={18} />
              </button>
            </div>

            {/* Modal Body: Full-Bleed Gap-Free Poster Grid */}
            <div style={{ flex: 1, overflowY: 'auto', paddingRight: '4px' }}>
              <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))',
                gap: '18px'
              }}>
                {drillDown.films.map((film, idx) => (
                  <MovieCard
                    key={film.id || `${film.name || film.Name}-${idx}`}
                    movie={film}
                    onSelect={(f) => {
                      closeDrillDown();
                      if (onSelectMovie) onSelectMovie(f);
                    }}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
