import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import DiscoveryView from './DiscoveryView';
import { fetchDiscoveryMovies } from '../services/tmdb';

vi.mock('../services/tmdb', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchDiscoveryMovies: vi.fn()
}));
vi.mock('../components/MovieCard', () => ({
  default: ({ movie }) => <div>{movie.title}</div>
}));

vi.mock('../components/PosterImage', () => ({
  default: () => null
}));

const sampleMovie = {
  id: 42,
  tmdbId: 42,
  name: 'Arrival',
  title: 'Arrival',
  year: 2016,
  rating: 7.6,
  poster: null
};

beforeEach(() => {
  window.history.replaceState({}, '', '/');
});

afterEach(() => {
  vi.resetAllMocks();
});

describe('DiscoveryView', () => {
  it('debounces text searches while reflecting the query in the URL', async () => {
    fetchDiscoveryMovies.mockResolvedValue([sampleMovie]);
    render(<DiscoveryView onSelectMovie={vi.fn()} />);
    await waitFor(() => expect(fetchDiscoveryMovies).toHaveBeenCalledTimes(1));
    await screen.findByText('Arrival');

    fireEvent.change(screen.getByRole('searchbox', { name: 'Search films' }), {
      target: { value: 'Arrival' }
    });

    await waitFor(() => expect(new URLSearchParams(window.location.search).get('q')).toBe('Arrival'));
    await waitFor(() => expect(fetchDiscoveryMovies).toHaveBeenCalledTimes(2));
    expect(fetchDiscoveryMovies.mock.calls[1][0].query).toBe('Arrival');
  });

  it('restores committed filters when an optimistic search fails', async () => {
    fetchDiscoveryMovies
      .mockResolvedValueOnce([sampleMovie])
      .mockRejectedValueOnce(Object.assign(new Error('Could not reach TMDb'), { kind: 'network' }));
    render(<DiscoveryView onSelectMovie={vi.fn()} />);
    await waitFor(() => expect(fetchDiscoveryMovies).toHaveBeenCalledTimes(1));
    await screen.findByText('Arrival');

    fireEvent.change(screen.getByRole('searchbox', { name: 'Search films' }), {
      target: { value: 'Blade Runner' }
    });

    expect(await screen.findByRole('alert')).toHaveTextContent('Your previous filters were restored.');
    expect(screen.getByRole('searchbox', { name: 'Search films' })).toHaveValue('');
    expect(new URLSearchParams(window.location.search).has('q')).toBe(false);
    expect(fetchDiscoveryMovies).toHaveBeenCalledTimes(2);
  });
});
