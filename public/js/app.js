/**
 * Reel to Recipe — Main Application Controller
 * Manages mobile navigation, state, Share Sheet params, Interactive Cook Mode timers/wake-lock,
 * AI extraction, thumbnails, Crave AI matcher, and custom categories.
 */

import { autoCategorizeRecipe } from './categories.js';
import {
  compressDataUrl,
  detectSource,
  extractRecipe,
  generateRecipeThumbnail,
  matchCravingWithRecipes,
  suggestRecipePairings,
  testGeminiApiKey,
} from './extractor.js';
import { parseBaseServings, parseIngredientLine, scaleAmount } from './scaler.js';
import {
  loadAppData,
  SAMPLE_IMPORTS,
  saveCustomCategories,
  saveRecipes,
  saveSettings,
  saveStash,
} from './storage.js';
import {
  formatCountdown,
  renderActiveSheet,
  renderBottomNav,
  renderCategoriesView,
  renderCookModeOverlay,
  renderCraveView,
  renderExtractionLoader,
  renderFavoritesView,
  renderImportView,
  renderRecipeDetailView,
  renderSourceBadge,
  renderStashView,
  renderTopHeader,
  renderVaultFeedHtml,
  renderVaultView,
} from './ui.js';

const initial = loadAppData();

const state = {
  recipes: initial.recipes,
  customCategories: initial.customCategories,
  stash: initial.stash,
  settings: initial.settings,

  // Navigation
  activeTab: 'vault', // 'vault' | 'categories' | 'import' | 'crave' | 'favorites' | 'stash'
  selectedRecipeId: null,

  // Virtual Fridge & Freezer
  stashFilter: 'all', // 'all' | 'fridge' | 'freezer'
  stashSort: 'priority', // 'priority' | 'newest' | 'servings'
  stashDraft: {
    recipeId: '',
    title: '',
    location: 'freezer',
    servings: 2,
    daysAgo: 0,
    note: '',
  },

  // Vault Filters
  searchQuery: '',
  sourceFilter: 'All',
  activeAutoCat: '',
  activeCustomCatId: '',

  // Import Form
  importUrl: '',
  importCaption: '',
  fromShareSheet: false,
  isExtracting: false,
  extractStatus: '',
  importError: '',

  // Recipe Detail
  targetServings: 2,
  showServingPanel: false,
  showExportMenu: false,
  checkedIngredients: {},
  completedSteps: {},
  deleteConfirmId: null,
  recipePairings: {},
  isPairingsLoading: false,

  // Interactive Cook Mode
  cookMode: {
    active: false,
    stepIndex: 0,
    showIngredients: false,
    wakeLockActive: false,
    timer: null, // { label, total, remaining, running }
  },

  // Crave AI ("I don't know what I feel like")
  craveAnswers: {
    mood: 'Cozy & Warm',
    temperature: 'Either',
    time: 'Any time',
    protein: 'Anything',
    note: '',
  },
  isCraveLoading: false,
  craveResult: null,

  // Bottom Sheets
  activeSheet: null, // 'settings' | 'new-category' | 'assign-categories' | 'photo' | 'edit' | 'log-stash'
  draftApiKey: initial.settings.apiKey || '',
  discoveredModels: [],
  showApiKeyText: false,
  isTestingKey: false,
  keyTestStatus: null,
  newCatName: '',
  newCatEmoji: '🔥',
  isGeneratingPhoto: false,
};

let timerInterval = null;
let wakeLockSentinel = null;

/* ============================================================================
   Helpers: Toast, Chime, Wake Lock, Speech
   ============================================================================ */
function showToast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.add('hidden'), 2600);
}

function playTimerChime() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [880, 1108, 1318].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.14, ctx.currentTime + i * 0.16);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.16 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + i * 0.16);
      osc.stop(ctx.currentTime + i * 0.16 + 0.38);
    });
  } catch {
    // Ignore audio context block
  }
}

async function acquireWakeLock() {
  if (!('wakeLock' in navigator)) return;
  try {
    wakeLockSentinel = await navigator.wakeLock.request('screen');
    state.cookMode.wakeLockActive = true;
    wakeLockSentinel.addEventListener('release', () => {
      state.cookMode.wakeLockActive = false;
    });
  } catch {
    state.cookMode.wakeLockActive = false;
  }
}

async function releaseWakeLock() {
  if (wakeLockSentinel) {
    try {
      await wakeLockSentinel.release();
    } catch {
      // ignore
    }
    wakeLockSentinel = null;
  }
  state.cookMode.wakeLockActive = false;
}

function stopTimerInterval() {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
}

function startCookTimer(seconds, label) {
  stopTimerInterval();
  state.cookMode.timer = { label, total: seconds, remaining: seconds, running: true };
  timerInterval = setInterval(() => {
    const t = state.cookMode.timer;
    if (!t || !t.running) return;
    t.remaining = Math.max(0, t.remaining - 1);
    if (t.remaining === 0) {
      t.running = false;
      stopTimerInterval();
      playTimerChime();
      showToast(`Timer done: ${t.label}!`);
      renderCookLayer();
      return;
    }
    // Zero-flicker in-place timer text update (avoids rebuilding Cook Mode DOM every second!)
    const disp = document.getElementById('cook-timer-display');
    if (disp) {
      disp.textContent = formatCountdown(t.remaining);
    } else {
      renderCookLayer();
    }
  }, 1000);
  renderCookLayer();
}

function getSelectedRecipe() {
  return state.recipes.find((r) => r.id === state.selectedRecipeId) || null;
}

function openRecipe(id, launchCook = false) {
  const found = state.recipes.find((r) => r.id === id);
  if (!found) return;
  state.selectedRecipeId = id;
  state.targetServings = parseBaseServings(found.servings);
  state.showServingPanel = false;
  state.showExportMenu = false;
  state.checkedIngredients = {};
  state.completedSteps = {};
  state.deleteConfirmId = null;
  state.activeSheet = null;
  window.scrollTo({ top: 0, behavior: 'smooth' });
  if (launchCook) {
    enterCookMode();
  } else {
    render();
  }
}

async function enterCookMode() {
  state.cookMode.active = true;
  state.cookMode.stepIndex = 0;
  state.cookMode.showIngredients = false;
  await acquireWakeLock();
  render();
}

async function exitCookMode() {
  state.cookMode.active = false;
  state.cookMode.showIngredients = false;
  stopTimerInterval();
  state.cookMode.timer = null;
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  await releaseWakeLock();
  render();
}

