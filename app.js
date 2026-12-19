// ======================================================================
// app.js
// Arquivo consolidado a partir dos módulos de js/ (ver MODULOS.md).
// Cada seção "=== módulo: ... ===" corresponde a um arquivo original.
// ======================================================================

import { colsProfissionalNumeradas, colPendencias, pendenciaExcluiDoCalculo, pessoasExcluidasPorPendencia, filtrarLinhasPorPendencia, unidadesDisponiveisDasAbas, definirUnidadesSelecionadas, unidadesDasEquipesAtuais, filtrarLinhasPorUnidade, equipeColIndex, colRespParticipantes, nomeEhDaEmultiDasEquipes, nomeEhDaEmultiSelecionada, linhaEntraNaEmulti, anexarMensalNaSerie, CLASS_BANDS_M1, CLASS_BANDS_M1_OV, CLASS_BANDS_M2, CLASS_BANDS_M2_OV, CLASS_BANDS_NOTA_OV, CLASS_PILL_HEX, EQUIPES, JANELA_MESES, LEGEND_M1, LEGEND_M2, OV_LEGEND_M1, OV_LEGEND_M2, OV_LEGEND_NOTA, STORAGE_AVAILABLE, STORAGE_KEY, TREND_MESES, TREND_SEMANAS, anchorMonthDate, animateGauges, anoMs, calcularIndicadoresDoPeriodo, calcularJanelaComOverride, calcularJanelaPeriodo, calcularSerieSemanal, calcularSerieTendencia, classificarDesempenho, classificarM1, classificarM2, colIndex, compCardHeaderHTML, createMultiSelect, criarLigacaoAtividades, criarFiltroResponsavelEmulti, projecaoMesFuturo, escapeHtml, estadoApp, fetchAllSheets, fetchSheetsPorNome, listSheetNames, fetchAtualizacaoSafe, fetchOfficialOverridesSafe, fetchProfissionaisSafe, filtrarLinhasPorEquipe, filtrarAtividadesColetivasPorEquipe, fmtBRDate, fmtDate, fmtDec, fmtInt, init_nucleo_config, init_nucleo_dados, init_nucleo_listas_estado, init_nucleo_periodos, init_nucleo_popovers, init_visual_gauge, init_visual_painel_kpi, isMesFuturo, labelQuadsSelecionados, m1ListNames, m2ListNames, mediaDeMeses, mesMs, mesesDosQuadsSelecionadosUniao, mesesElapsedDosQuadsSelecionadosUniao, monthOptionValue, monthShortLabel, normalizeText, parseBRDate, parseCsv, periodoMesUnico, pillHex, populateAnoQuadSelects, profissionaisRoster, quadCode, quadKeyOfDate, quadShortLabel, quadMs, refMonthLabel, sheetToRows, suffixedName, temaEhDiscussaoCasoPts, tipoEhReuniao, toInt, valoresUnicosOrdenados, withinPeriod , mostrarAtualizando, esconderAtualizando, depoisDoDesenho } from './nucleo.js';
import { faltaMediaJanelas, renderFluxoPacientes, ovMesesHTML, M1_META_THRESHOLDS, M2_META_THRESHOLDS, calcularAnalises, calcularMetasQuadrimestre, calcularPerformanceProfissionais, calcularQuadrimestreAnterior, init_abas_analises_calculo, init_abas_analises_render, init_abas_m1_m2, init_abas_profissionais, ipGaugeCardHTML, ipReadingHTML, metaQuadrimestreHTML, metaQuadrimestreMiniHTML, overviewCardHTML, populateSheetsCache, montarSheetsCache, profListaAtual, renderAnalises, renderPerformanceProfissionais, setupPreliminarToggle, setupTrendInteractivity, sparkline, stackbar } from './abas.js';
import { comumComSiaps, gerarPdfDivergenciaOficial, init_listas_atividade_coletiva, pessoasAtendidasParaMeses, renderListsSection } from './listas.js';
import { riscoFaixaHTML, simularRiscoFaixa } from './risco-faixa.js';
import { avisoPrazoRegistro } from './aviso-prazo.js';

// ===== módulo: js/app/render.js =====
// ======================================================================
// app/render.js
// Abas (tabs), barra de filtros e renderDashboard
// (módulo gerado a partir do app.js original — ver MODULOS.md)
// ======================================================================


// ---------- Tabs ----------
var FILTER_BAR_TABS = {geral:true, m1:true, m2:true, tendencia:true, profissionais:true};

// ---------- Render ----------
// Cache da série semanal da aba Tendência (recalculada só quando a planilha/equipes mudam).
var cacheTendSemanal = null;

export function renderDashboard(record, serieTendencia, performanceProfissionais, analisesData){
  try{ renderDashboardInterno(record, serieTendencia, performanceProfissionais, analisesData); }
  finally{ esconderAtualizando(); }
}

// Listas das abas M1/M2 (tabelas grandes): só são montadas quando a aba está aberta.
// Fora dela, ficam pendentes e montam no clique da aba — assim trocar a equipe na
// Visão geral não espera por tabelas que nem estão na tela.
var listasPendentes = {};
function renderListasDaAba(id, nomes){
  var aba = id === 'listsM1' ? 'm1' : 'm2';
  var ativa = document.querySelector('.tab.active');
  if(ativa && ativa.getAttribute('data-tab') === aba){ delete listasPendentes[aba]; renderListsSection(id, nomes); }
  else listasPendentes[aba] = function(){ renderListsSection(id, nomes); };
}
function montarListasPendentes(aba){
  var f = listasPendentes[aba];
  if(!f) return;
  delete listasPendentes[aba];
  f();
}

// Sem a data da aba _ATUALIZACAO (B1), o topo mostra a data do registro mais recente da planilha
// (Atendimentos e Participantes Ativ. Coletiva), sem contar datas futuras.
function dataMaisRecenteDosDados(){
  var hoje = new Date(), max = null;
  [['Atendimentos', 'data_hora'], ['Participantes Ativ. Coletiva', 'data']].forEach(function(cfg){
    var ws = latestRawSheets && latestRawSheets[cfg[0]];
    var rows = ws ? sheetToRows(ws) : [];
    if(rows.length < 2) return;
    var iD = colIndex(rows[0], cfg[1]);
    if(iD < 0) return;
    for(var i = 1; i < rows.length; i++){
      var d = parseBRDate(rows[i][iD]);
      if(d && d <= hoje && (!max || d > max)) max = d;
    }
  });
  return max ? fmtBRDate(max) : '';
}

