import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError, unwrap, type Res } from './api';

export type TimesheetView = Res<'MyTimesheets_get'>;
export type DayView = TimesheetView['days'][number];
export type DayInput = Pick<DayView, 'date' | 'value' | 'offReason' | 'location' | 'note'>;
export type SaveState = 'saved' | 'saving' | 'unsaved' | 'error';

const storageKey = (id: string) => `wirky.timesheet.pending.${id}`;
export const timesheetKey = (id: string) => ['timesheet', id] as const;

async function readPending(id: string): Promise<Record<string, DayInput>> {
  try {
    const raw = await AsyncStorage.getItem(storageKey(id));
    return raw ? (JSON.parse(raw) as Record<string, DayInput>) : {};
  } catch {
    return {};
  }
}

async function writePending(id: string, pending: Record<string, DayInput>) {
  try {
    if (Object.keys(pending).length)
      await AsyncStorage.setItem(storageKey(id), JSON.stringify(pending));
    else await AsyncStorage.removeItem(storageKey(id));
  } catch {
    // Storage unavailable: edits stay in memory only.
  }
}

/**
 * TS-04 + NF-05: drafts save automatically. Edits are kept on the device until the API confirms them,
 * so a poor connection never loses work; the UI shows a "not yet saved" state meanwhile.
 */
export function useTimesheetDraft(id: string, server: TimesheetView | undefined) {
  const qc = useQueryClient();
  const [pending, setPending] = useState<Record<string, DayInput>>({});
  const [state, setState] = useState<SaveState>('saved');
  const [error, setError] = useState<string | null>(null);
  const pendingRef = useRef(pending);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlight = useRef<Promise<boolean> | null>(null);
  pendingRef.current = pending;

  const flush = useCallback(async (): Promise<boolean> => {
    if (inFlight.current) await inFlight.current;
    const toSend = pendingRef.current;
    if (!Object.keys(toSend).length) return true;
    const run = (async () => {
      setState('saving');
      try {
        const view = await unwrap(
          api.PATCH('/api/v1/me/timesheets/{id}', {
            params: { path: { id } },
            body: { days: Object.values(toSend) },
          }),
        );
        qc.setQueryData(timesheetKey(id), view);
        // Keep anything edited while the request was in flight.
        const rest = Object.fromEntries(
          Object.entries(pendingRef.current).filter(
            ([d, v]) => JSON.stringify(v) !== JSON.stringify(toSend[d]),
          ),
        );
        setPending(rest);
        await writePending(id, rest);
        setState(Object.keys(rest).length ? 'unsaved' : 'saved');
        setError(null);
        void qc.invalidateQueries({ queryKey: ['home'] });
        return true;
      } catch (e) {
        if (e instanceof ApiError && e.status < 500) {
          // Rejected by the server (e.g. timesheet already submitted): drop local edits, reload.
          setPending({});
          await writePending(id, {});
          setError(e.problem.title);
          setState('error');
          void qc.invalidateQueries({ queryKey: timesheetKey(id) });
          return false;
        }
        setState('unsaved');
        return false;
      }
    })();
    inFlight.current = run;
    const ok = await run;
    inFlight.current = null;
    return ok;
  }, [id, qc]);

  // Restore edits saved on the device, then try to send them.
  useEffect(() => {
    let alive = true;
    void readPending(id).then((p) => {
      if (!alive || !Object.keys(p).length) return;
      setPending(p);
      setState('unsaved');
      pendingRef.current = p;
      void flush();
    });
    return () => {
      alive = false;
    };
  }, [id, flush]);

  // Retry when the connection comes back, and every 15 s while something is unsaved.
  useEffect(() => {
    const unsub = NetInfo.addEventListener((s) => {
      if (s.isConnected && Object.keys(pendingRef.current).length) void flush();
    });
    const interval = setInterval(() => {
      if (Object.keys(pendingRef.current).length && !inFlight.current) void flush();
    }, 15_000);
    return () => {
      unsub();
      clearInterval(interval);
    };
  }, [flush]);

  const setDay = useCallback(
    (day: DayInput) => {
      const next = { ...pendingRef.current, [day.date]: day };
      pendingRef.current = next;
      setPending(next);
      setState('unsaved');
      void writePending(id, next);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), 700);
    },
    [id, flush],
  );

  const days: DayView[] = (server?.days ?? []).map((d) =>
    pending[d.date] ? { ...d, ...pending[d.date] } : d,
  );
  return { days, setDay, state, error, flush, hasPending: Object.keys(pending).length > 0 };
}
