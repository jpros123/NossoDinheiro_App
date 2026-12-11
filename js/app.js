import { store, firebaseConfigurado, novoId, COLECOES } from "./store.js";
import {
  somar as soma, subtrair, dividirEmParcelas, mesHoje, somaMes, faturaId,
  calcularMes, calcularSobras, projetarMeses, mediaEssencial, calcularMetas, LIMITE_COMPROMETIMENTO,
  hojeISO, calcularVencimentos, calcularLimites, gerarIcs, ajustarParcelasEditadas
} from "./calculos.js";
import { PADRAO } from "./config.js";
import { lerPlanilha, adivinharTipo, semAcento, dinheiro } from "./importer.js";
import { parseExtrato, filtrarJaExistentes } from "./extrato.js";
import { resumoMensal, resumoAnual, compararAnos, evolucaoMetas, listarLancamentos, csvLancamentos, csvResumoMensal, csvAnual } from "./relatorios.js";
import { calcularAcerto, historicoAcertos } from "./acerto.js";
import { atalhosFrequentes, ultimoLancamento } from "./atalhos.js";
import { calcularFluxo } from "./fluxo.js";
import { fotoValida, lerArquivoComoDataUrl, comprimirFoto } from "./comprovante.js";
import { TIPOS_CONTA, totalPatrimonio, totaisPorTipo, registrarValor, evolucaoPatrimonio } from "./patrimonio.js";
import { montarBackup, validarBackup, contarItensBackup, salvarBackupAutomatico, lerBackupAutomatico, CHAVE_BACKUP_AUTO_DATA } from "./backup.js";
import { migrarItem, migrarAjustes } from "./migracao.js";

// =====================================================================
// Estado
// =====================================================================
const S = {
  usuario: null,
  ajustes: null,
  despesas: [], cartoes: [], rendas: [], faturas: [], metas: [], aportes: [], acertos: [], patrimonio: [],
  mes: localStorage.getItem("fc_mes") || mesHoje(),
  aba: "resumo",
  filtroCartao: "todos",
  busca: "",
  anoRel: Number((localStorage.getItem("fc_mes") || mesHoje()).slice(0, 4)),
  periodo: 12,
  anoSobras: "todos",
  subSobras: "historico",
  horizonte: 6,
  graficos: []
};

S.aba = abaValida((location.hash || "#resumo").slice(1));

// "fixas" e "cartoes" eram abas separadas: hoje fazem parte de Despesas
function abaValida(aba) {
  if (aba === "fixas") return "despesas";
  if (aba === "cartoes") { S.filtroDesp = "cartoes"; return "despesas"; }
  return aba || "resumo";
}

// Migração de dados antigos: nomes Igor/Thais e "Jp" passam a JP/Duda na leitura.
// (A lógica vive em js/migracao.js, testada com `npm test`.)
// Os dados no banco só são regravados quando o item for editado/salvo de novo.

const ABAS = [
  { id: "resumo", nome: "Resumo", icone: '<path d="M4 13h6V4H4zm0 7h6v-5H4zm10 0h6v-9h-6zm0-16v5h6V4z"/>' },
  { id: "despesas", nome: "Despesas", icone: '<path d="M7 3h10a2 2 0 0 1 2 2v16l-3-2-2 2-2-2-2 2-2-2-3 2V5a2 2 0 0 1 2-2zm2 5h6v2H9zm0 4h6v2H9z"/>' },
  { id: "rendas", nome: "Rendas", icone: '<path d="M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20zm1 4h-2v1.1A3 3 0 0 0 8.5 10c0 1.9 1.6 2.6 3.1 3 1.2.3 1.9.6 1.9 1.3s-.7 1.2-1.6 1.2c-1 0-1.8-.5-2-1.4H8.1a3.4 3.4 0 0 0 2.9 3V18h2v-1.1c1.6-.3 2.6-1.4 2.6-2.8 0-2-1.7-2.6-3.2-3-1.1-.3-1.8-.5-1.8-1.1 0-.6.6-1 1.4-1 .8 0 1.4.4 1.6 1.1h1.8A3.3 3.3 0 0 0 13 7.1z"/>' },
  { id: "sobras", nome: "Sobras", icone: '<path d="M16 6l2.29 2.29-4.88 4.88-4-4L2 16.59 3.41 18l6-6 4 4 6.3-6.29L22 12V6z"/>' },
  { id: "graficos", nome: "Gráficos", icone: '<path d="M4 20V10h3v10zm6.5 0V4h3v16zM17 20v-7h3v7z"/>' },
  { id: "relatorios", nome: "Relatórios", icone: '<path d="M6 2h9l5 5v15H6zm8 1.5V8h4.5zM9 12h6v1.5H9zm0 4h6v1.5H9z"/>' },
  { id: "acerto", nome: "Acerto", icone: '<path d="M6.99 11L3 15l3.99 4v-3H14v-2H6.99zM21 9l-3.99-4v3H10v2h7.01z"/>' },
  { id: "ajustes", nome: "Ajustes", lateral: true, icone: '<path d="M19.4 13a7.7 7.7 0 0 0 0-2l2.1-1.6-2-3.5-2.5 1a7.4 7.4 0 0 0-1.7-1L15 3h-4l-.4 2.7a7.4 7.4 0 0 0-1.7 1l-2.5-1-2 3.5L6.6 11a7.7 7.7 0 0 0 0 2l-2.1 1.6 2 3.5 2.5-1a7.4 7.4 0 0 0 1.7 1L11 21h4l.4-2.7a7.4 7.4 0 0 0 1.7-1l2.5 1 2-3.5zM13 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z"/>' }
];

// Navegação: 4 abas principais na barra inferior; o resto vive na folha "Mais".
const ABAS_PRINCIPAIS = ["resumo", "despesas", "rendas", "sobras"];
const ABAS_MAIS = ["graficos", "relatorios", "acerto", "ajustes"];
const DESCRICAO_ABA = {
  graficos: "por tipo, por pessoa, por mês",
  relatorios: "comparativos e exportação",
  acerto: "quem deve a quem no mês",
  ajustes: "cartões, categorias, Pix e backup"
};

const CORES = ["#b85c6e", "#8b6fd8", "#e08a5a", "#c9a227", "#7a9a72", "#7a9cc6", "#c96f4a", "#9c5b7a", "#d9a441", "#a87b8a", "#6f8f7a", "#b08a5a", "#8a6f9c", "#d98a94"];

// =====================================================================
// Utilitários
// =====================================================================
const NOMES_MES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
function rotuloMes(mes, curto = false) {
  const [a, m] = mes.split("-").map(Number);
  return curto ? `${NOMES_MES[m - 1].slice(0, 3)}/${String(a).slice(2)}` : `${NOMES_MES[m - 1]} ${a}`;
}
const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const brl = (v) => BRL.format(v || 0);
const brlCurto = (v) => (Math.abs(v) >= 1000 ? "R$ " + (v / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + " mil" : brl(v));
function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
const $ = (sel, raiz = document) => raiz.querySelector(sel);

function aj() {
  const a = S.ajustes || {};
  return {
    cartoes: a.cartoes?.length ? a.cartoes : PADRAO.cartoes,
    pessoas: a.pessoas?.length ? a.pessoas : PADRAO.pessoas,
    categorias: a.categorias?.length ? a.categorias : PADRAO.categorias,
    tipos: a.tipos?.length ? a.tipos : PADRAO.tipos,
    categoriaFaturas: a.categoriaFaturas || "Estilo de vida",
    coresCartoes: a.coresCartoes || {},
    configCartoes: a.configCartoes || {},
    chavePix: a.chavePix || {}
  };
}
async function salvarAjustes(parcial) {
  await store.salvarAjustes({ ...aj(), ...(S.ajustes || {}), ...parcial });
}

let toastTimer;
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 2600);
}
async function tentar(fn, msgOk) {
  try { await fn(); if (msgOk) toast(msgOk); }
  catch (e) { console.error(e); toast("Erro: " + (e.message || e)); }
}

// =====================================================================
// Cálculos do mês
// =====================================================================
// A conta em si está em calculos.js (testada com `npm test`); aqui só entregamos os dados do app.
function calcMes(m) {
  return calcularMes(dadosApp(), aj(), m);
}

// =====================================================================
// Renderização
// =====================================================================
function svgIcone(path) { return `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="currentColor">${path}</svg>`; }

function renderNav() {
  const item = (a) => `<button class="nav-item ${S.aba === a.id ? "ativo" : ""}" data-acao="ir" data-aba="${a.id}" ${S.aba === a.id ? 'aria-current="page"' : ""}>${svgIcone(a.icone)}<span>${a.nome}</span></button>`;
  $("#nav").innerHTML = ABAS.map(item).join("");
  const emMais = ABAS_MAIS.includes(S.aba);
  $("#nav-inferior").innerHTML = ABAS.filter((a) => ABAS_PRINCIPAIS.includes(a.id)).map(item).join("")
    + `<button class="nav-item ${emMais ? "ativo" : ""}" data-acao="mais" ${emMais ? 'aria-current="page"' : ""}>${svgIcone('<path d="M6 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0zm8 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0zm8 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0z"/>')}<span>Mais</span></button>`;
  const u = S.usuario;
  $("#usuario-lateral").innerHTML = u ? `${u.foto ? `<img src="${esc(u.foto)}" alt="" referrerpolicy="no-referrer">` : ""}<div><strong>${esc(u.nome)}</strong><small>${esc(u.email || "dados neste navegador")}</small></div>` : "";
}

function renderTopo() {
  $("#rotulo-mes").textContent = rotuloMes(S.mes);
  $("#input-mes").value = S.mes;
  $("#fab").hidden = ["ajustes", "graficos", "sobras", "relatorios", "acerto"].includes(S.aba);
  const online = navigator.onLine;
  const st = $("#status-sync");
  if (store.modo === "local") { st.textContent = "Local"; st.className = "status-sync local"; }
  else { st.textContent = online ? "Sincronizado" : "Offline · salvo no aparelho"; st.className = "status-sync " + (online ? "ok" : "off"); }
}

// Painel vivo: a sobra conta de zero até o valor quando o mês muda (ou na
// primeira abertura). Não anima a cada toque, para não distrair.
let mesAnimado = null;
function animarSobra() {
  const el = document.getElementById("sobra-animada");
  if (!el || mesAnimado === S.mes) return;
  mesAnimado = S.mes;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const alvo = Number(el.dataset.valor || 0);
  const inicio = performance.now();
  const passo = (agora) => {
    const p = Math.min((agora - inicio) / 800, 1);
    const e = 1 - Math.pow(1 - p, 3);
    el.textContent = brl(alvo * e);
    if (p < 1) requestAnimationFrame(passo);
  };
  requestAnimationFrame(passo);
}

function render() {
  if (!S.usuario) return;
  destruirGraficos();
  renderNav();
  renderTopo();
  const c = calcMes(S.mes);
  const tela = $("#tela");
  const telas = { resumo: telaResumo, despesas: telaDespesas, rendas: telaRendas, sobras: telaSobras, graficos: telaGraficos, relatorios: telaRelatorios, acerto: telaAcerto, ajustes: telaAjustes };
  tela.innerHTML = (telas[S.aba] || telaResumo)(c);
  if (S.busca) aplicarBusca();
  if (S.aba === "graficos") desenharGraficos();
  if (S.aba === "resumo") animarSobra();
  if (S.aba === "sobras") desenharSobras();
  if (S.aba === "relatorios") desenharRelatorios();
}

// Busca/filtro: esconde as linhas que não combinam, sem recriar a tela
// (para não perder o foco do campo de busca a cada tecla).
function aplicarBusca() {
  const q = semAcento(S.busca || "");
  document.querySelectorAll("#tela .linha").forEach((el) => {
    el.style.display = !q || semAcento(el.textContent).includes(q) ? "" : "none";
  });
  document.querySelectorAll("#tela .cartao").forEach((card) => {
    const linhas = card.querySelectorAll(".linha");
    if (!linhas.length) return;
    const alguma = [...linhas].some((el) => el.style.display !== "none");
    card.style.display = !q || alguma ? "" : "none";
  });
}
const campoBusca = (placeholder) => `<div class="busca"><input type="search" id="busca" placeholder="${placeholder}" value="${esc(S.busca || "")}" autocomplete="off" aria-label="Buscar lançamentos"></div>`;

// Observação: campo do formulário e linha na lista
const campoObs = (valor) => `<label class="campo"><span>Observação (opcional)</span><textarea name="obs" rows="2" maxlength="500" placeholder="Alguma anotação sobre este lançamento">${esc(valor || "")}</textarea></label>`;
const linhaObs = (o) => (o ? `<small class="obs" title="${esc(o)}">${esc(o)}</small>` : "");

const chipStatus = (status, acao, id) => {
  const cls = { Pago: "pago", Reservado: "reservado", Pendente: "pendente" }[status] || "pendente";
  return `<button class="chip-status ${cls}" data-acao="${acao}" data-id="${esc(id)}" title="Toque para mudar">${esc(status || "Pendente")}</button>`;
};

function vazio(texto, botao = "") {
  return `<div class="vazio"><p>${texto}</p>${botao}</div>`;
}

// ---------- Resumo ----------
function telaResumo(c) {
  const A = aj();
  // vencimentos: data de cada fatura, aviso de atraso e uso do limite
  const V = calcularVencimentos(dadosApp(), A, S.mes, hojeISO());
  const venc = Object.fromEntries(V.itens.map((i) => [i.nome, i]));
  // Painel vivo: faturas urgentes e tetos num só cartão de atenção
  const itensAtencao = [
    ...V.urgentes.map((u) => `<li><b>${esc(u.nome)}</b> ${textoVencimento(u)} · ${brl(u.total)}</li>`),
    ...c.alertasTeto.map((q) => `<li><b>${esc(q.nome)}</b>: ${q.alerta === "estouro" ? `passou do teto em ${brl(subtrair(q.real, q.teto))}` : `${Math.round(q.usoTeto * 100)}% do teto (${brl(q.real)} de ${brl(q.teto)})`}</li>`),
  ];
  const atencao = itensAtencao.length
    ? `<div class="atencao-vivo"><div class="rotulo">Precisa de atenção agora</div><ul>${itensAtencao.join("")}</ul></div>`
    : `<div class="atencao-vivo tudo-em-dia"><div class="rotulo">Tudo em dia</div><p>Nenhuma fatura atrasada e nenhum teto estourado neste mês.</p></div>`;
  const limites = calcularLimites(dadosApp(), A, hojeISO());
  const cartaoLimites = limites.length ? `<div class="cartao"><div class="cartao-titulo"><h3>Limite dos cartões</h3><small>faturas em aberto + parcelas futuras</small></div>${limites.map((l) => `<div class="barra-cat">
      <div class="barra-topo"><span>${esc(l.nome)}</span><span class="num">${brl(l.comprometido)} <small>/ ${brl(l.limite)}</small></span></div>
      <div class="trilho"><div class="preench ${l.nivel === "estouro" ? "estouro" : ""}" style="width:${Math.min(l.pct * 100, 100)}%"></div></div>
      <div class="linha-teto ${l.nivel === "ok" ? "" : l.nivel}"><span>Disponível ${brl(l.disponivel)}</span><span>${Math.round(l.pct * 100)}% usado${l.melhorDia ? ` · melhor dia de compra: ${l.melhorDia}` : ""}</span></div>
    </div>`).join("")}</div>` : "";

  // Fluxo do dinheiro: a renda entra em cima, se divide nas categorias e o que sobra desce.
  const fluxo = calcularFluxo(c);
  const corBloco = (i) => CORES[i % CORES.length];
  const barraFluxo = fluxo.segmentos.length
    ? `<div class="barra-fluxo">${fluxo.segmentos.map((s, i) => `<i style="width:${(s.pct * 100).toFixed(1)}%;background:${i < fluxo.blocos.length ? corBloco(i) : "var(--positivo)"}"></i>`).join("")}</div>`
    : "";
  const blocosFluxo = fluxo.blocos.map((b, i) => {
    const pctRenda = fluxo.renda > 0 ? `${Math.round(b.pctRenda * 100)}% da renda` : "sem renda no mês";
    const pctIdeal = b.pctIdeal === null ? "sem ideal" : b.estouro ? "acima do ideal" : `${Math.round(b.pctIdeal * 100)}% do ideal`;
    return `<div class="bloco-fluxo ${b.estouro ? "alerta" : ""}" data-acao="ir-categoria" data-categoria="${esc(b.nome)}">
      <span class="cor" style="background:${corBloco(i)}"></span>
      <div class="linha-info"><strong>${esc(b.nome)}</strong><small>${pctRenda} · ${pctIdeal}</small></div>
      <span class="num">${brl(b.real)}<small>ideal ${brl(b.ideal)}</small></span>
    </div>`;
  }).join("");
  const sobraFluxo = fluxo.sobra > 0 ? `<div class="seta-fluxo" aria-hidden="true">↓</div>
    <div class="bloco-fluxo sobra" data-acao="ir" data-aba="sobras">
      <span class="cor" style="background:var(--positivo)"></span>
      <div class="linha-info"><strong>Sobra do mês</strong><small>${fluxo.renda > 0 ? `${Math.round((fluxo.sobra / fluxo.renda) * 100)}% da renda · ` : ""}vai para as metas e a reserva</small></div>
      <span class="num">${brl(fluxo.sobra)}</span>
    </div>` : "";
  const fluxoHtml = `<div class="cartao fluxo">
    <div class="cartao-titulo"><h3>O fluxo do mês</h3><small>toque numa categoria para ver as despesas</small></div>
    <div class="origem-fluxo"><span>Rendas do mês</span><strong class="num">${brl(fluxo.renda)}</strong></div>
    <div class="seta-fluxo" aria-hidden="true">↓</div>
    ${barraFluxo}
    ${blocosFluxo || vazio("Sem dados")}
    ${sobraFluxo}
  </div>`;

  const tipos = Object.entries(c.porTipo).sort((a, b) => b[1] - a[1]);
  const maxTipo = tipos[0]?.[1] || 1;
  const listaTipos = tipos.slice(0, 7).map(([t, v], i) => `<div class="linha-tipo">
      <span class="ponto" style="background:${corTipo(t, i)}"></span><span class="nome">${esc(t)}</span>
      <span class="mini-trilho"><span style="width:${(v / maxTipo) * 100}%;background:${corTipo(t, i)}"></span></span>
      <span class="num">${brl(v)}</span></div>`).join("");

  const faturas = c.faturas.map((f) => `<div class="linha">
      ${iconeCartao(f.nome)}<div class="linha-info" data-acao="ir-cartao" data-cartao="${esc(f.nome)}"><strong>${esc(f.nome)}</strong><small>${f.itens.length} ${f.itens.length === 1 ? "item" : "itens"}${venc[f.nome]?.vencimento ? ` · <span class="venc ${venc[f.nome].situacao}">${textoVencimento(venc[f.nome])}</span>` : ""}</small></div>
      <span class="num">${brl(f.total)}</span>${chipStatus(f.status, "status-fatura", f.nome)}</div>`).join("");

  // Próximo passo: fatura atrasada > fatura vencendo > teto estourado > a receber
  const primeiraAtrasada = V.urgentes.find((u) => u.situacao === "atrasada");
  const proximaFatura = V.urgentes[0];
  const tetoEstourado = c.alertasTeto.find((q) => q.alerta === "estouro");
  const passo = primeiraAtrasada
    ? { titulo: `Quitar a fatura ${primeiraAtrasada.nome}`, detalhe: `${brl(primeiraAtrasada.total)} · ${textoVencimento(primeiraAtrasada)}`, acao: "ir-cartao", cartao: primeiraAtrasada.nome, botao: "Ver fatura" }
    : proximaFatura
    ? { titulo: `Pagar a fatura ${proximaFatura.nome}`, detalhe: `${brl(proximaFatura.total)} · ${textoVencimento(proximaFatura)}`, acao: "ir-cartao", cartao: proximaFatura.nome, botao: "Ver fatura" }
    : tetoEstourado
    ? { titulo: `Rever os gastos de ${tetoEstourado.nome}`, detalhe: `passou do teto em ${brl(subtrair(tetoEstourado.real, tetoEstourado.teto))}`, acao: "ir", aba: "despesas", botao: "Ver despesas" }
    : null;
  const pendFixas = c.fixas.filter((d) => d.status === "Pendente");
  const pendRec = c.receber.filter((r) => !r.recebido);
  const passoFinal = passo || (pendRec[0]
    ? { titulo: `Receber ${pendRec[0].descricao}`, detalhe: `${brl(pendRec[0].valor)} a receber`, acao: "ir", aba: "rendas", botao: "Ver rendas" }
    : null);
  const passoHtml = passoFinal ? `<div class="passo-vivo">
    <span class="num">1</span>
    <div><b>${esc(passoFinal.titulo)}</b><small>${esc(passoFinal.detalhe)}</small></div>
    <button class="btn btn-primario" data-acao="${passoFinal.acao}" ${passoFinal.cartao ? `data-cartao="${esc(passoFinal.cartao)}"` : `data-aba="${passoFinal.aba}"`}>${passoFinal.botao}</button>
  </div>` : "";
  const temDados = c.fixas.length || c.itens.length || c.salarios.length || c.receber.length || c.faturas.length;

  const anterior = somaMes(S.mes, -1);
  const temAnterior = S.despesas.some((d) => d.mes === anterior) || S.rendas.some((r) => r.mes === anterior && r.tipo !== "receber");
  const semFixasNemSalario = !c.fixas.length && !c.salarios.length;
  const comecar = (!temDados || (semFixasNemSalario && temAnterior)) ? `<div class="cartao destaque-vazio">
      <h3>${temDados ? `Faltam as fixas e salários de ${rotuloMes(S.mes)}` : `${rotuloMes(S.mes)} ainda está vazio`}</h3>
      <p>${temAnterior ? `Traga as despesas fixas e os salários de ${rotuloMes(anterior)} com um toque. As parcelas de cartão já aparecem sozinhas.` : "Comece lançando um salário, uma despesa fixa ou uma compra no cartão — ou importe sua planilha em Ajustes."}</p>
      ${temAnterior ? `<button class="btn btn-primario" data-acao="copiar-mes">Copiar fixas e salários de ${rotuloMes(anterior, true)}</button>` : `<button class="btn btn-primario" data-acao="ir" data-aba="ajustes">Importar planilha</button>`}
    </div>` : "";

  return `
  ${comecar}
  <div class="cabecalho-tela vivo"><div><span class="etiqueta-vivo">Resumo · ${esc(rotuloMes(S.mes))}</span><h2>Olá, JP e Duda</h2><p class="sub">${esc(rotuloMes(S.mes))} em um olhar</p></div></div>
  ${atencao}
  <div class="kpis">
    <div class="kpi"><span>Rendas</span><strong class="num">${brl(c.totalRendas)}</strong><small>${c.receberPendente ? `${brl(c.receberPendente)} ainda a receber` : "&nbsp;"}</small></div>
    <div class="kpi"><span>Despesas</span><strong class="num">${brl(c.totalDespesas)}</strong><small>Contas ${brlCurto(c.totalFixas)} · Cartões ${brlCurto(c.totalCartoes)}</small></div>
    <div class="kpi ${c.sobra < 0 ? "negativo" : "positivo"}"><span>${c.sobra < 0 ? "Faltou" : "Sobra"}</span><strong class="num" id="sobra-animada" data-valor="${Math.abs(c.sobra)}">${brl(Math.abs(c.sobra))}</strong><small>${c.totalRendas ? Math.round((c.sobra / c.totalRendas) * 100) + "% da renda" : "&nbsp;"}</small></div>
  </div>
  ${passoHtml}

  <span class="etiqueta-vivo">Para onde foi o dinheiro</span>
  <div class="grade-2">
    ${fluxoHtml}
    <div class="cartao"><div class="cartao-titulo"><h3>Por tipo de gasto</h3><button class="link" data-acao="ir" data-aba="graficos">ver gráficos</button></div>${listaTipos || vazio("Nenhum gasto lançado")}</div>
  </div>

  <div class="grade-2">
    <div class="cartao"><div class="cartao-titulo"><h3>Faturas do mês</h3><span class="num">${brl(c.totalCartoes)}</span></div>${faturas || vazio("Nenhuma compra no cartão neste mês")}</div>
    <div class="cartao"><div class="cartao-titulo"><h3>Pendências</h3></div>
      ${pendFixas.length ? `<div class="linha"><div class="linha-info" data-acao="ir" data-aba="despesas"><strong>${pendFixas.length} despesa${pendFixas.length > 1 ? "s" : ""} pendente${pendFixas.length > 1 ? "s" : ""}</strong><small>${esc(pendFixas.slice(0, 3).map((d) => d.descricao).join(", "))}${pendFixas.length > 3 ? "…" : ""}</small></div><span class="num">${brl(soma(pendFixas))}</span></div>` : ""}
      ${pendRec.map((r) => `<div class="linha"><div class="linha-info" data-acao="editar-renda" data-id="${r.id}"><strong>A receber: ${esc(r.descricao)}</strong><small>${esc(r.obs || "")}</small></div><span class="num">${brl(r.valor)}</span></div>`).join("")}
      ${!pendFixas.length && !pendRec.length ? vazio("Nada pendente 🎉") : ""}
    </div>
  </div>
  ${cartaoLimites}`;
}

