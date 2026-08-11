(() => {
  'use strict';

  const $ = (selector, root = document) => root.querySelector(selector);
  const setupForm = $('#setupForm');
  const setupIntro = $('#setupView .intro');
  const viewIds = [
    'setupView', 'newGameView', 'clubStartView', 'createClubView', 'coopSetupView',
    'onlineCoopView', 'offersView', 'careerView', 'retirementView', 'profile89View'
  ];

  const startRanges = Object.freeze({
    lastPe: { label: 'Ostatni na w-fie', overall: '1 OVR' },
    bclassVeteran: { label: 'B-klasowy wyjadacz', overall: '10–20 OVR' },
    backyard: { label: 'Podwórko', overall: '29–34 OVR' },
    normal: { label: 'Normalny chłop', overall: '39–45 OVR' },
    syrenka: { label: 'Puchar Syrenki', overall: '50–55 OVR' },
    wonderkid: { label: 'Wonderkid', overall: '60–66 OVR' },
    sysio: { label: 'Filip Sysio', overall: '69–75 OVR' }
  });

  function initials(name) {
    return String(name || '').trim().split(/\s+/).filter(Boolean).slice(0, 2)
      .map((part) => part[0]).join('').toUpperCase() || 'PPS';
  }

  function selectedText(id, fallback = '—') {
    const select = document.getElementById(id);
    return select?.selectedOptions?.[0]?.textContent?.trim() || fallback;
  }

  function addFormHeader() {
    if (!setupForm || $('.clean-form-header', setupForm)) return;
    const header = document.createElement('header');
    header.className = 'clean-form-header';
    header.innerHTML = `
      <div><span class="eyebrow">KREATOR ZAWODNIKA</span><h3>Ustaw start kariery</h3></div>
      <strong class="clean-form-step">01 / START</strong>`;
    setupForm.prepend(header);
  }

  function addStartPreview() {
    if (!setupIntro || $('.clean-start-preview', setupIntro)) return;
    const preview = document.createElement('section');
    preview.className = 'clean-start-preview';
    preview.setAttribute('aria-label', 'Podsumowanie ustawień zawodnika');
    preview.setAttribute('aria-live', 'polite');
    preview.innerHTML = `
      <div class="clean-player-line">
        <span class="clean-player-initials clean-preview-face" data-ui="initials">PPS</span>
        <div><span>Twój zawodnik</span><strong data-ui="name">—</strong></div>
      </div>
      <div class="clean-start-facts">
        <div class="clean-start-fact"><span>Punkt startowy</span><strong data-ui="start">—</strong></div>
        <div class="clean-start-fact"><span>Startowy overall</span><strong data-ui="overall">—</strong></div>
        <div class="clean-start-fact"><span>Pozycja</span><strong data-ui="position">—</strong></div>
        <div class="clean-start-fact"><span>Rola</span><strong data-ui="role">—</strong></div>
      </div>`;
    setupIntro.append(preview);
  }

  function improveIntroCopy() {
    const text = $('#setupView .intro > p');
    if (text) text.textContent = 'Wybierz pozycję, punkt startowy i rolę. Startowy OVR losuje oryginalna mechanika PPS.';
  }

  function updateStartPreview() {
    const preview = $('.clean-start-preview');
    if (!preview) return;
    const name = $('#playerName')?.value?.trim() || 'Wpisz imię i nazwisko';
    const start = startRanges[$('#startPoint')?.value] || { label: selectedText('startPoint'), overall: 'wg profilu' };
    const avatar = $('[data-ui="initials"]', preview);
    if (avatar && window.PPS_IDENTITY?.faceSvg) avatar.innerHTML = window.PPS_IDENTITY.faceSvg(name, { label: `Portret: ${name}` });
    else if (avatar) avatar.textContent = initials(name);
    $('[data-ui="name"]', preview).textContent = name;
    $('[data-ui="start"]', preview).textContent = start.label;
    $('[data-ui="overall"]', preview).textContent = start.overall;
    $('[data-ui="position"]', preview).textContent = `${selectedText('position')} • ${selectedText('foot')}`;
    $('[data-ui="role"]', preview).textContent = selectedText('tacticalRole');
  }

  function describeModeButtons() {
    const descriptions = {
      chooseClubModeBtn: 'Wskaż konkretny klub i rozpocznij w jego kadrze.',
      normalModeBtn: 'Oryginalny start PPS z losowymi ofertami.',
      createClubModeBtn: 'Zbuduj własny zespół od najniższego poziomu.',
      coopModeBtn: 'Kilku graczy przy jednym urządzeniu.',
      onlineCoopModeBtn: 'Wspólna sesja przez kod zaproszenia.',
      penaltyPracticeBtn: 'Ćwiczenie rzutów karnych bez wpływu na zapis.',
      keeperPracticeBtn: 'Trening interwencji bramkarza bez kariery.'
    };
    Object.entries(descriptions).forEach(([id, description]) => {
      const button = document.getElementById(id);
      if (button) button.dataset.uiDescription = description;
    });
  }

  function collapseAdvancedOptions() {
    const host = document.getElementById('soloFeaturePanel');
    if (!host || host.closest('.clean-advanced-options')) return;
    const details = document.createElement('details');
    details.className = 'clean-advanced-options';
    const summary = document.createElement('summary');
    summary.innerHTML = '<span>Ustawienia zaawansowane<span class="clean-advanced-caption">Dodatki moda, zapis, role i mechaniki opcjonalne</span></span>';
    host.before(details);
    details.append(summary, host);
  }

  function improveFields() {
    const name = $('#playerName');
    if (name) {
      name.setAttribute('autocomplete', 'name');
      name.setAttribute('spellcheck', 'false');
      name.setAttribute('inputmode', 'text');
      name.setAttribute('placeholder', 'Wpisz własne imię i nazwisko');
    }
  }

  function visibleView() {
    return viewIds.map((id) => document.getElementById(id))
      .find((node) => node && !node.classList.contains('hidden') && !node.hidden) || null;
  }

  function syncVisibleView() {
    const view = visibleView();
    document.body.dataset.uiView = view?.id || 'unknown';
  }

  function observeViews() {
    const observer = new MutationObserver(syncVisibleView);
    viewIds.forEach((id) => {
      const view = document.getElementById(id);
      if (view) observer.observe(view, { attributes: true, attributeFilter: ['class', 'hidden'] });
    });
    syncVisibleView();
  }

  function bindPreview() {
    ['playerName', 'position', 'foot', 'region', 'startPoint', 'difficulty', 'tacticalRole']
      .forEach((id) => {
        const field = document.getElementById(id);
        field?.addEventListener('input', updateStartPreview);
        field?.addEventListener('change', () => window.requestAnimationFrame(updateStartPreview));
      });
    window.requestAnimationFrame(updateStartPreview);
  }

  function renderGameToText() {
    const view = visibleView();
    const mode = view?.id || 'unknown';
    const payload = {
      mode,
      coordinateSystem: 'Interfejs DOM; minigry korzystają z własnych współrzędnych widocznego boiska.',
      setup: mode === 'setupView' ? {
        name: $('#playerName')?.value || '',
        position: $('#position')?.value || null,
        foot: $('#foot')?.value || null,
        region: $('#region')?.value || null,
        startPoint: $('#startPoint')?.value || null,
        startOverall: startRanges[$('#startPoint')?.value]?.overall || null,
        difficulty: $('#difficulty')?.value || null,
        tacticalRole: $('#tacticalRole')?.value || null
      } : null,
      career: mode === 'careerView' ? {
        player: $('#playerNameLabel')?.textContent?.trim() || null,
        overall: Number($('#overallValue')?.textContent) || null,
        age: Number($('#ageValue')?.textContent) || null,
        club: $('#clubValue')?.textContent?.trim() || null,
        season: $('#seasonLabel')?.textContent?.trim() || null,
        event: $('#decisionBox:not(.hidden) #decisionTitle')?.textContent?.trim()
          || $('#eventBox:not(.hidden) h3')?.textContent?.trim() || null,
        primaryAction: $('#playSeasonBtn:not(.hidden)')?.textContent?.trim() || null
      } : null,
      visibleActions: Array.from((view || document).querySelectorAll('button:not(.hidden), a:not(.hidden)'))
        .filter((node) => !node.disabled && node.offsetParent !== null)
        .slice(0, 18)
        .map((node) => node.textContent.trim().replace(/\s+/g, ' '))
    };
    return JSON.stringify(payload);
  }

  function bindFullscreen() {
    document.addEventListener('keydown', (event) => {
      const tag = event.target?.tagName?.toLowerCase();
      if (event.key === 'Escape' && document.fullscreenElement) {
        event.preventDefault();
        document.exitFullscreen?.();
        return;
      }
      if (event.key.toLowerCase() !== 'f' || ['input', 'textarea', 'select'].includes(tag) || event.altKey || event.ctrlKey || event.metaKey) return;
      event.preventDefault();
      if (document.fullscreenElement) document.exitFullscreen?.();
      else document.documentElement.requestFullscreen?.();
    });
  }

  function replayClass(node, className) {
    if (!node || node.classList.contains('hidden')) return;
    node.classList.remove(className);
    window.requestAnimationFrame(() => {
      if (node.isConnected && !node.classList.contains('hidden')) node.classList.add(className);
    });
  }

  function bindUiMotion() {
    const revealSelector = '.decision-box:not(.hidden), .event-box:not(.hidden), .offer-card, .season-dashboard:not(.hidden), .online-lobby-box:not(.hidden)';
    document.querySelectorAll('#newGameView .new-game-mode-btn').forEach((button, index) => {
      button.classList.add('ui-reveal');
      button.style.animationDelay = `${Math.min(index * 45, 270)}ms`;
    });

    const valueIds = new Set(['overallValue', 'ageValue', 'appsStat', 'goalsStat', 'assistsStat', 'minutesStat']);
    const observer = new MutationObserver((records) => {
      const reveal = new Set();
      const values = new Set();
      records.forEach((record) => {
        const target = record.target.nodeType === Node.TEXT_NODE ? record.target.parentElement : record.target;
        if (target?.id && valueIds.has(target.id)) values.add(target);
        if (target?.matches?.(revealSelector)) reveal.add(target);
        target?.querySelectorAll?.(revealSelector).forEach((node) => reveal.add(node));
      });
      reveal.forEach((node) => replayClass(node, 'ui-reveal'));
      values.forEach((node) => replayClass(node, 'ui-value-pop'));
    });
    observer.observe(document.body, { childList: true, characterData: true, subtree: true });
  }

  function improveOnlineEntry() {
    const joinDetails = document.getElementById('onlineJoinDetails');
    const invited = new URLSearchParams(location.search).has('onlineRoom');
    if (joinDetails && invited) joinDetails.open = true;
    const roomCode = document.getElementById('onlineRoomCode');
    roomCode?.addEventListener('input', () => {
      roomCode.value = roomCode.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
    });
  }

  function syncCareerIdentity() {
    const name = $('#playerNameLabel')?.textContent?.trim() || $('#playerName')?.value?.trim() || 'Zawodnik PPS';
    const face = $('#playerFaceAvatar');
    const shirt = $('#shirtNumber')?.textContent?.trim() || '';
    const faceSeed = `${name}|${shirt}`;
    if (face && face.dataset.faceSeed !== faceSeed) {
      face.dataset.faceSeed = faceSeed;
      face.innerHTML = window.PPS_IDENTITY?.faceSvg
        ? window.PPS_IDENTITY.faceSvg(`${name}|${shirt}`, { label: `Portret: ${name}` })
        : `<span>${initials(name)}</span>`;
    }
    const club = $('#clubValue');
    const clubName = club?.textContent?.trim();
    if (club && clubName && !club.querySelector('.club-crest') && window.PPS_IDENTITY?.clubCrestHtml) {
      club.innerHTML = `${window.PPS_IDENTITY.clubCrestHtml(clubName, { className: 'club-crest--card' })}<span>${clubName.replace(/[&<>"']/g, (ch) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]))}</span>`;
    }
  }

  function observeCareerIdentity() {
    const observer = new MutationObserver(() => window.requestAnimationFrame(syncCareerIdentity));
    ['playerNameLabel', 'shirtNumber', 'clubValue'].forEach((id) => {
      const node = document.getElementById(id);
      if (node) observer.observe(node, { childList: true, characterData: true, subtree: true });
    });
    syncCareerIdentity();
  }

  addFormHeader();
  addStartPreview();
  improveIntroCopy();
  describeModeButtons();
  collapseAdvancedOptions();
  improveFields();
  bindPreview();
  observeViews();
  bindFullscreen();
  bindUiMotion();
  improveOnlineEntry();
  observeCareerIdentity();
  window.render_game_to_text = renderGameToText;
  if (typeof window.advanceTime !== 'function') window.advanceTime = () => Promise.resolve();
})();
