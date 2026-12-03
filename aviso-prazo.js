// ======================================================================
// aviso-prazo.js
// Aviso ao abrir o painel: ações do M2 que hoje contam como ESPECÍFICAS
// e ainda estão dentro do prazo de 24 h para correção no PEC.
// ======================================================================
import { registrosCorrigiveisNoPrazo, PRAZO_CORRECAO_HORAS, focarLinhasLista } from './listas.js';

var ID = 'avisoPrazoRegistro';
var MAX_LINHAS = 6;

function esc(s){ return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

function assinatura(itens){
  return itens.map(function(i){ return i.fonte + '|' + i.data + '|' + i.tipo + '|' + i.resp; }).sort().join('~');
}
function lerDispensado(){ try{ return sessionStorage.getItem(ID + ':dispensado') || ''; }catch(e){ return ''; } }
function gravarDispensado(v){ try{ sessionStorage.setItem(ID + ':dispensado', v); }catch(e){} }

function textoPrazo(sit){
  if(sit.exato){
    var h = Math.floor(sit.restantes), m = Math.round((sit.restantes - h) * 60);
    return 'restam cerca de ' + h + ' h' + (m ? ' ' + m + ' min' : '');
  }
  return sit.rotulo;
}

// opcoes.m2EmRisco: true quando o bloco "Risco de queda de faixa" do M2 está visível.
export function avisoPrazoRegistro(opcoes){
  opcoes = opcoes || {};
  var antigo = document.getElementById(ID);
  var itens;
  try{ itens = registrosCorrigiveisNoPrazo(new Date()); }catch(e){ itens = []; }
  if(!itens.length){ if(antigo) antigo.remove(); return; }
  var sig = assinatura(itens);
  if(lerDispensado() === sig){ if(antigo) antigo.remove(); return; }

  var linhas = itens.slice(0, MAX_LINHAS).map(function(i, n){
    return '<li><button type="button" class="ap-item" data-ap-item="' + n + '" title="Mostrar esta linha na lista do M2"><b>' + esc(i.fonte) + '</b>' + (i.tipo ? ' · ' + esc(i.tipo) : '') + (i.resp ? ' · ' + esc(i.resp) : '')
      + ' <span class="ap-quando">(' + esc(i.data) + ' — ' + esc(textoPrazo(i.sit)) + ')</span><br><span class="ap-motivo">' + esc(i.motivo) + '</span>'
      + '<span class="ap-apontar">Apontar na lista ›</span></button></li>';
  }).join('');
  var mais = itens.length > MAX_LINHAS ? '<p class="ap-mais">+ ' + (itens.length - MAX_LINHAS) + ' registro(s) na lista do M2.</p>' : '';
  var html = '<div class="ap-head"><span class="ap-icon">⏰</span><div class="ap-titulo">'
    + itens.length + (itens.length === 1 ? ' registro ainda pode' : ' registros ainda podem') + ' ser corrigido' + (itens.length === 1 ? '' : 's') + ' no PEC (prazo de ' + PRAZO_CORRECAO_HORAS + ' h)</div>'
    + '<button type="button" class="ap-fechar" aria-label="Fechar aviso">×</button></div>'
    + '<p class="ap-sub">Hoje contam como ações <b>específicas</b> no M2' + (opcoes.m2EmRisco ? ' — e o M2 está em <b>risco de queda de faixa</b>' : '') + '. Se houve outro profissional, corrija agora.</p>'
    + '<ul class="ap-lista">' + linhas + '</ul>' + mais
    + '<div class="ap-acoes"><button type="button" class="ap-ver">' + (itens.length === 1 ? 'Ver a linha no M2' : 'Ver no M2') + '</button></div>'
    + '<p class="ap-foot">Atendimentos individuais não entram nesta checagem. A data vem da planilha: se ela atualizar com atraso, o aviso também chega com atraso.</p>';

  var box = antigo || document.createElement('div');
  box.id = ID; box.className = 'aviso-prazo'; box.setAttribute('role', 'alert');
  box.innerHTML = html;
  if(!antigo) document.body.appendChild(box);
  box.querySelector('.ap-fechar').addEventListener('click', function(){ gravarDispensado(sig); box.remove(); });
  // Vai para a aba M2, abre a lista da atividade (Resumo Atividade Coletiva / Resumo Reuniões)
  // e destaca a(s) linha(s). O aviso sai da frente, mas volta na próxima atualização se nada mudar.
  function irPara(sel){
    var aba = document.querySelector('.tab[data-tab="m2"]');
    if(aba) aba.click();
    setTimeout(function(){
      var lista = sel[0] && sel[0].lista;
      var linhas = sel.filter(function(i){ return i.lista === lista; }).map(function(i){ return i.row; });
      var ok = false;
      try{ ok = !!lista && focarLinhasLista('listsM2', lista, linhas); }catch(e){ console.warn('[aviso prazo] foco', e); }
      if(ok) box.remove();
      else {
        var alvo = document.getElementById('listsM2');
        if(alvo) alvo.scrollIntoView({behavior: 'smooth', block: 'start'});
      }
    }, 80);
  }
  box.querySelector('.ap-ver').addEventListener('click', function(){ irPara(itens); });
  box.querySelectorAll('[data-ap-item]').forEach(function(b){
    b.addEventListener('click', function(){ irPara([itens[+b.getAttribute('data-ap-item')]]); });
  });
}