// "vence hoje", "vence em 2 dias", "venceu há 3 dias"…
function textoVencimento(v) {
  const dd = v.vencimento.slice(8);
  const dias = (n) => `${n} ${n === 1 ? "dia" : "dias"}`;
  switch (v.situacao) {
    case "paga": return `paga · venc. dia ${dd}`;
    case "atrasada": return `venceu há ${dias(-v.dias)}`;
    case "vencida": return `venceu dia ${dd}`;
    case "hoje": return "vence hoje";
    case "em-breve": return v.dias === 1 ? "vence amanhã" : `vence em ${dias(v.dias)}`;
    default: return `vence dia ${dd}`;
  }
}

const mapaCorTipo = {};
function corTipo(t, i = 0) {
  if (t === "Fatura não detalhada") return "#b09a9c";
  const idx = aj().tipos.indexOf(t);
  if (idx >= 0) return CORES[idx % CORES.length];
  if (!mapaCorTipo[t]) mapaCorTipo[t] = CORES[(Object.keys(mapaCorTipo).length + 5 + i) % CORES.length];
  return mapaCorTipo[t];
}
// Ícone genérico de cartão (sem marca de banco) na cor escolhida para cada cartão
function iconeCartao(nome, classe = "") {
  const cor = corCartao(nome);
  return `<svg class="icone-cartao ${classe}" viewBox="0 0 32 22" aria-hidden="true"><rect width="32" height="22" rx="4" fill="${cor}"/><rect x="4" y="7" width="7" height="5.5" rx="1.2" fill="#fff" opacity=".85"/><rect x="4" y="16" width="14" height="2" rx="1" fill="#fff" opacity=".55"/><circle cx="24" cy="16.5" r="2.6" fill="#fff" opacity=".45"/><circle cx="27" cy="16.5" r="2.6" fill="#fff" opacity=".3"/></svg>`;
}
function corCartao(nome) {
  const escolhida = aj().coresCartoes[nome];
  if (escolhida) return escolhida;
  const lista = aj().cartoes;
  const i = lista.indexOf(nome);
  return CORES[(i >= 0 ? i : lista.length + nome.length) % CORES.length];
}

// ---------- Despesas fixas ----------
function telaDespesas(c) {
  const A = aj();
  const anterior = somaMes(S.mes, -1);
  const qtdAnterior = S.despesas.filter((d) => d.mes === anterior && d.recorrente !== false).length;
  const ehFixa = (d) => d.recorrente !== false;
  const filtro = S.filtroDesp || "todas";
  const visiveis = filtro === "cartoes" ? [] : c.fixas.filter((d) => filtro === "todas" || (filtro === "fixas" ? ehFixa(d) : !ehFixa(d)));
  const cats = [...A.categorias.map((x) => x.nome)];
  c.fixas.forEach((d) => { if (!cats.includes(d.categoria)) cats.push(d.categoria); });

  const grupos = cats.map((cat) => {
    const itens = visiveis.filter((d) => d.categoria === cat).sort((a, b) => (ehFixa(b) - ehFixa(a)) || ((b.valor || 0) - (a.valor || 0)));
    const extra = filtro === "todas" && cat === A.categoriaFaturas && c.totalCartoes ? `<div class="linha sutil"><div class="linha-info" data-acao="rolar-cartoes"><strong>Faturas de cartão</strong><small>detalhadas mais abaixo, em Cartões</small></div><span class="num">${brl(c.totalCartoes)}</span></div>` : "";
    if (!itens.length && !extra) return "";
    const totalGrupo = soma(itens) + (extra ? c.totalCartoes : 0);
    const parteGrupo = c.totalDespesas ? Math.round((totalGrupo / c.totalDespesas) * 100) : 0;
    return `<div class="cartao grupo-categoria" data-categoria="${esc(cat)}">
      <div class="cartao-titulo"><h3>${esc(cat || "Sem categoria")}</h3><span class="num">${brl(totalGrupo)}</span></div>
      <div class="trilho fino" title="${parteGrupo}% do mês"><div class="preench" style="width:${parteGrupo}%"></div></div>
      <p class="parte-grupo">${parteGrupo}% das despesas do mês</p>
      ${itens.map((d) => `<div class="linha">
        ${chipStatus(d.status, "status-fixa", d.id)}
        <div class="linha-info" data-acao="editar-fixa" data-id="${d.id}"><strong>${esc(d.descricao)}${d.foto ? ` <span class="tem-foto" title="Com comprovante">📷</span>` : ""}</strong><small>${esc(d.tipo || "")}${d.parcelas ? ` · parcela ${esc(d.parcelas)}` : ""}</small>${linhaObs(d.obs)}</div>
        <button class="tag-fixa ${ehFixa(d) ? "on" : ""}" data-acao="toggle-fixa" data-id="${d.id}" title="${ehFixa(d) ? "Fixa: repete todo mês. Toque para tornar avulsa" : "Avulsa: só este mês. Toque para tornar fixa"}">${ehFixa(d) ? "Fixa" : "Avulsa"}</button>
        <span class="num">${brl(d.valor)}</span></div>`).join("")}
      ${extra}
    </div>`;
  }).join("");

  const totFixas = soma(c.fixas.filter(ehFixa)), totAvulsas = soma(c.fixas.filter((d) => !ehFixa(d)));
  const pagos = soma(c.fixas.filter((d) => d.status === "Pago"));
  const chipF = (id, nome, v) => `<button class="chip ${filtro === id ? "ativo" : ""}" data-acao="filtro-desp" data-f="${id}">${nome} <b>${brlCurto(v)}</b></button>`;
  const contas = grupos || vazio(filtro === "todas" ? `Nenhuma conta lançada em ${rotuloMes(S.mes)}.` : `Nenhuma despesa ${filtro === "fixas" ? "fixa" : "avulsa"} em ${rotuloMes(S.mes)}.`, qtdAnterior && filtro !== "avulsas" ? `<button class="btn btn-primario" data-acao="copiar-fixas">Copiar ${qtdAnterior} despesas fixas de ${rotuloMes(anterior, true)}</button>` : "");
  return `
  <div class="cabecalho-tela">
    <div><h2>Despesas</h2><p class="sub">${brl(c.totalDespesas)} no mês · contas ${brl(c.totalFixas)} · cartões ${brl(c.totalCartoes)}</p></div>
    <div class="acoes">
      ${qtdAnterior && filtro !== "cartoes" ? `<button class="btn" data-acao="copiar-fixas">Copiar fixas de ${rotuloMes(anterior, true)}</button>` : ""}
      <button class="btn" data-acao="nova-fixa" data-fixa="0">+ Avulsa</button>
      <button class="btn" data-acao="nova-fixa" data-fixa="1">+ Fixa</button>
      <button class="btn btn-primario" data-acao="novo-cartao">+ Cartão</button>
    </div>
  </div>
  <div class="cartao resumo-despesas">
    <div class="resumo-despesas-topo">
      <div><span>Total do mês</span><strong class="num">${brl(c.totalDespesas)}</strong></div>
      <div class="resumo-despesas-partes"><span>Fixas <b class="num">${brl(totFixas)}</b></span><span>Avulsas <b class="num">${brl(totAvulsas)}</b></span><span>Cartões <b class="num">${brl(c.totalCartoes)}</b></span></div>
    </div>
    <div class="trilho"><div class="preench" style="width:${c.totalDespesas ? Math.round((totFixas / c.totalDespesas) * 100) : 0}%"></div></div>
    <small>${c.totalDespesas ? Math.round((totFixas / c.totalDespesas) * 100) : 0}% do mês são contas fixas · ${brl(pagos)} já pagos</small>
  </div>
  <div class="chips rolagem">${chipF("todas", "Todas", c.totalDespesas)}${chipF("fixas", "Fixas", totFixas)}${chipF("avulsas", "Avulsas", totAvulsas)}${chipF("cartoes", "Cartões", c.totalCartoes)}</div>
  ${campoBusca("Buscar por descrição, tipo, categoria ou cartão…")}
  ${filtro !== "cartoes" ? `<p class="dica"><b>Fixa</b> repete todo mês (entra no "copiar fixas"); <b>avulsa</b> é só deste mês. Toque na etiqueta para trocar, e no status para alternar <b>Pendente → Pago → Reservado</b>. Segure um lançamento para editar.</p>
  ${contas}` : ""}
  ${filtro === "todas" || filtro === "cartoes" ? secaoCartoes(c, filtro === "cartoes") : ""}`;
}

// ---------- Cartões ----------
function secaoCartoes(c, sozinha) {
  const filtro = S.filtroCartao;
  const chips = [`<button class="chip ${filtro === "todos" ? "ativo" : ""}" data-acao="filtro-cartao" data-cartao="todos">Todos <b>${brlCurto(c.totalCartoes)}</b></button>`]
    .concat(c.faturas.map((f) => `<button class="chip ${filtro === f.nome ? "ativo" : ""}" data-acao="filtro-cartao" data-cartao="${esc(f.nome)}">${iconeCartao(f.nome, "mini")}${esc(f.nome)} <b>${brlCurto(f.total)}</b></button>`)).join("");

  const pessoas = Object.entries(c.porPessoa).sort((a, b) => b[1] - a[1]).map(([p, v]) => `<span class="pill">${esc(p)}: <b class="num">${brl(v)}</b></span>`).join("");

  const blocos = c.faturas.filter((f) => filtro === "todos" || f.nome === filtro).map((f) => {
    const dif = f.informado != null ? f.informado - f.somaItens : 0;
    return `<div class="cartao">
      <div class="cartao-titulo cartao-fatura">
        <h3>${iconeCartao(f.nome, "grande")}${esc(f.nome)}</h3>
        <div class="fatura-dir"><span class="num grande">${brl(f.total)}</span>${chipStatus(f.status, "status-fatura", f.nome)}</div>
      </div>
      <div class="fatura-info">
        <span>Itens: <b class="num">${brl(f.somaItens)}</b></span>
        ${f.informado != null ? `<span>Fatura informada: <b class="num">${brl(f.informado)}</b>${Math.abs(dif) > 0.009 ? ` <em class="${dif > 0 ? "aviso-txt" : ""}">(${dif > 0 ? brl(dif) + " não detalhado" : brl(-dif) + " a mais nos itens"})</em>` : ""}</span>` : ""}
        <button class="link" data-acao="editar-fatura" data-cartao="${esc(f.nome)}">${f.informado != null ? "editar valor da fatura" : "informar valor da fatura"}</button>
      </div>
      ${f.itens.map((i) => `<div class="linha">
        <div class="linha-info" data-acao="editar-cartao" data-id="${i.id}"><strong>${esc(i.descricao)}${i.foto ? ` <span class="tem-foto" title="Com comprovante">📷</span>` : ""}</strong>
          <small>${(i.parcelaTotal || 1) > 1 ? `<span class="parc">${i.parcelaAtual}/${i.parcelaTotal}</span> ` : ""}${esc(i.tipo || "")} · ${esc(i.quem || "Casal")}</small>${linhaObs(i.obs)}</div>
        <span class="num">${brl(i.valor)}</span></div>`).join("") || `<p class="sub">Sem itens detalhados.</p>`}
    </div>`;
  }).join("");

  return `
  <div class="secao-titulo ${sozinha ? "sem-borda" : ""}" id="secao-cartoes">
    <div><h2>Cartões</h2><p class="sub">${brl(c.totalCartoes)} em faturas · ${c.itens.length} lançamentos</p></div>
    <button class="btn" data-acao="novo-cartao">+ Compra no cartão</button>
  </div>
  <div class="chips rolagem">${chips}</div>
  ${pessoas ? `<div class="pills">${pessoas}</div>` : ""}
  ${blocos || vazio(`Nenhuma compra no cartão em ${rotuloMes(S.mes)}.`, `<button class="btn btn-primario" data-acao="novo-cartao">Lançar compra</button>`)}`;
}

