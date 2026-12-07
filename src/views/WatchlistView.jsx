// src/views/WatchlistView.jsx
import React, { useState, useMemo, useEffect } from 'react';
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
  Film
} from 'lucide-react';
import MovieCard from '../components/MovieCard';
import PosterImage from '../components/PosterImage';
import RotationBoard from '../components/RotationBoard';

const QUICK_CHIPS = [
  { id: 'quick_watch', label: 'Quick Watch (< 100m)' },
  { id: '90s_00s', label: '90s–00s' },
  { id: 'classic', label: 'Classic (< 1980)' },
  { id: 'unlogged', label: 'Unrated / Unlogged' }
];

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
  onQuickLog 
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

  useEffect(() => {
    if (!confirmDeleteKey) return;
    const timer = setTimeout(() => setConfirmDeleteKey(null), 3000);
    return () => clearTimeout(timer);
  }, [confirmDeleteKey]);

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
    if (activeChips.includes('unlogged')) {
      list = list.filter(film => {
        const hasRating = parseFloat(film.rating) > 0;
        let inDiary = film.id !== undefined && film.id !== null && diaryKeys.has(`id:${String(film.id)}`);
        if (!inDiary) {
          const n = (film.name || film.Name || film.title || '').trim().toLowerCase();
          if (n) {
            const y = parseInt(film.year || film.Year, 10);
            inDiary = y
              ? (diaryKeys.has(`ny:${n}::${y}`) || diaryKeys.has(`n_noyear:${n}`))
              : diaryKeys.has(`n_any:${n}`);
          }
        }
        return !hasRating && !inDiary;
      });
    }

    // Sorting
    list.sort((a, b) => {
      const titleA = (a.name || a.title || a.Name || '').toLowerCase();
      const titleB = (b.name || b.title || b.Name || '').toLowerCase();
      const yearA = parseInt(a.year || a.Year, 10) || 0;
      const yearB = parseInt(b.year || b.Year, 10) || 0;

      switch (sortBy) {
        case 'TITLE_ASC':
          return titleA.localeCompare(titleB);
        case 'TITLE_DESC':
          return titleB.localeCompare(titleA);
        case 'YEAR_DESC':
          return yearB - yearA;
        case 'YEAR_ASC':
          return yearA - yearB;
        case 'DATE_ADDED_DESC':
        default:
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

  return (
    <div className="watchlist-view-container" style={{ width: '100%' }}>
      <RotationBoard
        userId={userId}
        watchlist={watchlist}
        onSelectMovie={onSelectMovie}
      />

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

        {/* View Mode Toggle (Grid vs Letterboxd Table) */}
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

      {/* 2. Overview Stats Ribbon */}
      <div className="diary-stats-ribbon">
        <div className="diary-stat-pill">
          <div className="diary-stat-icon" style={{ background: 'rgba(251, 54, 64, 0.12)', color: 'var(--accent-ruby)' }}>
            <Bookmark size={18} />
          </div>
          <div>
            <div className="diary-stat-label">In Watchlist</div>
            <div className="diary-stat-value">{metrics.totalCount} Films</div>
          </div>
        </div>

        <div className="diary-stat-pill">
          <div className="diary-stat-icon" style={{ background: 'rgba(56, 189, 248, 0.12)', color: 'var(--accent-cyan)' }}>
            <Layers size={18} />
          </div>
          <div>
            <div className="diary-stat-label">Leading Genre</div>
            <div className="diary-stat-value">{metrics.topGenre}</div>
          </div>
        </div>

        <div className="diary-stat-pill">
          <div className="diary-stat-icon" style={{ background: 'rgba(245, 158, 11, 0.12)', color: 'var(--accent-gold)' }}>
            <Film size={18} />
          </div>
          <div>
            <div className="diary-stat-label">Filtered Results</div>
            <div className="diary-stat-value">{metrics.showingCount} Shown</div>
          </div>
        </div>

        <div className="diary-stat-pill">
          <div className="diary-stat-icon" style={{ background: 'rgba(168, 85, 247, 0.12)', color: '#a855f7' }}>
            <Sparkles size={18} />
          </div>
          <div>
            <div className="diary-stat-label">Queue Status</div>
            <div className="diary-stat-value">{watchlist.length > 0 ? 'Ready to Watch' : 'Empty'}</div>
          </div>
        </div>
      </div>

      {/* 3. Filter & Search Toolbar */}
      <div className="diary-toolbar">
        <div className="diary-toolbar-top">
          <div className="diary-search-box">
            <Search size={16} style={{ position: 'absolute', left: '14px', top: '14px', color: 'var(--text-dim)' }} />
            <input
              type="text"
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
          <div className="diary-toolbar-bottom" style={{ marginTop: '4px' }}>
            {/* Genre Select */}
            <select
              className="diary-filter-select"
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
      <div className="watchlist-quick-chips">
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
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))',
          gap: '20px'
        }}>
          {visibleFilms.map(film => (
            <MovieCard
              key={film.id || film.name}
              movie={film}
              onSelect={onSelectMovie}
            />
          ))}
        </div>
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
    </div>
  );
}
