// src/components/RotationBoard.jsx
import React, { useState, useEffect } from 'react';
import { RefreshCw, Check, Sparkles, Clock, User } from 'lucide-react';
import { ActionBar, CardAction, MetadataSlot, PosterFrame, SkeletonState } from './CardPrimitives';
import {
  getActiveCycle,
  generateRotation,
  rerollSlot,
  toggleSlotComplete
} from '../services/rotationService';

const SLOT_META = {
  1: { badge: '01 • Kinetic', tone: 'kinetic' },
  2: { badge: '02 • Uncanny', tone: 'uncanny' },
  3: { badge: '03 • Warm', tone: 'warm' }
};

const RUNTIME_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'short', label: '< 105m' },
  { id: 'epic', label: '135m+' }
];

function buildSyncCycle(watchlist) {
  if (!Array.isArray(watchlist) || watchlist.length < 3) return null;
  const picks = watchlist.slice(0, 3);
  return {
    id: `local-sync-${watchlist.length}`,
    status: 'active',
    slots: { 1: picks[0], 2: picks[1], 3: picks[2] },
    completed_slots: {}
  };
}

function RotationBoardSkeleton() {
  return (
    <SkeletonState className="rotation-board-grid" label="Loading rotation cycle">
      {[1, 2, 3].map((slotNum) => (
        <article className="rotation-card rotation-card-skeleton" key={slotNum} aria-hidden="true">
          <div className="rotation-card-top">
            <span className="skeleton-line rotation-skeleton-badge" />
          </div>
          <div className="rotation-card-body">
            <PosterFrame className="rotation-card-poster">
              <div className="poster-skeleton" />
            </PosterFrame>
            <MetadataSlot className="rotation-card-info">
              <span className="skeleton-line rotation-skeleton-title" />
              <span className="skeleton-line rotation-skeleton-meta" />
              <span className="skeleton-line rotation-skeleton-director" />
            </MetadataSlot>
          </div>
          <ActionBar className="rotation-card-actions">
            <span className="skeleton-line rotation-skeleton-action" />
            <span className="skeleton-line rotation-skeleton-action" />
          </ActionBar>
        </article>
      ))}
    </SkeletonState>
  );
}