// ---------- Rendas ----------
function telaRendas(c) {
  const anterior = somaMes(S.mes, -1);
  const salAnt = S.rendas.filter((r) => r.mes === anterior && r.tipo !== "receber").length;
  return `
  <div class="cabecalho-tela">
    <div><h2>Rendas</h2><p class="sub">${brl(c.totalRendas)} no mês</p></div>
    <div class="acoes">
      <button class="btn" data-acao="nova-renda" data-tipo="receber">+ A receber</button>
      <button class="btn btn-primario" data-acao="nova-renda" data-tipo="salario">+ Salário</button>
    </div>
  </div>
  ${campoBusca("Buscar por descrição ou pessoa…")}
  <p class="dica">Segure um lançamento para editar.</p>
  <div class="cartao resumo-despesas">
    <div class="resumo-despesas-topo">
      <div><span>Total do mês</span><strong class="num">${brl(c.totalRendas)}</strong></div>
      <div class="resumo-despesas-partes"><span>Salários <b class="num">${brl(soma(c.salarios))}</b></span><span>A receber <b class="num">${brl(soma(c.receber))}</b></span><span>Pendente <b class="num">${brl(c.receberPendente)}</b></span></div>
    </div>
    <div class="trilho"><div class="preench" style="width:${c.totalRendas ? Math.round((soma(c.salarios) / c.totalRendas) * 100) : 0}%"></div></div>
    <small>${c.totalRendas ? Math.round((soma(c.salarios) / c.totalRendas) * 100) : 0}% da renda do mês já é salário · ${c.receberPendente ? `${brl(c.receberPendente)} ainda a receber` : "nada pendente para receber"}</small>
  </div>
  <div class="grade-2">
    <div class="cartao">
      <div class="cartao-titulo"><h3>Salários e entradas</h3><span class="num">${brl(soma(c.salarios))}</span></div>
      ${c.salarios.map((r) => `<div class="linha"><span class="avatar-pessoa" style="background:${(r.pessoa || "") === "Duda" ? "var(--reservado-fundo)" : "var(--marca-suave)"};color:${(r.pessoa || "") === "Duda" ? "var(--reservado)" : "var(--marca-forte)"}">${esc(String(r.pessoa || "?").slice(0, 2).toUpperCase())}</span><div class="linha-info" data-acao="editar-renda" data-id="${r.id}"><strong>${esc(r.descricao)}</strong><small>${esc(r.pessoa || "")}</small>${linhaObs(r.obs)}</div><span class="num">${brl(r.valor)}</span></div>`).join("")
        || vazio("Nenhum salário lançado.", salAnt ? `<button class="btn" data-acao="copiar-salarios">Copiar de ${rotuloMes(anterior, true)}</button>` : "")}
    </div>
    <div class="cartao">
      <div class="cartao-titulo"><h3>A receber de alguém</h3><span class="num">${brl(soma(c.receber))}</span></div>
      ${c.receber.length ? `<div class="trilho" style="margin:2px 0 6px"><div class="preench" style="width:${soma(c.receber) ? Math.round(((soma(c.receber) - c.receberPendente) / soma(c.receber)) * 100) : 0}%"></div></div><p class="dica">Marque quando o dinheiro entrar. Recebido ${brl(soma(c.receber) - c.receberPendente)} de ${brl(soma(c.receber))} · pendente <b class="num">${brl(c.receberPendente)}</b></p>` : ""}
      ${c.receber.map((r) => `<div class="linha">
        <button class="check ${r.recebido ? "on" : ""}" data-acao="toggle-recebido" data-id="${r.id}" aria-label="${r.recebido ? "Recebido" : "Marcar como recebido"}">${r.recebido ? "✓" : ""}</button>
        <div class="linha-info" data-acao="editar-renda" data-id="${r.id}"><strong class="${r.recebido ? "riscado" : ""}">${esc(r.descricao)}</strong><small>${r.recebido ? "recebido" : "pendente"}</small>${linhaObs(r.obs)}</div>
        <span class="num">${brl(r.valor)}</span></div>`).join("") || vazio("Ninguém te deve nada este mês.")}
    </div>
  </div>`;
}

// ---------- Sobras: histórico, próximos meses e metas ----------
const sinalBRL = (v) => (v > 0.004 ? "+" : "") + brl(v);
const num1 = (n) => n.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
const SUBS_SOBRAS = [["historico", "Histórico"], ["projecao", "Próximos meses"], ["metas", "Metas"], ["patrimonio", "Patrimônio"]];
const dadosApp = () => ({ despesas: S.despesas, cartoes: S.cartoes, rendas: S.rendas, faturas: S.faturas, metas: S.metas, aportes: S.aportes });

function telaSobras() {
  const sub = SUBS_SOBRAS.some(([id]) => id === S.subSobras) ? S.subSobras : "historico";
  const subtitulo = {
    historico: `Soma do que sobrou ao final de cada mês · até ${rotuloMes(mesHoje())}`,
    projecao: "O que já está comprometido e a sobra estimada",
    metas: "Para onde vai a sobra: reserva e objetivos",
    patrimonio: "O que vocês já juntaram: contas e investimentos"
  }[sub];
  const abas = `<div class="chips rolagem">${SUBS_SOBRAS.map(([id, nome]) => `<button class="chip ${sub === id ? "ativo" : ""}" data-acao="sub-sobras" data-sub="${id}">${nome}</button>`).join("")}</div>`;
  const corpo = sub === "projecao" ? corpoProjecao() : sub === "metas" ? corpoMetas() : sub === "patrimonio" ? corpoPatrimonio() : corpoHistorico();
  return `<div class="cabecalho-tela"><div><h2>Sobras</h2><p class="sub">${subtitulo}</p></div></div>${abas}${corpo}`;
}

// --- Histórico: sobra de cada mês e acumulado
function corpoHistorico() {
  const { anos, ano, noPeriodo, ativos, total } = calcularSobras(dadosApp(), aj(), mesHoje(), S.anoSobras);
  const chips = anos.length > 1
    ? `<div class="chips rolagem">${["todos", ...anos].map((a) => `<button class="chip ${ano === a ? "ativo" : ""}" data-acao="ano-sobras" data-ano="${a}">${a === "todos" ? "Tudo" : a}</button>`).join("")}</div>`
    : "";

  if (!noPeriodo.some((x) => !x.vazio)) {
    return vazio("Ainda não há meses com rendas ou despesas lançadas.", `<button class="btn btn-primario" data-acao="ir" data-aba="resumo">Ir para o Resumo</button>`);
  }

  const media = ativos.length ? total / ativos.length : 0;
  const azul = ativos.filter((x) => x.sobra >= 0).length;
  const melhor = ativos.length > 1 ? ativos.reduce((a, b) => (b.sobra > a.sobra ? b : a)) : null;
  const pior = ativos.length > 1 ? ativos.reduce((a, b) => (b.sobra < a.sobra ? b : a)) : null;
  const pills = melhor && pior ? `<div class="pills">
    <span class="pill">Melhor mês: <b>${rotuloMes(melhor.mes, true)}</b> <b class="num">${sinalBRL(melhor.sobra)}</b></span>
    <span class="pill">Pior mês: <b>${rotuloMes(pior.mes, true)}</b> <b class="num">${sinalBRL(pior.sobra)}</b></span>
  </div>` : "";

  const linhas = [...noPeriodo].reverse().map((x) => {
    const cls = x.sobra < -0.004 ? "neg" : x.sobra > 0.004 ? "pos" : "";
    const tag = x.previsto ? `<span class="tag-mes">previsto</span>` : x.atual ? `<span class="tag-mes atual">em andamento</span>` : "";
    return `<button type="button" class="linha-sobra ${x.previsto ? "previsto" : ""}" data-acao="ir-mes" data-mes="${x.mes}" title="Abrir ${esc(rotuloMes(x.mes))} no Resumo">
      <span class="ls-mes"><strong>${esc(rotuloMes(x.mes))}</strong><small>${x.vazio ? "sem lançamentos" : `Rendas ${brlCurto(x.rendas)} · Desp. ${brlCurto(x.despesas)}`}</small>${tag}</span>
      <span class="num ls-sobra ${cls}">${x.vazio ? "—" : sinalBRL(x.sobra)}</span>
      <span class="num ls-acum ${!x.previsto && x.acumulado < -0.004 ? "neg" : ""}">${x.previsto ? "—" : brl(x.acumulado)}</span>
    </button>`;
  }).join("");

  const rotuloTotal = ano === "todos" ? "Total acumulado" : `Acumulado em ${ano}`;
  const desde = ativos.length ? `${ativos.length} ${ativos.length === 1 ? "mês" : "meses"} · desde ${rotuloMes(ativos[0].mes, true)}` : "&nbsp;";

  return `
  ${chips}
  <div class="kpis">
    <div class="kpi"><span>Média por mês</span><strong class="num">${brl(media)}</strong><small>${media < 0 ? "faltou em média" : "sobra média"}</small></div>
    <div class="kpi"><span>Meses no azul</span><strong class="num">${azul} de ${ativos.length}</strong><small>${ativos.length ? Math.round((azul / ativos.length) * 100) + "% dos meses" : "&nbsp;"}</small></div>
    <div class="kpi ${total < 0 ? "negativo" : "positivo"}"><span>${rotuloTotal}</span><strong class="num">${brl(total)}</strong><small>${desde}</small></div>
  </div>
  ${pills}
  <div id="sem-chart" class="aviso" hidden>Não foi possível carregar a biblioteca de gráficos (sem internet?). A lista abaixo continua disponível.</div>
  <div class="cartao" id="cartao-g-sobras"><div class="cartao-titulo"><h3>Sobra do mês e acumulado</h3></div><div class="caixa-grafico alto"><canvas id="g-sobras"></canvas></div></div>
  <div class="cartao">
    <div class="cartao-titulo"><h3>Mês a mês</h3><small>toque para abrir o mês</small></div>
    <div class="lista-sobras">
      <div class="linha-sobra cab"><span>Mês</span><span>Sobra do mês</span><span>Acumulado</span></div>
      ${linhas}
    </div>
    <p class="dica">Sobra = rendas − despesas do mês (o mesmo cálculo do Resumo, incluindo valores ainda a receber). Meses futuros aparecem como previsão e não entram na soma.</p>
  </div>`;
}

// --- Próximos meses: comprometimento futuro e sobra projetada
function corpoProjecao() {
  const h = S.horizonte === 12 ? 12 : 6;
  const P = projetarMeses(dadosApp(), aj(), mesHoje(), h);
  if (P.vazio) return vazio("Lance salários e despesas fixas em algum mês para ver a projeção dos próximos.", `<button class="btn btn-primario" data-acao="ir" data-aba="resumo">Ir para o Resumo</button>`);

  const chips = `<div class="chips">${[6, 12].map((n) => `<button class="chip ${h === n ? "ativo" : ""}" data-acao="horizonte" data-n="${n}">${n} meses</button>`).join("")}</div>`;
  const queda = P.maiorQueda
    ? `<div class="pills"><span class="pill">Em <b>${rotuloMes(P.maiorQueda.mes, true)}</b> as parcelas caem de <b class="num">${brl(P.maiorQueda.de)}</b> para <b class="num">${brl(P.maiorQueda.para)}</b></span></div>` : "";
  const linhas = P.meses.map((m) => {
    const cls = m.sobra < -0.004 ? "neg" : m.sobra > 0.004 ? "pos" : "";
    const tags = `${m.alto ? `<span class="tag-mes alto">comprometimento alto</span>` : ""}${m.estimado ? "" : `<span class="tag-mes ok">já lançado</span>`}`;
    return `<div class="linha-sobra estatica">
      <span class="ls-mes"><strong>${esc(rotuloMes(m.mes))}</strong><small>Fixas ${brlCurto(m.fixas)} · Parcelas ${brlCurto(m.parcelas)} · À vista ~${brlCurto(m.avista)}</small>${tags}</span>
      <span class="ls-dir"><b class="num">${brl(m.comprometido)}</b><small>${m.pctComprometido === null ? "sem renda" : Math.round(m.pctComprometido * 100) + "% da renda"}</small></span>
      <span class="num ls-sobra ${cls}">${sinalBRL(m.sobra)}</span>
    </div>`;
  }).join("");

  return `
  ${chips}
  <div class="kpis">
    <div class="kpi"><span>Parcelas já lançadas</span><strong class="num">${brl(P.parcelasTotal)}</strong><small>nos próximos ${h} meses</small></div>
    <div class="kpi"><span>Última parcela</span><strong class="num">${P.ultimoMesParcelas ? rotuloMes(P.ultimoMesParcelas, true) : "—"}</strong><small>${P.ultimoMesParcelas ? "depois dela o cartão alivia" : "nenhuma parcela futura"}</small></div>
    <div class="kpi ${P.sobraMedia < 0 ? "negativo" : "positivo"}"><span>Sobra projetada</span><strong class="num">${brl(P.sobraMedia)}</strong><small>média por mês · estimativa</small></div>
  </div>
  ${queda}
  <div class="cartao">
    <div class="cartao-titulo"><h3>Mês a mês</h3><small>estimativa</small></div>
    <div class="lista-sobras">
      <div class="linha-sobra cab"><span>Mês</span><span>Comprometido</span><span>Sobra estimada</span></div>
      ${linhas}
    </div>
    <p class="dica"><b>Comprometido</b> = despesas fixas + parcelas de cartão já lançadas. Fixas e salários repetem ${rotuloMes(P.ref)} (parcelas como "10/60" vão acabando). Para o cartão à vista, usa a média dos últimos 3 meses. Acima de ${Math.round(LIMITE_COMPROMETIMENTO * 100)}% da renda aparece como "alto". Gastos avulsos futuros não estão incluídos — é uma estimativa, não uma promessa.</p>
  </div>`;
}

// --- Metas: reserva de emergência e objetivos
function corpoMetas() {
  const dados = dadosApp(), A = aj(), hoje = mesHoje();
  const base = mediaEssencial(dados, A, hoje);
  const M = calcularMetas(S.metas, S.aportes, base, hoje);
  const sobras = calcularSobras(dados, A, hoje, "todos");
  const semDestino = subtrair(sobras.total, M.aportesDaSobra);
  const reserva = M.itens.find((m) => m.tipo === "reserva");

  const kpis = `<div class="kpis">
    <div class="kpi"><span>Guardado nas metas</span><strong class="num">${brl(M.totalGuardado)}</strong><small>${M.itens.length} ${M.itens.length === 1 ? "meta" : "metas"}</small></div>
    <div class="kpi"><span>Reserva de emergência</span><strong class="num">${reserva && reserva.cobertura !== null ? num1(reserva.cobertura) + " meses" : "—"}</strong><small>${reserva ? `de ${reserva.meses || 6} planejados` : "ainda não criada"}</small></div>
    <div class="kpi ${semDestino < 0 ? "negativo" : "positivo"}"><span>${semDestino < 0 ? "Guardado além das sobras" : "Sobra sem destino"}</span><strong class="num">${brl(Math.abs(semDestino))}</strong><small>sobras ${brlCurto(sobras.total)} − guardado ${brlCurto(M.aportesDaSobra)}</small></div>
  </div>`;

  if (!M.itens.length) {
    return `${kpis}
    <div class="cartao destaque-vazio">
      <h3>Dê um destino para a sobra</h3>
      <p>Sobra que não vira meta costuma virar gasto. Crie uma <b>reserva de emergência</b> (o app calcula o alvo a partir das suas despesas essenciais) ou um <b>objetivo</b> com valor e prazo — viagem, entrada, troca de carro.</p>
      <div class="acoes"><button class="btn btn-primario" data-acao="nova-meta" data-tipo="reserva">Criar reserva de emergência</button><button class="btn" data-acao="nova-meta" data-tipo="meta">Criar objetivo</button></div>
    </div>`;
  }

  const cartaoMeta = (m) => {
    const tag = { concluida: ["concluída", "ok"], atrasada: ["prazo vencido", "alto"], atencao: ["prazo em risco", "alto"] }[m.status];
    const info = [];
    if (m.tipo === "reserva") {
      info.push(base.valor > 0
        ? `Alvo = ${m.meses || 6} meses × ${brl(base.valor)} (média ${base.base === "essencial" ? "das despesas essenciais" : "das despesas"} dos últimos meses)`
        : "Lance despesas essenciais em meses anteriores para o app calcular o alvo");
      if (m.cobertura !== null) info.push(`Cobre <b>${num1(m.cobertura)}</b> ${m.cobertura === 1 ? "mês" : "meses"} de despesas essenciais`);
    }
    if (m.faltante > 0 && m.alvo > 0) {
      info.push(`Faltam <b>${brl(m.faltante)}</b>`);
      if (m.necessarioMes) info.push(`Para chegar em ${rotuloMes(m.prazo, true)}: <b>${brl(m.necessarioMes)}</b> por mês`);
      info.push(m.ritmo > 0 ? `Ritmo atual: ${brl(m.ritmo)}/mês${m.previsao ? ` → previsão ${rotuloMes(m.previsao, true)}` : ""}` : "Nenhum aporte nos últimos 3 meses");
    }
    const ultimos = m.aportes.slice(0, 3).map((a) => `<button type="button" class="aporte" data-acao="editar-aporte" data-id="${esc(a.id)}">${rotuloMes(a.mes, true)} · ${brl(a.valor)}${a.origem === "orcamento" ? " · orçamento" : ""}</button>`).join("");
    return `<div class="cartao meta">
      <div class="cartao-titulo"><h3>${esc(m.nome)}</h3>${tag ? `<span class="tag-mes ${tag[1]}">${tag[0]}</span>` : ""}<button class="link" data-acao="editar-meta" data-id="${esc(m.id)}">editar</button></div>
      <div class="meta-valores"><strong class="num">${brl(m.guardado)}</strong><span>${m.alvo > 0 ? `de ${brl(m.alvo)} · ${Math.round(m.pct * 100)}%` : "alvo ainda não definido"}</span></div>
      <div class="trilho"><div class="preench ${m.status === "concluida" ? "completo" : ""}" style="width:${m.pct * 100}%"></div></div>
      ${info.length ? `<ul class="meta-info">${info.map((l) => `<li>${l}</li>`).join("")}</ul>` : ""}
      ${ultimos ? `<div class="aportes">${ultimos}</div>` : ""}
      <button class="btn btn-primario" data-acao="novo-aporte" data-id="${esc(m.id)}">Guardei</button>
    </div>`;
  };

  const gruposPessoa = ["JP", "Duda", "Casal"]
    .map((pessoa) => [pessoa, M.itens.filter((m) => (m.pessoa || "Casal") === pessoa)])
    .filter(([, lista]) => lista.length);
  const avatarPessoa = (pessoa) => `<span class="avatar-pessoa" style="background:${pessoa === "Duda" ? "var(--reservado-fundo)" : "var(--marca-suave)"};color:${pessoa === "Duda" ? "var(--reservado)" : "var(--marca-forte)"}">${esc(String(pessoa).slice(0, 2).toUpperCase())}</span>`;
  const metasHtml = gruposPessoa.map(([pessoa, lista]) => `<h3 class="titulo-grupo">${pessoa === "Casal" ? "Do casal" : avatarPessoa(pessoa) + " " + esc(pessoa)}</h3>${lista.map(cartaoMeta).join("")}`).join("");
  return `${kpis}
  ${metasHtml}
  <div class="acoes"><button class="btn" data-acao="nova-meta" data-tipo="meta">Nova meta</button>${reserva ? "" : `<button class="btn" data-acao="nova-meta" data-tipo="reserva">Criar reserva de emergência</button>`}</div>
  <p class="dica">"Guardei" registra quanto você realmente separou. Se o dinheiro já estava no orçamento (categoria Guardado), marque essa origem e ele não é descontado da sobra.</p>`;
}

