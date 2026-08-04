/**
 * Contexto de cliente ativo: vive NA URL, nunca em cookie (decisão fechada
 * de projeto). Qualquer path debaixo de /clientes/[slug] está "escopado" a
 * esse cliente; /clientes sozinho (a lista) continua sendo visão geral.
 */
export function activeClientSlugFromPathname(pathname: string): string | null {
  const match = pathname.match(/^\/clientes\/([^/]+)/);
  return match ? match[1] : null;
}
