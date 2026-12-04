// ======================================================================
// risco-faixa.js
// Simulação de risco de queda de faixa (M1 e M2).
// Quando o indicador está até MARGEM_RISCO acima do limite inferior da
// sua faixa (ex.: M1 = 2,15 na faixa Bom, que exige > 2,00), simula
// quantas pessoas/ações novas derrubariam a faixa e sugere como evitar.
// simularRiscoFaixa é pura (não depende do DOM). O botão "Gerar sugestões
// por IA" (ao lado de "Como evitar") envia os números da simulação à mesma
// função de IA da aba Análises e mostra as sugestões extras abaixo das fixas.
// O botão "Gerar PDF" (ao lado do da IA) gera o relatório do card em PDF
// (risco-faixa-pdf.js, carregado sob demanda), incluindo as sugestões da IA
// quando já tiverem sido geradas.
// ======================================================================

// Margem (em unidades do indicador) abaixo da qual o alerta aparece.
// M1: atendimentos por pessoa · M2: pontos percentuais.
export var MARGEM_RISCO = { m1: 0.2, m2: 0.2 };
// "Colchão" de segurança sugerido acima do limite da faixa.
// M2: 0,20 p.p. — mesma margem segura do card "Meta do quadrimestre" (Ótimo: 5,20%).
export var COLCHAO = { m1: 0.5, m2: 0.2 };

var LIMITE_BUSCA = 200000;

// Mesmo critério de classificação do painel: valor arredondado a 2 casas > limite.
function arred2(v){ return Math.round(v * 100 + 1e-9) / 100; }

