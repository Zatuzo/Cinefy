import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import ErrorBoundary from './ErrorBoundary';

function BrokenChild() {
  throw new Error('Unable to render the current view');
}

describe('ErrorBoundary', () => {
  it('keeps the error alert visible after the failing child is replaced', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { rerender } = render(
      <ErrorBoundary>
        <BrokenChild />
      </ErrorBoundary>
    );

    expect(screen.getByRole('alert')).toHaveTextContent('Unable to render the current view');
    expect(screen.getByRole('button', { name: 'Reload Cinefy' })).toBeInTheDocument();

    rerender(
      <ErrorBoundary>
        <p>Recovered child</p>
      </ErrorBoundary>
    );

    expect(screen.getByRole('alert')).toHaveTextContent('Unable to render the current view');
    expect(screen.queryByText('Recovered child')).not.toBeInTheDocument();
  });
});
