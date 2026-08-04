import { redirect, notFound } from "next/navigation";
import { getSessionProfile } from "@/lib/supabase/profile";
import { getClientBySlug } from "@/lib/clients-meta";
import { enumerateDays, weekRange } from "@/lib/time-meta";
import { fetchTimeReport } from "@/lib/reports/time-report";
import type { ProfileLite } from "@/lib/boards-meta";
import { TimesheetView } from "@/components/time/timesheet-view";
import { ManageMembersDialog } from "@/components/boards/manage-members-dialog";

/**
 * Horas escopadas a UM cliente (seletor de contexto, 2026-07-30). Mesma
 * lógica de app/(app)/horas/page.tsx, com filtro de clientId fixo pela URL
 * (não é um campo que o usuário edita, é o contexto ativo). Owner vê todo
 * mundo que trabalhou nesse cliente; colaborador só a si mesmo, igual à
 * visão geral, reforçado aqui além da RLS de ops_time_entries.
 *
 * Sem entrada manual de horas nem seletor de tarefa aqui: essa tela é
 * consulta, o apontamento continua no timer normal (dashboard/entregas).
 */
export default async function HorasDoClientePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ from?: string; to?: string; person?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { supabase, user, profile } = await getSessionProfile();
  if (!user || !profile) redirect("/login");

  const client = await getClientBySlug(supabase, slug);
  if (!client) notFound();

  const isOwner = profile.role === "owner";
  const range = sp.from && sp.to ? { start: sp.from, end: sp.to } : weekRange();
  const person = isOwner ? (sp.person ?? "todos") : user.id;

  const { rows, profiles } = await fetchTimeReport(
    supabase,
    {
      period: "custom",
      from: range.start,
      to: range.end,
      person,
      billable: "todos",
      clientId: client.id,
    },
    { userId: user.id, isOwner }
  );

  const people = profiles.map((p) => ({ user_id: p.user_id, name: p.name }));

  // Gerenciar quem está no projeto a partir daqui, sem precisar ir até o
  // board: mesmo mecanismo de sempre (ops_board_members + ManageMembersDialog),
  // nenhum paralelo. Só o owner vê, igual ao botão dentro do Kanban. Cliente
  // sem board ainda (caso vazio): nada pra gerenciar, o botão some.
  let boardMembersDialog: { boardId: string; allProfiles: ProfileLite[]; memberIds: string[] } | null =
    null;
  if (isOwner) {
    const { data: board } = await supabase
      .from("ops_boards")
      .select("id")
      .eq("client_id", client.id)
      .eq("type", "cliente")
      .maybeSingle();

    if (board) {
      const [{ data: members }, { data: allProfiles }] = await Promise.all([
        supabase.from("ops_board_members").select("user_id").eq("board_id", board.id),
        supabase
          .from("ops_profiles")
          .select("user_id, name, email, role")
          .order("name", { ascending: true })
          .returns<ProfileLite[]>(),
      ]);
      boardMembersDialog = {
        boardId: board.id,
        allProfiles: allProfiles ?? [],
        memberIds: (members ?? []).map((m) => m.user_id),
      };
    }
  }

  const exportParams = new URLSearchParams({
    period: "custom",
    from: range.start,
    to: range.end,
    person,
    billable: "todos",
    clientId: client.id,
  });
  const exportHref = `/api/horas/exportar?${exportParams.toString()}`;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-lg font-semibold tracking-tight">Horas · {client.name}</h1>
        {boardMembersDialog ? (
          <ManageMembersDialog
            boardId={boardMembersDialog.boardId}
            allProfiles={boardMembersDialog.allProfiles}
            memberIds={boardMembersDialog.memberIds}
          />
        ) : null}
      </div>
      <TimesheetView
        isOwner={isOwner}
        range={range}
        days={enumerateDays(range)}
        rows={rows}
        profiles={people}
        currentUserId={user.id}
        currentUserName={profile.name}
        selectedPerson={person}
        taskOptions={[]}
        exportHref={exportHref}
      />
    </div>
  );
}
