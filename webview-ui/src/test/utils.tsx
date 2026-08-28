import type { ReactElement } from "react";
import { render } from "@testing-library/react";
import { I18nProvider } from "../i18n";

/** Renders a component wrapped in the English i18n provider. */
export function renderWithI18n(ui: ReactElement) {
  return render(<I18nProvider locale="en">{ui}</I18nProvider>);
}

export { postedMessages } from "./setup";
