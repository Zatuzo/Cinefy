import React from 'react';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import VirtualizedMovieGrid from './VirtualizedMovieGrid';

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
});

function createFilms(count) {
  return Array.from({ length: count }, (_, index) => ({
    id: index,
    name: `Film ${index}`
  }));
}

function renderGrid(items) {
  return render(
    <VirtualizedMovieGrid
      items={items}
      itemKey={(film) => film.id}
      renderItem={(film) => <span>{film.name}</span>}
    />
  );
}

describe('VirtualizedMovieGrid', () => {
  it('renders only a bounded subset of a long list', () => {
    renderGrid(createFilms(100));

    expect(screen.getByText('Film 0')).toBeInTheDocument();
    expect(screen.queryByText('Film 99')).not.toBeInTheDocument();
    expect(screen.getAllByText(/^Film \d+$/).length).toBeLessThan(100);
  });

  it('keeps short lists fully rendered', () => {
    renderGrid(createFilms(20));

    expect(screen.getByText('Film 19')).toBeInTheDocument();
  });
});
