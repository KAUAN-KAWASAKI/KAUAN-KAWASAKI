// Gera stats/atividade.svg e stats/linguagens.svg com os dados públicos do perfil.
// Linguagens: em quantos repositórios públicos cada uma aparece, sem HTML/CSS.
// Roda todo dia no GitHub Actions (.github/workflows/stats.yml).
// Uso local: GITHUB_TOKEN=<token> node scripts/gerar-cartoes.mjs   (ou DADOS=arquivo.json para testar)

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { cartaoAtividade, cartaoLinguagens } from "./cartoes.mjs";

const USUARIO = process.env.GITHUB_USER || "KAUAN-KAWASAKI";
const MAX_LINGUAGENS = 8;
// Marcação, estilo e scripts de build não entram: o cartão mostra linguagens de programação.
const FORA_DA_CONTA = new Set(["HTML", "CSS", "SCSS", "Less", "Dockerfile", "Batchfile", "PowerShell", "Shell", "Makefile", "Procfile"]);

async function buscar() {
  const token = process.env.GITHUB_TOKEN;
  if (!token) {
    console.error("Defina GITHUB_TOKEN para consultar a API GraphQL do GitHub.");
    process.exit(1);
  }
  const consulta = `
    query ($login: String!) {
      user(login: $login) {
        contributionsCollection {
          totalCommitContributions
          totalPullRequestContributions
          totalIssueContributions
          totalPullRequestReviewContributions
        }
        repositories(first: 100, ownerAffiliations: OWNER, isFork: false, privacy: PUBLIC) {
          nodes { languages(first: 20, orderBy: { field: SIZE, direction: DESC }) { edges { size node { name color } } } }
        }
      }
    }`;
  const resposta = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query: consulta, variables: { login: USUARIO } }),
  });
  const corpo = await resposta.json();
  if (!resposta.ok || corpo.errors) {
    console.error("A API do GitHub recusou a consulta:", JSON.stringify(corpo.errors ?? corpo));
    process.exit(1);
  }
  const u = corpo.data.user;
  const c = u.contributionsCollection;
  // Conta em quantos repositórios públicos cada linguagem aparece (por bytes, um projeto grande dominava tudo).
  const porLinguagem = new Map();
  for (const repo of u.repositories.nodes) {
    for (const { size, node } of repo.languages.edges) {
      if (FORA_DA_CONTA.has(node.name)) continue;
      const atual = porLinguagem.get(node.name) ?? { nome: node.name, cor: node.color ?? "#8b949e", repos: 0, bytes: 0 };
      atual.repos += 1;
      atual.bytes += size;
      porLinguagem.set(node.name, atual);
    }
  }
  // Empate no número de repositórios: fica na frente quem tem mais código.
  const linguagens = [...porLinguagem.values()]
    .sort((a, b) => b.repos - a.repos || b.bytes - a.bytes)
    .slice(0, MAX_LINGUAGENS)
    .map(({ nome, cor, repos }) => ({ nome, cor, repos }));
  return {
    tipos: { commits: c.totalCommitContributions, pullRequests: c.totalPullRequestContributions, issues: c.totalIssueContributions, revisoes: c.totalPullRequestReviewContributions },
    linguagens,
  };
}

const dados = process.env.DADOS ? JSON.parse(await readFile(process.env.DADOS, "utf8")) : await buscar();
await mkdir(new URL("../stats/", import.meta.url), { recursive: true });
await writeFile(new URL("../stats/atividade.svg", import.meta.url), cartaoAtividade(dados.tipos));
await writeFile(new URL("../stats/linguagens.svg", import.meta.url), cartaoLinguagens(dados.linguagens));
console.log("stats/atividade.svg e stats/linguagens.svg gerados.");