export default function RotationBoard({ userId, watchlist = [], diary = [], onSelectMovie, collapsed = false, headerAction = null }) {
  const [cycle, setCycle] = useState(() => buildSyncCycle(watchlist));
  const [isLoading, setIsLoading] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [rerollingSlots, setRerollingSlots] = useState({});
  const [togglingSlots, setTogglingSlots] = useState({});
  const [runtimeFilter, setRuntimeFilter] = useState('all');

  useEffect(() => {
    let mounted = true;
    async function load() {
      if (!Array.isArray(watchlist) || watchlist.length < 3) {
        if (mounted) {
          setCycle(null);
          setIsLoading(false);
        }
        return;
      }
      setCycle((prev) => prev || buildSyncCycle(watchlist));
      try {
        let active = await getActiveCycle(userId, watchlist);
        if (!active && watchlist.length >= 3) {
          active = await generateRotation(userId, watchlist, { diary, runtimeFilter });
        }
        if (mounted && active) {
          setCycle(active);
        }
      } catch {
        if (mounted) setCycle((prev) => prev || buildSyncCycle(watchlist));
      } finally {
        if (mounted) setIsLoading(false);
      }
    }
    load();
    return () => {
      mounted = false;
    };
  }, [userId, watchlist.length]);

  const handleStartCycle = async () => {
    setIsGenerating(true);
    try {
      const next = await generateRotation(userId, watchlist, { diary, runtimeFilter });
      setCycle(next);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleReroll = async (slotNum) => {
    if (!cycle?.id || rerollingSlots[slotNum]) return;
    setRerollingSlots((prev) => ({ ...prev, [slotNum]: true }));
    try {
      const updated = await rerollSlot(cycle.id, slotNum, watchlist, { diary, runtimeFilter });
      if (updated) {
        setCycle((prev) => {
          if (!prev) return updated;
          return {
            ...updated,
            slots: {
              ...(prev.slots || {}),
              [slotNum]: updated.slots?.[slotNum]
            }
          };
        });
      }
    } finally {
      setRerollingSlots((prev) => ({ ...prev, [slotNum]: false }));
    }
  };

  const handleToggleComplete = async (slotNum) => {
    if (!cycle?.id || togglingSlots[slotNum]) return;
    setTogglingSlots((prev) => ({ ...prev, [slotNum]: true }));
    try {
      const updated = await toggleSlotComplete(cycle.id, slotNum, watchlist);
      if (updated) setCycle(updated);
    } finally {
      setTogglingSlots((prev) => ({ ...prev, [slotNum]: false }));
    }
  };

  const isCompleted = cycle?.status === 'completed';
  const showStartButton = !cycle || isCompleted;

  return (
    <section className="rotation-board-section">
      <div className="rotation-board-header">
        <div>
          <div className="rotation-board-eyebrow">
            <Sparkles size={13} />
            <span>Vibe-Balanced Rotation</span>
          </div>
          <h2 className="rotation-board-title">3-Movie Screening Cycle</h2>
          {!collapsed && (
            <p className="rotation-board-subtitle">
              {isCompleted
                ? 'Cycle complete — all three moods screened. Ready for your next trio.'
                : 'One kinetic, one uncanny, and one warm selection balanced from your queue.'}
            </p>
          )}
        </div>

        <div className="rotation-board-controls">
          {headerAction}
          <div className="rotation-runtime-toggle" role="group" aria-label="Runtime filter">
            {RUNTIME_FILTERS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`rotation-runtime-btn ${runtimeFilter === opt.id ? 'is-active' : ''}`}
                onClick={() => setRuntimeFilter(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {showStartButton && (
            <button
              type="button"
              className="btn-primary rotation-start-btn"
              onClick={handleStartCycle}
              disabled={isGenerating}
            >
              <Sparkles size={15} />
              <span>{isGenerating ? 'Curating Trio...' : 'Start New Cycle'}</span>
            </button>
          )}
        </div>
      </div>

      {collapsed ? null : isLoading ? (
        <RotationBoardSkeleton />
      ) : !cycle ? (
        <div className="rotation-board-empty">
          No active rotation yet. Generate a balanced 3-movie cycle to start screening.
        </div>
      ) : (
        <div className="rotation-board-grid">
          {[1, 2, 3].map((slotNum) => {
            const meta = SLOT_META[slotNum];
            const movie = cycle.slots?.[slotNum];
            const isSlotDone = Boolean(cycle.completed_slots?.[String(slotNum)]);
            const isRerolling = Boolean(rerollingSlots[slotNum]);
            const isToggling = Boolean(togglingSlots[slotNum]);

            const title = movie?.title || movie?.name || movie?.Name || 'Unassigned Slot';
            const year = movie?.year || movie?.Year || '—';
            const runtime = movie?.runtime || movie?.Runtime;
            const director =
              movie?.director && movie.director !== 'Unknown' && movie.director !== 'Unknown Director'
                ? movie.director.split(',')[0].trim()
                : null;
            const poster = movie?.poster || movie?.Poster || movie?.posterUrl;

            return (
              <article
                key={slotNum}
                className={`rotation-card ${isSlotDone ? 'is-completed' : ''}`}
                style={{ opacity: isRerolling ? 0.72 : undefined }}
              >
                <div className="rotation-card-top">
                  <span className={`rotation-slot-badge tone-${meta.tone}`}>
                    {meta.badge}
                  </span>
                  {isSlotDone && (
                    <span className="rotation-done-pill">
                      <Check size={12} />
                      <span>Watched</span>
                    </span>
                  )}
                </div>

                <div className={`rotation-card-body ${movie && onSelectMovie ? 'is-actionable' : ''}`}>
                  <PosterFrame
                    src={poster}
                    name={title}
                    year={year}
                    className="rotation-card-poster"
                    aria-hidden={movie && onSelectMovie ? 'true' : undefined}
                  />

                  <MetadataSlot className="rotation-card-info" aria-hidden={movie && onSelectMovie ? 'true' : undefined}>
                    <h3 className="rotation-card-title">{title}</h3>
                    <div className="rotation-card-meta">
                      <span>{year}</span>
                      {runtime ? (
                        <span className="rotation-meta-item">
                          <Clock size={12} />
                          {runtime} min
                        </span>
                      ) : null}
                    </div>
                    {director && (
                      <div className="rotation-card-director">
                        <User size={12} />
                        <span>{director}</span>
                      </div>
                    )}
                  </MetadataSlot>

                  {movie && onSelectMovie && (
                    <CardAction
                      className="rotation-card-body-action"
                      onClick={() => onSelectMovie(movie)}
                      label={`Open ${title} (${year})${runtime ? `, ${runtime} minutes` : ''}${director ? `, directed by ${director}` : ''}`}
                    />
                  )}
                </div>

                <ActionBar className="rotation-card-actions">
                  <button
                    type="button"
                    className="btn-secondary rotation-action-btn"
                    onClick={() => handleReroll(slotNum)}
                    disabled={isRerolling || isGenerating}
                    title={`Reroll ${meta.badge}`}
                  >
                    <RefreshCw size={13} className={isRerolling ? 'spin-icon' : ''} />
                    <span>{isRerolling ? 'Rerolling...' : 'Reroll'}</span>
                  </button>

                  <button
                    type="button"
                    className={`rotation-action-btn rotation-watched-btn ${isSlotDone ? 'active' : ''}`}
                    onClick={() => handleToggleComplete(slotNum)}
                    disabled={isToggling || !movie}
                  >
                    <Check size={13} />
                    <span>{isSlotDone ? 'Watched' : 'Mark Watched'}</span>
                  </button>
                </ActionBar>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
