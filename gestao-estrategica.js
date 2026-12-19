// ======================================================================
// gestao-estrategica.js
// Aba "Gestão Estratégica" — visível só para a categoria Coordenação (planilha LOGINS).
// Etapa 1: coorte de retorno, cascata da variação (M1/M2), gráfico de controle semanal,
// conversão coletiva → individual e comparação justa entre eMultis.
// Etapa 2: pontos em jogo, rede de colaboração, faltas na nota, quadrante de produtividade
// e qualidade do registro.
// Tudo calculado no navegador com os mesmos dados que o painel já carrega
// (Atendimentos, Participantes Ativ. Coletiva, série mensal e aba PROFISSIONAIS).
// Atenção: a restrição é de exibição (o painel inteiro roda no navegador); quem tem login
// continua tendo acesso aos dados pelo backend.
// ======================================================================

import {
  colsProfissionalNumeradas,
  EQUIPES, estadoApp, calcularSerieTendencia, colIndex, sheetToRows, parseBRDate,
  filtrarLinhasPorEquipe, filtrarAtividadesColetivasPorEquipe, criarFiltroResponsavelEmulti,
  profissionaisRoster, normalizeText, escapeHtml, createMultiSelect, monthShortLabel,
  classificarM1, classificarM2, normalizarNomeProf, nomeEhDaEmultiDasEquipes,
  nomeEhDaEmulti, calcularJanelaPeriodo, limparNomeResponsavel,
  calcularIndicadoresDoPeriodo, suffixedName, colRespParticipantes, temaEhDiscussaoCasoPts
} from './nucleo.js';
import { classificarAcaoM2Atividade } from './listas.js';
import { latestRawSheets, latestWb } from './app.js';
import { construirWb, mesesDoQuad, opcoesQuad, listarProfissionais, resultadoDoProfissional, filtrarWbPorProfissional } from './analises-pareto.js';

var DIA = 864e5;
var MODULOS = [
  { id: 'pontos', nome: 'Pontos em jogo' },
  { id: 'coorte', nome: 'Coorte de retorno' },
  { id: 'cascata', nome: 'Cascata da variação' },
  { id: 'controle', nome: 'Gráfico de controle' },
  { id: 'conversao', nome: 'Coletiva → individual' },
  { id: 'comparacao', nome: 'Comparação justa' },
  { id: 'rede', nome: 'Rede de colaboração' },
  { id: 'faltas', nome: 'Faltas na nota' },
  { id: 'quadrante', nome: 'Quadrante de produtividade' },
  { id: 'qualidade', nome: 'Qualidade do registro' }
];
var EM_BREVE = [];

var st = {
  montado: false, quad: null, equipes: [], modulo: 'pontos', charts: [],
  pontosEq: '', pontosDesm: {}, qualEq: '', quadToken: 0,
  coorteProf: '', cascataEq: '', cascataInd: 'M1', cascataIni: null, cascataFim: null,
  controleMetrica: 'total', cepProf: '', cepDiaInd: 'M1', comparacaoModo: 'M1', cache: { wb: null, mapa: {} }, compToken: 0
};

function el(id) { return document.getElementById(id); }
function fmt(v, d) { return Number(v).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d }); }
function fmtInt(v) { return Math.round(Number(v)).toLocaleString('pt-BR'); }
function sinal(v, d) { return (v > 0 ? '+' : v < 0 ? '−' : '') + fmt(Math.abs(v), d); }
function dia(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
function hoje() { return dia(new Date()); }
function brData(d) { return ('0' + d.getDate()).slice(-2) + '/' + ('0' + (d.getMonth() + 1)).slice(-2); }
function nomeCurto(n) { var p = String(n).trim().split(/\s+/); return p.length > 1 ? p[0] + ' ' + p[p.length - 1] : p[0]; }

// ---------------------------------------------------------------------
// Acesso: só categoria Coordenação
// ---------------------------------------------------------------------
function ehGestor() {
  try {
    var s = JSON.parse(sessionStorage.getItem('painel_emulti_auth') || 'null');
    return !!(s && s.categoria && Date.now() < s.exp && normalizeText(s.categoria).indexOf('COORDENA') >= 0);
  } catch (e) { return false; }
}
function aplicarAcesso() {
  var ok = ehGestor();
  document.querySelectorAll('.tab[data-tab="gestao"]').forEach(function (b) {
    b.hidden = !ok;
    if (!ok && b.classList.contains('active')) {
      var geral = document.querySelector('.tab[data-tab="geral"]');
      if (geral) geral.click();
    }
  });
  var painel = el('tabGestao');
  if (painel && !ok) painel.innerHTML = '<div id="geRaiz"></div>';
  if (!ok) st.montado = false;
  return ok;
}

// ---------------------------------------------------------------------
// Dados
// ---------------------------------------------------------------------
function comEquipes(eqs, fn) {
  var sE = estadoApp.currentEquipes, sU = estadoApp.currentUnidades;
  estadoApp.currentEquipes = eqs; estadoApp.currentUnidades = [];
  try { return fn(); } finally { estadoApp.currentEquipes = sE; estadoApp.currentUnidades = sU; }
}
function quadAtual() { var p = st.quad.split('-'); return { ano: +p[0], q: +p[1] }; }
function ultimoMesQuad() { var q = quadAtual(), m = mesesDoQuad(q.ano, q.q); return m[m.length - 1]; }
function fimDoQuad() { var q = quadAtual(); var f = new Date(q.ano, q.q * 4 + 4, 0); return f < hoje() ? f : hoje(); }
function inicioDoQuad() { var q = quadAtual(); return new Date(q.ano, q.q * 4, 1); }
function cache(chave, fn) {
  if (st.cache.wb !== latestWb) st.cache = { wb: latestWb, mapa: {} };
  if (!(chave in st.cache.mapa)) st.cache.mapa[chave] = fn();
  return st.cache.mapa[chave];
}

// Atendimentos individuais das equipes: [{nome, d, prof, qtd}]
function atendimentos(eqs) {
  return cache('at|' + eqs.map(function (e) { return e.key; }).join(','), function () {
    var rows = filtrarLinhasPorEquipe(sheetToRows(latestRawSheets['Atendimentos'] || []), eqs) || [];
    var h = rows[0] || [];
    var iD = colIndex(h, 'data_hora'), iN = colIndex(h, 'nome'), iP = colIndex(h, 'profissional'), iQ = colIndex(h, 'qtd_atendimentos');
    if (iD < 0 || iN < 0) return [];
    var out = [];
    rows.slice(1).forEach(function (r) {
      var nome = String(r[iN] || '').trim(), d = parseBRDate(r[iD]);
      if (!nome || !d) return;
      var q = iQ >= 0 ? Number(String(r[iQ] || '').replace(',', '.')) : 1;
      out.push({ nome: nome.toUpperCase(), d: dia(d), prof: iP >= 0 ? String(r[iP] || '').trim() : '', qtd: isFinite(q) && q > 0 ? q : 1 });
    });
    return out;
  });
}
// Participações em atividades coletivas das equipes (responsável da eMulti): [{nome, d, tipo}]
function participacoes(eqs) {
  return cache('part|' + eqs.map(function (e) { return e.key; }).join(','), function () {
    var f = filtrarAtividadesColetivasPorEquipe(latestRawSheets['Participantes Ativ. Coletiva'], latestRawSheets['Resumo Atividade Coletiva'], eqs);
    var rows = f && f.part ? sheetToRows(f.part) : [];
    var h = rows[0] || [];
    var iD = colIndex(h, 'data'), iN = colIndex(h, 'participante'), iT = colIndex(h, 'tipo_atividade');
    if (iD < 0) return [];
    var resp = criarFiltroResponsavelEmulti(h);
    var colsProf = [colRespParticipantes(h)].concat(colsProfissionalNumeradas(h)).filter(function (i) { return i >= 0; });
    var out = [];
    rows.slice(1).forEach(function (r) {
      if (!resp.ok(r)) return;
      var d = parseBRDate(r[iD]);
      var nome = iN >= 0 ? String(r[iN] || '').trim() : '';
      if (!d) return;
      var profs = {};
      colsProf.forEach(function (ci) { var k = normalizarNomeProf(r[ci]); if (k) profs[k] = true; });
      out.push({ nome: nome.indexOf('(sem lista nominal') === 0 ? '' : nome.toUpperCase(), d: dia(d), tipo: iT >= 0 ? String(r[iT] || '').trim() || 'Atividade coletiva' : 'Atividade coletiva', profs: profs });
    });
    return out;
  });
}
function serieEquipe(eq, ultimoMes, n) {
  return cache('serie|' + eq.key + '|' + ultimoMes.getTime() + '|' + n, function () {
    return comEquipes([eq], function () { return calcularSerieTendencia(construirWb(eq), ultimoMes, n); });
  });
}

// ---------------------------------------------------------------------
// 1) Coorte de retorno
// ---------------------------------------------------------------------
function calcCoorte(eqs, prof) {
  var porPessoa = {};
  atendimentos(eqs).forEach(function (a) { (porPessoa[a.nome] = porPessoa[a.nome] || []).push(a); });
  var fim = ultimoMesQuad(), meses = [];
  for (var i = 7; i >= 0; i--) meses.push(new Date(fim.getFullYear(), fim.getMonth() - i, 1));
  var idx = {}; meses.forEach(function (m, i) { idx[m.getFullYear() + '-' + m.getMonth()] = i; });
  var linhas = meses.map(function (m) { return { mes: m, novas: 0, j: [30, 60, 90].map(function (n) { return { n: n, eleg: 0, volt: 0 }; }) }; });
  var primeiros = {};
  var h = hoje().getTime();
  Object.keys(porPessoa).forEach(function (k) {
    var arr = porPessoa[k].sort(function (a, b) { return a.d - b.d; });
    var p1 = arr[0], k2 = idx[p1.d.getFullYear() + '-' + p1.d.getMonth()];
    if (k2 === undefined) return; // 1º atendimento fora dos 8 meses
    primeiros[p1.prof] = (primeiros[p1.prof] || 0) + 1;
    if (prof && normalizarNomeProf(p1.prof) !== normalizarNomeProf(prof)) return;
    var seg = null;
    for (var i = 1; i < arr.length; i++) { if (arr[i].d > p1.d) { seg = arr[i]; break; } }
    var L = linhas[k2]; L.novas++;
    L.j.forEach(function (c) {
      if (p1.d.getTime() + c.n * DIA > h) return; // ainda não passou o prazo
      c.eleg++;
      if (seg && (seg.d - p1.d) / DIA <= c.n) c.volt++;
    });
  });
  var profs = Object.keys(primeiros).filter(Boolean).sort(function (a, b) { return primeiros[b] - primeiros[a]; }).slice(0, 8);
  return { linhas: linhas, profs: profs };
}
function htmlCoorte() {
  var c = calcCoorte(st.equipes, st.coorteProf);
  var pct = function (x) { return x.eleg ? x.volt / x.eleg * 100 : null; };
  var MIN = 5; // abaixo disso a % oscila demais
  var comDado = c.linhas.filter(function (l) { return l.j[1].eleg >= 10; });
  var titulo = 'Retorno das pessoas novas por mês de entrada';
  if (comDado.length >= 2) {
    var a = comDado[0], b = comDado[comDado.length - 1], pa = pct(a.j[1]), pb = pct(b.j[1]);
    titulo = 'Retorno em 60 dias ' + (pb < pa - 3 ? 'caiu' : pb > pa + 3 ? 'subiu' : 'ficou estável') + ': ' + fmt(pa, 0) + '% (' + monthShortLabel(a.mes) + ') → ' + fmt(pb, 0) + '% (' + monthShortLabel(b.mes) + ')';
  }
  var cel = function (x) {
    var p = pct(x);
    if (p == null) return '<td class="ge-vazio">ainda não deu</td>';
    if (x.eleg < MIN) return '<td class="ge-vazio" title="Só ' + x.eleg + ' pessoa(s) já tiveram esse prazo">poucos dados (' + x.eleg + ')</td>';
    var forte = Math.round(12 + p * 0.78);
    return '<td style="background:color-mix(in srgb,#2F6F5E ' + forte + '%,var(--surface));color:' + (p > 52 ? '#fff' : 'var(--ink)') + '" title="' + x.volt + ' de ' + x.eleg + '">' + fmt(p, 0) + '%</td>';
  };
  return '<h3 class="ge-achado">' + escapeHtml(titulo) + '</h3>'
    + '<div class="ge-chips">' + [''].concat(c.profs).map(function (p) {
      return '<button type="button" class="ge-chip" data-ge-coorte="' + escapeHtml(p) + '" aria-pressed="' + (st.coorteProf === p) + '">' + escapeHtml(p ? nomeCurto(p) : 'Todos') + '</button>';
    }).join('') + '</div>'
    + '<div class="ge-scroll"><table class="data-table ge-tab"><thead><tr><th>Mês de entrada</th><th>Pessoas novas</th><th>Voltaram em 30 dias</th><th>em 60 dias</th><th>em 90 dias</th></tr></thead><tbody>'
    + c.linhas.map(function (l) { return '<tr><td>' + monthShortLabel(l.mes) + '</td><td>' + fmtInt(l.novas) + '</td>' + (l.novas ? l.j.map(cel).join('') : '<td colspan="3" class="ge-vazio">sem pessoas novas</td>') + '</tr>'; }).join('')
    + '</tbody></table></div>'
    + '<p class="ge-nota">Pessoa nova = 1º atendimento individual da eMulti no histórico carregado, no mês da linha. "Voltou" = teve outro atendimento individual em data posterior dentro do prazo. Só entra no cálculo de cada prazo quem já teve esse tempo para voltar; com menos de 5 pessoas, a célula mostra "poucos dados". ' + (st.coorteProf ? 'Filtro: quem teve o 1º atendimento com ' + escapeHtml(st.coorteProf) + '.' : 'Pills: profissional do 1º atendimento.') + '</p>';
}

// ---------------------------------------------------------------------
// 2) Cascata da variação
// ---------------------------------------------------------------------
function decompor(p0, p1, ind) {
  if (ind === 'M1') {
    var n0 = p0.numeradorM1, d0 = p0.denominadorM1, n1 = p1.numeradorM1, d1 = p1.denominadorM1;
    if (!(d0 > 0 && d1 > 0)) return null;
    var i0 = p0.atendimentosIndividuais, c0 = p0.participacoesColetivas, i1 = p1.atendimentosIndividuais, c1 = p1.participacoesColetivas;
    var passos = [];
    var comp = [i0, c0, i1, c1].every(function (v) { return typeof v === 'number' && isFinite(v); }) && Math.abs(i0 + c0 - n0) < 0.5 && Math.abs(i1 + c1 - n1) < 0.5;
    if (comp) {
      passos.push({ rot: 'Atendimentos individuais', curto: 'Individuais', det: sinal(i1 - i0, 0), v: (i1 - i0) / d0 });
      passos.push({ rot: 'Participações em coletivas', curto: 'Coletivas', det: sinal(c1 - c0, 0), v: (c1 - c0) / d0 });
    } else {
      passos.push({ rot: 'Atendimentos na janela', curto: 'Atendimentos', det: sinal(n1 - n0, 0), v: (n1 - n0) / d0 });
    }
    passos.push({ rot: 'Pessoas atendidas (denominador)', curto: 'Pessoas', det: sinal(d1 - d0, 0), v: n1 / d1 - n1 / d0 });
    return { ini: n0 / d0, fim: n1 / d1, passos: passos };
  }
  var a0 = p0.numeradorM2, t0 = p0.denominadorM2, a1 = p1.numeradorM2, t1 = p1.denominadorM2;
  if (!(t0 > 0 && t1 > 0)) return null;
  var e0 = t0 - a0, e1 = t1 - a1;
  return { ini: 100 * a0 / t0, fim: 100 * a1 / t1, passos: [
    { rot: 'Ações compartilhadas', curto: 'Compartilhadas', det: sinal(a1 - a0, 0), v: 100 * (a1 / (a1 + e0) - a0 / (a0 + e0)) },
    { rot: 'Ações específicas', curto: 'Específicas', det: sinal(e1 - e0, 0), v: 100 * (a1 / (a1 + e1) - a1 / (a1 + e0)) }
  ] };
}
function dadosCascata() {
  var eq = EQUIPES.filter(function (e) { return e.key === st.cascataEq; })[0] || st.equipes[0];
  st.cascataEq = eq.key;
  var serie = serieEquipe(eq, ultimoMesQuad(), 12);
  var n = serie.length;
  if (st.cascataIni == null || st.cascataIni >= n) st.cascataIni = Math.max(0, n - 5);
  if (st.cascataFim == null || st.cascataFim >= n) {
    // padrão: último mês FECHADO (o mês corrente ainda está sendo registrado)
    var ult = serie[n - 1].mes, agora = new Date();
    st.cascataFim = (ult.getFullYear() === agora.getFullYear() && ult.getMonth() === agora.getMonth() && n > 1) ? n - 2 : n - 1;
  }
  if (st.cascataIni >= st.cascataFim) st.cascataIni = Math.max(0, st.cascataFim - 1);
  return { eq: eq, serie: serie, dec: decompor(serie[st.cascataIni], serie[st.cascataFim], st.cascataInd) };
}
function htmlCascata() {
  var d = dadosCascata(), suf = st.cascataInd === 'M2' ? '%' : '';
  var ops = function (sel) { return d.serie.map(function (p, i) { return '<option value="' + i + '"' + (i === sel ? ' selected' : '') + '>' + monthShortLabel(p.mes) + '</option>'; }).join(''); };
  var titulo = 'Sem dados suficientes para decompor a variação';
  if (d.dec) {
    var maior = d.dec.passos.slice().sort(function (a, b) { return Math.abs(b.v) - Math.abs(a.v); })[0];
    var dif = d.dec.fim - d.dec.ini;
    var u = st.cascataInd === 'M2' ? ' p.p.' : '';
    titulo = 'O ' + st.cascataInd + ' ' + (dif < 0 ? 'caiu ' : 'subiu ') + fmt(Math.abs(dif), 2) + u + ' de ' + monthShortLabel(d.serie[st.cascataIni].mes) + ' a ' + monthShortLabel(d.serie[st.cascataFim].mes) + '; o que mais pesou: ' + maior.rot.toLowerCase() + ' (' + sinal(maior.v, 2) + u + ')';
  }
  return '<h3 class="ge-achado">' + escapeHtml(titulo) + '</h3>'
    + '<div class="ge-linha">'
    + '<div class="ge-chips">' + EQUIPES.map(function (e) { return '<button type="button" class="ge-chip" data-ge-casc-eq="' + e.key + '" aria-pressed="' + (e.key === st.cascataEq) + '">' + escapeHtml(e.label) + '</button>'; }).join('') + '</div>'
    + '<div class="ge-chips">' + ['M1', 'M2'].map(function (k) { return '<button type="button" class="ge-chip" data-ge-casc-ind="' + k + '" aria-pressed="' + (k === st.cascataInd) + '">' + k + '</button>'; }).join('') + '</div>'
    + '<label class="ge-sel">De <select id="geCascIni">' + ops(st.cascataIni) + '</select></label>'
    + '<label class="ge-sel">até <select id="geCascFim">' + ops(st.cascataFim) + '</select></label></div>'
    + (d.dec ? '<div class="ge-fig" style="height:340px"><canvas id="geCascChart"></canvas></div>' : '<p class="ge-vazio">Escolha meses com pessoas atendidas e ações registradas.</p>')
    + '<p class="ge-nota">Por padrão compara 4 meses até o último mês fechado (o mês corrente ainda está sendo registrado). Cada degrau mostra quanto um componente mexeu no indicador, mantido o resto (efeito do numerador calculado com o denominador inicial; o do denominador, com o numerador final). Os degraus somam exatamente a variação. Cada mês usa a sua janela de 4 meses, como no painel.</p>';
}
function desenharCascata() {
  var d = dadosCascata(), cv = el('geCascChart');
  if (!d.dec || !cv || typeof Chart === 'undefined') return;
  var suf = st.cascataInd === 'M2' ? '%' : '', v = d.dec.ini, barras = [], cores = [], rot = [], txt = [];
  var mi = monthShortLabel(d.serie[st.cascataIni].mes), mf = monthShortLabel(d.serie[st.cascataFim].mes);
  var estreito = cv.parentNode.clientWidth < 560;
  barras.push([0, v]); cores.push('#1C6D53'); rot.push(mi); txt.push(fmt(v, 2) + suf);
  d.dec.passos.forEach(function (p) {
    barras.push([v, v + p.v]); cores.push(p.v < 0 ? '#B5474B' : '#2F6F5E');
    rot.push(estreito ? p.curto : [p.rot, '(' + p.det + ')']); txt.push(sinal(p.v, 2) + (suf ? ' p.p.' : '')); v += p.v;
  });
  barras.push([0, d.dec.fim]); cores.push('#1C6D53'); rot.push(mf); txt.push(fmt(d.dec.fim, 2) + suf);
  st.charts.push(new Chart(cv.getContext('2d'), {
    type: 'bar',
    data: { labels: rot, datasets: [{ data: barras, backgroundColor: cores, borderRadius: 4, borderSkipped: false }] },
    options: {
      responsive: true, maintainAspectRatio: false, animation: false, layout: { padding: { top: 22 } },
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: function (it) { return txt[it.dataIndex]; } } } },
      scales: { y: { beginAtZero: true, ticks: { callback: function (x) { return fmt(x, 1) + suf; } } }, x: { ticks: { autoSkip: false } } }
    },
    plugins: [{ id: 'geValores', afterDatasetsDraw: function (ch) {
      var ctx = ch.ctx, meta = ch.getDatasetMeta(0);
      ctx.save(); ctx.font = '600 12px Inter, sans-serif'; ctx.fillStyle = getComputedStyle(cv).color || '#13241F'; ctx.textAlign = 'center';
      meta.data.forEach(function (b, i) { ctx.fillText(txt[i], b.x, Math.min(b.y, b.base) - 6); });
      ctx.restore();
    } }]
  }));
}

