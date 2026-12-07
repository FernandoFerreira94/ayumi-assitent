import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SideNavHoverCard } from "@/components/nav/SideNavHoverCard";

describe("SideNavHoverCard", () => {
  afterEach(() => vi.useRealTimers());

  it("mostra título e dica ao focar um item e some no Escape", async () => {
    const navRef = createRef<HTMLElement>();
    render(
      <nav ref={navRef}>
        <a href="/x" data-tip-title="Painel" data-tip-hint="O dia de hoje.">
          Painel
        </a>
        <SideNavHoverCard navRef={navRef} />
      </nav>,
    );
    fireEvent.focusIn(screen.getByRole("link"));
    await waitFor(() => expect(document.body.querySelector(".sidenav-tip")?.textContent).toContain("O dia de hoje."));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(document.body.querySelector(".sidenav-tip")).toBeNull();
  });
});
