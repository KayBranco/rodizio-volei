/* gate.js — acesso por código com validade, conferido no Supabase. */
(function () {
  'use strict';
  const RV = window.RV, { h, toast } = RV.UI, KEY = 'rv-acesso';
  const URL_ = 'https://xnvhbmoywdpmbflkwxdq.supabase.co/rest/v1/rpc/validar';
  const CHAVE = 'sb_publishable_SmvfiYVdYVbXxCYcrQuydg_TWSsYEtl'; // chave pública
  let conferido = false;
  const ler = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } };
  const gravar = s => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* sem armazenamento */ } };
  // vale offline até vencer; atrasar o relógio do aparelho invalida
  const valido = s => !!s.expira && Date.now() < Date.parse(s.expira) && Date.now() > (s.visto || 0) - 36e5;

  async function consultar(codigo) {
    const r = await fetch(URL_, { method: 'POST', headers: { apikey: CHAVE, 'Content-Type': 'application/json' }, body: JSON.stringify({ codigo }) });
    if (!r.ok) throw new Error(r.status);
    return r.json(); // data de vencimento, ou null se inválido/vencido
  }

  function revalidar(s) {
    if (conferido) return;
    conferido = true;
    consultar(s.codigo).then(expira => {
      gravar({ codigo: s.codigo, expira, visto: Date.now() });
      if (expira !== s.expira) RV.render(); // renovado ou cancelado
    }).catch(() => { /* sem internet: segue com a data salva */ });
  }

  RV.bloqueio = function (app) {
    const s = ler();
    if (valido(s)) { gravar(Object.assign(s, { visto: Math.max(Date.now(), s.visto || 0) })); revalidar(s); return false; }
    const campo = h('input', { placeholder: 'Código de acesso', autocapitalize: 'characters', autocomplete: 'off' });
    campo.value = s.codigo || '';
    const entrar = h('button', { class: 'pri', onclick: async () => {
      const codigo = campo.value.trim().toUpperCase();
      if (!codigo) return toast('Digite o código.', true);
      entrar.disabled = true;
      try {
        const expira = await consultar(codigo);
        if (expira) { gravar({ codigo, expira, visto: Date.now() }); conferido = true; RV.render(); return; }
        toast('Código inválido ou vencido.', true);
      } catch (e) { toast('Não consegui conferir. Verifique a internet.', true); }
      entrar.disabled = false;
    } }, 'Entrar');
    app.appendChild(h('div', { style: { maxWidth: '360px', margin: '15vh auto', display: 'grid', gap: '10px' } },
      h('h1', {}, 'Rodízio de Vôlei'),
      h('div', { class: 'mut' }, s.codigo ? 'Seu acesso venceu. Renove para continuar.' : 'Digite o código que você recebeu.'),
      campo, entrar,
      // quem venceu não perde os dados
      localStorage.getItem('rv-cofrinho') ? h('button', { class: 'sm ghost', onclick: () => {
        const a = h('a', { href: URL.createObjectURL(new Blob([localStorage.getItem('rv-cofrinho')], { type: 'application/json' })), download: 'cofrinho-backup.json' });
        document.body.appendChild(a); a.click(); a.remove();
      } }, 'Baixar meus dados') : null));
    return true;
  };

  RV.avisoAcesso = function () {
    const s = ler(), dias = Math.ceil((Date.parse(s.expira) - Date.now()) / 864e5);
    const data = new Date(s.expira).toLocaleDateString('pt-BR');
    return h('div', { class: dias <= 3 ? 'banner' : 'sm-t mut', style: { marginBottom: '10px' } },
      dias <= 3 ? 'Seu acesso vence em ' + data + '. Renove para não parar.' : 'Acesso válido até ' + data);
  };
})();
