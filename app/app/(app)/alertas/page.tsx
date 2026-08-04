import { redirect } from "next/navigation";
import { getSessionProfile } from "@/lib/supabase/profile";
import { AlertasOverview } from "@/components/alertas/alertas-overview";
import type { ClientAlertCount } from "@/lib/alerts-meta";

export default async function AlertasPage() {
  const { supabase, user, profile } = await getSessionProfile();
  if (!user || !profile) redirect("/login");

  // Owner-only: collaborator nunca ve o modulo Alertas (mesmo por URL direta).
  if (profile.role !== "owner") {
    redirect("/dashboard");
  }

  const [{ data: clients }, { data: alerts }] = await Promise.all([
    supabase.from("ops_clients").select("id, name, slug").order("name", { ascending: true }),
    supabase.from("ops_alerts").select("id, client_id, status"),
  ]);

  const countsByClient = new Map<string, { open: number; resolved: number }>();
  for (const alert of alerts ?? []) {
    if (!alert.client_id) continue;
    const current = countsByClient.get(alert.client_id) ?? { open: 0, resolved: 0 };
    if (alert.status === "aberto") current.open += 1;
    else current.resolved += 1;
    countsByClient.set(alert.client_id, current);
  }

  const perClient: ClientAlertCount[] = (clients ?? [])
    .map((c) => {
      const counts = countsByClient.get(c.id) ?? { open: 0, resolved: 0 };
      return {
        clientId: c.id,
        clientName: c.name,
        clientSlug: c.slug,
        open: counts.open,
        resolved: counts.resolved,
      };
    })
    .sort((a, b) => b.open - a.open || a.clientName.localeCompare(b.clientName, "pt-BR"));

  const totalAbertos = perClient.reduce((sum, c) => sum + c.open, 0);
  const totalResolvidos = perClient.reduce((sum, c) => sum + c.resolved, 0);

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-lg font-semibold tracking-tight">Alertas</h1>
      <AlertasOverview
        totalAbertos={totalAbertos}
        totalResolvidos={totalResolvidos}
        perClient={perClient}
      />
    </div>
  );
}
