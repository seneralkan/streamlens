import {
  createContext,
  useContext,
  useMemo,
  type ReactNode,
} from "react";
import en from "./en.json";
import tr from "./tr.json";

export type Locale = "en" | "tr";

const BUNDLES: Record<Locale, Record<string, unknown>> = { en, tr };
const DEFAULT_LOCALE: Locale = "en";

/**
 * Normalizes a VS Code UI language tag (e.g. "en", "en-US", "tr-TR") to a
 * supported locale, falling back to English for anything we don't ship.
 */
export function normalizeLocale(tag: string | undefined): Locale {
  const base = (tag ?? "").toLowerCase().split(/[-_]/)[0];
  return base in BUNDLES ? (base as Locale) : DEFAULT_LOCALE;
}

function lookup(
  bundle: Record<string, unknown>,
  key: string
): string | undefined {
  const value = bundle[key];
  return typeof value === "string" ? value : undefined;
}

/**
 * Resolves a flat, dotted i18n key for a locale. Falls back to English, then
 * to the raw key so missing translations are visible rather than blank.
 */
export function translate(
  locale: Locale,
  key: string,
  params?: Record<string, string | number>
): string {
  let str =
    lookup(BUNDLES[locale] ?? BUNDLES[DEFAULT_LOCALE], key) ??
    lookup(BUNDLES[DEFAULT_LOCALE], key);
  if (str === undefined) {
    return key;
  }
  if (params) {
    str = str.replace(/\{(\w+)\}/g, (_, name: string) =>
      name in params ? String(params[name]) : `{${name}}`
    );
  }
  return str;
}

export type TranslateFn = (
  key: string,
  params?: Record<string, string | number>
) => string;

interface I18nValue {
  locale: Locale;
  t: TranslateFn;
}

const I18nContext = createContext<I18nValue>({
  locale: DEFAULT_LOCALE,
  t: (key) => translate(DEFAULT_LOCALE, key),
});

export function I18nProvider({
  locale,
  children,
}: {
  locale: Locale;
  children: ReactNode;
}) {
  const value = useMemo<I18nValue>(
    () => ({
      locale,
      t: (key, params) => translate(locale, key, params),
    }),
    [locale]
  );
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

/** Returns the translate function bound to the active locale. */
export function useT(): TranslateFn {
  return useContext(I18nContext).t;
}

export function useLocale(): Locale {
  return useContext(I18nContext).locale;
}
