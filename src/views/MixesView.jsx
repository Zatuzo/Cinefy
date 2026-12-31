// src/views/MixesView.jsx
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { buildCinemaMixes, populateMixDiscoveries } from '../services/mixEngine';
import { classifyMovieVibe } from '../services/vibeClassifier';
import { fetchMovieMetadataByName, getCachedMovieMetadata } from '../services/tmdb';
import MovieCard from '../components/MovieCard';
import PosterImage from '../components/PosterImage';
import { Disc3, Sparkles, Dices, Hash, Check, Film, Clock, X, Search, ChevronDown } from 'lucide-react';

const MIX_GRADIENTS = [
  'linear-gradient(90deg, #FB3640, #ff5e66)',
  'linear-gradient(90deg, #06b6d4, #3b82f6)',
  'linear-gradient(90deg, #fbbf24, #f59e0b)',
  'linear-gradient(90deg, #a855f7, #ec4899)',
  'linear-gradient(90deg, #10b981, #059669)',
  'linear-gradient(90deg, #f97316, #ea580c)'
];

const getFilmKey = (film, idx = 0) =>
  String(film?.tmdbId ?? film?.tmdb_id ?? film?.id ?? `${film?.title || film?.name || film?.Name || 'film'}-${idx}`);

const getFilmTitle = (film) => film?.title || film?.name || film?.Name || 'Untitled';

const getFilmGenres = (film) => {
  if (Array.isArray(film?.genres) && film.genres.length > 0) {
    return film.genres.map((g) => String(g).trim().toLowerCase()).filter(Boolean);
  }
  return String(film?.genre || film?.Genre || '')
    .split(',')
    .map((g) => g.trim().toLowerCase())
    .filter((g) => g && g !== 'cinema');
};

const getFilmDirector = (film) => {
  const raw = String(film?.director || film?.Director || '').split(',')[0].trim();
  if (!raw || raw.toLowerCase() === 'unknown' || raw.toLowerCase() === 'unknown director') return '';
  return raw;
};

const getFilmDecade = (film) => {
  const y = parseInt(film?.year || film?.Year, 10);
  return Number.isFinite(y) && y >= 1880 ? Math.floor(y / 10) * 10 : null;
};

const FALLBACK_RUNTIME_MINS = 110;

const getRuntimeMins = (film) => {
  const n = Number(film?.runtime || film?.Runtime || 0);
  return Number.isFinite(n) && n > 0 ? n : FALLBACK_RUNTIME_MINS;
};

const getDefaultStartTime = () => {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
};

const CO_ANGLE_LABELS = {
  match: 'Best Match',
  runtime: 'Runtime Balance',
  contrast: 'Contrast Pick'
};