function openSettingsSheet() {
  state.draftApiKey = state.settings.apiKey || '';
  state.keyTestStatus = null;
  state.showApiKeyText = false;
  state.activeSheet = 'settings';
  renderSheetLayer();
}

function openLogStashSheet(recipe = null, defaultServings = 2) {
  state.stashDraft = {
    recipeId: recipe ? recipe.id : '',
    title: recipe ? recipe.title : '',
    location: 'freezer',
    servings: Math.max(1, Math.min(24, defaultServings || 2)),
    daysAgo: 0,
    note: '',
  };
  state.activeSheet = 'log-stash';
  renderSheetLayer();
}

/* ============================================================================
   Render Orchestration
   ============================================================================ */
function syncBodyScrollLock() {
  const locked = Boolean(state.activeSheet || state.cookMode.active || state.isExtracting);
  document.body.classList.toggle('modal-open', locked);
}

function renderLoaderLayer() {
  const root = document.getElementById('loader-root');
  if (!root) return;
  if (state.isExtracting) {
    const statusEl = document.getElementById('extract-loader-status');
    if (statusEl) {
      statusEl.textContent = state.extractStatus || 'Extracting & categorizing with Gemini AI...';
    } else {
      root.innerHTML = renderExtractionLoader(state);
    }
  } else {
    root.innerHTML = '';
  }
  syncBodyScrollLock();
}

function render() {
  const app = document.getElementById('app');
  const selected = getSelectedRecipe();

  if (selected) {
    app.innerHTML = renderRecipeDetailView(state, selected);
  } else {
    let body = '';
    if (state.activeTab === 'vault') body = renderVaultView(state);
    else if (state.activeTab === 'categories') body = renderCategoriesView(state);
    else if (state.activeTab === 'import') body = renderImportView(state);
    else if (state.activeTab === 'crave') body = renderCraveView(state);
    else if (state.activeTab === 'favorites') body = renderFavoritesView(state);
    else if (state.activeTab === 'stash') body = renderStashView(state);

    app.innerHTML = renderTopHeader(state) + body + renderBottomNav(state);
  }

  renderSheetLayer();
  renderCookLayer();
  renderLoaderLayer();
  bindMainEvents();
}

function renderSheetLayer() {
  const root = document.getElementById('sheet-root');
  root.innerHTML = renderActiveSheet(state, getSelectedRecipe());
  syncBodyScrollLock();
  bindSheetEvents();
}

function renderCookLayer() {
  const root = document.getElementById('cook-root');
  root.innerHTML = renderCookModeOverlay(state, getSelectedRecipe());
  syncBodyScrollLock();
  bindCookEvents();
}

/* ============================================================================
   Event Binding — Main App Views
   ============================================================================ */
