#!/usr/bin/env python3
"""Gera crm/jcr-crm-whatsapp.zip (rodar depois de mudar a extensão). Com uma pasta como argumento, também copia para lá."""
import os, shutil, sys, zipfile
AQUI = os.path.dirname(os.path.abspath(__file__))
DESTINO = os.path.join(AQUI, '..', 'crm', 'jcr-crm-whatsapp.zip')
ARQUIVOS = ['manifest.json', 'background.js', 'painel.js', 'whatsapp.js', 'whatsapp.css', 'popup.html', 'popup.js', 'LEIA-ME.txt', 'icone16.png', 'icone48.png', 'icone128.png']
with zipfile.ZipFile(DESTINO, 'w', zipfile.ZIP_DEFLATED) as z:
    for nome in ARQUIVOS:
        info = zipfile.ZipInfo('jcr-crm-whatsapp/' + nome, date_time=(2026, 1, 1, 0, 0, 0))
        info.external_attr = 0o644 << 16
        with open(os.path.join(AQUI, nome), 'rb') as f:
            z.writestr(info, f.read(), zipfile.ZIP_DEFLATED)
print('ok:', os.path.normpath(DESTINO))
for pasta in sys.argv[1:]:
    alvo = os.path.join(pasta, 'jcr-crm-whatsapp'); os.makedirs(alvo, exist_ok=True)
    for nome in ARQUIVOS: shutil.copyfile(os.path.join(AQUI, nome), os.path.join(alvo, nome))
    print('ok:', alvo)
