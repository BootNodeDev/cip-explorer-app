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
      </div>
    </div>
  );
}

export default Metadata;