function renderDashboardInterno(record, serieTendencia, performanceProfissionais, analisesData){
  serieTendencia = serieTendencia || [];
  // Ao reabrir uma leitura antiga do histórico (sem recalcular a partir
  // do cache bruto), a aba de Desempenho Profissional fica vazia — só é
  // recalculada quando vem de aplicarMesReferencia (ver chamadas abaixo).
  renderPerformanceProfissionais(performanceProfissionais || []);
  renderAnalises(analisesData || null);
  document.getElementById('statusState').style.display = 'none';
  populateAnoQuadSelects();
  var topEq = document.getElementById('topEquipe');
  topEq.textContent = record.equipe || '—';
  topEq.title = record.equipe || '';
  document.getElementById('topPeriodo').textContent = record.periodo
    ? 'Período: ' + record.periodo.inicio + ' a ' + record.periodo.fim
    : '';
  document.getElementById('topUpdated').textContent = record.error
    ? 'Falha na última leitura'
    : (estadoApp.atualizacaoDados ? 'Atualizado em ' + estadoApp.atualizacaoDados
      : (function(d){ return d ? 'Dados até ' + d : ''; })(dataMaisRecenteDosDados()));

  if(record.error){
    document.getElementById('gaugeRow').innerHTML =
      '<div class="card" style="flex:1;"><p style="color:var(--pill-regular);margin:0;">Não encontramos os indicadores M1 e M2 nesta planilha. Confira se o link publicado é o correto.</p></div>';
    document.getElementById('compRow').innerHTML = '';
    return;
  }

  var d = record.data;
  // Legenda do gauge (a linha "X atendimentos ÷ Y pessoas" embaixo do
  // ponteiro) e os cards de Composição precisam bater com o valor do
  // m1/m2 mostrado — que é calculado com a janela móvel oficial. Quando
  // existir a versão "Janela" (média do quadrimestre / vários meses
  // selecionados), usa ela; num mês único o próprio d.numeradorM1/
  // d.denominadorM1 JÁ é a janela (ver aplicarMesReferencia), então cai
  // nele direto. Meta do quadrimestre usa essas MESMAS variáveis (num/
  // denM1Gauge, num/denM2Gauge), pra bater com o valor do ponteiro do
  // gauge em vez dos totais reais do quadrimestre.
  var numM1Gauge = d.numeradorM1Janela!=null ? d.numeradorM1Janela : d.numeradorM1;
  var denM1Gauge = d.denominadorM1Janela!=null ? d.denominadorM1Janela : d.denominadorM1;
  var numM2Gauge = d.numeradorM2Janela!=null ? d.numeradorM2Janela : d.numeradorM2;
  var denM2Gauge = d.denominadorM2Janela!=null ? d.denominadorM2Janela : d.denominadorM2;
  var atendIndGauge = d.atendimentosIndividuaisJanela!=null ? d.atendimentosIndividuaisJanela : d.atendimentosIndividuais;
  var atendEspGauge = d.atendimentosEspecificosJanela!=null ? d.atendimentosEspecificosJanela : d.atendimentosEspecificos;
  var atendCompGauge = d.atendimentosCompartilhadosJanela!=null ? d.atendimentosCompartilhadosJanela : d.atendimentosCompartilhados;
  var participColGauge = d.participacoesColetivasJanela!=null ? d.participacoesColetivasJanela : d.participacoesColetivas;
  // Contagem REAL de "Pessoas atendidas" (calculada a partir das listas,
  // ANTES do override oficial) — mesmo padrão de atendIndGauge/
  // participColGauge acima: o total do card (denM1Gauge, mais abaixo)
  // pode vir substituído pelo valor oficial da aba Q2-26, mas o segmento
  // da barra mostra o dado calculado de verdade, com o percentual em
  // relação ao total oficial.
  var denM1CalcGauge = d.denominadorM1CalculadoJanela!=null ? d.denominadorM1CalculadoJanela
    : (d.denominadorM1Calculado!=null ? d.denominadorM1Calculado : d.denominadorM1);
  var atividadesCompGauge = d.atividadesCompartilhadasJanela!=null ? d.atividadesCompartilhadasJanela : d.atividadesCompartilhadas;
  var atividadesTotaisGauge = d.atividadesTotaisJanela!=null ? d.atividadesTotaisJanela : d.atividadesTotais;
  // Usa a parcela que de fato entrou no numerador (0 nos meses em que a
  // fonte foi TOTAL RELATÓRIO AC) — não o total bruto de reuniões — pra
  // os segmentos do stackbar baterem com numM2Gauge (ver
  // reunioesCompartilhadasContrib em calcularIndicadoresDoPeriodo).
  var reunioesCompGauge = d.reunioesCompartilhadasContribJanela!=null ? d.reunioesCompartilhadasContribJanela
    : (d.reunioesCompartilhadasContrib!=null ? d.reunioesCompartilhadasContrib : d.reunioesCompartilhadas);
  var reunioesTotaisGauge = d.reunioesTotaisJanela!=null ? d.reunioesTotaisJanela : d.reunioesTotais;

  // Textos das definições oficiais (Nota Metodológica M1 = NT 43/2026 e
  // M2 = NT 44/2026-CGIAD/DEAPS/SAPS/MS), mostrados como tooltip em cada
  // parcela das composições abaixo — pedido explícito: deixar claro,
  // tanto no Numerador do M1 quanto no Denominador do M2, que
  // "Atendimentos individuais" é o mesmo número/definição nos dois
  // lugares (é a mesma contagem entrando nas duas fórmulas).
  var DEF_ATEND_IND = 'Atendimento individual (presencial, domiciliar ou remoto) registrado por profissional da eMulti com CNS/CPF identificado — Modelo de Informação de Atendimento Individual (MIAI). Mesma contagem usada no Numerador do M1 (NT 43/2026) e no Denominador do M2 (NT 44/2026), que soma TODOS os atendimentos e atividades da eMulti no período.';
  var DEF_PARTIC_COLETIVA = 'Participações em atividade coletiva (códigos 04 a 07: Educação em saúde, Atendimento em grupo, Avaliação/Procedimento coletivo, Mobilização social), específica ou compartilhada — cada pessoa participante conta 1 vez por atividade (Modelo de Informação de Atividade Coletiva - MIAC). Entra no Numerador do M1 (NT 43/2026) junto com os atendimentos individuais.';
  var DEF_AC_ESPECIFICA = 'Atividade coletiva (Resumo Atividade Coletiva) que NÃO teve 2+ profissionais com CNS diferentes (sendo ao menos 1 da eMulti) — ou que é uma reunião sem o tema "Discussão de caso/Projeto terapêutico singular" — entra no Denominador do M2 como ação específica, mas NÃO no Numerador (não é compartilhada).';
  var DEF_AC_COMPARTILHADA = 'Atividade coletiva com responsável da eMulti, realizada de forma simultânea por 2 ou mais profissionais (CNS diferentes) — conta como ação compartilhada no Numerador do M2 (NT 44/2026). Reuniões (de equipe, com outras equipes ou intersetorial) só contam se o tema for "Discussão de caso/Projeto terapêutico singular".';
  var DEF_REUNIAO_ESPECIFICA = 'Reunião (Resumo Reuniões) que não é dos tipos 01-03 (Reunião de equipe/outras equipes de saúde/intersetorial) com tema "Discussão de caso/Projeto terapêutico singular", ou não teve 2+ participantes, ou a planilha não traz o tema — entra no Denominador do M2, mas NÃO no Numerador.';
  var DEF_REUNIAO_COMPARTILHADA = 'Reunião de equipe, com outras equipes de saúde ou intersetorial (códigos 01-03), registrada com o tema "Discussão de caso/Projeto terapêutico singular" e 2 ou mais participantes — conta como ação compartilhada no Numerador do M2 (NT 44/2026).';

  // Parcelas do numerador do M2 que esta extração não consegue medir
  // (não há aba com esses dados), mas que devem aparecer SEMPRE na
  // composição, mesmo zeradas — ver numM2Bar abaixo.
  var DEF_ATEND_COMPARTILHADO = 'Atendimento individual realizado em conjunto por 2 ou mais profissionais diferentes (CNS diferentes), com pelo menos 1 da eMulti — contaria como ação compartilhada no Numerador e no Denominador do M2 (NT 44/2026). Esta extração não informa os profissionais secundários do atendimento, e atendimento no mesmo dia por profissionais diferentes não comprova atendimento conjunto, então este valor não é inferido e aparece zerado.';
  var DEF_ATEND_ESPECIFICO = 'Atendimento individual registrado por profissional da eMulti (NT 44/2026) — entra no Denominador do M2, mas NÃO no Numerador. Como esta extração não identifica atendimento conjunto, todos os atendimentos individuais são contados aqui.';
  var DEF_COMPART_CUIDADO = 'Solicitações respondidas de compartilhamento de cuidado no PEC — conta como ação compartilhada no Numerador do M2 (NT 44/2026). Não existe aba equivalente nesta extração, então o valor aparece zerado.';

  // ---- Composição (4 cartões: Numerador/Denominador de M1 e M2) ----
  var numM1Parts = [
      {label:'Atendimentos individuais', value:atendIndGauge, color:'#153F35', title:DEF_ATEND_IND},
      {label:'Participações coletivas', value:participColGauge, color:'#C68A3D', title:DEF_PARTIC_COLETIVA}
    ];
  // Parte do numerador que vem do resultado OFICIAL dos meses já publicados (o oficial traz só o total).
  var restoNumM1 = (numM1Gauge||0) - numM1Parts.reduce(function(s,x){ return s + (x.value||0); }, 0);
  if(restoNumM1 > 0.5){
    numM1Parts.push({label:'Resultado oficial (sem detalhamento)', value:restoNumM1, color:'#9AA7A0',
      title:'Parte do numerador que vem do resultado oficial do SIAPS dos meses já publicados (e da diferença entre janelas oficiais). O oficial traz só o total, sem separar atendimentos individuais e participações em atividades coletivas.'});
  }
  // Em comum com o SIAPS (janela oficial do último mês do período, pela coluna MÊS SIAPS da planilha).
  // Só aparece se a coluna existir e tiver algum valor; qualquer falha aqui não pode derrubar o painel.
  var siapsM1 = null;
  try{ siapsM1 = comumComSiaps(); }catch(e){ siapsM1 = null; }
  if(siapsM1 && !siapsM1.temColuna) siapsM1 = null;
  var numM1Bar = stackbar(numM1Parts, numM1Gauge, true, true, siapsM1 ? {rotulo:siapsM1.rotulo, valor:siapsM1.atendimentos, base:siapsM1.atendimentosTotal} : null); // 4º: diferença p/ oficial; 5º: em comum com o SIAPS
  var denM1Bar = stackbar([
      {label:'Pessoas atendidas', value:denM1CalcGauge, color:'#153F35'}
    ], denM1Gauge, false, true, siapsM1 ? {rotulo:siapsM1.rotulo, valor:siapsM1.pessoas, base:siapsM1.pessoasTotal} : null); // 4º: diferença p/ oficial; 5º: em comum com o SIAPS
  var numM2Parts = [
      {label:'Atendimentos compartilhados', value:atendCompGauge||0, color:'#3B7DDD', title:DEF_ATEND_COMPARTILHADO},
      {label:'Atividades coletivas compartilhadas', value:atividadesCompGauge, color:'#153F35', title:DEF_AC_COMPARTILHADA},
      {label:'Reuniões compartilhadas', value:reunioesCompGauge, color:'#C68A3D', title:DEF_REUNIAO_COMPARTILHADA},
      {label:'Compartilhamento de cuidado', value:0, color:'#7C5CBF', title:DEF_COMPART_CUIDADO}
    ];
  // Parte do numerador que vem do resultado OFICIAL (SIAPS) dos meses já publicados: o oficial só traz
  // o total, sem separar atendimentos, atividades e reuniões — então aparece como uma parcela à parte.
  var restoNumM2 = (numM2Gauge||0) - numM2Parts.reduce(function(s,x){ return s + (x.value||0); }, 0);
  if(restoNumM2 > 0.5){
    numM2Parts.push({label:'Resultado oficial (sem detalhamento)', value:restoNumM2, color:'#9AA7A0',
      title:'Parte do numerador que vem do resultado oficial do SIAPS dos meses já publicados (e da diferença entre janelas oficiais). O oficial traz só o total, sem separar atendimentos compartilhados, atividades coletivas, reuniões e compartilhamento de cuidado.'});
  }
  var numM2Bar = stackbar(numM2Parts, numM2Gauge, true);
  var denM2Parts = [
      {label:'Atendimentos individuais (específicos)', value:atendEspGauge||0, color:'#CBD3C4', title:DEF_ATEND_ESPECIFICO},
      {label:'Atendimentos individuais (compartilhados)', value:atendCompGauge||0, color:'#3B7DDD', title:DEF_ATEND_COMPARTILHADO},
      {label:'Atividades coletivas (específicas)', value:(atividadesTotaisGauge!=null && atividadesCompGauge!=null) ? Math.max(0, atividadesTotaisGauge-atividadesCompGauge) : 0, color:'#E7DFC9', title:DEF_AC_ESPECIFICA},
      {label:'Atividades coletivas compartilhadas', value:atividadesCompGauge||0, color:'#153F35', title:DEF_AC_COMPARTILHADA},
      {label:'Reuniões (específicas)', value:(reunioesTotaisGauge!=null && reunioesCompGauge!=null) ? Math.max(0, reunioesTotaisGauge-reunioesCompGauge) : 0, color:'#F1E6D2', title:DEF_REUNIAO_ESPECIFICA},
      {label:'Reuniões compartilhadas', value:reunioesCompGauge||0, color:'#C68A3D', title:DEF_REUNIAO_COMPARTILHADA}
    ];
  // Parte do denominador que vem do resultado OFICIAL (SIAPS): ações que o oficial conta e a planilha não detalha
  // (as ações compartilhadas do "Resultado oficial" do numerador também são ações realizadas, então contam aqui).
  var restoDenM2 = (denM2Gauge||0) - denM2Parts.reduce(function(s,x){ return s + (x.value||0); }, 0);
  if(restoDenM2 > 0.5){
    denM2Parts.push({label:'Resultado oficial (sem detalhamento)', value:restoDenM2, color:'#9AA7A0',
      title:'Parte do denominador que vem do resultado oficial do SIAPS dos meses já publicados (e da diferença entre janelas oficiais). O oficial traz só o total, sem separar atendimentos, atividades coletivas e reuniões. As ações compartilhadas dessa parcela no numerador também são contadas aqui.'});
  }
  var denM2Bar = stackbar(denM2Parts, denM2Gauge);

  document.getElementById('compRow').innerHTML =
      '<div class="card comp-card">'+compCardHeaderHTML('Numerador do M1', numM1Gauge)+numM1Bar+'</div>'
    + '<div class="card comp-card">'+compCardHeaderHTML('Denominador do M1', denM1Gauge)+denM1Bar+'</div>'
    + '<div class="card comp-card">'+compCardHeaderHTML('Numerador do M2', numM2Gauge)+numM2Bar+'</div>'
    + '<div class="card comp-card">'+compCardHeaderHTML('Denominador do M2', denM2Gauge)+denM2Bar+'</div>';

  // ---- Meta do quadrimestre: alvo de atendimentos/ações compartilhadas
  // pra bater "Bom" e "Ótimo" em M1 e M2, com ritmo médio necessário.
  // (Calculada antes dos cards: a Evolução mostra quanto falta pra próxima meta.) ----
  var metaM1 = calcularMetasQuadrimestre(numM1Gauge, denM1Gauge, M1_META_THRESHOLDS, 'atendimentos',
    'atendimentos (retornos) de pessoas que foram atendidas nos últimos 4 meses', {janelas: d.janelasM1});
  var metaM2 = calcularMetasQuadrimestre(numM2Gauge, denM2Gauge, M2_META_THRESHOLDS, 'ações', undefined, {somaNoDenominador:true, janelas: d.janelasM2,
    projecao: projecaoAcoesM2(), fimPeriodo: record.periodo ? parseBRDate(record.periodo.fim) : null});

  // ---- Visão geral: 3 cards no modelo "ícone + anel + evolução" ----
  var quadAnterior = calcularQuadrimestreAnterior();
  // Últimos 4 meses (terminando no mês de referência) pros cards pequenos
  // abaixo de cada card grande.
  // Os 4 meses dos cards pequenos e os 12 das abas M1/M2 saem da mesma série: o valor de cada
  // mês sozinho (entre parênteses) é calculado uma vez só, nos 12 últimos.
  anexarMensalNaSerie(latestWb, serieTendencia.slice(-12));
  var ultimos4Meses = serieTendencia.slice(-JANELA_MESES);
  document.getElementById('gaugeRow').innerHTML =
      overviewCardHTML({
        iconKind:'pulse', title:'M1 — Média de Atendimentos por Pessoa', classe:d.classificacaoM1,
        value:d.m1, domainMax:4, decimals:2, suffix:'', bands:CLASS_BANDS_M1_OV, gaugeId:'ovGaugeM1',
        valueTxt:fmtDec(d.m1,2), valueCap:fmtInt(numM1Gauge)+' atendimentos ÷ '+fmtInt(denM1Gauge)+' pessoas',
        ringTxt:fmtDec(d.m1,2),
        anterior:quadAnterior.m1, legend:OV_LEGEND_M1,
        mesesKind:'m1', meses:ultimos4Meses, metaCards:metaM1.cards
      })
    + overviewCardHTML({
        iconKind:'users', title:'M2 — Ações Interprofissionais', classe:d.classificacaoM2,
        value:d.m2, domainMax:8, decimals:2, suffix:'%', bands:CLASS_BANDS_M2_OV, gaugeId:'ovGaugeM2',
        valueTxt:fmtDec(d.m2,2)+'%', valueCap:fmtInt(numM2Gauge)+' compartilhadas ÷ '+fmtInt(denM2Gauge)+' ações',
        ringTxt:fmtDec(d.m2,2),
        anterior:quadAnterior.m2, legend:OV_LEGEND_M2,
        mesesKind:'m2', meses:ultimos4Meses, metaCards:metaM2.cards
      })
    + overviewCardHTML({
        iconKind:'speed', title:'Desempenho Quadrimestral', classe:d.desempenho,
        value:d.notaFinal, domainMax:10, decimals:1, suffix:'', bands:CLASS_BANDS_NOTA_OV, gaugeId:'ovGaugeNota',
        valueTxt:fmtDec(d.notaFinal,1), valueCap:'M1: '+fmtDec(d.pontosM1,1)+' ('+(d.classificacaoM1||'—')+') · M2: '+fmtDec(d.pontosM2,1)+' ('+(d.classificacaoM2||'—')+') | Pesos: 6 + 4',
        ringTxt:fmtDec(d.notaFinal,1),
        anterior:quadAnterior.notaFinal, legend:OV_LEGEND_NOTA,
        mesesKind:'nota', meses:ultimos4Meses
      });

  document.getElementById('metaQuadRow').innerHTML =
      metaQuadrimestreHTML('Meta do quadrimestre — M1', denM1Gauge, 'pessoas atendidas', metaM1.cards, metaM1.preliminar, d.mesesProjecaoLabel)
    + metaQuadrimestreHTML('Meta do quadrimestre — M2', denM2Gauge, 'ações realizadas', metaM2.cards, metaM2.preliminar, d.mesesProjecaoLabel);

  // ---- Aba M1: layout de 3 colunas (gauge + evolução | composição |
  // meta), igual ao modelo de referência, + leitura textual + listas ----
  document.getElementById('gaugeRowM1').innerHTML =
    ipGaugeCardHTML(d.m1, 4, CLASS_BANDS_M1, 'needle-m1tab-m1', fmtDec(d.m1,2), d.classificacaoM1,
      fmtInt(numM1Gauge)+' atendimentos ÷ '+fmtInt(denM1Gauge)+' pessoas',
      quadAnterior.m1, 2, '', LEGEND_M1, 'pulse', metaM1.cards);
  document.getElementById('compRowM1').innerHTML =
      '<div class="card comp-card">'+compCardHeaderHTML('Composição do numerador', numM1Gauge)+numM1Bar+'</div>'
    + '<div class="card comp-card">'+compCardHeaderHTML('Denominador do M1', denM1Gauge)+denM1Bar+'</div>';
  document.getElementById('sideRowM1').innerHTML =
    metaQuadrimestreMiniHTML(denM1Gauge, 'pessoas atendidas', metaM1.cards, metaM1.preliminar, d.mesesProjecaoLabel);
  // Últimos 12 meses de cada indicador, acima do bloco "Leitura".
  var ultimos12Meses = serieTendencia.slice(-12);
  document.getElementById('mesesM1').innerHTML = ultimos12Meses.length
    ? '<p class="section-title">M1 — últimos 12 meses</p>'+ovMesesHTML('m1', ultimos12Meses, true) : '';
  document.getElementById('mesesM2').innerHTML = ultimos12Meses.length
    ? '<p class="section-title">M2 — últimos 12 meses</p>'+ovMesesHTML('m2', ultimos12Meses, true) : '';
  document.getElementById('readingM1').innerHTML =
    ipReadingHTML('Leitura do M1', d.m1, d.classificacaoM1, quadAnterior.m1, 2, '', CLASS_BANDS_M1, 'atendimentos por pessoa')
    + riscoFaixaHTML('m1', numM1Gauge, denM1Gauge, CLASS_BANDS_M1, '');
  renderListasDaAba('listsM1', m1ListNames());

  // ---- Aba M2: mesmo layout de 3 colunas + leitura + listas ----
  document.getElementById('gaugeRowM2').innerHTML =
    ipGaugeCardHTML(d.m2, 8, CLASS_BANDS_M2, 'needle-m2tab-m2', fmtDec(d.m2,2)+'<span class="unit">%</span>', d.classificacaoM2,
      fmtInt(numM2Gauge)+' compartilhadas ÷ '+fmtInt(denM2Gauge)+' ações',
      quadAnterior.m2, 2, '%', LEGEND_M2, 'users', metaM2.cards);
  document.getElementById('compRowM2').innerHTML =
      '<div class="card comp-card">'+compCardHeaderHTML('Composição do numerador', numM2Gauge)+numM2Bar+'</div>'
    + '<div class="card comp-card">'+compCardHeaderHTML('Denominador do M2', denM2Gauge)+denM2Bar+'</div>';
  document.getElementById('sideRowM2').innerHTML =
    metaQuadrimestreMiniHTML(denM2Gauge, 'ações realizadas', metaM2.cards, metaM2.preliminar, d.mesesProjecaoLabel);
  document.getElementById('readingM2').innerHTML =
    ipReadingHTML('Leitura do M2', d.m2, d.classificacaoM2, quadAnterior.m2, 2, '%', CLASS_BANDS_M2, 'de ações compartilhadas', metaM2.cards.somaDen)
    + riscoFaixaHTML('m2', numM2Gauge, denM2Gauge, CLASS_BANDS_M2, '%', {atendEsp: denM2Parts[0].value, acEsp: denM2Parts[2].value, reunEsp: denM2Parts[4].value,
      projecao: metaM2.cards.projecao || null, metaCards: metaM2.cards,
      // Novas ações compartilhadas (somam no numerador E no denominador) para a média das janelas
      // do M2 chegar em alvoPct — mesma base do card de meta (janelas já com a projeção).
      novasPara: function(alvoPct){
        var sd = metaM2.cards.somaDen;
        if(!sd || !sd.janelas || sd.janelas.length < 2) return null;
        var r = faltaMediaJanelas(sd.janelas, alvoPct + 0.005, true, true);
        return r ? r.faltam : null;
      }});
  renderListasDaAba('listsM2', m2ListNames());
  // Aviso ao abrir: ações específicas ainda dentro do prazo de 24 h pra corrigir no PEC.
  try{ avisoPrazoRegistro({m2EmRisco: !!simularRiscoFaixa('m2', numM2Gauge, denM2Gauge, CLASS_BANDS_M2)}); }catch(e){ console.warn('[aviso prazo]', e); }
  // Cabeçalho "M1 Atendimentos por pessoa" / "M2 Ações compartilhadas" vai pra DENTRO do 1º card
  // (acima de "Resultado do indicador"), em vez de ocupar uma faixa própria acima dele.
  [['tabM1','gaugeRowM1'],['tabM2','gaugeRowM2']].forEach(function(par){
    var cab = document.querySelector('#'+par[0]+' > .ip-header');
    var card = document.querySelector('#'+par[1]+' .ip-gauge-card');
    if(cab && card && !card.querySelector(':scope > .ip-header')) card.insertBefore(cab.cloneNode(true), card.firstChild);
  });
  window.__emultiPessoasAtendidas = function(){ return pessoasAtendidasParaMeses([]); };

  // Tendência mês a mês: cada ponto é o M1/M2 calculado com sua própria
  // janela móvel de JANELA_MESES meses terminando naquele mês (ver
  // calcularSerieTendencia) — não é mais o histórico de vezes que a
  // página foi atualizada.
  // Filtro de período do gráfico (ao lado do pill "Preliminar"):
  //  - Mês (padrão): um ponto por mês, cada um com sua janela móvel de JANELA_MESES meses;
  //  - Semana: um ponto por semana (seg–dom), janela de JANELA_MESES meses terminando na semana;
  //  - Quadrimestre: um ponto por quadrimestre = média dos meses dele (a mesma média que o gráfico
  //    mensal desenha como "montanha" de cada quadrimestre).
  function pontosTendencia(gran){
    if(gran === 'semana'){
      if(!latestWb) return {erro: 'As semanas são calculadas a partir da planilha carregada; atualize os dados do painel (uma leitura antiga do histórico não tem essa visão).'};
      var chaveSem = latestWb && (estadoApp.currentEquipes || []).join('|');
      if(!cacheTendSemanal || cacheTendSemanal.wb !== latestWb || cacheTendSemanal.chave !== chaveSem){
        cacheTendSemanal = {wb: latestWb, chave: chaveSem, serie: calcularSerieSemanal(latestWb, TREND_SEMANAS)};
      }
      return {pts: cacheTendSemanal.serie.map(function(w){
        return {label: ('0'+w.inicio.getDate()).slice(-2)+'/'+('0'+(w.inicio.getMonth()+1)).slice(-2), m1: w.m1, m2: w.m2,
                m1Alt: null, m2Alt: null, ofi1: false, ofi2: false,
                quadKey: quadKeyOfDate(w.fim), quadLabel: quadCode(w.fim), futuro: false, parcial: w.parcial};
      })};
    }
    if(gran === 'quad'){
      var grupos = [];
      serieTendencia.forEach(function(p){
        var k = quadKeyOfDate(p.mes), g = grupos[grupos.length-1];
        if(g && g.key === k) g.meses.push(p); else grupos.push({key: k, meses: [p]});
      });
      // Um quadrimestre incompleto no começo da série (janela de meses cortada no meio dele) distorceria a média.
      if(grupos.length > 1 && grupos[0].meses.length < 4) grupos.shift();
      var media = function(g, f){
        var v = g.meses.map(f).filter(function(x){ return x != null; });
        return v.length ? v.reduce(function(s, x){ return s + x; }, 0) / v.length : null;
      };
      return {pts: grupos.map(function(g){
        var ult = g.meses[g.meses.length-1].mes;
        return {label: quadShortLabel(ult), m1: media(g, function(p){ return p.m1; }), m2: media(g, function(p){ return p.m2; }),
                m1Alt: media(g, function(p){ return p.m1Prelim != null ? p.m1Prelim : (p.m1Calculado != null ? p.m1Calculado : p.m1); }),
                m2Alt: media(g, function(p){ return p.m2Calculado != null ? p.m2Calculado : p.m2; }),
                ofi1: g.meses.some(function(p){ return p.m1Oficial; }), ofi2: g.meses.some(function(p){ return p.m2Oficial; }),
                quadKey: g.key, quadLabel: quadCode(ult), futuro: g.meses.some(function(p){ return isMesFuturo(p.mes); }), parcial: false};
      })};
    }
    return {pts: serieTendencia.map(function(p){
      return {label: monthShortLabel(p.mes), m1: p.m1, m2: p.m2, m1Alt: (p.m1Prelim != null ? p.m1Prelim : p.m1Calculado), m2Alt: p.m2Calculado,
              ofi1: !!p.m1Oficial, ofi2: !!p.m2Oficial, quadKey: quadKeyOfDate(p.mes), quadLabel: quadCode(p.mes),
              futuro: isMesFuturo(p.mes), parcial: false};
    })};
  }

  function montarTendencia(){
    var gran = estadoApp.trendGranularidade || 'mes';
    var sem = gran === 'semana';
    var prelimAtivo = !!estadoApp.trendPreliminar && !sem;
    var r = pontosTendencia(gran);
    var opcoes = [['semana','Semana'],['mes','Mês'],['quad','Quadrimestre']];
    var controles = '<div class="trend-controls">'
      + '<div class="trend-gran" role="group" aria-label="Período do gráfico">'
      + opcoes.map(function(o){
          return '<button type="button" class="trend-gran-btn'+(o[0]===gran?' active':'')+'" data-gran="'+o[0]+'" aria-pressed="'+(o[0]===gran)+'">'+o[1]+'</button>';
        }).join('')
      + '</div>'
      + '<button type="button" id="trendPreliminarToggle" class="trend-preliminar-toggle'+(prelimAtivo?' active':'')+'"'+(sem?' disabled':'')
      +   ' title="'+(sem?'Disponível nas visões Mês e Quadrimestre (a aba oficial Q2-26 é mensal, não há linha preliminar por semana)':'Mostrar a linha calculada só com os dados da planilha (tabela nominal), sem o override da aba Q2-26')+'"><i></i>Preliminar</button>'
      + '</div>';
    var corpo, rodape;
    if(r.erro){
      corpo = '<p class="footnote">'+escapeHtml(r.erro)+'</p>';
      rodape = '';
    } else {
      var pts = r.pts, ult = pts[pts.length-1] || {};
      var curTxt = function(v, suf){
        if(gran === 'semana') return 'Semana de '+(ult.label||'—')+(ult.parcial?' (em andamento)':'')+': '+fmtDec(v,2)+suf;
        if(gran === 'quad') return 'Quadrimestre '+(ult.label||'—')+(ult.futuro?' (parcial/projeção)':'')+': '+fmtDec(v,2)+suf;
        return 'Mês de referência ('+refMonthLabel()+'): '+fmtDec(v,2)+suf;
      };
      var curM1 = gran === 'mes' ? d.m1 : ult.m1, curM2 = gran === 'mes' ? d.m2 : ult.m2;
      var comMedia = gran !== 'quad';
      var mk = function(sel, alt, ofi, suf){
        return pts.map(function(p){
          return {y: p[sel], label: p.label, value: fmtDec(p[sel],2)+suf, quadKey: p.quadKey, quadLabel: p.quadLabel,
                  oficial: p[ofi], yAlt: p[alt], futuro: p.futuro};
        }).filter(function(p){ return p.y != null; });
      };
      corpo = '<div class="trend-sub"><h4>M1 '+(sem?'semana a semana':gran==='quad'?'por quadrimestre':'mês a mês')+'</h4>'
        + '<p class="cur">'+(curM1 != null ? curTxt(curM1, '') : '—')+'</p>'
        + sparkline(mk('m1','m1Alt','ofi1',''), '#153F35', {quadAvg: comMedia, classify: classificarM1, hideAxis: true})
        + '</div>'
        + '<div class="trend-sub"><h4>M2 (%) '+(sem?'semana a semana':gran==='quad'?'por quadrimestre':'mês a mês')+'</h4>'
        + '<p class="cur">'+(curM2 != null ? curTxt(curM2, '%') : '—')+'</p>'
        + sparkline(mk('m2','m2Alt','ofi2','%'), '#C68A3D', {quadAvg: comMedia, suffix: '%', classify: classificarM2})
        + '</div>';
      var base = 'Cada ponto já é a janela de '+JANELA_MESES+' meses terminando ';
      if(sem){
        rodape = base+'no fim de cada semana (segunda a domingo; o rótulo é a segunda-feira). A semana mais recente termina hoje. Linha tracejada fina = média do quadrimestre dos pontos exibidos. Não há linha "Preliminar" por semana: a aba oficial Q2-26 é mensal, então todos os valores aqui vêm direto da planilha.';
      } else if(gran === 'quad'){
        rodape = 'Cada ponto é a média dos meses do quadrimestre no gráfico mensal (cada mês com sua janela de '+JANELA_MESES+' meses), a mesma média que aparece como bloco no gráfico por mês. Quadrimestres com meses que ainda não terminaram incluem a projeção desses meses. O pill "Preliminar" mostra/esconde a média calculada só com os dados da planilha (sem o override da aba Q2-26); os pontinhos marcam onde ela diverge da oficial.';
      } else {
        rodape = base+'naquele mês. Linha tracejada fina = média do quadrimestre no período exibido; o trecho tracejado mais grosso no final da linha principal = meses que ainda não terminaram (projeção). O pill "Preliminar" (canto superior direito) mostra/esconde a linha calculada só com os dados da planilha (tabela nominal), sem o override da aba Q2-26 — os pontinhos marcam os meses em que ela diverge da linha oficial.';
      }
      rodape = '<p class="footnote">'+rodape+'</p>';
    }
    document.getElementById('trendRow').innerHTML =
      '<div class="card trend-card-combo'+(prelimAtivo?' show-preliminar':'')+'">' + controles + corpo + rodape + '</div>';
    setupTrendInteractivity();
    setupPreliminarToggle();
    var pill = document.getElementById('trendPreliminarToggle');
    if(pill) pill.addEventListener('click', function(){ estadoApp.trendPreliminar = pill.classList.contains('active'); });
    document.querySelectorAll('#trendRow .trend-gran-btn').forEach(function(b){
      b.addEventListener('click', function(e){
        e.stopPropagation();
        var g = b.getAttribute('data-gran');
        if(g === (estadoApp.trendGranularidade || 'mes')) return;
        estadoApp.trendGranularidade = g;
        montarTendencia();
      });
    });
  }
  montarTendencia();

  // Série histórica (tabela): um mês por linha, cada um já calculado com
  // sua própria janela móvel de JANELA_MESES meses (mesmos pontos do
  // sparkline acima) — mostra numerador/denominador/classificação de
  // M1 e M2 e o "Desempenho quadrimestral" (síntese M1×6 + M2×4) mês a
  // mês, pra dar visibilidade à composição por trás de cada ponto do
  // gráfico. Ordem: mês mais recente primeiro (slice().reverse() —
  // serieTendencia em si continua do mais antigo pro mais novo, ordem
  // usada pelos gráficos de Tendência acima).
  var serieRecenteParaAntigo = serieTendencia.slice().reverse();
  var trendHistoryRows = serieRecenteParaAntigo.map(function(p){
    var classeM1 = classificarM1(p.m1);
    var classeM2 = classificarM2(p.m2);
    var desemp = classificarDesempenho(p.notaFinal);
    function pill(txt){ return '<span class="pill" style="background:'+(CLASS_PILL_HEX[txt]||'#7A8A82')+'">'+escapeHtml(txt)+'</span>'; }
    // Pequeno selo "Oficial" na célula do M1/M2 quando aquele mês usou
    // o dado da aba Q2-26 em vez do calculado pelo painel (ver
    // aplicarOverrideOficial) — só um lembrete visual, não muda o valor.
    function oficialTag(ehOficial){ return ehOficial ? ' <span class="pill" style="background:#3B7DDD;font-size:9.5px;">Oficial</span>' : ''; }
    // Etiqueta de depuração: de onde veio o número de "atividades
    // coletivas compartilhadas" (SÓ essa parcela — não o Numerador M2
    // inteiro, que ainda soma reuniões compartilhadas por cima) — da
    // contagem detalhada (Resumo Atividade Coletiva) ou do total
    // mensal já consolidado (TOTAL RELATÓRIO AC). Fica colado na
    // própria célula "Ativ. compartilhadas" pra não passar a impressão
    // de que o Numerador M2 todo veio da AC.
    var fonteAc = p.atividadesCompartilhadasFonte;
    var fonteAcCurta = fonteAc === 'TOTAL RELATÓRIO AC' ? 'AC' : 'Lista';
    var fonteAcCor = fonteAc === 'TOTAL RELATÓRIO AC' ? '#3B7DDD' : '#7A8A82';
    var fonteAcTitle = 'Lista (Resumo Atividade Coletiva): '+fmtInt(p.atividadesCompartilhadasListas)
      +' · TOTAL RELATÓRIO AC (mês âncora): '+fmtInt(p.totalRelatorioAc);
    var fonteAcTag = fonteAc
      ? ' <span class="pill" style="background:'+fonteAcCor+';font-size:9.5px;" title="'+escapeHtml(fonteAcTitle)+'">'+fonteAcCurta+'</span>'
      : '';
    // Quando a fonte é AC, o total já vem fechado do relatório oficial
    // e reuniões NÃO entram na soma (ver numeradorM2 em
    // calcularIndicadoresDoPeriodo) — mostra o valor de reuniões
    // esmaecido, com "(não somada)", pra bater com Numerador M2 =
    // Ativ. compartilhadas nesses meses.
    var reunioesNaoSomada = fonteAc === 'TOTAL RELATÓRIO AC';
    var reunioesCell = reunioesNaoSomada
      ? '<span style="color:#A9B3A5;" title="Não entra no Numerador M2 este mês: a parcela de atividades já veio como total fechado da aba TOTAL RELATÓRIO AC.">'+fmtInt(p.reunioesCompartilhadas)+' (não somada)</span>'
      : fmtInt(p.reunioesCompartilhadas);
    return '<tr>'
      + '<td>'+escapeHtml(monthShortLabel(p.mes))+'</td>'
      + '<td>'+fmtInt(p.numeradorM1)+'</td>'
      + '<td>'+fmtInt(p.denominadorM1)+'</td>'
      + '<td>'+(p.m1!=null ? fmtDec(p.m1,2) : '—')+oficialTag(p.m1Oficial)+'</td>'
      + '<td>'+pill(classeM1)+'</td>'
      + '<td>'+fmtInt(p.atividadesCompartilhadas)+fonteAcTag+'</td>'
      + '<td>'+reunioesCell+'</td>'
      + '<td>'+fmtInt(p.numeradorM2)+'</td>'
      + '<td>'+fmtInt(p.denominadorM2)+'</td>'
      + '<td>'+(p.m2!=null ? fmtDec(p.m2,2)+'%' : '—')+oficialTag(p.m2Oficial)+'</td>'
      + '<td>'+pill(classeM2)+'</td>'
      + '<td>'+(p.notaFinal!=null ? fmtDec(p.notaFinal,2) : '—')+'</td>'
      + '<td>'+pill(desemp)+'</td>'
      + '</tr>';
  }).join('');
  var temAlgumOficial = serieTendencia.some(function(p){ return p.m1Oficial || p.m2Oficial; });
  var divergenciaBtnHtml = temAlgumOficial
    ? '<button type="button" class="pdf-btn" id="btnDivergenciaOficial">'
      + '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M9 15h1a1.5 1.5 0 0 0 0-3H9v5"/><path d="M13 12v5h1a2 2 0 0 0 0-5z"/><path d="M18.5 12H17v5"/><path d="M17 14.5h1.3"/></svg>'
      + '<span>PDF de divergência</span></button>'
    : '';
  document.getElementById('trendHistoryWrap').innerHTML =
      '<div class="card"><div class="list-card-head"><h4 style="margin:0;font-size:14.5px;font-weight:500;">Série histórica — numerador, denominador e desempenho quadrimestral</h4>'+divergenciaBtnHtml+'</div>'
    + '<p class="footnote" style="margin:4px 0 12px;">Um mês por linha (mais recente primeiro), cada um com sua própria janela móvel de '+JANELA_MESES+' meses terminando naquele mês (mesmos pontos dos gráficos acima). "Desempenho quadrimestral" é a síntese própria M1×6 + M2×4 — ver Notas Metodológicas. O selo "Oficial" marca meses em que o valor veio da aba Q2-26 em vez do cálculo do painel. O selo "AC"/"Lista" fica na coluna "Ativ. coletivas compartilhadas" e mostra a origem daquela parcela. Quando a origem é "AC", o total já vem fechado da aba TOTAL RELATÓRIO AC e Reuniões compartilhadas não entra na soma (fica marcada "não somada"); quando é "Lista", Numerador M2 = Ativ. coletivas compartilhadas + Reuniões compartilhadas.</p>'
    + '<div class="table-wrap"><table class="data-table"><thead><tr>'
    +   '<th>Mês</th><th>Numerador M1</th><th>Denominador M1</th><th>M1</th><th>Classe M1</th>'
    +   '<th>Ativ. coletivas compartilhadas</th><th>Reuniões compartilhadas</th><th>Numerador M2</th><th>Denominador M2</th><th>M2 (%)</th><th>Classe M2</th><th>Nota do desempenho</th><th>Desempenho quadrimestral</th>'
    + '</tr></thead><tbody>'+trendHistoryRows+'</tbody></table></div></div>';
  var btnDivergencia = document.getElementById('btnDivergenciaOficial');
  if(btnDivergencia){
    btnDivergencia.addEventListener('click', function(){ gerarPdfDivergenciaOficial(serieTendencia); });
  }

  var notesList = document.getElementById('notesList');
  if(record.notes && record.notes.length){
    notesList.innerHTML = record.notes.map(function(n){ return '<li>'+escapeHtml(n)+'</li>'; }).join('');
  } else {
    notesList.innerHTML = '<li style="list-style:none;margin-left:-20px;">Nenhuma nota disponível para esta leitura.</li>';
  }

  animateGauges();
  renderFluxoPacientes();
}

