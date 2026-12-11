// Atalhos de lançamento: os lançamentos que o casal mais repete, e o último.
// Puro e testável: recebe só os dados ({ despesas, cartoes }) e devolve
// modelos prontos para abrir o formulário já preenchido (sem id, ou seja,
// sempre um lançamento novo — nunca uma edição).
import { semAcento } from "./importer.js";

const chaveDesc = (descricao) => semAcento(String(descricao || "").trim().toLowerCase());

// Os mais repetidos primeiro (por vezes, desempatando pelo mês mais recente).
// Fixas contam por mês em que aparecem; compras no cartão, por ocorrência.
export function atalhosFrequentes(dados, limite = 3) {
  const grupos = new Map();
  const registrar = (kind, descricao, valor, extra, mes) => {
    if (!descricao || !String(descricao).trim()) return;
    const k = `${kind}|${chaveDesc(descricao)}|${extra.cartao || extra.categoria || ""}`;
    const g = grupos.get(k);
    if (g) {
      g.vezes += 1;
      if (mes >= g.mes) { g.valor = valor; g.mes = mes; Object.assign(g, extra); }
    } else {
      grupos.set(k, { kind, descricao: String(descricao).trim(), valor, vezes: 1, mes, ...extra });
    }
  };
  for (const d of dados.despesas || []) {
    const fixa = d.recorrente !== false;
    registrar(fixa ? "fixa" : "avulsa", d.descricao, d.valor, { categoria: d.categoria, tipo: d.tipo }, d.mes);
  }
  for (const i of dados.cartoes || []) {
    registrar("cartao", i.descricao, i.valor, { cartao: i.cartao, tipo: i.tipo, quem: i.quem }, i.mes);
  }
  return [...grupos.values()]
    .sort((a, b) => b.vezes - a.vezes || String(b.mes).localeCompare(String(a.mes)))
    .slice(0, limite);
}

// O lançamento mais recente entre compras no cartão e despesas avulsas.
// Fixas ficam fora: elas se repetem todo mês, então "último" não diz nada.
export function ultimoLancamento(dados) {
  let melhor = null;
  const considerar = (kind, item, extra) => {
    if (!item?.descricao || !String(item.descricao).trim()) return;
    if (!melhor || String(item.mes) >= String(melhor.mes)) {
      melhor = { kind, descricao: String(item.descricao).trim(), valor: item.valor, mes: item.mes, ...extra };
    }
  };
  for (const i of dados.cartoes || []) considerar("cartao", i, { cartao: i.cartao, tipo: i.tipo, quem: i.quem });
  for (const d of dados.despesas || []) {
    if (d.recorrente !== false) continue;
    considerar("avulsa", d, { categoria: d.categoria, tipo: d.tipo });
  }
  return melhor;
}
