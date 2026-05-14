// React context for the forum snapshot. Loaded asynchronously from
// /api/forum-snapshot, hydrated synchronously from localStorage on first
// paint. Exposes derived helpers (per-CIP mentions, mention-count index,
// group label lookup) memoised against snapshot identity so consumer
// renders stay cheap.

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  buildSnapshotMentionsIndex,
  type ForumMessage,
  type ForumSnapshot,
  fetchForumSnapshot,
  getGroupLabel as labelForGroup,
  getMentionsForCip as mentionsForCip,
  readCachedSnapshot,
  writeCachedSnapshot,
} from "../utils/forum";

interface ForumContextValue {
  snapshot: ForumSnapshot | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  mentionsIndex: Map<number, number>;
  getMentionsForCip: (cipNum: number) => ForumMessage[];
  getGroupLabel: (slug: string) => string;
}

const ForumContext = createContext<ForumContextValue | null>(null);

export function ForumProvider({ children }: { children: ReactNode }) {
  const [snapshot, setSnapshot] = useState<ForumSnapshot | null>(() =>
    readCachedSnapshot(),
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Track the most-recent in-flight fetch so a slow background refresh
  // doesn't clobber a fresher response that landed first.
  const fetchSeqRef = useRef(0);

  const refresh = useCallback(async () => {
    const seq = ++fetchSeqRef.current;
    setLoading(true);
    setError(null);
    try {
      const fresh = await fetchForumSnapshot();
      if (seq !== fetchSeqRef.current) return;
      setSnapshot(fresh);
      writeCachedSnapshot(fresh);
    } catch (e) {
      if (seq !== fetchSeqRef.current) return;
      const msg = (e as Error).message || String(e);
      setError(msg);
    } finally {
      if (seq === fetchSeqRef.current) setLoading(false);
    }
  }, []);

  // Fetch once on mount. The cached snapshot is shown immediately if
  // present; this refresh runs in the background and swaps in fresh data
  // when it arrives.
  useEffect(() => {
    refresh();
  }, [refresh]);

  const mentionsIndex = useMemo(
    () => buildSnapshotMentionsIndex(snapshot),
    [snapshot],
  );

  const getMentionsForCipMemo = useCallback(
    (cipNum: number) => mentionsForCip(snapshot, cipNum),
    [snapshot],
  );

  const getGroupLabelMemo = useCallback(
    (slug: string) => labelForGroup(snapshot, slug),
    [snapshot],
  );

  const value = useMemo<ForumContextValue>(
    () => ({
      snapshot,
      loading,
      error,
      refresh,
      mentionsIndex,
      getMentionsForCip: getMentionsForCipMemo,
      getGroupLabel: getGroupLabelMemo,
    }),
    [
      snapshot,
      loading,
      error,
      refresh,
      mentionsIndex,
      getMentionsForCipMemo,
      getGroupLabelMemo,
    ],
  );

  return (
    <ForumContext.Provider value={value}>{children}</ForumContext.Provider>
  );
}

export function useForum(): ForumContextValue {
  const ctx = useContext(ForumContext);
  if (!ctx) {
    throw new Error("useForum must be used inside <ForumProvider>");
  }
  return ctx;
}
