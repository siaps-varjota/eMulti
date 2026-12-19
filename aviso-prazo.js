// ======================================================================
// aviso-prazo.js
// Aviso ao abrir o painel: ações do M2 que hoje contam como ESPECÍFICAS
// e ainda estão dentro do prazo de 24 h para correção no PEC.
// ======================================================================
import { registrosCorrigiveisNoPrazo, PRAZO_CORRECAO_HORAS, mostrarRegistrosNaLista } from './listas.js';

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

  var varios = itens.length > 1;
  var linhas = itens.slice(0, MAX_LINHAS).map(function(i, n){
    return '<li><b>' + esc(i.fonte) + '</b>' + (i.tipo ? ' · ' + esc(i.tipo) : '') + (i.resp ? ' · ' + esc(i.resp) : '')
      + ' <span class="ap-quando">(' + esc(i.data) + ' — ' + esc(textoPrazo(i.sit)) + ')</span><br><span class="ap-motivo">' + esc(i.motivo) + '</span>'
      + (varios ? ' <button type="button" class="ap-ver-item" data-ap-item="' + n + '">Ver esta linha</button>' : '') + '</li>';
  }).join('');
  var mais = itens.length > MAX_LINHAS ? '<p class="ap-mais">+ ' + (itens.length - MAX_LINHAS) + ' registro(s) na lista do M2.</p>' : '';
  var html = '<div class="ap-head"><span class="ap-icon">⏰</span><div class="ap-titulo">'
    + itens.length + (itens.length === 1 ? ' registro ainda pode' : ' registros ainda podem') + ' ser corrigido' + (itens.length === 1 ? '' : 's') + ' no PEC (prazo de ' + PRAZO_CORRECAO_HORAS + ' h)</div>'
    + '<button type="button" class="ap-fechar" aria-label="Fechar aviso">×</button></div>'
    + '<p class="ap-sub">Hoje contam como ações <b>específicas</b> no M2' + (opcoes.m2EmRisco ? ' — e o M2 está em <b>risco de queda de faixa</b>' : '') + '. Se houve outro profissional, corrija agora.</p>'
    + '<ul class="ap-lista">' + linhas + '</ul>' + mais
    + '<div class="ap-acoes"><button type="button" class="ap-ver">Ver no M2</button></div>'
    + '<p class="ap-foot">Atendimentos individuais não entram nesta checagem. A data vem da planilha: se ela atualizar com atraso, o aviso também chega com atraso.</p>';

  var box = antigo || document.createElement('div');
  box.id = ID; box.className = 'aviso-prazo'; box.setAttribute('role', 'alert');
  box.innerHTML = html;
  if(!antigo) document.body.appendChild(box);
  box.querySelector('.ap-fechar').addEventListener('click', function(){ gravarDispensado(sig); box.remove(); });
  // Abre o M2, mostra a lista do registro (Resumo Atividade Coletiva / Resumo Reuniões) e circula a linha.
  // O aviso sai da frente (sem marcar como dispensado: volta ao recarregar enquanto houver prazo).
  function verNoM2(selecionados){
    var aba = document.querySelector('.tab[data-tab="m2"]');
    if(aba) aba.click();
    var lista = selecionados[0].lista;
    var achou = 0;
    try{ achou = mostrarRegistrosNaLista('listsM2', lista, selecionados.filter(function(i){ return i.lista === lista; })); }catch(e){ achou = 0; }
    if(!achou){
      var alvo = document.getElementById('listsM2');
      if(alvo) alvo.scrollIntoView({behavior: 'smooth', block: 'start'});
    }
    box.remove();
  }
  box.querySelector('.ap-ver').addEventListener('click', function(){ verNoM2(itens); });
  box.querySelectorAll('[data-ap-item]').forEach(function(b){
    b.addEventListener('click', function(){ verNoM2([itens[parseInt(b.getAttribute('data-ap-item'), 10)]]); });
  });
}
