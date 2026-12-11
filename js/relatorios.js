// Relatórios e exportação: puro, sem DOM nem banco.
// Usa calcularMes() como fonte única, para o relatório bater com o Resumo.
import { calcularMes, somar, somaMes, subtrair, deCentavos, paraCentavos } from "./calculos.js";

// ---------------------------------------------------------------- resumo
export function resumoMensal(dados, A, mes) {
  const c = calcularMes(dados, A, mes);
  const anterior = calcularMes(dados, A, somaMes(mes, -1));
  const mesmoMesAnoAnterior = calcularMes(dados, A, `${Number(mes.slice(0, 4)) - 1}${mes.slice(4)}`);
  const variacao = (atual, ref) => (ref ? subtrair(atual, ref) : null);
  return {
    mes, ...c,
    anterior: { mes: somaMes(mes, -1), rendas: anterior.totalRendas, despesas: anterior.totalDespesas, sobra: anterior.sobra },
    anoAnterior: { mes: mesmoMesAnoAnterior ? `${Number(mes.slice(0, 4)) - 1}${mes.slice(4)}` : null, rendas: mesmoMesAnoAnterior.totalRendas, despesas: mesmoMesAnoAnterior.totalDespesas, sobra: mesmoMesAnoAnterior.sobra },
    variacaoMesAnterior: { rendas: variacao(c.totalRendas, anterior.totalRendas), despesas: variacao(c.totalDespesas, anterior.totalDespesas), sobra: variacao(c.sobra, anterior.sobra) },
    variacaoAnoAnterior: { rendas: variacao(c.totalRendas, mesmoMesAnoAnterior.totalRendas), despesas: variacao(c.totalDespesas, mesmoMesAnoAnterior.totalDespesas), sobra: variacao(c.sobra, mesmoMesAnoAnterior.sobra) },
    maioresDespesas: [...c.fixas, ...c.itens].sort((a, b) => (b.valor || 0) - (a.valor || 0)).slice(0, 10),
  };
}

export function resumoAnual(dados, A, ano) {
  const meses = [];
  let acumulado = 0;
  for (let m = 1; m <= 12; m++) {
    const mes = `${ano}-${String(m).padStart(2, "0")}`;
    const c = calcularMes(dados, A, mes);
    const vazio = !c.totalRendas && !c.totalDespesas;
    if (!vazio) acumulado = deCentavos(paraCentavos(acumulado) + paraCentavos(c.sobra));
    meses.push({ mes, rendas: c.totalRendas, despesas: c.totalDespesas, sobra: c.sobra, fixas: c.totalFixas, cartoes: c.totalCartoes, acumulado, vazio });
  }
  const ativos = meses.filter((x) => !x.vazio);
  const totalRendas = somar(ativos, (x) => x.rendas);
  const totalDespesas = somar(ativos, (x) => x.despesas);
  return {
    ano, meses, ativos: ativos.length,
    totalRendas, totalDespesas, totalSobra: subtrair(totalRendas, totalDespesas),
    mediaRendas: ativos.length ? deCentavos(Math.round(paraCentavos(totalRendas) / ativos.length)) : 0,
    mediaDespesas: ativos.length ? deCentavos(Math.round(paraCentavos(totalDespesas) / ativos.length)) : 0,
    mediaSobra: ativos.length ? deCentavos(Math.round(paraCentavos(subtrair(totalRendas, totalDespesas)) / ativos.length)) : 0,
    mesesNoAzul: ativos.filter((x) => x.sobra >= 0).length,
    melhor: ativos.length ? ativos.reduce((a, b) => (b.sobra > a.sobra ? b : a)) : null,
    pior: ativos.length ? ativos.reduce((a, b) => (b.sobra < a.sobra ? b : a)) : null,
  };
}

export function compararAnos(dados, A, ano) {
  const atual = resumoAnual(dados, A, ano);
  const anterior = resumoAnual(dados, A, ano - 1);
  const porMes = atual.meses.map((m, i) => {
    const a = anterior.meses[i];
    return { mes: m.mes, rendas: m.rendas, despesas: m.despesas, sobra: m.sobra, rendasAnterior: a.rendas, despesasAnterior: a.despesas, sobraAnterior: a.sobra, variacaoSobra: subtrair(m.sobra, a.sobra) };
  });
  return { ano, anterior: ano - 1, atual, anteriorResumo: anterior, porMes };
}

// Evolução do guardado nas metas, mês a mês (acumulado)
export function evolucaoMetas(metas, aportes, hoje) {
  const meses = [...new Set(aportes.map((a) => a.mes).filter(Boolean))].sort();
  if (!meses.length) return [];
  const out = [];
  let acumulado = 0;
  for (let m = meses[0]; m <= hoje.slice(0, 7); m = somaMes(m, 1)) {
    const doMes = somar(aportes.filter((a) => a.mes === m));
    acumulado = deCentavos(paraCentavos(acumulado) + paraCentavos(doMes));
    out.push({ mes: m, doMes, acumulado, metas: metas.length });
  }
  return out;
}

