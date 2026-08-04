import { redirect, notFound } from "next/navigation";
import { getSessionProfile } from "@/lib/supabase/profile";
import { getClientBySlug } from "@/lib/clients-meta";
import { fetchChamadosTickets, fetchClientHours } from "@/lib/chamados-meta";
import { ChamadosView } from "@/components/chamados/chamados-view";
import { AbrirChamadoDialog } from "@/components/chamados/abrir-chamado-dialog";
import { HoursPanel } from "@/components/chamados/hours-panel";

/**
 * Chamados escopados a UM cliente (seletor de contexto, 2026-07-30).
 * Owner-only, igual à visão geral (app/(app)/chamados/page.tsx): filtro de
 * contexto é conveniência de navegação, não controle de acesso, então a
 * mesma trava se aplica aqui.
 */
export default async function ChamadosDoClientePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const { supabase, user, profile } = await getSessionProfile();
  if (!user || !profile) redirect("/login");
  if (profile.role !== "owner") redirect("/dashboard");

  const client = await getClientBySlug(supabase, slug);
  if (!client) notFound();

  // Horas do cliente (mensal contratada, consumo do mês e saldo de extras)
  // saem todas de ops_client_hours_summary, a mesma função que o portal usa.
  // Antes disto a página refazia a conta por fora, com fetchTimeReport, e o
  // risco era exatamente esse: dois cálculos do mesmo número.
  const [view, { hours, credits }] = await Promise.all([
    fetchChamadosTickets(supabase, { clientId: client.id }),
    fetchClientHours(supabase, client.id),
  ]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-lg font-semibold tracking-tight">Chamados · {client.name}</h1>
        <AbrirChamadoDialog clientOptions={[{ id: client.id, name: client.name }]} />
      </div>
      <HoursPanel
        hours={hours}
        credits={credits}
        clientId={client.id}
        clientSlug={slug}
        clientName={client.name}
        isOwner={profile.role === "owner"}
      />
      <ChamadosView
        tickets={view}
        currentUserId={user.id}
        isOwner={profile.role === "owner"}
      />
    </div>
  );
}
