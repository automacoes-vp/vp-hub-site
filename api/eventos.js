// GET /api/eventos: lê o App da Web com a chave que fica SÓ no Vercel (HUB_CHAVE) e devolve os eventos.
// A chave nunca vai ao navegador nem a registro: nada aqui escreve a URL com a chave.
//
// ATENÇÃO: não há senha aqui. Quem barra os outros é o login do Vercel (Settings > Deployment Protection >
// Vercel Authentication, escopo "All Deployments"). Sem isso o endereço de produção fica aberto.

// App da Web do projeto "VP · Hub de logs". Não é segredo: sem a chave ele só responde "chave inválida".
const URL_PADRAO = "https://script.google.com/macros/s/AKfycbzotau2iRKWXUFKsYfTbqjqdOxKVBz68Sbcvyt4VSUbFB8EoigPR5wb-7S8keEeAItC/exec";
const DIAS = "30", PRAZO_MS = 25000;

function responde(status, corpo) {
  // em fluxo: 30 dias de eventos podem passar do limite de tamanho de uma resposta inteira
  return new Response(new Blob([JSON.stringify(corpo)]).stream(), {
    status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "private, no-store" },
  });
}

async function le(request) {
  if (request.method !== "GET") return responde(405, { erro: "só leitura" });
  const chave = (process.env.HUB_CHAVE || "").trim();
  if (!chave) return responde(503, { erro: "falta a HUB_CHAVE nas variáveis do projeto no Vercel" });
  try {
    const alvo = new URL((process.env.HUB_URL || URL_PADRAO).trim());
    alvo.searchParams.set("chave", chave);
    alvo.searchParams.set("dias", DIAS);
    const r = await fetch(alvo, { cache: "no-store", redirect: "follow", signal: AbortSignal.timeout(PRAZO_MS) });
    if (!r.ok) return responde(502, { erro: "o App da Web respondeu " + r.status });
    const j = await r.json();
    if (j.erro) {
      return responde(502, { erro: j.erro === "chave inválida" ? "a HUB_CHAVE do Vercel não é a chave atual do Apps Script" : "o App da Web devolveu um erro" });
    }
    return responde(200, { geradoEm: j.geradoEm, eventos: j.eventos || [], uso: j.uso || null, usoErro: j.usoErro || "" });
  } catch {
    // sem repassar a mensagem original: ela pode trazer a URL com a chave
    return responde(502, { erro: "não consegui falar com o App da Web" });
  }
}

export default { fetch: le };
