// ======================================================================
// risco-faixa-pdf.js
// PDF do card "Risco de queda de faixa" (M1 e M2).
// Recebe o MESMO resultado de simularRiscoFaixa (risco-faixa.js) que
// monta o card na tela — cenários, composição do denominador (M2),
// sugestões fixas (com o negrito do card) e, se já geradas, as sugestões
// por IA — e desenha um relatório de 1 página A4 (retrato), com a mesma
// identidade dos outros PDFs do painel (faixa verde-escura no topo).
// Carregado sob demanda (import dinâmico) ao clicar em "Gerar PDF".
// ======================================================================

import { estadoApp, EQUIPES } from './nucleo.js';

var RODAPE = 'Secretaria Municipal de Saúde de Varjota - Desenvolvido por Alidemberg Araújo - Coordenador do e-SUS Municipal';

// ---------- Paleta (mesma do painel) ----------
var C = {
  verde: [21, 63, 53], verdeTxt: [238, 243, 234], verdeSuave: [159, 192, 174],
  tinta: [19, 36, 31], texto: [52, 64, 58], suave: [110, 120, 114],
  linha: [224, 228, 220], fundo: [246, 248, 244], branco: [255, 255, 255],
  ambar: [138, 90, 18], ambarCor: [217, 150, 40], ambarFundo: [255, 247, 232], ambarBorda: [240, 217, 168],
  seguro: [47, 111, 94]
};
var NOTA_FAIXAS = {
  m1: 'Faixas do M1: Ótimo acima de 3 · Bom acima de 2 até 3 · Suficiente acima de 1 até 2 · Regular até 1 (NT nº 43/2026-CGIAD/DEAPS/SAPS/MS).',
  m2: 'Faixas do M2: Ótimo acima de 5% · Bom acima de 2,5% até 5% · Suficiente acima de 1% até 2,5% · Regular até 1% (NT nº 44/2026-CGIAD/DEAPS/SAPS/MS).'
};
var NOME_IND = {
  m1: 'Média de atendimentos por pessoa pela eMulti na APS',
  m2: 'Ações interprofissionais realizadas pela eMulti na APS'
};

function fmtInt(v){ return Number(v).toLocaleString('pt-BR'); }
function fmtDec(v, d){ return Number(v).toLocaleString('pt-BR', {minimumFractionDigits: d, maximumFractionDigits: d}); }
function hexRgb(h){
  h = String(h || '#9AA69E').replace('#', '');
  return [parseInt(h.substr(0, 2), 16), parseInt(h.substr(2, 2), 16), parseInt(h.substr(4, 2), 16)];
}
function clarear(c, t){ return c.map(function(x){ return Math.round(x + (255 - x) * t); }); }
function slug(s){
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60);
}
function decodificar(s){
  return String(s).replace(/&nbsp;/g, ' ').replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
}

// Rótulo da seleção atual do topo (equipes + unidades), como nos outros PDFs.
function rotuloEquipe(){
  var eqs = estadoApp.currentEquipes || [];
  var txt = (EQUIPES && eqs.length === EQUIPES.length) ? 'Todas as equipes' : eqs.map(function(e){ return e.label; }).join(' + ');
  var uns = estadoApp.currentUnidades || [];
  if(uns.length) txt += ' · ' + uns.join(', ');
  return txt || 'Todas as equipes';
}
function rotuloPeriodo(){
  var el = typeof document !== 'undefined' && document.getElementById('topPeriodo');
  var t = el ? el.textContent.replace(/^\s*Per[ií]odo:\s*/i, '').trim() : '';
  return t || 'Janela atual de 4 meses';
}

// ---------------------------------------------------------------------
// Texto rico: interpreta <b>, <strong>, <i>, <em> (e **negrito** da IA),
// quebra as linhas medindo cada palavra na fonte certa e desenha.
// ---------------------------------------------------------------------
function tokens(html){
  html = String(html).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/<br\s*\/?>/gi, ' ');
  var out = [], b = false, it = false, m;
  var re = /<(\/?)(b|strong|i|em)\b[^>]*>|<[^>]*>|([^<]+)/gi;
  while((m = re.exec(html))){
    if(m[2]){
      var on = !m[1], tag = m[2].toLowerCase();
      if(tag === 'b' || tag === 'strong') b = on; else it = on;
    } else if(m[3]){
      decodificar(m[3]).split(/(\s+)/).forEach(function(p){
        if(!p) return;
        if(/^\s+$/.test(p)) out.push({sp: true});
        else out.push({t: p, b: b, it: it});
      });
    }
  }
  return out;
}
function estilo(seg){ return seg.b && seg.it ? 'bolditalic' : seg.b ? 'bold' : seg.it ? 'italic' : 'normal'; }