// ---------- Lingueta que recolhe/expande a barra de filtros gerais ----------
// A lingueta (#filterBarToggle) fica pendurada na borda de CIMA da barra (aberta; recolhida, na borda de baixo do menu de abas) (Equipe/Ano/Quadrimestre/Mês).
// O estado fica salvo no navegador. Ela só aparece nas abas em que a barra de filtros aparece.
var FILTRO_RECOLHIDO_KEY = 'emulti_filtro_recolhido';
function sincronizarLinguetaFiltro(aba){
  var t = document.getElementById('filterBarToggle');
  if(t) t.hidden = !FILTER_BAR_TABS[aba];
}
export function init_app_filtro_lingueta(){
  var outer = document.querySelector('.filter-bar-outer');
  var bar = document.getElementById('filterBar');
  var btn = document.getElementById('filterBarToggle');
  if(!outer || !bar || !btn) return;
  var animando = false;
  function semAnimacao(){
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  function rotular(recolhido){
    var txt = recolhido ? 'Expandir filtros' : 'Recolher filtros';
    btn.setAttribute('aria-expanded', recolhido ? 'false' : 'true');
    btn.setAttribute('aria-label', txt);
    btn.title = txt;
  }
  function lembrar(recolhido){
    try{ localStorage.setItem(FILTRO_RECOLHIDO_KEY, recolhido ? '1' : '0'); }catch(e){}
  }
  function aplicar(recolhido){
    outer.classList.toggle('filter-bar-collapsed', recolhido);
    rotular(recolhido);
  }
  // Espera o fim da transição de altura (com plano B por tempo, caso o navegador não dispare o evento).
  function aoTerminar(fn){
    var feito = false;
    function fim(){ if(feito) return; feito = true; bar.removeEventListener('transitionend', onEnd); clearTimeout(timer); fn(); }
    function onEnd(e){ if(e.target === bar && e.propertyName === 'height') fim(); }
    bar.addEventListener('transitionend', onEnd);
    var timer = setTimeout(fim, 450);
  }
  function alternar(){
    if(animando) return;
    var recolher = !outer.classList.contains('filter-bar-collapsed');
    lembrar(recolher);
    // Sem animação (preferência do sistema) ou com a barra escondida pela aba: troca direto.
    if(semAnimacao() || bar.classList.contains('hidden')){ aplicar(recolher); return; }
    animando = true;
    rotular(recolher);
    outer.classList.add('filter-bar-animando');
    if(recolher){
      bar.style.height = bar.offsetHeight + 'px';   // fixa a altura atual para poder animar até 0
      void bar.offsetHeight;
      outer.classList.add('filter-bar-recolhendo');
      bar.classList.add('filter-bar-fechando');
      aoTerminar(function(){
        outer.classList.add('filter-bar-collapsed');
        outer.classList.remove('filter-bar-recolhendo', 'filter-bar-animando');
        bar.classList.remove('filter-bar-fechando');
        bar.style.height = '';
        animando = false;
      });
    } else {
      outer.classList.remove('filter-bar-collapsed');
      // mede a altura natural da barra (sem transição) e parte de 0 até ela
      bar.style.transition = 'none';
      bar.style.height = '';
      var alvo = bar.offsetHeight;
      bar.classList.add('filter-bar-fechando');
      void bar.offsetHeight;
      bar.style.transition = '';
      bar.classList.remove('filter-bar-fechando');
      bar.style.height = alvo + 'px';
      aoTerminar(function(){
        outer.classList.remove('filter-bar-animando');
        bar.style.height = '';
        animando = false;
      });
    }
  }
  btn.addEventListener('click', alternar);
  // Estado salvo da última visita (sem animação).
  var salvo = null;
  try{ salvo = localStorage.getItem(FILTRO_RECOLHIDO_KEY); }catch(e){}
  aplicar(salvo === '1');
  var abaAtiva = document.querySelector('.tab.active');
  sincronizarLinguetaFiltro(abaAtiva ? abaAtiva.getAttribute('data-tab') : 'geral');
}

// Código que rodava no carregamento (ordem original preservada pelo main.js)
export function init_app_render(){
document.querySelectorAll('.tab').forEach(function(btn){
    btn.addEventListener('click', function(){
      document.querySelectorAll('.tab').forEach(function(b){ b.classList.toggle('active', b===btn); });
      var target = btn.getAttribute('data-tab');
      document.querySelectorAll('.tab-panel').forEach(function(p){
        p.classList.toggle('active', p.id === 'tab'+target.charAt(0).toUpperCase()+target.slice(1));
      });
      document.getElementById('filterBar').classList.toggle('hidden', !FILTER_BAR_TABS[target]);
      sincronizarLinguetaFiltro(target);
      if(target === 'm1' || target === 'm2') montarListasPendentes(target);
      // Gráficos Chart.js criados enquanto a aba estava escondida (display:none)
      // ficam com tamanho zero e não se redesenham sozinhos ao trocar de aba —
      // re-renderiza na hora em que o painel de Desempenho Profissional fica visível.
      if(target === 'profissionais'){
        renderPerformanceProfissionais(profListaAtual);
      }
      if(target === 'analises'){
        renderAnalises(estadoApp.analisesDataAtual);
      }
    });
  });
}

// ===== módulo: js/app/historico.js =====
// ======================================================================
// app/historico.js
// Histórico salvo no navegador (storage)
// (módulo gerado a partir do app.js original — ver MODULOS.md)
// ======================================================================


// ---------- Storage ----------
export function loadHistoryArray(){
  return window.__historyCache || [];
}

export function refreshHistoryFromStorage(cb){
  if(!STORAGE_AVAILABLE){
    window.__historyCache = estadoApp.memoryHistory;
    if(cb) cb(estadoApp.memoryHistory);
    return;
  }
  window.storage.get(STORAGE_KEY, false).then(function(res){
    var arr = [];
    if(res && res.value){
      try{ arr = JSON.parse(res.value); }catch(e){ arr = []; }
    }
    window.__historyCache = arr;
    if(cb) cb(arr);
  }).catch(function(){
    window.__historyCache = [];
    if(cb) cb([]);
  });
}

export function saveHistoryArray(arr){
  window.__historyCache = arr;
  estadoApp.memoryHistory = arr;
  if(!STORAGE_AVAILABLE) return Promise.resolve();
  try{
    return window.storage.set(STORAGE_KEY, JSON.stringify(arr), false).catch(function(){});
  }catch(e){
    return Promise.resolve();
  }
}

// Código que rodava no carregamento (ordem original preservada pelo main.js)
export function init_app_historico(){
  // (a lista visual de histórico foi removida da aba Tendência;
  // o armazenamento das leituras continua acima)
}

// ===== módulo: js/app/carga.js =====
// ======================================================================
// app/carga.js
// Carga de dados, mês de referência, debug e seletor de equipe
// (módulo gerado a partir do app.js original — ver MODULOS.md)
// ======================================================================


// ---------- Fetch ----------
var fetchStatusEl;

var refreshBtn;

var refreshLabel;

function sameData(a,b){
  if(!a || !b) return false;
  return JSON.stringify(a) === JSON.stringify(b);
}

// Dados brutos (já filtrados pela equipe atual, mas SEM filtro de
// período — o período é aplicado depois, em calcularIndicadoresDoPeriodo)
// guardados aqui após o último fetch bem-sucedido. Trocar o "Mês de
// referência" no seletor reusa este cache e recalcula tudo na hora, sem
// precisar buscar a planilha de novo na rede.
export var latestWb = null;

// Igual latestWb, mas SEM o filtro por equipe (todas juntas, uma linha
// por atendimento, por nome real da aba) — usado só pelo filtro de
// Equipe INDEPENDENTE da aba Análises (analisesEquipes), pra poder
// trocar de equipe ali sem precisar buscar a planilha de novo (ver
// fetchAndLoad e construirHistoricosPacientes).
export var latestRawSheets = {};

// Recalcula M1/M2/pontos/nota + a série de tendência pro mês de
// referência atual (refMonthDates), a partir do cache latestWb.
// saveHistory=true (usado logo após um fetch): grava uma nova "leitura"
// no histórico se os dados mudaram desde a última do mesmo período/equipe.
// saveHistory=false (usado ao trocar o seletor de mês): só recalcula e
// renderiza na hora, sem criar entrada nova no histórico de leituras.
export function aplicarMesReferencia(saveHistory){
  if(!latestWb) return;

  var extracted, periodo, periodoDatas;
  if(estadoApp.refMonthDates.length === 1){
    // Um único mês escolhido: NÃO é só aquele mês isolado — é a janela
    // móvel de JANELA_MESES meses TERMINANDO nesse mês (ex.: maio →
    // fev, mar, abr e maio, incluindo os dois extremos), a mesma janela
    // usada pela série de tendência (ver calcularJanelaPeriodo).
    var janelaMes = calcularJanelaPeriodo(estadoApp.refMonthDates[0]);
    extracted = calcularJanelaComOverride(latestWb, estadoApp.refMonthDates[0]);
    periodo = {inicio: fmtBRDate(janelaMes.inicio), fim: fmtBRDate(janelaMes.fim)};
    periodoDatas = {inicio: janelaMes.inicio, fim: janelaMes.fim};
  } else if(estadoApp.refMonthDates.length > 1){
    // Vários meses escolhidos: o M1/M2 de CADA mês marcado já é o valor
    // com a janela móvel de JANELA_MESES meses terminando naquele mês
    // (mesma regra do mês único, acima) — os resultados dos meses
    // marcados entram na MÉDIA (mesmo princípio da média do
    // quadrimestre, ver mediaDeMeses), e os totais de contexto/"Pessoas
    // atendidas" somam o mês isolado (sem janela) de cada um, pra não
    // sobrepor dados de meses vizinhos quando as janelas se cruzam.
    var resultadosMensaisSel = estadoApp.refMonthDates.map(function(m){
      return calcularIndicadoresDoPeriodo(latestWb, periodoMesUnico(m));
    });
    var resultadosJanelaSel = estadoApp.refMonthDates.map(function(m){
      return calcularJanelaComOverride(latestWb, m);
    });
    extracted = mediaDeMeses(resultadosMensaisSel, resultadosJanelaSel, undefined,
      janelasInfoDeMeses(estadoApp.refMonthDates, estadoApp.refMonthDates, resultadosJanelaSel));
    periodo = {
      inicio: fmtBRDate(periodoMesUnico(estadoApp.refMonthDates[0]).inicio),
      fim: fmtBRDate(periodoMesUnico(estadoApp.refMonthDates[estadoApp.refMonthDates.length-1]).fim)
    };
    periodoDatas = {
      inicio: periodoMesUnico(estadoApp.refMonthDates[0]).inicio,
      fim: periodoMesUnico(estadoApp.refMonthDates[estadoApp.refMonthDates.length-1]).fim
    };
  } else {
    // Nenhum mês escolhido: média dos meses do quadrimestre selecionado
    // que JÁ TERMINARAM (mesesElapsedDoQuadrimestre) — os meses futuros
    // (ainda sem nenhum atendimento/atividade real na planilha) NÃO
    // entram na média, pra não diluir o resultado com dado inexistente.
    // Isso equivale, na prática, a projetar os meses que faltam pelo
    // ritmo médio dos meses já decorridos (preencher um mês futuro com
    // a própria média dos já decorridos não muda essa média — só
    // filtrar já dá o mesmo resultado, sem precisar simular nada).
    // O M1/M2 de CADA mês usado na média já é o valor com a janela móvel
    // de JANELA_MESES meses terminando naquele mês (mesma regra oficial
    // usada na seleção de mês individual e no gráfico de tendência) —
    // por isso calculamos cada mês duas vezes: uma com a janela (pra
    // entrar na média de M1/M2) e outra isolada, só o mês em si (pra
    // somar contagens de contexto e montar "Pessoas atendidas" sem
    // sobrepor dados de meses vizinhos).
    var meses = mesesDosQuadsSelecionadosUniao();
    // "Média do quadrimestre" (opção do filtro): usa os 4 meses inteiros, mesmo os que ainda não começaram.
    // "Média Atual" (padrão): só os meses já decorridos.
    var mesesUsados = estadoApp.mediaQuadCompleta ? meses : mesesElapsedDosQuadsSelecionadosUniao();
    var mesesProjecaoLabel = mesesUsados.length < meses.length
      ? mesesUsados.map(monthShortLabel).join('+')
      : null;
    var resultadosMensais = mesesUsados.map(function(m){
      return calcularIndicadoresDoPeriodo(latestWb, periodoMesUnico(m));
    });
    var resultadosJanela = mesesUsados.map(function(m){
      return calcularJanelaComOverride(latestWb, m);
    });
    // Pro "o que falta" entram os 4 meses do quadrimestre: os fechados ficam fixos; o mês em
    // andamento e os futuros recebem as ações a somar. Os futuros partem da projeção
    // (média das janelas dos 4 últimos meses), não de uma janela vazia.
    extracted = mediaDeMeses(resultadosMensais, resultadosJanela, mesesProjecaoLabel,
      janelasInfoDeMeses(meses, mesesUsados, resultadosJanela));
    periodo = {
      inicio: fmtBRDate(periodoMesUnico(meses[0]).inicio),
      fim: fmtBRDate(periodoMesUnico(meses[meses.length-1]).fim)
    };
    periodoDatas = {inicio: periodoMesUnico(meses[0]).inicio, fim: periodoMesUnico(meses[meses.length-1]).fim};
  }

  var performanceProfissionais = calcularPerformanceProfissionais(latestWb, periodoDatas);
  var analisesData = calcularAnalises();

  populateSheetsCache(latestWb);
  // "Pessoas atendidas" agora NÃO usa mais extracted.pessoasAtendidas
  // (ligado ao filtro de Mês do topo) — a lista, na aba Listas, é
  // recalculada direto por renderListCard/pessoasAtendidasParaMeses,
  // com o próprio filtro de mês (ver renderListsSection).

  var serie = calcularSerieTendencia(latestWb, anchorMonthDate(), TREND_MESES);

  if(anoMs) anoMs.setSelected(valoresUnicosOrdenados(estadoApp.quadsSelecionados.map(function(c){ return String(c.ano); })));
  if(quadMs) quadMs.setSelected(valoresUnicosOrdenados(estadoApp.quadsSelecionados.map(function(c){ return String(c.qIndex); })));
  if(mesMs) mesMs.setSelected(estadoApp.mediaQuadCompleta ? ['__quad__'] : estadoApp.refMonthDates.map(monthOptionValue));
  var winEl = document.getElementById('refWindowLabel');
  if(winEl){
    winEl.innerHTML = estadoApp.refMonthDates.length
      ? 'Resultado de <b>'+refMonthLabel()+'</b> — janela de '+JANELA_MESES+' meses cada ('+periodo.inicio+' a '+periodo.fim+')'
      : (estadoApp.mediaQuadCompleta ? 'Média do quadrimestre completo (4 meses) de <b>' : 'Média atual de <b>')+labelQuadsSelecionados()+'</b> ('+periodo.inicio+' a '+periodo.fim+')';
  }

  if(!saveHistory){
    var base = estadoApp.currentRecordId ? loadHistoryArray().find(function(h){ return h.id === estadoApp.currentRecordId; }) : null;
    var record = {
      id: base ? base.id : 'tmp',
      timestamp: base ? base.timestamp : Date.now(),
      equipe: extracted.equipe,
      data: extracted.data,
      notes: extracted.notes,
      periodo: periodo
    };
    renderDashboard(record, serie, performanceProfissionais, analisesData);
    return;
  }

  var now = Date.now();
  var history = loadHistoryArray();
  var lastForEquipe = history.filter(function(h){
    return !h.error && h.equipe === extracted.equipe
      && h.periodo && h.periodo.inicio === periodo.inicio && h.periodo.fim === periodo.fim;
  }).sort(function(a,b){ return b.timestamp-a.timestamp; })[0];

  if(lastForEquipe && sameData(lastForEquipe.data, extracted.data)){
    estadoApp.currentRecordId = lastForEquipe.id;
    fetchStatusEl.textContent = 'Dados sem alterações desde a última leitura.';
    renderDashboard(lastForEquipe, serie, performanceProfissionais, analisesData);
    return;
  }

  var record = {
    id: 'u'+now+Math.random().toString(36).slice(2,7),
    timestamp: now,
    equipe: extracted.equipe,
    data: extracted.data,
    notes: extracted.notes,
    periodo: periodo
  };
  var arr = loadHistoryArray();
  arr.push(record);
  saveHistoryArray(arr).then(function(){
    estadoApp.currentRecordId = record.id;
    fetchStatusEl.textContent = 'Planilha lida e calculada com sucesso.';
    renderDashboard(record, serie, performanceProfissionais, analisesData);
  });
}

// ---------- Debug manual (console) ----------
// window.debugAtendimentosEmulti(): imprime UMA tabela só, pro período
// EXATO que está selecionado agora no painel (mesma regra usada por
// aplicarMesReferencia — mês único = janela de 4 meses terminando
// nele; vários meses = intervalo entre o primeiro e o último; nenhum
// mês = quadrimestre selecionado inteiro), com a contagem de
// atendimentos por profissional e se cada um é considerado "da eMulti"
// (roster da aba PROFISSIONAIS). Chame direto no console do navegador
// (F12 → Console → digite "debugAtendimentosEmulti()" e Enter) — não
// fica rodando sozinho a cada recálculo (evita a poluição de outras
// janelas, como a do gráfico de Tendência), então o período mostrado é
// sempre exatamente o que está no card "Composição do numerador" no
// momento em que você chamar.
function periodoEfetivoAtual(){
  if(estadoApp.refMonthDates.length === 1){
    return calcularJanelaPeriodo(estadoApp.refMonthDates[0]);
  } else if(estadoApp.refMonthDates.length > 1){
    return {
      inicio: periodoMesUnico(estadoApp.refMonthDates[0]).inicio,
      fim: periodoMesUnico(estadoApp.refMonthDates[estadoApp.refMonthDates.length-1]).fim
    };
  }
  var meses = mesesDosQuadsSelecionadosUniao();
  return {inicio: periodoMesUnico(meses[0]).inicio, fim: periodoMesUnico(meses[meses.length-1]).fim};
}

// Janela oficial de cada mês de `meses` + rótulo curto ("Out") + se o mês já fechou.
// Reaproveita as janelas já calculadas (`jaMeses`/`jaJanelas`) e calcula só as que faltam.
// ---------- Calendário de atendimento usado na projeção do M2 ----------
// A projeção conta só os DIAS DE ATENDIMENTO (segunda a sexta), e cada dia vale pelas horas
// atendidas: um dia de HORAS_DIA_NORMAL horas vale 1; um dia de horário corrido de 4h30 (7h30 ao meio-dia)
// vale 4,5 ÷ 8. Para mudar o calendário de um mês, edite PERIODOS_ESPECIAIS_PROJECAO:
//   {de, ate, horas: 4.5, rotulo}  → dias com carga reduzida (ex.: horário corrido)
//   {de, ate, fechado: true, rotulo} → dias sem atendimento (recesso, férias coletivas)
// Datas no formato 'AAAA-MM-DD'. Feriados avulsos vão em FERIADOS_PROJECAO.
var HORAS_DIA_NORMAL = 8;
var PERIODOS_ESPECIAIS_PROJECAO = [
  {de: '2026-12-01', ate: '2026-12-18', horas: 4.5, rotulo: 'horário corrido de 4h30 (7h30 às 12h) até 18/12'},
  {de: '2026-12-19', ate: '2027-01-01', fechado: true, rotulo: 'sem atendimento de 19/12 em diante'}
];
var FERIADOS_PROJECAO = ['2026-09-07', '2026-10-12', '2026-11-02', '2026-11-15', '2026-11-20', '2026-12-25'];

function isoDiaProj(d){ return d.getFullYear()+'-'+('0'+(d.getMonth()+1)).slice(-2)+'-'+('0'+d.getDate()).slice(-2); }

// Peso de um dia: 0 sem atendimento, 1 dia normal, horas/HORAS_DIA_NORMAL dia reduzido.
function pesoDiaProjecao(d){
  var dow = d.getDay();
  if(dow === 0 || dow === 6) return 0;
  var iso = isoDiaProj(d);
  if(FERIADOS_PROJECAO.indexOf(iso) >= 0) return 0;
  for(var k=0; k<PERIODOS_ESPECIAIS_PROJECAO.length; k++){
    var p = PERIODOS_ESPECIAIS_PROJECAO[k];
    if(iso >= p.de && iso <= p.ate){
      if(p.fechado) return 0;
      if(p.horas != null) return Math.max(0, p.horas/HORAS_DIA_NORMAL);
    }
  }
  return 1;
}

// Soma dos pesos dos dias de `ini` até `fim` (inclusive), o último dia com atendimento e os
// períodos especiais que caíram no intervalo (para a nota do card).
function diasEquivalentes(ini, fim){
  var d = new Date(ini.getFullYear(), ini.getMonth(), ini.getDate());
  var f = new Date(fim.getFullYear(), fim.getMonth(), fim.getDate());
  var soma = 0, ultimo = null, rotulos = [];
  while(d <= f){
    var w = pesoDiaProjecao(d);
    if(w > 0){ soma += w; ultimo = new Date(d); }
    var iso = isoDiaProj(d);
    PERIODOS_ESPECIAIS_PROJECAO.forEach(function(p){
      if(p.rotulo && iso >= p.de && iso <= p.ate && rotulos.indexOf(p.rotulo) < 0) rotulos.push(p.rotulo);
    });
    d.setDate(d.getDate()+1);
  }
  return {soma: soma, ultimo: ultimo, rotulos: rotulos};
}

// Ritmo de ações realizadas (denominador do M2: atendimentos individuais, atividades coletivas
// e reuniões) por dia de atendimento no quadrimestre, até a data do último registro na planilha.
// A Meta do M2 usa isso para projetar as ações que ainda vão acontecer até o fim do mês: elas
// entram no denominador e diluem o M2, então o "faltam X compartilhadas" já sai contando com elas.
// Dias de atendimento e carga horária seguem o calendário acima. Quadrimestre com menos de 21
// dias de dados: usa os últimos 120 dias. null = sem como projetar.
function projecaoAcoesM2(){
  if(!latestWb) return null;
  var hoje = new Date();
  var fimHoje = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate(), 23,59,59,999);
  // Data do último registro (a planilha costuma ter alguns dias de atraso em relação a hoje).
  var base = null;
  var ws = latestWb.Sheets[suffixedName("Atendimentos")];
  var rows = ws ? sheetToRows(ws) : [];
  var iData = rows.length ? colIndex(rows[0], "data_hora") : -1;
  if(iData >= 0){
    rows.slice(1).forEach(function(r){
      var dt = parseBRDate(r[iData]);
      if(dt && dt <= fimHoje && (!base || dt > base)) base = dt;
    });
  }
  if(!base) base = hoje;
  base = new Date(base.getFullYear(), base.getMonth(), base.getDate(), 23,59,59,999);
  var meses = mesesDosQuadsSelecionadosUniao();
  if(!meses.length) return null;
  var inicio = new Date(meses[0].getFullYear(), meses[0].getMonth(), 1, 0,0,0,0);
  if(Math.round((base - inicio)/86400000) < 21){
    inicio = new Date(base.getFullYear(), base.getMonth(), base.getDate() - 119, 0,0,0,0);
  }
  var passado = diasEquivalentes(inicio, base);
  var r = calcularIndicadoresDoPeriodo(latestWb, {inicio: inicio, fim: base});
  var total = r && r.data ? Number(r.data.denominadorM2) : 0;
  if(!(total > 0) || !(passado.soma > 0)) return null;
  var porDia = total/passado.soma; // ações por dia de atendimento de 8 h
  return {
    porDia: porDia, base: base, inicio: inicio, total: total,
    // Ações previstas do dia seguinte ao último registro até `fim`, pelo calendário de atendimento.
    projetarAte: function(fim){
      var amanha = new Date(base.getFullYear(), base.getMonth(), base.getDate()+1);
      if(!(fim instanceof Date) || isNaN(fim) || fim < amanha) return {extra: 0, ate: null, rotulos: []};
      var fut = diasEquivalentes(amanha, fim);
      return {extra: Math.round(porDia * fut.soma), ate: fut.ultimo, rotulos: fut.rotulos, diasEq: fut.soma};
    }
  };
}

