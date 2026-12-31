// src/components/QuickLogModal.jsx
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { markActiveSlotCompletedByFilm } from '../services/rotationService';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { 
  X, 
  Search, 
  Plus, 
  Check, 
  Star, 
  Trash2, 
  Edit3, 
  Heart, 
  Bookmark, 
  Eye, 
  Clock, 
  Calendar, 
  Film, 
  Sparkles, 
  MessageSquare, 
  Quote,
  Users,
  RotateCcw,
  History,
  ArrowLeft,
  ChevronRight,
  ChevronDown,
  User,
  Compass,
  Award,
  Tag,
  Play
} from 'lucide-react';
import { 
  searchTMDbMovies, 
  fetchMovieMetadataByName, 
  fetchMovieDetailsById,
  fetchRichMovieDetails,
  fetchPersonFilmography,
  fetchMoviesByYear,
  fetchMoviesByGenreName,
  fetchSimilarMovies,
  sanitizeTitle
} from '../services/tmdb';
import PosterImage from './PosterImage';
import { useOutsideClick } from '../hooks/use-outside-click';
import { TMDB_IMAGE_BASE } from '../config';

function getCastInitials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

const STAR_SLOTS = [1, 2, 3, 4, 5];

function isSameFilm(f1, f2) {
  if (!f1 || !f2) return false;
  if (f1.id !== undefined && f2.id !== undefined && f1.id !== null && f2.id !== null) {
    if (String(f1.id) === String(f2.id)) return true;
  }
  const n1 = (f1.name || f1.Name || f1.title || '').trim().toLowerCase();
  const n2 = (f2.name || f2.Name || f2.title || '').trim().toLowerCase();
  if (n1 && n2 && n1 === n2) {
    const y1 = parseInt(f1.year || f1.Year || (f1.release_date ? f1.release_date.split('-')[0] : ''), 10);
    const y2 = parseInt(f2.year || f2.Year || (f2.release_date ? f2.release_date.split('-')[0] : ''), 10);
    if (!y1 || !y2 || y1 === y2) return true;
  }
  return false;
}

function formatLogDate(dateStr) {
  if (!dateStr || typeof dateStr !== 'string') return 'Recently';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  } catch {
    return dateStr;
  }
}

function normalizeStarRating(raw, fallback = 4.0) {
  if (raw === undefined || raw === null || raw === '') return fallback;
  const r = parseFloat(raw);
  if (!Number.isFinite(r) || r <= 0) return fallback;
  return Math.min(5, Math.max(0.5, Math.round((r > 5 ? r / 2 : r) * 2) / 2));
}

function CastAvatar({ src, name }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [src]);
  if (!src || failed) {
    return <span>{getCastInitials(name)}</span>;
  }
  return <img src={src} alt={name} loading="lazy" onError={() => setFailed(true)} />;
}

function InteractiveStarRating({ rating, hoverRating, setRating, setHoverRating }) {
  const activeRating = hoverRating !== null ? hoverRating : rating;

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        background: '#090c12',
        padding: '10px 14px',
        borderRadius: '8px',
        border: '1px solid var(--border-subtle)',
        userSelect: 'none'
      }}
      onMouseLeave={() => setHoverRating(null)}
    >
      {STAR_SLOTS.map((star) => {
        const isFull = activeRating !== null && activeRating >= star;
        const isHalf = activeRating !== null && activeRating === star - 0.5;

        return (
          <div
            key={star}
            style={{
              position: 'relative',
              width: '28px',
              height: '28px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              transition: 'transform 0.12s ease'
            }}
          >
            {/* Base Background: Empty Star */}
            <Star
              size={24}
              strokeWidth={1.5}
              color="#334155"
              fill="rgba(255, 255, 255, 0.03)"
            />

            {/* Full Star Overlay */}
            {isFull && (
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  pointerEvents: 'none'
                }}
              >
                <Star
                  size={24}
                  fill="#fbbf24"
                  stroke="#fbbf24"
                  strokeWidth={1.5}
                />
              </div>
            )}

            {/* Half Star Overlay */}
            {isHalf && (
              <div
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  width: '50%',
                  height: '100%',
                  overflow: 'hidden',
                  pointerEvents: 'none'
                }}
              >
                <div
                  style={{
                    width: '28px',
                    height: '28px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}
                >
                  <Star
                    size={24}
                    fill="#fbbf24"
                    stroke="#fbbf24"
                    strokeWidth={1.5}
                  />
                </div>
              </div>
            )}

            {/* Left Half Hit Target (0.5 Step) */}
            <div
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                width: '50%',
                height: '100%',
                zIndex: 10,
                cursor: 'pointer'
              }}
              title={`${star - 0.5} Stars`}
              onMouseEnter={() => setHoverRating(star - 0.5)}
              onClick={() => setRating(star - 0.5)}
            />

            {/* Right Half Hit Target (1.0 Step) */}
            <div
              style={{
                position: 'absolute',
                top: 0,
                right: 0,
                width: '50%',
                height: '100%',
                zIndex: 10,
                cursor: 'pointer'
              }}
              title={`${star}.0 Stars`}
              onMouseEnter={() => setHoverRating(star)}
              onClick={() => setRating(star)}
            />
          </div>
        );
      })}
    </div>
  );
}

