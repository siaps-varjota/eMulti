// ======================================================================
// gestao-estrategica.js
// Aba "Gestão Estratégica" — visível só para a categoria Coordenação (planilha LOGINS).
// Etapa 1: coorte de retorno, cascata da variação (M1/M2), gráfico de controle semanal,
// conversão coletiva → individual e comparação justa entre eMultis.
// Tudo calculado no navegador com os mesmos dados que o painel já carrega
// (Atendimentos, Participantes Ativ. Coletiva, série mensal e aba PROFISSIONAIS).
// Atenção: a restrição é de exibição (o painel inteiro roda no navegador); quem tem login
// continua tendo acesso aos dados pelo backend.
// ======================================================================

import {
  EQUIPES, estadoApp, calcularSerieTendencia, colIndex, sheetToRows, parseBRDate,
  filtrarLinhasPorEquipe, filtrarAtividadesColetivasPorEquipe, criarFiltroResponsavelEmulti,
  profissionaisRoster, normalizeText, escapeHtml, createMultiSelect, monthShortLabel,
  classificarM1, classificarM2, normalizarNomeProf, nomeEhDaEmultiDasEquipes
} from './nucleo.js';
import { latestRawSheets, latestWb } from './app.js';
import { construirWb, mesesDoQuad, opcoesQuad, listarProfissionais, resultadoDoProfissional } from './analises-pareto.js';

var DIA = 864e5;
var MODULOS = [
  { id: 'coorte', nome: 'Coorte de retorno' },
  { id: 'cascata', nome: 'Cascata da variação' },
  { id: 'controle', nome: 'Gráfico de controle' },
  { id: 'conversao', nome: 'Coletiva → individual' },
  { id: 'comparacao', nome: 'Comparação justa' }
];
var EM_BREVE = ['Pontos em jogo', 'Rede de colaboração', 'Faltas na nota', 'Quadrante de produtividade', 'Qualidade do registro'];

