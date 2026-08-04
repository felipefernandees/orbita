import { Skeleton } from "@/components/ui/skeleton";

export default function EntregaDetailLoading() {
  return (
    <div className="flex flex-col gap-6">
      <Skeleton className="h-8 w-56" />
      <div className="grid gap-4 md:grid-cols-3 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="flex flex-col gap-3">
            <Skeleton className="h-6 w-32 rounded-full" />
            <Skeleton className="h-28 rounded-[1.25rem]" />
            <Skeleton className="h-28 rounded-[1.25rem]" />
          </div>
        ))}
      </div>
    </div>
  );
}