const rankCoFeatures = (opening, candidates) => {
  if (!opening || !candidates.length) return [];
  const openVibe = classifyMovieVibe(opening);
  const openDir = getFilmDirector(opening).toLowerCase();
  const openDecade = getFilmDecade(opening);
  const openGenres = new Set(getFilmGenres(opening));
  const openRuntime = Number(opening?.runtime || opening?.Runtime || 0);

  const scored = candidates
    .map((cand) => {
      let score = 0;
      const reasons = [];
      const candVibe = classifyMovieVibe(cand);
      const candDir = getFilmDirector(cand).toLowerCase();
      const candDecade = getFilmDecade(cand);
      const candGenres = getFilmGenres(cand);
      const candRuntime = Number(cand?.runtime || cand?.Runtime || 0);
      const hasRealRuntimes = openRuntime > 0 && candRuntime > 0;
      const combinedRuntime = hasRealRuntimes ? openRuntime + candRuntime : 0;
      const runtimeBalanced = hasRealRuntimes && combinedRuntime >= 170 && combinedRuntime <= 240;

      if (openDir && candDir && openDir === candDir) {
        score += 5;
        reasons.push(`Same director (${getFilmDirector(cand)})`);
      }
      if (candVibe !== openVibe) {
        score += 4;
        reasons.push(`Contrast: ${candVibe}`);
      }
      if (openDecade && candDecade && openDecade === candDecade) {
        score += 2.5;
        reasons.push(`Shared ${candDecade}s`);
      }
      const sharedGenre = candGenres.find((g) => openGenres.has(g));
      if (sharedGenre) {
        score += 2;
        reasons.push(`Shared ${sharedGenre}`);
      }
      if (hasRealRuntimes) {
        if (runtimeBalanced) {
          score += 3;
          reasons.push(`Balanced ${combinedRuntime}m`);
        } else if (combinedRuntime <= 270) {
          score += 1.5;
          reasons.push(`${combinedRuntime}m total`);
        }
      }

      return {
        film: cand,
        score,
        reasons,
        vibeDiff: candVibe !== openVibe,
        runtimeBalanced,
        combinedRuntime: hasRealRuntimes ? combinedRuntime : null
      };
    })
    .sort((a, b) => b.score - a.score);

  if (scored.length === 0) return [];

  // Pick 3 slots with distinct pairing angles so each card tells a different story
  const usedIdx = new Set([0]);
  const picks = [{ ...scored[0], angle: 'match' }];
  const grab = (angle, pred) => {
    const i = scored.findIndex((c, idx) => !usedIdx.has(idx) && pred(c));
    if (i !== -1) {
      usedIdx.add(i);
      picks.push({ ...scored[i], angle });
    }
  };
  grab('runtime', (c) => c.runtimeBalanced);
  grab('contrast', (c) => c.vibeDiff);
  for (let i = 0; i < scored.length && picks.length < 3; i += 1) {
    if (!usedIdx.has(i)) {
      usedIdx.add(i);
      picks.push({ ...scored[i], angle: picks.length === 1 ? 'runtime' : 'contrast' });
    }
  }

  return picks.slice(0, 3).map((p) => {
    let rationale;
    if (p.angle === 'runtime' && p.combinedRuntime) {
      const lead = p.runtimeBalanced ? `Balanced ${p.combinedRuntime}m total` : `${p.combinedRuntime}m total`;
      const rest = p.reasons.find((r) => !r.includes('m total') && !r.startsWith('Balanced'));
      rationale = rest ? `${lead} • ${rest}` : lead;
    } else if (p.angle === 'contrast') {
      const vibeReason = p.reasons.find((r) => r.startsWith('Contrast:'));
      const other = p.reasons.find((r) => !r.startsWith('Contrast:'));
      rationale = [vibeReason || 'Contrast pick', other].filter(Boolean).slice(0, 2).join(' • ');
    } else {
      rationale = p.reasons.slice(0, 2).join(' • ');
    }
    return { film: p.film, score: p.score, angle: p.angle, rationale };
  });
};

