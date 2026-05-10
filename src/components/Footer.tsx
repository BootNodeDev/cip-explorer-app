// Page footer. Left: data attribution. Right: "Built by BootNode" — same Bn
// mark and link pattern used across BootNode's product UIs.

import { DATA_REPO, REPO_HTML_URL } from "../utils/config";

const BN_HREF = "https://www.bootnode.dev/";
const CANTON_HREF = "https://canton.foundation/";

function BnMark() {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width="20"
      height="15"
      viewBox="0 0 20 15"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <g clipPath="url(#bn-clip)">
        <path
          fill="currentColor"
          d="M18.7317 6.388c-.4275-.7353-1.0628-1.3294-1.8288-1.7117-.7926-.3912-1.6684-.5883-2.5531-.5765-.8134-.0089-1.618.1853-2.3364.5618-.6828.3588-1.2647.8735-1.6981 1.5058-.4275-.5411-.9619-.997-1.5675-1.3382-.861-.4794-1.8377-.7235-2.8263-.7117-.8936-.0088-1.7753.2029-2.562.6177-.30875.1617-.59968.3559-.86687.5794V1.0292c.00594-.1383-.01484-.2735-.06531-.403-.05047-.1294-.12766-.244-.22563-.341-.09797-.0971-.21672-.1736-.34734-.2206-.1336-.05-.27313-.0706-.41266-.0648-.27015-.0029-.531405.0941-.727342.2765-.103906.097-.184063.2118-.2375.3412-.056406.1294-.080156.2706-.07719.4088v8.6471c.011875.9559.273125 1.8912.760005 2.7147.47203.797 1.15188 1.4559 1.96828 1.9088.84906.4706 1.80797.7118 2.78172.703.98859.0147 1.96531-.2324 2.82625-.7089.82531-.4647 1.508-1.1382 1.9771-1.95.4869-.85.7362-1.8088.7244-2.78529v-1.09412c-.006-.41176.1187-.81471.3562-1.15.2613-.36176.6146-.65294 1.0272-.83529.478-.21471 1.0005-.32059 1.5259-.31177.5344-.00882 1.0629.10294 1.5468.32941.4304.20883.7897.53824 1.0301.95.2791.51471.4127 1.09412.386 1.67647v4.84715c0 .2735.1098.5353.3057.7265.196.1941.4602.3029.7393.3029.279 0 .5432-.1088.7392-.3029.1959-.1941.3058-.4559.3058-.7265V9.1027c.0267-.94706-.2019-1.8853-.665-2.71471zM4.16404 6.54976c.39187-.22942.82828-.37942 1.2825-.44118.45125-.06177.91437-.03529 1.35375.07941.44234.11471.855.31471 1.21718.58824.36219.27353.665.61764.89360 1.00588.27015.46765.42453.99118.44828 1.52941v.27941c0 .02942 0 .05589 0 .08531-.00891.5765-.16328 1.1441-.45125 1.6471-.29391.5088-.71844.9353-1.23203 1.2353-.53735.297-1.14297.4529-1.76047.4529s-1.22313-.1559-1.76047-.4529c-.51656-.2941-.94109-.7206-1.22906-1.2353-.30282-.5471-.45719-1.1588-.44828-1.78239-.01188-.62059.1425-1.22941.44828-1.77353.29391-.50882.71844-.92941 1.232-1.22059z"
        />
      </g>
      <defs>
        <clipPath id="bn-clip">
          <rect fill="currentColor" height="15" width="19" x="0.4" />
        </clipPath>
      </defs>
    </svg>
  );
}

function Footer() {
  const year = new Date().getFullYear();
  return (
    <footer className="site-footer">
      <div className="site-footer-inner">
        <span className="site-footer-attr">
          © {year} · Data from{" "}
          <a
            href={CANTON_HREF}
            target="_blank"
            rel="noopener noreferrer"
            title="Canton Foundation"
          >
            canton.foundation
          </a>{" "}
          ·{" "}
          <a
            href={REPO_HTML_URL}
            target="_blank"
            rel="noopener noreferrer"
            title={`${DATA_REPO} on GitHub`}
          >
            {DATA_REPO}
          </a>
        </span>
        <a
          className="site-footer-builtby"
          href={BN_HREF}
          target="_blank"
          rel="noopener noreferrer"
          title="BootNode — Web3 Development"
        >
          Built by <BnMark />
        </a>
      </div>
    </footer>
  );
}

export default Footer;
