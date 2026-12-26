import type { Metadata } from "next";
import { Icon } from "@/components/ui/Icon";
import { logAdminAccess } from "@/features/admin/audit";
import { requireAdmin } from "@/features/admin/guard";
import { AdminBlock, AdminBlockBody, AdminCount, adminRow, adminRows } from "@/features/admin/ui/AdminBlock";
import { AdminShell } from "@/features/admin/ui/AdminShell";
import { fmtDate } from "@/features/admin/ui/format";
import { listNotices, noticeDismissCounts, noticeLikeCounts } from "@/features/support/admin";
import { isNoticeLive } from "@/features/support/rules";
import { EndNoticeButton, NoticeComposer } from "@/features/support/ui/NoticeComposer";

export const metadata: Metadata = { title: "Avisos" };

/** Avisos: o que aparece como cartão no Painel de todos os salões. */
export default async function AdminNoticesPage() {
  const { userId } = await requireAdmin();
  await logAdminAccess({ userId, action: "view_notices" });
  const [notices, dismissed, likes] = await Promise.all([listNotices(), noticeDismissCounts(), noticeLikeCounts()]);
  const now = new Date();
  const live = notices.filter((n) => isNoticeLive(n, now));
  const past = notices.filter((n) => !isNoticeLive(n, now));

  return (
    <AdminShell title="Avisos" subtitle="Cartão no Painel de todos os estabelecimentos, até a pessoa fechar" icon="bell" tint="orange">
      {/* No celular o que está no ar vem primeiro; no computador o formulário fica à esquerda */}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <div className="grid min-w-0 grid-cols-1 gap-4 lg:order-2">
          <AdminBlock id="no-ar" title="No ar" icon="bell" tint="green" aside={live.length ? <AdminCount n={live.length} tone="ok" /> : null}>
            {live.length === 0 ? <p className="p-4 font-semibold text-muted">Nenhum aviso no ar.</p> : null}
            <div className={adminRows}>
              {live.map((n) => (
                <article key={n.id} className={`grid gap-1 ${adminRow}`}>
                  <p
                    className={`flex items-center gap-1 text-xs font-bold uppercase tracking-wide ${n.tone === "important" ? "text-fail" : "text-primary-text"}`}
                  >
                    <Icon name={n.tone === "important" ? "alert" : "bell"} size={13} />
                    {n.tone === "important" ? "Importante" : "Aviso"} · desde {fmtDate(n.createdAt)}
                    {n.endsAt ? ` · sai em ${fmtDate(n.endsAt)}` : " · até encerrar"}
                  </p>
                  <h3 className="break-words text-lg font-bold">{n.title}</h3>
                  <p className="whitespace-pre-line break-words text-sm font-semibold text-muted">{n.body}</p>
                  <div className="mt-1 flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-muted">
                      <Icon name="eye" size={14} />
                      <strong className="font-brand text-sm text-fg">{dismissed[n.id] ?? 0}</strong>{" "}
                      {(dismissed[n.id] ?? 0) === 1 ? "pessoa fechou" : "pessoas fecharam"}
                      {likes[n.id] ? ` · ${likes[n.id]} ${likes[n.id] === 1 ? "curtiu" : "curtiram"}` : null}
                    </span>
                    <EndNoticeButton id={n.id} title={n.title} />
                  </div>
                </article>
              ))}
            </div>
          </AdminBlock>
          {past.length ? (
            <AdminBlock id="antigos" title="Encerrados" icon="clock" tint="gray" aside={<AdminCount n={past.length} />}>
              <ul className={adminRows}>
                {past.map((n) => (
                  <li key={n.id} className={adminRow}>
                    <p className="break-words font-bold">{n.title}</p>
                    <p className="text-xs font-semibold text-muted">
                      {fmtDate(n.createdAt)} até {fmtDate(n.endedAt ?? n.endsAt)} · {dismissed[n.id] ?? 0} fecharam
                      {likes[n.id] ? ` · ${likes[n.id]} ${likes[n.id] === 1 ? "curtiu" : "curtiram"}` : null}
                    </p>
                  </li>
                ))}
              </ul>
            </AdminBlock>
          ) : null}
        </div>
        <AdminBlock id="novo" title="Novo aviso" icon="plus" tint="lavender" className="lg:order-1">
          <AdminBlockBody>
            <NoticeComposer />
          </AdminBlockBody>
        </AdminBlock>
      </div>
    </AdminShell>
  );
}
