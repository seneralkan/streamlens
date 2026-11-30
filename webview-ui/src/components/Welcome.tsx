import { vscode } from "../vscode";
import { useT } from "../i18n";
import { Icon } from "./ui";

const REPO = "https://github.com/seneralkan/streamlens";

/** Monochrome StreamLens mark; inherits the current text color. */
function Mark() {
  return (
    <svg
      width="44"
      height="44"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M1.5 7.5h3M1 10.5h3.5M1.5 13.5h3" strokeWidth="1.4" opacity="0.6" />
      <circle cx="12.5" cy="10.5" r="6.25" strokeWidth="1.5" />
      <path d="M17.2 15.2L21.5 19.5" strokeWidth="2" />
      <g fill="currentColor" stroke="none">
        <rect x="8.6" y="9.3" width="2.4" height="2.4" rx="0.7" />
        <rect x="11.3" y="9.3" width="2.4" height="2.4" rx="0.7" />
        <rect x="14" y="9.3" width="2.4" height="2.4" rx="0.7" />
      </g>
    </svg>
  );
}

export default function Welcome({ version }: { version: string }) {
  const t = useT();

  return (
    <div className="h-full overflow-y-auto">
      <div className="max-w-[640px] mx-auto px-8 py-16 flex flex-col gap-10">
        <header className="flex flex-col gap-3">
          <span className="text-vscode-desc">
            <Mark />
          </span>
          <h1 className="m-0 text-[26px] font-normal leading-tight">
            {t("welcome.title")}
          </h1>
          <p className="m-0 text-vscode-desc text-[14px] leading-relaxed">
            {t("welcome.subtitle")}
          </p>
        </header>

        <section className="flex flex-col gap-2">
          <h2 className="m-0 text-[15px] font-normal">{t("welcome.start")}</h2>
          <button
            type="button"
            className="sl-link self-start"
            onClick={() => vscode.postMessage({ command: "openAddForm" })}
          >
            <Icon name="add" />
            {t("welcome.addCluster")}
          </button>
        </section>

        <section className="flex flex-col gap-2">
          <h2 className="m-0 text-[15px] font-normal">{t("welcome.learn")}</h2>
          <a className="sl-link self-start" href={`${REPO}#readme`}>
            <Icon name="book" />
            {t("welcome.docs")}
          </a>
          <a className="sl-link self-start" href={`${REPO}/issues`}>
            <Icon name="github" />
            {t("welcome.issues")}
          </a>
        </section>

        <footer className="flex items-center gap-3 text-xs text-vscode-desc">
          <span>v{version}</span>
          <span aria-hidden="true">·</span>
          <a
            className="sl-link"
            href="https://buymeacoffee.com/seneralkan"
            target="_blank"
            rel="noreferrer"
          >
            <Icon name="coffee" />
            {t("overview.support")}
          </a>
        </footer>
      </div>
    </div>
  );
}
