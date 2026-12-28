import { afterEach, describe, expect, it, vi } from "vitest";
import { FEEDBACK_MOOD } from "@/components/brand/moods";
import { notify } from "@/components/feedback/toast";
import { setToastSink, type ToastPayload } from "@/components/feedback/toast-sink";

describe("reação dos avisos", () => {
  const enviados: ToastPayload[] = [];
  const escuta = () =>
    setToastSink({ show: (p) => (enviados.push(p), "1"), dismiss: vi.fn(), owns: () => true });
  afterEach(() => {
    setToastSink(null);
    enviados.length = 0;
  });

  it("pagamento e cancelamento levam a própria cara, sem mudar o tipo do aviso", () => {
    escuta();
    notify.undoable("Pagamento marcado", () => {}, undefined, "success", "recebeu");
    notify.success("Agendamento cancelado", undefined, undefined, "cancelou");
    notify.success("Salvo");
    expect(enviados.map((p) => [p.kind, p.mood])).toEqual([
      ["success", "recebeu"],
      ["success", "cancelou"],
      ["success", undefined],
    ]);
  });

  it("cara de cada retorno", () => {
    expect(FEEDBACK_MOOD).toMatchObject({ recebeu: "estrela", cancelou: "worried", error: "sad", warning: "alert" });
  });
});
