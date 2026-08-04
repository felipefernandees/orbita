import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getSessionProfile } from "@/lib/supabase/profile";
import type { Board } from "@/lib/boards-meta";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { BoardView } from "@/components/boards/board-view";
import { loadBoardViewData } from "@/lib/board-view-data";

/**
 * Detalhe de uma entrega (kanban/lista de tarefas do cliente). Reaproveita
 * BoardView tal qual o antigo /boards/[id]: o param `id` continua sendo o id
 * do board em ops_boards (1 board tipo "cliente" por cliente) - so o
 * rotulo visivel virou "Entregas", nao houve mudanca de schema.
 */
export default async function EntregaPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ task?: string }>;
}) {
  const { id } = await params;
  const { task: initialTaskId } = await searchParams;
  const { supabase, user, profile } = await getSessionProfile();

  if (!user || !profile) redirect("/login");

  const isOwner = profile.role === "owner";

  const { data: board } = await supabase
    .from("ops_boards")
    .select("id, name, type, client_id, archived, created_at, updated_at")
    .eq("id", id)
    .maybeSingle<Board>();

  if (!board) {
    return (
      <div className="flex flex-col gap-4">
        <Link
          href="/entregas"
          className="flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          Voltar para Entregas
        </Link>
        <Card className="border-dashed">
          <CardHeader>
            <CardTitle>Entrega não encontrada</CardTitle>
            <CardDescription>
              Este cliente não existe ou você não tem acesso a ele.
            </CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }

  const data = await loadBoardViewData(supabase, board, isOwner, user.id);

  return <BoardView {...data} initialTaskId={initialTaskId ?? null} />;
}
