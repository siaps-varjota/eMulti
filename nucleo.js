// ======================================================================
// nucleo.js
// Arquivo consolidado a partir dos módulos de js/ (ver MODULOS.md).
// Cada seção "=== módulo: ... ===" corresponde a um arquivo original.
// ======================================================================

import { aplicarMesReferencia } from './app.js';

// ===== módulo: js/nucleo/estado.js =====
// Estado compartilhado entre módulos.
// ES modules não permitem reatribuir uma variável importada; estas 13 variáveis
// eram reatribuídas em mais de um arquivo, então vivem aqui como propriedades.
// Leia/escreva sempre como estadoApp.nome
//   chaves: analisesChartInstances, analisesDataAtual, analisesEquipes, analisesProfissional, analisesProfissionalMs, analisesQuads, currentEquipes, currentRecordId, latestSheets, memoryHistory, officialOverrides, quadsSelecionados, refMonthDates
export const estadoApp = {};

// ===== módulo: js/nucleo/config.js =====
// ======================================================================
// nucleo/config.js
// Planilhas, equipes, estado dos filtros e rótulos de mês
// (módulo gerado a partir do app.js original — ver MODULOS.md)
// ======================================================================


// Só as abas de dados BRUTOS — o painel calcula M1/M2 sozinho a partir
// delas (não lê mais nenhum valor pronto da aba "Indicadores M1 e M2").
// IMPORTANTE: não existem abas separadas por equipe na planilha — os
// nomes abaixo são os nomes REAIS das abas (conferidos direto no rodapé
// do Google Sheets). TOTAL RELATÓRIO AC é uma fonte auxiliar mensal,
// usada apenas no cálculo preliminar quando supera a contagem detalhada.
// O filtro por equipe acontece linha a linha, pela
// coluna "equipe_unidade" de cada aba (ver filtrarLinhasPorEquipe).
var BASE_SHEET_NAMES = [
  "Atendimentos",
  "Participantes Ativ. Coletiva",
  "Resumo Atividade Coletiva",
  "TOTAL RELATÓRIO AC",
  "Resumo Reuniões"
];

// matchKeyword: trecho (sem acento, maiúsculo) que precisa aparecer no
// valor da coluna "equipe_unidade" pra a linha pertencer a esta equipe.
// Ex.: "EMULTI CROATA DOS MARTINS - Croata" e "EMULTI CROATA DOS
// MARTINS" (formatos variam entre abas) casam com "CROATA".
// "EMULTI PEDREIRA" (aba SIAPS-OFICIAL e demais abas) casa com "PEDREIRA".
export var EQUIPES = [
  {key:"centro", label:"EMULTI Centro", suffix:"Centro", matchKeyword:"CENTRO"},
  {key:"croata", label:"EMULTI Croatá", suffix:"Croatá", matchKeyword:"CROATA"},
  {key:"pedreira", label:"EMULTI Pedreira", suffix:"Pedreira", matchKeyword:"PEDREIRA"}
];

// Indicadores de resultado (Composição do numerador, denominador etc.)
// sempre mostram a MÉDIA quando o período combina mais de um mês (ver
// mediaDeMeses) — antes havia um filtro "Tipo de Cálculo" (Soma/Média)
// na tela; foi removido a pedido, então o comportamento agora é fixo
// em "média" (cada mês entra com seu M1/M2 já calculado pela janela
// móvel de JANELA_MESES meses terminando nele, e os meses selecionados
// são combinados pela média dessas janelas — mesma lógica oficial
// usada na Tendência).
export var tipoCalculo = 'media';

export function suffixedName(baseName){
  return baseName + " — " + estadoApp.currentEquipes.map(function(e){ return e.suffix; }).join('+');
}

// Chave das "Listas relacionadas" (abas M1/M2). As listas não seguem o filtro de Equipe do topo
// (estadoApp.listasSheets é montado com TODAS as eMulti), então o nome delas também não pode depender
// da equipe marcada: com uma eMulti só no topo, suffixedName dava "Atendimentos — Centro", que não
// existe em listasSheets ("Atendimentos — Centro+Croatá+Pedreira"), e as listas sumiam.
export function nomeListaRelacionada(baseName){
  return baseName + " — " + EQUIPES.map(function(e){ return e.suffix; }).join('+');
}

// Aba `baseName` de um cache de exibição: listasSheets usa a chave das listas relacionadas;
// latestSheets (filtrado pelo topo), a chave da equipe atual.
export function abaDaFonte(fonte, baseName){
  if(!fonte) return undefined;
  return fonte[fonte === estadoApp.listasSheets ? nomeListaRelacionada(baseName) : suffixedName(baseName)];
}

export function displayListName(name){
  // remove o sufixo " — Centro"/" — Croatá" só pra exibição (o título da
  // equipe já aparece no topo da página). Esse sufixo agora é só uma
  // CHAVE INTERNA de cache (ver wb.Sheets) — não é mais o nome real da
  // aba buscada no Google.
  return name.replace(/ — .+$/, '');
}

export function requiredSheetNames(){
  // Nomes REAIS das abas — sem sufixo de equipe (ver comentário acima
  // de BASE_SHEET_NAMES).
  return BASE_SHEET_NAMES.slice();
}

export function startOfMonth(d){ return new Date(d.getFullYear(), d.getMonth(), 1); }

export function addMonths(d, n){ return new Date(d.getFullYear(), d.getMonth()+n, 1); }

export function monthOptionValue(d){ return d.getFullYear() + "-" + String(d.getMonth()+1).padStart(2,'0'); }

