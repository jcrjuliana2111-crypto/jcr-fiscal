const $ = i => document.getElementById(i), pedir = m => chrome.runtime.sendMessage(m);
async function mostrar() { const r = await pedir({ acao: 'quem' }), e = r.dados && r.dados.email; $('login').hidden = !!e; $('ok').hidden = !e; $('quem').textContent = e || ''; }
$('login').addEventListener('submit', async ev => { ev.preventDefault(); $('erro').textContent = 'Entrando…'; const r = await pedir({ acao: 'entrar', email: $('email').value.trim(), senha: $('senha').value }); $('senha').value = ''; $('erro').textContent = r.erro || ''; if (!r.erro) mostrar(); });
$('sair').onclick = async () => { await pedir({ acao: 'sair' }); mostrar(); };
$('wa').onclick = () => chrome.tabs.create({ url: 'https://web.whatsapp.com/' });
$('crm').onclick = () => chrome.tabs.create({ url: 'https://jcrjuliana2111-crypto.github.io/jcr-fiscal/crm/' });
mostrar();
