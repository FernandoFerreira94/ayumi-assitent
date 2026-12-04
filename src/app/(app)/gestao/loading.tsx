import { pageMainClass } from "@/components/ui/page-main";
import { LoadingRegion, Skeleton } from "@/components/ui/Skeleton";

export default function Loading() {
  return (
    <main className={pageMainClass(true)}>
      <LoadingRegion label="Carregando a gestão">
        <Skeleton className="mb-4 ml-1 mt-2 h-9 w-32" />
        <Skeleton className="mb-4 h-12 rounded-full md:w-96" />
        <Skeleton className="mb-4 h-36 rounded-[1.75rem] md:h-24" />
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <Skeleton className="h-72 rounded-[1.75rem]" />
          <Skeleton className="h-20 rounded-[1.75rem] md:h-56" />
        </div>
      </LoadingRegion>
    </main>
  );
}
