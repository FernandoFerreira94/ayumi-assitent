import { beforeEach, describe, expect, it, vi } from "vitest";
import { saveMessage } from "@/features/reminders/actions";
import { saveMessageSettings } from "@/features/reminders/core";
import { DEFAULT_REMINDER } from "@/features/reminders/text";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/db/client", () => ({ withTenant: (_id: string, fn: (tx: unknown) => unknown) => fn({}) }));
vi.mock("@/lib/tenant", () => ({ requireTenant: vi.fn() }));
vi.mock("@/lib/writable", () => ({ writableOrReadOnly: async () => ({ ok: true, tenantId: "t1" }) }));
vi.mock("@/features/team/permissions", () => ({ canAs: () => true }));
vi.mock("@/features/reminders/core", () => ({
  MESSAGE_KEYS: ["first"],
  getMessageSettings: async () => ({ first: true, hours: 24, secondHours: 3, secondTemplate: "Antigo" }),
  saveMessageSettings: vi.fn(),
}));

const save = async (template: string) => {
  const fd = new FormData();
  fd.set("on", "1");
  fd.set("hours", "24");
  fd.set("template", template);
  await saveMessage("first", fd);
  return vi.mocked(saveMessageSettings).mock.calls[0][2];
};

beforeEach(() => vi.mocked(saveMessageSettings).mockClear());

describe("2º aviso igual ao 1º", () => {
  it("salvar o 1º grava o mesmo texto no 2º", async () => {
    expect(await save("Oi {nome}!")).toMatchObject({ reminderTemplate: "Oi {nome}!", secondTemplate: "Oi {nome}!" });
  });

  it("voltar ao texto padrão limpa os dois", async () => {
    expect(await save(DEFAULT_REMINDER)).toMatchObject({ reminderTemplate: null, secondTemplate: null });
  });
});
