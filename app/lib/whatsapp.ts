import "server-only";

/**
 * Aviso no WhatsApp (Evolution API), extraído de lib/actions/portal-tickets.ts
 * na ampliação do portal para reuso também no aviso de credencial revelada.
 * Chamada crua na Evolution API: POST message/sendText com a chave da
 * instância no header apikey.
 *
 * Falha de propósito em silêncio: se a Evolution estiver fora do ar ou sem env
 * configurada, quem chamou NÃO pode falhar por causa disso. O aviso é
 * consequência, nunca parte da transação principal.
 */
export async function enviaWhatsApp(texto: string) {
  const base = process.env.EVOLUTION_API_URL;
  const instancia = process.env.EVOLUTION_INSTANCE;
  const chave = process.env.EVOLUTION_API_KEY;
  const numero = process.env.OPS_WHATSAPP_NUMBER;

  if (!base || !instancia || !chave || !numero) {
    console.warn(
      "[whatsapp] aviso pulado: faltam EVOLUTION_API_URL, EVOLUTION_INSTANCE, EVOLUTION_API_KEY ou OPS_WHATSAPP_NUMBER."
    );
    return;
  }

  try {
    const resp = await fetch(`${base}/message/sendText/${instancia}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: chave },
      body: JSON.stringify({ number: numero, text: texto }),
    });
    if (!resp.ok) {
      console.error("[whatsapp] Evolution respondeu", resp.status, (await resp.text()).slice(0, 200));
    }
  } catch (err) {
    console.error("[whatsapp] falha ao enviar:", err);
  }
}
