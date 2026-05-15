import { useEffect, useRef, useState } from "react";
import { ImageLightbox } from "../components/ImageLightbox";
import { PdfLightbox } from "../components/PdfLightbox";
import type { Cip } from "../utils/types";
import Header from "./Header";
import Metadata from "./Metadata";
import { AUTO_DETECT_WHITELIST, type Hljs } from "./markdownRenderers";
import Relationships from "./Relationships";
import { useDocumentClicks } from "./useDocumentClicks";
import { useMarkdownHtml } from "./useMarkdownHtml";

interface LightboxState {
  src: string;
  alt: string;
}

interface PdfState {
  src: string;
  sourceUrl: string;
  title: string;
}

interface DetailPanelProps {
  cip: Cip | null | undefined;
  byNum: Map<number, Cip>;
  onSelect: (cip: Cip) => void;
  onClose?: () => void;
}

function DetailEmpty() {
  return (
    <div className="detail-empty">
      <div className="detail-empty-mark">CIP</div>
      <div className="detail-empty-title">Select a proposal</div>
      <div className="detail-empty-hint">
        Pick a CIP from the list or graph
        <br />
        to see its metadata, relationships, and body.
      </div>
    </div>
  );
}

// highlight.js is lazy-loaded after first paint so the markdown body can
// render with stable layout immediately; syntax colors apply when the
// chunk arrives (typically a few hundred ms).
//
// We pull `highlight.js/lib/core` and register only the languages in
// AUTO_DETECT_WHITELIST. The full distribution ships ~190 languages
// (≈940 kB pre-gzip); the curated set is ~150 kB. Vite tree-shakes the
// dynamic `lib/languages/${lang}` imports into separate small chunks.
function useLazyHljs(): Hljs | null {
  const [hljs, setHljs] = useState<Hljs | null>(null);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const coreMod = await import("highlight.js/lib/core");
      const core = coreMod.default;
      await Promise.all(
        AUTO_DETECT_WHITELIST.map(async (lang) => {
          const langMod = await import(
            /* @vite-ignore */ `highlight.js/lib/languages/${lang}`
          );
          core.registerLanguage(lang, langMod.default);
        }),
      );
      if (!cancelled) setHljs(core as unknown as Hljs);
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  return hljs;
}

function DetailPanel({ cip, byNum, onSelect, onClose }: DetailPanelProps) {
  const [tab, setTab] = useState<"overview" | "body">("overview");
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);
  const [pdf, setPdf] = useState<PdfState | null>(null);
  const hljs = useLazyHljs();
  const { html, excerptHtml } = useMarkdownHtml(cip, hljs);
  const detailRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);

  // Reset every scrollable ancestor when the user switches to a different
  // CIP via a cross-link — landing mid-document in a doc you've never read
  // is disorienting. Walks up because the active scroller differs across
  // desktop (.detail-content) and mobile (the wrapping bottom sheet).
  // biome-ignore lint/correctness/useExhaustiveDependencies: cip?.num is the trigger; the body intentionally reads no React state.
  useEffect(() => {
    let node: HTMLElement | null = contentRef.current;
    while (node) {
      const style = window.getComputedStyle(node);
      if (style.overflowY === "auto" || style.overflowY === "scroll") {
        node.scrollTop = 0;
      }
      node = node.parentElement;
    }
  }, [cip?.num]);

  useDocumentClicks({
    rootRef: detailRef,
    cip,
    byNum,
    onSelect,
    onImage: setLightbox,
    onPdf: setPdf,
  });

  if (!cip) return <DetailEmpty />;

  return (
    <div className="detail" ref={detailRef}>
      <Header cip={cip} tab={tab} setTab={setTab} onClose={onClose} />

      <div className="detail-content" ref={contentRef}>
        {tab === "overview" && (
          <>
            <Metadata cip={cip} />
            <Relationships cip={cip} byNum={byNum} onSelect={onSelect} />
            <div className="detail-section">
              <h3>Excerpt</h3>
              <div
                className="md"
                // biome-ignore lint/security/noDangerouslySetInnerHtml: rendering CIP markdown — output is produced by marked with custom renderers we control end-to-end.
                dangerouslySetInnerHTML={{ __html: excerptHtml }}
              />
            </div>
          </>
        )}

        {tab === "body" && (
          <div className="detail-section flush">
            <div
              className="md"
              // biome-ignore lint/security/noDangerouslySetInnerHtml: rendering CIP markdown — output is produced by marked with custom renderers we control end-to-end.
              dangerouslySetInnerHTML={{ __html: html }}
            />
          </div>
        )}
      </div>
      <ImageLightbox
        src={lightbox?.src}
        alt={lightbox?.alt}
        onClose={() => setLightbox(null)}
      />
      <PdfLightbox
        src={pdf?.src}
        sourceUrl={pdf?.sourceUrl}
        title={pdf?.title}
        onClose={() => setPdf(null)}
      />
    </div>
  );
}

export default DetailPanel;
