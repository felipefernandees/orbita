import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * Criptografia app-layer do Cofre de credenciais: AES-256-GCM com Node crypto
 * nativo, chave em VAULT_MASTER_KEY (hex de 32 bytes, nunca no client).
 *
 * Formato armazenado em secret_ciphertext:
 *   "v1:" + base64(iv (12 bytes) || ciphertext || authTag (16 bytes))
 * O prefixo de versao existe para permitir rotacionar chave/algoritmo no
 * futuro sem quebrar segredos ja gravados (basta versionar "v2:" e decidir
 * o formato pelo prefixo no decrypt).
 *
 * Este modulo e "server-only": nunca deve ser importado por um Client
 * Component, e o valor decifrado nunca deve ser passado para o client fora
 * de uma Server Action explicita de revelacao (ver lib/actions/credentials.ts).
 */

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;
const VERSION_PREFIX = "v1:";

function loadKey(): Buffer {
  const hex = process.env.VAULT_MASTER_KEY;
  if (!hex) {
    throw new Error(
      "VAULT_MASTER_KEY não configurada. Gere com `openssl rand -hex 32` e coloque no .env.local (e nas env vars da Vercel em produção)."
    );
  }
  const key = Buffer.from(hex, "hex");
  if (key.length !== 32) {
    throw new Error(
      "VAULT_MASTER_KEY inválida: precisa ser um hex de 32 bytes (64 caracteres)."
    );
  }
  return key;
}

/** Criptografa um segredo em texto puro. Cada chamada usa um IV aleatorio novo. */
export function encryptSecret(plaintext: string): string {
  const key = loadKey();
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const ciphertext = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();
  const payload = Buffer.concat([iv, ciphertext, authTag]);
  return VERSION_PREFIX + payload.toString("base64");
}

/** Descriptografa um segredo gravado por encryptSecret. Lança erro se a chave ou o formato não baterem. */
export function decryptSecret(stored: string): string {
  const key = loadKey();
  if (!stored.startsWith(VERSION_PREFIX)) {
    throw new Error("Formato de segredo desconhecido (prefixo de versão ausente).");
  }

  const payload = Buffer.from(stored.slice(VERSION_PREFIX.length), "base64");
  if (payload.length < IV_LENGTH + AUTH_TAG_LENGTH) {
    throw new Error("Segredo corrompido: tamanho inválido.");
  }

  const iv = payload.subarray(0, IV_LENGTH);
  const authTag = payload.subarray(payload.length - AUTH_TAG_LENGTH);
  const ciphertext = payload.subarray(IV_LENGTH, payload.length - AUTH_TAG_LENGTH);

  const decipher = createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return plaintext.toString("utf8");
}