export function monthOptionLabel(d){
  var s = d.toLocaleDateString('pt-BR', {month:'long', year:'numeric'});
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// refMonthDates vazio: usuário está vendo a MÉDIA do quadrimestre
// (nenhum mês específico marcado). Com 1+ meses marcados, mostra o(s)
// mês(es) escolhido(s) — este helper monta o rótulo certo pros dois
// casos (usado nos lugares que exibem "Mês de referência (...)").
export function refMonthLabel(){
  if(!estadoApp.refMonthDates.length) return estadoApp.mediaQuadCompleta ? 'Média do quadrimestre' : 'Média Atual';
  if(estadoApp.refMonthDates.length === 1) return monthOptionLabel(estadoApp.refMonthDates[0]);
  return estadoApp.refMonthDates.map(monthShortLabel).join(' + ');
}

export function monthShortLabel(d){
  var s = d.toLocaleDateString('pt-BR', {month:'short'}).replace('.', '');
  return s.charAt(0).toUpperCase() + s.slice(1) + '/' + String(d.getFullYear()).slice(2);
}

// Janela móvel de 4 meses (JANELA_MESES) TERMINANDO no mês de referência
// informado (ex.: referência = maio → janela = fev a maio, incluindo os
// dois extremos). "refMonth" é sempre o dia 1 do mês.
export function calcularJanelaPeriodo(refMonth){
  var fim = new Date(refMonth.getFullYear(), refMonth.getMonth()+1, 0, 23,59,59,999); // último dia do mês de referência
  var inicioMes = addMonths(refMonth, -(JANELA_MESES-1));
  var inicio = new Date(inicioMes.getFullYear(), inicioMes.getMonth(), 1, 0,0,0,0);
  return {inicio: inicio, fim: fim};
}

// Código que rodava no carregamento (ordem original preservada pelo main.js)
export function init_nucleo_config(){
  // Agora suporta seleção múltipla: quando mais de uma equipe está
  // marcada, as linhas de AMBAS entram no cálculo (resultado combinado/
  // somado das equipes selecionadas). Sempre fica pelo menos 1 marcada.
  estadoApp.currentEquipes = EQUIPES.slice(); // padrão: Todas as equipes
  // Filtro "Equipe - Unidade" do topo (multisseleção sobre a coluna equipe_unidade, igual ao
  // filtro de coluna das listas). Vazio = sem restrição de unidade (só vale a(s) equipe(s)).
  // Só fica preenchido quando a seleção REALMENTE restringe alguma unidade de uma equipe marcada.
  estadoApp.currentUnidades = [];

  // Filtro de Equipe da aba Análises — INDEPENDENTE do filtro global do
  // topo (currentEquipes): mudar um não muda o outro (a pedido). Mesmo
  // visual/comportamento do seletor do topo (single-select + "Todas"),
  // mas filtra client-side em cima do cache bruto (latestRawSheets), sem
  // disparar um novo fetch. Começa igual ao padrão do filtro do topo.
  estadoApp.analisesEquipes = EQUIPES.slice(); // padrão: Todas as equipes

  // Quadrimestre(s) marcados no multisselect da aba Análises (array de
  // {ano, qIndex}). Vazio = comportamento padrão de sempre: histórico
  // COMPLETO, sem restringir por período. 1+ marcados: as análises
  // passam a considerar só as consultas dentro desses quadrimestres.
  estadoApp.analisesQuads = [];

  // Filtro de profissional exclusivo da aba Frequência e Retorno.
  // Vazio = todos; uma chave selecionada = apenas esse profissional.
  estadoApp.analisesProfissional = "";

  estadoApp.analisesProfissionalMs = null;
}

// ===== módulo: js/nucleo/periodos.js =====
// ======================================================================
// nucleo/periodos.js
// Constantes e helpers de período (quadrimestre / mês)
// (módulo gerado a partir do app.js original — ver MODULOS.md)
// ======================================================================


// ID real da planilha (do link "Compartilhar", não do "Publicar na web").
// O link antigo de "Publicar na web" só expunha 1 aba mesmo pedindo xlsx
// (o Google ignorava o parâmetro), o que quebrava o fetch no navegador.
// Agora buscamos cada aba separadamente via endpoint gviz/tq (CSV com
// suporte a CORS de verdade), que funciona para qualquer aba por nome.
// A planilha de dados agora é PRIVADA: o ID dela vive só no Apps Script
// (Codigo.gs, DADOS_SHEET_ID). O painel pede cada aba ao backend com o
// token da sessão (ver fetchSheetCsv) — sem login, não há dados.
// Janela móvel usada SÓ pela aba "Tendência" (mês a mês): cada ponto do
// gráfico é o M1/M2 calculado com uma janela de JANELA_MESES meses
// terminando naquele mês. Mude só este número se quiser 3, 4 ou 6 meses
// de janela.
export var JANELA_MESES = 4;

// ---- Override com dados OFICIAIS (aba "Q2-26" da mesma planilha) ----
// Pra mai/jun/jul de 2026, a Secretaria já tem o resultado oficial do
// SIAPS/Ministério da Saúde (M1 e M2, por equipe e por mês), publicado
// numa aba separada da mesma planilha. Sempre que esses dados oficiais
// existirem pra um mês/equipe/indicador, eles SUBSTITUEM o valor
// calculado pelo painel a partir dos dados brutos (ver
// aplicarOverrideOficial, mais abaixo) — o cálculo próprio continua
// valendo só pros meses/indicadores sem dado oficial disponível.
export var OFFICIAL_SHEET_NAME = "SIAPS-OFICIAL";

// Quantos pontos (meses) mostrar nos gráficos de tendência — cada ponto
// é o M1/M2 daquele mês, já calculado com sua própria janela de
// JANELA_MESES meses terminando naquele mês.
export var TREND_MESES = 16;

// ---- Filtro principal da Visão geral: Quadrimestre + Mês (opcional) ----
// Quadrimestres fixos do ano civil: Q1 Jan–Abr, Q2 Mai–Ago, Q3 Set–Dez.
export var QUAD_LABELS = ['Jan–Abr (Q1)', 'Mai–Ago (Q2)', 'Set–Dez (Q3)'];

function quadrimestreDoMes(d){
  return {ano: d.getFullYear(), qIndex: Math.floor(d.getMonth()/4)};
}

// Chave/rótulo do quadrimestre de um mês, usados pra agrupar os pontos
// do gráfico de Tendência e desenhar a linha de média de cada
// quadrimestre (ver sparkline).
export function quadKeyOfDate(d){
  var q = quadrimestreDoMes(d);
  return q.ano + '-' + q.qIndex;
}

export function quadShortLabel(d){
  var q = quadrimestreDoMes(d);
  var base = QUAD_LABELS[q.qIndex].replace(/\s*\(Q\d\)/, '');
  return base + '/' + String(q.ano).slice(2);
}

// Código curto (Q1/Q2/Q3) usado só dentro do gráfico de tendência, onde
// o espaço é pequeno — o rótulo completo (quadShortLabel) fica só como
// referência textual fora do SVG.
export function quadCode(d){
  return 'Q' + (quadrimestreDoMes(d).qIndex + 1);
}

// Os 4 meses (dia 1 de cada) que compõem um quadrimestre.
function mesesDoQuadrimestre(ano, qIndex){
  var meses = [];
  for(var i=0; i<4; i++){ meses.push(new Date(ano, qIndex*4+i, 1)); }
  return meses;
}

// Só os meses do quadrimestre que já COMEÇARAM (inclui o mês em andamento,
// mesmo que ainda não tenha fechado) — usado pra "Meta do quadrimestre" e
// pra Visão geral não diluir a média do quadrimestre com meses futuros que
// ainda não têm nenhum atendimento/atividade real (o que puxaria o
// resultado pra baixo artificialmente). Assim o resultado do quadrimestre
// acompanha os cards de cada mês exibidos logo abaixo (ex.: em outubro,
// Set+Out). O mês em andamento está incompleto: o resultado dele pode
// subir quando chegarem registros atrasados do PEC. O ritmo médio desses
// meses é usado como PROJEÇÃO pros meses que faltam (ver mediaDeMeses e
// aplicarMesReferencia): matematicamente, preencher os meses futuros com a
// própria média dos meses usados dá o mesmo resultado que simplesmente
// tirar a média só deles — por isso o cálculo abaixo não recalcula nada
// pros meses futuros, só os exclui.
// Se o quadrimestre ainda não começou, usa ao menos o 1º mês pra não ficar
// sem nenhum dado.
function mesesElapsedDoQuadrimestre(ano, qIndex){
  var meses = mesesDoQuadrimestre(ano, qIndex);
  var hoje = new Date();
  var elapsed = meses.filter(function(m){
    var inicioMes = new Date(m.getFullYear(), m.getMonth(), 1, 0,0,0,0);
    return inicioMes <= hoje;
  });
  return elapsed.length ? elapsed : meses.slice(0,1);
}

// ---- Combinação de múltiplos quadrimestres/anos (quadsSelecionados) ----
// Com os filtros "Ano" e "Quadrimestre" agora em multisseleção
// independente, quadsSelecionados pode ter mais de 1 combo {ano,
// qIndex} ao mesmo tempo. As 3 funções abaixo tratam esse conjunto como
// se fosse "um quadrimestre só", pra todo o resto do painel (Visão
// geral, Meta do quadrimestre, Tendência etc.) continuar funcionando
// sem precisar saber quantos combos estão marcados: a união de todos os
// meses envolvidos, ordenada cronologicamente, sem repetir mês (isso
// importa se dois combos compartilharem algum mês, o que não deveria
// acontecer entre quadrimestres distintos, mas evita duplicar de
// qualquer forma).
export function mesesDosQuadsSelecionadosUniao(){
  var vistos = {}, meses = [];
  estadoApp.quadsSelecionados.forEach(function(c){
    mesesDoQuadrimestre(c.ano, c.qIndex).forEach(function(m){
      var v = monthOptionValue(m);
      if(!vistos[v]){ vistos[v] = true; meses.push(m); }
    });
  });
  meses.sort(function(a,b){ return a-b; });
  return meses;
}

export function mesesElapsedDosQuadsSelecionadosUniao(){
  var vistos = {}, meses = [];
  estadoApp.quadsSelecionados.forEach(function(c){
    mesesElapsedDoQuadrimestre(c.ano, c.qIndex).forEach(function(m){
      var v = monthOptionValue(m);
      if(!vistos[v]){ vistos[v] = true; meses.push(m); }
    });
  });
  meses.sort(function(a,b){ return a-b; });
  return meses;
}

// Último mês (dia 1) entre todos os combos marcados — usado como
// "âncora" quando nenhum mês específico está selecionado no filtro de
// Mês (ver anchorMonthDate) e pro cálculo do "quadrimestre anterior"
// (calcularQuadrimestreAnterior).
export function ultimoMesDosQuadsSelecionados(){
  var max = null;
  estadoApp.quadsSelecionados.forEach(function(c){
    var d = new Date(c.ano, c.qIndex*4+3, 1);
    if(!max || d.getTime() > max.getTime()) max = d;
  });
  return max || startOfMonth(new Date());
}

// Rótulo textual combinando todos os combos marcados, ex.: "Set–Dez
// (Q3)/2026" (1 combo) ou "Jan–Abr (Q1)/2025 + Set–Dez (Q3)/2026" (2+
// combos) — usado no texto "Média de …" ao lado dos filtros.
export function labelQuadsSelecionados(){
  return estadoApp.quadsSelecionados.slice()
    .sort(function(a,b){ return (a.ano-b.ano) || (a.qIndex-b.qIndex); })
    .map(function(c){ return QUAD_LABELS[c.qIndex]+'/'+c.ano; })
    .join(' + ');
}

// Período de um único mês (do dia 1 ao último dia do mesmo mês).
export function periodoMesUnico(d){
  var inicio = new Date(d.getFullYear(), d.getMonth(), 1, 0,0,0,0);
  var fim = new Date(d.getFullYear(), d.getMonth()+1, 0, 23,59,59,999);
  return {inicio: inicio, fim: fim};
}

// Um mês é "futuro" (ainda não fechou) quando seu último dia ainda não
// chegou — usado pra marcar, no gráfico de Tendência, os pontos que na
// verdade são projeção (o mês âncora pode ir até o fim do quadrimestre
// selecionado, mesmo que ele ainda não tenha terminado — ver
// anchorMonthDate logo abaixo).
export function isMesFuturo(d){
  var fimMes = new Date(d.getFullYear(), d.getMonth()+1, 0, 23,59,59,999);
  return fimMes > new Date();
}

// Mês "âncora" usado pela aba Tendência: o mais recente dos meses
// escolhidos, se houver algum, ou o último mês do quadrimestre
// selecionado.
export function anchorMonthDate(){
  if(estadoApp.refMonthDates.length) return estadoApp.refMonthDates[estadoApp.refMonthDates.length-1];
  return ultimoMesDosQuadsSelecionados();
}

// Código que rodava no carregamento (ordem original preservada pelo main.js)
export function init_nucleo_periodos(){
  // chave "centro|2026-05|M1" -> {numerador, denominador}
  estadoApp.officialOverrides = {};

  // Quadrimestre(s) selecionado(s): agora os filtros "Ano" e
  // "Quadrimestre" do topo são multisseleção INDEPENDENTES (ver
  // renderAnoQuadSelects, mais abaixo) — quadsSelecionados guarda todo
  // combo {ano, qIndex} resultante do cruzamento das duas seleções (ex.:
  // anos [2025,2026] + quadrimestres [Q1,Q3] marcados = 4 combos). Nunca
  // fica vazio (renderAnoQuadSelects garante isso, do mesmo jeito que
  // currentEquipes sempre tem pelo menos 1 equipe marcada). Quando há
  // mais de 1 combo, os meses de TODOS eles entram como uma união única
  // (ver mesesDosQuadsSelecionadosUniao/mesesElapsedDosQuadsSelecionadosUniao,
  // logo abaixo de mesesElapsedDoQuadrimestre) — mesma ideia da média de
  // vários meses já usada pelo filtro de Mês, só que aplicada aos meses
  // de cada quadrimestre marcado. Começa no quadrimestre que contém o mês
  // atual.
  estadoApp.quadsSelecionados = [quadrimestreDoMes(new Date())];

  // Data(s) escolhida(s) no filtro de Mês. Array vazio = usa a MÉDIA dos
  // meses do(s) quadrimestre(s) selecionado(s). Um ou mais meses
  // marcados: cada mês entra com o SEU PRÓPRIO resultado (já calculado
  // com a janela móvel de JANELA_MESES meses terminando nele — ver
  // calcularJanelaPeriodo) e, havendo mais de um, os resultados são
  // combinados pela média (mesma lógica já usada pra média do
  // quadrimestre, ver mediaDeMeses).
  // PADRÃO: começa SEM nenhum mês marcado (placeholder "Média do
  // quadrimestre"); o usuário escolhe o(s) mês(es) se quiser.
  estadoApp.refMonthDates = [];
  // true = opção "Média do quadrimestre" do filtro de Mês: média dos 4 meses do quadrimestre, mesmo os que ainda
  // não transcorreram. false (e nenhum mês marcado) = "Média Atual": só os meses que já começaram.
  estadoApp.mediaQuadCompleta = false;
}

// ===== módulo: js/indicadores/calculo.js =====
// ======================================================================
// indicadores/calculo.js
// Cálculo dos indicadores M1 / M2 do período
// (módulo gerado a partir do app.js original — ver MODULOS.md)
// ======================================================================


// ---------- "Total de Profissionais da EMulti" (coluna virtual) ----------
// Coluna calculada aqui (não existe na planilha de origem de "Participantes
// Ativ. Coletiva"): nº de profissionais DISTINTOS da eMulti (cadastrados na
// aba PROFISSIONAIS) entre "Responsavel Atividade" + "Profissional 1..5" da
// linha. Se a planilha um dia trouxer uma coluna real com esse nome, ela
// tem prioridade. É a mesma fonte usada no M2 e nas listas exibidas (aba
// Participantes Ativ. Coletiva e Resumo Atividade Coletiva).
export var TOTAL_PROF_EMULTI_HEADER = "Total de Profissionais da EMulti";

// Acha a coluna "Total de Profissionais da EMulti" mesmo com variações de
// grafia (a planilha tem "Profissionails" com erro de digitação): primeiro
// pelos apelidos conhecidos, depois por um cabeçalho que contenha
// "total" + "profission" + "emulti".
export function colTotalProfEmulti(headerRow){
  var i = colIndex(headerRow, "total_prof_emulti");
  if(i >= 0) return i;
  for(var j=0;j<headerRow.length;j++){
    var h = normalizeText(headerRow[j]);
    if(h.indexOf("TOTAL") !== -1 && h.indexOf("PROFISSION") !== -1 && h.indexOf("EMULTI") !== -1) return j;
  }
  return -1;
}

export function criarCalculadoraTotalProfEmulti(partHeader){
  var iReal = colTotalProfEmulti(partHeader);
  var profCols = [colRespParticipantes(partHeader)].concat(
      colsProfissionalNumeradas(partHeader)
    )
    .filter(function(i){ return i >= 0; });
  var podeVirtual = profissionaisRoster.length > 0 && profCols.length > 0;
  var filtroResp = criarFiltroResponsavelEmulti(partHeader);
  return {
    disponivel: iReal >= 0 || podeVirtual,
    calcular: function(r){
      // Nenhum profissional da eMulti da linha (responsável ou secundário): não conta (total 0).
      if(!filtroResp.ok(r)) return 0;
      if(iReal >= 0 && String(r[iReal]===undefined||r[iReal]===null?"":r[iReal]).trim() !== "") return toInt(r[iReal]);
      var vistos = {}, n = 0;
      for(var i=0;i<profCols.length;i++){
        var nomeP = r[profCols[i]];
        if(!nomeP || !nomeEhDaEmulti(nomeP)) continue;
        var k = normalizarNomeProf(nomeP);
        if(vistos[k]) continue;
        vistos[k] = true; n++;
      }
      return n;
    }
  };
}

// Distância de edição (Levenshtein) entre dois textos curtos.
function distanciaEdicao(a, b){
  if(a === b) return 0;
  var prev = [], cur = [], i, j;
  for(j=0;j<=b.length;j++) prev[j] = j;
  for(i=1;i<=a.length;i++){
    cur = [i];
    for(j=1;j<=b.length;j++){
      cur[j] = Math.min(prev[j]+1, cur[j-1]+1, prev[j-1] + (a.charAt(i-1) === b.charAt(j-1) ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

// Aviso no console: nomes das colunas de profissional de Participantes
// Ativ. Coletiva que NÃO batem com a aba PROFISSIONAIS mas são muito
// parecidos com algum nome de lá (provável erro de digitação/grafia) — nesse
// caso a pessoa não é contada como da eMulti. Nomes sem parecido são só
// profissionais de fora da eMulti (esperado) e não geram aviso.
export function avisarNomesProfissionaisSemMatch(partRows){
  if(!partRows || partRows.length < 2 || !profissionaisRoster.length) return;
  var partHeader = partRows[0];
  var cols = [colRespParticipantes(partHeader)].concat(
      colsProfissionalNumeradas(partHeader)
    ).filter(function(i){ return i >= 0; });
  var roster = [], vistosRoster = {};
  profissionaisRoster.forEach(function(p){
    var k = normalizarNomeProf(p.nome);
    if(k && !vistosRoster[k]){ vistosRoster[k] = true; roster.push({k:k, nome:p.nome}); }
  });
  var vistos = {}, suspeitos = [];
  partRows.slice(1).forEach(function(r){
    cols.forEach(function(ci){
      var nome = String(r[ci]===undefined||r[ci]===null ? "" : r[ci]).trim();
      var k = normalizarNomeProf(nome);
      if(!k || vistos[k]) return;
      vistos[k] = true;
      if(vistosRoster[k]) return;
      for(var i=0;i<roster.length;i++){
        if(distanciaEdicao(k, roster[i].k) <= 2){ suspeitos.push('"'+nome+'" ~ "'+roster[i].nome+'"'); break; }
      }
    });
  });
  if(suspeitos.length){
    console.warn('[Participantes Ativ. Coletiva] '+suspeitos.length+' nome(s) quase iguais a profissionais da aba PROFISSIONAIS, mas NÃO reconhecidos como da eMulti (conferir grafia):\n - '+suspeitos.join('\n - '));
  }
}

// Liga cada linha de "Resumo Atividade Coletiva" às linhas de
// "Participantes Ativ. Coletiva". Se as duas abas têm coluna de ID da
// atividade, liga por ID; senão, pela combinação data + equipe +
// responsável (+ tipo de atividade, quando as duas abas têm). Devolve
// {total(linhaDoResumo) -> número | undefined, modo} ou null.
// REGRA DE ENTRADA de uma atividade coletiva (linha do Resumo Atividade Coletiva) na eMulti.
//  - total de profissionais da eMulti conhecido (ligação com Participantes): entra se >= 1;
//  - total desconhecido (sem ligação / vazio): só entra se a PRÓPRIA equipe da linha é eMulti.
//    Atividade de OUTRA equipe (ESB, ACS…) sem como confirmar participação de profissional da
//    eMulti NÃO entra — nem na lista, nem na contagem/cálculo.
// equipeCelula = texto da coluna "Equipe - Unidade" da linha (null = aba sem essa coluna: sem
// como distinguir a equipe, mantém o comportamento antigo e deixa entrar).
export function linhaEntraNaEmulti(total, equipeCelula){
  var n = (total === undefined || total === null || String(total).trim() === '') ? undefined : Number(total);
  if(n !== undefined && !isNaN(n)) return n >= 1;
  if(equipeCelula === null || equipeCelula === undefined) return true;
  return normalizeText(equipeCelula).indexOf("EMULTI") !== -1;
}

// A ligação depende só das linhas de Participantes, do cabeçalho do Resumo e do cadastro
// de profissionais; o mesmo resultado é pedido dezenas de vezes por recálculo (cada mês,
// janela e ponto da tendência). Guarda por identidade desses objetos: troca de equipe,
// nova leitura da planilha ou novo cadastro geram arrays novos e invalidam sozinhos.
var ligacaoCache = new WeakMap();
export function criarLigacaoAtividades(partRows, racHeader, todasPartRows){
  if(!partRows || !partRows.length) return null;
  var lista = ligacaoCache.get(partRows);
  if(!lista){ lista = []; ligacaoCache.set(partRows, lista); }
  for(var ci=0; ci<lista.length; ci++){
    var c = lista[ci];
    if(c.rac === racHeader && c.todas === todasPartRows && c.roster === profissionaisRoster) return c.res;
  }
  var res = criarLigacaoAtividadesSemCache(partRows, racHeader, todasPartRows);
  lista.push({rac: racHeader, todas: todasPartRows, roster: profissionaisRoster, res: res});
  if(lista.length > 8) lista.shift();
  return res;
}
function criarLigacaoAtividadesSemCache(partRows, racHeader, todasPartRows){
  var partHeader = partRows[0];
  var calc = criarCalculadoraTotalProfEmulti(partHeader);
  if(!calc.disponivel) return null;
  function eqKey(v){
    var t = normalizeText(v);
    for(var i=0;i<EQUIPES.length;i++){ if(t.indexOf(EQUIPES[i].matchKeyword) !== -1) return EQUIPES[i].key; }
    return t.trim();
  }
  function dataKey(v){
    var d = parseBRDate(v);
    return d ? (d.getFullYear()+"-"+d.getMonth()+"-"+d.getDate()) : String(v||"").trim();
  }
  var idP = colIndex(partHeader, "id_atividade"), idR = colIndex(racHeader, "id_atividade");
  function qtdKey(v){ var n = parseInt(String(v==null?"":v).replace(/\D+/g,""), 10); return isNaN(n) ? "" : String(n); }
  function limpa(v){ return normalizeText(limparNomeResponsavel(v)).replace(/\s+/g," ").trim(); }
  // Em quais eMulti a atividade aparece na planilha (uma linha por eMulti), olhando Participantes
  // SEM filtro de equipe (todasPartRows). Chave sem equipe: ID da atividade, ou data+responsável+tipo.
  var origemEq = (todasPartRows && todasPartRows.length > 1) ? todasPartRows : partRows;
  var oH = origemEq[0] || [];
  var oId = colIndex(oH, "id_atividade"), oD = colIndex(oH, "data"), oR = colIndex(oH, "responsavel"), oT = colIndex(oH, "tipo_atividade");
  var oE = colIndex(oH, "equipe_unidade"); if(oE < 0) oE = equipeColIndex(oH);
  var oQ = colIndex(oH, "qtd_participantes_atividade");
  // Sem ID, o Nº de participantes ajuda a separar atividades do MESMO responsável no MESMO dia
  // (ex.: três educações em saúde num dia, com turmas diferentes).
  function chaveSemEquipe(id, d, resp, tipo, qtd){
    id = String(id||"").trim();
    return id ? "id:"+id : "dr:"+[dataKey(d), limpa(resp), limpa(tipo), qtdKey(qtd)].join("|");
  }
  var equipesPorAtividade = {};
  if(oE >= 0){
    origemEq.slice(1).forEach(function(r){
      var args = [oId>=0 ? r[oId] : "", oD>=0 ? r[oD] : "", oR>=0 ? r[oR] : "", oT>=0 ? r[oT] : ""];
      [chaveSemEquipe.apply(null, args.concat([oQ>=0 ? r[oQ] : ""])), chaveSemEquipe.apply(null, args.concat([""]))].forEach(function(k){
        (equipesPorAtividade[k] = equipesPorAtividade[k] || {})[eqKey(r[oE])] = true;
      });
    });
  }
  var rcId = colIndex(racHeader, "id_atividade"), rcD = colIndex(racHeader, "data"), rcR = colIndex(racHeader, "responsavel"), rcT = colIndex(racHeader, "tipo_atividade");
  var rcQ = colIndex(racHeader, "qtd_participantes");
  var rcE = colIndex(racHeader, "equipe_unidade"); if(rcE < 0) rcE = equipeColIndex(racHeader);
  function equipesDaAtividadeRac(racRow){
    var args = [rcId>=0 ? racRow[rcId] : "", rcD>=0 ? racRow[rcD] : "", rcR>=0 ? racRow[rcR] : "", rcT>=0 ? racRow[rcT] : ""];
    var k = chaveSemEquipe.apply(null, args.concat([rcQ>=0 ? racRow[rcQ] : ""]));
    if(!equipesPorAtividade[k]) k = chaveSemEquipe.apply(null, args.concat([""]));
    var t = Object.assign({}, equipesPorAtividade[k] || {});
    if(rcE >= 0) t[eqKey(racRow[rcE])] = true;
    return t;
  }
  // Cada "nível" é uma forma de ligar Resumo -> Participantes, da mais
  // precisa pra mais frouxa. O primeiro nível que achar a atividade vence.
  var niveis = [];
  if(idP >= 0 && idR >= 0){
    niveis.push({nome:"id",
      kp:function(r){ return String(r[idP]||"").trim(); },
      kr:function(r){ return String(r[idR]||"").trim(); }});
  }
  var dP = colIndex(partHeader,"data"), dR = colIndex(racHeader,"data");
  var eP = colIndex(partHeader,"equipe_unidade"); if(eP<0) eP = equipeColIndex(partHeader);
  var eR = colIndex(racHeader,"equipe_unidade"); if(eR<0) eR = equipeColIndex(racHeader);
  var rP = colIndex(partHeader,"responsavel"), rR = colIndex(racHeader,"responsavel");
  var tP = colIndex(partHeader,"tipo_atividade"), tR = colIndex(racHeader,"tipo_atividade");
  var qP = colIndex(partHeader,"qtd_participantes_atividade"), qR = colIndex(racHeader,"qtd_participantes");
  if(dP>=0 && dR>=0 && rP>=0 && rR>=0){
    // Sem ID: o MESMO responsável pode ter várias atividades no MESMO dia, com pessoas
    // diferentes. O Nº de participantes separa a maioria delas; só se nenhuma bater é que
    // cai na chave sem ele (que junta as atividades do dia).
    if(eP>=0 && eR>=0 && tP>=0 && tR>=0 && qP>=0 && qR>=0){
      niveis.push({nome:"data+equipe+responsavel+tipo+qtd_participantes",
        kp:function(r){ var q = qtdKey(r[qP]); return q ? [dataKey(r[dP]), eqKey(r[eP]), limpa(r[rP]), limpa(r[tP]), q].join("|") : ""; },
        kr:function(r){ var q = qtdKey(r[qR]); return q ? [dataKey(r[dR]), eqKey(r[eR]), limpa(r[rR]), limpa(r[tR]), q].join("|") : ""; }});
    }
    if(eP>=0 && eR>=0 && tP>=0 && tR>=0){
      niveis.push({nome:"data+equipe+responsavel+tipo",
        kp:function(r){ return [dataKey(r[dP]), eqKey(r[eP]), limpa(r[rP]), limpa(r[tP])].join("|"); },
        kr:function(r){ return [dataKey(r[dR]), eqKey(r[eR]), limpa(r[rR]), limpa(r[tR])].join("|"); }});
    }
    if(eP>=0 && eR>=0){
      niveis.push({nome:"data+equipe+responsavel",
        kp:function(r){ return [dataKey(r[dP]), eqKey(r[eP]), limpa(r[rP])].join("|"); },
        kr:function(r){ return [dataKey(r[dR]), eqKey(r[eR]), limpa(r[rR])].join("|"); }});
    }
    niveis.push({nome:"data+responsavel",
      kp:function(r){ return [dataKey(r[dP]), limpa(r[rP])].join("|"); },
      kr:function(r){ return [dataKey(r[dR]), limpa(r[rR])].join("|"); }});
  }
  if(!niveis.length) return null;
  // Colunas de profissional da linha de Participantes (Responsável +
  // Profissional 1..5) — usadas pra listar os NOMES da atividade.
  var iRespLig = colRespParticipantes(partHeader);
  var colsProfLig = [iRespLig].concat(
      colsProfissionalNumeradas(partHeader)
    ).filter(function(i){ return i >= 0; });
  // Equipe de cada profissional envolvido (coluna "equipe profissional N", texto do INE no PEC,
  // ex.: "ESF VILA NAIARA - 0001538691"); planilhas antigas não têm essas colunas.
  var equipeDaColProf = {};
  colsProfissionalNumeradas(partHeader).forEach(function(ip){
    var n = String(partHeader[ip]).replace(/\D+/g, "");
    var ie = colIndex(partHeader, "equipe profissional "+n);
    if(ie >= 0) equipeDaColProf[ip] = ie;
  });
  function profissionaisDaLinha(r, equipesAtiv){
    var vistos = {}, lista = [];
    colsProfLig.forEach(function(ci){
      var nome = String(r[ci]===undefined||r[ci]===null ? "" : r[ci]).trim();
      if(!nome) return;
      var k = normalizarNomeProf(nome);
      if(vistos[k]){
        if(ci === iRespLig) vistos[k].responsavel = true;
        return;
      }
      // eMulti do profissional NESTA atividade: as do cadastro que também aparecem na atividade
      // (Resumo/Participantes têm uma linha por eMulti). Se nenhuma bater, usa o cadastro.
      var eqsCad = EQUIPES.filter(function(eq){ return nomeEhDaEmultiDasEquipes(nome, [eq]); });
      var eqsAtiv = equipesAtiv ? eqsCad.filter(function(eq){ return equipesAtiv[eq.key]; }) : [];
      var ie = equipeDaColProf[ci];
      vistos[k] = {nome:limparNomeResponsavel(nome), responsavel:(ci === iRespLig), emulti:nomeEhDaEmulti(nome),
        equipes:(eqsAtiv.length ? eqsAtiv : eqsCad).map(function(eq){ return eq.suffix; }),
        equipeTexto:(ie !== undefined ? String(r[ie]===undefined||r[ie]===null ? "" : r[ie]).trim() : "")};
      lista.push(vistos[k]);
    });
    // Responsável primeiro, depois os demais na ordem das colunas.
    lista.sort(function(a,b){ return (b.responsavel?1:0) - (a.responsavel?1:0); });
    return lista;
  }
  // Total de profissionais da eMulti da linha, contado pelos NOMES (Responsável +
  // Profissional 1..5 que estão na aba PROFISSIONAIS) — é exatamente o que o modal
  // "Detalhes" mostra. Assim a lista nunca diverge do modal: se nenhum nome é da
  // eMulti, o total é 0 e a atividade sai de "Resumo Atividade Coletiva", mesmo que
  // a planilha traga um número maior numa coluna própria. Sem roster/colunas de nome,
  // cai no cálculo antigo.
  var contarPorNomes = (profissionaisRoster.length > 0 && colsProfLig.length > 0);
  var filtroRespLig = criarFiltroResponsavelEmulti(partHeader);
  function totalEmultiDaLinha(r){
    if(!contarPorNomes) return calc.calcular(r);
    // Nenhum profissional da eMulti da linha (responsável ou secundário): excluída (total 0).
    if(!filtroRespLig.ok(r)) return 0;
    var vistos = {}, n = 0;
    colsProfLig.forEach(function(ci){
      var nome = String(r[ci]===undefined||r[ci]===null ? "" : r[ci]).trim();
      if(!nome || !nomeEhDaEmulti(nome)) return;
      var k = normalizarNomeProf(nome);
      if(vistos[k]) return;
      vistos[k] = true; n++;
    });
    return n;
  }
  niveis.forEach(function(nv){
    nv.mapa = {};
    nv.linhaMax = {};
    partRows.slice(1).forEach(function(r){
      var k = nv.kp(r);
      if(!k || /^\|+$/.test(k)) return;
      var v = totalEmultiDaLinha(r);
      if(!nv.mapa.hasOwnProperty(k) || v > nv.mapa[k]){ nv.mapa[k] = v; nv.linhaMax[k] = r; }
    });
  });
  return {
    modo: niveis.map(function(n){ return n.nome; }).join(" > "),
    total: function(racRow){
      for(var i=0;i<niveis.length;i++){
        var k = niveis[i].kr(racRow);
        if(k && niveis[i].mapa.hasOwnProperty(k)) return niveis[i].mapa[k];
      }
      return undefined;
    },
    // Nomes dos profissionais da atividade (da mesma linha de Participantes
    // que deu o total acima), ou undefined se não houver ligação.
    profissionais: function(racRow){
      for(var i=0;i<niveis.length;i++){
        var k = niveis[i].kr(racRow);
        if(k && niveis[i].linhaMax.hasOwnProperty(k)) return profissionaisDaLinha(niveis[i].linhaMax[k], equipesDaAtividadeRac(racRow));
      }
      return undefined;
    }
  };
}

// Motor de cálculo: recebe o "workbook" (abas já em formato de matriz de
// linhas) e o período {inicio, fim} (objetos Date) e calcula M1, M2 e o
// Desempenho quadrimestral direto dos dados brutos — replica a lógica do
// extrair_esus_unificado.py (_calcular_indicadores_m1_m2), mas já
// filtrando pela janela móvel de 4 meses.
export function calcularIndicadoresDoPeriodo(wb, periodo){
  function rowsOf(baseName){
    var ws = wb.Sheets[suffixedName(baseName)];
    return ws ? sheetToRows(ws) : [];
  }

  // nomeEhDaEmulti (checa se o nome está na aba PROFISSIONAIS) é uma
  // função global agora — ver declaração perto de profissionaisRoster —
  // usada aqui pro filtro de "Atendimentos individuais" e de
  // "Participações coletivas" (M1) logo abaixo, e também em
  // pessoasAtendidasParaMeses pra ordenar a coluna "Profissional".

  // ---------- Atendimentos ----------
  var atRows = rowsOf("Atendimentos");
  var atHeader = atRows[0] || [];
  var iData = colIndex(atHeader, "data_hora");
  var iNome = colIndex(atHeader, "nome");
  // Coluna do profissional que realizou o atendimento — usada pra só
  // contar como "Atendimento individual" (M1) quando esse profissional
  // está cadastrado na aba PROFISSIONAIS como sendo da eMulti. Mesma
  // regra de segurança do filtro de Participações coletivas abaixo: se
  // o roster ainda não carregou (vazio) ou a coluna "profissional" não
  // foi encontrada, o filtro fica DESLIGADO (conta tudo, comportamento
  // antigo) em vez de zerar o M1 silenciosamente.
  var iAtProf = colIndex(atHeader, "profissional");
  var filtroProfEmultiAtendAtivo = profissionaisRoster.length > 0 && iAtProf >= 0;
  if(!filtroProfEmultiAtendAtivo){
    console.warn('[Atendimentos] filtro de profissional eMulti desativado (roster PROFISSIONAIS vazio ou coluna "profissional" não encontrada no cabeçalho) — contando todos os atendimentos do período, sem checar profissional. cabeçalho real:', atHeader,
      '| iAtProf='+iAtProf, '| profissionaisRoster.length='+profissionaisRoster.length);
  }
  var atFiltradas = atRows.slice(1).filter(function(r){
    var nome = String(r[iNome]||"").trim();
    if(!nome || !withinPeriod(parseBRDate(r[iData]), periodo.inicio, periodo.fim)) return false;
    if(filtroProfEmultiAtendAtivo && !nomeEhDaEmulti(r[iAtProf])) return false;
    return true;
  });
  var atendimentosIndividuais = atFiltradas.length;

  // ---- Atendimentos individuais: específicos x compartilhados (M2) ----
  // NT 44/2026: compartilhado = atendimento registrado por 2+ profissionais
  // diferentes (CNS diferentes), com pelo menos 1 da eMulti. Esta extração
  // não traz os profissionais secundários do atendimento, e "mesma pessoa
  // atendida no mesmo dia por profissionais diferentes" NÃO comprova um
  // atendimento conjunto — por isso não se infere compartilhamento aqui:
  // todo atendimento individual da eMulti entra no denominador como
  // específico e nenhum entra no numerador do M2. (O M1 continua usando
  // atendimentosIndividuais, todas as linhas.)
  var atendimentosEspecificos = atFiltradas.length;
  var atendimentosCompartilhados = 0;

  // ---------- Participantes Ativ. Coletiva ----------
  var partRows = rowsOf("Participantes Ativ. Coletiva");
  var partHeader = partRows[0] || [];
  var iPData = colIndex(partHeader, "data");
  var iPNome = colIndex(partHeader, "participante");
  // Colunas de profissional da atividade (Responsavel Atividade +
  // Profissional 1 a 5) — usadas pra só contar a "Participação
  // coletiva" (M1) quando pelo menos um desses profissionais está
  // cadastrado na aba PROFISSIONAIS como sendo da eMulti. Sem isso, o
  // numerador do M1 contaria participações coletivas conduzidas só por
  // profissionais de fora da eMulti (outros programas/equipes).
  var iPResp = colRespParticipantes(partHeader);
  var iPProfCols = [iPResp].concat(colsProfissionalNumeradas(partHeader)).filter(function(i){ return i>=0; });
  // Se o roster ainda não carregou (vazio) ou nenhuma das colunas de
  // profissional foi encontrada no cabeçalho real da aba, o filtro fica
  // DESLIGADO (conta todas as participações, comportamento antigo) em
  // vez de zerar tudo silenciosamente — avisa no console pra facilitar
  // diagnóstico.
  var filtroProfEmultiAtivo = profissionaisRoster.length > 0 && iPProfCols.length > 0;
  if(!filtroProfEmultiAtivo){
    console.warn('[Participantes Ativ. Coletiva] filtro de profissional eMulti desativado (roster PROFISSIONAIS vazio ou colunas "Responsavel Atividade"/"Profissional 1..5" não encontradas no cabeçalho) — contando todas as participações coletivas do período, sem checar profissional. cabeçalho real:', partHeader,
      '| iPProfCols='+JSON.stringify(iPProfCols), '| profissionaisRoster.length='+profissionaisRoster.length);
  }
  // Conta quando algum profissional da atividade (responsável OU secundário) é da eMulti da
  // linha. Ver criarFiltroResponsavelEmulti e expandirColetivasPorEmulti.
  var filtroRespM1 = criarFiltroResponsavelEmulti(partHeader);
  function linhaTemProfissionalEmulti(r){
    if(filtroRespM1.ativo) return filtroRespM1.ok(r);
    for(var i=0;i<iPProfCols.length;i++){
      if(nomeEhDaEmulti(r[iPProfCols[i]])) return true;
    }
    return false;
  }
  var partFiltradas = partRows.slice(1).filter(function(r){
    var nome = String(r[iPNome]||"").trim();
    if(!nome || nome.indexOf("(sem lista nominal") === 0) return false;
    if(!withinPeriod(parseBRDate(r[iPData]), periodo.inicio, periodo.fim)) return false;
    if(filtroProfEmultiAtivo && !linhaTemProfissionalEmulti(r)) return false;
    return true;
  });
  var participacoesColetivas = partFiltradas.length;

  // ---------- M1: numerador/denominador ----------
  var numeradorM1 = atendimentosIndividuais + participacoesColetivas;
  var pessoasSet = {}; // nome em maiúsculas -> {at, part}
  atFiltradas.forEach(function(r){
    var chave = String(r[iNome]).trim().toUpperCase();
    if(!pessoasSet[chave]) pessoasSet[chave] = {nome:String(r[iNome]).trim(), at:0, part:0};
    pessoasSet[chave].at++;
  });
  partFiltradas.forEach(function(r){
    var chave = String(r[iPNome]).trim().toUpperCase();
    if(!pessoasSet[chave]) pessoasSet[chave] = {nome:String(r[iPNome]).trim(), at:0, part:0};
    pessoasSet[chave].part++;
  });
  var pessoasLista = Object.keys(pessoasSet).map(function(k){ return pessoasSet[k]; })
    .sort(function(a,b){ return a.nome.localeCompare(b.nome,'pt-BR'); });
  var denominadorM1 = pessoasLista.length;
  var m1 = denominadorM1 ? (numeradorM1/denominadorM1) : null;
  var classificacaoM1 = classificarM1(m1);

  // ---------- Resumo Atividade Coletiva ----------
  var racRows = rowsOf("Resumo Atividade Coletiva");
  var racHeader = racRows[0] || [];
  var iRacData = colIndex(racHeader, "data");
  var iRacTipo = colIndex(racHeader, "tipo_atividade");
  var iRacTotalProf = colIndex(racHeader, "qtd_total_profissionais");
  var iRacProfEnv = colIndex(racHeader, "qtd_profissionais_envolvidos");
  // Nenhum tipo de atividade é excluído aqui — qualquer atividade desta
  // aba (junto com Participantes Ativ. Coletiva) conta como "Atividade
  // Coletiva Compartilhada" pra M2, desde que bata os critérios de
  // profissionais abaixo. A restrição de tipo só se aplica a reuniões
  // (aba Resumo Reuniões — ver TIPOS_REUNIAO_COMPARTILHADA mais abaixo).
  // "Total de Profissionais da EMulti": passa a vir da aba Participantes
  // Ativ. Coletiva, ligada ao Resumo por ID da atividade (ou, sem ID, por
  // data + equipe + responsável + tipo) — ver criarLigacaoAtividades.
  // Calculado ANTES do filtro abaixo porque a regra de entrada precisa dele.
  var ligacaoAtiv = criarLigacaoAtividades(partRows, racHeader);
  // REGRA DE ENTRADA da atividade coletiva na eMulti (vale para o
  // denominador do M2 e para a tabela "Resumo Atividade Coletiva"):
  //  - responsável da eMulti, sem outro profissional  -> ESPECÍFICA
  //  - responsável da eMulti, com outro profissional  -> COMPARTILHADA
  //  - responsável FORA da eMulti, com 1+ profissional da eMulti -> COMPARTILHADA
  //  - responsável FORA da eMulti, sem nenhum da eMulti (com ou sem outros
  //    profissionais) -> NÃO ENTRA na eMulti.
  //  - linha de OUTRA equipe (que não é eMulti) sem como confirmar profissional da eMulti
  //    (sem ligação com Participantes) -> NÃO ENTRA (ver linhaEntraNaEmulti).
  // "Total de Profissionais da EMulti" já conta responsável + envolvidos
  // da eMulti, então 0 significa "ninguém da eMulti na atividade" = não entra.
  // Sem ligação com Participantes (total indefinido): atividade da própria eMulti é mantida;
  // atividade de outra equipe não entra.
  var iRacEquipe = equipeColIndex(racHeader);
  var iRacResp = colIndex(racHeader, "responsavel");
  function atividadeEntraNaEmulti(r){
    var totalEmultiPart = ligacaoAtiv ? ligacaoAtiv.total(r) : undefined;
    // Sem ligação com Participantes: confere o responsável na própria linha do Resumo.
    if(totalEmultiPart === undefined && profissionaisRoster.length > 0 && iRacResp >= 0
       && String(r[iRacResp]||"").trim() !== ""
       && !responsavelEhDaEmultiDaLinha(r[iRacResp], iRacEquipe >= 0 ? r[iRacEquipe] : null)) return false;
    return linhaEntraNaEmulti(totalEmultiPart, iRacEquipe >= 0 ? r[iRacEquipe] : null);
  }
  var racFiltradas = racRows.slice(1).filter(function(r){
    return withinPeriod(parseBRDate(r[iRacData]), periodo.inicio, periodo.fim)
      && atividadeEntraNaEmulti(r);
  });
  if(!ligacaoAtiv){
    console.warn('[Participantes Ativ. Coletiva] não foi possível ligar "Total de Profissionais da EMulti" ao Resumo Atividade Coletiva — usando a coluna da própria aba Resumo. cabeçalho Resumo:', racHeader, '| cabeçalho Participantes:', partHeader);
  }
  // Se NENHUMA das duas colunas de profissionais for encontrada, o
  // painel não tem como saber quantos profissionais participaram de
  // cada atividade — "totalProf" abaixo sempre vira 1 e NENHUMA
  // atividade jamais é contada como compartilhada (sintoma: "Ativ.
  // coletivas compartilhadas" sempre 0, em qualquer período/mês).
  // Avisa no console com o cabeçalho real da aba pra facilitar achar o
  // nome exato da coluna na planilha.
  if(iRacTotalProf < 0 && iRacProfEnv < 0){
    console.warn('[Resumo Atividade Coletiva] nenhuma coluna de profissionais encontrada — cabeçalho real da aba:', racHeader,
      '| esperado "qtd_total_profissionais" ou "qtd_profissionais_envolvidos" (ou variações próximas)',
      '| iRacTotalProf='+iRacTotalProf, 'iRacProfEnv='+iRacProfEnv);
  }
  // ---------- TOTAL RELATÓRIO AC (janela móvel já consolidada) ----------
  // A tabela TOTAL RELATÓRIO AC já traz, em cada linha mensal, o total
  // correspondente à janela móvel de 4 meses terminada naquele mês.
  // Portanto, não se deve somar as linhas que caem dentro do período.
  // Selecionamos apenas o mês âncora DESTE período e filtramos as
  // equipes escolhidas; o valor só substitui a contagem detalhada
  // quando for maior.
  // IMPORTANTE: o mês-âncora aqui é o do PERÍODO recebido por esta
  // chamada (periodo.fim) — não o anchorMonthDate() global da seleção
  // do painel. Os pontos que chamam esta função sempre passam um
  // período cujo fim já cai no mês certo pra essa chamada específica:
  // - calcularJanelaComOverride(wb, refMonth) → calcularJanelaPeriodo
  //   termina no último dia de refMonth;
  // - os loops de resultadosMensais/resultadosJanela e a série de
  //   Tendência (calcularSerieTendencia) chamam isso uma vez por mês,
  //   cada vez com o refMonth/periodo daquele mês específico.
  // Usar o anchorMonthDate() global aqui faria o mesmo valor da AC se
  // repetir em todos os meses de uma série (ex.: gráfico de Tendência),
  // em vez de trazer o dado mês a mês como pedido.
  var acRows = rowsOf("TOTAL RELATÓRIO AC");
  var acHeader = acRows[0] || [];
  var iAcEquipe = colIndex(acHeader, "equipe");
  var iAcTotal = colIndex(acHeader, "total_de_atividades_coletivas");
  var iAcMesAno = colIndex(acHeader, "mes/ano");
  if(iAcEquipe < 0){ iAcEquipe = equipeColIndex(acHeader); }
  if(iAcTotal < 0){ iAcTotal = colIndex(acHeader, "total de atividades coletivas"); }
  if(iAcMesAno < 0){ iAcMesAno = colIndex(acHeader, "mes_ano"); }
  // Se nenhuma das variações de nome bateu com o cabeçalho real da aba,
  // totalRelatorioAc fica sempre 0 silenciosamente (o "return" logo
  // abaixo, dentro do forEach) e o Math.max nunca vai escolher a AC —
  // sintoma idêntico ao "27 em vez de pelo menos 89". Deixa um aviso no
  // console só nesse caso, pra não precisar adivinhar às cegas.
  if(iAcTotal < 0 || iAcMesAno < 0){
    console.warn('[TOTAL RELATÓRIO AC] coluna não encontrada — cabeçalho real da aba:', acHeader,
      '| esperado "total_de_atividades_coletivas" e "mes/ano" (ou "mes_ano")',
      '| iAcTotal='+iAcTotal, 'iAcMesAno='+iAcMesAno);
  }
  var anchorAc = periodo.fim;
  var anchorAcAno = anchorAc.getFullYear();
  var anchorAcMes = anchorAc.getMonth();
  var equipesSelecionadasAc = {};
  estadoApp.currentEquipes.forEach(function(eq){ equipesSelecionadasAc[eq.key] = true; });
  var totalRelatorioAc = 0;
  acRows.slice(1).forEach(function(r){
    if(iAcTotal < 0 || iAcMesAno < 0) return;
    var mesAc = parseMesAbrevPt(r[iAcMesAno]);
    if(!mesAc || mesAc.ano !== anchorAcAno || mesAc.mesIdx !== anchorAcMes) return;
    var equipeAc = iAcEquipe >= 0 ? equipeKeyFromNomeOficial(r[iAcEquipe]) : null;
    if(Object.keys(equipesSelecionadasAc).length && !equipesSelecionadasAc[equipeAc]) return;
    totalRelatorioAc += toInt(r[iAcTotal]);
  });
  // Reunião lançada como atividade coletiva só é ação do M2 com o tema "Discussão de caso / PTS"
  // (NT 44/2026, Quadro 1). Sem esse tema ela não entra no numerador NEM no denominador.
  var iRacTema = colIndex(racHeader, "temas_reuniao");
  function reuniaoRacSemTema(r){
    return iRacTipo >= 0 && tipoEhReuniao(r[iRacTipo])
      && (iRacTema < 0 || !temaEhDiscussaoCasoPts(r[iRacTema]));
  }
  var atividadesTotaisListas = racFiltradas.filter(function(r){ return !reuniaoRacSemTema(r); }).length;
  var atividadesTotais = Math.max(atividadesTotaisListas, totalRelatorioAc);
  var atividadesTotaisFonte = totalRelatorioAc > atividadesTotaisListas
    ? "TOTAL RELATÓRIO AC" : "Resumo Atividade Coletiva";
  // Atividade coletiva COMPARTILHADA (numerador do M2): tem pelo menos 1
  // profissional da eMulti ("Total de Profissionais da EMulti" >= 1, vindo
  // de Participantes Ativ. Coletiva) E 2 ou mais profissionais no total
  // ("Qtd total de profissionais" do Resumo Atividade Coletiva). NÃO há
  // restrição de tipo de atividade aqui — qualquer tipo, vindo de "Resumo
  // Atividade Coletiva"/"Participantes Ativ. Coletiva", conta desde que
  // bata essas duas condições. A restrição de tipo só existe pra reuniões
  // (aba "Resumo Reuniões", ver TIPOS_REUNIAO_COMPARTILHADA abaixo).
  // EXCEÇÃO — reuniões: uma atividade do tipo "Reunião de equipe" (ou com
  // outras equipes / intersetorial) só conta como compartilhada quando o tema
  // for "Discussão de caso / Projeto terapêutico singular". Se a aba não
  // tiver coluna de temas, o tema não pode ser confirmado e ela NÃO conta.
  var atividadesCompartilhadasListas = racFiltradas.filter(function(r){
    if(reuniaoRacSemTema(r)) return false;
    var totalEmultiPart = ligacaoAtiv ? ligacaoAtiv.total(r) : undefined;
    var totalProfGeral = (iRacTotalProf>=0 && r[iRacTotalProf]!=="" && r[iRacTotalProf]!==undefined)
      ? toInt(r[iRacTotalProf])
      : 1+toInt(r[iRacProfEnv]);
    // Sem ligação com Participantes não dá pra checar a eMulti: não
    // zera a atividade por isso (mantém só a regra de 2+ profissionais).
    var temEmulti = (totalEmultiPart === undefined) ? true : totalEmultiPart >= 1;
    return temEmulti && totalProfGeral >= 2;
  }).length;
  // Mesma regra do "atividadesTotais" acima, mas aplicada ao componente
  // que de fato alimenta o numerador do M2 (numeradorM2 → card "M2 —
  // Ações Interprofissionais", o "X compartilhadas" do gauge). Sem isso,
  // o card continuava mostrando só a contagem da lista detalhada mesmo
  // quando a aba TOTAL RELATÓRIO AC trazia um total mensal maior.
  // TOTAL RELATÓRIO AC é o total de atividades coletivas, não só das compartilhadas: usá-lo
  // como piso do numerador inflava o M2. Ele continua valendo só para o total (denominador).
  var atividadesCompartilhadas = atividadesCompartilhadasListas;
  var atividadesCompartilhadasFonte = "Resumo Atividade Coletiva";

  // ---------- Resumo Reuniões ----------
  var rrRows = rowsOf("Resumo Reuniões");
  var rrHeader = rrRows[0] || [];
  var iRrData = colIndex(rrHeader, "data");
  var iRrQtd = colIndex(rrHeader, "qtd_participantes");
  var rrFiltradas = rrRows.slice(1).filter(function(r){
    return withinPeriod(parseBRDate(r[iRrData]), periodo.inicio, periodo.fim);
  });
  var reunioesRegistradas = rrFiltradas.length;
  // Regra oficial do M2: a reunião só conta como ação compartilhada se
  // (a) o "Tipo" da reunião for um dos 3 aceitos — "Reunião de Equipe",
  // "Reunião com outras equipes de saúde" ou "Reunião intersetorial /
  // Conselho local de saúde / Controle social" (com ou sem "CDS" no
  // final, daí a comparação por "contém" abaixo, igual à de tipo de
  // atividade coletiva) —, (b) tiver "Discussão de caso / Projeto
  // terapêutico singular" entre os "Temas da reunião" (a célula pode
  // listar vários temas) E (c) 2+ participantes. Sem a coluna de temas
  // o tema não pode ser confirmado e a reunião NÃO conta (avisa no
  // console). Se só a coluna de tipo faltar, o filtro de tipo é ignorado.
  var iRrTema = colIndex(rrHeader, "temas_reuniao");
  var iRrTipo = colIndex(rrHeader, "tipo_reuniao");
  if(iRrTema < 0 && rrRows.length){
    console.warn('[painel] Coluna "Temas da reunião" não encontrada na aba Resumo Reuniões — o tema "Discussão de caso / Projeto terapêutico singular" não pode ser confirmado, então NENHUMA reunião entra no numerador do M2.');
  }
  if(iRrTipo < 0 && rrRows.length){
    console.warn('[painel] Coluna "Tipo" da reunião não encontrada na aba Resumo Reuniões — não filtrando reunião por tipo (só por tema + participantes).');
  }
  var TIPOS_REUNIAO_COMPARTILHADA = [
    "reuniao de equipe",
    "reuniao com outras equipes de saude",
    "reuniao intersetorial/conselho local de saude/controle social"
  ];
  function reuniaoTipoOk(r){
    if(iRrTipo < 0) return true;
    var t = normalizarTexto(r[iRrTipo]);
    return TIPOS_REUNIAO_COMPARTILHADA.some(function(tp){ return t.indexOf(tp) >= 0; });
  }
  function reuniaoTemDiscussaoCaso(r){
    // Sem coluna de temas não há como confirmar o tema → não conta.
    if(iRrTema < 0) return false;
    return temaEhDiscussaoCasoPts(r[iRrTema]);
  }
  var reunioesCompartilhadas = rrFiltradas.filter(function(r){
    return toInt(r[iRrQtd]) >= 2 && reuniaoTipoOk(r) && reuniaoTemDiscussaoCaso(r);
  }).length;
  // Só a reunião que vale como ação (tipo aceito + tema Discussão de caso/PTS + 2 ou mais
  // participantes) entra no denominador. As demais não são ação do M2 (NT 44/2026, Quadro 1);
  // antes todas entravam e o M2 calculado ficava abaixo do SIAPS.
  var reunioesTotais = reunioesCompartilhadas;


  // ---------- M2 ----------
  // Quando a parcela de "atividades coletivas compartilhadas" veio da
  // aba TOTAL RELATÓRIO AC, esse número já É o total fechado do
  // relatório oficial (não é só a contagem detalhada da aba "Resumo
  // Atividade Coletiva") — reuniões compartilhadas NÃO entram por cima
  // nesse caso, senão duplica. Só quando a parcela vem da contagem
  // detalhada (Lista) é que reunioesCompartilhadas (vinda de "Resumo
  // Reuniões", uma aba à parte) soma normalmente ao numerador.
  var numeradorM2 = (atividadesCompartilhadasFonte === "TOTAL RELATÓRIO AC"
    ? atividadesCompartilhadas
    : atividadesCompartilhadas + reunioesCompartilhadas) + atendimentosCompartilhados;
  // Denominador M2, conforme a NT 44/2026-CGIAD/DEAPS/SAPS/MS: TOTAL de
  // ações da eMulti no período — atendimentos individuais (específicos
  // + compartilhados), atividades coletivas (específicas +
  // compartilhadas, incluindo reuniões) e solicitações respondidas de
  // compartilhamento de cuidado no PEC. Usa os TOTAIS de cada aba
  // (atendimentosIndividuais, atividadesTotais, reunioesTotais), não o
  // numerador — o numerador é só a parcela COMPARTILHADA, que já está
  // contida dentro desses totais (não deve ser somada de novo aqui).
  // Compartilhamento de cuidado no PEC não é rastreável nesta extração
  // (não existe aba equivalente), então o denominador calculado aqui
  // tende a ficar um pouco ABAIXO do valor oficial, na mesma direção do
  // numerador (ver nota metodológica sobre atendimentos compartilhados
  // e PEC).
  var denominadorM2 = atendimentosEspecificos + atendimentosCompartilhados + atividadesTotais + reunioesTotais;
  var m2 = denominadorM2 ? (numeradorM2/denominadorM2*100) : null;
  var classificacaoM2 = classificarM2(m2);
  // Parcela de reuniões que de fato ENTROU no numerador (0 nos meses em
  // que a fonte foi TOTAL RELATÓRIO AC, ver acima) — usada só pelos
  // cards de "Composição do numerador" (stackbar), pra o segmento de
  // reuniões não aparecer nesses meses como se tivesse contribuído.
  var reunioesCompartilhadasContrib = numeradorM2 - atendimentosCompartilhados - atividadesCompartilhadas;

  // ---------- Desempenho quadrimestral (síntese própria) ----------
  var pontosM1 = PONTOS_POR_CLASSE[classificacaoM1];
  var pontosM2 = PONTOS_POR_CLASSE[classificacaoM2];
  var pontosM1Pesados = pontosM1!==undefined ? pontosM1*6 : null;
  var pontosM2Pesados = pontosM2!==undefined ? pontosM2*4 : null;
  var notaFinal = (pontosM1Pesados!==null && pontosM2Pesados!==null) ? (pontosM1Pesados+pontosM2Pesados) : null;
  var desempenho = classificarDesempenho(notaFinal);

  // ---------- "Pessoas atendidas" (lista dinâmica, só do período) ----------
  var pessoasAtendidasHeaders = ["Nome","Atendimentos","Participantes Ativ. Coletiva","Total"];
  var pessoasAtendidasRows = pessoasLista.map(function(p){
    return [p.nome, p.at, p.part, p.at+p.part];
  });

  var resultado = {
    equipe: rotuloEquipeFiltro(),
    data: {
      atendimentosIndividuais: atendimentosIndividuais,
      atendimentosEspecificos: atendimentosEspecificos,
      atendimentosCompartilhados: atendimentosCompartilhados,
      participacoesColetivas: participacoesColetivas,
      numeradorM1: numeradorM1,
      denominadorM1: denominadorM1,
      m1: m1,
      classificacaoM1: classificacaoM1,
      atividadesTotais: atividadesTotais,
      atividadesTotaisListas: atividadesTotaisListas,
      totalRelatorioAc: totalRelatorioAc,
      atividadesTotaisFonte: atividadesTotaisFonte,
      atividadesCompartilhadas: atividadesCompartilhadas,
      atividadesCompartilhadasListas: atividadesCompartilhadasListas,
      atividadesCompartilhadasFonte: atividadesCompartilhadasFonte,
      reunioesTotais: reunioesTotais,
      reunioesRegistradas: reunioesRegistradas,
      reunioesCompartilhadas: reunioesCompartilhadas,
      reunioesCompartilhadasContrib: reunioesCompartilhadasContrib,
      denominadorM2: denominadorM2,
      numeradorM2: numeradorM2,
      m2: m2,
      classificacaoM2: classificacaoM2,
      pontosM1: pontosM1Pesados,
      pontosM2: pontosM2Pesados,
      notaFinal: notaFinal,
      desempenho: desempenho
    },
    notes: NOTAS_METODOLOGICAS,
    pessoasAtendidas: {headers: pessoasAtendidasHeaders, rows: pessoasAtendidasRows}
  };

  // Filtro "Equipe - Unidade" ativo: o M2 (numerador, denominador e resultado) NÃO muda com a unidade.
  // Vem do cálculo da(s) equipe(s) inteira(s) (wb.semUnidade = mesmas abas, só filtradas por equipe).
  // O denominador acompanha o numerador pra o M2 continuar coerente (senão passaria de 100%).
  if(wb.semUnidade){
    var base = calcularIndicadoresDoPeriodo(wb.semUnidade, periodo).data;
    var d = resultado.data;
    ['atendimentosEspecificos','atendimentosCompartilhados','atividadesTotais','atividadesTotaisListas','totalRelatorioAc',
     'atividadesTotaisFonte','atividadesCompartilhadas','atividadesCompartilhadasListas','atividadesCompartilhadasFonte',
     'reunioesTotais','reunioesCompartilhadas','reunioesCompartilhadasContrib','denominadorM2','numeradorM2','m2',
     'classificacaoM2','pontosM2'].forEach(function(k){ d[k] = base[k]; });
    d.notaFinal = (d.pontosM1 !== null && d.pontosM1 !== undefined && d.pontosM2 !== null && d.pontosM2 !== undefined) ? (d.pontosM1 + d.pontosM2) : null;
    d.desempenho = classificarDesempenho(d.notaFinal);
  }
  return resultado;
}

// ===== módulo: js/nucleo/fetch-csv.js =====
// ======================================================================
// nucleo/fetch-csv.js
// Busca das abas (Apps Script) e paletas de cor por classe
// (módulo gerado a partir do app.js original — ver MODULOS.md)
// ======================================================================


// Busca o CSV de uma aba pelo backend (Apps Script), autenticado pelo
// token da sessão. Devolve uma Promise com o texto CSV.
export function fetchSheetCsv(sheetName){
  var api = window.PAINEL_API;
  var token = window.painelToken && window.painelToken();
  if(!api || !token) return Promise.reject(new Error('Sessão não iniciada — faça login.'));
  return fetch(api.url, {
    method:'POST', headers:{'Content-Type':'text/plain'}, cache:'no-store',
    body: JSON.stringify({chave:api.chave, acao:'dados', token:token, aba:sheetName})
  })
    .then(function(res){ if(!res.ok) throw new Error('HTTP ' + res.status); return res.json(); })
    .then(function(r){
      if(r.status === 'sessao_expirada'){
        if(window.logoutPainelEmulti) window.logoutPainelEmulti();
        throw new Error('Sessão expirada — faça login novamente.');
      }
      if(r.status !== 'ok') throw new Error(r.mensagem || 'Falha ao ler a aba');
      return r.csv;
    });
}

// O Apps Script limita execuções simultâneas e, quando estoura o limite
// (ou dá erro/timeout), devolve uma página de erro SEM cabeçalho CORS — o
// navegador mostra isso como "Failed to fetch". Por isso: no máximo 2
// abas por vez e até 3 tentativas por aba, com espera crescente.
// Erros de sessão (login) NÃO são repetidos.
var FETCH_MAX_TENTATIVAS = 3;
var FETCH_CONCORRENCIA = 5;   // todas as abas de uma vez (antes: 2 por vez = 3 rodadas seguidas)
function esperar(ms){ return new Promise(function(res){ setTimeout(res, ms); }); }
function fetchSheetCsvComRetry(name, tentativa){
  tentativa = tentativa || 1;
  return fetchSheetCsv(name).catch(function(err){
    var msg = String(err && err.message || err);
    var semRetry = /Sessão/.test(msg) || /Sess\u00e3o/.test(msg);
    if(semRetry || tentativa >= FETCH_MAX_TENTATIVAS) throw err;
    return esperar(500 * tentativa).then(function(){ return fetchSheetCsvComRetry(name, tentativa+1); });
  });
}

// Abas que alimentam as listas (Atendimentos, Participantes, Resumos). Usado
// pelo botão "Sincronizar" das listas, que não precisa reler as demais abas.
export function listSheetNames(){
  return ["Atendimentos", "Participantes Ativ. Coletiva", "Resumo Atividade Coletiva", "Resumo Reuniões"];
}

export function fetchAllSheets(){
  return fetchSheetsPorNome(requiredSheetNames());
}

export function fetchSheetsPorNome(nomes){
  var resultados = new Array(nomes.length);
  var proximo = 0;
  function worker(){
    if(proximo >= nomes.length) return Promise.resolve();
    var i = proximo++;
    var name = nomes[i];
    return fetchSheetCsvComRetry(name)
      .then(function(csvText){ resultados[i] = {name:name, csvText:csvText, ok:true}; })
      .catch(function(err){ resultados[i] = {name:name, error:err, ok:false}; })
      .then(worker);
  }
  var workers = [];
  for(var w=0; w<Math.min(FETCH_CONCORRENCIA, nomes.length); w++) workers.push(worker());
  return Promise.all(workers).then(function(){ return resultados; });
}

export var CLASS_PILL_HEX = {"Ótimo":"#2F6F5E","Bom":"#6B8F71","Suficiente":"#C68A3D","Regular":"#B5474B"};

export var CLASS_ARC_HEX = {"Regular":"#E63737","Suficiente":"#F4A734","Bom":"#2BB659","Ótimo":"#2775E7"};

// Versão só um pouco mais intensa/saturada, usada apenas nos anéis da
// Visão geral (ovRingSVG) — não afeta os gauges grandes das abas M1/M2,
// que continuam usando CLASS_ARC_HEX normalmente.
export var CLASS_ARC_HEX_OV = {"Regular":"#BF2929","Suficiente":"#CF7E09","Bom":"#2A894A","Ótimo":"#1B59B5"};

// Ainda mais saturada que CLASS_ARC_HEX_OV — usada só na faixa ATIVA
// (o intervalo onde o resultado atual do gauge cai) dos anéis da Visão
// geral, pra destacar mais o intervalo certo; as demais faixas (fora do
// intervalo) continuam com CLASS_ARC_HEX_OV, só que com opacidade menor
// (ver ovRingSVG) pra ficarem ainda mais esmaecidas.
export var CLASS_ARC_HEX_OV_ATIVA = {"Regular":"#C61010","Suficiente":"#D67D00","Bom":"#15933F","Ótimo":"#0553C7"};

// ===== módulo: js/nucleo/dados.js =====
// ======================================================================
// nucleo/dados.js
// Parsing, filtro por equipe, dados oficiais, cadastro de profissionais e classificações
// (módulo gerado a partir do app.js original — ver MODULOS.md)
// ======================================================================


// ---------- Parsing ----------
export function sheetToRows(ws){
  if(Array.isArray(ws)) return ws; // já é uma matriz de linhas (vindo do parseCsv)
  return XLSX.utils.sheet_to_json(ws, {header:1, defval:""});
}

// ---------- Filtro por equipe (linha a linha) ----------
// Não existem abas separadas por equipe — cada linha da aba tem uma
// coluna "equipe_unidade" (ou similar) que identifica a equipe. Aqui a
// gente acha essa coluna e mantém só as linhas da equipe selecionada.
// ---------- Indicador "Atualizando…" ----------
// Os filtros (equipe, unidade, quadrimestre, mês) recalculam tudo no mesmo
// processo da tela. Sem um respiro antes, o navegador não chega a desenhar
// nada e a página parece travada. mostrarAtualizando() põe o aviso na tela;
// depoisDoDesenho(fn) só roda fn depois que o aviso já foi pintado.
var atualizandoTimer = null;
export function mostrarAtualizando(txt){
  var el = document.getElementById('painelAtualizando');
  if(!el){
    el = document.createElement('div');
    el.id = 'painelAtualizando';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    el.innerHTML = '<span class="pa-spin" aria-hidden="true"></span><span class="pa-txt"></span>';
    document.body.appendChild(el);
  }
  el.querySelector('.pa-txt').textContent = txt || 'Atualizando…';
  document.body.classList.add('painel-atualizando');
  el.classList.add('on');
  clearTimeout(atualizandoTimer);
  atualizandoTimer = setTimeout(esconderAtualizando, 20000); // segurança: nunca fica preso
}
export function esconderAtualizando(){
  clearTimeout(atualizandoTimer);
  document.body.classList.remove('painel-atualizando');
  var el = document.getElementById('painelAtualizando');
  if(el) el.classList.remove('on');
}
export function depoisDoDesenho(fn){
  requestAnimationFrame(function(){ setTimeout(function(){
    try{ fn(); }catch(e){ esconderAtualizando(); throw e; }
  }, 0); });
}

export function normalizeText(s){
  return String(s||"").toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
}

// ---------- Coluna "Pendências" (+ "Última atualização") nas abas Atendimentos e Participantes Ativ. Coletiva ----------
// Pessoa com "Óbito", "MUDOU-SE (SAIU DO TERRITÓRIO)" ou "Inconsistência(s)" em Pendências continua aparecendo nas listas
// (com a coluna "Pendências"), mas SAI dos indicadores A PARTIR DO MÊS da "Última atualização":
// atendimentos/participações de meses anteriores a esse mês continuam contando normalmente.
export function colPendencias(headers){
  for(var i=0;i<(headers||[]).length;i++){
    var h = normalizeText(headers[i]).replace(/[_\s]+/g,' ').trim();
    if(h === 'PENDENCIAS' || h === 'PENDENCIA') return i;
  }
  return -1;
}
export function colUltimaAtualizacao(headers){
  for(var i=0;i<(headers||[]).length;i++){
    var h = normalizeText(headers[i]).replace(/[_\s]+/g,' ').trim();
    if(h === 'ULTIMA ATUALIZACAO' || h === 'ULTIMA ATUALIZACAO EM') return i;
  }
  return -1;
}
export function pendenciaExcluiDoCalculo(valor){
  var t = normalizeText(valor).replace(/[_\s]+/g,' ');
  // Sai do cálculo: Óbito, Mudou-se e Inconsistência(s). Qualquer outra pendência continua contando normalmente.
  return t.indexOf('OBITO') !== -1 || /MUDOU[- ]?SE/.test(t) || t.indexOf('INCONSISTEN') !== -1;
}
// Pessoas (nome em maiúsculas) cuja Pendências MAIS RECENTE (entre as duas abas, por data do evento; em empate
// vale a última linha lida) é Óbito / Mudou-se → { NOME: {corte: <1º dia do mês da Última atualização>} }.
// Sem "Última atualização" preenchida, usa o mês do próprio evento mais recente como corte.
export function pessoasExcluidasPorPendencia(parsedPorAba){
  var ultimo = {}; // chave -> {t, v, ua}
  [["Atendimentos","nome","data_hora"],["Participantes Ativ. Coletiva","participante","data"]].forEach(function(cfg){
    var m = parsedPorAba && parsedPorAba[cfg[0]];
    if(!m || m.length < 2) return;
    var iP = colPendencias(m[0]), iN = colIndex(m[0], cfg[1]), iD = colIndex(m[0], cfg[2]), iU = colUltimaAtualizacao(m[0]);
    if(iP < 0 || iN < 0) return;
    m.slice(1).forEach(function(r){
      var nome = String(r[iN]||'').trim();
      var v = String(r[iP]||'').trim();
      if(!nome || !v) return;
      var d = iD >= 0 ? parseBRDate(r[iD]) : null;
      var ua = iU >= 0 ? parseBRDate(r[iU]) : null;
      var t = d ? d.getTime() : 0, k = nome.toUpperCase();
      if(!ultimo[k] || t >= ultimo[k].t) ultimo[k] = {t:t, v:v, ua:ua, d:d};
    });
  });
  var out = {}, n = 0;
  Object.keys(ultimo).forEach(function(k){
    var u = ultimo[k];
    if(!pendenciaExcluiDoCalculo(u.v)) return;
    var base = u.ua || u.d; // sem data nenhuma: corte = 0 (sai de tudo)
    out[k] = {corte: base ? new Date(base.getFullYear(), base.getMonth(), 1).getTime() : 0};
    n++;
  });
  out.__n = n;
  return out;
}
// Tira da matriz só as linhas da pessoa excluída cujo evento é do mês de corte em diante.
export function filtrarLinhasPorPendencia(matrix, excl, nomeCol, dataCol){
  if(!matrix || matrix.length < 2 || !excl || !excl.__n) return matrix;
  var iN = colIndex(matrix[0], nomeCol), iD = colIndex(matrix[0], dataCol);
  if(iN < 0) return matrix;
  return [matrix[0]].concat(matrix.slice(1).filter(function(r){
    var e = excl[String(r[iN]||'').trim().toUpperCase()];
    if(!e || e === true) return true;
    var d = iD >= 0 ? parseBRDate(r[iD]) : null;
    if(!d) return e.corte > 0; // sem data: só sai se não há corte definido
    return d.getTime() < e.corte;
  }));
}

// Normalização de NOME de profissional: igual à normalizeText (maiúsculas,
// sem acento) e, além disso, ignora espaços extras no começo/fim/meio
// ("Maria  Silva " = "MARIA SILVA"). Usada pra comparar nomes de
// Participantes Ativ. Coletiva com a aba PROFISSIONAIS.
var nomeProfCache = new Map();
export function normalizarNomeProf(s){
  var k = s === undefined || s === null ? '' : String(s);
  var v = nomeProfCache.get(k);
  if(v !== undefined) return v;
  v = normalizeText(limparNomeResponsavel(k)).replace(/\s+/g,' ').trim();
  if(nomeProfCache.size > 50000) nomeProfCache.clear();
  nomeProfCache.set(k, v);
  return v;
}

// A coluna "Responsável" pode vir com um aviso entre parênteses no fim do nome, ex.:
// "Karoliny Melo de Castro (Responsável sem vínculo com a eMulti Centro)".
// - limparNomeResponsavel: devolve só o nome, sem o aviso (identidade da pessoa, usada em
//   comparações, deduplicação e filtros — assim "Fulano" e "Fulano (Responsável sem vínculo...)"
//   são a mesma pessoa).
// - temAvisoSemVinculo: true quando o aviso está presente. O aviso só diz que o responsável não
//   é da eMulti DAQUELA linha; ele continua valendo como eMulti se estiver no cadastro de
//   QUALQUER equipe, e a atividade conta para cada eMulti que tenha um profissional seu nela.
var RE_AVISO_SEM_VINCULO = /\s*\(\s*respons[aá]vel\s+sem\s+v[ií]nculo[^)]*\)\s*/gi;
export function limparNomeResponsavel(nome){
  return String(nome===undefined||nome===null ? "" : nome).replace(RE_AVISO_SEM_VINCULO, " ").replace(/\s+/g," ").trim();
}
export function temAvisoSemVinculo(nome){
  RE_AVISO_SEM_VINCULO.lastIndex = 0;
  var r = RE_AVISO_SEM_VINCULO.test(String(nome===undefined||nome===null ? "" : nome));
  RE_AVISO_SEM_VINCULO.lastIndex = 0;
  return r;
}

// Equipe de um profissional da atividade (item de profissionaisPorAtividade) para exibição:
// "eMulti Centro" pelo cadastro; fora da eMulti, a equipe do PEC sem o número do INE
// ("ESF VILA NAIARA", "ESB SEDE"); "" quando a planilha não trouxe a equipe.
export function equipeDoProfissionalTexto(p){
  if(!p) return "";
  if(p.emulti) return "eMulti" + ((p.equipes && p.equipes.length) ? " " + p.equipes.join(" + ") : "");
  var t = String(p.equipeTexto || "").replace(/\s*-?\s*\d{6,}\s*$/, "").replace(/^\s*\d{6,}\s*-\s*/, "").replace(/\s+/g, " ").trim();
  return t;
}

// Profissionais de cada linha do "Resumo Atividade Coletiva" (WeakMap:
// linha exibida -> [{nome, responsavel, emulti}]), preenchido em
// populateSheetsCache a partir de Participantes Ativ. Coletiva e lido pelo
// modal "Detalhes da Atividade Coletiva".
export var profissionaisPorAtividade = new WeakMap();

// Profissionais que de fato são da eMulti — usado só pra filtrar o
// gráfico "Comparativo por profissional" (a aba de atendimentos traz
// profissionais de fora da equipe também, ex. de outros programas que
// atenderam o mesmo paciente, e esses não devem entrar nesse
// comparativo). Comparação ignora acento/maiúscula (normalizeText).
var PROFISSIONAIS_COMPARATIVO_EMULTI;

export function ehProfissionalComparativoEmulti(nome){
  return PROFISSIONAIS_COMPARATIVO_EMULTI.indexOf(normalizeText(nome)) >= 0;
}

export function equipeColIndex(headerRow){
  for(var i=0;i<headerRow.length;i++){
    var h = normalizeText(headerRow[i]).replace(/\s+/g,'_');
    if(h === "EQUIPE_UNIDADE") return i;
  }
  for(var j=0;j<headerRow.length;j++){
    if(normalizeText(headerRow[j]).indexOf("EQUIPE") !== -1) return j;
  }
  return -1;
}

// ---------- Dados oficiais (aba Q2-26) ----------
// A aba Q2-26 tem uma única tabela, uma linha por equipe/mês, com
// cabeçalho: MÊS | NOME DA EQUIPE | SIGLA DA EQUIPE | NUMERADOR M1 |
// DENOMINADOR M1 | PONTUAÇÃO M1 (não usada — recalculamos pra garantir
// a mesma fórmula do painel) | NUMERADOR M2 | DENOMINADOR M2 |
// PONTUAÇÃO M2. Não há coluna separada por aba/equipe — filtramos e
// agrupamos aqui mesmo.
var MESES_PT_ABREV = {jan:0,fev:1,mar:2,abr:3,mai:4,jun:5,jul:6,ago:7,set:8,out:9,nov:10,dez:11};

export function parseMesAbrevPt(raw){
  var s = String(raw||"").trim().toLowerCase().replace(/\./g,'');
  var m = s.match(/^([a-z]{3})\/(\d{2,4})$/);
  if(m && MESES_PT_ABREV[m[1]]!==undefined){
    var anoStr = m[2];
    var ano = anoStr.length===2 ? (2000+ +anoStr) : +anoStr;
    return {ano:ano, mesIdx:MESES_PT_ABREV[m[1]]};
  }
  // Reforço: se a célula "MÊS" for uma data de verdade (não texto), o
  // gviz/CSV pode devolver algo como "31/5/2026" ou "2026-05-31" em vez
  // de "mai./26" — tenta os dois formatos antes de desistir.
  var d = parseBRDate(raw);
  if(d) return {ano: d.getFullYear(), mesIdx: d.getMonth()};
  return null;
}

// Acha a equipe (EQUIPES) cujo matchKeyword aparece no "NOME DA EQUIPE"
// da aba oficial — mesma lógica/keywords usadas pra filtrar as abas
// brutas por equipe (ver EQUIPES e filtrarLinhasPorEquipe).
export function equipeKeyFromNomeOficial(nome){
  var norm = normalizeText(nome);
  var achou = EQUIPES.filter(function(eq){ return norm.indexOf(normalizeText(eq.matchKeyword)) !== -1; });
  return achou.length ? achou[0].key : null;
}

function officialOverrideKey(equipeKey, ano, mesIdx, indicador){
  return equipeKey + '|' + ano + '-' + String(mesIdx+1).padStart(2,'0') + '|' + indicador;
}

// Faz o parse do CSV bruto da aba Q2-26 pro mapa de overrides. Espera
// uma linha de cabeçalho com MÊS, NOME DA EQUIPE, SIGLA DA EQUIPE,
// NUMERADOR M1, DENOMINADOR M1, PONTUAÇÃO M1, NUMERADOR M2,
// DENOMINADOR M2, PONTUAÇÃO M2 (colunas achadas pelo nome, não por
// posição fixa — ver colIndex). Cada linha de dado gera até 2 entradas
// no mapa (M1 e M2); linhas sem MÊS/NOME DA EQUIPE reconhecíveis, ou a
// própria linha de cabeçalho, são ignoradas.
function parseOfficialSheetCsv(csvText){
  var rows = parseCsv(csvText);
  var map = {};
  if(!rows.length) return map;
  var header = rows[0];
  var iMes = colIndex(header, 'mes');
  var iEquipe = colIndex(header, 'nome_da_equipe');
  var iNumM1 = colIndex(header, 'numerador_m1');
  var iDenM1 = colIndex(header, 'denominador_m1');
  var iNumM2 = colIndex(header, 'numerador_m2');
  var iDenM2 = colIndex(header, 'denominador_m2');
  if(iMes<0 || iEquipe<0 || iNumM1<0 || iDenM1<0 || iNumM2<0 || iDenM2<0) return map;
  rows.slice(1).forEach(function(r){
    var equipeKey = equipeKeyFromNomeOficial(r[iEquipe]);
    if(!equipeKey) return;
    var mes = parseMesAbrevPt(r[iMes]);
    if(!mes) return;
    map[officialOverrideKey(equipeKey, mes.ano, mes.mesIdx, 'M1')] = {
      numerador: toInt(r[iNumM1]),
      denominador: toInt(r[iDenM1])
    };
    map[officialOverrideKey(equipeKey, mes.ano, mes.mesIdx, 'M2')] = {
      numerador: toInt(r[iNumM2]),
      denominador: toInt(r[iDenM2])
    };
  });
  return map;
}

// Busca a aba oficial à parte (não é uma aba "bruta" filtrada por
// equipe, ver requiredSheetNames). Nunca rejeita a promise — se a aba
// não existir ou a busca falhar, simplesmente mantém os overrides já
// carregados antes (ou vazio, na primeira vez), sem travar o resto do
// carregamento do painel.
export function fetchOfficialOverridesSafe(){
  return fetchSheetCsv(OFFICIAL_SHEET_NAME)
    .then(function(csvText){ estadoApp.officialOverrides = parseOfficialSheetCsv(csvText); })
    .catch(function(){ /* mantém officialOverrides como estava */ });
}

// ---------- Data/hora da última atualização (aba "_ATUALIZACAO", célula B1) ----------
// Mostrada no topo, abaixo do período. Buscada à parte (como a aba oficial): se a aba não
// existir, a célula estiver vazia ou o backend não liberar a aba, o painel carrega normal
// e simplesmente não mostra essa linha.
export var ATUALIZACAO_SHEET_NAME = "_ATUALIZACAO";

// Formata o valor bruto de B1 para "dd/mm/aaaa HH:mm". Aceita texto já formatado
// (dd/mm/aaaa HH:mm[:ss]), ISO (aaaa-mm-ddTHH:mm[:ss]) e devolve o texto original se não reconhecer.
export function formatarAtualizacao(raw){
  var s = String(raw == null ? '' : raw).trim();
  if(!s) return '';
  var p2 = function(n){ return ('0' + n).slice(-2); };
  var m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ ,T]+(\d{1,2}):(\d{2}))?/);
  if(m) return p2(m[1]) + '/' + p2(m[2]) + '/' + m[3] + (m[4] != null ? ' ' + p2(m[4]) + ':' + m[5] : '');
  m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T]+(\d{1,2}):(\d{2}))?/);
  if(m) return p2(m[3]) + '/' + p2(m[2]) + '/' + m[1] + (m[4] != null ? ' ' + p2(m[4]) + ':' + m[5] : '');
  return s;
}

