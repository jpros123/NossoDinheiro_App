import test from "node:test";
import assert from "node:assert/strict";
import { resumoMensal, resumoAnual, compararAnos, listarLancamentos, csvLancamentos, csvResumoMensal, csvAnual, campoCsv, valorCsv, evolucaoMetas } from "../js/relatorios.js";

const A = {
  cartoes: ["Itau"], pessoas: ["JP", "Duda", "Casal"], categoriaFaturas: "Estilo de vida",
  categorias: [
    { nome: "Essencial", ideal: 50 }, { nome: "Estilo de vida", ideal: 25 },
    { nome: "Mesada casal", ideal: 15 }, { nome: "Guardado", ideal: 10 }
  ]
};
function dados() {
  return {
    despesas: [
      { mes: "2026-11", descricao: "Aluguel", valor: 3000, categoria: "Essencial", tipo: "Casa", status: "Pago" },
      { mes: "2026-12", descricao: "Aluguel", valor: 3000, categoria: "Essencial", tipo: "Casa", status: "Pago" },
      { mes: "2025-12", descricao: "Aluguel", valor: 2500, categoria: "Essencial", tipo: "Casa", status: "Pago" },
    ],
    cartoes: [
      { mes: "2026-12", cartao: "Itau", descricao: "Mercado", valor: 500, tipo: "Mercado", quem: "JP" },
      { mes: "2025-12", cartao: "Itau", descricao: "Mercado", valor: 400, tipo: "Mercado", quem: "JP" },
    ],
    rendas: [
      { mes: "2026-12", tipo: "salario", descricao: "Salário JP", valor: 8000, pessoa: "JP" },
      { mes: "2026-12", tipo: "salario", descricao: "Salário Duda", valor: 4000, pessoa: "Duda" },
      { mes: "2025-12", tipo: "salario", descricao: "Salário JP", valor: 7000, pessoa: "JP" },
    ],
    faturas: [{ mes: "2026-12", cartao: "Itau", valorInformado: 650, status: "Pendente" }],
    metas: [], aportes: [],
  };
}

test("resumoMensal bate com o Resumo e traz variação", () => {
  const r = resumoMensal(dados(), A, "2026-12");
  assert.equal(r.totalRendas, 12000);
  assert.equal(r.totalDespesas, 3650); // fixas 3000 + fatura informada 650
  assert.equal(r.sobra, 8350);
  assert.equal(r.anterior.rendas, 0);
  assert.equal(r.anterior.sobra, -3000); // novembro só tem o aluguel, sem renda
  assert.equal(r.anoAnterior.rendas, 7000);
  assert.equal(r.anoAnterior.despesas, 2900);
  assert.equal(r.variacaoAnoAnterior.rendas, 5000);
  assert.equal(r.maioresDespesas[0].descricao, "Aluguel");
});

test("resumoAnual: totais, médias e melhor/pior mês", () => {
  const r = resumoAnual(dados(), A, 2026);
  assert.equal(r.ativos, 2); // só nov e dez têm lançamentos
  assert.equal(r.totalRendas, 12000);
  assert.equal(r.totalDespesas, 6650);
  assert.equal(r.totalSobra, 5350);
  assert.equal(r.mediaSobra, 2675);
  assert.equal(r.mesesNoAzul, 1);
  assert.equal(r.melhor.mes, "2026-12");
  assert.equal(r.pior.mes, "2026-11");
  assert.equal(r.meses[11].acumulado, 5350);
});

test("compararAnos: dezembro 2026 vs dezembro 2025", () => {
  const c = compararAnos(dados(), A, 2026);
  const dez = c.porMes[11];
  assert.equal(dez.rendas, 12000);
  assert.equal(dez.rendasAnterior, 7000);
  assert.equal(dez.variacaoSobra, 8350 - 4100);
  assert.equal(c.atual.totalSobra, 5350);
});

test("listarLancamentos: despesas negativas, rendas positivas e fatura não detalhada", () => {
  const l = listarLancamentos(dados(), "2026-12", "2026-12");
  assert.equal(l.length, 5); // aluguel, mercado, 2 salários, fatura não detalhada (150)
  const naoDetalhada = l.find((x) => x.descricao === "Fatura não detalhada");
  assert.equal(naoDetalhada.valor, -150);
  assert.equal(naoDetalhada.cartao, "Itau");
  const soma = l.reduce((s, x) => s + Math.round(x.valor * 100), 0);
  assert.equal(soma / 100, 8350); // sobra do mês
});

test("csv: separador ;, decimal , e aspas quando precisa", () => {
  assert.equal(valorCsv(-1234.5), "-1234,50");
  assert.equal(campoCsv("Mercado; Central"), '"Mercado; Central"');
  assert.equal(campoCsv('com "aspas"'), '"com ""aspas"""');
  const csv = csvLancamentos(listarLancamentos(dados(), "2026-12", "2026-12"));
  assert.ok(csv.startsWith("Mês;Tipo;Descrição;Categoria;Tipo de gasto;Quem;Cartão;Valor (R$);Status\r\n"));
  assert.match(csv, /Aluguel;.*-3000,00/);
});

test("csvResumoMensal e csvAnual têm totais", () => {
  const r = resumoMensal(dados(), A, "2026-12");
  const csv = csvResumoMensal(r);
  assert.match(csv, /Sobra \(R\$\);8350,00/);
  assert.match(csv, /Essencial;3000,00/);
  const anual = csvAnual(resumoAnual(dados(), A, 2026));
  assert.match(anual, /2026-12;12000,00;3650,00;8350,00;5350,00/);
  assert.match(anual, /Total;12000,00;6650,00;5350,00/);
});

test("evolucaoMetas acumula os aportes mês a mês", () => {
  const ev = evolucaoMetas(
    [{ id: "r", tipo: "reserva" }],
    [{ mes: "2026-10", valor: 1000 }, { mes: "2026-12", valor: 500 }],
    "2026-12"
  );
  assert.deepEqual(ev.map((x) => [x.mes, x.acumulado]), [["2026-10", 1000], ["2026-11", 1000], ["2026-12", 1500]]);
  assert.deepEqual(evolucaoMetas([], [], "2026-12"), []);
});
