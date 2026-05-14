import { useEffect, useRef, useState } from "react";
import { ImageLightbox } from "../components/ImageLightbox";
import { PdfLightbox } from "../components/PdfLightbox";
import { useForum } from "../hooks/useForum";
import type { Cip } from "../utils/types";
import DiscoveryTab from "./DiscoveryTab";
import Header, { type Tab } from "./Header";
import Metadata from "./Metadata";
import type { Hljs } from "./markdownRenderers";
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
  onOpenForumPost?: (url: string) => void;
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
function useLazyHljs(): Hljs | null {
  const [hljs, setHljs] = useState<Hljs | null>(null);
  useEffect(() => {
    let cancelled = false;
    import("highlight.js").then((mod) => {
      if (!cancelled) setHljs(mod.default);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return hljs;
}

function DetailPanel({
  cip,
  byNum,
  onSelect,
  onClose,
  onOpenForumPost,
}: DetailPanelProps) {
  const [tab, setTab] = useState<Tab>("overview");
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);
  const [pdf, setPdf] = useState<PdfState | null>(null);
  const hljs = useLazyHljs();
  const { html, excerptHtml } = useMarkdownHtml(cip, hljs);
  const detailRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);

  // Reset scroll on CIP or tab change — landing mid-document is
  // disorienting. Walks up because the scroller is .detail-content on
  // desktop but the wrapping bottom sheet on mobile.
  // biome-ignore lint/correctness/useExhaustiveDependencies: cip?.num and tab are the triggers.
  useEffect(() => {
    let node: HTMLElement | null = contentRef.current;
    while (node) {
      const style = window.getComputedStyle(node);
      if (style.overflowY === "auto" || style.overflowY === "scroll") {
        node.scrollTop = 0;
      }
      node = node.parentElement;
    }
  }, [cip?.num, tab]);

  // Forum / Discovery wiring. The Canton archive is now fully indexed
  // into the snapshot by the cron at /api/cron/canton-index, so every
  // mention (groups.io + Canton) flows through one synchronous call —
  // no per-CIP lazy fetch, no Discovery-tab-only loading state.
  const { snapshot, getMentionsForCip, getGroupLabel } = useForum();
  const discoveryAll = cip != null ? getMentionsForCip(cip.num) : ([] as const);
  const searchedSources = new Set(snapshot?.groups.map((g) => g.slug) ?? []);

  useDocumentClicks({
    rootRef: detailRef,
    cip,
    byNum,
    onSelect,
    onImage: setLightbox,
    onPdf: setPdf,
  });

  if (!cip) return <DetailEmpty />;

  const discoveryCount = discoveryAll.length;

  return (
    <div className="detail" ref={detailRef}>
      <Header
        cip={cip}
        tab={tab}
        setTab={setTab}
        onClose={onClose}
        discoveryCount={discoveryCount}
        discoveryLoading={false}
      />

      <div className="detail-content" ref={contentRef}>
        {tab === "overview" && (
          <>
            <Metadata cip={cip} />
            <Relationships cip={cip} byNum={byNum} onSelect={onSelect} />
            <div className="detail-section">
              <h4>Excerpt</h4>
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

        {tab === "discovery" && onOpenForumPost && (
          <DiscoveryTab
            cipNum={cip.num}
            merged={[...discoveryAll]}
            loadingSources={new Set()}
            searchedSources={searchedSources}
            getGroupLabel={getGroupLabel}
            onOpenPost={onOpenForumPost}
          />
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
