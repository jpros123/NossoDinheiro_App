import test from "node:test";
import assert from "node:assert/strict";
import {
  somar, dividirEmParcelas, paraCentavos, somaMes, diffMeses, mesHoje,
  calcularMes, calcularSobras, projetarMeses, mediaEssencial, calcularMetas, continuaNaParcela,
  ajustarParcelasEditadas
} from "../js/calculos.js";

const A = {
  cartoes: ["Itau"], pessoas: ["Jp", "Duda", "Casal"], categoriaFaturas: "Estilo de vida",
  categorias: [
    { nome: "Essencial", ideal: 50 }, { nome: "Estilo de vida", ideal: 25 },
    { nome: "Mesada casal", ideal: 15 }, { nome: "Guardado", ideal: 10 }
  ]
};
const vazio = () => ({ despesas: [], cartoes: [], rendas: [], faturas: [] });
const comTeto = (teto) => ({ ...A, categorias: A.categorias.map((c) => (c.nome === "Essencial" ? { ...c, teto } : c)) });

// ---------------------------------------------------------------- dinheiro
test("soma em centavos não acumula erro de ponto flutuante", () => {
  assert.notEqual(0.1 + 0.2, 0.3); // o problema que queremos evitar
  assert.equal(somar([{ valor: 0.1 }, { valor: 0.2 }]), 0.3);
  assert.equal(somar([]), 0);
  assert.equal(somar([{ valor: "12.5" }, { valor: null }, { valor: undefined }, { valor: 0.07 }]), 12.57); // valores ausentes contam como zero
});

test("dividirEmParcelas fecha o total sem perder centavo", () => {
  assert.deepEqual(dividirEmParcelas(100, 3), [33.34, 33.33, 33.33]);
  for (const [total, n] of [[1000, 7], [99.99, 12], [0.05, 3], [1234.56, 72]]) {
    const p = dividirEmParcelas(total, n);
    assert.equal(p.length, n);
    assert.equal(somar(p, (x) => x), total);
    assert.ok(Math.max(...p.map(paraCentavos)) - Math.min(...p.map(paraCentavos)) <= 1);
  }
  assert.deepEqual(dividirEmParcelas(50, 0), [50]);
});

test("meses", () => {
  assert.equal(somaMes("2026-12", 1), "2027-01");
  assert.equal(somaMes("2026-01", -1), "2025-12");
  assert.equal(diffMeses("2026-11", "2027-02"), 3);
  assert.equal(mesHoje(new Date(2026, 11, 10)), "2026-12");
  assert.equal(continuaNaParcela("58/60", 2), true);
  assert.equal(continuaNaParcela("58/60", 3), false);
  assert.equal(continuaNaParcela("", 99), true);
});

// ---------------------------------------------------------------- mês
function setembro25() {
  const d = vazio();
  d.rendas = [
    { mes: "2025-09", tipo: "salario", descricao: "Salário A", valor: 6000 },
    { mes: "2025-09", tipo: "salario", descricao: "Salário B", valor: 6744.83 }
  ];
  d.despesas = [
    { mes: "2025-09", descricao: "Aluguel", valor: 3500.1, categoria: "Essencial", tipo: "Casa" },
    { mes: "2025-09", descricao: "Mercado", valor: 2000.55, categoria: "Essencial", tipo: "Mercado" },
    { mes: "2025-09", descricao: "Lazer", valor: 1000, categoria: "Estilo de vida", tipo: "Viagem e lazer", recorrente: false }
  ];
  d.cartoes = [{ mes: "2025-09", cartao: "Itau", descricao: "Compras", valor: 100, tipo: "Outros", quem: "Casal" }];
  d.faturas = [{ mes: "2025-09", cartao: "Itau", valorInformado: 8206.96, status: "Pendente" }];
  return d;
}

