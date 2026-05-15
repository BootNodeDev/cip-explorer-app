import { useEffect } from "react";

const STATIC_TITLE = document.title;
const STATIC_DESC = (() => {
  const el = document.querySelector<HTMLMetaElement>(
    'meta[name="description"]',
  );
  return el?.content ?? "";
})();
const STATIC_OG_TITLE = (() => {
  const el = document.querySelector<HTMLMetaElement>(
    'meta[property="og:title"]',
  );
  return el?.content ?? "";
})();
const STATIC_TW_TITLE = (() => {
  const el = document.querySelector<HTMLMetaElement>(
    'meta[name="twitter:title"]',
  );
  return el?.content ?? "";
})();
const STATIC_OG_DESC = (() => {
  const el = document.querySelector<HTMLMetaElement>(
    'meta[property="og:description"]',
  );
  return el?.content ?? "";
})();
const STATIC_TW_DESC = (() => {
  const el = document.querySelector<HTMLMetaElement>(
    'meta[name="twitter:description"]',
  );
  return el?.content ?? "";
})();

interface DocumentMeta {
  title: string | null;
  description: string | null;
}

export function useDocumentMeta({ title, description }: DocumentMeta): void {
  useEffect(() => {
    const resolvedTitle = title ?? STATIC_TITLE;
    document.title = resolvedTitle;

    const descEl = document.querySelector<HTMLMetaElement>(
      'meta[name="description"]',
    );
    const ogDescEl = document.querySelector<HTMLMetaElement>(
      'meta[property="og:description"]',
    );
    const twDescEl = document.querySelector<HTMLMetaElement>(
      'meta[name="twitter:description"]',
    );
    const ogTitleEl = document.querySelector<HTMLMetaElement>(
      'meta[property="og:title"]',
    );
    const twTitleEl = document.querySelector<HTMLMetaElement>(
      'meta[name="twitter:title"]',
    );

    if (descEl) descEl.content = description ?? STATIC_DESC;
    if (ogDescEl) ogDescEl.content = description ?? STATIC_OG_DESC;
    if (twDescEl) twDescEl.content = description ?? STATIC_TW_DESC;
    if (ogTitleEl) ogTitleEl.content = title ?? STATIC_OG_TITLE;
    if (twTitleEl) twTitleEl.content = title ?? STATIC_TW_TITLE;

    return () => {
      document.title = STATIC_TITLE;
      if (descEl) descEl.content = STATIC_DESC;
      if (ogDescEl) ogDescEl.content = STATIC_OG_DESC;
      if (twDescEl) twDescEl.content = STATIC_TW_DESC;
      if (ogTitleEl) ogTitleEl.content = STATIC_OG_TITLE;
      if (twTitleEl) twTitleEl.content = STATIC_TW_TITLE;
    };
  }, [title, description]);
}