export function fetchAtualizacaoSafe(){
  return fetchSheetCsv(ATUALIZACAO_SHEET_NAME)
    .then(function(csvText){
      var rows = parseCsv(csvText);
      // B1 = 1ª linha, 2ª coluna.
      estadoApp.atualizacaoDados = formatarAtualizacao(rows.length && rows[0].length > 1 ? rows[0][1] : '');
    })
    .catch(function(){ estadoApp.atualizacaoDados = ''; });
}

// ---------- Cadastro de Profissionais (aba "PROFISSIONAIS") ----------
// Fonte de verdade de QUEM deve aparecer na aba Desempenho Profissional:
// cada linha desta aba (na mesma planilha de origem) traz o nome do
// profissional, a equipe a que pertence e a categoria profissional
// (CBO/função). Diferente das abas de dados brutos (BASE_SHEET_NAMES),
// esta é uma aba de CADASTRO, sem data/período — é buscada à parte,
// igual à aba oficial (ver fetchOfficialOverridesSafe acima), e nunca
// trava o carregamento do painel se estiver ausente, vazia ou com
// colunas de nome diferente (ver profRosterColIndex).
var PROFISSIONAIS_SHEET_NAME = "PROFISSIONAIS";

// lista de {nome, equipeKey, categoria} — uma entrada por
// profissional+equipe cadastrados na aba (um profissional que atua em
// 2 equipes gera 2 entradas, uma pra cada).
export var profissionaisRoster = [];
// Leitura da lista da aba PROFISSIONAIS por scripts fora do grafo de módulos (ex.: agenda.js).
if(typeof window !== 'undefined') window.__emultiRoster = function(){ return profissionaisRoster; };

