import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getSessionProfile } from "@/lib/supabase/profile";
import type { Alert } from "@/lib/alerts-meta";
import { StatCard } from "@/components/shared/stat-card";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { AlertList } from "@/components/alertas/alert-list";
import { NewAlertDialog } from "@/components/alertas/new-alert-dialog";

export default async function AlertasClientePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const { supabase, user, profile } = await getSessionProfile();
  if (!user || !profile) redirect("/login");

  // Owner-only: collaborator nunca ve o modulo Alertas (mesmo por URL direta).
  if (profile.role !== "owner") {
    redirect("/dashboard");
  }

  const { data: client } = await supabase
    .from("ops_clients")
    .select("id, name, slug")
    .eq("slug", slug)
    .maybeSingle();

  if (!client) {
    return (
      <div className="flex flex-col gap-4">
        <Link
          href="/alertas"
          className="flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          Voltar para Alertas
        </Link>
        <Card className="border-dashed">
          <CardHeader>
            <CardTitle>Cliente não encontrado</CardTitle>
            <CardDescription>Este cliente não existe.</CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }

  const { data: alertsRaw } = await supabase
    .from("ops_alerts")
    .select(
      "id, client_id, title, description, flow_name, status, source, payload, created_by, created_at, resolved_at, resolved_by"
    )
    .eq("client_id", client.id)
    .order("created_at", { ascending: false })
    .returns<Alert[]>();

  const alerts = alertsRaw ?? [];
  const open = alerts.filter((a) => a.status === "aberto").length;
  const resolved = alerts.filter((a) => a.status === "resolvido").length;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Link
          href="/alertas"
          className="flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          Voltar para Alertas
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-lg font-semibold tracking-tight">{client.name}</h1>
          <NewAlertDialog clientId={client.id} clientSlug={client.slug} />
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <StatCard label="Erros abertos" value={open} tone={open > 0 ? "danger" : undefined} />
        <StatCard label="Resolvidos" value={resolved} />
      </div>

      <AlertList alerts={alerts} clientSlug={client.slug} />
    </div>
  );
}