function bindMainEvents() {
  // Bottom Nav & Header Tab Switches
  document.querySelectorAll('[data-nav]').forEach((btn) => {
    btn.onclick = () => {
      state.activeTab = btn.dataset.nav;
      state.selectedRecipeId = null;
      window.scrollTo({ top: 0, behavior: 'smooth' });
      render();
    };
  });

  const openSettingsBtn = document.getElementById('open-settings-btn');
  if (openSettingsBtn) openSettingsBtn.onclick = openSettingsSheet;

  const bannerKeyBtn = document.getElementById('banner-setup-key');
  if (bannerKeyBtn) bannerKeyBtn.onclick = openSettingsSheet;

  const dismissApiBanner = document.getElementById('dismiss-api-banner');
  if (dismissApiBanner) {
    dismissApiBanner.onclick = () => {
      state.settings.hideApiBanner = true;
      saveSettings(state.settings);
      render();
    };
  }

  // Favorite heart toggle (cards + detail)
  document.querySelectorAll('[data-toggle-fav]').forEach((btn) => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const id = btn.dataset.toggleFav;
      const recipe = state.recipes.find((r) => r.id === id);
      if (!recipe) return;
      recipe.isFavorite = !recipe.isFavorite;
      saveRecipes(state.recipes);
      showToast(recipe.isFavorite ? 'Added to Favorites ❤️' : 'Removed from Favorites');
      render();
    };
  });

  // Open recipe card
  document.querySelectorAll('[data-open-recipe]').forEach((el) => {
    el.onclick = () => openRecipe(el.dataset.openRecipe, false);
  });

  document.querySelectorAll('[data-quick-cook]').forEach((el) => {
    el.onclick = () => openRecipe(el.dataset.quickCook, true);
  });

  // Vault Search (zero-flicker in-place feed update!)
  const bindVaultFeedCardClicks = (container) => {
    container.querySelectorAll('[data-toggle-fav]').forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const id = btn.dataset.toggleFav;
        const recipe = state.recipes.find((r) => r.id === id);
        if (!recipe) return;
        recipe.isFavorite = !recipe.isFavorite;
        saveRecipes(state.recipes);
        showToast(recipe.isFavorite ? 'Added to Favorites ❤️' : 'Removed from Favorites');
        render();
      };
    });
    container.querySelectorAll('[data-open-recipe]').forEach((el) => {
      el.onclick = () => openRecipe(el.dataset.openRecipe, false);
    });
    container.querySelectorAll('[data-nav]').forEach((btn) => {
      btn.onclick = () => {
        state.activeTab = btn.dataset.nav;
        state.selectedRecipeId = null;
        window.scrollTo({ top: 0, behavior: 'smooth' });
        render();
      };
    });
  };

  const searchInput = document.getElementById('vault-search-input');
  const clearSearchBtn = document.getElementById('clear-search-btn');
  if (searchInput) {
    searchInput.oninput = (e) => {
      state.searchQuery = e.target.value;
      if (clearSearchBtn) clearSearchBtn.classList.toggle('hidden', !state.searchQuery);
      const feed = document.getElementById('vault-feed-container');
      if (feed) {
        feed.innerHTML = renderVaultFeedHtml(state);
        bindVaultFeedCardClicks(feed);
      } else {
        render();
      }
    };
  }
  if (clearSearchBtn) {
    clearSearchBtn.onclick = () => {
      state.searchQuery = '';
      if (searchInput) {
        searchInput.value = '';
        searchInput.focus();
      }
      clearSearchBtn.classList.add('hidden');
      const feed = document.getElementById('vault-feed-container');
      if (feed) {
        feed.innerHTML = renderVaultFeedHtml(state);
        bindVaultFeedCardClicks(feed);
      } else {
        render();
      }
    };
  }

  document.querySelectorAll('[data-filter-source]').forEach((btn) => {
    btn.onclick = () => {
      state.sourceFilter = btn.dataset.filterSource;
      render();
    };
  });

  document.querySelectorAll('[data-filter-autocat]').forEach((btn) => {
    btn.onclick = () => {
      const val = btn.dataset.filterAutocat;
      state.activeAutoCat = state.activeAutoCat === val ? '' : val;
      state.activeCustomCatId = '';
      render();
    };
  });

  const clearVaultFilters = document.getElementById('clear-vault-filters');
  if (clearVaultFilters) {
    clearVaultFilters.onclick = () => {
      state.activeAutoCat = '';
      state.activeCustomCatId = '';
      state.sourceFilter = 'All';
      render();
    };
  }

  // Categories Tab
  const openNewCatBtn = document.getElementById('open-new-cat-btn');
  if (openNewCatBtn) {
    openNewCatBtn.onclick = () => {
      state.newCatName = '';
      state.activeSheet = 'new-category';
      renderSheetLayer();
    };
  }
  const openNewCatEmpty = document.getElementById('open-new-cat-empty');
  if (openNewCatEmpty) {
    openNewCatEmpty.onclick = () => {
      state.newCatName = '';
      state.activeSheet = 'new-category';
      renderSheetLayer();
    };
  }

  // Virtual Fridge & Freezer Controls
  const openLogStashBtn = document.getElementById('open-log-stash-btn');
  if (openLogStashBtn) openLogStashBtn.onclick = () => openLogStashSheet();
  const openLogStashEmpty = document.getElementById('open-log-stash-empty');
  if (openLogStashEmpty) openLogStashEmpty.onclick = () => openLogStashSheet();

  document.querySelectorAll('[data-stash-filter]').forEach((btn) => {
    btn.onclick = () => {
      state.stashFilter = btn.dataset.stashFilter;
      render();
    };
  });

  document.querySelectorAll('[data-stash-sort]').forEach((btn) => {
    btn.onclick = () => {
      state.stashSort = btn.dataset.stashSort;
      render();
    };
  });

  document.querySelectorAll('[data-stash-delta]').forEach((btn) => {
    btn.onclick = () => {
      const id = btn.dataset.stashDelta;
      const delta = parseInt(btn.dataset.delta, 10) || 0;
      const item = state.stash.find((s) => s.id === id);
      if (!item) return;
      item.servings = Math.max(0, (item.servings || 0) + delta);
      if (item.servings === 0) {
        state.stash = state.stash.filter((s) => s.id !== id);
        showToast(`Finished last serving of ${item.title}!`);
      } else {
        showToast(delta < 0 ? `Ate 1 serving (${item.servings} left)` : `Updated to ${item.servings} servings`);
      }
      saveStash(state.stash);
      render();
    };
  });

  document.querySelectorAll('[data-stash-move]').forEach((btn) => {
    btn.onclick = () => {
      const id = btn.dataset.stashMove;
      const item = state.stash.find((s) => s.id === id);
      if (!item) return;
      item.location = item.location === 'fridge' ? 'freezer' : 'fridge';
      // Reset timer when moved to fridge to thaw or frozen fresh
      item.storedAt = Date.now();
      saveStash(state.stash);
      showToast(`Moved to ${item.location === 'fridge' ? '🧊 Fridge' : '❄️ Freezer'}!`);
      render();
    };
  });

  document.querySelectorAll('[data-browse-autocat]').forEach((btn) => {
    btn.onclick = () => {
      state.activeAutoCat = btn.dataset.browseAutocat;
      state.activeCustomCatId = '';
      state.sourceFilter = 'All';
      state.activeTab = 'vault';
      render();
    };
  });

  document.querySelectorAll('[data-browse-custom]').forEach((btn) => {
    btn.onclick = () => {
      state.activeCustomCatId = btn.dataset.browseCustom;
      state.activeAutoCat = '';
      state.sourceFilter = 'All';
      state.activeTab = 'vault';
      render();
    };
  });

  document.querySelectorAll('[data-delete-custom-cat]').forEach((btn) => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const id = btn.dataset.deleteCustomCat;
      state.customCategories = state.customCategories.filter((c) => c.id !== id);
      state.recipes.forEach((r) => {
        if (Array.isArray(r.customCategoryIds)) {
          r.customCategoryIds = r.customCategoryIds.filter((cid) => cid !== id);
        }
      });
      saveCustomCategories(state.customCategories);
      saveRecipes(state.recipes);
      showToast('Custom category removed.');
      render();
    };
  });

  // Import Tab
  const pasteClipBtn = document.getElementById('paste-clipboard-btn');
  if (pasteClipBtn) {
    pasteClipBtn.onclick = async () => {
      try {
        const text = (await navigator.clipboard.readText()).trim();
        if (!text) {
          showToast('Clipboard is empty.');
          return;
        }
        const urlMatch = text.match(/https?:\/\/\S+/i);
        if (urlMatch) {
          state.importUrl = urlMatch[0];
          const remainder = text.replace(urlMatch[0], '').trim();
          if (remainder && !state.importCaption) state.importCaption = remainder;
        } else {
          state.importCaption = text;
        }
        state.importError = '';
        showToast('Pasted from clipboard!');
        render();
      } catch {
        showToast('Tap the URL field and press Paste (browser blocked clipboard read).');
      }
    };
  }

  const importUrl = document.getElementById('import-url');
  if (importUrl) {
    importUrl.oninput = (e) => {
      state.importUrl = e.target.value;
      const slot = document.getElementById('import-source-slot');
      if (slot) {
        const d = detectSource(state.importUrl);
        slot.innerHTML = state.importUrl.trim() ? renderSourceBadge(d.platform, d.host) : '';
      }
    };
  }

  const importCaption = document.getElementById('import-caption');
  if (importCaption) {
    importCaption.oninput = (e) => {
      state.importCaption = e.target.value;
    };
  }

  const toggleAutoThumb = document.getElementById('toggle-autogen-thumb');
  if (toggleAutoThumb) {
    toggleAutoThumb.onchange = (e) => {
      state.settings.autoGenerateThumbnail = e.target.checked;
      saveSettings(state.settings);
    };
  }

  document.querySelectorAll('[data-sample-id]').forEach((btn) => {
    btn.onclick = () => {
      const sample = SAMPLE_IMPORTS.find((s) => s.id === btn.dataset.sampleId);
      if (!sample) return;
      state.importUrl = sample.url;
      state.importCaption = sample.caption;
      state.importError = '';
      render();
      showToast('Sample loaded — tap Extract & Save!');
    };
  });

  const importForm = document.getElementById('import-form');
  if (importForm) {
    importForm.onsubmit = async (e) => {
      e.preventDefault();
      state.importError = '';
      const url = state.importUrl.trim();
      const caption = state.importCaption.trim();
      if (!url && !caption) {
        state.importError = 'Paste an Instagram/Facebook Reel URL, online recipe link, or recipe notes.';
        render();
        return;
      }

      state.isExtracting = true;
      state.extractStatus = 'Analyzing link...';
      renderLoaderLayer();

      try {
        const recipe = await extractRecipe({
          url,
          caption,
          apiKey: state.settings.apiKey,
          model: state.settings.model,
          autoGenThumb: state.settings.autoGenerateThumbnail,
          onStatus: (msg) => {
            state.extractStatus = msg;
            renderLoaderLayer();
          },
        });

        const notice = recipe._fallbackNotice;
        delete recipe._fallbackNotice;

        // Deduplicate: if same URL or exact title already exists, update & bump to top of Recently Added
        const normUrl = (recipe.sourceUrl || '').trim().toLowerCase().replace(/\/+$/, '');
        const normTitle = (recipe.title || '').trim().toLowerCase();
        const existingIdx = state.recipes.findIndex((r) => {
          const rUrl = (r.sourceUrl || '').trim().toLowerCase().replace(/\/+$/, '');
          const rTitle = (r.title || '').trim().toLowerCase();
          return (normUrl && rUrl === normUrl) || (normTitle && rTitle === normTitle);
        });

        let savedId = recipe.id;
        let toastMsg = notice || 'Recipe saved & auto-categorized!';
        if (existingIdx !== -1) {
          const prev = state.recipes[existingIdx];
          const updated = {
            ...recipe,
            id: prev.id,
            isFavorite: prev.isFavorite,
            customCategoryIds: prev.customCategoryIds || [],
            createdAt: Date.now(),
          };
          state.recipes.splice(existingIdx, 1);
          state.recipes.unshift(updated);
          savedId = updated.id;
          toastMsg = notice || 'Updated existing recipe & moved to Recently Added!';
        } else {
          state.recipes.unshift(recipe);
        }

        saveRecipes(state.recipes);
        state.importUrl = '';
        state.importCaption = '';
        state.fromShareSheet = false;
        state.isExtracting = false;
        state.extractStatus = '';
        renderLoaderLayer();
        openRecipe(savedId, false);
        showToast(toastMsg);
      } catch (err) {
        state.isExtracting = false;
        state.extractStatus = '';
        state.importError = err.message || 'Could not extract recipe.';
        render();
      }
    };
  }

  // Crave AI Tab ("I don't know what I feel like")
  document.querySelectorAll('[data-crave-field]').forEach((btn) => {
    btn.onclick = () => {
      state.craveAnswers[btn.dataset.craveField] = btn.dataset.craveVal;
      render();
    };
  });

  const craveNote = document.getElementById('crave-note');
  if (craveNote) {
    craveNote.oninput = (e) => {
      state.craveAnswers.note = e.target.value;
    };
  }

  const runCraveBtn = document.getElementById('run-crave-btn');
  if (runCraveBtn) {
    runCraveBtn.onclick = async () => {
      state.isCraveLoading = true;
      render();
      state.craveResult = await matchCravingWithRecipes({
        recipes: state.recipes,
        answers: state.craveAnswers,
        apiKey: state.settings.apiKey,
        model: state.settings.model,
      });
      state.isCraveLoading = false;
      render();
    };
  }

  // Detail View Events
  const backBtn = document.getElementById('detail-back-btn');
  if (backBtn) {
    backBtn.onclick = () => {
      state.selectedRecipeId = null;
      render();
    };
  }

  const launchCookBtn = document.getElementById('launch-cook-mode-btn');
  if (launchCookBtn) launchCookBtn.onclick = () => enterCookMode();

  const stashThisBtn = document.getElementById('stash-this-recipe-btn');
  if (stashThisBtn) {
    stashThisBtn.onclick = () => {
      const r = getSelectedRecipe();
      openLogStashSheet(r, state.targetServings);
    };
  }

  const toggleServingsPanel = document.getElementById('toggle-servings-panel');
  if (toggleServingsPanel) {
    toggleServingsPanel.onclick = () => {
      state.showServingPanel = !state.showServingPanel;
      render();
    };
  }

  const sMinus = document.getElementById('servings-minus');
  if (sMinus) {
    sMinus.onclick = () => {
      state.targetServings = Math.max(1, state.targetServings - 1);
      render();
    };
  }
  const sPlus = document.getElementById('servings-plus');
  if (sPlus) {
    sPlus.onclick = () => {
      state.targetServings = Math.min(24, state.targetServings + 1);
      render();
    };
  }
  const sReset = document.getElementById('servings-reset');
  if (sReset) {
    sReset.onclick = () => {
      const r = getSelectedRecipe();
      if (r) state.targetServings = parseBaseServings(r.servings);
      render();
    };
  }

  document.querySelectorAll('[data-set-servings]').forEach((btn) => {
    btn.onclick = () => {
      state.targetServings = parseInt(btn.dataset.setServings, 10) || 2;
      render();
    };
  });

  document.querySelectorAll('[data-toggle-ing]').forEach((btn) => {
    btn.onclick = () => {
      const i = btn.dataset.toggleIng;
      state.checkedIngredients[i] = !state.checkedIngredients[i];
      render();
    };
  });

  // Export Ingredients Dropdown (Google Keep, Google Tasks, Native Share, Copy)
  const toggleExportBtn = document.getElementById('toggle-export-ing-btn');
  if (toggleExportBtn) {
    toggleExportBtn.onclick = () => {
      state.showExportMenu = !state.showExportMenu;
      render();
    };
  }

  document.querySelectorAll('[data-export-ing]').forEach((btn) => {
    btn.onclick = async () => {
      const recipe = getSelectedRecipe();
      if (!recipe) return;
      const mode = btn.dataset.exportIng;
      const baseServings = parseBaseServings(recipe.servings);
      const factor = baseServings > 0 ? state.targetServings / baseServings : 1;

      const allItems = recipe.ingredients || [];
      const unchecked = allItems.filter((_, i) => !state.checkedIngredients[i]);
      const toExport = unchecked.length > 0 ? unchecked : allItems;

      const lines = toExport.map((ing) => {
        const amt = ing.amount ? scaleAmount(ing.amount, factor) : '';
        return amt ? `${amt} ${ing.item}` : ing.item;
      });
      const header = `${recipe.title} (${state.targetServings} ${state.targetServings === 1 ? 'serving' : 'servings'})`;
      const keepReadyText = lines.join('\n');
      const fullShareText = `${header}\n\n${lines.map((l) => `• ${l}`).join('\n')}`;

      const copyText = async (txt) => {
        try {
          await navigator.clipboard.writeText(txt);
          return true;
        } catch {
          const ta = document.createElement('textarea');
          ta.value = txt;
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          document.body.removeChild(ta);
          return true;
        }
      };

      state.showExportMenu = false;
      render();

      if (mode === 'copy') {
        await copyText(fullShareText);
        showToast(`Copied ${lines.length} ingredients to clipboard!`);
        return;
      }

      if (mode === 'share') {
        if (navigator.share) {
          try {
            await navigator.share({ title: `${recipe.title} — Shopping List`, text: fullShareText });
            showToast('Shared ingredient list!');
            return;
          } catch {
            // User cancelled or unsupported; fall back to clipboard
          }
        }
        await copyText(fullShareText);
        showToast(`Copied ${lines.length} items — paste into your notes/shopping app!`);
        return;
      }

      if (mode === 'keep') {
        await copyText(keepReadyText);
        showToast(`Copied ${lines.length} items — paste into Google Keep checklist!`);
        window.open('https://keep.google.com/#create', '_blank', 'noopener,noreferrer');
        return;
      }

      if (mode === 'tasks') {
        await copyText(keepReadyText);
        showToast(`Copied ${lines.length} items — paste into Google Tasks!`);
        window.open('https://tasks.google.com/embed/?origin=https://calendar.google.com', '_blank', 'noopener,noreferrer');
      }
    };
  });

  document.querySelectorAll('[data-toggle-step]').forEach((btn) => {
    btn.onclick = () => {
      const i = btn.dataset.toggleStep;
      state.completedSteps[i] = !state.completedSteps[i];
      render();
    };
  });

  const openPhotoBtn = document.getElementById('open-photo-sheet-btn');
  if (openPhotoBtn) {
    openPhotoBtn.onclick = () => {
      state.activeSheet = 'photo';
      renderSheetLayer();
    };
  }

  const openEditBtn = document.getElementById('open-edit-sheet-btn');
  if (openEditBtn) {
    openEditBtn.onclick = () => {
      state.activeSheet = 'edit';
      renderSheetLayer();
    };
  }

  const openAssignCatBtn = document.getElementById('open-assign-cat-btn');
  if (openAssignCatBtn) {
    openAssignCatBtn.onclick = () => {
      state.activeSheet = 'assign-categories';
      renderSheetLayer();
    };
  }

  const suggestPairingsBtn = document.getElementById('suggest-pairings-btn');
  if (suggestPairingsBtn) {
    suggestPairingsBtn.onclick = async () => {
      const recipe = getSelectedRecipe();
      if (!recipe) return;
      state.isPairingsLoading = true;
      render();
      const result = await suggestRecipePairings({
        recipe,
        apiKey: state.settings.apiKey,
        model: state.settings.model,
      });
      state.recipePairings[recipe.id] = result;
      state.isPairingsLoading = false;
      render();
    };
  }

  const askDel = document.getElementById('ask-delete-recipe');
  if (askDel) {
    askDel.onclick = () => {
      state.deleteConfirmId = state.selectedRecipeId;
      render();
    };
  }
  const cancelDel = document.getElementById('cancel-delete-recipe');
  if (cancelDel) {
    cancelDel.onclick = () => {
      state.deleteConfirmId = null;
      render();
    };
  }
  const confirmDel = document.getElementById('confirm-delete-recipe');
  if (confirmDel) {
    confirmDel.onclick = () => {
      state.recipes = state.recipes.filter((r) => r.id !== state.selectedRecipeId);
      saveRecipes(state.recipes);
      state.selectedRecipeId = null;
      state.deleteConfirmId = null;
      showToast('Recipe deleted.');
      render();
    };
  }
}

