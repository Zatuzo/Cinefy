// src/App.jsx
import React, { useState, useEffect, useRef, useCallback, useMemo, lazy, Suspense } from 'react';
import CinefyNavbar from './components/CinefyNavbar';
import { markActiveSlotCompletedByFilm } from './services/rotationService';
import { supabase, isSupabaseConfigured } from './services/supabaseClient';
import { fetchMovieMetadataByName, getCachedMovieMetadata, META_VERSION } from './services/tmdb';
import { COLLECTION_KEYS, loadCollection, persistCollection, clearCollection } from './utils/storage';
import { downloadLetterboxdCsv } from './utils/exportLetterboxd';

import HomeView from './views/HomeView';

const DiaryView = lazy(() => import('./views/DiaryView'));
const WatchlistView = lazy(() => import('./views/WatchlistView'));
const DiscoveryView = lazy(() => import('./views/DiscoveryView'));
const RewindView = lazy(() => import('./views/RewindView'));
const MixesView = lazy(() => import('./views/MixesView'));
const AnalyticsView = lazy(() => import('./views/AnalyticsView'));
const QuickLogModal = lazy(() => import('./components/QuickLogModal'));
const UploadModal = lazy(() => import('./components/UploadModal'));

const TAB_TITLES = {
  home: 'Cinefy • Home',
  diary: 'Cinefy • Diary',
  watchlist: 'Cinefy • Watchlist',
  discover: 'Cinefy • Discover',
  mixes: 'Cinefy • Mixes',
  analytics: 'Cinefy • Analytics',
  rewind: 'Cinefy • Rewind'
};

// Helper to determine if two movie references match
function isSameFilm(f1, f2) {
  if (!f1 || !f2) return false;
  // 1. Direct ID match
  if (f1.id !== undefined && f2.id !== undefined && f1.id !== null && f2.id !== null) {
    if (String(f1.id) === String(f2.id)) return true;
  }
  // 2. Normalized Name + Year match
  const n1 = (f1.name || f1.Name || f1.title || '').trim().toLowerCase();
  const n2 = (f2.name || f2.Name || f2.title || '').trim().toLowerCase();
  if (n1 && n2 && n1 === n2) {
    const y1 = parseInt(f1.year || f1.Year, 10);
    const y2 = parseInt(f2.year || f2.Year, 10);
    if (!y1 || !y2 || y1 === y2) return true;
  }
  return false;
}

function loadDemoLibrary() {
  return import('./data/userLibrary.json').then(({ default: library }) => library);
}

function normalizeDemoDiary(library) {
  return (library.diary || []).map((item, idx) => ({
    ...item,
    id: item.id !== undefined && item.id !== null ? item.id : `log_${idx}_${Date.now()}`
  }));
}

function getTmdbId(film) {
  if (!film) return null;
  const raw = film.tmdbId ?? film.tmdb_id ?? film.id;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isInteger(parsed) || parsed <= 0 || parsed > 2147483647) return null;
  return parsed;
}

