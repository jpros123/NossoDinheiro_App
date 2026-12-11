// Patrimônio: contas e investimentos do casal, com histórico mensal de valores.
// Cada conta guarda `historico: [{ mes, valor }]` — quando o valor muda, o mês
// atual é registrado (mesmo mês = substitui, nunca duplica). A evolução do
// total é calculada desse histórico, sem nenhuma coleção extra.
import { somaMes } from "./calculos.js";

export const TIPOS_CONTA = ["Conta", "Investimento", "Reserva"];

export function totalPatrimonio(contas) {
  return (contas || []).reduce((s, c) => s + (Number(c.valor) || 0), 0);
}

export function totaisPorTipo(contas) {
  const out = {};
  for (const c of contas || []) {
    const tipo = TIPOS_CONTA.includes(c.tipo) ? c.tipo : "Conta";
    out[tipo] = (out[tipo] || 0) + (Number(c.valor) || 0);
  }
  return out;
}

// Devolve só os campos a salvar: nome, tipo, valor e o histórico atualizado.
export function registrarValor(conta, { nome, tipo, valor }, mes) {
  const historico = [...(conta?.historico || [])];
  const i = historico.findIndex((h) => h.mes === mes);
  if (i >= 0) historico[i] = { mes, valor };
  else historico.push({ mes, valor });
  historico.sort((a, b) => a.mes.localeCompare(b.mes));
  return { nome, tipo, valor, historico };
}

// Evolução do total, mês a mês, do primeiro registro até `ateMes`.
// Num mês, cada conta vale seu último valor registrado até aquele mês.
export function evolucaoPatrimonio(contas, ateMes) {
  const meses = new Set();
  for (const c of contas || []) for (const h of c.historico || []) meses.add(h.mes);
  if (!meses.size) return [];
  const inicio = [...meses].sort()[0];
  const out = [];
  for (let m = inicio; m <= ateMes; m = somaMes(m, 1)) {
    let total = 0;
    for (const c of contas || []) {
      const registros = (c.historico || []).filter((h) => h.mes <= m).sort((a, b) => a.mes.localeCompare(b.mes));
      if (registros.length) total += Number(registros[registros.length - 1].valor) || 0;
    }
    out.push({ mes: m, total });
  }
  return out;
}