test("setembro/2025 da planilha: rendas, despesas e sobra exatas", () => {
  const c = calcularMes(setembro25(), A, "2025-09");
  assert.equal(c.totalRendas, 12744.83);
  assert.equal(c.totalDespesas, 14707.61);
  assert.equal(c.sobra, -1962.78);
  assert.equal(c.faturas[0].total, 8206.96); // fatura informada vale mais que a soma dos itens
  assert.equal(c.porTipo["Fatura não detalhada"], 8106.96);
  const estilo = c.porCategoria.find((p) => p.nome === "Estilo de vida");
  assert.equal(estilo.real, 9206.96); // fixa avulsa + fatura
});

test("porPessoa inclui a parte não detalhada da fatura e fecha com o total", () => {
  const c = calcularMes(setembro25(), A, "2025-09");
  // itens: 100 de "Casal"; fatura informada 8206,96 - soma 100 = 8106,96 não detalhada
  assert.equal(c.porPessoa["Casal"], 100);
  assert.equal(c.porPessoa["Fatura não detalhada"], 8106.96);
  const somaPessoas = Object.values(c.porPessoa).reduce((s, v) => s + v, 0);
  assert.equal(Math.round(somaPessoas * 100) / 100, c.totalCartoes);
});

test("ajustarParcelasEditadas preserva o rateio em centavos", () => {
  // 100,00 em 3x = 33,34 + 33,33 + 33,33; editar a 1ª para 40,00
  assert.deepEqual(ajustarParcelasEditadas(40, 33.34, [33.34, 33.33, 33.33]), [40, 39.99, 39.99]);
  // parcelas iguais não mudam de forma diferente
  assert.deepEqual(ajustarParcelasEditadas(500, 500, [500, 500]), [500, 500]);
  // editar a 2ª parcela: só ela e as seguintes mudam, com o mesmo deslocamento
  assert.deepEqual(ajustarParcelasEditadas(60, 50, [50, 50, 50]), [60, 60, 60]);
});

test("tetos por categoria: ok, atenção e estouro", () => {
  const d = setembro25(); // Essencial = 5500,65
  assert.equal(calcularMes(d, A, "2025-09").porCategoria[0].alerta, null); // sem teto
  assert.equal(calcularMes(d, comTeto(10000), "2025-09").porCategoria[0].alerta, "ok");
  const atencao = calcularMes(d, comTeto(6600), "2025-09");
  assert.equal(atencao.porCategoria[0].alerta, "atencao");
  assert.equal(atencao.alertasTeto.length, 1);
  assert.equal(calcularMes(d, comTeto(5500.65), "2025-09").porCategoria[0].alerta, "atencao"); // exatamente no teto ainda não estourou
  assert.equal(calcularMes(d, comTeto(5500.64), "2025-09").porCategoria[0].alerta, "estouro");
});

// ---------------------------------------------------------------- sobras
function seisMeses() {
  const d = vazio();
  const dados = { "2026-08": [10000, 7000], "2026-09": [10000, 11500], "2026-10": [9000, 6500], "2026-11": [12000, 6000], "2026-12": [11000, 5500] };
  for (const [mes, [renda, desp]] of Object.entries(dados)) {
    d.rendas.push({ mes, tipo: "salario", valor: renda });
    d.despesas.push({ mes, valor: desp, categoria: "Essencial" });
  }
  d.cartoes.push({ mes: "2027-01", cartao: "Itau", valor: 300, parcelaTotal: 3 }); // mês futuro só com parcela
  return d;
}

test("sobras acumuladas ignoram meses futuros", () => {
  const s = calcularSobras(seisMeses(), A, "2026-12");
  assert.deepEqual(s.reais.map((x) => x.acumulado), [3000, 1500, 4000, 10000, 15500]);
  assert.equal(s.total, 15500);
  assert.equal(s.futuros.length, 1);
  assert.equal(s.futuros[0].previsto, true);
  assert.equal(s.ativos.length, 5);
});

