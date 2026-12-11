import test from "node:test";
import assert from "node:assert/strict";
import { calcularFluxo } from "../js/fluxo.js";

const cats = [
  { nome: "Essencial", real: 2408.02, ideal: 4291.02 },
  { nome: "Estilo de vida", real: 4568.69, ideal: 2145.51 },
  { nome: "Guardado", real: 0, ideal: 858.2 },
];

test("a renda se divide nas categorias e na sobra", () => {
  const f = calcularFluxo({ totalRendas: 8582.03, porCategoria: cats, sobra: 1605.32 });
  assert.equal(f.blocos.length, 2); // Guardado zerado não aparece
  assert.equal(f.blocos[0].nome, "Essencial");
  assert.ok(Math.abs(f.blocos[0].pctRenda - 0.2806) < 0.001);
  assert.equal(f.segmentos.length, 3); // 2 categorias + sobra
  assert.equal(f.segmentos[2].nome, "Sobra");
  assert.ok(Math.abs(f.segmentos[2].pct - 0.187) < 0.001);
  const soma = f.segmentos.reduce((a, s) => a + s.pct, 0);
  assert.ok(Math.abs(soma - 1) < 0.001); // a barra fecha em 100%
});

test("categoria acima do ideal é marcada como estouro", () => {
  const f = calcularFluxo({ totalRendas: 8582.03, porCategoria: cats, sobra: 1605.32 });
  assert.equal(f.blocos[0].estouro, false);
  assert.equal(f.blocos[1].estouro, true);
  assert.ok(f.blocos[1].pctIdeal > 2);
});

test("sem ideal, não há % nem estouro", () => {
  const f = calcularFluxo({ totalRendas: 1000, porCategoria: [{ nome: "Outros", real: 100, ideal: 0 }], sobra: 900 });
  assert.equal(f.blocos[0].pctIdeal, null);
  assert.equal(f.blocos[0].estouro, false);
});

test("sem renda, os blocos continuam e a barra some", () => {
  const f = calcularFluxo({ totalRendas: 0, porCategoria: cats, sobra: 0 });
  assert.equal(f.blocos.length, 2);
  assert.equal(f.blocos[0].pctRenda, 0);
  assert.deepEqual(f.segmentos, []);
});

test("sobra negativa não vira segmento", () => {
  const f = calcularFluxo({ totalRendas: 1000, porCategoria: [{ nome: "Essencial", real: 1200, ideal: 500 }], sobra: -200 });
  assert.equal(f.sobra, 0);
  assert.equal(f.segmentos.length, 1);
  assert.equal(f.segmentos[0].nome, "Essencial");
});
