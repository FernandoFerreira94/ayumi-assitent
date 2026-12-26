import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AppStoreBadge } from "@/features/install/AppStoreBadge";
import { APP_STORE_URL } from "@/features/install/store";

describe("AppStoreBadge", () => {
  it("leva à App Store, com o nome que a Apple pede, na mesma aba", () => {
    render(<AppStoreBadge />);
    const link = screen.getByRole("link", { name: "Baixar na App Store" });
    expect(link.getAttribute("href")).toBe(APP_STORE_URL);
    expect(link.hasAttribute("target")).toBe(false);
  });
  it("mantém a proporção do selo oficial", () => {
    render(<AppStoreBadge height={40} />);
    const img = screen.getByRole("img", { name: "Baixar na App Store" });
    expect(img.getAttribute("src")).toBe("/icons/app-store-pt-br.svg");
    expect([img.getAttribute("width"), img.getAttribute("height")]).toEqual(["120", "40"]);
  });
});