test("filtro por ano recomeça o acumulado", () => {
  const d = seisMeses();
  d.rendas.push({ mes: "2025-12", tipo: "salario", valor: 1000 });
  const s = calcularSobras(d, A, "2026-12", "2026");
  assert.equal(s.total, 15500);
  assert.equal(calcularSobras(d, A, "2026-12", "todos").total, 16500);
  assert.equal(calcularSobras(d, A, "2026-12", "1999").ano, "todos"); // ano inexistente cai em "todos"
});

// ---------------------------------------------------------------- projeção
function paraProjetar() {
  const d = vazio();
  d.rendas.push({ mes: "2026-12", tipo: "salario", valor: 10000 });
  d.despesas.push(
    { mes: "2026-12", descricao: "Aluguel", valor: 3000, recorrente: true, categoria: "Essencial" },
    { mes: "2026-12", descricao: "Financiamento", valor: 1000, recorrente: true, parcelas: "58/60", categoria: "Essencial" },
    { mes: "2026-12", descricao: "Conserto", valor: 999, recorrente: false, categoria: "Essencial" }
  );
  d.cartoes.push(
    { mes: "2026-12", cartao: "Itau", valor: 800, parcelaTotal: 1 },
    { mes: "2026-11", cartao: "Itau", valor: 600, parcelaTotal: 1 },
    { mes: "2027-01", cartao: "Itau", valor: 500, parcelaTotal: 10, parcelaAtual: 4 },
    { mes: "2027-02", cartao: "Itau", valor: 500, parcelaTotal: 10, parcelaAtual: 5 }
  );
  return d;
}

test("projeção: fixas continuam, parcela '58/60' acaba e avulsa não se repete", () => {
  const p = projetarMeses(paraProjetar(), A, "2026-12", 4);
  assert.equal(p.ref, "2026-12");
  const [jan, fev, mar] = p.meses;
  assert.deepEqual([jan.mes, fev.mes, mar.mes], ["2027-01", "2027-02", "2027-03"]);
  assert.equal(jan.fixas, 4000); // aluguel + financiamento (59/60); avulsa fora
  assert.equal(fev.fixas, 4000); // 60/60 ainda conta
  assert.equal(mar.fixas, 3000); // financiamento terminou
  assert.equal(jan.rendas, 10000);
  assert.equal(jan.avista, 700); // média de dez(800) e nov(600); out sem fatura não entra
  assert.equal(jan.parcelas, 500);
  assert.equal(jan.sobra, 10000 - 4000 - 500 - 700);
  assert.equal(mar.sobra, 10000 - 3000 - 0 - 700);
  assert.equal(jan.pctComprometido, 0.45);
  assert.equal(jan.estimado, true);
});

test("projeção: resumo de parcelas e alívio", () => {
  const p = projetarMeses(paraProjetar(), A, "2026-12", 4);
  assert.equal(p.parcelasTotal, 1000);
  assert.equal(p.ultimoMesParcelas, "2027-02");
  assert.deepEqual(p.maiorQueda, { mes: "2027-03", de: 500, para: 0, valor: 500 });
  assert.equal(p.sobraMedia, deMedia(p.meses));
});
function deMedia(meses) { return Math.round(meses.reduce((s, m) => s + m.sobra * 100, 0) / meses.length) / 100; }

test("projeção usa lançamentos reais do mês quando existem e sinaliza comprometimento alto", () => {
  const d = paraProjetar();
  d.rendas.push({ mes: "2027-01", tipo: "salario", valor: 5000 });
  d.despesas.push({ mes: "2027-01", descricao: "Aluguel", valor: 4000, recorrente: true });
  const jan = projetarMeses(d, A, "2026-12", 1).meses[0];
  assert.equal(jan.fixas, 4000);
  assert.equal(jan.rendas, 5000);
  assert.equal(jan.estimado, false);
  assert.equal(jan.alto, true); // (4000 + 500) / 5000 = 90%
});

test("projeção sem dados", () => {
  assert.equal(projetarMeses(vazio(), A, "2026-12").vazio, true);
});

