import test from "node:test";
import assert from "node:assert/strict";
import {
  semAcento, mesDaAba, dinheiro, adivinharTipo, normalizarPessoa,
  cartaoDaFatura, lerAba, lerPlanilha
} from "../js/importer.js";

const CARTOES = ["Itau Black", "Cresol JP", "Nubank JP", "Nu Duda", "Itau Click Duda", "Itau MC Duda"];
const CATEGORIAS = ["Essencial", "Estilo de vida", "Mesada casal", "Guardado"];

// Planilha de exemplo — espelha a planilha real do casal:
// orçamento em cima (Categoria | Despesa | Valor | Parcela | Status | extra)
// e cartões embaixo (O que | Cartão | Parcela atual | Parcela total | Valor total | Valor JP | Valor Duda | Estúdio)
function planilhaExemplo() {
  return [
    ["Orçamento", "", "", "", "", ""],
    ["Categoria", "Despesa", "Valor", "Parcela", "Status", ""],
    ["Essencial", "Aluguel", "3500,10", "", "Pago", ""],
    ["", "Mercado", "2000,55", "", "Pendente", ""],
    ["Estilo de vida", "Cartão Cresol", "8206,96", "", "Pendente", ""],
    ["Renda", "Salário JP", 6000, "", "", ""],
    ["Renda", "Salário Duda", "6744,83", "", "", ""],
    ["", "A receber", 500, "Devolução Sara", "viagem", "Recebido"],
    ["", "", 200, "Devolução Joana", "", "Pendente"],
    ["Total de rendas", "", "", "", "", ""],
    ["", "", "", "", "", ""],
    ["O que", "Cartão", "Parcela atual", "Parcela total", "Valor total", "Valor JP", "Valor Duda", "Estúdio"],
    ["Mercado", "Cresol JP", 1, 1, 150, 150, "", "Não"],
    ["Ração", "", 1, 3, 90, "", "", "Sim"],
    ["Passagem", "Nu Duda", 1, 1, 800, "", 800, "Não"],
    ["Total", "", "", "", "", "", "", ""],
  ];
}

test("mesDaAba: nome completo, abreviação e abas ignoradas", () => {
  assert.equal(mesDaAba("Novembro.26"), "2026-11");
  assert.equal(mesDaAba("Nov.26"), "2026-11");
  assert.equal(mesDaAba("Set-25"), "2025-09");
  assert.equal(mesDaAba("Maio.22"), "2022-05");
  assert.equal(mesDaAba("Agosto.23 Original"), null);
  assert.equal(mesDaAba("Empréstimo"), null);
  assert.equal(mesDaAba("Foo.26"), null);
});

test("dinheiro: BR, US, R$, negativo e inválido", () => {
  assert.equal(dinheiro("1.234,56"), 1234.56);
  assert.equal(dinheiro("1,234.56"), 1234.56);
  assert.equal(dinheiro("R$ 12,34"), 12.34);
  assert.equal(dinheiro("(15,00)"), -15);
  assert.equal(dinheiro("-20,5"), -20.5);
  assert.equal(dinheiro(12.3), 12.3);
  assert.equal(dinheiro(""), null);
  assert.equal(dinheiro(null), null);
  assert.equal(dinheiro("abc"), null);
  assert.equal(semAcento("Estúdio"), "estudio");
});

test("adivinharTipo: regras principais e fallback", () => {
  assert.equal(adivinharTipo("Aluguel do apê"), "Casa");
  assert.equal(adivinharTipo("Ração da Faísca"), "Pets");
  assert.equal(adivinharTipo("Gasolina"), "Transporte");
  assert.equal(adivinharTipo("Netflix"), "Assinaturas");
  assert.equal(adivinharTipo("Qualquer coisa sem regra"), "Outros");
});

test("normalizarPessoa: só JP e Duda na saída, nomes antigos só na entrada", () => {
  assert.equal(normalizarPessoa("Igor"), "JP");
  assert.equal(normalizarPessoa("Jp"), "JP");
  assert.equal(normalizarPessoa("João"), "JP");
  assert.equal(normalizarPessoa("Thais"), "Duda");
  assert.equal(normalizarPessoa("Eduarda"), "Duda");
  assert.equal(normalizarPessoa("Duda"), "Duda");
  assert.equal(normalizarPessoa("Casal"), "Casal");
  assert.equal(normalizarPessoa(""), "Casal");
});

test("cartaoDaFatura: nomes antigos mapeiam para os novos", () => {
  assert.equal(cartaoDaFatura("Cartão Nu Igor", [...CARTOES]), "Nubank JP");
  assert.equal(cartaoDaFatura("Cartão Nu Thais", [...CARTOES]), "Nu Duda");
  assert.equal(cartaoDaFatura("Cartão Cresol", [...CARTOES]), "Cresol JP");
  assert.equal(cartaoDaFatura("Cartão Itau Black", [...CARTOES]), "Itau Black");
});

