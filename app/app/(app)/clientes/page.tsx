import { redirect } from "next/navigation";
import { getSessionProfile } from "@/lib/supabase/profile";
import type { Client, ClientFinancials } from "@/lib/clients-meta";
import { fetchClientDeliveryOverview } from "@/lib/entregas-meta";
import { ClientsView } from "@/components/clients/clients-view";

export default async function ClientesPage() {
  const { supabase, user, profile } = await getSessionProfile();

  if (!user || !profile) {
    redirect("/login");
  }

  // Clientes e owner-only na reformulacao v2: nunca expor valores/MRR/status
  // de negocio pro collaborator, nem por URL direta. A sidebar ja esconde o
  // item, isto e defense-in-depth no server.
  if (profile.role !== "owner") {
    redirect("/dashboard");
  }

  const [{ data: clients }, { data: financials }, delivery] = await Promise.all([
    supabase
      .from("ops_clients")
      .select("*")
      .order("created_at", { ascending: false })
      .returns<Client[]>(),
    supabase
      .from("ops_client_financials")
      .select("id, client_id, valor_contrato, recorrencia_mensal, notas")
      .returns<ClientFinancials[]>(),
    fetchClientDeliveryOverview(supabase),
  ]);

  return (
    <ClientsView
      clients={clients ?? []}
      financials={financials ?? []}
      deliveryTotals={delivery.totals}
    />
  );
}
