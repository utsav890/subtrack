import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { ExpenseCategory, SplitMethod } from '../types/domain';
import {
  apiClient,
  abortRequest,
  abortAllRequests,
  getInFlightCount,
} from './apiClient';

// ---------------------------------------------------------------------------
// Test harness
// ---------------------------------------------------------------------------

// Node/vitest (node environment) does not provide localStorage; stub it so
// apiClient can read the bearer token.
const localStorageStore = new Map<string, string>();

beforeEach(() => {
  localStorageStore.clear();
  vi.unstubAllGlobals();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => localStorageStore.get(k) ?? null,
    setItem: (k: string, v: string) => localStorageStore.set(k, v),
    removeItem: (k: string) => localStorageStore.delete(k),
  } as unknown as Storage);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

// Builds a fetch mock that honours AbortSignal: aborting the controller rejects
// the fetch with a DOMException named 'AbortError', mirroring real browsers.
// Returns { fn, fetchCount, resolve, gate, lastSignal }.
//   resolve(body)   — unblocks the fetch and resolves with the given body
//   reject(err)     — unblocks the fetch and rejects with the given error
//   gate            — promise that resolves when the fetch is allowed to proceed
function makeFetchMock() {
  let resolveFetch: (v: unknown) => void;
  let rejectFetch: (e: unknown) => void;
  const gate = new Promise((res, rej) => {
    resolveFetch = res;
    rejectFetch = rej;
  });
  let fetchCount = 0;
  let lastSignal: AbortSignal | undefined;
  const fn = vi.fn(async (_input: string, init?: RequestInit): Promise<Response> => {
    fetchCount += 1;
    lastSignal = init?.signal ?? undefined;
    const signal = init?.signal ?? undefined;
    return new Promise((resolve, reject) => {
      const onAbort = () => {
        reject(new DOMException('The user aborted a request.', 'AbortError'));
      };
      if (signal?.aborted) {
        onAbort();
        return;
      }
      signal?.addEventListener('abort', onAbort, { once: true });
      gate.then(
        (body) => {
          signal?.removeEventListener('abort', onAbort);
          resolve(
            new Response(JSON.stringify(body), {
              status: 200,
              headers: { 'content-type': 'application/json' },
            }),
          );
        },
        (err) => {
          signal?.removeEventListener('abort', onAbort);
          reject(err);
        },
      );
    });
  });
  return {
    fn,
    fetchCount: () => fetchCount,
    resolve: (body: unknown) => resolveFetch(body),
    reject: (err: unknown) => rejectFetch(err),
    gate,
    lastSignal: () => lastSignal,
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('apiClient GET deduplication', () => {
  it('dedupes two concurrent GET requests to the same endpoint (one fetch, shared result)', async () => {
    const { fn, resolve } = makeFetchMock();
    vi.stubGlobal('fetch', fn);

    const p1 = apiClient.listGroups();
    const p2 = apiClient.listGroups();

    // Both calls are in flight concurrently but share a single network request.
    expect(getInFlightCount()).toBe(1);

    resolve({ groups: [] });
    const [r1, r2] = await Promise.all([p1, p2]);

    expect(fn).toHaveBeenCalledTimes(1);
    expect(r1).toEqual(r2);
    expect(getInFlightCount()).toBe(0);
  });

  it('shares one fetch among three or more concurrent consumers', async () => {
    const { fn, resolve } = makeFetchMock();
    vi.stubGlobal('fetch', fn);

    const p1 = apiClient.listGroups();
    const p2 = apiClient.listGroups();
    const p3 = apiClient.listGroups();
    const p4 = apiClient.listGroups();

    expect(getInFlightCount()).toBe(1);
    expect(fn).toHaveBeenCalledTimes(1);

    resolve({ groups: [{ id: 'g1', name: 'Group 1' }] });
    const results = await Promise.all([p1, p2, p3, p4]);

    expect(fn).toHaveBeenCalledTimes(1);
    expect(results).toHaveLength(4);
    results.forEach((r) => expect(r).toEqual(results[0]));
    expect(getInFlightCount()).toBe(0);
  });

  it('allows a subsequent identical GET after the first settles', async () => {
    const { fn, resolve } = makeFetchMock();
    vi.stubGlobal('fetch', fn);

    const p = apiClient.listGroups(); // gate not yet resolved; do not await yet
    resolve({ groups: [] });
    await p;
    expect(getInFlightCount()).toBe(0);
    expect(fn).toHaveBeenCalledTimes(1);

    await apiClient.listGroups();
    resolve({ groups: [] });
    expect(getInFlightCount()).toBe(0);
    expect(fn).toHaveBeenCalledTimes(2);
  });
});

describe('apiClient AbortController cancellation', () => {
  it('aborts a sole-consumer GET request', async () => {
    const { fn, resolve } = makeFetchMock();
    vi.stubGlobal('fetch', fn);

    const p = apiClient.listGroups();
    const cancelled = abortRequest('GET', '/groups');

    expect(cancelled).toBe(true);
    expect(getInFlightCount()).toBe(0);

    // Resolving the gate has no effect: the fetch was already aborted.
    resolve({ groups: [] });
    await expect(p).rejects.toMatchObject({ code: 'ABORTED' });
  });

  it('aborts all in-flight requests on logout', async () => {
    const { fn, resolve } = makeFetchMock();
    vi.stubGlobal('fetch', fn);

    const p = apiClient.listGroups();
    abortAllRequests();

    expect(getInFlightCount()).toBe(0);
    resolve({ groups: [] });
    await expect(p).rejects.toMatchObject({ code: 'ABORTED' });
  });

  it('does not abort a shared GET when one consumer detaches — refCount stays non-negative', async () => {
    const { fn, resolve } = makeFetchMock();
    vi.stubGlobal('fetch', fn);

    const p1 = apiClient.listGroups(); // consumer 1
    const p2 = apiClient.listGroups(); // consumer 2 shares the same promise
    const p3 = apiClient.listGroups(); // consumer 3 shares the same promise
    expect(getInFlightCount()).toBe(1);
    expect(fn).toHaveBeenCalledTimes(1);

    // Consumer 1 detaches/aborts. refCount must NOT go negative: consumer 2's and 3's
    // `finally` blocks will each decrement refCount normally when the promise settles.
    abortRequest('GET', '/groups');
    expect(getInFlightCount()).toBe(1); // still tracked for remaining consumers
    expect(fn).toHaveBeenCalledTimes(1); // fetch NOT aborted

    resolve({ groups: [] });
    const [r1, r2, r3] = await Promise.all([p1, p2, p3]);
    expect(fn).toHaveBeenCalledTimes(1); // only one network request
    expect(r1).toEqual(r2);
    expect(r2).toEqual(r3);
    expect(getInFlightCount()).toBe(0); // entry cleaned up
  });

  it('refCount never goes negative when all consumers detach via abortRequest', async () => {
    const { fn, resolve } = makeFetchMock();
    vi.stubGlobal('fetch', fn);

    const p1 = apiClient.listGroups();
    const p2 = apiClient.listGroups();
    expect(getInFlightCount()).toBe(1);

    // Both consumers detach. refCount stays at 2 (untouched by abortRequest).
    abortRequest('GET', '/groups');
    abortRequest('GET', '/groups');
    expect(getInFlightCount()).toBe(1);

    resolve({ groups: [] });
    await Promise.all([p1, p2]);
    expect(getInFlightCount()).toBe(0);
  });

  it('allows a new identical GET after a previous one was aborted', async () => {
    const { fn, resolve } = makeFetchMock();
    vi.stubGlobal('fetch', fn);

    const p1 = apiClient.listGroups();
    abortRequest('GET', '/groups');
    await expect(p1).rejects.toMatchObject({ code: 'ABORTED' });

    // A new identical GET can now proceed (entry was cleaned up).
    const p2 = apiClient.listGroups();
    expect(getInFlightCount()).toBe(1);
    resolve({ groups: [] });
    await p2;
    expect(fn).toHaveBeenCalledTimes(2); // one aborted + one new
    expect(getInFlightCount()).toBe(0);
  });

  it('removes stale entries from the in-flight Map after all consumers settle', async () => {
    const { fn, resolve } = makeFetchMock();
    vi.stubGlobal('fetch', fn);

    const p1 = apiClient.listGroups();
    const p2 = apiClient.listGroups();
    expect(getInFlightCount()).toBe(1);

    resolve({ groups: [] });
    await Promise.all([p1, p2]);
    expect(getInFlightCount()).toBe(0);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});

describe('apiClient network errors', () => {
  it('surfaces non-abort fetch failures as ApiError with NETWORK_ERROR code', async () => {
    const fn = vi.fn(async (): Promise<Response> => {
      throw new TypeError('Failed to fetch');
    });
    vi.stubGlobal('fetch', fn);

    await expect(apiClient.listGroups()).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
      statusCode: 0,
    });
    expect(fn).toHaveBeenCalledTimes(1);
    expect(getInFlightCount()).toBe(0);
  });

  it('surfaces fetch failures rejected through the shared promise gate', async () => {
    let rejectFetch: ((e: unknown) => void) | undefined;
    const gate = new Promise((_res, rej) => {
      rejectFetch = rej;
    });
    let fetchCount = 0;
    const fn = vi.fn(async (): Promise<Response> => {
      fetchCount += 1;
      return new Promise((_resolve, reject) => {
        gate.then(
          (_body) => {
            // never reached: we reject the gate instead
          },
          (err) => {
            reject(err);
          },
        );
      });
    });
    vi.stubGlobal('fetch', fn);

    // Reject the gate so the shared promise fails.
    rejectFetch!(new Error('boom'));

    await expect(apiClient.listGroups()).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
    });
    expect(fetchCount).toBe(1);
    expect(getInFlightCount()).toBe(0);
  });
});

