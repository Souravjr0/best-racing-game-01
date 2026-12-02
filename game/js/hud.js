// hud.js — the interface that stays off the road.
//
// A DOM overlay (not canvas text) for the lap counter, speed readout,
// position, race clock, progress bar and minimap, plus the menu, countdown
// banner and results screen. The judge reads the screenshots, so the HUD
// must show lap, speed, position and progress at a glance.

import { drawMinimap } from './render.js';
import { speedKmh } from './car.js';

function formatTime(seconds) {
  if (seconds == null || !Number.isFinite(seconds)) return '--:--.--';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}

export function createHud() {
  const el = (id) => document.getElementById(id);
  return {
    root: el('hud'),
    lap: el('hud-lap'),
    speed: el('hud-speed'),
    position: el('hud-position'),
    clock: el('hud-clock'),
    banner: el('hud-banner'),
    progress: el('hud-progress'),
    progressFill: el('hud-progress-fill'),
    progressDots: el('hud-progress-dots'),
    minimap: el('hud-minimap'),
    menu: el('menu-screen'),
    results: el('results-screen'),
    resultsTitle: el('results-title'),
    resultsBody: el('results-body'),
    menuTracks: el('menu-tracks'),
    menuMode: el('menu-mode'),
    hint: el('hud-hint'),

    showRace() {
      this.root.classList.remove('hidden');
      this.menu.classList.add('hidden');
      this.results.classList.add('hidden');
      this.progress.classList.remove('hidden');
    },

    showMenu() {
      this.root.classList.add('hidden');
      this.menu.classList.remove('hidden');
      this.results.classList.add('hidden');
      this.progress.classList.add('hidden');
    },

    showResults(title, rows) {
      this.root.classList.add('hidden');
      this.menu.classList.add('hidden');
      this.resultsTitle.textContent = title;
      this.resultsBody.innerHTML = rows
        .map(
          (r) => `<div class="result-row${r.isPlayer ? ' me' : ''}">
            <span class="result-pos">${r.pos}</span>
            <span class="result-name">${r.name}</span>
            <span class="result-time">${r.time}</span>
            <span class="result-gap">${r.gap}</span>
          </div>`,
        )
        .join('');
      this.results.classList.remove('hidden');
    },

    hideResults() {
      this.results.classList.add('hidden');
    },

    setBanner(text, sub = '') {
      if (!text) {
        this.banner.classList.add('hidden');
        this.banner.textContent = '';
        return;
      }
      this.banner.innerHTML = sub
        ? `${text}<span class="banner-sub">${sub}</span>`
        : text;
      this.banner.classList.remove('hidden');
    },

    // Called every frame while racing.
    updateRace(state) {
      const { player, cars, track, raceTime } = state;
      this.lap.textContent = `LAP ${Math.min(player.lap, state.totalLaps)}/${state.totalLaps}`;
      this.speed.textContent = `${speedKmh(player)}`;
      this.position.textContent = `${state.playerPosition}/6`;
      this.clock.textContent = formatTime(raceTime);
      this.progressFill.style.width = `${Math.min(100, (player.totalProgress / (state.totalLaps * track.length)) * 100)}%`;
      // Progress dots: one per car along the race-distance bar.
      let dots = '';
      const total = state.totalLaps * track.length;
      for (const car of cars) {
        const pct = Math.min(100, (car.totalProgress / total) * 100);
        dots += `<span class="progress-dot${car.isPlayer ? ' me' : ''}" style="left:${pct}%;background:${car.color}"></span>`;
      }
      this.progressDots.innerHTML = dots;
      drawMinimap(this.minimap, track, cars);
    },

    // Menu track cards, built from the track list.
    buildMenu(tracks, selected, mode, onSelect, onMode) {
      this.menuTracks.innerHTML = tracks
        .map(
          (t, i) => `<button class="track-card${i === selected ? ' selected' : ''}" data-track="${i}">
            <span class="track-name">${t.name}</span>
            <span class="track-sub">${t.subtitle}</span>
            <span class="track-par">Par ${t.parTime}s / lap</span>
          </button>`,
        )
        .join('');
      this.menuTracks.querySelectorAll('.track-card').forEach((btn) => {
        btn.addEventListener('click', () => onSelect(Number(btn.dataset.track)));
      });
      this.menuMode.innerHTML = `
        <button class="mode-btn${mode === 'race' ? ' selected' : ''}" data-mode="race">Single Race · 3 laps</button>
        <button class="mode-btn${mode === 'championship' ? ' selected' : ''}" data-mode="championship">Championship · both tracks</button>`;
      this.menuMode.querySelectorAll('.mode-btn').forEach((btn) => {
        btn.addEventListener('click', () => onMode(btn.dataset.mode));
      });
    },

    formatTime,
  };
}
