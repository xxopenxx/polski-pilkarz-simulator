/*
 * Polski Piłkarz Simulator — kodek zapisu kariery (format 2).
 *
 * Zapis w formacie 1 był zwykłym `JSON.stringify(state)`. Największą jego
 * częścią nie była wcale kariera zawodnika, tylko żywy świat lig:
 *   • `leagueWorld.lastPositions` — po jednym wpisie dla każdego z ~4700
 *     polskich klubów (plus liga zagraniczna), a w każdym wpisie pełna nazwa
 *     rozgrywek i klucz rywalizacji zapisane słowo w słowo;
 *   • `leagueWorld.clubOverrides` — komplet pól klubu, także tych, które są
 *     identyczne z bazą danych w `08-polska-kariera-dane-klubow.js`;
 *   • tabele ligowe i terminarze w historii sezonów — z nazwami klubów,
 *     identyfikatorami i kolorami powtórzonymi przy każdym wierszu.
 *
 * Kodek zbija to czterema warstwami:
 *   1. numer zamiast klubu — `"PL:Małopolskie|Cracovia|1|..."` staje się
 *      pozycją w bazie klubów (zagraniczne mają numery ujemne), a zapis
 *      niesie odcisk palca tej bazy, żeby jej zmiana nie mogła podmienić
 *      klubu pod starym zapisem;
 *   2. słownik tekstów — każdy powtarzalny napis (nazwa rozgrywek, nazwa
 *      klubu, kolor, etykieta strefy) trafia do tablicy raz i jest
 *      przywoływany numerem, a rekordy zamieniają się w krotki bez nazw pól;
 *   3. różnica wobec bazy klubów — w nadpisaniach zostają wyłącznie pola,
 *      które faktycznie odbiegają od `08-polska-kariera-dane-klubow.js`;
 *   4. kompresja LZW pakowana po 15 bitów na znak, z obowiązkową kontrolą
 *      round-trip: jeśli rozpakowanie nie odtworzy znak w znak tego samego
 *      tekstu, zapis leci do localStorage nieskompresowany.
 *
 * Wszystko jest odwracalne — `unpack()` oddaje dokładnie tę samą strukturę
 * `{version, savedAt, state, coop}`, jakiej spodziewa się rdzeń gry, więc
 * `normalizeLoadedState()` i reszta wczytywania nie wiedzą o istnieniu kodeka.
 * Zapisy formatu 1 czytamy dalej — patrz `readLegacySaveSlot()` w rdzeniu.
 */
