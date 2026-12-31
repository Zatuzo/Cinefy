// src/views/HomeView.jsx
import React, { useState, useEffect, useMemo, useRef } from 'react';
import MovieCard from '../components/MovieCard';
import PosterImage from '../components/PosterImage';
import { fetchMovieMetadataByName, fetchMovieDetailsById } from '../services/tmdb';
import { ChevronRight, ChevronLeft, Sparkles, Dices, Plus, Bookmark, Compass, TrendingUp, Star, Film, RefreshCw, Play, X } from 'lucide-react';

// Deterministic daily index based on date string (YYYY-MM-DD)
function getDailyIndex(length) {
  if (!length || length <= 0) return 0;
  const today = new Date().toISOString().slice(0, 10);
  let hash = 0;
  for (let i = 0; i < today.length; i++) {
    hash = ((hash << 5) - hash) + today.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash) % length;
}

// 1. Reusable Scrollable Media Rail with Floating Arrow Navigation
function ScrollableRail({ children }) {
  const railRef = useRef(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const checkScrollability = () => {
    if (!railRef.current) return;
    const { scrollLeft, scrollWidth, clientWidth } = railRef.current;
    setCanScrollLeft(scrollLeft > 10);
    setCanScrollRight(scrollLeft + clientWidth < scrollWidth - 10);
  };

  useEffect(() => {
    checkScrollability();
    const currentRail = railRef.current;
    if (currentRail) {
      currentRail.addEventListener('scroll', checkScrollability);
      window.addEventListener('resize', checkScrollability);
    }
    return () => {
      if (currentRail) {
        currentRail.removeEventListener('scroll', checkScrollability);
      }
      window.removeEventListener('resize', checkScrollability);
    };
  }, [children]);

  const handleScroll = (direction) => {
    if (!railRef.current) return;
    const scrollAmount = 600; // Scroll ~3-4 cards
    railRef.current.scrollBy({
      left: direction === 'left' ? -scrollAmount : scrollAmount,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
    });
  };

  return (
    <div className="rail-wrapper">
      {canScrollLeft && (
        <button
          className="rail-arrow-btn left"
          onClick={() => handleScroll('left')}
          aria-label="Scroll Left"
        >
          <ChevronLeft size={20} />
        </button>
      )}

      <div className="media-rail" ref={railRef}>
        {children}
      </div>

      {canScrollRight && (
        <button
          className="rail-arrow-btn right"
          onClick={() => handleScroll('right')}
          aria-label="Scroll Right"
        >
          <ChevronRight size={20} />
        </button>
      )}
    </div>
  );
}

function toW780Backdrop(urlOrPath) {
  if (!urlOrPath) return null;
  if (urlOrPath.startsWith('http')) {
    return urlOrPath.replace(/\/t\/p\/w\d+\//, '/t/p/w780/');
  }
  return `https://image.tmdb.org/t/p/w780${urlOrPath.startsWith('/') ? '' : '/'}${urlOrPath}`;
}

function formatMinutesCompact(mins) {
  const m = Math.max(0, Math.floor(mins));
  if (m >= 60) {
    const h = Math.floor(m / 60);
    const rem = m % 60;
    return rem > 0 ? `${h}h ${rem}m` : `${h}h`;
  }
  return `${m}m`;
}

function RailExpandCard({
  movie,
  onSelect,
  progressPct = null,
  remainingLabel = null,
  isLandscape = false,
  showSubtitleMeta = false,
  onDismiss = null
}) {
  const [meta, setMeta] = useState(null);
  const hoverTimerRef = useRef(null);
  const metadataRequestRef = useRef(null);

  const title = movie.title || movie.name || movie.Name || 'Untitled';
  const year = movie.year || movie.Year || (movie.release_date ? parseInt(movie.release_date.split('-')[0], 10) : null);
  const rawUserRating = movie.rating ?? movie.Rating ?? null;
  const userRating = rawUserRating !== null && rawUserRating !== '' && Number.isFinite(Number(rawUserRating)) && Number(rawUserRating) > 0
    ? Number(rawUserRating)
    : null;
  const posterUrl = movie.poster || movie.posterUrl || (movie.poster_path ? `https://image.tmdb.org/t/p/w500${movie.poster_path}` : null);
  const rawBackdrop = movie.backdrop_path || movie.backdrop || movie.backdropUrl || meta?.backdrop || null;
  const backdropUrl = toW780Backdrop(rawBackdrop) || posterUrl;
  const runtimeVal = movie.runtime || movie.Runtime || meta?.runtime || null;
  const rawGenre = movie.genre || movie.Genre || meta?.genre || '';
  const primaryGenre = rawGenre
    ? rawGenre.split(',').map((s) => s.trim()).filter((s) => s && s !== 'Cinema')[0]
    : null;
  const hoverMetaLine = [
    runtimeVal ? formatMinutesCompact(Number(runtimeVal)) : null,
    primaryGenre
  ].filter(Boolean).join(' · ') || (year ? String(year) : null);

  useEffect(() => {
    return () => {
      if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
      metadataRequestRef.current?.abort();
    };
  }, []);

  const handleMouseEnter = () => {
    if (typeof window !== 'undefined' && window.matchMedia && !window.matchMedia('(hover: hover)').matches) {
      return;
    }
    if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
    hoverTimerRef.current = setTimeout(async () => {
      if (!meta && (!runtimeVal || !primaryGenre)) {
        const controller = new AbortController();
        metadataRequestRef.current = controller;
        try {
          const tmdbId = movie.tmdbId || movie.id;
          const fetched = tmdbId && Number.isFinite(Number(tmdbId))
            ? await fetchMovieDetailsById(Number(tmdbId), { signal: controller.signal })
            : await fetchMovieMetadataByName(title, year, { signal: controller.signal });
          if (!controller.signal.aborted && fetched) setMeta(fetched);
        } catch {
          // ignore metadata fetch errors
        } finally {
          if (metadataRequestRef.current === controller) metadataRequestRef.current = null;
        }
      }
    }, 250);
  };

  const handleMouseLeave = () => {
    if (hoverTimerRef.current) {
      clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    metadataRequestRef.current?.abort();
    metadataRequestRef.current = null;
  };

  const buildPayload = (autoPlay = false) => ({
    ...movie,
    ...(meta || {}),
    title,
    name: title,
    year,
    poster: posterUrl,
    posterUrl,
    backdrop: backdropUrl,
    ...(autoPlay ? { autoPlay: true } : {})
  });

  return (
    <div
      className={`rail-expand-card${isLandscape ? ' rail-expand-card--landscape' : ''}`}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onClick={() => {
        if (hoverTimerRef.current) {
          clearTimeout(hoverTimerRef.current);
          hoverTimerRef.current = null;
        }
        onSelect && onSelect(buildPayload(progressPct !== null));
      }}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect && onSelect(buildPayload(progressPct !== null));
        }
      }}
    >
      <div className="rail-expand-media">
        <div className="rail-expand-poster">
          <PosterImage src={posterUrl} name={title} year={year} />
        </div>
        {isLandscape && backdropUrl && (
          <img
            className="rail-expand-backdrop"
            src={backdropUrl}
            alt={title}
            loading="lazy"
          />
        )}

        {progressPct !== null && (
          <>
            <div className="continue-watching-play-badge">
              <Play size={12} fill="currentColor" />
            </div>
            {remainingLabel && (
              <div className="continue-watching-remaining">{remainingLabel}</div>
            )}
            <div className="continue-watching-progress-track">
              <div className="continue-watching-progress-fill" style={{ width: `${progressPct > 0 ? Math.max(progressPct, 4) : 0}%` }} />
            </div>
          </>
        )}

        {onDismiss && (
          <button
            type="button"
            className="rail-expand-dismiss"
            aria-label={`Remove ${title} from Continue Watching`}
            title="Remove from Continue Watching"
            onClick={(e) => {
              e.stopPropagation();
              onDismiss(movie);
            }}
          >
            <X size={11} strokeWidth={2.5} />
          </button>
        )}

        <div className="rail-expand-overlay">
          {hoverMetaLine && (
            <div className="rail-expand-meta-line">{hoverMetaLine}</div>
          )}
          <div className="rail-expand-actions">
            <button
              type="button"
              className="rail-expand-btn primary"
              onClick={(e) => {
                e.stopPropagation();
                onSelect && onSelect(buildPayload(true));
              }}
            >
              <Play size={11} fill="currentColor" />
              <span>Watch</span>
            </button>
            <button
              type="button"
              className="rail-expand-btn secondary"
              onClick={(e) => {
                e.stopPropagation();
                onSelect && onSelect(buildPayload(false));
              }}
            >
              <span>Details</span>
            </button>
          </div>
        </div>
      </div>
      <div className="rail-expand-caption">{title}</div>
      {showSubtitleMeta && (year || userRating) && (
        <div className="rail-expand-caption-sub">
          {year && <span>{year}</span>}
          {year && userRating && <span>•</span>}
          {userRating && (
            <span className="rail-expand-caption-rating">★ {Number(userRating).toFixed(1)}</span>
          )}
        </div>
      )}
    </div>
  );
}