/* ============================================================================
   Event Binding — Interactive Cook Mode
   ============================================================================ */
function bindCookEvents() {
  if (!state.cookMode.active) return;
  const recipe = getSelectedRecipe();
  if (!recipe) return;
  const steps = recipe.steps?.length ? recipe.steps : ['Follow the recipe instructions.'];

  const exitBtn = document.getElementById('exit-cook-mode');
  if (exitBtn) exitBtn.onclick = () => exitCookMode();

  const finishBtn = document.getElementById('cook-finish-btn');
  if (finishBtn) {
    finishBtn.onclick = () => {
      showToast('Bon appétit! Dish completed 🎉');
      exitCookMode();
    };
  }

  const finishStashBtn = document.getElementById('cook-finish-stash-btn');
  if (finishStashBtn) {
    finishStashBtn.onclick = async () => {
      const current = getSelectedRecipe();
      await exitCookMode();
      if (current) openLogStashSheet(current, state.targetServings);
    };
  }

  const prevBtn = document.getElementById('cook-prev-step');
  if (prevBtn) {
    prevBtn.onclick = () => {
      state.cookMode.stepIndex = Math.max(0, state.cookMode.stepIndex - 1);
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
      renderCookLayer();
    };
  }

  const nextBtn = document.getElementById('cook-next-step');
  if (nextBtn) {
    nextBtn.onclick = () => {
      state.completedSteps[state.cookMode.stepIndex] = true;
      state.cookMode.stepIndex = Math.min(steps.length - 1, state.cookMode.stepIndex + 1);
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
      renderCookLayer();
    };
  }

  document.querySelectorAll('[data-cook-goto]').forEach((btn) => {
    btn.onclick = () => {
      state.cookMode.stepIndex = parseInt(btn.dataset.cookGoto, 10) || 0;
      renderCookLayer();
    };
  });

  const readBtn = document.getElementById('cook-read-aloud');
  if (readBtn) {
    readBtn.onclick = () => {
      if (!('speechSynthesis' in window)) {
        showToast('Voice read-aloud is not supported in this browser.');
        return;
      }
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(`Step ${state.cookMode.stepIndex + 1}. ${steps[state.cookMode.stepIndex]}`);
      utter.rate = 0.98;
      window.speechSynthesis.speak(utter);
    };
  }

  document.querySelectorAll('[data-start-timer]').forEach((btn) => {
    btn.onclick = () => {
      const sec = parseInt(btn.dataset.startTimer, 10) || 60;
      const lbl = btn.dataset.timerLabel || 'Kitchen Timer';
      startCookTimer(sec, lbl);
    };
  });

  const tToggle = document.getElementById('cook-timer-toggle');
  if (tToggle) {
    tToggle.onclick = () => {
      if (state.cookMode.timer) {
        state.cookMode.timer.running = !state.cookMode.timer.running;
        renderCookLayer();
      }
    };
  }

  const tAdd1 = document.getElementById('cook-timer-add1');
  if (tAdd1) {
    tAdd1.onclick = () => {
      if (state.cookMode.timer) {
        state.cookMode.timer.remaining += 60;
        renderCookLayer();
      }
    };
  }

  const tClear = document.getElementById('cook-timer-clear');
  if (tClear) {
    tClear.onclick = () => {
      stopTimerInterval();
      state.cookMode.timer = null;
      renderCookLayer();
    };
  }

  const toggleIng = document.getElementById('toggle-cook-ingredients');
  if (toggleIng) {
    toggleIng.onclick = () => {
      state.cookMode.showIngredients = !state.cookMode.showIngredients;
      renderCookLayer();
    };
  }
  const closeIng = document.getElementById('close-cook-ingredients');
  if (closeIng) {
    closeIng.onclick = () => {
      state.cookMode.showIngredients = false;
      renderCookLayer();
    };
  }
  const ingBackdrop = document.getElementById('cook-ing-backdrop');
  if (ingBackdrop) {
    ingBackdrop.onclick = (e) => {
      if (e.target === ingBackdrop) {
        state.cookMode.showIngredients = false;
        renderCookLayer();
      }
    };
  }

  // Allow checking off ingredients right inside Cook Mode drawer
  document.querySelectorAll('#cook-root [data-toggle-ing]').forEach((btn) => {
    btn.onclick = () => {
      const i = btn.dataset.toggleIng;
      state.checkedIngredients[i] = !state.checkedIngredients[i];
      renderCookLayer();
    };
  });
}

