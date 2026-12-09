// ─────────────────────────────────────────────────────────────────────────────
// dicas-guia.js — Dicas de uso por aba do Painel eMulti
// (mesmo modelo da Central de Pendências / Indicadores de Saúde)
//
// Cada aba tem uma lista de dicas em ordem de PRIORIDADE (a 1ª é a mais
// importante). Ao abrir a aba aparece uma dica no canto da tela; ao fechar,
// na próxima vez que a aba for aberta aparece a seguinte, em rodízio (fica
// salvo neste navegador). O botão com a lâmpada reabre a dica.
//
// Quando a dica tem "acao", aparece um botão que faz o passo sugerido:
//   aba:        abre outra aba do painel (valor de data-tab)
//   abrir:      lista de <details> para abrir (ex.: "Ações e filtros avançados")
//   clicar:     seletor de um botão para clicar
//   jaFeito:    seletor que, se existir, indica que o passo já está feito
//               (não clica de novo; só rola até o lugar)
//   rolar:      seletor do bloco para onde rolar a tela
//   rolarTexto: { dentro, texto } rola até o título (h3/h4) com esse texto
//   lista:      { dentro, nome } seleciona a lista em "Listas relacionadas"
//               (M1/M2) e rola até ela
//   destacar:   seletor de um item dentro da lista para realçar (opcional)
//
// Para editar o texto das dicas, basta mexer na lista DICAS_POR_ABA abaixo.
// ─────────────────────────────────────────────────────────────────────────────
(function () {
  'use strict';

  var DICAS_POR_ABA = {
    // ── Visão geral ──
    geral: [
      {
        titulo: 'Comece pela sua equipe',
        texto: 'Escolha "Equipe", "Ano" e "Quadrimestre" no topo para ver o M1 e o M2 da sua equipe no período avaliado.'
      },
      {
        titulo: 'Faixas dos indicadores',
        texto: 'M1 é Ótimo acima de 3 atendimentos por pessoa. M2 é Ótimo acima de 5% de ações compartilhadas.'
      },
      {
        titulo: 'Meta do quadrimestre',
        texto: 'Os cartões "Meta do quadrimestre" mostram quanto falta para cada faixa. Use como meta da equipe para o mês.',
        acao: { rotulo: 'Ver metas', rolar: '#metaQuadRow' }
      },
      {
        titulo: 'Média ou mês',
        texto: 'Sem mês marcado, o painel mostra a média do quadrimestre. Marque "Mês (opcional)" para ver um mês só.'
      },
      {
        titulo: 'Entenda a variação',
        texto: 'Em "Composição do cálculo", veja se o M1 caiu por menos atendimentos ou por mais pessoas novas no denominador.',
        acao: { rotulo: 'Ver composição', rolar: '#compRow' }
      }
    ],

    // ── M1 - Média de Atendimentos ──
    m1: [
      {
        titulo: 'Retorno sobe o M1',
        texto: 'M1 = atendimentos ÷ pessoas. Trazer de volta quem já foi atendido sobe mais o resultado do que atender alguém uma única vez.'
      },
      {
        titulo: 'Busca-Ativa',
        texto: 'A lista "Busca-Ativa" traz quem está de 31 a 120 dias sem atendimento. São as primeiras pessoas a reagendar.',
        acao: { rotulo: 'Abrir Busca-Ativa', lista: { dentro: '#listsM1', nome: 'Busca-Ativa' } }
      },
      {
        titulo: 'Pessoas atendidas',
        texto: 'A lista "Pessoas atendidas" junta atendimentos e participações de cada pessoa. Confira a coluna "Pendências" (ex.: óbito).',
        acao: { rotulo: 'Abrir Pessoas atendidas', lista: { dentro: '#listsM1', nome: 'Pessoas atendidas' } }
      },
      {
        titulo: 'Coletivas contam',
        texto: 'Cada participante de atividade coletiva com CPF ou CNS conta no M1. Registre todos individualmente no PEC.'
      },
      {
        titulo: 'Registro que não conta',
        texto: 'Atendimento sem CPF/CNS válido, com CBO não habilitado ou deixado em rascunho fica fora do cálculo.'
      },
      {
        titulo: 'Potencial de atendimento',
        texto: 'Na lista "Atendimentos", o botão "Potencial de atendimento" compara o que cada agenda comporta com o que foi atendido.',
        acao: { rotulo: 'Abrir Atendimentos', lista: { dentro: '#listsM1', nome: 'Atendimentos' }, destacar: '[data-potencial-btn]' }
      }
    ],

    // ── M2 - Ações compartilhadas ──
    m2: [
      {
        titulo: 'Faixas do M2',
        texto: 'Ótimo acima de 5%, Bom acima de 2,5%. Poucas ações compartilhadas a mais por mês já mudam a faixa.'
      },
      {
        titulo: 'Registre o 2º profissional',
        texto: 'Só conta como compartilhada com 2 ou mais profissionais de CNS diferentes no mesmo registro (profissional secundário no PEC).'
      },
      {
        titulo: 'Reunião só com tema PTS',
        texto: 'Reunião (01, 02 e 03) só entra no M2 com o tema Discussão de Caso / PTS (05). Confira em "Resumo Reuniões".',
        acao: { rotulo: 'Abrir Resumo Reuniões', lista: { dentro: '#listsM2', nome: 'Resumo Reuniões' } }
      },
      {
        titulo: 'Coletivas compartilhadas',
        texto: '"Resumo Atividade Coletiva" mostra quais atividades tiveram 2 ou mais profissionais registrados.',
        acao: { rotulo: 'Abrir Resumo Atividade Coletiva', lista: { dentro: '#listsM2', nome: 'Resumo Atividade Coletiva' } }
      },
      {
        titulo: 'Compartilhamento do Cuidado',
        texto: 'Responder solicitações no módulo Compartilhamento do Cuidado do PEC também conta para o M2.'
      }
    ],

    // ── Frequência e Retorno ──
    analises: [
      {
        titulo: 'Quem pode abandonar',
        texto: 'Comece por "Pacientes em risco de abandono": quem tem menos dias restantes deve ser contatado primeiro.',
        acao: { rotulo: 'Ver lista de risco', rolar: '#analisesRisco' }
      },
      {
        titulo: 'Filtros desta aba',
        texto: 'Esta aba tem Quadrimestre e Equipe próprios, independentes do filtro do topo. Sem quadrimestre, usa todo o histórico.'
      },
      {
        titulo: 'Funil de abandono',
        texto: 'O funil mostra em qual consulta as pessoas deixam de voltar. É nesse ponto que o reagendamento rende mais.',
        acao: { rotulo: 'Ver funil', rolar: '#analisesFunil' }
      },
      {
        titulo: 'Intervalo entre consultas',
        texto: 'Compare os profissionais no tempo até a 2ª e a 3ª consulta: intervalo longo segura o M1 para baixo.',
        acao: { rotulo: 'Ver gráfico', rolar: '#analisesCompProf' }
      },
      {
        titulo: 'Dias mais fracos',
        texto: '"Atendimentos por dia da semana" mostra os dias com menos atendimento: bons para grupos e retornos.'
      }
    ],

    // ── Agendamentos (visão lista) ──
    agendamentos: [
      {
        titulo: 'Gere as datas',
        texto: 'Em "Ações e filtros avançados", "Gerar datas automaticamente" distribui os pendentes. Nada é gravado até "Salvar datas geradas".',
        acao: { rotulo: 'Abrir ações', abrir: ['#agendamentosAcoes'], rolar: '#agendamentosAcoes' }
      },
      {
        titulo: 'Feriados e folgas primeiro',
        texto: 'Cadastre feriados, imprevistos e folgas antes de gerar as datas, para ninguém ser marcado em dia fechado.',
        acao: { rotulo: 'Abrir feriados e folgas', abrir: ['#agendamentosAcoes'], clicar: '#agBtnFolgas', jaFeito: '#agBtnFolgas[aria-expanded="true"]', rolar: '#agendamentosFolgas' }
      },
      {
        titulo: 'Reagendar faltosos',
        texto: 'O botão usa a lista do PEC: quem veio vira Realizado e quem faltou ganha nova data na semana seguinte.'
      },
      {
        titulo: 'Antecipe consultas',
        texto: '"Reagendar para vagas disponíveis" propõe trazer para antes quem ganha 7 dias ou mais. Você revisa antes de salvar.'
      },
      {
        titulo: 'Seus pacientes',
        texto: 'Digite seu nome em "Filtrar por profissional" para ver só os seus. Os filtros ficam lembrados neste navegador.',
        acao: { rotulo: 'Ir para o filtro', rolar: '#agendamentosProfissional', focar: true }
      }
    ],

    // ── Agendamentos › Agenda ──
    agenda: [
      {
        titulo: 'Agenda no WhatsApp',
        texto: 'Escolha o dia e use "WhatsApp" para copiar a lista ou "Imagem" para baixar o card e enviar ao paciente ou à recepção.'
      },
      {
        titulo: 'Um profissional por vez',
        texto: 'No seletor de profissionais, escolha o profissional e a unidade para ver só os pacientes daquela agenda.'
      },
      {
        titulo: 'Ache um paciente',
        texto: '"Buscar paciente" filtra o calendário, a lista, o PDF, o WhatsApp e a imagem de uma vez.',
        acao: { rotulo: 'Ir para a busca', rolar: '#agendaBusca', focar: true }
      },
      {
        titulo: 'Agenda impressa',
        texto: 'Use "PDF" para imprimir a agenda do dia ou da semana e deixar na sala de atendimento.'
      }
    ],

    // ── Agendamentos › Faltas ──
    faltas: [
      {
        titulo: 'Faltas repetidas',
        texto: 'A lista "Faltas repetidas" mostra quem faltou várias vezes seguidas: prioridade para busca ativa com o ACS.',
        acao: { rotulo: 'Ver faltas repetidas', rolar: '#faltasRepetidas' }
      },
      {
        titulo: 'Quem ainda não tem data',
        texto: 'Marque "Só quem ainda não tem nova data agendada" para focar em quem precisa de reagendamento.',
        acao: { rotulo: 'Marcar filtro', clicar: '#faltasSemData', jaFeito: '#faltasSemData:checked', rolar: '#faltasSemData' }
      },
      {
        titulo: 'Faltas por profissional',
        texto: 'Compare os profissionais: muita falta na mesma agenda pode indicar horário ou intervalo de retorno ruim.'
      },
      {
        titulo: 'Lista para a recepção',
        texto: 'Use "Exportar CSV" para entregar a lista de faltosos à recepção ou aos ACS.'
      }
    ],

    // ── Panorama Assistencial ──
    profissionais: [
      {
        titulo: 'Leia o perfil',
        texto: 'Muita gente com só 1 consulta deixa o M1 baixo. O ideal é ver crescer as faixas de 2, 3 e 4+ consultas.'
      },
      {
        titulo: 'Percentual ou absoluto',
        texto: 'Troque para "Valores absolutos" para ver o volume de cada profissional, não só a proporção.',
        acao: { rotulo: 'Ver valores absolutos', clicar: '#profPillAbsolute', jaFeito: '#profPillAbsolute.active', rolar: '#profPillAbsolute' }
      },
      {
        titulo: 'Fluxo de pacientes',
        texto: 'O fluxo mensal mostra quantas pessoas entram e saem. Se saem mais do que entram, reforce o reagendamento.',
        acao: { rotulo: 'Ver fluxo', rolar: '#fluxoPacientesCard' }
      },
      {
        titulo: 'Profissional zerado',
        texto: 'Profissional sem atendimento no período: confira no PEC se os registros foram finalizados e com o CBO certo.'
      }
    ],

    // ── Tendência ──
    tendencia: [
      {
        titulo: 'Semana, mês ou quadrimestre',
        texto: 'Troque a visão do gráfico: a semanal mostra cedo se o ritmo caiu, a mensal mostra a tendência do quadrimestre.'
      },
      {
        titulo: 'Projeção',
        texto: 'O trecho tracejado mais grosso no fim da linha são meses ainda não encerrados: é projeção, não resultado.'
      },
      {
        titulo: 'Última semana baixa?',
        texto: 'A semana mais recente ainda está em andamento. Queda nela costuma ser registro que ainda não chegou.'
      },
      {
        titulo: 'Série histórica',
        texto: 'A tabela mostra numerador, denominador e desempenho de cada quadrimestre para comparar períodos.',
        acao: { rotulo: 'Ver série histórica', rolar: '#trendHistoryWrap' }
      }
    ],

    // ── Análises (Pareto) ──
    pareto: [
      {
        titulo: 'Onde estão os pontos',
        texto: 'A nota vai até 10: M1 vale 6 e M2 vale 4. Ataque primeiro o que soma cerca de 80% da perda no Pareto.'
      },
      {
        titulo: 'Prioridades e ações',
        texto: 'Role até "Prioridades e ações sugeridas" para ver o que fazer em cada equipe.',
        acao: { rotulo: 'Ver prioridades', rolarTexto: { dentro: '#apRaiz', texto: 'Prioridades e ações sugeridas' } }
      },
      {
        titulo: 'Pareto dos profissionais',
        texto: 'Mostra quais profissionais concentram os pontos perdidos. Use para apoio, não para cobrança.',
        acao: { rotulo: 'Abrir Pareto dos profissionais', clicar: '#apParetoProfBtn', jaFeito: '#apParetoProfBtn[aria-expanded="true"]', rolar: '#apParetoProf' }
      },
      {
        titulo: 'Filtre o indicador',
        texto: 'Use "Indicador" e "Profissional" para olhar só o M1 ou só o M2 de quem você acompanha.'
      },
      {
        titulo: 'Leve para a reunião',
        texto: '"Gerar PDF" leva a análise pronta para discutir com a equipe.'
      },
      {
        titulo: 'Gestão Estratégica',
        texto: 'Em "Pontos em jogo", marque as ações e veja quanto a nota da equipe pode subir.',
        acao: { rotulo: 'Abrir Gestão Estratégica', aba: 'gestao', clicar: '[data-ge-mod="pontos"]' },
        soGestao: true
      }
    ],

    // ── Gestão Estratégica (só Coordenação) ──
    gestao: [
      {
        titulo: 'Pontos em jogo',
        texto: 'Marque as ações do plano e veja quanto a nota da janela sobe. Comece pelas que valem mais pontos.',
        acao: { rotulo: 'Abrir Pontos em jogo', clicar: '[data-ge-mod="pontos"]' }
      },
      {
        titulo: 'Qualidade do registro',
        texto: 'Mostra quanto se perde com atividade de 1 profissional só e reunião sem tema PTS. É ponto fácil de recuperar.',
        acao: { rotulo: 'Abrir Qualidade do registro', clicar: '[data-ge-mod="qualidade"]' }
      },
      {
        titulo: 'Faltas na nota',
        texto: 'Veja quanto as faltas da janela custaram no M1 e quanto falta para cair de faixa.',
        acao: { rotulo: 'Abrir Faltas na nota', clicar: '[data-ge-mod="faltas"]' }
      },
      {
        titulo: 'Coletiva → individual',
        texto: 'Descubra qual tipo de atividade coletiva mais gera retorno individual e invista nele.',
        acao: { rotulo: 'Abrir Coletiva → individual', clicar: '[data-ge-mod="conversao"]' }
      },
      {
        titulo: 'Rede de colaboração',
        texto: 'Mostra quem compartilha ações com quem e quem está isolado: aproxime essas pessoas para subir o M2.',
        acao: { rotulo: 'Abrir Rede de colaboração', clicar: '[data-ge-mod="rede"]' }
      },
      {
        titulo: 'A mudança é real?',
        texto: 'O "Gráfico de controle" separa variação normal de mudança de verdade antes de cobrar ou comemorar.',
        acao: { rotulo: 'Abrir Gráfico de controle', clicar: '[data-ge-mod="controle"]' }
      }
    ]
  };

  // ───────────────────────── funcionamento ─────────────────────────
  var PREFIXO = 'dica-guia-emulti:';
  var LAMPADA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18h6"/><path d="M10 22h4"/><path d="M15.09 14c.18-.98.65-1.74 1.41-2.5A4.65 4.65 0 0 0 18 8 6 6 0 0 0 6 8c0 1 .23 2.23 1.5 3.5A4.61 4.61 0 0 1 8.91 14"/></svg>';
  var VARINHA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.64 3.64-1.28-1.28a1.21 1.21 0 0 0-1.72 0L2.36 18.64a1.21 1.21 0 0 0 0 1.72l1.28 1.28a1.2 1.2 0 0 0 1.72 0L21.64 5.36a1.2 1.2 0 0 0 0-1.72"/><path d="m14 7 3 3"/><path d="M5 6v4"/><path d="M19 14v4"/><path d="M10 2v2"/><path d="M7 8H3"/><path d="M21 16h-4"/><path d="M11 3H9"/></svg>';
  var FECHAR = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>';
  var SETA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>';

  var CSS = ''
    + '.dg-lampada{position:fixed;right:16px;bottom:16px;z-index:900;width:46px;height:46px;border:0;border-radius:50%;'
    // Botão discreto, na paleta do painel (fundo branco, borda suave, ícone âmbar); o amarelo
    // cheio fica só no hover/foco, para não competir com os cartões de indicadores.
    +   'background:#fff;color:#B45309;border:1px solid rgba(180,83,9,.22);box-shadow:0 4px 14px -6px rgba(16,42,67,.30);cursor:pointer;display:flex;align-items:center;justify-content:center;transition:background .15s,color .15s,transform .15s,box-shadow .15s}'
    + '.dg-lampada:hover,.dg-lampada:focus-visible{background:#FEF3C7;color:#92400E;transform:translateY(-1px);box-shadow:0 8px 20px -6px rgba(16,42,67,.35)}'
    + '.dg-lampada:focus-visible{outline:2px solid #F59E0B;outline-offset:2px}'
    + '.dg-lampada svg{width:21px;height:21px}'
    + '.dg-balao{position:fixed;right:16px;bottom:16px;z-index:900;width:340px;max-width:calc(100vw - 32px);box-sizing:border-box;'
    +   'background:#fff;border:1px solid #FDE68A;border-radius:16px;box-shadow:0 4px 8px rgba(16,42,67,.08),0 24px 48px -16px rgba(16,42,67,.28);'
    +   'font-family:Inter,system-ui,sans-serif;color:var(--ink,#13241F);animation:dgEntra .22s ease-out}'
    + '@keyframes dgEntra{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}'
    + '.dg-corpo{display:flex;gap:12px;padding:16px}'
    + '.dg-icone{flex:0 0 auto;width:36px;height:36px;border-radius:12px;background:#FEF3C7;color:#D97706;display:flex;align-items:center;justify-content:center}'
    + '.dg-icone svg{width:20px;height:20px}'
    + '.dg-conteudo{flex:1;min-width:0}'
    + '.dg-topo{display:flex;align-items:flex-start;justify-content:space-between;gap:8px}'
    + '.dg-contador{font-size:11px;font-weight:600;color:#B45309;text-transform:uppercase;letter-spacing:.05em}'
    + '.dg-titulo{font-weight:600;font-size:15px;line-height:1.3;margin-top:1px}'
    + '.dg-x{border:0;background:none;color:#6B7A72;cursor:pointer;padding:2px;margin:-2px -4px 0 0;border-radius:6px;display:flex}'
    + '.dg-x:hover{color:var(--ink,#13241F);background:#F3F4F6}'
    + '.dg-x svg{width:16px;height:16px}'
    + '.dg-texto{font-size:13.5px;line-height:1.45;color:var(--ink-soft,#51605A);margin:5px 0 0}'
    + '.dg-acao{margin-top:12px;display:inline-flex;align-items:center;gap:6px;max-width:100%;border:0;border-radius:9px;padding:7px 12px;'
    +   'background:#F59E0B;color:#fff;font:600 12.5px Inter,system-ui,sans-serif;cursor:pointer;transition:background .15s}'
    + '.dg-acao:hover{background:#D97706}'
    + '.dg-acao svg{width:14px;height:14px;flex:0 0 auto}'
    + '.dg-acao span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}'
    + '.dg-feito{margin-top:12px;font-size:12.5px;font-weight:600;color:#047857}'
    + '.dg-rodape{margin-top:12px;display:flex;align-items:center;justify-content:space-between}'
    + '.dg-proxima{border:0;background:none;padding:0;color:var(--header-bg,#1C6D53);font:600 12.5px Inter,system-ui,sans-serif;cursor:pointer;display:inline-flex;align-items:center;gap:2px}'
    + '.dg-proxima:hover{text-decoration:underline}'
    + '.dg-proxima svg{width:14px;height:14px}'
    + '.dg-proxima[hidden]{display:inline-flex;visibility:hidden}'
    + '.dg-entendi{border:0;background:none;border-radius:8px;padding:5px 10px;font:500 12.5px Inter,system-ui,sans-serif;color:var(--ink,#13241F);cursor:pointer}'
    + '.dg-entendi:hover{background:#F3F4F6}'
    + '.dg-destaque{outline:3px solid #F59E0B !important;outline-offset:4px;border-radius:10px;transition:outline-color .6s}'
    + '@media print{.dg-lampada,.dg-balao{display:none !important}}';

  var estado = { chave: null, indice: 0, aberta: false, feita: false, suprimir: false, pronto: false };
  var raiz = null;

  function el(sel) { try { return document.querySelector(sel); } catch (e) { return null; } }

  function ehGestao() {
    var b = el('.tab[data-tab="gestao"]');
    return !!(b && !b.hidden && b.offsetParent !== null);
  }

  // Aba atual; dentro de Agendamentos, a visão ativa (Agendamentos / Agenda / Faltas).
  function chaveAtual() {
    var t = el('.tab.active');
    var aba = t ? t.getAttribute('data-tab') : 'geral';
    if (aba === 'agendamentos') {
      if (el('#agPillAgenda[aria-selected="true"]')) return 'agenda';
      if (el('#agPillFaltas[aria-selected="true"]')) return 'faltas';
    }
    return aba;
  }

  function dicasDe(chave) {
    var g = ehGestao();
    return (DICAS_POR_ABA[chave] || []).filter(function (d) { return g || !d.soGestao; });
  }

  function lerIndice(chave) {
    try { return parseInt(localStorage.getItem(PREFIXO + chave) || '0', 10) || 0; } catch (e) { return 0; }
  }
  function salvarIndice(chave, i) {
    try { localStorage.setItem(PREFIXO + chave, String(i)); } catch (e) { /* sem armazenamento: segue sem lembrar */ }
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }

  function avancar() {
    var lista = dicasDe(estado.chave);
    if (!lista.length) return 0;
    var prox = (estado.indice + 1) % lista.length;
    salvarIndice(estado.chave, prox);
    return prox;
  }

  function render() {
    if (!raiz) return;
    var lista = dicasDe(estado.chave);
    if (!estado.pronto || !lista.length) { raiz.innerHTML = ''; return; }
    if (estado.indice >= lista.length) estado.indice = 0;
    var d = lista[estado.indice];

    if (!estado.aberta) {
      raiz.innerHTML = '<button type="button" class="dg-lampada" data-dg="abrir" title="Ver dica de uso desta aba" aria-label="Ver dica de uso desta aba">' + LAMPADA + '</button>';
      return;
    }

    var acaoHtml = '';
    if (d.acao) {
      acaoHtml = estado.feita
        ? '<div class="dg-feito">✓ Pronto: ' + esc(d.acao.rotulo) + '</div>'
        : '<button type="button" class="dg-acao" data-dg="aplicar">' + VARINHA + '<span>' + esc(d.acao.rotulo) + '</span></button>';
    }

    raiz.innerHTML = ''
      + '<div class="dg-balao" role="status">'
      +   '<div class="dg-corpo">'
      +     '<div class="dg-icone">' + LAMPADA + '</div>'
      +     '<div class="dg-conteudo">'
      +       '<div class="dg-topo"><div>'
      +         '<div class="dg-contador">Dica ' + (estado.indice + 1) + ' de ' + lista.length + '</div>'
      +         '<div class="dg-titulo">' + esc(d.titulo) + '</div>'
      +       '</div><button type="button" class="dg-x" data-dg="fechar" aria-label="Fechar dica">' + FECHAR + '</button></div>'
      +       '<p class="dg-texto">' + esc(d.texto) + '</p>'
      +       acaoHtml
      +       '<div class="dg-rodape">'
      +         '<button type="button" class="dg-proxima" data-dg="proxima"' + (lista.length < 2 ? ' hidden' : '') + '>Próxima dica ' + SETA + '</button>'
      +         '<button type="button" class="dg-entendi" data-dg="fechar">Entendi</button>'
      +       '</div>'
      +     '</div>'
      +   '</div>'
      + '</div>';
  }

  // Mostra a próxima dica da fila da aba (chamado ao abrir/trocar de aba).
  function mostrarParaAbaAtual() {
    var chave = chaveAtual();
    if (estado.suprimir) { estado.suprimir = false; estado.chave = chave; estado.indice = lerIndice(chave); estado.aberta = false; render(); return; }
    var lista = dicasDe(chave);
    estado.chave = chave;
    estado.indice = lista.length ? lerIndice(chave) % lista.length : 0;
    estado.feita = false;
    estado.aberta = lista.length > 0;
    render();
  }

  function destacar(alvo) {
    if (!alvo) return;
    try { alvo.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) { alvo.scrollIntoView(); }
    alvo.classList.add('dg-destaque');
    setTimeout(function () { alvo.classList.remove('dg-destaque'); }, 2200);
  }

  function acharPorTexto(dentro, texto) {
    var box = el(dentro) || document;
    var alvo = null;
    var alvoN = texto.trim().toLowerCase();
    box.querySelectorAll('h3, h4, .ap-h4').forEach(function (h) {
      if (!alvo && h.offsetParent !== null && h.textContent.trim().toLowerCase() === alvoN) alvo = h;
    });
    if (!alvo) return null;
    return alvo.closest('.list-card, .card') || alvo;
  }

  // Nome da lista sem o sufixo de equipe (" — Centro", " — Centro+Croatá").
  function nomeLista(chave) { return String(chave || '').replace(/ — .+$/, '').trim().toLowerCase(); }

  // Seleciona a lista em "Listas relacionadas" (só a lista ativa fica visível)
  // e devolve o cartão dela. As listas são montadas ao abrir a aba, então
  // tenta por até ~4 s caso ainda estejam carregando.
  function abrirLista(cfg, pronto, tentativa) {
    tentativa = tentativa || 0;
    var box = el(cfg.dentro);
    var alvoN = cfg.nome.trim().toLowerCase();
    var pill = null;
    if (box) {
      box.querySelectorAll('[data-list-pill]').forEach(function (b) {
        if (!pill && nomeLista(b.getAttribute('data-list-pill')) === alvoN) pill = b;
      });
    }
    if (!pill) {
      if (tentativa < 16) setTimeout(function () { abrirLista(cfg, pronto, tentativa + 1); }, 250);
      else pronto(null);
      return;
    }
    pill.click();
    var chave = pill.getAttribute('data-list-pill');
    var card = null;
    box.querySelectorAll('[data-list-card]').forEach(function (c) {
      if (!card && c.getAttribute('data-list-card') === chave) card = c;
    });
    pronto(card || pill);
  }

  function aplicar() {
    var lista = dicasDe(estado.chave);
    var d = lista[estado.indice];
    if (!d || !d.acao) return;
    var a = d.acao;
    var trocouAba = false;

    if (a.aba) {
      var t = el('.tab[data-tab="' + a.aba + '"]');
      if (t && !t.classList.contains('active')) { estado.suprimir = true; t.click(); trocouAba = true; }
    }

    // Espera a aba desenhar antes dos próximos passos.
    setTimeout(function () {
      (a.abrir || []).forEach(function (sel) { var det = el(sel); if (det && 'open' in det) det.open = true; });
      var clicado = null;
      if (a.clicar) {
        clicado = el(a.clicar);
        if (clicado && !(a.jaFeito && el(a.jaFeito))) clicado.click();
      }
      if (a.lista) {
        abrirLista(a.lista, function (card) {
          setTimeout(function () {
            var item = (card && a.destacar) ? card.querySelector(a.destacar) : null;
            destacar(card);
            if (item) setTimeout(function () { item.classList.add('dg-destaque'); setTimeout(function () { item.classList.remove('dg-destaque'); }, 2200); }, 300);
          }, 150);
        });
        return;
      }
      setTimeout(function () {
        var alvo = a.rolar ? el(a.rolar) : a.rolarTexto ? acharPorTexto(a.rolarTexto.dentro, a.rolarTexto.texto) : clicado;
        destacar(alvo);
        if (a.focar && alvo && alvo.focus) { try { alvo.focus({ preventScroll: true }); } catch (e) { alvo.focus(); } }
      }, 250);
    }, trocouAba ? 350 : 0);

    if (trocouAba) {
      // Saiu da aba: fecha o balão; a próxima dica desta aba fica para a próxima visita.
      avancar();
      estado.aberta = false;
      setTimeout(render, 400);
    } else {
      estado.feita = true;
      render();
    }
  }

  function aoClicarNoBalao(ev) {
    var b = ev.target.closest('[data-dg]');
    if (!b) return;
    var acao = b.getAttribute('data-dg');
    if (acao === 'abrir') { estado.feita = false; estado.aberta = true; render(); }
    else if (acao === 'fechar') { avancar(); estado.aberta = false; render(); }
    else if (acao === 'proxima') { estado.indice = avancar(); estado.feita = false; render(); }
    else if (acao === 'aplicar') { aplicar(); }
  }

  // Troca de aba (barra de abas) e de visão em Agendamentos (Agendamentos / Agenda / Faltas).
  function aoClicarNaPagina(ev) {
    if (!estado.pronto) return;
    var alvo = ev.target.closest && ev.target.closest('.tabbar .tab, #agPillLista, #agPillAgenda, #agPillFaltas');
    if (!alvo) return;
    // depois dos handlers do painel atualizarem a aba ativa
    setTimeout(function () {
      if (chaveAtual() !== estado.chave || estado.suprimir) mostrarParaAbaAtual();
    }, 0);
  }

  // O painel está pronto quando o login saiu e o carregamento inicial terminou.
  function painelPronto() {
    var shell = el('#appShell');
    var status = el('#statusState');
    return !!(shell && !shell.classList.contains('hidden') && (!status || status.style.display === 'none'));
  }

  function iniciar() {
    var st = document.createElement('style');
    st.id = 'dicasGuiaCss';
    st.textContent = CSS;
    document.head.appendChild(st);

    raiz = document.createElement('div');
    raiz.id = 'dicasGuia';
    document.body.appendChild(raiz);
    raiz.addEventListener('click', aoClicarNoBalao);
    document.addEventListener('click', aoClicarNaPagina);

    var inicio = Date.now();
    var espera = setInterval(function () {
      // até 30 s esperando os dados; depois mostra mesmo assim (se o login já saiu)
      var shell = el('#appShell');
      var logado = shell && !shell.classList.contains('hidden');
      if (painelPronto() || (logado && Date.now() - inicio > 30000)) {
        clearInterval(espera);
        estado.pronto = true;
        mostrarParaAbaAtual();
      }
    }, 600);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();

  // Acesso pelo console, se precisar: window.dicasGuiaEmulti.mostrar()
  window.dicasGuiaEmulti = { mostrar: function () { estado.pronto = true; mostrarParaAbaAtual(); }, DICAS_POR_ABA: DICAS_POR_ABA };
})();