// ---------------------------------------------------------------------
// 3) Gráfico de controle semanal (CEP)
// ---------------------------------------------------------------------
function segunda(d) { var x = dia(d), w = (x.getDay() + 6) % 7; return new Date(x.getTime() - w * DIA); }
function calcControle(eqs, metrica, prof) {
  var alvo = prof ? normalizarNomeProf(prof) : '';
  var fim = fimDoQuad(), ultimaSeg = segunda(fim);
  if (fim.getTime() === hoje().getTime()) ultimaSeg = new Date(ultimaSeg.getTime() - 7 * DIA); // semana atual incompleta
  var semanas = [];
  for (var i = 25; i >= 0; i--) semanas.push({ ini: new Date(ultimaSeg.getTime() - i * 7 * DIA), v: 0 });
  var pos = {}; semanas.forEach(function (s, i) { pos[s.ini.getTime()] = i; });
  if (metrica !== 'coletivas') atendimentos(eqs).forEach(function (a) { if (alvo && normalizarNomeProf(a.prof) !== alvo) return; var i = pos[segunda(a.d).getTime()]; if (i !== undefined) semanas[i].v += a.qtd; });
  if (metrica !== 'individuais') participacoes(eqs).forEach(function (p) { if (!p.nome || (alvo && !p.profs[alvo])) return; var i = pos[segunda(p.d).getTime()]; if (i !== undefined) semanas[i].v += 1; });
  var vals = semanas.map(function (s) { return s.v; });
  var m = vals.reduce(function (a, b) { return a + b; }, 0) / vals.length;
  // Gráfico XmR (individuais): sigma pela amplitude móvel média ÷ 1,128 — não se deixa
  // inflar por uma mudança de patamar, ao contrário do desvio-padrão comum.
  var mr = 0; for (var q2 = 1; q2 < vals.length; q2++) mr += Math.abs(vals[q2] - vals[q2 - 1]);
  var sd = vals.length > 1 ? (mr / (vals.length - 1)) / 1.128 : 0;
  var lsc = m + 3 * sd, lic = Math.max(0, m - 3 * sd);
  semanas.forEach(function (s) { s.fora = s.v > lsc || s.v < lic; s.corrida = false; });
  // Regra das 8: 8+ semanas seguidas do mesmo lado da média = mudança sustentada
  var corridas = [], ini = 0;
  for (var k = 1; k <= semanas.length; k++) {
    var lado = function (j) { return semanas[j].v > m ? 1 : semanas[j].v < m ? -1 : 0; };
    if (k === semanas.length || lado(k) !== lado(ini) || lado(k) === 0) {
      if (k - ini >= 8 && lado(ini) !== 0) { corridas.push({ ini: ini, fim: k - 1, lado: lado(ini) }); for (var j = ini; j < k; j++) semanas[j].corrida = true; }
      ini = k;
    }
  }
  // sequência final do mesmo lado da média (mesmo menor que 8)
  var lado0 = semanas[semanas.length - 1].v > m ? 1 : semanas[semanas.length - 1].v < m ? -1 : 0, cauda = 0;
  for (var z = semanas.length - 1; z >= 0 && lado0 !== 0 && (semanas[z].v > m ? 1 : semanas[z].v < m ? -1 : 0) === lado0; z--) cauda++;
  return { semanas: semanas, m: m, sd: sd, lsc: lsc, lic: lic, corridas: corridas, cauda: cauda, ladoCauda: lado0 };
}
function profissionaisControle() {
  var lista = listarProfissionais(st.equipes);
  if (st.cepProf && lista.indexOf(st.cepProf) < 0) st.cepProf = '';
  return lista;
}
function htmlControle() {
  var lista = profissionaisControle();
  var c = calcControle(st.equipes, st.controleMetrica, st.cepProf);
  var fora = c.semanas.filter(function (s) { return s.fora; });
  var ult = c.corridas[c.corridas.length - 1];
  var titulo, n = c.semanas.length;
  var foraRecentes = fora.filter(function (s) { return c.semanas.indexOf(s) >= n - 8; });
  if (ult && ult.fim === n - 1) titulo = (ult.lado < 0 ? 'Queda real: ' : 'Alta real: ') + (ult.fim - ult.ini + 1) + ' semanas seguidas ' + (ult.lado < 0 ? 'abaixo' : 'acima') + ' da média desde ' + brData(c.semanas[ult.ini].ini);
  else if (ult && c.cauda >= 4 && ult.lado === -c.ladoCauda && ult.fim >= n - c.cauda - 4) titulo = 'Mudança de patamar: ' + (ult.fim - ult.ini + 1) + ' semanas ' + (ult.lado > 0 ? 'acima' : 'abaixo') + ' da média até ' + brData(c.semanas[ult.fim].ini) + ' e, nas últimas ' + c.cauda + ', ' + (c.ladoCauda < 0 ? 'abaixo' : 'acima') + (foraRecentes.length ? ' (com ' + foraRecentes.length + ' semana fora dos limites)' : '');
  else if (fora.length) titulo = fora.length + ' semana' + (fora.length > 1 ? 's' : '') + ' fora dos limites (' + fora.map(function (s) { return brData(s.ini); }).join(', ') + '); o resto é variação normal';
  else titulo = 'Sem sinais de mudança: as últimas 26 semanas variam dentro do esperado';
  var rot = { total: 'Individuais + coletivas', individuais: 'Atendimentos individuais', coletivas: 'Participações em coletivas' };
  var selProf = '<label class="ge-sel">Profissional <select id="geCepProf"><option value="">Todos os profissionais</option>'
    + lista.map(function (n) { return '<option value="' + escapeHtml(n) + '"' + (n === st.cepProf ? ' selected' : '') + '>' + escapeHtml(n) + '</option>'; }).join('') + '</select></label>';
  if (st.cepProf) titulo = nomeCurto(st.cepProf) + ' — ' + titulo.charAt(0).toLowerCase() + titulo.slice(1);
  return selProf + '<h3 class="ge-achado">' + escapeHtml(titulo) + '</h3>'
    + '<div class="ge-chips">' + Object.keys(rot).map(function (k) { return '<button type="button" class="ge-chip" data-ge-cep="' + k + '" aria-pressed="' + (k === st.controleMetrica) + '">' + rot[k] + '</button>'; }).join('') + '</div>'
    + '<div class="ge-kpis"><div><span>Média semanal</span><b>' + fmt(c.m, 1) + '</b></div><div><span>Limite superior</span><b>' + fmt(c.lsc, 1) + '</b></div><div><span>Limite inferior</span><b>' + fmt(c.lic, 1) + '</b></div><div><span>Sinais</span><b>' + (fora.length + c.corridas.length) + '</b></div></div>'
    + '<div class="ge-fig" style="height:320px"><canvas id="geCepChart"></canvas></div>'
    + '<p class="ge-nota">Gráfico de controle XmR: limites = média ± 3 sigmas, com o sigma calculado pela variação de uma semana para a outra (amplitude móvel), o padrão para séries de saúde. Sinal de mudança real: ponto fora dos limites (vermelho) ou 8+ semanas seguidas do mesmo lado da média (âmbar). Semanas com feriado ou férias costumam aparecer como ponto baixo isolado. A semana atual, incompleta, fica de fora.</p>'
    + htmlDiario();
}
function desenharControle() {
  desenharDiario();
  var c = calcControle(st.equipes, st.controleMetrica, st.cepProf), cv = el('geCepChart');
  if (!cv || typeof Chart === 'undefined') return;
  var lab = c.semanas.map(function (s) { return brData(s.ini); }), cte = function (v) { return c.semanas.map(function () { return +v.toFixed(1); }); };
  st.charts.push(new Chart(cv.getContext('2d'), {
    type: 'line',
    data: { labels: lab, datasets: [
      { label: 'Semana', data: c.semanas.map(function (s) { return s.v; }), borderColor: '#13241F', borderWidth: 2, tension: 0,
        pointRadius: c.semanas.map(function (s) { return s.fora ? 6 : s.corrida ? 4.5 : 3; }),
        pointBackgroundColor: c.semanas.map(function (s) { return s.fora ? '#B5474B' : s.corrida ? '#C68A3D' : '#13241F'; }), pointBorderWidth: 0 },
      { label: 'Média', data: cte(c.m), borderColor: '#1C6D53', borderWidth: 1.5, pointRadius: 0 },
      { label: 'Limite superior', data: cte(c.lsc), borderColor: '#B5474B', borderDash: [6, 5], borderWidth: 1.2, pointRadius: 0 },
      { label: 'Limite inferior', data: cte(c.lic), borderColor: '#B5474B', borderDash: [6, 5], borderWidth: 1.2, pointRadius: 0 }
    ] },
    options: { responsive: true, maintainAspectRatio: false, animation: false, plugins: { legend: { position: 'bottom' } },
      scales: { x: { ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 9 } }, y: { beginAtZero: true } } }
  }));
}

