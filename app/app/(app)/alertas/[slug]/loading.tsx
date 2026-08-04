import { Skeleton } from "@/components/ui/skeleton";

export default function AlertasClienteLoading() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-5 w-32" />
      <Skeleton className="h-8 w-56" />
      <div className="grid gap-3 sm:grid-cols-2">
        <Skeleton className="h-20 rounded-[1.25rem]" />
        <Skeleton className="h-20 rounded-[1.25rem]" />
      </div>
      <div className="flex flex-col gap-2">
        <Skeleton className="h-20 rounded-[1.25rem]" />
        <Skeleton className="h-20 rounded-[1.25rem]" />
        <Skeleton className="h-20 rounded-[1.25rem]" />
      </div>
    </div>
  );
}
