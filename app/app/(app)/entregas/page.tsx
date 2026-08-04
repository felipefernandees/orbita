import { redirect } from "next/navigation";
import { getSessionProfile } from "@/lib/supabase/profile";
import { fetchClientDeliveryOverview } from "@/lib/entregas-meta";
import { EntregasOverview } from "@/components/entregas/entregas-overview";

export default async function EntregasPage() {
  const { supabase, user, profile } = await getSessionProfile();
  if (!user || !profile) redirect("/login");

  // Owner e collaborator acessam esta pagina: o escopo do collaborator (so
  // clientes em que e membro) ja vem pronto da RLS de ops_boards/ops_tasks,
  // reaproveitada dentro de fetchClientDeliveryOverview.
  const { perClient, totals } = await fetchClientDeliveryOverview(supabase);

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-lg font-semibold tracking-tight">Entregas</h1>
      <EntregasOverview totals={totals} perClient={perClient} />
    </div>
  );
}
