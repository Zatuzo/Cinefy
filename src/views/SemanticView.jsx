import React, { useState, useEffect } from 'react';
import { Compass, Sparkles, X, RotateCcw, Bookmark, Film, Cpu, Loader2, Shuffle } from 'lucide-react';
import {
  searchMoviesSemantically,
  syncWatchlistEmbeddings,
  isSemanticVectorEnabled
} from '../services/semanticSearch';
import MovieCard from '../components/MovieCard';

const VIBE_PRESETS = [
  'atmospheric psychological neo noir',
  'mind-bending high concept sci-fi',
  'melancholy romantic drama',
  'gritty crime thriller',
  'poetic introspective slow burn',
  'high-octane thrilling action'
];

const SEMANTIC_QUERY_KEY = 'cinefy_semantic_query';

export default function SemanticView({ watchlist = [], onSelectMovie }) {
  const [query, setQuery] = useState(() => {
    try {
      return sessionStorage.getItem(SEMANTIC_QUERY_KEY) ?? 'atmospheric psychological neo noir';
    } catch {
      return 'atmospheric psychological neo noir';
    }
  });

  useEffect(() => {
    try {
      sessionStorage.setItem(SEMANTIC_QUERY_KEY, query);
    } catch {
      // ignore storage errors
    }
  }, [query]);
  const [scope, setScope] = useState('watchlist'); // 'watchlist' | 'global'
  const [results, setResults] = useState([]);
  const [searchMode, setSearchMode] = useState(isSemanticVectorEnabled ? 'pgvector' : 'keyword');
  const [isSearching, setIsSearching] = useState(false);
  const [indexingStatus, setIndexingStatus] = useState('');

  // Background-index unembedded watchlist movies into Supabase pgvector once per mount
  useEffect(() => {
    let cancelled = false;
    if (!isSemanticVectorEnabled || watchlist.length === 0) return;

    syncWatchlistEmbeddings(watchlist, {
      onProgress: ({ indexed }) => {
        if (!cancelled) {
          setIndexingStatus(`Indexing ${indexed} film${indexed === 1 ? '' : 's'}...`);
        }
      }
    }).then((res) => {
      if (!cancelled) {
        if (res?.indexed > 0) {
          setIndexingStatus(`Indexed ${res.indexed} new film${res.indexed === 1 ? '' : 's'}`);
          setTimeout(() => {
            if (!cancelled) setIndexingStatus('');
          }, 3000);
        } else {
          setIndexingStatus('');
        }
      }
    });

    return () => {
      cancelled = true;
    };
  }, [watchlist]);

  // Debounced semantic search query
  useEffect(() => {
    let cancelled = false;

    if (!query.trim()) {
      setResults([]);
      setIsSearching(false);
      return;
    }

    setIsSearching(true);
    const timer = setTimeout(async () => {
      const { results: matches, mode } = await searchMoviesSemantically(watchlist, query, { scope });
      if (!cancelled) {
        setResults(matches);
        setSearchMode(mode);
        setIsSearching(false);
      }
    }, 380);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [watchlist, query, scope]);

  return (
    <div>
      {/* 1. Header & Engine Status */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px', marginBottom: '28px' }}>
        <div>
          <h1 style={{ fontSize: '28px', fontWeight: '900', letterSpacing: '-0.02em' }}>Vibe Search</h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '14px', marginTop: '3px' }}>
            Describe any mood, visual palette, or narrative feeling using natural language.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {indexingStatus && (
            <span style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              background: 'rgba(255, 255, 255, 0.06)',
              border: '1px solid rgba(255, 255, 255, 0.12)',
              color: 'var(--text-secondary)',
              padding: '5px 10px',
              borderRadius: '999px',
              fontSize: '11px',
              fontWeight: '700'
            }}>
              <Loader2 size={12} className="spin" />
              <span>{indexingStatus}</span>
            </span>
          )}

          <span style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            background: searchMode === 'pgvector' ? 'rgba(16, 185, 129, 0.12)' : 'rgba(255, 255, 255, 0.06)',
            border: `1px solid ${searchMode === 'pgvector' ? 'rgba(16, 185, 129, 0.35)' : 'rgba(255, 255, 255, 0.12)'}`,
            color: searchMode === 'pgvector' ? '#34d399' : 'var(--text-secondary)',
            padding: '5px 11px',
            borderRadius: '999px',
            fontSize: '11px',
            fontWeight: '800'
          }}>
            <Cpu size={12} />
            <span>{searchMode === 'pgvector' ? 'pgvector Semantic AI' : 'Keyword Matcher'}</span>
          </span>
        </div>
      </div>

      {/* 2. Hero Vibe Search Input Bar */}
      <div style={{ marginBottom: '16px' }}>
        <div style={{ position: 'relative' }}>
          <Compass size={20} style={{ position: 'absolute', left: '16px', top: '16px', color: 'var(--accent-ruby)' }} />

          <input
            type="text"
            className="form-input"
            style={{
              paddingLeft: '48px',
              paddingRight: query ? '44px' : '16px',
              height: '52px',
              fontSize: '15px',
              fontWeight: '600',
              borderRadius: 'var(--radius-md)',
              background: 'var(--bg-card)',
              boxShadow: '0 4px 20px rgba(0,0,0,0.4)'
            }}
            placeholder="Describe an aesthetic or vibe (e.g. quiet Japanese road trip about grief, rain-soaked cyber noir)..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />

          {query && (
            <button
              onClick={() => setQuery('')}
              style={{
                position: 'absolute',
                right: '14px',
                top: '16px',
                background: 'rgba(255, 255, 255, 0.08)',
                border: 'none',
                borderRadius: '50%',
                width: '22px',
                height: '22px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--text-muted)',
                cursor: 'pointer'
              }}
              aria-label="Clear vibe search query"
            >
              <X size={13} />
            </button>
          )}
        </div>
      </div>

      {/* 3. Curated Vibe Preset Chips + Scope Toggle */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '32px' }}>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          {VIBE_PRESETS.map(preset => {
            const isActive = query.toLowerCase() === preset.toLowerCase();
            return (
              <button
                key={preset}
                className={isActive ? 'btn-primary' : 'btn-secondary'}
                style={{
                  fontSize: '12px',
                  fontWeight: '700',
                  padding: '7px 16px',
                  borderRadius: 'var(--radius-full)',
                  textTransform: 'capitalize'
                }}
                onClick={() => setQuery(preset)}
              >
                <Sparkles size={12} style={{ color: isActive ? '#ffffff' : 'var(--accent-ruby)' }} />
                <span>{preset}</span>
              </button>
            );
          })}
          <button
            className="btn-secondary"
            style={{
              fontSize: '12px',
              fontWeight: '700',
              padding: '7px 14px',
              borderRadius: 'var(--radius-full)'
            }}
            onClick={() => {
              const others = VIBE_PRESETS.filter(p => p.toLowerCase() !== query.toLowerCase());
              const pool = others.length > 0 ? others : VIBE_PRESETS;
              setQuery(pool[Math.floor(Math.random() * pool.length)]);
            }}
          >
            <Shuffle size={12} />
            <span>Shuffle Vibe</span>
          </button>
        </div>

        {isSemanticVectorEnabled && (
          <div style={{ display: 'inline-flex', background: 'var(--bg-card)', padding: '3px', borderRadius: '999px', border: '1px solid rgba(255,255,255,0.08)' }}>
            <button
              onClick={() => setScope('watchlist')}
              style={{
                padding: '5px 12px',
                borderRadius: '999px',
                border: 'none',
                fontSize: '11px',
                fontWeight: '800',
                cursor: 'pointer',
                background: scope === 'watchlist' ? 'var(--accent-ruby)' : 'transparent',
                color: scope === 'watchlist' ? '#ffffff' : 'var(--text-secondary)'
              }}
            >
              My Watchlist
            </button>
            <button
              onClick={() => setScope('global')}
              style={{
                padding: '5px 12px',
                borderRadius: '999px',
                border: 'none',
                fontSize: '11px',
                fontWeight: '800',
                cursor: 'pointer',
                background: scope === 'global' ? 'var(--accent-ruby)' : 'transparent',
                color: scope === 'global' ? '#ffffff' : 'var(--text-secondary)'
              }}
            >
              All Indexed
            </button>
          </div>
        )}
      </div>

      {/* 4. Vibe Matches Grid */}
      {scope === 'watchlist' && watchlist.length === 0 ? (
        <div className="empty-state-card" style={{ padding: '56px 20px' }}>
          <Bookmark size={36} color="var(--accent-cyan)" style={{ marginBottom: '10px' }} />
          <h3 style={{ fontSize: '18px', fontWeight: '800', color: '#ffffff' }}>Your watchlist is empty</h3>
          <p style={{ color: 'var(--text-secondary)', fontSize: '13px', marginTop: '4px', maxWidth: '440px' }}>
            Import your Letterboxd <b>watchlist.csv</b> or queue films using the top search bar to unlock semantic vibe search.
          </p>
        </div>
      ) : isSearching && results.length === 0 ? (
        <div className="empty-state-card" style={{ padding: '48px 20px' }}>
          <Loader2 size={28} color="var(--accent-cyan)" style={{ marginBottom: '10px' }} />
          <h3 style={{ fontSize: '16px', fontWeight: '800', color: '#ffffff' }}>Embedding vibe & searching vectors...</h3>
        </div>
      ) : results.length === 0 ? (
        <div className="empty-state-card" style={{ padding: '48px 20px' }}>
          <Film size={32} color="var(--text-muted)" style={{ marginBottom: '8px' }} />
          <h3 style={{ fontSize: '16px', fontWeight: '800', color: '#ffffff' }}>No matching films found for "{query}"</h3>
          <p style={{ color: 'var(--text-secondary)', fontSize: '13px', maxWidth: '400px' }}>
            Try choosing one of the curated vibe presets above or describing a broader mood or genre.
          </p>
          <button
            className="btn-secondary"
            onClick={() => setQuery(VIBE_PRESETS[0])}
            style={{ marginTop: '10px' }}
          >
            <RotateCcw size={13} />
            <span>Reset to Neo-Noir Preset</span>
          </button>
        </div>
      ) : (
        <div>
          <div className="section-header" style={{ marginBottom: '18px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <h2 className="section-title" style={{ fontSize: '18px' }}>
                {scope === 'global' ? 'Semantic Matches Across Indexed Films' : 'Vibe Matches in Your Watchlist'}
              </h2>
              <span style={{
                background: 'rgba(6, 182, 212, 0.12)',
                border: '1px solid rgba(6, 182, 212, 0.3)',
                color: 'var(--accent-cyan)',
                padding: '2px 8px',
                borderRadius: '10px',
                fontSize: '11px',
                fontWeight: '800'
              }}>
                {results.length} Found
              </span>
            </div>
          </div>

          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(185px, 1fr))',
            gap: '20px'
          }}>
            {results.map(movie => (
              <MovieCard
                key={movie.id || movie.tmdbId || movie.name}
                movie={movie}
                onSelect={onSelectMovie}
                badge={`✨ ${movie.matchScore}% Match`}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
