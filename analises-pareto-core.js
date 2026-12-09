// ======================================================================
// analises-pareto-core.js
// Regras puras da aba "Análises" (sem DOM e sem acesso à planilha):
// perda de pontos por indicador, Pareto 80/20 e prioridades por regras.
// Fica separado de analises-pareto.js para poder ser testado em Node.
// ======================================================================

// Nota final do Componente III (eMulti): pontos M1 x 6 + pontos M2 x 4 (máx. 10).
export var PESOS = { M1: 6, M2: 4 };
export var NOME_INDICADOR = {
  M1: 'M1 — Média de atendimentos por pessoa',
  M2: 'M2 — Ações compartilhadas'
};
export var PONTOS_CLASSE = { 'Regular': 0.25, 'Suficiente': 0.5, 'Bom': 0.75, 'Ótimo': 1 };
var ORDEM_CLASSES = ['Regular', 'Suficiente', 'Bom', 'Ótimo'];

// Limite SUPERIOR de cada classe (o valor precisa SUPERAR o limite da classe atual
// para passar à próxima — mesmas regras de classificarM1/classificarM2).
var LIMITES = {
  M1: { 'Regular': 1, 'Suficiente': 2, 'Bom': 3 },
  M2: { 'Regular': 1, 'Suficiente': 2.5, 'Bom': 5 }
};

export function fmtNum(v, casas) {
  if (v == null || isNaN(v)) return '—';
  return Number(v).toLocaleString('pt-BR', { minimumFractionDigits: casas == null ? 1 : casas, maximumFractionDigits: casas == null ? 1 : casas });
}

// Uma linha de resultado = uma equipe em um quadrimestre:
// { equipe, periodo, m1, m2, classeM1, classeM2, nota, meses:[{mes, m1, m2}] }
// Devolve uma linha por indicador com os pontos obtidos e perdidos.
export function linhasDePerda(res) {
  var out = [];
  ['M1', 'M2'].forEach(function (ind) {
    var classe = ind === 'M1' ? res.classeM1 : res.classeM2;
    var valor = ind === 'M1' ? res.m1 : res.m2;
    var pts = PONTOS_CLASSE[classe];
    if (pts === undefined) return; // sem dado: não entra
    var peso = PESOS[ind];
    out.push({
      equipe: res.equipe, periodo: res.periodo, indicador: ind, valor: valor, classe: classe,
      peso: peso, obtido: pts * peso, perda: peso - pts * peso
    });
  });
  return out;
}

// agrupar = 'indicador' (padrão: soma entre equipes/períodos) ou 'equipe' (uma barra por equipe + indicador,
// usado quando há mais de uma equipe escolhida — as equipes não se somam).
// Devolve as barras ordenadas pela maior perda, com % individual e % acumulado.
export function agregarPareto(linhas, agrupar) {
  var mapa = {}, ordem = [];
  linhas.forEach(function (l) {
    var chave = agrupar === 'equipe' ? l.equipe + '|' + l.indicador : l.indicador;
    var rotulo = agrupar === 'equipe' ? l.equipe + ' — ' + NOME_INDICADOR[l.indicador] : NOME_INDICADOR[l.indicador];
    // Rótulo do eixo do gráfico: em 2 linhas quando separado por equipe (cabe com várias barras).
    var rotuloEixo = agrupar === 'equipe' ? [l.equipe, l.indicador === 'M1' ? 'M1 — Atend. por pessoa' : 'M2 — Ações compartilhadas'] : rotulo;
    if (!mapa[chave]) { mapa[chave] = { chave: chave, indicador: l.indicador, equipe: agrupar === 'equipe' ? l.equipe : null, rotulo: rotulo, rotuloEixo: rotuloEixo, peso: 0, obtido: 0, perda: 0 }; ordem.push(chave); }
    mapa[chave].peso += l.peso; mapa[chave].obtido += l.obtido; mapa[chave].perda += l.perda;
  });
  var itens = ordem.map(function (k) { return mapa[k]; })
    .sort(function (a, b) { return b.perda - a.perda || b.peso - a.peso; });
  var total = itens.reduce(function (s, i) { return s + i.perda; }, 0);
  var acum = 0;
  itens.forEach(function (i) {
    i.pct = total > 0 ? i.perda / total * 100 : 0;
    acum += i.pct;
    i.acumulado = total > 0 ? Math.min(100, acum) : 0;
    i.prioritario = total > 0 && (i.acumulado - i.pct) < 80; // até cruzar 80%
  });
  return itens;
}

