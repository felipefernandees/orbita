import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { redirect, notFound } from "next/navigation";
import { getSessionProfile } from "@/lib/supabase/profile";
import { getClientBySlug } from "@/lib/clients-meta";
import type { Board } from "@/lib/boards-meta";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { BoardView } from "@/components/boards/board-view";
import { loadBoardViewData } from "@/lib/board-view-data";

/**
 * Entregas escopadas a UM cliente: abre DIRETO o Kanban daquele cliente
 * (mesmo BoardView de /entregas/[id]), nao um resumo. Regra de resolucao:
 * 1 board tipo "cliente" por cliente (unico jeito hoje de nascer um board
 * assim é a criacao do cliente, ver lib/actions/clients.ts) - por isso
 * .maybeSingle() aqui é seguro, sem precisar desempatar entre varios.
 * Aberta a qualquer usuário logado (igual à visão geral /entregas), quem
 * filtra de verdade é a RLS de ops_boards/ops_tasks: colaborador sem board
 * em comum com este cliente simplesmente não vê nada, sem erro.
 */
export default async function EntregasDoClientePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ task?: string }>;
}) {
  const { slug } = await params;
  const { task: initialTaskId } = await searchParams;
  const { supabase, user, profile } = await getSessionProfile();
  if (!user || !profile) redirect("/login");

  const client = await getClientBySlug(supabase, slug);
  if (!client) notFound();

  const isOwner = profile.role === "owner";

  const { data: board } = await supabase
    .from("ops_boards")
    .select("id, name, type, client_id, archived, created_at, updated_at")
    .eq("client_id", client.id)
    .eq("type", "cliente")
    .maybeSingle<Board>();

  if (!board) {
    return (
      <div className="flex flex-col gap-4">
        <Link
          href={`/clientes/${client.slug}`}
          className="flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          Voltar para {client.name}
        </Link>
        <Card className="border-dashed">
          <CardHeader>
            <CardTitle>Entregas</CardTitle>
            <CardDescription>Este cliente ainda não tem entregas registradas.</CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }

  const data = await loadBoardViewData(supabase, board, isOwner, user.id);

  return <BoardView {...data} initialTaskId={initialTaskId ?? null} />;
}
