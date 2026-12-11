// Importação de extrato do banco: OFX (a maioria dos bancos brasileiros
// exporta OFX) e CSV (data;descrição;valor ou data,descrição,valor).
// Puro, sem DOM nem banco: pode ser testado no Node com `npm test`.
import { dinheiro, adivinharTipo } from "./importer.js";

// "20261205" / "2026-12-05" / "05/12/2026" / "05/12/26" -> "2026-12-05" (ou null)
export function normalizarData(v) {
  const s = String(v ?? "").trim();
  if (!s) return null;
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{4})(\d{2})(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (m) {
    let ano = Number(m[3]);
    if (ano < 100) ano += 2000;
    return `${ano}-${String(m[2]).padStart(2, "0")}-${String(m[1]).padStart(2, "0")}`;
  }
  return null;
}

function montar(data, descricao, valor) {
  if (!data || !descricao || valor === null || valor === 0) return null;
  const v = Math.abs(valor);
  return {
    data, mes: data.slice(0, 7), descricao: String(descricao).replace(/\s+/g, " ").trim(),
    valor: v, tipo: valor < 0 ? "despesa" : "receita",
    tipoGasto: adivinharTipo(descricao),
    // chave para não importar o mesmo lançamento duas vezes
    chave: `${data}|${String(descricao).replace(/\s+/g, " ").trim().toLowerCase()}|${Math.round(v * 100)}`,
  };
}

// ---------------------------------------------------------------- OFX
// <STMTTRN> ... <TRNTYPE>DEBIT <DTPOSTED>20261205 <TRNAMT>-123.45 <NAME>...
// Os bancos variam: tags podem ou não ter fechamento, e o valor pode vir
// com o sinal no TRNAMT ou só no TRNTYPE (DEBIT = saída).
export function parseOfx(texto) {
  const blocos = String(texto).split(/<STMTTRN>/i).slice(1);
  const out = [];
  for (const b of blocos) {
    const campo = (tag) => {
      const m = b.match(new RegExp(`<${tag}>([^<\\n\\r]*)`, "i"));
      return m ? m[1].trim() : "";
    };
    const data = normalizarData(campo("DTPOSTED"));
    const descricao = (campo("NAME") + (campo("MEMO") ? ` - ${campo("MEMO")}` : "")).trim() || campo("MEMO");
    let valor = dinheiro(campo("TRNAMT"));
    if (valor === null) continue;
    // DEBIT sem sinal negativo no valor ainda é saída
    if (/^debit/i.test(campo("TRNTYPE")) && valor > 0) valor = -valor;
    if (/^credit/i.test(campo("TRNTYPE")) && valor < 0) valor = -valor;
    const t = montar(data, descricao, valor);
    if (t) out.push(t);
  }
  return out;
}

// ---------------------------------------------------------------- CSV
function dividirLinhaCsv(linha, sep) {
  const campos = [];
  let atual = "", entreAspas = false;
  for (let i = 0; i < linha.length; i++) {
    const c = linha[i];
    if (c === '"') {
      if (entreAspas && linha[i + 1] === '"') { atual += '"'; i++; }
      else entreAspas = !entreAspas;
    } else if (c === sep && !entreAspas) { campos.push(atual.trim()); atual = ""; }
    else atual += c;
  }
  campos.push(atual.trim());
  return campos.map((x) => x.replace(/^"|"$/g, ""));
}

export function parseCsv(texto) {
  const linhas = String(texto).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!linhas.length) return [];
  // separador: o que aparece mais na primeira linha
  const sep = (linhas[0].match(/;/g) || []).length >= (linhas[0].match(/,/g) || []).length ? ";" : ",";
  const out = [];
  for (const linha of linhas) {
    const c = dividirLinhaCsv(linha, sep);
    if (c.length < 3) continue;
    // pula cabeçalho ("Data;Descrição;Valor", "date,description,amount"...)
    if (!normalizarData(c[0]) && /data|date/i.test(c[0])) continue;
    const data = normalizarData(c[0]);
    // valor é a última coluna numérica; descrição é tudo entre data e valor
    const valor = dinheiro(c[c.length - 1]);
    if (valor === null) continue;
    const descricao = c.slice(1, -1).join(" ").trim();
    const t = montar(data, descricao, valor);
    if (t) out.push(t);
  }
  return out;
}

// Detecta o formato pelo conteúdo e devolve { transacoes, formato }
export function parseExtrato(texto) {
  const s = String(texto || "");
  if (/<STMTTRN>/i.test(s) || /<OFX>/i.test(s)) return { formato: "OFX", transacoes: parseOfx(s) };
  return { formato: "CSV", transacoes: parseCsv(s) };
}

// Remove as que já existem no app (mesma data + descrição + valor)
export function filtrarJaExistentes(transacoes, existentes) {
  const chaves = new Set((existentes || []).map((x) => {
    const data = x.data || (x.mes ? `${x.mes}-01` : "");
    return `${data}|${String(x.descricao || "").toLowerCase()}|${Math.round(Math.abs(Number(x.valor) || 0) * 100)}`;
  }));
  // a chave do extrato usa a data exata; para comparar, aceita também o mês
  return transacoes.filter((t) => !chaves.has(t.chave) && ![...chaves].some((k) => k.startsWith(`${t.mes}`) && k.endsWith(t.chave.split("|").slice(1).join("|"))));
}
