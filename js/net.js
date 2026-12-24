// Liaison en direct entre les téléphones, pour la course en ligne : la diffusion (« broadcast ») de Supabase Realtime sur un canal public.
// Pas de bibliothèque : une prise WebSocket et le protocole Phoenix en JSON (version 1.0.0), décrit dans la doc « Realtime Protocol » de Supabase.
// Rien n'est enregistré côté serveur : chaque message est relayé aux autres téléphones du même salon, puis oublié.
// Avec l'offre gratuite : 100 messages par seconde et 2 millions par mois pour tout le projet (un envoi compte, chaque réception aussi).

export function joinRoom(url, key, room, on = {}) {
  const topic = 'realtime:' + room, addr = url.replace(/^http/, 'ws') + '/realtime/v1/websocket?apikey=' + encodeURIComponent(key) + '&vsn=1.0.0';
  let ws = null, ref = 0, joined = false, dead = false, beat = 0, retry = 0, wait = 800, lastIn = 0;
  const raw = o => { if (ws && ws.readyState === 1) { ws.send(JSON.stringify(o)); return true; } return false; };
  const state = (s, why) => { try { on.state?.(s, why); } catch { } };
  function open() {
    if (dead) return; joined = false; state('connecting');
    try { ws = new WebSocket(addr); } catch (e) { again('socket'); return; }
    const me = ws;
    ws.onopen = () => { if (me !== ws) return; lastIn = Date.now();
      raw({ topic, event: 'phx_join', payload: { config: { broadcast: { ack: false, self: false }, presence: { enabled: false, key: '' }, postgres_changes: [], private: false } }, ref: String(++ref), join_ref: '1' });
      clearInterval(beat); beat = setInterval(() => { if (Date.now() - lastIn > 70000) { try { me.close(); } catch { } return; } raw({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: String(++ref) }); }, 25000); };
    ws.onmessage = e => { if (me !== ws) return; lastIn = Date.now(); let m; try { m = JSON.parse(e.data); } catch { return; }
      if (m.topic !== topic) return;
      if (m.event === 'broadcast') { const p = m.payload || {}; try { on.msg?.(p.event, p.payload); } catch (err) { console.error(err); } return; }
      if (m.event === 'phx_reply' && !joined && m.payload) { if (m.payload.status === 'ok') { joined = true; wait = 800; state('open'); } else { state('refused', String(m.payload.response?.reason || '')); again('refus'); } return; }
      if (m.event === 'system' && m.payload?.status === 'error') { const s = String(m.payload.message || ''); if (/too many|rate|limit/i.test(s)) { try { on.slow?.(); } catch { } } state('error', s); return; }
      if (m.event === 'phx_error' || m.event === 'phx_close') { if (joined) { joined = false; try { me.close(); } catch { } } } };
    ws.onclose = ws.onerror = () => { if (me !== ws) return; ws = null; clearInterval(beat); joined = false; again('coupure'); };
  }
  // Coupure (téléphone verrouillé, réseau) : on se reconnecte tout seul, de plus en plus lentement
  function again(why) { if (dead) return; state('retry', why); clearTimeout(retry); retry = setTimeout(open, wait); wait = Math.min(8000, wait * 1.8); }
  open();
  return {
    get open() { return joined; },
    send(event, payload) { return joined && raw({ topic, event: 'broadcast', payload: { type: 'broadcast', event, payload }, ref: String(++ref), join_ref: '1' }); },
    wake() { if (!dead && !ws) { clearTimeout(retry); wait = 800; open(); } },
    close() { dead = true; clearTimeout(retry); clearInterval(beat); if (ws) { raw({ topic, event: 'phx_leave', payload: {}, ref: String(++ref), join_ref: '1' }); const w = ws; ws = null; try { w.onclose = w.onerror = w.onmessage = null; w.close(); } catch { } } joined = false; },
  };
}
