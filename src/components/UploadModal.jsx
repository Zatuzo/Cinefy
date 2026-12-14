// src/components/UploadModal.jsx
import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Upload, CheckCircle2, FileSpreadsheet, Film, Bookmark, Info } from 'lucide-react';
import { processLetterboxdFiles } from '../services/csvParser';

export default function UploadModal({ isOpen, onClose, onDataLoaded, onNavigateDiary }) {
  const [dragActive, setDragActive] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusMsg, setStatusMsg] = useState('');
  const [importedSummary, setImportedSummary] = useState(null);

  if (!isOpen) return null;

  const handleFiles = async (files) => {
    if (!files || files.length === 0) return;
    setIsProcessing(true);
    setStatusMsg('Parsing Letterboxd export CSVs...');
    setImportedSummary(null);

    try {
      const { diary, watchlist, profile, stats } = await processLetterboxdFiles(files, (pct) => {
        setProgress(pct);
      });

      if (diary.length > 0 || watchlist.length > 0 || profile) {
        onDataLoaded(diary, watchlist, profile);
        setImportedSummary({
          diaryCount: stats?.diaryCount ?? diary.length,
          historicalWatchedCount: stats?.historicalWatchedCount ?? 0,
          watchlistCount: stats?.watchlistCount ?? watchlist.length,
          likedCount: stats?.likedCount ?? 0,
          hasProfile: Boolean(profile)
        });
        setStatusMsg(`Successfully imported ${diary.length} diary/watched films and ${watchlist.length} watchlist films!`);
        setTimeout(() => {
          setIsProcessing(false);
        }, 600);
      } else {
        setStatusMsg('No valid movie rows found in the selected files.');
        setIsProcessing(false);
      }
    } catch (err) {
      console.error(err);
      setStatusMsg('Error reading files. Please select a valid Letterboxd .zip or .csv export.');
      setIsProcessing(false);
    }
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
      <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ width: 'min(540px, 92vw)' }}>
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
            <h2 style={{ fontSize: '18px', fontWeight: '800', color: '#ffffff' }}>Import Letterboxd Data</h2>
          </div>
          <button
            onClick={onClose}
            style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: '4px' }}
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

        {/* Drag & Drop Area */}
        <div
          style={{
            border: `2px dashed ${dragActive ? 'var(--accent-ruby)' : 'var(--border-hover)'}`,
            borderRadius: 'var(--radius-md)',
            padding: '32px 20px',
            textAlign: 'center',
            background: dragActive ? 'rgba(251, 54, 64, 0.08)' : '#0e141e',
            transition: 'all var(--transition-fast)',
            cursor: 'pointer',
            marginBottom: '18px'
          }}
          onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
          onClick={() => document.getElementById('file-upload-input').click()}
        >
          <input
            id="file-upload-input"
            type="file"
            multiple
            accept=".csv,.zip"
            style={{ display: 'none' }}
            onChange={(e) => handleFiles(Array.from(e.target.files))}
          />

          <div style={{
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
          </div>

          <div style={{ fontSize: '15px', fontWeight: '800', color: '#ffffff', marginBottom: '4px' }}>
            Click or drag & drop Letterboxd .zip or .csv files
          </div>
          <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
            Drop your exported <b>.zip</b> directly, or select individual CSVs
          </div>
        </div>

        {/* Progress Bar */}
        {isProcessing && (
          <div style={{ marginBottom: '16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', color: 'var(--text-secondary)', marginBottom: '6px' }}>
              <span>{statusMsg}</span>
              {progress > 0 && <span>{progress}%</span>}
            </div>
            <div style={{ width: '100%', height: '5px', background: '#1e2838', borderRadius: '3px', overflow: 'hidden' }}>
              <div style={{ width: progress > 0 ? `${progress}%` : '100%', height: '100%', background: 'var(--accent-ruby)', transition: 'width 0.15s ease' }} />
            </div>
          </div>
        )}

        {/* Success / Status Banner */}
        {importedSummary && (
          <div style={{
            background: 'rgba(16, 185, 129, 0.12)',
            border: '1px solid rgba(16, 185, 129, 0.3)',
            borderRadius: 'var(--radius-sm)',
            padding: '12px 14px',
            marginBottom: '16px',
            display: 'flex',
            alignItems: 'flex-start',
            gap: '10px'
          }}>
            <CheckCircle2 size={18} style={{ color: '#10b981', flexShrink: 0, marginTop: '2px' }} />
            <div style={{ fontSize: '12.5px', color: '#ffffff', lineHeight: 1.5 }}>
              <div style={{ fontWeight: 700, marginBottom: '4px' }}>Import Complete</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 14px', color: '#cbd5e1' }}>
                <span>Diary + Reviews: <b style={{ color: '#fff' }}>{importedSummary.diaryCount}</b></span>
                {importedSummary.historicalWatchedCount > 0 && (
                  <span>Historical Watched: <b style={{ color: '#fff' }}>{importedSummary.historicalWatchedCount}</b></span>
                )}
                <span>Watchlist: <b style={{ color: '#fff' }}>{importedSummary.watchlistCount}</b></span>
                {importedSummary.likedCount > 0 && (
                  <span>Liked Films: <b style={{ color: '#fff' }}>{importedSummary.likedCount}</b></span>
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
