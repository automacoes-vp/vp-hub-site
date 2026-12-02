# Hub dos Sistemas — site

Só o que vai ao ar no Vercel. O projeto completo (módulo de log, formulário, documentação) fica no
repositório privado `vp-hub-logs`; **edite lá** e copie para cá `hub.html` e `api/eventos.js` quando mudarem.

| Arquivo | Papel |
|---|---|
| `hub.html` | o hub; o `build.mjs` gera `public/index.html` lendo pelo servidor |
| `api/eventos.js` | lê os eventos com a `HUB_CHAVE`, que fica só nas variáveis do Vercel |
| `vercel.json` | sem framework; publica só `public/`; cabeçalhos de segurança |
| `teste_vercel.mjs` | `npm test`, sem rede externa |

Nenhuma chave fica neste repositório. Quem vê o site é decidido pelo login do Vercel
(Deployment Protection > Vercel Authentication > All Deployments).
