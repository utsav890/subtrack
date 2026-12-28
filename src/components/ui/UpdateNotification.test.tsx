import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

vi.mock('../../lib/appVersion', () => ({
  APP_VERSION: '1.0.0',
  APP_BUILD_ID: 'current-build-id',
  APP_BUILD_DATE: '2026-01-01T00:00:00.000Z',
}));

import { UpdateNotification } from './UpdateNotification';

describe('UpdateNotification', () => {
  const originalServiceWorker = navigator.serviceWorker;
  const originalLocation = window.location;

  beforeEach(() => {
    vi.stubEnv('PROD', true);
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...originalLocation, reload: vi.fn() },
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

  it('renders the update notification when a new version is detected and preserves Update button handler', async () => {
    const postMessage = vi.fn();
    const mockWaitingWorker = {
      postMessage,
      state: 'installed',
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    };
    const mockRegistration = {
      waiting: mockWaitingWorker,
      installing: null,
      update: vi.fn().mockResolvedValue(undefined),
      unregister: vi.fn().mockResolvedValue(true),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    };

    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: {
        register: vi.fn().mockResolvedValue(mockRegistration),
        getRegistration: vi.fn().mockResolvedValue(mockRegistration),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      },
    });

    render(<UpdateNotification />);

    const heading = await screen.findByText(/New version.*available/i);
    expect(heading).toBeInTheDocument();

    const updateButton = screen.getByRole('button', { name: /update/i });
    fireEvent.click(updateButton);

    await waitFor(() => {
      expect(postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    });
  });

  it('renders cleanly when prefers-reduced-motion is enabled', async () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockImplementation((query: string) => ({
        matches: query === '(prefers-reduced-motion: reduce)',
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    );

    const mockRegistration = {
      waiting: null,
      installing: null,
      update: vi.fn().mockResolvedValue(undefined),
      unregister: vi.fn().mockResolvedValue(true),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    };

    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: {
        register: vi.fn().mockResolvedValue(mockRegistration),
        getRegistration: vi.fn().mockResolvedValue(mockRegistration),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      },
    });

    render(<UpdateNotification />);

    expect(await screen.findByText(/New version.*available/i)).toBeInTheDocument();
  });
});