// ---------------------------------------------------------------------
// 3b) M1 e M2 por dia (equipe ou profissional)
// ---------------------------------------------------------------------
// Cada dia é calculado com o mesmo motor do painel (calcularIndicadoresDoPeriodo), só com as linhas
// daquele dia. "Na janela" soma os dias dos 4 meses terminados no dia (M1: ações ÷ pessoas distintas
// da janela; M2: compartilhadas ÷ total de ações). A aba TOTAL RELATÓRIO AC fica de fora: é um total
// mensal fechado e não dá para distribuir por dia nem por profissional.
var FOLHAS_DIA = [['Atendimentos', 'data_hora'], ['Participantes Ativ. Coletiva', 'data'], ['Resumo Atividade Coletiva', 'data'], ['Resumo Reuniões', 'data']];
function chaveDia(d) { return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); }
function wbDasEquipes(eqs) {
  var wb = { SheetNames: [], Sheets: {} };
  var ativ = filtrarAtividadesColetivasPorEquipe(latestRawSheets['Participantes Ativ. Coletiva'], latestRawSheets['Resumo Atividade Coletiva'], eqs);
  Object.keys(latestRawSheets).forEach(function (nome) {
    var linhas;
    if (nome === 'Participantes Ativ. Coletiva' && ativ && ativ.part) linhas = ativ.part;
    else if (nome === 'Resumo Atividade Coletiva' && ativ && ativ.rac) linhas = ativ.rac;
    else linhas = filtrarLinhasPorEquipe(latestRawSheets[nome], eqs);
    var key = suffixedName(nome);
    wb.Sheets[key] = linhas; wb.SheetNames.push(key);
  });
  return wb;
}
function calcDiario(eqs, prof) {
  var ini = inicioDoQuad(), fim = fimDoQuad();
  var chave = 'dia|' + eqs.map(function (e) { return e.key; }).join(',') + '|' + (prof || '') + '|' + ini.getTime() + '|' + fim.getTime();
  return cache(chave, function () {
    return comEquipes(eqs, function () {
      var wb = wbDasEquipes(eqs);
      if (prof) wb = filtrarWbPorProfissional(wb, prof);
      var base = new Date(ini.getFullYear(), ini.getMonth() - 4, ini.getDate());
      var kIni = chaveDia(base), kFim = chaveDia(fim);
      // Separa as linhas de cada aba por dia
      var cab = {}, porDia = {};
      FOLHAS_DIA.forEach(function (f) {
        var ws = wb.Sheets[suffixedName(f[0])], rows = ws ? sheetToRows(ws) : [];
        cab[f[0]] = rows[0] || [];
        var iD = colIndex(cab[f[0]], f[1]);
        if (iD < 0) return;
        rows.slice(1).forEach(function (r) {
          var d = parseBRDate(r[iD]); if (!d) return;
          var k = chaveDia(d); if (k < kIni || k > kFim) return;
          var g = porDia[k] = porDia[k] || {}; (g[f[0]] = g[f[0]] || []).push(r);
        });
      });
      var acKey = suffixedName('TOTAL RELATÓRIO AC'), acWs = wb.Sheets[acKey], acRows = acWs ? sheetToRows(acWs) : [];
      var res = {};
      var warn = console.warn; console.warn = function () {};
      try {
        Object.keys(porDia).forEach(function (k) {
          var g = porDia[k], mini = { SheetNames: wb.SheetNames, Sheets: {} };
          Object.keys(wb.Sheets).forEach(function (n) { mini.Sheets[n] = wb.Sheets[n]; });
          FOLHAS_DIA.forEach(function (f) { mini.Sheets[suffixedName(f[0])] = [cab[f[0]]].concat(g[f[0]] || []); });
          if (acWs) mini.Sheets[acKey] = acRows.length ? [acRows[0]] : [];
          var y = Math.floor(k / 10000), m = Math.floor(k / 100) % 100 - 1, dd = k % 100;
          var r = calcularIndicadoresDoPeriodo(mini, { inicio: new Date(y, m, dd), fim: new Date(y, m, dd, 23, 59, 59, 999) });
          res[k] = { num1: r.data.numeradorM1 || 0, at: r.data.atendimentosIndividuais || 0, part: r.data.participacoesColetivas || 0,
            pessoas: (r.pessoasAtendidas.rows || []).map(function (p) { return String(p[0]).toUpperCase(); }),
            cont: (r.pessoasAtendidas.rows || []).reduce(function (o, p) { o[String(p[0]).toUpperCase()] = +p[3] || 0; return o; }, {}),
            num2: r.data.numeradorM2 || 0, den2: r.data.denominadorM2 || 0 };
        });
      } finally { console.warn = warn; }
      var vazio = { num1: 0, at: 0, part: 0, pessoas: [], cont: {}, num2: 0, den2: 0 };
      var dias = [];
      for (var d = dia(ini); d <= fim; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
        var x = res[chaveDia(d)] || vazio, fds = d.getDay() === 0 || d.getDay() === 6;
        if (fds && !x.num1 && !x.den2) continue; // fim de semana sem registro
        var jIni = chaveDia(new Date(d.getFullYear(), d.getMonth() - 4, d.getDate() + 1)), jFim = chaveDia(d);
        var n1 = 0, pes = {}, n2 = 0, d2 = 0;
        Object.keys(res).forEach(function (k) {
          k = +k; if (k < jIni || k > jFim) return;
          var y = res[k]; n1 += y.num1; n2 += y.num2; d2 += y.den2;
          y.pessoas.forEach(function (p) { pes[p] = (pes[p] || 0) + (y.cont[p] || 0); });
        });
        var den1j = Object.keys(pes).length;
        // Pessoas atendidas NO dia: quantos atendimentos cada uma soma na janela de 4 meses até o dia
        var somaJ = 0, retorno = 0;
        x.pessoas.forEach(function (p) { somaJ += pes[p] || 0; if ((pes[p] || 0) > (x.cont[p] || 0)) retorno++; });
        dias.push({ d: d, num1: x.num1, den1: x.pessoas.length, at: x.at, part: x.part,
          m1: x.pessoas.length ? somaJ / x.pessoas.length : null, somaJ: somaJ, retorno: retorno,
          novos: x.pessoas.length ? x.pessoas.length - retorno : null,
          num2: x.num2, den2: x.den2, m2: x.den2 ? x.num2 / x.den2 * 100 : null,
          num1j: n1, den1j: den1j, m1j: den1j ? n1 / den1j : null, num2j: n2, den2j: d2, m2j: d2 ? n2 / d2 * 100 : null });
      }
      return dias;
    });
  });
}
function pillsDiario() {
  var op = [['M1', 'Taxa de retorno por dia (janela do M1)'], ['NV', 'Taxa de entrada por dia (pacientes novos)'], ['M2', 'Ações compartilhadas por dia (M2)']];
  return '<div class="ge-chips">' + op.map(function (o) { return '<button type="button" class="ge-chip" data-ge-cep-dia="' + o[0] + '" aria-pressed="' + (st.cepDiaInd === o[0]) + '">' + o[1] + '</button>'; }).join('') + '</div>';
}
// Taxa de entrada: pessoas atendidas no dia SEM nenhum outro atendimento na janela de 4 meses
// antes daquele dia (entram no denominador do M1 naquele dia).
function htmlEntrada() {
  var dias = calcDiario(st.equipes, st.cepProf);
  var com = dias.filter(function (x) { return x.novos != null; });
  var quem = st.cepProf ? nomeCurto(st.cepProf) : (st.equipes.length === EQUIPES.length ? 'eMultis' : st.equipes.map(function (e) { return e.label; }).join(' + '));
  var totN = com.reduce(function (a, x) { return a + x.novos; }, 0), totP = com.reduce(function (a, x) { return a + x.den1; }, 0);
  var med = com.length ? totN / com.length : null, pct = totP ? totN / totP * 100 : null;
  var melhor = com.slice().sort(function (a, b) { return b.novos - a.novos; })[0];
  var ult = dias.filter(function (x) { return x.den1j; }).pop();
  var titulo = !com.length ? quem + ': nenhum atendimento no quadrimestre'
    : quem + ': taxa de entrada de ' + fmt(med, 1) + ' paciente' + (med >= 1.95 ? 's' : '') + ' novo' + (med >= 1.95 ? 's' : '') + ' por dia (' + fmt(pct, 0) + '% das pessoas atendidas em cada dia)'
      + (ult ? '; na janela até ' + brData(ult.d) + ' são ' + fmtInt(ult.den1j) + ' pessoas, o denominador do M1' : '');
  return '<h3 class="ge-achado ge-achado-2">' + escapeHtml(titulo) + '</h3>' + pillsDiario()
    + '<div class="ge-kpis"><div><span>Taxa de entrada (novos por dia)</span><b>' + (med == null ? '—' : fmt(med, 1)) + '</b></div>'
    + '<div><span>Pessoas do dia que eram novas</span><b>' + (pct == null ? '—' : fmt(pct, 0) + '%') + '</b></div>'
    + '<div><span>Dia com mais entradas</span><b>' + (melhor ? fmtInt(melhor.novos) + ' <small style="font-size:13px;font-weight:500">(' + brData(melhor.d) + ')</small>' : '—') + '</b></div>'
    + '<div><span>Pacientes novos no quadrimestre</span><b>' + fmtInt(totN) + '</b></div></div>'
    + '<div class="ge-fig" style="height:320px"><canvas id="geDiaChart"></canvas></div>'
    + '<p class="ge-nota">Barras: pacientes novos na janela em cada dia = pessoas atendidas no dia que não tinham nenhum outro atendimento (individual ou participação em coletiva) nos 4 meses anteriores. Linha: média móvel dos últimos 5 dias com registro. '
    + 'Cada paciente novo entra no denominador do M1: para o M1 ficar acima de 3, cada um precisa somar mais de 3 atendimentos na janela. Entrada alta com retorno baixo derruba o M1; entrada baixa por muito tempo esvazia a janela. '
    + 'Valores calculados pela planilha. Fins de semana sem registro ficam de fora.</p>';
}
function desenharEntrada(cv) {
  var dias = calcDiario(st.equipes, st.cepProf);
  var mm = dias.map(function (x, i) {
    var v = []; for (var k = i; k >= 0 && v.length < 5; k--) if (dias[k].novos != null) v.push(dias[k].novos);
    return x.novos == null || !v.length ? null : +(v.reduce(function (a, b) { return a + b; }, 0) / v.length).toFixed(2);
  });
  st.charts.push(new Chart(cv.getContext('2d'), {
    type: 'bar',
    data: { labels: dias.map(function (x) { return brData(x.d); }), datasets: [
      { type: 'bar', label: 'Pacientes novos no dia', data: dias.map(function (x) { return x.novos; }), backgroundColor: 'rgba(198,138,61,.45)', borderRadius: 3, order: 2 },
      { type: 'line', label: 'Média móvel (5 dias com registro)', data: mm, borderColor: '#13241F', borderWidth: 2, pointRadius: 0, tension: 0.25, spanGaps: true, order: 1 }
    ] },
    options: { responsive: true, maintainAspectRatio: false, animation: false, interaction: { mode: 'index', intersect: false },
      plugins: { legend: { position: 'bottom' }, tooltip: { callbacks: {
        title: function (it) { var x = dias[it[0].dataIndex]; return ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'][x.d.getDay()] + ' ' + brData(x.d); },
        label: function (it) {
          var x = dias[it.dataIndex];
          if (it.datasetIndex === 1) return it.raw == null ? null : 'Média móvel: ' + fmt(it.raw, 1) + ' novos por dia';
          if (x.novos == null) return 'Sem atendimento';
          return 'Novos no dia: ' + fmtInt(x.novos) + ' de ' + fmtInt(x.den1) + ' pessoas (' + fmt(x.novos / x.den1 * 100, 0) + '%); ' + fmtInt(x.retorno) + ' retorno' + (x.retorno === 1 ? '' : 's');
        } } } },
      scales: { x: { ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 12 } }, y: { beginAtZero: true, ticks: { precision: 0 }, title: { display: true, text: 'pacientes novos' } } } }
  }));
}
function htmlDiario() {
  if (st.cepDiaInd === 'NV') return htmlEntrada();
  var M1 = st.cepDiaInd === 'M1';
  var dias = calcDiario(st.equipes, st.cepProf);
  var chave = M1 ? 'm1' : 'm2', dec = M1 ? 2 : 1, un = M1 ? '' : '%';
  var com = dias.filter(function (x) { return x[chave] != null; });
  var ult = dias.filter(function (x) { return x[chave + 'j'] != null; }).pop();
  var med = com.length ? com.reduce(function (a, x) { return a + x[chave]; }, 0) / com.length : null;
  var melhor = com.slice().sort(function (a, b) { return b[chave] - a[chave]; })[0];
  var quem = st.cepProf ? nomeCurto(st.cepProf) : (st.equipes.length === EQUIPES.length ? 'eMultis' : st.equipes.map(function (e) { return e.label; }).join(' + '));
  var titulo;
  if (!com.length) titulo = quem + ': nenhum ' + (M1 ? 'atendimento' : 'registro de ação') + ' no quadrimestre';
  else {
    var fx = ult ? (M1 ? classificarM1(ult.m1j) : classificarM2(ult.m2j)) : '—';
    titulo = quem + ': ' + st.cepDiaInd + ' na janela de 4 meses até ' + brData(ult.d) + ' = ' + fmt(ult[chave + 'j'], dec) + un + ' (' + fx + ')'
      + (M1 ? '; taxa média de retorno por dia: ' + fmt(med, 2) + ' atendimentos na janela por pessoa atendida no dia'
            : '; em média, ' + fmt(med, 1) + '% das ações de cada dia foram compartilhadas');
  }
  return '<h3 class="ge-achado ge-achado-2">' + escapeHtml(titulo) + '</h3>' + pillsDiario()
    + '<div class="ge-kpis"><div><span>' + (M1 ? 'Taxa média de retorno' : 'Média diária') + '</span><b>' + (med == null ? '—' : fmt(med, dec) + un) + '</b></div>'
    + '<div><span>Melhor dia</span><b>' + (melhor ? fmt(melhor[chave], dec) + un + ' <small style="font-size:13px;font-weight:500">(' + brData(melhor.d) + ')</small>' : '—') + '</b></div>'
    + '<div><span>Dias com registro</span><b>' + com.length + '</b></div>'
    + (M1
      ? '<div><span>Pessoas do dia que eram retorno</span><b>' + (com.length ? fmt(com.reduce(function (a, x) { return a + x.retorno; }, 0) / Math.max(1, com.reduce(function (a, x) { return a + x.den1; }, 0)) * 100, 0) + '%' : '—') + '</b></div></div>'
      : '<div><span>Compartilhadas ÷ ações no quadrimestre</span><b>' + fmtInt(com.reduce(function (a, x) { return a + x.num2; }, 0)) + ' ÷ ' + fmtInt(com.reduce(function (a, x) { return a + x.den2; }, 0)) + '</b></div></div>')
    + '<div class="ge-fig" style="height:320px"><canvas id="geDiaChart"></canvas></div>'
    + '<p class="ge-nota">' + (M1
      ? 'Barras: taxa de retorno do dia = para as pessoas atendidas no dia, a média de atendimentos (individuais + participações em coletivas) que cada uma soma na janela de 4 meses terminada no dia, contando o próprio dia. Perto de 1 = o dia foi de gente nova; acima de 2 = o dia foi de retornos. "Pessoas do dia que eram retorno" = quem já tinha outro atendimento na janela antes daquele dia. Linha: M1 na janela móvel de 4 meses terminada no dia (todas as pessoas da janela), que é o que pesa na nota. As barras tendem a ficar acima da linha, porque quem volta muito aparece em mais dias. '
      : 'Barras: M2 do dia = ações compartilhadas do dia ÷ todas as ações da eMulti no dia (atendimentos individuais, atividades coletivas e reuniões). Linha: M2 na janela móvel de 4 meses terminada no dia. ')
    + 'Linhas tracejadas: limites das faixas Suficiente, Bom e Ótimo. Valores calculados pela planilha, sem a aba TOTAL RELATÓRIO AC (total mensal que não se distribui por dia nem por profissional), então podem diferir do oficial. Fins de semana sem registro ficam de fora.</p>';
}
function desenharDiario() {
  var cv = el('geDiaChart');
  if (!cv || typeof Chart === 'undefined') return;
  if (st.cepDiaInd === 'NV') { desenharEntrada(cv); return; }
  var M1 = st.cepDiaInd === 'M1', chave = M1 ? 'm1' : 'm2', dec = M1 ? 2 : 1, un = M1 ? '' : '%';
  var dias = calcDiario(st.equipes, st.cepProf);
  var r2 = function (v) { return v == null ? null : +v.toFixed(dec + 1); };
  var faixas = M1 ? [['Suficiente', 1, '#C68A3D'], ['Bom', 2, '#5A9A7E'], ['Ótimo', 3, '#1C6D53']] : [['Suficiente', 1, '#C68A3D'], ['Bom', 2.5, '#5A9A7E'], ['Ótimo', 5, '#1C6D53']];
  var ds = [
    { type: 'bar', label: M1 ? 'Taxa de retorno do dia' : 'M2 do dia', data: dias.map(function (x) { return r2(x[chave]); }), backgroundColor: 'rgba(28,109,83,.35)', borderRadius: 3, order: 3 },
    { type: 'line', label: st.cepDiaInd + ' na janela de 4 meses', data: dias.map(function (x) { return r2(x[chave + 'j']); }), borderColor: '#13241F', borderWidth: 2, pointRadius: 0, tension: 0.2, order: 1 }
  ].concat(faixas.map(function (f) {
    return { type: 'line', label: f[0] + ' (> ' + fmt(f[1], M1 ? 0 : 1) + un + ')', data: dias.map(function () { return f[1]; }), borderColor: f[2], borderDash: [6, 5], borderWidth: 1.2, pointRadius: 0, order: 2 };
  }));
  st.charts.push(new Chart(cv.getContext('2d'), {
    type: 'bar',
    data: { labels: dias.map(function (x) { return brData(x.d); }), datasets: ds },
    options: { responsive: true, maintainAspectRatio: false, animation: false, interaction: { mode: 'index', intersect: false },
      plugins: { legend: { position: 'bottom' }, tooltip: { filter: function (it) { return it.datasetIndex < 2; }, callbacks: {
        title: function (it) { var x = dias[it[0].dataIndex]; return ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'][x.d.getDay()] + ' ' + brData(x.d); },
        label: function (it) {
          var x = dias[it.dataIndex], j = it.datasetIndex === 1;
          var v = j ? x[chave + 'j'] : x[chave];
          if (v == null) return (j ? 'Janela' : M1 ? 'Retorno do dia' : 'Dia') + ': sem registro';
          var det = M1 ? (j ? fmtInt(x.num1j) + ' ações ÷ ' + fmtInt(x.den1j) + ' pessoas' : fmtInt(x.somaJ) + ' atendimentos na janela ÷ ' + fmtInt(x.den1) + ' pessoas do dia; ' + fmtInt(x.retorno) + ' já atendidas antes')
                       : (j ? fmtInt(x.num2j) + ' compartilhadas ÷ ' + fmtInt(x.den2j) + ' ações' : fmtInt(x.num2) + ' compartilhadas ÷ ' + fmtInt(x.den2) + ' ações');
          return (j ? 'M1 na janela 4 meses: ' : M1 ? 'Taxa de retorno do dia: ' : 'Dia: ') + fmt(v, dec) + un + ' (' + det + ')';
        } } } },
      scales: { x: { ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 12 } }, y: { beginAtZero: true, ticks: { callback: function (v) { return fmt(v, M1 ? 1 : 0) + un; } } } } }
  }));
}

