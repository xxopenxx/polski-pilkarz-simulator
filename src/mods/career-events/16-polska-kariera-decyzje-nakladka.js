/**
 * Nakładka moda na bazę decyzji sezonowych.
 *
 * `src/core/09-polska-kariera-decyzje.js` jest bajtowo identyczny z OG —
 * przy nowym wydaniu bazy kopiuje się go w całości. Cała delta moda siedzi
 * tutaj i dzieli się na trzy rozdzielne części:
 *
 *   1. HONORYFIKATYW — mod pisze do gracza „Cię / Tobie / Twój" wielką literą.
 *      To reguła, nie lista: nowe zdarzenia z kolejnego OG dostaną ją same.
 *   2. OVERRIDES — pięć zdarzeń, w których mod realnie zmienia treść
 *      (dokłada `preview`, dopisuje log, poprawia interpunkcję). Klucz to id
 *      zdarzenia + etykieta wyboru, więc gdy OG przepisze zdarzenie, wpis
 *      przestanie się dopasowywać i `auditOverrides()` to zgłosi.
 *   3. EXTRA_EVENTS — sześć zdarzeń, których w OG nie ma. Wszystkie wiszą na
 *      stanie `s.expansions` z packa `11`, więc bez niego i tak by nie ruszyły.
 *
 * Wchodzi przed `10`, bo ono czyta `CAREER_EVENT_DEFS` dopiero przy budowaniu
 * kandydatów na zdarzenie — kolejność wystarcza, nie trzeba hooka.
 */
