import type { Cip } from "../utils/types";

interface MetadataProps {
  cip: Cip;
}

function Metadata({ cip }: MetadataProps) {
  return (
    <div className="detail-section">
      <h4>Metadata</h4>
      <div className="kv">
        {cip.author && (
          <>
            <div className="k">Author</div>
            <div className="v">{cip.author}</div>
          </>
        )}
        {cip.created && (
          <>
            <div className="k">Created</div>
            <div className="v">{cip.created}</div>
          </>
        )}
        {cip.type && (
          <>
            <div className="k">Type</div>
            <div className="v">{cip.type}</div>
          </>
        )}
        {cip.status && (
          <>
            <div className="k">Status</div>
            <div className="v">{cip.status}</div>
          </>
        )}
        {cip.layer && (
          <>
            <div className="k">Layer</div>
            <div className="v">{cip.layer}</div>
          </>
        )}
        {cip.category && (
          <>
            <div className="k">Category</div>
            <div className="v">{cip.category}</div>
          </>
        )}
        {cip.officialIndex && (
          <>
            <div className="k">Catalogue</div>
            <div className="v">
              <a
                href="https://docs.canton.network/overview/reference/cip-index"
                target="_blank"
                rel="noopener noreferrer"
                className="official-link"
                title="Open the canonical CIP catalogue on docs.canton.network"
              >
                📘 Official CIP Index
              </a>
              <span className="muted"> · {cip.officialIndex.section}</span>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default Metadata;
