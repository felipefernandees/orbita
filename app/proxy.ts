import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

// A partir do Next.js 16 o antigo middleware.ts vira proxy.ts (mesma funcao,
// nome novo). Doc: https://nextjs.org/docs/app/api-reference/file-conventions/proxy
export function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: [
    /*
     * Roda em tudo, exceto:
     * - _next/static (arquivos estaticos)
     * - _next/image (otimizacao de imagem)
     * - favicon.ico
     * - arquivos com extensao (imagens, css, js, etc.)
     *
     * Achado na etapa de PWA (rodada 9): a lista de extensoes dizia "js" no
     * comentario mas nunca excluia de verdade - .js e .webmanifest caiam no
     * meio do "roda em tudo" e o middleware redirecionava /sw.js e
     * /manifest.webmanifest pro /login quando nao havia sessao. Service
     * worker registrado com um redirect em vez do script real falha
     * silenciosamente (o browser so ve um 307, sem JS pra rodar), e o
     * manifest inacessivel derruba a detectabilidade de instalacao. Os dois
     * sao estaticos e publicos de proposito, nunca deveriam passar por auth.
     */
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|js|css|json|webmanifest|woff|woff2|ttf|txt)$).*)",
  ],
};
