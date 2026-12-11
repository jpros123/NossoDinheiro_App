// Cálculos do app, sem nada de tela (DOM) nem de banco de dados.
// Tudo aqui recebe os dados por parâmetro, então pode ser testado no Node: `npm test`.
//
// Dinheiro: os valores continuam guardados em reais (R$ 12,34), mas toda soma é feita em
// CENTAVOS inteiros. Assim 0,10 + 0,20 dá exatamente 0,30 e os totais nunca "andam" um centavo.
import { semAcento } from "./importer.js";

// Regras de bolso (ajuste aqui se quiser mais ou menos rigor)
export const LIMITE_ATENCAO_TETO = 0.8;     // avisa quando uma categoria usa 80% do teto
export const LIMITE_COMPROMETIMENTO = 0.7;  // fixas + parcelas acima de 70% da renda = "alto"

// ---------------------------------------------------------------------
// Dinheiro
// ---------------------------------------------------------------------
export const paraCentavos = (v) => Math.round((Number(v) || 0) * 100);
export const deCentavos = (c) => c / 100;
export const adicionar = (a, b) => deCentavos(paraCentavos(a) + paraCentavos(b));
export const subtrair = (a, b) => deCentavos(paraCentavos(a) - paraCentavos(b));

export function somar(lista, f = (x) => x.valor) {
  return deCentavos(lista.reduce((s, x) => s + paraCentavos(f(x)), 0));
}

// Divide um total em n parcelas sem perder centavo: 100,00 em 3 -> 33,34 + 33,33 + 33,33
export function dividirEmParcelas(total, n) {
  n = Math.max(1, Math.floor(Number(n)) || 1);
  const c = paraCentavos(total);
  const base = Math.floor(c / n);
  const resto = c - base * n;
  return Array.from({ length: n }, (_, i) => deCentavos(base + (i < resto ? 1 : 0)));
}

// Ao editar uma parcela de um grupo, preserva a diferença em centavos
// entre as parcelas (ex.: 33,34 + 33,33 + 33,33): cada parcela futura
// recebe o novo valor + (valor original dela - valor original da editada).
// Sem isso, editar a primeira parcela aplicava 33,34 a todas e o total mudava.
export function ajustarParcelasEditadas(novoValor, valorOriginalEditada, valoresOriginais) {
  return valoresOriginais.map((v) => adicionar(novoValor, subtrair(v, valorOriginalEditada)));
}

