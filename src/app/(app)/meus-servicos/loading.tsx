import { pageMainClass } from "@/components/ui/page-main";
import { LoadingRegion, Skeleton } from "@/components/ui/Skeleton";

export default function Loading() {
  return (
    <main className={pageMainClass()}>
      <LoadingRegion label="Carregando seus serviços">
        <div className="mx-auto grid max-w-2xl gap-4">
          <Skeleton className="ml-1 mt-2 h-9 w-40" />
          <Skeleton className="h-10 rounded-2xl" />
          <Skeleton className="h-12 rounded-full md:w-80" />
          <Skeleton className="h-40 rounded-[1.75rem]" />
          <Skeleton className="h-24 rounded-[1.75rem]" />
        </div>
      </LoadingRegion>
    </main>
  );
}
