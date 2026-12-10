const $ = (id) => document.getElementById(id);
const el = (tag, text) => {
  const node = document.createElement(tag);
  node.textContent = text ?? '';
  return node;
};

const TOKEN_KEY = 'agentControlToken';

/** Pide el token una sola vez aunque varias peticiones reciban 401 a la vez. */
function askToken(sentToken) {
  if ((sessionStorage.getItem(TOKEN_KEY) ?? '') !== sentToken) return; // otra petición ya lo pidió
  const entered = prompt('Token de acceso (AGENT_CONTROL_TOKEN):');
  if (!entered) throw new Error('se requiere token');
  sessionStorage.setItem(TOKEN_KEY, entered);
}

async function api(path, options = {}) {
  const token = sessionStorage.getItem(TOKEN_KEY) ?? '';
  const headers = { ...(options.headers ?? {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(path, { ...options, headers });
  if (res.status === 401) {
    askToken(token);
    return api(path, options);
  }
  const body = await res.json();
  if (!res.ok) throw new Error(body.error || res.statusText);
  return body;
}

const postJson = (path, payload) =>
  api(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

async function decide(id, decision, buttons) {
  const by = prompt('Nombre del revisor:');
  if (!by) return;
  buttons.forEach((b) => (b.disabled = true));
  try {
    await postJson(`/api/reviews/${id}/decision`, { decision, by });
  } catch (err) {
    alert(err.message);
  }
  refresh();
}

async function refreshReviews() {
  const { reviews } = await api('/api/reviews');
  const box = $('reviews');
  const pending = reviews.filter((r) => r.status === 'pending');
  box.replaceChildren();
  if (!pending.length) box.append(el('p', 'Sin pendientes.'));
  for (const r of pending) {
    const row = el('div', '');
    row.className = 'review';
    row.append(el('code', `${r.id} · ${r.action.agent} → ${r.action.action} ${JSON.stringify(r.action.params)}`));
    const ok = el('button', 'Aprobar');
    const no = el('button', 'Rechazar');
    const buttons = [ok, no];
    ok.onclick = () => decide(r.id, 'approved', buttons);
    no.onclick = () => decide(r.id, 'rejected', buttons);
    row.append(el('br'), ok, no);
    box.append(row);
  }
}

async function refreshAudit() {
  const { total, entries, integrity } = await api('/api/audit?limit=200');
  const status = $('integrity');
  status.textContent = integrity.ok
    ? `· cadena íntegra (${integrity.length} eventos)`
    : `· ROTA en el evento ${integrity.brokenAt}`;
  status.className = integrity.ok ? 'ok' : 'bad';

  const table = el('table');
  const head = el('tr');
  ['#', 'Hora', 'Evento', 'Datos'].forEach((h) => head.append(el('th', h)));
  table.append(head);
  for (const e of entries.slice().reverse()) {
    const tr = el('tr');
    tr.append(el('td', e.seq), el('td', e.ts.slice(11, 19)), el('td', e.type), el('td', JSON.stringify(e.data)));
    table.append(tr);
  }
  $('audit').replaceChildren(table);
  $('audit-note').textContent = total > entries.length ? `Mostrando los últimos ${entries.length} de ${total}.` : '';
}

function refresh() {
  refreshReviews().catch((err) => alert(err.message));
  refreshAudit().catch((err) => alert(err.message));
}

$('form').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  try {
    const params = JSON.parse($('params').value || '{}');
    const result = await postJson('/api/actions', {
      agent: $('agent').value,
      action: $('action').value,
      params,
    });
    $('result').textContent = JSON.stringify(result);
  } catch (err) {
    $('result').textContent = err.message;
  }
  refresh();
});

refresh();
setInterval(refresh, 5000);
