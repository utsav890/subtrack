import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ConfirmDialog } from './ConfirmDialog';
import { Modal } from './Modal';

afterEach(cleanup);

describe('Modal', () => {
  it('keeps keyboard focus inside the open dialog', () => {
    render(
      <Modal open onClose={vi.fn()} title="Edit group">
        <button type="button">First action</button>
        <button type="button">Last action</button>
      </Modal>,
    );

    const closeButton = screen.getByRole('button', { name: 'Close' });
    const lastAction = screen.getByRole('button', { name: 'Last action' });

    closeButton.focus();
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(lastAction).toHaveFocus();

    fireEvent.keyDown(document, { key: 'Tab' });
    expect(closeButton).toHaveFocus();
  });

  it('prevents a loading confirmation from closing via Escape or backdrop', () => {
    const onClose = vi.fn();
    render(
      <ConfirmDialog
        open
        onClose={onClose}
        onConfirm={vi.fn()}
        title="Delete group?"
        description="This action cannot be undone."
        loading
      />,
    );

    const dialog = screen.getByRole('dialog');
    fireEvent.click(dialog.firstElementChild as HTMLElement);
    fireEvent.keyDown(document, { key: 'Escape' });

    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
  });
});