/* ============================================================================
   Event Binding — Bottom Sheets
   ============================================================================ */
function bindSheetEvents() {
  if (!state.activeSheet) return;

  document.querySelectorAll('[data-close-sheet]').forEach((el) => {
    el.onclick = (e) => {
      if (el.dataset.closeSheet === 'backdrop' && e.target !== el) return;
      state.activeSheet = null;
      renderSheetLayer();
    };
  });

  // Settings Sheet
  const keyInput = document.getElementById('settings-api-key');
  if (keyInput) {
    keyInput.oninput = (e) => {
      state.draftApiKey = e.target.value;
    };
  }

  const toggleShowKey = document.getElementById('toggle-show-key');
  if (toggleShowKey) {
    toggleShowKey.onclick = () => {
      state.showApiKeyText = !state.showApiKeyText;
      renderSheetLayer();
    };
  }

  const modelSel = document.getElementById('settings-model');
  if (modelSel) {
    modelSel.onchange = (e) => {
      state.settings.model = e.target.value;
    };
  }

  const testBtn = document.getElementById('test-api-key-btn');
  if (testBtn) {
    testBtn.onclick = async () => {
      state.isTestingKey = true;
      state.keyTestStatus = null;
      renderSheetLayer();
      const res = await testGeminiApiKey(state.draftApiKey, state.settings.model || 'auto');
      state.keyTestStatus = res;
      if (Array.isArray(res.models) && res.models.length) {
        state.discoveredModels = res.models;
      }
      state.isTestingKey = false;
      renderSheetLayer();
    };
  }

  const saveSettingsBtn = document.getElementById('save-api-settings-btn');
  if (saveSettingsBtn) {
    saveSettingsBtn.onclick = () => {
      state.settings.apiKey = state.draftApiKey.trim();
      saveSettings(state.settings);
      state.activeSheet = null;
      showToast(state.settings.apiKey ? 'Google AI Studio key saved!' : 'Switched to local mode.');
      render();
    };
  }

  const clearKeyBtn = document.getElementById('clear-api-key-btn');
  if (clearKeyBtn) {
    clearKeyBtn.onclick = () => {
      state.draftApiKey = '';
      state.settings.apiKey = '';
      state.keyTestStatus = null;
      saveSettings(state.settings);
      showToast('API key cleared.');
      render();
    };
  }

  const exportBtn = document.getElementById('export-vault-btn');
  if (exportBtn) {
    exportBtn.onclick = () => {
      const payload = JSON.stringify(
        { recipes: state.recipes, customCategories: state.customCategories, exportedAt: new Date().toISOString() },
        null,
        2
      );
      const blob = new Blob([payload], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'reel-to-recipe-backup.json';
      a.click();
      URL.revokeObjectURL(url);
      showToast('Backup downloaded!');
    };
  }

  const importFile = document.getElementById('import-vault-file');
  if (importFile) {
    importFile.onchange = (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const data = JSON.parse(String(reader.result || '{}'));
          if (Array.isArray(data.recipes)) {
            state.recipes = data.recipes;
            saveRecipes(state.recipes);
          }
          if (Array.isArray(data.customCategories)) {
            state.customCategories = data.customCategories;
            saveCustomCategories(state.customCategories);
          }
          state.activeSheet = null;
          showToast('Backup restored!');
          render();
        } catch {
          showToast('Invalid backup JSON file.');
        }
      };
      reader.readAsText(file);
    };
  }

  // New Custom Category Sheet
  const newCatInput = document.getElementById('new-cat-name');
  if (newCatInput) {
    newCatInput.oninput = (e) => {
      state.newCatName = e.target.value;
    };
  }

  document.querySelectorAll('[data-pick-emoji]').forEach((btn) => {
    btn.onclick = () => {
      state.newCatEmoji = btn.dataset.pickEmoji;
      renderSheetLayer();
    };
  });

  const createCatForm = document.getElementById('create-cat-form');
  if (createCatForm) {
    createCatForm.onsubmit = (e) => {
      e.preventDefault();
      const input = document.getElementById('new-cat-name');
      const name = String(input?.value || state.newCatName || '').trim();
      if (!name) return;
      const newCat = { id: 'cat-' + Date.now(), name, emoji: state.newCatEmoji || '🔥' };
      state.customCategories.push(newCat);
      saveCustomCategories(state.customCategories);
      // If a recipe is currently open, auto-assign to it too
      const selected = getSelectedRecipe();
      if (selected) {
        selected.customCategoryIds = Array.from(new Set([...(selected.customCategoryIds || []), newCat.id]));
        saveRecipes(state.recipes);
      }
      state.newCatName = '';
      state.activeSheet = null;
      showToast(`Created "${name}"!`);
      render();
    };
  }

  // Log Meal Prep to Fridge / Freezer Sheet
  const stashRecipeSelect = document.getElementById('stash-recipe-select');
  if (stashRecipeSelect) {
    stashRecipeSelect.onchange = (e) => {
      const rid = e.target.value;
      state.stashDraft.recipeId = rid;
      const found = state.recipes.find((r) => r.id === rid);
      if (found) {
        state.stashDraft.title = found.title;
        state.stashDraft.servings = parseBaseServings(found.servings);
      }
      renderSheetLayer();
    };
  }

  const stashTitleInput = document.getElementById('stash-title-input');
  if (stashTitleInput) {
    stashTitleInput.oninput = (e) => {
      state.stashDraft.title = e.target.value;
    };
  }

  const stashDaysInput = document.getElementById('stash-days-input');
  if (stashDaysInput) {
    stashDaysInput.oninput = (e) => {
      state.stashDraft.daysAgo = Math.max(0, parseInt(e.target.value, 10) || 0);
    };
  }

  const stashNoteInput = document.getElementById('stash-note-input');
  if (stashNoteInput) {
    stashNoteInput.oninput = (e) => {
      state.stashDraft.note = e.target.value;
    };
  }

  document.querySelectorAll('[data-draft-loc]').forEach((btn) => {
    btn.onclick = () => {
      state.stashDraft.location = btn.dataset.draftLoc;
      renderSheetLayer();
    };
  });

  const draftMinus = document.getElementById('draft-serv-minus');
  if (draftMinus) {
    draftMinus.onclick = () => {
      state.stashDraft.servings = Math.max(1, state.stashDraft.servings - 1);
      renderSheetLayer();
    };
  }
  const draftPlus = document.getElementById('draft-serv-plus');
  if (draftPlus) {
    draftPlus.onclick = () => {
      state.stashDraft.servings = Math.min(24, state.stashDraft.servings + 1);
      renderSheetLayer();
    };
  }

  const logStashForm = document.getElementById('log-stash-form');
  if (logStashForm) {
    logStashForm.onsubmit = (e) => {
      e.preventDefault();
      const title = String(state.stashDraft.title || '').trim();
      if (!title) return;
      const dayMs = 86_400_000;
      const entry = {
        id: 'stash-' + Date.now(),
        recipeId: state.stashDraft.recipeId || '',
        title,
        location: state.stashDraft.location || 'freezer',
        servings: Math.max(1, state.stashDraft.servings || 1),
        storedAt: Date.now() - (state.stashDraft.daysAgo || 0) * dayMs,
        note: String(state.stashDraft.note || '').trim(),
      };
      state.stash.unshift(entry);
      saveStash(state.stash);
      state.activeSheet = null;
      showToast(`Saved ${entry.servings} servings to ${entry.location === 'fridge' ? 'Fridge 🧊' : 'Freezer ❄️'}!`);
      render();
    };
  }

  // Assign Custom Categories Sheet
  document.querySelectorAll('[data-toggle-recipe-cat]').forEach((btn) => {
    btn.onclick = () => {
      const recipe = getSelectedRecipe();
      if (!recipe) return;
      const cid = btn.dataset.toggleRecipeCat;
      const list = new Set(recipe.customCategoryIds || []);
      if (list.has(cid)) list.delete(cid);
      else list.add(cid);
      recipe.customCategoryIds = Array.from(list);
      saveRecipes(state.recipes);
      render();
    };
  });

  const openNewCatFromAssign = document.getElementById('open-new-cat-from-assign');
  if (openNewCatFromAssign) {
    openNewCatFromAssign.onclick = () => {
      state.activeSheet = 'new-category';
      renderSheetLayer();
    };
  }

  // Photo Manager Sheet
  const genAiPhotoBtn = document.getElementById('generate-ai-photo-btn');
  if (genAiPhotoBtn) {
    genAiPhotoBtn.onclick = async () => {
      const recipe = getSelectedRecipe();
      if (!recipe) return;
      if (!state.settings.apiKey?.trim()) {
        openSettingsSheet();
        showToast('Enter your Google AI Studio API key to generate AI dish photos.');
        return;
      }
      state.isGeneratingPhoto = true;
      renderSheetLayer();
      const imgData = await generateRecipeThumbnail({
        title: recipe.title,
        ingredients: recipe.ingredients,
        imagePrompt: recipe.imagePrompt || '',
        apiKey: state.settings.apiKey,
      });
      state.isGeneratingPhoto = false;
      if (imgData) {
        recipe.thumbnailUrl = imgData;
        recipe.thumbnailSource = 'ai';
        saveRecipes(state.recipes);
        showToast('Fresh AI dish photo created! ✨');
        render();
      } else {
        showToast('Could not generate photo — check your API key or image quota.');
        renderSheetLayer();
      }
    };
  }

  const uploadPhoto = document.getElementById('upload-recipe-photo');
  if (uploadPhoto) {
    uploadPhoto.onchange = (e) => {
      const file = e.target.files?.[0];
      const recipe = getSelectedRecipe();
      if (!file || !recipe) return;
      const reader = new FileReader();
      reader.onload = async () => {
        const compressed = await compressDataUrl(String(reader.result || ''), 640, 0.78);
        recipe.thumbnailUrl = compressed;
        recipe.thumbnailSource = 'upload';
        saveRecipes(state.recipes);
        state.activeSheet = null;
        showToast('Recipe photo updated!');
        render();
      };
      reader.readAsDataURL(file);
    };
  }

  const photoUrlForm = document.getElementById('photo-url-form');
  if (photoUrlForm) {
    photoUrlForm.onsubmit = (e) => {
      e.preventDefault();
      const recipe = getSelectedRecipe();
      const val = document.getElementById('custom-photo-url')?.value.trim();
      if (!recipe || !val) return;
      recipe.thumbnailUrl = val;
      recipe.thumbnailSource = 'custom-url';
      saveRecipes(state.recipes);
      state.activeSheet = null;
      showToast('Photo URL saved!');
      render();
    };
  }

  // Edit Recipe Sheet
  const editForm = document.getElementById('edit-recipe-form');
  if (editForm) {
    editForm.onsubmit = (e) => {
      e.preventDefault();
      const recipe = getSelectedRecipe();
      if (!recipe) return;
      const fd = new FormData(editForm);
      recipe.title = String(fd.get('title') || '').trim() || recipe.title;
      recipe.prepTime = String(fd.get('prepTime') || '').trim();
      recipe.cookTime = String(fd.get('cookTime') || '').trim();
      recipe.servings = String(fd.get('servings') || '2').trim();
      recipe.ingredients = String(fd.get('ingredients') || '')
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .map(parseIngredientLine);
      recipe.steps = String(fd.get('steps') || '')
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
      recipe.tips = String(fd.get('tips') || '').trim();
      recipe.categories = autoCategorizeRecipe({
        title: recipe.title,
        ingredients: recipe.ingredients,
        steps: recipe.steps,
        tags: recipe.tags,
      });
      saveRecipes(state.recipes);
      state.targetServings = parseBaseServings(recipe.servings);
      state.activeSheet = null;
      showToast('Recipe updated!');
      render();
    };
  }
}

