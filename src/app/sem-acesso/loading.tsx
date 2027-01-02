import { pageMainClass } from "@/components/ui/page-main";
import { LoadingRegion, Skeleton } from "@/components/ui/Skeleton";

// A página lê sessão e banco; com cacheComponents, sem este limite de Suspense o build falha no prerender.
export default function Loading() {
  return (
    <main className={pageMainClass()}>
      <LoadingRegion label="Carregando"> {/* i18n-ok: página pronta, sem o cookie */}
        <Skeleton className="mb-4 mt-6 h-9 w-48" />
        <Skeleton className="h-40 w-full rounded-2xl" />
      </LoadingRegion>
    </main>
  );
}
