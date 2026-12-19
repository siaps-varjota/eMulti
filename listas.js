// ======================================================================
// listas.js
// Arquivo consolidado a partir dos módulos de js/ (ver MODULOS.md).
// Cada seção "=== módulo: ... ===" corresponde a um arquivo original.
// ======================================================================

import { colsProfissionalNumeradas, tipoCalculo, JANELA_MESES, mesesElapsedDosQuadsSelecionadosUniao, colPendencias, colUltimaAtualizacao, limparNomeResponsavel, temAvisoSemVinculo, profissionaisRoster, ehProfissionalComparativoEmulti, EQUIPES, TOTAL_PROF_EMULTI_HEADER, profissionaisPorAtividade, equipeDoProfissionalTexto, calcularJanelaPeriodo, colIndex, colRespParticipantes, colTotalProfEmulti, createMultiSelect, dateColIndexForList, debounce, displayListName, equipeColIndex, escapeHtml, estadoApp, fmtBRDate, fmtDec, fmtInt, listDatasExpandidas, listDateColIdx, listModel, listMonthFilters, monthOptionLabel, monthOptionValue, monthOptionsForList, monthShortLabel, nomeEhDaEmulti, equipesDaEmultiDoProfissional, normalizeText, parseBRDate, suffixedName, nomeListaRelacionada, abaDaFonte, temaEhDiscussaoCasoPts, tipoEhReuniao, toInt, withinPeriod } from './nucleo.js';
import { ACAO_M2_FILTER_VALUE, DIAS_SEM_ATENDIMENTO_HEADER, FAIXAS_DIAS_SEM_ATENDIMENTO, PROF_EMULTI_FILTER_VALUE, riscoCfgBusca, buscaAtivaCompute, diasBucketLabel, profissionalBadgeHtml, riscoTableHtml, wireRiscoFiltros } from './abas.js';
import { latestWb } from './app.js';

// Dados das "Listas relacionadas" (abas M1/M2): todas as eMulti, independentes do filtro geral do topo
// (Equipe / Equipe - Unidade) — ver construirWbListas em app.js. Cada lista filtra só pelos próprios
// controles (pills de eMulti, Mês, filtros por coluna, busca). Sem esse cache (ainda não houve leitura
// da planilha), cai no latestSheets.
function fonteListas(){ return estadoApp.listasSheets || estadoApp.latestSheets || {}; }
// Pessoas atendidas / Busca-Ativa calculadas para uma lista (chave container::lista), já com a pill de eMulti dela.
function pessoasAtendidasDaLista(sk){
  return pessoasAtendidasParaMeses(listMonthFilters[sk] || [], fonteListas(), listEquipePill[sk] || '');
}
// Novas pessoas: histórico inteiro da eMulti da pill (o filtro Mês só escolhe o mês de entrada).
function novasPessoasDaLista(sk){
  return novasPessoasParaLista(fonteListas(), listEquipePill[sk] || '');
}
function ehListaCalculadaPorPill(name){
  return name === nomeListaRelacionada("Pessoas atendidas") || name === nomeListaRelacionada("Novas pessoas");
}

// ===== módulo: js/pdf/pdf-listas.js =====
// ======================================================================
// pdf/pdf-listas.js
// PDF das listas e helpers de PDF
// (módulo gerado a partir do app.js original — ver MODULOS.md)
// ======================================================================


// ---------- Exportar lista em PDF ----------
// Gera um PDF "elegante" (faixa de cabeçalho colorida + tabela) a partir
// do que está REALMENTE visível na tela: lê o <thead>/<tbody> do próprio
// card já filtrado (busca + filtros de coluna + filtro de mês), em vez
// de reconstruir a partir de latestSheets — assim o PDF bate 100% com o
// que os filtros ativos estão mostrando, sem duplicar a lógica deles.
function monthValueToLabel(v){
  var parts = String(v).split('-');
  return monthOptionLabel(new Date(+parts[0], +parts[1]-1, 1));
}

export function slugifyFileName(s){
  return normalizeText(s).replace(/[^A-Z0-9]+/g,'_').replace(/^_+|_+$/g,'');
}

// ---------- Helpers de PDF: alinhamento das colunas ----------
// Uma coluna é "numérica" quando TODOS os valores preenchidos têm
// dígitos e nenhuma letra (depois de tirar sufixos como "dias" e "%" e
// o "R$"): cobre inteiros, decimais com vírgula, percentuais, datas
// (12/03/2026), horas e códigos como CPF/CNS. Traços de "vazio" ("-",
// "—") são ignorados. Colunas de texto (nomes etc.) ficam à esquerda.
function pdfValorEhNumerico(v){
  var s = String(v == null ? '' : v).trim();
  if(!s || /^[-–—]+$/.test(s)) return null; // vazio: não decide nada
  var t = s.replace(/R\$/g,'').replace(/\s*(dias?|%)\s*$/i,'');
  return /\d/.test(t) && !/[A-Za-zÀ-ÿ]/.test(t);
}

// Devolve o columnStyles do autoTable ({indice:{halign:'center'}}) só
// pras colunas numéricas.
function pdfColunasNumericasCentralizadas(nCols, linhas){
  var estilos = {};
  for(var c = 0; c < nCols; c++){
    var temNumero = false, soNumeros = true;
    for(var r = 0; r < linhas.length; r++){
      var ehNum = pdfValorEhNumerico(linhas[r][c]);
      if(ehNum === null) continue;
      if(!ehNum){ soNumeros = false; break; }
      temNumero = true;
    }
    if(soNumeros && temNumero) estilos[c] = {halign:'center'};
  }
  return estilos;
}

// Acrescenta a coluna "Nº" (1, 2, 3...) na frente do cabeçalho e de cada
// linha, seguindo a ordem em que as linhas aparecem no PDF (a numeração
// continua entre as páginas). Devolve {head, body, columnStyles}, onde a
// coluna do número já sai estreita e centralizada.
export function pdfComNumeracao(head, linhas, larguraNum){
  var body = linhas.map(function(l, i){ return [String(i+1)].concat(l); });
  var estilos = pdfColunasNumericasCentralizadas(head.length+1, body);
  estilos[0] = {halign:'center', cellWidth: larguraNum || 30};
  return {head:['Nº'].concat(head), body:body, columnStyles:estilos};
}

// Escreve uma linha em destaque com o(s) profissional(is) selecionado(s),
// quebrando em várias linhas se a lista for longa. Devolve o novo y.
export function pdfLinhaProfissional(doc, rotulo, nomes, x, y, larguraMax){
  if(!nomes || !nomes.length) return y;
  doc.setFont('helvetica','bold');
  doc.setFontSize(10.5);
  doc.setTextColor(21,63,53);
  var linhas = doc.splitTextToSize(rotulo+': '+nomes.join(', '), larguraMax);
  doc.text(linhas, x, y);
  return y + 13*linhas.length;
}

// Coleta o que está visível na lista (colunas, linhas filtradas, resumo dos filtros) —
// compartilhado entre PDF e Excel pra os dois saírem sempre iguais ao que está na tela.
function coletarDadosLista(listName, card, acao){
  // Colunas ocultas na tela (ex.: "profissional 1".."5" da lista
  // "Participantes Ativ. Coletiva", resumidas no selo "AÇÃO M2" — ver
  // renderListCard) também ficam fora do PDF. headersOriginal preserva a
  // posição/nome de TODAS as colunas (mesmos índices usados pelos
  // seletores de filtro, ver filtrosAtivos abaixo); headers/linhasVisiveis
  // (usados na tabela do PDF) já saem sem essas colunas.
  var thEls = Array.prototype.slice.call(card.querySelectorAll('thead th'));
  var headersOriginal = thEls.map(function(th){ return th.textContent.trim(); });
  var idxsPdfOcultos = [];
  thEls.forEach(function(th, i){ if(th.classList.contains('part-col-oculta')) idxsPdfOcultos.push(i); });
  var headers = idxsPdfOcultos.length
    ? headersOriginal.filter(function(h,i){ return idxsPdfOcultos.indexOf(i) === -1; })
    : headersOriginal;
  var listKeyPdf = card.getAttribute('data-state-key') || listName;
  var mPdf = listModel[listKeyPdf];
  var todasLinhas = mPdf ? mPdf.rows : [];
  // Resumo Atividade Coletiva: coluna extra com os outros profissionais envolvidos e a equipe de
  // cada um (eMulti, ESF, ESB...), ligados a Participantes Ativ. Coletiva.
  var comEnvolvidos = (mPdf ? mPdf.view : []).some(function(row){ return row.envolvidosPdf !== null && row.envolvidosPdf !== undefined; });
  var linhasVisiveis = (mPdf ? mPdf.view : []).map(function(row){
      var celulas = row.t.slice();
      if(idxsPdfOcultos.length) celulas = celulas.filter(function(c,i){ return idxsPdfOcultos.indexOf(i) === -1; });
      if(comEnvolvidos) celulas.push(row.envolvidosPdf || '—');
      return celulas;
    });
  if(comEnvolvidos) headers = headers.concat(['Profissionais envolvidos (equipe)']);
  if(!linhasVisiveis.length){
    alert('Nenhuma linha visível com os filtros atuais dessa lista — ajuste os filtros antes de gerar o '+acao+'.');
    return null;
  }

  // Monta o resumo dos filtros ativos nesta lista, pra registrar no
  // cabeçalho do PDF exatamente o que foi aplicado.
  var filtrosAtivos = [];
  var profissionaisSel = [];
  var searchInput = card.querySelector('.list-search');
  if(searchInput && searchInput.value.trim()) filtrosAtivos.push('Busca: "'+searchInput.value.trim()+'"');
  var mesesSelecionados = listMonthFilters[listKeyPdf] || [];
  if(mesesSelecionados.length){
    filtrosAtivos.push('Mês: '+mesesSelecionados.map(monthValueToLabel).join(', '));
  }
  card.querySelectorAll('.filter-pair').forEach(function(pair){
    var colSelect = pair.querySelector('.filter-col');
    var valWrap = pair.querySelector('.filter-val-ms');
    var vals = (valWrap && valWrap._msInstance) ? valWrap._msInstance.getSelected() : [];
    if(colSelect && colSelect.value !== '' && vals.length){
      var rotuloColuna = colSelect.options[colSelect.selectedIndex]
        ? colSelect.options[colSelect.selectedIndex].text
        : colSelect.value;
      // Filtro em coluna de profissional ("Profissional", "Profissional da
      // eMulti", "Profissional 1"...) vira uma linha em destaque logo
      // abaixo do título, em vez de só mais um item da lista de filtros.
      if(colSelect.value !== PROF_SEC_FILTER_VALUE && /PROFISSIONAL/.test(normalizeText(rotuloColuna))){
        vals.forEach(function(v){ if(profissionaisSel.indexOf(v) === -1) profissionaisSel.push(v); });
      } else {
        filtrosAtivos.push(rotuloColuna+': '+vals.join(', '));
      }
    }
  });

  var totalLinhas = todasLinhas.length;
  var nomeExibicao = displayListName(listName);
  // Equipe = a pill de eMulti marcada NA LISTA (o filtro geral do topo não vale pras listas).
  var pillAtiva = card.querySelector('[data-equipe-pill].active');
  var equipeLabel = (pillAtiva && pillAtiva.getAttribute('data-equipe-label')) || 'Todas as eMulti';

  return {headers:headers, linhasVisiveis:linhasVisiveis, filtrosAtivos:filtrosAtivos, profissionaisSel:profissionaisSel, totalLinhas:totalLinhas, nomeExibicao:nomeExibicao, equipeLabel:equipeLabel};
}

// Converte o texto da célula em valor de planilha: inteiros curtos viram número (dá pra somar/ordenar);
// datas, CPF/CNS, códigos com zero à esquerda e textos ficam como texto. "—" (vazio) vira célula vazia.
function valorCelulaExcel(v){
  var t = String(v == null ? '' : v).trim();
  if(t === '' || t === '—' || t === '-') return '';
  if(/^(0|[1-9]\d{0,6})$/.test(t)) return Number(t);
  return t;
}

export function gerarExcelLista(listName, card){
  if(!card) return;
  if(typeof XLSX === 'undefined' || !XLSX.utils){
    alert('Não foi possível carregar a biblioteca de Excel (verifique a conexão com a internet) — tente novamente.');
    return;
  }
  var d = coletarDadosLista(listName, card, 'Excel');
  if(!d) return;
  var head = ['Nº'].concat(d.headers);
  var linhas = d.linhasVisiveis.map(function(cel, i){ return [i+1].concat(cel.map(valorCelulaExcel)); });
  var ws = XLSX.utils.aoa_to_sheet([head].concat(linhas));
  ws['!cols'] = head.map(function(h, c){
    var max = String(h).length;
    for(var r=0; r<linhas.length && r<300; r++){ var l = String(linhas[r][c] == null ? '' : linhas[r][c]).length; if(l > max) max = l; }
    return {wch: Math.max(6, Math.min(max + 2, 48))};
  });
  ws['!freeze'] = {xSplit:0, ySplit:1};
  ws['!views'] = [{state:'frozen', ySplit:1}];
  ws['!autofilter'] = {ref: XLSX.utils.encode_range({s:{r:0,c:0}, e:{r:linhas.length, c:head.length-1}})};
  // Aba 2: de onde vieram os dados (equipe, filtros aplicados, data de geração).
  var info = [
    ['Painel eMulti — Indicadores M1 e M2'],
    ['Lista', d.nomeExibicao],
    ['Equipe', d.equipeLabel],
    ['Gerado em', new Date().toLocaleString('pt-BR')],
    ['Linhas exportadas', d.linhasVisiveis.length+' de '+d.totalLinhas]
  ];
  if(d.profissionaisSel.length) info.push([d.profissionaisSel.length > 1 ? 'Profissionais' : 'Profissional', d.profissionaisSel.join(', ')]);
  if(d.filtrosAtivos.length) d.filtrosAtivos.forEach(function(f, i){ info.push([i === 0 ? 'Filtros' : '', f]); });
  else info.push(['Filtros', 'Sem filtros aplicados — todos os registros.']);
  var wsInfo = XLSX.utils.aoa_to_sheet(info);
  wsInfo['!cols'] = [{wch:20},{wch:80}];
  var wb = XLSX.utils.book_new();
  var nomeAba = String(d.nomeExibicao).replace(/[\\\/\?\*\[\]:]/g, ' ').trim().slice(0, 31) || 'Lista';
  XLSX.utils.book_append_sheet(wb, ws, nomeAba);
  XLSX.utils.book_append_sheet(wb, wsInfo, 'Filtros e resumo');
  XLSX.writeFile(wb, slugifyFileName(d.nomeExibicao)+'__'+slugifyFileName(d.equipeLabel)+'__'+slugifyFileName(new Date().toLocaleDateString('pt-BR'))+'.xlsx');
}

export function gerarPdfLista(listName, card, btn){
  if(!card) return;
  var jspdfNs = window.jspdf;
  if(!jspdfNs || !jspdfNs.jsPDF){
    alert('Não foi possível carregar a biblioteca de geração de PDF (verifique a conexão com a internet) — tente novamente.');
    return;
  }
  var dadosLista = coletarDadosLista(listName, card, 'PDF');
  if(!dadosLista) return;
  var headers = dadosLista.headers, linhasVisiveis = dadosLista.linhasVisiveis, filtrosAtivos = dadosLista.filtrosAtivos,
      profissionaisSel = dadosLista.profissionaisSel, totalLinhas = dadosLista.totalLinhas,
      nomeExibicao = dadosLista.nomeExibicao, equipeLabel = dadosLista.equipeLabel;

  var doc = new jspdfNs.jsPDF({orientation: headers.length > 6 ? 'landscape' : 'portrait', unit:'pt', format:'a4'});
  var pageWidth = doc.internal.pageSize.getWidth();
  var pageHeight = doc.internal.pageSize.getHeight();
  var margin = 28;

  // ---- Faixa de cabeçalho ----
  doc.setFillColor(21,63,53);
  doc.rect(0,0,pageWidth,64,'F');
  doc.setTextColor(238,243,234);
  doc.setFont('helvetica','bold');
  doc.setFontSize(15);
  doc.text('Painel eMulti — Indicadores M1 e M2', margin, 26);
  doc.setFont('helvetica','normal');
  doc.setFontSize(10);
  doc.setTextColor(159,192,174);
  doc.text(equipeLabel, margin, 42);
  doc.setFontSize(8.5);
  doc.text('Gerado em '+new Date().toLocaleString('pt-BR'), pageWidth-margin, 26, {align:'right'});

  // ---- Título da lista + resumo dos filtros ----
  var y = 84;
  doc.setTextColor(21,63,53);
  doc.setFont('helvetica','bold');
  doc.setFontSize(13);
  doc.text(nomeExibicao, margin, y);
  y += 16;
  y = pdfLinhaProfissional(doc, profissionaisSel.length > 1 ? 'Profissionais' : 'Profissional', profissionaisSel, margin, y, pageWidth-margin*2);
  doc.setFont('helvetica','normal');
  doc.setFontSize(9);
  doc.setTextColor(81,96,90);
  if(filtrosAtivos.length){
    filtrosAtivos.forEach(function(linha){
      var quebradas = doc.splitTextToSize('• '+linha, pageWidth-margin*2);
      doc.text(quebradas, margin, y);
      y += 12*quebradas.length;
    });
  } else {
    doc.text('Sem filtros aplicados — exibindo todos os registros.', margin, y);
    y += 12;
  }
  doc.text(fmtInt(linhasVisiveis.length)+' de '+fmtInt(totalLinhas)+(totalLinhas===1?' linha no total.':' linhas no total.'), margin, y);
  y += 10;

  var tabelaPdf = pdfComNumeracao(headers, linhasVisiveis, linhasVisiveis.length > 999 ? 36 : 30);
  doc.autoTable({
    startY: y+6,
    head: [tabelaPdf.head],
    body: tabelaPdf.body,
    theme: 'grid',
    columnStyles: tabelaPdf.columnStyles,
    margin: {left:margin, right:margin, bottom:34},
    styles: {font:'helvetica', fontSize: headers.length > 9 ? 7 : (headers.length > 6 ? 7.8 : 8.6), cellPadding:4, overflow:'linebreak', textColor:[19,36,31], lineColor:[220,228,214], lineWidth:0.5},
    headStyles: {fillColor:[21,63,53], textColor:255, fontStyle:'bold', halign:'center', valign:'middle'},
    alternateRowStyles: {fillColor:[241,244,238]},
    didDrawPage: function(){
      doc.setFontSize(8);
      doc.setTextColor(150,158,152);
      doc.text('Página '+doc.internal.getCurrentPageInfo().pageNumber, pageWidth-margin, pageHeight-14, {align:'right'});
    }
  });

  var arquivo = slugifyFileName(nomeExibicao)+'__'+slugifyFileName(equipeLabel)+'__'+slugifyFileName(new Date().toLocaleDateString('pt-BR'))+'.pdf';
  doc.save(arquivo);
}

// ===== módulo: js/listas/atividade-coletiva.js =====
// ======================================================================
// listas/atividade-coletiva.js
// Listas — participantes e resumo de atividade coletiva (AÇÃO M2 + modal)
// (módulo gerado a partir do app.js original — ver MODULOS.md)
// ======================================================================


// "Participantes Ativ. Coletiva" não tem uma única coluna "profissional"
// — tem "Responsavel Atividade" + "profissional 1" a "profissional 5"
// (até 6 pessoas podem estar envolvidas na mesma atividade; ver
// iPProfCols em calcularSinteseParaPeriodo, que já usa essas 6 colunas
// pra filtrar M1). A coluna "Profissional" da tabela "Pessoas
// atendidas" precisa juntar o valor de TODAS elas — antes usava só
// profissionalColIndex, que por buscar "PROFISSIONAL" por substring
// parava na primeira batida ("profissional 1"), então ignorava o
// Responsável e as colunas 2 a 5.
export function colsProfissionaisParticipantes(headerRow){
  var idxs = [colRespParticipantes(headerRow)].concat(colsProfissionalNumeradas(headerRow))
    .filter(function(i){ return i>=0; });
  if(idxs.length) return idxs;
  var single = profissionalColIndex(headerRow);
  return single >= 0 ? [single] : [];
}

// Só as colunas numeradas ("profissional 1" a "profissional 5"), SEM
// "Responsavel Atividade" — usado pelo filtro virtual "Profissional da
// eMulti" da lista "Participantes Ativ. Coletiva" (ver PROF_EMULTI_FILTER_VALUE
// logo abaixo): o que importa pro indicador é se ALGUM dos profissionais
// envolvidos na atividade (não necessariamente o responsável) é da
// eMulti — mesmo quando o responsável não é, a atividade ainda conta
// como coletiva da eMulti (só não é "compartilhada").
// Colunas "Data 1", "Data 2"… da lista Pessoas atendidas: no filtro por coluna viram UMA
// opção só ("Data"), que procura a data em qualquer uma delas.
var DATAS_FILTER_VALUE = 'datas_n';
function colsDatasNumeradas(headerRow){
  var out = [];
  (headerRow || []).forEach(function(h, i){ if(/^Data \d+$/.test(String(h))) out.push(i); });
  return out;
}
// Todas as datas da pessoa (inclusive as que passam das 10 colunas exibidas), quando a linha as traz.
function datasDaLinhaLista(row, colIdxs){
  var src = row && row.src;
  if(src && src.todasDatas) return src.todasDatas;
  return colIdxs.map(function(ci){ return row.t[ci]; });
}
function chaveDataBR(v){ var m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(v||'')); return m ? +(m[3]+m[2]+m[1]) : 0; }

// Filtro virtual "Profissional secundário" (Resumo Atividade Coletiva e Participantes Ativ.
// Coletiva): a linha bate se QUALQUER um dos profissionais secundários da atividade for um
// dos nomes marcados. Os secundários de cada linha ficam em row.sec do modelo da lista
// (ver secundariosDaLinhaLista), comparados sem acento/maiúscula.
var PROF_SEC_FILTER_VALUE = 'prof_sec';

// Profissionais secundários (envolvidos, sem o responsável) de uma linha da planilha:
// - Participantes Ativ. Coletiva: colunas "profissional 1" a "profissional 5";
// - Resumo Atividade Coletiva: nomes ligados a Participantes (profissionaisPorAtividade).
// Texto "Nome (equipe); Nome (equipe)" dos profissionais envolvidos (sem o responsável) de uma
// linha do Resumo Atividade Coletiva, para o PDF/Excel. "" quando não há envolvidos; null sem ligação.
function envolvidosComEquipeTexto(r){
  var profs = profissionaisPorAtividade.get(r);
  if(!profs) return null;
  return profs.filter(function(p){ return !p.responsavel && p.nome; }).map(function(p){
    var eq = equipeDoProfissionalTexto(p);
    return p.nome + ' (' + (eq || 'equipe não informada') + ')';
  }).join('; ');
}

function secundariosDaLinhaLista(name, headers, r){
  var nomes = [];
  if(ehListaResumoAtividadeColetiva(name)){
    var profs = profissionaisPorAtividade.get(r);
    (profs || []).forEach(function(p){ if(!p.responsavel && p.nome) nomes.push(String(p.nome).trim()); });
  } else if(displayListName(name) === "Participantes Ativ. Coletiva"){
    var iResp = colRespParticipantes(headers);
    var resp = iResp >= 0 ? normalizeText(limparNomeResponsavel(r[iResp])) : '';
    colsProfissionaisNumerados(headers).forEach(function(ci){
      var v = String(r[ci] == null ? '' : r[ci]).trim();
      if(v && normalizeText(v) !== resp) nomes.push(v);
    });
  }
  var vistos = {};
  return nomes.filter(function(n){ var k = normalizeText(n); if(vistos[k]) return false; vistos[k] = true; return true; });
}

function colIndexIdAtividadeExato(headers){
  return (headers || []).findIndex(function(h){ return normalizeText(h).trim() === 'ID_ATIVIDADE'; });
}