// ---------------------------------------------------------------------
// Meses ("2026-12")
// ---------------------------------------------------------------------
export function mesHoje(data = new Date()) {
  return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, "0")}`;
}
export function somaMes(mes, n) {
  const [a, m] = mes.split("-").map(Number);
  const d = new Date(a, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}
export function diffMeses(de, ate) {
  const [a1, m1] = de.split("-").map(Number);
  const [a2, m2] = ate.split("-").map(Number);
  return (a2 - a1) * 12 + (m2 - m1);
}

export const slug = (s) => semAcento(s).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "x";
export const faturaId = (mes, cartao) => `${mes}__${slug(cartao)}`;

const nParcelas = (item) => Number(item.parcelaTotal) || 1;

// ---------------------------------------------------------------------
// Mês: rendas, despesas, sobra, categorias e tetos
// ---------------------------------------------------------------------
// dados = { despesas, cartoes, rendas, faturas }   A = ajustes já normalizados (aj())
export function calcularMes(dados, A, m) {
  const fixas = dados.despesas.filter((d) => d.mes === m);
  const itens = dados.cartoes.filter((c) => c.mes === m);
  const rendas = dados.rendas.filter((r) => r.mes === m);
  const fatMes = dados.faturas.filter((f) => f.mes === m);

  const nomes = [...A.cartoes];
  for (const x of [...itens, ...fatMes]) if (!nomes.includes(x.cartao)) nomes.push(x.cartao);
  const faturas = nomes.map((nome) => {
    const its = itens.filter((i) => i.cartao === nome).sort((a, b) => (b.valor || 0) - (a.valor || 0));
    const somaItens = somar(its);
    const f = fatMes.find((x) => x.cartao === nome);
    const informado = f && f.valorInformado != null && f.valorInformado !== "" ? Number(f.valorInformado) : null;
    return { nome, itens: its, somaItens, informado, total: informado ?? somaItens, status: f?.status || "Pendente", id: faturaId(m, nome) };
  }).filter((f) => f.itens.length || f.informado != null);

  const totalFixas = somar(fixas);
  const totalCartoes = somar(faturas, (f) => f.total);
  const totalDespesas = adicionar(totalFixas, totalCartoes);
  const salarios = rendas.filter((r) => r.tipo !== "receber");
  const receber = rendas.filter((r) => r.tipo === "receber");
  const totalRendas = somar(rendas);
  const receberPendente = somar(receber.filter((r) => !r.recebido));

  const porCategoria = A.categorias.map((c) => {
    const real = adicionar(somar(fixas.filter((d) => d.categoria === c.nome)), c.nome === A.categoriaFaturas ? totalCartoes : 0);
    const teto = Number(c.teto) > 0 ? Number(c.teto) : 0;
    const usoTeto = teto > 0 ? real / teto : null;
    const alerta = teto > 0 ? (paraCentavos(real) > paraCentavos(teto) ? "estouro" : usoTeto >= LIMITE_ATENCAO_TETO ? "atencao" : "ok") : null;
    return { nome: c.nome, real, pct: c.ideal, ideal: (totalRendas * (Number(c.ideal) || 0)) / 100, teto, usoTeto, alerta };
  });
  const semCat = somar(fixas.filter((d) => !A.categorias.some((c) => c.nome === d.categoria)));
  if (semCat) porCategoria.push({ nome: "Sem categoria", real: semCat, pct: 0, ideal: 0, teto: 0, usoTeto: null, alerta: null });

  const acumular = (mapa, chave, valor) => { mapa[chave] = (mapa[chave] || 0) + paraCentavos(valor); };
  const emReais = (mapa) => Object.fromEntries(Object.entries(mapa).map(([k, v]) => [k, deCentavos(v)]));
  const tipos = {};
  fixas.forEach((d) => acumular(tipos, d.tipo || "Outros", d.valor));
  itens.forEach((i) => acumular(tipos, i.tipo || "Outros", i.valor));
  faturas.forEach((f) => { if (f.informado != null && f.informado - f.somaItens > 0.009) acumular(tipos, "Fatura não detalhada", f.informado - f.somaItens); });
  const pessoas = {};
  itens.forEach((i) => acumular(pessoas, i.quem || "Casal", i.valor));
  // A parte da fatura que não foi detalhada não tem "quem": vai para
  // "Fatura não detalhada", para a soma por pessoa fechar com o total do cartão.
  faturas.forEach((f) => { if (f.informado != null && f.informado - f.somaItens > 0.009) acumular(pessoas, "Fatura não detalhada", f.informado - f.somaItens); });

  return {
    fixas, itens, faturas, salarios, receber,
    totalFixas, totalCartoes, totalDespesas, totalRendas, receberPendente,
    sobra: subtrair(totalRendas, totalDespesas),
    porCategoria, porTipo: emReais(tipos), porPessoa: emReais(pessoas),
    alertasTeto: porCategoria.filter((p) => p.alerta === "atencao" || p.alerta === "estouro")
  };
}

// ---------------------------------------------------------------------
// Sobras mês a mês (histórico acumulado)
// ---------------------------------------------------------------------
// Todos os meses entre o primeiro e o último que têm algum lançamento (sem buracos)
export function mesesComDados(dados) {
  const set = new Set([...dados.despesas, ...dados.cartoes, ...dados.rendas, ...dados.faturas].map((x) => x.mes).filter(Boolean));
  const ord = [...set].sort();
  if (!ord.length) return [];
  const meses = [];
  for (let m = ord[0]; m <= ord[ord.length - 1]; m = somaMes(m, 1)) meses.push(m);
  return meses;
}

// Sobra do mês = rendas − despesas. Meses futuros são "previstos": ficam na lista,
// mas não entram na soma. `ano` = "todos" ou "2026".
export function calcularSobras(dados, A, hoje, ano = "todos") {
  const todos = mesesComDados(dados).map((mes) => {
    const k = calcularMes(dados, A, mes);
    return { mes, rendas: k.totalRendas, despesas: k.totalDespesas, sobra: k.sobra, vazio: !k.totalRendas && !k.totalDespesas, previsto: mes > hoje, atual: mes === hoje, acumulado: 0 };
  });
  const anos = [...new Set(todos.filter((x) => !x.previsto).map((x) => x.mes.slice(0, 4)))];
  const anoValido = ano !== "todos" && anos.includes(ano) ? ano : "todos";
  const noPeriodo = todos.filter((x) => anoValido === "todos" || x.mes.startsWith(anoValido));
  const reais = noPeriodo.filter((x) => !x.previsto);
  const futuros = noPeriodo.filter((x) => x.previsto);
  let acum = 0;
  reais.forEach((x) => { acum = adicionar(acum, x.sobra); x.acumulado = acum; });
  const ativos = reais.filter((x) => !x.vazio);
  return { anos, ano: anoValido, noPeriodo, reais, futuros, ativos, total: acum };
}

// ---------------------------------------------------------------------
// Projeção dos próximos meses e comprometimento futuro
// ---------------------------------------------------------------------
// Último mês (até o atual) que tem fixas ou salários: serve de base para estimar os próximos
export function mesReferencia(dados, hoje) {
  for (let k = 0; k <= 12; k++) {
    const m = somaMes(hoje, -k);
    if (dados.despesas.some((d) => d.mes === m && d.recorrente !== false) || dados.rendas.some((r) => r.mes === m && r.tipo !== "receber")) return m;
  }
  return null;
}

// "10/60" no mês de referência -> ainda existe `dist` meses depois?
export function continuaNaParcela(parcelas, dist) {
  const m = String(parcelas || "").match(/^(\d+)\s*\/\s*(\d+)$/);
  return !m || Number(m[1]) + dist <= Number(m[2]);
}

// Parte do cartão que é parcelamento (parcelaTotal > 1) e parte "à vista" (o resto da fatura)
function cartaoDoMes(c) {
  const parcelas = somar(c.itens.filter((i) => nParcelas(i) > 1));
  return { parcelas, avista: Math.max(0, subtrair(c.totalCartoes, parcelas)) };
}

// Média dos gastos à vista do cartão nos últimos 3 meses, contando SÓ os meses
// com movimento à vista (avista > 0). Um mês sem fatura, ou com fatura só de
// parcelas (avista zero), não entra na média: incluir o zero puxaria a média
// para baixo e subestimaria o gasto futuro.
function mediaAvista(dados, A, ref) {
  const vals = [];
  for (let k = 0; k < 3; k++) {
    const c = calcularMes(dados, A, somaMes(ref, -k));
    const avista = paraCentavos(cartaoDoMes(c).avista);
    if (avista > 0) vals.push(avista);
  }
  return vals.length ? deCentavos(Math.round(vals.reduce((s, v) => s + v, 0) / vals.length)) : 0;
}

// Estima os `n` meses depois do atual:
//  - fixas e salários: iguais ao mês de referência (parcelas "10/60" vão acabando);
//  - cartão: parcelas já lançadas + média dos gastos à vista dos últimos 3 meses.
// Quando o mês já tem lançamentos reais de fixas/salários, usa os reais.
export function projetarMeses(dados, A, hoje, n = 6) {
  const ref = mesReferencia(dados, hoje);
  if (!ref) return { vazio: true, meses: [] };
  const fixasRef = dados.despesas.filter((d) => d.mes === ref && d.recorrente !== false);
  const salariosRef = dados.rendas.filter((r) => r.mes === ref && r.tipo !== "receber");
  const mediaVista = mediaAvista(dados, A, ref);

  const meses = [];
  for (let k = 1; k <= n; k++) {
    const mes = somaMes(hoje, k);
    const c = calcularMes(dados, A, mes);
    const dist = diffMeses(ref, mes);
    const temFixas = c.fixas.length > 0;
    const temSalarios = c.salarios.length > 0;
    const fixas = temFixas ? c.totalFixas : somar(fixasRef.filter((d) => continuaNaParcela(d.parcelas, dist)));
    const rendas = temSalarios ? somar(c.salarios) : somar(salariosRef);
    const cartao = cartaoDoMes(c);
    // Gasto à vista do mês projetado — regra escolhida (sem max()):
    //  - se o mês já tem gasto à vista lançado (compra avulsa ou fatura
    //    informada), vale o valor real, mesmo que seja menor que a média;
    //  - se o mês só tem parcelas (ou nada lançado), o à vista ainda não
    //    aconteceu e vale a média dos meses com movimento.
    // Usar max(media, real) distorcia a sobra nos dois sentidos: com real
    // baixo, inflava a despesa (sobra subestimada); com real zero num mês
    // só de parcelas, a média era o único valor sensato — e continua sendo.
    const temAvistaReal = c.itens.some((i) => nParcelas(i) <= 1) || c.faturas.some((f) => f.informado != null);
    const avista = temAvistaReal ? cartao.avista : mediaVista;
    const comprometido = adicionar(fixas, cartao.parcelas);
    const despesas = adicionar(comprometido, avista);
    const pct = rendas > 0 ? comprometido / rendas : null;
    meses.push({ mes, rendas, fixas, parcelas: cartao.parcelas, avista, comprometido, despesas, sobra: subtrair(rendas, despesas), pctComprometido: pct, alto: pct !== null && pct >= LIMITE_COMPROMETIMENTO, estimado: !temFixas || !temSalarios });
  }

  // Maior "alívio": mês em que o total de parcelas mais cai em relação ao anterior
  const serie = [cartaoDoMes(calcularMes(dados, A, hoje)).parcelas, ...meses.map((m) => m.parcelas)];
  let maiorQueda = null;
  for (let i = 1; i < serie.length; i++) {
    const queda = subtrair(serie[i - 1], serie[i]);
    if (queda > 0 && (!maiorQueda || queda > maiorQueda.valor)) maiorQueda = { mes: meses[i - 1].mes, de: serie[i - 1], para: serie[i], valor: queda };
  }
  const futuras = dados.cartoes.filter((i) => i.mes > hoje && nParcelas(i) > 1).map((i) => i.mes).sort();

  return {
    vazio: false, ref, meses, maiorQueda,
    ultimoMesParcelas: futuras.length ? futuras[futuras.length - 1] : null,
    parcelasTotal: somar(meses, (m) => m.parcelas),
    sobraMedia: deCentavos(Math.round(meses.reduce((s, m) => s + paraCentavos(m.sobra), 0) / (meses.length || 1)))
  };
}

// ---------------------------------------------------------------------
// Metas e reserva de emergência
// ---------------------------------------------------------------------
// Média das despesas essenciais dos 3 meses anteriores (se não houver categoria "Essencial",
// usa o total de despesas). É a base para saber quantos meses a reserva cobre.
export function mediaEssencial(dados, A, hoje) {
  const cat = A.categorias.find((c) => semAcento(c.nome) === "essencial");
  const valorDe = (mes) => {
    const c = calcularMes(dados, A, mes);
    if (!c.totalRendas && !c.totalDespesas) return null;
    return cat ? c.porCategoria.find((p) => p.nome === cat.nome)?.real || 0 : c.totalDespesas;
  };
  let vals = [1, 2, 3].map((k) => valorDe(somaMes(hoje, -k))).filter((v) => v !== null);
  if (!vals.length) vals = [valorDe(hoje)].filter((v) => v !== null);
  const media = vals.length ? deCentavos(Math.round(vals.reduce((s, v) => s + paraCentavos(v), 0) / vals.length)) : 0;
  return { valor: media, base: cat ? "essencial" : "total", meses: vals.length };
}

// metas: { id, nome, tipo: "reserva"|"meta", meses?, alvo?, prazo? }
// aportes: { id, metaId, mes, valor, origem?: "sobra"|"orcamento" }
export function calcularMetas(metas, aportes, base, hoje) {
  const ref = base.valor;
  const itens = metas.map((m) => {
    const meus = aportes.filter((a) => a.metaId === m.id);
    const guardado = somar(meus);
    const reserva = m.tipo === "reserva";
    const alvo = reserva ? deCentavos(Math.round(paraCentavos(ref) * (Number(m.meses) || 6))) : Number(m.alvo) || 0;
    const faltante = Math.max(0, subtrair(alvo, guardado));
    const ultimos3 = [0, 1, 2].map((k) => somaMes(hoje, -k));
    // Ritmo = média por mês COM aporte, não por mês corrido. Antes, dividir
    // sempre por 3 subestimava o ritmo de quem aportou em só 1 ou 2 dos
    // últimos 3 meses (ex.: R$ 300 em um único mês dava ritmo de R$ 100) e
    // empurrava a previsão de conclusão para longe sem motivo.
    const mesesComAporte = new Set(meus.filter((a) => ultimos3.includes(a.mes)).map((a) => a.mes)).size;
    const ritmo = mesesComAporte
      ? deCentavos(Math.round(meus.filter((a) => ultimos3.includes(a.mes)).reduce((s, a) => s + paraCentavos(a.valor), 0) / mesesComAporte))
      : 0;
    const previsao = faltante > 0 && ritmo > 0 ? somaMes(hoje, Math.ceil(faltante / ritmo)) : null;
    const mesesAtePrazo = m.prazo ? diffMeses(hoje, m.prazo) : null;
    const necessarioMes = m.prazo && faltante > 0 && mesesAtePrazo >= 1 ? deCentavos(Math.ceil(paraCentavos(faltante) / mesesAtePrazo)) : null;
    let status = "ok";
    if (alvo > 0 && faltante === 0) status = "concluida";
    else if (m.prazo && m.prazo < hoje) status = "atrasada";
    else if (m.prazo && ritmo > 0 && previsao && previsao > m.prazo) status = "atencao";
    else if (m.prazo && !ritmo) status = "atencao";
    return {
      ...m, guardado, alvo, faltante, ritmo, mesesRitmo: mesesComAporte, previsao, necessarioMes, status,
      pct: alvo > 0 ? Math.min(1, guardado / alvo) : 0,
      cobertura: reserva && ref > 0 ? guardado / ref : null,
      aportes: [...meus].sort((a, b) => (b.mes || "").localeCompare(a.mes || "") || (b.criadoEm || 0) - (a.criadoEm || 0))
    };
  });
  const totalGuardado = somar(aportes);
  // aportes marcados como "já estava no orçamento (Guardado)" não saem da sobra
  const aportesDaSobra = somar(aportes.filter((a) => a.origem !== "orcamento"));
  return { itens, totalGuardado, aportesDaSobra };
}

// ---------------------------------------------------------------------
// Cartões: vencimento, limite e lembretes
// ---------------------------------------------------------------------
// A.configCartoes = { "Itau Black": { vencimento: 12, fechamento: 5, limite: 8000 }, ... } (tudo opcional)
// Convenção do app: a fatura de um mês é a que VENCE naquele mês.
export const LIMITE_ATENCAO_LIMITE = 0.8;  // avisa quando 80% do limite do cartão está comprometido
export const DIAS_AVISO_VENCIMENTO = 3;    // "vence em breve" = hoje até 3 dias

const doisDigitos = (n) => String(n).padStart(2, "0");
export const hojeISO = (data = new Date()) => `${data.getFullYear()}-${doisDigitos(data.getMonth() + 1)}-${doisDigitos(data.getDate())}`;

// Dia de um mês ("2026-02", 30 -> "2026-02-28"): se o mês é mais curto, vale o último dia
export function dataNoMes(mes, dia) {
  const [a, m] = mes.split("-").map(Number);
  const ultimo = new Date(a, m, 0).getDate();
  const d = Math.min(Math.max(1, Math.floor(Number(dia)) || 1), ultimo);
  return `${mes}-${doisDigitos(d)}`;
}

// Quantos dias de `deISO` até `ateISO` (negativo = já passou)
export function diasEntre(deISO, ateISO) {
  const [a1, m1, d1] = deISO.split("-").map(Number);
  const [a2, m2, d2] = ateISO.split("-").map(Number);
  return Math.round((Date.UTC(a2, m2 - 1, d2) - Date.UTC(a1, m1 - 1, d1)) / 86400000);
}

// Compras feitas logo depois do fechamento só entram na fatura seguinte: mais prazo para pagar
export function melhorDiaCompra(fechamento) {
  const d = Math.floor(Number(fechamento)) + 1;
  return d >= 1 && d <= 28 ? d : 1;
}

// Faturas do mês com data de vencimento e situação:
// paga | atrasada | vencida (mês antigo: só informativo) | hoje | em-breve | futura | sem-data
export function calcularVencimentos(dados, A, mes, hoje) {
  const cfg = A.configCartoes || {};
  const relevante = mes >= somaMes(hoje.slice(0, 7), -1); // meses antigos importados não têm status confiável
  const itens = calcularMes(dados, A, mes).faturas.map((f) => {
    const paga = f.status === "Pago";
    const dia = Number(cfg[f.nome]?.vencimento) || 0;
    if (!dia) return { nome: f.nome, total: f.total, status: f.status, vencimento: null, dias: null, situacao: paga ? "paga" : "sem-data" };
    const vencimento = dataNoMes(mes, dia);
    const dias = diasEntre(hoje, vencimento);
    let situacao = "futura";
    if (paga) situacao = "paga";
    else if (dias < 0) situacao = relevante ? "atrasada" : "vencida";
    else if (dias === 0) situacao = "hoje";
    else if (dias <= DIAS_AVISO_VENCIMENTO) situacao = "em-breve";
    return { nome: f.nome, total: f.total, status: f.status, vencimento, dias, situacao };
  });
  itens.sort((a, b) => (a.vencimento || "9999").localeCompare(b.vencimento || "9999"));
  return { itens, urgentes: itens.filter((i) => ["atrasada", "hoje", "em-breve"].includes(i.situacao)) };
}

// Limite comprometido por cartão = faturas ainda não pagas do mês atual em diante
// (inclui as parcelas futuras, que também ocupam o limite).
export function calcularLimites(dados, A, hoje) {
  const cfg = A.configCartoes || {};
  const mesAtual = hoje.slice(0, 7);
  const ultimo = [...dados.cartoes, ...dados.faturas].map((x) => x.mes).filter((m) => m && m >= mesAtual).sort().pop() || mesAtual;
  const usado = {};
  for (let m = mesAtual; m <= ultimo && diffMeses(mesAtual, m) <= 72; m = somaMes(m, 1)) {
    for (const f of calcularMes(dados, A, m).faturas) {
      if (f.status !== "Pago") usado[f.nome] = adicionar(usado[f.nome] || 0, f.total);
    }
  }
  return A.cartoes.filter((nome) => Number(cfg[nome]?.limite) > 0).map((nome) => {
    const limite = Number(cfg[nome].limite);
    const comprometido = usado[nome] || 0;
    const pct = comprometido / limite;
    return {
      nome, limite, comprometido, disponivel: subtrair(limite, comprometido), pct,
      nivel: paraCentavos(comprometido) > paraCentavos(limite) ? "estouro" : pct >= LIMITE_ATENCAO_LIMITE ? "atencao" : "ok",
      melhorDia: Number(cfg[nome].fechamento) ? melhorDiaCompra(cfg[nome].fechamento) : null
    };
  });
}

// Arquivo de agenda (.ics): um evento mensal "Vence fatura X" por cartão, com alerta
// às 9h de 2 dias antes e às 9h do próprio dia. Dia 29-31 vira "último dia do mês".
export function gerarIcs(A, hoje) {
  const cfg = A.configCartoes || {};
  const esc = (t) => String(t).replace(/\\/g, "\\\\").replace(/[;,]/g, (c) => "\\" + c).replace(/\n/g, "\\n");
  const mesAtual = hoje.slice(0, 7);
  const carimbo = hoje.replace(/-/g, "") + "T000000Z";
  const eventos = [];
  for (const nome of A.cartoes) {
    const dia = Math.floor(Number(cfg[nome]?.vencimento)) || 0;
    if (dia < 1 || dia > 31) continue;
    const alvo = dia > 28 ? 31 : dia; // 31 é cortado para o último dia de cada mês
    let inicio = dataNoMes(mesAtual, alvo);
    if (inicio < hoje) inicio = dataNoMes(somaMes(mesAtual, 1), alvo);
    eventos.push([
      "BEGIN:VEVENT",
      `UID:${slug(nome)}-vencimento@nosso-dinheiro`,
      `DTSTAMP:${carimbo}`,
      `DTSTART;VALUE=DATE:${inicio.replace(/-/g, "")}`,
      `RRULE:FREQ=MONTHLY;BYMONTHDAY=${dia > 28 ? -1 : dia}`,
      `SUMMARY:${esc(`Vence fatura ${nome}`)}`,
      `DESCRIPTION:${esc("Lembrete do Nosso Dinheiro. Confira o valor da fatura e marque como paga no app.")}`,
      "TRANSP:TRANSPARENT",
      "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${esc(`Fatura ${nome} vence em 2 dias`)}`, "TRIGGER:-P1DT15H", "END:VALARM",
      "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${esc(`Fatura ${nome} vence hoje`)}`, "TRIGGER:PT9H", "END:VALARM",
      "END:VEVENT"
    ].join("\r\n"));
  }
  if (!eventos.length) return null;
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Nosso Dinheiro//Vencimentos de cartao//PT-BR", "CALSCALE:GREGORIAN", ...eventos, "END:VCALENDAR", ""].join("\r\n");
}

