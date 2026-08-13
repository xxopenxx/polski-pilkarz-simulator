/*
 * PPS Online Co-op — wspólne mecze.
 *
 * Obsługuje starcia z kolejki meczów decydujących, w których bierze udział
 * więcej niż jedna kariera z pokoju: derby sesji, mecz kluczowy, finał
 * pucharowy. Sesja meczu żyje na serwerze kilka minut i daje trzy rzeczy:
 *   1. wspólne ziarno — przebieg meczu jest identyczny u każdego klienta,
 *   2. głosowanie „gramy / symulujemy" (symulacja od połowy głosów),
 *   3. lockstep decyzji — każdy klika własne sytuacje, reszta je odtwarza.
 *
 * Gdy druga osoba nie dołączy w oknie oczekiwania (~60 s przy duecie;
 * w większej ekipie czekamy do skutku), mecz leci lokalnie z tym
 * samym ziarnem, więc wynik i tak wychodzi ten sam.
 * Przy 4+ karierach na tym samym meczu dobieramy pary home↔away.
 *
 * window.PPS_COOP_MATCH
 */
(() => {
  const OPEN_POLL_MS = 1200;
  const LIVE_POLL_MS = 900;
  const WAIT_SECONDS = 60;
  /**
   * Ile czekamy na decyzję współgracza. Limit jest hojny (kilka minut), bo
   * krótki rozjeżdżał lockstep, gdy ktoś dłużej myślał albo miał wolną sieć —
   * ale „bez limitu" oznaczało, że zamknięcie karty przez partnera wieszało
   * drugiego gracza na ekranie „Czekasz na jego decyzję…" do końca świata.
   * Po tym czasie (albo gdy serwer mówi, że sesja jest porzucona) mecz dogrywa
   * się automatycznie — kontroler ma na to gotową ścieżkę `timeoutChoice()`.
   */
  const REMOTE_TURN_TIMEOUT_MS = 5 * 60 * 1000;
  /** Odpytywanie awaryjne, gdy zmiany i tak przychodzą strumieniem. */
  const SAFETY_POLL_MS = 8000;

  function OC() { return window.PPS_ONLINE_COOP || null; }

  function escapeHtml(s) {
    return String(s ?? '').replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[ch]));
  }

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  /**
   * Klucz meczu. Musi wyjść identycznie u obu stron, więc nie może zależeć
   * od tego, kto jest „u siebie" — kluby idą posortowane.
   * `pairIndex` rozdziela równoległe pary przy 4+ zawodnikach na tym samym meczu.
   */
  function matchKeyFor(descriptor, pairIndex = 0) {
    const cm = descriptor?.coopMatch;
    if (!cm) return null;
    const ids = [cm.homeClubId, cm.awayClubId].filter(Boolean).map(String).sort();
    if (ids.length < 2) return null;
    const base = `${cm.year}|${cm.kind || 'match'}|${ids[0]}|${ids[1]}`;
    const idx = Math.max(0, Number(pairIndex) || 0);
    return idx > 0 ? `${base}|p${idx}` : base;
  }

  /**
   * Klucz wspólnego meczu reprezentacji.
   *
   * Kadry idą posortowane z tego samego powodu co kluby w `matchKeyFor`:
   * obie strony muszą wyliczyć ten sam klucz, nie znając „czyj" to mecz.
   * Faza siedzi w kluczu, bo te same dwie reprezentacje potrafią zagrać ze
   * sobą dwa razy w jednym turnieju — w grupie i w drabince.
   */
  function nationalMatchKeyFor(descriptor) {
    const nm = descriptor?.coopNationalMatch;
    if (!nm) return null;
    const teams = [nm.homeTeam, nm.awayTeam].filter(Boolean).map(String).sort();
    if (teams.length < 2) return null;
    const phase = String(nm.phase || 'match').replace(/\|/g, '/');
    return `NT|${nm.year}|${nm.kind || 'WORLD'}|${phase}|${teams[0]}|${teams[1]}`;
  }

  /**
   * Klucz sesji, w której pokój decyduje o CAŁYM turnieju reprezentacji
   * (gramy mecz po meczu czy szybki wynik). Nie zależy od kadry — wszyscy
   * uczestnicy tego samego turnieju muszą trafić do jednej poczekalni,
   * niezależnie od tego, kogo prowadzą.
   */
  function tournamentVoteKeyFor(kind, year) {
    // `Number(null)` to zero, więc sam `isFinite` przepuściłby brak roku
    // i cały pokój wylądowałby w poczekalni turnieju roku zerowego.
    const season = Number.parseInt(year, 10);
    if (!kind || !Number.isFinite(season)) return null;
    return `NT-CUP|${season}|${String(kind).replace(/\|/g, '/')}`;
  }

  /**
   * Klucz bariery po derby/openerach. Wszyscy w pokoju muszą dojść tutaj,
   * zanim ktokolwiek odpali symulację sezonu / EURO.
   */
  function seasonOpenersKeyFor(year) {
    const season = Number.parseInt(year, 10);
    if (!Number.isFinite(season)) return null;
    return `OPENERS|${season}`;
  }

  /** Klucz bariery jednej rundy derbów klubowych w konkretnej lidze. */
  function derbyRoundKeyFor(year, leagueKey, roundIndex) {
    const season = Number.parseInt(year, 10);
    const round = Number.parseInt(roundIndex, 10);
    if (!Number.isFinite(season) || !Number.isFinite(round) || !leagueKey) return null;
    const league = String(leagueKey).replace(/\|/g, '/');
    return `DERBY-ROUND|${season}|${league}|${Math.max(0, round)}`;
  }

  /**
   * Klucz synchronizacji fazy wspólnego turnieju (kolejka / runda KO).
   * Osobny od głosu o trybie i od klucza pojedynczego meczu — tu tylko
   * „czekamy, aż wszyscy dojdą do tej samej kolejki", bez lockstepu sytuacji.
   */
  function tournamentSyncKeyFor(kind, year, phase) {
    const season = Number.parseInt(year, 10);
    if (!kind || !Number.isFinite(season) || phase == null || phase === '') return null;
    const stage = String(phase).replace(/\|/g, '/');
    return `NT-SYNC|${season}|${String(kind).replace(/\|/g, '/')}|${stage}`;
  }

  /**
   * Miejsce w meczu reprezentacji. Jak `seatFromPlayer`, ale przynależność
   * bierze się z kadry, nie z klubu, a zawieszenie za kartki podaje wołający
   * — musi być policzone identycznie u obu klientów, więc nie wolno go czytać
   * z żywego stanu kariery.
   */
  function seatFromNationalPlayer(player, team, seatId, suspended = false) {
    const sync = player?.coopSync && typeof player.coopSync === 'object' ? player.coopSync : {};
    return {
      id: String(seatId),
      team: team === 'away' ? 'away' : 'home',
      name: player?.name || 'Zawodnik',
      position: sync.position || player?.position || 'MID',
      overall: Math.round(Number(sync.overall ?? player?.overall) || 65),
      // W kadrze nikt nie jest „rezerwowym klubowym" — o wejściu decyduje
      // status reprezentacyjny, a tego wizytówka nie niesie. Podstawowy.
      status: 'Podstawowy',
      isCaptain: false,
      eventMultiplier: 1,
      suspended: !!suspended,
      teammates: 50,
    };
  }

  /**
   * Kto z pokoju gra ten mecz reprezentacji. Obsługuje oba układy naraz:
   * kilka osób w tej samej kadrze siada po tej samej stronie (jak duet),
   * a dwie różne kadry z pokoju w jednej parze — po przeciwnych (jak derby).
   * `suspendedIds` musi pochodzić ze wspólnego zapisu turnieju, nie z lokalnej
   * kariery, inaczej klienty zbudują różne składy i lockstep pęknie.
   */
  function seatsForNationalMatch(descriptor, roomPlayers, suspendedIds = null) {
    const nm = descriptor?.coopNationalMatch;
    if (!nm) return [];
    const suspended = suspendedIds instanceof Set ? suspendedIds : new Set(suspendedIds || []);
    const out = [];
    (roomPlayers || []).forEach((player) => {
      if (player?.retired) return;
      const sync = player?.coopSync;
      // Tylko kto ogłosił TEN turniej (`tournamentKind`+year). Sama narodowość
      // albo `nationalCalled` wciągała ludzi w sezonie klubowym / bez powołania
      // (brak flagi + fallback) i poczekalnia wisiała do skutku.
      if (
        !sync
        || sync.tournamentKind == null
        || String(sync.tournamentKind) === ''
        || String(sync.tournamentKind) !== String(nm.kind)
        || Number(sync.tournamentYear) !== Number(nm.year)
        || sync.nationalCalled === false
      ) return;
      const country = sync.nationalTeam;
      if (!country) return;
      const team = country === nm.homeTeam ? 'home' : country === nm.awayTeam ? 'away' : null;
      if (!team) return;
      const userId = player.onlineUserId || player.coopPlayerId;
      if (!userId) return;
      out.push({
        userId,
        seat: seatFromNationalPlayer(player, team, userId, suspended.has(String(userId))),
      });
    });
    out.sort((a, b) => a.seat.id.localeCompare(b.seat.id));
    return out;
  }

  /** Miejsce na boisku w kształcie, jakiego oczekuje silnik i serwer. */
  function seatFromPlayer(player, team, seatId) {
    // Tylko wizytówka coopSync — lokalny kapitan / mnożnik eventów / chemia
    // różniły się między klientami i rozjeżdżały claimBeat (lockstep).
    const sync = player?.coopSync && typeof player.coopSync === 'object' ? player.coopSync : {};
    return {
      id: String(seatId),
      team: team === 'away' ? 'away' : 'home',
      name: player?.name || 'Zawodnik',
      position: sync.position || player?.position || 'MID',
      overall: Math.round(Number(sync.overall ?? player?.overall) || 65),
      status: sync.status || player?.status || 'Podstawowy',
      isCaptain: !!sync.isCaptain,
      eventMultiplier: 1,
      suspended: !!sync.suspended,
      teammates: 50,
    };
  }

  async function request(path, options) {
    const client = OC();
    if (!client) throw new Error('Brak modułu online co-op');
    return client.request(path, options);
  }

  const session = {
    active: null,      // ostatni stan sesji z serwera
    matchKey: null,
    mySeatId: null,
    choices: new Map(), // turn -> {selected, secondary}
    stream: null,      // EventSource z /events/match
    streamLive: false,
    // Odbudowa po trwałym zamknięciu strumienia (kod HTTP inny niż 200).
    streamRoomId: null,
    streamRetryTimer: null,
    streamRetries: 0,
  };

  /** Kto czeka na jakąkolwiek zmianę stanu sesji (pętle UI i lockstepu). */
  const listeners = new Set();
  const waiters = new Set();

  function onState(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function announceState() {
    waiters.forEach((wake) => { try { wake(); } catch (_) {} });
    waiters.clear();
    listeners.forEach((fn) => { try { fn(session.active); } catch (_) {} });
  }

  /** Czeka `ms`, ale budzi się natychmiast, gdy przyjdzie nowy stan sesji. */
  function sleepOrWake(ms) {
    return new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        waiters.delete(finish);
        resolve();
      };
      const timer = setTimeout(finish, ms);
      waiters.add(finish);
    });
  }

  function streamLive() {
    return !!session.stream && session.streamLive;
  }

  /** Odstęp odpytywania: przy żywym strumieniu tylko siatka bezpieczeństwa. */
  function pollGap(base) {
    return streamLive() ? Math.max(base, SAFETY_POLL_MS) : base;
  }

  function cancelStreamReopen() {
    if (session.streamRetryTimer) {
      clearTimeout(session.streamRetryTimer);
      session.streamRetryTimer = null;
    }
  }

  function closeStream() {
    cancelStreamReopen();
    if (session.stream) {
      try { session.stream.close(); } catch (_) {}
    }
    session.stream = null;
    session.streamLive = false;
  }

  /**
   * Powrót po strumień, gdy przeglądarka zamknęła go na dobre. Przerwy są
   * krótsze niż w pokoju — mecz trwa minuty, a bez pushu lockstep spada z ~30 ms
   * na 900 ms i gra zaczyna „mulić". Rozrzut i tu jest konieczny: obaj gracze
   * tracą strumień w tej samej sekundzie, bo pada ta sama instancja API.
   */
  function scheduleStreamReopen() {
    if (session.streamRetryTimer) return;
    const roomId = session.streamRoomId;
    if (!roomId || !session.matchKey) return;
    const step = Math.min(session.streamRetries, 3);
    const base = Math.min(3000 * Math.pow(2, step), 15000);
    const delay = Math.round(base * (0.7 + Math.random() * 0.6));
    session.streamRetries += 1;
    session.streamRetryTimer = setTimeout(() => {
      session.streamRetryTimer = null;
      if (session.stream || !session.matchKey) return;
      if (session.streamRoomId !== roomId) return;
      openStream(roomId);
    }, delay);
  }

  /**
   * Strumień sesji meczu. Serwer wysyła snapshot, a potem każdą nową decyzję —
   * dzięki temu lockstep nie musi pukać co 900 ms. Gdy strumień nie wstanie
   * (stary serwer, proxy bez SSE), zostaje samo odpytywanie i wszystko działa
   * jak wcześniej.
   */
  function openStream(roomId) {
    closeStream();
    if (typeof EventSource === 'undefined') return;
    const client = OC();
    const token = client?.session?.memberToken;
    if (!client || !token || !roomId || !session.matchKey) return;
    const query = new URLSearchParams({
      roomId,
      key: session.matchKey,
      userId: client.uid(),
      memberToken: token,
      sinceTurn: '0',
    });
    let es;
    try {
      es = new EventSource(`${client.apiBase()}/events/match?${query.toString()}`);
    } catch (_) {
      return;
    }
    session.stream = es;
    session.streamRoomId = roomId;
    es.onopen = () => {
      if (session.stream !== es) return;
      session.streamLive = true;
      session.streamRetries = 0;
    };
    es.onmessage = (event) => {
      if (session.stream !== es) return;
      session.streamLive = true;
      let data = null;
      try { data = JSON.parse(event.data); } catch (_) { return; }
      absorb(data);
    };
    es.onerror = () => {
      if (session.stream !== es) return;
      // Przeglądarka sama wznowi zerwane połączenie; my w międzyczasie
      // wracamy do gęstszego odpytywania, więc mecz nigdy nie stoi.
      session.streamLive = false;
      if (es.readyState !== EventSource.CLOSED) return;
      // Trwałe zamknięcie: bez tego mecz dogrywał się na odpytywaniu co 900 ms,
      // choć API wracało po chwili. `closeStream` kasuje timer, więc kolejkujemy
      // dopiero po nim.
      closeStream();
      scheduleStreamReopen();
    };
  }

  function reset() {
    closeStream();
    session.streamRoomId = null;
    session.streamRetries = 0;
    session.active = null;
    session.matchKey = null;
    session.mySeatId = null;
    session.choices = new Map();
    waiters.clear();
  }

  function absorb(state) {
    if (!state) return null;
    // Strumień wysyła decyzje przyrostowo, więc łączymy je z tym, co już mamy.
    session.active = state.choices && session.active
      ? { ...state, choices: state.choices }
      : state;
    (state.choices || []).forEach((choice) => {
      if (!session.choices.has(choice.turn)) session.choices.set(choice.turn, choice);
    });
    announceState();
    return session.active;
  }

  async function open({ roomId, matchKey, seasonYear, seat, meta, waitSeconds }) {
    reset();
    session.matchKey = matchKey;
    session.mySeatId = seat.id;
    const seconds = Number(waitSeconds);
    const state = await request(`/rooms/${encodeURIComponent(roomId)}/matches/open`, {
      method: 'POST',
      body: JSON.stringify({
        userId: OC().uid(),
        matchKey,
        seasonYear,
        seat,
        meta,
        // 0 = bez limitu (API). Domyślnie bez timera — limit tylko gdy caller poda >0.
        waitSeconds: Number.isFinite(seconds) ? seconds : 0,
      }),
    });
    const absorbed = absorb(state);
    // Od tej chwili serwer sam popycha decyzje i zmiany poczekalni.
    openStream(roomId);
    return absorbed;
  }

  async function poll(roomId, sinceTurn) {
    const query = new URLSearchParams({ roomId, key: session.matchKey });
    if (Number.isFinite(sinceTurn)) query.set('sinceTurn', String(sinceTurn));
    const state = await request(`/matches/state?${query.toString()}`);
    return absorb(state);
  }

  async function vote(roomId, choice) {
    const state = await request(
      `/rooms/${encodeURIComponent(roomId)}/matches/${encodeURIComponent(session.matchKey)}/vote`,
      { method: 'POST', body: JSON.stringify({ userId: OC().uid(), vote: choice }) },
    );
    return absorb(state);
  }

  async function lock(roomId) {
    const state = await request(
      `/rooms/${encodeURIComponent(roomId)}/matches/${encodeURIComponent(session.matchKey)}/lock`,
      { method: 'POST', body: JSON.stringify({ userId: OC().uid() }) },
    );
    return absorb(state);
  }

  async function submitChoice(roomId, turn, seatId, selected, secondary) {
    const state = await request(
      `/rooms/${encodeURIComponent(roomId)}/matches/${encodeURIComponent(session.matchKey)}/choice`,
      {
        method: 'POST',
        body: JSON.stringify({
          userId: OC().uid(), turn, seatId,
          selected: Array.isArray(selected) ? selected : [],
          secondary: secondary ?? null,
        }),
      },
    );
    absorb(state);
    return session.choices.get(turn) || null;
  }

  /** Wysyłka z ponowieniami — bez ACK nie wolno iść dalej lokalnie (rozjazd). */
  async function submitChoiceReliable(roomId, turn, seatId, selected, secondary) {
    let lastErr = null;
    for (let attempt = 0; attempt < 8; attempt++) {
      try {
        const choice = await submitChoice(roomId, turn, seatId, selected, secondary);
        if (choice) return choice;
      } catch (err) {
        lastErr = err;
        // Rozjazd lockstepu nie naprawi się przez ponowienie — serwer trzyma na
        // tej kolejce decyzję innego miejsca. Przerywamy od razu, zamiast
        // przez osiem prób udawać awarię sieci.
        if (/Rozjazd lockstepu/i.test(String(err?.message || ''))) throw err;
      }
      await sleep(LIVE_POLL_MS + attempt * 200);
      try {
        await poll(roomId, turn - 1);
        const known = session.choices.get(turn);
        if (known) return known;
      } catch (_) { /* poll padł — kolejna próba submitu */ }
    }
    throw lastErr || new Error('Nie udało się wysłać decyzji do sesji');
  }

  async function finish(roomId, result, abandoned = false) {
    try {
      const state = await request(
        `/rooms/${encodeURIComponent(roomId)}/matches/${encodeURIComponent(session.matchKey)}/finish`,
        {
          method: 'POST',
          body: JSON.stringify({ userId: OC().uid(), result: result || null, abandoned: !!abandoned }),
        },
      );
      return absorb(state);
    } catch (_) {
      // Zamknięcie sesji jest kosmetyczne — mecz i tak jest już rozegrany.
      return session.active;
    }
  }

  /**
   * Odczyt wyniku sesji bez resetowania lokalnego stanu aktywnego meczu.
   * Turniej multi-kadra dogląda tu cudze starcia (AI vs człowiek / 1v1),
   * żeby drabinka u każdego klienta dostała ten sam rezultat.
   */
  async function peekResult(roomId, matchKey) {
    if (!roomId || !matchKey) return null;
    try {
      const query = new URLSearchParams({ roomId, key: matchKey });
      const state = await request(`/matches/state?${query.toString()}`);
      if (state?.result && Number.isFinite(Number(state.result.gf))) return state.result;
      return null;
    } catch (_) {
      return null;
    }
  }

  /** Czy właściciel tego miejsca wypadł z meczu (zamknął, porzucił, skończył). */
  function seatOwnerGone(seatId) {
    const state = session.active;
    if (!state) return false;
    if (state.status === 'abandoned') return true;
    const owner = (state.participants || []).find((p) => String(p.seatId) === String(seatId));
    // Miejsce bez uczestnika w zamkniętej już poczekalni to duch: skład bierze
    // się z rostera pokoju, więc mecz kadry potrafi wystawić kogoś, kto do
    // sesji nigdy nie dołączył. Bez tego lockstep czekał na każdą jego sytuację
    // pełne REMOTE_TURN_TIMEOUT_MS (5 min), zamiast od razu dograć ją sędziowsko.
    // Decyzja jest zgodna u obu klientów: `timeoutChoice()` nie losuje.
    if (!owner) return state.status !== 'open';
    // Uczestnik, który zgłosił koniec meczu, nie przyśle już żadnej decyzji.
    return !!owner.finished;
  }

  /** Most do kontrolera meczu: wysyła moje decyzje i dostarcza cudze. */
  function remoteBridge(roomId) {
    return {
      async submit(turn, seatId, selected, secondary) {
        return submitChoiceReliable(roomId, turn, seatId, selected, secondary);
      },
      /**
       * Czeka na cudzą decyzję. Zwraca `null`, gdy właściciel miejsca odpadł
       * albo minął limit — kontroler dogrywa wtedy sytuację automatycznie
       * zamiast wisieć w nieskończoność.
       */
      async waitFor(turn, expectedSeatId) {
        const deadline = Date.now() + REMOTE_TURN_TIMEOUT_MS;
        let lastPoll = Date.now();
        for (;;) {
          const known = session.choices.get(turn);
          if (known) {
            if (expectedSeatId && known.seatId && String(known.seatId) !== String(expectedSeatId)) {
              // Serwer ma na tej kolejce decyzję innego miejsca niż my — to
              // znaczy, że klienty numerują sytuacje inaczej. Dalsza gra tylko
              // pogłębi rozjazd, więc przerywamy jawnie.
              throw new Error(
                `Rozjazd lockstepu: kolejka ${turn} należy do miejsca ${known.seatId}, oczekiwano ${expectedSeatId}`,
              );
            }
            return known;
          }
          if (seatOwnerGone(expectedSeatId)) return null;
          if (Date.now() >= deadline) return null;
          const gap = pollGap(LIVE_POLL_MS);
          // Przy żywym strumieniu decyzja przychodzi pushem i budzi `sleepOrWake`;
          // odpytujemy tylko wtedy, gdy push milczy dłużej niż siatka.
          if (Date.now() - lastPoll >= gap) {
            lastPoll = Date.now();
            try {
              await poll(roomId, turn - 1);
            } catch (_) { /* przejściowy błąd sieci — próbujemy dalej */ }
            continue;
          }
          await sleepOrWake(Math.max(120, gap - (Date.now() - lastPoll)));
        }
      },
    };
  }

  // ---- UI: poczekalnia i głosowanie -----------------------------------

  function participantsHtml(state, myUserId) {
    return `<ul class="coop-match-roster">${(state.participants || []).map((p) => {
      const you = p.userId === myUserId ? ' (Ty)' : '';
      const side = p.seat?.team === 'away' ? 'goście' : 'gospodarze';
      const seatName = String(p.seat?.name || '').trim();
      const display = String(p.displayName || '').trim();
      // Nick sesji = imię postaci → bez „Jacek — Jacek”.
      const same = seatName && display
        && seatName.localeCompare(display, 'pl', { sensitivity: 'accent' }) === 0;
      const who = same || !seatName
        ? `<strong>${escapeHtml(display || seatName || 'Gracz')}</strong>${you}`
        : `<strong>${escapeHtml(display)}</strong>${you} — ${escapeHtml(seatName)}`;
      const voted = p.vote === 'sim' ? ' · symulacja'
        : p.vote === 'play' ? ' · gramy' : '';
      return `<li>${who} · ${side}${voted}</li>`;
    }).join('')}</ul>`;
  }

  /** Kogo jeszcze nie ma w poczekalni — po planowanych miejscach (userId / nick). */
  function waitingForHtml(expectedSeats, state, myUserId) {
    const seats = Array.isArray(expectedSeats) ? expectedSeats : [];
    if (!seats.length) return '';
    const joined = new Set((state?.participants || []).map((p) => p.userId));
    const missing = seats.filter((entry) => entry?.userId && !joined.has(entry.userId));
    if (!missing.length) return '';
    const names = missing.map((entry) => {
      const you = entry.userId === myUserId ? ' (Ty)' : '';
      const nick = entry.seat?.name || entry.displayName || 'Gracz';
      const side = entry.seat?.team === 'away' ? 'goście' : entry.seat?.team === 'home' ? 'gospodarze' : '';
      return `<li><strong>${escapeHtml(nick)}</strong>${you}${side ? ` — ${side}` : ''} <em>jeszcze nie dołączył</em></li>`;
    }).join('');
    return `<p class="coop-match-waiting-for"><strong>Czekam na:</strong></p>`
      + `<ul class="coop-match-roster coop-match-roster-missing">${names}</ul>`;
  }

  /**
   * Ile miejsc poczekalnia musi zebrać: max(plan lokalny, próg z serwera).
   * Przy 2v1 klient z niepełnym rosterem widzi 2, a kolega z pełnym — 3;
   * serwer trzyma `max` w `meta.expectedParticipants`, więc bierzemy to z góry.
   */
  function expectedLobbyCount(localCount, state) {
    const local = Math.max(0, Number(localCount) || 0);
    const server = Number(state?.meta?.expectedParticipants) || 0;
    return Math.max(local, server);
  }

  /**
   * Czy w tej sesji nie ma już na co czekać ani nad czym głosować.
   *
   * Przy 6 karierach starcie regularnie zastaje kogoś samego w poczekalni:
   * klika „NIE CZEKAJ", rozgrywa mecz wspólnym losem i zapisuje wynik. Reszta
   * dochodzi minutę później do sesji, która ma już `result`, ale wciąż
   * `mode:'pending'` — i nigdy nie zbierze kompletu, bo pierwszy gracz zdążył
   * wyjść. Bez tej furtki spóźnialscy wisieli na ekranie „JAK GRAMY?" do końca
   * świata, zamiast po prostu przejąć zapisany wynik.
   */
  function sessionOver(state) {
    if (!state) return false;
    if (state.status === 'abandoned') return true;
    return !!state.result && Number.isFinite(Number(state.result.gf));
  }

  /**
   * Czeka na resztę uczestników — domyślnie do skutku („NIE CZEKAJ” wychodzi wcześniej).
   *
   * `timedWait:true` włącza limit (`waitSeconds` albo WAIT_SECONDS). Serwer przy 3+
   * miejscach ustawia `openUntil` na sentynel „bez limitu", więc własne okno
   * musimy dołożyć po stronie klienta.
   *
   * `lockOnTimeout:false` kończy czekanie bez domykania sesji na serwerze.
   * `lock()` rozstrzyga tryb (brak głosów „sim" = `together`), więc domknięcie
   * poczekalni po cichu decydowało za obecnych: przy nieobecnym trzecim graczu
   * `runVote` był pomijany i cała ekipa dostawała „GRAMY" bez jednego kliknięcia.
   */
  function waitForParticipants(roomId, ui, expectedCount, opts = {}) {
    return new Promise((resolve) => {
      let stopped = false;
      const myId = OC().uid();
      const expectedSeats = Array.isArray(opts.expectedSeats) ? opts.expectedSeats : [];
      const count = expectedSeats.length || expectedCount;
      const timed = opts.timedWait === true;
      const ownSecs = Number(opts.waitSeconds);
      const ownWindow = Date.now() + (Number.isFinite(ownSecs) && ownSecs > 0 ? ownSecs : WAIT_SECONDS) * 1000;
      const fromServer = Date.parse(session.active?.openUntil || '');
      const deadline = timed
        ? Math.min(Number.isFinite(fromServer) ? fromServer : ownWindow, ownWindow)
        : null;

      let timer = null;
      let unsubscribe = null;
      const finishWait = (state) => {
        if (stopped) return;
        stopped = true;
        // Bez tego „NIE CZEKAJ" zostawiał chodzący interval na jeszcze jeden cykl.
        if (timer) { clearInterval(timer); timer = null; }
        if (unsubscribe) { unsubscribe(); unsubscribe = null; }
        resolve(state || session.active);
      };

      const isReady = (state) => {
        if (!state) return false;
        if (sessionOver(state)) return true;
        if (state.status !== 'open') return true;
        return (state.participants || []).length >= expectedLobbyCount(count, state);
      };

      const render = () => {
        const state = session.active;
        if (!state) return;
        // Pełna poczekalnia / zamknięta sesja → wychodzimy. Sam render bez
        // `finishWait` zostawiał UI na „wszyscy są" albo na „NIE CZEKAJ", gdy
        // SSE zgubiło jedno zdarzenie przy żywym streamie (interval wtedy
        // w ogóle nie odpytywał serwera).
        if (isReady(state)) {
          finishWait(state);
          return;
        }
        const joined = (state.participants || []).length;
        const need = expectedLobbyCount(count, state);
        const waitHint = opts.waitHint != null
          ? opts.waitHint
          : (timed
            ? `<br>Zostało ${Math.max(0, Math.round((deadline - Date.now()) / 1000))} s. Jeśli nikt nie dojdzie, o wyniku zdecyduje wspólny los sesji.`
            : '<br>Czekam na komplet.');
        ui.setText(
          `<p class="coop-tour-wait-lead"><strong>Czekam na ekipę (${joined}/${need}).</strong></p>`
            + waitHint
            + waitingForHtml(expectedSeats, state, myId)
            + participantsHtml(state, myId),
        );
        ui.setTitle(opts.title || 'WSPÓLNY MECZ — POCZEKALNIA');
        // Bariery fazy (openers / turniej) nie mogą mieć „NIE CZEKAJ" — inaczej
        // połowa pokoju leci w EURO, a druga jeszcze gra derby.
        if (opts.allowSkip === false) {
          ui.setChoices([]);
          return;
        }
        ui.setChoices([
          {
            label: 'NIE CZEKAJ',
            stake: 'Bez rywala o wyniku zdecyduje wspólny los sesji — czekanie ani pośpiech nikomu nie dają przewagi.',
            onClick: async () => {
              // Świeży poll: kolega mógł dołączyć w tej samej sekundzie, a lokalny
              // snapshot jeszcze tego nie widział — wtedy „NIE CZEKAJ" nie powinno
              // spychać nas w prywatny turniej.
              try {
                if (session.matchKey) await poll(roomId);
              } catch (_) { /* zostaje session.active */ }
              finishWait(session.active);
            },
          },
        ]);
      };

      // Dopóki strumień żyje, każdy dołączający budzi ten callback od razu —
      // odpytywanie niżej zostaje tylko jako siatka bezpieczeństwa.
      unsubscribe = onState((state) => {
        if (stopped || !state) return;
        if (isReady(state)) {
          finishWait(state);
          return;
        }
        render();
      });

      render();
      timer = setInterval(async () => {
        if (stopped) { clearInterval(timer); return; }
        try {
          // Zawsze odświeżaj stan w tle — samo `streamLive` nie gwarantuje,
          // że dostaliśmy event o dołączeniu drugiej osoby.
          const state = await poll(roomId);
          if (state && isReady(state)) {
            finishWait(state);
            return;
          }
        } catch (_) { /* poll padł — spróbujemy za chwilę */ }
        const needNow = expectedLobbyCount(count, session.active);
        if (timed && deadline && (session.active?.participants || []).length < needNow && Date.now() >= deadline) {
          if (opts.lockOnTimeout === false) { finishWait(session.active); return; }
          try { finishWait(await lock(roomId)); } catch (_) { finishWait(session.active); }
          return;
        }
        render();
      }, OPEN_POLL_MS);
    });
  }

  /**
   * Głosowanie „gramy / symulujemy". GRAMY odpala od razu; symulacja od połowy.
   *
   * `copy` podmienia same napisy — mechanika jest ta sama dla pojedynczego
   * starcia i dla decyzji o całym turnieju reprezentacji, więc nie ma powodu
   * kopiować pętli głosowania tylko po to, żeby zmienić nagłówek.
   */
  function runVote(roomId, ui, copy = {}) {
    return new Promise((resolve) => {
      let stopped = false;
      let timer = null;
      let unsubscribe = null;
      const myId = OC().uid();

      const done = (state) => {
        if (stopped) return;
        stopped = true;
        // `let` zamiast `const`: `render()` niżej potrafi wywołać `done()`
        // jeszcze przed przypisaniem timera — przy `const` był to ReferenceError,
        // który cicho zamieniał wspólny mecz w lokalną symulację.
        if (timer) { clearInterval(timer); timer = null; }
        if (unsubscribe) { unsubscribe(); unsubscribe = null; }
        resolve(state || session.active);
      };

      /** Koniec głosowania dopiero gdy serwer rozstrzygnął tryb — sam klik
       *  „ZASYMULUJ" przy 3+ osobach zostawiał mode=pending i psuł lockstep. */
      const afterVote = (state) => {
        if (state && state.mode !== 'pending') done(state);
        else render();
      };

      const render = () => {
        const state = session.active;
        if (!state) return;
        // Starcie już rozegrane (albo porzucone) — nie ma nad czym głosować,
        // a tryb i tak zostanie „pending", bo poczekalnia się nie zapełni.
        if (sessionOver(state)) { done(state); return; }
        if (state.mode !== 'pending') { done(state); return; }
        // Liczone przy każdym renderze: spóźniony uczestnik podnosi próg na
        // serwerze, a zamrożone `total` pokazywało wtedy nieprawdę.
        const total = (state.participants || []).length;
        const lobbyNeed = expectedLobbyCount(0, state);
        const waitingForLobby = state.status === 'open' && lobbyNeed > total;
        const need = Math.ceil(Math.max(total, lobbyNeed) / 2);
        const simVotes = (state.participants || []).filter((p) => p.vote === 'sim').length;
        ui.setTitle(copy.title || 'WSPÓLNY MECZ');
        const lobbyHint = waitingForLobby
          ? `<p class="coop-tour-wait-note"><strong>Jeszcze nie wszyscy (${total}/${lobbyNeed}).</strong> Głos już się zapisze.</p>`
          : '';
        const leadBlock = copy.body
          ? copy.body
          : (copy.lead
            ? `<p class="coop-tour-wait-lead"><strong>${copy.lead}</strong></p>`
            : '');
        const voteNote = `<p class="coop-vote-tally">${escapeHtml(copy.simWord || 'Symulacja')} `
          + `<b>${simVotes}/${total}</b>`
          + ` · trzeba ${need}</p>`;
        ui.setText(
          leadBlock
          + lobbyHint
          + voteNote
          + (copy.hideRoster ? '' : participantsHtml(state, myId)),
        );
        const mine = (state.participants || []).find((p) => p.userId === myId);
        const playLabel = copy.playLabel || 'GRAMY';
        const simLabel = copy.simLabel || 'ZASYMULUJ';
        ui.setChoices([
          {
            label: mine?.vote === 'play' ? `${playLabel} ✓` : playLabel,
            stake: waitingForLobby
              ? 'Głos zapisany — mecz ruszy, gdy dołączy reszta.'
              : (copy.playStake || 'Na żywo — start od razu.'),
            onClick: async () => { try { afterVote(await vote(roomId, 'play')); } catch (_) {} },
          },
          {
            label: mine?.vote === 'sim' ? `${simLabel} ✓` : simLabel,
            stake: copy.simStake || 'Wspólny los (½ głosów).',
            onClick: async () => { try { afterVote(await vote(roomId, 'sim')); } catch (_) {} },
          },
        ]);
      };

      // Cudzy głos rozstrzyga tryb — przy żywym strumieniu widzimy go od razu.
      unsubscribe = onState((state) => {
        if (stopped || !state) return;
        if (sessionOver(state) || state.mode !== 'pending') { done(state); return; }
        render();
      });

      render();
      if (stopped) return;
      timer = setInterval(async () => {
        if (stopped) return;
        try {
          if (!streamLive()) {
            const state = await poll(roomId);
            if (state && (sessionOver(state) || state.mode !== 'pending')) { done(state); return; }
          }
          render();
        } catch (_) { /* spróbujemy za chwilę */ }
      }, OPEN_POLL_MS);
    });
  }

  /**
   * Kto z pokoju gra ten mecz. Zwraca listę miejsc; mniej niż dwa oznacza,
   * że to zwykły mecz jednego gracza i wspólna sesja się nie zawiązuje.
   */
  function seatsForMatch(descriptor, roomPlayers, myUserId) {
    const cm = descriptor?.coopMatch;
    if (!cm) return [];
    const out = [];
    (roomPlayers || []).forEach((player) => {
      const clubId = player?.coopSync?.clubId;
      if (!clubId || player.retired) return;
      const team = clubId === cm.homeClubId ? 'home' : clubId === cm.awayClubId ? 'away' : null;
      if (!team) return;
      const userId = player.onlineUserId || player.coopPlayerId;
      // Bez unikalnego id miejsca silnik scaliłby dorobek obu graczy w jedno.
      if (!userId) return;
      out.push({ userId, seat: seatFromPlayer(player, team, userId) });
    });
    // Stała kolejność miejsc u każdego klienta — silnik rozdaje po niej akcje.
    out.sort((a, b) => a.seat.id.localeCompare(b.seat.id));
    return out;
  }

  /**
   * Przy równych 2v2 / 3v3… dobieramy rozłączne pary home↔away, żeby nikt
   * nie czekał w pustej poczekalni na 3.–4. osobę z tego samego klubu.
   * Każda para ma własny matchKey (`|pN`).
   *
   * Przy nierównych stronach (2v1, 3v1, 3v2…) WSZYSCY zostają w jednej sesji —
   * inaczej „nadmiarowy” kolega z klubu wypadał z meczu (seats=[]).
   */
  function pairSeatsForMatch(allSeats, myUserId) {
    const seats = Array.isArray(allSeats) ? allSeats : [];
    if (seats.length <= 2) {
      return { seats, pairIndex: 0, totalPairs: seats.length >= 2 ? 1 : 0 };
    }
    const home = seats.filter((e) => e.seat?.team === 'home');
    const away = seats.filter((e) => e.seat?.team === 'away');
    // Jedna strona ma tylko jednego gracza (albo strony nierówne) → jeden mecz we wszystkich.
    if (home.length < 2 || away.length < 2 || home.length !== away.length) {
      return { seats, pairIndex: 0, totalPairs: seats.length >= 2 ? 1 : 0 };
    }
    const pairCount = home.length;
    let myPair = -1;
    for (let i = 0; i < pairCount; i++) {
      if (home[i].userId === myUserId || away[i].userId === myUserId) {
        myPair = i;
        break;
      }
    }
    if (myPair < 0) {
      return { seats: [], pairIndex: -1, totalPairs: pairCount };
    }
    return {
      seats: [home[myPair], away[myPair]].sort((a, b) => a.seat.id.localeCompare(b.seat.id)),
      pairIndex: myPair,
      totalPairs: pairCount,
    };
  }

  window.PPS_COOP_MATCH = {
    matchKeyFor,
    nationalMatchKeyFor,
    tournamentVoteKeyFor,
    tournamentSyncKeyFor,
    seasonOpenersKeyFor,
    derbyRoundKeyFor,
    seatsForMatch,
    seatsForNationalMatch,
    pairSeatsForMatch,
    seatFromPlayer,
    seatFromNationalPlayer,
    session,
    open,
    poll,
    vote,
    lock,
    finish,
    peekResult,
    remoteBridge,
    waitForParticipants,
    runVote,
    expectedLobbyCount,
    reset,
    escapeHtml,
    // Diagnostyka / testy: czy zmiany idą pushem, czy jedziemy na odpytywaniu.
    streamLive,
    onState,
  };

  window.PPS?.mod?.registerPack?.({
    id: 'coop-matches',
    requires: ['shared_matches'],
    init() { /* PPS_COOP_MATCH gotowy */ }
  });
})();
