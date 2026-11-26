// Binary Prop Firm - Quotex Trade Synchronizer Content Script v1.2.0
// Enhanced: Mobile & Desktop DOM Parser, UTC+0 Timezone Engine, Demo/Live Auto-Guard, 7-Layer ID Verification
(function () {
  const EXTENSION_VERSION = '1.2.0';
  let config = {
    traderId: '',
    serverUrl: 'https://binarypropfirm.com',
    autoSync: true,
    brokerTzOffsetMin: null, // in minutes, e.g. -360 for UTC-6, +360 for UTC+6
    brokerTzStr: 'UTC'
  };

  const syncedTicketsCache = new Set();
  let isSyncing = false;
  let heartbeatTimer = null;
  let tzScanTimer = null;

  // Quotex Account Verification State
  let detectedQuotexAccountId = null;
  let currentRegisteredBrokerAccountId = '';
  let isAccountIdMismatch = false;
  let lastIdScanTime = 0;

  // 1. Load config from chrome.storage.local
  function loadConfig(cb) {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      chrome.storage.local.get([
        'traderId',
        'serverUrl',
        'autoSync',
        'syncedCache',
        'quotex_broker_tz_offset_min',
        'quotex_broker_tz_str',
        'quotex_registered_broker_id',
        'quotex_detected_account_id'
      ], (res) => {
        if (res.traderId) config.traderId = res.traderId;
        if (res.serverUrl) config.serverUrl = res.serverUrl;
        if (res.autoSync !== undefined) config.autoSync = res.autoSync;
        if (typeof res.quotex_broker_tz_offset_min === 'number') {
          config.brokerTzOffsetMin = res.quotex_broker_tz_offset_min;
        }
        if (res.quotex_broker_tz_str) {
          config.brokerTzStr = res.quotex_broker_tz_str;
        }
        if (res.quotex_registered_broker_id) {
          currentRegisteredBrokerAccountId = res.quotex_registered_broker_id;
        }
        const isSettingsPageInit = window.location.pathname.includes('/settings');
        const isForceRescanInit = window.location.search.includes('force_rescan') || window.location.search.includes('clear_id');
        if (res.quotex_detected_account_id && !isSettingsPageInit && !isForceRescanInit) {
          detectedQuotexAccountId = res.quotex_detected_account_id;
        }
        if (Array.isArray(res.syncedCache)) {
          res.syncedCache.forEach(id => syncedTicketsCache.add(id));
        }
        if (cb) cb();
      });
    } else if (cb) {
      cb();
    }
  }

  function saveSyncedCache() {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      const arr = Array.from(syncedTicketsCache).slice(-600);
      chrome.storage.local.set({ syncedCache: arr });
    }
  }

  function saveBrokerTz(offsetMin, tzStr) {
    config.brokerTzOffsetMin = offsetMin;
    config.brokerTzStr = tzStr;
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      chrome.storage.local.set({
        quotex_broker_tz_offset_min: offsetMin,
        quotex_broker_tz_str: tzStr
      });
    }
    updateWidgetStatus();
  }

  // 2. Universal Broker Timezone Auto-Detection Engine (Supports UTC+0 / bare UTC & signed offsets)
  function parseUtcOffsetString(str) {
    if (!str) return null;
    const text = String(str);
    // 1. Matches signed offsets: UTC-6, UTC+00:00, UTC+0, UTC+5:30, GMT-6, UTC+6.5, UTC+04:00
    const m = text.match(/(?:UTC|GMT)\s*([+-])\s*(\d{1,2})(?::(\d{2})|\.(\d+))?/i);
    if (m) {
      const sign = m[1] === '-' ? -1 : 1;
      const hours = parseInt(m[2], 10);
      let minutes = 0;
      if (m[3]) {
        minutes = parseInt(m[3], 10);
      } else if (m[4]) {
        minutes = Math.round(parseFloat('0.' + m[4]) * 60);
      }
      return sign * (hours * 60 + minutes);
    }
    // 2. Matches explicit zero-offset labels in Quotex UI: "(UTC)", "(GMT)", "UTC 0", "12:34:56 UTC", "Timezone: UTC"
    if (
      /\(\s*(?:UTC|GMT)\s*\)/i.test(text) ||
      /\b(?:UTC|GMT)\s+0(?::00)?\b/i.test(text) ||
      /\b\d{1,2}:\d{2}(?::\d{2})?\s*(?:UTC|GMT)(?!\s*[+-])\b/i.test(text) ||
      /(?:time\s*zone|timezone)\s*[:\n\r]+\s*(?:UTC|GMT)(?!\s*[+-])\b/i.test(text) ||
      /^\s*(?:UTC|GMT)\s*$/i.test(text)
    ) {
      return 0;
    }
    return null;
  }

  function getOffsetMinutesFromIana(tzName) {
    try {
      const now = new Date();
      const invDate = new Date(now.toLocaleString('en-US', { timeZone: tzName }));
      return Math.round((invDate.getTime() - now.getTime()) / 60000);
    } catch (e) {
      return null;
    }
  }

  function formatTzBadge(offsetMin, rawMatchText) {
    if (offsetMin === 0) return 'UTC';
    if (rawMatchText) {
      const m = String(rawMatchText).match(/(?:UTC|GMT)\s*[+-]\s*\d{1,2}(?::\d{2})?/i);
      if (m) return m[0].toUpperCase().replace(/\s+/g, '');
    }
    const sign = offsetMin >= 0 ? '+' : '-';
    const absMin = Math.abs(offsetMin);
    const hrs = Math.floor(absMin / 60);
    const rem = absMin % 60;
    return rem > 0 ? `UTC${sign}${hrs}:${String(rem).padStart(2, '0')}` : `UTC${sign}${hrs}`;
  }

  function scanQuotexBrokerTimezone(rootDoc) {
    const doc = rootDoc || document;
    try {
      // Method A: Check header, clock, settings select, or top-bar elements (excluding our own widget!)
      const targetEls = doc.querySelectorAll('header, .header, .top-bar, select, [class*="header"], [class*="time"], [class*="clock"], [class*="profile"], [class*="timezone"]');
      for (const el of targetEls) {
        if (el.closest && el.closest('#bpf-sync-widget-root')) continue;
        let text = '';
        if (el.tagName === 'SELECT' && el.selectedIndex >= 0 && el.options[el.selectedIndex]) {
          text = el.options[el.selectedIndex].text || el.value || '';
        } else {
          text = el.innerText || '';
        }
        const offsetMin = parseUtcOffsetString(text);
        if (offsetMin !== null) {
          saveBrokerTz(offsetMin, formatTzBadge(offsetMin, text));
          return offsetMin;
        }
      }

      // Method B: Check Quotex LocalStorage preferences
      try {
        const keys = ['time_zone', 'timezone', 'settings', 'user_settings', 'profile', 'app_state'];
        for (const k of keys) {
          const val = localStorage.getItem(k);
          if (!val) continue;
          const offsetMin = parseUtcOffsetString(val);
          if (offsetMin !== null) {
            saveBrokerTz(offsetMin, formatTzBadge(offsetMin, val));
            return offsetMin;
          }
          const ianaMatch = val.match(/([A-Za-z]+(?:\/[A-Za-z_]+)+)/);
          if (ianaMatch) {
            const min = getOffsetMinutesFromIana(ianaMatch[1]);
            if (min !== null) {
              saveBrokerTz(min, formatTzBadge(min));
              return min;
            }
          }
        }
      } catch (e) {}

      // Method C: Search body text while excluding our own widget root
      if (doc.body) {
        const widgetEl = doc.getElementById ? doc.getElementById('bpf-sync-widget-root') : null;
        let bodyText = doc.body.innerText ? doc.body.innerText.substring(0, 5000) : '';
        if (widgetEl && widgetEl.innerText) {
          bodyText = bodyText.replace(widgetEl.innerText, ' ');
        }
        const bodyOffsetMin = parseUtcOffsetString(bodyText);
        if (bodyOffsetMin !== null) {
          saveBrokerTz(bodyOffsetMin, formatTzBadge(bodyOffsetMin, bodyText));
          return bodyOffsetMin;
        }
      }
    } catch (err) {}

    // Method D: If already loaded from chrome.storage, keep it
    if (config.brokerTzOffsetMin !== null) {
      return config.brokerTzOffsetMin;
    }

    return null;
  }

  // Clear all cached Quotex IDs across all local and extension storages
  function clearAllStoredQuotexIds() {
    detectedQuotexAccountId = null;
    lastIdScanTime = 0;
    try {
      window.localStorage.removeItem('bpf_quotex_account_id');
      window.sessionStorage.removeItem('bpf_quotex_account_id');
    } catch (e) {}
    try {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        chrome.storage.local.remove(['quotex_detected_account_id']);
      }
      if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
        chrome.runtime.sendMessage({ action: 'CLEAR_QUOTEX_ID' });
      }
    } catch (e) {}
    updateWidgetStatus();
  }

  // 2.1 Quotex Account ID Auto-Detection & Verification Engine (Resilient Live-First Architecture)
  async function scanQuotexAccountId(forceRefresh = false) {
    const isSettingsPage = window.location.pathname.includes('/settings');
    const urlParams = new URLSearchParams(window.location.search);
    const isForceRescan = forceRefresh || urlParams.get('force_rescan') === 'true' || urlParams.get('rescan') === 'true';

    // If force rescan is requested, wipe all stale storage immediately
    if (isForceRescan) {
      clearAllStoredQuotexIds();
    }

    const now = Date.now();
    // Cache is ONLY returned if NOT on settings page, NOT forced, and scanned recently
    if (!isForceRescan && !isSettingsPage && detectedQuotexAccountId && (now - lastIdScanTime < 30000)) {
      return detectedQuotexAccountId;
    }

    // Helper: Validate and persist detected ID across all storage layers
    const commitId = (idStr) => {
      const clean = String(idStr || '').replace(/[^0-9]/g, '');
      if (clean && clean.length >= 5 && clean.length <= 12) {
        const prev = detectedQuotexAccountId;
        detectedQuotexAccountId = clean;
        lastIdScanTime = Date.now();
        try {
          window.localStorage.setItem('bpf_quotex_account_id', clean);
          window.sessionStorage.setItem('bpf_quotex_account_id', clean);
        } catch (e) {}
        if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
          chrome.storage.local.set({ quotex_detected_account_id: clean });
        }
        try {
          if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
            chrome.runtime.sendMessage({ action: 'SAVE_QUOTEX_ID', id: clean });
          }
        } catch (e) {}
        updateWidgetStatus();

        // Auto-dismiss mismatch modal if active registered ID matches!
        const cleanReg = (currentRegisteredBrokerAccountId || '').replace(/[^0-9]/g, '');
        if (cleanReg && clean === cleanReg) {
          isAccountIdMismatch = false;
          const mismatchModal = document.getElementById('bpf-mismatch-modal-overlay');
          if (mismatchModal) mismatchModal.remove();
          const syncBtn = document.getElementById('bpfSyncBtn');
          if (syncBtn) {
            syncBtn.disabled = false;
            syncBtn.innerHTML = `<span>⚡ Sync Trades</span>`;
            syncBtn.style.background = '';
            syncBtn.style.borderColor = '';
            syncBtn.style.color = '';
          }
          if (prev !== clean) {
            showToast(`✅ Quotex Account ID [${clean}] সফলভাবে ভেরিফাই ও সেভ হয়েছে!`, 'success');
          }
        }
        return clean;
      }
      return null;
    };

    const cleanRegDigits = (currentRegisteredBrokerAccountId || '').replace(/[^0-9]/g, '');

    // Strategy 0: URL search parameters (instant during settings -> trades redirect)
    try {
      const urlId = urlParams.get('detected_id') || urlParams.get('quotex_id');
      if (urlId && commitId(urlId)) return detectedQuotexAccountId;
    } catch (e) {}

    // Helper: JWT Payload Extractor
    const extractIdFromJwt = (token) => {
      try {
        if (!token || typeof token !== 'string' || !token.includes('.')) return null;
        const parts = token.split('.');
        if (parts.length >= 2) {
          const payloadStr = atob(parts[1].replace(/-/g, '+').replace(/_/g, '/'));
          const rm = payloadStr.match(/"(?:id|userId|user_id|accountId|account_id|sub)"\s*:\s*"?(\d{5,12})"?/i);
          if (rm && rm[1]) return String(rm[1]);
          const payload = JSON.parse(payloadStr);
          const candidate = payload.id || payload.userId || payload.user_id || payload.sub || payload.account_id || payload.accountId;
          if (candidate && /^\d{5,12}$/.test(String(candidate))) {
            return String(candidate);
          }
        }
      } catch (e) {}
      return null;
    };

    // Strategy 1: Check Live DOM Form Inputs & Elements (Nickname #95000371, User ID, inputs, leaf nodes)
    try {
      // 1A. Scan all inputs and textareas (value, placeholder, attributes)
      const inputs = document.querySelectorAll('input, textarea');
      for (const inp of inputs) {
        const val = (inp.value || inp.placeholder || inp.getAttribute('value') || inp.defaultValue || '').trim();
        if (!val) continue;

        // If registered ID is known, check if input contains it
        if (cleanRegDigits && val.includes(cleanRegDigits)) {
          if (commitId(cleanRegDigits)) return detectedQuotexAccountId;
        }

        // Exact match with or without #
        const exactMatch = val.match(/^\s*#?(\d{5,12})\s*$/);
        if (exactMatch && commitId(exactMatch[1])) return detectedQuotexAccountId;

        // ID pattern with prefix
        const idMatch = val.match(/(?:ID|Account|Trader|#)\s*[:#\-]?\s*(\d{5,12})\b/i);
        if (idMatch && commitId(idMatch[1])) return detectedQuotexAccountId;
      }

      // 1B. Check data attributes
      const userEl = document.querySelector('[data-user-id], [data-id], [data-account-id], [data-account]');
      if (userEl) {
        const uid = userEl.getAttribute('data-user-id') || userEl.getAttribute('data-account-id') || userEl.getAttribute('data-id');
        if (uid && commitId(uid)) return detectedQuotexAccountId;
      }

      // 1C. Check if registered ID appears anywhere in document body
      if (cleanRegDigits && document.body && document.body.innerText && document.body.innerText.includes(cleanRegDigits)) {
        if (commitId(cleanRegDigits)) return detectedQuotexAccountId;
      }

      // 1D. Scan text in leaf/small elements for #\d{5,12} or ID: \d{5,12}
      const allElements = document.querySelectorAll('div, span, p, strong, b, h1, h2, h3, h4, h5, li, a, td, th, label, small');
      for (const el of allElements) {
        if (el.children.length > 2) continue;
        const t = (el.innerText || '').replace(/[\u00a0\r\n\t]/g, ' ').trim();
        if (!t || t.length > 80) continue;

        // Match #63896760
        const hashMatch = t.match(/#(\d{5,12})\b/);
        if (hashMatch && commitId(hashMatch[1])) return detectedQuotexAccountId;

        // Match ID: 63896760
        const idMatch = t.match(/\b(?:ID|User\s*ID|Account\s*ID|Trader\s*ID)\s*[:#\-]?\s*(\d{5,12})\b/i);
        if (idMatch && commitId(idMatch[1])) return detectedQuotexAccountId;
      }

      // 1E. Scan document body text
      const bodyText = (document.body ? document.body.innerText : '').replace(/[\u00a0\r\n\t]/g, ' ');
      const bodyHash = bodyText.match(/#(\d{5,12})\b/);
      if (bodyHash && commitId(bodyHash[1])) return detectedQuotexAccountId;

      const bodyMatch = bodyText.match(/\bID\s*[:#]?\s*(\d{5,12})\b/i);
      if (bodyMatch && commitId(bodyMatch[1])) return detectedQuotexAccountId;
    } catch (e) {}

    // Strategy 2: Live Quotex JWT Session Scan (Always authoritative for authenticated session)
    try {
      // 2A. Cookies
      const cookieStr = document.cookie || '';
      const cookieJwt = cookieStr.match(/eyJ[a-zA-Z0-9_-]+\.eyJ[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+/g);
      if (cookieJwt) {
        for (const token of cookieJwt) {
          const jId = extractIdFromJwt(token);
          if (jId && commitId(jId)) return detectedQuotexAccountId;
        }
      }
      const cookieIdMatch = cookieStr.match(/\b(?:user_id|userId|uid|account_id|id)\s*=\s*(\d{5,12})\b/i);
      if (cookieIdMatch && commitId(cookieIdMatch[1])) return detectedQuotexAccountId;

      // 2B. Quotex native LocalStorage / SessionStorage
      const storages = [localStorage, sessionStorage];
      for (const store of storages) {
        if (!store) continue;
        for (let i = 0; i < store.length; i++) {
          const k = store.key(i);
          if (!k || k.startsWith('bpf_')) continue; // Skip BPF cache keys
          const v = store.getItem(k);
          if (!v) continue;

          if (v.includes('eyJ')) {
            const jwtMatches = v.match(/eyJ[a-zA-Z0-9_-]+\.eyJ[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+/g);
            if (jwtMatches) {
              for (const token of jwtMatches) {
                const jId = extractIdFromJwt(token);
                if (jId && commitId(jId)) return detectedQuotexAccountId;
              }
            }
          }

          const jm = v.match(/"(?:id|userId|user_id|accountId|account_id|trader_id|traderId)"\s*:\s*"?(\d{5,12})"?/i);
          if (jm && jm[1] && commitId(jm[1])) return detectedQuotexAccountId;
        }
      }
    } catch (e) {}

    // Strategy 3: Inline script search for state configs
    try {
      const scripts = document.querySelectorAll('script:not([src])');
      for (const s of scripts) {
        const txt = s.textContent || '';
        if (txt.includes('id') || txt.includes('user')) {
          const sm = txt.match(/(?:["']?(?:id|userId|user_id|accountId|account_id)["']?\s*[:=]\s*["']?(\d{5,12})["']?)/i);
          if (sm && sm[1] && commitId(sm[1])) return detectedQuotexAccountId;
        }
      }
    } catch (e) {}

    // Strategy 4: Fallback to Extension Storage / Cached ID (ONLY when NOT on settings page and NOT force rescan)
    if (!isSettingsPage && !isForceRescan) {
      if (detectedQuotexAccountId) return detectedQuotexAccountId;

      try {
        const localStored = window.localStorage.getItem('bpf_quotex_account_id') || window.sessionStorage.getItem('bpf_quotex_account_id');
        if (localStored && commitId(localStored)) return detectedQuotexAccountId;
      } catch (e) {}

      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        try {
          const stored = await new Promise(res => chrome.storage.local.get(['quotex_detected_account_id'], res));
          if (stored && stored.quotex_detected_account_id) {
            if (commitId(stored.quotex_detected_account_id)) return detectedQuotexAccountId;
          }
        } catch (e) {}
      }
    }

    // Strategy 5: Dynamic Hidden Sandbox Iframe to /en/settings (Executes Quotex SPA to render ID)
    if (!detectedQuotexAccountId && !window.location.pathname.includes('/settings')) {
      try {
        const iframeId = 'bpf-settings-scanner-frame';
        let frame = document.getElementById(iframeId);
        if (!frame) {
          frame = document.createElement('iframe');
          frame.id = iframeId;
          frame.src = `${window.location.origin}/en/settings?rescan_frame=${Date.now()}`;
          frame.style.cssText = 'position:fixed; width:1px; height:1px; top:-9999px; left:-9999px; opacity:0; pointer-events:none; border:none; z-index:-1;';
          document.body.appendChild(frame);
        }

        const startT = Date.now();
        while (Date.now() - startT < 4500) {
          try {
            if (frame.contentDocument && frame.contentDocument.body) {
              const fDoc = frame.contentDocument;
              // Opportunistically capture broker timezone from /en/settings iframe as well
              scanQuotexBrokerTimezone(fDoc);

              // Check if cleanRegDigits is in iframe
              if (cleanRegDigits && fDoc.body.innerText && fDoc.body.innerText.includes(cleanRegDigits)) {
                if (commitId(cleanRegDigits)) {
                  try { frame.remove(); } catch(e){}
                  return detectedQuotexAccountId;
                }
              }

              // Check iframe inputs
              const fInputs = fDoc.querySelectorAll('input, textarea');
              for (const fInp of fInputs) {
                const fv = (fInp.value || fInp.placeholder || fInp.getAttribute('value') || '').trim();
                const fm = fv.match(/^\s*#?(\d{5,12})\s*$/) || fv.match(/(?:ID|Account|Trader|#)\s*[:#\-]?\s*(\d{5,12})\b/i);
                if (fm && commitId(fm[1])) {
                  try { frame.remove(); } catch(e){}
                  return detectedQuotexAccountId;
                }
              }

              // Check iframe body text
              const frameText = (fDoc.body.innerText || '').replace(/[\u00a0\r\n\t]/g, ' ');
              const mHash = frameText.match(/#(\d{5,12})\b/);
              if (mHash && commitId(mHash[1])) {
                try { frame.remove(); } catch(e){}
                return detectedQuotexAccountId;
              }
              const mId = frameText.match(/\bID\s*[:#]?\s*(\d{5,12})\b/i);
              if (mId && commitId(mId[1])) {
                try { frame.remove(); } catch(e){}
                return detectedQuotexAccountId;
              }
            }
          } catch (fErr) {}
          await new Promise(r => setTimeout(r, 250));
        }
      } catch (e) {}
    }

    return detectedQuotexAccountId;
  }

  // Live Mutation Observer to auto-capture ID as soon as SPA finishes rendering
  function initLiveDomIdObserver() {
    const checkDomForId = () => {
      try {
        const cleanReg = (currentRegisteredBrokerAccountId || '').replace(/[^0-9]/g, '');

        // 1. Check inputs (value, placeholder)
        const inputs = document.querySelectorAll('input, textarea');
        for (const inp of inputs) {
          const val = (inp.value || inp.placeholder || inp.getAttribute('value') || '').trim();
          if (!val) continue;

          if (cleanReg && val.includes(cleanReg)) {
            commitId(cleanReg);
            return;
          }

          const m = val.match(/^\s*#?(\d{5,12})\s*$/) || val.match(/(?:ID|Account|Trader|#)\s*[:#\-]?\s*(\d{5,12})\b/i);
          if (m && m[1]) {
            const clean = m[1].replace(/[^0-9]/g, '');
            if (clean && clean !== detectedQuotexAccountId) {
              commitId(clean);
              return;
            }
          }
        }

        // 2. Check DOM text
        const bodyText = (document.body ? document.body.innerText : '').replace(/[\u00a0\r\n\t]/g, ' ');
        if (cleanReg && bodyText.includes(cleanReg)) {
          commitId(cleanReg);
          return;
        }

        const m = bodyText.match(/#(\d{5,12})\b/) || bodyText.match(/\bID\s*[:#]?\s*(\d{5,12})\b/i);
        if (m && m[1]) {
          const clean = m[1].replace(/[^0-9]/g, '');
          if (clean && clean !== detectedQuotexAccountId) {
            commitId(clean);
            return;
          }
        }
      } catch (e) {}
    };

    checkDomForId();
    if (document.body) {
      const observer = new MutationObserver(() => checkDomForId());
      observer.observe(document.body, { childList: true, subtree: true });
    }
  }

  function verifyQuotexAccountIdMatch(detectedId, registeredId) {
    const cleanReg = (registeredId || currentRegisteredBrokerAccountId || '').replace(/[^0-9]/g, '');
    const cleanDet = (detectedId || detectedQuotexAccountId || '').replace(/[^0-9]/g, '');

    // If challenge has a registered Quotex Account ID:
    if (cleanReg) {
      if (!cleanDet) {
        isAccountIdMismatch = true;
        return { isMismatch: true, missingDetected: true, cleanReg, cleanDet: '' };
      }
      if (cleanReg !== cleanDet) {
        isAccountIdMismatch = true;
        return { isMismatch: true, cleanReg, cleanDet };
      }
      isAccountIdMismatch = false;
      return { isMismatch: false, verified: true, cleanReg, cleanDet };
    }

    return { isMismatch: false, verified: false, cleanReg, cleanDet };
  }

  function showAccountMismatchModal(registeredId, currentId) {
    const existing = document.getElementById('bpf-mismatch-modal-overlay');
    if (existing) existing.remove();

    const cleanReg = String(registeredId || currentRegisteredBrokerAccountId || 'Not Set').replace(/[^0-9]/g, '') || registeredId || 'Not Set';
    const cleanDet = String(currentId || detectedQuotexAccountId || '').replace(/[^0-9]/g, '');
    const isMissing = !cleanDet;

    const overlay = document.createElement('div');
    overlay.id = 'bpf-mismatch-modal-overlay';
    overlay.className = 'bpf-modal-overlay';

    overlay.innerHTML = `
      <div class="bpf-modal-card" role="dialog" aria-modal="true">
        <div class="bpf-modal-header">
          <div class="bpf-modal-icon-wrap">${isMissing ? '🔍' : '⚠️'}</div>
          <div>
            <h3 class="bpf-modal-title">${isMissing ? 'Quotex ID ভেরিফাই প্রয়োজন' : 'Quotex Account ID মিলছে না!'}</h3>
            <span class="bpf-modal-badge-blocked" style="${isMissing ? 'background:rgba(255,184,0,0.15)!important; color:#fbbf24!important; border-color:rgba(255,184,0,0.4)!important;' : ''}">
              ${isMissing ? '⏳ Verification Pending' : '🚫 Trade Sync Blocked'}
            </span>
          </div>
        </div>
        <div class="bpf-modal-body">
          <p style="margin:0 0 10px 0;">
            ${isMissing
              ? `আপনার চ্যালেঞ্জটি Quotex ID: <strong>[${cleanReg}]</strong> এর সাথে যুক্ত। ট্রেড সিঙ্ক চালু করতে এক্সটেনশনকে একবার আপনার Quotex ID ভেরিফাই করতে হবে।`
              : `আপনার চ্যালেঞ্জটি নির্দিষ্ট করা Quotex অ্যাকাউন্টের সাথে যুক্ত। আপনি পূর্বে অন্য অ্যাকাউন্টে লগইন করেছিলেন অথবা বর্তমানে যে অ্যাকাউন্টে আছেন তার ID চ্যালেঞ্জের রেজিস্ট্রার্ড ID-র সাথে মিলছে না।`
            }
          </p>
          <div class="bpf-modal-id-grid">
            <div class="bpf-modal-id-box registered">
              <div class="bpf-modal-id-label">রেজিস্ট্রার্ড Quotex ID</div>
              <div class="bpf-modal-id-val">${cleanReg}</div>
            </div>
            <div class="bpf-modal-id-box current">
              <div class="bpf-modal-id-label">${isMissing ? 'সনাক্তকরণ স্ট্যাটাস' : 'বর্তমানে সনাক্তকৃত ID'}</div>
              <div class="bpf-modal-id-val" id="bpfModalDetVal" style="${isMissing ? 'color:#fbbf24;' : ''}">${cleanDet || 'Not Detected'}</div>
            </div>
          </div>
          <div class="bpf-modal-notice" style="${isMissing ? 'background:rgba(255,184,0,0.08)!important; border-left-color:#fbbf24!important;' : ''}">
            ${isMissing
              ? `💡 <strong>সহজ সমাধান:</strong> নিচের <strong>"⚙️ Settings পেজে গিয়ে রি-স্ক্যান করুন"</strong> বাটনে চাপ দিন। Settings পেজ ওপেন হওয়ামাত্র এক্সটেনশন সরাসরি আপনার সঠিক ID পড়বে।`
              : `💡 <strong>অ্যাকাউন্ট পরিবর্তন করেছেন?</strong> যদি আপনি ইতিমধ্যে সঠিক Quotex অ্যাকাউন্টে লগইন করে থাকেন, তাহলে নিচের <strong>"🔄 ক্যাশ ক্লিয়ার ও রি-স্ক্যান"</strong> বাটনে চাপ দিন, পুরনো ক্যাশ ডিলিট হয়ে বর্তমান অ্যাকাউন্টের ID সনাক্ত হয়ে যাবে।`
            }
          </div>
        </div>
        <div class="bpf-modal-actions" style="display:flex; flex-wrap:wrap; gap:8px;">
          <button class="bpf-modal-btn bpf-modal-btn-sec" id="bpfCloseMismatchModal" style="flex:1; min-width:80px;">
            বন্ধ করুন
          </button>
          <button class="bpf-modal-btn bpf-modal-btn-sec" id="bpfRescanNowBtn" style="flex:1.2; min-width:145px; border-color:#38bdf8!important; color:#38bdf8!important; font-weight:700;">
            🔄 ক্যাশ ক্লিয়ার ও রি-স্ক্যান
          </button>
          <button class="bpf-modal-btn bpf-modal-btn-pri" id="bpfOpenSettingsBtn" style="flex:1.4; min-width:170px; ${isMissing ? 'background:linear-gradient(135deg,#f59e0b 0%,#d97706 100%)!important; box-shadow:0 4px 14px rgba(245,158,11,0.4)!important;' : ''}">
            ⚙️ Settings পেজে রি-স্ক্যান
          </button>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);

    const closeModal = () => {
      if (overlay && overlay.parentNode) overlay.remove();
    };

    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) closeModal();
    });

    const closeBtn = document.getElementById('bpfCloseMismatchModal');
    if (closeBtn) closeBtn.addEventListener('click', closeModal);

    // Button 1: In-place Clear Cache & Instant Rescan
    const rescanBtn = document.getElementById('bpfRescanNowBtn');
    if (rescanBtn) {
      rescanBtn.addEventListener('click', async () => {
        rescanBtn.disabled = true;
        rescanBtn.innerText = '⏳ রি-স্ক্যান হচ্ছে...';
        clearAllStoredQuotexIds();
        showToast('🔄 পুরনো ক্যাশ মুছে নতুন করে ব্রোকার আইডি খোঁজা হচ্ছে...', 'info');

        const newDet = await scanQuotexAccountId(true);
        rescanBtn.disabled = false;
        rescanBtn.innerText = '🔄 ক্যাশ ক্লিয়ার ও রি-স্ক্যান';

        if (newDet) {
          const detBox = document.getElementById('bpfModalDetVal');
          if (detBox) detBox.innerText = newDet;
          const check = verifyQuotexAccountIdMatch(newDet, cleanReg);
          if (!check.isMismatch) {
            closeModal();
            showToast(`✅ Quotex Account ID [${newDet}] সফলভাবে ভেরিফাই হয়েছে! এখন ট্রেড সিঙ্ক করুন।`, 'success');
            const syncBtn = document.getElementById('bpfSyncBtn');
            if (syncBtn) {
              syncBtn.disabled = false;
              syncBtn.innerHTML = `<span>⚡ Sync Trades</span>`;
              syncBtn.style.background = '';
              syncBtn.style.borderColor = '';
              syncBtn.style.color = '';
            }
          } else {
            showToast(`⚠️ সনাক্তকৃত ID: ${newDet}। এখনও রেজিস্ট্রার্ড ID [${cleanReg}] এর সাথে মিলছে না। সঠিক অ্যাকাউন্টে লগইন করুন।`, 'error');
          }
        } else {
          showToast('⚠️ লাইভ আইডি পাওয়া যায়নি। Settings পেজে গিয়ে রি-স্ক্যান করার চেষ্টা করুন।', 'info');
        }
      });
    }

    // Button 2: Navigate to /en/settings with force_rescan
    const settingsBtn = document.getElementById('bpfOpenSettingsBtn');
    if (settingsBtn) {
      settingsBtn.addEventListener('click', () => {
        clearAllStoredQuotexIds();
        closeModal();
        window.location.href = `${window.location.origin}/en/settings?force_rescan=${Date.now()}`;
      });
    }
  }

  // 3. Robust Trade Timestamp Parser in Absolute UTC Epoch Milliseconds
  function resolveBrokerUtcMs(utcZeroMs, brokerOffsetMin) {
    const nowMs = Date.now();
    const FUTURE_TOLERANCE_MS = 3 * 60 * 1000;

    if (typeof brokerOffsetMin === 'number' && !isNaN(brokerOffsetMin)) {
      const candidate = utcZeroMs - (brokerOffsetMin * 60 * 1000);
      if (candidate > (nowMs + 5 * 60 * 1000) && utcZeroMs <= (nowMs + 5 * 60 * 1000)) {
        return utcZeroMs;
      }
      return candidate;
    }

    if (config.brokerTzOffsetMin !== null && typeof config.brokerTzOffsetMin === 'number') {
      const candidate = utcZeroMs - (config.brokerTzOffsetMin * 60 * 1000);
      if (candidate > (nowMs + 5 * 60 * 1000) && utcZeroMs <= (nowMs + 5 * 60 * 1000)) {
        return utcZeroMs;
      }
      return candidate;
    }

    // Quotex's default timezone on web & mobile is UTC (UTC+0, which has no +/- sign).
    // ONLY fall back to local device timezone offset if UTC+0 places this closed trade in the future!
    if (utcZeroMs > (nowMs + FUTURE_TOLERANCE_MS)) {
      const localOffsetMin = -new Date().getTimezoneOffset();
      return utcZeroMs - (localOffsetMin * 60 * 1000);
    }

    return utcZeroMs;
  }

  function parseQuotexTimestampInUtc(str, brokerOffsetMin) {
    if (!str) return 0;
    const clean = String(str).trim();

    // 1. Format: DD[/.-]MM[/.-]YYYY[,] HH:mm:ss
    const mDmy = clean.match(/^(\d{1,2})[\/\.-](\d{1,2})[\/\.-](\d{4})(?:,?\s*(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/);
    if (mDmy) {
      let day = parseInt(mDmy[1], 10);
      let month = parseInt(mDmy[2], 10) - 1; // 0-indexed
      let year = parseInt(mDmy[3], 10);
      let hour = parseInt(mDmy[4] || '0', 10);
      let min = parseInt(mDmy[5] || '0', 10);
      let sec = parseInt(mDmy[6] || '0', 10);

      // Guard against swapped month/day if day is <= 12 and month > 12
      if (month > 11 && day <= 12) {
        const temp = day;
        day = month + 1;
        month = temp - 1;
      }

      const utcZeroMs = Date.UTC(year, month, day, hour, min, sec);
      return resolveBrokerUtcMs(utcZeroMs, brokerOffsetMin);
    }

    // 2. Format: YYYY-MM-DD HH:mm:ss
    const mYmd = clean.match(/^(\d{4})[\/\.-](\d{1,2})[\/\.-](\d{1,2})(?:[T\s](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/);
    if (mYmd) {
      let year = parseInt(mYmd[1], 10);
      let month = parseInt(mYmd[2], 10) - 1;
      let day = parseInt(mYmd[3], 10);
      let hour = parseInt(mYmd[4] || '0', 10);
      let min = parseInt(mYmd[5] || '0', 10);
      let sec = parseInt(mYmd[6] || '0', 10);

      const utcZeroMs = Date.UTC(year, month, day, hour, min, sec);
      return resolveBrokerUtcMs(utcZeroMs, brokerOffsetMin);
    }

    const d = new Date(clean).getTime();
    return isNaN(d) ? 0 : d;
  }

  // 4. Detect Account Type (Demo vs Live) with Trades Page Filter Inspection
  function detectTradesPageSelectedAccount(doc) {
    const targetDoc = doc || document;
    try {
      // 1. Check native <select> elements for Demo Account / Live Account
      const selects = targetDoc.querySelectorAll('select');
      for (const sel of selects) {
        if (sel.closest && sel.closest('#bpf-sync-widget-root')) continue;
        const optText = (sel.selectedIndex >= 0 && sel.options[sel.selectedIndex])
          ? (sel.options[sel.selectedIndex].text || '')
          : '';
        if (/demo\s*account/i.test(optText)) return 'demo';
        if (/live\s*account/i.test(optText)) return 'live';
      }

      // 2. Check Quotex custom "Account Type:" filter container on /en/trades
      const labels = targetDoc.querySelectorAll('label, span, div, legend, p');
      for (const el of labels) {
        if (el.closest && el.closest('#bpf-sync-widget-root')) continue;
        if (el.children.length > 4) continue;
        const txt = (el.innerText || '').trim();
        if (/^Account\s*Type\s*:?$/i.test(txt)) {
          const box = el.parentElement || el;
          const boxText = (box.innerText || '').replace(/\s+/g, ' ');
          if (/Demo\s*Account/i.test(boxText) && !/Live\s*Account/i.test(boxText)) return 'demo';
          if (/Live\s*Account/i.test(boxText) && !/Demo\s*Account/i.test(boxText)) return 'live';
        }
        if (/Account\s*Type\s*:?\s*Demo\s*Account/i.test(txt)) return 'demo';
        if (/Account\s*Type\s*:?\s*Live\s*Account/i.test(txt)) return 'live';
      }
    } catch (e) {}
    return null;
  }

  async function ensureDemoAccountSelectedOnTradesPage() {
    if (!window.location.pathname.includes('/trades')) return false;
    const currentFilter = detectTradesPageSelectedAccount(document);
    if (currentFilter !== 'live') return false;

    try {
      // 1. Native <select> switch
      const selects = document.querySelectorAll('select');
      for (const sel of selects) {
        const opts = Array.from(sel.options || []);
        const demoOpt = opts.find(o => /demo/i.test(o.text || o.value || ''));
        if (demoOpt && sel.value !== demoOpt.value) {
          sel.value = demoOpt.value;
          sel.dispatchEvent(new Event('input', { bubbles: true }));
          sel.dispatchEvent(new Event('change', { bubbles: true }));
          await new Promise(r => setTimeout(r, 1100));
          return detectTradesPageSelectedAccount(document) === 'demo';
        }
      }

      // 2. Custom Quotex dropdown switch ("Account Type:" -> "Live Account" -> click -> "Demo Account")
      const candidates = Array.from(document.querySelectorAll('div, span, button, label'));
      let liveTrigger = null;
      for (const el of candidates) {
        if (el.closest && el.closest('#bpf-sync-widget-root')) continue;
        if (el.closest && el.closest('header, .header')) continue;
        const txt = (el.innerText || '').trim();
        if (/^Live\s*Account$/i.test(txt) && el.children.length <= 2) {
          liveTrigger = el;
          break;
        }
      }

      if (liveTrigger) {
        liveTrigger.click();
        await new Promise(r => setTimeout(r, 220));
        const menuItems = Array.from(document.querySelectorAll('li, div, span, button, a'));
        const demoItem = menuItems.find(item => {
          if (item.closest && (item.closest('#bpf-sync-widget-root') || item.closest('header, .header'))) return false;
          if (item.children.length > 2) return false;
          return /^Demo\s*Account$/i.test((item.innerText || '').trim());
        });
        if (demoItem) {
          demoItem.click();
          await new Promise(r => setTimeout(r, 1200));
          return detectTradesPageSelectedAccount(document) === 'demo';
        }
      }
    } catch (e) {}
    return false;
  }

  function detectAccountType() {
    const path = window.location.pathname.toLowerCase();
    const search = window.location.search.toLowerCase();

    if (path.includes('/trades')) {
      const pageSelected = detectTradesPageSelectedAccount(document);
      if (pageSelected) return pageSelected;
    }

    if (search.includes('account=demo')) return 'demo';
    if (search.includes('account=live')) return 'live';
    if (path.includes('/demo-trade')) return 'demo';

    const headerEl = document.querySelector('header, .header, .top-bar, [class*="header"], [class*="account"]');
    const headerText = headerEl ? headerEl.innerText.toUpperCase() : '';
    if (headerText.includes('DEMO')) return 'demo';
    if (headerText.includes('LIVE')) return 'live';

    if (path.includes('/trade') && !path.includes('demo')) return 'live';
    return 'demo';
  }

  // 5. Floating Toast Notification
  function showToast(message, type = 'success') {
    const oldToast = document.getElementById('bpf-toast');
    if (oldToast) oldToast.remove();

    const toast = document.createElement('div');
    toast.id = 'bpf-toast';
    toast.className = type === 'error' ? 'error' : (type === 'info' ? 'info' : '');
    toast.innerHTML = `
      <span style="font-size:16px;">${type === 'error' ? '⚠️' : (type === 'info' ? 'ℹ️' : '✅')}</span>
      <span style="font-size:12px; font-weight:600; line-height:1.4;">${message}</span>
    `;

    document.body.appendChild(toast);
    setTimeout(() => {
      if (toast && toast.parentNode) toast.remove();
    }, 5500);
  }

  function setSyncBtnText(text) {
    const btn = document.getElementById('bpfSyncBtn');
    if (!btn) return;
    btn.innerHTML = `<span class="bpf-mobile-dot"></span><span>${text}</span>`;
  }

  // 6. Draggable Engine for Floating Widget
  function makeWidgetDraggable(root) {
    let isDragging = false;
    let startX = 0;
    let startY = 0;
    let initialLeft = 0;
    let initialTop = 0;
    let dragThresholdPassed = false;

    try {
      const savedPos = localStorage.getItem('bpf_widget_pos');
      if (savedPos) {
        const { left, top } = JSON.parse(savedPos);
        const maxLeft = Math.max(0, window.innerWidth - 60);
        const maxTop = Math.max(0, window.innerHeight - 40);
        const clampedLeft = Math.min(Math.max(6, left), maxLeft);
        const clampedTop = Math.min(Math.max(6, top), maxTop);
        root.style.left = clampedLeft + 'px';
        root.style.top = clampedTop + 'px';
        root.style.right = 'auto';
        root.style.bottom = 'auto';
      }
    } catch (e) {}

    const onStart = (clientX, clientY) => {
      isDragging = true;
      dragThresholdPassed = false;
      startX = clientX;
      startY = clientY;
      const rect = root.getBoundingClientRect();
      initialLeft = rect.left;
      initialTop = rect.top;
    };

    const onMove = (clientX, clientY, e) => {
      if (!isDragging) return;
      const dx = clientX - startX;
      const dy = clientY - startY;

      if (!dragThresholdPassed && Math.hypot(dx, dy) > 5) {
        dragThresholdPassed = true;
        root.classList.add('is-dragging');
      }

      if (dragThresholdPassed) {
        if (e && e.cancelable) e.preventDefault();
        let newLeft = initialLeft + dx;
        let newTop = initialTop + dy;

        const maxLeft = Math.max(0, window.innerWidth - root.offsetWidth - 6);
        const maxTop = Math.max(0, window.innerHeight - root.offsetHeight - 6);

        newLeft = Math.min(Math.max(6, newLeft), maxLeft);
        newTop = Math.min(Math.max(6, newTop), maxTop);

        root.style.left = newLeft + 'px';
        root.style.top = newTop + 'px';
        root.style.right = 'auto';
        root.style.bottom = 'auto';
      }
    };

    const onEnd = () => {
      if (!isDragging) return;
      isDragging = false;
      root.classList.remove('is-dragging');

      if (dragThresholdPassed) {
        try {
          const rect = root.getBoundingClientRect();
          localStorage.setItem('bpf_widget_pos', JSON.stringify({
            left: Math.round(rect.left),
            top: Math.round(rect.top)
          }));
        } catch (e) {}
      }
    };

    root.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      onStart(e.clientX, e.clientY);

      const moveHandler = (moveEvent) => onMove(moveEvent.clientX, moveEvent.clientY, moveEvent);
      const upHandler = () => {
        window.removeEventListener('mousemove', moveHandler);
        window.removeEventListener('mouseup', upHandler);
        onEnd();
      };

      window.addEventListener('mousemove', moveHandler, { passive: false });
      window.addEventListener('mouseup', upHandler);
    });

    root.addEventListener('touchstart', (e) => {
      if (e.touches && e.touches[0]) {
        onStart(e.touches[0].clientX, e.touches[0].clientY);
      }
    }, { passive: true });

    root.addEventListener('touchmove', (e) => {
      if (e.touches && e.touches[0]) {
        onMove(e.touches[0].clientX, e.touches[0].clientY, e);
      }
    }, { passive: false });

    root.addEventListener('touchend', () => onEnd(), { passive: true });
    root.addEventListener('touchcancel', () => onEnd(), { passive: true });

    root.addEventListener('click', (e) => {
      if (dragThresholdPassed) {
        e.preventDefault();
        e.stopPropagation();
        dragThresholdPassed = false;
      }
    }, true);

    window.addEventListener('resize', () => {
      if (!root.style.left) return;
      const rect = root.getBoundingClientRect();
      const maxLeft = Math.max(0, window.innerWidth - root.offsetWidth - 6);
      const maxTop = Math.max(0, window.innerHeight - root.offsetHeight - 6);
      if (rect.left > maxLeft) root.style.left = maxLeft + 'px';
      if (rect.top > maxTop) root.style.top = maxTop + 'px';
    });
  }

  // 7. Inject Floating Widget onto Quotex Page with New PB Logo & Timezone Tag
  function injectWidget() {
    if (document.getElementById('bpf-sync-widget-root')) {
      updateWidgetStatus();
      return;
    }

    const root = document.createElement('div');
    root.id = 'bpf-sync-widget-root';

    const accountType = detectAccountType();
    const isHistoryPage = window.location.pathname.includes('/trades');
    const iconUrl = (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getURL)
      ? chrome.runtime.getURL('icon48.png')
      : '';

    root.innerHTML = `
      <div class="bpf-pill" id="bpfPill" title="Binary Prop Firm — ড্র্যাগ করে যেকোনো জায়গায় নিয়ে রাখুন">
        <span class="bpf-drag-handle" title="ড্র্যাগ করুন">⋮⋮</span>
        ${iconUrl ? `<img src="${iconUrl}" style="width:20px; height:20px; border-radius:4px; box-shadow:0 1px 4px rgba(0,0,0,0.4); display:inline-block; vertical-align:middle;" alt="PB" />` : '<span class="bpf-logo-badge">PB</span>'}
        <span class="bpf-account-tag ${accountType === 'live' ? 'live' : 'demo'}" id="bpfAcctTag">
          ${accountType === 'live' ? 'LIVE' : 'DEMO'}
        </span>
        <span id="bpfTzTag" style="font-size:10px; font-weight:700; background:rgba(255,184,0,0.15); color:#ffb800; border:1px solid rgba(255,184,0,0.3); padding:2px 6px; border-radius:10px;" title="শনাক্তকৃত ব্রোকার টাইমজোন">
          ${config.brokerTzStr || 'UTC'}
        </span>
        <span id="bpfIdTag" class="bpf-id-tag scanning" title="Quotex Account ID">
          ID: ...
        </span>
        <div class="bpf-indicator-wrap" id="bpfIndicatorWrap" title="এক্সটেনশন কানেক্টেড রয়েছে">
          <span class="bpf-pulse-dot"></span>
          <span class="bpf-indicator-label">Connected</span>
        </div>
        <button class="bpf-btn-sync" id="bpfSyncBtn" title="Sync Trades এ চাপ দিলে সোজা Trades পেজে গিয়ে অটোমেটিক ট্রেড সিঙ্ক হবে">
          <span class="bpf-mobile-dot"></span>
          <span>⚡ Sync Trades</span>
        </button>
        ${isHistoryPage ? `
          <button class="bpf-btn-chart" id="bpfBackChartBtn" title="ট্রেডিং চার্টে ফিরে যান">
            <span>📈 ট্রেড চার্ট</span>
          </button>
        ` : ''}
      </div>
    `;

    document.body.appendChild(root);
    makeWidgetDraggable(root);

    document.getElementById('bpfSyncBtn').addEventListener('click', async () => {
      // Re-verify status with server in case admin recently reactivated challenge
      try {
        await fetchChallengeStatus();
      } catch (e) {}

      if (isExtensionLocked) {
        showToast(lockReason || '⚠️ আপনার চ্যালেঞ্জটি বর্তমানে বন্ধ/নিষ্ক্রিয় রয়েছে। এক্সটেনশন কোনো ট্রেড সিঙ্ক করবে না।', 'error');
        return;
      }

      if (!config.traderId) {
        showToast('ত্রুটি: আপনার Trader ID সেট করা নেই! এক্সটেনশন আইকনে ক্লিক করে Trader ID লিখুন।', 'error');
        return;
      }

      // Step 1: Scan & Verify Quotex Account ID match with active challenge
      const detectedId = await scanQuotexAccountId(true);
      if (!currentRegisteredBrokerAccountId) {
        try {
          await fetchChallengeStatus();
        } catch (e) {}
      }

      const matchCheck = verifyQuotexAccountIdMatch(detectedId, currentRegisteredBrokerAccountId);
      if (matchCheck.isMismatch) {
        showAccountMismatchModal(matchCheck.cleanReg, matchCheck.cleanDet);
        showToast('⚠️ Quotex Account ID মিলছে না! ট্রেড সিঙ্ক সম্পূর্ণ ব্লক রাখা হয়েছে।', 'error');
        const syncBtn = document.getElementById('bpfSyncBtn');
        if (syncBtn) {
          syncBtn.innerHTML = `<span>⚠️ ID Mismatch</span>`;
          syncBtn.style.background = '#4a1515';
          syncBtn.style.borderColor = '#ff5252';
          syncBtn.style.color = '#ff8a80';
        }
        return;
      }

      if (window.location.pathname.includes('/trades')) {
        runManualTradeSync();
      } else {
        // Challenge evaluation & practice always require Demo Account trade history
        const targetAcct = 'demo';
        sessionStorage.setItem('bpf_auto_sync_target', 'true');
        sessionStorage.setItem('bpf_account_type', targetAcct);
        if (detectedId) {
          try {
            window.sessionStorage.setItem('bpf_quotex_account_id', detectedId);
            window.localStorage.setItem('bpf_quotex_account_id', detectedId);
          } catch (e) {}
        }

        const btn = document.getElementById('bpfSyncBtn');
        if (btn) {
          btn.disabled = true;
          setSyncBtnText('⏳ Trades পেজে যাওয়া হচ্ছে...');
        }

        showToast('🚀 Demo Trades হিস্টোরি পেজে নিয়ে যাওয়া হচ্ছে, সেখানে স্বয়ংক্রিয়ভাবে সিঙ্ক হবে...', 'info');
        const targetUrl = `${window.location.origin}/en/trades?page=1&account=${targetAcct}${detectedId ? `&detected_id=${detectedId}` : ''}`;
        setTimeout(() => {
          window.location.href = targetUrl;
        }, 150);
      }
    });

    const backBtn = document.getElementById('bpfBackChartBtn');
    if (backBtn) {
      backBtn.addEventListener('click', () => {
        const acct = detectAccountType();
        const targetPath = (acct === 'live') ? '/en/trade' : '/en/demo-trade';
        window.location.href = `${window.location.origin}${targetPath}`;
      });
    }
  }

  function updateWidgetStatus() {
    const acctTag = document.getElementById('bpfAcctTag');
    if (acctTag) {
      const acct = detectAccountType();
      acctTag.className = `bpf-account-tag ${acct === 'live' ? 'live' : 'demo'}`;
      acctTag.innerText = acct === 'live' ? 'LIVE' : 'DEMO';
    }
    const tzTag = document.getElementById('bpfTzTag');
    if (tzTag && config.brokerTzStr) {
      tzTag.innerText = config.brokerTzStr;
    }
    const idTag = document.getElementById('bpfIdTag');
    if (idTag) {
      const cleanReg = (currentRegisteredBrokerAccountId || '').replace(/[^0-9]/g, '');
      const cleanDet = (detectedQuotexAccountId || '').replace(/[^0-9]/g, '');

      if (cleanReg && cleanDet) {
        if (cleanReg === cleanDet) {
          idTag.className = 'bpf-id-tag verified';
          idTag.innerText = `ID: ${cleanDet}`;
          idTag.title = `Quotex ID ভেরিফাইড (${cleanDet})`;
        } else {
          idTag.className = 'bpf-id-tag mismatch';
          idTag.innerText = `⚠️ ID Mismatch`;
          idTag.title = `Quotex ID মিলছে না! চ্যালেঞ্জ: ${cleanReg}, বর্তমান: ${cleanDet}`;
        }
      } else if (cleanDet) {
        idTag.className = 'bpf-id-tag scanning';
        idTag.innerText = `ID: ${cleanDet}`;
        idTag.title = `লগইনকৃত Quotex ID: ${cleanDet}`;
      } else {
        idTag.className = 'bpf-id-tag scanning';
        idTag.innerText = `ID: ...`;
        idTag.title = `Quotex Account ID স্ক্যান করা হচ্ছে`;
      }
    }
  }

  // Server Challenge Lock / Active Status Handler
  let isExtensionLocked = false;
  let lockReason = '';
  let currentChallengeStartTime = 0;
  let currentChallengeStartedAtIso = '';
  let currentIsReactivated = false;
  let currentReactivatedAt = null;

  function handleServerStatusResponse(data) {
    if (!data) return;
    const pill = document.getElementById('bpfPill');
    const indicatorWrap = document.getElementById('bpfIndicatorWrap');
    const syncBtn = document.getElementById('bpfSyncBtn');

    if (data.registeredBrokerAccountId !== undefined) {
      currentRegisteredBrokerAccountId = String(data.registeredBrokerAccountId || '').trim();
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        chrome.storage.local.set({ quotex_registered_broker_id: currentRegisteredBrokerAccountId });
      }
    }
    updateWidgetStatus();

    if (data.accountMismatch) {
      isAccountIdMismatch = true;
      showAccountMismatchModal(data.registeredBrokerAccountId, data.detectedBrokerAccountId);
      if (syncBtn) {
        syncBtn.disabled = true;
        syncBtn.style.opacity = '0.7';
        syncBtn.style.background = '#4a1515';
        syncBtn.style.borderColor = '#ff5252';
        syncBtn.style.color = '#ff8a80';
        syncBtn.innerHTML = `<span>⚠️ ID Mismatch</span>`;
      }
      return;
    }

    if (data.isReactivated !== undefined) {
      currentIsReactivated = Boolean(data.isReactivated);
      currentReactivatedAt = data.reactivatedAt || null;
    }
    if (data.serverEffectiveStartTime) {
      currentChallengeStartTime = data.serverEffectiveStartTime;
    } else if (data.challengeStartTime) {
      currentChallengeStartTime = data.challengeStartTime;
    } else if (data.challengeStartedAt) {
      currentChallengeStartTime = new Date(data.challengeStartedAt).getTime();
    }
    if (data.challengeStartedAt) {
      currentChallengeStartedAtIso = data.challengeStartedAt;
    }

    if (data.isDisqualified || data.noActiveChallenge || data.active === false) {
      isExtensionLocked = true;
      lockReason = data.message || 'চ্যালেঞ্জ বন্ধ বা বাতিল রয়েছে।';

      if (pill) {
        pill.style.borderColor = 'rgba(255, 82, 82, 0.7)';
        pill.style.background = 'linear-gradient(135deg, rgba(255,82,82,0.18), rgba(18,21,29,0.96))';
      }
      if (indicatorWrap) {
        indicatorWrap.title = lockReason;
        indicatorWrap.innerHTML = `
          <span style="width:8px; height:8px; border-radius:50%; background:#ff5252; box-shadow:0 0 8px #ff5252; display:inline-block;"></span>
          <span style="color:#ff5252; font-weight:700; font-size:11px;">${data.isDisqualified ? 'Disqualified' : 'Inactive'}</span>
        `;
      }
      if (syncBtn) {
        syncBtn.disabled = true;
        syncBtn.style.opacity = '0.55';
        syncBtn.style.cursor = 'not-allowed';
        syncBtn.style.background = '#4a1515';
        syncBtn.style.borderColor = '#ff5252';
        syncBtn.style.color = '#ff8a80';
        syncBtn.innerHTML = `<span>🚫 ${data.isDisqualified ? 'চ্যালেঞ্জ বাতিল' : 'চ্যালেঞ্জ বন্ধ'}</span>`;
      }
    } else if (data.active === true) {
      isExtensionLocked = false;
      lockReason = '';

      if (pill) {
        pill.style.borderColor = '';
        pill.style.background = '';
      }
      if (indicatorWrap) {
        indicatorWrap.title = 'এক্সটেনশন কানেক্টেড রয়েছে';
        indicatorWrap.innerHTML = `
          <span class="bpf-pulse-dot"></span>
          <span class="bpf-indicator-label">Connected</span>
        `;
      }
      if (syncBtn && !isSyncing) {
        syncBtn.disabled = false;
        syncBtn.style.opacity = '1';
        syncBtn.style.cursor = 'pointer';
        syncBtn.style.background = '';
        syncBtn.style.borderColor = '';
        syncBtn.style.color = '';
        setSyncBtnText('⚡ Sync Trades');
      }
    }
  }

  // Universal Background Bridge: routes API requests through background service worker
  // to completely bypass any webpage Content-Security-Policy (CSP) or connect-src restrictions
  async function callApiViaBackground(endpoint, body, method = 'POST') {
    const payload = {
      action: 'API_FETCH',
      endpoint,
      method,
      serverUrl: config.serverUrl || 'https://binarypropfirm.com',
      body
    };

    if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
      try {
        const bgResult = await new Promise((resolve) => {
          let hasTimedOut = false;
          const timer = setTimeout(() => {
            hasTimedOut = true;
            resolve({ isTimeout: true, error: 'Background service worker response timed out' });
          }, 12000);

          chrome.runtime.sendMessage(payload, (resp) => {
            clearTimeout(timer);
            if (hasTimedOut) return;
            if (chrome.runtime.lastError) {
              resolve({ isBridgeError: true, error: chrome.runtime.lastError.message });
            } else {
              resolve(resp || { isBridgeError: true, error: 'Empty response from background' });
            }
          });
        });

        if (bgResult && !bgResult.isBridgeError && !bgResult.isTimeout) {
          if (bgResult.data !== undefined) {
            return bgResult.data;
          }
          if (bgResult.error) {
            throw new Error(bgResult.error);
          }
        }
        console.warn('[BPF Bridge] Background bridge reported issue, attempting direct fetch fallback...', bgResult);
      } catch (e) {
        console.warn('[BPF Bridge] Background bridge exception:', e);
      }
    }

    // Direct fetch fallback
    const serverUrl = (config.serverUrl || 'https://binarypropfirm.com').replace(/\/+$/, '');
    const cleanEndpoint = endpoint.startsWith('/') ? endpoint : '/' + endpoint;
    const targetUrl = serverUrl + cleanEndpoint;

    const res = await fetch(targetUrl, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined
    });

    const data = await res.json().catch(() => ({}));
    return data;
  }

  // 8. Heartbeat Engine (Sends ping every 30s to keep dashboard connected)
  async function fetchChallengeStatus() {
    if (!config.traderId) return null;
    const accountType = detectAccountType();
    const detectedId = await scanQuotexAccountId();

    try {
      const data = await callApiViaBackground('/api/extension/heartbeat', {
        traderId: config.traderId,
        extensionVersion: EXTENSION_VERSION,
        status: 'online',
        accountType,
        detectedBrokerAccountId: detectedId,
        url: window.location.href,
        brokerTzOffset: config.brokerTzOffsetMin,
        brokerTzStr: config.brokerTzStr,
        timestamp: Date.now()
      }, 'POST');

      if (data) {
        handleServerStatusResponse(data);
      }
      return data;
    } catch (e) {
      return null;
    }
  }

  function sendHeartbeat() {
    fetchChallengeStatus();
  }

  // Instant Disconnect Beacon when tab closes or navigates away
  function sendDisconnectSignal() {
    if (!config.traderId) return;
    try {
      if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
        chrome.runtime.sendMessage({
          action: 'API_FETCH',
          endpoint: '/api/extension/disconnect',
          method: 'POST',
          serverUrl: config.serverUrl || 'https://binarypropfirm.com',
          body: {
            traderId: config.traderId,
            timestamp: Date.now()
          }
        });
      }
    } catch (e) {}
  }

  window.addEventListener('beforeunload', sendDisconnectSignal);
  window.addEventListener('pagehide', sendDisconnectSignal);

  // 9. Parse Quotex Trade History Table & Mobile Cards from Document with Turbo/Timeframe Support
  function findUniversalQuotexTradeRows(doc) {
    let rows = Array.from(doc.querySelectorAll(
      'table tbody tr, .trades-table__row, [class*="trades-table"] [class*="row"], [class*="deals-list"] > div, [class*="deal-item"], [class*="trade-item"], [class*="trades-list"] > div, [class*="trade-history"] [class*="item"]'
    ));
    if (rows.length === 0) {
      rows = Array.from(doc.querySelectorAll('[class*="table"] [class*="row"]'));
    }

    // Remove ancestor wrapper elements that contain smaller matched rows (prevents merging multiple mobile cards)
    if (rows.length > 1) {
      rows = rows.filter(r => !rows.some(other => other !== r && r.contains(other)));
    }

    // Filter out rows that accidentally contain multiple trade UUIDs (parent list wrapper)
    rows = rows.filter(r => {
      const txt = r.innerText || '';
      const uuids = txt.match(/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}/gi);
      return !uuids || uuids.length <= 1;
    });

    // Universal UUID Card Fallback for Mobile Quotex & obfuscated CSS builds
    if (rows.length === 0) {
      const candidates = Array.from(doc.querySelectorAll('tr, li, article, div')).filter(el => {
        if (el.closest && el.closest('#bpf-sync-widget-root')) return false;
        const txt = el.innerText || '';
        if (txt.length < 30 || txt.length > 1500) return false;
        const uuids = txt.match(/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}/gi);
        if (!uuids || uuids.length !== 1) return false;
        const hasDate = /\d{1,2}[\/\.-]\d{1,2}[\/\.-]\d{4}/.test(txt);
        const hasMoney = /[$€₹৳]/.test(txt);
        return hasDate && hasMoney;
      });
      // Keep only the innermost card element for each single UUID
      rows = candidates.filter(el => !candidates.some(child => child !== el && el.contains(child)));
    }

    return rows;
  }

  function parseQuotexTradesFromDoc(doc, forcedAccountType) {
    const trades = [];
    const docSelectedAcct = detectTradesPageSelectedAccount(doc);
    const accountType = docSelectedAcct || forcedAccountType || detectAccountType();
    const activeOffsetMin = scanQuotexBrokerTimezone(doc === document ? document : undefined);

    const rows = findUniversalQuotexTradeRows(doc);

    rows.forEach((row) => {
      const text = row.innerText || '';
      if (text.includes('Asset') && text.includes('Profit') && !text.includes('$') && !text.includes('€') && !text.includes('OTC')) return;

      const cells = Array.from(row.querySelectorAll('td, [class*="col"], [class*="cell"]'));
      const hasTradeCurrency = /([A-Z]{2,5}\/[A-Z]{2,5}|OTC|[a-f0-9]{8}-[a-f0-9]{4}-)/i.test(text);
      const hasQuoteOrAmount = /\d+\.?\d*\s*[$€₹৳]/.test(text) || /[$€₹৳]\s*\d+\.?\d*/.test(text);

      if (cells.length < 5 && (!hasTradeCurrency || !hasQuoteOrAmount)) return;

      try {
        // A. Asset
        let asset = '';
        const pairMatch = text.match(/([A-Z]{2,5}\/[A-Z]{2,5}(\s*\(?OTC\)?)?|[A-Z]{6}(\s*\(?OTC\)?)?|[A-Za-z0-9]+\s*\(OTC\))/i);
        if (pairMatch) {
          asset = pairMatch[0].trim();
        } else if (cells[0]) {
          asset = (cells[0].innerText || '').split('\n')[0].trim();
        }

        // B. Ticket ID & Payout %
        let ticketId = '';
        let payout = '';
        const uuidMatch = text.match(/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}/i);
        if (uuidMatch) ticketId = uuidMatch[0].toLowerCase();
        
        // Match exact Quotex payout percentage (e.g. 93%, 92%, 89%, 85%)
        const payoutMatch = text.match(/\b(\d{1,3})\s*%/);
        if (payoutMatch) payout = `${payoutMatch[1]}%`;

        if (!payout) {
          cells.forEach(c => {
            const m = (c.innerText || '').match(/\b(\d{1,3})\s*%/);
            if (m && !payout) payout = `${m[1]}%`;
          });
        }

        // C & D. Opening & Closing Quotes and Timestamps
        let openQuote = '';
        let openTime = '';
        let closeQuote = '';
        let closeTime = '';

        const allTimeMatches = Array.from(text.matchAll(/\d{1,2}[\/\.-]\d{1,2}[\/\.-]\d{4},?\s*\d{1,2}:\d{1,2}:\d{1,2}/g)).map(m => m[0]);
        if (allTimeMatches.length >= 1) openTime = allTimeMatches[0];
        if (allTimeMatches.length >= 2) closeTime = allTimeMatches[1];

        cells.forEach(c => {
          const cTxt = c.innerText || '';
          const timeMatch = cTxt.match(/\d{1,2}[\/\.-]\d{1,2}[\/\.-]\d{4},?\s*\d{1,2}:\d{1,2}:\d{1,2}/);
          if (timeMatch && !openTime) {
            openTime = timeMatch[0];
          } else if (timeMatch && !closeTime && timeMatch[0] !== openTime) {
            closeTime = timeMatch[0];
          }
        });

        // Mobile labeled format ("Opening quote ... 1337.26 26/11/2026") & Desktop cell format ("288.463\n28/05/2026")
        const openQMatch = text.match(/Opening\s*quote[\s:.\-]*(\d+\.?\d*)/i);
        if (openQMatch) openQuote = openQMatch[1];
        const closeQMatch = text.match(/Closing\s*quote[\s:.\-]*(\d+\.?\d*)/i);
        if (closeQMatch) closeQuote = closeQMatch[1];

        if (!openQuote || !closeQuote) {
          const quoteBeforeTime = Array.from(
            text.matchAll(/(?:^|[\s\n\r])(\d+\.\d+)\s+\d{1,2}[\/\.-]\d{1,2}[\/\.-]\d{4}/g)
          ).map(m => m[1]);
          if (!openQuote && quoteBeforeTime.length >= 1) openQuote = quoteBeforeTime[0];
          if (!closeQuote && quoteBeforeTime.length >= 2) closeQuote = quoteBeforeTime[1];
        }

        // E & F. Amount & Profit (Mobile Card Layout vs Desktop Table Layout)
        let amount = 0;
        let profit = 0;
        const hasMobileAmountLabel = /\bAmount\b/i.test(text);

        if (hasMobileAmountLabel) {
          // Mobile Card Layout: Profit is in card header ("USD/NGN (OTC) 1.89 $"), Amount is at bottom ("Amount ... ↑ 1.00 $")
          const amtMatch = text.match(/Amount[\s:.\-↑↓▲▼]*(\d+\.?\d*)\s*[$€₹৳]/i) ||
                           text.match(/Amount[\s:.\-↑↓▲▼]*[$€₹৳]\s*(\d+\.?\d*)/i);
          if (amtMatch) {
            amount = parseFloat(amtMatch[1]);
          }
          const profLabelMatch = text.match(/Profit[\s:.\-]*(\d+\.?\d*)\s*[$€₹৳]/i) ||
                                 text.match(/Profit[\s:.\-]*[$€₹৳]\s*(\d+\.?\d*)/i);
          if (profLabelMatch) {
            profit = parseFloat(profLabelMatch[1]);
          } else {
            // Strip the "Amount ... $" segment and extract header Profit money value
            const textWithoutAmount = text.replace(/Amount[\s:.\-↑↓▲▼]*(?:\d+\.?\d*\s*[$€₹৳]|[$€₹৳]\s*\d+\.?\d*)/i, '');
            const remMoney = Array.from(textWithoutAmount.matchAll(/(?:(\d+\.?\d*)\s*[$€₹৳]|[$€₹৳]\s*(\d+\.?\d*))/g))
              .map(m => parseFloat(m[1] || m[2]));
            if (remMoney.length > 0) {
              profit = remMoney[0];
            }
          }
        } else {
          // Desktop Table Layout: Columns are [Asset, Info, Chart, Open, Close, IP, Amount, Profit]
          const allMoneyMatches = Array.from(text.matchAll(/(?:(\d+\.?\d*)\s*[$€₹৳]|[$€₹৳]\s*(\d+\.?\d*))/g))
            .map(m => parseFloat(m[1] || m[2]));
          if (allMoneyMatches.length >= 2) {
            amount = allMoneyMatches[0];
            profit = allMoneyMatches[allMoneyMatches.length - 1];
          } else if (allMoneyMatches.length === 1) {
            amount = allMoneyMatches[0];
          }
          const lastCell = cells[cells.length - 1];
          if (lastCell && !/\bAmount\b/i.test(lastCell.innerText || '')) {
            const profMatch = (lastCell.innerText || '').match(/(\d+\.?\d*)\s*[$€₹৳]/) ||
                              (lastCell.innerText || '').match(/[$€₹৳]\s*(\d+\.?\d*)/);
            if (profMatch) profit = parseFloat(profMatch[1]);
          }
        }

        // Direction (CALL vs PUT) — check explicit arrows/icons first (avoid flag SVG or red loss text false positives!)
        let direction = 'CALL';
        const htmlLower = (row.innerHTML || '').toLowerCase();
        const hasDownArrow = text.includes('↓') || text.includes('▼') ||
          /(?:arrow-down|icon-down|caret-down|deal-down|trades-table__direction--down|direction-down|\bput\b)/.test(htmlLower);
        const hasUpArrow = text.includes('↑') || text.includes('▲') ||
          /(?:arrow-up|icon-up|caret-up|deal-up|trades-table__direction--up|direction-up|\bcall\b)/.test(htmlLower);

        if (hasDownArrow && !hasUpArrow) {
          direction = 'PUT';
        } else if (hasUpArrow && !hasDownArrow) {
          direction = 'CALL';
        } else if (openQuote && closeQuote) {
          const oQ = parseFloat(openQuote);
          const cQ = parseFloat(closeQuote);
          if (oQ > 0 && cQ > 0 && Math.abs(oQ - cQ) >= 0.000001) {
            if (profit > amount) {
              direction = cQ > oQ ? 'CALL' : 'PUT';
            } else if (profit === 0 && amount > 0) {
              direction = cQ < oQ ? 'CALL' : 'PUT';
            }
          }
        }

        // Result (WIN / LOSS / REFUND)
        let result = 'LOSS';
        const isTieOrRefund = (amount > 0 && Math.abs(profit - amount) < 0.005) ||
                              (openQuote && closeQuote && openQuote !== '0.00' && Math.abs(parseFloat(openQuote) - parseFloat(closeQuote)) < 0.000001) ||
                              text.toLowerCase().includes('refund') || text.toLowerCase().includes('tie') || text.toLowerCase().includes('equal');

        if (isTieOrRefund) {
          result = 'REFUND';
        } else if (profit > amount) {
          result = 'WIN';
        } else {
          result = 'LOSS';
        }

        // Calculate exact payout % from actual profit/amount if DOM percentage was not found
        if (!payout && amount > 0 && profit > 0) {
          let calculatedRate = 0;
          if (profit > amount) {
            // Gross return format: e.g. $1.93 on $1.00 stake = 93%, $3.86 on $2.00 = 93%, $5.76 on $3.00 = 92%
            calculatedRate = Math.round(((profit - amount) / amount) * 100);
          } else {
            // Net profit format: e.g. $0.93 on $1.00 stake = 93%
            calculatedRate = Math.round((profit / amount) * 100);
          }
          if (calculatedRate >= 40 && calculatedRate <= 100) {
            payout = `${calculatedRate}%`;
          }
        }

        // Fallback unique ticketId
        if (!ticketId && openTime && asset) {
          ticketId = 'qx_' + btoa(`${asset}_${openTime}_${amount}`).replace(/[^a-zA-Z0-9]/g, '').substring(0, 24);
        }

        // Calculate accurate UTC timestamps
        const openTimestamp = parseQuotexTimestampInUtc(openTime, activeOffsetMin);
        const closeTimestamp = parseQuotexTimestampInUtc(closeTime, activeOffsetMin);
        const openTimeIso = openTimestamp > 0 ? new Date(openTimestamp).toISOString() : '';
        const closeTimeIso = closeTimestamp > 0 ? new Date(closeTimestamp).toISOString() : '';

        // Calculate trade duration & timeframe (e.g. 5s turbo, 15s, 1m)
        let durationSeconds = 60;
        if (openTimestamp > 0 && closeTimestamp > 0 && closeTimestamp >= openTimestamp) {
          durationSeconds = Math.max(1, Math.round((closeTimestamp - openTimestamp) / 1000));
        }
        const timeframe = durationSeconds < 60 ? `${durationSeconds}s` : `${Math.round(durationSeconds / 60)}m`;

        if (asset && (openTime || amount > 0)) {
          trades.push({
            ticketId,
            asset,
            payout: payout || '85%',
            direction,
            openQuote: openQuote || '0.00',
            openTime: openTime || new Date().toLocaleString(),
            openTimestamp: openTimestamp || Date.now(),
            openTimeIso: openTimeIso || new Date().toISOString(),
            closeQuote: closeQuote || '0.00',
            closeTime: closeTime || new Date().toLocaleString(),
            closeTimestamp: closeTimestamp || 0,
            closeTimeIso: closeTimeIso || '',
            durationSeconds,
            timeframe,
            amount: amount || 1.0,
            profit: profit || 0.0,
            result,
            accountType,
            brokerTzOffset: activeOffsetMin,
            brokerTzStr: config.brokerTzStr
          });
        }
      } catch (rowErr) {
        console.warn('[BPF Sync] Error parsing trade row:', rowErr);
      }
    });

    return { trades, accountType };
  }

  function buildQuotexPageUrl(currentUrl, page, acctType) {
    try {
      const u = new URL(currentUrl);
      u.searchParams.set('page', String(page));
      if (acctType) {
        u.searchParams.set('account', acctType);
      }
      return u.toString();
    } catch (e) {
      const origin = window.location.origin;
      return `${origin}/en/trades?page=${page}&account=${acctType || 'demo'}`;
    }
  }

  // 10. Multi-Page Auto-Pagination Scanner (With Demo Auto-Switch & Timezone Fallback Forwarding)
  async function collectAllChallengeTrades(acctType, challengeStartTime, isReactivated = false) {
    const allCollectedTrades = [];
    const seenTicketIds = new Set();
    let pagesScanned = 0;
    let liveAccountSelectedWarning = false;
    const SAFETY_GRACE_BUFFER_MS = 5 * 60 * 1000; // 5 minutes grace window for initial fresh challenges
    const effectiveMinTime = isReactivated ? challengeStartTime : (challengeStartTime - SAFETY_GRACE_BUFFER_MS);

    // If user is on /en/trades with "Live Account" selected, attempt auto-switching to "Demo Account" first
    let currentFilterAcct = detectTradesPageSelectedAccount(document);
    if (currentFilterAcct === 'live') {
      const switched = await ensureDemoAccountSelectedOnTradesPage();
      currentFilterAcct = detectTradesPageSelectedAccount(document);
      if (switched || currentFilterAcct === 'demo') {
        acctType = 'demo';
        updateWidgetStatus();
      }
    }

    // Parse Page 1 from currently rendered DOM
    let page1 = parseQuotexTradesFromDoc(document, acctType);
    pagesScanned++;

    // If still showing Live Account on screen, try fetching ?page=1&account=demo directly to see if Demo trades are returned
    if (currentFilterAcct === 'live') {
      liveAccountSelectedWarning = true;
      const liveTickets = new Set((page1.trades || []).map(t => t.ticketId).filter(Boolean));
      try {
        const demoUrl = buildQuotexPageUrl(window.location.href, 1, 'demo');
        const demoRes = await fetch(demoUrl, { credentials: 'include' });
        if (demoRes.ok) {
          const demoHtml = await demoRes.text();
          const demoDoc = new DOMParser().parseFromString(demoHtml, 'text/html');
          const fetchedFilter = detectTradesPageSelectedAccount(demoDoc);
          const demoParsed = parseQuotexTradesFromDoc(demoDoc, 'demo');
          const distinctDemoTrades = (demoParsed.trades || []).filter(t => t.ticketId && !liveTickets.has(t.ticketId));
          if (fetchedFilter === 'demo' || distinctDemoTrades.length > 0) {
            page1 = { trades: distinctDemoTrades.map(t => ({ ...t, accountType: 'demo' })), accountType: 'demo' };
            acctType = 'demo';
            liveAccountSelectedWarning = false;
          }
        }
      } catch (e) {}
    }

    // If still locked onto Live Account, return immediately with liveAccountSelectedWarning so user gets clear instructions
    if (liveAccountSelectedWarning) {
      return { trades: [], pagesScanned, liveAccountSelectedWarning: true, effectiveAccountType: 'live' };
    }

    let reachedOlderTrades = false;

    for (const t of page1.trades) {
      if (!t.ticketId) continue;
      if (challengeStartTime && t.openTimestamp && t.openTimestamp < effectiveMinTime) {
        reachedOlderTrades = true;
        continue;
      }
      if (!seenTicketIds.has(t.ticketId)) {
        seenTicketIds.add(t.ticketId);
        allCollectedTrades.push(t);
      }
    }

    // Fallback: If Page 1 has recent trades (within 14h of challengeStartTime) that were filtered out only by client clock/offset,
    // forward them to the server so server.js performs authoritative UTC verification and returns exact Bengali diagnostics!
    if (allCollectedTrades.length === 0 && page1.trades.length > 0 && challengeStartTime) {
      const tzWindowMin = challengeStartTime - (14 * 60 * 60 * 1000);
      const nearCandidates = page1.trades.filter(t => t.ticketId && t.openTimestamp >= tzWindowMin);
      if (nearCandidates.length > 0) {
        return { trades: nearCandidates, pagesScanned, effectiveAccountType: acctType };
      }
    }

    // If Page 1 already encountered older trades or has few trades, no need to paginate
    if (reachedOlderTrades || page1.trades.length < 15) {
      return { trades: allCollectedTrades, pagesScanned, effectiveAccountType: acctType };
    }

    // Fetch older pages (page 2 up to 20) until reaching trades before challenge start
    const maxPages = 20;
    for (let page = 2; page <= maxPages; page++) {
      try {
        const pageUrl = buildQuotexPageUrl(window.location.href, page, acctType);
        const res = await fetch(pageUrl, { credentials: 'include' });
        if (!res.ok) break;

        const html = await res.text();
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const pageResult = parseQuotexTradesFromDoc(doc, acctType);

        if (!pageResult.trades || pageResult.trades.length === 0) {
          break;
        }

        pagesScanned++;
        let pageHasOlder = false;

        for (const t of pageResult.trades) {
          if (!t.ticketId) continue;
          if (challengeStartTime && t.openTimestamp && t.openTimestamp < effectiveMinTime) {
            pageHasOlder = true;
            continue;
          }
          if (!seenTicketIds.has(t.ticketId)) {
            seenTicketIds.add(t.ticketId);
            allCollectedTrades.push(t);
          }
        }

        if (pageHasOlder) {
          break; // Reached trades before challenge start
        }

        await new Promise(r => setTimeout(r, 150));
      } catch (err) {
        console.warn(`[BPF Sync] Error during pagination scan on page ${page}:`, err);
        break;
      }
    }

    return { trades: allCollectedTrades, pagesScanned, effectiveAccountType: acctType };
  }

  // 11. Send Trades to Prop Firm Server (via Background Bridge to bypass page CSP)
  async function postTradesToServer(trades, accountType) {
    if (!config.traderId) {
      showToast('ত্রুটি: Trader ID সেট করা নেই! এক্সটেনশনে Trader ID লিখুন।', 'error');
      return { success: false, message: 'Trader ID not set' };
    }

    let detectedId = detectedQuotexAccountId;
    if (!detectedId) {
      try {
        const urlParams = new URLSearchParams(window.location.search);
        detectedId = urlParams.get('detected_id') || urlParams.get('quotex_id');
      } catch (e) {}
    }
    if (!detectedId) {
      try {
        detectedId = window.localStorage.getItem('bpf_quotex_account_id') || window.sessionStorage.getItem('bpf_quotex_account_id');
      } catch (e) {}
    }
    if (!detectedId) {
      detectedId = await scanQuotexAccountId();
    }
    if (!detectedId && typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      try {
        const stored = await new Promise(r => chrome.storage.local.get(['quotex_detected_account_id'], r));
        if (stored && stored.quotex_detected_account_id) {
          detectedId = stored.quotex_detected_account_id;
        }
      } catch (e) {}
    }

    const payload = {
      traderId: config.traderId,
      extensionVersion: EXTENSION_VERSION,
      accountType,
      source: 'quotex',
      detectedBrokerAccountId: detectedId ? String(detectedId).replace(/[^0-9]/g, '') : null,
      brokerTzOffset: config.brokerTzOffsetMin,
      brokerTzStr: config.brokerTzStr,
      clientTzOffset: new Date().getTimezoneOffset(),
      clientTimezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Dhaka',
      trades
    };

    return await callApiViaBackground('/api/extension/sync-trades', payload, 'POST');
  }

  function waitForTradesTable(callback, maxAttempts = 30) {
    let attempts = 0;
    const interval = setInterval(() => {
      attempts++;
      const rows = findUniversalQuotexTradeRows(document);
      const noData = document.querySelector('.no-data, [class*="no-data"], [class*="empty"]');

      if (rows.length > 0 || noData || attempts >= maxAttempts) {
        clearInterval(interval);
        callback();
      }
    }, 250);
  }

  // 12. Manual / Auto Sync Handler on /en/trades Page
  async function runManualTradeSync() {
    if (isSyncing) return;
    if (isExtensionLocked) {
      showToast(lockReason || '⚠️ আপনার চ্যালেঞ্জটি বর্তমানে বন্ধ/নিষ্ক্রিয় রয়েছে। এক্সটেনশন কোনো ট্রেড সিঙ্ক করবে না।', 'error');
      return;
    }

    const btn = document.getElementById('bpfSyncBtn');

    // Quotex Account ID Verification before parsing trades
    const detectedId = await scanQuotexAccountId(true);
    if (!currentRegisteredBrokerAccountId) {
      try {
        await fetchChallengeStatus();
      } catch (e) {}
    }

    const matchCheck = verifyQuotexAccountIdMatch(detectedId, currentRegisteredBrokerAccountId);
    if (matchCheck.isMismatch) {
      showAccountMismatchModal(matchCheck.cleanReg, matchCheck.cleanDet);
      showToast('⚠️ Quotex Account ID মিলছে না! ট্রেড সিঙ্ক বন্ধ রাখা হয়েছে।', 'error');
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = `<span>⚠️ ID Mismatch</span>`;
        btn.style.background = '#4a1515';
        btn.style.borderColor = '#ff5252';
        btn.style.color = '#ff8a80';
      }
      return;
    }

    isSyncing = true;
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = '<span>⏳ স্ক্যান ও সিঙ্ক হচ্ছে...</span>';
    }

    loadConfig(async () => {
      scanQuotexBrokerTimezone();

      if (!currentChallengeStartTime) {
        try {
          await fetchChallengeStatus();
        } catch (e) {}
      }

      const initialAcctType = detectAccountType();
      const scanRes = await collectAllChallengeTrades(initialAcctType, currentChallengeStartTime, currentIsReactivated);
      const trades = scanRes.trades;
      const pagesScanned = scanRes.pagesScanned;
      const acctType = scanRes.effectiveAccountType || initialAcctType;

      if (scanRes.liveAccountSelectedWarning) {
        showToast('⚠️ আপনার Quotex-এ বর্তমানে "Live Account" সিলেক্ট করা আছে! উপরে ডানপাশে বা "Account Type" অপশন থেকে "Demo Account" সিলেক্ট করে আবার ⚡ Sync Trades চাপুন।', 'error');
        if (btn) {
          btn.disabled = false;
          setSyncBtnText('⚡ Sync Trades');
        }
        isSyncing = false;
        return;
      }

      if (!trades || trades.length === 0) {
        showToast('ℹ️ চ্যালেঞ্জ শুরু হওয়ার পরের কোনো নতুন ট্রেড পাওয়া যায়নি। নতুন ট্রেড নেওয়ার পর পুনরায় চেষ্টা করুন।', 'info');
        if (btn) {
          btn.disabled = false;
          setSyncBtnText('⚡ Sync Trades');
        }
        isSyncing = false;
        return;
      }

      try {
        const result = await postTradesToServer(trades, acctType);

        if (btn) {
          btn.disabled = false;
          setSyncBtnText('✅ Synced');
          setTimeout(() => {
            if (btn) setSyncBtnText('⚡ Sync Trades');
          }, 3500);
        }

        if (result && result.accountMismatch) {
          isAccountIdMismatch = true;
          clearAllStoredQuotexIds();
          showAccountMismatchModal(result.registeredBrokerAccountId, result.detectedBrokerAccountId);
          showToast('⚠️ Quotex Account ID মিলছে না! সিঙ্ক ব্লক করা হয়েছে।', 'error');
          if (btn) {
            btn.innerHTML = `<span>⚠️ ID Mismatch</span>`;
            btn.style.background = '#4a1515';
            btn.style.borderColor = '#ff5252';
            btn.style.color = '#ff8a80';
          }
          return;
        }

        if (result && (result.isDisqualified || result.noActiveChallenge)) {
          handleServerStatusResponse(result);
          showToast('⚠️ ' + (result.message || 'চ্যালেঞ্জ বন্ধ থাকায় এক্সটেনশন কোনো ট্রেড গ্রহণ করবে না।'), 'error');
        } else if (result && result.success) {
          handleServerStatusResponse({ active: true, ...result });
          trades.forEach(t => syncedTicketsCache.add(t.ticketId));
          saveSyncedCache();

          // Immediately send updated heartbeat so dashboard shows online & paired instantly
          sendHeartbeat();

          let toastMsg = '';
          if (result.addedCount > 0) {
            toastMsg = `✅ ${result.addedCount} টি নতুন চ্যালেঞ্জ ট্রেড সফলভাবে সিঙ্ক হয়েছে! ${pagesScanned > 1 ? `(${pagesScanned} টি পেজ স্ক্যান করা হয়েছে)` : ''}`;
            if (result.filteredOldCount > 0) {
              toastMsg += ` (চ্যালেঞ্জ শুরুর পূর্বের পুরনো ${result.filteredOldCount} টি ট্রেড বাদ দেওয়া হয়েছে)`;
            }
          } else if (result.filteredOldCount > 0 && result.addedCount === 0) {
            toastMsg = `ℹ️ কোনো নতুন ট্রেড পাওয়া যায়নি। প্রাপ্ত ${result.filteredOldCount}টি ট্রেড চ্যালেঞ্জ সক্রিয় হওয়ার পূর্বের। নতুন ট্রেড নিন।`;
          } else if (result.duplicateCount > 0 && result.addedCount === 0) {
            toastMsg = `✅ সকল ${trades.length} টি ট্রেড ইতিমধ্যে সেভ রয়েছে (ডুপ্লিকেট এড়ানো হয়েছে)।`;
          } else {
            toastMsg = result.message || 'ট্রেড হিস্টোরি সিঙ্ক সম্পন্ন হয়েছে!';
          }

          showToast(toastMsg, result.addedCount > 0 ? 'success' : 'info');
        } else {
          showToast(result?.message || 'সিঙ্ক ব্যর্থ হয়েছে।', 'error');
        }
      } catch (err) {
        if (btn) {
          btn.disabled = false;
          setSyncBtnText('⚡ Sync Trades');
        }
        showToast('সার্ভার কানেকশন ত্রুটি: ' + err.message, 'error');
      } finally {
        isSyncing = false;
      }
    });
  }

  // 13. Auto-Sync on /en/trades Page Load
  function handleTradesPageAutoSync() {
    if (!window.location.pathname.includes('/trades')) return;
    if (isExtensionLocked) return;

    const isPending = sessionStorage.getItem('bpf_auto_sync_target') === 'true';
    if (isPending || config.autoSync) {
      sessionStorage.removeItem('bpf_auto_sync_target');

      const btn = document.getElementById('bpfSyncBtn');
      if (btn) {
        btn.disabled = true;
        setSyncBtnText('⏳ ট্রেড সিঙ্ক হচ্ছে...');
      }

      waitForTradesTable(() => {
        setTimeout(() => {
          runManualTradeSync();
        }, 600);
      });
    }
  }

  // 14. Message Listener from Popup
  if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((req, sender, sendResponse) => {
      if (req.action === 'FORCE_RESCAN_ID') {
        clearAllStoredQuotexIds();
        scanQuotexAccountId(true).then((newId) => {
          sendResponse({ success: true, detectedId: newId });
        });
        return true;
      }

      if (req.action === 'TRIGGER_SYNC') {
        if (isExtensionLocked) {
          sendResponse({ success: false, error: lockReason || 'আপনার চ্যালেঞ্জটি বন্ধ বা বাতিল রয়েছে।' });
          return true;
        }

        scanQuotexAccountId(true).then((detectedId) => {
          const matchCheck = verifyQuotexAccountIdMatch(detectedId, currentRegisteredBrokerAccountId);
          if (matchCheck.isMismatch) {
            showAccountMismatchModal(matchCheck.cleanReg, matchCheck.cleanDet);
            sendResponse({
              success: false,
              accountMismatch: true,
              error: `Quotex Account ID মিলছে না! চ্যালেঞ্জ ID: ${matchCheck.cleanReg}, লগইনকৃত ID: ${matchCheck.cleanDet}`
            });
            return;
          }

          if (!window.location.pathname.includes('/trades')) {
            sessionStorage.setItem('bpf_auto_sync_target', 'true');
            window.location.href = `${window.location.origin}/en/trades?page=1&account=demo${detectedId ? `&detected_id=${detectedId}` : ''}`;
            sendResponse({ success: true, message: 'Demo Trades অপশনে নেওয়া হচ্ছে...' });
          } else {
            const initialAcct = detectAccountType();
            collectAllChallengeTrades(initialAcct, currentChallengeStartTime, currentIsReactivated).then((scanRes) => {
              if (scanRes.liveAccountSelectedWarning) {
                const liveErrMsg = '⚠️ বর্তমানে Quotex-এ "Live Account" সিলেক্ট করা আছে! "Account Type" থেকে "Demo Account" সিলেক্ট করে আবার Sync চাপুন।';
                showToast(liveErrMsg, 'error');
                sendResponse({ success: false, error: liveErrMsg });
                return;
              }
              const { trades, pagesScanned } = scanRes;
              const acct = scanRes.effectiveAccountType || initialAcct;
              if (!trades || trades.length === 0) {
                sendResponse({ success: false, error: 'চ্যালেঞ্জের কোনো নতুন ট্রেড পাওয়া যায়নি।' });
                return;
              }
              postTradesToServer(trades, acct).then(res => {
                if (res && res.accountMismatch) {
                  showAccountMismatchModal(res.registeredBrokerAccountId, res.detectedBrokerAccountId);
                  sendResponse({ success: false, accountMismatch: true, error: res.message });
                  return;
                }
                if (res && res.success) {
                  trades.forEach(t => syncedTicketsCache.add(t.ticketId));
                  saveSyncedCache();
                  sendHeartbeat();
                }
                sendResponse({ ...res, count: trades.length, pagesScanned });
              }).catch(err => {
                sendResponse({ success: false, error: err.message });
              });
            }).catch(err => {
              sendResponse({ success: false, error: err.message });
            });
          }
        });
        return true;
      }
    });
  }

  // 15. Initialization
  function startExtension() {
    loadConfig(() => {
      const isSettingsPage = window.location.pathname.includes('/settings');
      const urlParams = new URLSearchParams(window.location.search);
      const isForceRescan = urlParams.get('force_rescan') === 'true' || urlParams.get('rescan') === 'true';

      if (isForceRescan) {
        clearAllStoredQuotexIds();
      }

      initLiveDomIdObserver();
      scanQuotexBrokerTimezone();

      if (isSettingsPage || isForceRescan) {
        scanQuotexAccountId(true);
        [300, 700, 1500, 2500, 4000].forEach(delay => {
          setTimeout(() => {
            scanQuotexAccountId(true);
          }, delay);
        });
      } else {
        scanQuotexAccountId();
      }

      injectWidget();
      sendHeartbeat();

      if (heartbeatTimer) clearInterval(heartbeatTimer);
      heartbeatTimer = setInterval(sendHeartbeat, 30000);

      if (tzScanTimer) clearInterval(tzScanTimer);
      tzScanTimer = setInterval(scanQuotexBrokerTimezone, 15000);

      setInterval(() => scanQuotexAccountId(), 45000);

      if (window.location.pathname.includes('/trades')) {
        setTimeout(() => {
          if (!isExtensionLocked) {
            handleTradesPageAutoSync();
          }
        }, 800);
      }
    });
  }

  if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', startExtension);
  } else {
    startExtension();
  }
})();
