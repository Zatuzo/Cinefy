import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import WatchlistView from './WatchlistView';

vi.mock('../components/RotationBoard', () => ({
  default: () => null
}));

vi.mock('../components/PosterImage', () => ({
  default: () => null
}));

const watchlist = [
  { id: 1, name: 'Short Comedy', year: 1998, runtime: 94, genre: 'Comedy' },
  { id: 2, name: 'Long Horror', year: 1982, runtime: 140, genre: 'Horror' },
  { id: 3, name: 'Short Horror', year: 2001, runtime: 98, genre: 'Horror' }
];

describe('WatchlistView filter state', () => {
  it('combines filters, updates counts, and resets all filter state', () => {
    render(<WatchlistView watchlist={watchlist} onSelectMovie={vi.fn()} />);

    const movieActions = () => screen.getAllByRole('button', { name: /^Open / });
    expect(movieActions()).toHaveLength(3);

    fireEvent.click(screen.getByRole('button', { name: /^Filters/ }));
    const filterControls = screen.getAllByRole('combobox');
    fireEvent.change(filterControls[0], { target: { value: 'Horror' } });
    expect(movieActions()).toHaveLength(2);

    fireEvent.change(filterControls[1], { target: { value: '2000s' } });
    expect(movieActions()).toHaveLength(1);
    expect(movieActions()[0]).toHaveAccessibleName(/Open Short Horror/);
    expect(screen.getByRole('status')).toHaveTextContent('1 film matches. 2 active filters.');

    const quickWatch = screen.getByRole('button', { name: 'Quick Watch (< 100m)' });
    fireEvent.click(quickWatch);
    expect(quickWatch).toHaveAttribute('aria-pressed', 'true');
    expect(movieActions()).toHaveLength(1);

    fireEvent.change(screen.getByPlaceholderText('Search watchlist by title, director, or genre...'), {
      target: { value: 'not a film' }
    });
    expect(screen.getByText('No matching movies found')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Filters/ })).toHaveTextContent('4');
    expect(screen.getByRole('status')).toHaveTextContent('0 films match. 4 active filters.');

    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(filterControls[0]).toHaveValue('ALL');
    expect(filterControls[1]).toHaveValue('ALL');
    expect(filterControls[2]).toHaveValue('DATE_ADDED_DESC');
    expect(screen.getByPlaceholderText('Search watchlist by title, director, or genre...')).toHaveValue('');
    expect(quickWatch).toHaveAttribute('aria-pressed', 'false');
    expect(movieActions()).toHaveLength(3);
    expect(screen.getByRole('status')).toHaveTextContent('3 films match. 0 active filters.');
  });
});
