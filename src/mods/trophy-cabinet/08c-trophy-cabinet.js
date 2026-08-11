/**
 * Gablota trofeów na karcie zawodnika. Każde zwycięstwo ma osobną ikonę.
 * Ikony są wbudowanym SVG, więc działają offline i bez osobnego katalogu assetów.
 */
(() => {
  const ICONS = {
    'world-cup': {shape:'cup',main:'#f5bf2f',accent:'#fff0a8'},
    euro: {shape:'cup',main:'#dce8f5',accent:'#4d8bd8'},
    'ballon-dor': {shape:'ball',main:'#f6c640',accent:'#fff3ac'},
    ucl: {shape:'cup',main:'#dce7f4',accent:'#315fac'},
    uel: {shape:'cup',main:'#f49a35',accent:'#ffe0a2'},
    uecl: {shape:'cup',main:'#53b989',accent:'#d5ffe8'},
    'premier-league': {shape:'shield',main:'#56318e',accent:'#efe2ff'},
    laliga: {shape:'shield',main:'#ef4b45',accent:'#ffd76b'},
    'serie-a': {shape:'shield',main:'#287bc1',accent:'#e9f5ff'},
    bundesliga: {shape:'shield',main:'#d92f39',accent:'#fff'},
    'ligue-1': {shape:'shield',main:'#172e52',accent:'#d8fa4e'},
    ekstraklasa: {shape:'shield',main:'#e53d3d',accent:'#fff'},
    'betclic-1': {shape:'shield',main:'#c43b85',accent:'#fff'},
    'betclic-2': {shape:'shield',main:'#226f62',accent:'#e4fff9'},
    'puchar-polski': {shape:'cup',main:'#f4f4f2',accent:'#e33a45'},
    'generic-league': {shape:'shield',main:'#3977bd',accent:'#eaf5ff'},
    'generic-cup': {shape:'cup',main:'#e9b73c',accent:'#fff0a8'},
    award: {shape:'medal',main:'#e9b73c',accent:'#fff1a5'}
  };

  const GROUP_ORDER = [
    'ballon-dor','world-cup','euro','ucl','uel','uecl','premier-league',
    'laliga','serie-a','bundesliga','ligue-1','ekstraklasa','puchar-polski',
    'betclic-1','betclic-2','generic-league','generic-cup','award'
  ];

  function trophySvg(key){
    const icon=ICONS[key]||ICONS['generic-cup'];
    const common=`fill="${icon.main}" stroke="#101827" stroke-width="2" stroke-linejoin="round"`;
    if(icon.shape==='ball'){
      return `<svg class="trophy-icon trophy-icon--ball" viewBox="0 0 48 58" aria-hidden="true" focusable="false">
        <path d="M17 43h14l3 8H14z" ${common}/><path d="M12 52h24v4H12z" ${common}/>
        <circle cx="24" cy="22" r="17" ${common}/><path d="m24 11 7 5-3 8h-8l-3-8z" fill="${icon.accent}" stroke="#101827" stroke-width="1.5"/>
        <path d="m17 16-8 3m22-3 8 3M20 24l-5 10m13-10 5 10" fill="none" stroke="#101827" stroke-width="1.5"/>
      </svg>`;
    }
    if(icon.shape==='medal'){
      return `<svg class="trophy-icon trophy-icon--medal" viewBox="0 0 48 58" aria-hidden="true" focusable="false">
        <path d="M13 3h9l2 18-9 5zM35 3h-9l-2 18 9 5z" fill="${icon.accent}" stroke="#101827" stroke-width="2"/>
        <circle cx="24" cy="36" r="15" ${common}/><path d="m24 26 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z" fill="${icon.accent}"/>
      </svg>`;
    }
    if(icon.shape==='shield'){
      return `<svg class="trophy-icon trophy-icon--shield" viewBox="0 0 48 58" aria-hidden="true" focusable="false">
        <path d="M8 7h32v22c0 13-9 21-16 25C17 50 8 42 8 29z" ${common}/>
        <path d="M14 13h20v15c0 8-5 14-10 18-5-4-10-10-10-18z" fill="${icon.accent}" opacity=".95"/>
        <path d="m24 16 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z" fill="${icon.main}" stroke="#101827" stroke-width="1.2"/>
      </svg>`;
    }
    return `<svg class="trophy-icon trophy-icon--cup" viewBox="0 0 48 58" aria-hidden="true" focusable="false">
      <path d="M13 7h22v11c0 11-5 18-11 18s-11-7-11-18z" ${common}/>
      <path d="M13 12H6v7c0 8 5 12 12 12M35 12h7v7c0 8-5 12-12 12" fill="none" stroke="${icon.main}" stroke-width="5" stroke-linecap="round"/><path d="M13 12H6v7c0 8 5 12 12 12M35 12h7v7c0 8-5 12-12 12" fill="none" stroke="#101827" stroke-width="2" stroke-linecap="round"/>
      <path d="M21 35h6v10h-6zM14 45h20l3 8H11zM9 53h30v4H9z" ${common}/>
      <path d="M18 11h12v9c0 7-3 11-6 11s-6-4-6-11z" fill="${icon.accent}" opacity=".82"/>
    </svg>`;
  }

  function seasonLabel(year){
    if(!Number.isFinite(year)) return '';
    return `${year}/${String(year+1).slice(2)}`;
  }

  function resolveIconKey(name){
    const n=String(name||'');
    if(/Złota Piłka/i.test(n)) return 'ballon-dor';
    if(/Mistrzostwo Świata/i.test(n)) return 'world-cup';
    if(/Mistrzostwo Europy/i.test(n)) return 'euro';
    if(/Liga Mistrzów|Champions League|Copa Libertadores|CAF Champions|AFC Champions|CONCACAF Champions/i.test(n)) return 'ucl';
    if(/Liga Europy|Europa League|Copa Sudamericana/i.test(n)) return 'uel';
    if(/Liga Konferencji|Conference|OFC Champions/i.test(n)) return 'uecl';
    if(/Puchar Polski/i.test(n)) return 'puchar-polski';
    if(/Mistrzostwo Polski/i.test(n)) return 'ekstraklasa';
    if(/Betclic II liga|\bII liga\b/i.test(n)) return 'betclic-2';
    if(/Betclic I liga|\bI liga\b/i.test(n)) return 'betclic-1';
    if(/Premier League/i.test(n)) return 'premier-league';
    if(/LaLiga|La Liga/i.test(n)) return 'laliga';
    if(/Serie A/i.test(n)) return 'serie-a';
    if(/Bundesliga/i.test(n)) return 'bundesliga';
    if(/Ligue 1/i.test(n)) return 'ligue-1';
    if(/^Mistrzostwo:/i.test(n)||/^Mistrzostwo ligi:/i.test(n)) return 'generic-league';
    if(/^Puchar /i.test(n)||/Puchar kraju/i.test(n)) return 'generic-cup';
    if(/Piłkarz|Król strzelców|Jedenastka|Odkrycie|Młody piłkarz|Koguty/i.test(n)) return 'award';
    return 'generic-cup';
  }

  function groupRank(key){
    const idx=GROUP_ORDER.indexOf(key);
    return idx<0?GROUP_ORDER.length:idx;
  }

  function collectItems(state){
    if(!state) return [];
    const items=[];
    for(const t of state.trophyHistory||[]){
      const name=t?.name;
      if(!name) continue;
      items.push({name,year:t.year,club:t.club||null,icon:resolveIconKey(name),kind:'trophy'});
    }
    for(const a of state.awardHistory||[]){
      const name=a?.name;
      if(!name||!/Złota Piłka/i.test(name)) continue;
      items.push({name,year:a.year,club:a.club||null,icon:'ballon-dor',kind:'award'});
    }
    items.sort((a,b)=>{
      const group=groupRank(a.icon)-groupRank(b.icon);
      if(group) return group;
      const byName=String(a.name).localeCompare(String(b.name),'pl');
      if(byName) return byName;
      return (a.year||0)-(b.year||0);
    });
    return items;
  }

  function tooltipFor(item){
    const season=seasonLabel(item.year);
    const club=item.club?` • ${item.club}`:'';
    return season?`${item.name} (${season})${club}`:`${item.name}${club}`;
  }

  function escapeAttr(value){
    return String(value??'').replace(/[&<>'"]/g,ch=>({
      '&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'
    })[ch]);
  }

  function cabinetHtml(state){
    const items=collectItems(state);
    if(!items.length) return '';
    return items.map(item=>{
      const tip=escapeAttr(tooltipFor(item));
      return `<span class="trophy-cab-item" title="${tip}" aria-label="${tip}" tabindex="0" data-trophy="${escapeAttr(item.name)}">${trophySvg(item.icon)}</span>`;
    }).join('');
  }

  function renderCabinet(el,state){
    if(!el) return;
    const html=cabinetHtml(state);
    el.innerHTML=html;
    el.classList.toggle('is-empty',!html);
    el.hidden=!html;
  }

  window.PPSTrophyCabinet={
    ICONS,resolveIconKey,collectItems,cabinetHtml,renderCabinet,trophySvg,tooltipFor
  };
})();