export function colsProfissionaisNumerados(headerRow){
  return colsProfissionalNumeradas(headerRow);
}

// Coluna "Quantidade Profissionais Envolvidos" (qualquer grafia com Quantidade/Qtd/Nº de
// profissionais envolvidos) da lista "Participantes Ativ. Coletiva": fica oculta na tela e no PDF
// (mesma classe .part-col-oculta das colunas "profissional 1..5"; o índice da coluna não muda,
// então filtros e PDF continuam alinhados).
// Colunas "equipe profissional 1..N" (equipe de cada envolvido, vinda do PEC): ficam ocultas na
// lista Participantes, como as colunas "profissional N"; a equipe aparece no modal e no PDF.
export function colsEquipesProfissionais(headerRow){
  var idxs = [];
  (headerRow||[]).forEach(function(h, i){ if(/^EQUIPE[\s_]+PROFISSIONAL[\s_]+\d+$/.test(normalizeText(h).trim())) idxs.push(i); });
  return idxs;
}

export function colQtdProfEnvolvidosOculta(headerRow){
  for(var i=0;i<(headerRow||[]).length;i++){
    var h = normalizeText(headerRow[i]);
    if(h.indexOf("PROFISSIONAIS") !== -1 && h.indexOf("ENVOLVIDOS") !== -1
       && (h.indexOf("QUANT") !== -1 || h.indexOf("QTD") !== -1 || h.indexOf("NUMERO") !== -1 || /\bN[ºO°]/.test(h))) return i;
  }
  return -1;
}

// ---------- "Participantes Ativ. Coletiva": selo AÇÃO M2 + modal Detalhes ----------
// Em vez de mostrar "Responsavel Atividade" + "profissional 1" a
// "profissional 5" como 5 colunas soltas, a lista resume tudo num selo
// "AÇÃO M2" (Compartilhada quando 2+ profissionais estão envolvidos na
// mesma participação, Específica quando só 1) e um botão "Detalhes" que
// abre a ficha completa da linha. As colunas originais continuam no DOM
// (só ficam ocultas via CSS — classe .part-col-oculta), então os filtros
// já existentes ("Profissional da eMulti", busca, exportar PDF) seguem
// funcionando sem duplicar lógica (ver ajuste em gerarPdfLista).
function nomesEnvolvidosParticipacao(headers, row){
  var envolvidos = [];
  var iResp = colRespParticipantes(headers);
  if(iResp >= 0){
    var vResp = String(row[iResp]||"").trim();
    if(vResp){
      var respEhEmulti = nomeEhDaEmulti(vResp);
      envolvidos.push({rotulo: respEhEmulti ? "Responsável (eMulti)" : (temAvisoSemVinculo(vResp) ? "Responsável (sem vínculo com a eMulti)" : "Responsável"), nome:limparNomeResponsavel(vResp)});
    }
  }
  var secundarios = [];
  colsProfissionaisNumerados(headers).forEach(function(ci){
    var v = String(row[ci]||"").trim();
    if(v) secundarios.push(v);
  });
  secundarios.forEach(function(nome, i){
    envolvidos.push({
      rotulo: "Profissional envolvido (secundário)" + (secundarios.length > 1 ? " "+(i+1) : ""),
      nome: nome
    });
  });
  return envolvidos;
}

function classificarAcaoM2Participacao(headers, row){
  var envolvidos = nomesEnvolvidosParticipacao(headers, row);
  var qtd = envolvidos.length;
  if(qtd === 0) return {classe:"semregistro", label:"Sem registro", qtd:qtd, qtdEmulti:0};
  // Só é ação da eMulti (Específica ou Compartilhada) se pelo menos 1 dos envolvidos
  // — responsável OU profissional envolvido — é da eMulti. O responsável não precisa ser.
  var vistos = {}, qtdEmulti = 0;
  envolvidos.forEach(function(e){
    var k = normalizeText(e.nome);
    if(vistos[k]) return;
    vistos[k] = true;
    if(nomeEhDaEmulti(e.nome)) qtdEmulti++;
  });
  // Sem a lista PROFISSIONAIS carregada não dá pra saber quem é da eMulti: mantém a regra antiga.
  if(profissionaisRoster.length > 0 && qtdEmulti === 0)
    return {classe:"sememulti", label:"Sem eMulti", qtd:qtd, qtdEmulti:0};
  if(qtd >= 2) return {classe:"compartilhada", label:"Compartilhada", qtd:qtd, qtdEmulti:qtdEmulti};
  return {classe:"especifica", label:"Específica", qtd:qtd, qtdEmulti:qtdEmulti};
}

// ---------- "Resumo Atividade Coletiva": AÇÃO M2 + Detalhes ----------
// Cada linha desta lista é UMA atividade coletiva. O enquadramento segue
// a mesma regra que alimenta o numerador do M2 (ver "atividadesCompartilhadasListas"):
// Só entra na eMulti a atividade com pelo menos 1 profissional da eMulti
// (coluna "Total de Profissionais da EMulti", ligada a Participantes Ativ.
// Coletiva, que conta responsável + envolvidos); com 0, a linha nem chega
// aqui (é removida da lista e do M2 — ver abas.js e nucleo.js).
// Dentro das que entram:
//  - responsável da eMulti sozinho (1 profissional no total) = Específica
//  - responsável da eMulti + outro profissional = Compartilhada
//  - responsável fora da eMulti + 1+ da eMulti = Compartilhada
// Sem a coluna da eMulti para aquela linha, vale só a regra de 2+ profissionais.
export function ehListaResumoAtividadeColetiva(name){
  return displayListName(name) === "Resumo Atividade Coletiva";
}

function textoCelulaLista(row, idx){
  if(idx < 0) return '';
  var v = row[idx];
  return (v===undefined||v===null) ? '' : String(v).trim();
}

export function classificarAcaoM2Atividade(headers, row){
  // Reunião (de equipe / outras equipes / intersetorial): só é Compartilhada
  // quando o tema é "Discussão de caso / Projeto terapêutico singular" — mesma
  // regra do numerador do M2 (ver calcularIndicadoresDoPeriodo).
  var iTipoReun = colIndex(headers, "tipo_atividade");
  if(iTipoReun >= 0 && tipoEhReuniao(textoCelulaLista(row, iTipoReun))){
    var iTemaReun = colIndex(headers, "temas_reuniao");
    if(iTemaReun < 0 || !temaEhDiscussaoCasoPts(textoCelulaLista(row, iTemaReun))){
      return {classe:"especifica", label:"Específica", qtd:0, totalEmulti:null, motivo:"reuniaosemtema"};
    }
  }
  var iTot = colIndex(headers, "qtd_total_profissionais");
  var iEnv = colIndex(headers, "qtd_profissionais_envolvidos");
  var iEm = colTotalProfEmulti(headers);
  if(iTot < 0 && iEnv < 0) return {classe:"semregistro", label:"Sem registro", qtd:0, totalEmulti:null, motivo:"semcolunas"};
  var vTot = textoCelulaLista(row, iTot);
  var totalGeral = (vTot !== '') ? toInt(vTot) : 1 + toInt(textoCelulaLista(row, iEnv));
  var vEm = textoCelulaLista(row, iEm);
  var totalEmulti = (vEm !== '') ? toInt(vEm) : null;
  // Quando os NOMES da atividade estão disponíveis (ligação com Participantes Ativ.
  // Coletiva), eles mandam: o responsável NÃO precisa ser da eMulti — basta 1 da
  // eMulti entre responsável + profissionais envolvidos. Responsável de fora + 1
  // envolvido da eMulti = 2 profissionais = Compartilhada, mesmo que o total da
  // planilha esteja menor.
  var profsNomes = (row && profissionaisPorAtividade) ? profissionaisPorAtividade.get(row) : undefined;
  if(profsNomes && profsNomes.length){
    totalEmulti = profsNomes.filter(function(p){ return p.emulti; }).length;
    totalGeral = Math.max(totalGeral, profsNomes.length);
  }
  var temEmulti = (totalEmulti === null) ? true : totalEmulti >= 1;
  if(totalGeral >= 2 && temEmulti) return {classe:"compartilhada", label:"Compartilhada", qtd:totalGeral, totalEmulti:totalEmulti, motivo:"ok"};
  return {classe:"especifica", label:"Específica", qtd:totalGeral, totalEmulti:totalEmulti,
          motivo: (totalGeral >= 2 && !temEmulti) ? "sememulti" : "umprofissional"};
}

// Escolhe o classificador certo conforme a lista (Participantes x Resumo).
export function classificarAcaoM2Lista(name, headers, row){
  return ehListaResumoAtividadeColetiva(name)
    ? classificarAcaoM2Atividade(headers, row)
    : classificarAcaoM2Participacao(headers, row);
}

// ---------- Registros que ainda podem ser corrigidos no PEC (prazo de 24 h) ----------
// Varre "Resumo Atividade Coletiva" e "Resumo Reuniões" atrás de ações que hoje contam como
// ESPECÍFICAS (só 1 profissional, ou reunião sem o tema Discussão de Caso/PTS) e foram
// realizadas dentro do prazo. Quando a data vem com hora, o prazo é exato; quando vem só a data,
// vale "hoje" (dentro do prazo) e "ontem" (pode estar no limite — conferir o horário no PEC).
export var PRAZO_CORRECAO_HORAS = 24;
function lerDataHoraRegistro(raw){
  var t = String(raw === undefined || raw === null ? '' : raw).trim();
  var m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ T,]+(\d{1,2}):(\d{2}))?/);
  var y, mo, d, hh = null, mi = null;
  if(m){ d = +m[1]; mo = +m[2]; y = +m[3]; if(m[4] !== undefined){ hh = +m[4]; mi = +m[5]; } }
  else {
    m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T]+(\d{1,2}):(\d{2}))?/);
    if(!m) return null;
    y = +m[1]; mo = +m[2]; d = +m[3]; if(m[4] !== undefined){ hh = +m[4]; mi = +m[5]; }
  }
  return {data: new Date(y, mo-1, d, hh === null ? 0 : hh, mi === null ? 0 : mi), temHora: hh !== null};
}
function situacaoPrazo(dt, agora){
  if(!dt) return null;
  if(dt.temHora){
    var h = (agora.getTime() - dt.data.getTime()) / 3600000;
    if(h < 0 || h >= PRAZO_CORRECAO_HORAS) return null;
    return {exato: true, restantes: Math.max(0, PRAZO_CORRECAO_HORAS - h)};
  }
  var hoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
  var dias = Math.round((hoje.getTime() - dt.data.getTime()) / 86400000);
  if(dias === 0) return {exato: false, rotulo: 'hoje'};
  if(dias === 1) return {exato: false, rotulo: 'ontem (prazo pode estar acabando)'};
  return null;
}
export function registrosCorrigiveisNoPrazo(agora){
  agora = agora || new Date();
  var itens = [];
  function txt(row, i){ return i < 0 ? '' : String(row[i] === undefined || row[i] === null ? '' : row[i]).trim(); }
  var ac = estadoApp.latestSheets && estadoApp.latestSheets[suffixedName("Resumo Atividade Coletiva")];
  if(ac && ac.rows){
    var iD = colIndex(ac.headers, "data"), iT = colIndex(ac.headers, "tipo_atividade"), iR = colIndex(ac.headers, "responsavel");
    var iId = colIndexIdAtividadeExato(ac.headers);
    ac.rows.forEach(function(r){
      var sit = situacaoPrazo(lerDataHoraRegistro(r[iD]), agora);
      if(!sit) return;
      var c = classificarAcaoM2Atividade(ac.headers, r);
      if(c.classe !== 'especifica') return;
      var motivo = c.motivo === 'reuniaosemtema' ? 'Reunião sem o tema Discussão de Caso/PTS: se houve discussão de caso, marque o tema'
        : c.motivo === 'sememulti' ? 'Nenhum profissional da eMulti registrado: confira o cadastro'
        : 'Só 1 profissional registrado: se houve outro, registre como secundário (CNS diferente)';
      itens.push({fonte: 'Atividade coletiva', lista: 'Resumo Atividade Coletiva', id: txt(r, iId), data: txt(r, iD), tipo: txt(r, iT), resp: txt(r, iR), motivo: motivo, sit: sit});
    });
  }
  var rr = estadoApp.latestSheets && estadoApp.latestSheets[suffixedName("Resumo Reuniões")];
  if(rr && rr.rows){
    var jD = colIndex(rr.headers, "data"), jT = colIndex(rr.headers, "tipo_reuniao"), jTema = colIndex(rr.headers, "temas_reuniao"), jQ = colIndex(rr.headers, "qtd_participantes"), jR = colIndex(rr.headers, "responsavel");
    rr.rows.forEach(function(r){
      var sit = situacaoPrazo(lerDataHoraRegistro(r[jD]), agora);
      if(!sit) return;
      var semTema = jTema < 0 || !temaEhDiscussaoCasoPts(txt(r, jTema));
      var umSo = toInt(txt(r, jQ)) < 2;
      if(!semTema && !umSo) return;
      var motivo = semTema ? 'Reunião sem o tema Discussão de Caso/PTS: se houve discussão de caso, marque o tema'
        : 'Só 1 participante registrado: se houve outro profissional, registre como secundário (CNS diferente)';
      itens.push({fonte: 'Reunião', lista: 'Resumo Reuniões', id: '', data: txt(r, jD), tipo: txt(r, jT), resp: txt(r, jR), motivo: motivo, sit: sit});
    });
  }
  return itens;
}

function montarDetalhesAtividadeHTML(headers, row){
  var classificacao = classificarAcaoM2Atividade(headers, row);
  var iData = colIndex(headers, "data");
  var iTipo = colIndex(headers, "tipo_atividade");
  var iEquipe = colIndex(headers, "equipe_unidade");
  if(iEquipe < 0 && typeof equipeColIndex === 'function') iEquipe = equipeColIndex(headers);
  var iTot = colIndex(headers, "qtd_total_profissionais");
  var iEm = colTotalProfEmulti(headers);
  var data = textoCelulaLista(row, iData);
  var tipo = textoCelulaLista(row, iTipo);
  var equipe = textoCelulaLista(row, iEquipe);
  var totalGeralTxt = textoCelulaLista(row, iTot);
  var totalEmultiTxt = textoCelulaLista(row, iEm);

  var camposGrid = [
    equipe ? {label:'Equipe / Unidade', valor:equipe} : null,
    tipo ? {label:'Tipo de Atividade', valor:tipo} : null,
    totalGeralTxt ? {label:'Total de profissionais', valor:totalGeralTxt} : null,
    totalEmultiTxt ? {label:'Profissionais da eMulti', valor:totalEmultiTxt} : null
  ].filter(Boolean);
  var infoBoxes = camposGrid.length
    ? '<div class="part-modal-grid">' + camposGrid.map(function(c){
        return '<div><div class="part-modal-label">'+escapeHtml(c.label)+'</div><div class="part-modal-value">'+escapeHtml(c.valor)+'</div></div>';
      }).join('') + '</div>'
    : '';

  // Demais colunas da linha (as que ainda não apareceram acima), para a
  // ficha mostrar a atividade completa sem depender do nome de cada coluna.
  var jaMostradas = {};
  [iData, iTipo, iEquipe, iTot, iEm].forEach(function(i){ if(i >= 0) jaMostradas[i] = true; });
  var outros = [];
  headers.forEach(function(h, i){
    if(jaMostradas[i]) return;
    var v = textoCelulaLista(row, i);
    if(v !== '') outros.push({label:String(h), valor:v});
  });
  // Profissionais da atividade (nomes), ligados a Participantes Ativ.
  // Coletiva — só o quantitativo não bastava pra conferir quem participou.
  var profs = (row && profissionaisPorAtividade) ? profissionaisPorAtividade.get(row) : undefined;
  var profsHtml = '';
  if(profs && profs.length){
    var nEm = profs.filter(function(p){ return p.emulti; }).length;
    profsHtml = '<div class="part-modal-section"><div class="part-modal-section-title">Profissionais da atividade ('+profs.length+')</div>'
      + profs.map(function(p){
          return '<div class="part-modal-prof part-modal-prof-linha">'
            + '<span class="part-modal-prof-nome">'+escapeHtml(p.nome)+'</span>'
            + '<span class="part-modal-prof-tags">'
            +   '<span class="part-modal-tag '+(p.responsavel ? 'tag-resp' : 'tag-part')+'">'+(p.responsavel ? 'Responsável' : 'Participante')+'</span>'
            +   '<span class="part-modal-tag '+(p.emulti ? 'tag-emulti' : 'tag-fora')+'">'+(p.emulti ? escapeHtml(equipeDoProfissionalTexto(p)) : (equipeDoProfissionalTexto(p) ? escapeHtml(equipeDoProfissionalTexto(p)) : 'Fora da eMulti'))+'</span>'
            + '</span></div>';
        }).join('')
      + '<div class="part-modal-nota">'+nEm+' da eMulti · '+(profs.length-nEm)+' de fora da eMulti'
      + ((totalGeralTxt && toInt(totalGeralTxt) !== profs.length) ? ' — o total informado na atividade é '+escapeHtml(totalGeralTxt)+' (a diferença são profissionais sem nome registrado nas colunas de Participantes).' : '')
      + '</div></div>';
  } else {
    profsHtml = '<div class="part-modal-section"><div class="part-modal-section-title">Profissionais da atividade</div>'
      + '<div class="part-modal-prof part-modal-prof-vazio">Nomes não disponíveis: não foi possível ligar esta atividade à lista Participantes Ativ. Coletiva.</div></div>';
  }
  var outrosHtml = outros.length
    ? '<div class="part-modal-section"><div class="part-modal-section-title">Demais informações</div>'
      + '<div class="part-modal-grid">' + outros.map(function(c){
          return '<div><div class="part-modal-label">'+escapeHtml(c.label)+'</div><div class="part-modal-value">'+escapeHtml(c.valor)+'</div></div>';
        }).join('') + '</div></div>'
    : '';

  var notaClassificacao;
  if(classificacao.classe === 'compartilhada'){
    notaClassificacao = classificacao.qtd+' profissionais na atividade, com participação da eMulti — conta como Ação Compartilhada (M2).';
  } else if(classificacao.motivo === 'reuniaosemtema'){
    notaClassificacao = 'Reunião sem o tema "Discussão de caso / Projeto terapêutico singular" — não conta como Ação Compartilhada (M2).';
  } else if(classificacao.motivo === 'sememulti'){
    notaClassificacao = classificacao.qtd+' profissionais na atividade, mas nenhum da eMulti — a atividade não entra na eMulti.';
  } else if(classificacao.classe === 'especifica'){
    notaClassificacao = 'Apenas 1 profissional na atividade — conta como Ação Específica (individual).';
  } else {
    notaClassificacao = 'Não há coluna de quantidade de profissionais nesta lista para classificar a ação.';
  }

  return '<div class="part-modal-head"><span class="part-modal-eyebrow">Detalhes da Atividade Coletiva</span></div>'
    + '<h3 class="part-modal-title">'+escapeHtml(tipo || 'Atividade coletiva')+'</h3>'
    + (data ? '<div class="part-modal-sub">Data: '+escapeHtml(data)+'</div>' : '')
    + infoBoxes
    + profsHtml
    + outrosHtml
    + '<div class="part-modal-section part-modal-enquadramento">'
      + '<div class="part-modal-section-title">Enquadramento (AÇÃO M2)</div>'
      + acaoM2BadgeHTML(classificacao)
      + '<div class="part-modal-nota">'+escapeHtml(notaClassificacao)+'</div>'
    + '</div>';
}

export function acaoM2BadgeHTML(classificacao, extraHtml){
  var icone = classificacao.classe === "compartilhada"
    ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="6" cy="12" r="2.5"/><circle cx="17" cy="6" r="2.5"/><circle cx="17" cy="18" r="2.5"/><path d="M8.2 10.8l6.6-3.6M8.2 13.2l6.6 3.6"/></svg>'
    : classificacao.classe === "especifica"
      ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3" fill="currentColor" stroke="none"/></svg>'
      : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16h.01"/></svg>';
  return '<span class="acao-m2-badge acao-m2-'+classificacao.classe+(extraHtml ? ' acao-m2-badge-com-acao' : '')+'">'+icone+'<span>'+escapeHtml(classificacao.label)+'</span>'+(extraHtml||'')+'</span>';
}

// Olho de "Detalhes" só com ícone, para ficar DENTRO do selo AÇÃO M2 (Participantes
// Ativ. Coletiva) e economizar a coluna "Ações".
export function detalhesIconeBtnHTML(listName, rowIdx){
  return '<button type="button" class="detalhes-part-btn-inline" title="Detalhes" aria-label="Detalhes" data-detalhes-part-list="'+escapeHtml(listName)+'" data-detalhes-part-idx="'+rowIdx+'">'
    + '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z"/><circle cx="12" cy="12" r="3"/></svg></button>';
}

export function detalhesBtnHTML(listName, rowIdx){
  return '<button type="button" class="detalhes-part-btn" data-detalhes-part-list="'+escapeHtml(listName)+'" data-detalhes-part-idx="'+rowIdx+'">'
    + '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z"/><circle cx="12" cy="12" r="3"/></svg>'
    + '<span>Detalhes</span></button>';
}

function valorColunaParticipacao(headers, row, nomeCol){
  var idx = colIndex(headers, nomeCol);
  if(idx < 0) return '';
  var v = row[idx];
  return String(v===undefined||v===null?'':v).trim();
}

function montarDetalhesParticipacaoHTML(headers, row){
  var participante = valorColunaParticipacao(headers, row, 'participante') || valorColunaParticipacao(headers, row, 'nome');
  var data = valorColunaParticipacao(headers, row, 'data_hora') || valorColunaParticipacao(headers, row, 'data');
  var equipe = valorColunaParticipacao(headers, row, 'equipe_unidade');
  var tipoAtividade = valorColunaParticipacao(headers, row, 'tipo_atividade');
  var totalProfEmulti = colTotalProfEmulti(headers) >= 0 ? valorColunaParticipacao(headers, row, TOTAL_PROF_EMULTI_HEADER) : '';
  var classificacao = classificarAcaoM2Participacao(headers, row);
  var envolvidos = nomesEnvolvidosParticipacao(headers, row);

  var envolvidosHtml = envolvidos.length
    ? envolvidos.map(function(p){
        return '<div class="part-modal-prof"><b>'+escapeHtml(p.rotulo)+':</b> '+escapeHtml(p.nome)+'</div>';
      }).join('')
    : '<div class="part-modal-prof part-modal-prof-vazio">Nenhum profissional registrado nesta linha.</div>';

  var camposGrid = [
    equipe ? {label:'Equipe / Unidade', valor:equipe} : null,
    tipoAtividade ? {label:'Tipo de Atividade', valor:tipoAtividade} : null
  ].filter(Boolean);
  var infoBoxes = camposGrid.length
    ? '<div class="part-modal-grid">' + camposGrid.map(function(c){
        return '<div><div class="part-modal-label">'+escapeHtml(c.label)+'</div><div class="part-modal-value">'+escapeHtml(c.valor)+'</div></div>';
      }).join('') + '</div>'
    : '';

  var notaClassificacao = classificacao.classe === 'compartilhada'
    ? classificacao.qtd+' profissionais envolvidos — conta como Ação Compartilhada (M2).'
    : classificacao.classe === 'especifica'
      ? 'Apenas 1 profissional envolvido (da eMulti) — conta como Ação Específica (individual).'
      : classificacao.classe === 'sememulti'
        ? 'Nenhum dos '+classificacao.qtd+' profissionais envolvidos (responsável ou secundários) é da eMulti — não conta como Ação Compartilhada nem Específica da eMulti.'
        : 'Nenhum profissional identificado nesta linha para classificar a ação.';

  return '<div class="part-modal-head"><span class="part-modal-eyebrow">Detalhes da Participação</span></div>'
    + '<h3 class="part-modal-title">'+escapeHtml(participante || 'Participação em atividade coletiva')+'</h3>'
    + (data ? '<div class="part-modal-sub">Data: '+escapeHtml(data)+'</div>' : '')
    + infoBoxes
    + '<div class="part-modal-section"><div class="part-modal-section-title">Profissionais Envolvidos</div>'+envolvidosHtml+'</div>'
    + '<div class="part-modal-section part-modal-enquadramento">'
      + '<div class="part-modal-section-title">Enquadramento (AÇÃO M2)</div>'
      + acaoM2BadgeHTML(classificacao)
      + '<div class="part-modal-nota">'+escapeHtml(notaClassificacao)+'</div>'
      + (totalProfEmulti ? '<div class="part-modal-nota">Total de profissionais da eMulti nesta atividade: '+escapeHtml(totalProfEmulti)+'</div>' : '')
    + '</div>';
}

