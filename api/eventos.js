// GET /api/eventos: lê o App da Web com a chave que fica SÓ no Vercel (HUB_CHAVE) e devolve os eventos.
// POST /api/eventos: conclui, exclui ou reabre um chamado (concluir e excluir com evidência) e sobe o anexo da
// evidência; só aceita pedido vindo do próprio hub.
// A chave nunca vai ao navegador nem a registro: nada aqui escreve a URL com a chave.
//
// ATENÇÃO: não há senha aqui. Quem barra os outros é o login do Vercel (Settings > Deployment Protection >
// Vercel Authentication, escopo "All Deployments"). Sem isso o endereço de produção fica aberto.

// App da Web do projeto "VP · Hub de logs". Não é segredo: sem a chave ele só responde "chave inválida".
const URL_PADRAO = "https://script.google.com/macros/s/AKfycbzotau2iRKWXUFKsYfTbqjqdOxKVBz68Sbcvyt4VSUbFB8EoigPR5wb-7S8keEeAItC/exec";
const DIAS = "30", PRAZO_MS = 25000, CORPO_MAX = 12000;
// anexo da evidência: um arquivo por pedido, até 3 MB (em base64 ~4 MB; a Vercel aceita até 4,5 MB por pedido)
const ANEXO_CORPO_MAX = 4300000;
const ID_OK = /^[A-Za-z0-9_-]{2,64}$/;

function responde(status, corpo) {
  // em fluxo: 30 dias de eventos podem passar do limite de tamanho de uma resposta inteira
  return new Response(new Blob([JSON.stringify(corpo)]).stream(), {
    status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "private, no-store" },
  });
}

// outro site não pode usar o login do Vercel da pessoa para gravar
function doProprioHub(request) {
  const origem = request.headers.get("origin"), site = request.headers.get("sec-fetch-site");
  if (!(request.headers.get("content-type") || "").startsWith("application/json")) return false;
  if (site && site !== "same-origin") return false;
  try { return !!origem && new URL(origem).host === (request.headers.get("host") || new URL(request.url).host); } catch { return false; }
}

async function pedidoDeGravar(request) {
  try {
    const texto = await request.text();
    if (texto.length > ANEXO_CORPO_MAX) return null;
    const p = JSON.parse(texto);
    if (p.acao === "anexo_conclusao") {
      if (!ID_OK.test(String(p.acao_id)) || !ID_OK.test(String(p.anexo_id)) || typeof p.dados !== "string") return null;
      return { acao: p.acao, acao_id: String(p.acao_id), anexo_id: String(p.anexo_id), nome: String(p.nome || "anexo").slice(0, 150), dados: p.dados };
    }
    if (texto.length > CORPO_MAX) return null;
    const { acao, ids, por } = p;
    if (!["concluir", "excluir", "reabrir"].includes(acao) || !Array.isArray(ids) || !ids.length) return null;
    if (acao === "reabrir") return { acao, ids: ids.map(String), por: String(por || "") };
    return { acao, ids: ids.map(String), por: String(por || ""), evidencia: String(p.evidencia || ""), acao_id: String(p.acao_id || "") };
  } catch { return null; }
}

async function le(request) {
  const grava = request.method === "POST";
  if (!grava && request.method !== "GET") return responde(405, { erro: "método não aceito" });
  if (grava && !doProprioHub(request)) return responde(403, { erro: "só o próprio hub pode gravar" });
  const pedido = grava ? await pedidoDeGravar(request) : null;
  if (grava && !pedido) return responde(400, { erro: "pedido inválido" });
  const chave = (process.env.HUB_CHAVE || "").trim();
  if (!chave) return responde(503, { erro: "falta a HUB_CHAVE nas variáveis do projeto no Vercel" });
  try {
    const alvo = new URL((process.env.HUB_URL || URL_PADRAO).trim());
    if (!grava) {
      alvo.searchParams.set("chave", chave);
      alvo.searchParams.set("dias", DIAS);
    }
    // gravando, a chave vai no corpo; o Apps Script responde com um redirecionamento, lido como GET
    const r = await fetch(alvo, { cache: "no-store", redirect: "follow", signal: AbortSignal.timeout(PRAZO_MS),
      ...(grava ? { method: "POST", headers: { "content-type": "text/plain;charset=utf-8" }, body: JSON.stringify({ chave, ...pedido }) } : {}) });
    if (!r.ok) return responde(502, { erro: "o App da Web respondeu " + r.status });
    const j = await r.json();
    if (j.erro) {
      // gravando, o motivo do Apps Script ("a evidência é obrigatória…") vai à tela; ele nunca traz a chave
      return responde(502, { erro: j.erro === "chave inválida" ? "a HUB_CHAVE do Vercel não é a chave atual do Apps Script"
        : grava ? String(j.erro).slice(0, 200) : "o App da Web devolveu um erro" });
    }
    if (grava) return j.ok ? responde(200, { ok: true, conclusoes: j.conclusoes || {} }) : responde(502, { erro: "o App da Web não gravou" });
    return responde(200, { geradoEm: j.geradoEm, eventos: j.eventos || [], uso: j.uso || null, usoErro: j.usoErro || "",
      conclusoes: j.conclusoes || {}, concluintes: j.concluintes || [], anexos: j.anexos || {} });
  } catch {
    // sem repassar a mensagem original: ela pode trazer a URL com a chave
    return responde(502, { erro: "não consegui falar com o App da Web" });
  }
}

export default { fetch: le };
