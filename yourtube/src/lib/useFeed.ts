import { useCallback, useEffect, useRef, useState } from "react";
import type { Page, Video } from "@/types";
import api, { errorMessage } from "./axiosinstance";

interface State {
  key: string | null;
  items: Video[];
  page: number;
  hasMore: boolean;
  total: number;
  before?: string;
  error?: string;
  loadingMore?: boolean;
  moreError?: string;
}

const empty: State = { key: null, items: [], page: 0, hasMore: false, total: 0 };

/** A paged video list. Pass null until it is known which list to load. */
export function useFeed(url: string | null) {
  const [state, setState] = useState<State>(empty);
  const [attempt, setAttempt] = useState(0);
  const key = url === null ? null : `${url}#${attempt}`;
  // Answers for a list that is no longer on screen are dropped.
  const currentKey = useRef(key);
  const requested = useRef("");

  useEffect(() => {
    currentKey.current = key;
    requested.current = "";
    if (!url) return;
    api
      .get<Page<Video>>(url)
      .then(({ data }) => currentKey.current === key && setState({ ...data, key }))
      .catch((error) => currentKey.current === key && setState({ ...empty, key, error: errorMessage(error) }));
  }, [url, key]);

  const current = key !== null && state.key === key;
  const { page, before, hasMore, loadingMore } = state;

  const loadMore = useCallback(() => {
    const next = `${key}:${page + 1}`;
    if (!url || !current || !hasMore || loadingMore || requested.current === next) return;
    requested.current = next;
    setState((s) => ({ ...s, loadingMore: true, moreError: undefined }));
    api
      .get<Page<Video>>(url, { params: { page: page + 1, before } })
      .then(({ data }) => {
        if (currentKey.current !== key) return;
        setState((s) => {
          const seen = new Set(s.items.map((video) => video._id));
          return { ...s, ...data, items: [...s.items, ...data.items.filter((video) => !seen.has(video._id))], loadingMore: false };
        });
      })
      .catch((error) => {
        if (currentKey.current !== key) return;
        requested.current = "";
        setState((s) => ({ ...s, loadingMore: false, moreError: errorMessage(error) }));
      });
  }, [url, key, current, page, before, hasMore, loadingMore]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);

  return {
    items: current ? state.items : [],
    total: current ? state.total : 0,
    hasMore: current && state.hasMore,
    error: current ? state.error : undefined,
    moreError: current ? state.moreError : undefined,
    loadingMore: current && Boolean(state.loadingMore),
    loading: !current,
    loadMore,
    reload,
  };
}