// Diz se um nome está cadastrado na aba PROFISSIONAIS (roster da
// eMulti). Usado em vários lugares (filtro de M1, "Pessoas atendidas",
// debug) — fica num único lugar pra não duplicar a lógica de
// normalização. O cache é reconstruído sozinho sempre que
// profissionaisRoster muda de referência (recarregou a planilha).
var rosterNomesEmultiCache = null;

var rosterNomesEmultiCacheFor = null;

export function nomeEhDaEmulti(nome){
  if(rosterNomesEmultiCacheFor !== profissionaisRoster){
    rosterNomesEmultiCache = {};
    profissionaisRoster.forEach(function(p){ rosterNomesEmultiCache[normalizarNomeProf(p.nome)] = true; });
    rosterNomesEmultiCacheFor = profissionaisRoster;
  }
  nome = String(nome||"").trim();
  return !!nome && !!rosterNomesEmultiCache[normalizarNomeProf(nome)];
}

// REGRA: atividade coletiva conta para CADA eMulti que tenha pelo menos um profissional seu na
// ficha, seja como RESPONSÁVEL ou como profissional SECUNDÁRIO (Profissional 1..N), como na NT
// 44/2026 ("CNS de CBO de eMulti registrado como profissional principal ou secundário"). Ex.:
// responsável do Centro e secundário da Croatá -> conta no Centro e na Croatá. Na linha (coluna
// "Equipe - Unidade"), a atividade entra quando algum dos profissionais é da eMulti DAQUELA linha
// (aba PROFISSIONAIS). A planilha traz a ficha só na eMulti do responsável; a cópia para a eMulti
// de cada secundário é feita em expandirColetivasPorEmulti, logo depois da leitura.
// `ok(linha)` -> true se a linha pode entrar. Sem roster carregado ou sem coluna de responsável o
// filtro fica inativo (ok sempre true), como os demais. Em aba sem colunas "Profissional N"
// (Resumo Atividade Coletiva), só o responsável é conferido.
export function criarFiltroResponsavelEmulti(headerRow){
  var iResp = colRespParticipantes(headerRow);
  var iEq = equipeColIndex(headerRow);
  var cols = [iResp].concat(colsProfissionalNumeradas(headerRow)).filter(function(i){ return i >= 0; });
  var ativo = profissionaisRoster.length > 0 && iResp >= 0;
  return {
    ativo: ativo,
    ok: function(r){
      if(!ativo) return true;
      var eq = iEq >= 0 ? r[iEq] : null;
      for(var k=0; k<cols.length; k++){
        if(responsavelEhDaEmultiDaLinha(r[cols[k]], eq)) return true;
      }
      return false;
    }
  };
}

// Profissional `nome` é da eMulti da linha (equipeCelula). Sem equipe na linha, ou com equipe que
// não é eMulti conhecida, basta ser de qualquer eMulti.
export function responsavelEhDaEmultiDaLinha(nome, equipeCelula){
  if(!nomeEhDaEmulti(nome)) return false;
  if(equipeCelula === null || equipeCelula === undefined) return true;
  var eqs = equipesDaUnidade(equipeCelula);
  if(!eqs.length) return true;
  return nomeEhDaEmultiDasEquipes(nome, eqs);
}

// Igual a nomeEhDaEmulti, mas só vale se o profissional está cadastrado (aba PROFISSIONAIS) em
// ALGUMA das `equipes` informadas — o roster guarda uma entrada por profissional+equipe.
// É isso que separa uma atividade coletiva por eMulti: ela conta pra cada eMulti que tenha
// ao menos um profissional seu na atividade (mesmo que quem registrou seja da eSF).
var rosterEquipesPorNomeCache = null;
var rosterEquipesPorNomeCacheFor = null;
export function nomeEhDaEmultiDasEquipes(nome, equipes){
  if(rosterEquipesPorNomeCacheFor !== profissionaisRoster){
    rosterEquipesPorNomeCache = {};
    profissionaisRoster.forEach(function(p){
      var k = normalizarNomeProf(p.nome);
      (rosterEquipesPorNomeCache[k] = rosterEquipesPorNomeCache[k] || {})[p.equipeKey] = true;
    });
    rosterEquipesPorNomeCacheFor = profissionaisRoster;
  }
  nome = String(nome||"").trim();
  if(!nome) return false;
  var porEq = rosterEquipesPorNomeCache[normalizarNomeProf(nome)];
  if(!porEq) return false;
  return (equipes || []).some(function(eq){ return !!porEq[eq.key]; });
}
// Nomes das eMulti (sufixo de EQUIPES, ex. "Centro", "Croatá") em que o profissional está
// cadastrado na aba PROFISSIONAIS — usado pra mostrar QUAL eMulti no modal da atividade coletiva.
export function equipesDaEmultiDoProfissional(nome){
  return EQUIPES.filter(function(eq){ return nomeEhDaEmultiDasEquipes(nome, [eq]); })
    .map(function(eq){ return eq.suffix; });
}
export function nomeEhDaEmultiSelecionada(nome){
  return nomeEhDaEmultiDasEquipes(nome, estadoApp.currentEquipes);
}

// A planilha grava cada atividade coletiva só na eMulti do RESPONSÁVEL (coluna "Equipe - Unidade").
// Pela regra de criarFiltroResponsavelEmulti, ela também conta na eMulti de cada profissional
// SECUNDÁRIO. Aqui cada linha de Participantes ganha uma cópia para cada outra eMulti que tenha
// profissional seu na ficha (responsável ou Profissional 1..N), com a equipe trocada para essa
// eMulti; a linha do Resumo Atividade Coletiva da mesma atividade é copiada junto, pra ligação
// Resumo <-> Participantes continuar funcionando. Não copia se a eMulti já tem a mesma atividade
// (mesmo dia, responsável, tipo e participante), então rodar duas vezes não duplica nada.
// No "Geral" a cópia é a mesma atividade em outra equipe e cai na deduplicação de
// filtrarAtividadesColetivasPorEquipe (conta uma vez só). Sem roster carregado, nada muda.
// `abas` = objeto {nomeDaAba: matriz}; as duas abas de coletiva são trocadas no próprio objeto.
export function expandirColetivasPorEmulti(abas){
  var NP = "Participantes Ativ. Coletiva", NR = "Resumo Atividade Coletiva";
  var part = abas && abas[NP];
  if(!part || part.length < 2 || !profissionaisRoster.length) return abas;
  var h = part[0];
  var iEq = equipeColIndex(h), iResp = colRespParticipantes(h);
  var iD = colIndex(h, "data"), iT = colIndex(h, "tipo_atividade"), iP = colIndex(h, "participante");
  var iQ = colIndex(h, "qtd_participantes_atividade");
  if(iEq < 0 || iResp < 0 || iD < 0) return abas;
  var cols = [iResp].concat(colsProfissionalNumeradas(h)).filter(function(i){ return i >= 0; });
  function txt(v){ return normalizeText(v === undefined || v === null ? "" : v).replace(/\s+/g, " ").trim(); }
  function dk(v){ var d = parseBRDate(v); return d ? (d.getFullYear()+"-"+d.getMonth()+"-"+d.getDate()) : txt(v); }
  function qk(v){ var n = parseInt(String(v === undefined || v === null ? "" : v).replace(/\D+/g, ""), 10); return isNaN(n) ? "" : String(n); }
  function eqDaCelula(v){ var e = equipesDaUnidade(String(v === undefined || v === null ? "" : v)); return e.length ? e[0] : null; }
  // Nome da eMulti como a planilha escreve (parte antes de " - Unidade"), ex.: "EMULTI CROATA DOS MARTINS".
  var nomeEq = {};
  function registraNome(v){
    var e = eqDaCelula(v); if(!e || nomeEq[e.key]) return;
    nomeEq[e.key] = String(v).split(" - ")[0].trim();
  }
  part.slice(1).forEach(function(r){ registraNome(r[iEq]); });
  function nomeDaEquipe(eq){ return nomeEq[eq.key] || ("EMULTI " + eq.matchKeyword); }
  function chaveAtiv(eqKey, r, iDd, iRr, iTt, q){ return [eqKey, dk(r[iDd]), normalizarNomeProf(r[iRr]), iTt >= 0 ? txt(r[iTt]) : "", q].join("|"); }

  var presentes = {};
  part.slice(1).forEach(function(r){
    var e = eqDaCelula(r[iEq]); if(!e) return;
    presentes[chaveAtiv(e.key, r, iD, iResp, iT, "") + "|" + (iP >= 0 ? txt(r[iP]) : "")] = true;
  });
  var novasPart = [], pedidosRac = {};
  part.slice(1).forEach(function(r){
    var eLinha = eqDaCelula(r[iEq]); if(!eLinha) return;
    EQUIPES.forEach(function(eq){
      if(eq.key === eLinha.key) return;
      var tem = cols.some(function(i){ return nomeEhDaEmultiDasEquipes(r[i], [eq]); });
      if(!tem) return;
      var kp = chaveAtiv(eq.key, r, iD, iResp, iT, "") + "|" + (iP >= 0 ? txt(r[iP]) : "");
      if(presentes[kp]) return;
      presentes[kp] = true;
      var nova = r.slice(); nova[iEq] = nomeDaEquipe(eq);
      novasPart.push(nova);
      var q = iQ >= 0 ? qk(r[iQ]) : "";
      [chaveAtiv(eLinha.key, r, iD, iResp, iT, q), chaveAtiv(eLinha.key, r, iD, iResp, iT, "")].forEach(function(k){
        (pedidosRac[k] = pedidosRac[k] || {})[eq.key] = eq;
      });
    });
  });
  if(!novasPart.length) return abas;
  abas[NP] = part.concat(novasPart);

  var rac = abas[NR];
  if(rac && rac.length > 1){
    var rh = rac[0];
    var rE = equipeColIndex(rh), rR = colIndex(rh, "responsavel"), rD = colIndex(rh, "data");
    var rT = colIndex(rh, "tipo_atividade"), rQ = colIndex(rh, "qtd_participantes");
    if(rE >= 0 && rR >= 0 && rD >= 0){
      var racPresentes = {};
      rac.slice(1).forEach(function(r){
        var e = eqDaCelula(r[rE]); if(!e) return;
        racPresentes[chaveAtiv(e.key, r, rD, rR, rT, rQ >= 0 ? qk(r[rQ]) : "")] = true;
      });
      var novasRac = [];
      rac.slice(1).forEach(function(r){
        var e = eqDaCelula(r[rE]); if(!e) return;
        var q = rQ >= 0 ? qk(r[rQ]) : "";
        // Primeiro pela chave com o Nº de participantes (separa atividades do mesmo responsável no
        // mesmo dia); sem coluna de quantidade, pela chave sem ela.
        var alvos = pedidosRac[chaveAtiv(e.key, r, rD, rR, rT, q)] || (q ? null : pedidosRac[chaveAtiv(e.key, r, rD, rR, rT, "")]);
        if(!alvos) return;
        Object.keys(alvos).forEach(function(k){
          var eq = alvos[k];
          var kr = chaveAtiv(eq.key, r, rD, rR, rT, q);
          if(racPresentes[kr]) return;
          racPresentes[kr] = true;
          var nova = r.slice(); nova[rE] = nomeDaEquipe(eq);
          novasRac.push(nova);
        });
      });
      if(novasRac.length) abas[NR] = rac.concat(novasRac);
    }
  }
  return abas;
}

// Filtra as abas de atividade coletiva pela(s) eMulti selecionada(s): a atribuição é pela coluna
// "Equipe - Unidade" da própria linha (a planilha já traz a atividade separada por eMulti).
// Com MAIS DE UMA equipe selecionada ("Geral"), uma mesma atividade que apareça em duas eMulti
// (mesmo ID_Atividade — e, em Participantes, mesmo participante — com equipes diferentes) é
// contada UMA vez só. Sem coluna ID_Atividade não há como saber se é a mesma atividade, então
// nada é removido.
export function filtrarAtividadesColetivasPorEquipe(partMatrix, racMatrix, equipes){
  function dedupe(matrix, usaParticipante){
    var filtrada = filtrarLinhasPorEquipe(matrix, equipes);
    if(!filtrada || filtrada.length < 2 || (equipes || []).length < 2) return filtrada;
    var h = filtrada[0];
    var iId = colIndex(h, "id_atividade");
    var iEq = equipeColIndex(h);
    var iPart = usaParticipante ? colIndex(h, "participante") : -1;
    if(iEq < 0 || (usaParticipante && iPart < 0)) return filtrada;
    // Sem ID_Atividade: duas linhas iguais em TUDO, menos na equipe (e no total de profissionais
    // da eMulti, que varia por eMulti), são a mesma atividade repetida por eMulti.
    var iTotEm = colTotalProfEmulti(h);
    function chaveSemID(r){
      return r.map(function(c, i){ return (i === iEq || i === iTotEm) ? "" : normalizeText(c).replace(/\s+/g," ").trim(); }).join("¦");
    }
    var vistos = {};
    return [h].concat(filtrada.slice(1).filter(function(r){
      var id = iId >= 0 ? String(r[iId]||"").trim() : "";
      var chave = id ? (id + (usaParticipante ? "|" + normalizeText(r[iPart]) : "")) : "sem-id:" + chaveSemID(r);
      var eq = normalizeText(r[iEq]);
      if(vistos.hasOwnProperty(chave)) return vistos[chave] === eq; // mesma equipe: mantém; outra equipe: duplicata
      vistos[chave] = eq;
      return true;
    }));
  }
  return {part: dedupe(partMatrix, true), rac: dedupe(racMatrix, false)};
}

// Acha a coluna certa tentando primeiro nomes exatos e, não achando,
// cai pra uma busca por palavra-chave no cabeçalho — protege contra a
// aba PROFISSIONAIS usar um nome de coluna um pouco diferente do
// esperado.
function profRosterColIndex(header, candidatos, fallbackKeyword){
  for(var i=0;i<candidatos.length;i++){
    var idx = colIndex(header, candidatos[i]);
    if(idx >= 0) return idx;
  }
  if(fallbackKeyword){
    for(var j=0;j<header.length;j++){
      if(normalizeText(header[j]).indexOf(fallbackKeyword) !== -1) return j;
    }
  }
  return -1;
}

// Layout real da aba (ver print do usuário): "Nome do Profissional" |
// "CATEGORIA PROFISSIONAL" | "Equipe 1" | "Equipe 2" (podendo ter mais
// colunas "Equipe N" à direita) — cada profissional pode ter 1 ou 2
// equipes preenchidas (2 quando atua nas duas). Por isso, ao contrário
// das outras colunas, TODAS as colunas cujo cabeçalho contenha
// "EQUIPE" são lidas, e cada uma preenchida na linha vira uma entrada
// separada no roster (mesmo profissional, equipes diferentes).
function parseProfissionaisCsv(csvText){
  var rows = parseCsv(csvText);
  if(!rows.length) return [];
  var header = rows[0];
  var iNome = profRosterColIndex(header, ["Nome do Profissional","profissional","nome_profissional","nome"], "PROFISSIONAL");
  var iCategoria = profRosterColIndex(header, ["CATEGORIA PROFISSIONAL","categoria_profissional","categoria_prof","categoria","cbo"], "CATEGORIA");
  var equipeCols = [];
  header.forEach(function(h, idx){
    if(normalizeText(h).indexOf("EQUIPE") !== -1) equipeCols.push(idx);
  });
  if(iNome < 0) return [];
  var lista = [];
  // Deduplica por profissional+equipe: evita cartão duplicado no
  // Panorama Assistencial quando a mesma equipe aparece preenchida em
  // mais de uma coluna "Equipe N" da mesma linha (ex.: "Equipe 1" e
  // "Equipe 2" ambas com "Centro" por engano de digitação) — sem isso,
  // cada coluna virava uma entrada separada no roster com o MESMO
  // nome+equipe, e calcularPerformanceProfissionais gerava um cartão
  // idêntico pra cada uma.
  var vistos = {};
  rows.slice(1).forEach(function(r){
    var nome = String(r[iNome]||"").trim();
    if(!nome) return;
    var categoria = iCategoria>=0 ? String(r[iCategoria]||"").trim() : "";
    equipeCols.forEach(function(iEquipe){
      var valorEquipe = normalizeText(r[iEquipe]);
      if(!valorEquipe) return; // "Equipe 2" costuma vir vazia pra quem só atua em 1 equipe
      var equipeMatch = EQUIPES.filter(function(eq){ return valorEquipe.indexOf(normalizeText(eq.matchKeyword)) !== -1; })[0];
      if(!equipeMatch) return;
      var chave = normalizeText(nome) + '|' + equipeMatch.key;
      if(vistos[chave]) return;
      vistos[chave] = true;
      lista.push({nome: nome, equipeKey: equipeMatch.key, categoria: categoria});
    });
  });
  return lista;
}

// Nunca rejeita a promise — sem a aba PROFISSIONAIS (ou com erro na
// busca), profissionaisRoster fica como estava (ou vazio, na primeira
// vez) e calcularPerformanceProfissionais cai no comportamento antigo
// (lista derivada da aba Atendimentos — ver mais abaixo).
export function fetchProfissionaisSafe(){
  return fetchSheetCsv(PROFISSIONAIS_SHEET_NAME)
    .then(function(csvText){ profissionaisRoster = parseProfissionaisCsv(csvText); })
    .catch(function(){ /* mantém profissionaisRoster como estava */ });
}

