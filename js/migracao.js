// Migração de nomes antigos (Igor/Thais, "Jp") para JP/Duda.
// Lógica pura, sem tela nem banco: pode ser testada no Node (`npm test`).
// Os dados no banco só são regravados quando o item for editado/salvo de novo;
// na leitura, tudo aparece com os nomes novos.
import { normalizarPessoa } from "./importer.js";

const CARTAO_LEGADO = {
  "Cresol Igor": "Cresol JP", "Nubank Igor": "Nubank JP", "Nu Igor": "Nubank JP",
  "Nu Thais": "Nu Duda", "Itau Click Thais": "Itau Click Duda", "Itau MC Thais": "Itau MC Duda"
};

export function migrarCartao(nome) {
  if (!nome) return nome;
  return CARTAO_LEGADO[nome] || String(nome).replace(/\bIgor\b/g, "JP").replace(/\bThais\b/g, "Duda");
}

export function migrarPessoa(nome) {
  if (!nome) return nome;
  if (nome === "Jp") return "JP";
  return normalizarPessoa(nome);
}

export function migrarItem(item) {
  if (!item || typeof item !== "object") return item;
  const out = { ...item };
  if (out.cartao) out.cartao = migrarCartao(out.cartao);
  if (out.quem) out.quem = migrarPessoa(out.quem);
  if (out.pessoa) out.pessoa = migrarPessoa(out.pessoa);
  if ((out.tipo === "meta" || out.tipo === "reserva") && !out.pessoa) out.pessoa = "Casal";
  return out;
}

export function migrarAjustes(a) {
  if (!a || typeof a !== "object") return a;
  const out = { ...a };
  if (Array.isArray(out.cartoes)) out.cartoes = out.cartoes.map(migrarCartao);
  if (out.coresCartoes) out.coresCartoes = Object.fromEntries(Object.entries(out.coresCartoes).map(([k, v]) => [migrarCartao(k), v]));
  if (out.configCartoes) out.configCartoes = Object.fromEntries(Object.entries(out.configCartoes).map(([k, v]) => [migrarCartao(k), v]));
  if (Array.isArray(out.pessoas)) out.pessoas = out.pessoas.map(migrarPessoa);
  if (!out.chavePix || typeof out.chavePix !== "object") out.chavePix = {};
  return out;
}
