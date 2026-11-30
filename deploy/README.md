# Deploy na VPS

O site é estático: o nginx entrega arquivos e não executa nada. Mesmo assim,
a VPS é o alvo mais valioso do projeto: quem trocar o JavaScript ou o WASM
servido por ela pode fazer o gerador produzir frases previsíveis, e nenhum
visitante perceberia. Este guia parte desse risco.

Testado com Ubuntu 24.04 (nginx 1.24). Troque `wallet.example.com` pelo seu
domínio e `203.0.113.10` pelo IP da VPS.

## 1. A máquina

Use uma VPS só para este site. Nada de painel, banco ou outro serviço nela.

Como root, uma vez:

```bash
apt update && apt full-upgrade -y
apt install -y nginx certbot ufw unattended-upgrades fail2ban
dpkg-reconfigure -plow unattended-upgrades   # atualizações de segurança automáticas

# Um usuário para entrar e um para publicar. Nenhum dos dois é o root.
adduser --disabled-password --gecos "" admin
usermod -aG sudo admin
adduser --disabled-password --gecos "" deploy
# Copie sua chave pública (a do Windows fica em %USERPROFILE%\.ssh\id_ed25519.pub)
install -d -m 700 -o admin  -g admin  /home/admin/.ssh
install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
# cole a chave em /home/admin/.ssh/authorized_keys e /home/deploy/.ssh/authorized_keys,
# depois: chmod 600 nos dois arquivos e chown para o dono de cada pasta.
passwd admin   # senha para o sudo; o SSH não aceita senha
```

SSH só com chave, sem root, sem senha. Crie `/etc/ssh/sshd_config.d/10-hardening.conf`:

```
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
AllowUsers admin deploy
X11Forwarding no
AllowTcpForwarding no
```

Teste numa **segunda** janela antes de fechar a primeira:

```bash
sshd -t && systemctl reload ssh
ssh admin@203.0.113.10   # em outra janela: tem que entrar
```

Firewall:

```bash
ufw default deny incoming
ufw default allow outgoing
ufw limit OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw enable
```

## 2. Pastas e permissões

```bash
install -d -o deploy -g deploy -m 755 /srv/paperwallet /srv/paperwallet/releases
install -d -m 755 /var/www/letsencrypt
```

Os arquivos do site pertencem ao `deploy`. O nginx (`www-data`) só lê: se o
nginx for comprometido, ele não consegue alterar o site.

## 3. Certificado TLS

Leve os dois arquivos do nginx para a VPS (do seu computador, na raiz do repo):

```bash
scp deploy/nginx/*.conf admin@203.0.113.10:~/
```

Na VPS, como root (`sudo -i`):

```bash
cp ~admin/paperwallet-security-headers.conf /etc/nginx/snippets/
cp ~admin/paperwallet.conf /etc/nginx/sites-available/
sed -i 's/wallet.example.com/SEU.DOMINIO/g' /etc/nginx/sites-available/paperwallet.conf
```

Na primeira vez o certificado ainda não existe e o `nginx -t` falha no bloco
443. Obtenha o certificado com um site temporário só na porta 80:

```bash
cat > /etc/nginx/sites-available/acme-temp.conf <<'EOF'
server {
    listen 80;
    server_name SEU.DOMINIO;
    location ^~ /.well-known/acme-challenge/ { root /var/www/letsencrypt; }
}
EOF
rm -f /etc/nginx/sites-enabled/default
ln -s /etc/nginx/sites-available/acme-temp.conf /etc/nginx/sites-enabled/
nginx -t && systemctl reload nginx
certbot certonly --webroot -w /var/www/letsencrypt -d SEU.DOMINIO

# Agora o site de verdade
rm /etc/nginx/sites-enabled/acme-temp.conf
ln -s /etc/nginx/sites-available/paperwallet.conf /etc/nginx/sites-enabled/
nginx -t && systemctl reload nginx
```

A renovação automática do certbot usa o mesmo `--webroot`. Para o nginx
carregar o certificado novo:

```bash
echo 'systemctl reload nginx' > /etc/letsencrypt/renewal-hooks/deploy/reload-nginx.sh
chmod +x /etc/letsencrypt/renewal-hooks/deploy/reload-nginx.sh
certbot renew --dry-run
```

## 4. Publicar

No seu computador (Git Bash ou WSL), na raiz do repositório:

```bash
cd web/react-app
npm ci
npm run test:ci
npm run build
cd ../..
bash deploy/deploy.sh deploy@203.0.113.10 https://SEU.DOMINIO
```

O script envia o build como um release novo, confere o SHA-256 de cada
arquivo no servidor, troca o link `current` de uma vez e então pede ao site
os cabeçalhos e o `index.html`. Se algum cabeçalho de segurança faltar ou o
`index.html` não for o que foi enviado, ele volta para o release anterior.

Anote o SHA-256 do `index.html` que ele imprime. O `index.html` aponta para
os outros arquivos pelo hash do nome, então esse valor identifica a versão.

**Voltar uma versão à mão:**

```bash
ssh deploy@203.0.113.10
cd /srv/paperwallet && ls releases
ln -sfn releases/<anterior>/site .current.new && mv -T .current.new current
```

## 5. Conferir de fora

```bash
curl -sI https://SEU.DOMINIO/ | grep -iE 'content-security|strict-transport|x-frame|cache-control'
curl -s -o /dev/null -w '%{http_code}\n' -X POST https://SEU.DOMINIO/   # 405
curl -s -o /dev/null -w '%{http_code}\n' https://SEU.DOMINIO/.git/config # 404
```

Também vale passar o domínio em securityheaders.com e ssllabs.com/ssltest.

## 6. Vigiar

- **Integridade:** periodicamente, compare o que está no ar com o release:
  `ssh deploy@VPS 'cd /srv/paperwallet/current && sha256sum --quiet -c ../SHA256SUMS && echo ok'`.
  Melhor ainda: compare de fora, baixando o `index.html` e conferindo o hash
  anotado no deploy.
- **Logs:** o nginx grava acesso sem IP e sem query string (formato
  `paperwallet`). Quem gera carteira aqui não concordou em ter o IP guardado.
  O `fail2ban` cuida do SSH com o padrão do Ubuntu.
- **Atualizações:** `unattended-upgrades` aplica as de segurança. Reinicie
  quando `/var/run/reboot-required` existir.
- **Acesso:** só as chaves em `authorized_keys`. Revise de tempos em tempos.

## O que este deploy não resolve

- Quem controla a VPS controla o código que cada visitante executa. O
  conselho mais forte para quem vai guardar valor alto continua sendo:
  baixar o build, conferir o hash, desligar a rede e gerar a carteira
  offline.
- O `vercel.json` não vale aqui. Os cabeçalhos vêm de
  `paperwallet-security-headers.conf`, e o teste
  `web/react-app/e2e/headers.spec.js` confere que os dois dizem a mesma coisa.