/* ============================================================================
   Elastic Overscroll Bounce (transforms ONLY <main>, keeping header & bottom nav rock-solid!)
   ============================================================================ */
function setupOverscrollBounce() {
  let touchStartY = 0;
  let pullOffset = 0;
  let wheelOffset = 0;
  let wheelReleaseTimer = null;

  const getTarget = () => document.querySelector('#app > main');
  const isLocked = () => document.body.classList.contains('modal-open');
  const atTop = () => window.scrollY <= 1;
  const atBottom = () => window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;

  const applyOffset = (px) => {
    const target = getTarget();
    if (!target) return;
    target.classList.remove('overscroll-spring');
    target.style.transform = px === 0 ? '' : `translate3d(0, ${px.toFixed(1)}px, 0)`;
  };

  const springBack = () => {
    const target = getTarget();
    pullOffset = 0;
    wheelOffset = 0;
    if (!target) return;
    target.classList.add('overscroll-spring');
    target.style.transform = 'translate3d(0, 0, 0)';
    setTimeout(() => {
      if (pullOffset === 0 && wheelOffset === 0 && target) {
        target.classList.remove('overscroll-spring');
        target.style.transform = '';
      }
    }, 450);
  };

  // Mobile touch rubber-band at top and bottom edges
  window.addEventListener(
    'touchstart',
    (e) => {
      if (isLocked() || e.touches.length !== 1) return;
      touchStartY = e.touches[0].clientY;
      pullOffset = 0;
    },
    { passive: true }
  );

  window.addEventListener(
    'touchmove',
    (e) => {
      if (isLocked() || e.touches.length !== 1) return;
      const dy = e.touches[0].clientY - touchStartY;
      if (dy > 4 && atTop()) {
        pullOffset = Math.min(44, Math.pow(dy - 4, 0.72));
        applyOffset(pullOffset);
      } else if (dy < -4 && atBottom()) {
        pullOffset = -Math.min(44, Math.pow(-dy - 4, 0.72));
        applyOffset(pullOffset);
      } else if (pullOffset !== 0) {
        pullOffset = 0;
        applyOffset(0);
      }
    },
    { passive: true }
  );

  window.addEventListener(
    'touchend',
    () => {
      if (pullOffset !== 0) springBack();
    },
    { passive: true }
  );

  // Desktop trackpad / mouse wheel elastic bounce at top and bottom edges
  window.addEventListener(
    'wheel',
    (e) => {
      if (isLocked()) return;
      const dy = e.deltaY;
      if (dy < 0 && atTop()) {
        wheelOffset = Math.min(32, wheelOffset + Math.min(10, -dy * 0.22));
        applyOffset(wheelOffset);
      } else if (dy > 0 && atBottom()) {
        wheelOffset = Math.max(-32, wheelOffset - Math.min(10, dy * 0.22));
        applyOffset(wheelOffset);
      } else if (wheelOffset !== 0) {
        springBack();
        return;
      } else {
        return;
      }

      clearTimeout(wheelReleaseTimer);
      wheelReleaseTimer = setTimeout(springBack, 120);
    },
    { passive: true }
  );
}

