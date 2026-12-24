/* app.js — roteador por hash (#/rota) e Home. Cada tela é registrada em RV.Screens[nome](container, params). */
(function () {
  'use strict';
  const RV = (window.RV = window.RV || {}), { h, icon } = RV.UI, D = RV.Data;
  RV.Screens = RV.Screens || {};

  // [regex, tela, extrai params]
  const ROUTES = [
    [/^$/, 'home'],
    [/^treino$/, 'setup', () => ({ mode: 'treino' })],
    [/^jogo$/, 'setup', () => ({ mode: 'jogo' })],
    [/^live\/([\w-]+)$/, 'live', m => ({ id: m[1] })],
    [/^equipes$/, 'teams'],
    [/^equipes\/([\w-]+)$/, 'team', m => ({ id: m[1] })],
    [/^atletas$/, 'athletes'],
    [/^atleta\/([\w-]+)$/, 'athlete', m => ({ id: m[1] })],
    [/^estatisticas$/, 'stats'],
    [/^cofrinho$/, 'cofrinho'],
    [/^resumo\/([\w-]+)$/, 'summary', m => ({ id: m[1] })]
  ];
  const TITLES = { cofrinho: () => 'Cofrinho', setup: p => (p.mode === 'treino' ? 'Modo Treino' : 'Modo Jogo'), teams: () => 'Minhas Equipes', team: () => 'Equipe', athletes: () => 'Atletas', athlete: () => 'Ficha do atleta', stats: () => 'Estatísticas e Temporadas', live: () => 'Partida', summary: () => 'Resumo da partida' };

  // cada tela pode registrar uma função de limpeza (timers, atalhos de teclado)
  let cleanup = null;
  RV.onLeave = fn => { cleanup = fn; };

  function go(path) { location.hash = '#/' + path; }
  RV.go = go;

  function render() {
    if (cleanup) { try { cleanup(); } catch (e) { /* noop */ } cleanup = null; }
    const path = location.hash.replace(/^#\/?/, '');
    let name = 'notfound', params = {};
    for (const [re, n, fn] of ROUTES) { const m = path.match(re); if (m) { name = n; params = fn ? fn(m) : {}; break; } }
    const app = document.getElementById('app'); app.innerHTML = '';
    if (RV.bloqueio && RV.bloqueio(app)) return;
    window.scrollTo(0, 0);
    if (name === 'home') return home(app);
    const title = TITLES[name] ? TITLES[name](params) : 'Página não encontrada';
    const top = h('div', { class: 'top' },
      h('button', { class: 'sm', 'aria-label': 'Voltar para a Home', onclick: () => go('') }, icon('back'), ' Home'),
      h('h1', {}, title));
    top.querySelector('svg').setAttribute('style', 'width:16px;height:16px;stroke:currentColor;fill:none;stroke-width:2;vertical-align:-3px');
    app.appendChild(top);
    const body = h('div', {}); app.appendChild(body);
    const fn = RV.Screens[name];
    if (fn) fn(body, params);
    else body.appendChild(h('div', { class: 'empty' }, name === 'notfound' ? 'Essa página não existe.' : 'Esta tela ainda não foi construída.'));
  }

  function tile(ic, title, desc, href) {
    const a = h('a', { class: 'tile', href }, icon(ic), h('b', {}, title), h('span', {}, desc)); return a;
  }
  function porco() {
    const d = h('div', {});
    d.innerHTML = '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12c0-3.6 3.4-6 7.500-6 1 0 2 .1 2.800.4L17 4.500v3.200c1 .8 1.700 1.800 2 2.800h2v4h-2.200c-.5 1-1.200 1.700-2.300 2.400V20h-3v-2h-4v2h-3v-3.100C5 15.800 4 14 4 12Z"/><path d="M4 11c-1.500 0-2-1-2-2M9 9.500c1.200-.6 2.800-.6 4 0"/><circle cx="16" cy="11" r=".8" fill="#fff" stroke="none"/></svg>';
    return d;
  }
  function home(app) {
    const d = D.D(), live = D.liveMatch(), season = D.activeSeason();
    if (RV.avisoAcesso) app.appendChild(RV.avisoAcesso());
    app.appendChild(h('div', { class: 'hero' }, h('div', { class: 'logo' }, '🏐'),
      h('div', {}, h('h1', {}, 'VôleiTime'), h('div', { class: 'mut' }, 'Treinos, jogos, equipes e estatísticas · ', h('span', { class: 'pill' }, season ? season.name : '')))));
    if (live) {
      const t = live.mode === 'treino' ? 'treino' : 'jogo';
      app.appendChild(h('div', { class: 'banner row sp' },
        h('div', {}, h('b', {}, 'Você tem um ' + t + ' em andamento'), h('div', { class: 'sm-t mut' }, live.snapshot.teams.home.name + ' × ' + live.snapshot.teams.away.name)),
        h('button', { class: 'pri', onclick: () => go('live/' + live.id) }, 'Continuar')));
    }
    app.appendChild(h('div', { class: 'grid g2' },
      tile('dumbbell', 'Modo Treino', 'Registre ações dos atletas em treinos, sem encerrar a partida.', '#/treino'),
      tile('trophy', 'Modo Jogo', 'Placar, sets, rodízio, saque, substituições e eventos.', '#/jogo'),
      tile('users', 'Minhas Equipes', d.teams.length + ' equipe(s) · quadra e areia', '#/equipes'),
      tile('user', 'Atletas', d.athletes.length + ' atleta(s) · função, número e status', '#/atletas'),
      tile('chart', 'Estatísticas e Temporadas', d.matches.filter(m => m.finished).length + ' registro(s) finalizados', '#/estatisticas'),
      tile('book', 'Tutorial e Aprendizado', 'Rodízio 5-1, 4-2, 6-2, 6-0 e vôlei de areia, animado.', 'tutorial.html'),
      h('a', { class: 'tile', href: '#/cofrinho' }, porco(), h('b', {}, 'Cofrinho'), h('span', {}, 'Presença, planos e pagamentos'))));
    const fileIn = h('input', { type: 'file', accept: 'application/json,.json', style: { display: 'none' }, onchange: e => {
      const f = e.target.files[0]; if (!f) return;
      const r = new FileReader(); r.onload = () => {
        const err = D.importJSON(String(r.result));
        if (err) RV.UI.toast(err, true); else { RV.UI.toast('Backup restaurado.'); render(); }
      }; r.readAsText(f);
    } });
    app.appendChild(h('div', { class: 'row', style: { marginTop: '22px' } },
      h('button', { class: 'sm ghost', onclick: () => {
        const blob = new Blob([D.exportJSON()], { type: 'application/json' }), a = h('a', { href: URL.createObjectURL(blob), download: 'voleitime-backup-' + new Date().toISOString().slice(0, 10) + '.json' });
        document.body.appendChild(a); a.click(); a.remove();
      } }, 'Exportar backup'),
      h('button', { class: 'sm ghost', onclick: () => fileIn.click() }, 'Importar backup'), fileIn,
      h('span', { class: 'sm-t mut' }, D.isMemoryOnly() ? '⚠ Armazenamento local indisponível: os dados somem ao fechar.' : 'Dados salvos neste aparelho/navegador. ', h('a', { href: 'privacidade.html' }, 'Privacidade e termos'))));
  }

  window.addEventListener('hashchange', render);
  window.addEventListener('DOMContentLoaded', () => { D.load(); render(); });
  RV.render = render;
})();