function janelasInfoDeMeses(meses, jaMeses, jaJanelas){
  var cache = {};
  jaMeses.forEach(function(m, i){ cache[monthOptionValue(m)] = jaJanelas[i]; });
  return meses.map(function(m){
    var k = monthOptionValue(m);
    var r = cache[k] || (cache[k] = calcularJanelaComOverride(latestWb, m));
    var data = r.data;
    // Mês que ainda não começou: sem projeção — usa o dado real da janela (mesmo critério
    // dos cards/Tendência; ex.: dez = set+out+nov, pois dezembro ainda é zero).
    return {data: data, label: monthShortLabel(m).split('/')[0], fechado: !isMesFuturo(m), dt: m};
  });
}

// Indicadores NÃO consideram quem tem "Óbito" / "MUDOU-SE (SAIU DO TERRITÓRIO)" / "Inconsistência" em Pendências.
// wb (usado nos cálculos) vem já sem essas pessoas; wb.todas guarda a versão completa, que só as
// listas (populateSheetsCache) usam — assim elas continuam mostrando a pessoa e a coluna Pendências.
function construirWb(parsedPorAba){
  var excl = pessoasExcluidasPorPendencia(parsedPorAba);
  var temExcl = !!excl.__n;
  var algumaPend = ["Atendimentos","Participantes Ativ. Coletiva"].some(function(n){
    var m = parsedPorAba[n]; return m && m.length && colPendencias(m[0]) >= 0;
  });
  if(!algumaPend) return construirWbDe(parsedPorAba);
  var filtrado = Object.assign({}, parsedPorAba);
  filtrado["Atendimentos"] = filtrarLinhasPorPendencia(parsedPorAba["Atendimentos"], excl, "nome", "data_hora");
  filtrado["Participantes Ativ. Coletiva"] = filtrarLinhasPorPendencia(parsedPorAba["Participantes Ativ. Coletiva"], excl, "participante", "data");
  var wb = construirWbDe(filtrado);
  wb.todas = construirWbDe(parsedPorAba);
  return wb;
}

