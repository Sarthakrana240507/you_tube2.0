import { useCallback, useEffect, useState } from "react";
import api, { errorMessage } from "./axiosinstance";

/**
 * GET `url` with loading, error and reload. Pass null while the url is not known yet.
 * Data from a previous url is never shown for the new one.
 */
export function useApi<T>(url: string | null) {
  const [result, setResult] = useState<{ url: string | null; data?: T; error?: string }>({ url: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!url) return;
    let active = true;
    api
      .get<T>(url)
      .then((response) => active && setResult({ url, data: response.data }))
      .catch((error) => active && setResult({ url, error: errorMessage(error) }));
    return () => {
      active = false;
    };
  }, [url, attempt]);

  const current = url !== null && result.url === url;

  const reload = useCallback(() => {
    setResult({ url: null });
    setAttempt((n) => n + 1);
  }, []);

  /** Update the loaded data without fetching again. */
  const setData = useCallback((update: (data: T) => T) => {
    setResult((previous) =>
      previous.data === undefined ? previous : { ...previous, data: update(previous.data) }
    );
  }, []);

  return {
    data: current ? result.data : undefined,
    error: current ? result.error : undefined,
    loading: !current,
    reload,
    setData,
  };
}