// --- Patrimônio: contas e investimentos, total, divisão e evolução
function corpoPatrimonio() {
  const contas = S.patrimonio || [];
  if (!contas.length) {
    return `<div class="cartao destaque-vazio">
      <h3>Comecem o patrimônio</h3>
      <p>Cadastrem as contas e os investimentos com o valor atual — conta corrente, poupança, Tesouro, CDB… O app mostra o total do casal e guarda a evolução mês a mês, para vocês verem o patrimônio crescer com as sobras.</p>
      <div class="acoes"><button class="btn btn-primario" data-acao="nova-conta">Adicionar conta ou investimento</button></div>
    </div>`;
  }
  const hoje = mesHoje();
  const total = totalPatrimonio(contas);
  const ev = evolucaoPatrimonio(contas, hoje);
  const variacao = ev.length >= 2 ? ev[ev.length - 1].total - ev[ev.length - 2].total : null;
  const sobraMes = calcMes(hoje).sobra;
  const porTipo = totaisPorTipo(contas);
  const ultimos = ev.slice(-6);
  const maxEv = Math.max(...ultimos.map((e) => e.total), 1);
  const barras = ultimos.map((e) => `<div class="col-evolucao"><b>${brlCurto(e.total)}</b><i style="height:${Math.max(4, (e.total / maxEv) * 100)}%"></i><span>${rotuloMes(e.mes, true)}</span></div>`).join("");
  const coresTipo = { Conta: "#b85c6e", Investimento: "#8b6fd8", Reserva: "#7a9a72" };
  const faixas = TIPOS_CONTA.filter((tipo) => (porTipo[tipo] || 0) > 0);
  const barraDivisao = `<div class="barra-fluxo">${faixas.map((tipo) => `<i style="width:${((porTipo[tipo] / total) * 100).toFixed(1)}%;background:${coresTipo[tipo]}"></i>`).join("")}</div>`;
  // A reserva liga com a meta de reserva: mostra o alvo e o quanto já foi guardado nela.
  const dados = dadosApp(), A = aj();
  const base = mediaEssencial(dados, A, hoje);
  const reserva = calcularMetas(S.metas, S.aportes, base, hoje).itens.find((m) => m.tipo === "reserva");
  const iconeTipo = { Conta: "🏦", Investimento: "📈", Reserva: "🛟" };
  const dataAtualizacao = (c) => c.atualizadoEm ? `${c.atualizadoEm.slice(8)}/${c.atualizadoEm.slice(5, 7)}` : "sem data";
  return `
  <div class="patrimonio-hero">
    <span>Patrimônio do casal</span>
    <strong class="num">${brl(total)}</strong>
    <small>${variacao === null ? "primeiro mês registrado" : `${variacao >= 0 ? "+" : "−"} ${brl(Math.abs(variacao))} desde ${rotuloMes(somaMes(hoje, -1), true)}`}</small>
  </div>
  <div class="cartao"><div class="cartao-titulo"><h3>Evolução</h3><small>total no fim de cada mês</small></div>
    <div class="evolucao">${barras}</div>
    <p class="dica">Sobra de ${rotuloMes(hoje)}: <b>${brl(sobraMes)}</b> — ao guardar a sobra numa conta, o patrimônio cresce aqui.</p>
  </div>
  <div class="cartao"><div class="cartao-titulo"><h3>Onde está o dinheiro</h3></div>
    ${barraDivisao}
    ${faixas.map((tipo) => `<div class="linha"><span class="ponto" style="background:${coresTipo[tipo]}"></span><div class="linha-info"><strong>${tipo === "Conta" ? "Contas" : tipo === "Investimento" ? "Investimentos" : "Reserva de emergência"}</strong><small>${tipo === "Reserva" && reserva ? `meta de reserva: ${brl(reserva.guardado)} de ${brl(reserva.alvo)}` : `${Math.round((porTipo[tipo] / total) * 100)}% do patrimônio`}</small></div><span class="num">${brl(porTipo[tipo])}</span></div>`).join("")}
  </div>
  <div class="cartao"><div class="cartao-titulo"><h3>Contas e investimentos</h3></div>
    ${contas.map((c) => `<div class="linha"><span class="conta-icone">${iconeTipo[c.tipo] || "🏦"}</span><div class="linha-info" data-acao="editar-conta" data-id="${esc(c.id)}"><strong>${esc(c.nome)}</strong><small>${esc(c.tipo)} · atualizado em ${dataAtualizacao(c)}</small></div><span class="num">${brl(c.valor)}</span></div>`).join("")}
    <div class="acoes"><button class="btn btn-primario" data-acao="nova-conta">+ Adicionar conta ou investimento</button></div>
  </div>`;
}

function formConta(item) {
  const i = item || { tipo: "Conta" };
  const html = `<h2>${item ? "Editar conta" : "Nova conta ou investimento"}</h2>
  <label class="campo"><span>Nome</span><input name="nome" required value="${esc(i.nome || "")}" placeholder="ex.: Conta corrente Itaú, Tesouro Direto" autocomplete="off"></label>
  <label class="campo"><span>Tipo</span><select name="tipo">${opcoes(TIPOS_CONTA, i.tipo || "Conta")}</select></label>
  <label class="campo"><span>Valor atual</span><input name="valor" inputmode="decimal" required value="${valorBR(i.valor)}" placeholder="0,00"></label>
  <p class="dica">Ao salvar, o valor deste mês fica registrado — é assim que a evolução mês a mês é montada.</p>
  ${rodapeModal(Boolean(item))}`;
  abrirModal(html, async (d, botao, form) => {
    if (botao === "excluir") {
      if (!confirm(`Excluir "${item.nome}" e seu histórico?`)) return false;
      return tentar(() => store.remover("patrimonio", item.id), "Excluída");
    }
    if (!d.nome.trim()) { toast("Dê um nome"); return false; }
    const valor = lerValor(form); if (valor === null) return false;
    const conta = { ...registrarValor(item, { nome: d.nome.trim(), tipo: d.tipo, valor }, mesHoje()), atualizadoEm: hojeISO() };
    if (item) await tentar(() => store.atualizar("patrimonio", item.id, conta), "Atualizada");
    else await tentar(() => store.adicionar("patrimonio", conta), "Adicionada");
  });
}

async function desenharSobras() {
  if (S.subSobras !== "historico" || !document.getElementById("g-sobras")) return;
  let Chart;
  try { Chart = await carregarChart(); } catch {
    const a = $("#sem-chart"); if (a) a.hidden = false;
    const card = $("#cartao-g-sobras"); if (card) card.hidden = true;
    return;
  }
  if (S.aba !== "sobras") return;
  destruirGraficos();
  const el = document.getElementById("g-sobras");
  if (!el) return;
  const css = configurarChart(Chart);
  const { reais } = calcularSobras(dadosApp(), aj(), mesHoje(), S.anoSobras);
  const labels = reais.map((x) => rotuloMes(x.mes, true));
  S.graficos.push(new Chart(el, {
    type: "bar",
    data: {
      labels,
      datasets: [
        { type: "bar", label: "Sobra do mês", data: reais.map((x) => x.sobra), backgroundColor: reais.map((x) => (x.sobra >= 0 ? "#2a9d8f" : "#e5484d")), borderRadius: 4, order: 2 },
        { type: "line", label: "Acumulado", data: reais.map((x) => x.acumulado), borderColor: css.getPropertyValue("--texto").trim(), backgroundColor: css.getPropertyValue("--texto").trim(), tension: 0.3, pointRadius: 3, order: 1 }
      ]
    },
    options: {
      maintainAspectRatio: false,
      scales: { y: { ticks: { callback: (v) => brlCurto(v) } } },
      plugins: { tooltip: { mode: "index", intersect: false, callbacks: { label: (ctx) => `${ctx.dataset.label}: ${brl(ctx.parsed.y)}` } } }
    }
  }));
}


// ---------- Relatórios ----------
function anosComDados() {
  const anos = [...new Set([...S.despesas, ...S.cartoes, ...S.rendas, ...S.faturas].map((x) => (x.mes || "").slice(0, 4)).filter(Boolean))].sort();
  if (!anos.includes(String(S.anoRel))) anos.push(String(S.anoRel));
  return anos.sort();
}
function telaRelatorios() {
  const dados = dadosApp(), A = aj();
  const ano = S.anoRel;
  const anual = resumoAnual(dados, A, ano);
  const comp = compararAnos(dados, A, ano);
  const r = resumoMensal(dados, A, S.mes);
  const ev = evolucaoMetas(S.metas, S.aportes, mesHoje());
  const anos = anosComDados();
  const varMes = (v) => (v === null ? "—" : `<span class="var ${v > 0 ? "var-pos" : v < 0 ? "var-neg" : ""}">${v > 0 ? "+" : ""}${brl(v)}</span>`);
  const linhasAno = anual.meses.map((m) => {
    const ant = comp.porMes.find((x) => x.mes === m.mes);
    const cls = m.sobra < -0.004 ? "neg" : m.sobra > 0.004 ? "pos" : "";
    return `<div class="linha-sobra estatica">
      <span class="ls-mes"><strong>${esc(rotuloMes(m.mes))}</strong><small>${m.vazio ? "sem lançamentos" : `Rendas ${brlCurto(m.rendas)} · Desp. ${brlCurto(m.despesas)}`}</small></span>
      <span class="ls-dir"><b class="num">${brl(m.rendas)}</b><small>vs ${brl(ant.rendasAnterior)} em ${ano - 1}</small></span>
      <span class="num ls-sobra ${cls}">${m.vazio ? "—" : sinalBRL(m.sobra)}</span>
      <span class="num ls-acum">${m.vazio && m.acumulado === 0 ? "—" : brl(m.acumulado)}</span>
    </div>`;
  }).join("");
  const maiores = r.maioresDespesas.map((d, i) => `<div class="linha"><span class="rank">${i + 1}</span><div class="linha-info"><strong>${esc(d.descricao)}</strong><small>${esc(d.tipo || d.categoria || "")} · ${esc(rotuloMes(S.mes, true))}</small></div><span class="num">${brl(d.valor)}</span></div>`).join("");
  return `
  <div class="cabecalho-tela">
    <div><h2>Relatórios</h2><p class="sub">Resumo de ${rotuloMes(S.mes)} e comparativo de ${ano} com ${ano - 1}</p></div>
    <div class="acoes">
      <button class="btn" data-acao="exportar-lancamentos-mes">CSV do mês</button>
      <button class="btn" data-acao="exportar-lancamentos-ano">CSV do ano</button>
      <button class="btn" data-acao="exportar-anual">CSV anual</button>
      <button class="btn btn-primario" data-acao="imprimir-relatorio">Salvar em PDF</button>
    </div>
  </div>
  <p class="dica">O PDF é gerado pela impressão do navegador: na janela de impressão, escolha “Salvar como PDF”. Os CSVs abrem direto no Excel, com separador “;” e decimal “,”.</p>
  <div class="chips rolagem">${anos.map((a) => `<button class="chip ${Number(a) === ano ? "ativo" : ""}" data-acao="ano-relatorio" data-ano="${a}">${a}</button>`).join("")}</div>
  <div class="kpis">
    <div class="kpi"><span>Rendas em ${ano}</span><strong class="num">${brl(anual.totalRendas)}</strong><small>média ${brl(anual.mediaRendas)}/mês · ${anual.ativos} meses com dados</small></div>
    <div class="kpi"><span>Despesas em ${ano}</span><strong class="num">${brl(anual.totalDespesas)}</strong><small>média ${brl(anual.mediaDespesas)}/mês</small></div>
    <div class="kpi ${anual.totalSobra < 0 ? "negativo" : "positivo"}"><span>Sobra em ${ano}</span><strong class="num">${brl(anual.totalSobra)}</strong><small>${anual.mesesNoAzul} de ${anual.ativos} meses no azul · melhor ${anual.melhor ? rotuloMes(anual.melhor.mes, true) : "—"}</small></div>
  </div>
  <div id="sem-chart" class="aviso" hidden>Não foi possível carregar a biblioteca de gráficos (sem internet?). As tabelas abaixo continuam disponíveis.</div>
  <div class="cartao"><div class="cartao-titulo"><h3>Rendas × despesas em ${ano}</h3><small>comparado com ${ano - 1} na tabela</small></div><div class="caixa-grafico alto"><canvas id="g-relatorio-ano"></canvas></div></div>
  ${ev.length ? `<div class="cartao"><div class="cartao-titulo"><h3>Guardado nas metas</h3><small>acumulado · ${brl(ev[ev.length - 1].acumulado)}</small></div><div class="caixa-grafico"><canvas id="g-metas-evolucao"></canvas></div></div>` : ""}
  <div class="grade-2">
    <div class="cartao">
      <div class="cartao-titulo"><h3>${rotuloMes(S.mes)}</h3><button class="link" data-acao="exportar-relatorio-mes">baixar CSV do mês</button></div>
      <div class="kpis" style="margin:0 0 8px">
        <div class="kpi"><span>Rendas</span><strong class="num">${brl(r.totalRendas)}</strong><small>vs mês anterior ${varMes(r.variacaoMesAnterior.rendas)} · vs ${ano - 1} ${varMes(r.variacaoAnoAnterior.rendas)}</small></div>
        <div class="kpi"><span>Despesas</span><strong class="num">${brl(r.totalDespesas)}</strong><small>vs mês anterior ${varMes(r.variacaoMesAnterior.despesas)} · vs ${ano - 1} ${varMes(r.variacaoAnoAnterior.despesas)}</small></div>
        <div class="kpi ${r.sobra < 0 ? "negativo" : "positivo"}"><span>Sobra</span><strong class="num">${brl(r.sobra)}</strong><small>vs mês anterior ${varMes(r.variacaoMesAnterior.sobra)} · vs ${ano - 1} ${varMes(r.variacaoAnoAnterior.sobra)}</small></div>
      </div>
      ${r.porCategoria.map((p) => `<div class="barra-cat"><div class="barra-topo"><span>${esc(p.nome)}</span><span class="num">${brl(p.real)} <small>/ ${brl(p.ideal)}</small></span></div><div class="trilho"><div class="preench ${p.ideal > 0 && p.real > p.ideal ? "estouro" : ""}" style="width:${p.ideal > 0 ? Math.min((p.real / p.ideal) * 100, 100) : 0}%"></div></div></div>`).join("")}
    </div>
    <div class="cartao">
      <div class="cartao-titulo"><h3>Maiores despesas de ${rotuloMes(S.mes, true)}</h3></div>
      ${maiores || vazio("Nenhuma despesa neste mês.")}
      <div class="cartao-titulo" style="margin-top:12px"><h3>Por pessoa (cartão)</h3></div>
      ${(() => { const tot = Object.values(r.porPessoa).reduce((s, v) => s + v, 0); return Object.entries(r.porPessoa).sort((a, b) => b[1] - a[1]).map(([p, v]) => `<div class="linha"><span class="avatar-pessoa" style="background:${p === "Duda" ? "var(--reservado-fundo)" : "var(--marca-suave)"};color:${p === "Duda" ? "var(--reservado)" : "var(--marca-forte)"}">${esc(String(p).slice(0, 2).toUpperCase())}</span><div class="linha-info"><strong>${esc(p)}</strong><small>${tot ? Math.round((v / tot) * 100) : 0}% do gasto no cartão</small></div><span class="num">${brl(v)}</span></div>`).join(""); })() || vazio("Sem gastos no cartão.")}
    </div>
  </div>
  <div class="cartao">
    <div class="cartao-titulo"><h3>Mês a mês em ${ano}</h3><small>rendas do ano anterior entre parênteses na coluna do meio</small></div>
    <div class="lista-sobras">
      <div class="linha-sobra cab"><span>Mês</span><span>Rendas</span><span>Sobra</span><span>Acumulado</span></div>
      ${linhasAno}
    </div>
    <p class="dica">Sobra = rendas − despesas, o mesmo cálculo do Resumo. O acumulado recomeça em janeiro de cada ano.</p>
  </div>`;
}

// ---------- Acerto de contas ----------
function telaAcerto() {
  const dados = dadosApp(), A = aj();
  const a = calcularAcerto(dados, A, S.mes, S.acertos);
  const hist = historicoAcertos(dados, A, S.acertos).filter((h) => h.mes !== S.mes);
  const [p1, p2] = a.pessoas;
  const detalhe = (p) => {
    const d = a.detalhe[p];
    const partes = [`fixas ${brl(d.fixas)}`, `cartão próprio ${brl(d.cartaoProprio)}`, `Casal ${brl(d.casal)}`];
    if (d.naoDetalhada) partes.push(`fatura não detalhada ${brl(d.naoDetalhada)}`);
    return `<div class="linha"><span class="avatar-pessoa" style="background:${p === p1 ? "var(--marca-suave)" : "var(--reservado-fundo)"};color:${p === p1 ? "var(--marca-forte)" : "var(--reservado)"}">${esc(p.slice(0, 2).toUpperCase())}</span><div class="linha-info"><strong>${esc(p)}</strong><small>${partes.join(" · ")}</small></div><span class="num">${brl(a.gasto[p])}</span></div>`;
  };
  const frase = a.valor === 0
    ? `Tudo certo em ${rotuloMes(S.mes)} — cada um gastou ${brl(a.parteJusta[p1])}, a metade do total de ${brl(a.total)}.`
    : a.acertado
      ? `${a.devedor} já acertou ${brl(a.valor)} com ${a.credor} em ${rotuloMes(S.mes)}.`
      : `${a.devedor} gastou mais e deve ${brl(a.restante)} para ${a.credor}.`;
  const registros = a.acertos.map((r) => `<div class="linha"><div class="linha-info"><strong>${esc(r.de)} → ${esc(r.para)}</strong><small>${r.criadoEm ? new Date(r.criadoEm).toLocaleDateString("pt-BR") : ""}</small></div><span class="num">${brl(r.valor)}</span><button class="link" data-acao="acerto-desfazer" data-id="${esc(r.id)}">desfazer</button></div>`).join("");
  const linhasHist = hist.map((h) => `<div class="linha"><div class="linha-info"><strong>${esc(rotuloMes(h.mes))}</strong><small>${h.valor === 0 ? "empatado" : `${h.devedor} → ${h.credor} · ${brl(h.valor)}`}</small></div><span class="num" style="color:var(${h.acertado ? "--positivo" : "--negativo"})">${h.acertado ? "acertado" : `falta ${brl(h.restante)}`}</span><button class="link" data-acao="ir-mes" data-mes="${h.mes}">abrir mês</button></div>`).join("");
  return `
  <div class="cabecalho-tela">
    <div><h2>Acerto de contas</h2><p class="sub">${esc(rotuloMes(S.mes))} · quem gastou mais, quem deve a quem</p></div>
    ${!a.acertado && a.restante > 0 ? `<div class="acoes">${A.chavePix?.[a.credor] ? `<button class="btn" data-acao="copiar-pix" data-pessoa="${esc(a.credor)}">Copiar chave Pix de ${esc(a.credor)}</button>` : ""}<button class="btn btn-primario" data-acao="acerto-quitar">Marcar ${brl(a.restante)} como acertado</button></div>` : ""}
  </div>
  <div class="kpis">
    <div class="kpi"><span>Total do mês</span><strong class="num">${brl(a.total)}</strong><small>fixas ${brl(a.fixas)} · cartões ${brl(a.cartoes)}</small></div>
    <div class="kpi"><span>Parte justa de cada um</span><strong class="num">${brl(a.parteJusta[p1])}</strong><small>metade do total</small></div>
    <div class="kpi ${a.acertado ? "positivo" : "negativo"}"><span>${a.acertado ? "Situação" : "A acertar"}</span><strong class="num">${a.acertado ? "Em dia" : brl(a.restante)}</strong><small>${esc(frase)}</small></div>
  </div>
  <div class="grade-2">
    <div class="cartao">
      <div class="cartao-titulo"><h3>Quem gastou o quê</h3><small>cartão próprio + metade do Casal, da fatura não detalhada e das fixas</small></div>
      ${a.total > 0 ? `<div class="barra-acerto" role="img" aria-label="${esc(p1)} gastou ${Math.round((a.gasto[p1] / a.total) * 100)}% e ${esc(p2)} ${Math.round((a.gasto[p2] / a.total) * 100)}%"><span style="width:${(a.gasto[p1] / a.total) * 100}%;background:var(--rosa)"></span><span style="width:${(a.gasto[p2] / a.total) * 100}%;background:var(--lavanda)"></span></div>
      <div class="legenda-acerto"><span><i style="background:var(--rosa)"></i>${esc(p1)} · ${Math.round((a.gasto[p1] / a.total) * 100)}%</span><span><i style="background:var(--lavanda)"></i>${esc(p2)} · ${Math.round((a.gasto[p2] / a.total) * 100)}%</span></div>
      ${detalhe(p1)}${detalhe(p2)}` : vazio("Nenhum gasto neste mês.")}
      ${a.restoCentavo ? `<p class="dica">Resta 1 centavo sem acertar: a diferença entre os dois era ímpar, e meio centavo não existe.</p>` : ""}
      <p class="dica">A regra é: cada um deveria ter gasto metade do total do mês. Quem gastou acima da metade deve a diferença para o outro — no cartão, o que é "Casal" divide meio a meio, e as fixas também, porque são da casa.</p>
    </div>
    <div class="cartao">
      <div class="cartao-titulo"><h3>Acertos de ${rotuloMes(S.mes, true)}</h3></div>
      ${registros || vazio(a.valor === 0 ? "Nada a acertar neste mês." : "Nenhum acerto registrado ainda.")}
    </div>
  </div>
  ${hist.length ? `<div class="cartao"><div class="cartao-titulo"><h3>Meses anteriores</h3></div>${linhasHist}</div>` : ""}`;
}

