import { vscode } from "../vscode";
import { useT } from "../i18n";
import { Button } from "./ui";

/** StreamLens brand mark: a data stream flowing into a focusing lens. */
function BrandMark() {
  return (
    <svg
      width="72"
      height="72"
      viewBox="0 0 24 24"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <defs>
        <linearGradient
          id="slBrand"
          x1="2"
          y1="6"
          x2="21"
          y2="18"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor="#818cf8" />
          <stop offset="1" stopColor="#22d3ee" />
        </linearGradient>
      </defs>
      <g stroke="url(#slBrand)" strokeWidth="1.7">
        <path d="M2.5 8.5h3.2M1.5 12h4.6M2.5 15.5h3.2" />
        <path d="M8 12C10.6 7.8 17.4 7.8 20 12 17.4 16.2 10.6 16.2 8 12Z" />
      </g>
      <circle cx="14" cy="12" r="2.4" fill="#22d3ee" />
    </svg>
  );
}

export default function Welcome({ version }: { version: string }) {
  const t = useT();

  return (
    <div className="flex flex-col items-center justify-center gap-4 text-center min-h-[60vh]">
      <BrandMark />
      <h1 className="text-2xl font-semibold m-0">{t("welcome.title")}</h1>
      <p className="text-vscode-desc text-sm m-0 max-w-md">
        {t("welcome.subtitle")}
      </p>
      <Button onClick={() => vscode.postMessage({ command: "openAddForm" })}>
        {t("welcome.addCluster")}
      </Button>
      <span className="text-vscode-desc text-[11px]">v{version}</span>
      <a
        href="https://buymeacoffee.com/seneralkan"
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-2 text-xs font-medium px-3 py-1.5 rounded-full border no-underline transition-colors mt-2"
        style={{
          borderColor: "var(--vscode-charts-yellow)",
          color: "var(--vscode-charts-yellow)",
        }}
      >
        <span aria-hidden="true">☕</span>
        {t("overview.support")}
      </a>
    </div>
  );
}
