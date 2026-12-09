// Configuration page of fivem-development-mcp.
// Talks only to the local MCP server that served this page (same origin).
'use strict';

const token = document.querySelector('meta[name="dashboard-token"]').content;
const $ = (id) => document.getElementById(id);

let inputTouched = false;

/** Creates an element with text content (never innerHTML with server data). */
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function check(kind, label, detail) {
  const li = el('li');
  const icons = { ok: '✓', warn: '!', err: '✕' };
  li.append(el('span', `icon ${kind}`, icons[kind]));
  const body = el('div');
  body.append(el('div', '', label));
  if (detail) body.append(el('div', 'detail', detail));
  li.append(body);
  return li;
}

function renderState(state) {
  $('version').textContent = `v${state.version}`;
  if (!inputTouched && state.serverDir && !$('server-path').value) $('server-path').value = state.serverDir;

  const list = $('checks');
  list.replaceChildren();

  if (!state.serverDir) {
    list.append(check('warn', 'Aucun serveur relié', 'Collez le dossier de votre serveur ci-dessus puis cliquez sur « Relier ».'));
  } else {
    const c = state.check;
    list.append(check('ok', 'Dossier du serveur', state.serverDir));
    list.append(c.serverCfg ? check('ok', 'server.cfg trouvé') : check('err', 'server.cfg introuvable', 'Le dossier a été déplacé ? Collez le nouveau chemin.'));
    list.append(
      c.resourceInstalled
        ? check('ok', `Ressource ${state.resourceName} installée`, c.resourceLinked ? 'Liée au code source (mode développeur)' : 'Copiée dans resources/[mcp]/')
        : check('err', `Ressource ${state.resourceName} absente`, 'Cliquez sur « Relier » pour l\'installer.'),
    );
    if (c.cfg) {
      list.append(
        c.cfg.hasEnsure && c.cfg.hasAce
          ? check('ok', 'Lignes ajoutées dans server.cfg', 'add_ace … command allow + ensure fivem-mcp-bridge')
          : check('err', 'Lignes manquantes dans server.cfg', 'Cliquez sur « Relier » pour les ajouter.'),
      );
      list.append(
        c.cfg.isUnlisted
          ? check('ok', 'Serveur non listé publiquement', 'sv_master1 "" ou sv_lan 1 présent')
          : check('err', 'Serveur peut-être listé publiquement', 'Ajoutez la ligne sv_master1 "" dans server.cfg : sinon le bridge refuse de fonctionner.'),
      );
    }
  }

  const b = state.bridge;
  if (b.ok) {
    list.append(check('ok', 'Connexion au serveur FiveM : OK', `${b.resources.started} ressources démarrées · ${b.players} joueur(s) · bridge v${b.version}`));
  } else if (!b.keyConfigured) {
    list.append(check('warn', 'Connexion au serveur FiveM : pas encore configurée'));
  } else if (b.code === 'SERVER_OFFLINE') {
    list.append(check('warn', 'Serveur FiveM éteint', 'Démarrez votre serveur (start.bat) : cette page se met à jour toute seule.'));
  } else if (b.code === 'BRIDGE_NOT_STARTED') {
    list.append(check('warn', 'Serveur allumé, mais le bridge ne tourne pas', 'Redémarrez le serveur, ou tapez « refresh » puis « ensure fivem-mcp-bridge » dans sa console.'));
  } else if (b.code === 'BRIDGE_UNAUTHORIZED') {
    list.append(check('err', 'Clé refusée par le bridge', 'Redémarrez le serveur FiveM pour qu\'il relise la nouvelle clé.'));
  } else if (b.code === 'BRIDGE_TIMEOUT') {
    list.append(check('warn', 'Le serveur ne répond pas encore', 'Il est peut-être en train de charger. Patientez quelques secondes.'));
  } else {
    list.append(check('err', 'Connexion au serveur FiveM impossible', b.error || ''));
  }

  $('refreshed').textContent = `mis à jour à ${new Date().toLocaleTimeString()}`;
}

async function refresh() {
  try {
    const res = await fetch('/api/state', { cache: 'no-store' });
    renderState(await res.json());
  } catch {
    $('refreshed').textContent = 'MCP arrêté ? (Claude fermé)';
  }
}

function showResult(ok, title, items, extra) {
  const box = $('result');
  box.hidden = false;
  box.className = `result ${ok ? 'ok' : 'err'}`;
  box.replaceChildren(el('div', 'title', title));
  if (items && items.length) {
    const ul = el('ul');
    for (const item of items) ul.append(el('li', '', item));
    box.append(ul);
  }
  if (extra && extra.length) {
    const ul = el('ul');
    for (const item of extra) ul.append(el('li', '', `⚠ ${item}`));
    box.append(ul);
  }
}

$('server-path').addEventListener('input', () => {
  inputTouched = true;
});

$('link-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const serverPath = $('server-path').value.trim();
  if (!serverPath) {
    showResult(false, 'Collez d\'abord le chemin du dossier de votre serveur.');
    return;
  }
  const button = $('link-button');
  button.disabled = true;
  button.textContent = 'En cours…';
  try {
    const res = await fetch('/api/link', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Dashboard-Token': token },
      body: JSON.stringify({ serverPath }),
    });
    const data = await res.json();
    if (data.ok) {
      showResult(true, 'Serveur relié ✓', data.report.steps, data.report.warnings);
      $('server-path').value = data.report.serverDir;
      inputTouched = false;
      renderState(data.state);
    } else {
      showResult(false, data.error || 'Erreur', data.hint ? [data.hint] : []);
    }
  } catch (err) {
    showResult(false, 'Impossible de joindre le MCP.', [String(err)]);
  } finally {
    button.disabled = false;
    button.textContent = 'Relier';
  }
});

refresh();
setInterval(refresh, 3000);