window.PPSSaveCodec=(()=>{
  'use strict';

  const FORMAT=2;
  const HEADER='PPS2';
  const PLAIN='J';
  const PACKED='C';

  /* ===================== BAZA KLUBÓW ===================== */

  // Klub zapisujemy jako numer pozycji w bazie `08-polska-kariera-dane-klubow.js`
  // (polskie 0..n-1, zagraniczne -1..-m) zamiast pięćdziesięcioznakowego
  // worldId. To największa oszczędność w całym zapisie — i jedyne miejsce,
  // w którym plik zależy od bazy klubów, dlatego zapis niesie jej odcisk
  // palca (`fingerprint`). Jeśli po aktualizacji gry baza wygląda inaczej,
  // numery mogłyby wskazać nie te kluby, więc `unpack()` nie ufa im wcale
  // (patrz `refsUsable`) — zamiast podstawić zły klub, wolimy zapomnieć
  // pamięć świata lig. Dopisanie klubów na końcu bazy odcisku nie psuje.
  let polishTable=null;
  let foreignTable=null;
  let idByRef=null;
  let refById=null;
  let refsUsable=true;

  function tables(){
    if(polishTable) return;
    polishTable=typeof CLUBS!=='undefined'&&Array.isArray(CLUBS)?CLUBS:[];
    foreignTable=typeof GAME_DATA!=='undefined'&&Array.isArray(GAME_DATA?.foreignClubs)?GAME_DATA.foreignClubs:[];
    idByRef=new Map();
    refById=new Map();
    const register=(club,ref,fallback)=>{
      const id=club?.worldId||fallback;
      idByRef.set(ref,id);
      if(!refById.has(id)) refById.set(id,ref);
    };
    polishTable.forEach((club,index)=>register(club,index,`PL:${club?.region||''}|${club?.name||''}`));
    foreignTable.forEach((club,index)=>register(club,-(index+1),`INT:${club?.country||''}|${club?.name||''}`));
  }

  function hashIds(table,count,foreign){
    let value=2166136261;
    const limit=Math.min(count,table.length);
    for(let index=0;index<limit;index++){
      const club=table[index];
      const id=club?.worldId||(foreign?`INT:${club?.country||''}|${club?.name||''}`:`PL:${club?.region||''}|${club?.name||''}`);
      for(let position=0;position<id.length;position++){
        value^=id.charCodeAt(position);
        value=Math.imul(value,16777619);
      }
    }
    return value>>>0;
  }

  let stamp=null;
  function fingerprint(){
    tables();
    if(!stamp){
      stamp=[polishTable.length,hashIds(polishTable,polishTable.length,false),
             foreignTable.length,hashIds(foreignTable,foreignTable.length,true)];
    }
    return stamp;
  }

  // Zgodny odcisk = tyle samo albo więcej klubów niż w chwili zapisu i ten sam
  // skrót ich początkowego fragmentu. Doklejenie nowych klubów nie przesuwa
  // numerów, więc stary zapis zachowuje pełną pamięć świata.
  function fingerprintFits(saved){
    if(!Array.isArray(saved)||saved.length<4) return false;
    const current=fingerprint();
    if(saved[0]===current[0]&&saved[1]===current[1]&&saved[2]===current[2]&&saved[3]===current[3]) return true;
    return polishTable.length>=saved[0]&&hashIds(polishTable,saved[0],false)===saved[1]
        && foreignTable.length>=saved[2]&&hashIds(foreignTable,saved[2],true)===saved[3];
  }

  function clubRef(id){
    if(typeof id!=='string'||!id) return id??null;
    tables();
    const ref=refById.get(id);
    return ref===undefined?id:ref;
  }

  // Bez pasującego odcisku palca numer nie jest już adresem klubu, ale nadal
  // musi być spójny w obrębie zapisu (terminarz dopina się do tabeli po id).
  function clubIdFromRef(ref){
    if(typeof ref!=='number') return ref;
    if(!refsUsable) return `#${ref}`;
    tables();
    return idByRef.get(ref)||`#${ref}`;
  }

  function clubFromRef(ref){
    if(typeof ref!=='number') return null;
    tables();
    return (ref>=0?polishTable[ref]:foreignTable[-ref-1])||null;
  }

  function baseClub(id){
    return clubFromRef(clubRef(id));
  }

  /* ===================== SŁOWNIK TEKSTÓW ===================== */

  function newDictionary(list){
    const values=Array.isArray(list)?list:[];
    const index=new Map();
    values.forEach((text,position)=>index.set(text,position));
    return {
      values,
      put(text){
        if(typeof text!=='string') return text===undefined?null:text;
        const known=index.get(text);
        if(known!==undefined) return known;
        const position=values.length;
        values.push(text);
        index.set(text,position);
        return position;
      },
      get(position){
        if(typeof position!=='number') return position;
        const text=values[position];
        return text===undefined?null:text;
      }
    };
  }

  /* ===================== NADPISANIA KLUBÓW ===================== */

  // Kolejność jest częścią formatu zapisu — nowe pola dopisujemy na końcu.
  const OVERRIDE_FIELDS=[
    'name','city','worldId','customClub','replacedClubName','customColours',
    'tier','pyramidLevel','leagueName','group','competitionKey','strength','globalTier',
    'leaguePrestige','leagueTier','leagueFinance','bestPyramidLevel',
    'country','league','foreignTier','leagueSportLevel','bestDomesticLevel',
    'clubPeakStrength','clubFinanceLevel','clubFinanceProgression',
    'promotionChain','relegationChain','lastPromotionYear','lastRelegationYear','collapseUntilYear'
  ];
  const OVERRIDE_INDEX=new Map(OVERRIDE_FIELDS.map((key,position)=>[key,position]));
  const OVERRIDE_TEXT=new Set([
    'name','city','worldId','replacedClubName','leagueName','group',
    'competitionKey','leaguePrestige','country','league'
  ]);

  function sameValue(a,b){
    if(a===b) return true;
    if(a===null||b===null||typeof a!=='object'||typeof b!=='object') return false;
    return JSON.stringify(a)===JSON.stringify(b);
  }

  function packOverrides(overrides,dictionary){
    const rows=[];
    for(const id of Object.keys(overrides||{})){
      const override=overrides[id];
      if(!override||typeof override!=='object') continue;
      const base=baseClub(id);
      const row=[clubRef(id)];
      for(const key of Object.keys(override)){
        const value=override[key];
        // Pole identyczne z bazą klubów nie niesie informacji: przy wczytaniu
        // i tak wracamy do `{...base,...override}`.
        if(base&&sameValue(base[key],value)) continue;
        const field=OVERRIDE_INDEX.has(key)?OVERRIDE_INDEX.get(key):key;
        row.push(field,OVERRIDE_TEXT.has(key)&&typeof value==='string'?dictionary.put(value):value);
      }
      if(row.length>1) rows.push(row);
    }
    return rows;
  }

  function unpackOverrides(rows,dictionary){
    const overrides={};
    for(const row of rows||[]){
      if(!Array.isArray(row)||!row.length) continue;
      const id=clubIdFromRef(row[0]);
      const override={};
      for(let position=1;position<row.length;position+=2){
        const field=row[position];
        const key=typeof field==='number'?OVERRIDE_FIELDS[field]:field;
        if(!key) continue;
        const value=row[position+1];
        override[key]=OVERRIDE_TEXT.has(key)&&typeof value==='number'?dictionary.get(value):value;
      }
      overrides[id]=override;
    }
    return overrides;
  }

  /* ===================== OSTATNIE MIEJSCA W TABELACH ===================== */

  // Płaska tablica liczb: [ref, rok-bazowy, miejsce, zespoły, rozgrywki, klucz].
  // Sześć komórek na klub zamiast obiektu z pełnymi nazwami rozgrywek.
  function packPositions(positions,dictionary){
    const ids=Object.keys(positions||{});
    if(!ids.length) return {base:0,cells:[]};
    let base=Infinity;
    for(const id of ids){
      const year=positions[id]?.year;
      if(Number.isFinite(year)&&year<base) base=year;
    }
    if(!Number.isFinite(base)) base=0;
    const cells=[];
    for(const id of ids){
      const entry=positions[id];
      if(!entry||typeof entry!=='object') continue;
      cells.push(
        clubRef(id),
        Number.isFinite(entry.year)?entry.year-base:null,
        entry.place??null,
        entry.teams??null,
        dictionary.put(entry.competition),
        dictionary.put(entry.competitionKey)
      );
    }
    return {base,cells};
  }

  function unpackPositions(packed,dictionary){
    const positions={};
    const cells=packed?.cells;
    if(!Array.isArray(cells)) return positions;
    const base=Number(packed.base)||0;
    for(let position=0;position<cells.length;position+=6){
      const id=clubIdFromRef(cells[position]);
      const offset=cells[position+1];
      positions[id]={
        year:offset===null||offset===undefined?null:base+offset,
        place:cells[position+2],
        teams:cells[position+3],
        competition:dictionary.get(cells[position+4]),
        competitionKey:dictionary.get(cells[position+5])
      };
    }
    return positions;
  }

  /* ===================== TABELE LIGOWE I TERMINARZE ===================== */

  const ROW_VIRTUAL=1;
  const ROW_PLAYER=2;
  const ROW_PLAYOFF=4;
  const ROW_KNOWN=new Set([
    'place','id','name','played','won','drawn','lost','gf','ga','gd','points','virtual',
    'playerClub','zone','zoneLabel','movement','promotionViaPlayoff','playoffRecords',
    'primary','secondary','shadow','ink','colourSource'
  ]);

  function packTable(table,dictionary){
    if(!Array.isArray(table)) return table;
    return table.map(row=>{
      if(!row||typeof row!=='object'||Array.isArray(row)) return row;
      const rest={};
      for(const key of Object.keys(row)) if(!ROW_KNOWN.has(key)) rest[key]=row[key];
      const packedRow=[
        clubRef(row.id),
        row.place??null,row.played??0,row.won??0,row.drawn??0,row.lost??0,row.gf??0,row.ga??0,row.points??0,
        (row.virtual?ROW_VIRTUAL:0)|(row.playerClub?ROW_PLAYER:0)|(row.promotionViaPlayoff?ROW_PLAYOFF:0),
        dictionary.put(row.name),
        dictionary.put(row.zone),
        dictionary.put(row.zoneLabel),
        dictionary.put(row.movement),
        dictionary.put(row.primary),
        dictionary.put(row.secondary),
        dictionary.put(row.shadow),
        dictionary.put(row.ink),
        dictionary.put(row.colourSource),
        row.playoffRecords||[]
      ];
      if(Object.keys(rest).length) packedRow.push(rest);
      return packedRow;
    });
  }

  function unpackTable(table,dictionary){
    if(!Array.isArray(table)) return table;
    return table.map(row=>{
      if(!Array.isArray(row)) return row;
      const flags=Number(row[9])||0;
      const gf=row[6],ga=row[7];
      const unpacked={
        place:row[1],id:clubIdFromRef(row[0]),name:dictionary.get(row[10]),
        played:row[2],won:row[3],drawn:row[4],lost:row[5],
        gf,ga,gd:(Number(gf)||0)-(Number(ga)||0),points:row[8],
        virtual:!!(flags&ROW_VIRTUAL),playerClub:!!(flags&ROW_PLAYER),
        zone:dictionary.get(row[11]),zoneLabel:dictionary.get(row[12]),
        movement:dictionary.get(row[13]),promotionViaPlayoff:!!(flags&ROW_PLAYOFF),
        playoffRecords:row[19]||[],
        primary:dictionary.get(row[14]),secondary:dictionary.get(row[15]),
        shadow:dictionary.get(row[16]),ink:dictionary.get(row[17]),
        colourSource:dictionary.get(row[18])
      };
      const rest=row[20];
      if(rest&&typeof rest==='object'&&!Array.isArray(rest)) Object.assign(unpacked,rest);
      return unpacked;
    });
  }

  // Kolejka jest numerowana po kolei, więc numer rundy odtwarzamy z pozycji.
  function packRounds(rounds,dictionary){
    if(!Array.isArray(rounds)) return rounds;
    return rounds.map(round=>{
      const matches=Array.isArray(round?.matches)?round.matches:[];
      return matches.map(match=>[
        clubRef(match?.homeId),clubRef(match?.awayId),
        match?.homeGoals??0,match?.awayGoals??0,
        dictionary.put(match?.home),dictionary.put(match?.away)
      ]);
    });
  }

  function unpackRounds(rounds,dictionary){
    if(!Array.isArray(rounds)) return rounds;
    return rounds.map((matches,index)=>({
      round:index+1,
      matches:(Array.isArray(matches)?matches:[]).map(match=>({
        homeId:clubIdFromRef(match[0]),home:dictionary.get(match[4]),
        awayId:clubIdFromRef(match[1]),away:dictionary.get(match[5]),
        homeGoals:match[2],awayGoals:match[3]
      }))
    }));
  }

  const packedTable=value=>Array.isArray(value)&&value.some(row=>Array.isArray(row));
  const packedRounds=value=>Array.isArray(value)&&value.every(round=>Array.isArray(round))&&value.length>0;

  /* ===================== ŚWIAT LIG ===================== */

  function packWorld(world,dictionary){
    if(!world||typeof world!=='object') return null;
    const packed={...world};
    delete packed.clubOverrides;
    delete packed.lastPositions;
    packed.ov=packOverrides(world.clubOverrides,dictionary);
    packed.lp=packPositions(world.lastPositions,dictionary);
    return packed;
  }

  function unpackWorld(packed,dictionary){
    if(!packed||typeof packed!=='object') return null;
    const world={...packed};
    delete world.ov;
    delete world.lp;
    world.clubOverrides=unpackOverrides(packed.ov,dictionary);
    world.lastPositions=unpackPositions(packed.lp,dictionary);
    return world;
  }

  /* ===================== STAN ZAWODNIKA ===================== */

  // Pola odtwarzane przy wczytaniu (`normalizeLoadedState`) albo należące do
  // przerwanej tury — zapisywanie ich to czysty balast. pendingTournament i
  // pendingWorldPlayoff zostają: online odracza je do początku następnej tury.
  const DROPPED=['leagueWorld','seasonMatchExtras','pendingDecision',
    'pendingEventTransferOffer'];

  function packSeasonResult(result,dictionary){
    if(!result||typeof result!=='object') return result;
    const packed={...result};
    if(Array.isArray(result.leagueTable)) packed.leagueTable=packTable(result.leagueTable,dictionary);
    if(Array.isArray(result.leagueRounds)) packed.leagueRounds=packRounds(result.leagueRounds,dictionary);
    return packed;
  }

  function unpackSeasonResult(result,dictionary){
    if(!result||typeof result!=='object') return result;
    const unpacked={...result};
    if(packedTable(result.leagueTable)) unpacked.leagueTable=unpackTable(result.leagueTable,dictionary);
    if(packedRounds(result.leagueRounds)) unpacked.leagueRounds=unpackRounds(result.leagueRounds,dictionary);
    return unpacked;
  }

  function packState(state,dictionary){
    if(!state||typeof state!=='object') return null;
    const packed={...state};
    for(const key of DROPPED) delete packed[key];
    if(Array.isArray(state.careerSeasons)){
      packed.careerSeasons=state.careerSeasons.map(season=>{
        const record=packSeasonResult(season,dictionary);
        if(season?.clubSeasonResult) record.clubSeasonResult=packSeasonResult(season.clubSeasonResult,dictionary);
        return record;
      });
    }
    if(state.lastSeasonDashboard) packed.lastSeasonDashboard=packSeasonResult(state.lastSeasonDashboard,dictionary);
    return packed;
  }

  function unpackState(packed,dictionary){
    if(!packed||typeof packed!=='object') return null;
    const state={...packed};
    if(Array.isArray(packed.careerSeasons)){
      state.careerSeasons=packed.careerSeasons.map(season=>{
        const record=unpackSeasonResult(season,dictionary);
        if(season?.clubSeasonResult) record.clubSeasonResult=unpackSeasonResult(season.clubSeasonResult,dictionary);
        return record;
      });
    }
    if(packed.lastSeasonDashboard) state.lastSeasonDashboard=unpackSeasonResult(packed.lastSeasonDashboard,dictionary);
    return state;
  }

  /* ===================== KOMPRESJA (LZW, 15 bitów na znak) ===================== */

  const CODE_LIMIT=32768;   // 15 bitów
  const CODE_OFFSET=32;     // trzymamy się z dala od znaków sterujących

  function toBytes(text){
    if(typeof TextEncoder!=='undefined') return new TextEncoder().encode(text);
    const escaped=unescape(encodeURIComponent(text));
    const bytes=new Uint8Array(escaped.length);
    for(let index=0;index<escaped.length;index++) bytes[index]=escaped.charCodeAt(index);
    return bytes;
  }

  function fromBytes(bytes){
    if(typeof TextDecoder!=='undefined') return new TextDecoder().decode(bytes);
    let escaped='';
    for(let index=0;index<bytes.length;index+=8192){
      escaped+=String.fromCharCode.apply(null,bytes.subarray(index,index+8192));
    }
    return decodeURIComponent(escape(escaped));
  }

  function compress(text){
    const bytes=toBytes(text);
    if(!bytes.length) return '';
    const dictionary=new Map();
    const codes=[];
    let next=256;
    let prefix=bytes[0];
    for(let index=1;index<bytes.length;index++){
      const byte=bytes[index];
      const key=prefix*256+byte;
      const known=dictionary.get(key);
      if(known!==undefined){ prefix=known; continue; }
      codes.push(prefix);
      if(next<CODE_LIMIT) dictionary.set(key,next++);
      prefix=byte;
    }
    codes.push(prefix);
    let out='';
    for(let index=0;index<codes.length;index+=4096){
      const chunk=codes.slice(index,index+4096);
      for(let position=0;position<chunk.length;position++) chunk[position]+=CODE_OFFSET;
      out+=String.fromCharCode.apply(null,chunk);
    }
    return out;
  }

  function decompress(packedText){
    if(typeof packedText!=='string'||!packedText.length) return '';
    const prefixOf=new Int32Array(CODE_LIMIT);
    const byteOf=new Uint8Array(CODE_LIMIT);
    for(let code=0;code<256;code++){ prefixOf[code]=-1; byteOf[code]=code; }
    let next=256;
    const reversed=new Uint8Array(CODE_LIMIT+1);
    const parts=[];
    let total=0;
    let previous=-1;
    for(let index=0;index<packedText.length;index++){
      const code=packedText.charCodeAt(index)-CODE_OFFSET;
      // Kod spoza słownika to klasyczny przypadek „ciąg powtórzony w locie”:
      // rozwijamy poprzedni wpis i doklejamy jego własny pierwszy bajt.
      const known=code<next;
      let length=0;
      let walk=known?code:previous;
      while(walk>=0){ reversed[length++]=byteOf[walk]; walk=prefixOf[walk]; }
      const expanded=new Uint8Array(known?length:length+1);
      for(let position=0;position<length;position++) expanded[position]=reversed[length-1-position];
      if(!known) expanded[length]=expanded[0];
      parts.push(expanded);
      total+=expanded.length;
      if(previous>=0&&next<CODE_LIMIT){
        prefixOf[next]=previous;
        byteOf[next]=expanded[0];
        next++;
      }
      previous=code;
    }
    const bytes=new Uint8Array(total);
    let offset=0;
    for(const part of parts){ bytes.set(part,offset); offset+=part.length; }
    return fromBytes(bytes);
  }

  /* ===================== WEJŚCIE / WYJŚCIE ===================== */

  function describe(state,coop){
    if(!state) return null;
    return {
      name:state.name||null,age:state.age??null,overall:state.overall??null,
      club:state.club?.name||null,year:state.seasonYear??null,
      players:coop?.players?.length||0
    };
  }

  /**
   * Zamienia `{state, coop, featureFlags}` na jeden ciąg gotowy do localStorage.
   * `coop.players` zawiera już aktywnego zawodnika, więc stanu głównego nie
   * dublujemy, a wspólny świat lig zapisujemy dokładnie raz.
   * Top-level `featureFlags` trzymamy osobno (`ff`) — restore w rdzeniu czyta
   * je przed `state` / `sharedWorld`.
   */
  function pack(payload,options={}){
    const dictionary=newDictionary();
    const coop=payload?.coop||null;
    const state=payload?.state||null;
    const world=coop?.sharedWorld||state?.leagueWorld||null;
    const flags=payload?.featureFlags
      ||state?.featureFlags
      ||world?.featureFlags
      ||null;
    refsUsable=true;
    const body={
      f:FORMAT,
      g:payload?.version||options.version||null,
      t:payload?.savedAt||new Date().toISOString(),
      k:fingerprint(),
      ff:flags&&typeof flags==='object'?flags:null,
      w:packWorld(world,dictionary),
      s:coop?null:packState(state,dictionary),
      c:coop?{
        i:Number(coop.activeIndex)||0,
        y:coop.roundYear??null,
        v:coop.version??1,
        p:(coop.players||[]).map(player=>packState(player,dictionary))
      }:null,
      m:describe(state,coop),
      d:dictionary.values
    };
    const json=JSON.stringify(body);
    if(options.compress===false) return HEADER+PLAIN+json;
    let compressed='';
    try{
      compressed=compress(json);
      // Kontrola round-trip: zapis kariery to jedyna kopia gry gracza, więc
      // skompresowany wariant idzie do pamięci tylko wtedy, gdy odtwarza się
      // znak w znak. W innym razie zapisujemy czysty JSON.
      if(!compressed||decompress(compressed)!==json) return HEADER+PLAIN+json;
    }catch(_){ return HEADER+PLAIN+json; }
    return compressed.length<json.length?HEADER+PACKED+compressed:HEADER+PLAIN+json;
  }

  function readBody(text){
    if(typeof text!=='string'||text.slice(0,HEADER.length)!==HEADER) return null;
    const mode=text[HEADER.length];
    const rest=text.slice(HEADER.length+1);
    const json=mode===PACKED?decompress(rest):rest;
    const body=JSON.parse(json);
    return body&&body.f===FORMAT?body:null;
  }

  /** Odtwarza `{version, savedAt, state, coop, featureFlags}` — dokładnie to, czego oczekuje rdzeń. */
  function unpack(text){
    let body=null;
    try{ body=readBody(text); }catch(_){ return null; }
    if(!body) return null;
    refsUsable=fingerprintFits(body.k);
    const dictionary=newDictionary(body.d);
    const world=unpackWorld(body.w,dictionary);
    if(world&&!refsUsable){
      // Baza klubów zmieniła się od czasu zapisu. Kariera zawodnika jest
      // kompletna, ale pamięci tabel i awansów nie da się już przypiąć do
      // właściwych klubów — zaczynamy ją zbierać od nowa.
      world.clubOverrides={};
      world.lastPositions={};
    }
    const topFlags=body.ff&&typeof body.ff==='object'?body.ff:null;
    if(body.c&&Array.isArray(body.c.p)&&body.c.p.length){
      const players=body.c.p.map(player=>unpackState(player,dictionary));
      const activeIndex=Math.min(Math.max(0,Number(body.c.i)||0),players.length-1);
      const featureFlags=topFlags
        ||world?.featureFlags
        ||players[activeIndex]?.featureFlags
        ||null;
      if(featureFlags){
        if(world) world.featureFlags=featureFlags;
        players.forEach((p)=>{ if(p) p.featureFlags=featureFlags; });
      }
      return {
        version:body.g||null,savedAt:body.t||null,
        state:players[activeIndex],
        coop:{version:body.c.v??1,activeIndex,roundYear:body.c.y??null,players,sharedWorld:world},
        featureFlags
      };
    }
    const state=unpackState(body.s,dictionary);
    if(!state) return null;
    if(world) state.leagueWorld=world;
    const featureFlags=topFlags||state.featureFlags||world?.featureFlags||null;
    if(featureFlags){
      state.featureFlags=featureFlags;
      if(world) world.featureFlags=featureFlags;
    }
    return {version:body.g||null,savedAt:body.t||null,state,coop:null,featureFlags};
  }

  /** Nagłówek slotu bez rozpakowywania całej kariery (lista zapisów). */
  function meta(text){
    let body=null;
    try{ body=readBody(text); }catch(_){ return null; }
    if(!body) return null;
    return {version:body.g||null,savedAt:body.t||null,...(body.m||{})};
  }

  function isFormat(text){
    return typeof text==='string'&&text.slice(0,HEADER.length)===HEADER;
  }

  return Object.freeze({FORMAT,pack,unpack,meta,isFormat,compress,decompress});
})();

window.PPS?.mod?.registerPack?.({
  id: 'save-codec-v2',
  requires: ['save_codec_v2'],
  init() { /* PPSSaveCodec już wystawiony */ }
});
