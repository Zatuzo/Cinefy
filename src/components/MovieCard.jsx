// src/components/MovieCard.jsx
import React from 'react';
import { Star } from 'lucide-react';
import { CardAction, MetadataSlot, PosterFrame } from './CardPrimitives';

export { MovieCardSkeleton } from './CardPrimitives';

function MovieCard({ movie, onSelect, badge = null, className = '' }) {
  if (!movie) return null;

  const posterUrl = movie.poster || movie.Poster || movie.posterUrl || null;
  const filmName = movie.name || movie.Name || movie.title || 'Film';
  const filmYear = movie.year || movie.Year || 'N/A';
  const filmDirector = movie.director || movie.Director;
  const directorName = filmDirector && filmDirector !== 'Unknown Director' && filmDirector !== 'Auteur'
    ? filmDirector.split(',')[0].trim()
    : null;
  const ratingVal = movie.rating || movie.Rating;
  const accessibleLabel = [
    filmName,
    filmYear,
    directorName && `Directed by ${directorName}`,
    ratingVal && `${Number(ratingVal).toFixed(1)} out of 5 stars`,
    (typeof badge === 'string' || typeof badge === 'number') && badge
  ].filter(Boolean).join(', ');

  return (
    <div
      className={`media-card ${className}`}
      title={`${filmName} (${filmYear})`}
    >
      <PosterFrame
        src={posterUrl}
        name={filmName}
        year={filmYear}
        badge={badge}
        aria-hidden={onSelect ? 'true' : undefined}
      />

      <MetadataSlot
        className="card-text-container"
        aria-hidden={onSelect ? 'true' : undefined}
      >
        <div className="card-title">{filmName}</div>

        <div className="card-meta">
          <span className="card-meta-text">
            {filmYear}{directorName ? ` • ${directorName}` : ''}
          </span>

          {ratingVal && (
            <div className="star-rating">
              <Star size={11} fill="currentColor" />
              <span>{Number(ratingVal).toFixed(1)}</span>
            </div>
          )}
        </div>
      </MetadataSlot>

      {onSelect && (
        <CardAction
          className="media-card-action"
          onClick={() => onSelect(movie)}
          label={`Open ${accessibleLabel}`}
        />
      )}
    </div>
  );
}

export default React.memo(MovieCard);