function readContinueWatching() {
  try {
    const raw = JSON.parse(localStorage.getItem('cinefy_continue_watching') || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function buildLibraryRow(userId, item, status, progressSeconds = 0) {
  const tmdbId = getTmdbId(item);
  if (!userId || !tmdbId) return null;
  const yearVal = Number.parseInt(
    item.year || item.Year || (item.release_date ? String(item.release_date).slice(0, 4) : ''),
    10
  );
  const isWatched = status === 'watched';
  return {
    user_id: userId,
    tmdb_id: tmdbId,
    title: item.name || item.Name || item.title || 'Untitled',
    year: Number.isInteger(yearVal) && yearVal > 0 ? yearVal : null,
    status,
    rating: isWatched && item.rating !== undefined && item.rating !== null && item.rating !== ''
      ? Number(item.rating)
      : null,
    watched_date: isWatched ? (item.watchedDate || item.watched_date || item.Date || null) : null,
    review: isWatched ? (item.review || item.Review || null) : null,
    progress_seconds: Math.max(0, Math.round(Number(progressSeconds || item.progressSeconds || item.progress_seconds || 0) || 0)),
    updated_at: new Date().toISOString()
  };
}

function buildDiaryEntryRow(userId, item) {
  if (!userId || !item?.id) return null;
  const yearVal = Number.parseInt(
    item.year || item.Year || (item.release_date ? String(item.release_date).slice(0, 4) : ''),
    10
  );
  return {
    user_id: userId,
    entry_id: String(item.id),
    tmdb_id: getTmdbId(item) || null,
    title: item.name || item.Name || item.title || 'Untitled',
    year: Number.isInteger(yearVal) && yearVal > 0 ? yearVal : null,
    rating: item.rating !== undefined && item.rating !== null && item.rating !== ''
      ? Number(item.rating)
      : null,
    watched_date: item.watchedDate || item.watched_date || item.Date || null,
    review: item.review || item.Review || null,
    rewatch: Boolean(item.rewatch),
    updated_at: new Date().toISOString()
  };
}

export default function App() {
  const [libraryMode, setLibraryMode] = useState(() => {
    try {
      const savedMode = localStorage.getItem('cinefy_library_mode');
      if (savedMode === 'demo' || savedMode === 'user' || savedMode === 'empty') {
        return savedMode;
      }
      const savedDiary = localStorage.getItem('cinefy_diary');
      if (savedDiary) {
        const parsed = JSON.parse(savedDiary);
        if (Array.isArray(parsed) && parsed.length > 0) return 'user';
      }
    } catch {
      // ignore storage errors
    }
    return 'demo';
  });

  const [needsDemoDiary] = useState(() => {
    try {
      if (localStorage.getItem('cinefy_library_mode') === 'empty') return false;
      const saved = localStorage.getItem('cinefy_diary');
      const parsed = saved ? JSON.parse(saved) : null;
      return !(Array.isArray(parsed) && parsed.length > 0);
    } catch {
      return true;
    }
  });
  const [needsDemoWatchlist] = useState(() => {
    try {
      if (localStorage.getItem('cinefy_library_mode') === 'empty') return false;
      const saved = localStorage.getItem('cinefy_watchlist');
      if (!saved) return true;
      JSON.parse(saved);
      return false;
    } catch {
      return true;
    }
  });

  // Initialize from localStorage; demo data is loaded on demand.
  const [diary, setDiary] = useState(() => {
    try {
      if (localStorage.getItem('cinefy_library_mode') === 'empty') return [];
      const saved = localStorage.getItem('cinefy_diary');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && Array.isArray(parsed) && parsed.length > 0) {
          return parsed
            .filter((item) => {
              if (!item?.name || item.name.trim().toLowerCase() === 'untitled') return false;
              if (typeof item.id === 'string' && item.id.startsWith('hist_log_') && (!item.date || item.monthYear === 'Undated')) {
                return false;
              }
              return true;
            })
            .map((item, idx) => {
            const rawRating = item.rating ?? item.Rating;
            const numRating = rawRating !== undefined && rawRating !== null && rawRating !== '' ? Number(rawRating) : undefined;
            const rating = numRating !== undefined && Number.isFinite(numRating) && numRating > 0
              ? Math.min(5, Math.max(0, numRating > 5 ? numRating / 2 : numRating))
              : undefined;
            return {
              ...item,
              rating,
              id: item.id !== undefined && item.id !== null ? item.id : `log_${idx}_${Date.now()}`
            };
          });
        }
      }
    } catch (e) {
      console.warn("Could not read diary from localStorage:", e);
    }
    return [];
  });

  const [watchedCatalog, setWatchedCatalog] = useState(() => {
    try {
      if (localStorage.getItem('cinefy_library_mode') === 'empty') return [];
      const saved = localStorage.getItem('cinefy_watched_catalog');
      if (saved) {
        const parsed = JSON.parse(saved);
        return Array.isArray(parsed)
          ? parsed.filter((item) => item?.name && item.name.trim().toLowerCase() !== 'untitled')
          : [];
      }
    } catch (e) {
      console.warn("Could not read watchedCatalog from localStorage:", e);
    }
    return [];
  });

  const [watchlist, setWatchlist] = useState(() => {
    try {
      if (localStorage.getItem('cinefy_library_mode') === 'empty') return [];
      const saved = localStorage.getItem('cinefy_watchlist');
      if (saved) {
        const parsed = JSON.parse(saved);
        return Array.isArray(parsed)
          ? parsed.filter((item) => item?.name && item.name.trim().toLowerCase() !== 'untitled')
          : [];
      }
    } catch (e) {
      console.warn("Could not read watchlist from localStorage:", e);
    }
    return [];
  });

  const [currentTab, setCurrentTab] = useState('home');
  const [activeMix, setActiveMix] = useState(null);
  const [watchlistPreset, setWatchlistPreset] = useState(null);

  // Modals
  const [isQuickLogOpen, setIsQuickLogOpen] = useState(false);
  const [quickLogFilm, setQuickLogFilm] = useState(null);
  const quickLogReturnFocusRef = useRef(null);
  const [isUploadOpen, setIsUploadOpen] = useState(false);

  // Optional Supabase Auth & Cloud Sync
  const [user, setUser] = useState(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState(null);
  const [lastBackupAt, setLastBackupAt] = useState(() => {
    try { return localStorage.getItem('cinefy_last_backup_at') || null; } catch { return null; }
  });
  const [logsSinceBackup, setLogsSinceBackup] = useState(() => {
    try { return Number(localStorage.getItem('cinefy_logs_since_backup') || 0) || 0; } catch { return 0; }
  });
  const [lastImportAt, setLastImportAt] = useState(() => {
    try { return localStorage.getItem('cinefy_last_import_at') || null; } catch { return null; }
  });
  const [lastImportAdded, setLastImportAdded] = useState(() => {
    try { return Number(localStorage.getItem('cinefy_last_import_added') || 0) || 0; } catch { return 0; }
  });
  const [enrichmentProgress, setEnrichmentProgress] = useState({ done: 0, total: 0 });
  const [enrichmentPaused, setEnrichmentPaused] = useState(false);
  const enrichmentPausedRef = useRef(false);
  useEffect(() => { enrichmentPausedRef.current = enrichmentPaused; }, [enrichmentPaused]);

  // Request persistent storage in HTTPS contexts to reduce IndexedDB eviction risk
  useEffect(() => {
    if (typeof window === 'undefined' || !window.isSecureContext || !navigator.storage?.persist) return;
    navigator.storage.persisted?.().then((alreadyPersisted) => {
      if (!alreadyPersisted) navigator.storage.persist?.();
    }).catch(() => {});
  }, []);
  const diaryRef = useRef(diary);
  const watchlistRef = useRef(watchlist);
  const libraryModeRef = useRef(libraryMode);
  const syncedUserIdRef = useRef(null);

  useEffect(() => { diaryRef.current = diary; }, [diary]);
  useEffect(() => { watchlistRef.current = watchlist; }, [watchlist]);
  useEffect(() => { libraryModeRef.current = libraryMode; }, [libraryMode]);

  useEffect(() => {
    if (libraryMode === 'empty' || (!needsDemoDiary && !needsDemoWatchlist)) return undefined;

    let active = true;
    loadDemoLibrary().then((library) => {
      if (!active || libraryModeRef.current !== libraryMode) return;
      if (needsDemoDiary) {
        setDiary((previous) => (
          libraryModeRef.current === 'empty' || previous.length > 0
            ? previous
            : normalizeDemoDiary(library)
        ));
      }
      if (needsDemoWatchlist) {
        setWatchlist((previous) => (
          libraryModeRef.current === 'empty' || previous.length > 0
            ? previous
            : library.watchlist || []
        ));
      }
    }).catch((error) => {
      if (active) console.error('Failed to load the bundled demo library:', error);
    });

    return () => {
      active = false;
    };
  }, []);

  // IndexedDB hydration: collections load async on mount; localStorage is migrated automatically.
  const [collectionsHydrated, setCollectionsHydrated] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      const [diaryRaw, catalogRaw, watchlistRaw] = await Promise.all([
        loadCollection('cinefy_idb_diary', COLLECTION_KEYS.diary),
        loadCollection('cinefy_idb_watched_catalog', COLLECTION_KEYS.watchedCatalog),
        loadCollection('cinefy_idb_watchlist', COLLECTION_KEYS.watchlist)
      ]);
      if (!active) return;

      const mode = localStorage.getItem('cinefy_library_mode');
      const isEmptyMode = mode === 'empty';

      if (diaryRaw !== null && !isEmptyMode) {
        try {
          const parsed = JSON.parse(diaryRaw);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setDiary(parsed
              .filter((item) => {
                if (!item?.name || item.name.trim().toLowerCase() === 'untitled') return false;
                if (typeof item.id === 'string' && item.id.startsWith('hist_log_') && (!item.date || item.monthYear === 'Undated')) {
                  return false;
                }
                return true;
              })
              .map((item, idx) => {
                const rawRating = item.rating ?? item.Rating;
                const numRating = rawRating !== undefined && rawRating !== null && rawRating !== '' ? Number(rawRating) : undefined;
                const rating = numRating !== undefined && Number.isFinite(numRating) && numRating > 0
                  ? Math.min(5, Math.max(0, numRating > 5 ? numRating / 2 : numRating))
                  : undefined;
                return {
                  ...item,
                  rating,
                  id: item.id !== undefined && item.id !== null ? item.id : `log_${idx}_${Date.now()}`
                };
              }));
          }
        } catch {
          // corrupted payload — keep current state
        }
      }

      if (catalogRaw !== null && !isEmptyMode) {
        try {
          const parsed = JSON.parse(catalogRaw);
          if (Array.isArray(parsed)) {
            setWatchedCatalog(parsed.filter((item) => item?.name && item.name.trim().toLowerCase() !== 'untitled'));
          }
        } catch {
          // corrupted payload — keep current state
        }
      }

      if (watchlistRaw !== null && !isEmptyMode) {
        try {
          const parsed = JSON.parse(watchlistRaw);
          if (Array.isArray(parsed)) {
            setWatchlist(parsed.filter((item) => item?.name && item.name.trim().toLowerCase() !== 'untitled'));
          }
        } catch {
          // corrupted payload — keep current state
        }
      }

      setCollectionsHydrated(true);
    })();
    return () => { active = false; };
  }, []);

  const upsertRowsToCloud = useCallback(async (rows) => {
    if (!supabase || !rows || rows.length === 0) return;
    const { error } = await supabase
      .from('user_library')
      .upsert(rows, { onConflict: 'user_id,tmdb_id' });
    if (error) {
      console.warn('Supabase user_library upsert error:', error.message);
    }
  }, []);

  const deleteFromCloud = useCallback(async (userId, tmdbId) => {
    if (!supabase || !userId || !tmdbId) return;
    const { error } = await supabase
      .from('user_library')
      .delete()
      .eq('user_id', userId)
      .eq('tmdb_id', tmdbId);
    if (error) {
      console.warn('Supabase user_library delete error:', error.message);
    }
  }, []);

  const upsertDiaryEntriesToCloud = useCallback(async (rows) => {
    if (!supabase || !rows || rows.length === 0) return;
    const { error } = await supabase
      .from('diary_entries')
      .upsert(rows, { onConflict: 'user_id,entry_id' });
    if (error) {
      console.warn('Supabase diary_entries upsert error:', error.message);
    }
  }, []);

  const deleteDiaryEntryFromCloud = useCallback(async (userId, entryId) => {
    if (!supabase || !userId || !entryId) return;
    const { error } = await supabase
      .from('diary_entries')
      .delete()
      .eq('user_id', userId)
      .eq('entry_id', String(entryId));
    if (error) {
      console.warn('Supabase diary_entries delete error:', error.message);
    }
  }, []);

  const syncWithCloud = useCallback(async (authUser) => {
    if (!supabase || !authUser?.id) return;
    setIsSyncing(true);
    let didSync = false;
    try {
      const [{ data: remoteRows, error }, { data: remoteDiaryRows, error: diaryError }] = await Promise.all([
        supabase
          .from('user_library')
          .select('*')
          .eq('user_id', authUser.id),
        supabase
          .from('diary_entries')
          .select('*')
          .eq('user_id', authUser.id)
      ]);

      if (error) {
        console.warn('Supabase user_library fetch error:', error.message);
        return;
      }
      if (diaryError) {
        console.warn('Supabase diary_entries fetch error:', diaryError.message);
      }

      const rows = Array.isArray(remoteRows) ? remoteRows : [];
      const diaryRows = Array.isArray(remoteDiaryRows) ? remoteDiaryRows : [];
      const isDemoMode = libraryModeRef.current === 'demo';

      if (isDemoMode) {
        const remoteWatched = rows.filter((r) => r.status === 'watched');
        const remoteWatchlist = rows.filter((r) => r.status === 'watchlist');
        const nextDiary = diaryRows.length > 0
          ? diaryRows.map((row) => ({
              id: row.entry_id,
              tmdbId: row.tmdb_id || undefined,
              name: row.title || 'Untitled',
              title: row.title || 'Untitled',
              year: row.year || undefined,
              rating: row.rating !== null && row.rating !== undefined ? Math.min(5, Math.max(0, Number(row.rating) > 5 ? Number(row.rating) / 2 : Number(row.rating))) : undefined,
              watchedDate: row.watched_date || undefined,
              review: row.review || undefined,
              rewatch: Boolean(row.rewatch)
            }))
          : remoteWatched.map((row) => ({
              id: row.tmdb_id,
              tmdbId: row.tmdb_id,
              name: row.title || 'Untitled',
              title: row.title || 'Untitled',
              year: row.year || undefined,
              rating: row.rating !== null && row.rating !== undefined ? Math.min(5, Math.max(0, Number(row.rating) > 5 ? Number(row.rating) / 2 : Number(row.rating))) : undefined,
              watchedDate: row.watched_date || undefined,
              review: row.review || undefined
            }));
        const diaryTmdbIds = new Set(nextDiary.map((d) => getTmdbId(d)).filter(Boolean));
        const nextWatchlist = remoteWatchlist
          .filter((row) => !diaryTmdbIds.has(row.tmdb_id))
          .map((row) => ({
            id: row.tmdb_id,
            tmdbId: row.tmdb_id,
            name: row.title || 'Untitled',
            year: row.year || undefined
          }));
        setDiary(nextDiary);
        setWatchlist(nextWatchlist);
        libraryModeRef.current = 'user';
        setLibraryMode('user');
      } else if (diaryRows.length > 0) {
        setDiary((prev) => {
          const next = [...prev];
          for (const row of diaryRows) {
            const existingIdx = next.findIndex((item) => String(item.id) === String(row.entry_id));
            const mapped = {
              id: row.entry_id,
              tmdbId: row.tmdb_id || undefined,
              name: row.title || 'Untitled',
              title: row.title || 'Untitled',
              year: row.year || undefined,
              rating: row.rating !== null && row.rating !== undefined ? Math.min(5, Math.max(0, Number(row.rating) > 5 ? Number(row.rating) / 2 : Number(row.rating))) : undefined,
              watchedDate: row.watched_date || undefined,
              review: row.review || undefined,
              rewatch: Boolean(row.rewatch)
            };
            if (existingIdx >= 0) {
              next[existingIdx] = { ...next[existingIdx], ...mapped };
            } else {
              next.unshift(mapped);
            }
          }
          return next;
        });
      }

      if (!isDemoMode && (rows.length > 0 || diaryRows.length > 0)) {
        // 1. Merge remote watched & watchlist rows into local state
        const remoteWatched = rows.filter((r) => r.status === 'watched');
        const remoteWatchlist = rows.filter((r) => r.status === 'watchlist');

        if (remoteWatched.length > 0 && diaryRows.length === 0) {
          setDiary((prev) => {
            const next = [...prev];
            for (const row of remoteWatched) {
              const existingIdx = next.findIndex((item) => getTmdbId(item) === row.tmdb_id);
              const mapped = {
                id: row.tmdb_id,
                tmdbId: row.tmdb_id,
                name: row.title || 'Untitled',
                title: row.title || 'Untitled',
                year: row.year || undefined,
                rating: row.rating !== null && row.rating !== undefined ? Math.min(5, Math.max(0, Number(row.rating) > 5 ? Number(row.rating) / 2 : Number(row.rating))) : undefined,
                watchedDate: row.watched_date || undefined,
                review: row.review || undefined
              };
              if (existingIdx >= 0) {
                next[existingIdx] = { ...next[existingIdx], ...mapped };
              } else {
                next.unshift(mapped);
              }
            }
            return next;
          });
        }

        if (remoteWatchlist.length > 0) {
          setWatchlist((prev) => {
            const next = [...prev];
            for (const row of remoteWatchlist) {
              const inDiary = diaryRef.current.some((d) => getTmdbId(d) === row.tmdb_id) ||
                remoteWatched.some((w) => w.tmdb_id === row.tmdb_id);
              if (inDiary) continue;
              if (!next.some((w) => getTmdbId(w) === row.tmdb_id)) {
                next.unshift({
                  id: row.tmdb_id,
                  tmdbId: row.tmdb_id,
                  name: row.title || 'Untitled',
                  year: row.year || undefined
                });
              }
            }
            return next;
          });
        }

        // 2. Merge remote progress_seconds into cinefy_continue_watching
        const progressRows = rows.filter((r) => Number(r.progress_seconds) > 0);
        if (progressRows.length > 0) {
          const localCw = readContinueWatching();
          const cwMap = new Map();
          for (const item of localCw) {
            const tid = getTmdbId(item);
            if (tid) cwMap.set(tid, item);
          }
          let changed = false;
          for (const row of progressRows) {
            const existing = cwMap.get(row.tmdb_id);
            const remoteSec = Number(row.progress_seconds) || 0;
            if (!existing || remoteSec > (Number(existing.progressSeconds) || 0)) {
              cwMap.set(row.tmdb_id, {
                ...(existing || {}),
                id: row.tmdb_id,
                title: existing?.title || row.title || 'Untitled',
                release_date: existing?.release_date || (row.year ? `${row.year}-01-01` : ''),
                progressSeconds: remoteSec,
                durationSeconds: existing?.durationSeconds || Math.max(remoteSec + 60, 1),
                updatedAt: row.updated_at || new Date().toISOString()
              });
              changed = true;
            }
          }
          if (changed) {
            try {
              localStorage.setItem('cinefy_continue_watching', JSON.stringify(Array.from(cwMap.values()).slice(0, 20)));
              window.dispatchEvent(new Event('cinefy:continue-watching-updated'));
            } catch {
              // ignore storage errors
            }
          }
        }

        if (libraryModeRef.current === 'empty') {
          setLibraryMode('user');
        }
      }

      // 3. Upsert local user library & continue watching progress to cloud
      const cwList = readContinueWatching();
      const progressByTmdb = new Map();
      for (const cw of cwList) {
        const tid = getTmdbId(cw);
        if (tid) progressByTmdb.set(tid, Number(cw.progressSeconds) || 0);
      }

      const upsertMap = new Map();
      if (libraryModeRef.current !== 'demo') {
        for (const item of watchlistRef.current) {
          const tid = getTmdbId(item);
          const row = tid ? buildLibraryRow(authUser.id, item, 'watchlist', progressByTmdb.get(tid) || 0) : null;
          if (row) upsertMap.set(row.tmdb_id, row);
        }
        for (const item of diaryRef.current) {
          const tid = getTmdbId(item);
          const row = tid ? buildLibraryRow(authUser.id, item, 'watched', progressByTmdb.get(tid) || 0) : null;
          if (row) upsertMap.set(row.tmdb_id, row);
        }
      }
      for (const cw of cwList) {
        const tid = getTmdbId(cw);
        if (tid && !upsertMap.has(tid)) {
          const row = buildLibraryRow(authUser.id, cw, 'watching', cw.progressSeconds || 0);
          if (row) upsertMap.set(row.tmdb_id, row);
        }
      }

      if (upsertMap.size > 0) {
        await upsertRowsToCloud(Array.from(upsertMap.values()));
      }
      if (libraryModeRef.current !== 'demo' && diaryRef.current.length > 0) {
        const diaryEntryRows = diaryRef.current
          .map((item) => buildDiaryEntryRow(authUser.id, item))
          .filter(Boolean);
        if (diaryEntryRows.length > 0) {
          await upsertDiaryEntriesToCloud(diaryEntryRows);
        }
      }
      didSync = true;
    } finally {
      setIsSyncing(false);
      if (didSync) setLastSyncedAt(new Date());
    }
  }, [upsertRowsToCloud, upsertDiaryEntriesToCloud]);

  useEffect(() => {
    if (!supabase) return;
    let active = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      const sessionUser = data?.session?.user || null;
      setUser(sessionUser);
      if (sessionUser && syncedUserIdRef.current !== sessionUser.id) {
        syncedUserIdRef.current = sessionUser.id;
        syncWithCloud(sessionUser);
      }
    });

    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
      const sessionUser = session?.user || null;
      setUser(sessionUser);
      if (sessionUser) {
        if (syncedUserIdRef.current !== sessionUser.id) {
          syncedUserIdRef.current = sessionUser.id;
          syncWithCloud(sessionUser);
        }
      } else {
        syncedUserIdRef.current = null;
      }
    });

    return () => {
      active = false;
      authListener?.subscription?.unsubscribe();
    };
  }, [syncWithCloud]);

  // Debounced auto-sync: push local library changes to Supabase while signed in
  const initialSyncDoneRef = useRef(false);
  useEffect(() => {
    if (!user?.id || !supabase || !collectionsHydrated) return undefined;
    const timer = setTimeout(() => {
      if (initialSyncDoneRef.current) {
        syncWithCloud(user);
      } else {
        initialSyncDoneRef.current = true;
      }
    }, 1500);
    return () => clearTimeout(timer);
  }, [user, diary, watchlist, watchedCatalog, collectionsHydrated, syncWithCloud]);

  // Reset initial-sync guard on sign-out / user change
  useEffect(() => {
    if (!user?.id) initialSyncDoneRef.current = false;
  }, [user]);

  // Sync continue-watching progress updates to cloud when signed in
  useEffect(() => {
    if (!user?.id || !supabase) return;
    const handleContinueWatchingUpdate = (event) => {
      const cwList = readContinueWatching();
      const targetTmdbId = Number(event?.detail?.tmdbId || 0) || null;
      const targets = targetTmdbId
        ? cwList.filter((cw) => getTmdbId(cw) === targetTmdbId)
        : cwList.slice(0, 1);
      const rows = [];
      for (const cw of targets) {
        const tid = getTmdbId(cw);
        if (!tid) continue;
        const inDiary = diaryRef.current.some((d) => getTmdbId(d) === tid);
        const inWatchlist = watchlistRef.current.some((w) => getTmdbId(w) === tid);
        const status = inDiary ? 'watched' : (inWatchlist ? 'watchlist' : 'watching');
        const source = inDiary
          ? diaryRef.current.find((d) => getTmdbId(d) === tid)
          : (inWatchlist ? watchlistRef.current.find((w) => getTmdbId(w) === tid) : cw);
        const row = buildLibraryRow(user.id, source || cw, status, cw.progressSeconds || 0);
        if (row) rows.push(row);
      }
      if (rows.length > 0) {
        upsertRowsToCloud(rows);
      }
    };
    window.addEventListener('cinefy:continue-watching-updated', handleContinueWatchingUpdate);
    return () => window.removeEventListener('cinefy:continue-watching-updated', handleContinueWatchingUpdate);
  }, [user, upsertRowsToCloud]);

  const handleSignInEmail = async (email) => {
    if (!supabase) return { error: { message: 'Supabase is not configured' } };
    return supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: window.location.origin }
    });
  };

  const handleSignInGoogle = async () => {
    if (!supabase) return { error: { message: 'Supabase is not configured' } };
    return supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin }
    });
  };

  const handleSignOut = async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    syncedUserIdRef.current = null;
    setUser(null);
  };

  // Sync QuickLogModal with ?movie=<tmdbId> on initial load and popstate
  useEffect(() => {
    const syncFromUrl = () => {
      const movieParam = new URLSearchParams(window.location.search).get('movie');
      if (movieParam) {
        const parsedId = Number(movieParam) || movieParam;
        setQuickLogFilm({ tmdbId: parsedId, id: parsedId });
        setIsQuickLogOpen(true);
      } else {
        setIsQuickLogOpen(false);
        setQuickLogFilm(null);
      }
    };

    syncFromUrl();
    window.addEventListener('popstate', syncFromUrl);
    return () => window.removeEventListener('popstate', syncFromUrl);
  }, []);

  // Scroll to top when switching tabs
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [currentTab]);

  // Dynamic browser tab title based on active view
  useEffect(() => {
    if (!isQuickLogOpen) {
      document.title = TAB_TITLES[currentTab] || 'Cinefy';
    }
  }, [currentTab, isQuickLogOpen]);

  // Persist collections to IndexedDB whenever they update (localStorage migrated on first load)
  useEffect(() => {
    if (!collectionsHydrated) return;
    persistCollection('cinefy_idb_diary', COLLECTION_KEYS.diary, JSON.stringify(diary));
  }, [diary, collectionsHydrated]);

  useEffect(() => {
    if (!collectionsHydrated) return;
    persistCollection('cinefy_idb_watched_catalog', COLLECTION_KEYS.watchedCatalog, JSON.stringify(watchedCatalog));
  }, [watchedCatalog, collectionsHydrated]);

  const totalWatchedCount = useMemo(() => {
    const seen = new Set();
    for (const item of diary) {
      const name = (item?.name || item?.title || item?.Name || '').trim().toLowerCase();
      if (name) seen.add(`${name}_${item?.year || item?.Year || ''}`);
    }
    for (const item of watchedCatalog) {
      const name = (item?.name || item?.title || item?.Name || '').trim().toLowerCase();
      if (name) seen.add(`${name}_${item?.year || item?.Year || ''}`);
    }
    return seen.size;
  }, [diary, watchedCatalog]);

  useEffect(() => {
    try {
      localStorage.setItem('cinefy_library_mode', libraryMode);
    } catch (e) {
      console.warn("Failed to persist libraryMode to localStorage:", e);
    }
  }, [libraryMode]);

  useEffect(() => {
    if (!collectionsHydrated) return;
    persistCollection('cinefy_idb_watchlist', COLLECTION_KEYS.watchlist, JSON.stringify(watchlist));
  }, [watchlist, collectionsHydrated]);

  // Silent, throttled background TMDB metadata hydration
  const hydratedKeysRef = useRef(new Set());
  useEffect(() => {
    let cancelled = false;

    const getEntryName = (item) => (item?.name || item?.title || item?.Name || '').trim();
    const getEntryYear = (item) => item?.year || item?.Year || '';
    const getEntryKey = (item) => `${getEntryName(item).toLowerCase()}_${getEntryYear(item)}`;

    const needsHydration = (item) => {
      if (!getEntryName(item)) return false;
      const hasGenre = Boolean(item?.genre || item?.Genre || (Array.isArray(item?.genres) && item.genres.length > 0));
      const hasDirector = Boolean(item?.director || item?.Director || (Array.isArray(item?.directors) && item.directors.length > 0));
      const isDefaultRuntime = Number(item?.runtime ?? item?.Runtime) === 115 && !(item?.tmdbId || item?.tmdb_id);
      const needsMetaV2 = (item?.metaVersion || 0) < META_VERSION
        || item?.voteAverage === undefined
        || item?.voteCount === undefined
        || !Array.isArray(item?.originCountries)
        || !item?.originalLanguage;
      return !hasGenre || !hasDirector || isDefaultRuntime || needsMetaV2;
    };

    const mergeMeta = (item, meta) => {
      if (!meta) return item;
      const resolvedYear = item.year || item.Year || meta.year;
      const resolvedDecade = item.decade || item.Decade || (resolvedYear ? `${Math.floor(Number(resolvedYear) / 10) * 10}s` : undefined);
      const currentRuntime = Number(item.runtime ?? item.Runtime);
      const resolvedRuntime = (currentRuntime && currentRuntime !== 115) ? currentRuntime : (meta.runtime || item.runtime);
      const existingDirs = Array.isArray(item.directors) && item.directors.length > 0 ? item.directors : [];
      const metaDirs = Array.isArray(meta.directors) && meta.directors.length > 0 ? meta.directors : [];
      const resolvedDirectors = metaDirs.length > existingDirs.length ? metaDirs : (existingDirs.length > 0 ? existingDirs : undefined);
      const resolvedDirector = resolvedDirectors ? resolvedDirectors.join(', ') : (item.director || item.Director || meta.director || '');
      const next = {
        ...item,
        tmdbId: item.tmdbId || item.tmdb_id || meta.tmdbId || undefined,
        genre: item.genre || item.Genre || meta.genre || 'Cinema',
        genres: (Array.isArray(item.genres) && item.genres.length > 0) ? item.genres : (meta.genres || ['Cinema']),
        director: resolvedDirector,
        directors: resolvedDirectors,
        directorCredits: (Array.isArray(item.directorCredits) && item.directorCredits.length >= (meta.directorCredits?.length || 0)) ? item.directorCredits : (meta.directorCredits || undefined),
        productionCountries: (Array.isArray(item.productionCountries) && item.productionCountries.length > 0) ? item.productionCountries : (meta.productionCountries || undefined),
        originCountries: (Array.isArray(item.originCountries) && item.originCountries.length > 0) ? item.originCountries : (Array.isArray(meta.originCountries) ? meta.originCountries : (meta.originCountry ? [meta.originCountry] : undefined)),
        originCountry: item.originCountry || meta.originCountry || undefined,
        originalLanguage: item.originalLanguage || meta.originalLanguage || undefined,
        spokenLanguages: (Array.isArray(item.spokenLanguages) && item.spokenLanguages.length > 0) ? item.spokenLanguages : (meta.spokenLanguages || undefined),
        voteAverage: item.voteAverage ?? item.vote_average ?? meta.voteAverage,
        voteCount: item.voteCount ?? item.vote_count ?? meta.voteCount,
        metaVersion: META_VERSION,
        runtime: resolvedRuntime,
        poster: item.poster || meta.poster || null,
        backdrop: item.backdrop || meta.backdrop || null,
        year: resolvedYear || item.year,
        decade: resolvedDecade || item.decade
      };
      // Avoid churning state/IndexedDB when the merge produced no new fields
      const keys = Object.keys(next);
      const changed = keys.some((k) => next[k] !== item[k]);
      return changed ? next : item;
    };

    const applyUpdates = (updatesMap) => {
      if (updatesMap.size === 0 || cancelled) return;
      setDiary((prev) => {
        let changed = false;
        const next = prev.map((item) => {
          const meta = updatesMap.get(getEntryKey(item));
          if (!meta || !needsHydration(item)) return item;
          changed = true;
          return mergeMeta(item, meta);
        });
        return changed ? next : prev;
      });
      setWatchlist((prev) => {
        let changed = false;
        const next = prev.map((item) => {
          const meta = updatesMap.get(getEntryKey(item));
          if (!meta || !needsHydration(item)) return item;
          changed = true;
          return mergeMeta(item, meta);
        });
        return changed ? next : prev;
      });
      setWatchedCatalog((prev) => {
        let changed = false;
        const next = prev.map((item) => {
          const meta = updatesMap.get(getEntryKey(item));
          if (!meta || !needsHydration(item)) return item;
          changed = true;
          return mergeMeta(item, meta);
        });
        return changed ? next : prev;
      });
    };

    const candidates = new Map();
    for (const item of [...diary, ...watchlist, ...watchedCatalog]) {
      if (!needsHydration(item)) continue;
      const key = getEntryKey(item);
      if (!hydratedKeysRef.current.has(key) && !candidates.has(key)) {
        candidates.set(key, { name: getEntryName(item), year: getEntryYear(item) });
      }
    }

    if (candidates.size === 0) return undefined;

    // 1. Resolve cached films in 0ms
    const cachedUpdates = new Map();
    const uncached = [];
    for (const [key, info] of candidates.entries()) {
      const cached = getCachedMovieMetadata(info.name, info.year);
      if (cached) {
        hydratedKeysRef.current.add(key);
        cachedUpdates.set(key, cached);
      } else {
        uncached.push([key, info]);
      }
    }
    if (cachedUpdates.size > 0) {
      applyUpdates(cachedUpdates);
    }

    if (uncached.length === 0) {
      setEnrichmentProgress({ done: 0, total: 0 });
      return undefined;
    }

    setEnrichmentProgress({ done: 0, total: uncached.length });

    // 2. Hydrate uncached films in batches of 5 with 600ms delay
    (async () => {
      const BATCH_SIZE = 5;
      let done = 0;
      for (let i = 0; i < uncached.length; i += BATCH_SIZE) {
        if (cancelled) break;
        while (enrichmentPausedRef.current && !cancelled) {
          await new Promise((resolve) => setTimeout(resolve, 400));
        }
        if (cancelled) break;
        const batch = uncached.slice(i, i + BATCH_SIZE);
        const batchUpdates = new Map();
        await Promise.all(
          batch.map(async ([key, info]) => {
            hydratedKeysRef.current.add(key);
            try {
              const meta = await fetchMovieMetadataByName(info.name, info.year);
              if (meta && (meta.tmdbId || meta.director || meta.genre)) {
                batchUpdates.set(key, meta);
              }
            } catch {
              // Ignore individual lookup failures
            }
          })
        );
        done += batch.length;
        setEnrichmentProgress({ done: Math.min(done, uncached.length), total: uncached.length });
        applyUpdates(batchUpdates);
        if (i + BATCH_SIZE < uncached.length && !cancelled) {
          await new Promise((resolve) => setTimeout(resolve, 600));
        }
      }
      if (!cancelled) {
        setEnrichmentProgress({ done: uncached.length, total: uncached.length });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [diary, watchlist, watchedCatalog]);

  // CRUD: Save or Log Film (Supports both editing a specific screening AND logging new rewatches)
  const handleSaveFilm = (filmData, isEditing = false, entryIdToUpdate = null) => {
    const rawR = filmData.rating;
    const numR = rawR !== undefined && rawR !== null && rawR !== '' ? Number(rawR) : undefined;
    const normalizedFilmData = numR !== undefined && Number.isFinite(numR) && numR > 0
      ? { ...filmData, rating: Math.min(5, Math.max(0, numR > 5 ? numR / 2 : numR)) }
      : filmData;
    const existingEntry = isEditing && entryIdToUpdate
      ? diaryRef.current.find(item => item.id === entryIdToUpdate)
      : null;
    const hasBeenLoggedBefore = diaryRef.current.some(item => isSameFilm(item, normalizedFilmData));
    const savedEntry = isEditing && entryIdToUpdate
      ? { ...(existingEntry || {}), ...normalizedFilmData, id: entryIdToUpdate }
      : {
          ...normalizedFilmData,
          id: normalizedFilmData.id && !diaryRef.current.some(p => p.id === normalizedFilmData.id)
            ? normalizedFilmData.id
            : `log_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
          rewatch: normalizedFilmData.rewatch !== undefined ? normalizedFilmData.rewatch : hasBeenLoggedBefore
        };

    setDiary(prev => {
      if (isEditing && entryIdToUpdate) {
        // ONLY update the specific screening entry being edited
        return prev.map(item => item.id === entryIdToUpdate ? { ...item, ...normalizedFilmData, id: entryIdToUpdate } : item);
      }

      return [savedEntry, ...prev];
    });

    // Also remove from watchlist if it was queued there
    setWatchlist(prev => prev.filter(w => !isSameFilm(w, filmData)));

    if (user?.id) {
      const tid = getTmdbId(savedEntry);
      const cw = tid ? readContinueWatching().find((c) => getTmdbId(c) === tid) : null;
      const row = buildLibraryRow(user.id, savedEntry, 'watched', cw?.progressSeconds || 0);
      if (row) upsertRowsToCloud([row]);
      const diaryRow = buildDiaryEntryRow(user.id, savedEntry);
      if (diaryRow) upsertDiaryEntriesToCloud([diaryRow]);
    }

    markActiveSlotCompletedByFilm(filmData, user?.id || null, watchlist);
  };

  // CRUD: Delete a Film Log from Diary (Supports deleting a specific screening by ID)
  const handleDeleteFilm = (filmToDelete, specificEntryId = null) => {
    if (!filmToDelete && !specificEntryId) return;
    const targetFilm = filmToDelete || diary.find(item => item.id === specificEntryId);
    const targetId = specificEntryId || filmToDelete?.id || targetFilm?.id;
    setDiary(prev => {
      if (targetId && prev.some(item => item.id === targetId)) {
        return prev.filter(item => item.id !== targetId);
      }
      return prev.filter(item => !isSameFilm(item, filmToDelete));
    });
    if (user?.id && targetFilm) {
      if (targetId) {
        deleteDiaryEntryFromCloud(user.id, targetId);
      }
      const tid = getTmdbId(targetFilm);
      const hasRemainingScreening = tid
        ? diaryRef.current.some((item) => item.id !== targetId && getTmdbId(item) === tid)
        : false;
      if (tid && !hasRemainingScreening) {
        const stillInWatchlist = watchlistRef.current.some((w) => getTmdbId(w) === tid);
        if (stillInWatchlist) {
          const wItem = watchlistRef.current.find((w) => getTmdbId(w) === tid);
          const row = buildLibraryRow(user.id, wItem, 'watchlist', 0);
          if (row) upsertRowsToCloud([row]);
        } else {
          deleteFromCloud(user.id, tid);
        }
      }
    }
  };

  // Watchlist Toggle Handler
  const handleToggleWatchlist = (film) => {
    if (!film) return;
    const exists = watchlistRef.current.some(w => isSameFilm(w, film));
    const newWatchItem = {
      id: film.id || Date.now(),
      tmdbId: getTmdbId(film) || undefined,
      name: film.name || film.title || film.Name,
      year: film.year || film.Year,
      director: film.director || film.Director || '',
      genre: film.genre || film.Genre || 'Cinema',
      overview: film.overview || film.Overview || '',
      poster: film.poster || film.Poster || film.posterUrl || null
    };
    setWatchlist(prev => {
      if (prev.some(w => isSameFilm(w, film))) {
        return prev.filter(w => !isSameFilm(w, film));
      }
      return [newWatchItem, ...prev];
    });
    if (user?.id) {
      const tid = getTmdbId(film);
      if (tid) {
        if (exists) {
          if (!diaryRef.current.some((d) => getTmdbId(d) === tid)) {
            deleteFromCloud(user.id, tid);
          }
        } else {
          const cw = readContinueWatching().find((c) => getTmdbId(c) === tid);
          const row = buildLibraryRow(user.id, newWatchItem, 'watchlist', cw?.progressSeconds || 0);
          if (row) upsertRowsToCloud([row]);
        }
      }
    }
  };

  const handleDataLoaded = (newDiary, newWatchlist, importedProfile = null, newWatchedOnly = [], addedCount = 0) => {
    const cleanDiary = (newDiary || []).filter((e) => e?.name && e.name.trim().toLowerCase() !== 'untitled');
    const cleanWatchlist = (newWatchlist || []).filter((e) => e?.name && e.name.trim().toLowerCase() !== 'untitled');
    const cleanWatched = (newWatchedOnly || []).filter((e) => e?.name && e.name.trim().toLowerCase() !== 'untitled');
    if (cleanDiary.length > 0) {
      setDiary(cleanDiary);
    }
    if (cleanWatched.length > 0) {
      setWatchedCatalog(cleanWatched);
    }
    if (cleanWatchlist.length > 0) {
      setWatchlist(cleanWatchlist);
    }
    const nowIso = new Date().toISOString();
    setLastImportAt(nowIso);
    setLastImportAdded(Number(addedCount) || 0);
    try {
      localStorage.setItem('cinefy_last_import_at', nowIso);
      localStorage.setItem('cinefy_last_import_added', String(Number(addedCount) || 0));
    } catch {
      // ignore storage errors
    }
    if (importedProfile) {
      try {
        localStorage.setItem('cinefy_letterboxd_profile', JSON.stringify(importedProfile));
      } catch (e) {
        console.warn('Failed to persist Letterboxd profile:', e);
      }
    }
    setLibraryMode('user');

    if (session?.user) {
      const uid = session.user.id;
      const upsertMap = new Map();
      for (const item of cleanWatchlist) {
        const row = buildLibraryRow(uid, item, 'watchlist', 0);
        if (row) upsertMap.set(row.tmdb_id, row);
      }
      for (const item of cleanDiary) {
        const row = buildLibraryRow(uid, item, 'watched', 0);
        if (row) upsertMap.set(row.tmdb_id, row);
      }
      if (upsertMap.size > 0) {
        upsertRowsToCloud(Array.from(upsertMap.values()));
      }
      if (cleanDiary.length > 0) {
        const diaryEntryRows = cleanDiary
          .map((item) => buildDiaryEntryRow(uid, item))
          .filter(Boolean);
        if (diaryEntryRows.length > 0) {
          upsertDiaryEntriesToCloud(diaryEntryRows);
        }
      }
    }
  };

  const handleLoadDemoProfile = async () => {
    try {
      const library = await loadDemoLibrary();
      setDiary(normalizeDemoDiary(library));
      setWatchedCatalog([]);
      setWatchlist(library.watchlist || []);
      setLibraryMode('demo');
    } catch (error) {
      console.error('Failed to load the bundled demo library:', error);
    }
  };

  const handleClearLocalData = () => {
    setDiary([]);
    setWatchedCatalog([]);
    setWatchlist([]);
    setLibraryMode('empty');
    try {
      localStorage.removeItem('cinefy_continue_watching');
      window.dispatchEvent(new Event('cinefy:continue-watching-updated'));
    } catch {
      // ignore storage errors
    }
    clearCollection('cinefy_idb_diary', COLLECTION_KEYS.diary);
    clearCollection('cinefy_idb_watched_catalog', COLLECTION_KEYS.watchedCatalog);
    clearCollection('cinefy_idb_watchlist', COLLECTION_KEYS.watchlist);
  };

  const handleExportBackup = () => {
    const nowIso = new Date().toISOString();
    const payload = {
      diary,
      watchlist,
      exportedAt: nowIso
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cinefy-backup-${nowIso.slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setLastBackupAt(nowIso);
    setLogsSinceBackup(0);
    try {
      localStorage.setItem('cinefy_last_backup_at', nowIso);
      localStorage.setItem('cinefy_logs_since_backup', '0');
    } catch {
      // ignore storage errors
    }
  };

  const handleExportLetterboxd = (sinceDate) => {
    return downloadLetterboxdCsv(diary, undefined, { sinceDate });
  };

  const handleOpenQuickLog = useCallback((film = null) => {
    const activeElement = document.activeElement;
    quickLogReturnFocusRef.current =
      activeElement instanceof HTMLElement && activeElement !== document.body
        ? activeElement
        : null;
    setQuickLogFilm(film);
    setIsQuickLogOpen(true);
  }, []);

  const handleSelectMix = (mix) => {
    setActiveMix(mix);
    setCurrentTab('mixes');
  };

  const handleNavigateWatchlist = (preset = {}) => {
    setWatchlistPreset({ ...preset });
    setCurrentTab('watchlist');
  };

  return (
    <div className="cf-app-shell">
      {/* 1. Cinefy Top Navigation Bar */}
      <CinefyNavbar
        currentTab={currentTab}
        setTab={setCurrentTab}
        onOpenQuickLog={() => handleOpenQuickLog(null)}
        onOpenUpload={() => setIsUploadOpen(true)}
        onLoadDemoProfile={handleLoadDemoProfile}
        onClearLocalData={handleClearLocalData}
        onExportBackup={handleExportBackup}
        onExportLetterboxd={handleExportLetterboxd}
        libraryMode={libraryMode}
        onSelectMovie={(m) => handleOpenQuickLog(m)}
        totalFilms={diary.length}
        watchedCount={totalWatchedCount}
        diaryCount={diary.length}
        watchlistCount={watchlist.length}
        lastBackupAt={lastBackupAt}
        logsSinceBackup={logsSinceBackup}
        lastImportAt={lastImportAt}
        lastImportAdded={lastImportAdded}
        enrichmentProgress={enrichmentProgress}
        enrichmentPaused={enrichmentPaused}
        onToggleEnrichmentPause={() => setEnrichmentPaused((prev) => !prev)}
        user={user}
        isSyncing={isSyncing}
        lastSyncedAt={lastSyncedAt}
        isAuthConfigured={isSupabaseConfigured}
        onSignInEmail={handleSignInEmail}
        onSignInGoogle={handleSignInGoogle}
        onSignOut={handleSignOut}
      />

      {/* 2. Main Centered Cinema Content */}
      <main
        id="main-view-panel"
        className="cf-main-wrapper"
        role="tabpanel"
        aria-label={`Current ${currentTab} view`}
        tabIndex={0}
      >
        <Suspense fallback={
          <div style={{ minHeight: '60vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <div style={{ width: '28px', height: '28px', borderRadius: '50%', border: '3px solid rgba(251,54,64,0.25)', borderTopColor: 'var(--accent-ruby)', animation: 'cf-spin 0.8s linear infinite' }} />
          </div>
        }>
        {currentTab === 'home' && (
          <HomeView
            diary={diary}
            watchlist={watchlist}
            totalWatchedCount={totalWatchedCount}
            libraryMode={libraryMode}
            onOpenUpload={() => setIsUploadOpen(true)}
            onLoadDemoProfile={handleLoadDemoProfile}
            onClearLocalData={handleClearLocalData}
            onSelectMovie={handleOpenQuickLog}
            onSelectMix={handleSelectMix}
            onNavigate={setCurrentTab}
          />
        )}

        {currentTab === 'diary' && (
          <DiaryView
            diary={diary}
            totalWatchedCount={totalWatchedCount}
            onSelectMovie={handleOpenQuickLog}
            onDeleteMovie={handleDeleteFilm}
          />
        )}

        {currentTab === 'rewind' && (
          <RewindView
            diary={diary}
            onSelectMovie={handleOpenQuickLog}
          />
        )}

        {currentTab === 'watchlist' && (
          <WatchlistView
            watchlist={watchlist}
            preset={watchlistPreset}
            diary={[...diary, ...watchedCatalog]}
            userId={user?.id}
            onSelectMovie={handleOpenQuickLog}
            onRemoveFromWatchlist={(film) => {
              setWatchlist(prev => prev.filter(w => !isSameFilm(w, film)));
              if (user?.id) {
                const tid = getTmdbId(film);
                if (tid && !diaryRef.current.some((d) => getTmdbId(d) === tid)) {
                  deleteFromCloud(user.id, tid);
                }
              }
            }}
          />
        )}

        {currentTab === 'discover' && (
          <DiscoveryView onSelectMovie={handleOpenQuickLog} />
        )}

        {currentTab === 'mixes' && (
          <MixesView
            diary={[...diary, ...watchedCatalog]}
            watchlist={watchlist}
            onSelectMovie={handleOpenQuickLog}
            activeMix={activeMix}
          />
        )}

        {currentTab === 'analytics' && (
          <AnalyticsView
            diary={diary}
            watchedCatalog={watchedCatalog}
            watchlist={watchlist}
            onSelectMovie={handleOpenQuickLog}
            onNavigateWatchlist={handleNavigateWatchlist}
          />
        )}
        </Suspense>
      </main>

      {/* Modals */}
      {isQuickLogOpen && (
        <Suspense fallback={<div className="modal-loading" role="status">Loading film log…</div>}>
          <QuickLogModal
            isOpen={isQuickLogOpen}
            initialMovie={quickLogFilm}
            returnFocusRef={quickLogReturnFocusRef}
            diary={diary}
            watchlist={watchlist}
            onClose={() => {
              setIsQuickLogOpen(false);
              const url = new URL(window.location.href);
              if (url.searchParams.has('movie')) {
                url.searchParams.delete('movie');
                window.history.pushState(null, '', url.toString());
              }
            }}
            onSaveFilm={handleSaveFilm}
            onDeleteFilm={handleDeleteFilm}
            onToggleWatchlist={handleToggleWatchlist}
          />
        </Suspense>
      )}

      {isUploadOpen && (
        <Suspense fallback={<div className="modal-loading" role="status">Loading import tools…</div>}>
          <UploadModal
            isOpen={isUploadOpen}
            onClose={() => setIsUploadOpen(false)}
            onDataLoaded={handleDataLoaded}
            onNavigateDiary={() => {
              setIsUploadOpen(false);
              setActiveView('diary');
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