// ---- Numerador de M1 e M2 em mês PRELIMINAR (sem dado oficial) ----
// O resultado oficial de um mês é o de uma janela móvel de 4 meses (ex.: o de jun = mar–jun
// somados), então o de set (jun–set) não deveria ser recalculado só a partir dos dados brutos:
// a extração não traz tudo o que o oficial conta (no M2: atendimentos compartilhados e
// compartilhamento de cuidado do PEC; no M1: a base oficial é por CPF/CNS). Por isso, quando já
// existe um mês oficial L dentro da janela do mês preliminar M (L entre M-3 e M-1), o numerador é:
//   oficial(L)  −  meses que saem da janela (L-3 … M-4), já isolados a partir do oficial
//               +  meses que entram (L+1 … M), isolados a partir dos dados brutos (preliminar).
// Ex.: set = oficial(ago) − mai + set.   out = oficial(ago) − mai − jun + set + out.
// O oficial de um mês isolado sai da diferença entre janelas consecutivas:
//   x(d) = oficial(d) − oficial(d−1) + x(d−4)    (recursivo; sem base oficial, usa o calculado).
// Só vale pra NUMERADORES, que somam entre meses (M1: atendimentos + participações coletivas;
// M2: ações compartilhadas). O denominador do M1 (pessoas DISTINTAS) não soma entre meses e o do
// M2 continua calculado pelo painel — ficam como estavam.
function somaMesesJan(d, n){ return new Date(d.getFullYear(), d.getMonth()+n, 1); }
function numeradorOficialJanela(ind, mes){
  if(ind === 'M1' && filtroUnidadeAtivo()) return null; // oficial do M1 é por equipe, não por unidade
  var ents = estadoApp.currentEquipes.map(function(eq){
    return estadoApp.officialOverrides[officialOverrideKey(eq.key, mes.getFullYear(), mes.getMonth(), ind)];
  });
  if(!ents.length || ents.some(function(e){ return !e; })) return null;
  return ents.reduce(function(a,e){ return a + e.numerador; }, 0);
}
var cacheIsoNum = {wb: null, chave: '', mapa: {}};
// Numerador de UM mês isolado, calculado pelo painel (só contagens detalhadas das abas).
function numeradorMesIsoCalc(wb, mes, ind){
  var chave = estadoApp.currentEquipes.map(function(e){ return e.key; }).join('|') + '#' + (estadoApp.currentUnidades || []).join('|');
  if(cacheIsoNum.wb !== wb || cacheIsoNum.chave !== chave) cacheIsoNum = {wb: wb, chave: chave, mapa: {}};
  var k = mes.getFullYear() + '-' + mes.getMonth();
  if(cacheIsoNum.mapa[k] === undefined){
    var r = calcularIndicadoresDoPeriodo(wb, periodoMesUnico(mes)).data;
    cacheIsoNum.mapa[k] = {
      M1: r.numeradorM1 || 0,
      M2: (r.atividadesCompartilhadasListas||0) + (r.reunioesCompartilhadas||0) + (r.atendimentosCompartilhados||0)
    };
  }
  return cacheIsoNum.mapa[k][ind];
}
// Numerador de UM mês isolado, derivado do histórico oficial (diferença de janelas).
function numeradorMesIsoOficial(wb, mes, ind, prof){
  prof = prof || 0;
  var w = numeradorOficialJanela(ind, mes), wAnt = numeradorOficialJanela(ind, somaMesesJan(mes, -1));
  if(w == null || wAnt == null || prof >= 4) return numeradorMesIsoCalc(wb, mes, ind);
  return Math.max(0, w - wAnt + numeradorMesIsoOficial(wb, somaMesesJan(mes, -4), ind, prof + 1));
}
// Mês isolado que SAI da janela: usa a MESMA derivação dos números entre parênteses nos
// cards mensais (subtração das janelas oficiais, incluindo o histórico de 2025 —
// ver mensalOficialSelecionadas), pra o preliminar não subtrair um valor diferente do
// que o card do mês oficial mostra. Sem cadeia oficial completa, cai na derivação antiga.
function numeradorMesIsoConsistente(wb, mes, ind){
  var k = mes.getFullYear()*12 + mes.getMonth();
  var v = mensalOficialSelecionadas(k, ind, 'numerador');
  if(v != null) return Math.max(0, v);
  return numeradorMesIsoOficial(wb, mes, ind);
}
// false = mês de M1 sem dado oficial usa o valor calculado direto da planilha (bate com as listas); true = modelo híbrido sobre a última janela oficial.
var NUMERADOR_M1_HIBRIDO = false;
function numeradorHibrido(wb, refMonth, ind){
  var m = new Date(refMonth.getFullYear(), refMonth.getMonth(), 1), L = null;
  for(var i = 1; i <= 3 && !L; i++){ var c = somaMesesJan(m, -i); if(numeradorOficialJanela(ind, c) != null) L = c; }
  if(!L) return null;
  var total = numeradorOficialJanela(ind, L);
  var iL = L.getFullYear()*12 + L.getMonth(), iM = m.getFullYear()*12 + m.getMonth();
  function mesDe(idx){ return new Date(Math.floor(idx/12), idx % 12, 1); }
  for(var j = iL - 3; j <= iM - 4; j++) total -= numeradorMesIsoConsistente(wb, mesDe(j), ind);
  for(var k = iL + 1; k <= iM; k++) total += numeradorMesIsoCalc(wb, mesDe(k), ind);
  return Math.max(0, total);
}

// Aplica (in-place) o override oficial em `data` (o objeto retornado por
// calcularIndicadoresDoPeriodo) pro mês/ano informados, considerando as
// equipes atualmente selecionadas (currentEquipes). Só substitui M1 (ou
// M2) quando TODAS as equipes selecionadas têm dado oficial pra aquele
// indicador/mês — com 2 equipes marcadas, soma numerador e denominador
// de ambas e recalcula a pontuação (mesma fórmula do painel: M1 =
// numerador/denominador; M2 = numerador/denominador×100). Sem dado
// oficial completo, o valor calculado pelo painel é mantido como está.
function aplicarOverrideOficial(data, ano, mesIdx, wb){
  // Guarda o valor CALCULADO pelo painel antes de qualquer substituição
  // — usado só pelo relatório de divergência (ver gerarPdfDivergenciaOficial),
  // pra poder comparar lado a lado com o valor oficial mesmo depois que
  // `data` já foi sobrescrito abaixo.
  data.numeradorM1Calculado = data.numeradorM1;
  data.denominadorM1Calculado = data.denominadorM1;
  data.m1Calculado = data.m1;
  data.numeradorM2Calculado = data.numeradorM2;
  data.denominadorM2Calculado = data.denominadorM2;
  data.m2Calculado = data.m2;
  ['M1','M2'].forEach(function(indicador){
    // Dados oficiais existem só por equipe: com restrição por unidade o M1 usa o calculado; o M2 não muda com unidade.
    if(indicador === 'M1' && filtroUnidadeAtivo()) return;
    var entradas = estadoApp.currentEquipes.map(function(eq){
      return estadoApp.officialOverrides[officialOverrideKey(eq.key, ano, mesIdx, indicador)];
    });
    if(!entradas.length || entradas.some(function(e){ return !e; })) return;
    var numerador = entradas.reduce(function(a,e){ return a+e.numerador; }, 0);
    var denominador = entradas.reduce(function(a,e){ return a+e.denominador; }, 0);
    if(indicador === 'M1'){
      var m1 = denominador ? (numerador/denominador) : null;
      data.numeradorM1 = numerador;
      data.denominadorM1 = denominador;
      data.m1 = m1;
      data.classificacaoM1 = classificarM1(m1);
      data.m1Oficial = true;
    } else {
      var m2 = denominador ? (numerador/denominador*100) : null;
      data.numeradorM2 = numerador;
      data.denominadorM2 = denominador;
      data.m2 = m2;
      data.classificacaoM2 = classificarM2(m2);
      data.m2Oficial = true;
    }
  });
  // M1/M2 de mês SEM dado oficial (preliminar): o numerador passa a ser montado em cima do
  // histórico oficial dos meses anteriores da mesma janela (ver numeradorHibrido).
  if(wb){
    var mesRef = new Date(ano, mesIdx, 1);
    // M1 preliminar usa o numerador CALCULADO da planilha (atendimentos individuais + participações coletivas dos 4 meses da janela,
    // o mesmo que as listas mostram). O modelo híbrido (janela oficial anterior − mês que sai + mês calculado) fica desligado aqui.
    if(!data.m1Oficial && NUMERADOR_M1_HIBRIDO && !filtroUnidadeAtivo()){
      var numHib1 = numeradorHibrido(wb, mesRef, 'M1');
      if(numHib1 != null){
        data.numeradorM1 = numHib1;
        data.m1 = data.denominadorM1 ? (numHib1/data.denominadorM1) : null;
        data.classificacaoM1 = classificarM1(data.m1);
        data.m1Hibrido = true;
      }
    }
    if(!data.m2Oficial){
      var numHib2 = numeradorHibrido(wb, mesRef, 'M2');
      if(numHib2 != null){
        // A parte do numerador que vem do oficial (sem detalhamento) é ação compartilhada que a planilha não
        // mostra; como todo numerador também é ação realizada, ela precisa entrar no denominador também.
        var extraOficialM2 = Math.max(0, numHib2 - (data.numeradorM2 || 0));
        data.denominadorM2Oficial = extraOficialM2;
        data.denominadorM2 = (data.denominadorM2 || 0) + extraOficialM2;
        data.numeradorM2 = numHib2;
        data.m2 = data.denominadorM2 ? (numHib2/data.denominadorM2*100) : null;
        data.classificacaoM2 = classificarM2(data.m2);
        data.m2Hibrido = true;
      }
    }
  }
  // Recalcula a síntese (pontos/nota/desempenho) com as classificações
  // já atualizadas acima — idêntico ao cálculo original quando não há
  // override (não altera nada nesse caso, só reexecuta a mesma fórmula).
  var pontosM1 = PONTOS_POR_CLASSE[data.classificacaoM1];
  var pontosM2 = PONTOS_POR_CLASSE[data.classificacaoM2];
  var pontosM1Pesados = pontosM1!==undefined ? pontosM1*6 : null;
  var pontosM2Pesados = pontosM2!==undefined ? pontosM2*4 : null;
  data.pontosM1 = pontosM1Pesados;
  data.pontosM2 = pontosM2Pesados;
  data.notaFinal = (pontosM1Pesados!=null && pontosM2Pesados!=null) ? (pontosM1Pesados+pontosM2Pesados) : null;
  data.desempenho = classificarDesempenho(data.notaFinal);
  return data;
}

// Wrapper usado em todo lugar que hoje calcula o resultado "com janela
// móvel" de um mês de referência (calcularIndicadoresDoPeriodo +
// calcularJanelaPeriodo) — aplica o override oficial (quando existir)
// logo em seguida, então o restante do painel (gauge, cards, médias,
// gráfico de Tendência) nem precisa saber se o valor veio calculado ou
// da aba oficial.
export function calcularJanelaComOverride(wb, refMonth){
  var res = calcularIndicadoresDoPeriodo(wb, calcularJanelaPeriodo(refMonth));
  aplicarOverrideOficial(res.data, refMonth.getFullYear(), refMonth.getMonth(), wb);
  return res;
}

export function filtrarLinhasPorEquipe(matrix, equipes){
  if(!matrix || !matrix.length) return matrix || [];
  var header = matrix[0];
  var idx = equipeColIndex(header);
  if(idx < 0) return matrix; // aba sem coluna de equipe: não filtra
  var keywords = equipes.map(function(eq){ return normalizeText(eq.matchKeyword || eq.suffix); });
  var linhas = matrix.slice(1).filter(function(r){
    var valor = normalizeText(r[idx]);
    return keywords.some(function(kw){ return valor.indexOf(kw) !== -1; });
  });
  return [header].concat(linhas);
}

// ---------- Filtro "Equipe - Unidade" (topo) ----------
// Valores distintos da coluna equipe_unidade (ex.: "EMULTI CENTRO - ARARINHA") que pertencem a
// alguma eMulti conhecida (EQUIPES), lidos das abas brutas já baixadas (sem filtro de equipe).
export function unidadesDisponiveisDasAbas(parsedPorAba){
  var vistos = {};
  var lista = [];
  Object.keys(parsedPorAba || {}).forEach(function(nomeAba){
    var m = parsedPorAba[nomeAba];
    if(!m || m.length < 2) return;
    var idx = equipeColIndex(m[0]);
    if(idx < 0) return;
    m.slice(1).forEach(function(r){
      var raw = String(r[idx] || '').trim();
      if(!raw) return;
      var norm = normalizeText(raw);
      if(vistos[norm]) return;
      if(!equipesDaUnidade(raw).length) return;
      vistos[norm] = true;
      lista.push(raw);
    });
  });
  lista.sort(function(a, b){ return a.localeCompare(b, 'pt-BR'); });
  return lista;
}

// eMulti(s) (EQUIPES) cuja palavra-chave aparece no valor da unidade — mesma regra de filtrarLinhasPorEquipe.
export function equipesDaUnidade(raw){
  var valor = normalizeText(raw);
  return EQUIPES.filter(function(eq){
    return valor.indexOf(normalizeText(eq.matchKeyword || eq.suffix)) !== -1;
  });
}

// Define currentUnidades a partir da seleção do filtro "Equipe - Unidade" (multisseleção, independente do
// filtro de Equipe). `selecionadas` vazio = todas. `disponiveis` = unidades das equipes atualmente marcadas.
// Só guarda a seleção quando ela REALMENTE restringe (se marcou todas, é o mesmo que não filtrar).
export function definirUnidadesSelecionadas(selecionadas, disponiveis){
  selecionadas = (selecionadas || []).filter(function(u){ return (disponiveis || []).indexOf(u) >= 0; });
  var todas = (disponiveis || []).length > 0 && selecionadas.length >= disponiveis.length;
  estadoApp.currentUnidades = (selecionadas.length && !todas) ? selecionadas.slice() : [];
}

// Unidades (valores de equipe_unidade) que pertencem às equipes atualmente marcadas.
export function unidadesDasEquipesAtuais(todas){
  return (todas || []).filter(function(u){
    return equipesDaUnidade(u).some(function(eq){
      return estadoApp.currentEquipes.some(function(c){ return c.key === eq.key; });
    });
  });
}

export function filtroUnidadeAtivo(){
  return !!(estadoApp.currentUnidades && estadoApp.currentUnidades.length);
}

// Restringe as linhas às unidades marcadas (coluna equipe_unidade). Sem unidades ativas, não filtra.
export function filtrarLinhasPorUnidade(matrix, unidades){
  if(!matrix || matrix.length < 2 || !unidades || !unidades.length) return matrix || [];
  var idx = equipeColIndex(matrix[0]);
  if(idx < 0) return matrix;
  var set = {};
  unidades.forEach(function(u){ set[normalizeText(u)] = true; });
  return [matrix[0]].concat(matrix.slice(1).filter(function(r){ return set[normalizeText(r[idx])]; }));
}

// Rótulo exibido no topo / histórico: só as equipes.
export function rotuloEquipeFiltro(){
  // Só a(s) equipe(s): as unidades marcadas ficam subentendidas (aparecem apenas no próprio filtro).
  return estadoApp.currentEquipes.map(function(e){ return e.label; }).join(' + ');
}

// Parser de CSV manual (RFC4180: respeita campos entre aspas, vírgulas e
// quebras de linha dentro de campos). Usado em vez do XLSX.read(string)
// porque a leitura automática de string do SheetJS não separava as
// linhas corretamente para o CSV retornado pelo endpoint gviz.
export function parseCsv(text){
  var rows = [];
  var row = [];
  var field = '';
  var inQuotes = false;
  for(var i=0; i<text.length; i++){
    var c = text[i];
    if(inQuotes){
      if(c === '"'){
        if(text[i+1] === '"'){ field += '"'; i++; }
        else { inQuotes = false; }
      } else {
        field += c;
      }
    } else {
      if(c === '"'){ inQuotes = true; }
      else if(c === ','){ row.push(field); field=''; }
      else if(c === '\r'){ /* ignora, quebra tratada no \n */ }
      else if(c === '\n'){ row.push(field); field=''; rows.push(row); row=[]; }
      else { field += c; }
    }
  }
  if(field.length || row.length){ row.push(field); rows.push(row); }
  return rows;
}

// Datas nas abas brutas vêm como texto dd/mm/aaaa (é assim que o script
// de extração grava). Também aceita aaaa-mm-dd como reforço, caso a
// célula tenha sido digitada nesse formato.
// As mesmas datas (texto) são lidas milhares de vezes por recálculo: guarda o
// resultado (como número) e devolve sempre um Date novo, pra ninguém alterar o do cache.
var dataBRCache = new Map();
export function parseBRDate(raw){
  var s = String(raw||"").trim();
  if(!s) return null;
  var ts = dataBRCache.get(s);
  if(ts === undefined){
    var d = null;
    var m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if(m) d = new Date(+m[3], +m[2]-1, +m[1]);
    else {
      m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
      if(m) d = new Date(+m[1], +m[2]-1, +m[3]);
    }
    ts = d ? d.getTime() : null;
    if(dataBRCache.size > 100000) dataBRCache.clear();
    dataBRCache.set(s, ts);
  }
  return ts === null ? null : new Date(ts);
}

export function fmtBRDate(d){
  if(!d) return "—";
  return String(d.getDate()).padStart(2,'0') + "/" + String(d.getMonth()+1).padStart(2,'0') + "/" + d.getFullYear();
}

export function withinPeriod(dateVal, inicio, fim){
  return dateVal && dateVal >= inicio && dateVal <= fim;
}

// Colunas "profissional 1", "profissional 2"... "profissional N" de Participantes Ativ. Coletiva,
// na ordem do número. O script de extração grava quantas colunas a maior atividade precisar
// (antes parava em 5), então não dá para fixar a lista. Não pega "equipe profissional N".
export function colsProfissionalNumeradas(headerRow){
  var achadas = [];
  (headerRow || []).forEach(function(h, i){
    var m = /^PROFISSIONAL[\s_]+(\d+)$/.exec(normalizeText(h).trim());
    if(m) achadas.push({i: i, n: +m[1]});
  });
  achadas.sort(function(a, b){ return a.n - b.n; });
  return achadas.map(function(a){ return a.i; });
}

export function colIndex(headerRow, name){
  var aliases = {
    data_hora: ['data_hora','data','date'],
    equipe_unidade: ['equipe_unidade','equipe - unidade','equipe  - unidade','equipe/unidade'],
    qtd_atendimentos: ['qtd_atendimentos','qtd de atendimentos','quantidade de atendimentos','atendimentos'],
    // Variações de nome pra coluna de tipo da Atividade Coletiva.
    tipo_atividade: ['tipo_atividade','tipo de atividade','tipo','tipo_da_atividade'],
    // Variações comuns pra "quantidade total de profissionais" e
    // "quantidade de profissionais envolvidos" na aba Resumo Atividade
    // Coletiva — sem isso, se o cabeçalho real da planilha vier escrito
    // diferente do esperado, nenhuma das duas colunas é encontrada e o
    // painel nunca consegue contar nenhuma atividade como compartilhada
    // (ver comentário em cima do cálculo de atividadesCompartilhadasListas).
    // ID da atividade (chave que liga "Resumo Atividade Coletiva" a
    // "Participantes Ativ. Coletiva") e total de profissionais da eMulti
    // vindo de Participantes.
    id_atividade: ['id_atividade','id atividade','id da atividade','codigo_atividade','codigo da atividade','cod_atividade','cod atividade','id_ativ','id','codigo'],
    responsavel: ['responsavel','responsavel atividade','responsavel da atividade'],
    total_prof_emulti: ['total de profissionails da emulti','total profissionails emulti','total_prof_emulti','total de profissionais da emulti','total de profissionais emulti','total profissionais emulti','qtd_profissionais_emulti','qtd total de profissionais da emulti','quantidade de profissionais da emulti'],
    qtd_total_profissionais: ['qtd_total_profissionais','quantidade total de profissionais','total de profissionais','qtd_de_profissionais','qtd total de profissionais'],
    qtd_profissionais_envolvidos: ['qtd_profissionais_envolvidos','profissionais_envolvidos','quantidade de profissionais envolvidos','nº de profissionais envolvidos','numero de profissionais envolvidos','profissionais envolvidos'],
    // Variação de nome pra coluna de participantes da aba Resumo Reuniões.
    qtd_participantes: ['qtd_participantes','quantidade de participantes','participantes','qtd de participantes'],
    // Coluna "Temas da reunião" da aba Resumo Reuniões (pode trazer mais de um tema na mesma célula).
    temas_reuniao: ['temas_reuniao','temas da reuniao','temas_da_reuniao','temas','tema','tema_reuniao','tema da reuniao'],
    // Coluna "Tipo" da reunião na aba Resumo Reuniões (códigos 01-03:
    // Reunião de Equipe, Reunião com outras equipes de saúde, Reunião
    // intersetorial/Conselho local de saúde/Controle social).
    tipo_reuniao: ['tipo_reuniao','tipo de reuniao','tipo_da_reuniao','tipo']
  };
  var wanted = String(name||'').trim().toLowerCase();
  var candidates = aliases[wanted] || [wanted];
  function key(v){ return String(v||'').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[ºª]/g,'').replace(/[-\s]+/g,'_'); }
  for(var i=0;i<headerRow.length;i++){
    var actual = key(headerRow[i]);
    for(var j=0;j<candidates.length;j++){
      if(actual === key(candidates[j])) return i;
    }
  }
  return -1;
}

// Coluna do profissional "Responsável" na aba "Participantes Ativ.
// Coletiva": SEMPRE a 4ª coluna (índice 3) da tabela — é onde esse
// profissional fica registrado nessa aba (junto com Profissional 1 a
// 5, na mesma linha). Não busca mais por nome de cabeçalho: a tentativa
// anterior de achar por nome ("responsavel"/"Responsável"/"Responsavel
// Atividade") não batia com o cabeçalho real da planilha e, pior,
// podia achar por engano outra coluna antes de chegar no fallback
// posicional — por isso a posição fixa é a fonte principal agora, com
// busca por nome só como reforço se a tabela tiver 4 colunas ou menos
// (não deveria acontecer nesta aba).
export function colRespParticipantes(headerRow){
  if(!headerRow) return -1;
  var porNome = colIndex(headerRow, "responsavel");
  if(headerRow.length > 3){
    // Posição fixa (4ª coluna) segue como fonte principal. Só abre mão dela
    // se o cabeçalho dessa coluna for claramente "Profissional 1..5" (a
    // planilha mudou de ordem) E existir outra coluna com nome exato de
    // responsável (nunca troca por busca aproximada).
    var h3 = normalizeText(headerRow[3]).trim();
    if(porNome >= 0 && porNome !== 3 && /^PROFISSIONAL\s*[1-5]$/.test(h3)) return porNome;
    return 3;
  }
  return porNome;
}

export function toInt(v){
  var n = parseInt(String(v===undefined||v===null?"":v).trim(), 10);
  return isNaN(n) ? 0 : n;
}

// Normaliza texto pra comparar tipo_atividade sem depender de acento,
// maiúscula/minúscula ou espaço/barra diferente ("Avaliação/Procedimento
// coletivo" vs "Avaliação / Procedimento Coletivo" etc.).
export function normalizarTexto(v){
  return String(v||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"")
    .toLowerCase().replace(/\s+/g," ").replace(/\s*\/\s*/g,"/").trim();
}

// Regra do M2 para REUNIÕES (Reunião de equipe, com outras equipes de saúde ou
// intersetorial — códigos 01-03): só entram no numerador como ação compartilhada
// quando o tema registrado é "Discussão de caso / Projeto terapêutico singular".
// A célula pode listar vários temas; basta um deles ser esse.
export function temaEhDiscussaoCasoPts(valor){
  var t = normalizarTexto(valor);
  return t.indexOf('discussao de caso') >= 0 || t.indexOf('projeto terapeutico singular') >= 0;
}
// "Reunião de equipe", "Reunião com outras equipes de saúde", "Reunião
// intersetorial…" — qualquer tipo de atividade que seja uma reunião.
export function tipoEhReuniao(valor){
  return normalizarTexto(valor).indexOf('reuniao') >= 0;
}

export var PONTOS_POR_CLASSE = {"Regular":0.25, "Suficiente":0.5, "Bom":0.75, "Ótimo":1};

// Mesmas cores dos "pills" de classificação (ver :root), usadas pra
// colorir a linha/rótulo de média de cada quadrimestre no gráfico de
// Tendência conforme a faixa em que a média cai.
var CLASS_COLOR = {"Regular":"#B5474B", "Suficiente":"#C68A3D", "Bom":"#6B8F71", "Ótimo":"#2F6F5E"};

// As faixas das Notas Metodológicas são "maior que" (Ótimo: M1 > 3 e M2 > 5; 5,00 NÃO é Ótimo). A classificação usa o
// valor já arredondado a 2 casas, o mesmo que aparece na tela (evita 5,00 virar Ótimo por ruído de ponto flutuante).
function arred2(v){ return Math.round(v*100 + 1e-9)/100; }
export function classificarM1(v){
  if(v===null) return "—";
  v = arred2(v);
  if(v>3) return "Ótimo";
  if(v>2) return "Bom";
  if(v>1) return "Suficiente";
  return "Regular";
}

export function classificarM2(v){
  if(v===null) return "—";
  v = arred2(v);
  if(v>5) return "Ótimo";
  if(v>2.5) return "Bom";
  if(v>1) return "Suficiente";
  return "Regular";
}

export function classificarDesempenho(nota){
  if(nota===null) return "—";
  if(nota>7.5) return "Ótimo";
  if(nota>=5) return "Bom";
  if(nota>2.5) return "Suficiente";
  return "Regular";
}

export var NOTAS_METODOLOGICAS = [
  "Cálculo feito pelo próprio painel, direto dos dados brutos extraídos do e-SUS PEC (Atendimentos + Registro Tardio + Atividade Coletiva + Reuniões) para esta equipe/EMULTI, seguindo as fórmulas das Notas Metodológicas M1 (NT 43/2026-CGIAD/DEAPS/SAPS/MS) e M2 (NT 44/2026-CGIAD/DEAPS/SAPS/MS), na janela dos últimos 4 meses (ver 'Período' no topo da página) — não um quadrimestre fixo do calendário.",
  "M1 usa NOME da pessoa (a nota oficial usa CPF/CNS) — pessoas diferentes com o mesmo nome seriam contadas como se fossem uma só.",
  "Atendimento individual (M1) só conta quando o profissional responsável (coluna 'profissional' da aba Atendimentos) está cadastrado na aba PROFISSIONAIS como sendo da eMulti — atendimentos de profissionais de fora da eMulti não entram no numerador.",
  "Participação coletiva (M1) conta para cada eMulti que tenha profissional seu na atividade, como RESPONSÁVEL ou como profissional SECUNDÁRIO (colunas Responsável e Profissional 1..N da aba Participantes Ativ. Coletiva, conferidas na aba PROFISSIONAIS). Ex.: responsável do Centro e secundário da Croatá: conta no Centro e na Croatá. A planilha traz a atividade só na eMulti do responsável; o painel copia a atividade para a eMulti de cada secundário. No 'Geral' ela conta uma vez só. Atividade sem nenhum profissional da eMulti fica fora da lista e do numerador.",
  "M2 oficial soma 3 componentes: atendimentos individuais compartilhados, atividades coletivas compartilhadas e compartilhamento de cuidado (PEC). Esta extração só consegue aproximar as parcelas de 'atividades coletivas' e 'reuniões'. Regra de ação compartilhada aplicada: pelo menos 1 profissional identificado (CNS/CPF) da eMulti — seja como responsável ou como profissional envolvido, não precisa ser especificamente o responsável — e 2 ou mais profissionais distintos no total; compartilhamentos com eSB ou com qualquer profissional da APS contam igual, desde que identificados. Ainda não é possível checar CBO/CNS propriamente ditos (só o cadastro da aba PROFISSIONAIS), nem aplicar a regra de descartar ação específica duplicada quando a mesma pessoa/grupo também teve ação compartilhada registrada no mesmo dia.",
  "Atendimentos individuais compartilhados NÃO são medidos aqui: a lista de Atendimentos não traz os profissionais secundários nem o horário simultâneo, e atendimento da mesma pessoa no mesmo dia por profissionais diferentes não comprova atendimento conjunto. Por isso todos os atendimentos individuais entram no denominador do M2 como específicos e nenhum entra no numerador. O compartilhamento de cuidado (PEC) NÃO entra aqui (não há aba equivalente) — por isso o M2 calculado tende a ficar ABAIXO do valor oficial. O denominador do M2 é o TOTAL de ações da eMulti no período: atendimentos individuais (todos contados como específicos) + atividades coletivas (todas, específicas e compartilhadas, incluindo reuniões) — sem contar solicitações de compartilhamento de cuidado no PEC, pelo mesmo motivo.",
  "Atividade Coletiva entra na eMulti quando ela tem profissional seu na atividade, como responsável ou como secundário (atividade sem ninguém da eMulti sai da lista e do cálculo), e só conta como 'compartilhada' quando tem 2 ou mais profissionais no total ('Qtd total de profissionais') — sem restrição de tipo de atividade, EXCETO reuniões (tipo 'Reunião de equipe' etc.): essas só contam quando o tema é 'Discussão de caso / Projeto terapêutico singular'; se a aba não trouxer coluna de temas, a reunião não entra no numerador.",
  "Reuniões (Resumo Reuniões) só contam pra M2 quando o 'Tipo' é Reunião de Equipe, Reunião com outras equipes de saúde ou Reunião intersetorial/Conselho local de saúde/Controle social (códigos 01-03) E têm 2+ participantes E o tema 'Discussão de caso / Projeto terapêutico singular' marcado na coluna 'Temas da reunião' (a célula pode ter vários temas). Reuniões que não batem essas condições aparecem no total de reuniões, mas não entram como 'compartilhadas'. Se a coluna de temas não existir na aba, NENHUMA reunião entra no numerador (o tema não pode ser confirmado). O total anual 'TOTAL RELATÓRIO AC', quando maior que a contagem detalhada, é um número fechado do relatório e não pode ser filtrado por tema.",
  "'Desempenho quadrimestral' usa a fórmula oficial da Nota Final do Componente III (Qualidade) para eMulti — NT 8/2026-DEAPS/SAPS/MS, Quadro 4: Nota final = pontos M1 × 6 + pontos M2 × 4 (pontos por classificação: Regular=0,25, Suficiente=0,5, Bom=0,75, Ótimo=1), classificada conforme o Quadro 6 da mesma nota: Regular ≤ 2,5, Suficiente > 2,5 e < 5, Bom ≥ 5 e ≤ 7,5, Ótimo > 7,5. O que NÃO é oficial aqui é o DADO de entrada: o M1 e o M2 usados nessa conta são os calculados por este painel a partir dos dados brutos (ver notas acima), não os valores publicados pelo Siaps — por isso o resultado exibido é uma aproximação do Componente III oficial, não o valor de cofinanciamento em si.",
  "Abandono consumado: o paciente precisa ter pelo menos 2 consultas. O painel calcula a mediana histórica do intervalo entre a 1ª e a 2ª consulta dos pacientes analisados e mede os dias desde a última consulta de cada paciente. Quando esse intervalo é maior que 3 vezes a mediana histórica, o paciente é classificado como abandono consumado.",
  "Classificação do acompanhamento: Em dia = dias desde a última consulta ≤ mediana; Em risco = dias desde a última consulta > mediana e ≤ 3 × mediana; Abandono consumado = dias desde a última consulta > 3 × mediana. O painel não usa um número fixo de dias: o limite é calculado dinamicamente com base no comportamento histórico dos pacientes incluídos nos filtros da aba Análises.",
  "Na aba Análises, a classificação considera o histórico inteiro ou os quadrimestres selecionados na própria aba Análises, e não necessariamente o filtro global de período.",
  "Coluna 'Equipe' (tabela Pessoas Atendidas): mostra a equipe/unidade do evento mais recente da pessoa (Atendimento ou Participação em Atividade Coletiva), respeitando o filtro de Mês próprio dessa tabela. Quando não há equipe preenchida, aparece '—'."
];