// -------------------------------------------------------------
// Component: Collection & Filmography Explorer View (Within Modal)
// -------------------------------------------------------------
function CinemaExplorerView({ navItem, onSelectFilm, diary = [] }) {
  const [data, setData] = useState({ person: null, movies: [], loading: true });

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setData({ person: null, movies: [], loading: true });

    if (navItem.type === 'person') {
      fetchPersonFilmography(navItem.name, navItem.role, { signal }).then(res => {
        if (!signal.aborted) setData({ person: res.person, movies: res.movies || [], loading: false });
      }).catch(err => {
        if (!signal.aborted) {
          console.error('TMDb filmography request failed:', err);
          setData({ person: null, movies: [], loading: false });
        }
      });
    } else if (navItem.type === 'year') {
      fetchMoviesByYear(navItem.year, { signal }).then(res => {
        if (!signal.aborted) setData({ person: null, movies: res || [], loading: false });
      }).catch(err => {
        if (!signal.aborted) {
          console.error('TMDb year collection request failed:', err);
          setData({ person: null, movies: [], loading: false });
        }
      });
    } else if (navItem.type === 'genre') {
      fetchMoviesByGenreName(navItem.genre, { signal }).then(res => {
        if (!signal.aborted) setData({ person: null, movies: res || [], loading: false });
      }).catch(err => {
        if (!signal.aborted) {
          console.error('TMDb genre collection request failed:', err);
          setData({ person: null, movies: [], loading: false });
        }
      });
    }

    return () => controller.abort();
  }, [navItem]);

  const { person, movies, loading } = data;

  return (
    <div style={{ padding: '24px 32px 36px 32px', display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {/* Header Banner */}
      <div style={{
        background: 'linear-gradient(135deg, rgba(255,255,255,0.04) 0%, rgba(255,255,255,0.01) 100%)',
        border: '1px solid rgba(255, 255, 255, 0.08)',
        borderRadius: '12px',
        padding: '24px',
        display: 'flex',
        alignItems: 'center',
        gap: '20px'
      }}>
        {navItem.type === 'person' && (
          <div style={{
            width: '84px',
            height: '84px',
            borderRadius: '50%',
            overflow: 'hidden',
            flexShrink: 0,
            background: '#131924',
            border: '2px solid rgba(251, 54, 64, 0.4)',
            boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}>
            {person?.profileUrl ? (
              <img src={person.profileUrl} alt={person.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            ) : (
              <User size={36} color="var(--text-dim)" />
            )}
          </div>
        )}

        {navItem.type === 'year' && (
          <div style={{
            width: '72px',
            height: '72px',
            borderRadius: '12px',
            background: 'rgba(251, 54, 64, 0.15)',
            border: '1px solid rgba(251, 54, 64, 0.35)',
            color: 'var(--accent-ruby)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0
          }}>
            <Calendar size={32} />
          </div>
        )}

        {navItem.type === 'genre' && (
          <div style={{
            width: '72px',
            height: '72px',
            borderRadius: '12px',
            background: 'rgba(6, 182, 212, 0.15)',
            border: '1px solid rgba(6, 182, 212, 0.35)',
            color: '#06b6d4',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0
          }}>
            <Film size={32} />
          </div>
        )}

        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
            <span style={{
              fontSize: '11px',
              fontWeight: '800',
              textTransform: 'uppercase',
              letterSpacing: '0.08em',
              color: navItem.type === 'genre' ? '#06b6d4' : 'var(--accent-ruby)',
              background: navItem.type === 'genre' ? 'rgba(6, 182, 212, 0.12)' : 'rgba(251, 54, 64, 0.12)',
              padding: '2px 8px',
              borderRadius: '4px'
            }}>
              {navItem.type === 'person' ? (navItem.role || person?.knownForDepartment || 'Filmography') : navItem.type === 'year' ? 'Year in Cinema' : 'Genre Spotlight'}
            </span>
            <span style={{ fontSize: '12px', color: 'var(--text-dim)' }}>
              {movies.length > 0 && `${movies.length} Films Available`}
            </span>
          </div>

          <h2 style={{ fontSize: '24px', fontWeight: '900', color: '#ffffff', letterSpacing: '-0.02em', margin: '0 0 6px 0' }}>
            {navItem.type === 'person' ? (person?.name || navItem.name) : navItem.type === 'year' ? `Cinema of ${navItem.year}` : `${navItem.genre} Masterpieces`}
          </h2>

          {person?.biography ? (
            <p style={{
              fontSize: '13px',
              color: 'var(--text-secondary)',
              lineHeight: '1.5',
              margin: 0,
              display: '-webkit-box',
              WebkitLineClamp: 2,
              WebkitBoxOrient: 'vertical',
              overflow: 'hidden'
            }}>
              {person.biography}
            </p>
          ) : (
            <p style={{ fontSize: '13px', color: 'var(--text-secondary)', margin: 0 }}>
              {navItem.type === 'year' 
                ? `Explore the most acclaimed and iconic cinematic releases from ${navItem.year}.`
                : navItem.type === 'genre'
                ? `Curated essential works and acclaimed films in the ${navItem.genre} category.`
                : `Filmography and works credited to ${navItem.name}.`}
            </p>
          )}
        </div>
      </div>

      {/* Movies Grid */}
      {loading ? (
        <div style={{ textAlign: 'center', padding: '60px 0', color: 'var(--text-muted)', fontSize: '14px' }}>
          Loading collection filmography from TMDb...
        </div>
      ) : movies.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '60px 0', color: 'var(--text-muted)', fontSize: '14px' }}>
          No films found for this collection.
        </div>
      ) : (
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))',
          gap: '16px'
        }}>
          {movies.map((m) => {
            const loggedMatch = (diary || []).find(d => isSameFilm(d, m));
            const isLogged = Boolean(loggedMatch);

            return (
              <div
                key={m.id}
                onClick={() => onSelectFilm(m)}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  cursor: 'pointer',
                  position: 'relative'
                }}
                className="group"
              >
                {/* Poster Container */}
                <div style={{
                  width: '100%',
                  aspectRatio: '2 / 3',
                  borderRadius: '8px',
                  overflow: 'hidden',
                  background: '#090d14',
                  border: isLogged ? '1px solid rgba(251, 54, 64, 0.4)' : '1px solid rgba(255, 255, 255, 0.08)',
                  boxShadow: '0 8px 20px rgba(0,0,0,0.6)',
                  position: 'relative',
                  transition: 'transform 0.2s ease, border-color 0.2s ease'
                }}>
                  <PosterImage
                    src={m.posterUrl || m.poster}
                    name={m.title || m.name}
                    year={m.year}
                  />

                  {/* Logged Indicator Badge */}
                  {isLogged && (
                    <div style={{
                      position: 'absolute',
                      top: '6px',
                      left: '6px',
                      background: 'rgba(9, 12, 18, 0.88)',
                      backdropFilter: 'blur(8px)',
                      border: '1px solid var(--accent-ruby)',
                      color: '#ffffff',
                      borderRadius: '4px',
                      padding: '2px 6px',
                      fontSize: '10px',
                      fontWeight: '800',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '3px',
                      boxShadow: '0 4px 10px rgba(0,0,0,0.6)'
                    }}>
                      <Check size={10} color="var(--accent-ruby)" strokeWidth={3} />
                      <span>{loggedMatch.rating ? `★ ${Number(loggedMatch.rating).toFixed(1)}` : 'LOGGED'}</span>
                    </div>
                  )}

                  {/* Community Rating Pill */}
                  {m.rating > 0 && !isLogged && (
                    <div style={{
                      position: 'absolute',
                      bottom: '6px',
                      right: '6px',
                      background: 'rgba(9, 12, 18, 0.85)',
                      backdropFilter: 'blur(6px)',
                      color: 'var(--accent-gold)',
                      borderRadius: '4px',
                      padding: '1px 5px',
                      fontSize: '10px',
                      fontWeight: '800',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '2px'
                    }}>
                      <Star size={9} fill="currentColor" />
                      <span>{m.rating.toFixed(1)}</span>
                    </div>
                  )}
                </div>

                {/* Metadata */}
                <div style={{ marginTop: '8px' }}>
                  <div style={{
                    fontSize: '13px',
                    fontWeight: '700',
                    color: '#ffffff',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis'
                  }}>
                    {m.title || m.name}
                  </div>
                  <div style={{
                    fontSize: '11.5px',
                    color: 'var(--text-muted)',
                    marginTop: '2px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between'
                  }}>
                    <span>{m.year || 'N/A'}</span>
                    {m.character && (
                      <span style={{ maxWidth: '80px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={m.character}>
                        {m.character}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function QuickLogModal({
  initialMovie = null,
  isOpen,
  returnFocusRef = null,
  onClose,
  onSaveFilm,
  onDeleteFilm,
  onToggleWatchlist,
  diary = [],
  watchlist = []
}) {
  // Navigation Stack for in-modal rabbit-hole browsing
  const [navStack, setNavStack] = useState(() => [
    { type: 'film', data: initialMovie }
  ]);

  const currentNav = navStack[navStack.length - 1] || { type: 'film', data: initialMovie };
  const selectedMovie = currentNav.type === 'film' ? currentNav.data : null;

  const [query, setQuery] = useState('');
  const [results, setSearchResults] = useState([]);
  const [enrichedData, setEnrichedData] = useState(null);
  const [richDetails, setRichDetails] = useState(null);
  const [showTrailer, setShowTrailer] = useState(false);
  const [similarMovies, setSimilarMovies] = useState([]);

  // Form State
  const [activeLogId, setActiveLogId] = useState(null); // null = Log New Screening; string/number = Edit specific screening
  const [rating, setRating] = useState(4.0);
  const [hoverRating, setHoverRating] = useState(null);
  const [review, setReview] = useState('');
  const [watchDate, setWatchDate] = useState(new Date().toISOString().split('T')[0]);
  const [isFavorite, setIsFavorite] = useState(false);
  const [isRewatch, setIsRewatch] = useState(false);
  const [contentTab, setContentTab] = useState('cast'); // 'cast' | 'similar'
  const [selectedPerson, setSelectedPerson] = useState(null); // { name, role } | null
  const [personCreditFilms, setPersonCreditFilms] = useState([]);
  const [isLoadingPersonCredits, setIsLoadingPersonCredits] = useState(false);
  const [isReviewOpen, setIsReviewOpen] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [savedSeconds, setSavedSeconds] = useState(0);
  const [isEditingProgress, setIsEditingProgress] = useState(false);
  const [progressInput, setProgressInput] = useState('');
  const autoOpenedReviewRef = useRef(false);
  const lastCwDispatchRef = useRef(0);
  const hasPendingCwSyncRef = useRef(false);
  const hasAutoCompletedRotationRef = useRef(false);


  const [watchRegion] = useState(() => {
    try {
      return localStorage.getItem('cinefy_region') || 'ID';
    } catch {
      return 'ID';
    }
  });
  // Status State
  const [isSearching, setIsSearching] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [confirmDeleteLogId, setConfirmDeleteLogId] = useState(null);
  const [deleteSuccess, setDeleteSuccess] = useState(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const selectedPersonRef = useRef(selectedPerson);
  selectedPersonRef.current = selectedPerson;
  const personTriggerRef = useRef(null);
  const personDrawerCloseRef = useRef(null);

  // Auto-clear inline delete confirmation
  useEffect(() => {
    if (!confirmDeleteLogId) return undefined;
    const t = setTimeout(() => setConfirmDeleteLogId(null), 4000);
    return () => clearTimeout(t);
  }, [confirmDeleteLogId]);

  const modalRef = useRef(null);

  // Find all screenings for this movie in the diary
  const movieLogs = useMemo(() => {
    if (!selectedMovie) return [];
    return (diary || []).filter(d => isSameFilm(d, selectedMovie));
  }, [diary, selectedMovie]);

  // Sort screenings descending by watch date
  const sortedLogs = useMemo(() => {
    return [...movieLogs].sort((a, b) => {
      const da = new Date(a.date || a.Watched_Date || a.Date || 0);
      const db = new Date(b.date || b.Watched_Date || b.Date || 0);
      return db - da;
    });
  }, [movieLogs]);

  const isLogged = movieLogs.length > 0;
  const isEditing = Boolean(activeLogId);
  const inWatchlist = selectedMovie ? (watchlist || []).some(w => isSameFilm(w, selectedMovie)) : false;

  // Initialize or reset modal navigation when opened from outside
  useEffect(() => {
    if (isOpen) {
      setNavStack([{ type: 'film', data: initialMovie }]);
      setSelectedPerson(null);
      setConfirmDeleteLogId(null);
      setDeleteSuccess(false);
      setSavedSuccess(false);
    }
  }, [isOpen, initialMovie]);

  // Sync Form State when selectedMovie changes
  useEffect(() => {
    if (selectedMovie) {
      const exactMatch = (diary || []).find(d => selectedMovie.id && d.id === selectedMovie.id);
      const matched = exactMatch || (diary || []).find(d => isSameFilm(d, selectedMovie));

      if (exactMatch) {
        setActiveLogId(exactMatch.id);
        setRating(normalizeStarRating(exactMatch.rating, 4.0));
        setReview(exactMatch.review || '');
        setWatchDate(exactMatch.date || exactMatch.Watched_Date || exactMatch.Date || new Date().toISOString().split('T')[0]);
        setIsFavorite(Boolean(exactMatch.isFavorite || exactMatch.liked));
        setIsRewatch(Boolean(exactMatch.rewatch));
      } else if (matched) {
        setActiveLogId(matched.id);
        setRating(normalizeStarRating(matched.rating, 4.0));
        setReview(matched.review || '');
        setWatchDate(matched.date || matched.Watched_Date || matched.Date || new Date().toISOString().split('T')[0]);
        setIsFavorite(Boolean(matched.isFavorite || matched.liked));
        setIsRewatch(Boolean(matched.rewatch));
      } else {
        setActiveLogId(null);
        setRating(normalizeStarRating(selectedMovie.rating, null));
        setReview('');
        setWatchDate(new Date().toISOString().split('T')[0]);
        setIsFavorite(false);
        setIsRewatch(false);
      }
    } else {
      setEnrichedData(null);
      setActiveLogId(null);
      setQuery('');
      setSearchResults([]);
      setRating(4.0);
      setReview('');
      setWatchDate(new Date().toISOString().split('T')[0]);
      setIsFavorite(false);
      setIsRewatch(false);
    }
  }, [selectedMovie, diary]);

  // Fetch enriched TMDb metadata (backdrop, tagline, cast, TMDb rating, runtime)
  useEffect(() => {
    if (!isOpen || !selectedMovie) {
      setEnrichedData(null);
      setRichDetails(null);
      setShowTrailer(false);
      setSimilarMovies([]);
      return;
    }

    setRichDetails(null);
    setShowTrailer(false);

    const title = sanitizeTitle(selectedMovie.title || selectedMovie.name || selectedMovie.Name);
    const year = selectedMovie.year || selectedMovie.Year;
    const directTmdbId = selectedMovie.tmdbId || selectedMovie.id;

    const controller = new AbortController();
    const { signal } = controller;
    if (directTmdbId) {
      fetchRichMovieDetails(directTmdbId, undefined, { signal }).then(rich => {
        if (!signal.aborted && rich) setRichDetails(rich);
      }).catch(() => {});
    }

    fetchMovieMetadataByName(title, year, { signal }).then(meta => {
      if (!signal.aborted && meta) {
        setEnrichedData(meta);
        const tmdbId = meta.tmdbId || directTmdbId;
        if (tmdbId && !directTmdbId) {
          fetchRichMovieDetails(tmdbId, undefined, { signal }).then(rich => {
            if (!signal.aborted && rich) setRichDetails(rich);
          }).catch(() => {});
        }
        fetchSimilarMovies(tmdbId, title, year, { signal }).then(sim => {
          if (!signal.aborted) setSimilarMovies(sim || []);
        }).catch(err => {
          if (!signal.aborted) console.error('TMDb recommendations request failed:', err);
        });
      }
    }).catch(() => {});

    return () => controller.abort();
  }, [selectedMovie, isOpen]);

  // Navigation handlers
  const handlePushFilm = (movie) => {
    modalRef.current?.focus();
    setSelectedPerson(null);
    setNavStack(prev => [...prev, { type: 'film', data: movie }]);
  };

  const handleTogglePersonDrawer = (name, role = 'Actor', id = null) => {
    if (!name || name === 'Director' || name === 'Unknown Director') return;
    const isClosing = selectedPersonRef.current?.name === name && selectedPersonRef.current?.role === role;
    if (!isClosing) personTriggerRef.current = document.activeElement;
    setSelectedPerson(prev => (prev?.name === name && prev?.role === role ? null : { id, name, role }));
    if (role === 'Director') {
      setContentTab('cast');
    }
  };

  const handlePushPerson = (name, role = 'Actor') => {
    if (!name || name === 'Director' || name === 'Unknown Director') return;
    setNavStack(prev => [...prev, { type: 'person', name, role }]);
  };

  const handlePushYear = (year) => {
    if (!year || isNaN(year)) return;
    setNavStack(prev => [...prev, { type: 'year', year: parseInt(year, 10) }]);
  };

  const handlePushGenre = (genre) => {
    if (!genre || genre === 'Cinema') return;
    setNavStack(prev => [...prev, { type: 'genre', genre }]);
  };

  const handleBack = () => {
    if (navStack.length > 1) {
      setNavStack(prev => prev.slice(0, -1));
    }
  };

  // When a user selects a movie from search results
  const handleSelectSearchedMovie = (movie) => {
    setNavStack(prev => [...prev, { type: 'film', data: movie }]);
  };

  // Switch to Log New Screening mode
  const handleSwitchToNewScreening = () => {
    setActiveLogId(null);
    setRating(4.0);
    setHoverRating(null);
    setReview('');
    setWatchDate(new Date().toISOString().split('T')[0]);
    setIsRewatch(movieLogs.length > 0);
    setConfirmDeleteLogId(null);
    setIsReviewOpen(false);
  };

  // Switch to Edit a specific screening
  const handleSelectScreeningToEdit = (log) => {
    setActiveLogId(log.id);
    setRating(normalizeStarRating(log.rating, 4.0));
    setHoverRating(null);
    setReview(log.review || '');
    setWatchDate(log.date || log.Watched_Date || log.Date || new Date().toISOString().split('T')[0]);
    setIsFavorite(Boolean(log.isFavorite || log.liked));
    setIsRewatch(Boolean(log.rewatch));
    setConfirmDeleteLogId(null);
    setIsReviewOpen(true);
  };

  // Lock body scroll while the dialog is open.
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    }
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return undefined;

    const previouslyFocusedElement =
      returnFocusRef?.current instanceof HTMLElement && returnFocusRef.current.isConnected
        ? returnFocusRef.current
        : document.activeElement;
    modalRef.current?.focus();
    const handleDialogKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (selectedPersonRef.current) {
          setSelectedPerson(null);
        } else {
          onCloseRef.current();
        }
        return;
      }
      if (event.key !== 'Tab') return;

      const focusableElements = Array.from(
        modalRef.current?.querySelectorAll(
          'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), iframe, a[href], [tabindex]:not([tabindex="-1"])'
        ) || []
      ).filter((element) => element.getClientRects().length > 0);
      if (focusableElements.length === 0) {
        event.preventDefault();
        modalRef.current?.focus();
        return;
      }

      const first = focusableElements[0];
      const last = focusableElements[focusableElements.length - 1];
      const focusIsOutsideDialog = !modalRef.current?.contains(document.activeElement);
      const focusIsOnDialog = document.activeElement === modalRef.current;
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
      if (
        previouslyFocusedElement instanceof HTMLElement &&
        previouslyFocusedElement !== document.body
      ) {
        previouslyFocusedElement.focus();
      }
    };
  }, [isOpen, returnFocusRef]);

  useEffect(() => {
    if (selectedPerson) {
      personDrawerCloseRef.current?.focus();
    } else if (personTriggerRef.current instanceof HTMLElement && personTriggerRef.current.isConnected) {
      personTriggerRef.current.focus();
    }
  }, [selectedPerson]);

  useOutsideClick(modalRef, () => {
    if (isOpen) onClose();
  });

  // Debounced TMDb search
  useEffect(() => {
    if (!isOpen || !query.trim()) {
      setSearchResults([]);
      setIsSearching(false);
      return;
    }

    const controller = new AbortController();
    const t = setTimeout(async () => {
      setIsSearching(true);
      try {
        const res = await searchTMDbMovies(query, { signal: controller.signal });
        if (!controller.signal.aborted) setSearchResults(res);
      } catch (err) {
        if (!controller.signal.aborted) console.error('TMDb search request failed:', err);
      } finally {
        if (!controller.signal.aborted) setIsSearching(false);
      }
    }, 250);

    return () => {
      clearTimeout(t);
      controller.abort();
    };
  }, [query, isOpen]);

  // Handle Save / Update Log
  const handleSubmit = (e) => {
    e.preventDefault();
    if (!selectedMovie) return;

    const d = new Date(watchDate);
    const monthYear = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const dayOfWeek = d.toLocaleDateString('en-US', { weekday: 'long' });
    const yearVal = enrichedData?.year || selectedMovie.year || selectedMovie.Year;
    const decade = yearVal ? `${Math.floor(parseInt(yearVal, 10) / 10) * 10}s` : '2020s';

    onSaveFilm({
      id: isEditing ? activeLogId : undefined,
      name: selectedMovie.title || selectedMovie.name || selectedMovie.Name,
      year: parseInt(yearVal, 10) || 2024,
      date: watchDate,
      monthYear,
      dayOfWeek,
      rating: rating !== null && rating !== undefined ? normalizeStarRating(rating, null) : null,
      director: enrichedData?.director || selectedMovie.director || selectedMovie.Director || 'Director',
      genre: enrichedData?.genre || selectedMovie.genre || selectedMovie.Genre || 'Cinema',
      overview: enrichedData?.overview || selectedMovie.overview || selectedMovie.Overview || '',
      poster: enrichedData?.poster || selectedMovie.posterUrl || selectedMovie.poster || selectedMovie.Poster || null,
      runtime: enrichedData?.runtime || selectedMovie.runtime || selectedMovie.Runtime || 115,
      tagline: enrichedData?.tagline || selectedMovie.tagline || '',
      tmdbId: enrichedData?.tmdbId || selectedMovie.tmdbId || (typeof selectedMovie.id === 'number' ? selectedMovie.id : null),
      directors: enrichedData?.directors || selectedMovie.directors || undefined,
      directorCredits: enrichedData?.directorCredits || selectedMovie.directorCredits || undefined,
      genres: enrichedData?.genres || undefined,
      productionCountries: enrichedData?.productionCountries || selectedMovie.productionCountries || undefined,
      originCountry: enrichedData?.originCountry || selectedMovie.originCountry || undefined,
      originalLanguage: enrichedData?.originalLanguage || selectedMovie.originalLanguage || undefined,
      spokenLanguages: enrichedData?.spokenLanguages || selectedMovie.spokenLanguages || undefined,
      voteAverage: enrichedData?.voteAverage || selectedMovie.voteAverage || selectedMovie.rating || undefined,
      isFavorite,
      rewatch: isRewatch || (!isEditing && movieLogs.length > 0),
      decade,
      review
    }, isEditing, activeLogId);

    setSavedSuccess(true);
    setTimeout(() => {
      setSavedSuccess(false);
      onClose();
    }, 600);
  };

  // Handle Delete Log (any screening entry)
  const handleDelete = (logId = activeLogId) => {
    if (!selectedMovie || !onDeleteFilm || !logId) return;
    onDeleteFilm(selectedMovie, logId);
    setDeleteSuccess(true);
    setTimeout(() => {
      setDeleteSuccess(false);
      setConfirmDeleteLogId(null);
      if (movieLogs.length > 1) {
        const remaining = movieLogs.filter(m => m.id !== logId);
        if (remaining.length > 0) {
          handleSelectScreeningToEdit(remaining[0]);
          return;
        }
      }
      onClose();
    }, 500);
  };

  // Extracted Metadata fields
  const activeDisplayRating = hoverRating !== null ? hoverRating : rating;
  const filmTitle = enrichedData?.title || sanitizeTitle(selectedMovie?.title || selectedMovie?.name || selectedMovie?.Name);
  const filmYear = enrichedData?.year || selectedMovie?.year || selectedMovie?.Year;
  const filmPoster = enrichedData?.poster || selectedMovie?.posterUrl || selectedMovie?.poster || selectedMovie?.Poster
    || (selectedMovie?.poster_path ? `${TMDB_IMAGE_BASE}${selectedMovie.poster_path}` : null);
  const filmBackdrop = enrichedData?.backdrop || selectedMovie?.backdropUrl || selectedMovie?.backdrop;
  const filmDirector = enrichedData?.director || selectedMovie?.director || selectedMovie?.Director;
  const filmDirectorId = enrichedData?.directorId || selectedMovie?.directorId || null;
  const filmGenres = enrichedData?.genres || (selectedMovie?.genre ? selectedMovie.genre.split(',').map(s => s.trim()) : ['Cinema']);
  const filmRuntime = enrichedData?.runtime || selectedMovie?.runtime || selectedMovie?.Runtime;
  const filmOverview = enrichedData?.overview || selectedMovie?.overview || selectedMovie?.Overview;
  const filmTagline = enrichedData?.tagline || selectedMovie?.tagline;
  const filmVoteAverage = enrichedData?.voteAverage || selectedMovie?.rating;
  const filmVoteCount = enrichedData?.voteCount;
  const filmCast = enrichedData?.cast || [];
  const filmTmdbId = enrichedData?.tmdbId || selectedMovie?.tmdbId || (typeof selectedMovie?.id === 'number' ? selectedMovie.id : null);

  // Sync open film's TMDb ID to ?movie=<tmdbId>
  useEffect(() => {
    if (!isOpen || !filmTmdbId) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get('movie') !== String(filmTmdbId)) {
      url.searchParams.set('movie', String(filmTmdbId));
      window.history.pushState({ movie: filmTmdbId }, '', url.toString());
    }
  }, [isOpen, filmTmdbId]);

  // Update browser tab title when modal is open
  useEffect(() => {
    if (!isOpen) return;
    const prevTitle = document.title;
    if (filmTitle) {
      document.title = filmYear ? `${filmTitle} (${filmYear}) • Cinefy` : `${filmTitle} • Cinefy`;
    }
    return () => {
      document.title = prevTitle;
    };
  }, [isOpen, filmTitle, filmYear]);

  // Reset selectedPerson when switching films
  useEffect(() => {
    setSelectedPerson(null);
    setPersonCreditFilms([]);
  }, [selectedMovie]);

  // Fetch person filmography credits to match against local diary & watchlist
  useEffect(() => {
    if (!selectedPerson?.name) {
      setPersonCreditFilms([]);
      setIsLoadingPersonCredits(false);
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    setIsLoadingPersonCredits(true);
    const fetchCredits = selectedPerson.id
      ? fetchPersonFilmography(selectedPerson.id, '', { signal })
      : fetchPersonFilmography(selectedPerson.name, selectedPerson.role, { signal }).then(res => res?.movies || []);

    fetchCredits
      .then(movies => {
        if (!signal.aborted) {
          setPersonCreditFilms(Array.isArray(movies) ? movies : []);
          setIsLoadingPersonCredits(false);
        }
      })
      .catch(err => {
        if (!signal.aborted) {
          console.error('TMDb person credits request failed:', err);
          setIsLoadingPersonCredits(false);
        }
      });
    return () => controller.abort();
  }, [selectedPerson]);

  const personLibraryMatches = useMemo(() => {
    if (!selectedPerson?.name) return { inDiary: [], onWatchlist: [] };
    const targetLower = selectedPerson.name.trim().toLowerCase();

    const matchesPerson = (film) => {
      const dir = (film.director || film.Director || '').toLowerCase();
      if (dir && dir.split(',').some(d => d.trim() === targetLower)) return true;

      const castField = film.cast || film.actors || film.Actors;
      if (Array.isArray(castField)) {
        if (castField.some(c => (typeof c === 'string' ? c : c?.name || '').trim().toLowerCase() === targetLower)) {
          return true;
        }
      } else if (typeof castField === 'string' && castField.toLowerCase().includes(targetLower)) {
        return true;
      }

      if (personCreditFilms.length > 0 && personCreditFilms.some(cm => isSameFilm(film, cm))) {
        return true;
      }
      return false;
    };

    const dedupeFilms = (items) => {
      const seen = [];
      for (const item of items) {
        if (!seen.some(s => isSameFilm(s, item))) {
          seen.push(item);
        }
      }
      return seen;
    };

    return {
      inDiary: dedupeFilms((diary || []).filter(matchesPerson)),
      onWatchlist: dedupeFilms((watchlist || []).filter(matchesPerson))
    };
  }, [selectedPerson, diary, watchlist, personCreditFilms]);

  // Filmography with user's library films (diary/watchlist) sorted to the top
  const personCreditFilmsSorted = useMemo(() => {
    if (!personCreditFilms.length) return personCreditFilms;
    const isInLibrary = (film) => {
      const filmObj = {
        id: film.id,
        title: film.title,
        name: film.title,
        year: film.year || (film.release_date ? parseInt(film.release_date.split('-')[0], 10) : null)
      };
      return personLibraryMatches.inDiary.some(d => isSameFilm(d, filmObj)) ||
        personLibraryMatches.onWatchlist.some(w => isSameFilm(w, filmObj));
    };
    return [...personCreditFilms].sort((a, b) => (isInLibrary(b) ? 1 : 0) - (isInLibrary(a) ? 1 : 0));
  }, [personCreditFilms, personLibraryMatches]);

  // Sync Continue Watching state when selectedMovie changes
  useEffect(() => {
    autoOpenedReviewRef.current = false;
    lastCwDispatchRef.current = 0;
    hasPendingCwSyncRef.current = false;
    hasAutoCompletedRotationRef.current = false;
    if (!selectedMovie) {
      setIsPlaying(false);
      setSavedSeconds(0);
      return;
    }
    let initialSec = Number(selectedMovie.progressSeconds || 0);
    if (!initialSec && filmTmdbId) {
      try {
        const list = JSON.parse(localStorage.getItem('cinefy_continue_watching') || '[]');
        const found = Array.isArray(list) ? list.find((item) => Number(item.id) === Number(filmTmdbId)) : null;
        if (found?.progressSeconds) initialSec = Number(found.progressSeconds);
      } catch {
        // ignore storage errors
      }
    }
    setSavedSeconds(Math.max(0, Math.floor(initialSec)));
    setIsEditingProgress(false);
    setProgressInput(initialSec > 0 ? String(Math.floor(initialSec / 60)) : '');
    setIsPlaying(Boolean(selectedMovie.autoPlay));
  }, [selectedMovie, filmTmdbId]);

  // Listen to vidy.st postMessage progress updates while player is mounted
  useEffect(() => {
    if (!isPlaying || !filmTmdbId) return;

    const handlePlayerMessage = (event) => {
      if (event.origin && !event.origin.includes('vidy.st')) return;

      let payload = event.data;
      if (typeof payload === 'string') {
        try {
          payload = JSON.parse(payload);
        } catch {
          return;
        }
      }
      if (!payload || typeof payload !== 'object') return;

      const dataObj = payload.data && typeof payload.data === 'object' ? payload.data : payload;
      const rawCurrent = dataObj.currentTime ?? dataObj.time ?? dataObj.progress?.watched ?? payload.currentTime;
      const rawDuration = dataObj.duration ?? dataObj.progress?.duration ?? payload.duration;
      const rawProgress = typeof dataObj.progress === 'number' ? dataObj.progress : (typeof payload.progress === 'number' ? payload.progress : null);

      const progressSeconds = Math.max(0, Math.floor(Number(rawCurrent) || 0));
      const durationSeconds = Math.max(0, Math.floor(Number(rawDuration) || 0));

      if (progressSeconds === 0 && rawProgress === null) return;

      const ratio = durationSeconds > 0
        ? progressSeconds / durationSeconds
        : (rawProgress !== null ? (rawProgress > 1 ? rawProgress / 100 : rawProgress) : 0);

      let posterPath = selectedMovie?.poster_path || null;
      if (!posterPath && typeof filmPoster === 'string' && filmPoster.includes('/t/p/')) {
        const idx = filmPoster.indexOf('/t/p/');
        const rest = filmPoster.slice(idx + 5);
        const slashIdx = rest.indexOf('/');
        if (slashIdx !== -1) posterPath = rest.slice(slashIdx);
      }

      try {
        const existing = JSON.parse(localStorage.getItem('cinefy_continue_watching') || '[]');
        const list = Array.isArray(existing) ? existing.filter((item) => Number(item.id) !== Number(filmTmdbId)) : [];
        list.unshift({
          id: filmTmdbId,
          title: filmTitle || 'Untitled',
          poster_path: posterPath,
          poster: filmPoster || null,
          release_date: filmYear ? `${filmYear}-01-01` : (selectedMovie?.release_date || ''),
          progressSeconds,
          durationSeconds,
          updatedAt: new Date().toISOString()
        });
        localStorage.setItem('cinefy_continue_watching', JSON.stringify(list.slice(0, 20)));
        const isPauseEvent = payload?.event === 'pause' || payload?.type === 'pause' || dataObj?.event === 'pause' || dataObj?.paused === true;
        const now = Date.now();
        if (ratio >= 0.85 && !hasAutoCompletedRotationRef.current) {
          hasAutoCompletedRotationRef.current = true;
          markActiveSlotCompletedByFilm(selectedMovie, user?.id || null);
        }
        if (isPauseEvent || ratio >= 0.85 || now - lastCwDispatchRef.current >= 15000) {
          lastCwDispatchRef.current = now;
          hasPendingCwSyncRef.current = false;
    hasAutoCompletedRotationRef.current = false;
          window.dispatchEvent(new CustomEvent('cinefy:continue-watching-updated', {
            detail: { tmdbId: filmTmdbId }
          }));
        } else {
          hasPendingCwSyncRef.current = true;
        }
      } catch {
        // ignore storage errors
      }

      if (ratio >= 0.85 && movieLogs.length === 0 && !autoOpenedReviewRef.current) {
        autoOpenedReviewRef.current = true;
        setWatchDate(new Date().toISOString().split('T')[0]);
        setIsReviewOpen(true);
      }
    };

    window.addEventListener('message', handlePlayerMessage);
    return () => {
      window.removeEventListener('message', handlePlayerMessage);
      if (hasPendingCwSyncRef.current) {
        hasPendingCwSyncRef.current = false;
    hasAutoCompletedRotationRef.current = false;
        lastCwDispatchRef.current = Date.now();
        window.dispatchEvent(new CustomEvent('cinefy:continue-watching-updated', {
          detail: { tmdbId: filmTmdbId }
        }));
      }
    };
  }, [isPlaying, filmTmdbId, filmTitle, filmPoster, filmYear, selectedMovie, movieLogs.length]);

  return createPortal(
    <MotionConfig reducedMotion="user">
    <AnimatePresence>
      {isOpen && (
        <div 
          className="fixed inset-0 grid place-items-center z-[500] p-4 overflow-y-auto" 
          style={{ 
            position: 'fixed', 
            inset: 0, 
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            width: '100vw',
            height: '100vh',
            display: 'flex', 
            alignItems: 'center', 
            justifyContent: 'center', 
            zIndex: 999, 
            padding: '16px' 
          }}
        >
          {/* 1. Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            style={{
              position: 'fixed',
              inset: 0,
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              width: '100vw',
              height: '100vh',
              background: 'rgba(5, 7, 10, 0.88)',
              backdropFilter: 'blur(20px)',
              WebkitBackdropFilter: 'blur(20px)',
              zIndex: 1
            }}
          />

          {/* 2. Letterboxd Film Dossier & Explorer Modal */}
          <motion.div
            ref={modalRef}
            role="dialog"
            aria-modal="true"
            aria-label={selectedMovie ? `${filmTitle || 'Film'} details and screening log` : 'Find Film Dossier'}
            tabIndex={-1}
            initial={{ opacity: 0, scale: 0.94, y: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 18 }}
            transition={{ type: "spring", damping: 28, stiffness: 340 }}
            style={{
              position: 'relative',
              width: '100%',
              maxWidth: '980px',
              maxHeight: '92vh',
              overflowY: 'auto',
              background: '#0d121c',
              border: '1px solid rgba(255, 255, 255, 0.09)',
              borderRadius: 'var(--radius-lg)',
              boxShadow: '0 32px 80px rgba(0, 0, 0, 0.95), 0 0 0 1px rgba(255, 255, 255, 0.05)',
              zIndex: 10,
              display: 'flex',
              flexDirection: 'column'
            }}
          >
            {/* Top Navigation Bar (Back Button + Close Button) */}
            <div style={{
              position: 'sticky',
              top: 0,
              left: 0,
              right: 0,
              zIndex: 40,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '12px 18px',
              background: 'rgba(13, 18, 28, 0.75)',
              backdropFilter: 'blur(16px)',
              borderBottom: navStack.length > 1 ? '1px solid rgba(255, 255, 255, 0.08)' : 'none'
            }}>
              {/* Left Side: Back History Button */}
              {navStack.length > 1 ? (
                <button
                  type="button"
                  onClick={handleBack}
                  style={{
                    background: 'rgba(255, 255, 255, 0.06)',
                    border: '1px solid rgba(255, 255, 255, 0.12)',
                    color: '#ffffff',
                    borderRadius: '20px',
                    padding: '6px 14px',
                    fontSize: '12.5px',
                    fontWeight: '700',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease'
                  }}
                  onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--accent-ruby)'; }}
                  onMouseLeave={(e) => { e.currentTarget.style.background = 'rgba(255, 255, 255, 0.06)'; }}
                >
                  <ArrowLeft size={14} />
                  <span>Back</span>
                </button>
              ) : (
                <div />
              )}

              {/* Right Side: Close Button */}
              <button
                type="button"
                onClick={onClose}
                aria-label="Close film dialog"
                style={{
                  width: '44px',
                  height: '44px',
                  borderRadius: '50%',
                  background: 'rgba(255, 255, 255, 0.06)',
                  border: '1px solid rgba(255, 255, 255, 0.12)',
                  color: '#ffffff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease'
                }}
                title="Close (Esc)"
                onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--accent-ruby)'; }}
                onMouseLeave={(e) => { e.currentTarget.style.background = 'rgba(255, 255, 255, 0.06)'; }}
              >
                <X size={16} />
              </button>
            </div>

            {/* Mode A: Person / Year / Genre Explorer View */}
            {currentNav.type !== 'film' ? (
              <CinemaExplorerView
                navItem={currentNav}
                onSelectFilm={handlePushFilm}
                diary={diary}
              />
            ) : !selectedMovie ? (
              /* Mode B: Search Mode (when no movie selected) */
              <div style={{ padding: '32px' }}>
                <div style={{ marginBottom: '24px' }}>
                  <h2 style={{ fontSize: '22px', fontWeight: '900', color: '#ffffff', letterSpacing: '-0.02em' }}>
                    Find Film Dossier
                  </h2>
                  <p style={{ fontSize: '13.5px', color: 'var(--text-secondary)', marginTop: '4px' }}>
                    Search the TMDb catalog to explore cast, metadata, and log screenings
                  </p>
                </div>

                <div className="form-group" style={{ marginBottom: '20px' }}>
                  <div style={{ position: 'relative' }}>
                    <Search size={18} style={{ position: 'absolute', left: '16px', top: '15px', color: 'var(--text-dim)' }} />
                    <input
                      type="text"
                      className="form-input"
                      style={{ paddingLeft: '46px', height: '48px', fontSize: '15px' }}
                      placeholder="Search title (e.g. When Harry Met Sally, Interstellar, Heat)..."
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      autoFocus
                    />
                  </div>
                </div>

                {/* Search Results */}
                <div style={{ maxHeight: '380px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {isSearching ? (
                    <div style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '36px', fontSize: '14px' }}>
                      Searching TMDb catalog...
                    </div>
                  ) : results.length === 0 && query ? (
                    <div style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '36px', fontSize: '14px' }}>
                      No films found for "{query}"
                    </div>
                  ) : (
                    results.map(m => {
                      const logsForMovie = (diary || []).filter(d => isSameFilm(d, m));
                      const hasLogs = logsForMovie.length > 0;

                      return (
                        <div
                          key={m.id}
                          onClick={() => handleSelectSearchedMovie(m)}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '14px',
                            padding: '12px 16px',
                            borderRadius: '8px',
                            cursor: 'pointer',
                            background: hasLogs ? 'rgba(251, 54, 64, 0.08)' : 'var(--bg-card)',
                            border: `1px solid ${hasLogs ? 'rgba(251, 54, 64, 0.35)' : 'var(--border-subtle)'}`,
                            transition: 'all 0.15s ease'
                          }}
                          onMouseEnter={(e) => {
                            e.currentTarget.style.borderColor = hasLogs ? 'var(--accent-ruby)' : 'var(--border-hover)';
                            e.currentTarget.style.background = hasLogs ? 'rgba(251, 54, 64, 0.14)' : 'var(--bg-card-hover)';
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.borderColor = hasLogs ? 'rgba(251, 54, 64, 0.35)' : 'var(--border-subtle)';
                            e.currentTarget.style.background = hasLogs ? 'rgba(251, 54, 64, 0.08)' : 'var(--bg-card)';
                          }}
                        >
                          <div style={{ width: '42px', height: '62px', borderRadius: '4px', overflow: 'hidden', flexShrink: 0, background: '#0a0d14' }}>
                            <PosterImage
                              src={m.posterUrl}
                              name={m.title}
                              year={m.year}
                            />
                          </div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                              <div style={{ fontWeight: '800', fontSize: '15px', color: '#ffffff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                {m.title}
                              </div>
                              {hasLogs && (
                                <span style={{
                                  fontSize: '10px',
                                  fontWeight: '800',
                                  color: '#ff5e66',
                                  background: 'rgba(251, 54, 64, 0.18)',
                                  padding: '2px 6px',
                                  borderRadius: '3px',
                                  textTransform: 'uppercase',
                                  flexShrink: 0
                                }}>
                                  {logsForMovie.length === 1 ? 'Logged 1x' : `Logged ${logsForMovie.length}x`}
                                </span>
                              )}
                            </div>
                            <div style={{ fontSize: '12.5px', color: 'var(--text-muted)', marginTop: '3px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                              <span>{m.year || 'N/A'}</span>
                              {m.rating > 0 && (
                                <>
                                  <span>•</span>
                                  <span style={{ color: 'var(--accent-gold)', display: 'inline-flex', alignItems: 'center', gap: '3px', fontWeight: '700' }}>
                                    <Star size={12} fill="currentColor" /> {m.rating.toFixed(1)} TMDb
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            ) : (
              /* Mode C: Full Letterboxd Cinema Dossier Modal */
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                {/* 1. Hero Backdrop Header */}
                <div style={{
                  position: 'relative',
                  height: isPlaying ? '0px' : '220px',
                  width: '100%',
                  overflow: 'hidden',
                  marginTop: isPlaying ? '0px' : '-56px',
                  background: 'linear-gradient(180deg, #182234 0%, #0d121c 100%)'
                }}>
                  {!isPlaying && filmBackdrop && (
                    <img
                      src={filmBackdrop}
                      alt=""
                      aria-hidden="true"
                      style={{
                        position: 'absolute',
                        inset: 0,
                        width: '100%',
                        height: '100%',
                        objectFit: 'cover',
                        objectPosition: 'center 25%',
                        opacity: 0.55,
                        filter: 'brightness(0.9)'
                      }}
                    />
                  )}

                  {/* Gradient Fade Overlays */}
                  <div style={{
                    position: 'absolute',
                    inset: 0,
                    background: 'linear-gradient(180deg, rgba(13, 18, 28, 0.15) 0%, rgba(13, 18, 28, 0.75) 60%, #0d121c 100%)'
                  }} />
                  <div style={{
                    position: 'absolute',
                    inset: 0,
                    background: 'linear-gradient(90deg, rgba(13, 18, 28, 0.85) 0%, transparent 40%, transparent 60%, rgba(13, 18, 28, 0.85) 100%)'
                  }} />
                </div>

                {/* 2. Main 3-Column Dossier Content */}
                <div style={{
                  padding: '0 32px 32px 32px',
                  marginTop: isPlaying ? '12px' : '-72px',
                  position: 'relative',
                  zIndex: 10
                }}>
                  <div className="film-dossier-grid">
                    {showTrailer && richDetails?.trailerKey && (
                      <div className="vidy-player-container" style={{ marginBottom: '12px' }}>
                        <iframe
                          className="vidy-player-iframe"
                          src={`https://www.youtube-nocookie.com/embed/${richDetails.trailerKey}?autoplay=1&rel=0`}
                          title={`${filmTitle} Trailer`}
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                          allowFullScreen
                        />
                      </div>
                    )}
                    {isPlaying && filmTmdbId && (
                      <div className="vidy-player-container" style={{ gridColumn: '1 / -1' }}>
                        <iframe
                          src={`https://www.vidy.st/movie/${filmTmdbId}?color=F43F5E&autoplay=true&progress=${savedSeconds}`}
                          allow="encrypted-media; autoplay *; fullscreen *"
                          allowFullScreen
                          className="vidy-player-iframe"
                          title={`Watch ${filmTitle}`}
                        />
                      </div>
                    )}
                    {/* =========================================================
                        COLUMN 1: POSTER & QUICK METADATA (~190px)
                        ========================================================= */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                      {/* Movie Poster */}
                      <div style={{
                        width: '100%',
                        aspectRatio: '2 / 3',
                        borderRadius: '10px',
                        overflow: 'hidden',
                        background: '#0a0d14',
                        boxShadow: '0 16px 36px rgba(0,0,0,0.85), 0 0 0 1px rgba(255,255,255,0.12)',
                        flexShrink: 0
                      }}>
                        <PosterImage
                          src={filmPoster}
                          name={filmTitle}
                          year={filmYear}
                        />
                      </div>

                      {/* TMDb Community Rating & Specs Pill */}
                      <div style={{
                        background: 'rgba(255, 255, 255, 0.02)',
                        border: '1px solid rgba(255, 255, 255, 0.06)',
                        borderRadius: '6px',
                        padding: '10px 12px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '6px'
                      }}>
                        {filmVoteAverage > 0 && (
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '4px', color: '#cbd5e1', fontWeight: '700', fontSize: '12px' }}>
                              <Star size={12} fill="#94a3b8" color="#94a3b8" />
                              <span>{filmVoteAverage.toFixed(1)} TMDb</span>
                            </div>
                            {filmVoteCount > 0 && (
                              <span style={{ fontSize: '11px', color: '#64748b' }}>
                                {filmVoteCount.toLocaleString()} votes
                              </span>
                            )}
                          </div>
                        )}

                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: '#94a3b8' }}>
                          <Clock size={12} color="#64748b" />
                          <span>{filmYear || 'N/A'}{filmRuntime ? ` • ${filmRuntime} min` : ''}</span>
                        </div>
                      </div>

                      {/* Interactive Genre Badges - Monochrome Slate */}
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
                        {filmGenres.map((genreName, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => handlePushGenre(genreName)}
                            style={{
                              background: 'rgba(255, 255, 255, 0.03)',
                              border: '1px solid rgba(148, 163, 184, 0.16)',
                              borderRadius: '4px',
                              padding: '4px 8px',
                              fontSize: '11px',
                              fontWeight: '600',
                              color: '#94a3b8',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '4px',
                              transition: 'all 0.15s ease'
                            }}
                            title={`Browse top ${genreName} movies`}
                            onMouseEnter={(e) => { e.currentTarget.style.borderColor = 'rgba(148, 163, 184, 0.4)'; e.currentTarget.style.color = '#f1f5f9'; }}
                            onMouseLeave={(e) => { e.currentTarget.style.borderColor = 'rgba(148, 163, 184, 0.16)'; e.currentTarget.style.color = '#94a3b8'; }}
                          >
                            <Tag size={10} style={{ opacity: 0.6 }} />
                            <span>{genreName}</span>
                          </button>
                        ))}
                      </div>

                      {filmTmdbId && (
                        <>
                          <button
                            type="button"
                            className={isPlaying ? 'btn-secondary vidy-toggle-btn active' : 'btn-primary vidy-toggle-btn'}
                            onClick={() => setIsPlaying((prev) => !prev)}
                          >
                            {isPlaying ? (
                              <>
                                <X size={14} />
                                <span>Close Player</span>
                              </>
                            ) : (
                              <>
                                <Play size={14} fill="currentColor" />
                                <span>Watch Film</span>
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            className="btn-secondary vidy-toggle-btn"
                            onClick={() => {
                              setProgressInput(savedSeconds > 0 ? String(Math.floor(savedSeconds / 60)) : '');
                              setIsEditingProgress((prev) => !prev);
                            }}
                            style={{ marginTop: '6px', fontSize: '12px' }}
                          >
                            <span>
                              {savedSeconds > 0
                                ? `Update Progress (${Math.floor(savedSeconds / 60)}m)`
                                : 'Update Progress'}
                            </span>
                          </button>

                          {isEditingProgress && (
                            <form
                              onSubmit={(e) => {
                                e.preventDefault();
                                const raw = progressInput.trim();
                                if (!raw) return;
                                let mins = NaN;
                                if (raw.includes(':')) {
                                  const [hStr, mStr] = raw.split(':');
                                  const h = Number(hStr);
                                  const m = Number(mStr);
                                  if (Number.isFinite(h) && Number.isFinite(m) && h >= 0 && m >= 0) {
                                    mins = h * 60 + m;
                                  }
                                } else {
                                  const m = Number(raw);
                                  if (Number.isFinite(m) && m >= 0) mins = m;
                                }
                                if (!Number.isFinite(mins)) return;

                                const nextSeconds = Math.max(0, Math.floor(mins * 60));
                                let posterPath = selectedMovie?.poster_path || null;
                                if (!posterPath && typeof filmPoster === 'string' && filmPoster.includes('/t/p/')) {
                                  const idx = filmPoster.indexOf('/t/p/');
                                  const rest = filmPoster.slice(idx + 5);
                                  const slashIdx = rest.indexOf('/');
                                  if (slashIdx !== -1) posterPath = rest.slice(slashIdx);
                                }

                                try {
                                  const existing = JSON.parse(localStorage.getItem('cinefy_continue_watching') || '[]');
                                  const prevItem = Array.isArray(existing)
                                    ? existing.find((item) => Number(item.id) === Number(filmTmdbId))
                                    : null;
                                  const runtimeMins = Number(filmRuntime) || 0;
                                  const durationSeconds = runtimeMins > 0
                                    ? Math.floor(runtimeMins * 60)
                                    : Number(prevItem?.durationSeconds || 0);
                                  const list = Array.isArray(existing)
                                    ? existing.filter((item) => Number(item.id) !== Number(filmTmdbId))
                                    : [];
                                  list.unshift({
                                    id: filmTmdbId,
                                    title: filmTitle || 'Untitled',
                                    poster_path: posterPath,
                                    poster: filmPoster || null,
                                    release_date: filmYear ? `${filmYear}-01-01` : (selectedMovie?.release_date || ''),
                                    progressSeconds: nextSeconds,
                                    durationSeconds,
                                    updatedAt: new Date().toISOString()
                                  });
                                  localStorage.setItem('cinefy_continue_watching', JSON.stringify(list.slice(0, 20)));
                                  setSavedSeconds(nextSeconds);
                                  setIsEditingProgress(false);
                                  window.dispatchEvent(new CustomEvent('cinefy:continue-watching-updated', {
                                    detail: { tmdbId: filmTmdbId }
                                  }));
                                } catch {
                                  // ignore storage errors
                                }
                              }}
                              style={{
                                display: 'flex',
                                gap: '6px',
                                marginTop: '6px'
                              }}
                            >
                              <input
                                type="text"
                                value={progressInput}
                                onChange={(e) => setProgressInput(e.target.value)}
                                placeholder="48 or 1:15"
                                aria-label="Paused timestamp in minutes or HH:MM"
                                style={{
                                  flex: 1,
                                  minWidth: 0,
                                  padding: '6px 8px',
                                  borderRadius: '6px',
                                  border: '1px solid rgba(255, 255, 255, 0.14)',
                                  background: 'rgba(255, 255, 255, 0.05)',
                                  color: 'var(--text-primary)',
                                  fontSize: '12px'
                                }}
                              />
                              <button
                                type="submit"
                                className="btn-primary"
                                style={{ padding: '6px 10px', fontSize: '12px' }}
                              >
                                Save
                              </button>
                            </form>
                          )}
                        </>
                      )}
                      {richDetails?.trailerKey && (
                        <button
                          type="button"
                          className={showTrailer ? 'btn-secondary vidy-toggle-btn active' : 'btn-secondary vidy-toggle-btn'}
                          onClick={() => setShowTrailer((prev) => !prev)}
                          style={{ marginTop: '6px' }}
                        >
                          {showTrailer ? (
                            <>
                              <X size={14} />
                              <span>Close Trailer</span>
                            </>
                          ) : (
                            <>
                              <Play size={14} fill="currentColor" />
                              <span>Watch Trailer</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>

                    {/* =========================================================
                        COLUMN 2: FILM DOSSIER, CAST & DISCOVERY (Center Column)
                        ========================================================= */}
                    <div style={{ minWidth: 0 }}>
                      {/* Title & Clickable Director / Year */}
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                          <h1
                            className="film-title-serif"
                            style={{
                              fontFamily: '"Georgia", "Cambria", "Times New Roman", Times, serif',
                              fontSize: '32px',
                              fontWeight: '700',
                              color: '#ffffff',
                              letterSpacing: '-0.015em',
                              lineHeight: '1.15',
                              margin: 0
                            }}
                          >
                            {filmTitle}
                          </h1>

                          {movieLogs.length > 0 && (
                            <span style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              background: 'rgba(148, 163, 184, 0.12)',
                              border: '1px solid rgba(148, 163, 184, 0.25)',
                              color: '#cbd5e1',
                              borderRadius: '4px',
                              padding: '2px 8px',
                              fontSize: '11px',
                              fontWeight: '700',
                              textTransform: 'uppercase',
                              letterSpacing: '0.04em'
                            }}>
                              <Eye size={11} />
                              <span>{movieLogs.length === 1 ? 'Logged 1x' : `Logged ${movieLogs.length}x`}</span>
                            </span>
                          )}
                        </div>

                        <div style={{
                          fontSize: '14px',
                          color: 'var(--text-secondary)',
                          marginTop: '6px',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                          flexWrap: 'wrap'
                        }}>
                          {/* Clickable Year Tag */}
                          <button
                            type="button"
                            onClick={() => handlePushYear(filmYear)}
                            style={{
                              background: 'transparent',
                              border: 'none',
                              color: 'var(--text-secondary)',
                              fontWeight: '600',
                              padding: 0,
                              cursor: 'pointer',
                              textDecoration: 'underline',
                              textDecorationColor: 'rgba(148, 163, 184, 0.3)'
                            }}
                            title={`Browse best films of ${filmYear}`}
                          >
                            {filmYear || 'N/A'}
                          </button>

                          {filmDirector && filmDirector !== 'Unknown Director' && (
                            <>
                              <span style={{ color: 'var(--text-muted)' }}>•</span>
                              <span style={{ color: 'var(--text-muted)' }}>Directed by</span>
                              <button
                                type="button"
                                onClick={() => handleTogglePersonDrawer(filmDirector.split(',')[0].trim(), 'Director', filmDirectorId)}
                                aria-expanded={selectedPerson?.name === filmDirector.split(',')[0].trim()}
                                aria-controls={selectedPerson?.name === filmDirector.split(',')[0].trim() ? 'person-filmography-drawer' : undefined}
                                style={{
                                  background: 'transparent',
                                  border: 'none',
                                  color: selectedPerson?.name === filmDirector.split(',')[0].trim() ? 'var(--accent-ruby, #fb3640)' : '#ffffff',
                                  fontWeight: '600',
                                  padding: 0,
                                  cursor: 'pointer',
                                  textDecoration: 'underline',
                                  textDecorationColor: 'rgba(255, 255, 255, 0.35)'
                                }}
                                title={`Show ${filmDirector}'s films in your Diary & Watchlist`}
                              >
                                {filmDirector}
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      {/* Tagline */}
                      {filmTagline && (
                        <div style={{
                          fontSize: '12px',
                          fontWeight: '800',
                          textTransform: 'uppercase',
                          letterSpacing: '0.07em',
                          fontStyle: 'italic',
                          color: '#94a3b8',
                          marginTop: '12px',
                          marginBottom: '10px'
                        }}>
                          "{filmTagline}"
                        </div>
                      )}

                      {/* Full Synopsis */}
                      {filmOverview && (
                        <div
                          className="synopsis-editorial"
                          style={{
                            fontSize: '15px',
                            color: '#cbd5e1',
                            lineHeight: '1.8',
                            letterSpacing: '0.01em',
                            marginTop: '16px',
                            marginBottom: '24px'
                          }}
                        >
                          {filmOverview}
                        </div>
                      )}

                      {/* Tabbed Section: Top Cast & More Like This */}
                      {(filmCast.length > 0 || similarMovies.length > 0 || selectedPerson) && (
                        <div style={{ marginTop: '18px', marginBottom: '22px' }}>
                          <div style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '20px',
                            borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
                            marginBottom: '14px',
                            paddingBottom: '2px'
                          }}>
                            {filmCast.length > 0 && (
                              <button
                                type="button"
                                onClick={() => setContentTab('cast')}
                                style={{
                                  background: 'transparent',
                                  border: 'none',
                                  borderBottom: contentTab === 'cast' ? '2px solid #ffffff' : '2px solid transparent',
                                  padding: '0 0 6px 0',
                                  fontSize: '11.5px',
                                  fontWeight: '800',
                                  letterSpacing: '0.08em',
                                  textTransform: 'uppercase',
                                  color: contentTab === 'cast' ? '#ffffff' : 'var(--text-muted)',
                                  cursor: 'pointer',
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '6px',
                                  transition: 'color 0.15s ease'
                                }}
                              >
                                <Users size={12} />
                                <span>Top Cast</span>
                              </button>
                            )}

                            {similarMovies.length > 0 && (
                              <button
                                type="button"
                                onClick={() => setContentTab('similar')}
                                style={{
                                  background: 'transparent',
                                  border: 'none',
                                  borderBottom: contentTab === 'similar' ? '2px solid #ffffff' : '2px solid transparent',
                                  padding: '0 0 6px 0',
                                  fontSize: '11.5px',
                                  fontWeight: '800',
                                  letterSpacing: '0.08em',
                                  textTransform: 'uppercase',
                                  color: contentTab === 'similar' ? '#ffffff' : 'var(--text-muted)',
                                  cursor: 'pointer',
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '6px',
                                  transition: 'color 0.15s ease'
                                }}
                              >
                                <Sparkles size={12} />
                                <span>More Like This</span>
                              </button>
                            )}
                          </div>

                          {/* Tab Content: Cast */}
                          {contentTab === 'cast' && filmCast.length > 0 && (
                            <div className="cast-scroll-row">
                              {filmCast.map((actor, aIdx) => {
                                const actorName = typeof actor === 'string' ? actor : (actor.name || '');
                                const characterName = typeof actor === 'object' && actor.character ? actor.character : '';
                                const rawProfile = typeof actor === 'object' ? actor.profile_path : null;
                                const profileSrc = rawProfile
                                  ? (rawProfile.startsWith('http') ? rawProfile : `${TMDB_IMAGE_BASE}${rawProfile}`)
                                  : null;
                                return (
                                  <button
                                    key={aIdx}
                                    type="button"
                                    className={`cast-portrait-card ${selectedPerson?.name === actorName ? 'active' : ''}`}
                                    onClick={() => handleTogglePersonDrawer(actorName, 'Actor', typeof actor === 'object' ? actor.id : null)}
                                    aria-expanded={selectedPerson?.name === actorName}
                                    aria-controls={selectedPerson?.name === actorName ? 'person-filmography-drawer' : undefined}
                                    title={characterName ? `${actorName} as ${characterName}` : actorName}
                                  >
                                    <div className="cast-portrait-avatar">
                                      <CastAvatar src={profileSrc} name={actorName} />
                                    </div>
                                    <span className="cast-portrait-name">{actorName}</span>
                                    {characterName && (
                                      <span className="cast-portrait-character">{characterName}</span>
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                          )}

                          {/* Tab Content: Similar Movies */}
                        {contentTab === 'similar' && similarMovies.length > 0 && (
                          <div style={{
                            display: 'grid',
                            gridTemplateColumns: 'repeat(auto-fill, minmax(105px, 1fr))',
                            gap: '12px'
                          }}>
                            {similarMovies.slice(0, 6).map((sim) => {
                              const isSimLogged = (diary || []).some(d => isSameFilm(d, sim));

                              return (
                                <div
                                  key={sim.id}
                                  onClick={() => handlePushFilm(sim)}
                                  style={{
                                    cursor: 'pointer',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    gap: '6px'
                                  }}
                                  title={`Explore ${sim.title}`}
                                >
                                  <div style={{
                                    width: '100%',
                                    aspectRatio: '2 / 3',
                                    borderRadius: '4px',
                                    overflow: 'hidden',
                                    background: '#090d14',
                                    border: isSimLogged ? '1px solid rgba(148, 163, 184, 0.4)' : '1px solid rgba(255, 255, 255, 0.08)',
                                    boxShadow: '0 4px 12px rgba(0,0,0,0.5)',
                                    transition: 'transform 0.15s ease'
                                  }}>
                                    <PosterImage
                                      src={sim.posterUrl || sim.poster}
                                      name={sim.title}
                                      year={sim.year}
                                    />
                                  </div>
                                  <div>
                                    <div style={{
                                      fontSize: '11.5px',
                                      fontWeight: '700',
                                      color: '#ffffff',
                                      whiteSpace: 'nowrap',
                                      overflow: 'hidden',
                                      textOverflow: 'ellipsis'
                                    }}>
                                      {sim.title}
                                    </div>
                                    <div style={{ fontSize: '10.5px', color: '#64748b' }}>
                                      {sim.year || 'N/A'}
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}

                      {/* Complete Screening History List */}
                      {sortedLogs.length > 0 && (
                        <div style={{ marginTop: '22px', marginBottom: '24px' }}>
                          <div style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            marginBottom: '10px'
                          }}>
                            <div style={{
                              fontSize: '11px',
                              fontWeight: '800',
                              letterSpacing: '0.08em',
                              textTransform: 'uppercase',
                              color: 'var(--text-muted)',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '6px'
                            }}>
                              <History size={13} style={{ color: 'var(--accent-ruby)' }} />
                              <span>Your Screening History ({sortedLogs.length})</span>
                            </div>

                            {activeLogId && (
                              <button
                                type="button"
                                onClick={handleSwitchToNewScreening}
                                style={{
                                  background: 'transparent',
                                  border: 'none',
                                  color: 'var(--accent-ruby)',
                                  fontSize: '12px',
                                  fontWeight: '700',
                                  cursor: 'pointer',
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                  padding: 0
                                }}
                              >
                                <Plus size={12} strokeWidth={3} />
                                <span>Log New Screening</span>
                              </button>
                            )}
                          </div>

                          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                            {sortedLogs.map((log, lIdx) => {
                              const isSelected = activeLogId === log.id;
                              const isRewatchLog = log.rewatch || (sortedLogs.length > 1 && lIdx < sortedLogs.length - 1);

                              return (
                                <div
                                  key={log.id || lIdx}
                                  style={{
                                    background: isSelected ? 'rgba(251, 54, 64, 0.08)' : 'rgba(255, 255, 255, 0.03)',
                                    border: `1px solid ${isSelected ? 'var(--accent-ruby)' : 'rgba(255, 255, 255, 0.07)'}`,
                                    borderLeft: `3px solid ${isSelected ? 'var(--accent-ruby)' : 'rgba(255, 255, 255, 0.2)'}`,
                                    borderRadius: '6px',
                                    padding: '12px 14px',
                                    transition: 'all 0.15s ease'
                                  }}
                                >
                                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                                      <div style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '13px', fontWeight: '800', color: '#ffffff' }}>
                                        <Calendar size={13} style={{ color: isSelected ? 'var(--accent-ruby)' : 'var(--text-dim)' }} />
                                        <span>{formatLogDate(log.date || log.Watched_Date || log.Date)}</span>
                                      </div>

                                      {isRewatchLog && (
                                        <span style={{
                                          fontSize: '10px',
                                          fontWeight: '800',
                                          background: 'rgba(6, 182, 212, 0.15)',
                                          color: '#06b6d4',
                                          padding: '1px 5px',
                                          borderRadius: '3px',
                                          textTransform: 'uppercase'
                                        }}>
                                          Rewatch
                                        </span>
                                      )}

                                      {log.rating && (
                                        <span style={{ color: 'var(--accent-gold)', fontWeight: '800', fontSize: '12.5px', display: 'inline-flex', alignItems: 'center', gap: '2px' }}>
                                          <Star size={11} fill="currentColor" /> {Number(log.rating).toFixed(1)}
                                        </span>
                                      )}
                                    </div>

                                    {/* Action Buttons for this specific screening */}
                                    {confirmDeleteLogId === log.id ? (
                                      <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                                        <button
                                          type="button"
                                          onClick={() => handleDelete(log.id)}
                                          style={{
                                            background: 'var(--accent-ruby)',
                                            border: 'none',
                                            color: '#ffffff',
                                            borderRadius: '4px',
                                            padding: '3px 8px',
                                            fontSize: '11px',
                                            fontWeight: '800',
                                            cursor: 'pointer'
                                          }}
                                        >
                                          Delete?
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setConfirmDeleteLogId(null)}
                                          style={{
                                            background: 'rgba(255,255,255,0.06)',
                                            border: 'none',
                                            color: 'var(--text-muted)',
                                            borderRadius: '4px',
                                            padding: '3px 8px',
                                            fontSize: '11px',
                                            fontWeight: '700',
                                            cursor: 'pointer'
                                          }}
                                        >
                                          Cancel
                                        </button>
                                      </div>
                                    ) : (
                                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                        <button
                                          type="button"
                                          onClick={() => handleSelectScreeningToEdit(log)}
                                          style={{
                                            background: isSelected ? 'var(--accent-ruby)' : 'rgba(255, 255, 255, 0.06)',
                                            border: 'none',
                                            color: '#ffffff',
                                            borderRadius: '4px',
                                            padding: '3px 8px',
                                            fontSize: '11.5px',
                                            fontWeight: '700',
                                            cursor: 'pointer',
                                            transition: 'all 0.15s ease'
                                          }}
                                        >
                                          {isSelected ? 'Selected' : 'Edit'}
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setConfirmDeleteLogId(log.id)}
                                          style={{
                                            background: 'transparent',
                                            border: 'none',
                                            color: 'var(--text-dim)',
                                            padding: '3px 5px',
                                            cursor: 'pointer'
                                          }}
                                          title="Delete this screening"
                                          onMouseEnter={(e) => { e.currentTarget.style.color = '#ff5e66'; }}
                                          onMouseLeave={(e) => { e.currentTarget.style.color = 'var(--text-dim)'; }}
                                        >
                                          <Trash2 size={13} />
                                        </button>
                                      </div>
                                    )}
                                  </div>

                                  {log.review && (
                                    <div style={{ fontSize: '13px', color: '#cbd5e1', fontStyle: 'italic', marginTop: '6px', lineHeight: '1.45' }}>
                                      "{log.review}"
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                    </div>

                    {/* =========================================================
                        COLUMN 3: LETTERBOXD-STYLE ACTION PANEL (~250px)
                        ========================================================= */}
                    <form 
                      onSubmit={handleSubmit}
                      style={{
                        background: 'rgba(255, 255, 255, 0.03)',
                        border: '1px solid rgba(255, 255, 255, 0.08)',
                        borderRadius: '12px',
                        padding: '16px',
                        backdropFilter: 'blur(12px)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '14px',
                        boxShadow: 'none',
                        height: 'fit-content'
                      }}
                    >
                      {/* Top Action Cluster Toggles (3 Icons: Logged, Liked, Watchlist) */}
                      <div style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(3, 1fr)',
                        gap: '8px',
                        paddingBottom: '12px',
                        borderBottom: '1px solid rgba(255, 255, 255, 0.08)'
                      }}>
                        {/* 1. Logged Toggle */}
                        <div
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            gap: '4px',
                            padding: '8px 4px',
                            borderRadius: '6px',
                            background: isLogged ? 'rgba(16, 185, 129, 0.12)' : 'rgba(255, 255, 255, 0.03)',
                            border: `1px solid ${isLogged ? 'rgba(16, 185, 129, 0.35)' : 'rgba(255, 255, 255, 0.06)'}`,
                            color: isLogged ? '#10b981' : 'var(--text-muted)',
                            userSelect: 'none'
                          }}
                          title={isLogged ? `Logged in Diary (${movieLogs.length}x)` : "Not yet logged"}
                        >
                          <Eye size={18} strokeWidth={2.2} />
                          <span style={{ fontSize: '10px', fontWeight: '800' }}>
                            {isLogged ? `${movieLogs.length}x LOG` : 'UNLOGGED'}
                          </span>
                        </div>

                        {/* 2. Liked / Favorite Toggle */}
                        <button
                          type="button"
                          onClick={() => setIsFavorite(prev => !prev)}
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            gap: '4px',
                            padding: '8px 4px',
                            borderRadius: '6px',
                            background: isFavorite ? 'rgba(244, 63, 94, 0.12)' : 'rgba(255, 255, 255, 0.03)',
                            border: `1px solid ${isFavorite ? 'rgba(244, 63, 94, 0.35)' : 'rgba(255, 255, 255, 0.06)'}`,
                            color: isFavorite ? '#fb7185' : 'var(--text-muted)',
                            cursor: 'pointer',
                            transition: 'all 0.15s ease'
                          }}
                          title={isFavorite ? "Favorited Film" : "Mark as Favorite"}
                        >
                          <Heart size={18} fill={isFavorite ? '#fb7185' : 'none'} strokeWidth={2.2} />
                          <span style={{ fontSize: '10px', fontWeight: '800' }}>LIKE</span>
                        </button>

                        {/* 3. Watchlist Toggle */}
                        <button
                          type="button"
                          onClick={() => onToggleWatchlist && onToggleWatchlist(selectedMovie)}
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            gap: '4px',
                            padding: '8px 4px',
                            borderRadius: '6px',
                            background: inWatchlist ? 'rgba(6, 182, 212, 0.12)' : 'rgba(255, 255, 255, 0.03)',
                            border: `1px solid ${inWatchlist ? 'rgba(6, 182, 212, 0.35)' : 'rgba(255, 255, 255, 0.06)'}`,
                            color: inWatchlist ? '#06b6d4' : 'var(--text-muted)',
                            cursor: 'pointer',
                            transition: 'all 0.15s ease'
                          }}
                          title={inWatchlist ? "Remove from Watchlist" : "Add to Watchlist"}
                        >
                          <Clock size={18} strokeWidth={2.2} />
                          <span style={{ fontSize: '10px', fontWeight: '800' }}>
                            {inWatchlist ? 'IN QUEUE' : 'WATCHLIST'}
                          </span>
                        </button>
                      </div>

                      {/* Mode Indicator (when editing a log) */}
                      {isEditing && (
                        <div style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '6px 10px',
                          borderRadius: '6px',
                          background: 'rgba(251, 54, 64, 0.08)',
                          border: '1px solid rgba(251, 54, 64, 0.25)'
                        }}>
                          <div style={{ fontSize: '11px', fontWeight: '700', color: '#ff5e66' }}>
                            Editing Log ({formatLogDate(watchDate)})
                          </div>
                          <button
                            type="button"
                            onClick={handleSwitchToNewScreening}
                            style={{
                              background: 'transparent',
                              border: 'none',
                              color: 'var(--text-muted)',
                              fontSize: '11px',
                              cursor: 'pointer',
                              padding: 0,
                              textDecoration: 'underline'
                            }}
                            onMouseEnter={(e) => { e.currentTarget.style.color = '#ffffff'; }}
                            onMouseLeave={(e) => { e.currentTarget.style.color = 'var(--text-muted)'; }}
                          >
                            + New Log
                          </button>
                        </div>
                      )}

                      {/* Where to Watch — grouped by Stream / Rent / Buy */}
                      {(() => {
                        const wp = richDetails?.watchProviders;
                        if (!wp) return null;
                        const groups = [
                          { key: 'flatrate', label: 'Stream', items: wp.flatrate || [] },
                          { key: 'rent', label: 'Rent', items: wp.rent || [] },
                          { key: 'buy', label: 'Buy', items: wp.buy || [] }
                        ]
                          .map((g) => ({
                            ...g,
                            items: g.items.filter((p, i, arr) => p?.logoUrl && arr.findIndex((x) => x?.id === p?.id) === i)
                          }))
                          .filter((g) => g.items.length > 0);
                        if (groups.length === 0) return null;
                        const multiGroup = groups.length > 1;
                        return (
                          <div style={{
                            marginBottom: '14px',
                            padding: '10px 12px',
                            borderRadius: '8px',
                            background: 'rgba(255, 255, 255, 0.025)',
                            border: '1px solid var(--border-subtle)'
                          }}>
                            <div style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              marginBottom: '8px'
                            }}>
                              <span style={{
                                fontSize: '10.5px',
                                fontWeight: '700',
                                letterSpacing: '0.06em',
                                textTransform: 'uppercase',
                                color: 'var(--text-muted)'
                              }}>
                                Where to Watch ({watchRegion})
                              </span>
                            </div>
                            {groups.map((group, gi) => (
                              <div key={group.key} style={{ marginBottom: gi === groups.length - 1 ? 0 : '8px' }}>
                                {multiGroup && (
                                  <div style={{ fontSize: '10px', fontWeight: '700', letterSpacing: '0.05em', textTransform: 'uppercase', color: 'var(--text-dim)', marginBottom: '4px' }}>
                                    {group.label}
                                  </div>
                                )}
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                                  {group.items.slice(0, 8).map((p) => (
                                    <img
                                      key={`${group.key}-${p.id}`}
                                      src={p.logoUrl}
                                      alt={p.name}
                                      title={multiGroup ? `${p.name} (${group.label})` : p.name}
                                      style={{
                                        width: '28px',
                                        height: '28px',
                                        borderRadius: '6px',
                                        objectFit: 'cover',
                                        border: '1px solid rgba(255,255,255,0.1)'
                                      }}
                                    />
                                  ))}
                                </div>
                              </div>
                            ))}
                          </div>
                        );
                      })()}

                      {/* Rating Selector */}
                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                          <label className="form-label" style={{ margin: 0, fontSize: '11.5px', color: 'var(--text-muted)' }}>Rate Screening</label>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            {rating !== null && rating > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setRating(null);
                                  setHoverRating(null);
                                }}
                                style={{
                                  background: 'transparent',
                                  border: 'none',
                                  color: 'var(--text-muted)',
                                  fontSize: '11px',
                                  cursor: 'pointer',
                                  padding: 0,
                                  textDecoration: 'underline'
                                }}
                                onMouseEnter={(e) => { e.currentTarget.style.color = '#ffffff'; }}
                                onMouseLeave={(e) => { e.currentTarget.style.color = 'var(--text-muted)'; }}
                              >
                                Clear
                              </button>
                            )}
                            <div style={{
                              display: 'flex',
                              flexDirection: 'column',
                              alignItems: 'flex-end',
                              gap: '2px'
                            }}>
                              <div style={{
                                color: activeDisplayRating !== null && activeDisplayRating > 0 ? 'var(--accent-gold)' : 'var(--text-muted)',
                                fontWeight: '800',
                                fontSize: '12.5px',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '3px',
                                whiteSpace: 'nowrap'
                              }}>
                                <Star size={12} fill="currentColor" />
                                <span>
                                  {activeDisplayRating !== null && activeDisplayRating > 0
                                    ? `${Number(activeDisplayRating).toFixed(1)} / 5.0`
                                    : 'Unrated'}
                                </span>
                              </div>
                              {(() => {
                                const yourRating = rating !== null && rating > 0 ? Number(rating) : null;
                                const rawTmdb = Number(filmVoteAverage) || 0;
                                const votes = Number(filmVoteCount) || 0;
                                if (!yourRating || rawTmdb <= 0 || votes < 1000) return null;
                                const tmdbFive = rawTmdb > 5 ? rawTmdb / 2 : rawTmdb;
                                const delta = yourRating - tmdbFive;
                                const roundedDelta = Number(delta.toFixed(1));
                                const deltaColor = roundedDelta > 0 ? '#4ade80' : roundedDelta < 0 ? '#f87171' : 'var(--text-muted)';
                                const deltaStr = roundedDelta > 0
                                  ? `+${roundedDelta.toFixed(1)}`
                                  : roundedDelta < 0
                                    ? `−${Math.abs(roundedDelta).toFixed(1)}`
                                    : '0.0';
                                return (
                                  <span
                                    style={{ fontSize: '10.5px', fontWeight: '600', color: deltaColor, whiteSpace: 'nowrap', lineHeight: 1.2 }}
                                    title={`TMDb crowd: ${tmdbFive.toFixed(1)}★ (${votes.toLocaleString()} votes)`}
                                  >
                                    vs TMDB {tmdbFive.toFixed(1)}★ ({deltaStr})
                                  </span>
                                );
                              })()}
                            </div>
                          </div>
                        </div>

                        <InteractiveStarRating
                          rating={rating}
                          hoverRating={hoverRating}
                          setRating={setRating}
                          setHoverRating={setHoverRating}
                        />
                      </div>

                      {/* Log / Review Collapsible Toggle Button */}
                      <button
                        type="button"
                        onClick={() => setIsReviewOpen(prev => !prev)}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          background: isReviewOpen ? 'rgba(255, 255, 255, 0.06)' : 'rgba(255, 255, 255, 0.03)',
                          border: '1px solid rgba(148, 163, 184, 0.16)',
                          borderRadius: '6px',
                          padding: '9px 12px',
                          color: isReviewOpen ? '#ffffff' : 'var(--text-secondary)',
                          fontSize: '12px',
                          fontWeight: '700',
                          cursor: 'pointer',
                          transition: 'all 0.15s ease'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                          <Edit3 size={13} style={{ color: isReviewOpen ? '#ffffff' : 'var(--text-dim)' }} />
                          <span>Log / Review</span>
                        </div>
                        <ChevronDown 
                          size={14} 
                          style={{
                            transition: 'transform 0.2s ease',
                            transform: isReviewOpen ? 'rotate(180deg)' : 'rotate(0deg)'
                          }} 
                        />
                      </button>

                      {/* Collapsible Section: Watch Date, Rewatch Checkbox, Review Textarea */}
                      {isReviewOpen && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', paddingTop: '2px' }}>
                          {/* Watch Date */}
                          <div className="form-group" style={{ margin: 0 }}>
                            <label className="form-label" style={{ marginBottom: '4px', fontSize: '11px', color: 'var(--text-muted)' }}>Watch Date</label>
                            <input
                              type="date"
                              className="form-input"
                              style={{ height: '36px', fontSize: '12.5px', background: 'rgba(255, 255, 255, 0.04)' }}
                              value={watchDate}
                              onChange={(e) => setWatchDate(e.target.value)}
                              required
                            />
                          </div>

                          {/* Rewatch Toggle Option */}
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <input
                              type="checkbox"
                              id="rewatch-toggle"
                              checked={isRewatch}
                              onChange={(e) => setIsRewatch(e.target.checked)}
                              style={{ accentColor: '#94a3b8', cursor: 'pointer' }}
                            />
                            <label 
                              htmlFor="rewatch-toggle" 
                              style={{ fontSize: '11.5px', color: isRewatch ? '#ffffff' : 'var(--text-secondary)', cursor: 'pointer', fontWeight: '500' }}
                            >
                              I've seen this film before
                            </label>
                          </div>

                          {/* Review & Notes */}
                          <div className="form-group" style={{ margin: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
                              <label className="form-label" style={{ margin: 0, fontSize: '11px', color: 'var(--text-muted)' }}>Review (Optional)</label>
                              {savedSeconds > 0 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const mins = Math.floor(savedSeconds / 60);
                                    const secs = savedSeconds % 60;
                                    const stamp = `[${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}] `;
                                    setReview((prev) =>
                                      prev && !prev.endsWith('\n') && !prev.endsWith(' ')
                                        ? `${prev} ${stamp}`
                                        : `${prev || ''}${stamp}`
                                    );
                                  }}
                                  style={{
                                    background: 'rgba(255, 255, 255, 0.08)',
                                    border: '1px solid rgba(255, 255, 255, 0.14)',
                                    borderRadius: '6px',
                                    color: 'var(--text-secondary)',
                                    fontSize: '10.5px',
                                    fontWeight: '600',
                                    padding: '2px 7px',
                                    cursor: 'pointer'
                                  }}
                                >
                                  Insert Timestamp
                                </button>
                              )}
                            </div>
                            <textarea
                              className="form-textarea"
                              rows="3"
                              style={{
                                minHeight: '74px',
                                padding: '8px 10px',
                                lineHeight: '1.45',
                                fontSize: '12.5px',
                                background: 'rgba(255, 255, 255, 0.04)'
                              }}
                              placeholder="Write a review..."
                              value={review}
                              onChange={(e) => setReview(e.target.value)}
                            />
                          </div>
                        </div>
                      )}

                      {/* Single Primary CTA Button */}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '4px' }}>
                      <button
                        type="submit"
                        className="btn-primary"
                        style={{
                          width: '100%',
                          height: '40px',
                          fontSize: '13px',
                          fontWeight: '700',
                          letterSpacing: '0.02em',
                          background: savedSuccess ? '#10b981' : 'var(--accent-ruby)',
                          borderRadius: '6px'
                        }}
                      >
                        {savedSuccess ? (
                          <>
                            <Check size={15} />
                            <span>{isEditing ? 'Saved!' : 'Logged!'}</span>
                          </>
                        ) : isEditing ? (
                          <>
                            <Check size={15} />
                            <span>Update Screening</span>
                          </>
                        ) : (
                          <>
                            <Plus size={15} strokeWidth={2.5} />
                            <span>{movieLogs.length > 0 ? 'Log Again' : 'Log Film'}</span>
                          </>
                        )}
                      </button>
                        {!isEditing && (
                          <button
                            type="button"
                            onClick={() => setNavStack([{ type: 'film', data: null }])}
                            style={{
                              background: 'transparent',
                              border: 'none',
                              color: 'var(--text-muted)',
                              fontSize: '12px',
                              fontWeight: '600',
                              cursor: 'pointer',
                              padding: '4px 0',
                              textAlign: 'center'
                            }}
                            onMouseEnter={(e) => { e.currentTarget.style.color = '#ffffff'; }}
                            onMouseLeave={(e) => { e.currentTarget.style.color = 'var(--text-muted)'; }}
                          >
                            Find Another Film
                          </button>
                        )}
                      </div>
                    </form>

                    {/* Full-Width Cast & Director Filmography Drawer */}
                    {contentTab === 'cast' && selectedPerson && (
                      <div
                        id="person-filmography-drawer"
                        className="person-mini-drawer"
                        role="region"
                        aria-label={`${selectedPerson.name} filmography`}
                      >
                        <div className="person-mini-drawer-header">
                          <div className="person-mini-drawer-title">
                            <span>{selectedPerson.name}</span>
                            <span className="person-mini-drawer-role">{selectedPerson.role}</span>
                          </div>
                          <button
                            ref={personDrawerCloseRef}
                            type="button"
                            className="person-mini-drawer-close"
                            onClick={() => setSelectedPerson(null)}
                            aria-label="Close person drawer"
                            title="Close"
                          >
                            ×
                          </button>
                        </div>

                        {isLoadingPersonCredits && personLibraryMatches.inDiary.length === 0 && personLibraryMatches.onWatchlist.length === 0 && personCreditFilms.length === 0 ? (
                          <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                            Loading filmography...
                          </div>
                        ) : (
                          <>
                            {(personLibraryMatches.inDiary.length > 0 || personLibraryMatches.onWatchlist.length > 0) ? (
                              <div className="person-mini-drawer-pills">
                                {personLibraryMatches.inDiary.map((film, idx) => {
                                  const fTitle = film.title || film.name || film.Name;
                                  const fYear = film.year || film.Year;
                                  return (
                                    <button
                                      key={`diary-${film.id || `${fTitle}-${idx}`}`}
                                      type="button"
                                      className="person-mini-drawer-pill is-diary"
                                      onClick={() => handlePushFilm(film)}
                                    >
                                      <span className="person-mini-drawer-pill-title">{fTitle}</span>
                                      {fYear && <span className="person-mini-drawer-pill-year">{fYear}</span>}
                                      <span className="person-mini-drawer-pill-status">
                                        {film.rating ? `★ ${Number(film.rating).toFixed(1)}` : 'Logged'}
                                      </span>
                                    </button>
                                  );
                                })}
                                {personLibraryMatches.onWatchlist.map((film, idx) => {
                                  const fTitle = film.title || film.name || film.Name;
                                  const fYear = film.year || film.Year;
                                  return (
                                    <button
                                      key={`wl-${film.id || `${fTitle}-${idx}`}`}
                                      type="button"
                                      className="person-mini-drawer-pill is-watchlist"
                                      onClick={() => handlePushFilm(film)}
                                    >
                                      <span className="person-mini-drawer-pill-title">{fTitle}</span>
                                      {fYear && <span className="person-mini-drawer-pill-year">{fYear}</span>}
                                      <span className="person-mini-drawer-pill-status">Watchlist</span>
                                    </button>
                                  );
                                })}
                              </div>
                            ) : (
                              <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: personCreditFilms.length > 0 ? '10px' : 0 }}>
                                No matching films in your Diary or Watchlist yet.
                              </div>
                            )}

                            {personCreditFilmsSorted.length > 0 && (
                              <div className="person-filmography-section">
                                <div className="person-mini-drawer-group-label">
                                  Full Filmography ({personCreditFilmsSorted.length})
                                </div>
                                <div className="person-filmography-strip">
                                  {personCreditFilmsSorted.map((film) => {
                                    const fYear = film.year || (film.release_date ? parseInt(film.release_date.split('-')[0], 10) : null);
                                    const posterSrc = film.posterUrl || film.poster || (film.poster_path ? `${TMDB_IMAGE_BASE}${film.poster_path}` : null);
                                    const roleLabel = film.character || film.job || '';
                                    const filmObj = {
                                      id: film.id,
                                      tmdbId: film.id,
                                      title: film.title,
                                      name: film.title,
                                      year: fYear,
                                      poster: posterSrc,
                                      posterUrl: posterSrc,
                                      rating: film.vote_average || 0
                                    };
                                    const diaryMatch = personLibraryMatches.inDiary.find(d => isSameFilm(d, filmObj));
                                    const watchlistMatch = !diaryMatch && personLibraryMatches.onWatchlist.find(w => isSameFilm(w, filmObj));
                                    return (
                                      <button
                                        key={film.id}
                                        type="button"
                                        className="person-filmography-card"
                                        onClick={() => handlePushFilm(filmObj)}
                                        title={roleLabel ? `${film.title}${fYear ? ` (${fYear})` : ''} — ${roleLabel}` : `${film.title}${fYear ? ` (${fYear})` : ''}`}
                                      >
                                        <div className="person-filmography-poster">
                                          <PosterImage
                                            src={posterSrc}
                                            name={film.title}
                                            year={fYear}
                                          />
                                          {(diaryMatch || watchlistMatch) && (
                                            <span className={`person-filmography-badge ${diaryMatch ? 'is-diary' : 'is-watchlist'}`}>
                                              {diaryMatch
                                                ? (diaryMatch.rating ? `★ ${Number(diaryMatch.rating).toFixed(1)}` : 'Logged')
                                                : 'Watchlist'}
                                            </span>
                                          )}
                                        </div>
                                        <span className="person-filmography-title">{film.title}</span>
                                        <span className="person-filmography-sub">
                                          {fYear || 'N/A'}{film.vote_average ? ` • ★ ${film.vote_average}` : ''}
                                        </span>
                                        {roleLabel && (
                                          <span className="person-filmography-role">{roleLabel}</span>
                                        )}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
    </MotionConfig>,
    document.body
  );
}