test("lerAba: despesas, fatura informada, salários e a receber", () => {
  const r = lerAba(planilhaExemplo(), "2026-11", { cartoes: [...CARTOES], categorias: CATEGORIAS });
  // despesas: aluguel + mercado (a linha "Cartão Cresol" vira fatura, não despesa)
  assert.equal(r.despesas.length, 2);
  assert.equal(r.despesas[0].descricao, "Aluguel");
  assert.equal(r.despesas[0].valor, 3500.1);
  assert.equal(r.despesas[0].categoria, "Essencial");
  assert.equal(r.despesas[0].status, "Pago");
  assert.equal(r.despesas[1].categoria, "Essencial"); // herda a categoria da linha de cima
  // fatura informada
  assert.equal(r.faturas.length, 1);
  assert.equal(r.faturas[0].cartao, "Cresol JP");
  assert.equal(r.faturas[0].valorInformado, 8206.96);
  // rendas
  const salarios = r.rendas.filter((x) => x.tipo === "salario");
  assert.equal(salarios.length, 2);
  assert.equal(salarios[0].pessoa, "JP");
  assert.equal(salarios[1].pessoa, "Duda");
  assert.equal(salarios[1].valor, 6744.83);
  // a receber: descrição vem da coluna seguinte ao valor
  const receber = r.rendas.filter((x) => x.tipo === "receber");
  assert.equal(receber.length, 2);
  assert.equal(receber[0].descricao, "Devolução Sara");
  assert.equal(receber[0].valor, 500);
  assert.equal(receber[0].recebido, true);
  assert.equal(receber[1].descricao, "Devolução Joana");
  assert.equal(receber[1].recebido, false);
});

test("lerAba: cartões — herança de cartão, parcelas e quem", () => {
  const r = lerAba(planilhaExemplo(), "2026-11", { cartoes: [...CARTOES], categorias: CATEGORIAS });
  assert.equal(r.cartoes.length, 3);
  assert.equal(r.cartoes[0].cartao, "Cresol JP");
  assert.equal(r.cartoes[0].quem, "JP");
  assert.equal(r.cartoes[0].tipo, "Mercado");
  assert.equal(r.cartoes[1].cartao, "Cresol JP"); // coluna Cartão em branco herda a de cima
  assert.equal(r.cartoes[1].parcelaAtual, 1);
  assert.equal(r.cartoes[1].parcelaTotal, 3);
  assert.equal(r.cartoes[1].tipo, "Estúdio"); // coluna Estúdio = Sim
  assert.equal(r.cartoes[2].cartao, "Nu Duda");
  assert.equal(r.cartoes[2].quem, "Duda");
});

test("lerAba: colunas antigas Valor Igor / Valor Thais ainda importam como JP/Duda", () => {
  const linhas = [
    ["O que", "Cartão", "Parcela atual", "Parcela total", "Valor total", "Valor Igor", "Valor Thais", "Estúdio"],
    ["Mercado", "Cresol Igor", 1, 1, 100, 100, "", "Não"],
    ["Cinema", "Nu Thais", 1, 1, 50, "", 50, "Não"],
  ];
  const r = lerAba(linhas, "2026-11", { cartoes: [...CARTOES], categorias: CATEGORIAS });
  assert.equal(r.cartoes[0].cartao, "Cresol JP");
  assert.equal(r.cartoes[0].quem, "JP");
  assert.equal(r.cartoes[1].cartao, "Nu Duda");
  assert.equal(r.cartoes[1].quem, "Duda");
});

test("lerPlanilha: meses válidos, abas ignoradas e mês duplicado", () => {
  const res = lerPlanilha({
    "Novembro.26": planilhaExemplo(),
    "Nov.26": planilhaExemplo(), // mesmo mês de Novembro.26: deve ser ignorada
    "Empréstimo": planilhaExemplo(),
    "Agosto.23 Original": planilhaExemplo(),
    "Dezembro.26": [["Categoria", "Despesa", "Valor", "Parcela", "Status", ""], ["Essencial", "Aluguel", 100, "", "Pago", ""]],
  }, { cartoes: [...CARTOES], categorias: CATEGORIAS });
  assert.deepEqual(res.meses, ["2026-11", "2026-12"]);
  assert.ok(res.ignoradas.includes("Empréstimo"));
  assert.ok(res.ignoradas.includes("Agosto.23 Original"));
  assert.ok(res.ignoradas.includes("Nov.26"));
  assert.equal(res.despesas.filter((d) => d.mes === "2026-12").length, 1);
});

test("lerPlanilha: aba sem lançamentos é ignorada", () => {
  const res = lerPlanilha({ "Janeiro.26": [["nada aqui"]] }, { cartoes: [...CARTOES], categorias: CATEGORIAS });
  assert.deepEqual(res.meses, []);
  assert.ok(res.ignoradas.includes("Janeiro.26"));
});