// ---------------------------------------------------------------- lançamentos
export function listarLancamentos(dados, deMes, ateMes) {
  const dentro = (mes) => mes >= deMes && mes <= ateMes;
  const out = [];
  for (const d of dados.despesas.filter((x) => dentro(x.mes))) {
    out.push({ mes: d.mes, tipo: "Despesa", descricao: d.descricao, categoria: d.categoria || "", tipoGasto: d.tipo || "", quem: "", cartao: "", valor: -(Number(d.valor) || 0), status: d.status || "" });
  }
  for (const i of dados.cartoes.filter((x) => dentro(x.mes))) {
    out.push({ mes: i.mes, tipo: "Cartão", descricao: i.descricao, categoria: "", tipoGasto: i.tipo || "", quem: i.quem || "", cartao: i.cartao || "", valor: -(Number(i.valor) || 0), status: i.parcelaTotal > 1 ? `${i.parcelaAtual}/${i.parcelaTotal}` : "" });
  }
  for (const r of dados.rendas.filter((x) => dentro(x.mes))) {
    out.push({ mes: r.mes, tipo: r.tipo === "receber" ? "A receber" : "Renda", descricao: r.descricao, categoria: "", tipoGasto: "", quem: r.pessoa || "", cartao: "", valor: Number(r.valor) || 0, status: r.tipo === "receber" ? (r.recebido ? "Recebido" : "Pendente") : "" });
  }
  // Valor informado da fatura que não foi detalhado entra como uma linha,
  // para o CSV fechar com o total do mês.
  for (const f of (dados.faturas || []).filter((x) => dentro(x.mes))) {
    const itens = dados.cartoes.filter((x) => x.mes === f.mes && x.cartao === f.cartao);
    const somaItens = somar(itens);
    const informado = Number(f.valorInformado);
    if (Number.isFinite(informado) && informado - somaItens > 0.009) {
      out.push({ mes: f.mes, tipo: "Cartão", descricao: "Fatura não detalhada", categoria: "", tipoGasto: "Fatura não detalhada", quem: "", cartao: f.cartao || "", valor: -(informado - somaItens), status: f.status || "" });
    }
  }
  return out.sort((a, b) => a.mes.localeCompare(b.mes) || a.descricao.localeCompare(b.descricao, "pt-BR"));
}

// ---------------------------------------------------------------- CSV
// CSV em pt-BR: separador ";" e decimal "," — abre direto no Excel brasileiro.
// Campos com ; " ou quebra de linha vão entre aspas, com " duplicado.
export function campoCsv(v) {
  const s = String(v ?? "");
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
export function valorCsv(v) {
  return (Number(v) || 0).toFixed(2).replace(".", ",");
}
export function csvLancamentos(lancamentos) {
  const linhas = [["Mês", "Tipo", "Descrição", "Categoria", "Tipo de gasto", "Quem", "Cartão", "Valor (R$)", "Status"]];
  for (const l of lancamentos) {
    linhas.push([l.mes, l.tipo, l.descricao, l.categoria, l.tipoGasto, l.quem, l.cartao, valorCsv(l.valor), l.status]);
  }
  return linhas.map((r) => r.map(campoCsv).join(";")).join("\r\n") + "\r\n";
}
export function csvResumoMensal(r) {
  const linhas = [
    ["Relatório mensal", r.mes],
    [], ["Rendas (R$)", valorCsv(r.totalRendas)], ["Despesas (R$)", valorCsv(r.totalDespesas)],
    ["Sobra (R$)", valorCsv(r.sobra)], ["Fixas (R$)", valorCsv(r.totalFixas)], ["Cartões (R$) ", valorCsv(r.totalCartoes)],
    [], ["Categoria", "Real (R$)", "Ideal (R$)", "Teto (R$)"],
    ...r.porCategoria.map((p) => [p.nome, valorCsv(p.real), valorCsv(p.ideal), p.teto ? valorCsv(p.teto) : ""]),
    [], ["Tipo de gasto", "Valor (R$)"],
    ...Object.entries(r.porTipo).sort((a, b) => b[1] - a[1]).map(([t, v]) => [t, valorCsv(v)]),
    [], ["Pessoa", "Cartão (R$)"],
    ...Object.entries(r.porPessoa).sort((a, b) => b[1] - a[1]).map(([p, v]) => [p, valorCsv(v)]),
  ];
  return linhas.map((r2) => r2.map(campoCsv).join(";")).join("\r\n") + "\r\n";
}
export function csvAnual(resumo) {
  const linhas = [["Mês", "Rendas (R$)", "Despesas (R$)", "Sobra (R$)", "Acumulado (R$)"]];
  for (const m of resumo.meses) {
    linhas.push([m.mes, valorCsv(m.rendas), valorCsv(m.despesas), valorCsv(m.sobra), valorCsv(m.acumulado)]);
  }
  linhas.push(["Total", valorCsv(resumo.totalRendas), valorCsv(resumo.totalDespesas), valorCsv(resumo.totalSobra), ""]);
  return linhas.map((r) => r.map(campoCsv).join(";")).join("\r\n") + "\r\n";
}