/* ============================================================================
   Boot & Web Share Target Handling
   ============================================================================ */
function bootApp() {
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  try {
    const params = new URLSearchParams(window.location.search);
    const sharedUrl = params.get('url');
    const sharedText = params.get('text');
    const sharedTitle = params.get('title');

    // Many mobile apps put the URL inside `text` when sharing
    let extractedUrl = sharedUrl || '';
    let extraText = sharedText || '';
    if (!extractedUrl && extraText) {
      const m = extraText.match(/https?:\/\/\S+/i);
      if (m) extractedUrl = m[0];
    }

    if (extractedUrl || extraText || sharedTitle) {
      state.importUrl = extractedUrl;
      state.importCaption = [sharedTitle, extraText.replace(extractedUrl, '').trim()].filter(Boolean).join('\n');
      state.fromShareSheet = true;
      state.activeTab = 'import';
      // Clean query params so refreshing doesn't re-trigger the import
      if (window.history?.replaceState) {
        window.history.replaceState({}, document.title, window.location.pathname);
      }
    }
  } catch {
    // Ignore param parse errors
  }

  render();
  setupOverscrollBounce();

  // Dismiss R2R -> Reel2Recipe spring splash screen smoothly after animation completes (or on tap)
  const splash = document.getElementById('splash-screen');
  if (splash) {
    const dismissSplash = () => {
      if (splash.classList.contains('exit')) return;
      splash.classList.add('exit');
      setTimeout(() => splash.remove(), 450);
    };
    splash.addEventListener('click', dismissSplash, { once: true });
    setTimeout(dismissSplash, 1650);
  }
}

if (document.readyState === 'loading') {
  window.addEventListener('DOMContentLoaded', bootApp);
} else {
  bootApp();
}
