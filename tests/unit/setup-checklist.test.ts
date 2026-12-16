import { describe, expect, it } from "vitest";
import { SETUP_STEPS, setupState, type SetupFacts } from "@/features/team/setup-checklist";

const pro = (over: Partial<SetupFacts["pros"][number]> = {}): SetupFacts["pros"][number] => ({
  id: "p",
  isOwner: false,
  hasLogin: false,
  hasInvite: false,
  termsSaved: false,
  hasHours: false,
  ...over,
});

const base: SetupFacts = {
  role: "owner",
  plan: "empresa",
  worksWithTeam: false,
  dismissed: false,
  pros: [pro({ id: "dona", isOwner: true, hasLogin: true, hasHours: true })],
  featuresSeen: false,
  ownerCalendar: false,
  whatsapp: false,
};
const done = (f: SetupFacts) => Object.fromEntries(setupState(f).steps.map((s) => [s.step, s.done]));

/** Passo a passo do salão Empresa (prancha tela 7): quem vê e quando cada passo se marca sozinho. */
describe("setupState", () => {
  it("dona de salão Empresa (ou que respondeu 'com equipe') vê; dispensado, não", () => {
    expect(setupState(base).show).toBe(true);
    expect(setupState({ ...base, plan: "individual", worksWithTeam: true }).show).toBe(true);
    expect(setupState({ ...base, dismissed: true }).show).toBe(false);
  });

  it("gerente, profissional e salão individual não veem", () => {
    expect(setupState({ ...base, role: "admin" }).show).toBe(false);
    expect(setupState({ ...base, role: "professional" }).show).toBe(false);
    expect(setupState({ ...base, plan: "individual" }).show).toBe(false);
  });

  it("os 7 passos, na ordem da prancha", () => {
    expect(setupState(base).steps.map((s) => s.step)).toEqual([...SETUP_STEPS]);
    expect(SETUP_STEPS).toEqual([
      "add_professionals",
      "send_invites",
      "hours",
      "roles_and_terms",
      "features",
      "salon_calendar",
      "whatsapp",
    ]);
  });

  it("só a dona: nada feito (equipe, convites e vínculo pedem outra profissional)", () => {
    expect(done(base)).toEqual({
      add_professionals: false,
      send_invites: false,
      hours: true,
      roles_and_terms: false,
      features: false,
      salon_calendar: false,
      whatsapp: false,
    });
    expect(setupState(base).doneCount).toBe(1);
  });

  it("cada passo se marca pelos dados", () => {
    const f: SetupFacts = {
      ...base,
      pros: [
        ...base.pros,
        pro({ id: "bia", hasLogin: true, termsSaved: true, hasHours: true }),
        pro({ id: "carla", hasInvite: true, termsSaved: false, hasHours: false }),
      ],
    };
    expect(done(f)).toMatchObject({
      add_professionals: true,
      send_invites: true,
      roles_and_terms: false,
      hours: false,
    });
    const tudo: SetupFacts = {
      ...f,
      pros: f.pros.map((p) => ({ ...p, termsSaved: true, hasHours: true })),
      featuresSeen: true,
      ownerCalendar: true,
      whatsapp: true,
    };
    expect(Object.values(done(tudo)).every(Boolean)).toBe(true);
    expect(setupState(tudo).doneCount).toBe(7);
    // terminado: some do Painel e da Equipe
    expect(setupState(tudo).show).toBe(false);
  });

  it("profissional sem login nem convite: convites pendentes", () => {
    const f = { ...base, pros: [...base.pros, pro({ id: "bia", hasLogin: true }), pro({ id: "carla" })] };
    expect(done(f).send_invites).toBe(false);
  });
});