async function desenharRelatorios() {
  let Chart;
  try { Chart = await carregarChart(); } catch { const a = $("#sem-chart"); if (a) a.hidden = false; return; }
  if (S.aba !== "relatorios") return;
  destruirGraficos();
  const css = configurarChart(Chart);
  const anual = resumoAnual(dadosApp(), aj(), S.anoRel);
  const labels = anual.meses.map((m) => rotuloMes(m.mes, true));
  const el = document.getElementById("g-relatorio-ano");
  if (el) S.graficos.push(new Chart(el, {
    type: "bar",
    data: {
      labels,
      datasets: [
        { type: "bar", label: "Rendas", data: anual.meses.map((m) => m.rendas), backgroundColor: "#2a9d8f", borderRadius: 4 },
        { type: "bar", label: "Despesas", data: anual.meses.map((m) => m.despesas), backgroundColor: "#e07a3f", borderRadius: 4 },
        { type: "line", label: "Sobra acumulada", data: anual.meses.map((m) => m.acumulado), borderColor: css.getPropertyValue("--texto").trim(), backgroundColor: css.getPropertyValue("--texto").trim(), tension: 0.3, pointRadius: 3 }
      ]
    },
    options: { maintainAspectRatio: false, scales: { y: { ticks: { callback: (v) => brlCurto(v) } } }, plugins: { tooltip: { mode: "index", callbacks: { label: (ctx) => `${ctx.dataset.label}: ${brl(ctx.parsed.y)}` } } } }
  }));
  const ev = evolucaoMetas(S.metas, S.aportes, mesHoje());
  const el2 = document.getElementById("g-metas-evolucao");
  if (el2 && ev.length) S.graficos.push(new Chart(el2, {
    type: "line",
    data: { labels: ev.map((x) => rotuloMes(x.mes, true)), datasets: [{ label: "Guardado acumulado", data: ev.map((x) => x.acumulado), borderColor: "#1f6f5c", backgroundColor: "#1f6f5c", tension: 0.3, pointRadius: 3 }] },
    options: { maintainAspectRatio: false, scales: { y: { ticks: { callback: (v) => brlCurto(v) } } }, plugins: { tooltip: { callbacks: { label: (ctx) => `Guardado: ${brl(ctx.parsed.y)}` } } } }
  }));
}

// ---------- Gráficos ----------
function telaGraficos() {
  const per = [[6, "6 meses"], [12, "12 meses"], [24, "24 meses"], [0, "Tudo"]];
  return `
  <div class="cabecalho-tela"><div><h2>Gráficos</h2><p class="sub">Até ${rotuloMes(S.mes)}</p></div></div>
  <div class="chips">${per.map(([n, r]) => `<button class="chip ${S.periodo === n ? "ativo" : ""}" data-acao="periodo" data-n="${n}">${r}</button>`).join("")}</div>
  <div id="sem-chart" class="aviso" hidden>Não foi possível carregar a biblioteca de gráficos (sem internet?). Os resumos em texto continuam no Resumo.</div>
  <div class="grade-2">
    <div class="cartao"><div class="cartao-titulo"><h3>Por tipo de gasto · ${rotuloMes(S.mes)}</h3></div><div class="caixa-grafico"><canvas id="g-tipo-mes"></canvas></div></div>
    <div class="cartao"><div class="cartao-titulo"><h3>Real × ideal por categoria</h3></div><div class="caixa-grafico"><canvas id="g-categorias"></canvas></div></div>
  </div>
  <div class="cartao"><div class="cartao-titulo"><h3>Fatura por cartão ao longo do tempo</h3></div><div class="caixa-grafico alto"><canvas id="g-cartao-tempo"></canvas></div></div>
  <div class="cartao"><div class="cartao-titulo"><h3>Tipos de gasto ao longo do tempo</h3></div><div class="caixa-grafico alto"><canvas id="g-tipo-tempo"></canvas></div></div>
  <div class="cartao"><div class="cartao-titulo"><h3>Rendas × despesas</h3></div><div class="caixa-grafico alto"><canvas id="g-renda-desp"></canvas></div></div>`;
}

let chartPromessa;
function carregarChart() {
  if (window.Chart) return Promise.resolve(window.Chart);
  chartPromessa ||= new Promise((ok, erro) => {
    const s = document.createElement("script");
    s.src = "https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js";
    s.onload = () => ok(window.Chart);
    s.onerror = () => { chartPromessa = null; erro(new Error("Chart.js indisponível")); };
    document.head.appendChild(s);
  });
  return chartPromessa;
}
function destruirGraficos() { S.graficos.forEach((g) => g.destroy()); S.graficos = []; }

function mesesDoPeriodo() {
  let inicio;
  if (S.periodo > 0) inicio = somaMes(S.mes, -(S.periodo - 1));
  else {
    const todos = [...S.despesas, ...S.cartoes, ...S.rendas, ...S.faturas].map((x) => x.mes).filter(Boolean).sort();
    inicio = todos[0] && todos[0] < S.mes ? todos[0] : somaMes(S.mes, -11);
  }
  const meses = [];
  for (let m = inicio; m <= S.mes; m = somaMes(m, 1)) meses.push(m);
  return meses;
}

function configurarChart(Chart) {
  const css = getComputedStyle(document.documentElement);
  Chart.defaults.color = css.getPropertyValue("--texto-2").trim();
  Chart.defaults.borderColor = css.getPropertyValue("--linha").trim();
  Chart.defaults.font.family = css.getPropertyValue("--fonte").trim();
  return css;
}

async function desenharGraficos() {
  let Chart;
  try { Chart = await carregarChart(); } catch { const a = $("#sem-chart"); if (a) a.hidden = false; return; }
  if (S.aba !== "graficos") return;
  destruirGraficos();
  const css = configurarChart(Chart);
  const moeda = { callback: (v) => brlCurto(v) };
  const tooltipBRL = { callbacks: { label: (ctx) => `${ctx.dataset.label || ctx.label}: ${brl(ctx.parsed.y ?? ctx.parsed.x ?? ctx.parsed)}` } };
  const novo = (id, cfg) => { const el = document.getElementById(id); if (el) S.graficos.push(new Chart(el, cfg)); };

  const c = calcMes(S.mes);
  const tipos = Object.entries(c.porTipo).sort((a, b) => b[1] - a[1]);
  novo("g-tipo-mes", {
    type: "doughnut",
    data: { labels: tipos.map((t) => t[0]), datasets: [{ data: tipos.map((t) => t[1]), backgroundColor: tipos.map((t, i) => corTipo(t[0], i)), borderWidth: 2, borderColor: css.getPropertyValue("--superficie").trim() }] },
    options: { maintainAspectRatio: false, cutout: "60%", plugins: { legend: { position: "right", labels: { boxWidth: 12 } }, tooltip: { callbacks: { label: (ctx) => `${ctx.label}: ${brl(ctx.parsed)}` } } } }
  });

  novo("g-categorias", {
    type: "bar",
    data: {
      labels: c.porCategoria.map((p) => p.nome),
      datasets: [
        { label: "Real", data: c.porCategoria.map((p) => p.real), backgroundColor: "#1f6f5c", borderRadius: 6 },
        { label: "Ideal", data: c.porCategoria.map((p) => p.ideal), backgroundColor: "rgba(150,160,155,.45)", borderRadius: 6 }
      ]
    },
    options: { maintainAspectRatio: false, indexAxis: "y", scales: { x: { ticks: moeda } }, plugins: { tooltip: { callbacks: { label: (ctx) => `${ctx.dataset.label}: ${brl(ctx.parsed.x)}` } } } }
  });

  const meses = mesesDoPeriodo();
  const calcs = meses.map(calcMes);
  const labels = meses.map((m) => rotuloMes(m, true));

  const cartoesUsados = [...new Set(calcs.flatMap((k) => k.faturas.map((f) => f.nome)))];
  novo("g-cartao-tempo", {
    type: "bar",
    data: { labels, datasets: cartoesUsados.map((nome) => ({ label: nome, data: calcs.map((k) => k.faturas.find((f) => f.nome === nome)?.total || 0), backgroundColor: corCartao(nome), borderRadius: 3 })) },
    options: { maintainAspectRatio: false, scales: { x: { stacked: true }, y: { stacked: true, ticks: moeda } }, plugins: { tooltip: { ...tooltipBRL, mode: "index" } } }
  });

  const totTipo = {};
  calcs.forEach((k) => Object.entries(k.porTipo).forEach(([t, v]) => (totTipo[t] = (totTipo[t] || 0) + v)));
  const tiposTempo = Object.keys(totTipo).sort((a, b) => totTipo[b] - totTipo[a]);
  novo("g-tipo-tempo", {
    type: "bar",
    data: { labels, datasets: tiposTempo.map((t, i) => ({ label: t, data: calcs.map((k) => k.porTipo[t] || 0), backgroundColor: corTipo(t, i), borderRadius: 3 })) },
    options: { maintainAspectRatio: false, scales: { x: { stacked: true }, y: { stacked: true, ticks: moeda } }, plugins: { tooltip: { ...tooltipBRL, mode: "index" } } }
  });

  novo("g-renda-desp", {
    type: "bar",
    data: {
      labels,
      datasets: [
        { type: "bar", label: "Rendas", data: calcs.map((k) => k.totalRendas), backgroundColor: "#2a9d8f", borderRadius: 4 },
        { type: "bar", label: "Despesas", data: calcs.map((k) => k.totalDespesas), backgroundColor: "#e07a3f", borderRadius: 4 },
        { type: "line", label: "Sobra", data: calcs.map((k) => k.sobra), borderColor: css.getPropertyValue("--texto").trim(), backgroundColor: css.getPropertyValue("--texto").trim(), tension: 0.3, pointRadius: 3 }
      ]
    },
    options: { maintainAspectRatio: false, scales: { y: { ticks: moeda } }, plugins: { tooltip: { ...tooltipBRL, mode: "index" } } }
  });
}

// ---------- Ajustes ----------
function telaAjustes() {
  const A = aj();
  const lista = (chave, titulo, dica) => `<div class="cartao">
    <div class="cartao-titulo"><h3>${titulo}</h3></div>
    ${dica ? `<p class="dica">${dica}</p>` : ""}
    ${chave === "cartoes" ? `<p class="dica">Toque no cartão colorido para escolher a cor de cada um.</p>` : ""}
    <div class="chips quebra">${A[chave].map((x) => `<span class="chip fixo">${chave === "cartoes" ? `<label class="seletor-cor" title="Mudar cor">${iconeCartao(x, "mini")}<input type="color" class="cor-cartao" data-cartao="${esc(x)}" value="${corCartao(x)}"></label>` : ""}${esc(x)}<button data-acao="remover-lista" data-lista="${chave}" data-valor="${esc(x)}" aria-label="Remover ${esc(x)}">×</button></span>`).join("")}</div>
    <div class="linha-add"><input type="text" id="add-${chave}" placeholder="Adicionar…" enterkeyhint="done"><button class="btn" data-acao="add-lista" data-lista="${chave}">Adicionar</button></div>
  </div>`;
  const u = S.usuario;
  return `
  <div class="cabecalho-tela"><div><h2>Ajustes</h2></div></div>
  <div class="cartao conta perfil">
    ${u?.foto ? `<img src="${esc(u.foto)}" alt="" referrerpolicy="no-referrer">` : `<span class="avatar-pessoa grande">${esc(String(u?.nome || "?").slice(0, 2).toUpperCase())}</span>`}
    <div><strong>${esc(u?.nome || "")}</strong><small>${store.modo === "local" ? "Modo local — sem sincronização" : esc(u?.email || "")}</small></div>
    <span class="pill perfil-modo">${store.modo === "local" ? "Modo local" : "Sincronizado"}</span>
    ${store.modo !== "local" ? `<button class="btn" data-acao="sair">Sair</button>` : ""}
  </div>

  <div class="cartao cartao-importar">
    <div class="cartao-titulo"><h3>Importar a planilha do Google</h3><span class="pill">.xlsx</span></div>
    <p class="dica">No Google Sheets: <b>Arquivo → Fazer download → Microsoft Excel (.xlsx)</b>. Depois escolha o arquivo aqui. Cada aba "Mês.AA" vira um mês (abas como "Empréstimo" e "… Original" são ignoradas). Os meses importados substituem o que já existir nesses meses.</p>
    <label class="btn btn-primario arquivo">Escolher arquivo .xlsx<input type="file" id="arquivo-xlsx" accept=".xlsx,.xls,.ods" hidden></label>
  </div>

  <div class="cartao cartao-importar">
    <div class="cartao-titulo"><h3>Importar extrato do banco (OFX/CSV)</h3><span class="pill">OFX · CSV</span></div>
    <p class="dica">Exporte o extrato no app do banco como <b>OFX</b> ou <b>CSV</b> e escolha o arquivo aqui. Despesas viram despesas avulsas (ou compras no cartão, se você escolher) e entradas viram salário. Lançamentos que já existem — mesma data, descrição e valor — são pulados.</p>
    <label class="btn btn-primario arquivo">Escolher arquivo .ofx ou .csv<input type="file" id="arquivo-extrato" accept=".ofx,.csv,.txt" hidden></label>
  </div>

  <div class="grade-2">${lista("cartoes", "Cartões")}${lista("tipos", "Tipos de gasto", "Usados nos gráficos. O app sugere o tipo pelo nome da compra.")}</div>
  <div class="cartao">
    <div class="cartao-titulo"><h3>Vencimento e limite dos cartões</h3></div>
    <p class="dica">Tudo opcional. O dia de <b>vencimento</b> gera os avisos no Resumo; o de <b>fechamento</b> sugere o melhor dia de compra; o <b>limite</b> mostra quanto ainda está livre. O app considera que a fatura de um mês é a que vence naquele mês.</p>
    ${A.cartoes.map((n) => { const c = A.configCartoes[n] || {}; return `<div class="cfg-cartao">
      <div class="cfg-nome">${iconeCartao(n, "mini")}<strong>${esc(n)}</strong></div>
      <div class="cfg-campos">
        <label class="campo"><span>Vence dia</span><input type="number" min="1" max="31" inputmode="numeric" data-cfg="${esc(n)}" data-campo="vencimento" value="${esc(c.vencimento || "")}"></label>
        <label class="campo"><span>Fecha dia</span><input type="number" min="1" max="31" inputmode="numeric" data-cfg="${esc(n)}" data-campo="fechamento" value="${esc(c.fechamento || "")}"></label>
        <label class="campo"><span>Limite (R$)</span><input type="text" inputmode="decimal" data-cfg="${esc(n)}" data-campo="limite" value="${c.limite > 0 ? valorBR(c.limite) : ""}" placeholder="—"></label>
      </div>
    </div>`; }).join("")}
    <div class="acoes"><button class="btn btn-primario" data-acao="salvar-cartoes-config">Salvar</button><button class="btn" data-acao="baixar-ics">Baixar lembretes (.ics)</button></div>
    <p class="dica pequena">O arquivo .ics cria na agenda do celular um evento mensal "Vence fatura …" com alerta 2 dias antes e no dia, às 9h. Abra o arquivo no celular ou importe no Google Agenda. Se mudar o dia de vencimento, baixe de novo.</p>
  </div>
  <div class="grade-2">
    ${lista("pessoas", "Pessoas", "Quem fez a compra no cartão.")}
    <div class="cartao">
      <div class="cartao-titulo"><h3>Categorias, % ideal e teto</h3></div>
      <p class="dica">O <b>% ideal</b> compara com a renda do mês. O <b>teto</b> é um limite em reais por mês (opcional): o app avisa no Resumo quando a categoria chega a 80% e quando passa.</p>
      <div class="linha-cat cab-cat"><span>Categoria</span><span>% ideal</span><span>Teto (R$)</span></div>
      ${A.categorias.map((c, i) => `<div class="linha-cat"><input type="text" value="${esc(c.nome)}" data-cat-nome="${i}" aria-label="Nome da categoria"><input type="number" min="0" max="100" value="${esc(c.ideal)}" data-cat-ideal="${i}" aria-label="% ideal"><input type="text" inputmode="decimal" value="${c.teto > 0 ? valorBR(c.teto) : ""}" placeholder="sem teto" data-cat-teto="${i}" aria-label="Teto mensal em reais"></div><div class="trilho fino" title="${esc(c.ideal)}% da renda"><div class="preench" style="width:${Math.min(Number(c.ideal) || 0, 100)}%"></div></div>`).join("")}
      <label class="campo"><span>Faturas de cartão contam como</span><select id="cat-faturas">${A.categorias.map((c) => `<option ${c.nome === A.categoriaFaturas ? "selected" : ""}>${esc(c.nome)}</option>`).join("")}</select></label>
      <button class="btn" data-acao="salvar-categorias">Salvar categorias</button>
    </div>
  </div>

  <div class="cartao cartao-backup">
    <div class="cartao-titulo"><h3>Backup</h3><span class="pill">automático 1x por dia</span></div>
    <p class="dica">O app guarda sozinho uma cópia de tudo neste navegador (no máximo 1x por dia, ${esc(textoUltimoBackupAuto())}). Baixe uma cópia para guardar fora, ou restaure um backup — o arquivo é conferido antes, e se estiver corrompido o app avisa o que está errado em vez de restaurar pela metade.</p>
    <div class="acoes"><button class="btn" data-acao="exportar">Baixar backup</button>
    <button class="btn" data-acao="exportar-auto">Baixar cópia automática</button>
    <label class="btn arquivo">Restaurar backup<input type="file" id="arquivo-backup" accept=".json" hidden></label></div>
  </div>
  <div class="cartao">
    <div class="cartao-titulo"><h3>Chave Pix</h3><span class="pill">para o Acerto</span></div>
    <p class="dica">Quando alguém dever ao outro no Acerto, aparece um botão para copiar a chave Pix daqui. Deixe em branco quem não quiser usar.</p>
    <label class="campo"><span>Chave Pix de JP</span><input type="text" id="pix-JP" value="${esc(A.chavePix?.JP || "")}" placeholder="CPF, e-mail, telefone ou aleatória" autocomplete="off"></label>
    <label class="campo"><span>Chave Pix de Duda</span><input type="text" id="pix-Duda" value="${esc(A.chavePix?.Duda || "")}" placeholder="CPF, e-mail, telefone ou aleatória" autocomplete="off"></label>
    <div class="acoes"><button class="btn btn-primario" data-acao="salvar-pix">Salvar chaves Pix</button></div>
  </div>
  <p class="rodape">Finanças do Casal · ${store.modo === "local" ? "modo local" : "sincronizado com Firebase"}</p>`;
}

