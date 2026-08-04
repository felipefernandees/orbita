import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { Logo } from "@/components/logo";
import { PortalTicketsView } from "@/components/portal/portal-tickets-view";
import { PortalPushCard } from "@/components/push/portal-push-card";
import type { PortalTicketsData } from "@/lib/portal-tickets-meta";

// Pagina publica, sem sessao (proxy.ts libera /portal/*). A RPC grava
// last_seen_at a cada acesso, entao nunca pode ser cacheada estaticamente.
export const dynamic = "force-dynamic";

const tokenSchema = z.string().uuid();

function InvalidLinkPage() {
  return (
    <div
      className="flex min-h-svh items-center justify-center bg-[#F4F4F0] px-6 py-16 text-center"
      style={{ paddingTop: "calc(4rem + env(safe-area-inset-top))" }}
    >
      <div className="flex max-w-sm flex-col items-center gap-2">
        <h1 className="font-heading text-xl font-semibold text-[#141414]">
          Link inválido ou expirado
        </h1>
        <p className="text-sm text-[#6B6B70]">
          Este link de acompanhamento não existe mais ou foi desativado. Peça um link
          novo para quem enviou este.
        </p>
      </div>
    </div>
  );
}

export default async function PortalPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;

  const parsedToken = tokenSchema.safeParse(token);
  if (!parsedToken.success) {
    return <InvalidLinkPage />;
  }

  const supabase = await createClient();
  const [{ data, error }, { data: prefsRow }] = await Promise.all([
    supabase.rpc("ops_portal_tickets", { p_token: parsedToken.data }),
    // Preferências de aviso deste cliente. Falha aqui não pode derrubar o
    // portal: sem elas, tudo aparece como ligado, que é o padrão.
    supabase.rpc("ops_portal_push_prefs", { p_token: parsedToken.data }),
  ]);

  if (error || !data) {
    return <InvalidLinkPage />;
  }

  const portal = data as PortalTicketsData;

  // O py-10 continua valendo; o inset do aparelho é somado por cima, então em
  // tela sem notch fica exatamente como era antes.
  return (
    <div
      className="min-h-svh w-full bg-[#F4F4F0] px-4 py-10 text-[#141414] sm:px-6"
      style={{ paddingTop: "calc(2.5rem + env(safe-area-inset-top))" }}
    >
      {/* Uma coluna só, estreita de propósito: isso é lido no celular. */}
      <div className="mx-auto flex w-full max-w-xl flex-col gap-6">
        <header className="flex flex-col gap-1">
          <h1 className="font-heading text-2xl font-semibold text-[#141414]">
            {portal.client_name}
          </h1>
          <p className="text-sm text-[#6B6B70]">
            Precisa de ajuda? Abra um chamado e acompanhe por aqui.
          </p>
        </header>

        {process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && (
          <PortalPushCard
            token={parsedToken.data}
            vapidPublicKey={process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY}
            prefs={(prefsRow as Record<string, boolean> | null) ?? {}}
          />
        )}

        <PortalTicketsView token={parsedToken.data} data={portal} />

        {/* Rodape: e a marca que o CLIENTE ve. Usa o mesmo <Logo /> do app,
            entao trocar a logo em components/logo.tsx troca aqui junto, sem
            ninguem lembrar de vir mexer nesta pagina. */}
        <footer className="flex justify-center pt-2 text-[#A5A5A0]">
          <Logo className="h-6 text-sm" />
        </footer>
      </div>
    </div>
  );
}
