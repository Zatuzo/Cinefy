// src/views/WatchlistView.jsx
import React, { useState, useMemo, useEffect, useRef } from 'react';
import { 
  Bookmark, 
  Search, 
  SlidersHorizontal, 
  LayoutGrid, 
  List, 
  RotateCcw, 
  Trash2, 
  Check, 
  Sparkles,
  Layers,
  Film,
  Dice5,
  X,
  Clock,
  ChevronDown,
  Timer,
  History
} from 'lucide-react';
import MovieCard from '../components/MovieCard';
import PosterImage from '../components/PosterImage';
import RotationBoard from '../components/RotationBoard';
import VirtualizedMovieGrid from '../components/VirtualizedMovieGrid';
import { classifyMovieVibe } from '../services/vibeClassifier';

const QUICK_CHIPS = [
  { id: 'quick_watch', label: 'Quick Watch (< 100m)' },
  { id: '90s_00s', label: '90s–00s' },
  { id: 'classic', label: 'Classic (< 1980)' }
];

const VIBE_OPTIONS = ['kinetic', 'uncanny', 'warm'];
const VIBE_REASONS = {
  kinetic: 'Matched high-tempo genres or action/thriller keywords.',
  uncanny: 'Matched mystery, sci-fi, horror, or surreal cues.',
  warm: 'Matched drama, romance, comedy, or humanist tone.'
};

function hasStreamingProvider(film) {
  return Boolean(
    (Array.isArray(film?.providers) && film.providers.length > 0) ||
    (Array.isArray(film?.watchProviders) && film.watchProviders.length > 0) ||
    (film?.streaming && (Array.isArray(film.streaming) ? film.streaming.length > 0 : Boolean(film.streaming)))
  );
}

// Parse a watchlist "date added" value (ISO date, datetime, or epoch ms) into epoch ms
function parseQueuedDate(value) {
  if (!value) return null;
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value < 1e12 ? value * 1000 : value;
  }
  const str = String(value).trim();
  if (!str) return null;
  if (/^\d{10,13}$/.test(str)) {
    const n = Number(str);
    return n < 1e12 ? n * 1000 : n;
  }
  const t = Date.parse(str);
  return Number.isNaN(t) ? null : t;
}

function getQueuedAgeDays(film) {
  const t = parseQueuedDate(film?.dateAdded || film?.Date || film?.date || film?.addedAt);
  if (!t) return null;
  return Math.max(0, Math.floor((Date.now() - t) / 86400000));
}

function formatAgeFromDays(days) {
  if (days == null) return null;
  if (days < 30) return `${days}d ago`;
  if (days < 365) {
    const months = Math.floor(days / 30);
    return `${months} mo ago`;
  }
  const years = Math.floor(days / 365);
  const remMonths = Math.floor((days % 365) / 30);
  if (years === 0) return `${Math.max(1, months)} mo ago`;
  return remMonths > 0 ? `${years} yr ${remMonths} mo ago` : `${years} yr ago`;
}

const FALLBACK_RUNTIME_MINS = 110;

function getFilmRuntimeMins(film) {
  const n = parseInt(film?.runtime || film?.Runtime || film?.runtime_minutes, 10);
  return Number.isFinite(n) && n > 0 ? n : FALLBACK_RUNTIME_MINS;
}

function isSameFilm(f1, f2) {
  if (!f1 || !f2) return false;
  if (f1.id !== undefined && f2.id !== undefined && f1.id !== null && f2.id !== null) {
    if (String(f1.id) === String(f2.id)) return true;
  }
  const n1 = (f1.name || f1.Name || f1.title || '').trim().toLowerCase();
  const n2 = (f2.name || f2.Name || f2.title || '').trim().toLowerCase();
  if (n1 && n2 && n1 === n2) {
    const y1 = parseInt(f1.year || f1.Year, 10);
    const y2 = parseInt(f2.year || f2.Year, 10);
    if (!y1 || !y2 || y1 === y2) return true;
  }
  return false;
}