// =====================================================================
// Formulários (modal)
// =====================================================================
const modal = () => $("#modal");
function abrirModal(html, aoSalvar, aoAbrir) {
  const form = $("#modal-form");
  form.innerHTML = html;
  form.onsubmit = async (e) => {
    e.preventDefault();
    const btn = e.submitter;
    if (btn && btn.value === "cancelar") return modal().close();
    const dados = Object.fromEntries(new FormData(form).entries());
    const ok = await aoSalvar(dados, btn?.value, form);
    if (ok !== false) modal().close();
  };
  modal().showModal();
  aoAbrir?.(form);
  const primeiro = form.querySelector("input:not([type=hidden]):not([type=checkbox]),select");
  if (primeiro && !matchMedia("(pointer:coarse)").matches) primeiro.focus();
}
const opcoes = (lista, sel) => lista.map((x) => `<option ${x === sel ? "selected" : ""}>${esc(x)}</option>`).join("");
const valorBR = (v) => (v === null || v === undefined || v === "" ? "" : Number(v).toFixed(2).replace(".", ","));
function rodapeModal(podeExcluir) {
  return `<div class="modal-acoes">
    ${podeExcluir ? `<button class="btn perigo" value="excluir" formnovalidate>Excluir</button>` : "<span></span>"}
    <div><button class="btn" value="cancelar" formnovalidate>Cancelar</button><button class="btn btn-primario" value="salvar">Salvar</button></div>
  </div>`;
}
function lerValor(form, nome = "valor") {
  const v = dinheiro(form.querySelector(`[name=${nome}]`).value);
  if (v === null) { toast("Informe um valor válido"); form.querySelector(`[name=${nome}]`).focus(); return null; }
  return v;
}
// ---------- Comprovante ----------
function campoFoto(item) {
  return `<div class="campo-foto">
    ${item?.foto ? `<a href="${esc(item.foto)}" target="_blank" rel="noopener"><img class="foto-preview" src="${esc(item.foto)}" alt="Comprovante"></a>` : ""}
    <div class="acoes-foto">
      <label class="btn btn-foto">${item?.foto ? "Trocar comprovante" : "Adicionar comprovante"}<input type="file" name="foto" accept="image/*" hidden></label>
      ${item?.foto ? `<button type="button" class="btn" data-foto-remover>Remover</button>` : ""}
    </div>
  </div>`;
}
function ligarFoto(form) {
  const removerFoto = (e) => {
    form.dataset.fotoRemovida = "1";
    const inputFoto = form.querySelector('[name="foto"]');
    if (inputFoto) inputFoto.value = "";
    form.querySelector(".campo-foto a")?.remove();
    e.currentTarget.remove();
    const rotulo = form.querySelector(".btn-foto");
    if (rotulo) rotulo.childNodes[0].textContent = "Adicionar comprovante";
  };
  const input = form.querySelector('[name="foto"]');
  input?.addEventListener("change", () => {
    const arquivo = input.files?.[0];
    if (!arquivo) return;
    form.dataset.fotoRemovida = "";
    let img = form.querySelector(".foto-preview");
    if (!img) {
      img = document.createElement("img");
      img.className = "foto-preview";
      img.alt = "Comprovante";
      const link = document.createElement("a");
      link.target = "_blank"; link.rel = "noopener";
      link.appendChild(img);
      form.querySelector(".campo-foto")?.prepend(link);
    }
    img.src = URL.createObjectURL(arquivo);
    img.closest("a").href = img.src;
    if (!form.querySelector("[data-foto-remover]")) {
      const btn = document.createElement("button");
      btn.type = "button"; btn.className = "btn"; btn.dataset.fotoRemover = "";
      btn.textContent = "Remover";
      btn.addEventListener("click", removerFoto);
      form.querySelector(".acoes-foto")?.appendChild(btn);
    }
  });
  form.querySelector("[data-foto-remover]")?.addEventListener("click", removerFoto);
}
// Devolve a foto a salvar: nova (compactada), a atual, null (removida) ou
// false para abortar o salvamento sem fechar o formulário.
async function fotoDoForm(form, atual) {
  if (form.dataset.fotoRemovida === "1") return null;
  const arquivo = form.querySelector('[name="foto"]')?.files?.[0];
  if (!arquivo || !arquivo.size) return atual || null;
  try {
    const compacta = await comprimirFoto(await lerArquivoComoDataUrl(arquivo));
    if (!fotoValida(compacta)) { toast("Foto muito grande — tente uma foto menor"); return false; }
    return compacta;
  } catch (e) {
    console.error(e);
    toast("Não consegui processar a foto");
    return false;
  }
}

// Sugere o tipo pela descrição enquanto a pessoa não escolher manualmente
function ligarSugestaoTipo(form) {
  const desc = form.querySelector("[name=descricao]");
  const tipo = form.querySelector("[name=tipo]");
  if (!desc || !tipo) return;
  let manual = Boolean(desc.value);
  tipo.addEventListener("change", () => (manual = true));
  desc.addEventListener("input", () => {
    if (manual) return;
    const t = adivinharTipo(desc.value);
    if (t !== "Outros" && [...tipo.options].some((o) => o.value === t)) tipo.value = t;
  });
}

// Ação rápida: os lançamentos mais repetidos e o último, prontos para
// abrir o formulário já preenchido. A lista é recalculada a cada abertura.
let atalhosAbertos = [];
function htmlAtalhos() {
  const dados = dadosApp();
  const ultimo = ultimoLancamento(dados);
  const lista = atalhosFrequentes(dados, 3).filter((a) => !(ultimo && a.kind === ultimo.kind && a.descricao === ultimo.descricao && (a.cartao || "") === (ultimo.cartao || "")));
  atalhosAbertos = [...(ultimo ? [{ ...ultimo, repetir: true }] : []), ...lista];
  if (!atalhosAbertos.length) return "";
  const botao = (a, i) => `<button class="atalho ${a.repetir ? "repetir" : ""}" value="atalho-${i}" formnovalidate>
    <span class="icone">${a.repetir ? "↻" : esc(String(a.descricao || "?").slice(0, 1).toUpperCase())}</span>
    <span><b>${a.repetir ? "Repetir último lançamento" : esc(a.descricao)}</b><small>${a.repetir ? `${esc(a.descricao)} · ${esc(a.cartao || a.categoria || "")}` : `${esc(a.cartao || a.categoria || "")}${a.vezes > 1 ? ` · ${a.vezes} vezes` : ""}`}</small></span>
    <span class="valor">${brl(a.valor)}</span></button>`;
  return `<div class="rapido">${atalhosAbertos.map(botao).join("")}</div><div class="divisor">ou lançar do zero</div>`;
}
function abrirAtalho(a) {
  if (!a) return;
  if (a.kind === "cartao") return formCartao({ descricao: a.descricao, valor: a.valor, cartao: a.cartao, tipo: a.tipo || "Outros", quem: a.quem || "Casal", parcelaAtual: 1, parcelaTotal: 1 });
  return formFixa({ descricao: a.descricao, valor: a.valor, categoria: a.categoria, tipo: a.tipo || "Outros", status: "Pago", recorrente: a.kind === "fixa" }, a.kind === "fixa");
}

// Folha "Mais": Gráficos, Relatórios, Acerto e Ajustes fora da barra inferior.
function abrirMais() {
  const html = `<h2>Mais</h2>
  <div class="escolhas">${ABAS.filter((a) => ABAS_MAIS.includes(a.id)).map((a) => `<button class="escolha" value="${a.id}" formnovalidate><b>${a.nome}</b><small>${DESCRICAO_ABA[a.id]}</small></button>`).join("")}</div>
  <div class="modal-acoes"><span></span><button class="btn" value="cancelar" formnovalidate>Cancelar</button></div>`;
  abrirModal(html, (_, v) => {
    modal().close();
    setTimeout(() => { if (v && v !== "cancelar") irPara(v); }, 50);
    return false;
  });
}

function escolherNovo() {
  const html = `<h2>Novo lançamento</h2>
  ${htmlAtalhos()}
  <div class="escolhas">
    <button class="escolha" value="cartao" formnovalidate><b>Compra no cartão</b><small>à vista ou parcelada</small></button>
    <button class="escolha" value="fixa" formnovalidate><b>Despesa fixa</b><small>aluguel, água, empréstimo…</small></button>
    <button class="escolha" value="avulsa" formnovalidate><b>Despesa avulsa</b><small>só deste mês, fora do cartão</small></button>
    <button class="escolha" value="salario" formnovalidate><b>Salário / entrada</b><small>renda do mês</small></button>
    <button class="escolha" value="receber" formnovalidate><b>A receber</b><small>alguém vai te pagar</small></button>
  </div>
  <div class="modal-acoes"><span></span><button class="btn" value="cancelar" formnovalidate>Cancelar</button></div>`;
  abrirModal(html, (_, v) => {
    modal().close();
    setTimeout(() => {
      if (v?.startsWith("atalho-")) return abrirAtalho(atalhosAbertos[Number(v.slice(7))]);
      if (v === "cartao") formCartao();
      else if (v === "fixa") formFixa(null, true);
      else if (v === "avulsa") formFixa(null, false);
      else if (v === "salario" || v === "receber") formRenda(null, v);
    }, 50);
    return false;
  });
}

function escolherDespesa() {
  const html = `<h2>Nova despesa</h2>
  ${htmlAtalhos()}
  <div class="escolhas">
    <button class="escolha" value="cartao" formnovalidate><b>Compra no cartão</b><small>à vista ou parcelada</small></button>
    <button class="escolha" value="avulsa" formnovalidate><b>Despesa avulsa</b><small>só deste mês, fora do cartão</small></button>
    <button class="escolha" value="fixa" formnovalidate><b>Despesa fixa</b><small>aluguel, água, empréstimo…</small></button>
  </div>
  <div class="modal-acoes"><span></span><button class="btn" value="cancelar" formnovalidate>Cancelar</button></div>`;
  abrirModal(html, (_, v) => {
    modal().close();
    setTimeout(() => { if (v?.startsWith("atalho-")) return abrirAtalho(atalhosAbertos[Number(v.slice(7))]); if (v === "cartao") formCartao(); else if (v === "fixa") formFixa(null, true); else if (v === "avulsa") formFixa(null, false); }, 50);
    return false;
  });
}

// ---------- Compra no cartão ----------
function formCartao(item) {
  const A = aj();
  const novoItem = !item?.id; // modelo de atalho (sem id) também é novo
  const i = item || { cartao: S.filtroCartao !== "todos" ? S.filtroCartao : A.cartoes[0], quem: "Casal", tipo: "Outros", parcelaAtual: 1, parcelaTotal: 1 };
  const temGrupo = item?.grupo && S.cartoes.filter((x) => x.grupo === item.grupo).length > 1;
  const html = `<h2>${novoItem ? "Compra no cartão" : "Editar compra"}</h2>
  <label class="campo"><span>O que foi</span><input name="descricao" required value="${esc(i.descricao || "")}" placeholder="ex.: mercado, passagem, ração" autocomplete="off"></label>
  <div class="dupla">
    <label class="campo"><span>${novoItem ? "Valor" : "Valor desta parcela"}</span><input name="valor" inputmode="decimal" required value="${valorBR(i.valor)}" placeholder="0,00"></label>
    ${novoItem ? `<label class="campo"><span>O valor é</span><select name="modoValor"><option value="parcela">da parcela</option><option value="total">total da compra</option></select></label>` : `<label class="campo"><span>Parcela</span><input value="${i.parcelaAtual}/${i.parcelaTotal}" disabled></label>`}
  </div>
  ${novoItem ? `<div class="dupla">
    <label class="campo"><span>Nº de parcelas</span><input name="parcelaTotal" type="number" min="1" max="72" value="1" inputmode="numeric"></label>
    <label class="campo"><span>Parcela deste mês</span><input name="parcelaAtual" type="number" min="1" max="72" value="1" inputmode="numeric"></label>
  </div>
  <p class="dica pequena">Parcelada? O app lança as próximas parcelas nos meses seguintes. Se a compra já está em andamento (ex.: parcela 3 de 10), coloque 3 em "Parcela deste mês".</p>` : ""}
  <label class="campo"><span>Cartão</span><select name="cartao">${opcoes(A.cartoes.includes(i.cartao) ? A.cartoes : [...A.cartoes, i.cartao], i.cartao)}</select></label>
  <div class="dupla">
    <label class="campo"><span>Tipo de gasto</span><select name="tipo">${opcoes(A.tipos.includes(i.tipo) ? A.tipos : [...A.tipos, i.tipo], i.tipo)}</select></label>
    <label class="campo"><span>Quem</span><select name="quem">${opcoes(A.pessoas, i.quem)}</select></label>
  </div>
  ${campoObs(i.obs)}
  ${campoFoto(item)}
  ${temGrupo ? `<label class="check-linha"><input type="checkbox" name="todas" checked> Aplicar nas próximas parcelas também (nome, cartão, tipo, quem e valor)</label>` : ""}
  ${rodapeModal(!novoItem)}`;

  abrirModal(html, async (d, botao, form) => {
    if (botao === "excluir") return excluirCartao(item);
    if (!d.descricao.trim()) { toast("Diga o que foi a compra"); return false; }
    let valor = lerValor(form); if (valor === null) return false;
    const foto = await fotoDoForm(form, item?.foto); if (foto === false) return false;
    const base = { descricao: d.descricao.trim(), cartao: d.cartao, tipo: d.tipo, quem: d.quem, foto };
    if (novoItem) {
      const total = Math.max(1, parseInt(d.parcelaTotal, 10) || 1);
      const atual = Math.min(total, Math.max(1, parseInt(d.parcelaAtual, 10) || 1));
      // "total da compra": divide sem perder centavo (100,00 em 3 = 33,34 + 33,33 + 33,33)
      const valores = d.modoValor === "total" ? dividirEmParcelas(valor, total) : null;
      const grupo = total > 1 ? novoId() : null;
      const ops = [];
      for (let p = atual; p <= total; p++) {
        ops.push({ tipo: "add", col: "cartoes", dados: { ...base, valor, obs: d.obs.trim(), mes: somaMes(S.mes, p - atual), parcelaAtual: p, parcelaTotal: total, grupo } });
        if (valores) ops[ops.length - 1].dados.valor = valores[p - 1];
      }
      await tentar(() => store.lote(ops), total > atual ? `Lançado em ${ops.length} meses` : "Compra lançada");
    } else {
      const alvo = d.todas && item.grupo ? S.cartoes.filter((x) => x.grupo === item.grupo && x.parcelaAtual >= item.parcelaAtual) : [item];
      // Preserva o rateio em centavos: as próximas parcelas mantêm a
      // diferença que tinham para a parcela editada (33,34 / 33,33...).
      const novosValores = ajustarParcelasEditadas(valor, item.valor, alvo.map((x) => x.valor));
      // a observação vale só para a parcela que está sendo editada
      await tentar(() => store.lote(alvo.map((x, i) => ({ tipo: "update", col: "cartoes", id: x.id, dados: x.id === item.id ? { ...base, valor, obs: d.obs.trim() } : { ...base, valor: novosValores[i] } }))), "Compra atualizada");
    }
  }, (form) => { ligarSugestaoTipo(form); ligarFoto(form); });
}

function excluirCartao(item) {
  const proximas = item.grupo ? S.cartoes.filter((x) => x.grupo === item.grupo && x.parcelaAtual > item.parcelaAtual) : [];
  if (!proximas.length) {
    if (!confirm(`Excluir "${item.descricao}"?`)) return false;
    tentar(() => store.remover("cartoes", item.id), "Excluído");
    return;
  }
  const html = `<h2>Excluir parcela</h2><p>"${esc(item.descricao)}" tem mais ${proximas.length} parcela(s) depois desta.</p>
  <div class="escolhas"><button class="escolha" value="uma" formnovalidate><b>Só esta parcela</b></button>
  <button class="escolha" value="todas" formnovalidate><b>Esta e as próximas</b><small>${proximas.length + 1} lançamentos</small></button></div>
  <div class="modal-acoes"><span></span><button class="btn" value="cancelar" formnovalidate>Cancelar</button></div>`;
  setTimeout(() => abrirModal(html, async (_, v) => {
    const ids = v === "todas" ? [item, ...proximas].map((x) => x.id) : [item.id];
    await tentar(() => store.lote(ids.map((id) => ({ tipo: "delete", col: "cartoes", id }))), "Excluído");
  }), 50);
}

// ---------- Fatura informada ----------
function formFatura(nome) {
  const f = calcMes(S.mes).faturas.find((x) => x.nome === nome) || { informado: null, somaItens: 0, status: "Pendente" };
  const html = `<h2>Fatura ${esc(nome)} · ${rotuloMes(S.mes, true)}</h2>
  <p class="dica">Soma dos itens lançados: <b class="num">${brl(f.somaItens)}</b>. Se a fatura do banco veio diferente (compras não detalhadas), informe o valor real — ele passa a valer nos totais.</p>
  <label class="campo"><span>Valor da fatura (deixe em branco para usar a soma dos itens)</span><input name="valor" inputmode="decimal" value="${valorBR(f.informado)}" placeholder="${valorBR(f.somaItens)}"></label>
  <label class="campo"><span>Status</span><select name="status">${opcoes(["Pendente", "Pago"], f.status)}</select></label>
  ${rodapeModal(false)}`;
  abrirModal(html, async (d) => {
    const v = d.valor.trim() ? dinheiro(d.valor) : null;
    if (d.valor.trim() && v === null) { toast("Valor inválido"); return false; }
    await tentar(() => store.definir("faturas", faturaId(S.mes, nome), { mes: S.mes, cartao: nome, valorInformado: v, status: d.status }), "Fatura atualizada");
  });
}

