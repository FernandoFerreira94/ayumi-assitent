import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SearchButton } from "@/components/nav/SearchButton";

describe("SearchButton", () => {
  it("clicar dispara o evento que abre a busca", () => {
    const onOpen = vi.fn();
    window.addEventListener("bubbly:busca", onOpen);
    render(<SearchButton />);
    fireEvent.click(screen.getByRole("button", { name: "Buscar no Bubbly" }));
    expect(onOpen).toHaveBeenCalledTimes(1);
    window.removeEventListener("bubbly:busca", onOpen);
  });
});