export default function WatchlistView({ 
  watchlist = [], 
  diary = [],
  userId,
  onSelectMovie, 
  onRemoveFromWatchlist,
  onQuickLog,
  preset = null
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedGenre, setSelectedGenre] = useState('ALL');
  const [selectedDecade, setSelectedDecade] = useState('ALL');
  const [activeChips, setActiveChips] = useState([]);
  const [sortBy, setSortBy] = useState('DATE_ADDED_DESC');
  const [viewMode, setViewMode] = useState('grid'); // 'grid' | 'table'
  const [isFiltersOpen, setIsFiltersOpen] = useState(false);
  const [visibleCount, setVisibleCount] = useState(60);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState(null);
  const [vibeOverrides, setVibeOverrides] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('cinefy_vibe_overrides') || '{}') || {};
    } catch {
      return {};
    }
  });
  const [editingVibeKey, setEditingVibeKey] = useState(null);

  const getFilmVibe = (film) => {
    const key = getFilmKey(film);
    return vibeOverrides[key] || classifyMovieVibe(film);
  };

  const handleSetVibeOverride = (film, vibe) => {
    const key = getFilmKey(film);
    setVibeOverrides((prev) => {
      const next = { ...prev, [key]: vibe };
      try {
        localStorage.setItem('cinefy_vibe_overrides', JSON.stringify(next));
      } catch {}
      return next;
    });
    setEditingVibeKey(null);
  };

  // 3-Movie Screening Cycle collapse state (persisted; defaults collapsed for large queues)
  const [isCycleOpen, setIsCycleOpen] = useState(() => {
    try {
      const stored = localStorage.getItem('cinefy_watchlist_cycle_open');
      if (stored !== null) return stored === 'true';
    } catch {}
    return !(watchlist.length > 12);
  });
  const cycleToggledRef = useRef(false);

  useEffect(() => {
    if (cycleToggledRef.current) {
      try {
        localStorage.setItem('cinefy_watchlist_cycle_open', String(isCycleOpen));
      } catch {}
    }
  }, [isCycleOpen]);

  const handleToggleCycle = () => {
    cycleToggledRef.current = true;
    setIsCycleOpen(prev => !prev);
  };

  // Tonight's Pick Roulette state
  const [isRouletteOpen, setIsRouletteOpen] = useState(false);
  const rouletteDialogRef = useRef(null);
  const rouletteTriggerRef = useRef(null);
  const [rouletteMood, setRouletteMood] = useState('ALL');
  const [rouletteMaxRuntime, setRouletteMaxRuntime] = useState('ALL');
  const [rouletteDealKey, setRouletteDealKey] = useState(0);
  const [dealtMovies, setDealtMovies] = useState([]);
  const [pickedTonightKey, setPickedTonightKey] = useState(null);

  useEffect(() => {
    if (!confirmDeleteKey) return;
    const timer = setTimeout(() => setConfirmDeleteKey(null), 3000);
    return () => clearTimeout(timer);
  }, [confirmDeleteKey]);

  // Apply one-shot filter preset (e.g. from Analytics Burn-Down navigation)
  useEffect(() => {
    if (!preset) return;
    if (preset.genre && preset.genre !== 'ALL') setSelectedGenre(preset.genre);
    if (preset.decade && preset.decade !== 'ALL') setSelectedDecade(preset.decade);
  }, [preset]);

  useEffect(() => {
    setVisibleCount(60);
  }, [searchQuery, selectedGenre, selectedDecade, activeChips, sortBy]);

  const diaryKeys = useMemo(() => {
    const keys = new Set();
    for (const d of diary || []) {
      if (!d) continue;
      if (d.id !== undefined && d.id !== null) {
        keys.add(`id:${String(d.id)}`);
      }
      const n = (d.name || d.Name || d.title || '').trim().toLowerCase();
      if (n) {
        keys.add(`n_any:${n}`);
        const y = parseInt(d.year || d.Year, 10);
        if (y) {
          keys.add(`ny:${n}::${y}`);
        } else {
          keys.add(`n_noyear:${n}`);
        }
      }
    }
    return keys;
  }, [diary]);

  // Extract all unique genres available in watchlist
  const availableGenres = useMemo(() => {
    const genreSet = new Set();
    watchlist.forEach(film => {
      const gStr = film.genre || film.Genre || '';
      if (gStr) {
        gStr.split(',').forEach(g => {
          const clean = g.trim();
          if (clean && clean !== 'Cinema') genreSet.add(clean);
        });
      }
    });
    return Array.from(genreSet).sort();
  }, [watchlist]);

  // Extract all unique decades
  const availableDecades = useMemo(() => {
    const decadeSet = new Set();
    watchlist.forEach(film => {
      const year = parseInt(film.year || film.Year, 10);
      if (year && !isNaN(year)) {
        const dec = `${Math.floor(year / 10) * 10}s`;
        decadeSet.add(dec);
      }
    });
    return Array.from(decadeSet).sort().reverse();
  }, [watchlist]);

  // Filter & Sort Pipeline
  const filteredFilms = useMemo(() => {
    let list = [...watchlist];

    // Text search (Title, Director, Genre)
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter(film => {
        const title = (film.name || film.title || film.Name || '').toLowerCase();
        const director = (film.director || film.Director || '').toLowerCase();
        const genre = (film.genre || film.Genre || '').toLowerCase();
        return title.includes(q) || director.includes(q) || genre.includes(q);
      });
    }

    // Genre filter
    if (selectedGenre !== 'ALL') {
      const gLower = selectedGenre.toLowerCase();
      list = list.filter(film => {
        const gStr = (film.genre || film.Genre || '').toLowerCase();
        return gStr.includes(gLower);
      });
    }

    // Decade filter
    if (selectedDecade !== 'ALL') {
      list = list.filter(film => {
        const year = parseInt(film.year || film.Year, 10);
        if (!year) return false;
        const dec = `${Math.floor(year / 10) * 10}s`;
        return dec === selectedDecade;
      });
    }

    // Quick Chips filters
    if (activeChips.includes('quick_watch')) {
      list = list.filter(film => {
        const runtime = parseInt(film.runtime || film.Runtime, 10);
        return runtime > 0 && runtime < 100;
      });
    }
    if (activeChips.includes('90s_00s')) {
      list = list.filter(film => {
        const year = parseInt(film.year || film.Year, 10);
        return year >= 1990 && year <= 2009;
      });
    }
    if (activeChips.includes('classic')) {
      list = list.filter(film => {
        const year = parseInt(film.year || film.Year, 10);
        return year > 0 && year < 1980;
      });
    }
    if (activeChips.includes('queued_2plus')) {
      list = list.filter(film => {
        const days = getQueuedAgeDays(film);
        return days !== null && days >= 730;
      });
    }
    if (activeChips.includes('streamable')) {
      list = list.filter(hasStreamingProvider);
    }

    // Sorting
    list.sort((a, b) => {
      const titleA = (a.name || a.title || a.Name || '').toLowerCase();
      const titleB = (b.name || b.title || b.Name || '').toLowerCase();
      const yearA = parseInt(a.year || a.Year, 10) || 0;
      const yearB = parseInt(b.year || b.Year, 10) || 0;
      const dateA = parseQueuedDate(a?.dateAdded || a?.Date || a?.date || a?.addedAt) || 0;
      const dateB = parseQueuedDate(b?.dateAdded || b?.Date || b?.date || b?.addedAt) || 0;

      switch (sortBy) {
        case 'TITLE_ASC':
          return titleA.localeCompare(titleB);
        case 'TITLE_DESC':
          return titleB.localeCompare(titleA);
        case 'YEAR_DESC':
          return yearB - yearA;
        case 'YEAR_ASC':
          return yearA - yearB;
        case 'DATE_ADDED_ASC':
          if (dateA && dateB) return dateA - dateB;
          if (dateA) return -1;
          if (dateB) return 1;
          return yearA - yearB;
        case 'DATE_ADDED_DESC':
        default:
          if (dateA && dateB) return dateB - dateA;
          return 0; // Natural array order as added
      }
    });

    return list;
  }, [watchlist, diaryKeys, searchQuery, selectedGenre, selectedDecade, activeChips, sortBy]);

  const visibleFilms = useMemo(() => filteredFilms.slice(0, visibleCount), [filteredFilms, visibleCount]);

  // Metrics
  const metrics = useMemo(() => {
    const totalCount = watchlist.length;
    const genreMap = {};
    watchlist.forEach(f => {
      const gStr = f.genre || f.Genre || '';
      if (gStr) {
        gStr.split(',').forEach(g => {
          const clean = g.trim();
          if (clean && clean !== 'Cinema') {
            genreMap[clean] = (genreMap[clean] || 0) + 1;
          }
        });
      }
    });

    let topGenre = 'None';
    let topGenreCount = 0;
    Object.entries(genreMap).forEach(([genre, count]) => {
      if (count > topGenreCount) {
        topGenre = genre;
        topGenreCount = count;
      }
    });

    return {
      totalCount,
      topGenre,
      showingCount: filteredFilms.length
    };
  }, [watchlist, filteredFilms]);

  // Queue triage stats over the filtered queue
  const queueStats = useMemo(() => {
    let totalMins = 0;
    let quickCount = 0;
    let oldestDays = null;
    for (const film of filteredFilms) {
      totalMins += getFilmRuntimeMins(film);
      const rawRuntime = parseInt(film?.runtime || film?.Runtime || film?.runtime_minutes, 10);
      if (Number.isFinite(rawRuntime) && rawRuntime > 0 && rawRuntime < 100) {
        quickCount += 1;
      }
      const ageDays = getQueuedAgeDays(film);
      if (ageDays !== null && (oldestDays === null || ageDays > oldestDays)) {
        oldestDays = ageDays;
      }
    }
    return {
      totalHours: Math.round((totalMins / 60) * 10) / 10,
      quickCount,
      oldestLabel: oldestDays !== null ? formatAgeFromDays(oldestDays) : null
    };
  }, [filteredFilms]);

  const hasQueueDates = useMemo(
    () => watchlist.some((film) => getQueuedAgeDays(film) !== null),
    [watchlist]
  );

  const hasProviders = useMemo(
    () => watchlist.some(hasStreamingProvider),
    [watchlist]
  );

  const activeFilterCount = (selectedGenre !== 'ALL' ? 1 : 0) +
    (selectedDecade !== 'ALL' ? 1 : 0) +
    (searchQuery.trim() ? 1 : 0) +
    (sortBy !== 'DATE_ADDED_DESC' ? 1 : 0) +
    activeChips.length;

  const toggleQuickChip = (chipId) => {
    setActiveChips(prev =>
      prev.includes(chipId) ? prev.filter(id => id !== chipId) : [...prev, chipId]
    );
  };

  const handleResetFilters = () => {
    setSearchQuery('');
    setSelectedGenre('ALL');
    setSelectedDecade('ALL');
    setActiveChips([]);
    setSortBy('DATE_ADDED_DESC');
  };

  const getFilmKey = (film) => {
    if (!film) return '';
    if (film.id !== undefined && film.id !== null) return `id:${film.id}`;
    return `${(film.name || film.title || film.Name || '').trim().toLowerCase()}::${film.year || film.Year || ''}`;
  };

  const roulettePool = useMemo(() => {
    return watchlist.filter((film) => {
      if (rouletteMood !== 'ALL' && getFilmVibe(film) !== rouletteMood) {
        return false;
      }
      if (rouletteMaxRuntime !== 'ALL') {
        const runtime = parseInt(film.runtime || film.Runtime || film.runtime_minutes, 10);
        if (!runtime || runtime <= 0 || runtime > rouletteMaxRuntime) {
          return false;
        }
      }
      return true;
    });
  }, [watchlist, rouletteMood, rouletteMaxRuntime, vibeOverrides]);

  const dealThreeFromPool = (pool) => {
    const copy = [...pool];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy.slice(0, 3);
  };

  const triggerDeal = (pool = roulettePool, autoPick = false) => {
    const dealt = dealThreeFromPool(pool);
    setDealtMovies(dealt);
    setPickedTonightKey(autoPick && dealt.length > 0 ? getFilmKey(dealt[0]) : null);
    setRouletteDealKey((k) => k + 1);
  };

  // Re-deal only when the eligible pool changes while the modal is open
  const wasRouletteOpenRef = useRef(false);
  useEffect(() => {
    if (isRouletteOpen) {
      if (!wasRouletteOpenRef.current) {
        wasRouletteOpenRef.current = true;
        return;
      }
      triggerDeal(roulettePool);
    } else {
      wasRouletteOpenRef.current = false;
    }
  }, [isRouletteOpen, roulettePool]);

  useEffect(() => {
    if (!isRouletteOpen) return undefined;

    const previouslyFocusedElement = document.activeElement;
    rouletteDialogRef.current?.focus();
    const handleDialogKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setIsRouletteOpen(false);
        return;
      }
      if (event.key !== 'Tab') return;

      const focusableElements = Array.from(
        rouletteDialogRef.current?.querySelectorAll(
          'button:not(:disabled), input:not(:disabled), select:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])'
        ) || []
      ).filter((element) => element.getClientRects().length > 0);
      if (focusableElements.length === 0) {
        event.preventDefault();
        rouletteDialogRef.current?.focus();
        return;
      }

      const first = focusableElements[0];
      const last = focusableElements[focusableElements.length - 1];
      const focusIsOutsideDialog = !rouletteDialogRef.current?.contains(document.activeElement);
      const focusIsOnDialog = document.activeElement === rouletteDialogRef.current;
      if (event.shiftKey && (document.activeElement === first || focusIsOutsideDialog || focusIsOnDialog)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || focusIsOutsideDialog || focusIsOnDialog)) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleDialogKeyDown);
    return () => {
      document.removeEventListener('keydown', handleDialogKeyDown);
      const returnFocusTo = rouletteTriggerRef.current || previouslyFocusedElement;
      if (returnFocusTo instanceof HTMLElement && returnFocusTo.isConnected) {
        returnFocusTo.focus();
      }
    };
  }, [isRouletteOpen]);

  const handleRollAgain = (excludeMovie = null) => {
    let pool = roulettePool;
    if (excludeMovie) {
      const excludeKey = getFilmKey(excludeMovie);
      const narrower = pool.filter((m) => getFilmKey(m) !== excludeKey);
      if (narrower.length > 0) pool = narrower;
    }
    triggerDeal(pool);
  };

  const handleBroadenRouletteFilters = () => {
    setRouletteMood('ALL');
    setRouletteMaxRuntime('ALL');
  };

  return (
    <div className="watchlist-view-container" style={{ width: '100%' }}>
      {/* 1. Header Bar */}
      <div className="diary-header-bar">
        <div>
          <h1 style={{ fontSize: '28px', fontWeight: '900', letterSpacing: '-0.02em', color: '#ffffff' }}>
            Watchlist
          </h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '14px', marginTop: '4px' }}>
            Unwatched cinema queued for your upcoming screenings ({watchlist.length} {watchlist.length === 1 ? 'film' : 'films'}).
          </p>
        </div>

        {/* Header Controls: Tonight's Pick + View Mode Toggle */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <button
            className="btn-secondary"
            onClick={(event) => {
              rouletteTriggerRef.current = event.currentTarget;
              triggerDeal(roulettePool, true);
              setIsRouletteOpen(true);
            }}
            disabled={watchlist.length === 0}
            aria-haspopup="dialog"
            aria-controls={isRouletteOpen ? 'watchlist-roulette-dialog' : undefined}
            title="Deal 3 random films from your watchlist"
            style={{
              height: '44px',
              padding: '0 14px',
              display: 'flex',
              alignItems: 'center',
              gap: '7px',
              fontSize: '13px',
              fontWeight: '600',
              background: 'linear-gradient(135deg, rgba(251, 54, 64, 0.18), rgba(168, 85, 247, 0.18))',
              borderColor: 'rgba(251, 54, 64, 0.45)',
              color: '#ffffff'
            }}
          >
            <Dice5 size={15} />
            <span>Tonight&apos;s Pick</span>
          </button>

          <div className="view-mode-toggle">
            <button
              className={`view-mode-btn ${viewMode === 'grid' ? 'active' : ''}`}
              onClick={() => setViewMode('grid')}
              title="Poster Grid View"
            >
              <LayoutGrid size={15} />
              <span>Grid</span>
            </button>
            <button
              className={`view-mode-btn ${viewMode === 'table' ? 'active' : ''}`}
              onClick={() => setViewMode('table')}
              title="Compact Table View"
            >
              <List size={15} />
              <span>Table</span>
            </button>
          </div>
        </div>
      </div>

      {/* 2. Condensed Single-Row Overview Stats Ribbon */}
      <div className="diary-stats-ribbon">
        <div className="diary-stat-pill">
          <div className="diary-stat-icon" style={{ background: 'rgba(251, 54, 64, 0.12)', color: 'var(--accent-ruby)' }}>
            <Clock size={18} />
          </div>
          <div>
            <div className="diary-stat-label">Hours to Clear</div>
            <div className="diary-stat-value">{queueStats.totalHours}h</div>
          </div>
        </div>

        {queueStats.oldestLabel && (
          <div className="diary-stat-pill">
            <div className="diary-stat-icon" style={{ background: 'rgba(168, 85, 247, 0.12)', color: '#a855f7' }}>
              <History size={18} />
            </div>
            <div>
              <div className="diary-stat-label">Oldest Queued</div>
              <div className="diary-stat-value">{queueStats.oldestLabel}</div>
            </div>
          </div>
        )}

        <div className="diary-stat-pill">
          <div className="diary-stat-icon" style={{ background: 'rgba(56, 189, 248, 0.12)', color: 'var(--accent-cyan)' }}>
            <Timer size={18} />
          </div>
          <div>
            <div className="diary-stat-label">Quick Watches</div>
            <div className="diary-stat-value">{queueStats.quickCount} Films</div>
          </div>
        </div>

        {activeFilterCount > 0 && (
          <div className="diary-stat-pill">
            <div className="diary-stat-icon" style={{ background: 'rgba(245, 158, 11, 0.12)', color: 'var(--accent-gold)' }}>
              <Film size={18} />
            </div>
            <div>
              <div className="diary-stat-label">Filtered Results</div>
              <div className="diary-stat-value">{metrics.showingCount} Shown</div>
            </div>
          </div>
        )}
      </div>

      <RotationBoard
        userId={userId}
        watchlist={watchlist}
        diary={diary}
        onSelectMovie={onSelectMovie}
        collapsed={!isCycleOpen}
        headerAction={
          <button
            type="button"
            className="btn-secondary rotation-collapse-btn"
            onClick={handleToggleCycle}
            aria-expanded={isCycleOpen}
            title={isCycleOpen ? 'Collapse Screening Cycle' : 'Expand Screening Cycle'}
          >
            <span>Screening Cycle (3)</span>
            <ChevronDown size={14} style={{ transform: isCycleOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s ease' }} />
          </button>
        }
      />

      {/* 3. Filter & Search Toolbar */}
      <div className="diary-toolbar">
        <div className="diary-toolbar-top">
          <div className="diary-search-box">
            <Search size={16} style={{ position: 'absolute', left: '14px', top: '14px', color: 'var(--text-dim)' }} />
            <input
              type="text"
              aria-label="Search watchlist"
              placeholder="Search watchlist by title, director, or genre..."
              className="form-input"
              style={{ paddingLeft: '40px', height: '44px', fontSize: '13.5px' }}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button
              className={`btn-secondary ${isFiltersOpen || activeFilterCount > 0 ? 'active' : ''}`}
              onClick={() => setIsFiltersOpen(!isFiltersOpen)}
              aria-expanded={isFiltersOpen}
              aria-controls={isFiltersOpen ? 'watchlist-filter-controls' : undefined}
              style={{
                height: '44px',
                padding: '0 14px',
                fontSize: '13px',
                gap: '6px',
                background: isFiltersOpen || activeFilterCount > 0 ? 'rgba(251, 54, 64, 0.12)' : 'var(--bg-card)',
                borderColor: isFiltersOpen || activeFilterCount > 0 ? 'var(--accent-ruby-border)' : 'var(--border-subtle)',
                color: isFiltersOpen || activeFilterCount > 0 ? '#ffffff' : 'var(--text-secondary)'
              }}
              title="Toggle filter controls"
            >
              <SlidersHorizontal size={15} style={{ color: activeFilterCount > 0 ? 'var(--accent-ruby)' : 'inherit' }} />
              <span>Filters</span>
              {activeFilterCount > 0 && (
                <span style={{
                  background: 'var(--accent-ruby)',
                  color: '#ffffff',
                  fontSize: '11px',
                  fontWeight: '800',
                  padding: '1px 6px',
                  borderRadius: '10px'
                }}>
                  {activeFilterCount}
                </span>
              )}
            </button>

            {activeFilterCount > 0 && (
              <button
                className="btn-ghost"
                onClick={handleResetFilters}
                style={{ height: '44px', padding: '0 12px', fontSize: '12.5px' }}
                title="Reset all filters"
              >
                <RotateCcw size={14} />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>

        {/* Collapsible Filter Row */}
        {isFiltersOpen && (
          <div id="watchlist-filter-controls" className="diary-toolbar-bottom" style={{ marginTop: '4px' }}>
            {/* Genre Select */}
            <select
              className="diary-filter-select"
              aria-label="Filter watchlist by genre"
              value={selectedGenre}
              onChange={(e) => setSelectedGenre(e.target.value)}
            >
              <option value="ALL">All Genres</option>
              {availableGenres.map(genre => (
                <option key={genre} value={genre}>{genre}</option>
              ))}
            </select>

            {/* Decade Select */}
            <select
              className="diary-filter-select"
              aria-label="Filter watchlist by decade"
              value={selectedDecade}
              onChange={(e) => setSelectedDecade(e.target.value)}
            >
              <option value="ALL">All Decades</option>
              {availableDecades.map(decade => (
                <option key={decade} value={decade}>{decade}</option>
              ))}
            </select>

            {/* Sort Select */}
            <select
              className="diary-filter-select"
              aria-label="Sort watchlist"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
            >
              <option value="DATE_ADDED_DESC">Recently Added</option>
              <option value="TITLE_ASC">Title (A to Z)</option>
              <option value="TITLE_DESC">Title (Z to A)</option>
              <option value="YEAR_DESC">Release Year (Newest)</option>
              <option value="YEAR_ASC">Release Year (Oldest)</option>
            </select>
          </div>
        )}
      </div>

      {/* Quick Filter Chips */}
      <div className="watchlist-quick-chips" role="group" aria-label="Quick filters and sorting">
        {QUICK_CHIPS.map(chip => {
          const isActive = activeChips.includes(chip.id);
          return (
            <button
              key={chip.id}
              type="button"
              className={`watchlist-chip ${isActive ? 'active' : ''}`}
              onClick={() => toggleQuickChip(chip.id)}
              aria-pressed={isActive}
            >
              {chip.label}
            </button>
          );
        })}
        {hasProviders && (
          <button
            type="button"
            className={`watchlist-chip ${activeChips.includes('streamable') ? 'active' : ''}`}
            onClick={() => toggleQuickChip('streamable')}
            aria-pressed={activeChips.includes('streamable')}
          >
            Streamable now
          </button>
        )}
        <button
          type="button"
          className={`watchlist-chip ${sortBy === 'DATE_ADDED_ASC' ? 'active' : ''}`}
          onClick={() => setSortBy(prev => prev === 'DATE_ADDED_ASC' ? 'DATE_ADDED_DESC' : 'DATE_ADDED_ASC')}
          aria-pressed={sortBy === 'DATE_ADDED_ASC'}
        >
          Oldest first
        </button>
        {hasQueueDates && (
          <button
            type="button"
            className={`watchlist-chip ${activeChips.includes('queued_2plus') ? 'active' : ''}`}
            onClick={() => toggleQuickChip('queued_2plus')}
            aria-pressed={activeChips.includes('queued_2plus')}
          >
            Queued 2+ yrs
          </button>
        )}
      </div>

      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {filteredFilms.length} {filteredFilms.length === 1 ? 'film matches' : 'films match'}.
        {' '}{activeFilterCount} {activeFilterCount === 1 ? 'active filter' : 'active filters'}.
      </div>

      {/* 4. Film Display */}
      {filteredFilms.length === 0 ? (
        <div className="empty-state-card" style={{ padding: '60px 24px', textAlign: 'center' }}>
          <Bookmark size={40} style={{ color: 'var(--text-dim)', marginBottom: '12px' }} />
          <h3 style={{ fontSize: '18px', fontWeight: '800', color: '#ffffff', marginBottom: '6px' }}>
            {watchlist.length === 0 ? 'Your Watchlist is empty' : 'No matching movies found'}
          </h3>
          <p style={{ color: 'var(--text-secondary)', fontSize: '13.5px', maxWidth: '440px', margin: '0 auto 16px auto', lineHeight: '1.5' }}>
            {watchlist.length === 0 
              ? 'Find films using the search bar above or log modal to queue them up for future screening.'
              : 'Try clearing your filters or changing your search keywords to view other queued films.'}
          </p>
          {activeFilterCount > 0 && (
            <button className="btn-secondary" onClick={handleResetFilters}>
              <RotateCcw size={14} />
              <span>Reset Filters</span>
            </button>
          )}
        </div>
      ) : viewMode === 'grid' ? (
        /* =========================================================
           VIEW MODE A: POSTER GRID VIEW
           ========================================================= */
        <VirtualizedMovieGrid
          items={visibleFilms}
          itemKey={(film, index) => film.id || film.name || film.Name || film.title || index}
          columnGap={20}
          rowGap={20}
          renderItem={(film) => (
            <MovieCard
              movie={film}
              onSelect={onSelectMovie}
            />
          )}
        />
      ) : (
        /* =========================================================
           VIEW MODE B: LETTERBOXD-STYLE WORKSTATION TABLE
           ========================================================= */
        <div className="diary-table-container">
          <table className="diary-table">
            <thead>
              <tr>
                <th style={{ width: '56px' }}>Poster</th>
                <th>Film Title</th>
                <th style={{ width: '220px' }}>Director & Genre</th>
                <th style={{ width: '100px' }}>Release Year</th>
                <th style={{ width: '120px', textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {visibleFilms.map((film, idx) => {
                const director = film.director && film.director !== 'Unknown Director' && film.director !== 'Auteur'
                  ? film.director.split(',')[0].trim()
                  : null;
                const genre = film.genre || film.Genre;
                const year = film.year || film.Year || 'N/A';

                return (
                  <tr
                    key={film.id || `${film.name || film.title}-${idx}`}
                    className="diary-table-row"
                    onClick={() => onSelectMovie && onSelectMovie(film)}
                  >
                    {/* Poster Thumbnail */}
                    <td>
                      <div style={{ width: '38px', height: '56px', borderRadius: '4px', overflow: 'hidden', background: '#0a0d14', border: '1px solid var(--border-subtle)' }}>
                        <PosterImage
                          src={film.poster || film.Poster || film.posterUrl}
                          name={film.name || film.Name || film.title}
                          year={film.year || film.Year}
                        />
                      </div>
                    </td>

                    {/* Title */}
                    <td>
                      <div style={{ fontWeight: '800', fontSize: '14px', color: '#ffffff' }}>
                        {film.name || film.Name || film.title}
                      </div>
                      {film.overview && (
                        <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '3px', lineClamp: 1, WebkitLineClamp: 1, display: '-webkit-box', WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                          {film.overview}
                        </div>
                      )}
                    </td>

                    {/* Director & Genre */}
                    <td style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                      {director && <div style={{ fontWeight: '600' }}>Dir. {director}</div>}
                      {genre && <div style={{ color: 'var(--text-muted)', fontSize: '11px', marginTop: '2px' }}>{genre.split(',').slice(0, 2).join(', ')}</div>}
                    </td>

                    {/* Year */}
                    <td style={{ fontSize: '13px', color: 'var(--text-secondary)', fontWeight: '600' }}>
                      {year}
                    </td>

                    {/* Quick Log or Remove Action */}
                    <td style={{ textAlign: 'right' }}>
                      <div
                        style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          className="diary-action-btn"
                          onClick={() => onSelectMovie && onSelectMovie(film)}
                          title="Log this film into your diary"
                          aria-label="Log screening"
                        >
                          <Check size={14} style={{ color: 'var(--accent-emerald)' }} />
                        </button>
                        {onRemoveFromWatchlist && (
                          <button
                            className="diary-action-btn"
                            onClick={() => {
                              const filmKey = String(film.id ?? film.tmdbId ?? film.name ?? film.title ?? '');
                              if (confirmDeleteKey !== filmKey) {
                                setConfirmDeleteKey(filmKey);
                                return;
                              }
                              setConfirmDeleteKey(null);
                              onRemoveFromWatchlist(film);
                            }}
                            title={
                              confirmDeleteKey === String(film.id ?? film.tmdbId ?? film.name ?? film.title ?? '')
                                ? 'Click again to confirm removal'
                                : 'Remove from watchlist'
                            }
                            aria-label={
                              confirmDeleteKey === String(film.id ?? film.tmdbId ?? film.name ?? film.title ?? '')
                                ? 'Confirm remove film'
                                : 'Remove film'
                            }
                          >
                            <Trash2
                              size={14}
                              style={{
                                color:
                                  confirmDeleteKey === String(film.id ?? film.tmdbId ?? film.name ?? film.title ?? '')
                                    ? '#f87171'
                                    : 'var(--text-dim)'
                              }}
                            />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {filteredFilms.length > visibleCount && (
        <div style={{ display: 'flex', justifyContent: 'center', marginTop: '24px' }}>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => setVisibleCount(c => c + 60)}
            style={{
              padding: '10px 24px',
              borderRadius: '10px',
              fontSize: '13px',
              fontWeight: '600',
              cursor: 'pointer'
            }}
          >
            Load More ({filteredFilms.length - visibleCount} remaining)
          </button>
        </div>
      )}
      {/* Tonight's Pick Watchlist Roulette Modal */}
      {isRouletteOpen && (
        <div
          onClick={() => setIsRouletteOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1000,
            background: 'rgba(6, 8, 14, 0.72)',
            backdropFilter: 'blur(8px)',
            WebkitBackdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px'
          }}
        >
          <style>{`
            @keyframes rouletteDealIn {
              from { opacity: 0; transform: translateY(14px) scale(0.97); }
              to { opacity: 1; transform: translateY(0) scale(1); }
            }
          `}</style>
          <div
            id="watchlist-roulette-dialog"
            ref={rouletteDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="watchlist-roulette-title"
            tabIndex={-1}
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '820px',
              maxHeight: '90vh',
              overflowY: 'auto',
              background: 'rgba(15, 18, 28, 0.94)',
              border: '1px solid rgba(255, 255, 255, 0.12)',
              borderRadius: '18px',
              padding: '24px',
              boxShadow: '0 24px 64px rgba(0, 0, 0, 0.65)'
            }}
          >
            {/* Modal Header */}
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '12px', marginBottom: '18px' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Dice5 size={20} style={{ color: 'var(--accent-ruby)' }} />
                  <h2 id="watchlist-roulette-title" style={{ fontSize: '20px', fontWeight: '800', color: '#ffffff', margin: 0 }}>
                    Tonight&apos;s Pick
                  </h2>
                </div>
                <p role="status" aria-live="polite" aria-atomic="true" style={{ fontSize: '13px', color: 'var(--text-secondary)', marginTop: '4px' }}>
                  {roulettePool.length} matching {roulettePool.length === 1 ? 'film' : 'films'} in your watchlist
                </p>
              </div>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setIsRouletteOpen(false)}
                aria-label="Close Tonight's Pick"
                style={{ minWidth: '44px', minHeight: '44px', padding: '6px 8px', borderRadius: '8px' }}
              >
                <X size={16} />
              </button>
            </div>

            {/* Quick Filters */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px', marginBottom: '20px', padding: '12px 14px', borderRadius: '12px', background: 'rgba(255, 255, 255, 0.03)', border: '1px solid rgba(255, 255, 255, 0.07)' }}>
              <div role="group" aria-label="Filter by mood" style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '11px', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-dim)', marginRight: '4px' }}>
                  Mood
                </span>
                {[
                  { id: 'ALL', label: 'Any' },
                  { id: 'kinetic', label: 'Kinetic' },
                  { id: 'uncanny', label: 'Uncanny' },
                  { id: 'warm', label: 'Warm' }
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setRouletteMood(opt.id)}
                    aria-pressed={rouletteMood === opt.id}
                    style={{
                      minHeight: '44px',
                      padding: '5px 11px',
                      borderRadius: '999px',
                      fontSize: '12px',
                      fontWeight: '600',
                      cursor: 'pointer',
                      border: rouletteMood === opt.id ? '1px solid var(--accent-ruby)' : '1px solid rgba(255, 255, 255, 0.1)',
                      background: rouletteMood === opt.id ? 'rgba(251, 54, 64, 0.18)' : 'rgba(255, 255, 255, 0.04)',
                      color: rouletteMood === opt.id ? '#ffffff' : 'var(--text-secondary)'
                    }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div role="group" aria-label="Filter by runtime" style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '11px', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-dim)', marginRight: '4px' }}>
                  Runtime
                </span>
                {[
                  { id: 'ALL', label: 'Any' },
                  { id: 100, label: '< 100m' },
                  { id: 125, label: '< 125m' },
                  { id: 150, label: '< 150m' }
                ].map((opt) => (
                  <button
                    key={String(opt.id)}
                    type="button"
                    onClick={() => setRouletteMaxRuntime(opt.id)}
                    aria-pressed={rouletteMaxRuntime === opt.id}
                    style={{
                      minHeight: '44px',
                      padding: '5px 11px',
                      borderRadius: '999px',
                      fontSize: '12px',
                      fontWeight: '600',
                      cursor: 'pointer',
                      border: rouletteMaxRuntime === opt.id ? '1px solid var(--accent-cyan)' : '1px solid rgba(255, 255, 255, 0.1)',
                      background: rouletteMaxRuntime === opt.id ? 'rgba(56, 189, 248, 0.18)' : 'rgba(255, 255, 255, 0.04)',
                      color: rouletteMaxRuntime === opt.id ? '#ffffff' : 'var(--text-secondary)'
                    }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Dealt Cards or Empty State */}
            {dealtMovies.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '40px 20px', borderRadius: '14px', background: 'rgba(255, 255, 255, 0.02)', border: '1px dashed rgba(255, 255, 255, 0.12)' }}>
                <p style={{ color: '#ffffff', fontSize: '15px', fontWeight: '600', marginBottom: '6px' }}>
                  No watchlist films match these filters.
                </p>
                <p style={{ color: 'var(--text-secondary)', fontSize: '13px', marginBottom: '16px' }}>
                  Reset mood and runtime constraints to broaden your pool.
                </p>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={handleBroadenRouletteFilters}
                  style={{ padding: '8px 16px', fontSize: '13px', fontWeight: '600' }}
                >
                  Broaden Filters
                </button>
              </div>
            ) : (
              <>
                {roulettePool.length < 3 && (rouletteMood !== 'ALL' || rouletteMaxRuntime !== 'ALL') && (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', marginBottom: '14px', padding: '8px 12px', borderRadius: '10px', background: 'rgba(245, 158, 11, 0.1)', border: '1px solid rgba(245, 158, 11, 0.25)' }}>
                    <span style={{ fontSize: '12.5px', color: 'var(--accent-gold)' }}>
                      Only {roulettePool.length} {roulettePool.length === 1 ? 'film matches' : 'films match'} strict filters.
                    </span>
                    <button
                      type="button"
                      onClick={handleBroadenRouletteFilters}
                      style={{ background: 'transparent', border: 'none', color: '#ffffff', fontSize: '12.5px', fontWeight: '700', textDecoration: 'underline', cursor: 'pointer' }}
                    >
                      Broaden Filters
                    </button>
                  </div>
                )}

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '16px' }}>
                  {dealtMovies.map((movie, idx) => {
                    const fKey = getFilmKey(movie);
                    const isPicked = pickedTonightKey === fKey;
                    const title = movie.name || movie.Name || movie.title || 'Film';
                    const year = movie.year || movie.Year || 'N/A';
                    const runtime = parseInt(movie.runtime || movie.Runtime || movie.runtime_minutes, 10);
                    const vibe = getFilmVibe(movie);
                    const vibeReason = vibeOverrides[fKey] ? 'Manually overridden by you.' : (VIBE_REASONS[vibe] || 'Derived from genre and metadata.');
                    const posterUrl = movie.poster || movie.Poster || movie.posterUrl || null;

                    return (
                      <div
                        key={`${rouletteDealKey}-${fKey}-${idx}`}
                        style={{
                          animation: `rouletteDealIn 0.28s ease-out ${idx * 0.06}s both`,
                          borderRadius: '14px',
                          padding: '12px',
                          background: isPicked ? 'rgba(245, 158, 11, 0.12)' : 'rgba(255, 255, 255, 0.04)',
                          border: isPicked ? '1.5px solid var(--accent-gold)' : '1px solid rgba(255, 255, 255, 0.08)',
                          boxShadow: isPicked ? '0 0 24px rgba(245, 158, 11, 0.22)' : 'none',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '10px'
                        }}
                      >
                        <div
                          onClick={() => onSelectMovie && onSelectMovie(movie)}
                          style={{ position: 'relative', borderRadius: '10px', overflow: 'hidden', aspectRatio: '2 / 3', cursor: 'pointer', background: 'rgba(0,0,0,0.3)' }}
                        >
                          <PosterImage src={posterUrl} name={title} year={year} className="poster-img" />
                          <div
                            style={{ position: 'absolute', top: '8px', left: '8px', zIndex: 2 }}
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              title={`${vibeReason} Click to override.`}
                              onClick={() => setEditingVibeKey(editingVibeKey === fKey ? null : fKey)}
                              style={{
                                padding: '3px 8px',
                                borderRadius: '999px',
                                fontSize: '10.5px',
                                fontWeight: '700',
                                textTransform: 'capitalize',
                                background: 'rgba(10, 12, 20, 0.82)',
                                color: '#ffffff',
                                border: '1px solid rgba(255,255,255,0.2)',
                                cursor: 'pointer'
                              }}
                            >
                              {vibe}
                            </button>
                            {editingVibeKey === fKey && (
                              <div
                                style={{
                                  marginTop: '4px',
                                  background: 'rgba(12, 15, 24, 0.96)',
                                  border: '1px solid rgba(255,255,255,0.16)',
                                  borderRadius: '8px',
                                  padding: '6px',
                                  display: 'flex',
                                  flexDirection: 'column',
                                  gap: '4px',
                                  minWidth: '120px',
                                  boxShadow: '0 8px 24px rgba(0,0,0,0.5)'
                                }}
                              >
                                <span style={{ fontSize: '9.5px', color: 'var(--text-dim)', lineHeight: 1.3 }}>
                                  {vibeReason}
                                </span>
                                <div style={{ display: 'flex', gap: '3px', flexWrap: 'wrap' }}>
                                  {VIBE_OPTIONS.map((opt) => (
                                    <button
                                      key={opt}
                                      type="button"
                                      onClick={() => handleSetVibeOverride(movie, opt)}
                                      style={{
                                        padding: '2px 6px',
                                        fontSize: '10px',
                                        fontWeight: '700',
                                        textTransform: 'capitalize',
                                        borderRadius: '999px',
                                        cursor: 'pointer',
                                        border: vibe === opt ? '1px solid var(--accent-ruby)' : '1px solid rgba(255,255,255,0.12)',
                                        background: vibe === opt ? 'rgba(251,54,64,0.25)' : 'rgba(255,255,255,0.05)',
                                        color: '#ffffff'
                                      }}
                                    >
                                      {opt}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                          {isPicked && (
                            <span
                              style={{
                                position: 'absolute',
                                top: '8px',
                                right: '8px',
                                padding: '3px 8px',
                                borderRadius: '999px',
                                fontSize: '10.5px',
                                fontWeight: '800',
                                background: 'var(--accent-gold)',
                                color: '#0b0d14'
                              }}
                            >
                              Tonight&apos;s Pick
                            </span>
                          )}
                        </div>

                        <div>
                          <div style={{ fontSize: '14.5px', fontWeight: '700', color: '#ffffff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {title}
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', color: 'var(--text-secondary)', marginTop: '3px' }}>
                            <span>{year}</span>
                            {runtime > 0 && (
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                                <Clock size={11} />
                                {runtime}m
                              </span>
                            )}
                          </div>
                        </div>

                        <div style={{ display: 'flex', gap: '8px', marginTop: 'auto' }}>
                          <button
                            type="button"
                            className="btn-secondary"
                            onClick={() => onSelectMovie && onSelectMovie(movie)}
                            style={{ flex: 1, padding: '7px 10px', fontSize: '12px', fontWeight: '600' }}
                          >
                            Open / Log
                          </button>
                          <button
                            type="button"
                            onClick={() => setPickedTonightKey(isPicked ? null : fKey)}
                            style={{
                              flex: 1,
                              padding: '7px 10px',
                              borderRadius: '8px',
                              fontSize: '12px',
                              fontWeight: '700',
                              cursor: 'pointer',
                              border: isPicked ? '1px solid var(--accent-gold)' : '1px solid rgba(251, 54, 64, 0.45)',
                              background: isPicked ? 'var(--accent-gold)' : 'rgba(251, 54, 64, 0.18)',
                              color: isPicked ? '#0b0d14' : '#ffffff',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: '4px'
                            }}
                          >
                            {isPicked && <Check size={13} />}
                            <span>{isPicked ? 'Picked' : 'Pick This Tonight'}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}

            {/* Modal Footer */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '20px', paddingTop: '14px', borderTop: '1px solid rgba(255, 255, 255, 0.08)' }}>
              <button
                type="button"
                className="btn-secondary"
                onClick={handleBroadenRouletteFilters}
                disabled={rouletteMood === 'ALL' && rouletteMaxRuntime === 'ALL'}
                style={{ fontSize: '12.5px', padding: '7px 12px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                <RotateCcw size={13} />
                <span>Reset Filters</span>
              </button>

              <button
                type="button"
                onClick={() => handleRollAgain()}
                disabled={roulettePool.length === 0}
                style={{
                  padding: '9px 18px',
                  borderRadius: '10px',
                  fontSize: '13px',
                  fontWeight: '700',
                  cursor: roulettePool.length === 0 ? 'not-allowed' : 'pointer',
                  border: '1px solid rgba(251, 54, 64, 0.5)',
                  background: 'var(--accent-ruby)',
                  color: '#ffffff',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '7px',
                  opacity: roulettePool.length === 0 ? 0.5 : 1
                }}
              >
                <Dice5 size={15} />
                <span>Roll Again</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
