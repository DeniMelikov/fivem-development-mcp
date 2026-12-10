# fivem-development-mcp

[![CI](https://github.com/DeniMelikov/fivem-development-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/DeniMelikov/fivem-development-mcp/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/DeniMelikov/fivem-development-mcp?label=release)](https://github.com/DeniMelikov/fivem-development-mcp/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Node.js ≥ 20](https://img.shields.io/badge/node-%E2%89%A5%2020-339933)
![FiveM](https://img.shields.io/badge/FiveM-dev%20server%20only-orange)

**Laissez Claude coder, tester et corriger vos scripts FiveM tout seul, sur votre serveur de développement.**

> ⚠️ **Outil pour serveur de développement uniquement.** Il donne à une IA le contrôle de votre serveur FiveM. Ne l'installez jamais sur un serveur de production ou ouvert au public.

Gratuit, open source (MIT), 100 % local : aucune clé d'API, aucun service externe.

## ⬇️ Téléchargements

| Quoi | Lien | À quoi ça sert |
|---|---|---|
| **Ressource FiveM** `fivem-mcp-bridge` | [**Télécharger le zip**](https://github.com/DeniMelikov/fivem-development-mcp/releases/latest/download/fivem-mcp-bridge.zip) | La petite ressource à mettre dans votre serveur. Le bouton **Relier** de l'installation la met en place tout seul : le zip sert si vous préférez l'installer à la main. |
| **Programme MCP** `fivem-development-mcp` | [Code source](https://github.com/DeniMelikov/fivem-development-mcp) (npm bientôt) | Le programme que Claude lance. Voir l'[installation pas à pas](#installation-pas-à-pas). |
| **Toutes les versions** | [Releases](https://github.com/DeniMelikov/fivem-development-mcp/releases) | Notes de version et anciens fichiers. |

Le badge **CI** ci-dessus est vert quand tous les tests automatiques passent sur Windows et Linux : cliquez dessus pour voir le détail.

---

## Sommaire

1. [À quoi ça sert](#à-quoi-ça-sert)
2. [Comment ça marche](#comment-ça-marche)
3. [Ce qu'il vous faut](#ce-quil-vous-faut)
4. [Installation pas à pas](#installation-pas-à-pas)
5. [Utilisation](#utilisation)
6. [Liste des outils](#liste-des-outils)
7. [Configuration](#configuration)
8. [Sécurité](#sécurité)
9. [Problèmes fréquents](#problèmes-fréquents)
10. [Désinstaller](#désinstaller)
11. [Contenu du dépôt](#contenu-du-dépôt)

---

## À quoi ça sert

Normalement, quand Claude vous écrit un script FiveM, c'est **vous** qui devez redémarrer la ressource, lire les erreurs dans la console et les recopier à Claude.

Avec cet outil, **Claude le fait lui-même**, en boucle :

```
écrire le code → redémarrer la ressource → lire les erreurs → corriger → recommencer
```

Vous lui dites par exemple : *« Corrige le script sirp-garage, redémarre-le et vérifie qu'il n'y a plus d'erreur »*, et il s'en occupe.

## Comment ça marche

Il y a deux pièces, qui se parlent uniquement **sur votre PC** :

```
┌──────────┐     ┌────────────────────────┐     ┌──────────────────────────────┐
│  Claude  │ ←→  │  fivem-development-mcp │ ←→  │  Votre serveur FiveM         │
│          │     │  (petit programme sur  │     │  + la ressource              │
│          │     │   votre PC)            │     │    « fivem-mcp-bridge »      │
└──────────┘     └────────────────────────┘     └──────────────────────────────┘
```

1. **La ressource `fivem-mcp-bridge`** tourne dans votre serveur FiveM comme n'importe quelle ressource. Elle note tout ce qui s'affiche dans la console et sait exécuter des commandes (démarrer une ressource, etc.).
2. **Le programme `fivem-development-mcp`** est lancé automatiquement par Claude. Il donne à Claude des « outils » (lire la console, redémarrer une ressource…) et transmet les demandes à la ressource.
3. Les deux partagent une **clé secrète**, créée à l'installation. Sans cette clé, la ressource refuse tout. Elle refuse aussi toute demande qui ne vient pas de votre propre PC.

## Ce qu'il vous faut

- Un **serveur FiveM de développement** sur votre PC (Windows ou Linux).
- **Node.js 20 ou plus récent** : [nodejs.org](https://nodejs.org) (prenez la version « LTS »).
- **Claude Code** ou **Claude Desktop**.

## Installation pas à pas

### Étape 1 : récupérer l'outil

> Le paquet npm n'est pas encore publié. En attendant, installez-le depuis le code source :

```bash
git clone https://github.com/DeniMelikov/fivem-development-mcp.git
cd fivem-development-mcp
npm install
npm run build
```

### Étape 2 : brancher l'outil à Claude

**Claude Code** (dans un terminal) :

```bash
claude mcp add fivem -- node "C:/chemin/vers/fivem-development-mcp/mcp-server/dist/index.js"
```

(Une fois publié sur npm : `claude mcp add fivem -- npx -y fivem-development-mcp`.)

**Claude Desktop** : ouvrez le fichier `%APPDATA%\Claude\claude_desktop_config.json` et ajoutez :

```json
{
  "mcpServers": {
    "fivem": {
      "command": "node",
      "args": ["C:/chemin/vers/fivem-development-mcp/mcp-server/dist/index.js"]
    }
  }
}
```

Puis redémarrez Claude Desktop.

### Étape 3 : relier votre serveur FiveM depuis la page web

Tant que Claude est ouvert, l'outil affiche une page sur votre PC : **http://127.0.0.1:2604**

1. Ouvrez cette adresse dans votre navigateur.
2. Collez le chemin du **dossier de votre serveur** (celui qui contient `server.cfg`), puis cliquez sur **Relier**.

> 💡 **Comment copier le chemin ?** Ouvrez le dossier de votre serveur dans l'Explorateur Windows, cliquez dans la barre d'adresse en haut, copiez (`Ctrl`+`C`), puis collez dans la page (`Ctrl`+`V`).
> Vous pouvez aussi faire un clic droit sur le dossier → « Copier en tant que chemin d'accès ».

C'est tout. En un clic, la page :

- crée une clé secrète et l'enregistre dans `~/.fivem-development-mcp/.env` (votre dossier utilisateur) ;
- installe la petite ressource `fivem-mcp-bridge` dans `resources/[mcp]/` de votre serveur ;
- ajoute ces deux lignes en haut de votre `server.cfg` :

  ```cfg
  add_ace resource.fivem-mcp-bridge command allow   # l'autorise à taper des commandes (refresh, ensure…)
  ensure fivem-mcp-bridge                           # la démarre avec le serveur
  ```

- ajoute le fichier de clé à votre `.gitignore`, s'il existe.

**Pour changer de serveur**, collez simplement un autre chemin et cliquez à nouveau sur **Relier**.

> Sans Claude ouvert, vous pouvez afficher la même page avec : `node mcp-server/dist/index.js setup`
> Ou tout faire en une commande, sans page : `node mcp-server/dist/index.js setup --server "C:\chemin\vers\mon-serveur"`

> **Installer la ressource à la main (facultatif)** : téléchargez [fivem-mcp-bridge.zip](https://github.com/DeniMelikov/fivem-development-mcp/releases/latest/download/fivem-mcp-bridge.zip), dézippez-le dans le dossier `resources/` de votre serveur, puis cliquez quand même sur **Relier** : c'est lui qui crée la clé secrète et ajoute les deux lignes dans `server.cfg`.

> ⚠️ Votre `server.cfg` doit contenir `sv_master1 ""` (serveur non listé publiquement) ou `sv_lan 1`. Sinon, la ressource refuse de fonctionner, par sécurité. La page vous le signale.

### Étape 4 : vérifier

1. Démarrez (ou redémarrez) votre serveur FiveM.
2. Sur la page **http://127.0.0.1:2604**, toutes les lignes de la partie « État » passent au vert ✓, dont « Connexion au serveur FiveM : OK ».
3. Demandez à Claude : **« Vérifie le statut du serveur FiveM »**.

C'est prêt.

## Utilisation

Parlez normalement à Claude. Exemples :

- *« Montre-moi les erreurs de la console serveur des 5 dernières minutes. »*
- *« Redémarre `sirp-garage` et dis-moi s'il y a des erreurs. »*
- *« Ajoute une commande /heal dans `sirp-admin`, redémarre la ressource et vérifie qu'elle charge sans erreur. »*
- *« Lance la commande `refresh` puis liste les ressources arrêtées. »*

Claude choisit tout seul les bons outils.

## Liste des outils

| Outil | Ce qu'il fait |
|---|---|
| `status` | Serveur en ligne ?, bridge joignable ?, joueurs connectés, nombre de ressources. |
| `server_console_read` | Lit la console serveur, avec filtres (erreurs seulement, une ressource, une regex). |
| `server_console_wait` | Attend qu'une ligne précise apparaisse dans la console. |
| `server_command` | Tape une commande dans la console serveur (ex. `refresh`, `say bonjour`). |
| `resource_list` | Liste les ressources et leur état. |
| `resource_start` | Démarre une ressource, attend qu'elle tourne et remonte ses erreurs. |
| `resource_stop` | Arrête une ressource. |
| `resource_restart` | Redémarre une ressource après une modification et remonte ses erreurs. |

**En jeu (le joueur)**

| Outil | Ce qu'il fait |
|---|---|
| `client_console_read` | Lit la console F8 du jeu (prints, erreurs de scripts client, NUI), même fermée. |
| `client_console_wait` | Attend qu'une ligne précise apparaisse dans la console F8. |
| `client_command` | Tape une commande dans la F8 du joueur (ex. `e dance`). |
| `player_get` | Position, rue, vie, armure, arme, véhicule du joueur. |
| `player_teleport` | Téléporte le joueur (coordonnées ou point GPS), avec son véhicule. |
| `client_screenshot` | Capture de l'écran du joueur, que Claude regarde (recadrage possible). Nécessite `screenshot-basic`. |
| `native_call` | Appelle une native, côté client ou serveur. |
| `event_trigger` | Déclenche un event, envoyé par le joueur ou par le serveur. |
| `export_call` | Appelle un export d'une ressource, côté client ou serveur. |
| `wait` | Attend quelques millisecondes entre deux actions. |

> Tout passe par le bridge : rien à ajouter dans vos scripts, et le jeu n'a pas besoin d'être au premier plan (vous pouvez continuer à utiliser votre PC). Seule la console F8 est lue dans les fichiers de log de FiveM : il faut que le MCP tourne **sur le même PC Windows que le jeu**. La capture d'écran montre le jeu et les menus NUI, mais pas la console F8 elle-même.

Prochainement : plusieurs joueurs, dashboard en direct sur la page web, traceur d'events, inspecteur NUI, ESX / QBCore / ox, base de données, documentation des natives… Voir [CHANGELOG.md](CHANGELOG.md).

## Configuration

Tout se règle dans `~/.fivem-development-mcp/.env` (créé par l'assistant). Modèle complet : [.env.example](.env.example).

| Variable | Par défaut | Rôle |
|---|---|---|
| `FIVEM_BRIDGE_URL` | `http://127.0.0.1:30120/fivem-mcp-bridge` | Adresse de la ressource bridge (le port est celui de votre serveur). |
| `FIVEM_BRIDGE_KEY` | *(générée)* | Clé secrète partagée. Ne la partagez jamais. |
| `FIVEM_RCON_PASSWORD` | *(vide)* | Facultatif : secours RCON si la ressource est arrêtée (mettez le même `rcon_password` dans `server.cfg`). |
| `DASHBOARD_PORT` | `2604` | Port de la page web (configuration, puis dashboard). |
| `FIVEM_ALLOW_CODE_EVAL` | `false` | Autoriser l'exécution de code Lua arbitraire. |
| `FIVEM_ALLOW_DB_WRITE` | `false` | Autoriser l'écriture en base de données. |
| `FIVEM_ALLOW_KICK_BAN` | `false` | Autoriser kick/ban. |

Après une modification, redémarrez Claude (ou relancez `/mcp` dans Claude Code).

## Sécurité

- Tout fonctionne **uniquement sur votre PC** (`127.0.0.1`). La ressource refuse les requêtes venant du réseau, même avec la bonne clé.
- Une **clé secrète de 256 bits** protège la ressource. Après 20 mauvaises clés, elle se bloque une minute.
- La ressource **refuse de fonctionner sur un serveur listé publiquement** (il faut `sv_master1 ""` ou `sv_lan 1`). Pour forcer quand même (déconseillé) : `set mcp_allow_nonlocal true`.
- Les actions dangereuses (code arbitraire, écriture en base, kick/ban) sont **désactivées par défaut**.
- **Aucun secret dans ce dépôt** : la clé vit dans `~/.fivem-development-mcp/.env` et dans `bridge.key`, tous deux hors de Git.
- Chaque action de Claude est notée dans un journal : `~/.fivem-development-mcp/logs/`.

## Problèmes fréquents

**« SERVER_OFFLINE : The FiveM server is not reachable »**
Le serveur FiveM n'est pas démarré, ou il n'utilise pas le port 30120. Démarrez-le, ou corrigez le port dans `FIVEM_BRIDGE_URL`.

**« BRIDGE_NOT_STARTED »**
La ressource n'est pas lancée. Vérifiez la ligne `ensure fivem-mcp-bridge` dans `server.cfg`, ou tapez `ensure fivem-mcp-bridge` dans la console du serveur.

**« REFUSING TO WORK: this server may be listed publicly » dans la console**
Ajoutez `sv_master1 ""` dans `server.cfg`.

**« BRIDGE_UNAUTHORIZED »**
La clé de Claude ne correspond pas à celle de la ressource. Sur la page http://127.0.0.1:2604, cliquez à nouveau sur « Relier », puis redémarrez le serveur FiveM.

**« BRIDGE_TIMEOUT » juste après le démarrage du serveur**
Le serveur est encore en train de charger (gros mappings, véhicules…). Attendez quelques secondes.

**Les commandes `refresh` / `ensure` lancées par Claude n'ont aucun effet ou sont refusées**
Il manque `add_ace resource.fivem-mcp-bridge command allow` dans `server.cfg`.

## Désinstaller

1. Retirez les deux lignes `add_ace …` et `ensure fivem-mcp-bridge` de `server.cfg`.
2. Supprimez le dossier `resources/[mcp]/fivem-mcp-bridge`.
3. Supprimez le dossier `~/.fivem-development-mcp`.
4. Retirez l'outil de Claude : `claude mcp remove fivem` (ou supprimez le bloc dans la config de Claude Desktop).

## Contenu du dépôt

Ce projet est développé et maintenu uniquement par [DeniMelikov](https://github.com/DeniMelikov). Les propositions de modification du code (pull requests) ne sont pas acceptées. Un bug ou une idée ? [Ouvrez une issue](https://github.com/DeniMelikov/fivem-development-mcp/issues/new/choose).

| Dossier | Contenu |
|---|---|
| `mcp-server/` | Le programme MCP (TypeScript, Node.js ≥ 20). |
| `fivem-resource/` | La ressource FiveM `fivem-mcp-bridge` (Lua). |
| `docs/` | Documentation complémentaire. |

## Licence

[MIT](LICENSE) © DeniMelikov