// ---------------------------------------------------------------------
// 4) Conversão coletiva -> individual
// ---------------------------------------------------------------------
function calcConversao(eqs) {
  var ini = inicioDoQuad().getTime(), fim = fimDoQuad().getTime(), h = hoje().getTime();
  var indiv = {};
  atendimentos(eqs).forEach(function (a) { (indiv[a.nome] = indiv[a.nome] || []).push(a.d.getTime()); });
  var porTipo = {};
  participacoes(eqs).forEach(function (p) {
    if (!p.nome || p.d.getTime() < ini || p.d.getTime() > fim) return;
    var t = porTipo[p.tipo] = porTipo[p.tipo] || {};
    if (!t[p.nome] || p.d < t[p.nome]) t[p.nome] = p.d; // 1ª participação no quadrimestre
  });
  return Object.keys(porTipo).map(function (tipo) {
    var pessoas = porTipo[tipo], n = 0, depois = 0, antes = 0, novas = 0, aberta = 0;
    Object.keys(pessoas).forEach(function (nome) {
      var d = pessoas[nome].getTime(), ds = indiv[nome] || [];
      n++;
      var teveAntes = ds.some(function (x) { return x < d && x >= d - 120 * DIA; });
      var teveDepois = ds.some(function (x) { return x > d && x <= d + 60 * DIA; });
      if (teveAntes) antes++;
      if (teveDepois) { depois++; if (!teveAntes) novas++; }
      if (d + 60 * DIA > h) aberta++;
    });
    return { tipo: tipo, n: n, depois: depois, antes: antes, novas: novas, aberta: aberta };
  }).filter(function (t) { return t.n >= 3; }).sort(function (a, b) { return b.depois / b.n - a.depois / a.n || b.n - a.n; });
}
function htmlConversao() {
  var c = calcConversao(st.equipes);
  if (!c.length) return '<h3 class="ge-achado">Sem participações nominais em atividades coletivas neste quadrimestre</h3><p class="ge-nota">Só entram tipos de atividade com 3+ participantes identificados pelo nome.</p>';
  var a = c[0], b = c[c.length - 1];
  var titulo = c.length > 1 ? escapeHtml(a.tipo) + ' gera mais retorno individual (' + fmt(a.depois / a.n * 100, 0) + '%); ' + escapeHtml(b.tipo) + ', o menor (' + fmt(b.depois / b.n * 100, 0) + '%)' : escapeHtml(a.tipo) + ': ' + fmt(a.depois / a.n * 100, 0) + '% dos participantes tiveram atendimento individual depois';
  var abertas = c.reduce(function (s, t) { return s + t.aberta; }, 0);
  return '<h3 class="ge-achado">' + titulo + '</h3><div class="ge-barras">'
    + c.map(function (t) {
      var p = t.depois / t.n * 100;
      return '<div class="ge-bl"><span class="ge-bl-r">' + escapeHtml(t.tipo) + '<small>' + fmtInt(t.n) + ' participantes · ' + fmtInt(t.antes) + ' já em acompanhamento individual</small></span>'
        + '<span class="ge-bar"><i style="width:' + p.toFixed(1) + '%;background:' + (p >= 50 ? '#2F6F5E' : p >= 20 ? '#C68A3D' : '#B5474B') + '"></i></span>'
        + '<span class="ge-bl-v"><b>' + fmt(p, 0) + '%</b> (' + fmtInt(t.depois) + ')<small>' + fmtInt(t.novas) + ' novos no individual</small></span></div>';
    }).join('') + '</div>'
    + '<p class="ge-nota">% dos participantes (pela 1ª participação no quadrimestre) que tiveram atendimento individual da eMulti em até 60 dias depois. "Novos no individual" = sem atendimento individual nos 120 dias anteriores. '
    + (abertas ? fmtInt(abertas) + ' participações têm menos de 60 dias e ainda podem converter. ' : '') + 'Identificação pelo nome do participante; atividades sem lista nominal ficam de fora.</p>';
}

// ---------------------------------------------------------------------
// 5) Comparação justa entre eMultis
// ---------------------------------------------------------------------
function calcComparacao(eqs) {
  var mes = ultimoMesQuad();
  var porEq = {};
  profissionaisRoster.forEach(function (p) { if (p.equipeKey) (porEq[p.equipeKey] = porEq[p.equipeKey] || {})[normalizarNomeProf(p.nome)] = true; });
  return eqs.map(function (eq) {
    var pt = serieEquipe(eq, mes, 1)[0] || {};
    var nProf = Object.keys(porEq[eq.key] || {}).length;
    return { eq: eq, nProf: nProf, num1: pt.numeradorM1 || 0, den1: pt.denominadorM1 || 0, num2: pt.numeradorM2 || 0, den2: pt.denominadorM2 || 0, m1: pt.m1, m2: pt.m2 };
  });
}
function htmlComparacao() {
  var c = calcComparacao(st.equipes), M1 = st.comparacaoModo === 'M1';
  var val = function (x) { return x.nProf ? (M1 ? x.num1 : x.num2) / x.nProf / 4 : null; };
  var abs = function (x) { return M1 ? x.num1 : x.num2; };
  var ok = c.filter(function (x) { return val(x) != null; });
  var mx = Math.max.apply(null, ok.map(val).concat([0.0001])), med = ok.length ? ok.reduce(function (s, x) { return s + val(x); }, 0) / ok.length : 0;
  var titulo = 'Produção por profissional nas eMultis';
  if (ok.length > 1) {
    var topAbs = c.slice().sort(function (a, b) { return abs(b) - abs(a); })[0], topRel = ok.slice().sort(function (a, b) { return val(b) - val(a); })[0];
    titulo = topAbs === topRel ? topRel.eq.label + ' lidera também por profissional (' + fmt(val(topRel), 1) + '/mês)' : 'Em números absolutos lidera ' + topAbs.eq.label + '; por profissional, ' + topRel.eq.label + ' (' + fmt(val(topRel), 1) + '/mês)';
  }
  var unid = M1 ? 'atendimentos' : 'ações compartilhadas';
  return '<h3 class="ge-achado">' + escapeHtml(titulo) + '</h3>'
    + '<div class="ge-chips"><button type="button" class="ge-chip" data-ge-comp="M1" aria-pressed="' + M1 + '">Atendimentos por profissional/mês</button><button type="button" class="ge-chip" data-ge-comp="M2" aria-pressed="' + !M1 + '">Ações compartilhadas por profissional/mês</button></div>'
    + '<div class="ge-barras">' + c.map(function (x) {
      var v = val(x);
      return '<div class="ge-bl"><span class="ge-bl-r">' + escapeHtml(x.eq.label) + '<small>' + (x.nProf ? x.nProf + ' profissionais cadastrados' : 'sem profissionais no cadastro') + '</small></span>'
        + '<span class="ge-bar"><i style="width:' + (v != null ? (v / mx * 100).toFixed(1) : 0) + '%;background:' + (v != null && v >= med ? '#2F6F5E' : '#C68A3D') + '"></i></span>'
        + '<span class="ge-bl-v"><b>' + (v != null ? fmt(v, 1) : '—') + '</b><small>' + fmtInt(abs(x)) + ' ' + unid + ' na janela</small></span></div>';
    }).join('') + '</div>'
    + '<div class="ge-scroll"><table class="data-table ge-tab"><thead><tr><th>eMulti</th><th>Profissionais</th><th>M1</th><th>M2</th><th>Atendimentos/prof./mês</th><th>Compartilhadas/prof./mês</th></tr></thead><tbody>'
    + c.map(function (x) {
      var f1 = x.m1 != null ? classificarM1(x.m1) : '—', f2 = x.m2 != null ? classificarM2(x.m2) : '—';
      return '<tr><td>' + escapeHtml(x.eq.label) + '</td><td>' + x.nProf + '</td><td>' + (x.m1 != null ? fmt(x.m1, 2) + ' <small>' + f1 + '</small>' : '—') + '</td><td>' + (x.m2 != null ? fmt(x.m2, 2) + '% <small>' + f2 + '</small>' : '—') + '</td><td>' + (x.nProf ? fmt(x.num1 / x.nProf / 4, 1) : '—') + '</td><td>' + (x.nProf ? fmt(x.num2 / x.nProf / 4, 1) : '—') + '</td></tr>';
    }).join('') + '</tbody></table></div>'
    + '<p class="ge-nota">Janela de 4 meses até ' + monthShortLabel(ultimoMesQuad()) + ', dividida por 4 e pelo número de profissionais cadastrados na eMulti (aba PROFISSIONAIS). Barra verde = acima da média das eMultis (' + fmt(med, 1) + '). Não considera carga horária nem afastamentos.</p>'
    + '<h3 class="ge-achado ge-achado-2">Por profissional</h3>'
    + '<div id="geCompProf"><p class="ge-vazio">Calculando os profissionais…</p></div>';
}

