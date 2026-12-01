import { useEffect, useRef, useState } from "react";

/**
 * Fetches derived data whenever `key` changes. Requests are throttled to one per
 * `interval` ms, the latest input always wins, and stale responses are aborted.
 */
export function useAsyncData<T, I>(
  input: I | null,
  key: string,
  fetcher: (input: I, signal: AbortSignal) => Promise<T>,
  interval = 120,
) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const latest = useRef({ input, fetcher });
  latest.current = { input, fetcher };
  const lastRun = useRef(0);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => {
    if (latest.current.input === null) return;
    const wait = Math.max(0, interval - (performance.now() - lastRun.current));
    const timer = window.setTimeout(() => {
      const { input: current, fetcher: run } = latest.current;
      if (current === null) return;
      lastRun.current = performance.now();
      controller.current?.abort();
      const ctrl = new AbortController();
      controller.current = ctrl;
      setLoading(true);
      run(current, ctrl.signal)
        .then((res) => {
          if (ctrl.signal.aborted) return;
          setData(res);
          setError(null);
        })
        .catch((err: unknown) => {
          if (ctrl.signal.aborted || (err instanceof DOMException && err.name === "AbortError")) return;
          setError(err instanceof Error ? err.message : String(err));
        })
        .finally(() => {
          if (!ctrl.signal.aborted) setLoading(false);
        });
    }, wait);
    return () => window.clearTimeout(timer);
  }, [key, interval]);

  useEffect(() => () => controller.current?.abort(), []);

  return { data, error, loading };
}