export function proximaClasse(classe) {
  var i = ORDEM_CLASSES.indexOf(classe);
  return i >= 0 && i < ORDEM_CLASSES.length - 1 ? ORDEM_CLASSES[i + 1] : null;
}

// Quanto falta para a próxima classe e quanto isso vale na nota final.
export function ganhoProximaClasse(ind, valor, classe) {
  var prox = proximaClasse(classe);
  if (!prox || valor == null) return null;
  var limite = LIMITES[ind][classe];
  return {
    proxima: prox, limite: limite, falta: Math.max(0, limite - valor),
    ganhoNota: (PONTOS_CLASSE[prox] - PONTOS_CLASSE[classe]) * PESOS[ind]
  };
}

var ACOES = {
  M1: [
    'Reforçar o retorno dos usuários já atendidos: agendar o retorno antes de a pessoa sair e fazer busca ativa de faltosos (a média sobe quando cada pessoa volta mais vezes).',
    'Rever a agenda dos profissionais da eMulti: horários protegidos para retorno e redução de vagas ociosas.',
    'Conferir se todos os atendimentos e participações em atividades coletivas dos profissionais da eMulti estão sendo registrados no e-SUS PEC (atendimento sem registro não conta no M1).'
  ],
  M2: [
    'Planejar atendimentos e atividades coletivas em conjunto, com 2 ou mais profissionais, e registrar todos os participantes no PEC.',
    'Registrar as reuniões de equipe com tema "Discussão de caso / Projeto terapêutico singular" e com 2 ou mais participantes (só elas contam como ação compartilhada).',
    'Conferir o preenchimento dos profissionais envolvidos nas atividades coletivas e nos atendimentos compartilhados no PEC.'
  ]
};

var ORDEM_NIVEL = { alta: 0, media: 1, baixa: 2 };
var SOBE = { alta: 'alta', media: 'alta', baixa: 'media' };

// Prioridades por regras fixas (usadas sempre que a IA não está configurada ou falha).
// Entrada: lista de resultados (uma equipe/quadrimestre cada). Cada indicador abaixo de
// "Ótimo" vira uma prioridade: nível pela classe (Regular=alta, Suficiente=média, Bom=baixa),
// subindo um nível quando o indicador piorou entre o primeiro e o último mês do período
// ou quando está a até MARGEM_RISCO_ALTO do limite da faixa (risco alto de queda).
// Indicador "Ótimo" só entra quando há risco de cair (alto = média, folga pequena = baixa).
// Cada prioridade leva `faixa` (quantitativos de risco e metas, ver calcularFaixa).
var ACOES_RISCO = {
  M1: [
    'Agendar o retorno já na 1ª consulta de cada pessoa nova: com pelo menos tantos atendimentos por pessoa quanto o limite da faixa, entrar gente nova não derruba a média.',
    'Fazer busca ativa de quem está perto de sair da janela de 4 meses: um retorno mantém o atendimento contado e a pessoa na base.',
    'Conferir se todos os atendimentos estão finalizados e com CPF/CNS válido — registro incompleto não entra no numerador.'
  ],
  M2: [
    'Manter a proporção de ações compartilhadas: cada atividade coletiva, atendimento ou reunião específica nova entra só no denominador.',
    'Registrar o 2º profissional (CNS diferente) no momento da ação e finalizar o registro — rascunho e CNS repetido não contam.',
    'Marcar o tema "Discussão de caso / PTS" nas reuniões em que houve discussão de caso (correção no PEC só em até 24 horas).'
  ]
};

