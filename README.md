# Solo Mining Monitor para Umbrel

Loja de apps da comunidade do umbrelOS com um único app: um painel web para mineradores Bitaxe / AxeOS na rede local. É a versão web do app de barra de menu do macOS, com o mesmo resumo da frota e um card por minerador.

O servidor consulta os mineradores o tempo todo e guarda os últimos 10 minutos em memória, então os gráficos já abrem preenchidos. Só o app fala com os mineradores; o navegador fala apenas com o Umbrel.

## Instalar

1. No Umbrel: App Store, menu `⋯`, Community App Stores, e cole o endereço deste repositório.
2. Instale o Solo Mining Monitor e abra (porta 4847, atrás do login do Umbrel).
3. Em Configurações, informe o nome e o IP de cada minerador.

Fora de casa, abra pelo Tailscale: `http://<nome-do-umbrel-no-tailscale>:4847`. Não é preciso abrir portas no roteador. O link "AxeOS" de cada card aponta para o IP local do minerador, então só abre fora de casa se o Tailscale também anunciar a rede local (subnet router).

## Estrutura

- `solo-mining-monitor/docker-compose.yml`, `umbrel-app.yml`: pacote do Umbrel. Usa a imagem oficial do Node, sem build e sem dependências npm.
- `solo-mining-monitor/hooks/app/`: código do app. Fica em `hooks/` porque as atualizações do umbrelOS só copiam `docker-compose.yml`, templates, `exports.sh` e `hooks/`.
- A configuração fica em `data/config/config.json`, dentro dos dados do app.

Para publicar uma mudança, aumente `version` em `umbrel-app.yml`.

## Regras de saúde

- Offline: a última consulta falhou (o card continua com os últimos dados, esmaecidos).
- Sem dados recentes: dados mais velhos que 2 × intervalo + timeout.
- Quente: `overheat_mode` ativo, ASIC ≥ 70 °C ou VRM ≥ 90 °C.
- Atenção: ASIC ≥ 65 °C, VRM ≥ 80 °C, shares rejeitadas ≥ 2% ou um domínio do ASIC parado há mais de 1 minuto.

## Desenvolvimento

Precisa só do Node 22.

```sh
node --test 'test/*.test.mjs'
HOST=127.0.0.1 CONFIG_PATH=/tmp/config.json PORT=4847 node solo-mining-monitor/hooks/app/server.mjs
```
