import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { StepGuide } from "@/components/ui/StepGuide";
import { contactsHelpFor } from "@/features/contacts/platform";
import { ALLOW_CONTACTS_STEPS, IPHONE_CONTACTS_STEPS } from "@/features/contacts/iphone-guide";
import { MAX_FILE_BYTES } from "@/features/contacts/schema";
import { ERROR_MESSAGES } from "@/lib/errors";
import nextConfig from "../../next.config";

const IPHONE_SAFARI =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const IPAD_AS_MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15";
const ANDROID =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Mobile Safari/537.36";
const DESKTOP =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36";

describe("contactsHelpFor (qual ajuda a folha Importar mostra)", () => {
  const web = { native: false, nativePlatform: "web" };
  it("iPhone e iPad no Safari/PWA: passo a passo do .vcf", () => {
    expect(contactsHelpFor({ userAgent: IPHONE_SAFARI, maxTouchPoints: 5, ...web })).toBe("ios-web");
    expect(contactsHelpFor({ userAgent: IPAD_AS_MAC, maxTouchPoints: 5, ...web })).toBe("ios-web");
  });
  it("Mac de verdade, Android e desktop: nada", () => {
    expect(contactsHelpFor({ userAgent: IPAD_AS_MAC, maxTouchPoints: 0, ...web })).toBe("none");
    expect(contactsHelpFor({ userAgent: ANDROID, maxTouchPoints: 5, ...web })).toBe("none");
    expect(contactsHelpFor({ userAgent: DESKTOP, maxTouchPoints: 0, ...web })).toBe("none");
  });
  it("app da loja: iPhone ganha o Como liberar, Android não; nunca o passo a passo do .vcf", () => {
    const ua = `${IPHONE_SAFARI} BubblyApp/0.1`;
    expect(contactsHelpFor({ userAgent: ua, maxTouchPoints: 5, native: true, nativePlatform: "ios" })).toBe(
      "ios-native",
    );
    expect(
      contactsHelpFor({
        userAgent: `${ANDROID} BubblyApp/0.1`,
        maxTouchPoints: 5,
        native: true,
        nativePlatform: "android",
      }),
    ).toBe("none");
    // casca antiga sem a ponte nativa
    expect(contactsHelpFor({ userAgent: ua, maxTouchPoints: 5, ...web })).toBe("none");
  });
});

describe("passo a passo dos contatos do iPhone", () => {
  it("tem 6 passos, na ordem da prancha C1", () => {
    render(<StepGuide steps={IPHONE_CONTACTS_STEPS} label="Como trazer os contatos do iPhone" />);
    const steps = screen
      .getAllByRole("group", { hidden: true })
      .filter((g) => g.getAttribute("aria-roledescription") === "passo");
    expect(steps).toHaveLength(6);
    const texts = steps.map((s) => s.textContent ?? "");
    expect(texts[0]).toMatch(/Abra os Contatos do iPhone/);
    expect(texts[1]).toMatch(/Toque em ‹.*Listas/);
    expect(texts[2]).toMatch(/Toque e segure Todos os Contatos/);
    expect(texts[3]).toMatch(/Toque em Exportar/);
    expect(texts[4]).toMatch(/Salvar em Arquivos.*\.vcf/);
    expect(texts[5]).toMatch(/Escolher o arquivo/);
    expect(screen.getByRole("button", { name: "Ir para o passo 6" })).toBeInTheDocument();
  });
  it("Como liberar tem 1 passo e sem setas", () => {
    render(<StepGuide steps={ALLOW_CONTACTS_STEPS} label="Como liberar os contatos" />);
    const step = screen.getByRole("group", { name: "Passo 1 de 1" });
    expect(step.textContent).toMatch(/Ajustes do iPhone, toque em Bubbly e depois em Contatos/);
    expect(screen.queryByRole("button", { name: "Próximo passo" })).toBeNull();
  });
});

describe("arquivo de contatos grande demais", () => {
  it("tem código próprio, falando de arquivo e não de imagem", () => {
    expect(ERROR_MESSAGES.FILE_TOO_LARGE).toMatch(/arquivo/i);
    expect(ERROR_MESSAGES.FILE_TOO_LARGE).toMatch(/2 MB/);
    expect(ERROR_MESSAGES.FILE_TOO_LARGE).not.toMatch(/imagem|foto menor/i);
  });
  it("o limite das Server Actions cabe o arquivo de 2 MB com folga para o multipart", () => {
    const raw = nextConfig.experimental?.serverActions?.bodySizeLimit;
    const m = /^(\d+(?:\.\d+)?)mb$/i.exec(String(raw));
    expect(m).not.toBeNull();
    const bytes = Number(m![1]) * 1024 * 1024;
    expect(bytes).toBeGreaterThanOrEqual(MAX_FILE_BYTES + 256 * 1024);
  });
});

