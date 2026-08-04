import { Skeleton } from "@/components/ui/skeleton";

export default function ClienteDetailLoading() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-8 w-64" />
      </div>
      <Skeleton className="h-10 w-full max-w-md rounded-full" />
      <div className="grid gap-4 md:grid-cols-2">
        <Skeleton className="h-48 rounded-[1.25rem]" />
        <Skeleton className="h-48 rounded-[1.25rem]" />
      </div>
    </div>
  );
}