// Profissionais de cada eMulti: mesma metodologia da tabela "Nota obtida por profissional"
// (Análises): só as ações registradas pelo profissional. Por mês = numerador da janela de
// referência (4 meses até o último mês do quadrimestre) ÷ 4. Quem não é da eMulti e não teve
// produção fica de fora; quem é da equipe aparece mesmo zerado.
function linhaProf(eq, q, nome) {
  return cache('prof|' + eq.key + '|' + q.ano + '|' + q.q + '|' + normalizarNomeProf(nome), function () {
    var r = resultadoDoProfissional(eq, q.ano, q.q, nome);
    var fora = !nomeEhDaEmultiDasEquipes(nome, [eq]);
    var prod = !!(r && (r.numM1 > 0 || r.numM2 > 0));
    if (fora && !prod) return null;
    return { nome: nome, fora: fora, r: r, atMes: r && r.numM1 > 0 ? r.numM1 / 4 : 0, compMes: r && r.numM2 > 0 ? r.numM2 / 4 : 0 };
  });
}
function carregarProfissionais() {
  var box = el('geCompProf');
  if (!box) return;
  var token = ++st.compToken, q = quadAtual(), eqs = st.equipes.slice();
  var jobs = [];
  eqs.forEach(function (eq) { listarProfissionais([eq]).forEach(function (nome) { jobs.push({ eq: eq, nome: nome }); }); });
  var porEq = {}; eqs.forEach(function (e) { porEq[e.key] = []; });
  var i = 0;
  (function passo() {
    if (token !== st.compToken || !el('geCompProf')) return; // trocou de módulo/filtro
    var fim = Math.min(i + 3, jobs.length);
    for (; i < fim; i++) {
      try { var l = linhaProf(jobs[i].eq, q, jobs[i].nome); if (l) porEq[jobs[i].eq.key].push(l); }
      catch (e) { console.warn('[gestão] profissional', jobs[i].nome, e); }
    }
    if (i < jobs.length) { el('geCompProf').innerHTML = '<p class="ge-vazio">Calculando os profissionais… ' + i + ' de ' + jobs.length + '</p>'; setTimeout(passo, 0); return; }
    el('geCompProf').innerHTML = htmlProfissionais(eqs, porEq);
  })();
}
function htmlProfissionais(eqs, porEq) {
  var M1 = st.comparacaoModo === 'M1';
  var blocos = eqs.map(function (eq) {
    var linhas = (porEq[eq.key] || []).slice();
    if (!linhas.length) return '';
    var val = function (l) { return M1 ? l.atMes : l.compMes; };
    // Média dos profissionais DA equipe (não total ÷ cadastrados: uma ação compartilhada conta
    // para cada profissional que participou, então a soma individual passa do total da equipe).
    var daEq = linhas.filter(function (l) { return !l.fora; });
    var mediaEq = daEq.length ? daEq.reduce(function (s2, l) { return s2 + val(l); }, 0) / daEq.length : null;
    linhas.sort(function (a, b) { return val(b) - val(a) || a.nome.localeCompare(b.nome, 'pt-BR'); });
    var mx = Math.max.apply(null, linhas.map(val).concat([mediaEq || 0, 0.0001]));
    var abaixo = mediaEq != null ? linhas.filter(function (l) { return !l.fora && val(l) < mediaEq; }).length : 0;
    var pill = function (c) { return c && c !== '—' ? '<span class="ge-pill ge-pill-' + normalizeText(c).toLowerCase() + '">' + c + '</span>' : ''; };
    return '<div class="ge-prof-bloco"><div class="ge-prof-cab"><b>' + escapeHtml(eq.label) + '</b>'
      + (mediaEq != null ? '<span>média dos profissionais da equipe: <b>' + fmt(mediaEq, 1) + '</b> ' + (M1 ? 'atendimentos' : 'compartilhadas') + '/mês · ' + abaixo + ' de ' + daEq.length + ' abaixo da média</span>' : '') + '</div>'
      + '<div class="ge-scroll"><table class="data-table ge-tab ge-tab-prof"><thead><tr><th>Profissional</th><th>M1</th><th>M2</th><th>Atendimentos/mês</th><th>Compartilhadas/mês</th><th class="ge-col-barra">' + (M1 ? 'Atendimentos/mês' : 'Compartilhadas/mês') + ' em relação à média dos profissionais</th></tr></thead><tbody>'
      + linhas.map(function (l) {
        var r = l.r || {}, v = val(l), rel = mediaEq ? v / mediaEq * 100 : null;
        var cor = rel == null ? '#9DB3A6' : rel >= 100 ? '#2F6F5E' : rel >= 60 ? '#C68A3D' : '#B5474B';
        return '<tr' + (l.fora ? ' class="ge-fora"' : '') + '><td>' + escapeHtml(l.nome) + (l.fora ? ' <small>* de outra eMulti</small>' : '') + '</td>'
          + '<td>' + (r.m1 != null ? fmt(r.m1, 2) + ' ' + pill(r.classeM1) : '—') + '</td>'
          + '<td>' + (r.m2 != null ? fmt(r.m2, 2) + '% ' + pill(r.classeM2) : '—') + '</td>'
          + '<td>' + fmt(l.atMes, 1) + '</td><td>' + fmt(l.compMes, 1) + '</td>'
          + '<td class="ge-col-barra"><div class="ge-rel"><span class="ge-bar"><i style="width:' + (v / mx * 100).toFixed(1) + '%;background:' + cor + '"></i>'
          + (mediaEq ? '<em style="left:' + (mediaEq / mx * 100).toFixed(1) + '%" title="Média dos profissionais da equipe"></em>' : '') + '</span>'
          + '<span class="ge-rel-v">' + (rel != null ? fmt(rel, 0) + '%' : '—') + '</span></div></td></tr>';
      }).join('') + '</tbody></table></div></div>';
  }).join('');
  if (!blocos) return '<p class="ge-vazio">Nenhum profissional com produção nas eMultis escolhidas.</p>';
  return blocos + '<p class="ge-nota">Cada profissional é calculado só com as ações registradas por ele (mesma metodologia da tabela "Nota obtida por profissional", na aba Análises). '
    + 'Por mês = janela de 4 meses até ' + monthShortLabel(ultimoMesQuad()) + ' ÷ 4. Barra: verde = na média dos profissionais da equipe ou acima; âmbar = 60% a 99% da média; vermelho = abaixo de 60%. O traço marca essa média (calculada só com quem é da eMulti). '
    + 'Uma ação compartilhada conta para cada profissional que participou dela, por isso a soma dos profissionais passa do total da equipe e a média deles é maior que a da barra de cima. * Profissional de outra eMulti com produção registrada nesta (coletiva ou reunião só conta para ele quando é o responsável).</p>';
}

// =====================================================================
// ETAPA 2
// =====================================================================
var PTS = { Regular: 0.25, Suficiente: 0.5, Bom: 0.75, 'Ótimo': 1 };
var LIM = { M1: [1, 2, 3], M2: [1, 2.5, 5] };
function faixa(v, ind) { var b = LIM[ind]; return v > b[2] ? 'Ótimo' : v > b[1] ? 'Bom' : v > b[0] ? 'Suficiente' : 'Regular'; }
function pillF(c) { return c && c !== '—' ? '<span class="ge-pill ge-pill-' + normalizeText(c).toLowerCase() + '">' + c + '</span>' : ''; }
function eqEscolhida(chaveSt) {
  var eq = EQUIPES.filter(function (e) { return e.key === st[chaveSt]; })[0];
  if (!eq) eq = st.equipes[0] || EQUIPES[0]; // pills próprias: não depende do filtro geral
  st[chaveSt] = eq.key;
  return eq;
}
function pillsEquipe(chaveSt, attr) {
  return '<div class="ge-chips">' + EQUIPES.map(function (e) {
    return '<button type="button" class="ge-chip" ' + attr + '="' + e.key + '" aria-pressed="' + (e.key === st[chaveSt]) + '">' + escapeHtml(e.label) + '</button>';
  }).join('') + '</div>';
}
// Mês da janela "de agora": o mês corrente se ele está no quadrimestre; senão o último mês do quadrimestre.
function mesReferencia() {
  var q = quadAtual(), meses = mesesDoQuad(q.ano, q.q), ag = new Date();
  return meses.filter(function (m) { return m.getFullYear() === ag.getFullYear() && m.getMonth() === ag.getMonth(); })[0] || meses[meses.length - 1];
}
function isoData(v) {
  var s = String(v == null ? '' : v).trim(), m = s.match(/^(\d{4})-(\d\d)-(\d\d)/);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
  var d = parseBRDate(s);
  return d ? dia(d) : null;
}
function nomeMes(d) { return d.toLocaleDateString('pt-BR', { month: 'long' }); }
function trilho(ind, v, base) {
  var b = LIM[ind], M = ind === 'M1' ? 4 : 7, p = function (x) { return Math.max(0, Math.min(x / M * 100, 100)); }, suf = ind === 'M2' ? '%' : '';
  return '<div class="ge-meter"><div class="ge-meter-lab"><span><b>' + ind + '</b> sem as ações ' + fmt(base, 2) + suf + ' → com as marcadas <b>' + fmt(v, 2) + suf + '</b> ' + pillF(faixa(v, ind)) + '</span>'
    + '<span>limites ' + b.map(function (x) { return fmt(x, ind === 'M2' ? 1 : 0) + suf; }).join(' · ') + '</span></div>'
    + '<div class="ge-track" style="--a:' + p(b[0]) + '%;--b:' + p(b[1]) + '%;--c:' + p(b[2]) + '%"><i class="ge-mk ge-mk-base" style="left:' + p(base) + '%"></i><i class="ge-mk" style="left:' + p(v) + '%"></i></div></div>';
}

