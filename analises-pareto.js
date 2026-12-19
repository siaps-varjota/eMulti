// ======================================================================
// analises-pareto.js
// Aba "Análises" (substitui "Notas metodológicas"): onde estão os pontos
// perdidos da nota final (Pareto 80/20), resultado por equipe/quadrimestre
// e prioridades de acompanhamento (regras fixas; IA opcional).
// Cálculo: para cada equipe e quadrimestre escolhidos, usa a MESMA
// metodologia do painel (média do M1/M2 de cada mês, cada um com sua
// janela móvel de 4 meses, e nota = pontos M1 x 6 + pontos M2 x 4).
// ======================================================================
import {
  colsProfissionalNumeradas,
  estadoApp, EQUIPES, QUAD_LABELS, CLASS_PILL_HEX, calcularSerieTendencia, classificarM1, classificarM2,
  classificarDesempenho, createMultiSelect, escapeHtml, filtrarLinhasPorEquipe,
  filtrarAtividadesColetivasPorEquipe, suffixedName, monthShortLabel,
  sheetToRows, colIndex, colRespParticipantes, normalizeText, normalizarNomeProf, nomeEhDaEmulti,
  criarLigacaoAtividades, criarFiltroResponsavelEmulti, parseBRDate, nomeEhDaEmultiDasEquipes,
  equipeColIndex, equipesDaUnidade,
  equipesDaEmultiDoProfissional, limparNomeResponsavel, isMesFuturo,
  colPendencias, pessoasExcluidasPorPendencia, filtrarLinhasPorPendencia
} from './nucleo.js';
import { profissionalColIndex } from './listas.js';
import { latestRawSheets, latestWb } from './app.js';
import {
  PESOS, NOME_INDICADOR, PONTOS_CLASSE, fmtNum, linhasDePerda, agregarPareto, gerarPrioridadesRegras,
  calcularFaixa, textosFaixa, rotuloRisco
} from './analises-pareto-core.js';

// IA opcional: endereço da função serverless que devolve {resumo, prioridades}.
// Vazio = só regras fixas. Também pode ser definido em window.EMULTI_IA_URL.
var URL_IA = 'https://saude-bucal-varjota.vercel.app/api/sugerir-acoes';

var estado = { quads: [], equipes: [], indicador: 'todos', profissional: '', profMs: null, cache: { wb: null, mapa: {} }, chart: null, resultados: [], montado: false, analise: null,
  profFiltroEq: '', profGrupos: null, paretoProfAberto: false, chartsProf: [], paretoNotaAberto: false, chartNota: null }; // profFiltroEq: pill de eMulti escolhida no card "Nota obtida por profissional" ('' = todas)

function el(id) { return document.getElementById(id); }

// ---------- períodos ----------
function mesesDoQuad(ano, q) {
  var hoje = new Date(), out = [];
  for (var i = 0; i < 4; i++) {
    var d = new Date(ano, q * 4 + i, 1);
    if (d <= hoje) out.push(d);
  }
  return out.length ? out : [new Date(ano, q * 4, 1)];
}
function rotuloQuad(ano, q) {
  var parcial = mesesDoQuad(ano, q).length < 4 ? ' (parcial)' : '';
  return QUAD_LABELS[q] + '/' + ano + parcial;
}
function opcoesQuad() {
  var hoje = new Date(), ano = hoje.getFullYear(), qAtual = Math.floor(hoje.getMonth() / 4), out = [];
  for (var a = ano; a >= ano - 2; a--) {
    for (var q = 2; q >= 0; q--) {
      if (a === ano && q > qAtual) continue;
      out.push({ value: a + '-' + q, label: QUAD_LABELS[q] + '/' + a });
    }
  }
  return out;
}

// ---------- cálculo por equipe/quadrimestre ----------
function comEquipe(eq, fn) {
  var salvo = estadoApp.currentEquipes, salvoOv = estadoApp.officialOverrides, salvoUn = estadoApp.currentUnidades;
  estadoApp.currentEquipes = [eq];
  estadoApp.currentUnidades = []; // a aba Análises tem filtros próprios, não usa a unidade do topo
  // Valores oficiais são da equipe inteira: com profissional escolhido, usa só o cálculo das linhas dele.
  if (estado.profissional) estadoApp.officialOverrides = {};
  try { return fn(); } finally { estadoApp.currentEquipes = salvo; estadoApp.officialOverrides = salvoOv; estadoApp.currentUnidades = salvoUn; }
}

function colsProfPart(header) {
  return [colRespParticipantes(header)].concat(colsProfissionalNumeradas(header))
    .filter(function (i) { return i >= 0; });
}
function chaveProf(nome) { return normalizarNomeProf(nome); }

// Reduz o workbook de UMA equipe às linhas de UM profissional:
//  - Atendimentos: só os atendimentos dele;
//  - Participantes Ativ. Coletiva: só as linhas em que ele é responsável/profissional;
//  - Resumo Atividade Coletiva: só as atividades ligadas a essas linhas;
//  - Resumo Reuniões: só as reuniões com coluna de profissional/responsável que o inclua
//    (sem essa coluna na aba, nenhuma reunião é atribuída a ele);
//  - TOTAL RELATÓRIO AC: zerado (é total da equipe, não dá para atribuir a um profissional).
function filtrarWbPorProfissional(wb, nomeProf) {
  var alvo = chaveProf(nomeProf);
  // eMulti da linha (coluna "Equipe - Unidade"); sem coluna ou sem eMulti conhecida nela, vale a
  // equipe ativa do cálculo (comEquipe/comEquipes).
  function profEhDaEmultiDaLinha(equipeCelula) {
    var eqs = equipeCelula !== null && equipeCelula !== undefined ? equipesDaUnidade(equipeCelula) : [];
    if (!eqs.length) eqs = estadoApp.currentEquipes || [];
    return nomeEhDaEmultiDasEquipes(nomeProf, eqs);
  }
  var out = { SheetNames: wb.SheetNames.slice(), Sheets: {} };
  Object.keys(wb.Sheets).forEach(function (k) { out.Sheets[k] = wb.Sheets[k]; });
  function rows(base) { var ws = out.Sheets[suffixedName(base)]; return ws ? sheetToRows(ws) : null; }
  function set(base, linhas) { out.Sheets[suffixedName(base)] = linhas; }

  var at = rows('Atendimentos');
  if (at && at.length) {
    var iP = profissionalColIndex(at[0]);
    set('Atendimentos', [at[0]].concat(iP < 0 ? [] : at.slice(1).filter(function (r) { return chaveProf(r[iP]) === alvo; })));
  }
  var part = rows('Participantes Ativ. Coletiva'), partF = null;
  if (part && part.length) {
    var iRespP = colRespParticipantes(part[0]);
    var colsSec = colsProfPart(part[0]).filter(function (ci) { return ci !== iRespP; });
    var iEqP = equipeColIndex(part[0]);
    var filtroResp = criarFiltroResponsavelEmulti(part[0]); // responsável fora da eMulti da linha: atividade excluída
    partF = [part[0]].concat(part.slice(1).filter(function (r) {
      if (!filtroResp.ok(r)) return false;
      if (iRespP >= 0 && chaveProf(r[iRespP]) === alvo) return true;
      // Como secundário, só conta se ele é da eMulti da linha: a coletiva é da eMulti do
      // responsável, e um profissional de outra eMulti que só participou não leva crédito por ela.
      return colsSec.some(function (ci) { return chaveProf(r[ci]) === alvo; })
        && profEhDaEmultiDaLinha(iEqP >= 0 ? r[iEqP] : null);
    }));
    set('Participantes Ativ. Coletiva', partF);
  }
  var rac = rows('Resumo Atividade Coletiva');
  if (rac && rac.length) {
    var lig = partF ? criarLigacaoAtividades(partF, rac[0]) : null;
    set('Resumo Atividade Coletiva', [rac[0]].concat(lig ? rac.slice(1).filter(function (r) { return lig.total(r) !== undefined; }) : []));
  }
  var rr = rows('Resumo Reuniões');
  if (rr && rr.length) {
    var colsRr = [], colsRrResp = [];
    rr[0].forEach(function (h, i) {
      var t = normalizeText(h);
      if (t.indexOf('RESPONSAVEL') >= 0) { colsRr.push(i); colsRrResp.push(i); }
      else if (t.indexOf('PROFISSIONAL') >= 0) colsRr.push(i);
    });
    var iEqRr = equipeColIndex(rr[0]);
    set('Resumo Reuniões', [rr[0]].concat(rr.slice(1).filter(function (r) {
      // Mesma regra das coletivas: de outra eMulti, só conta a reunião em que ele é o responsável.
      var cols = profEhDaEmultiDaLinha(iEqRr >= 0 ? r[iEqRr] : null) ? colsRr : colsRrResp;
      return cols.some(function (ci) { return chaveProf(r[ci]) === alvo; });
    })));
  }
  var ac = rows('TOTAL RELATÓRIO AC');
  if (ac && ac.length) set('TOTAL RELATÓRIO AC', [ac[0]]);
  return out;
}

function construirWb(eq) {
  // Mesma montagem do carregamento do painel (app.js construirWb), mas para UMA equipe:
  // pessoas com pendência que exclui do cálculo (Óbito, Mudou-se, Inconsistência) saem de
  // Atendimentos e Participantes, como na Visão geral — senão o M1 daqui fica diferente.
  var brutas = latestRawSheets;
  var algumaPend = ['Atendimentos', 'Participantes Ativ. Coletiva'].some(function (n) {
    var m = brutas[n]; return m && m.length && colPendencias(m[0]) >= 0;
  });
  var fonte = brutas;
  if (algumaPend) {
    var excl = pessoasExcluidasPorPendencia(brutas);
    fonte = Object.assign({}, brutas);
    fonte['Atendimentos'] = filtrarLinhasPorPendencia(brutas['Atendimentos'], excl, 'nome', 'data_hora');
    fonte['Participantes Ativ. Coletiva'] = filtrarLinhasPorPendencia(brutas['Participantes Ativ. Coletiva'], excl, 'participante', 'data');
  }
  function montar(origem) {
    var wb = { SheetNames: [], Sheets: {} };
    var ativ = filtrarAtividadesColetivasPorEquipe(origem['Participantes Ativ. Coletiva'], origem['Resumo Atividade Coletiva'], [eq]);
    Object.keys(origem).forEach(function (nome) {
      var linhas;
      if (nome === 'Participantes Ativ. Coletiva' && ativ.part) linhas = ativ.part;
      else if (nome === 'Resumo Atividade Coletiva' && ativ.rac) linhas = ativ.rac;
      else linhas = filtrarLinhasPorEquipe(origem[nome], [eq]);
      var key = suffixedName(nome);
      wb.Sheets[key] = linhas;
      wb.SheetNames.push(key);
    });
    return wb;
  }
  var wb = montar(fonte);
  if (algumaPend) wb.todas = montar(brutas); // mesma estrutura do painel (listas que mostram todos)
  return wb;
}

function media(vals) {
  var v = vals.filter(function (x) { return x != null && !isNaN(x); });
  return v.length ? v.reduce(function (a, b) { return a + b; }, 0) / v.length : null;
}

