/* pay.js — Cofrinho do treinador: presença, fechamento do mês e cobrança. Dados só neste aparelho. */
(function () {
  'use strict';
  const RV = window.RV, { h, toast } = RV.UI, KEY = 'rv-cofrinho';
  RV.Screens = RV.Screens || {};
  let mes = hoje().slice(0, 7), dia = hoje();

  function hoje() { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); }
  const vazio = () => ({ tabela: [[1, 800], [4, 3000], [8, 5000]], alunos: {}, meses: {} });
  function ler() { try { return Object.assign(vazio(), JSON.parse(localStorage.getItem(KEY))); } catch (e) { return vazio(); } }
  let db = ler();
  function salvar() { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { toast('Não consegui salvar neste aparelho.', true); } }
  const M = k => db.meses[k] || (db.meses[k] = { tabela: db.tabela.map(p => p.slice()), datas: {}, extra: {}, manual: {}, pago: {} });
  const brl = c => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const chave = n => n.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ');

  // combinação mais barata de avulsa + planos que cubra o total de aulas
  function calcular(total, tabela) {
    const c = [0];
    for (let n = 1; n <= total; n++) c[n] = Math.min(...tabela.map(([q, v]) => v + c[Math.max(0, n - q)]));
    return c[total];
  }
  // explica qual combinação foi aplicada e avisa quando vale a pena fazer mais aulas
  function detalhe(n, tabela) {
    const usados = {};
    for (let r = n; r > 0;) {
      const p = tabela.find(([q, v]) => v + calcular(Math.max(0, r - q), tabela) === calcular(r, tabela));
      usados[p[0]] = (usados[p[0]] || 0) + 1; r -= p[0];
    }
    const partes = Object.keys(usados).sort((a, b) => b - a).map(q => +q === 1 ? usados[q] + ' avulsa(s)' : (usados[q] > 1 ? usados[q] + '× ' : '') + 'plano de ' + q);
    const economia = n * calcular(1, tabela) - calcular(n, tabela);
    const plano = tabela.filter(([q, v]) => q > n && v <= calcular(n, tabela) + calcular(1, tabela) * (q > n + 1 ? 0 : 1)).sort((a, b) => a[0] - b[0])[0];
    let dica = '';
    if (plano) { const dif = plano[1] - calcular(n, tabela); dica = 'Com ' + plano[0] + ' aulas ' + (dif > 0 ? 'paga só ' + brl(dif) + ' a mais' : 'não paga nada a mais'); }
    return [partes.join(' + '), economia > 0 ? 'economia de ' + brl(economia) : '', dica].filter(Boolean).join(' · ');
  }
  const aulas = (m, id) => (m.extra[id] || 0) + Object.values(m.datas).filter(l => l.includes(id)).length;
  const valor = (m, id) => m.manual[id] ?? calcular(aulas(m, id), m.tabela);
  const deve = (k, id) => Math.max(0, valor(db.meses[k], id) - (db.meses[k].pago[id] || 0));
  const ate = id => Object.keys(db.meses).filter(k => k <= mes).reduce((s, k) => s + deve(k, id), 0);

  function aluno(nome) { const id = chave(nome); if (!db.alunos[id]) db.alunos[id] = { nome: nome.trim(), fone: '' }; return id; }

  function colar(texto) {
    const m = M(mes); let n = 0;
    for (let linha of texto.split('\n')) {
      const ok = /✅|\(pago\)/i.test(linha);
      linha = linha.replace(/✅|\(pago\)|[\uFE0F*]/gi, '').replace(/^\s*(?:[-•]|\d+[.)\-])\s*/, '').trim();
      if (!linha || linha.includes(':')) continue;
      const r = linha.match(/^(.+?)\s*[—–-]\s*(\d+)\s*x(?:.*?R\$\s*([\d.]+(?:,\d\d)?))?/i);
      if (r) { // lista de fechamento já pronta
        const id = aluno(r[1]); m.extra[id] = +r[2];
        Object.keys(m.datas).forEach(d => { m.datas[d] = m.datas[d].filter(x => x !== id); });
        if (r[3]) m.manual[id] = Math.round(parseFloat(r[3].replace(/\./g, '').replace(',', '.')) * 100);
        m.pago[id] = ok ? valor(m, id) : 0;
      } else { // nomes da lista do dia
        const id = aluno(linha), l = m.datas[dia] || (m.datas[dia] = []);
        if (!l.includes(id)) { l.push(id); delete m.manual[id]; }
      }
      n++;
    }
    salvar(); toast(n + ' nome(s) lançado(s).');
  }

  function copiar(t) {
    const falha = () => prompt('Copie o texto:', t);
    if (navigator.clipboard) navigator.clipboard.writeText(t).then(() => toast('Lista copiada.'), falha); else falha();
  }

  RV.Screens.cofrinho = function tela(el) {
    el.innerHTML = '';
    const re = () => tela(el);
    const btn = (t, fn, cls) => h('button', { class: cls || 'sm', onclick: fn }, t);
    const campo = (attrs, v) => { const i = h('input', attrs); if (v !== undefined) i.value = v; return i; };
    const caixa = (...c) => h('div', { style: { background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 'var(--r)', padding: '12px', marginBottom: '12px' } }, ...c);
    const linha = (...c) => h('div', { class: 'row sp' }, ...c);

    const m = M(mes);
    const ids = Object.keys(db.alunos).filter(id => aulas(m, id) || ate(id)).sort();
    const falta = ids.reduce((s, id) => s + ate(id), 0);
    const pago = ids.reduce((s, id) => s + (m.pago[id] || 0), 0);
    el.appendChild(caixa(linha(
      campo({ type: 'month', onchange: e => { if (e.target.value) { mes = e.target.value; dia = mes + '-01'; re(); } } }, mes)),
      h('h2', {}, 'Falta receber ' + brl(falta)), h('div', { class: 'mut' }, 'Pago neste mês: ' + brl(pago))));

    const data = campo({ type: 'date', onchange: e => { if (e.target.value) { dia = e.target.value; mes = dia.slice(0, 7); re(); } } }, dia.startsWith(mes) ? dia : (dia = mes + '-01'));
    const txt = h('textarea', { rows: 5, placeholder: 'Cole os nomes, um por linha', style: { width: '100%', background: '#0a1028', color: 'var(--txt)', borderRadius: '10px', padding: '10px', font: 'inherit' } });
    el.appendChild(caixa(h('h3', {}, 'Lançar presença'), data, txt, btn('Lançar', () => { if (txt.value.trim()) { colar(txt.value); re(); } }, 'pri')));

    ids.forEach(id => {
      const a = db.alunos[id], total = ate(id), n = aulas(m, id);
      const msg = 'Oi, ' + a.nome + '! Vôlei: ' + n + ' aula(s) em ' + mes.split('-').reverse().join('/') + '. Total em aberto: ' + brl(total) + '.';
      const zap = h('a', { href: 'https://wa.me/' + (a.fone ? '55' + a.fone : '') + '?text=' + encodeURIComponent(msg), target: '_blank', rel: 'noopener' }, 'Cobrar no WhatsApp');
      el.appendChild(caixa(
        linha(h('b', {}, a.nome + ' · ' + n + 'x'), h('b', { style: { color: total ? 'var(--gold)' : 'var(--green)' } }, total ? brl(total) : 'pago')),
        h('div', { class: 'sm-t mut' }, m.manual[id] !== undefined ? 'Valor definido à mão' : n ? detalhe(n, m.tabela) : 'Saldo de meses anteriores'),
        h('div', { class: 'row', style: { marginTop: '8px' } },
          total ? btn('Recebi', () => {
            a.antes = {};
            Object.keys(db.meses).filter(k => k <= mes && deve(k, id)).forEach(k => { const x = db.meses[k]; a.antes[k] = x.pago[id] || 0; x.pago[id] = valor(x, id); });
            salvar(); re();
          }, 'pri') : null,
          a.antes ? btn('Desfazer', () => { Object.entries(a.antes).forEach(([k, v]) => { db.meses[k].pago[id] = v; }); delete a.antes; salvar(); re(); }) : null,
          total ? zap : null,
          btn('Telefone', () => { const f = prompt('Telefone com DDD:', a.fone); if (f !== null) { a.fone = f.replace(/\D/g, ''); salvar(); re(); } }),
          btn('Valor', () => { const v = prompt('Valor do mês em R$ (vazio = automático):', ''); if (v === null) return; const c = Math.round(parseFloat(v.replace(',', '.')) * 100); if (c >= 0) m.manual[id] = c; else delete m.manual[id]; salvar(); re(); }),
          m.datas[dia] && m.datas[dia].includes(id) ? btn('Tirar do dia', () => { m.datas[dia] = m.datas[dia].filter(x => x !== id); delete m.manual[id]; salvar(); re(); }, 'sm dng') : null)));
    });

    el.appendChild(btn('Copiar lista do mês', () => copiar('VÔLEI – PAGAMENTO ' + mes.split('-').reverse().join('/') + '\n\n' +
      ids.filter(id => aulas(m, id)).map(id => '- ' + db.alunos[id].nome + ' — ' + aulas(m, id) + 'x — ' + brl(valor(m, id)) + (deve(mes, id) ? '' : ' (pago)')).join('\n')), 'pri'));

    const precos = m.tabela.map(([q, v]) => [campo({ type: 'number', min: 1 }, q), campo({ type: 'number', step: '0.5', min: 0 }, v / 100)]);
    precos.push([campo({ type: 'number', placeholder: 'novo: aulas' }), campo({ type: 'number', placeholder: 'R$' })]);
    el.appendChild(caixa(h('h3', {}, 'Preços (aulas / R$)'), ...precos.map(p => h('div', { class: 'row', style: { flexWrap: 'nowrap' } }, ...p)),
      btn('Salvar preços', () => {
        const t = precos.map(([q, v]) => [+q.value, Math.round(+v.value * 100)]).filter(([q, v]) => q > 0 && v > 0);
        if (!t.some(p => p[0] === 1)) return toast('Mantenha o preço de 1 aula.', true);
        db.tabela = t; m.tabela = t.map(p => p.slice()); salvar(); re();
      })));

    const arq = h('input', { type: 'file', accept: '.json', style: { display: 'none' }, onchange: e => {
      const f = e.target.files[0]; if (!f) return;
      f.text().then(s => { const d = JSON.parse(s); if (!d.alunos || !d.meses) throw 0; db = Object.assign(vazio(), d); salvar(); re(); }).catch(() => toast('Arquivo inválido.', true));
    } });
    el.appendChild(h('div', { class: 'row', style: { marginTop: '14px' } },
      btn('Backup do cofrinho', () => { const a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(db)], { type: 'application/json' })), download: 'cofrinho-' + hoje() + '.json' }); document.body.appendChild(a); a.click(); a.remove(); }),
      btn('Restaurar', () => arq.click()), arq));
  };
  RV.calcular = calcular; RV.detalhe = detalhe;
})();
