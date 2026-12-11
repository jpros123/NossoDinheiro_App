import test from "node:test";
import assert from "node:assert/strict";
import { atalhosFrequentes, ultimoLancamento } from "../js/atalhos.js";

const cartao = (mes, descricao, valor, cartao = "Nubank JP") => ({ mes, descricao, valor, cartao, tipo: "Mercado", quem: "JP", parcelaAtual: 1, parcelaTotal: 1 });
const fixa = (mes, descricao, valor) => ({ mes, descricao, valor, categoria: "Essencial", tipo: "Casa", recorrente: true });
const avulsa = (mes, descricao, valor) => ({ mes, descricao, valor, categoria: "Estilo de vida", tipo: "Outros", recorrente: false });

test("sem dados não há atalhos nem último lançamento", () => {
  assert.deepEqual(atalhosFrequentes({ despesas: [], cartoes: [] }), []);
  assert.equal(ultimoLancamento({ despesas: [], cartoes: [] }), null);
});

test("o mais repetido vem primeiro, com o valor mais recente", () => {
  const dados = {
    despesas: [],
    cartoes: [
      cartao("2026-10", "Mercado", 480),
      cartao("2026-11", "Mercado", 500),
      cartao("2026-11", "Uber", 32.9),
      cartao("2026-12", "Mercado", 510),
    ],
  };
  const [topo] = atalhosFrequentes(dados);
  assert.equal(topo.descricao, "Mercado");
  assert.equal(topo.vezes, 3);
  assert.equal(topo.valor, 510); // valor da ocorrência mais recente
  assert.equal(topo.kind, "cartao");
});

test("descrição igual com caixa e acento diferentes é o mesmo atalho", () => {
  const dados = { despesas: [], cartoes: [cartao("2026-11", "Mercado", 100), cartao("2026-12", "MERCADO", 120)] };
  const lista = atalhosFrequentes(dados);
  assert.equal(lista.length, 1);
  assert.equal(lista[0].vezes, 2);
});

test("fixa conta por mês e avulsa por ocorrência; o limite é respeitado", () => {
  const dados = {
    despesas: [fixa("2026-10", "Aluguel", 3000), fixa("2026-11", "Aluguel", 3000), fixa("2026-12", "Aluguel", 3000), avulsa("2026-12", "Farmácia", 80)],
    cartoes: [cartao("2026-12", "Mercado", 500)],
  };
  const lista = atalhosFrequentes(dados, 2);
  assert.equal(lista.length, 2);
  assert.equal(lista[0].descricao, "Aluguel");
  assert.equal(lista[0].vezes, 3);
  assert.equal(lista[0].kind, "fixa");
});

test("último lançamento é o do mês mais recente; fixa não conta", () => {
  const dados = {
    despesas: [fixa("2026-12", "Aluguel", 3000), avulsa("2026-11", "Presente", 150)],
    cartoes: [cartao("2026-11", "Mercado", 500)],
  };
  const ultimo = ultimoLancamento(dados);
  assert.equal(ultimo.descricao, "Presente");
  assert.equal(ultimo.kind, "avulsa");
  assert.equal(ultimo.mes, "2026-11");
});

test("último lançamento desempata pela ordem de lançamento no mesmo mês", () => {
  const dados = {
    despesas: [],
    cartoes: [cartao("2026-12", "Mercado", 500), cartao("2026-12", "Uber", 32.9)],
  };
  assert.equal(ultimoLancamento(dados).descricao, "Uber");
});
