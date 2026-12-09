# fivem-development-mcp

> **Outil pour serveur de développement uniquement.** Il donne à une IA le contrôle complet d'un serveur FiveM et de ses clients. Ne l'utilisez jamais sur un serveur de production.

Un serveur MCP (Model Context Protocol) qui permet à Claude (Claude Code et Claude Desktop) de voir, contrôler et tester en direct votre **serveur FiveM de développement local** : écrire le code → redémarrer la ressource → lire les erreurs → tester en jeu → corriger, en boucle.

100 % gratuit et local : aucune clé d'API, aucun service externe. Tout écoute sur `127.0.0.1` par défaut.

🇬🇧 [Read in English](README.md)

## État

En cours de développement (étape 1 : fondations). Voir [CHANGELOG.md](CHANGELOG.md).

## Démarrage rapide (étape 1)

```bash
npx fivem-development-mcp setup      # génère la clé partagée, le .env et installe la ressource
claude mcp add fivem -- npx -y fivem-development-mcp
```

Puis dans `server.cfg` :

```cfg
add_ace resource.fivem-mcp-bridge command allow
ensure fivem-mcp-bridge
```

## Sécurité

- Tout écoute uniquement sur `127.0.0.1` par défaut.
- Le bridge n'accepte que les requêtes locales portant la clé secrète partagée.
- Le bridge refuse de démarrer sur un serveur listé publiquement (il exige `sv_master1 ""` ou `sv_lan 1`), sauf si `mcp_allow_nonlocal true` est défini.
- Les actions dangereuses (code arbitraire, écriture en base, kick/ban) sont désactivées par défaut.
- Aucun secret dans ce dépôt : tout va dans `.env` (voir `.env.example`).

## Licence

[MIT](LICENSE) © DeniMelikov
