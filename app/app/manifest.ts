import type { MetadataRoute } from "next";

/**
 * PWA da Órbita. Ícones prontos em
 * public/icons/, usados como estão, sem regerar. maskable separado do
 * normal porque o Android recorta em círculo e precisa de zona de
 * segurança menor - servir o mesmo arquivo pros dois papéis distorceria
 * o ícone recortado.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Órbita",
    short_name: "Órbita",
    description: "Órbita: gestão de clientes, entregas, horas e credenciais.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#F4F4F0",
    // Mesma cor do fundo claro do app (app/globals.css --background), não
    // o âmbar da marca: é o que pinta a tela de splash e o cabeçalho do
    // Android no trocador de apps, e o app abre no tema claro por padrão
    // (ThemeProvider defaultTheme="light"). O status bar AO VIVO no iOS
    // segue o viewport.themeColor em app/layout.tsx, que acompanha claro/
    // escuro de verdade - aqui é só o instante antes do app carregar.
    theme_color: "#F4F4F0",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      {
        src: "/icons/icon-192-maskable.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/icons/icon-512-maskable.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