function resultadoEquipeQuad(eq, ano, q) {
  if (estado.cache.wb !== latestWb) estado.cache = { wb: latestWb, mapa: {} };
  var chave = eq.key + '|' + ano + '|' + q + '|' + chaveProf(estado.profissional);
  if (estado.cache.mapa[chave]) return estado.cache.mapa[chave];
  var meses = mesesDoQuad(ano, q);
  var res = comEquipe(eq, function () {
    var wb = construirWb(eq);
    if (estado.profissional) wb = filtrarWbPorProfissional(wb, estado.profissional);
    var serie = calcularSerieTendencia(wb, meses[meses.length - 1], meses.length);
    var m1 = media(serie.map(function (p) { return p.m1; }));
    var m2 = media(serie.map(function (p) { return p.m2; }));
    var classeM1 = m1 != null ? classificarM1(m1) : '—';
    var classeM2 = m2 != null ? classificarM2(m2) : '—';
    var p1 = PONTOS_CLASSE[classeM1], p2 = PONTOS_CLASSE[classeM2];
    var nota = (p1 !== undefined && p2 !== undefined) ? p1 * PESOS.M1 + p2 * PESOS.M2 : null;
    var ult = serie[serie.length - 1] || {}; // janela de 4 meses do último mês = janela de referência do quadrimestre
    // Risco de queda e metas: cada mês com sua janela; só o mês em andamento (aberto) ainda muda.
    function mesesFaixa(ind) {
      return serie.map(function (p) {
        return ind === 'M1'
          ? { mes: monthShortLabel(p.mes), valor: p.m1, num: p.numeradorM1, den: p.denominadorM1, aberto: isMesFuturo(p.mes) }
          : { mes: monthShortLabel(p.mes), valor: p.m2, num: p.numeradorM2, den: p.denominadorM2, aberto: isMesFuturo(p.mes) };
      });
    }
    var faixa = { M1: calcularFaixa('M1', mesesFaixa('M1'), classeM1), M2: calcularFaixa('M2', mesesFaixa('M2'), classeM2) };
    return {
      faixa: faixa,
      numM1: ult.numeradorM1, atendInd: ult.atendimentosIndividuais, partCol: ult.participacoesColetivas, numM2: ult.numeradorM2,
      equipe: eq.label + (estado.profissional ? ' — ' + estado.profissional : ''), equipeKey: eq.key, periodo: rotuloQuad(ano, q), ano: ano, q: q,
      m1: m1, m2: m2, classeM1: classeM1, classeM2: classeM2, nota: nota, desempenho: classificarDesempenho(nota),
      meses: serie.map(function (p) { return { mes: monthShortLabel(p.mes), m1: p.m1, m2: p.m2 }; })
    };
  });
  estado.cache.mapa[chave] = res;
  return res;
}

function calcularTudo() {
  var out = [];
  estado.quads.forEach(function (qk) {
    var p = qk.split('-');
    estado.equipes.forEach(function (eq) { out.push(resultadoEquipeQuad(eq, +p[0], +p[1])); });
  });
  return out;
}

// Com mais de uma equipe escolhida, o Pareto mostra cada equipe separada (equipe + indicador),
// sem somar as equipes; com uma equipe só, uma barra por indicador.
function modoPareto() { return estado.equipes.length > 1 ? 'equipe' : 'indicador'; }

// ---------- montagem da tela ----------
function montar() {
  var painel = el('apRaiz');
  if (!painel || estado.montado) return;
  painel.innerHTML =
      '<div class="card ap-card">'
    +   '<div class="ap-topo">'
    +     '<h3 class="ap-titulo">Análises — onde estão os pontos perdidos</h3>'
    +     '<button type="button" class="pdf-btn ap-pdf-btn" id="apPdf"><span>Gerar PDF</span></button>'
    +   '</div>'
    +   '<p class="ap-sub">A nota final do Componente III vale até 10 pontos (M1 pesa 6 e M2 pesa 4). O gráfico de Pareto mostra quanto cada indicador deixa de somar; os itens que, juntos, respondem por cerca de 80% da perda são os que mais compensam acompanhar primeiro.</p>'
    +   '<div class="ap-filtros">'
    +     '<div class="list-month-filter"><label class="list-month-filter-label">Quadrimestre</label><div class="ms-wrap" id="apQuadMs"></div></div>'
    +     '<div class="list-month-filter"><label class="list-month-filter-label">Equipe</label><div class="ms-wrap" id="apEquipeMs"></div></div>'
    +     '<div class="list-month-filter"><label class="list-month-filter-label">Indicador</label><div class="ms-wrap" id="apIndMs"></div></div>'
    +     '<div class="list-month-filter"><label class="list-month-filter-label">Profissional</label><div class="ms-wrap" id="apProfMs"></div></div>'
    +   '</div>'
    + '</div>'
    + '<div id="apCorpo"></div>';

  var opts = opcoesQuad();
  var qAtual = Math.floor(new Date().getMonth() / 4), anoAtual = new Date().getFullYear();
  estado.quads = [anoAtual + '-' + qAtual];
  estado.equipes = EQUIPES.slice();

  var quadMs = createMultiSelect(el('apQuadMs'), {
    placeholder: 'Selecione', multi: true, search: false,
    onChange: function (keys) { estado.quads = keys.length ? keys : [anoAtual + '-' + qAtual]; estado.analise = null; renderizar(); }
  });
  quadMs.setOptions(opts); quadMs.setSelected(estado.quads);

  var eqMs = createMultiSelect(el('apEquipeMs'), {
    placeholder: 'Todas', multi: true, search: false,
    onChange: function (keys) {
      estado.equipes = keys.length ? EQUIPES.filter(function (e) { return keys.indexOf(e.key) >= 0; }) : EQUIPES.slice();
      atualizarOpcoesProf();
      estado.analise = null; renderizar();
    }
  });
  eqMs.setOptions(EQUIPES.map(function (e) { return { value: e.key, label: e.label }; }));
  eqMs.setSelected([]);

  var indMs = createMultiSelect(el('apIndMs'), {
    placeholder: 'Todos', multi: false, search: false,
    onChange: function (keys) { estado.indicador = keys[0] || 'todos'; estado.analise = null; renderizar(); }
  });
  indMs.setOptions([{ value: 'todos', label: 'Todos' }, { value: 'M1', label: 'M1 — Média de atendimentos' }, { value: 'M2', label: 'M2 — Ações compartilhadas' }]);
  indMs.setSelected(['todos']);

  estado.profMs = createMultiSelect(el('apProfMs'), {
    placeholder: 'Todos', multi: false, search: false,
    onChange: function (keys) { estado.profissional = keys[0] || ''; estado.analise = null; renderizar(); }
  });
  atualizarOpcoesProf();

  var btnPdf = el('apPdf');
  if (btnPdf) btnPdf.addEventListener('click', gerarPdf);

  estado.montado = true;
}

// Profissionais da eMulti que aparecem nas equipes dadas (Atendimentos + atividades coletivas).
function listarProfissionais(equipes) {
  var nomes = {};
  function add(nome) {
    // Sem o aviso "(Responsável sem vínculo com a eMulti …)" que a planilha cola no nome.
    nome = limparNomeResponsavel(nome);
    if (nome && nomeEhDaEmulti(nome) && !nomes[chaveProf(nome)]) nomes[chaveProf(nome)] = nome;
  }
  if (latestRawSheets && latestRawSheets['Atendimentos']) {
    var at = filtrarLinhasPorEquipe(sheetToRows(latestRawSheets['Atendimentos']), equipes);
    var iP = at.length ? profissionalColIndex(at[0]) : -1;
    if (iP >= 0) at.slice(1).forEach(function (r) { add(r[iP]); });
  }
  if (latestRawSheets && latestRawSheets['Participantes Ativ. Coletiva']) {
    var pa = filtrarLinhasPorEquipe(sheetToRows(latestRawSheets['Participantes Ativ. Coletiva']), equipes);
    if (pa.length) {
      var cols = colsProfPart(pa[0]);
      pa.slice(1).forEach(function (r) { cols.forEach(function (ci) { add(r[ci]); }); });
    }
  }
  return Object.keys(nomes).map(function (k) { return nomes[k]; }).sort(function (a, b) { return a.localeCompare(b, 'pt-BR'); });
}

function atualizarOpcoesProf() {
  if (!estado.profMs) return;
  var lista = listarProfissionais(estado.equipes);
  estado.profMs.setOptions([{ value: '', label: 'Todos' }].concat(lista.map(function (n) { return { value: n, label: n }; })));
  if (estado.profissional && lista.indexOf(estado.profissional) < 0) estado.profissional = '';
  estado.profMs.setSelected([estado.profissional]);
}

// ---------- nota de cada profissional (card abaixo do "Resultado por equipe e quadrimestre") ----------
// Usa a mesma conta do filtro "Profissional": só as ações dele, mesma metodologia
// (média mensal de M1/M2 com janela de 4 meses, nota = pontos M1 x 6 + pontos M2 x 4).
function resultadoDoProfissional(eq, ano, q, nome) {
  var salvo = estado.profissional;
  estado.profissional = nome;
  try { return resultadoEquipeQuad(eq, ano, q); } finally { estado.profissional = salvo; }
}

function preencherProfissionais(resultados) {
  var box = el('apProfCorpo');
  if (!box) return;
  var token = estado.tokenProf = (estado.tokenProf || 0) + 1;
  var grupos = [], jobs = [];
  resultados.forEach(function (r) {
    var eq = estado.equipes.filter(function (e) { return e.key === r.equipeKey; })[0];
    if (!eq) return;
    var g = { titulo: eq.label + ' — ' + r.periodo, eqKey: eq.key, eqLabel: eq.label, res: r, linhas: [] };
    grupos.push(g);
    listarProfissionais([eq]).forEach(function (nome) { jobs.push({ g: g, eq: eq, ano: r.ano, q: r.q, nome: nome }); });
  });
  estado.profGrupos = null;
  if (!jobs.length) { estado.profGrupos = []; box.innerHTML = '<p class="ap-vazio">Nenhum profissional da eMulti encontrado nas equipes escolhidas.</p>'; return; }

  var i = 0;
  function passo() {
    if (token !== estado.tokenProf || !el('apProfCorpo')) return; // filtros mudaram: descarta
    var fim = Math.min(i + 3, jobs.length);
    for (; i < fim; i++) {
      var j = jobs[i], r;
      try { r = resultadoDoProfissional(j.eq, j.ano, j.q, j.nome); } catch (e) { console.warn('[analises] profissional', j.nome, e); r = null; }
      // Fora desta eMulti = não está cadastrado (aba PROFISSIONAIS) na equipe do bloco; entra na
      // lista por atividade coletiva compartilhada. Para esses, mostra o volume de coletivas.
      var fora = !nomeEhDaEmultiDasEquipes(j.nome, [j.eq]), cont = null;
      if (fora) { try { cont = contarColetivasDoProf(j.eq, j.ano, j.q, j.nome); } catch (e) { console.warn('[analises] coletivas', j.nome, e); } }
      // De fora e sem nenhuma produção no quadrimestre do bloco: não aparece (nem na tabela, nem no PDF,
      // nem nos Paretos). Profissional da própria equipe aparece mesmo zerado.
      var semProducao = !(r && (r.numM1 > 0 || r.numM2 > 0)) && !(cont && (cont.atividades > 0 || cont.atendimentos > 0));
      if (fora && semProducao) continue;
      j.g.linhas.push({ nome: j.nome, r: r, fora: fora, cont: cont, origem: fora ? equipesDaEmultiDoProfissional(j.nome) : [] });
    }
    if (i < jobs.length) {
      box.innerHTML = '<p class="ap-vazio">Calculando profissionais… ' + i + ' de ' + jobs.length + '</p>';
      setTimeout(passo, 0);
    } else {
      estado.profGrupos = grupos;
      box.innerHTML = tabelaProfissionais(grupos);
      desenharParetoProf();
      desenharParetoNota();
    }
  }
  box.innerHTML = '<p class="ap-vazio">Calculando profissionais…</p>';
  setTimeout(passo, 0);
}

var LEGENDA_FORA = 'Atividade coletiva e reunião contam só para a eMulti do <b>responsável</b>: o profissional de outra eMulti que apenas participou (secundário) não leva crédito por elas nesta tabela. '
  + 'Entre parênteses, ao lado do nome: profissional que <b>não é desta eMulti</b> (não está cadastrado nela na aba PROFISSIONAIS) e ainda tem produção registrada nela — '
  + 'quantidade de atividades coletivas, de atendimentos coletivos (participações registradas) e de pessoas atendidas nelas, no quadrimestre do bloco.';