// Workbook das "Listas relacionadas" (abas M1/M2): INDEPENDENTE do filtro geral do topo (Equipe e
// Equipe - Unidade). Usa todas as eMulti e nenhuma unidade; cada lista filtra só pelos próprios
// controles (pills de eMulti, Mês, filtros por coluna, busca). Só é refeito quando os DADOS mudam
// (nova leitura / Sincronizar), não ao trocar a equipe no topo.
var construindoWbListas = false;
function construirWbListas(parsedPorAba){
  var eqSalvas = estadoApp.currentEquipes, unSalvas = estadoApp.currentUnidades;
  estadoApp.currentEquipes = EQUIPES.slice();
  estadoApp.currentUnidades = [];
  construindoWbListas = true;
  try{ return construirWb(parsedPorAba); }
  finally{
    construindoWbListas = false;
    estadoApp.currentEquipes = eqSalvas;
    estadoApp.currentUnidades = unSalvas;
  }
}
function atualizarDadosListas(){
  estadoApp.listasSheets = montarSheetsCache(construirWbListas(Object.assign({}, latestRawSheets)));
}

function construirWbDe(parsedPorAba){
      var wb = {SheetNames:[], Sheets:{}};
      var unidadesAtivas = estadoApp.currentUnidades || [];
      // Atividades coletivas: filtro pela equipe da linha; no "Geral" a mesma atividade que
      // aparece em duas eMulti conta uma vez só. Ver filtrarAtividadesColetivasPorEquipe.
      // Listas (construirWbListas): sem a deduplicação do "Geral" — cada linha fica com a sua eMulti,
      // pra que as pills de eMulti de cada lista mostrem a atividade em todas as eMulti em que ela aparece.
      var ativColetivas = construindoWbListas
        ? {part: filtrarLinhasPorEquipe(parsedPorAba["Participantes Ativ. Coletiva"], estadoApp.currentEquipes),
           rac: filtrarLinhasPorEquipe(parsedPorAba["Resumo Atividade Coletiva"], estadoApp.currentEquipes)}
        : filtrarAtividadesColetivasPorEquipe(
            parsedPorAba["Participantes Ativ. Coletiva"], parsedPorAba["Resumo Atividade Coletiva"], estadoApp.currentEquipes);
      // Com unidade marcada: wb = abas restritas às unidades (M1, listas...); semUnidade = só por equipe
      // (usado pra manter o M2 igual, independente da unidade — ver calcularIndicadoresDoPeriodo).
      var wbSemUnidade = unidadesAtivas.length ? {SheetNames:[], Sheets:{}} : null;
      Object.keys(parsedPorAba).forEach(function(nomeAba){
        // nomeAba é o nome REAL da aba (sem sufixo). Filtra as linhas pela equipe selecionada e
        // guarda no workbook sob a chave "sufixada" — o resto do painel lê por essa chave.
        // SEM filtro de período aqui — cada mês de referência filtra por data na hora.
        var porEquipe;
        if(nomeAba === "Participantes Ativ. Coletiva" && ativColetivas.part) porEquipe = ativColetivas.part;
        else if(nomeAba === "Resumo Atividade Coletiva" && ativColetivas.rac) porEquipe = ativColetivas.rac;
        else porEquipe = filtrarLinhasPorEquipe(parsedPorAba[nomeAba], estadoApp.currentEquipes);
        var key = suffixedName(nomeAba);
        wb.Sheets[key] = filtrarLinhasPorUnidade(porEquipe, unidadesAtivas);
        wb.SheetNames.push(key);
        if(wbSemUnidade){ wbSemUnidade.Sheets[key] = porEquipe; wbSemUnidade.SheetNames.push(key); }
      });
      if(wbSemUnidade) wb.semUnidade = wbSemUnidade;

      return wb;
}