export default function MixesView({ diary, watchlist, onSelectMovie, activeMix: initialActiveMix = null }) {
  const [mixes, setMixes] = useState(() => buildCinemaMixes(diary, watchlist, 6));
  const [selectedMixId, setSelectedMixId] = useState(initialActiveMix?.id || null);
  const [selectedCoIndex, setSelectedCoIndex] = useState(0);
  const [startTime, setStartTime] = useState(getDefaultStartTime);
  const [isOpeningMenuOpen, setIsOpeningMenuOpen] = useState(false);
  const [openingSearch, setOpeningSearch] = useState('');
  const openingComboRef = useRef(null);
  const openingSearchRef = useRef(null);

  useEffect(() => {
    if (!isOpeningMenuOpen) return undefined;
    openingSearchRef.current?.focus();
    const handleClickOutside = (e) => {
      if (openingComboRef.current && !openingComboRef.current.contains(e.target)) {
        setIsOpeningMenuOpen(false);
      }
    };
    const handleKey = (e) => {
      if (e.key === 'Escape') setIsOpeningMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [isOpeningMenuOpen]);

  const unwatchedWatchlist = useMemo(
    () => (watchlist || []).filter((item) => !item?.watched),
    [watchlist]
  );

  // Analytics-driven mixes appended alongside genre mixes
  const allMixes = useMemo(() => {
    const extras = [];
    const under100 = unwatchedWatchlist.filter((f) => {
      const r = Number(f?.runtime || f?.Runtime || 0);
      return r > 0 && r < 100;
    });
    if (under100.length >= 2) {
      extras.push({
        id: 'analytics-under-100',
        title: 'Under 100 Min',
        description: 'Tight, brisk unwatched features you can finish in a single sitting.',
        genre: 'Short Runtime',
        vibeLabel: `${under100.length} quick picks`,
        tags: ['Under 100m', 'Analytics Mix'],
        totalUnwatched: under100.length,
        films: under100.slice(0, 16)
      });
    }
    const decades = unwatchedWatchlist.map(getFilmDecade).filter((d) => d !== null);
    if (decades.length > 0) {
      const oldest = Math.min(...decades);
      const backlog = unwatchedWatchlist.filter((f) => getFilmDecade(f) === oldest);
      if (backlog.length >= 2) {
        extras.push({
          id: `analytics-${oldest}s-backlog`,
          title: `${oldest}s Backlog`,
          description: `Unwatched classics queued from the ${oldest}s.`,
          genre: `${oldest}s`,
          vibeLabel: `${backlog.length} queued`,
          tags: [`${oldest}s`, 'Analytics Mix'],
          totalUnwatched: backlog.length,
          films: backlog.slice(0, 16)
        });
      }
    }
    // Surface up to 2 analytics mixes at the top of the Cinema Mixes row
    return [...extras.slice(0, 2), ...mixes, ...extras.slice(2)];
  }, [mixes, unwatchedWatchlist]);

  // True unwatched-film totals per mix playlist (mix.films is capped at 16 by the engine)
  const mixUnwatchedCounts = useMemo(() => {
    const watchedTitles = new Set(
      (diary || []).map((f) => (f.name || f.title || f.Name || '').toLowerCase().trim())
    );
    const counts = {};
    for (const m of allMixes) {
      const realTotal = typeof m.totalUnwatched === 'number' ? m.totalUnwatched : null;
      counts[m.id] = realTotal ?? m.films.filter(
        (f) => !watchedTitles.has((f.name || f.title || f.Name || '').toLowerCase().trim())
      ).length;
    }
    return counts;
  }, [allMixes, diary]);
  const [openingKey, setOpeningKey] = useState(() =>
    unwatchedWatchlist[0] ? getFilmKey(unwatchedWatchlist[0], 0) : ''
  );

  useEffect(() => {
    if (!unwatchedWatchlist.length) {
      setOpeningKey('');
      return;
    }
    const exists = unwatchedWatchlist.some((f, idx) => getFilmKey(f, idx) === openingKey);
    if (!exists) {
      setOpeningKey(getFilmKey(unwatchedWatchlist[0], 0));
    }
  }, [unwatchedWatchlist, openingKey]);

  const [runtimeMap, setRuntimeMap] = useState({});

  const openingFeature = useMemo(() => {
    const base = unwatchedWatchlist.find((f, idx) => getFilmKey(f, idx) === openingKey) || unwatchedWatchlist[0] || null;
    if (!base) return null;
    const key = getFilmKey(base, 0);
    return runtimeMap[key] && !(base.runtime || base.Runtime)
      ? { ...base, runtime: runtimeMap[key] }
      : base;
  }, [unwatchedWatchlist, openingKey, runtimeMap]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const targets = [];
    if (openingFeature) targets.push(openingFeature);
    for (const item of unwatchedWatchlist.slice(0, 12)) {
      if (!targets.includes(item)) targets.push(item);
    }

    const missing = targets.filter((f) => {
      const key = getFilmKey(f, 0);
      return !(f?.runtime || f?.Runtime) && !runtimeMap[key];
    });
    if (missing.length === 0) return undefined;

    const cachedUpdates = {};
    const toFetch = [];
    for (const f of missing) {
      const name = f?.name || f?.title || f?.Name;
      const year = f?.year || f?.Year;
      if (!name) continue;
      const cached = getCachedMovieMetadata(name, year);
      if (cached?.runtime) {
        cachedUpdates[getFilmKey(f, 0)] = cached.runtime;
      } else {
        toFetch.push(f);
      }
    }
    if (Object.keys(cachedUpdates).length > 0) {
      setRuntimeMap((prev) => ({ ...prev, ...cachedUpdates }));
    }
    if (toFetch.length === 0) return undefined;

    Promise.all(
      toFetch.map(async (f) => {
        const name = f?.name || f?.title || f?.Name;
        const year = f?.year || f?.Year;
        try {
          const meta = await fetchMovieMetadataByName(name, year, { signal });
          return meta?.runtime ? [getFilmKey(f, 0), meta.runtime] : null;
        } catch (err) {
          if (!signal.aborted) console.error('TMDb runtime lookup failed:', err);
          return null;
        }
      })
    ).then((results) => {
      if (signal.aborted) return;
      const fetched = {};
      for (const entry of results) {
        if (entry) fetched[entry[0]] = entry[1];
      }
      if (Object.keys(fetched).length > 0) {
        setRuntimeMap((prev) => ({ ...prev, ...fetched }));
      }
    });

    return () => {
      controller.abort();
    };
  }, [unwatchedWatchlist, openingFeature, runtimeMap]);

  const coFeatures = useMemo(() => {
    if (!openingFeature) return [];
    const remaining = unwatchedWatchlist
      .filter((f, idx) => getFilmKey(f, idx) !== getFilmKey(openingFeature, 0))
      .map((f) => {
        const key = getFilmKey(f, 0);
        return runtimeMap[key] && !(f.runtime || f.Runtime)
          ? { ...f, runtime: runtimeMap[key] }
          : f;
      });
    return rankCoFeatures(openingFeature, remaining);
  }, [openingFeature, unwatchedWatchlist, runtimeMap]);

  // Combined runtime + estimated end time for Opening Feature + Selected Co-Feature only
  const doubleFeatureTotals = useMemo(() => {
    if (!openingFeature) return null;
    const selectedCo = coFeatures[selectedCoIndex] || coFeatures[0];
    const totalMins = getRuntimeMins(openingFeature) + (selectedCo ? getRuntimeMins(selectedCo.film) : 0);
    const [hStr, mStr] = String(startTime || '20:00').split(':');
    const startMins = ((parseInt(hStr, 10) || 0) * 60) + (parseInt(mStr, 10) || 0);
    const endMins = (startMins + Math.round(totalMins)) % (24 * 60);
    const endHour = Math.floor(endMins / 60);
    const endMin = endMins % 60;
    const endDate = new Date();
    endDate.setHours(endHour, endMin, 0, 0);
    const endLabel = endDate.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
    return { totalMins: Math.round(totalMins), endLabel };
  }, [openingFeature, coFeatures, selectedCoIndex, startTime]);

  const handleRandomizeOpening = () => {
    if (unwatchedWatchlist.length <= 1) return;
    const pool = unwatchedWatchlist.filter((f, idx) => getFilmKey(f, idx) !== openingKey);
    const pick = pool[Math.floor(Math.random() * pool.length)];
    if (pick) {
      const idx = unwatchedWatchlist.indexOf(pick);
      setOpeningKey(getFilmKey(pick, idx));
    }
  };

  useEffect(() => {
    const baseMixes = buildCinemaMixes(diary, watchlist, 6);
    setMixes(baseMixes);

    // Populate unwatched discoveries from TMDb
    populateMixDiscoveries(baseMixes, diary).then(enriched => {
      setMixes(enriched);
    });
  }, [diary, watchlist]);

  useEffect(() => {
    if (!selectedMixId) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setSelectedMixId(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedMixId]);

  const handleShuffleCurrentMix = () => {
    setMixes(prev => prev.map(m => {
      if (m.id === selectedMixId) {
        const shuffled = [...m.films].sort(() => Math.random() - 0.5);
        return { ...m, films: shuffled };
      }
      return m;
    }));
  };

  const doubleFeatureSection = unwatchedWatchlist.length >= 2 && openingFeature ? (
    <section className="double-feature-card">
      <div className="double-feature-header">
        <div>
          <div className="double-feature-eyebrow">
            <Film size={13} />
            <span>Double-Feature Builder</span>
          </div>
          <h2 className="double-feature-title">Tonight&apos;s Double Feature</h2>
          <p className="double-feature-subtitle">
            Pick an opening feature from your queue to rank 3 complementary co-features.
          </p>
          {doubleFeatureTotals && (
            <p className="double-feature-subtitle" style={{ marginTop: '4px', fontWeight: 700, color: 'var(--accent-gold)' }}>
              Total Runtime: {doubleFeatureTotals.totalMins}m • Ends at {doubleFeatureTotals.endLabel}
            </p>
          )}
        </div>

        <div className="double-feature-controls">
          <input
            type="time"
            className="double-feature-select double-feature-time-input"
            value={startTime}
            onChange={(e) => setStartTime(e.target.value)}
            aria-label="Double Feature Start Time"
          />
          <div className="df-combobox" ref={openingComboRef}>
            <button
              type="button"
              className="df-combobox-trigger"
              onClick={() => {
                setIsOpeningMenuOpen((prev) => !prev);
                setOpeningSearch('');
              }}
              aria-haspopup="listbox"
              aria-expanded={isOpeningMenuOpen}
              aria-label="Select Opening Feature"
            >
              <span className="df-combobox-label">
                {getFilmTitle(openingFeature)}{(openingFeature?.year || openingFeature?.Year) ? ` (${openingFeature.year || openingFeature.Year})` : ''}
              </span>
              <ChevronDown size={14} style={{ flexShrink: 0, opacity: 0.7 }} />
            </button>
            {isOpeningMenuOpen && (
              <div className="df-combobox-popover">
                <div className="df-combobox-search-wrap">
                  <Search size={13} style={{ flexShrink: 0 }} />
                  <input
                    ref={openingSearchRef}
                    type="text"
                    className="df-combobox-search"
                    placeholder="Search opening feature..."
                    value={openingSearch}
                    onChange={(e) => setOpeningSearch(e.target.value)}
                  />
                </div>
                <div className="df-combobox-list" role="listbox">
                  {(() => {
                    const q = openingSearch.trim().toLowerCase();
                    const matches = unwatchedWatchlist
                      .map((film, idx) => ({ film, key: getFilmKey(film, idx) }))
                      .filter(({ film }) => {
                        if (!q) return true;
                        const t = getFilmTitle(film).toLowerCase();
                        const y = String(film?.year || film?.Year || '');
                        return t.includes(q) || y.includes(q);
                      });
                    if (matches.length === 0) {
                      return <div className="df-combobox-empty">No matching films</div>;
                    }
                    return matches.map(({ film, key }) => {
                      const yr = film?.year || film?.Year;
                      const isSel = key === openingKey;
                      return (
                        <button
                          key={key}
                          type="button"
                          role="option"
                          aria-selected={isSel}
                          className={`df-combobox-option ${isSel ? 'is-selected' : ''}`}
                          onClick={() => {
                            setOpeningKey(key);
                            setIsOpeningMenuOpen(false);
                          }}
                        >
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {getFilmTitle(film)}{yr ? ` (${yr})` : ''}
                          </span>
                          {isSel && <Check size={13} style={{ flexShrink: 0, color: 'var(--accent-ruby)' }} />}
                        </button>
                      );
                    });
                  })()}
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            className="btn-secondary double-feature-random-btn"
            onClick={handleRandomizeOpening}
          >
            <Dices size={15} />
            <span>Randomize</span>
          </button>
        </div>
      </div>

      <div className="double-feature-grid">
        <div
          className="double-feature-slot is-opening"
          onClick={() => onSelectMovie && onSelectMovie(openingFeature)}
          role={onSelectMovie ? 'button' : undefined}
          tabIndex={onSelectMovie ? 0 : undefined}
        >
          <span className="double-feature-slot-label">Opening Feature</span>
          <div className="double-feature-slot-body">
            <div className="double-feature-poster">
              <PosterImage
                src={openingFeature.poster || openingFeature.Poster || openingFeature.posterUrl}
                name={getFilmTitle(openingFeature)}
                year={openingFeature.year || openingFeature.Year}
              />
            </div>
            <div className="double-feature-info">
              <h3 className="double-feature-film-title">{getFilmTitle(openingFeature)}</h3>
              <div className="double-feature-meta">
                <span>{openingFeature.year || openingFeature.Year || '—'}</span>
                {(openingFeature.runtime || openingFeature.Runtime) && (
                  <span className="double-feature-runtime">
                    <Clock size={11} />
                    {openingFeature.runtime || openingFeature.Runtime}m
                  </span>
                )}
              </div>
              <span className="double-feature-pill is-opening-pill">
                Vibe: {classifyMovieVibe(openingFeature)}
              </span>
            </div>
          </div>
        </div>

        {coFeatures.map(({ film, rationale, angle }, idx) => {
          const isSelectedCo = idx === selectedCoIndex;
          return (
          <div
            key={getFilmKey(film, idx)}
            className={`double-feature-slot ${isSelectedCo ? 'is-selected-co' : ''}`}
            onClick={() => setSelectedCoIndex(idx)}
            onDoubleClick={() => onSelectMovie && onSelectMovie(film)}
            role="button"
            tabIndex={0}
            style={{
              position: 'relative',
              borderColor: isSelectedCo ? 'var(--accent-ruby)' : undefined,
              boxShadow: isSelectedCo ? '0 0 0 1px var(--accent-ruby), 0 0 18px rgba(251, 54, 64, 0.22)' : undefined
            }}
          >
            {isSelectedCo && (
              <span
                aria-label="Selected co-feature"
                style={{
                  position: 'absolute',
                  top: '10px',
                  right: '10px',
                  width: '20px',
                  height: '20px',
                  borderRadius: '999px',
                  background: 'var(--accent-ruby)',
                  color: '#ffffff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}
              >
                <Check size={12} strokeWidth={3} />
              </span>
            )}
            <span className="double-feature-slot-label">
              {CO_ANGLE_LABELS[angle] || `Co-Feature #${idx + 1}`}
            </span>
            <div className="double-feature-slot-body">
              <div className="double-feature-poster">
                <PosterImage
                  src={film.poster || film.Poster || film.posterUrl}
                  name={getFilmTitle(film)}
                  year={film.year || film.Year}
                />
              </div>
              <div className="double-feature-info">
                <h3 className="double-feature-film-title">{getFilmTitle(film)}</h3>
                <div className="double-feature-meta">
                  <span>{film.year || film.Year || '—'}</span>
                  {(film.runtime || film.Runtime) && (
                    <span className="double-feature-runtime">
                      <Clock size={11} />
                      {film.runtime || film.Runtime}m
                    </span>
                  )}
                </div>
                <span className="double-feature-pill">
                  {rationale || 'Watchlist pairing'}
                </span>
              </div>
            </div>
          </div>
          );
        })}
      </div>
    </section>
  ) : null;

  if (mixes.length === 0) {
    return (
      <div>
        {doubleFeatureSection}
        <div className="empty-state-card" style={{ padding: '56px 20px' }}>
          <Disc3 size={36} color="var(--text-muted)" style={{ marginBottom: '10px' }} />
          <h3 style={{ fontSize: '18px', color: 'var(--text-primary)' }}>Log more films to unlock Cinema Mixes</h3>
          <p style={{ color: 'var(--text-secondary)', fontSize: '14px', marginTop: '4px' }}>
            Mixes are automatically curated based on the top genres in your diary.
          </p>
        </div>
      </div>
    );
  }

  const currentMix = allMixes.find(m => m.id === selectedMixId) || null;

  return (
    <div>
      {doubleFeatureSection}

      {/* 1. Page Title */}
      <div style={{ marginBottom: '28px' }}>
        <h1 style={{ fontSize: '28px', fontWeight: '900', letterSpacing: '-0.02em' }}>Cinema Mixes</h1>
        <p style={{ color: 'var(--text-secondary)', fontSize: '14px', marginTop: '4px' }}>
          Curated discovery playlists.
        </p>
      </div>

      {/* 2. Cinema Mixes Grid with Fanned Poster Deck Hover Effect */}
      <div style={{ marginBottom: '40px' }}>
        <div className="mix-grid">
          {allMixes.map((mix) => {
            const isSelected = currentMix?.id === mix.id;
            const totalUnwatched = mixUnwatchedCounts[mix.id] ?? mix.films.length;
            const countLabel = totalUnwatched > mix.films.length
              ? `${totalUnwatched} unwatched · ${mix.films.length} in this mix`
              : `${mix.films.length}-film mix`;

            return (
              <div
                key={mix.id}
                className="mix-deck-item"
                onClick={() => setSelectedMixId(mix.id)}
                style={{
                  transform: isSelected ? 'scale(1.02)' : 'scale(1)'
                }}
              >
                {/* Layered Stepped Poster Deck (fans open on hover) */}
                <div
                  className="mix-deck-stage"
                  style={{
                    filter: isSelected ? 'drop-shadow(0 0 16px var(--accent-ruby-glow))' : 'none'
                  }}
                >
                  {mix.films.slice(0, 4).map((film, fIdx) => (
                    <div
                      key={film.id || fIdx}
                      className={`deck-poster deck-poster-${fIdx}`}
                      style={isSelected && fIdx === 0 ? { borderColor: 'var(--accent-ruby)' } : {}}
                    >
                      <PosterImage
                        src={film.poster}
                        name={film.name}
                        year={film.year}
                        className="mix-thumb"
                      />
                    </div>
                  ))}
                </div>

                {/* Title & Film Count */}
                <div
                  className="mix-deck-title"
                  style={{
                    color: isSelected ? 'var(--accent-ruby)' : 'var(--text-primary)'
                  }}
                >
                  {mix.title}
                </div>
                <div className="mix-deck-vibe">
                  {countLabel}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 3. Selected Mix Card-Scatter Popup Modal */}
      {currentMix && (
        <div
          onClick={() => setSelectedMixId(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1000,
            background: 'rgba(6, 7, 10, 0.76)',
            backdropFilter: 'blur(16px)',
            WebkitBackdropFilter: 'blur(16px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '24px'
          }}
        >
          <style>{`
            @keyframes mixCardScatter {
              from {
                opacity: 0;
                transform: translateY(26px) scale(0.84) rotate(var(--scatter-rot, -3deg));
              }
              to {
                opacity: 1;
                transform: translateY(0) scale(1) rotate(0deg);
              }
            }
          `}</style>
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '980px',
              maxHeight: '86vh',
              overflowY: 'auto',
              background: 'rgba(18, 20, 26, 0.92)',
              border: '1px solid rgba(255, 255, 255, 0.12)',
              borderRadius: '20px',
              padding: '28px',
              boxShadow: '0 28px 72px rgba(0, 0, 0, 0.7)'
            }}
          >
            <div style={{
              paddingBottom: '20px',
              borderBottom: '1px solid var(--border-subtle)',
              marginBottom: '24px',
              display: 'flex',
              alignItems: 'flex-start',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '16px'
            }}>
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
                  marginBottom: '4px'
                }}>
                  <Sparkles size={13} />
                  <span>Selected Cinema Mix</span>
                </div>
                <h2 style={{ fontSize: '24px', fontWeight: '900', color: '#ffffff', letterSpacing: '-0.02em', marginBottom: '6px' }}>
                  {currentMix.title}
                </h2>
                <p style={{ color: 'var(--text-secondary)', fontSize: '13.5px', maxWidth: '640px', lineHeight: '1.5' }}>
                  {currentMix.description}
                </p>

                {/* Vibe Tags */}
                <div style={{ display: 'flex', gap: '6px', marginTop: '12px', flexWrap: 'wrap' }}>
                  {(currentMix.tags || [currentMix.genre, currentMix.vibeLabel]).filter(Boolean).map((t, idx) => (
                    <span
                      key={idx}
                      style={{
                        background: 'rgba(255, 255, 255, 0.05)',
                        border: '1px solid var(--border-subtle)',
                        padding: '3px 9px',
                        borderRadius: 'var(--radius-xs)',
                        fontSize: '11px',
                        fontWeight: '700',
                        color: 'var(--text-secondary)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px'
                      }}
                    >
                      <Hash size={10} style={{ color: 'var(--accent-ruby)' }} />
                      {t}
                    </span>
                  ))}
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={handleShuffleCurrentMix}
                  style={{ height: '40px', padding: '0 16px', gap: '8px' }}
                >
                  <Dices size={16} />
                  <span>Shuffle Playlist</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedMixId(null)}
                  aria-label="Close mix modal"
                  style={{
                    background: 'rgba(255,255,255,0.06)',
                    border: '1px solid rgba(255,255,255,0.1)',
                    borderRadius: '10px',
                    width: '40px',
                    height: '40px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'var(--text-secondary)',
                    cursor: 'pointer'
                  }}
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Active Mix Movie Cards Grid with Staggered Scatter Entrance */}
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))',
              gap: '18px'
            }}>
              {currentMix.films.map((film, fIdx) => (
                <div
                  key={`${currentMix.id}-${film.id || film.name || fIdx}`}
                  style={{
                    '--scatter-rot': `${((fIdx % 5) - 2) * 2.5}deg`,
                    animation: 'mixCardScatter 0.42s cubic-bezier(0.22, 1, 0.36, 1) backwards',
                    animationDelay: `${Math.min(fIdx * 45, 360)}ms`
                  }}
                >
                  <MovieCard
                    movie={film}
                    onSelect={onSelectMovie}
                    badge={film.source === 'tmdb_discovery' ? '✨ New Gem' : null}
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
