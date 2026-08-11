/*
 * Polski Piłkarz Simulator 1.64 mod 1.4 — sponsorzy, kibice, gablota rekordów, wykresy kariery.
 * Eksportuje window.PPS_CAREER_EXTRAS. Zero zależności od DOM: core dostaje gotowe HTML-e,
 * a cała pamięć systemu siedzi w state.extras (czyli jedzie razem z zapisem gry).
 */
(() => {
  const VERSION='1.64-mod.4.0';

  /* ===================== POMOCNIKI ===================== */

  function clampNum(n,a,b){ return Math.max(a,Math.min(b,Number(n)||0)); }
  function escapeHtml(s){
    return String(s??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  }
  function shortPln(n){
    const v=Math.round(Number(n)||0);
    const abs=Math.abs(v);
    if(abs>=1000000) return `${(v/1000000).toFixed(abs>=10000000?0:1).replace('.',',')} mln zł`;
    if(abs>=1000) return `${Math.round(v/1000)} tys. zł`;
    return `${v} zł`;
  }
  function makeRand(helpers){
    if(typeof helpers?.rand==='function') return helpers.rand;
    return (a,b)=>Math.floor(Math.random()*(b-a+1))+a;
  }
  function makeLog(helpers){
    return typeof helpers?.log==='function'?helpers.log:()=>{};
  }
  function pickOne(arr,rand){ return arr[clampNum(rand(0,arr.length-1),0,arr.length-1)]; }
  function seasonLabel(year){ return `${year}/${String(year+1).slice(2)}`; }
  function isGk(state){ return state?.position==='GK'; }
  function playedSeasons(state){
    return (state?.careerSeasons||[]).filter(s=>s&&s.club&&!String(s.club).startsWith('Bez klubu'));
  }

  /* ===================== 1. SPONSORZY ===================== */

  // Kwoty są roczne i w PLN. Sponsorzy to smaczek poza boiskiem — zawsze wyraźnie
  // poniżej pensji klubowej. Stare progi (do 32 mln/rok × 3 sloty) pompowały
  // bilans emerytury do miliardów; po nerfie szczyt to okolice niskich milionów.
  const SPONSOR_TIERS=[
    {id:1,label:'Lokalny',      minRecognition:0,  min:5000,    max:28000},
    {id:2,label:'Regionalny',   minRecognition:24, min:30000,   max:100000},
    {id:3,label:'Ogólnopolski', minRecognition:44, min:90000,   max:320000},
    {id:4,label:'Kontynentalny',minRecognition:64, min:280000,  max:850000},
    {id:5,label:'Globalny',     minRecognition:84, min:550000,  max:1800000}
  ];

  const SPONSOR_BRANDS=[
    {name:'Kadex Sport',category:'sprzęt sportowy'},
    {name:'Vento Sportswear',category:'odzież'},
    {name:'Karpaty Energy',category:'napój energetyczny'},
    {name:'Wisła Bank',category:'bankowość'},
    {name:'PolTech Mobile',category:'telekomunikacja'},
    {name:'Silesia Motors',category:'motoryzacja'},
    {name:'Mazur Foods',category:'sieć spożywcza'},
    {name:'Granit Ubezpieczenia',category:'ubezpieczenia'},
    {name:'Bieszczad Outdoor',category:'odzież outdoor'},
    {name:'Kopernik Electronics',category:'elektronika'},
    {name:'Nordwind Airlines',category:'linie lotnicze'},
    {name:'Amber Telecom',category:'telekomunikacja'},
    {name:'Bytom Meble',category:'meble'},
    {name:'Vistula Cola',category:'napoje'},
    {name:'Orzeł Odzież',category:'odzież'},
    {name:'Delta Kurier',category:'logistyka'},
    {name:'Stalmax Narzędzia',category:'narzędzia'},
    {name:'Zdrój Mineralna',category:'woda mineralna'},
    {name:'Piast Gaming',category:'gaming / e-sport'},
    {name:'Kurpiowska Kawa',category:'kawa i herbata'},
    {name:'Grom Suplementy',category:'suplementy'},
    {name:'Bałtyk Watch',category:'zegarki'},
    {name:'Tatry Finance',category:'finanse osobiste'},
    {name:'Lechia Bet Fair',category:'typy sportowe'},
    {name:'Helios Streaming',category:'streaming VOD'},
    {name:'Cracovia Optics',category:'optyka'},
    {name:'Podhale Thermals',category:'odzież termiczna'},
    {name:'Odra Delivery',category:'dostawy jedzenia'},
    {name:'Warta Solar',category:'energia odnawialna'},
    {name:'Bug Ride',category:'rowery i hulajnogi'},
    {name:'San Cosmetics',category:'kosmetyki'},
    {name:'Noteć Homes',category:'nieruchomości'},
    {name:'Narew Pay',category:'płatności mobilne'},
    {name:'Pilica Protein',category:'żywność proteinowa'},
    {name:'Dunajec Dental',category:'kliniki stomatologiczne'},
    {name:'Wieprz Auto Care',category:'chemia samochodowa'},
    {name:'Drawa Fitness',category:'sieć siłowni'},
    {name:'Łyna Optics Sport',category:'okulary sportowe'},
    {name:'Rega Boots',category:'obuwie'},
    {name:'Prosna Print',category:'merch i druk'},
    {name:'Bóbr Cloud',category:'chmura / IT'},
    {name:'Wkra Nutrition',category:'diety pudełkowe'},
    {name:'Raba Tyres',category:'opony'},
    {name:'Soła Hotels',category:'hotele'},
    {name:'Kwisa Crypto Soft',category:'fintech'},
    {name:'Ina Youth Camp',category:'obozy sportowe'},
    {name:'Parsęta Skincare',category:'pielęgnacja skóry'},
    {name:'Regnica Arena Gear',category:'sprzęt treningowy'},
    {name:'Słupia Streetwear',category:'streetwear'},
    {name:'Brda E-bike',category:'rowery elektryczne'},
    {name:'Gwda Pet Care',category:'karma dla zwierząt'},
    {name:'Liswarta Kids',category:'odzież dziecięca'},
    {name:'Widawa Optics LED',category:'oświetlenie LED'},
    {name:'Barycz Farms',category:'produkty regionalne'},
    {name:'Skawa Streaming Audio',category:'podcasty / audio'}
  ];

  // Klauzule liczone są na koniec sezonu z rekordu sezonu — nic nie jest losowane
  // po fakcie, więc gracz zawsze wie, o co dokładnie gra.
  const SPONSOR_CLAUSES=[
    {
      id:'apps',
      build:(state,rand)=>{
        const target=isGk(state)?rand(18,26):rand(20,30);
        return {id:'apps',target,label:`rozegrasz co najmniej ${target} meczów w sezonie`};
      },
      test:(clause,rec)=>(rec.apps||0)>=clause.target
    },
    {
      id:'minutes',
      build:(state,rand)=>{
        const target=isGk(state)?rand(1400,2200):rand(1600,2400);
        return {id:'minutes',target,label:`zaliczysz co najmniej ${target} minut w sezonie`};
      },
      test:(clause,rec)=>(rec.minutes||0)>=clause.target
    },
    {
      id:'production',
      build:(state,rand)=>{
        const gk=isGk(state);
        const target=gk?rand(8,14):(state.position==='FWD'?rand(10,18):rand(6,12));
        return {id:'production',target,gk,label:gk
          ?`zachowasz co najmniej ${target} czystych kont`
          :`zaliczysz co najmniej ${target} udziałów przy bramkach (gole + asysty)`};
      },
      test:(clause,rec)=>clause.gk
        ?(rec.cleanSheets||0)>=clause.target
        :((rec.goals||0)+(rec.assists||0))>=clause.target
    },
    {
      id:'goals_only',
      build:(state,rand)=>{
        if(isGk(state)) return null;
        const target=state.position==='FWD'?rand(8,14):state.position==='MID'?rand(4,8):rand(2,5);
        return {id:'goals_only',target,label:`strzelisz co najmniej ${target} goli w sezonie`};
      },
      test:(clause,rec)=>(rec.goals||0)>=clause.target
    },
    {
      id:'assists_only',
      build:(state,rand)=>{
        if(isGk(state)||state.position==='DEF') return null;
        const target=state.position==='FWD'?rand(4,8):rand(6,11);
        return {id:'assists_only',target,label:`zaliczysz co najmniej ${target} asyst w sezonie`};
      },
      test:(clause,rec)=>(rec.assists||0)>=clause.target
    },
    {
      id:'grade',
      build:(state,rand)=>{
        const target=rand(5,6); // DOBRY / ŚWIETNY
        return {id:'grade',target,label:`skończysz sezon z oceną co najmniej ${target===6?'ŚWIETNY':'DOBRY'}`};
      },
      test:(clause,rec)=>(rec.gradeIndex||0)>=clause.target
    },
    {
      id:'media',
      build:(state,rand)=>{
        const target=clampNum(Math.round((state.recognition||0)+rand(6,14)),10,99);
        return {id:'media',target,label:`dobijesz do ${target} punktów medialności`};
      },
      test:(clause,rec)=>(rec.recognitionAfter||0)>=clause.target
    },
    {
      id:'trophy',
      build:()=>({id:'trophy',label:'zdobędziesz w sezonie trofeum'}),
      test:(clause,rec,ctx)=>(ctx.seasonTrophies||0)>0
    },
    {
      id:'safe',
      build:()=>({id:'safe',label:'utrzymasz klub poza strefą spadkową'}),
      test:(clause,rec)=>{
        if(!Number.isFinite(rec.leaguePlace)||!Number.isFinite(rec.leagueTeams)) return true;
        return rec.leaguePlace<=rec.leagueTeams-3;
      }
    },
    {
      id:'top_half',
      build:()=>({id:'top_half',label:'zajmiesz z klubem miejsce w górnej połowie tabeli'}),
      test:(clause,rec)=>{
        if(!Number.isFinite(rec.leaguePlace)||!Number.isFinite(rec.leagueTeams)||rec.leagueTeams<2) return true;
        return rec.leaguePlace<=Math.ceil(rec.leagueTeams/2);
      }
    },
    {
      id:'podium',
      build:(state,rand)=>{
        const target=rand(2,4);
        return {id:'podium',target,label:`zajmiesz z klubem miejsce w pierwszej ${target} tabeli`};
      },
      test:(clause,rec)=>{
        if(!Number.isFinite(rec.leaguePlace)) return false;
        return rec.leaguePlace<=(clause.target||3);
      }
    },
    {
      id:'national',
      build:(state,rand)=>{
        if((state.recognition||0)<50 && !(state.nationalCaps>0)) return null;
        const target=rand(2,5);
        const mecze=target===1?'mecz':target<=4?'mecze':'meczów';
        return {id:'national',target,label:`zaliczysz co najmniej ${target} ${mecze} w kadrze w sezonie`};
      },
      test:(clause,rec)=>(rec.nationalCaps||0)>=clause.target
    }
  ];

  function sponsorTierFor(recognition){
    let best=SPONSOR_TIERS[0];
    SPONSOR_TIERS.forEach(t=>{ if(recognition>=t.minRecognition) best=t; });
    return best;
  }
  function maxSponsorSlots(state){
    const r=state?.recognition||0;
    return 1+(r>=42?1:0)+(r>=72?1:0);
  }
  function sponsorAnnualValue(state,tier,rand){
    const span=tier.max-tier.min;
    const rel=clampNum((state.recognition-tier.minRecognition)/22,0,1);
    const ovrPush=clampNum(((state.overall||60)-58)/45,0,1);
    const base=tier.min+span*(0.18+rel*0.5+ovrPush*0.3);
    const noise=rand(88,116)/100;
    const value=base*noise;
    // Zaokrąglenie do „ładnej” kwoty — kontrakty reklamowe nie mają groszy.
    const step=value>=1000000?100000:value>=100000?10000:value>=10000?1000:500;
    return Math.max(tier.min,Math.round(value/step)*step);
  }

  function buildSponsorOffer(state,rand,usedBrands){
    const tier=sponsorTierFor(state.recognition||0);
    const pool=SPONSOR_BRANDS.filter(b=>!usedBrands.has(b.name));
    if(!pool.length) return null;
    const brand=pickOne(pool,rand);
    const annual=sponsorAnnualValue(state,tier,rand);
    const seasons=rand(2,4);
    return {brand:brand.name,category:brand.category,tier:tier.id,tierLabel:tier.label,annualPln:annual,seasons};
  }

  // Gracz zawsze dostaje dwie wersje tej samej umowy: bezpieczną i z klauzulą.
  // To jest cały sens systemu — sponsor jest drugim, niesportowym ryzykiem.
  function sponsorDecision(state,helpers){
    const x=ensure(state);
    if(!x||!state.club||state.club.noClub||state.retired) return null;
    const rand=makeRand(helpers);
    const log=makeLog(helpers);
    if(x.sponsors.lastOfferYear===state.seasonYear) return null;
    if(x.sponsors.active.length>=maxSponsorSlots(state)) return null;
    if((state.recognition||0)<4) return null;

    const chance=clampNum(28+(state.recognition||0)*0.55+((state.overall||0)-60)*0.6,10,80);
    if(rand(1,100)>chance) return null;

    const usedBrands=new Set([...x.sponsors.active,...x.sponsors.history].map(s=>s.brand));
    const offer=buildSponsorOffer(state,rand,usedBrands);
    if(!offer) return null;

    x.sponsors.lastOfferYear=state.seasonYear;

    let clause=null;
    const clausePool=SPONSOR_CLAUSES.slice();
    while(clausePool.length && !clause){
      const idx=clampNum(rand(0,clausePool.length-1),0,clausePool.length-1);
      const built=clausePool.splice(idx,1)[0].build(state,rand);
      if(built) clause=built;
    }
    if(!clause){
      clause={id:'apps',target:isGk(state)?20:22,label:`rozegrasz co najmniej ${isGk(state)?20:22} meczów w sezonie`};
    }
    // Safe = wysoki floor (kiedyś 72% — klauzula prawie zawsze wygrywała EV,
    // bo fail dawał ~70%). Po nerfie: fail boli, sukces nadal premiuje.
    const safeAnnual=Math.round(offer.annualPln*0.88);
    const clauseBonus=Math.round(offer.annualPln*0.35);
    const clausePenalty=Math.round(offer.annualPln*0.55);

    const sign=(annualPln,clauseData)=>{
      x.sponsors.active.push({
        brand:offer.brand,category:offer.category,tier:offer.tier,tierLabel:offer.tierLabel,
        annualPln,seasonsLeft:offer.seasons,seasons:offer.seasons,signedYear:state.seasonYear,
        clause:clauseData,paidPln:0
      });
      log(`Kontrakt reklamowy: ${offer.brand}`,
        `${offer.tierLabel} • ${shortPln(annualPln)}/rok • ${offer.seasons} ${offer.seasons===1?'sezon':'sezony'}${clauseData?` • klauzula: ${clauseData.label}`:' • bez klauzuli'}`);
    };

    return {
      title:`${offer.brand} chce Cię w kampanii.`,
      text:`Agencja ${escapeHtml(offer.brand)} (${escapeHtml(offer.category)}) przygotowała umowę na ${offer.seasons} ${offer.seasons===1?'sezon':'sezony'}. Do wyboru są dwie wersje: spokojna stawka albo mniej pewne pieniądze z premią za wynik.`,
      choices:[
        {
          label:`Umowa bez klauzuli`,
          ovrProfile:null,
          preview:`${shortPln(safeAnnual)}/rok przez ${offer.seasons} ${offer.seasons===1?'sezon':'sezony'} • bez warunków`,
          act:()=>sign(safeAnnual,null)
        },
        {
          label:`Umowa z premią za wynik`,
          ovrProfile:null,
          preview:`${shortPln(offer.annualPln)}/rok • jeśli ${clause.label}: +${shortPln(clauseBonus)} • jeśli nie: −${shortPln(clausePenalty)}`,
          act:()=>sign(offer.annualPln,{...clause,bonusPln:clauseBonus,penaltyPln:clausePenalty})
        },
        {
          label:'Odmawiam — skupiam się na boisku',
          ovrProfile:null,
          preview:'Brak pieniędzy z reklamy • profesjonalizm +3',
          act:()=>{
            state.professionalism=clampNum((state.professionalism||0)+3,0,100);
            x.sponsors.declined=(x.sponsors.declined||0)+1;
            log(`Odmawiasz kampanii ${offer.brand}.`,'Bez pieniędzy z reklamy • profesjonalizm +3.');
          }
        }
      ]
    };
  }

  // Rozliczenie sezonu: wypłaty, klauzule, wygasające i zrywane umowy.
  function settleSponsors(state,rec,ctx,helpers){
    const x=ensure(state);
    const rand=makeRand(helpers);
    const notes=[];
    let income=0;
    if(!x.sponsors.active.length) return {income:0,notes};

    const keep=[];
    x.sponsors.active.forEach(deal=>{
      let paid=deal.annualPln;
      let clauseText='';
      if(deal.clause){
        const def=SPONSOR_CLAUSES.find(c=>c.id===deal.clause.id);
        const met=def?def.test(deal.clause,rec,ctx):true;
        if(met){ paid+=deal.clause.bonusPln||0; clauseText=` • klauzula spełniona: +${shortPln(deal.clause.bonusPln||0)}`; }
        else { paid-=deal.clause.penaltyPln||0; clauseText=` • klauzula niespełniona: −${shortPln(deal.clause.penaltyPln||0)}`; }
      }
      paid=Math.max(0,Math.round(paid));
      income+=paid;
      deal.paidPln=(deal.paidPln||0)+paid;
      deal.seasonsLeft-=1;

      // Skandal: sponsorzy pierwsi uciekają od zawodnika bez dyscypliny
      // albo od takiego, którego własne trybuny wygwizdują.
      const professionalism=state.professionalism||0;
      const fans=fanRating(state,rec.club);
      const breakRisk=(professionalism<32?26:0)+(fans<22?18:0);
      const broken=breakRisk>0&&rand(1,100)<=breakRisk;

      if(broken){
        x.sponsors.history.push({...deal,endedYear:state.seasonYear,ending:'zerwana'});
        notes.push(`${deal.brand} zrywa umowę reklamową`);
        return;
      }
      if(deal.seasonsLeft<=0){
        x.sponsors.history.push({...deal,endedYear:state.seasonYear,ending:'wygasła'});
        notes.push(`umowa z ${deal.brand} wygasa (${shortPln(paid)}${clauseText})`);
        return;
      }
      notes.push(`${deal.brand}: ${shortPln(paid)}${clauseText}`);
      keep.push(deal);
    });

    x.sponsors.active=keep;
    x.sponsors.totalPln=(x.sponsors.totalPln||0)+income;
    return {income,notes};
  }

  /* ===================== 2. KIBICE ===================== */

  // level 1–5 w tej samej skali co wskaźniki atrybutów w karcie gracza:
  // 5 zawsze znaczy „dobrze", żeby kolor paska nie kłócił się z etykietą
  // (czerwony pasek przy „ULUBIENIEC" czytał się jak ostrzeżenie).
  const FAN_TIERS=[
    {min:92,label:'IKONA TRYBUN',level:5},
    {min:80,label:'IDOL',level:5},
    {min:66,label:'ULUBIENIEC',level:4},
    {min:52,label:'DOCENIANY',level:3},
    {min:38,label:'NEUTRALNY',level:3},
    {min:24,label:'KWESTIONOWANY',level:2},
    {min:12,label:'WYGWIZDYWANY',level:1},
    {min:0,  label:'WRÓG TRYBUN',level:1}
  ];
  function fanTier(v){ return FAN_TIERS.find(t=>v>=t.min)||FAN_TIERS[FAN_TIERS.length-1]; }
  function fanTierLabel(v){ return fanTier(v).label; }

  function baseFanRating(state,clubName){
    let base=50;
    const history=state.clubHistory||[];
    if(history[0]===clubName) base+=8;                    // wychowanek
    if(state.club?.name===clubName&&state.club?.region&&state.club.region===state.region) base+=5;
    base+=clampNum((state.loyalty||0)-4,-4,6);
    return clampNum(Math.round(base),25,72);
  }
  function fanRating(state,clubName){
    const x=ensure(state);
    if(!x||!clubName) return 50;
    if(!Number.isFinite(x.fans.byClub[clubName])) x.fans.byClub[clubName]=baseFanRating(state,clubName);
    return x.fans.byClub[clubName];
  }
  function currentFanRating(state){
    if(!state?.club?.name||state.club.noClub) return null;
    return fanRating(state,state.club.name);
  }

  // Trybuny reagują na to, co widać z trybun: obecność na boisku, ocenę sezonu,
  // trofea i miejsce w tabeli. Nie na wewnętrzne liczby silnika.
  function updateFans(state,rec,ctx,helpers){
    const x=ensure(state);
    const clubName=rec.club;
    if(!clubName) return null;
    const before=fanRating(state,clubName);
    const parts=[];
    let delta=0;

    const gradeDelta=((rec.gradeIndex||0)-4)*1.9;
    delta+=gradeDelta;
    if(Math.abs(gradeDelta)>=1.5) parts.push(`ocena sezonu ${gradeDelta>0?'+':''}${gradeDelta.toFixed(0)}`);

    if((rec.apps||0)===0){ delta-=7; parts.push('zero meczów −7'); }
    else if((rec.minuteShare||0)>=0.7){ delta+=1.5; parts.push('regularna gra +2'); }
    else if((rec.apps||0)<8){ delta-=3; parts.push('mało występów −3'); }

    if(ctx.seasonTrophies>0){
      const trophyBonus=Math.min(8,ctx.seasonTrophies*4);
      delta+=trophyBonus; parts.push(`trofea +${trophyBonus}`);
    }
    if(Number.isFinite(rec.leaguePlace)&&Number.isFinite(rec.leagueTeams)){
      if(rec.leaguePlace===1){ delta+=4; parts.push('pierwsze miejsce +4'); }
      else if(rec.leaguePlace>rec.leagueTeams-3){ delta-=6; parts.push('strefa spadkowa −6'); }
    }
    const production=isGk(state)?(rec.cleanSheets||0)*1.4:(rec.goals||0)+(rec.assists||0)*0.7;
    if(production>=18){ delta+=2.5; parts.push('liczby na boisku +3'); }
    if((state.professionalism||0)<32){ delta-=4; parts.push('zachowanie poza boiskiem −4'); }
    if((state.loyalty||0)>=10){ delta+=1.5; parts.push('lojalność +2'); }

    delta=clampNum(delta,-22,22);
    // Trybuny zapominają: bez świeżych powodów sympatia zawsze wraca do środka skali.
    // Dzięki temu status idola trzeba odnawiać co sezon, a jeden zły rok nie kończy kariery.
    const drift=(55-before)*0.25;
    if(Math.abs(drift)>=1.5) parts.push(`powrót do średniej ${drift>0?'+':''}${drift.toFixed(0)}`);

    const after=clampNum(Math.round(before+drift+delta),0,100);
    delta=after-before;
    x.fans.byClub[clubName]=after;
    x.fans.lastClub=clubName;

    // Efekt na kolejny sezon: trybuny niosą albo dobijają.
    let boost=0;
    if(after>=88) boost=4;
    else if(after>=72) boost=2;
    else if(after<=12) boost=-6;
    else if(after<=25) boost=-3;
    if(boost){
      state.boost=(state.boost||0)+boost;
      parts.push(`szansa na grę ${boost>0?'+':''}${boost} p.p. w kolejnym sezonie`);
    }
    if(after>=88) state.recognition=clampNum((state.recognition||0)+2,0,100);

    return {club:clubName,before,after,delta,boost,tier:fanTierLabel(after),parts};
  }

  /* ===================== 3. GABLOTA REKORDÓW ===================== */

  const R_BRONZE='brąz', R_SILVER='srebro', R_GOLD='złoto', R_PLATINUM='platyna';

  function appsRecords(){
    return [50,100,200,300,500,700].map((n,i)=>({
      id:`apps_${n}`,group:'Występy',tier:[R_BRONZE,R_BRONZE,R_SILVER,R_SILVER,R_GOLD,R_PLATINUM][i],
      label:`${n} meczów w karierze`,desc:'Licznik obejmuje wszystkie rozegrane sezony klubowe.',
      test:c=>c.totals.apps>=n
    }));
  }
  function minuteRecords(){
    return [10000,25000,40000].map((n,i)=>({
      id:`minutes_${n}`,group:'Występy',tier:[R_BRONZE,R_SILVER,R_GOLD][i],
      label:`${Math.round(n/1000)} tysięcy minut`,desc:'Czas spędzony na boisku w klubie.',
      test:c=>c.totals.minutes>=n
    }));
  }
  function goalRecords(){
    return [10,25,50,100,200,300].map((n,i)=>({
      id:`goals_${n}`,group:'Bramki',tier:[R_BRONZE,R_BRONZE,R_SILVER,R_GOLD,R_GOLD,R_PLATINUM][i],
      label:`${n} goli w karierze`,desc:'Bramki zdobyte w klubie.',
      test:c=>!c.gk&&c.totals.goals>=n
    }));
  }
  function assistRecords(){
    return [10,25,50,100].map((n,i)=>({
      id:`assists_${n}`,group:'Bramki',tier:[R_BRONZE,R_SILVER,R_GOLD,R_PLATINUM][i],
      label:`${n} asyst w karierze`,desc:'Podania kończące się golem.',
      test:c=>!c.gk&&c.totals.assists>=n
    }));
  }
  function cleanSheetRecords(){
    return [10,50,100,150].map((n,i)=>({
      id:`cs_${n}`,group:'Bramki',tier:[R_BRONZE,R_SILVER,R_GOLD,R_PLATINUM][i],
      label:`${n} czystych kont`,desc:'Mecze bez straconej bramki.',
      test:c=>c.gk&&(c.totals.cleanSheets||0)>=n
    }));
  }
  function capRecords(){
    return [10,25,50,100].map((n,i)=>({
      id:`caps_${n}`,group:'Reprezentacja',tier:[R_BRONZE,R_SILVER,R_GOLD,R_PLATINUM][i],
      label:`${n} meczów w kadrze`,desc:'Występy w seniorskiej reprezentacji.',
      test:c=>(c.state.nationalCaps||0)>=n
    }));
  }

  const RECORDS=[
    ...appsRecords(),
    ...minuteRecords(),
    ...goalRecords(),
    ...assistRecords(),
    ...cleanSheetRecords(),
    ...capRecords(),

    {id:'season_goals_20',group:'Sezon',tier:R_GOLD,label:'20 goli w jednym sezonie',
     desc:'Sezon, w którym byłeś główną bronią zespołu.',
     test:c=>!c.gk&&c.seasons.some(s=>(s.goals||0)>=20)},
    {id:'season_goals_30',group:'Sezon',tier:R_PLATINUM,label:'30 goli w jednym sezonie',
     desc:'Liczby, które przechodzą do historii ligi.',
     test:c=>!c.gk&&c.seasons.some(s=>(s.goals||0)>=30)},
    {id:'season_assists_15',group:'Sezon',tier:R_GOLD,label:'15 asyst w jednym sezonie',
     desc:'Sezon rozgrywającego, który dyktował grę.',
     test:c=>!c.gk&&c.seasons.some(s=>(s.assists||0)>=15)},
    {id:'season_cs_18',group:'Sezon',tier:R_GOLD,label:'18 czystych kont w sezonie',
     desc:'Rok, w którym bramka była zamknięta.',
     test:c=>c.gk&&c.seasons.some(s=>(s.cleanSheets||0)>=18)},
    {id:'season_apps_35',group:'Sezon',tier:R_SILVER,label:'35 meczów w jednym sezonie',
     desc:'Pełny sezon bez oglądania ławki.',
     test:c=>c.seasons.some(s=>(s.apps||0)>=35)},
    {id:'season_historic',group:'Sezon',tier:R_PLATINUM,label:'Sezon historyczny',
     desc:'Najwyższa możliwa ocena sezonu.',
     test:c=>c.seasons.some(s=>(s.gradeIndex||0)>=8)},
    {id:'season_double_double',group:'Sezon',tier:R_SILVER,label:'Dwucyfrówka: gole i asysty',
     desc:'10 goli i 10 asyst w jednym sezonie.',
     test:c=>!c.gk&&c.seasons.some(s=>(s.goals||0)>=10&&(s.assists||0)>=10)},
    {id:'streak_five_good',group:'Sezon',tier:R_GOLD,label:'Pięć dobrych sezonów z rzędu',
     desc:'Pięć kolejnych sezonów z oceną co najmniej DOBRY.',
     test:c=>{
       let run=0;
       for(const s of c.seasons){ run=(s.gradeIndex||0)>=5?run+1:0; if(run>=5) return true; }
       return false;
     }},

    {id:'club_apps_100',group:'Klub',tier:R_SILVER,label:'100 meczów dla jednego klubu',
     desc:'Prawdziwe zadomowienie się w jednym miejscu.',
     test:c=>Object.values(c.clubApps).some(v=>v>=100)},
    {id:'club_apps_250',group:'Klub',tier:R_PLATINUM,label:'250 meczów dla jednego klubu',
     desc:'Nazwisko, które klub wpisuje do własnej historii.',
     test:c=>Object.values(c.clubApps).some(v=>v>=250)},
    {id:'club_goals_50',group:'Klub',tier:R_GOLD,label:'50 goli dla jednego klubu',
     desc:'Bramkowy dorobek w barwach jednego zespołu.',
     test:c=>!c.gk&&Object.values(c.clubGoals).some(v=>v>=50)},
    {id:'club_seasons_6',group:'Klub',tier:R_GOLD,label:'Sześć sezonów w jednym klubie',
     desc:'Wierność, która w nowoczesnym futbolu jest rzadkością.',
     test:c=>Object.values(c.clubSeasons).some(v=>v>=6)},
    {id:'club_one_club_man',group:'Klub',tier:R_PLATINUM,label:'Człowiek jednego klubu',
     desc:'Co najmniej 10 sezonów i ani jednej zmiany barw.',
     test:c=>c.seasons.length>=10&&new Set(c.seasons.map(s=>s.club)).size===1},

    {id:'trophy_first',group:'Trofea',tier:R_BRONZE,label:'Pierwsze trofeum',
     desc:'Pierwszy puchar podniesiony nad głowę.',
     test:c=>c.trophies.length>=1},
    {id:'trophy_title',group:'Trofea',tier:R_GOLD,label:'Mistrzostwo',
     desc:'Tytuł mistrzowski w jakichkolwiek rozgrywkach ligowych.',
     test:c=>c.trophies.some(t=>/mistrz/i.test(t.name||''))},
    {id:'trophy_five',group:'Trofea',tier:R_GOLD,label:'Pięć trofeów',
     desc:'Gablota zaczyna się robić ciasna.',
     test:c=>c.trophies.length>=5},
    {id:'trophy_ten',group:'Trofea',tier:R_PLATINUM,label:'Dziesięć trofeów',
     desc:'Kariera zbudowana wokół wygrywania.',
     test:c=>c.trophies.length>=10},
    {id:'promotion_first',group:'Trofea',tier:R_BRONZE,label:'Pierwszy awans',
     desc:'Wyciągnięcie klubu o poziom wyżej.',
     test:c=>(c.state.promotions||0)>=1},
    {id:'promotion_three',group:'Trofea',tier:R_GOLD,label:'Trzy awanse',
     desc:'Trzykrotne wejście na wyższy poziom rozgrywek.',
     test:c=>(c.state.promotions||0)>=3},

    {id:'nt_debut',group:'Reprezentacja',tier:R_SILVER,label:'Debiut w kadrze',
     desc:'Pierwszy mecz w seniorskiej reprezentacji.',
     test:c=>(c.state.nationalCaps||0)>=1},
    {id:'nt_goals_10',group:'Reprezentacja',tier:R_GOLD,label:'10 goli dla kadry',
     desc:'Bramki w koszulce z orłem (lub innym godłem).',
     test:c=>!c.gk&&(c.state.nationalGoals||0)>=10},
    {id:'nt_tournament',group:'Reprezentacja',tier:R_GOLD,label:'Wielki turniej',
     desc:'Udział w mistrzostwach świata lub kontynentu.',
     test:c=>(c.state.worldCups||0)+(c.state.euros||0)>=1},

    {id:'ovr_80',group:'Kariera',tier:R_SILVER,label:'OVR 80',
     desc:'Poziom zawodnika rozpoznawalnego w całej lidze.',
     test:c=>(c.state.peakOverall||0)>=80},
    {id:'ovr_90',group:'Kariera',tier:R_GOLD,label:'OVR 90',
     desc:'Ścisła europejska czołówka.',
     test:c=>(c.state.peakOverall||0)>=90},
    {id:'ovr_100',group:'Kariera',tier:R_PLATINUM,label:'OVR 100',
     desc:'Poziom, którego dobija garstka piłkarzy w historii.',
     test:c=>(c.state.peakOverall||0)>=100},
    {id:'countries_3',group:'Kariera',tier:R_SILVER,label:'Trzy kraje',
     desc:'Gra w klubach z trzech różnych krajów.',
     test:c=>c.countries.size>=3},
    {id:'countries_5',group:'Kariera',tier:R_GOLD,label:'Pięć krajów',
     desc:'Kariera prowadzona przez całą mapę.',
     test:c=>c.countries.size>=5},
    {id:'early_debut',group:'Kariera',tier:R_SILVER,label:'Debiut przed 18. urodzinami',
     desc:'Pierwszy sezon seniorski rozegrany jako nastolatek.',
     test:c=>c.seasons.some(s=>(s.apps||0)>0&&(s.age||99)<=17)},
    {id:'veteran_season',group:'Kariera',tier:R_GOLD,label:'Weteran w formie',
     desc:'Co najmniej 25 meczów w sezonie po 35. roku życia.',
     test:c=>c.seasons.some(s=>(s.age||0)>=35&&(s.apps||0)>=25)},
    {id:'career_20_seasons',group:'Kariera',tier:R_PLATINUM,label:'Dwadzieścia sezonów',
     desc:'Bardzo długa kariera na wysokim obciążeniu.',
     test:c=>c.seasons.length>=20},
    {id:'ballondor_top10',group:'Kariera',tier:R_GOLD,label:'Top 10 Złotej Piłki',
     desc:'Miejsce w pierwszej dziesiątce plebiscytu.',
     test:c=>(c.state.ballondorHistory||[]).some(b=>Number(b.rank)<=10)},
    {id:'ballondor_win',group:'Kariera',tier:R_PLATINUM,label:'Złota Piłka',
     desc:'Najlepszy piłkarz świata.',
     test:c=>(c.state.ballondorHistory||[]).some(b=>Number(b.rank)===1)},
    {id:'millionaire',group:'Kariera',tier:R_SILVER,label:'Pierwszy milion',
     desc:'Łączne zarobki kariery przekroczyły milion złotych.',
     test:c=>(c.state.careerEarningsPln||0)>=1000000},
    {id:'rich',group:'Kariera',tier:R_GOLD,label:'Sto milionów',
     desc:'Zarobki na poziomie największych gwiazd.',
     test:c=>(c.state.careerEarningsPln||0)>=100000000},

    {id:'fans_idol',group:'Kibice',tier:R_SILVER,label:'Idol trybun',
     desc:'80 punktów sympatii kibiców w jednym klubie.',
     test:c=>Object.values(c.fans).some(v=>v>=80)},
    {id:'fans_mural',group:'Kibice',tier:R_GOLD,label:'Mural na murze stadionu',
     desc:'90 punktów sympatii i co najmniej trzy sezony w klubie.',
     test:c=>Object.entries(c.fans).some(([club,v])=>v>=90&&(c.clubSeasons[club]||0)>=3)},
    {id:'fans_retired_number',group:'Kibice',tier:R_PLATINUM,label:'Zastrzeżony numer',
     desc:'95 punktów sympatii i 150 meczów dla jednego klubu.',
     test:c=>Object.entries(c.fans).some(([club,v])=>v>=95&&(c.clubApps[club]||0)>=150)},
    {id:'fans_enemy',group:'Kibice',tier:R_BRONZE,label:'Wróg własnych trybun',
     desc:'Spadek sympatii kibiców poniżej 12 punktów.',
     test:c=>Object.values(c.fans).some(v=>v<=12)},

    {id:'sponsor_first',group:'Sponsorzy',tier:R_BRONZE,label:'Pierwszy kontrakt reklamowy',
     desc:'Podpisana pierwsza umowa sponsorska.',
     test:c=>c.sponsorCount>=1},
    {id:'sponsor_global',group:'Sponsorzy',tier:R_GOLD,label:'Globalna kampania',
     desc:'Umowa z partnerem najwyższego szczebla.',
     test:c=>c.sponsorTopTier>=5},
    {id:'sponsor_income',group:'Sponsorzy',tier:R_GOLD,label:'Milion z reklam',
     desc:'Łączny przychód pozaboiskowy przekroczył milion złotych.',
     test:c=>c.sponsorIncome>=1000000}
  ];

  function recordContext(state){
    const seasons=playedSeasons(state);
    const clubApps={},clubGoals={},clubSeasons={};
    const countries=new Set();
    seasons.forEach(s=>{
      clubApps[s.club]=(clubApps[s.club]||0)+(s.apps||0);
      clubGoals[s.club]=(clubGoals[s.club]||0)+(s.goals||0);
      clubSeasons[s.club]=(clubSeasons[s.club]||0)+1;
      countries.add(s.country||'Polska');
    });
    const x=ensure(state);
    const allDeals=[...(x?.sponsors.active||[]),...(x?.sponsors.history||[])];
    return {
      state,seasons,gk:isGk(state),
      totals:state.totals||{apps:0,goals:0,assists:0,minutes:0,cleanSheets:0},
      trophies:state.trophyHistory||[],
      clubApps,clubGoals,clubSeasons,countries,
      fans:x?.fans.byClub||{},
      sponsorCount:allDeals.length,
      sponsorTopTier:allDeals.reduce((max,d)=>Math.max(max,d.tier||0),0),
      sponsorIncome:x?.sponsors.totalPln||0
    };
  }

  function evaluateRecords(state){
    const x=ensure(state);
    if(!x) return [];
    const ctx=recordContext(state);
    const fresh=[];
    RECORDS.forEach(def=>{
      if(x.records.byId[def.id]) return;
      let ok=false;
      try{ ok=!!def.test(ctx); }catch(_){ ok=false; }
      if(!ok) return;
      const entry={
        id:def.id,label:def.label,desc:def.desc,tier:def.tier,group:def.group,
        year:state.seasonYear,age:state.age,club:state.club?.name||null
      };
      x.records.byId[def.id]=entry;
      x.records.unlocked.push(entry);
      fresh.push(entry);
    });
    return fresh;
  }

  /* ===================== 4. WYKRESY KARIERY ===================== */

  const CH={w:760,h:230,l:52,r:16,t:18,b:34};

  function chartScale(values,{zeroBased=false}={}){
    const finite=values.filter(v=>Number.isFinite(v));
    if(!finite.length) return {min:0,max:1};
    let min=Math.min(...finite),max=Math.max(...finite);
    if(zeroBased) min=Math.min(0,min);
    if(min===max){ max=min+1; }
    const pad=(max-min)*0.12;
    return {min:zeroBased?min:min-pad,max:max+pad};
  }
  function chartY(v,scale){
    const inner=CH.h-CH.t-CH.b;
    const ratio=(v-scale.min)/(scale.max-scale.min);
    return CH.t+inner-ratio*inner;
  }
  function chartX(i,n){
    const inner=CH.w-CH.l-CH.r;
    if(n<=1) return CH.l+inner/2;
    return CH.l+(i/(n-1))*inner;
  }
  function chartGrid(scale,ticks=4){
    const lines=[];
    for(let i=0;i<=ticks;i++){
      const v=scale.min+(scale.max-scale.min)*(i/ticks);
      const y=chartY(v,scale);
      lines.push(`<line class="chart-grid" x1="${CH.l}" y1="${y.toFixed(1)}" x2="${CH.w-CH.r}" y2="${y.toFixed(1)}"/>`);
      lines.push(`<text class="chart-axis" x="${CH.l-8}" y="${(y+4).toFixed(1)}" text-anchor="end">${Math.round(v)}</text>`);
    }
    return lines.join('');
  }
  function chartXLabels(labels,xPos){
    const n=labels.length;
    const every=n<=10?1:n<=18?2:Math.ceil(n/9);
    const at=typeof xPos==='function'?xPos:(i=>chartX(i,n));
    return labels.map((label,i)=>{
      if(i%every!==0&&i!==n-1) return '';
      return `<text class="chart-axis" x="${at(i).toFixed(1)}" y="${CH.h-10}" text-anchor="middle">${escapeHtml(label)}</text>`;
    }).join('');
  }
  function chartWrap(title,note,inner,ariaLabel){
    return `<figure class="chart-block">
      <figcaption><span class="chart-title">${escapeHtml(title)}</span>${note?`<span class="chart-note">${escapeHtml(note)}</span>`:''}</figcaption>
      <svg class="career-chart" viewBox="0 0 ${CH.w} ${CH.h}" role="img" aria-label="${escapeHtml(ariaLabel||title)}" preserveAspectRatio="xMidYMid meet">${inner}</svg>
    </figure>`;
  }

  function lineChart(title,note,labels,values,{zeroBased=false,seriesClass='series-1'}={}){
    const scale=chartScale(values,{zeroBased});
    const n=values.length;
    const pts=values.map((v,i)=>`${chartX(i,n).toFixed(1)},${chartY(v,scale).toFixed(1)}`);
    const area=`${CH.l},${(CH.h-CH.b).toFixed(1)} ${pts.join(' ')} ${(CH.w-CH.r).toFixed(1)},${(CH.h-CH.b).toFixed(1)}`;
    const dots=values.map((v,i)=>`<circle class="chart-dot ${seriesClass}" cx="${chartX(i,n).toFixed(1)}" cy="${chartY(v,scale).toFixed(1)}" r="3"><title>${escapeHtml(labels[i])}: ${v}</title></circle>`).join('');
    const inner=`${chartGrid(scale)}
      <polygon class="chart-area ${seriesClass}" points="${area}"/>
      <polyline class="chart-line ${seriesClass}" points="${pts.join(' ')}"/>
      ${dots}${chartXLabels(labels)}`;
    return chartWrap(title,note,inner,`${title}: od ${values[0]} do ${values[n-1]}`);
  }

  function barChart(title,note,labels,series){
    const all=series.flatMap(s=>s.values);
    const scale=chartScale(all,{zeroBased:true});
    scale.min=0;
    const n=labels.length;
    const inner=CH.w-CH.l-CH.r;
    const slot=n>0?inner/n:inner;
    const groupW=Math.max(4,Math.min(30,slot*0.7));
    const barW=groupW/series.length;
    const baseY=chartY(0,scale);
    const bars=[];
    labels.forEach((label,i)=>{
      const center=CH.l+slot*(i+0.5);
      series.forEach((s,si)=>{
        const v=s.values[i]||0;
        const y=chartY(v,scale);
        const h=Math.max(0,baseY-y);
        const x=center-groupW/2+si*barW;
        bars.push(`<rect class="chart-bar ${s.cls}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${Math.max(1,barW-1).toFixed(1)}" height="${h.toFixed(1)}"><title>${escapeHtml(label)} • ${escapeHtml(s.label)}: ${v}</title></rect>`);
      });
    });
    const legend=series.map(s=>`<span class="chart-legend-item"><i class="${s.cls}"></i>${escapeHtml(s.label)}</span>`).join('');
    const svg=`${chartGrid(scale)}${bars.join('')}${chartXLabels(labels,i=>CH.l+slot*(i+0.5))}`;
    return `${chartWrap(title,note,svg,title)}<div class="chart-legend">${legend}</div>`;
  }

  function chartsHtml(state,opts={}){
    const money=typeof opts.money==='function'?opts.money:shortPln;
    const seasons=playedSeasons(state);
    if(seasons.length<2){
      return '<p class="muted">Wykresy pojawią się po drugim rozegranym sezonie.</p>';
    }
    const labels=seasons.map(s=>seasonLabel(s.year));
    const gk=isGk(state);

    const ovr=lineChart('Rozwój OVR',`Szczyt kariery: ${state.peakOverall||Math.max(...seasons.map(s=>s.ovrAfter||0))} OVR`,
      labels,seasons.map(s=>Number(s.ovrAfter)||0));

    const production=gk
      ?barChart('Bilans bramkarski sezon po sezonie','Stracone gole kontra czyste konta',labels,[
        {label:'Stracone',cls:'series-2',values:seasons.map(s=>s.goalsConceded||0)},
        {label:'Czyste konta',cls:'series-1',values:seasons.map(s=>s.cleanSheets||0)}
      ])
      :barChart('Gole i asysty sezon po sezonie','Bezpośredni udział przy bramkach',labels,[
        {label:'Gole',cls:'series-1',values:seasons.map(s=>s.goals||0)},
        {label:'Asysty',cls:'series-2',values:seasons.map(s=>s.assists||0)}
      ]);

    const apps=barChart('Mecze i minuty','Skala minut jest podzielona przez 90, żeby zmieściła się obok meczów',labels,[
      {label:'Mecze',cls:'series-1',values:seasons.map(s=>s.apps||0)},
      {label:'Minuty / 90',cls:'series-3',values:seasons.map(s=>Math.round((s.minutes||0)/90))}
    ]);

    const earningTotals=seasons.map(s=>(Number(s.annualSalaryPln)||0)+(Number(s.sponsorIncomePln)||0));
    const totalEarned=earningTotals.reduce((a,b)=>a+b,0);
    const earnings=barChart('Przychody sezon po sezonie',`Razem: ${money(totalEarned)}`,labels,[
      {label:'Kontrakt',cls:'series-1',values:seasons.map(s=>Math.round((Number(s.annualSalaryPln)||0)/1000))},
      {label:'Sponsorzy',cls:'series-4',values:seasons.map(s=>Math.round((Number(s.sponsorIncomePln)||0)/1000))}
    ]);

    return `<div class="career-charts">${ovr}${production}${apps}
      <p class="chart-unit-note">Przychody na wykresie są podane w tysiącach złotych.</p>${earnings}</div>`;
  }

  /* ===================== HTML PANELI ===================== */

  function sponsorRow(deal,money){
    const clause=deal.clause
      ?`klauzula: ${escapeHtml(deal.clause.label)} (+${money(deal.clause.bonusPln||0)} / −${money(deal.clause.penaltyPln||0)})`
      :'bez klauzuli';
    return `<li><strong>${escapeHtml(deal.brand)}</strong> — ${money(deal.annualPln)}/rok • ${deal.tierLabel} • ${deal.seasonsLeft} ${deal.seasonsLeft===1?'sezon':'sezony'} do końca<br><span class="muted">${clause}</span></li>`;
  }

  function commercialHtml(state,opts={}){
    const x=ensure(state);
    if(!x) return '';
    const money=typeof opts.money==='function'?opts.money:shortPln;
    const fans=currentFanRating(state);
    const deals=x.sponsors.active;
    const fanBlock=fans===null?'<p class="muted">Bez klubu — trybuny milczą.</p>':`
      <div class="fan-meter-head" data-attr-level="${fanTier(fans).level}"><span>${escapeHtml(state.club.name)}</span><strong>${fanTierLabel(fans)} • ${fans}/100</strong></div>
      <div class="fan-meter" data-attr-level="${fanTier(fans).level}" style="--fan-value:${fans}%"><i></i></div>`;
    const sponsorBlock=deals.length
      ?`<ul class="sponsor-list">${deals.map(d=>sponsorRow(d,money)).join('')}</ul>`
      :'<p class="muted">Brak aktywnych umów reklamowych.</p>';
    const slots=maxSponsorSlots(state);
    return `<section class="commercial-card">
      <div class="eyebrow">KIBICE</div>
      ${fanBlock}
      <div class="eyebrow commercial-sponsor-head">SPONSORZY • ${deals.length}/${slots}</div>
      ${sponsorBlock}
      <p class="muted commercial-total">Zarobione poza boiskiem: <strong>${money(x.sponsors.totalPln||0)}</strong></p>
    </section>`;
  }

  const RECORD_GROUP_ORDER=['Występy','Bramki','Sezon','Klub','Trofea','Reprezentacja','Kibice','Sponsorzy','Kariera'];
  const TIER_CLASS={[R_BRONZE]:'r-bronze',[R_SILVER]:'r-silver',[R_GOLD]:'r-gold',[R_PLATINUM]:'r-platinum'};

  function cabinetHtml(state,opts={}){
    const x=ensure(state);
    if(!x) return '';
    const showLocked=opts.showLocked!==false;
    const unlocked=x.records.byId;
    const total=RECORDS.length;
    const count=Object.keys(unlocked).length;
    const groups=new Map();
    RECORDS.forEach(def=>{
      if(!groups.has(def.group)) groups.set(def.group,[]);
      groups.get(def.group).push(def);
    });
    const ordered=[...groups.keys()].sort((a,b)=>RECORD_GROUP_ORDER.indexOf(a)-RECORD_GROUP_ORDER.indexOf(b));
    const sections=ordered.map(group=>{
      const items=groups.get(group).map(def=>{
        const got=unlocked[def.id];
        if(!got&&!showLocked) return '';
        return `<li class="record-item ${got?`unlocked ${TIER_CLASS[def.tier]||''}`:'locked'}">
          <span class="record-tier">${escapeHtml(def.tier)}</span>
          <span class="record-body"><strong>${escapeHtml(def.label)}</strong><small>${got?`${escapeHtml(def.desc)} • zdobyte ${seasonLabel(got.year)}${got.club?`, ${escapeHtml(got.club)}`:''}, w wieku ${got.age} lat`:escapeHtml(def.desc)}</small></span>
        </li>`;
      }).filter(Boolean).join('');
      if(!items) return '';
      const groupCount=groups.get(group).filter(def=>unlocked[def.id]).length;
      return `<section class="record-group"><h4>${escapeHtml(group)} <span>${groupCount}/${groups.get(group).length}</span></h4><ul>${items}</ul></section>`;
    }).filter(Boolean).join('');
    return `<div class="records-cabinet">
      <div class="records-head"><div class="eyebrow">GABLOTA REKORDÓW</div><strong>${count}/${total}</strong></div>
      <div class="records-progress" style="--records-value:${total?Math.round(count/total*100):0}%"><i></i></div>
      ${sections||'<p class="muted">Jeszcze nic nie trafiło do gabloty.</p>'}
    </div>`;
  }

  function retirementHtml(state,opts={}){
    return `${cabinetHtml(state,{showLocked:false})}
      <section class="career-charts-section"><div class="eyebrow">KARIERA W LICZBACH</div>${chartsHtml(state,opts)}</section>`;
  }

  /* ===================== SPINACZ SEZONU ===================== */

  function ensure(state){
    if(!state||typeof state!=='object') return null;
    const x=state.extras=state.extras||{};
    if(x.version!==1){
      x.version=1;
    }
    x.fans=x.fans||{byClub:{},lastClub:null};
    x.fans.byClub=x.fans.byClub||{};
    x.sponsors=x.sponsors||{};
    x.sponsors.active=x.sponsors.active||[];
    x.sponsors.history=x.sponsors.history||[];
    x.sponsors.totalPln=Number(x.sponsors.totalPln)||0;
    x.sponsors.declined=Number(x.sponsors.declined)||0;
    if(!('lastOfferYear' in x.sponsors)) x.sponsors.lastOfferYear=null;
    x.records=x.records||{unlocked:[],byId:{}};
    x.records.unlocked=x.records.unlocked||[];
    x.records.byId=x.records.byId||{};
    return x;
  }

  /**
   * Woła core zaraz po dopisaniu rekordu sezonu do state.careerSeasons.
   * Zwraca notatki do dopięcia do podsumowania sezonu — nie dotyka DOM.
   */
  function onSeasonEnd(state,seasonRecord,helpers){
    const x=ensure(state);
    if(!x||!seasonRecord) return {notes:[]};
    const log=makeLog(helpers);
    const notes=[];

    const seasonTrophies=(state.trophyHistory||[]).filter(t=>t.year===state.seasonYear).length;
    const ctx={seasonTrophies};

    // 1. Kibice — najpierw, bo sponsorzy patrzą na nastroje na trybunach.
    const fans=updateFans(state,seasonRecord,ctx,helpers);
    if(fans){
      seasonRecord.fanRatingBefore=fans.before;
      seasonRecord.fanRatingAfter=fans.after;
      seasonRecord.fanRatingDelta=fans.delta;
      if(fans.delta!==0||fans.boost){
        notes.push(`kibice ${fans.after}/100 (${fans.delta>=0?'+':''}${fans.delta}) • ${fans.tier}`);
        log(`Trybuny ${state.club?.name||fans.club}: ${fans.tier}`,
          `${fans.before} → ${fans.after} (${fans.delta>=0?'+':''}${fans.delta})${fans.parts.length?` • ${fans.parts.join(' • ')}`:''}`);
      }
    }

    // 2. Sponsorzy — wypłaty i klauzule.
    const sponsors=settleSponsors(state,seasonRecord,ctx,helpers);
    if(sponsors.income>0||sponsors.notes.length){
      state.careerEarningsPln=(state.careerEarningsPln||0)+sponsors.income;
      seasonRecord.sponsorIncomePln=sponsors.income;
      notes.push(`sponsorzy ${shortPln(sponsors.income)}`);
      log(`Przychody pozaboiskowe: ${shortPln(sponsors.income)}`,sponsors.notes.join(' • '));
    } else {
      seasonRecord.sponsorIncomePln=0;
    }

    // 3. Rekordy — na końcu, żeby widziały już pieniądze i sympatię kibiców.
    const fresh=evaluateRecords(state);
    fresh.forEach(r=>log(`REKORD: ${r.label}`,`${r.tier} • ${r.desc}`));
    if(fresh.length) notes.push(`nowe rekordy: ${fresh.map(r=>r.label).join(', ')}`);

    return {notes,fans,sponsorIncome:sponsors.income,records:fresh};
  }

  window.PPS_CAREER_EXTRAS={
    VERSION,
    ensure,
    onSeasonEnd,
    sponsorDecision,
    evaluateRecords,
    fanRating,
    currentFanRating,
    fanTierLabel,
    commercialHtml,
    cabinetHtml,
    chartsHtml,
    retirementHtml,
    recordDefinitions:()=>RECORDS.slice()
  };

  window.PPS?.mod?.registerPack?.({
    id: 'career-extras',
    requires: ['sponsors_fans_records'],
    init() {
      window.PPS?.hooks?.on?.('afterSeason', (ctx) => {
        if (!ctx?.state || !window.PPS?.features?.isEnabled?.('sponsors_fans_records')) return ctx;
        return ctx;
      });
    }
  });
})();