// Sincroniza SOMENTE as abas das listas (mais rápido que o "Atualizar" geral):
// relê Atendimentos, Participantes, Resumos, refaz o workbook com o cache das
// demais abas e redesenha as listas. Indicadores (M1/M2, gauges) só mudam no
// "Atualizar" geral.
var sincronizandoListas = false;
export function sincronizarListas(){
  if(sincronizandoListas) return Promise.resolve();
  sincronizandoListas = true;
  var btns = document.querySelectorAll('[data-sync-listas]');
  btns.forEach(function(b){ b.disabled = true; b.classList.add('loading'); var l=b.querySelector('span'); if(l) l.textContent = 'Sincronizando…'; });
  return fetchSheetsPorNome(listSheetNames()).then(function(results){
    var faltando = results.filter(function(r){ return !r.ok; });
    if(faltando.length){
      throw new Error('Falha ao ler: ' + faltando.map(function(r){ return r.name + ' (' + ((r.error && r.error.message) || 'erro') + ')'; }).join('; '));
    }
    results.forEach(function(r){
      var rows = parseCsv(r.csvText);
      if(rows.length) latestRawSheets[r.name] = rows;
    });
    latestWb = construirWb(Object.assign({}, latestRawSheets));
    populateSheetsCache(latestWb);
    atualizarDadosListas();
    renderListasDaAba('listsM1', m1ListNames());
    renderListasDaAba('listsM2', m2ListNames());
    window.__emultiPessoasAtendidas = function(){ return pessoasAtendidasParaMeses([]); };
    if(fetchStatusEl){ fetchStatusEl.textContent = 'Listas sincronizadas.'; fetchStatusEl.className = 'fetch-status'; }
  }).catch(function(err){
    var msg = (err && err.message) ? err.message : 'verifique sua conexão.';
    if(fetchStatusEl){ fetchStatusEl.textContent = 'Não foi possível sincronizar as listas: ' + msg; fetchStatusEl.className = 'fetch-status err'; }
    try{ alert('Não foi possível sincronizar as listas: ' + msg); }catch(e){}
  }).finally(function(){
    sincronizandoListas = false;
    document.querySelectorAll('[data-sync-listas]').forEach(function(b){ b.disabled = false; b.classList.remove('loading'); var l=b.querySelector('span'); if(l) l.textContent = 'Sincronizar'; });
  });
}
window.addEventListener('emulti:sincronizar-listas', function(){ sincronizarListas(); });