describe('apiClient abort safety edge cases', () => {
  it('abortRequest on a key with no in-flight entry is a safe no-op', async () => {
    const { fn, resolve } = makeFetchMock();
    vi.stubGlobal('fetch', fn);

    // No request in flight: abortRequest returns false, no error.
    expect(abortRequest('GET', '/groups')).toBe(false);
    expect(getInFlightCount()).toBe(0);

    // After a request settles, abortRequest is also a no-op.
    const p = apiClient.listGroups();
    resolve({ groups: [] });
    await p;
    expect(abortRequest('GET', '/groups')).toBe(false);
    expect(getInFlightCount()).toBe(0);
  });

  it('allows a new identical GET after a previous one was aborted', async () => {
    const { fn, resolve } = makeFetchMock();
    vi.stubGlobal('fetch', fn);

    const p1 = apiClient.listGroups();
    abortRequest('GET', '/groups');
    await expect(p1).rejects.toMatchObject({ code: 'ABORTED' });

    // A new identical GET can now proceed (entry was cleaned up).
    const p2 = apiClient.listGroups();
    expect(getInFlightCount()).toBe(1);
    resolve({ groups: [] });
    await p2;
    expect(fn).toHaveBeenCalledTimes(2); // one aborted + one new
    expect(getInFlightCount()).toBe(0);
  });

  it('abortAllRequests clears all entries so subsequent GETs proceed normally', async () => {
    const { fn, resolve } = makeFetchMock();
    vi.stubGlobal('fetch', fn);

    const p1 = apiClient.listGroups();
    const p2 = apiClient.listGroups();
    expect(getInFlightCount()).toBe(1);

    abortAllRequests();
    expect(getInFlightCount()).toBe(0);

    resolve({ groups: [] });
    await expect(p1).rejects.toMatchObject({ code: 'ABORTED' });
    await expect(p2).rejects.toMatchObject({ code: 'ABORTED' });

    // After logout cleanup, a fresh request works.
    const p3 = apiClient.listGroups();
    expect(getInFlightCount()).toBe(1);
    resolve({ groups: [] });
    await p3;
    expect(getInFlightCount()).toBe(0);
    expect(fn).toHaveBeenCalledTimes(2); // aborted + new
  });
});