export function gerarPrioridadesRegras(resultados) {
  var lista = [];
  resultados.forEach(function (res) {
    ['M1', 'M2'].forEach(function (ind) {
      var classe = ind === 'M1' ? res.classeM1 : res.classeM2;
      var valor = ind === 'M1' ? res.m1 : res.m2;
      var faixa = res.faixa ? res.faixa[ind] : null;
      var risco = faixa ? faixa.risco : null;
      var base = classe === 'Regular' ? 'alta' : classe === 'Suficiente' ? 'media' : classe === 'Bom' ? 'baixa' : null;
      if (classe === 'Ótimo' && faixa && faixa.aberto) base = risco === 'alto' ? 'media' : risco === 'atencao' ? 'baixa' : null;
      if (!base) return; // Ótimo sem risco ou sem dado
      var campo = ind === 'M1' ? 'm1' : 'm2';
      var comDado = (res.meses || []).filter(function (m) { return m[campo] != null; });
      var queda = comDado.length >= 2 && comDado[comDado.length - 1][campo] < comDado[0][campo];
      var emRisco = risco === 'alto' && faixa && faixa.aberto && classe !== 'Ótimo';
      var nivel = (queda || emRisco) ? SOBE[base] : base;
      var un = ind === 'M2' ? '%' : '';
      var motivo = 'Classificação ' + classe + ' em ' + res.periodo + ', com média de ' + fmtNum(valor, 2) + un + ' (peso ' + PESOS[ind] + ').';
      if (queda) {
        motivo += ' Há piora entre ' + comDado[0].mes + ' (' + fmtNum(comDado[0][campo], 2) + un + ') e ' + comDado[comDado.length - 1].mes + ' (' + fmtNum(comDado[comDado.length - 1][campo], 2) + un + ').';
      }
      if (faixa && faixa.risco === 'alto') {
        motivo += ' Está só ' + fmtNum(faixa.margem, 2) + un + ' acima do limite do ' + classe + ' e pode cair para ' + faixa.classeAbaixo + '.';
      }
      var g = ganhoProximaClasse(ind, valor, classe);
      if (g && !faixa) {
        motivo += ' Para chegar a ' + g.proxima + ' é preciso superar ' + fmtNum(g.limite, 1) + un + ' (faltam ' + fmtNum(g.falta, 2) + un + '), o que vale +' + fmtNum(g.ganhoNota, 2) + ' ponto(s) na nota final.';
      }
      var acoes = classe === 'Ótimo' || emRisco
        ? ACOES_RISCO[ind].slice(0, classe === 'Ótimo' ? 3 : 1).concat(classe === 'Ótimo' ? [] : ACOES[ind].slice(0, 2))
        : ACOES[ind].slice();
      lista.push({
        equipe: res.equipe, periodo: res.periodo, indicador: NOME_INDICADOR[ind], codigo: ind, nivel: nivel,
        motivo: motivo, acoes: acoes, peso: PESOS[ind], ganho: g ? g.ganhoNota : 0, faixa: faixa
      });
    });
  });
  lista.sort(function (a, b) {
    return ORDEM_NIVEL[a.nivel] - ORDEM_NIVEL[b.nivel] || b.ganho - a.ganho || b.peso - a.peso;
  });
  var alta = lista.filter(function (p) { return p.nivel === 'alta'; }).length;
  var riscoAlto = lista.filter(function (p) { return p.faixa && p.faixa.aberto && p.faixa.risco === 'alto'; }).length;
  return {
    resumo: lista.length === 0
      ? 'Nenhum indicador abaixo de Ótimo nem em risco de queda nos períodos escolhidos.'
      : lista.length + ' indicador(es) para acompanhar, dos quais ' + alta + ' com prioridade alta'
        + (riscoAlto ? ' e ' + riscoAlto + ' com risco alto de cair de faixa' : '')
        + '. Análise automática por regras fixas: ordenada pela classificação, pela tendência entre os meses, pelo risco de queda e pelo ganho de nota possível.',
    prioridades: lista.slice(0, 8),
    usouRegras: true
  };
}

