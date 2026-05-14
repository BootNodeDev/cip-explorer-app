// Side-panel reader for a single forum post. Lazily fetches the full body
// via /api/forum-message (cached at the edge for 24h). Plain-text render
// only — no HTML injection, no DOMPurify in the bundle. The original
// post stays one click away on groups.io for the rich view.

import { useEffect, useRef, useState } from "react";
import { useForum } from "../hooks/useForum";
import { type ForumPostBody, fetchForumMessage } from "../utils/forum";

interface ForumPostReaderProps {
  url: string;
  // Caller-supplied label for the back chip ("cip-0056", "Forum", etc.) —
  // the reader stays agnostic about where the user came from.
  backLabel: string;
  onBack: () => void;
}

function formatDate(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function ForumPostReader({ url, backLabel, onBack }: ForumPostReaderProps) {
  const { getGroupLabel } = useForum();
  const [post, setPost] = useState<ForumPostBody | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Bumped by the retry button to re-trigger the useEffect even though `url`
  // hasn't changed. Cheaper than juggling a separate "fetch" function out
  // of the effect.
  const [retryCount, setRetryCount] = useState(0);
  const fetchSeqRef = useRef(0);

  useEffect(() => {
    // retryCount is referenced here so Biome's useExhaustiveDependencies
    // sees it as "used" — without this read it'd flag the dep as
    // unnecessary and auto-fix would strip our retry trigger.
    void retryCount;
    const seq = ++fetchSeqRef.current;
    const ctrl = new AbortController();
    setPost(null);
    setError(null);
    setLoading(true);

    fetchForumMessage(url, ctrl.signal)
      .then((body) => {
        if (seq !== fetchSeqRef.current) return;
        setPost(body);
        setLoading(false);
      })
      .catch((e: Error) => {
        if (seq !== fetchSeqRef.current) return;
        if (e.name === "AbortError") return;
        setError(e.message || String(e));
        setLoading(false);
      });

    return () => {
      ctrl.abort();
    };
  }, [url, retryCount]);

  return (
    <div className="post-reader">
      <div className="post-reader-bar">
        <button
          type="button"
          className="post-reader-back"
          onClick={onBack}
          aria-label={`Back to ${backLabel}`}
        >
          ← {backLabel}
        </button>
        <a
          className="post-reader-external"
          href={url}
          target="_blank"
          rel="noopener noreferrer"
        >
          Open on groups.io ↗
        </a>
      </div>

      {loading && (
        <div className="post-reader-loading">
          <div className="loader-pulse" />
          <div className="loader-text">Fetching forum post…</div>
        </div>
      )}

      {error && !loading && (
        <div className="post-reader-error">
          <div className="post-reader-error-title">Couldn't load post</div>
          <div className="post-reader-error-msg">{error}</div>
          <div className="post-reader-error-actions">
            <button
              type="button"
              className="post-reader-retry"
              onClick={() => setRetryCount((n) => n + 1)}
            >
              ↻ Try again
            </button>
            <a href={url} target="_blank" rel="noopener noreferrer">
              Open original ↗
            </a>
          </div>
        </div>
      )}

      {post && !loading && !error && (
        <article className="post-reader-body">
          <header className="post-reader-head">
            <h2 className="post-reader-subject">{post.subject}</h2>
            <div className="post-reader-meta">
              <span
                className={`forum-group-chip group-${post.group}`}
                title={post.group}
              >
                {getGroupLabel(post.group)}
              </span>
              <span className="post-reader-author">{post.author}</span>
              <span className="post-reader-date">
                · {formatDate(post.publishedAt)}
              </span>
            </div>
          </header>
          <div className="post-reader-text">{post.bodyText}</div>
          {post.truncated && (
            <div className="post-reader-truncated">
              Body truncated.{" "}
              <a href={url} target="_blank" rel="noopener noreferrer">
                Read the full post on groups.io ↗
              </a>
            </div>
          )}
        </article>
      )}
    </div>
  );
}

export default ForumPostReader;
