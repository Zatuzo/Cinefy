// src/components/CinefyNavbar.jsx
import React, { useState, useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import {
  Search,
  Plus,
  Star,
  Sparkles,
  Disc3,
  Compass,
  BarChart2,
  Calendar,
  Film,
  Upload,
  Bookmark,
  X,
  LogIn,
  LogOut,
  Cloud,
  Download
} from 'lucide-react';
import { searchTMDbMovies } from '../services/tmdb';
import PosterImage from './PosterImage';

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
  watchlistCount = 0,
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
  const [watchRegion, setWatchRegion] = useState(() => {
    try {
      return localStorage.getItem('cinefy_region') || 'ID';
    } catch {
      return 'ID';
    }
  });

  useEffect(() => {
    if (!isProfileOpen) setConfirmClearArmed(false);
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
    if (!searchQuery.trim()) {
      setSearchResults([]);
      return;
    }

    const timer = setTimeout(async () => {
      setIsSearching(true);
      const results = await searchTMDbMovies(searchQuery);
      setSearchResults(results);
      setIsSearching(false);
    }, 250);

    return () => clearTimeout(timer);
  }, [searchQuery]);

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

  const navLinks = [
    { id: 'home', label: 'Home', icon: Film },
    { id: 'diary', label: 'Diary', icon: Calendar },
    { id: 'watchlist', label: 'Watchlist', icon: Bookmark },
    { id: 'mixes', label: 'Mixes', icon: Disc3 },
    { id: 'analytics', label: 'Analytics', icon: BarChart2 },
    { id: 'rewind', label: 'Rewind', icon: Sparkles }
  ];
  const profileMenu = isProfileOpen && (
              <div className="cf-profile-menu" ref={profileMenuRef}>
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
                  <span
                    style={{
                      fontSize: '10px',
                      fontWeight: 600,
                      padding: '2px 6px',
                      borderRadius: '999px',
                      flexShrink: 0,
                      background: user ? 'rgba(74, 222, 128, 0.14)' : 'rgba(255, 255, 255, 0.08)',
                      color: user ? '#4ade80' : 'var(--text-muted)',
                      border: `1px solid ${user ? 'rgba(74, 222, 128, 0.28)' : 'rgba(255, 255, 255, 0.12)'}`
                    }}
                  >
                    {user ? (isSyncing ? 'Syncing…' : 'Synced') : 'Local only'}
                  </span>
                </div>
                <div style={{ padding: '0 8px 6px', display: 'flex', alignItems: 'center', gap: '10px', fontSize: '11px', color: 'var(--text-muted)' }}>
                  <span>Logged <strong style={{ color: 'var(--text-primary)' }}>{totalFilms}</strong></span>
                  <span>·</span>
                  <span>Watchlist <strong style={{ color: 'var(--text-primary)' }}>{watchlistCount}</strong></span>
                </div>
                <div className="cf-menu-divider" />
                {!user ? (
                  <>
                    <button
                      type="button"
                      className="cf-menu-btn"
                      onClick={() => {
                        setShowAuthForm((prev) => !prev);
                        setAuthStatus('');
                      }}
                    >
                      <LogIn size={14} style={{ color: '#4ade80' }} />
                      <span>Sign in to Sync</span>
                    </button>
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
                      <LogOut size={14} style={{ color: '#f87171' }} />
                      <span>Sign out</span>
                    </button>
                    <div className="cf-menu-divider" />
                  </>
                )}
                <div style={{ padding: '4px 8px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    Watch Region
                    <span style={{ fontSize: '9px', fontWeight: 500, opacity: 0.65 }}>for streaming availability</span>
                  </span>
                  <div style={{ display: 'flex', gap: '3px' }}>
                    {['ID', 'US', 'UK', 'JP'].map((code) => {
                      const active = watchRegion === code;
                      return (
                        <button
                          key={code}
                          type="button"
                          onClick={() => {
                            setWatchRegion(code);
                            try {
                              localStorage.setItem('cinefy_region', code);
                            } catch {
                              // ignore storage errors
                            }
                          }}
                          style={{
                            padding: '2px 6px',
                            borderRadius: '999px',
                            border: `1px solid ${active ? 'rgba(225, 29, 72, 0.5)' : 'rgba(255, 255, 255, 0.12)'}`,
                            background: active ? 'rgba(225, 29, 72, 0.2)' : 'rgba(255, 255, 255, 0.05)',
                            color: active ? '#fff' : 'var(--text-muted)',
                            fontSize: '10px',
                            fontWeight: 600,
                            cursor: 'pointer'
                          }}
                        >
                          {code}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="cf-menu-divider" />
                <div style={{ padding: '2px 8px 4px', fontSize: '10px', fontWeight: 700, letterSpacing: '0.08em', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                  DATA
                </div>
                <button className="cf-menu-btn" onClick={() => { onOpenUpload(); setIsProfileOpen(false); }}>
                  <Upload size={14} style={{ color: 'var(--accent-ruby)' }} />
                  <span>Import Letterboxd Data</span>
                </button>
                {onExportLetterboxd && (
                  <button className="cf-menu-btn" onClick={() => { onExportLetterboxd(); setIsProfileOpen(false); }}>
                    <Download size={14} style={{ color: '#38bdf8' }} />
                    <span>Export Letterboxd CSV</span>
                  </button>
                )}
                {onExportBackup && (
                  <button className="cf-menu-btn" onClick={() => { onExportBackup(); setIsProfileOpen(false); }}>
                    <Download size={14} style={{ color: '#4ade80' }} />
                    <span>Export Backup (JSON)</span>
                  </button>
                )}
                {onLoadDemoProfile && !user && totalFilms === 0 && libraryMode !== 'demo' && (
                  <button className="cf-menu-btn" onClick={() => { onLoadDemoProfile(); setIsProfileOpen(false); }}>
                    <Sparkles size={14} style={{ color: '#38bdf8' }} />
                    <span>Load Demo Profile</span>
                  </button>
                )}
                {onClearLocalData && (
                  <>
                    <div className="cf-menu-divider" />
                    <button
                      className="cf-menu-btn"
                      onClick={() => {
                        setConfirmClear(false);
                        setConfirmClearArmed(true);
                      }}
                    >
                      <X size={14} style={{ color: '#f87171' }} />
                      <span>Clear Local Data</span>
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
                            <Download size={14} style={{ color: '#4ade80' }} />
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
              </div>
            );


  return (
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
        <nav className="cf-rail-nav">
          {navLinks.map((link) => {
            const isActive = currentTab === link.id;
            const Icon = link.icon;

            return (
              <button
                key={link.id}
                type="button"
                className={`cf-rail-item ${isActive ? 'active' : ''}`}
                onClick={() => setTab(link.id)}
                aria-label={link.label}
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
        {navLinks.map((link) => {
          const isActive = currentTab === link.id;
          const Icon = link.icon;
          return (
            <button
              key={link.id}
              type="button"
              className={`cf-mobile-tab ${isActive ? 'active' : ''}`}
              onClick={() => setTab(link.id)}
              aria-label={link.label}
            >
              <Icon size={19} strokeWidth={isActive ? 2.3 : 1.75} />
              <span>{link.label}</span>
            </button>
          );
        })}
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
          <div className="cf-search-modal" ref={searchModalRef}>
            <div className="cf-search-modal-input-row">
              <Search size={16} className="cf-search-modal-icon" />
              <input
                ref={searchInputRef}
                type="text"
                placeholder="Search TMDb films... (⌘K)"
                className="cf-search-modal-input"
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
                  <div
                    key={movie.id}
                    className="cf-search-result-item"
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
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