// Atividades coletivas, atendimentos coletivos (linhas de participante) e pessoas distintas do
// profissional no quadrimestre, com as MESMAS linhas que entram na nota dele (filtrarWbPorProfissional).
function contarColetivasDoProf(eq, ano, q, nome) {
  // Dentro de comEquipe: construirWb/suffixedName usam a equipe "ativa", como no cálculo da nota.
  var rows = comEquipe(eq, function () {
    var wb = filtrarWbPorProfissional(construirWb(eq), nome);
    var ws = wb.Sheets[suffixedName('Participantes Ativ. Coletiva')];
    return ws ? sheetToRows(ws) : [];
  });
  var res = { atividades: 0, atendimentos: 0, pessoas: 0 };
  if (!rows || rows.length < 2) return res;
  var h = rows[0];
  var iD = colIndex(h, 'data'), iP = colIndex(h, 'participante'), iId = colIndex(h, 'id_atividade');
  var iR = colRespParticipantes(h), iT = colIndex(h, 'tipo_atividade');
  var mesesOk = {};
  mesesDoQuad(ano, q).forEach(function (d) { mesesOk[d.getFullYear() + '-' + d.getMonth()] = true; });
  var ativ = {}, pessoas = {};
  rows.slice(1).forEach(function (r) {
    var d = iD >= 0 ? parseBRDate(r[iD]) : null;
    if (!d || !mesesOk[d.getFullYear() + '-' + d.getMonth()]) return;
    var id = iId >= 0 ? String(r[iId] || '').trim() : '';
    var k = id ? 'id:' + id : [d.getFullYear(), d.getMonth(), d.getDate(), iR >= 0 ? chaveProf(r[iR]) : '', iT >= 0 ? normalizeText(r[iT]) : ''].join('|');
    ativ[k] = true;
    var p = iP >= 0 ? String(r[iP] || '').trim() : '';
    if (!p || p.indexOf('(sem lista nominal') === 0) return;
    res.atendimentos++;
    pessoas[p.toUpperCase()] = true;
  });
  res.atividades = Object.keys(ativ).length;
  res.pessoas = Object.keys(pessoas).length;
  return res;
}

function plural(n, um, varios) { return n + ' ' + (n === 1 ? um : varios); }
function textoColetivas(c) {
  if (!c) return '';
  return plural(c.atividades, 'atividade coletiva', 'atividades coletivas') + ' · '
    + plural(c.atendimentos, 'atendimento coletivo', 'atendimentos coletivos') + ' · '
    + plural(c.pessoas, 'pessoa atendida', 'pessoas atendidas');
}
function textoOrigem(l) {
  return l.origem && l.origem.length ? 'cadastro: eMulti ' + l.origem.join(', ') : 'não cadastrado nesta eMulti';
}

// Grupos visíveis conforme a pill de eMulti escolhida.
function gruposVisiveis(grupos) {
  var f = estado.profFiltroEq;
  if (f && !grupos.some(function (g) { return g.eqKey === f; })) f = estado.profFiltroEq = '';
  return f ? grupos.filter(function (g) { return g.eqKey === f; }) : grupos;
}
function ordenarLinhas(linhas) {
  return linhas.slice().sort(function (a, b) {
    var na = a.r && a.r.nota != null ? a.r.nota : -1, nb = b.r && b.r.nota != null ? b.r.nota : -1;
    return nb - na || a.nome.localeCompare(b.nome, 'pt-BR');
  });
}

function pillsEquipes(grupos) {
  var vistos = {}, eqs = [];
  grupos.forEach(function (g) { if (!vistos[g.eqKey]) { vistos[g.eqKey] = true; eqs.push({ key: g.eqKey, label: g.eqLabel }); } });
  if (eqs.length < 2) return '';
  function chip(key, label) {
    var ativo = estado.profFiltroEq === key;
    return '<button type="button" class="ap-chip' + (ativo ? ' ap-chip-ativo' : '') + '" data-ap-prof-eq="' + escapeHtml(key) + '" aria-pressed="' + ativo + '">' + escapeHtml(label) + '</button>';
  }
  return '<div class="ap-chips" role="group" aria-label="Filtrar por eMulti">' + chip('', 'Todas') + eqs.map(function (e) { return chip(e.key, e.label); }).join('') + '</div>';
}

function tabelaProfissionais(grupos) {
  var corpo = gruposVisiveis(grupos).map(function (g) {
    var linhas = ordenarLinhas(g.linhas);
    var destaque = estado.profissional ? chaveProf(estado.profissional) : null;
    return '<tr class="ap-grupo"><td colspan="5">' + escapeHtml(g.titulo) + '</td></tr>'
      + linhas.map(function (l) {
        var r = l.r;
        var sel = destaque && chaveProf(l.nome) === destaque ? ' class="ap-prio"' : '';
        var nomeHtml = escapeHtml(l.nome);
        if (l.fora) {
          nomeHtml += (l.cont ? ' <span class="ap-fora-cont">(' + escapeHtml(textoColetivas(l.cont)) + ')</span>' : '')
            + '<br><span class="ap-fora-tag">' + escapeHtml(textoOrigem(l)) + '</span>';
        }
        if (!r) return '<tr' + sel + '><td>' + nomeHtml + '</td><td colspan="4">—</td></tr>';
        return '<tr' + sel + '><td>' + nomeHtml + '</td>'
          + '<td>' + (r.m1 != null ? fmtNum(r.m1, 2) : '—') + ' ' + (r.classeM1 !== '—' ? pill(r.classeM1) : '') + '</td>'
          + '<td>' + (r.m2 != null ? fmtNum(r.m2, 2) + '%' : '—') + ' ' + (r.classeM2 !== '—' ? pill(r.classeM2) : '') + '</td>'
          + '<td><b>' + (r.nota != null ? fmtNum(r.nota, 2) : '—') + '</b></td>'
          + '<td>' + (r.desempenho && r.desempenho !== '—' ? pill(r.desempenho) : '—') + '</td></tr>';
      }).join('');
  }).join('');
  return pillsEquipes(grupos)
    + '<div class="ap-scroll"><table class="data-table ap-tabela"><thead><tr><th>Profissional</th><th>M1 (atend. por pessoa)</th><th>M2 (ações compartilhadas)</th><th>Nota final</th><th>Desempenho</th></tr></thead><tbody>' + corpo + '</tbody></table></div>';
}

// ---------- PDF só do card "Nota obtida por profissional" ----------
function hexParaRgb(h) {
  h = String(h || '#8A948F').replace('#', '');
  return [parseInt(h.substr(0, 2), 16), parseInt(h.substr(2, 2), 16), parseInt(h.substr(4, 2), 16)];
}
function gerarPdfProfissionais() {
  var ns = window.jspdf;
  if (!ns || !ns.jsPDF) {
    alert('Não foi possível carregar a biblioteca de geração de PDF (verifique a conexão com a internet) — tente novamente.');
    return;
  }
  if (!estado.profGrupos) { alert('Aguarde o cálculo dos profissionais terminar e tente de novo.'); return; }
  var grupos = gruposVisiveis(estado.profGrupos);
  if (!grupos.length) { alert('Não há profissionais para gerar o PDF com os filtros atuais.'); return; }

  var quadsTxt = estado.quads.map(function (k) { var p = k.split('-'); return rotuloQuad(+p[0], +p[1]); }).join(', ');
  var eqSel = estado.profFiltroEq ? EQUIPES.filter(function (e) { return e.key === estado.profFiltroEq; })[0] : null;
  var eqTxt = eqSel ? eqSel.label : estado.equipes.map(function (e) { return e.label; }).join(' + ');
  var filtrosTxt = 'Quadrimestre: ' + quadsTxt + '  |  eMulti: ' + eqTxt + (estado.profissional ? '  |  Profissional: ' + estado.profissional : '');

  var doc = new ns.jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  var W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
  var margin = 28, fullW = W - margin * 2;

  doc.setFillColor(21, 63, 53); doc.rect(0, 0, W, 64, 'F');
  doc.setTextColor(238, 243, 234); doc.setFont('helvetica', 'bold'); doc.setFontSize(15);
  doc.text('Painel eMulti — Nota obtida por profissional', margin, 26);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(159, 192, 174);
  doc.text('Gerado em ' + new Date().toLocaleString('pt-BR'), W - margin, 26, { align: 'right' });
  doc.text(doc.splitTextToSize(filtrosTxt, fullW).slice(0, 2), margin, 44);

  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(81, 96, 90);
  doc.text(doc.splitTextToSize('Nota de cada profissional calculada só com as ações registradas por ele (mesma metodologia do filtro Profissional). Nota = pontos do M1 × 6 + pontos do M2 × 4.', fullW), margin, 84);

  var COLS = 8, CLASSE_COLS = { 3: true, 5: true, 7: true };
  var body = [];
  grupos.forEach(function (g) {
    body.push([{ content: g.titulo, colSpan: COLS, styles: { fillColor: [226, 236, 230], textColor: [21, 63, 53], fontStyle: 'bold', halign: 'center' } }]);
    ordenarLinhas(g.linhas).forEach(function (l, i) {
      var r = l.r;
      var nome = l.nome + (l.fora ? (l.cont ? '\n(' + textoColetivas(l.cont) + ')' : '') + '\n' + textoOrigem(l) : '');
      body.push([
        i + 1, nome,
        r && r.m1 != null ? fmtNum(r.m1, 2) : '—', r && r.classeM1 !== '—' ? r.classeM1 : '—',
        r && r.m2 != null ? fmtNum(r.m2, 2) + '%' : '—', r && r.classeM2 !== '—' ? r.classeM2 : '—',
        r && r.nota != null ? fmtNum(r.nota, 2) : '—', r && r.desempenho && r.desempenho !== '—' ? r.desempenho : '—'
      ]);
    });
  });

  doc.autoTable({
    startY: 100, theme: 'grid', margin: { left: margin, right: margin, bottom: 40 },
    head: [['Nº', 'Profissional', 'M1 (atend. por pessoa)', 'Faixa M1', 'M2 (ações compartilhadas)', 'Faixa M2', 'Nota final', 'Desempenho']],
    body: body,
    styles: { font: 'helvetica', fontSize: 8.6, cellPadding: 4.5, valign: 'middle', halign: 'center', lineColor: [224, 228, 220], lineWidth: 0.5, textColor: [30, 40, 36] },
    headStyles: { fillColor: [21, 63, 53], textColor: [238, 243, 234], halign: 'center', fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [247, 249, 245] },
    columnStyles: { 0: { cellWidth: 30 }, 1: { halign: 'left', cellWidth: 270 }, 6: { fontStyle: 'bold' } },
    didParseCell: function (d) {
      if (d.section !== 'body' || d.row.raw.length !== COLS) return;
      if (CLASSE_COLS[d.column.index] && CLASS_PILL_HEX[d.cell.raw]) {
        d.cell.styles.fillColor = hexParaRgb(CLASS_PILL_HEX[d.cell.raw]);
        d.cell.styles.textColor = [255, 255, 255];
        d.cell.styles.fontStyle = 'bold';
      }
    }
  });

  var y = doc.lastAutoTable.finalY + 16;
  doc.setFont('helvetica', 'italic'); doc.setFontSize(8.3); doc.setTextColor(81, 96, 90);
  var notas = doc.splitTextToSize('Linhas extras abaixo do nome: profissional que não é desta eMulti (não está cadastrado nela na aba PROFISSIONAIS) e aparece por atividades coletivas compartilhadas — atividades coletivas, atendimentos coletivos (participações registradas) e pessoas atendidas nelas, no quadrimestre do bloco. '
    + 'Reuniões e o total de atividades coletivas da equipe não são atribuídos a um profissional, então a nota individual pode diferir da nota da equipe.', fullW);
  if (y + notas.length * 11 > H - 40) { doc.addPage(); y = 40; }
  doc.text(notas, margin, y);

  var total = doc.internal.getNumberOfPages();
  for (var pg = 1; pg <= total; pg++) {
    doc.setPage(pg);
    doc.setDrawColor(224, 228, 220); doc.setLineWidth(0.6); doc.line(margin, H - 28, W - margin, H - 28);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(120, 130, 125);
    doc.text('Secretaria Municipal de Saúde de Varjota - Desenvolvido por Alidemberg Araújo - Coordenador do e-SUS Municipal', margin, H - 16);
    doc.text('Página ' + pg + ' de ' + total, W - margin, H - 16, { align: 'right' });
  }
  var sufixo = eqSel ? '-' + eqSel.suffix.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase() : '';
  doc.save('nota-por-profissional' + sufixo + '-' + new Date().toISOString().slice(0, 10) + '.pdf');
}

function pill(classe) {
  var cor = CLASS_PILL_HEX[classe] || '#8A948F';
  return '<span class="ap-pill" style="background:' + cor + '">' + escapeHtml(classe) + '</span>';
}

