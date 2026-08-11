/**
 * PPS mod kernel — rejestr feature’ów, hooki, packi.
 * Ładowany przed skryptami moda. OG nie zależy od tego pliku.
 */
(function (global) {
  'use strict';

  const PREFS_KEY = 'pps.featurePrefs';
  const CONTENT_VERSION = '1.64-mod.4.0-overlay';

  /** @typedef {{ id: string, label: string, blurb?: string, group: string, groupLabel: string, defaultOn: boolean, dependsOn?: string[], modes?: string[], requiresModule?: string, hideInOnlineLobby?: boolean }} FeatureDef */

  /** @type {FeatureDef[]} */
  const CATALOG = [
    // Tryby
    /*
     * Co-op online WYMAGA kodeka zapisu.
     *
     * Nie chodzi o bazę — do Supabase i tak leci `slimPlayerState`, bezwarunkowo
     * po obu stronach. Chodzi o `localStorage`: kariera co-opu to najcięższy
     * zapis w grze (~4,6 MB na czterech graczy bez kodeka, ~180 kB z nim), a
     * limit przeglądarki to ~5 MB. Bez kodeka sesja online potrafi po prostu
     * przestać się zapisywać — `safeLocalSet` połyka wyjątek przepełnienia,
     * więc gracz traci karierę bez ostrzeżenia.
     */
    /*
     * Tylko tryb `online` — na ekranie „Jak zaczynasz karierę?” nie ma sensu
     * checkboxa „Co-op online”: wejście jest przyciskiem CO-OP ONLINE.
     * W lobby też ukryte (`hideInOnlineLobby`) — wymusza je `lockOnlineFeatures`.
     */
    { id: 'online_coop', label: 'Co-op online', blurb: 'Wspólna kariera przez internet: wspólny kod pokoju, tury i tabela. Przykład: Ty w Wiśle, kolega w Lechu — ten sam sezon, synchronizacja wyników po każdej turze.', group: 'modes', groupLabel: 'Tryby', defaultOn: true, modes: ['online'], requiresModule: 'PPS_ONLINE_COOP', dependsOn: ['save_codec_v2'], hideInOnlineLobby: true },
    { id: 'async_coop', label: 'Async co-op (kod sezonu)', blurb: 'Wysyłasz znajomemu kod z podsumowaniem sezonu (bez live). Przykład: po sezonie kopiujesz kod, on wkleja u siebie i widzi Twoje wyniki, klub i trofea.', group: 'modes', groupLabel: 'Tryby', defaultOn: true, modes: ['solo', 'local'], dependsOn: [] },
    // Ukryty w lobby online: w pokoju online nie jest wyborem, tylko warunkiem.
    { id: 'save_codec_v2', label: 'Kodek zapisu v2', blurb: 'Kompresuje zapis kariery, żeby zmieścić się w limicie przeglądarki. Bez tego długa sesja co-op potrafi przestać się zapisywać po cichu — szczególnie przy kilku graczach.', group: 'modes', groupLabel: 'Tryby', defaultOn: true, modes: ['solo', 'local', 'online'], requiresModule: 'PPSSaveCodec', hideInOnlineLobby: true },

    // Kariera
    { id: 'tactical_roles', label: 'Role taktyczne', blurb: 'Wybierasz rolę na boisku (np. „box-to-box”, skrzydłowy). Wpływa na to, jak rozwijasz się i jak wyglądają decyzje sezonu — nie jest to sam kosmetyk nazwy pozycji.', group: 'career', groupLabel: 'Kariera', defaultOn: true, modes: ['solo', 'local', 'online'] },
    { id: 'academy', label: 'Akademia młodzieżowa', blurb: 'Jako młody możesz startować z akademii / rezerw z krótszą ścieżką do pierwszej drużyny. Przykład: 16-latek w akademii Legii zamiast od razu w seniorach Ekstraklasy.', group: 'career', groupLabel: 'Kariera', defaultOn: true, modes: ['solo', 'local', 'online'] },
    { id: 'chemistry', label: 'Chemia szatni', blurb: 'Relacje z trenerem i kapitanem rosną lub spadają po decyzjach. Przykład: kłótnia o minuty obniża chemię ze sztabem — łatwiej o ławkę albo konflikt przy transferze.', group: 'career', groupLabel: 'Kariera', defaultOn: true, modes: ['solo', 'local', 'online'] },
    { id: 'agent_market', label: 'Agent i rynek', blurb: 'Agent bierze prowizję i wpływa na oferty. Przykład: lojalny agent dokłada sloty na rynku; agresywny cut zwiększa prowizję z pensji, ale czasem otwiera lepsze kluby.', group: 'career', groupLabel: 'Kariera', defaultOn: true, modes: ['solo', 'local', 'online'] },
    { id: 'loans_winter', label: 'Wypożyczenia i okno zimowe', blurb: 'Po jesieni możesz naciskać o minuty, zostać albo iść na wypożyczenie. Przykład: brak gry w dużym klubie → wypożyczenie do 1. ligi na wiosnę zamiast siedzenia na ławce.', group: 'career', groupLabel: 'Kariera', defaultOn: true, modes: ['solo', 'local', 'online'] },
    { id: 'youth_nt', label: 'Kadry młodzieżowe', blurb: 'U-15 / U-17 / U-19 / olimpijska zamiast od razu A. Przykład: powołanie do U-19 daje mecze i media, zanim dojdziesz do pełnej reprezentacji.', group: 'career', groupLabel: 'Kariera', defaultOn: true, modes: ['solo', 'local', 'online'] },
    { id: 'lifestyle', label: 'Styl życia', blurb: 'Decyzje o kasie, stresie i inwestycjach poza boiskiem. Przykład: ryzykowna inwestycja może dać bufor finansowy albo podbić stres i wpłynąć na formę.', group: 'career', groupLabel: 'Kariera', defaultOn: true, modes: ['solo', 'local', 'online'] },
    { id: 'key_league_matches', label: 'Kluczowe mecze ligowe', blurb: 'Od czasu do czasu sezon wyróżnia mecz „o wszystko” (np. derbowy lub o utrzymanie). To osobna decyzja / waga meczu, nie każdy kolejkowy mecz ligowy.', group: 'career', groupLabel: 'Kariera', defaultOn: true, modes: ['solo', 'local', 'online'] },
    { id: 'continental_cups', label: 'Drabinka pucharów kontynentalnych', blurb: 'Europejskie puchary mają własną ścieżkę i napięcie sezonu. Przykład: awans z grupy Ligi Europy generuje osobne mecze i historię w karierze, nie tylko wpis w tabeli.', group: 'career', groupLabel: 'Kariera', defaultOn: true, modes: ['solo', 'local', 'online'] },
    { id: 'injury_rehab_choices', label: 'Wybory przy rehabilitacji', blurb: 'Kontuzja to nie tylko „pauza X tygodni” — wybierasz tempo powrotu. Przykład: szybki powrót vs ostrożna rehab; ryzykujesz nawrót albo tracisz więcej kolejek.', group: 'career', groupLabel: 'Kariera', defaultOn: true, modes: ['solo', 'local', 'online'] },
    { id: 'media_legend_panels', label: 'Media i księga legend', blurb: 'Notki medialne i panel legendy zbierają Twoją historię. Przykład: transfer, powołanie albo skandal lądują w logu mediów i w podsumowaniu kariery.', group: 'career', groupLabel: 'Kariera', defaultOn: true, modes: ['solo', 'local', 'online'] },
    { id: 'coach_career', label: 'Kariera trenerska', blurb: 'Po emeryturze zawodnika możesz usiąść na ławce. Przykład: prowadzisz klub przez kilka sezonów z decyzjami o wyniku vs młodzież, bez pompowania OVR piłkarza.', group: 'career', groupLabel: 'Kariera', defaultOn: true, modes: ['solo', 'local', 'online'] },
    { id: 'sponsors_fans_records', label: 'Sponsorzy, kibice, rekordy', blurb: 'Dodatkowa warstwa: sponsoring, nastroje kibiców i rekordy osobiste. Przykład: dobra passa zwiększa zainteresowanie sponsora; rekord bramek ląduje w extras.', group: 'career', groupLabel: 'Kariera', defaultOn: true, modes: ['solo', 'local', 'online'], requiresModule: 'PPS_CAREER_EXTRAS' },

    // Co-op smaki
    { id: 'coop_season_challenge', label: 'Wspólny cel sezonu', blurb: 'Pokój dostaje jeden wspólny cel na sezon (np. awans / puchar). Przykład: wszyscy grają pod ten sam challenge — na koniec sezonu widać, czy grupa go domknęła.', group: 'coop', groupLabel: 'Co-op', defaultOn: true, modes: ['local', 'online'] },
    { id: 'coop_room_derbies', label: 'Derby sesji', blurb: 'Gdy gracie w klubach z tej samej ligi, sezon może dostać „derby pokoju”. Przykład: Wisła vs Cracovia w jednej sesji — wyróżnione starcie między Wami, nie zwykła kolejka.', group: 'coop', groupLabel: 'Co-op', defaultOn: true, modes: ['local', 'online'] },
    { id: 'coop_club_duets', label: 'Duety klubowe', blurb: 'Dwóch graczy w tym samym klubie buduje duet. Przykład: obaj w Lechu — chemia / bonus współpracy w kolejnym sezonie, gdy graliście razem.', group: 'coop', groupLabel: 'Co-op', defaultOn: true, modes: ['local', 'online'] },
    { id: 'coop_national_duets', label: 'Wspólna reprezentacja', blurb: 'Gdy obaj jesteście w kadrze, sesja to zauważa. Przykład: dwa powołania w tym samym zgrupowaniu — osobny smak „gramy razem dla Polski”.', group: 'coop', groupLabel: 'Co-op', defaultOn: true, modes: ['local', 'online'] },
    { id: 'coop_season_ladder', label: 'Tabela punktów pokoju', blurb: 'Ranking punktów kariery w sesji (PKT w tabeli u góry). Przykład: po sezonie widać, kto zebrał więcej punktów legendy — bez mieszania z tabelą ligową klubu.', group: 'coop', groupLabel: 'Co-op', defaultOn: true, modes: ['local', 'online'] },
    { id: 'coop_gazette_badges_epilogue', label: 'Gazzetta, odznaki, epilog', blurb: 'Narracja końca sezonu / kariery w co-opie: gazzetta, odznaki, epilog. Przykład: po emeryturze dostajecie wspólne podsumowanie sesji, nie tylko samotny ekran emerytury.', group: 'coop', groupLabel: 'Co-op', defaultOn: true, modes: ['local', 'online'] },
    { id: 'top10_session_history', label: 'TOP 10 historii sesji', blurb: 'Sesja trzyma listę najbardziej pamiętnych momentów. Przykład: hat-trick w derbach albo awans ląduje w TOP 10 historii pokoju do przejrzenia później.', group: 'coop', groupLabel: 'Co-op', defaultOn: true, modes: ['local', 'online'] },
    { id: 'online_lobby_random_clubs', label: 'Losowanie klubów w lobby', blurb: 'Gospodarz może wylosować kluby z wybranej ligi zamiast ręcznego wyboru. Przykład: „losuj z Ekstraklasy” — każdy dostaje inny klub z puli, bez grzebania w liście.', group: 'coop', groupLabel: 'Co-op', defaultOn: true, modes: ['online'], dependsOn: ['online_coop'] },

    // Sync meczów
    { id: 'shared_matches', label: 'Wspólne mecze klubowe', blurb: 'Gdy spotykacie się klubami, możecie zagrać mecz razem (lockstep) zamiast samej symulacji. Przykład: derby sesji — obaj wchodzicie w ten sam mecz z tym samym ziarnem.', group: 'sync', groupLabel: 'Wspólne mecze', defaultOn: true, modes: ['local', 'online'], requiresModule: 'PPS_COOP_MATCH' },
    { id: 'shared_national_matches', label: 'Wspólne mecze / turnieje kadry', blurb: 'To samo dla reprezentacji i turniejów kadry. Przykład: obaj w kadrze na Euro — wspólny mecz turniejowy zamiast dwóch osobnych symulacji.', group: 'sync', groupLabel: 'Wspólne mecze', defaultOn: true, modes: ['local', 'online'], dependsOn: ['shared_matches'] },
    { id: 'partner_handoff', label: 'Oddaj akcję partnerowi', blurb: 'W wspólnym meczu możesz oddać decyzję partnerowi. Przykład: stoisz przed karnych — przekazujesz strzał koledze, jeśli u Ciebie gorzej idzie minigra.', group: 'sync', groupLabel: 'Wspólne mecze', defaultOn: true, modes: ['local', 'online'], dependsOn: ['shared_matches'] },
    { id: 'coop_sync_freeze', label: 'Zamrożona wizytówka sezonu', blurb: 'Po wysłaniu tury Twoje OVR/PKT w tabeli sesji nie skaczą od razu od cudzego rozliczenia. Przykład: partner skończył sezon wcześniej — Ty nie widzisz jego nowych liczb, dopóki sam nie klikniesz dalej.', group: 'sync', groupLabel: 'Wspólne mecze', defaultOn: true, modes: ['online'], dependsOn: ['online_coop'] },

    // Silnik / UI
    { id: 'match_drama', label: 'Dramaturgia meczu', blurb: 'Pełniejszy przebieg meczu: sytuacje, napięcie, decyzje w trakcie. Wyłączenie upraszcza mecz do lżejszej / krótszej wersji bez tej warstwy narracji.', group: 'match', groupLabel: 'Mecz i UI', defaultOn: true, modes: ['solo', 'local', 'online'] },
    { id: 'penalty_minigame', label: 'Minigra karnych', blurb: 'Rzuty karne i podobne stałe fragmenty jako minigra zamiast czystego losu. Przykład: jedenastka w finale — celujesz / bronisz ręcznie.', group: 'match', groupLabel: 'Mecz i UI', defaultOn: true, modes: ['solo', 'local', 'online'], dependsOn: ['match_drama'] },
    { id: 'match_audio_haptics', label: 'Dźwięk i haptyka meczu', blurb: 'Dźwięki i wibracje przy akcjach meczu. Przykład: gol albo obrona karnego dostaje feedback audio/haptyczny — wyłączenie zostawia suchy UI.', group: 'match', groupLabel: 'Mecz i UI', defaultOn: true, modes: ['solo', 'local', 'online'], dependsOn: ['match_drama'] },
    { id: 'minigame_practice', label: 'Trening minigier', blurb: 'Na ekranie startu: poligon karnych / parad bez wpływu na karierę. Przykład: ćwiczysz strzały przed ważnym meczem, zero zmian OVR i zapisu.', group: 'match', groupLabel: 'Mecz i UI', defaultOn: true, modes: ['solo', 'local', 'online'] },
    { id: 'ui_attribute_meters', label: 'Poziomy atrybutów', blurb: 'Paski / poziomy atrybutów w UI postaci. Wyłączenie chowa tę warstwę wizualną — same liczby / uproszczony profil zostają czytelniejsze dla minimalistów.', group: 'match', groupLabel: 'Mecz i UI', defaultOn: true, modes: ['solo', 'local', 'online'] },
    { id: 'ui_decision_tokens', label: 'Żetony stawek decyzji', blurb: 'Przy decyzjach widać żetony / stawki ryzyka. Przykład: agresywny wybór pokazuje wyższy koszt lub stawkę zanim klikniesz — łatwiej ocenić trade-off.', group: 'match', groupLabel: 'Mecz i UI', defaultOn: true, modes: ['solo', 'local', 'online'] },
    { id: 'ui_coop_season_summary', label: 'Grupowane podsumowanie sezonu co-op', blurb: 'Podsumowanie sezonu w co-opie grupuje wyniki wszystkich graczy. Przykład: po turze widzicie zestawienie obok siebie, nie tylko własny ekran sezonu.', group: 'match', groupLabel: 'Mecz i UI', defaultOn: true, modes: ['local', 'online'] },
  ];

  const byId = Object.create(null);
  for (const f of CATALOG) byId[f.id] = f;

  /** @type {Record<string, boolean>} */
  let prefs = loadPrefs();
  /** @type {Record<string, boolean>|null} */
  let sessionFlags = null;
  /** @type {Map<string, Function[]>} */
  const hookMap = new Map();
  /** @type {Map<string, { id: string, requires?: string[], init?: Function, inited?: boolean }>} */
  const packs = new Map();

  function defaultMap() {
    const out = Object.create(null);
    for (const f of CATALOG) out[f.id] = !!f.defaultOn;
    return out;
  }

  function loadPrefs() {
    const base = defaultMap();
    try {
      const raw = global.localStorage?.getItem(PREFS_KEY);
      if (!raw) return base;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return base;
      for (const id of Object.keys(base)) {
        if (typeof parsed[id] === 'boolean') base[id] = parsed[id];
      }
      return enforceDeps(base);
    } catch (_) {
      return base;
    }
  }

  function savePrefs(map) {
    prefs = enforceDeps({ ...defaultMap(), ...map });
    try {
      global.localStorage?.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch (_) { /* ignore quota */ }
    return prefs;
  }

  function enforceDeps(map) {
    const out = { ...map };
    let changed = true;
    let guard = 0;
    while (changed && guard++ < 20) {
      changed = false;
      for (const f of CATALOG) {
        if (!out[f.id]) continue;
        for (const dep of f.dependsOn || []) {
          if (!out[dep]) {
            out[f.id] = false;
            changed = true;
          }
        }
      }
    }
    return out;
  }

  function activeMap() {
    return sessionFlags ? { ...sessionFlags } : { ...prefs };
  }

  function modulePresent(name) {
    if (!name) return true;
    try {
      return !!global[name];
    } catch (_) {
      return false;
    }
  }

  function isEnabled(id, seen) {
    const def = byId[id];
    if (!def) return false;
    const map = activeMap();
    if (!map[id]) return false;
    if (def.requiresModule && !modulePresent(def.requiresModule)) {
      if (global.console?.debug) {
        global.console.debug(`[PPS] feature "${id}" on, but module ${def.requiresModule} missing — soft off`);
      }
      return false;
    }
    const visiting = seen || new Set();
    if (visiting.has(id)) return true;
    visiting.add(id);
    for (const dep of def.dependsOn || []) {
      if (!isEnabled(dep, visiting)) return false;
    }
    return true;
  }

  function get(id) {
    return !!activeMap()[id];
  }

  function set(id, on) {
    if (!byId[id]) return activeMap();
    if (sessionFlags) {
      sessionFlags = enforceDeps({ ...sessionFlags, [id]: !!on });
      return { ...sessionFlags };
    }
    return savePrefs({ ...prefs, [id]: !!on });
  }

  function setMany(partial) {
    const next = { ...activeMap(), ...partial };
    if (sessionFlags) {
      sessionFlags = enforceDeps(next);
      return { ...sessionFlags };
    }
    return savePrefs(next);
  }

  function applySession(flags) {
    if (!flags || typeof flags !== 'object') {
      sessionFlags = null;
      return activeMap();
    }
    const base = defaultMap();
    for (const id of Object.keys(base)) {
      if (typeof flags[id] === 'boolean') base[id] = flags[id];
    }
    sessionFlags = enforceDeps(base);
    return { ...sessionFlags };
  }

  function clearSession() {
    sessionFlags = null;
    return { ...prefs };
  }

  function snapshot() {
    return activeMap();
  }

  function presetVanilla() {
    const all = defaultMap();
    for (const id of Object.keys(all)) all[id] = false;
    return all;
  }

  function presetFull() {
    return defaultMap();
  }

  function presetCoopLight() {
    const all = presetVanilla();
    const on = [
      'online_coop', 'save_codec_v2',
      'shared_matches', 'shared_national_matches', 'partner_handoff', 'coop_sync_freeze',
      'coop_season_challenge', 'coop_room_derbies', 'coop_club_duets', 'coop_national_duets',
      'coop_season_ladder', 'coop_gazette_badges_epilogue', 'top10_session_history',
      'online_lobby_random_clubs', 'ui_coop_season_summary',
      'match_drama', 'penalty_minigame', 'match_audio_haptics',
      'ui_attribute_meters', 'ui_decision_tokens',
    ];
    for (const id of on) if (id in all) all[id] = true;
    return enforceDeps(all);
  }

  const PRESETS = {
    vanilla: { id: 'vanilla', label: 'Jak OG', build: presetVanilla },
    full: { id: 'full', label: 'Pełny mod', build: presetFull },
    coop_light: { id: 'coop_light', label: 'Co-op light', build: presetCoopLight },
  };

  function applyPreset(presetId, { persist = true } = {}) {
    const p = PRESETS[presetId];
    if (!p) return activeMap();
    const built = p.build();
    if (sessionFlags || !persist) {
      sessionFlags = enforceDeps(built);
      return { ...sessionFlags };
    }
    return savePrefs(built);
  }

  function on(name, fn) {
    if (typeof fn !== 'function') return () => {};
    if (!hookMap.has(name)) hookMap.set(name, []);
    hookMap.get(name).push(fn);
    return () => off(name, fn);
  }

  function off(name, fn) {
    const list = hookMap.get(name);
    if (!list) return;
    const i = list.indexOf(fn);
    if (i >= 0) list.splice(i, 1);
  }

  function emit(name, ctx) {
    const list = hookMap.get(name);
    if (!list || !list.length) return ctx;
    let acc = ctx;
    for (const fn of list.slice()) {
      try {
        const next = fn(acc);
        if (next !== undefined) acc = next;
      } catch (err) {
        global.console?.warn?.(`[PPS] hook "${name}" failed`, err);
      }
    }
    return acc;
  }

  function registerPack(pack) {
    if (!pack || !pack.id) return;
    packs.set(pack.id, { ...pack, inited: false });
  }

  function initPacks(api) {
    for (const pack of packs.values()) {
      if (pack.inited || typeof pack.init !== 'function') continue;
      const req = pack.requires || [];
      if (req.some((id) => !isEnabled(id))) continue;
      try {
        pack.init(api || { PPS: global.PPS, features: featuresApi, hooks: hooksApi });
        pack.inited = true;
      } catch (err) {
        global.console?.warn?.(`[PPS] pack "${pack.id}" init failed`, err);
      }
    }
  }

  /**
   * Flagi „kręgosłupa” sesji online — zawsze ON po create i niewyłączalne
   * w lobby. Kariera / mecz zostają do wyboru gospodarza do startu.
   */
  function isSessionLockedFeature(f) {
    if (!f) return false;
    if (f.id === 'online_coop' || f.id === 'save_codec_v2') return true;
    if (f.id === 'ui_coop_season_summary') return true;
    return f.group === 'coop' || f.group === 'sync';
  }

  function catalogForMode(mode) {
    return CATALOG.filter((f) => {
      if (!f.modes || !f.modes.length) return true;
      return f.modes.includes(mode);
    });
  }

  function catalogForOnlineLobby() {
    return CATALOG.filter((f) => !f.hideInOnlineLobby && (f.modes || []).includes('online'));
  }

  /**
   * Presety wg ekranu: Co-op light dopiero w lobby online, nie przy starcie solo/local.
   */
  function presetsForMode(mode) {
    if (mode === 'online-lobby' || mode === 'online') return Object.values(PRESETS);
    return [PRESETS.vanilla, PRESETS.full];
  }

  /** Wszystkie zależności `id` w głąb — do auto-włączania z panelu. */
  function depChain(id, acc) {
    const out = acc || new Set();
    for (const dep of byId[id]?.dependsOn || []) {
      if (!byId[dep] || out.has(dep)) continue;
      out.add(dep);
      depChain(dep, out);
    }
    return out;
  }

  /**
   * Który preset odpowiada danemu zestawowi flag (albo `null`).
   *
   * Porównujemy tylko po widocznej liście, bo panel lobby pokazuje podzbiór
   * katalogu — inaczej „Pełny mod" nie podświetliłby się tam nigdy.
   * `presetPool` zawęża do przycisków widocznych na danym ekranie.
   */
  function activePresetId(map, list, presetPool) {
    const items = list && list.length ? list : CATALOG;
    const pool = presetPool && presetPool.length ? presetPool : Object.values(PRESETS);
    for (const p of pool) {
      const built = enforceDeps(p.build());
      if (items.every((f) => !!built[f.id] === !!map[f.id])) return p.id;
    }
    return null;
  }

  function renderPanelHtml({ mode = 'solo', editable = true, namePrefix = 'ppsFeat', flags = null } = {}) {
    const map = enforceDeps({ ...defaultMap(), ...(flags || activeMap()) });
    const list = mode === 'online-lobby' ? catalogForOnlineLobby() : catalogForMode(mode === 'online-lobby' ? 'online' : mode);
    const lobbyLock = mode === 'online-lobby';
    const groups = [];
    const seen = Object.create(null);
    for (const f of list) {
      if (!seen[f.group]) {
        seen[f.group] = true;
        groups.push({ id: f.group, label: f.groupLabel || f.group, items: [] });
      }
      groups.find((g) => g.id === f.group).items.push(f);
    }
    const presetBtns = editable
      ? `<div class="pps-feat-presets">${presetsForMode(mode).map((p) =>
          `<button type="button" class="ghost pps-feat-preset-btn" data-pps-preset="${p.id}">${escapeHtml(p.label)}</button>`
        ).join('')}</div>`
      : '';
    const body = groups.map((g) => {
      const items = g.items.map((f) => {
        // Brak modułu nie kasuje preferencji — zostawiamy ją zaznaczoną, tylko
        // mówimy wprost, że w tej sesji i tak nie zadziała (`isEnabled` = false).
        const missing = !!f.requiresModule && !modulePresent(f.requiresModule);
        const deps = (f.dependsOn || []).filter((d) => byId[d]);
        const sessionLocked = lobbyLock && isSessionLockedFeature(f);
        const forcedOn = sessionLocked || !!map[f.id];
        const checked = forcedOn ? ' checked' : '';
        const disabled = !editable || missing || sessionLocked ? ' disabled' : '';
        const blocked = !sessionLocked && deps.some((d) => !map[d]);
        const cls = `pps-feat-item${missing ? ' is-unavailable' : ''}${blocked && !missing ? ' is-blocked' : ''}${sessionLocked ? ' is-session-locked' : ''}`;
        const note = missing
          ? '<span class="pps-feat-note">moduł niewczytany — nieaktywne</span>'
          : sessionLocked
            ? '<span class="pps-feat-note">wymagane w sesji online</span>'
            : deps.length
              ? `<span class="pps-feat-note">wymaga: ${escapeHtml(deps.map((d) => byId[d].label).join(', '))}</span>`
              : '';
        const hasBlurb = typeof f.blurb === 'string' && !!f.blurb.trim();
        const blurbId = hasBlurb ? `pps-feat-tip-${escapeHtml(f.id)}` : '';
        const blurb = hasBlurb
          ? `<span class="pps-feat-blurb" id="${blurbId}" role="tooltip">${escapeHtml(f.blurb.trim())}</span>`
          : '';
        const tipCls = hasBlurb ? ' has-blurb' : '';
        const tipAria = hasBlurb ? ` aria-describedby="${blurbId}"` : '';
        const tipMark = hasBlurb
          ? '<span class="pps-feat-tipmark" aria-hidden="true">?</span>'
          : '';
        return `<label class="${cls}${tipCls}"${tipAria}><input type="checkbox" name="${namePrefix}" value="${escapeHtml(f.id)}"${checked}${disabled} /><span class="pps-feat-text"><span class="pps-feat-name-row"><span class="pps-feat-name">${escapeHtml(f.label)}</span>${tipMark}</span>${note}</span>${blurb}</label>`;
      }).join('');
      return `<fieldset class="pps-feat-group"><legend>${escapeHtml(g.label)}</legend><div class="pps-feat-items">${items}</div></fieldset>`;
    }).join('');
    return `<div class="pps-feat-panel" data-pps-feat-mode="${escapeHtml(mode)}" data-pps-feat-editable="${editable ? '1' : '0'}">
      <div class="section-head compact"><div><div class="eyebrow">MOD</div><h3>Rozszerzenia</h3><p>${editable ? 'Włącz lub wyłącz przed startem. Najedź na opcję, żeby zobaczyć opis.' : 'Zestaw ustalony przez gospodarza.'}</p></div></div>
      ${presetBtns}
      <div class="pps-feat-groups">${body}</div>
    </div>`;
  }

  /**
   * Ustawienia pokoju online: zawsze online_coop + kodek + cała sekcja Co-op /
   * wspólnych meczów. Wywoływać PO odczycie panelu solo/lobby — sam
   * `online_coop=true` bez tego omijał `enforceDeps` i puszczał sesję bez kodeka,
   * a ukryte w solo flagi co-op zostawały off po kliknięciu presetu.
   */
  function lockOnlineFeatures(partial) {
    const map = { ...defaultMap(), ...(partial && typeof partial === 'object' ? partial : {}) };
    for (const f of CATALOG) {
      if (isSessionLockedFeature(f)) map[f.id] = true;
    }
    for (const dep of depChain('online_coop')) map[dep] = true;
    return enforceDeps(map);
  }

  function readPanelFlags(root) {
    if (!root) return activeMap();
    /*
     * Nakładka na bieżący stan (prefs/sesja), nie vanilla od zera.
     * Panel solo nie pokazuje featurów tylko-co-op (shared_matches itd.) —
     * start od vanilla zerowałby je przy każdym odczycie / wejściu w online.
     * Lobby nadal dociąga kręgosłup co-op przez lockOnlineFeatures.
     */
    const map = { ...activeMap() };
    root.querySelectorAll('input[type="checkbox"][name]').forEach((el) => {
      const id = el.value;
      if (id in map) map[id] = !!el.checked;
    });
    if (root.getAttribute('data-pps-feat-mode') === 'online-lobby') {
      return lockOnlineFeatures(map);
    }
    return enforceDeps(map);
  }

  function bindPanel(root, { onChange } = {}) {
    if (!root) return () => {};
    const editable = root.getAttribute('data-pps-feat-editable') === '1';
    const mode = root.getAttribute('data-pps-feat-mode') || 'solo';
    const visible = mode === 'online-lobby' ? catalogForOnlineLobby() : catalogForMode(mode);
    const presetPool = presetsForMode(mode);
    const boxes = () => Array.from(root.querySelectorAll('input[type="checkbox"][name]'));

    /**
     * Przepisuje rozstrzygnięty stan z powrotem do DOM. Bez tego pole mogło
     * zostać zaznaczone, choć `enforceDeps` je wyłączyło — panel pokazywał co
     * innego niż zapisywał.
     */
    const syncDom = (flags) => {
      boxes().forEach((el) => {
        if (el.value in flags) el.checked = !!flags[el.value];
        const item = el.closest?.('.pps-feat-item');
        if (!item || item.classList.contains('is-unavailable')) return;
        const deps = byId[el.value]?.dependsOn || [];
        item.classList.toggle('is-blocked', deps.some((d) => d in flags && !flags[d]));
      });
      const active = activePresetId(flags, visible, presetPool);
      root.querySelectorAll('[data-pps-preset]').forEach((btn) => {
        const on = btn.getAttribute('data-pps-preset') === active;
        btn.classList.toggle('is-active', on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    };

    const emitFlags = (flags) => {
      syncDom(flags);
      if (typeof onChange === 'function') onChange(flags);
    };

    const handler = (ev) => {
      const box = ev?.target;
      /*
       * Zaznaczenie zależnego dociąga jego zależności.
       * `enforceDeps` kaskaduje wyłącznie w dół, więc klik na „Minigrze
       * karnych" przy wyłączonej „Dramaturgii meczu" po prostu odznaczał się
       * sam — pole wracało do zera bez słowa wyjaśnienia. Wyłączanie zostaje
       * po staremu: `enforceDeps` gasi zależnych, a `syncDom` pokazuje to
       * w polach.
       */
      if (box && box.type === 'checkbox' && box.checked) {
        depChain(box.value).forEach((dep) => {
          const el = root.querySelector(`input[type="checkbox"][value="${dep}"]`);
          if (el && !el.disabled) el.checked = true;
        });
      }
      emitFlags(readPanelFlags(root));
    };

    const presetHandler = (ev) => {
      const btn = ev.target.closest?.('[data-pps-preset]');
      if (!btn || !editable) return;
      const built = PRESETS[btn.getAttribute('data-pps-preset')]?.build?.();
      if (!built) return;
      /*
       * Pełna mapa presetu — nie tylko widoczne checkboxy. Panel solo chowa
       * sekcję Co-op/sync; samo odhaczanie DOM zostawiało je na starym stanie
       * (często vanilla=off) mimo podświetlonego „Co-op light" / „Pełny mod".
       */
      let flags = enforceDeps({ ...built });
      if (mode === 'online-lobby') flags = lockOnlineFeatures(flags);
      boxes().forEach((el) => {
        if (el.value in flags) el.checked = !!flags[el.value];
      });
      emitFlags(flags);
    };

    root.addEventListener('change', handler);
    root.addEventListener('click', presetHandler);
    // Pierwsze podświetlenie presetu i podpowiedzi bez czekania na klik.
    syncDom(readPanelFlags(root));
    return () => {
      root.removeEventListener('change', handler);
      root.removeEventListener('click', presetHandler);
    };
  }

  function escapeHtml(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  const featuresApi = {
    catalog: CATALOG,
    PRESETS,
    prefsKey: PREFS_KEY,
    get,
    set,
    setMany,
    isEnabled,
    applySession,
    clearSession,
    snapshot,
    applyPreset,
    savePrefs: () => savePrefs(prefs),
    loadPrefs: () => { prefs = loadPrefs(); return { ...prefs }; },
    enforceDeps,
    defaultMap,
    catalogForMode,
    catalogForOnlineLobby,
    presetsForMode,
    depChain: (id) => Array.from(depChain(id)),
    activePresetId,
    renderPanelHtml,
    readPanelFlags,
    lockOnlineFeatures,
    isSessionLockedFeature,
    bindPanel,
    hasSession: () => sessionFlags != null,
  };

  const hooksApi = { on, off, emit };

  const modApi = {
    CONTENT_VERSION,
    registerPack,
    initPacks,
    packs,
  };

  const PPS = global.PPS || {};
  PPS.features = featuresApi;
  PPS.hooks = hooksApi;
  PPS.mod = modApi;
  global.PPS = PPS;

  // Convenience for older call sites
  global.PPS_FEATURES = featuresApi;
})(typeof window !== 'undefined' ? window : globalThis);