// Código que rodava no carregamento (ordem original preservada pelo main.js)
export function init_nucleo_dados(){
  PROFISSIONAIS_COMPARATIVO_EMULTI = [
    "FRANCISCA TEREZINHA ARAUJO",
    "ANNA ALLYNE ALVES CARVALHO",
    "ECLENE PAULO DOS SANTOS",
    "KELLE ROSSANNE LINHARES PAULO",
    "MARIA EVELINE PONTES MONTE",
    "CLECIANE NOBRE XIMENES",
    "KAROLINY MELO DE CASTRO",
    "IWDMILLY DE SOUSA LINHARES",
    "JOSE LUCAS CAETANO OLIVEIRA",
    "ALINE DE SOUSA ROSA",
    "MARCILENE ALVES DA SILVA",
    "HANNA LUIZA OLIVEIRA GOMES",
    "KARISE SANTOS VASCONCELOS",
    "LETÍCIA EMILLY MESQUITA DE SOUSA",
    "ANNA MAEVILLY LIRA LOPES MARTINS"
  ].map(normalizeText);
}

// ===== módulo: js/nucleo/listas-estado.js =====
// ======================================================================
// nucleo/listas-estado.js
// Estado das listas complementares e armazenamento local
// (módulo gerado a partir do app.js original — ver MODULOS.md)
// ======================================================================


// ---------- Listas complementares ----------
// As abas M1 e M2 mostram as MESMAS 7 tabelas, na mesma ordem.
function listasComplementaresNomes(){ return ["Atendimentos", "Participantes Ativ. Coletiva", "Pessoas atendidas", "Novas pessoas", "Busca-Ativa", "Resumo Reuniões", "Resumo Atividade Coletiva"].map(nomeListaRelacionada); }

export function m1ListNames(){ return listasComplementaresNomes(); }

export function m2ListNames(){ return listasComplementaresNomes(); }

 // nome da aba -> {headers, rows} | {error}
// Filtro de mês (multisseleção) das listas das abas M1/M2: por lista
// (chave = nome sufixado da aba), guarda o índice da coluna de data
// encontrada e os meses atualmente marcados (["" ] vazio = todos os
// meses). Persistem entre re-renders pra não perder a seleção do
// usuário a cada atualização dos dados.
export var listDateColIdx = {};

export var listMonthFilters = {};

// "Pessoas atendidas": true quando as colunas Data 4+ estão expandidas (por container+lista).
export var listDatasExpandidas = {};

// Modelo de dados de cada lista (M1/M2): {rows, view, sortCol, sortDir}.
// Só as linhas da página atual vão pro DOM (mesmo modelo de paginação da
// tabela "Pacientes em risco de abandono"); filtro/busca/ordenação/PDF
// trabalham sobre este modelo, não sobre <tr> escondidos.
export var listModel = {};

// Acha a coluna de data de uma lista bruta, testando os nomes usados
// nas abas de origem ("data" na maioria, "data_hora" em Atendimentos).
export function dateColIndexForList(headers){
  var idx = colIndex(headers, "data_hora");
  if(idx >= 0) return idx;
  return colIndex(headers, "data");
}

// Monta as opções de mês (mais recente primeiro) a partir dos valores
// de data realmente presentes nas linhas da lista.
export function monthOptionsForList(cached, dateColIdx){
  var seen = {}, months = [];
  cached.rows.forEach(function(r){
    var d = parseBRDate(r[dateColIdx]);
    if(!d) return;
    var v = monthOptionValue(d);
    if(!seen[v]){ seen[v] = true; months.push(new Date(d.getFullYear(), d.getMonth(), 1)); }
  });
  months.sort(function(a,b){ return b-a; });
  return months.map(function(d){ return {value: monthOptionValue(d), label: monthOptionLabel(d)}; });
}

export var STORAGE_KEY = "uploads";

export var STORAGE_AVAILABLE;

// Código que rodava no carregamento (ordem original preservada pelo main.js)
export function init_nucleo_listas_estado(){
  estadoApp.latestSheets = {};

  estadoApp.currentRecordId = null;

  STORAGE_AVAILABLE = !!(window.storage && typeof window.storage.get === 'function'
    && typeof window.storage.set === 'function');

  estadoApp.memoryHistory = [];
}

// ===== módulo: js/visual/gauge.js =====
// ======================================================================
// visual/gauge.js
// Gauge (meia-lua), faixas de classificação e ícones de status
// (módulo gerado a partir do app.js original — ver MODULOS.md)
// ======================================================================


// ---------- Gauge ----------
export function polar(cx,cy,r,angleDeg){
  var a = angleDeg * Math.PI/180;
  return {x: cx + r*Math.cos(a), y: cy - r*Math.sin(a)};
}

export function arcPath(cx,cy,r,startAngle,endAngle){
  var p1 = polar(cx,cy,r,startAngle);
  var p2 = polar(cx,cy,r,endAngle);
  var large = Math.abs(startAngle-endAngle) > 180 ? 1 : 0;
  return "M "+p1.x+" "+p1.y+" A "+r+" "+r+" 0 "+large+" 1 "+p2.x+" "+p2.y;
}

export function buildGauge(value, domainMax, bands, gaugeId){
  var cx=115,cy=100,r=92,thick=16;
  // Arco de 240° — mesma abertura usada nos mini-gauges da Visão geral
  // (ver ovRingSVG), aplicada aqui pros gauges grandes das abas M1/M2 (e
  // do card de desempenho individual, que reaproveita esta função). As
  // cores das faixas (b.color, vindas de arcHex/arcHexOv) continuam
  // exatamente as mesmas de antes.
  var GAUGE_SWEEP = 240;
  var GAUGE_START = 90 + GAUGE_SWEEP/2; // 210° (era 180°)
  var bandsSvg = bands.map(function(b){
    var a1 = GAUGE_START - (b.from/domainMax)*GAUGE_SWEEP;
    var a2 = GAUGE_START - (b.to/domainMax)*GAUGE_SWEEP;
    return '<path d="'+arcPath(cx,cy,r,a1,a2)+'" stroke="'+b.color+'" stroke-width="'+thick+'" fill="none" stroke-linecap="round"/>';
  }).join('');
  var frac = (value===null || value===undefined || isNaN(value)) ? 0 : Math.max(0, Math.min(1, value/domainMax));
  var targetAngle = GAUGE_START - frac*GAUGE_SWEEP;
  var needleRotation = 180 - targetAngle; // graus a girar o ponteiro (que nasce apontando p/ 0)
  var needleLen = r - thick/2 - 6;
  var tipBase = polar(cx,cy,needleLen,180);
  // Ponteiro é desenhado sempre apontando para "0" (esquerda) e a rotação até
  // o valor real é feita via CSS puro (animation + custom property), em vez
  // de depender de JS aplicar o transform depois — isso evita que o ponteiro
  // fique "zerado" caso a atualização via JS não rode a tempo/corretamente.
  var needleSvg = '<g id="'+gaugeId+'" class="gauge-needle" style="transform-origin:'+cx+'px '+cy+'px;--target-angle:'+needleRotation+'deg;">'
    + '<line x1="'+cx+'" y1="'+cy+'" x2="'+tipBase.x+'" y2="'+tipBase.y+'" stroke="#13241F" stroke-width="3" stroke-linecap="round"/>'
    + '<circle cx="'+cx+'" cy="'+cy+'" r="5.5" fill="#13241F"/></g>';
  // Altura do viewBox recalculada pra abertura de 240°: com cy=100 o topo
  // do arco (90°) encosta em y=0 e a ponta inferior das faixas (210°/-30°)
  // termina em y=154 — antes era um semicírculo puro (0 0 230 134); agora
  // as pontas descem abaixo do centro, então a caixa ficou mais alta pra
  // não cortar as bordas do arco (ver também .gauge-value no CSS, cujo
  // margin-top foi recalculado pra continuar "colado" no ponteiro).
  return '<svg class="gauge-svg" viewBox="0 0 230 154">'+bandsSvg+needleSvg+'</svg>';
}

export function animateGauges(){
  // Mantida como no-op por compatibilidade com as chamadas existentes em
  // renderDashboard(); a animação agora é 100% CSS (ver .gauge-needle).
}

export var CLASS_BANDS_M1;

export var CLASS_BANDS_M2;

var CLASS_BANDS_NOTA;

// Mesmas faixas, só que com a cor mais intensa (arcHexOv) — usadas
// apenas nos anéis da Visão geral (overviewCardHTML/ovRingSVG).
export var CLASS_BANDS_M1_OV;

export var CLASS_BANDS_M2_OV;

export var CLASS_BANDS_NOTA_OV;

export function gaugeLegendHTML(items){
  return '<div class="gauge-legend">' + items.map(function(it){
    return '<span><i style="background:'+it.color+'"></i>'+it.label+' '+it.cond+'</span>';
  }).join('') + '</div>';
}

export var LEGEND_M1;

export var LEGEND_M2;

var LEGEND_NOTA;

// ---------- Cartões da Visão geral (modelo "ícone + anel + evolução") ----------
// Cor por STATUS (não mais por indicador): o ícone, o anel e o badge de
// cada cartão seguem a classificação atual daquele indicador.
var OV_STATUS;

var OV_STATUS_FALLBACK = {accent:'#6b7280', badgeBg:'#f3f4f6', badgeText:'#374151', icon:'•', barColor:'#d1d5db'};

export function ovStatus(classe){ return OV_STATUS[classe] || OV_STATUS_FALLBACK; }

export var OV_ICONS = {
  pulse: '<path d="M3 12h4l2-7 4 14 2-7h6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  users: '<circle cx="8.5" cy="8" r="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M2.5 19c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="17" cy="9" r="2.4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M15.3 13.6c2.6.3 4.7 2.3 4.7 5.4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  share: '<path d="M8.2 11l7.6-4.2M8.2 13l7.6 4.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="6" cy="12" r="3" fill="currentColor"/><circle cx="18" cy="5.5" r="3" fill="currentColor"/><circle cx="18" cy="18.5" r="3" fill="currentColor"/>',
  trophy: '<path d="M7.5 4h9v5.2a4.5 4.5 0 0 1-9 0V4z" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M7.5 6H4.5v1.6A3 3 0 0 0 7.6 10.6M16.5 6h3v1.6a3 3 0 0 1-3.1 3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 13.8V17M8.5 20h7M9.5 17h5v3h-5z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  speed: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 12l4.5-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/>'
};

export function ovIconHTML(kind, st){
  return '<div class="ov-icon" style="background:'+st.badgeBg+';color:'+st.accent+';">'
    + '<svg viewBox="0 0 24 24">'+OV_ICONS[kind]+'</svg></div>';
}

// Código que rodava no carregamento (ordem original preservada pelo main.js)
export function init_visual_gauge(){
  CLASS_BANDS_M1 = [
    {from:0,to:1,classe:"Regular",color:arcHex("Regular")},
    {from:1,to:2,classe:"Suficiente",color:arcHex("Suficiente")},
    {from:2,to:3,classe:"Bom",color:arcHex("Bom")},
    {from:3,to:4,classe:"Ótimo",color:arcHex("Ótimo")}
  ];

  CLASS_BANDS_M2 = [
    {from:0,to:1,classe:"Regular",color:arcHex("Regular")},
    {from:1,to:2.5,classe:"Suficiente",color:arcHex("Suficiente")},
    {from:2.5,to:5,classe:"Bom",color:arcHex("Bom")},
    {from:5,to:8,classe:"Ótimo",color:arcHex("Ótimo")}
  ];

  CLASS_BANDS_NOTA = [
    {from:0,to:2.5,classe:"Regular",color:arcHex("Regular")},
    {from:2.5,to:5,classe:"Suficiente",color:arcHex("Suficiente")},
    {from:5,to:7.5,classe:"Bom",color:arcHex("Bom")},
    {from:7.5,to:10,classe:"Ótimo",color:arcHex("Ótimo")}
  ];

  CLASS_BANDS_M1_OV = [
    {from:0,to:1,classe:"Regular",color:arcHexOv("Regular")},
    {from:1,to:2,classe:"Suficiente",color:arcHexOv("Suficiente")},
    {from:2,to:3,classe:"Bom",color:arcHexOv("Bom")},
    {from:3,to:4,classe:"Ótimo",color:arcHexOv("Ótimo")}
  ];

  CLASS_BANDS_M2_OV = [
    {from:0,to:1,classe:"Regular",color:arcHexOv("Regular")},
    {from:1,to:2.5,classe:"Suficiente",color:arcHexOv("Suficiente")},
    {from:2.5,to:5,classe:"Bom",color:arcHexOv("Bom")},
    {from:5,to:8,classe:"Ótimo",color:arcHexOv("Ótimo")}
  ];

  CLASS_BANDS_NOTA_OV = [
    {from:0,to:2.5,classe:"Regular",color:arcHexOv("Regular")},
    {from:2.5,to:5,classe:"Suficiente",color:arcHexOv("Suficiente")},
    {from:5,to:7.5,classe:"Bom",color:arcHexOv("Bom")},
    {from:7.5,to:10,classe:"Ótimo",color:arcHexOv("Ótimo")}
  ];

  LEGEND_M1 = [
    {label:'Ótimo',      cond:'&gt; 3',           color:arcHex('Ótimo')},
    {label:'Bom',        cond:'&gt; 2 e ≤ 3',     color:arcHex('Bom')},
    {label:'Suficiente', cond:'&gt; 1 e ≤ 2',     color:arcHex('Suficiente')},
    {label:'Regular',    cond:'≤ 1',              color:arcHex('Regular')}
  ];

  LEGEND_M2 = [
    {label:'Ótimo',      cond:'&gt; 5%',              color:arcHex('Ótimo')},
    {label:'Bom',        cond:'&gt; 2,5% e ≤ 5%',     color:arcHex('Bom')},
    {label:'Suficiente', cond:'&gt; 1% e ≤ 2,5%',     color:arcHex('Suficiente')},
    {label:'Regular',    cond:'≤ 1%',                 color:arcHex('Regular')}
  ];

  LEGEND_NOTA = [
    {label:'Ótimo',      cond:'&gt; 7,5',            color:arcHex('Ótimo')},
    {label:'Bom',        cond:'≥ 5 e ≤ 7,5',         color:arcHex('Bom')},
    {label:'Suficiente', cond:'&gt; 2,5 e &lt; 5',   color:arcHex('Suficiente')},
    {label:'Regular',    cond:'≤ 2,5',               color:arcHex('Regular')}
  ];

  OV_STATUS = {
    'Ótimo':      {accent:arcHexOv('Ótimo'), badgeBg:'#eff6ff', badgeText:'#1e40af', icon:'★', barColor:arcHexOv('Ótimo')},
    'Bom':        {accent:arcHexOv('Bom'), badgeBg:'#dcfce7', badgeText:'#166534', icon:'↗', barColor:arcHexOv('Bom')},
    'Suficiente': {accent:arcHexOv('Suficiente'), badgeBg:'#ffedd5', badgeText:'#9a3412', icon:'→', barColor:arcHexOv('Suficiente')},
    'Regular':    {accent:arcHexOv('Regular'), badgeBg:'#fee2e2', badgeText:'#991b1b', icon:'↘', barColor:arcHexOv('Regular')}
  };
}

// ===== módulo: js/nucleo/utils.js =====
// ======================================================================
// nucleo/utils.js
// Formatação, escape, cores e textos de interpretação
// (módulo gerado a partir do app.js original — ver MODULOS.md)
// ======================================================================


// ---------- Helpers ----------
export function fmtInt(v){
  if(v===null||v===undefined||isNaN(v)) return "—";
  return Number(v).toLocaleString('pt-BR');
}

export function fmtDec(v,d){
  if(v===null||v===undefined||isNaN(v)) return "—";
  return Number(v).toLocaleString('pt-BR',{minimumFractionDigits:d,maximumFractionDigits:d});
}

export function fmtDate(ts){
  var d = new Date(ts);
  return d.toLocaleDateString('pt-BR') + " às " + d.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});
}

function shortDate(ts){
  var d = new Date(ts);
  return d.toLocaleDateString('pt-BR',{day:'2-digit',month:'2-digit'});
}

