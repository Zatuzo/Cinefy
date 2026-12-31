// src/components/PosterImage.jsx
import React, { useState, useEffect, useRef } from 'react';
import { Film } from 'lucide-react';
import { fetchMovieMetadataByName, getCachedPosterUrl } from '../services/tmdb';

function optimizePosterUrl(url) {
  if (!url || typeof url !== 'string') return url;
  return url.replace(/(image\.tmdb\.org\/t\/p\/)(?!w342\/)[^/]+\//, '$1w342/');
}

function getResponsivePosterSources(url) {
  if (!url?.includes('image.tmdb.org/t/p/w342/')) return undefined;
  return [92, 185, 342, 500]
    .map((width) => `${url.replace('/t/p/w342/', `/t/p/w${width}/`)} ${width}w`)
    .join(', ');
}

function PosterImage({ src, name, year, className = "poster-img", style = {}, priority = false }) {
  const [imgSrc, setImgSrc] = useState(() => optimizePosterUrl(src) || optimizePosterUrl(getCachedPosterUrl(name, year)));
  const [hasError, setHasError] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);
  const imgRef = useRef(null);
  const metadataRequestRef = useRef(null);

  useEffect(() => {
    metadataRequestRef.current?.abort();
    metadataRequestRef.current = null;
    const initial = optimizePosterUrl(src) || optimizePosterUrl(getCachedPosterUrl(name, year));
    setImgSrc(initial);
    setHasError(false);
    setIsLoaded(false);

    // If no initial src or cached poster, attempt fast metadata lookup
    if (!initial && name) {
      const controller = new AbortController();
      metadataRequestRef.current = controller;
      fetchMovieMetadataByName(name, year, { signal: controller.signal }).then(meta => {
        if (!controller.signal.aborted && meta && meta.poster) {
          setImgSrc(optimizePosterUrl(meta.poster));
        }
      }).catch(err => {
        if (!controller.signal.aborted) console.error('TMDb poster metadata request failed:', err);
      }).finally(() => {
        if (metadataRequestRef.current === controller) metadataRequestRef.current = null;
      });
    }

    return () => {
      metadataRequestRef.current?.abort();
      metadataRequestRef.current = null;
    };
  }, [src, name, year]);

  const srcSet = getResponsivePosterSources(imgSrc);

  // Check if image is already cached/completed in browser memory
  useEffect(() => {
    if (imgRef.current && imgRef.current.complete && imgRef.current.naturalWidth > 0) {
      setIsLoaded(true);
    }
  }, [imgSrc]);

  if (!imgSrc || hasError) {
    return (
      <div
        className={className}
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'linear-gradient(145deg, #18202e 0%, #0d121a 100%)',
          border: '1px solid var(--border-subtle)',
          borderRadius: '10px',
          padding: '12px',
          textAlign: 'center',
          color: 'var(--text-muted)',
          height: '100%',
          width: '100%',
          userSelect: 'none',
          ...style
        }}
      >
        <Film size={22} color="var(--text-dim)" style={{ marginBottom: '8px' }} />
        <span style={{
          fontSize: '12px',
          fontWeight: '700',
          color: 'var(--text-secondary)',
          display: '-webkit-box',
          WebkitLineClamp: 3,
          WebkitBoxOrient: 'vertical',
          overflow: 'hidden',
          lineHeight: '1.3'
        }}>
          {name || 'Unknown Film'}
        </span>
        {year && <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>{year}</span>}
      </div>
    );
  }

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden' }}>
      {!isLoaded && <div className="poster-skeleton" />}
      <img
        ref={imgRef}
        src={imgSrc}
        srcSet={srcSet}
        sizes="(max-width: 480px) 42vw, (max-width: 900px) 28vw, 190px"
        alt={name || 'Movie Poster'}
        className={className}
        width="342"
        height="513"
        loading={priority ? 'eager' : 'lazy'}
        decoding="async"
        fetchPriority={priority ? 'high' : 'auto'}
        onLoad={() => setIsLoaded(true)}
        onError={() => {
          // Fallback to metadata lookup only if we don't already have a resolved URL for this film
          if (name && !hasError) {
            const alreadyResolved = Boolean(src) || Boolean(getCachedPosterUrl(name, year));
            if (alreadyResolved) {
              setHasError(true);
              return;
            }
            metadataRequestRef.current?.abort();
            const controller = new AbortController();
            metadataRequestRef.current = controller;
            fetchMovieMetadataByName(name, year, { signal: controller.signal }).then(meta => {
              if (controller.signal.aborted) return;
              const optimized = optimizePosterUrl(meta?.poster);
              if (optimized && optimized !== imgSrc) {
                setImgSrc(optimized);
              } else {
                setHasError(true);
              }
            }).catch(err => {
              if (!controller.signal.aborted) {
                console.error('TMDb poster metadata request failed:', err);
                setHasError(true);
              }
            }).finally(() => {
              if (metadataRequestRef.current === controller) metadataRequestRef.current = null;
            });
          } else {
            setHasError(true);
          }
        }}
        style={{
          display: 'block',
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          opacity: isLoaded ? 1 : 0,
          transition: 'transform 300ms ease-out, opacity 0.22s ease',
          ...style
        }}
      />
    </div>
  );
}

export default React.memo(PosterImage);