// true depois que a 1ª leitura COMPLETA da planilha terminou (latestRawSheets com todas as abas).
var cacheCompleto = false;

// Trocar Equipe / Equipe-Unidade NÃO precisa baixar a planilha de novo: as abas brutas já estão em
// latestRawSheets (sem filtro de equipe) e os dados oficiais são indexados por equipe. Então só refaz
// o workbook filtrado e recalcula — instantâneo, sem rede. Sem cache (ou em caso de erro), cai no
// fetchAndLoad() de sempre.
function reaplicarFiltroComCache(atualizarUnidades){
  if(!cacheCompleto || !latestRawSheets || !Object.keys(latestRawSheets).length){ fetchAndLoad(); return; }
  try{
    if(atualizarUnidades) atualizarOpcoesUnidade(unidadesDisponiveisDasAbas(latestRawSheets));
    latestWb = construirWb(Object.assign({}, latestRawSheets));
    aplicarMesReferencia(true);
  }catch(err){
    try{ console.error('[painel] falha ao reaplicar filtro com cache, relendo a planilha:', err); }catch(e){}
    fetchAndLoad();
  }
}

export function fetchAndLoad(){
  refreshBtn.classList.add('loading');
  refreshBtn.disabled = true;
  refreshLabel.textContent = 'Atualizando…';
  fetchStatusEl.textContent = 'Buscando dados…';
  fetchStatusEl.className = 'fetch-status';

  Promise.all([fetchAllSheets(), fetchOfficialOverridesSafe(), fetchProfissionaisSafe(), fetchAtualizacaoSafe()])
    .then(function(arr){
      var results = arr[0];
      var faltando = results.filter(function(r){ return !r.ok; });
      if(faltando.length){
        // Mostra o motivo REAL devolvido pelo Apps Script (ou pelo navegador)
        // para cada aba, em vez de só a mensagem genérica.
        var motivos = [];
        faltando.forEach(function(r){
          var m = (r.error && r.error.message) ? r.error.message : 'erro desconhecido';
          var linha = r.name + ': ' + m;
          if(motivos.indexOf(linha) < 0) motivos.push(linha);
          try{ console.error('[painel] falha ao ler a aba "' + r.name + '":', r.error); }catch(e){}
        });
        throw new Error('Não foi possível ler a(s) aba(s) "' + faltando.map(function(r){return r.name;}).join('", "')
          + '". Motivo: ' + motivos.join(' | ') + '.');
      }

      var parsedPorAba = {};
      results.forEach(function(r){
        var parsedRows = parseCsv(r.csvText);
        if(!parsedRows.length) return;
        latestRawSheets[r.name] = parsedRows;
        parsedPorAba[r.name] = parsedRows;
      });
      // Filtro "Equipe - Unidade": as opções vêm dos dados brutos (sem filtro de equipe).
      atualizarOpcoesUnidade(unidadesDisponiveisDasAbas(parsedPorAba));
      var wb = construirWb(parsedPorAba);
      latestWb = wb;
      atualizarDadosListas();
      cacheCompleto = true;
      aplicarMesReferencia(true);
    })
    .catch(function(err){
      var msg = (err && err.message) ? err.message : 'verifique sua conexão e o link publicado.';
      fetchStatusEl.textContent = 'Não foi possível ler a planilha: ' + msg;
      fetchStatusEl.className = 'fetch-status err';
      var history = loadHistoryArray();
      if(!history.length){
        document.getElementById('statusState').innerHTML =
          '<h2>Não foi possível carregar</h2><p>' + escapeHtml(msg) + '</p>'
          + '<div class="ficha"><b>Verifique:</b> se a planilha continua publicada em "Arquivo → Compartilhar → Publicar na web" (incluindo todas as abas) e se o link ainda é válido.</div>'
          + '<button class="retry-btn" id="retryBtn">Tentar de novo</button>';
        var retry = document.getElementById('retryBtn');
        if(retry) retry.addEventListener('click', fetchAndLoad);
      }
    })
    .finally(function(){
      refreshBtn.classList.remove('loading');
      refreshBtn.disabled = false;
      refreshLabel.textContent = 'Atualizar';
    });
}

function renderEquipeSwitcher(){
  var TODAS_KEY = 'todas';
  var equipeMs = createMultiSelect(document.getElementById('equipeMs'), {
    placeholder: 'Selecione',
    multi: false,
    search: false,
    onChange: function(keys){
      estadoApp.currentEquipes = keys[0] === TODAS_KEY ? EQUIPES.slice()
        : EQUIPES.filter(function(eq){ return eq.key === keys[0]; });
      if(!cacheCompleto){ document.getElementById('statusState').style.display = ''; reaplicarFiltroComCache(true); return; }
      mostrarAtualizando('Atualizando ' + (keys[0] === TODAS_KEY ? 'todas as equipes' : estadoApp.currentEquipes.map(function(e){ return e.label; }).join(', ')) + '…');
      depoisDoDesenho(function(){ reaplicarFiltroComCache(true); });
    }
  });
  equipeMs.setOptions(
    EQUIPES.map(function(eq){ return {value: eq.key, label: eq.label}; })
      .concat([{value: TODAS_KEY, label: 'Todas'}])
  );
  equipeMs.setSelected([estadoApp.currentEquipes.length > 1 ? TODAS_KEY : estadoApp.currentEquipes[0].key]);

  renderUnidadeSwitcher();
}

// Filtro "Equipe - Unidade" (multisseleção sobre a coluna equipe_unidade, ao lado do filtro de Equipe).
// Nada marcado = todas as unidades. Só lista as unidades das equipes marcadas no filtro de Equipe.
// Não altera o M2 (ver calcularIndicadoresDoPeriodo). As opções são preenchidas a cada leitura da planilha.
var unidadeMsInst = null;
var todasUnidades = [];
var unidadesSelecionadasUi = [];

function atualizarOpcoesUnidade(lista){
  todasUnidades = lista || [];
  if(!unidadeMsInst) return;
  var disponiveis = unidadesDasEquipesAtuais(todasUnidades);
  unidadeMsInst.setOptions(disponiveis.map(function(u){ return {value: u, label: u}; }));
  unidadesSelecionadasUi = unidadesSelecionadasUi.filter(function(u){ return disponiveis.indexOf(u) >= 0; });
  unidadeMsInst.setSelected(unidadesSelecionadasUi);
  definirUnidadesSelecionadas(unidadesSelecionadasUi, disponiveis);
}

function renderUnidadeSwitcher(){
  var el = document.getElementById('unidadeMs');
  if(!el) return;
  unidadeMsInst = createMultiSelect(el, {
    placeholder: 'Todas', multi: true, search: true,
    onChange: function(keys){
      unidadesSelecionadasUi = keys.slice();
      definirUnidadesSelecionadas(unidadesSelecionadasUi, unidadesDasEquipesAtuais(todasUnidades));
      if(!cacheCompleto){ document.getElementById('statusState').style.display = ''; reaplicarFiltroComCache(false); return; }
      mostrarAtualizando('Atualizando as unidades…');
      depoisDoDesenho(function(){ reaplicarFiltroComCache(false); });
    }
  });
  unidadeMsInst.setOptions([]);
  unidadeMsInst.setSelected([]);
}

