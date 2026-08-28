import { describe, expect, it } from "vitest";
import userEvent from "@testing-library/user-event";
import { screen } from "@testing-library/react";
import Welcome from "../components/Welcome";
import { renderWithI18n, postedMessages } from "../test/utils";

describe("Welcome", () => {
  it("renders the title, version and a Buy Me a Coffee link", () => {
    renderWithI18n(<Welcome version="1.2.3" />);
    expect(screen.getByText("StreamLens")).toBeInTheDocument();
    expect(screen.getByText("v1.2.3")).toBeInTheDocument();
    const coffee = screen.getByRole("link", { name: /buy me a coffee/i });
    expect(coffee).toHaveAttribute(
      "href",
      "https://buymeacoffee.com/seneralkan"
    );
  });

  it("posts openAddForm when Add Cluster is clicked", async () => {
    renderWithI18n(<Welcome version="1.0.0" />);
    await userEvent.click(screen.getByRole("button", { name: /add cluster/i }));
    expect(postedMessages).toContainEqual({ command: "openAddForm" });
  });
});
