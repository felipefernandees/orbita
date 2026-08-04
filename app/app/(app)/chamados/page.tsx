import { redirect } from "next/navigation";
import { getSessionProfile } from "@/lib/supabase/profile";
import { fetchChamadosTickets } from "@/lib/chamados-meta";
import { ChamadosView } from "@/components/chamados/chamados-view";
import { AbrirChamadoDialog } from "@/components/chamados/abrir-chamado-dialog";

/**
 * Chamados (lado da equipe), visão geral: todos os clientes. Owner-only,
 * igual a Clientes e Alertas: quem responde e aponta tempo é o dono da
 * operação. A RLS de ops_tickets já barra colaborador, e o gate aqui é a segunda
 * camada. Versão escopada por cliente: clientes/[slug]/chamados/page.tsx.
 */
export default async function ChamadosPage() {
  const { supabase, user, profile } = await getSessionProfile();
  if (!user || !profile) redirect("/login");
  if (profile.role !== "owner") redirect("/dashboard");

  const [view, { data: clients }] = await Promise.all([
    fetchChamadosTickets(supabase),
    supabase.from("ops_clients").select("id, name").order("name", { ascending: true }),
  ]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-lg font-semibold tracking-tight">Chamados</h1>
        <AbrirChamadoDialog clientOptions={clients ?? []} />
      </div>
      {/* Sem painel de horas aqui de propósito: esta é a visão de TODOS os
          clientes, e saldo de horas é por cliente. Ele aparece na versão
          escopada, clientes/[slug]/chamados. */}
      <ChamadosView tickets={view} currentUserId={user.id} isOwner={profile.role === "owner"} />
    </div>
  );
}