// ---------------------------------------------------------------- robustez: média à vista, projeção e ritmo
test("média à vista ignora meses sem movimento à vista (só parcelas ou sem fatura)", () => {
  const d = vazio();
  d.rendas.push({ mes: "2026-12", tipo: "salario", valor: 10000 });
  d.despesas.push({ mes: "2026-12", descricao: "Aluguel", valor: 3000, recorrente: true, categoria: "Essencial" });
  d.cartoes.push(
    { mes: "2026-12", cartao: "Itau", valor: 800, parcelaTotal: 1 },          // à vista 800
    { mes: "2026-11", cartao: "Itau", valor: 600, parcelaTotal: 3 },          // só parcela: à vista 0, não entra
    { mes: "2026-10", cartao: "Itau", valor: 400, parcelaTotal: 1 }           // à vista 400
  );
  const jan = projetarMeses(d, A, "2026-12", 1).meses[0];
  assert.equal(jan.avista, 600); // (800 + 400) / 2 — o mês só de parcelas não puxa a média para baixo
  assert.equal(jan.sobra, 10000 - 3000 - 0 - 600);
});

test("projeção: gasto à vista já lançado vale o real; sem ele, vale a média (nunca o maior dos dois)", () => {
  const d = paraProjetar(); // média à vista 700 (dez 800, nov 600)
  d.cartoes.push({ mes: "2027-01", cartao: "Itau", valor: 300, parcelaTotal: 1 }); // à vista real de janeiro: 300
  const jan = projetarMeses(d, A, "2026-12", 1).meses[0];
  assert.equal(jan.avista, 300); // antes era max(700, 300) = 700, inflando a despesa e achatando a sobra
  assert.equal(jan.sobra, 10000 - 4000 - 500 - 300);
  // fevereiro não tem nada lançado: volta a média
  const fev = projetarMeses(d, A, "2026-12", 2).meses[1];
  assert.equal(fev.avista, 700);
});

test("ritmo da meta divide só pelos meses em que houve aporte", () => {
  const base = { valor: 0 };
  const [umMes, doisMeses] = calcularMetas([
    { id: "a", tipo: "meta", alvo: 6000 },
    { id: "b", tipo: "meta", alvo: 6000 }
  ], [
    { metaId: "a", mes: "2026-12", valor: 300 },                              // só 1 mês com aporte
    { metaId: "b", mes: "2026-12", valor: 200 }, { metaId: "b", mes: "2026-11", valor: 200 } // 2 meses
  ], base, "2026-12").itens;
  assert.equal(umMes.ritmo, 300); // antes: 300 / 3 = 100
  assert.equal(umMes.mesesRitmo, 1);
  assert.equal(umMes.previsao, somaMes("2026-12", 19)); // faltam 5700 a 300/mês
  assert.equal(doisMeses.ritmo, 200);
  assert.equal(doisMeses.mesesRitmo, 2);
  assert.equal(doisMeses.previsao, somaMes("2026-12", 28)); // faltam 5600 a 200/mês
});

// ---------------------------------------------------------------- metas
test("reserva de emergência: alvo, cobertura, ritmo e previsão", () => {
  const d = seisMeses(); // essencial dos 3 meses antes de dez: 6500, 6000, 11500 -> média 8000
  const base = mediaEssencial(d, A, "2026-12");
  assert.equal(base.valor, 8000);
  assert.equal(base.base, "essencial");
  const metas = [{ id: "r", tipo: "reserva", nome: "Reserva", meses: 6 }];
  const aportes = [
    { metaId: "r", mes: "2026-12", valor: 1000, origem: "sobra" },
    { metaId: "r", mes: "2026-11", valor: 1000, origem: "sobra" },
    { metaId: "r", mes: "2026-10", valor: 1000, origem: "sobra" },
    { metaId: "r", mes: "2026-09", valor: 3000, origem: "orcamento" }
  ];
  const r = calcularMetas(metas, aportes, base, "2026-12");
  const m = r.itens[0];
  assert.equal(m.alvo, 48000);
  assert.equal(m.guardado, 6000);
  assert.equal(m.cobertura, 0.75);
  assert.equal(m.ritmo, 1000);
  assert.equal(m.faltante, 42000);
  assert.equal(m.previsao, somaMes("2026-12", 42));
  assert.equal(r.totalGuardado, 6000);
  assert.equal(r.aportesDaSobra, 3000); // o aporte do orçamento (Guardado) não sai da sobra
});

