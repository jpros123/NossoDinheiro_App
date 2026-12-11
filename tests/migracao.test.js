import test from "node:test";
import assert from "node:assert/strict";
import { migrarCartao, migrarPessoa, migrarItem, migrarAjustes } from "../js/migracao.js";

test("migrarCartao: nomes antigos viram JP/Duda; nomes atuais não mudam", () => {
  assert.equal(migrarCartao("Cresol Igor"), "Cresol JP");
  assert.equal(migrarCartao("Nubank Igor"), "Nubank JP");
  assert.equal(migrarCartao("Nu Igor"), "Nubank JP");
  assert.equal(migrarCartao("Nu Thais"), "Nu Duda");
  assert.equal(migrarCartao("Itau Click Thais"), "Itau Click Duda");
  assert.equal(migrarCartao("Itau MC Thais"), "Itau MC Duda");
  assert.equal(migrarCartao("Cartão do Igor e da Thais"), "Cartão do JP e da Duda");
  assert.equal(migrarCartao("Nubank JP"), "Nubank JP");
  assert.equal(migrarCartao("Itau Black"), "Itau Black");
  assert.equal(migrarCartao(null), null);
  assert.equal(migrarCartao(""), "");
});

test("migrarPessoa: 'Jp' vira JP; Igor/Thais viram JP/Duda", () => {
  assert.equal(migrarPessoa("Jp"), "JP");
  assert.equal(migrarPessoa("JP"), "JP");
  assert.equal(migrarPessoa("Igor"), "JP");
  assert.equal(migrarPessoa("Thais"), "Duda");
  assert.equal(migrarPessoa("Duda"), "Duda");
  assert.equal(migrarPessoa("Casal"), "Casal");
  assert.equal(migrarPessoa(null), null);
});

test("migrarItem migra cartao/quem/pessoa sem tocar no resto", () => {
  const item = migrarItem({ id: "1", cartao: "Nu Thais", quem: "Thais", valor: 10, mes: "2026-12" });
  assert.deepEqual(item, { id: "1", cartao: "Nu Duda", quem: "Duda", valor: 10, mes: "2026-12" });
  assert.equal(migrarItem({ descricao: "x" }).descricao, "x");
  assert.equal(migrarItem(null), null);
  assert.equal(migrarItem("texto"), "texto");
});

test("migrarItem: meta sem pessoa vira do casal; pessoa antiga é migrada", () => {
  assert.equal(migrarItem({ tipo: "meta", nome: "Viagem" }).pessoa, "Casal");
  assert.equal(migrarItem({ tipo: "reserva", nome: "Reserva", pessoa: "Thais" }).pessoa, "Duda");
  assert.equal(migrarItem({ tipo: "meta", nome: "Viagem", pessoa: "JP" }).pessoa, "JP");
});

test("migrarAjustes migra cartões, cores, config e pessoas", () => {
  const a = migrarAjustes({
    cartoes: ["Cresol Igor", "Nu Duda"],
    coresCartoes: { "Nu Thais": "#fff" },
    configCartoes: { "Nubank Igor": { vencimento: 10 } },
    pessoas: ["Jp", "Thais", "Casal"]
  });
  assert.deepEqual(a.cartoes, ["Cresol JP", "Nu Duda"]);
  assert.deepEqual(a.coresCartoes, { "Nu Duda": "#fff" });
  assert.deepEqual(a.configCartoes, { "Nubank JP": { vencimento: 10 } });
  assert.deepEqual(a.pessoas, ["JP", "Duda", "Casal"]);
  assert.equal(migrarAjustes(null), null);
});