function fmtInt(v){ return Number(v).toLocaleString('pt-BR'); }
function fmtDec(v, d){ return Number(v).toLocaleString('pt-BR', {minimumFractionDigits: d, maximumFractionDigits: d}); }
function dataBR(d){ return ('0'+d.getDate()).slice(-2) + '/' + ('0'+(d.getMonth()+1)).slice(-2) + '/' + d.getFullYear(); }
function esc(s){ return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

// Menor n >= 1 em que a faixa cai (valorDe(n) <= limite). null se nunca cair.
export function menorNQueDerruba(valorDe, limite){
  for(var n = 1; n <= LIMITE_BUSCA; n++){
    if(arred2(valorDe(n)) <= limite) return n;
  }
  return null;
}

// Menor n >= 0 em que o valor volta a ser >= alvo. null se não achar.
export function menorNQueAtinge(valorDe, alvo){
  for(var n = 0; n <= LIMITE_BUSCA; n++){
    if(valorDe(n) >= alvo) return n;
  }
  return null;
}

// Retorna null quando não há risco (sem faixa inferior, ou margem maior que a configurada).
// tipo: 'm1' | 'm2'; num/den: numerador/denominador da janela; bands: CLASS_BANDS_M1/M2.
export function simularRiscoFaixa(tipo, num, den, bands, detalhe){
  if(!(den > 0) || num == null || !bands) return null;
  var escala = tipo === 'm2' ? 100 : 1;
  var valor = (num / den) * escala;
  var v2 = arred2(valor);

  // Faixa atual = a maior cujo limite inferior (from) é < valor arredondado.
  var idx = -1;
  for(var i = 0; i < bands.length; i++){ if(v2 > bands[i].from) idx = i; }
  if(idx <= 0) return null; // Regular (ou fora): não há faixa abaixo pra cair
  var limite = bands[idx].from;
  var faixaAtual = bands[idx].classe;
  var faixaAbaixo = bands[idx - 1].classe;
  var margem = valor - limite;
  if(margem > MARGEM_RISCO[tipo] + 1e-9) return null;

  var res = {tipo: tipo, valor: valor, limite: limite, margem: margem, faixaAtual: faixaAtual, faixaAbaixo: faixaAbaixo, num: num, den: den, cenarios: [], sugestoes: []};

  if(tipo === 'm1'){
    // Cenário 1 (pior caso): cada pessoa nova entra com 1 único atendimento.
    var n1 = menorNQueDerruba(function(n){ return (num + n) / (den + n); }, limite);
    res.cenarios.push({rotulo: 'Novas pessoas com 1 atendimento cada (pior caso)', n: n1, unidade: 'novas pessoas', pctBase: n1 != null ? n1 / den : null});
    // Cenário 2: atendimentos que saem da janela de 4 meses sem reposição.
    var n2 = menorNQueDerruba(function(n){ return (num - n) / den; }, limite);
    res.cenarios.push({rotulo: 'Atendimentos que saem da janela de 4 meses sem reposição', n: n2, unidade: 'atendimentos', pctBase: n2 != null ? n2 / num : null});
    // Piso por pessoa nova: com >= limite atendimentos por pessoa, a média não cai.
    var piso = Math.ceil(limite);
    // Colchão: retornos extras (de pessoas já na base) pra ter margem de segurança.
    var alvo = limite + COLCHAO.m1;
    var k = menorNQueAtinge(function(n){ return (num + n) / den; }, alvo);
    res.sugestoes.push('Garanta que cada pessoa nova receba <b>pelo menos ' + piso + ' atendimento' + (piso > 1 ? 's' : '') + '</b> no período (retorno agendado já na 1ª consulta): com essa média, entrar gente nova não derruba a faixa.');
    if(k != null && k > 0) res.sugestoes.push('Para ganhar um colchão de ' + fmtDec(COLCHAO.m1, 2) + ' (chegar a ' + fmtDec(alvo, 2) + '), registre <b>' + fmtInt(k) + ' retornos</b> de pessoas que já estão na base — isso aumenta o numerador sem aumentar o denominador.');
    res.sugestoes.push('Priorize a <b>busca ativa</b> de quem está perto de sair da janela de 4 meses (aba M1 · Busca-Ativa): um retorno mantém o atendimento contado e a pessoa na base.');
    res.sugestoes.push('Cuidado com o <b>M2</b>: todo atendimento individual novo entra no denominador do M2 como específico. Sempre que possível, faça o retorno em conjunto com outro profissional (CNS diferente) para ajudar os dois indicadores.');
    res.sugestoes.push('Confira se todos os atendimentos estão <b>finalizados e com CPF/CNS válido</b> — registro incompleto não entra no numerador.');
  } else {
    detalhe = detalhe || {};
    // Cenário 1: qualquer ação NOVA que conte só no denominador (específica).
    var m1n = menorNQueDerruba(function(n){ return (num / (den + n)) * 100; }, limite);
    res.cenarios.push({rotulo: 'Novas ações específicas (atividade coletiva, atendimento individual ou reunião sem tema PTS)', n: m1n, unidade: 'novas ações', pctBase: m1n != null ? m1n / den : null});
    // Cenário 2: ações compartilhadas que deixam de contar (ex.: 2º profissional não registrado).
    var m2n = menorNQueDerruba(function(n){ return ((num - n) / den) * 100; }, limite);
    res.cenarios.push({rotulo: 'Compartilhadas que deixam de contar (2º profissional não registrado, CNS igual, rascunho)', n: m2n, unidade: 'compartilhadas', pctBase: m2n != null ? m2n / num : null});
    // O que já pesa hoje no denominador sem entrar no numerador.
    var comp = [
      {rotulo: 'Atividades coletivas específicas', v: detalhe.acEsp},
      {rotulo: 'Atendimentos individuais específicos', v: detalhe.atendEsp},
      {rotulo: 'Reuniões específicas (sem tema Discussão de caso/PTS)', v: detalhe.reunEsp}
    ].filter(function(c){ return c.v != null && c.v > 0; });
    res.composicao = comp.map(function(c){ return {rotulo: c.rotulo, n: c.v, pctBase: c.v / den}; });

    // Mesma conta do card "Meta do quadrimestre": as ações previstas até o fim do período
    // (detalhe.projecao, ritmo do quadrimestre no calendário de atendimento) entram no
    // denominador, e o alvo é a margem segura da faixa no card (Ótimo 5,20%, Bom 2,75%).
    var proj = detalhe.projecao && detalhe.projecao.extra > 0 ? detalhe.projecao : null;
    var extra = proj ? proj.extra : 0;
    var cardMeta = null;
    (detalhe.metaCards || []).forEach(function(c){
      if(!c || !c.seguro) return;
      var v = c.seguro.valor * 100;
      if(v > limite + 1e-9 && v - limite <= 0.5 + 1e-9 && (!cardMeta || v < cardMeta.seguro.valor * 100)) cardMeta = c;
    });
    var alvo2 = cardMeta ? cardMeta.seguro.valor * 100 : limite + COLCHAO.m2;
    res.colchao = alvo2 - limite;
    var conv = cardMeta ? cardMeta.seguro.faltam
      : menorNQueAtinge(function(n){ return ((num + n) / (den + extra)) * 100; }, alvo2);
    var novas = (cardMeta && typeof detalhe.novasPara === 'function') ? detalhe.novasPara(alvo2) : null;
    if(novas == null) novas = menorNQueAtinge(function(n){ return ((num + n) / (den + extra + n)) * 100; }, alvo2);
    if(proj) res.projecao = {extra: extra, ate: proj.ate, m2Projetado: (num / (den + extra)) * 100};
    var proporcao = Math.ceil(100 / limite);
    if(proj){
      res.sugestoes.push('<b>Projeção até ' + (proj.ate ? dataBR(proj.ate) : 'o fim do período') + '</b>: estão previstas cerca de <b>' + fmtInt(extra) + ' ações</b> no ritmo do quadrimestre (mesma projeção do card Meta do quadrimestre). Se todas forem específicas, o M2 cai para cerca de <b>' + fmtDec(res.projecao.m2Projetado, 2) + '%</b>. Os números abaixo já contam com elas.');
    }
    res.sugestoes.push('Mantenha a proporção: <b>pelo menos 1 em cada ' + fmtInt(proporcao) + ' ações novas</b> deve ser compartilhada — cada atividade coletiva, atendimento ou reunião específica entra no denominador e não no numerador.');
    if(detalhe.acEsp > 0) res.sugestoes.push('<b>Atividades coletivas específicas</b> (' + fmtInt(detalhe.acEsp) + ' hoje): sempre que houver outro profissional (CNS diferente, ao menos 1 da eMulti), registre-o como secundário — a atividade passa a compartilhada e soma no numerador sem aumentar o denominador. Atividades 04–07 podem ser planejadas já com 2 profissionais.');
    if(detalhe.reunEsp > 0) res.sugestoes.push('<b>Reuniões</b> (cód. 01, 02 e 03) só contam como compartilhadas com o tema <b>Discussão de Caso / PTS</b> (' + fmtInt(detalhe.reunEsp) + ' ainda sem esse tema). Se houve discussão de caso, marque o tema.');
    if(conv != null && conv > 0){
      var cand = (detalhe.acEsp || 0) + (detalhe.reunEsp || 0);
      var t = 'Para ganhar um colchão de ' + fmtDec(res.colchao, 2) + ' p.p. (chegar a ' + fmtDec(alvo2, 2) + '%' + (proj ? ' no fim do período' : '') + '), é preciso <b>' + fmtInt(conv) + (conv === 1 ? ' ação a mais contada como compartilhada' : ' ações a mais contadas como compartilhadas') + '</b>' + (proj ? ', já contando com as ' + fmtInt(extra) + ' ações previstas' : '') + '. ';
      t += 'Comece pelas atividades e reuniões marcadas como <b>Específica</b>: na aba M2, na lista <i>Resumo Atividade Coletiva</i>, filtre a coluna <b>AÇÃO M2</b> por Específica e abra <b>Detalhes</b> para ver o motivo; na lista <i>Resumo Reuniões</i>, confira a coluna de temas. ';
      if(cand > 0) t += 'Hoje há ' + fmtInt(cand) + ' (' + fmtInt(detalhe.acEsp || 0) + ' atividades coletivas e ' + fmtInt(detalhe.reunEsp || 0) + ' reuniões) para revisar. ';
      t += 'Em cada uma, confirme se havia outro profissional: se sim, registre-o como secundário (CNS diferente) ou, nas reuniões, marque o tema Discussão de Caso/PTS, e finalize o registro no PEC. <b>Atenção: a correção só é possível em até 24 horas</b>; ao abrir o painel, um aviso mostra o que ainda está no prazo.';
      if(novas != null && novas > 0) t += ' Outra forma de chegar lá: ' + fmtInt(novas) + (novas === 1 ? ' nova ação compartilhada' : ' novas ações compartilhadas') + (proj ? ' além das previstas.' : '.');
      res.sugestoes.push(t);
    }
    res.sugestoes.push('Cada <b>atendimento individual</b> novo da eMulti entra como específico, a menos que 2 profissionais (CNS diferentes) o registrem juntos. Se o objetivo é subir o M1, prefira retornos em conjunto: ajudam os dois indicadores.');
    res.sugestoes.push('Se o mesmo profissional registrar a ação como específica e como compartilhada no mesmo dia, prevalece a compartilhada. Registre o 2º profissional no momento da ação e <b>finalize</b> o registro: rascunho e CNS repetido não contam.');
    res.sugestoes.push('Use o <b>Compartilhamento do Cuidado</b> no PEC: soma no numerador e no denominador e hoje não é medido pelo painel.');
    res.sugestoes.push('Atenção à janela: meses antigos com muitas ações compartilhadas saem da janela de 4 meses e puxam o M2 para baixo se não houver reposição.');
  }
  return res;
}

// ---------------------------------------------------------------------
// Sugestões por IA
// ---------------------------------------------------------------------
var ctxPorTipo = {};   // último cenário renderizado de cada indicador
var iaCache = {};      // resultado da IA por indicador (reaparece se o painel re-renderizar com os mesmos números)
var IA_TIMEOUT_MS = 60000;

function assinatura(r){ return [r.tipo, r.num, r.den].join('|'); }
function semTags(h){ return String(h).replace(/<[^>]+>/g, '').replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim(); }

// Texto da IA -> HTML seguro: escapa tudo e só então libera **negrito**.
function iaTextoHTML(t){ return esc(t).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>'); }

function contextoIA(r){
  return {
    indicador: r.tipo === 'm1' ? 'M1' : 'M2',
    valor: Number(r.valor.toFixed(4)), limite: r.limite, margem: Number(r.margem.toFixed(4)),
    faixaAtual: r.faixaAtual, faixaAbaixo: r.faixaAbaixo,
    numerador: r.num, denominador: r.den,
    colchaoSugerido: r.colchao != null ? Number(r.colchao.toFixed(2)) : COLCHAO[r.tipo],
    projecao: r.projecao ? {acoesPrevistas: r.projecao.extra, ate: r.projecao.ate ? dataBR(r.projecao.ate) : null, m2ProjetadoSemNovasCompartilhadas: Number(r.projecao.m2Projetado.toFixed(2))} : null,
    cenarios: r.cenarios.map(function(c){ return {rotulo: c.rotulo, quantidade: c.n, unidade: c.unidade, pctBase: c.pctBase}; }),
    composicaoDenominador: (r.composicao || []).map(function(c){ return {rotulo: c.rotulo, quantidade: c.n, pctDenominador: c.pctBase}; }),
    sugestoesFixas: r.sugestoes.map(semTags)
  };
}

// Mesma função serverless usada na aba Análises (analises-pareto.js): recebe
// {contexto, dados} e devolve {resumo, prioridades:[{motivo, acoes[]}]}.
// Pode ser trocada em window.EMULTI_IA_URL. Sem chave de IA no painel.
var URL_IA = 'https://saude-bucal-varjota.vercel.app/api/sugerir-acoes';
function urlIa(){ return window.EMULTI_IA_URL || URL_IA; }

// Monta o pedido no mesmo formato de "dados" da aba Análises, acrescido da
// simulação e do que as sugestões fixas já dizem (para a IA não repetir).
function dadosParaIA(r){
  var c = contextoIA(r);
  var un = r.tipo === 'm2' ? '%' : '';
  return [{
    equipe: 'Risco de queda de faixa — ' + c.indicador,
    notaFinal: null,
    indicadores: [{
      indicador: c.indicador === 'M1' ? 'M1 — Atendimentos por pessoa' : 'M2 — Ações compartilhadas',
      conceitoPeriodo: r.faixaAtual, valorPeriodo: r.valor, meses: []
    }],
    pedido: 'O indicador está ' + fmtDec(r.margem, 2) + un + ' acima do limite da faixa ' + r.faixaAtual + ' (> ' + fmtDec(r.limite, 2) + un + ') e cairia para ' + r.faixaAbaixo + '. '
      + 'Gere de 3 a 5 ações NOVAS, específicas e quantificadas para NÃO perder a faixa, priorizadas por impacto, usando os cenários e a composição abaixo. '
      + 'Não repita as sugestões fixas. Correções no PEC só são possíveis em até 24 horas. Responda em português, no formato de prioridades, com ações curtas.',
    simulacao: {numerador: c.numerador, denominador: c.denominador, colchaoSugerido: c.colchaoSugerido, projecao: c.projecao, cenarios: c.cenarios, composicaoDenominador: c.composicaoDenominador},
    sugestoesFixasJaExibidas: c.sugestoesFixas
  }];
}

function chamarIA(r){
  var url = urlIa();
  if(!url) return Promise.reject(new Error('Endereço da IA não configurado.'));
  var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  var timer = ctrl ? setTimeout(function(){ ctrl.abort(); }, IA_TIMEOUT_MS) : null;
  return fetch(url, {
    method: 'POST', headers: {'Content-Type': 'application/json'},
    signal: ctrl ? ctrl.signal : undefined,
    body: JSON.stringify({contexto: 'emulti', dados: dadosParaIA(r)})
  }).then(function(res){
    return res.json().catch(function(){ return null; }).then(function(j){
      if(!res.ok || !j || !Array.isArray(j.prioridades)){
        // Mostra o motivo que o serviço devolveu (ex.: cota do Gemini, modelo indisponível).
        var msg = (j && j.error) ? String(j.error) : 'A IA não respondeu agora (HTTP ' + res.status + '). Tente novamente em instantes.';
        if(j && j.detalhe) msg += ' Detalhe: ' + String(j.detalhe);
        throw new Error(msg);
      }
      return j;
    });
  }).then(function(j){
    var lista = [];
    j.prioridades.forEach(function(p){
      var acoes = (p && p.acoes || []).map(String).filter(Boolean);
      if(acoes.length) lista = lista.concat(acoes);
      else if(p && p.motivo) lista.push(String(p.motivo));
    });
    lista = lista.map(function(x){ return x.replace(/^\s*(?:[-•*]\s+|\d+[.)]\s+)/, '').trim(); }).filter(Boolean).slice(0, 8);
    if(!lista.length) throw new Error('A IA não devolveu sugestões. Tente novamente.');
    if(j.resumo && String(j.resumo).length < 400) lista.unshift('**Resumo:** ' + String(j.resumo).trim());
    return lista;
  }).catch(function(e){
    if(e && e.name === 'AbortError') throw new Error('A IA demorou demais para responder. Tente novamente.');
    if(e instanceof TypeError) throw new Error('Não foi possível falar com a IA agora (verifique a conexão).');
    throw e;
  }).then(function(v){ if(timer) clearTimeout(timer); return v; }, function(e){ if(timer) clearTimeout(timer); throw e; });
}

function iaListaHTML(lista){
  return '<p class="rf-sub rf-sub-ia">Sugestões geradas por IA</p>'
    + '<ul class="rf-list rf-list-ia">' + lista.map(function(s){ return '<li>' + iaTextoHTML(s) + '</li>'; }).join('') + '</ul>'
    + '<p class="rf-ia-aviso">Geradas por IA a partir dos números do painel. Revise antes de aplicar.</p>';
}

function pintarIA(box, btn, estado, dados){
  if(estado === 'carregando'){
    box.innerHTML = '<p class="rf-ia-status" role="status"><span class="rf-spin" aria-hidden="true"></span>Analisando os números e montando sugestões…</p>';
  } else if(estado === 'erro'){
    box.innerHTML = '<p class="rf-ia-status rf-ia-erro" role="alert">' + esc(dados) + '</p>';
  } else {
    box.innerHTML = iaListaHTML(dados);
  }
  if(btn){
    btn.disabled = estado === 'carregando';
    btn.querySelector('.rf-ia-btn-t').textContent = estado === 'carregando' ? 'Gerando…' : (estado === 'ok' ? 'Gerar novamente' : 'Gerar sugestões por IA');
  }
}

function aoClicarIA(ev){
  var btn = ev.target && ev.target.closest ? ev.target.closest('[data-rf-ia-btn]') : null;
  if(!btn || btn.disabled) return;
  var tipo = btn.getAttribute('data-rf-ia-btn');
  var r = ctxPorTipo[tipo];
  var card = btn.closest('.risco-faixa');
  var box = card && card.querySelector('[data-rf-ia-box]');
  if(!r || !box) return;
  pintarIA(box, btn, 'carregando');
  chamarIA(r).then(function(lista){
    iaCache[tipo] = {sig: assinatura(r), lista: lista};
    pintarIA(box, btn, 'ok', lista);
  }).catch(function(e){
    pintarIA(box, btn, 'erro', (e && e.message) || 'Não foi possível gerar sugestões agora.');
  });
}

// ---------------------------------------------------------------------
// PDF do card
// ---------------------------------------------------------------------
function aoClicarPDF(ev){
  var btn = ev.target && ev.target.closest ? ev.target.closest('[data-rf-pdf-btn]') : null;
  if(!btn || btn.disabled) return;
  var tipo = btn.getAttribute('data-rf-pdf-btn');
  var r = ctxPorTipo[tipo];
  if(!r) return;
  var rotulo = btn.querySelector('.rf-pdf-btn-t');
  btn.disabled = true;
  if(rotulo) rotulo.textContent = 'Gerando…';
  var cache = iaCache[tipo] && iaCache[tipo].sig === assinatura(r) ? iaCache[tipo].lista : null;
  import('./risco-faixa-pdf.js').then(function(m){
    m.gerarPdfRiscoFaixa(r, {iaLista: cache});
  }).catch(function(e){
    console.error('[PDF risco de faixa]', e);
    alert('Não foi possível gerar o PDF agora. Tente novamente.');
  }).then(function(){
    btn.disabled = false;
    if(rotulo) rotulo.textContent = 'Gerar PDF';
  });
}

if(typeof document !== 'undefined' && !window.__rfIaBound){
  window.__rfIaBound = true;
  document.addEventListener('click', aoClicarIA);
  document.addEventListener('click', aoClicarPDF);
}

// HTML do bloco. Devolve '' quando não há risco.
export function riscoFaixaHTML(tipo, num, den, bands, unidadeValor, detalhe){
  var r = simularRiscoFaixa(tipo, num, den, bands, detalhe);
  if(!r) return '';
  var suf = unidadeValor || '';
  var rows = r.cenarios.map(function(c){
    var txt;
    if(c.n == null){
      txt = '<span class="rf-safe">não derruba a faixa</span>';
    } else {
      txt = '<b>' + fmtInt(c.n) + '</b> ' + c.unidade + (c.pctBase != null ? ' <span class="rf-pct">(' + fmtDec(c.pctBase * 100, 1) + '% da base atual)</span>' : '');
    }
    return '<div class="rf-row"><span class="rf-row-l">' + esc(c.rotulo) + '</span><span class="rf-row-r">' + txt + '</span></div>';
  }).join('');
  var compHtml = '';
  if(r.composicao && r.composicao.length){
    compHtml = '<p class="rf-sub">Já pesam no denominador sem entrar no numerador</p><div class="rf-rows">'
      + r.composicao.map(function(c){
          return '<div class="rf-row"><span class="rf-row-l">' + esc(c.rotulo) + '</span><span class="rf-row-r"><b>' + fmtInt(c.n) + '</b> <span class="rf-pct">(' + fmtDec(c.pctBase * 100, 1) + '% do denominador)</span></span></div>';
        }).join('') + '</div>';
  }
  var sug = r.sugestoes.map(function(s){ return '<li>' + s + '</li>'; }).join('');
  r.bands = bands;
  r.unidadeValor = suf;
  ctxPorTipo[tipo] = r;
  var cache = iaCache[tipo] && iaCache[tipo].sig === assinatura(r) ? iaCache[tipo].lista : null;
  var btnIA = '<button type="button" class="rf-ia-btn" data-rf-ia-btn="' + tipo + '" title="Gera sugestões adicionais com IA, a partir dos números atuais deste indicador">'
    + '<span aria-hidden="true">✨</span> <span class="rf-ia-btn-t">' + (cache ? 'Gerar novamente' : 'Gerar sugestões por IA') + '</span></button>';
  var btnPDF = '<button type="button" class="rf-ia-btn rf-pdf-btn" data-rf-pdf-btn="' + tipo + '" title="Baixa este card em PDF (cenários, como evitar e, se já geradas, as sugestões da IA)">'
    + '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M12 18v-6"/><path d="m9 15 3 3 3-3"/></svg>'
    + ' <span class="rf-pdf-btn-t">Gerar PDF</span></button>';
  return '<div class="card risco-faixa">'
    + '<div class="rf-head"><span class="rf-icon">⚠️</span><div>'
    +   '<h4>Risco de queda de faixa — ' + (tipo === 'm1' ? 'M1' : 'M2') + '</h4>'
    +   '<p>Valor atual <b>' + fmtDec(r.valor, 2) + suf + '</b> (' + esc(r.faixaAtual) + ') está só <b>' + fmtDec(r.margem, 2) + suf + '</b> acima do limite (&gt; ' + fmtDec(r.limite, 2) + suf + '). '
    +   'Se cair, a faixa passa a <b>' + esc(r.faixaAbaixo) + '</b>.</p>'
    + '</div></div>'
    + '<p class="rf-sub">O que derrubaria a faixa (mantido o resto constante)</p>'
    + '<div class="rf-rows">' + rows + '</div>'
    + compHtml
    + '<div class="rf-sub-row"><p class="rf-sub">Como evitar</p><div class="rf-acoes">' + btnIA + btnPDF + '</div></div>'
    + '<ul class="rf-list">' + sug + '</ul>'
    + '<div class="rf-ia" data-rf-ia-box aria-live="polite">' + (cache ? iaListaHTML(cache) : '') + '</div>'
    + '<p class="rf-foot">Simulação aproximada sobre a janela atual de 4 meses; o painel não mede tudo que o cálculo oficial considera (ver Notas metodológicas).</p>'
    + '</div>';
}
