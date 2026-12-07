// src/views/MixesView.jsx
import React, { useState, useEffect, useMemo } from 'react';
import { buildCinemaMixes, populateMixDiscoveries } from '../services/mixEngine';
import { classifyMovieVibe } from '../services/vibeClassifier';
import MovieCard from '../components/MovieCard';
import PosterImage from '../components/PosterImage';
import { Disc3, Sparkles, Dices, Hash, Check, Film, Clock } from 'lucide-react';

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

const rankCoFeatures = (opening, candidates) => {
  if (!opening || !candidates.length) return [];
  const openVibe = classifyMovieVibe(opening);
  const openDir = getFilmDirector(opening).toLowerCase();
  const openDecade = getFilmDecade(opening);
  const openGenres = new Set(getFilmGenres(opening));
  const openRuntime = Number(opening?.runtime || opening?.Runtime || 105);

  return candidates
    .map((cand) => {
      let score = 0;
      const reasons = [];
      const candVibe = classifyMovieVibe(cand);
      const candDir = getFilmDirector(cand).toLowerCase();
      const candDecade = getFilmDecade(cand);
      const candGenres = getFilmGenres(cand);
      const candRuntime = Number(cand?.runtime || cand?.Runtime || 105);
      const combinedRuntime = openRuntime + candRuntime;

      if (candVibe !== openVibe) {
        score += 4;
        reasons.push(`${openVibe} × ${candVibe}`);
      }
      if (openDir && candDir && openDir === candDir) {
        score += 5;
        reasons.push('Same Director');
      }
      if (openDecade && candDecade && openDecade === candDecade) {
        score += 2.5;
        reasons.push(`${candDecade}s`);
      }
      const sharedGenre = candGenres.find((g) => openGenres.has(g));
      if (sharedGenre) {
        score += 2;
        reasons.push(sharedGenre);
      }
      if (combinedRuntime >= 170 && combinedRuntime <= 240) {
        score += 3;
      } else if (combinedRuntime <= 270) {
        score += 1.5;
      }
      reasons.push(`${combinedRuntime}m total`);

      return {
        film: cand,
        score,
        rationale: reasons.slice(0, 3).join(' • ')
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
};

export default function MixesView({ diary, watchlist, onSelectMovie, activeMix: initialActiveMix = null }) {
  const [mixes, setMixes] = useState(() => buildCinemaMixes(diary, watchlist, 6));
  const [selectedMixId, setSelectedMixId] = useState(initialActiveMix?.id || null);

  const unwatchedWatchlist = useMemo(
    () => (watchlist || []).filter((item) => !item?.watched),
    [watchlist]
  );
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

  const openingFeature = useMemo(
    () => unwatchedWatchlist.find((f, idx) => getFilmKey(f, idx) === openingKey) || unwatchedWatchlist[0] || null,
    [unwatchedWatchlist, openingKey]
  );

  const coFeatures = useMemo(() => {
    if (!openingFeature) return [];
    const remaining = unwatchedWatchlist.filter((f, idx) => getFilmKey(f, idx) !== getFilmKey(openingFeature, 0));
    return rankCoFeatures(openingFeature, remaining);
  }, [openingFeature, unwatchedWatchlist]);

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
    if (!selectedMixId && baseMixes.length > 0) {
      setSelectedMixId(baseMixes[0].id);
    }

    // Populate unwatched discoveries from TMDb
    populateMixDiscoveries(baseMixes, diary).then(enriched => {
      setMixes(enriched);
    });
  }, [diary, watchlist]);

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
        </div>

        <div className="double-feature-controls">
          <select
            className="double-feature-select"
            value={openingKey}
            onChange={(e) => setOpeningKey(e.target.value)}
            aria-label="Select Opening Feature"
          >
            {unwatchedWatchlist.map((film, idx) => {
              const key = getFilmKey(film, idx);
              const yr = film?.year || film?.Year;
              return (
                <option key={key} value={key}>
                  {getFilmTitle(film)}{yr ? ` (${yr})` : ''}
                </option>
              );
            })}
          </select>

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

        {coFeatures.map(({ film, rationale }, idx) => (
          <div
            key={getFilmKey(film, idx)}
            className="double-feature-slot"
            onClick={() => onSelectMovie && onSelectMovie(film)}
            role={onSelectMovie ? 'button' : undefined}
            tabIndex={onSelectMovie ? 0 : undefined}
          >
            <span className="double-feature-slot-label">Co-Feature #{idx + 1}</span>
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
                <span className="double-feature-pill">{rationale}</span>
              </div>
            </div>
          </div>
        ))}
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

  const currentMix = mixes.find(m => m.id === selectedMixId) || mixes[0];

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
          {mixes.map((mix) => {
            const isSelected = currentMix?.id === mix.id;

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
                <div className="mix-deck-vibe">{mix.films.length} unwatched films</div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 3. Active Mix Header & Poster Grid */}
      {currentMix && (
        <div>
          {/* Active Mix Header Banner */}
          <div style={{
            background: 'linear-gradient(135deg, rgba(251, 54, 64, 0.08) 0%, #101520 60%)',
            border: '1px solid var(--border-subtle)',
            borderRadius: 'var(--radius-lg)',
            padding: '24px',
            marginBottom: '28px',
            display: 'flex',
            alignItems: 'center',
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

            {/* Shuffle Action */}
            <button
              className="btn-secondary"
              onClick={handleShuffleCurrentMix}
              style={{ height: '42px', padding: '0 18px', gap: '8px' }}
            >
              <Dices size={16} />
              <span>Shuffle Playlist</span>
            </button>
          </div>

          {/* Active Mix Movie Cards Grid */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))',
            gap: '18px'
          }}>
            {currentMix.films.map((film, fIdx) => (
              <MovieCard
                key={film.id || `${film.name}-${fIdx}`}
                movie={film}
                onSelect={onSelectMovie}
                badge={film.source === 'tmdb_discovery' ? '✨ New Gem' : null}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
