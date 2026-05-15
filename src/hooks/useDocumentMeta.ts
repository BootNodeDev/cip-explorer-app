import { useEffect } from "react";

const STATIC_TITLE = document.title;
const STATIC_DESC = (() => {
  const el = document.querySelector<HTMLMetaElement>(
    'meta[name="description"]',
  );
  return el?.content ?? "";
})();

interface DocumentMeta {
  title: string | null;
  description: string | null;
}

export function useDocumentMeta({ title, description }: DocumentMeta): void {
  useEffect(() => {
    if (title) {
      document.title = title;
    } else {
      document.title = STATIC_TITLE;
    }

    const descEl = document.querySelector<HTMLMetaElement>(
      'meta[name="description"]',
    );
    const ogDescEl = document.querySelector<HTMLMetaElement>(
      'meta[property="og:description"]',
    );
    const twDescEl = document.querySelector<HTMLMetaElement>(
      'meta[name="twitter:description"]',
    );

    const desc = description ?? STATIC_DESC;
    if (descEl) descEl.content = desc;
    if (ogDescEl) ogDescEl.content = desc;
    if (twDescEl) twDescEl.content = desc;

    return () => {
      document.title = STATIC_TITLE;
      if (descEl) descEl.content = STATIC_DESC;
      if (ogDescEl) ogDescEl.content = STATIC_DESC;
      if (twDescEl) twDescEl.content = STATIC_DESC;
    };
  }, [title, description]);
}