// ---------------------------------------------------------------------
// 6) Pontos em jogo: ações concretas da janela atual, com o efeito na nota
// ---------------------------------------------------------------------
function calcPontos(eq) {
  var ref = mesReferencia(), jan = calcularJanelaPeriodo(ref);
  var pt = serieEquipe(eq, ref, 1)[0] || {};
  var base = { n1: pt.numeradorM1 || 0, d1: pt.denominadorM1 || 0, n2: pt.numeradorM2 || 0, d2: pt.denominadorM2 || 0 };
  var acoes = [];
  // Pessoas da janela (atendimentos individuais de profissional da eMulti)
  var pes = {};
  atendimentos([eq]).forEach(function (a) {
    if (a.d < jan.inicio || a.d > jan.fim || !nomeEhDaEmulti(a.prof)) return;
    var p = pes[a.nome] = pes[a.nome] || { n: 0, ult: null, prof: '' };
    p.n++;
    if (!p.ult || a.d >= p.ult) { p.ult = a.d; p.prof = a.prof; }
  });
  var fimPrimeiro = new Date(jan.inicio.getFullYear(), jan.inicio.getMonth() + 1, 0);
  var proxMes = new Date(ref.getFullYear(), ref.getMonth() + 1, 1);
  var lim60 = new Date(hoje().getTime() - 60 * DIA);
  var saem = {}, unica = {};
  Object.keys(pes).forEach(function (k) {
    var p = pes[k], prof = limparNomeResponsavel(p.prof) || 'Sem profissional';
    if (p.ult <= fimPrimeiro) saem[prof] = (saem[prof] || 0) + 1;
    else if (p.n === 1 && p.ult >= lim60) unica[prof] = (unica[prof] || 0) + 1;
  });
  var topo = function (o) { return Object.keys(o).sort(function (a, b) { return o[b] - o[a]; }).slice(0, 6); };
  topo(saem).forEach(function (prof) {
    acoes.push({ id: 'saem|' + prof, ind: 'M1', n: saem[prof], ef: 'retornos', prazo: 'até o fim de ' + nomeMes(ref),
      acao: 'Reatender ' + saem[prof] + ' pessoa' + (saem[prof] > 1 ? 's' : '') + ' de ' + prof + ' com último atendimento em ' + nomeMes(jan.inicio) + ' (saem da janela em ' + nomeMes(proxMes) + ')' });
  });
  topo(unica).forEach(function (prof) {
    acoes.push({ id: 'unica|' + prof, ind: 'M1', n: unica[prof], ef: 'retornos', prazo: 'próximas semanas',
      acao: 'Agendar 2º atendimento para ' + unica[prof] + ' pessoa' + (unica[prof] > 1 ? 's' : '') + ' de ' + prof + ' com consulta única nos últimos 60 dias' });
  });
  // Faltosos recentes (último desfecho = Faltou, nos últimos 60 dias), dos profissionais desta eMulti
  var fd = window.__emultiFaltasDados ? window.__emultiFaltasDados() : null, faltosos = {}, ultimo = {};
  (fd && fd.hist || []).forEach(function (h) {
    if (h.Desfecho !== 'Realizado' && h.Desfecho !== 'Faltou') return;
    var d = isoData(h['Data agendada']), k = normalizeText(h.Nome);
    if (!d || !k) return;
    if (!ultimo[k] || d > ultimo[k].d) ultimo[k] = { d: d, falta: h.Desfecho === 'Faltou', prof: String(h.Profissional || '').trim() };
  });
  Object.keys(ultimo).forEach(function (k) {
    var u = ultimo[k];
    if (u.falta && u.d >= lim60 && u.prof && nomeEhDaEmultiDasEquipes(u.prof, [eq])) faltosos[u.prof] = (faltosos[u.prof] || 0) + 1;
  });
  var totFalt = Object.keys(faltosos).reduce(function (s2, k) { return s2 + faltosos[k]; }, 0);
  if (totFalt) acoes.push({ id: 'faltas', ind: 'M1', n: totFalt, ef: 'retornos', prazo: 'esta semana',
    acao: 'Remarcar e confirmar por telefone/WhatsApp ' + totFalt + ' pessoa' + (totFalt > 1 ? 's' : '') + ' que faltaram ao último agendamento (' + topo(faltosos).slice(0, 3).map(function (p) { return nomeCurto(p) + ' ' + faltosos[p]; }).join(', ') + ')' });
  // M2: ações registradas como específicas hoje/ontem (ainda corrigíveis no PEC)
  var f = filtrarAtividadesColetivasPorEquipe(latestRawSheets['Participantes Ativ. Coletiva'], latestRawSheets['Resumo Atividade Coletiva'], [eq]);
  var rac = f && f.rac ? sheetToRows(f.rac) : [], corrig = 0;
  if (rac.length > 1) {
    var h0 = rac[0], iD = colIndex(h0, 'data'), ontem = new Date(hoje().getTime() - DIA);
    rac.slice(1).forEach(function (r) {
      var d = parseBRDate(r[iD]);
      if (!d || dia(d) < ontem) return;
      var c = classificarAcaoM2Atividade(h0, r);
      if (c.classe === 'especifica' && (c.motivo === 'umprofissional' || c.motivo === 'reuniaosemtema')) corrig++;
    });
  }
  if (corrig) acoes.push({ id: 'corrig', ind: 'M2', n: corrig, ef: 'compartilhadas', corrige: true, prazo: 'hoje (prazo de 24 h)',
    acao: 'Corrigir no PEC ' + corrig + ' atividade' + (corrig > 1 ? 's' : '') + ' registrada' + (corrig > 1 ? 's' : '') + ' hoje/ontem como específica (incluir o 2º profissional ou o tema Discussão de caso/PTS)' });
  // M2: hábitos de registro na janela, por profissional desta eMulti. Projeção = o que dá para
  // mudar até o fim do mês de referência (semanas restantes), na mesma proporção da janela.
  var fimMes = new Date(ref.getFullYear(), ref.getMonth() + 1, 0), agora = hoje();
  var semanas = (agora >= ref && agora <= fimMes) ? Math.max(1, Math.ceil((fimMes - agora + DIA) / (7 * DIA))) : 4;
  var semJan = Math.max(1, (jan.fim - jan.inicio) / (7 * DIA));
  var proj = function (n) { return Math.max(1, Math.round(n / semJan * semanas)); };
  var daEq = function (n) { return n && nomeEhDaEmultiDasEquipes(n, [eq]); };
  //  a) coletivas registradas com só 1 profissional, por responsável
  var umProf = {}, totColResp = {}, semTema = 0;
  if (rac.length > 1) {
    var hR = rac[0], iDR = colIndex(hR, 'data'), iRR = colIndex(hR, 'responsavel');
    rac.slice(1).forEach(function (r) {
      var d = parseBRDate(r[iDR]);
      if (!d || d < jan.inicio || d > jan.fim) return;
      var c = classificarAcaoM2Atividade(hR, r), resp = iRR >= 0 ? limparNomeResponsavel(r[iRR]) : '';
      if (c.motivo === 'reuniaosemtema') { semTema++; return; }
      if (!daEq(resp)) return;
      totColResp[resp] = (totColResp[resp] || 0) + 1;
      if (c.classe === 'especifica' && c.motivo === 'umprofissional') umProf[resp] = (umProf[resp] || 0) + 1;
    });
  }
  topo(umProf).forEach(function (prof) {
    var n = proj(umProf[prof]);
    acoes.push({ id: 'umprof|' + prof, ind: 'M2', n: n, ef: 'compartilhadas', corrige: true, prazo: 'até o fim de ' + nomeMes(ref),
      acao: 'Convidar um 2º profissional (eSF ou eMulti) e registrá-lo no PEC nas coletivas de ' + prof + ': ' + umProf[prof] + ' de ' + totColResp[prof] + ' coletivas na janela saíram como específicas por ter só 1 profissional' });
  });
  //  b) reuniões sem o tema Discussão de caso/PTS (Resumo Atividade Coletiva + Resumo Reuniões)
  var rr = filtrarLinhasPorEquipe(sheetToRows(latestRawSheets['Resumo Reuniões'] || []), [eq]) || [];
  if (rr.length > 1) {
    var hRr = rr[0], iDRr = colIndex(hRr, 'data'), iTRr = colIndex(hRr, 'temas_reuniao');
    rr.slice(1).forEach(function (r) {
      var d = parseBRDate(r[iDRr]);
      if (d && d >= jan.inicio && d <= jan.fim && (iTRr < 0 || !temaEhDiscussaoCasoPts(r[iTRr]))) semTema++;
    });
  }
  if (semTema) acoes.push({ id: 'semtema', ind: 'M2', n: proj(semTema), ef: 'compartilhadas', corrige: true, prazo: 'até o fim de ' + nomeMes(ref),
    acao: 'Nas reuniões com a eSF em que se discute caso, marcar o tema "Discussão de caso / Projeto terapêutico singular" no PEC: ' + semTema + ' reunião' + (semTema > 1 ? 'ões' : '') + ' na janela saíram sem esse tema e contaram como específicas' });
  //  c) atendimento compartilhado (consulta conjunta) para quem mais atende sozinho
  var atProf = {};
  atendimentos([eq]).forEach(function (a) {
    if (a.d < jan.inicio || a.d > jan.fim) return;
    var prof = limparNomeResponsavel(a.prof);
    if (daEq(prof)) atProf[prof] = (atProf[prof] || 0) + 1;
  });
  topo(atProf).slice(0, 3).forEach(function (prof) {
    acoes.push({ id: 'dupla|' + prof, ind: 'M2', n: semanas, ef: 'compartilhadas', corrige: true, prazo: 'até o fim de ' + nomeMes(ref),
      acao: 'Fazer 1 atendimento compartilhado por semana com ' + prof + ' (consulta conjunta com a eSF ou outro profissional da eMulti, os 2 registrados no PEC): ' + atProf[prof] + ' atendimentos individuais na janela' });
  });
  // Metas para a próxima faixa
  var v1 = base.d1 ? base.n1 / base.d1 : 0, v2 = base.d2 ? 100 * base.n2 / base.d2 : 0;
  var f2 = faixa(v2, 'M2'), U2 = { Regular: 1, Suficiente: 2.5, Bom: 5 }[f2];
  if (U2 && base.d2) {
    var x = Math.max(1, Math.floor((U2 * base.d2 - 100 * base.n2) / (100 - U2)) + 1);
    if (x <= base.d2 * 0.25) acoes.push({ id: 'meta2', ind: 'M2', n: x, ef: 'compartilhadas', prazo: 'até o fim de ' + nomeMes(ref),
      acao: 'Registrar ' + x + ' ações compartilhadas novas (atendimento em dupla, coletiva com 2 profissionais ou discussão de caso/PTS) para o M2 chegar a ' + { Regular: 'Suficiente', Suficiente: 'Bom', Bom: 'Ótimo' }[f2] });
  }
  var f1 = faixa(v1, 'M1'), U1 = { Regular: 1, Suficiente: 2, Bom: 3 }[f1];
  if (U1 && base.d1) {
    var r1 = Math.max(1, Math.floor(U1 * base.d1 - base.n1) + 1);
    if (r1 <= base.d1 * 0.3) acoes.push({ id: 'meta1', ind: 'M1', n: r1, ef: 'retornos', prazo: 'até o fim de ' + nomeMes(ref),
      acao: 'Meta: ' + r1 + ' retornos de quem já está na base para o M1 chegar a ' + { Regular: 'Suficiente', Suficiente: 'Bom', Bom: 'Ótimo' }[f1] });
  }
  // Ordem: quanto cada ação anda do caminho até a próxima faixa do seu indicador
  acoes.forEach(function (a) {
    if (a.ind === 'M1') { a.delta = base.d1 ? a.n / base.d1 : 0; a.falta = U1 ? U1 - v1 : null; }
    else { a.delta = base.d2 ? 100 * ((base.n2 + a.n) / (base.d2 + (a.corrige ? 0 : a.n)) - base.n2 / base.d2) : 0; a.falta = U2 ? U2 - v2 : null; }
    a.prio = a.falta ? a.delta / a.falta : a.delta;
  });
  // metas por último: são alvos, não ações concretas
  acoes.sort(function (a, b) { var ma = a.id.indexOf('meta') === 0, mb = b.id.indexOf('meta') === 0; return ma !== mb ? (ma ? 1 : -1) : b.prio - a.prio; });
  return { eq: eq, ref: ref, base: base, acoes: acoes, agendaCarregada: !!(fd && fd.hist && fd.hist.length) };
}
function projetar(P) {
  var n1 = P.base.n1, d1 = P.base.d1, n2 = P.base.n2, d2 = P.base.d2;
  P.acoes.forEach(function (a) {
    if (st.pontosDesm[a.id]) return;
    if (a.id === 'meta1' || a.id === 'meta2') return; // metas não somam com as ações concretas
    if (a.ind === 'M1') n1 += a.n; else { n2 += a.n; if (!a.corrige) d2 += a.n; }
  });
  var m1 = d1 ? n1 / d1 : 0, m2 = d2 ? 100 * n2 / d2 : 0;
  return { m1: m1, m2: m2, nota: PTS[faixa(m1, 'M1')] * 6 + PTS[faixa(m2, 'M2')] * 4 };
}
function htmlPontos() {
  var eq = eqEscolhida('pontosEq'), P = calcPontos(eq);
  var b1 = P.base.d1 ? P.base.n1 / P.base.d1 : 0, b2 = P.base.d2 ? 100 * P.base.n2 / P.base.d2 : 0;
  var notaBase = PTS[faixa(b1, 'M1')] * 6 + PTS[faixa(b2, 'M2')] * 4, pr = projetar(P);
  var marcadas = P.acoes.filter(function (a) { return !st.pontosDesm[a.id] && a.id.indexOf('meta') !== 0; }).length;
  var titulo = P.acoes.length ? (pr.nota > notaBase ? 'As ações marcadas levam a nota da janela de ' + fmt(notaBase, 2) + ' para ' + fmt(pr.nota, 2) : 'As ações marcadas mantêm a nota da janela em ' + fmt(notaBase, 2) + '; veja as metas para subir de faixa') : 'Nenhuma ação pendente encontrada para ' + eq.label;
  return '<h3 class="ge-achado">' + escapeHtml(titulo) + '</h3>' + pillsEquipe('pontosEq', 'data-ge-pontos-eq')
    + '<div class="ge-kpis"><div><span>Nota da janela, sem as ações</span><b>' + fmt(notaBase, 2) + '</b></div><div><span>Com as ações marcadas</span><b>' + fmt(pr.nota, 2) + '</b></div><div><span>Pontos em jogo</span><b>' + sinal(pr.nota - notaBase, 2) + '</b></div><div><span>Ações marcadas</span><b>' + marcadas + '</b></div></div>'
    + trilho('M1', pr.m1, b1) + trilho('M2', pr.m2, b2)
    + (P.acoes.length ? '<div class="ge-scroll"><table class="data-table ge-tab ge-tab-acoes"><thead><tr><th>No plano</th><th>Ação</th><th>Indicador</th><th>Prazo</th><th>Efeito</th><th>Variação</th></tr></thead><tbody>'
      + P.acoes.map(function (a) {
        var meta = a.id.indexOf('meta') === 0, on = !st.pontosDesm[a.id];
        return '<tr class="' + (meta ? 'ge-meta' : on ? '' : 'ge-off') + '"><td>' + (meta ? '<small>meta</small>' : '<input type="checkbox" data-ge-acao="' + escapeHtml(a.id) + '"' + (on ? ' checked' : '') + ' aria-label="Incluir no plano">') + '</td>'
          + '<td>' + escapeHtml(a.acao) + '</td><td><span class="ge-tag ge-tag-' + a.ind + '">' + a.ind + '</span></td><td>' + escapeHtml(a.prazo) + '</td>'
          + '<td style="white-space:nowrap">+' + fmtInt(a.n) + ' ' + (a.n === 1 ? a.ef.replace(/s$/, '') : a.ef) + '</td><td style="white-space:nowrap">' + sinal(a.delta, 2) + (a.ind === 'M2' ? ' p.p.' : '') + '</td></tr>';
      }).join('') + '</tbody></table></div>' : '')
    + (P.agendaCarregada ? '' : '<p class="ge-nota"><button type="button" class="ge-chip" data-ge-carregar-agenda>Carregar agendamentos</button> para incluir quem faltou ao último agendamento.</p>')
    + '<p class="ge-nota">Janela atual = 4 meses até ' + monthShortLabel(P.ref) + '. Nota da janela = pontos de M1 (×6) e M2 (×4) da janela atual, não a média do quadrimestre. Ordem: quanto cada ação anda do caminho até a próxima faixa do seu indicador. '
    + 'Cada retorno soma 1 atendimento sem aumentar as pessoas; corrigir uma atividade no PEC transforma 1 específica em compartilhada; uma compartilhada nova soma no numerador e no total. '
    + 'Ações de M2 por profissional: a quantidade é o que o hábito da janela gera nas semanas que faltam do mês (a coletiva ou o atendimento aconteceriam de qualquer jeito; muda só o registro como compartilhado). A extração não mostra atendimentos individuais compartilhados, por isso a consulta conjunta aparece para quem mais atende. As metas (sem caixa) mostram quanto falta para subir de faixa e não entram na soma.</p>';
}

// ---------------------------------------------------------------------
// 7) Rede de colaboração (atividades coletivas com 2+ profissionais)
// ---------------------------------------------------------------------
function calcRede(eqs) {
  var ini = inicioDoQuad().getTime(), fim = fimDoQuad().getTime();
  var f = filtrarAtividadesColetivasPorEquipe(latestRawSheets['Participantes Ativ. Coletiva'], latestRawSheets['Resumo Atividade Coletiva'], eqs);
  var rows = f && f.part ? sheetToRows(f.part) : [];
  var h = rows[0] || [], iD = colIndex(h, 'data'), iId = colIndex(h, 'id_atividade'), iR = 3, iT = colIndex(h, 'tipo_atividade'), iQ = colIndex(h, 'qtd_participantes_atividade');
  var iProfs = colsProfissionalNumeradas(h);
  var ativ = {};
  rows.slice(1).forEach(function (r) {
    var d = parseBRDate(r[iD]);
    if (!d || d.getTime() < ini || d.getTime() > fim) return;
    var id = iId >= 0 && String(r[iId] || '').trim() ? 'id:' + String(r[iId]).trim() : [dia(d).getTime(), limparNomeResponsavel(r[iR]), iT >= 0 ? r[iT] : '', iQ >= 0 ? r[iQ] : ''].join('|');
    var a = ativ[id] = ativ[id] || {};
    [limparNomeResponsavel(r[iR])].concat(iProfs.map(function (i) { return String(r[i] || '').trim(); })).forEach(function (n) {
      if (n) a[normalizarNomeProf(n)] = n;
    });
  });
  var nomes = {}, rosterEq = {};
  profissionaisRoster.forEach(function (p) { if (eqs.some(function (e) { return e.key === p.equipeKey; })) { var k = normalizarNomeProf(p.nome); rosterEq[k] = p.nome; nomes[k] = p.nome; } });
  var OUT = '__outros', pares = {}, total = {}, nAtiv = 0;
  Object.keys(ativ).forEach(function (id) {
    var ks = Object.keys(ativ[id]);
    if (ks.length < 2) return;
    var ids = {};
    ks.forEach(function (k) { ids[rosterEq[k] ? k : (nomeEhDaEmulti(ativ[id][k]) ? (nomes[k] = ativ[id][k], k) : OUT)] = true; });
    var lista = Object.keys(ids);
    if (lista.length < 2) return;
    nAtiv++;
    lista.forEach(function (a) { total[a] = (total[a] || 0) + 1; lista.forEach(function (b) { if (a < b) { var c = a + '§' + b; pares[c] = (pares[c] || 0) + 1; } }); });
  });
  nomes[OUT] = 'Outros profissionais da APS';
  var profs = Object.keys(rosterEq).sort(function (a, b) { return (total[b] || 0) - (total[a] || 0) || rosterEq[a].localeCompare(rosterEq[b], 'pt-BR'); });
  Object.keys(total).forEach(function (k) { if (k !== OUT && profs.indexOf(k) < 0) profs.push(k); });
  if (total[OUT]) profs.push(OUT);
  return { profs: profs, nomes: nomes, pares: pares, total: total, nAtiv: nAtiv, isolados: Object.keys(rosterEq).filter(function (k) { return !total[k]; }) };
}
function htmlRede() {
  var R = calcRede(st.equipes);
  var par = function (a, b) { return R.pares[a < b ? a + '§' + b : b + '§' + a] || 0; };
  var duplas = Object.keys(R.pares).map(function (c) { var x = c.split('§'); return { a: x[0], b: x[1], n: R.pares[c] }; }).sort(function (a, b) { return b.n - a.n; });
  var mx = Math.max.apply(null, duplas.map(function (d) { return d.n; }).concat([1]));
  var titulo = !R.nAtiv ? 'Nenhuma atividade coletiva compartilhada no quadrimestre' : (duplas.length ? nomeCurto(R.nomes[duplas[0].a]) + ' + ' + nomeCurto(R.nomes[duplas[0].b]) + ' é a dupla que mais compartilha (' + duplas[0].n + ')' : '') + (R.isolados.length ? '; ' + R.isolados.length + (R.isolados.length > 1 ? ' profissionais' : ' profissional') + ' sem nenhuma' : '');
  var cab = R.profs.map(function (k) { return '<th title="' + escapeHtml(R.nomes[k]) + '">' + escapeHtml(k === '__outros' ? 'Outros APS' : nomeCurto(R.nomes[k])) + '</th>'; }).join('');
  return '<h3 class="ge-achado">' + escapeHtml(titulo) + '</h3>'
    + (R.profs.length ? '<div class="ge-scroll"><table class="data-table ge-tab ge-rede"><thead><tr><th>Profissional</th>' + cab + '<th>Atividades</th></tr></thead><tbody>'
      + R.profs.map(function (a) {
        var iso = !R.total[a];
        return '<tr' + (iso ? ' class="ge-isolado"' : '') + '><td>' + escapeHtml(R.nomes[a]) + '</td>' + R.profs.map(function (b) {
          if (a === b) return '<td class="ge-vazio">·</td>';
          var n = par(a, b);
          return '<td' + (n ? ' style="background:color-mix(in srgb,#C68A3D ' + Math.round(15 + n / mx * 70) + '%,var(--surface))"' : '') + '>' + (n || '') + '</td>';
        }).join('') + '<td><b>' + (R.total[a] || 0) + '</b></td></tr>';
      }).join('') + '</tbody></table></div>' : '')
    + (duplas.length ? '<div class="ge-barras" style="margin-top:14px">' + duplas.slice(0, 6).map(function (d) {
      return '<div class="ge-bl"><span class="ge-bl-r">' + escapeHtml((d.a === '__outros' ? 'Outros APS' : nomeCurto(R.nomes[d.a])) + ' + ' + (d.b === '__outros' ? 'Outros APS' : nomeCurto(R.nomes[d.b]))) + '</span><span class="ge-bar"><i style="width:' + (d.n / mx * 100).toFixed(1) + '%;background:#C68A3D"></i></span><span class="ge-bl-v"><b>' + d.n + '</b> atividades</span></div>';
    }).join('') + '</div>' : '')
    + (R.isolados.length ? '<p class="ge-nota"><b>Sem nenhuma atividade compartilhada no quadrimestre:</b> ' + R.isolados.map(function (k) { return escapeHtml(R.nomes[k]); }).join(', ') + '. Boas portas de entrada: discussão de caso/PTS e grupos conduzidos em dupla.</p>' : '')
    + '<p class="ge-nota">Conta as atividades coletivas do quadrimestre com 2 ou mais profissionais (responsável + profissionais 1 a 5 da lista de participantes); cada atividade conta uma vez para cada dupla. Profissionais de fora da eMulti (eSF, eSB e outros da APS) aparecem juntos em "Outros APS". Atendimentos individuais compartilhados não entram: a extração traz só 1 profissional por atendimento.</p>';
}