// ======================================================================
// Risco de queda de faixa e metas (quantitativos) por equipe/quadrimestre
// ----------------------------------------------------------------------
// O valor do quadrimestre na aba Análises é a MÉDIA dos meses já iniciados,
// cada um com sua janela móvel de 4 meses. Mês encerrado não muda mais; só o
// mês em andamento (aberto) ainda pode mexer na média. Por isso todas as
// quantidades abaixo são o que precisa acontecer (ou o que derrubaria) na
// janela do mês em andamento: uma mudança de Δ na razão dessa janela mexe
// Δ ÷ (nº de meses) na média do quadrimestre.
// ======================================================================

// Limite inferior de cada faixa (o valor precisa SUPERAR para estar nela).
var LIMITE_INFERIOR = {
  M1: { 'Suficiente': 1, 'Bom': 2, 'Ótimo': 3 },
  M2: { 'Suficiente': 1, 'Bom': 2.5, 'Ótimo': 5 }
};
var CLASSE_ABAIXO = { 'Suficiente': 'Regular', 'Bom': 'Suficiente', 'Ótimo': 'Bom' };
// Margem segura acima de cada limite — mesmos valores dos cards "Meta do quadrimestre"
// (M1_META_THRESHOLDS / M2_META_THRESHOLDS em abas.js: Bom 2,20 / Ótimo 3,30;
// M2 Bom 2,75% / Ótimo 5,20%). Suficiente (não tem card) usa 10% acima do limite.
export var MARGEM_SEGURA = {
  M1: { 1: 1.1, 2: 2.2, 3: 3.3 },
  M2: { 1: 1.1, 2.5: 2.75, 5: 5.2 }
};
// Até esta distância do limite (em unidades do indicador) o risco é "alto" —
// mesma margem do card "Risco de queda de faixa" (risco-faixa.js, MARGEM_RISCO).
export var MARGEM_RISCO_ALTO = 0.2;

var MAX_BUSCA = 1000000;
function arred2(v) { return Math.round(v * 100 + 1e-9) / 100; }
function fmtInt(v) { return Number(v).toLocaleString('pt-BR'); }

// Menor n >= 0 com ok(f(n)) verdadeiro, para f monótona em n. null se não houver até `max`.
function menorN(f, ok, max) {
  max = max == null ? MAX_BUSCA : max;
  if (ok(f(0))) return 0;
  var hi = 1;
  while (hi < max && !ok(f(hi))) hi *= 2;
  if (hi >= max) { hi = max; if (!ok(f(hi))) return null; }
  var lo = Math.floor(hi / 2); // lo não atende (ou é 0, que já sabemos que não atende)
  while (hi - lo > 1) {
    var mid = Math.floor((lo + hi) / 2);
    if (ok(f(mid))) hi = mid; else lo = mid;
  }
  return hi;
}