var partModalEl = null;

function partModalGarantirEl(){
  if(partModalEl) return partModalEl;
  var el = document.createElement('div');
  el.className = 'part-modal-overlay';
  el.id = 'partDetalhesOverlay';
  el.innerHTML = '<div class="part-modal-card"><button type="button" class="part-modal-close" aria-label="Fechar">&times;</button><div class="part-modal-body"></div></div>';
  document.body.appendChild(el);
  el.addEventListener('click', function(ev){ if(ev.target === el) fecharDetalhesParticipacao(); });
  el.querySelector('.part-modal-close').addEventListener('click', fecharDetalhesParticipacao);
  partModalEl = el;
  return el;
}

function fecharDetalhesParticipacao(){
  if(partModalEl) partModalEl.classList.remove('is-open');
}

export function abrirDetalhesParticipacao(headers, row, listName){
  var el = partModalGarantirEl();
  el.querySelector('.part-modal-body').innerHTML = (listName && ehListaResumoAtividadeColetiva(listName))
    ? montarDetalhesAtividadeHTML(headers, row)
    : montarDetalhesParticipacaoHTML(headers, row);
  el.classList.add('is-open');
}

function injectPartModalStyles(){
  if(document.getElementById('partModalStyles')) return;
  var css = ''
    + '.part-col-oculta{display:none}'
    + '.list-card:not(.pa-datas-expandidas) .pa-data-extra{display:none}'
    + '.pa-datas-bar{display:flex;justify-content:flex-end;margin:0 0 8px}'
    + '.pa-toggle-datas{font:inherit;font-size:12.5px;font-weight:600;color:#1C6D53;background:#EAF3EE;border:1px solid #CFE3D8;border-radius:999px;padding:5px 12px;cursor:pointer}'
    + '.pa-toggle-datas:hover{background:#DCEBE3}'
    + '.list-card .data-table td.cell-trunc{max-width:var(--cell-max,220px);overflow:hidden;text-overflow:ellipsis}'
    + '.sortable-th{cursor:pointer;user-select:none;white-space:nowrap}'
    + '.sortable-th:hover{background:#EEF3EA}'
    + '.sort-ind{display:inline-block;width:10px;margin-left:3px;opacity:.35;font-size:10px}'
    + '.sortable-th.sort-asc .sort-ind,.sortable-th.sort-desc .sort-ind{opacity:1}'
    + '.sortable-th.sort-asc .sort-ind::after{content:"▲"}'
    + '.sortable-th.sort-desc .sort-ind::after{content:"▼"}'
    + '.acao-m2-badge{display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;font-size:12.5px;font-weight:700;white-space:nowrap}'
    + '.acao-m2-badge svg{width:14px;height:14px;flex:none}'
    + '.acao-m2-compartilhada{background:#E7EEFB;color:#2F5FCB}'
    + '.acao-m2-especifica{background:#E3F3E8;color:#1F7A45}'
    + '.acao-m2-semregistro,.acao-m2-sememulti{background:#F1F1EF;color:#7A7A72}'
    + '.acao-m2-badge-com-acao{padding-right:4px}'
    + '.detalhes-part-btn-inline{display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;margin-left:2px;padding:0;border:none;border-left:1px solid currentColor;border-radius:0 999px 999px 0;background:none;color:inherit;cursor:pointer;opacity:.85}'
    + '.detalhes-part-btn-inline svg{width:15px;height:15px;flex:none}'
    + '.detalhes-part-btn-inline:hover{opacity:1;background:rgba(0,0,0,.07)}'
    + '.detalhes-part-btn{display:inline-flex;align-items:center;gap:5px;border:none;background:none;color:#1F8A57;font-weight:700;font-size:12.5px;cursor:pointer;padding:4px 2px;white-space:nowrap}'
    + '.detalhes-part-btn svg{width:15px;height:15px;flex:none}'
    + '.detalhes-part-btn:hover{text-decoration:underline}'
    + '.part-modal-overlay{position:fixed;inset:0;background:rgba(15,25,20,.55);display:flex;align-items:center;justify-content:center;padding:16px;z-index:9999;opacity:0;pointer-events:none;transition:opacity .15s}'
    + '.part-modal-overlay.is-open{opacity:1;pointer-events:auto}'
    + '.part-modal-card{position:relative;background:#fff;border-radius:16px;max-width:480px;width:100%;max-height:88vh;overflow:auto;padding:20px 20px 22px;box-shadow:0 20px 60px rgba(0,0,0,.25)}'
    + '.part-modal-close{position:absolute;top:10px;right:12px;border:none;background:none;font-size:24px;line-height:1;color:#8B978F;cursor:pointer}'
    + '.part-modal-eyebrow{display:inline-block;font-size:11px;font-weight:800;letter-spacing:.04em;text-transform:uppercase;color:#153F35;background:#EEF3EA;padding:4px 9px;border-radius:8px}'
    + '.part-modal-title{margin:10px 0 2px;font-size:18px;font-weight:800;color:#1B2E27}'
    + '.part-modal-sub{font-size:13px;color:#8B978F;margin-bottom:12px}'
    + '.part-modal-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;background:#F7F9F6;border-radius:12px;padding:12px;margin:10px 0}'
    + '.part-modal-label{font-size:11px;font-weight:700;text-transform:uppercase;color:#8B978F;margin-bottom:2px}'
    + '.part-modal-value{font-size:13.5px;font-weight:700;color:#1B2E27}'
    + '.part-modal-section{margin-top:14px}'
    + '.part-modal-section-title{font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:.03em;color:#153F35;margin-bottom:6px}'
    + '.part-modal-prof{font-size:13.5px;color:#1B2E27;padding:4px 0;border-bottom:1px dashed #E3E8E1}'
    + '.part-modal-prof:last-child{border-bottom:none}'
    + '.part-modal-prof-vazio{color:#8B978F;font-style:italic}'
    + '.part-modal-prof-linha{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:7px 0}'
    + '.part-modal-prof-nome{font-weight:600}'
    + '.part-modal-prof-tags{display:inline-flex;gap:6px;flex-wrap:wrap}'
    + '.part-modal-tag{font-size:11px;font-weight:700;padding:2px 9px;border-radius:999px;white-space:nowrap}'
    + '.part-modal-tag.tag-resp{background:#E8EEFB;color:#2F55B3}'
    + '.part-modal-tag.tag-part{background:#F1F1EC;color:#5B665F}'
    + '.part-modal-tag.tag-emulti{background:#E3F4E8;color:#23764A}'
    + '.part-modal-tag.tag-fora{background:#FBEFD9;color:#9A6310}'
    + '.part-modal-enquadramento{background:#F2F7F3;border-radius:12px;padding:12px}'
    + '.part-modal-nota{font-size:12.5px;color:#4B5850;margin-top:6px;font-style:italic}'
    + '.prof-mais-btn{display:inline-flex;align-items:center;justify-content:center;margin-left:6px;padding:1px 7px;border-radius:999px;border:1px solid #CFE0D6;background:#EEF3EA;color:#1F7A45;font-size:11px;font-weight:800;cursor:pointer;line-height:1.6;vertical-align:middle}'
    + '.prof-mais-btn:hover{background:#E3F0E7}'
    + '.prof-pop{position:fixed;z-index:10000;background:#fff;border:1px solid #E3E8E1;border-radius:10px;box-shadow:0 12px 30px rgba(0,0,0,.18);padding:10px 12px;min-width:220px;max-width:300px;display:none}'
    + '.prof-pop.is-open{display:block}'
    + '.prof-pop-title{font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:.03em;color:#8B978F;margin-bottom:6px}'
    + '.prof-pop-item{font-size:13px;color:#1B2E27;padding:3px 0;border-bottom:1px dashed #E3E8E1}'
    + '.prof-pop-item:last-child{border-bottom:none}'
    + '.prof-pop-item-row{display:flex;justify-content:space-between;gap:10px}'
    + '.prof-pop-item-row span:last-child{color:#5B6B62;white-space:nowrap;font-weight:600}'
    + '.prof-pop-tipo{margin-top:2px;font-size:11px;color:#5B6B62;font-style:italic}'
    + '.legend-info-btn{display:inline-flex;align-items:center;justify-content:center;margin-left:5px;width:15px;height:15px;border-radius:999px;border:1px solid #CFE0D6;background:#EEF3EA;color:#1F7A45;font-size:10px;font-weight:800;font-style:normal;cursor:pointer;line-height:1;vertical-align:middle;flex:none;padding:0}'
    + '.legend-info-btn:hover{background:#E3F0E7}'
    + '.legend-info-pop{max-width:280px;font-size:12.5px;line-height:1.4;color:#3C4A42}';
  var el = document.createElement('style');
  el.id = 'partModalStyles';
  el.textContent = css;
  document.head.appendChild(el);
}

// Código que rodava no carregamento (ordem original preservada pelo main.js)
export function init_listas_atividade_coletiva(){
injectPartModalStyles();
}

// ===== módulo: js/listas/pessoas-atendidas.js =====
// ======================================================================
// listas/pessoas-atendidas.js
// Listas — pessoas atendidas
// (módulo gerado a partir do app.js original — ver MODULOS.md)
// ======================================================================


// ---------- Listas ----------
// "Pessoas atendidas" com filtro de mês PRÓPRIO (independente do filtro
// de Mês do topo): deduplica direto de Atendimentos + Participantes
// Ativ. Coletiva (já filtradas por equipe no fetch), sem depender de
// nenhum link/aba externa. monthValues vazio = todos os meses
// disponíveis (sem filtro); com meses marcados, só entram atendimentos/
// participações daqueles meses.
// Rótulo do tipo de evento, usado tanto pra decidir o "responsável" do
// último evento quanto pro texto exibido no popover "Também atendido por"
// (ver abrirProfPopover).
var TIPO_EVENTO_ATENDIMENTO = 'Atendimento';

var TIPO_EVENTO_PARTICIPACAO = 'Participação em Atividade Coletiva';

// Profissional da eMulti: pelo cadastro da aba PROFISSIONAIS; se ele ainda não carregou, cai no critério comparativo.
function ehEmultiAgenda(nome){
  return profissionaisRoster.length ? nomeEhDaEmulti(nome) : ehProfissionalComparativoEmulti(nome);
}

// fonte: cache de exibição (padrão latestSheets, filtrado pela equipe do topo — usado pela aba
// Agendamentos); as listas relacionadas passam fonteListas(). emultiKey: só eventos dessa eMulti
// (pill da lista; '' = todas).
export function pessoasAtendidasParaMeses(monthValues, fonte, emultiKey){
  fonte = fonte || estadoApp.latestSheets || {};
  function daEmulti(raw){ return !emultiKey || emultiKeyFromRaw(raw) === emultiKey; }
  // nome em maiúsculas -> {nome, at, part, datas:[Date,...],
  // profissionais:{nome:true} (todo mundo que já atendeu, histórico
  // completo — usado só em profissionalCol/busca/PDF),
  // infoPorProf:{nome:{data:Date,tipo:string}} (última ocorrência DE
  // CADA profissional, com o tipo do evento — alimenta o popover),
  // ultimaData:Date|null (data do evento mais recente da pessoa, De
  // QUALQUER tipo), ultimoTipo:string|null, ultimoProfissionalPrincipal:
  // string|null (o ÚNICO nome que aparece na coluna "Profissional")}
  var pessoasSet = {};
  function dentroDoFiltro(d){
    if(!monthValues || !monthValues.length) return true;
    return !!d && monthValues.indexOf(monthOptionValue(d)) >= 0;
  }
  // Critério de desempate/priorização de nome: profissional da eMulti
  // primeiro, depois ordem alfabética — mesmo padrão já usado em
  // listaProf/ultimoArr antes desta função existir.
  function prioridadeMenor(a, b){
    var eA = nomeEhDaEmulti(a) ? 0 : 1, eB = nomeEhDaEmulti(b) ? 0 : 1;
    if(eA !== eB) return eA - eB;
    return a.localeCompare(b, 'pt-BR');
  }
  // Decide QUEM é o profissional responsável pelo evento mais recente da
  // pessoa (Atendimento ou Participação em Atividade Coletiva) — é esse
  // único nome (nunca uma lista) que a coluna "Profissional" mostra sem
  // badge. "principal" já vem escolhido por quem chamou (o profissional
  // do atendimento, ou o Responsável da atividade coletiva — ver
  // chamadas abaixo); em caso de empate exato de data entre dois
  // eventos diferentes, desempata pela mesma prioridade usada no resto
  // da tela, em vez de juntar os dois nomes.
  function atualizarUltimoGeral(p, d, tipo, principal){
    if(!d || !principal) return;
    if(!p.ultimaData || d.getTime() > p.ultimaData.getTime()){
      p.ultimaData = d;
      p.ultimoTipo = tipo;
      p.ultimoProfissionalPrincipal = principal;
    } else if(d.getTime() === p.ultimaData.getTime()
        && prioridadeMenor(principal, p.ultimoProfissionalPrincipal) < 0){
      p.ultimoTipo = tipo;
      p.ultimoProfissionalPrincipal = principal;
    }
  }
  // Guarda, POR PROFISSIONAL, a data e o tipo (Atendimento/Participação)
  // da ocorrência mais recente dele com esta pessoa — alimenta só o
  // popover "Também atendido por" (histórico completo, além do
  // responsável do último evento).
  function registrarProf(p, prof, d, tipo){
    p.profissionais[prof] = true;
    if(d && (!p.infoPorProf[prof] || d.getTime() > p.infoPorProf[prof].data.getTime())){
      p.infoPorProf[prof] = {data:d, tipo:tipo};
    }
  }
  function novaPessoa(nome){
    return {nome:nome, at:0, part:0, datas:[], profissionais:{}, infoPorProf:{}, ultimaData:null, ultimoTipo:null, ultimoProfissionalPrincipal:null, atEmulti:0, ultAgData:null, ultAgProf:'', ultAgUnid:'', mesesAg:{}, mesSiaps:'', mesSiapsData:null, pendencias:'', pendenciasData:null, ultAtualiz:'', ultAtualizEvt:null, ultAtualizTs:0, idadeVal:'', idadeNasc:null, idadeData:null, ultEquipe:'', ultEquipeData:null, entData:null, entTipos:{}, entProf:'', entEquipe:''};
  }
  // Equipe/Unidade da pessoa = a do evento mais recente (Atendimento ou Participação em Atividade
  // Coletiva) que tenha equipe preenchida; em empate de data, vale a que apareceu primeiro.
  function registrarEquipe(p, d, equipe){
    if(!equipe) return;
    if(!p.ultEquipe || (d && (!p.ultEquipeData || d.getTime() > p.ultEquipeData.getTime()))){
      p.ultEquipe = equipe;
      if(d) p.ultEquipeData = d;
    }
  }
  // Entrada (lista Novas pessoas): o PRIMEIRO evento da pessoa (Atendimento ou Participação em Atividade
  // Coletiva). No mesmo dia com os dois tipos, guarda os dois.
  function registrarEntrada(p, d, tipo, prof, equipe){
    if(!d) return;
    var t = d.getTime();
    if(!p.entData || t < p.entData.getTime()){
      p.entData = d; p.entTipos = {}; p.entProf = ''; p.entEquipe = '';
    } else if(t !== p.entData.getTime()) return;
    p.entTipos[tipo] = true;
    if(prof && (!p.entProf || prioridadeMenor(prof, p.entProf) < 0)) p.entProf = prof;
    if(equipe && !p.entEquipe) p.entEquipe = equipe;
  }
  // "MÊS SIAPS": última coluna das abas Atendimentos e Participantes Ativ. Coletiva. A pessoa mostra o
  // valor do evento mais recente que tenha o campo preenchido (mesma regra da Equipe); em empate de
  // data vale o primeiro que apareceu.
  function colMesSiaps(headers){
    for(var i=0;i<headers.length;i++){
      var h = normalizeText(headers[i]).replace(/[_\s]+/g,' ').trim();
      if(h === 'MES SIAPS') return i;
    }
    return -1;
  }
  function registrarMesSiaps(p, d, valor){
    valor = String(valor===undefined||valor===null ? '' : valor).trim();
    if(!valor) return;
    if(!p.mesSiaps || (d && (!p.mesSiapsData || d.getTime() > p.mesSiapsData.getTime()))){
      p.mesSiaps = valor;
      if(d) p.mesSiapsData = d;
    }
  }
  // "Pendências": também é última coluna das duas abas; mesma regra do MÊS SIAPS (valor do evento mais recente preenchido).
  // "Última atualização": data do óbito (quando Pendências = Óbito) ou da última atualização do cadastro.
  // Vale a do evento mais recente em que a coluna veio preenchida.
  function registrarUltAtualiz(p, d, valor){
    valor = String(valor===undefined||valor===null ? '' : valor).trim();
    if(!valor) return;
    var u = parseBRDate(valor);
    var ts = u ? u.getTime() : 0;
    if(!p.ultAtualiz || (d && (!p.ultAtualizEvt || d.getTime() > p.ultAtualizEvt.getTime())) || (!d && ts > p.ultAtualizTs)){
      p.ultAtualiz = u ? (('0'+u.getDate()).slice(-2)+'/'+('0'+(u.getMonth()+1)).slice(-2)+'/'+u.getFullYear()) : valor;
      p.ultAtualizTs = ts;
      if(d) p.ultAtualizEvt = d;
    }
  }
  function registrarPendencias(p, d, valor){
    valor = String(valor===undefined||valor===null ? '' : valor).trim();
    if(!valor) return;
    if(!p.pendencias || (d && (!p.pendenciasData || d.getTime() > p.pendenciasData.getTime()))){
      p.pendencias = valor;
      if(d) p.pendenciasData = d;
    }
  }
  // IDADE: a aba pode trazer a idade pronta ("Idade") ou a data de nascimento ("Data de nascimento",
  // "Dt. nascimento"...). Com data de nascimento, a idade é calculada até hoje. Vale o valor do evento
  // mais recente que tenha o campo preenchido.
  function colIdade(headers){
    var nasc = -1;
    for(var i=0;i<headers.length;i++){
      var h = normalizeText(headers[i]).replace(/[_\.\s]+/g,' ').trim();
      if(h === 'IDADE' || h === 'IDADE ANOS') return {idx:i, nasc:false};
      if(nasc < 0 && /^(DATA |DT )?(DE )?NASC(IMENTO)?$/.test(h)) nasc = i;
    }
    return nasc >= 0 ? {idx:nasc, nasc:true} : null;
  }
  function registrarIdade(p, d, valor, ehNasc){
    valor = String(valor===undefined||valor===null ? '' : valor).trim();
    if(!valor) return;
    var nasc = null;
    if(ehNasc){
      nasc = parseBRDate(valor);
      if(!nasc) return;
    }
    if(!p.idadeVal && !p.idadeNasc || (d && (!p.idadeData || d.getTime() > p.idadeData.getTime()))){
      p.idadeVal = ehNasc ? '' : valor;
      p.idadeNasc = nasc;
      if(d) p.idadeData = d;
    }
  }
  function idadeTexto(p){
    if(p.idadeNasc){
      var hoje = new Date(), n = p.idadeNasc;
      var anos = hoje.getFullYear() - n.getFullYear();
      if(hoje.getMonth() < n.getMonth() || (hoje.getMonth() === n.getMonth() && hoje.getDate() < n.getDate())) anos--;
      return anos >= 0 ? String(anos) : '—';
    }
    return p.idadeVal || '—';
  }
  var atCached = abaDaFonte(fonte, "Atendimentos");
  if(atCached){
    var iData = colIndex(atCached.headers, "data_hora");
    var iNome = colIndex(atCached.headers, "nome");
    var iProfAt = profissionalColIndex(atCached.headers);
    var iUnidAt = equipeColIndex(atCached.headers);
    var iMesAt = colMesSiaps(atCached.headers);
    var iPendAt = colPendencias(atCached.headers);
    var iUAAt = colUltimaAtualizacao(atCached.headers);
    var cIdAt = colIdade(atCached.headers);
    if(iData >= 0 && iNome >= 0){
      atCached.rows.forEach(function(r){
        var nome = String(r[iNome]||"").trim();
        var d = parseBRDate(r[iData]);
        if(!nome || !dentroDoFiltro(d)) return;
        if(emultiKey && iUnidAt >= 0 && !daEmulti(r[iUnidAt])) return;
        var chave = nome.toUpperCase();
        if(!pessoasSet[chave]) pessoasSet[chave] = novaPessoa(nome);
        var p = pessoasSet[chave];
        p.at++;
        if(d) p.datas.push(d);
        registrarEquipe(p, d, iUnidAt >= 0 ? String(r[iUnidAt]||'').trim() : '');
        if(iMesAt >= 0) registrarMesSiaps(p, d, r[iMesAt]);
        if(iPendAt >= 0) registrarPendencias(p, d, r[iPendAt]);
        if(iUAAt >= 0) registrarUltAtualiz(p, d, r[iUAAt]);
        if(cIdAt) registrarIdade(p, d, r[cIdAt.idx], cIdAt.nasc);
        var prof = iProfAt >= 0 ? String(r[iProfAt]||"").trim() : '';
        registrarEntrada(p, d, TIPO_EVENTO_ATENDIMENTO, prof, iUnidAt >= 0 ? String(r[iUnidAt]||'').trim() : '');
        if(prof){
          registrarProf(p, prof, d, TIPO_EVENTO_ATENDIMENTO);
          atualizarUltimoGeral(p, d, TIPO_EVENTO_ATENDIMENTO, prof);
          // Aba Agendamentos: só conta ATENDIMENTO individual feito por profissional da eMulti
          // (participação em atividade coletiva não entra).
          if(ehEmultiAgenda(prof)){
            p.atEmulti++;
            if(d) p.mesesAg[d.getFullYear()+'-'+('0'+(d.getMonth()+1)).slice(-2)] = true;
            if(d && (!p.ultAgData || d.getTime() > p.ultAgData.getTime()
                || (d.getTime() === p.ultAgData.getTime() && prioridadeMenor(prof, p.ultAgProf) < 0))){
              p.ultAgData = d; p.ultAgProf = prof;
              // Unidade (equipe) onde foi esse último atendimento — profissional que atende em 2 unidades.
              var rawUn = iUnidAt >= 0 ? String(r[iUnidAt]||'').trim() : '';
              p.ultAgUnid = rawUn ? unidadeAgendaFromRaw(rawUn) : '';
            }
          }
        }
      });
    }
  }
  var partCached = abaDaFonte(fonte, "Participantes Ativ. Coletiva");
  if(partCached){
    var iPData = colIndex(partCached.headers, "data");
    var iPNome = colIndex(partCached.headers, "participante");
    var iPEquipe = colIndex(partCached.headers, "equipe_unidade");
    if(iPEquipe < 0) iPEquipe = equipeColIndex(partCached.headers);
    var iMesPart = colMesSiaps(partCached.headers);
    var iPendPart = colPendencias(partCached.headers);
    var iUAPart = colUltimaAtualizacao(partCached.headers);
    var cIdPart = colIdade(partCached.headers);
    // colsProfissionaisParticipantes traz o Responsável primeiro (quando
    // preenchido), seguido de profissional 1..5 — profsDoEvento[0] abaixo
    // é sempre o primeiro NOME NÃO VAZIO nessa ordem, então já é o
    // Responsável da atividade sempre que a coluna dele estiver
    // preenchida (mesma prioridade usada em nomesEnvolvidosParticipacao).
    var iProfPartCols = colsProfissionaisParticipantes(partCached.headers);
    if(iPData >= 0 && iPNome >= 0){
      partCached.rows.forEach(function(r){
        var nome = String(r[iPNome]||"").trim();
        var d = parseBRDate(r[iPData]);
        if(!nome || nome.indexOf("(sem lista nominal") === 0 || !dentroDoFiltro(d)) return;
        if(emultiKey && iPEquipe >= 0 && !daEmulti(r[iPEquipe])) return;
        var chave = nome.toUpperCase();
        if(!pessoasSet[chave]) pessoasSet[chave] = novaPessoa(nome);
        var p = pessoasSet[chave];
        p.part++;
        if(d) p.datas.push(d);
        registrarEquipe(p, d, iPEquipe >= 0 ? String(r[iPEquipe]||'').trim() : '');
        if(iMesPart >= 0) registrarMesSiaps(p, d, r[iMesPart]);
        if(iPendPart >= 0) registrarPendencias(p, d, r[iPendPart]);
        if(iUAPart >= 0) registrarUltAtualiz(p, d, r[iUAPart]);
        if(cIdPart) registrarIdade(p, d, r[cIdPart.idx], cIdPart.nasc);
        var profsDoEvento = [];
        iProfPartCols.forEach(function(idx){
          var prof = limparNomeResponsavel(r[idx]);
          if(prof){ registrarProf(p, prof, d, TIPO_EVENTO_PARTICIPACAO); profsDoEvento.push(prof); }
        });
        if(profsDoEvento.length) atualizarUltimoGeral(p, d, TIPO_EVENTO_PARTICIPACAO, profsDoEvento[0]);
        registrarEntrada(p, d, TIPO_EVENTO_PARTICIPACAO, profsDoEvento[0] || '', iPEquipe >= 0 ? String(r[iPEquipe]||'').trim() : '');
      });
    }
  }
  var pessoasLista = Object.keys(pessoasSet).map(function(k){ return pessoasSet[k]; })
    .sort(function(a,b){ return a.nome.localeCompare(b.nome,'pt-BR'); });
  // Ordena as datas de cada pessoa em ordem cronológica e descobre o
  // maior número de datas entre todas as pessoas, pra saber quantas
  // colunas "Data N" a tabela precisa ter (colunas sobrando ficam "—"),
  // limitado a no máximo 10 colunas (MAX_DATAS_PESSOA_ATENDIDA) — quem
  // tiver mais de 10 eventos no período só mostra os 10 primeiros.
  var MAX_DATAS_PESSOA_ATENDIDA = 10;
  var maxDatas = 0;
  pessoasLista.forEach(function(p){
    p.datas.sort(function(a,b){ return a-b; });
    if(p.datas.length > maxDatas) maxDatas = p.datas.length;
  });
  maxDatas = Math.min(maxDatas, MAX_DATAS_PESSOA_ATENDIDA);
  var dataHeaders = [];
  for(var i=1;i<=maxDatas;i++){ dataHeaders.push("Data "+i); }
  return {
    headers: ["Nome","Idade","Atendimentos","Participantes Ativ. Coletiva","Total","Equipe","Profissional","MÊS SIAPS","Pendências","Última atualização"].concat(dataHeaders),
    rows: pessoasLista.map(function(p){
      // profissionalCol: lista completa (todo mundo que já atendeu essa
      // pessoa, histórico inteiro) — continua igual a antes, usada só
      // por busca/filtro/PDF (ver data-cell-text em
      // renderListCard/cellFullText), NÃO é o que aparece na tela.
      // Profissional(is) da eMulti aparece(m) primeiro, resto em ordem
      // alfabética.
      var listaProf = Object.keys(p.profissionais).sort(prioridadeMenor);
      var profissionalCol = listaProf.length ? listaProf.join(', ') : '—';
      var row = [p.nome, idadeTexto(p), p.at, p.part, p.at+p.part, p.ultEquipe || '—', profissionalCol, p.mesSiaps || '—', p.pendencias || '—', p.ultAtualiz || '—'];
      for(var i=0;i<maxDatas;i++){
        row.push(p.datas[i] ? fmtBRDate(p.datas[i]) : "—");
      }
      // Todas as datas (o filtro "Data" procura também nas que passam das 10 colunas).
      row.todasDatas = p.datas.map(fmtBRDate);
      // Célula "Profissional" exibida na tela: SEMPRE um único nome — o
      // profissional responsável pelo evento mais recente da pessoa
      // (Atendimento ou Participação em Atividade Coletiva; ver
      // atualizarUltimoGeral) — mais um badge "+N" (só quando há outros
      // profissionais no histórico) cujo popover mostra cada um deles
      // com nome, data e o tipo (Atendimento / Participação em
      // Atividade Coletiva) da última vez em que atendeu essa pessoa
      // (ver profissionalBadgeHtml/abrirProfPopover).
      var nomePrincipal = p.ultimoProfissionalPrincipal || listaProf[0] || '—';
      var extras = listaProf
        .filter(function(nome){ return nome !== nomePrincipal; })
        .map(function(nome){
          var info = p.infoPorProf[nome];
          return {nome:nome, data: info ? info.data : null, tipo: info ? info.tipo : null};
        })
        .sort(function(a,b){
          var ta = a.data ? a.data.getTime() : 0, tb = b.data ? b.data.getTime() : 0;
          return tb - ta;
        });
      // Marcas pro filtro de Pendências (UA_APOS_VALUE / UA_ANTES_VALUE): a pessoa tem algum evento depois /
      // antes do DIA da Última atualização. Usa p.datas inteiro (sem o corte de 10 colunas "Data N").
      var uaDia = p.ultAtualiz ? parseBRDate(p.ultAtualiz) : null;
      row.atendAntesUA = false; row.atendDepoisUA = false;
      if(uaDia){
        var uaT = new Date(uaDia.getFullYear(), uaDia.getMonth(), uaDia.getDate()).getTime();
        p.datas.forEach(function(dd){
          var dT = new Date(dd.getFullYear(), dd.getMonth(), dd.getDate()).getTime();
          if(dT < uaT) row.atendAntesUA = true;
          else if(dT > uaT) row.atendDepoisUA = true;
        });
      }
      row.profissionalHtml = profissionalBadgeHtml(nomePrincipal, extras);
      // Nome (texto puro) do profissional do evento mais recente — usado pela
      // aba Agendamentos pra distribuir as datas por profissional da última consulta.
      row.ultimoProfissional = (nomePrincipal && nomePrincipal !== '—') ? nomePrincipal : '';
      // Data do evento mais recente (p.datas já está em ordem cronológica
      // aqui, sem o corte de 10 colunas) — usada na aba Agendamentos.
      var ultData = p.datas.length ? p.datas[p.datas.length-1] : null;
      row.ultimoAtendimentoISO = ultData
        ? ultData.getFullYear()+'-'+('0'+(ultData.getMonth()+1)).slice(-2)+'-'+('0'+ultData.getDate()).slice(-2)
        : '';
      // Aba Agendamentos: elegível = teve atendimento individual com profissional da eMulti.
      // Quem só participou de atividade coletiva (ou só foi atendido por outros profissionais) fica de fora.
      row.agendavel = p.atEmulti > 0;
      row.ultimoProfissionalAgenda = p.ultAgProf || '';
      row.ultimaUnidadeAgenda = p.ultAgUnid || '';
      row.mesesAtendimentoAgenda = Object.keys(p.mesesAg).sort();
      row.entrada = p.entData ? {data:p.entData, tipos:p.entTipos, prof:p.entProf, equipe:p.entEquipe} : null;
      row.ultimoAtendimentoAgendaISO = p.ultAgData
        ? p.ultAgData.getFullYear()+'-'+('0'+(p.ultAgData.getMonth()+1)).slice(-2)+'-'+('0'+p.ultAgData.getDate()).slice(-2)
        : '';
      return row;
    })
  };
}

