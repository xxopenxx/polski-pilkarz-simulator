(() => {
  'use strict';

  // Herby są trzymane jako stabilna mapa nazw używanych przez bazę PPS. Dzięki
  // temu awanse/spadki nie zmieniają identyfikatora grafiki i tabela nie musi
  // zgadywać klubu na podstawie aktualnej ligi.
  const CRESTS = Object.freeze({
    'Cracovia': 'https://r2.thesportsdb.com/images/media/team/badge/bgqbo51714200086.png',
    'GKS Katowice': 'https://r2.thesportsdb.com/images/media/team/badge/zsva1p1626103599.png',
    'Górnik Zabrze': 'https://r2.thesportsdb.com/images/media/team/badge/fk1fam1767928408.png',
    'Jagiellonia Białystok': 'https://r2.thesportsdb.com/images/media/team/badge/ucze1y1601404699.png',
    'Korona Kielce': 'https://r2.thesportsdb.com/images/media/team/badge/ytpvtv1448218305.png',
    'Lech Poznań': 'https://r2.thesportsdb.com/images/media/team/badge/8zfxyx1685597440.png',
    'Legia Warszawa': 'https://r2.thesportsdb.com/images/media/team/badge/c969ez1632775656.png',
    'Motor Lublin': 'https://r2.thesportsdb.com/images/media/team/badge/7qevx11720351099.png',
    'Piast Gliwice': 'https://r2.thesportsdb.com/images/media/team/badge/qywuux1448219182.png',
    'Pogoń Szczecin': 'https://r2.thesportsdb.com/images/media/team/badge/uxyuwx1448219553.png',
    'Radomiak Radom': 'https://r2.thesportsdb.com/images/media/team/badge/wpi1dx1698554708.png',
    'Raków Częstochowa': 'https://r2.thesportsdb.com/images/media/team/badge/vy8paa1579458598.png',
    'Widzew Łódź': 'https://r2.thesportsdb.com/images/media/team/badge/3rkfjd1692596430.png',
    'Wieczysta Kraków': 'https://r2.thesportsdb.com/images/media/team/badge/sjv7bd1750699486.png',
    'Wisła Kraków': 'https://r2.thesportsdb.com/images/media/team/badge/y9j7hv1781237442.png',
    'Wisła Płock': 'https://upload.wikimedia.org/wikipedia/commons/7/76/Wis%C5%82a_P%C5%82ock_transparent.png',
    'Zagłębie Lubin': 'https://r2.thesportsdb.com/images/media/team/badge/7n07qf1702990302.png',
    'Śląsk Wrocław': 'https://r2.thesportsdb.com/images/media/team/badge/vvvryp1448219776.png',
    'Arka Gdynia': 'https://r2.thesportsdb.com/images/media/team/badge/i6ls7n1698553767.png',
    'Bruk-Bet Termalica Nieciecza': 'https://r2.thesportsdb.com/images/media/team/badge/m1tod31628431456.png',
    'Chrobry Głogów': 'https://r2.thesportsdb.com/images/media/team/badge/tpymjq1681320459.png',
    'Lechia Gdańsk': 'https://r2.thesportsdb.com/images/media/team/badge/92qkyn1601412225.png',
    'Miedź Legnica': 'https://r2.thesportsdb.com/images/media/team/badge/llqr4k1532855627.png',
    'Odra Opole': 'https://r2.thesportsdb.com/images/media/team/badge/n4f9ux1698553951.png',
    'Pogoń Grodzisk Mazowiecki': 'https://r2.thesportsdb.com/images/media/team/badge/pnex231750699339.png',
    'Pogoń Siedlce': 'https://r2.thesportsdb.com/images/media/team/badge/2udbzg1717918033.png',
    'Polonia Bytom': 'https://r2.thesportsdb.com/images/media/team/badge/b1qajc1750699178.png',
    'Polonia Warszawa': 'https://r2.thesportsdb.com/images/media/team/badge/ohxxeh1610395796.png',
    'Puszcza Niepołomice': 'https://r2.thesportsdb.com/images/media/team/badge/o4kdol1709196352.png',
    'Ruch Chorzów': 'https://r2.thesportsdb.com/images/media/team/badge/7xl2yf1681320363.png',
    'Stal Mielec': 'https://r2.thesportsdb.com/images/media/team/badge/4003sz1772252841.png',
    'Podbeskidzie Bielsko-Biała': 'https://r2.thesportsdb.com/images/media/team/badge/41k2fu1681320772.png',
    'Stal Rzeszów': 'https://r2.thesportsdb.com/images/media/team/badge/mdyyiv1655569395.png',
    'Unia Skierniewice': 'https://r2.thesportsdb.com/images/media/team/badge/7jxc4l1760243633.png',
    'Warta Poznań': 'https://r2.thesportsdb.com/images/media/team/badge/auedar1690791017.png',
    'ŁKS Łódź': 'https://r2.thesportsdb.com/images/media/team/badge/3y5ljt1681320660.png',
    'Arsenal': 'https://r2.thesportsdb.com/images/media/team/badge/uyhbfe1612467038.png',
    'Manchester City': 'https://r2.thesportsdb.com/images/media/team/badge/vwpvry1467462651.png',
    'Liverpool': 'https://r2.thesportsdb.com/images/media/team/badge/kfaher1737969724.png',
    'Chelsea': 'https://www.thesportsdb.com/images/media/team/badge/pbf4ul1782638263.png',
    'Manchester United': 'https://r2.thesportsdb.com/images/media/team/badge/xzqdr11517660252.png',
    'Newcastle United': 'https://r2.thesportsdb.com/images/media/team/badge/lhwuiz1621593302.png',
    'Aston Villa': 'https://www.thesportsdb.com/images/media/team/badge/cgvxt61785930389.png',
    'Tottenham': 'https://r2.thesportsdb.com/images/media/team/badge/dfyfhl1604094109.png',
    'Fulham': 'https://r2.thesportsdb.com/images/media/team/badge/xwwvyt1448811086.png',
    'Bournemouth': 'https://r2.thesportsdb.com/images/media/team/badge/y08nak1534071116.png',
    'Everton': 'https://r2.thesportsdb.com/images/media/team/badge/eqayrf1523184794.png',
    'Hull City': 'https://r2.thesportsdb.com/images/media/team/badge/fbqqda1601726113.png',
    'Brentford': 'https://r2.thesportsdb.com/images/media/team/badge/grv1aw1546453779.png',
    'Sunderland': 'https://r2.thesportsdb.com/images/media/team/badge/tprtus1448813498.png',
    'Ipswich Town': 'https://r2.thesportsdb.com/images/media/team/badge/mdj1ey1634670785.png',
    'Brighton': 'https://r2.thesportsdb.com/images/media/team/badge/ywypts1448810904.png',
    'Leeds United': 'https://r2.thesportsdb.com/images/media/team/badge/jcgrml1756649030.png',
    'Crystal Palace': 'https://r2.thesportsdb.com/images/media/team/badge/ia6i3m1656014992.png',
    'Coventry City': 'https://r2.thesportsdb.com/images/media/team/badge/uxyqys1424033798.png',
    'Nottingham Forest': 'https://upload.wikimedia.org/wikipedia/en/e/e5/Nottingham_Forest_F.C._logo.svg',
    'Real Madryt': 'https://r2.thesportsdb.com/images/media/team/badge/vwvwrw1473502969.png',
    'FC Barcelona': 'https://r2.thesportsdb.com/images/media/team/badge/wq9sir1639406443.png',
    'Atlético Madryt': 'https://r2.thesportsdb.com/images/media/team/badge/0ulh3q1719984315.png',
    'Athletic Bilbao': 'https://r2.thesportsdb.com/images/media/team/badge/68w7fe1639408210.png',
    'Real Betis': 'https://r2.thesportsdb.com/images/media/team/badge/2oqulv1663245386.png',
    'Villarreal': 'https://r2.thesportsdb.com/images/media/team/badge/vrypqy1473503073.png',
    'Sevilla': 'https://r2.thesportsdb.com/images/media/team/badge/vpsqqx1473502977.png',
    'Real Sociedad': 'https://r2.thesportsdb.com/images/media/team/badge/vptvpr1473502986.png',
    'Valencia': 'https://r2.thesportsdb.com/images/media/team/badge/dm8l6o1655594864.png',
    'Celta Vigo': 'https://r2.thesportsdb.com/images/media/team/badge/xfjtku1690436219.png',
    'Espanyol': 'https://r2.thesportsdb.com/images/media/team/badge/867nzz1681703222.png',
    'Getafe': 'https://r2.thesportsdb.com/images/media/team/badge/eyh2891655594452.png',
    'Alavés': 'https://r2.thesportsdb.com/images/media/team/badge/mfn99h1734673842.png',
    'Rayo Vallecano': 'https://r2.thesportsdb.com/images/media/team/badge/nzhu941655595465.png',
    'Deportivo La Coruña': 'https://www.thesportsdb.com/images/media/team/badge/js3j841783013173.png',
    'Osasuna': 'https://r2.thesportsdb.com/images/media/team/badge/rvspvt1473502960.png',
    'Málaga': 'https://r2.thesportsdb.com/images/media/team/badge/upqyvr1473502952.png',
    'Racing Santander': 'https://r2.thesportsdb.com/images/media/team/badge/97kkiq1536575158.png',
    'Levante': 'https://r2.thesportsdb.com/images/media/team/badge/xwtxsx1473503739.png',
    'Elche': 'https://r2.thesportsdb.com/images/media/team/badge/e4vaw51655594332.png',
    'Inter': 'https://r2.thesportsdb.com/images/media/team/badge/ryhu6d1617113103.png',
    'AC Milan': 'https://r2.thesportsdb.com/images/media/team/badge/wvspur1448806617.png',
    'Juventus': 'https://r2.thesportsdb.com/images/media/team/badge/uxf0gr1742983727.png',
    'Napoli': 'https://r2.thesportsdb.com/images/media/team/badge/l8qyxv1742982541.png',
    'Atalanta': 'https://r2.thesportsdb.com/images/media/team/badge/qix5ku1780561327.png',
    'AS Roma': 'https://r2.thesportsdb.com/images/media/team/badge/jwro2s1760820674.png',
    'Lazio': 'https://r2.thesportsdb.com/images/media/team/badge/rwqyvs1448806608.png',
    'Fiorentina': 'https://r2.thesportsdb.com/images/media/team/badge/hc8nhu1656098030.png',
    'Como': 'https://r2.thesportsdb.com/images/media/team/badge/02x81t1627405841.png',
    'Bologna': 'https://r2.thesportsdb.com/images/media/team/badge/2qi1u31655592366.png',
    'Genoa': 'https://r2.thesportsdb.com/images/media/team/badge/52s8dn1655553600.png',
    'Udinese': 'https://r2.thesportsdb.com/images/media/team/badge/vwvstr1448806811.png',
    'Lecce': 'https://r2.thesportsdb.com/images/media/team/badge/j4vznr1567365249.png',
    'Sassuolo': 'https://r2.thesportsdb.com/images/media/team/badge/xystvp1448806138.png',
    'Torino': 'https://r2.thesportsdb.com/images/media/team/badge/xxprty1448806802.png',
    'Monza': 'https://r2.thesportsdb.com/images/media/team/badge/bxearg1603170113.png',
    'Frosinone': 'https://r2.thesportsdb.com/images/media/team/badge/a7xa151603170120.png',
    'Venezia': 'https://r2.thesportsdb.com/images/media/team/badge/vbiget1781026964.png',
    'Parma': 'https://r2.thesportsdb.com/images/media/team/badge/6yiaxs1627406063.png',
    'Cagliari': 'https://r2.thesportsdb.com/images/media/team/badge/wvsvxt1447534471.png',
    'Galatasaray': 'https://r2.thesportsdb.com/images/media/team/badge/io7jk21767941298.png',
    'Fenerbahçe': 'https://r2.thesportsdb.com/images/media/team/badge/twxxvs1448199691.png',
    'Beşiktaş': 'https://r2.thesportsdb.com/images/media/team/badge/svo05k1776827439.png',
    'Trabzonspor': 'https://r2.thesportsdb.com/images/media/team/badge/96s34o1776827629.png',
    'İstanbul Başakşehir': 'https://r2.thesportsdb.com/images/media/team/badge/895mqt1685993958.png',
    'Samsunspor': 'https://r2.thesportsdb.com/images/media/team/badge/vz05y71679456608.png',
    'Göztepe': 'https://r2.thesportsdb.com/images/media/team/badge/9jwk7o1513952059.png',
    'Kocaelispor': 'https://r2.thesportsdb.com/images/media/team/badge/f6erki1626445224.png',
    'Çaykur Rizespor': 'https://r2.thesportsdb.com/images/media/team/badge/t7senr1657195719.png',
    'Eyüpspor': 'https://r2.thesportsdb.com/images/media/team/badge/7fb0ub1626445710.png',
    'Konyaspor': 'https://r2.thesportsdb.com/images/media/team/badge/rxwptr1448203413.png',
    'Alanyaspor': 'https://r2.thesportsdb.com/images/media/team/badge/9fr3071601667898.png',
    'Gaziantep FK': 'https://r2.thesportsdb.com/images/media/team/badge/54j6ik1579458093.png',
    'Kasımpaşa': 'https://r2.thesportsdb.com/images/media/team/badge/uryxtp1448203236.png',
    'Amed SK': 'https://www.thesportsdb.com/images/media/team/badge/4fqdgh1783788571.png',
    'Erzurumspor FK': 'https://www.thesportsdb.com/images/media/team/badge/7sepx01783701613.png',
    'Gençlerbirliği': 'https://r2.thesportsdb.com/images/media/team/badge/5hnd1c1639569938.png',
    'Çorum FK': 'https://r2.thesportsdb.com/images/media/team/badge/ivoq4l1679510278.png'
  });

  const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));

  function hashSeed(value) {
    let hash = 2166136261;
    for (const char of String(value || 'PPS')) {
      hash ^= char.codePointAt(0);
      hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
  }

  function randomFor(value) {
    let seed = hashSeed(value) || 0x9e3779b9;
    return () => {
      seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
      return (seed >>> 0) / 4294967296;
    };
  }

  function initials(value) {
    return String(value || '').trim().split(/\s+/).filter(Boolean).slice(0, 2)
      .map((part) => part[0]).join('').toUpperCase() || 'FC';
  }

  function crestUrl(name) {
    return CRESTS[String(name || '').trim()] || null;
  }

  function clubCrestHtml(name, options = {}) {
    const safeName = escapeHtml(name || 'Klub');
    const url = crestUrl(name);
    const hue = hashSeed(name) % 360;
    const classes = ['club-crest', options.className || ''].filter(Boolean).join(' ');
    return `<span class="${classes}" style="--crest-hue:${hue}" title="${safeName}" aria-label="Herb: ${safeName}">`
      + `<span class="club-crest-fallback" aria-hidden="true">${escapeHtml(initials(name))}</span>`
      + (url ? `<img src="${escapeHtml(url)}" alt="" loading="eager" decoding="async">` : '')
      + '</span>';
  }

  function faceSvg(seedValue, options = {}) {
    const random = randomFor(seedValue);
    const pick = (array) => array[Math.floor(random() * array.length) % array.length];
    const skin = pick(['#f6d0b1', '#e8b489', '#cf8f63', '#aa6947', '#7a452f', '#4a2b22']);
    const skinShade = pick(['#b96f51', '#9a573e', '#7c4535']);
    const hair = pick(['#171717', '#33231d', '#6a3f24', '#9b6a38', '#d2a75e', '#5d2524']);
    const shirt = options.primary || pick(['#d62f3b', '#174eac', '#16845c', '#f0b429', '#7a3fc5', '#121826']);
    const shirtAlt = options.secondary || '#ffffff';
    const eye = pick(['#25160f', '#27496d', '#41644a', '#5e4634']);
    const hairStyle = Math.floor(random() * 4);
    const beard = random() > .68;
    const freckles = random() > .72;
    const hairPath = [
      '<path d="M17 27c0-14 9-22 23-22 10 0 18 7 19 19-8-6-12-9-22-8-8 0-13 4-20 11Z"/>',
      '<path d="M17 27c0-13 8-22 23-22 12 0 19 8 19 22-5-4-7-11-8-16-7 6-17 8-34 16Z"/>',
      '<path d="M17 25c1-13 8-20 22-20 11 0 18 7 20 18-7-2-10-7-13-12-6 6-16 10-29 14Z"/><circle cx="18" cy="15" r="6"/><circle cx="27" cy="9" r="7"/><circle cx="39" cy="8" r="7"/><circle cx="51" cy="13" r="7"/>',
      '<path d="M17 28c0-16 8-23 23-23 12 0 19 8 19 23l-6-8-5-10-8 9-8-9-7 10-8 8Z"/>'
    ][hairStyle];
    const faceId = `face-${hashSeed(seedValue).toString(36)}`;
    return `<svg class="player-face-svg" viewBox="0 0 80 80" role="img" aria-labelledby="${faceId}" xmlns="http://www.w3.org/2000/svg">`
      + `<title id="${faceId}">${escapeHtml(options.label || 'Portret zawodnika')}</title>`
      + `<circle cx="40" cy="40" r="38" fill="${shirtAlt}" opacity=".22"/>`
      + `<path d="M8 80c2-19 13-29 32-29s30 10 32 29" fill="${shirt}"/>`
      + `<path d="M18 80c2-13 9-21 22-24 13 3 20 11 22 24" fill="${shirt}"/>`
      + `<path d="M31 51v10c5 5 13 5 18 0V51" fill="${skin}"/>`
      + `<ellipse cx="40" cy="31" rx="22" ry="27" fill="${skin}"/>`
      + `<ellipse cx="18" cy="34" rx="4" ry="7" fill="${skin}"/><ellipse cx="62" cy="34" rx="4" ry="7" fill="${skin}"/>`
      + `<g fill="${hair}">${hairPath}</g>`
      + `<path d="M27 29q5-3 10 0M43 29q5-3 10 0" fill="none" stroke="${hair}" stroke-width="2.2" stroke-linecap="round"/>`
      + `<ellipse cx="32" cy="34" rx="2.2" ry="2.6" fill="${eye}"/><ellipse cx="48" cy="34" rx="2.2" ry="2.6" fill="${eye}"/>`
      + `<path d="M40 35l-2 8 4 1" fill="none" stroke="${skinShade}" stroke-width="1.5" stroke-linecap="round"/>`
      + `<path d="M32 48q8 6 16 0" fill="none" stroke="#7e3f3c" stroke-width="2" stroke-linecap="round"/>`
      + (beard ? `<path d="M25 43q3 17 15 18 12-1 15-18-5 12-15 12T25 43Z" fill="${hair}" opacity=".72"/>` : '')
      + (freckles ? '<g fill="#8d5c45" opacity=".55"><circle cx="27" cy="40" r=".8"/><circle cx="30" cy="42" r=".7"/><circle cx="53" cy="40" r=".8"/><circle cx="50" cy="42" r=".7"/></g>' : '')
      + `<path d="M26 60l14 10 14-10" fill="none" stroke="${shirtAlt}" stroke-width="3" opacity=".9"/>`
      + '</svg>';
  }

  function faceHtml(seed, options = {}) {
    const className = ['player-face-avatar', options.className || ''].filter(Boolean).join(' ');
    const title = escapeHtml(options.title || options.label || 'Zawodnik');
    return `<span class="${className}" title="${title}">${faceSvg(seed, options)}</span>`;
  }

  // Uszkodzony zewnętrzny obraz nie zostawia pustego pola — pod nim zawsze jest
  // czytelny, klubowy fallback. Błąd ukrywa wyłącznie warstwę <img>.
  document.addEventListener('error', (event) => {
    if (event.target?.matches?.('.club-crest img')) event.target.hidden = true;
  }, true);

  window.PPS_IDENTITY = Object.freeze({
    version: '1.0.0', CRESTS, hashSeed, crestUrl, clubCrestHtml, faceSvg, faceHtml
  });
})();