// ---- previewFromFile (server action) com banco simulado ----
vi.mock("@/lib/tenant", () => {
  const t = async () => ({ tenantId: "t", userId: "u", userName: "U", role: "owner", professionalId: null });
  return { requireTenant: t, requireWritableTenant: t };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/db/client", () => ({ withTenant: async (_t: string, fn: (tx: unknown) => unknown) => fn({}) }));
vi.mock("@/features/google/server", () => ({ googleAccessToken: vi.fn() }));
vi.mock("@/features/contacts/core", () => ({
  markExisting: async (_tx: unknown, c: Array<{ name: string; phone: string }>) =>
    c.map((x) => ({ ...x, exists: false })),
  importClients: vi.fn(),
}));

const fileOf = (bytes: number, name = "Contatos.vcf") =>
  new File([new Uint8Array(bytes)], name, { type: "text/vcard" });

describe("previewFromFile", () => {
  it("arquivo acima de 2 MB volta FILE_TOO_LARGE no campo file", async () => {
    const { previewFromFile } = await import("@/features/contacts/actions");
    const fd = new FormData();
    fd.set("file", fileOf(MAX_FILE_BYTES + 1));
    expect(await previewFromFile(fd)).toEqual({ ok: false, code: "FILE_TOO_LARGE", field: "file" });
  });
  it("arquivo de até 2 MB segue para a prévia", async () => {
    const { previewFromFile } = await import("@/features/contacts/actions");
    const vcf = "BEGIN:VCARD\nVERSION:3.0\nFN:Ana Lima\nTEL:+55 11 98765-4321\nEND:VCARD\n";
    const fd = new FormData();
    fd.set("file", new File([vcf], "Contatos.vcf", { type: "text/vcard" }));
    const res = await previewFromFile(fd);
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.data.list.map((c) => c.name)).toEqual(["Ana Lima"]);
  });
});

// ---- folha Importar clientes (iPhone no Safari/PWA) ----
const help = vi.hoisted(() => ({ value: "ios-web" as "ios-web" | "ios-native" | "none" }));
const notifyError = vi.hoisted(() => vi.fn());
vi.mock("@/features/native/device-contacts", async (orig) => ({
  ...(await orig<typeof import("@/features/native/device-contacts")>()),
  useContactsHelp: () => help.value,
  useDeviceContacts: () => false,
}));
vi.mock("@/components/feedback/toast", () => ({
  notify: { error: notifyError, success: vi.fn(), warning: vi.fn() },
}));

describe("ImportSheet", () => {
  beforeEach(() => {
    notifyError.mockReset();
    // jsdom não tem captura de ponteiro; o vaul chama ao tocar
    Element.prototype.setPointerCapture ??= () => {};
    Element.prototype.releasePointerCapture ??= () => {};
    window.matchMedia ??= (q: string) =>
      ({
        matches: false,
        media: q,
        addEventListener() {},
        removeEventListener() {},
        addListener() {},
        removeListener() {},
      }) as unknown as MediaQueryList;
  });

  async function openSheet(google = true) {
    const { ImportSheet } = await import("@/features/contacts/ImportSheet");
    render(<ImportSheet google={google} />);
    await userEvent.click(screen.getByRole("button", { name: /Importar/ }));
    return screen.getByRole("dialog");
  }

  it("no iPhone fora do app: link de texto abre o passo a passo e volta", async () => {
    help.value = "ios-web";
    const dialog = await openSheet();
    const link = within(dialog).getByRole("button", { name: "Como exportar os contatos do iPhone" });
    expect(link.className).toContain("underline");
    expect(link.className).toContain("text-primary-text");
    expect(link.className).not.toMatch(/\bglass\b|btn-/);
    await userEvent.click(link);
    expect(within(dialog).getByText("Contatos do iPhone")).toBeInTheDocument();
    expect(within(dialog).getByRole("region", { name: "Como trazer os contatos do iPhone" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: /Escolher o arquivo/ })).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Voltar para as opções" }));
    expect(within(dialog).getByText("Importar clientes")).toBeInTheDocument();
  });

  it("sem permissão do salão (gerente, profissional): sem a opção do Google Contatos", async () => {
    help.value = "none";
    const dialog = await openSheet(false);
    expect(within(dialog).queryByRole("button", { name: /Do Google Contatos/ })).toBeNull();
    expect(within(dialog).getByRole("button", { name: /arquivo/i })).toBeInTheDocument();
  });

  it("dona: com a opção do Google Contatos", async () => {
    help.value = "none";
    const dialog = await openSheet();
    expect(within(dialog).getByRole("button", { name: /Do Google Contatos/ })).toBeInTheDocument();
  });

  it("fora do iPhone: sem o link", async () => {
    help.value = "none";
    const dialog = await openSheet();
    expect(within(dialog).queryByRole("button", { name: "Como exportar os contatos do iPhone" })).toBeNull();
  });

  it("arquivo acima de 2 MB avisa com FILE_TOO_LARGE sem enviar", async () => {
    help.value = "ios-web";
    const dialog = await openSheet();
    const input = within(dialog).getByLabelText("Arquivo de contatos") as HTMLInputElement;
    await act(async () => {
      fireEvent.change(input, { target: { files: [fileOf(MAX_FILE_BYTES + 1)] } });
    });
    expect(notifyError).toHaveBeenCalledWith("FILE_TOO_LARGE");
  });

  it("arquivo sem contato válido: dica e o mesmo link de texto no lugar do botão", async () => {
    help.value = "ios-web";
    const dialog = await openSheet();
    const input = within(dialog).getByLabelText("Arquivo de contatos") as HTMLInputElement;
    const vcf = new File(["BEGIN:VCARD\nVERSION:3.0\nFN:Sem Telefone\nEND:VCARD\n"], "Contatos.vcf", {
      type: "text/vcard",
    });
    await act(async () => {
      fireEvent.change(input, { target: { files: [vcf] } });
    });
    expect(await within(dialog).findByText(/Nenhum contato com nome e telefone válido/)).toBeInTheDocument();
    expect(within(dialog).getByText(/Confira se exportou/)).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: /Ver o passo a passo/ })).toBeNull();
    await userEvent.click(within(dialog).getByRole("button", { name: "Como exportar os contatos do iPhone" }));
    expect(within(dialog).getByRole("region", { name: "Como trazer os contatos do iPhone" })).toBeInTheDocument();
  });
});