// ---------- Novas pessoas ----------
// Quem entrou na eMulti: a data de entrada é o PRIMEIRO contato da pessoa (primeiro atendimento individual
// ou primeira participação em atividade coletiva) em todo o histórico das planilhas. Com uma pill de
// eMulti marcada, vale o primeiro contato com AQUELA eMulti. O filtro Mês da lista escolhe o mês de
// entrada; "Entrada por" diz se foi por atendimento, por atividade coletiva ou pelos dois no mesmo dia.
// Atendimentos / Participantes / Total contam o histórico inteiro da pessoa (na eMulti da pill).
// Obs.: no mês mais antigo com dados, todo mundo aparece como "novo" (não há histórico antes dele).
export var ENTRADA_ATENDIMENTO = 'Atendimento';
export var ENTRADA_COLETIVA = 'Ativ. Coletiva';
export var ENTRADA_AMBOS = 'Atendimento e Ativ. Coletiva';
export function novasPessoasParaLista(fonte, emultiKey){
  var base = pessoasAtendidasParaMeses([], fonte, emultiKey);
  var rows = base.rows.filter(function(r){ return r.entrada && r.entrada.data; })
    .sort(function(a, b){ return b.entrada.data - a.entrada.data || String(a[0]).localeCompare(String(b[0]), 'pt-BR'); })
    .map(function(r){
      var e = r.entrada;
      var at = !!e.tipos[TIPO_EVENTO_ATENDIMENTO], col = !!e.tipos[TIPO_EVENTO_PARTICIPACAO];
      var por = (at && col) ? ENTRADA_AMBOS : (at ? ENTRADA_ATENDIMENTO : ENTRADA_COLETIVA);
      // Nome, Idade, Data de entrada, Entrada por, Equipe (unidade ESF do 1º contato), Profissional do 1º contato,
      // Atendimentos, Participantes Ativ. Coletiva, Total, Pendências.
      return [r[0], r[1], fmtBRDate(e.data), por, e.equipe ? unidadeEsfFromRaw(e.equipe) : '—', e.prof || '—', r[2], r[3], r[4], r[8]];
    });
  return {
    headers: ["Nome","Idade","Data de entrada","Entrada por","Equipe","Profissional","Atendimentos","Participantes Ativ. Coletiva","Total","Pendências"],
    rows: rows
  };
}

// ---------- Em comum com o SIAPS ----------
// A coluna "MÊS SIAPS" diz em QUAIS JANELAS OFICIAIS do SIAPS a pessoa aparece: "AGO" = janela de agosto
// (mai–ago); "AGO e SET" = aparece na janela de agosto E na de setembro (jun–set). Então, pra comparar com a
// janela do ÚLTIMO mês do período (o mês escolhido no filtro de Mês, com a população da janela de 4 meses dele; sem mês escolhido, o último mês já
// transcorrido do(s) quadrimestre(s)), basta ver se esse mês está citado na célula da pessoa.
// Retorna {rotulo, pessoas, pessoasTotal, atendimentos, atendimentosTotal, temColuna} — "atendimentos" = Atendimentos
// + Participações em atividade coletiva dessas pessoas (o mesmo que compõe o numerador do M1) — ou null sem período.
var ABREV_MES_SIAPS = ['JAN','FEV','MAR','ABR','MAI','JUN','JUL','AGO','SET','OUT','NOV','DEZ'];
function mesesCitadosNoMesSiaps(txt){
  var norm = normalizeText(String(txt||''));
  var re = /\b(JAN|FEV|MAR|ABR|MAI|JUN|JUL|AGO|SET|OUT|NOV|DEZ)[A-Z]*\b(?:\s*[\/\-]?\s*(\d{4}|\d{2})\b)?/g;
  var out = [], m;
  while((m = re.exec(norm))){
    var ano = m[2] ? (m[2].length === 2 ? 2000 + (+m[2]) : +m[2]) : null;
    out.push({mes: ABREV_MES_SIAPS.indexOf(m[1]), ano: ano});
  }
  return out;
}
// Na planilha, mês SEM ano é do ano corrente (ex.: "SET" = set/2026) e mês de anos anteriores vem com o ano
// ("SET 25" = set/2025; "OUT 25/NOV 25/DEZ 25"). Por isso "SET" e "SET 25" são janelas diferentes.
function siapsCelulaCitaJanela(txt, mes, ano){
  return mesesCitadosNoMesSiaps(txt).some(function(c){
    var anoCelula = c.ano === null ? new Date().getFullYear() : c.ano;
    return c.mes === mes && anoCelula === ano;
  });
}
function siapsCelulaCitaMes(txt, ref){ return siapsCelulaCitaJanela(txt, ref.getMonth(), ref.getFullYear()); }
// Mês de referência do cartão "Em comum com o SIAPS" (mesma escolha de comumComSiaps).
function refMesSiaps(){
  var meses = (estadoApp.refMonthDates && estadoApp.refMonthDates.length)
    ? estadoApp.refMonthDates.slice() : mesesElapsedDosQuadsSelecionadosUniao();
  if(!meses.length) return null;
  meses.sort(function(a,b){ return a-b; });
  return meses[meses.length-1];
}
// Opção calculada do filtro de valores da coluna MÊS SIAPS (lista Pessoas atendidas): marca quem tem o mês de
// referência citado na célula — exatamente a regra do cartão "Em comum com o SIAPS" —, pra lista e cartão
// poderem ser comparados sem depender de marcar valor por valor.
var SIAPS_JANELA_PREFIX = 'Janela SIAPS ';
// "Janela SIAPS AGO/2026" -> {mes:7, ano:2026}; qualquer outro valor -> null.
function siapsJanelaDeValor(v){
  var m = /^Janela SIAPS ([A-Z]{3})\/(\d{4})$/.exec(String(v));
  if(!m) return null;
  var mes = ABREV_MES_SIAPS.indexOf(m[1]);
  return mes < 0 ? null : {mes:mes, ano:+m[2]};
}
function siapsJanelaValor(mes, ano){ return SIAPS_JANELA_PREFIX + ABREV_MES_SIAPS[mes] + '/' + ano; }
export function comumComSiaps(){
  var meses = (estadoApp.refMonthDates && estadoApp.refMonthDates.length)
    ? estadoApp.refMonthDates.slice() : mesesElapsedDosQuadsSelecionadosUniao();
  if(!meses.length) return null;
  meses.sort(function(a,b){ return a-b; });
  var ref = meses[meses.length-1];
  // População = a MESMA do card: no modo "média" (padrão) o card mostra a janela móvel de JANELA_MESES meses
  // terminando no mês de referência (ex.: SET = jun+jul+ago+set); no modo "soma", só os meses selecionados.
  if(tipoCalculo !== 'soma'){
    meses = [];
    for(var k = JANELA_MESES-1; k >= 0; k--) meses.push(new Date(ref.getFullYear(), ref.getMonth()-k, 1));
  }
  var tab = pessoasAtendidasParaMeses(meses.map(monthOptionValue));
  var iSiaps = tab.headers.indexOf('MÊS SIAPS');
  if(iSiaps < 0) return null;
  var r = {rotulo: ABREV_MES_SIAPS[ref.getMonth()]+'/'+ref.getFullYear(), pessoas:0, pessoasTotal:tab.rows.length, atendimentos:0, atendimentosTotal:0, temColuna:false};
  tab.rows.forEach(function(row){
    var total = +row[4] || 0;
    r.atendimentosTotal += total;
    var txt = row[iSiaps];
    if(!txt || txt === '—') return;
    r.temColuna = true;
    var achou = siapsCelulaCitaMes(txt, ref);
    if(achou){ r.pessoas++; r.atendimentos += total; }
  });
  return r;
}

// Meses disponíveis pro filtro de "Pessoas atendidas": união dos meses
// com dado em Atendimentos e em Participantes Ativ. Coletiva (mais
// recente primeiro).
export function monthOptionsParaPessoasAtendidas(){
  var seen = {}, months = [];
  function coletar(name, dateHeader){
    var cached = fonteListas()[name];
    if(!cached) return;
    var idx = colIndex(cached.headers, dateHeader);
    if(idx < 0) return;
    cached.rows.forEach(function(r){
      var d = parseBRDate(r[idx]);
      if(!d) return;
      var v = monthOptionValue(d);
      if(!seen[v]){ seen[v] = true; months.push(new Date(d.getFullYear(), d.getMonth(), 1)); }
    });
  }
  coletar(nomeListaRelacionada("Atendimentos"), "data_hora");
  coletar(nomeListaRelacionada("Participantes Ativ. Coletiva"), "data");
  months.sort(function(a,b){ return b-a; });
  return months.map(function(d){ return {value: monthOptionValue(d), label: monthOptionLabel(d)}; });
}

// Traduz o valor bruto da coluna "equipe_unidade" (ex.: "EMULTI CENTRO
// DA CIDADE - Centro") pro rótulo curto da equipe (ex.: "Centro"),
// usando o mesmo matchKeyword de EQUIPES/filtrarLinhasPorEquipe. Usado
// pra exibir a equipe na lista de Busca-Ativa quando "Todas" as equipes
// estão selecionadas ao mesmo tempo.
// Unidade para a aba Agendamentos/Agenda. A equipe da eMulti vem como "EMULTI CENTRO - ARARINHA" ou
// "EMULTI CENTRO - VILA NAIARA": contém "CENTRO", mas o atendimento foi na unidade citada depois.
// Por isso a unidade específica tem prioridade; sem ela, vale a equipe (Centro/Croatá).
var UNIDADES_ESPECIFICAS_AGENDA = [['ARARINHA','Ararinha'],['VILA NAIARA','Vila Naiara'],['EMPRESTIMO','Empréstimos']];
export function unidadeAgendaFromRaw(raw){
  var valor = normalizeText(raw);
  for(var i=0;i<UNIDADES_ESPECIFICAS_AGENDA.length;i++){
    if(valor.indexOf(UNIDADES_ESPECIFICAS_AGENDA[i][0]) !== -1) return UNIDADES_ESPECIFICAS_AGENDA[i][1];
  }
  return equipeLabelFromRaw(raw);
}
// Unidade/equipe ESF onde o atendimento aconteceu, tirada do valor bruto
// de "equipe_unidade" (ex.: "EMULTI PEDREIRA - ACAMPAMENTO" -> "Acampamento").
// O trecho antes do " - " é a eMulti; o que vem depois é a unidade ESF.
// Sem esse trecho (valor só com a eMulti), cai no rótulo da equipe.
var PALAVRAS_MINUSCULAS_UNIDADE = {DA:1, DE:1, DO:1, DAS:1, DOS:1, E:1};
export function unidadeEsfFromRaw(raw){
  var s = String(raw||"").trim();
  var m = s.match(/\s[-\u2013\u2014]\s*([^-\u2013\u2014]+)$/);
  var u = m ? m[1].trim() : '';
  if(!u) return equipeLabelFromRaw(raw);
  return u.toLowerCase().split(/\s+/).map(function(w, i){
    if(i > 0 && PALAVRAS_MINUSCULAS_UNIDADE[w.toUpperCase()]) return w;
    return w.charAt(0).toUpperCase() + w.slice(1);
  }).join(' ');
}
// Chave da eMulti (centro/croata/pedreira) a partir do valor bruto de "equipe_unidade"
// (ex.: "EMULTI PEDREIRA - ACAMPAMENTO" -> "pedreira"). Olha primeiro o trecho antes do " - "
// (a eMulti), pra uma unidade ESF com nome parecido (ex.: "... - CENTRO") não trocar a eMulti.
export function emultiKeyFromRaw(raw){
  var s = String(raw||"");
  var antes = s.split(/\s[-\u2013\u2014]\s*/)[0];
  var partes = [normalizeText(antes), normalizeText(s)];
  for(var j=0;j<partes.length;j++){
    for(var i=0;i<EQUIPES.length;i++){
      var kw = normalizeText(EQUIPES[i].matchKeyword || EQUIPES[i].suffix);
      if(partes[j].indexOf(kw) !== -1) return EQUIPES[i].key;
    }
  }
  return '';
}
export function equipeLabelFromRaw(raw){
  var valor = normalizeText(raw);
  for(var i=0;i<EQUIPES.length;i++){
    var kw = normalizeText(EQUIPES[i].matchKeyword || EQUIPES[i].suffix);
    if(valor.indexOf(kw) !== -1) return EQUIPES[i].suffix;
  }
  return String(raw||"").trim() || "—";
}

// Acha a coluna de profissional de uma aba bruta, tentando o nome exato
// "profissional" primeiro e, se não achar, qualquer cabeçalho que
// contenha "PROFISSIONAL" (mesma estratégia de equipeColIndex).
export function profissionalColIndex(headerRow){
  var idx = colIndex(headerRow, "profissional");
  if(idx >= 0) return idx;
  for(var i=0;i<headerRow.length;i++){
    if(normalizeText(headerRow[i]).indexOf("PROFISSIONAL") !== -1) return i;
  }
  return -1;
}

// ===== módulo: js/listas/render-listas.js =====
// ======================================================================
// listas/render-listas.js
// Listas — modelo, cartões e seção de listas
// (módulo gerado a partir do app.js original — ver MODULOS.md)
// ======================================================================


// Monta o modelo de dados de uma lista: pra cada linha guarda o HTML de
// cada <td> (c) e o texto "completo" de cada célula (t) usado por
// busca/filtro por coluna/ordenação/PDF (o mesmo que cellFullText lia do
// DOM). Índices de c/t = índices das colunas (colunas extras de
// "Participantes Ativ. Coletiva" — AÇÃO M2 e Ações — vêm depois).
// "Pessoas atendidas": mostra só Data 1 a Data 3; Data 4 em diante ficam
// recolhidas e se expandem ao clicar no botão acima da tabela.
var PA_DATAS_VISIVEIS = 3;

function idxsDatasExtraPessoasAtendidas(headers){
  var idxs = [];
  headers.forEach(function(h, i){
    var m = /^Data (\d+)$/.exec(String(h));
    if(m && parseInt(m[1], 10) > PA_DATAS_VISIVEIS) idxs.push(i);
  });
  return idxs;
}

// Valores "virtuais" do filtro de valores da coluna Pendências (lista Pessoas atendidas). Não existem na
// coluna: são calculados por pessoa comparando as datas dos atendimentos/participações dela com a
// "Última atualização" (data do óbito, da mudança de território, etc.) e só consideram quem tem TEXTO em
// Pendências (vazio / "-" ficam de fora). Valem pelo DIA: "após" = data
// posterior à Última atualização; "antes" = data anterior. Só entram eventos do período da lista.
var UA_APOS_VALUE = 'Com atendimento após a última atualização';
var UA_ANTES_VALUE = 'Com atendimento antes da última atualização';

