/*
 * NSS — gotowy kontroler łączący czysty silnik turnieju i meczu z DOM-em.
 *
 * Zależności (w tej kolejności):
 * 01-nss-dane-reprezentacji.js
 * 02-nss-silnik-meczowy.js
 * 03-nss-turnieje.js
 * 04-nss-turnieje-ui.css
 * 05-nss-turnieje-ui.html
 */
(function (global) {
  'use strict';

  if(!global.NSSMatchEngine||!global.NSSTournamentEngine){
    throw new Error('Brakuje NSSMatchEngine lub NSSTournamentEngine.');
  }

  const escapeHtml=value=>String(value).replace(/[&<>"']/g,ch=>({
    '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
  })[ch]);

  // Silnik przyjmuje zatrzymanie jako wartość względem środka (0.5), ale
  // gracz widzi piksele: piłkę, tor i okrąg rękawic. Przeliczenie sprawia,
  // że krawędź widocznego okręgu jest dokładnie krawędzią udanej obrony,
  // niezależnie od długości oraz prędkości wylosowanej trajektorii.
  function goalkeeperVisualValue(phaseValue,pathHalf,zoneRadius,tolerance){
    const half=Math.max(1,Number(pathHalf)||1);
    const radius=Math.max(1,Number(zoneRadius)||1);
    const allowed=Math.max(.001,Number(tolerance)||.001);
    const spatialOffset=((Number(phaseValue)||0)*2-1)*half;
    return Math.max(0,Math.min(1,.5+(spatialOffset/radius)*allowed));
  }
  function goalkeeperVisualValueFromDistance(distance,zoneRadius,ballRadius,tolerance){
    const radius=Math.max(1,Number(zoneRadius)||1);
    const ball=Math.max(0,Number(ballRadius)||0);
    const allowed=Math.max(.001,Number(tolerance)||.001);
    // Minimalny margines 2–4 px usuwa różnice wynikające z obramowania i
    // skalowania mobilnego. O sukcesie nadal decyduje widoczna strefa dłoni,
    // nie niewidzialny, szerszy prostokąt.
    const catchRadius=radius+Math.min(4,Math.max(2,ball*.18));
    const error=Math.max(0,Number(distance)||0)/catchRadius*allowed;
    return Math.max(0,Math.min(1,.5+error));
  }
  global.NSSGoalkeeperGeometry=Object.freeze({goalkeeperVisualValue,goalkeeperVisualValueFromDistance});

  // ---- dźwięk meczu ----------------------------------------------------
  // Generator bez plików i bez bibliotek: krótkie sygnały z oscylatorów.
  // Kontekst powstaje dopiero przy pierwszym kliknięciu gracza, bo bez
  // interakcji przeglądarki i tak blokują odtwarzanie.
  const matchAudio=(function(){
    let ctx=null,master=null;
    let enabled=true,supported=true;
    try{ enabled=window.localStorage.getItem('nss-match-sound')!=='off'; }catch(error){ /* prywatny tryb przeglądarki */ }

    function audioFeatureOn(){
      return !window.PPS?.features || window.PPS.features.isEnabled('match_audio_haptics');
    }

    function ensure(){
      if(!enabled||!supported||!audioFeatureOn()) return null;
      if(ctx) return ctx;
      const Ctor=window.AudioContext||window.webkitAudioContext;
      if(!Ctor){ supported=false; return null; }
      try{
        ctx=new Ctor();
        master=ctx.createGain();
        master.gain.value=.5;
        master.connect(ctx.destination);
      }catch(error){ supported=false; ctx=null; }
      return ctx;
    }

    function tone({freq=440,to=null,duration=.18,type='sine',volume=.28,delay=0}){
      const audio=ensure();
      if(!audio) return;
      const at=audio.currentTime+delay;
      const osc=audio.createOscillator(),gain=audio.createGain();
      osc.type=type;
      osc.frequency.setValueAtTime(freq,at);
      if(to) osc.frequency.exponentialRampToValueAtTime(Math.max(24,to),at+duration);
      gain.gain.setValueAtTime(.0001,at);
      gain.gain.linearRampToValueAtTime(volume,at+.014);
      gain.gain.exponentialRampToValueAtTime(.0001,at+duration);
      osc.connect(gain); gain.connect(master);
      osc.start(at); osc.stop(at+duration+.04);
    }

    function noise({duration=.25,volume=.2,frequency=900,delay=0,type='bandpass'}){
      const audio=ensure();
      if(!audio) return;
      const at=audio.currentTime+delay;
      const length=Math.max(1,Math.floor(audio.sampleRate*duration));
      const buffer=audio.createBuffer(1,length,audio.sampleRate);
      const data=buffer.getChannelData(0);
      for(let i=0;i<length;i++) data[i]=(Math.random()*2-1);
      const source=audio.createBufferSource();
      source.buffer=buffer;
      const filter=audio.createBiquadFilter();
      filter.type=type; filter.frequency.value=frequency;
      const gain=audio.createGain();
      gain.gain.setValueAtTime(volume,at);
      gain.gain.exponentialRampToValueAtTime(.0001,at+duration);
      source.connect(filter); filter.connect(gain); gain.connect(master);
      source.start(at); source.stop(at+duration+.04);
    }

    const cues={
      whistle(){ tone({freq:2100,to:2400,duration:.13,type:'square',volume:.16}); tone({freq:2100,to:1900,duration:.16,type:'square',volume:.14,delay:.17}); },
      kickoff(){ tone({freq:1800,to:2300,duration:.3,type:'square',volume:.18}); },
      goal(){
        [523,659,784,1047].forEach((freq,index)=>tone({freq,duration:.34,type:'triangle',volume:.26,delay:index*.085}));
      },
      conceded(){ tone({freq:340,to:150,duration:.55,type:'sawtooth',volume:.2}); },
      save(){ tone({freq:880,to:1250,duration:.16,type:'triangle',volume:.24}); },
      miss(){ tone({freq:420,to:260,duration:.32,type:'sine',volume:.18}); },
      card(){ tone({freq:220,duration:.09,type:'square',volume:.2}); tone({freq:196,duration:.11,type:'square',volume:.18,delay:.12}); },
      // Seria karnych ma dziesiątki uderzeń — pełna fanfara przy każdym byłaby
      // nie do zniesienia, więc dostaje własną, krótką parę sygnałów.
      shootoutScored(){ tone({freq:660,to:880,duration:.2,type:'triangle',volume:.24}); },
      shootoutMissed(){ tone({freq:400,to:220,duration:.28,type:'sawtooth',volume:.2}); },
      buildup(){ tone({freq:300,to:620,duration:.42,type:'sine',volume:.13}); },
      strike(){ noise({duration:.14,volume:.3,frequency:1500}); },
      tick(){ tone({freq:900,duration:.05,type:'square',volume:.12}); },
      lock(){ tone({freq:1200,duration:.07,type:'square',volume:.16}); },
      final(){ [0,.18,.36].forEach(delay=>tone({freq:1900,to:1500,duration:.22,type:'square',volume:.16,delay})); }
    };

    return {
      play(name){ if(!enabled) return; const cue=cues[name]; if(cue) cue(); },
      isEnabled(){ return enabled; },
      toggle(){
        enabled=!enabled;
        try{ window.localStorage.setItem('nss-match-sound',enabled?'on':'off'); }catch(error){ /* prywatny tryb */ }
        return enabled;
      }
    };
  })();

  // Krótkie wibracje na telefonie towarzyszą tylko najmocniejszym momentom.
  function buzz(pattern){
    try{ if(navigator&&typeof navigator.vibrate==='function') navigator.vibrate(pattern); }
    catch(error){ /* przeglądarka bez wsparcia */ }
  }

  function createController(config) {
    const root=typeof config.root==='string'?document.querySelector(config.root):config.root;
    if(!root)throw new Error('Nie znaleziono elementu interfejsu turnieju.');
    const tournament=config.tournamentEngine||global.NSSTournamentEngine.createEngine();
    const match=config.matchEngine||global.NSSMatchEngine.createEngine();
    const hooks={
      getPlayer:config.getPlayer||(()=>({overall:65,position:'MID',status:'Podstawowy'})),
      applyPlayerPatch:config.applyPlayerPatch||(()=>{}),
      log:config.log||(()=>{}),
      setHostVisible:config.setHostVisible||(()=>{}),
      onTournamentComplete:config.onTournamentComplete||(()=>{}),
      getTeamPalette:config.getTeamPalette||(()=>null),
      getNationalSuspension:config.getNationalSuspension||(()=>0),
      consumeNationalSuspension:config.consumeNationalSuspension||(()=>{}),
      registerNationalRedCard:config.registerNationalRedCard||(()=>{}),
      // Mosty przekazane przez adapter muszą trafić do lokalnego obiektu hooków.
      // Bez tego ekran miał etykietę MULTIPLAYER, ale mecz reprezentacji omijał
      // sesję co-op i każdy klient liczył własny przebieg oraz własny wynik.
      coopNationalMatch:typeof config.coopNationalMatch==='function'
        ?config.coopNationalMatch:null,
      simulatePlayerAppearance:typeof config.simulatePlayerAppearance==='function'
        ?config.simulatePlayerAppearance:null,
      withSeed:typeof config.withSeed==='function'
        ?config.withSeed:((_seed,fn)=>fn()),
      resolveKnockoutScore:typeof config.resolveKnockoutScore==='function'
        ?config.resolveKnockoutScore:null
    };

    const overview=root.querySelector('[data-nss-view="overview"]');
    const matchView=root.querySelector('[data-nss-view="match"]');
    const el=name=>root.querySelector(`[data-nss="${name}"]`);
    const speedButtons=[...root.querySelectorAll('[data-nss-speed]')];
    // multiplayer — stałe tempo wspólnego meczu; oba klienty muszą iść w tym
    // samym rytmie, inaczej logi się rozjeżdżają przy różnym WOLNO/SZYBKO.
    const delays=config.delays||{slow:2400,normal:1300,fast:550,multiplayer:700};
    let speed='normal';
    let speedLocked=false;
    let speedBeforeLock='normal';

    function paintSpeedButtons(){
      speedButtons.forEach(item=>{
        const value=item.dataset.nssSpeed;
        const isMp=value==='multiplayer';
        item.classList.toggle('nss-active',value===speed);
        if(speedLocked){
          item.disabled=!isMp;
          item.classList.toggle('nss-hidden',!isMp);
        }else{
          item.disabled=false;
          item.classList.toggle('nss-hidden',isMp);
        }
      });
    }
    function lockMultiplayerSpeed(){
      if(speedLocked) return;
      speedBeforeLock=speed==='multiplayer'?'normal':speed;
      speedLocked=true;
      speed='multiplayer';
      paintSpeedButtons();
    }
    function unlockMultiplayerSpeed(){
      if(!speedLocked) return;
      speedLocked=false;
      speed=speedBeforeLock||'normal';
      paintSpeedButtons();
    }
    paintSpeedButtons();
    speedButtons.forEach(button=>button.addEventListener('click',()=>{
      if(speedLocked) return;
      speed=button.dataset.nssSpeed;
      paintSpeedButtons();
    }));

    const soundButton=el('sound-btn');
    function paintSoundButton(){
      if(!soundButton) return;
      const on=matchAudio.isEnabled();
      soundButton.textContent=on?'🔊 DŹWIĘK':'🔇 CISZA';
      soundButton.setAttribute('aria-pressed',on?'true':'false');
      soundButton.classList.toggle('nss-active',on);
    }
    if(soundButton){
      paintSoundButton();
      soundButton.addEventListener('click',()=>{
        matchAudio.toggle();
        paintSoundButton();
      });
    }

    // Tempo relacji zależy od tego, co dzieje się na boisku. Zdarzenia tła
    // przelatują szybko, a przy wysokiej stawce mecz sam zwalnia.
    function beatDelay(status,event){
      const base=delays[speed];
      if(!status||!status.drama) return base;
      const tension=Math.max(status.stakes||0,Math.abs(status.momentum||0)*.6);
      const dramatic=event&&(event.type==='decision'||event.goal||event.type==='phase');
      const scale=dramatic?1+tension*.55:Math.max(.32,.62-tension*.15);
      return Math.round(base*scale);
    }

    function paintTension(status){
      const meter=el('match-tension');
      if(!meter) return;
      const status_=status||{};
      const tension=Math.max(0,Math.min(1,Math.max(status_.stakes||0,Math.abs(status_.momentum||0)*.7)));
      const fill=meter.querySelector('i');
      if(fill) fill.style.width=`${(tension*100).toFixed(0)}%`;
      const momentum=status_.momentum||0;
      meter.dataset.mood=momentum>.25?'up':momentum<-.25?'down':'flat';
      meter.setAttribute('aria-label',`Napięcie meczu ${(tension*100).toFixed(0)} procent`);
    }

    function show(which) {
      overview.classList.toggle('nss-hidden',which!=='overview');
      matchView.classList.toggle('nss-hidden',which!=='match');
    }

    function primaryButton(label) {
      return new Promise(resolve=>{
        const actions=el('actions');
        actions.innerHTML='';
        const button=document.createElement('button');
        button.type='button';
        button.className='nss-button nss-primary';
        button.textContent=label;
        button.onclick=resolve;
        actions.appendChild(button);
      });
    }

    async function overviewScreen({kicker,title,summary,content,button,autoSeconds=0}) {
      show('overview');
      el('kicker').textContent=kicker;
      el('title').textContent=title;
      el('summary').textContent=summary||'';
      el('content').innerHTML=content||'';
      const label=button||'DALEJ →';
      const seconds=Math.max(0,Number(autoSeconds)||0);
      if(seconds<=0){
        await primaryButton(label);
        return;
      }
      // Wspólny turniej: bez obowiązkowego „ZAGRAJ KOLEJKĘ" i bez wcześniejszego
      // kliknięcia — czysty timer, identyczny u każdego (inaczej jeden
      // przyspieszał start, a reszta jeszcze liczyła sekundy).
      await new Promise(resolve=>{
        let left=seconds;
        let done=false;
        const finish=()=>{
          if(done) return;
          done=true;
          if(timer) clearInterval(timer);
          resolve();
        };
        const render=()=>{
          const actions=el('actions');
          actions.innerHTML='';
          const note=document.createElement('p');
          note.className='nss-note';
          note.textContent=left>0
            ?`Start za ${left} s — u wszystkich naraz, tempo wspólne.`
            :'Start…';
          actions.appendChild(note);
          const ghost=document.createElement('button');
          ghost.type='button';
          ghost.className='nss-button nss-primary';
          ghost.textContent=left>0?`${label} · ${left}`:label;
          ghost.disabled=true;
          ghost.setAttribute('aria-disabled','true');
          actions.appendChild(ghost);
        };
        render();
        const timer=setInterval(()=>{
          left-=1;
          if(left<=0){ finish(); return; }
          render();
        },1000);
      });
    }

    function tableHtml(rows,{third=false,thirdAdvance=8}={}) {
      const body=rows.map((row,index)=>{
        const gd=row.gf-row.ga;
        const classes=[
          row.team.isPoland?'nss-poland':'',
          third&&index===thirdAdvance-1?'nss-cut':'',
          !third&&index===1?'nss-cut':''
        ].filter(Boolean).join(' ');
        return `<tr class="${classes}">
          <td>${index+1}</td><td>${escapeHtml(row.team.name)}</td>
          ${third?`<td>${escapeHtml(row.group)}</td>`:''}
          <td>${row.played}</td><td>${row.pts}</td><td>${row.gf}:${row.ga}</td>
          <td>${gd>0?'+':''}${gd}</td><td>${row.team.strength}</td>
        </tr>`;
      }).join('');
      return `<div class="nss-table-wrap"><table class="nss-table"><thead><tr>
        <th>#</th><th>Drużyna</th>${third?'<th>Grupa</th>':''}
        <th>M</th><th>Pkt</th><th>Bramki</th><th>Bilans</th><th>OVR</th>
      </tr></thead><tbody>${body}</tbody></table></div>`;
    }

    function resultListHtml(results) {
      return `<div class="nss-results">${results.map(item=>
        `<div class="nss-result">${escapeHtml(item.a.name)}
          <span class="nss-score-inline">${item.gf}:${item.ga}</span><br>
          ${escapeHtml(item.b.name)}</div>`
      ).join('')}</div>`;
    }

    function bracketHtml(matches,withScores=false) {
      return `<div class="nss-bracket">${matches.map(item=>{
        const poland=item.a.isPoland||item.b.isPoland;
        const suffix=withScores&&item.result
          ? `${item.result.matchGf??item.result.gf}:${item.result.matchGa??item.result.ga}${item.result.penalties&&item.result.penaltyScore?` (k. ${item.result.penaltyScore.home}:${item.result.penaltyScore.away})`:item.result.penalties?' k.':item.result.extra?' d.':''}`
          : '';
        return `<div class="nss-bracket-match${poland?' nss-poland':''}">
          ${escapeHtml(item.a.name)}
          ${suffix?`<span class="nss-score-inline">${suffix}</span>`:''}<br>
          ${escapeHtml(item.b.name)}</div>`;
      }).join('')}</div>`;
    }

    function appendMatchLine(text,className='') {
      const line=document.createElement('div');
      line.className=`nss-log-line ${className}`.trim();
      line.textContent=text;
      const log=el('match-log');
      log.appendChild(line);
      log.scrollTop=log.scrollHeight;
    }

    function updateScore(score) {
      el('match-score').textContent=`${score.poland} : ${score.opponent}`;
    }

    // Krótki błysk przy bramce — tylko wokół relacji i tablicy wyniku, żeby
    // nie migotał cały widok meczu.
    function flashMatch(kind){
      const targets=[el('match-log-shell')||el('match-log'),el('match-score')].filter(Boolean);
      if(!targets.length) return;
      const className=kind==='us'?'nss-flash-us':'nss-flash-them';
      targets.forEach(target=>{
        target.classList.remove('nss-flash-us','nss-flash-them');
        void target.offsetWidth;
        target.classList.add(className);
      });
      setTimeout(()=>targets.forEach(target=>
        target.classList.remove('nss-flash-us','nss-flash-them')),900);
    }

    // Zapowiedź zagrania pokazywana przed jego rozstrzygnięciem — cała
    // dramaturgia dwutaktu sprowadza się do tej jednej linijki i pauzy po niej.
    const SUSPENSE_LINES={
      setPiece:['Rozbiegasz się do piłki…','Ustawiasz piłkę i cofasz się o trzy kroki…'],
      header:['Wyskakujesz najwyżej ze wszystkich…','Szykujesz się do główki…'],
      shoot:['Składasz się do strzału…','Bierzesz zamach…','Otwierasz nogę do uderzenia…'],
      dribble:['Ruszasz prosto na obrońcę…','Przyspieszasz i szukasz luki…'],
      pass:['Podnosisz głowę i szukasz kolegi…','Szykujesz zagranie…'],
      tackle:['Wchodzisz w pojedynek…','Skracasz dystans do rywala…'],
      goalkeeper:['Rzucasz się za piłką…','Odbijasz się od linii…']
    };
    function suspenseLine(context,choice){
      const selected=Array.isArray(choice&&choice.selected)?choice.selected:[];
      const key=['setPiece','header','shoot','dribble','pass','tackle','goalkeeper']
        .find(candidate=>selected.includes(candidate));
      if(!key) return '';
      const lines=SUSPENSE_LINES[key];
      return lines[Math.floor(Math.random()*lines.length)];
    }

    function matchPalette(palette){
      return palette&&palette.primary&&palette.secondary
        ?palette
        :{primary:'#f8f4ea',secondary:'#171717',shadow:'#c9252d',source:'neutral'};
    }

    function paletteLuminance(hex){
      const clean=String(hex||'').replace('#','');
      if(!/^[0-9a-f]{6}$/i.test(clean))return 0;
      const values=[0,2,4].map(i=>parseInt(clean.slice(i,i+2),16)/255)
        .map(x=>x<=.03928?x/12.92:Math.pow((x+.055)/1.055,2.4));
      return values[0]*.2126+values[1]*.7152+values[2]*.0722;
    }

    function readableTeamInk(primary,secondary){
      const bg=paletteLuminance(primary),fg=paletteLuminance(secondary);
      const contrast=(Math.max(bg,fg)+.05)/(Math.min(bg,fg)+.05);
      return contrast>=3?secondary:(bg>.42?'#171717':'#ffffff');
    }

    function styleTeamName(element,name,palette){
      if(!element)return;
      const colours=matchPalette(palette);
      element.textContent=name;
      element.style.setProperty('--team-primary',colours.primary);
      element.style.setProperty('--team-secondary',colours.secondary);
      element.style.setProperty('--team-shadow',colours.shadow||colours.secondary);
      element.style.setProperty('--team-ink',readableTeamInk(colours.primary,colours.secondary));
      element.dataset.colourSource=colours.source||'club';
    }

    function wait(ms) { return new Promise(resolve=>setTimeout(resolve,ms)); }

    const SKILLS=global.NSSMatchEngine.SKILLS;
    const ATTR_GROUPS=global.NSSMatchEngine.ATTR_GROUPS;
    const ATTR_LABELS=global.NSSMatchEngine.ATTR_LABELS;
    const SKILL_LABELS=Object.fromEntries(SKILLS.map(([key,label])=>[key,label]));

    function updateStatusPanel(session) {
      const status=session.getStatus();
      const s=status.stats;
      const title=el('stat-title');
      const multi=(session.meta.seats||[]).length>1;
      if(title) title.textContent=multi?'Twój występ':'Występ zawodnika';
      el('stat-rating').textContent=s.rating.toFixed(1);
      el('stat-personal').textContent=`${status.personalEventsSeen} / ${status.personalTarget}`;
      el('stat-goals').textContent=s.goals;
      el('stat-assists').textContent=s.assists;
      el('stat-saves').textContent=s.saves||0;
      el('stat-conceded').textContent=s.goalsConceded||0;
      el('stat-shots').textContent=`${s.shots} / ${s.shotsOn}`;
      el('stat-passes').textContent=`${s.passesOk} / ${s.passes}`;
      el('stat-dribbles').textContent=`${s.dribblesOk} / ${s.dribbles}`;
      el('stat-tackles').textContent=`${s.tacklesOk} / ${s.tackles}`;
      el('stat-turnovers').textContent=s.turnovers;
      const cards=el('stat-cards');
      if(cards) cards.textContent=s.yellowCards||s.redCards?`🟨 ${s.yellowCards} • 🟥 ${s.redCards}`:'—';
      el('condition-meter').style.width=`${status.conditionPct.toFixed(0)}%`;
      el('condition-text').textContent=`Kondycja ${status.conditionPct.toFixed(0)}% • zużycie tylko meczowe`;
      // Wspólny mecz: osobny dorobek każdego miejsca — żeby nie wyglądało
      // jak jedna wspólna karta statystyk.
      const roster=el('stat-roster');
      if(roster){
        const seats=session.meta.seats||[];
        const bySeat=status.statsBySeat||{};
        if(seats.length>1){
          roster.classList.remove('nss-hidden');
          roster.innerHTML=`<div class="nss-stat-roster-label">Dorobek miejsc</div>${seats.map(seat=>{
            const st=bySeat[seat.id]||{};
            const mine=seat.id===status.seatId;
            const who=mine?'Ty':escapeHtml(seat.name||'Gracz');
            const side=seat.team==='away'?'goście':'gospodarze';
            return `<div class="nss-stat-roster-row${mine?' nss-stat-roster-mine':''}"><strong>${who}</strong><span>${side}</span><b>${st.goals||0} G • ${st.assists||0} A</b></div>`;
          }).join('')}`;
        }else{
          roster.classList.add('nss-hidden');
          roster.innerHTML='';
        }
      }
      paintTension(status);
      return status;
    }

    // Łańcuch akcji: gracz widzi, ile ogniw już ugrał i jak duży bonus niesie
    // dalsze ciągnięcie tej samej akcji.
    function renderChain(depth,boost){
      const box=el('chain-indicator');
      if(!box) return;
      if(!depth){
        box.classList.add('nss-hidden');
        box.innerHTML='';
        box.dataset.depth='0';
        return;
      }
      box.classList.remove('nss-hidden');
      box.dataset.depth=String(Math.min(depth,5));
      const pips=Array.from({length:5},(unused,index)=>
        `<i class="${index<depth?'nss-chain-pip nss-on':'nss-chain-pip'}"></i>`).join('');
      box.innerHTML=`<span class="nss-chain-label">AKCJA TRWA ×${depth}</span>
        <span class="nss-chain-pips">${pips}</span>
        <span class="nss-chain-boost">przewaga +${Math.round((boost||0)*100)}%</span>`;
    }

    const shootoutNames={home:'My',away:'Rywal'};
    function renderShootout(view){
      const board=el('shootout-board');
      if(!board) return;
      if(!view){
        board.classList.add('nss-hidden');
        board.innerHTML='';
        return;
      }
      board.classList.remove('nss-hidden');
      const row=team=>view.kicks.filter(kick=>kick.team===team).map(kick=>
        `<i class="nss-kick ${kick.scored?'nss-kick-scored':'nss-kick-missed'}${kick.byPlayer?' nss-kick-mine':''}"></i>`
      ).join('')||'<i class="nss-kick nss-kick-empty"></i>';
      board.innerHTML=`<div class="nss-shootout-head">
          RZUTY KARNE ${view.suddenDeath?'• NAGŁA ŚMIERĆ':`• kolejka ${Math.min(view.round,5)}/5`}
          <b>${view.home} : ${view.away}</b>
        </div>
        <div class="nss-shootout-row"><span>${escapeHtml(shootoutNames.home)}</span><div>${row('home')}</div></div>
        <div class="nss-shootout-row"><span>${escapeHtml(shootoutNames.away)}</span><div>${row('away')}</div></div>`;
    }

    function renderSkillBars(status) {
      const wrap=el('skill-bars');
      wrap.innerHTML='';
      Object.entries(ATTR_LABELS).forEach(([key,label])=>{
        const value=status.current[key];
        const row=document.createElement('div');
        row.className='nss-skill-row';
        row.dataset.nssSkillRow=key;
        row.innerHTML=`<span>${escapeHtml(label)}</span><div class="nss-mini-track"><div class="nss-mini-fill" style="width:${clampPct(value)}%"></div></div><b>${(value*30/99).toFixed(1)}</b>`;
        wrap.appendChild(row);
      });
    }
    function clampPct(v){ return Math.max(0,Math.min(100,v/99*100)); }

    function flashSkillRow(key) {
      if(!key) return;
      const row=root.querySelector(`[data-nss-skill-row="${key}"]`);
      if(!row) return;
      row.classList.remove('nss-flash');
      void row.offsetWidth;
      row.classList.add('nss-flash');
    }

    // practice:true — tryb poligonu. Tło meczu przelatuje bez pauz, a gra
    // zatrzymuje się wyłącznie na decyzjach gracza. Wynik nie wraca do kariery.
    // seed/seats/mySeatId/remote — tryb wspólnego meczu co-opu. `seats` opisuje
    // wszystkich ludzi na boisku (także z drużyny przeciwnej), `mySeatId` mówi,
    // które sytuacje należą do tego klienta, a `remote` dostarcza decyzje
    // pozostałych uczestników (lockstep przez serwer).
    async function playMatch({kicker,homeName='Polska',fixture,knockout,national=false,playerOverride=null,practice=false,seed=null,seats=null,mySeatId=null,remote=null,multiplayer=false}) {
      show('match');
      // Wspólny mecz: wymuszamy tempo MULTIPLAYER i blokujemy WOLNO/NORMALNIE/
      // SZYBKO — różna szybkość u dwóch klientów rozjeżdżała relację w logu.
      const sharedMatch=!!(multiplayer||remote||(Array.isArray(seats)&&seats.length>1));
      if(sharedMatch) lockMultiplayerSpeed();
      else unlockMultiplayerSpeed();
      // Wyjście z poligonu w dowolnym momencie (z powrotem do wyboru trybu).
      let aborted=false;
      const abortWaiters=new Set();
      function requestAbort(){
        if(aborted) return;
        aborted=true;
        abortWaiters.forEach(fn=>{ try{ fn(); }catch(_){ /* ignore */ } });
        abortWaiters.clear();
      }
      function onAbort(fn){
        if(aborted){ fn(); return ()=>{}; }
        abortWaiters.add(fn);
        return ()=>abortWaiters.delete(fn);
      }
      function waitMatch(ms){
        return new Promise(resolve=>{
          if(aborted){ resolve(); return; }
          const timer=setTimeout(resolve,ms);
          onAbort(()=>{ clearTimeout(timer); resolve(); });
        });
      }
      const exitBtn=el('exit-practice');
      if(practice && exitBtn){
        exitBtn.classList.remove('nss-hidden');
        exitBtn.onclick=()=>requestAbort();
      }else if(exitBtn){
        exitBtn.classList.add('nss-hidden');
        exitBtn.onclick=null;
      }
      function cleanupPracticeUi(){
        unlockMultiplayerSpeed();
        if(!exitBtn) return;
        exitBtn.classList.add('nss-hidden');
        exitBtn.onclick=null;
        el('decision')?.classList.add('nss-hidden');
        el('match-actions').innerHTML='';
      }
      // Poligon nie pyta kariery o zawodnika — override opisuje go w całości.
      // Dzięki temu działa też z menu startowego, gdy żadna kariera nie istnieje.
      const player={...(practice?{}:hooks.getPlayer()),...(playerOverride||{})};
      const nationalMatch=!!national||homeName==='Polska';
      const homePalette=matchPalette(hooks.getTeamPalette({name:homeName,team:null,national:nationalMatch,home:true}));
      const awayPalette=matchPalette(hooks.getTeamPalette({name:fixture.opponent.name,team:fixture.opponent,national:nationalMatch,home:false}));
      // Wspólny mecz: obsadę miejsc podaje sesja co-opu, a `player` zostaje
      // wyłącznie dla starych, jednoosobowych wywołań.
      const seatList=Array.isArray(seats)&&seats.length?seats:null;
      const localSeatId=seatList
        ?(mySeatId||seatList[0].id)
        :null;
      // Numer kolejki lockstepu — rośnie przy każdej sytuacji, więc oba
      // klienty numerują decyzje tak samo.
      let turnNo=0;

      // Cudza sytuacja: zamiast panelu decyzji pokazujemy, na kogo czekamy.
      function showRemoteWait(seat, context){
        const decision=el('decision');
        if(!decision) return;
        decision.classList.remove('nss-hidden');
        const who=seat?.name||'współgracz';
        const where=seat?.teamName?` • ${seat.teamName}`:'';
        const kind=context?.type;
        const title=kind==='goalkeeper'
          ?`Interwencja: ${who}${where}. Czekasz na paradę…`
          :kind==='penalty'
            ?`${who}${where} staje do jedenastki. Czekasz na jego decyzję…`
            :kind==='defense'
              ?`${who}${where} w pojedynku obronnym. Czekasz na jego decyzję…`
              :`Piłkę ma ${who}${where}. Czekasz na jego decyzję…`;
        el('decision-title').textContent=title;
        el('skill-buttons').innerHTML='';
        el('secondary-actions').innerHTML='';
        el('tip').textContent='Wspólny mecz — teraz gra druga osoba.';
        // Paski cech muszą iść z miejscem, które ma piłkę. Domyślne
        // getStatus() to lokalny gracz — obserwator widział wtedy własne OVR
        // obok „Piłkę ma Andrzej…" i wyglądało to jak rozjazd lockstepu.
        if(seat?.id) renderSkillBars(session.getStatus(seat.id));
        // Bez łańcucha / flaszy — obserwujesz decyzję, nie grasz jej.
        renderChain(0,0);
        const play=el('play-btn'), clear=el('clear-btn');
        if(play){ play.disabled=true; play.textContent='CZEKAM…'; }
        if(clear) clear.disabled=true;
      }
      function hideRemoteWait(){
        const play=el('play-btn'), clear=el('clear-btn');
        if(play){ play.disabled=false; play.textContent='GRAJ'; }
        if(clear) clear.disabled=false;
        el('decision')?.classList.add('nss-hidden');
        // Po cudzej akcji wracamy do Twoich cech (panel i tak się chowa).
        renderSkillBars(session.getStatus());
      }

      /** Czy zdarzenie dotyczy drużyny lokalnego gracza (kolory i dźwięki). */
      function seatIsMine(seatId){
        if(!seatList||!localSeatId||!seatId) return true;
        const mine=(session.meta.seats||[]).find(s=>s.id===localSeatId);
        const theirs=(session.meta.seats||[]).find(s=>s.id===seatId);
        return !mine||!theirs||mine.team===theirs.team;
      }
      function seatMeta(seatId){
        return (session.meta.seats||[]).find(s=>s.id===seatId)||null;
      }
      /**
       * Wspólny mecz: w logu widać, czyja to sytuacja. Cudze linie idą w 3. osobie,
       * żeby „Przejmujesz piłkę" nie brzmiało jak Twoja akcja.
       */
      function toSpectatorVoice(text){
        let t=String(text||'');
        const pairs=[
          [/Nie podejmujesz/g,'Nie podejmuje'],[/Nie decydujesz/g,'Nie decyduje'],
          [/Nie reagujesz/g,'Nie reaguje'],[/Nie opanowujesz/g,'Nie opanowuje'],
          [/Nie zdążyłeś/g,'Nie zdążył'],[/Nie sięgasz/g,'Nie sięga'],
          [/Przejmujesz/g,'Przejmuje'],[/Dostajesz/g,'Dostaje'],[/Zagrywasz/g,'Zagrywa'],
          [/Podajesz/g,'Podaje'],[/Bierzesz/g,'Bierze'],[/Składasz/g,'Składa'],
          [/Podnosisz/g,'Podnosi'],[/Ruszasz/g,'Rusza'],[/Wchodzisz/g,'Wchodzi'],
          [/Wahasz/g,'Waha'],[/Zatrzymujesz/g,'Zatrzymuje'],[/Odbijasz/g,'Odbija'],
          [/Rzucasz/g,'Rzuca'],[/Ustawiasz/g,'Ustawia'],[/Rozbiegasz/g,'Rozbiega'],
          [/Wyskakujesz/g,'Wyskakuje'],[/Szykujesz/g,'Szykuje'],[/Otwierasz/g,'Otwiera'],
          [/Przyspieszasz/g,'Przyspiesza'],[/Skracasz/g,'Skraca'],[/Spóźniasz/g,'Spóźnia'],
          [/Przytrzymujesz/g,'Przytrzymuje'],[/Osłaniasz/g,'Osłania'],[/Skutecznie osłaniasz/g,'Skutecznie osłania'],
          [/Bronisz/g,'Broni'],[/Łapiesz/g,'Łapie'],[/Sięgasz/g,'Sięga'],[/Wybijasz/g,'Wybija'],
          [/Masz /g,'Ma '],[/Jesteś /g,'Jest '],[/Grasz /g,'Gra '],
          [/Ciebie/g,'niego'],[/Tobą/g,'nim'],[/Tobie/g,'niemu'],
          [/Twoją/g,'jego'],[/Twoje/g,'jego'],[/Twój/g,'jego'],[/Twoim/g,'jego'],
          [/ Ci /g,' mu '],[/Cię/g,'go']
        ];
        pairs.forEach(([re,to])=>{ t=t.replace(re,to); });
        return t;
      }
      function logSeatLine(text,seatId,className=''){
        if(!seatList||seatList.length<2||!seatId){
          appendMatchLine(text,className);
          return;
        }
        const seat=seatMeta(seatId);
        const mine=seatId===localSeatId;
        const who=mine?'Ty':(seat?.name||'Współgracz');
        const body=mine?text:toSpectatorVoice(text);
        const tag=mine?'nss-log-seat-mine':'nss-log-seat-other';
        appendMatchLine(`${who} • ${body}`,`${className} ${tag}`.trim());
      }
      const session=match.createMatch({
        player:seatList?null:player,
        players:seatList,
        // Bez tego drugi uczestnik oglądałby mecz oczami pierwszego miejsca.
        localSeatId,
        homeName,
        polandStrength:fixture.poland.strength,
        opponent:fixture.opponent,
        knockout,
        seed:Number.isFinite(seed)?seed:undefined,
        practicePenalties:practice==='penalty',
        practiceGoalkeeper:practice==='goalkeeper'
      });
      el('match-kicker').textContent=kicker;
      const homeNameEl=el('match-home-name');
      const awayNameEl=el('match-away-name');
      if(homeNameEl&&awayNameEl){
        styleTeamName(homeNameEl,homeName,homePalette);
        styleTeamName(awayNameEl,fixture.opponent.name,awayPalette);
      }else{
        el('match-title').textContent=`${homeName} vs ${fixture.opponent.name}`;
      }
      matchView.style.setProperty('--match-home-accent',homePalette.shadow||homePalette.primary);
      matchView.style.setProperty('--match-away-accent',awayPalette.shadow||awayPalette.primary);
      el('match-score').textContent='0 : 0';
      el('match-meta').textContent=`Siła: ${homeName} ${Math.round(session.meta.home.effectiveRating)} • ${fixture.opponent.name} ${Math.round(session.meta.away?.effectiveRating??fixture.opponent.strength)}${fixture.poland.goldenGeneration?' • ZŁOTE POKOLENIE':''}`;
      el('match-log').innerHTML='';
      el('match-actions').innerHTML='';
      el('decision').classList.add('nss-hidden');
      shootoutNames.home=homeName;
      shootoutNames.away=fixture.opponent.name;
      renderShootout(null);
      renderChain(0,0);
      if(seatList&&seatList.length>1){
        (session.meta.seats||[]).forEach(s=>{
          const mine=s.id===localSeatId;
          const who=mine?'Ty':(s.name||'Współgracz');
          const role=mine?s.roleText:toSpectatorVoice(s.roleText);
          appendMatchLine(`${who} • ${role}`,mine?'nss-log-seat-mine':'nss-log-seat-other');
        });
      }else{
        appendMatchLine(session.meta.roleText);
      }
      updateStatusPanel(session);

      // Solo: „GRAMY →” to świadomy start + gest przeglądarki pod dźwięk.
      // Wspólny mecz: właśnie kliknięto GRAMY w głosowaniu — drugie potwierdzenie
      // tylko rozjeżdża kick-off u partnerów.
      if(!sharedMatch){
        await new Promise(resolve=>{
          if(aborted){ resolve(); return; }
          const button=document.createElement('button');
          button.type='button';
          button.className='nss-button nss-primary';
          button.textContent='GRAMY →';
          const done=()=>{ off(); resolve(); };
          button.onclick=done;
          const off=onAbort(done);
          el('match-actions').appendChild(button);
        });
      }
      if(aborted){ cleanupPracticeUi(); return {aborted:true}; }
      el('match-actions').innerHTML='';
      // Solo: klik był gestem pod audio. Co-op: próbujemy i tak (może być wyciszone).
      matchAudio.play('kickoff');

      // Rzut karny: trzy zatrzymania z rzędu — kierunek, wysokość i moc.
      // Trudność bierze się z tempa suwaków, nie z ukrytych procentów.
      function presentPenalty(event){
        return new Promise(resolve=>{
          const ctx=event.context;
          const info=ctx.penalty||{};
          const decision=el('decision');
          const reaction=decision.querySelector('.nss-reaction-wrap');
          const clear=el('clear-btn');
          const play=el('play-btn');
          const playRow=play.closest('.nss-play-row');
          const tip=el('tip');
          const secondary=el('secondary-actions');

          decision.classList.remove('nss-hidden');
          reaction.classList.add('nss-hidden');
          clear.classList.add('nss-hidden');
          playRow?.classList.add('nss-hidden');
          tip.classList.remove('nss-hidden');
          tip.textContent=session.getTip(['shoot'],null);
          el('decision-title').textContent=event.text;

          secondary.innerHTML=`<div class="nss-pk-layout">
            <div class="nss-pk-stage" aria-label="bramka z marginesem na pudło i słupki">
              <div class="nss-pk-goal" aria-hidden="true">
                <div class="nss-pk-net"></div>
                <div class="nss-pk-keeper" aria-label="bramkarz"><span>🧤</span></div>
              </div>
              <div class="nss-pk-aim-x"></div>
              <div class="nss-pk-aim-y"></div>
              <div class="nss-pk-spot nss-hidden"></div>
              <div class="nss-pk-ball nss-hidden"></div>
            </div>
            <div class="nss-pk-power" aria-label="moc uderzenia"><i></i></div>
            <div class="nss-pk-controls">
              <button type="button" class="nss-pk-action">ZATRZYMAJ KIERUNEK</button>
              <button type="button" class="nss-pk-panenka">PANENKA</button>
            </div>
            <div class="nss-pk-hint">Celuj w całe pole — poza słupkami i nad poprzeczką też da się pudłować. Im mocniej, tym większy rozrzut. Panenka tylko przed zatrzymaniem kierunku — i to czysty hazard.</div>
          </div>`;

          const aimXLine=secondary.querySelector('.nss-pk-aim-x');
          const aimYLine=secondary.querySelector('.nss-pk-aim-y');
          const spot=secondary.querySelector('.nss-pk-spot');
          const powerFill=secondary.querySelector('.nss-pk-power i');
          const actionButton=secondary.querySelector('.nss-pk-action');
          const panenkaButton=secondary.querySelector('.nss-pk-panenka');
          const hint=secondary.querySelector('.nss-pk-hint');

          const aimCycle=Math.max(600,Number(info.aimCycleMs)||1400);
          const powerCycle=Math.max(500,Number(info.powerCycleMs)||1000);
          let phase=0,started=performance.now(),raf=0,resolved=false;
          let aimX=.5,aimY=.5,power=.5;

          // Trójkątna fala: znacznik płynnie wraca, więc da się go złapać
          // rytmem, a nie samym refleksem. Zakres obejmuje też pudło poza bramką.
          function wave(now,cycle){
            const t=((now-started)%cycle)/cycle;
            return t<.5?t*2:2-t*2;
          }
          function paint(){
            aimXLine.style.left=`${(aimX*100).toFixed(2)}%`;
            aimYLine.style.top=`${(aimY*100).toFixed(2)}%`;
            powerFill.style.width=`${(power*100).toFixed(0)}%`;
            powerFill.dataset.level=power>.72?'high':power<.35?'low':'mid';
          }
          function animate(now){
            if(resolved) return;
            if(phase===0) aimX=wave(now,aimCycle);
            else if(phase===1) aimY=wave(now,aimCycle*.9);
            else if(phase===2) power=wave(now,powerCycle);
            paint();
            raf=requestAnimationFrame(animate);
          }
          const offAbort=onAbort(()=>{
            if(resolved) return;
            resolved=true;
            cancelAnimationFrame(raf);
            resolve({aborted:true});
          });
          function finish(payload){
            if(resolved) return;
            resolved=true;
            offAbort();
            cancelAnimationFrame(raf);
            actionButton.disabled=true;
            panenkaButton.disabled=true;
            matchAudio.play('strike');
            buzz(30);
            resolve({
              selected:['shoot'],
              secondary:payload,
              onResolved:outcome=>animatePenaltyShot(secondary,outcome)
            });
          }
          function advance(){
            matchAudio.play('lock');
            if(phase===0){
              phase=1;
              aimXLine.classList.add('nss-locked');
              // Panenka zawsze idzie na środek — po wyborze kierunku już nie.
              panenkaButton.disabled=true;
              panenkaButton.title='Panenka tylko przed zatrzymaniem kierunku';
              actionButton.textContent='ZATRZYMAJ WYSOKOŚĆ';
              hint.textContent='Nad poprzeczką i w słupek też można trafić — nie tylko w siatkę.';
            } else if(phase===1){
              phase=2;
              aimYLine.classList.add('nss-locked');
              spot.classList.remove('nss-hidden');
              spot.style.left=`${(aimX*100).toFixed(2)}%`;
              spot.style.top=`${(aimY*100).toFixed(2)}%`;
              actionButton.textContent='UDERZ!';
              hint.textContent='Moc: mocniej znaczy trudniej do obrony, ale mniej dokładnie — łatwiej o pudło lub słupek.';
            } else {
              finish({aimX,aimY,power});
            }
          }

          actionButton.onclick=advance;
          panenkaButton.onclick=()=>{
            if(phase!==0||panenkaButton.disabled) return;
            finish({panenka:true});
          };
          paint();
          raf=requestAnimationFrame(animate);
        });
      }

      // Pokazuje lot piłki i interwencję bramkarza, zanim pojawi się opis.
      function animatePenaltyShot(secondary,outcome){
        const view=outcome&&outcome.penaltyView;
        const stage=secondary.querySelector('.nss-pk-stage')||secondary.querySelector('.nss-pk-goal');
        const goal=secondary.querySelector('.nss-pk-goal');
        if(!view||!stage) return Promise.resolve();
        const ball=secondary.querySelector('.nss-pk-ball');
        const keeper=secondary.querySelector('.nss-pk-keeper');
        const hint=secondary.querySelector('.nss-pk-hint');
        // Bramkarz jest w oknie bramki — left w % tego okna.
        if(keeper){
          keeper.style.left=view.dive==='left'?'20%':view.dive==='right'?'80%':'50%';
          keeper.dataset.dive=view.dive||'center';
        }
        if(ball){
          ball.classList.remove('nss-hidden');
          ball.style.left=`${(Math.max(-.04,Math.min(1.04,view.shotX))*100).toFixed(2)}%`;
          ball.style.top=`${(Math.max(-.06,Math.min(1.04,view.shotY))*100).toFixed(2)}%`;
          ball.dataset.outcome=view.outcome||'goal';
        }
        const labels={
          goal:'GOL!',
          saved:'OBRONIONY!',
          post:'SŁUPEK!',
          wide:'OBOK BRAMKI!',
          over:'NAD BRAMKĄ!'
        };
        if(hint) hint.textContent=labels[view.outcome]||'NIECELNY!';
        stage.dataset.outcome=view.outcome||'goal';
        if(goal) goal.dataset.outcome=view.outcome||'goal';
        return waitMatch(950);
      }

      // Prezentuje jedną decyzję (świeżą albo kontynuację łańcucha) i zwraca wybór gracza.
      function presentDecision(event) {
        const penaltyMini=!global.PPS?.features||global.PPS.features.isEnabled('penalty_minigame');
        if(event.context.type==='penalty'&&session.meta.drama&&penaltyMini){
          return presentPenalty(event);
        }
        if(event.context.type==='goalkeeper'){
          return new Promise(resolve=>{
            const ctx=event.context;
            const decision=el('decision');
            const reaction=decision.querySelector('.nss-reaction-wrap');
            const clear=el('clear-btn');
            const play=el('play-btn');
            const playRow=play.closest('.nss-play-row');
            const tip=el('tip');
            const secondary=el('secondary-actions');
            decision.classList.remove('nss-hidden');
            reaction.classList.add('nss-hidden');
            clear.classList.add('nss-hidden');
            playRow?.classList.add('nss-hidden');
            tip.classList.add('nss-hidden');
            el('decision-title').textContent=event.text;
            secondary.innerHTML=`<div class="nss-gk-layout">
              <div class="nss-gk-goal-row">
                <div class="nss-gk-game" aria-label="prostokąt bramki piłkarskiej">
                  <div class="nss-gk-net"></div><div class="nss-gk-path"></div>
                  <div class="nss-gk-center" aria-label="miejsce rękawic"><span>🧤</span></div>
                  <div class="nss-gk-ball" aria-label="piłka nożna"></div>
                </div>
                <div class="nss-gk-timer" aria-label="czas na interwencję"><i></i></div>
              </div>
              <div class="nss-gk-underbar">
                <div class="nss-gk-radar" aria-label="prostokątny radar boiska i źródła strzału">
                  <div class="nss-gk-radar-box home"></div><div class="nss-gk-radar-box away"></div>
                  <div class="nss-gk-radar-goal home"></div><div class="nss-gk-radar-goal away"></div>
                  <div class="nss-gk-shot-origin"><span></span></div>
                </div>
                <button type="button" class="nss-gk-defend-btn">BROŃ!</button>
              </div>
            </div>`;
            const game=secondary.querySelector('.nss-gk-game');
            const ball=secondary.querySelector('.nss-gk-ball');
            const pathLine=secondary.querySelector('.nss-gk-path');
            const center=secondary.querySelector('.nss-gk-center');
            const timerFill=secondary.querySelector('.nss-gk-timer i');
            const defendBtn=secondary.querySelector('.nss-gk-defend-btn');
            const tolerance=Math.max(.024,Math.min(.14,Number(ctx.tolerance)||.08));
            const targetX=Math.max(.12,Math.min(.88,Number(ctx.goalTargetX)||.5));
            const targetY=Math.max(.14,Math.min(.86,Number(ctx.goalTargetY)||.5));
            center.style.left=`${targetX*100}%`;
            center.style.top=`${targetY*100}%`;
            const zoneDiameter=Math.round(Math.max(20,Math.min(72,tolerance*520)));
            const zoneRadius=zoneDiameter/2;
            center.style.width=center.style.height=`${zoneDiameter}px`;
            const shotOrigin=secondary.querySelector('.nss-gk-shot-origin');
            const distance=Math.max(4,Math.min(40,Number(ctx.distance)||20));
            const pitchLength=Math.max(90,Number(ctx.pitchLength)||105);
            const shotDepth=Math.max(1,Number(ctx.shotDepth)||distance);
            // Pełne boisko ma 105 m. 37 m wypada więc na 35,2% długości,
            // wyraźnie przed linią środkową, a nie niemal na niej.
            shotOrigin.style.left=`${Math.max(2,Math.min(48,shotDepth/pitchLength*100))}%`;
            shotOrigin.style.top=`${Math.max(4,Math.min(96,Number(ctx.shotOriginX||.5)*100))}%`;
            let phase=0,started=0,deadline=0,raf=0,current=0,currentHalf=16,first=null,firstCaught=null,running=false,resolved=false;
            const baseCycle=Math.max(480,Number(ctx.cycleMs)||1200);
            const secondCycleScale=Math.max(.55,Math.min(1,Number(ctx.secondCycleScale)||.82));
            const responseMs=Math.max(1400,Number(ctx.responseMs)||2800);
            const pathScale=Math.max(.42,Math.min(1,Number(ctx.pathScale)||.72));
            const angles=Array.isArray(ctx.pathAngles)?ctx.pathAngles:[Math.random()*Math.PI*2,Math.random()*Math.PI*2];
            function cycleForPhase(){
              return phase===1?Math.round(baseCycle*secondCycleScale):baseCycle;
            }
            function valueAt(now){
              return ((now-started)%cycleForPhase())/cycleForPhase();
            }
            function positionBall(value){
              const rect=game.getBoundingClientRect();
              // Nigdy nie licz pozycji dla fikcyjnej planszy większej niż
              // widoczny prostokąt — to właśnie wypychało piłkę poza bramkę
              // na telefonach i zostawiało na ekranie wąski pionowy pasek.
              const w=Math.max(1,rect.width),h=Math.max(1,rect.height);
              const cx=w*targetX,cy=h*targetY;
              const angle=angles[phase]||0;
              const dx=Math.cos(angle),dy=Math.sin(angle);
              const edgeX=Math.min(cx-18,w-cx-18);
              const edgeY=Math.min(cy-18,h-cy-18);
              const available=Math.max(16,Math.min(edgeX/Math.max(.08,Math.abs(dx)),edgeY/Math.max(.08,Math.abs(dy))));
              const half=Math.max(16,available*pathScale);
              currentHalf=half;
              const offset=(value*2-1)*half;
              ball.style.left=`${cx+dx*offset}px`;
              ball.style.top=`${cy+dy*offset}px`;
              pathLine.style.width=`${half*2}px`;
              pathLine.style.left=`${cx-half}px`;
              pathLine.style.top=`${cy}px`;
              // Linia ma przecinać dokładny środek strefy obrony. translateY
              // kompensuje własną wysokość kreski przed jej obrotem.
              pathLine.style.transform=`translateY(-50%) rotate(${angle}rad)`;
            }
            function animate(now){
              if(!running||resolved) return;
              current=valueAt(now);
              positionBall(current);
              const remaining=Math.max(0,(deadline-now)/responseMs);
              timerFill.style.height=`${remaining*100}%`;
              if(now>=deadline){
                running=false;
                advancePhase(0);
                return;
              }
              raf=requestAnimationFrame(animate);
            }
            function cleanup(){
              resolved=true; running=false; cancelAnimationFrame(raf);
              reaction.classList.remove('nss-hidden'); clear.classList.remove('nss-hidden');
              playRow?.classList.remove('nss-hidden'); tip.classList.remove('nss-hidden');
              play.textContent='GRAJ'; play.onclick=null; secondary.innerHTML='';
            }
            const offAbort=onAbort(()=>{
              if(resolved) return;
              cleanup();
              resolve({aborted:true});
            });
            function startPhase(){
              cancelAnimationFrame(raf);
              started=performance.now(); deadline=started+responseMs; running=true;
              timerFill.style.height='100%';
              defendBtn.textContent=phase===1
                ?`${firstCaught?'1. OBRONA ✓':'1. GOL ✗'} • ZATRZYMAJ PIŁKĘ 2`
                :`ZATRZYMAJ PIŁKĘ 1`;
              raf=requestAnimationFrame(animate);
            }
            function finish(firstValue,secondValue){
              if(resolved) return;
              offAbort();
              cleanup();
              resolve({selected:['goalkeeper'],secondary:{first:firstValue,second:secondValue}});
            }
            function advancePhase(value){
              cancelAnimationFrame(raf);
              if(phase===0){ first=value; firstCaught=Math.abs(value-.5)<=tolerance; phase=1; startPhase(); }
              else finish(first,value);
            }
            function interventionValue(){
              // Czytamy faktyczne położenie narysowanej piłki i rękawic.
              // Dzięki temu CSS-owe obramowanie, zoom przeglądarki i rozmiar
              // telefonu nie mogą dać innego wyniku niż obraz na ekranie.
              positionBall(current);
              const ballRect=ball.getBoundingClientRect();
              const centerRect=center.getBoundingClientRect();
              if(ballRect.width>0&&centerRect.width>0){
                const distance=Math.hypot(
                  (ballRect.left+ballRect.width/2)-(centerRect.left+centerRect.width/2),
                  (ballRect.top+ballRect.height/2)-(centerRect.top+centerRect.height/2)
                );
                return goalkeeperVisualValueFromDistance(distance,Math.min(centerRect.width,centerRect.height)/2,Math.min(ballRect.width,ballRect.height)/2,tolerance);
              }
              return goalkeeperVisualValue(current,currentHalf,zoneRadius,tolerance);
            }
            positionBall(0);
            timerFill.style.height='100%';
            defendBtn.onclick=()=>{
              if(!running){ startPhase(); return; }
              running=false;
              advancePhase(interventionValue());
            };
          });
        }
        return new Promise(resolve=>{
          const ctx=event.context;
          const decision=el('decision');
          const reaction=decision.querySelector('.nss-reaction-wrap');
          const clear=el('clear-btn');
          const play=el('play-btn');
          const playRow=play.closest('.nss-play-row');
          const tip=el('tip');

          // Decyzja bramkarza na czas ukrywa zwykłe sterowanie. Każda akcja
          // gracza z pola musi jawnie odtworzyć cały panel; dzięki temu żaden
          // poprzedni stan ani ponowne użycie kontrolera nie może wyłączyć
          // STRZAŁU, PODANIA albo przycisku zatwierdzającego.
          reaction.classList.remove('nss-hidden');
          clear.classList.remove('nss-hidden');
          playRow?.classList.remove('nss-hidden');
          tip.classList.remove('nss-hidden');
          play.onclick=null;
          clear.onclick=null;

          // Rzut rożny zaczyna się jako dogranie, a rzut wolny jako strzał.
          // Gracz nadal może ręcznie przełączyć wolny na krótkie rozegranie
          // albo dośrodkowanie.
          let selected=ctx.type==='penalty' ? ['shoot'] : ctx.corner ? ['setPiece','pass'] : ctx.type==='setpiece' ? ['setPiece','shoot'] : [];
          let secondary=null;

          decision.classList.remove('nss-hidden');
          el('decision-title').textContent=event.text;
          el('secondary-actions').innerHTML='';
          setTimeout(()=>{
            try{ decision.scrollIntoView({behavior:'smooth',block:'nearest'}); }catch(_e){}
          },30);

          function currentStatus(){ return session.getStatus(); }

          function updatePlayState(){
            const needsAction=ctx.side!=='away';
            const canPlay=!needsAction||selected.length>0;
            play.disabled=!canPlay;
            if(!canPlay) play.textContent='WYBIERZ AKCJĘ';
            else if(selected.includes('shoot')) play.textContent='GRAJ: STRZAŁ';
            else if(selected.includes('pass')) play.textContent='GRAJ: PODANIE';
            else if(selected.includes('header')) play.textContent='GRAJ: GŁÓWKA';
            else if(selected.includes('dribble')) play.textContent='GRAJ: DRYBLING';
            else if(selected.includes('tackle')) play.textContent='GRAJ: ODBIÓR';
            else play.textContent='GRAJ';
          }

          function renderButtons(){
            const wrap=el('skill-buttons');
            wrap.innerHTML='';
            SKILLS.forEach(([key,label])=>{
              const b=document.createElement('button');
              b.type='button';
              b.className='nss-skill-btn';
              b.textContent=label;
              const available=ctx.allowed.includes(key);
              b.disabled=!available;
              b.dataset.action=key;
              b.classList.toggle('nss-available',available);
              b.classList.toggle('nss-selected',selected.includes(key));
              b.setAttribute('aria-pressed',selected.includes(key)?'true':'false');
              b.setAttribute('aria-label',available?`${label} — dostępne teraz`:`${label} — niedostępne w tej akcji`);
              b.onclick=()=>{
                selected=session.toggleSkill(selected,key);
                secondary=null;
                renderButtons();
                renderSecondary();
                el('tip').textContent=session.getTip(selected,secondary);
                updatePlayState();
              };
              wrap.appendChild(b);
            });
          }
          function renderSecondary(){
            const wrap=el('secondary-actions');
            wrap.innerHTML='';
            const options=session.getSecondaryOptions(selected);
            if(!options.length) return;
            if(!secondary) secondary=options[0][0];
            options.forEach(([key,label])=>{
              const b=document.createElement('button');
              b.type='button';
              b.className=secondary===key?'nss-active':'';
              b.textContent=label;
              b.onclick=()=>{ secondary=key; renderSecondary(); el('tip').textContent=session.getTip(selected,secondary); };
              wrap.appendChild(b);
            });
          }

          renderButtons();
          renderSecondary();
          renderSkillBars(currentStatus());
          el('tip').textContent=session.getTip(selected,secondary)||'Wybierz umiejętność i naciśnij Graj.';
          updatePlayState();

          const offAbort=onAbort(()=>{
            el('clear-btn').onclick=null;
            el('play-btn').onclick=null;
            resolve({aborted:true});
          });
          function finish(){
            if(play.disabled) return;
            offAbort();
            el('clear-btn').onclick=null;
            el('play-btn').onclick=null;
            resolve({selected,secondary});
          }

          el('clear-btn').onclick=()=>{
            selected=[]; secondary=null;
            renderButtons(); renderSecondary();
            el('tip').textContent=session.getTip(selected,secondary);
            updatePlayState();
          };
          el('play-btn').onclick=finish;
        });
      }

      // Napięcie wyliczone przed zdarzeniem steruje długością pauzy przed nim.
      const stamp=event=>event.minuteLabel?`${event.minuteLabel}' `:`${event.minute}' `;

      while(true){
        if(aborted){ cleanupPracticeUi(); return {aborted:true}; }
        await waitMatch(practice?0:beatDelay(session.getStatus(),null));
        if(aborted){ cleanupPracticeUi(); return {aborted:true}; }
        const event=session.next();
        updateScore(event.score);
        if(event.shootout) renderShootout(event.shootout);

        if(event.type==='substitution'){
          logSeatLine(event.text,event.seatId);
          matchAudio.play('tick');
          continue;
        }
        if(event.type==='commentary'){
          logSeatLine(`${stamp(event)}${event.text}`,event.seatId,event.goal?(event.side==='my'?'nss-goal-us':'nss-goal-against'):'');
          if(event.goal){
            matchAudio.play(event.side==='my'?'goal':'conceded');
            buzz(event.side==='my'?[45,60,120]:35);
            flashMatch(event.side==='my'?'us':'them');
          }
          // Flash pasków tylko przy własnej akcji — cudzy flashKey na Twoich
          // cechach (albo na podglądzie partnera) wygląda jak animacja „u Ciebie".
          if(!seatList||!event.seatId||event.seatId===localSeatId) flashSkillRow(event.flashKey);
          updateStatusPanel(session);
          continue;
        }
        if(event.type==='shootout-kick'){
          if(event.text) appendMatchLine(event.text,event.scored?(event.team==='my'?'nss-goal-us':'nss-goal-against'):'');
          matchAudio.play(event.scored?'shootoutScored':'shootoutMissed');
          if(event.scored) flashMatch(event.team==='my'?'us':'them');
          await waitMatch(Math.round(delays[speed]*.7));
          continue;
        }
        if(event.type==='phase'){
          appendMatchLine(event.text,'nss-final');
          matchAudio.play('whistle');
          updateStatusPanel(session);
          continue;
        }
        if(event.type==='decision'){
          // Nie 'nss-decision' — tak nazywa się panel decyzji i jego obramowanie
          // przeciekało na linijkę w relacji.
          logSeatLine(`${stamp(event)}${event.text}`,event.seatId||localSeatId,'nss-log-decision');
          matchAudio.play('buildup');

          // Wspólny mecz: każda sytuacja należy do konkretnego miejsca.
          // Swoją rozgrywam sam i wysyłam decyzję na serwer, cudzą odtwarzam
          // z tego, co przyszło od drugiego klienta.
          turnNo++;
          const ownerSeatId=event.seatId||localSeatId;
          const mine=!remote||!localSeatId||ownerSeatId===localSeatId;
          let choice;
          if(mine){
            choice=await presentDecision(event);
            if(aborted || choice?.aborted){ cleanupPracticeUi(); return {aborted:true}; }
            if(remote){
              try{
                const sent=await remote.submit(turnNo,ownerSeatId,choice.selected,choice.secondary);
                // Serwer mógł już mieć zapis tej kolejki (retry) — wtedy wiążąca
                // jest jego wersja, żeby oba klienty liczyły to samo.
                if(sent&&Array.isArray(sent.selected)){
                  choice={...choice,selected:sent.selected,secondary:sent.secondary??null};
                }
              }catch(err){
                appendMatchLine(
                  `Nie udało się zsynchronizować decyzji (${String(err?.message||err)}). Mecz przerwany — spróbujcie ponownie.`,
                  'nss-suspense'
                );
                cleanupPracticeUi();
                return {aborted:true,syncError:true};
              }
            }
          }else{
            const seat=(session.meta.seats||[]).find(s=>s.id===ownerSeatId);
            showRemoteWait(seat, event.context);
            let incoming;
            try{
              incoming=await remote.waitFor(turnNo,ownerSeatId);
            }catch(err){
              // Serwer trzyma na tej kolejce decyzję innego miejsca — klienty
              // rozjechały się w numeracji sytuacji. Dalsza gra tylko utrwali
              // rozbieżność wyniku, więc kończymy jawnie.
              hideRemoteWait();
              appendMatchLine(
                `Lockstep się rozjechał (${String(err?.message||err)}). Przerwano wspólny mecz.`,
                'nss-suspense'
              );
              cleanupPracticeUi();
              return {aborted:true,syncError:true};
            }
            hideRemoteWait();
            if(aborted){ cleanupPracticeUi(); return {aborted:true}; }
            if(!incoming){
              // Partner przestał odpowiadać — dogrywamy mecz automatycznie.
              appendMatchLine('Brak odpowiedzi od współgracza — sędzia każe grać dalej.','nss-suspense');
              const auto=session.timeoutChoice();
              updateScore(auto.score);
              logSeatLine(auto.effect.text,ownerSeatId);
              updateStatusPanel(session);
              continue;
            }
            choice={selected:incoming.selected,secondary:incoming.secondary};
          }

          // Dwutakt: najpierw zapowiedź, dopiero po chwili rozstrzygnięcie.
          // Przy wysokiej stawce pauza jest dłuższa.
          const beforeStatus=session.getStatus();
          const hasOwnAnimation=typeof choice.onResolved==='function';
          // Karny sam pokazuje lot piłki, więc jego panel zostaje na ekranie.
          // Każda inna decyzja znika od razu po zatwierdzeniu.
          if(!hasOwnAnimation) el('decision').classList.add('nss-hidden');
          let outcome;
          try{
            outcome=session.choose(choice.selected,choice.secondary,ownerSeatId);
          }catch(err){
            appendMatchLine(
              `Lockstep się rozjechał (${String(err?.message||err)}). Przerwano wspólny mecz.`,
              'nss-suspense'
            );
            cleanupPracticeUi();
            return {aborted:true,syncError:true};
          }
          if(hasOwnAnimation){
            await choice.onResolved(outcome);
            el('decision').classList.add('nss-hidden');
          } else if(beforeStatus.drama){
            const suspense=suspenseLine(event.context,choice);
            if(suspense){
              logSeatLine(suspense,ownerSeatId,'nss-suspense');
              await waitMatch(Math.round(420+(beforeStatus.stakes||0)*900));
            }
          }
          if(aborted){ cleanupPracticeUi(); return {aborted:true}; }

          updateScore(outcome.score);
          if(outcome.shootout) renderShootout(outcome.shootout);
          const kind=outcome.effect.kind;
          // We wspólnym meczu gol rywala z pokoju musi się świecić na czerwono,
          // choć dla silnika to zwykły „goal" — decyduje drużyna miejsca.
          const forMyTeam=seatIsMine(ownerSeatId);
          const scored=kind==='goal'||kind==='assist'||kind==='penalty-goal';
          logSeatLine(
            outcome.effect.text,
            ownerSeatId,
            scored
              ?(forMyTeam?'nss-goal-us':'nss-goal-against')
              :kind==='goal-conceded'?(forMyTeam?'nss-goal-against':'nss-goal-us'):''
          );
          if(scored){
            matchAudio.play(forMyTeam?'goal':'conceded');
            buzz(forMyTeam?[45,60,120]:35);
            flashMatch(forMyTeam?'us':'them');
          } else if(kind==='goal-conceded'){
            matchAudio.play(forMyTeam?'conceded':'goal');
            buzz(forMyTeam?35:[45,60,120]);
            flashMatch(forMyTeam?'them':'us');
          } else if(kind==='goalkeeper-save'){
            matchAudio.play('save'); buzz(40);
          } else if(kind==='penalty-miss'){
            matchAudio.play('miss');
          }
          // Flash / łańcuch tylko przy własnej akcji. Przy cudzej paski wróciły
          // już do lokalnych cech w hideRemoteWait — miganie i „AKCJA TRWA"
          // dotyczyłyby złego miejsca (albo w ogóle nie Twojej decyzji).
          if(!seatList||ownerSeatId===localSeatId){
            flashSkillRow(outcome.flashKey);
            renderChain(outcome.chainDepth||0,outcome.chainBoost||0);
          }else{
            renderChain(0,0);
          }
          updateStatusPanel(session);

          if(outcome.chained){
            await waitMatch(600);
          }
          continue;
        }
        if(event.type==='finished'){
          renderChain(0,0);
          matchAudio.play('final');
          event.notes.forEach(note=>appendMatchLine(note));
          const result=event.result;
          // Tablica i nazwy drużyn są zawsze home:away. Etykieta WYGRANA/
          // PRZEGRANA musi iść z perspektywy lokalnego miejsca — inaczej gość
          // przy 1:0 (dla gospodarzy) dostawał „WYGRANA", choć przegrał.
          const fieldGf=result.matchGf??result.gf;
          const fieldGa=result.matchGa??result.ga;
          const mySeat=seatMeta(localSeatId)||session.meta.seats?.[0];
          const myGf=mySeat?.team==='away'?fieldGa:fieldGf;
          const myGa=mySeat?.team==='away'?fieldGf:fieldGa;
          const decidedWinner=result.winner
            ||((result.gf||0)>(result.ga||0)?'home':(result.ga||0)>(result.gf||0)?'away':null);
          const myWon=decidedWinner&&(mySeat?.team==='away'?decidedWinner==='away':decidedWinner==='home');
          const label=decidedWinner?(myWon?'WYGRANA':'PRZEGRANA'):'REMIS';
          const shootout=result.penalties&&result.penaltyScore
            ? ` • karne ${result.penaltyScore.home}:${result.penaltyScore.away}`
            : result.extra?' • po dogrywce':'';
          // Przy gościach dopisujemy Twój bilans — tablica jest home:away,
          // a etykieta musi iść z Twojej perspektywy.
          const personal=mySeat?.team==='away'
            ? ` Twój bilans ${myGf}:${myGa} — ${label}.`
            : ` — ${label}.`;
          const winnerName=decidedWinner==='home'?homeName:decidedWinner==='away'?fixture.opponent.name:null;
          appendMatchLine(`KONIEC: ${homeName} ${fieldGf}:${fieldGa} ${fixture.opponent.name}${shootout}.${personal}${winnerName?` Zwycięzca: ${winnerName}.`:''}`,'nss-final');
          if(practice){
            // Poligon nie dotyka kariery: żadnego patcha zawodnika ani wpisu
            // w dzienniku. Zostaje tylko podsumowanie samej minigry.
            const stats=session.getStatus().stats;
            appendMatchLine(
              practice==='goalkeeper'
                ? `TRENING: ${stats.saves} obronionych • ${stats.goalsConceded} straconych • ocena ${stats.rating.toFixed(1)}.`
                : `TRENING: ${stats.goals} wykorzystanych z ${stats.shots} karnych • skuteczność ${stats.shots?Math.round(stats.goals/stats.shots*100):0}% • ocena ${stats.rating.toFixed(1)}.`,
              'nss-final'
            );
          } else {
            hooks.applyPlayerPatch(result.playerPatch||{});
            hooks.log(
              `${kicker}: ${homeName} ${fieldGf}:${fieldGa} ${fixture.opponent.name}${shootout}`,
              label
            );
          }
          await new Promise(resolve=>{
            if(aborted){ resolve(); return; }
            const button=document.createElement('button');
            button.type='button';
            button.className='nss-button nss-primary';
            button.textContent=practice?'WRÓĆ DO WYBORU TRYBU →':'DALEJ →';
            const done=()=>{ off(); resolve(); };
            button.onclick=done;
            const off=onAbort(done);
            el('match-actions').appendChild(button);
          });
          cleanupPracticeUi();
          if(aborted) return {aborted:true};
          return result;
        }
      }
    }

    /**
     * Poczekalnia wspólnego meczu w ekranie turnieju. Moduł sesji oczekuje
     * dokładnie tych trzech metod — ten sam kontrakt co panel decyzji kariery,
     * więc poczekalnia kadry działa tak samo jak klubowa.
     */
    function sharedSessionUi(kicker){
      return {
        setTitle:(text)=>{
          show('overview');
          el('kicker').textContent=kicker||'WSPÓLNY MECZ';
          el('title').textContent=text;
          el('summary').textContent='';
        },
        setText:(html)=>{ el('content').innerHTML=html||''; },
        setChoices:(buttons)=>{
          const actions=el('actions');
          actions.innerHTML='';
          (buttons||[]).forEach(item=>{
            const button=document.createElement('button');
            button.type='button';
            button.className='nss-button';
            if(item.stake) button.title=item.stake;
            button.textContent=item.label;
            button.onclick=()=>item.onClick?.();
            actions.appendChild(button);
          });
        }
      };
    }

    /**
     * Para kadr w orientacji kanonicznej: gospodarzem jest pierwsza nazwa po
     * posortowaniu, nie „moja" reprezentacja. Ta sama reguła co w kluczu sesji,
     * więc oba klienty ustawiają mecz identycznie.
     */
    function canonicalNationalSides(params){
      const nm=params.coopNationalMatch;
      const mine=params.fixture?.poland;
      const rival=params.fixture?.opponent;
      if(!nm||!mine||!rival) return {home:mine,away:rival,flipped:false};
      const first=[nm.homeTeam,nm.awayTeam].filter(Boolean).map(String).sort()[0];
      const flipped=String(nm.homeTeam)!==first;
      return flipped?{home:rival,away:mine,flipped:true}:{home:mine,away:rival,flipped:false};
    }

    async function playNationalTournamentMatch(params){
      const suspended=(hooks.getNationalSuspension()||0)>0;
      const sides=canonicalNationalSides(params);
      // We wspólnym meczu o zawieszeniach decyduje księga sesji — miejsca
      // przychodzą z gotową flagą. Lokalny licznik nadpisywałby tylko siebie
      // i oba klienty wystawiłyby różne składy.
      const playLive=(shared={})=>{
        const canonical=!!shared.canonical&&sides.flipped;
        // `seatsForNationalMatch` opisuje strony z perspektywy kontrolowanej
        // kadry (ona jest `home` w descriptorze). Wspólny wynik i stadion są
        // jednak kanoniczne — alfabetycznie pierwsza reprezentacja jest u
        // siebie. Gdy te orientacje są różne, musimy odwrócić także miejsca.
        // Bez tego zawodnik Polski widniał jako gospodarz w meczu Japonia —
        // Polska, a jego gol dopisywał bramkę Japonii.
        const liveSeats=canonical&&Array.isArray(shared.seats)
          ?shared.seats.map(seat=>({...seat,team:seat.team==='away'?'home':'away'}))
          :shared.seats||null;
        return playMatch({
          ...params,
          national:true,
          fixture:canonical?{...params.fixture,poland:sides.home,opponent:sides.away}:params.fixture,
          homeName:canonical?sides.home.name:params.homeName,
          playerOverride:(suspended&&!shared.seats)?{suspended:true,status:'Zawieszony'}:null,
          seed:shared.seed??params.seed??null,
          seats:liveSeats,
          mySeatId:shared.mySeatId||null,
          remote:shared.remote||null,
          // Cały wspólny turniej ma jedno tempo i nie pyta drugi raz „GRAMY”,
          // także zanim sesja konkretnego meczu zdąży przekazać miejsca.
          multiplayer:shared.multiplayer??params.multiplayer??false
        });
      };

      const result=(hooks.coopNationalMatch&&params.coopNationalMatch)
        ? await hooks.coopNationalMatch(
            {
              coopNationalMatch:params.coopNationalMatch,
              coopNationalPlayers:params.coopNationalPlayers||null
            },
            {
              ui:sharedSessionUi(params.kicker),
              playLive,
              kicker:params.kicker,
              homeName:params.homeName,
              homeStrength:params.fixture?.poland?.strength,
              opponent:{
                name:params.fixture?.opponent?.name,
                strength:params.fixture?.opponent?.strength
              },
              knockout:!!params.knockout,
              simulateShared:params.simulateShared||null,
              // Szybka symulacja nie może otwierać interaktywnego stadionu tylko
              // po to, żeby policzyć prywatne minuty/gole zawodnika.
              simulateAppearance:(match,seed)=>hooks.withSeed(seed,()=>
                hooks.simulatePlayerAppearance(match,{forceUnavailable:suspended}))
            }
          )
        : await playLive({});

      if(suspended)hooks.consumeNationalSuspension();
      if((result.myRedCards||0)>0)hooks.registerNationalRedCard();
      return result;
    }

    async function playTournament({kind,year,qualifiedTeamNames,controlledTeamName='Polska',sharedCoop=null}) {
      root.classList.remove('nss-hidden');
      hooks.setHostVisible(false);
      const entropyPrefix=sharedCoop?.entropyPrefix||null;
      const humanTeams=sharedCoop?.humanTeams||[];
      const field=tournament.createField(kind,qualifiedTeamNames,controlledTeamName,
        entropyPrefix?{entropyPrefix}:undefined
      );
      const poland=field.find(team=>team.isPoland);
      const stats={appearances:0,minutes:0,goals:0,assists:0,saves:0,goalsConceded:0,cleanSheets:0,yellowCards:0,redCards:0};
      const polandMatches=[];
      const labels={WORLD:'MUNDIAL',EURO:'EURO',AFCON:'PUCHAR NARODÓW AFRYKI',ASIAN_CUP:'PUCHAR AZJI',GOLD_CUP:'ZŁOTY PUCHAR CONCACAF',COPA_AMERICA:'COPA AMÉRICA',OFC_NATIONS_CUP:'PUCHAR NARODÓW OFC'};
      const trophyLabels={WORLD:'MISTRZEM ŚWIATA',EURO:'MISTRZEM EUROPY',AFCON:'MISTRZEM AFRYKI',ASIAN_CUP:'ZDOBYWCĄ PUCHARU AZJI',GOLD_CUP:'ZDOBYWCĄ ZŁOTEGO PUCHARU',COPA_AMERICA:'ZDOBYWCĄ COPA AMÉRICA',OFC_NATIONS_CUP:'MISTRZEM OCEANII'};
      const stageLabels={WORLD:'MISTRZOSTWO ŚWIATA',EURO:'MISTRZOSTWO EUROPY',AFCON:'MISTRZOSTWO AFRYKI',ASIAN_CUP:'PUCHAR AZJI',GOLD_CUP:'ZŁOTY PUCHAR CONCACAF',COPA_AMERICA:'COPA AMÉRICA',OFC_NATIONS_CUP:'PUCHAR NARODÓW OFC'};
      const label=labels[kind]||kind;
      if(poland.goldenGeneration)hooks.log(
        `🌟 ZŁOTE POKOLENIE POLSKI — OVR ${poland.strength}.`,
        `${label} ${year}`
      );

      const groups=tournament.createGroupStage(kind,field,{entropyPrefix,humanTeams});
      const thirdAdvance=tournament.tournamentSpecs[kind].thirdAdvanceCount;

      const humanSet=new Set(humanTeams.map(String));
      /** Obie strony prowadzi ktoś z pokoju — wynik z live, nie z ziarna. */
      function bothSidesHuman(a,b){
        return humanSet.has(String(a.name))&&humanSet.has(String(b.name));
      }

      // Online: każdy gra mecze SWOJEJ kadry, ale kolejki startują razem po
      // syncu (czekamy do skutku, bez odliczania). Tempo MULTI jak w derbach.
      const coopLive=!!(sharedCoop?.waitForRemote&&typeof sharedCoop.syncPhase==='function');
      if(coopLive) lockMultiplayerSpeed();
      const syncUi=()=>sharedSessionUi(`${label} ${year}`);
      async function gate(phase,screen){
        if(coopLive){
          el('kicker').textContent=`${label} ${year}`;
          el('title').textContent='Czekam na resztę ekipy…';
          el('summary').textContent='Kolejka startuje u wszystkich naraz.';
          el('content').innerHTML='';
          el('actions').innerHTML='';
          await sharedCoop.syncPhase(phase,syncUi());
          // Sync = wszyscy gotowi. Bez odliczania i bez „START →" — od razu dalej.
          show('overview');
          el('kicker').textContent=screen.kicker||'';
          el('title').textContent=screen.title||'';
          el('summary').textContent=screen.summary||'';
          el('content').innerHTML=screen.content||'';
          el('actions').innerHTML='';
          return;
        }
        await overviewScreen({...screen,autoSeconds:0});
      }

      /**
       * Para w orientacji kanonicznej (pierwsza nazwa alfabetycznie). Tak samo
       * liczy swój mecz jego właściciel, więc obserwator dostaje z tego samego
       * ziarna tę samą liczbę. Przy kolejności „jak w terminarzu" wychodziły
       * dwa różne wyniki tego samego starcia.
       */
      function canonicalPair(a,b){
        return String(a.name)<String(b.name)?{home:a,away:b}:{home:b,away:a};
      }

      /**
       * Cudze kadry ludzkie: księga → sesja → wspólne ziarno.
       *
       * Wołane PO rozegraniu własnego meczu tej kolejki. Odwrotna kolejność
       * zakleszczała pokój: każdy czekał na wyniki pozostałych, zanim
       * opublikował swój, więc nikt nie mógł ruszyć aż do timeoutu.
       *
       * Na wynik z sesji czekamy, gdy mecz jest (albo może być) live:
       * H2H dwóch kadr, albo duet/trio w jednej kadrze vs AI. Samotny
       * człowiek–AI zostaje na matchEntropyKey.
       */
      async function hydrateHumanGroupRound(roundIndex){
        if(!sharedCoop||typeof groups.listHumanFixtures!=='function') return;
        const fixtures=groups.listHumanFixtures(roundIndex);
        if(!fixtures.length) return;
        const phase=`G${roundIndex+1}`;
        show('overview');
        el('kicker').textContent=`${label} ${year} • KOLEJKA ${roundIndex+1}`;
        el('title').textContent='Czekam na wyniki innych kadr…';
        el('summary').textContent='Żeby tabela wyszła tak samo u wszystkich.';
        el('content').innerHTML='';
        el('actions').innerHTML='';
        const playsLive=(team)=>!!(
          sharedCoop.teamPlaysLive?.(team.name)
          ||(sharedCoop.liveCrewTeams||[]).includes(String(team.name))
        );
        for(const fix of fixtures){
          const {home,away}=canonicalPair(fix.a,fix.b);
          let score=sharedCoop.lookupResult?.(home.name,away.name,phase)||null;
          const liveMatch=bothSidesHuman(fix.a,fix.b)||playsLive(fix.a)||playsLive(fix.b);
          const waited=!!sharedCoop.waitForRemote&&liveMatch;
          const maxAttempts=waited?500:1;
          for(let attempt=0;!score&&attempt<maxAttempts;attempt++){
            if(waited&&(attempt===0||attempt%4===0)){
              el('summary').textContent=`Szukam: ${home.name} — ${away.name}`
                +(attempt>10?'…':'.');
            }
            if(typeof sharedCoop.peekResult==='function'){
              score=await sharedCoop.peekResult(home.name,away.name,phase);
            }
            if(score) break;
            if(attempt+1<maxAttempts) await new Promise(r=>setTimeout(r,1200));
          }
          if(!score){
            const key=tournament.matchEntropyKey(entropyPrefix,phase,home.name,away.name);
            const abs=tournament.resolveAbstractMatch(home.strength,away.strength,key);
            score={gf:abs.gf,ga:abs.ga,matchGf:abs.gf,matchGa:abs.ga};
          }
          groups.recordExternalMatch(roundIndex,home.name,away.name,score);
          // Do księgi — kolejne fazy czytają ją bez odpytywania sieci, a przy
          // wspólnym meczu przychodzą tędy też czerwone kartki (zawieszenia).
          sharedCoop.rememberResult?.(home.name,away.name,phase,score);
        }
      }

      await gate('G1',{
        kicker:`${label} ${year} • FAZA GRUPOWA`,
        title:`${controlledTeamName} w grupie ${groups.polandGroup}`,
        summary:coopLive
          ?`Każdy gra swoją kadrę. Zaraz 1. kolejka.`
          :'Przed Tobą trzy mecze. Tabela jest aktualizowana po każdej kolejce.',
        content:`<section><h3>Grupa ${groups.polandGroup}</h3>${tableHtml(groups.getPolandTable())}</section>`,
        button:'START 1. KOLEJKI →'
      });

      for(let round=0;round<3;round++){
        const fixture=groups.prepareRound(round);
        const result=await playNationalTournamentMatch({
          kicker:`${label} ${year} • GRUPA ${groups.polandGroup} • KOLEJKA ${round+1}/3`,
          homeName:controlledTeamName,fixture,knockout:false,
          multiplayer:coopLive,
          coopNationalPlayers:sharedCoop?.nationalPlayers||null,
          coopNationalMatch:{
            year,kind,phase:`G${round+1}`,
            homeTeam:controlledTeamName,awayTeam:fixture.opponent.name
          },
          // W grupie remis jest normalnym wynikiem — żadnego wyłaniania zwycięzcy.
          // Liczone w orientacji kanonicznej, inaczej dwie kadry z pokoju
          // podstawiłyby siły odwrotnie i z tego samego ziarna wyszłyby
          // dwa różne wyniki.
          simulateShared:(seedKey,{canonical=false}={})=>{
            const sides=canonical
              ?canonicalNationalSides({fixture,coopNationalMatch:{
                homeTeam:controlledTeamName,awayTeam:fixture.opponent.name
              }})
              :{home:fixture.poland,away:fixture.opponent};
            return hooks.withSeed(seedKey,()=>{
              const score=tournament.resolveAbstractMatch(sides.home.strength,sides.away.strength);
              return {...score,matchGf:score.gf,matchGa:score.ga,extra:false,penalties:false};
            });
          }
        });
        stats.appearances+=result.myAppearance||0;
        stats.minutes+=result.myMinutes||0;
        stats.goals+=result.myGoals||0;
        stats.assists+=result.myAssists||0;
        stats.saves+=result.mySaves||0;
        stats.goalsConceded+=result.myGoalsConceded||0;
        stats.cleanSheets+=result.myCleanSheet||0;
        stats.yellowCards+=result.myYellowCards||0;
        stats.redCards+=result.myRedCards||0;
        groups.recordPolandMatch(round,result);
        // Dopiero po własnym meczu: właściciele cudzych meczów mieli czas
        // opublikować wynik, a my nie blokowaliśmy ich publikacji czekaniem.
        await hydrateHumanGroupRound(round);
        polandMatches.push({
          phase:`GRUPA ${groups.polandGroup} • ${round+1}. KOLEJKA`,
          opponent:fixture.opponent.name,gf:result.matchGf??result.gf,ga:result.matchGa??result.ga,
          playerAppeared:!!result.myAppearance,
          myMinutes:result.myMinutes||0,myGoals:result.myGoals||0,myAssists:result.myAssists||0,
          myGoalsConceded:result.myGoalsConceded||0,myCleanSheet:result.myCleanSheet||0,
          myYellowCards:result.myYellowCards||0,myRedCards:result.myRedCards||0,
          extra:!!result.extra,penalties:!!result.penalties,penaltyScore:result.penaltyScore||null
        });
        if(round<2){
          await gate(`G${round+2}`,{
            kicker:`${label} ${year} • PO ${round+1}. KOLEJCE`,
            title:`Tabela grupy ${groups.polandGroup}`,
            summary:coopLive
              ?'Tabela u wszystkich z tej samej kolejki. Zaraz start kolejnej — razem.'
              :'Wszystkie grupy rozegrały tę samą kolejkę.',
            content:`<section><h3>Tabela</h3>${tableHtml(groups.getPolandTable())}</section>
              <section><h3>Wyniki kolejki</h3>${resultListHtml(groups.getRoundResults(round))}</section>`,
            button:`START ${round+2}. KOLEJKI →`
          });
        }
      }

      const groupResult=groups.finish();
      await overviewScreen({
        kicker:`${label} ${year} • KONIEC FAZY GRUPOWEJ`,
        title:`${groupResult.polandPosition}. miejsce: ${controlledTeamName} w grupie ${groupResult.polandGroup}`,
        summary:groupResult.polandQualified?`${controlledTeamName} awansuje do fazy pucharowej.`:`${controlledTeamName} odpada po fazie grupowej.`,
        content:`<section><h3>Końcowa tabela grupy</h3>${tableHtml(groupResult.rankings[groupResult.polandGroup])}</section>
          ${thirdAdvance?`<section><h3>Tabela trzecich miejsc</h3>${tableHtml(groupResult.allThirds,{third:true,thirdAdvance})}
          <p class="nss-note">Gruba linia oddziela zespoły awansujące.</p></section>`:''}`,
        button:groupResult.polandQualified?'PRZEJDŹ DO FAZY PUCHAROWEJ →':'ZAKOŃCZ TURNIEJ →'
      });

      if(!groupResult.polandQualified){
        const outcome={kind,year,champion:false,stage:'faza grupowa',stats,field,groupResult,polandMatches};
        hooks.onTournamentComplete(outcome);
        if(coopLive) unlockMultiplayerSpeed();
        hooks.setHostVisible(true);
        root.classList.add('nss-hidden');
        return outcome;
      }

      const knockout=tournament.createKnockout(kind,groupResult.qualifiedTeams,{entropyPrefix,humanTeams});
      while(true){
        const round=knockout.getRound();
        const polandMatch=knockout.getPolandMatch();
        const fixture={
          poland:polandMatch.a.isPoland?polandMatch.a:polandMatch.b,
          opponent:polandMatch.a.isPoland?polandMatch.b:polandMatch.a
        };

        await gate(round.name,{
          kicker:`${label} ${year} • ${round.name}`,
          title:`${controlledTeamName} zagra z ${fixture.opponent.name}`,
          summary:coopLive
            ?'Pary z drabinki. Runda startuje u wszystkich naraz.'
            :'Pary wynikają ze stałej drabinki. Nie ma ponownego losowania.',
          content:`<section><h3>Pary — ${round.name}</h3>${bracketHtml(round.matches)}</section>`,
          button:`START: ${controlledTeamName.toUpperCase()} →`
        });
        const result=await playNationalTournamentMatch({
          kicker:`${label} ${year} • ${round.name}`,
          homeName:controlledTeamName,fixture,knockout:true,
          multiplayer:coopLive,
          coopNationalPlayers:sharedCoop?.nationalPlayers||null,
          coopNationalMatch:{
            year,kind,phase:round.name,
            homeTeam:controlledTeamName,awayTeam:fixture.opponent.name
          },
          // W drabince musi być zwycięzca — dogrywka i karne jak przy szybkim
          // wyniku. Strony jak wyżej: kanoniczne, nie „moja i cudza".
          simulateShared:(seedKey,{canonical=false}={})=>{
            const sides=canonical
              ?canonicalNationalSides({fixture,coopNationalMatch:{
                homeTeam:controlledTeamName,awayTeam:fixture.opponent.name
              }})
              :{home:fixture.poland,away:fixture.opponent};
            return hooks.withSeed(seedKey,()=>
              hooks.resolveKnockoutScore(sides.home,sides.away));
          }
        });
        stats.appearances+=result.myAppearance||0;
        stats.minutes+=result.myMinutes||0;
        stats.goals+=result.myGoals||0;
        stats.assists+=result.myAssists||0;
        stats.saves+=result.mySaves||0;
        stats.goalsConceded+=result.myGoalsConceded||0;
        stats.cleanSheets+=result.myCleanSheet||0;
        stats.yellowCards+=result.myYellowCards||0;
        stats.redCards+=result.myRedCards||0;
        polandMatches.push({phase:round.name,opponent:fixture.opponent.name,gf:result.matchGf??result.gf,ga:result.matchGa??result.ga,playerAppeared:!!result.myAppearance,myMinutes:result.myMinutes||0,myGoals:result.myGoals||0,myAssists:result.myAssists||0,myGoalsConceded:result.myGoalsConceded||0,myCleanSheet:result.myCleanSheet||0,myYellowCards:result.myYellowCards||0,myRedCards:result.myRedCards||0,extra:!!result.extra,penalties:!!result.penalties,penaltyScore:result.penaltyScore||null});

        // Cudze pary po własnym meczu: na live (H2H albo duet w kadrze) czekamy
        // na sesję; samotny człowiek–AI = matchEntropyKey.
        if(sharedCoop&&typeof knockout.listHumanKnockoutFixtures==='function'){
          const others=knockout.listHumanKnockoutFixtures();
          const humanSetKo=new Set(humanTeams.map(String));
          const bothHuman=(a,b)=>humanSetKo.has(String(a.name))&&humanSetKo.has(String(b.name));
          const playsLive=(team)=>!!(
            sharedCoop.teamPlaysLive?.(team.name)
            ||(sharedCoop.liveCrewTeams||[]).includes(String(team.name))
          );
          for(const match of others){
            const [nameA,nameB]=[match.a.name,match.b.name].map(String).sort();
            let score=sharedCoop.lookupResult?.(nameA,nameB,round.name)||null;
            const liveMatch=bothHuman(match.a,match.b)||playsLive(match.a)||playsLive(match.b);
            const waited=!!sharedCoop.waitForRemote&&liveMatch;
            const maxAttempts=waited?500:1;
            for(let attempt=0;!score&&attempt<maxAttempts;attempt++){
              if(waited&&(attempt===0||attempt%4===0)){
                el('summary').textContent=`Szukam wyniku ${nameA} — ${nameB}…`
                  +(attempt>10?' Czekam na wynik z sesji (wspólny mecz kadry).':'');
              }
              if(typeof sharedCoop.peekResult==='function'){
                score=await sharedCoop.peekResult(nameA,nameB,round.name);
              }
              if(score) break;
              if(attempt+1<maxAttempts) await new Promise(r=>setTimeout(r,1200));
            }
            if(!score){
              const key=tournament.matchEntropyKey(entropyPrefix,round.name,nameA,nameB);
              score=hooks.withSeed(key,()=>{
                const sides=String(match.a.name)===nameA
                  ?{home:match.a,away:match.b}:{home:match.b,away:match.a};
                return hooks.resolveKnockoutScore(sides.home,sides.away);
              });
            }
            knockout.applyExternalKnockoutResult(nameA,nameB,{
              gf:score.gf??score.matchGf,ga:score.ga??score.matchGa,
              matchGf:score.matchGf??score.gf,matchGa:score.matchGa??score.ga,
              extra:!!score.extra,penalties:!!score.penalties
            });
            sharedCoop.rememberResult?.(nameA,nameB,round.name,score);
          }
        }
        const resolved=knockout.resolveRound(result);

        if(resolved.finished){
          const polandChampion=resolved.champion?.isPoland;
          const title=polandChampion
            ? `🏆 ${controlledTeamName.toUpperCase()} ${trophyLabels[kind]||'WYGRYWA TURNIEJ'}!`
            : `${controlledTeamName} odpada w rundzie ${round.name}`;
          await overviewScreen({
            kicker:`${label} ${year} • ${round.name}`,
            title,
            summary:polandChampion
              ? `${controlledTeamName} wygrywa ${label}.`
              : `Mistrzem zostaje ${resolved.champion.name}.`,
            content:`<section><h3>Wyniki</h3>${bracketHtml(resolved.matches,true)}</section>`,
            button:polandChampion?'ODBIERZ PUCHAR →':'ZAKOŃCZ TURNIEJ →'
          });
          const outcome={
            kind,year,champion:!!polandChampion,
            stage:polandChampion?(stageLabels[kind]||label):round.name,
            tournamentChampion:resolved.champion.name,
            stats,field,groupResult,polandMatches
          };
          hooks.onTournamentComplete(outcome);
          if(coopLive) unlockMultiplayerSpeed();
          hooks.setHostVisible(true);
          root.classList.add('nss-hidden');
          return outcome;
        }

        await overviewScreen({
          kicker:`${label} ${year} • ${round.name}`,
          title:`${controlledTeamName} gra dalej`,
          summary:'Cała runda została rozegrana.',
          content:`<section><h3>Wyniki</h3>${bracketHtml(resolved.matches,true)}</section>`,
          button:'ZOBACZ KOLEJNĄ RUNDĘ →'
        });
        knockout.advance();
      }
    }

    async function playStandaloneMatch(params) {
      root.classList.remove('nss-hidden');
      hooks.setHostVisible(false);
      const result = await playMatch(params);
      hooks.setHostVisible(true);
      root.classList.add('nss-hidden');
      return result;
    }

    // Poligon minigier. Zwykły mecz, w którym gracz ma maksymalny mnożnik
    // zdarzeń, a tło leci bez pauz — sytuacje idą jedna po drugiej zamiast raz
    // na kilkanaście minut. Nic z tego meczu nie wraca do kariery.
    async function playPractice({kind='penalty',overall=75,opponentStrength=78}={}) {
      const goalkeeper=kind==='goalkeeper';
      root.classList.remove('nss-hidden');
      hooks.setHostVisible(false);
      try{
        return await playMatch({
          kicker:goalkeeper?'TRENING • PARADY BRAMKARSKIE':'TRENING • RZUTY KARNE',
          homeName:'Trening',
          fixture:{
            poland:{strength:goalkeeper?70:74},
            opponent:{name:'Sparingpartner',strength:opponentStrength}
          },
          knockout:false,
          practice:goalkeeper?'goalkeeper':'penalty',
          playerOverride:{
            name:goalkeeper?'Bramkarz testowy':'Wykonawca testowy',
            position:goalkeeper?'GK':'FWD',
            status:'Podstawowy',
            overall,
            // Górny limit silnika to 2 — daje kilkanaście sytuacji na mecz.
            eventMultiplier:2
          }
        });
      }finally{
        // Menu startowe samo przywraca wybór trybu — nie odsłaniaj kariery.
        root.classList.add('nss-hidden');
      }
    }

    return {playTournament,playStandaloneMatch,playPractice,tournamentEngine:tournament,matchEngine:match};
  }

  global.NSSTournamentUI=Object.freeze({
    version:'1.45-career-national',
    createController
  });
})(typeof window !== 'undefined' ? window : globalThis);
