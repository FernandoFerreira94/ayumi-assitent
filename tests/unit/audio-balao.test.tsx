import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AudioBalao } from "@/features/messaging/AudioBalao";

globalThis.IntersectionObserver = class {
  constructor(private cb: IntersectionObserverCallback) {}
  observe() {
    this.cb([{ isIntersecting: true } as IntersectionObserverEntry], this as never);
  }
  disconnect() {}
} as never;
URL.createObjectURL = () => "blob:audio";
URL.revokeObjectURL = () => {};

const get = vi.fn();
const media = HTMLMediaElement.prototype;
beforeEach(() => {
  get.mockReset();
  vi.stubGlobal("fetch", get);
  // jsdom não toca: play e pause só viram o estado
  Object.defineProperty(media, "paused", { configurable: true, get(this: HTMLElement) { return this.dataset.on !== "1"; } });
  media.play = function (this: HTMLElement) {
    this.dataset.on = "1";
    this.dispatchEvent(new Event("play"));
    return Promise.resolve();
  } as never;
  media.pause = function (this: HTMLElement) {
    if (this.dataset.on !== "1") return;
    this.dataset.on = "0";
    this.dispatchEvent(new Event("pause"));
  } as never;
});
const sound = () => ({ ok: true, blob: async () => new Blob(["x"]) });
const duration = (el: Element, s: number) => {
  Object.defineProperty(el, "duration", { configurable: true, value: s });
  fireEvent(el, new Event("durationchange"));
};

describe("áudio do cliente na conversa", () => {
  it("baixa, mostra o tempo, toca e anda com a seta", async () => {
    get.mockResolvedValue(sound());
    const { container } = render(<AudioBalao id="m1" name="Maria" time="09:13" />);
    expect(screen.getByText("Baixando o áudio")).toBeInTheDocument();
    const play = await screen.findByRole("button", { name: "Tocar áudio de Maria" });
    expect(get).toHaveBeenCalledWith("/api/conversas/audio/m1", expect.anything());
    const audio = container.querySelector("audio")!;
    duration(audio, 8.4);
    expect(play).toHaveAccessibleName("Tocar áudio de Maria, 0:08");
    fireEvent.click(play);
    expect(play).toHaveAccessibleName("Pausar áudio de Maria");
    fireEvent.keyDown(screen.getByRole("slider", { name: "Posição do áudio" }), { key: "ArrowRight" });
    expect(audio.currentTime).toBe(1);
  });

  it("não baixou: avisa e tenta de novo no toque", async () => {
    get.mockResolvedValueOnce({ ok: false, status: 502 }).mockResolvedValue(sound());
    render(<AudioBalao id="m1" name="Maria" time="09:13" />);
    expect(await screen.findByRole("alert")).toHaveTextContent("O áudio não baixou");
    fireEvent.click(screen.getByRole("button", { name: "Tentar baixar de novo" }));
    await screen.findByRole("button", { name: "Tocar áudio de Maria" });
    expect(get).toHaveBeenCalledTimes(2);
  });

  it("tocar um pausa o outro", async () => {
    get.mockResolvedValue(sound());
    render(
      <>
        <AudioBalao id="m1" name="Maria" time="09:13" />
        <AudioBalao id="m2" name="Ana" time="09:14" />
      </>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Tocar áudio de Maria" }));
    fireEvent.click(await screen.findByRole("button", { name: "Tocar áudio de Ana" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Tocar áudio de Maria" })).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Pausar áudio de Ana" })).toBeInTheDocument();
  });
});