export default function HomeView({
  diary = [],
  watchlist = [],
  totalWatchedCount,
  libraryMode = 'demo',
  onOpenUpload,
  onLoadDemoProfile,
  onClearLocalData,
  onSelectMovie,
  onNavigate
}) {
  // Daily Watchlist Spotlight State
  const initialIndex = useMemo(() => getDailyIndex(watchlist.length), [watchlist.length]);
  const [dailyIndex, setDailyIndex] = useState(initialIndex);

  const dailyFilm = watchlist[dailyIndex] || watchlist[0] || null;
  const [dailyBackdrop, setDailyBackdrop] = useState(dailyFilm?.backdrop || dailyFilm?.backdropUrl || null);
  const [spotlightMeta, setSpotlightMeta] = useState(null);

  // Fetch Full TMDb Metadata (Synopsis, Director, Genres, Poster, Backdrop) for Spotlight Film
  useEffect(() => {
    setDailyBackdrop(dailyFilm?.backdrop || dailyFilm?.backdropUrl || null);
    setSpotlightMeta(null);
    if (!dailyFilm) {
      return;
    }
    const name = dailyFilm.name || dailyFilm.Name || dailyFilm.title;
    const year = dailyFilm.year || dailyFilm.Year;
    if (name) {
      const controller = new AbortController();
      fetchMovieMetadataByName(name, year, { signal: controller.signal }).then(meta => {
        if (!controller.signal.aborted && meta) {
          setSpotlightMeta(meta);
          if (meta.backdrop) {
            setDailyBackdrop(meta.backdrop);
          }
        }
      }).catch(() => {});
      return () => controller.abort();
    }
  }, [dailyFilm]);

  const handleShuffleDaily = () => {
    if (watchlist.length <= 1) return;
    let nextIdx = Math.floor(Math.random() * watchlist.length);
    if (nextIdx === dailyIndex) {
      nextIdx = (nextIdx + 1) % watchlist.length;
    }
    setDailyIndex(nextIdx);
  };

  // Recent logs - Preview of top 8 unique films (sorted descending by date)
  const recentFilms = useMemo(() => {
    const sorted = [...diary].sort((a, b) => {
      const dateA = new Date(a.date || a.Watched_Date || a.Date || 0);
      const dateB = new Date(b.date || b.Watched_Date || b.Date || 0);
      return dateB - dateA;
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
    return unique.slice(0, 12);
  }, [diary]);

  // Continue Watching Rail - read cinefy_continue_watching, filter >= 90% or already logged
  const [continueWatchingVersion, setContinueWatchingVersion] = useState(0);
  useEffect(() => {
    const refresh = () => setContinueWatchingVersion((v) => v + 1);
    window.addEventListener('cinefy:continue-watching-updated', refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener('cinefy:continue-watching-updated', refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);

  const continueWatchingItems = useMemo(() => {
    try {
      const raw = JSON.parse(localStorage.getItem('cinefy_continue_watching') || '[]');
      if (!Array.isArray(raw)) return [];
      const loggedTitles = new Set(
        (diary || []).map((d) => (d.name || d.title || d.Name || '').toLowerCase().trim()).filter(Boolean)
      );
      const loggedIds = new Set(
        (diary || []).map((d) => Number(d.tmdbId || d.id)).filter((n) => Number.isFinite(n) && n > 0)
      );
      const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
      return raw.filter((item) => {
        if (!item || !item.id) return false;
        const pct = item.durationSeconds > 0 ? item.progressSeconds / item.durationSeconds : 0;
        if (pct >= 0.9) return false;
        const t = (item.title || '').toLowerCase().trim();
        if (loggedIds.has(Number(item.id)) || (t && loggedTitles.has(t))) return false;
        const updated = Date.parse(item.updatedAt || '');
        if (Number.isFinite(updated) && updated < thirtyDaysAgo) return false;
        return true;
      });
    } catch {
      return [];
    }
  }, [diary, continueWatchingVersion]);

  const handleDismissContinueWatching = (item) => {
    try {
      const raw = JSON.parse(localStorage.getItem('cinefy_continue_watching') || '[]');
      const list = Array.isArray(raw) ? raw.filter((entry) => Number(entry?.id) !== Number(item?.id)) : [];
      localStorage.setItem('cinefy_continue_watching', JSON.stringify(list));
      window.dispatchEvent(new Event('cinefy:continue-watching-updated'));
    } catch {
      // ignore storage errors
    }
  };

  // 5-Star Masterpieces - Preview of top unique strictly 5.0 rating films
  const topRatedFilms = useMemo(() => {
    const perfectFilms = diary.filter(f => Number(f.rating || f.Rating) === 5);
    const seen = new Set();
    const unique = [];
    for (const film of perfectFilms) {
      const title = (film.name || film.title || film.Name || '').toLowerCase().trim();
      const year = film.year || film.Year || '';
      const key = `${title}_${year}`;
      if (!seen.has(key) && !seen.has(title)) {
        seen.add(key);
        seen.add(title);
        unique.push(film);
      }
    }
    return unique.slice(0, 12);
  }, [diary]);

  // Watchlist Queue - Dynamic randomized selection of unwatched gems with refresh capability
  const [watchlistSeed, setWatchlistSeed] = useState(0);
  const [isRefreshingWatchlist, setIsRefreshingWatchlist] = useState(false);

  const watchlistQueue = useMemo(() => {
    const seen = new Set();
    const unique = [];
    for (const film of (watchlist || [])) {
      const title = (film.name || film.title || film.Name || '').toLowerCase().trim();
      const year = film.year || film.Year || '';
      const key = `${title}_${year}`;
      if (!seen.has(key) && !seen.has(title)) {
        seen.add(key);
        seen.add(title);
        unique.push(film);
      }
    }

    if (unique.length <= 12) {
      return unique;
    }

    // Seeded Fisher-Yates shuffle for deterministic, pure memoization
    const shuffled = [...unique];
    let seed = watchlistSeed + 1;
    const pseudoRandom = () => {
      seed = (seed * 9301 + 49297) % 233280;
      return seed / 233280;
    };
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(pseudoRandom() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled.slice(0, 12);
  }, [watchlist, watchlistSeed]);

  const handleRefreshWatchlist = () => {
    setIsRefreshingWatchlist(true);
    setWatchlistSeed(prev => prev + 1);
    setTimeout(() => {
      setIsRefreshingWatchlist(false);
    }, 450);
  };

  // 2. Taste Intelligence Micro-Ribbon Calculations
  const monthlyMetrics = useMemo(() => {
    if (diary.length === 0) return null;

    const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const now = new Date();
    const currentYearMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const currentMonthName = monthNames[now.getMonth()] || 'This Month';

    // Sort diary descending to find latest logged month
    const sorted = [...diary].sort((a, b) => {
      const da = new Date(a.date || a.Watched_Date || a.Date || 0);
      const db = new Date(b.date || b.Watched_Date || b.Date || 0);
      return db - da;
    });

    const thisMonthFilms = diary.filter(f => {
      const d = f.date || f.Watched_Date || f.Date || '';
      return d.startsWith(currentYearMonth);
    });

    // If current calendar month has films, display current month pace; else display latest active month
    let paceMonthLabel = currentMonthName;
    let paceYearMonth = currentYearMonth;
    let velocity = thisMonthFilms.length;

    if (velocity === 0 && sorted.length > 0 && sorted[0]?.date) {
      const latestMonthStr = (sorted[0].date || '').slice(0, 7);
      if (latestMonthStr && latestMonthStr.length >= 7) {
        const [lYear, lMonth] = latestMonthStr.split('-');
        const lMonthIdx = parseInt(lMonth, 10) - 1;
        const lMonthName = monthNames[lMonthIdx];
        if (lMonthName) {
          paceMonthLabel = lMonthName;
          paceYearMonth = latestMonthStr;
          velocity = diary.filter(f => (f.date || f.Watched_Date || f.Date || '').startsWith(latestMonthStr)).length;
        }
      }
    }

    // Previous month comparison: same day-of-month window (e.g., Dec 1–21 vs Nov 1–21)
    const getFilmDate = (f) => {
      const raw = f.date || f.Watched_Date || f.Date || '';
      const t = new Date(raw);
      return Number.isNaN(t.getTime()) ? null : t;
    };
    const [pYear, pMonth] = paceYearMonth.split('-').map(Number);
    const paceDayCap = paceYearMonth === currentYearMonth
      ? now.getDate()
      : new Date(pYear, pMonth, 0).getDate();
    const prevMonthLastDay = new Date(pYear, pMonth - 1, 0).getDate();
    const prevDayCap = Math.min(paceDayCap, prevMonthLastDay);
    const prevMonthCount = diary.filter((f) => {
      const t = getFilmDate(f);
      return t && t.getFullYear() === pYear && (t.getMonth() + 1) === (pMonth - 1) && t.getDate() <= prevDayCap;
    }).length;
    const monthDelta = velocity - prevMonthCount;
    const monthDeltaLabel = monthDelta > 0
      ? `+${monthDelta} vs same days last month`
      : monthDelta < 0
        ? `${monthDelta} vs same days last month`
        : 'Same pace as last month';

    // Calculate overall library-wide average rating
    const ratedFilms = diary.filter(f => f.rating !== undefined && f.rating !== null && f.rating !== '');
    const avgRating = ratedFilms.length > 0
      ? (ratedFilms.reduce((acc, f) => acc + Number(f.rating || f.Rating), 0) / ratedFilms.length).toFixed(2)
      : null;

    // Calculate library-wide top genres
    const genreCounts = {};
    diary.forEach(f => {
      const g = f.genre || f.Genre;
      if (g) {
        g.split(',').map(s => s.trim()).filter(s => s && s !== 'Cinema').forEach(genre => {
          genreCounts[genre] = (genreCounts[genre] || 0) + 1;
        });
      }
    });
    const sortedGenres = Object.keys(genreCounts).sort((a, b) => genreCounts[b] - genreCounts[a]);
    const topGenreKey = sortedGenres[0] || null;
    const topGenre = sortedGenres.slice(0, 2).join(' & ') || 'Cinema';

    // Count only the pace month's films matching the top genre
    const paceMonthFilms = paceYearMonth === currentYearMonth
      ? thisMonthFilms
      : diary.filter(f => (f.date || f.Watched_Date || f.Date || '').startsWith(paceYearMonth));
    const topGenreMonthCount = topGenreKey
      ? paceMonthFilms.filter(f => {
          const g = (f.genre || f.Genre || '').toLowerCase();
          return g.split(',').map(s => s.trim().toLowerCase()).includes(topGenreKey.toLowerCase());
        }).length
      : 0;

    return {
      monthName: paceMonthLabel,
      velocity,
      monthDeltaLabel,
      thisMonthCount: thisMonthFilms.length,
      avgRating,
      ratedCount: ratedFilms.length,
      topGenre,
      topGenreMonthCount
    };
  }, [diary]);

  return (
    <div>
      {libraryMode !== 'user' && (
        <div className="onboarding-banner">
          <div className="onboarding-banner-text">
            <span className="onboarding-banner-badge">
              {libraryMode === 'demo' ? 'Demo Preview' : 'Empty Library'}
            </span>
            <span>
              {libraryMode === 'demo'
                ? 'Exploring a sample Letterboxd diary & watchlist.'
                : 'Start logging films or import your Letterboxd export.'}
            </span>
          </div>
          <div className="onboarding-banner-actions">
            {onOpenUpload && (
              <button
                type="button"
                className="onboarding-btn-primary"
                onClick={onOpenUpload}
              >
                Import Letterboxd CSV
              </button>
            )}
            {libraryMode === 'demo' && onClearLocalData && (
              <button
                type="button"
                className="onboarding-btn-secondary"
                onClick={onClearLocalData}
              >
                Start Fresh
              </button>
            )}
            {libraryMode === 'empty' && onLoadDemoProfile && (
              <button
                type="button"
                className="onboarding-btn-secondary"
                onClick={onLoadDemoProfile}
              >
                Load Demo Diary
              </button>
            )}
          </div>
        </div>
      )}

      {/* 1. Daily Watchlist Spotlight Hero Section */}
      {dailyFilm ? (() => {
        const filmTitle = spotlightMeta?.title || dailyFilm.name || dailyFilm.Name || dailyFilm.title;
        const filmYear = spotlightMeta?.year || dailyFilm.year || dailyFilm.Year;
        const filmPoster = spotlightMeta?.poster || dailyFilm.poster || dailyFilm.Poster;
        const filmDirector = spotlightMeta?.director || dailyFilm.director || dailyFilm.Director;
        const rawGenre = spotlightMeta?.genre || dailyFilm.genre || dailyFilm.Genre || '';
        const genreList = spotlightMeta?.genres || (rawGenre ? rawGenre.split(',').map(g => g.trim()).filter(g => g && g !== 'Cinema') : []);
        const runtime = spotlightMeta?.runtime || dailyFilm.runtime || dailyFilm.Runtime;
        const overview = spotlightMeta?.overview || dailyFilm.overview || dailyFilm.Overview;
        const heroBgSrc = dailyBackdrop || filmPoster;
        const isPosterFallback = !dailyBackdrop && Boolean(filmPoster);

        return (
          <div className="spotlight-card">
            {/* Cinematic Right-Anchored Movie Backdrop (or blurred poster fallback) */}
            {heroBgSrc && (
              <img
                src={heroBgSrc}
                alt=""
                aria-hidden="true"
                className={`spotlight-backdrop-bg${isPosterFallback ? ' is-poster-fallback' : ''}`}
              />
            )}

            {/* Dark Gradient Overlay Fading from Left (Dark) to Right (Transparent) */}
            <div className="spotlight-gradient-overlay" />

            {/* Large Movie Poster with Depth & Hover Elevation */}
            <div
              className="spotlight-poster-wrap"
              onClick={() => onSelectMovie({ ...dailyFilm, ...spotlightMeta })}
            >
              <PosterImage
                src={filmPoster}
                name={filmTitle}
                year={filmYear}
                className="poster-img"
              />
            </div>

            {/* Film Details & Actions */}
            <div className="spotlight-content">
              {/* Top Block: Tag, Title, Enriched Meta Row, High-Contrast Synopsis */}
              <div>
                <div
                  className="spotlight-tag-row"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    color: 'var(--accent-ruby)',
                    fontSize: '11px',
                    fontWeight: '800',
                    letterSpacing: '0.08em',
                    textTransform: 'uppercase',
                    marginBottom: '4px'
                  }}
                >
                  <Sparkles size={13} />
                  <span>Recommended from your Watchlist today</span>
                </div>

                <h2
                  style={{
                    fontSize: '24px',
                    fontWeight: '900',
                    color: '#ffffff',
                    letterSpacing: '-0.02em',
                    marginBottom: '6px',
                    cursor: 'pointer'
                  }}
                  onClick={() => onSelectMovie({ ...dailyFilm, ...spotlightMeta })}
                >
                  {filmTitle}
                </h2>

                {/* Enriched Metadata Row */}
                <div
                  className="spotlight-meta-row"
                  style={{
                    fontSize: '13px',
                    color: 'var(--text-secondary)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    flexWrap: 'wrap',
                    marginBottom: '10px'
                  }}
                >
                  <span style={{ fontWeight: '800', color: '#ffffff' }}>
                    {filmYear || 'N/A'}
                  </span>

                  {runtime && (
                    <>
                      <span>•</span>
                      <span>{runtime}m</span>
                    </>
                  )}

                  {filmDirector && filmDirector !== 'Unknown Director' && filmDirector !== 'Auteur' && (
                    <>
                      <span>•</span>
                      <span>Dir. {filmDirector.split(',')[0]}</span>
                    </>
                  )}

                  {genreList.length > 0 && (
                    <div className="spotlight-genres-row" style={{ display: 'inline-flex', gap: '5px', flexWrap: 'wrap' }}>
                      {genreList.map((g, idx) => (
                        <span
                          key={idx}
                          style={{
                            background: 'rgba(255, 255, 255, 0.06)',
                            border: '1px solid rgba(255, 255, 255, 0.09)',
                            padding: '2px 8px',
                            borderRadius: '4px',
                            fontSize: '11px',
                            fontWeight: '600',
                            color: '#e2e8f0'
                          }}
                        >
                          {g}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* High Contrast Synopsis */}
                {overview && (
                  <p
                    className="spotlight-synopsis"
                    style={{
                      fontSize: '13.5px',
                      color: '#cbd5e1',
                      lineHeight: '1.6',
                      maxWidth: '720px',
                      display: '-webkit-box',
                      WebkitLineClamp: 3,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis'
                    }}
                  >
                    {overview}
                  </p>
                )}
              </div>

              {/* Bottom Block: Action Buttons */}
              <div className="spotlight-actions">
                <button
                  className="btn-primary"
                  onClick={() => onSelectMovie({ ...dailyFilm, ...spotlightMeta })}
                >
                  <Play size={15} fill="currentColor" />
                  <span>Watch / Details</span>
                </button>

                <button
                  className="btn-secondary"
                  onClick={() => onSelectMovie(dailyFilm)}
                >
                  <Plus size={15} strokeWidth={2.5} />
                  <span>Log Film</span>
                </button>

                <button
                  className="btn-secondary"
                  onClick={handleShuffleDaily}
                  title="Discover another random film from your watchlist"
                >
                  <Dices size={15} />
                  <span>Pick Another</span>
                </button>
              </div>
            </div>
          </div>
        );
      })() : (
        /* Zero-State for Empty Watchlist */
        <div className="empty-state-card" style={{ marginBottom: '28px' }}>
          <Bookmark size={32} style={{ color: 'var(--accent-cyan)' }} />
          <h3 style={{ fontSize: '18px', fontWeight: '800', color: '#ffffff' }}>Your Watchlist is empty</h3>
          <p style={{ fontSize: '13px', color: 'var(--text-secondary)', maxWidth: '440px', lineHeight: '1.5' }}>
            Queue films from your backlog or use discovery mixes to queue your next favorite cinema screening.
          </p>
          <button className="btn-primary" onClick={() => onNavigate('watchlist')} style={{ marginTop: '8px' }}>
            <Bookmark size={15} />
            <span>Open Watchlist</span>
          </button>
        </div>
      )}

      {/* 2. Taste Intelligence Micro-Ribbon */}
      {monthlyMetrics && (
        <div className="taste-ribbon">
          <div
            className="taste-ribbon-tile"
            style={{ cursor: 'pointer' }}
            onClick={() => onNavigate('analytics')}
            role="button"
            tabIndex={0}
            title={`View all ${monthlyMetrics.velocity} films logged in ${monthlyMetrics.monthName} in Analytics`}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onNavigate('analytics'); } }}
          >
            <div className="taste-ribbon-icon-wrap" style={{ background: 'var(--accent-ruby-subtle)', color: 'var(--accent-ruby)' }}>
              <TrendingUp size={20} />
            </div>
            <div className="taste-ribbon-info">
              <div className="taste-ribbon-label">Monthly Pace ({monthlyMetrics.monthName})</div>
              <div className="taste-ribbon-val" style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span>{monthlyMetrics.velocity} {monthlyMetrics.velocity === 1 ? 'Film' : 'Films'}</span>
                <span style={{ fontSize: '11px', fontWeight: 600, padding: '2px 7px', borderRadius: '999px', background: 'rgba(255, 255, 255, 0.08)', color: 'var(--text-secondary)' }}>
                  {monthlyMetrics.monthDeltaLabel}
                </span>
              </div>
            </div>
          </div>

          <div
            className="taste-ribbon-tile"
            style={{ cursor: 'pointer' }}
            onClick={() => onNavigate('analytics')}
            role="button"
            tabIndex={0}
            title="Inspect rating curves & breakdown in Analytics"
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onNavigate('analytics'); } }}
          >
            <div className="taste-ribbon-icon-wrap" style={{ background: 'var(--accent-gold-subtle)', color: 'var(--accent-gold)' }}>
              <Star size={20} fill="currentColor" />
            </div>
            <div className="taste-ribbon-info">
              <div className="taste-ribbon-label">Diary Avg</div>
              <div className="taste-ribbon-val" style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span>{monthlyMetrics.avgRating ? `${monthlyMetrics.avgRating}★` : 'Unrated'}</span>
                {monthlyMetrics.ratedCount > 0 && (
                  <span style={{ fontSize: '11px', fontWeight: 600, padding: '2px 7px', borderRadius: '999px', background: 'rgba(255, 255, 255, 0.08)', color: 'var(--text-secondary)' }}>
                    {monthlyMetrics.ratedCount} rated
                  </span>
                )}
              </div>
            </div>
          </div>

          <div
            className="taste-ribbon-tile"
            style={{ cursor: 'pointer' }}
            onClick={() => onNavigate('analytics')}
            role="button"
            tabIndex={0}
            title={`Explore ${monthlyMetrics.topGenre} breakdown in Analytics`}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onNavigate('analytics'); } }}
          >
            <div className="taste-ribbon-icon-wrap" style={{ background: 'var(--accent-cyan-subtle)', color: 'var(--accent-cyan)' }}>
              <Film size={20} />
            </div>
            <div className="taste-ribbon-info">
              <div className="taste-ribbon-label">Top Genre Focus</div>
              <div className="taste-ribbon-val" style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span>{monthlyMetrics.topGenre}</span>
                <span style={{ fontSize: '11px', fontWeight: 600, padding: '2px 7px', borderRadius: '999px', background: 'rgba(255, 255, 255, 0.08)', color: 'var(--text-secondary)' }}>
                  {monthlyMetrics.topGenreMonthCount} in {monthlyMetrics.monthName}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 3. Recently Logged Film Rail with Scroll Arrows */}
      <div className="section-container">
        <div className="section-header">
          <div>
            <h2 className="section-title">Recently Logged</h2>
            <p className="section-subtitle">
              Latest films added to your viewing diary ({diary.length} Diary Logs{typeof totalWatchedCount === 'number' && totalWatchedCount > diary.length ? ` · ${totalWatchedCount} Total Watched` : ''}).
            </p>
          </div>
          <button
            className="btn-secondary"
            onClick={() => onNavigate('diary')}
          >
            <span>Full Diary</span>
            <ChevronRight size={14} />
          </button>
        </div>

        <ScrollableRail>
          {recentFilms.map(film => (
            <RailExpandCard
              key={film.id || film.name}
              movie={film}
              showSubtitleMeta
              onSelect={onSelectMovie}
            />
          ))}
        </ScrollableRail>
      </div>

      {/* 3.5 Continue Watching Rail */}
      {continueWatchingItems.length > 0 && (
        <div className="section-container">
          <div className="section-header">
            <div>
              <h2 className="section-title">Continue Watching</h2>
              <p className="section-subtitle">Pick up right where you paused.</p>
            </div>
          </div>

          <ScrollableRail>
            {continueWatchingItems.map((item) => {
              const totalSeconds = item.durationSeconds > 0
                ? item.durationSeconds
                : (item.runtime > 0 ? item.runtime * 60 : 0);
              const hasProgress = item.progressSeconds > 0 && totalSeconds > 0;
              const pct = hasProgress
                ? Math.min(100, Math.max(0, Math.round((item.progressSeconds / totalSeconds) * 100)))
                : 0;
              const pausedMins = Math.floor((item.progressSeconds || 0) / 60);
              const totalMins = Math.floor(totalSeconds / 60);
              const leftMins = totalMins > pausedMins ? totalMins - pausedMins : 0;
              const remainingLabel = leftMins > 0
                ? `${formatMinutesCompact(leftMins)} left`
                : null;

              return (
                <RailExpandCard
                  key={item.id}
                  movie={{
                    ...item,
                    tmdbId: item.id,
                    name: item.title
                  }}
                  isLandscape
                  progressPct={pct}
                  remainingLabel={remainingLabel}
                  onSelect={onSelectMovie}
                  onDismiss={handleDismissContinueWatching}
                />
              );
            })}
          </ScrollableRail>
        </div>
      )}

      {/* 4. Watchlist Queue with Scroll Arrows */}
      {watchlistQueue.length > 0 && (
        <div className="section-container">
          <div className="section-header">
            <div>
              <h2 className="section-title">From Your Watchlist</h2>
              <p className="section-subtitle">Unwatched gems queued for your next screening.</p>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <button
                className="btn-secondary"
                onClick={handleRefreshWatchlist}
                title="Shuffle and show new films from your watchlist"
                aria-label="Refresh Watchlist films"
              >
                <RefreshCw
                  size={14}
                  style={{
                    transition: 'transform 0.45s cubic-bezier(0.4, 0, 0.2, 1)',
                    transform: isRefreshingWatchlist ? 'rotate(180deg)' : 'rotate(0deg)'
                  }}
                />
                <span>Refresh</span>
              </button>
              <button
                className="btn-secondary"
                onClick={() => onNavigate('watchlist')}
              >
                <span>Full Watchlist</span>
                <ChevronRight size={14} />
              </button>
            </div>
          </div>

          <ScrollableRail>
            {watchlistQueue.map(film => (
              <RailExpandCard
                key={film.id || film.name}
                movie={film}
                onSelect={onSelectMovie}
              />
            ))}
          </ScrollableRail>
        </div>
      )}

      {/* 6. 5-Star Masterpieces with Scroll Arrows */}
      {topRatedFilms.length > 0 && (
        <div className="section-container">
          <div className="section-header">
            <div>
              <h2 className="section-title">5-Star Masterpieces</h2>
              <p className="section-subtitle">Films awarded a perfect ★ 5.0 rating in your diary.</p>
            </div>
            <button
              className="btn-secondary"
              onClick={() => onNavigate('diary')}
            >
              <span>All Masterpieces</span>
              <ChevronRight size={14} />
            </button>
          </div>

          <ScrollableRail>
            {topRatedFilms.map((film) => (
              <RailExpandCard
                key={film.id || film.name}
                movie={film}
                onSelect={onSelectMovie}
              />
            ))}
          </ScrollableRail>
        </div>
      )}
    </div>
  );
}
