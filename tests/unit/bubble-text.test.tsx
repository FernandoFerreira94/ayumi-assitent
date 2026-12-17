import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BubbleText } from "@/features/reminders/BubbleText";
import { mapsUrl } from "@/features/salon/address";

describe("BubbleText", () => {
  const salon = { name: "Studio Carla", address: "Rua A, 10" };

  it("troca o link do mapa pelo cartão com o nome do estabelecimento", () => {
    const { container } = render(<BubbleText text={`Endereço:\n${mapsUrl(salon.address)}\nAté lá`} salon={salon} />);
    expect(screen.getByRole("img", { name: "Mapa: Studio Carla" })).toBeInTheDocument();
    expect(container.textContent).not.toContain("google.com");
    expect(container.textContent).toContain("Até lá");
  });

  it("sem endereço, o texto fica como veio", () => {
    const { container } = render(<BubbleText text="Oi!" salon={{ name: "X" }} />);
    expect(container.textContent).toBe("Oi!");
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });
});