function layoutRico(doc, html, largura, tam){
  doc.setFontSize(tam);
  var linhas = [[]], x = 0, espacoPendente = false;
  doc.setFont('helvetica', 'normal');
  var esp = doc.getTextWidth(' ');
  tokens(html).forEach(function(tk){
    if(tk.sp){ espacoPendente = true; return; }
    doc.setFont('helvetica', estilo(tk));
    var w = doc.getTextWidth(tk.t);
    var linha = linhas[linhas.length - 1];
    var dx = espacoPendente && linha.length ? esp : 0;
    if(linha.length && x + dx + w > largura){
      linhas.push([]); linha = linhas[linhas.length - 1]; x = 0; dx = 0;
    }
    linha.push({t: tk.t, b: tk.b, it: tk.it, x: x + dx});
    x += dx + w;
    espacoPendente = false;
  });
  return linhas;
}
function desenharRico(doc, linhas, x, y, tam, alturaLinha, cor, corNegrito){
  doc.setFontSize(tam);
  linhas.forEach(function(linha, i){
    linha.forEach(function(seg){
      doc.setFont('helvetica', estilo(seg));
      var c = seg.b && corNegrito ? corNegrito : cor;
      doc.setTextColor(c[0], c[1], c[2]);
      doc.text(seg.t, x + seg.x, y + i * alturaLinha);
    });
  });
}

