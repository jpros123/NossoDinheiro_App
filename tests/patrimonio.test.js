import test from "node:test";
import assert from "node:assert/strict";
import { totalPatrimonio, totaisPorTipo, registrarValor, evolucaoPatrimonio } from "../js/patrimonio.js";

const conta = (nome, tipo, valor, historico) => ({ nome, tipo, valor, historico });

test("totalPatrimonio soma os valores e ignora o que não é número", () => {
  assert.equal(totalPatrimonio([conta("A", "Conta", 1000), conta("B", "Investimento", 2500.5)]), 3500.5);
  assert.equal(totalPatrimonio([conta("A", "Conta", "x"), conta("B", "Conta", 100)]), 100);
  assert.equal(totalPatrimonio([]), 0);
});

test("totaisPorTipo agrupa por tipo; tipo desconhecido vira Conta", () => {
  const t = totaisPorTipo([conta("A", "Conta", 1000), conta("B", "Investimento", 2000), conta("C", "Reserva", 3000), conta("D", "Outro", 500)]);
  assert.deepEqual(t, { Conta: 1500, Investimento: 2000, Reserva: 3000 });
});

test("registrarValor cria o histórico; mesmo mês substitui, mês novo acrescenta", () => {
  const nova = registrarValor(null, { nome: "Itaú", tipo: "Conta", valor: 1000 }, "2026-12");
  assert.deepEqual(nova.historico, [{ mes: "2026-12", valor: 1000 }]);
  const mesma = registrarValor(nova, { nome: "Itaú", tipo: "Conta", valor: 1200 }, "2026-12");
  assert.deepEqual(mesma.historico, [{ mes: "2026-12", valor: 1200 }]);
  const outroMes = registrarValor(mesma, { nome: "Itaú", tipo: "Conta", valor: 1500 }, "2027-01");
  assert.deepEqual(outroMes.historico, [{ mes: "2026-12", valor: 1200 }, { mes: "2027-01", valor: 1500 }]);
});

test("evolucaoPatrimonio carrega o último valor conhecido para os meses seguintes", () => {
  const contas = [
    conta("Itaú", "Conta", 1500, [{ mes: "2026-10", valor: 1000 }, { mes: "2026-12", valor: 1500 }]),
    conta("Tesouro", "Investimento", 2000, [{ mes: "2026-11", valor: 2000 }]),
  ];
  const ev = evolucaoPatrimonio(contas, "2026-12");
  assert.deepEqual(ev, [
    { mes: "2026-10", total: 1000 }, // Tesouro ainda não existia
    { mes: "2026-11", total: 3000 },
    { mes: "2026-12", total: 3500 },
  ]);
});

test("evolucaoPatrimonio sem histórico devolve vazio", () => {
  assert.deepEqual(evolucaoPatrimonio([], "2026-12"), []);
  assert.deepEqual(evolucaoPatrimonio([conta("A", "Conta", 100, [])], "2026-12"), []);
});
