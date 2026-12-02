// ======================================================================
// risco-faixa.js
// Simulação de risco de queda de faixa (M1 e M2).
// Quando o indicador está até MARGEM_RISCO acima do limite inferior da
// sua faixa (ex.: M1 = 2,15 na faixa Bom, que exige > 2,00), simula
// quantas pessoas/ações novas derrubariam a faixa e sugere como evitar.
// Funções puras: não dependem do DOM nem de outros módulos.
// ======================================================================

// Margem (em unidades do indicador) abaixo da qual o alerta aparece.
// M1: atendimentos por pessoa · M2: pontos percentuais.
export var MARGEM_RISCO = { m1: 0.2, m2: 0.2 };
// "Colchão" de segurança sugerido acima do limite da faixa.
export var COLCHAO = { m1: 0.5, m2: 0.5 };

var LIMITE_BUSCA = 200000;

// Mesmo critério de classificação do painel: valor arredondado a 2 casas > limite.
function arred2(v){ return Math.round(v * 100 + 1e-9) / 100; }

function fmtInt(v){ return Number(v).toLocaleString('pt-BR'); }
function fmtDec(v, d){ return Number(v).toLocaleString('pt-BR', {minimumFractionDigits: d, maximumFractionDigits: d}); }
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

    var alvo2 = limite + COLCHAO.m2;
    var conv = menorNQueAtinge(function(n){ return ((num + n) / den) * 100; }, alvo2);
    var novas = menorNQueAtinge(function(n){ return ((num + n) / (den + n)) * 100; }, alvo2);
    var proporcao = Math.ceil(100 / limite);
    res.sugestoes.push('Mantenha a proporção: <b>pelo menos 1 em cada ' + fmtInt(proporcao) + ' ações novas</b> deve ser compartilhada — cada atividade coletiva, atendimento ou reunião específica entra no denominador e não no numerador.');
    if(detalhe.acEsp > 0) res.sugestoes.push('<b>Atividades coletivas específicas</b> (' + fmtInt(detalhe.acEsp) + ' hoje): sempre que houver outro profissional (CNS diferente, ao menos 1 da eMulti), registre-o como secundário — a atividade passa a compartilhada e soma no numerador sem aumentar o denominador. Atividades 04–07 podem ser planejadas já com 2 profissionais.');
    if(detalhe.reunEsp > 0) res.sugestoes.push('<b>Reuniões</b> (cód. 01, 02 e 03) só contam como compartilhadas com o tema <b>Discussão de Caso / PTS</b> (' + fmtInt(detalhe.reunEsp) + ' ainda sem esse tema). Se houve discussão de caso, marque o tema.');
    if(conv != null && conv > 0){
      var cand = (detalhe.acEsp || 0) + (detalhe.reunEsp || 0);
      var t = 'Para ganhar um colchão de ' + fmtDec(COLCHAO.m2, 2) + ' p.p. (chegar a ' + fmtDec(alvo2, 2) + '%), é preciso <b>' + fmtInt(conv) + ' ações a mais contadas como compartilhadas</b>. ';
      t += 'Comece pelas atividades e reuniões marcadas como <b>Específica</b>: na aba M2, na lista <i>Resumo Atividade Coletiva</i>, filtre a coluna <b>AÇÃO M2</b> por Específica e abra <b>Detalhes</b> para ver o motivo; na lista <i>Resumo Reuniões</i>, confira a coluna de temas. ';
      if(cand > 0) t += 'Hoje há ' + fmtInt(cand) + ' (' + fmtInt(detalhe.acEsp || 0) + ' atividades coletivas e ' + fmtInt(detalhe.reunEsp || 0) + ' reuniões) para revisar. ';
      t += 'Em cada uma, confirme se havia outro profissional: se sim, registre-o como secundário (CNS diferente) ou, nas reuniões, marque o tema Discussão de Caso/PTS, e finalize o registro no PEC. <b>Atenção: a correção só é possível em até 24 horas</b>; ao abrir o painel, um aviso mostra o que ainda está no prazo.';
      if(novas != null) t += ' Outra forma de chegar lá: ' + fmtInt(novas) + ' novas ações compartilhadas.';
      res.sugestoes.push(t);
    }
    res.sugestoes.push('Cada <b>atendimento individual</b> novo da eMulti entra como específico, a menos que 2 profissionais (CNS diferentes) o registrem juntos. Se o objetivo é subir o M1, prefira retornos em conjunto: ajudam os dois indicadores.');
    res.sugestoes.push('Se o mesmo profissional registrar a ação como específica e como compartilhada no mesmo dia, prevalece a compartilhada. Registre o 2º profissional no momento da ação e <b>finalize</b> o registro: rascunho e CNS repetido não contam.');
    res.sugestoes.push('Use o <b>Compartilhamento do Cuidado</b> no PEC: soma no numerador e no denominador e hoje não é medido pelo painel.');
    res.sugestoes.push('Atenção à janela: meses antigos com muitas ações compartilhadas saem da janela de 4 meses e puxam o M2 para baixo se não houver reposição.');
  }
  return res;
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
  return '<div class="card risco-faixa">'
    + '<div class="rf-head"><span class="rf-icon">⚠️</span><div>'
    +   '<h4>Risco de queda de faixa — ' + (tipo === 'm1' ? 'M1' : 'M2') + '</h4>'
    +   '<p>Valor atual <b>' + fmtDec(r.valor, 2) + suf + '</b> (' + esc(r.faixaAtual) + ') está só <b>' + fmtDec(r.margem, 2) + suf + '</b> acima do limite (&gt; ' + fmtDec(r.limite, 2) + suf + '). '
    +   'Se cair, a faixa passa a <b>' + esc(r.faixaAbaixo) + '</b>.</p>'
    + '</div></div>'
    + '<p class="rf-sub">O que derrubaria a faixa (mantido o resto constante)</p>'
    + '<div class="rf-rows">' + rows + '</div>'
    + compHtml
    + '<p class="rf-sub">Como evitar</p>'
    + '<ul class="rf-list">' + sug + '</ul>'
    + '<p class="rf-foot">Simulação aproximada sobre a janela atual de 4 meses; o painel não mede tudo que o cálculo oficial considera (ver Notas metodológicas).</p>'
    + '</div>';
}