// ---------------------------------------------------------------------
// r: resultado de simularRiscoFaixa (+ r.bands, r.unidadeValor)
// extras: { iaLista: [..] | null }
// ---------------------------------------------------------------------
export function gerarPdfRiscoFaixa(r, extras){
  var ns = window.jspdf;
  if(!ns || !ns.jsPDF){
    alert('Não foi possível carregar a biblioteca de geração de PDF (verifique a conexão com a internet) — tente novamente.');
    return;
  }
  extras = extras || {};
  var doc = new ns.jsPDF({orientation: 'portrait', unit: 'mm', format: 'a4'});
  var W = 210, H = 297, M = 14, CW = W - 2 * M, LIM = H - 17;
  var codigo = r.tipo === 'm2' ? 'M2' : 'M1';
  var suf = r.unidadeValor || '';
  var bands = r.bands || [];
  var idxFaixa = Math.max(0, bands.map(function(b){ return b.classe; }).indexOf(r.faixaAtual));
  var corFaixa = hexRgb(bands[idxFaixa] && bands[idxFaixa].color);
  var equipe = rotuloEquipe(), periodo = rotuloPeriodo();
  var geradoEm = new Date().toLocaleString('pt-BR', {dateStyle: 'short', timeStyle: 'short'});
  var titulo = 'Risco de queda de faixa — ' + codigo;
  var y = 0;

  function fill(c){ doc.setFillColor(c[0], c[1], c[2]); }
  function draw(c){ doc.setDrawColor(c[0], c[1], c[2]); }
  function ink(c){ doc.setTextColor(c[0], c[1], c[2]); }
  function font(e, t){ doc.setFont('helvetica', e); doc.setFontSize(t); }
  function truncar(t, w){
    t = String(t);
    if(doc.getTextWidth(t) <= w) return t;
    while(t.length > 1 && doc.getTextWidth(t + '...') > w) t = t.slice(0, -1);
    return t + '...';
  }
  function cabecalhoContinuacao(){
    fill(C.verde); doc.rect(0, 0, W, 13, 'F');
    fill(C.ambarCor); doc.rect(0, 13, W, 1, 'F');
    font('bold', 9); ink(C.verdeTxt); doc.text(titulo, M, 8.5);
    font('normal', 8); ink(C.verdeSuave); doc.text(truncar(equipe, 100), W - M, 8.5, {align: 'right'});
    y = 22;
  }
  function garantir(h){ if(y + h > LIM){ doc.addPage(); cabecalhoContinuacao(); } }
  function secao(txt, cor){
    garantir(14);
    txt = txt.toUpperCase();
    font('bold', 8); ink(cor || C.verde);
    doc.text(txt, M, y, {charSpace: 0.35});
    var w = doc.getTextWidth(txt) + txt.length * 0.35;
    draw(C.linha); doc.setLineWidth(0.3);
    doc.line(M + w + 3, y - 1.1, W - M, y - 1.1);
    y += 5;
  }

  // ---------- 1. Cabeçalho ----------
  fill(C.verde); doc.rect(0, 0, W, 31, 'F');
  fill(C.ambarCor); doc.rect(0, 31, W, 1.6, 'F');
  font('bold', 7.5); ink(C.verdeSuave);
  doc.text('SECRETARIA MUNICIPAL DE SAÚDE DE VARJOTA  ·  PAINEL eMULTI', M, 9.5, {charSpace: 0.4});
  font('bold', 18); ink(C.verdeTxt);
  doc.text(titulo, M, 18.8);
  font('normal', 9); ink(C.verdeSuave);
  doc.text(NOME_IND[r.tipo] + ' (últimos 4 meses)', M, 25.3);
  fill(C.ambarCor); doc.roundedRect(W - M - 22, 7, 22, 17, 3, 3, 'F');
  font('bold', 16); ink(C.branco);
  doc.text(codigo, W - M - 11, 18.1, {align: 'center'});
  y = 39;

  // ---------- 2. Identificação ----------
  var infos = [['Equipe / Unidade', equipe], ['Período (janela de 4 meses)', periodo], ['Gerado em', geradoEm]];
  var iw = (CW - 8) / 3;
  infos.forEach(function(inf, i){
    var x = M + i * (iw + 4);
    fill(C.fundo); draw(C.linha); doc.setLineWidth(0.25);
    doc.roundedRect(x, y, iw, 15, 2, 2, 'FD');
    font('bold', 6.5); ink(C.suave);
    doc.text(inf[0].toUpperCase(), x + 4, y + 5.5, {charSpace: 0.3});
    font('bold', 9); ink(C.tinta);
    doc.text(truncar(inf[1], iw - 8), x + 4, y + 11.2);
  });
  y += 19;

  // ---------- 3. Destaque principal ----------
  var hh = 35;
  fill(C.ambarFundo); draw(C.ambarBorda); doc.setLineWidth(0.4);
  doc.roundedRect(M, y, CW, hh, 3, 3, 'FD');
  font('bold', 32); ink(corFaixa);
  var vTxt = fmtDec(r.valor, 2);
  doc.text(vTxt, M + 7, y + 17);
  if(suf){ var vw = doc.getTextWidth(vTxt); font('bold', 16); doc.text(suf, M + 7 + vw + 1, y + 17); }
  font('bold', 7.5);
  var ft = 'FAIXA ' + String(r.faixaAtual).toUpperCase();
  var pw = doc.getTextWidth(ft) + ft.length * 0.3 + 8;
  fill(corFaixa); doc.roundedRect(M + 7, y + 22, pw, 6.5, 3.2, 3.2, 'F');
  ink(C.branco); doc.text(ft, M + 11, y + 26.4, {charSpace: 0.3});
  font('normal', 7); ink(C.suave);
  doc.text('Valor atual do ' + codigo, M + 7, y + 31.5);
  draw(C.ambarBorda); doc.setLineWidth(0.3); doc.line(M + 54, y + 7, M + 54, y + hh - 7);
  var unMargem = suf ? ' p.p.' : '';
  font('bold', 10.5); ink(C.ambar);
  doc.text('Margem de apenas ' + fmtDec(r.margem, 2) + unMargem + ' até o limite', M + 60, y + 10);
  var msg = 'Valor atual <b>' + fmtDec(r.valor, 2) + suf + '</b> (' + r.faixaAtual + ') está só <b>' + fmtDec(r.margem, 2) + suf
    + '</b> acima do limite (&gt; ' + fmtDec(r.limite, 2) + suf + '). Se cair, a faixa passa a <b>' + r.faixaAbaixo + '</b>.';
  desenharRico(doc, layoutRico(doc, msg, 74, 8.8), M + 60, y + 16.5, 8.8, 4.3, C.texto, C.tinta);
  var sx = M + 140;
  draw(C.ambarBorda); doc.line(sx - 4, y + 7, sx - 4, y + hh - 7);
  var rotNum = r.tipo === 'm2' ? 'Ações compartilhadas' : 'Atendimentos';
  var rotDen = r.tipo === 'm2' ? 'Total de ações' : 'Pessoas atendidas';
  [[rotNum, r.num], [rotDen, r.den]].forEach(function(p, i){
    var yy = y + 9.5 + i * 13.5;
    font('bold', 6.3); ink(C.suave);
    doc.text(p[0].toUpperCase(), sx, yy, {charSpace: 0.25});
    font('bold', 14); ink(C.tinta);
    doc.text(fmtInt(p[1]), sx, yy + 7);
  });
  y += hh + 7;

  // ---------- 4. Régua das faixas ----------
  if(bands.length){
    secao('Posição na escala de faixas');
    var max = Math.max(bands[bands.length - 1].to || 0, r.valor * 1.1);
    var bx = M, bw = CW, by = y + 9, bh = 8.5;
    var px = function(v){ return bx + (Math.min(v, max) / max) * bw; };
    bands.forEach(function(b, i){
      var x0 = px(b.from), x1 = i === bands.length - 1 ? bx + bw : px(b.to), w = x1 - x0;
      var cor = hexRgb(b.color), atual = i === idxFaixa;
      fill(atual ? cor : clarear(cor, 0.78));
      if(i === 0){ doc.roundedRect(x0, by, w, bh, 2, 2, 'F'); doc.rect(x0 + w - 3, by, 3, bh, 'F'); }
      else if(i === bands.length - 1){ doc.roundedRect(x0, by, w, bh, 2, 2, 'F'); doc.rect(x0, by, 3, bh, 'F'); }
      else doc.rect(x0, by, w, bh, 'F');
      font('bold', 7.5); ink(atual ? C.branco : cor.map(function(c){ return Math.round(c * 0.72); }));
      if(doc.getTextWidth(b.classe) + 3 < w) doc.text(b.classe, x0 + w / 2, by + 5.6, {align: 'center'});
    });
    draw(C.branco); doc.setLineWidth(0.6);
    bands.slice(1).forEach(function(b){ doc.line(px(b.from), by, px(b.from), by + bh); });
    bands.forEach(function(b){
      var x = px(b.from), ehLim = Math.abs(b.from - r.limite) < 1e-9;
      draw(ehLim ? C.ambar : C.suave); doc.setLineWidth(ehLim ? 0.5 : 0.25);
      doc.line(x, by + bh + 0.8, x, by + bh + 2.6);
      font(ehLim ? 'bold' : 'normal', 7); ink(ehLim ? C.ambar : C.suave);
      var t = (ehLim ? 'limite ' : '') + fmtDec(b.from, 2) + suf;
      doc.text(t, Math.max(bx + doc.getTextWidth(t) / 2, x), by + bh + 6, {align: 'center'});
    });
    var xv = px(r.valor);
    font('bold', 7.5);
    var mt = 'Atual ' + fmtDec(r.valor, 2) + suf, mtw = doc.getTextWidth(mt) + 6;
    var bxl = Math.min(Math.max(xv - mtw / 2, bx), bx + bw - mtw);
    fill(C.tinta); doc.roundedRect(bxl, by - 9.5, mtw, 6, 1.5, 1.5, 'F');
    doc.triangle(xv - 1.6, by - 3.6, xv + 1.6, by - 3.6, xv, by - 1.2, 'F');
    ink(C.branco); doc.text(mt, bxl + mtw / 2, by - 5.4, {align: 'center'});
    draw(C.tinta); doc.setLineWidth(0.7); doc.line(xv, by - 0.5, xv, by + bh + 0.5);
    y = by + bh + 11;
  }

  // ---------- 5. O que derrubaria a faixa ----------
  if(r.cenarios && r.cenarios.length){
    secao('O que derrubaria a faixa (mantido o resto constante)', C.ambar);
    var n = r.cenarios.length, gap = 5, cw = (CW - gap * (n - 1)) / n;
    var desc = r.cenarios.map(function(c){ font('normal', 8.3); return doc.splitTextToSize(c.rotulo, cw - 13); });
    var ch = Math.max.apply(null, desc.map(function(d){ return 18 + d.length * 3.7; }));
    garantir(ch + 2);
    r.cenarios.forEach(function(c, i){
      var x = M + i * (cw + gap);
      fill(C.branco); draw(C.ambarBorda); doc.setLineWidth(0.35);
      doc.roundedRect(x, y, cw, ch, 2.5, 2.5, 'FD');
      fill(C.ambarCor); doc.rect(x, y + 3, 1.4, ch - 6, 'F');
      if(c.n != null){
        font('bold', 21); ink(C.ambar);
        var nt = fmtInt(c.n); doc.text(nt, x + 7, y + 11.5);
        var nw = doc.getTextWidth(nt);
        font('bold', 9.5); ink(C.tinta); doc.text(c.unidade, x + 7 + nw + 2.5, y + 11.5);
        if(c.pctBase != null){
          font('normal', 7.2); ink(C.suave);
          doc.text(fmtDec(c.pctBase * 100, 1) + '% da base atual', x + cw - 5, y + 11.5, {align: 'right'});
        }
      } else {
        font('bold', 11); ink(C.seguro); doc.text('Não derruba a faixa', x + 7, y + 11.5);
      }
      font('normal', 8.3); ink(C.texto);
      doc.text(desc[i], x + 7, y + 17.5, {lineHeightFactor: 1.25});
    });
    y += ch + 7;
  }

  // ---------- 6. Composição do denominador (M2) ----------
  if(r.composicao && r.composicao.length){
    secao('Já pesam no denominador sem entrar no numerador', C.ambar);
    r.composicao.forEach(function(c, i){
      garantir(7.5);
      if(i % 2 === 0){ fill(C.fundo); doc.rect(M, y, CW, 7, 'F'); }
      font('normal', 8.6); ink(C.texto); doc.text(c.rotulo, M + 3, y + 4.7);
      font('bold', 8.6); ink(C.tinta);
      var tv = fmtInt(c.n);
      font('normal', 7.4); var tp = '  (' + fmtDec(c.pctBase * 100, 1) + '% do denominador)'; var wp = doc.getTextWidth(tp);
      ink(C.suave); doc.text(tp, M + CW - 3, y + 4.7, {align: 'right'});
      font('bold', 8.6); ink(C.tinta); doc.text(tv, M + CW - 3 - wp, y + 4.7, {align: 'right'});
      y += 7;
    });
    y += 6;
  }

  // ---------- 7. Como evitar ----------
  function listaNumerada(itens, corNum, corFundoNum){
    var LW = CW - 16, T = 8.7, LH = 4.15;
    itens.forEach(function(html, i){
      var linhas = layoutRico(doc, html, LW, T);
      var h = linhas.length * LH + 5;
      garantir(h + 1);
      fill(corFundoNum); doc.circle(M + 4.5, y + 3.2, 3, 'F');
      font('bold', 8); ink(corNum); doc.text(String(i + 1), M + 4.5, y + 4.3, {align: 'center'});
      desenharRico(doc, linhas, M + 11, y + 4.3, T, LH, C.texto, C.tinta);
      y += h;
      if(i < itens.length - 1){ draw(C.linha); doc.setLineWidth(0.25); doc.line(M + 11, y - 1.6, M + CW, y - 1.6); }
    });
  }
  if(r.sugestoes && r.sugestoes.length){
    secao('Como evitar', C.ambar);
    listaNumerada(r.sugestoes, C.branco, C.ambarCor);
    y += 4;
  }

  // ---------- 8. Sugestões por IA (se já geradas na tela) ----------
  if(extras.iaLista && extras.iaLista.length){
    secao('Sugestões geradas por IA', C.verde);
    listaNumerada(extras.iaLista.map(function(s){
      return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }), C.branco, C.verde);
    font('italic', 7.3); ink(C.suave);
    garantir(5);
    doc.text('Geradas por IA a partir dos números do painel. Revise antes de aplicar.', M + 11, y + 0.5);
    y += 6;
  }

  // ---------- 9. Nota metodológica ----------
  font('italic', 7);
  var nota = doc.splitTextToSize('Simulação aproximada sobre a janela atual de 4 meses, mantido o resto constante; o painel não mede tudo que o cálculo oficial considera (ver Notas metodológicas). ' + NOTA_FAIXAS[r.tipo], CW - 10);
  var nh = nota.length * 3.2 + 4.5;
  garantir(nh + 1);
  y += 1;
  fill(C.fundo); doc.roundedRect(M, y, CW, nh, 2, 2, 'F');
  ink(C.suave); doc.text(nota, M + 4, y + 4.3, {lineHeightFactor: 1.25});

  // ---------- 10. Rodapé ----------
  var total = doc.internal.getNumberOfPages();
  for(var p = 1; p <= total; p++){
    doc.setPage(p);
    draw(C.linha); doc.setLineWidth(0.3); doc.line(M, H - 13, W - M, H - 13);
    font('normal', 6.8); ink(C.suave); doc.text(RODAPE, M, H - 8.5);
    font('bold', 6.8); doc.text('Página ' + p + ' de ' + total, W - M, H - 8.5, {align: 'right'});
  }

  var hoje = new Date().toLocaleDateString('pt-BR').replace(/\//g, '-');
  doc.save('Risco_queda_faixa_' + codigo + '__' + (slug(equipe) || 'Todas') + '__' + hoje + '.pdf');
}
