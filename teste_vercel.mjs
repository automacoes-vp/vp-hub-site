// Testes da parte do Vercel, sem rede externa: leitura com a chave (App da Web falso local) e build.
// O login (Vercel Authentication) é configuração do projeto no Vercel e não se testa aqui.
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { readFileSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import api from "./api/eventos.js";

const CHAVE = "chaveficticia" + Math.random().toString(36).slice(2);
const pedido = (metodo = "GET") => new Request("https://hub.exemplo/api/eventos", { method: metodo });
function ambiente(v) {
  for (const k of ["HUB_CHAVE", "HUB_URL"]) delete process.env[k];
  Object.assign(process.env, v);
}

let modo = "ok", visto = null, recebido = null;
const falso = http.createServer(async (req, res) => {
  const u = new URL(req.url, "http://x");
  visto = Object.fromEntries(u.searchParams);
  if (modo === "fora") { res.writeHead(500); return res.end("quebrou"); }
  if (modo === "html") { res.writeHead(200); return res.end("<html>entre na sua conta</html>"); }
  res.writeHead(200, { "content-type": "application/json" });
  if (modo === "grava") {
    let t = ""; for await (const c of req) t += c;
    recebido = JSON.parse(t);
    return res.end(JSON.stringify({ ok: true, conclusoes: { id1: { por: recebido.por, quando: "2026-12-03T10:00:00Z" } } }));
  }
  if (modo === "chave" || u.searchParams.get("chave") !== CHAVE) return res.end(JSON.stringify({ erro: "chave inválida" }));
  res.end(JSON.stringify({ geradoEm: "2026-12-02T10:00:00Z", eventos: [{ sistema: "SIS-015", id_evento: "id1" }],
    ...(modo === "uso" ? { uso: [{ sistema: "SIS-015", data: "2026-12-02" }], usoErro: "" } : {}) }));
});
await new Promise((r) => falso.listen(0, "127.0.0.1", r));
const URL_FALSA = "http://127.0.0.1:" + falso.address().port + "/exec";
test.after(() => falso.close());

test("api: lê com a chave e não a devolve", async () => {
  ambiente({ HUB_CHAVE: "  " + CHAVE + "\n", HUB_URL: URL_FALSA });
  modo = "ok";
  const r = await api.fetch(pedido()), corpo = await r.text();
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(visto, { chave: CHAVE, dias: "30" });
  assert.equal(JSON.parse(corpo).eventos.length, 1);
  assert.ok(!corpo.includes(CHAVE));
});

test("api: repassa o uso; App da Web antigo vira uso null", async () => {
  ambiente({ HUB_CHAVE: CHAVE, HUB_URL: URL_FALSA });
  modo = "ok";
  assert.equal((await (await api.fetch(pedido())).json()).uso, null);
  modo = "uso";
  const j = await (await api.fetch(pedido())).json();
  assert.equal(j.uso.length, 1);
  assert.equal(j.usoErro, "");
});

test("api: sem HUB_CHAVE não chama o App da Web", async () => {
  ambiente({ HUB_URL: URL_FALSA });
  visto = null;
  const r = await api.fetch(pedido());
  assert.equal(r.status, 503);
  assert.match(await r.text(), /falta a HUB_CHAVE/);
  assert.equal(visto, null);
});

test("api: falhas viram aviso claro, sem a chave", async () => {
  const casos = [
    ["chave", URL_FALSA, /não é a chave atual/],
    ["fora", URL_FALSA, /respondeu 500/],
    ["html", URL_FALSA, /não consegui falar/],
    ["ok", "http://127.0.0.1:1/exec", /não consegui falar/],
    ["ok", "isto não é um link", /não consegui falar/],
  ];
  for (const [m, url, texto] of casos) {
    modo = m; ambiente({ HUB_CHAVE: CHAVE, HUB_URL: url });
    const r = await api.fetch(pedido()), corpo = await r.text();
    assert.equal(r.status, 502, m);
    assert.match(corpo, texto);
    assert.ok(!corpo.includes(CHAVE));
  }
  ambiente({ HUB_CHAVE: CHAVE, HUB_URL: URL_FALSA });
  assert.equal((await api.fetch(pedido("DELETE"))).status, 405);
});

const grava = (corpo, cab = {}) => new Request("https://hub.exemplo/api/eventos", { method: "POST", body: JSON.stringify(corpo),
  headers: { "content-type": "application/json", origin: "https://hub.exemplo", ...cab } });

test("api: grava a conclusão com a chave no corpo, sem devolvê-la", async () => {
  ambiente({ HUB_CHAVE: CHAVE, HUB_URL: URL_FALSA });
  modo = "grava"; recebido = null;
  const r = await api.fetch(grava({ acao: "concluir", ids: ["id1"], por: "pessoa.teste", chave: "outra" })), corpo = await r.text();
  assert.equal(r.status, 200);
  assert.deepEqual(recebido, { chave: CHAVE, acao: "concluir", ids: ["id1"], por: "pessoa.teste", evidencia: "", acao_id: "" });
  assert.deepEqual(visto, {});
  assert.equal(JSON.parse(corpo).conclusoes.id1.por, "pessoa.teste");
  assert.ok(!corpo.includes(CHAVE));
});

test("api: excluir leva a evidência; anexo da evidência passa com a chave", async () => {
  ambiente({ HUB_CHAVE: CHAVE, HUB_URL: URL_FALSA });
  modo = "grava"; recebido = null;
  let r = await api.fetch(grava({ acao: "excluir", ids: ["id1"], por: "p", evidencia: "duplicado do id0", acao_id: "cx1", extra: "x" }));
  assert.equal(r.status, 200);
  assert.deepEqual(recebido, { chave: CHAVE, acao: "excluir", ids: ["id1"], por: "p", evidencia: "duplicado do id0", acao_id: "cx1" });
  r = await api.fetch(grava({ acao: "anexo_conclusao", acao_id: "cx1", anexo_id: "ax1", nome: "print.png", dados: "A".repeat(3000000) }));
  assert.equal(r.status, 200);
  assert.equal(recebido.acao, "anexo_conclusao"); assert.equal(recebido.chave, CHAVE); assert.equal(recebido.dados.length, 3000000);
});

test("api: não grava pedido de outro site nem pedido torto", async () => {
  ambiente({ HUB_CHAVE: CHAVE, HUB_URL: URL_FALSA });
  const bom = { acao: "concluir", ids: ["id1"], por: "x" };
  recebido = null; visto = null;
  for (const [p, status] of [
    [grava(bom, { origin: "https://outro.exemplo" }), 403],
    [grava(bom, { "sec-fetch-site": "cross-site" }), 403],
    [grava(bom, { "content-type": "text/plain" }), 403],
    [pedido("POST"), 403],
    [grava({ acao: "apagar", ids: ["id1"] }), 400],
    [grava({ acao: "concluir", ids: [] }), 400],
    [grava({ ...bom, lixo: "a".repeat(13000) }), 400],
    [grava({ acao: "anexo_conclusao", acao_id: "cx1", anexo_id: "a b", dados: "AA" }), 400],
    [grava({ acao: "anexo_conclusao", acao_id: "cx1", anexo_id: "ax1", dados: "A".repeat(4400000) }), 400],
  ]) assert.equal((await api.fetch(p)).status, status);
  assert.equal(visto, null);
});

test("build: publica só o hub, lendo pelo servidor; o hub.html fica como estava", () => {
  const antes = readFileSync("hub.html", "utf8");
  execFileSync(process.execPath, ["build.mjs"]);
  assert.deepEqual(readdirSync("public"), ["index.html"]);
  const saida = readFileSync("public/index.html", "utf8");
  assert.ok(saida.includes("const PELO_SERVIDOR = true;") && !saida.includes("const PELO_SERVIDOR = false;"));
  assert.equal(readFileSync("hub.html", "utf8"), antes);
  assert.ok(antes.includes("const PELO_SERVIDOR = false;"));
});
