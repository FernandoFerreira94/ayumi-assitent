// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { assertTestDatabase } from "../db-guard";

const sendEmail = vi.hoisted(() => vi.fn(async () => true));
vi.mock("@/lib/email", () => ({ sendEmail }));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("sendWelcomeEmail (Postgres real)", () => {
  let db: ReturnType<typeof postgres>;
  let send: typeof import("@/features/welcome/email").sendWelcomeEmail;
  const sfx = Date.now();
  const NAME = `Welcome Email ${sfx}`;
  const ids = { owner: `we-owner-${sfx}`, guest: `we-guest-${sfx}`, unverified: `we-unv-${sfx}` };
  let T: string;

  const user = (id: string, verified: boolean) =>
    db`insert into "user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
       values (${id}, 'Carla Mendes', ${id + "@x.com"}, ${verified}, now(), now())`;

  beforeAll(async () => {
    assertTestDatabase();
    db = postgres(url!, { max: 1, onnotice: () => {} });
    ({ sendWelcomeEmail: send } = await import("@/features/welcome/email"));
  });
  afterAll(async () => {
    await db`delete from tenants where name = ${NAME}`;
    await db`delete from "user" where id in (${ids.owner}, ${ids.guest}, ${ids.unverified})`;
    await db.end();
  });
  beforeEach(async () => {
    sendEmail.mockReset().mockResolvedValue(true);
    await db`delete from tenants where name = ${NAME}`;
    await db`delete from "user" where id in (${ids.owner}, ${ids.guest}, ${ids.unverified})`;
    [{ id: T }] = await db`insert into tenants (name) values (${NAME}) returning id`;
    await user(ids.owner, true);
    await user(ids.guest, true);
    await user(ids.unverified, false);
    await db`insert into memberships (user_id, tenant_id, role) values (${ids.owner}, ${T}, 'owner')`;
    await db`insert into memberships (user_id, tenant_id, role) values (${ids.unverified}, ${T}, 'owner')`;
  });

  it("dona confirmada recebe uma vez em duas chamadas", async () => {
    expect(await send(ids.owner)).toBe(true);
    expect(await send(ids.owner)).toBe(false);
    expect(sendEmail).toHaveBeenCalledTimes(1);
    const [row] = await db`select sent_at from welcome_deliveries where tenant_id = ${T} and channel = 'email'`;
    expect(row.sent_at).not.toBeNull();
  });

  it("e-mail não confirmado não recebe nem reserva", async () => {
    expect(await send(ids.unverified)).toBe(false);
    expect(sendEmail).not.toHaveBeenCalled();
    expect(await db`select 1 from welcome_deliveries where tenant_id = ${T}`).toHaveLength(0);
  });

  it("convidado sem estabelecimento próprio não recebe", async () => {
    expect(await send(ids.guest)).toBe(false);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("falha do envio devolve false sem lançar", async () => {
    sendEmail.mockRejectedValue(new Error("resend fora do ar"));
    await expect(send(ids.owner)).resolves.toBe(false);
  });
});