// A aba só calcula quando é aberta. Se for aberta antes de a planilha terminar de carregar
// (ex.: logo depois de recarregar a página), verifica de novo a cada 1,5 s e desenha sozinha
// quando os dados chegarem — enquanto a aba estiver visível.
var timerDados = null;
function aguardarDados() {
  if (timerDados) return;
  timerDados = setInterval(function () {
    var corpo = el('apCorpo');
    var visivel = corpo && corpo.offsetParent !== null;
    if (!visivel) { clearInterval(timerDados); timerDados = null; return; }
    if (latestWb && latestRawSheets && Object.keys(latestRawSheets).length) {
      clearInterval(timerDados); timerDados = null;
      atualizarOpcoesProf();
      renderizar();
    }
  }, 1500);
}

function renderizar() {
  var corpo = el('apCorpo');
  if (!corpo) return;
  if (!latestWb || !latestRawSheets || !Object.keys(latestRawSheets).length) {
    corpo.innerHTML = '<div class="card"><p class="ap-vazio">Carregando os dados da planilha… a análise aparece aqui assim que a leitura terminar.</p></div>';
    aguardarDados();
    return;
  }
  corpo.innerHTML = '<div class="card"><p class="ap-vazio">Calculando…</p></div>';
  setTimeout(function () {
    var resultados;
    try { resultados = calcularTudo(); }
    catch (e) {
      console.error('[analises] falha ao calcular', e);
      corpo.innerHTML = '<div class="card"><p class="ap-vazio">Não foi possível calcular as análises: ' + escapeHtml(String(e && e.message || e)) + '</p></div>';
      return;
    }
    estado.resultados = resultados;
    desenhar(resultados);
  }, 20);
}

function desenhar(resultados) {
  var corpo = el('apCorpo');
  var linhas = [];
  resultados.forEach(function (r) { linhas = linhas.concat(linhasDePerda(r)); });
  if (estado.indicador !== 'todos') linhas = linhas.filter(function (l) { return l.indicador === estado.indicador; });

  if (!linhas.length) {
    corpo.innerHTML = '<div class="card"><p class="ap-vazio">Sem dados de M1/M2 para os filtros escolhidos.</p></div>';
    destruirGrafico();
    return;
  }
  var pareto = agregarPareto(linhas, modoPareto());
  var possivel = linhas.reduce(function (s, l) { return s + l.peso; }, 0);
  var obtido = linhas.reduce(function (s, l) { return s + l.obtido; }, 0);
  var perdido = possivel - obtido;

  var kpis =
      '<div class="ap-kpis">'
    +   '<div class="ap-kpi"><span>Pontos possíveis</span><b>' + fmtNum(possivel, 2) + '</b></div>'
    +   '<div class="ap-kpi"><span>Pontos obtidos</span><b>' + fmtNum(obtido, 2) + '</b></div>'
    +   '<div class="ap-kpi ap-kpi-perda"><span>Pontos perdidos</span><b>' + fmtNum(perdido, 2) + '</b></div>'
    +   '<div class="ap-kpi"><span>Maior perda</span><b>' + (perdido > 0 ? escapeHtml(pareto[0].rotulo) : 'Nenhuma') + '</b></div>'
    + '</div>';

  var linhasPareto = pareto.map(function (i, n) {
    return '<tr' + (i.prioritario ? ' class="ap-prio"' : '') + '><td>' + (n + 1) + '</td><td>' + escapeHtml(i.rotulo) + '</td>'
      + '<td>' + fmtNum(i.peso, 2) + '</td><td>' + fmtNum(i.obtido, 2) + '</td><td><b>' + fmtNum(i.perda, 2) + '</b></td>'
      + '<td>' + fmtNum(i.pct, 1) + '%</td><td>' + fmtNum(i.acumulado, 1) + '%</td>'
      + '<td>' + (i.perda > 0 ? (i.prioritario ? '<span class="ap-badge ap-badge-alta">Foco (até 80%)</span>' : '<span class="ap-badge">Acompanhar</span>') : '<span class="ap-badge ap-badge-ok">Sem perda</span>') + '</td></tr>';
  }).join('');

  var linhasRes = resultados.map(function (r) {
    return '<tr><td>' + escapeHtml(r.equipe) + '</td><td>' + escapeHtml(r.periodo) + '</td>'
      + '<td>' + fmtNum(r.m1, 2) + ' ' + (r.classeM1 !== '—' ? pill(r.classeM1) : '') + '</td>'
      + '<td>' + fmtNum(r.m2, 2) + '% ' + (r.classeM2 !== '—' ? pill(r.classeM2) : '') + '</td>'
      + '<td><b>' + fmtNum(r.nota, 2) + '</b></td>'
      + '<td>' + (r.desempenho && r.desempenho !== '—' ? pill(r.desempenho) : '—') + '</td></tr>';
  }).join('');

  corpo.innerHTML =
      '<div class="card ap-card">' + kpis + '</div>'
    + '<div class="card ap-card"><div class="ap-topo"><h4 class="ap-h4">Pareto dos pontos perdidos</h4><div class="ap-toggles">'
    +     '<button type="button" class="ap-toggle-btn' + (estado.paretoProfAberto ? ' ap-toggle-ativo' : '') + '" id="apParetoProfBtn" aria-expanded="' + estado.paretoProfAberto + '" aria-controls="apParetoProf">'
    +       ICONE_PARETO + '<span>' + (estado.paretoProfAberto ? 'Ocultar Pareto dos profissionais' : 'Pareto dos profissionais') + '</span></button>'
    +     '<button type="button" class="ap-toggle-btn' + (estado.paretoNotaAberto ? ' ap-toggle-ativo' : '') + '" id="apParetoNotaBtn" aria-expanded="' + estado.paretoNotaAberto + '" aria-controls="apParetoNota">'
    +       ICONE_NOTA + '<span>' + (estado.paretoNotaAberto ? 'Ocultar Pareto nota' : 'Pareto nota') + '</span></button></div></div>'
    +   '<p class="ap-sub">' + (modoPareto() === 'equipe' ? 'Uma barra por equipe e indicador (as equipes não se somam). ' : '') + 'Barras: pontos perdidos. Linha: perda acumulada (%). Linha tracejada: 80%.</p>'
    +   '<div class="ap-chart-box"><canvas id="apChart"></canvas></div>'
    +   '<div id="apParetoProf" class="ap-prof-pareto"' + (estado.paretoProfAberto ? '' : ' hidden') + '></div>'
    +   '<div id="apParetoNota" class="ap-prof-pareto"' + (estado.paretoNotaAberto ? '' : ' hidden') + '></div></div>'
    + '<div class="card ap-card"><h4 class="ap-h4">Prioridades pelo Pareto 80/20</h4>'
    +   '<div class="ap-scroll"><table class="data-table ap-tabela"><thead><tr><th>#</th><th>Item</th><th>Pontos possíveis</th><th>Obtidos</th><th>Perdidos</th><th>% da perda</th><th>% acumulado</th><th>Foco</th></tr></thead><tbody>' + linhasPareto + '</tbody></table></div></div>'
    + '<div class="card ap-card"><h4 class="ap-h4">Resultado por equipe e quadrimestre</h4>'
    +   '<div class="ap-scroll"><table class="data-table ap-tabela"><thead><tr><th>Equipe</th><th>Período</th><th>M1 (atend. por pessoa)</th><th>M2 (ações compartilhadas)</th><th>Nota final</th><th>Desempenho</th></tr></thead><tbody>' + linhasRes + '</tbody></table></div>'
    +   '<p class="ap-sub">Cada quadrimestre é a média do M1/M2 de seus meses (cada mês com a janela móvel oficial de 4 meses). Em quadrimestre em andamento, só entram os meses já iniciados.</p></div>'
    + '<div class="card ap-card" id="apFaixa">' + tabelaFaixaHTML(resultados) + '</div>'
    + '<div class="card ap-card"><div class="ap-topo"><h4 class="ap-h4">Nota obtida por profissional</h4>'
    +     '<button type="button" class="pdf-btn ap-pdf-btn" id="apProfPdf" title="Gera o PDF só desta tabela (respeita a eMulti escolhida nas pills)"><span>Gerar PDF</span></button></div>'
    +   '<p class="ap-sub">Nota de cada profissional da eMulti nas equipes e quadrimestres escolhidos, calculada só com as ações registradas por ele (mesma metodologia do filtro Profissional).</p>'
    +   '<div id="apProfCorpo"></div>'
    +   '<p class="ap-sub">' + LEGENDA_FORA + '</p>'
    +   '<p class="ap-sub">Reuniões e o total de atividades coletivas da equipe não são atribuídos a um profissional, então a nota individual pode diferir da nota da equipe e as notas individuais não se somam na da equipe.</p></div>'
    + '<div class="card ap-card" id="apPrioridades"></div>';

  desenharGrafico(pareto);
  desenharParetoProf();
  desenharParetoNota();
  preencherProfissionais(resultados);
  desenharPrioridades();
}

// ---------- Pareto dos profissionais (botão no card "Pareto dos pontos perdidos") ----------
// Contribuição de cada profissional para o numerador do indicador na janela de referência do
// quadrimestre (4 meses até o último mês): M1 = atendimentos individuais + participações coletivas;
// M2 = ações compartilhadas. Segue a eMulti escolhida nas pills da tabela "Nota obtida por profissional".
var ICONE_PARETO = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3v18h18"/><rect x="6" y="9" width="3" height="9"/><rect x="11" y="12" width="3" height="6"/><rect x="16" y="15" width="3" height="3"/><path d="M6 6l5 2 5 2 4 1"/></svg>';

function destruirGraficosProf() {
  (estado.chartsProf || []).forEach(function (c) { try { c.destroy(); } catch (e) { /* ignore */ } });
  estado.chartsProf = [];
}
function nomeCurto(nome) {
  var p = String(nome).trim().split(/\s+/);
  return p.length > 1 ? p[0] + ' ' + p[p.length - 1] : p[0];
}
function dadosParetoProf(ind) {
  var por = {};
  gruposVisiveis(estado.profGrupos || []).forEach(function (g) {
    g.linhas.forEach(function (l) {
      if (!l.r) return;
      var v = ind === 'M1' ? l.r.numM1 : l.r.numM2;
      if (!(v > 0)) return;
      var k = chaveProf(l.nome);
      var o = por[k] = por[k] || { nome: l.nome, valor: 0, fora: true, at: 0, part: 0 };
      o.valor += v;
      if (!l.fora) o.fora = false; // de fora só se for de fora em todos os blocos em que aparece
      if (ind === 'M1') { o.at += l.r.atendInd || 0; o.part += l.r.partCol || 0; }
    });
  });
  var itens = Object.keys(por).map(function (k) { return por[k]; })
    .sort(function (a, b) { return b.valor - a.valor || a.nome.localeCompare(b.nome, 'pt-BR'); });
  var total = itens.reduce(function (s, i) { return s + i.valor; }, 0), acum = 0, chave = 0;
  itens.forEach(function (i) {
    i.pct = total ? i.valor / total * 100 : 0;
    i.chave = acum < 80; // entra no grupo que soma até 80% (inclui quem cruza a marca)
    if (i.chave) chave++;
    acum += i.pct;
    i.acumulado = Math.min(acum, 100);
  });
  return { itens: itens, total: total, chave: chave };
}

