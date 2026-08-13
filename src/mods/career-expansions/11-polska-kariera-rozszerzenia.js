/*
 * Polski Piłkarz Simulator 1.64 mod 1.4 — MVP rozszerzeń kariery.
 * Eksportuje window.PPS_EXPANSIONS. Zero twardej zależności od DOM core;
 * silnik woła API z gotowymi helperami (rand/pick/clamp/log/…).
 */
(() => {
  // Etykiety po polsku — żargon boiskowy, bez kalamburów.
  // Włoskie nazwy (mezzala, regista, trequartista…) zostawiamy jak w taktyce.
  /** 1 / 2–4 / 5+ — polska odmiana rzeczownika przy liczbie. */
  function plWord(n, one, few, many){
    const v=Math.abs(Number(n))||0;
    if(v===1) return one;
    const m10=v%10, m100=v%100;
    if(m10>=2&&m10<=4&&(m100<10||m100>=20)) return few;
    return many;
  }

  const ROLES = {
    GK: [
      // Wcześniej 1.12 CS + dzielenie straconych = darmowy double buff vs nerfniete MID/FWD.
      {id:'shot_stopper', label:'Specjalista od obron', g:1, a:1, apps:0.98, cs:1.05},
      {id:'sweeper_keeper', label:'Bramkarz-libero', g:1, a:1.05, apps:1.02, cs:1.02},
      {id:'distributor', label:'Rozgrywający z tyłu', g:1, a:1.1, apps:1, cs:0.96}
    ],
    DEF: [
      {id:'stopper', label:'Klasyczny stoper', g:0.85, a:0.75, apps:1.05, cs:1.08},
      {id:'ball_playing', label:'Grający obrońca', g:0.95, a:1.15, apps:1, cs:1},
      {id:'wing_back', label:'Wahadłowy', g:1.1, a:1.25, apps:1.02, cs:0.95},
      {id:'inverted_fullback', label:'Boczny do środka', g:0.9, a:1.22, apps:1.03, cs:0.96},
      {id:'wide_centre_back', label:'Szeroki stoper', g:0.88, a:1.08, apps:1.04, cs:1.06}
    ],
    MID: [
      {id:'box_to_box', label:'Od karnego do karnego', g:1.08, a:1.08, apps:1.04, cs:1},
      {id:'pivot', label:'Pivot', g:0.65, a:0.95, apps:1.08, cs:1.1},
      {id:'regista', label:'Regista', g:0.75, a:1.30, apps:1, cs:1},
      {id:'free_8', label:'Wolna ósemka', g:1.12, a:1.12, apps:1.03, cs:1},
      {id:'deep_playmaker', label:'Głęboki rozgrywający', g:0.82, a:1.26, apps:1.02, cs:1},
      {id:'mezzala', label:'Mezzala', g:1.14, a:1.08, apps:1, cs:1},
      // #10: asysty > gole; wcześniej 1.25/1.28 biło obie osie naraz.
      {id:'trequartista', label:'Trequartista', g:1.10, a:1.22, apps:0.96, cs:1},
      {id:'carrier', label:'Prowadzący piłkę', g:0.95, a:1.10, apps:1.05, cs:0.98},
      {id:'destroyer', label:'Destrukcyjny środkowy', g:0.7, a:0.8, apps:1.06, cs:1.05}
    ],
    FWD: [
      {id:'target_man', label:'Napastnik-słup', g:1.2, a:0.9, apps:1.02, cs:1},
      {id:'false_9', label:'Fałszywa dziewiątka', g:1.05, a:1.22, apps:1, cs:1},
      {id:'poacher', label:'Lis pola karnego', g:1.32, a:0.7, apps:0.98, cs:1},
      {id:'inside_forward', label:'Skrzydłowy do środka', g:1.14, a:1.08, apps:1.02, cs:1},
      {id:'pressing_forward', label:'Pressingowy napastnik', g:1.1, a:0.95, apps:1.06, cs:1},
      {id:'shadow_striker', label:'Cofnięty napastnik', g:1.22, a:1.05, apps:1, cs:1}
    ]
  };

  const AGENT_NAMES = [
    'Marek Wiśniewski','Piotr Kamiński','Anna Zielińska','Tomasz Lewandowski',
    'Katarzyna Wójcik','Paweł Szymański','Ewa Dąbrowska','Jakub Kozłowski'
  ];

  function clamp(n,a,b){ return Math.max(a,Math.min(b,n)); }
  function pick(arr, randFn){ return arr[Math.floor(randFn(0,arr.length-1))]; }

  function defaultRole(position){
    const list=ROLES[position]||ROLES.MID;
    return list[0].id;
  }

  function roleDef(state){
    const pos=state.position||'MID';
    const list=ROLES[pos]||ROLES.MID;
    const id=state.expansions?.tacticalRole||list[0].id;
    return list.find(r=>r.id===id)||list[0];
  }

  function helpersFromSeed(seedText, fallbackHelpers){
    const eng=window.PPSLeagueEngine;
    if(!eng?.createRandom) return fallbackHelpers||null;
    const random=eng.createRandom(String(seedText||'seed'));
    return {
      rand:(a,b)=>a+Math.floor(random()*(b-a+1)),
      pick:arr=>arr[Math.floor(random()*arr.length)],
      clamp
    };
  }

  /** Wspólny, losowy cel sezonu w co-opie (~38% sezonów aktywny). */
  const COOP_CHALLENGE_CHANCE=38;

  function coopChallengeTemplates(helpers){
    return [
      {type:'goals',target:helpers.pick([10,12,15,18]),labelFn:t=>`Zdobądź co najmniej ${t} goli w sezonie`,gk:false},
      {type:'apps',target:helpers.pick([28,32,35]),labelFn:t=>`Rozegraj co najmniej ${t} meczów w sezonie`,gk:true},
      {type:'assists',target:helpers.pick([8,10,12]),labelFn:t=>`Zalicz co najmniej ${t} asyst w sezonie`,gk:false},
      {type:'clean_sheets',target:helpers.pick([8,10,12]),labelFn:t=>`Zalicz co najmniej ${t} czystych kont w sezonie`,gk:true,onlyGk:true},
      {type:'trophy',target:1,labelFn:()=>'Wygraj dowolne trofeum klubowe w sezonie',gk:true},
      {type:'league_title',target:1,labelFn:()=>'Zostań mistrzem ligi ze swoim klubem',gk:true},
      {type:'league_top3',target:3,labelFn:()=>'Zajmij z klubem miejsce w czołowej trójce ligi',gk:true},
      // Narracyjne / tabloidowe — te same dane sezonu, inny smak rywalizacji.
      {type:'minutes',target:helpers.pick([1800,2100,2400]),labelFn:t=>`Zagraj co najmniej ${t} minut w sezonie`,gk:true},
      {type:'place_climb',target:helpers.pick([3,4,5]),labelFn:t=>`Awansuj o co najmniej ${t} miejsc w tabeli względem poprzedniego sezonu`,gk:true},
      {type:'youth_apps',target:helpers.pick([15,18,22]),labelFn:t=>`Młodzieżowiec: przed 22. urodzinami rozegraj co najmniej ${t} meczów`,gk:true,maxAge:21},
      {type:'clean_media',target:helpers.pick([65,70,75]),labelFn:t=>`Sezon bez afery: profesjonalizm ≥ ${t} i zero skandali w mediach`,gk:true},
      {type:'national_caps',target:helpers.pick([1,2,3]),labelFn:t=>`Zalicz co najmniej ${t} ${plWord(t,'mecz','mecze','meczów')} w kadrze seniorskiej w sezonie`,gk:true},
      {type:'ovr_gain',target:helpers.pick([2,3,4]),labelFn:t=>`Podnieś OVR o co najmniej ${t} w trakcie sezonu`,gk:true}
    ];
  }

  function rollCoopSeasonChallenge(year, seedKey, helpers){
    const h=helpersFromSeed(`coopSeasonChallenge|${seedKey||'local'}|${year}`, helpers)||helpers;
    if(!h?.rand||!h?.pick){
      return {year,status:'skipped',type:null,target:0,label:'',winnerIds:[],winnerNames:[]};
    }
    if(h.rand(1,100)>COOP_CHALLENGE_CHANCE){
      return {year,status:'skipped',type:null,target:0,label:'',winnerIds:[],winnerNames:[]};
    }
    const pool=coopChallengeTemplates(h);
    const tpl=h.pick(pool);
    const target=Number(tpl.target)||1;
    return {
      year,
      status:'active',
      type:tpl.type,
      target,
      label:typeof tpl.labelFn==='function'?tpl.labelFn(target):String(tpl.type),
      onlyGk:!!tpl.onlyGk,
      allowGk:tpl.gk!==false,
      maxAge:Number.isFinite(Number(tpl.maxAge))?Number(tpl.maxAge):null,
      winnerIds:[],
      winnerNames:[]
    };
  }

  function coopActivePlayerCount(players){
    return (players||[]).filter(p=>p&&!p.retired).length;
  }

  function ensureCoopSeasonChallenge(world, year, seedKey, helpers, players){
    if(!world||typeof world!=='object') return null;
    const y=Number(year);
    if(!Number.isFinite(y)) return null;
    const cur=world.coopSeasonChallenge;
    if(cur && Number(cur.year)===y && (cur.status==='active'||cur.status==='skipped'||cur.status==='resolved')){
      return cur;
    }
    // Gdy w grze została jedna osoba, cel pokoju przestaje być wyścigiem —
    // byłby darmowym +1 OVR co sezon. Nie losujemy go wcale.
    const active=players!=null?coopActivePlayerCount(players):null;
    if(active!=null&&active<2){
      world.coopSeasonChallenge={
        year:y,status:'skipped',type:null,target:0,label:'',
        winnerIds:[],winnerNames:[],players:active
      };
      return world.coopSeasonChallenge;
    }
    const rolled=rollCoopSeasonChallenge(y, seedKey||world.generationalRivalsSeed||'local', helpers);
    // Liczba grających w chwili losowania rozstrzyga potem, czy cel był realny.
    if(active!=null) rolled.players=active;
    world.coopSeasonChallenge=rolled;
    return rolled;
  }

  function seasonRecordForChallengeYear(player, year){
    const y=Number(year);
    const seasons=player?.careerSeasons||[];
    let rec=seasons.find(s=>Number(s.year)===y);
    if(rec) return rec;
    const dash=player?.lastSeasonDashboard;
    if(dash && Number(dash.year)===y) return dash;
    // Po advanceYear bieżący season jest pusty; czasem dashboard jeszcze trzyma poprzedni rok.
    if(dash && Number(player?.seasonYear)===y+1 && !Number.isFinite(Number(dash.year))) return dash;
    return null;
  }

  function seasonAgeForChallenge(player, year){
    const rec=seasonRecordForChallengeYear(player, year);
    if(Number.isFinite(Number(rec?.age))) return Number(rec.age);
    if(Number.isFinite(Number(player?.age))&&Number(player?.seasonYear)===Number(year)) return Number(player.age);
    return null;
  }

  function mediaScandalCount(player, year){
    const log=player?.expansions?.mediaLog||[];
    const y=Number(year);
    return log.filter(entry=>{
      if(Number(entry?.year)!==y) return false;
      const text=String(entry?.headline||entry?.text||entry||'');
      return /afera|skandal|korupc/i.test(text);
    }).length;
  }

  function scoreCoopChallenge(challenge, player){
    if(!challenge||challenge.status==='skipped'||!player){
      return {value:0,qualifies:false,eligible:false};
    }
    const isGk=player.position==='GK';
    if(challenge.onlyGk && !isGk) return {value:0,qualifies:false,eligible:false};
    if(challenge.allowGk===false && isGk) return {value:0,qualifies:false,eligible:false};

    const rec=seasonRecordForChallengeYear(player, challenge.year);
    const trophies=(player.trophyHistory||[]).filter(t=>Number(t.year)===Number(challenge.year));
    const age=seasonAgeForChallenge(player, challenge.year);
    if(Number.isFinite(Number(challenge.maxAge)) && (age==null || age>Number(challenge.maxAge))){
      return {value:0,qualifies:false,eligible:false};
    }

    let value=0;
    switch(challenge.type){
      case 'goals': value=Number(rec?.goals)||0; break;
      case 'apps': value=Number(rec?.apps)||0; break;
      case 'assists': value=Number(rec?.assists)||0; break;
      case 'clean_sheets': value=Number(rec?.cleanSheets)||0; break;
      case 'trophy': value=trophies.length; break;
      case 'league_title': value=(Number(rec?.leaguePlace)===1)?1:0; break;
      case 'league_top3': {
        const place=Number(rec?.leaguePlace);
        value=Number.isFinite(place)&&place>0&&place<=3?(4-place):0; // 3/2/1 pkt za 1/2/3 — lepsze miejsce wygrywa
        break;
      }
      case 'minutes': value=Number(rec?.minutes)||0; break;
      case 'place_climb': {
        const place=Number(rec?.leaguePlace);
        const prev=Number(seasonRecordForChallengeYear(player, Number(challenge.year)-1)?.leaguePlace);
        if(!Number.isFinite(place)||place<=0||!Number.isFinite(prev)||prev<=0){
          return {value:0,qualifies:false,eligible:false};
        }
        value=prev-place; // dodatnie = awans w tabeli
        break;
      }
      case 'youth_apps': value=Number(rec?.apps)||0; break;
      case 'clean_media': {
        const professionalism=Number(rec?.professionalism);
        if(!Number.isFinite(professionalism)) return {value:0,qualifies:false,eligible:false};
        const scandals=mediaScandalCount(player, challenge.year);
        value=scandals>0?0:professionalism;
        break;
      }
      case 'national_caps': value=Number(rec?.nationalCaps)||0; break;
      case 'ovr_gain': {
        const before=Number(rec?.ovrBefore);
        const after=Number(rec?.ovrAfter);
        if(!Number.isFinite(before)||!Number.isFinite(after)) return {value:0,qualifies:false,eligible:false};
        value=after-before;
        break;
      }
      default: value=0;
    }
    const target=Number(challenge.target)||1;
    let qualifies=value>=target;
    if(challenge.type==='league_top3') qualifies=Number(rec?.leaguePlace)>0&&Number(rec.leaguePlace)<=3;
    if(challenge.type==='league_title') qualifies=Number(rec?.leaguePlace)===1;
    if(challenge.type==='trophy') qualifies=value>=1;
    if(challenge.type==='clean_media') qualifies=value>=target && mediaScandalCount(player, challenge.year)===0;
    return {value,qualifies,eligible:true,place:Number(rec?.leaguePlace)||null};
  }

  function playerChallengeId(player){
    return player?.coopPlayerId||player?.onlineUserId||player?.name||null;
  }

  function resolveCoopSeasonChallenge(challenge, players){
    if(!challenge||challenge.status==='skipped') return challenge;
    if(challenge.status==='resolved' && Array.isArray(challenge.winnerIds)) return challenge;
    if(challenge.status!=='active') return challenge;

    // Zapis sprzed tej wersji mógł mieć aktywny cel, mimo że w grze została
    // jedna osoba. Nie ma z kim rywalizować, więc nie ma czego rozstrzygać.
    const rolledWith=Number(challenge.players);
    const contenders=Number.isFinite(rolledWith)?rolledWith:coopActivePlayerCount(players);
    if(contenders<2){
      challenge.status='resolved';
      challenge.winnerIds=[];
      challenge.winnerNames=[];
      challenge.scores=[];
      challenge.abandoned=true;
      return challenge;
    }

    const rows=(players||[]).map(p=>{
      const id=playerChallengeId(p);
      const scored=scoreCoopChallenge(challenge, p);
      return {id,name:p?.name||'Gracz',value:scored.value,qualifies:scored.qualifies,eligible:scored.eligible};
    }).filter(r=>r.id&&r.eligible&&r.qualifies);

    if(!rows.length){
      challenge.status='resolved';
      challenge.winnerIds=[];
      challenge.winnerNames=[];
      challenge.scores=[];
      return challenge;
    }

    const best=Math.max(...rows.map(r=>r.value));
    const winners=rows.filter(r=>r.value===best);
    challenge.status='resolved';
    challenge.winnerIds=winners.map(w=>w.id);
    challenge.winnerNames=winners.map(w=>w.name);
    challenge.scores=rows.map(r=>({id:r.id,name:r.name,value:r.value}));
    return challenge;
  }

  /**
   * Wspólny limit: max +1 OVR z nagród sesji na rok rozliczenia
   * (cel → derby → kadra). H2H / punkty kariery nadal się stosują.
   */
  function tryGrantCoopSeasonOvr(state, year, hooks={}){
    const y=Number(year);
    if(!state||!Number.isFinite(y)) return null;
    if(Number(state.coopSeasonOvrBonusYear)===y) return null;
    const before=Number(state.overall)||0;
    const cap=typeof hooks.capFn==='function'?hooks.capFn(state):99;
    const clampFn=hooks.clamp||clamp;
    state.overall=clampFn(before+1,1,cap);
    state.coopSeasonOvrBonusYear=y;
    if(typeof hooks.onChange==='function') hooks.onChange(state, before);
    return {before, after:state.overall};
  }

  /**
   * +1 OVR dla zwycięzców — idempotentnie przez coopChallengeClaimedYear.
   * capFn(state) / onChange(state, before) dostarcza core.
   */
  function applyCoopChallengeReward(state, challenge, hooks={}){
    if(!state||!challenge||challenge.status!=='resolved') return false;
    const id=playerChallengeId(state);
    if(!id||!(challenge.winnerIds||[]).includes(id)) return false;
    if(Number(state.coopChallengeClaimedYear)===Number(challenge.year)) return false;
    state.coopChallengeClaimedYear=Number(challenge.year);
    const granted=tryGrantCoopSeasonOvr(state, challenge.year, hooks);
    if(typeof hooks.log==='function'){
      hooks.log(
        'WSPÓLNY CEL SEZONU',
        granted
          ? `${challenge.label} • wygrana • OVR ${granted.before} → ${granted.after}`
          : `${challenge.label} • wygrana • bez +1 OVR (limit nagród sesji w tym roku)`
      );
    }
    return true;
  }

  function coopChallengeUiText(challenge){
    if(!challenge||challenge.abandoned) return '';
    if(challenge.status==='active') return `Cel sesji: ${challenge.label}`;
    if(challenge.status==='resolved'){
      if(challenge.winnerNames?.length){
        const verb=challenge.winnerNames.length>1?'zdobyli':'zdobył';
        return `Cel sezonu ${verb}: ${challenge.winnerNames.join(', ')} (nagroda OVR, max 1/rok)`;
      }
      return `Cel sezonu (${challenge.label}) — nikt nie zdobył`;
    }
    return '';
  }

  /** Klucz ligi do derby pokoju — ta sama liga/grupa = wspólne derby. */
  function playerClubLeagueKey(player){
    const c=player?.club;
    const sync=player?.coopSync;
    // Pełny klub (po awansie/spadku) ma pierwszeństwo przed wizytówką —
    // inaczej derby zostawały w starej lidze mimo I ligi na tabeli.
    // Kształt = `X|` + worldCompetitionKey (`PL:poziom|liga|grupa`).
    if(c&&c.name&&c.name!=='Bez klubu'){
      const foreign=!!(c.foreignTier||(c.country&&c.country!=='Polska'));
      if(foreign) return `F|${c.country||'?'}|${c.league||'liga'}`;
      if(c.leagueName||c.pyramidLevel!=null||c.tier!=null){
        const raw=c.competitionKey!=null?String(c.competitionKey).replace(/^PL:/,''):'';
        // competitionKey tylko gdy wygląda jak polishCompetitionKey (zawiera ligę).
        const polish=(raw&&c.leagueName&&raw.includes(c.leagueName))
          ?raw
          :`${c.pyramidLevel??c.tier??''}|${c.leagueName||''}|${c.group||''}`;
        return `X|PL:${polish}`;
      }
      // Hot-seat / skrócony stub: sam competitionKey bez leagueName.
      if(c.competitionKey){
        const raw=String(c.competitionKey).replace(/^PL:/,'');
        return `X|PL:${raw}`;
      }
      // Kikuta z polla ma tylko `name` — spada do coopSync.
    }
    if(sync?.competitionKey) return `X|${sync.competitionKey}`;
    return null;
  }

  function playerClubLeagueLabel(player){
    const c=player?.club;
    if(c&&c.name&&c.name!=='Bez klubu'){
      const foreign=!!(c.foreignTier||(c.country&&c.country!=='Polska'));
      if(foreign) return `${c.league||'Liga'} (${c.country||'zagranica'})`;
      if(c.leagueName&&c.group) return `${c.leagueName} • ${c.group}`;
      return c.leagueName||c.group||(c.tier!=null?`poziom ${c.tier}`:'liga');
    }
    const sync=player?.coopSync;
    if(sync?.clubName) return sync.competitionKey||'liga';
    return 'liga';
  }

  /**
   * Wykrywa derby na dany rok wg aktualnych klubów (po rynku).
   * Jedna liga z 2+ graczami = jedno derby grupowe.
   * Przebudowuje listę aktywną przy każdym wywołaniu — inaczej spadek/awans
   * zostawiał „Derby sesji" ze starą ligą na cały rok.
   */
  function syncCoopRoomDerbies(world, year, players){
    if(!world||typeof world!=='object') return [];
    const y=Number(year);
    if(!Number.isFinite(y)) return [];
    // Po rozliczeniu nie ruszamy — wynik H2H / tabeli już zapisany.
    const resolved=(world.coopRoomDerbies||[]).filter(d=>
      Number(d.year)===y&&d.status==='resolved'
    );
    if(resolved.length) return resolved;

    const groups=new Map();
    (players||[]).forEach(p=>{
      if(!p||p.retired) return;
      const id=playerChallengeId(p);
      const key=playerClubLeagueKey(p);
      if(!id||!key) return;
      if(!groups.has(key)) groups.set(key,{key,label:playerClubLeagueLabel(p),members:[]});
      groups.get(key).members.push({
        id,
        name:p.name||'Gracz',
        club:p.club?.name||p.coopSync?.clubName||'—',
        // Id klubu ze wspólnego świata — po nim sesja wspólnego meczu
        // rozpoznaje, kto stoi po której stronie boiska.
        clubId:p.coopSync?.clubId||null,
        // Siła z wizytówki (wspólna dla pokoju); żywy klub tylko awaryjnie.
        strength:Math.max(20,Math.round(Number(p.coopSync?.clubStrength??p.club?.strength)||50))
      });
    });

    const fresh=[];
    for(const g of groups.values()){
      if(g.members.length<2) continue;
      // Unikalne id (ten sam gracz nie dwa razy).
      const seen=new Set();
      const members=g.members.filter(m=>{
        if(seen.has(m.id)) return false;
        seen.add(m.id);
        return true;
      });
      if(members.length<2) continue;
      // Wspólny klub = duet, nie derby: mecz sam ze sobą nie ma sensu.
      const clubs=new Set(members.map(m=>m.club).filter(c=>c&&c!=='—'&&c!=='Bez klubu'));
      if(clubs.size<2) continue;
      fresh.push({
        year:y,
        leagueKey:g.key,
        leagueLabel:g.label,
        playerIds:members.map(m=>m.id),
        playerNames:members.map(m=>m.name),
        clubs:members.map(m=>m.club),
        clubIds:members.map(m=>m.clubId||null),
        clubStrengths:members.map(m=>m.strength),
        status:'active',
        winnerIds:[],
        winnerNames:[],
        places:[]
      });
    }

    // Trzymamy poprzedni rok + świeże derby (historia ≤ 2 lat w praktyce).
    const keep=(world.coopRoomDerbies||[]).filter(d=>{
      const dy=Number(d.year);
      return dy===y-1||(dy===y&&d.status==='resolved');
    });
    world.coopRoomDerbies=[...keep,...fresh];
    return fresh;
  }

  // ——— Derby sesji ——————————————————————————————————————————————————
  // Para graczy rozgrywa JEDEN mecz, a nie dwumecz: sesja wspólnego meczu
  // identyfikuje starcie po posortowanych id klubów, więc „ja u siebie z nim"
  // i „on u siebie ze mną" to fizycznie to samo spotkanie. Gospodarza wybiera
  // ta sama reguła co klucz sesji — niższe id klubu — żeby obie strony zgodnie
  // ustawiły się na boisku. Wynik zapisuje każdy u siebie, we własnej
  // perspektywie (gf = moje bramki), bo przy rozliczaniu tury online serwer
  // bierze wspólny świat tylko od hosta i cudze zapisy by przepadły.

  const DERBY_MAX_FIXTURES=3;

  /** Gospodarz pary: ta sama reguła, po której sesja liczy klucz starcia. */
  function coopDerbyHomeId(clubIdA, clubIdB){
    const ids=[String(clubIdA||''),String(clubIdB||'')].sort();
    return ids[0];
  }

  /**
   * Kolejność par metodą okręgu. W każdej rundzie pary są rozłączne, a obie
   * strony mają to samo starcie na tej samej pozycji swojej listy — dzięki
   * temu trafiają do poczekalni wspólnego meczu w tym samym momencie sezonu.
   * Przy nieparzystej liczbie graczy ktoś w danej rundzie pauzuje; tego nie
   * da się uniknąć, bo mecz ma dwie strony.
   */
  function coopDerbyRounds(ids){
    const list=(ids||[]).filter(Boolean);
    if(list.length<2) return [];
    if(list.length%2) list.push(null);
    const size=list.length;
    const rounds=[];
    let order=list.slice();
    for(let round=0;round<size-1;round++){
      const pairs=[];
      for(let i=0;i<size/2;i++){
        const a=order[i], b=order[size-1-i];
        if(a&&b) pairs.push([a,b]);
      }
      rounds.push(pairs);
      order=[order[0],order[size-1],...order.slice(1,size-1)];
    }
    return rounds;
  }

  /**
   * Gracze z jednego klubu są jedną stroną terminarza. Poprzednio okrąg był
   * układany po osobach, więc przy układzie Chelsea/Chelsea/Fulham/United
   * dwaj zawodnicy Chelsea potrafili wejść równocześnie do dwóch różnych
   * spotkań. Sesja Chelsea–United słusznie czekała wtedy na 3 osoby, ale drugi
   * gracz Chelsea tkwił już w Chelsea–Fulham i oba mecze blokowały się nawzajem.
   */
  function coopDerbyClubGroups(derby){
    const groups=new Map();
    const ids=derby?.playerIds||[];
    ids.forEach((id,index)=>{
      const club=derby.clubs?.[index]||null;
      const clubId=derby.clubIds?.[index]||null;
      if(!id||!club||club==='Bez klubu') return;
      const key=clubId?`id:${clubId}`:`name:${club}`;
      if(!groups.has(key)) groups.set(key,{
        key,club,clubId,
        strength:Math.max(20,Math.round(Number(derby.clubStrengths?.[index])||50)),
        playerIds:[],playerNames:[]
      });
      const group=groups.get(key);
      if(group.playerIds.includes(id)) return;
      group.playerIds.push(id);
      group.playerNames.push(derby.playerNames?.[index]||'Gracz');
    });
    // Nie ufamy kolejności members z polla. Każda karta musi policzyć ten sam
    // terminarz nawet wtedy, gdy lista pokoju przyszła w innym porządku.
    return [...groups.values()].sort((a,b)=>a.key.localeCompare(b.key));
  }

  function coopDerbyLegs(player){
    return Array.isArray(player?.coopDerbyLegs)?player.coopDerbyLegs:[];
  }

  function findCoopDerbyLeg(player, year, leagueKey, opponentId){
    return coopDerbyLegs(player).find(leg=>
      Number(leg.year)===Number(year) && leg.leagueKey===leagueKey && leg.opponentId===opponentId
    )||null;
  }

  /** Starcia do rozegrania w tym sezonie — po jednym na parę KLUBÓW. */
  function coopDerbyFixtures(world, year, me, roomPlayers, opts={}){
    const y=Number(year);
    const myId=playerChallengeId(me);
    if(!world||!myId||!Number.isFinite(y)) return [];
    const max=Number.isFinite(Number(opts.max))?Number(opts.max):DERBY_MAX_FIXTURES;
    const derbies=(world.coopRoomDerbies||[]).filter(d=>
      Number(d.year)===y && (d.playerIds||[]).includes(myId)
    );
    if(!derbies.length) return [];
    const byId=new Map((roomPlayers||[]).map(p=>[playerChallengeId(p),p]));
    const out=[];
    derbies.forEach(derby=>{
      const ids=derby.playerIds||[];
      const myIndex=ids.indexOf(myId);
      const clubGroups=coopDerbyClubGroups(derby);
      const myGroup=clubGroups.find(group=>group.playerIds.includes(myId));
      if(!myGroup) return;
      const myClub=myGroup.club||derby.clubs?.[myIndex]||me?.club?.name||null;
      const myClubId=myGroup.clubId||derby.clubIds?.[myIndex]||me?.coopSync?.clubId||null;
      const myStrength=Number(myGroup.strength)||Number(derby.clubStrengths?.[myIndex])||Number(me?.club?.strength)||50;
      // Każdy uczestnik dostaje dokładnie te same rundy, włącznie z pauzą.
      // Bariera w core zwolni następną rundę dopiero po zakończeniu bieżącej.
      coopDerbyRounds(clubGroups.map(group=>group.key)).slice(0,max).forEach((pairs,roundIndex)=>{
        const pair=pairs.find(([a,b])=>a===myGroup.key||b===myGroup.key);
        const roundSync={
          year:y,
          leagueKey:derby.leagueKey,
          roundIndex,
          playerIds:ids.slice(),
          playerNames:(derby.playerNames||[]).slice()
        };
        // Nieparzysta liczba klubów: gracz nie otwiera kolejnego meczu, tylko
        // czeka na parę rozgrywającą tę rundę.
        if(!pair){
          out.push({
            year:y,leagueKey:derby.leagueKey,leagueLabel:derby.leagueLabel||'liga',
            myClub,myClubId,myStrength:Math.max(20,Math.round(myStrength)),
            bye:true,roundSync
          });
          return;
        }
        const opponentKey=pair[0]===myGroup.key?pair[1]:pair[0];
        const opponentGroup=clubGroups.find(group=>group.key===opponentKey);
        if(!opponentGroup) return;
        // Jedno spotkanie zapisuje relację z każdym człowiekiem po drugiej
        // stronie. Dzięki temu mini-tabela derbów nadal działa gracz-vs-gracz,
        // choć terminarz i sesja są prawidłowo klub-vs-klub.
        const allOpponentIds=opponentGroup.playerIds.slice();
        // pairSeatsForMatch rozdziela równe 2v2 / 3v3 na osobne pary. Tutaj
        // odtwarzamy dokładnie ten sam dobór po sortowanym userId, żeby wynik
        // pary nie został omyłkowo zapisany przeciw wszystkim z drugiego klubu.
        // Przy nierównym 2v1 / 3v2 wszyscy są w jednym meczu — wtedy zapis
        // relacji z każdym rywalem jest prawidłowy.
        const mySideIds=myGroup.playerIds.slice().sort((a,b)=>String(a).localeCompare(String(b)));
        const otherSideIds=allOpponentIds.slice().sort((a,b)=>String(a).localeCompare(String(b)));
        const pairedSides=mySideIds.length>=2&&mySideIds.length===otherSideIds.length;
        const pairIndex=pairedSides?mySideIds.indexOf(myId):-1;
        const opponentIds=pairedSides&&pairIndex>=0?[otherSideIds[pairIndex]]:allOpponentIds;
        if(opponentIds.length&&opponentIds.every(id=>findCoopDerbyLeg(me,y,derby.leagueKey,id))){
          out.push({
            year:y,leagueKey:derby.leagueKey,leagueLabel:derby.leagueLabel||'liga',
            myClub,myClubId,myStrength:Math.max(20,Math.round(myStrength)),
            bye:true,resolved:true,roundSync
          });
          return;
        }
        const opponentNames=opponentIds.map(id=>{
          const index=opponentGroup.playerIds.indexOf(id);
          return opponentGroup.playerNames[index]||byId.get(id)?.name||'Rywal';
        });
        const id=opponentIds[0];
        const rival=id?byId.get(id):null;
        // Snapshot ze startu rundy ma pierwszeństwo przed żywym klubem rywala.
        const clubName=opponentGroup.club||rival?.club?.name;
        const strength=Number(opponentGroup.strength)||Number(rival?.club?.strength);
        if(!clubName||clubName==='Bez klubu') return;
        const opponentClubId=opponentGroup.clubId||rival?.coopSync?.clubId||null;
        // Gospodarz wychodzi z tej samej reguły co klucz sesji, więc obie
        // strony ustawiają się na boisku identycznie.
        const homeId=coopDerbyHomeId(myClubId,opponentClubId);
        const iAmHome=String(myClubId||'')===homeId;
        out.push({
          year:y,
          leagueKey:derby.leagueKey,
          leagueLabel:derby.leagueLabel||'liga',
          opponentId:id,
          opponentIds,
          opponentNames,
          opponentName:opponentNames.join(' i ')||rival?.name||'Rywal',
          opponentClub:clubName,
          // Potrzebne sesji wspólnego meczu do zbudowania klucza starcia.
          opponentClubId,
          opponentStrength:Math.max(20,Math.round(strength||50)),
          myClub,
          myClubId,
          myStrength:Math.max(20,Math.round(myStrength)),
          roundSync,
          iAmHome,
          homeClubId:iAmHome?myClubId:opponentClubId,
          awayClubId:iAmHome?opponentClubId:myClubId
        });
      });
    });
    return out;
  }

  /**
   * Zapisuje starcie z parą we własnej perspektywie: gf to zawsze moje bramki.
   * Rywal zapisze to samo spotkanie lustrzanie u siebie.
   */
  function recordCoopDerbyLeg(player, fixture, result, {watched=false}={}){
    if(!player||!fixture) return null;
    const opponentIds=[...new Set(
      (Array.isArray(fixture.opponentIds)&&fixture.opponentIds.length
        ?fixture.opponentIds
        :[fixture.opponentId]).filter(Boolean)
    )];
    if(!opponentIds.length) return null;
    const opponentNames=Array.isArray(fixture.opponentNames)?fixture.opponentNames:[];
    const created=opponentIds.map((opponentId,index)=>({
        year:Number(fixture.year),
        leagueKey:fixture.leagueKey,
        leagueLabel:fixture.leagueLabel||'liga',
        opponentId,
        opponentName:opponentNames[index]||fixture.opponentName||'Rywal',
        opponentClub:fixture.opponentClub||'—',
        clubName:fixture.myClub||player.club?.name||'—',
        atHome:!!fixture.iAmHome,
        gf:Math.max(0,Number(result?.matchGf??result?.gf)||0),
        ga:Math.max(0,Number(result?.matchGa??result?.ga)||0),
        myGoals:Math.max(0,Number(result?.myGoals)||0),
        myAssists:Math.max(0,Number(result?.myAssists)||0),
        watched:!!watched
      }));
    const keys=new Set(created.map(leg=>`${leg.year}|${leg.leagueKey}|${leg.opponentId}`));
    const legs=coopDerbyLegs(player).filter(item=>
      !keys.has(`${Number(item.year)}|${item.leagueKey}|${item.opponentId}`)
    );
    legs.push(...created);
    player.coopDerbyLegs=legs.slice(-24);
    return created[0]||null;
  }

  /**
   * Wynik jednego starcia pary. Obie strony zapisują to samo spotkanie
   * lustrzanie, więc wystarczy jeden zapis — drugi służy jako zapas, gdy
   * ktoś nie zdążył go u siebie odnotować.
   */
  function coopDerbyPair(a, b, year, leagueKey){
    const aId=playerChallengeId(a), bId=playerChallengeId(b);
    if(!aId||!bId) return null;
    const legA=findCoopDerbyLeg(a, year, leagueKey, bId);
    const legB=findCoopDerbyLeg(b, year, leagueKey, aId);
    if(!legA&&!legB) return null;
    const aGoals=legA?legA.gf:legB.ga;
    const bGoals=legA?legA.ga:legB.gf;
    const source=legA||legB;
    const homeIsA=legA?!!legA.atHome:!legB.atHome;
    return {
      aId, bId,
      aName:a?.name||'Gracz', bName:b?.name||'Gracz',
      aGoals, bGoals,
      aPlayerGoals:legA?.myGoals??null,
      bPlayerGoals:legB?.myGoals??null,
      // Zgodne zapisy obu stron traktujemy jako potwierdzenie starcia.
      confirmed:!!(legA&&legB&&legA.gf===legB.ga&&legA.ga===legB.gf),
      legs:[{
        homeId:homeIsA?aId:bId,
        home:homeIsA?(legA?legA.clubName:legB.opponentClub):(legA?legA.opponentClub:legB.clubName),
        away:homeIsA?(legA?legA.opponentClub:legB.clubName):(legA?legA.clubName:legB.opponentClub),
        gf:homeIsA?aGoals:bGoals,
        ga:homeIsA?bGoals:aGoals,
        leagueLabel:source.leagueLabel
      }]
    };
  }

  /**
   * Rozstrzyga derby bezpośrednimi meczami, jeśli choć jedna para ma zapis
   * starcia. Bez zapisu (ktoś nie grał, dołączył w trakcie) zostaje stara
   * reguła: decyduje miejsce w tabeli.
   */
  function resolveCoopRoomDerbies(world, year, players){
    if(!world) return [];
    const y=Number(year);
    const list=(world.coopRoomDerbies||[]).filter(d=>Number(d.year)===y);
    const byId=new Map((players||[]).map(p=>[playerChallengeId(p),p]));
    list.forEach(derby=>{
      if(!derby||derby.status!=='active') return;
      const ids=derby.playerIds||[];
      const rows=ids.map(id=>{
        const p=byId.get(id);
        const rec=p?seasonRecordForChallengeYear(p,y):null;
        const place=Number(rec?.leaguePlace);
        return {
          id,
          name:p?.name||derby.playerNames?.[ids.indexOf(id)]||'Gracz',
          place:Number.isFinite(place)&&place>0?place:null,
          club:rec?.club||p?.club?.name||'—'
        };
      });

      derby.places=rows.filter(r=>r.place!=null).sort((a,b)=>a.place-b.place);

      // Mini-tabela bezpośrednich spotkań: 3 pkt za wygraną, 1 za remis.
      const pairs=[];
      const points=new Map(ids.map(id=>[id,0]));
      const diff=new Map(ids.map(id=>[id,0]));
      for(let i=0;i<ids.length;i++){
        for(let j=i+1;j<ids.length;j++){
          const pair=coopDerbyPair(byId.get(ids[i]), byId.get(ids[j]), y, derby.leagueKey);
          if(!pair) continue;
          pairs.push(pair);
          diff.set(pair.aId,(diff.get(pair.aId)||0)+(pair.aGoals-pair.bGoals));
          diff.set(pair.bId,(diff.get(pair.bId)||0)+(pair.bGoals-pair.aGoals));
          if(pair.aGoals>pair.bGoals) points.set(pair.aId,(points.get(pair.aId)||0)+3);
          else if(pair.bGoals>pair.aGoals) points.set(pair.bId,(points.get(pair.bId)||0)+3);
          else{
            points.set(pair.aId,(points.get(pair.aId)||0)+1);
            points.set(pair.bId,(points.get(pair.bId)||0)+1);
          }
        }
      }

      derby.status='resolved';
      derby.pairs=pairs;
      derby.decidedBy=pairs.length?'h2h':'table';

      if(pairs.length){
        const contenders=ids.filter(id=>points.has(id));
        const bestPoints=Math.max(...contenders.map(id=>points.get(id)||0));
        let winners=contenders.filter(id=>(points.get(id)||0)===bestPoints);
        if(winners.length>1){
          const bestDiff=Math.max(...winners.map(id=>diff.get(id)||0));
          winners=winners.filter(id=>(diff.get(id)||0)===bestDiff);
        }
        // Remis w bezpośrednich (równe punkty i bilans) — bez zwycięzcy derbów.
        if(winners.length>1) winners=[];
        derby.h2hPoints=contenders.map(id=>({
          id,
          name:rows.find(r=>r.id===id)?.name||'Gracz',
          points:points.get(id)||0,
          diff:diff.get(id)||0
        })).sort((a,b)=>b.points-a.points||b.diff-a.diff);
        derby.winnerIds=winners;
        derby.winnerNames=winners.map(id=>rows.find(r=>r.id===id)?.name||'Gracz');
        return;
      }

      const placed=rows.filter(r=>r.place!=null);
      if(!placed.length){
        derby.winnerIds=[];
        derby.winnerNames=[];
        return;
      }
      const best=Math.min(...placed.map(r=>r.place));
      const winners=placed.filter(r=>r.place===best);
      derby.winnerIds=winners.map(w=>w.id);
      derby.winnerNames=winners.map(w=>w.name);
    });
    return list;
  }

  /** Dopisuje bilans H2H wszystkim uczestnikom. Bez +1 OVR — wynik meczu
   * i tak wchodzi w rozliczenie sezonu / drabinkę sesji. */
  function applyCoopDerbyReward(state, derby, hooks={}){
    if(!state||!derby||derby.status!=='resolved') return false;
    const id=playerChallengeId(state);
    if(!id||!(derby.playerIds||[]).includes(id)) return false;
    if(Number(state.coopDerbyClaimedYear)===Number(derby.year)) return false;
    state.coopDerbyClaimedYear=Number(derby.year);

    (derby.pairs||[]).forEach(pair=>{
      const mine=pair.aId===id?pair:(pair.bId===id?pair:null);
      if(!mine) return;
      const meFirst=mine.aId===id;
      const rivalId=meFirst?mine.bId:mine.aId;
      const rivalName=meFirst?mine.bName:mine.aName;
      const myGoals=meFirst?mine.aGoals:mine.bGoals;
      const rivalGoals=meFirst?mine.bGoals:mine.aGoals;
      const book=state.coopDerbyH2H&&typeof state.coopDerbyH2H==='object'?state.coopDerbyH2H:{};
      const rec=book[rivalId]||{name:rivalName,played:0,wins:0,draws:0,losses:0,gf:0,ga:0};
      rec.name=rivalName;
      rec.played++;
      rec.gf+=myGoals;
      rec.ga+=rivalGoals;
      if(myGoals>rivalGoals) rec.wins++;
      else if(myGoals<rivalGoals) rec.losses++;
      else rec.draws++;
      book[rivalId]=rec;
      state.coopDerbyH2H=book;
      if(typeof hooks.log==='function'){
        hooks.log(
          'DWUMECZ DERBOWY',
          `${rivalName}: ${myGoals}:${rivalGoals} • bilans kariery ${rec.wins}-${rec.draws}-${rec.losses}`
        );
      }
    });

    if(!(derby.winnerIds||[]).includes(id)) return false;
    if(typeof hooks.log==='function'){
      const place=derby.places?.find(p=>p.id===id)?.place;
      const placeBit=derby.decidedBy==='h2h'?' • wygrane derby':(place?` • ${place}. miejsce`:'');
      hooks.log(
        'DERBY SESJI',
        `${derby.leagueLabel||'Liga'} • ${derby.playerNames?.join(' vs ')||'rywale'}${placeBit} • bez +1 OVR (wynik liczy się w tabeli)`
      );
    }
    return true;
  }

  function coopDerbyUiLines(world, opts={}){
    const y=Number(opts.year);
    let list=world?.coopRoomDerbies||[];
    if(Number.isFinite(y)) list=list.filter(d=>Number(d.year)===y);
    if(opts.activeOnly) list=list.filter(d=>d.status==='active');
    if(opts.resolvedOnly) list=list.filter(d=>d.status==='resolved');
    if(!list.length) return [];
    return list.map(d=>{
      if(d.status==='active'){
        const safeNames=(d.playerNames||[]).map(n=>escapeHtml(n)).join(' vs ');
        const league=escapeHtml(d.leagueLabel||'liga');
        return `Derby sesji: ${safeNames} (${league}) — <strong class="ladder-leader">w tym sezonie</strong> gracie wspólny mecz`;
      }
      if(d.decidedBy==='h2h'){
        const scores=(d.pairs||[]).map(p=>`${p.aName} ${p.aGoals}:${p.bGoals} ${p.bName}`).join(' · ');
        if(d.winnerNames?.length){
          const verb=d.winnerNames.length>1?'wygrali':'wygrał';
          return `Derby sesji: ${d.winnerNames.join(', ')} ${verb}${scores?` — ${scores}`:''}`;
        }
        return `Derby sesji: remis${scores?` — ${scores}`:''}`;
      }
      if(d.winnerNames?.length){
        const verb=d.winnerNames.length>1?'wygrali':'wygrał';
        const placeBits=(d.places||[]).slice(0,4).map(p=>`${p.name} ${p.place}.`).join(' · ');
        return `Derby: ${d.winnerNames.join(', ')} ${verb} — ${d.leagueLabel||'liga'}${placeBits?`: ${placeBits}`:''}`;
      }
      return `Derby (${d.leagueLabel||'liga'}) — bez rozstrzygnięcia`;
    });
  }

  function coopDerbyUiText(world, opts={}){
    return coopDerbyUiLines(world, opts).join('\n');
  }

  // ——— Duet w klubie ——————————————————————————————————————————————
  // Gdy dwóch graczy pokoju gra w tym samym klubie, dzielą minuty (to robi
  // core), ale i nakręcają się nawzajem: część asyst jednego zamienia się w
  // gole drugiego. Liczymy to po sezonie, gdy znane są liczby wszystkich —
  // dzięki temu działa tak samo w hot-seacie i w asynchronicznym online.

  const DUET_LINK_FACTOR=0.35;
  const DUET_GK_FACTOR=0.25;

  function seasonClubNameFor(player, year){
    const rec=seasonRecordForChallengeYear(player, year);
    const name=rec?.club||player?.club?.name||null;
    return name && name!=='Bez klubu' ? String(name) : null;
  }

  /** Stabilny klucz składu duetu — ten sam zestaw id = ta sama era. */
  function duetRosterKey(ids){
    return (ids||[]).map(String).filter(Boolean).slice().sort().join('|');
  }

  /** Numer ery po rzymsku (I–XX) — czysto kosmetyczny. */
  function eraRoman(n){
    const v=Math.max(1,Math.min(20,Math.round(Number(n)||1)));
    const table=[
      [10,'X'],[9,'IX'],[5,'V'],[4,'IV'],[1,'I']
    ];
    let left=v;
    let out='';
    for(const [val,sym] of table){
      while(left>=val){ out+=sym; left-=val; }
    }
    return out||'I';
  }

  function duetEraLabel(streak){
    const n=Math.max(1,Math.round(Number(streak)||1));
    return `Era ${eraRoman(n)}`;
  }

  function resolveCoopClubDuets(world, year, players){
    if(!world) return [];
    const y=Number(year);
    if(!Number.isFinite(y)) return [];
    const existing=(world.coopClubDuets||[]).filter(d=>Number(d.year)===y);
    if(existing.length) return existing;

    const prevByKey=new Map();
    (world.coopClubDuets||[]).forEach(d=>{
      if(Number(d?.year)!==y-1||!d?.club) return;
      prevByKey.set(`${d.club}|${duetRosterKey(d.playerIds)}`, d);
    });

    const groups=new Map();
    (players||[]).forEach(p=>{
      const id=playerChallengeId(p);
      const club=seasonClubNameFor(p,y);
      if(!id||!club) return;
      const rec=seasonRecordForChallengeYear(p,y);
      if(!rec||!(Number(rec.apps)>0)) return;
      if(!groups.has(club)) groups.set(club,[]);
      groups.get(club).push({
        id,
        name:p?.name||'Gracz',
        position:p?.position||'MID',
        apps:Number(rec.apps)||0,
        goals:Number(rec.goals)||0,
        assists:Number(rec.assists)||0,
        cleanSheets:Number(rec.cleanSheets)||0
      });
    });

    const fresh=[];
    for(const [club, members] of groups.entries()){
      const seen=new Set();
      const rows=members.filter(m=>{
        if(seen.has(m.id)) return false;
        seen.add(m.id);
        return true;
      });
      if(rows.length<2) continue;
      const outfield=rows.filter(m=>m.position!=='GK');
      const keepers=rows.filter(m=>m.position==='GK');
      const totalGoals=outfield.reduce((sum,m)=>sum+m.goals,0);
      const totalAssists=outfield.reduce((sum,m)=>sum+m.assists,0);
      // Gole „po podaniu kolegi” tylko gdy na boisku są ≥2 z pola —
      // bramkarz nie dokłada się do puli G/A.
      const linkedGoals=outfield.length>=2
        ? Math.max(0,Math.round(Math.min(totalGoals,totalAssists)*DUET_LINK_FACTOR))
        : 0;
      const keeperCs=keepers.reduce((sum,m)=>sum+m.cleanSheets,0);
      // Czyste konta: GK + ktoś z pola, albo dwóch bramkarzy w jednym klubie.
      const linkedCleanSheets=(keepers.length&&(outfield.length||keepers.length>=2))
        ? Math.max(0,Math.round(keeperCs*DUET_GK_FACTOR))
        : 0;
      const playerIds=rows.map(m=>m.id);
      const prev=prevByKey.get(`${club}|${duetRosterKey(playerIds)}`);
      const eraStreak=prev
        ? Math.max(1,(Number(prev.eraStreak)||1)+1)
        : 1;
      fresh.push({
        year:y,
        club,
        status:'resolved',
        members:rows.map(m=>({id:m.id,name:m.name,position:m.position,goals:m.goals,assists:m.assists,cleanSheets:m.cleanSheets})),
        playerIds,
        playerNames:rows.map(m=>m.name),
        linkedGoals,
        linkedCleanSheets,
        eraStreak
      });
    }

    const keep=(world.coopClubDuets||[]).filter(d=>Number(d.year)===y-1);
    world.coopClubDuets=[...keep,...fresh];
    return fresh;
  }

  /** Premia duetu: chemia z szatnią, punkty kariery i bonus produkcji na kolejny sezon. */
  function applyCoopDuetReward(state, duet, hooks={}){
    if(!state||!duet||duet.status!=='resolved') return false;
    const id=playerChallengeId(state);
    if(!id||!(duet.playerIds||[]).includes(id)) return false;
    if(Number(state.coopDuetClaimedYear)===Number(duet.year)) return false;
    state.coopDuetClaimedYear=Number(duet.year);

    const linkedGoals=Math.max(0,Number(duet.linkedGoals)||0);
    const linkedCleanSheets=Math.max(0,Number(duet.linkedCleanSheets)||0);
    const linked=linkedGoals+linkedCleanSheets;
    const partners=(duet.members||[]).filter(m=>m.id!==id).map(m=>m.name);
    const clampFn=hooks.clamp||clamp;
    const eraStreak=Math.max(1,Math.round(Number(duet.eraStreak)||1));
    const eraPartners=duetRosterKey((duet.playerIds||[]).filter(pid=>pid!==id));

    if(!state.expansions) return false;
    const book=state.expansions.duet&&typeof state.expansions.duet==='object'
      ? state.expansions.duet
      : {seasons:0,linkedGoals:0,linkedCleanSheets:0,lastPartners:[],lastYear:null,bonusUntilYear:null};
    book.seasons=(Number(book.seasons)||0)+1;
    book.linkedGoals=(Number(book.linkedGoals)||0)+linkedGoals;
    book.linkedCleanSheets=(Number(book.linkedCleanSheets)||0)+linkedCleanSheets;
    book.lastLinkedGoals=linkedGoals;
    book.lastLinkedCleanSheets=linkedCleanSheets;
    book.lastPartners=partners;
    book.lastClub=duet.club;
    book.lastYear=Number(duet.year);
    book.bonusUntilYear=Number(duet.year)+1;
    // Era = ciągłość w tym samym klubie z tym samym składem duetu. Bez mocy.
    book.eraClub=duet.club;
    book.eraPartnerIds=eraPartners;
    book.eraStreak=eraStreak;
    book.eraBest=Math.max(Number(book.eraBest)||0, eraStreak);
    state.expansions.duet=book;

    if(state.expansions.chemistry){
      state.expansions.chemistry.captain=clampFn((Number(state.expansions.chemistry.captain)||50)+3,0,100);
    }
    state.score=(Number(state.score)||0)+3+linked;

    const linkBits=[];
    if(linkedGoals) linkBits.push(`${linkedGoals} ${plWord(linkedGoals,'gol','gole','goli')} po podaniu kolegi`);
    if(linkedCleanSheets) linkBits.push(`${linkedCleanSheets} ${plWord(linkedCleanSheets,'wspólne czyste konto','wspólne czyste konta','wspólnych czystych kont')}`);
    const linkText=linkBits.length?linkBits.join(', '):'sezon bez wspólnego dorobku';
    const eraText=duetEraLabel(eraStreak);
    if(typeof hooks.log==='function'){
      hooks.log(
        'DUET W KLUBIE',
        `${duet.club} • ${eraText} • z ${partners.join(', ')||'kolegą z sesji'} • ${linkText} • +${3+linked} pkt kariery, chemia z szatnią w górę`
      );
    }
    if(typeof hooks.media==='function'&&linked>=4){
      hooks.media(`${state.name} i ${partners.join(', ')} — duet sezonu w ${duet.club}`, Number(duet.year));
    }
    if(typeof hooks.media==='function'&&eraStreak>=3){
      hooks.media(
        `${(duet.playerNames||[]).join(' i ')} — ${eraText} w ${duet.club}`,
        Number(duet.year)
      );
    }
    return true;
  }

  function coopDuetUiLines(world, opts={}){
    const y=Number(opts.year);
    let list=world?.coopClubDuets||[];
    if(Number.isFinite(y)) list=list.filter(d=>Number(d.year)===y);
    if(!list.length) return [];
    return list.map(d=>{
      const linked=Math.max(0,Number(d.linkedGoals)||0);
      const cs=Math.max(0,Number(d.linkedCleanSheets)||0);
      const bits=[duetEraLabel(d.eraStreak||1)];
      if(linked) bits.push(`${linked} ${plWord(linked,'gol','gole','goli')} po podaniu kolegi`);
      if(cs) bits.push(`${cs} ${plWord(cs,'wspólne czyste konto','wspólne czyste konta','wspólnych czystych kont')}`);
      if(!linked&&!cs) bits.push('sezon bez wspólnego dorobku');
      return `Duet w ${d.club}: ${(d.playerNames||[]).join(' + ')} — ${bits.join(' • ')}`;
    });
  }

  // ——— Wspólna reprezentacja ——————————————————————————————————————
  // Turnieje graczy z tego samego kraju spinamy w jeden wpis: sumujemy dorobek
  // i nagradzamy wspólny wyjazd. Losowanie eliminacji jest wspólne dla pokoju
  // (patrz coopSharedRoll w core), więc kadra ma jeden los dla wszystkich.

  function nationalRunsInRange(player, fromYear, toYear){
    const hist=player?.nationalTournamentHistory;
    if(!hist||typeof hist!=='object') return [];
    const out=[];
    for(const [kind, byYear] of Object.entries(hist)){
      if(!byYear||typeof byYear!=='object') continue;
      for(const [rawYear, entry] of Object.entries(byYear)){
        const y=Number(rawYear);
        if(!Number.isFinite(y)||y<fromYear||y>toYear) continue;
        if(!entry||!entry.qualified||!entry.result) continue;
        out.push({
          kind,
          year:y,
          teamName:entry.teamName||'?',
          result:String(entry.result||''),
          champion:!!entry.champion,
          goals:Math.max(0,Number(entry.myGoals)||0),
          assists:Math.max(0,Number(entry.myAssists)||0),
          cleanSheets:Math.max(0,Number(entry.myCleanSheets)||0)
        });
      }
    }
    return out;
  }

  function resolveCoopNationalDuets(world, year, players){
    if(!world) return [];
    const y=Number(year);
    if(!Number.isFinite(y)) return [];
    // Sezon klubowy Y → turniej latem Y+1 (np. 2029/30 → Mundial 2030).
    // Przy rozliczeniu na styku sezonów musimy patrzeć też na rok kalendarzowy +1.
    const from=y-2;
    const to=y+1;
    const kept=(world.coopNationalDuets||[]).filter(d=>Number(d.year)>=from);
    const known=new Set(kept.map(d=>d.key));

    const groups=new Map();
    (players||[]).forEach(p=>{
      const id=playerChallengeId(p);
      if(!id) return;
      nationalRunsInRange(p, from, to).forEach(run=>{
        const key=`${run.kind}|${run.year}|${run.teamName}`;
        if(!groups.has(key)){
          groups.set(key,{
            key, kind:run.kind, year:run.year, teamName:run.teamName,
            result:run.result, champion:!!run.champion, status:'resolved', members:[]
          });
        }
        const group=groups.get(key);
        if(run.champion) group.champion=true;
        if(group.members.some(m=>m.id===id)) return;
        group.members.push({
          id, name:p?.name||'Gracz',
          goals:run.goals, assists:run.assists, cleanSheets:run.cleanSheets
        });
      });
    });

    const fresh=[];
    for(const group of groups.values()){
      if(known.has(group.key)||group.members.length<2) continue;
      group.playerIds=group.members.map(m=>m.id);
      group.playerNames=group.members.map(m=>m.name);
      group.goals=group.members.reduce((sum,m)=>sum+m.goals,0);
      group.assists=group.members.reduce((sum,m)=>sum+m.assists,0);
      fresh.push(group);
    }
    world.coopNationalDuets=[...kept,...fresh].slice(-16);
    return fresh;
  }

  function applyCoopNationalDuetReward(state, duet, hooks={}){
    if(!state||!duet||!duet.key) return false;
    const id=playerChallengeId(state);
    if(!id||!(duet.playerIds||[]).includes(id)) return false;
    const claimed=Array.isArray(state.coopNationalDuetKeys)?state.coopNationalDuetKeys:[];
    if(claimed.includes(duet.key)) return false;
    state.coopNationalDuetKeys=[...claimed,duet.key].slice(-16);

    const partners=(duet.members||[]).filter(m=>m.id!==id).map(m=>m.name);
    const bonus=6+Math.round((Number(duet.goals)||0)*2+(Number(duet.assists)||0));
    state.score=(Number(state.score)||0)+bonus;

    let ovrLine='';
    if(duet.champion){
      const granted=tryGrantCoopSeasonOvr(state, duet.year, hooks);
      ovrLine=granted
        ? ` • tytuł razem: OVR ${granted.before} → ${granted.after}`
        : ' • tytuł razem: bez +1 OVR (limit nagród sesji w tym roku)';
    }
    if(typeof hooks.log==='function'){
      hooks.log(
        'WSPÓLNA REPREZENTACJA',
        `${duet.teamName} ${duet.year} (${duet.result}) z ${partners.join(', ')||'kolegą z sesji'} • razem ${duet.goals} G / ${duet.assists} A • +${bonus} pkt kariery${ovrLine}`
      );
    }
    if(typeof hooks.media==='function'){
      hooks.media(`${state.name} i ${partners.join(', ')} razem w kadrze ${duet.teamName} — ${duet.result}`, Number(duet.year));
    }
    return true;
  }

  function coopNationalDuetUiLines(world, opts={}){
    const y=Number(opts.year);
    let list=world?.coopNationalDuets||[];
    if(Number.isFinite(y)) list=list.filter(d=>Number(d.year)>=y-2);
    if(!list.length) return [];
    return list.slice(-4).map(d=>
      `Wspólna kadra ${d.teamName} ${d.year}: ${(d.playerNames||[]).join(' + ')} — ${d.result} • razem ${d.goals||0} G / ${d.assists||0} A`
    );
  }

  // ——— Bieżąca punktacja pokoju ————————————————————————————————————
  // Po każdym sezonie rozdajemy punkty za kategorie, żeby wyścig trwał przez
  // całą sesję, a nie rozstrzygał się dopiero na emeryturze.

  const LADDER_CATEGORIES=[
    {key:'contribution', label:'Dorobek (G+A / czyste konta)'},
    {key:'apps', label:'Mecze'},
    {key:'ovrGain', label:'Przyrost OVR'},
    {key:'trophies', label:'Trofea'},
    {key:'leaguePlace', label:'Miejsce w tabeli', lowerIsBetter:true}
  ];
  const LADDER_WIN_POINTS=2;
  const LADDER_EXTRA_POINTS=2;

  function ladderRowFor(player, year){
    const rec=seasonRecordForChallengeYear(player, year);
    if(!rec) return null;
    const gk=player?.position==='GK';
    const apps=Math.max(0,Number(rec.apps)||0);
    const place=Number(rec.leaguePlace);
    return {
      id:playerChallengeId(player),
      name:player?.name||'Gracz',
      contribution:gk?Math.max(0,Number(rec.cleanSheets)||0):Math.max(0,Number(rec.goals)||0)+Math.max(0,Number(rec.assists)||0),
      apps,
      ovrGain:(Number(rec.ovrAfter)||0)-(Number(rec.ovrBefore)||0),
      trophies:(player?.trophyHistory||[]).filter(t=>Number(t.year)===Number(year)).length,
      leaguePlace:Number.isFinite(place)&&place>0?place:null,
      points:0,
      wonCategories:[]
    };
  }

  function awardLadderCategory(rows, category){
    // Wystarczy jeden gracz z dorobkiem — samotne trofeum czy jedyny awans
    // też jest wygraną kategorii. Zerowy sezon u wszystkich nie daje punktów.
    const eligible=rows.filter(row=>{
      const value=row[category.key];
      if(value==null) return false;
      return category.lowerIsBetter?true:value>0;
    });
    if(!eligible.length) return;
    const best=category.lowerIsBetter
      ? Math.min(...eligible.map(row=>row[category.key]))
      : Math.max(...eligible.map(row=>row[category.key]));
    eligible.filter(row=>row[category.key]===best).forEach(row=>{
      row.points+=LADDER_WIN_POINTS;
      row.wonCategories.push(category.label);
    });
  }

  const SESSION_BADGE_DEFS={
    top_scorer:{label:'Król strzelców sesji'},
    clean_king:{label:'Ściana sesji'},
    iron_man:{label:'Żelazny człowiek'},
    benchwarmer:{label:'Wieczny rezerwowy'},
    challenge_champ:{label:'Łowca celów'},
    derby_king:{label:'Król derbów'},
    season_ace:{label:'As sezonu'},
    timor_mvp:{label:'Mistrz Timoru'},
    draw_hero:{label:'Bohater remisu'},
    media_captain:{label:'Kapitan mediów'}
  };

  function bumpSessionBadge(badgesById, playerId, name, key, year){
    if(!playerId||!SESSION_BADGE_DEFS[key]) return;
    const bag=badgesById[playerId]||{name:name||'Gracz',counts:{},log:[]};
    bag.name=name||bag.name||'Gracz';
    bag.counts=bag.counts&&typeof bag.counts==='object'?bag.counts:{};
    bag.counts[key]=(Number(bag.counts[key])||0)+1;
    bag.log=Array.isArray(bag.log)?bag.log:[];
    bag.log.push({key,year:Number(year),label:SESSION_BADGE_DEFS[key].label});
    bag.log=bag.log.slice(-24);
    badgesById[playerId]=bag;
  }

  function seasonMediaBuzz(player, year){
    const y=Number(year);
    const log=player?.expansions?.mediaLog||[];
    const headlines=log.filter(entry=>Number(entry?.year)===y).length;
    if(headlines>0) return headlines;
    const rec=seasonRecordForChallengeYear(player, y);
    const delta=Number(rec?.recognitionDelta);
    return Number.isFinite(delta)&&delta>0?delta:0;
  }

  function awardSeasonSessionBadges(ladder, year, players, extras={}){
    const badges=ladder.sessionBadges&&typeof ladder.sessionBadges==='object'
      ? ladder.sessionBadges
      : {};
    const y=Number(year);
    const rows=(players||[]).map(p=>{
      const rec=seasonRecordForChallengeYear(p, y);
      if(!rec) return null;
      const id=playerChallengeId(p);
      if(!id) return null;
      const gk=p.position==='GK';
      const timor=(p.seniorNationalCountry||p.representedCountry||rec.nationalTeam)==='Timor Wschodni'
        && (Number(rec.nationalCaps)||0)>0;
      return {
        id,
        name:p.name||'Gracz',
        goals:gk?0:Math.max(0,Number(rec.goals)||0),
        cleanSheets:gk?Math.max(0,Number(rec.cleanSheets)||0):0,
        apps:Math.max(0,Number(rec.apps)||0),
        media:seasonMediaBuzz(p, y),
        timor
      };
    }).filter(Boolean);
    if(rows.length<2){
      ladder.sessionBadges=badges;
      return badges;
    }

    const bestGoals=Math.max(...rows.map(r=>r.goals));
    if(bestGoals>0){
      rows.filter(r=>r.goals===bestGoals).forEach(r=>bumpSessionBadge(badges,r.id,r.name,'top_scorer',y));
    }
    const bestCs=Math.max(...rows.map(r=>r.cleanSheets));
    if(bestCs>0){
      rows.filter(r=>r.cleanSheets===bestCs).forEach(r=>bumpSessionBadge(badges,r.id,r.name,'clean_king',y));
    }
    const bestApps=Math.max(...rows.map(r=>r.apps));
    if(bestApps>0){
      rows.filter(r=>r.apps===bestApps).forEach(r=>bumpSessionBadge(badges,r.id,r.name,'iron_man',y));
    }
    const withApps=rows.filter(r=>r.apps>0);
    if(withApps.length>=2){
      const fewest=Math.min(...withApps.map(r=>r.apps));
      // „Wieczny rezerwowy” tylko gdy ktoś naprawdę odstaje od żelaznego.
      if(fewest<bestApps){
        withApps.filter(r=>r.apps===fewest).forEach(r=>bumpSessionBadge(badges,r.id,r.name,'benchwarmer',y));
      }
    }
    (extras.challenge?.winnerIds||[]).forEach(id=>{
      const row=rows.find(r=>r.id===id);
      bumpSessionBadge(badges,id,row?.name,'challenge_champ',y);
    });
    (extras.derbies||[]).forEach(derby=>{
      const ids=derby.playerIds||[];
      const winners=derby.winnerIds||[];
      if(derby.status==='resolved' && !winners.length && ids.length>=2){
        ids.forEach(id=>{
          const row=rows.find(r=>r.id===id);
          bumpSessionBadge(badges,id,row?.name||derby.playerNames?.[ids.indexOf(id)],'draw_hero',y);
        });
        return;
      }
      winners.forEach(id=>{
        const row=rows.find(r=>r.id===id);
        bumpSessionBadge(badges,id,row?.name,'derby_king',y);
      });
    });
    const bestMedia=Math.max(...rows.map(r=>r.media));
    if(bestMedia>0){
      rows.filter(r=>r.media===bestMedia).forEach(r=>bumpSessionBadge(badges,r.id,r.name,'media_captain',y));
    }
    rows.filter(r=>r.timor).forEach(r=>bumpSessionBadge(badges,r.id,r.name,'timor_mvp',y));
    ladder.sessionBadges=badges;
    return badges;
  }

  /**
   * Dolicza punkty za miniony sezon. Idempotentne przez lastYear — w online
   * liczy to każdy klient z tych samych danych, więc wyniki są zgodne.
   */
  function updateCoopSeasonLadder(world, year, players, extras={}){
    if(!world) return null;
    const y=Number(year);
    if(!Number.isFinite(y)) return null;
    const ladder=world.coopSeasonLadder&&typeof world.coopSeasonLadder==='object'
      ? world.coopSeasonLadder
      : {totals:{},seasons:[],lastYear:null,sessionBadges:{}};
    if(Number(ladder.lastYear)===y){
      world.coopSeasonLadder=ladder;
      return ladder;
    }

    const rows=(players||[]).map(p=>ladderRowFor(p,y)).filter(row=>row&&row.id);
    if(rows.length<2){
      world.coopSeasonLadder=ladder;
      return ladder;
    }

    LADDER_CATEGORIES.forEach(category=>awardLadderCategory(rows,category));

    const challengeWinners=new Set(extras.challenge?.winnerIds||[]);
    const derbyWinners=new Set((extras.derbies||[]).flatMap(d=>d.winnerIds||[]));
    rows.forEach(row=>{
      if(challengeWinners.has(row.id)){
        row.points+=LADDER_EXTRA_POINTS;
        row.wonCategories.push('Cel sezonu');
      }
      if(derbyWinners.has(row.id)){
        row.points+=LADDER_EXTRA_POINTS;
        row.wonCategories.push('Derby');
      }
    });

    const totals=ladder.totals&&typeof ladder.totals==='object'?ladder.totals:{};
    rows.forEach(row=>{
      const entry=totals[row.id]||{name:row.name,points:0,seasons:0,wins:0};
      entry.name=row.name;
      entry.points=(Number(entry.points)||0)+row.points;
      entry.seasons=(Number(entry.seasons)||0)+1;
      totals[row.id]=entry;
    });
    const bestSeasonPoints=Math.max(...rows.map(row=>row.points));
    if(bestSeasonPoints>0){
      rows.filter(row=>row.points===bestSeasonPoints).forEach(row=>{
        totals[row.id].wins=(Number(totals[row.id].wins)||0)+1;
        bumpSessionBadge(
          ladder.sessionBadges&&typeof ladder.sessionBadges==='object'?ladder.sessionBadges:(ladder.sessionBadges={}),
          row.id,
          row.name,
          'season_ace',
          y
        );
      });
    }

    awardSeasonSessionBadges(ladder, y, players, extras);

    ladder.totals=totals;
    ladder.lastYear=y;
    ladder.seasons=[
      ...(Array.isArray(ladder.seasons)?ladder.seasons:[]),
      {year:y,rows:rows.map(row=>({id:row.id,name:row.name,points:row.points,categories:row.wonCategories.slice()}))}
    ].slice(-12);
    world.coopSeasonLadder=ladder;
    return ladder;
  }

  function coopLadderRows(world){
    const totals=world?.coopSeasonLadder?.totals;
    if(!totals||typeof totals!=='object') return [];
    const badges=world?.coopSeasonLadder?.sessionBadges||{};
    return Object.entries(totals).map(([id,entry])=>{
      const bag=badges[id];
      const badgeList=bag?.counts&&typeof bag.counts==='object'
        ? Object.entries(bag.counts)
            .filter(([,n])=>Number(n)>0)
            .map(([key,count])=>({
              key,
              label:SESSION_BADGE_DEFS[key]?.label||key,
              count:Number(count)||0
            }))
            .sort((a,b)=>b.count-a.count||String(a.label).localeCompare(String(b.label),'pl'))
        : [];
      return {
        id,
        name:entry?.name||bag?.name||'Gracz',
        points:Number(entry?.points)||0,
        seasons:Number(entry?.seasons)||0,
        wins:Number(entry?.wins)||0,
        badges:badgeList
      };
    }).sort((a,b)=>b.points-a.points||b.wins-a.wins||String(a.name).localeCompare(String(b.name),'pl'));
  }

  function formatLadderScoreLine(rows, {prefix, plus=false}={}){
    if(!rows?.length) return '';
    const scored=rows.slice().sort((a,b)=>b.points-a.points||String(a.name||'').localeCompare(String(b.name||''),'pl'));
    const best=Number(scored[0]?.points)||0;
    const parts=scored.map(r=>{
      const pts=plus?`+${r.points}`:String(r.points);
      const label=`${escapeHtml(r.name)} ${pts}`;
      return best>0 && Number(r.points)===best
        ?`<strong class="ladder-leader">${label}</strong>`
        :label;
    });
    return `${prefix||''}${parts.join(' · ')}`;
  }

  function coopLadderStandingsHtml(world){
    const totals=coopLadderRows(world);
    if(totals.length<2) return '';
    return formatLadderScoreLine(totals,{prefix:'Tabela sesji: '});
  }

  function coopBadgeSummaryLine(world){
    const rows=coopLadderRows(world).filter(r=>r.badges?.length);
    if(!rows.length) return '';
    const parts=rows.map(r=>{
      const badges=r.badges.slice(0,3).map(b=>b.count>1?`${b.label} ×${b.count}`:b.label).join(', ');
      return `${escapeHtml(r.name)} — ${escapeHtml(badges)}`;
    });
    return `Odznaki sesji: ${parts.join(' · ')}`;
  }

  /* ------------------------------------------------------------------
     PODSUMOWANIE SEZONU W SESJI — DANE ZAMIAST ZDAŃ

     Linie `coopLadderUiLines` sklejały punktację w jedno zdanie
     („Punkty za sezon 2033: A +6 · B +4"), przez co gubiła się
     najciekawsza informacja: ZA CO te punkty poleciały. Kategorie siedzą
     w `ladder.seasons[].rows[].categories` od początku — tu je wyciągamy,
     żeby UI mogło pokazać tabelę, a nie zdanie.
     ------------------------------------------------------------------ */
  function coopLadderTableRows(world, opts={}){
    const empty={rows:[],year:null};
    const ladder=world?.coopSeasonLadder;
    if(!ladder) return empty;
    const totals=coopLadderRows(world);
    if(!totals.length) return empty;
    const y=Number(opts.year);
    const seasons=Array.isArray(ladder.seasons)?ladder.seasons:[];
    const season=seasons.find(s=>Number(s.year)===y)||seasons[seasons.length-1]||null;
    const byId=new Map((season?.rows||[]).map(row=>[row.id,row]));
    const rows=totals.map(entry=>{
      const seasonRow=byId.get(entry.id);
      return {
        id:entry.id,
        name:entry.name,
        totalPoints:entry.points,
        seasonPoints:seasonRow?Number(seasonRow.points)||0:null,
        categories:seasonRow?(seasonRow.categories||[]).slice():[],
        badges:(entry.badges||[]).slice(0,3),
        seasons:entry.seasons,
        wins:entry.wins
      };
    });
    const bestTotal=Math.max(...rows.map(r=>r.totalPoints));
    const seasonValues=rows.map(r=>Number(r.seasonPoints)||0);
    const bestSeason=seasonValues.length?Math.max(...seasonValues):0;
    rows.forEach(row=>{
      row.leader=bestTotal>0&&row.totalPoints===bestTotal;
      row.seasonLeader=bestSeason>0&&Number(row.seasonPoints)===bestSeason;
    });
    return {rows,year:season?Number(season.year):null};
  }

  /* Rozpoznanie rodzaju notatki. Świadomie siedzi obok builderów, które te
     zdania produkują — kto zmieni prefiks, widzi klasyfikator w tym samym
     pliku. Nierozpoznane linie nie znikają: dostają rodzaj `inne`. */
  const COOP_NOTE_RULES=[
    {kind:'cel-nowy',   label:'Cel sesji',      test:/^Cel sesji:\s*/i,            strip:/^Cel sesji:\s*/i,            next:true},
    {kind:'cel',        label:'Cel sezonu',     test:/^Cel sezonu\b/i,             strip:/^Cel sezonu\s*/i},
    {kind:'derby-nowe', label:'Derby sesji',    test:/w (?:następnym|tym) sezonie<\/strong> gracie(?: wspólny)? mecz|w (?:następnym|tym) sezonie gracie(?: wspólny)? mecz/i, strip:/^Derby(?: sesji)?:\s*/i, next:true},
    {kind:'derby',      label:'Derby sesji',    test:/^Derby\b/i,                  strip:/^Derby(?: sesji)?[:\s]\s*/i},
    {kind:'duet',       label:'Duet w klubie',  test:/^Duet w\b/i,                 strip:/^Duet w\s*/i},
    {kind:'kadra',      label:'Wspólna kadra',  test:/^Wspólna kadra\b/i,          strip:/^Wspólna kadra\s*/i},
    {kind:'punkty',     label:'Punktacja',      test:/^(Punkty za sezon|Tabela sesji)\b/i, score:true},
    {kind:'odznaki',    label:'Odznaki sesji',  test:/^Odznaki sesji:\s*/i,        strip:/^Odznaki sesji:\s*/i}
  ];
  function classifyCoopNote(line){
    const text=String(line||'').trim();
    if(!text) return null;
    for(const rule of COOP_NOTE_RULES){
      if(!rule.test.test(text)) continue;
      // Po odcięciu prefiksu zdanie zaczyna się od małej litery („zdobył: …”).
      const stripped=rule.strip?text.replace(rule.strip,'').trim():text;
      return {
        kind:rule.kind,
        label:rule.label,
        next:!!rule.next,
        score:!!rule.score,
        text:rule.strip?stripped.charAt(0).toUpperCase()+stripped.slice(1):stripped
      };
    }
    return {kind:'inne',label:'Sesja',next:false,score:false,text};
  }

  function coopLadderUiLines(world, opts={}){
    const ladder=world?.coopSeasonLadder;
    if(!ladder) return [];
    const y=Number(opts.year);
    const season=(ladder.seasons||[]).find(s=>Number(s.year)===y)
      ||(ladder.seasons||[])[(ladder.seasons||[]).length-1];
    const lines=[];
    if(season?.rows?.length){
      lines.push(formatLadderScoreLine(season.rows,{
        prefix:`Punkty za sezon ${season.year}: `,
        plus:true
      }));
    }
    const standings=coopLadderStandingsHtml(world);
    if(standings) lines.push(standings);
    const badges=coopBadgeSummaryLine(world);
    if(badges) lines.push(badges);
    return lines;
  }

  function pickGazetteLead(players, year){
    const rows=(players||[]).map(p=>{
      const rec=seasonRecordForChallengeYear(p, year);
      if(!rec) return null;
      const gk=p.position==='GK';
      return {
        name:p.name||'Gracz',
        goals:gk?0:Math.max(0,Number(rec.goals)||0),
        assists:gk?0:Math.max(0,Number(rec.assists)||0),
        cleanSheets:gk?Math.max(0,Number(rec.cleanSheets)||0):0,
        apps:Math.max(0,Number(rec.apps)||0),
        place:Number(rec.leaguePlace)||null,
        club:rec.club||p.club?.name||'klub',
        gk
      };
    }).filter(Boolean);
    return rows;
  }

  const COOP_GAZETTE_TITLES=[
    'La Gazzetta dello Coop',
    'Il Corriere della Ławka',
    'Super Expresso',
    'L\'Equipe del Ekipy',
    'Tuttosportello',
    'Piłka Nożna Plus Ultra',
    'Fakt dello Fatto',
    'Marca Sesyjna',
    'Sky Sportello',
    'Transfermarktino',
    'La Repubblica del Remisu',
    'Gazzetta del Timor',
    'Il Messaggero Minutowy',
    'Cartolino Rosso',
    'Panchina News',
    'VAR-iety Show',
    'Goal.comune',
    'Lo Scudetto Sesji',
    'Calcio & Cappuccino',
    'Przegląd Sportivo'
  ];

  const COOP_GAZETTE_KICKERS=[
    'WYDANIE SPECJALNE',
    'PO DERBYCH',
    'TYLKO DLA EKIPY',
    'GORĄCY NUMER',
    'PO MERCATO',
    'NOCNE WYDANIE',
    'BEZ CENZURY',
    'WYŁĄCZNIE DLA EKIPY',
    'PO RZUTACH KARNYCH',
    'EKSTRAKLASA & ESPRESSO',
    'NUMER DERBYJNY',
    'Z REDAKCJI ŁAWKI',
    'PO MUNDALU KUCHENNYM',
    'PILNE Z SZATNI'
  ];

  function pickCoopGazetteTitle(world, year, extras={}){
    const y=Number(year);
    const seedKey=extras.seedKey
      || world?.generationalRivalsSeed
      || world?.coopSeasonLadder?.seed
      || 'local';
    const h=helpersFromSeed(`coopGazetteTitle|${seedKey}|${y}`, extras.helpers)||extras.helpers;
    const prev=world?.coopRoomGazetteLast?.title
      || world?.coopRoomGazetteLast?.brand
      || null;
    const pool=COOP_GAZETTE_TITLES.filter(t=>t!==prev);
    const list=pool.length?pool:COOP_GAZETTE_TITLES.slice();
    if(h?.pick) return h.pick(list);
    // Fallback deterministyczny bez RNG — ten sam indeks u wszystkich klientów.
    let hash=0;
    const key=`${seedKey}|${y}`;
    for(let i=0;i<key.length;i++) hash=((hash<<5)-hash)+key.charCodeAt(i)|0;
    return list[Math.abs(hash)%list.length];
  }

  function pickCoopGazetteKicker(world, year, extras={}){
    const y=Number(year);
    const seedKey=extras.seedKey
      || world?.generationalRivalsSeed
      || world?.coopSeasonLadder?.seed
      || 'local';
    const h=helpersFromSeed(`coopGazetteKicker|${seedKey}|${y}`, extras.helpers)||extras.helpers;
    const prev=world?.coopRoomGazetteLast?.kicker||null;
    let pool=COOP_GAZETTE_KICKERS.filter(k=>k!==prev);
    if(!pool.length) pool=COOP_GAZETTE_KICKERS.slice();
    // Lekki bias kontekstowy — derby w rundzie częściej dają „PO DERBYCH”.
    const hasDerby=(extras.derbies||[]).some(d=>d&&d.status==='resolved');
    if(hasDerby && pool.includes('PO DERBYCH') && h?.rand && h.rand(1,100)<=40){
      return 'PO DERBYCH';
    }
    if(h?.pick) return h.pick(pool);
    let hash=0;
    const key=`kicker|${seedKey}|${y}`;
    for(let i=0;i<key.length;i++) hash=((hash<<5)-hash)+key.charCodeAt(i)|0;
    return pool[Math.abs(hash)%pool.length];
  }

  function pickCoopMatchSpotlight(world, year, players, extras={}){
    const y=Number(year);
    if(!Number.isFinite(y)) return null;

    // 1) Dwumecz derby — prawdziwy wynik H2H ma pierwszeństwo.
    const derbies=(extras.derbies||world?.coopRoomDerbies||[])
      .filter(d=>Number(d.year)===y && d.status==='resolved');
    for(const derby of derbies){
      const pairs=(derby.pairs||[]).filter(p=>p&&Number.isFinite(Number(p.aGoals))&&Number.isFinite(Number(p.bGoals)));
      if(!pairs.length) continue;
      const pair=pairs.slice().sort((a,b)=>{
        const da=Math.abs((Number(a.aGoals)||0)-(Number(a.bGoals)||0));
        const db=Math.abs((Number(b.aGoals)||0)-(Number(b.bGoals)||0));
        return db-da;
      })[0];
      const aG=Number(pair.aGoals)||0;
      const bG=Number(pair.bGoals)||0;
      let verdict='Remis w meczu numeru — obaj zostają w nagłówkach.';
      if(aG>bG) verdict=`${pair.aName} wygrywa mecz numeru.`;
      else if(bG>aG) verdict=`${pair.bName} wygrywa mecz numeru.`;
      return {
        kind:'derby',
        label:'Mecz numeru',
        headline:`${pair.aName} ${aG}:${bG} ${pair.bName}`,
        deck:`Dwumecz • ${derby.leagueLabel||'liga sesji'}`,
        verdict
      };
    }

    // 2) Ta sama liga — starcie klubów kolegów z tabeli.
    const byLeague=new Map();
    (players||[]).forEach(p=>{
      const rec=seasonRecordForChallengeYear(p,y);
      if(!rec||!(Number(rec.apps)>0)) return;
      const key=playerClubLeagueKey({...p,club:p.club||{name:rec.club}});
      // Fallback: klucz z rekordu, gdy klub w state już się zmienił.
      const leagueKey=key||(rec.competition?`REC|${rec.competition}|${rec.country||''}`:null);
      if(!leagueKey) return;
      if(!byLeague.has(leagueKey)) byLeague.set(leagueKey,[]);
      byLeague.get(leagueKey).push({
        id:playerChallengeId(p),
        name:p.name||'Gracz',
        club:rec.club||p.club?.name||'klub',
        place:Number(rec.leaguePlace)||99,
        label:playerClubLeagueLabel({...p,club:p.club||{name:rec.club,leagueName:rec.competition}})
      });
    });
    let bestLeague=null;
    byLeague.forEach(group=>{
      if(group.length<2) return;
      if(!bestLeague || group.length>bestLeague.length) bestLeague=group;
    });
    if(bestLeague?.length>=2){
      const ranked=bestLeague.slice().sort((a,b)=>a.place-b.place||String(a.name).localeCompare(String(b.name),'pl'));
      // Mecz numeru ma sens głównie jako starcie rywali, nie duet w jednym klubie.
      const rivals=[];
      for(let i=0;i<ranked.length;i++){
        for(let j=i+1;j<ranked.length;j++){
          if(ranked[i].club!==ranked[j].club) rivals.push([ranked[i],ranked[j]]);
        }
      }
      if(!rivals.length){
        // zostaw national / brak — ten sam klub to duet, nie mecz numeru
      }else{
      const seedKey=extras.seedKey||world?.generationalRivalsSeed||'local';
      const h=helpersFromSeed(`coopSpotlight|${seedKey}|${y}`, extras.helpers)||extras.helpers;
      const pair=h?.pick?h.pick(rivals):rivals[0];
      const left=pair[0];
      const right=pair[1];
      const leftWins=left.place<right.place;
      const draw=left.place===right.place;
      return {
        kind:'league',
        label:'Mecz numeru',
        headline:`${left.club} (${left.name}) vs ${right.club} (${right.name})`,
        deck:`${left.label||'Wspólna liga'} • ${left.place}. vs ${right.place}.`,
        verdict:draw
          ?'Remis w tabeli — mecz numeru bez wygranego.'
          :(leftWins
            ?`${left.name} wygrywa starcie sesji miejscem w tabeli.`
            :`${right.name} wygrywa starcie sesji miejscem w tabeli.`)
      };
      }
    }

    // 3) Wspólna kadra — derby szatni reprezentacji.
    const byNation=new Map();
    (players||[]).forEach(p=>{
      const rec=seasonRecordForChallengeYear(p,y);
      const caps=Number(rec?.nationalCaps)||0;
      const team=rec?.nationalTeam||p.seniorNationalCountry||p.representedCountry||null;
      if(!team||caps<=0) return;
      if(!byNation.has(team)) byNation.set(team,[]);
      byNation.get(team).push({
        name:p.name||'Gracz',
        caps,
        goals:Number(rec?.nationalGoals)||0
      });
    });
    let nationGroup=null;
    byNation.forEach(group=>{
      if(group.length<2) return;
      if(!nationGroup || group.length>nationGroup.length) nationGroup=group;
    });
    if(nationGroup?.length>=2){
      const ranked=nationGroup.slice().sort((a,b)=>b.caps-a.caps||b.goals-a.goals);
      const names=ranked.map(r=>r.name).join(' i ');
      const team=[...byNation.entries()].find(([,g])=>g===nationGroup)?.[0]||'kadrze';
      return {
        kind:'national',
        label:'Mecz numeru',
        headline:`Derby szatni: ${names}`,
        deck:`Wspólna kadra • ${team}`,
        verdict:`${ranked[0].name} wychodzi na prowadzenie w minutach reprezentacyjnych (${ranked[0].caps} ${plWord(ranked[0].caps,'mecz','mecze','meczów')}).`
      };
    }
    return null;
  }

  function archiveCoopGazetteIssue(world, gazette){
    if(!world||!gazette||!Number.isFinite(Number(gazette.year))) return;
    const archive=Array.isArray(world.coopGazetteArchive)?world.coopGazetteArchive:[];
    if(archive.some(entry=>Number(entry?.year)===Number(gazette.year))){
      world.coopGazetteArchive=archive;
      return;
    }
    archive.push({
      year:Number(gazette.year),
      title:gazette.title||null,
      kicker:gazette.kicker||null,
      lead:gazette.lead||null,
      spotlight:gazette.spotlight||null
    });
    world.coopGazetteArchive=archive.slice(-10);
  }

  /**
   * Tabloid pokoju — same kolorowe fakty, bez powtórek celu/derby/duetów
   * (te lecą osobno w notatkach sezonu).
   */
  function buildCoopRoomGazette(world, year, players, extras={}){
    if(!world||typeof world!=='object') return null;
    const y=Number(year);
    if(!Number.isFinite(y)) return null;
    if(
      world.coopRoomGazette &&
      Number(world.coopRoomGazette.year)===y &&
      Array.isArray(world.coopRoomGazette.items)
    ){
      return world.coopRoomGazette;
    }

    const title=pickCoopGazetteTitle(world, y, extras);
    const kicker=pickCoopGazetteKicker(world, y, extras);
    const spotlight=pickCoopMatchSpotlight(world, y, players, extras);
    const items=[];
    const stats=pickGazetteLead(players, y);
    let lead=null;

    if(stats.length>=2){
      const scorers=stats.filter(r=>!r.gk && r.goals>0).sort((a,b)=>b.goals-a.goals||b.assists-a.assists);
      if(scorers[0]){
        lead={
          kind:'scorer',
          title:`${scorers[0].name} królem strzelców sesji`,
          deck:`${scorers[0].goals} G • ${scorers[0].club}`
        };
      }
      const walls=stats.filter(r=>r.gk && r.cleanSheets>0).sort((a,b)=>b.cleanSheets-a.cleanSheets);
      if(walls[0]){
        items.push({
          kind:'keeper',
          label:'Ściana',
          text:`${walls[0].name} — ${walls[0].cleanSheets} czystych kont`
        });
      }
      const iron=stats.slice().sort((a,b)=>b.apps-a.apps)[0];
      const soft=stats.filter(r=>r.apps>0).sort((a,b)=>a.apps-b.apps)[0];
      if(iron?.apps){
        items.push({
          kind:'iron',
          label:'Żelazny',
          text:`${iron.name} — ${iron.apps} ${plWord(iron.apps,'mecz','mecze','meczów')}`
        });
      }
      if(soft && iron && soft.name!==iron.name && soft.apps<iron.apps){
        items.push({
          kind:'bench',
          label:'Ławka',
          text:`${soft.name} — tylko ${soft.apps} ${plWord(soft.apps,'mecz','mecze','meczów')}`
        });
      }
    }

    const seasonRows=world.coopSeasonLadder?.seasons?.find(s=>Number(s.year)===y)?.rows||[];
    if(seasonRows.length){
      const best=Math.max(...seasonRows.map(r=>Number(r.points)||0));
      const leaders=seasonRows.filter(r=>(Number(r.points)||0)===best && best>0);
      if(leaders.length){
        const names=leaders.map(r=>r.name).join(', ');
        const ladderItem={
          kind:'ladder',
          label:'As drabinki',
          text:`${names} (+${best} pkt)`
        };
        if(!lead){
          lead={
            kind:'ladder',
            title:`As sezonu: ${names}`,
            deck:`+${best} pkt w drabince sesji`
          };
        }else{
          items.unshift(ladderItem);
        }
      }
    }

    // Era ≥ II — smaczek numeru, bez powtórki nagród duetu.
    const eraDuets=(world.coopClubDuets||[])
      .filter(d=>Number(d?.year)===y && (Number(d.eraStreak)||0)>=2)
      .slice()
      .sort((a,b)=>(Number(b.eraStreak)||0)-(Number(a.eraStreak)||0));
    if(eraDuets[0]){
      const d=eraDuets[0];
      items.push({
        kind:'era',
        label:'Era klubu',
        text:`${(d.playerNames||[]).join(' + ')} — ${duetEraLabel(d.eraStreak)} w ${d.club}`
      });
    }

    // Fallback, gdy brak statystyk — krótki lead z extras (bez pełnego dumpa).
    if(!lead && extras.challenge?.winnerNames?.length){
      lead={
        kind:'challenge',
        title:`${extras.challenge.winnerNames.join(', ')} domyka cel sezonu`,
        deck:String(extras.challenge.label||'')
      };
    }
    if(!lead && spotlight?.headline){
      lead={
        kind:'spotlight',
        title:spotlight.headline,
        deck:spotlight.deck||spotlight.verdict||''
      };
    }

    const seen=new Set();
    const uniqueItems=[];
    items.forEach(item=>{
      const key=`${item.kind}|${item.text}`;
      if(seen.has(key)) return;
      seen.add(key);
      uniqueItems.push(item);
    });

    const gazette={
      year:y,
      title,
      kicker,
      spotlight:spotlight||null,
      lead:lead||null,
      items:uniqueItems.slice(0,4),
      // Kompatybilność ze starym formatem / testami.
      headlines:[
        spotlight?`${spotlight.label}: ${spotlight.headline}`:null,
        lead?`${lead.title}${lead.deck?` — ${lead.deck}`:''}`:null,
        ...uniqueItems.map(i=>`${i.label}: ${i.text}`)
      ].filter(Boolean).slice(0,6)
    };
    world.coopRoomGazette=gazette;
    world.coopRoomGazetteLast=gazette;
    archiveCoopGazetteIssue(world, gazette);
    return gazette;
  }

  function coopGazetteUiLines(world, opts={}){
    const gazette=world?.coopRoomGazette
      || (opts.allowLast ? world?.coopRoomGazetteLast : null);
    if(!gazette) return [];
    if(opts.year!=null && Number(gazette.year)!==Number(opts.year)) return [];
    const lines=[];
    if(gazette.lead?.title){
      lines.push(gazette.lead.title+(gazette.lead.deck?` — ${gazette.lead.deck}`:''));
    }
    (gazette.items||[]).forEach(item=>{
      if(item?.text) lines.push(`${item.label||'Fakt'}: ${item.text}`);
    });
    if(!lines.length && gazette.headlines?.length){
      return gazette.headlines.slice();
    }
    return lines;
  }

  function coopGazetteHtml(world, opts={}){
    const gazette=world?.coopRoomGazette
      || (opts.allowLast ? world?.coopRoomGazetteLast : null);
    if(!gazette) return '';
    if(opts.year!=null && Number(gazette.year)!==Number(opts.year)) return '';
    const brand=gazette.title||gazette.brand||'La Gazzetta dello Coop';
    const kicker=gazette.kicker||null;
    if(!gazette.lead && !(gazette.items||[]).length && !gazette.spotlight){
      // Stary zapis: tylko headlines[]
      if(!gazette.headlines?.length) return '';
      const legacyLead=gazette.headlines[0];
      const legacyRest=gazette.headlines.slice(1,4);
      return renderCoopGazetteCard(gazette.year, {
        title:String(legacyLead).replace(/^•\s*/,''),
        deck:''
      }, legacyRest.map(h=>({label:'Fakt',text:String(h).replace(/^•\s*/,'')})), brand, kicker, null);
    }
    return renderCoopGazetteCard(
      gazette.year,
      gazette.lead,
      gazette.items||[],
      brand,
      kicker,
      gazette.spotlight||null
    );
  }

  function renderCoopGazetteCard(year, lead, items, brand='La Gazzetta dello Coop', kicker=null, spotlight=null){
    if(!lead && !(items||[]).length && !spotlight) return '';
    const y=Number(year);
    const edition=Number.isFinite(y)
      ?`Sezon ${y}/${String(y+1).slice(-2)}`
      :'Wydanie specjalne';
    const paper=String(brand||'La Gazzetta dello Coop');
    const ribbon=kicker?`<div class="coop-gazette-kicker">${escapeHtml(kicker)}</div>`:'';
    const spotlightHtml=spotlight?.headline
      ?`<section class="coop-gazette-spotlight">
          <div class="coop-gazette-spotlight-label">${escapeHtml(spotlight.label||'Mecz numeru')}</div>
          <h5 class="coop-gazette-spotlight-title">${escapeHtml(spotlight.headline)}</h5>
          ${spotlight.deck?`<p class="coop-gazette-spotlight-deck">${escapeHtml(spotlight.deck)}</p>`:''}
          ${spotlight.verdict?`<p class="coop-gazette-spotlight-verdict">${escapeHtml(spotlight.verdict)}</p>`:''}
        </section>`
      :'';
    const leadHtml=lead?.title
      ?`<h4 class="coop-gazette-lead">${escapeHtml(lead.title)}</h4>${
          lead.deck?`<p class="coop-gazette-deck">${escapeHtml(lead.deck)}</p>`:''
        }`
      :'';
    const list=(items||[]).filter(i=>i&&i.text).slice(0,4);
    const itemsHtml=list.length
      ?`<section class="coop-gazette-briefs">
          <h6 class="coop-gazette-briefs-head">W skrócie</h6>
          <ul class="coop-gazette-items">${list.map(item=>
            `<li><span class="coop-gazette-tag">${escapeHtml(item.label||'Fakt')}</span><span class="coop-gazette-item-text">${escapeHtml(item.text)}</span></li>`
          ).join('')}</ul>
        </section>`
      :'';
    // Kolejność jak na pierwszej stronie gazety: winieta, główny tytuł,
    // dopiero potem ramka „meczu numeru" i skróty. Wcześniej spotlight stał
    // nad leadem i czytało się najpierw historię poboczną.
    return `<aside class="coop-gazette" aria-label="${escapeHtml(paper)}">
      <header class="coop-gazette-masthead">
        <div class="coop-gazette-brand">${escapeHtml(paper)}</div>
        <div class="coop-gazette-edition">${escapeHtml(edition)}</div>
      </header>
      ${ribbon}
      ${leadHtml}
      ${spotlightHtml}
      ${itemsHtml}
    </aside>`;
  }

  /** Epilog sesji — 6–8 zdań z badge’y, leadów, derbów i meczów numeru. */
  function buildCoopSessionEpilogue(world, players){
    if(!world||typeof world!=='object') return null;
    if(Array.isArray(world.coopSessionEpilogue?.lines) && world.coopSessionEpilogue.lines.length){
      return world.coopSessionEpilogue;
    }
    const roster=(players||[]).filter(p=>p&&(p.name||p.retired));
    const lines=[];
    const n=Math.max(2, roster.length);
    lines.push(`Tak kończy się ta sesja — ${n} ${plWord(n,'kariera','kariery','karier')}, wspólna Gazzetta i bilans, którego nie da się wymazać z osi czasu.`);

    const ladderRows=coopLadderRows(world);
    if(ladderRows.length>=2 && ladderRows[0].points>0){
      const lead=ladderRows[0];
      const chase=ladderRows[1];
      lines.push(`${lead.name} zamyka drabinkę z ${lead.points} pkt${lead.wins?` i ${lead.wins} ${lead.wins===1?'wygranym sezonem':'wygranymi sezonami'}`:''} — ${chase.name} zostaje w pościgu z ${chase.points}.`);
    }

    const badgeStars=ladderRows
      .flatMap(row=>(row.badges||[]).map(b=>({name:row.name,label:b.label,count:b.count,key:b.key})))
      .sort((a,b)=>b.count-a.count||String(a.label).localeCompare(String(b.label),'pl'));
    if(badgeStars[0]){
      const top=badgeStars[0];
      lines.push(`Gablota odznak: ${top.name} zbiera „${top.label}”${top.count>1?` ×${top.count}`:''}${badgeStars[1]?`, a ${badgeStars[1].name} dogania „${badgeStars[1].label}”`:''}.`);
    }

    const archive=Array.isArray(world.coopGazetteArchive)?world.coopGazetteArchive:[];
    const spotlights=archive.map(e=>e?.spotlight).filter(s=>s?.headline);
    if(spotlights.length){
      const last=spotlights[spotlights.length-1];
      lines.push(`Mecz numeru sezonu: ${last.headline}${last.verdict?` — ${last.verdict}`:''}`);
      if(spotlights.length>=2){
        lines.push(`W archiwum Gazzett’y zostało ${spotlights.length} ${plWord(spotlights.length,'mecz numeru','mecze numeru','meczów numeru')} — redakcja nie odpuszczała żadnej kolejki derbowej.`);
      }
    }else{
      const leads=archive.map(e=>e?.lead?.title).filter(Boolean);
      if(leads.length){
        lines.push(`Okładki sesji pamiętają m.in.: ${leads.slice(-2).join(' • ')}.`);
      }
    }

    const derbies=(world.coopRoomDerbies||[]).filter(d=>d.status==='resolved');
    if(derbies.length){
      const wins=derbies.filter(d=>(d.winnerNames||[]).length).length;
      const draws=derbies.length-wins;
      lines.push(`Derby sesji: ${derbies.length} rozstrzygnięć${wins?`, ${wins} ze zwycięzcą`:''}${draws?`, ${draws} remisów`:''}.`);
    }

    const timor=badgeStars.find(b=>b.key==='timor_mvp');
    if(timor){
      lines.push(`A Timor Wschodni? ${timor.name} broni tytułu Mistrza Timoru${timor.count>1?` ×${timor.count}`:''} — redakcja kiwa głową z szacunkiem.`);
    }

    const challengeLast=world.coopSeasonChallengeLast;
    if(challengeLast?.winnerNames?.length){
      lines.push(`Ostatni cel sezonu padł łupem: ${challengeLast.winnerNames.join(', ')}.`);
    }

    if(lines.length<6){
      lines.push('Jedni brali punkty, inni cytaty — wszyscy zostawili ślad w numerze.');
    }
    if(lines.length<7){
      lines.push('Rewanż? Ta sama ekipa, nowy los, stare urazy.');
    }
    lines.push('Koniec wydania. Do zobaczenia w kolejnej Gazzecie dello Coop.');

    const epilogue={lines:lines.slice(0,8)};
    world.coopSessionEpilogue=epilogue;
    return epilogue;
  }

  function coopSessionEpilogueHtml(world, players){
    const epilogue=buildCoopSessionEpilogue(world, players);
    if(!epilogue?.lines?.length) return '';
    return `<div class="coop-session-epilogue">
      <div class="eyebrow">EPILOG SESJI • DO DISCORDA</div>
      <ol class="coop-epilogue-lines">${epilogue.lines.map(line=>`<li>${escapeHtml(line)}</li>`).join('')}</ol>
    </div>`;
  }

  function createDefault(helpers, seed={}){
    const position=seed.position||'MID';
    const roleList=ROLES[position]||ROLES.MID;
    const role=seed.tacticalRole||roleList[Math.floor(Math.random()*roleList.length)].id;
    return {
      tacticalRole:role,
      chemistry:{coach:helpers.rand(40,70), captain:helpers.rand(35,65), rival:helpers.rand(30,60)},
      agent:{
        name:helpers.pick(AGENT_NAMES),
        loyalty:helpers.rand(40,70),
        cutPct:helpers.rand(5,12),
        marketBias:helpers.rand(-1,2)
      },
      lifestyle:{cashExtra:0, assets:0, stress:helpers.rand(10,35), lastInvestment:null},
      academy:{active:false, seasonsLeft:0, graduated:false},
      youthNT:{tier:null, caps:0, goals:0, lastCallYear:null, olyCaps:0},
      loan:null,
      winterUsedYear:null,
      mediaLog:[],
      coachCareer:null,
      asyncCoopCode:null,
      pendingLifestyle:false,
      pendingYouthNT:null,
      rehabTempo:null,
      contractYears:3
    };
  }

  function ensure(state, helpers){
    if(!state) return state;
    if(!state.expansions) state.expansions=createDefault(helpers,{position:state.position});
    const e=state.expansions;
    if(!e.chemistry) e.chemistry={coach:50,captain:50,rival:50};
    if(!e.agent) e.agent={name:helpers.pick(AGENT_NAMES),loyalty:50,cutPct:8,marketBias:0};
    if(!e.lifestyle) e.lifestyle={cashExtra:0,assets:0,stress:20,lastInvestment:null};
    // Stare zapisy: rywal pokolenia / konkurenci rocznika — kasujemy bez migracji.
    delete e.nemesis;
    delete e.rivals;
    if(state.leagueWorld){
      delete state.leagueWorld.generationalRivals;
      delete state.leagueWorld.generationalRivalsTickedYear;
    }
    if(!e.academy) e.academy={active:false,seasonsLeft:0,graduated:false};
    if(!e.youthNT) e.youthNT={tier:null,caps:0,goals:0,lastCallYear:null,olyCaps:0};
    if(!Array.isArray(e.mediaLog)) e.mediaLog=[];
    if(!e.tacticalRole) e.tacticalRole=defaultRole(state.position);
    if(!Number.isFinite(e.contractYears)) e.contractYears=3;
    return state;
  }

  function activateAcademy(state, club){
    const e=state.expansions;
    if(!e||e.academy.graduated) return;
    const juniorish=/junior|akademia|rezerw/i.test(String(state.status||''));
    const young=state.age<=18;
    if((juniorish||young) && !e.academy.active){
      e.academy.active=true;
      e.academy.seasonsLeft=state.age<=16?2:1;
    }
  }

  /** Zgrany duet z pokoju procentuje w kolejnym sezonie — patrz applyCoopDuetReward. */
  function duetProductionBonus(state){
    const until=Number(state?.expansions?.duet?.bonusUntilYear);
    if(!Number.isFinite(until)||Number(state?.seasonYear)>until) return null;
    return {g:1.04, a:1.08, cs:1.03};
  }

  function productionMods(state){
    // Soft-gate per składowa: flaga off → mnożnik neutralny (1), nie „ukryty” wpływ.
    const featOn=(id)=>{
      const F=window.PPS?.features;
      if(!F?.isEnabled) return true;
      return !!F.isEnabled(id);
    };
    const r=featOn('tactical_roles')
      ? roleDef(state)
      : {g:1,a:1,apps:1,cs:1,label:''};
    let chemMul=1;
    let appsChem=1;
    if(featOn('chemistry')){
      const chem=state.expansions?.chemistry||{};
      const coach=(chem.coach||50)/100;
      const captain=(chem.captain||50)/100;
      chemMul=0.92+coach*0.08+captain*0.04;
      appsChem=0.96+(chem.coach||50)/500;
    }
    const academyMul=(featOn('academy') && state.expansions?.academy?.active)?0.72:1;
    const duet=duetProductionBonus(state);
    return {
      g:r.g*chemMul*(duet?.g||1),
      a:r.a*chemMul*(duet?.a||1),
      apps:r.apps*academyMul*appsChem,
      cs:r.cs*(duet?.cs||1),
      label:r.label
    };
  }

  function applyProductionMods(production, state){
    const m=productionMods(state);
    if(!production) return production;
    if(state.position!=='GK'){
      production.goals=Math.max(0,Math.round((production.goals||0)*m.g));
      production.assists=Math.max(0,Math.round((production.assists||0)*m.a));
    } else {
      production.cleanSheets=Math.max(0,Math.round((production.cleanSheets||0)*m.cs));
      // Rola nie może jednocześnie mocno pompować CS i dzielić straconych
      // pełnym mnożnikiem — to był darmowy double buff shot stoppera.
      const concededScale=Math.max(0.90,1+(m.cs-1)*0.45);
      production.goalsConceded=Math.max(0,Math.round((production.goalsConceded||0)/concededScale));
    }
    return production;
  }

  function scaleApps(apps, state){
    const m=productionMods(state);
    return Math.max(0,Math.floor(apps*m.apps));
  }

  function tickChemistry(state, helpers){
    const c=state.expansions.chemistry;
    const drift=()=>helpers.rand(-6,6);
    c.coach=clamp(c.coach+drift()+(state.professionalism>70?2:0)+(state.boost>5?1:-1),0,100);
    c.captain=clamp(c.captain+drift()+(state.loyalty>8?3:0),0,100);
    c.rival=clamp(c.rival+drift()+(state.status==='Gwiazda zespołu'?-4:2),0,100);
    if(c.coach<25) state.boost=Math.max(-8,(state.boost||0)-2);
    else if(c.coach>75) state.boost=(state.boost||0)+1;
    if(c.captain>80) state.loyalty=clamp((state.loyalty||0)+1,0,15);
  }

  function pushMedia(state, headline, year){
    const log=state.expansions.mediaLog;
    log.unshift({year:year||state.seasonYear, text:headline});
    if(log.length>40) log.length=40;
  }

  function seasonMediaHeadline(state, performance, helpers){
    const club=state.club?.name||'klub';
    if(performance>=55){
      pushMedia(state, `${state.name} bohaterem sezonu w ${club}`, state.seasonYear);
    } else if(performance<22 && (state.season?.apps||0)>5){
      pushMedia(state, `Krytyka formy: ${state.name} pod lupą mediów`, state.seasonYear);
    } else if(helpers.rand(1,100)<=22){
      const bits=[
        `Transferowe spekulacje wokół ${state.name}`,
        `${state.name} i ${state.expansions.agent.name} milczą o przyszłości`,
        `Szatnia ${club}: chemia sezonu pod lupą`,
        `${state.name} porównany do rówieśników z ligi`
      ];
      pushMedia(state, helpers.pick(bits), state.seasonYear);
    }
  }

  function tickAcademy(state, helpers){
    const a=state.expansions.academy;
    if(!a.active) return null;
    a.seasonsLeft=Math.max(0,(a.seasonsLeft||0)-1);
    if(a.seasonsLeft<=0 || state.age>=19){
      a.active=false;
      a.graduated=true;
      if(/junior|akademia|rezerw/i.test(String(state.status||''))) state.status='Rezerwowy';
      state.overall=Math.min(99,state.overall+helpers.rand(1,2));
      pushMedia(state, `Debiut seniorski: ${state.name} wychodzi z akademii`, state.seasonYear);
      return '🎓 Kończysz etap akademii — oficjalny debiut w seniorach.';
    }
    state.professionalism=clamp(state.professionalism+1,0,100);
    return '🎓 Sezon akademicki: mniej minut, szybszy rozwój.';
  }

  function tickLifestyleMoney(state){
    const L=state.expansions?.lifestyle;
    if(!L) return;
    const salary=Number(state.contractAnnualPln)||0;
    const F=window.PPS?.features;
    const agentOn=!F?.isEnabled||F.isEnabled('agent_market');
    const cut=agentOn?Math.round(salary*((state.expansions.agent?.cutPct||8)/100)):0;
    L.cashExtra=(L.cashExtra||0)+Math.max(0,Math.round(salary*0.08)-cut)+Math.round((L.assets||0)*0.02);
    state.careerEarningsPln=(state.careerEarningsPln||0)+Math.max(0,Math.round((L.assets||0)*0.01));
  }

  function afterSeasonSystems(state, performance, helpers){
    ensure(state, helpers);
    const featOn=(id)=>{
      const F=window.PPS?.features;
      if(!F?.isEnabled) return true;
      return !!F.isEnabled(id);
    };
    if(featOn('chemistry')) tickChemistry(state, helpers);
    const academyNote=featOn('academy')?tickAcademy(state, helpers):'';
    if(featOn('media_legend_panels')) seasonMediaHeadline(state, performance, helpers);
    if(featOn('lifestyle')) tickLifestyleMoney(state);
    if(featOn('agent_market') && state.expansions?.agent){
      const ag=state.expansions.agent;
      ag.loyalty=clamp(ag.loyalty+helpers.rand(-3,4)+(state.marketBonus?2:0),0,100);
    }
    state.expansions.pendingLifestyle = featOn('lifestyle')
      && state.age>=20 && helpers.rand(1,100)<=28 && (state.age%2===0);
    return academyNote||'';
  }

  function chemistryBoost(state){
    const c=state.expansions?.chemistry||{};
    let b=0;
    if((c.coach||50)>=70) b+=3;
    if((c.coach||50)<=25) b-=4;
    if((c.captain||50)>=75) b+=2;
    if((c.rival||50)<=20) b-=2;
    return b;
  }

  function agentExtraOfferSlots(state){
    const ag=state.expansions?.agent;
    if(!ag) return 0;
    let n=0;
    if(ag.loyalty>=75) n+=1;
    if(ag.marketBias>=2) n+=1;
    if((state.extraMarketOffer)) n+=0; // Piekarski handled elsewhere
    return n;
  }

  function agentMarketTierBias(state){
    return Number(state.expansions?.agent?.marketBias)||0;
  }

  function applyAgentCut(annualPln, state){
    const cut=Number(state.expansions?.agent?.cutPct)||0;
    if(!annualPln||annualPln<=0||cut<=0) return annualPln;
    return Math.max(0, Math.round(annualPln*(1-cut/100)));
  }

  function loanCandidates(state, helpers, ctx){
    const parent=state.club;
    if(!parent||parent.noClub) return [];
    const out=[];
    const polish=typeof ctx.seniorClubs==='function'?ctx.seniorClubs():[];
    const lowerTier=Math.max(1,(parent.tier||1)-1);
    const sameTier=polish.filter(c=>c.tier===parent.tier&&c.name!==parent.name);
    const lower=polish.filter(c=>c.tier===lowerTier&&c.name!==parent.name);
    if(lower.length) out.push({club:helpers.pick(lower), tag:'niższy szczebel', buyOption:helpers.rand(1,100)<=35});
    if(sameTier.length) out.push({club:helpers.pick(sameTier), tag:'ten sam poziom', buyOption:helpers.rand(1,100)<=20});
    const foreign=(ctx.foreignClubs||[]).filter(c=>c.foreignTier>=Math.min(8,(parent.foreignTier||4)+1)&&c.name!==parent.name);
    if(foreign.length && state.overall>=48) out.push({club:helpers.pick(foreign), tag:'zagranica', buyOption:helpers.rand(1,100)<=25});
    return out.slice(0,3);
  }

  /** Soft-gate względem kernela — bez PPS.features zachowanie jak pełny mod. */
  function featOn(id){
    const F=window.PPS?.features;
    if(!F?.isEnabled) return true;
    return !!F.isEnabled(id);
  }

  function startLoan(state, club, opts, helpers){
    // Zagnieżdżone wypożyczenie nadpisywałoby parenta w loanReturn.
    if(state.loanReturn || state.expansions?.loan){
      helpers.log?.('Już jesteś na wypożyczeniu.','Nie można wziąć kolejnego równolegle.');
      return false;
    }
    if(!state.expansions) return false;
    const parent={...state.club};
    const parentLoyalty=state.loyalty;
    state.loanReturn={...parent,_loyalty:parentLoyalty};
    state.club={...club};
    state.loyalty=0;
    if(state.clubHistory[state.clubHistory.length-1]!==club.name){
      state.clubHistory.push(club.name);
      state.clubsPlayed=(state.clubsPlayed||0)+1;
    }
    state.status='Wypożyczony';
    state.boost=(state.boost||0)+8;
    state.expansions.loan={
      parentName:parent.name,
      seasonsLeft:opts.seasons||1,
      buyOption:!!opts.buyOption,
      buyFee:opts.buyFee||Math.round((state.overall||50)*80000)
    };
    helpers.log(`WYPOŻYCZENIE: ${parent.name} → ${club.name}`, `${opts.tag||'loan'} • ${opts.seasons||1} sezon${opts.buyOption?' • opcja wykupu':''}`);
    return true;
  }

  // true = core NIE woła returnFromLoan (loan trwa dalej albo wykup)
  function resolveLoanEnd(state, helpers, moveClub){
    const loan=state.expansions?.loan;
    if(!state.loanReturn) return false;
    if(loan) loan.seasonsLeft=Math.max(0,(loan.seasonsLeft||1)-1);
    if(loan && loan.seasonsLeft>0){
      helpers.log('Wypożyczenie trwa dalej.', `Zostajesz w ${state.club.name} na kolejny sezon wypożyczenia.`);
      return true;
    }
    if(loan?.buyOption && helpers.rand(1,100)<=40){
      const destName=state.club?.name||'klub';
      state.loanReturn=null;
      if(state.expansions) state.expansions.loan=null;
      state.status='Po wykupie z wypożyczenia';
      state.boost=0;
      // Bez moveClub — jesteśmy już w klubie wypożyczenia; TRANSFER X→X był mylący.
      if(typeof helpers.onLoanBuyout==='function') helpers.onLoanBuyout(state.club);
      helpers.log(`Wykup z wypożyczenia: zostajesz w ${destName}.`, loan.buyFee?`Opcja wykupu wykorzystana.`:'Klub korzysta z opcji wykupu.');
      pushMedia(state, `${state.name} wykupiony po wypożyczeniu przez ${destName}`, state.seasonYear);
      return true;
    }
    return false; // core returnFromLoan
  }

  function shouldOfferWinter(state){
    if(!state?.club||state.retired||state.club.noClub) return false;
    // Już na wypożyczeniu — żadnej drugiej zimówki (nadpisałaby parenta).
    if(state.loanReturn || state.expansions?.loan) return false;
    if(state.expansions?.winterUsedYear===state.seasonYear) return false;
    if(state.expansions?.academy?.active) return false;
    if(state.age>=39) return false;
    // „Wypożyczony” nie jest tu sygnałem — to blokuje warunek wyżej.
    const lowStatus=/rezerw|junior/i.test(String(state.status||''));
    return lowStatus || (state.lowAppsStreak||0)>=1 || state.age<=21;
  }

  function winterDecision(state, helpers, ctx){
    if(!state?.expansions) return null;
    state.expansions.winterUsedYear=state.seasonYear;
    const chemOn=featOn('chemistry');
    const agentOn=featOn('agent_market');
    const agentName=agentOn && state.expansions.agent?.name ? state.expansions.agent.name : null;
    const loans=loanCandidates(state, helpers, ctx).slice(0,2);
    // ovrProfile:null — inaczej UI dokleja losowy profil OVR, a act go nie rzuca.
    const stayBits=['Szansa na grę +2 p.p.','lojalność +1'];
    if(chemOn) stayBits.push('chemia z trenerem +4');
    stayBits.push('bez zmiany OVR');
    const minutesPreview=chemOn
      ?'50% → szansa na grę +8 p.p. • 50% → chemia z trenerem -8 • bez zmiany OVR'
      :'50% → szansa na grę +8 p.p. • 50% → lojalność -1 • bez zmiany OVR';
    const choices=[
      {
        label:'Zostaję i walczę o wiosnę',
        ovrProfile:null,
        preview:stayBits.join(' • '),
        act:()=>{
          state.boost=(state.boost||0)+2;
          state.loyalty=clamp((state.loyalty||0)+1,0,15);
          if(chemOn && state.expansions.chemistry){
            state.expansions.chemistry.coach=clamp(state.expansions.chemistry.coach+4,0,100);
          }
          helpers.log('Okno zimowe: zostajesz.','Walczysz o minuty w drugiej części sezonu.');
        }
      },
      {
        label:'Proszę o więcej minut',
        ovrProfile:null,
        preview:minutesPreview,
        act:()=>{
          const r=helpers.rand(1,100);
          if(r<=50){
            state.boost=(state.boost||0)+8;
            helpers.log('Trener obiecuje więcej minut.',`Rzut ${r}/100 • szansa na grę +8 p.p.`);
          } else if(chemOn && state.expansions.chemistry){
            state.expansions.chemistry.coach=clamp(state.expansions.chemistry.coach-8,0,100);
            helpers.log('Prośba o minuty irytuje sztab.',`Rzut ${r}/100 • chemia -8`);
          } else {
            state.loyalty=clamp((state.loyalty||0)-1,0,15);
            helpers.log('Prośba o minuty bez efektu.',`Rzut ${r}/100 • lojalność -1`);
          }
        }
      }
    ];
    loans.forEach(item=>{
      choices.push({
        label:`Wypożyczenie zimowe — ${item.club.name}`,
        ovrProfile:null,
        preview:`${item.tag}${item.buyOption?' • opcja wykupu':''} • szansa na grę +8 p.p. • sezon w nowym klubie • bez zmiany OVR`,
        act:()=>{
          startLoan(state, item.club, {seasons:1, buyOption:item.buyOption, tag:item.tag}, helpers);
          if(typeof ctx.activateLeague==='function') ctx.activateLeague(state.club);
        }
      });
    });
    const who=agentName
      ?`sztab i agent ${agentName} pytają`
      :'sztab pyta';
    return {
      title:'Okno zimowe.',
      text:`Po jesieni w ${state.club.name} ${who} o plan na wiosnę. Możesz zostać, naciskać o minutę albo odejść na wypożyczenie.`,
      choices
    };
  }

  function shouldKeyLeagueMatch(state, appsOrMinutes, club){
    if(!state||!club) return false;
    // appsOrMinutes: liczba meczów albo minut (gdy >120 traktujemy jako minuty)
    const apps=appsOrMinutes>120?Math.round(appsOrMinutes/75):appsOrMinutes;
    if(apps<8) return false;
    if(!/Rotacja|Podstawowy|Gwiazda/i.test(String(state.status||''))) return false;
    return true;
  }

  function keyLeagueMatchDescriptor(state, club, teamStrength, pickRival, peers){
    const opponent=pickRival(peers, club.name, club.strength);
    return {
      kicker:'MECZE LIGOWE',
      title:'Kluczowy mecz sezonu!',
      text:`${club.name} gra decydujące spotkanie z ${opponent.name}. Twój występ może podbić końcówkę sezonu. Zagrać mecz, czy zasymulować?`,
      homeName:club.name,
      homeStrength:teamStrength,
      opponent,
      knockout:false,
      drawCountsAsSuccess:true,
      onSuccess:()=>{
        state.boost=(state.boost||0)+3;
        state.score+=4;
        state.expansions.chemistry.captain=clamp(state.expansions.chemistry.captain+3,0,100);
        pushMedia(state, `${state.name} bohaterem kluczowego meczu ${club.name}`, state.seasonYear);
      },
      onFailure:()=>{
        state.expansions.chemistry.coach=clamp(state.expansions.chemistry.coach-2,0,100);
      }
    };
  }

  function buildContinentalChain(state, queue, club, competition, standing, notes, addTrophy, teamStrength, opponent, coopFor=null, pickOpponent=null){
    if(!opponent && typeof pickOpponent!=='function') return false;
    const used=[];
    const resolve=(stage)=>{
      let picked=null;
      if(typeof pickOpponent==='function'){
        picked=pickOpponent(stage, used);
      }
      if(!picked){
        // Fallback: stary kontrakt z jednym rywalem — ale bez windowania OVR
        // tego samego klubu w grupie/SF/finale (to dawało „Arsenal +2 co rundę”).
        picked=opponent?{...opponent}:null;
      }
      if(!picked) return null;
      used.push(picked.name);
      return {...picked, name:picked.name, strength:Math.max(1,Math.round(Number(picked.strength)||60))};
    };
    const gOpp=resolve('group');
    const sfOpp=resolve('sf')||gOpp;
    const fOpp=resolve('final')||sfOpp||gOpp;
    if(!gOpp) return false;
    const stamp=(item,stage,opp)=>{
      if(typeof coopFor==='function'){
        const cm=coopFor.length>=2?coopFor(stage,opp?.name):coopFor(stage);
        if(cm) item.coopMatch=cm;
      }
      return item;
    };
    queue.push(stamp({
      kicker:competition.toUpperCase(),
      title:`${competition}: faza grupowa`,
      text:`${club.name} gra o wyjście z grupy ${competition} z ${gOpp.name}. Remis wystarczy.`,
      homeName:club.name, homeStrength:teamStrength,
      opponent:gOpp, knockout:false, drawCountsAsSuccess:true,
      onSuccess:()=>{
        notes.push(`🌍 Grupa ${competition}: awans`);
        queue.push(stamp({
          kicker:competition.toUpperCase(),
          title:`Półfinał ${competition}`,
          text:`${club.name} w półfinale z ${sfOpp.name}.`,
          homeName:club.name, homeStrength:teamStrength,
          opponent:sfOpp, knockout:true, drawCountsAsSuccess:false,
          onSuccess:()=>{
            notes.push(`🌍 Półfinał ${competition}: awans`);
            queue.push(stamp({
              kicker:competition.toUpperCase(),
              title:`Finał: ${competition}!`,
              text:`${club.name} w finale ${competition} przeciwko ${fOpp.name}.`,
              homeName:club.name, homeStrength:teamStrength,
              opponent:fOpp, knockout:true, drawCountsAsSuccess:false,
              onSuccess:()=>{
                addTrophy(competition,55);
                standing.cups.push(competition);
                notes.push(`🌍 🏆 ${competition}`);
                pushMedia(state, `${club.name} zdobywa ${competition}!`, state.seasonYear);
              }
            }, 'final', fOpp));
          }
        }, 'sf', sfOpp));
      }
    }, 'group', gOpp));
    return true;
  }

  function youthEligibility(state){
    if(state.seniorInternational) return null;
    if(state.age<=21 && state.overall>=52) return 'U21';
    if(state.age<=23 && state.overall>=58 && (state.seasonYear%4===0)) return 'OLY';
    return null;
  }

  function youthNtDecision(state, helpers){
    const tier=youthEligibility(state);
    if(!tier) return null;
    if(state.expansions.youthNT.lastCallYear===state.seasonYear) return null;
    if(helpers.rand(1,100)>(tier==='U21'?38:28)) return null;
    const label=tier==='U21'?'Polska U-21':'Polska olimpijska';
    return {
      title:`Powołanie: ${label}`,
      text:`Selekcjoner ${label} chce Cię na zgrupowanie. To osobna ścieżka przed kadrą A.`,
      choices:[
        {
          label:'Jadę i gram',
          ovrProfile:null,
          preview: tier==='U21'?'+1 mecz U21 • szansa na gola • szansa na grę +2 p.p. • bez zmiany OVR':'+1 mecz olimpijski • medialność +2 • szansa na grę +2 p.p. • bez zmiany OVR',
          act:()=>{
            const yt=state.expansions.youthNT;
            yt.tier=tier;
            yt.lastCallYear=state.seasonYear;
            if(tier==='U21'){ yt.caps=(yt.caps||0)+1; if(helpers.rand(1,100)<=35) yt.goals=(yt.goals||0)+1; }
            else { yt.olyCaps=(yt.olyCaps||0)+1; }
            state.boost=(state.boost||0)+2;
            state.recognition=clamp((state.recognition||0)+(tier==='OLY'?2:1),0,100);
            state.score+=tier==='OLY'?8:5;
            state.national=label;
            helpers.log(`Powołanie ${label}.`, `${tier==='U21'?yt.caps:yt.olyCaps} występ(ów) w tej kategorii`);
            pushMedia(state, `${state.name} w kadrze ${label}`, state.seasonYear);
          }
        },
        {
          label:'Skupiam się na klubie',
          ovrProfile:null,
          preview:'Chemia z trenerem klubu +5 • bez meczów w kadrze młodzieżowej • bez zmiany OVR',
          act:()=>{
            state.expansions.chemistry.coach=clamp(state.expansions.chemistry.coach+5,0,100);
            state.expansions.youthNT.lastCallYear=state.seasonYear;
            helpers.log(`Odmawiasz ${label}.`,'Priorytet: klub.');
          }
        }
      ]
    };
  }

  function lifestyleDecision(state, helpers){
    if(!state.expansions.pendingLifestyle) return null;
    state.expansions.pendingLifestyle=false;
    const L=state.expansions.lifestyle;
    return {
      title:'Życie poza boiskiem.',
      text:`Agent ${state.expansions.agent.name} przynosi trzy scenariusze na nadchodzący rok.`,
      choices:[
        {
          label:'Spokojna regeneracja',
          ovrProfile:null,
          preview:'Ryzyko urazu -3 • profesjonalizm +1 • bez zysku finansowego • bez zmiany OVR',
          act:()=>{
            state.injuryRisk=clamp(state.injuryRisk-3,5,45);
            state.professionalism=clamp((state.professionalism||0)+1,0,100);
            helpers.log('Wybierasz spokojną regenerację.','Niższe ryzyko urazu.');
          }
        },
        {
          label:'Inwestycja w lokal / biznes',
          ovrProfile:null,
          preview:'50% → inwestycje + i gotówka • 50% → strata gotówki • bez zmiany OVR',
          act:()=>{
            const r=helpers.rand(1,100);
            if(r<=50){
              L.assets=(L.assets||0)+helpers.rand(80000,220000);
              L.cashExtra=(L.cashExtra||0)+helpers.rand(10000,40000);
              L.lastInvestment='biznes';
              helpers.log('Inwestycja wchodzi.',`Rzut ${r}/100 • inwestycje rosną`);
              pushMedia(state, `${state.name} inwestuje poza boiskiem`, state.seasonYear);
            } else {
              L.cashExtra=Math.max(0,(L.cashExtra||0)-helpers.rand(20000,60000));
              helpers.log('Inwestycja wypala się.',`Rzut ${r}/100 • strata finansowa`);
            }
          }
        },
        {
          label:'Imprezowy rok (ryzyko wizerunku)',
          ovrProfile:null,
          preview:'Medialność +8 albo kryzys • ryzyko urazu +2 przy kryzysie • bez zmiany OVR',
          act:()=>{
            const r=helpers.rand(1,100);
            if(r<=55){
              state.recognition=clamp((state.recognition||0)+8,0,100);
              helpers.log('Medialny rozgłos.',`Rzut ${r}/100 • medialność +8`);
            } else {
              state.recognition=clamp((state.recognition||0)-10,0,100);
              state.injuryRisk=clamp((state.injuryRisk||10)+2,5,45);
              state.expansions.agent.loyalty=clamp(state.expansions.agent.loyalty-8,0,100);
              helpers.log('Kryzys wizerunkowy.',`Rzut ${r}/100 • medialność -10 • wyższe ryzyko urazu`);
              pushMedia(state, `Afera poboczna wokół ${state.name}`, state.seasonYear);
            }
          }
        }
      ]
    };
  }

  function enhanceInjuryChoices(baseChoices, state, helpers){
    const extra={
      label:'Indywidualny plan zabiegów',
      ovrProfile:null,
      preview:'Ryzyko urazu -4 • występy ×0.92 wiosną • profesjonalizm +1 • chemia sztabu +3 • bez zmiany OVR',
      act:()=>{
        state.injuryRisk=clamp(state.injuryRisk-4,5,45);
        state.nextAppsFactor=Math.min(state.nextAppsFactor||1,0.92);
        state.nextAppsReason='Indywidualny plan zabiegów ogranicza wiosenny start.';
        state.professionalism=clamp(state.professionalism+1,0,100);
        state.expansions.chemistry.coach=clamp(state.expansions.chemistry.coach+3,0,100);
        state.expansions.rehabTempo='plan';
        helpers.log('Wybierasz indywidualny plan zabiegów.','Ostrożny powrót z mniejszym ryzykiem nawrotu.');
      }
    };
    return [...baseChoices, extra];
  }

  function rolesForPosition(position){
    return ROLES[position]||ROLES.MID;
  }

  /**
   * Krótki opis tego, co rola zmienia w produkcji sezonu — pod selectem
   * w kreatorze, żeby wybór nie był czystą etykietą.
   */
  function roleImpactHint(roleOrId, position){
    const list=ROLES[position]||ROLES.MID;
    const role=typeof roleOrId==='object'&&roleOrId
      ?roleOrId
      :list.find(r=>r.id===roleOrId)||list[0];
    if(!role) return '';
    const bits=[];
    const tone=(v,plus,minus)=>{
      const n=Number(v);
      if(!Number.isFinite(n)||Math.abs(n-1)<0.04) return;
      if(n>=1.2) bits.push(`wyraźnie więcej ${plus}`);
      else if(n>=1.08) bits.push(`więcej ${plus}`);
      else if(n>1) bits.push(`lekko więcej ${plus}`);
      else if(n<=0.75) bits.push(`wyraźnie mniej ${minus}`);
      else if(n<=0.9) bits.push(`mniej ${minus}`);
      else bits.push(`lekko mniej ${minus}`);
    };
    if(position==='GK'){
      tone(role.cs,'czystych kont','czystych kont');
      tone(role.apps,'minut','minut');
      tone(role.a,'udziału w budowie akcji','udziału w budowie akcji');
    }else{
      tone(role.g,'goli','goli');
      tone(role.a,'asyst','asyst');
      tone(role.apps,'minut','minut');
      if(position==='DEF') tone(role.cs,'czystych kont','czystych kont');
    }
    return bits.length?bits.join(' • '):'Zbalansowany profil bez skrajności.';
  }

  function roleLabel(state){
    return roleDef(state).label;
  }

  function expansionCardHtml(state){
    if(!state?.expansions) return '';
    const featOn=(id)=>{
      const F=window.PPS?.features;
      if(!F?.isEnabled) return true;
      return !!F.isEnabled(id);
    };
    const e=state.expansions;
    const c=e.chemistry;
    const yt=e.youthNT;
    const youth=yt.caps||yt.olyCaps
      ?`U21 ${yt.caps||0} M / OLY ${yt.olyCaps||0}`
      :'—';
    const h2hBook=state.coopDerbyH2H&&typeof state.coopDerbyH2H==='object'?state.coopDerbyH2H:null;
    const h2hRows=h2hBook?Object.values(h2hBook):[];
    const h2hLine=h2hRows.length
      ? h2hRows.map(r=>`${escapeHtml(r.name||'Rywal')} ${r.wins||0}-${r.draws||0}-${r.losses||0} (${r.gf||0}:${r.ga||0})`).join(' • ')
      : '';
    const duet=e.duet;
    const duetBits=[];
    if(duet?.seasons){
      duetBits.push(`${duet.seasons} ${plWord(duet.seasons,'sezon','sezony','sezonów')}`);
      // Stare save'y trzymały sumę G+CK w linkedGoals — rozdzielamy gdy da się.
      const goalLinks=Number(duet.linkedGoals)||0;
      const csLinks=Number(duet.linkedCleanSheets)||0;
      const lastG=Number.isFinite(Number(duet.lastLinkedGoals))?Number(duet.lastLinkedGoals):null;
      const lastCs=Number.isFinite(Number(duet.lastLinkedCleanSheets))?Number(duet.lastLinkedCleanSheets):null;
      if(lastG!=null||lastCs!=null){
        if(lastG) duetBits.push(`${lastG} ${plWord(lastG,'gol po podaniu','gole po podaniu','goli po podaniu')} kolegi`);
        if(lastCs) duetBits.push(`${lastCs} ${plWord(lastCs,'wspólne czyste konto','wspólne czyste konta','wspólnych czystych kont')}`);
        if(!lastG&&!lastCs) duetBits.push('bez wspólnego dorobku');
      }else if(csLinks||goalLinks){
        if(goalLinks) duetBits.push(`${goalLinks} ${plWord(goalLinks,'gol po podaniu','gole po podaniu','goli po podaniu')} kolegi`);
        if(csLinks) duetBits.push(`${csLinks} ${plWord(csLinks,'wspólne czyste konto','wspólne czyste konta','wspólnych czystych kont')}`);
      }else{
        duetBits.push('0 wspólnych akcji');
      }
      if(duet.lastPartners?.length) duetBits.push(`ostatnio z ${escapeHtml(duet.lastPartners.join(', '))}`);
    }
    const duetLine=duetBits.join(' • ');
    const eraStreak=Number(duet?.eraStreak)||0;
    const eraBits=[];
    if(eraStreak>0 && duet?.eraClub){
      eraBits.push(duetEraLabel(eraStreak));
      eraBits.push(escapeHtml(duet.eraClub));
      if(duet.lastPartners?.length) eraBits.push(`z ${escapeHtml(duet.lastPartners.join(', '))}`);
      const best=Number(duet.eraBest)||0;
      if(best>eraStreak) eraBits.push(`rekord ${duetEraLabel(best)}`);
    }
    const eraLine=eraBits.join(' • ');
    const rows=[];
    if(featOn('tactical_roles')) rows.push(`<div><span>Rola</span><strong>${escapeHtml(roleLabel(state))}</strong></div>`);
    if(featOn('agent_market') && e.agent) rows.push(`<div><span>Agent</span><strong>${escapeHtml(e.agent.name)} • zaufanie ${Math.round(e.agent.loyalty||0)} • prowizja ${Math.round(e.agent.cutPct||0)}% • zasięg rynku ${Number(e.agent.marketBias)||0}</strong></div>`);
    if(featOn('chemistry') && c) rows.push(`<div><span>Chemia sztab/kapitan/rywal</span><strong>${Math.round(c.coach)}/${Math.round(c.captain)}/${Math.round(c.rival)}</strong></div>`);
    if(featOn('youth_nt')) rows.push(`<div><span>Kadra młodzieżowa</span><strong>${youth}</strong></div>`);
    if(featOn('lifestyle') && e.lifestyle) rows.push(`<div><span>Styl życia</span><strong>inwestycje ${formatShort(e.lifestyle.assets||0)}${(e.lifestyle.cashExtra||0)?` • bufor ${formatShort(e.lifestyle.cashExtra)}`:''}</strong></div>`);
    if(featOn('coop_room_derbies') && h2hLine) rows.push(`<div><span>Dwumecze derbowe</span><strong>${h2hLine}</strong></div>`);
    if(featOn('coop_club_duets') && duetLine) rows.push(`<div><span>Duet w klubie</span><strong>${duetLine}</strong></div>`);
    if(featOn('coop_club_duets') && eraLine) rows.push(`<div><span>Era klubu</span><strong>${eraLine}</strong></div>`);
    if(!rows.length) return '';
    return `<div class="expansion-card">${rows.join('')}</div>`;
  }

  function mediaHtml(state){
    const log=state?.expansions?.mediaLog||[];
    if(!log.length) return '<p class="muted">Brak nagłówków medialnych.</p>';
    return `<ul class="media-log">${log.slice(0,12).map(x=>`<li><strong>${x.year}/${String(x.year+1).slice(2)}</strong> — ${escapeHtml(x.text)}</li>`).join('')}</ul>`;
  }

  function legendBookHtml(state){
    if(!state) return '';
    const milestones=Object.entries(state.clubLegendMilestones||{});
    const topSeasons=(state.careerSeasons||[]).slice().sort((a,b)=>(b.gradeIndex||0)-(a.gradeIndex||0)||(b.apps||0)-(a.apps||0)).slice(0,5);
    const role=roleLabel(state);
    return `<div class="legend-book">
      <div class="eyebrow">KSIĘGA LEGEND</div>
      <h3>${escapeHtml(state.name)} — ${escapeHtml(role)}</h3>
      <p>Agent kariery: <strong>${escapeHtml(state.expansions?.agent?.name||'—')}</strong>.</p>
      <p><strong>Kamienie milowe:</strong> ${milestones.length?milestones.map(([club,m])=>`${escapeHtml(club)} (${Array.isArray(m)?m.length:Object.keys(m||{}).length})`).join(' • '):'brak'}</p>
      <p><strong>Najlepsze sezony:</strong></p>
      <ul>${topSeasons.map(s=>`<li>${s.year}/${String(s.year+1).slice(2)} • ${escapeHtml(s.club)} • ${escapeHtml(s.grade)} • ${s.apps} M</li>`).join('')||'<li>brak</li>'}</ul>
      <div class="eyebrow">MEDIA</div>
      ${mediaHtml(state)}
    </div>`;
  }

  function escapeHtml(s){
    return String(s??'').replace(/[&<>"']/g,ch=>({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[ch]));
  }
  function formatShort(n){
    const v=Math.round(Number(n)||0);
    if(v>=1000000) return `${(v/1000000).toFixed(1)} mln`;
    if(v>=1000) return `${Math.round(v/1000)} tys.`;
    return String(v);
  }

  function bytesToBase64(str){
    const utf8=unescape(encodeURIComponent(str));
    if(typeof btoa==='function') return btoa(utf8);
    if(typeof Buffer!=='undefined') return Buffer.from(str,'utf8').toString('base64');
    return '';
  }
  function base64ToBytes(b64){
    if(typeof atob==='function') return decodeURIComponent(escape(atob(b64)));
    if(typeof Buffer!=='undefined') return Buffer.from(b64,'base64').toString('utf8');
    return '';
  }
  function exportSeasonCode(state){
    const payload={
      v:1,
      name:state.name,
      age:state.age,
      year:state.seasonYear,
      ovr:state.overall,
      pos:state.position,
      club:state.club?.name||null,
      trophies:(state.trophies||[]).slice(-8),
      caps:state.nationalCaps||0,
      score:state.score||0,
      role:state.expansions?.tacticalRole||null
    };
    try{
      return bytesToBase64(JSON.stringify(payload));
    }catch(_){
      return '';
    }
  }

  function importSeasonCode(code){
    try{
      const json=base64ToBytes(String(code||'').trim());
      const data=JSON.parse(json);
      if(!data||data.v!==1||!data.name) return null;
      return data;
    }catch(_){
      return null;
    }
  }

  function importSummaryHtml(data){
    if(!data) return '';
    return `<div class="async-coop-card"><strong>${escapeHtml(data.name)}</strong> • ${data.age} lat • OVR ${data.ovr}<br>${escapeHtml(data.club||'—')} • sezon ${data.year}/${String((data.year||0)+1).slice(2)}<br>Mecze w kadrze: ${data.caps||0} • wynik: ${data.score||0}<br>Trofea: ${(data.trophies||[]).map(escapeHtml).join(', ')||'brak'}</div>`;
  }

  function startCoachCareer(state, helpers, club){
    ensure(state, helpers);
    state.expansions.coachCareer={
      active:true,
      club:{...club},
      year:state.seasonYear,
      seasons:0,
      maxSeasons:helpers.rand(8,15),
      points:0,
      promotions:0,
      history:[]
    };
    pushMedia(state, `${state.name} zaczyna karierę trenerską w ${club.name}`, state.seasonYear);
    return state.expansions.coachCareer;
  }

  function coachSeasonDecision(state, helpers){
    const cc=state.expansions?.coachCareer;
    if(!cc?.active) return null;
    const roll=helpers.rand(1,100);
    let result='mid';
    if(roll<=22) result='promo';
    else if(roll<=40) result='releg';
    else if(roll<=70) result='ok';
    else result='crisis';
    return {
      title:`Sezon trenerski • ${cc.club.name}`,
      text:`Prowadzisz ${cc.club.name} (${cc.year}/${String(cc.year+1).slice(2)}). Sezon ${cc.seasons+1}/${cc.maxSeasons}.`,
      choices:[
        {
          label:'Priorytet: wynik',
          ovrProfile:null,
          preview:'Wyższa szansa awansu, większe ryzyko zwolnienia • bez zmiany OVR',
          act:()=>resolveCoachSeason(state, helpers, result==='ok'&&helpers.rand(1,100)<=30?'promo':result)
        },
        {
          label:'Priorytet: rozwój młodzieży',
          ovrProfile:null,
          preview:'Stabilizacja • mniejsze ryzyko zwolnienia • +punkty kariery trenerskiej • bez zmiany OVR',
          act:()=>resolveCoachSeason(state, helpers, result==='crisis'?'ok':result)
        },
        {
          label:'Rezygnuję z ławki',
          ovrProfile:null,
          preview:'Koniec trybu trenera • bez zmiany OVR',
          act:()=>{
            cc.active=false;
            helpers.log('Kończysz przygodę trenerską.',`Punkty trenerskie: ${cc.points}`);
          }
        }
      ]
    };
  }

  function resolveCoachSeason(state, helpers, result){
    const cc=state.expansions.coachCareer;
    cc.seasons++;
    cc.year++;
    let note='';
    if(result==='promo'){
      cc.promotions++;
      cc.points+=18;
      if(!cc.club.foreignTier) cc.club.tier=Math.min(6,(cc.club.tier||1)+1);
      note='Awans z zespołem';
    } else if(result==='releg'){
      cc.points+=4;
      if(!cc.club.foreignTier) cc.club.tier=Math.max(1,(cc.club.tier||2)-1);
      note='Spadek';
    } else if(result==='crisis'){
      cc.points+=2;
      note='Zwolnienie po kryzysie wyników';
    } else {
      cc.points+=10;
      note='Solidny sezon';
    }
    cc.history.push({year:cc.year-1, club:cc.club.name, note, points:cc.points});
    if(result==='crisis'){
      cc.active=false;
      helpers.log(
        `Sezon trenerski: zwolnienie w ${cc.club.name}.`,
        `Kryzys wyników — zarząd rozwiązuje kontrakt. Punkty trenera: ${cc.points}`
      );
      pushMedia(state, `${state.name} zwolniony z ${cc.club.name}`, cc.year-1);
      return;
    }
    helpers.log(`Sezon trenerski: ${note}`, `${cc.club.name} • pkt trenera ${cc.points}`);
    if(cc.seasons>=cc.maxSeasons){
      cc.active=false;
      helpers.log('Koniec kariery trenerskiej.',`Awanse: ${cc.promotions} • punkty: ${cc.points}`);
    }
  }

  function coachSummaryHtml(state){
    const cc=state.expansions?.coachCareer;
    if(!cc) return '';
    return `<div class="coach-summary"><div class="eyebrow">KARIERA TRENERSKA</div>
      <p>${cc.active?'W toku':'Zakończona'} • ${escapeHtml(cc.club?.name||'—')} • awanse ${cc.promotions} • punkty ${cc.points}</p>
      <ul>${(cc.history||[]).slice(-8).map(h=>`<li>${h.year} • ${escapeHtml(h.club)} — ${escapeHtml(h.note)}</li>`).join('')}</ul>
    </div>`;
  }

  /* ------------------------------------------------------------------ *
   * Rola taktyczna w kreatorze co-opu lokalnego
   * ------------------------------------------------------------------ */

  /*
   * Ekran co-opu lokalnego pochodzi z bazy OG i o rolach taktycznych nie wie:
   * jego karta gracza ma imię, pozycję, nogę, województwo, punkt startowy
   * i klub — i tyle. Skutek był taki, że rolę wybierał tylko gracz solo,
   * a w co-opie każdy dostawał ją z losowania w `createDefault`, bez żadnego
   * miejsca w interfejsie, gdzie dałoby się to zmienić.
   *
   * Pole dokłada więc pack, po zdarzeniu `coopSetupCard` z `renderCoopSetup`.
   * Wybór czytamy z DOM-u dopiero przy starcie sesji (`coopSetupRole`), bo
   * `readCoopSetupPlayers` w bazie o tym polu nie wie i nie chcemy go o to
   * uczyć — to jedna linia szwu w `10` zamiast czterech przepisanych.
   */
  const COOP_ROLE_FIELD='tacticalRole';
  /*
   * Zmiana liczby graczy przerysowuje karty od zera, a `coopExistingConfigs`
   * z bazy nie zbiera naszego pola — bez tej pamięci rola byłaby jedynym
   * ustawieniem, które przy tym znika.
   */
  const coopRoleMemory=new Map();

  function fillCoopRoleSelect(select,position,preferred){
    const roles=rolesForPosition(position);
    const want=preferred||select.value;
    select.innerHTML=roles.map(r=>`<option value="${r.id}">${escapeHtml(r.label)}</option>`).join('');
    if(roles.some(r=>r.id===want)) select.value=want;
    const hint=select.parentElement?.querySelector('.setup-role-hint');
    if(hint) hint.textContent=roleImpactHint(select.value,position);
    return select.value;
  }

  /** Wstawia (albo odświeża / usuwa) pole roli w jednej karcie kreatora. */
  function mountCoopSetupRole(card,index,config){
    const grid=card?.querySelector?.('.coop-player-config-grid');
    if(!grid) return null;
    const existing=grid.querySelector(`[data-coop-field="${COOP_ROLE_FIELD}"]`);
    // Panel flag stoi na tym samym ekranie, więc pole musi umieć też zniknąć.
    if(!featOn('tactical_roles')){
      existing?.closest('label')?.remove();
      return null;
    }
    const positionSelect=card.querySelector('[data-coop-field="position"]');
    const position=positionSelect?.value||config?.position||'MID';
    const remembered=config?.tacticalRole||coopRoleMemory.get(index)||null;
    if(existing){
      fillCoopRoleSelect(existing,position,remembered);
      return existing;
    }
    const label=document.createElement('label');
    label.innerHTML='<span>Rola taktyczna</span>'
      +`<select data-coop-field="${COOP_ROLE_FIELD}"></select>`
      +'<small class="setup-role-hint" aria-live="polite"></small>';
    grid.appendChild(label);
    const select=label.querySelector('select');
    coopRoleMemory.set(index,fillCoopRoleSelect(select,position,remembered));
    const remember=()=>coopRoleMemory.set(index,select.value);
    select.addEventListener('change',()=>{
      fillCoopRoleSelect(select,positionSelect?.value||position,select.value);
      remember();
    });
    // Inna pozycja to inna lista rol — bez tego pomocnik zostawał z rolą napastnika.
    positionSelect?.addEventListener('change',()=>{
      coopRoleMemory.set(index,fillCoopRoleSelect(select,positionSelect.value,null));
    });
    return select;
  }

  /** Rola wybrana dla miejsca `index`, czytana przy tworzeniu zawodnika. */
  function coopSetupRole(index){
    const card=document.querySelector(
      `#coopPlayersConfig .coop-player-config[data-coop-index="${index}"]`
    );
    const fromDom=card?.querySelector(`[data-coop-field="${COOP_ROLE_FIELD}"]`)?.value||null;
    return fromDom||coopRoleMemory.get(index)||null;
  }

  /** Po przełączeniu flagi na panelu obok — przejdź po wszystkich kartach. */
  function refreshCoopSetupRoles(){
    document.querySelectorAll('#coopPlayersConfig .coop-player-config').forEach((card)=>{
      mountCoopSetupRole(card,Number(card.dataset.coopIndex)||0,null);
    });
  }

  window.PPS_EXPANSIONS = {
    VERSION:'1.64-mod.4.0',
    mountCoopSetupRole,
    coopSetupRole,
    refreshCoopSetupRoles,
    ROLES,
    createDefault,
    ensure,
    activateAcademy,
    productionMods,
    applyProductionMods,
    scaleApps,
    afterSeasonSystems,
    chemistryBoost,
    agentExtraOfferSlots,
    agentMarketTierBias,
    applyAgentCut,
    loanCandidates,
    startLoan,
    resolveLoanEnd,
    shouldOfferWinter,
    winterDecision,
    shouldKeyLeagueMatch,
    keyLeagueMatchDescriptor,
    buildContinentalChain,
    youthNtDecision,
    lifestyleDecision,
    enhanceInjuryChoices,
    rolesForPosition,
    roleImpactHint,
    roleLabel,
    expansionCardHtml,
    mediaHtml,
    legendBookHtml,
    exportSeasonCode,
    importSeasonCode,
    importSummaryHtml,
    startCoachCareer,
    coachSeasonDecision,
    coachSummaryHtml,
    ensureCoopSeasonChallenge,
    coopActivePlayerCount,
    scoreCoopChallenge,
    resolveCoopSeasonChallenge,
    applyCoopChallengeReward,
    coopChallengeUiText,
    syncCoopRoomDerbies,
    resolveCoopRoomDerbies,
    applyCoopDerbyReward,
    coopDerbyUiText,
    coopDerbyUiLines,
    coopDerbyFixtures,
    coopDerbyHomeId,
    coopDerbyRounds,
    recordCoopDerbyLeg,
    findCoopDerbyLeg,
    coopDerbyPair,
    resolveCoopClubDuets,
    applyCoopDuetReward,
    coopDuetUiLines,
    resolveCoopNationalDuets,
    applyCoopNationalDuetReward,
    coopNationalDuetUiLines,
    updateCoopSeasonLadder,
    coopLadderRows,
    coopLadderStandingsHtml,
    coopLadderUiLines,
    coopLadderTableRows,
    classifyCoopNote,
    coopBadgeSummaryLine,
    buildCoopRoomGazette,
    coopGazetteUiLines,
    coopGazetteHtml,
    pickCoopMatchSpotlight,
    buildCoopSessionEpilogue,
    coopSessionEpilogueHtml,
    playerClubLeagueKey,
    playerChallengeId,
    pushMedia,
    roleDef
  };

  window.PPS?.mod?.registerPack?.({
    id: 'career-expansions',
    requires: [],
    init() {
      const hooks = window.PPS?.hooks;
      if (!hooks?.on) return;
      hooks.on('afterSeason', (ctx) => {
        if (!ctx?.state || !window.PPS_EXPANSIONS) return ctx;
        return ctx;
      });
      // Karta gracza w kreatorze co-opu lokalnego dostaje pole roli taktycznej.
      hooks.on('coopSetupCard', (ctx) => {
        if (!ctx?.card) return ctx;
        mountCoopSetupRole(ctx.card, ctx.index, ctx.config);
        return ctx;
      });
      // Panel flag stoi na tym samym ekranie: włączenie / wyłączenie
      // „Role taktyczne" musi od razu pokazać albo schować pole.
      document.getElementById('localFeaturePanel')
        ?.addEventListener('change', () => refreshCoopSetupRoles());
    }
  });
})();
