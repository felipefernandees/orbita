import { redirect } from "next/navigation";
import { getSessionProfile } from "@/lib/supabase/profile";
import { fetchActivityLog } from "@/lib/reports/activity-log";
import type { MemberRowData } from "@/components/admin/members-table";
import type { InviteRowData } from "@/components/admin/invites-table";
import { MembersTable } from "@/components/admin/members-table";
import { InvitesTable } from "@/components/admin/invites-table";
import { ActivityLogTable } from "@/components/admin/activity-log-table";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export default async function AdminPage() {
  const { supabase, user, profile } = await getSessionProfile();
  if (!user || !profile) redirect("/login");

  // Owner-only checado no server: colaborador que tentar acessar /admin volta pro dashboard.
  if (profile.role !== "owner") {
    redirect("/dashboard");
  }

  const [{ data: members }, { data: invites }, activity] = await Promise.all([
    supabase
      .from("ops_profiles")
      .select("user_id, name, email, role, hourly_rate, active")
      .order("name", { ascending: true })
      .returns<MemberRowData[]>(),
    supabase
      .from("ops_invite_roles")
      .select("email, role, hourly_rate")
      .order("created_at", { ascending: false })
      .returns<InviteRowData[]>(),
    fetchActivityLog(supabase, { limit: 200 }),
  ]);

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-lg font-semibold tracking-tight">Admin</h1>

      <Tabs defaultValue="membros">
        <TabsList className="w-fit max-w-full overflow-x-auto">
          <TabsTrigger value="membros">Membros</TabsTrigger>
          <TabsTrigger value="atividade">Atividade</TabsTrigger>
        </TabsList>

        <TabsContent value="membros" className="flex flex-col gap-4 pt-2">
          <Card>
            <CardHeader className="border-b">
              <CardTitle variant="eyebrow">Membros</CardTitle>
              <CardDescription>
                Papel e ativação de quem já tem conta no sistema. Valor/hora e remoção da
                equipe ficam dentro de Editar.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <MembersTable members={members ?? []} currentUserId={user.id} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="border-b">
              <CardTitle variant="eyebrow">Convites</CardTitle>
              <CardDescription>
                Só e-mails liberados aqui conseguem criar conta em /login. Convide antes de
                avisar a pessoa.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <InvitesTable invites={invites ?? []} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="atividade" className="pt-2">
          <Card>
            <CardHeader className="border-b">
              <CardTitle variant="eyebrow">Atividade</CardTitle>
              <CardDescription>
                Últimas 200 ações registradas no sistema, com filtro de pessoa, entidade e
                período.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ActivityLogTable rows={activity} />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