var CFG_PROF = [
  { ind: 'M1', titulo: 'M1 — atendimentos individuais + participações coletivas', unidade: 'atendimentos' },
  { ind: 'M2', titulo: 'M2 — ações compartilhadas', unidade: 'ações compartilhadas' }
];
function configParetoProf(c, d) {
  return {
  type: 'bar',
  data: {
    labels: d.itens.map(function (i) { return nomeCurto(i.nome) + (i.fora ? ' *' : ''); }),
    datasets: [
      { type: 'bar', label: '% do total', data: d.itens.map(function (i) { return +i.pct.toFixed(1); }), yAxisID: 'y',
        backgroundColor: d.itens.map(function (i) { return i.chave ? '#1C6D53' : '#A9C2B5'; }), borderRadius: 6, order: 2 },
      { type: 'line', label: '% acumulado', data: d.itens.map(function (i) { return +i.acumulado.toFixed(1); }), yAxisID: 'y1',
        borderColor: '#153F35', backgroundColor: '#153F35', tension: 0.15, pointRadius: 3, order: 1 },
      { type: 'line', label: '80%', data: d.itens.map(function () { return 80; }), yAxisID: 'y1',
        borderColor: '#C68A3D', borderDash: [6, 6], pointRadius: 0, borderWidth: 1.5, order: 0 }
    ]
  },
  options: {
    responsive: true, maintainAspectRatio: false,
    plugins: {
      legend: { position: 'bottom', labels: { sort: function (a, b) { return a.datasetIndex - b.datasetIndex; } } },
      tooltip: {
        callbacks: {
          title: function (it) { var i = d.itens[it[0].dataIndex]; return i.nome + (i.fora ? ' (de fora da eMulti)' : ''); },
          label: function (it) {
            var i = d.itens[it.dataIndex];
            if (it.datasetIndex === 0) {
              var det = c.ind === 'M1' ? ' (' + fmtNum(i.at, 0) + ' individuais + ' + fmtNum(i.part, 0) + ' coletivos)' : '';
              return fmtNum(i.pct, 1) + '% do total — ' + fmtNum(i.valor, 0) + ' ' + c.unidade + det;
            }
            if (it.datasetIndex === 1) return 'Acumulado: ' + fmtNum(i.acumulado, 1) + '%';
            return '80%';
          }
        }
      }
    },
    scales: {
      x: { ticks: { autoSkip: false, maxRotation: 50, minRotation: d.itens.length > 8 ? 35 : 0 } },
      y: { beginAtZero: true, title: { display: true, text: '% do total' }, ticks: { callback: function (v) { return v + '%'; } } },
      y1: { position: 'right', min: 0, max: 100, grid: { drawOnChartArea: false }, title: { display: true, text: '% acumulado' }, ticks: { callback: function (v) { return v + '%'; } } }
    }
  }
};
}

function desenharParetoProf() {
  destruirGraficosProf();
  var box = el('apParetoProf');
  if (!box || !estado.paretoProfAberto) return;
  if (!estado.profGrupos) { box.innerHTML = '<p class="ap-vazio">Calculando profissionais…</p>'; return; }
  var cfg = CFG_PROF;
  var dados = cfg.map(function (c) { return dadosParetoProf(c.ind); });
  var eqSel = estado.profFiltroEq ? EQUIPES.filter(function (e) { return e.key === estado.profFiltroEq; })[0] : null;
  box.innerHTML = '<div class="ap-prof-head"><h5 class="ap-h5">Pareto dos profissionais' + (eqSel ? ' — ' + escapeHtml(eqSel.label) : '') + '</h5>'
    + '<p class="ap-sub">Quanto cada profissional contribui para o numerador do indicador na janela de referência do quadrimestre (4 meses). Em verde-escuro, quem soma até 80% da produção. '
    + 'Para trocar a eMulti, use as pills da tabela "Nota obtida por profissional".</p></div>'
    + cfg.map(function (c, n) {
      var d = dados[n];
      var resumo = d.itens.length
        ? fmtNum(d.total, 0) + ' ' + c.unidade + ' somados · <b>' + d.chave + ' de ' + d.itens.length + '</b> profissionais respondem por 80%'
        : 'Sem ' + c.unidade + ' registrados pelos profissionais no período.';
      var alt = Math.max(300, Math.min(440, 220 + d.itens.length * 8));
      return '<div class="ap-prof-graf"><h6 class="ap-h6">' + escapeHtml(c.titulo) + '</h6><p class="ap-mini">' + resumo + '</p>'
        + (d.itens.length ? '<div class="ap-chart-box" style="height:' + alt + 'px"><canvas id="apChartProf' + c.ind + '"></canvas></div>' : '') + '</div>';
    }).join('')
    + '<p class="ap-sub">* Profissional que não é da eMulti do bloco (entra por atividade coletiva compartilhada). Uma ação compartilhada conta para cada profissional que participou dela, por isso o total somado dos profissionais é maior que o numerador da equipe.</p>';

  if (typeof Chart === 'undefined') return;
  cfg.forEach(function (c, n) {
    var d = dados[n], canvas = el('apChartProf' + c.ind);
    if (!canvas || !d.itens.length) return;
    estado.chartsProf.push(new Chart(canvas.getContext('2d'), configParetoProf(c, d)));
  });
}

// ---------- Pareto nota (botão "Pareto nota") ----------
// Influência de cada profissional na NOTA da equipe, em pontos (0 a 10): os pontos que a equipe obteve
// no M1 (até 6) e no M2 (até 4) são distribuídos entre os profissionais na proporção da contribuição de
// cada um para o numerador do indicador (mesma base do "Pareto dos profissionais"). A soma dos pontos
// dos profissionais de um bloco é a nota da equipe naquele bloco.
var ICONE_NOTA = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2l2.9 6.1 6.6.8-4.9 4.6 1.3 6.5L12 16.9 6.1 20l1.3-6.5L2.5 8.9l6.6-.8z"/></svg>';

function dadosParetoNota() {
  var por = {}, notaTotal = 0, ptsM1Total = 0, ptsM2Total = 0, blocos = 0;
  gruposVisiveis(estado.profGrupos || []).forEach(function (g) {
    var t = g.res;
    if (!t) return;
    var p1 = PONTOS_CLASSE[t.classeM1], p2 = PONTOS_CLASSE[t.classeM2];
    var ptsM1 = p1 !== undefined ? p1 * PESOS.M1 : 0, ptsM2 = p2 !== undefined ? p2 * PESOS.M2 : 0;
    var somaM1 = 0, somaM2 = 0;
    g.linhas.forEach(function (l) { if (l.r) { somaM1 += l.r.numM1 > 0 ? l.r.numM1 : 0; somaM2 += l.r.numM2 > 0 ? l.r.numM2 : 0; } });
    blocos++;
    notaTotal += ptsM1 + ptsM2; ptsM1Total += ptsM1; ptsM2Total += ptsM2;
    g.linhas.forEach(function (l) {
      if (!l.r) return;
      var a = somaM1 ? (l.r.numM1 > 0 ? l.r.numM1 : 0) / somaM1 * ptsM1 : 0;
      var b = somaM2 ? (l.r.numM2 > 0 ? l.r.numM2 : 0) / somaM2 * ptsM2 : 0;
      if (!(a + b > 0)) return;
      var k = chaveProf(l.nome);
      var o = por[k] = por[k] || { nome: l.nome, m1: 0, m2: 0, fora: true };
      o.m1 += a; o.m2 += b;
      if (!l.fora) o.fora = false;
    });
  });
  var itens = Object.keys(por).map(function (k) { var o = por[k]; o.pontos = o.m1 + o.m2; return o; })
    .sort(function (a, b) { return b.pontos - a.pontos || a.nome.localeCompare(b.nome, 'pt-BR'); });
  var soma = itens.reduce(function (s, i) { return s + i.pontos; }, 0), acum = 0, chave = 0;
  itens.forEach(function (i) {
    i.pct = soma ? i.pontos / soma * 100 : 0;
    i.chave = acum < 80;
    if (i.chave) chave++;
    acum += i.pct;
    i.acumulado = Math.min(acum, 100);
  });
  return { itens: itens, nota: notaTotal, ptsM1: ptsM1Total, ptsM2: ptsM2Total, blocos: blocos, chave: chave };
}

function configParetoNota(d) {
  return {
  type: 'bar',
  data: {
    labels: d.itens.map(function (i) { return nomeCurto(i.nome) + (i.fora ? ' *' : ''); }),
    datasets: [
      { type: 'bar', label: 'Pontos do M1', data: d.itens.map(function (i) { return +i.m1.toFixed(2); }), yAxisID: 'y', stack: 'pts',
        backgroundColor: d.itens.map(function (i) { return i.chave ? '#1C6D53' : '#A9C2B5'; }), borderRadius: 4, order: 2 },
      { type: 'bar', label: 'Pontos do M2', data: d.itens.map(function (i) { return +i.m2.toFixed(2); }), yAxisID: 'y', stack: 'pts',
        backgroundColor: d.itens.map(function (i) { return i.chave ? '#C68A3D' : '#E6D2B0'; }), borderRadius: 4, order: 3 },
      { type: 'line', label: '% acumulado da nota', data: d.itens.map(function (i) { return +i.acumulado.toFixed(1); }), yAxisID: 'y1',
        borderColor: '#153F35', backgroundColor: '#153F35', tension: 0.15, pointRadius: 3, order: 1 },
      { type: 'line', label: '80%', data: d.itens.map(function () { return 80; }), yAxisID: 'y1',
        borderColor: '#B5474B', borderDash: [6, 6], pointRadius: 0, borderWidth: 1.5, order: 0 }
    ]
  },
  options: {
    responsive: true, maintainAspectRatio: false,
    plugins: {
      legend: { position: 'bottom', labels: { sort: function (a, b) { return a.datasetIndex - b.datasetIndex; } } },
      tooltip: {
        callbacks: {
          title: function (it) { var i = d.itens[it[0].dataIndex]; return i.nome + (i.fora ? ' (de fora da eMulti)' : ''); },
          label: function (it) {
            var i = d.itens[it.dataIndex];
            if (it.datasetIndex === 0) return 'M1: ' + fmtNum(i.m1, 2) + ' ponto(s)';
            if (it.datasetIndex === 1) return 'M2: ' + fmtNum(i.m2, 2) + ' ponto(s)';
            if (it.datasetIndex === 2) return 'Acumulado: ' + fmtNum(i.acumulado, 1) + '% da nota';
            return '80%';
          },
          footer: function (it) {
            var i = d.itens[it[0].dataIndex];
            return 'Total: ' + fmtNum(i.pontos, 2) + ' ponto(s) · ' + fmtNum(i.pct, 1) + '% da nota';
          }
        }
      }
    },
    scales: {
      x: { stacked: true, ticks: { autoSkip: false, maxRotation: 50, minRotation: d.itens.length > 8 ? 35 : 0 } },
      y: { stacked: true, beginAtZero: true, title: { display: true, text: 'Pontos da nota' }, ticks: { callback: function (v) { return fmtNum(v, 1); } } },
      y1: { position: 'right', min: 0, max: 100, grid: { drawOnChartArea: false }, title: { display: true, text: '% acumulado' }, ticks: { callback: function (v) { return v + '%'; } } }
    }
  }
};
}

function desenharParetoNota() {
  if (estado.chartNota) { try { estado.chartNota.destroy(); } catch (e) { /* ignore */ } estado.chartNota = null; }
  var box = el('apParetoNota');
  if (!box || !estado.paretoNotaAberto) return;
  if (!estado.profGrupos) { box.innerHTML = '<p class="ap-vazio">Calculando profissionais…</p>'; return; }
  var d = dadosParetoNota();
  var eqSel = estado.profFiltroEq ? EQUIPES.filter(function (e) { return e.key === estado.profFiltroEq; })[0] : null;
  var notaTxt = d.blocos > 1
    ? 'Soma das notas dos ' + d.blocos + ' blocos: <b>' + fmtNum(d.nota, 2) + '</b> pontos (M1 ' + fmtNum(d.ptsM1, 2) + ' + M2 ' + fmtNum(d.ptsM2, 2) + ')'
    : 'Nota da equipe: <b>' + fmtNum(d.nota, 2) + '</b> de 10 (M1 ' + fmtNum(d.ptsM1, 2) + ' de 6 + M2 ' + fmtNum(d.ptsM2, 2) + ' de 4)';
  var alt = Math.max(320, Math.min(460, 230 + d.itens.length * 8));
  box.innerHTML = '<div class="ap-prof-head"><h5 class="ap-h5">Pareto nota' + (eqSel ? ' — ' + escapeHtml(eqSel.label) : '') + '</h5>'
    + '<p class="ap-sub">Quantos pontos da nota cada profissional sustenta: os pontos que a equipe obteve no M1 e no M2 são divididos entre os profissionais na proporção da contribuição de cada um para o numerador (janela de referência do quadrimestre). '
    + 'Para trocar a eMulti, use as pills da tabela "Nota obtida por profissional".</p></div>'
    + '<div class="ap-prof-graf"><p class="ap-mini">' + notaTxt + (d.itens.length ? ' · <b>' + d.chave + ' de ' + d.itens.length + '</b> profissionais sustentam 80% dos pontos' : '') + '</p>'
    + (d.itens.length ? '<div class="ap-chart-box" style="height:' + alt + 'px"><canvas id="apChartNota"></canvas></div>' : '<p class="ap-vazio">Sem pontos a distribuir no período (equipe sem classificação ou sem produção dos profissionais).</p>') + '</div>'
    + '<p class="ap-sub">É uma divisão proporcional, não uma simulação: tirar um profissional nem sempre derruba a nota, porque ela só muda quando o indicador troca de faixa. * Profissional que não é da eMulti do bloco.</p>';

  var canvas = el('apChartNota');
  if (!canvas || typeof Chart === 'undefined' || !d.itens.length) return;
  estado.chartNota = new Chart(canvas.getContext('2d'), configParetoNota(d));
}

