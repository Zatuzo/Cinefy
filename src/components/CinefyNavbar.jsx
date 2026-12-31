// src/components/CinefyNavbar.jsx
import React, { useState, useEffect, useRef } from 'react';
import { MotionConfig, motion } from 'framer-motion';
import {
  Search,
  Compass,
  Plus,
  Star,
  Sparkles,
  Disc3,
  BarChart2,
  Calendar,
  Film,
  Upload,
  Bookmark,
  X,
  LogIn,
  LogOut,
  Cloud,
  Download,
  Pause,
  Play,
  Smartphone
} from 'lucide-react';
import {
  searchTMDbMovies,
  FALLBACK_WATCH_REGIONS,
  fetchWatchProviderRegions,
  getSavedWatchRegion,
  normalizeWatchRegion
} from '../services/tmdb';
import PosterImage from './PosterImage';

function formatRelativeBackup(iso) {
  if (!iso) return 'never';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'never';
  const diffDays = Math.floor((Date.now() - date.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays <= 0) return 'today';
  if (diffDays === 1) return 'yesterday';
  if (diffDays < 30) return `${diffDays}d ago`;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function formatShortDate(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export default function CinefyNavbar({
  currentTab,
  setTab,
  onOpenQuickLog,
  onOpenUpload,
  onLoadDemoProfile,
  onClearLocalData,
  onExportBackup,
  onExportLetterboxd,
  libraryMode = 'demo',
  onSelectMovie,
  totalFilms = 0,
  watchedCount = 0,
  diaryCount = 0,
  watchlistCount = 0,
  lastBackupAt = null,
  logsSinceBackup = 0,
  lastImportAt = null,
  lastImportAdded = 0,
  enrichmentProgress = null,
  enrichmentPaused = false,
  onToggleEnrichmentPause,
  user = null,
  isSyncing = false,
  lastSyncedAt = null,
  isAuthConfigured = false,
  onSignInEmail,
  onSignInGoogle,
  onSignOut
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [isSearching, setIsSearching] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [showAuthForm, setShowAuthForm] = useState(false);
  const [authEmail, setAuthEmail] = useState('');
  const [authStatus, setAuthStatus] = useState('');
  const [isAuthSubmitting, setIsAuthSubmitting] = useState(false);
  const [confirmClearArmed, setConfirmClearArmed] = useState(false);
  const [watchRegion, setWatchRegion] = useState(() => getSavedWatchRegion());
  const [regions, setRegions] = useState(FALLBACK_WATCH_REGIONS);
  const [regionQuery, setRegionQuery] = useState('');
  const [isRegionOpen, setIsRegionOpen] = useState(false);
  const [exportSinceDate, setExportSinceDate] = useState('');
  const [exportSizeWarning, setExportSizeWarning] = useState(false);
  const [installPrompt, setInstallPrompt] = useState(null);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    fetchWatchProviderRegions({ signal: controller.signal }).then((list) => {
      if (active && Array.isArray(list) && list.length > 0) {
        setRegions(list);
      }
    }).catch((err) => {
      if (active) console.error('TMDb watch regions request failed:', err);
    });
    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  useEffect(() => {
    const onBeforeInstall = (e) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    const onAppInstalled = () => setInstallPrompt(null);
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  useEffect(() => {
    if (!isProfileOpen) {
      setConfirmClearArmed(false);
      setIsRegionOpen(false);
    }
  }, [isProfileOpen]);

  useEffect(() => {
    if (!confirmClearArmed) return;
    const timer = setTimeout(() => setConfirmClearArmed(false), 8000);
    return () => clearTimeout(timer);
  }, [confirmClearArmed]);

  const searchInputRef = useRef(null);
  const searchModalRef = useRef(null);
  const profileDropdownRef = useRef(null);
  const profileMenuRef = useRef(null);
  const mobileProfileRef = useRef(null);

  const openSearchModal = () => {
    setIsSearchOpen(true);
    setIsProfileOpen(false);
    setTimeout(() => searchInputRef.current?.focus(), 20);
  };

  // Global Keyboard Shortcuts: ⌘K or / to search, Escape to close
  useEffect(() => {
    function handleKeyDown(e) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        openSearchModal();
      } else if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault();
        openSearchModal();
      } else if (e.key === 'Escape') {
        setIsSearchOpen(false);
        setIsProfileOpen(false);
        searchInputRef.current?.blur();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Debounced search
  useEffect(() => {
    if (!isSearchOpen || !searchQuery.trim()) {
      setSearchResults([]);
      setIsSearching(false);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setIsSearching(true);
      try {
        const results = await searchTMDbMovies(searchQuery, { signal: controller.signal });
        if (!controller.signal.aborted) setSearchResults(results);
      } catch (err) {
        if (!controller.signal.aborted) console.error('TMDb search request failed:', err);
      } finally {
        if (!controller.signal.aborted) setIsSearching(false);
      }
    }, 250);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery, isSearchOpen, currentTab]);

  // Click outside listener
  useEffect(() => {
    function handleClickOutside(e) {
      const inProfileTrigger =
        (profileDropdownRef.current && profileDropdownRef.current.contains(e.target)) ||
        (mobileProfileRef.current && mobileProfileRef.current.contains(e.target));
      const inProfileMenu = profileMenuRef.current && profileMenuRef.current.contains(e.target);
      if (!inProfileTrigger && !inProfileMenu) {
        setIsProfileOpen(false);
      }
      if (isSearchOpen && searchModalRef.current && !searchModalRef.current.contains(e.target)) {
        setIsSearchOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isSearchOpen]);

  useEffect(() => {
    if (!isSearchOpen) return undefined;

    const previouslyFocusedElement = document.activeElement;
    searchInputRef.current?.focus();
    const handleDialogKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setIsSearchOpen(false);
        return;
      }
      if (event.key !== 'Tab') return;

      const focusableElements = Array.from(
        searchModalRef.current?.querySelectorAll(
          'button:not(:disabled), input:not(:disabled), [tabindex]:not([tabindex="-1"])'
        ) || []
      ).filter((element) => element.getClientRects().length > 0);
      if (focusableElements.length === 0) return;

      const first = focusableElements[0];
      const last = focusableElements[focusableElements.length - 1];
      const focusIsOutsideDialog = !searchModalRef.current?.contains(document.activeElement);
      const focusIsOnDialog = document.activeElement === searchModalRef.current;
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
  }, [isSearchOpen]);

  const navLinks = [
    { id: 'home', label: 'Home', icon: Film },
    { id: 'discover', label: 'Discover', icon: Compass },
    { id: 'diary', label: 'Diary', icon: Calendar },
    { id: 'watchlist', label: 'Watchlist', icon: Bookmark },
    { id: 'mixes', label: 'Mixes', icon: Disc3 },
    { id: 'analytics', label: 'Analytics', icon: BarChart2 },
    { id: 'rewind', label: 'Rewind', icon: Sparkles }
  ];
  const handleTabListKeyDown = (event) => {
    const orientation = event.currentTarget.getAttribute('aria-orientation');
    const tabs = Array.from(event.currentTarget.querySelectorAll('[role="tab"]'));
    const currentIndex = tabs.indexOf(event.target);
    if (currentIndex < 0) return;

    let nextIndex = null;
    if (event.key === 'Home') nextIndex = 0;
    if (event.key === 'End') nextIndex = tabs.length - 1;
    if (orientation === 'vertical' && event.key === 'ArrowDown') {
      nextIndex = (currentIndex + 1) % tabs.length;
    } else if (orientation === 'vertical' && event.key === 'ArrowUp') {
      nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
    } else if (orientation === 'horizontal' && event.key === 'ArrowRight') {
      nextIndex = (currentIndex + 1) % tabs.length;
    } else if (orientation === 'horizontal' && event.key === 'ArrowLeft') {
      nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
    }

    if (nextIndex === null) return;
    event.preventDefault();
    tabs[nextIndex].focus();
    tabs[nextIndex].click();
  };
  const backupAgeDays = lastBackupAt
    ? Math.floor((Date.now() - new Date(lastBackupAt).getTime()) / (1000 * 60 * 60 * 24))
    : Infinity;
  const isBackupOverdue = !lastBackupAt || backupAgeDays >= 7 || logsSinceBackup >= 25;
  const selectedRegionObj = regions.find((r) => r.iso_3166_1 === watchRegion);
  const filteredRegions = regions.filter((r) => {
    const q = regionQuery.trim().toLowerCase();
    if (!q) return true;
    return r.english_name.toLowerCase().includes(q) || r.iso_3166_1.toLowerCase().includes(q);
  });
  const effectiveDiaryCount = diaryCount || totalFilms;
  const effectiveWatchedCount = watchedCount || effectiveDiaryCount;
  const isEnriching = enrichmentProgress && enrichmentProgress.total > 0 && enrichmentProgress.done < enrichmentProgress.total;

  const profileMenu = isProfileOpen && (
              <div id="cf-profile-menu" className="cf-profile-menu" ref={profileMenuRef} role="region" aria-label="Profile and library settings">
                <div className="cf-profile-header">
                  <div style={{ fontWeight: '800', fontSize: '14px', color: '#fff', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {user?.user_metadata?.full_name || user?.email || (libraryMode === 'demo' ? 'Demo Profile' : 'Guest Curator')}
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                    {user ? (
                      <>
                        <Cloud size={11} style={{ color: '#4ade80' }} />
                        <span>{isSyncing ? 'Syncing…' : (lastSyncedAt ? `Synced · ${lastSyncedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : 'Synced')}</span>
                      </>
                    ) : (
                      <span>{libraryMode === 'demo' ? 'Demo Profile' : 'Not signed in (Local storage)'}</span>
                    )}
                  </div>
                </div>
                <div style={{ padding: '4px 8px 6px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                  <span
                    style={{
                      fontSize: '12px',
                      fontWeight: 600,
                      color: 'var(--text-primary)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap'
                    }}
                  >
                    {user?.user_metadata?.full_name || user?.email || 'Local Library'}
                  </span>
                  {user ? (
                    <span
                      style={{
                        fontSize: '10px',
                        fontWeight: 600,
                        padding: '2px 6px',
                        borderRadius: '999px',
                        flexShrink: 0,
                        background: 'rgba(74, 222, 128, 0.14)',
                        color: '#4ade80',
                        border: '1px solid rgba(74, 222, 128, 0.28)'
                      }}
                    >
                      {isSyncing ? 'Syncing…' : 'Synced'}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setShowAuthForm((prev) => !prev);
                        setAuthStatus('');
                      }}
                      style={{
                        fontSize: '10px',
                        fontWeight: 600,
                        padding: '2px 6px',
                        borderRadius: '999px',
                        flexShrink: 0,
                        background: 'rgba(255, 255, 255, 0.08)',
                        color: 'var(--text-secondary)',
                        border: '1px solid rgba(255, 255, 255, 0.16)',
                        cursor: 'pointer'
                      }}
                    >
                      Local only
                    </button>
                  )}
                </div>
                <div style={{ padding: '0 8px 6px', display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '6px', fontSize: '11px', color: 'var(--text-muted)' }}>
                  <span>Watched <strong style={{ color: 'var(--text-primary)' }}>{effectiveWatchedCount}</strong></span>
                  <span>·</span>
                  <span>Diary <strong style={{ color: 'var(--text-primary)' }}>{effectiveDiaryCount}</strong></span>
                  <span>·</span>
                  <span>Watchlist <strong style={{ color: 'var(--text-primary)' }}>{watchlistCount}</strong></span>
                </div>
                {isEnriching && (
                  <div style={{ margin: '0 4px 6px', padding: '5px 8px', borderRadius: '6px', background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', fontSize: '11px', color: 'var(--text-secondary)' }}>
                    <span>Enriching metadata {enrichmentProgress.done}/{enrichmentProgress.total}</span>
                    {onToggleEnrichmentPause && (
                      <button
                        type="button"
                        onClick={onToggleEnrichmentPause}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', padding: '2px 6px', borderRadius: '4px', border: '1px solid rgba(255,255,255,0.14)', background: 'transparent', color: '#fff', fontSize: '10px', fontWeight: 600, cursor: 'pointer' }}
                      >
                        {enrichmentPaused ? <Play size={10} /> : <Pause size={10} />}
                        <span>{enrichmentPaused ? 'Resume' : 'Pause'}</span>
                      </button>
                    )}
                  </div>
                )}
                <div className="cf-menu-divider" />
                {!user ? (
                  <>
                    <div style={{ padding: '2px 4px 4px' }}>
                      <button
                        type="button"
                        className="btn-primary"
                        style={{ width: '100%', justifyContent: 'center', display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '8px 12px', fontSize: '12.5px', fontWeight: 700 }}
                        onClick={() => {
                          setShowAuthForm((prev) => !prev);
                          setAuthStatus('');
                        }}
                      >
                        <LogIn size={14} />
                        <span>Sign in to Sync</span>
                      </button>
                    </div>
                    {showAuthForm && (
                      <div style={{ padding: '6px 8px 8px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        {!isAuthConfigured ? (
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)', lineHeight: 1.35 }}>
                            Cloud sync unavailable in this environment (using local storage).
                          </div>
                        ) : (
                          <>
                            <form
                              onSubmit={async (e) => {
                                e.preventDefault();
                                if (!authEmail.trim() || !onSignInEmail) return;
                                setIsAuthSubmitting(true);
                                setAuthStatus('');
                                const res = await onSignInEmail(authEmail.trim());
                                setIsAuthSubmitting(false);
                                if (res?.error) {
                                  setAuthStatus(res.error.message || 'Sign-in failed');
                                } else {
                                  setAuthStatus('Magic link sent! Check your email.');
                                }
                              }}
                              style={{ display: 'flex', gap: '4px' }}
                            >
                              <input
                                type="email"
                                required
                                value={authEmail}
                                onChange={(e) => setAuthEmail(e.target.value)}
                                placeholder="you@example.com"
                                style={{
                                  flex: 1,
                                  minWidth: 0,
                                  padding: '5px 8px',
                                  borderRadius: '4px',
                                  border: '1px solid rgba(255,255,255,0.14)',
                                  background: 'rgba(255,255,255,0.06)',
                                  color: '#fff',
                                  fontSize: '12px'
                                }}
                              />
                              <button
                                type="submit"
                                disabled={isAuthSubmitting}
                                style={{
                                  padding: '5px 8px',
                                  borderRadius: '4px',
                                  border: 'none',
                                  background: 'var(--accent-ruby)',
                                  color: '#fff',
                                  fontSize: '11px',
                                  fontWeight: 600,
                                  cursor: 'pointer'
                                }}
                              >
                                {isAuthSubmitting ? '...' : 'Link'}
                              </button>
                            </form>
                            <button
                              type="button"
                              className="cf-menu-btn"
                              disabled={isAuthSubmitting}
                              onClick={async () => {
                                if (!onSignInGoogle) return;
                                setIsAuthSubmitting(true);
                                const res = await onSignInGoogle();
                                setIsAuthSubmitting(false);
                                if (res?.error) setAuthStatus(res.error.message || 'OAuth failed');
                              }}
                              style={{ justifyContent: 'center', background: 'rgba(255,255,255,0.06)' }}
                            >
                              <span>Continue with Google</span>
                            </button>
                            {authStatus && (
                              <div style={{ fontSize: '11px', color: authStatus.includes('sent') ? '#4ade80' : '#f87171', lineHeight: 1.3 }}>
                                {authStatus}
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    )}
                    <div className="cf-menu-divider" />
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      className="cf-menu-btn"
                      onClick={async () => {
                        if (onSignOut) await onSignOut();
                        setIsProfileOpen(false);
                      }}
                    >
                      <LogOut size={14} style={{ color: 'var(--text-secondary)' }} />
                      <span>Sign out</span>
                    </button>
                    <div className="cf-menu-divider" />
                  </>
                )}
                <div style={{ padding: '4px 8px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                    <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-secondary)' }}>
                      Watch Region
                    </span>
                    <button
                      type="button"
                      title={selectedRegionObj ? `${selectedRegionObj.iso_3166_1} · ${selectedRegionObj.english_name}` : watchRegion}
                      onClick={() => setIsRegionOpen((prev) => !prev)}
                      style={{
                        padding: '3px 10px',
                        borderRadius: '6px',
                        border: '1px solid rgba(255, 255, 255, 0.14)',
                        background: 'rgba(255, 255, 255, 0.06)',
                        color: '#fff',
                        fontSize: '11px',
                        fontWeight: 700,
                        cursor: 'pointer',
                        flexShrink: 0,
                        whiteSpace: 'nowrap'
                      }}
                    >
                      {watchRegion}
                    </button>
                  </div>
                  <div style={{ fontSize: '10px', color: 'var(--text-muted)', opacity: 0.75 }}>
                    for streaming availability
                  </div>
                  {isRegionOpen && (
                    <div style={{ marginTop: '4px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      <input
                        type="text"
                        value={regionQuery}
                        onChange={(e) => setRegionQuery(e.target.value)}
                        placeholder="Search country..."
                        autoFocus
                        style={{
                          width: '100%',
                          padding: '5px 8px',
                          borderRadius: '6px',
                          border: '1px solid rgba(255,255,255,0.14)',
                          background: 'rgba(255,255,255,0.06)',
                          color: '#fff',
                          fontSize: '11px'
                        }}
                      />
                      <div style={{ maxHeight: '140px', overflowY: 'auto', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '6px', background: '#0e141e' }}>
                        {filteredRegions.map((r) => {
                          const active = watchRegion === r.iso_3166_1;
                          return (
                            <button
                              key={r.iso_3166_1}
                              type="button"
                              onClick={() => {
                                const code = normalizeWatchRegion(r.iso_3166_1);
                                setWatchRegion(code);
                                setIsRegionOpen(false);
                                setRegionQuery('');
                                try {
                                  localStorage.setItem('cinefy_region', code);
                                } catch {
                                  // ignore storage errors
                                }
                              }}
                              style={{
                                width: '100%',
                                textAlign: 'left',
                                padding: '5px 8px',
                                border: 'none',
                                background: active ? 'rgba(225, 29, 72, 0.2)' : 'transparent',
                                color: active ? '#fff' : 'var(--text-secondary)',
                                fontSize: '11px',
                                cursor: 'pointer'
                              }}
                            >
                              {r.english_name} ({r.iso_3166_1})
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
                <div className="cf-menu-divider" />
                <div style={{ padding: '2px 8px 4px', fontSize: '10px', fontWeight: 700, letterSpacing: '0.08em', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                  DATA
                </div>
                <button className="cf-menu-btn" onClick={() => { onOpenUpload(); setIsProfileOpen(false); }}>
                  <Upload size={14} style={{ color: 'var(--text-secondary)' }} />
                  <span>Import Letterboxd Data</span>
                </button>
                {lastImportAt && (
                  <div style={{ padding: '0 8px 4px 32px', fontSize: '10px', color: 'var(--text-muted)' }}>
                    Last import: {formatShortDate(lastImportAt)}{lastImportAdded > 0 ? ` · +${lastImportAdded} new` : ''}
                  </div>
                )}
                {onExportLetterboxd && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                    <button
                      className="cf-menu-btn"
                      onClick={() => {
                        const result = onExportLetterboxd(exportSinceDate || undefined);
                        if (result?.exceedsLimit) {
                          setExportSizeWarning(true);
                        } else {
                          setExportSizeWarning(false);
                          setIsProfileOpen(false);
                        }
                      }}
                    >
                      <Download size={14} style={{ color: 'var(--text-secondary)' }} />
                      <span>Export Letterboxd CSV</span>
                    </button>
                    <div style={{ padding: '0 8px 4px 32px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <label htmlFor="cf-export-since" style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Since</label>
                      <input
                        id="cf-export-since"
                        type="date"
                        value={exportSinceDate}
                        onChange={(e) => {
                          setExportSinceDate(e.target.value);
                          setExportSizeWarning(false);
                        }}
                        style={{
                          flex: 1,
                          minWidth: 0,
                          padding: '2px 4px',
                          borderRadius: '4px',
                          border: '1px solid rgba(255,255,255,0.12)',
                          background: 'rgba(255,255,255,0.05)',
                          color: 'var(--text-secondary)',
                          fontSize: '10px'
                        }}
                      />
                    </div>
                    {exportSizeWarning && (
                      <div style={{ padding: '2px 8px 4px 32px', fontSize: '10px', color: '#f59e0b', lineHeight: 1.3 }}>
                        CSV exceeds 1 MB (Letterboxd limit). Narrow the date range.
                      </div>
                    )}
                  </div>
                )}
                {onExportBackup && (
                  <>
                    <button className="cf-menu-btn" onClick={() => { onExportBackup(); setIsProfileOpen(false); }}>
                      <Download size={14} style={{ color: 'var(--text-secondary)' }} />
                      <span>Export Backup (JSON)</span>
                    </button>
                    <div style={{ padding: '0 8px 4px 32px', fontSize: '10px', color: isBackupOverdue ? '#f59e0b' : 'var(--text-muted)' }}>
                      Last backup: {formatRelativeBackup(lastBackupAt)}
                      {logsSinceBackup > 0 ? ` · ${logsSinceBackup} new` : ''}
                    </div>
                  </>
                )}
                {onLoadDemoProfile && !user && effectiveDiaryCount === 0 && libraryMode !== 'demo' && (
                  <button className="cf-menu-btn" onClick={() => { onLoadDemoProfile(); setIsProfileOpen(false); }}>
                    <Sparkles size={14} style={{ color: 'var(--text-secondary)' }} />
                    <span>Load Demo Profile</span>
                  </button>
                )}
                {installPrompt && (
                  <button
                    type="button"
                    className="cf-menu-btn"
                    onClick={async () => {
                      installPrompt.prompt();
                      await installPrompt.userChoice;
                      setInstallPrompt(null);
                    }}
                  >
                    <Smartphone size={14} style={{ color: 'var(--text-secondary)' }} />
                    <span>Install app</span>
                  </button>
                )}
                {onClearLocalData && (
                  <>
                    <div className="cf-menu-divider" />
                    <button
                      className="cf-menu-btn"
                      onClick={() => setConfirmClearArmed(true)}
                    >
                      <X size={14} style={{ color: '#f87171' }} />
                      <span style={{ color: '#f87171' }}>Clear Local Data</span>
                    </button>
                    {confirmClearArmed && (
                      <div style={{ padding: '4px 8px 8px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        {onExportBackup && (
                          <button
                            type="button"
                            className="cf-menu-btn"
                            onClick={() => { onExportBackup(); setIsProfileOpen(false); }}
                            style={{ justifyContent: 'center' }}
                          >
                            <Download size={14} style={{ color: 'var(--text-secondary)' }} />
                            <span>Export Backup First</span>
                          </button>
                        )}
                        <button
                          type="button"
                          className="cf-menu-btn"
                          onClick={() => {
                            setConfirmClearArmed(false);
                            onClearLocalData();
                            setIsProfileOpen(false);
                          }}
                          style={{ justifyContent: 'center', background: 'rgba(248, 113, 113, 0.08)' }}
                        >
                          <X size={14} style={{ color: '#f87171' }} />
                          <span style={{ color: '#f87171', fontWeight: 700 }}>Confirm Delete</span>
                        </button>
                      </div>
                    )}
                  </>
                )}
                <div style={{ padding: '6px 8px 0', fontSize: '10px', color: 'var(--text-muted)', opacity: 0.6, textAlign: 'center' }}>
                  Cinefy · v1.0
                </div>
              </div>
            );


  return (
    <MotionConfig reducedMotion="user">
    <>
      <aside className="cf-rail" aria-label="Primary Navigation">
        {/* Top: Cinefy Logo + Search Trigger */}
        <div className="cf-rail-top">
          <button
            type="button"
            className="cf-brand-group"
            onClick={() => setTab('home')}
            title="Cinefy Home"
          >
            <div className="cf-logo-mark">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path d="M12 2L2 7L12 12L22 7L12 2Z" fill="url(#cf-grad-1)" />
                <path d="M2 17L12 22L22 17" stroke="url(#cf-grad-2)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M2 12L12 17L22 12" stroke="url(#cf-grad-1)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                <defs>
                  <linearGradient id="cf-grad-1" x1="2" y1="2" x2="22" y2="17" gradientUnits="userSpaceOnUse">
                    <stop stopColor="#FB3640" />
                    <stop offset="1" stopColor="#ff525b" />
                  </linearGradient>
                  <linearGradient id="cf-grad-2" x1="2" y1="12" x2="22" y2="22" gradientUnits="userSpaceOnUse">
                    <stop stopColor="#FB3640" />
                    <stop offset="1" stopColor="#b91c1c" />
                  </linearGradient>
                </defs>
              </svg>
            </div>
          </button>

          <button
            type="button"
            className="cf-rail-log-btn"
            onClick={() => onOpenQuickLog(null)}
            title="Log Film"
            aria-label="Log Film"
          >
            <Plus size={18} strokeWidth={2.8} />
            <span className="cf-rail-log-label">Log</span>
          </button>

          <button
            type="button"
            className={`cf-rail-item cf-rail-search-btn ${isSearchOpen ? 'active' : ''}`}
            onClick={openSearchModal}
            title="Search Films (⌘K)"
            aria-label="Search Films (⌘K)"
          >
            <Search size={19} strokeWidth={2} />
            <span className="cf-rail-label">⌘K</span>
          </button>
        </div>

        {/* Middle: Vertical Icon + Label Nav Items */}
        <nav
          className="cf-rail-nav"
          role="tablist"
          aria-label="Primary views"
          aria-orientation="vertical"
          onKeyDown={handleTabListKeyDown}
        >
          {navLinks.map((link) => {
            const isActive = currentTab === link.id;
            const Icon = link.icon;

            return (
              <button
                key={link.id}
                id={`cf-desktop-tab-${link.id}`}
                type="button"
                className={`cf-rail-item ${isActive ? 'active' : ''}`}
                onClick={() => setTab(link.id)}
                aria-label={link.label}
                role="tab"
                aria-selected={isActive}
                aria-controls="main-view-panel"
                tabIndex={isActive ? 0 : -1}
                title={link.label}
              >
                {isActive && (
                  <motion.div
                    layoutId="cf-rail-active-pill"
                    className="cf-rail-active-bg"
                    transition={{ type: 'spring', stiffness: 500, damping: 35 }}
                  />
                )}
                <Icon size={19} strokeWidth={isActive ? 2.3 : 1.75} className="cf-rail-icon" />
                <span className="cf-rail-label">{link.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Bottom: User Avatar */}
        <div className="cf-rail-bottom">
          <div className="cf-profile-item" ref={profileDropdownRef}>
            <button
              type="button"
              className={`cf-profile-btn ${isProfileOpen ? 'active' : ''}`}
              onClick={() => setIsProfileOpen(!isProfileOpen)}
              title={user ? (user.user_metadata?.full_name || user.email || 'User Profile') : (libraryMode === 'demo' ? 'Demo Profile' : 'Guest Curator')}
              aria-label="User Profile"
              aria-expanded={isProfileOpen}
              aria-controls={isProfileOpen ? 'cf-profile-menu' : undefined}
            >
              <div className="cf-avatar">
                <span>{user?.email ? user.email[0].toUpperCase() : (libraryMode === 'demo' ? 'D' : 'G')}</span>
              </div>
            </button>

          </div>
        </div>
      </aside>

      {/* Mobile Bottom Tab Bar (≤768px) */}
      <nav className="cf-mobile-tabs" aria-label="Mobile Navigation">
        <div
          className="cf-mobile-tab-list"
          role="tablist"
          aria-label="Primary views"
          aria-orientation="horizontal"
          onKeyDown={handleTabListKeyDown}
        >
        {navLinks.map((link) => {
          const isActive = currentTab === link.id;
          const Icon = link.icon;
          return (
            <button
              key={link.id}
              id={`cf-mobile-tab-${link.id}`}
              type="button"
              className={`cf-mobile-tab ${isActive ? 'active' : ''}`}
              onClick={() => setTab(link.id)}
              aria-label={link.label}
              role="tab"
              aria-selected={isActive}
              aria-controls="main-view-panel"
              tabIndex={isActive ? 0 : -1}
            >
              <Icon size={19} strokeWidth={isActive ? 2.3 : 1.75} />
              <span>{link.label}</span>
            </button>
          );
        })}
        </div>
        <button
          type="button"
          className="cf-mobile-tab cf-mobile-tab-log"
          onClick={() => onOpenQuickLog(null)}
          aria-label="Log Film"
          title="Log Film"
        >
          <Plus size={20} strokeWidth={2.8} />
        </button>
        <div className="cf-mobile-tab-profile" ref={mobileProfileRef}>
          <button
            type="button"
            className={`cf-mobile-tab cf-mobile-tab-avatar ${isProfileOpen ? 'active' : ''}`}
            onClick={() => setIsProfileOpen(!isProfileOpen)}
            aria-label="User Profile"
            aria-expanded={isProfileOpen}
            aria-controls={isProfileOpen ? 'cf-profile-menu' : undefined}
          >
            <div className="cf-avatar cf-avatar-sm">
              <span>{user?.email ? user.email[0].toUpperCase() : (libraryMode === 'demo' ? 'D' : 'G')}</span>
            </div>
          </button>
        </div>
      </nav>
      {profileMenu}

      {/* Cmd+K Global Search Modal */}
      {isSearchOpen && (
        <div className="cf-search-modal-backdrop">
          <div
            className="cf-search-modal"
            ref={searchModalRef}
            role="dialog"
            aria-modal="true"
            aria-label="Search films"
            tabIndex={-1}
          >
            <div className="cf-search-modal-input-row">
              <Search size={16} className="cf-search-modal-icon" />
              <input
                ref={searchInputRef}
                type="text"
                placeholder="Search TMDb films... (⌘K)"
                className="cf-search-modal-input"
                aria-label="Search TMDb films"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              <button
                type="button"
                className="cf-search-modal-close"
                onClick={() => setIsSearchOpen(false)}
                aria-label="Close Search"
              >
                <X size={16} />
              </button>
            </div>

            <div className="cf-search-modal-results">
              {!searchQuery.trim() ? (
                <div className="cf-search-empty">Type a film title to search TMDb...</div>
              ) : isSearching ? (
                <div className="cf-search-empty">Searching TMDb catalog...</div>
              ) : searchResults.length === 0 ? (
                <div className="cf-search-empty">No films found for "{searchQuery}"</div>
              ) : (
                searchResults.map((movie) => (
                  <button
                    type="button"
                    key={movie.id}
                    className="cf-search-result-item"
                    aria-label={`Open ${movie.title}${movie.year ? ` (${movie.year})` : ''}`}
                    style={{ width: '100%', border: 0, background: 'transparent', color: 'inherit', font: 'inherit', textAlign: 'left' }}
                    onClick={() => {
                      onSelectMovie({
                        id: movie.id,
                        tmdbId: movie.id,
                        name: movie.title,
                        title: movie.title,
                        year: movie.year,
                        poster: movie.posterUrl,
                        rating: movie.rating ? movie.rating / 2 : 4.0,
                        overview: movie.overview,
                        director: ''
                      });
                      setIsSearchOpen(false);
                      setSearchQuery('');
                    }}
                  >
                    <div style={{ width: '36px', height: '52px', borderRadius: '3px', overflow: 'hidden', flexShrink: 0, background: '#0a0d14' }}>
                      <PosterImage
                        src={movie.posterUrl}
                        name={movie.title}
                        year={movie.year}
                      />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="cf-result-title">{movie.title}</div>
                      <div className="cf-result-meta">
                        <span>{movie.year || 'N/A'}</span>
                        {movie.rating > 0 && (
                          <>
                            <span>•</span>
                            <span style={{ color: 'var(--accent-gold)', display: 'inline-flex', alignItems: 'center', gap: '2px' }}>
                              <Star size={10} fill="currentColor" /> {movie.rating.toFixed(1)}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </>
    </MotionConfig>
  );
}
