import Link from "next/link";
import { KanbanSquare } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/format";
import type { BoardStatus, Task } from "@/lib/boards-meta";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

/**
 * Resumo das entregas (ex-"Tarefas") do cliente, exibido na aba "Entregas"
 * da ficha (reformulacao v2, renomeada a partir da antiga aba "Tarefas").
 * Contagem por status + ultimas 5 entregas atualizadas + atalho para a
 * entrega completa em /entregas/[boardId].
 */
export async function ClientTasksSummary({ clientId }: { clientId: string }) {
  const supabase = await createClient();

  const { data: board } = await supabase
    .from("ops_boards")
    .select("id, name")
    .eq("client_id", clientId)
    .eq("type", "cliente")
    .maybeSingle();

  if (!board) {
    return (
      <Card className="border-dashed">
        <CardHeader>
          <CardTitle>Entregas</CardTitle>
          <CardDescription>Este cliente ainda não tem entregas registradas.</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const [{ data: statuses }, { data: tasks }] = await Promise.all([
    supabase
      .from("ops_board_statuses")
      .select("id, board_id, name, color, sort, group_kind")
      .eq("board_id", board.id)
      .order("sort", { ascending: true })
      .returns<BoardStatus[]>(),
    supabase
      .from("ops_tasks")
      .select(
        "id, board_id, title, description, status_id, priority, due_date, start_date, assignee_id, parent_task_id, sort, visible_to_client, created_by, created_at, updated_at, closed_at"
      )
      .eq("board_id", board.id)
      .is("parent_task_id", null)
      .order("updated_at", { ascending: false })
      .returns<Task[]>(),
  ]);

  const statusById = new Map((statuses ?? []).map((s) => [s.id, s]));
  const countByStatus = new Map<string, number>();
  for (const task of tasks ?? []) {
    const key = task.status_id ?? "sem-status";
    countByStatus.set(key, (countByStatus.get(key) ?? 0) + 1);
  }

  const recentTasks = (tasks ?? []).slice(0, 5);

  return (
    <Card>
      <CardHeader className="border-b">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-col gap-1">
            <CardTitle variant="eyebrow">Entregas</CardTitle>
            <CardDescription>Resumo das entregas deste cliente.</CardDescription>
          </div>
          <Button size="sm" variant="outline" render={<Link href={`/entregas/${board.id}`} />}>
            <KanbanSquare data-icon="inline-start" />
            Abrir entregas
          </Button>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-wrap gap-2">
          {(statuses ?? []).map((status) => (
            <Badge key={status.id} variant="outline" className="gap-1.5">
              <span
                className="size-1.5 rounded-full"
                style={{ backgroundColor: status.color ?? "#94a3b8" }}
              />
              {status.name}: {countByStatus.get(status.id) ?? 0}
            </Badge>
          ))}
        </div>

        <div className="flex flex-col gap-1">
          <span className="text-xs font-medium text-muted-foreground">
            Últimas atualizadas
          </span>
          {recentTasks.length === 0 ? (
            <p className="py-2 text-sm text-muted-foreground">Nenhuma entrega ainda.</p>
          ) : (
            recentTasks.map((task) => (
              <Link
                key={task.id}
                href={`/entregas/${board.id}?task=${task.id}`}
                className="flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent/40"
              >
                <span className="truncate">{task.title}</span>
                <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                  <Badge variant="outline">
                    {statusById.get(task.status_id ?? "")?.name ?? "-"}
                  </Badge>
                  {formatDate(task.updated_at)}
                </span>
              </Link>
            ))
          )}
        </div>
      </CardContent>
    </Card>
  );
}
