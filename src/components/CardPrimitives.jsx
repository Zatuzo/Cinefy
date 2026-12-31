import React from 'react';
import PosterImage from './PosterImage';

export function PosterFrame({
  src,
  name,
  year,
  className = 'poster-wrapper',
  imageClassName = 'poster-img',
  priority = false,
  badge = null,
  children,
  ...props
}) {
  return (
    <div className={className} {...props}>
      {children ?? (
        <PosterImage
          src={src}
          name={name}
          year={year}
          className={imageClassName}
          priority={priority}
        />
      )}
      {badge && <div className="card-badge">{badge}</div>}
    </div>
  );
}

export function MetadataSlot({ className, children, ...props }) {
  return <div className={className} {...props}>{children}</div>;
}

export function ActionBar({ className, children }) {
  return <div className={className}>{children}</div>;
}

export function CardAction({ className, label, onClick }) {
  return (
    <button
      type="button"
      className={className}
      onClick={onClick}
      aria-label={label}
    />
  );
}

export function SkeletonState({ className = '', label = 'Loading', children }) {
  return (
    <div
      className={`skeleton-state ${className}`.trim()}
      role="status"
      aria-label={label}
      aria-busy="true"
    >
      {children}
    </div>
  );
}

export function MovieCardSkeleton({ className = '' }) {
  return (
    <SkeletonState
      className={`media-card movie-card-skeleton ${className}`.trim()}
      label="Loading movie"
    >
      <PosterFrame>
        <div className="poster-skeleton" aria-hidden="true" />
      </PosterFrame>
      <MetadataSlot className="card-text-container">
        <span className="skeleton-line movie-skeleton-title" aria-hidden="true" />
        <span className="skeleton-line movie-skeleton-meta" aria-hidden="true" />
      </MetadataSlot>
    </SkeletonState>
  );
}