test("meta com prazo: necessário por mês e status", () => {
  const base = { valor: 0 };
  const hoje = "2026-12";
  const [ok, atenc, atras, feita] = calcularMetas([
    { id: "a", tipo: "meta", alvo: 6000, prazo: "2027-06" },
    { id: "b", tipo: "meta", alvo: 6000, prazo: "2027-06" },
    { id: "c", tipo: "meta", alvo: 1000, prazo: "2026-10" },
    { id: "d", tipo: "meta", alvo: 500 }
  ], [
    { metaId: "a", mes: "2026-12", valor: 1000 }, { metaId: "a", mes: "2026-11", valor: 1000 }, { metaId: "a", mes: "2026-10", valor: 1000 },
    { metaId: "d", mes: "2026-12", valor: 500 }
  ], base, hoje).itens;
  assert.equal(ok.faltante, 3000);
  assert.equal(ok.necessarioMes, 500); // 3000 em 6 meses
  assert.equal(ok.status, "ok");       // ritmo 1000/mês cumpre antes do prazo
  assert.equal(atenc.status, "atencao"); // prazo definido e nenhum aporte
  assert.equal(atras.status, "atrasada");
  assert.equal(feita.status, "concluida");
  assert.equal(feita.pct, 1);
});

// ---------------------------------------------------------------- cartões: vencimento, limite, agenda
import { hojeISO, dataNoMes, diasEntre, melhorDiaCompra, calcularVencimentos, calcularLimites, gerarIcs } from "../js/calculos.js";

const AC = (cfg) => ({ ...A, cartoes: ["Itau", "Nubank"], configCartoes: cfg });

test("datas: dia que não existe no mês vira o último dia", () => {
  assert.equal(dataNoMes("2027-02", 30), "2027-02-28");
  assert.equal(dataNoMes("2028-02", 30), "2028-02-29"); // bissexto
  assert.equal(dataNoMes("2026-12", 12), "2026-12-12");
  assert.equal(hojeISO(new Date(2026, 11, 5)), "2026-12-05");
  assert.equal(diasEntre("2026-12-30", "2027-01-02"), 3);
  assert.equal(diasEntre("2026-12-10", "2026-12-08"), -2);
  assert.equal(melhorDiaCompra(5), 6);
  assert.equal(melhorDiaCompra(28), 1);
});

function faturasDezembro(statusItau = "Pendente") {
  const d = vazio();
  d.cartoes = [
    { mes: "2026-12", cartao: "Itau", valor: 1500 },
    { mes: "2026-12", cartao: "Nubank", valor: 800 }
  ];
  d.faturas = [{ mes: "2026-12", cartao: "Itau", status: statusItau, valorInformado: null }];
  return d;
}

test("vencimentos: situação de cada fatura", () => {
  const cfg = { Itau: { vencimento: 10 }, Nubank: { vencimento: 12 } };
  const hoje = (dia) => `2026-12-${String(dia).padStart(2, "0")}`;
  const sit = (dia, status) => calcularVencimentos(faturasDezembro(status), AC(cfg), "2026-12", hoje(dia)).itens.map((i) => i.situacao);
  assert.deepEqual(sit(10, "Pendente"), ["hoje", "em-breve"]);          // Itau vence hoje; Nubank em 2 dias
  assert.deepEqual(sit(1, "Pendente"), ["futura", "futura"]);
  assert.deepEqual(sit(11, "Pendente"), ["atrasada", "em-breve"]);      // Itau venceu ontem
  assert.deepEqual(sit(11, "Pago"), ["paga", "em-breve"]);              // paga nunca fica atrasada
  const v = calcularVencimentos(faturasDezembro(), AC(cfg), "2026-12", hoje(11));
  assert.equal(v.urgentes.length, 2);
  assert.equal(v.itens[0].dias, -1);
  assert.equal(v.itens[0].vencimento, "2026-12-10");
});

