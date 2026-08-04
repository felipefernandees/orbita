import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// Rotas que nao exigem sessao autenticada. /api/alertas/ingest e o webhook
// publico de automacao (n8n): a autenticacao dele e o segredo validado
// dentro da RPC ops_ingest_alert, nao uma sessao Supabase - por isso precisa
// ficar de fora do bloqueio geral do middleware (ops_0013).
//
// /api/push/horas e o Cron da Vercel (aviso diario de horas contratadas). Quem
// chama e a propria Vercel, sem cookie nenhum: a autenticacao dele e o
// CRON_SECRET no header Authorization, conferido dentro da rota. Sem esta
// linha o cron levaria 307 pro /login e a rota nunca rodaria - sem erro
// nenhum, so um redirect silencioso, exatamente o que aconteceu com o
// manifest e o service worker na etapa 2.
const PUBLIC_PATH_PREFIXES = [
  "/login",
  "/portal",
  "/api/alertas/ingest",
  "/api/push/horas",
  // Abertura de chamado pelo n8n: autenticação é o segredo no cabeçalho,
  // conferido dentro da RPC. Sem esta linha o n8n levaria 307 pro /login e
  // nenhum chamado seria criado, sem erro visível (foi o que aconteceu com
  // o cron de horas). Rota nova chamada por máquina SEMPRE entra aqui.
  "/api/chamados/ingest",
];

function isPublicPath(pathname: string) {
  return PUBLIC_PATH_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

/**
 * Atualiza (refresh) a sessao do Supabase a cada request e protege as rotas
 * autenticadas. Usada pelo proxy.ts na raiz do projeto.
 *
 * Regras:
 * - Sem sessao e rota protegida -> redireciona para /login.
 * - Com sessao mas sem ops_profiles (email fora da seed ops_invite_roles) -> desloga
 *   e redireciona para /login (bloqueio de acesso).
 * - Com sessao valida acessando /login -> redireciona para /dashboard.
 */
export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;
  const publicPath = isPublicPath(pathname);

  if (!user && !publicPath) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  if (user && !publicPath) {
    const { data: profile } = await supabase
      .from("ops_profiles")
      .select("user_id")
      .eq("user_id", user.id)
      .maybeSingle();

    if (!profile) {
      await supabase.auth.signOut();
      const url = request.nextUrl.clone();
      url.pathname = "/login";
      url.searchParams.set("erro", "sem-acesso");
      return NextResponse.redirect(url);
    }
  }

  if (user && pathname === "/login") {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    url.searchParams.delete("erro");
    return NextResponse.redirect(url);
  }

  return supabaseResponse;
}