// Desenha um gráfico Chart.js num canvas fora da tela e devolve a imagem (PNG) — usado no PDF,
// para os Paretos dos profissionais saírem mesmo com os painéis fechados na tela.
function imagemGrafico(cfg, w, h) {
  if (typeof Chart === 'undefined' || typeof document === 'undefined') return null;
  var cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  cv.style.cssText = 'position:fixed;left:-10000px;top:0;width:' + w + 'px;height:' + h + 'px;';
  document.body.appendChild(cv);
  var ch = null;
  try {
    var c2 = Object.assign({}, cfg, { options: Object.assign({}, cfg.options, { responsive: false, maintainAspectRatio: false, animation: false, devicePixelRatio: 2 }) });
    ch = new Chart(cv.getContext('2d'), c2);
    return ch.toBase64Image('image/png', 1);
  } catch (e) {
    console.warn('[analises] gráfico para o PDF', e);
    return null;
  } finally {
    if (ch) { try { ch.destroy(); } catch (e2) { /* ignore */ } }
    if (cv.parentNode) cv.parentNode.removeChild(cv);
  }
}

// ---------- gráfico ----------
function destruirGrafico() { if (estado.chart) { try { estado.chart.destroy(); } catch (e) { /* ignore */ } estado.chart = null; } }

function desenharGrafico(pareto) {
  destruirGrafico();
  var canvas = el('apChart');
  if (!canvas || typeof Chart === 'undefined') return;
  var labels = pareto.map(function (i) { return i.rotuloEixo || i.rotulo; });
  estado.chart = new Chart(canvas.getContext('2d'), {
    type: 'bar',
    data: {
      labels: labels,
      datasets: [
        { type: 'bar', label: 'Pontos perdidos', data: pareto.map(function (i) { return +i.perda.toFixed(2); }), yAxisID: 'y',
          backgroundColor: pareto.map(function (i) { return i.prioritario ? '#B5474B' : '#9DB3A6'; }), borderRadius: 6 },
        { type: 'line', label: '% acumulado', data: pareto.map(function (i) { return +i.acumulado.toFixed(1); }), yAxisID: 'y1',
          borderColor: '#1C6D53', backgroundColor: '#1C6D53', tension: 0.15, pointRadius: 4 },
        { type: 'line', label: '80%', data: pareto.map(function () { return 80; }), yAxisID: 'y1',
          borderColor: '#C68A3D', borderDash: [6, 6], pointRadius: 0, borderWidth: 1.5 }
      ]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { position: 'bottom' } },
      scales: {
        y: { beginAtZero: true, title: { display: true, text: 'Pontos perdidos' } },
        y1: { position: 'right', min: 0, max: 100, grid: { drawOnChartArea: false }, title: { display: true, text: '% acumulado' }, ticks: { callback: function (v) { return v + '%'; } } }
      }
    }
  });
}

// ---------- prioridades ----------
var NIVEL = { alta: { rot: 'Alta', cls: 'ap-badge-alta' }, media: { rot: 'Média', cls: 'ap-badge-media' }, baixa: { rot: 'Baixa', cls: 'ap-badge-baixa' } };

// ---------- risco de queda de faixa e metas ----------
var ICONE_FAIXA = { janela: '📊', risco: '⚠️', manter: '🛡️', meta: '🎯', folga: '🛡️', info: 'ℹ️' };
var CLS_RISCO = { alto: 'ap-badge-alta', atencao: 'ap-badge-media', baixo: 'ap-badge-ok' };

function normTxt(t) { return normalizeText(t).replace(/[^A-Z0-9]+/g, ' ').trim(); }

// Liga uma prioridade (das regras ou da IA) aos quantitativos da equipe/período/indicador.
// A IA devolve só textos ("EMULTI Croatá (Set–Dez (Q3)/2026)", "M1 — ..."), então casa pelo nome.
function faixaDaPrioridade(p) {
  if (p.faixa !== undefined) return p.faixa;
  var ind = /^\s*M\s*2/i.test(p.indicador || '') ? 'M2' : /^\s*M\s*1/i.test(p.indicador || '') ? 'M1' : null;
  if (!ind) return null;
  var eqTxt = normTxt(p.equipe || '');
  var cand = (estado.resultados || []).filter(function (r) { return eqTxt.indexOf(normTxt(r.equipe)) >= 0; });
  if (cand.length > 1) {
    var porPeriodo = cand.filter(function (r) { return eqTxt.indexOf(normTxt(r.periodo)) >= 0; });
    if (porPeriodo.length) cand = porPeriodo;
  }
  return cand.length && cand[0].faixa ? cand[0].faixa[ind] : null;
}

function faixaBoxHTML(f) {
  var linhas = textosFaixa(f);
  if (!linhas.length) return '';
  return '<div class="ap-faixa"><p class="ap-faixa-tit">Risco de queda e metas (quantitativos)'
    + (f.limiteAtual != null ? ' <span class="ap-badge ' + (CLS_RISCO[f.risco] || '') + '">' + escapeHtml(rotuloRisco(f.risco)) + '</span>' : '') + '</p>'
    + '<ul class="ap-faixa-lista">' + linhas.map(function (l) {
        return '<li class="ap-faixa-' + l.tipo + '"><span aria-hidden="true">' + (ICONE_FAIXA[l.tipo] || '•') + '</span> ' + escapeHtml(l.texto) + '</li>';
      }).join('') + '</ul></div>';
}

function fmtValInd(ind, v) { return v == null ? '—' : fmtNum(v, 2) + (ind === 'M2' ? '%' : ''); }
function qtdMeta(f, m) {
  if (!m) return '—';
  if (!f.aberto) return 'encerrado';
  if (m.jaTem) return 'já atingido';
  if (m.faltam == null) return 'inalcançável no mês';
  return '+' + m.faltam.toLocaleString('pt-BR') + (f.ind === 'M2' && m.faltamConvertendo ? ' (ou ' + m.faltamConvertendo.toLocaleString('pt-BR') + ' corrigidas)' : '');
}
function qtdQueda(f) {
  if (f.limiteAtual == null) return 'sem faixa abaixo';
  if (!f.aberto) return 'encerrado';
  var t = f.queda.map(function (c, i) {
    if (c.n == null) return null;
    return c.n.toLocaleString('pt-BR') + ' ' + (f.ind === 'M1' ? (i === 0 ? 'pessoas novas (1 atend.)' : 'atend. a menos') : (i === 0 ? 'ações específicas novas' : 'compartilhadas a menos'));
  }).filter(Boolean);
  return t.length ? t.join(' ou ') : 'não cai nos cenários';
}

// Linhas da tabela (uma por equipe/período/indicador), respeitando o filtro de indicador.
function linhasFaixa(resultados) {
  var out = [];
  resultados.forEach(function (r) {
    ['M1', 'M2'].forEach(function (ind) {
      if (estado.indicador !== 'todos' && estado.indicador !== ind) return;
      var f = r.faixa && r.faixa[ind];
      if (f) out.push({ r: r, f: f });
    });
  });
  return out;
}

function tabelaFaixaHTML(resultados) {
  var linhas = linhasFaixa(resultados);
  var cab = '<h4 class="ap-h4">Risco de queda de faixa e metas</h4>'
    + '<p class="ap-sub">Quanto falta para subir de faixa (e com margem de segurança), quanto falta para manter a faixa atual com folga e o que faria a faixa cair. '
    + 'Os quantitativos valem para o mês em andamento: os meses encerrados já estão fechados na média do quadrimestre. '
    + 'M1: atendimentos a mais de pessoas já atendidas (retornos). M2: novas ações compartilhadas (ou ações específicas corrigidas para compartilhadas, em até 24 h).</p>';
  if (!linhas.length) return cab + '<p class="ap-vazio">Sem dados de M1/M2 para os filtros escolhidos.</p>';
  var corpo = linhas.map(function (x) {
    var f = x.f, r = x.r;
    var risco = f.limiteAtual == null ? '<span class="ap-badge">Sem faixa abaixo</span>'
      : '<span class="ap-badge ' + (CLS_RISCO[f.risco] || '') + '">' + escapeHtml(rotuloRisco(f.risco)) + '</span>';
    return '<tr' + (f.risco === 'alto' && f.aberto ? ' class="ap-prio"' : '') + '>'
      + '<td>' + escapeHtml(r.equipe) + '</td><td>' + escapeHtml(r.periodo) + '</td><td><b>' + f.ind + '</b></td>'
      + '<td>' + fmtValInd(f.ind, f.valor) + ' ' + pill(f.classe) + '</td>'
      + '<td>' + (f.num != null && f.den > 0 ? (f.num.toLocaleString('pt-BR') + ' ÷ ' + f.den.toLocaleString('pt-BR') + '<br><span class="ap-faixa-mini">' + escapeHtml(f.mesRef) + '</span>') : '—') + '</td>'
      + '<td>' + (f.margem != null ? fmtValInd(f.ind, f.margem) + '<br><span class="ap-faixa-mini">acima de ' + fmtValInd(f.ind, f.limiteAtual) + '</span>' : '—') + '</td>'
      + '<td>' + risco + '</td>'
      + '<td>' + escapeHtml(qtdQueda(f)) + '</td>'
      + '<td>' + (f.manter ? escapeHtml(qtdMeta(f, f.manter)) + '<br><span class="ap-faixa-mini">média ≥ ' + fmtValInd(f.ind, f.manter.alvo) + '</span>' : '—') + '</td>'
      + '<td>' + (f.subir ? escapeHtml(qtdMeta(f, f.subir)) + '<br><span class="ap-faixa-mini">' + escapeHtml(f.subir.proxima) + ' (&gt; ' + fmtValInd(f.ind, f.subir.limite) + ')</span>' : '<span class="ap-faixa-mini">já no Ótimo</span>') + '</td>'
      + '<td>' + (f.subirFolga && f.subir && f.subir.faltam != null ? escapeHtml(qtdMeta(f, f.subirFolga)) + '<br><span class="ap-faixa-mini">média ≥ ' + fmtValInd(f.ind, f.subirFolga.alvo) + '</span>' : '—') + '</td>'
      + '</tr>';
  }).join('');
  return cab + '<div class="ap-scroll"><table class="data-table ap-tabela ap-tabela-faixa"><thead><tr>'
    + '<th>Equipe</th><th>Período</th><th>Ind.</th><th>Média do quadrimestre</th><th>Janela do mês</th><th>Folga até cair</th><th>Risco</th><th>O que derrubaria a faixa</th><th>Manter com folga</th><th>Meta próxima faixa</th><th>Meta com margem</th>'
    + '</tr></thead><tbody>' + corpo + '</tbody></table></div>'
    + '<p class="ap-sub">Risco alto: média a até 0,20 do limite da faixa. Folga pequena: acima do limite, mas abaixo da margem segura (a mesma dos cards "Meta do quadrimestre"). '
    + 'Simulação sobre a janela de 4 meses do mês em andamento, mantido o resto constante; no M2 não entram as ações que ainda vão acontecer até o fim do mês.</p>';
}

