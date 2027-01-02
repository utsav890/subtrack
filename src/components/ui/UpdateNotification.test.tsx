import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

vi.mock('../../lib/appVersion', () => ({
  APP_VERSION: '1.0.0',
  APP_BUILD_ID: 'current-build-id',
  APP_BUILD_DATE: '2026-01-01T00:00:00.000Z',
}));

import { UpdateNotification } from './UpdateNotification';

const originalServiceWorker = navigator.serviceWorker;
const originalLocation = window.location;

let reloadMock: ReturnType<typeof vi.fn>;

type ServiceWorkerMockOptions = {
  waiting?: boolean;
  autoActivate?: boolean;
};

function installServiceWorkerMock(options: ServiceWorkerMockOptions = {}) {
  let controllerChangeHandler: (() => void) | null = null;

  const postMessage = vi.fn(() => {
    if (options.autoActivate) {
      controllerChangeHandler?.();
    }
  });

  const waiting =
    options.waiting === false
      ? null
      : {
          postMessage,
          state: 'installed',
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
        };

  const registration = {
    waiting,
    installing: null,
    update: vi.fn().mockResolvedValue(undefined),
    unregister: vi.fn().mockResolvedValue(true),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };

  const serviceWorker = {
    register: vi.fn().mockResolvedValue(registration),
    getRegistration: vi.fn().mockResolvedValue(registration),
    addEventListener: vi.fn((type: string, handler: () => void) => {
      if (type === 'controllerchange') controllerChangeHandler = handler;
    }),
    removeEventListener: vi.fn(),
  };

  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: serviceWorker,
  });

  return {
    registration,
    postMessage,
    activate: () => controllerChangeHandler?.(),
  };
}

function stubReducedMotion(enabled: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn().mockImplementation((query: string) => ({
      matches: enabled && query === '(prefers-reduced-motion: reduce)',
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  );
}

describe('UpdateNotification', () => {
  beforeEach(() => {
    vi.stubEnv('PROD', true);
    reloadMock = vi.fn();
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...originalLocation, reload: reloadMock },
    });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ buildId: 'new-build-id', version: '2.0.0' }),
      }),
    );
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: originalServiceWorker,
    });
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: originalLocation,
    });
  });

  it('shows the update available state with real version info and actions', async () => {
    const { postMessage } = installServiceWorkerMock();

    render(<UpdateNotification />);

    expect(await screen.findByText('A new SubTrack update is ready')).toBeInTheDocument();
    expect(await screen.findByText('v2.0.0')).toBeInTheDocument();
    expect(screen.getByText('Refresh to load the latest features and fixes.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Update now' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Later' })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Dismiss update notification' }),
    ).toBeInTheDocument();
    expect(postMessage).not.toHaveBeenCalled();
  });

  it('hides version info when no real new version data exists', async () => {
    installServiceWorkerMock();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ buildId: 'new-build-id' }),
      }),
    );

    render(<UpdateNotification />);

    expect(await screen.findByText('A new SubTrack update is ready')).toBeInTheDocument();
    expect(screen.queryByText(/^v\d+\./)).not.toBeInTheDocument();
  });

  it('keeps the SKIP_WAITING update flow and prevents duplicate update requests', async () => {
    const { postMessage, activate } = installServiceWorkerMock();
    render(<UpdateNotification />);

    const updateButton = await screen.findByRole('button', { name: 'Update now' });
    fireEvent.click(updateButton);
    fireEvent.click(updateButton);

    await waitFor(() => {
      expect(postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    });
    expect(postMessage).toHaveBeenCalledTimes(1);

    // The update is now running with an indeterminate, disabled control.
    const updatingButton = await screen.findByRole('button', { name: /Updating/ });
    expect(updatingButton).toBeDisabled();
    expect(updatingButton).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByText('Updating SubTrack…')).toBeInTheDocument();
    fireEvent.click(updatingButton);
    expect(postMessage).toHaveBeenCalledTimes(1);

    // Resolve the real worker activation so the pending flow finishes.
    await act(async () => {
      activate();
    });
    await waitFor(
      () => {
        expect(reloadMock).toHaveBeenCalledTimes(1);
      },
      { timeout: 4000 },
    );
  });

  it('shows update complete only after controllerchange confirms activation, then reloads', async () => {
    const { activate } = installServiceWorkerMock();
    render(<UpdateNotification />);

    fireEvent.click(await screen.findByRole('button', { name: 'Update now' }));
    await screen.findByText('Updating SubTrack…');
    expect(screen.queryByText('Update complete')).not.toBeInTheDocument();

    await act(async () => {
      activate();
    });

    expect(await screen.findByText('Update complete')).toBeInTheDocument();
    expect(screen.getByText('SubTrack is up to date. Reloading now…')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Update now' })).not.toBeInTheDocument();
    expect(reloadMock).not.toHaveBeenCalled();

    await waitFor(
      () => {
        expect(reloadMock).toHaveBeenCalledTimes(1);
      },
      { timeout: 4000 },
    );
  });

  it('reloads directly without showing completion when no waiting worker exists', async () => {
    const { registration } = installServiceWorkerMock({ waiting: false });
    render(<UpdateNotification />);

    fireEvent.click(await screen.findByRole('button', { name: 'Update now' }));

    await waitFor(() => {
      expect(registration.unregister).toHaveBeenCalled();
    });
    await waitFor(() => {
      expect(reloadMock).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByText('Update complete')).not.toBeInTheDocument();
  });

  it('dismisses the card with Later and does not immediately re-show it', async () => {
    installServiceWorkerMock();
    render(<UpdateNotification />);

    fireEvent.click(await screen.findByRole('button', { name: 'Later' }));

    await waitFor(() => {
      expect(screen.queryByText('A new SubTrack update is ready')).not.toBeInTheDocument();
    });

    // Another update check during the snooze window must keep the card hidden.
    await act(async () => {
      window.dispatchEvent(new Event('focus'));
      await Promise.resolve();
    });
    expect(screen.queryByText('A new SubTrack update is ready')).not.toBeInTheDocument();
  });

  it('dismisses the card with the close control', async () => {
    installServiceWorkerMock();
    render(<UpdateNotification />);

    fireEvent.click(
      await screen.findByRole('button', { name: 'Dismiss update notification' }),
    );

    await waitFor(() => {
      expect(screen.queryByText('A new SubTrack update is ready')).not.toBeInTheDocument();
    });
  });

  it('uses responsive, centered layout classes for mobile and desktop', async () => {
    installServiceWorkerMock();
    render(<UpdateNotification />);

    const card = await screen.findByRole('status');
    const overlay = card.parentElement;
    expect(overlay?.className).toContain('fixed');
    expect(overlay?.className).toContain('inset-0');
    expect(overlay?.className).toContain('items-center');
    expect(overlay?.className).toContain('justify-center');
    expect(card.className).toContain('w-full');
    expect(card.className).toContain('max-w-[380px]');
    expect(card.className).toContain('sm:max-w-[404px]');
    expect(screen.getByRole('button', { name: 'Update now' }).className).toContain('min-h-11');
    expect(screen.getByRole('button', { name: 'Later' }).className).toContain('min-h-11');
  });

  it('renders and stays functional when prefers-reduced-motion is enabled', async () => {
    stubReducedMotion(true);
    installServiceWorkerMock();

    render(<UpdateNotification />);

    expect(await screen.findByText('A new SubTrack update is ready')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Later' }));
    await waitFor(() => {
      expect(screen.queryByText('A new SubTrack update is ready')).not.toBeInTheDocument();
    });
  });
});
