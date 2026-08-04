import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { AppSidebar } from "@/components/app-sidebar";
import { MobileNav } from "@/components/mobile-nav";
import { UserMenu } from "@/components/user-menu";
import { ThemeToggle } from "@/components/theme-toggle";
import { TimerWidget, type RunningTimer } from "@/components/time/timer-widget";
import { PushBell } from "@/components/push/push-bell";
import { getPrefsEquipe } from "@/lib/actions/notification-prefs";

export default async function AppShellLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  // O proxy.ts ja protege as rotas, mas mantemos o guard aqui como segunda camada.
  if (!user) {
    redirect("/login");
  }

  const { data: profile } = await supabase
    .from("ops_profiles")
    .select("name, email, role")
    .eq("user_id", user.id)
    .maybeSingle();

  if (!profile) {
    redirect("/login?erro=sem-acesso");
  }

  // Timer em andamento do usuario: no maximo 1 (ops_0007). Queries separadas +
  // join manual em JS, no mesmo padrao do resto do app (sem embed do PostgREST).
  // Desde ops_0024 ele pode ter comecado numa TAREFA ou num CHAMADO, entao o
  // widget recebe so rotulo + link e nao precisa saber a origem.
  const { data: runningEntry } = await supabase
    .from("ops_time_entries")
    .select("id, started_at, task_id, ticket_id")
    .eq("user_id", user.id)
    .is("ended_at", null)
    .maybeSingle();

  let runningTimer: RunningTimer | null = null;
  if (runningEntry?.ticket_id) {
    const { data: ticket } = await supabase
      .from("ops_tickets")
      .select("title, client_id")
      .eq("id", runningEntry.ticket_id)
      .maybeSingle();

    if (ticket) {
      // Link pro chamado no contexto do cliente, que e onde o tempo dele
      // aparece junto do saldo de horas.
      const { data: cliente } = await supabase
        .from("ops_clients")
        .select("slug")
        .eq("id", ticket.client_id)
        .maybeSingle();

      runningTimer = {
        id: runningEntry.id as string,
        startedAt: runningEntry.started_at as string,
        label: ticket.title,
        href: cliente?.slug ? `/clientes/${cliente.slug}/chamados` : "/chamados",
      };
    }
  } else if (runningEntry?.task_id) {
    const { data: task } = await supabase
      .from("ops_tasks")
      .select("title, board_id")
      .eq("id", runningEntry.task_id)
      .maybeSingle();

    if (task) {
      runningTimer = {
        id: runningEntry.id as string,
        startedAt: runningEntry.started_at as string,
        label: task.title,
        href: `/entregas/${task.board_id}?task=${runningEntry.task_id}`,
      };
    }
  }

  const isOwner = profile.role === "owner";
  const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";
  // Preferências de notificação (quais tipos ele quer receber). Ficam na
  // conta, então são lidas aqui no servidor e não no navegador.
  const notificationPrefs = isOwner ? await getPrefsEquipe() : {};

  // Lista pro seletor de cliente da sidebar. A RLS de ops_clients (owner ve
  // tudo, colaborador so os clientes de que e membro) ja filtra sozinha, sem
  // precisar de nenhuma logica extra aqui. active=false (pedido novo, rodada
  // 9) some do seletor de proposito, pra lista nao virar cemiterio - cliente
  // desativado continua acessivel direto pela URL/pela tela de Clientes, so
  // nao aparece aqui.
  const { data: clientsForSwitcher } = await supabase
    .from("ops_clients")
    .select("id, name, slug, endereco")
    .eq("active", true)
    .order("name", { ascending: true });

  return (
    <div className="flex min-h-full flex-1">
      <AppSidebar isOwner={isOwner} clients={clientsForSwitcher ?? []} />
      {/* min-w-0 nos dois: sem isso, um item flex se recusa a encolher
          abaixo do "conteudo minimo" (default min-width:auto), entao
          qualquer coisa larga la dentro (o Kanban horizontal, por exemplo)
          estica a pagina inteira em vez de rolar so por dentro do proprio
          overflow-x-auto. Achado testando /entregas/[id] em 390px: a pagina
          toda tinha 1896px de largura, empurrando os botoes do cabecalho
          (Ver cliente, Statuses, Membros, Kanban/Lista) pra fora da tela
          sem ninguem perceber, porque nada ali quebrava linha de verdade. */}
      {/* O respiro do topo: com a webview em tela cheia (black-translucent),
          sem isto o cabeçalho ficaria embaixo do relógio. Sai do inset do
          próprio aparelho, então em tela sem notch vale 0 e nada muda. */}
      <div
        className="flex min-w-0 flex-1 flex-col"
        style={{ paddingTop: "env(safe-area-inset-top)" }}
      >
        <header className="flex h-14 items-center justify-between gap-2 border-b border-border px-3 sm:px-4">
          <div className="flex min-w-0 items-center gap-2">
            <MobileNav isOwner={isOwner} clients={clientsForSwitcher ?? []} />
            <TimerWidget running={runningTimer} />
          </div>
          <div className="flex items-center gap-1">
            {/* Sino só pra owner: os avisos de equipe (chamado novo, cliente
                respondeu, alerta) vêm todos de telas owner-only, então
                inscrever um colaborador criaria inscrição que nunca receberia
                nada. Some também se a chave VAPID pública não estiver setada,
                em vez de mostrar um botão que falharia calado. */}
            {isOwner && vapidPublicKey && (
              <PushBell vapidPublicKey={vapidPublicKey} prefs={notificationPrefs} />
            )}
            <ThemeToggle />
            <UserMenu
              name={profile.name}
              email={profile.email}
              role={profile.role}
            />
          </div>
        </header>
        <main className="min-w-0 flex-1 overflow-y-auto p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}
