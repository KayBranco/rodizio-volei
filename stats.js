/* stats.js — resumo da partida, histórico, estatísticas por atleta/equipe, comparação entre períodos e temporadas.
 * Tudo é derivado dos eventos salvos (replay). Nada é inventado: sem registros, mostra vazio.
 * "Ataque positivo" = ataque que resultou em ponto. Pontos do atleta = ace + ataque + bloqueio + ponto avulso.
 */
(function () {
  'use strict';
  const RV = window.RV, { h, toast, modal, confirmBox, field, opt, fmtDate } = RV.UI, D = RV.Data, E = RV.Engine;
  const COLS = [['pts', 'Pts'], ['aces', 'Ace'], ['serveOk', 'Saq+'], ['serveErr', 'Saq×'], ['atkOk', 'Atq+'], ['atkErr', 'Atq×'], ['blocks', 'Blq'], ['recOk', 'Rec+'], ['recErr', 'Rec×'], ['digs', 'Def'], ['assists', 'Ast']];
  const val = (s, k) => (k === 'pts' ? E.totalPoints(s) : s[k]);

  const cache = {};
  function replayOf(m) { // memoiza por id + nº de eventos
    const key = m.id + ':' + m.events.length;
    if (!cache[key]) cache[key] = E.replayTrace(m.cfg, m.events);
    return cache[key];
  }
  const finished = () => D.D().matches.filter(m => m.finished);

  // soma por atleta. filtro: {seasonId, mode, modality, from, to, teamId}
  function pass(m, f) {
    f = f || {};
    return (!f.seasonId || m.seasonId === f.seasonId) && (!f.mode || m.mode === f.mode) && (!f.modality || m.modality === f.modality)
      && (!f.from || m.date >= f.from) && (!f.to || m.date <= f.to);
  }
  function aggregate(f) {
    const ath = {}, teams = {};
    finished().filter(m => pass(m, f)).forEach(m => {
      const st = replayOf(m).st;
      ['home', 'away'].forEach(t => {
        const info = m.snapshot.teams[t], tid = info.id;
        if (info.anon) return; // adversário sem cadastro: sem estatísticas próprias
        const T = teams[tid] || (teams[tid] = { id: tid, name: info.name, color: info.color, games: 0, wins: 0, losses: 0, setsW: 0, setsL: 0, stats: E.emptyStats() });
        T.name = info.name; T.games++;
        if (m.mode === 'jogo' && m.result && m.result.complete) { if (m.result.winner === t) T.wins++; else T.losses++; }
        if (m.mode === 'jogo') { T.setsW += st.sets[t]; T.setsL += st.sets[E.other(t)]; }
        E.allIds(m.cfg, t).forEach(id => {
          const s = st.stats[id]; if (!s) return;
          const p = m.snapshot.players[id];
          const reg = D.find('athletes', id), A = ath[id] || (ath[id] = { id, name: p.name, number: p.number, role: reg ? reg.role : p.role, teamId: tid, teamName: info.name, games: 0, stats: E.emptyStats() });
          A.games++; A.name = p.name; A.number = p.number; A.teamName = info.name;
          E.STAT_KEYS.forEach(k => { A.stats[k] += s[k]; T.stats[k] += s[k]; });
        });
      });
    });
    return { ath, teams };
  }
  function athleteTotals(id, f) {
    const a = aggregate(f).ath[id]; if (!a) return null;
    return { games: a.games, points: E.totalPoints(a.stats), stats: a.stats };
  }

  // ---- cartões e gráficos (barras em CSS, sem biblioteca) ----
  const FUND = [['ataque', 'Ataque'], ['saque', 'Saque'], ['recepcao', 'Recepção']];
  const barra = (largura, cls) => h('div', { class: 'bar' }, h('i', { class: cls || '', style: { width: largura + '%' } }));
  function medidores(s) {
    const r = E.rates(s);
    return h('div', { class: 'medidores' }, FUND.map(([k, l]) => {
      const p = E.pct(r[k]);
      return h('div', {}, h('div', { class: 'row sp sm-t' }, h('span', {}, l), h('b', {}, p == null ? 'sem registro' : p + '% (' + r[k][0] + ' de ' + r[k][1] + ')')), barra(p || 0));
    }));
  }
  const numeros = itens => h('div', { class: 'numeros' }, itens.map(([v, l]) => h('div', {}, h('b', {}, v), h('span', {}, l))));
  const tabela = (cabeca, linhas) => h('details', { class: 'card scroll', style: { marginTop: '12px' } }, h('summary', {}, 'Ver tabela completa'),
    h('table', { class: 'tbl' }, h('thead', {}, h('tr', {}, cabeca)), h('tbody', {}, linhas)));
  const acoes = s => numeros([[E.totalPoints(s), 'pontos'], [s.aces, 'aces'], [s.blocks, 'bloqueios'], [s.digs, 'defesas'], [s.assists, 'assist.']]);

  // forte/a melhorar: regra simples, só com pelo menos 5 tentativas no fundamento
  const LIMITES = { ataque: [60, 40], saque: [85, 70], recepcao: [70, 50] };
  function perfil(s) {
    const r = E.rates(s), fortes = [], fracos = [];
    FUND.forEach(([k, l]) => { if (r[k][1] < 5) return; const p = E.pct(r[k]); if (p >= LIMITES[k][0]) fortes.push(l); else if (p < LIMITES[k][1]) fracos.push(l); });
    return { fortes, fracos, poucos: FUND.every(([k]) => r[k][1] < 5) };
  }

  RV.Screens.athlete = function (root, p) {
    const a = D.find('athletes', p.id);
    if (!a) return root.appendChild(h('div', { class: 'empty' }, 'Atleta não encontrado.'));
    const time = D.find('teams', a.teamId), tot = aggregate({}).ath[a.id];
    root.appendChild(h('div', { class: 'card' }, h('h2', { style: { margin: 0 } }, '#' + a.number + ' ' + a.name),
      h('div', { class: 'mut' }, a.role + (time ? ' · ' + time.name : '')),
      tot ? [acoes(tot.stats), medidores(tot.stats)] : h('p', { class: 'mut' }, 'Sem registros finalizados ainda.')));
    if (!tot) return;
    const pf = perfil(tot.stats);
    root.appendChild(h('div', { class: 'card', style: { marginTop: '12px' } }, h('h3', {}, 'Pontos fortes e a melhorar'),
      pf.poucos ? h('div', { class: 'mut' }, 'Ainda há poucos registros (mínimo de 5 tentativas por fundamento).') : [
        h('div', {}, '💪 Forte: ' + (pf.fortes.join(', ') || 'nada em destaque')), h('div', {}, '🎯 Treinar: ' + (pf.fracos.join(', ') || 'nada crítico'))]));
    const ultimos = finished().sort((x, y) => x.date - y.date).map(m => ({ m, s: replayOf(m).st.stats[a.id] })).filter(x => x.s).slice(-8);
    const max = Math.max(1, ...ultimos.map(x => E.totalPoints(x.s)));
    root.appendChild(h('div', { class: 'card', style: { marginTop: '12px' } }, h('h3', {}, 'Pontos nos últimos registros'),
      ultimos.map(x => h('a', { class: 'evo', href: '#/resumo/' + x.m.id },
        h('span', {}, fmtDate(x.m.date).slice(0, 5) + ' ' + (x.m.mode === 'treino' ? 'treino' : 'jogo')), barra(E.totalPoints(x.s) / max * 100), h('b', {}, E.totalPoints(x.s))))));
  };

  const th = () => COLS.map(([, l]) => h('th', {}, l));
  const statCells = s => COLS.map(([k]) => h('td', {}, val(s, k)));
  const resultText = m => {
    if (!m.result) return '';
    if (m.mode === 'treino') return 'Treino ' + m.result.score.home + '–' + m.result.score.away;
    if (!m.result.done.length) return 'Encerrado no set ' + (replayOf(m).st.cur.no) + ' (' + m.result.score.home + '–' + m.result.score.away + ')';
    return m.result.sets.home + '–' + m.result.sets.away + ' em sets (' + m.result.done.map(d => d.home + '-' + d.away).join(', ') + ')' + (m.result.complete ? '' : ' · encerrado antes do fim');
  };
  const title = m => m.snapshot.teams.home.name + ' × ' + m.snapshot.teams.away.name;

  /* ============ RESUMO ============ */
  // cartão visual de uma equipe: números, aproveitamento e quem participou; a tabela fica recolhida
  function resumoEquipe(m, st, t) {
    const snap = m.snapshot, ids = E.allIds(m.cfg, t), tot = E.derive(st)[t], info = snap.teams[t];
    const fez = s => E.STAT_KEYS.some(k => s[k] > 0);
    const ativos = ids.filter(id => fez(st.stats[id])).sort((x, y) => E.totalPoints(st.stats[y]) - E.totalPoints(st.stats[x]));
    const parados = ids.filter(id => !fez(st.stats[id]));
    const max = Math.max(1, ...ativos.map(id => E.totalPoints(st.stats[id])));
    const cartao = h('div', { class: 'card', style: { marginTop: '12px', borderLeft: '6px solid ' + info.color } }, h('h3', { style: { color: info.color } }, info.name));
    if (!ativos.length) {
      cartao.appendChild(h('div', { class: 'sm-t mut' }, 'Nenhuma ação de atleta registrada.'));
      return cartao;
    }
    const jogador = id => {
      const s = st.stats[id], p = snap.players[id], pts = E.totalPoints(s);
      const feitos = [[s.aces, 'ace', 'aces'], [s.atkOk, 'ataque', 'ataques'], [s.blocks, 'bloqueio', 'bloqueios'], [s.digs, 'defesa', 'defesas'], [s.assists, 'assist.', 'assist.']]
        .filter(x => x[0]).map(([n, um, varios]) => n + ' ' + (n === 1 ? um : varios)).join(' · ');
      return h('div', { class: 'jog' },
        h('div', { class: 'row sp' }, h('span', {}, '#' + p.number + ' ' + p.name), h('b', {}, pts + (pts === 1 ? ' ponto' : ' pontos'))),
        barra(pts / max * 100), feitos ? h('div', { class: 'sm-t mut' }, feitos) : null);
    };
    cartao.append(acoes(tot), medidores(tot), h('h4', { style: { margin: '14px 0 8px' } }, 'Atletas'), ...ativos.map(jogador));
    if (parados.length) cartao.appendChild(h('div', { class: 'sm-t mut' }, 'Sem ações: ' + parados.map(id => snap.players[id].name).join(', ')));
    const tb = tabela([h('th', {}, 'Atleta'), th()], ids.map(id => h('tr', {}, h('td', {}, '#' + snap.players[id].number + ' ' + snap.players[id].name), statCells(st.stats[id])))
      .concat(h('tr', { style: { fontWeight: 800 } }, h('td', {}, 'Equipe'), statCells(tot))));
    tb.className = 'scroll'; // já está dentro de um cartão
    cartao.appendChild(tb);
    return cartao;
  }
  RV.Screens.summary = function (root, p) {
    const m = D.find('matches', p.id);
    if (!m) return root.appendChild(h('div', { class: 'empty' }, 'Registro não encontrado.'));
    if (!m.finished) return RV.go('live/' + m.id);
    const { st, trace } = replayOf(m), snap = m.snapshot, seas = D.find('seasons', m.seasonId);
    document.querySelector('.top h1').textContent = (m.mode === 'treino' ? 'Treino' : 'Jogo') + ' · ' + fmtDate(m.date);
    root.appendChild(h('div', { class: 'card' },
      h('div', { class: 'row' }, h('span', { class: 'pill' }, m.mode === 'treino' ? 'Treino' : 'Jogo'), h('span', { class: 'pill' }, D.MODALITIES[m.modality]), h('span', { class: 'pill' }, seas ? seas.name : 'sem temporada')),
      h('h2', {}, h('span', { style: { color: snap.teams.home.color } }, snap.teams.home.name), ' × ', h('span', { style: { color: snap.teams.away.color } }, snap.teams.away.name)),
      h('div', {}, resultText(m)),
      m.mode === 'jogo' && m.result.complete ? h('div', { class: 'mut' }, 'Vencedor: ' + snap.teams[m.result.winner].name) : null,
      m.cfg.goal && E.GOALS[m.cfg.goal.k] ? h('div', { class: 'mut' }, 'Objetivo (' + E.GOALS[m.cfg.goal.k].label + '): ' + E.goalValue(st, 'home', m.cfg.goal.k) + ' de ' + m.cfg.goal.n) : null,
      h('div', { class: 'row', style: { marginTop: '10px' } },
        h('button', { class: 'sm pri', onclick: () => shareSummary(m) }, 'Compartilhar resumo'),
        h('button', { class: 'sm', onclick: () => moveDialog(m) }, 'Mudar temporada'),
        h('button', { class: 'sm dng', onclick: () => confirmBox('Excluir este registro e suas estatísticas?', 'Excluir', () => { D.remove('matches', m.id); toast('Registro excluído.'); RV.go('estatisticas'); }) }, 'Excluir registro'))));
    ['home', 'away'].forEach(t => {
      if (m.cfg.teams[t].anon) return root.appendChild(h('div', { class: 'card', style: { marginTop: '12px' } }, h('h3', { style: { color: snap.teams[t].color } }, snap.teams[t].name), h('div', { class: 'sm-t mut' }, 'Adversário sem cadastro: só o placar foi registrado.')));
      root.appendChild(resumoEquipe(m, st, t));
    });
    const hist = h('div', { class: 'evlist', style: { maxHeight: 'none' } });
    m.events.forEach((ev, i) => {
      const tr = trace[i]; let d;
      if (ev.type === 'nextSet') d = 'Início do set';
      else if (ev.type === 'timeout') d = 'Pedido de tempo (' + snap.teams[ev.team].name + ')';
      else if (ev.type === 'sub') d = 'Substituição: sai ' + snap.players[ev.out].name + ', entra ' + snap.players[ev.in].name;
      else d = E.ACTIONS[ev.action].label + ' — ' + (ev.athleteId ? snap.players[ev.athleteId].name : snap.teams[ev.team].name);
      hist.appendChild(h('div', { class: 'evrow' }, h('span', { class: 'sc' }, (m.mode === 'treino' ? '' : 'S' + tr.set + ' ') + tr.home + '–' + tr.away), h('span', {}, d)));
    });
    root.appendChild(h('details', { class: 'card', style: { marginTop: '12px' } }, h('summary', {}, 'Histórico de eventos (' + m.events.length + ')'), hist));
  };

  // texto pronto para WhatsApp: resultado, parciais e destaques (só de atletas cadastrados)
  function summaryText(m) {
    const { st } = replayOf(m), sn = m.snapshot, L = [];
    const H = sn.teams.home.name, A = sn.teams.away.name;
    if (m.mode === 'treino') L.push('Treino ' + fmtDate(m.date) + ' — ' + H + ' x ' + A + ' (' + m.result.score.home + ' a ' + m.result.score.away + ')');
    else {
      L.push(H + ' ' + m.result.sets.home + ' x ' + m.result.sets.away + ' ' + A + ' — ' + fmtDate(m.date));
      if (m.result.done.length) L.push('Parciais: ' + m.result.done.map(d => d.home + '-' + d.away).join(', '));
      if (!m.result.complete) L.push('(encerrado antes do fim)');
    }
    ['home', 'away'].forEach(t => {
      if (m.cfg.teams[t].anon) return;
      const rows = E.allIds(m.cfg, t).map(id => ({ id, s: st.stats[id], pts: E.totalPoints(st.stats[id]) })).filter(r => r.pts > 0 || r.s.digs || r.s.assists)
        .sort((x, y) => y.pts - x.pts).slice(0, 3);
      if (!rows.length) return;
      L.push('', 'Destaques ' + sn.teams[t].name + ':');
      rows.forEach(r => { const b = []; if (r.s.aces) b.push(r.s.aces + ' ace'); if (r.s.atkOk) b.push(r.s.atkOk + ' atq'); if (r.s.blocks) b.push(r.s.blocks + ' blq'); if (r.s.digs) b.push(r.s.digs + ' def'); if (r.s.assists) b.push(r.s.assists + ' ast');
        L.push('• ' + sn.players[r.id].name + ': ' + r.pts + ' pts' + (b.length ? ' (' + b.join(', ') + ')' : '')); });
    });
    return L.join('\n');
  }
  function shareSummary(m) {
    const text = summaryText(m);
    if (navigator.share) navigator.share({ text }).catch(() => {});
    else if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(() => toast('Resumo copiado.'), () => toast('Não consegui copiar.', true));
    else modal('Resumo', h('textarea', { readonly: true, style: { width: '100%', minHeight: '160px', background: '#0a1028', color: 'var(--txt)', border: '1px solid var(--line)', borderRadius: '10px', padding: '8px' } }, text), [{ label: 'Fechar' }]);
  }

  function moveDialog(m) {
    const sel = h('select', {}, D.D().seasons.map(s => opt(s.id, s.name, s.id === m.seasonId)));
    modal('Mudar temporada', field('Temporada', sel), [{ label: 'Cancelar' }, { label: 'Salvar', cls: 'pri', fn: () => { m.seasonId = sel.value; D.save(); RV.render(); } }]);
  }

  /* ============ ESTATÍSTICAS ============ */
  RV.Screens.stats = function (root) {
    const S = { tab: 'hist', season: '', mode: '', modality: '', pa: 'all', pb: 'last30', metric: 'pts' };
    const body = h('div', {});
    const tabs = h('div', { class: 'tabs' });
    root.appendChild(tabs); root.appendChild(body);

    const flt = () => ({ seasonId: S.season || null, mode: S.mode || null, modality: S.modality || null });
    function filters(withSeason) {
      const mk = (key, label, opts) => { const s = h('select', { 'aria-label': label, onchange: () => { S[key] = s.value; draw(); } }, opts.map(([v, t]) => opt(v, t, S[key] === v))); return h('div', { style: { flex: 1, minWidth: '130px' } }, s); };
      return h('div', { class: 'row', style: { marginBottom: '12px' } },
        withSeason ? mk('season', 'Temporada', [['', 'Todas as temporadas']].concat(D.D().seasons.map(s => [s.id, s.name]))) : null,
        mk('mode', 'Tipo', [['', 'Jogos e treinos'], ['jogo', 'Só jogos'], ['treino', 'Só treinos']]),
        mk('modality', 'Modalidade', [['', 'Quadra e areia'], ['quadra', 'Só quadra'], ['areia', 'Só areia']]));
    }
    const empty = msg => h('div', { class: 'empty' }, msg || 'Nenhum registro finalizado ainda. Finalize um treino ou jogo para ver estatísticas aqui.');

    function tabHist() {
      body.appendChild(filters(true));
      const list = finished().filter(m => pass(m, flt())).sort((a, b) => b.date - a.date);
      if (!list.length) return body.appendChild(empty());
      body.appendChild(h('div', { class: 'card list' }, list.map(m => {
        const se = D.find('seasons', m.seasonId);
        return h('a', { class: 'li', href: '#/resumo/' + m.id, style: { color: 'inherit', textDecoration: 'none' } },
          h('div', { class: 'grow' }, h('b', {}, title(m)), h('div', { class: 'sm-t mut' }, fmtDate(m.date) + ' · ' + (m.mode === 'treino' ? 'Treino' : 'Jogo') + ' · ' + D.MODALITIES[m.modality] + ' · ' + (se ? se.name : '')), h('div', { class: 'sm-t' }, resultText(m))), h('span', { class: 'mut' }, '›'));
      })));
    }
    function tabAth() {
      body.appendChild(filters(true));
      const { ath } = aggregate(flt()), rows = Object.values(ath).sort((a, b) => E.totalPoints(b.stats) - E.totalPoints(a.stats));
      if (!rows.length) return body.appendChild(empty());
      body.appendChild(h('div', { class: 'grid g2' }, rows.map(a => h('div', { class: 'card' },
        h('div', { class: 'row sp' }, h('div', {}, h('b', {}, '#' + a.number + ' ' + a.name), h('div', { class: 'sm-t mut' }, a.role + ' · ' + a.teamName + ' · ' + a.games + ' registro(s)')),
          D.find('athletes', a.id) ? h('a', { class: 'pill', href: '#/atleta/' + a.id }, 'Ficha ›') : null),
        acoes(a.stats), medidores(a.stats)))));
      body.appendChild(tabela([h('th', {}, 'Atleta'), h('th', {}, 'Reg.'), th()], rows.map(a => h('tr', {}, h('td', {}, a.name), h('td', {}, a.games), statCells(a.stats)))));
    }
    function tabTeams() {
      body.appendChild(filters(true));
      const { teams } = aggregate(flt()), rows = Object.values(teams);
      if (!rows.length) return body.appendChild(empty());
      body.appendChild(h('div', { class: 'grid g2' }, rows.map(t => h('div', { class: 'card', style: { borderLeft: '6px solid ' + t.color } },
        h('b', {}, t.name), h('div', { class: 'sm-t mut' }, t.games + ' registro(s)'),
        numeros([[t.wins, 'vitórias'], [t.losses, 'derrotas'], [t.setsW + '–' + t.setsL, 'sets'], [E.totalPoints(t.stats), 'pontos']]), medidores(t.stats)))));
      body.appendChild(tabela([h('th', {}, 'Equipe'), h('th', {}, 'Reg.'), h('th', {}, 'V'), h('th', {}, 'D'), h('th', {}, 'Sets'), th()],
        rows.map(t => h('tr', {}, h('td', {}, t.name), h('td', {}, t.games), h('td', {}, t.wins), h('td', {}, t.losses), h('td', {}, t.setsW + '–' + t.setsL), statCells(t.stats)))));
      body.appendChild(h('p', { class: 'sm-t mut' }, 'Vitórias e derrotas contam só jogos completos.'));
    }

    const DAY = 864e5, now = Date.now();
    function period(key) {
      if (key === 'all') return { label: 'Tudo' };
      if (key === 'last30') return { from: now - 30 * DAY, to: now, label: 'Últimos 30 dias' };
      if (key === 'prev30') return { from: now - 60 * DAY, to: now - 30 * DAY, label: '30 dias anteriores' };
      const s = D.find('seasons', key); return { seasonId: key, label: s ? s.name : '?' };
    }
    function tabCmp() {
      body.appendChild(filters(false));
      const pOpts = [['all', 'Tudo'], ['last30', 'Últimos 30 dias'], ['prev30', '30 dias anteriores']].concat(D.D().seasons.map(s => [s.id, s.name]));
      const mk = (key, lbl) => { const s = h('select', { 'aria-label': lbl, onchange: () => { S[key] = s.value; draw(); } }, pOpts.map(([v, t]) => opt(v, t, S[key] === v))); return field(lbl, s); };
      const MET = [['pts', 'Pontos por registro'], ['ataque', 'Aproveitamento de ataque'], ['saque', 'Aproveitamento de saque'], ['recepcao', 'Aproveitamento de recepção'], ['aces', 'Aces por registro'], ['blocks', 'Bloqueios por registro'], ['digs', 'Defesas por registro']];
      const met = h('select', { 'aria-label': 'Métrica', onchange: () => { S.metric = met.value; draw(); } }, MET.map(([k, l]) => opt(k, l, S.metric === k)));
      body.appendChild(h('div', { class: 'card' }, h('div', { class: 'grid g3' }, mk('pa', 'Período A'), mk('pb', 'Período B'), field('Métrica', met))));
      const A = aggregate(Object.assign({}, flt(), period(S.pa))), B = aggregate(Object.assign({}, flt(), period(S.pb)));
      const ids = Array.from(new Set(Object.keys(A.ath).concat(Object.keys(B.ath))));
      if (!ids.length) return body.appendChild(h('div', { style: { marginTop: '12px' } }, empty('Sem registros nesses períodos.')));
      const ehPct = ['ataque', 'saque', 'recepcao'].includes(S.metric);
      const g = (X, id) => { // null = sem dado no período
        const a = X.ath[id]; if (!a) return null;
        return ehPct ? E.pct(E.rates(a.stats)[S.metric]) : Math.round(val(a.stats, S.metric) / a.games * 10) / 10;
      };
      const rows = ids.map(id => ({ n: A.ath[id] || B.ath[id], a: g(A, id), b: g(B, id) })).sort((x, y) => ((y.a || 0) + (y.b || 0)) - ((x.a || 0) + (x.b || 0)));
      const max = ehPct ? 100 : Math.max(1, ...rows.map(r => Math.max(r.a || 0, r.b || 0)));
      const txt = v => (v == null ? 'sem dado' : String(v).replace('.', ',') + (ehPct ? '%' : ''));
      const linha = (rotulo, v, cls) => h('div', { class: 'evo' }, h('span', {}, rotulo), barra((v || 0) / max * 100, cls), h('b', {}, txt(v)));
      body.appendChild(h('div', { class: 'grid g2', style: { marginTop: '12px' } }, rows.map(r => {
        const d = r.a == null || r.b == null ? null : Math.round((r.b - r.a) * 10) / 10;
        return h('div', { class: 'card' }, h('div', { class: 'row sp' }, h('b', {}, '#' + r.n.number + ' ' + r.n.name),
          d == null ? null : h('b', { style: { color: d > 0 ? 'var(--green)' : d < 0 ? 'var(--red)' : 'var(--mut)' } }, (d > 0 ? '▲ +' : d < 0 ? '▼ ' : '= ') + String(d).replace('.', ',') + (ehPct ? ' p.p.' : ''))),
          linha('A', r.a, 'a'), linha('B', r.b));
      })));
      body.appendChild(h('p', { class: 'sm-t mut' }, 'Quantidades são médias por registro, para comparar períodos de tamanhos diferentes. A seta mostra quanto B mudou em relação a A.'));
    }
    function tabSeasons() {
      const d = D.D();
      body.appendChild(h('div', { class: 'row sp', style: { marginBottom: '12px' } }, h('span', { class: 'mut' }, 'Os registros ficam ligados à temporada ativa na hora de criar.'),
        h('button', { class: 'pri', onclick: () => seasonForm(null) }, '+ Nova temporada')));
      body.appendChild(h('div', { class: 'card list' }, d.seasons.map(s => {
        const n = d.matches.filter(m => m.seasonId === s.id && m.finished).length, active = d.settings.activeSeason === s.id;
        return h('div', { class: 'li' }, h('div', { class: 'grow' }, h('b', {}, s.name), active ? h('span', { class: 'pill', style: { marginLeft: '8px' } }, 'ativa') : null, h('div', { class: 'sm-t mut' }, n + ' registro(s) · criada em ' + fmtDate(s.createdAt))),
          active ? null : h('button', { class: 'sm', onclick: () => { D.setActiveSeason(s.id); toast('Temporada ativa: ' + s.name); draw(); } }, 'Ativar'),
          h('button', { class: 'sm', onclick: () => seasonForm(s) }, 'Renomear'),
          h('button', { class: 'sm dng', onclick: () => { const e = D.deleteSeason(s.id); if (e) toast(e, true); else { toast('Temporada excluída.'); draw(); } } }, 'Excluir'));
      })));
    }
    function seasonForm(s) {
      const name = h('input', { value: s ? s.name : '', maxlength: 40, placeholder: 'Ex.: Temporada 2027' }), err = h('div', { class: 'err' });
      modal(s ? 'Renomear temporada' : 'Nova temporada', h('div', {}, field('Nome', name), err), [{ label: 'Cancelar' }, { label: 'Salvar', cls: 'pri', fn: () => {
        const rec = s ? Object.assign({}, s, { name: name.value }) : { name: name.value }, e = D.saveSeason(rec);
        if (e) { err.textContent = e; return false; }
        if (!s) D.setActiveSeason(rec.id);
        toast('Temporada salva.'); draw();
      } }]);
    }

    const TABS = [['hist', 'Histórico', tabHist], ['ath', 'Atletas', tabAth], ['teams', 'Equipes', tabTeams], ['cmp', 'Comparar', tabCmp], ['seas', 'Temporadas', tabSeasons]];
    function draw() {
      tabs.innerHTML = ''; body.innerHTML = '';
      TABS.forEach(([k, l]) => tabs.appendChild(h('button', { class: S.tab === k ? 'on' : '', onclick: () => { S.tab = k; draw(); } }, l)));
      TABS.find(t => t[0] === S.tab)[2]();
    }
    draw();
  };

  RV.Stats = { aggregate, athleteTotals, summaryText };
})();