// ---------------------------------------------------------------------
// 8) Faltas na nota
// ---------------------------------------------------------------------
function calcFaltas(eqs) {
  var fd = window.__emultiFaltasDados ? window.__emultiFaltasDados() : null;
  if (!fd) return { indisponivel: true };
  if (!(fd.hist && fd.hist.length)) return { carregando: true };
  var ini = inicioDoQuad(), fim = fimDoQuad(), ref = mesReferencia(), jan = calcularJanelaPeriodo(ref);
  var porProf = {}, faltJan = 0, tot = { real: 0, falt: 0 };
  fd.hist.forEach(function (h) {
    if (h.Desfecho !== 'Realizado' && h.Desfecho !== 'Faltou') return;
    var d = isoData(h['Data agendada']), prof = String(h.Profissional || '').trim();
    if (!d || !prof || !nomeEhDaEmultiDasEquipes(prof, eqs)) return;
    var falta = h.Desfecho === 'Faltou';
    if (falta && d >= jan.inicio && d <= jan.fim) faltJan++;
    if (d < ini || d > fim) return;
    var p = porProf[prof] = porProf[prof] || { prof: prof, real: 0, falt: 0 };
    if (falta) { p.falt++; tot.falt++; } else { p.real++; tot.real++; }
  });
  var n1 = 0, d1 = 0;
  eqs.forEach(function (eq) { var pt = serieEquipe(eq, ref, 1)[0] || {}; n1 += pt.numeradorM1 || 0; d1 += pt.denominadorM1 || 0; });
  var lista = Object.keys(porProf).map(function (k) { return porProf[k]; }).sort(function (a, b) { return b.falt - a.falt; });
  return { lista: lista, tot: tot, faltJan: faltJan, n1: n1, d1: d1, ref: ref };
}
function htmlFaltas() {
  var F = calcFaltas(st.equipes);
  if (F.indisponivel) return '<h3 class="ge-achado">Os agendamentos não estão disponíveis nesta sessão</h3>';
  if (F.carregando) {
    if (window.__emultiAgendaCarregar) window.__emultiAgendaCarregar();
    return '<h3 class="ge-achado">Carregando o histórico de agendamentos…</h3><p class="ge-nota">Os dados vêm da aba Agendamentos (Realizado/Faltou). Se demorar, abra a aba Agendamentos uma vez.</p>';
  }
  var m1 = F.d1 ? F.n1 / F.d1 : 0, m1s = F.d1 ? (F.n1 + F.faltJan) / F.d1 : 0, custo = m1s - m1;
  var taxa = F.tot.real + F.tot.falt ? F.tot.falt / (F.tot.real + F.tot.falt) * 100 : 0;
  var fx = faixa(m1, 'M1'), lim = { Regular: null, Suficiente: 1, Bom: 2, 'Ótimo': 3 }[fx], margem = lim != null ? m1 - lim : null;
  var titulo = F.faltJan ? 'As faltas da janela atual custaram ' + fmt(custo, 2) + ' no M1' + (margem != null && margem > 0 ? ' (' + fmt(Math.min(100, custo / (margem + custo) * 100), 0) + '% da folga até a faixa de baixo)' : '') : 'Nenhuma falta registrada na janela atual';
  var mx = Math.max.apply(null, F.lista.map(function (p) { return p.falt; }).concat([1]));
  return '<h3 class="ge-achado">' + escapeHtml(titulo) + '</h3>'
    + '<div class="ge-kpis"><div><span>Faltas no quadrimestre</span><b>' + fmtInt(F.tot.falt) + '</b></div><div><span>Absenteísmo</span><b>' + fmt(taxa, 1) + '%</b></div><div><span>M1 da janela</span><b>' + fmt(m1, 2) + '</b></div><div><span>M1 sem as faltas</span><b>' + fmt(m1s, 2) + '</b></div></div>'
    + '<div class="ge-barras">' + F.lista.map(function (p) {
      var t = p.real + p.falt ? p.falt / (p.real + p.falt) * 100 : 0;
      return '<div class="ge-bl"><span class="ge-bl-r">' + escapeHtml(p.prof) + '<small>' + fmtInt(p.real + p.falt) + ' agendamentos com desfecho · ' + fmt(t, 0) + '% de faltas</small></span>'
        + '<span class="ge-bar"><i style="width:' + (p.falt / mx * 100).toFixed(1) + '%;background:#B5474B"></i></span>'
        + '<span class="ge-bl-v"><b>' + fmtInt(p.falt) + '</b> faltas<small>' + (F.d1 ? '−' + fmt(p.falt / F.d1, 3) + ' no M1' : '') + '</small></span></div>';
    }).join('') + '</div>'
    + '<p class="ge-nota">Cada falta a um retorno é um atendimento que não entrou no numerador do M1. "M1 sem as faltas" soma as faltas da janela atual (4 meses até ' + monthShortLabel(F.ref) + ') ao numerador, mantidas as pessoas. As barras por profissional são do quadrimestre escolhido. Fonte: histórico da aba Agendamentos (desfechos Realizado/Faltou).</p>';
}

// ---------------------------------------------------------------------
// 9) Quadrante de produtividade (agenda usada × média por pessoa)
// ---------------------------------------------------------------------
var quadDados = null;
function carregarQuadrante() {
  var box = el('geQuadBox');
  if (!box) return;
  var token = ++st.quadToken, q = quadAtual(), eqs = st.equipes.slice();
  var ini = inicioDoQuad(), fim = fimDoQuad();
  var isoD = function (d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); };
  if (!window.__emultiPotencialAg) { box.innerHTML = '<p class="ge-vazio">O potencial de agenda não está disponível nesta sessão.</p>'; return; }
  window.__emultiPotencialAg().then(function (pot) {
    if (token !== st.quadToken || !el('geQuadBox')) return;
    var realizados = {};
    atendimentos(eqs).forEach(function (a) { if (a.d >= ini && a.d <= fim) { var k = normalizarNomeProf(a.prof); realizados[k] = (realizados[k] || 0) + a.qtd; } });
    var jobs = [];
    eqs.forEach(function (eq) { listarProfissionais([eq]).forEach(function (n) { if (nomeEhDaEmultiDasEquipes(n, [eq])) jobs.push({ eq: eq, nome: n }); }); });
    var pontos = [], semAgenda = [], vistos = {}, i = 0;
    (function passo() {
      if (token !== st.quadToken || !el('geQuadBox')) return;
      for (var fimL = Math.min(i + 3, jobs.length); i < fimL; i++) {
        var j = jobs[i], k = normalizarNomeProf(j.nome);
        if (vistos[k]) continue;
        vistos[k] = true;
        var l = linhaProf(j.eq, q, j.nome), cap = 0;
        try { cap = pot.potencial(j.nome, isoD(ini), isoD(fim)) || 0; } catch (e) { cap = 0; }
        var feitos = realizados[k] || 0, m1 = l && l.r ? l.r.m1 : null;
        if (!cap) { semAgenda.push(j.nome); continue; }
        if (m1 == null) continue;
        pontos.push({ nome: j.nome, x: Math.min(feitos / cap * 100, 150), xr: feitos / cap * 100, y: m1, feitos: feitos, cap: cap });
      }
      if (i < jobs.length) { el('geQuadBox').innerHTML = '<p class="ge-vazio">Calculando… ' + i + ' de ' + jobs.length + '</p>'; setTimeout(passo, 0); return; }
      quadDados = { pontos: pontos, semAgenda: semAgenda };
      el('geQuadBox').innerHTML = htmlQuadranteCorpo(quadDados);
      desenharQuadrante(quadDados);
    })();
  }).catch(function (e) { if (el('geQuadBox')) el('geQuadBox').innerHTML = '<p class="ge-vazio">Não foi possível ler as agendas: ' + escapeHtml(e && e.message || e) + '</p>'; });
}
var ZONAS = [
  { nome: 'Agenda com folga e bom retorno', dica: 'abrir agenda para pessoas novas', cor: '#6B8F71' },
  { nome: 'Agenda cheia e bom retorno', dica: 'manter; risco de sobrecarga', cor: '#2F6F5E' },
  { nome: 'Agenda com folga e pouco retorno', dica: 'agendar retornos na própria agenda', cor: '#B5474B' },
  { nome: 'Agenda cheia de gente nova', dica: 'reservar vagas de retorno', cor: '#C68A3D' }
];
function zonaDe(p) { return (p.y >= 2 ? 0 : 2) + (p.xr >= 70 ? 1 : 0); }
function htmlQuadranteCorpo(D) {
  if (!D.pontos.length) return '<p class="ge-vazio">Nenhum profissional com agenda configurada e M1 calculado no quadrimestre.</p>' + (D.semAgenda.length ? '<p class="ge-nota">Sem agenda configurada: ' + D.semAgenda.map(escapeHtml).join(', ') + '.</p>' : '');
  var cont = [0, 0, 0, 0]; D.pontos.forEach(function (p) { cont[zonaDe(p)]++; });
  var porZona = ZONAS.map(function (z, i) { return '<div class="ge-zona" style="border-color:' + z.cor + '"><b>' + z.nome + '</b><span>' + cont[i] + (cont[i] === 1 ? ' profissional' : ' profissionais') + ' · ' + z.dica + '</span><small>' + D.pontos.filter(function (p) { return zonaDe(p) === i; }).map(function (p) { return escapeHtml(nomeCurto(p.nome)); }).join(', ') + '</small></div>'; }).join('');
  return '<div class="ge-fig" style="height:400px"><canvas id="geQuadChart"></canvas></div><div class="ge-zonas">' + porZona + '</div>'
    + (D.semAgenda.length ? '<p class="ge-nota">Sem agenda configurada (fora do gráfico): ' + D.semAgenda.map(escapeHtml).join(', ') + '.</p>' : '');
}
function htmlQuadrante() {
  var titulo = 'Agenda usada × retorno de cada profissional no quadrimestre';
  return '<h3 class="ge-achado">' + titulo + '</h3><div id="geQuadBox"><p class="ge-vazio">Lendo as agendas…</p></div>'
    + '<p class="ge-nota">Eixo horizontal: atendimentos individuais realizados ÷ vagas da agenda no quadrimestre até hoje (mesmo cálculo do "Potencial de atendimento", que desconta feriados, folgas e imprevistos). Eixo vertical: M1 do profissional (mesma metodologia da "Nota obtida por profissional"). Linhas: 70% da agenda e M1 = 2 (limite da faixa Bom).</p>';
}
function desenharQuadrante(D) {
  var cv = el('geQuadChart');
  if (!cv || typeof Chart === 'undefined') return;
  var maxX = Math.max(110, Math.ceil(Math.max.apply(null, D.pontos.map(function (p) { return p.x; })) / 10) * 10 + 10);
  var maxY = Math.max(4, Math.ceil(Math.max.apply(null, D.pontos.map(function (p) { return p.y; })) + 0.5));
  st.charts.push(new Chart(cv.getContext('2d'), {
    type: 'scatter',
    data: { datasets: [{ data: D.pontos.map(function (p) { return { x: p.x, y: p.y }; }), pointRadius: 7, pointHoverRadius: 9, backgroundColor: D.pontos.map(function (p) { return ZONAS[zonaDe(p)].cor; }), borderColor: '#fff', borderWidth: 2 }] },
    options: {
      responsive: true, maintainAspectRatio: false, animation: false,
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: function (it) { var p = D.pontos[it.dataIndex]; return p.nome + ': ' + fmt(p.xr, 0) + '% da agenda (' + fmtInt(p.feitos) + ' de ' + fmtInt(p.cap) + ' vagas) · M1 ' + fmt(p.y, 2); } } } },
      scales: {
        x: { min: 0, max: maxX, title: { display: true, text: '% da agenda usada' }, ticks: { callback: function (v) { return v + '%'; } } },
        y: { min: 0, max: maxY, title: { display: true, text: 'M1 do profissional' } }
      }
    },
    plugins: [{ id: 'geQuadrantes', beforeDatasetsDraw: function (ch) {
      var c = ch.ctx, xs = ch.scales.x, ys = ch.scales.y, a = ch.chartArea, x70 = xs.getPixelForValue(70), y2 = ys.getPixelForValue(2);
      c.save();
      [[a.left, a.top, x70, y2, 0], [x70, a.top, a.right, y2, 1], [a.left, y2, x70, a.bottom, 2], [x70, y2, a.right, a.bottom, 3]].forEach(function (z) {
        c.fillStyle = ZONAS[z[4]].cor; c.globalAlpha = 0.08; c.fillRect(z[0], z[1], z[2] - z[0], z[3] - z[1]);
      });
      c.globalAlpha = 0.7; c.strokeStyle = '#6E7872'; c.setLineDash([5, 4]);
      c.beginPath(); c.moveTo(x70, a.top); c.lineTo(x70, a.bottom); c.moveTo(a.left, y2); c.lineTo(a.right, y2); c.stroke();
      c.restore();
    }, afterDatasetsDraw: function (ch) {
      var c = ch.ctx, meta = ch.getDatasetMeta(0), a = ch.chartArea;
      c.save(); c.font = '600 12px Inter, sans-serif'; c.fillStyle = getComputedStyle(cv).color || '#13241F';
      // Rótulos sem sobreposição: tenta ao lado, acima e abaixo do ponto.
      var usados = [];
      var bate = function (r) { return usados.some(function (u) { return r.x < u.x + u.w && r.x + r.w > u.x && r.y < u.y + u.h && r.y + r.h > u.y; }); };
      meta.data.forEach(function (pt, i) {
        var t = nomeCurto(D.pontos[i].nome), w = c.measureText(t).width, dir = pt.x + 12 + w > a.right;
        var xL = dir ? pt.x - 12 - w : pt.x + 12, ops = [0, -15, 15, -30, 30], dy = 0;
        for (var k = 0; k < ops.length; k++) { if (!bate({ x: xL, y: pt.y - 9 + ops[k], w: w, h: 14 })) { dy = ops[k]; break; } dy = ops[k]; }
        usados.push({ x: xL, y: pt.y - 9 + dy, w: w, h: 14 });
        c.textAlign = 'left'; c.fillText(t, xL, pt.y + 4 + dy);
      });
      c.restore();
    } }]
  }));
}

