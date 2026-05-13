import type { ThemePreference } from "../../hooks/useTheme";
import { DATA_REPO, REPO_HTML_URL } from "../../utils/config";
import BottomSheet from "../BottomSheet";
import ThemeToggle from "../ThemeToggle";

const BN_HREF = "https://www.bootnode.dev/";
const CANTON_HREF = "https://canton.foundation/";

interface OverflowMenuProps {
  open: boolean;
  onClose: () => void;
  fetchedAtLabel: string;
  loading: boolean;
  onRefresh: () => void;
  themePreference: ThemePreference;
  onToggleTheme: () => void;
}

export default function OverflowMenu({
  open,
  onClose,
  fetchedAtLabel,
  loading,
  onRefresh,
  themePreference,
  onToggleTheme,
}: OverflowMenuProps) {
  return (
    <BottomSheet
      open={open}
      snap="auto"
      onSnapChange={() => {}}
      onDismiss={onClose}
      ariaLabel="More options"
    >
      <div className="overflow-menu">
        <section className="overflow-menu-section">
          <h4>Data</h4>
          <div className="overflow-menu-row">
            <span>
              {fetchedAtLabel ? `Updated ${fetchedAtLabel}` : "Not loaded yet"}
            </span>
            <button
              type="button"
              onClick={() => {
                onRefresh();
                onClose();
              }}
              disabled={loading}
            >
              {loading ? "Refreshing…" : "Refresh"}
            </button>
          </div>
        </section>
        <section className="overflow-menu-section">
          <h4>Appearance</h4>
          <div className="overflow-menu-row">
            <span>Theme</span>
            <ThemeToggle
              preference={themePreference}
              onToggle={onToggleTheme}
              variant="row"
            />
          </div>
        </section>
        <section className="overflow-menu-section">
          <h4>About</h4>
          <div className="overflow-menu-row">
            <span>Data source</span>
            <a href={CANTON_HREF} target="_blank" rel="noopener noreferrer">
              canton.foundation
            </a>
          </div>
          <div className="overflow-menu-row">
            <span>Corpus</span>
            <a href={REPO_HTML_URL} target="_blank" rel="noopener noreferrer">
              {DATA_REPO}
            </a>
          </div>
          <div className="overflow-menu-row">
            <span>Built by</span>
            <a
              className="overflow-menu-builtby"
              href={BN_HREF}
              target="_blank"
              rel="noopener noreferrer"
            >
              BootNode
            </a>
          </div>
        </section>
      </div>
    </BottomSheet>
  );
}