// ---------- Despesa fixa ----------
function formFixa(item, fixaInicial = true) {
  const A = aj();
  const novoItem = !item?.id; // modelo de atalho (sem id) também é novo
  const catAvulsa = A.categorias.find((c) => c.nome === "Estilo de vida")?.nome || A.categorias[0].nome;
  const i = item || (fixaInicial
    ? { categoria: A.categorias[0].nome, status: "Pendente", tipo: "Casa", recorrente: true }
    : { categoria: catAvulsa, status: "Pago", tipo: "Outros", recorrente: false });
  const cats = A.categorias.map((c) => c.nome);
  const html = `<h2>${novoItem ? "Nova despesa" : "Editar despesa"}</h2>
  <div class="segmentado" role="radiogroup" aria-label="Tipo de despesa">
    <label><input type="radio" name="frequencia" value="fixa" ${i.recorrente !== false ? "checked" : ""}><span><b>Fixa</b><small>repete todo mês</small></span></label>
    <label><input type="radio" name="frequencia" value="avulsa" ${i.recorrente === false ? "checked" : ""}><span><b>Avulsa</b><small>só neste mês</small></span></label>
  </div>
  <label class="campo"><span>Despesa</span><input name="descricao" required value="${esc(i.descricao || "")}" placeholder="${i.recorrente === false ? "ex.: conserto, presente, farmácia" : "ex.: aluguel, água, empréstimo carro"}" autocomplete="off"></label>
  <div class="dupla">
    <label class="campo"><span>Valor</span><input name="valor" inputmode="decimal" required value="${valorBR(i.valor)}" placeholder="0,00"></label>
    <label class="campo"><span>Status</span><select name="status">${opcoes(["Pendente", "Pago", "Reservado"], i.status)}</select></label>
  </div>
  <div class="dupla">
    <label class="campo"><span>Categoria</span><select name="categoria">${opcoes(cats.includes(i.categoria) ? cats : [...cats, i.categoria], i.categoria)}</select></label>
    <label class="campo"><span>Tipo de gasto</span><select name="tipo">${opcoes(A.tipos.includes(i.tipo) ? A.tipos : [...A.tipos, i.tipo], i.tipo)}</select></label>
  </div>
  <label class="campo campo-parcelas" ${i.recorrente === false ? "hidden" : ""}><span>Parcelas (opcional, ex.: 10/60)</span><input name="parcelas" value="${esc(i.parcelas || "")}" placeholder="—"></label>
  ${campoObs(i.obs)}
  ${campoFoto(item)}
  ${rodapeModal(!novoItem)}`;
  abrirModal(html, async (d, botao, form) => {
    if (botao === "excluir") {
      if (!confirm(`Excluir "${item.descricao}" de ${rotuloMes(S.mes)}?`)) return false;
      return tentar(() => store.remover("despesas", item.id), "Excluída");
    }
    if (!d.descricao.trim()) { toast("Dê um nome à despesa"); return false; }
    const valor = lerValor(form); if (valor === null) return false;
    const foto = await fotoDoForm(form, item?.foto); if (foto === false) return false;
    const dados = { descricao: d.descricao.trim(), valor, status: d.status, categoria: d.categoria, tipo: d.tipo, parcelas: d.parcelas.trim(), recorrente: d.frequencia !== "avulsa", obs: d.obs.trim(), foto };
    if (novoItem) await tentar(() => store.adicionar("despesas", { ...dados, mes: S.mes }), "Despesa adicionada");
    else await tentar(() => store.atualizar("despesas", item.id, dados), "Despesa atualizada");
  }, (form) => {
    ligarSugestaoTipo(form);
    ligarFoto(form);
    form.querySelectorAll("[name=frequencia]").forEach((r) => r.addEventListener("change", () => {
      form.querySelector(".campo-parcelas").hidden = form.querySelector("[name=frequencia]:checked").value === "avulsa";
    }));
  });
}

// ---------- Renda ----------
function formRenda(item, tipoNovo) {
  const A = aj();
  const tipo = item ? (item.tipo === "receber" ? "receber" : "salario") : tipoNovo;
  const i = item || { pessoa: tipo === "receber" ? "Casal" : A.pessoas[0], recebido: false };
  const receber = tipo === "receber";
  const html = `<h2>${receber ? "A receber de alguém" : "Salário / entrada"}</h2>
  <label class="campo"><span>${receber ? "Do quê / de quem" : "Descrição"}</span><input name="descricao" required value="${esc(i.descricao || "")}" placeholder="${receber ? "ex.: combustível viagem (Sara, Joana)" : "ex.: Salário JP"}" autocomplete="off"></label>
  <label class="campo"><span>Valor</span><input name="valor" inputmode="decimal" required value="${valorBR(i.valor)}" placeholder="0,00"></label>
  ${receber ? `<label class="check-linha"><input type="checkbox" name="recebido" ${i.recebido ? "checked" : ""}> Já recebi</label>`
    : `<label class="campo"><span>De quem</span><select name="pessoa">${opcoes(A.pessoas, i.pessoa)}</select></label>`}
  ${campoObs(i.obs)}
  ${rodapeModal(Boolean(item))}`;
  abrirModal(html, async (d, botao, form) => {
    if (botao === "excluir") {
      if (!confirm(`Excluir "${item.descricao}"?`)) return false;
      return tentar(() => store.remover("rendas", item.id), "Excluído");
    }
    if (!d.descricao.trim()) { toast("Preencha a descrição"); return false; }
    const valor = lerValor(form); if (valor === null) return false;
    const dados = receber
      ? { tipo: "receber", descricao: d.descricao.trim(), valor, obs: (d.obs || "").trim(), recebido: Boolean(d.recebido), pessoa: "Casal" }
      : { tipo: "salario", descricao: d.descricao.trim(), valor, pessoa: d.pessoa, recebido: true, obs: (d.obs || "").trim() };
    if (item) await tentar(() => store.atualizar("rendas", item.id, dados), "Atualizado");
    else await tentar(() => store.adicionar("rendas", { ...dados, mes: S.mes }), "Adicionado");
  });
}

// ---------- Meta e aporte ----------
function formMeta(item, tipoInicial = "meta") {
  const i = item || { tipo: tipoInicial, nome: tipoInicial === "reserva" ? "Reserva de emergência" : "", meses: 6 };
  const html = `<h2>${item ? "Editar meta" : "Nova meta"}</h2>
  <div class="segmentado" role="radiogroup" aria-label="Tipo de meta">
    <label><input type="radio" name="tipo" value="reserva" ${i.tipo === "reserva" ? "checked" : ""}><span><b>Reserva</b><small>meses de despesas essenciais</small></span></label>
    <label><input type="radio" name="tipo" value="meta" ${i.tipo !== "reserva" ? "checked" : ""}><span><b>Objetivo</b><small>valor e prazo</small></span></label>
  </div>
  <label class="campo"><span>Nome</span><input name="nome" required value="${esc(i.nome || "")}" placeholder="ex.: viagem, entrada do apê" autocomplete="off"></label>
  <label class="campo"><span>De quem</span><select name="pessoa">${opcoes(["JP", "Duda", "Casal"], i.pessoa || "Casal")}</select></label>
  <label class="campo campo-reserva" ${i.tipo === "reserva" ? "" : "hidden"}><span>Quantos meses de despesas essenciais cobrir</span><input name="meses" type="number" min="1" max="36" value="${esc(i.meses || 6)}" inputmode="numeric"></label>
  <label class="campo campo-objetivo" ${i.tipo === "reserva" ? "hidden" : ""}><span>Quanto quer juntar</span><input name="alvo" inputmode="decimal" value="${valorBR(i.alvo)}" placeholder="0,00"></label>
  <label class="campo"><span>Prazo (opcional)</span><input name="prazo" type="month" value="${esc(i.prazo || "")}"></label>
  ${rodapeModal(Boolean(item))}`;
  abrirModal(html, async (d, botao, form) => {
    if (botao === "excluir") {
      const meus = S.aportes.filter((a) => a.metaId === item.id);
      if (!confirm(`Excluir "${item.nome}"${meus.length ? ` e seus ${meus.length} aporte(s)` : ""}?`)) return false;
      return tentar(() => store.lote([{ tipo: "delete", col: "metas", id: item.id }, ...meus.map((a) => ({ tipo: "delete", col: "aportes", id: a.id }))]), "Meta excluída");
    }
    if (!d.nome.trim()) { toast("Dê um nome à meta"); return false; }
    const reserva = d.tipo === "reserva";
    let dados;
    const pessoa = d.pessoa || "Casal";
    if (reserva) {
      dados = { tipo: "reserva", nome: d.nome.trim(), meses: Math.min(36, Math.max(1, parseInt(d.meses, 10) || 6)), alvo: null, prazo: d.prazo || "", pessoa };
    } else {
      const alvo = lerValor(form, "alvo"); if (alvo === null) return false;
      if (alvo <= 0) { toast("O valor da meta precisa ser maior que zero"); return false; }
      dados = { tipo: "meta", nome: d.nome.trim(), alvo, meses: null, prazo: d.prazo || "", pessoa };
    }
    if (item) await tentar(() => store.atualizar("metas", item.id, dados), "Meta atualizada");
    else await tentar(() => store.adicionar("metas", dados), "Meta criada");
  }, (form) => {
    form.querySelectorAll("[name=tipo]").forEach((r) => r.addEventListener("change", () => {
      const reserva = form.querySelector("[name=tipo]:checked").value === "reserva";
      form.querySelector(".campo-reserva").hidden = !reserva;
      form.querySelector(".campo-objetivo").hidden = reserva;
    }));
  });
}

function formAporte(meta, item) {
  if (!meta) return toast("Meta não encontrada");
  const i = item || { mes: mesHoje(), origem: "sobra" };
  const html = `<h2>${item ? "Editar aporte" : "Guardei"} · ${esc(meta.nome)}</h2>
  <div class="dupla">
    <label class="campo"><span>Valor</span><input name="valor" inputmode="decimal" required value="${valorBR(i.valor)}" placeholder="0,00"></label>
    <label class="campo"><span>Mês</span><input name="mes" type="month" required value="${esc(i.mes)}"></label>
  </div>
  <label class="campo"><span>De onde veio</span><select name="origem">
    <option value="sobra" ${i.origem !== "orcamento" ? "selected" : ""}>Da sobra do mês</option>
    <option value="orcamento" ${i.origem === "orcamento" ? "selected" : ""}>Já estava no orçamento (categoria Guardado)</option>
  </select></label>
  ${campoObs(i.obs)}
  ${rodapeModal(Boolean(item))}`;
  abrirModal(html, async (d, botao, form) => {
    if (botao === "excluir") {
      if (!confirm("Excluir este aporte?")) return false;
      return tentar(() => store.remover("aportes", item.id), "Aporte excluído");
    }
    const valor = lerValor(form); if (valor === null) return false;
    if (valor <= 0) { toast("Informe um valor maior que zero"); return false; }
    if (!d.mes) { toast("Escolha o mês"); return false; }
    const dados = { metaId: meta.id, valor, mes: d.mes, origem: d.origem, obs: (d.obs || "").trim() };
    if (item) await tentar(() => store.atualizar("aportes", item.id, dados), "Aporte atualizado");
    else await tentar(() => store.adicionar("aportes", dados), "Anotado! Boa 🎉");
  });
}

// =====================================================================
// Ações em lote
// =====================================================================
function opsCopiarFixas() {
  const anterior = somaMes(S.mes, -1);
  const existentes = new Set(S.despesas.filter((d) => d.mes === S.mes).map((d) => semAcento(d.descricao)));
  const ops = [];
  for (const d of S.despesas.filter((x) => x.mes === anterior && x.recorrente !== false)) {
    if (existentes.has(semAcento(d.descricao))) continue;
    let parcelas = d.parcelas || "";
    const m = parcelas.match(/^(\d+)\s*\/\s*(\d+)$/);
    if (m) { const a = Number(m[1]) + 1, t = Number(m[2]); if (a > t) continue; parcelas = `${a}/${t}`; }
    const { id, criadoEm, ...resto } = d;
    ops.push({ tipo: "add", col: "despesas", dados: { ...resto, mes: S.mes, status: "Pendente", parcelas } });
  }
  return ops;
}
function opsCopiarSalarios() {
  const anterior = somaMes(S.mes, -1);
  const existentes = new Set(S.rendas.filter((r) => r.mes === S.mes).map((r) => semAcento(r.descricao)));
  return S.rendas.filter((r) => r.mes === anterior && r.tipo !== "receber" && !existentes.has(semAcento(r.descricao)))
    .map(({ id, criadoEm, ...r }) => ({ tipo: "add", col: "rendas", dados: { ...r, mes: S.mes } }));
}

async function importarXlsx(arquivo) {
  toast("Lendo planilha…");
  let XLSX = window.XLSX;
  if (!XLSX) {
    try {
      await new Promise((ok, erro) => {
        const s = document.createElement("script");
        s.src = "https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js";
        s.onload = ok; s.onerror = erro;
        document.head.appendChild(s);
      });
      XLSX = window.XLSX;
    } catch { return toast("Não consegui carregar o leitor de planilhas. Verifique a internet."); }
  }
  const wb = XLSX.read(await arquivo.arrayBuffer());
  const abas = {};
  for (const nome of wb.SheetNames) abas[nome] = XLSX.utils.sheet_to_json(wb.Sheets[nome], { header: 1, raw: true, defval: "" });
  const A = aj();
  const cartoes = [...A.cartoes];
  const r = lerPlanilha(abas, { cartoes, categorias: A.categorias.map((c) => c.nome) });
  if (!r.meses.length) return toast("Nenhuma aba de mês reconhecida (esperado: \"Novembro.26\")");

  const html = `<h2>Importar planilha</h2>
  <p>Encontrei <b>${r.meses.length} meses</b>, de ${rotuloMes(r.meses[0])} a ${rotuloMes(r.meses.at(-1))}:</p>
  <ul class="resumo-import">
    <li><b>${r.despesas.length}</b> despesas fixas</li>
    <li><b>${r.cartoes.length}</b> lançamentos de cartão</li>
    <li><b>${r.faturas.length}</b> valores de fatura informados</li>
    <li><b>${r.rendas.length}</b> rendas e valores a receber</li>
  </ul>
  ${r.ignoradas.length ? `<p class="dica pequena">Abas ignoradas: ${esc(r.ignoradas.join(", "))}</p>` : ""}
  <p class="dica">Os tipos de gasto foram sugeridos pelo nome de cada compra — dá para ajustar depois tocando no item. Dados que já existirem nesses ${r.meses.length} meses serão substituídos.</p>
  <div class="modal-acoes"><span></span><div><button class="btn" value="cancelar" formnovalidate>Cancelar</button><button class="btn btn-primario" value="salvar">Importar</button></div></div>`;
  abrirModal(html, async () => {
    const meses = new Set(r.meses);
    const ops = [];
    for (const col of ["despesas", "cartoes", "rendas", "faturas"]) {
      S[col].filter((x) => meses.has(x.mes)).forEach((x) => ops.push({ tipo: "delete", col, id: x.id }));
    }
    r.despesas.forEach((d) => ops.push({ tipo: "add", col: "despesas", dados: d }));
    r.cartoes.forEach((d) => ops.push({ tipo: "add", col: "cartoes", dados: { ...d, grupo: null, origem: "planilha" } }));
    r.rendas.forEach((d) => ops.push({ tipo: "add", col: "rendas", dados: d }));
    r.faturas.forEach((f) => ops.push({ tipo: "add", col: "faturas", id: faturaId(f.mes, f.cartao), dados: f }));
    toast("Importando…");
    await tentar(async () => {
      await store.lote(ops);
      if (cartoes.length !== A.cartoes.length) await salvarAjustes({ cartoes });
    }, `${r.meses.length} meses importados`);
  });
}

async function importarExtrato(arquivo) {
  toast("Lendo extrato…");
  const { formato, transacoes } = parseExtrato(await arquivo.text());
  if (!transacoes.length) return toast("Nenhum lançamento encontrado neste arquivo (esperado OFX ou CSV com data, descrição e valor).");
  const existentes = [...S.despesas, ...S.cartoes, ...S.rendas];
  const novas = filtrarJaExistentes(transacoes, existentes);
  const jaExistiam = transacoes.length - novas.length;
  if (!novas.length) return toast("Tudo já estava importado.");
  const A = aj();
  const totDesp = novas.filter((x) => x.tipo === "despesa").reduce((s, x) => s + x.valor, 0);
  const totRec = novas.filter((x) => x.tipo === "receita").reduce((s, x) => s + x.valor, 0);
  const html = `<h2>Importar extrato (${formato})</h2>
  <p>Encontrei <b>${novas.length} lançamentos novos</b>${jaExistiam ? ` (${jaExistiam} já existiam e serão pulados)` : ""}: ${novas.filter((x) => x.tipo === "despesa").length} despesas (${brl(totDesp)}) e ${novas.filter((x) => x.tipo === "receita").length} entradas (${brl(totRec)}).</p>
  <div class="segmentado" role="radiogroup" aria-label="Destino das despesas">
    <label><input type="radio" name="destino" value="avulsa" checked><span><b>Despesa avulsa</b><small>fora do cartão</small></span></label>
    <label><input type="radio" name="destino" value="cartao"><span><b>Compra no cartão</b><small>à vista</small></span></label>
  </div>
  <label class="campo"><span>Cartão (se escolher compra no cartão)</span><select name="cartao">${opcoes(A.cartoes, A.cartoes[0])}</select></label>
  <p class="dica">Despesas avulsas entram na categoria Essencial (Casa, Mercado, Transporte, Saúde) ou Estilo de vida. Desmarque o que não quiser importar.</p>
  <div class="lista-extrato">${novas.map((x, i) => `<label class="linha-extrato"><input type="checkbox" name="incluir" value="${i}" checked><span>${x.data.slice(8)}/${x.data.slice(5, 7)} · ${esc(x.descricao)}</span><span class="num">${x.tipo === "despesa" ? "−" : "+"}${brl(x.valor)}</span></label>`).join("")}</div>
  <div class="modal-acoes"><span></span><div><button class="btn" value="cancelar" formnovalidate>Cancelar</button><button class="btn btn-primario" value="salvar">Importar</button></div></div>`;
  abrirModal(html, async (_, __, form) => {
    const destino = form.querySelector('[name="destino"]:checked')?.value || "avulsa";
    const cartao = form.querySelector('[name="cartao"]')?.value || A.cartoes[0];
    const indices = [...form.querySelectorAll('[name="incluir"]:checked')].map((el) => Number(el.value));
    if (!indices.length) { toast("Nada selecionado"); return false; }
    const catEssencial = A.categorias.find((c) => c.nome === "Essencial")?.nome || A.categorias[0].nome;
    const catEstilo = A.categorias.find((c) => c.nome === "Estilo de vida")?.nome || catEssencial;
    const ops = [];
    for (const i of indices) {
      const x = novas[i];
      if (x.tipo === "receita") {
        ops.push({ tipo: "add", col: "rendas", dados: { mes: x.mes, tipo: "salario", descricao: x.descricao, valor: x.valor, pessoa: "Casal", recebido: true, origem: "extrato" } });
      } else if (destino === "cartao") {
        ops.push({ tipo: "add", col: "cartoes", dados: { mes: x.mes, descricao: x.descricao, cartao, valor: x.valor, parcelaAtual: 1, parcelaTotal: 1, quem: "Casal", tipo: x.tipoGasto, grupo: null, origem: "extrato" } });
      } else {
        const categoria = ["Casa", "Mercado", "Transporte", "Saúde"].includes(x.tipoGasto) ? catEssencial : catEstilo;
        ops.push({ tipo: "add", col: "despesas", dados: { mes: x.mes, descricao: x.descricao, valor: x.valor, status: "Pendente", categoria, tipo: x.tipoGasto, recorrente: false, origem: "extrato" } });
      }
    }
    await tentar(() => store.lote(ops), `${ops.length} lançamentos importados`);
  });
}

