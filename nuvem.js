/* nuvem.js — cópia do cofrinho no Supabase. Opcional: só funciona depois que o treinador liga. */
(function () {
  'use strict';
  const RV = window.RV, { h, toast, modal, confirmBox } = RV.UI;
  const KEY = 'rv-nuvem', DADOS = 'rv-cofrinho';
  let rodando = null, deNovo = false, espera = null, mudancas = 0, perguntando = false, situacao = '';

  function meta() {
    let m = {};
    try { m = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { /* ignora */ }
    const a = RV.acesso();
    return m.codigo === a.codigo ? m : { codigo: a.codigo, ligado: false, versao: 0, sujo: false };
  }
  const gravar = m => localStorage.setItem(KEY, JSON.stringify(m));
  const chamar = (funcao, corpo) => { const a = RV.acesso(); return RV.rpc(funcao, Object.assign({ p_codigo: a.codigo, p_aparelho: a.aparelho }, corpo)); };
  function avisar(texto) { situacao = texto; const e = document.getElementById('nuvem-situacao'); if (e) e.textContent = texto; }

  function aplicar(remoto) {
    localStorage.setItem(DADOS, JSON.stringify(remoto.dados));
    gravar(Object.assign(meta(), { versao: remoto.versao, sujo: false }));
    RV.cofrinhoRecarregar();
    if (location.hash === '#/cofrinho') RV.render();
  }
  function perguntar(remoto) {
    if (perguntando) return;
    perguntando = true;
    modal('Qual cofrinho manter?', h('p', { class: 'mut' }, 'Este aparelho e a nuvem têm mudanças diferentes. O que não for escolhido será substituído.'), [
      { label: 'O da nuvem', fn: () => { perguntando = false; aplicar(remoto); avisar('Cópia da nuvem carregada.'); } },
      { label: 'O deste aparelho', cls: 'pri', fn: () => { perguntando = false; gravar(Object.assign(meta(), { versao: remoto.versao, sujo: true })); sincronizar(); } }]);
  }

  async function passo() {
    const m = meta();
    if (!m.ligado || perguntando) return;
    const remoto = await chamar('cofrinho_ler'), local = localStorage.getItem(DADOS);
    if (remoto && remoto.versao !== meta().versao) {
      if (local && meta().sujo) return perguntar(remoto);
      aplicar(remoto);
    } else if (local && (meta().sujo || !remoto)) {
      const antes = mudancas;
      const versao = await chamar('cofrinho_salvar', { p_dados: JSON.parse(local), p_base: meta().versao || 0 });
      gravar(Object.assign(meta(), { versao, sujo: mudancas !== antes }));
      if (mudancas !== antes) deNovo = true;
    }
    avisar('Salvo na nuvem.');
  }
  function sincronizar() {
    if (rodando) { deNovo = true; return rodando; }
    rodando = passo().catch(e => {
      avisar(e.message === 'sem_acesso' ? 'Sem permissão para salvar. Confira se o acesso está válido.' : e.message === 'conflito' ? 'Há uma versão mais nova na nuvem. Abra o cofrinho de novo.' : 'Sem conexão com a nuvem. Tento de novo depois.');
    }).then(() => { rodando = null; if (deNovo) { deNovo = false; return sincronizar(); } });
    return rodando;
  }

  RV.cofrinhoMudou = () => {
    mudancas++;
    const m = meta();
    if (!m.ligado) return;
    gravar(Object.assign(m, { sujo: true }));
    avisar('Salvando…');
    clearTimeout(espera); espera = setTimeout(sincronizar, 1200);
  };

  RV.cartaoNuvem = () => {
    const m = meta();
    const ligar = () => { gravar(Object.assign(meta(), { ligado: true, versao: 0, sujo: !!localStorage.getItem(DADOS) })); RV.render(); sincronizar(); };
    const desligar = () => confirmBox('Apagar a cópia da nuvem? Os dados deste aparelho continuam aqui.', 'Apagar', () => {
      chamar('cofrinho_apagar').then(() => { gravar({ codigo: RV.acesso().codigo, ligado: false, versao: 0, sujo: false }); situacao = ''; RV.render(); toast('Cópia da nuvem apagada.'); })
        .catch(() => toast('Não consegui apagar. Verifique a internet.', true));
    });
    return h('div', { class: 'card', style: { marginTop: '14px' } }, h('h3', {}, 'Cópia na nuvem'),
      h('p', { class: 'sm-t mut', style: { marginTop: 0 } }, m.ligado ? 'Ligada: se trocar de celular, entre com o mesmo código para recuperar. ' : 'Guarda nomes, telefones e pagamentos dos seus alunos no nosso servidor, para você não perder se trocar de celular. ', h('a', { href: 'privacidade.html' }, 'Privacidade')),
      h('div', { class: 'row' }, m.ligado ? h('button', { class: 'sm dng', onclick: desligar }, 'Desligar e apagar da nuvem') : h('button', { class: 'sm pri', onclick: ligar }, 'Ligar cópia na nuvem'),
        h('span', { class: 'sm-t mut', id: 'nuvem-situacao', role: 'status' }, situacao)));
  };

  const aoAbrir = () => { if (location.hash === '#/cofrinho') sincronizar(); };
  window.addEventListener('hashchange', aoAbrir);
  window.addEventListener('online', sincronizar);
  window.addEventListener('load', () => { if (meta().sujo) sincronizar(); else aoAbrir(); });
})();