describe('apiClient mutations are never deduplicated', () => {
  it('issues a separate fetch for every mutation (POST createExpense)', async () => {
    let fetchCount = 0;
    const fn = vi.fn(async (_input: string): Promise<Response> => {
      fetchCount += 1;
      return new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fn);

    const payload = {
      groupId: 'g1',
      title: 'Expense',
      amount: 10,
      category: 'food' as ExpenseCategory,
      date: '2026-01-01',
      participants: ['m1'],
      splitMethod: 'equal' as SplitMethod,
    };

    await apiClient.createExpense(payload);
    await apiClient.createExpense(payload);

    expect(fetchCount).toBe(2);
    expect(fn).toHaveBeenCalledTimes(2);
    expect(fn.mock.calls.every((c) => String(c[0]).endsWith('/expenses'))).toBe(true);
    expect(getInFlightCount()).toBe(0);
  });

  it('does not deduplicate POST, PUT, PATCH, or DELETE mutations', async () => {
    let fetchCount = 0;
    const fn = vi.fn(async (): Promise<Response> => {
      fetchCount += 1;
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fn);

    await apiClient.createGroup({ name: 'G', description: 'd' });
    await apiClient.updateGroup('g1', { name: 'G2' });
    await apiClient.deleteGroup('g1');

    expect(fetchCount).toBe(3);
    expect(getInFlightCount()).toBe(0);
  });
});