function baixarCsv(nome, csv) {
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = nome;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function exportarBackup() {
  const dados = montarBackup({ ajustes: S.ajustes, ...Object.fromEntries(COLECOES.map((c) => [c, S[c]])) });
  const blob = new Blob([JSON.stringify(dados, null, 1)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `financas-casal-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function baixarBackupAutomatico() {
  const b = lerBackupAutomatico(localStorage);
  if (!b) return toast("Ainda não há cópia automática guardada");
  const blob = new Blob([JSON.stringify(b, null, 1)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `financas-casal-auto-${String(b.exportadoEm || "").slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast("Cópia automática baixada");
}
async function restaurarBackup(arquivo) {
  let dados;
  try { dados = JSON.parse(await arquivo.text()); } catch { return toast("Arquivo de backup inválido: não consegui ler o JSON. Confira se o arquivo não foi alterado."); }
  const v = validarBackup(dados);
  if (!v.ok) return toast("Backup inválido: " + v.erros.slice(0, 2).join(" "));
  const total = contarItensBackup(dados);
  if (!confirm(`Restaurar ${total} lançamentos deste backup? Itens com o mesmo identificador serão sobrescritos.`)) return;
  const ops = [];
  for (const col of COLECOES) {
    (dados[col] || []).forEach(({ id, ...resto }) => ops.push({ tipo: "add", col, id, dados: migrarItem(resto) }));
  }
  await tentar(async () => { await store.lote(ops); if (dados.ajustes) await store.salvarAjustes(migrarAjustes(dados.ajustes)); }, "Backup restaurado");
}

// ---------------------------------------------------------------------
// Backup automático (neste navegador, sem sair do aparelho)
// ---------------------------------------------------------------------
// Ao abrir o app e sempre que os dados mudam, guarda uma cópia completa em
// JSON no localStorage — no máximo 1x por dia, mantendo as 3 cópias mais
// recentes. É um "plano B" se o Firebase ficar fora do ar ou alguém apagar
// algo sem querer: a cópia pode ser baixada e restaurada em Ajustes → Backup.
// O botão manual de exportação continua existindo (é o backup para guardar fora).
let backupTimer = null;
function fazerBackupAutomatico() {
  try {
    salvarBackupAutomatico(localStorage, { ajustes: S.ajustes, ...Object.fromEntries(COLECOES.map((c) => [c, S[c]])) });
  } catch (e) { console.error("backup automático", e); }
}
function agendarBackupAutomatico() {
  // espera os dados assentarem (vários snapshots chegam juntos ao abrir)
  clearTimeout(backupTimer);
  backupTimer = setTimeout(fazerBackupAutomatico, 8000);
}
function textoUltimoBackupAuto() {
  const iso = (() => { try { return localStorage.getItem(CHAVE_BACKUP_AUTO_DATA); } catch { return null; } })();
  if (!iso) return "ainda não há cópia automática";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "ainda não há cópia automática" : `última cópia automática: ${d.toLocaleDateString("pt-BR")} às ${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;
}

// =====================================================================
// Eventos
// =====================================================================
function irPara(aba) {
  S.aba = abaValida(aba);
  aba = S.aba;
  history.replaceState(null, "", "#" + aba);
  render();
  window.scrollTo({ top: 0 });
}
function mudarMes(novo) {
  S.mes = novo;
  localStorage.setItem("fc_mes", novo);
  render();
}
const ciclo = { Pendente: "Pago", Pago: "Reservado", Reservado: "Pendente" };

document.addEventListener("click", async (e) => {
  if (Date.now() < toqueLongoIgnorarAte) return; // clique do dedo ao soltar depois de um toque longo
  const el = e.target.closest("[data-acao]");
  if (!el || el.closest("#modal-form")) return;
  const { acao, id } = el.dataset;
  const c = () => calcMes(S.mes);
  switch (acao) {
    case "ir": return irPara(el.dataset.aba);
    case "mais": return abrirMais();
    case "nova-conta": return formConta(null);
    case "editar-conta": { const cta = S.patrimonio.find((x) => x.id === el.dataset.id); return cta && formConta(cta); }
    case "ir-categoria": {
      const cat = el.dataset.categoria;
      S.aba = "despesas";
      history.replaceState(null, "", "#despesas");
      render();
      window.scrollTo({ top: 0 });
      document.querySelector(`#tela .grupo-categoria[data-categoria="${CSS.escape(cat)}"]`)?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    case "mes-anterior": return mudarMes(somaMes(S.mes, -1));
    case "mes-proximo": return mudarMes(somaMes(S.mes, 1));
    case "novo":
      if (S.aba === "despesas") {
        if (S.filtroDesp === "cartoes") return formCartao();
        if (S.filtroDesp === "fixas" || S.filtroDesp === "avulsas") return formFixa(null, S.filtroDesp === "fixas");
        return escolherDespesa();
      }
      return escolherNovo();
    case "nova-fixa": return formFixa(null, el.dataset.fixa !== "0");
    case "filtro-desp": S.filtroDesp = el.dataset.f; return render();
    case "toggle-fixa": {
      const d = S.despesas.find((x) => x.id === id);
      const fixa = d.recorrente === false;
      return tentar(() => store.atualizar("despesas", id, { recorrente: fixa }), fixa ? "Agora é fixa: vai para os próximos meses" : "Agora é avulsa: só neste mês");
    }
    case "novo-cartao": return formCartao();
    case "nova-renda": return formRenda(null, el.dataset.tipo);
    case "editar-fixa": return formFixa(S.despesas.find((x) => x.id === id));
    case "editar-cartao": return formCartao(S.cartoes.find((x) => x.id === id));
    case "editar-renda": return formRenda(S.rendas.find((x) => x.id === id));
    case "editar-fatura": return formFatura(el.dataset.cartao);
    case "ir-cartao": S.filtroCartao = el.dataset.cartao; S.filtroDesp = "cartoes"; return irPara("despesas");
    case "rolar-cartoes": return document.getElementById("secao-cartoes")?.scrollIntoView({ behavior: "smooth", block: "start" });
    case "filtro-cartao": S.filtroCartao = el.dataset.cartao; return render();
    case "periodo": S.periodo = Number(el.dataset.n); return render();
    case "ano-sobras": S.anoSobras = el.dataset.ano; return render();
    case "sub-sobras": S.subSobras = el.dataset.sub; return render();
    case "horizonte": S.horizonte = Number(el.dataset.n); return render();
    case "nova-meta": return formMeta(null, el.dataset.tipo);
    case "editar-meta": return formMeta(S.metas.find((x) => x.id === id));
    case "novo-aporte": return formAporte(S.metas.find((x) => x.id === id));
    case "editar-aporte": { const a = S.aportes.find((x) => x.id === id); return a && formAporte(S.metas.find((m) => m.id === a.metaId), a); }
    case "ir-mes": S.mes = el.dataset.mes; localStorage.setItem("fc_mes", S.mes); return irPara("resumo");
    case "status-fixa": {
      const d = S.despesas.find((x) => x.id === id);
      return tentar(() => store.atualizar("despesas", id, { status: ciclo[d.status] || "Pago" }));
    }
    case "status-fatura": {
      const f = c().faturas.find((x) => x.nome === id);
      return tentar(() => store.definir("faturas", faturaId(S.mes, id), { mes: S.mes, cartao: id, status: f?.status === "Pago" ? "Pendente" : "Pago", valorInformado: f?.informado ?? null }));
    }
    case "toggle-recebido": {
      const r = S.rendas.find((x) => x.id === id);
      return tentar(() => store.atualizar("rendas", id, { recebido: !r.recebido }));
    }
    case "copiar-fixas": {
      const ops = opsCopiarFixas();
      if (!ops.length) return toast("Nada novo para copiar");
      return tentar(() => store.lote(ops), `${ops.length} despesas copiadas`);
    }
    case "copiar-salarios": {
      const ops = opsCopiarSalarios();
      return tentar(() => store.lote(ops), `${ops.length} salários copiados`);
    }
    case "copiar-mes": {
      const ops = [...opsCopiarFixas(), ...opsCopiarSalarios()];
      if (!ops.length) return toast("Nada para copiar");
      return tentar(() => store.lote(ops), `${ops.length} lançamentos copiados`);
    }
    case "add-lista": {
      const lista = el.dataset.lista;
      const inp = $("#add-" + lista);
      const v = inp.value.trim();
      if (!v) return;
      const atual = aj()[lista];
      if (atual.some((x) => semAcento(x) === semAcento(v))) return toast("Já existe");
      return tentar(() => salvarAjustes({ [lista]: [...atual, v] }), "Adicionado");
    }
    case "remover-lista": {
      const lista = el.dataset.lista;
      return tentar(() => salvarAjustes({ [lista]: aj()[lista].filter((x) => x !== el.dataset.valor) }));
    }
    case "salvar-categorias": {
      const cats = aj().categorias.map((cat, i) => ({
        nome: ($(`[data-cat-nome="${i}"]`).value || cat.nome).trim(),
        ideal: Number($(`[data-cat-ideal="${i}"]`).value) || 0,
        teto: Math.max(0, dinheiro($(`[data-cat-teto="${i}"]`).value) || 0)
      }));
      const somaPct = cats.reduce((s, x) => s + x.ideal, 0);
      return tentar(() => salvarAjustes({ categorias: cats, categoriaFaturas: $("#cat-faturas").value }), somaPct === 100 ? "Categorias salvas" : `Salvo (os % somam ${somaPct}%)`);
    }
    case "salvar-cartoes-config": {
      const cfg = {};
      let invalido = false;
      document.querySelectorAll("[data-cfg]").forEach((inp) => {
        const nome = inp.dataset.cfg, campo = inp.dataset.campo, texto = inp.value.trim();
        if (!texto) return;
        if (campo === "limite") {
          const v = dinheiro(texto);
          if (v === null || v <= 0) return (invalido = true);
          (cfg[nome] ||= {}).limite = v;
        } else {
          const dia = Number(texto);
          if (!Number.isInteger(dia) || dia < 1 || dia > 31) return (invalido = true);
          (cfg[nome] ||= {})[campo] = dia;
        }
      });
      if (invalido) return toast("Confira os valores: dias de 1 a 31 e limite maior que zero");
      return tentar(() => salvarAjustes({ configCartoes: cfg }), "Cartões salvos");
    }
    case "baixar-ics": {
      const ics = gerarIcs(aj(), hojeISO());
      if (!ics) return toast("Informe e salve o dia de vencimento de pelo menos um cartão");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }));
      a.download = "vencimentos-cartoes.ics";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      return;
    }
    case "ano-relatorio": S.anoRel = Number(el.dataset.ano); return render();
    case "exportar-relatorio-mes": baixarCsv(`relatorio-${S.mes}.csv`, csvResumoMensal(resumoMensal(dadosApp(), aj(), S.mes))); return toast("CSV do mês baixado");
    case "exportar-lancamentos-mes": baixarCsv(`lancamentos-${S.mes}.csv`, csvLancamentos(listarLancamentos(dadosApp(), S.mes, S.mes))); return toast("CSV do mês baixado");
    case "exportar-lancamentos-ano": baixarCsv(`lancamentos-${S.anoRel}.csv`, csvLancamentos(listarLancamentos(dadosApp(), `${S.anoRel}-01`, `${S.anoRel}-12`))); return toast("CSV do ano baixado");
    case "exportar-anual": baixarCsv(`relatorio-anual-${S.anoRel}.csv`, csvAnual(resumoAnual(dadosApp(), aj(), S.anoRel))); return toast("CSV anual baixado");
    case "imprimir-relatorio": window.print(); return;
    case "ir-mes": if (el.dataset.mes) mudarMes(el.dataset.mes); return;
    case "acerto-quitar": {
      const a = calcularAcerto(dadosApp(), aj(), S.mes, S.acertos);
      if (a.acertado || a.restante <= 0) return toast("Nada a acertar neste mês");
      return tentar(() => store.adicionar("acertos", { mes: S.mes, de: a.devedor, para: a.credor, valor: a.restante }), "Acerto registrado");
    }
    case "acerto-desfazer": return tentar(() => store.remover("acertos", el.dataset.id), "Acerto desfeito");
    case "salvar-pix": {
      const chavePix = { JP: document.getElementById("pix-JP")?.value.trim() || "", Duda: document.getElementById("pix-Duda")?.value.trim() || "" };
      return tentar(() => salvarAjustes({ chavePix }), "Chaves Pix salvas");
    }
    case "copiar-pix": {
      const pessoa = el.dataset.pessoa;
      const chave = aj().chavePix?.[pessoa];
      if (!chave) return toast(`Cadastre a chave Pix de ${pessoa} em Ajustes`);
      try {
        await navigator.clipboard.writeText(chave);
        return toast(`Chave Pix de ${pessoa} copiada`);
      } catch {
        const area = document.createElement("textarea");
        area.value = chave;
        document.body.appendChild(area);
        area.select();
        const ok = document.execCommand("copy");
        area.remove();
        return toast(ok ? `Chave Pix de ${pessoa} copiada` : "Não consegui copiar — copie em Ajustes");
      }
    }
    case "exportar": return exportarBackup();
    case "exportar-auto": return baixarBackupAutomatico();
    case "alternar-menu": {
      const oculto = !$("#app").classList.contains("menu-oculto");
      aplicarMenu(oculto);
      try { localStorage.setItem("fc_menu_oculto", oculto ? "1" : "0"); } catch {}
      return;
    }
    case "sair": return tentar(() => store.sair());
  }
});

document.addEventListener("input", (e) => {
  if (e.target.id === "busca") { S.busca = e.target.value; aplicarBusca(); }
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && e.target.id?.startsWith("add-")) {
    e.preventDefault();
    document.querySelector(`[data-acao="add-lista"][data-lista="${e.target.id.slice(4)}"]`)?.click();
  }
});
document.addEventListener("change", (e) => {
  if (e.target.id === "input-mes" && e.target.value) mudarMes(e.target.value);
  if (e.target.classList?.contains("cor-cartao")) {
    const cores = { ...aj().coresCartoes, [e.target.dataset.cartao]: e.target.value };
    tentar(() => salvarAjustes({ coresCartoes: cores }), "Cor salva");
  }
  if (e.target.id === "arquivo-xlsx" && e.target.files[0]) { importarXlsx(e.target.files[0]); e.target.value = ""; }
  if (e.target.id === "arquivo-extrato" && e.target.files[0]) { importarExtrato(e.target.files[0]); e.target.value = ""; }
  if (e.target.id === "arquivo-backup" && e.target.files[0]) { restaurarBackup(e.target.files[0]); e.target.value = ""; }
});
$("#modal").addEventListener("click", (e) => { if (Date.now() < toqueLongoIgnorarAte) return; if (e.target === modal()) modal().close(); });
window.addEventListener("hashchange", () => { const a = location.hash.slice(1); if (a && abaValida(a) !== S.aba) irPara(a); });
window.addEventListener("online", renderTopo);
window.addEventListener("offline", renderTopo);

// Toque longo (segurar) abre a edição do lançamento — o mesmo formulário
// do toque simples. O clique que o dedo gera ao soltar é ignorado por 400ms,
// senão ele cairia no fundo do modal que acabou de abrir e o fecharia.
let timerToqueLongo = null, linhaToqueLongo = null, toqueLongoIgnorarAte = 0, toqueLongoX = 0, toqueLongoY = 0;
function cancelarToqueLongo() {
  clearTimeout(timerToqueLongo);
  timerToqueLongo = null;
  linhaToqueLongo?.classList.remove("pressionando");
  linhaToqueLongo = null;
}
$("#tela").addEventListener("pointerdown", (e) => {
  if (e.button !== undefined && e.button !== 0) return; // botão direito não conta
  const alvo = e.target.closest?.('.linha-info[data-acao^="editar-"]');
  if (!alvo) return; // status, etiqueta e cartões não abrem edição com toque longo
  toqueLongoX = e.clientX;
  toqueLongoY = e.clientY;
  linhaToqueLongo = alvo.closest(".linha");
  linhaToqueLongo?.classList.add("pressionando");
  timerToqueLongo = setTimeout(() => {
    timerToqueLongo = null;
    linhaToqueLongo?.classList.remove("pressionando");
    linhaToqueLongo = null;
    alvo.click(); // abre o formulário pelo mesmo caminho do toque simples
    toqueLongoIgnorarAte = Date.now() + 400;
    navigator.vibrate?.(15);
  }, 550);
});
$("#tela").addEventListener("pointermove", (e) => {
  if (!timerToqueLongo) return;
  if (Math.hypot(e.clientX - toqueLongoX, e.clientY - toqueLongoY) > 12) cancelarToqueLongo(); // deslizou: é rolagem
});
$("#tela").addEventListener("pointerup", cancelarToqueLongo);
$("#tela").addEventListener("pointercancel", cancelarToqueLongo);

// Swipe lateral troca de mês no celular (fora de listas roláveis horizontais)
let toqueX = null, toqueY = null;
$("#tela").addEventListener("touchstart", (e) => { if (e.target.closest(".rolagem,canvas")) return; toqueX = e.touches[0].clientX; toqueY = e.touches[0].clientY; }, { passive: true });
$("#tela").addEventListener("touchend", (e) => {
  if (toqueX === null) return;
  const dx = e.changedTouches[0].clientX - toqueX, dy = e.changedTouches[0].clientY - toqueY;
  toqueX = null;
  if (Math.abs(dx) > 80 && Math.abs(dx) > Math.abs(dy) * 2) mudarMes(somaMes(S.mes, dx < 0 ? 1 : -1));
}, { passive: true });

// =====================================================================
// Inicialização
// =====================================================================
let cancelar = [];
function ligarDados() {
  cancelar.forEach((f) => f());
  cancelar = COLECOES.map((col) => store.observar(col, (itens) => { S[col] = (itens || []).map(migrarItem); agendarRender(); agendarBackupAutomatico(); }));
  cancelar.push(store.observarAjustes((a) => { S.ajustes = migrarAjustes(a); agendarRender(); agendarBackupAutomatico(); }));
  agendarBackupAutomatico(); // ao abrir: guarda uma cópia recente quando os dados chegarem (respeita o intervalo de 1 dia)
}
let renderPendente = false;
function agendarRender() {
  if (renderPendente) return;
  renderPendente = true;
  requestAnimationFrame(() => {
    renderPendente = false;
    // não re-renderiza por baixo de um formulário aberto (evita perder o que está sendo digitado)
    if (modal().open && S.aba !== "graficos" && S.aba !== "sobras") { setTimeout(agendarRender, 400); return; }
    render();
  });
}

function aplicarMenu(oculto) {
  $("#app").classList.toggle("menu-oculto", oculto);
  const b = $("#btn-menu");
  b.setAttribute("aria-label", oculto ? "Mostrar menu" : "Ocultar menu");
  b.title = oculto ? "Mostrar menu" : "Ocultar menu";
  b.setAttribute("aria-expanded", String(!oculto));
  if (S.aba === "graficos" || S.aba === "sobras") setTimeout(() => S.graficos.forEach((g) => g.resize()), 50);
}
aplicarMenu(localStorage.getItem("fc_menu_oculto") === "1");

function mostrarErro(e) {
  const p = $("#erro-login");
  p.textContent = e.message || String(e);
  p.hidden = false;
}

$("#btn-entrar").addEventListener("click", () => store.entrar().catch(mostrarErro));
$("#aviso-local").hidden = firebaseConfigurado;

store.iniciar((usuario) => {
  S.usuario = usuario;
  $("#tela-login").hidden = Boolean(usuario);
  $("#app").hidden = !usuario;
  if (usuario) { ligarDados(); render(); }
  else { cancelar.forEach((f) => f()); cancelar = []; }
}, mostrarErro).catch((e) => {
  $("#tela-login").hidden = false;
  mostrarErro(new Error("Não foi possível conectar ao Firebase: " + e.message));
});

if ("serviceWorker" in navigator && location.protocol === "https:") {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
