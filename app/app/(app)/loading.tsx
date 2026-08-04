import { Skeleton } from "@/components/ui/skeleton";

/**
 * Boundary de carregamento do shell do app. Sem este arquivo, a navegacao
 * entre abas congelava na pagina anterior ate o servidor terminar todas as
 * queries do Supabase. Com ele, ao clicar numa aba a sidebar/header ficam de
 * pe e a area de conteudo mostra o esqueleto na hora, enquanto os dados
 * chegam em streaming.
 */
export default function AppLoading() {
  return (
    <div className="flex flex-col gap-6">
      <Skeleton className="h-8 w-48" />
      <div className="grid gap-4 lg:grid-cols-3">
        <Skeleton className="h-56 rounded-[1.25rem] lg:col-span-2" />
        <div className="flex flex-col gap-4">
          <Skeleton className="h-24 rounded-[1.25rem]" />
          <Skeleton className="h-28 rounded-[1.25rem]" />
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Skeleton className="h-64 rounded-[1.25rem]" />
        <Skeleton className="h-64 rounded-[1.25rem]" />
      </div>
    </div>
  );
}
