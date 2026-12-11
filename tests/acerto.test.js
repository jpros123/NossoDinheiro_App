import test from "node:test";
import assert from "node:assert/strict";
import { calcularAcerto, historicoAcertos, dividirMeio, duasPessoas } from "../js/acerto.js";

const A = {
  cartoes: ["Nubank JP", "Nu Duda"],
  pessoas: ["JP", "Duda", "Casal"],
  categorias: [{ nome: "Essencial", ideal: 50 }],
  tipos: ["Mercado", "Outros"],
  categoriaFaturas: "Essencial"
};

const vazio = () => ({ despesas: [], cartoes: [], rendas: [], faturas: [] });
const cartao = (mes, quem, valor, descricao = "compra") => ({ mes, descricao, cartao: "Nubank JP", valor, quem, tipo: "Mercado", parcelaAtual: 1, parcelaTotal: 1 });
const fixa = (mes, valor, descricao = "aluguel") => ({ mes, descricao, valor, categoria: "Essencial", tipo: "Outros" });

test("dividirMeio: centavo ímpar fica com a primeira parte e o total fecha", () => {
  assert.deepEqual(dividirMeio(10001), [5001, 5000]);
  assert.deepEqual(dividirMeio(10000), [5000, 5000]);
  assert.deepEqual(dividirMeio(0), [0, 0]);
});

test("duasPessoas: ignora o Casal e usa os dois primeiros nomes", () => {
  assert.deepEqual(duasPessoas(A), ["JP", "Duda"]);
  assert.deepEqual(duasPessoas({ pessoas: [] }), ["JP", "Duda"]);
});

test("mês vazio: total zero, ninguém deve nada, acertado", () => {
  const a = calcularAcerto(vazio(), A, "2026-12");
  assert.equal(a.total, 0);
  assert.equal(a.devedor, null);
  assert.equal(a.valor, 0);
  assert.equal(a.acertado, true);
});

test("só gasto do casal: empate, cada um com a metade", () => {
  const d = vazio();
  d.cartoes.push(cartao("2026-12", "Casal", 200));
  const a = calcularAcerto(d, A, "2026-12");
  assert.equal(a.gasto.JP, 100);
  assert.equal(a.gasto.Duda, 100);
  assert.equal(a.devedor, null);
  assert.equal(a.valor, 0);
  assert.equal(a.acertado, true);
});

test("JP gastou 100 no cartão e Duda nada: JP deve 50 para Duda", () => {
  const d = vazio();
  d.cartoes.push(cartao("2026-12", "JP", 100));
  const a = calcularAcerto(d, A, "2026-12");
  assert.equal(a.total, 100);
  assert.equal(a.gasto.JP, 100);
  assert.equal(a.gasto.Duda, 0);
  assert.equal(a.parteJusta.JP, 50);
  assert.equal(a.devedor, "JP");
  assert.equal(a.credor, "Duda");
  assert.equal(a.valor, 50);
  assert.equal(a.restante, 50);
  assert.equal(a.acertado, false);
});

test("fixas dividem meio a meio: fixas 200 + JP 100 no cartão, JP deve 50", () => {
  const d = vazio();
  d.despesas.push(fixa("2026-12", 200));
  d.cartoes.push(cartao("2026-12", "JP", 100));
  const a = calcularAcerto(d, A, "2026-12");
  assert.equal(a.total, 300);
  assert.equal(a.gasto.JP, 200); // 100 de fixas + 100 no cartão
  assert.equal(a.gasto.Duda, 100); // 100 de fixas
  assert.equal(a.devedor, "JP");
  assert.equal(a.valor, 50);
});

test("fatura não detalhada também divide meio a meio", () => {
  const d = vazio();
  d.cartoes.push(cartao("2026-12", "JP", 60));
  d.faturas.push({ mes: "2026-12", cartao: "Nubank JP", valorInformado: 100, status: "Pendente" });
  const a = calcularAcerto(d, A, "2026-12");
  assert.equal(a.total, 100);
  assert.equal(a.naoDetalhada, 40);
  assert.equal(a.gasto.JP, 80); // 60 próprios + 20 da parte não detalhada
  assert.equal(a.gasto.Duda, 20);
  assert.equal(a.valor, 30);
});

test("centavo ímpar: JP 100,01 e Duda 0 — transfere 50,00 e sobra 1 centavo", () => {
  const d = vazio();
  d.cartoes.push(cartao("2026-12", "JP", 100.01));
  const a = calcularAcerto(d, A, "2026-12");
  assert.equal(a.valor, 50);
  assert.equal(a.restoCentavo, 1);
});

test("acerto registrado abate o restante; parcial não quita, total quita", () => {
  const d = vazio();
  d.cartoes.push(cartao("2026-12", "JP", 100));
  const parcial = calcularAcerto(d, A, "2026-12", [{ mes: "2026-12", de: "JP", para: "Duda", valor: 20, criadoEm: 1 }]);
  assert.equal(parcial.jaAcertado, 20);
  assert.equal(parcial.restante, 30);
  assert.equal(parcial.acertado, false);
  const total = calcularAcerto(d, A, "2026-12", [
    { mes: "2026-12", de: "JP", para: "Duda", valor: 20, criadoEm: 1 },
    { mes: "2026-12", de: "JP", para: "Duda", valor: 30, criadoEm: 2 }
  ]);
  assert.equal(total.restante, 0);
  assert.equal(total.acertado, true);
});

test("acerto de outro mês e na direção contrária não abatem o restante", () => {
  const d = vazio();
  d.cartoes.push(cartao("2026-12", "JP", 100));
  const a = calcularAcerto(d, A, "2026-12", [
    { mes: "2026-11", de: "JP", para: "Duda", valor: 50, criadoEm: 1 },
    { mes: "2026-12", de: "Duda", para: "JP", valor: 50, criadoEm: 2 }
  ]);
  assert.equal(a.jaAcertado, 0);
  assert.equal(a.restante, 50);
  assert.equal(a.acertos.length, 1); // só o do mês aparece no histórico do mês
});

test("histórico: meses com gasto, do mais recente ao mais antigo", () => {
  const d = vazio();
  d.cartoes.push(cartao("2026-11", "JP", 100));
  d.cartoes.push(cartao("2026-12", "Duda", 80));
  const h = historicoAcertos(d, A, []);
  assert.deepEqual(h.map((x) => x.mes), ["2026-12", "2026-11"]);
  assert.equal(h[0].devedor, "Duda");
  assert.equal(h[0].valor, 40);
  assert.equal(h[1].devedor, "JP");
  assert.equal(h[1].valor, 50);
});
