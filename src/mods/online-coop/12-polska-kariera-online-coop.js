/*
 * PPS Online Co-op — klient REST do Nest API (pokój + kod + tury).
 * window.PPS_ONLINE_COOP
 */
(() => {
  // Musi odpowiadać minimalnej wersji ogłaszanej przez produkcyjne API.
  // Stary numer blokował create/join nawet po twardym odświeżeniu strony.
  const GAME_VERSION = '1.64-mod.4.6';
  const STALE_CLIENT_MESSAGE =
    'Nowa wersja została opublikowana — odśwież stronę.';
  const USER_KEY = 'pps-online-user-id';
  const ROOM_KEY = 'pps-online-last-room';
  const NAME_KEY = 'pps-online-display-name';
  const DEFAULT_API = 'http://localhost:8787/api';
  const LOBBY_POLL_MS = 2500;
  const WAIT_POLL_MS = 12000;
  /**
   * Gdy strumień zdarzeń (SSE) żyje, serwer sam popycha każdą zmianę, więc
   * odpytywanie schodzi do roli siatki bezpieczeństwa: łapie sytuacje, w
   * których push przepadł (proxy zjadło połączenie, druga instancja API).
   * Bez strumienia wracamy do dawnych, gęstych interwałów — gra działa jak
   * wcześniej, tylko wolniej reaguje.
   */
  // 15 s to nadal lekka siatka bezpieczeństwa, ale nie zostawia przez pół minuty
  // zielonej kropki po utracie zdarzenia `disconnect` z SSE.
  const SAFETY_POLL_MS = 15000;
  /**
   * Odbudowa strumienia po TRWAŁYM zamknięciu.
   *
   * `EventSource` ponawia sam, ale tylko po zerwaniu połączenia. Gdy serwer
   * odpowie kodem innym niż 200 (500 z bazy, 502 z proxy przy deployu),
   * przeglądarka zamyka strumień na zawsze — a wtedy klient zostawał w gęstym
   * odpytywaniu do końca sesji, choć API wracało do życia po kilku sekundach.
   * Jedno mignięcie 502 kosztowało ~25× więcej zapytań przez następne godziny.
   */
  const STREAM_REOPEN_BASE_MS = 5000;
  const STREAM_REOPEN_MAX_MS = 60000;

  function versionParts(v) {
    return String(v || '').match(/\d+/g)?.map((n) => parseInt(n, 10) || 0) || [];
  }

  function compareGameVersions(left, right) {
    const a = versionParts(left);
    const b = versionParts(right);
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      const d = (a[i] || 0) - (b[i] || 0);
      if (d) return d;
    }
    return 0;
  }

  function mapVersionError(msg) {
    const text = String(msg || '');
    if (/odśwież stronę/i.test(text)) return STALE_CLIENT_MESSAGE;
    const required = text.match(/Wymagana wersja gry\s+(\S+)/i);
    if (required?.[1] && compareGameVersions(required[1], GAME_VERSION) > 0) {
      return STALE_CLIENT_MESSAGE;
    }
    return text;
  }

  function uid() {
    let id = null;
    try { id = localStorage.getItem(USER_KEY); } catch (_) {}
    if (id) return id;
    id = 'u_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
    try { localStorage.setItem(USER_KEY, id); } catch (_) {}
    return id;
  }

  function rememberRoom(room) {
    if (!room?.id || !room?.code) return;
    try {
      localStorage.setItem(ROOM_KEY, JSON.stringify({
        id: room.id,
        code: String(room.code).toUpperCase(),
        memberToken: session.memberToken || null,
        savedAt: Date.now(),
      }));
    } catch (_) {}
  }

  function lastRoom() {
    try {
      const raw = localStorage.getItem(ROOM_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed?.code) return null;
      return {
        id: parsed.id || null,
        code: String(parsed.code).toUpperCase(),
        memberToken: parsed.memberToken || null,
        savedAt: Number(parsed.savedAt) || 0,
      };
    } catch (_) {
      return null;
    }
  }

  function forgetRoom() {
    try { localStorage.removeItem(ROOM_KEY); } catch (_) {}
  }

  function rememberDisplayName(name) {
    const n = String(name || '').trim().slice(0, 28);
    if (!n) return;
    try { localStorage.setItem(NAME_KEY, n); } catch (_) {}
  }

  function lastDisplayName() {
    try { return localStorage.getItem(NAME_KEY) || ''; } catch (_) { return ''; }
  }

  function apiBase() {
    const fromWindow = typeof window !== 'undefined' ? window.PPS_ONLINE_API_URL : '';
    const fromMeta = typeof document !== 'undefined'
      ? document.querySelector('meta[name="pps-online-api"]')?.getAttribute('content')
      : '';
    return String(fromWindow || fromMeta || DEFAULT_API).replace(/\/$/, '');
  }

  async function request(path, options = {}) {
    const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
    if (session.userId) headers['X-User-Id'] = session.userId;
    if (session.memberToken) headers['X-Member-Token'] = session.memberToken;
    const res = await fetch(`${apiBase()}${path}`, {
      ...options,
      headers,
    });
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch (_) { data = { message: text }; }
    if (!res.ok) {
      const msg = data?.message || data?.error || `HTTP ${res.status}`;
      const err = new Error(mapVersionError(Array.isArray(msg) ? msg.join(', ') : msg));
      // Status jest potrzebny, żeby odróżnić utratę dostępu (wyrzucenie,
      // unieważniony token) od zwykłej awarii sieci — inaczej poll cichnie
      // i gracz do końca świata patrzy na nieaktualne lobby.
      err.status = res.status;
      throw err;
    }
    return data;
  }

  async function ensureApiVersionFresh() {
    const health = await request('/health');
    const apiVersion = health?.gameVersion;
    if (apiVersion && compareGameVersions(apiVersion, GAME_VERSION) > 0) {
      throw new Error(STALE_CLIENT_MESSAGE);
    }
    return health;
  }

  /** Public concurrent co-op seats — soft-fail returns null. */
  async function fetchPresence() {
    try {
      return await request('/presence');
    } catch (_) {
      return null;
    }
  }

  function formatPresenceLine(snap) {
    const players = Number(snap?.players) || 0;
    const lobby = Number(snap?.lobbyPlayers) || 0;
    const playing = Number(snap?.playingPlayers) || 0;
    if (players <= 0) return 'Co-op online: nikt teraz w sesji';
    const who = players === 1 ? '1 osoba' : `${players} ${players >= 2 && players <= 4 ? 'osoby' : 'osób'}`;
    const parts = [];
    if (lobby) parts.push(`${lobby} w lobby`);
    if (playing) parts.push(`${playing} w grze`);
    return parts.length
      ? `Co-op online teraz: ${who} (${parts.join(' · ')})`
      : `Co-op online teraz: ${who}`;
  }

  const session = {
    room: null,
    userId: uid(),
    memberToken: null,
    pollTimer: null,
    pollMode: null, // 'lobby' | 'wait' | null
    onUpdate: null,
    // Wywoływane, gdy serwer przestaje nas uznawać za członka sesji
    // (wyrzucenie przez gospodarza albo unieważniony token).
    onAccessLost: null,
    // Strumień zdarzeń pokoju (SSE) — gdy żyje, polling schodzi do siatki.
    roomStream: null,
    roomStreamLive: false,
    // Odbudowa strumienia po trwałym zamknięciu (patrz STREAM_REOPEN_BASE_MS).
    roomStreamRetryTimer: null,
    roomStreamRetries: 0,
    refreshPromise: null,
    resolvePromise: null,
  };

  /** create/join zwracają memberToken — chowamy go w sesji, nie w obiekcie room. */
  function absorbAuthRoom(room) {
    if (!room || typeof room !== 'object') return null;
    if (room.memberToken) {
      session.memberToken = String(room.memberToken);
      delete room.memberToken;
    }
    session.room = room;
    rememberRoom(room);
    return room;
  }

  function stopPoll() {
    if (session.pollTimer) {
      clearTimeout(session.pollTimer);
      session.pollTimer = null;
    }
    session.pollMode = null;
    closeRoomStream();
  }

  /** Wspólna obróbka stanu pokoju — nieważne, czy przyszedł z pollu, czy z SSE. */
  async function applyRoomPayload(data) {
    // Serwer wykrył, że nie jesteśmy już członkiem (wyrzucenie w trakcie
    // otwartego strumienia) — reagujemy od razu, bez czekania na poll.
    if (data?.accessLost) {
      stopPoll();
      const handler = session.onAccessLost;
      if (typeof handler === 'function') handler(new Error('Utracono dostęp do sesji'));
      return null;
    }
    if (!data || data.unchanged) {
      if (data?.unchanged && data.membersPresence && session.room?.members) {
        const map = data.membersPresence;
        session.room = {
          ...session.room,
          members: session.room.members.map((m) => ({
            ...m,
            presence: map[m.userId] || m.presence || { online: false, lastSeenAt: null },
          })),
        };
        if (typeof session.onUpdate === 'function') session.onUpdate(session.room);
      }
      return session.room;
    }
    const prev = session.room;
    if (needsFullRoomRefresh(prev, data)) {
      // Push i poll mogą trafić tu jednocześnie — pełny fetch robimy raz.
      if (!session.refreshPromise) {
        session.refreshPromise = refresh().finally(() => { session.refreshPromise = null; });
      }
      const full = await session.refreshPromise;
      if (!full) return null;
      if (typeof session.onUpdate === 'function') session.onUpdate(full);
      return full;
    }
    session.room = applyLightPoll(prev, data);
    if (typeof session.onUpdate === 'function') session.onUpdate(session.room);
    return session.room;
  }

  async function pollOnce() {
    if (!session.room?.id) return null;
    try {
      const since = session.room.updatedAt
        ? `&since=${encodeURIComponent(session.room.updatedAt)}`
        : '';
      // Bez strumienia odpytujemy ~12× gęściej. Serwer to zlicza, żeby dało się
      // zobaczyć skalę degradacji ZANIM odezwie się limiter — sam ruch tego nie
      // pokazuje, bo buforujące proxy potrafi zabić push bez skoku zapytań.
      const degraded = roomStreamLive() ? '' : '&degraded=1';
      const data = await request(
        `/poll?roomId=${encodeURIComponent(session.room.id)}${since}${degraded}`,
      );
      return await applyRoomPayload(data);
    } catch (err) {
      // 403/404 to nie chwilowa awaria sieci — nas już w tej sesji nie ma.
      // Bez tego poll cichł, a gracz zostawał na zamrożonym ekranie lobby.
      if (err?.status === 403 || err?.status === 404) {
        stopPoll();
        const handler = session.onAccessLost;
        if (typeof handler === 'function') handler(err);
      }
      return null;
    }
  }

  /** Start sezonu / resolve / koniec — potrzebny pełny playerState + sharedWorld. */
  function needsFullRoomRefresh(prev, next) {
    if (!prev || !next) return true;
    if (prev.status !== next.status) return true;
    if (Number(prev.seasonYear) !== Number(next.seasonYear)) return true;
    const prevMe = (prev.members || []).find((m) => m.userId === session.userId);
    const nextMe = (next.members || []).find((m) => m.userId === session.userId);
    if (prevMe?.turnStatus === 'submitted' && nextMe?.turnStatus === 'playing') return true;
    if (next.status === 'finished') return true;
    return false;
  }

  function applyLightPoll(prev, next) {
    const prevByUser = new Map((prev?.members || []).map((m) => [m.userId, m]));
    return {
      ...next,
      // Lekki poll nie niesie sharedWorld — zostaw lokalną kopię do UI.
      sharedWorld: next.sharedWorld ?? prev?.sharedWorld ?? null,
      members: (next.members || []).map((m) => {
        const old = prevByUser.get(m.userId);
        return {
          ...m,
          // SSE/mutacje bez decorate() kasowały presence → wszystkie kropki
          // czerwone mimo aktywnej gry. Bierz świeższe lastSeen / zachowaj stare.
          presence: mergeMemberPresence(old?.presence, m.presence),
          playerState: mergeStubPlayerState(old?.playerState, m.playerState),
        };
      }),
    };
  }

  function mergeMemberPresence(prev, next) {
    if (!next) return prev || { online: false, lastSeenAt: null };
    if (!prev) return next;
    const prevT = Date.parse(prev.lastSeenAt || '') || 0;
    const nextT = Date.parse(next.lastSeenAt || '') || 0;
    if (nextT >= prevT) return next;
    return prev;
  }

  /** Stub z /poll aktualizuje metryki, ale nie kasuje pełnej kariery z poprzedniego full fetch. */
  function mergeStubPlayerState(full, stub) {
    if (!stub) return full || null;
    if (!full || typeof full !== 'object') return stub;
    const fullKeys = Object.keys(full);
    const stubKeys = Object.keys(stub);
    if (fullKeys.length <= stubKeys.length + 3) return stub;
    const out = { ...full };
    if (stub.name) out.name = stub.name;
    if (stub.overall != null) out.overall = stub.overall;
    if (stub.score != null) out.score = stub.score;
    if (stub.position) out.position = stub.position;
    if (stub.seasonYear != null) out.seasonYear = stub.seasonYear;
    if (stub.retired) out.retired = true;
    if (stub.club?.name) {
      out.club = { ...(out.club && typeof out.club === 'object' ? out.club : {}), name: stub.club.name };
    }
    // Wizytówka / draft: lekki poll jest źródłem prawdy, ALE sam brak klucza
    // w stubie (slim bez clubId) nie może kasować pełnej karty — wtedy duet
    // wypadał z `seatsForMatch` u części klientów (2v1 → „NIE CZEKAJ" vs „GRAMY").
    // Kasujemy sync tylko gdy stub jawnie go niesie albo gdy zmieniła się nazwa klubu.
    if (Object.prototype.hasOwnProperty.call(stub, 'coopSync')) {
      out.coopSync = stub.coopSync ?? null;
    } else if (stub.club?.name) {
      const prevName = full.coopSync?.clubName || full.club?.name;
      if (prevName && stub.club.name !== prevName) out.coopSync = null;
    }
    if (Object.prototype.hasOwnProperty.call(stub, 'coopLobbyDraft')) {
      out.coopLobbyDraft = stub.coopLobbyDraft ?? null;
    }
    return out;
  }

  /** Czy serwer popycha zmiany sam — wtedy odpytujemy tylko awaryjnie. */
  function roomStreamLive() {
    return !!session.roomStream && session.roomStreamLive;
  }

  function cancelRoomStreamReopen() {
    if (session.roomStreamRetryTimer) {
      clearTimeout(session.roomStreamRetryTimer);
      session.roomStreamRetryTimer = null;
    }
  }

  function closeRoomStream() {
    cancelRoomStreamReopen();
    if (session.roomStream) {
      try { session.roomStream.close(); } catch (_) {}
    }
    session.roomStream = null;
    session.roomStreamLive = false;
  }

  /**
   * Ponowna próba otwarcia strumienia po trwałym zamknięciu. Rośnie wykładniczo
   * i ma własny rozrzut — inaczej wszyscy gracze wyrzuceni tym samym 502 wracali
   * równo co 5 s i sami podtrzymywali szpic, przed którym uciekamy.
   */
  function scheduleRoomStreamReopen() {
    if (session.roomStreamRetryTimer) return;
    // Sesja zamknięta (stopPoll) albo brak poświadczeń — nie ma po co wracać.
    if (!session.pollMode || !session.room?.id || !session.memberToken) return;
    const step = Math.min(session.roomStreamRetries, 4);
    const base = Math.min(STREAM_REOPEN_BASE_MS * Math.pow(2, step), STREAM_REOPEN_MAX_MS);
    const delay = Math.round(base * (0.7 + Math.random() * 0.6));
    session.roomStreamRetries += 1;
    session.roomStreamRetryTimer = setTimeout(() => {
      session.roomStreamRetryTimer = null;
      if (!session.pollMode || !session.room?.id || !session.memberToken) return;
      if (session.roomStream) return;
      openRoomStream();
    }, delay);
  }

  /**
   * Strumień zdarzeń pokoju. `EventSource` sam wznawia zerwane połączenie, ale
   * milczy przy odmowie na starcie (403) — dlatego przy błędzie dopytujemy
   * zwykłym żądaniem, czy to utrata dostępu, czy zwykła awaria sieci.
   */
  function openRoomStream() {
    if (typeof EventSource === 'undefined') return;
    if (!session.room?.id || !session.userId || !session.memberToken) return;
    closeRoomStream();
    const query = new URLSearchParams({
      roomId: session.room.id,
      userId: session.userId,
      memberToken: session.memberToken,
    });
    let es;
    try {
      es = new EventSource(`${apiBase()}/events/room?${query.toString()}`);
    } catch (_) {
      return;
    }
    session.roomStream = es;
    es.onopen = () => {
      if (session.roomStream !== es) return;
      session.roomStreamLive = true;
      // Udany powrót zeruje schodek — kolejna awaria zaczyna od nowa.
      session.roomStreamRetries = 0;
      scheduleNextPoll();
    };
    es.onmessage = (event) => {
      if (session.roomStream !== es) return;
      session.roomStreamLive = true;
      let data = null;
      try { data = JSON.parse(event.data); } catch (_) { return; }
      applyRoomPayload(data);
    };
    es.onerror = async () => {
      if (session.roomStream !== es) return;
      session.roomStreamLive = false;
      // Gęstsze odpytywanie od zaraz — nie czekamy na siatkę bezpieczeństwa.
      scheduleNextPoll();
      if (es.readyState !== EventSource.CLOSED) return;
      // Przeglądarka nie będzie już ponawiać: sprawdzamy, czy to 403/404.
      session.roomStream = null;
      try {
        await request(`/poll?roomId=${encodeURIComponent(session.room?.id || '')}`);
      } catch (err) {
        if (err?.status === 403 || err?.status === 404) {
          stopPoll();
          const handler = session.onAccessLost;
          if (typeof handler === 'function') handler(err);
          return;
        }
      }
      // Dostęp mamy, padł strumień — wracamy po niego z narastającą przerwą.
      scheduleRoomStreamReopen();
    };
  }

  function scheduleNextPoll() {
    if (session.pollTimer) {
      clearTimeout(session.pollTimer);
      session.pollTimer = null;
    }
    if (!session.pollMode) return;
    const base = session.pollMode === 'wait' ? WAIT_POLL_MS : LOBBY_POLL_MS;
    const delay = roomStreamLive() ? Math.max(base, SAFETY_POLL_MS) : base;
    session.pollTimer = setTimeout(() => {
      pollOnce().finally(() => scheduleNextPoll());
    }, delay);
  }

  function startPoll(handler, mode = 'lobby') {
    if (session.pollTimer && session.pollMode === mode && session.onUpdate === (handler || session.onUpdate)) {
      return;
    }
    stopPoll();
    session.onUpdate = handler || session.onUpdate;
    session.pollMode = mode;
    pollOnce();
    openRoomStream();
    scheduleNextPoll();
  }

  function startLobbyPoll(handler) {
    startPoll(handler, 'lobby');
  }

  function startWaitPoll(handler) {
    startPoll(handler, 'wait');
  }

  function cleanUnicode(value) {
    const text = String(value ?? '');
    let out = '';
    for (let i = 0; i < text.length; i++) {
      const code = text.charCodeAt(i);
      if (code >= 0xD800 && code <= 0xDBFF) {
        const next = text.charCodeAt(i + 1);
        if (next >= 0xDC00 && next <= 0xDFFF) {
          out += text[i] + text[i + 1];
          i++;
        } else out += '\uFFFD';
      } else if (code >= 0xDC00 && code <= 0xDFFF) {
        out += '\uFFFD';
      } else out += text[i];
    }
    return out;
  }

  function truncateText(value, maxCodePoints) {
    return Array.from(cleanUnicode(value)).slice(0, maxCodePoints).join('');
  }

  /** leagueWorld idzie osobno jako sharedWorld — nie dubluj w playerState (to było ~3MB). */
  function slimPlayerState(playerState) {
    if (!playerState || typeof playerState !== 'object') return playerState || null;
    let copy;
    try {
      copy = JSON.parse(JSON.stringify(playerState, (_key, value) =>
        typeof value === 'string' ? cleanUnicode(value) : value));
    } catch (_) {
      return playerState;
    }
    delete copy.leagueWorld;
    delete copy._cache;
    delete copy.uiCache;
    delete copy.matchCache;
    delete copy.softCache;
    if (Array.isArray(copy.timeline) && copy.timeline.length > 60) {
      copy.timeline = copy.timeline.slice(-60);
    }
    if (Array.isArray(copy.seasonHistory) && copy.seasonHistory.length > 40) {
      copy.seasonHistory = copy.seasonHistory.slice(-40);
    }
    if (Array.isArray(copy.transferHistory) && copy.transferHistory.length > 40) {
      copy.transferHistory = copy.transferHistory.slice(-40);
    }
    if (Array.isArray(copy.newsLog) && copy.newsLog.length > 30) {
      copy.newsLog = copy.newsLog.slice(-30);
    }
    if (Array.isArray(copy.awards) && copy.awards.length > 40) {
      copy.awards = copy.awards.slice(-40);
    }
    if (Array.isArray(copy.injuries) && copy.injuries.length > 30) {
      copy.injuries = copy.injuries.slice(-30);
    }
    if (Array.isArray(copy.careerSeasons)) {
      copy.careerSeasons = copy.careerSeasons
        .map(slimSeasonRecord)
        .filter(Boolean)
        .slice(-40);
    }
    if (copy.lastSeasonDashboard) {
      copy.lastSeasonDashboard = slimLastSeasonDashboard(copy.lastSeasonDashboard);
    }
    if (copy.extras) {
      copy.extras = slimExtras(copy.extras);
    }
    if (copy.expansions && typeof copy.expansions === 'object') {
      if (Array.isArray(copy.expansions.mediaLog) && copy.expansions.mediaLog.length > 30) {
        copy.expansions.mediaLog = copy.expansions.mediaLog.slice(-30);
      }
      for (const key of ['matchLog', 'eventLog', 'pressLog', 'socialLog', 'trainingLog']) {
        if (Array.isArray(copy.expansions[key]) && copy.expansions[key].length > 30) {
          copy.expansions[key] = copy.expansions[key].slice(-30);
        }
      }
    }
    return copy;
  }

  const SEASON_DROP = new Set([
    'leagueTable', 'leagueRounds', 'leagueMatches', 'playoffRecords', 'worldSummary', 'rollDetails',
  ]);

  function slimSeasonRecord(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const out = {};
    for (const [key, value] of Object.entries(raw)) {
      if (value === null || value === undefined) continue;
      if (SEASON_DROP.has(key)) continue;
      if (key === 'clubSeasonResult' && value && typeof value === 'object') {
        const csr = { ...value };
        delete csr.leagueTable;
        delete csr.leagueRounds;
        delete csr.leagueMatches;
        delete csr.playoffRecords;
        delete csr.worldSummary;
        out.clubSeasonResult = csr;
        continue;
      }
      if (key === 'note' && typeof value === 'string' && value.length > 240) {
        out.note = truncateText(value, 240);
        continue;
      }
      if (key === 'gradeExplanation' && typeof value === 'string' && value.length > 200) {
        out.gradeExplanation = truncateText(value, 200);
        continue;
      }
      out[key] = value;
    }
    return out;
  }

  function slimLastSeasonDashboard(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const keep = [
      'year', 'age', 'club', 'competition', 'position', 'breakthrough',
      'apps', 'goals', 'assists', 'goalsConceded', 'cleanSheets', 'minutes',
      'ovrBefore', 'ovrAfter', 'formLabel', 'gradeLabel', 'gradeIndex',
      'leaguePlace', 'leagueTeams', 'environmentLabel', 'injuryText',
      'recognitionBefore', 'recognitionAfter', 'recognitionDelta',
      'fanRatingBefore', 'fanRatingAfter', 'fanRatingDelta',
      'sponsorIncomePln', 'trophies', 'awards', 'coopLedger',
    ];
    const out = {};
    for (const key of keep) {
      if (raw[key] !== null && raw[key] !== undefined) out[key] = raw[key];
    }
    if (Array.isArray(out.trophies) && out.trophies.length > 20) out.trophies = out.trophies.slice(-20);
    if (Array.isArray(out.awards) && out.awards.length > 20) out.awards = out.awards.slice(-20);
    return Object.keys(out).length ? out : null;
  }

  function slimExtras(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const extras = { ...raw };
    if (extras.records && typeof extras.records === 'object') {
      const records = { ...extras.records };
      if (records.byId && typeof records.byId === 'object') {
        const entries = Object.entries(records.byId);
        if (entries.length > 40) records.byId = Object.fromEntries(entries.slice(-40));
      }
      if (Array.isArray(records.log) && records.log.length > 40) {
        records.log = records.log.slice(-40);
      }
      extras.records = records;
    }
    return extras;
  }

  const SHARED_OVERRIDE_DROP = new Set([
    'name', 'city', 'worldId', 'replacedClubName',
    'leagueSportLevel', 'leaguePrestige', 'leagueTier', 'leagueFinance', 'globalTier',
  ]);

  function slimClubOverride(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const custom = !!raw.customClub;
    const out = {};
    for (const [key, value] of Object.entries(raw)) {
      if (value === null || value === undefined) continue;
      if (!custom && SHARED_OVERRIDE_DROP.has(key)) continue;
      if (key === 'customColours' && !custom) continue;
      out[key] = value;
    }
    return Object.keys(out).length ? out : null;
  }

  function slimLastPosition(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const out = {};
    if (Number.isFinite(Number(raw.year))) out.year = Number(raw.year);
    if (Number.isFinite(Number(raw.place))) out.place = Number(raw.place);
    if (Number.isFinite(Number(raw.teams))) out.teams = Number(raw.teams);
    if (raw.competitionKey != null) out.competitionKey = raw.competitionKey;
    if (typeof raw.competition === 'string' && raw.competition.length <= 80) {
      out.competition = raw.competition;
    }
    return Object.keys(out).length ? out : null;
  }

  /** Odchudza leagueWorld przed wysyłką — overrides + pozycje to główny wolumen. */
  function slimSharedWorld(sharedWorld) {
    if (!sharedWorld || typeof sharedWorld !== 'object') return sharedWorld || null;
    const keepYear = Number(sharedWorld.lastSeason?.year);
    const overridesIn = sharedWorld.clubOverrides && typeof sharedWorld.clubOverrides === 'object'
      ? sharedWorld.clubOverrides
      : {};
    const positionsIn = sharedWorld.lastPositions && typeof sharedWorld.lastPositions === 'object'
      ? sharedWorld.lastPositions
      : {};

    const lastPositions = {};
    const addPosition = (id, pos) => {
      if (Number.isFinite(keepYear) && Number(pos?.year) !== keepYear) return;
      if (Object.keys(lastPositions).length >= 96) return;
      const slim = slimLastPosition(pos);
      if (slim) lastPositions[id] = slim;
    };
    for (const [id, pos] of Object.entries(positionsIn)) {
      addPosition(id, pos);
    }

    const keepOverrideIds = new Set(Object.keys(lastPositions));
    const clubOverrides = {};
    for (const [id, ov] of Object.entries(overridesIn)) {
      const slim = slimClubOverride(ov);
      if (!slim) continue;
      if (slim.customClub || keepOverrideIds.has(id)) clubOverrides[id] = slim;
    }

    const foreignCountries = {};
    const foreignIn = sharedWorld.foreignCountries && typeof sharedWorld.foreignCountries === 'object'
      ? sharedWorld.foreignCountries
      : {};
    for (const [country, st] of Object.entries(foreignIn)) {
      if (!st || typeof st !== 'object') continue;
      foreignCountries[country] = {
        lastActiveYear: st.lastActiveYear ?? null,
        history: Array.isArray(st.history) ? st.history.slice(-8) : [],
      };
    }

    const out = {
      version: Number(sharedWorld.version) || 4,
      activeForeignCountry: sharedWorld.activeForeignCountry ?? null,
      clubOverrides,
      lastPositions,
      polishHistory: Array.isArray(sharedWorld.polishHistory) ? sharedWorld.polishHistory.slice(-8) : [],
      foreignCountries,
      lastSeason: sharedWorld.lastSeason ?? null,
    };

    // Stary seed rocznika zostawiamy tylko jako stabilny klucz losowań gazety / celów
    // (bez listy zawodników — rywal pokolenia został usunięty).
    if (sharedWorld.generationalRivalsSeed != null) {
      out.generationalRivalsSeed = sharedWorld.generationalRivalsSeed;
    }

    if (sharedWorld.coopSeasonChallenge && typeof sharedWorld.coopSeasonChallenge === 'object') {
      out.coopSeasonChallenge = sharedWorld.coopSeasonChallenge;
    }
    // Uzgodniona obsada turniejów reprezentacji — kilkanaście nazw na rocznik,
    // trzymamy tylko ostatnie sezony.
    if (sharedWorld.coopTournaments && typeof sharedWorld.coopTournaments === 'object') {
      const entries = Object.entries(sharedWorld.coopTournaments).sort(([a], [b]) => {
        const yearA = Number(String(a).split('|')[0]) || 0;
        const yearB = Number(String(b).split('|')[0]) || 0;
        return yearA - yearB || String(a).localeCompare(String(b));
      });
      const kept = entries.slice(-12);
      if (kept.length) out.coopTournaments = Object.fromEntries(kept);
    }
    if (sharedWorld.coopSeasonChallengeLast && typeof sharedWorld.coopSeasonChallengeLast === 'object') {
      out.coopSeasonChallengeLast = sharedWorld.coopSeasonChallengeLast;
    }
    if (Array.isArray(sharedWorld.coopRoomDerbies) && sharedWorld.coopRoomDerbies.length) {
      out.coopRoomDerbies = sharedWorld.coopRoomDerbies.slice(-8);
    }
    if (Array.isArray(sharedWorld.coopClubDuets) && sharedWorld.coopClubDuets.length) {
      out.coopClubDuets = sharedWorld.coopClubDuets.slice(-8);
    }
    if (Array.isArray(sharedWorld.coopNationalDuets) && sharedWorld.coopNationalDuets.length) {
      out.coopNationalDuets = sharedWorld.coopNationalDuets.slice(-12);
    }
    if (sharedWorld.coopSeasonLadder && typeof sharedWorld.coopSeasonLadder === 'object') {
      const ladder = sharedWorld.coopSeasonLadder;
      out.coopSeasonLadder = {
        totals: ladder.totals && typeof ladder.totals === 'object' ? ladder.totals : {},
        seasons: Array.isArray(ladder.seasons) ? ladder.seasons.slice(-8) : [],
        lastYear: ladder.lastYear ?? null,
        sessionBadges:
          ladder.sessionBadges && typeof ladder.sessionBadges === 'object'
            ? ladder.sessionBadges
            : {},
      };
    }
    if (sharedWorld.coopRoomGazette && typeof sharedWorld.coopRoomGazette === 'object') {
      out.coopRoomGazette = sharedWorld.coopRoomGazette;
    }
    if (sharedWorld.coopRoomGazetteLast && typeof sharedWorld.coopRoomGazetteLast === 'object') {
      out.coopRoomGazetteLast = sharedWorld.coopRoomGazetteLast;
    }
    if (Array.isArray(sharedWorld.coopGazetteArchive) && sharedWorld.coopGazetteArchive.length) {
      out.coopGazetteArchive = sharedWorld.coopGazetteArchive.slice(-10);
    }
    if (sharedWorld.coopSessionEpilogue && typeof sharedWorld.coopSessionEpilogue === 'object') {
      out.coopSessionEpilogue = sharedWorld.coopSessionEpilogue;
    }
    if (sharedWorld.featureFlags && typeof sharedWorld.featureFlags === 'object') {
      out.featureFlags = sharedWorld.featureFlags;
    }

    return out;
  }

  function allMembersReady(room = session.room) {
    const members = room?.members || [];
    return members.length >= 2 && members.every((m) => m.ready && m.playerState?.club?.name);
  }

  /** Bramka startu sezonu: aktywni (nie emerytura) muszą mieć ready + turnStatus playing. */
  function allSeasonReady(room = session.room) {
    const active = (room?.members || []).filter((m) => !m.playerState?.retired);
    if (!active.length) return false;
    return active.every((m) => m.turnStatus === 'playing' && !!m.ready);
  }

  function seasonReadyCounts(room = session.room) {
    const active = (room?.members || []).filter((m) => !m.playerState?.retired);
    const ready = active.filter((m) => m.turnStatus === 'playing' && !!m.ready).length;
    return { ready, total: active.length };
  }

  async function createRoom(hostName, maxPlayers = 6, settings = null) {
    rememberDisplayName(hostName);
    await ensureApiVersionFresh();
    const body = {
      hostUserId: session.userId,
      hostName,
      gameVersion: GAME_VERSION,
      maxPlayers,
    };
    if (settings && typeof settings === 'object') body.settings = settings;
    const room = await request('/rooms', {
      method: 'POST',
      body: JSON.stringify(body),
    });
    return absorbAuthRoom(room);
  }

  async function updateRoomSettings(features) {
    if (!session.room?.id) throw new Error('Brak sesji');
    const room = await request(`/rooms/${session.room.id}/settings`, {
      method: 'PATCH',
      body: JSON.stringify({
        userId: session.userId,
        features: features && typeof features === 'object' ? features : {},
      }),
    });
    return finalizeMutation(room);
  }

  async function joinRoom(code, displayName) {
    rememberDisplayName(displayName);
    await ensureApiVersionFresh();
    const wanted = String(code || '').trim().toUpperCase();
    // Token z poprzedniego wejścia: gdy nadal jest ważny, serwer go nie rotuje
    // i druga karta / odświeżenie nie wywala pierwszej z sesji.
    const saved = lastRoom();
    const knownToken = session.memberToken
      || (saved && saved.code === wanted ? saved.memberToken : null);
    const room = await request('/rooms/join', {
      method: 'POST',
      body: JSON.stringify({
        code: wanted,
        userId: session.userId,
        displayName,
        gameVersion: GAME_VERSION,
        memberToken: knownToken || undefined,
      }),
    });
    return absorbAuthRoom(room);
  }

  async function getByCode(code) {
    const q = new URLSearchParams();
    if (session.userId) q.set('userId', session.userId);
    const suffix = q.toString() ? `?${q}` : '';
    const room = await request(
      `/rooms/by-code/${encodeURIComponent(String(code || '').trim().toUpperCase())}${suffix}`,
    );
    return room || null;
  }

  async function refresh() {
    if (!session.room?.id) return null;
    const room = await request(`/rooms/${session.room.id}`);
    session.room = room;
    if (room) rememberRoom(room);
    return room;
  }

  /** Mutacje: lite → merge; pełny room (start / resolve) → podmiana. */
  function finalizeMutation(room) {
    if (!room?.id) return null;
    if (room.lite) {
      session.room = applyLightPoll(session.room, room);
    } else {
      session.room = room;
      rememberRoom(room);
    }
    return session.room;
  }

  async function setReady(ready, playerState) {
    if (!session.room?.id) throw new Error('Brak sesji');
    const room = await request(`/rooms/${session.room.id}/ready`, {
      method: 'POST',
      body: JSON.stringify({
        userId: session.userId,
        ready: !!ready,
        playerState: playerState ? slimPlayerState(playerState) : undefined,
      }),
    });
    return finalizeMutation(room);
  }

  async function startRoom(sharedWorld) {
    if (!session.room?.id) throw new Error('Brak sesji');
    const room = await request(`/rooms/${session.room.id}/start`, {
      method: 'POST',
      body: JSON.stringify({
        userId: session.userId,
        sharedWorld: slimSharedWorld(sharedWorld),
      }),
    });
    return finalizeMutation(room);
  }

  async function submitTurn({ playerState, sharedWorld, isWorldAuthority }) {
    if (!session.room?.id) throw new Error('Brak sesji');
    const room = await request(`/rooms/${session.room.id}/turns/submit`, {
      method: 'POST',
      body: JSON.stringify({
        userId: session.userId,
        isWorldAuthority: !!isWorldAuthority,
        payload: {
          playerState: slimPlayerState(playerState),
          sharedWorld: slimSharedWorld(sharedWorld),
          submittedAt: new Date().toISOString(),
        },
      }),
    });
    return finalizeMutation(room);
  }

  async function resolveTurn() {
    if (!session.room?.id) throw new Error('Brak sesji');
    const room = await request(`/rooms/${session.room.id}/turns/resolve`, {
      method: 'POST',
      body: JSON.stringify({ userId: session.userId }),
    });
    return finalizeMutation(room);
  }

  /**
   * Serwer zwykle domyka turę przy ostatnim zgłoszeniu, ale endpoint resolve
   * istnieje również jako bezpieczny drugi krok. Po długich sesjach zdarzało
   * się, że wszystkie miejsca miały `submitted`, a pokój pozostawał w
   * `playing` — klienci pokazywali wtedy 2/2 bez końca.
   */
  function turnQuorumReached(room = session.room) {
    const active = (room?.members || []).filter((member) => !member.playerState?.retired);
    return active.length > 0 && active.every((member) => member.turnStatus === 'submitted');
  }

  async function resolveIfTurnComplete(room = session.room) {
    if (!room || room.status !== 'playing' || !turnQuorumReached(room) || !isHost(room)) {
      return room || null;
    }
    if (session.resolvePromise) return session.resolvePromise;
    session.resolvePromise = resolveTurn()
      .finally(() => { session.resolvePromise = null; });
    return session.resolvePromise;
  }

  async function kickMember(targetUserId) {
    if (!session.room?.id) throw new Error('Brak sesji');
    const room = await request(`/rooms/${session.room.id}/kick`, {
      method: 'POST',
      body: JSON.stringify({
        userId: session.userId,
        targetUserId,
      }),
    });
    return finalizeMutation(room);
  }

  async function leave({ forget = false } = {}) {
    const roomId = session.room?.id;
    const userId = session.userId;
    const token = session.memberToken;
    stopPoll();
    if (roomId && userId && token) {
      try {
        await request(`/rooms/${roomId}/leave`, {
          method: 'POST',
          body: JSON.stringify({ userId }),
        });
      } catch (_) {
        // Best-effort — local cleanup always runs (offline / already kicked).
      }
    }
    session.room = null;
    session.memberToken = null;
    if (forget) forgetRoom();
  }

  /**
   * Zamknięcie karty / nawigacja / odświeżenie — soft-disconnect (seat zostaje),
   * chyba że jesteś sam w pokoju: wtedy serwer kończy sesję (bez zombie lobby).
   * NIE zmiana karty (`visibilitychange`). `persisted` = bfcache → bez disconnect.
   * Twarde leave tylko przez OPUŚĆ SESJĘ (przy innych graczach host przechodzi dalej).
   */
  function disconnectOnPageHide(ev) {
    if (ev && ev.persisted) return;
    const roomId = session.room?.id;
    const userId = session.userId;
    const token = session.memberToken;
    if (!roomId || !userId || !token) return;
    const url = `${apiBase()}/rooms/${encodeURIComponent(roomId)}/disconnect`;
    const body = JSON.stringify({ userId, memberToken: token });
    const headers = {
      'Content-Type': 'application/json',
      'X-User-Id': userId,
      'X-Member-Token': token,
    };
    try {
      fetch(url, { method: 'POST', headers, body, keepalive: true });
    } catch (_) { /* ignore */ }
  }

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('pagehide', disconnectOnPageHide);
  }

  async function probeReconnect(code, memberToken) {
    const wanted = String(code || '').trim().toUpperCase();
    if (!wanted) return { canReconnect: false, reason: 'Brak kodu.' };
    const q = new URLSearchParams({
      code: wanted,
      userId: session.userId,
    });
    const token = memberToken || session.memberToken;
    if (token) q.set('memberToken', token);
    try {
      return await request(`/rooms/reconnect?${q.toString()}`);
    } catch (err) {
      return { canReconnect: false, reason: err?.message || String(err) };
    }
  }

  function me(room = session.room) {
    return (room?.members || []).find((m) => m.userId === session.userId) || null;
  }

  function isHost(room = session.room) {
    return !!me(room)?.isHost;
  }

  function inviteLink(room = session.room) {
    if (!room?.code) return '';
    const url = new URL(location.href);
    url.searchParams.set('onlineRoom', room.code);
    return url.toString();
  }

  function presenceDotHtml(member) {
    const self = member?.userId && member.userId === session.userId;
    const online = self || !!member?.presence?.online;
    const label = online ? 'połączony' : 'rozłączony — czekamy na powrót';
    return `<span class="online-presence-dot ${online ? 'is-online' : 'is-offline'}" title="${label}" aria-label="${label}"></span>`;
  }

  function membersHtml(room = session.room) {
    if (!room) return '';
    const hostView = isHost(room) && room.status === 'lobby';
    return `<ul class="online-members">${(room.members || []).map((m) => {
      const you = m.userId === session.userId ? ' (Ty)' : '';
      const host = m.isHost ? ' • gospodarz' : '';
      const clubName = m.playerState?.club?.name || '';
      const club = clubName ? ` • ${escape(clubName)}` : ' • bez klubu';
      const ready = room.status === 'lobby'
        ? (m.ready ? ' • gotowy' : (m.playerState?.club ? ' • klub OK, czeka' : ' • wybiera klub'))
        : ` • ${m.turnStatus}`;
      const kick = hostView && !m.isHost
        ? ` <button type="button" class="ghost online-kick-btn" data-kick-user="${escape(m.userId)}" aria-label="Wyrzuć ${escape(m.displayName)}">WYRZUĆ</button>`
        : '';
      const avatar = memberAvatarHtml(m);
      const dot = presenceDotHtml(m);
      const online = m.userId === session.userId || !!m?.presence?.online;
      const reconnect = online ? '' : '<span class="online-return-label">Rozłączony — miejsce czeka, wróci po linku</span>';
      return `<li class="online-member ${online ? 'is-connected' : 'is-disconnected'}"><span class="online-member-main">${dot}${avatar}<span class="online-member-line"><strong>${escape(m.displayName)}</strong>${you}${host}${club}${ready}${reconnect}</span></span>${kick}</li>`;
    }).join('')}</ul>`;
  }

  function memberAvatarHtml(member) {
    const club = member?.playerState?.club;
    const initial = String(member?.displayName || '?').trim().charAt(0).toUpperCase() || '?';
    const identity = typeof window !== 'undefined' ? window.PPS_IDENTITY : null;
    if (identity?.faceHtml) {
      const palette = club && window.PPS_COLOURS?.resolve?.(club);
      return identity.faceHtml(member?.userId || member?.displayName || initial, {
        className: 'online-member-avatar',
        title: member?.displayName || 'Zawodnik',
        label: `Portret: ${member?.displayName || 'zawodnik'}`,
        primary: palette?.primary,
        secondary: palette?.secondary
      });
    }
    if (!club?.name) {
      return `<span class="online-member-avatar is-empty" title="Bez klubu" aria-hidden="true"><span>${escape(initial)}</span></span>`;
    }
    const palette = (typeof window !== 'undefined' && window.PPS_COLOURS?.resolve?.(club))
      || { primary: '#777777', secondary: '#c8c8c8' };
    const primary = escape(palette.primary || '#777777');
    const secondary = escape(palette.secondary || '#c8c8c8');
    return `<span class="online-member-avatar" title="${escape(club.name)}" aria-hidden="true" style="--av-a:${primary};--av-b:${secondary}"><span>${escape(initial)}</span></span>`;
  }

  function escape(s) {
    return String(s ?? '').replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[ch]));
  }

  window.PPS_ONLINE_COOP = {
    GAME_VERSION,
    STALE_CLIENT_MESSAGE,
    session,
    uid,
    apiBase,
    ensureApiVersionFresh,
    fetchPresence,
    formatPresenceLine,
    compareGameVersions,
    createRoom,
    updateRoomSettings,
    joinRoom,
    getByCode,
    refresh,
    setReady,
    startRoom,
    submitTurn,
    resolveTurn,
    turnQuorumReached,
    resolveIfTurnComplete,
    kickMember,
    me,
    isHost,
    inviteLink,
    leave,
    probeReconnect,
    rememberRoom,
    lastRoom,
    forgetRoom,
    rememberDisplayName,
    lastDisplayName,
    /** Podpina reakcję na utratę dostępu do sesji (wyrzucenie / martwy token). */
    onAccessLost(fn) { session.onAccessLost = typeof fn === 'function' ? fn : null; },
    startPoll: startLobbyPoll,
    startLobbyPoll,
    startWaitPoll,
    stopPoll,
    pollOnce,
    slimPlayerState,
    slimSharedWorld,
    allMembersReady,
    allSeasonReady,
    seasonReadyCounts,
    membersHtml,
    request,
  };

  window.PPS?.mod?.registerPack?.({
    id: 'online-coop',
    requires: ['online_coop'],
    init() { /* klient REST gotowy przez window.PPS_ONLINE_COOP */ }
  });
})();
