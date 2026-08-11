/*
 * NSS — silnik pojedynczego meczu reprezentacji v2 (Match Lab).
 * Port silnika z "NSS Match Lab v0.6" (autorstwa Leszka) do formy "headless":
 * nie zna DOM-u ani głównego `state`, zwraca zdarzenia, które UI ma wyświetlić.
 *
 * W stosunku do Match Lab v0.6 dodano wyłącznie:
 *  - obsługę dogrywki/karnych dla meczów pucharowych (Match Lab był pojedynczym,
 *    swobodnym meczem bez kontekstu turniejowego),
 *  - opakowanie całości w sesję na mecz (zamiast jednego globalnego `game`),
 *  - zdarzeniowe next()/choose() zamiast bezpośredniego rysowania DOM-u.
 * Cała matematyka (profil 13 cech, budżet zdarzeń, funkcje resolve*, formuły
 * sigmoid/tanh) jest przeniesiona 1:1 z Match Lab.
 *
 * Zależność: brak (moduł samodzielny; 01-nss-dane-reprezentacji.js dalej
 * dostarcza tylko dane reprezentacji/turniejów, nie mecz).
 */
(function (global) {
  'use strict';

  const clamp = (v,a,b) => Math.max(a,Math.min(b,v));

  // Jak często sytuacja daje opcję oddania akcji koledze z sesji. Partnerzy
  // istnieją wyłącznie we wspólnym meczu co-opu (kilka miejsc w jednej
  // drużynie), więc stała nie dotyczy gry solo. Dawniej 9% — próg podniesiony,
  // odkąd przejęcie obciąża budżet odbiorcy: rośnie udział duetu w akcjach,
  // a nie ich łączna liczba.
  const PARTNER_OFFER_CHANCE = .20;

  // ---- stałe cech i umiejętności (przeniesione z Match Lab) ----------

  const ATTR_GROUPS = [
    {name:'Umiejętności', attrs:[
      ['shooting','Strzały'],['heading','Główki'],['dribbling','Drybling'],
      ['setPiece','Stałe fragmenty'],['tackling','Odbiór'],['passing','Podania']
    ]},
    {name:'Technika', attrs:[
      ['flair','Fantazja'],['control','Przyjęcie'],['bothFeet','Obunożność']
    ]},
    {name:'Sprawność', attrs:[
      ['pace','Szybkość'],['strength','Siła']
    ]},
    {name:'Świadomość taktyczna', attrs:[
      ['positioning','Ustawianie'],['vision','Wizja']
    ]},
    {name:'Bramkarstwo', attrs:[['goalkeeping','Umiejętności bramkarskie']]}
  ];
  const ATTR_LABELS = Object.fromEntries(ATTR_GROUPS.flatMap(g=>g.attrs));
  const SKILLS = [
    ['setPiece','Stały fragment','Wykonaj rzut wolny lub róg.'],
    ['shoot','Strzał','Spróbuj uderzyć na bramkę.'],
    ['header','Główka','Zagraj piłkę głową.'],
    ['dribble','Drybling','Spróbuj minąć przeciwników.'],
    ['pass','Podanie','Podaj do kolegi.'],
    ['tackle','Odbiór','Spróbuj odebrać piłkę rywalowi.'],
    ['goalkeeper','Interwencja','Zatrzymaj znaczniki w środku bramki.']
  ];
  const POSITION_DELTAS = {
    FWD:{shooting:10,heading:7,dribbling:5,setPiece:0,tackling:-14,passing:-5,flair:4,control:4,bothFeet:0,pace:5,strength:2,positioning:8,vision:-6},
    MID:{shooting:0,heading:-5,dribbling:4,setPiece:3,tackling:1,passing:9,flair:5,control:7,bothFeet:2,pace:0,strength:-3,positioning:4,vision:10},
    DEF:{shooting:-12,heading:8,dribbling:-5,setPiece:-6,tackling:12,passing:1,flair:-8,control:0,bothFeet:0,pace:2,strength:8,positioning:10,vision:0}
  };

  // ---- generatory losowości (mulberry32, jak w Match Lab) -------------

  function mulberry32(seed){
    let a=seed>>>0;
    return function(){
      a|=0;a=a+0x6D2B79F5|0;
      let t=Math.imul(a^a>>>15,1|a);
      t=t+Math.imul(t^t>>>7,61|t)^t;
      return ((t^t>>>14)>>>0)/4294967296;
    };
  }
  function hashString(text){
    let h=2166136261;
    for(let i=0;i<text.length;i++){ h^=text.charCodeAt(i); h=Math.imul(h,16777619); }
    return h>>>0;
  }
  function poisson(rng,lambda){
    if(lambda<=0) return 0;
    const limit=Math.exp(-lambda);
    let k=0,p=1;
    do{k++;p*=rng();}while(p>limit&&k<60);
    return k-1;
  }

  // ---- profil zawodnika (13 cech z jednego OVR) -----------------------

  function normalizeProfile(profile,target){
    const keys=Object.keys(profile);
    for(let pass=0;pass<8;pass++){
      const mean=keys.reduce((sum,key)=>sum+profile[key],0)/keys.length;
      const gap=target-mean;
      if(Math.abs(gap)<.001) break;
      const adjustable=keys.filter(key=>gap>0?profile[key]<98.999:profile[key]>1.001);
      if(!adjustable.length) break;
      const correction=gap*keys.length/adjustable.length;
      adjustable.forEach(key=>profile[key]=clamp(profile[key]+correction,1,99));
    }
    return profile;
  }

  function buildHiddenProfile(ovr,position,playerName,matchSeed){
    const profileSeed=hashString(`${(playerName||'').trim().toLowerCase()}|${position}|nss-profile`);
    const stableRng=mulberry32(profileSeed);
    const formRng=mulberry32((profileSeed^matchSeed^0x9e3779b9)>>>0);
    if(position==='GK'){
      const profile=Object.fromEntries(Object.keys(ATTR_LABELS).map(key=>[key,key==='goalkeeping'?clamp(ovr,1,99):1]));
      return {profile,profileSeed};
    }
    const deltas=POSITION_DELTAS[position]||POSITION_DELTAS.MID;
    const edgeScale=clamp(Math.min(ovr-1,99-ovr)/20,.28,1);
    const profile={};
    Object.keys(ATTR_LABELS).filter(key=>key!=='goalkeeping').forEach(key=>{
      const personalVariation=(stableRng()*2-1)*5;
      const matchVariation=(formRng()*2-1)*1.4;
      profile[key]=clamp(ovr+(deltas[key]+personalVariation+matchVariation)*edgeScale,1,99);
    });
    normalizeProfile(profile,ovr);
    profile.goalkeeping=1;
    return {profile,profileSeed};
  }

  function teamToNss(rating){
    const thresholds=[12,25,37,49,61,73,83,93,99];
    return thresholds.findIndex(max=>rating<=max)+1;
  }

  function minutesFactorFor(role,subMinute){
    return role==='suspended'
      ? 0
      : role==='bench'
        ? (Number.isFinite(subMinute)?clamp((90-subMinute)/90,0,1):0)
        : 1;
  }

  // Przy 2+ ludziach w jednej drużynie suma (OVR−klub)/11 potrafi wywindować
  // siłę składu (sym: 1→4 seatów ≈ +26 pp winrate). Solo zostaje bez limitu
  // (parytet z Match Lab / baseline). Kapitański +0.6 wchodzi w ten sam cap.
  const HUMAN_TEAM_DELTA_CAP=2.5;

  /**
   * Siła drużyny z uwzględnieniem wszystkich prowadzonych przez ludzi miejsc
   * w tym składzie. Dla jednego miejsca daje dokładnie tę samą liczbę co
   * dawne effectiveHomeRating — parytet ze starym silnikiem jest testowany.
   */
  function effectiveTeamRating(teamRating,seats){
    const list=seats||[];
    let humanDelta=0;
    let captain=false;
    list.forEach(seat=>{
      const share=minutesFactorFor(seat.role,seat.subMinute)/11;
      humanDelta+=(seat.player.overall-teamRating)*share;
      if(seat.role==='captain') captain=true;
    });
    const withCaptain=humanDelta+(captain?.6:0);
    const delta=list.length>1?Math.min(withCaptain,HUMAN_TEAM_DELTA_CAP):withCaptain;
    return clamp(teamRating+delta,1,99);
  }

  function normalizePlayer(player){
    return {
      overall:Number.isFinite(player.overall)?player.overall:65,
      position:player.position||'MID',
      status:player.status||'Podstawowy',
      isCaptain:!!player.isCaptain,
      name:player.name||'Zawodnik',
      teammates:Number.isFinite(player.teammates)?clamp(player.teammates,0,100):50,
      nextMinutesFactor:Number.isFinite(player.nextMinutesFactor)?player.nextMinutesFactor:1,
      eventMultiplier:Number.isFinite(player.eventMultiplier)?clamp(player.eventMultiplier,1,2):1,
      suspended:!!player.suspended
    };
  }
  function determineRole(player){
    if(player.suspended) return 'suspended';
    if(player.status==='Rezerwowy') return 'bench';
    if(player.isCaptain) return 'captain';
    return 'starter';
  }

  function newStats(){
    return {
      goals:0,assists:0,shots:0,shotsOn:0,
      passes:0,passesOk:0,dribbles:0,dribblesOk:0,
      tackles:0,tacklesOk:0,turnovers:0,rating:6,
      yellowCards:0,redCards:0,saves:0,goalsConceded:0,
      personalEventsSeen:0
    };
  }

  function createEngine(options={}){
    const topRandom=options.random||Math.random;

    function createMatch(config){
      const opponent={
        name:config.opponent?.name||'Rywal',
        rating:Number.isFinite(config.opponent?.strength)?config.opponent.strength:75
      };
      const homeName=config.homeName||'Polska';
      const homeRating=Number.isFinite(config.polandStrength)?config.polandStrength:85;
      const knockout=!!config.knockout;
      // Warstwa dramaturgii (momentum, dynamiczny przydział sytuacji, doliczony
      // czas, minigra karnego, rozgrywana seria). Domyślnie włączona; podanie
      // drama:false przywraca dokładny przebieg z Match Laba do porównań.
      // Feature pack `match_drama` też może wyłączyć warstwę (overlay moda).
      const drama=config.drama!==false && (!window.PPS?.features || window.PPS.features.isEnabled('match_drama'));
      // Poligon: wyłącznie minigra (karne albo interwencje). Służy do treningu,
      // nie występuje w normalnej karierze i nic z niego nie wraca do zapisu.
      const practicePenalties=drama&&!!config.practicePenalties;
      const practiceGoalkeeper=drama&&!!config.practiceGoalkeeper;
      const practiceDrill=practicePenalties||practiceGoalkeeper;

      // Wspólne mecze co-opu podają seed z serwera — cały przebieg (beaty,
      // profile, tło) jest wtedy odtwarzalny co do bitu na każdym kliencie.
      const matchSeed=Number.isFinite(config.seed)
        ?(config.seed>>>0)
        :Math.floor(topRandom()*4294967296)>>>0;
      const rng=mulberry32(matchSeed);
      const rand=(a,b)=>Math.floor(rng()*(b-a+1))+a;
      const chance=p=>rng()<p;
      const pick=arr=>arr[Math.floor(rng()*arr.length)];

      // ---- miejsca na boisku (seats) --------------------------------------
      // Mecz może prowadzić kilku ludzi naraz: w jednej drużynie (co-op) albo
      // po dwóch stronach (derby pokoju). Każde miejsce ma własny profil,
      // statystyki i budżet sytuacji; wspólne pozostają wynik, minuta,
      // momentum i przebieg tła. Konfiguracja z jednym `player` (cała reszta
      // gry) tworzy dokładnie jedno miejsce po stronie gospodarzy.
      const seatConfigs=Array.isArray(config.players)&&config.players.length
        ? config.players
        : [{...(config.player||{}),id:'me',team:'home'}];

      const seats=seatConfigs.map((raw,index)=>{
        const seat={
          id:raw.id!=null?String(raw.id):`seat${index}`,
          index,
          team:raw.team==='away'?'away':'home',
          player:normalizePlayer(raw||{})
        };
        seat.role=determineRole(seat.player);
        // Osobny strumień na wejście z ławki — dla pierwszego miejsca zgodny
        // co do bitu z dawnym benchRng, żeby zachować parytet.
        const benchRng=mulberry32((matchSeed+91+index*7919)>>>0);
        seat.goalkeeperEmergencyEntry=seat.role==='bench'&&seat.player.position==='GK'&&benchRng()<.10;
        seat.subMinute=seat.role==='bench'
          ? (seat.player.position==='GK'
            ? (seat.goalkeeperEmergencyEntry?8+Math.floor(benchRng()*75):null)
            : 48+Math.floor(benchRng()*29))
          : null;
        const {profile,profileSeed}=buildHiddenProfile(
          seat.player.overall,seat.player.position,seat.player.name,matchSeed
        );
        seat.base=profile;
        seat.profileSeed=profileSeed;
        seat.current={...profile};
        seat.used=Object.fromEntries(Object.keys(profile).map(k=>[k,0]));
        seat.stats=newStats();
        seat.entered=(seat.role!=='bench'&&seat.role!=='suspended');
        seat.sentOff=false;
        seat.chain=0;
        seat.entryMinute=seat.entered?0:null;
        seat.exitMinute=null;
        seat.dismissalMinute=null;
        seat.personalBudget=0;
        seat.personalUsed=0;
        seat.personalTarget=0;
        seat.involvementPlan=null;
        seat.penaltyPlayerResult=null;
        return seat;
      });

      const seatsOf=team=>seats.filter(seat=>seat.team===team);
      const homeEffective=effectiveTeamRating(homeRating,seatsOf('home'));
      // Bez ludzi w drużynie gościa jej siła zostaje surowa — tak jak przed
      // wprowadzeniem miejsc, gdzie `opponent.rating` nie przechodził przez clamp.
      const awayEffective=seatsOf('away').length
        ?effectiveTeamRating(opponent.rating,seatsOf('away'))
        :opponent.rating;
      const homeNss=teamToNss(homeEffective), awayNss=teamToNss(awayEffective);

      // Widok świata z perspektywy miejsca: „moja" drużyna kontra rywal.
      seats.forEach(seat=>{
        const mine=seat.team==='home';
        seat.myRating=mine?homeEffective:awayEffective;
        seat.rivalRating=mine?awayEffective:homeEffective;
        seat.myTeamName=mine?homeName:opponent.name;
        seat.rivalTeamName=mine?opponent.name:homeName;
      });

      const seatById=new Map(seats.map(seat=>[seat.id,seat]));
      const localSeat=seatById.get(String(config.localSeatId))||seats[0];
      // `A` to miejsce, którego sytuacja jest właśnie rozgrywana. Cała
      // maszyneria decyzji (makeContext, resolve*, applyActionResult) czyta
      // stan wyłącznie przez nie.
      let A=localSeat;

      let minute=0, homeGoals=0, awayGoals=0, currentMinuteLabel='0';
      let beatIndex=0, finished=false;
      let pendingContext=null, awaitingChoice=false;
      let matchPhase='regulation', extra=false, penalties=false;
      let penaltyScore=null, finalResult=null;

      // ---- dramaturgia: momentum, stawka, budżet sytuacji ----------------

      // Momentum w zakresie -1..1. Rośnie od udanych zagrań gracza i bramek
      // jego drużyny, spada od strat i goli rywala, a między zdarzeniami wraca
      // do zera. Steruje szansą bramki w tle oraz tym, jak często koledzy
      // szukają gracza.
      let momentum=0;
      let stoppageAdded=false;
      let shootout=null;

      // Stawka 0..1 — jak wiele zależy od najbliższych minut. Nie jest nigdzie
      // pokazywana wprost; steruje wyłącznie mechaniką i doborem komentarza.
      function stakes(){
        if(!drama) return 0;
        const diff=Math.abs(homeGoals-awayGoals);
        const late=clamp((minute-55)/35,0,1);
        const tight=diff===0?1:diff===1?.8:diff===2?.3:.1;
        return clamp(late*tight*(knockout?1.2:1),0,1);
      }

      function shiftMomentum(delta){
        if(!drama) return;
        momentum=clamp(momentum+delta,-1,1);
      }
      /**
       * Momentum jest liczone względem gospodarzy, więc dobre zagranie
       * zawodnika z drużyny gości przesuwa je w drugą stronę.
       */
      function shiftMomentumForActive(delta){
        shiftMomentum(A.team==='home'?delta:-delta);
      }
      function decayMomentum(){
        if(!drama) return;
        momentum*=.92;
        if(Math.abs(momentum)<.01) momentum=0;
      }

      // ---- budżet zdarzeń i "gwarancja" udziału gracza ----

      function buildMatchBeats(){
        const count=rand(21,28);
        const diff=homeEffective-awayEffective;
        const homeShare=clamp(.5+Math.tanh(diff/12)*.15,.35,.65);
        const minutes=new Set();
        while(minutes.size<count) minutes.add(rand(3,89));
        return [...minutes].sort((a,b)=>a-b).map(m=>({minute:m,side:chance(homeShare)?'home':'away'}));
      }

      function buildExtraTimeBeats(){
        const count=rand(7,10);
        const diff=homeEffective-awayEffective;
        const homeShare=clamp(.5+Math.tanh(diff/12)*.15,.35,.65);
        const minutes=new Set();
        while(minutes.size<count) minutes.add(rand(92,119));
        const extraBeats=[...minutes].sort((a,b)=>a-b).map(m=>({minute:m,side:chance(homeShare)?'home':'away'}));

        // Dogrywka jest naprawdę grywalna: każde miejsce, które zostaje na
        // boisku, dostaje 1–3 własne sytuacje zamiast samego dolosowania.
        seats.forEach(seat=>{
          if(!seat.entered||seat.sentOff) return;
          if(drama){
            // Świeży budżet na dogrywkę; rozdaniem zajmuje się claimBeat.
            seat.personalBudget=seat.personalUsed+clamp(Math.round(seat.personalTarget/3),1,3);
            return;
          }
          const pool=extraBeats.slice();
          const target=Math.min(pool.length,clamp(Math.round(seat.personalTarget/3),1,3));
          for(let i=0;i<target&&pool.length;i++){
            const weighted=pool.map(b=>({b,w:personalBeatWeight(seat,b)}));
            const total=weighted.reduce((sum,x)=>sum+x.w,0);
            let roll=rng()*total,index=weighted.length-1;
            for(let j=0;j<weighted.length;j++){roll-=weighted[j].w;if(roll<=0){index=j;break;}}
            const picked=weighted[index].b;
            picked.personal=true;
            (picked.personalSeats||(picked.personalSeats=[])).push(seat.id);
            pool.splice(pool.indexOf(picked),1);
          }
        });
        return extraBeats;
      }

      // Doliczony czas istnieje tylko wtedy, gdy jest jeszcze o co grać —
      // przy remisie albo jednej bramce różnicy. Ostatnia akcja meczu należy
      // do gracza, o ile jest na boisku.
      function buildStoppageBeats(){
        const diff=Math.abs(homeGoals-awayGoals);
        if(diff>1) return {added:0,list:[]};
        const added=rand(2,5);
        const count=Math.min(added,diff===0?rand(1,2):1);
        const minutes=new Set();
        while(minutes.size<count) minutes.add(rand(1,added));
        // Goniący wynik gra va banque: przy stracie bramki więcej akcji toczy
        // się po stronie gracza, przy prowadzeniu — po stronie rywala.
        const chasing=homeGoals<awayGoals?.24:homeGoals>awayGoals?-.20:0;
        const homeShare=clamp(.5+Math.tanh((homeEffective-awayEffective)/12)*.15+chasing,.30,.78);
        const sorted=[...minutes].sort((a,b)=>a-b);
        // Ostatnia akcja: przy 2+ miejscach los ze strumienia RNG meczu
        // (ten sam pick u każdego klienta = lockstep). Solo bierze jedyne
        // miejsce bez dodatkowego losu — parytet baseline / Match Lab.
        const eligible=seats.filter(seat=>seat.entered&&!seat.sentOff);
        const forceSeat=eligible.length>1?pick(eligible):(eligible[0]||null);
        const list=sorted.map((n,index)=>{
          const last=index===sorted.length-1;
          const force=last&&!!forceSeat;
          const row=force
            ?(PERSONAL_WEIGHTS[forceSeat.player.position]||PERSONAL_WEIGHTS.MID)
            :PERSONAL_WEIGHTS.MID;
          // Wymuszona ostatnia akcja trafia na tę stronę boiska, na której
          // zawodnik w ogóle może coś zrobić — inaczej bramkarz dostałby
          // atak własnej drużyny i sytuacja by przepadła. Strona jest liczona
          // względem drużyny tego miejsca.
          const forcedOwnSide=row.away>=row.home?'away':'home';
          const forcedSide=force
            ?(forcedOwnSide==='home'
              ?forceSeat.team
              :(forceSeat.team==='home'?'away':'home'))
            :null;
          return {
            minute:90+n,
            label:`90+${n}`,
            stoppage:true,
            side:force?forcedSide:(chance(homeShare)?'home':'away'),
            forcePersonal:force,
            forceSeatId:force?forceSeat.id:null
          };
        });
        return {added,list};
      }

      // Strona akcji widziana przez konkretne miejsce: 'home' = atakuje moja
      // drużyna, 'away' = broni się. Dla jedynego miejsca po stronie
      // gospodarzy jest to dokładnie `beat.side` sprzed refaktoru.
      function sideFor(seat,beat){
        return beat.side===seat.team?'home':'away';
      }

      function involvementTarget(seat){
        const baseTarget={GK:6,FWD:6,MID:7,DEF:6}[seat.player.position]||6;
        const relationBonus=clamp(Math.round((seat.player.teammates-50)/15),-2,2);
        const teamRating=seat.team==='home'?homeRating:opponent.rating;
        const relativeOvrBonus=clamp(Math.round((seat.player.overall-teamRating)/10),-2,2);
        const roleBonus=seat.role==='captain'?1:0;
        const raw=baseTarget+relationBonus+relativeOvrBonus+roleBonus;
        const boostedRaw=Math.round(raw*seat.player.eventMultiplier);
        let minutesFactor=1, target;
        if(seat.role==='suspended'){
          minutesFactor=0;
          target=0;
        } else if(seat.role==='bench'){
          minutesFactor=Number.isFinite(seat.subMinute)?clamp((90-seat.subMinute)/90,0,1):0;
          target=minutesFactor>0?clamp(Math.round(boostedRaw*minutesFactor),1,10):0;
        } else {
          target=clamp(boostedRaw,4,20);
        }
        return {target,base:baseTarget,relationBonus,relativeOvrBonus,roleBonus,eventMultiplier:seat.player.eventMultiplier,minutesFactor};
      }

      const PERSONAL_WEIGHTS={GK:{home:.01,away:1.5},FWD:{home:1,away:.12},MID:{home:.8,away:.45},DEF:{home:.35,away:1}};
      function personalBeatWeight(seat,beat){
        return (PERSONAL_WEIGHTS[seat.player.position]||PERSONAL_WEIGHTS.MID)[sideFor(seat,beat)];
      }
      function personalWeightRatio(seat,beat){
        const row=PERSONAL_WEIGHTS[seat.player.position]||PERSONAL_WEIGHTS.MID;
        return personalBeatWeight(seat,beat)/Math.max(.01,Math.max(row.home,row.away));
      }

      function assignPersonalBeats(beats){
        seats.forEach(seat=>{
          const plan=involvementTarget(seat);
          const pool=seat.role==='suspended'
            ?[]
            :beats.filter(b=>
              (seat.role!=='bench'||(Number.isFinite(seat.subMinute)&&b.minute>=seat.subMinute))
              &&(seat.player.position!=='GK'||sideFor(seat,b)==='away'));
          seat.involvementPlan=plan;
          if(drama){
            // W trybie dramaturgii sytuacje nie są rozdawane przed pierwszym
            // gwizdkiem. Plan zostaje tylko budżetem, a o każdym zagraniu
            // decyduje bieżąca minuta, wynik i momentum.
            seat.personalBudget=Math.min(plan.target,pool.length);
            seat.personalTarget=seat.personalBudget;
            return;
          }
          const picked=[];
          const count=Math.min(plan.target,pool.length);
          while(pool.length&&picked.length<count){
            const total=pool.reduce((sum,b)=>sum+personalBeatWeight(seat,b),0);
            let roll=rng()*total, index=pool.length-1;
            for(let i=0;i<pool.length;i++){ roll-=personalBeatWeight(seat,pool[i]); if(roll<=0){index=i;break;} }
            picked.push(pool.splice(index,1)[0]);
          }
          // Bez dramaturgii sytuacja jest przypisana na sztywno do miejsca.
          picked.forEach(b=>{
            b.personal=true;
            (b.personalSeats||(b.personalSeats=[])).push(seat.id);
          });
          seat.personalTarget=picked.length;
        });
      }

      // ---- dynamiczny przydział sytuacji ---------------------------------

      function beatEligible(seat,beat){
        if(seat.role==='suspended'||!seat.entered||seat.sentOff) return false;
        if(seat.player.position==='GK') return sideFor(seat,beat)==='away';
        return true;
      }

      // Ile "wagi" sytuacji zostało jeszcze do końca meczu. Dzięki temu budżet
      // rozkłada się równomiernie zamiast wyczerpywać w pierwszym kwadransie.
      function remainingWeight(seat,fromIndex){
        let total=0;
        for(let i=fromIndex;i<beats.length;i++){
          if(beatEligible(seat,beats[i])) total+=personalBeatWeight(seat,beats[i]);
        }
        return total;
      }

      function seatClaims(seat,beat,index){
        if(!beatEligible(seat,beat)) return false;
        if(beat.forcePersonal&&beat.forceSeatId===seat.id) return true;
        const weightHere=personalBeatWeight(seat,beat);
        const weightLeft=remainingWeight(seat,index);
        if(weightLeft<=0||weightHere<=0) return false;
        const budgetLeft=seat.personalBudget-seat.personalUsed;
        const pressure=stakes();
        if(budgetLeft<=0){
          // Budżet wyczerpany. Piłka trafia do gracza już tylko wtedy, gdy
          // stawka jest wysoka — w praktyce w gorącej końcówce.
          return pressure>.5&&chance(pressure*.2*personalWeightRatio(seat,beat));
        }
        const appetite=1+clamp(momentum,0,1)*.35+pressure*.55;
        return chance(clamp(budgetLeft*weightHere/weightLeft*appetite,0,.92));
      }

      /**
       * Które miejsce bierze tę akcję. Przy jednym chętnym — on; przy kilku —
       * los ze strumienia RNG meczu (lockstep). Dawniej pętla brała pierwszego
       * z listy, więc przy 3–4 seat’ach końcowe miejsca głodowały (sym: A≈7.5,
       * D≈2.5). Wymuszenie 90+ omija rzuty i trafia wyłącznie wskazane miejsce.
       */
      function claimBeat(beat,index){
        if(beat.forcePersonal&&beat.forceSeatId!=null){
          const forced=seatById.get(String(beat.forceSeatId));
          return forced&&beatEligible(forced,beat)?forced:null;
        }
        const claimants=[];
        for(const seat of seats){
          if(seatClaims(seat,beat,index)) claimants.push(seat);
        }
        if(!claimants.length) return null;
        return claimants.length===1?claimants[0]:pick(claimants);
      }

      const beats=buildMatchBeats();
      assignPersonalBeats(beats);

      seats.forEach(seat=>{
        seat.roleText=seat.role==='suspended'
          ? 'Pauzujesz za czerwoną kartkę. Nie możesz wejść na boisko w tym meczu.'
          : seat.role==='captain'
          ? 'Wyprowadzasz drużynę jako kapitan.'
          : seat.role==='starter'
            ? 'Grasz w wyjściowej jedenastce.'
            : seat.player.position==='GK'
              ? 'Zaczynasz na ławce. Rezerwowy bramkarz może wejść tylko po kontuzji podstawowego.'
              : `Zaczynasz na ławce. Planowane wejście około ${seat.subMinute}. minuty.`;
      });
      const roleText=localSeat.roleText;

      // ---- pomocnicze --------------------------------------------------

      function score(){ return {poland:homeGoals,opponent:awayGoals}; }

      /**
       * Bramkarze tracącej drużyny dopisują sobie straconą bramkę.
       * `skipSeat` pomija miejsce, które zapisało ją już samo (interwencja
       * bramkarska liczy stratę wewnątrz resolveGoalkeeper).
       */
      function concedeToKeepers(team,skipSeat){
        seats.forEach(seat=>{
          if(seat===skipSeat||seat.team!==team) return;
          if(seat.player.position!=='GK'||!seat.entered||seat.sentOff) return;
          seat.stats.goalsConceded++;
        });
      }

      /** Gol dla wskazanej drużyny — z perspektywy tablicy wyników. */
      function addGoal(team,skipSeat){
        if(team==='home') homeGoals++; else awayGoals++;
        concedeToKeepers(team==='home'?'away':'home',skipSeat);
      }

      function useAttributes(keys,cost=.3){
        keys.forEach(key=>{
          const loss=cost*3.2*(.8+rng()*.45);
          A.current[key]=clamp(A.current[key]-loss,1,99);
          A.used[key]+=loss;
        });
      }
      function weakestUsed(weights){
        return Object.keys(weights).sort((a,b)=>(A.current[a]/Math.max(1,A.base[a]))-(A.current[b]/Math.max(1,A.base[b])))[0];
      }
      function skillChance(weights,difficulty,bonus=0){
        let total=0,weightSum=0;
        Object.entries(weights).forEach(([key,w])=>{ total+=A.current[key]*w; weightSum+=w; });
        const skill=total/Math.max(.01,weightSum);
        const opp=A.rivalRating+difficulty;
        const duel=1/(1+Math.exp(-(skill-opp)/10));
        return clamp(duel+bonus,.05,.95);
      }

      /**
       * Czy miejsce ma jeszcze z czego opłacić przejętą sytuację. Oddanie akcji
       * kosztuje odbiorcę tyle samo, co własna sytuacja z przydziału — inaczej
       * duet grałby ponad sumę budżetów i podanie robiłoby się maszynką do goli.
       * Poza dramaturgią budżet w ogóle nie jest prowadzony, więc zostaje
       * dokładnie stary przebieg.
       */
      function seatCanTakeOver(seat){
        return !drama||(seat.personalBudget-seat.personalUsed)>0;
      }

      /** Inni uczestnicy w tej samej drużynie, gotowi przyjąć podanie. */
      function partnerSeats(actor){
        return seats.filter(seat=>
          seat!==actor&&seat.team===actor.team&&seat.entered&&!seat.sentOff
          &&seat.player.position!=='GK'&&seatCanTakeOver(seat));
      }

      /**
       * Losowo oznacz sytuację jako okazję do zagrania do partnera z sesji.
       * `actor` to miejsce, które będzie przy piłce — przy podaniu z przejęciem
       * jest nim odbiorca, nie podający, inaczej kolejna sytuacja proponowałaby
       * podanie do samego siebie (i łańcuch nigdy nie dobijał limitu ogniw).
       */
      function maybeAttachPartner(context,actor=A){
        if(!context||context.side==='away'||context.type==='goalkeeper'||context.type==='penalty') return context;
        const mates=partnerSeats(actor);
        if(!mates.length||!chance(PARTNER_OFFER_CHANCE)) return context;
        const partner=mates[rand(0,mates.length-1)];
        context.partnerSeatId=partner.id;
        context.partnerName=partner.player.name;
        if(context.type==='ground'||context.type==='setpiece'){
          context.text=`${context.text} Widzisz ${partner.player.name} na wolniejszej pozycji.`;
        }
        return context;
      }

      // ---- generowanie kontekstu sytuacji (jak makeContext w Match Lab) --

      function makeContext(beat){
        if(practicePenalties&&A.player.position!=='GK'){
          return makePenaltyContext(`Trening: kolejny rzut karny. Stan ${homeGoals}:${awayGoals}.`);
        }
        if(A.player.position==='GK'){
          const goalkeeperSkill=A.current.goalkeeping||A.player.overall;
          const teamGap=A.myRating-A.rivalRating;
          // Mix sytuacji: często pole karne, czasem „czysta" z bliska, rzadko daleki strzał.
          // Stary skos 5–35 m z szerokim laterale dawał morze xG 0,02–0,15.
          const mix=rng();
          const distance=Math.round(
            mix<.20?5+rng()*5          // 5–10 m — duża szansa
              :mix<.78?10+rng()*10     // 10–20 m — typowe z pola karnego
              :20+Math.pow(rng(),.9)*14 // 20–34 m — rzadki lob / dystans
          );
          // Węższy stożek: strzał z 8 m nie może być „przy linii bocznej".
          const lateralLimit=Math.min(22,distance*(mix<.20?.42:.58));
          const lateral=(((rng()+rng()+rng())/3)*2-1)*lateralLimit;
          const shotDepth=Math.sqrt(Math.max(1,distance*distance-lateral*lateral));
          const shotOriginX=clamp(.5+lateral/68,.04,.96);

          // Pozycyjne xG (bramka 7,32 m). Skalibrowane wyżej niż stary model:
          // centralnie ~0,62 z 6 m, ~0,32 z 12 m, ~0,16 z 18 m, ~0,07 z 25 m.
          // Sufit 0,85 — 1v1 / piątka; podłoga 0,04 — bez śmieciowych 0,01.
          const leftPost=-3.66,rightPost=3.66;
          const shotAngle=Math.abs(
            Math.atan2(rightPost-lateral,shotDepth)-
            Math.atan2(leftPost-lateral,shotDepth)
          );
          const rawXg=1/(1+Math.exp(-(-.28-.108*distance+1.52*shotAngle)));
          // Lekki jitter jakości strzału (ucieczka / źle trafione), bez kasowania xG.
          const strike=clamp(.82+rng()*.36,.78,1.18);
          const xg=clamp(rawXg*strike,.04,.85);

          // xG → trudność minigry: pełna skala 0,04…0,70+ ma czuć się inaczej.
          // Groźny strzał ≈ 1,55 s i wąska strefa; słaby ≈ 3,7 s i szersza.
          const danger=clamp(Math.pow((xg-.04)/.66,.9),0,1);
          const responseMs=Math.round(1550+(1-danger)*2150);
          const cycleMs=Math.round(clamp(1020+(goalkeeperSkill-50)*4.5+teamGap*5,640,1580));
          const tolerance=clamp(
            (.074+(goalkeeperSkill-50)*.0009+teamGap*.00075)*(1-danger*.48),
            .026,
            .108
          );
          const pathScale=clamp(.84-danger*.24-teamGap*.007,.46,.90);
          // Groźne strzały częściej w róg / pod poprzeczkę.
          const spread=.28+danger*.22;
          const goalTargetX=clamp(.5+(rng()*2-1)*spread,.12,.88);
          const goalTargetY=clamp(
            danger>.55?(rng()<.55?.18+rng()*.28:.42+rng()*.40)
              :(.22+rng()*.58),
            .14,.86
          );
          return {
            type:'goalkeeper',side:'away',distance,defenders:0,support:false,
            allowed:['goalkeeper'],requiresControl:false,cycleMs,responseMs,target:.5,tolerance,
            goalkeeperSkill,teamGap,shotOriginX,shotDepth,lateral,shotAngle,xg,pathScale,
            pitchLength:105,pitchWidth:68,goalTargetX,goalTargetY,
            pathAngles:[rng()*Math.PI*2,rng()*Math.PI*2],
            // Druga piłka: przy wysokim xG jeszcze ciaśniej — bez „odhaczania".
            secondCycleScale:clamp(.86-danger*.22,.58,.86),
            text:`${A.rivalTeamName} strzela z ${distance} metrów. Pozycyjne xG: ${xg.toFixed(2).replace('.',',')}.`
          };
        }
        // Akcja rywala z perspektywy tego miejsca — dla gracza z drużyny gości
        // „atak gospodarzy" jest właśnie sytuacją obronną.
        if(sideFor(A,beat)==='away'){
          return {
            type:'defense',side:'away',distance:rand(12,35),defenders:0,support:false,
            allowed:['tackle'],requiresControl:false,
            text:pick([
              `Napastnik ${A.rivalTeamName} prowadzi piłkę w Twoją stronę. Jesteś ostatnim rywalem przed polem karnym.`,
              `Rywal próbuje minąć Cię dryblingiem, około ${rand(18,32)} metrów od bramki.`,
              `${A.rivalTeamName} kontruje. Musisz zamknąć drogę zawodnikowi z piłką.`
            ])
          };
        }
        // Faul na zawodniku w polu karnym. Drugie — obok wywalczonego
        // dryblingiem — źródło jedenastki w trakcie gry.
        if(drama&&A.player.position!=='GK'&&chance(.035)){
          return makePenaltyContext(pick([
            `Wchodzisz w pole karne i lecisz po kontakcie z obrońcą. SĘDZIA WSKAZUJE NA WAPNO! Stan meczu ${homeGoals}:${awayGoals}.`,
            `Bramkarz ${A.rivalTeamName} wychodzi za późno i przewraca Cię. RZUT KARNY dla ${A.myTeamName}!`,
            `Piłka po dośrodkowaniu odbija się od ręki obrońcy. Sędzia bez wahania podyktował jedenastkę — bijesz Ty.`
          ]));
        }
        const roll=rand(1,100);
        if(roll<=13){
          const corner=chance(.42);
          const setPieceDistance=corner?8:rand(18,31);
          return {
            type:'setpiece',side:'home',distance:setPieceDistance,defenders:rand(2,4),support:true,
            allowed:corner?['setPiece','pass']:['setPiece','shoot','pass'],requiresControl:false,corner,
            text:corner
              ? `Masz wykonać rzut rożny dla ${A.myTeamName}.`
              : `${A.myTeamName} ma rzut wolny ${setPieceDistance} metrów od bramki. Podchodzisz do piłki.`
          };
        }
        if(roll<=32){
          const distance=rand(5,24);
          return {
            type:'high',side:'home',distance,defenders:rand(0,2),support:chance(.75),
            allowed:['header','shoot'],requiresControl:false,
            text:pick([
              `Wysoka piłka leci w Twoją stronę. Jesteś ${distance} metrów od bramki.`,
              `Dośrodkowanie spada na Ciebie ${distance} metrów od bramki.`,
              `Piłka odbija się wysoko w polu karnym. Obrońcy ruszają do Ciebie.`
            ])
          };
        }
        const distance=rand(8,42), defenders=rand(0,3), support=chance(.72);
        const allowed=['pass'];
        if(defenders>0) allowed.push('dribble');
        if(distance<=32) allowed.push('shoot');
        return {
          type:'ground',side:'home',distance,defenders,support,allowed,requiresControl:true,
          text:pick([
            `Dostajesz piłkę po ziemi. Jesteś ${distance} metrów od bramki. ${defenders?`Pilnuje Cię ${defenders} ${defenders===1?'obrońca':'obrońców'}.`:'Nie pilnuje Cię żaden obrońca.'}`,
            `Przejmujesz piłkę ${distance} metrów od bramki. ${defenders?`Zamyka Cię ${defenders} rywali.`:'Masz przed sobą przestrzeń.'}`,
            `${A.myTeamName} przesuwa się do przodu. Piłka trafia do Ciebie ${distance} metrów od celu.`
          ])
        };
      }

      function automaticControl(context){
        const pressure=context.defenders*4;
        const p=skillChance({control:.65,bothFeet:.15,positioning:.20},pressure,+.20);
        useAttributes(['control','bothFeet'],.16);
        const roll=rng();
        if(roll<p) return {success:true};
        A.stats.turnovers++;
        A.stats.rating=clamp(A.stats.rating-.18,1,10);
        return {success:false,text:pick([
          'Pierwszy kontakt jest zbyt ciężki. Obrońca zabiera Ci piłkę.',
          'Przyjęcie Cię zawodzi i akcja się kończy.',
          'Nie opanowujesz podania. Rywal przejmuje piłkę.'
        ]),flashKey:'control'};
      }

      // Tło meczu nie należy do żadnego miejsca — liczy się siła obu drużyn
      // i wspólne momentum, więc wszyscy uczestnicy widzą dokładnie to samo.
      function resolveBackgroundBeat(beat){
        const attackHome=beat.side==='home';
        const attackRating=attackHome?homeEffective:awayEffective;
        const defenseRating=attackHome?awayEffective:homeEffective;
        let goalP=clamp(.11+Math.tanh((attackRating-defenseRating)/12)*.07,.05,.18);
        if(drama){
          // Dobra passa zawodnika niesie całą drużynę, zła podcina jej skrzydła.
          // To jedyne miejsce, w którym gra gracza wpływa na przebieg meczu
          // poza jego własnymi sytuacjami.
          const push=clamp(momentum,-1,1)*.05;
          goalP=clamp(goalP+(attackHome?push:-push),.03,.24);
        }
        let text, goal=false;
        if(chance(goalP)){
          goal=true;
          // Straconą bramkę zapisuje każdy bramkarz z tracącej drużyny.
          addGoal(attackHome?'home':'away');
          shiftMomentum(attackHome?.32:-.32);
          text=`GOL! ${pick([
            `${attackHome?homeName:opponent.name} kończy składną akcję.`,
            `Strzał z pola karnego wpada do siatki.`,
            `${attackHome?homeName:opponent.name} wykorzystuje błąd obrony.`
          ])}`;
        } else {
          text=pick(backgroundFlavour(attackHome));
        }
        // 'my'/'opp' zawsze z perspektywy lokalnego gracza — w meczu wspólnym
        // ta sama akcja jest dla jednego klienta atakiem, dla drugiego obroną.
        const mineSide=(attackHome?'home':'away')===localSeat.team;
        return {type:'commentary',minute:beat.minute,minuteLabel:beat.label||String(beat.minute),text,goal,side:mineSide?'my':'opp',score:score()};
      }

      // Komentarz tła zna wynik, minutę i momentum, więc mecz brzmi inaczej
      // przy spokojnym 3:0 niż w gorącej końcówce.
      function backgroundFlavour(attackHome){
        const neutral=[
          `${attackHome?homeName:opponent.name} rusza do przodu, ale obrona przerywa akcję.`,
          `Strzał ${attackHome?homeName:opponent.name} mija bramkę.`,
          `Bramkarz pewnie łapie piłkę po ataku ${attackHome?homeName:opponent.name}.`,
          `${attackHome?opponent.name:homeName} odzyskuje piłkę w środku pola.`,
          `Ostatnie podanie ${attackHome?homeName:opponent.name} jest niedokładne.`
        ];
        if(!drama) return neutral;
        const pressure=stakes();
        if(pressure>.6) neutral.push(
          `Trybuny gwiżdżą — ${attackHome?homeName:opponent.name} atakuje, czas ucieka.`,
          `Kolejny wrzut w pole karne. Zrobiło się nerwowo.`,
          `${attackHome?homeName:opponent.name} gra już tylko na jedną bramkę.`
        );
        if(momentum>.35&&attackHome) neutral.push(
          `${A.myTeamName} przejmuje kontrolę nad meczem. Rywal cofa się do własnego pola.`,
          `Fala ataków ${A.myTeamName}. Stadion czuje, że coś wisi w powietrzu.`
        );
        if(momentum<-.35&&!attackHome) neutral.push(
          `${A.rivalTeamName} rozgrywa jak na treningu. Wasza obrona ledwo nadąża.`,
          `${A.myTeamName} nie wychodzi ze swojej połowy.`
        );
        if(Math.abs(homeGoals-awayGoals)>=3) neutral.push(
          `Tempo wyraźnie siada. Wynik jest już rozstrzygnięty.`,
          `Obie drużyny grają na zwolnionych obrotach.`
        );
        return neutral;
      }

      // ---- rozwiązywanie decyzji (resolve*, przeniesione z Match Lab) --

      function resolveSetPiece(ctx,selected,secondary){
        if(ctx.corner){
          A.stats.passes++;
          const farPost=secondary==='cornerFar';
          const weights=farPost
            ? {setPiece:.46,vision:.24,passing:.18,bothFeet:.12}
            : {setPiece:.52,passing:.24,vision:.14,bothFeet:.10};
          const p=skillChance(weights,farPost?5:3,farPost?.03:.08);
          useAttributes(Object.keys(weights),.34);
          if(rng()>p) return {end:true,turnover:true,rating:-.15,text:farPost
            ?'Dośrodkowanie na długi słupek jest zbyt głębokie. Piłka opuszcza boisko.'
            :'Rzut rożny na krótki słupek pada łupem pierwszego obrońcy.',flashKey:'setPiece'};
          A.stats.passesOk++;
          const assistP=farPost
            ? clamp(.055+A.current.setPiece*.0015+A.current.vision*.0007,.08,.28)
            : clamp(.065+A.current.setPiece*.0017+A.current.passing*.0005,.09,.30);
          if(chance(assistP)) return {end:true,assist:true,rating:+.65,text:farPost
            ?'Idealna piłka na długi słupek! Kolega zamyka akcję — ASYSTA!'
            :'Precyzyjne dośrodkowanie na krótki słupek! Główka i gol — ASYSTA!'};
          return {end:true,rating:+.13,text:farPost
            ?'Dobre dośrodkowanie na długi słupek, ale obrona wygrywa pojedynek w powietrzu.'
            :'Piłka dochodzi na krótki słupek, lecz rywale wybijają ją z pola karnego.'};
        }
        // Rzut wolny domyślnie oznacza bezpośredni strzał. Dogranie następuje
        // wyłącznie po świadomym wybraniu PODANIA — sam przycisk STAŁY FRAGMENT
        // nie może już po cichu zamieniać próby strzału w dośrodkowanie.
        const shoot=!ctx.corner&&(selected.has('shoot')||!selected.has('pass'));
        if(shoot){
          A.stats.shots++;
          const power=secondary==='powerShot';
          const weights=power
            ? {setPiece:.36,shooting:.27,strength:.25,bothFeet:.07,control:.05}
            : {setPiece:.48,shooting:.18,control:.14,bothFeet:.12,flair:.08};
          useAttributes(Object.keys(weights),power?.50:.41);
          const avg=Object.entries(weights).reduce((s,[k,w])=>s+A.current[k]*w,0);
          const setPiecePenalty=Math.max(0,ctx.distance-18)*.7+(power?1.5:-1);
          const goalP=clamp((1/(1+Math.exp(-(avg-A.rivalRating-setPiecePenalty)/10)))*(power?.36:.32),.018,power?.36:.33);
          const roll=rng();
          if(roll<goalP) return {end:true,goal:true,rating:+1,text:power
            ?'Uderzasz z całej siły. Piłka przełamuje mur i wpada do siatki — GOL Z RZUTU WOLNEGO!'
            :'Podkręcasz piłkę nad murem. Bramkarz zostaje bez szans — GOL Z RZUTU WOLNEGO!'};
          if(roll<goalP+(power?.25:.40)){ A.stats.shotsOn++; return {end:true,rating:+.04,text:power
            ?'Mocne uderzenie zmierza w światło bramki, ale bramkarz je odbija.'
            :'Techniczne uderzenie przechodzi nad murem, ale bramkarz dobrze interweniuje.'}; }
          return {end:true,rating:-.12,text:power
            ?'Siłowy strzał ze stałego fragmentu trafia w mur albo mija bramkę.'
            :'Techniczne uderzenie nie schodzi wystarczająco nisko i mija bramkę.',flashKey:power?'strength':'setPiece'};
        }
        A.stats.passes++;
        const cross=secondary!=='setShort';
        const weights={setPiece:.48,passing:.22,vision:.18,bothFeet:.12};
        const p=skillChance(weights,cross?5:0,cross?.02:.17);
        useAttributes(Object.keys(weights),cross?.35:.23);
        const roll=rng();
        if(roll>p) return {end:true,turnover:true,rating:-.15,text:'Dogranie ze stałego fragmentu jest zbyt słabe. Rywale wybijają piłkę.',flashKey:'setPiece'};
        A.stats.passesOk++;
        if(cross&&chance(.06+A.current.setPiece*.0016)) return {end:true,assist:true,rating:+.65,text:'Idealne dośrodkowanie! Kolega wygrywa pojedynek w powietrzu — ASYSTA!'};
        return {end:true,rating:+.12,text:cross?'Dobre dośrodkowanie, ale obrona wybija piłkę.':'Rozgrywasz krótko i drużyna utrzymuje piłkę.'};
      }

      function resolveTackle(ctx,secondary){
        A.stats.tackles++;
        const aggressive=secondary==='aggressiveTackle';
        const weights={tackling:.48,positioning:.22,strength:.17,pace:.13};
        const p=skillChance(weights,(30-ctx.distance)*.25,aggressive?.17:.03);
        useAttributes(Object.keys(weights),aggressive?.52:.34);
        const roll=rng();
        if(roll<p){
          A.stats.tacklesOk++;
          const next={
            type:'ground',side:'home',distance:Math.min(52,ctx.distance+22),defenders:rand(0,2),
            support:chance(.65),allowed:['pass'],requiresControl:false,attackBoost:0,dribblesInSequence:0,
            text:'Wygrywasz piłkę. Możesz od razu rozpocząć akcję swojej drużyny.'
          };
          if(next.defenders>0) next.allowed.push('dribble');
          if(next.distance<=32) next.allowed.push('shoot');
          return {continue:true,next,rating:aggressive?+.30:+.27,text:aggressive
            ?'Mocny, skuteczny odbiór. Wchodzisz w piłkę i natychmiast rozpoczynasz kontrę.'
            :'Czysty odbiór. Zatrzymujesz atak rywala i przejmujesz piłkę.'};
        }
        if(aggressive){
          const cardRoll=rng();
          if(cardRoll<.03){
            A.stats.redCards++;
            A.sentOff=true;
            A.exitMinute=minute;
            A.dismissalMinute=minute;
            return {end:true,opponentChance:.12,rating:-1.15,text:'Wchodzisz za ostro i za późno. Sędzia pokazuje bezpośrednią czerwoną kartkę — wylatujesz z boiska.',flashKey:'tackling'};
          }
          if(cardRoll<.27){
            A.stats.yellowCards++;
            if(A.stats.yellowCards>=2){
              A.stats.redCards++;
              A.sentOff=true;
              A.exitMinute=minute;
              A.dismissalMinute=minute;
              return {end:true,opponentChance:.10,rating:-.90,text:'Kolejny agresywny odbiór kończy się drugą żółtą i czerwoną kartką. Schodzisz z boiska.',flashKey:'tackling'};
            }
            return {end:true,opponentChance:.07,rating:-.34,text:'Agresywny odbiór jest spóźniony. Żółta kartka i rzut wolny dla rywala.',flashKey:'tackling'};
          }
          if(chance(.55)) return {end:true,opponentChance:.07,rating:-.27,text:'Wchodzisz agresywnie, ale nie trafiasz czysto w piłkę. Rzut wolny dla rywala.',flashKey:'tackling'};
          const goalP=clamp(.14+Math.tanh((A.rivalRating-A.myRating)/12)*.08,.06,.22);
          return {end:true,opponentChance:goalP,rating:-.30,text:'Agresywny wślizg nie dochodzi celu. Rywal utrzymuje się na nogach i ma otwartą drogę do bramki.',flashKey:'tackling'};
        }
        if(chance(.38)) return {end:true,rating:-.20,text:'Spóźniasz zwykły odbiór. Sędzia dyktuje rzut wolny dla rywala.',flashKey:'tackling'};
        const goalP=clamp(.12+Math.tanh((A.rivalRating-A.myRating)/12)*.08,.05,.20);
        return {end:true,opponentChance:goalP,rating:-.24,text:'Rywal mija Cię i kontynuuje akcję w stronę bramki.',flashKey:'tackling'};
      }
      function resolveNoTackle(){
        return {end:true,opponentChance:.22,rating:-.18,text:'Nie podejmujesz próby. Napastnik przechodzi dalej.'};
      }
      function resolveHoldUp(ctx){
        const weights={strength:.45,control:.35,positioning:.20};
        const p=skillChance(weights,ctx.defenders*5,ctx.support?.12:-.03);
        useAttributes(Object.keys(weights),.31);
        const roll=rng();
        if(roll>p){
          A.stats.turnovers++;
          return {end:true,turnover:false,rating:-.20,text:'Przytrzymujesz piłkę zbyt długo. Obrońca odbiera Ci ją od tyłu.',flashKey:weakestUsed(weights)};
        }
        const next={...ctx,support:true,defenders:Math.max(0,ctx.defenders-1),requiresControl:false};
        next.allowed=['pass'];
        if(next.defenders>0) next.allowed.push('dribble');
        if(next.distance<=32) next.allowed.push('shoot');
        next.text='Nadchodzi wsparcie. Nadal jesteś przy piłce i możesz wybrać kolejne zagranie.';
        return {continue:true,next,rating:+.10,text:'Skutecznie osłaniasz piłkę przed obrońcą.'};
      }
      function resolvePass(ctx,secondary){
        A.stats.passes++;
        const through=secondary==='through';
        const partner=ctx.partnerSeatId?seatById.get(String(ctx.partnerSeatId)):null;
        const toPartner=secondary==='toPartner'&&partner&&partner.entered&&!partner.sentOff&&partner.team===A.team;
        const weights=through
          ? {passing:.45,vision:.35,control:.10,bothFeet:.10}
          : {passing:.60,control:.20,bothFeet:.10,vision:.10};
        // Prostopadłe pozostaje wyraźnie trudniejsze od prostego, ale nie ma
        // już płaskiej kary, która przy przeciętnym OVR robiła z niego niemal
        // zawsze stratę. Trudność rośnie z presją i długością zagrania.
        const distancePenalty=through?Math.max(0,ctx.distance-24)*.18:0;
        const difficulty=ctx.defenders*4+(through?4+distancePenalty:0)+(ctx.support?0:(through?5:8));
        const attackBoost=clamp(ctx.attackBoost||0,0,.24);
        // Podanie do partnera z sesji ma lekki bonus — znacie się z boiska.
        // Bonus dotyczy WYŁĄCZNIE celności podania. Doliczany drugi raz do
        // szansy gola robił z „Do X" darmowe bramki i to była cicha inflacja.
        const partnerBonus=toPartner?.04:0;
        const p=skillChance(weights,difficulty,(through?.04:+.15)+attackBoost+partnerBonus);
        useAttributes(Object.keys(weights),through?.34:.24);
        const roll=rng();
        if(roll>p) return {end:true,turnover:true,rating:-.20,flashKey:weakestUsed(weights),text:toPartner
          ? pick([
            `Podanie do ${partner.player.name} jest niedokładne — rywal je przecina.`,
            `Chcesz dograć do ${partner.player.name}, ale piłka idzie prosto pod nogi przeciwnika.`
          ])
          : pick([
          'Podanie jest niedokładne i rywal je przecina.',
          'Zagrywasz prosto pod nogi przeciwnika.',
          through?'Nie dostrzegasz właściwego momentu. Piłka przepada.':'Kolega nie jest w stanie opanować podania.'
        ])};
        A.stats.passesOk++;
        if(toPartner){
          // Natychmiastowy gol z tego podania ma dokładnie tę samą szansę, co
          // przy zwykłym podaniu. Wartością „oddaj akcję" jest przejęcie
          // sytuacji przez kolegę, a nie lepsza konwersja — wcześniejszy,
          // dwukrotnie wyższy próg był ukrytym mnożnikiem goli w duecie.
          const assistP=clamp(.018+(25-ctx.distance)*.004+attackBoost*.35,0,.18);
          if(ctx.distance<28&&chance(assistP)) return {end:true,assist:true,partnerGoalSeatId:partner.id,rating:+.70,text:pick([
            `Dogrywasz do ${partner.player.name} — ten kończy akcję golem! ASYSTA!`,
            `Piłka do ${partner.player.name} w idealnym momencie. GOL i asysta!`
          ])};
          const nextDist=Math.max(5,ctx.distance-rand(4,12));
          const nextDef=Math.max(0,ctx.defenders-1);
          const nextAllowed=['pass'];
          if(nextDef>0) nextAllowed.push('dribble');
          if(nextDist<=32) nextAllowed.push('shoot');
          const next=maybeAttachPartner({
            type:'ground',side:'home',distance:nextDist,defenders:nextDef,support:true,
            allowed:nextAllowed,requiresControl:false,
            // Bez premii do przewagi: podanie przesuwa akcję bliżej bramki i
            // zdejmuje obrońcę, ale nie dokłada bonusu, który narastałby przy
            // każdym kolejnym oddaniu piłki w tym samym łańcuchu.
            attackBoost:clamp(attackBoost,0,.24),
            fromPartnerPass:true,
            text:`${A.player.name} dogrywa do Ciebie. Jesteś ${nextDist} metrów od bramki. ${nextDef?`Pilnuje Cię ${nextDef} ${nextDef===1?'obrońca':'obrońców'}.`:'Masz przed sobą przestrzeń.'}`
          },partner);
          return {
            continue:true,
            handoffSeatId:partner.id,
            next,
            rating:+.18,
            text:`Podajesz do ${partner.player.name}. Piłka dochodzi czysto — teraz on decyduje.`
          };
        }
        const assistP=through
          ? clamp(.16+(34-ctx.distance)*.009+A.current.vision*.0022-ctx.defenders*.025+attackBoost*.70,.10,.70)
          : clamp(.018+(25-ctx.distance)*.004+attackBoost*.35,0,.18);
        if(ctx.distance<34&&chance(assistP)) return {end:true,assist:true,rating:+.65,text:pick([
          'Świetne podanie otwiera drogę do bramki. Kolega trafia — ASYSTA!',
          'Zagrywasz w idealnym momencie. Napastnik kończy akcję golem — ASYSTA!'
        ])};
        return {end:true,rating:+.12,text:through
          ? 'Podanie przecina linię obrony. Kolega przejmuje piłkę, lecz akcja nie kończy się golem.'
          : 'Pewne podanie do kolegi. Drużyna utrzymuje posiadanie.'};
      }
      function resolveDribble(ctx,secondary){
        if(ctx.defenders<=0) return {end:true,rating:-.04,text:'Nie ma już przed Tobą obrońcy do minięcia. Zatrzymujesz akcję zamiast podać lub strzelić.'};
        A.stats.dribbles++;
        const paceMove=secondary==='pace';
        const fancy=['cruyff','zidane','nutmeg','step'].includes(secondary);
        const weights=paceMove
          ? {pace:.45,dribbling:.30,control:.15,strength:.10}
          : {dribbling:.38,flair:.32,control:.20,bothFeet:.10};
        const difficulty=ctx.defenders*6+(fancy?4:0);
        const p=skillChance(weights,difficulty,paceMove?.02:(fancy?-.05:.03));
        useAttributes(Object.keys(weights),fancy?.46:.36);
        const roll=rng();
        if(roll>p){
          // Faul w polu karnym. Jedyny moment, w którym karny pojawia się
          // w trakcie gry, a nie dopiero w serii po dogrywce.
          if(drama&&ctx.distance<=18&&chance(.30)){
            return {
              continue:true,
              next:makePenaltyContext(`Obrońca ścina Cię w polu karnym. SĘDZIA WSKAZUJE NA WAPNO! Podchodzisz do piłki przy ${homeGoals}:${awayGoals}.`),
              rating:+.30,
              text:'Wchodzisz w obrońcę, ten spóźnia się z nogą — RZUT KARNY!'
            };
          }
          return {end:true,turnover:true,rating:-.24,flashKey:weakestUsed(weights),text:paceMove
            ? 'Brakuje Ci szybkości. Obrońca dotrzymuje kroku i zabiera piłkę.'
            : 'Zwód nie wychodzi. Bierzesz na siebie jednego rywala za dużo i tracisz piłkę.'};
        }
        A.stats.dribblesOk++;
        const beaten=Math.min(ctx.defenders,fancy&&chance(.32)?2:1);
        const next={...ctx,distance:Math.max(5,ctx.distance-rand(5,10)),defenders:Math.max(0,ctx.defenders-beaten),requiresControl:false};
        next.dribblesInSequence=(ctx.dribblesInSequence||0)+1;
        next.attackBoost=clamp((ctx.attackBoost||0)+.07*beaten,0,.24);
        next.allowed=['pass'];
        if(next.defenders>0) next.allowed.push('dribble');
        if(next.distance<=30) next.allowed.push('shoot');
        next.text=next.defenders
          ?`Po udanym dryblingu masz ${next.distance} metrów do bramki i ${next.defenders} ${next.defenders===1?'obrońcę':'obrońców'} przed sobą. Kolejny strzał lub podanie będzie łatwiejsze.`
          :`Mijasz ostatniego obrońcę. Masz ${next.distance} metrów do bramki i otwartą drogę; strzał lub podanie dostaje wyraźny bonus.`;
        return {continue:true,next,rating:+.22,text:beaten===2?'Znakomity zwód! Mijasz dwóch rywali i tworzysz przewagę.':'Mijasz obrońcę i tworzysz sobie lepszą pozycję do następnego zagrania.'};
      }
      function resolveShot(ctx,volley,secondary){
        A.stats.shots++;
        const power=secondary==='powerShot';
        const weights=power
          ? (volley
            ? {shooting:.38,strength:.30,control:.14,positioning:.10,bothFeet:.08}
            : {shooting:.42,strength:.32,positioning:.12,control:.08,bothFeet:.06})
          : (volley
            ? {shooting:.32,control:.28,flair:.16,bothFeet:.14,positioning:.10}
            : {shooting:.36,control:.24,positioning:.18,bothFeet:.14,flair:.08});
        useAttributes(Object.keys(weights),power?.50:.41);
        const avg=Object.entries(weights).reduce((s,[k,w])=>s+A.current[k]*w,0);
        const defenders=Math.max(0,Number(ctx.defenders)||0);
        const shotPenalty=Math.max(0,ctx.distance-10)*.85+defenders*4.5+(volley?5:0)+(power?1.5:-1);
        const attackBoost=clamp(ctx.attackBoost||0,0,.24);
        // Liczba obrońców ma być odczuwalna, zwłaszcza przy czystej pozycji.
        // Sama liniowa kara nie dawała wystarczającej różnicy między 0 i 1.
        const clearLaneBonus=defenders===0?.12:defenders===1?.055:0;
        const crowdPenalty=defenders>=3?.025*(defenders-2):0;
        let goalP=(1/(1+Math.exp(-(avg-A.rivalRating-shotPenalty)/10)))*(power?.62:.56)+attackBoost*.55;
        goalP=clamp(goalP+clearLaneBonus-crowdPenalty,.025,.74);
        const clearTargetBonus=defenders===0?.08:defenders===1?.035:0;
        const onTargetP=clamp(.57+(A.current.shooting-A.rivalRating)*.006-Math.max(0,ctx.distance-12)*.008-defenders*.025-(volley?.05:0)+(power?-.08:.10)+attackBoost*.45+clearTargetBonus,.18,.94);
        const roll=rng(), onTarget=roll<onTargetP;
        if(roll<goalP){
          const spectacular=volley||(A.current.flair>=22&&chance(.28));
          return {end:true,goal:true,rating:+1,text:power
            ?'Uderzasz z całej siły. Bramkarz nie zdąża zareagować — GOL!'
            :(spectacular?'Fantastyczne techniczne uderzenie! Piłka wpada w górny róg — GOL!':'Mierzysz precyzyjnie obok bramkarza — GOL!')};
        }
        if(onTarget){ A.stats.shotsOn++; return {end:true,rating:+.05,text:power
          ?'Mocny strzał jest celny, ale bramkarz odbija piłkę.'
          :'Techniczny strzał jest celny, ale bramkarz sięga piłki.'}; }
        return {end:true,rating:-.12,flashKey:power?'strength':'shooting',text:power
          ?'Siłowe uderzenie jest niecelne.'
          :(ctx.distance>28?'Próbujesz technicznie z dystansu, lecz piłka mija bramkę.':'Techniczne uderzenie mija bramkę.')};
      }
      function resolveHeaderShot(ctx){
        A.stats.shots++;
        const weights={heading:.48,positioning:.22,strength:.20,control:.10};
        useAttributes(Object.keys(weights),.42);
        const avg=Object.entries(weights).reduce((s,[k,w])=>s+A.current[k]*w,0);
        const headerPenalty=Math.max(0,ctx.distance-7)*1.05+ctx.defenders*5;
        const goalP=clamp((1/(1+Math.exp(-(avg-A.rivalRating-headerPenalty)/10)))*.50,.02,.52);
        const onTargetP=clamp(.52+(A.current.heading-A.rivalRating)*.006-Math.max(0,ctx.distance-8)*.009-ctx.defenders*.025,.16,.82);
        const roll=rng();
        if(roll<goalP) return {end:true,goal:true,rating:+1,text:'Wyskakujesz najwyżej. Mocna główka wpada do siatki — GOL!'};
        if(roll<onTargetP){ A.stats.shotsOn++; return {end:true,rating:+.04,text:'Dobra główka, ale bramkarz broni.'}; }
        return {end:true,rating:-.14,flashKey:'heading',text:'Źle składasz się do główki i piłka przelatuje obok bramki.'};
      }
      function resolveHeaderPass(ctx,secondary){
        A.stats.passes++;
        const long=secondary==='longHeader';
        const weights={heading:.55,positioning:.15,vision:.15,strength:.15};
        const p=skillChance(weights,ctx.defenders*1.6+(long?3:0),long?.01:.14);
        useAttributes(Object.keys(weights),long?.34:.25);
        const roll=rng();
        if(roll>p) return {end:true,turnover:true,rating:-.16,flashKey:'heading',text:'Główkujesz niedokładnie. Piłka trafia do przeciwnika.'};
        A.stats.passesOk++;
        if(ctx.distance<18&&chance(.075+A.current.vision*.0013)) return {end:true,assist:true,rating:+.65,text:'Zgrywasz piłkę głową wprost do kolegi. Strzał i gol — ASYSTA!'};
        return {end:true,rating:+.13,text:'Dobre zgranie głową. Kolega utrzymuje piłkę.'};
      }

      // ---- rzut karny jako minigra ---------------------------------------

      // Bramkarz dostaje wylosowaną stronę interwencji i zasięg zależny od
      // swojej klasy. Gracz widzi tylko bramkę, celownik i pasek mocy — strona
      // bramkarza pozostaje ukryta do samego uderzenia.
      function makePenaltyContext(text,round=null){
        const keeperSkill=clamp(A.rivalRating,30,99);
        const accuracy=clamp((A.current.shooting*.5+A.current.setPiece*.25+A.current.control*.25)||A.player.overall,10,99);
        return {
          type:'penalty',side:'home',distance:11,defenders:0,support:false,
          allowed:['shoot'],requiresControl:false,
          penalty:{
            dive:pick(['left','left','right','right','center','center']),
            // Zasięg w jednostkach szerokości bramki. Nawet światowy bramkarz
            // nie sięga do samego okna — precyzja zawsze wygrywa z refleksem.
            reach:clamp(.155+(keeperSkill-60)*.0038,.09,.32),
            // Elita potrafi przeczytać zamiar strzelca tuż przed uderzeniem.
            readChance:clamp((keeperSkill-70)*.008,0,.18),
            aimCycleMs:Math.round(clamp(1500-(accuracy-50)*6,900,1800)),
            powerCycleMs:Math.round(clamp(1150-(accuracy-50)*4,700,1400)),
            spread:clamp(.115-(accuracy-50)*.0009,.035,.16),
            round
          },
          text
        };
      }

      function resolvePenaltyMinigame(ctx,aim){
        const info=ctx.penalty||{};
        // Karny podyktowany w trakcie gry liczy się do wyniku i do statystyk.
        // Ten sam kod obsługuje kolejkę w serii po dogrywce, gdzie bramki
        // meczowej nie ma.
        const inMatch=!info.round;
        if(inMatch) A.stats.shots++;
        if(A.player.position!=='GK') useAttributes(['shooting','control','setPiece'],.22);

        // Współrzędne 0…1 obejmują cały poligon (z marginesem poza bramką).
        // Samo „okno” bramki siedzi w środku — dzięki temu da się wizualnie
        // przestrzelić w bok / nad poprzeczkę albo trafić w drewno.
        const GOAL_L=.14, GOAL_R=.86, GOAL_T=.16, GOAL_B=1;
        const POST=.028;
        const mouthW=GOAL_R-GOAL_L;
        const mouthH=GOAL_B-GOAL_T;
        const toMouth=(x,y)=>({
          x:clamp((x-GOAL_L)/mouthW, -0.4, 1.4),
          y:clamp((y-GOAL_T)/mouthH, -0.6, 1.2)
        });
        const classify=(x,y)=>{
          const inX=x>=GOAL_L-POST && x<=GOAL_R+POST;
          const inY=y>=GOAL_T-POST && y<=GOAL_B+0.02;
          if(y<GOAL_T-POST) return 'over';
          if(x<GOAL_L-POST || x>GOAL_R+POST) return 'wide';
          // Pas poprzeczki / słupków — drewno, nie gol.
          if(y<GOAL_T && inX) return 'post';
          if(x<GOAL_L && inY) return 'post';
          if(x>GOAL_R && inY) return 'post';
          return 'in';
        };

        // Widok uderzenia dla UI: gdzie poleciała piłka i w którą stronę
        // rzucił się bramkarz. Dzięki temu interfejs może pokazać strzał,
        // zanim pojawi się jego opis.
        const view=(shotX,shotY,dive,outcome)=>({shotX,shotY,dive,outcome,panenka:!!aim.panenka});

        if(aim.panenka){
          // Panenka to popis, nie auto-gol: bramkarz musi iść w róg, podcinka
          // musi wyjść, a nawet wtedy jest spora szansa, że zdąży wrócić.
          const px=.5, pySaved=.55, pySoft=.78, pyGoal=.48;
          if(info.dive==='center'){
            return {end:true,penaltyScored:false,rating:-.60,flashKey:'shooting',penaltyView:view(px,pySaved,'center','saved'),text:'PANENKA... i bramkarz nawet nie drgnął. Łapie piłkę na wysokości pasa. Kompromitacja.'};
          }
          const softFail=clamp(.30-(A.current.flair+A.current.control)/2*.0010,.20,.34);
          if(chance(softFail)){
            return {end:true,penaltyScored:false,rating:-.55,flashKey:'flair',penaltyView:view(px,pySoft,info.dive,'saved'),text:'PANENKA... podcinasz piłkę zbyt słabo. Toczy się prosto w ręce wracającego bramkarza.'};
          }
          // Po rzucie w róg nadal trzeba „wygrać” panenkę — ok. 30% goli łącznie.
          const finishChance=clamp(.52+(A.current.flair+A.current.control)/2*.0006,.45,.58);
          if(!chance(finishChance)){
            return {end:true,penaltyScored:false,rating:-.48,flashKey:'flair',penaltyView:view(px,pySoft,info.dive,'saved'),text:'PANENKA... bramkarz zdążył wrócić ze skoku i zgarnia piłkę. Ryzykowna gra nie wyszła.'};
          }
          return {end:true,goal:inMatch,penaltyScored:true,rating:+.50,penaltyView:view(px,pyGoal,info.dive,'goal'),text:'PANENKA! Bramkarz rzuca się w róg, a piłka spokojnie opada do środka bramki. Trybuny oszalały!'};
        }

        const power=clamp(Number(aim.power)||0,0,1);
        const aimX=clamp(Number(aim.aimX),0,1);
        const aimY=clamp(Number(aim.aimY),0,1);
        // Rozrzut rośnie z mocą i z tym, jak blisko krawędzi okna celujesz.
        const mouth=toMouth(aimX,aimY);
        const edge=Math.max(0,Math.abs(mouth.x-.5)-.22)+Math.max(0,.36-mouth.y)*.7
          +Math.max(0,-mouth.x)*.8+Math.max(0,mouth.x-1)*.8+Math.max(0,-mouth.y)*1.1;
        const spread=(Number.isFinite(info.spread)?info.spread:.1)*(.5+power*.95+edge*1.35);
        const shotX=clamp(aimX+(rng()*2-1)*spread, -0.05, 1.05);
        const shotY=clamp(aimY+(rng()*2-1)*spread*.8, -0.08, 1.05);
        const hit=classify(shotX,shotY);

        if(hit==='wide'){
          return {end:true,penaltyScored:false,rating:-.42,flashKey:'shooting',
            penaltyView:view(shotX,shotY,info.dive,'wide'),
            text:`Piłka mija bramkę ${shotX<.5?'z lewej':'z prawej'} strony! Karny zmarnowany.`};
        }
        if(hit==='over'){
          return {end:true,penaltyScored:false,rating:-.42,flashKey:'shooting',
            penaltyView:view(shotX,shotY,info.dive,'over'),
            text:'Piłka leci wysoko nad poprzeczką. Karny zmarnowany!'};
        }
        if(hit==='post'){
          const wood=shotY<GOAL_T?'poprzeczkę':(shotX<.5?'lewy słupek':'prawy słupek');
          return {end:true,penaltyScored:false,rating:-.35,flashKey:'shooting',
            penaltyView:view(shotX,shotY,info.dive,'post'),
            text:`SŁUPEK! Piłka trafia w ${wood} i wraca w pole. Karny niewykorzystany.`};
        }

        const inMouth=toMouth(shotX,shotY);
        // Bramkarz klasy światowej bywa w stanie przeczytać zamiar strzelca.
        const read=chance(info.readChance||0);
        const dive=read?(inMouth.x<.42?'left':inMouth.x>.58?'right':'center'):(info.dive||'center');
        const keeperX=dive==='left'?.20:dive==='right'?.80:.50;
        const keeperY=.58;
        // Bramka jest trzy razy szersza niż wyższa, więc pion waży mniej.
        const gap=Math.hypot(inMouth.x-keeperX,(inMouth.y-keeperY)*.45);
        const reach=(Number.isFinite(info.reach)?info.reach:.18)*(1-power*.30);

        // Wolne uderzenie w środek bramkarz często zatrzymuje nogami, nawet gdy
        // zdążył już rzucić się w róg. Bez tego najlepszą strategią byłoby
        // spokojne toczenie piłki na środek.
        if(Math.abs(inMouth.x-.5)<.20&&inMouth.y>.45){
          const legs=clamp((.62-power)*.95,0,.55)*(1-Math.abs(inMouth.x-.5)/.20);
          if(chance(legs)){
            return {end:true,penaltyScored:false,rating:-.50,flashKey:'shooting',
              penaltyView:view(shotX,shotY,dive,'saved'),
              text:'Za wolno i za blisko środka. Bramkarz leci w róg, ale zostawia nogę — piłka odbija się od jego łydki!'};
          }
        }

        if(gap<=reach){
          const heroic=read?' Czytał to od początku.':'';
          return {end:true,penaltyScored:false,rating:-.50,flashKey:'shooting',
            penaltyView:view(shotX,shotY,dive,'saved'),
            text:`OBRONIONY! Bramkarz rzuca się w ${dive==='left'?'lewy róg':dive==='right'?'prawy róg':'środek'} i wybija piłkę.${heroic}`};
        }
        const corner=inMouth.y<.35&&(inMouth.x<.22||inMouth.x>.78);
        const wrongWay=(dive==='left'&&inMouth.x>.6)||(dive==='right'&&inMouth.x<.4);
        return {end:true,goal:inMatch,penaltyScored:true,rating:corner?+.42:+.28,
          penaltyView:view(shotX,shotY,dive,'goal'),
          text:corner
            ?'GOL! Piłka wpada pod samą poprzeczkę. Bramkarz nie miał tam czego szukać!'
            :wrongWay
              ?'GOL! Bramkarz rzuca się w przeciwną stronę. Piłka spokojnie ląduje w siatce.'
              :'GOL! Uderzenie za mocne i za dokładne. Bramkarz tylko odprowadza piłkę wzrokiem.'};
      }

      function resolvePenaltyShot(secondary){
        const options={
          panenka:{label:'PANENKA',chance:.30},
          penaltyLeftTop:{label:'LEWY GÓRNY RÓG',chance:.75},
          penaltyLeftBottom:{label:'LEWY DOLNY RÓG',chance:.75},
          penaltyRightTop:{label:'PRAWY GÓRNY RÓG',chance:.75},
          penaltyRightBottom:{label:'PRAWY DOLNY RÓG',chance:.75},
          penaltyCenterPower:{label:'ŚRODEK Z CAŁEJ SIŁY',chance:.75}
        };
        const option=options[secondary]||options.penaltyLeftTop;
        if(A.player.position!=='GK') useAttributes(['shooting','control'],.22);
        const scored=chance(option.chance);
        return scored
          ?{end:true,penaltyScored:true,rating:+.20,text:`${option.label}! GOL! Karny wykorzystany.`}
          :{end:true,penaltyScored:false,rating:-.18,flashKey:A.player.position==='GK'?'goalkeeping':'shooting',text:`${option.label}! NIE MA GOLA! Bramkarz broni albo piłka mija bramkę.`};
      }

      function resolveGoalkeeper(ctx,secondary){
        const timing=secondary&&typeof secondary==='object'?secondary:{};
        const first=Number(timing.first??timing.vertical);
        const second=Number(timing.second??timing.horizontal);
        const tolerance=Math.max(.001,Number(ctx.tolerance)||.08);
        const firstError=Number.isFinite(first)?Math.abs(clamp(first,0,1)-.5):1;
        const secondError=Number.isFinite(second)?Math.abs(clamp(second,0,1)-.5):1;
        const maxError=Math.max(firstError,secondError);
        const saved=Number.isFinite(first)&&Number.isFinite(second)&&maxError<=tolerance;
        useAttributes(['goalkeeping'],.28);
        if(saved){
          A.stats.saves++;
          const precision=clamp(1-maxError/tolerance,0,1);
          // Relacja meczu — bez żargonu minigry („obie piłki w rękawicach").
          const saveLine=precision>=.72
            ?'Pewna parada — łapiesz strzał.'
            :precision>=.38
              ?'Sięgasz piłki i bronisz strzał.'
              :'W ostatniej chwili wybijasz piłkę z linii.';
          return {end:true,save:true,rating:+.32+precision*.18,text:`INTERWENCJA! ${saveLine}`};
        }
        A.stats.goalsConceded++;
        const noInput=!Number.isFinite(first)&&!Number.isFinite(second);
        return {end:true,opponentGoal:true,rating:-.48,flashKey:'goalkeeping',text:noInput
          ?`SPÓŹNIONA INTERWENCJA! Nie zdążyłeś zareagować. ${A.rivalTeamName} strzela gola.`
          :`SPÓŹNIONA INTERWENCJA! Nie sięgasz piłki. ${A.rivalTeamName} strzela gola.`};
      }

      function resolveSelection(ctx,selected,secondary){
        if(ctx.type==='goalkeeper') return resolveGoalkeeper(ctx,secondary);
        if(ctx.type==='penalty'){
          return drama&&secondary&&typeof secondary==='object'
            ?resolvePenaltyMinigame(ctx,secondary)
            :resolvePenaltyShot(secondary);
        }
        if(ctx.side==='away') return selected.has('tackle')?resolveTackle(ctx,secondary):resolveNoTackle();
        if(selected.has('setPiece')) return resolveSetPiece(ctx,selected,secondary);
        if(selected.has('header')) return selected.has('shoot')?resolveHeaderShot(ctx):resolveHeaderPass(ctx,secondary);
        if(selected.has('shoot')) return resolveShot(ctx,ctx.type==='high',secondary);
        if(selected.has('dribble')) return resolveDribble(ctx,secondary);
        if(selected.has('pass')) return resolvePass(ctx,secondary);
        return resolveHoldUp(ctx);
      }

      function applyActionResult(result){
        // Gole liczą się drużynie aktywnego miejsca — dla gracza z drużyny
        // gości „mój gol" podnosi wynik gospodarzy o zero, a gości o jeden.
        const myTeam=A.team;
        const rivalTeam=A.team==='home'?'away':'home';
        if(result.goal){ addGoal(myTeam); A.stats.goals++; A.stats.shotsOn++; }
        if(result.assist){
          addGoal(myTeam); A.stats.assists++;
          // Gol partnera z sesji po podaniu — asysta u podającego, gol u odbiorcy.
          if(result.partnerGoalSeatId){
            const finisher=seatById.get(String(result.partnerGoalSeatId));
            if(finisher&&finisher!==A){
              finisher.stats.goals++;
              finisher.stats.shotsOn++;
            }
          }
        }
        // Stratę po nieudanej interwencji bramkarz zapisał już w resolveGoalkeeper.
        if(result.opponentGoal) addGoal(rivalTeam,A);
        if(result.turnover) A.stats.turnovers++;
        let text=result.text;
        if(result.opponentChance&&chance(result.opponentChance)){
          addGoal(rivalTeam,A);
          text+=' Akcja kończy się golem dla rywala.';
        }
        A.stats.rating=clamp(A.stats.rating+(result.rating||0),1,10);
        return text;
      }

      // ---- toggle/sekcje pomocnicze do budowy UI (przeniesione z renderSkillButtons/renderSecondaryActions) --

      function toggleSkill(selectedArr,key){
        const selected=new Set(selectedArr);
        const ctx=pendingContext;
        if(!ctx) return [...selected];
        if(key==='setPiece'){
          if(ctx.type==='setpiece') selected.add(key);
          else { if(selected.has(key)) selected.delete(key); else selected.add(key); }
        } else if(key==='shoot'&&ctx.type==='high'){
          if(selected.has('shoot')) selected.delete('shoot'); else selected.add('shoot');
        } else if(key==='shoot'&&ctx.type==='setpiece'){
          selected.delete('pass'); selected.add('setPiece'); selected.add('shoot');
        } else if(key==='pass'&&ctx.type==='setpiece'){
          selected.delete('shoot'); selected.add('setPiece'); selected.add('pass');
        } else if(key==='shoot'&&ctx.type==='ground'){
          selected.clear(); selected.add('shoot');
        } else if(key==='header'){
          if(selected.has('header')) selected.delete('header');
          else { if(ctx.type!=='high') selected.clear(); selected.add('header'); }
        } else {
          selected.clear(); selected.add(key);
        }
        return [...selected];
      }

      function getSecondaryOptions(selectedArr){
        const selected=new Set(selectedArr);
        const ctx=pendingContext;
        if(!ctx) return [];
        // W trybie dramaturgii karny obsługuje własna minigra w UI, więc nie ma
        // tu żadnych przycisków z gotowymi procentami.
        const penaltyMini=!window.PPS?.features||window.PPS.features.isEnabled('penalty_minigame');
        if(ctx.type==='penalty'&&drama&&penaltyMini) return [];
        if(ctx.type==='penalty') return [
          ['panenka','Panenka — 30%'],
          ['penaltyLeftTop','Lewy górny róg — 75%'],
          ['penaltyLeftBottom','Lewy dolny róg — 75%'],
          ['penaltyRightTop','Prawy górny róg — 75%'],
          ['penaltyRightBottom','Prawy dolny róg — 75%'],
          ['penaltyCenterPower','Środek z całej siły — 75%']
        ];
        if(ctx.corner&&selected.has('setPiece')&&selected.has('pass')) return [['cornerNear','Na krótki słupek'],['cornerFar','Na długi słupek']];
        if(selected.has('pass')&&ctx.type!=='setpiece'){
          const opts=[['simple','Proste podanie'],['through','Prostopadłe podanie']];
          if(ctx.partnerSeatId&&ctx.partnerName && (!window.PPS?.features || window.PPS.features.isEnabled('partner_handoff'))){
            opts.unshift(['toPartner',`Oddaj akcję: ${ctx.partnerName}`]);
          }
          return opts;
        }
        if(selected.has('header')&&!selected.has('shoot')) return [['shortHeader','Krótka główka'],['longHeader','Długa główka']];
        if(selected.has('dribble')) return [
          ['pace','Użyj szybkości'],['body','Body swerve'],['side','Side step'],
          ['cruyff','Cruyff turn'],['zidane','Zidane spin'],['nutmeg','Nutmeg'],['step','Step over']
        ];
        if(selected.has('tackle')) return [
          ['normalTackle','Zwykły odbiór'],['aggressiveTackle','Agresywny odbiór']
        ];
        if(selected.has('shoot')&&!selected.has('header')) return [
          ['technicalShot','Strzał techniczny'],['powerShot','Strzał siłowy']
        ];
        if(ctx.type==='setpiece'&&selected.has('pass')) return [['setShort','Krótko'],['setCross','Dośrodkowanie']];
        return [];
      }

      function getTip(selectedArr,secondary){
        const s=new Set(selectedArr);
        const ctx=pendingContext;
        if(!ctx) return '';
        if(!s.size) return ctx.side==='home' ? 'Spróbujesz osłonić piłkę do czasu nadejścia wsparcia.' : 'Nie podejmiesz próby odbioru.';
        if(ctx.type==='penalty'&&drama) return 'Ustaw kierunek, wysokość i moc. Im mocniej uderzysz, tym trudniej bramkarzowi sięgnąć piłkę — i tym bardziej ucieka ona od punktu celowania.';
        if(ctx.type==='penalty') return secondary==='panenka'
          ?'Panenka jest popisowa, ale rzadko wychodzi — ok. 30% szans na gola.'
          :'Każdy klasyczny kierunek ma 75% szans na gola.';
        if(s.has('setPiece')&&s.has('shoot')) return secondary==='powerShot'
          ?'Mocne uderzenie ze stałego fragmentu: liczą się głównie stałe fragmenty, strzał i siła. Większa moc, mniejsza celność.'
          :'Techniczne uderzenie ze stałego fragmentu: liczą się głównie stałe fragmenty, strzał, kontrola i obie nogi. Większa celność.';
        if(ctx.corner&&s.has('setPiece')&&s.has('pass')) return secondary==='cornerFar'
          ?'Dośrodkujesz rzut rożny na długi słupek.'
          :'Dośrodkujesz rzut rożny na krótki słupek.';
        if(s.has('setPiece')&&s.has('pass')) return 'Dograsz piłkę ze stałego fragmentu.';
        if(s.has('setPiece')) return 'Wykonasz stały fragment podaniem.';
        if(s.has('header')&&s.has('shoot')) return 'Jeśli dojdziesz do piłki, uderzysz głową na bramkę.';
        if(s.has('header')) return 'Jeśli dojdziesz do piłki, zgrasz ją głową do kolegi.';
        if(s.has('shoot')&&ctx.type==='high') return secondary==='powerShot'
          ?'Siłowy wolej: większe znaczenie mają strzał i siła; łatwiej o mocne wykończenie, trudniej trafić w bramkę.'
          :'Techniczny wolej: większe znaczenie mają kontrola, strzał, finezja i obie nogi; łatwiej trafić w bramkę.';
        if(s.has('shoot')) return secondary==='powerShot'
          ?'Strzał siłowy: większe znaczenie mają siła i strzał. Ma większą moc, ale jest mniej celny.'
          :'Strzał techniczny: większe znaczenie mają kontrola, strzał, ustawianie i obie nogi. Jest celniejszy.';
        if(s.has('dribble')) return secondary==='pace' ? 'Spróbujesz minąć rywali szybkością.' : 'Spróbujesz technicznego zwodu.';
        if(s.has('pass')) return secondary==='toPartner'
          ?`Dograsz do ${ctx.partnerName||'partnera z sesji'}. Lekko pewniejsze zagranie — znacie się z boiska. Przy udanym podaniu sytuacja przechodzi na niego i zużywa jego przydział akcji, nie Twój.`
          :secondary==='through'
          ?'Trudniejsze podanie w wolną przestrzeń. Skuteczność zależy od podania, wizji, presji i odległości; udane zagranie daje dużą szansę na gola kolegi.'
          :'Bezpieczniejsze, krótkie podanie.';
        if(s.has('tackle')) return secondary==='aggressiveTackle'
          ?'Agresywny odbiór jest skuteczniejszy, ale zwiększa ryzyko żółtej i czerwonej kartki.'
          :'Zwykły odbiór jest bezpieczniejszy, ale mniej skuteczny niż agresywny.';
        return 'Wybierz akcję.';
      }

      // ---- grywalna dogrywka i seria rzutów karnych -------------------

      function startExtraTime(){
        extra=true;
        matchPhase='extra';
        beats.push(...buildExtraTimeBeats());
        minute=90;
        return {
          type:'phase',minute,
          text:'REMIS PO 90 MINUTACH — zaczyna się dogrywka. Grasz dalej od 91. do 120. minuty.',
          score:score()
        };
      }

      function startPenalties(){
        penalties=true;
        matchPhase='penalties';
        minute=120;
        // Do serii podchodzi każdy, kto skończył mecz na boisku — komunikat
        // opisuje sytuację lokalnego gracza.
        const localKicks=localSeat.entered&&!localSeat.sentOff;
        if(drama){
          // Seria nie jest już rozstrzygana jedną pętlą. Każde uderzenie jest
          // osobnym zdarzeniem, więc UI może je pokazywać po kolei.
          shootout={home:0,away:0,round:1,turn:'home',kicks:[],decided:false};
          return {
            type:'phase',minute,minuteLabel:'karne',
            text:localKicks
              ?'DOGRYWKA NIE ROZSTRZYGNĘŁA MECZU — seria rzutów karnych. Twoja kolejka to trzecie uderzenie.'
              :'DOGRYWKA NIE ROZSTRZYGNĘŁA MECZU — seria rzutów karnych. Nie możesz strzelać, bo nie ma Cię na boisku.',
            score:score(),shootout:shootoutView()
          };
        }
        if(localKicks){
          A=localSeat;
          pendingContext={
            type:'penalty',side:'home',distance:11,defenders:0,support:false,
            allowed:['shoot'],requiresControl:false,seatId:localSeat.id,
            text:`Seria rzutów karnych. Podchodzisz do piłki jako jeden ze strzelców ${localSeat.myTeamName}. Wybierz sposób uderzenia.`
          };
        }
        return {
          type:'phase',minute,
          text:localKicks
            ?'DOGRYWKA NIE ROZSTRZYGNĘŁA MECZU — seria rzutów karnych. Za chwilę wykonasz swoją jedenastkę.'
            :'DOGRYWKA NIE ROZSTRZYGNĘŁA MECZU — seria rzutów karnych. Nie możesz strzelać, bo nie ma Cię na boisku.',
          score:score()
        };
      }

      // ---- seria karnych rozgrywana strzał po strzale ---------------------

      function shootoutView(){
        if(!shootout) return null;
        return {
          home:shootout.home,away:shootout.away,round:shootout.round,
          suddenDeath:shootout.round>5,decided:shootout.decided,
          kicks:shootout.kicks.map(kick=>({team:kick.team,scored:kick.scored,byPlayer:kick.byPlayer}))
        };
      }

      function shootoutKickChance(team){
        return team==='home'
          ?clamp(.75+(homeEffective-awayEffective)*.0018,.64,.86)
          :clamp(.75+(awayEffective-homeEffective)*.0018,.64,.86);
      }

      // Seria kończy się w momencie, w którym druga drużyna nie ma już jak
      // odrobić straty — tak jak w prawdziwym meczu, a nie zawsze po pięciu
      // pełnych kolejkach.
      function shootoutDecided(){
        const homeTaken=shootout.kicks.filter(kick=>kick.team==='home').length;
        const awayTaken=shootout.kicks.filter(kick=>kick.team==='away').length;
        if(shootout.round>5&&homeTaken===awayTaken) return shootout.home!==shootout.away;
        const homeLeft=Math.max(0,5-homeTaken),awayLeft=Math.max(0,5-awayTaken);
        if(shootout.home>shootout.away+awayLeft) return true;
        if(shootout.away>shootout.home+homeLeft) return true;
        return homeTaken>=5&&awayTaken>=5&&shootout.home!==shootout.away;
      }

      // Człowiek bije trzecią jedenastkę swojej drużyny, a jeśli seria wejdzie
      // w nagłą śmierć — także jej pierwsze uderzenie. Przy kilku ludziach
      // w jednym składzie podchodzi pierwszy z nich (kolejność miejsc).
      function shootoutSeatTurn(){
        if(shootout.round!==3&&shootout.round!==6) return null;
        return seats.find(seat=>seat.team===shootout.turn&&seat.entered&&!seat.sentOff)||null;
      }

      function registerShootoutKick(team,scored,byPlayer){
        if(scored){ if(team==='home') shootout.home++; else shootout.away++; }
        shootout.kicks.push({team,round:shootout.round,scored,byPlayer});
        const roundLabel=shootout.round>5?'Nagła śmierć':`Kolejka ${shootout.round}`;
        const kickerName=team==='home'?homeName:opponent.name;
        const text=byPlayer?null:`${roundLabel} — ${kickerName}: ${scored?'GOL':'NIE TRAFIA'}. Stan serii ${shootout.home}:${shootout.away}.`;
        if(team==='home') shootout.turn='away';
        else { shootout.turn='home'; shootout.round++; }
        shootout.decided=shootoutDecided();
        return {
          type:'shootout-kick',minute,minuteLabel:'karne',
          // „my/opp" jest liczone z perspektywy lokalnego gracza, żeby UI
          // podświetlało właściwą stronę także w meczu wspólnym.
          team:team===localSeat.team?'my':'opp',scored,byPlayer,text,
          score:score(),shootout:shootoutView()
        };
      }

      function advanceShootout(){
        if(shootout.decided) return finishMatch({home:shootout.home,away:shootout.away});
        const kicker=shootoutSeatTurn();
        if(kicker){
          A=kicker;
          const roundLabel=shootout.round>5?'nagła śmierć':`kolejka ${shootout.round}`;
          pendingContext=makePenaltyContext(
            `Seria rzutów karnych, ${roundLabel}. Stan ${shootout.home}:${shootout.away}. ${kicker===localSeat?'Idziesz po piłkę — cały stadion patrzy na Ciebie.':`Do piłki podchodzi ${kicker.player.name}.`}`,
            shootout.round
          );
          pendingContext.seatId=kicker.id;
          awaitingChoice=true;
          return {
            type:'decision',minute,minuteLabel:'karne',seatId:kicker.id,
            text:pendingContext.text,context:pendingContext,
            score:score(),shootout:shootoutView()
          };
        }
        return registerShootoutKick(shootout.turn,chance(shootoutKickChance(shootout.turn)),false);
      }

      function simulateShootout(){
        let home=0,away=0;
        const homeKick=clamp(.75+(homeEffective-awayEffective)*.0018,.64,.86);
        const awayKick=clamp(.75+(awayEffective-homeEffective)*.0018,.64,.86);
        const homeSeatResult=seats.find(s=>s.team==='home'&&s.penaltyPlayerResult!==null)?.penaltyPlayerResult??null;
        const awaySeatResult=seats.find(s=>s.team==='away'&&s.penaltyPlayerResult!==null)?.penaltyPlayerResult??null;
        for(let i=0;i<5;i++){
          const homeScored=(i===2&&homeSeatResult!==null)?homeSeatResult:chance(homeKick);
          if(homeScored) home++;
          const awayScored=(i===2&&awaySeatResult!==null)?awaySeatResult:chance(awayKick);
          if(awayScored) away++;
        }
        let sudden=0;
        while(home===away&&sudden<10){
          if(chance(homeKick)) home++;
          if(chance(awayKick)) away++;
          sudden++;
        }
        if(home===away){
          if(chance(clamp(.5+(homeEffective-awayEffective)/260,.36,.64))) home++;
          else away++;
        }
        penaltyScore={home,away};
        return penaltyScore;
      }

      // Parametr celowo nie nazywa się `shootout` — przesłaniałby stan serii
      // trzymany w domknięciu meczu.
      function finishMatch(shootoutResult=null){
        const matchGf=homeGoals,matchGa=awayGoals;
        const matchEndMinute=extra?120:90;
        // Dorobek każdego miejsca liczony jest osobno — wspólny mecz zwraca
        // po jednym komplecie na uczestnika.
        const seatResult=seat=>{
          if(seat.entered&&!Number.isFinite(seat.exitMinute)) seat.exitMinute=matchEndMinute;
          const minutes=seat.entered
            ?clamp((Number.isFinite(seat.exitMinute)?seat.exitMinute:matchEndMinute)-(Number.isFinite(seat.entryMinute)?seat.entryMinute:0),0,matchEndMinute)
            :0;
          const keeper=seat.player.position==='GK'&&seat.entered;
          return {
            myAppearance:seat.entered?1:0,
            myEntryMinute:seat.entered?seat.entryMinute:null,
            myExitMinute:seat.entered?seat.exitMinute:null,
            myDismissalMinute:seat.dismissalMinute,
            myMinutes:minutes,
            myGoals:seat.stats.goals,myAssists:seat.stats.assists,mySaves:seat.stats.saves,
            myYellowCards:seat.stats.yellowCards,myRedCards:seat.stats.redCards,
            myGoalsConceded:keeper?seat.stats.goalsConceded:0,
            myCleanSheet:keeper&&seat.stats.goalsConceded===0?1:0
          };
        };
        const bySeat={};
        seats.forEach(seat=>{
          bySeat[seat.id]={
            seatId:seat.id,team:seat.team,name:seat.player.name,...seatResult(seat)
          };
        });
        const localStats=seatResult(localSeat);

        let gf=matchGf,ga=matchGa;
        const notes=[];
        if(shootoutResult){
          // gf/ga zachowują rozstrzygnięcie dla istniejącej drabinki, zaś
          // matchGf/matchGa są prawdziwym wynikiem po 120 minutach do UI.
          if(shootoutResult.home>shootoutResult.away) gf++;
          else ga++;
          notes.push(`Rzuty karne: ${homeName} ${shootoutResult.home}:${shootoutResult.away} ${opponent.name}.`);
        }
        finalResult={
          gf,ga,matchGf,matchGa,extra,penalties,
          penaltyScore:shootoutResult?{...shootoutResult}:null,
          winner:gf>ga?'home':ga>gf?'away':null,
          // Pola „my*" opisują lokalnego gracza — reszta kariery czyta je
          // dokładnie tak jak przed wprowadzeniem miejsc.
          ...localStats,
          playerPatch:{},
          // Dorobek wszystkich miejsc — używany tylko przez wspólne mecze co-opu.
          seatId:localSeat.id,
          bySeat
        };
        finished=true;
        return {type:'finished',result:finalResult,notes,score:score()};
      }

      // ---- API sesji -----------------------------------------------------

      return {
        meta:{
          // Pola „moje" opisują miejsce lokalnego gracza — reszta gry i UI
          // czytają je tak samo jak przed wprowadzeniem miejsc.
          role:localSeat.role,roleText:localSeat.roleText,subMinute:localSeat.subMinute,
          goalkeeperEmergencyEntry:localSeat.goalkeeperEmergencyEntry,knockout,drama,
          home:{name:homeName,rating:homeRating,effectiveRating:homeEffective,nssClass:homeNss},
          away:{name:opponent.name,rating:opponent.rating,effectiveRating:awayEffective,nssClass:awayNss},
          totalBeats:beats.length,
          personalTarget:localSeat.personalTarget,involvementPlan:localSeat.involvementPlan,
          localSeatId:localSeat.id,
          seats:seats.map(seat=>({
            id:seat.id,team:seat.team,name:seat.player.name,position:seat.player.position,
            overall:seat.player.overall,role:seat.role,roleText:seat.roleText,
            teamName:seat.myTeamName
          }))
        },
        // Nazwana, żeby poligon mógł przewinąć zdarzenie tła i sięgnąć po
        // kolejne bez emitowania go na zewnątrz.
        next: function nextEvent(){
          if(finished) return {type:'finished',result:{...finalResult},notes:[],score:score()};
          if(awaitingChoice) throw new Error('Najpierw wybierz decyzję przez choose(...).');

          if(pendingContext){
            awaitingChoice=true;
            return {type:'decision',minute,minuteLabel:currentMinuteLabel,seatId:A.id,text:pendingContext.text,context:pendingContext,score:score()};
          }
          if(matchPhase==='penalties'){
            return drama?advanceShootout():finishMatch(simulateShootout());
          }
          if(beatIndex>=beats.length){
            // Doliczony czas dopisujemy dopiero po ostatnim regulaminowym
            // zdarzeniu, bo dopiero wtedy znany jest wynik, o który się gra.
            if(drama&&matchPhase==='regulation'&&!stoppageAdded){
              stoppageAdded=true;
              const stoppage=buildStoppageBeats();
              if(stoppage.list.length){
                beats.push(...stoppage.list);
                minute=90;
                currentMinuteLabel='90';
                return {
                  type:'phase',minute,minuteLabel:'90',
                  text:`Sędzia techniczny podnosi tablicę: ${stoppage.added} minuty doliczonego czasu.`,
                  score:score()
                };
              }
            }
            if(knockout&&homeGoals===awayGoals&&matchPhase==='regulation') return startExtraTime();
            if(knockout&&homeGoals===awayGoals&&matchPhase==='extra') return startPenalties();
            return finishMatch();
          }

          const beat=beats[beatIndex];
          // Wejścia z ławki idą w stałej kolejności miejsc — u każdego klienta
          // ten sam komunikat w tej samej minucie.
          const comingOn=seats.find(seat=>
            seat.role==='bench'&&!seat.entered&&Number.isFinite(seat.subMinute)&&beat.minute>=seat.subMinute
          );
          if(comingOn){
            comingOn.entered=true;
            comingOn.entryMinute=comingOn.subMinute;
            const mine=comingOn===localSeat;
            const who=mine?'Wchodzisz':`${comingOn.player.name} wchodzi`;
            const text=comingOn.player.position==='GK'
              ?(mine
                ?`${comingOn.subMinute}' Kontuzja podstawowego bramkarza! Wchodzisz między słupki.`
                :`${comingOn.subMinute}' Kontuzja podstawowego bramkarza — ${comingOn.player.name} wchodzi między słupki.`)
              :`${comingOn.subMinute}' ${who} na boisko. Trener każe od razu wejść w rytm meczu.`;
            return {type:'substitution',minute:comingOn.subMinute,seatId:comingOn.id,text,score:score()};
          }
          beatIndex++;
          minute=beat.minute;
          currentMinuteLabel=beat.label||String(beat.minute);
          decayMomentum();

          // Kto bierze tę akcję: w trybie dramaturgii decyduje claimBeat,
          // bez niej przydział zapadł już przed pierwszym gwizdkiem.
          const owner=drama
            ?claimBeat(beat,beatIndex-1)
            :seats.find(seat=>
              seat.entered&&!seat.sentOff&&beat.personal===true
              &&(beat.personalSeats||[]).includes(seat.id));
          if(owner){
            A=owner;
            if(drama) A.personalUsed++;
            A.stats.personalEventsSeen++;
            const context=maybeAttachPartner(makeContext(beat));
            context.seatId=A.id;
            if(context.requiresControl){
              const controlResult=automaticControl(context);
              if(!controlResult.success){
                shiftMomentumForActive(-.12);
                return {type:'commentary',minute,minuteLabel:currentMinuteLabel,seatId:A.id,text:controlResult.text,goal:false,side:A.team===localSeat.team?'my':'opp',score:score(),flashKey:controlResult.flashKey};
              }
            }
            pendingContext=context;
            awaitingChoice=true;
            return {type:'decision',minute,minuteLabel:currentMinuteLabel,seatId:A.id,text:context.text,context,score:score()};
          }
          // Poligon ma pokazywać wyłącznie minigrę: żadnych akcji tła, a więc
          // i żadnych bramek sparingpartnera ani komentarza o tempie meczu.
          if(practiceDrill) return nextEvent();
          return resolveBackgroundBeat(beat);
        },
        // `seatId` jest opcjonalne: w meczu wspólnym pilnuje, że decyzja
        // przyszła od właściwego uczestnika (lockstep nie może się rozjechać).
        choose(selectedArr,secondary,seatId){
          if(!pendingContext||!awaitingChoice) throw new Error('Brak aktywnej decyzji.');
          if(seatId!=null&&String(seatId)!==A.id){
            throw new Error(`Ta sytuacja należy do miejsca ${A.id}, nie ${seatId}.`);
          }
          const ctx=pendingContext;
          const selected=new Set(selectedArr||[]);
          const actorSeatId=A.id;
          const result=resolveSelection(ctx,selected,secondary);
          const text=applyActionResult(result);
          const minuteForEvent=minute;
          awaitingChoice=false;

          let chained=false;
          if(result.continue&&A.chain<5){
            // Udane podanie do partnera z sesji przekazuje mu piłkę — kolejna
            // decyzja musi mieć jego seatId, inaczej lockstep się rozjedzie.
            if(result.handoffSeatId){
              const handoff=seatById.get(String(result.handoffSeatId));
              if(handoff&&handoff!==A){
                A=handoff;
                // Przejęta sytuacja kosztuje odbiorcę tyle samo, co własna akcja
                // z przydziału. Bez tego duet rozgrywał więcej sytuacji, niż
                // wynosi suma budżetów obu miejsc — czyli darmowe gole.
                if(drama) A.personalUsed++;
                A.stats.personalEventsSeen++;
              }
              A.chain=0;
              pendingContext=result.next;
            } else {
              A.chain++;
              pendingContext=maybeAttachPartner(result.next);
            }
            chained=true;
          } else {
            A.chain=0; pendingContext=null;
          }
          if(ctx.type==='penalty'){
            const actor=seatById.get(String(actorSeatId))||A;
            actor.penaltyPlayerResult=!!result.penaltyScored;
          }

          // Ocena zagrania jest już wyskalowana w resolve*, więc momentum
          // korzysta z tej samej liczby zamiast osobnej tabeli wag.
          // Momentum liczymy z perspektywy miejsca, które właśnie zagrało
          // (przed handoffem), żeby podanie nie „przesuwało” kredytu na partnera.
          const momentumSeat=seatById.get(String(actorSeatId))||A;
          const prevA=A;
          A=momentumSeat;
          shiftMomentumForActive(clamp((result.rating||0)*.4,-.5,.55));
          if(result.opponentGoal) shiftMomentumForActive(-.25);
          A=prevA;

          // Kolejka gracza w serii karnych trafia do tej samej tabeli, co
          // uderzenia rozstrzygane automatycznie.
          const shootoutStep=(drama&&shootout&&ctx.type==='penalty'&&ctx.penalty&&ctx.penalty.round)
            ?registerShootoutKick(momentumSeat.team,!!result.penaltyScored,true)
            :null;

          return {
            // seatId = kto właśnie zagrał (przed ewentualnym handoffem).
            // Po podaniu do partnera A wskazuje już odbiorcę — bez tego log
            // i atrybucja mieszały dorobek obu miejsc.
            type:'choice-result',minute:minuteForEvent,minuteLabel:shootoutStep?'karne':currentMinuteLabel,seatId:actorSeatId,
            effect:{kind:ctx.type==='goalkeeper'?(result.save?'goalkeeper-save':'goal-conceded'):ctx.type==='penalty'?(result.penaltyScored?'penalty-goal':'penalty-miss'):result.goal?'goal':result.assist?'assist':result.turnover?'turnover':'flavor',text},
            flashKey:result.flashKey||null,
            chained,
            // Łańcuch akcji: numer ogniwa i narosła przewaga, żeby UI mogło
            // pokazać, ile gracz już ugrał i co ryzykuje, ciągnąc dalej.
            chainDepth:chained?A.chain:0,
            chainBoost:chained?clamp(pendingContext.attackBoost||0,0,.24):0,
            penaltyView:result.penaltyView||null,
            shootout:shootoutStep?shootoutStep.shootout:null,
            score:score()
          };
        },
        timeoutChoice(){
          if(!pendingContext||!awaitingChoice) throw new Error('Brak aktywnej decyzji.');
          if(pendingContext.type==='penalty'){
            const inShootout=drama&&shootout&&pendingContext.penalty&&pendingContext.penalty.round;
            A.penaltyPlayerResult=false;
            pendingContext=null; awaitingChoice=false; A.chain=0;
            const step=inShootout?registerShootoutKick(A.team,false,true):null;
            shiftMomentumForActive(-.35);
            return {type:'choice-result',minute,minuteLabel:step?'karne':currentMinuteLabel,seatId:A.id,effect:{kind:'penalty-miss',text:'Nie decydujesz się na uderzenie w czasie. Karny przepada.'},flashKey:null,chained:false,shootout:step?step.shootout:null,score:score()};
          }
          if(pendingContext.type==='goalkeeper'){
            A.stats.goalsConceded++;
            addGoal(A.team==='home'?'away':'home',A);
            pendingContext=null; awaitingChoice=false; A.chain=0;
            return {type:'choice-result',minute,seatId:A.id,effect:{kind:'goal-conceded',text:'Nie reagujesz na strzał. GOL DLA RYWALA!'},flashKey:'goalkeeping',chained:false,score:score()};
          }
          A.stats.turnovers++;
          A.stats.rating=clamp(A.stats.rating-.28,1,10);
          A.chain=0; pendingContext=null; awaitingChoice=false;
          return {type:'choice-result',minute,effect:{kind:'turnover',text:'Wahasz się zbyt długo. Rywal odbiera Ci piłkę.'},flashKey:null,chained:false,score:score()};
        },
        toggleSkill,
        getSecondaryOptions,
        getTip,
        // Domyślnie panel opisuje miejsce lokalnego gracza — nawet jeśli akurat
        // trwa sytuacja kolegi albo rywala z pokoju.
        getStatus(seatId){
          const seat=seatById.get(String(seatId))||localSeat;
          const baseTotal=Object.values(seat.base).reduce((a,b)=>a+b,0)||1;
          const currentTotal=Object.values(seat.current).reduce((a,b)=>a+b,0);
          const conditionPct=clamp(currentTotal/baseTotal*100,0,100);
          return {
            seatId:seat.id,
            stats:{...seat.stats},base:{...seat.base},current:{...seat.current},conditionPct,
            personalTarget:drama?seat.personalBudget:seat.personalTarget,
            personalEventsSeen:seat.stats.personalEventsSeen,
            statsBySeat:Object.fromEntries(seats.map(s=>[s.id,{...s.stats}])),
            momentum,stakes:stakes(),drama
          };
        },
        snapshot(){
          return {minute,minuteLabel:currentMinuteLabel,homeGoals,awayGoals,beatIndex,totalBeats:beats.length,finished,awaitingChoice,phase:matchPhase,extra,penalties,momentum,shootout:shootoutView()};
        }
      };
    }

    return {createMatch};
  }

  global.NSSMatchEngine=Object.freeze({
    version:'1.46-drama',
    createEngine,
    SKILLS,
    ATTR_GROUPS,
    ATTR_LABELS
  });
})(typeof window !== 'undefined' ? window : globalThis);

