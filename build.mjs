// Monta o que o Vercel publica: SÓ o hub, em public/index.html, lendo pelo servidor. O hub.html continua
// sendo o único arquivo editado e segue abrindo direto do disco (pedindo link e chave).
import { readFileSync, writeFileSync, mkdirSync, rmSync } from "node:fs";

const MARCA = "const PELO_SERVIDOR = false;";
const html = readFileSync(new URL("./hub.html", import.meta.url), "utf8");
if (html.split(MARCA).length !== 2) throw new Error(`hub.html precisa ter exatamente uma linha "${MARCA}"`);

const saida = new URL("./public/", import.meta.url);
rmSync(saida, { recursive: true, force: true });
mkdirSync(saida);
writeFileSync(new URL("index.html", saida), html.replace(MARCA, "const PELO_SERVIDOR = true;"));
console.log("public/index.html pronto");
