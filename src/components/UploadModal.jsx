// src/components/UploadModal.jsx
import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X, Upload, CheckCircle2, FileSpreadsheet, Film, Bookmark, Info } from 'lucide-react';
import { processLetterboxdFiles } from '../services/csvParser';
import { COLLECTION_KEYS, loadCollection } from '../utils/storage';

export default function UploadModal({ isOpen, onClose, onDataLoaded, onNavigateDiary }) {
  const [dragActive, setDragActive] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusMsg, setStatusMsg] = useState('');
  const [importIssues, setImportIssues] = useState([]);
  const [importedSummary, setImportedSummary] = useState(null);

  const [importMode, setImportMode] = useState('merge'); // 'merge' | 'replace'
  const [hasExistingLibrary, setHasExistingLibrary] = useState(false);
  const [previewData, setPreviewData] = useState(null);
  const existingLibraryRef = useRef({ diary: [], watchedOnly: [], watchlist: [] });
  const dialogRef = useRef(null);
  const closeButtonRef = useRef(null);
  const fileInputRef = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Load the existing library (IndexedDB first, localStorage fallback) to enable merge mode
  useEffect(() => {
    if (!isOpen) return undefined;
    let active = true;
    setImportMode('merge');
    setPreviewData(null);
    setHasExistingLibrary(false);
    existingLibraryRef.current = { diary: [], watchedOnly: [], watchlist: [] };
    (async () => {
      const [diaryRaw, catalogRaw, watchlistRaw] = await Promise.all([
        loadCollection('cinefy_idb_diary', COLLECTION_KEYS.diary),
        loadCollection('cinefy_idb_watched_catalog', COLLECTION_KEYS.watchedCatalog),
        loadCollection('cinefy_idb_watchlist', COLLECTION_KEYS.watchlist)
      ]);
      if (!active) return;
      const parse = (raw) => {
        if (!raw) return [];
        try {
          const p = JSON.parse(raw);
          return Array.isArray(p) ? p : [];
        } catch {
          return [];
        }
      };
      const existing = {
        diary: parse(diaryRaw).filter((e) => e?.name && e.name.trim().toLowerCase() !== 'untitled'),
        watchedOnly: parse(catalogRaw).filter((e) => e?.name && e.name.trim().toLowerCase() !== 'untitled'),
        watchlist: parse(watchlistRaw).filter((e) => e?.name && e.name.trim().toLowerCase() !== 'untitled')
      };
      existingLibraryRef.current = existing;
      const hasAny = existing.diary.length > 0 || existing.watchedOnly.length > 0 || existing.watchlist.length > 0;
      setHasExistingLibrary(hasAny);
    })();
    return () => { active = false; };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return undefined;

    const previouslyFocusedElement = document.activeElement;
    closeButtonRef.current?.focus();

    const handleDialogKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
        return;
      }

      if (event.key !== 'Tab') return;

      const dialog = dialogRef.current;
      const focusableElements = Array.from(
        dialog?.querySelectorAll(
          'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])'
        ) || []
      ).filter((element) => element.getClientRects().length > 0);

      if (focusableElements.length === 0) {
        event.preventDefault();
        dialog?.focus();
        return;
      }

      const first = focusableElements[0];
      const last = focusableElements[focusableElements.length - 1];
      const focusIsOutsideDialog = !dialog.contains(document.activeElement);

      const focusIsOnDialog = document.activeElement === dialog;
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
  }, [isOpen]);

  if (!isOpen) return null;

  const handleFiles = async (files) => {
    if (!files || files.length === 0) return;
    setIsProcessing(true);
    setStatusMsg('Parsing Letterboxd export CSVs...');
    setProgress(0);
    setImportIssues([]);
    setImportedSummary(null);
    setPreviewData(null);

    try {
      const merging = importMode === 'merge' && hasExistingLibrary;
      const existing = merging ? existingLibraryRef.current : null;
      const { diary, watchedOnly, watchlist, profile, stats, importIssues: issues = [] } =
        await processLetterboxdFiles(files, (progressState) => {
          setProgress(progressState.percent);
          setStatusMsg(progressState.status);
      }, existing);
      setImportIssues(issues);

      if (merging) {
        const mergedDiary = [...existing.diary, ...diary];
        const mergedWatched = [...existing.watchedOnly, ...(watchedOnly || [])];
        const mergedWatchlist = [...existing.watchlist, ...watchlist];
        const newCount = diary.length + (watchedOnly?.length || 0) + watchlist.length;
        if (newCount === 0 && !profile) {
          setStatusMsg('Nothing new to import — all entries already exist in your library.');
          setIsProcessing(false);
          return;
        }
        setPreviewData({
          mode: 'merge',
          newCount,
          updatedCount: 0,
          removedCount: 0,
          added: stats?.addedCounts || { diary: diary.length, watched: watchedOnly?.length || 0, watchlist: watchlist.length },
          finalDiary: mergedDiary,
          finalWatched: mergedWatched,
          finalWatchlist: mergedWatchlist,
          profile
        });
        setStatusMsg('Preview ready. Confirm to apply changes.');
        setIsProcessing(false);
        return;
      }

      if (diary.length > 0 || watchlist.length > 0 || profile) {
        const currentTotal = existingLibraryRef.current.diary.length +
          existingLibraryRef.current.watchedOnly.length +
          existingLibraryRef.current.watchlist.length;
        const incomingTotal = diary.length + (watchedOnly?.length || 0) + watchlist.length;
        setPreviewData({
          mode: 'replace',
          newCount: incomingTotal,
          updatedCount: 0,
          removedCount: hasExistingLibrary ? currentTotal : 0,
          diaryCount: stats?.diaryCount ?? diary.length,
          historicalWatchedCount: stats?.historicalWatchedCount ?? (watchedOnly?.length || 0),
          watchlistCount: stats?.watchlistCount ?? watchlist.length,
          likedCount: stats?.likedCount ?? 0,
          finalDiary: diary,
          finalWatched: watchedOnly || [],
          finalWatchlist: watchlist,
          profile
        });
        setStatusMsg('Preview ready. Confirm to apply changes.');
        setIsProcessing(false);
      } else {
        setStatusMsg('No valid movie rows found in the selected files.');
        setIsProcessing(false);
      }
    } catch (err) {
      console.error(err);
      setStatusMsg('Error reading files. Please select a valid Letterboxd .zip or .csv export.');
      setImportIssues([{
        type: 'read',
        file: 'Selected files',
        line: null,
        message: err instanceof Error ? err.message : 'The selected files could not be read.'
      }]);
      setIsProcessing(false);
    }
  };

  const handleConfirmImport = () => {
    if (!previewData) return;
    const addedTotal = previewData.mode === 'merge'
      ? (previewData.added?.diary || 0) + (previewData.added?.watched || 0) + (previewData.added?.watchlist || 0)
      : previewData.newCount;
    onDataLoaded(previewData.finalDiary, previewData.finalWatchlist, previewData.profile, previewData.finalWatched, addedTotal);
    if (previewData.mode === 'merge') {
      setImportedSummary({
        mode: 'merge',
        added: previewData.added,
        totalDiary: previewData.finalDiary.length,
        totalWatched: previewData.finalWatched.length,
        totalWatchlist: previewData.finalWatchlist.length,
        hasProfile: Boolean(previewData.profile)
      });
      setStatusMsg('Merge complete.');
    } else {
      setImportedSummary({
        mode: 'replace',
        diaryCount: previewData.diaryCount,
        historicalWatchedCount: previewData.historicalWatchedCount,
        watchlistCount: previewData.watchlistCount,
        likedCount: previewData.likedCount,
        hasProfile: Boolean(previewData.profile)
      });
      setStatusMsg(`Successfully imported ${previewData.finalDiary.length} diary/watched films and ${previewData.finalWatchlist.length} watchlist films!`);
    }
    setPreviewData(null);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragActive(false);
    if (e.dataTransfer.files) {
      handleFiles(Array.from(e.dataTransfer.files));
    }
  };

  return createPortal(
    <div className="modal-backdrop" onClick={onClose}>
      <div
        ref={dialogRef}
        className="modal-content"
        role="dialog"
        aria-modal="true"
        aria-labelledby="upload-modal-title"
        tabIndex="-1"
        onClick={(e) => e.stopPropagation()}
        style={{ width: 'min(540px, 92vw)' }}
      >
        {/* Modal Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{
              width: '32px',
              height: '32px',
              borderRadius: 'var(--radius-sm)',
              background: 'var(--accent-ruby-subtle)',
              color: 'var(--accent-ruby)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}>
              <FileSpreadsheet size={16} />
            </div>
            <h2 id="upload-modal-title" style={{ fontSize: '18px', fontWeight: '800', color: '#ffffff' }}>
              Import Letterboxd Data
            </h2>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close import dialog"
            style={{ width: '44px', height: '44px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: 'transparent', border: 'none', borderRadius: '6px', color: 'var(--text-muted)', cursor: 'pointer', padding: '4px' }}
          >
            <X size={18} />
          </button>
        </div>

        <p style={{ color: 'var(--text-secondary)', fontSize: '13px', marginBottom: '16px', lineHeight: 1.5 }}>
          Drop your raw Letterboxd <b>.zip</b> archive or individual <b>.csv</b> files here — Cinefy will automatically extract and merge your diary, reviews, ratings, watched history, likes, watchlist, and profile.
        </p>

        {/* Supported Files Tags */}
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '16px' }}>
          {['letterboxd-*.zip', 'diary.csv', 'reviews.csv', 'ratings.csv', 'watched.csv', 'watchlist.csv', 'likes/films.csv', 'profile.csv'].map((fileName) => (
            <span
              key={fileName}
              style={{
                background: 'rgba(255, 255, 255, 0.04)',
                border: '1px solid rgba(255, 255, 255, 0.08)',
                color: '#cbd5e1',
                borderRadius: '4px',
                padding: '3px 8px',
                fontSize: '11.5px',
                fontWeight: '700'
              }}
            >
              {fileName}
            </span>
          ))}
        </div>

        {/* Import Mode Toggle */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', marginBottom: '14px', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-secondary)' }}>Import mode</span>
          <div style={{ display: 'inline-flex', background: '#101622', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '3px', gap: '2px' }}>
            {[
              { id: 'merge', label: 'Merge new entries only' },
              { id: 'replace', label: 'Replace all' }
            ].map((opt) => {
              const disabled = opt.id === 'merge' && !hasExistingLibrary;
              const active = importMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => setImportMode(opt.id)}
                  style={{
                    background: active ? 'var(--accent-ruby)' : 'transparent',
                    color: active ? '#ffffff' : (disabled ? 'var(--text-muted)' : 'var(--text-secondary)'),
                    border: 'none',
                    borderRadius: '6px',
                    padding: '6px 12px',
                    fontSize: '12px',
                    fontWeight: 700,
                    cursor: disabled ? 'not-allowed' : 'pointer',
                    opacity: disabled ? 0.55 : 1
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
        {importMode === 'merge' && !hasExistingLibrary && (
          <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '-8px', marginBottom: '12px' }}>
            No existing library detected — merge behaves like replace.
          </div>
        )}

        {/* Drag & Drop Area */}
        <input
          ref={fileInputRef}
          id="file-upload-input"
          type="file"
          multiple
          accept=".csv,.zip"
          style={{ display: 'none' }}
          onChange={(e) => handleFiles(Array.from(e.target.files))}
        />

        <button
          type="button"
          style={{
            border: `2px dashed ${dragActive ? 'var(--accent-ruby)' : 'var(--border-hover)'}`,
            borderRadius: 'var(--radius-md)',
            padding: '32px 20px',
            textAlign: 'center',
            background: dragActive ? 'rgba(251, 54, 64, 0.08)' : '#0e141e',
            transition: 'all var(--transition-fast)',
            cursor: 'pointer',
            marginBottom: '18px',
            width: '100%',
            color: 'inherit',
            fontFamily: 'inherit',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center'
          }}
          onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          aria-label="Choose Letterboxd ZIP or CSV files"
          aria-describedby="file-upload-hint"
        >
          <span style={{
            width: '48px',
            height: '48px',
            borderRadius: '50%',
            background: 'rgba(251, 54, 64, 0.12)',
            color: 'var(--accent-ruby)',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: '12px'
          }}>
            <Upload size={22} />
          </span>

          <span style={{ fontSize: '15px', fontWeight: '800', color: '#ffffff', marginBottom: '4px' }}>
            Click or drag & drop Letterboxd .zip or .csv files
          </span>
          <span id="file-upload-hint" style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
            Drop your exported <b>.zip</b> directly, or select individual CSVs
          </span>
        </button>

        {/* Progress Bar */}
        {isProcessing && (
          <div style={{ marginBottom: '16px' }} role="status" aria-live="polite" aria-atomic="false">
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', color: 'var(--text-secondary)', marginBottom: '6px' }}>
              <span>{statusMsg}</span>
              {progress > 0 && <span aria-hidden="true">{progress}%</span>}
            </div>
            <div
              role="progressbar"
              aria-label="Import progress"
              aria-valuemin="0"
              aria-valuemax="100"
              aria-valuenow={progress}
              style={{ width: '100%', height: '5px', background: '#1e2838', borderRadius: '3px', overflow: 'hidden' }}
            >
              <div
                aria-hidden="true"
                style={{
                  width: '100%',
                  height: '100%',
                  background: 'var(--accent-ruby)',
                  transform: `scaleX(${progress > 0 ? progress / 100 : 1})`,
                  transformOrigin: 'left center',
                  transition: 'transform 0.15s ease'
                }}
              />
            </div>
          </div>
        )}

        {importIssues.length > 0 && (
          <div
            role="alert"
            aria-live="assertive"
            style={{
              maxHeight: '150px',
              overflowY: 'auto',
              marginBottom: '16px',
              padding: '10px 12px',
              border: '1px solid rgba(248, 113, 113, 0.35)',
              borderRadius: 'var(--radius-sm)',
              background: 'rgba(127, 29, 29, 0.16)',
              color: '#fecaca',
              fontSize: '12px',
              lineHeight: 1.5
            }}
          >
            <div style={{ fontWeight: 700, marginBottom: '4px' }}>
              {importIssues.length} import issue{importIssues.length === 1 ? '' : 's'}
            </div>
            <ul style={{ margin: 0, paddingLeft: '18px' }}>
              {importIssues.map((issue, index) => (
                <li key={`${issue.file}-${issue.line}-${issue.type}-${index}`}>
                  <b>{issue.file}{issue.line ? `:${issue.line}` : ''}</b>: {issue.message}
                </li>
              ))}
            </ul>
          </div>
        )}

        {!isProcessing && !previewData && !importedSummary && statusMsg && (
          <div
            className="upload-status-message"
            role={statusMsg.startsWith('Error') || statusMsg.startsWith('No valid') ? 'alert' : 'status'}
            aria-live={statusMsg.startsWith('Error') || statusMsg.startsWith('No valid') ? 'assertive' : 'polite'}
            aria-atomic="true"
          >
            {statusMsg}
          </div>
        )}

        {/* Dry-run Preview Banner */}
        {previewData && (
          <div
            role="status"
            aria-live="polite"
            aria-atomic="true"
            style={{
              background: 'rgba(59, 130, 246, 0.1)',
              border: '1px solid rgba(59, 130, 246, 0.35)',
              borderRadius: 'var(--radius-sm)',
              padding: '12px 14px',
              marginBottom: '16px',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px'
            }}
          >
            <div style={{ fontSize: '12.5px', fontWeight: 700, color: '#fff' }}>
              Import preview ({previewData.mode === 'merge' ? 'Merge' : 'Replace all'})
            </div>
            <div style={{ fontSize: '12.5px', color: '#cbd5e1' }}>
              <b style={{ color: '#4ade80' }}>{previewData.newCount} new</b>
              {' · '}
              <b style={{ color: '#93c5fd' }}>{previewData.updatedCount} updated</b>
              {' · '}
              <b style={{ color: previewData.removedCount > 0 ? '#f87171' : '#cbd5e1' }}>{previewData.removedCount} removed</b>
            </div>
            <div style={{ display: 'flex', gap: '8px', marginTop: '2px' }}>
              <button type="button" className="btn-primary" onClick={handleConfirmImport}>
                Confirm Import
              </button>
              <button type="button" className="btn-secondary" onClick={() => { setPreviewData(null); setStatusMsg(''); }}>
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Success / Status Banner */}
        {importedSummary && (
          <div
            role="status"
            aria-live="polite"
            aria-atomic="true"
            style={{
              background: 'rgba(16, 185, 129, 0.12)',
              border: '1px solid rgba(16, 185, 129, 0.3)',
              borderRadius: 'var(--radius-sm)',
              padding: '12px 14px',
              marginBottom: '16px',
              display: 'flex',
              alignItems: 'flex-start',
              gap: '10px'
            }}
          >
            <CheckCircle2 size={18} style={{ color: '#10b981', flexShrink: 0, marginTop: '2px' }} />
            <div style={{ fontSize: '12.5px', color: '#ffffff', lineHeight: 1.5 }}>
              <div style={{ fontWeight: 700, marginBottom: '4px' }}>
                {importedSummary.mode === 'merge' ? 'Merge Complete' : 'Import Complete'}
              </div>
              {importedSummary.mode === 'merge' && importedSummary.added && (
                <div style={{ fontSize: '12.5px', color: '#a7f3d0', fontWeight: 700, marginBottom: '6px' }}>
                  +{importedSummary.added.diary || 0} new diary logs
                  {importedSummary.added.watched ? `, +${importedSummary.added.watched} new watched` : ''}
                  {importedSummary.added.watchlist ? `, +${importedSummary.added.watchlist} watchlist added` : ''}
                </div>
              )}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 14px', color: '#cbd5e1' }}>
                {importedSummary.mode === 'merge' ? (
                  <>
                    <span>Diary total: <b style={{ color: '#fff' }}>{importedSummary.totalDiary}</b></span>
                    <span>Watched catalog: <b style={{ color: '#fff' }}>{importedSummary.totalWatched}</b></span>
                    <span>Watchlist total: <b style={{ color: '#fff' }}>{importedSummary.totalWatchlist}</b></span>
                  </>
                ) : (
                  <>
                    <span>Diary + Reviews: <b style={{ color: '#fff' }}>{importedSummary.diaryCount}</b></span>
                    {importedSummary.historicalWatchedCount > 0 && (
                      <span>Historical Watched: <b style={{ color: '#fff' }}>{importedSummary.historicalWatchedCount}</b></span>
                    )}
                    <span>Watchlist: <b style={{ color: '#fff' }}>{importedSummary.watchlistCount}</b></span>
                    {importedSummary.likedCount > 0 && (
                      <span>Liked Films: <b style={{ color: '#fff' }}>{importedSummary.likedCount}</b></span>
                    )}
                  </>
                )}
                {importedSummary.hasProfile && (
                  <span>Profile: <b style={{ color: '#10b981' }}>Imported</b></span>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Helpful instructions note */}
        <div style={{
          background: '#101622',
          border: '1px solid var(--border-subtle)',
          borderRadius: 'var(--radius-sm)',
          padding: '12px 14px',
          display: 'flex',
          gap: '10px',
          alignItems: 'flex-start'
        }}>
          <Info size={15} style={{ color: 'var(--accent-ruby)', flexShrink: 0, marginTop: '2px' }} />
          <div style={{ fontSize: '12px', color: 'var(--text-muted)', lineHeight: 1.5 }}>
            <span style={{ color: 'var(--text-secondary)', fontWeight: '700' }}>Where to get your Letterboxd data:</span> Go to <b>letterboxd.com &gt; Settings &gt; Data &gt; Export Your Data</b>. Unzip the download file and drop the CSVs here.
          </div>
        </div>

        {/* Modal Actions */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '20px', borderTop: '1px solid var(--border-subtle)', paddingTop: '14px' }}>
          {importedSummary && onNavigateDiary && (
            <button type="button" className="btn-primary" onClick={onNavigateDiary}>
              View Diary
            </button>
          )}
          <button type="button" className="btn-secondary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
