/**
 * DOM controller for the BEAUTY RACING menu, race HUD, minimap and overlays.
 * Keeps per-frame writes cheap by caching text values and throttling lists.
 */

const $ = (id) => document.getElementById(id);

const fmtInt = (n) => {
  const value = Math.round(Number(n) || 0);
  return value.toLocaleString('en-US');
};

const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

const fmtTime = (sec) => {
  const total = Math.max(0, Number(sec) || 0);
  const m = Math.floor(total / 60);
  const s = Math.floor(total % 60);
  const t = Math.floor((total % 1) * 10);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${t}`;
};

function setText(el, key, value, cache) {
  if (!el) return;
  if (cache[key] === value) return;
  cache[key] = value;
  el.textContent = value;
}

function setWidth(el, key, pct, cache) {
  if (!el) return;
  const value = `${Math.max(0, Math.min(100, pct)).toFixed(1)}%`;
  if (cache[key] === value) return;
  cache[key] = value;
  el.style.width = value;
}

function difficultyPips(level) {
  let html = '';
  for (let i = 1; i <= 4; i += 1) {
    html += `<i class="${i <= level ? 'on' : ''}"></i>`;
  }
  return html;
}

function bikeStat(label, value, accent) {
  const pct = Math.max(8, Math.min(100, Math.round(value)));
  return `<span class="bike-stat">${label}<i style="--v:${pct}%"></i></span>`;
}

function vehicleCardHtml(vehicle, selected, garage = false) {
  const speed = (vehicle.maxSpeed * 3.6 / 250) * 100;
  const ram = (vehicle.ram / 3.2) * 100;
  const health = ((vehicle.maxHealth || 100) / 360) * 100;
  const kindLabel = vehicle.kind === 'car' ? '汽车' : '摩托';
  return `
    <button type="button" class="bike-card vehicle-card ${garage ? 'garage-vehicle' : ''} ${selected ? 'is-selected' : ''}"
      data-vehicle-id="${esc(vehicle.id)}" style="--bike-accent:${esc(vehicle.color)}">
      <span class="bike-swatch"></span>
      <span class="vehicle-info">
        <span class="bike-name-row">
          <b>${esc(vehicle.name)}</b>
          <span>${esc(vehicle.tag)}</span>
          <em class="vehicle-kind">${kindLabel} · ${vehicle.bombs} 炸</em>
        </span>
        <p>${esc(vehicle.desc)}</p>
      </span>
      <span class="bike-stats">
        ${bikeStat('极速', speed, vehicle.color)}
        ${bikeStat('撞击', ram, vehicle.color)}
        ${bikeStat('耐久', health, vehicle.color)}
      </span>
    </button>
  `;
}

/**
 * @param {object} options
 */
export function createHudController(options = {}) {
  const cb = {
    onStartRace: options.onStartRace || (() => {}),
    onSelectTrack: options.onSelectTrack || (() => {}),
    onSelectVehicle: options.onSelectVehicle || (() => {}),
    onBomb: options.onBomb || (() => {}),
    onOpenGarage: options.onOpenGarage || (() => {}),
    onGarageClose: options.onGarageClose || (() => {}),
    onGarageSelect: options.onGarageSelect || (() => {}),
    onCycleCamera: options.onCycleCamera || (() => {}),
    onCameraPreset: options.onCameraPreset || (() => {}),
    onCameraChange: options.onCameraChange || (() => {}),
    onPause: options.onPause || (() => {}),
    onResume: options.onResume || (() => {}),
    onRestart: options.onRestart || (() => {}),
    onQuit: options.onQuit || (() => {}),
    onNextTrack: options.onNextTrack || (() => {}),
    onReplay: options.onReplay || (() => {}),
    onResultsMenu: options.onResultsMenu || (() => {}),
    onToggleSound: options.onToggleSound || (() => {}),
    onRage: options.onRage || (() => {}),
  };

  const el = {
    menu: $('screen-menu'),
    hud: $('hud'),
    pause: $('screen-pause'),
    results: $('screen-results'),
    help: $('screen-help'),
    garage: $('screen-garage'),
    trackList: $('track-list'),
    bikeList: $('bike-list'),
    start: $('btn-start-race'),
    menuCash: $('menu-cash'),
    menuSound: $('btn-menu-sound'),
    menuHelp: $('btn-menu-help'),
    selectedTrackName: $('selected-track-name'),
    selectedTrackBest: $('selected-track-best'),
    lap: $('hud-lap'),
    timer: $('hud-timer'),
    progress: $('hud-progress-fill'),
    progressDots: $('hud-progress-dots'),
    position: $('hud-position'),
    racerCount: $('hud-racer-count'),
    score: $('hud-score'),
    combo: $('hud-combo'),
    comboFill: $('hud-combo-fill'),
    kos: $('hud-kos'),
    peds: $('hud-peds'),
    bombs: $('hud-bombs'),
    bombFill: $('hud-bomb-fill'),
    bombValue: $('hud-bomb-value'),
    bombBtn: $('btn-touch-bomb'),
    bombCount: $('touch-bomb-count'),
    vehicleName: $('hud-vehicle'),
    vehicleSpeed: $('hud-vehicle-speed'),
    healthRow: document.querySelector('.bar-health'),
    healthFill: $('hud-health-fill'),
    healthValue: $('hud-health-value'),
    nitroFill: $('hud-nitro-fill'),
    rageFill: $('hud-rage-fill'),
    rageValue: $('hud-rage-value'),
    rageBtn: $('btn-rage'),
    touchRage: $('btn-touch-rage'),
    speed: $('hud-speed'),
    gear: $('hud-gear'),
    boost: $('hud-boost'),
    lb: $('hud-lb'),
    feed: $('hud-feed'),
    minimap: $('hud-minimap'),
    alert: $('hud-alert'),
    comboPop: $('combo-pop'),
    flash: $('hit-flash'),
    countdown: $('countdown'),
    countdownNumber: $('countdown-number'),
    countdownHint: $('countdown-hint'),
    pauseBtn: $('btn-pause'),
    garageBtn: $('btn-hud-garage'),
    cameraBtn: $('btn-hud-camera'),
    garageGrid: $('garage-vehicle-grid'),
    garageDesc: $('garage-desc'),
    garageHint: $('garage-hint'),
    resultsKicker: $('results-kicker'),
    resultsGrade: $('results-grade'),
    resultsTitle: $('results-title'),
    resultsSub: $('results-sub'),
    resultsScore: $('results-score'),
    resultsCombat: $('results-combat'),
    resultsPosBonus: $('results-posbonus'),
    resultsTimeBonus: $('results-timebonus'),
    resultsBombHits: $('results-bombhits'),
    resultsKos: $('results-kos'),
    resultsPeds: $('results-peds'),
    resultsTraffic: $('results-traffic'),
    resultsBombKos: $('results-bombkos'),
    resultsBoostPads: $('results-boostpads'),
    resultsDamage: $('results-damage'),
    resultsCombo: $('results-combo'),
    resultsTop: $('results-top'),
    resultsBestLap: $('results-bestlap'),
    resultsLaps: $('results-laps'),
    resultsCash: $('results-cash'),
    resultsBreakdown: $('results-breakdown'),
    resultsBestLabel: $('results-best-label'),
    resultsNewBest: $('results-newbest'),
    nextTrack: $('btn-next-track'),
  };

  const cache = {};
  let alertTimer = 0;
  let comboTimer = 0;
  let flashTimer = 0;
  let countdownKey = '';
  let lastLbHtml = '';
  let lastFeedKey = '';
  let lastLbAt = 0;
  let lastFeedAt = 0;
  let lastMapAt = 0;
  let selectedTrackId = '';
  let selectedVehicleId = '';
  let garageSelectedId = '';
  let garageInRace = false;
  let cameraSettings = { preset: 'chase_far', distance: 0.9, height: 0.95, fov: 0 };
  let muted = false;

  const touch = {
    boost: false,
    joyX: 0,
    joyY: 0,
    joyActive: false,
  };

  const bindVehicleCards = (container, handler) => {
    container.querySelectorAll('[data-vehicle-id]').forEach((node) => {
      node.addEventListener('click', () => {
        const id = node.getAttribute('data-vehicle-id');
        container.querySelectorAll('[data-vehicle-id]').forEach((n) => {
          n.classList.toggle('is-selected', n === node);
        });
        handler(id);
      });
    });
  };

  const renderMenu = ({ tracks = [], vehicles = [], careerCash = 0, bests = {}, currentTrackId = '', currentVehicleId = '' }) => {
    selectedTrackId = currentTrackId || (tracks[0] && tracks[0].id) || '';
    selectedVehicleId = currentVehicleId || (vehicles[0] && vehicles[0].id) || '';
    el.menuCash.textContent = `¥${fmtInt(careerCash)}`;

    el.trackList.innerHTML = tracks.map((track, index) => {
      const best = bests[track.id];
      const bestText = best && best.score ? `${fmtInt(best.score)} 分` : '暂无纪录';
      return `
        <button type="button" class="track-card ${track.id === selectedTrackId ? 'is-selected' : ''}"
          data-track-id="${esc(track.id)}" style="--accent:${esc(track.accent)}">
          <div class="track-card-top">
            <span class="track-index">TRACK ${String(index + 1).padStart(2, '0')}</span>
            <span class="track-badge">${esc(track.badge)}</span>
          </div>
          <div>
            <h3>${esc(track.name)}</h3>
            <span class="en">${esc(track.en)}</span>
          </div>
          <p>${esc(track.desc)}</p>
          <div class="track-meta">
            <span class="difficulty" title="难度">${difficultyPips(track.difficulty)}</span>
            <span>${track.laps} 圈 · ${track.width}m 宽 · ${Math.round((track.timeLimit || 240) / 60 * 10) / 10} 分钟</span>
            <span class="track-best" data-best-track="${esc(track.id)}">${bestText}</span>
          </div>
        </button>
      `;
    }).join('');

    el.bikeList.innerHTML = vehicles
      .map((vehicle) => vehicleCardHtml(vehicle, vehicle.id === selectedVehicleId, false))
      .join('');

    el.trackList.querySelectorAll('[data-track-id]').forEach((node) => {
      node.addEventListener('click', () => {
        const id = node.getAttribute('data-track-id');
        selectedTrackId = id;
        el.trackList.querySelectorAll('.track-card').forEach((n) => {
          n.classList.toggle('is-selected', n === node);
        });
        cb.onSelectTrack(id);
      });
    });
    bindVehicleCards(el.bikeList, (id) => {
      selectedVehicleId = id;
      cb.onSelectVehicle(id);
    });

    updateMenuSelection({ trackId: selectedTrackId, vehicleId: selectedVehicleId, bests, tracks });
    requestAnimationFrame(() => {
      const selected = el.trackList.querySelector('.track-card.is-selected');
      if (selected && el.trackList.scrollWidth > el.trackList.clientWidth + 4) {
        el.trackList.scrollLeft = Math.max(0, selected.offsetLeft - 12);
      }
    });
  };

  const updateMenuSelection = ({ trackId, vehicleId, bests = {}, tracks = [] } = {}) => {
    if (trackId) {
      selectedTrackId = trackId;
      el.trackList.querySelectorAll('.track-card').forEach((n) => {
        n.classList.toggle('is-selected', n.getAttribute('data-track-id') === trackId);
      });
    }
    if (vehicleId) {
      selectedVehicleId = vehicleId;
      el.bikeList.querySelectorAll('[data-vehicle-id]').forEach((n) => {
        n.classList.toggle('is-selected', n.getAttribute('data-vehicle-id') === vehicleId);
      });
    }
    const track = tracks.find((t) => t.id === selectedTrackId);
    if (track) {
      setText(el.selectedTrackName, 'selectedTrackName', track.name, cache);
      const best = bests[selectedTrackId];
      setText(
        el.selectedTrackBest,
        'selectedTrackBest',
        best && best.score ? `${fmtInt(best.score)} 分` : '—',
        cache,
      );
    }
    el.trackList.querySelectorAll('[data-best-track]').forEach((node) => {
      const id = node.getAttribute('data-best-track');
      const best = bests[id];
      node.textContent = best && best.score ? `${fmtInt(best.score)} 分` : '暂无纪录';
    });
  };

  // ---------------------------------------------------------------------
  // Garage & camera
  // ---------------------------------------------------------------------
  const renderGarage = ({ vehicles = [], selectedId = '', inRace = false } = {}) => {
    garageSelectedId = selectedId || (vehicles[0] && vehicles[0].id) || '';
    garageInRace = Boolean(inRace);
    if (el.garageDesc) {
      el.garageDesc.textContent = inRace
        ? '点击载具立即换上。耐久按比例保留，换车后有 1.6 秒无敌。'
        : '赛前选择载具；汽车质量更大，能直接碾压摩托。';
    }
    if (el.garageHint) {
      el.garageHint.textContent = inRace
        ? '比赛已暂停 · 点击载具换车 · 完成后继续'
        : '点击载具选择 · 开始比赛时生效';
    }
    el.garageGrid.innerHTML = vehicles
      .map((vehicle) => vehicleCardHtml(vehicle, vehicle.id === garageSelectedId, true))
      .join('');
    bindVehicleCards(el.garageGrid, (id) => {
      garageSelectedId = id;
      cb.onGarageSelect(id);
    });
  };

  const updateGarageSelection = (id) => {
    garageSelectedId = id;
    el.garageGrid.querySelectorAll('[data-vehicle-id]').forEach((n) => {
      n.classList.toggle('is-selected', n.getAttribute('data-vehicle-id') === id);
    });
  };

  const showGarage = (payload = {}) => {
    renderGarage(payload);
    el.pause.hidden = true;
    el.garage.hidden = false;
  };

  const hideGarage = () => {
    el.garage.hidden = true;
  };

  const isGarageOpen = () => !el.garage.hidden;

  const renderCamera = (settings = {}) => {
    cameraSettings = {
      preset: settings.preset || cameraSettings.preset || 'chase_far',
      distance: Number.isFinite(settings.distance) ? settings.distance : cameraSettings.distance,
      height: Number.isFinite(settings.height) ? settings.height : cameraSettings.height,
      fov: Number.isFinite(settings.fov) ? settings.fov : cameraSettings.fov,
    };
    document.querySelectorAll('[data-camera-preset], [data-camera-quick]').forEach((node) => {
      const key = node.getAttribute('data-camera-preset') || node.getAttribute('data-camera-quick');
      node.classList.toggle('is-selected', key === cameraSettings.preset);
    });
    const dist = $('cam-distance');
    const height = $('cam-height');
    const fov = $('cam-fov');
    if (dist) dist.value = String(cameraSettings.distance);
    if (height) height.value = String(cameraSettings.height);
    if (fov) fov.value = String(cameraSettings.fov);
  };

  const readCameraInputs = () => ({
    preset: cameraSettings.preset,
    distance: Number($('cam-distance')?.value || cameraSettings.distance),
    height: Number($('cam-height')?.value || cameraSettings.height),
    fov: Number($('cam-fov')?.value || cameraSettings.fov),
  });

  document.querySelectorAll('[data-camera-preset]').forEach((node) => {
    node.addEventListener('click', () => {
      const preset = node.getAttribute('data-camera-preset');
      cameraSettings.preset = preset;
      renderCamera(cameraSettings);
      cb.onCameraPreset(preset);
    });
  });
  document.querySelectorAll('[data-camera-quick]').forEach((node) => {
    node.addEventListener('click', () => {
      const preset = node.getAttribute('data-camera-quick');
      cameraSettings.preset = preset;
      renderCamera(cameraSettings);
      cb.onCameraPreset(preset);
    });
  });
  for (const id of ['cam-distance', 'cam-height', 'cam-fov']) {
    const node = $(id);
    if (node) node.addEventListener('input', () => cb.onCameraChange(readCameraInputs()));
  }

  const setStartBusy = (busy, label = '载入赛道…') => {
    if (!el.start) return;
    el.start.disabled = Boolean(busy);
    const main = el.start.querySelector('.btn-start-main');
    if (main) {
      if (busy) {
        if (!main.dataset.defaultText) main.dataset.defaultText = main.textContent;
        main.textContent = label;
      } else if (main.dataset.defaultText) {
        main.textContent = main.dataset.defaultText;
      }
    }
  };

  const setMuted = (value) => {
    muted = Boolean(value);
    if (el.menuSound) el.menuSound.textContent = muted ? '🔇' : '🔊';
  };

  // ---------------------------------------------------------------------
  // Screen switching
  // ---------------------------------------------------------------------
  const showMenu = () => {
    el.menu.hidden = false;
    el.hud.hidden = true;
    el.pause.hidden = true;
    el.results.hidden = true;
    el.help.hidden = true;
    el.garage.hidden = true;
    hideCountdown();
    hideAlert();
  };

  const showRace = () => {
    el.menu.hidden = true;
    el.hud.hidden = false;
    el.pause.hidden = true;
    el.results.hidden = true;
    el.help.hidden = true;
    el.garage.hidden = true;
    cache.lb = '';
    lastLbHtml = '';
  };

  const showPause = () => {
    el.pause.hidden = false;
  };
  const hidePause = () => {
    el.pause.hidden = true;
  };
  const showHelp = () => {
    el.help.hidden = false;
  };
  const hideHelp = () => {
    el.help.hidden = true;
  };

  const showResults = (data = {}) => {
    el.results.hidden = false;
    el.pause.hidden = true;
    el.garage.hidden = true;
    const position = data.position || 1;
    const grade = data.grade || 'C';
    el.resultsGrade.textContent = grade;
    el.resultsGrade.className = `results-grade grade-${String(grade).toLowerCase()}`;
    if (data.allClear) {
      el.resultsKicker.textContent = 'ALL CLEAR';
      el.resultsTitle.textContent = '全场清空！';
    } else if (data.timedOut) {
      el.resultsKicker.textContent = 'TIME UP';
      el.resultsTitle.textContent = `时间到 · 第 ${position} 名`;
    } else if (position === 1) {
      el.resultsKicker.textContent = 'CHAMPION';
      el.resultsTitle.textContent = '冠军！全场最狠！';
    } else {
      el.resultsKicker.textContent = 'RACE COMPLETE';
      el.resultsTitle.textContent = `第 ${position} 名冲线`;
    }
    el.resultsSub.textContent = `${data.trackName || ''} · ${fmtTime(data.time)} · ${data.completedLaps || 0}/${data.laps || 0} 圈 · ${data.racerCount || 7} 位车手`;
    el.resultsScore.textContent = fmtInt(data.score);
    el.resultsCombat.textContent = fmtInt(data.combatScore);
    el.resultsPosBonus.textContent = fmtInt(data.positionBonus);
    el.resultsTimeBonus.textContent = fmtInt(data.timeBonus);
    el.resultsBombHits.textContent = String(data.bombHits || 0);
    el.resultsKos.textContent = String(data.kos || 0);
    el.resultsPeds.textContent = String(data.peds || 0);
    el.resultsTraffic.textContent = String(data.traffic || 0);
    el.resultsBombKos.textContent = String(data.bombKos || 0);
    el.resultsBoostPads.textContent = String(data.boostPads || 0);
    el.resultsDamage.textContent = String(data.damageDealt || 0);
    el.resultsCombo.textContent = `x${(Number(data.bestCombo) || 1).toFixed(1)}`;
    el.resultsTop.textContent = `${fmtInt(data.topSpeed)} km/h`;
    el.resultsBestLap.textContent = data.bestLap ? fmtTime(data.bestLap) : '—';
    el.resultsLaps.textContent = `${data.completedLaps || 0}/${data.laps || 0}`;
    el.resultsCash.textContent = `¥${fmtInt(data.cash)}`;
    if (el.resultsBreakdown) {
      el.resultsBreakdown.textContent = [
        `名次 +${fmtInt(data.positionBonus)}`,
        `时间 +${fmtInt(data.timeBonus)}`,
        `清场 +${fmtInt(data.allClearBonus)}`,
        `无伤 +${fmtInt(data.noWipeoutBonus)}`,
        `完美起步 +${fmtInt(data.perfectStartBonus)}`,
      ].join(' · ');
    }
    el.resultsBestLabel.textContent = data.best
      ? `本赛道最佳：${fmtInt(data.best.score)} 分 · ${fmtTime(data.best.time)}`
      : '本赛道最佳：—';
    el.resultsNewBest.hidden = !data.isNewBest;
    if (data.hasNext) {
      el.nextTrack.hidden = false;
      el.nextTrack.textContent = data.nextTrackName ? `下一条：${data.nextTrackName}` : '下一条赛道';
    } else {
      el.nextTrack.hidden = true;
    }
  };

  const hideResults = () => {
    el.results.hidden = true;
  };

  // ---------------------------------------------------------------------
  // Countdown / alert / feedback
  // ---------------------------------------------------------------------
  const setCountdown = (value, hint = '') => {
    if (value === null || value === undefined) {
      hideCountdown();
      return;
    }
    const key = `${value}|${hint}`;
    if (key === countdownKey) return;
    countdownKey = key;
    el.countdown.classList.add('is-visible');
    el.countdown.classList.remove('pulse');
    el.countdownNumber.textContent = String(value);
    el.countdownNumber.classList.toggle('is-go', value === '开打!' || value === 'GO!');
    el.countdownHint.textContent = hint;
    // Restart the pop animation.
    void el.countdown.offsetWidth;
    el.countdown.classList.add('pulse');
  };

  const hideCountdown = () => {
    countdownKey = '';
    el.countdown.classList.remove('is-visible', 'pulse');
  };

  const hideAlert = () => {
    el.alert.hidden = true;
  };

  const showAlert = (text, tone = 'warn', duration = 2200) => {
    const clean = String(text || '').trim();
    if (!clean) return;
    el.alert.textContent = clean;
    el.alert.className = `hud-alert tone-${tone}`;
    el.alert.hidden = false;
    if (alertTimer) window.clearTimeout(alertTimer);
    alertTimer = window.setTimeout(() => {
      el.alert.hidden = true;
      alertTimer = 0;
    }, Math.max(700, duration));
  };

  const popCombo = (text) => {
    el.comboPop.textContent = text;
    el.comboPop.classList.remove('show');
    void el.comboPop.offsetWidth;
    el.comboPop.classList.add('show');
    if (comboTimer) window.clearTimeout(comboTimer);
    comboTimer = window.setTimeout(() => {
      el.comboPop.classList.remove('show');
      comboTimer = 0;
    }, 620);
  };

  const hitFlash = () => {
    el.flash.classList.remove('flash');
    void el.flash.offsetWidth;
    el.flash.classList.add('flash');
    if (flashTimer) window.clearTimeout(flashTimer);
    flashTimer = window.setTimeout(() => {
      el.flash.classList.remove('flash');
      flashTimer = 0;
    }, 360);
  };

  // ---------------------------------------------------------------------
  // HUD rendering
  // ---------------------------------------------------------------------
  const render = (snap, opts = {}) => {
    if (!snap || el.hud.hidden) return;
    const p = snap.player;
    const now = performance.now();

    setText(el.lap, 'lap', `${snap.lap}/${snap.totalLaps}`, cache);
    setText(el.timer, 'timer', fmtTime(snap.raceTime), cache);
    setText(el.position, 'position', `P${snap.position}`, cache);
    setText(el.racerCount, 'racerCount', `/ ${snap.racerCount}`, cache);
    setText(el.score, 'score', fmtInt(snap.score), cache);
    setText(el.combo, 'combo', `x${snap.comboMult.toFixed(1)}`, cache);
    setText(el.kos, 'kos', String(snap.kos), cache);
    setText(el.peds, 'peds', String(snap.peds), cache);
    setText(el.bombs, 'bombs', `${p.bombs}/${p.maxBombs}`, cache);
    setText(el.bombValue, 'bombValue', `${p.bombs}/${p.maxBombs}`, cache);
    setText(el.bombCount, 'bombCount', String(p.bombs), cache);
    setText(el.vehicleName, 'vehicleName', p.vehicleName || '', cache);
    setText(el.vehicleSpeed, 'vehicleSpeed', p.kind === 'car' ? '汽车' : '摩托', cache);
    setText(el.speed, 'speed', String(Math.round(p.speedKmh)), cache);
    setText(el.gear, 'gear', p.gear, cache);
    setText(el.healthValue, 'healthValue', String(Math.round(p.health)), cache);
    setText(el.rageValue, 'rageValue', `${Math.round(p.rage)}%`, cache);

    const healthPct = Math.max(0, Math.min(100, (p.health / p.maxHealth) * 100));
    setWidth(el.healthFill, 'health', healthPct, cache);
    if (el.healthRow) {
      const low = healthPct < 32;
      if (cache.healthLow !== low) {
        cache.healthLow = low;
        el.healthRow.classList.toggle('is-low', low);
      }
    }
    setWidth(el.nitroFill, 'nitro', p.nitro, cache);
    setWidth(el.rageFill, 'rage', p.rage, cache);
    setWidth(el.bombFill, 'bombFill', p.maxBombs > 0 ? (p.bombs / p.maxBombs) * 100 : 0, cache);
    setWidth(el.comboFill, 'comboFill', (snap.comboTimer / 5.6) * 100, cache);
    setWidth(el.progress, 'progress', (opts.progressRatio || 0) * 100, cache);

    if (el.bombBtn) {
      const empty = p.bombs <= 0;
      if (cache.bombEmpty !== empty) {
        cache.bombEmpty = empty;
        el.bombBtn.classList.toggle('is-empty', empty);
      }
    }

    const boostOn = p.boosting || p.rageActive;
    if (cache.boostOn !== boostOn) {
      cache.boostOn = boostOn;
      el.boost.classList.toggle('is-on', boostOn);
    }

    if (el.rageBtn || el.touchRage) {
      const ready = p.rage >= 100 && !p.rageActive;
      const active = p.rageActive;
      if (cache.rageState !== `${ready}|${active}`) {
        cache.rageState = `${ready}|${active}`;
        for (const btn of [el.rageBtn, el.touchRage]) {
          if (!btn) continue;
          btn.classList.toggle('is-ready', ready);
          btn.classList.toggle('is-active', active);
          const label = btn.querySelector('.rage-btn-label');
          if (label) {
            label.textContent = btn === el.touchRage
              ? (active ? '狂怒' : '狂暴')
              : (active ? '狂暴中' : '狂暴');
          }
        }
      }
    }

    // Leaderboard (throttled).
    if (now - lastLbAt > 360) {
      lastLbAt = now;
      const html = snap.leaderboard.map((r) => {
        const hp = Math.max(0, Math.min(100, (r.health / Math.max(1, r.maxHealth)) * 100));
        return `<div class="lb-row ${r.isPlayer ? 'is-player' : ''} ${r.ko ? 'is-ko' : ''}">
          <span class="lb-pos">${r.position}</span>
          <span class="lb-name">${esc(r.name)}${r.finished ? ' 🏁' : ''}</span>
          <span class="lb-bar"><i style="width:${hp.toFixed(0)}%"></i></span>
        </div>`;
      }).join('');
      if (html !== lastLbHtml) {
        lastLbHtml = html;
        el.lb.innerHTML = html;
      }
    }

    // Feed (throttled).
    if (now - lastFeedAt > 180) {
      lastFeedAt = now;
      const key = snap.feed.map((f) => f.id).join(',');
      if (key !== lastFeedKey) {
        lastFeedKey = key;
        el.feed.innerHTML = snap.feed.map((f) => `<div class="feed-row tone-${esc(f.tone)}">
          <span>${esc(f.text)}</span>${f.points ? `<b>+${fmtInt(f.points)}</b>` : ''}
        </div>`).join('');
      }
    }

    if (now - lastMapAt > 90) {
      lastMapAt = now;
      drawMinimap(opts.path, snap, opts.racers, opts.traffic);
    }
  };

  const setProgressDots = (laps) => {
    const count = Math.max(0, Math.min(8, Math.round(Number(laps) || 0)));
    if (cache.progressDots === count) return;
    cache.progressDots = count;
    let html = '';
    for (let i = 0; i < count; i += 1) html += '<i></i>';
    el.progressDots.innerHTML = html;
  };

  const drawMinimap = (path, snap, racers, traffic) => {
    const canvas = el.minimap;
    if (!canvas || !path) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Faint grid.
    ctx.strokeStyle = 'rgba(255,255,255,0.045)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i += 1) {
      const v = (i / 4) * w;
      ctx.beginPath();
      ctx.moveTo(v, 0);
      ctx.lineTo(v, h);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, v);
      ctx.lineTo(w, v);
      ctx.stroke();
    }

    const points = path.minimapPoints(w, h, 18);
    if (!points.length) return;

    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i += 1) ctx.lineTo(points[i].x, points[i].y);
    ctx.closePath();
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 12;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,107,44,0.7)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Boost pads.
    if (traffic) {
      for (let i = 0; i < traffic.length; i += 1) {
        const t = traffic[i];
        const q = path.worldToMinimap(t.x, t.z, w, h, 18);
        ctx.fillStyle = 'rgba(148,163,184,0.55)';
        ctx.beginPath();
        ctx.arc(q.x, q.y, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Rivals.
    if (racers) {
      for (let i = 0; i < racers.length; i += 1) {
        const r = racers[i];
        const q = path.worldToMinimap(r.x, r.z, w, h, 18);
        ctx.fillStyle = r.ko ? 'rgba(120,120,130,0.5)' : (r.color || '#f43f5e');
        ctx.beginPath();
        ctx.arc(q.x, q.y, r.ko ? 2.2 : 3.2, 0, Math.PI * 2);
        ctx.fill();
        if (r.ko) {
          ctx.strokeStyle = 'rgba(255,255,255,0.35)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(q.x - 3, q.y - 3);
          ctx.lineTo(q.x + 3, q.y + 3);
          ctx.moveTo(q.x + 3, q.y - 3);
          ctx.lineTo(q.x - 3, q.y + 3);
          ctx.stroke();
        }
      }
    }

    // Player arrow.
    const pp = snap.player;
    const q = path.worldToMinimap(pp.x, pp.z, w, h, 18);
    const fx = Math.sin(pp.yaw);
    const fz = Math.cos(pp.yaw);
    const rx = -fz;
    const rz = fx;
    const size = 7;
    ctx.fillStyle = '#ff6b2c';
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(q.x + fx * size, q.y + fz * size);
    ctx.lineTo(q.x - fx * size * 0.7 + rx * size * 0.75, q.y - fz * size * 0.7 + rz * size * 0.75);
    ctx.lineTo(q.x - fx * size * 0.7 - rx * size * 0.75, q.y - fz * size * 0.7 - rz * size * 0.75);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Start marker.
    const startPoint = points[0];
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(startPoint.x, startPoint.y, 3, 0, Math.PI * 2);
    ctx.fill();
  };

  // ---------------------------------------------------------------------
  // Touch controls
  // ---------------------------------------------------------------------
  const bindHold = (node, key) => {
    if (!node) return;
    const press = (e) => {
      e.preventDefault();
      touch[key] = true;
      node.classList.add('is-down');
      if (node.setPointerCapture && e.pointerId !== undefined) {
        try { node.setPointerCapture(e.pointerId); } catch (_) {}
      }
    };
    const release = (e) => {
      if (e && e.cancelable) e.preventDefault();
      touch[key] = false;
      node.classList.remove('is-down');
    };
    node.addEventListener('pointerdown', press);
    node.addEventListener('pointerup', release);
    node.addEventListener('pointercancel', release);
    node.addEventListener('pointerleave', release);
    node.addEventListener('contextmenu', (e) => e.preventDefault());
  };

  bindHold($('btn-touch-boost'), 'boost');

  // One thumb-stick: horizontal = steering, up = throttle, down = brake.
  const joystick = $('touch-joystick');
  const joystickBase = joystick ? joystick.querySelector('.touch-joystick-base') : null;
  const joystickKnob = $('touch-joystick-knob');
  let joystickPointer = null;
  const resetJoystick = () => {
    joystickPointer = null;
    touch.joyX = 0;
    touch.joyY = 0;
    touch.joyActive = false;
    if (joystickKnob) joystickKnob.style.transform = 'translate(0px, 0px)';
    joystick?.classList.remove('is-active');
  };
  const updateJoystick = (event) => {
    if (!joystick) return;
    const rect = (joystickBase || joystick).getBoundingClientRect();
    const radius = Math.max(24, rect.width * 0.3);
    let dx = (event.clientX - (rect.left + rect.width / 2)) / radius;
    let dy = (event.clientY - (rect.top + rect.height / 2)) / radius;
    const length = Math.hypot(dx, dy);
    if (length > 1) {
      dx /= length;
      dy /= length;
    }
    touch.joyX = dx;
    touch.joyY = dy;
    touch.joyActive = true;
    if (joystickKnob) {
      const travel = radius * 0.72;
      joystickKnob.style.transform = `translate(${dx * travel}px, ${dy * travel}px)`;
    }
    joystick.classList.add('is-active');
  };
  if (joystick) {
    joystick.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      joystickPointer = event.pointerId;
      if (joystick.setPointerCapture) {
        try { joystick.setPointerCapture(event.pointerId); } catch (_) {}
      }
      updateJoystick(event);
    });
    joystick.addEventListener('pointermove', (event) => {
      if (joystickPointer !== event.pointerId) return;
      event.preventDefault();
      updateJoystick(event);
    });
    const release = (event) => {
      if (joystickPointer !== null && event.pointerId !== joystickPointer) return;
      resetJoystick();
    };
    joystick.addEventListener('pointerup', release);
    joystick.addEventListener('pointercancel', release);
    joystick.addEventListener('lostpointercapture', release);
    joystick.addEventListener('contextmenu', (event) => event.preventDefault());
  }

  if (el.bombBtn) {
    el.bombBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      el.bombBtn.classList.add('is-down');
      cb.onBomb('auto');
      window.setTimeout(() => el.bombBtn.classList.remove('is-down'), 160);
    });
  }

  el.rageBtn?.addEventListener('click', () => cb.onRage());
  el.touchRage?.addEventListener('click', () => cb.onRage());
  el.pauseBtn?.addEventListener('click', () => cb.onPause());
  el.garageBtn?.addEventListener('click', () => cb.onOpenGarage());
  el.cameraBtn?.addEventListener('click', () => cb.onCycleCamera());

  $('btn-resume')?.addEventListener('click', () => cb.onResume());
  $('btn-pause-garage')?.addEventListener('click', () => cb.onOpenGarage());
  $('btn-garage-close')?.addEventListener('click', () => cb.onGarageClose());
  $('btn-garage-done')?.addEventListener('click', () => cb.onGarageClose());
  $('btn-restart')?.addEventListener('click', () => cb.onRestart());
  $('btn-quit')?.addEventListener('click', () => cb.onQuit());
  $('btn-replay')?.addEventListener('click', () => cb.onReplay());
  $('btn-results-menu')?.addEventListener('click', () => cb.onResultsMenu());
  el.nextTrack?.addEventListener('click', () => cb.onNextTrack());
  el.menuSound?.addEventListener('click', () => cb.onToggleSound());
  el.menuHelp?.addEventListener('click', () => showHelp());
  $('btn-help-close')?.addEventListener('click', () => hideHelp());
  el.start?.addEventListener('click', () => cb.onStartRace());

  const deadZone = (value, zone) => {
    const abs = Math.abs(value);
    if (abs <= zone) return 0;
    const sign = value < 0 ? -1 : 1;
    return sign * Math.min(1, (abs - zone) / (1 - zone));
  };

  const TOUCH_STEER_LIMIT = 0.65;
  const getTouchInput = () => {
    // Screen-left maps to the same sign as A/ArrowLeft; cap the stick
    // authority so a full push is a controllable turn, not a snap.
    const steerAxis = -touch.joyX;
    const steer = Math.pow(Math.abs(steerAxis), 1.2) * Math.sign(steerAxis || 1) * TOUCH_STEER_LIMIT;
    const drive = -touch.joyY;
    const throttle = drive > 0.07 ? deadZone(drive, 0.07) : 0;
    const brake = drive < -0.07 ? deadZone(-drive, 0.07) : 0;
    return {
      steer: deadZone(steer, 0.05),
      throttle,
      brake,
      boost: touch.boost,
    };
  };

  const clearTouch = () => {
    touch.boost = false;
    resetJoystick();
    document.querySelectorAll('.touch-btn.is-down').forEach((n) => n.classList.remove('is-down'));
  };

  const dispose = () => {
    if (alertTimer) window.clearTimeout(alertTimer);
    if (comboTimer) window.clearTimeout(comboTimer);
    if (flashTimer) window.clearTimeout(flashTimer);
    clearTouch();
  };

  return {
    renderMenu,
    updateMenuSelection,
    setStartBusy,
    showMenu,
    showRace,
    showPause,
    hidePause,
    showGarage,
    hideGarage,
    updateGarageSelection,
    isGarageOpen,
    renderGarage,
    renderCamera,
    showResults,
    hideResults,
    showHelp,
    hideHelp,
    setCountdown,
    hideCountdown,
    showAlert,
    hideAlert,
    popCombo,
    hitFlash,
    setMuted,
    setProgressDots,
    render,
    getTouchInput,
    clearTouch,
    dispose,
    isMuted: () => muted,
  };
}
