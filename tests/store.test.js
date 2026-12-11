import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// O store.js roda no navegador (window/localStorage); aqui simulamos os dois
// antes de importar o módulo.
function armazenamentoFake() {
  const dados = {};
  return {
    getItem(k) { return k in dados ? dados[k] : null; },
    setItem(k, v) { dados[k] = String(v); },
    removeItem(k) { delete dados[k]; },
    _dados: dados
  };
}

const armazenamento = armazenamentoFake();
globalThis.window = { addEventListener() {} };
globalThis.localStorage = armazenamento;
// Cada teste começa com o armazenamento vazio (o LocalStore lê o
// localStorage global a cada operação, então basta limpar as chaves).
const limpar = () => Object.keys(armazenamento._dados).forEach((k) => delete armazenamento._dados[k]);

const { COLECOES, novoId, LocalStore } = await import("../js/store.js");

test("COLECOES: exatamente as 8 coleções que o app e o firestore.rules conhecem", () => {
  assert.deepEqual([...COLECOES].sort(), ["acertos", "aportes", "cartoes", "despesas", "faturas", "metas", "patrimonio", "rendas"]);
});

test("novoId: único e só com caracteres seguros para id de documento", () => {
  const ids = new Set(Array.from({ length: 100 }, () => novoId()));
  assert.equal(ids.size, 100);
  for (const id of ids) assert.match(id, /^[a-z0-9]+$/);
});

test("LocalStore: adicionar, atualizar, remover e definir", async () => {
  limpar();
  const s = new LocalStore();
  const id = await s.adicionar("despesas", { mes: "2026-12", descricao: "Aluguel", valor: 3000 });
  assert.ok(id);
  let lista;
  s.observar("despesas", (itens) => { lista = itens; });
  assert.equal(lista.length, 1);
  assert.equal(lista[0].descricao, "Aluguel");
  assert.ok(lista[0].criadoEm);

  await s.atualizar("despesas", id, { valor: 3100 });
  assert.equal(lista[0].valor, 3100);

  await s.definir("despesas", "fixo-1", { mes: "2026-12", descricao: "Luz", valor: 200 });
  assert.equal(lista.length, 2);
  await s.definir("despesas", "fixo-1", { valor: 250 }); // mescla, não duplica
  assert.equal(lista.length, 2);
  assert.equal(lista.find((x) => x.id === "fixo-1").valor, 250);

  await s.remover("despesas", id);
  assert.equal(lista.length, 1);
  assert.equal(lista[0].id, "fixo-1");
});

test("LocalStore: ajustes (documento único, não lista)", async () => {
  limpar();
  const s = new LocalStore();
  let ajustes;
  s.observarAjustes((a) => { ajustes = a; });
  assert.equal(ajustes, null);
  await s.salvarAjustes({ cartoes: ["Itau"] });
  assert.deepEqual(ajustes, { cartoes: ["Itau"] });
});

test("LocalStore: lote aplica várias operações de uma vez", async () => {
  limpar();
  const s = new LocalStore();
  let despesas, rendas;
  s.observar("despesas", (itens) => { despesas = itens; });
  s.observar("rendas", (itens) => { rendas = itens; });
  await s.lote([
    { tipo: "add", col: "despesas", id: "a", dados: { mes: "2026-12", valor: 100 } },
    { tipo: "add", col: "despesas", id: "b", dados: { mes: "2026-12", valor: 200 } },
    { tipo: "add", col: "rendas", dados: { mes: "2026-12", valor: 5000 } },
    { tipo: "update", col: "despesas", id: "a", dados: { valor: 150 } },
    { tipo: "delete", col: "despesas", id: "b" }
  ]);
  assert.equal(despesas.length, 1);
  assert.equal(despesas[0].valor, 150);
  assert.equal(rendas.length, 1);
  // adicionar de novo com o mesmo id sobrescreve, não duplica
  await s.lote([{ tipo: "add", col: "despesas", id: "a", dados: { mes: "2026-12", valor: 999 } }]);
  assert.equal(despesas.length, 1);
  assert.equal(despesas[0].valor, 999);
});

test("LocalStore: lote ignora coleção desconhecida em vez de quebrar", async () => {
  limpar();
  const s = new LocalStore();
  let despesas;
  s.observar("despesas", (itens) => { despesas = itens; });
  await s.lote([
    { tipo: "add", col: "despesas", dados: { mes: "2026-12", valor: 10 } },
    { tipo: "add", col: "colecao_que_nao_existe", dados: { valor: 1 } },
    { tipo: "delete", col: "outra_invalida", id: "x" }
  ]);
  assert.equal(despesas.length, 1);
  assert.equal(armazenamento.getItem("fc_colecao_que_nao_existe"), null);
});

test("LocalStore: dados corrompidos no armazenamento não derrubam a leitura", () => {
  limpar();
  const s = new LocalStore();
  armazenamento.setItem("fc_despesas", "{json quebrado");
  let lista = "não chamado";
  s.observar("despesas", (itens) => { lista = itens; });
  assert.deepEqual(lista, []);
});

test("store.js: 'store' declarado uma única vez (regressão do erro 'Identifier store has already been declared')", () => {
  const fonte = readFileSync(new URL("../js/store.js", import.meta.url), "utf-8");
  const declaracoes = fonte.match(/^\s*(?:export\s+)?(?:const|let|var)\s+store\b/gm) || [];
  assert.equal(declaracoes.length, 1, `esperava 1 declaração de 'store' em js/store.js, encontrei ${declaracoes.length}`);
});
