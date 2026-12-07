import { pageMainClass } from "@/components/ui/page-main";
import { LoadingRegion, Skeleton } from "@/components/ui/Skeleton";

export default function Loading() {
  return (
    <main className={pageMainClass(true)}>
      <LoadingRegion label="Carregando os produtos">
        <Skeleton className="mb-3 mt-2 h-9 w-9 rounded-full" />
        <Skeleton className="mb-4 ml-1 h-9 w-40" />
        <div className="mb-4 grid grid-cols-3 gap-2 lg:grid-cols-4 lg:gap-3">
          <Skeleton className="h-20 rounded-3xl" />
          <Skeleton className="h-20 rounded-3xl" />
          <Skeleton className="hidden h-20 rounded-3xl lg:block" />
          <Skeleton className="h-20 rounded-3xl" />
        </div>
        <Skeleton className="mb-3 h-12 rounded-full" />
        <Skeleton className="mb-3 h-10 w-64 rounded-full" />
        <div className="rounded-[1.75rem] bg-surface p-2">
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="flex items-center gap-3 p-2">
              <Skeleton className="size-10 rounded-[12px]" />
              <div className="grid flex-1 gap-1.5">
                <Skeleton className="h-4 w-36" />
                <Skeleton className="h-3 w-24" />
              </div>
              <Skeleton className="h-6 w-14 rounded-full" />
            </div>
          ))}
        </div>
      </LoadingRegion>
    </main>
  );
}