// meses: [{mes:'dez/26', valor, num, den, aberto}] — valor na unidade exibida (M2 em %).
// classe: classificação do quadrimestre ('Regular'...'Ótimo').
// Devolve null sem dado; senão os quantitativos de risco e de meta.
export function calcularFaixa(ind, meses, classe) {
  if (PONTOS_CLASSE[classe] === undefined) return null;
  var ms = (meses || []).filter(function (m) { return m && m.valor != null && !isNaN(m.valor); });
  if (!ms.length) return null;
  var esc = ind === 'M2' ? 100 : 1;
  var N = ms.length;
  var valor = ms.reduce(function (s, m) { return s + m.valor; }, 0) / N;
  var ab = null;
  ms.forEach(function (m) { if (m.aberto && m.den > 0 && m.num != null) ab = m; });
  var ref = ab || ms[ms.length - 1];

  // Média do quadrimestre depois de somar dNum ao numerador e dDen ao denominador da janela aberta.
  function mediaCom(dNum, dDen) {
    if (!ab) return valor;
    var den = ab.den + dDen;
    if (!(den > 0)) return valor;
    var antes = ab.num / ab.den * esc;
    var depois = (ab.num + dNum) / den * esc;
    return valor + (depois - antes) / N;
  }
  function atinge(alvo, estrito) { return function (v) { return estrito ? arred2(v) > alvo : v >= alvo - 1e-9; }; }

  var out = {
    ind: ind, classe: classe, valor: valor, meses: N, aberto: !!ab,
    mesRef: ref.mes, num: ref.num, den: ref.den, valorJanela: (ref.den > 0 && ref.num != null) ? ref.num / ref.den * esc : null,
    limiteAtual: null, classeAbaixo: null, margem: null, risco: null, queda: [],
    manter: null, subir: null, subirFolga: null
  };

  // ---- risco de queda ----
  var lim = LIMITE_INFERIOR[ind][classe];
  if (lim != null) {
    out.limiteAtual = lim;
    out.classeAbaixo = CLASSE_ABAIXO[classe];
    out.margem = valor - lim;
    var seguro = MARGEM_SEGURA[ind][lim];
    out.risco = out.margem <= MARGEM_RISCO_ALTO + 1e-9 ? 'alto' : (valor < seguro - 1e-9 ? 'atencao' : 'baixo');
    var cai = function (v) { return arred2(v) <= lim; };
    if (ab) {
      if (ind === 'M1') {
        out.queda.push({ rotulo: 'novas pessoas com 1 atendimento cada', n: menorN(function (n) { return mediaCom(n, n); }, cai) });
        out.queda.push({ rotulo: 'atendimentos a menos contados (saem da janela ou ficam sem registro válido)', n: menorN(function (n) { return mediaCom(-n, 0); }, cai, ab.num) });
      } else {
        out.queda.push({ rotulo: 'novas ações específicas (só entram no denominador)', n: menorN(function (n) { return mediaCom(0, n); }, cai) });
        out.queda.push({ rotulo: 'ações compartilhadas a menos (2º profissional não registrado, rascunho, CNS repetido)', n: menorN(function (n) { return mediaCom(-n, 0); }, cai, ab.num) });
      }
    }
    // manter a faixa atual com folga (margem segura)
    out.manter = { classe: classe, alvo: seguro, jaTem: valor >= seguro - 1e-9, faltam: null, faltamConvertendo: null };
    if (!out.manter.jaTem && ab) {
      out.manter.faltam = ind === 'M1'
        ? menorN(function (n) { return mediaCom(n, 0); }, atinge(seguro))
        : menorN(function (n) { return mediaCom(n, n); }, atinge(seguro));
      if (ind === 'M2') out.manter.faltamConvertendo = menorN(function (n) { return mediaCom(n, 0); }, atinge(seguro), ab.den - ab.num);
    }
  }

  // ---- meta para a próxima faixa (e com folga) ----
  var g = ganhoProximaClasse(ind, valor, classe);
  if (g) {
    var segProx = MARGEM_SEGURA[ind][g.limite];
    out.subir = { proxima: g.proxima, limite: g.limite, ganhoNota: g.ganhoNota, faltam: null, faltamConvertendo: null };
    out.subirFolga = { alvo: segProx, faltam: null, faltamConvertendo: null };
    if (ab) {
      if (ind === 'M1') {
        out.subir.faltam = menorN(function (n) { return mediaCom(n, 0); }, atinge(g.limite, true));
        out.subirFolga.faltam = menorN(function (n) { return mediaCom(n, 0); }, atinge(segProx));
      } else {
        out.subir.faltam = menorN(function (n) { return mediaCom(n, n); }, atinge(g.limite, true));
        out.subirFolga.faltam = menorN(function (n) { return mediaCom(n, n); }, atinge(segProx));
        out.subir.faltamConvertendo = menorN(function (n) { return mediaCom(n, 0); }, atinge(g.limite, true), ab.den - ab.num);
        out.subirFolga.faltamConvertendo = menorN(function (n) { return mediaCom(n, 0); }, atinge(segProx), ab.den - ab.num);
      }
    }
  }
  return out;
}

var ROTULO_RISCO = { alto: 'Risco alto de queda', atencao: 'Folga pequena', baixo: 'Sem risco imediato' };
export function rotuloRisco(r) { return ROTULO_RISCO[r] || '—'; }