(function (global) {
  'use strict';

  // Soft-gate względem kernela — bez PPS.features zachowanie jak pełny mod.
  const featOn = (id) => {
    const F = global.PPS?.features;
    if (!F?.isEnabled) return true;
    return !!F.isEnabled(id);
  };

  /* ------------------------------------------------------------------ *
   * 1. Honoryfikatyw
   * ------------------------------------------------------------------ */

  /*
   * Granica słowa musi znać polskie znaki. JS `\b` jest ASCII-owe, więc `ś`
   * w „odpowiedzialności" udaje granicę i `\bci\b` trafia w środek wyrazu —
   * wychodziło „odpowiedzialnośCi". Stąd lookaround na \p{L}\p{N}.
   *
   * Reguła łapie wyłącznie samodzielne formy zaimka 2. os. Wartości wstawiane
   * do szablonów (nazwa klubu, region, imię) przechodzą przez nią też; dla
   * nazwy własnej równej „Ci"/„Twoja" wielka litera i tak jest poprawna.
   */
  const WORD = '[\\p{L}\\p{N}]';
  const HONORIFIC = [
    'cię', 'ciebie', 'tobie', 'tobą', 'ci',
    'twój', 'twoja', 'twoje', 'twoją', 'twojego', 'twojej',
    'twoim', 'twoich', 'twoimi', 'twojemu', 'twoi', 'twą', 'twej',
  ].map((form) => [
    new RegExp(`(?<!${WORD})${form}(?!${WORD})`, 'gu'),
    form.charAt(0).toUpperCase() + form.slice(1),
  ]);

  function honorific(text) {
    if (typeof text !== 'string' || !text) return text;
    let out = text;
    for (const [re, to] of HONORIFIC) out = out.replace(re, to);
    return out;
  }

  /* ------------------------------------------------------------------ *
   * 2. Podmianki treści w zdarzeniach OG
   * ------------------------------------------------------------------ */

  /**
   * `text` / `title` — podmiana całego pola.
   * `choices` — klucz to etykieta wyboru PO honoryfikatywie; wartość to
   *   pola do nadpisania (`preview`, `ovrProfile`) plus opcjonalny `afterAct`,
   *   który dokłada efekt po oryginalnym `act`.
   * `logs` — mapa tekst→tekst dla wywołań `h.log` z domknięć `act`.
   */
  const OVERRIDES = {
    young_minutes: {
      choices: {
        'Zostaję i walczę': {
          ovrProfile: null,
          preview: 'Rzut hierarchii (ryzyko) • bez osobnego OVR z tej opcji',
        },
        'Buntuję drużynę przeciwko trenerowi': {
          preview: '50% → szansa na grę +50 p.p. • 50% → 0 meczów w następnym sezonie i brak nowej umowy',
        },
      },
      logs: { 'Zostajesz walczyć o skład.': 'Zostajesz, by walczyć o skład.' },
    },

    social_media: {
      text: 'Klip z Twoim zagraniem krąży po sieci. Nie wiesz jednak, który, a „Goal.pl” pyta o opinię.',
    },

    puchar_fatigue: {
      choices: {
        'Gram i trenuję normalnie': {
          ovrProfile: null,
          preview: 'Rzut OVR (ryzyko) — to jedyny efekt tej opcji',
        },
        'Regeneracja przede wszystkim': {
          ovrProfile: null,
          preview: 'Rzut zdrowia (ostrożnie) — to jedyny efekt tej opcji',
        },
      },
    },

    bad_pitch_winter: {
      choices: {
        'Trenuję normalnie': {
          preview: 'Szansa na grę +3 p.p. • ryzyko urazu +3 p.p. • rzut OVR (agresywnie)',
          // OG nie logowało tego wyboru — bez wpisu ekran wyniku był pusty.
          afterAct: (h) => h.log(
            'Trenujesz na kartoflisku.',
            'Szansa na grę +3 p.p. • ryzyko urazu +3 p.p.',
          ),
        },
      },
    },

    foreign_trials: {
      choices: {
        'Jadę na testy': {
          preview: 'Dwie gwarantowane oferty zagraniczne w najbliższym oknie (także przy długim kontrakcie)',
        },
      },
    },
  };

  /* ------------------------------------------------------------------ *
   * 3. Zdarzenia dodane przez mod
   * ------------------------------------------------------------------ */

  const event = (id, weight, cooldown, maxUses, when, make) =>
    ({ id, weight, cooldown, maxUses, when, make });

  const EXTRA_EVENTS = [
    event('dressing_room_chemistry', 10, 2, 8,
      h => featOn('chemistry') && h.s.age >= 17 && h.s.expansions?.chemistry,
      h => {
        const chem=h.s.expansions.chemistry;
        return {
          title:'Napięcie w szatni.',
          text:`Relacje: trener ${Math.round(chem.coach)}, kapitan ${Math.round(chem.captain)}, rywal o miejsce ${Math.round(chem.rival)}. Co robisz?`,
          choices:[
            {label:'Szukam rozmowy z kapitanem',ovrProfile:null,preview:'Chemia kapitana +10 • lojalność +1',act:()=>{chem.captain=h.clamp(chem.captain+10,0,100);h.s.loyalty=h.clamp((h.s.loyalty||0)+1,0,15);h.log('Rozmawiasz z kapitanem.','Chemia w szatni rośnie.');}},
            {label:'Idę na konfrontację z rywalem',ovrProfile:null,preview:'50% → szansa na grę +6 p.p. • 50% → chemia rywala -15',act:()=>{const r=h.rand(1,100);if(r<=50){h.s.boost=(h.s.boost||0)+6;h.log('Wygrywasz pojedynek o status.',`Rzut ${r}/100`);}else{chem.rival=h.clamp(chem.rival-15,0,100);h.log('Konfrontacja psuje atmosferę.',`Rzut ${r}/100`);}}},
            {label:'Trzymam się sztabu',ovrProfile:null,preview:'Chemia z trenerem +8 • profesjonalizm +2',act:()=>{chem.coach=h.clamp(chem.coach+8,0,100);h.s.professionalism=h.clamp(h.s.professionalism+2,0,100);h.log('Budujesz relację ze sztabem.','Trener widzi Twoje zaangażowanie.');}}
          ]
        };
      }),

    event('agent_loyalty_talk', 8, 3, 6,
      h => featOn('agent_market') && h.s.age >= 18 && h.s.expansions?.agent,
      h => {
        const ag=h.s.expansions.agent;
        return {
          title:`Spotkanie z agentem — ${ag.name}.`,
          text:`Zaufanie agenta: ${Math.round(ag.loyalty)}/100. Prowizja: ${ag.cutPct}%. Zasięg rynku: ${Number(ag.marketBias)||0} (−2…3; od 2 dodatkowa oferta). Proponuje zmiany w reprezentacji.`,
          choices:[
            {label:'Przedłużam współpracę',ovrProfile:null,preview:'Zaufanie agenta +8 • zasięg rynku +1 • prowizja +1 p.p.',act:()=>{ag.loyalty=h.clamp(ag.loyalty+8,0,100);ag.marketBias=h.clamp((ag.marketBias||0)+1,-2,3);ag.cutPct=h.clamp((ag.cutPct||8)+1,3,15);h.log(`Przedłużasz z ${ag.name}.`,`Agent mocniej pcha rynek • prowizja ${ag.cutPct}%.`);}},
            {label:'Negocjuję niższą prowizję',ovrProfile:null,preview:'Prowizja -3 p.p. • zaufanie agenta -8',act:()=>{ag.cutPct=h.clamp(ag.cutPct-3,3,15);ag.loyalty=h.clamp(ag.loyalty-8,0,100);h.log('Ścinasz prowizję agenta.',`Nowa stawka: ${ag.cutPct}%`);}},
            {label:'Zmieniam agenta',ovrProfile:null,preview:'Nowy agent • zaufanie 55 • zasięg rynku losowy',act:()=>{const names=['Marek Wiśniewski','Piotr Kamiński','Anna Zielińska','Tomasz Lewandowski','Katarzyna Wójcik'];ag.name=h.pick(names.filter(n=>n!==ag.name).concat(['Nowy Agent Sportowy']));ag.loyalty=55;ag.cutPct=h.rand(6,11);ag.marketBias=h.rand(-1,2);h.s.marketBonus=h.clamp((h.s.marketBonus||0)+15,0,60);h.log(`Nowy agent: ${ag.name}.`,`Świeży start • zasięg rynku ${ag.marketBias}`);}}
          ]
        };
      }),

    event('media_press_day', 7, 2, 8,
      h => featOn('media_legend_panels') && h.s.age >= 19 && h.performance > 30,
      h => ({
        title:'Dzień mediów w klubie.',
        text:'Kamerzy i mikrofonista czekają po treningu. Możesz zagrać pod publiczkę albo zejść z radarów.',
        choices:[
          {label:'Daję mocny cytat',ovrProfile:null,preview:'Medialność +3 • nagłówek w mediach',act:()=>{h.s.recognition=h.clamp((h.s.recognition||0)+3,0,100);if(global.PPS_EXPANSIONS)global.PPS_EXPANSIONS.pushMedia(h.s,`${h.s.name} rozpala media po treningu`,h.s.seasonYear);h.log('Dajesz mocny cytat.','Medialność rośnie.');}},
          {label:'Krótko i profesjonalnie',rollSpec:{stat:'professionalism',name:'Spokojny przekaz',outcomes:[[100,3]]}},
          {label:'Unikam kamer',ovrProfile:null,preview:'Medialność -2',act:()=>{h.s.recognition=h.clamp((h.s.recognition||0)-2,0,100);h.log('Omijasz kamery.','Schodzisz z radarów.');}}
        ]
      })),

    event('tactical_role_shift', 6, 4, 4,
      h => featOn('tactical_roles') && h.s.age >= 18 && h.s.expansions && h.performance > 28,
      h => {
        const roles=(global.PPS_EXPANSIONS?.rolesForPosition(h.s.position)||[]).filter(r=>r.id!==h.s.expansions.tacticalRole);
        const next=roles.length?h.pick(roles):null;
        return {
          title:'Trener chce zmienić Twoją rolę.',
          text: next
            ?`Sztab widzi Cię jako: ${next.label}. Możesz się dostosować albo bronić dotychczasowego zadania.`
            :'Sztab dyskutuje o Twojej roli, ale nie ma jasnej alternatywy.',
          choices: next ? [
            {label:`Przechodzę na: ${next.label}`,ovrProfile:null,preview:'Nowa rola taktyczna • chemia trenera +6 • szansa na grę +3 p.p.',act:()=>{h.s.expansions.tacticalRole=next.id;if(featOn('chemistry')&&h.s.expansions.chemistry)h.s.expansions.chemistry.coach=h.clamp(h.s.expansions.chemistry.coach+6,0,100);h.s.boost=(h.s.boost||0)+3;h.log(`Nowa rola: ${next.label}.`,'Dostosowujesz się do pomysłu trenera.');}},
            {label:'Zostaję przy swojej roli',ovrProfile:null,preview:'Lojalność do stylu • chemia trenera -4 • profesjonalizm +1',act:()=>{if(featOn('chemistry')&&h.s.expansions.chemistry)h.s.expansions.chemistry.coach=h.clamp(h.s.expansions.chemistry.coach-4,0,100);h.s.professionalism=h.clamp(h.s.professionalism+1,0,100);h.log('Bronisz swojej roli.','Trener nie jest zachwycony, ale szanuje charakter.');}}
          ] : [{label:'DALEJ',ovrProfile:null,preview:'Bez efektu',act:()=>{}}]
        };
      }),

    event('academy_breakthrough_day', 12, 99, 1,
      h => featOn('academy') && h.s.expansions?.academy?.active && h.s.age <= 19,
      h => ({
        title:'Dzień debiutu z akademii.',
        text:'Trener pierwszej drużyny bierze Cię na mecz o punkty. To może być Twój oficjalny krok do seniorów.',
        choices:[
          {label:'Wykorzystuję szansę',ovrProfile:null,preview:'Koniec akademii • OVR +1 • status Rezerwowy • wpis w mediach',act:()=>{const a=h.s.expansions.academy;a.active=false;a.graduated=true;a.seasonsLeft=0;h.s.overall+=1;h.s.status='Rezerwowy';h.s.boost=(h.s.boost||0)+4;if(featOn('media_legend_panels')&&global.PPS_EXPANSIONS)global.PPS_EXPANSIONS.pushMedia(h.s,`Debiut: ${h.s.name} wychodzi z akademii`,h.s.seasonYear);h.log('Debiutujesz z akademii.','OVR +1 • koniec etapu juniora.');}},
          {label:'Proszę o jeszcze jeden rok w juniorach',ovrProfile:null,preview:'Akademia +1 sezon • profesjonalizm +2 • mniej presji',act:()=>{h.s.expansions.academy.seasonsLeft=Math.max(1,(h.s.expansions.academy.seasonsLeft||0)+1);h.s.professionalism=h.clamp(h.s.professionalism+2,0,100);h.log('Zostajesz dłużej w akademii.','Budujesz spokojniej.');}}
        ]
      })),

    event('lifestyle_asset_offer', 5, 4, 4,
      h => featOn('lifestyle') && h.s.age >= 22 && (h.s.careerEarningsPln||0) > 200000 && h.s.expansions?.lifestyle,
      h => ({
        title:'Okazja inwestycyjna poza boiskiem.',
        text:'Znajomy z branży proponuje udział w lokalu albo spokojne trzymanie gotówki.',
        choices:[
          {label:'Wchodzę w lokal',ovrProfile:null,preview:'60% → inwestycje + • 40% → strata gotówki',act:()=>{const L=h.s.expansions.lifestyle;const r=h.rand(1,100);if(r<=60){L.assets=(L.assets||0)+h.rand(120000,280000);L.lastInvestment='lokal';h.log('Kupujesz udział w lokalu.','Inwestycje rosną.');}else{L.cashExtra=Math.max(0,(L.cashExtra||0)-h.rand(30000,90000));h.log('Lokal generuje problemy.',`Rzut ${r}/100 • strata`);}}},
          {label:'Trzymam gotówkę',ovrProfile:null,preview:'Gotówka + drobny bufor • ryzyko urazu -1',act:()=>{const L=h.s.expansions.lifestyle;L.cashExtra=(L.cashExtra||0)+h.rand(15000,40000);h.s.injuryRisk=h.clamp((h.s.injuryRisk||10)-1,5,45);h.log('Trzymasz gotówkę.','Spokojniejszy sezon poza boiskiem.');}}
        ]
      })),
  ];

  /* ------------------------------------------------------------------ *
   * Instalacja
   * ------------------------------------------------------------------ */

  /** Które wpisy z OVERRIDES faktycznie się dopasowały (diagnostyka upgrade'u). */
  const applied = { events: new Set(), choices: new Set(), logs: new Set() };

  /*
   * Klucze w OVERRIDES pochodzą z treści gry (id zdarzenia, etykieta wyboru,
   * tekst logu), więc szukamy tylko po własnych własnościach. Samo `in`
   * łapie też prototyp: etykieta „constructor" trafiałaby w Object.prototype
   * i podmianka odpalałaby się na czymś, czego nie ma w tabeli.
   */
  const own = (obj, key) => !!obj && Object.prototype.hasOwnProperty.call(obj, key);
  const pick = (obj, key) => (own(obj, key) ? obj[key] : undefined);

  function patchChoice(choice, spec, h) {
    if (!choice || !spec) return choice;
    if (own(spec, 'preview')) choice.preview = spec.preview;
    if (own(spec, 'ovrProfile')) choice.ovrProfile = spec.ovrProfile;
    if (typeof spec.afterAct === 'function' && typeof choice.act === 'function') {
      const original = choice.act;
      choice.act = (...args) => {
        const out = original.apply(choice, args);
        spec.afterAct(h);
        return out;
      };
    }
    return choice;
  }

  /**
   * Przepisuje pole tylko wtedy, gdy istnieje. Bez tego warunku nakładka
   * dokładałaby `preview:undefined` wyborom, które w OG tego klucza nie mają —
   * wartość byłaby nadal falsy, ale kształt obiektu inny niż w bazie.
   */
  function mapField(obj, key, fn) {
    if (typeof obj[key] === 'string') obj[key] = fn(obj[key]);
  }

  /** Nakłada honoryfikatyw + OVERRIDES na obiekt zwrócony z `make`. */
  function decorate(decision, id, h) {
    if (!decision || typeof decision !== 'object') return decision;
    const spec = pick(OVERRIDES, id) || null;

    mapField(decision, 'title', honorific);
    mapField(decision, 'text', honorific);
    if (own(spec, 'title')) { decision.title = spec.title; applied.events.add(id); }
    if (own(spec, 'text')) { decision.text = spec.text; applied.events.add(id); }

    if (Array.isArray(decision.choices)) {
      decision.choices.forEach((choice) => {
        if (!choice || typeof choice !== 'object') return;
        mapField(choice, 'label', honorific);
        mapField(choice, 'preview', honorific);
        const byLabel = pick(spec?.choices, choice.label);
        if (byLabel) {
          patchChoice(choice, byLabel, h);
          applied.choices.add(`${id}::${choice.label}`);
        }
      });
    }
    return decision;
  }

  /**
   * `h` z podmienionym `log`: teksty z domknięć `act` nie przechodzą przez
   * `decorate` (są budowane dopiero po kliknięciu), więc honoryfikatyw
   * i mapa `logs` muszą wejść tutaj.
   */
  function wrapContext(h, id) {
    if (!h || typeof h.log !== 'function') return h;
    const logs = pick(OVERRIDES, id)?.logs || null;
    const original = h.log;
    return Object.assign(Object.create(Object.getPrototypeOf(h) || Object.prototype), h, {
      log: (...args) => original.apply(h, args.map((arg) => {
        if (typeof arg !== 'string') return arg;
        if (own(logs, arg)) { applied.logs.add(`${id}::${arg}`); return logs[arg]; }
        return honorific(arg);
      })),
    });
  }

  function wrapDef(def) {
    if (!def || typeof def.make !== 'function') return def;
    const make = def.make;
    def.make = (h) => {
      const ctx = wrapContext(h, def.id);
      return decorate(make(ctx), def.id, ctx);
    };
    return def;
  }

  function install() {
    const defs = global.CAREER_EVENT_DEFS;
    if (!Array.isArray(defs)) {
      global.console?.warn?.('[PPS] nakładka 16: brak CAREER_EVENT_DEFS — `09` nie wczytane?');
      return false;
    }
    if (global.PPS_CAREER_EVENTS_PATCH) return false; // idempotencja
    defs.forEach(wrapDef);
    defs.push(...EXTRA_EVENTS);
    return true;
  }

  /**
   * Czy wpisy OVERRIDES mają jeszcze w co trafiać. Po podmianie bazy na nowe OG
   * niedopasowany wpis znaczy, że OG przepisało zdarzenie i podmianka wymaga
   * decyzji człowieka — dlatego to publiczne, a nie ciche.
   *
   * Domyślnie sprawdza tylko to, co da się orzec statycznie: czy zdarzenie o tym
   * id nadal jest w bazie. Etykiety wyborów i teksty logów powstają dopiero
   * w `make`/`act`, więc na świeżo wczytanej stronie nic jeszcze nie „trafiło" —
   * pytanie o nie ma sens tylko po renderze (stąd `requireObserved`, którego
   * używa tests/test-og-parity.mjs).
   */
  function auditOverrides({ requireObserved = false } = {}) {
    const misses = [];
    for (const [id, spec] of Object.entries(OVERRIDES)) {
      const def = (global.CAREER_EVENT_DEFS || []).find((d) => d?.id === id);
      if (!def) { misses.push(`${id}: brak zdarzenia w bazie`); continue; }
      if (!requireObserved) continue;
      for (const label of Object.keys(spec.choices || {})) {
        if (!applied.choices.has(`${id}::${label}`)) misses.push(`${id} → wybór „${label}"`);
      }
      for (const from of Object.keys(spec.logs || {})) {
        if (!applied.logs.has(`${id}::${from}`)) misses.push(`${id} → log „${from}"`);
      }
      if ((own(spec, 'text') || own(spec, 'title')) && !applied.events.has(id)) {
        misses.push(`${id} → title/text`);
      }
    }
    return misses;
  }

  const installed = install();

  global.PPS_CAREER_EVENTS_PATCH = {
    VERSION: '1.64-mod.4.0',
    installed,
    honorific,
    OVERRIDES,
    EXTRA_EVENT_IDS: EXTRA_EVENTS.map((e) => e.id),
    auditOverrides,
  };
})(typeof window !== 'undefined' ? window : globalThis);
