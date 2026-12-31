import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import MovieCard from './MovieCard';

vi.mock('./PosterImage', () => ({
  default: () => null
}));

describe('MovieCard keyboard interaction', () => {
  it('opens the movie from its accessible card action with Enter and Space', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    const movie = {
      name: 'Arrival',
      year: 2016,
      director: 'Denis Villeneuve',
      rating: 4.2
    };

    render(<MovieCard movie={movie} onSelect={onSelect} badge="Top pick" />);

    const action = screen.getByRole('button', {
      name: 'Open Arrival, 2016, Directed by Denis Villeneuve, 4.2 out of 5 stars, Top pick'
    });

    await user.tab();
    expect(action).toHaveFocus();
    expect(onSelect).not.toHaveBeenCalled();

    await user.keyboard('{Enter}');
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenLastCalledWith(movie);

    await user.keyboard(' ');
    expect(onSelect).toHaveBeenCalledTimes(2);
    expect(onSelect).toHaveBeenLastCalledWith(movie);
  });

  it('does not expose a keyboard action when no selection handler is provided', () => {
    render(<MovieCard movie={{ name: 'Arrival', year: 2016 }} />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