// Textos (sem HTML) com os quantitativos — usados na tela, no PDF e no pedido à IA.
// Devolve [{tipo:'janela'|'risco'|'manter'|'meta'|'folga'|'info', texto}].
export function textosFaixa(f) {
  if (!f) return [];
  var M2 = f.ind === 'M2', un = M2 ? '%' : '';
  var casas = 2;
  function v(x) { return fmtNum(x, casas) + un; }
  function q(n, um, varios) { return fmtInt(n) + ' ' + (n === 1 ? um : varios); }
  var unMeta = M2 ? ['nova ação compartilhada', 'novas ações compartilhadas'] : ['atendimento a mais (retorno de pessoa já atendida)', 'atendimentos a mais (retornos de pessoas já atendidas)'];
  function metaTxt(faltam, conv) {
    if (faltam == null) return null;
    var t = q(faltam, unMeta[0], unMeta[1]) + ' em ' + f.mesRef;
    if (M2 && conv != null && conv > 0) t += ' — ou ' + q(conv, 'ação específica corrigida', 'ações específicas corrigidas') + ' para compartilhada (correção no PEC só em até 24 h)';
    return t;
  }
  var out = [];
  if (f.num != null && f.den > 0) {
    out.push({ tipo: 'janela', texto: 'Janela de ' + f.mesRef + (f.aberto ? ' (mês em andamento)' : '') + ': '
      + (M2 ? fmtInt(f.num) + ' ações compartilhadas ÷ ' + fmtInt(f.den) + ' ações' : fmtInt(f.num) + ' atendimentos ÷ ' + fmtInt(f.den) + ' pessoas')
      + ' = ' + v(f.valorJanela) + '. Média do quadrimestre (' + q(f.meses, 'mês', 'meses') + '): ' + v(f.valor) + ' (' + f.classe + ').' });
  }
  if (!f.aberto) {
    out.push({ tipo: 'info', texto: 'Quadrimestre encerrado: o resultado já está fechado. Use os números como referência para o próximo quadrimestre.' });
  }
  if (f.limiteAtual != null) {
    var t = rotuloRisco(f.risco) + ': está ' + v(f.margem) + ' acima do limite do ' + f.classe + ' (> ' + v(f.limiteAtual) + ')';
    if (f.aberto && f.queda.length) {
      var partes = f.queda.map(function (c) { return c.n == null ? null : fmtInt(c.n) + ' ' + c.rotulo; }).filter(Boolean);
      t += partes.length ? '. Cairia para ' + f.classeAbaixo + ' com ' + partes.join(' ou com ') + ' em ' + f.mesRef + '.' : '. Nos cenários simulados, a faixa não cai.';
    } else {
      t += '.';
    }
    out.push({ tipo: 'risco', risco: f.risco, texto: t });
    if (f.manter) {
      if (f.manter.jaTem) out.push({ tipo: 'manter', texto: 'Manter ' + f.classe + ' com folga (média ≥ ' + v(f.manter.alvo) + '): já atingido. Basta manter o ritmo de registros.' });
      else if (f.aberto) {
        var mt = metaTxt(f.manter.faltam, f.manter.faltamConvertendo);
        out.push({ tipo: 'manter', texto: 'Manter ' + f.classe + ' com folga (média ≥ ' + v(f.manter.alvo) + '): ' + (mt || 'não alcançável só com o mês em andamento') + '.' });
      }
    }
  }
  if (f.subir) {
    var base = 'Meta para ' + f.subir.proxima + ' (> ' + v(f.subir.limite) + ', +' + fmtNum(f.subir.ganhoNota, 2) + ' ponto' + (f.subir.ganhoNota === 1 ? '' : 's') + ' na nota final)';
    if (!f.aberto) out.push({ tipo: 'meta', texto: base + ': faltaram ' + v(Math.max(0, f.subir.limite - f.valor)) + ' na média.' });
    else {
      var st = metaTxt(f.subir.faltam, f.subir.faltamConvertendo);
      out.push({ tipo: 'meta', texto: base + ': ' + (st || 'não alcançável só com o mês em andamento — os meses encerrados já pesam na média') + '.' });
      if (f.subir.faltam != null) {
        var ft = metaTxt(f.subirFolga.faltam, f.subirFolga.faltamConvertendo);
        out.push({ tipo: 'folga', texto: 'Com margem de segurança (média ≥ ' + v(f.subirFolga.alvo) + '): ' + (ft || 'não alcançável só com o mês em andamento') + '.' });
      }
    }
  }
  return out;
}
