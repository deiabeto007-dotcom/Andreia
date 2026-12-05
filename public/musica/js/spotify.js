/* Integração oficial Spotify Web API + Web Playback SDK (OAuth PKCE; sem client secret no navegador). */
const API = 'https://api.spotify.com/v1';
const AUTH = 'https://accounts.spotify.com';
const STORE = 'betao-spotify-v1';
const SCOPES = ['streaming', 'user-read-private', 'user-read-email', 'user-read-playback-state', 'user-modify-playback-state'];
const read = () => { try { return JSON.parse(localStorage.getItem(STORE) || '{}'); } catch { return {}; } };
const write = (v) => localStorage.setItem(STORE, JSON.stringify({ ...read(), ...v }));
const base64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const random = (n = 64) => { const a = new Uint8Array(n); crypto.getRandomValues(a); return base64url(a); };
const digest = async (s) => base64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
const redirectUri = () => `${location.origin}${location.pathname}`;
let sdkPromise;
let sdkPlayer;
let deviceId = '';
let tokenCache = '';
let tokenExpiry = 0;

export function spotifyConfig() { return read(); }
export function spotifyConnected() { return !!(read().refresh_token || (read().access_token && read().expires_at > Date.now())); }
export function spotifyRedirectUri() { return redirectUri(); }

export async function spotifyHandleCallback() {
  const url = new URL(location.href);
  const code = url.searchParams.get('code');
  if (!code) return false;
  const saved = read();
  const state = url.searchParams.get('state');
  if (!saved.state || state !== saved.state || !saved.verifier || !saved.client_id) throw new Error('Falha de segurança no retorno do Spotify. Tente conectar novamente.');
  const body = new URLSearchParams({ client_id: saved.client_id, grant_type: 'authorization_code', code, redirect_uri: redirectUri(), code_verifier: saved.verifier });
  const response = await fetch(`${AUTH}/api/token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error_description || 'Não foi possível concluir o acesso ao Spotify.');
  write({ access_token: data.access_token, refresh_token: data.refresh_token || saved.refresh_token, expires_at: Date.now() + data.expires_in * 1000, verifier: '', state: '' });
  history.replaceState({}, '', redirectUri() + '#/spotify');
  return true;
}

export async function spotifyConnect(clientId) {
  if (!clientId?.trim()) throw new Error('Informe o Client ID do Spotify.');
  const verifier = random(64);
  const state = random(24);
  const challenge = await digest(verifier);
  write({ client_id: clientId.trim(), verifier, state });
  const params = new URLSearchParams({ response_type: 'code', client_id: clientId.trim(), scope: SCOPES.join(' '), redirect_uri: redirectUri(), state, code_challenge_method: 'S256', code_challenge: challenge });
  location.href = `${AUTH}/authorize?${params}`;
}

export function spotifyDisconnect() {
  localStorage.removeItem(STORE);
  sdkPlayer?.disconnect(); sdkPlayer = undefined; deviceId = ''; tokenCache = ''; tokenExpiry = 0;
}

export async function spotifyToken() {
  if (tokenCache && tokenExpiry > Date.now() + 30000) return tokenCache;
  const saved = read();
  if (saved.access_token && saved.expires_at > Date.now() + 30000) {
    tokenCache = saved.access_token; tokenExpiry = saved.expires_at; return tokenCache;
  }
  if (!saved.refresh_token || !saved.client_id) throw new Error('Conecte sua conta Spotify primeiro.');
  const body = new URLSearchParams({ grant_type: 'refresh_token', refresh_token: saved.refresh_token, client_id: saved.client_id });
  const response = await fetch(`${AUTH}/api/token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
  const data = await response.json();
  if (!response.ok) { spotifyDisconnect(); throw new Error(data.error_description || 'Sessão Spotify expirada. Conecte novamente.'); }
  write({ access_token: data.access_token, refresh_token: data.refresh_token || saved.refresh_token, expires_at: Date.now() + data.expires_in * 1000 });
  tokenCache = data.access_token; tokenExpiry = Date.now() + data.expires_in * 1000;
  return tokenCache;
}

async function api(path, options = {}) {
  const token = await spotifyToken();
  const response = await fetch(`${API}${path}`, { ...options, headers: { Authorization: `Bearer ${token}`, ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...options.headers } });
  if (response.status === 204) return null;
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error?.message || `Spotify respondeu ${response.status}.`);
  return data;
}

export async function spotifySearch(query) {
  const q = query.trim();
  if (!q) return [];
  const data = await api(`/search?${new URLSearchParams({ q, type: 'track', limit: '30', market: 'from_token' })}`);
  return (data.tracks?.items || []).map((t) => ({ id: t.id, uri: t.uri, title: t.name, artist: t.artists?.map((a) => a.name).join(', ') || 'Artista', album: t.album?.name || '', art: t.album?.images?.[1]?.url || t.album?.images?.[0]?.url || '', duration: Math.round(t.duration_ms / 1000), url: t.external_urls?.spotify || '' }));
}

export async function spotifyInit(onState = () => {}) {
  if (!sdkPromise) sdkPromise = new Promise((resolve, reject) => {
    if (window.Spotify?.Player) return resolve();
    const old = document.querySelector('script[data-spotify-sdk]');
    if (old) { old.addEventListener('load', resolve, { once: true }); old.addEventListener('error', reject, { once: true }); return; }
    const script = document.createElement('script'); script.src = 'https://sdk.scdn.co/spotify-player.js'; script.async = true; script.dataset.spotifySdk = '1';
    window.onSpotifyWebPlaybackSDKReady = resolve;
    script.onerror = () => reject(new Error('Não foi possível carregar o player Spotify.'));
    document.head.append(script);
  });
  await sdkPromise;
  if (sdkPlayer) return sdkPlayer;
  sdkPlayer = new window.Spotify.Player({ name: 'Betão Music', volume: 0.8, getOAuthToken: async (cb) => { try { cb(await spotifyToken()); } catch (e) { onState({ error: e.message }); } } });
  sdkPlayer.addListener('ready', ({ device_id }) => { deviceId = device_id; onState({ ready: true }); });
  sdkPlayer.addListener('not_ready', () => { deviceId = ''; onState({ ready: false }); });
  sdkPlayer.addListener('player_state_changed', (s) => onState({ state: s }));
  sdkPlayer.addListener('initialization_error', ({ message }) => onState({ error: message }));
  sdkPlayer.addListener('authentication_error', ({ message }) => onState({ error: message }));
  sdkPlayer.addListener('account_error', ({ message }) => onState({ error: `O player próprio exige Spotify Premium. ${message}` }));
  sdkPlayer.addListener('playback_error', ({ message }) => onState({ error: message }));
  await sdkPlayer.connect();
  return sdkPlayer;
}

export async function spotifyPlay(uri) {
  await spotifyInit();
  if (!deviceId) throw new Error('Player Spotify ainda está conectando. Aguarde alguns segundos.');
  await api(`/me/player/play?device_id=${encodeURIComponent(deviceId)}`, { method: 'PUT', body: JSON.stringify({ uris: [uri] }) });
}
export async function spotifyToggle() { if (!sdkPlayer) await spotifyInit(); await sdkPlayer.togglePlay(); }
export async function spotifyNext() { if (!sdkPlayer) await spotifyInit(); await sdkPlayer.nextTrack(); }
export async function spotifyPrevious() { if (!sdkPlayer) await spotifyInit(); await sdkPlayer.previousTrack(); }
export async function spotifyVolume(value) { if (!sdkPlayer) await spotifyInit(); await sdkPlayer.setVolume(Math.max(0, Math.min(1, value))); }
