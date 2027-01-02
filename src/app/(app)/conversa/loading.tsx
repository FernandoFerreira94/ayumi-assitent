import { pageMainClass } from "@/components/ui/page-main";
import { LoadingRegion, Skeleton } from "@/components/ui/Skeleton";

export default function Loading() {
  return (
    <main className={pageMainClass()}>
      <LoadingRegion label="Abrindo a conversa">
        <Skeleton className="mb-2 h-12 w-56 rounded-3xl" />
        <Skeleton className="h-28 w-[88%] rounded-3xl" />
      </LoadingRegion>
    </main>
  );
}