export function escapeHtml(s){
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

// Texto "completo" de uma célula pra busca/filtro-por-coluna/PDF: normalmente
// é só o texto renderizado (cell.textContent), mas algumas células (ex.: a
// coluna "Profissional" de "Pessoas Atendidas", que exibe só o profissional
// responsável + um badge "+N") guardam o valor original completo em
// data-cell-text (URI-encoded) — ver renderListCard — porque o texto
// renderizado na tela não é mais igual ao dado bruto usado pra filtrar.
function cellFullText(cell){
  if(!cell) return '';
  var raw = cell.getAttribute ? cell.getAttribute('data-cell-text') : null;
  if(raw === null || raw === undefined) return cell.textContent.trim();
  try{ return decodeURIComponent(raw); }catch(e){ return cell.textContent.trim(); }
}

// Debounce simples: só executa fn depois que o usuário parou de disparar
// o evento por `ms` milissegundos (ex.: parar de digitar). Evita
// recalcular uma lista inteira (potencialmente 1000+ linhas) a cada tecla.
export function debounce(fn, ms){
  var timer = null;
  return function(){
    var args = arguments, ctx = this;
    clearTimeout(timer);
    timer = setTimeout(function(){ fn.apply(ctx, args); }, ms);
  };
}

export function pillHex(c){ return CLASS_PILL_HEX[c] || "#9AA69E"; }

export function arcHex(c){ return CLASS_ARC_HEX[c] || "#9AA69E"; }

export function arcHexOv(c){ return CLASS_ARC_HEX_OV[c] || "#9AA69E"; }

export function arcHexOvAtiva(c){ return CLASS_ARC_HEX_OV_ATIVA[c] || "#9AA69E"; }

// Texto descritivo da caixa "Interpretação" do card de gauge das abas
// M1/M2, de acordo com a classificação atual do indicador.
var GAUGE_INTERPRETATION = {
  'Regular':    'indicando necessidade de atenção nas ações do programa.',
  'Suficiente': 'mostrando um desempenho satisfatório das ações do programa.',
  'Bom':        'mostrando um desempenho positivo das ações do programa.',
  'Ótimo':      'mostrando um desempenho excelente das ações do programa.'
};

export function gaugeInterpretationHTML(classLabel){
  var txt = GAUGE_INTERPRETATION[classLabel] || 'refletindo o desempenho atual das ações do programa.';
  return 'O indicador está em nível <b>'+(classLabel||'—')+'</b>, '+txt;
}

// Cabeçalho dos cards de Numerador/Denominador: ícone de pessoas +
// título + badge com o valor total, no modelo das imagens de referência.
export function compCardHeaderHTML(title, totalValue){
  return '<div class="comp-card-head">'
    + '<div class="comp-card-icon"><svg viewBox="0 0 24 24">'+OV_ICONS.users+'</svg></div>'
    + '<h4>'+title+'</h4>'
    + '<span class="comp-card-total">'+fmtInt(totalValue)+'</span>'
    + '</div>';
}

// ===== módulo: js/nucleo/multiselect.js =====
// ======================================================================
// nucleo/multiselect.js
// Componente createMultiSelect (Equipe / Quadrimestre / Mês)
// (módulo gerado a partir do app.js original — ver MODULOS.md)
// ======================================================================


// ---------- Multi-select arredondado (Equipe / Quadrimestre / Mês) ----------
// Componente genérico: em modo multi:true permite marcar vários valores
// (com "Selecionar tudo"/"Limpar" e tags abaixo do botão); em modo
// multi:false funciona como um "select" de valor único, mas com o
// mesmo visual arredondado — clicar numa opção troca a seleção e fecha.
export function createMultiSelect(container, cfg){
  cfg = cfg || {};
  var state = {options: [], selected: [], isOpen: false, searchTerm: ''};
  container.innerHTML =
      '<button type="button" class="ms-btn">'
    +   '<span class="ms-btn-text"></span>'
    +   '<svg class="ms-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 9l6 6 6-6"/></svg>'
    + '</button>'
    + '<div class="ms-panel" style="display:none;"></div>';
    // Obs.: não existe mais uma caixa de "tags" fora do botão listando
    // cada valor selecionado (cfg.showTags é ignorado de propósito) — o
    // valor selecionado só aparece DENTRO do próprio filtro (ms-btn-text,
    // abaixo, ex.: "3 selecionados"), nunca plotado fora dele. Vale pra
    // todo filtro (Profissional, Equipe, Mês, coluna etc.) em todas as
    // tabelas do painel, já que todas usam este mesmo componente.
  var btn = container.querySelector('.ms-btn');
  var btnText = container.querySelector('.ms-btn-text');
  var panel = container.querySelector('.ms-panel');
  var tagsBox = container.querySelector('.ms-tags');

  function labelFor(value){
    var found = state.options.filter(function(o){ return o.value===value; })[0];
    return found ? found.label : value;
  }

  function renderTags(){
    if(!tagsBox) return;
    if(!cfg.multi || state.selected.length<2){ tagsBox.innerHTML=''; return; }
    tagsBox.innerHTML = state.selected.map(function(v){
      return '<span class="ms-tag" data-value="'+escapeHtml(v)+'">'+escapeHtml(labelFor(v))
        + '<button type="button" data-remove="'+escapeHtml(v)+'">'
        +   '<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M18 6L6 18M6 6l12 12"/></svg>'
        + '</button></span>';
    }).join('');
    tagsBox.querySelectorAll('[data-remove]').forEach(function(b){
      b.addEventListener('click', function(e){
        e.stopPropagation();
        setSelected(state.selected.filter(function(v){ return v!==b.getAttribute('data-remove'); }));
      });
    });
  }

  function render(){
    var selLabels = state.selected.map(labelFor);
    btnText.textContent = selLabels.length===0 ? (cfg.placeholder || 'Todos')
      : (cfg.multi && selLabels.length>1 ? selLabels.length+' selecionados' : selLabels.join(', '));
    container.classList.toggle('ms-has-value', selLabels.length>0);
    btn.classList.toggle('ms-open', state.isOpen);
    renderTags();

    if(!state.isOpen){ panel.style.display='none'; panel.innerHTML=''; return; }
    panel.style.display='block';

    var term = state.searchTerm.toLowerCase();
    var filtered = !term ? state.options : state.options.filter(function(o){
      return o.label.toLowerCase().indexOf(term) >= 0;
    });

    var html = '';
    if(cfg.search){
      html += '<div class="ms-search-wrap"><input type="text" class="ms-search" placeholder="Buscar…" value="'+escapeHtml(state.searchTerm)+'"></div>';
    }
    if(cfg.multi){
      html += state.selected.length>0
        ? '<button type="button" class="ms-action" data-action="clear">Limpar seleção</button>'
        : '<button type="button" class="ms-action" data-action="all">Selecionar tudo</button>';
    }
    html += '<div class="ms-list">';
    html += filtered.length===0
      ? '<div class="ms-empty">Nenhum resultado encontrado</div>'
      : filtered.map(function(o){
          var checked = state.selected.indexOf(o.value)>=0;
          return '<button type="button" class="ms-option'+(checked?' ms-option-checked':'')+'" data-value="'+escapeHtml(o.value)+'">'
            + '<span class="ms-option-label">'+escapeHtml(o.label)+'</span>'
            + (checked ? '<svg class="ms-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 6L9 17l-5-5"/></svg>' : '')
            + '</button>';
        }).join('');
    html += '</div>';
    panel.innerHTML = html;

    // Abre pra cima quando não cabe embaixo (mesmo comportamento do
    // <select> nativo do navegador, usado no "Filtrar por coluna…"):
    // sem isso, este painel customizado sempre abria pra baixo, mesmo
    // perto do fim da tela, cortando a lista ou saindo da viewport —
    // vale pra todo filtro deste componente (Mês, Equipe, Profissional
    // etc.) em qualquer tabela, já que todas usam createMultiSelect.
    panel.classList.remove('ms-panel-up');
    var btnRect = btn.getBoundingClientRect();
    var espacoAbaixo = window.innerHeight - btnRect.bottom;
    var espacoAcima = btnRect.top;
    if(panel.offsetHeight > espacoAbaixo && espacoAcima > espacoAbaixo){
      panel.classList.add('ms-panel-up');
    }

    var searchInput = panel.querySelector('.ms-search');
    if(searchInput){
      searchInput.focus();
      var pos = state.searchTerm.length;
      searchInput.setSelectionRange(pos,pos);
      searchInput.addEventListener('input', function(){ state.searchTerm = searchInput.value; render(); });
    }
    var actionBtn = panel.querySelector('.ms-action');
    if(actionBtn){
      actionBtn.addEventListener('click', function(){
        if(actionBtn.getAttribute('data-action')==='clear') setSelected([]);
        else setSelected(filtered.map(function(o){ return o.value; }));
      });
    }
    panel.querySelectorAll('.ms-option').forEach(function(elOpt){
      elOpt.addEventListener('click', function(){
        var v = elOpt.getAttribute('data-value');
        if(cfg.multi){
          var next = state.selected.indexOf(v)>=0
            ? state.selected.filter(function(x){ return x!==v; })
            : state.selected.concat([v]);
          setSelected(next);
        } else {
          state.isOpen = false;
          setSelected([v]);
        }
      });
    });
  }

  // Aplicação do filtro SEM travar a tela: o clique atualiza o visual na hora
  // (marca/desmarca, fecha o painel) e o recálculo pesado do painel (onChange)
  // roda DEPOIS, num timer — assim o navegador consegue pintar antes de
  // bloquear a thread. No modo multi, vários cliques seguidos viram UM só
  // recálculo (debounce); fechar o painel aplica na hora.
  var commitTimer = null, commitPending = false;
  function commit(){
    if(commitTimer){ clearTimeout(commitTimer); commitTimer = null; }
    if(!commitPending) return;
    commitPending = false;
    if(cfg.onChange) cfg.onChange(state.selected.slice());
  }
  function scheduleCommit(ms){
    commitPending = true;
    if(commitTimer) clearTimeout(commitTimer);
    commitTimer = setTimeout(commit, ms);
  }

  function setSelected(values, silent){
    state.selected = values;
    render();
    if(!silent) scheduleCommit(cfg.multi ? 500 : 40);
  }

  btn.addEventListener('click', function(){
    state.isOpen = !state.isOpen;
    state.searchTerm = '';
    render();
    if(!state.isOpen && commitPending) scheduleCommit(40); // fechou: aplica já
  });
  document.addEventListener('mousedown', function(e){
    if(state.isOpen && !container.contains(e.target)){
      state.isOpen = false;
      state.searchTerm = '';
      render();
      if(commitPending) scheduleCommit(40); // clicou fora: aplica já
    }
  });

  return {
    setOptions: function(opts){ state.options = opts; render(); },
    setSelected: function(values){ setSelected(values, true); },
    getSelected: function(){ return state.selected.slice(); }
  };
}

// ===== módulo: js/visual/painel-kpi.js =====
// ======================================================================
// visual/painel-kpi.js
// Painel "número grande", legenda e cartões da Visão geral (anel)
// (módulo gerado a partir do app.js original — ver MODULOS.md)
// ======================================================================


// ---------- Painel "número grande" (substitui os gauges/anéis) ----------
// Cada indicador agora mostra o resultado como um número grande dentro de
// um painel suave na cor do status (Ótimo/Bom/Suficiente/Regular), com o
// ícone em círculo ao lado e a legenda "X ÷ Y" logo abaixo. As cores vêm
// de ovStatus() — as mesmas do badge e da borda do cartão.
function injectKpiStyles(){
  if(document.getElementById('kpiPanelStyles')) return;
  var css = ''
    + '.kpi-head{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}'
    + '.kpi-head-title{margin:0;font-size:15px;font-weight:700;line-height:1.25}'
    + '.kpi-panel{border-radius:18px;padding:16px 14px 14px;margin:12px 0 14px;text-align:center;'
    +   'background:var(--kpi-bg);background:color-mix(in srgb,var(--kpi-bg) 45%,#fff)}'
    + '.kpi-main{display:flex;align-items:center;justify-content:center;gap:clamp(10px,2vw,18px)}'
    + '.kpi-icon{flex:none;width:clamp(38px,4vw,48px);height:clamp(38px,4vw,48px);border-radius:50%;'
    +   'display:grid;place-items:center;color:var(--kpi-accent);'
    +   'background:var(--kpi-bg);background:color-mix(in srgb,var(--kpi-accent) 14%,transparent)}'
    + '.kpi-icon svg{width:50%;height:50%}'
    + '.kpi-value{font-weight:800;font-size:clamp(30px,3.6vw,44px);line-height:1;letter-spacing:-.02em;'
    +   'color:var(--kpi-accent);font-variant-numeric:tabular-nums}'
    + '.kpi-value .unit{font-size:.45em;font-weight:700;letter-spacing:0;margin-left:.08em}'
    + '.kpi-donut{flex:none;display:flex;flex-direction:column;align-items:center;gap:2px}'
    + '.kpi-donut svg{width:clamp(70px,6.8vw,86px);height:auto;display:block}'
    + '.kpi-donut-label{font-size:10.5px;line-height:1.1;font-weight:600;color:var(--kpi-accent);opacity:.85;white-space:nowrap}'
    + '.kpi-caption{margin:12px 0 0;font-size:14px;line-height:1.35;color:var(--ink,#2b3a35);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}';
  var el = document.createElement('style');
  el.id = 'kpiPanelStyles';
  el.textContent = css;
  document.head.appendChild(el);
}

// Legenda do painel sempre em UMA linha: se o texto não cabe na largura
// do card, a fonte encolhe (de 14px até no mínimo 9px) até caber. Roda
// sempre que o DOM muda (cards re-renderizados) e quando o painel muda
// de tamanho (resize da janela, troca de aba que estava oculta).
var kpiFitRO;

function fitKpiCaptions(fromRO){
  var caps = document.querySelectorAll('.kpi-caption');
  Array.prototype.forEach.call(caps, function(cap){
    if(kpiFitRO && !fromRO && cap.parentNode) kpiFitRO.observe(cap.parentNode);
    if(!cap.clientWidth) return; // aba oculta: reajusta quando ficar visível
    cap.style.fontSize = '';
    var size = parseFloat(getComputedStyle(cap).fontSize) || 14;
    while(cap.scrollWidth > cap.clientWidth + 0.5 && size > 9){
      size -= 0.5;
      cap.style.fontSize = size + 'px';
    }
  });
}

var kpiFitDebounced;

// Meta "Ótimo" de cada escala (o valor a partir do qual o indicador vira
// Ótimo — ver OV_LEGEND_*): M1 > 3 (escala 0–4), M2 > 5% (escala 0–8),
// Desempenho = nota 10 (máxima da escala 0–10). 100% do donut = esse valor atingido.
var KPI_META_OTIMA = {4:3, 8:5, 10:10};

function kpiDonutHTML(value, domainMax, st){
  var meta = KPI_META_OTIMA[domainMax];
  if(value==null || isNaN(value) || !meta) return '';
  // 100% só quando a meta Ótimo é de fato atingida: M1 e M2 exigem valor MAIOR que a meta
  // (> 3 e > 5%); a nota de Desempenho (escala 0–10) chega a 100% em 10. Abaixo disso o
  // percentual é truncado (nunca arredonda pra cima) e fica no máximo em 99% — ex.: M2 4,99%
  // = 99%, não 100%.
  var otimoAtingido = (domainMax===10) ? (value >= meta) : (value > meta);
  var pct = otimoAtingido ? 100 : Math.min(99, Math.max(0, Math.floor((value/meta)*100 + 1e-9)));
  var frac = pct/100;
  var r = 26, c = 2*Math.PI*r;
  // Rótulo e tooltip deixam explícita a regra do anel. No M1/M2, 100% = o valor
  // passou do piso da faixa Ótimo (> 3 / > 5%), que é aberta para cima — não é um
  // teto. Na nota de Desempenho, 100% = nota 10 (máxima da escala).
  var sufixo = domainMax===8 ? '%' : '';
  var pisoTxt = '&gt; '+fmtDec(meta,0)+sufixo;
  var rotulo, dica;
  if(domainMax===10){
    rotulo = 'da nota máxima';
    dica = fmtDec(pct,0)+'% da nota máxima (100% = nota 10). Faixa Ótimo: nota > 7,5.';
  } else if(otimoAtingido){
    rotulo = 'faixa Ótimo atingida';
    dica = 'Passou do piso da faixa Ótimo ('+pisoTxt+'). A faixa Ótimo é aberta para cima: não há meta acima dela.';
  } else {
    rotulo = 'do piso Ótimo ('+pisoTxt+')';
    dica = fmtDec(pct,0)+'% do piso da faixa Ótimo. 100% = passar de '+fmtDec(meta,0)+sufixo+'.';
  }
  // Anel também na cor da borda (st.accent), igual ao número grande —
  // st.badgeText ficou só pro texto do selo "→ Suficiente" etc.
  return '<div class="kpi-donut" title="'+dica+'">'
    + '<svg viewBox="0 0 64 64">'
    +   '<circle cx="32" cy="32" r="'+r+'" fill="none" stroke="'+st.accent+'" stroke-opacity=".16" stroke-width="8"/>'
    +   '<circle cx="32" cy="32" r="'+r+'" fill="none" stroke="'+st.accent+'" stroke-width="8" stroke-linecap="round"'
    +     ' stroke-dasharray="'+(frac*c).toFixed(2)+' '+c.toFixed(2)+'" transform="rotate(-90 32 32)"/>'
    +   '<text x="32" y="36.5" text-anchor="middle" font-size="13" font-weight="800" fill="'+st.accent+'">'+fmtDec(pct,0)+'%</text>'
    + '</svg>'
    + '<span class="kpi-donut-label">'+rotulo+'</span>'
    + '</div>';
}

// Ícone do painel por indicador: M1 (pulse) → pessoas, M2 (users) → compartilhamento, Desempenho → troféu.
export function kpiPanelIcon(kind){ return kind==='pulse' ? 'users' : (kind==='users' ? 'share' : 'trophy'); }

export function kpiPanelHTML(st, iconKind, valueHtml, caption, value, domainMax){
  // Número grande, ícone e "% da meta" usam a MESMA cor da borda do
  // cartão (st.accent) — antes usavam st.badgeText, que é uma cor à
  // parte (pensada pro contraste do badge "→ Suficiente" etc.) e por
  // isso destoava da borda em alguns status (ex.: Suficiente ficava
  // avermelhado enquanto a borda é laranja).
  return '<div class="kpi-panel" style="--kpi-accent:'+st.accent+';--kpi-bg:'+st.badgeBg+';">'
    +   '<div class="kpi-main">'
    +     '<div class="kpi-icon"><svg viewBox="0 0 24 24">'+OV_ICONS[iconKind]+'</svg></div>'
    +     '<div class="kpi-value">'+valueHtml+'</div>'
    +     kpiDonutHTML(value, domainMax, st)
    +   '</div>'
    +   (caption ? '<p class="kpi-caption">'+caption+'</p>' : '')
    + '</div>';
}

// Anel de progresso (valor ÷ domainMax) — usado no lugar do arco meia-lua
// nos cartões da Visão geral.
function ovRingSVG(value, domainMax, bands, classeAtual, st, gaugeId){
  // Arco de 240° (era meia lua de 180°): faixas proporcionais ao
  // domainMax, só a faixa do valor atual em cor cheia, as demais
  // esmaecidas, e um ponteiro indicando a posição exata do valor.
  // GAUGE_SWEEP/GAUGE_START controlam a abertura — as cores das faixas
  // continuam exatamente as mesmas de antes (vêm de b.color/st.accent).
  // cy foi recalculado pra o topo do arco (90°) encostar em y=0, e h
  // aumentado pra caber as pontas do arco (que agora descem abaixo do
  // centro) mais os mesmos 24px de "vão" reservados na base pro número
  // grande (.ov-value) continuar mordendo o mesmo espaço via margin-top
  // negativo (ver .ov-value no CSS) — nada mudou nesse comportamento.
  var GAUGE_SWEEP = 240;
  var GAUGE_START = 90 + GAUGE_SWEEP/2; // 210° (era 180°)
  var w=140, h=125, cx=70, cy=65, r=58, thick=14;
  if(!bands || !bands.length){
    // fallback: se não vier bands, desenha só uma faixa cheia até o valor
    // (mesma lógica de antes, agora em formato de 240°).
    var frac0 = (value==null || !domainMax) ? 0 : Math.max(0, Math.min(1, value/domainMax));
    var a0 = GAUGE_START - frac0*GAUGE_SWEEP;
    return '<svg class="gauge-svg ov-ring-svg" viewBox="0 0 '+w+' '+h+'">'
      + '<path d="'+arcPath(cx,cy,r,GAUGE_START,GAUGE_START-GAUGE_SWEEP)+'" stroke="'+st.badgeBg+'" stroke-width="'+thick+'" fill="none"/>'
      + '<path d="'+arcPath(cx,cy,r,GAUGE_START,a0)+'" stroke="'+st.accent+'" stroke-width="'+thick+'" fill="none" stroke-linecap="round"/>'
      + '</svg>';
  }
  var bandsSvg = bands.map(function(b){
    var a1 = GAUGE_START - (b.from/domainMax)*GAUGE_SWEEP;
    var a2 = GAUGE_START - (b.to/domainMax)*GAUGE_SWEEP;
    var ativa = (b.classe === classeAtual);
    // Faixa do resultado atual: cor mais saturada (arcHexOvAtiva) e
    // opacidade cheia. Demais faixas (fora do intervalo): cor normal
    // (b.color/arcHexOv), bem mais esmaecidas (opacidade baixa).
    var cor = ativa ? arcHexOvAtiva(b.classe) : b.color;
    return '<path d="'+arcPath(cx,cy,r,a1,a2)+'" stroke="'+cor+'" stroke-width="'+thick+'" fill="none" stroke-opacity="'+(ativa?1:0.28)+'"/>';
  }).join('');
  var frac = (value===null || value===undefined || isNaN(value)) ? 0 : Math.max(0, Math.min(1, value/domainMax));
  var targetAngle = GAUGE_START - frac*GAUGE_SWEEP;
  var needleRotation = 180 - targetAngle; // graus a girar o ponteiro (que nasce apontando p/ 0)
  var needleLen = r - thick/2 - 5;
  var tipBase = polar(cx,cy,needleLen,180);
  // Ponteiro sempre desenhado apontando pra "0" (esquerda) e girado até o
  // valor real via CSS (.gauge-needle + --target-angle) — mesma técnica
  // usada no gauge de 240° das abas M1/M2, pra ter o mesmo efeito de
  // movimento em vez de aparecer já na posição final.
  var needleSvg = '<g id="'+gaugeId+'" class="gauge-needle" style="transform-origin:'+cx+'px '+cy+'px;--target-angle:'+needleRotation+'deg;">'
    + '<line x1="'+cx+'" y1="'+cy+'" x2="'+tipBase.x+'" y2="'+tipBase.y+'" stroke="#13241F" stroke-width="2.5" stroke-linecap="round"/>'
    + '<circle cx="'+cx+'" cy="'+cy+'" r="4.5" fill="#13241F"/></g>';
  return '<svg class="gauge-svg ov-ring-svg" viewBox="0 0 '+w+' '+h+'">'+bandsSvg+needleSvg+'</svg>';
}

// Régua de faixas (Regular → Ótimo) no rodapé do card, cada chip com a
// cor do respectivo status.
export function ovLegendHTML(items){
  var out = items.map(function(it){
    var st = ovStatus(it.classe);
    return '<div class="ov-legend-item">'
      + '<span class="ov-legend-swatch" style="background:'+st.barColor+';"></span>'
      + '<span class="ov-legend-text"><b>'+it.cond+'</b> '+it.classe+'</span>'
      + '</div>';
  }).join('');
  return '<div class="ov-legend">'+out+'</div>';
}

export var OV_LEGEND_M1 = [
  {classe:'Regular',    cond:'≤ 1'},
  {classe:'Suficiente', cond:'&gt; 1 e ≤ 2'},
  {classe:'Bom',        cond:'&gt; 2 e ≤ 3'},
  {classe:'Ótimo',      cond:'&gt; 3'}
];

export var OV_LEGEND_M2 = [
  {classe:'Regular',    cond:'≤ 1%'},
  {classe:'Suficiente', cond:'&gt; 1% e ≤ 2,5%'},
  {classe:'Bom',        cond:'&gt; 2,5% e ≤ 5%'},
  {classe:'Ótimo',      cond:'&gt; 5%'}
];

export var OV_LEGEND_NOTA = [
  {classe:'Regular',    cond:'≤ 2,5'},
  {classe:'Suficiente', cond:'&gt; 2,5 e &lt; 5'},
  {classe:'Bom',        cond:'≥ 5 e ≤ 7,5'},
  {classe:'Ótimo',      cond:'&gt; 7,5'}
];

// Código que rodava no carregamento (ordem original preservada pelo main.js)
export function init_visual_painel_kpi(){
injectKpiStyles();

  kpiFitRO = window.ResizeObserver ? new ResizeObserver(debounce(function(){ fitKpiCaptions(true); }, 60)) : null;

  kpiFitDebounced = debounce(function(){ fitKpiCaptions(false); }, 30);

if(window.MutationObserver){
    new MutationObserver(kpiFitDebounced).observe(document.body, {childList:true, subtree:true});
  }

window.addEventListener('resize', kpiFitDebounced);

kpiFitDebounced();
}

// ===== módulo: js/nucleo/seletores-periodo.js =====
// ======================================================================
// nucleo/seletores-periodo.js
// Série de tendência e seletores de Ano / Quadrimestre / Mês
// (módulo gerado a partir do app.js original — ver MODULOS.md)
// ======================================================================


// Série pra tendência: um ponto por mês (os últimos TREND_MESES meses,
// terminando no mês de referência selecionado), cada um com sua PRÓPRIA
// janela móvel de JANELA_MESES meses (não é o mesmo período repetido).
export function calcularSerieTendencia(wb, refMonth, n){
  var pontos = [];
  for(var i=n-1; i>=0; i--){
    var mes = addMonths(refMonth, -i);
    var janela = calcularJanelaPeriodo(mes);
    var res = calcularJanelaComOverride(wb, mes);
    pontos.push({
      mes:mes, m1:res.data.m1, m2:res.data.m2,
      numeradorM1: res.data.numeradorM1, denominadorM1: res.data.denominadorM1,
      atendimentosIndividuais: res.data.atendimentosIndividuais, participacoesColetivas: res.data.participacoesColetivas,
      numeradorM2: res.data.numeradorM2, denominadorM2: res.data.denominadorM2,
      notaFinal: res.data.notaFinal,
      // Debug: de onde veio "atividades coletivas compartilhadas" NESTE
      // mês — da contagem detalhada (Resumo Atividade Coletiva) ou do
      // total mensal já consolidado (TOTAL RELATÓRIO AC), e os dois
      // valores brutos, pra dar visibilidade quando o painel mostrar um
      // número menor do que o esperado (ver comentário em
      // calcularIndicadoresDoPeriodo sobre atividadesCompartilhadasFonte).
      // IMPORTANTE: atividadesCompartilhadas é só UMA PARTE do
      // numeradorM2 (a outra é reunioesCompartilhadas) — os dois vêm
      // separados aqui pra não dar a entender que o numerador INTEIRO
      // veio da AC quando só a parte de atividades coletivas veio.
      atividadesCompartilhadas: res.data.atividadesCompartilhadas,
      atividadesCompartilhadasFonte: res.data.atividadesCompartilhadasFonte,
      atividadesCompartilhadasListas: res.data.atividadesCompartilhadasListas,
      atividadesTotaisFonte: res.data.atividadesTotaisFonte,
      atividadesTotaisListas: res.data.atividadesTotaisListas,
      totalRelatorioAc: res.data.totalRelatorioAc,
      reunioesCompartilhadas: res.data.reunioesCompartilhadas,
      // Campos usados só pelo relatório de divergência oficial: valor
      // que o painel calcularia sem o override, e se este ponto teve
      // (ou não) override oficial aplicado — ver aplicarOverrideOficial.
      m1Oficial: !!res.data.m1Oficial, m2Oficial: !!res.data.m2Oficial,
      // Linha cinza "Preliminar" do M1 = valor CALCULADO só com a planilha (numerador calculado ÷ pessoas
      // calculadas), o mesmo do relatório de divergência (ex.: Centro fev/26 = 1.006 ÷ 511 = 1,97).
      // Antes misturava o numerador OFICIAL com o denominador calculado (875 ÷ 511 = 1,71), o que jogava
      // o ponto pra baixo da escala nos meses com dado oficial.
      m1Prelim: res.data.m1Calculado,
      numeradorM1Calculado: res.data.numeradorM1Calculado, denominadorM1Calculado: res.data.denominadorM1Calculado, m1Calculado: res.data.m1Calculado,
      numeradorM2Calculado: res.data.numeradorM2Calculado, denominadorM2Calculado: res.data.denominadorM2Calculado, m2Calculado: res.data.m2Calculado,
      janela:janela
    });
  }
  // Meses futuros NÃO são mais projetados: a janela móvel deles já é o dado real
  // (ex.: dez/2026 = set+out+nov, pois dezembro ainda é zero), tanto no M1 quanto no M2.
  return pontos;
}

// Valor de CADA mês sozinho (sem a janela móvel de 4 meses) — vai entre parênteses nos cards
// mensais (Visão geral, M1 e M2). Preenche p.mensal = {numM1, denM1, m1, numM2, denM2, m2}.
//
// Mês SEM dado oficial (preliminar): é o cálculo do próprio mês na planilha.
// Mês OFICIAL: a janela oficial (4 meses) vem da SIAPS-OFICIAL, que não é a soma dos meses
// calculados da planilha. O mês é obtido SÓ POR SUBTRAÇÃO das janelas oficiais, equipe por equipe:
//   mês(k) = janela(k) − mês(k−1) − mês(k−2) − mês(k−3)      (= janela(k) − janela(k−1) + mês(k−4))
// Ponto de partida (decisão do usuário): os dados oficiais só existem a partir de jan/2025
// (Pedreira, a partir de ago/2025); os meses anteriores a isso valem 0. Sem arredondamento: tudo
// inteiro e a soma dos 4 meses é exatamente a janela. Como jan/2025 das equipes Centro e Croatá
// na verdade já traz meses de 2024, alguns denominadores mensais saem negativos — a cadeia
// segue SEM correção (pra o resto continuar exato) e o card mostra 0 nesses casos.
// Vale pro numerador e denominador do M2 e pro numerador do M1 (somam entre meses). O denominador
// do M1 conta PESSOAS DISTINTAS (não soma entre meses): fica o calculado do mês.
var INICIO_OFICIAL_EQUIPE = {centro: 2025*12+0, croata: 2025*12+0, pedreira: 2025*12+7};
// Janelas oficiais de 2025 (M2), por equipe, índice 0 = jan ... 11 = dez (null = sem dado).
// Usadas quando a aba SIAPS-OFICIAL não traz 2025.
var HISTORICO_OFICIAL_2025 = {
  centro: {M2:{
    num:[1,1,1,2,2,2,12,27,28,37,31,16],
    den:[1241,1276,1353,1526,1660,1820,2039,2290,2136,2012,1686,1166]}},
  croata: {M2:{
    num:[0,0,1,1,1,1,0,0,6,14,15,15],
    den:[233,222,220,318,365,410,407,271,302,386,535,697]}},
  pedreira: {M2:{
    num:[null,null,null,null,null,null,null,1,1,11,17,22],
    den:[null,null,null,null,null,null,null,1,91,197,287,362]}}
};

// Função pura (testável). k = ano*12 + mês. getJanela(k) → número ou null (sem janela oficial).
// Devolve o valor do mês `alvo` (pode ser negativo), ou null se a cadeia não chega até ele:
// a sequência de janelas precisa ser contínua de `inicio` até `alvo`. Antes de `inicio` vale 0.
export function derivarMesPorSubtracao(alvo, inicio, getJanela){
  if(alvo < inicio) return 0;
  var m = {};
  function v(k){ return k < inicio ? 0 : m[k]; }
  for(var k = inicio; k <= alvo; k++){
    var w = getJanela(k);
    if(w == null || isNaN(w)) return null;
    m[k] = w - v(k-1) - v(k-2) - v(k-3);
  }
  return m[alvo];
}

function janelaOficialEquipe(eqKey, k, indicador){
  var ano = Math.floor(k/12), mesIdx = k % 12;
  var o = estadoApp.officialOverrides[officialOverrideKey(eqKey, ano, mesIdx, indicador)];
  if(o) return o;
  if(ano === 2025 && HISTORICO_OFICIAL_2025[eqKey] && HISTORICO_OFICIAL_2025[eqKey][indicador]){
    var h = HISTORICO_OFICIAL_2025[eqKey][indicador];
    if(h.num[mesIdx] != null && h.den[mesIdx] != null) return {numerador:h.num[mesIdx], denominador:h.den[mesIdx]};
  }
  return null;
}

// Soma, nas equipes selecionadas, do mês k derivado por subtração. Retorna null se alguma
// equipe não tem o mês (ou a cadeia até ele) oficial.
function mensalOficialSelecionadas(k, indicador, campo){
  if(indicador === 'M1' && filtroUnidadeAtivo()) return null; // oficial do M1 é por equipe, não por unidade
  var total = 0;
  var eqs = estadoApp.currentEquipes;
  if(!eqs.length) return null;
  for(var i=0;i<eqs.length;i++){
    var key = eqs[i].key;
    var ini = INICIO_OFICIAL_EQUIPE[key];
    if(ini == null) return null;
    var v = derivarMesPorSubtracao(k, ini, function(j){
      var o = janelaOficialEquipe(key, j, indicador);
      return o ? o[campo] : null;
    });
    if(v == null) return null;
    total += v;
  }
  return total;
}

export function anexarMensalNaSerie(wb, pontos){
  pontos = pontos || [];
  var hoje = new Date();
  var mesAtual = new Date(hoje.getFullYear(), hoje.getMonth(), 1);
  var memoCalc = {};
  function calc(d){
    var k = d.getFullYear()*12 + d.getMonth();
    if(!memoCalc[k]){
      var r = calcularIndicadoresDoPeriodo(wb, periodoMesUnico(d)).data;
      memoCalc[k] = {numM1:r.numeradorM1, denM1:r.denominadorM1, numM2:r.numeradorM2, denM2:r.denominadorM2};
    }
    return memoCalc[k];
  }
  function naoNeg(v){ return v == null ? null : Math.max(0, v); }
  pontos.forEach(function(p){
    if(p.mensal !== undefined) return;
    p.mensal = null;
    if(p.mes > mesAtual) return;
    var k = p.mes.getFullYear()*12 + p.mes.getMonth();
    try{
      var c = {};
      try{ c = calc(p.mes); }catch(e){ c = {}; }
      // M2: oficial → subtração das janelas; senão (preliminar) → cálculo do mês na planilha
      var nM2, dM2;
      if(p.m2Oficial){
        nM2 = mensalOficialSelecionadas(k, 'M2', 'numerador');
        dM2 = mensalOficialSelecionadas(k, 'M2', 'denominador');
      } else { nM2 = c.numM2; dM2 = c.denM2; }
      // M1: o histórico de 2025 do M1 não está no painel; sem cadeia oficial até o mês, sem valor
      var nM1, dM1 = c.denM1;
      if(p.m1Oficial) nM1 = mensalOficialSelecionadas(k, 'M1', 'numerador');
      else nM1 = c.numM1;
      nM2 = naoNeg(nM2); dM2 = naoNeg(dM2); nM1 = naoNeg(nM1);
      p.mensal = {
        numM1: nM1, denM1: (nM1 == null ? null : dM1), m1: (nM1 != null && dM1 > 0 ? nM1/dM1 : null),
        numM2: nM2, denM2: dM2, m2: (nM2 != null && dM2 > 0 ? nM2/dM2*100 : null)
      };
    }catch(e){ p.mensal = null; }
  });
  return pontos;
}

// Meses FUTUROS (depois do mês atual) ainda não têm atendimentos: a janela móvel deles só
// enxerga os meses que já aconteceram, então o denominador (pessoas no M1, ações no M2)
// encolhia mês a mês e o indicador ficava sem sentido. Aqui o denominador de cada mês futuro
// passa a ser a MÉDIA dos denominadores dos 4 últimos meses completos, isto é, os 4 meses
// anteriores ao mês atual (ex.: em outubro, novembro e dezembro usam a média de jun–set).
// O numerador não muda; m1/m2, classificação e nota são recalculados com o novo denominador.
// Projeção dos meses futuros: numerador E denominador (M1 e M2) = média das janelas dos
// 4 últimos meses, incluindo o mês atual (ex.: em nov → ago, set, out, nov). Assim o mês futuro
// "continua o ritmo" recente, sem ficar artificialmente baixo/alto. `pontos` (opcional) evita
// recalcular janelas que a série de tendência já tem.
export function projecaoMesFuturo(wb, pontos){
  pontos = pontos || [];
  var hoje = new Date();
  var mesAtual = new Date(hoje.getFullYear(), hoje.getMonth(), 1);
  var acc = {numM1:[], denM1:[], numM2:[], denM2:[]}, meses = [];
  for(var k=3; k>=0; k--){
    var m = addMonths(mesAtual, -k);
    var ref = pontos.filter(function(p){ return p.mes.getFullYear()===m.getFullYear() && p.mes.getMonth()===m.getMonth(); })[0];
    var d = ref ? {numM1: ref.numeradorM1, denM1: ref.denominadorM1, numM2: ref.numeradorM2, denM2: ref.denominadorM2} : null;
    if(!d){
      var r = calcularJanelaComOverride(wb, m);
      d = {numM1: r.data.numeradorM1, denM1: r.data.denominadorM1, numM2: r.data.numeradorM2, denM2: r.data.denominadorM2};
    }
    meses.push(m);
    Object.keys(acc).forEach(function(c){ if(d[c]!=null) acc[c].push(d[c]); });
  }
  function med(a){ return a.length ? Math.round(a.reduce(function(x,y){ return x+y; }, 0)/a.length) : null; }
  return {
    numM1: med(acc.numM1), denM1: med(acc.denM1), numM2: med(acc.numM2), denM2: med(acc.denM2),
    label: monthShortLabel(meses[0]) + ' a ' + monthShortLabel(meses[meses.length-1])
  };
}

// Aba Tendência, visão "Semana": cada ponto é uma semana (segunda a domingo) e o valor é o
// M1/M2 calculado com a MESMA janela móvel de JANELA_MESES meses, só que terminando no último
// dia daquela semana (a semana atual termina hoje). Não existe override oficial por semana
// (a aba SIAPS-OFICIAL é mensal), então aqui o valor é sempre o calculado a partir da planilha.
export var TREND_SEMANAS = 20;
export function calcularSerieSemanal(wb, n){
  var hoje = new Date();
  var fimHoje = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate(), 23,59,59,999);
  var segAtual = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - ((hoje.getDay()+6)%7), 0,0,0,0);
  var pontos = [];
  for(var i=n-1; i>=0; i--){
    var ini = new Date(segAtual.getFullYear(), segAtual.getMonth(), segAtual.getDate() - 7*i, 0,0,0,0);
    var fim = new Date(ini.getFullYear(), ini.getMonth(), ini.getDate()+6, 23,59,59,999);
    var parcial = fim > fimHoje;
    if(parcial) fim = fimHoje;
    var janIni = new Date(fim.getFullYear(), fim.getMonth()-JANELA_MESES, fim.getDate()+1, 0,0,0,0);
    var res = calcularIndicadoresDoPeriodo(wb, {inicio: janIni, fim: fim});
    pontos.push({inicio: ini, fim: fim, parcial: parcial, m1: res.data.m1, m2: res.data.m2,
                 janela: {inicio: janIni, fim: fim}});
  }
  return pontos;
}

