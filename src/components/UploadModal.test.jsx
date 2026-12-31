import React, { useState } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import UploadModal from './UploadModal';
import { processLetterboxdFiles } from '../services/csvParser';
import { loadCollection } from '../utils/storage';

vi.mock('../services/csvParser', () => ({
  processLetterboxdFiles: vi.fn()
}));

vi.mock('../utils/storage', () => ({
  COLLECTION_KEYS: { diary: 'diary', watchedCatalog: 'watched', watchlist: 'watchlist' },
  loadCollection: vi.fn()
}));

function ModalHarness() {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setIsOpen(true)}>Open importer</button>
      <UploadModal
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        onDataLoaded={vi.fn()}
      />
    </>
  );
}

describe('UploadModal keyboard and error states', () => {
  beforeEach(() => {
    vi.mocked(loadCollection).mockResolvedValue(null);
    vi.spyOn(HTMLElement.prototype, 'getClientRects').mockImplementation(function getClientRects() {
      return this.style.display === 'none' ? [] : [{}];
    });
  });

  it('traps Tab in both directions, closes on Escape, and restores focus', () => {
    render(<ModalHarness />);

    const opener = screen.getByRole('button', { name: 'Open importer' });
    opener.focus();
    fireEvent.click(opener);

    const closeButton = screen.getByRole('button', { name: 'Close import dialog' });
    const doneButton = screen.getByRole('button', { name: 'Done' });
    expect(closeButton).toHaveFocus();

    doneButton.focus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(closeButton).toHaveFocus();

    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(doneButton).toHaveFocus();

    opener.focus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(closeButton).toHaveFocus();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  it('keeps a file-parse error visible until the modal is closed', async () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(processLetterboxdFiles).mockRejectedValue(new Error('bad export'));
    const { rerender } = render(
      <UploadModal isOpen onClose={vi.fn()} onDataLoaded={vi.fn()} />
    );

    const fileInput = document.getElementById('file-upload-input');
    const file = new File(['invalid'], 'broken.csv', { type: 'text/csv' });
    await act(async () => {
      fireEvent.change(fileInput, { target: { files: [file] } });
      await Promise.resolve();
      await Promise.resolve();
    });

    const errorStatus = screen.getByText(
      'Error reading files. Please select a valid Letterboxd .zip or .csv export.'
    );
    expect(errorStatus.closest('[role="alert"]')).toBeInTheDocument();
    const issueAlert = screen.getAllByRole('alert').find((alert) => alert.textContent.includes('bad export'));
    expect(issueAlert).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(errorStatus).toBeInTheDocument();
    expect(issueAlert).toBeInTheDocument();

    rerender(<UploadModal isOpen={false} onClose={vi.fn()} onDataLoaded={vi.fn()} />);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('announces a completed import in a polite status region', async () => {
    vi.mocked(processLetterboxdFiles).mockResolvedValue({
      diary: [{ name: 'Test Film' }],
      watchedOnly: [],
      watchlist: [],
      profile: null,
      stats: { diaryCount: 1 }
    });
    const onDataLoaded = vi.fn();
    render(<UploadModal isOpen onClose={vi.fn()} onDataLoaded={onDataLoaded} />);

    const fileInput = document.getElementById('file-upload-input');
    const file = new File(['film'], 'diary.csv', { type: 'text/csv' });
    await act(async () => {
      fireEvent.change(fileInput, { target: { files: [file] } });
      await Promise.resolve();
      await Promise.resolve();
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Confirm Import' }));

    const resultStatus = screen.getByRole('status');
    expect(resultStatus).toHaveAttribute('aria-live', 'polite');
    expect(resultStatus).toHaveTextContent('Import Complete');
    expect(onDataLoaded).toHaveBeenCalledOnce();
  });
});