// Código que rodava no carregamento (ordem original preservada pelo main.js)
export function init_app_carga(){
  fetchStatusEl = document.getElementById('fetchStatus');

  refreshBtn = document.getElementById('refreshBtn');

  refreshLabel = document.getElementById('refreshLabel');

window.debugAtendimentosEmulti = function(){
    if(!latestWb){
      console.warn('[debugAtendimentosEmulti] o painel ainda não carregou nenhuma planilha.');
      return;
    }
    var periodo = periodoEfetivoAtual();
    var ws = latestWb.Sheets[suffixedName("Atendimentos")];
    var rows = ws ? sheetToRows(ws) : [];
    var header = rows[0] || [];
    var iData = colIndex(header, "data_hora");
    var iNome = colIndex(header, "nome");
    var iProf = colIndex(header, "profissional");
    var contagem = {};
    rows.slice(1).forEach(function(r){
      var nome = String(r[iNome]||"").trim();
      if(!nome || !withinPeriod(parseBRDate(r[iData]), periodo.inicio, periodo.fim)) return;
      var prof = String(r[iProf]||"").trim() || '(profissional em branco)';
      if(!contagem[prof]){
        var ehEmulti = profissionaisRoster.some(function(p){ return normalizeText(p.nome) === normalizeText(prof); });
        contagem[prof] = {atendimentos: 0, "é da eMulti (aba PROFISSIONAIS)": ehEmulti};
      }
      contagem[prof].atendimentos++;
    });
    var totalEmulti = Object.keys(contagem)
      .filter(function(k){ return contagem[k]["é da eMulti (aba PROFISSIONAIS)"]; })
      .reduce(function(s,k){ return s + contagem[k].atendimentos; }, 0);
    console.log('[debugAtendimentosEmulti] equipe(s): '+estadoApp.currentEquipes.map(function(e){ return e.label; }).join(' + ')
      +' | período: '+fmtBRDate(periodo.inicio)+' a '+fmtBRDate(periodo.fim)
      +' | TOTAL "Atendimentos individuais" (só eMulti): '+totalEmulti);
    console.table(contagem);
    return contagem;
  };

  // window.debugAtividadesCompartilhadas(): imprime, linha a linha, TODAS
  // as atividades de "Resumo Atividade Coletiva" dentro do período
  // efetivo atual (mesma janela usada pelo card "Composição do
  // numerador"), com o motivo exato pelo qual cada uma ENTROU ou NÃO
  // entrou na contagem de "Atividades coletivas compartilhadas". Não há
  // filtro de tipo de atividade aqui (nenhum tipo é excluído nessa aba) —
  // só entram em jogo "Qtd total de profissionais" >= 2 e a ligação com
  // Participantes Ativ. Coletiva ("Total de Profissionais da EMulti" >= 1).
  // Chame no console: debugAtividadesCompartilhadas()
window.debugAtividadesCompartilhadas = function(){
    if(!latestWb){
      console.warn('[debugAtividadesCompartilhadas] o painel ainda não carregou nenhuma planilha.');
      return;
    }
    var periodo = periodoEfetivoAtual();
    var racWs = latestWb.Sheets[suffixedName("Resumo Atividade Coletiva")];
    var racRows = racWs ? sheetToRows(racWs) : [];
    var racHeader = racRows[0] || [];
    var iRacData = colIndex(racHeader, "data");
    var iRacTipo = colIndex(racHeader, "tipo_atividade");
    var iRacTotalProf = colIndex(racHeader, "qtd_total_profissionais");
    var iRacProfEnv = colIndex(racHeader, "qtd_profissionais_envolvidos");
    var partWs = latestWb.Sheets[suffixedName("Participantes Ativ. Coletiva")];
    var partRows = partWs ? sheetToRows(partWs) : [];
    var ligacaoAtiv = criarLigacaoAtividades(partRows, racHeader);
    if(!ligacaoAtiv){
      console.warn('[debugAtividadesCompartilhadas] não foi possível ligar "Total de Profissionais da EMulti" (aba Participantes Ativ. Coletiva) — coluna "Qtd total de profissionais" ainda é checada normalmente, mas a checagem "temEmulti" fica sempre true (não exclui nenhuma linha por isso).');
    } else {
      console.log('[debugAtividadesCompartilhadas] ligação Resumo → Participantes usando: ' + ligacaoAtiv.modo);
    }
    var linhas = racRows.slice(1)
      .filter(function(r){ return withinPeriod(parseBRDate(r[iRacData]), periodo.inicio, periodo.fim); })
      .map(function(r){
        var totalEmultiPart = ligacaoAtiv ? ligacaoAtiv.total(r) : undefined;
        var totalProfGeral = (iRacTotalProf>=0 && r[iRacTotalProf]!=="" && r[iRacTotalProf]!==undefined)
          ? toInt(r[iRacTotalProf])
          : 1+toInt(r[iRacProfEnv]);
        var iEqDbg = equipeColIndex(racHeader);
        var temEmulti = linhaEntraNaEmulti(totalEmultiPart, iEqDbg >= 0 ? r[iEqDbg] : null);
        var tipoRaw = iRacTipo>=0 ? String(r[iRacTipo]||"").trim() : "";
        var iRacTemaDbg = colIndex(racHeader, "temas_reuniao");
        var reuniaoSemTema = tipoRaw !== "" && tipoEhReuniao(tipoRaw)
          && (iRacTemaDbg < 0 || !temaEhDiscussaoCasoPts(r[iRacTemaDbg]));
        var conta = temEmulti && totalProfGeral >= 2 && !reuniaoSemTema;
        var motivoExclusao = conta ? "" :
          (reuniaoSemTema ? 'reunião sem o tema "Discussão de caso / Projeto terapêutico singular"'
          : totalProfGeral < 2 ? 'qtd_total_profissionais < 2 (' + totalProfGeral + ')'
          : 'Total de Profissionais da EMulti = 0 (nenhum profissional da eMulti na atividade: NÃO ENTRA na eMulti)');
        return {
          data: iRacData>=0 ? String(r[iRacData]) : "",
          tipo_atividade: tipoRaw,
          qtd_total_profissionais: totalProfGeral,
          "Total Prof. EMulti (ligação)": totalEmultiPart===undefined ? "(sem ligação)" : totalEmultiPart,
          "CONTA como compartilhada?": conta ? "SIM" : "não",
          "motivo se não contou": motivoExclusao
        };
      });
    var totalLinhas = linhas.length;
    var totalCompartilhadas = linhas.filter(function(l){ return l["CONTA como compartilhada?"] === "SIM"; }).length;
    console.log('[debugAtividadesCompartilhadas] equipe(s): '+estadoApp.currentEquipes.map(function(e){ return e.label; }).join(' + ')
      +' | período: '+fmtBRDate(periodo.inicio)+' a '+fmtBRDate(periodo.fim)
      +' | linhas no período: '+totalLinhas+' | contam como compartilhada: '+totalCompartilhadas);
    console.table(linhas);
    return linhas;

  };


  // Abre a conta das "Participações coletivas" (M1) da(s) eMulti selecionada(s) no período atual:
  // quantas linhas contam, por que contam (equipe da linha x só pelo profissional) e quem são os
  // profissionais que mais contribuem (marcando os que estão cadastrados em 2+ eMulti).
  window.debugParticipacoesColetivas = function(){
    if(!latestWb){ console.warn('[debugParticipacoesColetivas] o painel ainda não carregou nenhuma planilha.'); return; }
    var periodo = periodoEfetivoAtual();
    var ws = latestWb.Sheets[suffixedName("Participantes Ativ. Coletiva")];
    var rows = ws ? sheetToRows(ws) : [];
    if(rows.length < 2){ console.warn('[debugParticipacoesColetivas] aba sem linhas.'); return; }
    var h = rows[0];
    var iData = colIndex(h, "data"), iNome = colIndex(h, "participante"), iEq = equipeColIndex(h);
    var cols = [colRespParticipantes(h)].concat(colsProfissionalNumeradas(h)).filter(function(i){ return i >= 0; });
    var eqs = estadoApp.currentEquipes;
    var kws = eqs.map(function(e){ return normalizeText(e.matchKeyword || e.suffix); });
    var porProf = {}, nContam = 0, nPelaEquipeDaLinha = 0, nSoPeloProf = 0, nComProfMultiEquipe = 0;
    var filtroRespDbg = criarFiltroResponsavelEmulti(h);
    rows.slice(1).forEach(function(r){
      var nome = String(r[iNome]||"").trim();
      if(!nome || nome.indexOf("(sem lista nominal") === 0) return;
      if(!filtroRespDbg.ok(r)) return; // responsável fora da eMulti: não conta
      if(!withinPeriod(parseBRDate(r[iData]), periodo.inicio, periodo.fim)) return;
      var profs = [], vistos = {};
      cols.forEach(function(ci){
        var p = String(r[ci]||"").trim();
        var k = normalizeText(p);
        if(p && !vistos[k] && nomeEhDaEmultiDasEquipes(p, eqs)){ vistos[k] = true; profs.push(p); }
      });
      if(!profs.length) return;
      nContam++;
      var linhaEq = iEq >= 0 ? normalizeText(r[iEq]) : "";
      var daEquipe = iEq < 0 || kws.some(function(kw){ return linhaEq.indexOf(kw) !== -1; });
      if(daEquipe) nPelaEquipeDaLinha++; else nSoPeloProf++;
      var multi = false;
      profs.forEach(function(p){
        var eqsDoProf = EQUIPES.filter(function(e){ return nomeEhDaEmultiDasEquipes(p, [e]); }).map(function(e){ return e.suffix; });
        if(eqsDoProf.length > 1) multi = true;
        var o = porProf[p] = porProf[p] || {profissional:p, "equipes no cadastro":eqsDoProf.join(' + '), linhas:0, "linhas de outra equipe":0};
        o.linhas++; if(!daEquipe) o["linhas de outra equipe"]++;
      });
      if(multi) nComProfMultiEquipe++;
    });
    console.log('[debugParticipacoesColetivas] equipe(s): '+eqs.map(function(e){ return e.label; }).join(' + ')
      +' | período: '+fmtBRDate(periodo.inicio)+' a '+fmtBRDate(periodo.fim)
      +' | participações que contam: '+nContam
      +' | com a equipe da linha = selecionada: '+nPelaEquipeDaLinha
      +' | só pelo profissional (linha de outra equipe): '+nSoPeloProf
      +' | linhas com profissional cadastrado em 2+ eMulti: '+nComProfMultiEquipe);
    var lista = Object.keys(porProf).map(function(k){ return porProf[k]; }).sort(function(a,b){ return b.linhas - a.linhas; });
    console.table(lista);
    return lista;
  };


  // Mostra as linhas BRUTAS (todas as equipes, sem filtro) de uma atividade coletiva nas abas
  // "Resumo Atividade Coletiva" e "Participantes Ativ. Coletiva": cabeçalhos + linhas da data.
  // Uso: debugAtividadeColetiva('21/08/2026')  ou  debugAtividadeColetiva('21/08/2026', 'Aline')
  window.debugAtividadeColetiva = function(dataBR, texto){
    var out = {};
    ["Resumo Atividade Coletiva","Participantes Ativ. Coletiva"].forEach(function(nome){
      var rows = latestRawSheets[nome];
      if(!rows || rows.length < 2){ console.warn('[debugAtividadeColetiva] aba sem dados: '+nome); return; }
      var h = rows[0];
      console.log('[debugAtividadeColetiva] '+nome+' — cabeçalho:', h);
      var iData = colIndex(h, "data");
      var alvo = texto ? normalizeText(texto) : null;
      var linhas = rows.slice(1).filter(function(r){
        var d = parseBRDate(r[iData]);
        if(!d || fmtBRDate(d) !== dataBR) return false;
        return !alvo || r.some(function(c){ return normalizeText(c).indexOf(alvo) !== -1; });
      }).map(function(r){
        var o = {}; h.forEach(function(c, i){ o[String(c)] = r[i]; }); return o;
      });
      console.log('[debugAtividadeColetiva] '+nome+' — '+linhas.length+' linha(s) em '+dataBR);
      console.table(linhas);
      out[nome] = linhas;
    });
    return out;
  };

refreshBtn.addEventListener('click', fetchAndLoad);

renderEquipeSwitcher();
}

// ===== módulo: js/app/alinhamento-tabelas.js =====
// ======================================================================
// app/alinhamento-tabelas.js
// Alinhamento uniforme das tabelas
// (módulo gerado a partir do app.js original — ver MODULOS.md)
// ======================================================================




// Código que rodava no carregamento (ordem original preservada pelo main.js)
export function init_app_alinhamento_tabelas(){
  // ---------- Alinhamento uniforme das tabelas ----------
  // Centraliza cabeçalhos e células; mantém à esquerda apenas os valores
  // das colunas cujo cabeçalho contém um dos termos metodologicamente definidos.
(function aplicarAlinhamentoUniformeTabelas(){
    if(document.getElementById('alinhamentoUniformeTabelasStyles')) return;
    var style = document.createElement('style');
    style.id = 'alinhamentoUniformeTabelasStyles';
    style.textContent =
      'table th,table td{text-align:center !important;}' +
      'table thead th{text-align:center !important;}' +
      'table td[data-align-left="true"]{text-align:left !important;}';
    document.head.appendChild(style);

    var excecoes = ['profissional','nome','paciente','equipe','responsavel','participante','tipo de atividade'];
    function normalizarTitulo(texto){
      return String(texto || '').toLowerCase()
        .normalize('NFD').replace(/[\\u0300-\\u036f]/g,'')
        .replace(/\\s+/g,' ').trim();
    }
    function alinharTabelas(root){
      var tabelas = [];
      if(root && root.matches && root.matches('table')) tabelas.push(root);
      if(root && root.querySelectorAll){
        Array.prototype.forEach.call(root.querySelectorAll('table'), function(t){ tabelas.push(t); });
      }
      tabelas.forEach(function(table){
        var headers = Array.prototype.slice.call(table.querySelectorAll('thead th'));
        if(!headers.length) return;
        var indicesEsquerda = {};
        headers.forEach(function(th){
          var titulo = normalizarTitulo(th.textContent);
          if(excecoes.some(function(termo){ return titulo.indexOf(termo) >= 0; })){
            indicesEsquerda[th.cellIndex] = true;
          }
        });
        Array.prototype.forEach.call(table.querySelectorAll('tbody td'), function(td){
          if(indicesEsquerda[td.cellIndex]) td.setAttribute('data-align-left','true');
          else td.removeAttribute('data-align-left');
        });
      });
    }
    alinharTabelas(document);
    if(document.body && typeof MutationObserver !== 'undefined'){
      var observer = new MutationObserver(function(mutations){
        mutations.forEach(function(m){
          Array.prototype.forEach.call(m.addedNodes, function(node){
            if(node.nodeType === 1) alinharTabelas(node);
          });
        });
      });
      observer.observe(document.body, {childList:true,subtree:true});
    }
  })();
}

// ===== módulo: js/app/init.js =====
// ======================================================================
// app/init.js
// Ponto de entrada: window.iniciarPainelEmulti
// (módulo gerado a partir do app.js original — ver MODULOS.md)
// ======================================================================


// ---------- Init ----------
// Só roda DEPOIS do login: o auth.js (mostrarApp) chama
// window.iniciarPainelEmulti. Antes disso nenhum dado é buscado.
var painelIniciado = false;

// Código que rodava no carregamento (ordem original preservada pelo main.js)
export function init_app_init(){
window.iniciarPainelEmulti = function(){
    if(painelIniciado) return;
    painelIniciado = true;
    refreshHistoryFromStorage(function(arr){
      if(arr.length){
        var latest = arr.slice().sort(function(a,b){ return b.timestamp-a.timestamp; })[0];
        estadoApp.currentRecordId = latest.id;
        renderDashboard(latest);
      }
      fetchAndLoad();
    });
  };
}

// ===== módulo: js/app/main.js =====
// ======================================================================
// app/main.js — liga tudo
// Executa o "init" de cada módulo na MESMA ordem em que o código rodava no
// app.js original (isso preserva o comportamento). Carregado por app.js.
// ======================================================================
init_nucleo_periodos();
init_nucleo_config();
init_nucleo_listas_estado();
init_nucleo_dados();
init_abas_profissionais();
init_abas_analises_calculo();
init_abas_analises_render();
init_listas_atividade_coletiva();
init_nucleo_popovers();
init_visual_gauge();
init_visual_painel_kpi();
init_abas_m1_m2();
init_app_render();
init_app_filtro_lingueta();
init_app_historico();
init_app_carga();
init_app_alinhamento_tabelas();
init_app_init();

// ===== ponte com o auth.js =====
// O index.html define um stub de window.iniciarPainelEmulti que só marca a chamada
// como pendente (caso o login/sessão válida aconteça antes deste módulo carregar).
// Aqui a função real (init_app_init) já foi instalada; refaz a chamada pendente.
if (window.__emultiPendente) {
  window.__emultiPendente = false;
  window.iniciarPainelEmulti();
}
