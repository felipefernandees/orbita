import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    serverActions: {
      // Uploads de arquivos (Aba Arquivos da ficha de cliente) passam por
      // Server Action; o padrao de 1mb e baixo demais para anexos reais.
      bodySizeLimit: "25mb",
    },
  },
};

export default nextConfig;