// Popula #anoMs (anos disponíveis: ano atual + 2 anteriores) e #quadMs
// (Q1/Q2/Q3, sem ano — o ano agora é um filtro à parte), os dois em
// multisseleção independente. quadsSelecionados vira o PRODUTO de todo
// ano marcado em anoMs por todo quadrimestre marcado em quadMs (ex.:
// anos [2025,2026] + quadrimestres [Q1,Q3] marcados = os 4 combos
// 2025-Q1, 2025-Q3, 2026-Q1, 2026-Q3 — ver recomputarQuadsSelecionados).
// Como os dois filtros são independentes, não dá mais pra esconder
// "quadrimestre futuro" (dependeria de quais anos estão marcados), então
// as 3 opções de quadrimestre ficam sempre visíveis — quadrimestres
// ainda não iniciados simplesmente não têm nenhum mês "decorrido" (ver
// mesesElapsedDoQuadrimestre), então entram como projeção normalmente.
export var quadMs = null;
export var anoMs = null;
export var mesMs = null;

// Remove duplicatas de um array de strings e ordena — usado só pra
// sincronizar os widgets anoMs/quadMs com quadsSelecionados.
export function valoresUnicosOrdenados(arr){
  var vistos = {}, out = [];
  arr.forEach(function(v){ if(!vistos[v]){ vistos[v] = true; out.push(v); } });
  return out.sort();
}

// Cruza a seleção atual de anoMs com a de quadMs e atualiza
// quadsSelecionados. Se o usuário limpar por completo um dos dois
// filtros (0 anos ou 0 quadrimestres marcados), restaura nos dois
// widgets a última seleção válida em vez de deixar o painel sem nenhum
// combo — mesmo princípio do filtro de Equipe, que sempre mantém pelo
// menos 1 equipe marcada.
function recomputarQuadsSelecionados(){
  var anos = anoMs ? anoMs.getSelected().map(Number) : [];
  var qIdxs = quadMs ? quadMs.getSelected().map(Number) : [];
  if(!anos.length || !qIdxs.length){
    if(anoMs) anoMs.setSelected(valoresUnicosOrdenados(estadoApp.quadsSelecionados.map(function(c){ return String(c.ano); })));
    if(quadMs) quadMs.setSelected(valoresUnicosOrdenados(estadoApp.quadsSelecionados.map(function(c){ return String(c.qIndex); })));
    return;
  }
  var combos = [];
  anos.forEach(function(ano){
    qIdxs.forEach(function(qIndex){ combos.push({ano:ano, qIndex:qIndex}); });
  });
  combos.sort(function(a,b){ return (a.ano-b.ano) || (a.qIndex-b.qIndex); });
  estadoApp.quadsSelecionados = combos;
  estadoApp.refMonthDates = []; // volta a mostrar a média do(s) quadrimestre(s) escolhido(s)
  estadoApp.mediaQuadCompleta = false;
  populateMonthSelectForQuad();
  mostrarAtualizando('Atualizando o quadrimestre…');
  depoisDoDesenho(function(){ aplicarMesReferencia(false); });
}

export function populateAnoQuadSelects(){
  var anoContainer = document.getElementById('anoMs');
  var quadContainer = document.getElementById('quadMs');
  if(!anoContainer || !quadContainer || quadMs) return; // já populado (não recria a cada render)
  anoMs = createMultiSelect(anoContainer, {
    placeholder: 'Selecione', multi: true, search: false, showTags: true,
    onChange: function(){ recomputarQuadsSelecionados(); }
  });
  var anoAtual = new Date().getFullYear();
  var anoOpts = [];
  for(var ano=anoAtual; ano>=anoAtual-2; ano--){ anoOpts.push({value:String(ano), label:String(ano)}); }
  anoMs.setOptions(anoOpts);

  quadMs = createMultiSelect(quadContainer, {
    placeholder: 'Selecione', multi: true, search: false, showTags: true,
    onChange: function(){ recomputarQuadsSelecionados(); }
  });
  quadMs.setOptions(QUAD_LABELS.map(function(label, idx){ return {value:String(idx), label:label}; }));

  anoMs.setSelected(valoresUnicosOrdenados(estadoApp.quadsSelecionados.map(function(c){ return String(c.ano); })));
  quadMs.setSelected(valoresUnicosOrdenados(estadoApp.quadsSelecionados.map(function(c){ return String(c.qIndex); })));
  populateMonthSelectForQuad();
}

// Preenche #mesMs com os meses do(s) quadrimestre(s) selecionado(s)
// (união de todos os combos marcados — ver
// mesesDosQuadsSelecionadosUniao) — em multisseleção: marcar 1+ meses
// troca o resultado pro(s) mês(es) escolhido(s) (cada um com sua janela
// móvel própria, combinados pela média quando há mais de um); nenhum
// marcado = média de todos os meses selecionados. As opções são
// refeitas toda vez que a seleção de Ano/Quadrimestre muda; o widget em
// si (mesMs) é criado uma única vez.
function populateMonthSelectForQuad(){
  var container = document.getElementById('mesMs');
  if(!container) return;
  var VAL_QUAD = '__quad__';
  if(!mesMs){
    var selAnterior = [];
    mesMs = createMultiSelect(container, {
      placeholder: 'Média Atual', multi: true, search: false, showTags: true,
      onChange: function(keys){
        var tinhaQuad = selAnterior.indexOf(VAL_QUAD) >= 0;
        var temQuad = keys.indexOf(VAL_QUAD) >= 0;
        var meses = keys.filter(function(v){ return v !== VAL_QUAD; });
        // "Média do quadrimestre" e meses específicos são excludentes: a última escolha vence.
        if(temQuad && !tinhaQuad){ meses = []; }           // acabou de marcar a média → limpa os meses
        else if(temQuad && tinhaQuad && meses.length){ temQuad = false; } // marcou um mês com a média ativa → vale o mês
        estadoApp.mediaQuadCompleta = temQuad && !meses.length;
        estadoApp.refMonthDates = meses.map(function(v){
          var parts = v.split('-');
          return new Date(+parts[0], +parts[1]-1, 1);
        }).sort(function(a,b){ return a-b; });
        selAnterior = estadoApp.mediaQuadCompleta ? [VAL_QUAD] : meses;
        mesMs.setSelected(selAnterior);
        mostrarAtualizando('Atualizando o período…');
        depoisDoDesenho(function(){ aplicarMesReferencia(false); });
      }
    });
  }
  var meses = mesesDosQuadsSelecionadosUniao();
  var mesesValidos = meses.map(monthOptionValue);
  // 1ª opção: média dos 4 meses do quadrimestre (inclusive os que ainda não transcorreram); depois, os meses.
  var opts = [{value: VAL_QUAD, label: 'Média do quadrimestre'}].concat(meses.map(function(d){
    return {value: monthOptionValue(d), label: monthOptionLabel(d)};
  }));
  // Ao trocar de quadrimestre/ano, mantém só a seleção que ainda faz
  // parte do novo conjunto de meses (evita "mês fantasma" de outro
  // período).
  estadoApp.refMonthDates = estadoApp.refMonthDates.filter(function(d){ return mesesValidos.indexOf(monthOptionValue(d)) >= 0; });
  mesMs.setOptions(opts);
  mesMs.setSelected(estadoApp.mediaQuadCompleta ? [VAL_QUAD] : estadoApp.refMonthDates.map(monthOptionValue));
}

// ===== módulo: js/indicadores/media-meses.js =====
// ======================================================================
// indicadores/media-meses.js
// Média de indicadores por meses
// (módulo gerado a partir do app.js original — ver MODULOS.md)
// ======================================================================


// Combina os indicadores de vários meses fazendo a MÉDIA de M1 e M2 —
// é assim que o quadrimestre vira "a média dos meses do quadrimestre".
// IMPORTANTE: o M1/M2 de CADA mês que entra nessa média já é o valor
// "oficial" daquele mês/competência, ou seja, calculado com a janela
// móvel de JANELA_MESES meses terminando naquele mês (ex.: M1 de maio =
// fev+mar+abr+maio) — é por isso que a função recebe DOIS conjuntos de
// resultados: `resultadosJanela` (M1/M2 de cada mês já com a janela
// móvel, usados para a média) e `resultadosMensais` (dados BRUTOS só
// daquele mês isolado, sem janela, usados apenas pra somar contagens de
// contexto — atendimentos, participações etc. — e montar a lista de
// "Pessoas atendidas" sem contar o mesmo atendimento mais de uma vez).
export function mediaDeMeses(resultadosMensais, resultadosJanela, mesesProjecaoLabel, janelasInfo){
  function media(campo){
    var vals = resultadosJanela.map(function(r){ return r.data[campo]; }).filter(function(v){ return v!=null; });
    if(!vals.length) return null;
    return vals.reduce(function(a,b){ return a+b; }, 0) / vals.length;
  }
  // Soma "crua": usada só pra contexto que não tem relação direta com
  // M1/M2 (nenhum campo hoje) — mantida por clareza/possível uso futuro.
  function soma(campo){
    return resultadosMensais.reduce(function(a,r){ return a + (r.data[campo]||0); }, 0);
  }
  // Os números de contexto do M1/M2 (numerador, denominador, atendimentos,
  // atividades, reuniões) precisam vir da MESMA base que o m1/m2 exibido
  // no gauge — ou seja, das janelas móveis oficiais (resultadosJanela),
  // não dos meses isolados. Usamos MÉDIA das 4 janelas (não soma): como
  // cada janela já cobre JANELA_MESES meses, somar as 4 janelas do
  // quadrimestre contaria o mesmo dado várias vezes (elas se sobrepõem).
  // A média das janelas fica na mesma ordem de grandeza do quadrimestre
  // e é consistente com como m1/m2 acima já são calculados.
  function mediaJanela(campo){
    var vals = resultadosJanela.map(function(r){ return r.data[campo]; }).filter(function(v){ return v!=null; });
    if(!vals.length) return null;
    var media = vals.reduce(function(a,b){ return a+b; }, 0) / vals.length;
    return Math.round(media);
  }
  // Escolhe, campo a campo, entre a SOMA crua dos meses selecionados
  // (resultadosMensais, sem sobreposição de janela — bate com a lista
  // "Atendimentos" filtrada pelo mesmo período) e a MÉDIA das janelas
  // móveis oficiais (resultadosJanela) — controlado pelo filtro "Tipo
  // de Cálculo" (ver var tipoCalculo, padrão "soma"). O denominador do
  // M1 (pessoas distintas) é tratado à parte logo abaixo, por causa da
  // deduplicação entre meses.
  function campoExibicao(campo){
    return tipoCalculo === 'soma' ? soma(campo) : mediaJanela(campo);
  }

  // "Pessoas atendidas": une as listas dos meses selecionados (sempre
  // pelos meses ISOLADOS, sem janela, pra não trazer gente de fora do
  // período), somando atendimentos e participações de quem aparece em
  // mais de um mês — isso já dedup automaticamente quem se repete.
  var pessoasMap = {};
  resultadosMensais.forEach(function(r){
    r.pessoasAtendidas.rows.forEach(function(row){
      var chave = String(row[0]).trim().toUpperCase();
      if(!pessoasMap[chave]) pessoasMap[chave] = {nome:row[0], at:0, part:0};
      pessoasMap[chave].at += row[1];
      pessoasMap[chave].part += row[2];
    });
  });
  var pessoasLista = Object.keys(pessoasMap).map(function(k){ return pessoasMap[k]; })
    .sort(function(a,b){ return a.nome.localeCompare(b.nome,'pt-BR'); });
  var pessoasAtendidasRows = pessoasLista.map(function(p){ return [p.nome, p.at, p.part, p.at+p.part]; });
  // Denominador do M1 no modo "soma": NÃO pode ser soma('denominadorM1')
  // (somaria a mesma pessoa 2x se ela voltou em 2 meses diferentes) —
  // usa a contagem já deduplicada de pessoasLista. No modo "média"
  // continua vindo da média das janelas oficiais, como sempre foi.
  var denominadorM1Escolhido = tipoCalculo === 'soma' ? pessoasLista.length : mediaJanela('denominadorM1');
  var numeradorM1Escolhido = campoExibicao('numeradorM1');
  var numeradorM2Escolhido = campoExibicao('numeradorM2');
  var denominadorM2Escolhido = campoExibicao('denominadorM2');

  var m1, m2;
  if(tipoCalculo === 'soma'){
    // Ratio calculado direto sobre os totais do período inteiro (e não
    // mais a média das razões mensais) — mais intuitivo quando o
    // numerador/denominador de cima já são a soma/dedup do período: M1
    // = total de atendimentos÷pessoas distintas; M2 = total de ações
    // compartilhadas÷total de ações realizadas×100.
    m1 = denominadorM1Escolhido ? (numeradorM1Escolhido/denominadorM1Escolhido) : null;
    m2 = denominadorM2Escolhido ? (numeradorM2Escolhido/denominadorM2Escolhido*100) : null;
  } else {
    m1 = media('m1');
    m2 = media('m2');
  }
  var classificacaoM1 = classificarM1(m1);
  var classificacaoM2 = classificarM2(m2);
  var pontosM1 = PONTOS_POR_CLASSE[classificacaoM1];
  var pontosM2 = PONTOS_POR_CLASSE[classificacaoM2];
  var pontosM1Pesados = pontosM1!==undefined ? pontosM1*6 : null;
  var pontosM2Pesados = pontosM2!==undefined ? pontosM2*4 : null;
  var notaFinal = (pontosM1Pesados!=null && pontosM2Pesados!=null) ? (pontosM1Pesados+pontosM2Pesados) : null;
  var desempenho = classificarDesempenho(notaFinal);

  return {
    equipe: rotuloEquipeFiltro(),
    data: {
      atendimentosIndividuais: soma('atendimentosIndividuais'),
      atendimentosEspecificos: soma('atendimentosEspecificos'),
      atendimentosCompartilhados: soma('atendimentosCompartilhados'),
      participacoesColetivas: soma('participacoesColetivas'),
      numeradorM1: soma('numeradorM1'),
      denominadorM1: pessoasLista.length,
      // Versões "janela": no modo "média" (comportamento antigo) é a
      // média das janelas móveis oficiais que compõem o m1/m2 acima —
      // usadas nos cards de Composição, na legenda do gauge e na Meta
      // do quadrimestre. No modo "soma" (padrão) é a SOMA crua dos
      // meses selecionados (sem sobreposição de janela), que é o que
      // bate com a lista "Atendimentos" filtrada pelo mesmo período —
      // ver filtro "Tipo de Cálculo" / var tipoCalculo.
      atendimentosIndividuaisJanela: campoExibicao('atendimentosIndividuais'),
      atendimentosEspecificosJanela: campoExibicao('atendimentosEspecificos'),
      atendimentosCompartilhadosJanela: campoExibicao('atendimentosCompartilhados'),
      participacoesColetivasJanela: campoExibicao('participacoesColetivas'),
      numeradorM1Janela: numeradorM1Escolhido,
      denominadorM1Janela: denominadorM1Escolhido,
      // Versão "Calculado" (pré-override oficial) do denominador do M1
      // — usada só pro card "Denominador do M1" mostrar a contagem REAL
      // da lista "Pessoas atendidas" embaixo da barra, mesmo quando o
      // total do card (denominadorM1Janela) vem substituído pelo valor
      // oficial da aba Q2-26 (mesmo padrão já usado no card "Composição
      // do numerador", ver numM1Bar). No modo "soma" não existe override
      // aplicado sobre a soma crua, então é o mesmo valor deduplicado de
      // denominadorM1Janela.
      denominadorM1CalculadoJanela: tipoCalculo === 'soma' ? pessoasLista.length : mediaJanela('denominadorM1Calculado'),
      // Numerador/denominador de CADA janela (um por mês selecionado) — só no modo
      // "média", em que m1/m2 são a MÉDIA DAS RAZÕES de cada janela (e não a razão
      // das médias de numerador e denominador). A Meta/"próxima meta" usa isso pra
      // calcular o que falta sobre a mesma conta do valor exibido. No modo "soma"
      // fica null: lá m1/m2 já é a razão dos totais e o cálculo simples é exato.
      // `janelasInfo` (opcional) lista TODOS os meses do período — {data, label, fechado} —
      // inclusive os que ainda não começaram: mês fechado entra fixo na conta do que falta,
      // mês aberto recebe as ações a somar (ver faltaMediaJanelas). Sem ele, usa só
      // resultadosJanela e trata todos os meses como abertos.
      janelasM1: tipoCalculo === 'soma' ? null : (janelasInfo || resultadosJanela.map(function(r){ return {data:r.data}; })).map(function(r){
        return {num: r.data.numeradorM1, den: r.data.denominadorM1, mes: r.label, fechado: !!r.fechado, dt: r.dt};
      }).filter(function(j){ return j.num!=null && j.den!=null; }),
      janelasM2: tipoCalculo === 'soma' ? null : (janelasInfo || resultadosJanela.map(function(r){ return {data:r.data}; })).map(function(r){
        return {num: r.data.numeradorM2, den: r.data.denominadorM2, mes: r.label, fechado: !!r.fechado, dt: r.dt};
      }).filter(function(j){ return j.num!=null && j.den!=null; }),
      m1: m1,
      classificacaoM1: classificacaoM1,
      atividadesTotais: soma('atividadesTotais'),
      atividadesCompartilhadas: soma('atividadesCompartilhadas'),
      atividadesTotaisJanela: campoExibicao('atividadesTotais'),
      reunioesTotais: soma('reunioesTotais'),
      reunioesCompartilhadas: soma('reunioesCompartilhadas'),
      reunioesCompartilhadasContrib: soma('reunioesCompartilhadasContrib'),
      reunioesTotaisJanela: campoExibicao('reunioesTotais'),
      denominadorM2: soma('denominadorM2'),
      numeradorM2: soma('numeradorM2'),
      atividadesCompartilhadasJanela: campoExibicao('atividadesCompartilhadas'),
      reunioesCompartilhadasJanela: campoExibicao('reunioesCompartilhadas'),
      reunioesCompartilhadasContribJanela: campoExibicao('reunioesCompartilhadasContrib'),
      numeradorM2Janela: numeradorM2Escolhido,
      denominadorM2Janela: denominadorM2Escolhido,
      m2: m2,
      classificacaoM2: classificacaoM2,
      pontosM1: pontosM1Pesados,
      pontosM2: pontosM2Pesados,
      notaFinal: notaFinal,
      desempenho: desempenho,
      // Preenchido só quando a média sai do quadrimestre inteiro (não
      // de uma seleção manual de meses) E nem todos os 4 meses do
      // quadrimestre já terminaram — sinaliza que os meses que faltam
      // estão sendo projetados pelo ritmo médio dos meses já
      // decorridos (ver mesesElapsedDoQuadrimestre e
      // aplicarMesReferencia). null = média "fechada" normal, sem
      // projeção (seleção manual de meses, ou quadrimestre já
      // encerrado).
      mesesProjecaoLabel: mesesProjecaoLabel || null
    },
    notes: NOTAS_METODOLOGICAS,
    pessoasAtendidas: {headers: ["Nome","Atendimentos","Participantes Ativ. Coletiva","Total"], rows: pessoasAtendidasRows}
  };
}

// ===== módulo: js/nucleo/popovers.js =====
// ======================================================================
// nucleo/popovers.js
// Popovers "Também atendido por…" e de informação (ícone i)
// (módulo gerado a partir do app.js original — ver MODULOS.md)
// ======================================================================


// ---------- Popover "Também atendido por…" (coluna Profissional, lista
// de risco de abandono) ----------
// Um único elemento reaproveitado pra todos os botões "+N" (criado sob
// demanda no primeiro clique), posicionado perto do botão clicado via
// getBoundingClientRect. Fecha ao clicar fora, rolar a página ou
// redimensionar a janela.
var profPopEl = null;

function profPopGarantirEl(){
  if(profPopEl) return profPopEl;
  var el = document.createElement('div');
  el.className = 'prof-pop';
  document.body.appendChild(el);
  profPopEl = el;
  document.addEventListener('click', function(ev){
    if(!profPopEl || !profPopEl.classList.contains('is-open')) return;
    if(profPopEl.contains(ev.target)) return;
    if(ev.target.closest && ev.target.closest('.prof-mais-btn')) return;
    fecharProfPopover();
  });
  window.addEventListener('scroll', fecharProfPopover, true);
  window.addEventListener('resize', fecharProfPopover);
  document.addEventListener('keydown', function(ev){ if(ev.key === 'Escape') fecharProfPopover(); });
  return el;
}

function fecharProfPopover(){
  if(profPopEl) profPopEl.classList.remove('is-open');
}

// itens: [{nome, data}] já com "data" como TEXTO formatado (fmtBRDate já
// aplicado por quem chamou) — ver profissionalCelulaHtml.
function abrirProfPopover(btnEl, itens){
  var el = profPopGarantirEl();
  el.innerHTML = '<div class="prof-pop-title">Também atendido por</div>'
    + (itens.length
        ? itens.map(function(it){
            var tipoHtml = it.tipo ? '<div class="prof-pop-tipo">'+escapeHtml(it.tipo)+'</div>' : '';
            return '<div class="prof-pop-item"><div class="prof-pop-item-row"><span>'+escapeHtml(it.nome)+'</span><span>'+escapeHtml(it.data||'—')+'</span></div>'+tipoHtml+'</div>';
          }).join('')
        : '<div class="prof-pop-item"><span>—</span></div>');
  el.classList.add('is-open');
  // Reseta a posição antes de medir (garante que a largura/altura
  // calculadas sejam as do conteúdo novo, não de um popover anterior
  // maior/menor ainda no DOM).
  el.style.left = '0px';
  el.style.top = '0px';
  var r = btnEl.getBoundingClientRect();
  var rect = el.getBoundingClientRect();
  var left = Math.min(r.left, window.innerWidth - rect.width - 10);
  left = Math.max(8, left);
  var top = r.bottom + 6;
  if(top + rect.height > window.innerHeight - 8){ top = r.top - rect.height - 6; }
  if(top < 8) top = 8;
  el.style.left = left + 'px';
  el.style.top = top + 'px';
}

// ---------- Popover de informação (ícone "i" nas legendas dos cards de
// Composição — Numerador/Denominador M1 e M2) ----------
// Mesmo padrão do popover de profissionais acima (elemento único
// reaproveitado, fecha ao clicar fora/rolar/redimensionar/Esc), só que
// com texto simples em vez de lista — usado pra mostrar a definição
// oficial (Nota Metodológica M1/M2) de cada parcela ao TOCAR/CLICAR no
// ícone "i" (funciona no celular, diferente de tooltip por hover).
var legendInfoPopEl = null;

function legendInfoPopGarantirEl(){
  if(legendInfoPopEl) return legendInfoPopEl;
  var el = document.createElement('div');
  el.className = 'prof-pop legend-info-pop';
  document.body.appendChild(el);
  legendInfoPopEl = el;
  document.addEventListener('click', function(ev){
    if(!legendInfoPopEl || !legendInfoPopEl.classList.contains('is-open')) return;
    if(legendInfoPopEl.contains(ev.target)) return;
    if(ev.target.closest && ev.target.closest('.legend-info-btn')) return;
    fecharLegendInfoPopover();
  });
  window.addEventListener('scroll', fecharLegendInfoPopover, true);
  window.addEventListener('resize', fecharLegendInfoPopover);
  document.addEventListener('keydown', function(ev){ if(ev.key === 'Escape') fecharLegendInfoPopover(); });
  return el;
}

function fecharLegendInfoPopover(){
  if(legendInfoPopEl) legendInfoPopEl.classList.remove('is-open');
}

function abrirLegendInfoPopover(btnEl, texto){
  var el = legendInfoPopGarantirEl();
  el.innerHTML = escapeHtml(texto);
  el.classList.add('is-open');
  // Reseta a posição antes de medir (garante que a largura/altura
  // calculadas sejam as do conteúdo novo, não de um popover anterior
  // maior/menor ainda no DOM).
  el.style.left = '0px';
  el.style.top = '0px';
  var r = btnEl.getBoundingClientRect();
  var rect = el.getBoundingClientRect();
  var left = Math.min(r.left, window.innerWidth - rect.width - 10);
  left = Math.max(8, left);
  var top = r.bottom + 6;
  if(top + rect.height > window.innerHeight - 8){ top = r.top - rect.height - 6; }
  if(top < 8) top = 8;
  el.style.left = left + 'px';
  el.style.top = top + 'px';
}

// Código que rodava no carregamento (ordem original preservada pelo main.js)
export function init_nucleo_popovers(){
  // Listener delegado ÚNICO (no document, sobrevive a qualquer re-render)
  // pro botão "+N" da coluna Profissional — usado tanto pela tabela
  // "Pacientes em risco de abandono" quanto por "Pessoas Atendidas" (e
  // qualquer outra lista futura que use profissionalBadgeHtml).
document.addEventListener('click', function(ev){
    var btn = ev.target.closest ? ev.target.closest('.prof-mais-btn') : null;
    if(!btn) return;
    ev.stopPropagation();
    var raw = btn.getAttribute('data-prof-extra') || '';
    var itens = [];
    try{
      itens = (JSON.parse(decodeURIComponent(raw)) || []).map(function(it){
        return {nome: it.n, data: it.d, tipo: it.t};
      });
    }catch(e){}
    abrirProfPopover(btn, itens);
  });

document.addEventListener('click', function(ev){
    var btn = ev.target.closest ? ev.target.closest('.legend-info-btn') : null;
    if(!btn) return;
    ev.stopPropagation();
    var raw = btn.getAttribute('data-info-text') || '';
    var texto = '';
    try{ texto = decodeURIComponent(raw); }catch(e){}
    abrirLegendInfoPopover(btn, texto);
  });
}