test("vencimentos: sem data configurada e meses antigos", () => {
  const sem = calcularVencimentos(faturasDezembro(), AC({}), "2026-12", "2026-12-10");
  assert.deepEqual(sem.itens.map((i) => i.situacao), ["sem-data", "sem-data"]);
  assert.equal(sem.urgentes.length, 0);
  // fatura de meses bem antigos (planilha importada) não é chamada de "atrasada"
  const d = vazio();
  d.cartoes = [{ mes: "2025-03", cartao: "Itau", valor: 100 }];
  const antigo = calcularVencimentos(d, AC({ Itau: { vencimento: 10 } }), "2025-03", "2026-12-10");
  assert.equal(antigo.itens[0].situacao, "vencida");
  assert.equal(antigo.urgentes.length, 0);
});

test("limite: faturas em aberto + parcelas futuras; paga não conta", () => {
  const d = faturasDezembro();
  d.cartoes.push({ mes: "2027-01", cartao: "Itau", valor: 300, parcelaTotal: 3 }, { mes: "2027-02", cartao: "Itau", valor: 300, parcelaTotal: 3 });
  d.cartoes.push({ mes: "2026-11", cartao: "Itau", valor: 9999 }); // mês anterior não entra
  const cfg = { Itau: { limite: 3000, fechamento: 5 }, Nubank: {} };
  const [it] = calcularLimites(d, AC(cfg), "2026-12-10");
  assert.equal(it.comprometido, 2100);
  assert.equal(it.disponivel, 900);
  assert.equal(it.pct, 0.7);
  assert.equal(it.nivel, "ok");
  assert.equal(it.melhorDia, 6);
  assert.equal(calcularLimites(d, AC({ Itau: { limite: 2625 } }), "2026-12-10")[0].nivel, "atencao"); // 80%
  assert.equal(calcularLimites(d, AC({ Itau: { limite: 2000 } }), "2026-12-10")[0].nivel, "estouro");
  d.faturas[0].status = "Pago"; // dezembro pago: sobram só as parcelas futuras
  assert.equal(calcularLimites(d, AC({ Itau: { limite: 3000 } }), "2026-12-10")[0].comprometido, 600);
  assert.equal(calcularLimites(d, AC({}), "2026-12-10").length, 0); // sem limite informado, nada a mostrar
});

test("agenda .ics: um evento mensal por cartão com dois alertas", () => {
  assert.equal(gerarIcs(AC({}), "2026-12-10"), null);
  const ics = gerarIcs(AC({ Itau: { vencimento: 12 }, Nubank: { vencimento: 5 } }), "2026-12-10");
  assert.ok(ics.startsWith("BEGIN:VCALENDAR\r\n") && ics.endsWith("END:VCALENDAR\r\n"));
  assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, 2);
  assert.equal((ics.match(/BEGIN:VALARM/g) || []).length, 4);
  assert.match(ics, /DTSTART;VALUE=DATE:20261212/);   // Itau: ainda neste mês
  assert.match(ics, /DTSTART;VALUE=DATE:20270105/);   // Nubank: dia 5 já passou, começa em janeiro
  assert.match(ics, /RRULE:FREQ=MONTHLY;BYMONTHDAY=12/);
  assert.match(ics, /SUMMARY:Vence fatura Itau/);
  const fim = gerarIcs(AC({ Itau: { vencimento: 30 } }), "2026-12-10");
  assert.match(fim, /BYMONTHDAY=-1/);                 // dia 29-31: último dia de cada mês
  assert.match(fim, /DTSTART;VALUE=DATE:20261231/);
  assert.match(gerarIcs({ ...AC({ "A,B;C": { vencimento: 3 } }), cartoes: ["A,B;C"] }, "2026-12-10"), /SUMMARY:Vence fatura A\\,B\\;C/); // vírgula e ; escapados
});