var st = {
  montado: false, quad: null, equipes: [], modulo: 'coorte', charts: [],
  coorteProf: '', cascataEq: '', cascataInd: 'M1', cascataIni: null, cascataFim: null,
  controleMetrica: 'total', comparacaoModo: 'M1', cache: { wb: null, mapa: {} }, compToken: 0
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
    var out = [];
    rows.slice(1).forEach(function (r) {
      if (!resp.ok(r)) return;
      var d = parseBRDate(r[iD]);
      var nome = iN >= 0 ? String(r[iN] || '').trim() : '';
      if (!d) return;
      out.push({ nome: nome.indexOf('(sem lista nominal') === 0 ? '' : nome.toUpperCase(), d: dia(d), tipo: iT >= 0 ? String(r[iT] || '').trim() || 'Atividade coletiva' : 'Atividade coletiva' });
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
    + '<div class="ge-chips">' + st.equipes.map(function (e) { return '<button type="button" class="ge-chip" data-ge-casc-eq="' + e.key + '" aria-pressed="' + (e.key === st.cascataEq) + '">' + escapeHtml(e.label) + '</button>'; }).join('') + '</div>'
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
function calcControle(eqs, metrica) {
  var fim = fimDoQuad(), ultimaSeg = segunda(fim);
  if (fim.getTime() === hoje().getTime()) ultimaSeg = new Date(ultimaSeg.getTime() - 7 * DIA); // semana atual incompleta
  var semanas = [];
  for (var i = 25; i >= 0; i--) semanas.push({ ini: new Date(ultimaSeg.getTime() - i * 7 * DIA), v: 0 });
  var pos = {}; semanas.forEach(function (s, i) { pos[s.ini.getTime()] = i; });
  if (metrica !== 'coletivas') atendimentos(eqs).forEach(function (a) { var i = pos[segunda(a.d).getTime()]; if (i !== undefined) semanas[i].v += a.qtd; });
  if (metrica !== 'individuais') participacoes(eqs).forEach(function (p) { if (!p.nome) return; var i = pos[segunda(p.d).getTime()]; if (i !== undefined) semanas[i].v += 1; });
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
function htmlControle() {
  var c = calcControle(st.equipes, st.controleMetrica);
  var fora = c.semanas.filter(function (s) { return s.fora; });
  var ult = c.corridas[c.corridas.length - 1];
  var titulo, n = c.semanas.length;
  var foraRecentes = fora.filter(function (s) { return c.semanas.indexOf(s) >= n - 8; });
  if (ult && ult.fim === n - 1) titulo = (ult.lado < 0 ? 'Queda real: ' : 'Alta real: ') + (ult.fim - ult.ini + 1) + ' semanas seguidas ' + (ult.lado < 0 ? 'abaixo' : 'acima') + ' da média desde ' + brData(c.semanas[ult.ini].ini);
  else if (ult && c.cauda >= 4 && ult.lado === -c.ladoCauda && ult.fim >= n - c.cauda - 4) titulo = 'Mudança de patamar: ' + (ult.fim - ult.ini + 1) + ' semanas ' + (ult.lado > 0 ? 'acima' : 'abaixo') + ' da média até ' + brData(c.semanas[ult.fim].ini) + ' e, nas últimas ' + c.cauda + ', ' + (c.ladoCauda < 0 ? 'abaixo' : 'acima') + (foraRecentes.length ? ' (com ' + foraRecentes.length + ' semana fora dos limites)' : '');
  else if (fora.length) titulo = fora.length + ' semana' + (fora.length > 1 ? 's' : '') + ' fora dos limites (' + fora.map(function (s) { return brData(s.ini); }).join(', ') + '); o resto é variação normal';
  else titulo = 'Sem sinais de mudança: as últimas 26 semanas variam dentro do esperado';
  var rot = { total: 'Individuais + coletivas', individuais: 'Atendimentos individuais', coletivas: 'Participações em coletivas' };
  return '<h3 class="ge-achado">' + escapeHtml(titulo) + '</h3>'
    + '<div class="ge-chips">' + Object.keys(rot).map(function (k) { return '<button type="button" class="ge-chip" data-ge-cep="' + k + '" aria-pressed="' + (k === st.controleMetrica) + '">' + rot[k] + '</button>'; }).join('') + '</div>'
    + '<div class="ge-kpis"><div><span>Média semanal</span><b>' + fmt(c.m, 1) + '</b></div><div><span>Limite superior</span><b>' + fmt(c.lsc, 1) + '</b></div><div><span>Limite inferior</span><b>' + fmt(c.lic, 1) + '</b></div><div><span>Sinais</span><b>' + (fora.length + c.corridas.length) + '</b></div></div>'
    + '<div class="ge-fig" style="height:320px"><canvas id="geCepChart"></canvas></div>'
    + '<p class="ge-nota">Gráfico de controle XmR: limites = média ± 3 sigmas, com o sigma calculado pela variação de uma semana para a outra (amplitude móvel), o padrão para séries de saúde. Sinal de mudança real: ponto fora dos limites (vermelho) ou 8+ semanas seguidas do mesmo lado da média (âmbar). Semanas com feriado ou férias costumam aparecer como ponto baixo isolado. A semana atual, incompleta, fica de fora.</p>';
}
function desenharControle() {
  var c = calcControle(st.equipes, st.controleMetrica), cv = el('geCepChart');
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
    + 'Uma ação compartilhada conta para cada profissional que participou dela, por isso a soma dos profissionais passa do total da equipe e a média deles é maior que a da barra de cima. * Profissional de outra eMulti que participou de atividades desta.</p>';
}

// ---------------------------------------------------------------------
// Montagem da aba
// ---------------------------------------------------------------------
var HTML = { coorte: htmlCoorte, cascata: htmlCascata, controle: htmlControle, conversao: htmlConversao, comparacao: htmlComparacao };
var DESENHO = { cascata: desenharCascata, controle: desenharControle, comparacao: carregarProfissionais };

function montar() {
  var raiz = el('geRaiz');
  if (!raiz || st.montado) return;
  raiz.innerHTML = '<div class="card ge-card">'
    + '<h3 class="ge-titulo">Gestão Estratégica</h3>'
    + '<p class="ge-sub">Análises para decidir onde agir: por que os indicadores mudam, se a mudança é real e onde está o espaço para melhorar. Visível só para a Coordenação.</p>'
    + '<div class="ge-filtros"><div class="list-month-filter"><label class="list-month-filter-label">Quadrimestre</label><div class="ms-wrap" id="geQuadMs"></div></div>'
    + '<div class="list-month-filter"><label class="list-month-filter-label">Equipe</label><div class="ms-wrap" id="geEqMs"></div></div></div>'
    + '<nav class="ge-nav" aria-label="Módulos">' + MODULOS.map(function (m) { return '<button type="button" class="ge-nav-b" data-ge-mod="' + m.id + '" aria-pressed="' + (m.id === st.modulo) + '">' + m.nome + '</button>'; }).join('')
    + EM_BREVE.map(function (n) { return '<span class="ge-nav-b ge-breve" title="Próxima etapa">' + n + '</span>'; }).join('') + '</nav></div>'
    + '<div class="card ge-card" id="geCorpo"></div>';
  var hojeD = new Date(), qAt = Math.floor(hojeD.getMonth() / 4);
  st.quad = hojeD.getFullYear() + '-' + qAt;
  st.equipes = EQUIPES.slice();
  var qms = createMultiSelect(el('geQuadMs'), { placeholder: 'Selecione', multi: false, search: false,
    onChange: function (k) { st.quad = k[0] || st.quad; st.cascataIni = st.cascataFim = null; renderizar(); } });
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
    if ((b = t.closest('[data-ge-cep]'))) { st.controleMetrica = b.getAttribute('data-ge-cep'); renderizar(); return; }
    if ((b = t.closest('[data-ge-comp]'))) { st.comparacaoModo = b.getAttribute('data-ge-comp'); renderizar(); return; }
  });
  document.addEventListener('change', function (ev) {
    var id = ev.target && ev.target.id;
    if (id === 'geCascIni') { st.cascataIni = +ev.target.value; renderizar(); }
    if (id === 'geCascFim') { st.cascataFim = +ev.target.value; renderizar(); }
  });
  window.addEventListener('resize', function () { st.charts.forEach(function (c) { try { c.resize(); } catch (e) { /* ignore */ } }); });
}
iniciar();

// Para testes
export { calcCoorte, decompor, calcControle, calcConversao, calcComparacao, st as estadoGestao, renderizar as renderizarGestao, ehGestor };
