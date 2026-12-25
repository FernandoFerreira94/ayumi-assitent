import type { Metadata } from "next";
import { Icon } from "@/components/ui/Icon";
import { ADMIN_ACTION_LABEL, logAdminAccess, recentAdminAccess } from "@/features/admin/audit";
import { requireAdmin } from "@/features/admin/guard";
import { AdminBlock, AdminBlockBody, adminRow, adminRows } from "@/features/admin/ui/AdminBlock";
import { AdminShell } from "@/features/admin/ui/AdminShell";
import { countOtherSessions } from "@/features/admin/sessions";
import { EndSessions } from "@/features/admin/ui/EndSessions";

export const metadata: Metadata = { title: "Segurança" };

// Data e hora sempre no fuso do Brasil (UTC-3), como o resto do app
const when = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

/** Rótulo do registro; tentativa recusada leva o desenho de alerta junto. */
function what(action: keyof typeof ADMIN_ACTION_LABEL) {
  return (
    <>
      {action === "step_up_failed" ? <Icon name="alert" size={14} className="mr-1 inline align-[-2px]" /> : null}
      {ADMIN_ACTION_LABEL[action] ?? action}
    </>
  );
}

export default async function AdminSecurityPage() {
  const { userId, sessionId } = await requireAdmin();
  await logAdminAccess({ userId, action: "view_security" });
  const [rows, others] = await Promise.all([recentAdminAccess(50), countOtherSessions(userId, sessionId)]);
  return (
    <AdminShell title="Segurança" subtitle="Aparelhos conectados e quem entrou no painel" icon="shield" tint="gray">
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <AdminBlock id="sec-sessions" title="Aparelhos conectados" icon="phone" tint="blue">
          <AdminBlockBody>
            <EndSessions others={others} />
          </AdminBlockBody>
        </AdminBlock>
        <AdminBlock id="sec-log" title="Últimos acessos" icon="clock" tint="teal">
          {rows.length === 0 ? (
            <p className="p-4 font-semibold text-muted">Nenhum acesso registrado</p>
          ) : (
            <>
              <ul className={`md:hidden ${adminRows}`}>
                {rows.map((r, i) => (
                  <li key={i} className={adminRow}>
                    <p className={r.action === "step_up_failed" ? "font-bold text-fail" : "font-bold"}>{what(r.action)}</p>
                    <p className="text-xs font-semibold text-muted">
                      {when.format(r.createdAt)} · {r.ip ?? "—"}
                    </p>
                  </li>
                ))}
              </ul>
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-left text-sm">
                  <thead className="text-xs font-bold text-muted">
                    <tr>
                      <th scope="col" className="px-4 py-2">Quando</th>
                      <th scope="col" className="px-4 py-2">O que</th>
                      <th scope="col" className="px-4 py-2">IP</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r, i) => (
                      <tr key={i} className="border-t border-line">
                        <td className="whitespace-nowrap px-4 py-2 font-semibold">{when.format(r.createdAt)}</td>
                        <td className={`px-4 py-2 ${r.action === "step_up_failed" ? "font-bold text-fail" : ""}`}>{what(r.action)}</td>
                        <td className="px-4 py-2 font-mono text-xs text-muted">{r.ip ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </AdminBlock>
      </div>
    </AdminShell>
  );
}
