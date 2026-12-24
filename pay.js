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
  function salvar() { try { localStorage.setItem(KEY, JSON.stringify(db)); if (RV.cofrinhoMudou) RV.cofrinhoMudou(); } catch (e) { toast('Não consegui salvar neste aparelho.', true); } }
  RV.cofrinhoRecarregar = () => { db = ler(); };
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

  /* Reconhecimento de nomes: decide sozinho só quando há certeza; na dúvida, pergunta. */
  const limpo = n => chave(n).replace(/[().,]/g, ' ').replace(/\s+/g, ' ').trim();
  // "de ouvido": Thiago = Tiago, Gabriell = Gabriel. Iniciais ("H") ficam intactas.
  const som = p => p.length < 3 ? p : p.replace(/h/g, '').replace(/y/g, 'i').replace(/(.)\1/g, '$1');
  const partes = n => limpo(n).split(' ').map(som);
  const sobrenomeBate = (a, b) => a.slice(0, Math.min(a.length, b.length)).every((p, i) => p === b[i] || ((p.length === 1 || b[i].length === 1) && p[0] === b[i][0]));
  function umaLetra(a, b) {
    if (Math.min(a.length, b.length) < 4) return false;
    let i = 0; while (i < a.length && a[i] === b[i]) i++;
    return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i);
  }
  const apelido = (a, b) => Math.min(a.length, b.length) >= 3 && (a.startsWith(b) || b.startsWith(a));

  // devolve {id} (certeza), {duvida:[ids]} (perguntar) ou {} (aluno novo)
  function resolver(alunos, apelidos, nome, ocupados) {
    const k = limpo(nome), [p, ...resto] = partes(nome);
    const livres = Object.keys(alunos).filter(id => !ocupados.has(id));
    const info = id => partes(alunos[id].nome);
    const xaras = livres.filter(id => info(id)[0] === p);
    const exato = livres.find(id => partes(alunos[id].nome).join(' ') === [p, ...resto].join(' '));
    if (exato) return { id: exato };
    const a = apelidos[k];
    if (a && livres.includes(a) && (resto.length || !xaras.some(id => id !== a))) return { id: a };
    if (xaras.length) {
      if (!resto.length) return { duvida: xaras };
      const comp = xaras.filter(id => info(id).length > 1 && sobrenomeBate(resto, info(id).slice(1)));
      if (comp.length === 1) return { id: comp[0] };
      if (comp.length) return { duvida: comp };
      const semSobrenome = xaras.filter(id => info(id).length === 1);
      return semSobrenome.length ? { duvida: semSobrenome } : {};
    }
    const parecidos = livres.filter(id => {
      const [q, ...r] = info(id);
      return (umaLetra(p, q) || apelido(p, q)) && (!resto.length || !r.length || sobrenomeBate(resto, r));
    });
    return parecidos.length ? { duvida: parecidos } : {};
  }

  function novo(nome) {
    let k = limpo(nome); while (db.alunos[k]) k += '+';
    db.alunos[k] = { nome: nome.trim(), fone: '' }; return k;
  }
  function usar(id, nome) {
    const k = limpo(nome);
    if (k !== limpo(db.alunos[id].nome)) {
      db.apelidos[k] = id;
      // guarda o nome mais completo: "Rafael C" vira "Rafael Cardoso"
      const a = partes(db.alunos[id].nome), b = partes(nome);
      if (a[0] === b[0] && b.length > 1 && b.join('').length > a.join('').length) db.alunos[id].nome = nome.trim();
    }
    return id;
  }
  function presenca(m, data, id) {
    const l = m.datas[data] || (m.datas[data] = []);
    if (!l.includes(id)) { l.push(id); delete m.manual[id]; }
  }
  // apaga um aluno: só de um mês (k = 'AAAA-MM') ou de tudo (sem k)
  function apagar(dados, id, k) {
    (k ? [k] : Object.keys(dados.meses)).forEach(mk => {
      const m = dados.meses[mk]; if (!m) return;
      Object.keys(m.datas).forEach(d => { m.datas[d] = m.datas[d].filter(x => x !== id); });
      delete m.extra[id]; delete m.manual[id]; delete m.pago[id];
      Object.keys(m.resolvidos || {}).forEach(c => { if (m.resolvidos[c] === id) delete m.resolvidos[c]; });
    });
    if (k) return;
    delete dados.alunos[id];
    Object.keys(dados.apelidos || {}).forEach(a => { if (dados.apelidos[a] === id) delete dados.apelidos[a]; });
    (dados.duvidas || []).forEach(d => { d.ids = d.ids.filter(x => x !== id); });
  }
  const temOutrosMeses = (dados, id, k) => Object.keys(dados.meses).some(mk => {
    const m = dados.meses[mk];
    return mk !== k && (m.extra[id] || m.pago[id] || m.manual[id] !== undefined || Object.values(m.datas).some(l => l.includes(id)));
  });
  function pedirExclusao(id, re) {
    const nome = db.alunos[id].nome, k = mes, outros = temOutrosMeses(db, id, k);
    const feito = (chaveMes, msg) => () => { apagar(db, id, chaveMes); salvar(); re(); toast(msg); };
    RV.UI.modal('Excluir ' + nome + '?', h('p', { class: 'mut' }, outros
      ? 'Este nome tem registros em outros meses. Você pode tirar só deste mês (' + k.split('-').reverse().join('/') + ') ou apagar de vez, com todas as presenças e pagamentos. Apagar de vez não dá para desfazer.'
      : 'O nome, as presenças e os pagamentos dele serão apagados. Não dá para desfazer.'), [
      { label: 'Cancelar' },
      outros ? { label: 'Só deste mês', fn: feito(k, nome + ' saiu deste mês.') } : null,
      { label: outros ? 'Apagar de vez' : 'Excluir', cls: 'pri dng', fn: feito(null, nome + ' foi excluído.') }
    ].filter(Boolean));
  }
  // arrastar o cartão para a esquerda mostra o botão Excluir (toque); o ✕ no cartão faz o mesmo
  function deslizavel(cartao, excluir) {
    const L = 96, fundo = h('button', { class: 'apagar', tabindex: '-1', 'aria-hidden': 'true', onclick: excluir }, 'Excluir');
    const caixa = h('div', { class: 'desliza' }, fundo, cartao);
    let x0 = 0, y0 = 0, base = 0, x = 0, gesto = null;
    const por = v => { x = v; cartao.style.transform = v ? 'translateX(' + v + 'px)' : ''; caixa.classList.toggle('aberto', v < 0); };
    cartao.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; base = x; gesto = null; }, { passive: true });
    cartao.addEventListener('touchmove', e => {
      const dx = e.touches[0].clientX - x0, dy = e.touches[0].clientY - y0;
      if (!gesto && Math.max(Math.abs(dx), Math.abs(dy)) > 8) gesto = Math.abs(dx) > Math.abs(dy) ? 'lado' : 'rolar';
      if (gesto !== 'lado') return;
      cartao.style.transition = 'none';
      por(Math.max(-L, Math.min(0, base + dx)));
    }, { passive: true });
    const soltar = () => { if (gesto !== 'lado') return; cartao.style.transition = ''; por(x < -L / 2 ? -L : 0); };
    cartao.addEventListener('touchend', soltar);
    cartao.addEventListener('touchcancel', soltar);
    return caixa;
  }
  // lança os nomes de um dia; primeiro os certos, para ninguém "roubar" o lugar de outro
  function lancar(m, data, nomes) {
    db.apelidos = db.apelidos || {};
    m.resolvidos = m.resolvidos || {};
    const ocupados = new Set(), resto = [];
    const unicos = [...new Map(nomes.map(n => [limpo(n), n])).values()].filter(n => limpo(n));
    unicos.forEach(n => {
      const ja = m.resolvidos[data + '|' + limpo(n)];
      const ex = db.alunos[ja] ? ja : Object.keys(db.alunos).find(id => partes(db.alunos[id].nome).join(' ') === partes(n).join(' '));
      if (ex && !ocupados.has(ex)) { ocupados.add(ex); presenca(m, data, usar(ex, n)); } else resto.push(n);
    });
    resto.sort((a, b) => partes(b).length - partes(a).length).forEach(n => {
      const r = resolver(db.alunos, db.apelidos, n, ocupados);
      if (r.duvida) {
        db.duvidas = db.duvidas || [];
        if (!db.duvidas.some(d => d.data === data && limpo(d.nome) === limpo(n))) db.duvidas.push({ data, nome: n.trim(), ids: r.duvida });
        return;
      }
      const id = r.id ? usar(r.id, n) : novo(n);
      ocupados.add(id); presenca(m, data, id);
    });
    return unicos.length;
  }
  function responder(d, id) {
    const m = M(d.data.slice(0, 7)), alvo = id ? usar(id, d.nome) : novo(d.nome);
    m.resolvidos = m.resolvidos || {};
    m.resolvidos[d.data + '|' + limpo(d.nome)] = alvo;
    presenca(m, d.data, alvo);
    db.duvidas = db.duvidas.filter(x => x !== d); salvar();
  }

  function colar(texto) {
    let linhas = texto.split('\n').map(l => l.trim());
    const data = linhas.map(l => l.match(/^\W*(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/)).find(Boolean);
    if (data) {
      const [, d, mm, a] = data, p = x => String(x).padStart(2, '0');
      let ano = a ? +a % 100 + 2000 : +hoje().slice(0, 4);
      if (!a && new Date(ano, mm - 1, d) - Date.now() > 7 * 864e5) ano--;
      dia = ano + '-' + p(mm) + '-' + p(d); mes = dia.slice(0, 7);
    }
    // se a mensagem tem lista numerada ou com marcadores, ignora título e cabeçalho
    const item = /^(?:\d+\s*[-.)º]|[-•])\s*/;
    if (linhas.some(l => item.test(l))) linhas = linhas.filter(l => item.test(l));
    const m = M(mes), nomes = []; let n = 0;
    for (let linha of linhas) {
      const ok = /✅|\(pago\)/i.test(linha);
      linha = linha.replace(/✅|\(pago\)|[\uFE0F*]/gi, '').replace(item, '').trim();
      if (!linha || linha.includes(':')) continue;
      const r = linha.match(/^(.+?)\s*[—–-]\s*(\d+)\s*x(?:.*?R\$\s*([\d.]+(?:,\d\d)?))?/i);
      if (r) { // lista de fechamento já pronta
        const achado = resolver(db.alunos, db.apelidos || {}, r[1], new Set()); db.apelidos = db.apelidos || {};
        const id = achado.id ? usar(achado.id, r[1]) : novo(r[1]); m.extra[id] = +r[2];
        n++;
        Object.keys(m.datas).forEach(d => { m.datas[d] = m.datas[d].filter(x => x !== id); });
        if (r[3]) m.manual[id] = Math.round(parseFloat(r[3].replace(/\./g, '').replace(',', '.')) * 100);
        m.pago[id] = ok ? valor(m, id) : 0;
      } else nomes.push(linha);
    }
    if (nomes.length) n += lancar(m, dia, nomes);
    salvar(); toast(n + ' nome(s) lançado(s) em ' + (data ? dia.split('-').reverse().join('/') : mes.split('-').reverse().join('/')) + '.');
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

    const br = d => d.slice(5).split('-').reverse().join('/');
    (db.duvidas || []).forEach(d => el.appendChild(caixa(
      h('b', {}, 'Quem é "' + d.nome + '" do dia ' + br(d.data) + '?'),
      h('div', { class: 'row', style: { marginTop: '8px' } },
        ...d.ids.filter(id => db.alunos[id]).map(id => btn(db.alunos[id].nome, () => { responder(d, id); re(); }, 'pri')),
        btn('Outra pessoa', () => { responder(d); re(); }),
        btn('Ignorar', () => { db.duvidas = db.duvidas.filter(x => x !== d); salvar(); re(); }, 'sm dng')))));

    const data = campo({ type: 'date', onchange: e => { if (e.target.value) { dia = e.target.value; mes = dia.slice(0, 7); re(); } } }, dia.startsWith(mes) ? dia : (dia = mes + '-01'));
    const txt = h('textarea', { rows: 5, placeholder: 'Cole a mensagem da lista, com data e nomes', style: { width: '100%', background: '#0a1028', color: 'var(--txt)', borderRadius: '10px', padding: '10px', font: 'inherit' } });
    el.appendChild(caixa(h('h3', {}, 'Lançar presença'), data, txt, btn('Lançar', () => { if (txt.value.trim()) { colar(txt.value); re(); } }, 'pri')));

    ids.forEach(id => {
      const a = db.alunos[id], total = ate(id), n = aulas(m, id);
      const msg = 'Oi, ' + a.nome + '! Vôlei: ' + n + ' aula(s) em ' + mes.split('-').reverse().join('/') + '. Total em aberto: ' + brl(total) + '.';
      const zap = h('a', { href: 'https://wa.me/' + (a.fone ? '55' + a.fone : '') + '?text=' + encodeURIComponent(msg), target: '_blank', rel: 'noopener' }, 'Cobrar no WhatsApp');
      const excluir = () => pedirExclusao(id, re);
      const cartao = caixa(
        h('div', { class: 'row sp', style: { flexWrap: 'nowrap' } },
          h('b', { style: { marginRight: 'auto', minWidth: 0, overflowWrap: 'anywhere' } }, a.nome + ' · ' + n + 'x'),
          h('b', { style: { color: total ? 'var(--gold)' : 'var(--green)' } }, total ? brl(total) : 'pago'),
          h('button', { class: 'sm ghost x-nome', title: 'Excluir nome', 'aria-label': 'Excluir ' + a.nome, onclick: excluir }, '✕')),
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
          m.datas[dia] && m.datas[dia].includes(id) ? btn('Tirar do dia', () => { m.datas[dia] = m.datas[dia].filter(x => x !== id); delete m.manual[id]; salvar(); re(); }, 'sm dng') : null));
      el.appendChild(deslizavel(cartao, excluir));
    });

    el.appendChild(btn('Copiar lista do mês', () => (db.duvidas || []).some(d => d.data.startsWith(mes)) ? toast('Responda antes os nomes em dúvida.', true) : copiar('VÔLEI – PAGAMENTO ' + mes.split('-').reverse().join('/') + '\n\n' +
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
    if (RV.cartaoNuvem) el.appendChild(RV.cartaoNuvem());
  };
  RV.calcular = calcular; RV.detalhe = detalhe; RV.resolver = resolver; RV.apagarAluno = apagar;
})();