function desenharPrioridades() {
  var box = el('apPrioridades');
  if (!box) return;
  var a = estado.analise;
  var html = '<h4 class="ap-h4">Prioridades e ações sugeridas</h4>'
    + '<p class="ap-sub">Aponta onde acompanhar primeiro e o que fazer para chegar mais perto da próxima classificação, com base nos quadrimestres e equipes escolhidos acima.</p>'
    + '<button type="button" class="pdf-btn ap-btn" id="apGerar"' + (estado.carregandoIa ? ' disabled' : '') + '><span>' + (estado.carregandoIa ? 'Analisando…' : 'Gerar análise') + '</span></button>';
  if (a) {
    html += '<div class="ap-resumo">' + escapeHtml(a.resumo) + '</div>';
    html += a.prioridades.map(function (p, i) {
      var n = NIVEL[p.nivel] || { rot: p.nivel, cls: '' };
      return '<div class="ap-prioridade"><div class="ap-prio-topo"><span class="ap-num">' + (i + 1) + '.</span> <b>' + escapeHtml(p.indicador) + '</b> <span class="ap-eq">— ' + escapeHtml(p.equipe) + '</span> <span class="ap-badge ' + n.cls + '">Prioridade ' + escapeHtml(n.rot) + '</span></div>'
        + '<p>' + escapeHtml(p.motivo) + '</p>' + faixaBoxHTML(faixaDaPrioridade(p))
        + '<ul>' + (p.acoes || []).map(function (x) { return '<li>' + escapeHtml(x) + '</li>'; }).join('') + '</ul></div>';
    }).join('');
    html += '<p class="ap-sub">' + (a.usouRegras
      ? 'Sugestões por regras fixas' + (urlIa() ? ' (a IA não respondeu agora' + (a.motivoIa ? ' — motivo: ' + escapeHtml(a.motivoIa) : '') + ')' : '') + ': são mais genéricas. Revise com a equipe antes de aplicar.'
      : 'Sugestões geradas por IA — revise com a equipe antes de aplicar.') + '</p>';
  }
  box.innerHTML = html;
  var btn = el('apGerar');
  if (btn) btn.addEventListener('click', gerarAnalise);
}

function urlIa() { return window.EMULTI_IA_URL || URL_IA; }

// Dados enviados à IA (um bloco por equipe/período, com os meses).
function dadosParaIa() {
  return estado.resultados.map(function (r) {
    var inds = [];
    function qtd(ind) {
      var f = r.faixa && r.faixa[ind];
      return f ? textosFaixa(f).map(function (l) { return l.texto; }) : [];
    }
    if (r.classeM1 !== '—') inds.push({ indicador: NOME_INDICADOR.M1, peso: PESOS.M1, conceitoPeriodo: r.classeM1, valorPeriodo: r.m1, meses: r.meses.map(function (m) { return { mes: m.mes, valor: m.m1 }; }), riscoEMetas: qtd('M1') });
    if (r.classeM2 !== '—') inds.push({ indicador: NOME_INDICADOR.M2, peso: PESOS.M2, conceitoPeriodo: r.classeM2, valorPeriodo: r.m2, meses: r.meses.map(function (m) { return { mes: m.mes, valor: m.m2 }; }), riscoEMetas: qtd('M2') });
    return { equipe: r.equipe + ' (' + r.periodo + ')', notaFinal: r.nota, indicadores: inds,
      pedido: 'Use os quantitativos de "riscoEMetas" (risco de queda de faixa, meta para manter com folga e meta para a próxima faixa) nas ações: cite os números (quantos atendimentos/ações em qual mês). Inclua também indicadores em Ótimo com risco alto de queda.' };
  });
}

function gerarAnalise() {
  var regras = gerarPrioridadesRegras(estado.resultados);
  if (estado.indicador !== 'todos') {
    regras.prioridades = regras.prioridades.filter(function (p) { return p.codigo === estado.indicador; });
  }
  var url = urlIa();
  if (!url) { estado.analise = regras; desenharPrioridades(); return; }
  estado.carregandoIa = true; desenharPrioridades();
  var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 60000);
  fetch(url, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ contexto: 'emulti', dados: dadosParaIa() }), signal: ctrl ? ctrl.signal : undefined
  })
    .then(function (r) {
      return r.json().catch(function () { return null; }).then(function (j) {
        if (!r.ok || !j || !Array.isArray(j.prioridades)) {
          var msg = (j && j.error) ? String(j.error) : 'HTTP ' + r.status;
          if (j && j.detalhe) msg += ' Detalhe: ' + String(j.detalhe);
          throw new Error(msg);
        }
        return j;
      });
    })
    .then(function (j) { estado.analise = { resumo: String(j.resumo || ''), prioridades: j.prioridades, usouRegras: false }; })
    .catch(function (e) {
      // Guarda o motivo pra mostrar na tela (antes era descartado).
      var motivo = e && e.name === 'AbortError' ? 'a IA demorou mais de 60 s'
        : e instanceof TypeError ? 'sem conexão com o serviço de IA'
        : (e && e.message) || 'erro desconhecido';
      regras.motivoIa = motivo;
      console.warn('[IA Análises]', motivo);
      estado.analise = regras;
    })
    .then(function () { clearTimeout(timer); estado.carregandoIa = false; desenharPrioridades(); });
}