function construirModeloLista(name, cached, anterior, stateKey){
  var idxsDataExtra = (name === nomeListaRelacionada("Pessoas atendidas")) ? idxsDatasExtraPessoasAtendidas(cached.headers) : [];
  var idxsProfNumerados = colsProfissionaisNumerados(cached.headers);
  var idxProfissionalPessoas = (name === nomeListaRelacionada("Pessoas atendidas")) ? cached.headers.indexOf('Profissional') : -1;
  var isParticipantesColetiva = (displayListName(name) === "Participantes Ativ. Coletiva") && idxsProfNumerados.length > 0;
  // AÇÃO M2 + Ações (Detalhes): Participantes Ativ. Coletiva e Resumo Atividade Coletiva.
  var temAcaoM2 = isParticipantesColetiva || ehListaResumoAtividadeColetiva(name);
  var idxsEquipesProf = colsEquipesProfissionais(cached.headers);
  // id_atividade (gerado pelo script só pra ligar Resumo e Participantes): oculto na tela e no PDF.
  var idxIdAtividade = colIndexIdAtividadeExato(cached.headers);
  var rows = cached.rows.map(function(r, rowIdx){
    var c = [], t = [];
    cached.headers.forEach(function(h, i){
      var v = r[i];
      var str = (v===undefined||v===null) ? '' : String(v);
      var oculta = (isParticipantesColetiva && (idxsProfNumerados.indexOf(i) !== -1 || i === colQtdProfEnvolvidosOculta(cached.headers) || idxsEquipesProf.indexOf(i) !== -1))
        || (temAcaoM2 && i === idxIdAtividade);
      if(i === idxProfissionalPessoas){
        c.push('<td data-cell-text="'+encodeURIComponent(str)+'">'+(r.profissionalHtml || escapeHtml(str))+'</td>');
        t.push(str);
      } else {
        // Texto longo (responsáveis, participantes, tipo de atividade...) é
        // abreviado com "…" para a linha caber na largura do container; o
        // texto completo aparece ao passar o mouse (atributo title).
        var strTrim = str.trim();
        var tituloCel = strTrim.length > 14 ? ' title="'+escapeHtml(strTrim).replace(/"/g,'&quot;')+'"' : '';
        var ehColData = /^Data \d+$/.test(String(h));
        // Pessoas atendidas: o nome da pessoa aparece inteiro (sem "…").
        var ehNomeCompleto = (name === nomeListaRelacionada("Pessoas atendidas")) && String(h) === 'Nome';
        if(ehNomeCompleto) tituloCel = '';
        c.push('<td class="'+(ehColData ? 'cell-data' : (ehNomeCompleto ? 'cell-nome-completo' : 'cell-trunc'))+(oculta ? ' part-col-oculta' : '')+(idxsDataExtra.indexOf(i) !== -1 ? ' pa-data-extra' : '')+'"'+tituloCel+'>'+escapeHtml(str)+'</td>');
        t.push(strTrim);
      }
    });
    if(temAcaoM2){
      var classificacao = classificarAcaoM2Lista(name, cached.headers, r);
      // Participantes Ativ. Coletiva e Resumo Atividade Coletiva: o olho de Detalhes fica dentro do selo (sem coluna "Ações").
      c.push('<td>'+acaoM2BadgeHTML(classificacao, detalhesIconeBtnHTML(name, rowIdx))+'</td>'); t.push(classificacao.label);
    }
    return {c:c, t:t, r:r, s:undefined, ua:{antes:!!r.atendAntesUA, depois:!!r.atendDepoisUA},
            sec: temAcaoM2 ? secundariosDaLinhaLista(name, cached.headers, r) : null,
            envolvidosPdf: ehListaResumoAtividadeColetiva(name) ? envolvidosComEquipeTexto(r) : null};
  });
  var m = {rows:rows, view:rows.slice(), sortCol:-1, sortDir:''};
  if(anterior && anterior.sortCol >= 0){ m.sortCol = anterior.sortCol; m.sortDir = anterior.sortDir; ordenarModeloLista(stateKey || name, m); }
  else {
    // Padrão: data mais recente primeiro (as planilhas vêm em ordem crescente).
    var idxData = listDateColIdx[stateKey || name];
    if(typeof idxData === 'number' && idxData >= 0){ m.sortCol = idxData; m.sortDir = 'desc'; ordenarModeloLista(stateKey || name, m); }
  }
  m.view = m.rows.slice();
  return m;
}

function ordenarModeloLista(listName, m){
  if(!m || m.sortCol < 0) return;
  var colIdx = m.sortCol, dir = m.sortDir;
  var isDateCol = (colIdx === listDateColIdx[listName]);
  m.rows.sort(function(a, b){
    var textoA = String(a.t[colIdx]===undefined ? '' : a.t[colIdx]).trim();
    var textoB = String(b.t[colIdx]===undefined ? '' : b.t[colIdx]).trim();
    var cmp;
    if(isDateCol){
      var dA = parseBRDate(textoA), dB = parseBRDate(textoB);
      var tA = dA ? dA.getTime() : (textoA ? Infinity : -Infinity);
      var tB = dB ? dB.getTime() : (textoB ? Infinity : -Infinity);
      cmp = tA - tB;
    } else {
      cmp = textoA.localeCompare(textoB, 'pt-BR', {numeric:true, sensitivity:'base'});
    }
    return dir === 'asc' ? cmp : -cmp;
  });
}

// Pills de equipe por lista (chave = container::lista). '' = Todas.
var listEquipePill = {};
var EQUIPE_PILLS = [
  {key:'', label:'Todas', kw:''},
  {key:'centro', label:'EMULTI CENTRO', kw:'CENTRO'},
  {key:'croata', label:'EMULTI CROATÁ DOS MARTINS', kw:'CROATA'},
  {key:'pedreira', label:'EMULTI PEDREIRAS', kw:'PEDREIRA'}
];
// id (opcional): usado pela Busca-Ativa, cujas pills são ligadas em wireRiscoFiltros.
function equipePillsHtml(sk, id){
  var ativa = listEquipePill[sk] || '';
  return '<div class="list-equipe-pills"'+(id ? ' id="'+escapeHtml(id)+'"' : '')+' role="group" aria-label="Filtrar por equipe">'
    + EQUIPE_PILLS.map(function(p){
        return '<button type="button" class="list-equipe-pill'+(p.key === ativa ? ' active' : '')+'" data-equipe-pill="'+p.key+'" data-equipe-label="'+escapeHtml(p.key ? p.label : '')+'" aria-pressed="'+(p.key === ativa ? 'true' : 'false')+'">'+escapeHtml(p.label)+'</button>';
      }).join('')
    + '</div>';
}

function renderListCard(name, containerId){
  // Como M1 e M2 agora têm as mesmas listas, o estado de cada uma
  // (modelo/linhas filtradas, filtro de mês, coluna de data) é guardado
  // por container + nome, para que mexer em uma aba não afete a outra.
  var sk = (containerId || '') + '::' + name;
  // "Pessoas atendidas" é uma lista calculada aqui mesmo no navegador
  // (dedup de Atendimentos + Participantes Ativ. Coletiva) — ver
  // pessoasAtendidasParaMeses. Tem filtro de mês PRÓPRIO, independente
  // do filtro de Mês do topo da página.
  var isPessoasAtendidas = (name === nomeListaRelacionada("Pessoas atendidas"));
  // "Busca-Ativa" (só na aba M1): outra lista calculada aqui mesmo — ver
  // buscaAtivaCompute — sem filtro de mês próprio, pois a janela (31 a
  // 120 dias sem atendimento, contados do fim do mês atual) já é fixa.
  var isBuscaAtiva = (name === nomeListaRelacionada("Busca-Ativa"));
  // "Novas pessoas": calculada aqui (ver novasPessoasParaLista); o filtro Mês é o mês de entrada.
  var isNovasPessoas = (name === nomeListaRelacionada("Novas pessoas"));
  var cached = isPessoasAtendidas
    ? pessoasAtendidasDaLista(sk)
    : isBuscaAtiva
      ? buscaAtivaCompute(fonteListas(), EQUIPES)
      : isNovasPessoas
        ? novasPessoasDaLista(sk)
        : fonteListas()[name];
  if(isPessoasAtendidas || isBuscaAtiva || isNovasPessoas) fonteListas()[name] = cached;
  var body;
  var hasTable = false;
  if(!cached){
    body = '<div class="list-placeholder">Não encontramos uma aba chamada "'+escapeHtml(name)+'" na planilha publicada.</div>';
  } else if(!cached.rows.length && isBuscaAtiva){
    body = '<div class="list-placeholder">Nenhum paciente na janela de busca ativa no momento (mais de 30 e até 120 dias sem atendimento, considerando o fim do mês atual).</div>';
  } else if(isBuscaAtiva){
    // Mesmo layout/recursos da lista "Pacientes em risco de abandono"
    // (filtros por profissional/coluna, busca, ordenação, paginação,
    // popover "+N", PDF e Excel) — ver riscoTableHtml/wireRiscoFiltros.
    // Não usa a classe .list-card pra não cair nos tratadores genéricos
    // das listas da planilha (que dependem de listModel).
    return '<div class="card risco-list-card" data-list-card="'+escapeHtml(name)+'" data-state-key="'+escapeHtml(sk)+'">'
      + '<div class="list-card-head"><h4>'+escapeHtml(displayListName(name))+'</h4>'+equipePillsHtml(sk, riscoCfgBusca(containerId).p+'EquipePills')+'</div>'
      + '<p class="footnote" style="margin:0 0 10px;line-height:1.5;">Pacientes com mais de 30 e até 120 dias sem atendimento, contados do fim do mês atual (quem está prestes a sair da janela do M1). "Consultas" conta só os atendimentos dos últimos 4 meses; "Dias restantes" é o que falta para completar 120 dias sem atendimento.</p>'
      + riscoTableHtml(cached.registros || [], riscoCfgBusca(containerId))
      + '</div>';
  } else if(!cached.rows.length && !isPessoasAtendidas && !isNovasPessoas){
    body = '<div class="list-placeholder">Esta lista está vazia.</div>';
  } else {
    hasTable = true;
    var dateColIdx = isNovasPessoas ? cached.headers.indexOf('Data de entrada') : dateColIndexForList(cached.headers);
    listDateColIdx[sk] = dateColIdx;
    var idxsProfNumerados = colsProfissionaisNumerados(cached.headers);
    // Coluna "Profissional" de "Pessoas Atendidas" (isPessoasAtendidas):
    // a célula mostra só o profissional responsável (evento mais
    // recente) + badge "+N" com popover pros demais (ver
    // pessoasAtendidasParaMeses/profissionalBadgeHtml), mas o VALOR de
    // busca/filtro/PDF continua sendo a lista completa de nomes
    // (cached.rows[i][idxProfissionalPessoas], igual sempre foi) — ela
    // vai guardada em data-cell-text (URI-encoded) pra buscas/filtros/
    // PDF lerem em vez do texto realmente renderizado na tela (ver
    // cellFullText, applyFilters e gerarPdfLista).
    var idxProfissionalPessoas = isPessoasAtendidas ? cached.headers.indexOf('Profissional') : -1;
    // Só a lista "Participantes Ativ. Coletiva" ganha o resumo em selo —
    // as 5 colunas "profissional 1".."profissional 5" ficam ocultas
    // (classe .part-col-oculta) e no lugar delas entram "AÇÃO M2" e
    // "Ações" (botão "Detalhes"). Os índices das colunas não mudam —
    // só a exibição — pra não quebrar filtros/PDF que dependem deles.
    var isParticipantesColetiva = (displayListName(name) === "Participantes Ativ. Coletiva") && idxsProfNumerados.length > 0;
    var idxsDataExtra = isPessoasAtendidas ? idxsDatasExtraPessoasAtendidas(cached.headers) : [];
    var theadHtml = '<tr>'+cached.headers.map(function(h,i){
        var oculta = (isParticipantesColetiva && (idxsProfNumerados.indexOf(i) !== -1 || i === colQtdProfEnvolvidosOculta(cached.headers) || colsEquipesProfissionais(cached.headers).indexOf(i) !== -1))
          || ((isParticipantesColetiva || ehListaResumoAtividadeColetiva(name)) && i === colIndexIdAtividadeExato(cached.headers));
        if(oculta) return '<th class="part-col-oculta">'+escapeHtml(h)+'</th>';
        var ehDataPadrao = (i === dateColIdx);
        return '<th class="sortable-th'+(idxsDataExtra.indexOf(i) !== -1 ? ' pa-data-extra' : '')+(ehDataPadrao ? ' sort-desc' : '')+'" data-col-idx="'+i+'"'+(ehDataPadrao ? ' data-sort-dir="desc"' : '')+'>'+escapeHtml(h)+'<span class="sort-ind"></span></th>';
      }).join('')
      + ((isParticipantesColetiva || ehListaResumoAtividadeColetiva(name))
          ? '<th class="sortable-th" data-col-idx="'+cached.headers.length+'">AÇÃO M2<span class="sort-ind"></span></th>'
          : '')
      + '</tr>';
    listModel[sk] = construirModeloLista(name, cached, null, sk);
    // Nas colunas normais (índice numérico), pula "profissional 1" a
    // "profissional 5" — elas viram UMA opção só ("Profissional da
    // eMulti"), inserida na posição da primeira delas.
    var idxsDatasNumeradas = colsDatasNumeradas(cached.headers);
    // "Profissional secundário": só aparece quando alguma linha tem secundário conhecido.
    var temSecundarios = listModel[sk].rows.some(function(row){ return row.sec && row.sec.length; });
    var optProfSecHtml = temSecundarios ? '<option value="'+PROF_SEC_FILTER_VALUE+'">Profissional secundário</option>' : '';
    var profSecInserido = false;
    var colOptionsHtml = '<option value="">Filtrar por coluna…</option>'
      + cached.headers.map(function(h,i){
        if(idxsDatasNumeradas.length > 1 && idxsDatasNumeradas.indexOf(i) !== -1){
          return (i === idxsDatasNumeradas[0]) ? '<option value="'+DATAS_FILTER_VALUE+'">Data</option>' : '';
        }
        if(idxsProfNumerados.indexOf(i) !== -1){
          if(i !== idxsProfNumerados[0]) return '';
          profSecInserido = !!optProfSecHtml;
          return '<option value="'+PROF_EMULTI_FILTER_VALUE+'">Profissional da eMulti</option>' + optProfSecHtml;
        }
        if(isParticipantesColetiva && i === colQtdProfEnvolvidosOculta(cached.headers)) return '';
        if(isParticipantesColetiva && colsEquipesProfissionais(cached.headers).indexOf(i) !== -1) return '';
        return '<option value="'+i+'">'+escapeHtml(h)+'</option>';
      }).join('')
      + (profSecInserido ? '' : optProfSecHtml)
      + ((isParticipantesColetiva || ehListaResumoAtividadeColetiva(name)) ? '<option value="'+ACAO_M2_FILTER_VALUE+'">AÇÃO M2</option>' : '');
    var filterPairsHtml = [0,1,2].map(function(idx){
      return '<div class="filter-pair">'
        + '<select class="filter-col">'+colOptionsHtml+'</select>'
        + '<div class="ms-wrap filter-val-ms ms-disabled" data-pair-idx="'+idx+'"></div>'
        + '</div>';
    }).join('');
    // Filtro de mês (multisseleção) — aparece quando a lista tem uma
    // coluna de data reconhecível ("data" ou "data_hora"), ou é a
    // "Pessoas atendidas" calculada (filtro próprio, ver acima). Fica
    // na MESMA linha dos filtros de coluna (dentro de .list-filters),
    // como o primeiro item da fileira.
    var monthFilterHtml = (dateColIdx >= 0 || isPessoasAtendidas)
      ? '<div class="list-month-filter"><label class="list-month-filter-label">Mês</label>'
        + '<div class="ms-wrap" data-month-filter="'+escapeHtml(name)+'" data-state-key="'+escapeHtml(sk)+'"'+(isPessoasAtendidas ? ' data-computed-months="1"' : '')+'></div></div>'
      : '';
    body = '<p class="list-meta">'+fmtInt(cached.rows.length)+(cached.rows.length===1?' linha':' linhas')+'</p>'
      + (isNovasPessoas ? '<p class="footnote" style="margin:0 0 10px;line-height:1.5;">Pessoas cujo primeiro contato com a eMulti (primeiro atendimento ou primeira participação em atividade coletiva) foi no mês escolhido. "Entrada por" mostra como a pessoa entrou. Com uma eMulti marcada, vale o primeiro contato com ela. No mês mais antigo da planilha todo mundo aparece como novo, porque não há histórico anterior.</p>' : '')
      + '<div class="list-filters" data-list-filters="'+escapeHtml(name)+'">'+monthFilterHtml+filterPairsHtml+'</div>'
      + '<input class="list-search" type="text" placeholder="Filtrar nesta lista…" data-filter-key="'+escapeHtml(name)+'">'
      + (idxsDataExtra.length
          ? '<div class="pa-datas-bar"><button type="button" class="pa-toggle-datas" data-pa-toggle-datas="'+idxsDataExtra.length+'" aria-expanded="'+(listDatasExpandidas[sk] ? 'true' : 'false')+'">'
            + (listDatasExpandidas[sk] ? 'Recolher datas ▴' : 'Mostrar mais datas (+'+idxsDataExtra.length+') ▾')
            + '</button></div>'
          : '')
      + '<div class="table-wrap"><table class="data-table"><thead>'+theadHtml+'</thead><tbody></tbody></table></div>'
      + '<div class="risco-pager" data-list-pager="'+escapeHtml(name)+'"></div>';
  }
  var pdfBtnHtml = hasTable
    ? '<button type="button" class="pdf-btn" data-pdf-btn="'+escapeHtml(name)+'">'
      + '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M9 15h1a1.5 1.5 0 0 0 0-3H9v5"/><path d="M13 12v5h1a2 2 0 0 0 0-5z"/><path d="M18.5 12H17v5"/><path d="M17 14.5h1.3"/></svg>'
      + '<span>Gerar PDF</span></button>'
    : '';
  var xlsxBtnHtml = hasTable
    ? '<button type="button" class="pdf-btn xlsx-btn" data-xlsx-btn="'+escapeHtml(name)+'">'
      + '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M9 12l6 6"/><path d="M15 12l-6 6"/></svg>'
      + '<span>Gerar Excel</span></button>'
    : '';
  var syncBtnHtml = '<button type="button" class="pdf-btn sync-btn" data-sync-listas="1" title="Relê só as abas das listas (mais rápido que o Atualizar geral)">'
    + '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12a9 9 0 0 1-15.5 6.2L3 16"/><path d="M3 12a9 9 0 0 1 15.5-6.2L21 8"/><path d="M21 3v5h-5"/><path d="M3 21v-5h5"/></svg>'
    + '<span>Sincronizar</span></button>';
  var temEquipeCol = !!(cached && cached.headers && equipeColIndex(cached.headers) >= 0);
  var pillsHtml = (hasTable && temEquipeCol) ? equipePillsHtml(sk) : '';
  // Lista "Atendimentos": botão extra com o relatório de potencial de atendimento por profissional.
  var potBtnHtml = (hasTable && name === nomeListaRelacionada("Atendimentos"))
    ? '<button type="button" class="pdf-btn pot-btn" data-potencial-btn="1">'
      + '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 20V10"/><path d="M10 20V4"/><path d="M16 20v-7"/><path d="M22 20H2"/></svg>'
      + '<span>Potencial de atendimento</span></button>'
    : '';
  return '<div class="card list-card'+(listDatasExpandidas[sk] ? ' pa-datas-expandidas' : '')+'" data-list-card="'+escapeHtml(name)+'" data-state-key="'+escapeHtml(sk)+'">'
    + '<div class="list-card-head"><h4>'+escapeHtml(displayListName(name))+'</h4>'+pillsHtml+'<div class="list-card-actions">'+potBtnHtml+xlsxBtnHtml+syncBtnHtml+pdfBtnHtml+'</div>'+'</div>'
    + body + '</div>';
}

// Aba ativa (nome da lista) por container de listas relacionadas
// (listsM1/listsM2) — default é a primeira lista de cada aba.
var listActiveTab = {};

function relatedListsPillsHtml(containerId, names){
  var active = listActiveTab[containerId] || names[0];
  if(names.indexOf(active) < 0) active = names[0];
  listActiveTab[containerId] = active;
  var pills = names.map(function(name){
    var isActive = name === active;
    var cached = fonteListas()[name];
    var count = cached ? fmtInt(cached.rows.length) : '';
    var bg = isActive ? '#153F35' : '#FFFFFF';
    var border = isActive ? '#153F35' : '#D9E1D6';
    var nameColor = isActive ? '#EEF3EA' : '#1B2E27';
    var countColor = isActive ? '#9FC0AE' : '#8B978F';
    return '<button type="button" class="related-list-pill" data-list-pill="'+escapeHtml(name)+'" data-container="'+escapeHtml(containerId)+'"'
      + ' style="display:inline-flex;align-items:center;gap:5px;padding:7px 11px;border-radius:999px;border:1px solid '+border+';background:'+bg+';cursor:pointer;font-family:inherit;white-space:nowrap;flex:0 0 auto;">'
      + '<span style="font-size:12.5px;font-weight:600;color:'+nameColor+';">'+escapeHtml(displayListName(name))+'</span>'
      + (count ? '<span style="font-size:12px;color:'+countColor+';">'+count+'</span>' : '')
      + '</button>';
  }).join('');
  return '<div class="related-lists-bar" style="margin-bottom:14px;">'
    + '<div style="font-size:11px;font-weight:700;letter-spacing:0.06em;color:#5C6B62;text-transform:uppercase;margin-bottom:8px;">Listas relacionadas</div>'
    + '<div class="related-lists-pills" style="position:relative;display:flex;flex-wrap:nowrap;gap:6px;overflow-x:auto;padding-bottom:4px;scrollbar-width:thin;-webkit-overflow-scrolling:touch;">'+pills+'</div>'
    + '</div>';
}

// wb (latestWb) já usado pra montar cada container de listas relacionadas
// (listsM1/listsM2) da última vez — ver renderListsSection logo abaixo.
var listsRenderedForWb = {};

// Último estado FILTRADO da lista "Pessoas atendidas" (a que o usuário mexeu
// por último, em M1 ou M2): quem aparece nela depois de Mês, filtros de coluna
// e busca. A aba Agendamentos lê isto pra mostrar exatamente as mesmas pessoas.
var pessoasFiltroAtual = null;
window.__emultiPessoasAtendidasFiltradas = function(){ return pessoasFiltroAtual; };

export function renderListsSection(containerId, names){
  var el = document.getElementById(containerId);
  if(!el) return;
  // As tabelas brutas (Atendimentos, Participantes Ativ. Coletiva etc.)
  // só mudam de conteúdo quando os DADOS da planilha mudam (nova leitura
  // ou troca de equipe, que sempre gera um wb novo em fetchAndLoad) —
  // filtros do topo (Mês, Quadrimestre, Tipo de Cálculo) só afetam os
  // cards de M1/M2 (já atualizados à parte, antes desta chamada), não o
  // conteúdo dessas listas. Reconstruir milhares de <tr> via innerHTML
  // (com escapeHtml linha a linha) a cada clique nesses filtros era a
  // maior causa de travamento do painel ao "aplicar filtros" — agora só
  // refaz o HTML quando o workbook realmente mudou. Como bônus, isso
  // também para de apagar a busca/filtros de coluna que o usuário tinha
  // digitado dentro de uma lista sempre que ele mexia em outro filtro.
  // As listas não seguem o filtro geral do topo (Equipe / Equipe - Unidade): só são refeitas quando os
  // dados delas mudam (fonteListas() é outro objeto após nova leitura / Sincronizar).
  if(listsRenderedForWb[containerId] === fonteListas() && el.children.length){
    return;
  }
  listsRenderedForWb[containerId] = fonteListas();
  // "Pessoas atendidas" e "Busca-Ativa" são calculadas no navegador (não
  // vêm prontas da planilha) e só ficavam em latestSheets depois que
  // renderListCard rodava pra cada uma — como isso só acontece DEPOIS
  // de relatedListsPillsHtml montar os pills (linha abaixo), o
  // quantitativo dessas duas ficava faltando no pill na PRIMEIRA aba
  // renderizada (M1) e só aparecia certo na aba seguinte (M2, que já
  // reaproveitava o cache deixado pela passada de M1). Calculando aqui
  // antes dos pills, as duas abas saem iguais.
  var pessoasAtendidasName = nomeListaRelacionada("Pessoas atendidas");
  if(names.indexOf(pessoasAtendidasName) >= 0){
    var skPessoas = containerId + '::' + pessoasAtendidasName;
    fonteListas()[pessoasAtendidasName] = pessoasAtendidasDaLista(skPessoas);
  }
  var buscaAtivaName = nomeListaRelacionada("Busca-Ativa");
  if(names.indexOf(buscaAtivaName) >= 0){
    fonteListas()[buscaAtivaName] = buscaAtivaCompute(fonteListas(), EQUIPES);
  }
  var novasPessoasName = nomeListaRelacionada("Novas pessoas");
  if(names.indexOf(novasPessoasName) >= 0){
    fonteListas()[novasPessoasName] = novasPessoasDaLista(containerId + '::' + novasPessoasName);
  }
  el.innerHTML = relatedListsPillsHtml(containerId, names) + names.map(function(n){ return renderListCard(n, containerId); }).join('');
  // Liga filtros/ordenação/PDF/Excel da Busca-Ativa (tabela no formato da
  // lista de risco de abandono).
  if(names.indexOf(buscaAtivaName) >= 0){
    var regsBusca = (fonteListas()[buscaAtivaName] || {}).registros || [];
    var skBusca = containerId + '::' + buscaAtivaName;
    // Pills de eMulti: filtram pela eMulti do atendimento (emultiKey), não pelo texto da coluna Equipe,
    // que mostra a unidade ESF. A escolha fica guardada por lista, como nas outras listas.
    if(regsBusca.length) wireRiscoFiltros(regsBusca, [], false, regsBusca, Object.assign(riscoCfgBusca(containerId), {
      pillsEmulti: true,
      onEquipePill: function(k){ listEquipePill[skBusca] = k; }
    }));
  }

  // Só o card da lista ativa (pill selecionada) fica visível — os
  // outros continuam no DOM (com seus próprios filtros já montados),
  // só escondidos, pra alternar de lista sem perder filtro/estado.
  function aplicarAbaAtiva(){
    var active = listActiveTab[containerId];
    el.querySelectorAll('[data-list-card]').forEach(function(card){
      card.style.display = (card.getAttribute('data-list-card') === active) ? '' : 'none';
    });
    el.querySelectorAll('[data-list-pill]').forEach(function(btn){
      var isActive = btn.getAttribute('data-list-pill') === active;
      var nameEl = btn.querySelector('span:first-child');
      var countEl = btn.querySelector('span:last-child');
      btn.style.background = isActive ? '#153F35' : '#FFFFFF';
      btn.style.borderColor = isActive ? '#153F35' : '#D9E1D6';
      if(nameEl) nameEl.style.color = isActive ? '#EEF3EA' : '#1B2E27';
      if(countEl && countEl !== nameEl) countEl.style.color = isActive ? '#9FC0AE' : '#8B978F';
    });
  }
  aplicarAbaAtiva();
  el.querySelectorAll('[data-list-pill]').forEach(function(btn){
    btn.addEventListener('click', function(){
      listActiveTab[containerId] = btn.getAttribute('data-list-pill');
      aplicarAbaAtiva();
      var faixa = btn.parentNode;
      if(faixa && faixa.scrollWidth > faixa.clientWidth){
        var alvo = btn.offsetLeft - (faixa.clientWidth - btn.offsetWidth) / 2;
        faixa.scrollTo({left: Math.max(0, alvo), behavior: 'smooth'});
      }
    });
  });

  // ---- Paginação das listas (100 por página) ----
  // As linhas fora da página recebem a classe .pg-hidden (display:none
  // !important) — NÃO mexem em tr.style.display, que continua sendo só o
  // resultado dos filtros (usado pela recontagem por pessoa e pelo PDF,
  // que por isso seguem enxergando TODAS as linhas filtradas).
  var LISTA_POR_PAGINA = 100;
  var listaPagina = {};
  if(!document.getElementById('listPagerStyles')){
    var stLp = document.createElement('style');
    stLp.id = 'listPagerStyles';
    stLp.textContent = '.risco-pager{display:flex;align-items:center;justify-content:center;gap:14px;margin:10px 0 4px;font-size:13px;color:var(--ink-soft)}'
      + '.risco-pager button{border:1px solid var(--line);background:var(--paper,#fff);border-radius:999px;padding:6px 14px;font:inherit;font-weight:600;color:var(--ink);cursor:pointer}'
      + '.risco-pager button:disabled{opacity:.4;cursor:default}';
    document.head.appendChild(stLp);
  }
  // Abrevia (com "…") as células de texto longo até a linha caber na
  // largura do container: tenta limites de 220px, 180px, ... 64px por
  // célula e para no primeiro em que a tabela não estoura a largura.
  // Não faz nada enquanto a lista está escondida (largura 0).
  var TRUNC_PASSOS = [220, 180, 150, 120, 100, 80, 64];
  function ajustarTruncamentoLista(card){
    var wrap = card.querySelector('.table-wrap');
    var tbl = card.querySelector('table.data-table');
    if(!wrap || !tbl) return;
    // Datas expandidas (Pessoas atendidas): a linha aparece inteira, sem
    // "…" em nenhuma célula; se passar da largura, a tabela rola na horizontal.
    if(card.classList.contains('pa-datas-expandidas')){
      tbl.style.setProperty('--cell-max', 'none');
      return;
    }
    if(!wrap.clientWidth) return;
    for(var i = 0; i < TRUNC_PASSOS.length; i++){
      tbl.style.setProperty('--cell-max', TRUNC_PASSOS[i] + 'px');
      if(tbl.offsetWidth <= wrap.clientWidth + 1) break;
    }
  }
  function observarTruncamentoLista(card){
    var wrap = card.querySelector('.table-wrap');
    if(!wrap || wrap._truncObs) return;
    var ultima = -1;
    var refazer = function(){
      var w = wrap.clientWidth;
      if(w === ultima) return;
      ultima = w;
      ajustarTruncamentoLista(card);
    };
    if(typeof ResizeObserver === 'function'){
      wrap._truncObs = new ResizeObserver(refazer);
      wrap._truncObs.observe(wrap);
    } else {
      wrap._truncObs = true;
      window.addEventListener('resize', refazer);
    }
  }
  function paginarLista(card){
    var listName = card.getAttribute('data-list-card');
    var pagerEl = card.querySelector('[data-list-pager]');
    var tbody = card.querySelector('tbody');
    var m = listModel[card.getAttribute('data-state-key')];
    if(!tbody || !m) return;
    var total = m.view.length;
    var totalPaginas = Math.max(1, Math.ceil(total / LISTA_POR_PAGINA));
    var pg = listaPagina[listName] || 1;
    if(pg > totalPaginas) pg = totalPaginas;
    if(pg < 1) pg = 1;
    listaPagina[listName] = pg;
    var ini = (pg - 1) * LISTA_POR_PAGINA, fim = ini + LISTA_POR_PAGINA;
    var visiveis = m.view.slice(ini, fim);
    var nCols = card.querySelectorAll('thead th').length || 1;
    tbody.innerHTML = visiveis.length
      ? visiveis.map(function(row){ return (row.destaque ? '<tr class="linha-destaque">' : '<tr>')+row.c.join('')+'</tr>'; }).join('')
      : '<tr><td colspan="'+nCols+'" class="footnote" style="padding:14px 12px;">Nenhuma linha encontrada com esse filtro.</td></tr>';
    if(pagerEl){
      pagerEl.innerHTML = total <= LISTA_POR_PAGINA ? '' : ''
        + '<button type="button" data-pg="prev"'+(pg<=1?' disabled':'')+'>‹ Anterior</button>'
        + '<span>Página '+fmtInt(pg)+' de '+fmtInt(totalPaginas)
        +   ' · mostrando '+fmtInt(ini+1)+'–'+fmtInt(Math.min(fim,total))+' de '+fmtInt(total)+'</span>'
        + '<button type="button" data-pg="next"'+(pg>=totalPaginas?' disabled':'')+'>Próxima ›</button>';
    }
    ajustarTruncamentoLista(card);
    observarTruncamentoLista(card);
  }
  el.querySelectorAll('[data-list-pager]').forEach(function(pagerEl){
    pagerEl.addEventListener('click', function(ev){
      var b = ev.target.closest ? ev.target.closest('button[data-pg]') : null;
      if(!b || b.disabled) return;
      var card = pagerEl.closest('.list-card');
      var nome = card.getAttribute('data-list-card');
      listaPagina[nome] = (listaPagina[nome] || 1) + (b.getAttribute('data-pg') === 'next' ? 1 : -1);
      paginarLista(card);
      var wrap = card.querySelector('.table-wrap');
      if(wrap) wrap.scrollTop = 0;
    });
  });

  function applyFilters(card){
    var listName = card.getAttribute('data-list-card');
    var listKey = card.getAttribute('data-state-key');
    var cached = fonteListas()[listName];
    var dateColIdx = listDateColIdx[listKey];
    var selectedMonths = listMonthFilters[listKey] || [];
    var textInput = card.querySelector('.list-search');
    var term = textInput ? textInput.value.trim().toLowerCase() : '';
    var activeFilters = [];
    var idxsProfNumeradosFiltro = colsProfissionaisNumerados(cached ? cached.headers : []);
    card.querySelectorAll('.filter-pair').forEach(function(pair){
      var colSelect = pair.querySelector('.filter-col');
      var valWrap = pair.querySelector('.filter-val-ms');
      var isProfEmulti = colSelect && colSelect.value === PROF_EMULTI_FILTER_VALUE;
      var isAcaoM2 = colSelect && colSelect.value === ACAO_M2_FILTER_VALUE;
      var isDatas = colSelect && colSelect.value === DATAS_FILTER_VALUE;
      var isProfSec = colSelect && colSelect.value === PROF_SEC_FILTER_VALUE;
      var colIdx = (colSelect && !isProfEmulti && !isAcaoM2 && !isDatas && !isProfSec && colSelect.value !== '') ? parseInt(colSelect.value, 10) : null;
      var vals = (valWrap && valWrap._msInstance) ? valWrap._msInstance.getSelected() : [];
      if(!vals.length) return;
      if(isProfSec){ activeFilters.push({profSec:true, chaves:vals.map(normalizeText)}); }
      else if(isDatas){ activeFilters.push({datas:true, colIdxs:colsDatasNumeradas(cached ? cached.headers : []), vals:vals}); }
      else if(isProfEmulti){ activeFilters.push({profEmulti:true, colIdxs:idxsProfNumeradosFiltro, vals:vals}); }
      // A célula do selo "AÇÃO M2" é sempre a primeira coluna acrescentada
      // depois das colunas originais da planilha (ver renderListCard) —
      // por isso a posição é sempre cached.headers.length, sem precisar
      // de um índice fixo guardado em outro lugar.
      else if(isAcaoM2){ activeFilters.push({colIdx: cached ? cached.headers.length : -1, vals:vals}); }
      else if(colIdx !== null){
        // Pendências (Pessoas atendidas): os 2 critérios de atendimento vs. Última atualização são
        // exigências ADICIONAIS (E) sobre os valores reais marcados (OU entre eles).
        activeFilters.push({
          colIdx:colIdx,
          vals: vals.filter(function(v){ return v !== UA_APOS_VALUE && v !== UA_ANTES_VALUE && !siapsJanelaDeValor(v); }),
          siapsJanelas: vals.map(siapsJanelaDeValor).filter(Boolean),
          exigeApos: vals.indexOf(UA_APOS_VALUE) >= 0,
          exigeAntes: vals.indexOf(UA_ANTES_VALUE) >= 0
        });
      }
    });
    var m = listModel[listKey];
    if(!m) return;
    var view = [];
    var pillEq = EQUIPE_PILLS.filter(function(p){ return p.key === (listEquipePill[listKey] || ''); })[0];
    // Pessoas atendidas já é recalculada só com os eventos da eMulti da pill (pessoasAtendidasDaLista).
    var kwEquipe = (pillEq && !ehListaCalculadaPorPill(listName)) ? pillEq.kw : '';
    var idxEquipe = (kwEquipe && cached && cached.headers) ? equipeColIndex(cached.headers) : -1;
    m.rows.forEach(function(row){
      if(kwEquipe && idxEquipe >= 0){
        var txtEq = row.t[idxEquipe];
        if(normalizeText(txtEq === undefined ? '' : txtEq).indexOf(kwEquipe) === -1) return;
      }
      var matchesText = true;
      if(term){
        if(row.s === undefined) row.s = row.t.join(' ').toLowerCase();
        matchesText = row.s.indexOf(term) !== -1;
      }
      var matchesCols = activeFilters.every(function(f){
        if(f.datas){
          // Bate se QUALQUER data da pessoa for uma das marcadas.
          return datasDaLinhaLista(row, f.colIdxs).some(function(v){ return f.vals.indexOf(v) >= 0; });
        }
        if(f.profSec){
          // Bate se QUALQUER secundário da atividade for um dos nomes marcados.
          return (row.sec || []).some(function(n){ return f.chaves.indexOf(normalizeText(n)) >= 0; });
        }
        if(f.profEmulti){
          // Bate se QUALQUER uma das 5 colunas "profissional N" desta
          // linha tiver um dos nomes marcados no filtro.
          return f.colIdxs.some(function(ci){
            return row.t[ci] !== undefined && f.vals.indexOf(row.t[ci]) >= 0;
          });
        }
        if(f.siapsJanelas && f.siapsJanelas.length){
          // OU entre as janelas marcadas e os valores marcados à mão.
          var txSiaps = row.t[f.colIdx];
          if(txSiaps === undefined) return false;
          if(f.siapsJanelas.some(function(j){ return siapsCelulaCitaJanela(txSiaps, j.mes, j.ano); })) return true;
          return f.vals.indexOf(txSiaps) >= 0;
        }
        if(f.exigeApos || f.exigeAntes){
          // Só vale pra quem TEM texto em Pendências: vazio, "-" ou "—" (sem pendência) ficam de fora.
          var pendTxt = String(row.t[f.colIdx] === undefined ? '' : row.t[f.colIdx]).trim();
          if(!pendTxt || /^[-\u2013\u2014]+$/.test(pendTxt)) return false;
        }
        if(f.exigeApos && !(row.ua && row.ua.depois)) return false;
        if(f.exigeAntes && !(row.ua && row.ua.antes)) return false;
        if(!f.vals.length) return true; // só critérios de atendimento marcados
        var texto = row.t[f.colIdx];
        if(texto === undefined) return false;
        var headerName = (cached && cached.headers) ? cached.headers[f.colIdx] : '';
        if(headerName === DIAS_SEM_ATENDIMENTO_HEADER){
          var bucket = diasBucketLabel(texto);
          return !!bucket && f.vals.indexOf(bucket) >= 0;
        }
        return f.vals.indexOf(texto) >= 0;
      });
      var matchesMonth = true;
      if(selectedMonths.length && dateColIdx != null && dateColIdx >= 0){
        var raw = row.t[dateColIdx];
        var d = parseBRDate(raw===undefined ? null : String(raw).trim());
        var mv = d ? monthOptionValue(d) : null;
        matchesMonth = !!mv && selectedMonths.indexOf(mv) >= 0;
      }
      if(matchesText && matchesCols && matchesMonth) view.push(row);
    });
    m.view = view;
    if(listName === nomeListaRelacionada("Pessoas atendidas")){
      pessoasFiltroAtual = {
        origem: listKey.indexOf('listsM1') === 0 ? 'M1' : (listKey.indexOf('listsM2') === 0 ? 'M2' : listKey),
        nomes: view.map(function(row){ return String(row.t[0] === undefined ? '' : row.t[0]).trim(); }),
        meses: selectedMonths.slice()
      };
      try{ window.dispatchEvent(new CustomEvent('emulti:pessoas-filtro')); }catch(e){}
    }
    var visibleCount = view.length;
    // Contagem de linhas mostrada acima da lista: reflete o resultado
    // depois de aplicar TODOS os filtros ativos (mês, colunas e busca),
    // não o total bruto da lista.
    var metaEl = card.querySelector('.list-meta');
    if(metaEl) metaEl.textContent = fmtInt(visibleCount) + (visibleCount === 1 ? ' linha' : ' linhas');

    // Recalcula colunas de quantidade "por período" (ex.:
    // "qtd_atendimentos_periodo") pra baterem com o período (mês/meses)
    // e demais filtros ATUALMENTE aplicados nesta lista, em vez de usar
    // o valor bruto e fixo que já vem pronto da planilha de origem (que
    // reflete o total da pessoa na aba inteira, não do período
    // filtrado). Vale pra qualquer lista das abas M1/M2 que tenha uma
    // coluna "nome" e uma coluna "qtd_..._per..." (ex.: Atendimentos).
    var headersForQtd = cached ? cached.headers : [];
    var nomeIdxQtd = -1;
    headersForQtd.forEach(function(h, i){
      // "NOME" cobre a tabela Atendimentos; "PARTICIPANTE" cobre a
      // tabela "Participantes Ativ. Coletiva" (mesma lógica de
      // recontagem por nome, só muda o nome da coluna-chave).
      if(nomeIdxQtd < 0 && (normalizeText(h) === 'NOME' || normalizeText(h) === 'PARTICIPANTE')) nomeIdxQtd = i;
    });
    var qtdColIdxs = [];
    headersForQtd.forEach(function(h, i){
      var hn = normalizeText(h);
      var ehPeriodoPattern = hn.indexOf('QTD_') === 0 && hn.indexOf('PER') !== -1;
      // "Qtd de atendimentos"/"qtd_atendimentos"/"Quantidade de
      // atendimentos" (ex.: coluna homônima na lista "Atendimentos") e
      // "Qtd de participações"/"qtd_participacoes"/"Quantidade de
      // participações" (ex.: coluna homônima na lista "Participantes
      // Ativ. Coletiva") também entram no recálculo por filtro — sem
      // isso a coluna fica sempre com o valor bruto (ou vazio) da
      // planilha, em vez de refletir o período/filtros ativos na lista.
      var chaveQtd = hn.replace(/[-\s]+/g, '_');
      var ehQtdAtendimentos = ['QTD_ATENDIMENTOS','QTD_DE_ATENDIMENTOS','QUANTIDADE_DE_ATENDIMENTOS'].indexOf(chaveQtd) !== -1;
      var ehQtdParticipacoes = ['QTD_PARTICIPACOES','QTD_DE_PARTICIPACOES','QUANTIDADE_DE_PARTICIPACOES','QTD_PARTICIPACAO','QTD_DE_PARTICIPACAO','QUANTIDADE_DE_PARTICIPACAO'].indexOf(chaveQtd) !== -1;
      if(ehPeriodoPattern || ehQtdAtendimentos || ehQtdParticipacoes) qtdColIdxs.push(i);
    });
    if(nomeIdxQtd >= 0 && qtdColIdxs.length){
      var countsPorNomeQtd = {};
      view.forEach(function(row){
        var nomeVal = String(row.t[nomeIdxQtd]===undefined ? '' : row.t[nomeIdxQtd]).trim().toUpperCase();
        if(!nomeVal) return;
        countsPorNomeQtd[nomeVal] = (countsPorNomeQtd[nomeVal] || 0) + 1;
      });
      view.forEach(function(row){
        var nomeVal = String(row.t[nomeIdxQtd]===undefined ? '' : row.t[nomeIdxQtd]).trim().toUpperCase();
        var txt = fmtInt(nomeVal ? (countsPorNomeQtd[nomeVal] || 0) : 0);
        qtdColIdxs.forEach(function(ci){
          if(ci >= row.c.length || row.t[ci] === txt) return;
          row.t[ci] = txt;
          row.c[ci] = '<td>'+txt+'</td>';
          row.s = undefined;
        });
      });
    }
    // Filtro/busca/ordenação novos sempre voltam pra página 1.
    listaPagina[listName] = 1;
    paginarLista(card);
  }

  el.querySelectorAll('[data-month-filter]').forEach(function(container){
    var name = container.getAttribute('data-month-filter');
    var key = container.getAttribute('data-state-key');
    if(container.getAttribute('data-computed-months') === '1'){
      // "Pessoas atendidas": filtro de mês próprio — recalcula a
      // dedup (Atendimentos + Participantes Ativ. Coletiva) na hora,
      // em vez de só esconder/mostrar linhas de uma tabela fixa.
      var optsCalc = monthOptionsParaPessoasAtendidas();
      var validCalc = optsCalc.map(function(o){ return o.value; });
      listMonthFilters[key] = (listMonthFilters[key] || []).filter(function(v){
        return validCalc.indexOf(v) >= 0;
      });
      var calcMs = createMultiSelect(container, {
        placeholder: 'Todos os meses', multi: true, search: optsCalc.length > 8, showTags: true,
        onChange: function(keys){
          listMonthFilters[key] = keys;
          var card = container.closest('.list-card');
          var novoCached = pessoasAtendidasDaLista(key);
          fonteListas()[name] = novoCached;
          listModel[key] = construirModeloLista(name, novoCached, listModel[key], key);
          applyFilters(card);
        }
      });
      calcMs.setOptions(optsCalc);
      calcMs.setSelected(listMonthFilters[key]);
      applyFilters(container.closest('.list-card'));
      return;
    }
    var cached = fonteListas()[name];
    var dateColIdx = listDateColIdx[key];
    if(!cached || dateColIdx == null || dateColIdx < 0) return;
    var opts = monthOptionsForList(cached, dateColIdx);
    var validValues = opts.map(function(o){ return o.value; });
    // Mantém só a seleção anterior que ainda faz sentido (evita "mês
    // fantasma" depois que os dados são atualizados).
    listMonthFilters[key] = (listMonthFilters[key] || []).filter(function(v){
      return validValues.indexOf(v) >= 0;
    });
    var monthMs = createMultiSelect(container, {
      placeholder: 'Todos os meses', multi: true, search: opts.length > 8, showTags: true,
      onChange: function(keys){
        listMonthFilters[key] = keys;
        applyFilters(container.closest('.list-card'));
      }
    });
    monthMs.setOptions(opts);
    monthMs.setSelected(listMonthFilters[key]);
    container._msInstance = monthMs;
    applyFilters(container.closest('.list-card'));
  });

  el.querySelectorAll('[data-filter-key]').forEach(function(input){
    var debouncedApply = debounce(function(){ applyFilters(input.closest('.list-card')); }, 200);
    input.addEventListener('input', debouncedApply);
  });

  el.querySelectorAll('.list-card .filter-pair').forEach(function(pair){
    var colSelect = pair.querySelector('.filter-col');
    var valWrap = pair.querySelector('.filter-val-ms');
    // Multisseleção de valores ("Todos os valores"): fica desabilitada
    // (opacidade + sem clique, via .ms-disabled) até uma coluna ser
    // escolhida no select ao lado. A instância fica pendurada no
    // próprio elemento (._msInstance) pra applyFilters conseguir ler
    // os valores marcados sem precisar de um estado global à parte.
    var msInst = createMultiSelect(valWrap, {
      placeholder: 'Todos os valores', multi: true, search: true, showTags: true,
      onChange: function(){ applyFilters(pair.closest('.list-card')); }
    });
    valWrap._msInstance = msInst;

    colSelect.addEventListener('change', function(){
      var card = colSelect.closest('.list-card');
      var listName = card.querySelector('[data-list-filters]').getAttribute('data-list-filters');
      var cached = fonteListas()[listName];
      var isProfEmulti = colSelect.value === PROF_EMULTI_FILTER_VALUE;
      var isAcaoM2 = colSelect.value === ACAO_M2_FILTER_VALUE;
      var isDatas = colSelect.value === DATAS_FILTER_VALUE;
      var isProfSec = colSelect.value === PROF_SEC_FILTER_VALUE;
      var colIdx = (!isProfEmulti && !isAcaoM2 && !isDatas && !isProfSec && colSelect.value !== '') ? parseInt(colSelect.value, 10) : null;
      if(isProfSec){
        // Todos os secundários que aparecem na lista (da eMulti ou não), um por pessoa.
        var mSec = listModel[card.getAttribute('data-state-key')];
        var seenSec = {}, valuesSec = [];
        (mSec ? mSec.rows : []).forEach(function(row){
          (row.sec || []).forEach(function(n){
            var k = normalizeText(n);
            if(seenSec[k]) return;
            seenSec[k] = true; valuesSec.push(n);
          });
        });
        valuesSec.sort(function(a,b){ return a.localeCompare(b, 'pt-BR'); });
        msInst.setOptions(valuesSec.map(function(v){ return {value:v, label:v}; }));
        msInst.setSelected([]);
        valWrap.classList.remove('ms-disabled');
      } else if(isDatas){
        // Datas distintas de todas as colunas "Data N" (e das que passam da 10ª), da mais recente pra mais antiga.
        var idxsDt = colsDatasNumeradas(cached ? cached.headers : []);
        var seenDt = {}, valuesDt = [];
        var mDt = listModel[card.getAttribute('data-state-key')];
        (mDt ? mDt.rows : []).forEach(function(row){
          datasDaLinhaLista(row, idxsDt).forEach(function(v){
            v = String(v == null ? '' : v).trim();
            if(!chaveDataBR(v) || seenDt[v]) return;
            seenDt[v] = true; valuesDt.push(v);
          });
        });
        valuesDt.sort(function(a,b){ return chaveDataBR(b) - chaveDataBR(a); });
        msInst.setOptions(valuesDt.map(function(v){ return {value:v, label:v}; }));
        msInst.setSelected([]);
        valWrap.classList.remove('ms-disabled');
      } else if(colIdx === null && !isProfEmulti && !isAcaoM2){
        msInst.setOptions([]);
        msInst.setSelected([]);
        valWrap.classList.add('ms-disabled');
      } else if(isAcaoM2){
        // Valores fixos do selo (não vêm de uma coluna da planilha, são
        // calculados linha a linha — ver classificarAcaoM2Participacao).
        var seenAcao = {};
        var valuesAcao = [];
        (cached ? cached.rows : []).forEach(function(r){
          var label = classificarAcaoM2Lista(listName, cached.headers, r).label;
          if(!seenAcao[label]){ seenAcao[label] = true; valuesAcao.push(label); }
        });
        valuesAcao.sort(function(a,b){ return a.localeCompare(b, 'pt-BR'); });
        msInst.setOptions(valuesAcao.map(function(v){ return {value:v, label:v}; }));
        msInst.setSelected([]);
        valWrap.classList.remove('ms-disabled');
      } else if(isProfEmulti){
        // Junta os valores distintos das 5 colunas "profissional N",
        // mas só os nomes cadastrados na aba PROFISSIONAIS (roster da
        // eMulti) — é isso que interessa pro indicador, não qualquer
        // nome que apareça em alguma dessas colunas.
        var idxsProf = colsProfissionaisNumerados(cached ? cached.headers : []);
        var seenProf = {};
        var valuesProf = [];
        (cached ? cached.rows : []).forEach(function(r){
          idxsProf.forEach(function(ci){
            var v = r[ci];
            v = (v===undefined||v===null) ? '' : String(v).trim();
            if(!v || !nomeEhDaEmulti(v) || seenProf[v]) return;
            seenProf[v] = true;
            valuesProf.push(v);
          });
        });
        valuesProf.sort(function(a,b){ return a.localeCompare(b, 'pt-BR'); });
        msInst.setOptions(valuesProf.map(function(v){ return {value:v, label:v}; }));
        msInst.setSelected([]);
        valWrap.classList.remove('ms-disabled');
      } else {
        var headerName = (cached && cached.headers) ? cached.headers[colIdx] : '';
        var isDiasCol = (headerName === DIAS_SEM_ATENDIMENTO_HEADER);
        // Pendências: "-" / "—" significa "sem pendência" — não é um valor útil de filtro, então não é oferecido.
        var isPendCol = !!cached && colIdx === colPendencias(cached.headers);
        var seen = {};
        var values = [];
        (cached ? cached.rows : []).forEach(function(r){
          var v = r[colIdx];
          v = (v===undefined||v===null) ? '' : String(v).trim();
          if(!v) return;
          if(isPendCol && /^[-\u2013\u2014]+$/.test(v)) return;
          if(isDiasCol){
            // Filtro por FAIXA de dias, não valor a valor (31, 32, 33…):
            // agrupa em "31–60", "61–90" e "> 90".
            var bucket = diasBucketLabel(v);
            if(bucket && !seen[bucket]){ seen[bucket] = true; values.push(bucket); }
          } else if(!seen[v]){ seen[v] = true; values.push(v); }
        });
        if(isDiasCol){
          values.sort(function(a,b){
            return FAIXAS_DIAS_SEM_ATENDIMENTO.indexOf(a) - FAIXAS_DIAS_SEM_ATENDIMENTO.indexOf(b);
          });
        } else if(values.length && values.every(function(v){ return v !== '' && isFinite(Number(v.replace(',', '.'))); })){
          // Coluna só com números: ordena crescente NUMERICAMENTE, não
          // alfabeticamente (que colocaria "10" antes de "2").
          values.sort(function(a,b){ return Number(a.replace(',', '.')) - Number(b.replace(',', '.')); });
        } else {
          values.sort(function(a,b){ return a.localeCompare(b, 'pt-BR'); });
        }
        var optsVals = values.map(function(v){ return {value:v, label:v}; });
        if(listName === nomeListaRelacionada("Pessoas atendidas") && cached && colIdx === colPendencias(cached.headers)){
          // Critérios calculados (não são valores da coluna): entram no topo da lista.
          optsVals = [{value:UA_APOS_VALUE, label:UA_APOS_VALUE}, {value:UA_ANTES_VALUE, label:UA_ANTES_VALUE}].concat(optsVals);
        }
        if(listName === nomeListaRelacionada("Pessoas atendidas") && cached && cached.headers[colIdx] === 'MÊS SIAPS'){
          // Uma opção por janela (mês/ano) citada em alguma célula desta coluna, da mais recente pra mais antiga.
          // A do mês de referência do cartão "Em comum com o SIAPS" vem marcada como "igual ao cartão".
          var refOpt = refMesSiaps();
          var janelasVistas = {}, janelas = [];
          function addJanela(mes, ano){
            var k = ano*12 + mes;
            if(janelasVistas[k]) return;
            janelasVistas[k] = true; janelas.push({mes:mes, ano:ano, k:k});
          }
          values.forEach(function(v){
            mesesCitadosNoMesSiaps(v).forEach(function(c){
              addJanela(c.mes, c.ano === null ? new Date().getFullYear() : c.ano);
            });
          });
          if(refOpt) addJanela(refOpt.getMonth(), refOpt.getFullYear());
          janelas.sort(function(a,b){ return b.k - a.k; });
          optsVals = janelas.map(function(j){
            var igual = refOpt && j.mes === refOpt.getMonth() && j.ano === refOpt.getFullYear();
            return {value: siapsJanelaValor(j.mes, j.ano),
                    label: 'Janela SIAPS ' + ABREV_MES_SIAPS[j.mes] + '/' + j.ano + (igual ? ' (igual ao cartão)' : '')};
          }).concat(optsVals);
        }
        msInst.setOptions(optsVals);
        msInst.setSelected([]);
        valWrap.classList.remove('ms-disabled');
      }
      applyFilters(card);
    });
  });

  el.querySelectorAll('[data-pdf-btn]').forEach(function(btn){
    btn.addEventListener('click', function(){
      gerarPdfLista(btn.getAttribute('data-pdf-btn'), btn.closest('.list-card'), btn);
    });
  });

  el.querySelectorAll('[data-xlsx-btn]').forEach(function(btn){
    btn.addEventListener('click', function(){
      gerarExcelLista(btn.getAttribute('data-xlsx-btn'), btn.closest('.list-card'));
    });
  });

  el.querySelectorAll('[data-potencial-btn]').forEach(function(btn){
    btn.addEventListener('click', function(){ abrirPotencialAtendimento(btn); });
  });

  // Delegado no card: os botões "Detalhes" são recriados a cada página.
  el.querySelectorAll('.list-card').forEach(function(card){
    card.addEventListener('click', function(ev){
      var btn = ev.target.closest ? ev.target.closest('[data-detalhes-part-idx]') : null;
      if(!btn) return;
      var listName = btn.getAttribute('data-detalhes-part-list');
      var idx = parseInt(btn.getAttribute('data-detalhes-part-idx'), 10);
      var cachedLista = fonteListas()[listName];
      if(!cachedLista || !cachedLista.rows[idx]) return;
      abrirDetalhesParticipacao(cachedLista.headers, cachedLista.rows[idx], listName);
    });
  });

  // Pills de equipe e botão Sincronizar (cabeçalho de cada lista).
  el.querySelectorAll('.list-card').forEach(function(card){
    var sk = card.getAttribute('data-state-key');
    card.querySelectorAll('[data-equipe-pill]').forEach(function(pill){
      pill.addEventListener('click', function(){
        listEquipePill[sk] = pill.getAttribute('data-equipe-pill');
        card.querySelectorAll('[data-equipe-pill]').forEach(function(p){
          var on = p === pill;
          p.classList.toggle('active', on);
          p.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        // Pessoas atendidas: recalcula só com os atendimentos/participações da eMulti escolhida.
        var nomeLista = card.getAttribute('data-list-card');
        if(ehListaCalculadaPorPill(nomeLista) && listModel[sk]){
          var novoPessoas = nomeLista === nomeListaRelacionada("Novas pessoas") ? novasPessoasDaLista(sk) : pessoasAtendidasDaLista(sk);
          fonteListas()[nomeLista] = novoPessoas;
          listModel[sk] = construirModeloLista(nomeLista, novoPessoas, listModel[sk], sk);
        }
        applyFilters(card);
      });
    });
    var syncBtn = card.querySelector('[data-sync-listas]');
    if(syncBtn) syncBtn.addEventListener('click', function(){
      try{ window.dispatchEvent(new CustomEvent('emulti:sincronizar-listas')); }catch(e){}
    });
  });

  // "Pessoas atendidas": botão que expande/recolhe as colunas Data 4 em diante.
  el.querySelectorAll('.list-card').forEach(function(card){
    var btnDatas = card.querySelector('[data-pa-toggle-datas]');
    if(!btnDatas) return;
    btnDatas.addEventListener('click', function(){
      var sk = card.getAttribute('data-state-key');
      var expandir = !card.classList.contains('pa-datas-expandidas');
      listDatasExpandidas[sk] = expandir;
      card.classList.toggle('pa-datas-expandidas', expandir);
      btnDatas.setAttribute('aria-expanded', expandir ? 'true' : 'false');
      btnDatas.textContent = expandir
        ? 'Recolher datas ▴'
        : 'Mostrar mais datas (+' + btnDatas.getAttribute('data-pa-toggle-datas') + ') ▾';
      ajustarTruncamentoLista(card);
    });
  });

  // Ordenação alfanumérica ao clicar no cabeçalho — vale pra QUALQUER
  // coluna visível de QUALQUER lista (inclusive o selo "AÇÃO M2"), sem
  // duplicar dado nenhum: só reordena os <tr> já existentes no <tbody> e
  // reaplica os filtros/busca já ativos (applyFilters lê tudo direto do
  // DOM, então continua batendo certinho depois da reordenação).
  function ordenarTabelaPorColuna(th){
    var card = th.closest('.list-card');
    var table = th.closest('table');
    var tbody = table ? table.querySelector('tbody') : null;
    if(!card || !tbody) return;
    var listName = card.getAttribute('data-list-card');
    var colIdx = parseInt(th.getAttribute('data-col-idx'), 10);
    var novaDir = th.getAttribute('data-sort-dir') === 'asc' ? 'desc' : 'asc';
    table.querySelectorAll('.sortable-th').forEach(function(h){
      if(h !== th){ h.removeAttribute('data-sort-dir'); h.classList.remove('sort-asc','sort-desc'); }
    });
    th.setAttribute('data-sort-dir', novaDir);
    th.classList.remove('sort-asc','sort-desc');
    th.classList.add(novaDir === 'asc' ? 'sort-asc' : 'sort-desc');
    var listKey = card.getAttribute('data-state-key');
    var m = listModel[listKey];
    if(!m) return;
    m.sortCol = colIdx;
    m.sortDir = novaDir;
    ordenarModeloLista(listKey, m);
    applyFilters(card);
  }
  el.querySelectorAll('.list-card .sortable-th').forEach(function(th){
    th.addEventListener('click', function(){ ordenarTabelaPorColuna(th); });
  });
  el.querySelectorAll('.list-card').forEach(function(card){
    if(card.querySelector('tbody')) paginarLista(card);
  });

  // Aviso de prazo ("Ver no M2"): abre a lista do registro, limpa os filtros dela se a linha
  // estiver escondida, vai para a página certa e destaca (circula) a linha. Devolve quantas achou.
  el._mostrarRegistros = function(nomeBase, itens){
    var nome = names.filter(function(n){ return displayListName(n) === nomeBase; })[0];
    var card = nome ? el.querySelector('.list-card[data-list-card="'+cssEscapeAttr(nome)+'"]') : null;
    var m = card ? listModel[card.getAttribute('data-state-key')] : null;
    var cached = nome ? fonteListas()[nome] : null;
    if(!card || !m || !cached) return 0;
    listActiveTab[containerId] = nome;
    aplicarAbaAtiva();
    var h = cached.headers;
    var iD = colIndex(h, "data"), iR = colIndex(h, "responsavel"), iId = colIndexIdAtividadeExato(h);
    var iT = colIndex(h, nomeBase === 'Resumo Reuniões' ? "tipo_reuniao" : "tipo_atividade");
    function cel(r, i){ return i < 0 ? '' : String(r[i] === undefined || r[i] === null ? '' : r[i]).trim(); }
    function bate(row){
      return itens.some(function(it){
        if(it.id && iId >= 0) return cel(row.r, iId) === it.id;
        return cel(row.r, iD) === it.data && cel(row.r, iT) === it.tipo && cel(row.r, iR) === it.resp;
      });
    }
    var achadas = 0;
    m.rows.forEach(function(row){ row.destaque = !!(row.r && bate(row)); if(row.destaque) achadas++; });
    if(!achadas){ paginarLista(card); return 0; }
    if(!m.view.some(function(row){ return row.destaque; })){
      // A linha está escondida pelos filtros da lista: volta a lista para "tudo".
      var busca = card.querySelector('.list-search'); if(busca) busca.value = '';
      var sk = card.getAttribute('data-state-key');
      listMonthFilters[sk] = [];
      card.querySelectorAll('.filter-val-ms').forEach(function(w){ if(w._msInstance) w._msInstance.setSelected([], true); });
      var mesMs = card.querySelector('[data-month-filter]'); if(mesMs && mesMs._msInstance) mesMs._msInstance.setSelected([], true);
      if(listEquipePill[sk]){
        listEquipePill[sk] = '';
        card.querySelectorAll('[data-equipe-pill]').forEach(function(p){
          var on = p.getAttribute('data-equipe-pill') === '';
          p.classList.toggle('active', on); p.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
      }
      applyFilters(card);
    }
    var pos = -1;
    m.view.some(function(row, i){ if(row.destaque){ pos = i; return true; } return false; });
    if(pos >= 0) listaPagina[nome] = Math.floor(pos / LISTA_POR_PAGINA) + 1;
    paginarLista(card);
    var tr = card.querySelector('tr.linha-destaque');
    if(tr) setTimeout(function(){ tr.scrollIntoView({behavior: 'smooth', block: 'center'}); }, 60);
    return achadas;
  };
}

function cssEscapeAttr(v){ return String(v).replace(/["\\]/g, '\\$&'); }

// Usado pelo aviso de prazo (aviso-prazo.js): destaca na lista do M2 os registros do aviso.
export function mostrarRegistrosNaLista(containerId, nomeBase, itens){
  var el = document.getElementById(containerId);
  return (el && typeof el._mostrarRegistros === 'function') ? el._mostrarRegistros(nomeBase, itens) : 0;
}

// ===== módulo: js/pdf/pdf-divergencia.js =====
// ======================================================================
// pdf/pdf-divergencia.js
// PDF de divergência: calculado (painel) vs. oficial
// (módulo gerado a partir do app.js original — ver MODULOS.md)
// ======================================================================


// ---------- PDF de divergência: calculado (painel) vs. oficial (Q2-26) ----------
// Compara, mês a mês, o valor que o painel calcularia a partir dos
// dados brutos (numeradorXCalculado/denominadorXCalculado/xCalculado —
// guardados em aplicarOverrideOficial ANTES da substituição) com o
// valor oficial que efetivamente está sendo exibido (numeradorX/
// denominadorX/x, já com o override aplicado). Só entram no relatório
// os meses/indicadores em que existe dado oficial (m1Oficial/m2Oficial).
export function gerarPdfDivergenciaOficial(serieTendencia){
  var jspdfNs = window.jspdf;
  if(!jspdfNs || !jspdfNs.jsPDF){
    alert('Não foi possível carregar a biblioteca de geração de PDF (verifique a conexão com a internet) — tente novamente.');
    return;
  }
  var linhas = [], linhasM1 = [], linhasM2 = [];
  // Estatísticas de divergência por indicador — usadas no comentário
  // logo abaixo da tabela (qual indicador diverge mais vezes, a
  // divergência média de cada um, e o detalhamento de quantas dessas
  // divergências foram "para mais" — oficial acima do calculado — e
  // quantas foram "para menos"). Um mês só conta como "divergente" se a
  // diferença (oficial - calculado), já arredondada nas 2 casas
  // exibidas na tabela, for diferente de zero — assim o comentário bate
  // exatamente com o que a coluna "Diferença" mostra.
  function novoStat(){ return {meses:0, divergentes:0, somaAbs:0, paraMais:{n:0,soma:0}, paraMenos:{n:0,soma:0}, itensPareto:[]}; }
  var statM1 = novoStat();
  var statM2 = novoStat();
  function registrarDivergencia(stat, dif, mesLabel){
    if(dif==null) return;
    stat.meses++;
    stat.somaAbs += Math.abs(dif);
    // Todo mês comparado entra no Pareto, inclusive o que bateu (barra zerada).
    stat.itensPareto.push({label:mesLabel, valor:Math.abs(dif)});
    if(fmtDec(Math.abs(dif),2) === fmtDec(0,2)) return; // sem divergência (bateu na 2ª casa exibida)
    stat.divergentes++;
    if(dif > 0){ stat.paraMais.n++; stat.paraMais.soma += dif; }
    else { stat.paraMenos.n++; stat.paraMenos.soma += Math.abs(dif); }
  }
  // Mais recente primeiro, mesma ordem da tabela de Série histórica.
  // Relatório só a partir de jan/2026.
  serieTendencia.slice().reverse().filter(function(p){ return p.mes.getFullYear() >= 2026; }).forEach(function(p){
    var mesLabel = monthShortLabel(p.mes);
    // Diferença de numerador/denominador (oficial - calculado): mostra
    // ONDE está a divergência de valor (M1/M2), não só o tamanho dela.
    function fmtDif(v){ return v!=null ? (v>=0?'+':'')+fmtInt(v) : '—'; }
    if(p.m1Oficial){
      var difM1 = (p.m1!=null && p.m1Calculado!=null) ? (p.m1 - p.m1Calculado) : null;
      registrarDivergencia(statM1, difM1, mesLabel);
      var difNumM1 = (p.numeradorM1!=null && p.numeradorM1Calculado!=null) ? (p.numeradorM1 - p.numeradorM1Calculado) : null;
      var difDenM1 = (p.denominadorM1!=null && p.denominadorM1Calculado!=null) ? (p.denominadorM1 - p.denominadorM1Calculado) : null;
      linhas.push(1); linhasM1.push([
        mesLabel, 'M1',
        fmtInt(p.numeradorM1Calculado)+' / '+fmtInt(p.denominadorM1Calculado), p.m1Calculado!=null ? fmtDec(p.m1Calculado,2) : '—',
        fmtInt(p.numeradorM1)+' / '+fmtInt(p.denominadorM1), p.m1!=null ? fmtDec(p.m1,2) : '—',
        fmtDif(difNumM1), fmtDif(difDenM1),
        difM1!=null ? (difM1>=0?'+':'')+fmtDec(difM1,2) : '—'
      ]);
    }
    if(p.m2Oficial){
      var difM2 = (p.m2!=null && p.m2Calculado!=null) ? (p.m2 - p.m2Calculado) : null;
      registrarDivergencia(statM2, difM2, mesLabel);
      var difNumM2 = (p.numeradorM2!=null && p.numeradorM2Calculado!=null) ? (p.numeradorM2 - p.numeradorM2Calculado) : null;
      var difDenM2 = (p.denominadorM2!=null && p.denominadorM2Calculado!=null) ? (p.denominadorM2 - p.denominadorM2Calculado) : null;
      linhas.push(1); linhasM2.push([
        mesLabel, 'M2',
        fmtInt(p.numeradorM2Calculado)+' / '+fmtInt(p.denominadorM2Calculado), p.m2Calculado!=null ? fmtDec(p.m2Calculado,2)+'%' : '—',
        fmtInt(p.numeradorM2)+' / '+fmtInt(p.denominadorM2), p.m2!=null ? fmtDec(p.m2,2)+'%' : '—',
        fmtDif(difNumM2), fmtDif(difDenM2),
        difM2!=null ? (difM2>=0?'+':'')+fmtDec(difM2,2)+'%' : '—'
      ]);
    }
  });
  if(!linhas.length){
    alert('Não há meses de 2026 em diante com dado oficial (aba Q2-26) carregado pra esta equipe — nada pra comparar.');
    return;
  }

  var equipeLabel = estadoApp.currentEquipes.map(function(e){ return e.label; }).join(' + ');
  var doc = new jspdfNs.jsPDF({orientation:'landscape', unit:'pt', format:'a4'});
  var pageWidth = doc.internal.pageSize.getWidth();
  var pageHeight = doc.internal.pageSize.getHeight();
  var margin = 28;

  function cabecalhoPagina(titulo){
    doc.setFillColor(21,63,53);
    doc.rect(0,0,pageWidth,64,'F');
    doc.setTextColor(238,243,234);
    doc.setFont('helvetica','bold');
    doc.setFontSize(15);
    doc.text(titulo, margin, 26);
    doc.setFont('helvetica','normal');
    doc.setFontSize(10);
    doc.setTextColor(159,192,174);
    doc.text(equipeLabel, margin, 42);
    doc.setFontSize(8.5);
    doc.text('Gerado em '+new Date().toLocaleString('pt-BR'), pageWidth-margin, 26, {align:'right'});
  }

  var mediaM1 = statM1.meses ? (statM1.somaAbs/statM1.meses) : null;
  var mediaM2 = statM2.meses ? (statM2.somaAbs/statM2.meses) : null;
  // "Para mais" = oficial ACIMA do calculado; "para menos" = oficial ABAIXO. A média de cada lado usa só os
  // meses daquele lado (não conta os meses sem divergência).
  function detalheDirecao(stat, sufixo){
    var mediaMais = stat.paraMais.n ? (stat.paraMais.soma/stat.paraMais.n) : null;
    var mediaMenos = stat.paraMenos.n ? (stat.paraMenos.soma/stat.paraMenos.n) : null;
    return 'para mais: '+stat.paraMais.n+' mês(es)'+(mediaMais!=null ? ' (média +'+fmtDec(mediaMais,2)+sufixo+')' : '')
      +'; para menos: '+stat.paraMenos.n+' mês(es)'+(mediaMenos!=null ? ' (média -'+fmtDec(mediaMenos,2)+sufixo+')' : '');
  }
  function comentarioIndicador(nome, stat, media, sufixo){
    if(!stat.meses) return 'Sem meses com dado oficial para '+nome+'.';
    var t = stat.divergentes === 0
      ? nome+' bateu com o oficial em todos os '+stat.meses+' meses comparados.'
      : nome+' divergiu em '+stat.divergentes+' de '+stat.meses+' meses.';
    return t+' Divergência média (oficial - calculado, em módulo): '+(media!=null ? fmtDec(media,2)+sufixo : '—')
      +'. Detalhamento — '+detalheDirecao(stat, sufixo)+'.';
  }

  // ---- Gráfico de Pareto: uma página por indicador, com todos os meses ----
  // divergentes ordenados do maior pro menor desvio, mais a curva de %
  // acumulado (regra 80/20). Só desenha a página do indicador que teve
  // pelo menos 1 mês divergente.
  function desenharPareto(doc, opts){
    var x = opts.x, yTop = opts.y, w = opts.w, h = opts.h;
    var itens = opts.itens.slice().sort(function(a,b){ return b.valor - a.valor; });
    var total = itens.reduce(function(s,it){ return s + it.valor; }, 0);
    var n = itens.length;

    var labelH = 26;   // espaço pro rótulo do mês, abaixo do eixo
    var topPad = 16;   // espaço acima da maior barra pro rótulo do valor
    var plotY = yTop + topPad;
    var plotH = h - labelH - topPad;
    var baseY = plotY + plotH;

    var maxValor = itens[0] ? itens[0].valor : 0;
    if(maxValor <= 0) maxValor = 1;

    doc.setDrawColor(150,158,152);
    doc.setLineWidth(0.75);
    doc.line(x, plotY, x, baseY);
    doc.line(x, baseY, x+w, baseY);
    doc.line(x+w, plotY, x+w, baseY);

    doc.setFontSize(7.5);
    [0,20,40,60,80,100].forEach(function(p){
      var gy = baseY - plotH*(p/100);
      if(p===80){ doc.setDrawColor(200,120,60); doc.setLineWidth(0.9); doc.setLineDashPattern([3,2],0); }
      else { doc.setDrawColor(230,232,228); doc.setLineWidth(0.5); doc.setLineDashPattern([],0); }
      doc.line(x, gy, x+w, gy);
      doc.setLineDashPattern([],0);
      if(p===80) doc.setTextColor(200,120,60); else doc.setTextColor(150,158,152);
      doc.text(p+'%', x+w+4, gy+2);
    });

    var slot = w / n;
    var barW = Math.min(slot*0.55, 34);
    var pontos = [];
    var acumulado = 0;
    itens.forEach(function(it, i){
      var cx = x + slot*i + slot/2;
      var barH = plotH * (it.valor / maxValor);
      var by = baseY - barH;
      doc.setFillColor(opts.corBarra[0], opts.corBarra[1], opts.corBarra[2]);
      doc.rect(cx - barW/2, by, barW, barH, 'F');

      doc.setFontSize(7.6);
      doc.setTextColor(81,96,90);
      doc.text(it.label, cx, baseY + 12, {align:'center'});

      acumulado += it.valor;
      var pct = total>0 ? (acumulado/total*100) : 0;
      pontos.push({x:cx, y: baseY - plotH*(pct/100), valorLabel: opts.fmtValor(it.valor), yTopoBarra: by});
    });

    doc.setDrawColor(190,70,50);
    doc.setLineWidth(1.1);
    for(var i=0;i<pontos.length-1;i++){
      doc.line(pontos[i].x, pontos[i].y, pontos[i+1].x, pontos[i+1].y);
    }
    doc.setFillColor(190,70,50);
    pontos.forEach(function(p){ doc.circle(p.x, p.y, 1.9, 'F'); });

    // Rótulos de valor no topo de cada barra — desenhados por último pra
    // ficarem por cima da linha/marcador do acumulado (evita que o ponto
    // vermelho cubra o número quando a curva passa perto do topo da barra).
    doc.setFontSize(7.2);
    pontos.forEach(function(p){
      // "respiro" branco atrás do texto, só o suficiente pra não ficar
      // ilegível em cima da linha vermelha.
      var tw = doc.getTextWidth(p.valorLabel);
      doc.setFillColor(255,255,255);
      doc.rect(p.x - tw/2 - 1.5, p.yTopoBarra - 4 - 6.5, tw+3, 8, 'F');
      doc.setTextColor(60,70,66);
      doc.text(p.valorLabel, p.x, p.yTopoBarra - 4, {align:'center'});
    });

    return baseY;
  }

  function paginaParetoIndicador(indicadorNome, stat, corBarra, fmtValor){
    if(!stat.itensPareto.length) return;
    doc.addPage();
    doc.setFillColor(21,63,53);
    doc.rect(0,0,pageWidth,64,'F');
    doc.setTextColor(238,243,234);
    doc.setFont('helvetica','bold');
    doc.setFontSize(15);
    doc.text('Painel eMulti — Pareto de divergências ('+indicadorNome+')', margin, 26);
    doc.setFont('helvetica','normal');
    doc.setFontSize(10);
    doc.setTextColor(159,192,174);
    doc.text(equipeLabel, margin, 42);
    doc.setFontSize(8.5);
    doc.text('Gerado em '+new Date().toLocaleString('pt-BR'), pageWidth-margin, 26, {align:'right'});

    var yy = 92;
    doc.setFont('helvetica','bold');
    doc.setFontSize(11.5);
    doc.setTextColor(21,63,53);
    doc.text('Meses ordenados da maior pra menor divergência, com % acumulado (linha) e referência de 80% (regra 80/20)', margin, yy);

    desenharPareto(doc, {
      x: margin, y: yy+18, w: pageWidth-margin*2, h: pageHeight-yy-18-margin-16,
      itens: stat.itensPareto, corBarra: corBarra, fmtValor: fmtValor
    });

    doc.setFontSize(8);
    doc.setTextColor(150,158,152);
    doc.text('Página '+doc.internal.getCurrentPageInfo().pageNumber, pageWidth-margin, pageHeight-14, {align:'right'});
  }

  // Ordem do PDF: tabela M1 → Pareto M1 → tabela M2 → Pareto M2.
  var primeiraSecao = true;
  function secaoTabela(nome, descricao, corpo, stat, media, sufixo, fmtValor){
    if(!corpo.length) return;
    if(!primeiraSecao) doc.addPage();
    cabecalhoPagina(primeiraSecao ? 'Painel eMulti — Divergência: calculado × oficial' : 'Painel eMulti — Divergência: calculado × oficial ('+nome+')');
    primeiraSecao = false;
    var y = 84;
    doc.setTextColor(21,63,53);
    doc.setFont('helvetica','bold');
    doc.setFontSize(13);
    doc.text(nome+' — Calculado pelo painel × Oficial (aba Q2-26)', margin, y);
    y += 16;
    doc.setFont('helvetica','normal');
    doc.setFontSize(9);
    doc.setTextColor(81,96,90);
    doc.text(descricao+' Todas as diferenças = oficial - calculado.', margin, y);
    y += 14;
    doc.autoTable({
      startY: y,
      head: [['Mês','Indicador','Numerador/Denominador (calculado)','Valor (calculado)','Numerador/Denominador (oficial)','Valor (oficial)','Dif. numerador','Dif. denominador','Diferença']],
      body: corpo,
      theme: 'grid',
      margin: {left:margin, right:margin, bottom:34},
      styles: {font:'helvetica', fontSize:8.6, cellPadding:4, overflow:'linebreak', textColor:[19,36,31], lineColor:[220,228,214], lineWidth:0.5},
      headStyles: {fillColor:[21,63,53], textColor:255, fontStyle:'bold'},
      alternateRowStyles: {fillColor:[241,244,238]},
      didDrawPage: function(){
        doc.setFontSize(8);
        doc.setTextColor(150,158,152);
        doc.text('Página '+doc.internal.getCurrentPageInfo().pageNumber, pageWidth-margin, pageHeight-14, {align:'right'});
      }
    });
    var linhasComentario = doc.splitTextToSize(comentarioIndicador(nome, stat, media, sufixo), pageWidth-margin*2);
    var yC = doc.lastAutoTable.finalY + 22;
    if(yC + 14 + 12*linhasComentario.length > pageHeight - margin){ doc.addPage(); yC = margin + 10; }
    doc.setFont('helvetica','bold');
    doc.setFontSize(9.5);
    doc.setTextColor(21,63,53);
    doc.text('Resumo da divergência — '+nome, margin, yC);
    yC += 14;
    doc.setFont('helvetica','normal');
    doc.setFontSize(8.8);
    doc.setTextColor(81,96,90);
    doc.text(linhasComentario, margin, yC);
    paginaParetoIndicador(nome, stat, [58,120,102], fmtValor);
  }
  secaoTabela('M1', 'M1 = atendimentos por pessoa (numerador ÷ denominador).', linhasM1, statM1, mediaM1, '', function(v){ return fmtDec(v,2); });
  secaoTabela('M2', 'M2 = % de ações compartilhadas (numerador ÷ denominador × 100).', linhasM2, statM2, mediaM2, '%', function(v){ return fmtDec(v,2)+'%'; });

  var arquivo = 'divergencia_oficial__'+slugifyFileName(equipeLabel)+'__'+slugifyFileName(new Date().toLocaleDateString('pt-BR'))+'.pdf';
  doc.save(arquivo);
}

// ===== Potencial de atendimento por profissional (botão na lista "Atendimentos") =====
// Potencial = consultas que a AGENDA do profissional comporta no período (dias de atendimento × vagas por turno,
// descontando feriados, folgas e imprevistos — mesma conta da aba Agendamentos, ver window.__emultiPotencialAg).
// Atingido = atendimentos do profissional na lista Atendimentos no mesmo período.
// Ex.: agenda com 180 consultas em janeiro e 90 atendimentos feitos = 50% do potencial.
var MESES_ABREV_POT = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
var potState = null; // {api, ano}
function isoDataPot(d){ return d.getFullYear()+'-'+('0'+(d.getMonth()+1)).slice(-2)+'-'+('0'+d.getDate()).slice(-2); }
function fmtPctPot(v){ return (v === null || v === undefined) ? '—' : v.toFixed(1).replace('.',',')+'%'; }
function celulaPot(c){ return c ? c.at+' / '+c.pot : ''; }

// Monta os números de um ano: só profissionais da eMulti com atendimento naquele ano; meses de janeiro até o mês
// atual (ano corrente) ou dezembro (anos anteriores). O potencial de cada profissional só conta a partir do MÊS
// do 1º atendimento dele na base (quem entrou no meio do ano não é cobrado pelos meses anteriores), e o mês em
// andamento só conta até hoje.
function potencialAtendimentoDados(ano, api){
  var cached = estadoApp.latestSheets[suffixedName("Atendimentos")];
  if(!cached) return null;
  var iData = colIndex(cached.headers, "data_hora");
  var iProf = profissionalColIndex(cached.headers);
  if(iData < 0 || iProf < 0) return null;
  var hoje = new Date();
  var profs = {}, anos = {};
  cached.rows.forEach(function(r){
    var prof = String(r[iProf]||'').trim();
    if(!prof || !ehEmultiAgenda(prof)) return;
    var d = parseBRDate(r[iData]);
    if(!d) return;
    anos[d.getFullYear()] = true;
    var k = normalizeText(prof);
    var p = profs[k] || (profs[k] = {nome:prof, primeira:null, porMes:{}, temAno:false});
    if(!p.primeira || d < p.primeira) p.primeira = d;
    if(d.getFullYear() === ano){
      p.temAno = true;
      p.porMes[d.getMonth()] = (p.porMes[d.getMonth()]||0) + 1;
    }
  });
  var mesFim = ano < hoje.getFullYear() ? 11 : (ano === hoje.getFullYear() ? hoje.getMonth() : -1);
  var meses = [];
  for(var m=0; m<=mesFim; m++) meses.push(m);
  var totaisMes = meses.map(function(){ return {at:0, pot:0, tem:false}; });
  var lista = Object.keys(profs).map(function(k){ return profs[k]; })
    .filter(function(p){ return p.temAno; })
    .sort(function(a,b){ return a.nome.localeCompare(b.nome,'pt-BR'); })
    .map(function(p){
      var totAt = 0, totPot = 0;
      var primeiroMes = new Date(p.primeira.getFullYear(), p.primeira.getMonth(), 1);
      var cel = meses.map(function(m, idx){
        var ini = new Date(ano, m, 1), fimMes = new Date(ano, m+1, 0);
        var parcial = (ano === hoje.getFullYear() && m === hoje.getMonth());
        var deD = ini < primeiroMes ? primeiroMes : ini;
        var ateD = parcial ? hoje : fimMes;
        var deIso = isoDataPot(deD), ateIso = isoDataPot(ateD);
        if(deIso > ateIso) return null; // antes do 1º atendimento do profissional
        var pot = api.potencial(p.nome, deIso, ateIso);
        var at = p.porMes[m] || 0;
        totAt += at; totPot += pot;
        totaisMes[idx].at += at; totaisMes[idx].pot += pot; totaisMes[idx].tem = true;
        return {at:at, pot:pot, pct: pot > 0 ? at*100/pot : null, parcial:parcial};
      });
      return {nome:p.nome, desde:p.primeira, meses:cel, totAt:totAt, totPot:totPot, pct: totPot > 0 ? totAt*100/totPot : null};
    });
  var geralAt = 0, geralPot = 0;
  var linhaTotal = totaisMes.map(function(t){
    if(!t.tem) return null;
    geralAt += t.at; geralPot += t.pot;
    return {at:t.at, pot:t.pot, pct: t.pot > 0 ? t.at*100/t.pot : null};
  });
  var anosLista = Object.keys(anos).map(Number).sort(function(a,b){ return b-a; });
  if(anosLista.indexOf(ano) < 0) anosLista.unshift(ano);
  return {
    ano:ano, anos:anosLista, meses:meses, profs:lista, total:linhaTotal,
    geral:{at:geralAt, pot:geralPot, pct: geralPot > 0 ? geralAt*100/geralPot : null},
    parcialAte: (ano === hoje.getFullYear()) ? hoje : null
  };
}

function potNotasHtml(dados, api){
  var notas = [];
  notas.push('<b>Potencial</b> = consultas que a agenda do profissional comporta no mês (dias de atendimento × vagas por turno, descontando feriados, folgas e imprevistos cadastrados em Agendamentos). <b>%</b> = atendimentos realizados ÷ potencial.');
  if(dados.parcialAte) notas.push('O mês atual é parcial: potencial e atendimentos contados até '+fmtBRDate(dados.parcialAte)+'.');
  notas.push('O potencial de cada profissional conta a partir do mês do primeiro atendimento dele na base. A configuração atual da agenda (dias, vagas e regras) vale para todos os meses.');
  notas.push('Considera os atendimentos de profissionais da eMulti carregados no painel (segue o filtro de equipe do topo).');
  if(api.config !== 'servidor') notas.push('<span class="pot-aviso">Atenção: a configuração da agenda (vagas e dias de atendimento) não pôde ser lida da planilha; foi usada a deste navegador, que pode diferir da usada pelos outros usuários.</span>');
  if(api.bloqueios !== 'servidor') notas.push('<span class="pot-aviso">Atenção: não foi possível ler os feriados e folgas da planilha; foram usados só os cadastrados neste navegador, então o potencial pode estar um pouco acima do real.</span>');
  return notas.map(function(n){ return '<p>'+n+'</p>'; }).join('');
}
function potTabelaHtml(dados){
  if(!dados.profs.length) return '<p class="pot-vazio">Nenhum atendimento de profissional da eMulti encontrado em '+dados.ano+'.</p>';
  function td(c){
    if(!c) return '<td class="pot-nd">—</td>';
    return '<td'+(c.parcial ? ' class="pot-parcial" title="Mês em andamento"' : '')+'><b>'+fmtPctPot(c.pct)+'</b><small>'+c.at+' / '+c.pot+'</small></td>';
  }
  var head = '<tr><th class="pot-prof">Profissional</th>'+dados.meses.map(function(m){ return '<th>'+MESES_ABREV_POT[m]+'</th>'; }).join('')+'<th class="pot-tot">Total</th></tr>';
  var body = dados.profs.map(function(p){
    return '<tr><th class="pot-prof" scope="row">'+escapeHtml(p.nome)+'</th>'+p.meses.map(td).join('')
      +'<td class="pot-tot"><b>'+fmtPctPot(p.pct)+'</b><small>'+p.totAt+' / '+p.totPot+'</small></td></tr>';
  }).join('');
  var foot = '<tr><th class="pot-prof" scope="row">Todos os profissionais</th>'+dados.total.map(td).join('')
    +'<td class="pot-tot"><b>'+fmtPctPot(dados.geral.pct)+'</b><small>'+dados.geral.at+' / '+dados.geral.pot+'</small></td></tr>';
  return '<div class="pot-scroll"><table class="pot-table"><thead>'+head+'</thead><tbody>'+body+'</tbody><tfoot>'+foot+'</tfoot></table></div>';
}
function renderPotencialAtendimento(){
  var el = document.getElementById('potOverlay');
  if(!el || !potState) return;
  var dados = potencialAtendimentoDados(potState.ano, potState.api);
  var corpo = el.querySelector('.pot-corpo');
  var pdf = el.querySelector('[data-pot="pdf"]');
  if(!dados){
    corpo.innerHTML = '<p class="pot-vazio">Os dados de Atendimentos ainda não foram carregados no painel. Atualize os dados e tente novamente.</p>';
    if(pdf) pdf.disabled = true;
    return;
  }
  potState.dados = dados;
  var sel = el.querySelector('[data-pot="ano"]');
  sel.innerHTML = dados.anos.map(function(a){ return '<option value="'+a+'"'+(a === dados.ano ? ' selected' : '')+'>'+a+'</option>'; }).join('');
  corpo.innerHTML = potTabelaHtml(dados) + '<div class="pot-notas">'+potNotasHtml(dados, potState.api)+'</div>';
  if(pdf) pdf.disabled = !dados.profs.length;
}
function fecharPotencialAtendimento(){
  var el = document.getElementById('potOverlay');
  if(el) el.remove();
  document.removeEventListener('keydown', teclaPotencialAtendimento);
  potState = null;
}
function teclaPotencialAtendimento(e){ if(e.key === 'Escape') fecharPotencialAtendimento(); }
export function abrirPotencialAtendimento(btn){
  if(typeof window.__emultiPotencialAg !== 'function'){
    alert('O módulo de agenda ainda não carregou. Recarregue a página e tente novamente.');
    return;
  }
  fecharPotencialAtendimento();
  var el = document.createElement('div');
  el.id = 'potOverlay'; el.className = 'pot-overlay';
  el.setAttribute('role','dialog'); el.setAttribute('aria-modal','true'); el.setAttribute('aria-labelledby','potTitulo');
  el.innerHTML = '<div class="pot-card">'
    + '<button type="button" class="pot-x" data-pot="fechar" aria-label="Fechar">×</button>'
    + '<h3 id="potTitulo">Potencial de atendimento por profissional</h3>'
    + '<div class="pot-topo"><label>Ano <select data-pot="ano"></select></label>'
    + '<button type="button" class="pdf-btn" data-pot="pdf" disabled><span>Gerar PDF</span></button></div>'
    + '<div class="pot-corpo"><p class="pot-vazio">Calculando…</p></div>'
    + '</div>';
  el.addEventListener('click', function(e){
    if(e.target === el){ fecharPotencialAtendimento(); return; }
    var t = e.target.closest('[data-pot]');
    if(!t || !potState) return;
    if(t.dataset.pot === 'fechar') fecharPotencialAtendimento();
    else if(t.dataset.pot === 'pdf' && potState.dados) gerarPdfPotencial(potState.dados);
  });
  el.addEventListener('change', function(e){
    if(!potState || e.target.dataset.pot !== 'ano') return;
    potState.ano = parseInt(e.target.value, 10);
    renderPotencialAtendimento();
  });
  document.body.appendChild(el);
  document.addEventListener('keydown', teclaPotencialAtendimento);
  if(btn) btn.disabled = true;
  var anoIni = new Date().getFullYear();
  window.__emultiPotencialAg().then(function(api){
    if(btn) btn.disabled = false;
    if(!document.getElementById('potOverlay')) return;
    potState = {api:api, ano:anoIni};
    renderPotencialAtendimento();
  }).catch(function(err){
    if(btn) btn.disabled = false;
    var corpo = el.querySelector('.pot-corpo');
    if(corpo) corpo.innerHTML = '<p class="pot-vazio">Não foi possível calcular o potencial: '+escapeHtml((err && err.message) || String(err))+'</p>';
  });
}
function gerarPdfPotencial(dados){
  var jspdfNs = window.jspdf;
  if(!jspdfNs || !jspdfNs.jsPDF){
    alert('Não foi possível carregar a biblioteca de geração de PDF (verifique a conexão com a internet) — tente novamente.');
    return;
  }
  var equipeLabel = estadoApp.currentEquipes.map(function(e){ return e.label; }).join(' + ');
  var doc = new jspdfNs.jsPDF({orientation:'landscape', unit:'pt', format:'a4'});
  var pageWidth = doc.internal.pageSize.getWidth();
  var pageHeight = doc.internal.pageSize.getHeight();
  var margin = 28;
  doc.setFillColor(21,63,53);
  doc.rect(0,0,pageWidth,64,'F');
  doc.setTextColor(238,243,234);
  doc.setFont('helvetica','bold'); doc.setFontSize(15);
  doc.text('Painel eMulti — Indicadores M1 e M2', margin, 26);
  doc.setFont('helvetica','normal'); doc.setFontSize(10);
  doc.setTextColor(159,192,174);
  doc.text(equipeLabel, margin, 42);
  doc.setFontSize(8.5);
  doc.text('Gerado em '+new Date().toLocaleString('pt-BR'), pageWidth-margin, 26, {align:'right'});
  var y = 84;
  doc.setTextColor(21,63,53);
  doc.setFont('helvetica','bold'); doc.setFontSize(13);
  doc.text('Potencial de atendimento por profissional — '+dados.ano, margin, y);
  y += 15;
  doc.setFont('helvetica','normal'); doc.setFontSize(8.5);
  doc.setTextColor(81,96,90);
  var explic = 'Potencial = consultas que a agenda do profissional comporta no mês (dias de atendimento × vagas por turno, sem feriados, folgas e imprevistos). % = atendimentos realizados ÷ potencial. Cada célula mostra % e "atendidos / potencial".'
    + (dados.parcialAte ? ' Mês atual parcial: até '+fmtBRDate(dados.parcialAte)+'.' : '')
    + ' O potencial de cada profissional conta a partir do mês do primeiro atendimento dele na base.';
  var linhas = doc.splitTextToSize(explic, pageWidth-margin*2);
  doc.text(linhas, margin, y);
  y += 11*linhas.length;
  function txt(c){ return c ? fmtPctPot(c.pct)+'\n'+c.at+' / '+c.pot : '—'; }
  var head = [['Profissional'].concat(dados.meses.map(function(m){ return MESES_ABREV_POT[m]; })).concat(['Total'])];
  var body = dados.profs.map(function(p){
    return [p.nome].concat(p.meses.map(txt)).concat([fmtPctPot(p.pct)+'\n'+p.totAt+' / '+p.totPot]);
  });
  body.push(['Todos os profissionais'].concat(dados.total.map(txt)).concat([fmtPctPot(dados.geral.pct)+'\n'+dados.geral.at+' / '+dados.geral.pot]));
  var colStyles = {0:{halign:'left', cellWidth:120, fontStyle:'bold'}};
  doc.autoTable({
    startY: y+6, head: head, body: body, theme:'grid',
    columnStyles: colStyles,
    margin: {left:margin, right:margin, bottom:34},
    styles: {font:'helvetica', fontSize: dados.meses.length > 9 ? 7.4 : 8.4, cellPadding:4, overflow:'linebreak', halign:'center', valign:'middle', textColor:[19,36,31], lineColor:[220,228,214], lineWidth:0.5},
    headStyles: {fillColor:[21,63,53], textColor:255, fontStyle:'bold', halign:'center', valign:'middle'},
    alternateRowStyles: {fillColor:[241,244,238]},
    didParseCell: function(d){
      var ult = d.row.index === body.length-1 && d.section === 'body';
      if(ult){ d.cell.styles.fontStyle = 'bold'; d.cell.styles.fillColor = [226,236,228]; }
      if(d.section === 'body' && d.column.index === head[0].length-1) d.cell.styles.fontStyle = 'bold';
    },
    didDrawPage: function(){
      doc.setFontSize(8); doc.setTextColor(150,158,152);
      doc.text('Página '+doc.internal.getCurrentPageInfo().pageNumber, pageWidth-margin, pageHeight-14, {align:'right'});
    }
  });
  doc.save('potencial-atendimento__'+dados.ano+'__'+slugifyFileName(equipeLabel)+'__'+slugifyFileName(new Date().toLocaleDateString('pt-BR'))+'.pdf');
}