// ---------------------------------------------------------------------
// 10) Qualidade do registro
// ---------------------------------------------------------------------
function calcQualidade(eq) {
  var fimM = ultimoMesQuad(), serie = serieEquipe(eq, fimM, 6);
  var meses = serie.map(function (p) { return p.mes; });
  var idx = {}; meses.forEach(function (m, i) { idx[m.getFullYear() + '-' + m.getMonth()] = i; });
  var div1 = serie.map(function (p) { return p.m1Oficial && p.m1 && p.m1Calculado != null ? (p.m1Calculado - p.m1) / p.m1 * 100 : null; });
  var div2 = serie.map(function (p) { return p.m2Oficial && p.m2 && p.m2Calculado != null ? (p.m2Calculado - p.m2) / p.m2 * 100 : null; });
  var f = filtrarAtividadesColetivasPorEquipe(latestRawSheets['Participantes Ativ. Coletiva'], latestRawSheets['Resumo Atividade Coletiva'], [eq]);
  var rac = f && f.rac ? sheetToRows(f.rac) : [], part = f && f.part ? sheetToRows(f.part) : [];
  var umProf = meses.map(function () { return { n: 0, t: 0 }; }), semTema = meses.map(function () { return { n: 0, t: 0 }; }), semLista = meses.map(function () { return { n: 0, t: 0 }; });
  var porResp = {}, qIni = inicioDoQuad(), qFim = fimDoQuad();
  if (rac.length > 1) {
    var h = rac[0], iD = colIndex(h, 'data'), iR = colIndex(h, 'responsavel');
    rac.slice(1).forEach(function (r) {
      var d = parseBRDate(r[iD]); if (!d) return;
      var i = idx[d.getFullYear() + '-' + d.getMonth()]; if (i === undefined) return;
      var c = classificarAcaoM2Atividade(h, r);
      umProf[i].t++; semTema[i].t++;
      if (c.classe === 'especifica' && c.motivo === 'umprofissional') umProf[i].n++;
      if (c.classe === 'especifica' && c.motivo === 'reuniaosemtema') semTema[i].n++;
      if (d >= qIni && d <= qFim && c.classe === 'especifica' && (c.motivo === 'umprofissional' || c.motivo === 'reuniaosemtema')) {
        var resp = limparNomeResponsavel(iR >= 0 ? r[iR] : '') || 'Sem responsável';
        var o = porResp[resp] = porResp[resp] || { umProf: 0, semTema: 0, semLista: 0 };
        if (c.motivo === 'umprofissional') o.umProf++; else o.semTema++;
      }
    });
  }
  if (part.length > 1) {
    var hp = part[0], jD = colIndex(hp, 'data'), jId = colIndex(hp, 'id_atividade'), jN = colIndex(hp, 'participante'), jT = colIndex(hp, 'tipo_atividade'), jQ = colIndex(hp, 'qtd_participantes_atividade'), vistas = {};
    part.slice(1).forEach(function (r) {
      var d = parseBRDate(r[jD]); if (!d) return;
      var i = idx[d.getFullYear() + '-' + d.getMonth()]; if (i === undefined) return;
      var id = jId >= 0 && String(r[jId] || '').trim() ? String(r[jId]).trim() : [dia(d).getTime(), limparNomeResponsavel(r[3]), jT >= 0 ? r[jT] : '', jQ >= 0 ? r[jQ] : ''].join('|');
      var semL = jN >= 0 && String(r[jN] || '').trim().indexOf('(sem lista nominal') === 0;
      if (!vistas[id]) { vistas[id] = true; semLista[i].t++; if (semL) {
        semLista[i].n++;
        if (d >= qIni && d <= qFim) { var resp = limparNomeResponsavel(r[3]) || 'Sem responsável'; var o = porResp[resp] = porResp[resp] || { umProf: 0, semTema: 0, semLista: 0 }; o.semLista++; }
      } }
    });
  }
  var pct = function (a) { return a.map(function (x) { return x.t ? x.n / x.t * 100 : null; }); };
  var resp = Object.keys(porResp).map(function (k) { var o = porResp[k]; return { resp: k, umProf: o.umProf, semTema: o.semTema, semLista: o.semLista, tot: o.umProf + o.semTema + o.semLista }; }).sort(function (a, b) { return b.tot - a.tot; }).slice(0, 8);
  return { meses: meses, linhas: [
    { rot: 'Diferença do M1 calculado pelo painel em relação ao oficial', v: div1, unid: '%', sinal: true },
    { rot: 'Diferença do M2 calculado pelo painel em relação ao oficial', v: div2, unid: '%', sinal: true },
    { rot: 'Atividades coletivas registradas com só 1 profissional', v: pct(umProf), unid: '%' },
    { rot: 'Reuniões sem o tema Discussão de caso/PTS', v: pct(semTema), unid: '%' },
    { rot: 'Atividades coletivas sem lista nominal de participantes', v: pct(semLista), unid: '%' }
  ], resp: resp };
}
function spark(vals) {
  var pts = vals.map(function (v, i) { return v == null ? null : { i: i, v: v }; }).filter(Boolean);
  if (pts.length < 2) return '';
  var W = 110, H = 30, lo = Math.min.apply(null, pts.map(function (p) { return p.v; }).concat([0])), hi = Math.max.apply(null, pts.map(function (p) { return p.v; }).concat([0.0001]));
  var x = function (i) { return 4 + i * (W - 8) / (vals.length - 1); }, y = function (v) { return H - 4 - (H - 8) * (v - lo) / ((hi - lo) || 1); };
  var u = pts[pts.length - 1];
  return '<svg width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" aria-hidden="true"><polyline fill="none" stroke="#1C6D53" stroke-width="2" points="' + pts.map(function (p) { return x(p.i) + ',' + y(p.v); }).join(' ') + '"/><circle cx="' + x(u.i) + '" cy="' + y(u.v) + '" r="3" fill="#1C6D53"/></svg>';
}
function htmlQualidade() {
  var eq = eqEscolhida('qualEq'), Q = calcQualidade(eq);
  var l1 = Q.linhas[2].v, ult = null, pri = null;
  l1.forEach(function (v) { if (v != null) { if (pri == null) pri = v; ult = v; } });
  var titulo = ult != null && pri != null ? 'Atividades com só 1 profissional registrado: ' + fmt(pri, 0) + '% → ' + fmt(ult, 0) + '% nos últimos 6 meses' : 'Qualidade do registro de ' + eq.label;
  var cel = function (v, l) { return v == null ? '<td class="ge-vazio">—</td>' : '<td>' + (l.sinal && v > 0 ? '+' : '') + fmt(v, 1) + l.unid + '</td>'; };
  return '<h3 class="ge-achado">' + escapeHtml(titulo) + '</h3>' + pillsEquipe('qualEq', 'data-ge-qual-eq')
    + '<div class="ge-scroll"><table class="data-table ge-tab"><thead><tr><th>Indicador de qualidade</th>' + Q.meses.map(function (m) { return '<th>' + monthShortLabel(m) + '</th>'; }).join('') + '<th>Tendência</th></tr></thead><tbody>'
    + Q.linhas.map(function (l) { return '<tr><td>' + l.rot + '</td>' + l.v.map(function (v) { return cel(v, l); }).join('') + '<td>' + spark(l.v) + '</td></tr>'; }).join('')
    + '</tbody></table></div>'
    + (Q.resp.length ? '<h3 class="ge-achado ge-achado-2">Onde mais se perde no quadrimestre</h3><div class="ge-scroll"><table class="data-table ge-tab"><thead><tr><th>Responsável</th><th>Só 1 profissional</th><th>Reunião sem tema PTS</th><th>Sem lista nominal</th><th>Total</th></tr></thead><tbody>'
      + Q.resp.map(function (r) { return '<tr><td>' + escapeHtml(r.resp) + '</td><td>' + r.umProf + '</td><td>' + r.semTema + '</td><td>' + r.semLista + '</td><td><b>' + r.tot + '</b></td></tr>'; }).join('') + '</tbody></table></div>' : '')
    + '<p class="ge-nota">Diferença calculado × oficial: só nos meses com resultado oficial carregado; quanto mais perto de zero, mais o painel reproduz o Ministério. "Só 1 profissional" e "reunião sem tema PTS" contam como ações específicas no M2 e são as mais fáceis de evitar no registro. Sem lista nominal, os participantes não entram no M1. '
    + 'A extração atual não traz CPF/CNS dos cidadãos, então o percentual de registros sem identificação não pode ser medido aqui.</p>';
}

// ---------------------------------------------------------------------
// Montagem da aba
// ---------------------------------------------------------------------
var HTML = { pontos: htmlPontos, coorte: htmlCoorte, cascata: htmlCascata, controle: htmlControle, conversao: htmlConversao, comparacao: htmlComparacao, rede: htmlRede, faltas: htmlFaltas, quadrante: htmlQuadrante, qualidade: htmlQualidade };
var DESENHO = { cascata: desenharCascata, controle: desenharControle, comparacao: carregarProfissionais, quadrante: carregarQuadrante };

function montar() {
  var raiz = el('geRaiz');
  if (!raiz || st.montado) return;
  raiz.innerHTML = '<div class="card ge-card">'
    + '<h3 class="ge-titulo">Gestão Estratégica</h3>'
    + '<p class="ge-sub">Análises para decidir onde agir: por que os indicadores mudam, se a mudança é real e onde está o espaço para melhorar. Visível só para a Coordenação.</p>'
    + '<div class="ge-filtros"><div class="list-month-filter"><label class="list-month-filter-label">Quadrimestre</label><div class="ms-wrap" id="geQuadMs"></div></div>'
    + '<div class="list-month-filter"><label class="list-month-filter-label">Equipe</label><div class="ms-wrap" id="geEqMs"></div></div></div>'
    + '<nav class="ge-nav" aria-label="Módulos">' + MODULOS.map(function (m) { return '<button type="button" class="ge-nav-b" data-ge-mod="' + m.id + '" aria-pressed="' + (m.id === st.modulo) + '">' + m.nome + '</button>'; }).join('')
    + '</nav></div>'
    + '<div class="card ge-card" id="geCorpo"></div>';
  var hojeD = new Date(), qAt = Math.floor(hojeD.getMonth() / 4);
  st.quad = hojeD.getFullYear() + '-' + qAt;
  st.equipes = EQUIPES.slice();
  var qms = createMultiSelect(el('geQuadMs'), { placeholder: 'Selecione', multi: false, search: false,
    onChange: function (k) { st.quad = k[0] || st.quad; st.cascataIni = st.cascataFim = null; st.pontosDesm = {}; renderizar(); } });
  qms.setOptions(opcoesQuad()); qms.setSelected([st.quad]);
  var ems = createMultiSelect(el('geEqMs'), { placeholder: 'Todas', multi: true, search: false,
    onChange: function (k) { st.equipes = k.length ? EQUIPES.filter(function (e) { return k.indexOf(e.key) >= 0; }) : EQUIPES.slice(); st.coorteProf = ''; renderizar(); } });
  ems.setOptions(EQUIPES.map(function (e) { return { value: e.key, label: e.label }; })); ems.setSelected([]);
  st.montado = true;
}
function renderizar() {
  st.charts.forEach(function (c) { try { c.destroy(); } catch (e) { /* ignore */ } });
  st.charts = [];
  var corpo = el('geCorpo');
  if (!corpo) return;
  document.querySelectorAll('[data-ge-mod]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-ge-mod') === st.modulo)); });
  if (!latestRawSheets || !latestRawSheets['Atendimentos']) { corpo.innerHTML = '<p class="ge-vazio">Carregando os dados do painel…</p>'; return; }
  try {
    corpo.innerHTML = HTML[st.modulo]();
    if (DESENHO[st.modulo]) DESENHO[st.modulo]();
  } catch (e) {
    console.error('[gestão estratégica]', e);
    corpo.innerHTML = '<p class="ge-vazio">Não foi possível calcular este módulo agora. Detalhe: ' + escapeHtml(e && e.message || e) + '</p>';
  }
}
function ativar() {
  if (!aplicarAcesso()) return;
  montar();
  renderizar();
}

function iniciar() {
  aplicarAcesso();
  window.addEventListener('painel-emulti:login', aplicarAcesso);
  document.querySelectorAll('.tab[data-tab="gestao"]').forEach(function (b) { b.addEventListener('click', function () { setTimeout(ativar, 0); }); });
  document.addEventListener('click', function (ev) {
    var t = ev.target && ev.target.closest ? ev.target : null;
    if (!t || !t.closest('#tabGestao')) return;
    var b;
    if ((b = t.closest('[data-ge-mod]'))) { st.modulo = b.getAttribute('data-ge-mod'); renderizar(); return; }
    if ((b = t.closest('[data-ge-coorte]'))) { st.coorteProf = b.getAttribute('data-ge-coorte'); renderizar(); return; }
    if ((b = t.closest('[data-ge-casc-eq]'))) { st.cascataEq = b.getAttribute('data-ge-casc-eq'); renderizar(); return; }
    if ((b = t.closest('[data-ge-casc-ind]'))) { st.cascataInd = b.getAttribute('data-ge-casc-ind'); renderizar(); return; }
    if ((b = t.closest('[data-ge-cep-dia]'))) { st.cepDiaInd = b.getAttribute('data-ge-cep-dia'); renderizar(); return; }
    if ((b = t.closest('[data-ge-cep]'))) { st.controleMetrica = b.getAttribute('data-ge-cep'); renderizar(); return; }
    if ((b = t.closest('[data-ge-comp]'))) { st.comparacaoModo = b.getAttribute('data-ge-comp'); renderizar(); return; }
    if ((b = t.closest('[data-ge-pontos-eq]'))) { st.pontosEq = b.getAttribute('data-ge-pontos-eq'); st.pontosDesm = {}; renderizar(); return; }
    if ((b = t.closest('[data-ge-qual-eq]'))) { st.qualEq = b.getAttribute('data-ge-qual-eq'); renderizar(); return; }
    if ((b = t.closest('[data-ge-carregar-agenda]'))) { if (window.__emultiAgendaCarregar) window.__emultiAgendaCarregar(); b.disabled = true; b.textContent = 'Carregando…'; return; }
  });
  document.addEventListener('change', function (ev) {
    var id = ev.target && ev.target.id;
    if (id === 'geCascIni') { st.cascataIni = +ev.target.value; renderizar(); }
    if (id === 'geCascFim') { st.cascataFim = +ev.target.value; renderizar(); }
    if (id === 'geCepProf') { st.cepProf = ev.target.value; renderizar(); var sp = el('geCepProf'); if (sp) sp.focus(); }
    var ac = ev.target && ev.target.getAttribute && ev.target.getAttribute('data-ge-acao');
    if (ac) { if (ev.target.checked) delete st.pontosDesm[ac]; else st.pontosDesm[ac] = true; renderizar(); var cb = document.querySelector('[data-ge-acao="' + ac.replace(/"/g, '\\"') + '"]'); if (cb) cb.focus(); }
  });
  window.addEventListener('resize', function () { st.charts.forEach(function (c) { try { c.resize(); } catch (e) { /* ignore */ } }); });
  // Quando os agendamentos terminam de carregar, atualiza os módulos que dependem deles.
  window.addEventListener('emulti:agenda-dados', function () {
    var painel = el('tabGestao');
    if (st.montado && painel && painel.classList.contains('active') && (st.modulo === 'faltas' || st.modulo === 'pontos')) renderizar();
  });
}
iniciar();

// Para testes
export { calcCoorte, decompor, calcControle, calcDiario, calcConversao, calcComparacao, calcPontos, calcRede, calcFaltas, calcQualidade, st as estadoGestao, renderizar as renderizarGestao, ehGestor };