// ---------- PDF da aba ----------
// Mesma faixa de cabeçalho verde dos outros PDFs do painel. Inclui filtros usados,
// resumo de pontos, gráfico de Pareto (imagem do canvas), tabelas e, se já foi
// gerada, a análise de prioridades e ações sugeridas.
function gerarPdf() {
  var ns = window.jspdf;
  if (!ns || !ns.jsPDF) {
    alert('Não foi possível carregar a biblioteca de geração de PDF (verifique a conexão com a internet) — tente novamente.');
    return;
  }
  var resultados = estado.resultados || [];
  var linhas = [];
  resultados.forEach(function (r) { linhas = linhas.concat(linhasDePerda(r)); });
  if (estado.indicador !== 'todos') linhas = linhas.filter(function (l) { return l.indicador === estado.indicador; });
  if (!linhas.length) { alert('Não há dados pra gerar o PDF com os filtros atuais.'); return; }

  var pareto = agregarPareto(linhas, modoPareto());
  var possivel = linhas.reduce(function (s, l) { return s + l.peso; }, 0);
  var obtido = linhas.reduce(function (s, l) { return s + l.obtido; }, 0);
  var perdido = possivel - obtido;

  var quadsTxt = estado.quads.map(function (k) { var p = k.split('-'); return rotuloQuad(+p[0], +p[1]); }).join(', ');
  var eqTxt = estado.equipes.map(function (e) { return e.label; }).join(' + ');
  var indTxt = estado.indicador === 'todos' ? 'Todos' : estado.indicador;
  var filtrosTxt = 'Quadrimestre: ' + quadsTxt + '  |  Equipe: ' + eqTxt + '  |  Indicador: ' + indTxt + (estado.profissional ? '  |  Profissional: ' + estado.profissional : '');

  var doc = new ns.jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  var W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
  var margin = 28, fullW = W - margin * 2;

  function cabecalho() {
    doc.setFillColor(21, 63, 53); doc.rect(0, 0, W, 64, 'F');
    doc.setTextColor(238, 243, 234); doc.setFont('helvetica', 'bold'); doc.setFontSize(15);
    doc.text('Painel eMulti — Análises (Pareto dos pontos perdidos)', margin, 26);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(159, 192, 174);
    doc.text('Gerado em ' + new Date().toLocaleString('pt-BR'), W - margin, 26, { align: 'right' });
    var linhasFiltro = doc.splitTextToSize(filtrosTxt, fullW);
    doc.text(linhasFiltro.slice(0, 2), margin, 44);
  }
  function titulo(txt, y) {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(21, 63, 53);
    doc.text(txt, margin, y);
    return y + 8;
  }
  function garantir(y, h) {
    if (y + h > H - 36) { doc.addPage(); return 40; }
    return y;
  }

  cabecalho();
  var y = 84;

  // KPIs
  var kpis = [['Pontos possíveis', fmtNum(possivel, 2)], ['Pontos obtidos', fmtNum(obtido, 2)], ['Pontos perdidos', fmtNum(perdido, 2)], ['Maior perda', perdido > 0 ? pareto[0].rotulo : 'Nenhuma']];
  var kw = (fullW - 3 * 10) / 4;
  kpis.forEach(function (k, i) {
    var x = margin + i * (kw + 10);
    doc.setFillColor(244, 247, 241); doc.setDrawColor(224, 228, 220); doc.roundedRect(x, y, kw, 46, 6, 6, 'FD');
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(81, 96, 90); doc.text(k[0], x + 12, y + 17);
    // Valor: a letra diminui (até 8 pt) e quebra em linhas até caber na caixa (ex.: "M1 — Média de atendimentos por pessoa").
    doc.setFont('helvetica', 'bold'); doc.setTextColor(21, 63, 53);
    var areaH = 22, larg = kw - 24, fs = 14, ls;
    for (; fs >= 8; fs -= 0.5) { doc.setFontSize(fs); ls = doc.splitTextToSize(String(k[1]), larg); if (ls.length * fs * 1.15 <= areaH) break; }
    if (fs < 8) { fs = 8; doc.setFontSize(fs); ls = doc.splitTextToSize(String(k[1]), larg).slice(0, Math.max(1, Math.floor(areaH / (fs * 1.15)))); }
    var hTxt = ls.length * fs * 1.15;
    doc.text(ls, x + 12, y + 22 + (areaH - hTxt) / 2 + fs * 0.9, { lineHeightFactor: 1.15 });
  });
  y += 46 + 20;

  // Gráfico de Pareto (o título só sai junto com a imagem do gráfico)
  if (estado.chart) {
    y = titulo('Pareto dos pontos perdidos', y);
    try {
      var img = estado.chart.toBase64Image('image/png', 1);
      var cw = estado.chart.canvas.width || 1, ch = estado.chart.canvas.height || 1;
      var hMax = 210, esc = Math.min(fullW / cw, hMax / ch);
      var iw = cw * esc, ih = ch * esc;
      doc.addImage(img, 'PNG', margin + (fullW - iw) / 2, y + 6, iw, ih);
      y += ih + 20;
    } catch (e) { y += 6; }
  }

  var estiloTab = { theme: 'grid', styles: { font: 'helvetica', fontSize: 8.5, cellPadding: 4 }, headStyles: { fillColor: [21, 63, 53], textColor: [238, 243, 234] }, alternateRowStyles: { fillColor: [244, 247, 241] }, margin: { left: margin, right: margin } };

  y = garantir(y, 90); // só quebra de página se a tabela não couber embaixo do gráfico
  y = titulo('Prioridades pelo Pareto 80/20', y);
  doc.autoTable(Object.assign({}, estiloTab, {
    startY: y + 4,
    head: [['#', 'Item', 'Pontos possíveis', 'Obtidos', 'Perdidos', '% da perda', '% acumulado', 'Foco']],
    body: pareto.map(function (i, n) {
      return [n + 1, i.rotulo, fmtNum(i.peso, 2), fmtNum(i.obtido, 2), fmtNum(i.perda, 2), fmtNum(i.pct, 1) + '%', fmtNum(i.acumulado, 1) + '%',
        i.perda > 0 ? (i.prioritario ? 'Foco (até 80%)' : 'Acompanhar') : 'Sem perda'];
    })
  }));
  y = doc.lastAutoTable.finalY + 24;

  y = garantir(y, 90);
  y = titulo('Resultado por equipe e quadrimestre', y);
  doc.autoTable(Object.assign({}, estiloTab, {
    startY: y + 4,
    head: [['Equipe', 'Período', 'M1 (atend. por pessoa)', 'M2 (ações compartilhadas)', 'Nota final', 'Desempenho']],
    body: resultados.map(function (r) {
      return [r.equipe, r.periodo, fmtNum(r.m1, 2) + (r.classeM1 !== '—' ? ' (' + r.classeM1 + ')' : ''), fmtNum(r.m2, 2) + '%' + (r.classeM2 !== '—' ? ' (' + r.classeM2 + ')' : ''), fmtNum(r.nota, 2), r.desempenho || '—'];
    })
  }));
  y = doc.lastAutoTable.finalY + 24;

  var lf = linhasFaixa(resultados);
  if (lf.length) {
    y = garantir(y, 90);
    y = titulo('Risco de queda de faixa e metas', y);
    doc.autoTable(Object.assign({}, estiloTab, {
      startY: y + 4,
      styles: { font: 'helvetica', fontSize: 7.8, cellPadding: 3 },
      head: [['Equipe', 'Período', 'Ind.', 'Média', 'Janela do mês', 'Folga até cair', 'Risco', 'O que derrubaria a faixa', 'Manter com folga', 'Meta próxima faixa', 'Meta com margem']],
      body: lf.map(function (x) {
        var f = x.f;
        return [x.r.equipe, x.r.periodo, f.ind, fmtValInd(f.ind, f.valor) + ' (' + f.classe + ')',
          f.num != null && f.den > 0 ? f.num.toLocaleString('pt-BR') + ' ÷ ' + f.den.toLocaleString('pt-BR') + ' (' + f.mesRef + ')' : '—',
          f.margem != null ? fmtValInd(f.ind, f.margem) + ' acima de ' + fmtValInd(f.ind, f.limiteAtual) : '—',
          f.limiteAtual == null ? 'Sem faixa abaixo' : rotuloRisco(f.risco),
          qtdQueda(f),
          f.manter ? qtdMeta(f, f.manter) + ' (≥ ' + fmtValInd(f.ind, f.manter.alvo) + ')' : '—',
          f.subir ? qtdMeta(f, f.subir) + ' (' + f.subir.proxima + ' > ' + fmtValInd(f.ind, f.subir.limite) + ')' : 'já no Ótimo',
          f.subirFolga && f.subir && f.subir.faltam != null ? qtdMeta(f, f.subirFolga) + ' (≥ ' + fmtValInd(f.ind, f.subirFolga.alvo) + ')' : '—'];
      }),
      didParseCell: function (d) {
        if (d.section === 'body' && d.column.index === 6) {
          var t = String(d.cell.raw);
          if (t === 'Risco alto de queda') { d.cell.styles.textColor = [154, 47, 51]; d.cell.styles.fontStyle = 'bold'; }
          else if (t === 'Folga pequena') { d.cell.styles.textColor = [138, 90, 18]; d.cell.styles.fontStyle = 'bold'; }
        }
      }
    }));
    y = doc.lastAutoTable.finalY + 8;
    doc.setFont('helvetica', 'italic'); doc.setFontSize(8.3); doc.setTextColor(81, 96, 90);
    var notaF = doc.splitTextToSize('Quantitativos para o mês em andamento (meses encerrados já estão fechados na média). M1: atendimentos a mais de pessoas já atendidas. M2: novas ações compartilhadas (entre parênteses, ações específicas corrigidas para compartilhadas em até 24 h). Risco alto: até 0,20 do limite da faixa.', fullW);
    doc.text(notaF, margin, y + 6);
    y += notaF.length * 10.5 + 18;
  }

  // Pareto dos profissionais (M1 e M2) e Pareto nota — mesmos dados dos botões da tela
  // (seguem a pill de eMulti da tabela "Nota obtida por profissional").
  var eqSelP = estado.profFiltroEq ? EQUIPES.filter(function (e) { return e.key === estado.profFiltroEq; })[0] : null;
  var sufEq = eqSelP ? ' — ' + eqSelP.label : '';
  if (estado.profGrupos && estado.profGrupos.length) {
    var graficos = CFG_PROF.map(function (c) {
      var d = dadosParetoProf(c.ind);
      return {
        titulo: 'Pareto dos profissionais — ' + c.titulo + sufEq,
        resumo: d.itens.length ? fmtNum(d.total, 0) + ' ' + c.unidade + ' somados · ' + d.chave + ' de ' + d.itens.length + ' profissionais respondem por 80%' : 'Sem ' + c.unidade + ' registrados pelos profissionais no período.',
        cfg: d.itens.length ? configParetoProf(c, d) : null
      };
    });
    var dn = dadosParetoNota();
    graficos.push({
      titulo: 'Pareto nota — pontos da nota sustentados por profissional' + sufEq,
      resumo: (dn.blocos > 1 ? 'Soma das notas dos ' + dn.blocos + ' blocos: ' + fmtNum(dn.nota, 2) + ' pontos' : 'Nota da equipe: ' + fmtNum(dn.nota, 2) + ' de 10')
        + ' (M1 ' + fmtNum(dn.ptsM1, 2) + ' + M2 ' + fmtNum(dn.ptsM2, 2) + ')' + (dn.itens.length ? ' · ' + dn.chave + ' de ' + dn.itens.length + ' profissionais sustentam 80% dos pontos' : ''),
      cfg: dn.itens.length ? configParetoNota(dn) : null
    });
    var GW = 1000, GH = 235, ihG = fullW * GH / GW;
    graficos.forEach(function (g) {
      y = garantir(y, ihG + 40);
      y = titulo(g.titulo, y);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8.8); doc.setTextColor(81, 96, 90);
      doc.text(g.resumo, margin, y + 6, { maxWidth: fullW });
      y += 14;
      var img = g.cfg ? imagemGrafico(g.cfg, GW, GH) : null;
      if (img) { doc.addImage(img, 'PNG', margin, y, fullW, ihG); y += ihG + 18; }
      else { y += 10; }
    });
    y = garantir(y, 30);
    doc.setFont('helvetica', 'italic'); doc.setFontSize(8.3); doc.setTextColor(81, 96, 90);
    var notaP = doc.splitTextToSize('Contribuição = numerador do indicador na janela de referência do quadrimestre (4 meses). Uma ação compartilhada conta para cada profissional que participou dela. '
      + 'Pareto nota: os pontos obtidos pela equipe no M1 e no M2 são divididos na proporção da contribuição (divisão proporcional, não simulação). * Profissional que não é da eMulti do bloco.', fullW);
    doc.text(notaP, margin, y);
    y += notaP.length * 10.5 + 16;
  } else {
    y = garantir(y, 24);
    doc.setFont('helvetica', 'italic'); doc.setFontSize(9); doc.setTextColor(81, 96, 90);
    doc.text('Os Paretos dos profissionais não aparecem porque o cálculo dos profissionais ainda não terminou na tela. Aguarde a tabela "Nota obtida por profissional" e gere o PDF de novo.', margin, y, { maxWidth: fullW });
    y += 24;
  }

  // Prioridades e ações sugeridas (só se a análise já foi gerada na tela)
  var a = estado.analise;
  if (a) {
    y = garantir(y, 60);
    y = titulo('Prioridades e ações sugeridas', y) + 8;
    function bloco(txt, x, w, fonte, estilo, cor) {
      doc.setFont('helvetica', estilo); doc.setFontSize(fonte); doc.setTextColor(cor[0], cor[1], cor[2]);
      doc.splitTextToSize(txt, w).forEach(function (ln) { y = garantir(y, fonte + 4); doc.text(ln, x, y); y += fonte + 3; });
    }
    bloco(a.resumo, margin, fullW, 9.5, 'normal', [30, 40, 36]);
    y += 6;
    a.prioridades.forEach(function (p, i) {
      var n = NIVEL[p.nivel] || { rot: p.nivel };
      y = garantir(y, 50);
      bloco((i + 1) + '. ' + p.indicador + ' — ' + p.equipe + '  [Prioridade ' + n.rot + ']', margin, fullW, 10, 'bold', [21, 63, 53]);
      bloco(p.motivo, margin + 10, fullW - 10, 9, 'normal', [81, 96, 90]);
      var fq = textosFaixa(faixaDaPrioridade(p));
      if (fq.length) {
        bloco('Risco de queda e metas (quantitativos):', margin + 10, fullW - 10, 9, 'bold', [21, 63, 53]);
        fq.forEach(function (l) { bloco('- ' + l.texto, margin + 14, fullW - 14, 8.8, 'normal', l.tipo === 'risco' && l.risco === 'alto' ? [154, 47, 51] : [30, 40, 36]); });
      }
      (p.acoes || []).forEach(function (x) { bloco('• ' + x, margin + 14, fullW - 14, 9, 'normal', [30, 40, 36]); });
      y += 8;
    });
    bloco(a.usouRegras ? 'Sugestões por regras fixas: são mais genéricas. Revise com a equipe antes de aplicar.' : 'Sugestões geradas por IA — revise com a equipe antes de aplicar.', margin, fullW, 8.5, 'italic', [81, 96, 90]);
  } else {
    y = garantir(y, 30);
    doc.setFont('helvetica', 'italic'); doc.setFontSize(9); doc.setTextColor(81, 96, 90);
    doc.text('As prioridades e ações sugeridas não aparecem aqui porque a análise não foi gerada. Clique em "Gerar análise" na tela e gere o PDF de novo para incluí-las.', margin, y, { maxWidth: fullW });
  }

  // Rodapé com numeração
  var total = doc.internal.getNumberOfPages();
  for (var pg = 1; pg <= total; pg++) {
    doc.setPage(pg); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(120, 130, 125);
    doc.text('Secretaria Municipal de Saúde de Varjota — Painel eMulti', margin, H - 16);
    doc.text('Página ' + pg + ' de ' + total, W - margin, H - 16, { align: 'right' });
  }
  doc.save('analises-emulti-' + new Date().toISOString().slice(0, 10) + '.pdf');
}

// ---------- ativação da aba ----------
function ativar() {
  montar();
  atualizarOpcoesProf();
  renderizar();
}

function iniciar() {
  document.addEventListener('click', function (ev) {
    var t = ev.target && ev.target.closest ? ev.target : null;
    if (!t) return;
    var chip = t.closest('[data-ap-prof-eq]');
    if (chip) {
      estado.profFiltroEq = chip.getAttribute('data-ap-prof-eq') || '';
      var box = el('apProfCorpo');
      if (box && estado.profGrupos) box.innerHTML = tabelaProfissionais(estado.profGrupos);
      desenharParetoProf();
      desenharParetoNota();
      return;
    }
    var bn = t.closest('#apParetoNotaBtn');
    if (bn) {
      estado.paretoNotaAberto = !estado.paretoNotaAberto;
      bn.setAttribute('aria-expanded', String(estado.paretoNotaAberto));
      bn.classList.toggle('ap-toggle-ativo', estado.paretoNotaAberto);
      var sn = bn.querySelector('span');
      if (sn) sn.textContent = estado.paretoNotaAberto ? 'Ocultar Pareto nota' : 'Pareto nota';
      var pn = el('apParetoNota');
      if (pn) pn.hidden = !estado.paretoNotaAberto;
      desenharParetoNota();
      if (estado.paretoNotaAberto && pn && pn.scrollIntoView) pn.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      return;
    }
    var bp = t.closest('#apParetoProfBtn');
    if (bp) {
      estado.paretoProfAberto = !estado.paretoProfAberto;
      bp.setAttribute('aria-expanded', String(estado.paretoProfAberto));
      bp.classList.toggle('ap-toggle-ativo', estado.paretoProfAberto);
      var sp = bp.querySelector('span');
      if (sp) sp.textContent = estado.paretoProfAberto ? 'Ocultar Pareto dos profissionais' : 'Pareto dos profissionais';
      var painel = el('apParetoProf');
      if (painel) painel.hidden = !estado.paretoProfAberto;
      desenharParetoProf();
      if (estado.paretoProfAberto && painel && painel.scrollIntoView) painel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      return;
    }
    if (t.closest('#apProfPdf')) gerarPdfProfissionais();
  });
  document.querySelectorAll('.tab[data-tab="pareto"]').forEach(function (btn) {
    btn.addEventListener('click', function () { setTimeout(ativar, 0); });
  });
  window.addEventListener('resize', function () {
    if (estado.chart) { try { estado.chart.resize(); } catch (e) { /* ignore */ } }
    (estado.chartsProf || []).forEach(function (c) { try { c.resize(); } catch (e) { /* ignore */ } });
    if (estado.chartNota) { try { estado.chartNota.resize(); } catch (e) { /* ignore */ } }
  });
}
iniciar();

// Reaproveitados pela aba Gestão Estratégica (gestao-estrategica.js).
export { construirWb, mesesDoQuad, rotuloQuad, opcoesQuad, listarProfissionais, resultadoDoProfissional, filtrarWbPorProfissional };
