"use client";

// Páginas de uma lista em vidro. Só a conta com a chave baixa este arquivo (React.lazy em quem usa).
import "@/components/ui/vidro-motor";
import { GlassPagination } from "@/components/liquid-glass/glass-pagination";

export function Paginas({ total, page, onPage }: { total: number; page: number; onPage: (page: number) => void }) {
  return <GlassPagination total={total} page={page} onPageChange={onPage} aria-label="Páginas de assinantes" className="paginas-vidro p-3" />;
}
