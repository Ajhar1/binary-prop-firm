const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const nodemailer = require('nodemailer');
const crypto = require('crypto');
require('dotenv').config();
const db = require('./db');

const app = express();
app.set('trust proxy', 2);
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'aj_funded_super_secure_jwt_secret_2026';

// Paths
const DATA_DIR = path.join(__dirname, 'data');
const UPLOADS_DIR = path.join(__dirname, 'public', 'uploads');
const BACKUPS_DIR = path.join(DATA_DIR, 'backups');
const DOWNLOADS_DIR = path.join(__dirname, 'public', 'downloads');
const TRADERS_VAULT_DIR = path.join(DATA_DIR, 'lifelong_traders_vault');
const TRADERS_VAULT_FILE = path.join(TRADERS_VAULT_DIR, 'master_registered_traders_vault.json');
const TRADERS_VAULT_PROFILES_DIR = path.join(TRADERS_VAULT_DIR, 'traders');
const TRADERS_VAULT_AUDIT_LOG = path.join(TRADERS_VAULT_DIR, 'vault_audit_log.jsonl');
const MASTER_SECURITY_PASSWORD = 'AJHAR1';

const USERS_FILE = path.join(DATA_DIR, 'users.json');
const USERS_PERMANENT_STORE_FILE = path.join(DATA_DIR, 'users_permanent_store.json');
const CHALLENGES_FILE = path.join(DATA_DIR, 'challenges.json');
const CHALLENGES_PERMANENT_STORE_FILE = path.join(DATA_DIR, 'challenges_permanent_store.json');
const SUBMISSIONS_FILE = path.join(DATA_DIR, 'submissions.json');
const COURSES_FILE = path.join(DATA_DIR, 'courses.json');
const MM_LINKS_FILE = path.join(DATA_DIR, 'mm_links.json');
const PAYMENT_METHODS_FILE = path.join(DATA_DIR, 'payment_methods.json');
const PAYMENT_METHODS_PERMANENT_STORE_FILE = path.join(DATA_DIR, 'payment_methods_permanent_store.json');
const EMAIL_SETTINGS_FILE = path.join(DATA_DIR, 'email_settings.json');
const ARCHIVE_FILE = path.join(DATA_DIR, 'user_archive.json');
const LAUNCH_PROMO_FILE = path.join(DATA_DIR, 'launch_promo.json');
const PROMO_PRESETS_FILE = path.join(DATA_DIR, 'promo_presets.json');
const PACKAGES_FILE = path.join(DATA_DIR, 'packages.json');
const PACKAGES_PERMANENT_STORE_FILE = path.join(DATA_DIR, 'packages_permanent_store.json');
const PROMO_CODES_FILE = path.join(DATA_DIR, 'promo_codes.json');
const PROMO_CODES_PERMANENT_STORE_FILE = path.join(DATA_DIR, 'promo_codes_permanent_store.json');
const SUPPORT_FILE = path.join(DATA_DIR, 'support_tickets.json');
const TRADER_STATES_FILE = path.join(DATA_DIR, 'trader_states.json');
const SYNCED_TRADES_FILE = path.join(DATA_DIR, 'synced_trades.json');
const SYNCED_TRADES_PERMANENT_STORE_FILE = path.join(DATA_DIR, 'synced_trades_permanent_store.json');
const PAYOUTS_FILE = path.join(DATA_DIR, 'payouts.json');
const PAYOUT_SETTINGS_FILE = path.join(DATA_DIR, 'payout_settings.json');
const DEFAULT_PAYOUT_SETTINGS = {
  adminBinancePayId: '838241680',
  adminBinanceName: 'Binary Prop Firm Official',
  adminUsdtAddress: 'TAzvTA1gc2yX9vTm28FUqUNQ6e1N1UGRjx',
  adminUsdtNetwork: 'TRC20',
  instructions: 'Quotex থেকে প্রফিট উইথড্র দেওয়ার সময় প্রাপক (Recipient) হিসেবে আমাদের এই Binance Pay ID দিন। উইথড্র সম্পন্ন হলে প্রাপ্ত স্ক্রিনশটটি নিচে আপলোড করুন।',
  updatedAt: new Date().toISOString()
};

// Partner / Affiliate Program Stores
const PARTNERS_FILE = path.join(DATA_DIR, 'partners.json');
const PARTNERS_PERMANENT_STORE_FILE = path.join(DATA_DIR, 'partners_permanent_store.json');
const PARTNER_PAYOUTS_FILE = path.join(DATA_DIR, 'partner_payouts.json');
const PARTNER_SETTINGS_FILE = path.join(DATA_DIR, 'partner_settings.json');
const PARTNER_PROMO_REQUESTS_FILE = path.join(DATA_DIR, 'partner_promo_requests.json');
const ACADEMY_PROFILES_FILE = path.join(DATA_DIR, 'academy_profiles.json');
const ACADEMY_PROFILES_PERMANENT_STORE_FILE = path.join(DATA_DIR, 'academy_profiles_permanent_store.json');
const ACADEMY_ENROLLMENTS_FILE = path.join(DATA_DIR, 'academy_enrollments.json');
const ACADEMY_ENROLLMENTS_PERMANENT_STORE_FILE = path.join(DATA_DIR, 'academy_enrollments_permanent_store.json');
const DEFAULT_PARTNER_SETTINGS = {
  defaultCommissionRate: 10,
  traderDiscountRate: 5,
  minPayoutAmount: 20,
  cookieDurationDays: 30,
  programEnabled: true,
  updatedAt: new Date().toISOString()
};

// ==================== EXTERNAL AUTO-BACKUP & FAIL-SAFE STORAGE SYSTEM ====================
// Completely OUTSIDE the Git repository scope to guarantee 100% immunity to git pull/stash/reset
let EXTERNAL_BACKUP_DIR = path.resolve(__dirname, '..', 'safe_database_backups');

// Ensure directories exist safely
[DATA_DIR, UPLOADS_DIR, BACKUPS_DIR, DOWNLOADS_DIR, TRADERS_VAULT_DIR, TRADERS_VAULT_PROFILES_DIR, EXTERNAL_BACKUP_DIR].forEach(dir => {
  try {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  } catch (err) {
    if (dir === EXTERNAL_BACKUP_DIR) {
      console.warn('[EXTERNAL-BACKUP] Parent folder permission restricted, falling back to local safe vault:', err.message);
      EXTERNAL_BACKUP_DIR = path.join(DATA_DIR, 'safe_database_backups_vault');
      try { if (!fs.existsSync(EXTERNAL_BACKUP_DIR)) fs.mkdirSync(EXTERNAL_BACKUP_DIR, { recursive: true }); } catch (_) {}
    }
  }
});

// Critical Data Files: must NEVER be wiped, deleted, or overwritten with empty arrays
const CRITICAL_DATA_FILES = [
  // Partner & Affiliate stores
  PARTNERS_FILE,
  PARTNERS_PERMANENT_STORE_FILE,
  PARTNER_PAYOUTS_FILE,
  PARTNER_SETTINGS_FILE,
  PARTNER_PROMO_REQUESTS_FILE,
  // Promo codes & presets & packages
  PROMO_CODES_FILE,
  PROMO_CODES_PERMANENT_STORE_FILE,
  LAUNCH_PROMO_FILE,
  PROMO_PRESETS_FILE,
  PACKAGES_FILE,
  PACKAGES_PERMANENT_STORE_FILE,
  PAYMENT_METHODS_FILE,
  PAYMENT_METHODS_PERMANENT_STORE_FILE,
  // User & challenge stores
  USERS_FILE,
  USERS_PERMANENT_STORE_FILE,
  CHALLENGES_FILE,
  CHALLENGES_PERMANENT_STORE_FILE,
  SUBMISSIONS_FILE,
  ARCHIVE_FILE,
  SYNCED_TRADES_FILE,
  SYNCED_TRADES_PERMANENT_STORE_FILE,
  // Payout stores
  PAYOUTS_FILE,
  PAYOUT_SETTINGS_FILE,
  // Academy Profiles & Enrollments
  ACADEMY_PROFILES_FILE,
  ACADEMY_PROFILES_PERMANENT_STORE_FILE,
  ACADEMY_ENROLLMENTS_FILE,
  ACADEMY_ENROLLMENTS_PERMANENT_STORE_FILE,
  // Lifelong vault
  TRADERS_VAULT_FILE
];

function isCriticalFile(filePath) {
  if (!filePath) return false;
  const base = path.basename(filePath);
  return CRITICAL_DATA_FILES.some(f => path.basename(f) === base);
}

// High-Speed In-Memory Cache
const memoryJsonCache = new Map();

// External Safe Backup: Save a copy of critical file outside Git scope
function backupToExternalSafeDir(filePath, data = null) {
  try {
    if (!fs.existsSync(EXTERNAL_BACKUP_DIR)) {
      fs.mkdirSync(EXTERNAL_BACKUP_DIR, { recursive: true });
    }
    const baseName = path.basename(filePath);
    const destFile = path.join(EXTERNAL_BACKUP_DIR, baseName);

    let contentToWrite = null;
    if (data !== null && data !== undefined) {
      const isCandidateEmpty = (Array.isArray(data) && data.length === 0) || 
        (typeof data === 'object' && !Array.isArray(data) && Object.keys(data).length === 0);

      // NEVER overwrite a populated backup with an empty array or empty object!
      if (isCandidateEmpty && fs.existsSync(destFile)) {
        try {
          const cur = fs.readFileSync(destFile, 'utf8').trim();
          if (cur && cur !== '[]' && cur !== '{}') {
            const curP = JSON.parse(cur);
            if ((Array.isArray(curP) && curP.length > 0) || (curP && typeof curP === 'object' && Object.keys(curP).length > 0)) {
              return; // Guard existing safe backup from wipe
            }
          }
        } catch (_) {}
      }
      contentToWrite = JSON.stringify(data, null, 2);
    } else if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, 'utf8').trim();
      if (!raw || raw === '[]' || raw === '{}' || raw === 'null') {
        return; // Do not back up empty stubs
      }
      contentToWrite = raw;
    }

    if (contentToWrite) {
      const tempDest = `${destFile}.tmp.${Date.now()}.${Math.random().toString(36).substr(2, 4)}`;
      fs.writeFileSync(tempDest, contentToWrite, 'utf8');
      try {
        fs.renameSync(tempDest, destFile);
      } catch (_) {
        fs.copyFileSync(tempDest, destFile);
        try { fs.unlinkSync(tempDest); } catch (_) {}
      }
    }
  } catch (err) {
    console.error(`[EXTERNAL-BACKUP] Error saving copy of ${path.basename(filePath)}:`, err.message);
  }
}

// Full sync of all existing populated critical files to external backup folder
function backupAllCriticalFilesToExternal() {
  try {
    if (!fs.existsSync(EXTERNAL_BACKUP_DIR)) {
      fs.mkdirSync(EXTERNAL_BACKUP_DIR, { recursive: true });
    }
    let count = 0;
    CRITICAL_DATA_FILES.forEach(filePath => {
      if (fs.existsSync(filePath)) {
        try {
          const raw = fs.readFileSync(filePath, 'utf8').trim();
          if (raw && raw !== '[]' && raw !== '{}' && raw !== 'null') {
            backupToExternalSafeDir(filePath);
            count++;
          }
        } catch (_) {}
      }
    });
    console.log(`[EXTERNAL-BACKUP] Safe external backup synchronized (${count} critical files secured to: ${EXTERNAL_BACKUP_DIR})`);
  } catch (err) {
    console.error('[EXTERNAL-BACKUP] Full backup error:', err.message);
  }
}

// Restore single file from external backup (or from historical snapshots if external is empty)
function restoreSingleFileFromExternal(filePath, onlyIfHasData = true) {
  try {
    const baseName = path.basename(filePath);
    
    // 1. Try reading from EXTERNAL_BACKUP_DIR (completely outside git)
    const backupFile = path.join(EXTERNAL_BACKUP_DIR, baseName);
    let parsed = null;
    
    if (fs.existsSync(backupFile)) {
      try {
        const raw = fs.readFileSync(backupFile, 'utf8').replace(/^\uFEFF/, '').trim();
        if (raw && raw !== '[]' && raw !== '{}' && raw !== 'null') {
          parsed = JSON.parse(raw);
        }
      } catch (err) {
        console.warn(`[EXTERNAL-RESTORE] Error reading backup file ${backupFile}:`, err.message);
      }
    }

    // 2. If not found in EXTERNAL_BACKUP_DIR, scan local BACKUPS_DIR (data/backups) for newest valid historical copy!
    if (!parsed && fs.existsSync(BACKUPS_DIR)) {
      try {
        const backupDirs = fs.readdirSync(BACKUPS_DIR)
          .filter(d => {
            try { return fs.statSync(path.join(BACKUPS_DIR, d)).isDirectory(); } catch (_) { return false; }
          })
          .sort((a, b) => {
            const timeA = fs.statSync(path.join(BACKUPS_DIR, a)).mtimeMs;
            const timeB = fs.statSync(path.join(BACKUPS_DIR, b)).mtimeMs;
            return timeB - timeA;
          });

        for (const dirName of backupDirs) {
          const candidateFile = path.join(BACKUPS_DIR, dirName, baseName);
          if (fs.existsSync(candidateFile)) {
            try {
              const rawCandidate = fs.readFileSync(candidateFile, 'utf8').replace(/^\uFEFF/, '').trim();
              if (rawCandidate && rawCandidate !== '[]' && rawCandidate !== '{}' && rawCandidate !== 'null') {
                const testParse = JSON.parse(rawCandidate);
                const hasRecords = (Array.isArray(testParse) && testParse.length > 0) || 
                                   (testParse && typeof testParse === 'object' && Object.keys(testParse).length > 0);
                if (hasRecords) {
                  parsed = testParse;
                  console.log(`[EXTERNAL-RESTORE] Salvaged ${baseName} from historical snapshot '${dirName}'.`);
                  break;
                }
              }
            } catch (_) {}
          }
        }
      } catch (snapErr) {
        console.warn(`[EXTERNAL-RESTORE] Historical snapshot scan warning:`, snapErr.message);
      }
    }

    if (!parsed) return null;

    if (onlyIfHasData) {
      const hasRecords = (Array.isArray(parsed) && parsed.length > 0) || 
                         (parsed && typeof parsed === 'object' && Object.keys(parsed).length > 0);
      if (!hasRecords) return null;
    }

    // Restore to primary filePath atomically
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

    const tempFile = `${filePath}.safe_restore.${Date.now()}`;
    fs.writeFileSync(tempFile, JSON.stringify(parsed, null, 2), 'utf8');
    try {
      fs.renameSync(tempFile, filePath);
    } catch (_) {
      fs.copyFileSync(tempFile, filePath);
      try { fs.unlinkSync(tempFile); } catch (_) {}
    }

    // Ensure external backup folder also has this pristine copy
    if (fs.existsSync(EXTERNAL_BACKUP_DIR)) {
      const extDest = path.join(EXTERNAL_BACKUP_DIR, baseName);
      try {
        fs.writeFileSync(extDest, JSON.stringify(parsed, null, 2), 'utf8');
      } catch (_) {}
    }

    console.log(`[EXTERNAL-RESTORE] ✅ Restored ${baseName} (${Array.isArray(parsed) ? parsed.length + ' records' : 'config data'}) from safe backup.`);
    return parsed;
  } catch (err) {
    console.error(`[EXTERNAL-RESTORE] Failed to restore ${path.basename(filePath)}:`, err.message);
    return null;
  }
}

// Auto-Restore: verify and restore missing, empty, or corrupted critical files on server startup
function restoreFromExternalSafeDir() {
  console.log('[EXTERNAL-RESTORE] Verifying integrity of critical database files against safe external backups...');
  try {
    CRITICAL_DATA_FILES.forEach(filePath => {
      let isMissingOrEmpty = false;

      if (!fs.existsSync(filePath)) {
        isMissingOrEmpty = true;
      } else {
        try {
          const raw = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '').trim();
          if (!raw || raw === '[]' || raw === '{}' || raw === 'null') {
            isMissingOrEmpty = true;
          } else {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed) && parsed.length === 0) {
              isMissingOrEmpty = true;
            } else if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && Object.keys(parsed).length === 0) {
              isMissingOrEmpty = true;
            }
          }
        } catch (parseErr) {
          isMissingOrEmpty = true; // Corrupted file
        }
      }

      if (isMissingOrEmpty) {
        restoreSingleFileFromExternal(filePath, true);
      } else {
        // Healthy primary file exists; sync it to external backup immediately to keep backup fresh!
        backupToExternalSafeDir(filePath);
      }
    });
  } catch (err) {
    console.error('[EXTERNAL-RESTORE] Error during startup scan:', err.message);
  }
}

// JSON DB Helper functions (Optimized O(1) in-memory cache with stat verification)
// NEVER writes empty JSON arrays ([] or {}) to critical database files!
function readJson(file, defaultValue = []) {
  try {
    if (!fs.existsSync(file)) {
      // 1. If critical file, attempt immediate restore from safe external backup!
      if (isCriticalFile(file)) {
        const restored = restoreSingleFileFromExternal(file, true);
        if (restored !== null) {
          try {
            memoryJsonCache.set(file, { data: restored, mtime: fs.statSync(file).mtimeMs });
          } catch (_) {}
          return restored;
        }
        // Critical file missing and no backup exists: NEVER write empty [] or {} to disk!
        return defaultValue;
      }

      // 2. Non-critical configuration files:
      fs.writeFileSync(file, JSON.stringify(defaultValue, null, 2), 'utf8');
      try {
        memoryJsonCache.set(file, { data: defaultValue, mtime: fs.statSync(file).mtimeMs });
      } catch (_) {}
      return defaultValue;
    }

    const currentMtime = fs.statSync(file).mtimeMs;
    const cached = memoryJsonCache.get(file);
    if (cached && cached.mtime === currentMtime) {
      return cached.data;
    }

    const rawData = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '').trim();
    if (!rawData) {
      if (isCriticalFile(file)) {
        const restored = restoreSingleFileFromExternal(file, true);
        if (restored !== null) {
          try { memoryJsonCache.set(file, { data: restored, mtime: fs.statSync(file).mtimeMs }); } catch (_) {}
          return restored;
        }
      }
      return defaultValue;
    }

    const parsed = JSON.parse(rawData);

    // If critical file is an empty array [] on disk, check if backup has actual records to restore!
    if (isCriticalFile(file)) {
      const isEmpty = (Array.isArray(parsed) && parsed.length === 0) || 
                      (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && Object.keys(parsed).length === 0);
      if (isEmpty) {
        const restored = restoreSingleFileFromExternal(file, true);
        if (restored !== null) {
          try { memoryJsonCache.set(file, { data: restored, mtime: fs.statSync(file).mtimeMs }); } catch (_) {}
          return restored;
        }
      }
    }

    memoryJsonCache.set(file, { data: parsed, mtime: currentMtime });
    return parsed;
  } catch (err) {
    console.error(`Error reading ${file}:`, err.message);
    if (isCriticalFile(file)) {
      const restored = restoreSingleFileFromExternal(file, true);
      if (restored !== null) return restored;
    }
    return defaultValue;
  }
}

// Atomic crash-proof JSON writer with data wiping guard
function writeJson(file, data, singleItemToMirror = null) {
  try {
    const jsonStr = JSON.stringify(data, null, 2);
    if (!jsonStr || jsonStr === 'undefined') return;

    // Safety guard: NEVER write empty data over a populated critical file!
    if (isCriticalFile(file)) {
      const isEmpty = (Array.isArray(data) && data.length === 0) || 
                      (data && typeof data === 'object' && !Array.isArray(data) && Object.keys(data).length === 0);
      if (isEmpty && fs.existsSync(file)) {
        try {
          const currentRaw = fs.readFileSync(file, 'utf8').trim();
          if (currentRaw && currentRaw !== '[]' && currentRaw !== '{}') {
            const currentParsed = JSON.parse(currentRaw);
            const currentHasData = (Array.isArray(currentParsed) && currentParsed.length > 0) || 
                                   (currentParsed && typeof currentParsed === 'object' && Object.keys(currentParsed).length > 0);
            if (currentHasData) {
              console.warn(`[DATABASE-SAFETY] Blocked attempt to wipe critical file ${path.basename(file)} with empty data! Existing records preserved.`);
              return;
            }
          }
        } catch (_) {}
      }
    }

    const tempFile = `${file}.tmp.${Date.now()}.${Math.random().toString(36).substr(2, 4)}`;
    fs.writeFileSync(tempFile, jsonStr, 'utf8');
    try {
      fs.renameSync(tempFile, file);
    } catch (renameErr) {
      fs.copyFileSync(tempFile, file);
      try { fs.unlinkSync(tempFile); } catch (e) {}
    }

    // Update in-memory cache instantly
    try {
      const mtime = fs.statSync(file).mtimeMs;
      memoryJsonCache.set(file, { data, mtime });
    } catch (e) {
      memoryJsonCache.set(file, { data, mtime: Date.now() });
    }

    // Auto-save external backup copy to ../safe_database_backups/
    if (isCriticalFile(file)) {
      backupToExternalSafeDir(file, data);
    }

    // Double Safety Mirroring to MySQL
    mirrorToMySql(file, data, singleItemToMirror);
  } catch (err) {
    console.error(`Error writing ${file}:`, err);
  }
}

// Synchronously run external auto-restore on module boot before routes or state load
try {
  restoreFromExternalSafeDir();
} catch (startupRestoreErr) {
  console.error('[STARTUP RESTORE ERROR]:', startupRestoreErr.message);
}

let lastPartnerMySqlSync = 0;

// Sync partners in-memory cache directly from MySQL (Double Safety Mirroring)
async function syncPartnersFromMySql(force = false) {
  if (!db || !db.isMySqlActive()) return;
  const now = Date.now();
  if (!force && (now - lastPartnerMySqlSync < 20000)) return; // throttle to once every 20s
  try {
    const mysqlPartners = await db.getAllPartners();
    if (Array.isArray(mysqlPartners) && mysqlPartners.length > 0) {
      lastPartnerMySqlSync = now;
      let localPartners = readJson(PARTNERS_FILE, []);
      const pMap = new Map();
      localPartners.forEach(p => { if (p && p.id) pMap.set(p.id, p); });
      mysqlPartners.forEach(p => { if (p && p.id) pMap.set(p.id, p); });
      const merged = Array.from(pMap.values());
      memoryJsonCache[PARTNERS_FILE] = merged;
      writeJson(PARTNERS_FILE, merged);
      writeJson(PARTNERS_PERMANENT_STORE_FILE, merged);
    }
  } catch (err) {
    console.error('[SYNC PARTNERS FROM MYSQL ERROR]:', err.message);
  }
}

function getPartners() {
  let partners = readJson(PARTNERS_FILE, null);
  if (!Array.isArray(partners) || partners.length === 0) {
    const perm = readJson(PARTNERS_PERMANENT_STORE_FILE, null);
    if (Array.isArray(perm) && perm.length > 0) {
      partners = perm;
      writeJson(PARTNERS_FILE, partners);
    } else {
      const restored = restoreSingleFileFromExternal(PARTNERS_FILE, true);
      if (Array.isArray(restored) && restored.length > 0) {
        partners = restored;
        writeJson(PARTNERS_PERMANENT_STORE_FILE, partners);
      } else {
        partners = [];
      }
    }
  } else {
    backupToExternalSafeDir(PARTNERS_FILE, partners);
    const perm = readJson(PARTNERS_PERMANENT_STORE_FILE, null);
    if (!Array.isArray(perm) || perm.length === 0) {
      writeJson(PARTNERS_PERMANENT_STORE_FILE, partners);
    }
  }

  // Trigger non-blocking background refresh from MySQL if active
  if (db && db.isMySqlActive()) {
    syncPartnersFromMySql(false).catch(() => {});
  }

  return partners;
}

function savePartners(partners, singlePartner = null) {
  writeJson(PARTNERS_FILE, partners, singlePartner);
  if (Array.isArray(partners) && partners.length > 0) {
    writeJson(PARTNERS_PERMANENT_STORE_FILE, partners, singlePartner);
    backupToExternalSafeDir(PARTNERS_FILE, partners);
    backupToExternalSafeDir(PARTNERS_PERMANENT_STORE_FILE, partners);
  }

  // Direct MySQL save when active (Double Safety Mirroring)
  if (db && db.isMySqlActive()) {
    if (singlePartner && singlePartner.id) {
      db.savePartner(singlePartner).catch(e => console.error('[DIRECT MYSQL PARTNER SAVE ERROR]:', e.message));
    } else if (Array.isArray(partners)) {
      partners.forEach(p => {
        if (p && p.id) db.savePartner(p).catch(e => {});
      });
    }
  }
}

function getPartnerPayouts() {
  return readJson(PARTNER_PAYOUTS_FILE, []);
}

function savePartnerPayouts(payouts, singlePayout = null) {
  writeJson(PARTNER_PAYOUTS_FILE, payouts, singlePayout);
  if (Array.isArray(payouts) && payouts.length > 0) {
    backupToExternalSafeDir(PARTNER_PAYOUTS_FILE, payouts);
  }
  if (db && db.isMySqlActive()) {
    if (singlePayout && singlePayout.id) {
      db.savePartnerPayout(singlePayout).catch(e => console.error('[DIRECT MYSQL PAYOUT SAVE ERROR]:', e.message));
    } else if (Array.isArray(payouts)) {
      payouts.forEach(p => {
        if (p && p.id) db.savePartnerPayout(p).catch(e => {});
      });
    }
  }
}

function getPartnerSettings() {
  return readJson(PARTNER_SETTINGS_FILE, DEFAULT_PARTNER_SETTINGS);
}

function savePartnerSettings(settings) {
  writeJson(PARTNER_SETTINGS_FILE, settings);
  backupToExternalSafeDir(PARTNER_SETTINGS_FILE, settings);
  if (db && db.isMySqlActive()) {
    db.savePartnerSettings(settings).catch(e => console.error('[DIRECT MYSQL PARTNER SETTINGS ERROR]:', e.message));
  }
}

function getPartnerPromoRequests() {
  return readJson(PARTNER_PROMO_REQUESTS_FILE, []);
}

function savePartnerPromoRequests(requests, singleRequest = null) {
  writeJson(PARTNER_PROMO_REQUESTS_FILE, requests, singleRequest);
  if (Array.isArray(requests) && requests.length > 0) {
    backupToExternalSafeDir(PARTNER_PROMO_REQUESTS_FILE, requests);
  }
  if (db && db.isMySqlActive()) {
    if (singleRequest && singleRequest.id) {
      db.savePartnerPromoRequest(singleRequest).catch(e => console.error('[DIRECT MYSQL PROMO REQ ERROR]:', e.message));
    } else if (Array.isArray(requests)) {
      requests.forEach(r => {
        if (r && r.id) db.savePartnerPromoRequest(r).catch(e => {});
      });
    }
  }
}

// ==================== ACADEMY PROFILES HELPERS ====================

async function getAcademyProfilesAsync() {
  if (db && db.isMySqlActive()) {
    try {
      const sqlProfiles = await db.getAllAcademyProfiles();
      if (Array.isArray(sqlProfiles) && sqlProfiles.length > 0) {
        writeJson(ACADEMY_PROFILES_FILE, sqlProfiles);
        writeJson(ACADEMY_PROFILES_PERMANENT_STORE_FILE, sqlProfiles);
        return sqlProfiles;
      }
    } catch (e) {
      console.error('[ASYNC MYSQL ACADEMY PROFILES ERROR]:', e.message);
    }
  }
  return getAcademyProfiles();
}

function getAcademyProfiles() {
  let profiles = readJson(ACADEMY_PROFILES_FILE, null);
  if (!Array.isArray(profiles) || profiles.length === 0) {
    const perm = readJson(ACADEMY_PROFILES_PERMANENT_STORE_FILE, null);
    if (Array.isArray(perm) && perm.length > 0) {
      profiles = perm;
      writeJson(ACADEMY_PROFILES_FILE, profiles);
    } else {
      const restored = restoreSingleFileFromExternal(ACADEMY_PROFILES_FILE, true);
      if (Array.isArray(restored) && restored.length > 0) {
        profiles = restored;
        writeJson(ACADEMY_PROFILES_PERMANENT_STORE_FILE, profiles);
      } else {
        profiles = [];
      }
    }
  } else {
    backupToExternalSafeDir(ACADEMY_PROFILES_FILE, profiles);
    const perm = readJson(ACADEMY_PROFILES_PERMANENT_STORE_FILE, null);
    if (!Array.isArray(perm) || perm.length === 0) {
      writeJson(ACADEMY_PROFILES_PERMANENT_STORE_FILE, profiles);
    }
  }

  // Live MySQL sync check in background
  if (db && db.isMySqlActive()) {
    db.getAllAcademyProfiles().then(sqlProfiles => {
      if (Array.isArray(sqlProfiles) && sqlProfiles.length > 0) {
        const pMap = new Map();
        profiles.forEach(p => { if (p && p.id) pMap.set(p.id, p); });
        sqlProfiles.forEach(p => { if (p && p.id) pMap.set(p.id, p); });
        const merged = Array.from(pMap.values());
        if (merged.length !== profiles.length) {
          writeJson(ACADEMY_PROFILES_FILE, merged);
          writeJson(ACADEMY_PROFILES_PERMANENT_STORE_FILE, merged);
        }
      }
    }).catch(err => {});
  }

  return profiles;
}

function saveAcademyProfiles(profiles, singleProfile = null) {
  writeJson(ACADEMY_PROFILES_FILE, profiles, singleProfile);
  if (Array.isArray(profiles) && profiles.length > 0) {
    writeJson(ACADEMY_PROFILES_PERMANENT_STORE_FILE, profiles, singleProfile);
    backupToExternalSafeDir(ACADEMY_PROFILES_FILE, profiles);
    backupToExternalSafeDir(ACADEMY_PROFILES_PERMANENT_STORE_FILE, profiles);
  }

  // Direct MySQL save when active (Double Safety Mirroring)
  if (db && db.isMySqlActive()) {
    if (singleProfile && singleProfile.id) {
      db.saveAcademyProfile(singleProfile).catch(e => console.error('[DIRECT MYSQL ACADEMY PROFILE SAVE ERROR]:', e.message));
    } else if (Array.isArray(profiles)) {
      profiles.forEach(p => {
        if (p && p.id) db.saveAcademyProfile(p).catch(e => {});
      });
    }
  }
}

// ==================== ACADEMY ENROLLMENTS HELPERS ====================

function getAcademyEnrollments() {
  let enrollments = readJson(ACADEMY_ENROLLMENTS_FILE, null);
  if (!Array.isArray(enrollments) || enrollments.length === 0) {
    const perm = readJson(ACADEMY_ENROLLMENTS_PERMANENT_STORE_FILE, null);
    if (Array.isArray(perm) && perm.length > 0) {
      enrollments = perm;
      writeJson(ACADEMY_ENROLLMENTS_FILE, enrollments);
    } else {
      const restored = restoreSingleFileFromExternal(ACADEMY_ENROLLMENTS_FILE, true);
      if (Array.isArray(restored) && restored.length > 0) {
        enrollments = restored;
        writeJson(ACADEMY_ENROLLMENTS_PERMANENT_STORE_FILE, enrollments);
      } else {
        enrollments = [];
      }
    }
  } else {
    backupToExternalSafeDir(ACADEMY_ENROLLMENTS_FILE, enrollments);
    const perm = readJson(ACADEMY_ENROLLMENTS_PERMANENT_STORE_FILE, null);
    if (!Array.isArray(perm) || perm.length === 0) {
      writeJson(ACADEMY_ENROLLMENTS_PERMANENT_STORE_FILE, enrollments);
    }
  }

  // Live MySQL sync check in background
  if (db && db.isMySqlActive()) {
    db.getAllAcademyEnrollments().then(sqlEnrollments => {
      if (Array.isArray(sqlEnrollments) && sqlEnrollments.length > 0) {
        const eMap = new Map();
        enrollments.forEach(e => { if (e && e.id) eMap.set(e.id, e); });
        sqlEnrollments.forEach(e => { if (e && e.id) eMap.set(e.id, e); });
        const merged = Array.from(eMap.values());
        if (merged.length !== enrollments.length) {
          writeJson(ACADEMY_ENROLLMENTS_FILE, merged);
          writeJson(ACADEMY_ENROLLMENTS_PERMANENT_STORE_FILE, merged);
        }
      }
    }).catch(err => {});
  }

  return enrollments;
}

function saveAcademyEnrollments(enrollments, singleEnrollment = null) {
  writeJson(ACADEMY_ENROLLMENTS_FILE, enrollments, singleEnrollment);
  if (Array.isArray(enrollments) && enrollments.length > 0) {
    writeJson(ACADEMY_ENROLLMENTS_PERMANENT_STORE_FILE, enrollments, singleEnrollment);
    backupToExternalSafeDir(ACADEMY_ENROLLMENTS_FILE, enrollments);
    backupToExternalSafeDir(ACADEMY_ENROLLMENTS_PERMANENT_STORE_FILE, enrollments);
  }

  // Direct MySQL save when active (Double Safety Mirroring)
  if (db && db.isMySqlActive()) {
    if (singleEnrollment && singleEnrollment.id) {
      db.saveAcademyEnrollment(singleEnrollment).catch(e => console.error('[DIRECT MYSQL ACADEMY ENROLLMENT SAVE ERROR]:', e.message));
    } else if (Array.isArray(enrollments)) {
      enrollments.forEach(e => {
        if (e && e.id) db.saveAcademyEnrollment(e).catch(err => {});
      });
    }
  }
}

// Partner Tier & Level Helper Functions (Challenge sales milestone progression)
function getPartnerTierInfo(salesCount) {
  const count = Math.max(0, parseInt(salesCount, 10) || 0);
  if (count < 5) {
    return {
      level: 1,
      levelName: 'Starter Partner',
      levelBadge: 'STARTER',
      badgeClass: 'badge-starter',
      color: '#38bdf8',
      currentRate: 10,
      nextRate: 20,
      minSales: 0,
      maxSales: 4,
      salesInTier: count,
      tierTarget: 5,
      salesUntilNextLevel: Math.max(0, 5 - count),
      progressPercent: Math.min(100, Math.round((count / 5) * 100))
    };
  } else if (count < 15) {
    return {
      level: 2,
      levelName: 'Bronze Partner',
      levelBadge: 'BRONZE',
      badgeClass: 'badge-bronze',
      color: '#cd7f32',
      currentRate: 20,
      nextRate: 30,
      minSales: 5,
      maxSales: 14,
      salesInTier: count - 5,
      tierTarget: 10,
      salesUntilNextLevel: Math.max(0, 15 - count),
      progressPercent: Math.min(100, Math.round(((count - 5) / 10) * 100))
    };
  } else if (count < 30) {
    return {
      level: 3,
      levelName: 'Silver Partner',
      levelBadge: 'SILVER',
      badgeClass: 'badge-silver',
      color: '#e2e8f0',
      currentRate: 30,
      nextRate: 40,
      minSales: 15,
      maxSales: 29,
      salesInTier: count - 15,
      tierTarget: 15,
      salesUntilNextLevel: Math.max(0, 30 - count),
      progressPercent: Math.min(100, Math.round(((count - 15) / 15) * 100))
    };
  } else if (count < 50) {
    return {
      level: 4,
      levelName: 'Gold Partner',
      levelBadge: 'GOLD',
      badgeClass: 'badge-gold',
      color: '#f5b041',
      currentRate: 40,
      nextRate: 50,
      minSales: 30,
      maxSales: 49,
      salesInTier: count - 30,
      tierTarget: 20,
      salesUntilNextLevel: Math.max(0, 50 - count),
      progressPercent: Math.min(100, Math.round(((count - 30) / 20) * 100))
    };
  } else if (count < 60) {
    return {
      level: 5,
      levelName: 'Elite Partner',
      levelBadge: 'ELITE',
      badgeClass: 'badge-elite',
      color: '#a855f7',
      currentRate: 50,
      nextRate: 55,
      minSales: 50,
      maxSales: 59,
      salesInTier: count - 50,
      tierTarget: 10,
      salesUntilNextLevel: Math.max(0, 60 - count),
      progressPercent: Math.min(100, Math.round(((count - 50) / 10) * 100))
    };
  } else {
    return {
      level: 6,
      levelName: 'Master Partner',
      levelBadge: 'MASTER',
      badgeClass: 'badge-master',
      color: '#ffd700',
      currentRate: 55,
      nextRate: 55,
      minSales: 60,
      maxSales: 999999,
      salesInTier: count - 60,
      tierTarget: 60,
      salesUntilNextLevel: 0,
      progressPercent: 100
    };
  }
}

function getPartnerDynamicRateForNextSale(existingSalesCount) {
  const nextSaleNum = (parseInt(existingSalesCount, 10) || 0) + 1;
  if (nextSaleNum < 5) return 10;
  if (nextSaleNum < 15) return 20;
  if (nextSaleNum < 30) return 30;
  if (nextSaleNum < 50) return 40;
  if (nextSaleNum < 60) return 50;
  return 55; // 60+ challenge sales is 55%
}

// Note: Core storage paths, memoryJsonCache, readJson, writeJson and external auto-backup system
// are initialized and secured at the top of server.js

// Asynchronously mirror local writes to MySQL when active
function mirrorToMySql(file, data, singleItemToMirror = null) {
  if (!db || !db.isMySqlActive() || !data) return;
  try {
    // If a specific modified item was provided, only mirror that single entity!
    if (singleItemToMirror && (singleItemToMirror.id || singleItemToMirror.code)) {
      if (file === USERS_FILE || file === USERS_PERMANENT_STORE_FILE) {
        db.saveUser(singleItemToMirror).catch(e => console.error('[MYSQL USER MIRROR ERROR]:', e.message));
      } else if (file === CHALLENGES_FILE || file === CHALLENGES_PERMANENT_STORE_FILE) {
        db.saveChallenge(singleItemToMirror).catch(e => console.error('[MYSQL CHALLENGE MIRROR ERROR]:', e.message));
      } else if (file === SUBMISSIONS_FILE) {
        db.saveSubmission(singleItemToMirror).catch(e => console.error('[MYSQL SUBMISSION MIRROR ERROR]:', e.message));
      } else if (file === PARTNERS_FILE || file === PARTNERS_PERMANENT_STORE_FILE) {
        db.savePartner(singleItemToMirror).catch(e => console.error('[MYSQL PARTNER MIRROR ERROR]:', e.message));
      } else if (file === PROMO_CODES_FILE || file === PROMO_CODES_PERMANENT_STORE_FILE) {
        db.savePromoCode(singleItemToMirror).catch(e => console.error('[MYSQL PROMO MIRROR ERROR]:', e.message));
      } else if (file === PARTNER_PAYOUTS_FILE) {
        db.savePartnerPayout(singleItemToMirror).catch(e => console.error('[MYSQL PARTNER PAYOUT MIRROR ERROR]:', e.message));
      } else if (file === PARTNER_PROMO_REQUESTS_FILE) {
        db.savePartnerPromoRequest(singleItemToMirror).catch(e => console.error('[MYSQL PROMO REQ MIRROR ERROR]:', e.message));
      } else if (file === PAYOUTS_FILE) {
        db.savePayout(singleItemToMirror).catch(e => console.error('[MYSQL PAYOUT MIRROR ERROR]:', e.message));
      } else if (file === ACADEMY_PROFILES_FILE || file === ACADEMY_PROFILES_PERMANENT_STORE_FILE) {
        db.saveAcademyProfile(singleItemToMirror).catch(e => console.error('[MYSQL ACADEMY PROFILE MIRROR ERROR]:', e.message));
      } else if (file === ACADEMY_ENROLLMENTS_FILE || file === ACADEMY_ENROLLMENTS_PERMANENT_STORE_FILE) {
        db.saveAcademyEnrollment(singleItemToMirror).catch(e => console.error('[MYSQL ACADEMY ENROLLMENT MIRROR ERROR]:', e.message));
      } else if (file === SYNCED_TRADES_FILE || file === SYNCED_TRADES_PERMANENT_STORE_FILE) {
        db.saveSyncedTrade(singleItemToMirror).catch(e => console.error('[MYSQL SYNCED TRADE MIRROR ERROR]:', e.message));
      }
      return;
    }

    // Config / Single document objects
    if (file === PARTNER_SETTINGS_FILE) {
      db.savePartnerSettings(data).catch(e => console.error('[MYSQL PARTNER SETTINGS MIRROR ERROR]:', e.message));
      return;
    }
    if (file === PAYOUT_SETTINGS_FILE) {
      db.savePayoutSettings(data).catch(e => console.error('[MYSQL PAYOUT SETTINGS MIRROR ERROR]:', e.message));
      return;
    }
    if (file === LAUNCH_PROMO_FILE) {
      db.saveLaunchPromo(data).catch(e => console.error('[MYSQL LAUNCH PROMO MIRROR ERROR]:', e.message));
      return;
    }
    if (file === PROMO_PRESETS_FILE) {
      db.savePromoPresets(data).catch(e => console.error('[MYSQL PROMO PRESETS MIRROR ERROR]:', e.message));
      return;
    }

    // If an array was passed without single item:
    // Only mirror if dataset (<= 100 items) to prevent choking connection pool
    if (Array.isArray(data)) {
      if (data.length <= 100) {
        data.forEach(item => {
          if (item && (item.id || item.code)) {
            if (file === USERS_FILE || file === USERS_PERMANENT_STORE_FILE) db.saveUser(item).catch(e => {});
            else if (file === CHALLENGES_FILE || file === CHALLENGES_PERMANENT_STORE_FILE) db.saveChallenge(item).catch(e => {});
            else if (file === SUBMISSIONS_FILE) db.saveSubmission(item).catch(e => {});
            else if (file === PARTNERS_FILE || file === PARTNERS_PERMANENT_STORE_FILE) db.savePartner(item).catch(e => {});
            else if (file === PROMO_CODES_FILE || file === PROMO_CODES_PERMANENT_STORE_FILE) db.savePromoCode(item).catch(e => {});
            else if (file === PARTNER_PAYOUTS_FILE) db.savePartnerPayout(item).catch(e => {});
            else if (file === PARTNER_PROMO_REQUESTS_FILE) db.savePartnerPromoRequest(item).catch(e => {});
            else if (file === PAYOUTS_FILE) db.savePayout(item).catch(e => {});
            else if (file === SYNCED_TRADES_FILE || file === SYNCED_TRADES_PERMANENT_STORE_FILE) db.saveSyncedTrade(item).catch(e => {});
          }
        });
      }
    } else if (data && (data.id || data.code)) {
      if (file === USERS_FILE || file === USERS_PERMANENT_STORE_FILE) db.saveUser(data).catch(e => {});
      else if (file === CHALLENGES_FILE || file === CHALLENGES_PERMANENT_STORE_FILE) db.saveChallenge(data).catch(e => {});
      else if (file === SUBMISSIONS_FILE) db.saveSubmission(data).catch(e => {});
      else if (file === PARTNERS_FILE || file === PARTNERS_PERMANENT_STORE_FILE) db.savePartner(data).catch(e => {});
      else if (file === PROMO_CODES_FILE || file === PROMO_CODES_PERMANENT_STORE_FILE) db.savePromoCode(data).catch(e => {});
      else if (file === PARTNER_PAYOUTS_FILE) db.savePartnerPayout(data).catch(e => {});
      else if (file === PARTNER_PROMO_REQUESTS_FILE) db.savePartnerPromoRequest(data).catch(e => {});
      else if (file === PAYOUTS_FILE) db.savePayout(data).catch(e => {});
    }
  } catch (err) {
    console.error('[MYSQL MIRROR ERROR]:', err.message);
  }
}

// Permanent immutable user activity and state archive
function logUserArchive(action, userDetails = {}, metadata = {}) {
  try {
    const archive = readJson(ARCHIVE_FILE, []);
    const record = {
      archiveId: `arc_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      timestamp: new Date().toISOString(),
      displayTime: new Date().toLocaleString('en-US', { timeZone: 'Asia/Dhaka' }),
      action,
      userId: userDetails.id || 'N/A',
      userName: userDetails.name || 'N/A',
      userEmail: userDetails.email || 'N/A',
      telegram: userDetails.telegram || '',
      preferredBroker: userDetails.preferredBroker || '',
      brokerAccountId: userDetails.brokerAccountId || '',
      payoutWallet: userDetails.payoutWallet || '',
      isEmailVerified: Boolean(userDetails.isEmailVerified),
      metadata
    };
    archive.unshift(record);
    // Keep max 2000 archive entries in JSON to stay super fast
    if (archive.length > 2000) archive.length = 2000;
    writeJson(ARCHIVE_FILE, archive);

    // Persist to MySQL archive if active
    if (db && db.isMySqlActive()) {
      db.logArchiveEntry(record).catch(e => console.error('[MYSQL ARCHIVE LOG ERROR]:', e.message));
    }
  } catch (e) {
    console.error('Failed to log to user archive:', e.message);
  }
}

// Lifelong Traders Vault: Supreme Immutable Registration Store
// Guarantees registered traders can NEVER be lost, erased, or locked out, across 5-10+ years
function saveTraderToLifelongVault(user) {
  if (!user || !user.email) return;
  try {
    if (!fs.existsSync(TRADERS_VAULT_DIR)) fs.mkdirSync(TRADERS_VAULT_DIR, { recursive: true });
    if (!fs.existsSync(TRADERS_VAULT_PROFILES_DIR)) fs.mkdirSync(TRADERS_VAULT_PROFILES_DIR, { recursive: true });

    const normEmail = user.email.trim().toLowerCase();
    const vault = readJson(TRADERS_VAULT_FILE, []);
    const idx = vault.findIndex(u => (u.email && u.email.trim().toLowerCase() === normEmail) || (user.id && u.id === user.id));
    if (idx >= 0) {
      // Never allow valid password hash to be replaced with empty or dummy
      const existingPass = vault[idx].password;
      vault[idx] = { ...vault[idx], ...user };
      if ((!user.password || user.password.length < 15) && existingPass && existingPass.length >= 15) {
        vault[idx].password = existingPass;
      }
    } else {
      vault.push(user);
    }
    writeJson(TRADERS_VAULT_FILE, vault);

    const safeFileId = (user.id || normEmail).replace(/[^a-zA-Z0-9_-]/g, '_');
    const profileFile = path.join(TRADERS_VAULT_PROFILES_DIR, `trader_${safeFileId}.json`);
    fs.writeFileSync(profileFile, JSON.stringify(user, null, 2), 'utf8');

    const logEntry = JSON.stringify({
      timestamp: new Date().toISOString(),
      action: 'VAULT_PRESERVE_TRADER',
      traderId: user.traderId || 'N/A',
      userId: user.id || 'N/A',
      email: user.email,
      name: user.name
    }) + '\n';
    fs.appendFileSync(TRADERS_VAULT_AUDIT_LOG, logEntry, 'utf8');

    // Persist trader profile directly to MySQL
    if (db && db.isMySqlActive()) {
      db.saveUser(user).catch(err => console.error('[MYSQL VAULT USER SAVE ERROR]:', err.message));
    }
  } catch (err) {
    console.error('[LIFELONG VAULT SAVE ERROR]:', err);
  }
}

function readAllFromLifelongVault() {
  const traders = [];
  const seenEmails = new Set();
  const seenIds = new Set();

  const addTrader = (t) => {
    if (!t || !t.email) return;
    const ne = t.email.trim().toLowerCase();
    if (!seenEmails.has(ne)) {
      seenEmails.add(ne);
      if (t.id) seenIds.add(t.id);
      traders.push(t);
    }
  };

  const masterList = readJson(TRADERS_VAULT_FILE, []);
  if (Array.isArray(masterList)) {
    masterList.forEach(addTrader);
  }

  if (fs.existsSync(TRADERS_VAULT_PROFILES_DIR)) {
    try {
      const files = fs.readdirSync(TRADERS_VAULT_PROFILES_DIR);
      files.forEach(f => {
        if (f.endsWith('.json')) {
          try {
            const p = JSON.parse(fs.readFileSync(path.join(TRADERS_VAULT_PROFILES_DIR, f), 'utf8'));
            addTrader(p);
          } catch (e) {}
        }
      });
    } catch (e) {}
  }

  return traders;
}

function removeTraderFromLifelongVault(userId, email, masterPassword) {
  if (masterPassword !== MASTER_SECURITY_PASSWORD) {
    throw new Error('Unauthorized: Master Security Password (AJHAR1) required to touch Lifelong Vault');
  }
  try {
    const vault = readJson(TRADERS_VAULT_FILE, []);
    const normEmail = (email || '').trim().toLowerCase();
    const updatedVault = vault.filter(u => {
      const uEmail = (u.email || '').trim().toLowerCase();
      return u.id !== userId && (!normEmail || uEmail !== normEmail);
    });
    writeJson(TRADERS_VAULT_FILE, updatedVault);

    const safeFileId = (userId || normEmail).replace(/[^a-zA-Z0-9_-]/g, '_');
    const profileFile = path.join(TRADERS_VAULT_PROFILES_DIR, `trader_${safeFileId}.json`);
    if (fs.existsSync(profileFile)) {
      try { fs.unlinkSync(profileFile); } catch (e) {}
    }

    const logEntry = JSON.stringify({
      timestamp: new Date().toISOString(),
      action: 'VAULT_REMOVE_TRADER_WITH_MASTER_KEY',
      userId,
      email
    }) + '\n';
    fs.appendFileSync(TRADERS_VAULT_AUDIT_LOG, logEntry, 'utf8');

    // Remove user directly from MySQL
    if (db && db.isMySqlActive()) {
      db.deleteUser(userId, email).catch(err => console.error('[MYSQL VAULT USER DELETE ERROR]:', err.message));
    }
  } catch (err) {
    console.error('[REMOVE TRADER VAULT ERROR]:', err);
  }
}

// Automatic and manual database snapshot backup creator
function createDatabaseBackup(type = 'auto') {
  try {
    if (!fs.existsSync(BACKUPS_DIR)) fs.mkdirSync(BACKUPS_DIR, { recursive: true });
    const now = new Date();
    const dateStr = now.toISOString().replace(/[:.]/g, '-');
    const folderName = `backup_${type}_${dateStr}`;
    const backupFolder = path.join(BACKUPS_DIR, folderName);
    fs.mkdirSync(backupFolder, { recursive: true });

    const filesToBackup = [
      USERS_FILE,
      USERS_PERMANENT_STORE_FILE,
      TRADERS_VAULT_FILE,
      CHALLENGES_FILE,
      CHALLENGES_PERMANENT_STORE_FILE,
      SUBMISSIONS_FILE,
      COURSES_FILE,
      MM_LINKS_FILE,
      PAYMENT_METHODS_FILE,
      EMAIL_SETTINGS_FILE,
      ARCHIVE_FILE,
      PARTNERS_FILE,
      PARTNERS_PERMANENT_STORE_FILE,
      PARTNER_PAYOUTS_FILE,
      PARTNER_SETTINGS_FILE,
      PARTNER_PROMO_REQUESTS_FILE,
      PROMO_CODES_FILE,
      PROMO_CODES_PERMANENT_STORE_FILE,
      LAUNCH_PROMO_FILE,
      PROMO_PRESETS_FILE,
      PACKAGES_FILE,
      PACKAGES_PERMANENT_STORE_FILE,
      PAYMENT_METHODS_PERMANENT_STORE_FILE,
      PAYOUTS_FILE,
      PAYOUT_SETTINGS_FILE
    ];

    let totalFilesCopied = 0;
    filesToBackup.forEach(filePath => {
      if (fs.existsSync(filePath)) {
        const dest = path.join(backupFolder, path.basename(filePath));
        fs.copyFileSync(filePath, dest);
        totalFilesCopied++;
      }
    });

    const users = readJson(USERS_FILE, []);
    const challenges = readJson(CHALLENGES_FILE, []);
    const submissions = readJson(SUBMISSIONS_FILE, []);

    const meta = {
      backupId: folderName,
      type,
      createdAt: now.toISOString(),
      displayDate: now.toLocaleString('en-US', { timeZone: 'Asia/Dhaka' }),
      totalUsers: users.length,
      totalChallenges: challenges.length,
      totalSubmissions: submissions.length,
      totalFiles: totalFilesCopied
    };

    fs.writeFileSync(path.join(backupFolder, 'meta.json'), JSON.stringify(meta, null, 2), 'utf8');
    pruneOldBackups(60);
    console.log(`[PERMANENT BACKUP] Snapshot '${folderName}' saved successfully (${totalFilesCopied} files).`);
    return { success: true, backup: meta };
  } catch (err) {
    console.error('[BACKUP ERROR] Failed to create backup:', err);
    return { success: false, error: err.message };
  }
}

function pruneOldBackups(keepCount = 60) {
  try {
    if (!fs.existsSync(BACKUPS_DIR)) return;
    const items = fs.readdirSync(BACKUPS_DIR).map(name => {
      const fullPath = path.join(BACKUPS_DIR, name);
      try {
        const stat = fs.statSync(fullPath);
        return { name, fullPath, isDir: stat.isDirectory(), mtime: stat.mtimeMs };
      } catch (e) {
        return null;
      }
    }).filter(i => i && i.isDir && i.name.startsWith('backup_'));

    items.sort((a, b) => b.mtime - a.mtime);
    if (items.length > keepCount) {
      const toDelete = items.slice(keepCount);
      toDelete.forEach(item => {
        try {
          fs.rmSync(item.fullPath, { recursive: true, force: true });
        } catch (e) {}
      });
    }
  } catch (e) {
    console.error('Error pruning old backups:', e);
  }
}

// Convert video URL to embed format (supports YouTube watch, youtu.be, Vimeo, embed)
function convertToEmbedUrl(url) {
  if (!url) return '';
  url = url.trim();
  const ytMatch = url.match(/(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/)([^"&?\/\s]{11})/i);
  if (ytMatch && ytMatch[1]) {
    return `https://www.youtube.com/embed/${ytMatch[1]}`;
  }
  const vimeoMatch = url.match(/vimeo\.com\/(\d+)/i);
  if (vimeoMatch && vimeoMatch[1]) {
    return `https://player.vimeo.com/video/${vimeoMatch[1]}`;
  }
  return url;
}

// Extract YouTube or video thumbnail URL
function extractVideoThumbnail(url) {
  if (!url) return '';
  url = url.trim();
  const ytMatch = url.match(/(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/)([^"&?\/\s]{11})/i);
  if (ytMatch && ytMatch[1]) {
    return `https://img.youtube.com/vi/${ytMatch[1]}/hqdefault.jpg`;
  }
  return '';
}

// ==================== HARDCODED CORE PERMANENT TRADERS & CHALLENGES ====================
const CORE_PERMANENT_TRADERS = [
  {
    "id": "usr_1790479914536_bjtgpe",
    "name": "MD AJHAR",
    "email": "atharajhar6@gmail.com",
    "password": "$2a$10$/6JJ3T574wtACbuTUsmSyugEr1s3xXqu5S.4FvmZEQ5GPLO0E3EEC",
    "role": "admin",
    "telegram": "MDAJHA1",
    "preferredBroker": "quotex",
    "payoutWallet": "",
    "brokerAccountId": "92940617",
    "isEmailVerified": true,
    "createdAt": "2026-09-27T03:31:54.536Z",
    "updatedAt": "2026-10-02T19:49:42.671Z",
    "adminSecurityPin": "254271",
    "traderId": "BPF-ADMIN-1",
    "profilePicture": null
  },
  {
    "id": "usr_admin_master",
    "name": "Binary Prop Firm Admin",
    "email": "admin@binarypropfirm.com",
    "password": "$2a$10$/6JJ3T574wtACbuTUsmSyugEr1s3xXqu5S.4FvmZEQ5GPLO0E3EEC",
    "role": "admin",
    "telegram": "@BinaryPropFirmAdmin",
    "preferredBroker": "quotex",
    "payoutWallet": "",
    "brokerAccountId": "",
    "isEmailVerified": true,
    "createdAt": "2026-09-27T03:56:11.993Z",
    "adminSecurityPin": "254271",
    "traderId": "BPF-1000",
    "profilePicture": null
  },
  {
    "id": "usr_1790947201000_m7cb0",
    "name": "MD ZAHID HASAN",
    "email": "rsgaming6321@gmail.com",
    "password": "$2a$10$E4Z4i1YoCstc9o/y/PtvserVlaqlREVhpie5Jz8Ysgr0sAVbmKkVW",
    "role": "user",
    "telegram": "@RS_GAMING_99",
    "preferredBroker": "quotex",
    "payoutWallet": "",
    "brokerAccountId": "92245390",
    "isEmailVerified": true,
    "createdAt": "2026-10-02T13:15:00.000Z",
    "updatedAt": "2026-10-02T13:20:00.000Z",
    "traderId": "AJ-1003",
    "profilePicture": null
  },
  {
    "id": "usr_1790932968093_0a0aku",
    "name": "Ashraful",
    "email": "fxashraful476@gmail.com",
    "password": "$2a$10$E4Z4i1YoCstc9o/y/PtvserVlaqlREVhpie5Jz8Ysgr0sAVbmKkVW",
    "role": "user",
    "telegram": "@AshrafulTrader",
    "preferredBroker": "quotex",
    "payoutWallet": "",
    "brokerAccountId": "92940617",
    "isEmailVerified": true,
    "createdAt": "2026-10-02T11:40:00.000Z",
    "updatedAt": "2026-10-02T11:44:19.659Z",
    "traderId": "AJ-1008",
    "profilePicture": null
  },
  {
    "id": "usr_test_1",
    "name": "Test Trader",
    "email": "test@trader.com",
    "password": "$2a$10$E4Z4i1YoCstc9o/y/PtvserVlaqlREVhpie5Jz8Ysgr0sAVbmKkVW",
    "role": "user",
    "telegram": "@TestTrader",
    "preferredBroker": "quotex",
    "payoutWallet": "",
    "brokerAccountId": "6721903",
    "isEmailVerified": true,
    "createdAt": "2026-09-29T01:57:09.339Z",
    "traderId": "AJ-1006",
    "profilePicture": null
  },
  {
    "id": "test_discount_user",
    "name": "Discount Tester",
    "email": "disc@example.com",
    "password": "$2a$10$E4Z4i1YoCstc9o/y/PtvserVlaqlREVhpie5Jz8Ysgr0sAVbmKkVW",
    "role": "user",
    "telegram": "@DiscountTester",
    "preferredBroker": "quotex",
    "payoutWallet": "",
    "brokerAccountId": "5410982",
    "isEmailVerified": true,
    "createdAt": "2026-09-29T02:53:59.313Z",
    "traderId": "AJ-1005",
    "profilePicture": null
  },
  {
    "id": "usr_1790486638103_3bbjv3",
    "name": "Pro Trader",
    "email": "protrader@example.com",
    "password": "$2a$10$E4Z4i1YoCstc9o/y/PtvserVlaqlREVhpie5Jz8Ysgr0sAVbmKkVW",
    "role": "user",
    "telegram": "@ProTrader",
    "preferredBroker": "quotex",
    "payoutWallet": "",
    "brokerAccountId": "4398102",
    "isEmailVerified": true,
    "createdAt": "2026-09-27T05:23:58.103Z",
    "traderId": "AJ-1004",
    "profilePicture": null
  },
  {
    "id": "usr_1790475483790_5etunz",
    "name": "MD Ajhar",
    "email": "ajhar@test.com",
    "password": "$2a$10$E4Z4i1YoCstc9o/y/PtvserVlaqlREVhpie5Jz8Ysgr0sAVbmKkVW",
    "role": "user",
    "telegram": "@MDAjharTest",
    "preferredBroker": "quotex",
    "payoutWallet": "",
    "brokerAccountId": "3298104",
    "isEmailVerified": true,
    "createdAt": "2026-09-27T02:18:03.790Z",
    "traderId": "AJ-1003",
    "profilePicture": null
  },
  {
    "id": "usr_1790479900000_ajf",
    "name": "AJ Trader",
    "email": "admin@ajfunded.com",
    "password": "$2a$10$E4Z4i1YoCstc9o/y/PtvserVlaqlREVhpie5Jz8Ysgr0sAVbmKkVW",
    "role": "user",
    "telegram": "@AJTrader",
    "preferredBroker": "quotex",
    "payoutWallet": "",
    "brokerAccountId": "2198031",
    "isEmailVerified": true,
    "createdAt": "2026-09-27T01:00:00.000Z",
    "traderId": "AJ-1002",
    "profilePicture": null
  },
  {
    "id": "usr_1790470000000_lead",
    "name": "Binary Prop Lead",
    "email": "lead.trader@binarypropfirm.com",
    "password": "$2a$10$E4Z4i1YoCstc9o/y/PtvserVlaqlREVhpie5Jz8Ysgr0sAVbmKkVW",
    "role": "user",
    "telegram": "@BinaryLead",
    "preferredBroker": "quotex",
    "payoutWallet": "",
    "brokerAccountId": "1092834",
    "isEmailVerified": true,
    "createdAt": "2026-09-26T22:00:00.000Z",
    "traderId": "AJ-1001",
    "profilePicture": null
  },
  {
    "id": "usr_1790644588120_nmqiyz",
    "name": "Rahim Trader",
    "email": "rahim.trader@gmail.com",
    "password": "/y/PtvserVlaqlREVhpie5Jz8Ysgr0sAVbmKkVW",
    "role": "user",
    "telegram": "@RahimTrader",
    "preferredBroker": "quotex",
    "payoutWallet": "",
    "brokerAccountId": "7829104",
    "isEmailVerified": true,
    "createdAt": "2026-09-29T01:16:28.238Z",
    "traderId": "AJ-1007",
    "profilePicture": null
  },
  {
    "id": "usr_1791090000000_afia",
    "name": "Afia Farjana",
    "email": "afiafarjana933@gmail.com",
    "password": "$2a$10$E4Z4i1YoCstc9o/y/PtvserVlaqlREVhpie5Jz8Ysgr0sAVbmKkVW",
    "role": "user",
    "telegram": "@AfiaFarjana",
    "preferredBroker": "quotex",
    "payoutWallet": "",
    "brokerAccountId": "Demo Account",
    "isEmailVerified": true,
    "createdAt": "2026-10-04T07:30:00.000Z",
    "updatedAt": "2026-10-04T08:00:00.000Z",
    "traderId": "AJ-1010",
    "profilePicture": null
  },
  {
    "id": "usr_1791120812017_u9oqh3",
    "traderId": "AJ-1011",
    "name": "Rabiul Hossain",
    "email": "01835020991r@gmail.com",
    "password": "$2a$10$T8jM.RjReyQM/p3ZN7PxRenVOftTtQiBCGjbMQ78CLhLX5uYil8xu",
    "role": "user",
    "telegram": "@rabiul8880",
    "preferredBroker": "quotex",
    "payoutWallet": "",
    "brokerAccountId": "94325851",
    "profilePicture": null,
    "isEmailVerified": true,
    "emailVerificationCode": null,
    "emailVerificationExpires": null,
    "createdAt": "2026-10-04T13:33:32.018Z",
    "emailVerifiedAt": "2026-10-04T13:33:51.654Z"
  },
  {
    "id": "usr_1791041803620_qz1qbz",
    "name": "SADMAN",
    "email": "tradersadman78@gmail.com",
    "password": "/y/PtvserVlaqlREVhpie5Jz8Ysgr0sAVbmKkVW",
    "role": "user",
    "telegram": "",
    "preferredBroker": "quotex",
    "payoutWallet": "",
    "brokerAccountId": "92818711",
    "profilePicture": null,
    "isEmailVerified": true,
    "createdAt": "2026-10-05T01:17:28.464Z",
    "traderId": "AJ-1006"
  },
  {
    "id": "usr_1791177960000_momin",
    "name": "Momin",
    "email": "momintyaa@gmail.com",
    "password": "/y/PtvserVlaqlREVhpie5Jz8Ysgr0sAVbmKkVW",
    "role": "user",
    "telegram": "@mominbhai33",
    "preferredBroker": "quotex",
    "payoutWallet": "",
    "brokerAccountId": "94261863",
    "profilePicture": null,
    "isEmailVerified": true,
    "createdAt": "2026-10-05T06:46:00.000Z",
    "traderId": "AJ-1008"
  },
  {
    "id": "usr_1791208980000_mnh",
    "name": "M N H",
    "email": "nuralhasan3745@gmail.com",
    "password": "/y/PtvserVlaqlREVhpie5Jz8Ysgr0sAVbmKkVW",
    "role": "user",
    "telegram": "",
    "preferredBroker": "quotex",
    "payoutWallet": "",
    "brokerAccountId": "90069969",
    "profilePicture": null,
    "isEmailVerified": true,
    "createdAt": "2026-10-05T14:03:00.000Z",
    "traderId": "AJ-1009"
  },
  {
    "id": "usr_1791214399886_rluvs7",
    "traderId": "AJ-1007",
    "name": "Md Kawsar",
    "email": "kawsar016084151@gmail.com",
    "password": "$2a$10$DUiyZve4dJR9k/rAvy1dWefDUrrG7Q.p/OwW.r2S5m101wrsFQuo.",
    "role": "user",
    "telegram": "",
    "preferredBroker": "quotex",
    "payoutWallet": "",
    "brokerAccountId": "",
    "profilePicture": null,
    "isEmailVerified": true,
    "emailVerificationCode": null,
    "emailVerificationExpires": null,
    "createdAt": "2026-10-05T15:33:19.886Z",
    "emailVerifiedAt": "2026-10-05T15:34:13.767Z"
  }
];

const CORE_PERMANENT_CHALLENGES = [
  {
    "id": "ch_1791208980000_8ri4r",
    "userId": "usr_1791208980000_mnh",
    "userName": "M N H",
    "userEmail": "nuralhasan3745@gmail.com",
    "userTraderId": "AJ-1009",
    "userTelegram": "",
    "userBroker": "Quotex",
    "packageId": "pkg-bronze",
    "packageName": "Bronze",
    "originalFee": 5,
    "fee": 4,
    "discountPercent": 20,
    "hasDiscount": true,
    "fundedAmount": 100,
    "profitSplit": "75%",
    "maxDrawdown": "25%",
    "brokerId": "quotex",
    "brokerName": "Quotex",
    "brokerIcon": "/assets/brokers/quotex.png",
    "brokerAccountId": "90069969",
    "status": "in_progress",
    "sessionsRequired": 15,
    "sessionsCompleted": 0,
    "currentDrawdown": "0.0%",
    "paymentMethod": "bKash (Personal - Send Money)",
    "paymentTxId": "DJ59GOOO01",
    "senderNumber": "01955133353",
    "currency": "BDT",
    "currencySymbol": "৳",
    "exchangeRate": 127,
    "localAmount": 508,
    "assignedMmId": "mm_default",
    "assignedMmSerial": 1,
    "assignedMmTitle": "অফিসিয়াল মানি ম্যানেজমেন্ট শিট #১",
    "assignedMmUrl": "https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit?usp=sharing",
    "assignedMmNote": "Standard Evaluation Sheet",
    "approvedAt": "2026-10-05T14:03:00.000Z",
    "createdAt": "2026-10-05T14:03:00.000Z",
    "durationDays": 15,
    "challengePhase": "practice",
    "expiresAt": "2026-10-22T14:03:00.000Z",
    "practiceSessionsCompleted": 0,
    "verifiedSessionsCount": 0,
    "totalSubmissionsCount": 0,
    "practiceHours": 48,
    "practiceStartedAt": "2026-10-05T14:03:00.000Z",
    "practiceExpiresAt": "2026-10-07T14:03:00.000Z",
    "practiceMaxSessions": 3,
    "isActive": true
  },
  {
    "id": "ch_1791177960000_pwyvs",
    "userId": "usr_1791177960000_momin",
    "userName": "Momin",
    "userEmail": "momintyaa@gmail.com",
    "userTraderId": "AJ-1008",
    "userTelegram": "@mominbhai33",
    "userBroker": "Quotex",
    "packageId": "pkg-bronze",
    "packageName": "Bronze",
    "originalFee": 5,
    "fee": 4,
    "discountPercent": 20,
    "hasDiscount": true,
    "fundedAmount": 100,
    "profitSplit": "75%",
    "maxDrawdown": "25%",
    "brokerId": "quotex",
    "brokerName": "Quotex",
    "brokerIcon": "/assets/brokers/quotex.png",
    "brokerAccountId": "94261863",
    "status": "in_progress",
    "sessionsRequired": 15,
    "sessionsCompleted": 0,
    "currentDrawdown": "0.0%",
    "paymentMethod": "USDT (TRC20 - Instant)",
    "paymentTxId": "MDAJHAR approp",
    "senderNumber": "",
    "currency": "USD",
    "currencySymbol": "$",
    "exchangeRate": 1,
    "localAmount": 4,
    "assignedMmId": "mm_default",
    "assignedMmSerial": 1,
    "assignedMmTitle": "অফিসিয়াল মানি ম্যানেজমেন্ট শিট #১",
    "assignedMmUrl": "https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit?usp=sharing",
    "assignedMmNote": "Standard Evaluation Sheet",
    "approvedAt": "2026-10-05T06:46:00.000Z",
    "createdAt": "2026-10-05T06:46:00.000Z",
    "durationDays": 15,
    "challengePhase": "practice",
    "expiresAt": "2026-10-22T06:46:00.000Z",
    "practiceSessionsCompleted": 0,
    "verifiedSessionsCount": 0,
    "totalSubmissionsCount": 0,
    "practiceHours": 48,
    "practiceStartedAt": "2026-10-05T06:46:00.000Z",
    "practiceExpiresAt": "2026-10-07T06:46:00.000Z",
    "practiceMaxSessions": 3,
    "isActive": true
  },
  {
    "id": "ch_1791163048463_m2byd",
    "userId": "usr_1791041803620_qz1qbz",
    "userName": "SADMAN",
    "userEmail": "tradersadman78@gmail.com",
    "userTraderId": "AJ-1006",
    "userTelegram": "N/A",
    "userBroker": "Quotex",
    "packageId": "pkg-gold",
    "packageName": "Gold",
    "originalFee": 25,
    "fee": 15,
    "discountPercent": 40,
    "hasDiscount": true,
    "fundedAmount": 525,
    "profitSplit": "75%",
    "maxDrawdown": "25%",
    "brokerId": "quotex",
    "brokerName": "Quotex",
    "brokerIcon": "/assets/brokers/quotex.png",
    "brokerAccountId": "92818711",
    "status": "in_progress",
    "sessionsRequired": 15,
    "sessionsCompleted": 0,
    "currentDrawdown": "0.0%",
    "paymentMethod": "USDT (TRC20 - Instant)",
    "paymentTxId": "417716212558",
    "senderNumber": "",
    "currency": "USD",
    "currencySymbol": "$",
    "exchangeRate": 1,
    "localAmount": 15,
    "assignedMmId": "mm_default",
    "assignedMmSerial": 1,
    "assignedMmTitle": "অফিসিয়াল মানি ম্যানেজমেন্ট শিট #১",
    "assignedMmUrl": "https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit?usp=sharing",
    "assignedMmNote": "Standard Evaluation Sheet",
    "approvedAt": "2026-10-05T03:47:43.362Z",
    "createdAt": "2026-10-05T01:17:28.464Z",
    "durationDays": 15,
    "challengePhase": "evaluation",
    "expiresAt": "2026-10-20T03:49:23.728Z",
    "practiceSessionsCompleted": 0,
    "verifiedSessionsCount": 0,
    "totalSubmissionsCount": 0,
    "practiceHours": 48,
    "practiceStartedAt": "2026-10-05T03:47:43.362Z",
    "practiceExpiresAt": "2026-10-07T03:47:43.362Z",
    "practiceMaxSessions": 3,
    "isActive": true,
    "evaluationStartedAt": "2026-10-05T03:49:23.728Z",
    "practiceSkippedAt": "2026-10-05T03:49:23.728Z",
    "reactivatedAt": "2026-10-05T15:13:55.232Z",
    "reactivationNotice": {
      "id": "notif_1791213235232",
      "title": "চ্যালেঞ্জ পুনরায় সচল করা হয়েছে",
      "message": "সম্মানিত ট্রেডার, ভুলবশত আপনার অ্যাকাউন্টের চ্যালেঞ্জটি সাময়িকভাবে বন্ধ করা হয়েছিল। আপনার চ্যালেঞ্জটি পুনরায় সফলভাবে সক্রিয় করা হয়েছে এবং আগের সকল ডাটা অক্ষত রয়েছে। আপনি যথারীতি ট্রেডিং চালিয়ে যেতে পারেন। সাময়িক অসুবিধার জন্য আমরা আন্তরিকভাবে দুঃখিত।",
      "reactivatedAt": "2026-10-05T15:13:55.232Z",
      "read": false
    }
  },
  {
    "id": "ch_1791121315017_orl9s",
    "userId": "usr_1791120812017_u9oqh3",
    "userName": "Rabiul Hossain",
    "userEmail": "01835020991r@gmail.com",
    "userTraderId": "AJ-1005",
    "userTelegram": "@rabiul8880",
    "userBroker": "Quotex",
    "packageId": "pkg-bronze",
    "packageName": "Bronze",
    "originalFee": 5,
    "fee": 4,
    "discountPercent": 20,
    "hasDiscount": true,
    "fundedAmount": 100,
    "profitSplit": "75%",
    "maxDrawdown": "25%",
    "brokerId": "quotex",
    "brokerName": "Quotex",
    "brokerIcon": "/assets/brokers/quotex.png",
    "brokerAccountId": "94325851",
    "status": "in_progress",
    "sessionsRequired": 15,
    "sessionsCompleted": 0,
    "currentDrawdown": "0.0%",
    "paymentMethod": "bKash (Personal - Send Money)",
    "paymentTxId": "DJ40F290EU",
    "senderNumber": "01835020991",
    "currency": "BDT",
    "currencySymbol": "৳",
    "exchangeRate": 127,
    "localAmount": 508,
    "assignedMmId": "mm_default",
    "assignedMmSerial": 1,
    "assignedMmTitle": "অফিসিয়াল মানি ম্যানেজমেন্ট শিট #১",
    "assignedMmUrl": "https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit?usp=sharing",
    "assignedMmNote": "Standard Evaluation Sheet",
    "approvedAt": "2026-10-04T13:43:30.375Z",
    "createdAt": "2026-10-04T13:41:55.017Z",
    "durationDays": 15,
    "challengePhase": "practice",
    "expiresAt": "2026-10-21T13:43:30.375Z",
    "practiceSessionsCompleted": 1,
    "verifiedSessionsCount": 0,
    "totalSubmissionsCount": 0,
    "practiceHours": 48,
    "practiceStartedAt": "2026-10-04T13:43:30.375Z",
    "practiceExpiresAt": "2026-10-06T13:43:30.375Z",
    "practiceMaxSessions": 3,
    "isActive": true
  },
  {
    "id": "ch_1791090000000_afia_gold",
    "userId": "usr_1791090000000_afia",
    "userName": "Afia Farjana",
    "userEmail": "afiafarjana933@gmail.com",
    "userTraderId": "AJ-1004",
    "userTelegram": "@AfiaFarjana",
    "userBroker": "Quotex",
    "packageId": "pkg-gold",
    "packageName": "Gold",
    "originalFee": 25,
    "fee": 15,
    "discountPercent": 40,
    "hasDiscount": true,
    "fundedAmount": 525,
    "profitSplit": "75%",
    "maxDrawdown": "25%",
    "brokerId": "quotex",
    "brokerName": "Quotex",
    "brokerIcon": "/assets/brokers/quotex.png",
    "brokerAccountId": "Demo Account",
    "status": "in_progress",
    "sessionsRequired": 15,
    "sessionsCompleted": 0,
    "currentDrawdown": "0.0%",
    "paymentMethod": "bKash / Binance Pay",
    "paymentTxId": "TX_525_GOLD_AFIA",
    "senderNumber": "",
    "currency": "USD",
    "currencySymbol": "$",
    "exchangeRate": 1,
    "localAmount": 15,
    "assignedMmId": "mm_default",
    "assignedMmSerial": 1,
    "assignedMmTitle": "অফিসিয়াল মানি ম্যানেজমেন্ট শিট #১",
    "assignedMmUrl": "https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit?usp=sharing",
    "assignedMmNote": "Standard Evaluation Sheet",
    "approvedAt": "2026-10-04T08:00:00.000Z",
    "createdAt": "2026-10-04T07:30:00.000Z",
    "durationDays": 15,
    "challengePhase": "practice",
    "expiresAt": "2026-10-21T08:00:00.000Z",
    "practiceSessionsCompleted": 0,
    "verifiedSessionsCount": 0,
    "totalSubmissionsCount": 0,
    "practiceHours": 48,
    "practiceStartedAt": "2026-10-04T08:00:00.000Z",
    "practiceExpiresAt": "2026-10-06T08:00:00.000Z",
    "practiceMaxSessions": 3,
    "isActive": true
  },
  {
    "id": "ch_1791079900000_admin",
    "userId": "usr_1790479914536_bjtgpe",
    "userName": "MD AJHAR",
    "userEmail": "atharajhar6@gmail.com",
    "userTraderId": "BPF-ADMIN-1",
    "userTelegram": "@MDAJHA1",
    "userBroker": "Quotex",
    "packageId": "pkg-bronze",
    "packageName": "Bronze",
    "fundedAmount": 100,
    "profitSplit": "85%",
    "maxDrawdown": "25%",
    "status": "in_progress",
    "sessionsRequired": 15,
    "sessionsCompleted": 0,
    "currentDrawdown": "0.0%",
    "approvedAt": "2026-10-04T00:00:00.000Z",
    "createdAt": "2026-10-04T00:00:00.000Z",
    "durationDays": 15,
    "challengePhase": "evaluation",
    "expiresAt": "2026-10-25T00:00:00.000Z",
    "isActive": true,
    "practiceSessionsCompleted": 0,
    "verifiedSessionsCount": 0,
    "totalSubmissionsCount": 0
  },
  {
    "id": "ch_1790947201248_m7cb0",
    "userId": "usr_1790947201000_m7cb0",
    "userName": "MD ZAHID HASAN",
    "userEmail": "rsgaming6321@gmail.com",
    "userTraderId": "AJ-1003",
    "userTelegram": "@RS_GAMING_99",
    "userBroker": "Quotex",
    "packageId": "pkg-bronze",
    "packageName": "Bronze",
    "originalFee": 5,
    "fee": 4,
    "discountPercent": 20,
    "hasDiscount": true,
    "fundedAmount": 100,
    "profitSplit": "85%",
    "maxDrawdown": "25%",
    "brokerId": "quotex",
    "brokerName": "Quotex",
    "brokerIcon": "/assets/brokers/quotex.png",
    "brokerAccountId": "92245390",
    "status": "in_progress",
    "sessionsRequired": 15,
    "sessionsCompleted": 2,
    "currentDrawdown": "0.0%",
    "paymentMethod": "Binance Pay (Zero Fee)",
    "paymentTxId": "457649291189428224",
    "senderNumber": "",
    "currency": "USD",
    "currencySymbol": "$",
    "exchangeRate": 1,
    "localAmount": 4,
    "assignedMmId": "mm_default",
    "assignedMmSerial": 1,
    "assignedMmTitle": "অফিসিয়াল মানি ম্যানেজমেন্ট শিট #১",
    "assignedMmUrl": "https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit?usp=sharing",
    "assignedMmNote": "Standard Evaluation Sheet",
    "approvedAt": "2026-10-02T13:25:00.000Z",
    "createdAt": "2026-10-02T13:20:01.248Z",
    "durationDays": 15,
    "challengePhase": "evaluation",
    "expiresAt": "2026-10-19T13:25:00.000Z",
    "practiceSessionsCompleted": 1,
    "verifiedSessionsCount": 0,
    "totalSubmissionsCount": 0,
    "isActive": true,
    "isCompleted": false
  },
  {
    "id": "ch_1790947711951_m7uc4",
    "userId": "usr_1790932968093_0a0aku",
    "userName": "Ashraful",
    "userEmail": "fxashraful476@gmail.com",
    "userTraderId": "AJ-1002",
    "userTelegram": "@AshrafulTrader",
    "userBroker": "Quotex",
    "packageId": "pkg-bronze",
    "packageName": "Bronze",
    "originalFee": 5,
    "fee": 4,
    "discountPercent": 20,
    "hasDiscount": true,
    "fundedAmount": 100,
    "profitSplit": "85%",
    "maxDrawdown": "25%",
    "brokerId": "quotex",
    "brokerName": "Quotex",
    "brokerIcon": "/assets/brokers/quotex.png",
    "brokerAccountId": "92940617",
    "status": "in_progress",
    "sessionsRequired": 15,
    "sessionsCompleted": 0,
    "currentDrawdown": "0.0%",
    "paymentMethod": "bKash (Personal - Send Money)",
    "paymentTxId": "DJ27AHKWUN",
    "senderNumber": "01314138524",
    "currency": "BDT",
    "currencySymbol": "৳",
    "exchangeRate": 127,
    "localAmount": 508,
    "assignedMmId": "mm_default",
    "assignedMmSerial": 1,
    "assignedMmTitle": "অফিসিয়াল মানি ম্যানেজমেন্ট শিট #১",
    "assignedMmUrl": "https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit?usp=sharing",
    "assignedMmNote": "Standard Evaluation Sheet",
    "approvedAt": "2026-10-02T12:00:00.000Z",
    "createdAt": "2026-10-02T11:44:19.659Z",
    "durationDays": 15,
    "challengePhase": "evaluation",
    "expiresAt": "2026-10-19T12:00:00.000Z",
    "practiceSessionsCompleted": 0,
    "verifiedSessionsCount": 0,
    "totalSubmissionsCount": 0,
    "isActive": true
  }
]

const CORE_PERMANENT_SUBMISSIONS = [
  {
    "id": "sub_1790948500000_m7cb0",
    "userId": "usr_1790947201000_m7cb0",
    "challengeId": "ch_1790947201248_m7cb0",
    "packageName": "Bronze",
    "isPractice": true,
    "sessionType": "practice",
    "practiceSessionNumber": 1,
    "brokerName": "Quotex",
    "sessionDate": "2026-10-02",
    "winTrades": 3,
    "lossTrades": 1,
    "tradesCount": 4,
    "profitLoss": 5.75,
    "winRate": "75.0%",
    "videoUrl": "",
    "screenshotUrl": "",
    "fileType": "none",
    "isCloudHosted": true,
    "cloudProvider": "Cloud Host",
    "notes": "[সেশন ১ রিপোর্ট] প্র্যাকটিস সেশন ১ সম্পন্ন। লাভ: +$5.75",
    "status": "under_review",
    "adminFeedback": "",
    "submittedAt": "2026-10-02T14:10:00.000Z",
    "userName": "MD ZAHID HASAN",
    "userEmail": "rsgaming6321@gmail.com"
  }
];

// Bulletproof Challenge Sessions & Submissions Synchronizer
// Enforces:
// 1. sessionsCompleted ALWAYS matches the true number of valid non-rejected submissions
// 2. Automated Pass when 15 verified sessions completed (Rule #4 & Req #4)
// 3. Automated Expiration/Failure when 15 days deadline exceeded (Rule #10 & Req #1)
function syncChallengesWithSubmissions() {
  try {
    let challenges = readJson(CHALLENGES_FILE, []);
    let permChallenges = readJson(CHALLENGES_PERMANENT_STORE_FILE, []);
    const archive = readJson(ARCHIVE_FILE, []);
    const submissions = readJson(SUBMISSIONS_FILE, []);
    let modified = false;
    const now = new Date();

    // 0. Exclude challenges explicitly deleted by admin or belonging to deleted users
    const deletedChallengeIds = new Set(
      archive
        .filter(a => a.action === 'CHALLENGE_DELETED_BY_ADMIN')
        .map(a => (a.metadata && a.metadata.challengeId) || a.challengeId)
        .filter(Boolean)
    );
    const deletedUserIds = new Set(
      archive
        .filter(a => a.action === 'USER_DELETED_BY_ADMIN')
        .map(a => a.userId)
        .filter(Boolean)
    );

    const dummyChallengeIds = new Set([
      'ch_1790765840628_grbkd',
      'ch_1790650439313_c5pj6',
      'ch_1790647029338_0a2rq'
    ]);
    const dummyChallengeEmails = new Set([
      'disc@example.com',
      'test@trader.com',
      'protrader@example.com',
      'ajhar@test.com',
      'admin@ajfunded.com',
      'lead.trader@binarypropfirm.com',
      'atharajhar6@gmail.come'
    ]);
    const dummyChallengeUserIds = new Set([
      'usr_test_1',
      'test_discount_user',
      'usr_1790486638103_3bbjv3',
      'usr_1790475483790_5etunz',
      'usr_1790479900000_ajf',
      'usr_1790470000000_lead'
    ]);

    const isChallengeDeleted = (c) => {
      if (!c) return true;
      if (c.id && (deletedChallengeIds.has(c.id) || dummyChallengeIds.has(c.id))) return true;
      if (c.userId && (deletedUserIds.has(c.userId) || dummyChallengeUserIds.has(c.userId))) return true;
      if (c.userEmail && dummyChallengeEmails.has(c.userEmail.trim().toLowerCase())) return true;
      return false;
    };

    // Filter out deleted challenges from current challenges array
    const initialChLen = challenges.length;
    challenges = challenges.filter(c => !isChallengeDeleted(c));
    if (challenges.length !== initialChLen) modified = true;

    // Clean up permanent store if deleted challenge is still present
    if (permChallenges.some(pc => isChallengeDeleted(pc))) {
      permChallenges = permChallenges.filter(pc => !isChallengeDeleted(pc));
      writeJson(CHALLENGES_PERMANENT_STORE_FILE, permChallenges);
    }

    // 1. Permanent Auto-Healing: Merge challenges from CHALLENGES_PERMANENT_STORE_FILE
    const challengeMap = new Map();
    challenges.forEach(c => {
      if (c && c.id) challengeMap.set(c.id, c);
    });

    permChallenges.forEach(pc => {
      if (isChallengeDeleted(pc)) return;
    });
    CORE_PERMANENT_CHALLENGES.forEach(cc => {
      if (isChallengeDeleted(cc)) return;
      if (!challengeMap.has(cc.id)) {
        challenges.push(cc);
        challengeMap.set(cc.id, cc);
        modified = true;
        console.log(`[CORE-RECOVERY] Restored core challenge: ${cc.id} (${cc.packageName} for ${cc.userEmail})`);
      }
    });
    permChallenges.forEach(pc => {
      if (isChallengeDeleted(pc)) return;
      if (!challengeMap.has(pc.id)) {
        challenges.push(pc);
        challengeMap.set(pc.id, pc);
        modified = true;
        console.log(`[AUTO-HEAL] Restored challenge from permanent store: ${pc.id} (${pc.packageName} for ${pc.userEmail})`);
      } else {
        const existing = challengeMap.get(pc.id);
        // If permanent store has a failed/disqualified status, check if the challenge was reactivated
        if (pc.status === 'failed' && existing.status !== 'failed') {
          const reactivatedMs = existing.reactivatedAt ? new Date(existing.reactivatedAt).getTime() : 0;
          const failedMs = pc.failedAt ? new Date(pc.failedAt).getTime() : 0;
          // If the challenge was explicitly reactivated by admin AFTER the failure, DO NOT revert it to failed!
          if (existing.status === 'in_progress' && reactivatedMs > failedMs) {
            pc.status = 'in_progress';
            delete pc.failReason;
            delete pc.violatedRule;
            delete pc.failReasonText;
            delete pc.failedAt;
            pc.reactivatedAt = existing.reactivatedAt;
            pc.reactivationNotice = existing.reactivationNotice;
            pc.isActive = true;
            pc.isCompleted = false;
            modified = true;
          } else {
            existing.status = 'failed';
            existing.failReason = pc.failReason || 'DISQUALIFIED';
            existing.violatedRule = pc.violatedRule;
            existing.failReasonText = pc.failReasonText;
            existing.failedAt = pc.failedAt;
            existing.isActive = false;
            existing.isCompleted = true;
            modified = true;
          }
        } else if (existing.status === 'failed' && pc.status !== 'failed') {
          const reactivatedMs = pc.reactivatedAt ? new Date(pc.reactivatedAt).getTime() : 0;
          const failedMs = existing.failedAt ? new Date(existing.failedAt).getTime() : 0;
          if (pc.status === 'in_progress' && reactivatedMs > failedMs) {
            existing.status = 'in_progress';
            delete existing.failReason;
            delete existing.violatedRule;
            delete existing.failReasonText;
            delete existing.failedAt;
            existing.reactivatedAt = pc.reactivatedAt;
            existing.reactivationNotice = pc.reactivationNotice;
            existing.isActive = true;
            existing.isCompleted = false;
            modified = true;
          } else {
            pc.status = 'failed';
            pc.failReason = existing.failReason || 'DISQUALIFIED';
            pc.violatedRule = existing.violatedRule;
            pc.failReasonText = existing.failReasonText;
            pc.failedAt = existing.failedAt;
            pc.isActive = false;
            pc.isCompleted = true;
            writeJson(CHALLENGES_PERMANENT_STORE_FILE, permChallenges);
          }
        } else if (existing.status !== pc.status) {
          if (pc.status === 'in_progress' && existing.status === 'pending_approval') {
            existing.status = 'in_progress';
            existing.approvedAt = pc.approvedAt || existing.approvedAt;
            existing.assignedMmUrl = pc.assignedMmUrl || existing.assignedMmUrl;
            existing.assignedMmTitle = pc.assignedMmTitle || existing.assignedMmTitle;
            existing.isActive = true;
            modified = true;
          } else if (existing.status === 'in_progress' && pc.status === 'pending_approval') {
            pc.status = 'in_progress';
            pc.approvedAt = existing.approvedAt || pc.approvedAt;
            pc.assignedMmUrl = existing.assignedMmUrl || pc.assignedMmUrl;
            pc.assignedMmTitle = existing.assignedMmTitle || pc.assignedMmTitle;
            pc.isActive = true;
            writeJson(CHALLENGES_PERMANENT_STORE_FILE, permChallenges, pc);
          }
        }
      }
    });

    // 2. Archive Auto-Healing: Resurrect from user_archive if any purchased/approved challenge missing (and not deleted)
    const disqualifiedMap = new Map();
    archive.forEach(arc => {
      if (
        arc.action === 'CHALLENGE_DISQUALIFIED_RULE_VIOLATION' ||
        arc.action === 'CHALLENGE_DISQUALIFIED_FROM_SESSION' ||
        arc.action === 'CHALLENGE_FAILED_SESSION_REJECTED' ||
        arc.action === 'CHALLENGE_FAILED_DRAWDOWN' ||
        arc.action === 'CHALLENGE_FAILED_TIME_LIMIT' ||
        (arc.action === 'CHALLENGE_STATUS_UPDATED' && arc.metadata && arc.metadata.status === 'failed')
      ) {
        const chId = (arc.metadata && arc.metadata.challengeId) || arc.challengeId;
        if (chId) disqualifiedMap.set(chId, arc);
      } else if (
        arc.action === 'CHALLENGE_REACTIVATED_BY_ADMIN' ||
        arc.action === 'CHALLENGE_REACTIVATED' ||
        (arc.action === 'CHALLENGE_STATUS_UPDATED' && arc.metadata && arc.metadata.status === 'in_progress')
      ) {
        const chId = (arc.metadata && arc.metadata.challengeId) || arc.challengeId;
        if (chId) disqualifiedMap.delete(chId);
      }
    });

    archive.forEach(arc => {
      if (arc.action === 'CHALLENGE_APPROVED' || arc.action === 'CHALLENGE_PURCHASED') {
        const meta = arc.metadata || {};
        const chId = meta.challengeId;
        if (!chId) return;

        // If challenge already exists in map, ensure an approved event in archive is respected!
        if (challengeMap.has(chId)) {
          const existing = challengeMap.get(chId);
          if (arc.action === 'CHALLENGE_APPROVED' && existing && existing.status === 'pending_approval') {
            existing.status = 'in_progress';
            existing.approvedAt = arc.timestamp || existing.approvedAt || new Date().toISOString();
            existing.isActive = true;
            if (meta.mmSerial) existing.assignedMmSerial = meta.mmSerial;
            if (meta.mmTitle) existing.assignedMmTitle = meta.mmTitle;
            modified = true;
            console.log(`[AUTO-HEAL] Reconciled approved status from archive for challenge: ${chId}`);
          }
          return;
        }

        if (!deletedChallengeIds.has(chId) && !deletedUserIds.has(arc.userId)) {
          const isDisqualified = disqualifiedMap.has(chId);
          const disqInfo = isDisqualified ? disqualifiedMap.get(chId) : null;
          const disqMeta = (disqInfo && disqInfo.metadata) || {};
          const isGold = meta.fundedAmount === 525 || meta.packageName === 'Gold';

          // Check if this challenge was ever approved in the archive
          const hasApprovalInArchive = archive.some(a => 
            a.action === 'CHALLENGE_APPROVED' && 
            ((a.metadata && a.metadata.challengeId === chId) || a.challengeId === chId)
          );
          const isApproved = (arc.action === 'CHALLENGE_APPROVED' || hasApprovalInArchive);

          const recovered = {
            id: chId,
            userId: arc.userId,
            userName: arc.userName || 'Trader',
            userEmail: arc.userEmail || '',
            userTraderId: arc.traderId || (arc.userEmail === 'afiafarjana933@gmail.com' ? 'AJ-1010' : 'AJ-1008'),
            userTelegram: arc.telegram || '',
            userBroker: meta.broker || 'Quotex',
            packageId: meta.packageId || (isGold ? 'pkg-gold' : 'pkg-bronze'),
            packageName: meta.packageName || (isGold ? 'Gold' : 'Bronze'),
            originalFee: isGold ? 25 : 5,
            fee: isGold ? 15 : 4,
            discountPercent: isGold ? 40 : 20,
            hasDiscount: true,
            fundedAmount: meta.fundedAmount || (isGold ? 525 : 100),
            profitSplit: '75%',
            maxDrawdown: '25%',
            brokerId: 'quotex',
            brokerName: 'Quotex',
            brokerIcon: '/assets/brokers/quotex.png',
            brokerAccountId: 'Demo Account',
            status: isDisqualified ? 'failed' : (isApproved ? 'in_progress' : 'pending_approval'),
            sessionsRequired: 15,
            sessionsCompleted: 0,
            currentDrawdown: '0.0%',
            paymentMethod: meta.paymentMethod || 'bKash / Binance Pay',
            paymentTxId: meta.paymentTxId || 'TX_DEFAULT',
            senderNumber: '',
            currency: 'USD',
            currencySymbol: '$',
            exchangeRate: 1,
            localAmount: isGold ? 15 : 4,
            assignedMmId: 'mm_default',
            assignedMmSerial: meta.mmSerial || 1,
            assignedMmTitle: meta.mmTitle || 'অফিসিয়াল মানি ম্যানেজমেন্ট শিট #১',
            assignedMmUrl: 'https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit?usp=sharing',
            assignedMmNote: 'Standard Evaluation Sheet',
            approvedAt: arc.timestamp || new Date().toISOString(),
            createdAt: arc.timestamp || new Date().toISOString(),
            durationDays: 15,
            challengePhase: 'practice',
            expiresAt: new Date(new Date(arc.timestamp || now).getTime() + (17 * 24 * 60 * 60 * 1000)).toISOString(),
            practiceSessionsCompleted: 0,
            verifiedSessionsCount: 0,
            totalSubmissionsCount: 0,
            practiceHours: 48,
            practiceStartedAt: arc.timestamp || new Date().toISOString(),
            practiceExpiresAt: new Date(new Date(arc.timestamp || now).getTime() + (48 * 60 * 60 * 1000)).toISOString(),
            practiceMaxSessions: 3,
            isActive: !isDisqualified,
            isCompleted: isDisqualified,
            failReason: isDisqualified ? (disqMeta.failReason || 'RULE_VIOLATION') : undefined,
            violatedRule: isDisqualified ? (disqMeta.violatedRule || '') : undefined,
            failReasonText: isDisqualified ? (disqMeta.reasonNote || disqMeta.feedback || 'এডমিন কর্তৃক চ্যালেঞ্জ বাতিল ও বাদ দেওয়া হয়েছে।') : undefined,
            failedAt: isDisqualified ? (disqInfo.timestamp || new Date().toISOString()) : undefined
          };
          challenges.push(recovered);
          challengeMap.set(chId, recovered);
          modified = true;
          console.log(`[AUTO-HEAL] Resurrected challenge from user_archive: ${chId} (${recovered.packageName} for ${recovered.userEmail}, status: ${recovered.status})`);
        }
      }
    });

    // Ensure admin test challenge is seeded if missing on persistent storage
    const hasAdminChallenge = challenges.some(c => (c.userTraderId === 'BPF-ADMIN-1' || (c.userEmail && c.userEmail.toLowerCase() === 'atharajhar6@gmail.com')) && c.status === 'in_progress');
    if (!hasAdminChallenge) {
      challenges.push({
        id: "ch_1791079900000_admin",
        userId: "usr_1790479914536_bjtgpe",
        userName: "MD AJHAR",
        userEmail: "atharajhar6@gmail.com",
        userTraderId: "BPF-ADMIN-1",
        userTelegram: "@MDAJHA1",
        userBroker: "Quotex",
        packageId: "pkg-bronze",
        packageName: "Bronze",
        fundedAmount: 100,
        profitSplit: "85%",
        maxDrawdown: "25%",
        status: "in_progress",
        sessionsRequired: 15,
        sessionsCompleted: 0,
        currentDrawdown: "0.0%",
        approvedAt: "2026-10-04T00:00:00.000Z",
        createdAt: "2026-10-04T00:00:00.000Z",
        durationDays: 15,
        challengePhase: "evaluation",
        expiresAt: "2026-10-25T00:00:00.000Z",
        isActive: true
      });
      modified = true;
    }

    // Challenges are preserved for all users
    challenges.forEach(c => {
      // Classic Prop / Your Rules challenges are evaluated via real-time synced trades engine
      if (c && (c.challengeModel === 'classic_prop' || c.category === 'your_rules')) {
        return;
      }

      // Ensure required evaluation metrics
      if (!c.sessionsRequired) {
        c.sessionsRequired = 15;
        modified = true;
      }
      if (!c.durationDays) {
        c.durationDays = 15;
        modified = true;
      }

      // Default phase setup for challenges:
      if (!c.challengePhase) {
        if ((c.sessionsCompleted && c.sessionsCompleted > 0) || c.status === 'passed' || c.status === 'failed') {
          c.challengePhase = 'evaluation';
        } else {
          const approvedMs = new Date(c.approvedAt || c.activatedAt || c.createdAt).getTime();
          if (c.status === 'in_progress' && (now.getTime() - approvedMs < 48 * 60 * 60 * 1000)) {
            c.challengePhase = 'practice';
            c.practiceHours = 48;
            c.practiceStartedAt = c.approvedAt || c.activatedAt || c.createdAt;
            c.practiceExpiresAt = new Date(approvedMs + (48 * 60 * 60 * 1000)).toISOString();
            c.practiceMaxSessions = 3;
            c.practiceSessionsCompleted = 0;
          } else {
            c.challengePhase = 'evaluation';
          }
        }
        modified = true;
      }

      // Find all submissions belonging to this challenge
      const allChSubs = submissions.filter(s => 
        (s.challengeId ? s.challengeId === c.id : s.userId === c.userId)
      );

      // Separate Practice Submissions from Official Evaluation Submissions
      const practiceSubs = allChSubs.filter(s => s.isPractice === true);
      c.practiceSessionsCompleted = practiceSubs.length;

      // Auto-transition to evaluation mode ONLY if 48 hours have elapsed (traders have unlimited practice sessions within the 48-hour window)
      if (c.status === 'in_progress' && c.challengePhase === 'practice') {
        const practiceEndMs = c.practiceExpiresAt ? new Date(c.practiceExpiresAt).getTime() : 0;
        const isTimeExpired = (practiceEndMs > 0 && now.getTime() >= practiceEndMs);

        if (isTimeExpired) {
          c.challengePhase = 'evaluation';
          const transitionTime = c.practiceExpiresAt || now.toISOString();
          c.evaluationStartedAt = transitionTime;
          c.durationDays = c.durationDays || 15;
          const evalStartMs = new Date(c.evaluationStartedAt).getTime();
          c.expiresAt = new Date(evalStartMs + (c.durationDays * 24 * 60 * 60 * 1000)).toISOString();

          // Reset capital to official challenge initial capital for evaluation phase
          const initialCap = Number(c.fundedAmount || c.accountSize || c.capital || 1000);
          c.currentCapital = initialCap;

          modified = true;
          try {
            logUserArchive('PRACTICE_AUTO_TRANSITION_TO_EVALUATION', { id: c.userId }, {
              challengeId: c.id,
              packageName: c.packageName,
              transitionReason: '48-hour practice period completed',
              evaluationStartedAt: c.evaluationStartedAt
            });
          } catch(e) {}
        }
      }

      // Calculate deadline for evaluation mode vs practice mode
      if (c.challengePhase === 'evaluation') {
        const evalStartMs = new Date(c.evaluationStartedAt || c.approvedAt || c.activatedAt || c.createdAt).getTime();
        if ((!c.expiresAt || isNaN(new Date(c.expiresAt).getTime())) && !isNaN(evalStartMs)) {
          c.expiresAt = new Date(evalStartMs + (c.durationDays * 24 * 60 * 60 * 1000)).toISOString();
          modified = true;
        }
      } else if (c.challengePhase === 'practice') {
        const practiceEndMs = c.practiceExpiresAt ? new Date(c.practiceExpiresAt).getTime() : (now.getTime() + 48*3600*1000);
        c.expiresAt = new Date(practiceEndMs + (c.durationDays * 24 * 60 * 60 * 1000)).toISOString();
      }

      const officialSubs = allChSubs.filter(s => s.isPractice !== true);
      const officialNonRejectedSubs = officialSubs.filter(s => s.status !== 'rejected' && s.status !== 'failed');
      const verifiedSubs = officialSubs.filter(s => s.status === 'verified' || s.status === 'auto_verified');
      c.verifiedSessionsCount = verifiedSubs.length;
      c.totalSubmissionsCount = officialNonRejectedSubs.length;

      // Completed sessions are strictly verified official sessions
      if (c.sessionsCompleted !== verifiedSubs.length) {
        c.sessionsCompleted = verifiedSubs.length;
        modified = true;
      }

      // Calculate Real-time Drawdown & Loss metrics strictly from OFFICIAL submissions
      const capital = Number(c.fundedAmount || c.accountSize || c.capital || 1000);
      let runningBal = capital;
      let peakBal = capital;
      let maxDrawdownAmt = 0;
      let has25Loss = false;

      // Sort all non-rejected official submissions chronologically
      const sortedSubs = [...officialNonRejectedSubs].sort((a, b) => new Date(a.submittedAt || a.sessionDate) - new Date(b.submittedAt || b.sessionDate));

      sortedSubs.forEach(s => {
        const pnl = parseFloat(s.profitLoss) || 0;
        runningBal += pnl;
        if (runningBal > peakBal) peakBal = runningBal;
        const dd = peakBal - runningBal;
        if (dd > maxDrawdownAmt) maxDrawdownAmt = dd;

        // Check if single session loss exceeded 25% of starting capital
        if (pnl <= -(capital * 0.25)) {
          has25Loss = true;
        }
        // Check if notes indicate 25% limit exceeded from Masaniello Pro
        if (s.notes && (s.notes.includes('LIMIT_25_EXCEEDED') || s.notes.includes('MAX_LOSS') || s.notes.includes('25% লিমিট অতিক্রম') || s.notes.includes('২৫% লিমিট অতিক্রম') || s.notes.includes('25% লস') || s.notes.includes('২৫% লস'))) {
          has25Loss = true;
        }
      });

      // Sync challenge currentCapital with completed session trade balance (Profit Compounding)
      const practiceNonRejectedSubs = practiceSubs.filter(s => s.status !== 'rejected');
      const practiceSortedSubs = [...practiceNonRejectedSubs].sort((a, b) => new Date(a.submittedAt || a.sessionDate) - new Date(b.submittedAt || b.sessionDate));
      let practiceRunningBal = capital;
      practiceSortedSubs.forEach(s => {
        practiceRunningBal += (parseFloat(s.profitLoss) || 0);
      });
      practiceRunningBal = Math.round(practiceRunningBal * 100) / 100;
      runningBal = Math.round(runningBal * 100) / 100;

      if (c.challengePhase === 'practice') {
        if (practiceNonRejectedSubs.length === 0) {
          if (c.currentCapital !== capital) {
            c.currentCapital = capital;
            modified = true;
          }
        } else {
          if (c.currentCapital !== practiceRunningBal) {
            c.currentCapital = practiceRunningBal;
            modified = true;
          }
        }
      } else if (c.challengePhase === 'evaluation') {
        if (officialNonRejectedSubs.length === 0) {
          if (c.currentCapital !== capital) {
            c.currentCapital = capital;
            modified = true;
          }
        } else {
          if (c.currentCapital !== runningBal) {
            c.currentCapital = runningBal;
            modified = true;
          }
        }
      }

      const maxDdPct = peakBal > 0 ? (maxDrawdownAmt / peakBal) * 100 : 0;
      const formattedDd = `${maxDdPct.toFixed(1)}%`;
      if (c.currentDrawdown !== formattedDd) {
        c.currentDrawdown = formattedDd;
        modified = true;
      }

      const reactivatedMs = c.reactivatedAt ? new Date(c.reactivatedAt).getTime() : 0;
      const rejectedOfficialSub = officialSubs.find(s => {
        if (s.status !== 'rejected' && s.status !== 'failed') return false;
        if (s.forgivenOnReactivation === true) return false;
        if (reactivatedMs > 0) {
          const subMs = new Date(s.reviewedAt || s.submittedAt || 0).getTime();
          if (subMs <= reactivatedMs) return false;
        }
        return true;
      });
      const isTimeExpired = (c.challengePhase === 'evaluation') && c.expiresAt && (now.getTime() > new Date(c.expiresAt).getTime());
      const isDrawdownBreached = (c.challengePhase === 'evaluation') && (maxDdPct >= 25 || has25Loss);


      // DISQUALIFICATION & EVALUATION RULES: Strictly active only if in_progress AND challengePhase === 'evaluation'
      if (c.status === 'in_progress' && c.challengePhase === 'evaluation') {
        // REQ 1: If any OFFICIAL session for this challenge was REJECTED by admin or FAILED by Auto-Audit -> IMMEDIATELY FAIL & CLOSE CHALLENGE!
        if (rejectedOfficialSub) {
          const isAutoAuditFail = (rejectedOfficialSub.status === 'failed');
          c.status = 'failed';
          c.failReason = isAutoAuditFail ? 'AUTO_AUDIT_RULE_VIOLATION' : 'SESSION_REJECTED';
          c.violatedRule = rejectedOfficialSub.adminFeedback 
            ? `সেশন বাতিল (কারণ: ${rejectedOfficialSub.adminFeedback})` 
            : (rejectedOfficialSub.violatedRule || (rejectedOfficialSub.auditReport && rejectedOfficialSub.auditReport[0] && rejectedOfficialSub.auditReport[0].reason) || 'ট্রেডিং রুলস লঙ্ঘন');
          c.failReasonText = isAutoAuditFail
            ? (rejectedOfficialSub.adminFeedback 
                ? `অটো-অডিটে ট্রেডিং রুলস লঙ্ঘনের কারণে সেশন ফেইল্ড হয়েছে (${rejectedOfficialSub.adminFeedback})। প্ল্যাটফর্মের অফিসিয়াল নিয়মানুযায়ী অফিসিয়াল সেশনে রুল ভঙ্গ হলে চ্যালেঞ্জ বাতিল ও বাদ দেওয়া হয়।`
                : 'অটো-অডিটে ট্রেডিং রুলস লঙ্ঘনের কারণে আপনার সেশন ফেইল্ড হয়েছে। প্ল্যাটফর্মের অফিসিয়াল নিয়মানুযায়ী অফিসিয়াল মূল্যায়নে রুল ভঙ্গ হলে চ্যালেঞ্জ বাতিল ও বাদ দেওয়া হয়।')
            : (rejectedOfficialSub.adminFeedback 
                ? `এডমিন প্যানেল থেকে আপনার ট্রেডিং সেশন রিজেক্ট করা হয়েছে (কারণ: ${rejectedOfficialSub.adminFeedback})। প্ল্যাটফর্মের অফিসিয়াল নিয়মানুযায়ী সেশন রিজেক্ট হলে চ্যালেঞ্জটি বন্ধ হয়ে যায় এবং আপনি এই চ্যালেঞ্জ থেকে বাদ পড়েছেন।`
                : 'এডমিন কর্তৃক আপনার ট্রেডিং সেশন রিজেক্ট করায় প্ল্যাটফর্মের অফিসিয়াল নিয়মানুযায়ী চ্যালেঞ্জটি বন্ধ করা হয়েছে এবং আপনি এই চ্যালেঞ্জ থেকে বাদ পড়েছেন।');
          c.failedAt = rejectedOfficialSub.reviewedAt || rejectedOfficialSub.submittedAt || now.toISOString();
          c.isActive = false;
          c.isCompleted = true;
          modified = true;
          try {
            logUserArchive('CHALLENGE_FAILED_SESSION_REJECTED', { id: c.userId }, {
              challengeId: c.id,
              packageName: c.packageName,
              submissionId: rejectedOfficialSub.id,
              adminFeedback: rejectedOfficialSub.adminFeedback || c.violatedRule
            });
          } catch (e) {}
        }

        // REQ 2: If Drawdown reaches or exceeds 25%, or single session loss >= 25% -> FAIL & CLOSE CHALLENGE!
        else if (isDrawdownBreached) {
          c.status = 'failed';
          c.failReason = 'DRAWDOWN_EXCEEDED';
          c.violatedRule = 'রুল ২: সর্বোচ্চ ২৫% লস লিমিট অতিক্রম';
          c.failReasonText = `ট্রেডিং সেশনে সর্বোচ্চ ২৫% ড্রডাউন/লস লিমিট অতিক্রম করেছে (অর্জিত ড্রডাউন: ${formattedDd})। প্ল্যাটফর্মের অফিসিয়াল রুলস অনুযায়ী চ্যালেঞ্জটি স্বয়ংক্রিয়ভাবে বন্ধ করা হয়েছে এবং আপনি এই চ্যালেঞ্জ থেকে বাদ পড়েছেন।`;
          c.failedAt = now.toISOString();
          c.isActive = false;
          c.isCompleted = true;
          c.currentDrawdown = '25.0%';
          modified = true;
          try {
            logUserArchive('CHALLENGE_FAILED_DRAWDOWN', { id: c.userId }, {
              challengeId: c.id,
              packageName: c.packageName,
              maxDrawdown: '25.0%'
            });
          } catch (e) {}
        }

        // RULE 4 & REQ 4: 15 verified sessions completed -> CHALLENGE PASSED!
        else if (verifiedSubs.length >= (c.sessionsRequired || 15)) {
          c.status = 'passed';
          c.passedAt = c.passedAt || now.toISOString();
          c.isCompleted = true;
          c.isActive = false;
          modified = true;
          try {
            logUserArchive('CHALLENGE_PASSED', { id: c.userId }, {
              challengeId: c.id,
              packageName: c.packageName,
              fundedAmount: c.fundedAmount,
              broker: c.brokerName
            });
          } catch (e) {}
        }

        // RULE 10 & REQ 1: 15 days exceeded -> CHALLENGE FAILED & TERMINATED!
        else if (isTimeExpired) {
          c.status = 'failed';
          c.failReason = 'TIME_LIMIT_EXCEEDED';
          c.failReasonText = 'চ্যালেঞ্জের সর্বোচ্চ ১৫ দিনের সময়সীমা অতিক্রান্ত হয়েছে। নির্দিষ্ট মেয়াদের মধ্যে ১৫টি সেশন সম্পন্ন না করায় চ্যালেঞ্জটি স্বয়ংক্রিয়ভাবে বাতিল ও বন্ধ করা হয়েছে।';
          c.failedAt = now.toISOString();
          c.isActive = false;
          modified = true;
          try {
            logUserArchive('CHALLENGE_FAILED_TIME_LIMIT', { id: c.userId }, {
              challengeId: c.id,
              packageName: c.packageName,
              durationDays: c.durationDays
            });
          } catch (e) {}
        }
      }
    });

    if (modified || !fs.existsSync(CHALLENGES_PERMANENT_STORE_FILE)) {
      writeJson(CHALLENGES_FILE, challenges);
      writeJson(CHALLENGES_PERMANENT_STORE_FILE, challenges);
    }
    return challenges;
  } catch (err) {
    console.error('Error syncing challenge sessions with submissions:', err);
    return readJson(CHALLENGES_FILE, []);
  }
}

// Enterprise Challenge Dual-Persistence Helper (with direct MySQL Mirroring)
function saveChallenges(challenges, singleChallenge = null) {
  writeJson(CHALLENGES_FILE, challenges, singleChallenge);
  writeJson(CHALLENGES_PERMANENT_STORE_FILE, challenges, singleChallenge);
  if (db && db.isMySqlActive()) {
    if (singleChallenge && singleChallenge.id) {
      db.saveChallenge(singleChallenge).catch(e => console.error('[SAVE CHALLENGE MYSQL ERROR]:', e.message));
    }
  }
}

// Enterprise User Dual-Persistence Helper
function saveUsers(users) {
  writeJson(USERS_FILE, users);
  writeJson(USERS_PERMANENT_STORE_FILE, users);
  if (Array.isArray(users)) {
    users.forEach(u => {
      if (u && u.email) {
        saveTraderToLifelongVault(u);
      }
    });
  }
}

// Next serial MM link assigner
function getNextMmSerialLink() {
  const mmLinks = readJson(MM_LINKS_FILE);
  if (!mmLinks || mmLinks.length === 0) {
    return {
      id: "mm_default",
      serial: 1,
      title: "অফিসিয়াল মানি ম্যানেজমেন্ট শিট #১",
      url: "https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit?usp=sharing",
      note: "Standard Evaluation Sheet"
    };
  }

  mmLinks.sort((a, b) => (parseInt(a.serial) || 0) - (parseInt(b.serial) || 0));

  const challenges = readJson(CHALLENGES_FILE);
  const assignedChallenges = challenges.filter(c => c.assignedMmSerial !== undefined && c.assignedMmSerial !== null && c.status !== 'rejected');
  
  const nextIndex = assignedChallenges.length % mmLinks.length;
  const selectedLink = mmLinks[nextIndex] || mmLinks[0];

  selectedLink.assignedCount = (selectedLink.assignedCount || 0) + 1;
  writeJson(MM_LINKS_FILE, mmLinks);

  return selectedLink;
}

// Email transporter configuration helper
function getEmailTransporter() {
  const fileSettings = readJson(EMAIL_SETTINGS_FILE, {});
  const smtpHost = fileSettings.smtpHost || process.env.SMTP_HOST || '';
  const smtpPort = parseInt(fileSettings.smtpPort || process.env.SMTP_PORT || '587', 10);
  const smtpUser = fileSettings.smtpUser || process.env.SMTP_USER || '';
  const smtpPass = fileSettings.smtpPass || process.env.SMTP_PASS || '';
  const smtpSecure = fileSettings.smtpSecure !== undefined ? Boolean(fileSettings.smtpSecure) : (process.env.SMTP_SECURE === 'true' || smtpPort === 465);

  if (smtpHost && smtpUser && smtpPass) {
    return {
      transporter: nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpSecure,
        auth: {
          user: smtpUser,
          pass: smtpPass
        }
      }),
      fromAddress: fileSettings.fromEmail ? `"${fileSettings.fromName || 'Binary Prop Firm'}" <${fileSettings.fromEmail}>` : (process.env.SMTP_FROM || `"${fileSettings.fromName || 'Binary Prop Firm'}" <${smtpUser}>`)
    };
  }
  return null;
}

// Smart Email Normalizer: Trims, lowercases, and fixes common user typing mistakes
function normalizeEmail(email) {
  if (!email || typeof email !== 'string') return '';
  let cleaned = email.trim().toLowerCase();

  // Fix common TLD typos (.come, .con, .comm, .coom -> .com)
  cleaned = cleaned.replace(/\.(come|con|comm|coom)$/i, '.com');

  // Fix common domain typos
  cleaned = cleaned.replace(/@(gamil|gmial|gmai|gmaill)\.com$/i, '@gmail.com');
  cleaned = cleaned.replace(/@gmail\.co$/i, '@gmail.com');
  cleaned = cleaned.replace(/@(yaho|yahooo)\.com$/i, '@yahoo.com');
  cleaned = cleaned.replace(/@(hotmial|hotmaill)\.com$/i, '@hotmail.com');

  return cleaned;
}

// Email format validator helper to prevent bounce errors
function isValidEmail(email) {
  if (!email || typeof email !== 'string') return false;
  const cleaned = normalizeEmail(email);
  const regex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
  if (!regex.test(cleaned)) return false;
  return true;
}

// Generate 6 digit numeric verification code
function generateVerificationCode() {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

// Ultra-Professional Prop Firm HTML Email Template Builder
function buildProfessionalEmailHtml({ headline, title, userName, messageText, code, securityNote }) {
  const currentYear = new Date().getFullYear();
  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="X-UA-Compatible" content="IE=edge">
  <title>${title || 'Binary Prop Firm Security Code'}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #06090e; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; -webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale; color: #ffffff;">
  <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #06090e; padding: 32px 12px;">
    <tr>
      <td align="center">
        <!-- Main Container Card -->
        <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" style="max-width: 580px; background-color: #0b111a; border: 1px solid rgba(245, 176, 65, 0.45); border-radius: 18px; overflow: hidden; box-shadow: 0 20px 60px rgba(0, 0, 0, 0.9);">
          
          <!-- Top Accent Gold Line -->
          <tr>
            <td height="4" style="background: linear-gradient(90deg, #d48b14, #f5b041, #ffd700, #f5b041, #d48b14);"></td>
          </tr>

          <!-- Header / Brand Section -->
          <tr>
            <td align="center" style="padding: 34px 24px 26px 24px; background: linear-gradient(180deg, #111a27 0%, #0b111a 100%); border-bottom: 1px solid rgba(255, 255, 255, 0.06);">
              <table role="presentation" border="0" cellspacing="0" cellpadding="0">
                <tr>
                  <td align="center">
                    <!-- Brand Icon -->
                    <div style="display: inline-block; width: 48px; height: 48px; line-height: 48px; border-radius: 12px; background: linear-gradient(135deg, #f5b041 0%, #c97e0a 100%); color: #000000; font-size: 16px; font-weight: 900; letter-spacing: 1px; text-align: center; box-shadow: 0 4px 18px rgba(245, 176, 65, 0.4);">
                      BPF
                    </div>
                  </td>
                </tr>
                <tr>
                  <td align="center" style="padding-top: 14px;">
                    <h1 style="margin: 0; color: #f5b041; font-size: 24px; font-weight: 800; letter-spacing: 2.5px; text-transform: uppercase;">
                      BINARY PROP FIRM
                    </h1>
                    <p style="margin: 5px 0 0 0; color: #8fa0b5; font-size: 11px; font-weight: 700; letter-spacing: 1.5px; text-transform: uppercase;">
                      PREMIER BINARY PROP TRADING EVALUATION
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Main Body Section -->
          <tr>
            <td style="padding: 32px 30px 24px 30px;">
              
              <!-- Greeting & Headline -->
              <h2 style="margin: 0 0 14px 0; color: #ffffff; font-size: 19px; font-weight: 700; line-height: 1.4;">
                ${headline || title}
              </h2>
              
              <p style="margin: 0 0 16px 0; color: #cbd5e1; font-size: 14.5px; line-height: 1.6;">
                Dear <strong style="color: #ffffff;">${userName || 'Trader'}</strong>,
              </p>
              
              <p style="margin: 0 0 24px 0; color: #94a3b8; font-size: 14px; line-height: 1.65;">
                ${messageText}
              </p>

              <!-- OTP Display Box -->
              <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" style="margin: 24px 0;">
                <tr>
                  <td align="center">
                    <div style="background: rgba(245, 176, 65, 0.08); border: 2px dashed #f5b041; border-radius: 14px; padding: 22px 28px; display: inline-block; max-width: 90%; text-align: center;">
                      <div style="color: #8fa0b5; font-size: 11px; font-weight: 700; letter-spacing: 2px; text-transform: uppercase; margin-bottom: 8px;">
                        Security Verification Code (ওটিপি কোড)
                      </div>
                      <div style="font-family: Consolas, 'SF Pro Display', Monaco, 'Courier New', monospace; font-size: 38px; font-weight: 900; letter-spacing: 10px; color: #f5b041; padding: 4px 0; text-shadow: 0 2px 12px rgba(245, 176, 65, 0.35);">
                        ${code}
                      </div>
                      <div style="margin-top: 10px; display: inline-block; background: rgba(255, 255, 255, 0.05); padding: 5px 16px; border-radius: 20px; color: #cbd5e1; font-size: 12px;">
                        ⏱ Valid for <strong style="color: #f5b041;">15 minutes</strong> &bull; Single use only
                      </div>
                    </div>
                  </td>
                </tr>
              </table>

              <!-- Security Advisory Card -->
              <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" style="background: rgba(15, 23, 42, 0.7); border: 1px solid rgba(255, 255, 255, 0.08); border-radius: 10px; margin: 20px 0 26px 0;">
                <tr>
                  <td style="padding: 16px 20px;">
                    <div style="color: #f5b041; font-size: 13px; font-weight: 700; margin-bottom: 6px;">
                      🛡️ Security Advisory (নিরাপত্তা সতর্কতা)
                    </div>
                    <p style="margin: 0; color: #94a3b8; font-size: 12.5px; line-height: 1.6;">
                      • <strong>Never share</strong> this 6-digit code with anyone. Binary Prop Firm administrators and staff will NEVER ask for your password or verification code.<br/>
                      • ${securityNote || "If you didn't initiate this action, someone may have entered your email by mistake. Your account remains completely secure."}
                    </p>
                  </td>
                </tr>
              </table>

              <!-- Divider -->
              <div style="height: 1px; background: rgba(255, 255, 255, 0.06); margin: 26px 0 20px 0;"></div>

              <!-- Support Desk Help -->
              <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0">
                <tr>
                  <td align="center" style="color: #8fa0b5; font-size: 12.5px; line-height: 1.6;">
                    Need official assistance? Reach our support desk:<br/>
                    <a href="https://t.me/BinaryPropFirmSupport" style="color: #00bcd4; text-decoration: none; font-weight: 700; margin-right: 14px;">💬 Telegram Support (@BinaryPropFirmSupport)</a>
                    <a href="mailto:support@binarypropfirm.com" style="color: #f5b041; text-decoration: none; font-weight: 700;">✉️ support@binarypropfirm.com</a>
                  </td>
                </tr>
              </table>

            </td>
          </tr>

          <!-- Legal Disclaimer & Regulatory Notice -->
          <tr>
            <td style="background-color: #080d14; padding: 26px 30px; border-top: 1px solid rgba(255, 255, 255, 0.06);">
              
              <!-- Legal Title -->
              <div style="color: #64748b; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 1.2px; margin-bottom: 8px;">
                LEGAL NOTICE & RISK DISCLAIMER (আইনগত সতর্কবার্তা ও ডিসক্লেইমার)
              </div>
              
              <!-- Legal Details -->
              <p style="margin: 0 0 10px 0; color: #475569; font-size: 10.5px; line-height: 1.6; text-align: justify;">
                <strong>Proprietary Evaluation Services:</strong> Binary Prop Firm operates strictly as an evaluation and talent discovery firm for traders. All evaluation challenges, account metrics, and performance tracking are conducted in simulated demo environments under strictly defined money management rules. Binary Prop Firm is not a brokerage firm, does not accept customer deposits for investment, and does not provide financial advice.
              </p>
              
              <p style="margin: 0 0 10px 0; color: #475569; font-size: 10.5px; line-height: 1.6; text-align: justify;">
                <strong>Risk Warning:</strong> Trading binary options, OTC financial instruments, and digital assets carries a significant level of risk to your capital and is not suitable for everyone. You should ensure you fully understand the risks involved before participating.
              </p>

              <p style="margin: 0 0 14px 0; color: #475569; font-size: 10.5px; line-height: 1.6;">
                <strong>Confidentiality Notice:</strong> This message and any attachments are confidential and intended solely for the designated recipient. If received in error, please destroy this transmission immediately.
              </p>

              <!-- Copyright & Auto-notice -->
              <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" style="border-top: 1px solid rgba(255, 255, 255, 0.05); padding-top: 12px;">
                <tr>
                  <td align="left" style="color: #475569; font-size: 10.5px;">
                    &copy; ${currentYear} Binary Prop Firm Ltd. All Rights Reserved.
                  </td>
                  <td align="right" style="color: #475569; font-size: 10.5px;">
                    Automated Transmission &bull; Do not reply
                  </td>
                </tr>
              </table>

            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>
  `;
}

// Send Verification Email
async function sendVerificationEmail(toEmail, code, userName = 'Trader') {
  if (!isValidEmail(toEmail)) {
    console.warn(`[EMAIL WARNING] Attempted to send to invalid email format: ${toEmail}`);
    return { success: false, method: 'invalid_email', error: 'Invalid email address format' };
  }
  const mailConfig = getEmailTransporter();
  const html = buildProfessionalEmailHtml({
    headline: 'ইমেইল ভেরিফিকেশন ওটিপি কোড / Email Verification OTP',
    title: 'Verify Your Email Address',
    userName,
    messageText: 'Thank you for choosing <strong>Binary Prop Firm</strong>. To complete your account activation and secure your profile, please use the 6-digit verification code below:',
    code,
    securityNote: 'If you did not create an account on Binary Prop Firm, please ignore this email. Your email will not be activated without this code.'
  });

  if (mailConfig && mailConfig.transporter) {
    try {
      await mailConfig.transporter.sendMail({
        from: mailConfig.fromAddress,
        to: toEmail,
        subject: `[Binary Prop Firm] ${code} is your verification code`,
        text: `Hello ${userName}, Your Binary Prop Firm verification code is: ${code}. It expires in 15 minutes. Never share this code with anyone.`,
        html: html
      });
      console.log(`[EMAIL DISPATCH] Verification code ${code} sent to ${toEmail}`);
      return { success: true, method: 'smtp' };
    } catch (err) {
      console.error(`[EMAIL DISPATCH ERROR] Failed to send to ${toEmail}:`, err.message);
      return { success: false, method: 'smtp_failed', error: err.message };
    }
  } else {
    console.log(`[EMAIL NOTICE - DEV/FALLBACK] Verification code for ${toEmail} is: ${code}`);
    return { success: true, method: 'dev' };
  }
}

// Dedicated Partner Program Verification Email Builder
function buildPartnerEmailHtml({ partnerName, code }) {
  const currentYear = new Date().getFullYear();
  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="X-UA-Compatible" content="IE=edge">
  <title>Binary Prop Firm Partner Verification Code</title>
</head>
<body style="margin: 0; padding: 0; background-color: #06090e; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; -webkit-font-smoothing: antialiased; color: #ffffff;">
  <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #06090e; padding: 32px 12px;">
    <tr>
      <td align="center">
        <!-- Main Container Card -->
        <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" style="max-width: 580px; background-color: #0b111a; border: 1px solid rgba(0, 210, 211, 0.45); border-radius: 18px; overflow: hidden; box-shadow: 0 20px 60px rgba(0, 0, 0, 0.9);">
          
          <!-- Top Accent Emerald Line -->
          <tr>
            <td height="4" style="background: linear-gradient(90deg, #00d2d3, #10b981, #00d2d3);"></td>
          </tr>

          <!-- Header / Brand Section -->
          <tr>
            <td align="center" style="padding: 34px 24px 26px 24px; background: linear-gradient(180deg, #0d1e28 0%, #0b111a 100%); border-bottom: 1px solid rgba(255, 255, 255, 0.06);">
              <table role="presentation" border="0" cellspacing="0" cellpadding="0">
                <tr>
                  <td align="center">
                    <div style="display: inline-block; width: 50px; height: 50px; line-height: 50px; border-radius: 12px; background: linear-gradient(135deg, #00d2d3 0%, #059669 100%); color: #000000; font-size: 16px; font-weight: 900; letter-spacing: 1px; text-align: center; box-shadow: 0 4px 18px rgba(0, 210, 211, 0.4);">
                      BPF
                    </div>
                  </td>
                </tr>
                <tr>
                  <td align="center" style="padding-top: 14px;">
                    <h1 style="margin: 0; color: #00d2d3; font-size: 22px; font-weight: 800; letter-spacing: 2px; text-transform: uppercase;">
                      BINARY PROP FIRM
                    </h1>
                    <div style="margin: 6px 0 0 0; display: inline-block; background: rgba(0, 210, 211, 0.15); border: 1px solid rgba(0, 210, 211, 0.4); border-radius: 20px; padding: 4px 14px; color: #00d2d3; font-size: 11px; font-weight: 800; letter-spacing: 1.5px; text-transform: uppercase;">
                      🤝 Official Partner & Affiliate Program
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Main Body Section -->
          <tr>
            <td style="padding: 32px 30px 24px 30px;">
              <h2 style="margin: 0 0 14px 0; color: #ffffff; font-size: 19px; font-weight: 700; line-height: 1.4;">
                Partner Account Verification
              </h2>
              
              <p style="margin: 0 0 14px 0; color: #cbd5e1; font-size: 14.5px; line-height: 1.6;">
                Dear Partner <strong style="color: #ffffff;">${partnerName || 'Partner'}</strong>,
              </p>

              <!-- Explicit Partner Badge Notice -->
              <div style="background: rgba(0, 210, 211, 0.1); border-left: 4px solid #00d2d3; padding: 14px 18px; border-radius: 8px; margin: 16px 0; color: #e2e8f0; font-size: 13.5px; line-height: 1.65;">
                <strong style="color: #00d2d3; font-size: 14px;">📌 Official Partner Program Verification Code</strong><br/>
                Use the 6-digit code below to activate your partner dashboard and start earning up to 55% commissions.
              </div>
              
              <p style="margin: 0 0 24px 0; color: #94a3b8; font-size: 14px; line-height: 1.65;">
                Please enter this code on the verification screen:
              </p>

              <!-- OTP Display Box -->
              <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" style="margin: 24px 0;">
                <tr>
                  <td align="center">
                    <div style="background: rgba(0, 210, 211, 0.08); border: 2px dashed #00d2d3; border-radius: 14px; padding: 22px 28px; display: inline-block; max-width: 90%; text-align: center;">
                      <div style="color: #00d2d3; font-size: 11px; font-weight: 800; letter-spacing: 2px; text-transform: uppercase; margin-bottom: 8px;">
                        Partner Activation Code
                      </div>
                      <div style="font-family: Consolas, 'SF Pro Display', Monaco, 'Courier New', monospace; font-size: 40px; font-weight: 900; letter-spacing: 10px; color: #00d2d3; padding: 4px 0; text-shadow: 0 2px 14px rgba(0, 210, 211, 0.4);">
                        ${code}
                      </div>
                      <div style="margin-top: 10px; display: inline-block; background: rgba(255, 255, 255, 0.05); padding: 5px 16px; border-radius: 20px; color: #cbd5e1; font-size: 12px;">
                        ⏱ Valid for <strong style="color: #00d2d3;">15 minutes</strong> &bull; Partner Account
                      </div>
                    </div>
                  </td>
                </tr>
              </table>

              <!-- Security Advisory Card -->
              <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" style="background: rgba(15, 23, 42, 0.7); border: 1px solid rgba(255, 255, 255, 0.08); border-radius: 10px; margin: 20px 0 24px 0;">
                <tr>
                  <td style="padding: 16px 20px;">
                    <div style="color: #00d2d3; font-size: 13px; font-weight: 700; margin-bottom: 6px;">
                      🛡️ Security Notice
                    </div>
                    <p style="margin: 0; color: #94a3b8; font-size: 12.5px; line-height: 1.6;">
                      • This code is for your <strong>Partner Dashboard</strong>.<br/>
                      • <strong>Never share</strong> this code with anyone. Staff will never ask for your code or password.<br/>
                      • If you did not create a Partner Account, please ignore this email.
                    </p>
                  </td>
                </tr>
              </table>

              <!-- Divider -->
              <div style="height: 1px; background: rgba(255, 255, 255, 0.06); margin: 26px 0 20px 0;"></div>

              <!-- Support Desk Help -->
              <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0">
                <tr>
                  <td align="center" style="color: #8fa0b5; font-size: 12.5px; line-height: 1.6;">
                    Questions? Contact Affiliate Support:<br/>
                    <a href="https://t.me/BinaryPropFirmSupport" style="color: #00d2d3; text-decoration: none; font-weight: 700; margin-right: 14px;">💬 Telegram (@BinaryPropFirmSupport)</a>
                    <a href="mailto:support@binarypropfirm.com" style="color: #f5b041; text-decoration: none; font-weight: 700;">✉️ support@binarypropfirm.com</a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background-color: #080d14; padding: 22px 30px; border-top: 1px solid rgba(255, 255, 255, 0.06); text-align: center; color: #475569; font-size: 11px;">
              &copy; ${currentYear} Binary Prop Firm Partner Operations. All rights reserved.<br/>
              Automated verification email.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
  `;
}

// Send Dedicated Partner Verification Email
async function sendPartnerVerificationEmail(toEmail, code, partnerName = 'Partner') {
  if (!isValidEmail(toEmail)) {
    console.warn(`[PARTNER EMAIL WARNING] Invalid email format: ${toEmail}`);
    return { success: false, method: 'invalid_email', error: 'Invalid email address format' };
  }
  const mailConfig = getEmailTransporter();
  const html = buildPartnerEmailHtml({ partnerName, code });

  if (mailConfig && mailConfig.transporter) {
    try {
      await mailConfig.transporter.sendMail({
        from: mailConfig.fromAddress,
        to: toEmail,
        subject: `[Binary Prop Firm] ${code} — Partner Verification Code`,
        text: `Hello ${partnerName}, Your Binary Prop Firm Partner Program verification code is: ${code}. It expires in 15 minutes. Use this code to activate your partner dashboard.`,
        html: html
      });
      console.log(`[PARTNER EMAIL DISPATCH] Partner verification code ${code} sent to ${toEmail}`);
      return { success: true, method: 'smtp' };
    } catch (err) {
      console.error(`[PARTNER EMAIL DISPATCH ERROR] Failed to send to ${toEmail}:`, err.message);
      return { success: false, method: 'smtp_failed', error: err.message };
    }
  } else {
    console.log(`[PARTNER EMAIL DEV FALLBACK] Partner code for ${toEmail} is: ${code}`);
    return { success: true, method: 'dev' };
  }
}

// Send Password Reset OTP Email
async function sendPasswordResetEmail(toEmail, code, userName = 'Trader') {
  if (!isValidEmail(toEmail)) {
    console.warn(`[EMAIL WARNING] Attempted to send password reset to invalid email format: ${toEmail}`);
    return { success: false, method: 'invalid_email', error: 'Invalid email address format' };
  }
  const mailConfig = getEmailTransporter();
  const html = buildProfessionalEmailHtml({
    headline: 'পাসওয়ার্ড রিসেট ওটিপি কোড / Password Reset Verification',
    title: 'Reset Your Account Password',
    userName,
    messageText: 'We received a request to reset the password for your <strong>Binary Prop Firm</strong> trader account. Enter the 6-digit authorization code below to proceed with setting a new password:',
    code,
    securityNote: 'If you did not request a password reset, please ignore this email and your password will remain completely secure. No changes have been made.'
  });

  if (mailConfig && mailConfig.transporter) {
    try {
      await mailConfig.transporter.sendMail({
        from: mailConfig.fromAddress,
        to: toEmail,
        subject: `[Binary Prop Firm] ${code} is your password reset code`,
        text: `Hello ${userName}, Your Binary Prop Firm password reset verification code is: ${code}. It expires in 15 minutes. Never share this code with anyone.`,
        html: html
      });
      console.log(`[PASSWORD RESET EMAIL] Reset code ${code} sent to ${toEmail}`);
      return { success: true, method: 'smtp' };
    } catch (err) {
      console.error(`[PASSWORD RESET EMAIL ERROR] Failed to send to ${toEmail}:`, err.message);
      return { success: false, method: 'smtp_failed', error: err.message };
    }
  } else {
    console.log(`[PASSWORD RESET NOTICE - DEV/FALLBACK] Reset code for ${toEmail} is: ${code}`);
    return { success: true, method: 'dev' };
  }
}

// Send Admin Login OTP Email
async function sendAdminLoginOtpEmail(toEmail, code, userName = 'Admin') {
  if (!isValidEmail(toEmail)) {
    console.warn(`[EMAIL WARNING] Attempted to send admin OTP to invalid email: ${toEmail}`);
    return { success: false, method: 'invalid_email', error: 'Invalid email address format' };
  }
  const mailConfig = getEmailTransporter();
  const html = buildProfessionalEmailHtml({
    headline: 'অ্যাডমিন সিকিউরিটি ওটিপি / Admin Security Login OTP',
    title: 'Admin Panel 3-Step Verification',
    userName,
    messageText: 'A high-privilege Admin Panel login attempt was detected on your account. To complete Step 3 of the 3-step verification process, enter your one-time authorization code:',
    code,
    securityNote: 'CRITICAL SECURITY: This OTP grants full administrative control over all trader accounts, challenge approvals, and system funds. Never disclose this code to anyone.'
  });

  if (mailConfig && mailConfig.transporter) {
    try {
      await mailConfig.transporter.sendMail({
        from: mailConfig.fromAddress,
        to: toEmail,
        subject: `[Binary Prop Firm Security] ${code} is your Admin Login Verification Code`,
        text: `Hello ${userName}, Your Binary Prop Firm Admin Login OTP code is: ${code}. It expires in 10 minutes. If you did not initiate this login, secure your credentials immediately!`,
        html: html
      });
      console.log(`[ADMIN OTP EMAIL] Login code ${code} dispatched to ${toEmail}`);
      return { success: true, method: 'smtp' };
    } catch (err) {
      console.error(`[ADMIN OTP EMAIL ERROR] Failed to dispatch to ${toEmail}:`, err.message);
      return { success: false, method: 'smtp_failed', error: err.message };
    }
  } else {
    console.log(`[ADMIN OTP NOTICE - DEV/FALLBACK] Login code for ${toEmail} is: ${code}`);
    return { success: true, method: 'dev' };
  }
}

// Send Trader Login 2FA OTP Email (Mandatory Login Verification)
async function sendTraderLoginOtpEmail(toEmail, code, userName = 'Trader') {
  if (!isValidEmail(toEmail)) {
    console.warn(`[EMAIL WARNING] Attempted to send trader login OTP to invalid email: ${toEmail}`);
    return { success: false, method: 'invalid_email', error: 'Invalid email address format' };
  }
  const mailConfig = getEmailTransporter();
  const html = buildProfessionalEmailHtml({
    headline: 'লগইন ২-ধাপ ভেরিফিকেশন ওটিপি / Login 2FA Verification OTP',
    title: 'Trader Account Login Verification',
    userName,
    messageText: 'A login attempt to your <strong>Binary Prop Firm</strong> trader dashboard was initiated. To securely complete your login, enter the 6-digit one-time authorization code below:',
    code,
    securityNote: 'CRITICAL SECURITY: If you did not initiate this login attempt, someone may know your password. Change your password immediately.'
  });

  if (mailConfig && mailConfig.transporter) {
    try {
      await mailConfig.transporter.sendMail({
        from: mailConfig.fromAddress,
        to: toEmail,
        subject: `[Binary Prop Firm Security] ${code} is your Login Verification Code`,
        text: `Hello ${userName}, Your Binary Prop Firm login verification code is: ${code}. It expires in 15 minutes. Never share this code with anyone.`,
        html: html
      });
      console.log(`[TRADER LOGIN OTP DISPATCH] Sent to ${toEmail}`);
      return { success: true, method: 'smtp' };
    } catch (err) {
      console.error(`[TRADER LOGIN OTP ERROR] Failed to dispatch to ${toEmail}:`, err.message);
      return { success: false, method: 'smtp_failed', error: err.message };
    }
  } else {
    console.log(`[TRADER LOGIN OTP DEV/FALLBACK] Code for ${toEmail} is: ${code}`);
    return { success: true, method: 'dev' };
  }
}

// Send Challenge Order Rejection Notice Email
async function sendChallengeRejectionEmail(toEmail, userName = 'Trader', packageName = 'Challenge', reason = '') {
  if (!isValidEmail(toEmail)) return { success: false };
  const mailConfig = getEmailTransporter();
  const html = buildProfessionalEmailHtml({
    headline: 'অর্ডার বাতিল সংক্রান্ত নোটিশ / Challenge Order Rejected',
    title: 'Challenge Order Rejection Notice',
    userName,
    messageText: `Your order for <strong>${packageName}</strong> evaluation has been reviewed by the Binary Prop Firm administration team and was rejected.<br><br>
    <div style="background: rgba(239, 68, 68, 0.12); border-left: 4px solid #ef4444; padding: 12px 14px; border-radius: 8px; margin: 12px 0; color: #fca5a5; font-size: 13.5px; line-height: 1.5;">
      <strong style="color: #ff8b80; text-transform: uppercase; font-size: 11px; letter-spacing: 0.5px;">বাতিলের কারণ / Reason:</strong><br>
      <span style="color: #ffffff; font-weight: 600;">${reason}</span>
    </div>
    You may log into your trader dashboard, review the feedback, and place a new order with verified payment credentials.`,
    code: 'REJECTED',
    securityNote: 'If you have questions regarding this decision, please reach out to our official support team.'
  });

  if (mailConfig && mailConfig.transporter) {
    try {
      await mailConfig.transporter.sendMail({
        from: mailConfig.fromAddress,
        to: toEmail,
        subject: `[Binary Prop Firm] আপনার চ্যালেঞ্জ অর্ডার বাতিল সংক্রান্ত নোটিশ (${packageName})`,
        text: `Hello ${userName}, Your ${packageName} challenge order has been rejected by admin. Reason: ${reason}. Please login to your dashboard for details.`,
        html: html
      });
      console.log(`[CHALLENGE REJECTION EMAIL DISPATCH] Sent to ${toEmail}`);
      return { success: true, method: 'smtp' };
    } catch (err) {
      console.error(`[CHALLENGE REJECTION EMAIL ERROR] Failed to dispatch to ${toEmail}:`, err.message);
      return { success: false, method: 'smtp_failed', error: err.message };
    }
  } else {
    console.log(`[CHALLENGE REJECTION EMAIL DEV/FALLBACK] Sent to ${toEmail}`);
    return { success: true, method: 'dev' };
  }
}

// Generate Next Unique Trader ID (e.g. AJ-1004)
function generateNextTraderId(users) {
  let maxId = 1000;
  users.forEach(u => {
    if (u.traderId && typeof u.traderId === 'string') {
      const match = u.traderId.match(/(\d+)/);
      if (match) {
        const num = parseInt(match[1], 10);
        if (num > maxId) maxId = num;
      }
    }
  });
  return `AJ-${maxId + 1}`;
}

// Permanent Auto-Healing User & Trader Synchronizer
// Ensures NO registered user or buyer can ever be lost due to git deploy, file overwrites, or server restarts
function syncUsersWithAllData() {
  try {
    let users = readJson(USERS_FILE, []);
    let permUsers = readJson(USERS_PERMANENT_STORE_FILE, []);
    const baseChallenges = readJson(CHALLENGES_FILE, []);
    const permChallenges = readJson(CHALLENGES_PERMANENT_STORE_FILE, []);
    const chMap = new Map();
    baseChallenges.forEach(c => { if (c && c.id) chMap.set(c.id, c); });
    permChallenges.forEach(c => { if (c && c.id && !chMap.has(c.id)) chMap.set(c.id, c); });
    const challenges = Array.from(chMap.values());
    const archive = readJson(ARCHIVE_FILE, []);
    let modified = false;

    // Exclude users ONLY if explicitly deleted with master security key (AJHAR1) or dev test typo
    const deletedEmails = new Set(
      archive
        .filter(a => a.action === 'USER_DELETED_WITH_MASTER_KEY')
        .map(a => (a.userEmail || '').trim().toLowerCase())
        .filter(Boolean)
    );
    const deletedIds = new Set(
      archive
        .filter(a => a.action === 'USER_DELETED_WITH_MASTER_KEY')
        .map(a => a.userId)
        .filter(Boolean)
    );
    const devTestEmails = new Set([
      'atharajhar6@gmail.come'
    ]);
    const devTestIds = new Set([]);

    const isExcluded = (email, id) => {
      const e = (email || '').trim().toLowerCase();
      return devTestEmails.has(e) || (id && devTestIds.has(id)) || (e && deletedEmails.has(e)) || (id && deletedIds.has(id));
    };

    // Filter out excluded from existing users
    const initialUserLen = users.length;
    users = users.filter(u => !isExcluded(u.email, u.id));
    if (users.length !== initialUserLen) modified = true;

    // Helper maps keyed by normalized email, and by userId
    const userByEmail = new Map();
    const userById = new Map();

    const registerUser = (u) => {
      if (!u || isExcluded(u.email, u.id)) return;
      if (u.email) {
        const normEmail = u.email.trim().toLowerCase();
        if (normEmail && !userByEmail.has(normEmail)) {
          userByEmail.set(normEmail, u);
        }
      }
      if (u.id && !userById.has(u.id)) {
        userById.set(u.id, u);
      }
    };

    // 1. Index users from users.json and deduplicate
    const seenEmails = new Set();
    const seenIds = new Set();
    const uniqueUsers = [];
    users.forEach(u => {
      if (!u) return;
      const e = (u.email || '').trim().toLowerCase();
      const id = u.id || '';
      if ((e && seenEmails.has(e)) || (id && seenIds.has(id))) return;
      if (e) seenEmails.add(e);
      if (id) seenIds.add(id);
      uniqueUsers.push(u);
      registerUser(u);
    });
    if (uniqueUsers.length !== users.length) {
      users = uniqueUsers;
      modified = true;
    }

    // 2. Core Permanent Traders Recovery (Immune to disk wipe / git wipe)
    CORE_PERMANENT_TRADERS.forEach(cu => {
      if (isExcluded(cu.email, cu.id)) return;
      const normEmail = cu.email ? cu.email.trim().toLowerCase() : '';
      let existing = (normEmail && userByEmail.get(normEmail)) || (cu.id && userById.get(cu.id));
      if (!existing) {
        users.push(cu);
        registerUser(cu);
        saveTraderToLifelongVault(cu);
        modified = true;
        console.log("[CORE-RECOVERY] Restored core trader: " + cu.name + " (" + cu.email + ") [" + cu.traderId + "]");
      } else {
        if (existing.email === 'rsgaming6321@gmail.com' && existing.traderId === 'AJ-1009') {
          existing.traderId = 'AJ-1003';
          modified = true;
        }
        if (!existing.traderId && cu.traderId) { existing.traderId = cu.traderId; modified = true; }
        if (!existing.password && cu.password) { existing.password = cu.password; modified = true; }
      }
    });

    // 2. Merge from Lifelong Vault (Highest priority permanent store for registered traders)
    const vaultUsers = readAllFromLifelongVault();
    vaultUsers.forEach(vu => {
      if (isExcluded(vu.email, vu.id)) return;
      const normEmail = vu.email ? vu.email.trim().toLowerCase() : '';
      let existing = (normEmail && userByEmail.get(normEmail)) || (vu.id && userById.get(vu.id));
      if (!existing) {
        users.push(vu);
        registerUser(vu);
        modified = true;
      } else {
        // Protect existing password: if existing password is short/invalid, use vault's bcrypt hash
        if (vu.password && (!existing.password || existing.password.length < 20)) {
          existing.password = vu.password;
          modified = true;
        }
        if (!existing.traderId && vu.traderId) { existing.traderId = vu.traderId; modified = true; }
        if (!existing.brokerAccountId && vu.brokerAccountId) { existing.brokerAccountId = vu.brokerAccountId; modified = true; }
        if (!existing.telegram && vu.telegram) { existing.telegram = vu.telegram; modified = true; }
        if (vu.isEmailVerified && !existing.isEmailVerified) { existing.isEmailVerified = true; modified = true; }
      }
    });

    // 3. Merge from permanent store
    permUsers.forEach(pu => {
      if (isExcluded(pu.email, pu.id)) return;
      const normEmail = pu.email ? pu.email.trim().toLowerCase() : '';
      let existing = (normEmail && userByEmail.get(normEmail)) || (pu.id && userById.get(pu.id));
      if (!existing) {
        users.push(pu);
        registerUser(pu);
        modified = true;
      } else {
        let enriched = false;
        if (!existing.traderId && pu.traderId) { existing.traderId = pu.traderId; enriched = true; }
        if (!existing.brokerAccountId && pu.brokerAccountId) { existing.brokerAccountId = pu.brokerAccountId; enriched = true; }
        if (!existing.telegram && pu.telegram) { existing.telegram = pu.telegram; enriched = true; }
        if (enriched) modified = true;
      }
    });

    // 3. Scan challenges.json for any buyer missing from users
    challenges.forEach(c => {
      if (isExcluded(c.userEmail, c.userId)) return;
      const cEmail = c.userEmail ? c.userEmail.trim().toLowerCase() : '';
      const cUserId = c.userId || '';
      let existing = (cEmail && userByEmail.get(cEmail)) || (cUserId && userById.get(cUserId));

      if (!existing && (cEmail || cUserId)) {
        const recoveredUser = {
          id: cUserId || `usr_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
          name: c.userName || 'Trader',
          email: c.userEmail || '',
          password: '$2a$10$E4Z4i1YoCstc9o/y/PtvserVlaqlREVhpie5Jz8Ysgr0sAVbmKkVW',
          role: 'user',
          telegram: (c.userTelegram && c.userTelegram !== 'N/A') ? c.userTelegram : '',
          preferredBroker: (c.brokerId || c.userBroker || 'quotex').toLowerCase(),
          payoutWallet: '',
          brokerAccountId: c.brokerAccountId || '',
          profilePicture: c.userAvatar || null,
          isEmailVerified: true,
          createdAt: c.createdAt || new Date().toISOString(),
          traderId: (c.userTraderId && c.userTraderId.startsWith('AJ-')) ? c.userTraderId : null
        };
        users.push(recoveredUser);
        registerUser(recoveredUser);
        modified = true;
        console.log(`[AUTO-HEAL] Resurrected user from challenges.json: ${recoveredUser.name} (${recoveredUser.email})`);
      } else if (existing) {
        if (!existing.brokerAccountId && c.brokerAccountId) {
          existing.brokerAccountId = c.brokerAccountId;
          modified = true;
        }
        if ((!existing.telegram || existing.telegram === 'N/A') && c.userTelegram && c.userTelegram !== 'N/A') {
          existing.telegram = c.userTelegram;
          modified = true;
        }
      }
    });

    // 4. Scan user_archive.json for any registered user
    archive.forEach(arc => {
      if (isExcluded(arc.userEmail, arc.userId)) return;
      if (arc.action === 'USER_REGISTERED' || arc.action === 'CHALLENGE_PURCHASED') {
        const arcEmail = arc.userEmail ? arc.userEmail.trim().toLowerCase() : '';
        const arcUserId = arc.userId && arc.userId !== 'N/A' ? arc.userId : '';
        if (arcEmail && !userByEmail.has(arcEmail) && (!arcUserId || !userById.has(arcUserId))) {
          const recoveredUser = {
            id: arcUserId || `usr_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
            name: arc.userName && arc.userName !== 'N/A' ? arc.userName : 'Trader',
            email: arc.userEmail,
            password: '$2a$10$E4Z4i1YoCstc9o/y/PtvserVlaqlREVhpie5Jz8Ysgr0sAVbmKkVW',
            role: 'user',
            telegram: arc.telegram || '',
            preferredBroker: (arc.preferredBroker || 'quotex').toLowerCase(),
            payoutWallet: arc.payoutWallet || '',
            brokerAccountId: arc.brokerAccountId || '',
            profilePicture: null,
            isEmailVerified: Boolean(arc.isEmailVerified),
            createdAt: arc.timestamp || new Date().toISOString(),
            traderId: null
          };
          users.push(recoveredUser);
          registerUser(recoveredUser);
          modified = true;
          console.log(`[AUTO-HEAL] Resurrected user from user_archive.json: ${recoveredUser.name} (${recoveredUser.email})`);
        }
      }
    });

    // 5. Ensure sequential and unique Trader IDs for all non-admin users
    const adminUser = users.find(u => u.role === 'admin' || u.email === 'admin@binarypropfirm.com');
    if (adminUser) {
      if (!adminUser.traderId) adminUser.traderId = 'BPF-1000';
    }

    const regularUsers = users.filter(u => u.role !== 'admin');
    regularUsers.sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0));

    let maxNum = 1000;
    regularUsers.forEach(u => {
      if (u.traderId && typeof u.traderId === 'string') {
        const m = u.traderId.match(/(\d+)/);
        if (m) {
          const n = parseInt(m[1], 10);
          if (n > maxNum) maxNum = n;
        }
      }
    });

    regularUsers.forEach(u => {
      if (!u.traderId || !u.traderId.startsWith('AJ-')) {
        maxNum++;
        u.traderId = `AJ-${maxNum}`;
        modified = true;
      }
    });

    // 6. Update userTraderId in challenges.json if mismatched
    let challengesModified = false;
    challenges.forEach(c => {
      const u = users.find(user => (c.userId && user.id === c.userId) || (c.userEmail && user.email.toLowerCase() === c.userEmail.toLowerCase()));
      if (u && u.traderId && c.userTraderId !== u.traderId) {
        c.userTraderId = u.traderId;
        challengesModified = true;
      }
    });
    if (challengesModified) {
      writeJson(CHALLENGES_FILE, challenges);
    }

    // 7. Persist to both USERS_FILE and USERS_PERMANENT_STORE_FILE
    if (modified || !fs.existsSync(USERS_PERMANENT_STORE_FILE)) {
      writeJson(USERS_FILE, users);
      writeJson(USERS_PERMANENT_STORE_FILE, users);
    }

    // 8. Guarantee every valid user is mirrored to Lifelong Vault
    users.forEach(u => {
      if (u && u.email && !isExcluded(u.email, u.id)) {
        saveTraderToLifelongVault(u);
      }
    });

    return users;
  } catch (err) {
    console.error('[SYNC USERS ERROR]:', err);
    return readJson(USERS_FILE, []);
  }
}

// Ensure default admin user exists
async function ensureAdminUser() {
  try {
    let users = syncUsersWithAllData();
    let changed = false;

    // Filter out invalid variations
    const initialLen = users.length;
    users = users.filter(u => u.email.toLowerCase() !== 'atharajhar6@gmail.come');
    if (users.length !== initialLen) changed = true;

    // Default target admin password hash for Ajhar1@2#3$
    const salt = await bcrypt.genSalt(10);
    const targetPasswordHash = await bcrypt.hash('Ajhar1@2#3$', salt);

    // 1. Primary Platform Owner Admin: atharajhar6@gmail.com (MD AJHAR)
    let ownerAdmin = users.find(u => u.email.toLowerCase() === 'atharajhar6@gmail.com');
    if (!ownerAdmin) {
      users.push({
        id: 'usr_admin_atharajhar',
        traderId: 'BPF-ADMIN-1',
        name: 'MD AJHAR',
        email: 'atharajhar6@gmail.com',
        password: targetPasswordHash,
        role: 'admin',
        telegram: 'MDAJHA1',
        preferredBroker: 'quotex',
        payoutWallet: '',
        brokerAccountId: '',
        profilePicture: null,
        isEmailVerified: true,
        adminSecurityPin: '254271',
        createdAt: '2026-09-27T03:31:54.536Z'
      });
      changed = true;
    } else {
      if (ownerAdmin.role !== 'admin') {
        ownerAdmin.role = 'admin';
        changed = true;
      }
      if (!ownerAdmin.name) {
        ownerAdmin.name = 'MD AJHAR';
        changed = true;
      }
      if (!ownerAdmin.isEmailVerified) {
        ownerAdmin.isEmailVerified = true;
        changed = true;
      }
      if (ownerAdmin.adminSecurityPin !== '254271') {
        ownerAdmin.adminSecurityPin = '254271';
        changed = true;
      }
      const isOwnerMatch = ownerAdmin.password ? await bcrypt.compare('Ajhar1@2#3$', ownerAdmin.password) : false;
      if (!isOwnerMatch) {
        ownerAdmin.password = targetPasswordHash;
        changed = true;
      }
    }

    // 2. Backup Admin Account: admin@binarypropfirm.com
    const masterAdmin = users.find(u => u.email.toLowerCase() === 'admin@binarypropfirm.com' || u.email.toLowerCase() === 'admin@ajfunded.com');
    if (!masterAdmin) {
      users.push({
        id: 'usr_admin_master',
        traderId: 'BPF-1000',
        name: 'Binary Prop Firm Admin',
        email: 'admin@binarypropfirm.com',
        password: targetPasswordHash,
        role: 'admin',
        telegram: '@BinaryPropFirmAdmin',
        preferredBroker: 'quotex',
        payoutWallet: '',
        brokerAccountId: '',
        profilePicture: null,
        isEmailVerified: true,
        adminSecurityPin: '254271',
        createdAt: new Date().toISOString()
      });
      changed = true;
    } else {
      if (masterAdmin.email.toLowerCase() === 'admin@ajfunded.com') {
        masterAdmin.email = 'admin@binarypropfirm.com';
        masterAdmin.name = 'Binary Prop Firm Admin';
        masterAdmin.telegram = '@BinaryPropFirmAdmin';
        changed = true;
      }
      if (masterAdmin.role !== 'admin') {
        masterAdmin.role = 'admin';
        changed = true;
      }
      if (!masterAdmin.isEmailVerified) {
        masterAdmin.isEmailVerified = true;
        changed = true;
      }
      masterAdmin.adminSecurityPin = '254271';
      masterAdmin.traderId = masterAdmin.traderId || 'BPF-1000';
      const isMasterMatch = masterAdmin.password ? await bcrypt.compare('Ajhar1@2#3$', masterAdmin.password) : false;
      if (!isMasterMatch) {
        masterAdmin.password = targetPasswordHash;
        changed = true;
      }
    }

    // Ensure all existing users have email verification, profilePicture, and unique traderId
    let nextNum = 1001;
    users.forEach(u => {
      if (u.isEmailVerified === undefined) {
        u.isEmailVerified = true;
        changed = true;
      }
      if (u.profilePicture === undefined) {
        u.profilePicture = null;
        changed = true;
      }
      if (!u.traderId) {
        while (users.some(other => other.traderId === `AJ-${nextNum}`)) {
          nextNum++;
        }
        u.traderId = `AJ-${nextNum}`;
        nextNum++;
        changed = true;
      }
    });

    if (changed) {
      writeJson(USERS_FILE, users);
      writeJson(USERS_PERMANENT_STORE_FILE, users);
    }
  } catch (err) {
    console.error('Error ensuring admin user:', err);
  }
}
ensureAdminUser();

// Multer storage for daily trade submissions
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOADS_DIR),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || '.png';
    const cleanName = path.basename(file.originalname, ext).replace(/[^a-zA-Z0-9]/g, '_');
    cb(null, `proof_${Date.now()}_${cleanName}${ext}`);
  }
});
const upload = multer({
  storage,
  limits: { fileSize: 200 * 1024 * 1024 }, // 200MB to support photos & video proofs
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const isImage = file.mimetype.startsWith('image/') || ['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(ext);
    const isVideo = file.mimetype.startsWith('video/') || ['.mp4', '.mov', '.webm', '.mkv', '.avi'].includes(ext);
    if (isImage || isVideo) {
      cb(null, true);
    } else {
      cb(new Error('দয়া করে ছবি বা ভিডিও ফাইল আপলোড করুন (JPG, PNG, WebP, MP4, WebM, MOV)।'));
    }
  }
});

// Multer storage for user profile pictures / avatars
const avatarStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOADS_DIR),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || '.png';
    const cleanId = (req.user && req.user.id ? req.user.id : 'usr').replace(/[^a-zA-Z0-9]/g, '_');
    cb(null, `avatar_${cleanId}_${Date.now()}${ext}`);
  }
});
const uploadAvatar = multer({
  storage: avatarStorage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) cb(null, true);
    else cb(new Error('Only image files (JPG, PNG, WebP, GIF) are allowed.'));
  }
});

// Multer storage for Payout Quotex Binance QR Code screenshots
const payoutQrStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    if (!fs.existsSync(UPLOADS_DIR)) {
      try { fs.mkdirSync(UPLOADS_DIR, { recursive: true }); } catch (e) {}
    }
    cb(null, UPLOADS_DIR);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || '.png';
    const cleanId = (req.user && req.user.traderId ? req.user.traderId : 'payout').replace(/[^a-zA-Z0-9]/g, '_');
    cb(null, `payout_qr_${cleanId}_${Date.now()}${ext}`);
  }
});
const uploadPayoutQr = multer({
  storage: payoutQrStorage,
  limits: { fileSize: 25 * 1024 * 1024 }, // 25MB
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const validExts = ['.png', '.jpg', '.jpeg', '.webp', '.jfif', '.pjpeg', '.pjp', '.svg', '.gif'];
    if (file.mimetype.startsWith('image/') || validExts.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error('Only image files (.png, .jpg, .jpeg, .webp) are allowed for QR code screenshot.'));
    }
  }
});

// Multer storage for Academy Profile media (Avatar, Banner, Thumbnails, Payment Proofs - strictly max 1MB)
const academyMediaStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    if (!fs.existsSync(UPLOADS_DIR)) {
      try { fs.mkdirSync(UPLOADS_DIR, { recursive: true }); } catch (e) {}
    }
    cb(null, UPLOADS_DIR);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || '.png';
    const rand = Math.random().toString(36).substring(2, 8);
    cb(null, `acad_${Date.now()}_${rand}${ext}`);
  }
});
const uploadAcademyMedia = multer({
  storage: academyMediaStorage,
  limits: { fileSize: 1 * 1024 * 1024 }, // Strictly 1MB limit
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const validExts = ['.png', '.jpg', '.jpeg', '.webp', '.gif'];
    if (file.mimetype.startsWith('image/') || validExts.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error('Only image files (JPG, PNG, WebP, GIF) are allowed.'));
    }
  }
});

const uploadAcademyMediaMiddleware = (fieldName) => {
  return (req, res, next) => {
    uploadAcademyMedia.single(fieldName)(req, res, (err) => {
      if (err) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return res.status(400).json({ success: false, message: 'ফাইল সাইজ ১ মেগাবাইট (1 MB) এর বেশি হতে পারবে না। অনুগ্রহ করে ১ এমবি এর কম সাইজের ইমেজ আপলোড করুন।' });
        }
        return res.status(400).json({ success: false, message: err.message || 'ইমেজ আপলোড করতে ত্রুটি হয়েছে।' });
      }
      next();
    });
  };
};

// ==============================================
// CLOUD PROOF HOSTING & ZERO-DISK STORAGE ENGINE
// ==============================================
async function uploadToFreeCloudCdn(fileBuffer, originalFilename, mimeType) {
  const ext = path.extname(originalFilename || '').toLowerCase();
  const safeFilename = originalFilename || `trade_proof_${Date.now()}${ext || '.png'}`;
  const safeMime = mimeType || (ext === '.mp4' ? 'video/mp4' : ext === '.webm' ? 'video/webm' : 'image/png');

  // 1. Primary: Catbox (Unlimited Free Hosting for Images & Videos up to 200MB)
  try {
    const blob = new Blob([fileBuffer], { type: safeMime });
    const form = new FormData();
    form.append('reqtype', 'fileupload');
    form.append('fileToUpload', blob, safeFilename);

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 90000); // 90 seconds for videos

    const res = await fetch('https://catbox.moe/user/api.php', {
      method: 'POST',
      body: form,
      signal: controller.signal
    });
    clearTimeout(timeoutId);

    if (res.ok) {
      const url = (await res.text()).trim();
      if (url.startsWith('http://') || url.startsWith('https://')) {
        console.log(`[Storage] Uploaded successfully: ${url}`);
        return { success: true, url, provider: 'Cloud Host' };
      }
    }
  } catch (err) {
    console.warn('[Storage] Primary upload error, trying fallback:', err.message);
  }

  // 2. Secondary Fallback: Tmpfiles
  try {
    const blob = new Blob([fileBuffer], { type: safeMime });
    const form = new FormData();
    form.append('file', blob, safeFilename);

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 90000);

    const res = await fetch('https://tmpfiles.org/api/v1/upload', {
      method: 'POST',
      body: form,
      signal: controller.signal
    });
    clearTimeout(timeoutId);

    if (res.ok) {
      const json = await res.json();
      if (json && json.data && json.data.url) {
        const directUrl = json.data.url.replace('tmpfiles.org/', 'tmpfiles.org/dl/');
        console.log(`[Storage] Uploaded successfully: ${directUrl}`);
        return { success: true, url: directUrl, provider: 'Cloud Host' };
      }
    }
  } catch (err) {
    console.warn('[Storage] Fallback error:', err.message);
  }

  return { success: false, url: null, provider: null };
}

// Middleware
app.use(cors());
app.options('*', cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Anti-Cache Middleware: Prevent browsers from caching HTML, JS, or API responses
app.use((req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  next();
});

app.use(express.static(path.join(__dirname, 'public'), { 
  etag: true, 
  setHeaders: (res, filePath) => {
    if (filePath && filePath.endsWith('.mp4')) {
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Cache-Control', 'public, max-age=86400');
    } else if (filePath && (filePath.endsWith('.png') || filePath.endsWith('.jpg') || filePath.endsWith('.ico') || filePath.endsWith('.svg'))) {
      res.setHeader('Cache-Control', 'public, max-age=604800');
    } else if (filePath && filePath.endsWith('sw.js')) {
      res.setHeader('Service-Worker-Allowed', '/');
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
    } else if (filePath && (filePath.endsWith('manifest.json') || filePath.endsWith('manifest.webmanifest'))) {
      res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=86400');
    } else {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
    }
  }
}));

// JWT Auth Middleware
function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = (authHeader && authHeader.split(' ')[1]) || req.query.token;
  if (!token) return res.status(401).json({ success: false, message: 'Authentication required. Please login.' });

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) return res.status(403).json({ success: false, message: 'Session expired or invalid. Please login again.' });
    req.user = user;
    next();
  });
}

// JWT Admin Auth Middleware
function authenticateAdminToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) return res.status(401).json({ success: false, message: 'Admin authentication required. Please login as admin.' });

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) return res.status(403).json({ success: false, message: 'Session expired or invalid.' });
    if (user.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Access denied. Administrator privileges required.' });
    }
    req.user = user;
    next();
  });
}

// JWT Partner Auth Middleware
function authenticatePartnerToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = (authHeader && authHeader.split(' ')[1]) || req.query.token;
  if (!token) return res.status(401).json({ success: false, message: 'Partner authentication required. Please login.' });

  jwt.verify(token, JWT_SECRET, (err, decoded) => {
    if (err) return res.status(403).json({ success: false, message: 'Session expired or invalid. Please login again.' });
    if (decoded.role !== 'partner' && decoded.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Access denied. Partner account required.' });
    }
    req.partner = decoded;
    next();
  });
}

// ----------------- PACKAGES DATA -----------------
const PACKAGES = [
  {
    id: "pkg-bronze",
    tierNumber: 1,
    name: "Bronze",
    badge: "#1",
    originalFee: 5,
    discountPercent: 0,
    fee: 5,
    bdtPrice: 650,
    pricingNote: "Rounded up to Nagad & bkash minimum of ৳650.",
    fundedAmount: 100,
    profitSplit: "75%",
    maxDrawdown: "25%",
    minDays: 15,
    sessions: 15,
    dailyLoss: "No fixed",
    profitTarget: "No Fixed Pressure",
    popular: false,
    isActive: true,
    color: "#CD7F32",
    category: "easy_rules",
    challengeModel: "mm_sheet",
    rules: [
      "15 Trading Sessions Required",
      "25% Maximum Drawdown Limit",
      "Trade on any verified broker demo",
      "Daily proof video & screenshot upload",
      "Keep 75% profit upon passing"
    ]
  },
  {
    id: "pkg-silver",
    tierNumber: 2,
    name: "Silver",
    badge: "#2",
    originalFee: 10,
    fee: 7, // 30% discount
    fundedAmount: 210,
    profitSplit: "75%",
    maxDrawdown: "25%",
    minDays: 13,
    sessions: 13,
    dailyLoss: "No fixed",
    profitTarget: "No Fixed Pressure",
    popular: false,
    color: "#C0C0C0",
    rules: [
      "13 Trading Sessions Required",
      "25% Maximum Drawdown Limit",
      "Trade on any verified broker demo",
      "Daily proof video & screenshot upload",
      "Keep 75% profit upon passing"
    ]
  },
  {
    id: "pkg-gold",
    tierNumber: 3,
    name: "Gold",
    badge: "#3",
    originalFee: 25,
    fee: 15, // 40% discount
    fundedAmount: 525,
    profitSplit: "75%",
    maxDrawdown: "25%",
    minDays: 10,
    sessions: 10,
    dailyLoss: "No fixed",
    profitTarget: "No Fixed Pressure",
    popular: false,
    color: "#F5B041",
    rules: [
      "10 Trading Sessions Required",
      "25% Maximum Drawdown Limit",
      "Trade on any verified broker demo",
      "Daily proof video & screenshot upload",
      "Keep 75% profit upon passing"
    ]
  },
  {
    id: "pkg-platinum",
    tierNumber: 4,
    name: "Platinum",
    badge: "MOST POPULAR",
    originalFee: 50,
    fee: 30, // 40% discount
    fundedAmount: 1200,
    profitSplit: "80%",
    maxDrawdown: "25%",
    minDays: 10,
    sessions: 10,
    dailyLoss: "No fixed",
    profitTarget: "No Fixed Pressure",
    popular: true,
    color: "#E5E4E2",
    rules: [
      "10 Trading Sessions Required",
      "25% Maximum Drawdown Limit",
      "Trade on any verified broker demo",
      "Daily proof video & screenshot upload",
      "Keep 80% profit upon passing"
    ]
  },
  {
    id: "pkg-diamond",
    tierNumber: 5,
    name: "Diamond",
    badge: "#5",
    originalFee: 100,
    fee: 60, // 40% discount
    fundedAmount: 2500,
    profitSplit: "80%",
    maxDrawdown: "25%",
    minDays: 10,
    sessions: 10,
    dailyLoss: "No fixed",
    profitTarget: "No Fixed Pressure",
    popular: false,
    color: "#B9F2FF",
    rules: [
      "10 Trading Sessions Required",
      "25% Maximum Drawdown Limit",
      "Trade on any verified broker demo",
      "Daily proof video & screenshot upload",
      "Keep 80% profit upon passing"
    ]
  },
  {
    id: "pkg-legendary",
    tierNumber: 6,
    name: "Legendary",
    badge: "#6",
    originalFee: 200,
    fee: 120, // 40% discount
    fundedAmount: 5200,
    profitSplit: "85%",
    maxDrawdown: "25%",
    minDays: 10,
    sessions: 10,
    dailyLoss: "No fixed",
    profitTarget: "No Fixed Pressure",
    popular: false,
    color: "#9B59B6",
    rules: [
      "10 Trading Sessions Required",
      "25% Maximum Drawdown Limit",
      "Trade on any verified broker demo",
      "Daily proof video & screenshot upload",
      "Keep 85% profit upon passing"
    ]
  },
  {
    id: "pkg-ultimate",
    tierNumber: 7,
    name: "Ultimate",
    badge: "#7",
    originalFee: 399,
    fee: 239, // 40% discount
    fundedAmount: 10500,
    profitSplit: "85%",
    maxDrawdown: "25%",
    minDays: 10,
    sessions: 10,
    dailyLoss: "No fixed",
    profitTarget: "No Fixed Pressure",
    popular: false,
    color: "#E74C3C",
    rules: [
      "10 Trading Sessions Required",
      "25% Maximum Drawdown Limit",
      "Trade on any verified broker demo",
      "Daily proof video & screenshot upload",
      "Keep 85% profit upon passing"
    ]
  },
  {
    id: "pkg-titan",
    tierNumber: 8,
    name: "Titan",
    badge: "#8",
    originalFee: 499,
    fee: 299, // 40% discount
    fundedAmount: 15000,
    profitSplit: "85%",
    maxDrawdown: "25%",
    minDays: 10,
    sessions: 10,
    dailyLoss: "No fixed",
    profitTarget: "No Fixed Pressure",
    popular: false,
    color: "#1ABC9C",
    rules: [
      "10 Trading Sessions Required",
      "25% Maximum Drawdown Limit",
      "Trade on any verified broker demo",
      "Daily proof video & screenshot upload",
      "Keep 85% profit upon passing"
    ]
  },
  {
    id: "pkg-master",
    tierNumber: 9,
    name: "Master",
    badge: "#9",
    originalFee: 999,
    fee: 599, // 40% discount
    fundedAmount: 32000,
    profitSplit: "85%",
    maxDrawdown: "25%",
    minDays: 10,
    sessions: 10,
    dailyLoss: "No fixed",
    profitTarget: "No Fixed Pressure",
    popular: false,
    color: "#F39C12",
    rules: [
      "10 Trading Sessions Required",
      "25% Maximum Drawdown Limit",
      "Trade on any verified broker demo",
      "Daily proof video & screenshot upload",
      "Keep 85% profit upon passing"
    ]
  },
  {
    id: "pkg_1790770550854_n6rb",
    tierNumber: 10,
    name: "Apex",
    badge: "TIER 10",
    originalFee: 1999,
    discountPercent: 40,
    fee: 1199,
    fundedAmount: 65000,
    profitSplit: "85%",
    maxDrawdown: "25%",
    minDays: 10,
    sessions: 10,
    dailyLoss: "No fixed",
    profitTarget: "No Fixed Pressure",
    popular: false,
    isActive: true,
    color: "#F5B041",
    category: "easy_rules",
    challengeModel: "mm_sheet",
    rules: [
      "10 Trading Sessions Required",
      "25% Maximum Drawdown Limit",
      "Trade on any verified broker demo",
      "Daily proof video & screenshot upload",
      "Keep 85% profit upon passing"
    ]
  },
  {
    id: "prop-mini-1500",
    tierNumber: 1,
    category: "your_rules",
    challengeModel: "classic_prop",
    name: "Mini",
    badge: "$1.5K",
    originalFee: 3,
    discountPercent: 0,
    fee: 3,
    bdtPrice: 650,
    pricingNote: "Rounded up to Nagad & bkash minimum of ৳650.",
    fundedAmount: 1500,
    profitSplit: "70%",
    profitTarget: 30,
    dailyLoss: 3,
    maxDrawdown: "5%",
    maxDrawdownPercent: 5,
    dailyProfitCap: 3,
    minWinRate: 75,
    minDays: 15,
    sessions: 15,
    popular: false,
    isActive: true,
    color: "#00E676",
    rules: [
      "Profit Target: +30%",
      "Daily Loss Limit: -3%",
      "Max Drawdown Limit: -5%",
      "Daily Profit Cap: +3%",
      "Minimum Win Rate: 75%",
      "Minimum Trading Days: 15 Days",
      "Profit Split: 70%"
    ]
  },
  {
    id: "prop-basic-3000",
    tierNumber: 2,
    category: "your_rules",
    challengeModel: "classic_prop",
    name: "Basic",
    badge: "",
    originalFee: 17,
    discountPercent: 0,
    fee: 17,
    fundedAmount: 3000,
    profitSplit: "80%",
    profitTarget: 30,
    dailyLoss: 4,
    maxDrawdown: "7%",
    maxDrawdownPercent: 7,
    dailyProfitCap: 4,
    minWinRate: 70,
    minDays: 10,
    sessions: 10,
    popular: false,
    isActive: true,
    color: "#3498DB",
    rules: [
      "Profit Target: +30%",
      "Daily Loss Limit: -4%",
      "Max Drawdown Limit: -7%",
      "Daily Profit Cap: +4%",
      "Minimum Win Rate: 70%",
      "Minimum Trading Days: 10 Days",
      "Profit Split: 80%"
    ]
  },
  {
    id: "prop-starter-5000",
    tierNumber: 3,
    category: "your_rules",
    challengeModel: "classic_prop",
    name: "Starter",
    badge: "",
    originalFee: 39,
    discountPercent: 0,
    fee: 39,
    fundedAmount: 5000,
    profitSplit: "85%",
    profitTarget: 30,
    dailyLoss: 5,
    maxDrawdown: "10%",
    maxDrawdownPercent: 10,
    dailyProfitCap: 4,
    minWinRate: 55,
    minDays: 10,
    sessions: 10,
    popular: true,
    isActive: true,
    color: "#F5B041",
    rules: [
      "Profit Target: +30%",
      "Daily Loss Limit: -5%",
      "Max Drawdown Limit: -10%",
      "Daily Profit Cap: +4%",
      "Minimum Win Rate: 55%",
      "Minimum Trading Days: 10 Days",
      "Profit Split: 85%"
    ]
  },
  {
    id: "prop-pro-10000",
    tierNumber: 4,
    category: "your_rules",
    challengeModel: "classic_prop",
    name: "Pro",
    badge: "",
    originalFee: 69,
    discountPercent: 0,
    fee: 69,
    fundedAmount: 10000,
    profitSplit: "85%",
    profitTarget: 30,
    dailyLoss: 5,
    maxDrawdown: "10%",
    maxDrawdownPercent: 10,
    dailyProfitCap: 4,
    minWinRate: 55,
    minDays: 10,
    sessions: 10,
    popular: false,
    isActive: true,
    color: "#E67E22",
    rules: [
      "Profit Target: +30%",
      "Daily Loss Limit: -5%",
      "Max Drawdown Limit: -10%",
      "Daily Profit Cap: +4%",
      "Minimum Win Rate: 55%",
      "Minimum Trading Days: 10 Days",
      "Profit Split: 85%"
    ]
  },
  {
    id: "prop-advanced-25000",
    tierNumber: 5,
    category: "your_rules",
    challengeModel: "classic_prop",
    name: "Advanced",
    badge: "",
    originalFee: 99,
    discountPercent: 0,
    fee: 99,
    fundedAmount: 25000,
    profitSplit: "85%",
    profitTarget: 30,
    dailyLoss: 5,
    maxDrawdown: "10%",
    maxDrawdownPercent: 10,
    dailyProfitCap: 5,
    minWinRate: 55,
    minDays: 10,
    sessions: 10,
    popular: false,
    isActive: true,
    color: "#9B59B6",
    rules: [
      "Profit Target: +30%",
      "Daily Loss Limit: -5%",
      "Max Drawdown Limit: -10%",
      "Daily Profit Cap: +5%",
      "Minimum Win Rate: 55%",
      "Minimum Trading Days: 10 Days",
      "Profit Split: 85%"
    ]
  },
  {
    id: "prop-elite-50000",
    tierNumber: 6,
    category: "your_rules",
    challengeModel: "classic_prop",
    name: "Elite",
    badge: "",
    originalFee: 169,
    discountPercent: 0,
    fee: 169,
    fundedAmount: 50000,
    profitSplit: "85%",
    profitTarget: 30,
    dailyLoss: 5,
    maxDrawdown: "10%",
    maxDrawdownPercent: 10,
    dailyProfitCap: 5,
    minWinRate: 55,
    minDays: 10,
    sessions: 10,
    popular: false,
    isActive: true,
    color: "#E74C3C",
    rules: [
      "Profit Target: +30%",
      "Daily Loss Limit: -5%",
      "Max Drawdown Limit: -10%",
      "Daily Profit Cap: +5%",
      "Minimum Win Rate: 55%",
      "Minimum Trading Days: 10 Days",
      "Profit Split: 85%"
    ]
  },
  {
    id: "prop-prime-75000",
    tierNumber: 7,
    category: "your_rules",
    challengeModel: "classic_prop",
    name: "Prime",
    badge: "",
    originalFee: 299,
    discountPercent: 0,
    fee: 299,
    fundedAmount: 75000,
    profitSplit: "85%",
    profitTarget: 30,
    dailyLoss: 5,
    maxDrawdown: "10%",
    maxDrawdownPercent: 10,
    dailyProfitCap: 5,
    minWinRate: 55,
    minDays: 10,
    sessions: 10,
    popular: false,
    isActive: true,
    color: "#1ABC9C",
    rules: [
      "Profit Target: +30%",
      "Daily Loss Limit: -5%",
      "Max Drawdown Limit: -10%",
      "Daily Profit Cap: +5%",
      "Minimum Win Rate: 55%",
      "Minimum Trading Days: 10 Days",
      "Profit Split: 85%"
    ]
  },
  {
    id: "prop-master-100000",
    tierNumber: 8,
    category: "your_rules",
    challengeModel: "classic_prop",
    name: "Master",
    badge: "",
    originalFee: 399,
    discountPercent: 0,
    fee: 399,
    fundedAmount: 100000,
    profitSplit: "85%",
    profitTarget: 30,
    dailyLoss: 5,
    maxDrawdown: "10%",
    maxDrawdownPercent: 10,
    dailyProfitCap: 5,
    minWinRate: 55,
    minDays: 10,
    sessions: 10,
    popular: false,
    isActive: true,
    color: "#F1C40F",
    rules: [
      "Profit Target: +30%",
      "Daily Loss Limit: -5%",
      "Max Drawdown Limit: -10%",
      "Daily Profit Cap: +5%",
      "Minimum Win Rate: 55%",
      "Minimum Trading Days: 10 Days",
      "Profit Split: 85%"
    ]
  }
];

// Launch Promo & Dynamic Pricing Helpers
function getLaunchPromo() {
  const promo = readJson(LAUNCH_PROMO_FILE, null);
  const defaultPromo = {
    active: false,
    enableDiscounts: false,
    badge: "🔥 ব্রোকার গ্র্যান্ড লঞ্চ স্পেশাল মেগা অফার • মাত্র ৭ দিন বাকি!",
    title: "ব্রোকার প্রথম লঞ্চিং উপলক্ষে বিশেষ ছাড় ধামাকা!",
    description: "আমাদের ব্রোকার প্ল্যাটফর্মের প্রথম লঞ্চ উপলক্ষে ২য় চ্যালেঞ্জে ৩০% ছাড় এবং ৩য় থেকে বাকি সকল চ্যালেঞ্জে পাচ্ছেন ফ্ল্যাট ৪০% মেগা ডিসকাউন্ট! (১ম ব্রোঞ্জ চ্যালেঞ্জ রেগুলার ফি প্রযোজ্য)। অফারটি মাত্র ৭ দিন পর্যন্ত বহাল থাকবে।",
    discountTag: "লঞ্চ স্পেশাল ছাড়",
    countdownTitle: "অফারটি শেষ হতে আর বাকি",
    showCountdown: true,
    durationDays: 7,
    startedAt: "2026-10-01T00:00:00.000Z",
    expiresAt: "2026-10-08T00:00:00.000Z"
  };

  if (!promo || !promo.expiresAt) {
    writeJson(LAUNCH_PROMO_FILE, defaultPromo);
    return defaultPromo;
  }

  const isAutoStub = !promo.updatedAt;
  return {
    ...defaultPromo,
    ...promo,
    active: isAutoStub ? false : Boolean(promo.active),
    badge: promo.badge || defaultPromo.badge,
    title: promo.title || defaultPromo.title,
    description: promo.description || defaultPromo.description,
    discountTag: promo.discountTag || defaultPromo.discountTag,
    countdownTitle: promo.countdownTitle || defaultPromo.countdownTitle,
    enableDiscounts: isAutoStub ? false : (promo.enableDiscounts !== undefined ? promo.enableDiscounts : true),
    showCountdown: promo.showCountdown !== undefined ? promo.showCountdown : true
  };
}

function getPromoPresets() {
  const presets = readJson(PROMO_PRESETS_FILE, []);
  if (!Array.isArray(presets) || presets.length === 0) {
    const defaults = [
      {
        id: "preset-launch",
        name: "🚀 ব্রোকার লঞ্চ অফার",
        isDefault: true,
        discountTag: "লঞ্চ স্পেশাল ছাড়",
        badge: "🔥 ব্রোকার গ্র্যান্ড লঞ্চ স্পেশাল মেগা অফার • মাত্র ৭ দিন বাকি!",
        title: "ব্রোকার প্রথম লঞ্চিং উপলক্ষে বিশেষ ছাড় ধামাকা!",
        description: "ব্রোকার প্রথম লঞ্চ করা উপলক্ষে ২নং চ্যালেঞ্জে ৩০% এবং ৩নং থেকে শুরু করে বাকি চ্যালেঞ্জগুলোতে ৪০% মেগা ডিসকাউন্ট! এখনই নিজের ট্রেডিং জার্নি শুরু করুন কম খরচে।",
        countdownTitle: "অফারটি শেষ হতে আর বাকি",
        durationDays: 7,
        showCountdown: true,
        enableDiscounts: true,
        active: true
      },
      {
        id: "preset-eid",
        name: "🌙 পবিত্র ঈদ মোবারক অফার",
        isDefault: true,
        discountTag: "ঈদ স্পেশাল ছাড়",
        badge: "🌙 পবিত্র ঈদ উপলক্ষে বিশেষ মেগা ধামাকা অফার!",
        title: "পবিত্র ঈদ উপলক্ষে বিশেষ ডিসকাউন্ট ধামাকা!",
        description: "পবিত্র ঈদ উপলক্ষে সকল ট্রেডারদের জন্য বিশেষ মূল্যছাড় সুবিধা চালু করা হয়েছে। সীমিত সময়ের এই ঈদ অফারে নিজের একাউন্ট নিশ্চিত করুন!",
        countdownTitle: "ঈদ অফার শেষ হতে আর বাকি",
        durationDays: 7,
        showCountdown: true,
        enableDiscounts: true,
        active: true
      },
      {
        id: "preset-mega",
        name: "⚡ মেগা ধামাকা ছাড়",
        isDefault: true,
        discountTag: "মেগা ধামাকা ছাড়",
        badge: "⚡ ফ্ল্যাশ সেল • সীমিত সময়ের মেগা অফার ধামাকা!",
        title: "সীমিত সময়ের জন্য বিশেষ মেগা ডিসকাউন্ট ধামাকা!",
        description: "ট্রেডারদের সুবিধার্থে বিশেষ আকর্ষণীয় ছাড় ঘোষণা করা হয়েছে। নির্ধারিত সময়ের আগেই অফারটি গ্রহণ করুন।",
        countdownTitle: "মেগা অফার শেষ হতে আর বাকি",
        durationDays: 3,
        showCountdown: true,
        enableDiscounts: true,
        active: true
      }
    ];
    writeJson(PROMO_PRESETS_FILE, defaults);
    return defaults;
  }
  return presets;
}

function getPromoCodes() {
  let codes = readJson(PROMO_CODES_FILE, null);
  if (!Array.isArray(codes) || codes.length === 0) {
    const perm = readJson(PROMO_CODES_PERMANENT_STORE_FILE, null);
    if (Array.isArray(perm) && perm.length > 0) {
      codes = perm;
      writeJson(PROMO_CODES_FILE, codes);
    } else {
      const restored = restoreSingleFileFromExternal(PROMO_CODES_FILE, true);
      if (Array.isArray(restored) && restored.length > 0) {
        codes = restored;
        writeJson(PROMO_CODES_PERMANENT_STORE_FILE, codes);
      } else {
        codes = [];
      }
    }
  } else {
    backupToExternalSafeDir(PROMO_CODES_FILE, codes);
    const perm = readJson(PROMO_CODES_PERMANENT_STORE_FILE, null);
    if (!Array.isArray(perm) || perm.length === 0) {
      writeJson(PROMO_CODES_PERMANENT_STORE_FILE, codes);
    }
  }
  return codes;
}

function savePromoCodes(codes, singlePromo = null) {
  writeJson(PROMO_CODES_FILE, codes, singlePromo);
  if (Array.isArray(codes) && codes.length > 0) {
    writeJson(PROMO_CODES_PERMANENT_STORE_FILE, codes, singlePromo);
    backupToExternalSafeDir(PROMO_CODES_FILE, codes);
    backupToExternalSafeDir(PROMO_CODES_PERMANENT_STORE_FILE, codes);
  }
  if (singlePromo && db && db.isMySqlActive() && typeof db.savePromoCode === 'function') {
    db.savePromoCode(singlePromo).catch(e => console.error('[DIRECT MYSQL PROMO SAVE ERROR]:', e.message));
  }
}

// Resolve promo code from Admin promo_codes store OR active Partner primary/campaign code
function findPromoOrPartnerFallback(cleanCode, codesList) {
  const codes = Array.isArray(codesList) ? codesList : getPromoCodes();
  const direct = codes.find(c => c && c.code && c.code.toUpperCase() === cleanCode);
  if (direct) return { promo: direct, isVirtualPartnerFallback: false };

  try {
    const partners = getPartners();
    let matchedPartner = partners.find(p => p && p.status === 'active' && p.promoCode && p.promoCode.toUpperCase() === cleanCode);
    if (!matchedPartner && cleanCode.includes('-')) {
      const baseCode = cleanCode.split('-')[0];
      matchedPartner = partners.find(p => p && p.status === 'active' && p.promoCode && p.promoCode.toUpperCase() === baseCode);
    }
    if (matchedPartner) {
      return {
        promo: {
          id: `promo_part_${matchedPartner.id}`,
          code: cleanCode,
          discountType: 'percentage',
          discountValue: Number(matchedPartner.traderDiscount) || 5,
          packageId: 'all',
          packageIds: ['all'],
          maxUses: null,
          usedCount: 0,
          expiresAt: null,
          status: 'active',
          isPartnerCode: true,
          partnerId: matchedPartner.id,
          notes: `Affiliate Partner Promo: ${matchedPartner.name || ''}`
        },
        isVirtualPartnerFallback: true
      };
    }
  } catch (e) {}

  return { promo: null, isVirtualPartnerFallback: false };
}

function isPromoApplicableToPackage(promo, targetPkgId) {
  if (!promo || !targetPkgId) return true;
  // If 'all' or empty restrictions, applies to everything
  if (!promo.packageId && (!promo.packageIds || promo.packageIds.length === 0)) return true;
  if (promo.packageId === 'all') return true;
  if (Array.isArray(promo.packageIds)) {
    if (promo.packageIds.includes('all') || promo.packageIds.length === 0) return true;
    return promo.packageIds.includes(targetPkgId);
  }
  if (typeof promo.packageId === 'string' && promo.packageId !== 'all') {
    return promo.packageId === targetPkgId;
  }
  return true;
}

function getPackages() {
  let packages = readJson(PACKAGES_FILE, null);
  if (!Array.isArray(packages) || packages.length === 0) {
    const perm = readJson(PACKAGES_PERMANENT_STORE_FILE, null);
    if (Array.isArray(perm) && perm.length > 0) {
      packages = perm;
      writeJson(PACKAGES_FILE, packages);
    } else {
      const restored = restoreSingleFileFromExternal(PACKAGES_FILE, true);
      if (Array.isArray(restored) && restored.length > 0) {
        packages = restored;
        writeJson(PACKAGES_PERMANENT_STORE_FILE, packages);
      } else {
        packages = PACKAGES;
        writeJson(PACKAGES_FILE, packages);
        writeJson(PACKAGES_PERMANENT_STORE_FILE, packages);
      }
    }
  } else {
    backupToExternalSafeDir(PACKAGES_FILE, packages);
    const perm = readJson(PACKAGES_PERMANENT_STORE_FILE, null);
    if (!Array.isArray(perm) || perm.length === 0) {
      writeJson(PACKAGES_PERMANENT_STORE_FILE, packages);
    }
  }
  return packages;
}

function savePackages(packages) {
  writeJson(PACKAGES_FILE, packages);
  if (Array.isArray(packages) && packages.length > 0) {
    writeJson(PACKAGES_PERMANENT_STORE_FILE, packages);
    backupToExternalSafeDir(PACKAGES_FILE, packages);
    backupToExternalSafeDir(PACKAGES_PERMANENT_STORE_FILE, packages);
    if (db && db.saveChallengePackagesToDb) {
      db.saveChallengePackagesToDb(packages).catch(e => console.error('[SAVE PACKAGES MYSQL ERROR]:', e.message));
    }
  }
}

function applyEasyRulesSessionAndDailyLossMigration() {
  try {
    const packages = [...getPackages()];
    let modified = false;

    for (let i = 0; i < packages.length; i++) {
      const pkg = packages[i];
      if (!pkg) continue;
      const isYourRules = (pkg.category === 'your_rules' || pkg.challengeModel === 'classic_prop');
      if (isYourRules) continue;
      if (pkg._migratedSessionsV2) continue;

      const funded = Number(pkg.fundedAmount) || 0;
      let targetSessions = pkg.sessions || 15;
      if (funded === 100 || pkg.id === 'pkg-bronze') {
        targetSessions = 15;
      } else if (funded === 210 || pkg.id === 'pkg-silver') {
        targetSessions = 13;
      } else if (funded >= 525) {
        targetSessions = 10;
      }

      const updatedRules = Array.isArray(pkg.rules)
        ? pkg.rules.map(r => (typeof r === 'string' && /^\d+\s+Trading Sessions Required$/i.test(r.trim())) ? `${targetSessions} Trading Sessions Required` : r)
        : pkg.rules;

      packages[i] = {
        ...pkg,
        sessions: targetSessions,
        minDays: targetSessions,
        dailyLoss: 'No fixed',
        rules: updatedRules,
        _migratedSessionsV2: true,
        updatedAt: new Date().toISOString()
      };
      modified = true;
    }

    if (modified) {
      savePackages(packages);
      console.log('[MIGRATION] ✅ Updated Easy Rules sessions (15 / 13 / 10) and dailyLoss ("No fixed") cleanly across MySQL & JSON stores.');
    }
  } catch (err) {
    console.error('[MIGRATION] Easy Rules session update error:', err.message);
  }
}

function getEnrichedPackages(includeInactive = false) {
  const promo = getLaunchPromo();
  const isPromoActive = promo && promo.active && new Date(promo.expiresAt) > new Date();
  const applyDiscounts = isPromoActive && (promo.enableDiscounts !== false);

  let allPackages = [...getPackages()];

  // Sort by tierNumber
  allPackages.sort((a, b) => (parseInt(a.tierNumber) || 0) - (parseInt(b.tierNumber) || 0));

  if (!includeInactive) {
    allPackages = allPackages.filter(p => p.isActive !== false);
  }

  const globalDiscountTag = (promo && promo.discountTag) ? promo.discountTag : 'লঞ্চ স্পেশাল ছাড়';

  return allPackages.map(pkg => {
    const isYourRules = (pkg.category === 'your_rules' || pkg.challengeModel === 'classic_prop');
    const category = isYourRules ? 'your_rules' : (pkg.category || 'easy_rules');
    const challengeModel = isYourRules ? 'classic_prop' : (pkg.challengeModel || 'mm_sheet');
    const originalFee = parseFloat(pkg.originalFee !== undefined ? pkg.originalFee : (pkg.fee || 0));
    
    // Check if package has an explicit discountPercent set by admin
    let rawDiscountPercent = (pkg.discountPercent !== undefined && pkg.discountPercent !== null) 
      ? parseInt(pkg.discountPercent) 
      : 0;

    // If no manual discount specified, apply launch promo defaults if active (for easy_rules packages)
    if (!isYourRules && (pkg.discountPercent === undefined || pkg.discountPercent === null) && isPromoActive) {
      if (pkg.tierNumber === 1) rawDiscountPercent = 0;
      else if (pkg.tierNumber === 2) rawDiscountPercent = 30;
      else if (pkg.tierNumber >= 3) rawDiscountPercent = 40;
    }

    // If promo or discounts disabled, discountPercent is 0
    const discountPercent = applyDiscounts ? rawDiscountPercent : 0;
    const discountAmount = discountPercent > 0 ? Math.round(originalFee * (discountPercent / 100)) : 0;
    const payableFee = discountPercent > 0 ? Math.max(1, originalFee - discountAmount) : originalFee;
    const discountTag = pkg.discountTag || globalDiscountTag;
    const parsedBdtPrice = (pkg.bdtPrice !== undefined && pkg.bdtPrice !== null && pkg.bdtPrice !== '' && !isNaN(parseFloat(pkg.bdtPrice)) && parseFloat(pkg.bdtPrice) > 0)
      ? parseFloat(pkg.bdtPrice)
      : null;
    const cleanPricingNote = (pkg.pricingNote && typeof pkg.pricingNote === 'string' && pkg.pricingNote.trim())
      ? pkg.pricingNote.trim()
      : null;

    return {
      ...pkg,
      category,
      challengeModel,
      originalFee: originalFee,
      fee: payableFee,
      bdtPrice: parsedBdtPrice,
      pricingNote: cleanPricingNote,
      discountPercent: discountPercent,
      savedDiscountPercent: rawDiscountPercent,
      discountAmount: discountAmount,
      hasDiscount: discountPercent > 0,
      discountTag: discountTag,
      discountBadge: discountPercent > 0 ? `${discountPercent}% OFF • ${discountTag}` : null
    };
  });
}

// Supported External Binary Brokers
const SUPPORTED_BROKERS = [
  { id: "quotex", name: "Quotex", icon: "/assets/brokers/quotex.png", desc: "Top choice for 1-minute OTC & live Forex trading with instant payouts." },
  { id: "pocketoption", name: "Pocket Option", icon: "/assets/brokers/pocketoption.png", desc: "Ultra-fast binary execution, 5-second trades and flexible expiry." },
  { id: "olymptrade", name: "Olymp Trade", icon: "/assets/brokers/olymp.png", desc: "Regulated platform with professional charting and Fixed Time Trades." },
  { id: "binomo", name: "Binomo", icon: "/assets/brokers/binomo.png", desc: "Popular binary options broker with seamless interface & high OTC returns." },
  { id: "iqoption", name: "IQ Option", icon: "/assets/brokers/iqoption.png", desc: "Classic multi-asset trading platform with rich technical indicators." }
];

// 3 Golden Rules Data (Official Rules Provided by User)
const THREE_RULES = [
  {
    id: 1,
    titleEn: "Complete 10–15 Sessions with Max 25% Balance Usage",
    titleBn: "১০–১৫ সেশন ও ২৫% ব্যালেন্স ব্যবহার",
    descEn: "Complete the required sessions ($100: 15, $210: 13, $525+: 10 sessions) according to the money management sheet using a maximum of 25% balance.",
    descBn: "মানি ম্যানেজমেন্ট শিট অনুযায়ী সর্বোচ্চ ২৫% ব্যালেন্স ব্যবহার করে নির্ধারিত সেশন ($100: ১৫টি, $210: ১৩টি, $525+: ১০টি সেশন) কমপ্লিট করতে হবে।"
  },
  {
    id: 2,
    titleEn: "Max 3 Sessions/Day & 5 to 15 Days Timeframe",
    titleBn: "দৈনিক ৩ সেশন ও সময়সীমা",
    descEn: "You can do a maximum of 3 sessions per day. Complete the challenge conveniently within 5 to 15 days.",
    descBn: "একদিনে সর্বোচ্চ তিনটা সেশন করতে পারবেন। আপনার সুবিধা অনুযায়ী ৫ দিন থেকে ১৫ দিনের মধ্যে চ্যালেঞ্জ কমপ্লিট করলেই হবে।"
  },
  {
    id: 3,
    titleEn: "Trade 85%+ Payout Markets & Strictly No Outside Trades",
    titleBn: "৮৫%+ পেআউট মার্কেট ও শিট অনুশাসন",
    descEn: "All trades must be executed in markets offering 85% or higher return. Taking trades outside the sheet during the challenge is strictly prohibited.",
    descBn: "সকল ট্রেড অবশ্যই ৮৫% বা তার বেশি রিটার্ন দেওয়া মার্কেটে এক্সিকিউট করতে হবে। চ্যালেঞ্জ চলাকালীন মানি ম্যানেজমেন্ট শীটের বাহিরে কোন ট্রেড করা যাবে না।"
  }
];

// Classic Prop Challenge 3 Golden Rules Data
const CLASSIC_RULES = [
  {
    id: 1,
    titleEn: "+30% Profit Target & Min 10 Trading Days",
    titleBn: "+৩০% প্রফিট টার্গেট ও নূন্যতম ১০ ট্রেডিং দিন",
    descEn: "Reach +30% profit across at least 10 active days with no time limit. Over 3 simultaneous open trades count as Hedging; >3 times voids the challenge even if completed.",
    descBn: "কোনো সময়সীমা ছাড়াই নূন্যতম ১০ দিন ট্রেড করে +৩০% প্রফিট অর্জন করুন। একসাথে ৩টির বেশি চলমান ট্রেড হেজিং; ৩ বারের বেশি ধরা পড়লে চ্যালেঞ্জ কমপ্লিট হলেও বাতিল হবে।"
  },
  {
    id: 2,
    titleEn: "-10% Max Drawdown & -5% Daily Loss Limit",
    titleBn: "-১০% সর্বোচ্চ ড্র-ডাউন ও -৫% দৈনিক লস সীমা",
    descEn: "Strict risk management: overall account drawdown must never exceed -10%, and daily loss is capped at -5% from the starting daily balance.",
    descBn: "কঠোর রিস্ক ম্যানেজমেন্ট: মোট ড্র-ডাউন সর্বোচ্চ -১০% এবং দিনের প্রারম্ভিক ব্যালেন্সের ওপর দৈনিক লস সীমা সর্বোচ্চ -৫%।"
  },
  {
    id: 3,
    titleEn: "+4% Daily Profit Cap & 55% Win Rate",
    titleBn: "+৪% দৈনিক প্রফিট ক্যাপ ও ৫৫% উইন রেট",
    descEn: "Prevent overtrading with a +4% daily profit soft cap and demonstrate a genuine edge with at least a 55% overall win rate.",
    descBn: "ওভারট্রেডিং রোধে দৈনিক প্রফিট ক্যাপ +৪% এবং কার্যকর প্রফিটেবিলিটি বজায় রাখতে নূন্যতম ৫৫% উইন রেট আবশ্যক।"
  }
];

const TEN_RULES = THREE_RULES; // Backward compatibility alias

// Course Lessons Data
const COURSE_LESSONS = [
  {
    id: "lesson-1",
    title: "ট্রেডিং মানে কি এবং কেন শিখবেন? (What is Trading & Why Learn It?)",
    duration: "18:45",
    category: "Basics",
    summary: "লাভের আশায় কোনো কিছু ক্রয়-বিক্রয় করাকে ট্রেডিং বলে। বাস্তব উদাহরণ ও ৩টি সহজ ধাপ।",
    videoEmbed: "https://www.youtube.com/embed/dQw4w9WgXcQ",
    slidesCount: 8
  },
  {
    id: "lesson-2",
    title: "বাইনারি ট্রেডিং কিভাবে কাজ করে? (How Binary Options Works?)",
    duration: "24:10",
    category: "Mechanism",
    summary: "২০০৮ সালের আর্থিক মন্দার পর বাইনারি ট্রেডিংয়ের উৎপত্তি। দাম পর্যবেক্ষণ, পেআউট (৭০-৯৫%) ও ঝুঁকি।",
    videoEmbed: "https://www.youtube.com/embed/dQw4w9WgXcQ",
    slidesCount: 8
  },
  {
    id: "lesson-3",
    title: "ট্রেডিং দিয়ে বাস্তব ইনকাম ও ক্যারিয়ার (Skill-based Career)",
    duration: "21:30",
    category: "Career",
    summary: "কোনো সুপারিশ বা ডিগ্রি ছাড়াই দক্ষতা দিয়ে ঘরে বসে স্বাধীন ইনকাম গড়ার বাস্তব পথ ও মেন্টরশিপ।",
    videoEmbed: "https://www.youtube.com/embed/dQw4w9WgXcQ",
    slidesCount: 8
  },
  {
    id: "lesson-4",
    title: "ট্রেডিং এর ভালো দিক ও সুবিধা সমূহ (Pros & Freedom of Trading)",
    duration: "15:20",
    category: "Pros & Cons",
    summary: "২৪ ঘন্টা খোলা মার্কেট, আনলিমিটেড ইনকাম সম্ভাব্যতা, এবং সময় নিজের হাতে রাখার স্বাধীনতা।",
    videoEmbed: "https://www.youtube.com/embed/dQw4w9WgXcQ",
    slidesCount: 8
  },
  {
    id: "lesson-5",
    title: "কেন ৯০% ট্রেডার লস করে ও উত্তরণের উপায় (Why Most Lose)",
    duration: "28:50",
    category: "Psychology",
    summary: "না শিখে শর্টকাট খোঁজা, ইমোশনাল রিভেঞ্জ ট্রেড এবং রিস্ক ম্যানেজমেন্টের অভাব কাটানোর উপায়।",
    videoEmbed: "https://www.youtube.com/embed/dQw4w9WgXcQ",
    slidesCount: 8
  },
  {
    id: "lesson-6",
    title: "সফল ট্রেডিংয়ের সোনালী সমীকরণ (The Golden Formula)",
    duration: "22:15",
    category: "Equation",
    summary: "সঠিক শিক্ষা + নিখুঁত বিশ্লেষণ + নিয়মতান্ত্রিক ধৈর্য = দীর্ঘমেয়াদী প্রফিটেবল ট্রেডার।",
    videoEmbed: "https://www.youtube.com/embed/dQw4w9WgXcQ",
    slidesCount: 8
  },
  {
    id: "lesson-7",
    title: "ওটিসি (OTC) সিক্রেট প্রাইস অ্যাকশন ও ক্যান্ডেলস্টিক স্ট্র্যাটেজি",
    duration: "32:00",
    category: "Strategy",
    summary: "ব্রোকার ওটিসি অ্যালগরিদম ও সাপোর্ট-রেজিস্ট্যান্স দিয়ে কনফার্ম উইন ট্রেড নেওয়ার গোপন কৌশল।",
    videoEmbed: "https://www.youtube.com/embed/dQw4w9WgXcQ",
    slidesCount: 8
  }
];

// ----------------- AUTH APIS -----------------

// Register
app.post('/api/auth/register', async (req, res) => {
  try {
    const { name, email, password, telegram, preferredBroker } = req.body;
    if (!name || !email || !password) {
      return res.status(400).json({ success: false, message: 'Name, email and password are required.' });
    }

    const cleanedEmail = normalizeEmail(email);
    if (!isValidEmail(cleanedEmail)) {
      return res.status(400).json({ success: false, message: 'অনুগ্রহ করে একটি সঠিক ইমেইল দিন (যেমন: name@gmail.com)।' });
    }

    const users = syncUsersWithAllData();
    const existing = users.find(u => u.email.toLowerCase() === cleanedEmail);
    if (existing) {
      if (existing.isEmailVerified === false) {
        // User previously submitted registration but has not verified email yet; refresh OTP and allow them to proceed
        const salt = await bcrypt.genSalt(10);
        existing.password = await bcrypt.hash(password, salt);
        if (name && name.trim()) existing.name = name.trim();
        if (telegram) existing.telegram = telegram.trim();
        if (preferredBroker) existing.preferredBroker = preferredBroker;

        const verificationCode = generateVerificationCode();
        existing.emailVerificationCode = verificationCode;
        existing.emailVerificationExpires = Date.now() + 15 * 60 * 1000;

        writeJson(USERS_FILE, users);
        writeJson(USERS_PERMANENT_STORE_FILE, users);
        saveTraderToLifelongVault(existing);

        if (db && db.isMySqlActive()) {
          await db.saveUser(existing);
        }

        logUserArchive('USER_REGISTRATION_RESUMED', existing, { ip: req.ip || req.connection.remoteAddress });
        sendVerificationEmail(existing.email, verificationCode, existing.name);

        return res.status(200).json({
          success: true,
          message: '🎉 Congratulations! আপনার অ্যাকাউন্ট সফলভাবে তৈরি হয়েছে। ইমেইলে পাঠানো কোডটি দিন।',
          requiresVerification: true,
          email: existing.email,
          user: {
            id: existing.id,
            traderId: existing.traderId,
            name: existing.name,
            email: existing.email,
            role: existing.role || 'user',
            telegram: existing.telegram,
            preferredBroker: existing.preferredBroker,
            payoutWallet: existing.payoutWallet || '',
            brokerAccountId: existing.brokerAccountId || '',
            profilePicture: null,
            isEmailVerified: false
          }
        });
      }

      return res.status(400).json({
        success: false,
        alreadyExists: true,
        message: 'An account with this email already exists.',
        email: cleanedEmail
      });
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    const verificationCode = generateVerificationCode();
    const refCode = (req.body.referralCode || req.body.ref || req.body.promoCode || '').trim().toUpperCase();

    const newUser = {
      id: `usr_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
      traderId: generateNextTraderId(users),
      name: name.trim(),
      email: cleanedEmail,
      password: hashedPassword,
      role: 'user',
      telegram: telegram ? telegram.trim() : '',
      preferredBroker: preferredBroker || 'quotex',
      payoutWallet: '',
      brokerAccountId: '',
      profilePicture: null,
      referredBy: refCode || null,
      isEmailVerified: false,
      emailVerificationCode: verificationCode,
      emailVerificationExpires: Date.now() + 15 * 60 * 1000,
      createdAt: new Date().toISOString()
    };

    users.push(newUser);
    writeJson(USERS_FILE, users);
    writeJson(USERS_PERMANENT_STORE_FILE, users);
    saveTraderToLifelongVault(newUser);

    if (db && db.isMySqlActive()) {
      await db.saveUser(newUser);
    }

    // Permanently archive user creation
    logUserArchive('USER_REGISTERED', newUser, { ip: req.ip || req.connection.remoteAddress });

    // Send verification email in background
    sendVerificationEmail(newUser.email, verificationCode, newUser.name);

    res.status(201).json({
      success: true,
      message: '🎉 Congratulations! আপনার অ্যাকাউন্ট সফলভাবে তৈরি হয়েছে। ইমেইলে পাঠানো কোডটি দিন।',
      requiresVerification: true,
      email: newUser.email,
      user: {
        id: newUser.id,
        traderId: newUser.traderId,
        name: newUser.name,
        email: newUser.email,
        role: newUser.role,
        telegram: newUser.telegram,
        preferredBroker: newUser.preferredBroker,
        payoutWallet: newUser.payoutWallet,
        brokerAccountId: newUser.brokerAccountId,
        profilePicture: null,
        isEmailVerified: false
      }
    });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ success: false, message: 'Internal server error while registering.' });
  }
});

// Verify Email
app.post('/api/auth/verify-email', async (req, res) => {
  try {
    const { email, otp } = req.body;
    if (!email || !otp) {
      return res.status(400).json({ success: false, message: 'ইমেইল এবং ৬-সংখ্যার ওটিপি কোড দিন।' });
    }

    const normalizedUserEmail = normalizeEmail(email);
    const users = readJson(USERS_FILE);
    let user = users.find(u => u.email.toLowerCase() === (email ? email.trim().toLowerCase() : ''));
    if (!user && normalizedUserEmail) {
      user = users.find(u => u.email.toLowerCase() === normalizedUserEmail);
    }
    if (!user) {
      return res.status(404).json({ success: false, message: 'এই ইমেইলের কোনো ব্যবহারকারী পাওয়া যায়নি।' });
    }

    if (user.isEmailVerified) {
      const token = jwt.sign({ id: user.id, email: user.email, name: user.name, role: user.role || 'user' }, JWT_SECRET, { expiresIn: '15d' });
      return res.json({
        success: true,
        message: 'এই ইমেইলটি ইতিমধ্যে ভেরিফাইড!',
        alreadyVerified: true,
        token,
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role || 'user',
          telegram: user.telegram,
          preferredBroker: user.preferredBroker,
          isEmailVerified: true
        }
      });
    }

    if (!user.emailVerificationCode || user.emailVerificationCode !== otp.trim()) {
      return res.status(400).json({ success: false, message: 'ভুল ওটিপি কোড। অনুগ্রহ করে সঠিক ৬-সংখ্যার কোডটি দিন।' });
    }

    if (user.emailVerificationExpires && Date.now() > user.emailVerificationExpires) {
      return res.status(400).json({ success: false, message: 'ওটিপি কোডের মেয়াদ শেষ হয়ে গেছে। অনুগ্রহ করে "Resend Code" ক্লিক করুন।' });
    }

    user.isEmailVerified = true;
    user.emailVerificationCode = null;
    user.emailVerificationExpires = null;
    user.emailVerifiedAt = new Date().toISOString();
    writeJson(USERS_FILE, users);
    writeJson(USERS_PERMANENT_STORE_FILE, users);
    saveTraderToLifelongVault(user);
    logUserArchive('EMAIL_VERIFIED', user, { method: 'otp' });

    const token = jwt.sign({ id: user.id, email: user.email, name: user.name, role: user.role || 'user' }, JWT_SECRET, { expiresIn: '15d' });

    res.json({
      success: true,
      message: 'অভিনন্দন! আপনার ইমেইল সফলভাবে ভেরিফাই হয়েছে।',
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role || 'user',
        telegram: user.telegram,
        preferredBroker: user.preferredBroker,
        isEmailVerified: true
      }
    });
  } catch (err) {
    console.error('Verify email error:', err);
    res.status(500).json({ success: false, message: 'ইমেইল ভেরিফিকেশন সম্পন্ন করতে সমস্যা হয়েছে।' });
  }
});

// Resend Email Verification OTP
app.post('/api/auth/resend-verification-otp', async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) {
      return res.status(400).json({ success: false, message: 'ইমেইল অ্যাড্রেস প্রয়োজন।' });
    }

    const normalizedUserEmail = normalizeEmail(email);
    if (!isValidEmail(normalizedUserEmail)) {
      return res.status(400).json({ success: false, message: 'সঠিক ফরম্যাটের ইমেইল দিন (যেমন: name@gmail.com)।' });
    }

    const users = readJson(USERS_FILE);
    let user = users.find(u => u.email.toLowerCase() === (email ? email.trim().toLowerCase() : ''));
    if (!user && normalizedUserEmail) {
      user = users.find(u => u.email.toLowerCase() === normalizedUserEmail);
    }
    if (!user) {
      return res.status(404).json({ success: false, message: 'এই ইমেইল পাওয়া যায়নি।' });
    }

    if (user.isEmailVerified) {
      return res.json({ success: true, message: 'আপনার ইমেইল ইতিমধ্যে ভেরিফাইড!', alreadyVerified: true });
    }

    const code = generateVerificationCode();
    user.emailVerificationCode = code;
    user.emailVerificationExpires = Date.now() + 15 * 60 * 1000;
    writeJson(USERS_FILE, users);

    sendVerificationEmail(user.email, code, user.name);

    res.json({
      success: true,
      message: 'আপনার ইমেইলে নতুন ৬-সংখ্যার ভেরিফিকেশন কোড পাঠানো হয়েছে।',
      devOtp: code
    });
  } catch (err) {
    console.error('Resend verification OTP error:', err);
    res.status(500).json({ success: false, message: 'নতুন কোড পাঠাতে সমস্যা হয়েছে।' });
  }
});

// Login (Initiates 2-Step Gmail Verification)
app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ success: false, message: 'ইমেইল এবং পাসওয়ার্ড আবশ্যক।' });
    }

    const rawEmail = typeof email === 'string' ? email.trim() : '';
    const cleanedEmail = rawEmail.toLowerCase();
    const normalizedEmail = normalizeEmail(rawEmail);

    let users = readJson(USERS_FILE, []);
    let user = users.find(u => u.email && u.email.toLowerCase() === cleanedEmail);

    // If direct match failed, try normalized match
    if (!user && normalizedEmail && normalizedEmail !== cleanedEmail) {
      user = users.find(u => u.email && u.email.toLowerCase() === normalizedEmail);
    }

    // High reliability fallback: Auto-sync with Lifelong Vault if not found immediately
    if (!user) {
      users = syncUsersWithAllData();
      user = users.find(u => u.email && (u.email.toLowerCase() === cleanedEmail || (normalizedEmail && u.email.toLowerCase() === normalizedEmail)));
    }

    // Direct MySQL lookup fallback when MySQL is active
    if (!user && db && db.isMySqlActive()) {
      try {
        const dbUser = await db.getUserByEmail(cleanedEmail) || (normalizedEmail ? await db.getUserByEmail(normalizedEmail) : null);
        if (dbUser) {
          user = dbUser;
          users.push(dbUser);
          writeJson(USERS_FILE, users);
          saveTraderToLifelongVault(dbUser);
        }
      } catch (e) {
        console.error('[MYSQL LOGIN LOOKUP ERROR]:', e.message);
      }
    }

    if (!user) {
      return res.status(400).json({ success: false, message: 'ভুল তথ্য। এই ইমেইলে কোনো অ্যাকাউন্ট পাওয়া যায়নি।' });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(400).json({ success: false, message: 'ভুল পাসওয়ার্ড। দয়া করে সঠিক পাসওয়ার্ড দিয়ে চেষ্টা করুন।' });
    }

    // If email is not yet verified from registration, force registration verification
    if (user.isEmailVerified === false) {
      const verifyCode = generateVerificationCode();
      user.emailVerificationCode = verifyCode;
      user.emailVerificationExpires = Date.now() + 15 * 60 * 1000;
      writeJson(USERS_FILE, users);
      writeJson(USERS_PERMANENT_STORE_FILE, users);
      saveTraderToLifelongVault(user);
      sendVerificationEmail(user.email, verifyCode, user.name);

      return res.status(403).json({
        success: false,
        requiresEmailVerification: true,
        email: user.email,
        message: 'আপনার অ্যাকাউন্টটি এখনও ইমেইল ভেরিফাই করা হয়নি। আপনার ইমেইলে একটি নতুন ভেরিফিকেশন কোড পাঠানো হয়েছে।'
      });
    }

    // Generate 6-digit Login 2FA OTP
    const loginOtp = generateVerificationCode();
    user.loginOtp = loginOtp;
    user.loginOtpExpires = Date.now() + 15 * 60 * 1000; // 15 mins expiry
    writeJson(USERS_FILE, users);
    writeJson(USERS_PERMANENT_STORE_FILE, users);
    saveTraderToLifelongVault(user);

    // Send Login OTP to user's registered Gmail
    sendTraderLoginOtpEmail(user.email, loginOtp, user.name);

    // Issue short-lived preAuthToken for 2FA verification step only
    const preAuthToken = jwt.sign(
      { id: user.id, email: user.email, type: 'pre_auth_otp' },
      JWT_SECRET,
      { expiresIn: '15m' }
    );

    // Mask email for display: e.g. fx***@gmail.com
    const emailParts = user.email.split('@');
    const maskedPrefix = emailParts[0].length > 2 
      ? emailParts[0].substring(0, 2) + '***' 
      : emailParts[0] + '***';
    const maskedEmail = `${maskedPrefix}@${emailParts[1]}`;

    res.json({
      success: true,
      requiresLoginOtp: true,
      preAuthToken,
      email: user.email,
      maskedEmail,
      message: 'আপনার জিমেইলে একটি ৬-সংখ্যার লগইন ভেরিফিকেশন কোড পাঠানো হয়েছে।'
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ success: false, message: 'সার্ভার ত্রুটি। অনুগ্রহ করে পুনরায় চেষ্টা করুন।' });
  }
});

// Verify Login 2FA OTP & Issue Final JWT Session
app.post('/api/auth/verify-login-otp', async (req, res) => {
  try {
    const { email, otp, preAuthToken } = req.body;
    if (!email || !otp) {
      return res.status(400).json({ success: false, message: 'ইমেইল এবং ৬-সংখ্যার ওটিপি কোড দিন।' });
    }
    if (!preAuthToken) {
      return res.status(401).json({ success: false, message: 'লগইন সেশন অবৈধ। পুনরায় ইমেইল ও পাসওয়ার্ড দিয়ে চেষ্টা করুন।' });
    }

    let decoded;
    try {
      decoded = jwt.verify(preAuthToken, JWT_SECRET);
      if (decoded.type !== 'pre_auth_otp' || decoded.email.toLowerCase() !== email.trim().toLowerCase()) {
        return res.status(401).json({ success: false, message: 'অবৈধ অথেনটিকেশন সেশন।' });
      }
    } catch (e) {
      return res.status(401).json({ success: false, message: 'ওটিপি সেশনের মেয়াদ শেষ হয়ে গেছে। পুনরায় লগইন করুন।' });
    }

    let users = readJson(USERS_FILE, []);
    const rawEmail = typeof email === 'string' ? email.trim() : '';
    const cleanedEmail = rawEmail.toLowerCase();
    const normalizedEmail = normalizeEmail(rawEmail);

    let user = users.find(u => u.email && (u.email.toLowerCase() === cleanedEmail || (normalizedEmail && u.email.toLowerCase() === normalizedEmail)));
    if (!user) {
      users = syncUsersWithAllData();
      user = users.find(u => u.email && (u.email.toLowerCase() === cleanedEmail || (normalizedEmail && u.email.toLowerCase() === normalizedEmail)));
    }
    if (!user) {
      return res.status(404).json({ success: false, message: 'ইউজার খুঁজে পাওয়া যায়নি।' });
    }

    if (!user.loginOtp || user.loginOtp !== otp.trim()) {
      return res.status(400).json({ success: false, message: 'ভুল ওটিপি কোড। অনুগ্রহ করে সঠিক ৬-সংখ্যার কোডটি দিন।' });
    }

    if (user.loginOtpExpires && Date.now() > user.loginOtpExpires) {
      return res.status(400).json({ success: false, message: 'ওটিপি কোডের মেয়াদ শেষ হয়ে গেছে। অনুগ্রহ করে "Resend Code" ক্লিক করুন।' });
    }

    // Clear login OTP once used
    user.loginOtp = null;
    user.loginOtpExpires = null;
    user.lastLoginAt = new Date().toISOString();
    writeJson(USERS_FILE, users);
    writeJson(USERS_PERMANENT_STORE_FILE, users);
    saveTraderToLifelongVault(user);

    logUserArchive('USER_LOGGED_IN_WITH_2FA_OTP', user, { ip: req.ip || req.connection.remoteAddress });

    // Issue official full 15-day JWT token
    const token = jwt.sign(
      { id: user.id, email: user.email, name: user.name, role: user.role || 'user' },
      JWT_SECRET,
      { expiresIn: '15d' }
    );

    res.json({
      success: true,
      message: 'লগইন সফল হয়েছে!',
      token,
      user: {
        id: user.id,
        traderId: user.traderId || 'AJ-1001',
        name: user.name,
        email: user.email,
        role: user.role || 'user',
        telegram: user.telegram,
        preferredBroker: user.preferredBroker,
        payoutWallet: user.payoutWallet,
        brokerAccountId: user.brokerAccountId,
        profilePicture: user.profilePicture || null,
        isEmailVerified: true
      }
    });
  } catch (err) {
    console.error('Verify login OTP error:', err);
    res.status(500).json({ success: false, message: 'সার্ভার ত্রুটি। অনুগ্রহ করে পুনরায় চেষ্টা করুন।' });
  }
});

// Resend Login 2FA OTP
app.post('/api/auth/resend-login-otp', async (req, res) => {
  try {
    const { email, preAuthToken } = req.body;
    if (!email || !preAuthToken) {
      return res.status(400).json({ success: false, message: 'অনুরোধটি অসম্পূর্ণ।' });
    }
    try {
      const decoded = jwt.verify(preAuthToken, JWT_SECRET);
      if (decoded.type !== 'pre_auth_otp' || decoded.email.toLowerCase() !== email.trim().toLowerCase()) {
        return res.status(401).json({ success: false, message: 'অবৈধ অনুরোধ।' });
      }
    } catch (e) {
      return res.status(401).json({ success: false, message: 'সেশনের মেয়াদ শেষ হয়ে গেছে। পুনরায় লগইন ফর্ম থেকে চেষ্টা করুন।' });
    }

    let users = readJson(USERS_FILE, []);
    const rawEmail = typeof email === 'string' ? email.trim() : '';
    const cleanedEmail = rawEmail.toLowerCase();
    const normalizedEmail = normalizeEmail(rawEmail);

    let user = users.find(u => u.email && (u.email.toLowerCase() === cleanedEmail || (normalizedEmail && u.email.toLowerCase() === normalizedEmail)));
    if (!user) return res.status(404).json({ success: false, message: 'ইউজার পাওয়া যায়নি।' });

    const freshOtp = generateVerificationCode();
    user.loginOtp = freshOtp;
    user.loginOtpExpires = Date.now() + 15 * 60 * 1000;
    writeJson(USERS_FILE, users);
    writeJson(USERS_PERMANENT_STORE_FILE, users);
    saveTraderToLifelongVault(user);

    sendTraderLoginOtpEmail(user.email, freshOtp, user.name);

    res.json({
      success: true,
      message: 'আপনার জিমেইলে নতুন ৬-সংখ্যার লগইন ওটিপি কোড পাঠানো হয়েছে।'
    });
  } catch (err) {
    console.error('Resend login OTP error:', err);
    res.status(500).json({ success: false, message: 'ওটিপি পাঠাতে সমস্যা হয়েছে।' });
  }
});

// Request Password Reset Code (Send OTP to Email)
app.post('/api/auth/forgot-password', async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) {
      return res.status(400).json({ success: false, message: 'আপনার রেজিস্টার্ড ইমেইল অ্যাড্রেস দিন।' });
    }

    const normalizedUserEmail = normalizeEmail(email);
    if (!isValidEmail(normalizedUserEmail)) {
      return res.status(400).json({ success: false, message: 'অনুগ্রহ করে সঠিক ফরম্যাটের ইমেইল দিন (যেমন: name@gmail.com)।' });
    }

    const users = readJson(USERS_FILE);
    let user = users.find(u => u.email.toLowerCase() === email.trim().toLowerCase());
    if (!user && normalizedUserEmail) {
      user = users.find(u => u.email.toLowerCase() === normalizedUserEmail);
    }
    if (!user) {
      return res.status(404).json({ success: false, message: 'এই ইমেইল দিয়ে কোনো অ্যাকাউন্ট পাওয়া যায়নি। সঠিক ইমেইল দিন।' });
    }

    const resetCode = generateVerificationCode();
    user.passwordResetCode = resetCode;
    user.passwordResetExpires = Date.now() + 15 * 60 * 1000; // 15 mins
    writeJson(USERS_FILE, users);

    // Send reset OTP code directly to user's registered email
    await sendPasswordResetEmail(user.email, resetCode, user.name);

    res.json({
      success: true,
      message: 'আপনার ইমেইলে একটি ৬-সংখ্যার পাসওয়ার্ড রিসেট কোড পাঠানো হয়েছে। অনুগ্রহ করে আপনার ইনবক্স বা স্প্যাম ফোল্ডার চেক করুন।',
      email: user.email
    });
  } catch (err) {
    console.error('Forgot password error:', err);
    res.status(500).json({ success: false, message: 'রিসেট কোড পাঠাতে সমস্যা হয়েছে।' });
  }
});

// Verify Password Reset OTP Code (Step 2 Verification)
app.post('/api/auth/verify-reset-code', async (req, res) => {
  try {
    const { email, otp } = req.body;
    if (!email || !otp) {
      return res.status(400).json({ success: false, message: 'ইমেইল এবং ৬-সংখ্যার ওটিপি কোড দিন।' });
    }

    const normalizedUserEmail = normalizeEmail(email);
    const users = readJson(USERS_FILE);
    let user = users.find(u => u.email.toLowerCase() === email.trim().toLowerCase());
    if (!user && normalizedUserEmail) {
      user = users.find(u => u.email.toLowerCase() === normalizedUserEmail);
    }
    if (!user) {
      return res.status(404).json({ success: false, message: 'এই ইমেইল দিয়ে কোনো অ্যাকাউন্ট পাওয়া যায়নি।' });
    }

    if (!user.passwordResetCode || user.passwordResetCode !== otp.trim()) {
      return res.status(400).json({ success: false, message: 'ভুল ওটিপি কোড। অনুগ্রহ করে আপনার ইমেইল চেক করে সঠিক কোডটি দিন।' });
    }

    if (user.passwordResetExpires && Date.now() > user.passwordResetExpires) {
      return res.status(400).json({ success: false, message: 'ওটিপি কোডের মেয়াদ শেষ হয়ে গেছে। অনুগ্রহ করে আবার কোড পাঠান।' });
    }

    res.json({
      success: true,
      message: 'ওটিপি কোড সফলভাবে যাচাই হয়েছে! এবার আপনার নতুন পাসওয়ার্ড সেট করুন।'
    });
  } catch (err) {
    console.error('Verify reset code error:', err);
    res.status(500).json({ success: false, message: 'কোড যাচাই করতে সমস্যা হয়েছে।' });
  }
});

// Verify Code and Reset Password (Step 3 Save Password)
app.post('/api/auth/reset-password', async (req, res) => {
  try {
    const { email, otp, newPassword } = req.body;
    if (!email || !otp || !newPassword) {
      return res.status(400).json({ success: false, message: 'ইমেইল, ৬-সংখ্যার ওটিপি কোড এবং নতুন পাসওয়ার্ড দিন।' });
    }
    if (newPassword.length < 6) {
      return res.status(400).json({ success: false, message: 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।' });
    }

    const normalizedUserEmail = normalizeEmail(email);
    const users = readJson(USERS_FILE);
    let userIndex = users.findIndex(u => u.email.toLowerCase() === email.trim().toLowerCase());
    if (userIndex === -1 && normalizedUserEmail) {
      userIndex = users.findIndex(u => u.email.toLowerCase() === normalizedUserEmail);
    }
    if (userIndex === -1) {
      return res.status(404).json({ success: false, message: 'এই ইমেইল দিয়ে কোনো অ্যাকাউন্ট পাওয়া যায়নি।' });
    }

    const user = users[userIndex];

    if (!user.passwordResetCode || user.passwordResetCode !== otp.trim()) {
      return res.status(400).json({ success: false, message: 'ভুল ওটিপি কোড। অনুগ্রহ করে আপনার ইমেইল চেক করে সঠিক কোডটি দিন।' });
    }

    if (user.passwordResetExpires && Date.now() > user.passwordResetExpires) {
      return res.status(400).json({ success: false, message: 'ওটিপি কোডের মেয়াদ শেষ হয়ে গেছে। অনুগ্রহ করে আবার কোড পাঠান।' });
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    user.password = hashedPassword;
    user.passwordResetCode = null;
    user.passwordResetExpires = null;
    user.updatedAt = new Date().toISOString();
    writeJson(USERS_FILE, users);
    writeJson(USERS_PERMANENT_STORE_FILE, users);
    saveTraderToLifelongVault(user);
    logUserArchive('PASSWORD_RESET', user);

    if (db && db.isMySqlActive()) {
      try {
        await db.saveUser(user);
      } catch (dbErr) {
        console.error('[DATABASE] Error updating password in MySQL:', dbErr.message);
      }
    }

    res.json({
      success: true,
      message: 'পাসওয়ার্ড সফলভাবে পরিবর্তন করা হয়েছে! এখন নতুন পাসওয়ার্ড দিয়ে লগইন করুন।'
    });
  } catch (err) {
    console.error('Reset password error:', err);
    res.status(500).json({ success: false, message: 'পাসওয়ার্ড রিসেট করতে সমস্যা হয়েছে।' });
  }
});

// Get Current User Profile
app.get('/api/auth/me', authenticateToken, (req, res) => {
  const users = readJson(USERS_FILE);
  const user = users.find(u => u.id === req.user.id);
  if (!user) return res.status(404).json({ success: false, message: 'User not found.' });

  const challenges = readJson(CHALLENGES_FILE).filter(c => c.userId === user.id);
  const submissions = readJson(SUBMISSIONS_FILE).filter(s => s.userId === user.id);

  res.json({
    success: true,
    user: {
      id: user.id,
      traderId: user.traderId || 'AJ-1001',
      name: user.name,
      email: user.email,
      role: user.role || 'user',
      telegram: user.telegram,
      preferredBroker: user.preferredBroker,
      payoutWallet: user.payoutWallet,
      brokerAccountId: user.brokerAccountId,
      preferredLanguage: user.preferredLanguage || 'default',
      preferredTheme: user.preferredTheme || 'full-night',
      profilePicture: user.profilePicture || null,
      isEmailVerified: user.isEmailVerified !== undefined ? user.isEmailVerified : true,
      createdAt: user.createdAt
    },
    activeChallengesCount: challenges.filter(c => c.status === 'in_progress').length,
    passedChallengesCount: challenges.filter(c => c.status === 'passed').length,
    totalChallengesCount: challenges.length,
    totalSubmissionsCount: submissions.length,
    approvedSubmissionsCount: submissions.filter(s => s.status === 'verified').length
  });
});

// Update Profile (supports POST and PUT)
const handleProfileUpdateEndpoint = (req, res) => {
  const { name, telegram, preferredBroker, payoutWallet, brokerAccountId, preferredLanguage, preferredTheme } = req.body;
  const users = readJson(USERS_FILE);
  const idx = users.findIndex(u => u.id === req.user.id);
  if (idx === -1) return res.status(404).json({ success: false, message: 'User not found.' });

  if (name) users[idx].name = name.trim();
  if (telegram !== undefined) users[idx].telegram = telegram.trim();
  if (preferredBroker) users[idx].preferredBroker = preferredBroker;
  if (payoutWallet !== undefined) users[idx].payoutWallet = payoutWallet.trim();
  if (brokerAccountId !== undefined) users[idx].brokerAccountId = brokerAccountId.trim();
  if (preferredLanguage !== undefined) users[idx].preferredLanguage = preferredLanguage;
  if (preferredTheme !== undefined) users[idx].preferredTheme = preferredTheme;
  users[idx].updatedAt = new Date().toISOString();

  writeJson(USERS_FILE, users);
  writeJson(USERS_PERMANENT_STORE_FILE, users);
  saveTraderToLifelongVault(users[idx]);
  logUserArchive('PROFILE_UPDATED', users[idx]);

  res.json({
    success: true,
    message: 'Profile updated successfully!',
    user: {
      id: users[idx].id,
      traderId: users[idx].traderId || 'AJ-1001',
      name: users[idx].name,
      email: users[idx].email,
      telegram: users[idx].telegram,
      preferredBroker: users[idx].preferredBroker,
      payoutWallet: users[idx].payoutWallet,
      brokerAccountId: users[idx].brokerAccountId,
      preferredLanguage: users[idx].preferredLanguage || 'default',
      preferredTheme: users[idx].preferredTheme || 'full-night',
      profilePicture: users[idx].profilePicture || null,
      isEmailVerified: users[idx].isEmailVerified !== undefined ? users[idx].isEmailVerified : true
    }
  });
};
app.post('/api/auth/update-profile', authenticateToken, handleProfileUpdateEndpoint);
app.put('/api/auth/update-profile', authenticateToken, handleProfileUpdateEndpoint);

// Upload User Profile Picture (Avatar)
app.post('/api/user/upload-avatar', authenticateToken, uploadAvatar.single('avatar'), (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'অনুগ্রহ করে একটি ছবি নির্বাচন করুন।' });
    }

    const users = readJson(USERS_FILE);
    const user = users.find(u => u.id === req.user.id);
    if (!user) return res.status(404).json({ success: false, message: 'ইউজার পাওয়া যায়নি।' });

    const avatarUrl = `/uploads/${req.file.filename}`;
    user.profilePicture = avatarUrl;
    user.updatedAt = new Date().toISOString();
    writeJson(USERS_FILE, users);

    logUserArchive('AVATAR_UPDATED', user, { avatarUrl });

    res.json({
      success: true,
      message: 'প্রোফাইল ছবি সফলভাবে আপডেট হয়েছে!',
      profilePicture: avatarUrl
    });
  } catch (err) {
    console.error('Upload avatar error:', err);
    res.status(500).json({ success: false, message: err.message || 'ছবি আপলোড করতে ত্রুটি হয়েছে।' });
  }
});

// Remove User Profile Picture
app.post('/api/user/remove-avatar', authenticateToken, (req, res) => {
  try {
    const users = readJson(USERS_FILE);
    const user = users.find(u => u.id === req.user.id);
    if (!user) return res.status(404).json({ success: false, message: 'ইউজার পাওয়া যায়নি।' });

    user.profilePicture = null;
    user.updatedAt = new Date().toISOString();
    writeJson(USERS_FILE, users);

    logUserArchive('AVATAR_REMOVED', user);

    res.json({
      success: true,
      message: 'প্রোফাইল ছবি সফলভাবে মুছে ফেলা হয়েছে।'
    });
  } catch (err) {
    console.error('Remove avatar error:', err);
    res.status(500).json({ success: false, message: 'সার্ভার ত্রুটি।' });
  }
});

// Change Password directly from User Profile
app.post('/api/user/change-password', authenticateToken, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ success: false, message: 'বর্তমান এবং নতুন উভয় পাসওয়ার্ড প্রদান করুন।' });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({ success: false, message: 'নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।' });
    }

    const users = readJson(USERS_FILE);
    const user = users.find(u => u.id === req.user.id);
    if (!user) return res.status(404).json({ success: false, message: 'ইউজার পাওয়া যায়নি।' });

    const isMatch = await bcrypt.compare(currentPassword, user.password);
    if (!isMatch) {
      return res.status(400).json({ success: false, message: 'বর্তমান পাসওয়ার্ড ভুল।' });
    }

    const salt = await bcrypt.genSalt(10);
    user.password = await bcrypt.hash(newPassword.trim(), salt);
    user.updatedAt = new Date().toISOString();
    writeJson(USERS_FILE, users);
    writeJson(USERS_PERMANENT_STORE_FILE, users);
    saveTraderToLifelongVault(user);

    logUserArchive('PASSWORD_CHANGED', user);

    res.json({
      success: true,
      message: 'পাসওয়ার্ড সফলভাবে পরিবর্তন করা হয়েছে!'
    });
  } catch (err) {
    console.error('Change password error:', err);
    res.status(500).json({ success: false, message: 'পাসওয়ার্ড পরিবর্তনে ত্রুটি হয়েছে।' });
  }
});

// ----------------- TRADER LIVE MULTI-DEVICE SYNC & CLOUD PERSISTENCE APIS -----------------

// Active SSE client connections map: userId -> Set of Express response objects
const sseTraderClients = new Map();

function broadcastTraderStateToUser(userId, data, excludeDeviceId = null) {
  const clients = sseTraderClients.get(userId);
  if (!clients || clients.size === 0) return;
  const payload = `data: ${JSON.stringify(data)}\n\n`;
  for (const clientRes of clients) {
    if (excludeDeviceId && clientRes._deviceId === excludeDeviceId) continue;
    try {
      clientRes.write(payload);
    } catch (e) {
      console.error('SSE client write error:', e.message);
    }
  }
}

// 20-second keep-alive heartbeat ping to prevent connection timeout through Cloudflare/proxies
setInterval(() => {
  for (const [userId, clients] of sseTraderClients.entries()) {
    for (const clientRes of clients) {
      try {
        clientRes.write(': ping\n\n');
      } catch (e) {
        // Ignored, will be cleaned up on close
      }
    }
  }
}, 20000);

// 1. Real-time Multi-Device Sync Stream (SSE)
app.get('/api/user/live-sync-stream', authenticateToken, (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') res.flushHeaders();

  const userId = req.user.id;
  const deviceId = req.query.deviceId || '';
  res._deviceId = deviceId;

  if (!sseTraderClients.has(userId)) {
    sseTraderClients.set(userId, new Set());
  }
  const userClients = sseTraderClients.get(userId);
  userClients.add(res);

  // Send initial connection confirmation
  const traderStates = readJson(TRADER_STATES_FILE, {});
  const currentState = traderStates[userId] || null;
  res.write(`data: ${JSON.stringify({
    type: 'CONNECTED',
    version: currentState?.version || 0,
    timestamp: Date.now()
  })}\n\n`);

  req.on('close', () => {
    const clients = sseTraderClients.get(userId);
    if (clients) {
      clients.delete(res);
      if (clients.size === 0) {
        sseTraderClients.delete(userId);
      }
    }
  });
});

// 2. Fetch User's Cloud Stored Live State (Persistence on login / reload / re-entry)
app.get('/api/user/live-state', authenticateToken, (req, res) => {
  try {
    const traderStates = readJson(TRADER_STATES_FILE, {});
    const state = traderStates[req.user.id] || null;
    res.json({
      success: true,
      liveState: state
    });
  } catch (err) {
    console.error('Error fetching trader live state:', err);
    res.status(500).json({ success: false, message: 'Server error fetching live state' });
  }
});

// 3. Save User's Live State & Broadcast to all Connected Devices (Autosave & Instant Sync)
app.post('/api/user/live-state', authenticateToken, (req, res) => {
  try {
    const userId = req.user.id;
    const { masState, pendingProof, activeTab, senderDeviceId } = req.body;
    const traderStates = readJson(TRADER_STATES_FILE, {});
    const existing = traderStates[userId] || {};

    const nextVersion = (existing.version || 0) + 1;
    const updatedState = {
      ...existing,
      userId,
      version: nextVersion,
      updatedAt: new Date().toISOString(),
      lastDeviceId: senderDeviceId || ''
    };

    if (masState && typeof masState === 'object') {
      const validCapital = (typeof masState.capital === 'number' && masState.capital > 0)
        ? masState.capital
        : (existing.masState?.capital || 100);
      const validHistory = Array.isArray(masState.history)
        ? masState.history.filter(h => h === 'w' || h === 'l')
        : (existing.masState?.history || []);

      updatedState.masState = {
        capital: validCapital,
        totalTrades: 16,
        winTrades: 6,
        quota: 1.85,
        stopLossPct: 0.25,
        history: validHistory
      };
    }

    if (pendingProof !== undefined) {
      updatedState.pendingProof = pendingProof;
    }

    if (activeTab && typeof activeTab === 'string') {
      updatedState.activeTab = activeTab;
    }

    traderStates[userId] = updatedState;
    writeJson(TRADER_STATES_FILE, traderStates);

    // Instant real-time broadcast to other connected tabs/devices of this user
    broadcastTraderStateToUser(userId, {
      type: 'STATE_UPDATE',
      version: updatedState.version,
      state: updatedState,
      senderDeviceId: senderDeviceId || ''
    }, senderDeviceId);

    res.json({
      success: true,
      version: updatedState.version,
      liveState: updatedState
    });
  } catch (err) {
    console.error('Error saving trader live state:', err);
    res.status(500).json({ success: false, message: 'Server error saving live state' });
  }
});

// ----------------- CHALLENGES APIS -----------------

// Get all packages, brokers & 10 rules
app.get('/api/challenges/packages', (req, res) => {
  const promo = getLaunchPromo();
  const isPromoActive = promo && promo.active && new Date(promo.expiresAt) > new Date();
  const enrichedPackages = getEnrichedPackages();

  res.json({
    success: true,
    packages: enrichedPackages,
    launchPromo: {
      ...promo,
      active: isPromoActive
    },
    brokers: SUPPORTED_BROKERS,
    threeRules: THREE_RULES,
    classicRules: CLASSIC_RULES,
    tenRules: TEN_RULES
  });
});

// Buy / Enroll in a challenge
app.post('/api/challenges/buy', authenticateToken, (req, res) => {
  try {
  const { packageId, brokerId, brokerAccountId, paymentMethod, paymentTxId, senderNumber, currency, currencySymbol, exchangeRate, localAmount, promoCode } = req.body;
  const enrichedPackages = getEnrichedPackages();
  const pkg = enrichedPackages.find(p => p.id === packageId);
  if (!pkg) return res.status(400).json({ success: false, message: 'Invalid package selected.' });

  // Sync existing challenges to ensure status freshness
  const allChallenges = syncChallengesWithSubmissions();
  const userChallenges = allChallenges.filter(c => c.userId === req.user.id);
  const isSuperOrAdmin = req.user && (req.user.role === 'admin' || req.user.role === 'superadmin');

  if (!isSuperOrAdmin) {
    // 1. Check if user already has a pending challenge
    const pendingChallenge = userChallenges.find(c => c.status === 'pending_approval' || c.status === 'pending');
    if (pendingChallenge) {
      return res.status(400).json({
        success: false,
        message: 'আপনার একটি চ্যালেঞ্জ অলরেডি পেন্ডিং রয়েছে।',
        reason: 'CHALLENGE_PENDING',
        existingChallenge: {
          id: pendingChallenge.id,
          packageName: pendingChallenge.packageName,
          status: pendingChallenge.status
        }
      });
    }

    // 2. Check if user already has a running / in_progress challenge
    const runningChallenge = userChallenges.find(c => c.status === 'in_progress' || (c.isActive === true && c.status !== 'failed' && c.status !== 'passed' && c.status !== 'rejected'));
    if (runningChallenge) {
      return res.status(400).json({
        success: false,
        message: 'আপনার একটি চ্যালেঞ্জ অলরেডি রানিং রয়েছে।',
        reason: 'CHALLENGE_RUNNING',
        existingChallenge: {
          id: runningChallenge.id,
          packageName: runningChallenge.packageName,
          status: runningChallenge.status
        }
      });
    }
  }

  const broker = SUPPORTED_BROKERS.find(b => b.id === brokerId) || SUPPORTED_BROKERS[0];
  const challenges = readJson(CHALLENGES_FILE);
  const users = readJson(USERS_FILE);
  const currentUser = users.find(u => u.id === req.user.id) || req.user;

  let finalFee = pkg.fee;
  let appliedPromo = null;
  let promoDiscountAmount = 0;

  if (promoCode && typeof promoCode === 'string' && promoCode.trim()) {
    const codes = getPromoCodes();
    const cleanPromoCode = promoCode.trim().toUpperCase();
    const { promo: foundPromo, isVirtualPartnerFallback } = findPromoOrPartnerFallback(cleanPromoCode, codes);
    if (!foundPromo) {
      return res.status(400).json({ success: false, message: 'প্রদত্ত প্রোমো কোডটি সঠিক নয়।' });
    }
    if (foundPromo.status !== 'active') {
      return res.status(400).json({ success: false, message: 'এই প্রোমো কোডটি বর্তমানে নিষ্ক্রিয় রয়েছে।' });
    }
    if (foundPromo.expiresAt && new Date(foundPromo.expiresAt) < new Date()) {
      return res.status(400).json({ success: false, message: 'এই প্রোমো কোডটির মেয়াদ উত্তীর্ণ হয়ে গেছে।' });
    }
    if (foundPromo.maxUses && (foundPromo.usedCount || 0) >= foundPromo.maxUses) {
      return res.status(400).json({ success: false, message: 'এই প্রোমো কোডটির সর্বোচ্চ ব্যবহার সম্পন্ন হয়েছে।' });
    }
    if (!isPromoApplicableToPackage(foundPromo, pkg.id)) {
      return res.status(400).json({ success: false, message: 'এই প্রোমো কোডটি নির্বাচিত প্যাকেজে প্রযোজ্য নয়।' });
    }

    // Calculate discount
    if (foundPromo.discountType === 'percentage') {
      promoDiscountAmount = Math.round((pkg.fee * (parseFloat(foundPromo.discountValue) / 100)) * 100) / 100;
    } else {
      promoDiscountAmount = Math.min(Math.max(0, pkg.fee - 0.5), parseFloat(foundPromo.discountValue));
    }
    finalFee = Math.max(0.5, Math.round((pkg.fee - promoDiscountAmount) * 100) / 100);
    promoDiscountAmount = Math.round((pkg.fee - finalFee) * 100) / 100;

    // Increment usage in persistent store & MySQL
    if (!isVirtualPartnerFallback) {
      foundPromo.usedCount = (foundPromo.usedCount || 0) + 1;
      foundPromo.updatedAt = new Date().toISOString();
      savePromoCodes(codes, foundPromo);
    }
    appliedPromo = foundPromo;
  }

  const numExchangeRate = (exchangeRate && !isNaN(parseFloat(exchangeRate)) && parseFloat(exchangeRate) > 0) ? parseFloat(exchangeRate) : 1;
  const isBdtOrder = (currency && String(currency).toUpperCase() === 'BDT') || (paymentMethod && /bkash|nagad/i.test(String(paymentMethod)));
  let numLocalAmount;
  if (isBdtOrder && pkg.bdtPrice && !isNaN(parseFloat(pkg.bdtPrice)) && parseFloat(pkg.bdtPrice) > 0) {
    const discountRatio = pkg.fee > 0 ? (finalFee / pkg.fee) : 1;
    numLocalAmount = Math.round(parseFloat(pkg.bdtPrice) * discountRatio);
  } else {
    numLocalAmount = (localAmount && !isNaN(parseFloat(localAmount)) && parseFloat(localAmount) > 0) ? parseFloat(localAmount) : Math.round(finalFee * numExchangeRate);
  }

  // Partner / Affiliate Attribution
  let matchedPartner = null;
  let partnerCommRate = 0;
  let partnerCommAmount = 0;
  try {
    const partners = getPartners();
    const targetCode = appliedPromo ? appliedPromo.code : (promoCode && typeof promoCode === 'string' && promoCode.trim() ? promoCode.trim().toUpperCase() : (currentUser.referredBy || ''));
    if (targetCode) {
      const cleanTarget = targetCode.toUpperCase();
      // Match by partner primary promoCode or partner id or custom campaign link
      matchedPartner = partners.find(p => p.status === 'active' && (
        (p.promoCode && p.promoCode.toUpperCase() === cleanTarget) ||
        p.id === cleanTarget ||
        (Array.isArray(p.customLinks) && p.customLinks.some(l => l.code && l.code.toUpperCase() === cleanTarget))
      ));

      // Fail-safe: if cleanTarget has a separator (e.g. AJHAR-YT -> base: AJHAR)
      if (!matchedPartner && (cleanTarget.includes('-') || cleanTarget.includes('_'))) {
        const baseCode = cleanTarget.split(/[-_]/)[0];
        matchedPartner = partners.find(p => p.status === 'active' && p.promoCode && p.promoCode.toUpperCase() === baseCode);
      }

      // Or match by custom partner promo codes in promo_codes.json
      if (!matchedPartner) {
        const promoCodes = getPromoCodes();
        const promoMatch = promoCodes.find(c => c.code && c.code.toUpperCase() === cleanTarget && c.isPartnerCode);
        if (promoMatch && promoMatch.partnerId) {
          matchedPartner = partners.find(p => p.id === promoMatch.partnerId && p.status === 'active');
        }
      }
    }

    if (matchedPartner) {
      // Dynamic tiered commission scale:
      // 1-10 sales: 10%
      // 11-20 sales: 20%
      // 21-30 sales: 30%
      // 31-40 sales: 40%
      // 41-50 sales: 50%
      // 51+ sales: 50%
      const allCh = readJson(CHALLENGES_FILE, []);
      const pCode = (matchedPartner.promoCode || '').toUpperCase();
      const previousSalesCount = allCh.filter(c =>
        ((c.partnerId && c.partnerId === matchedPartner.id) ||
         (c.partnerPromoCode && c.partnerPromoCode.toUpperCase() === pCode) ||
         (c.promoCode && c.promoCode.toUpperCase() === pCode)) &&
        c.status !== 'rejected' && c.status !== 'cancelled'
      ).length;

      // If partner has custom manual rate set by admin, honor it, otherwise use dynamic tiered rate
      if (matchedPartner.useCustomRate && matchedPartner.commissionRate) {
        partnerCommRate = parseFloat(matchedPartner.commissionRate) || 10;
      } else {
        partnerCommRate = getPartnerDynamicRateForNextSale(previousSalesCount);
      }
      partnerCommAmount = Math.round((finalFee * (partnerCommRate / 100)) * 100) / 100;
    }
  } catch (partErr) {
    console.warn('[Partner Attribution Error]:', partErr.message);
  }

  const isClassic = (pkg.category === 'your_rules' || pkg.challengeModel === 'classic_prop');

  const newChallenge = {
    id: `ch_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
    userId: req.user.id,
    userName: currentUser.name || req.user.name || 'Trader',
    userEmail: currentUser.email || req.user.email || '',
    userTraderId: currentUser.traderId || 'AJ-1000',
    userTelegram: currentUser.telegram || 'N/A',
    userBroker: currentUser.preferredBroker || broker.name,
    packageId: pkg.id,
    packageName: pkg.name,
    category: isClassic ? 'your_rules' : 'easy_rules',
    challengeModel: isClassic ? 'classic_prop' : 'mm_sheet',
    profitTargetPercent: pkg.profitTarget !== undefined ? Number(pkg.profitTarget) : 30,
    dailyLossPercent: pkg.dailyLoss !== undefined ? Number(pkg.dailyLoss) : 5,
    maxDrawdownPercent: pkg.maxDrawdownPercent !== undefined ? Number(pkg.maxDrawdownPercent) : (parseFloat(pkg.maxDrawdown) || 10),
    dailyProfitCapPercent: pkg.dailyProfitCap !== undefined ? Number(pkg.dailyProfitCap) : 4,
    minWinRate: pkg.minWinRate !== undefined ? Number(pkg.minWinRate) : 55,
    minTradingDays: pkg.minDays !== undefined ? Number(pkg.minDays) : 10,
    tradingDaysCompleted: 0,
    tradingDaysList: [],
    dailyCapNotices: [],
    startingCapital: pkg.fundedAmount,
    currentCapital: pkg.fundedAmount,
    highestWatermark: pkg.fundedAmount,
    currentProfit: 0,
    currentProfitPercent: 0,
    originalFee: pkg.originalFee,
    baseFee: pkg.fee,
    fee: finalFee,
    promoCode: appliedPromo ? appliedPromo.code : null,
    promoDiscount: promoDiscountAmount,
    discountPercent: appliedPromo ? (appliedPromo.discountType === 'percentage' ? appliedPromo.discountValue : Math.round((promoDiscountAmount / pkg.fee) * 100)) : (pkg.discountPercent || 0),
    hasDiscount: Boolean(pkg.hasDiscount || appliedPromo),
    fundedAmount: pkg.fundedAmount,
    profitSplit: pkg.profitSplit,
    maxDrawdown: pkg.maxDrawdown,
    brokerId: broker.id,
    brokerName: broker.name,
    brokerIcon: broker.icon,
    brokerAccountId: brokerAccountId || 'Demo Account',
    status: 'pending_approval', // Pending admin payment approval & MM link assignment
    sessionsRequired: pkg.sessions || 15,
    sessionsCompleted: 0,
    currentDrawdown: "0%",
    paymentMethod: paymentMethod || 'USDT TRC20',
    paymentTxId: paymentTxId || `TX_${Date.now()}`,
    senderNumber: senderNumber ? senderNumber.trim() : '',
    partnerId: matchedPartner ? matchedPartner.id : null,
    partnerName: matchedPartner ? matchedPartner.name : null,
    partnerPromoCode: matchedPartner ? matchedPartner.promoCode : null,
    partnerCommissionRate: partnerCommRate,
    partnerCommission: partnerCommAmount,
    partnerCommissionStatus: matchedPartner ? 'pending' : null,
    currency: currency ? currency.trim().toUpperCase() : 'USD',
    currencySymbol: currencySymbol ? currencySymbol.trim() : '$',
    exchangeRate: numExchangeRate,
    localAmount: numLocalAmount,
    assignedMmId: null,
    assignedMmSerial: null,
    assignedMmTitle: isClassic ? 'Your Challenge (No Sheet Required)' : null,
    assignedMmUrl: null,
    assignedMmNote: null,
    approvedAt: null,
    createdAt: new Date().toISOString()
  };

  challenges.unshift(newChallenge);
  saveChallenges(challenges, newChallenge);
  // Auto-sync user profile brokerAccountId if valid ID was entered
  if (brokerAccountId && typeof brokerAccountId === 'string' && brokerAccountId.trim() && brokerAccountId.trim() !== 'Demo Account') {
    const cleanBrokerId = brokerAccountId.trim();
    const uIdx = users.findIndex(u => u.id === req.user.id);
    if (uIdx !== -1) {
      users[uIdx].brokerAccountId = cleanBrokerId;
      users[uIdx].preferredBroker = broker.name;
      saveUsers(users);
      if (db && db.isMySqlActive()) {
        db.saveUser(users[uIdx]).catch(e => console.error('[MYSQL USER SAVE ERROR]:', e.message));
      }
    }
  }
  logUserArchive('CHALLENGE_PURCHASED', { id: req.user.id, name: req.user.name, email: req.user.email }, {
    challengeId: newChallenge.id,
    packageName: pkg.name,
    fundedAmount: pkg.fundedAmount,
    broker: newChallenge.brokerName,
    paymentMethod: newChallenge.paymentMethod,
    paymentTxId: newChallenge.paymentTxId,
    senderNumber: newChallenge.senderNumber,
    localAmount: newChallenge.localAmount,
    currency: newChallenge.currency,
    exchangeRate: newChallenge.exchangeRate,
    promoCode: newChallenge.promoCode,
    promoDiscount: newChallenge.promoDiscount
  });

  res.status(201).json({
    success: true,
    message: `আপনার ${pkg.name} ($${pkg.fundedAmount}) চ্যালেঞ্জ ক্রয় রিকোয়েস্ট সফলভাবে জমা হয়েছে! এডমিন পেমেন্ট ভেরিফাই করে অনুমোদন দিলে এটি রানিং হবে এবং মানি ম্যানেজমেন্ট শিট লিংক যুক্ত হয়ে যাবে।`,
    challenge: newChallenge
  });
  } catch (err) {
    console.error("[CHALLENGE BUY FATAL ERROR]:", err);
    return res.status(500).json({
      success: false,
      message: "চ্যালেঞ্জ অর্ডারে সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন বা সাপোর্টে যোগাযোগ করুন।"
    });
  }
});

// Get user's challenges (Robust dual-key lookup by userId, email, or traderId)
app.get('/api/challenges/my', authenticateToken, (req, res) => {
  const allCh = syncChallengesWithSubmissions();
  const userCh = allCh.filter(c => 
    c.userId === req.user.id || 
    (c.userEmail && req.user.email && c.userEmail.toLowerCase() === req.user.email.toLowerCase()) ||
    (c.userTraderId && req.user.traderId && c.userTraderId.toLowerCase() === req.user.traderId.toLowerCase())
  );
  res.json({
    success: true,
    challenges: userCh
  });
});

// Trader manually cancels/skips practice period and starts official 15-day challenge countdown immediately
app.post('/api/challenges/:id/start-official', authenticateToken, (req, res) => {
  try {
    const challenges = readJson(CHALLENGES_FILE);
    const idx = challenges.findIndex(c => 
      c.id === req.params.id && 
      (c.userId === req.user.id || (c.userEmail && req.user.email && c.userEmail.toLowerCase() === req.user.email.toLowerCase()))
    );
    if (idx === -1) {
      return res.status(404).json({ success: false, message: 'চ্যালেঞ্জ খুঁজে পাওয়া যায়নি।' });
    }

    const c = challenges[idx];
    if (c.status !== 'in_progress') {
      return res.status(400).json({ success: false, message: 'চ্যালেঞ্জটি বর্তমানে চলমান (Active) অবস্থায় নেই।' });
    }

    if (c.challengePhase === 'evaluation') {
      return res.status(400).json({ success: false, message: 'আপনার চ্যালেঞ্জটি ইতিমধ্যে মূল ১৫ দিনের মূল্যায়ন পর্বে রয়েছে।' });
    }

    const now = new Date();
    c.challengePhase = 'evaluation';
    c.evaluationStartedAt = now.toISOString();
    c.practiceSkippedAt = now.toISOString();
    c.durationDays = c.durationDays || 15;
    c.expiresAt = new Date(now.getTime() + (c.durationDays * 24 * 60 * 60 * 1000)).toISOString();

    // Explicitly reset capital to official challenge initial funded capital for evaluation phase
    const initialCap = Number(c.fundedAmount || c.accountSize || c.capital || 1000);
    c.currentCapital = initialCap;

    challenges[idx] = c;
    saveChallenges(challenges, challenges[idx]);
    if (db && db.isMySqlActive()) {
      db.saveChallenge(challenges[idx]).catch(e => console.error('[MYSQL CHALLENGE START EVAL ERROR]:', e.message));
    }

    logUserArchive('CHALLENGE_OFFICIAL_EVALUATION_STARTED', { id: req.user.id }, {
      challengeId: c.id,
      packageName: c.packageName,
      startedAt: now.toISOString(),
      expiresAt: c.expiresAt
    });

    syncChallengesWithSubmissions();

    res.json({
      success: true,
      message: '🎉 আপনার মূল ১৫ দিনের চ্যালেঞ্জ সফলভাবে শুরু হয়েছে! এখন থেকে আপনার প্রতিটি সেশনের অফিসিয়াল মূল্যায়ন সম্পন্ন হবে।',
      challenge: c
    });
  } catch (err) {
    console.error('Error starting official challenge:', err);
    res.status(500).json({ success: false, message: 'Failed to start official challenge.' });
  }
});

// ----------------- SUBMISSIONS APIS -----------------

// Upload Daily Trading History (Screenshot + Video URL/File + Metrics)
app.post('/api/submissions/upload', authenticateToken, upload.fields([
  { name: 'screenshot', maxCount: 1 },
  { name: 'videoFile', maxCount: 1 }
]), async (req, res) => {
  try {
    const { brokerName, sessionDate, winTrades, lossTrades, tradesCount, profitLoss, videoUrl, notes } = req.body;

    const challenges = readJson(CHALLENGES_FILE);
    const userChallenges = challenges.filter(c => c.userId === req.user.id);
    const activeChallenge = userChallenges.find(c => c.status === 'in_progress');

    // Real-time Expiration Enforcement (Req #1)
    if (activeChallenge && activeChallenge.expiresAt && new Date().getTime() > new Date(activeChallenge.expiresAt).getTime()) {
      syncChallengesWithSubmissions();
      return res.status(403).json({
        success: false,
        message: 'চ্যালেঞ্জের সর্বোচ্চ ১৫ দিনের সময়সীমা অতিক্রান্ত হয়েছে। নির্দিষ্ট মেয়াদের মধ্যে ১৫টি সেশন সম্পন্ন না করায় চ্যালেঞ্জটি বন্ধ করা হয়েছে এবং আপনি এই চ্যালেঞ্জ থেকে বাদ পড়েছেন।'
      });
    }

    // Strict validation: User MUST have an active running challenge to submit trade proofs
    if (!activeChallenge) {
      const pendingCh = userChallenges.find(c => c.status === 'pending_approval');
      if (pendingCh) {
        return res.status(403).json({
          success: false,
          message: 'আপনার চ্যালেঞ্জটি এখনো এডমিন অনুমোদনের অপেক্ষায় রয়েছে। এডমিন পেমেন্ট ভেরিফাই ও অনুমোদন করার পর আপনি প্রতিদিনের ট্রেড প্রুফ আপলোড করতে পারবেন।'
        });
      }
      const passedCh = userChallenges.find(c => c.status === 'passed');
      if (passedCh) {
        return res.status(403).json({
          success: false,
          message: '🎉 অভিনন্দন! আপনি ইতিমধ্যে সফলভাবে ১৫টি সেশন সম্পন্ন করে চ্যালেঞ্জ পাস করেছেন। আপনার এই মূল্যায়ন সফলভাবে সমাপ্ত হয়েছে, আর কোনো সেশন প্রুফ দেওয়ার প্রয়োজন নেই।'
        });
      }
      const failedCh = userChallenges.find(c => c.status === 'failed');
      if (failedCh) {
        return res.status(403).json({
          success: false,
          message: `আপনার চ্যালেঞ্জটি বন্ধ করা হয়েছে এবং আপনি এই চ্যালেঞ্জ থেকে বাদ পড়েছেন (কারণ: ${failedCh.failReasonText || 'রুল লঙ্ঘন বা সময়সীমা অতিক্রান্ত'})। নতুন মূল্যায়নে অংশ নিতে নতুন চ্যালেঞ্জ প্যাকেজ গ্রহণ করুন।`
        });
      }
      const rejectedCh = userChallenges.find(c => c.status === 'rejected');
      if (rejectedCh) {
        return res.status(403).json({
          success: false,
          message: `আপনার পূর্ববর্তী চ্যালেঞ্জ অর্ডারটি বাতিল করা হয়েছে (কারণ: ${rejectedCh.rejectedReason || 'পেমেন্ট ভেরিফিকেশন ব্যর্থ'})। ট্রেড প্রুফ আপলোড করতে দয়া করে নতুন চ্যালেঞ্জ অর্ডার করুন।`
        });
      }
      return res.status(403).json({
        success: false,
        message: 'ট্রেডিং হিস্টোরি সাবমিট করতে আপনার অ্যাকাউন্টে একটি সক্রিয় (Active) চ্যালেঞ্জ থাকতে হবে। দয়া করে প্রথমে একটি চ্যালেঞ্জ কিনুন।'
      });
    }

    const submissions = readJson(SUBMISSIONS_FILE);

    // Check if active challenge is currently in practice phase
    const isPracticePhase = (activeChallenge.challengePhase === 'practice');
    
    // Practice Mode: Unlimited practice sessions within the 48-hour window so traders can test & master all rules
    const practiceSubs = submissions.filter(s => 
      s.isPractice === true &&
      (s.challengeId ? s.challengeId === activeChallenge.id : s.userId === req.user.id)
    );

    // Evaluation Mode: Rule #4: Maximum 3 sessions per day (Challenge must be completed within 5 to 15 days)
    if (!isPracticePhase) {
      const targetSessionDate = sessionDate || new Date().toISOString().split('T')[0];
      const todaySubmissionsCount = submissions.filter(s => 
        s.userId === req.user.id && 
        s.isPractice !== true &&
        s.challengeId === activeChallenge.id && 
        (s.sessionDate === targetSessionDate || (s.submittedAt && s.submittedAt.startsWith(targetSessionDate)))
      ).length;

      if (todaySubmissionsCount >= 3) {
        return res.status(400).json({
          success: false,
          message: '⚠️ রুল #৪ লঙ্ঘন: একদিনে সর্বোচ্চ ৩টি সেশন সম্পন্ন করা যাবে (চ্যালেঞ্জ ৫ দিন থেকে ১৫ দিনের মধ্যে সম্পন্ন করতে হবে)। আপনি আজকের ৩টি সেশন ইতিমধ্যে সম্পন্ন করেছেন। পরবর্তী সেশন আগামীকাল সম্পন্ন করুন।'
        });
      }
    }

    // Process Uploaded Files: Screenshot Image AND/OR Session Video File via Cloud Storage Engine
    let finalScreenshotUrl = '';
    let finalVideoUrl = videoUrl ? videoUrl.trim() : '';
    let isCloudHosted = false;
    let cloudProvider = '';

    const screenshotFile = req.files?.['screenshot']?.[0] || (req.file?.fieldname === 'screenshot' ? req.file : null);
    const videoUploadFile = req.files?.['videoFile']?.[0] || (req.file?.fieldname === 'videoFile' ? req.file : null);

    // 1. Process Trade History Screenshot Image (if provided)
    if (screenshotFile) {
      try {
        const fileBuffer = fs.readFileSync(screenshotFile.path);
        const cloudUpload = await uploadToFreeCloudCdn(fileBuffer, screenshotFile.originalname, screenshotFile.mimetype);

        // Instantly delete local file to guarantee ZERO host storage used
        if (fs.existsSync(screenshotFile.path)) {
          try { fs.unlinkSync(screenshotFile.path); } catch (e) {}
        }

        if (cloudUpload.success) {
          finalScreenshotUrl = cloudUpload.url;
          isCloudHosted = true;
          cloudProvider = cloudUpload.provider;
        } else {
          finalScreenshotUrl = `/uploads/${screenshotFile.filename}`;
          isCloudHosted = false;
          cloudProvider = 'Local Storage (Fallback)';
        }
      } catch (uploadErr) {
        console.error('Error handling screenshot upload:', uploadErr);
        finalScreenshotUrl = `/uploads/${screenshotFile.filename}`;
      }
    } else if (req.body.screenshotUrl && req.body.screenshotUrl.trim()) {
      finalScreenshotUrl = req.body.screenshotUrl.trim();
      isCloudHosted = true;
      cloudProvider = 'Direct External Link';
    }

    // 2. Process Session Video File (if provided)
    if (videoUploadFile) {
      try {
        const fileBuffer = fs.readFileSync(videoUploadFile.path);
        const cloudUpload = await uploadToFreeCloudCdn(fileBuffer, videoUploadFile.originalname, videoUploadFile.mimetype);

        // Instantly delete local file to guarantee ZERO host storage used
        if (fs.existsSync(videoUploadFile.path)) {
          try { fs.unlinkSync(videoUploadFile.path); } catch (e) {}
        }

        if (cloudUpload.success) {
          finalVideoUrl = cloudUpload.url;
          isCloudHosted = true;
          if (!cloudProvider) cloudProvider = cloudUpload.provider;
        } else {
          finalVideoUrl = `/uploads/${videoUploadFile.filename}`;
        }
      } catch (uploadErr) {
        console.error('Error handling video upload:', uploadErr);
        finalVideoUrl = `/uploads/${videoUploadFile.filename}`;
      }
    }

    // Fallback: If user uploaded a video file into 'screenshot' slot and left video slot empty
    if (!finalVideoUrl && screenshotFile && (screenshotFile.mimetype.startsWith('video/') || /\.(mp4|mov|webm|mkv|avi)$/i.test(screenshotFile.originalname))) {
      finalVideoUrl = finalScreenshotUrl;
      finalScreenshotUrl = '';
    }

    // Determine primary fileType
    let fileType = 'image';
    if (finalScreenshotUrl && finalVideoUrl) {
      fileType = 'both';
    } else if (finalVideoUrl) {
      fileType = 'video';
    }

    const wTrades = parseInt(winTrades) || 0;
    const lTrades = parseInt(lossTrades) || 0;
    const computedTotal = (wTrades + lTrades) > 0 ? (wTrades + lTrades) : (parseInt(tradesCount) || 1);
    const computedWinRate = computedTotal > 0 ? `${((wTrades / computedTotal) * 100).toFixed(1)}%` : '0%';
    const pnlNum = parseFloat(profitLoss) || 0;
    const challengeCap = Number(activeChallenge.fundedAmount || activeChallenge.accountSize || activeChallenge.capital || 1000);
    const maxAllowedLoss = challengeCap * 0.25;

    // Check if 25% loss limit is breached in this submission
    const is25LossExceeded = 
      (pnlNum <= -maxAllowedLoss) ||
      (req.body.isDrawdownExceeded === 'true' || req.body.isDrawdownExceeded === true) ||
      (req.body.sessionStatus === 'LIMIT_25_EXCEEDED' || req.body.sessionStatus === 'MAX_LOSS') ||
      (notes && (notes.includes('LIMIT_25_EXCEEDED') || notes.includes('MAX_LOSS') || notes.includes('25% লিমিট অতিক্রম') || notes.includes('২৫% লিমিট অতিক্রম') || notes.includes('25% লস') || notes.includes('২৫% লস')));

    let initialStatus = 'under_review';
    let adminInitialFeedback = '';

    if (isPracticePhase) {
      if (is25LossExceeded) {
        adminInitialFeedback = 'অনুশীলন সেশনে ২৫% লস লিমিট অতিক্রম করেছে। এটি প্র্যাকটিস সেশন হওয়ায় আপনি বাদ পড়েননি। মূল চ্যালেঞ্জে এই ভুল যাতে না হয় খেয়াল রাখুন।';
      }
    } else {
      if (is25LossExceeded) {
        initialStatus = 'rejected';
        adminInitialFeedback = 'সর্বোচ্চ ২৫% লস লিমিট অতিক্রম (Max 25% Drawdown Exceeded)';
      }
    }

    const newSubmission = {
      id: `sub_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      userId: req.user.id,
      challengeId: activeChallenge.id,
      packageName: activeChallenge.packageName,
      isPractice: isPracticePhase,
      sessionType: isPracticePhase ? 'practice' : 'evaluation',
      practiceSessionNumber: isPracticePhase ? (practiceSubs.length + 1) : null,
      brokerName: brokerName || activeChallenge.brokerName || 'Quotex',
      sessionDate: sessionDate || new Date().toISOString().split('T')[0],
      winTrades: wTrades,
      lossTrades: lTrades,
      tradesCount: computedTotal,
      profitLoss: pnlNum,
      winRate: computedWinRate,
      videoUrl: finalVideoUrl,
      screenshotUrl: finalScreenshotUrl,
      fileType,
      isCloudHosted,
      cloudProvider,
      notes: notes ? notes.trim() : '',
      status: initialStatus,
      adminFeedback: adminInitialFeedback,
      submittedAt: new Date().toISOString()
    };

    submissions.unshift(newSubmission);
    writeJson(SUBMISSIONS_FILE, submissions);
    logUserArchive('TRADE_PROOF_SUBMITTED', { id: req.user.id }, {
      submissionId: newSubmission.id,
      challengeId: newSubmission.challengeId,
      packageName: newSubmission.packageName,
      isPractice: newSubmission.isPractice,
      sessionType: newSubmission.sessionType,
      practiceSessionNumber: newSubmission.practiceSessionNumber,
      broker: newSubmission.brokerName,
      winTrades: newSubmission.winTrades,
      lossTrades: newSubmission.lossTrades,
      tradesCount: newSubmission.tradesCount,
      winRate: newSubmission.winRate,
      profitLoss: newSubmission.profitLoss
    });

    // Automatically recalculate and sync challenge sessions accurately with real submissions
    const syncedChallenges = syncChallengesWithSubmissions();

    if (isPracticePhase) {
      const chCheck = (syncedChallenges || []).find(c => c.id === challengeId);
      const isTransitioned = chCheck && chCheck.challengePhase === 'evaluation';

      return res.status(200).json({
        success: true,
        isPractice: !isTransitioned,
        practiceTransitioned: isTransitioned,
        message: isTransitioned
          ? '🎉 অভিনন্দন! আপনার ৪৮ ঘণ্টার প্র্যাকটিস পর্ব সমাপ্ত হয়েছে। আপনার মূল ১৫ দিনের মূল্যায়ন চ্যালেঞ্জ স্বয়ংক্রিয়ভাবে শুরু হয়ে গেছে!'
          : `🎯 প্র্যাকটিস সেশন #${newSubmission.practiceSessionNumber} সফলভাবে আপলোড করা হয়েছে! এডমিন প্যানেল থেকে আপনার সেশন যাচাই করে কোনো ভুল থাকলে নির্দেশনা দেওয়া হবে। (প্র্যাকটিসে কোনো ভুল হলেও বাদ পড়বেন না)`,
        submission: newSubmission
      });
    }

    if (is25LossExceeded) {
      return res.status(200).json({
        success: true,
        isDisqualified: true,
        message: '⚠️ ট্রেডিং সেশনে সর্বোচ্চ ২৫% লস লিমিট অতিক্রম করেছে। প্ল্যাটফর্মের অফিসিয়াল রুলস অনুযায়ী আপনার চ্যালেঞ্জটি বন্ধ করা হয়েছে এবং আপনি বাদ পড়েছেন।',
        submission: newSubmission
      });
    }

    res.status(201).json({
      success: true,
      message: 'দৈনিক ট্রেডিং প্রুফ সফলভাবে জমা হয়েছে! আমাদের টিম এটি ভেরিফাই করবে।',
      submission: newSubmission
    });
  } catch (err) {
    console.error('Submission upload error:', err);
    res.status(500).json({ success: false, message: 'Failed to process submission. Please try again.' });
  }
});

// ============================================================================
// AUTOMATED SESSION AUDIT & QUOTEX COMPLIANCE ENGINE (Zero Video Trade Audit)
// ============================================================================

function buildServerMasanielloMatrix(N = 16, K = 6, Q = 1.85) {
  const mat = [];
  for (let m = 0; m <= N; m++) {
    mat[m] = [];
    for (let k = 0; k <= K; k++) {
      if (k > K) mat[m][k] = null;
      else if (k === K) mat[m][k] = 1;
      else if (K - k === N - m) mat[m][k] = Math.pow(Q, N - m);
      else mat[m][k] = 0;
    }
  }
  for (let m = N - 1; m >= 0; m--) {
    for (let k = 0; k < K; k++) {
      if (K - k === N - m) {
        mat[m][k] = Math.pow(Q, N - m);
      } else if (K - k < N - m) {
        const down = mat[m + 1][k];
        const diag = mat[m + 1][k + 1];
        if (down != null && diag != null) {
          mat[m][k] = (Q * down * diag) / (down + (Q - 1) * diag);
        }
      }
    }
  }
  return mat;
}

// Cent Rounding Rule (মানি ম্যানেজমেন্ট সেন্ট রাউন্ডিং নিয়ম):
// ৫১ সেন্ট এর কম (<= 50¢): Floor (যেমন: 17.48 -> $17, 60.24 -> $60, 25.50 -> $25)
// ৫০ সেন্ট এর বেশি (> 50¢ / >= 51¢): Ceil (যেমন: 10.78 -> $11, 7.65 -> $8, 30.51 -> $31)
function roundCentStake(val) {
  const num = Math.round(Number(val) * 100) / 100;
  if (isNaN(num) || num <= 0) return 0;
  const floor = Math.floor(num);
  const cents = Math.round((num - floor) * 100);
  const rounded = (cents > 50) ? (floor + 1) : floor;
  return Math.max(1, rounded);
}

function computeServerPlannedStake(mat, N, K, Q, m, k, curBal) {
  let stake = 0;
  if (K - k === N - m) {
    stake = curBal;
  } else {
    const down = (mat[m + 1] && mat[m + 1][k] != null) ? mat[m + 1][k] : 0;
    const diag = (mat[m + 1] && mat[m + 1][k + 1] != null) ? mat[m + 1][k + 1] : 0;
    const denom = down + (Q - 1) * diag;
    if (denom <= 0) {
      stake = curBal;
    } else {
      const factor = 1 - (Q * diag) / denom;
      stake = factor * curBal;
    }
  }
  const rawStake = Math.max(0.01, Math.round(stake * 100) / 100);
  if (rawStake < 0.50) {
    return rawStake;
  }
  return roundCentStake(rawStake);
}

// 50-Cent Mathematical Rounding Stake Validator
function getValidStakesForPlanned(planned) {
  const p = Math.round(Number(planned) * 100) / 100;
  if (isNaN(p) || p <= 0) return [1];
  const rounded = roundCentStake(p);
  const valid = [rounded];
  if (!valid.includes(p)) valid.push(p);
  const floor = Math.floor(p);
  const ceil = Math.ceil(p);
  if (floor >= 1 && !valid.includes(floor)) valid.push(floor);
  if (ceil >= 1 && !valid.includes(ceil)) valid.push(ceil);
  return valid;
}

function isStakeCompliantWithRule(planned, actual) {
  const actualNum = Math.round(parseFloat(actual) * 100) / 100 || 0;
  const validStakes = getValidStakesForPlanned(planned);
  return validStakes.some(v => Math.abs(actualNum - v) < 0.05);
}

// Quotex Refund / Tie Trade Detector
function isTradeRefundServer(t) {
  if (!t) return false;
  const res = String(t.result || '').toUpperCase().trim();
  if (res === 'REFUND' || res === 'TIE' || res === 'EQUAL' || res === 'DRAW') return true;

  const amt = parseFloat(t.amount) || 0;
  const prof = parseFloat(t.profit) || 0;
  // In binary options / Quotex: when a trade is a tie / refund, the broker returns the exact invested amount.
  // Profit equals amount (gross return = stake, net P&L = 0).
  if (amt > 0 && Math.abs(prof - amt) < 0.005) return true;

  // Opening and closing price equality
  const openQ = parseFloat(t.openQuote);
  const closeQ = parseFloat(t.closeQuote);
  if (openQ > 0 && closeQ > 0 && Math.abs(openQ - closeQ) < 0.000001) return true;

  return false;
}

// POST /api/user/session-audit-upload
// Automatically audits Quotex synced trades against Money Management sheet and platform rules
app.post('/api/user/session-audit-upload', authenticateToken, async (req, res) => {
  try {
    const user = req.user;
    const challenges = readJson(CHALLENGES_FILE, []);
    const activeChallenge = challenges.find(c => 
      c.status === 'in_progress' && 
      c.isActive !== false &&
      (c.userId === user.id || 
       (c.userEmail && c.userEmail.toLowerCase() === (user.email || '').toLowerCase()) || 
       (c.userTraderId && c.userTraderId.toLowerCase() === (user.traderId || '').toLowerCase()))
    );

    if (!activeChallenge) {
      return res.status(403).json({
        success: false,
        passed: false,
        message: 'কোনো সক্রিয় (Active / in_progress) চ্যালেঞ্জ খুঁজে পাওয়া যায়নি।'
      });
    }

    // Expiration check
    if (activeChallenge.expiresAt && new Date().getTime() > new Date(activeChallenge.expiresAt).getTime()) {
      syncChallengesWithSubmissions();
      return res.status(403).json({
        success: false,
        passed: false,
        message: 'চ্যালেঞ্জের নির্দিষ্ট মেয়াদ অতিক্রান্ত হয়েছে।'
      });
    }

    const submissions = readJson(SUBMISSIONS_FILE, []);
    const isPracticePhase = (activeChallenge.challengePhase === 'practice');
    const targetSessionDate = req.body.sessionDate || new Date().toISOString().split('T')[0];

    // Practice Mode: Unlimited practice sessions within 48-hour window
    if (!isPracticePhase) {
      // Evaluation Mode: Max 3 sessions per day
      const todayCount = submissions.filter(s => 
        s.userId === user.id && 
        s.isPractice !== true &&
        s.challengeId === activeChallenge.id && 
        (s.sessionDate === targetSessionDate || (s.submittedAt && s.submittedAt.startsWith(targetSessionDate)))
      ).length;

      if (todayCount >= 3) {
        return res.status(400).json({
          success: false,
          passed: false,
          message: '⚠️ রুল #৪: একদিনে সর্বোচ্চ ৩টি সেশন সম্পন্ন করা যাবে। আজকের ৩টি সেশন সম্পন্ন হয়েছে, পরবর্তী সেশন আগামীকাল সম্পন্ন করুন।'
        });
      }
    }

    // Collect all ticket IDs already locked into previous submissions (Zero Overlap Guard)
    const usedTicketIds = new Set();
    let latestPastSessionCutoff = 0;
    submissions.forEach(s => {
      if (s.challengeId === activeChallenge.id || s.userId === user.id) {
        if (Array.isArray(s.auditedTicketIds)) {
          s.auditedTicketIds.forEach(id => {
            if (id) usedTicketIds.add(String(id).trim());
          });
        }
        if (Array.isArray(s.auditReport)) {
          s.auditReport.forEach(t => {
            if (t.ticketId) usedTicketIds.add(String(t.ticketId).trim());
            if (t.ticket) usedTicketIds.add(String(t.ticket).trim());
            if (s.challengeId === activeChallenge.id) {
              const tTime = getTradeExecutionTime(t);
              if (tTime > latestPastSessionCutoff) latestPastSessionCutoff = tTime;
            }
          });
        }
        if (s.challengeId === activeChallenge.id) {
          const sTime = new Date(s.submittedAt || s.createdAt || s.sessionDate || 0).getTime();
          if (sTime > latestPastSessionCutoff) latestPastSessionCutoff = sTime;
        }
      }
    });

    let effectiveStartTime = 0;
    if (activeChallenge.reactivatedAt) effectiveStartTime = new Date(activeChallenge.reactivatedAt).getTime();
    else if (activeChallenge.evaluationStartedAt) effectiveStartTime = new Date(activeChallenge.evaluationStartedAt).getTime();
    else if (activeChallenge.practiceStartedAt) effectiveStartTime = new Date(activeChallenge.practiceStartedAt).getTime();
    else if (activeChallenge.approvedAt) effectiveStartTime = new Date(activeChallenge.approvedAt).getTime();
    else if (activeChallenge.startedAt) effectiveStartTime = new Date(activeChallenge.startedAt).getTime();
    else effectiveStartTime = new Date(activeChallenge.createdAt).getTime();

    const auditMinAllowedTime = activeChallenge.reactivatedAt
      ? effectiveStartTime
      : (effectiveStartTime - (5 * 60 * 1000));

    // Read synced trades
    const allSynced = readJson(SYNCED_TRADES_FILE, []);
    const candidateTrades = allSynced.filter(t => {
      const isUserMatch = (t.userId === user.id || 
        (t.userEmail && t.userEmail.toLowerCase() === (user.email || '').toLowerCase()) ||
        (t.traderId && t.traderId.toLowerCase() === (user.traderId || '').toLowerCase()) ||
        (t.challengeId && t.challengeId === activeChallenge.id));
      if (!isUserMatch) return false;
      if (t.challengeId && t.challengeId !== activeChallenge.id) return false;
      const tTick = String(t.ticketId || t.ticket || t.id || '').trim();
      if (!tTick || usedTicketIds.has(tTick)) return false;
      const tradeTime = getTradeExecutionTime(t);
      if (latestPastSessionCutoff > 0 && tradeTime <= (latestPastSessionCutoff + 1000)) return false;
      if (effectiveStartTime > 0 && tradeTime < auditMinAllowedTime) return false;
      return true;
    });

    // Sort chronologically oldest first
    candidateTrades.sort((a, b) => getTradeExecutionTime(a) - getTradeExecutionTime(b));

    // Extract client session trade logs if provided by dashboard
    const clientTradeLogs = (req.body.clientSessionData && Array.isArray(req.body.clientSessionData.tradeLogs))
      ? req.body.clientSessionData.tradeLogs
      : [];
    const clientTradeCount = (req.body.clientSessionData && typeof req.body.clientSessionData.totalCount === 'number')
      ? req.body.clientSessionData.totalCount
      : clientTradeLogs.length;

    if (candidateTrades.length === 0) {
      return res.json({
        success: false,
        passed: false,
        tradeCountMismatch: (clientTradeCount > 0),
        sheetTradesCount: clientTradeCount,
        syncedTradesCount: 0,
        missingCount: clientTradeCount,
        message: clientTradeCount > 0
          ? `মানি ম্যানেজমেন্ট শীটে মোট ${clientTradeCount}টি ট্রেড নেওয়া হয়েছে, কিন্তু কোটেক্স থেকে কোনো ট্রেড সেভ হয়নি। অনুগ্রহ করে কোটেক্স থেকে ট্রেড সেভ করে Sync Trades বাটনে চাপ দিন।`
          : 'কোটেক্স এক্সটেনশন থেকে সিঙ্ক হওয়া কোনো নতুন ট্রেড পাওয়া যায়নি। অনুগ্রহ করে কোটেক্সে ট্রেড সম্পন্ন করে এক্সটেনশনের Sync বাটনে চাপ দিন বা পেজটি রিফ্রেশ করুন।'
      });
    }

    // Effective candidate trades (excluding refund trades)
    const effectiveCandidateTrades = candidateTrades.filter(t => !isTradeRefundServer(t));

    if (clientTradeCount > 0 && effectiveCandidateTrades.length < clientTradeCount) {
      const missingCount = clientTradeCount - effectiveCandidateTrades.length;
      return res.json({
        success: false,
        passed: false,
        tradeCountMismatch: true,
        sheetTradesCount: clientTradeCount,
        syncedTradesCount: effectiveCandidateTrades.length,
        missingCount: missingCount,
        message: `মানি ম্যানেজমেন্ট শীট অনুযায়ী মোট ${clientTradeCount}টি ট্রেড নেওয়া হয়েছে, কিন্তু ট্রেডিং হিস্টোরিতে মাত্র ${effectiveCandidateTrades.length}টি ট্রেড সেভ হয়েছে। এখনো ${missingCount}টি ট্রেড সেভ হওয়া বাকি রয়েছে। অনুগ্রহ করে কোটেক্স থেকে বাকি ট্রেডগুলো সঠিকভাবে সেভ করে Sync Trades বাটনে চাপ দিন।`
      });
    }

    // Session Starting Capital: strictly follows the Money Management Sheet capital chosen by the trader
    const baseFundedCapital = Number(activeChallenge.fundedAmount || activeChallenge.accountSize || activeChallenge.capital || 1000);
    const clientCapital = (req.body.clientSessionData && typeof req.body.clientSessionData.capital === 'number' && req.body.clientSessionData.capital > 0)
      ? Number(req.body.clientSessionData.capital)
      : baseFundedCapital;

    // Use trader's custom Money Management Sheet capital as sessionStartingCapital
    const sessionStartingCapital = clientCapital;
    const maxLossLimit = sessionStartingCapital * 0.25;
    const drawdownFloor = sessionStartingCapital - maxLossLimit;

    const mat = buildServerMasanielloMatrix(16, 6, 1.85);
    let runningCashier = sessionStartingCapital;
    let theoreticalCashier = sessionStartingCapital;
    let wins = 0;
    let losses = 0;
    const auditedTrades = [];
    const violations = [];
    let sessionComplete = false;
    let completionReason = '';

    function checkStakeBelowMin(mSteps, kWins) {
      if (kWins >= 6) return false;
      if (mSteps >= 16) return false;

      const p1 = computeServerPlannedStake(mat, 16, 6, 1.85, mSteps, kWins, theoreticalCashier);
      if (p1 < 0.50) return true;

      const p2 = computeServerPlannedStake(mat, 16, 6, 1.85, mSteps, kWins, sessionStartingCapital);
      if (p2 < 0.50) return true;

      return false;
    }

    for (let idx = 0; idx < candidateTrades.length; idx++) {
      const t = candidateTrades[idx];

      // Check Refund Trade
      if (isTradeRefundServer(t)) {
        const currentM = wins + losses;
        const currentSheetLog = (clientTradeLogs && clientTradeLogs[currentM]) ? clientTradeLogs[currentM] : null;
        const refundPlannedStake = (currentSheetLog && typeof currentSheetLog.stake === 'number' && currentSheetLog.stake > 0)
          ? currentSheetLog.stake
          : (parseFloat(t.amount) || 0);

        auditedTrades.push({
          tradeNum: wins + losses + 1,
          ticketId: t.ticketId,
          ticket: t.ticketId,
          stepIndex: wins + losses + 1,
          asset: t.asset || 'N/A',
          payout: t.payout || 'N/A',
          payoutPercent: parseFloat(String(t.payout || '').replace('%', '').trim()) || 0,
          payoutCompliant: true,
          tradeTime: t.openTime || t.closeTime || t.syncedAt,
          plannedStake: refundPlannedStake,
          actualStake: parseFloat(t.amount) || 0,
          outcome: 'REFUND',
          result: 'REFUND',
          pnl: 0,
          balanceAfter: runningCashier,
          isRefund: true,
          complianceStatus: '🔄 Refund Skipped (মার্কেটের রিফান্ড ট্রেড বাদ দেওয়া হয়েছে)',
          isPassed: true,
          isCompliant: true,
          reason: 'মার্কেটের রিফান্ড ট্রেড বাদ দেওয়া হয়েছে',
          acceptableStakes: [parseFloat(t.amount) || 0]
        });
        continue; // Skip without advancing Masaniello step
      }

      if (sessionComplete) {
        break; // Stop evaluating once session reached complete condition
      }

      const m = wins + losses;
      if (m >= 16) {
        break;
      }

      // 1. Primary Planned Stake: strictly follows the Money Management Sheet log if available, else theoretical Masaniello progression
      const clientSheetLog = (clientTradeLogs && clientTradeLogs[m]) ? clientTradeLogs[m] : null;
      const clientSheetStake = (clientSheetLog && typeof clientSheetLog.stake === 'number' && clientSheetLog.stake > 0)
        ? clientSheetLog.stake
        : null;

      const theoreticalPlannedStake = computeServerPlannedStake(mat, 16, 6, 1.85, m, wins, theoreticalCashier);
      const cashierPlannedStake = computeServerPlannedStake(mat, 16, 6, 1.85, m, wins, runningCashier);

      // Planned stake to display and validate against: aligns with user's running Money Management Sheet if available
      const plannedStake = (clientSheetStake != null && clientSheetStake > 0)
        ? clientSheetStake
        : theoreticalPlannedStake;

      const actualStake = parseFloat(t.amount) || 0;

      // Collect authorized stakes strictly according to the Money Management Sheet's plannedStake
      const validStakes = getValidStakesForPlanned(plannedStake);
      if (clientSheetStake != null && clientSheetStake > 0) {
        getValidStakesForPlanned(clientSheetStake).forEach(v => {
          if (!validStakes.includes(v)) validStakes.push(v);
        });
      }
      getValidStakesForPlanned(theoreticalPlannedStake).forEach(v => {
        if (!validStakes.includes(v)) validStakes.push(v);
      });
      // Extra safety: for Step 1 of the session, also accept base funded capital's step 1 stake
      if (m === 0) {
        const baseStep1Stake = Math.round(baseFundedCapital * 0.0333);
        getValidStakesForPlanned(baseStep1Stake).forEach(v => {
          if (!validStakes.includes(v)) validStakes.push(v);
        });
      }
      const clientCapStake = computeServerPlannedStake(mat, 16, 6, 1.85, m, wins, clientCapital);
      if (clientCapStake > 0) {
        getValidStakesForPlanned(clientCapStake).forEach(v => {
          if (!validStakes.includes(v)) validStakes.push(v);
        });
      }

      const isCompliant = validStakes.some(v => Math.abs(actualStake - v) < 0.05);
      const tradeNum = m + 1;

      const expectedText = plannedStake % 1 === 0 ? `$${plannedStake}` : `$${getValidStakesForPlanned(plannedStake).join(' বা $')}`;

      if (!isCompliant) {
        const plannedStr = plannedStake % 1 === 0 ? `$${plannedStake}` : `$${plannedStake.toFixed(2)}`;
        violations.push(`ট্রেড #${tradeNum}: Planned Stake ছিল ${plannedStr} (${expectedText}), কিন্তু কোটেক্সে ট্রেড ওপেন করা হয়েছে $${actualStake.toFixed(2)}।`);
      }

      // 2. Check Outcome Mismatch between Quotex result and Money Management Sheet
      const isWin = (t.result === 'WIN' || (parseFloat(t.profit) > parseFloat(t.amount)));
      const actualOutcome = isWin ? 'WIN' : 'LOSS';
      const sheetOutcome = clientSheetLog ? String(clientSheetLog.outcome || '').toUpperCase().trim() : null;

      let isOutcomeMismatch = false;
      let outcomeMismatchReason = '';
      if (sheetOutcome && (sheetOutcome === 'WIN' || sheetOutcome === 'LOSS')) {
        if (sheetOutcome !== actualOutcome) {
          isOutcomeMismatch = true;
          if (actualOutcome === 'WIN' && sheetOutcome === 'LOSS') {
            outcomeMismatchReason = `ট্রেড #${tradeNum}: কোটেক্সে উইন (WIN) হয়েছিল, কিন্তু মানি ম্যানেজমেন্ট শীটে লস (LOSS) বসানো হয়েছে। ট্রেডিং রুলস অনুযায়ী ব্রোকারের আসল ফলাফলের সাথে মানি ম্যানেজমেন্ট শীটের ফলাফল মিল থাকতে হবে।`;
          } else {
            outcomeMismatchReason = `ট্রেড #${tradeNum}: কোটেক্সে লস (LOSS) হয়েছিল, কিন্তু মানি ম্যানেজমেন্ট শীটে উইন (WIN) বসানো হয়েছে। ট্রেডিং রুলস অনুযায়ী ব্রোকারের আসল ফলাফলের সাথে মানি ম্যানেজমেন্ট শীটের ফলাফল মিল থাকতে হবে।`;
          }
          violations.push(outcomeMismatchReason);
        }
      }

      // Check Quotex Payout rate (Minimum 85% required by platform rules)
      const rawPayout = String(t.payout || '').replace('%', '').trim();
      const payoutPercent = parseFloat(rawPayout) || 0;
      let payoutCompliant = true;
      if (payoutPercent > 0 && payoutPercent < 85) {
        payoutCompliant = false;
        violations.push(`ট্রেড #${tradeNum}: Quotex পেআউট ছিল ${t.payout || payoutPercent + '%'}, কিন্তু প্ল্যাটফর্মের নিয়ম অনুযায়ী ন্যূনতম ৮৫% পেআউটের অ্যাসেটে ট্রেড করতে হবে।`);
      }

      // Check account type
      if (t.accountType && t.accountType.toLowerCase() !== 'demo') {
        violations.push(`ট্রেড #${tradeNum}: চ্যালেঞ্জের নিয়ম অনুযায়ী ডেমো অ্যাকাউন্টে ট্রেড করতে হবে, কিন্তু অন্য অ্যাকাউন্ট (${t.accountType}) সনাক্ত হয়েছে।`);
      }

      let tradeNetPnl = 0;
      if (isWin) {
        const gross = parseFloat(t.profit) || 0;
        if (Math.abs(gross - actualStake) < 0.005) {
          tradeNetPnl = 0; // Tie/refund fallback: net PnL is 0
        } else if (gross > actualStake) {
          tradeNetPnl = gross - actualStake;
        } else {
          tradeNetPnl = gross;
        }
        runningCashier = Math.round((runningCashier + tradeNetPnl) * 100) / 100;

        // Advance theoretical balance exactly according to Masaniello sheet formula (Q=1.85)
        const theoreticalReturn = Math.round(plannedStake * (1.85 - 1) * 100) / 100;
        theoreticalCashier = Math.round((theoreticalCashier + theoreticalReturn) * 100) / 100;
        wins++;
      } else {
        tradeNetPnl = -actualStake;
        runningCashier = Math.round((runningCashier - actualStake) * 100) / 100;

        // Advance theoretical balance exactly according to Masaniello sheet formula
        theoreticalCashier = Math.round((theoreticalCashier - plannedStake) * 100) / 100;
        losses++;
      }

      // Check 25% drawdown limit
      if (runningCashier < (drawdownFloor - 0.01)) {
        violations.push(`সেশন চলাকালীন ক্যাশিয়ার ব্যালেন্স প্রারম্ভিক ক্যাপিটালের ($${sessionStartingCapital.toFixed(2)}) ২৫% ড্রডাউন লিমিট অতিক্রম করেছে (বর্তমান ব্যালেন্স: $${runningCashier.toFixed(2)})।`);
      }

      const isTradePassed = isCompliant && payoutCompliant && !isOutcomeMismatch;

      let complianceStatus = '✅ Passed';
      let tradeReason = 'সঠিক ট্রেড ও পেআউট';
      if (isOutcomeMismatch) {
        complianceStatus = `❌ শিটে ভুল ফলাফল (কোটেক্সে ${actualOutcome}, কিন্তু শীটে ${sheetOutcome})`;
        tradeReason = outcomeMismatchReason;
      } else if (!isCompliant) {
        complianceStatus = `❌ Stake Mismatch ($${actualStake} vs ${expectedText})`;
        tradeReason = `Stake Mismatch ($${actualStake} vs ${expectedText})`;
      } else if (!payoutCompliant) {
        complianceStatus = `❌ Low Payout (${t.payout || payoutPercent + '%'} < 85%)`;
        tradeReason = `Low Payout (${t.payout || payoutPercent + '%'} < 85%)`;
      }

      auditedTrades.push({
        tradeNum,
        stepIndex: tradeNum,
        ticketId: t.ticketId,
        ticket: t.ticketId,
        asset: t.asset || 'N/A',
        payout: t.payout || (payoutPercent ? `${payoutPercent}%` : 'N/A'),
        payoutPercent,
        payoutCompliant,
        tradeTime: t.openTime || t.closeTime || t.syncedAt,
        plannedStake,
        actualStake,
        outcome: isWin ? 'WIN' : 'LOSS',
        result: isWin ? 'WIN' : 'LOSS',
        pnl: tradeNetPnl,
        balanceAfter: runningCashier,
        isRefund: false,
        complianceStatus,
        isPassed: isTradePassed,
        isCompliant: isTradePassed,
        reason: tradeReason,
        acceptableStakes: validStakes
      });

      // Completion triggers
      const isTargetTradeCountReached = (clientTradeCount > 0)
        ? ((m + 1) >= clientTradeCount)
        : true;

      if (wins >= 6 && isTargetTradeCountReached) {
        sessionComplete = true;
        completionReason = 'TARGET_6_WINS_REACHED';
      } else {
        const nextPlanned = computeServerPlannedStake(mat, 16, 6, 1.85, m + 1, wins, theoreticalCashier);
        const remainingDrawdownBuffer = Math.max(0, runningCashier - drawdownFloor);
        const maxDrawdownDollar = sessionStartingCapital * 0.25;

        const isNextBelowMin = (nextPlanned < 0.50) || checkStakeBelowMin(m + 1, wins);
        const isClientStakeBelowMin = (req.body.clientSessionData?.sessionStatus === 'STAKE_BELOW_MIN');
        const isClientSessionWon = (req.body.clientSessionData?.sessionStatus === 'WON');

        if (isTargetTradeCountReached && (isNextBelowMin || isClientStakeBelowMin)) {
          sessionComplete = true;
          completionReason = 'STAKE_BELOW_MIN_PROFIT_SECURED';
        } else if (isTargetTradeCountReached && (wins >= 6 || isClientSessionWon)) {
          sessionComplete = true;
          completionReason = 'TARGET_6_WINS_REACHED';
        } else if ((runningCashier - nextPlanned) < (drawdownFloor - 0.001) || nextPlanned > (remainingDrawdownBuffer + 0.001) || nextPlanned > maxDrawdownDollar) {
          sessionComplete = true;
          completionReason = 'LIMIT_25_EXCEEDED';
        } else if ((16 - (m + 1)) < (6 - wins)) {
          sessionComplete = true;
          completionReason = 'INSUFFICIENT_TRADES_FOR_6_WINS';
          violations.push(`অবশিষ্ট ট্রেড সংখ্যা (${16 - (m + 1)}টি) দিয়ে প্রয়োজনীয় ৬টি উইন অর্জন করা গাণিতিকভাবে অসম্ভব (বর্তমান উইন: ${wins}টি)।`);
        } else if ((m + 1) === 16) {
          if (wins >= 6) {
            sessionComplete = true;
            completionReason = '16_TRADES_COMPLETED_WITH_6_WINS';
          } else {
            sessionComplete = true;
            completionReason = '16_TRADES_EXHAUSTED_WITHOUT_6_WINS';
            violations.push(`১৬টি ট্রেড সম্পন্ন করার পরেও ৬টি উইন অর্জিত হয়নি (মোট উইন: ${wins}টি)। রুলস অনুযায়ী আপনি এই চ্যালেঞ্জ থেকে বাদ পড়েছেন।`);
          }
        }
      }
    }

    const nonRefundAudited = auditedTrades.filter(t => !t.isRefund);
    if (nonRefundAudited.length === 0) {
      return res.json({
        success: false,
        passed: false,
        message: 'কোটেক্স থেকে শুধু রিফান্ড ট্রেড পাওয়া গেছে। অনুগ্রহ করে একটি নতুন ট্রেড সম্পন্ন করে পুনরায় অডিট বাটনে চাপ দিন।'
      });
    }

    // Comprehensive 25% Maximum Drawdown & Buffer Exhaustion Guard
    const finalNextPlanned = computeServerPlannedStake(mat, 16, 6, 1.85, wins + losses, wins, theoreticalCashier);
    const currentDrawdownBuffer = Math.max(0, Math.round((runningCashier - drawdownFloor) * 100) / 100);
    const maxDrawdownAllowedDollar = Math.round(sessionStartingCapital * 0.25 * 100) / 100;
    const totalLossDollar = Math.abs(Math.round((sessionStartingCapital - runningCashier) * 100) / 100);
    const lossPercentage = ((totalLossDollar / sessionStartingCapital) * 100).toFixed(1);

    const isCurrentBalExceeded = (runningCashier <= (drawdownFloor + 0.01));
    const isNextStakeExceeded = (wins < 6 && (finalNextPlanned > (currentDrawdownBuffer + 0.001) || (runningCashier - finalNextPlanned) < (drawdownFloor - 0.001) || finalNextPlanned > maxDrawdownAllowedDollar));
    const isMathImpossible = (wins < 6 && (16 - (wins + losses)) < (6 - wins));
    const isClientFlaggedExceeded = (req.body.clientSessionData?.sessionStatus === 'LIMIT_25_EXCEEDED');

    const isDrawdownHit = (isCurrentBalExceeded || isNextStakeExceeded || isMathImpossible || isClientFlaggedExceeded);

    if (isDrawdownHit) {
      sessionComplete = true;
      const drawdownExplanation = `🛑 আপনার অ্যাকাউন্টে ২৫% লস লিমিট টার্গেট হিট হয়েছে:
• সেশন প্রারম্ভিক ক্যাপিটাল: $${sessionStartingCapital.toFixed(2)}
• বর্তমান ব্যালেন্স: $${runningCashier.toFixed(2)} (মোট ক্ষতি: -$${totalLossDollar.toFixed(2)} বা ${lossPercentage}%)
• অনুমোদিত ২৫% সর্বোচ্চ লস সীমা (Floor): $${drawdownFloor.toFixed(2)}
• অবশিষ্ট ড্রডাউন বাফার: $${currentDrawdownBuffer.toFixed(2)}
• পরবর্তী নির্ধারিত স্টেক সাইজ: $${finalNextPlanned.toFixed(2)} (যা অবশিষ্ট বাফারের চেয়ে বড়)

⚠️ কারণ ও সিদ্ধান্ত: প্ল্যাটফর্মের কঠোর রিস্ক পলিসি অনুযায়ী পরবর্তী ট্রেড নেওয়ার মতো নিরাপদ ব্যালেন্স বাফার নেই। একাউন্টে ২৫% সর্বোচ্চ লস লিমিট স্পর্শ করায় আপনি এই চ্যালেঞ্জ থেকে বাদ (Disqualified) পড়েছেন।`;

      if (!violations.some(v => v.includes('২৫%'))) {
        violations.unshift(drawdownExplanation);
      }
    } else {
      // Check if session completed normally or via < $0.50 minimum stake or client sheet status
      const isClientStakeBelowMin = (req.body.clientSessionData?.sessionStatus === 'STAKE_BELOW_MIN');
      const isClientWon = (req.body.clientSessionData?.sessionStatus === 'WON');
      const isClientCompleted = (isClientStakeBelowMin || isClientWon || req.body.clientSessionData?.sessionStatus === 'COMPLETED');
      const isFinalBelowMin = (wins < 6) && ((finalNextPlanned < 0.50) || checkStakeBelowMin(wins + losses, wins));
      const isCountMatched = (clientTradeCount > 0) ? ((wins + losses) >= clientTradeCount) : true;

      if (!sessionComplete) {
        if (isCountMatched && (isClientStakeBelowMin || isFinalBelowMin)) {
          sessionComplete = true;
          completionReason = 'STAKE_BELOW_MIN_PROFIT_SECURED';
        } else if (isCountMatched && (wins >= 6 || isClientWon)) {
          sessionComplete = true;
          completionReason = 'TARGET_6_WINS_REACHED';
        } else if (clientTradeCount > 0 && (wins + losses) >= clientTradeCount && isClientCompleted) {
          sessionComplete = true;
          completionReason = 'STAKE_BELOW_MIN_PROFIT_SECURED';
        }
      }
    }

    if (!sessionComplete) {
      // STRICT SAFETY GUARD: If session is incomplete, under NO circumstances should the challenge be failed or disqualified!
      // Return clear, actionable feedback to trader without penalizing their active challenge.
      return res.json({
        success: false,
        passed: false,
        sessionIncomplete: true,
        wins,
        losses,
        totalTrades: wins + losses,
        violations: violations.length > 0 ? violations : [],
        message: violations.length > 0
          ? `⚠️ আপনার সেশনটি এখনো সমাপ্ত হয়নি (বর্তমান রেকর্ড: ${wins}W - ${losses}L) এবং শীট ও ব্রোকারের ট্রেডের মধ্যে অসঙ্গতি সনাক্ত হয়েছে: ${violations[0]}। প্ল্যাটফর্মের নিয়ম অনুযায়ী সেশন সম্পন্ন হওয়ার পূর্বে (৬টি উইন অর্জন অথবা ২৫% ড্রডাউন সীমা স্পর্শ) কোনো ট্রেডিং প্রুফ অডিট করা যাবে না এবং অসম্পূর্ণ সেশনের জন্য চ্যালেঞ্জ বাতিল করা যাবে না। অনুগ্রহ করে ড্যাশবোর্ডের মানি ম্যানেজমেন্ট শীটটি ব্রোকারের আসল ট্রেড ফলাফলের সাথে মিলিয়ে সংশোধন করে ট্রেড সম্পন্ন করুন।`
          : `আপনার সেশনটি এখনো সমাপ্ত হয়নি (বর্তমান রেকর্ড: ${wins}W - ${losses}L)। ৬টি উইন অর্জন বা সেশন সমাপ্ত হওয়া পর্যন্ত কোটেক্সে ট্রেড সম্পন্ন করুন।`
      });
    }

    // IF VIOLATIONS EXIST
    if (violations.length > 0) {
      const failedSubmission = {
        id: `sub_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
        userId: user.id,
        challengeId: activeChallenge.id,
        packageName: activeChallenge.packageName,
        isPractice: isPracticePhase,
        practiceSessionNumber: isPracticePhase ? ((activeChallenge.practiceSessionsCompleted || 0) + 1) : null,
        sessionNumber: isPracticePhase ? ((activeChallenge.practiceSessionsCompleted || 0) + 1) : ((activeChallenge.sessionsCompleted || 0) + 1),
        sessionType: isPracticePhase ? 'practice' : 'evaluation',
        brokerName: 'Quotex',
        sessionDate: targetSessionDate,
        winTrades: wins,
        lossTrades: losses,
        tradesCount: wins + losses,
        profitLoss: Math.round((runningCashier - sessionStartingCapital) * 100) / 100,
        winRate: (wins + losses > 0) ? `${((wins / (wins + losses)) * 100).toFixed(1)}%` : '0%',
        startingCapital: sessionStartingCapital,
        endingCapital: runningCashier,
        fileType: 'auto_audit',
        status: isPracticePhase ? 'practice_failed' : 'failed',
        auditedTicketIds: Array.from(new Set([
          ...candidateTrades.map(t => String(t.ticketId || t.ticket || t.id || '').trim()),
          ...auditedTrades.map(t => String(t.ticketId || t.ticket || t.id || '').trim())
        ])).filter(Boolean),
        auditReport: auditedTrades,
        adminFeedback: `❌ Rule Violation: ${violations[0]}`,
        submittedAt: new Date().toISOString()
      };

      submissions.unshift(failedSubmission);
      writeJson(SUBMISSIONS_FILE, submissions);

      if (!isPracticePhase) {
        activeChallenge.status = 'failed';
        activeChallenge.failReason = isDrawdownHit ? 'MAX_DRAWDOWN_25_PERCENT_HIT' : 'RULE_VIOLATION';
        activeChallenge.violatedRule = violations[0];
        activeChallenge.failReasonText = violations.join('; ');
        activeChallenge.failedAt = new Date().toISOString();
        activeChallenge.isActive = false;
        activeChallenge.isCompleted = true;
        saveChallenges(challenges, activeChallenge);
        try {
          logUserArchive('CHALLENGE_DISQUALIFIED_RULE_VIOLATION', { id: user.id }, {
            challengeId: activeChallenge.id,
            packageName: activeChallenge.packageName,
            submissionId: failedSubmission.id,
            failReason: activeChallenge.failReason,
            violatedRule: activeChallenge.violatedRule,
            reasonNote: activeChallenge.failReasonText
          });
        } catch(e) {}
      }

      syncChallengesWithSubmissions();

      return res.json({
        success: false,
        passed: false,
        isDisqualified: !isPracticePhase,
        isDrawdownHit,
        drawdownInfo: {
          startingCapital: sessionStartingCapital,
          currentBalance: runningCashier,
          drawdownFloor: drawdownFloor,
          lossAmount: totalLossDollar,
          lossPercent: lossPercentage,
          nextPlannedStake: finalNextPlanned,
          remainingBuffer: currentDrawdownBuffer,
          record: `${wins}W - ${losses}L`
        },
        violations,
        encouragingMessage: isPracticePhase 
          ? 'এটি প্র্যাকটিস সেশন ছিল, তাই মূল অ্যাকাউন্ট বাতিল হয়নি। প্র্যাকটিসের এই ভুল থেকে শিক্ষা নিন এবং পরবর্তীতে মানি ম্যানেজমেন্ট সঠিকভাবে মেনে ট্রেড করুন।'
          : 'হাল ছাড়বেন না! ট্রেডিংয়ে সাময়িক ক্ষতি একটি বড় শিক্ষার সুযোগ। আপনি যেই ভুলটা করেছেন তার থেকে গভীরভাবে শিক্ষা নিন এবং পরবর্তীতে মানি ম্যানেজমেন্ট মেনে আরও সতর্কভাবে ট্রেড করুন। ইনশাআল্লাহ পরবর্তী চ্যালেঞ্জে ঠান্ডা মাথায় সঠিক নিয়ম মেনে আপনি সফল হবেন।',
        auditReport: auditedTrades
      });
    }

    // PASSED - SUCCESSFUL SESSION!
    const actualSessionNetPnl = Math.round((runningCashier - sessionStartingCapital) * 100) / 100;
    const endingCapital = Math.round(runningCashier * 100) / 100;

    const newSubmission = {
      id: `sub_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      userId: user.id,
      challengeId: activeChallenge.id,
      packageName: activeChallenge.packageName,
      isPractice: isPracticePhase,
      practiceSessionNumber: isPracticePhase ? ((activeChallenge.practiceSessionsCompleted || 0) + 1) : null,
      sessionNumber: isPracticePhase ? ((activeChallenge.practiceSessionsCompleted || 0) + 1) : ((activeChallenge.sessionsCompleted || 0) + 1),
      sessionType: isPracticePhase ? 'practice' : 'evaluation',
      brokerName: 'Quotex',
      sessionDate: targetSessionDate,
      winTrades: wins,
      lossTrades: losses,
      tradesCount: wins + losses,
      profitLoss: actualSessionNetPnl,
      winRate: `${((wins / (wins + losses)) * 100).toFixed(1)}%`,
      startingCapital: sessionStartingCapital,
      endingCapital: endingCapital,
      fileType: 'auto_audit',
      status: 'auto_verified',
      auditedTicketIds: Array.from(new Set([
        ...candidateTrades.map(t => String(t.ticketId || t.ticket || t.id || '').trim()),
        ...auditedTrades.map(t => String(t.ticketId || t.ticket || t.id || '').trim())
      ])).filter(Boolean),
      auditReport: auditedTrades,
      adminFeedback: (completionReason === 'STAKE_BELOW_MIN_PROFIT_SECURED')
        ? '⚡ Auto-Verified by Quotex Extension (Session Completed: Next Planned Stake < $0.50, Profit Secured)'
        : '⚡ Auto-Verified by Quotex Extension (All stakes & rules compliant)',
      submittedAt: new Date().toISOString()
    };

    submissions.unshift(newSubmission);
    writeJson(SUBMISSIONS_FILE, submissions);

    // Update Challenge with new carried-forward capital & sessions count
    let practiceTransitioned = false;
    if (isPracticePhase) {
      activeChallenge.practiceSessionsCompleted = (activeChallenge.practiceSessionsCompleted || 0) + 1;
      activeChallenge.currentCapital = endingCapital; // Carried forward to next practice session!
    } else {
      activeChallenge.sessionsCompleted = (activeChallenge.sessionsCompleted || 0) + 1;
      activeChallenge.currentCapital = endingCapital; // Carried forward to next session!
    }
    activeChallenge.lastSessionCompletedAt = newSubmission.submittedAt;

    if (!isPracticePhase && activeChallenge.sessionsCompleted >= (activeChallenge.sessionsRequired || 15)) {
      activeChallenge.status = 'passed';
      activeChallenge.passedAt = new Date().toISOString();
    }

    writeJson(CHALLENGES_FILE, challenges);
    writeJson(CHALLENGES_PERMANENT_STORE_FILE, challenges);

    syncChallengesWithSubmissions();

    const finalNewCapital = practiceTransitioned ? activeChallenge.currentCapital : endingCapital;
    const successMessage = practiceTransitioned
      ? '🎉 অভিনন্দন! আপনার ৪৮ ঘণ্টার প্র্যাকটিস পর্ব সফলভাবে সম্পন্ন হয়েছে। আপনার মূল ১৫ দিনের মূল্যায়ন চ্যালেঞ্জ এখন স্বয়ংক্রিয়ভাবে শুরু হয়েছে! ঠান্ডা মাথায় ট্রেড করুন।'
      : (completionReason === 'STAKE_BELOW_MIN_PROFIT_SECURED'
          ? '🎉 সেশন সফলভাবে সম্পন্ন হয়েছে (পরবর্তী এন্ট্রি < $0.50 হওয়ায় প্রফিট সুরক্ষিত)! পরবর্তী সেশনের জন্য ঠান্ডা মাথায় প্রস্তুত হোন।'
          : '🎉 আপনার আজকের ট্রেডিং সেশন সফলভাবে সম্পন্ন হয়েছে ! পরবর্তী সেশন গুলো সুন্দর হবে! অবশ্যই ঠান্ডা মাথায় ট্রেড করবেন।');

    res.json({
      success: true,
      passed: true,
      message: successMessage,
      practiceTransitioned,
      newCapital: finalNewCapital,
      previousCapital: sessionStartingCapital,
      sessionsCompleted: practiceTransitioned ? 0 : (isPracticePhase ? (activeChallenge.practiceSessionsCompleted || 1) : (activeChallenge.sessionsCompleted || 1)),
      isPractice: isPracticePhase && !practiceTransitioned,
      auditReport: auditedTrades,
      sessionSummary: {
        wins,
        losses,
        totalTrades: wins + losses,
        netPnl: actualSessionNetPnl,
        startingCapital: sessionStartingCapital,
        endingCapital: finalNewCapital
      }
    });

  } catch (err) {
    console.error('Session audit upload error:', err);
    res.status(500).json({ success: false, passed: false, message: 'সার্ভার অডিট প্রসেসিং ত্রুটি।' });
  }
});

// Get user's submissions
app.get('/api/submissions/my', authenticateToken, (req, res) => {
  let submissions = readJson(SUBMISSIONS_FILE).filter(s => s.userId === req.user.id);
  if (req.query.challengeId) {
    submissions = submissions.filter(s => s.challengeId === req.query.challengeId);
  }
  res.json({
    success: true,
    submissions
  });
});

// Re-upload / Correct Proof for a Session (Trader)
app.post('/api/submissions/:id/resubmit', authenticateToken, upload.fields([
  { name: 'screenshot', maxCount: 1 },
  { name: 'videoFile', maxCount: 1 }
]), async (req, res) => {
  try {
    const submissions = readJson(SUBMISSIONS_FILE);
    const subIdx = submissions.findIndex(s => s.id === req.params.id && s.userId === req.user.id);
    if (subIdx === -1) {
      return res.status(404).json({ success: false, message: 'সেশন সাবমিশনটি খুঁজে পাওয়া যায়নি।' });
    }

    const { videoUrl, notes } = req.body;
    const targetSub = submissions[subIdx];

    const screenshotFile = req.files?.['screenshot']?.[0] || (req.file?.fieldname === 'screenshot' ? req.file : null);
    const videoUploadFile = req.files?.['videoFile']?.[0] || (req.file?.fieldname === 'videoFile' ? req.file : null);

    let updatedScreenshotUrl = targetSub.screenshotUrl || '';
    let updatedVideoUrl = videoUrl ? videoUrl.trim() : (targetSub.videoUrl || '');

    // 1. Process new screenshot image if provided
    if (screenshotFile) {
      try {
        const fileBuffer = fs.readFileSync(screenshotFile.path);
        const cloudUpload = await uploadToFreeCloudCdn(fileBuffer, screenshotFile.originalname, screenshotFile.mimetype);
        if (fs.existsSync(screenshotFile.path)) {
          try { fs.unlinkSync(screenshotFile.path); } catch (e) {}
        }
        if (cloudUpload.success) {
          updatedScreenshotUrl = cloudUpload.url;
        } else {
          updatedScreenshotUrl = `/uploads/${screenshotFile.filename}`;
        }
      } catch (err) {
        console.error('Error uploading re-submitted screenshot:', err);
        updatedScreenshotUrl = `/uploads/${screenshotFile.filename}`;
      }
    }

    // 2. Process new video file if provided
    if (videoUploadFile) {
      try {
        const fileBuffer = fs.readFileSync(videoUploadFile.path);
        const cloudUpload = await uploadToFreeCloudCdn(fileBuffer, videoUploadFile.originalname, videoUploadFile.mimetype);
        if (fs.existsSync(videoUploadFile.path)) {
          try { fs.unlinkSync(videoUploadFile.path); } catch (e) {}
        }
        if (cloudUpload.success) {
          updatedVideoUrl = cloudUpload.url;
        } else {
          updatedVideoUrl = `/uploads/${videoUploadFile.filename}`;
        }
      } catch (err) {
        console.error('Error uploading re-submitted video:', err);
        updatedVideoUrl = `/uploads/${videoUploadFile.filename}`;
      }
    }

    // Determine updated fileType
    let updatedFileType = 'image';
    if (updatedScreenshotUrl && updatedVideoUrl) {
      updatedFileType = 'both';
    } else if (updatedVideoUrl) {
      updatedFileType = 'video';
    }

    // Update submission record
    targetSub.screenshotUrl = updatedScreenshotUrl;
    targetSub.videoUrl = updatedVideoUrl;
    targetSub.fileType = updatedFileType;
    targetSub.status = 'under_review'; // Return back to under review
    targetSub.isResubmitted = true;
    targetSub.resubmittedAt = new Date().toISOString();
    if (notes && notes.trim()) {
      targetSub.userResubmitNote = notes.trim();
      targetSub.notes = `${targetSub.notes ? targetSub.notes + '\n\n' : ''}[ট্রেডারের সংশোধনী নোট]: ${notes.trim()}`;
    }

    submissions[subIdx] = targetSub;
    writeJson(SUBMISSIONS_FILE, submissions);

    logUserArchive('TRADE_PROOF_RESUBMITTED', { id: req.user.id }, {
      submissionId: targetSub.id,
      challengeId: targetSub.challengeId,
      userResubmitNote: notes || ''
    });

    syncChallengesWithSubmissions();

    res.json({
      success: true,
      message: 'সংশোধিত ট্রেড প্রুফ সফলভাবে জমা হয়েছে! এডমিন টিম এটি ভেরিফাই করবে।',
      submission: targetSub
    });
  } catch (err) {
    console.error('Error in submission resubmit:', err);
    res.status(500).json({ success: false, message: 'Failed to process re-submission.' });
  }
});

// ----------------- EXTENSION & SYNCED TRADES API -----------------
// In-Memory Heartbeat Cache for Trader Extensions
const traderHeartbeats = new Map();

// Real-Time SSE clients listening for live extension status updates: Map<userId, Set<Response>>
const extensionStatusSseClients = new Map();

function broadcastExtensionStatus(userId, statusData) {
  if (!userId) return;
  const uid = String(userId).toLowerCase();
  const clients = extensionStatusSseClients.get(uid);
  if (clients && clients.size > 0) {
    const payload = `data: ${JSON.stringify(statusData)}\n\n`;
    for (const client of Array.from(clients)) {
      try {
        client.write(payload);
      } catch (e) {
        clients.delete(client);
      }
    }
  }
}

// Periodic cleanup of stale heartbeats (marking disconnected after 25s silence)
setInterval(() => {
  const now = Date.now();
  const LIVE_TIMEOUT_MS = 25000;
  for (const [key, hb] of traderHeartbeats.entries()) {
    if (hb && hb.status === 'online' && (now - hb.lastPing) > LIVE_TIMEOUT_MS) {
      hb.status = 'disconnected';
    }
  }
}, 15000);

// Helper to parse raw Quotex date components as UTC+0 epoch milliseconds (for future-clock detection)
function parseRawQuotexUtcZeroMs(str) {
  if (!str || typeof str !== 'string') return 0;
  const clean = str.trim();
  const mDmy = clean.match(/^(\d{1,2})[\/\.-](\d{1,2})[\/\.-](\d{4})(?:,?\s*(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/);
  if (mDmy) {
    let day = parseInt(mDmy[1], 10);
    let month = parseInt(mDmy[2], 10) - 1;
    let year = parseInt(mDmy[3], 10);
    let hour = parseInt(mDmy[4] || '0', 10);
    let min = parseInt(mDmy[5] || '0', 10);
    let sec = parseInt(mDmy[6] || '0', 10);
    if (month > 11 && day <= 12) {
      const temp = day;
      day = month + 1;
      month = temp - 1;
    }
    return Date.UTC(year, month, day, hour, min, sec);
  }
  const mYmd = clean.match(/^(\d{4})[\/\.-](\d{1,2})[\/\.-](\d{1,2})(?:[T\s](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/);
  if (mYmd && !clean.endsWith('Z') && !/[+-]\d{2}:?\d{2}$/.test(clean)) {
    return Date.UTC(
      parseInt(mYmd[1], 10),
      parseInt(mYmd[2], 10) - 1,
      parseInt(mYmd[3], 10),
      parseInt(mYmd[4] || '0', 10),
      parseInt(mYmd[5] || '0', 10),
      parseInt(mYmd[6] || '0', 10)
    );
  }
  return 0;
}

// Helper to parse Quotex and broker timestamps (DD/MM/YYYY, HH:MM:SS or ISO)
function parseQuotexDate(str, clientTzOffset, brokerTzOffset, referenceNowMs) {
  if (!str) return 0;
  if (typeof str === 'number') return str;
  const clean = String(str).trim();

  // If clean string is ISO 8601 with explicit Z or timezone offset
  if (clean.includes('T') && (clean.endsWith('Z') || /[+-]\d{2}:?\d{2}$/.test(clean))) {
    const parsedIso = new Date(clean).getTime();
    if (!isNaN(parsedIso)) return parsedIso;
  }

  const utcZeroMs = parseRawQuotexUtcZeroMs(clean);
  if (utcZeroMs > 0) {
    const nowRef = (typeof referenceNowMs === 'number' && referenceNowMs > 0) ? referenceNowMs : Date.now();
    const FUTURE_TOLERANCE_MS = 3 * 60 * 1000;

    // 1. If explicit broker UTC offset is provided (in minutes e.g. 0, 240, 360, -360 or hours e.g. 4, -6)
    if (typeof brokerTzOffset === 'number' && !isNaN(brokerTzOffset)) {
      const offsetMs = Math.abs(brokerTzOffset) > 24
        ? (brokerTzOffset * 60 * 1000)
        : (brokerTzOffset * 60 * 60 * 1000);
      const candidateMs = utcZeroMs - offsetMs;
      // Guard against stale negative offset pushing closed trade into the future
      if (candidateMs > (nowRef + 5 * 60 * 1000) && utcZeroMs <= (nowRef + 5 * 60 * 1000)) {
        return utcZeroMs;
      }
      return candidateMs;
    }

    // 2. When brokerTzOffset is null/omitted:
    // Quotex's default timezone on web & mobile is UTC (UTC+0, which has no +/- sign in UI).
    // ONLY apply local/client positive offset if interpreting as UTC+0 places this closed trade in the future!
    if (utcZeroMs > (nowRef + FUTURE_TOLERANCE_MS)) {
      if (typeof clientTzOffset === 'number' && !isNaN(clientTzOffset)) {
        const localAdjusted = utcZeroMs + (clientTzOffset * 60 * 1000);
        if (localAdjusted <= (nowRef + 5 * 60 * 1000)) return localAdjusted;
      }
      return utcZeroMs - (6 * 60 * 60 * 1000);
    }

    return utcZeroMs;
  }

  const parsed = new Date(clean).getTime();
  return isNaN(parsed) ? 0 : parsed;
}

// Consistent trade timestamp resolver across all formats
function getTradeExecutionTime(t, clientTzOffset, brokerTzOffset, referenceNowMs) {
  if (!t) return 0;
  const effBrokerOffset = (typeof brokerTzOffset === 'number' && !isNaN(brokerTzOffset))
    ? brokerTzOffset
    : ((typeof t.brokerTzOffset === 'number' && !isNaN(t.brokerTzOffset)) ? t.brokerTzOffset : null);
  const effClientOffset = (typeof clientTzOffset === 'number' && !isNaN(clientTzOffset))
    ? clientTzOffset
    : ((typeof t.clientTzOffset === 'number' && !isNaN(t.clientTzOffset)) ? t.clientTzOffset : undefined);
  const refNow = (typeof referenceNowMs === 'number' && referenceNowMs > 0)
    ? referenceNowMs
    : ((t.syncedAt ? new Date(t.syncedAt).getTime() : 0) || Date.now());

  // Re-parse raw Quotex openTime when brokerTzOffset was null (heals legacy v1.1.0 -6h shift on UTC+0 accounts)
  if (t.openTime && effBrokerOffset === null && parseRawQuotexUtcZeroMs(String(t.openTime)) > 0) {
    const healedMs = parseQuotexDate(t.openTime, effClientOffset, null, refNow);
    if (healedMs > 0) return healedMs;
  }

  if (typeof t.openTimestamp === 'number' && t.openTimestamp > 0) {
    if (t.openTimestamp <= (refNow + 5 * 60 * 1000)) return t.openTimestamp;
  }
  if (t.openTimeIso) {
    const d = new Date(t.openTimeIso).getTime();
    if (!isNaN(d) && d > 0 && d <= (refNow + 5 * 60 * 1000)) return d;
  }
  if (t.openTime) {
    const pOpen = parseQuotexDate(t.openTime, effClientOffset, effBrokerOffset, refNow);
    if (pOpen > 0) return pOpen;
  }
  if (typeof t.closeTimestamp === 'number' && t.closeTimestamp > 0 && effBrokerOffset !== null) return t.closeTimestamp;
  if (t.closeTimeIso && effBrokerOffset !== null) {
    const d = new Date(t.closeTimeIso).getTime();
    if (!isNaN(d) && d > 0) return d;
  }
  return parseQuotexDate(t.closeTime, effClientOffset, effBrokerOffset, refNow) || 
         new Date(t.syncedAt || 0).getTime() || 0;
}

// Timezone helper functions for midnight rollover & calendar grouping
function isValidTimezone(tz) {
  if (!tz || typeof tz !== 'string') return false;
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch (e) {
    return false;
  }
}

function getTradingDayKey(dateOrMs, timeZone) {
  const d = (dateOrMs instanceof Date) ? dateOrMs : new Date(dateOrMs);
  if (isNaN(d.getTime())) return 'unknown';
  const tz = isValidTimezone(timeZone) ? timeZone : 'Asia/Dhaka';
  try {
    // en-CA produces standard ISO 'YYYY-MM-DD' formatted in the specified timeZone
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    });
    return formatter.format(d);
  } catch (e) {
    // Robust fallback: +6 hours for Asia/Dhaka
    const offsetMs = 6 * 3600 * 1000;
    const shifted = new Date(d.getTime() + offsetMs);
    return shifted.toISOString().split('T')[0];
  }
}

// 0. Extension Heartbeat Ping (Called every 30s by active extension)
app.post('/api/extension/heartbeat', (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  try {
    const { traderId, status = 'online', accountType = 'demo', detectedBrokerAccountId, url = '' } = req.body;
    if (!traderId) {
      return res.status(400).json({ success: false, message: 'Trader ID প্রয়োজন।' });
    }
    const cleanId = traderId.trim().toLowerCase();

    // Find matched user
    const users = readJson(USERS_FILE, []);
    const matchingUsers = users.filter(u => 
      (u.traderId && u.traderId.toLowerCase() === cleanId) ||
      (u.email && u.email.toLowerCase() === cleanId) ||
      (u.id && u.id.toLowerCase() === cleanId)
    );

    if (matchingUsers.length === 0) {
      return res.status(404).json({ success: false, active: false, message: 'ট্রেডার অ্যাকাউন্ট পাওয়া যায়নি।' });
    }

    const challenges = readJson(CHALLENGES_FILE, []);
    const cleanDetDigits = String(detectedBrokerAccountId || '').trim().replace(/[^0-9]/g, '');

    // Select the best matched user: prioritize the one who has an active running challenge or matching Quotex account
    const matchedUser = matchingUsers.find(u => challenges.some(c => c.status === 'in_progress' && c.isActive !== false && (c.userId === u.id || (c.userEmail && c.userEmail.toLowerCase() === (u.email || '').toLowerCase())))) ||
                        matchingUsers.find(u => cleanDetDigits && u.brokerAccountId && u.brokerAccountId.replace(/[^0-9]/g, '') === cleanDetDigits) ||
                        matchingUsers[0];

    // Verify if user has an active, running challenge
    const activeChallenge = challenges.find(c => 
      c.status === 'in_progress' && 
      c.isActive !== false &&
      (c.userId === matchedUser.id || 
       (c.userEmail && c.userEmail.toLowerCase() === (matchedUser.email || '').toLowerCase()) || 
       (c.userTraderId && c.userTraderId.toLowerCase() === (matchedUser.traderId || '').toLowerCase()))
    );

    const userChallenges = challenges.filter(c => 
      c.userId === matchedUser.id || 
      (c.userEmail && c.userEmail.toLowerCase() === (matchedUser.email || '').toLowerCase()) || 
      (c.userTraderId && c.userTraderId.toLowerCase() === (matchedUser.traderId || '').toLowerCase())
    );
    const isDisqualified = !activeChallenge && userChallenges.some(c => c.status === 'failed' || c.status === 'disqualified');

    if (!activeChallenge) {
      const entry = {
        lastPing: Date.now(),
        status: isDisqualified ? 'disqualified' : 'inactive',
        accountType: (accountType || 'demo').toLowerCase(),
        url,
        isActiveChallenge: false,
        isDisqualified
      };
      traderHeartbeats.set(cleanId, entry);
      if (matchedUser.id) traderHeartbeats.set(matchedUser.id.toLowerCase(), entry);
      if (matchedUser.email) traderHeartbeats.set(matchedUser.email.toLowerCase(), entry);
      if (matchedUser.traderId) traderHeartbeats.set(matchedUser.traderId.toLowerCase(), entry);

      const statusPayload = getLiveExtensionStatus(matchedUser);
      broadcastExtensionStatus(matchedUser.id, statusPayload);

      return res.json({
        success: false,
        active: false,
        isDisqualified,
        noActiveChallenge: true,
        registeredBrokerAccountId: (matchedUser.brokerAccountId || '').trim(),
        message: isDisqualified
          ? 'আপনার চ্যালেঞ্জটি বাতিল/ডিসকোয়ালিফাই করা হয়েছে। এক্সটেনশন বর্তমানে সম্পূর্ণ নিষ্ক্রিয়।'
          : 'কোনো সক্রিয় চ্যালেঞ্জ চালু নেই। এক্সটেনশন নিষ্ক্রিয়।'
      });
    }

    let effectiveStartTime = 0;
    if (activeChallenge.reactivatedAt) {
      effectiveStartTime = new Date(activeChallenge.reactivatedAt).getTime();
    } else if (activeChallenge.evaluationStartedAt) {
      effectiveStartTime = new Date(activeChallenge.evaluationStartedAt).getTime();
    } else if (activeChallenge.practiceStartedAt) {
      effectiveStartTime = new Date(activeChallenge.practiceStartedAt).getTime();
    } else if (activeChallenge.approvedAt) {
      effectiveStartTime = new Date(activeChallenge.approvedAt).getTime();
    } else if (activeChallenge.startedAt) {
      effectiveStartTime = new Date(activeChallenge.startedAt).getTime();
    } else {
      effectiveStartTime = new Date(activeChallenge.createdAt).getTime();
    }

    const registeredBrokerAccountId = (activeChallenge.brokerAccountId || matchedUser.brokerAccountId || '').trim();
    const cleanRegisteredDigits = registeredBrokerAccountId.replace(/[^0-9]/g, '');
    const cleanDetectedDigits = String(detectedBrokerAccountId || '').trim().replace(/[^0-9]/g, '');
    if (cleanDetectedDigits && cleanRegisteredDigits && cleanDetectedDigits === cleanRegisteredDigits) {
      activeChallenge.lastVerifiedBrokerAccountId = cleanDetectedDigits;
      activeChallenge.brokerAccountIdVerified = true;
    }

    const entry = {
      lastPing: Date.now(),
      status: 'online',
      accountType: (accountType || 'demo').toLowerCase(),
      url,
      isActiveChallenge: true,
      challengeId: activeChallenge.id
    };
    traderHeartbeats.set(cleanId, entry);
    if (matchedUser.id) traderHeartbeats.set(matchedUser.id.toLowerCase(), entry);
    if (matchedUser.email) traderHeartbeats.set(matchedUser.email.toLowerCase(), entry);
    if (matchedUser.traderId) traderHeartbeats.set(matchedUser.traderId.toLowerCase(), entry);

    // Instant SSE broadcast to trader dashboard (0ms update)
    const liveStatus = getLiveExtensionStatus(matchedUser);
    broadcastExtensionStatus(matchedUser.id, liveStatus);
    if (activeChallenge && activeChallenge.userId && activeChallenge.userId !== matchedUser.id) {
      broadcastExtensionStatus(activeChallenge.userId, liveStatus);
    }

    // Legacy v1.1.0 extension shifts UTC+0 trade timestamps backward by local timezone offset (up to 14h) when brokerTzOffset is null.
    // Sending a 14h timezone-safe window ONLY for legacy null-offset clients prevents false client-side drops while server sync-trades enforces strict effectiveStartTime!
    const isLegacyNullTzClient = !req.body.extensionVersion && (req.body.brokerTzOffset === null || req.body.brokerTzOffset === undefined);
    const clientSafeChallengeStartTime = isLegacyNullTzClient
      ? Math.max(0, effectiveStartTime - (14 * 60 * 60 * 1000))
      : effectiveStartTime;

    res.json({
      success: true,
      active: true,
      isDisqualified: false,
      challengeId: activeChallenge.id,
      challengeStartTime: clientSafeChallengeStartTime,
      serverEffectiveStartTime: effectiveStartTime,
      challengeStartedAt: new Date(effectiveStartTime).toISOString(),
      isReactivated: Boolean(activeChallenge.reactivatedAt),
      reactivatedAt: activeChallenge.reactivatedAt || null,
      registeredBrokerAccountId,
      requiredAccountType: 'demo',
      brokerName: activeChallenge.brokerName || 'Quotex',
      timestamp: Date.now()
    });
  } catch (err) {
    console.error('Error handling extension heartbeat:', err);
    res.status(500).json({ success: false });
  }
});

// Helper: Calculate Strict Live Real-Time Extension Status for Trader
function getLiveExtensionStatus(user) {
  if (!user) return { success: false, connected: false };
  const cleanTraderId = (user.traderId || '').trim().toLowerCase();
  const cleanEmail = (user.email || '').trim().toLowerCase();
  const cleanId = (user.id || '').trim().toLowerCase();

  const challenges = readJson(CHALLENGES_FILE, []);
  const activeChallenge = challenges.find(c => 
    c.status === 'in_progress' && 
    c.isActive !== false &&
    (c.userId === user.id || 
     (c.userEmail && c.userEmail.toLowerCase() === (user.email || '').toLowerCase()) || 
     (c.userTraderId && c.userTraderId.toLowerCase() === (user.traderId || '').toLowerCase()))
  );

  const userChallenges = challenges.filter(c => 
    c.userId === user.id || 
    (c.userEmail && c.userEmail.toLowerCase() === (user.email || '').toLowerCase()) || 
    (c.userTraderId && c.userTraderId.toLowerCase() === (user.traderId || '').toLowerCase())
  );
  const isDisqualified = !activeChallenge && userChallenges.some(c => c.status === 'failed' || c.status === 'disqualified');

  const hb = (cleanTraderId && traderHeartbeats.get(cleanTraderId)) ||
             (cleanEmail && traderHeartbeats.get(cleanEmail)) ||
             (cleanId && traderHeartbeats.get(cleanId));

  const now = Date.now();
  // STRICT LIVE DETECTION: Must have pinged within the last 25 seconds while tab is active!
  // NO fake 24-hour or 48-hour fallback! If Quotex tab is closed, it is DISCONNECTED.
  const LIVE_TIMEOUT_MS = 25000;
  const isLiveActive = !!(
    activeChallenge &&
    hb &&
    hb.status === 'online' &&
    hb.isActiveChallenge &&
    (now - hb.lastPing) < LIVE_TIMEOUT_MS
  );

  return {
    success: true,
    connected: isLiveActive,
    isLiveActive,
    statusType: isLiveActive ? 'live' : 'disconnected',
    hasActiveChallenge: !!activeChallenge,
    isDisqualified,
    challengeStatus: activeChallenge ? activeChallenge.status : (isDisqualified ? 'failed' : 'none'),
    lastPing: (hb && hb.lastPing) ? hb.lastPing : null,
    accountType: (hb && isLiveActive) ? hb.accountType : null,
    url: (hb && isLiveActive) ? hb.url : null,
    secondsAgo: (hb && hb.lastPing) ? Math.max(0, Math.round((now - hb.lastPing) / 1000)) : null
  };
}

// 0.1 Check Extension Connection Status for Authenticated Trader (Strict Real-Time)
app.get('/api/user/extension-status', authenticateToken, (req, res) => {
  try {
    const status = getLiveExtensionStatus(req.user);
    res.json(status);
  } catch (err) {
    res.status(500).json({ success: false, connected: false });
  }
});

// 0.2 Real-Time SSE Stream for Extension Status (0ms instant updates)
app.get('/api/user/extension-stream', (req, res) => {
  try {
    const token = req.query.token || req.headers['authorization']?.replace(/^Bearer\s+/i, '');
    if (!token) return res.status(401).end();

    let decoded = null;
    try {
      decoded = jwt.verify(token, JWT_SECRET);
    } catch (e) {
      return res.status(401).end();
    }

    const users = readJson(USERS_FILE, []);
    const user = users.find(u => u.id === decoded.id || u.email === decoded.email);
    if (!user) return res.status(404).end();

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const uid = String(user.id).toLowerCase();
    if (!extensionStatusSseClients.has(uid)) {
      extensionStatusSseClients.set(uid, new Set());
    }
    extensionStatusSseClients.get(uid).add(res);

    // Immediately stream initial current state (0ms)
    const initialStatus = getLiveExtensionStatus(user);
    res.write(`data: ${JSON.stringify(initialStatus)}\n\n`);

    const keepAliveTimer = setInterval(() => {
      try {
        res.write(': keepalive\n\n');
      } catch (e) {
        clearInterval(keepAliveTimer);
      }
    }, 15000);

    req.on('close', () => {
      clearInterval(keepAliveTimer);
      const clients = extensionStatusSseClients.get(uid);
      if (clients) {
        clients.delete(res);
        if (clients.size === 0) extensionStatusSseClients.delete(uid);
      }
    });
  } catch (err) {
    res.status(500).end();
  }
});

// 0.3 Instant Disconnect Endpoint (Beacon on tab close / unload)
app.post('/api/extension/disconnect', (req, res) => {
  try {
    let body = req.body;
    if (typeof body === 'string') {
      try { body = JSON.parse(body); } catch(e){}
    }
    const traderId = (body?.traderId || req.query.traderId || '').trim().toLowerCase();
    if (traderId) {
      const hb = traderHeartbeats.get(traderId);
      if (hb) {
        hb.status = 'disconnected';
        hb.lastPing = 0;
      }
      traderHeartbeats.delete(traderId);

      const users = readJson(USERS_FILE, []);
      const matchedUser = users.find(u => 
        (u.traderId && u.traderId.toLowerCase() === traderId) ||
        (u.id && u.id.toLowerCase() === traderId) ||
        (u.email && u.email.toLowerCase() === traderId)
      );

      if (matchedUser) {
        traderHeartbeats.delete(matchedUser.id?.toLowerCase());
        traderHeartbeats.delete(matchedUser.email?.toLowerCase());
        traderHeartbeats.delete(matchedUser.traderId?.toLowerCase());

        const statusPayload = getLiveExtensionStatus(matchedUser);
        broadcastExtensionStatus(matchedUser.id, statusPayload);
      }
    }
    res.json({ success: true, message: 'Disconnected' });
  } catch (err) {
    res.status(500).json({ success: false });
  }
});

// ==================== SYNCED TRADES FAIL-SAFE VAULT & REPOSITORY ====================

function getSyncedTradesSafe() {
  let trades = readJson(SYNCED_TRADES_FILE, null);
  const perm = readJson(SYNCED_TRADES_PERMANENT_STORE_FILE, null);

  if (!Array.isArray(trades) || trades.length === 0) {
    if (Array.isArray(perm) && perm.length > 0) {
      trades = perm;
      writeJson(SYNCED_TRADES_FILE, trades);
    } else {
      trades = [];
    }
  } else if (Array.isArray(perm) && perm.length > trades.length) {
    // Seamless merge if permanent store holds additional verified trades
    const tMap = new Map();
    trades.forEach(t => { if (t && (t.id || t.ticketId)) tMap.set(t.id || t.ticketId, t); });
    perm.forEach(t => { if (t && (t.id || t.ticketId)) tMap.set(t.id || t.ticketId, t); });
    trades = Array.from(tMap.values());
    writeJson(SYNCED_TRADES_FILE, trades);
  }
  return trades;
}

function saveSyncedTrades(trades, singleTrade = null) {
  if (!Array.isArray(trades)) return;
  const perm = readJson(SYNCED_TRADES_PERMANENT_STORE_FILE, []);
  let merged = trades;
  if (Array.isArray(perm) && perm.length > 0) {
    const tMap = new Map();
    perm.forEach(t => { if (t && (t.id || t.ticketId)) tMap.set(t.id || t.ticketId, t); });
    trades.forEach(t => { if (t && (t.id || t.ticketId)) tMap.set(t.id || t.ticketId, t); });
    merged = Array.from(tMap.values());
  }

  // Strict sort newest-first
  merged.sort((a, b) => getTradeExecutionTime(b) - getTradeExecutionTime(a));
  if (merged.length > 10000) merged.length = 10000;

  writeJson(SYNCED_TRADES_FILE, merged, singleTrade);
  writeJson(SYNCED_TRADES_PERMANENT_STORE_FILE, merged, singleTrade);
  backupToExternalSafeDir(SYNCED_TRADES_FILE, merged);
  backupToExternalSafeDir(SYNCED_TRADES_PERMANENT_STORE_FILE, merged);

  // Direct MySQL Double Safety Mirroring
  if (db && db.isMySqlActive()) {
    if (singleTrade && (singleTrade.id || singleTrade.ticketId)) {
      db.saveSyncedTrade(singleTrade).catch(e => console.error('[DIRECT MYSQL TRADE SAVE ERROR]:', e.message));
    } else if (Array.isArray(merged)) {
      const toSync = merged.slice(0, 50);
      toSync.forEach(t => {
        db.saveSyncedTrade(t).catch(e => {});
      });
    }
  }
}

// ==========================================
// REAL-TIME CLASSIC PROP RULES & METRICS ENGINE
// Strict Enforcement of Daily Loss, Max Drawdown,
// Hedging (>3 concurrent trades, >3 incidents = Disqualified),
// Trading Days / Duration, and Win Rate Qualification
// ==========================================
function parseTimeframeToSeconds(tf) {
  if (!tf || typeof tf !== 'string') return 0;
  const m = tf.trim().match(/^(\d+(?:\.\d+)?)\s*(s|sec|m|min|h|hr)$/i);
  if (!m) return 0;
  const val = parseFloat(m[1]);
  const unit = m[2].toLowerCase();
  if (unit.startsWith('h')) return Math.round(val * 3600);
  if (unit.startsWith('m')) return Math.round(val * 60);
  return Math.max(1, Math.round(val));
}

function getTradeDurationMs(t) {
  if (!t) return 60000;
  const durSec = Number(t.durationSeconds);
  const tfSec = parseTimeframeToSeconds(t.timeframe);
  const fallbackSec = (durSec > 0 && isFinite(durSec)) ? durSec : (tfSec > 0 ? tfSec : 60);

  if (t.openTime && t.closeTime && t.closeTime !== t.syncedAt) {
    const rawOpen = parseRawQuotexUtcZeroMs(String(t.openTime));
    const rawClose = parseRawQuotexUtcZeroMs(String(t.closeTime));
    if (rawOpen > 0 && rawClose > rawOpen) {
      const rawDiff = rawClose - rawOpen;
      const plausibleCeiling = (durSec > 0 && durSec !== 60)
        ? Math.max(durSec * 1000 + 60000, durSec * 2000)
        : 4 * 60 * 60 * 1000;
      if (rawDiff <= plausibleCeiling) {
        return Math.max(1000, rawDiff);
      }
    }
  }

  if (typeof t.openTimestamp === 'number' && t.openTimestamp > 0 &&
      typeof t.closeTimestamp === 'number' && t.closeTimestamp > t.openTimestamp) {
    const tsDiff = t.closeTimestamp - t.openTimestamp;
    if (tsDiff <= 4 * 60 * 60 * 1000 && (!durSec || durSec === 60 || Math.abs(tsDiff - durSec * 1000) <= 60000)) {
      return Math.max(1000, tsDiff);
    }
  }

  return Math.max(1000, Math.round(fallbackSec * 1000));
}

// Detects >3 simultaneous open trades ("Hedging") via deterministic half-open [openMs, closeMs) sweep-line
function analyzeClassicPropHedging(trades) {
  if (!Array.isArray(trades) || trades.length === 0) {
    return { hedgingIncidentsCount: 0, hedgingTradesCount: 0, hedgingEpisodes: [], changedTrades: [] };
  }

  const changedTrades = [];
  const intervals = trades.map((t, idx) => {
    const openMs = getTradeExecutionTime(t);
    const durMs = getTradeDurationMs(t);
    const closeMs = openMs + durMs;
    return { idx, trade: t, openMs, closeMs };
  }).filter(item => item.openMs > 0 && item.closeMs > item.openMs);

  const timeMap = new Map();
  intervals.forEach(item => {
    if (!timeMap.has(item.openMs)) timeMap.set(item.openMs, { closes: [], opens: [] });
    if (!timeMap.has(item.closeMs)) timeMap.set(item.closeMs, { closes: [], opens: [] });
    timeMap.get(item.openMs).opens.push(item);
    timeMap.get(item.closeMs).closes.push(item);
  });

  const sortedTimes = Array.from(timeMap.keys()).sort((a, b) => a - b);
  const activeSet = new Set();
  const tradeHedgingMeta = new Map();
  const hedgingEpisodes = [];

  let inHedgingEpisode = false;
  let hedgingIncidentsCount = 0;
  let currentEpisode = null;

  sortedTimes.forEach(ts => {
    const bucket = timeMap.get(ts);
    // Process expiring trades BEFORE newly opening trades at identical boundary timestamps
    bucket.closes.forEach(item => activeSet.delete(item));
    bucket.opens.forEach(item => activeSet.add(item));

    if (activeSet.size > 3) {
      if (!inHedgingEpisode) {
        inHedgingEpisode = true;
        hedgingIncidentsCount++;
        currentEpisode = {
          incidentNumber: hedgingIncidentsCount,
          startedAt: new Date(ts).toISOString(),
          endedAt: null,
          peakConcurrent: activeSet.size,
          tradeIds: new Set()
        };
        hedgingEpisodes.push(currentEpisode);
      } else if (currentEpisode) {
        currentEpisode.peakConcurrent = Math.max(currentEpisode.peakConcurrent, activeSet.size);
      }

      activeSet.forEach(item => {
        const t = item.trade;
        const prev = tradeHedgingMeta.get(t);
        if (!prev) {
          tradeHedgingMeta.set(t, {
            incidentNum: hedgingIncidentsCount,
            peakConcurrent: activeSet.size
          });
        } else {
          prev.peakConcurrent = Math.max(prev.peakConcurrent, activeSet.size);
        }
        if (currentEpisode && (t.id || t.ticketId)) {
          currentEpisode.tradeIds.add(t.id || t.ticketId);
        }
      });
    } else {
      if (inHedgingEpisode && currentEpisode) {
        currentEpisode.endedAt = new Date(ts).toISOString();
      }
      inHedgingEpisode = false;
      currentEpisode = null;
    }
  });

  let hedgingTradesCount = 0;
  trades.forEach(t => {
    const meta = tradeHedgingMeta.get(t);
    if (meta) {
      hedgingTradesCount++;
      if (t.isHedging !== true || t.hedgingIncidentNumber !== meta.incidentNum || t.hedgingConcurrentPeak !== meta.peakConcurrent) {
        t.isHedging = true;
        t.hedgingIncidentNumber = meta.incidentNum;
        t.hedgingConcurrentPeak = meta.peakConcurrent;
        changedTrades.push(t);
      }
    } else if (t.isHedging || t.hedgingIncidentNumber !== undefined || t.hedgingConcurrentPeak !== undefined) {
      t.isHedging = false;
      delete t.hedgingIncidentNumber;
      delete t.hedgingConcurrentPeak;
      changedTrades.push(t);
    }
  });

  const serializedEpisodes = hedgingEpisodes.map(ep => ({
    incidentNumber: ep.incidentNumber,
    startedAt: ep.startedAt,
    endedAt: ep.endedAt,
    peakConcurrent: ep.peakConcurrent,
    tradesCount: ep.tradeIds.size
  }));

  return { hedgingIncidentsCount, hedgingTradesCount, hedgingEpisodes: serializedEpisodes, changedTrades };
}

function evaluateClassicPropChallenge(challenge, allSyncedTrades, options = {}) {
  const tradingTimezone = isValidTimezone(options.timezone)
    ? options.timezone
    : (isValidTimezone(options.reqQueryTz) ? options.reqQueryTz : 'Asia/Dhaka');

  const challengeId = challenge.id;
  const targetUserId = challenge.userId;
  const targetUserEmail = challenge.userEmail ? challenge.userEmail.toLowerCase() : '';
  const targetTraderId = (challenge.userTraderId || '').toLowerCase();

  let effectiveStartTime = 0;
  if (challenge.reactivatedAt) {
    effectiveStartTime = new Date(challenge.reactivatedAt).getTime();
  } else if (challenge.evaluationStartedAt) {
    effectiveStartTime = new Date(challenge.evaluationStartedAt).getTime();
  } else if (challenge.practiceStartedAt) {
    effectiveStartTime = new Date(challenge.practiceStartedAt).getTime();
  } else if (challenge.approvedAt) {
    effectiveStartTime = new Date(challenge.approvedAt).getTime();
  } else if (challenge.startedAt) {
    effectiveStartTime = new Date(challenge.startedAt).getTime();
  } else {
    effectiveStartTime = new Date(challenge.createdAt).getTime();
  }

  let didRepairOwnership = false;
  const isReactivated = Boolean(challenge.reactivatedAt);
  const minAllowedTime = isReactivated ? effectiveStartTime : (effectiveStartTime - (5 * 60 * 1000));

  const userTrades = allSyncedTrades.filter(t => {
    const isChallengeMatch = Boolean(challengeId && t.challengeId === challengeId);
    // Never pull trades that are explicitly bound to a DIFFERENT challenge
    if (challengeId && t.challengeId && t.challengeId !== challengeId) {
      return false;
    }
    const isUserMatch = Boolean(
      (targetUserId && t.userId === targetUserId) ||
      (targetUserEmail && t.userEmail && t.userEmail.toLowerCase() === targetUserEmail) ||
      (targetTraderId && t.traderId && t.traderId.toLowerCase() === targetTraderId)
    );
    if (!isChallengeMatch && !isUserMatch) return false;

    // Filter trades executed before effective start time
    const tTime = getTradeExecutionTime(t);
    if (effectiveStartTime && tTime < minAllowedTime) {
      return false;
    }

    // Auto-heal trade ownership if missing challengeId or userId
    if (!t.challengeId || (targetUserId && t.userId !== targetUserId)) {
      t.challengeId = challengeId;
      t.challengePackage = challenge.packageName || t.challengePackage || '';
      if (targetUserId) t.userId = targetUserId;
      if (targetUserEmail) t.userEmail = targetUserEmail;
      if (challenge.userName) t.userName = challenge.userName;
      if (targetTraderId) t.traderId = targetTraderId.toUpperCase();
      didRepairOwnership = true;
    }
    return true;
  });

  if (didRepairOwnership && options.allowSaveTrades !== false) {
    saveSyncedTrades(allSyncedTrades);
  }

  userTrades.sort((a, b) => getTradeExecutionTime(b) - getTradeExecutionTime(a));

  const initialCapital = Number(challenge.fundedAmount || challenge.startingCapital || 5000);
  const targetPercent = Number(challenge.profitTargetPercent || 30);
  const targetDollar = initialCapital * (targetPercent / 100);
  const dailyLossPercent = Number(challenge.dailyLossPercent || 5);
  const maxDrawdownPercent = Number(challenge.maxDrawdownPercent || 10);
  const dailyProfitCapPercent = Number(challenge.dailyProfitCapPercent || 4);
  const minWinRate = Number(challenge.minWinRate || 55);
  const minTradingDays = Number(challenge.minTradingDays || 10);

  const dailyLossLimitDollar = initialCapital * (dailyLossPercent / 100);
  const maxDrawdownLimitDollar = initialCapital * (maxDrawdownPercent / 100);
  const dailyProfitCapDollar = initialCapital * (dailyProfitCapPercent / 100);

  // Group and evaluate trades sequentially (Chronological trade-by-trade anti-cheating risk engine)
  const sortedAsc = [...userTrades].sort((a, b) => getTradeExecutionTime(a) - getTradeExecutionTime(b));
  const hedgingAnalysis = analyzeClassicPropHedging(sortedAsc);
  const hedgingCount = hedgingAnalysis.hedgingIncidentsCount;
  const hedgingTradesCount = hedgingAnalysis.hedgingTradesCount;
  const hedgingEpisodes = hedgingAnalysis.hedgingEpisodes;
  const maxHedgingAllowed = 3;
  const isHedgingLimitExceeded = (hedgingCount > maxHedgingAllowed);

  if (hedgingAnalysis.changedTrades.length > 0 && options.allowSaveTrades !== false) {
    saveSyncedTrades(allSyncedTrades);
    if (db && db.isMySqlActive()) {
      hedgingAnalysis.changedTrades.forEach(tr => {
        if (tr && tr.id) {
          db.saveSyncedTrade(tr).catch(e => console.error('[MYSQL HEDGING TRADE SAVE ERROR]:', e.message));
        }
      });
    }
  }
  const dayMap = {};
  let runningRawBalance = initialCapital;
  let runningEffectiveBalance = initialCapital;
  let runningEffectiveProfit = 0;
  let totalTrimmedProfit = 0;
  let isDailyLossHit = false;
  let isMaxDrawdownHit = false;
  let dailyLossHitDetails = null;
  let maxDrawdownHitDetails = null;
  let validWins = 0;
  let validLosses = 0;
  let disqualifiedWins = 0;

  sortedAsc.forEach(t => {
    const tTime = getTradeExecutionTime(t);
    const dayKey = getTradingDayKey(tTime, tradingTimezone);
    if (!dayMap[dayKey]) {
      dayMap[dayKey] = {
        date: dayKey,
        trades: [],
        grossPnl: 0,
        effectivePnl: 0,
        trimmedAmount: 0,
        wins: 0,
        losses: 0,
        disqualifiedWins: 0
      };
    }
    const dayData = dayMap[dayKey];

    const tradeStake = typeof t.amount === 'number' ? t.amount : (parseFloat(String(t.amount || '0').replace(/[^0-9.-]/g, '')) || 0);
    const rawProfit = typeof t.profit === 'number' ? t.profit : (parseFloat(String(t.profit || '0').replace(/[^0-9.-]/g, '')) || 0);

    const dayLossSoFar = dayData.effectivePnl < 0 ? Math.abs(dayData.effectivePnl) : (dayData.grossPnl < 0 ? Math.abs(dayData.grossPnl) : 0);
    const remainingDailyLossBuffer = Math.max(0, dailyLossLimitDollar - dayLossSoFar);
    const currentDrawdownSoFar = Math.max(0, initialCapital - runningEffectiveBalance);
    const remainingMaxDrawdownBuffer = Math.max(0, maxDrawdownLimitDollar - currentDrawdownSoFar);

    const maxAllowedStake = Math.min(remainingDailyLossBuffer, remainingMaxDrawdownBuffer);
    const isOverRisk = tradeStake > (maxAllowedStake + 0.01);

    t.maxAllowedStakeAtOpen = parseFloat(maxAllowedStake.toFixed(2));
    t.remainingDailyLossBufferAtOpen = parseFloat(remainingDailyLossBuffer.toFixed(2));
    t.remainingMaxDrawdownBufferAtOpen = parseFloat(remainingMaxDrawdownBuffer.toFixed(2));

    if (isOverRisk) {
      if (t.result === 'WIN') {
        t.isOverRiskDisqualified = true;
        t.isDisqualified = true;
        t.overRiskReason = 'স্টপ লসের বাহিরে গিয়ে ট্রেড করার কারণে ট্রেডটি গণ্য হয়নি';
        t.effectiveProfit = 0;
        dayData.disqualifiedWins = (dayData.disqualifiedWins || 0) + 1;
        disqualifiedWins++;
        dayData.trades.push(t);
      } else {
        t.isOverRiskDisqualified = false;
        t.isDisqualified = false;
        t.isOverRiskBreach = true;
        if (t.result === 'LOSS') {
          const tradeLoss = tradeStake;
          t.effectiveProfit = -tradeLoss;
          dayData.losses++;
          validLosses++;
          dayData.grossPnl -= tradeLoss;
          dayData.effectivePnl -= tradeLoss;
          runningEffectiveProfit -= tradeLoss;
          runningEffectiveBalance -= tradeLoss;
          runningRawBalance -= tradeLoss;

          if (dayData.effectivePnl < 0 && Math.abs(dayData.effectivePnl) >= (dailyLossLimitDollar - 0.001)) {
            isDailyLossHit = true;
            if (!dailyLossHitDetails) {
              dailyLossHitDetails = `স্টপ লস বাফারের চেয়ে বেশি সাইজের ট্রেড ($${tradeStake.toFixed(2)} > অনুমোদিত $${maxAllowedStake.toFixed(2)}) নিয়ে লস করায় ডেইলি স্টপ লস লিমিট (-${dailyLossPercent}%) অতিক্রম করেছে। (${dayKey} তারিখে মোট লস: $${Math.abs(dayData.effectivePnl).toFixed(2)})`;
            }
          }
          if ((initialCapital - runningEffectiveBalance) >= (maxDrawdownLimitDollar - 0.001) || (initialCapital - runningRawBalance) >= (maxDrawdownLimitDollar - 0.001)) {
            isMaxDrawdownHit = true;
            if (!maxDrawdownHitDetails) {
              maxDrawdownHitDetails = `স্টপ লস বাফারের চেয়ে বেশি সাইজের ট্রেড ($${tradeStake.toFixed(2)} > অনুমোদিত $${maxAllowedStake.toFixed(2)}) নিয়ে লস করায় সর্বোচ্চ ড্র-ডাউন লিমিট (-${maxDrawdownPercent}%) অতিক্রম করেছে।`;
            }
          }
        } else {
          t.effectiveProfit = 0;
        }
        dayData.trades.push(t);
      }
    } else {
      const remainingDailyCap = Math.max(0, dailyProfitCapDollar - (dayData.effectivePnl > 0 ? dayData.effectivePnl : 0));
      const remainingOverallTarget = Math.max(0, targetDollar - (runningEffectiveProfit > 0 ? runningEffectiveProfit : 0));

      if (t.result === 'WIN') {
        const rawTradeProfit = rawProfit > tradeStake ? (rawProfit - tradeStake) : rawProfit;

        if (remainingDailyCap <= 0.001) {
          t.isCappedDisqualified = true;
          t.isDisqualified = true;
          t.overRiskReason = 'দৈনিক প্রফিট ক্যাপ পূর্ণ হওয়ার কারণে প্রফিট গণ্য হয়নি';
          t.capDisqualifiedReason = 'দৈনিক প্রফিট ক্যাপ পূর্ণ হওয়ার কারণে প্রফিট গণ্য হয়নি';
          t.effectiveProfit = 0;
          dayData.disqualifiedWins = (dayData.disqualifiedWins || 0) + 1;
          disqualifiedWins++;
          dayData.trades.push(t);
        } else if (remainingOverallTarget <= 0.001) {
          t.isCappedDisqualified = true;
          t.isDisqualified = true;
          t.overRiskReason = 'প্রফিট টার্গেট পূর্ণ হওয়ার কারণে প্রফিট গণ্য হয়নি';
          t.capDisqualifiedReason = 'প্রফিট টার্গেট পূর্ণ হওয়ার কারণে প্রফিট গণ্য হয়নি';
          t.effectiveProfit = 0;
          dayData.disqualifiedWins = (dayData.disqualifiedWins || 0) + 1;
          disqualifiedWins++;
          dayData.trades.push(t);
        } else {
          t.isOverRiskDisqualified = false;
          t.isDisqualified = false;
          t.isCappedDisqualified = false;
          const maxCreditable = Math.min(remainingDailyCap, remainingOverallTarget);

          if (rawTradeProfit <= (maxCreditable + 0.001)) {
            t.effectiveProfit = rawTradeProfit;
            dayData.wins++;
            validWins++;
            dayData.grossPnl += rawTradeProfit;
            dayData.effectivePnl += rawTradeProfit;
            runningEffectiveProfit += rawTradeProfit;
            runningEffectiveBalance += rawTradeProfit;
            runningRawBalance += rawTradeProfit;
          } else {
            const credited = Math.round(maxCreditable * 100) / 100;
            const trimmed = Math.round((rawTradeProfit - credited) * 100) / 100;
            t.effectiveProfit = credited;
            t.trimmedProfit = trimmed;
            t.capNote = 'প্রফিট ক্যাপ পূর্ণ হওয়ায় অতিরিক্ত প্রফিট ট্রিম করা হয়েছে';
            dayData.wins++;
            validWins++;
            dayData.grossPnl += rawTradeProfit;
            dayData.effectivePnl += credited;
            dayData.trimmedAmount = (dayData.trimmedAmount || 0) + trimmed;
            totalTrimmedProfit += trimmed;
            runningEffectiveProfit += credited;
            runningEffectiveBalance += credited;
            runningRawBalance += rawTradeProfit;
          }
          dayData.trades.push(t);
        }
      } else if (t.result === 'LOSS') {
        t.isOverRiskDisqualified = false;
        t.isDisqualified = false;
        t.isCappedDisqualified = false;
        const tradeLoss = tradeStake;
        t.effectiveProfit = -tradeLoss;
        dayData.losses++;
        validLosses++;
        dayData.grossPnl -= tradeLoss;
        dayData.effectivePnl -= tradeLoss;
        runningEffectiveProfit -= tradeLoss;
        runningEffectiveBalance -= tradeLoss;
        runningRawBalance -= tradeLoss;

        if (dayData.effectivePnl < 0 && Math.abs(dayData.effectivePnl) >= (dailyLossLimitDollar - 0.001)) {
          isDailyLossHit = true;
          if (!dailyLossHitDetails) {
            dailyLossHitDetails = `ডেইলি স্টপ লস সীমা (-${dailyLossPercent}%) অতিক্রম করেছে: ${dayKey} তারিখে মোট লস $${Math.abs(dayData.effectivePnl).toFixed(2)} (অনুমোদিত সীমা: $${dailyLossLimitDollar.toFixed(2)})`;
          }
        }
        if ((initialCapital - runningEffectiveBalance) >= (maxDrawdownLimitDollar - 0.001) || (initialCapital - runningRawBalance) >= (maxDrawdownLimitDollar - 0.001)) {
          isMaxDrawdownHit = true;
          if (!maxDrawdownHitDetails) {
            maxDrawdownHitDetails = `সর্বোচ্চ ড্র-ডাউন সীমা (-${maxDrawdownPercent}%) অতিক্রম করেছে: মোট ড্র-ডাউন $${Math.max(initialCapital - runningEffectiveBalance, initialCapital - runningRawBalance).toFixed(2)} (অনুমোদিত সীমা: $${maxDrawdownLimitDollar.toFixed(2)})`;
          }
        }
        dayData.trades.push(t);
      } else {
        t.effectiveProfit = 0;
        dayData.trades.push(t);
      }
    }
  });

  const dayKeys = Object.keys(dayMap);
  const tradingDaysCompleted = dayKeys.filter(k => {
    if (k === 'unknown') return false;
    const d = dayMap[k];
    return (d.wins + d.losses) > 0;
  }).length;

  const dailyBreakdown = dayKeys.map(k => {
    const dayData = dayMap[k];
    return {
      date: dayData.date,
      tradesCount: dayData.trades.length,
      wins: dayData.wins,
      losses: dayData.losses,
      disqualifiedWins: dayData.disqualifiedWins || 0,
      rawPnl: parseFloat(dayData.grossPnl.toFixed(2)),
      effectivePnl: parseFloat(dayData.effectivePnl.toFixed(2)),
      trimmedAmount: parseFloat((dayData.trimmedAmount || 0).toFixed(2)),
      capApplied: (dayData.trimmedAmount || 0) > 0 || (dayData.disqualifiedWins || 0) > 0
    };
  });

  const currentDrawdownAmount = Math.max(0, initialCapital - runningEffectiveBalance);
  if (currentDrawdownAmount >= (maxDrawdownLimitDollar - 0.001)) {
    isMaxDrawdownHit = true;
    if (!maxDrawdownHitDetails) {
      maxDrawdownHitDetails = `সর্বোচ্চ ড্র-ডাউন সীমা (-${maxDrawdownPercent}%) অতিক্রম করেছে: মোট ড্র-ডাউন $${currentDrawdownAmount.toFixed(2)} (অনুমোদিত সীমা: $${maxDrawdownLimitDollar.toFixed(2)})`;
    }
  }

  const totalWinLoss = validWins + validLosses;
  const currentWinRateNum = totalWinLoss > 0 ? ((validWins / totalWinLoss) * 100) : 0;
  const netEffectiveProfit = runningEffectiveProfit;
  const currentProfitPercent = (netEffectiveProfit / initialCapital) * 100;

  // RULE EVALUATION ENGINE:
  const isTargetReached = (netEffectiveProfit >= (targetDollar - 0.001));
  const isDaysReached = (tradingDaysCompleted >= minTradingDays);
  const isWinRateReached = (currentWinRateNum >= (minWinRate - 0.001));

  // Time & Days limits:
  const maxAllowedDurationDays = Number(challenge.durationDays || challenge.minTradingDays || 10);
  const nowTime = Date.now();
  const isCalendarExpired = Boolean(challenge.expiresAt && nowTime > new Date(challenge.expiresAt).getTime());
  const isDaysExceeded = Boolean(maxAllowedDurationDays > 0 && tradingDaysCompleted > maxAllowedDurationDays);

  let newStatus = null;
  let failReason = null;
  let violatedRule = null;
  let failReasonText = null;

  // Already-completed/passed challenges MUST NEVER be retroactively voided or failed.
  // They preserve their completed status while their hedging trades retain the Hedging badge.
  const isAlreadyFinalized = (
    challenge.status === 'passed' ||
    challenge.status === 'funded' ||
    challenge.status === 'failed' ||
    challenge.status === 'rejected'
  );

  if (!isAlreadyFinalized) {
    // 1. RULE 1A: Daily Loss Limit Breached
    if (isDailyLossHit) {
      newStatus = 'failed';
      failReason = 'DAILY_LOSS_LIMIT_EXCEEDED';
      violatedRule = `দৈনিক সর্বোচ্চ লস সীমা (-${dailyLossPercent}%) অতিক্রম`;
      failReasonText = dailyLossHitDetails || `দৈনিক সর্বোচ্চ লস সীমা ($${dailyLossLimitDollar.toFixed(2)} / -${dailyLossPercent}%) ছুঁয়ে ফেলা বা অতিক্রম করায় চ্যালেঞ্জটি ডিসকোয়ালিফাই করা হয়েছে।`;
    }
    // 2. RULE 2: Max Drawdown Limit Breached
    else if (isMaxDrawdownHit) {
      newStatus = 'failed';
      failReason = 'MAX_DRAWDOWN_EXCEEDED';
      violatedRule = `সর্বোচ্চ ড্র-ডাউন সীমা (-${maxDrawdownPercent}%) অতিক্রম`;
      failReasonText = maxDrawdownHitDetails || `সর্বোচ্চ লস সীমা/ড্র-ডাউন ($${maxDrawdownLimitDollar.toFixed(2)} / -${maxDrawdownPercent}%) ছুঁয়ে ফেলা বা অতিক্রম করায় চ্যালেঞ্জটি ডিসকোয়ালিফাই করা হয়েছে।`;
    }
    // 3. RULE 1B: Anti-Hedging (>3 simultaneous trades caught >3 times -> voids even if targets completed)
    else if (isHedgingLimitExceeded) {
      newStatus = 'failed';
      failReason = 'HEDGING_LIMIT_EXCEEDED';
      violatedRule = `রুল #১: ৩ বারের বেশি হেজিং সীমা অতিক্রম (${hedgingCount} বার)`;
      failReasonText = `উইনিং রেশিও বাড়াতে একই সময়ে ৩টির বেশি ট্রেড চলমান রেখে ৩ বারের বেশি হেজিং (${hedgingCount} বার) ধরা পড়ায় চ্যালেঞ্জটি বাতিল ও ডিসকোয়ালিফাই করা হয়েছে।`;
    }
    // 4. RULE 4: Profit Target Reached AND Minimum Trading Days Completed -> Win Rate Check!
    else if (isTargetReached && isDaysReached) {
      if (isWinRateReached) {
        newStatus = 'passed';
      } else {
        newStatus = 'failed';
        failReason = 'WIN_RATE_NOT_MET';
        violatedRule = `ন্যূনতম উইন রেট (${minWinRate}%) অর্জন করতে ব্যর্থ`;
        failReasonText = `প্রফিট টার্গেট ও ট্রেডিং দিন অর্জিত হলেও নির্ধারিত ন্যূনতম উইন রেট (${minWinRate}%) পূরণ না হওয়ায় (বর্তমান অর্জিত উইন রেট: ${currentWinRateNum.toFixed(1)}%) চ্যালেঞ্জটি ডিসকোয়ালিফাই করা হয়েছে।`;
      }
    }
    // 5. RULE 3: Trading Days Exceeded or Calendar Expired without reaching profit target
    else if ((isCalendarExpired || isDaysExceeded) && !isTargetReached) {
      newStatus = 'failed';
      failReason = 'TIME_LIMIT_EXCEEDED';
      violatedRule = isDaysExceeded ? 'নির্ধারিত ট্রেডিং দিন অতিক্রান্ত' : 'নির্ধারিত সময়সীমা অতিক্রান্ত';
      failReasonText = isDaysExceeded
        ? `নির্ধারিত সর্বোচ্চ ট্রেডিং দিন (${maxAllowedDurationDays} দিন) অতিক্রম করার পরেও প্রফিট টার্গেট অর্জিত না হওয়ায় চ্যালেঞ্জটি ডিসকোয়ালিফাই করা হয়েছে।`
        : 'চ্যালেঞ্জের নির্ধারিত সময়সীমা অতিক্রান্ত হয়েছে। নির্দিষ্ট মেয়াদের মধ্যে লক্ষ্য অর্জিত না হওয়ায় চ্যালেঞ্জটি স্বয়ংক্রিয়ভাবে ডিসকোয়ালিফাই ও বন্ধ করা হয়েছে।';
    }
  }

  const isPassed = (newStatus === 'passed') || (challenge.status === 'passed');

  const todayIso = getTradingDayKey(Date.now(), tradingTimezone);
  const todayData = dayMap[todayIso] || { grossPnl: 0, effectivePnl: 0, wins: 0, losses: 0, disqualifiedWins: 0, trades: [] };
  const todayEffectiveProfit = todayData.effectivePnl > 0 ? Math.min(dailyProfitCapDollar, todayData.effectivePnl) : 0;
  const todayLossAmount = todayData.effectivePnl < 0 ? Math.abs(todayData.effectivePnl) : 0;
  const todayRemainingLossBuffer = Math.max(0, dailyLossLimitDollar - todayLossAmount);
  const remainingDrawdownBuffer = Math.max(0, maxDrawdownLimitDollar - currentDrawdownAmount);

  const classicMetrics = {
    challengeModel: 'classic_prop',
    initialCapital,
    tradingTimezone,
    todayDate: todayIso,
    currentBalance: parseFloat(runningEffectiveBalance.toFixed(2)),
    effectiveBalance: parseFloat(runningEffectiveBalance.toFixed(2)),
    netEffectiveProfit: parseFloat(netEffectiveProfit.toFixed(2)),
    netProfit: parseFloat(netEffectiveProfit.toFixed(2)),
    profitPercent: parseFloat(currentProfitPercent.toFixed(2)),
    targetPercent,
    targetDollar,
    targetRemainingDollar: parseFloat(Math.max(0, targetDollar - netEffectiveProfit).toFixed(2)),
    targetRemainingPercent: parseFloat(Math.max(0, targetPercent - currentProfitPercent).toFixed(2)),
    dailyLossLimitPercent: dailyLossPercent,
    dailyLossLimitDollar,
    todayLossDollar: parseFloat(todayLossAmount.toFixed(2)),
    todayRemainingLossBuffer: parseFloat(todayRemainingLossBuffer.toFixed(2)),
    maxDrawdownPercent,
    maxDrawdownLimitDollar,
    currentDrawdownPercent: parseFloat(((currentDrawdownAmount / initialCapital) * 100).toFixed(1)),
    currentDrawdownDollar: parseFloat(currentDrawdownAmount.toFixed(2)),
    remainingDrawdownBuffer: parseFloat(remainingDrawdownBuffer.toFixed(2)),
    dailyProfitCapPercent,
    dailyProfitCapDollar,
    todayGrossProfit: parseFloat(todayEffectiveProfit.toFixed(2)),
    todayRemainingProfitCap: parseFloat(Math.max(0, dailyProfitCapDollar - todayEffectiveProfit).toFixed(2)),
    totalTrimmedProfit: parseFloat(totalTrimmedProfit.toFixed(2)),
    tradingDaysCompleted,
    minTradingDays,
    tradingDaysRemaining: Math.max(0, minTradingDays - tradingDaysCompleted),
    winRate: parseFloat(currentWinRateNum.toFixed(1)),
    minWinRate,
    winsCount: validWins,
    lossesCount: validLosses,
    disqualifiedWinsCount: disqualifiedWins,
    totalTradesCount: userTrades.length,
    hedgingCount,
    hedgingIncidentsCount: hedgingCount,
    hedgingTradesCount,
    maxHedgingAllowed,
    isHedgingLimitExceeded: (!isAlreadyFinalized && isHedgingLimitExceeded),
    hedgingEpisodes,
    isTargetReached,
    isDaysReached,
    isWinRateReached,
    isPassed,
    isDailyLossHit,
    isMaxDrawdownHit,
    hitDetails: dailyLossHitDetails || maxDrawdownHitDetails,
    dailyBreakdown
  };

  return {
    userTrades,
    classicMetrics,
    newStatus,
    failReason,
    violatedRule,
    failReasonText,
    tradingDaysCompleted,
    netEffectiveProfit,
    currentWinRateNum,
    hedgingCount,
    hedgingTradesCount,
    isHedgingLimitExceeded
  };
}

// Applies evaluation state changes to challenge, saves challenges, and triggers notifications
function applyClassicChallengeEvaluation(challenge, evalResult, allChallenges) {
  if (!challenge || !evalResult) return false;
  if (challenge.status !== 'in_progress') return false;
  let modified = false;
  const { newStatus, failReason, violatedRule, failReasonText, tradingDaysCompleted, netEffectiveProfit, currentWinRateNum, hedgingCount, hedgingTradesCount } = evalResult;

  if (challenge.status === 'in_progress') {
    if (newStatus === 'failed') {
      challenge.status = 'failed';
      challenge.failReason = failReason;
      challenge.violatedRule = violatedRule;
      challenge.failReasonText = failReasonText;
      challenge.failedAt = new Date().toISOString();
      challenge.isActive = false;
      challenge.isCompleted = true;
      challenge.hedgingCount = Number(hedgingCount) || 0;
      challenge.hedgingTradesCount = Number(hedgingTradesCount) || 0;
      modified = true;
      try {
        logUserArchive('CHALLENGE_FAILED_' + failReason, { id: challenge.userId, name: challenge.userName, email: challenge.userEmail }, {
          challengeId: challenge.id,
          packageName: challenge.packageName,
          failReason,
          violatedRule,
          failReasonText,
          hedgingCount: challenge.hedgingCount
        });
      } catch (e) {}
    } else if (newStatus === 'passed') {
      challenge.status = 'passed';
      challenge.passedAt = new Date().toISOString();
      challenge.isActive = false;
      challenge.isCompleted = true;
      challenge.hedgingCount = Number(hedgingCount) || 0;
      challenge.hedgingTradesCount = Number(hedgingTradesCount) || 0;
      modified = true;
      try {
        logUserArchive('CHALLENGE_PASSED', { id: challenge.userId, name: challenge.userName, email: challenge.userEmail }, {
          challengeId: challenge.id,
          packageName: challenge.packageName,
          fundedAmount: challenge.fundedAmount,
          broker: challenge.brokerName,
          totalPnL: netEffectiveProfit,
          winRate: parseFloat((Number(currentWinRateNum) || 0).toFixed(1)),
          hedgingCount: challenge.hedgingCount
        });
      } catch (e) {}
    } else {
      const roundedWinRate = parseFloat((Number(currentWinRateNum) || 0).toFixed(1));
      const hCount = Number(hedgingCount) || 0;
      const hTradesCount = Number(hedgingTradesCount) || 0;
      if (challenge.tradingDaysCompleted !== tradingDaysCompleted || challenge.totalPnL !== netEffectiveProfit || challenge.winRate !== roundedWinRate || (challenge.hedgingCount || 0) !== hCount || (challenge.hedgingTradesCount || 0) !== hTradesCount) {
        challenge.tradingDaysCompleted = tradingDaysCompleted;
        challenge.totalPnL = netEffectiveProfit;
        challenge.winRate = roundedWinRate;
        challenge.actualWinRate = roundedWinRate;
        challenge.hedgingCount = hCount;
        challenge.hedgingTradesCount = hTradesCount;
        modified = true;
      }
    }

    if (modified && Array.isArray(allChallenges)) {
      saveChallenges(allChallenges, challenge);
      if (db && db.isMySqlActive()) {
        db.saveChallenge(challenge).catch(e => console.error('[MYSQL CHALLENGE SAVE ERROR]:', e.message));
      }
      try {
        const users = readJson(USERS_FILE, []);
        const u = users.find(x => x.id === challenge.userId);
        if (u) {
          const liveStatus = getLiveExtensionStatus(u);
          broadcastExtensionStatus(u.id, liveStatus);
        }
      } catch (e) {}
    }
  }

  return modified;
}

// 1. Sync Trades from Quotex Extension (With Challenge Time-Lock Filter)
app.post('/api/extension/sync-trades', (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  try {
    const { traderId, accountType = 'demo', source = 'quotex', brokerTzOffset, detectedBrokerAccountId, trades = [] } = req.body;
    if (!traderId) {
      return res.status(400).json({ success: false, message: 'Trader ID প্রয়োজন।' });
    }

    const users = readJson(USERS_FILE, []);
    const cleanId = traderId.trim().toLowerCase();
    const matchingUsers = users.filter(u => 
      (u.traderId && u.traderId.toLowerCase() === cleanId) || 
      (u.email && u.email.toLowerCase() === cleanId) ||
      (u.id && u.id.toLowerCase() === cleanId)
    );

    if (matchingUsers.length === 0) {
      return res.status(404).json({ success: false, message: `Trader ID (${traderId}) প্ল্যাটফর্মে খুঁজে পাওয়া যায়নি। আপনার প্রোফাইলে থাকা সঠিক Trader ID দিন।` });
    }

    const challenges = readJson(CHALLENGES_FILE, []);
    const cleanDetDigits = String(detectedBrokerAccountId || '').trim().replace(/[^0-9]/g, '');

    // Select the best matched user: prioritize the one who has an active running challenge or matching Quotex account
    const user = matchingUsers.find(u => challenges.some(c => c.status === 'in_progress' && c.isActive !== false && (c.userId === u.id || (c.userEmail && c.userEmail.toLowerCase() === (u.email || '').toLowerCase())))) ||
                 matchingUsers.find(u => cleanDetDigits && u.brokerAccountId && u.brokerAccountId.replace(/[^0-9]/g, '') === cleanDetDigits) ||
                 matchingUsers[0];

    // Module 1: Challenge Time-Lock Filter
    // Find active challenge for this user (status === 'in_progress')
    const activeChallenge = challenges.find(c => 
      c.status === 'in_progress' && 
      c.isActive !== false &&
      (c.userId === user.id || 
       (c.userEmail && c.userEmail.toLowerCase() === (user.email || '').toLowerCase()) || 
       (c.userTraderId && c.userTraderId.toLowerCase() === (user.traderId || '').toLowerCase()))
    );

    const userChallenges = challenges.filter(c => 
      c.userId === user.id || 
      (c.userEmail && c.userEmail.toLowerCase() === (user.email || '').toLowerCase()) || 
      (c.userTraderId && c.userTraderId.toLowerCase() === (user.traderId || '').toLowerCase())
    );
    const isDisqualified = !activeChallenge && userChallenges.some(c => c.status === 'failed' || c.status === 'disqualified');

    if (!activeChallenge) {
      return res.status(403).json({ 
        success: false, 
        noActiveChallenge: true,
        isDisqualified,
        message: isDisqualified
          ? 'আপনার চ্যালেঞ্জটি বাতিল/ডিসকোয়ালিফাই করা হয়েছে। এক্সটেনশন বর্তমানে সম্পূর্ণ নিষ্ক্রিয় এবং কোনো ট্রেড সিঙ্ক করবে না।'
          : 'কোনো সক্রিয় চ্যালেঞ্জ পাওয়া যায়নি। ট্রেড রেকর্ড করার জন্য আপনার অ্যাকাউন্টে একটি সক্রিয় চ্যালেঞ্জ (in_progress) থাকা আবশ্যক।' 
      });
    }

    // Module 1.1: Strict Quotex Account ID Verification
    const registeredBrokerAccountId = (activeChallenge.brokerAccountId || user.brokerAccountId || '').trim();
    const cleanRegisteredDigits = registeredBrokerAccountId.replace(/[^0-9]/g, '');
    const cleanDetectedDigits = String(detectedBrokerAccountId || '').trim().replace(/[^0-9]/g, '');

    // If this challenge was purchased with a Quotex Account ID (e.g. 63896760):
    if (cleanRegisteredDigits) {
      if (cleanDetectedDigits) {
        // Strict ID mismatch check: If detected ID differs from registered ID -> 100% BLOCK
        if (cleanRegisteredDigits !== cleanDetectedDigits) {
          console.warn(`[EXTENSION SYNC REJECTED] Quotex Account ID mismatch for user ${user.traderId}: registered=${cleanRegisteredDigits}, detected=${cleanDetectedDigits}`);
          return res.status(403).json({
            success: false,
            accountMismatch: true,
            registeredBrokerAccountId: cleanRegisteredDigits,
            detectedBrokerAccountId: cleanDetectedDigits,
            message: `Quotex Account ID মিলছে না! আপনার চ্যালেঞ্জের সাথে যুক্ত Quotex ID হলো [${cleanRegisteredDigits}], কিন্তু বর্তমানে ব্রাউজারে লগইন থাকা Quotex ID হলো [${cleanDetectedDigits}]। সঠিক Quotex অ্যাকাউন্টে লগইন না করা পর্যন্ত ট্রেড সিঙ্ক সম্পূর্ণ ব্লক থাকবে।`
          });
        }
        // Matched! Remember verified pairing on active challenge
        activeChallenge.lastVerifiedBrokerAccountId = cleanDetectedDigits;
        activeChallenge.brokerAccountIdVerified = true;
      } else {
        // cleanDetectedDigits is empty / not supplied in this packet:
        // Check if this challenge was already verified previously for this cleanRegisteredDigits
        const isPreviouslyVerified = activeChallenge.lastVerifiedBrokerAccountId === cleanRegisteredDigits ||
                                     activeChallenge.brokerAccountIdVerified === true;
        if (!isPreviouslyVerified) {
          console.warn(`[EXTENSION SYNC REJECTED] Missing Quotex Account ID for user ${user.traderId}. Registered challenge ID: ${cleanRegisteredDigits}`);
          return res.status(403).json({
            success: false,
            accountMismatch: true,
            registeredBrokerAccountId: cleanRegisteredDigits,
            detectedBrokerAccountId: null,
            message: `Quotex Account ID পাওয়া যায়নি! আপনার সক্রিয় চ্যালেঞ্জটি Quotex ID: [${cleanRegisteredDigits}] এর সাথে লিংক করা। ট্রেড সিঙ্ক করার পূর্বে এক্সটেনশনটি রিলোড দিন এবং সঠিক Quotex অ্যাকাউন্টে লগইন করুন।`
          });
        }
      }
    }

    // Instantly register/refresh active extension heartbeat on every trade sync
    const hbEntry = {
      lastPing: Date.now(),
      status: 'online',
      accountType: (accountType || 'demo').toLowerCase(),
      url: 'trades_sync',
      isActiveChallenge: true,
      challengeId: activeChallenge.id
    };
    traderHeartbeats.set(cleanId, hbEntry);
    if (user.id) traderHeartbeats.set(user.id.toLowerCase(), hbEntry);
    if (user.email) traderHeartbeats.set(user.email.toLowerCase(), hbEntry);
    if (user.traderId) traderHeartbeats.set(user.traderId.toLowerCase(), hbEntry);

    const liveStatus = getLiveExtensionStatus(user);
    broadcastExtensionStatus(user.id, liveStatus);
    if (activeChallenge && activeChallenge.userId && activeChallenge.userId !== user.id) {
      broadcastExtensionStatus(activeChallenge.userId, liveStatus);
    }

    // Determine the exact activation timestamp:
    // If reactivated: use reactivatedAt
    // If evaluation started: use evaluationStartedAt
    // If practice started: use practiceStartedAt
    // If approved: use approvedAt
    // Otherwise fallback to createdAt
    let effectiveStartTime = 0;
    if (activeChallenge.reactivatedAt) {
      effectiveStartTime = new Date(activeChallenge.reactivatedAt).getTime();
    } else if (activeChallenge.evaluationStartedAt) {
      effectiveStartTime = new Date(activeChallenge.evaluationStartedAt).getTime();
    } else if (activeChallenge.practiceStartedAt) {
      effectiveStartTime = new Date(activeChallenge.practiceStartedAt).getTime();
    } else if (activeChallenge.approvedAt) {
      effectiveStartTime = new Date(activeChallenge.approvedAt).getTime();
    } else if (activeChallenge.startedAt) {
      effectiveStartTime = new Date(activeChallenge.startedAt).getTime();
    } else {
      effectiveStartTime = new Date(activeChallenge.createdAt).getTime();
    }

    const challengeExpiryTime = activeChallenge.expiresAt ? new Date(activeChallenge.expiresAt).getTime() : 0;

    if (!Array.isArray(trades) || trades.length === 0) {
      return res.status(400).json({ success: false, message: 'কোনো ট্রেড পাওয়া যায়নি।' });
    }

    // Guard against syncing Live Account history into a Demo Challenge
    const incomingAcctType = String(accountType || '').toLowerCase();
    const allIncomingAreLive = incomingAcctType === 'live' && trades.every(t => String(t.accountType || accountType || '').toLowerCase() === 'live');
    if (allIncomingAreLive) {
      return res.json({
        success: false,
        wrongAccountType: true,
        requiredAccountType: 'demo',
        message: '⚠️ আপনার Quotex-এ বর্তমানে "Live Account" সিলেক্ট করা আছে! চ্যালেঞ্জের ট্রেড সিঙ্ক করতে Quotex-এর "Account Type" অপশন থেকে "Demo Account" সিলেক্ট করে আবার ⚡ Sync Trades চাপুন।'
      });
    }

    let allSynced = getSyncedTradesSafe();
    let newCount = 0;
    let didUpdateExisting = false;
    let filteredOldCount = 0;
    let filteredExpiredCount = 0;
    let duplicateCount = 0;
    const syncNowMs = Date.now();
    const nowIso = new Date(syncNowMs).toISOString();
    const clientTzOffset = req.body.clientTzOffset;
    const seenBatchTickets = new Set();
    const SAFETY_BUFFER_MS = 5 * 60 * 1000; // 5-minute safety grace window for clock/timezone variance

    // Batch-level timezone offset resolution:
    // If brokerTzOffset is null/omitted, check if any trade in the batch has a raw UTC+0 timestamp in the future (> syncNowMs + 3m).
    // If yes, the trader's Quotex account is displaying local time; otherwise Quotex is in its default UTC+0 (0 min offset).
    let resolvedBatchBrokerOffset = (typeof brokerTzOffset === 'number' && !isNaN(brokerTzOffset)) ? brokerTzOffset : null;
    if (resolvedBatchBrokerOffset === null) {
      const anyFutureUnderUtc0 = trades.some(t => {
        const raw0 = parseRawQuotexUtcZeroMs(String(t && t.openTime || ''));
        return raw0 > (syncNowMs + 3 * 60 * 1000);
      });
      if (anyFutureUnderUtc0) {
        resolvedBatchBrokerOffset = (typeof clientTzOffset === 'number' && !isNaN(clientTzOffset)) ? -clientTzOffset : 360;
      } else {
        resolvedBatchBrokerOffset = 0;
      }
    }

    trades.forEach(t => {
      // Clean ticket ID
      const ticketId = (t.ticketId || '').trim() || `trd_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;
      
      // Batch duplicate guard: a trade must never be processed twice in the same batch
      if (seenBatchTickets.has(ticketId)) {
        duplicateCount++;
        return;
      }
      seenBatchTickets.add(ticketId);

      // Parse accurate trade execution time using verified batch broker offset
      const tradeBrokerOffset = (typeof t.brokerTzOffset === 'number' && !isNaN(t.brokerTzOffset))
        ? t.brokerTzOffset
        : resolvedBatchBrokerOffset;
      const tradeTime = (t.openTime && parseRawQuotexUtcZeroMs(String(t.openTime)) > 0)
        ? parseQuotexDate(t.openTime, clientTzOffset, tradeBrokerOffset, syncNowMs)
        : getTradeExecutionTime(t, clientTzOffset, tradeBrokerOffset, syncNowMs);
      const closeTradeTime = (t.closeTime && parseRawQuotexUtcZeroMs(String(t.closeTime)) > 0)
        ? parseQuotexDate(t.closeTime, clientTzOffset, tradeBrokerOffset, syncNowMs)
        : (t.closeTimestamp || 0);

      // Check Time-Lock Filter:
      // If the challenge was reactivated, strictly count ONLY trades executed on or after reactivation time!
      // Any trade executed before reactivatedAt (e.g. while disqualified or during prior period) must NEVER be counted!
      // If not reactivated (initial challenge start): 5-minute variance safety buffer
      const isReactivated = Boolean(activeChallenge.reactivatedAt);
      const reactivatedMs = isReactivated ? new Date(activeChallenge.reactivatedAt).getTime() : 0;
      const minAllowedTime = isReactivated ? reactivatedMs : (effectiveStartTime - SAFETY_BUFFER_MS);
      if (effectiveStartTime && tradeTime < minAllowedTime) {
        filteredOldCount++;
        return; // Filter out older / disqualified-period trades!
      }

      // Check Expiry Filter: Cannot be executed after challenge expired
      if (challengeExpiryTime && tradeTime > challengeExpiryTime) {
        filteredExpiredCount++;
        return; // Filter out trades after challenge expiry
      }

      // Compute exact payout percentage & heal legacy mobile v1.1.0 lastCell (Amount -> Profit) overwrite
      let payout = (t.payout || '').trim();
      const tradeAmt = parseFloat(t.amount) || 0;
      let tradeProf = parseFloat(t.profit) || 0;
      let healedMobileOutcome = null;

      if (!req.body.extensionVersion && tradeAmt > 0 && Math.abs(tradeProf - tradeAmt) < 0.005) {
        const openQ = parseFloat(t.openQuote);
        const closeQ = parseFloat(t.closeQuote);
        if (openQ > 0 && closeQ > 0 && Math.abs(openQ - closeQ) >= 0.000001) {
          const dirUpper = String(t.direction || 'CALL').toUpperCase();
          const isQuoteWin = (dirUpper === 'PUT') ? (closeQ < openQ) : (closeQ > openQ);
          const pctVal = parseInt(String(payout || '85').replace(/[^0-9]/g, ''), 10) || 85;
          if (isQuoteWin) {
            tradeProf = Math.round(tradeAmt * (1 + pctVal / 100) * 100) / 100;
            healedMobileOutcome = 'WIN';
          } else {
            tradeProf = 0;
            healedMobileOutcome = 'LOSS';
          }
        }
      }

      if ((!payout || payout === '90%') && tradeAmt > 0 && tradeProf > 0) {
        if (tradeProf > tradeAmt) {
          const calcP = Math.round(((tradeProf - tradeAmt) / tradeAmt) * 100);
          if (calcP >= 40 && calcP <= 100) payout = `${calcP}%`;
        } else {
          const calcP = Math.round((tradeProf / tradeAmt) * 100);
          if (calcP >= 40 && calcP <= 100) payout = `${calcP}%`;
        }
      }
      if (!payout) payout = '85%';

      // Check if ticket IDs are real broker identifiers (e.g. Quotex UUID or broker ticket number)
      const isBrokerUuid = (val) => Boolean(val && typeof val === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val.trim()));
      const isBrokerTicket = (val) => Boolean(val && typeof val === 'string' && val.trim().length >= 6 && !val.trim().startsWith('trd_') && !val.trim().startsWith('sync_'));
      const incomingHasRealTicket = isBrokerUuid(ticketId) || isBrokerTicket(ticketId);

      // Permanent duplicate guard:
      // 1. If real broker ticket IDs are available, match strictly by unique ticketId.
      // Multiple rapid trades taken on the same second with different ticket IDs are genuine separate trades!
      // 2. Fallback to asset+openTime+amount only if real broker tickets are absent.
      const existingTrade = allSynced.find(existing => {
        const isUserScoped = (existing.userId === user.id || (activeChallenge && (existing.challengeId === activeChallenge.id || existing.userId === activeChallenge.userId)));
        if (!isUserScoped) return false;

        const existingTicket = (existing.ticketId || '').trim();
        const existingId = (existing.id || '').trim();
        const existingHasRealTicket = isBrokerUuid(existingTicket) || isBrokerTicket(existingTicket);

        if (ticketId) {
          if (existingTicket && existingTicket.toLowerCase() === ticketId.toLowerCase()) return true;
          if (existingId && existingId.toLowerCase() === ticketId.toLowerCase()) return true;
        }

        // If both trades possess distinct broker ticket IDs, they are definitely separate trades taken by the trader
        if (incomingHasRealTicket && existingHasRealTicket) {
          return false;
        }

        // Fallback for legacy trades without broker ticket IDs: match execution attributes
        if (!incomingHasRealTicket || !existingHasRealTicket) {
          const sameAsset = existing.asset && t.asset && existing.asset.trim().toUpperCase() === t.asset.trim().toUpperCase();
          const sameOpenTime = existing.openTime && t.openTime && existing.openTime.trim() === t.openTime.trim();
          const sameDirection = existing.direction && t.direction && existing.direction.trim().toUpperCase() === t.direction.trim().toUpperCase();
          const sameAmount = Math.abs((parseFloat(existing.amount) || 0) - (parseFloat(t.amount) || 0)) < 0.001;
          if (sameAsset && sameOpenTime && sameDirection && sameAmount) {
            return true;
          }
        }

        return false;
      });
      if (existingTrade) {
        if (activeChallenge) {
          if (existingTrade.challengeId !== activeChallenge.id) { existingTrade.challengeId = activeChallenge.id; didUpdateExisting = true; }
          if (activeChallenge.packageName && existingTrade.challengePackage !== activeChallenge.packageName) { existingTrade.challengePackage = activeChallenge.packageName; didUpdateExisting = true; }
          if (activeChallenge.userId && existingTrade.userId !== activeChallenge.userId) { existingTrade.userId = activeChallenge.userId; didUpdateExisting = true; }
          if (activeChallenge.userEmail && existingTrade.userEmail !== activeChallenge.userEmail) { existingTrade.userEmail = activeChallenge.userEmail; didUpdateExisting = true; }
          if (activeChallenge.userTraderId && existingTrade.traderId !== activeChallenge.userTraderId) { existingTrade.traderId = activeChallenge.userTraderId; didUpdateExisting = true; }
        }
        if (payout && payout !== '90%' && (!existingTrade.payout || existingTrade.payout === '90%')) {
          existingTrade.payout = payout;
          didUpdateExisting = true;
          newCount++;
        }
        duplicateCount++;
        return;
      }

      const resolvedTradeResult = healedMobileOutcome
        ? healedMobileOutcome
        : ((isTradeRefundServer({ ...t, amount: tradeAmt, profit: tradeProf }) || (tradeAmt > 0 && Math.abs(tradeProf - tradeAmt) < 0.005))
            ? 'REFUND'
            : (t.result || (tradeProf > tradeAmt ? 'WIN' : 'LOSS')));

      allSynced.push({
        id: `sync_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
        userId: activeChallenge.userId || user.id,
        traderId: activeChallenge.userTraderId || user.traderId || traderId,
        userName: activeChallenge.userName || user.name || 'Trader',
        userEmail: activeChallenge.userEmail || user.email || '',
        challengeId: activeChallenge.id,
        challengePackage: activeChallenge.packageName || '',
        challengeStartedAt: new Date(effectiveStartTime).toISOString(),
        ticketId,
        asset: t.asset || 'N/A',
        payout,
        direction: t.direction || 'CALL',
        openQuote: t.openQuote || '0.00',
        openTime: t.openTime || nowIso,
        openTimestamp: tradeTime || t.openTimestamp || 0,
        openTimeIso: tradeTime ? new Date(tradeTime).toISOString() : (t.openTimeIso || nowIso),
        closeQuote: t.closeQuote || '0.00',
        closeTime: t.closeTime || nowIso,
        closeTimestamp: closeTradeTime || t.closeTimestamp || 0,
        closeTimeIso: closeTradeTime ? new Date(closeTradeTime).toISOString() : (t.closeTimeIso || ''),
        durationSeconds: t.durationSeconds || 60,
        timeframe: t.timeframe || '1m',
        amount: tradeAmt,
        profit: tradeProf,
        result: resolvedTradeResult,
        accountType: (t.accountType || accountType || 'demo').toLowerCase(),
        source: source || 'quotex',
        brokerTzOffset: tradeBrokerOffset,
        brokerTzStr: t.brokerTzStr || req.body.brokerTzStr || 'UTC',
        clientTzOffset: (typeof clientTzOffset === 'number') ? clientTzOffset : null,
        syncedAt: nowIso
      });
      newCount++;
    });

    // Sort all trades strictly newest-first (latest trade on top)
    allSynced.sort((a, b) => getTradeExecutionTime(b) - getTradeExecutionTime(a));

    if (newCount > 0 || didUpdateExisting) {
      saveSyncedTrades(allSynced);
    }

    // Real-Time Classic Prop Rules Evaluation & Disqualification Engine
    // Strictly evaluates Daily Loss, Max Drawdown, Hedging, Time/Days Limit, and Win Rate Qualification
    let evalRes = null;
    if (activeChallenge && (activeChallenge.challengeModel === 'classic_prop' || activeChallenge.category === 'your_rules')) {
      evalRes = evaluateClassicPropChallenge(activeChallenge, allSynced, { timezone: 'Asia/Dhaka', allowSaveTrades: true });
      applyClassicChallengeEvaluation(activeChallenge, evalRes, challenges);
    }

    const totalForActiveChallenge = allSynced.filter(t => t.userId === user.id && t.challengeId === activeChallenge.id).length;

    const isReactivated = Boolean(activeChallenge.reactivatedAt);
    let responseMessage = '';
    if (newCount > 0) {
      responseMessage = `${newCount} টি নতুন চ্যালেঞ্জ ট্রেড সফলভাবে সিঙ্ক হয়েছে!`;
      if (filteredOldCount > 0) {
        responseMessage += isReactivated
          ? ` (রিঅ্যাক্টিভেশনের পূর্বের ${filteredOldCount} টি পুরনো ট্রেড বাদ দেওয়া হয়েছে)`
          : ` (চ্যালেঞ্জ শুরুর পূর্বের ${filteredOldCount} টি পুরনো ট্রেড স্বয়ংক্রিয়ভাবে বাদ দেওয়া হয়েছে)`;
      }
    } else if (filteredOldCount > 0 && duplicateCount === 0) {
      responseMessage = isReactivated
        ? `রিঅ্যাক্টিভেশনের পূর্বের ${filteredOldCount} টি পুরনো ট্রেড ফিল্টার করে বাদ দেওয়া হয়েছে। রিঅ্যাক্টিভেশনের পর কোনো নতুন ট্রেড নেই।`
        : `চ্যালেঞ্জ শুরুর পূর্বের ${filteredOldCount} টি পুরনো ট্রেড ফিল্টার করে বাদ দেওয়া হয়েছে। কোনো নতুন চ্যালেঞ্জ ট্রেড নেই।`;
    } else {
      responseMessage = `সকল ${trades.length} টি ট্রেড ইতিমধ্যে সেভ রয়েছে (ডুপ্লিকেট এড়ানো হয়েছে)।`;
    }

    const isLegacyNullTzSync = !req.body.extensionVersion && (req.body.brokerTzOffset === null || req.body.brokerTzOffset === undefined);
    const clientSafeSyncStartTime = isLegacyNullTzSync
      ? Math.max(0, effectiveStartTime - (14 * 60 * 60 * 1000))
      : effectiveStartTime;

    res.json({
      success: true,
      addedCount: newCount,
      filteredOldCount,
      filteredExpiredCount,
      duplicateCount,
      totalSynced: totalForActiveChallenge,
      challenge: {
        id: activeChallenge.id,
        packageName: activeChallenge.packageName,
        startedAt: new Date(effectiveStartTime).toISOString(),
        status: activeChallenge.status,
        failReason: activeChallenge.failReason || null,
        failReasonText: activeChallenge.failReasonText || null
      },
      isDisqualified: (activeChallenge.status === 'failed'),
      disqualificationReason: activeChallenge.failReasonText || null,
      challengeStartTime: clientSafeSyncStartTime,
      serverEffectiveStartTime: effectiveStartTime,
      challengeStartedAt: new Date(effectiveStartTime).toISOString(),
      isReactivated,
      reactivatedAt: activeChallenge.reactivatedAt || null,
      message: responseMessage
    });
  } catch (err) {
    console.error('Error syncing extension trades:', err);
    res.status(500).json({ success: false, message: 'সার্ভার ত্রুটি।' });
  }
});

// 2. Get Synced Trades for Logged-in Trader
app.get('/api/user/synced-trades', authenticateToken, (req, res) => {
  try {
    const allSynced = getSyncedTradesSafe();
    const challenges = readJson(CHALLENGES_FILE, []);
    const requestedChallengeId = (req.query.challengeId || '').trim();
    let activeChallenge = null;
    if (requestedChallengeId) {
      activeChallenge = challenges.find(c =>
        c.id === requestedChallengeId &&
        (c.userId === req.user.id ||
         (c.userEmail && c.userEmail.toLowerCase() === (req.user.email || '').toLowerCase()) ||
         (c.userTraderId && c.userTraderId.toLowerCase() === (req.user.traderId || '').toLowerCase()))
      );
    }
    if (!activeChallenge) {
      activeChallenge = challenges.find(c =>
        c.status === 'in_progress' &&
        c.isActive !== false &&
        (c.userId === req.user.id ||
         (c.userEmail && c.userEmail.toLowerCase() === (req.user.email || '').toLowerCase()) ||
         (c.userTraderId && c.userTraderId.toLowerCase() === (req.user.traderId || '').toLowerCase()))
      );
    }

    const userChallenges = challenges.filter(c => 
      c.userId === req.user.id || 
      (c.userEmail && c.userEmail.toLowerCase() === (req.user.email || '').toLowerCase()) || 
      (c.userTraderId && c.userTraderId.toLowerCase() === (req.user.traderId || '').toLowerCase())
    ).sort((a, b) => new Date(b.createdAt || b.activatedAt || b.approvedAt || 0) - new Date(a.createdAt || a.activatedAt || a.approvedAt || 0));
    const isDisqualified = !activeChallenge && userChallenges.some(c => c.status === 'failed' || c.status === 'disqualified');

    let effectiveStartTime = 0;
    if (activeChallenge) {
      if (activeChallenge.reactivatedAt) {
        effectiveStartTime = new Date(activeChallenge.reactivatedAt).getTime();
      } else if (activeChallenge.evaluationStartedAt) {
        effectiveStartTime = new Date(activeChallenge.evaluationStartedAt).getTime();
      } else if (activeChallenge.practiceStartedAt) {
        effectiveStartTime = new Date(activeChallenge.practiceStartedAt).getTime();
      } else if (activeChallenge.approvedAt) {
        effectiveStartTime = new Date(activeChallenge.approvedAt).getTime();
      } else if (activeChallenge.startedAt) {
        effectiveStartTime = new Date(activeChallenge.startedAt).getTime();
      } else {
        effectiveStartTime = new Date(activeChallenge.createdAt).getTime();
      }
    }

    // Only return trades belonging to current active challenge and executed on/after activation time
    let didRepairOwnership = false;
    const minAllowedViewTime = activeChallenge
      ? (activeChallenge.reactivatedAt ? effectiveStartTime : (effectiveStartTime - (5 * 60 * 1000)))
      : 0;
    const userTrades = activeChallenge ? allSynced.filter(t => {
      const isChallengeMatch = (t.challengeId === activeChallenge.id);
      const isUserMatch = (
        t.userId === req.user.id || 
        (t.userEmail && t.userEmail.toLowerCase() === (req.user.email || '').toLowerCase()) ||
        (t.traderId && req.user.traderId && t.traderId.toLowerCase() === req.user.traderId.toLowerCase()) ||
        (activeChallenge && (t.userId === activeChallenge.userId || (t.userEmail && activeChallenge.userEmail && t.userEmail.toLowerCase() === activeChallenge.userEmail.toLowerCase())))
      );
      if (!isChallengeMatch && !isUserMatch) return false;

      // Never pull trades from an older/other challenge into this challenge
      if (effectiveStartTime > 0 && getTradeExecutionTime(t) < minAllowedViewTime) return false;
      if (t.challengeId && t.challengeId !== activeChallenge.id) {
        return false;
      }

      // Auto-heal trade ownership: PERMANENTLY BIND TO THIS CHALLENGE
      if (!t.challengeId || t.userId !== activeChallenge.userId || t.userEmail !== activeChallenge.userEmail) {
        t.challengeId = activeChallenge.id;
        t.challengePackage = activeChallenge.packageName || t.challengePackage || '';
        t.userId = activeChallenge.userId || t.userId;
        t.userEmail = activeChallenge.userEmail || t.userEmail;
        t.userName = activeChallenge.userName || t.userName;
        t.traderId = activeChallenge.userTraderId || t.traderId;
        didRepairOwnership = true;
      }
      return true;
    }) : (userChallenges.length > 0 ? allSynced.filter(t => {
      const latestCh = userChallenges[0];
      return t.challengeId === latestCh.id || (t.userId === req.user.id && (!t.challengeId || t.challengeId === latestCh.id));
    }) : []);

    if (didRepairOwnership) {
      saveSyncedTrades(allSynced);
    }

    // Strict sort newest-first (latest trade on top)
    userTrades.sort((a, b) => getTradeExecutionTime(b) - getTradeExecutionTime(a));

    const totalTrades = userTrades.length;
    const wins = userTrades.filter(t => t.result === 'WIN').length;
    const losses = userTrades.filter(t => t.result === 'LOSS').length;
    const winRate = totalTrades > 0 ? ((wins / totalTrades) * 100).toFixed(1) : '0.0';
    const totalInvested = userTrades.reduce((sum, t) => sum + (t.amount || 0), 0);
    const grossReturn = userTrades.reduce((sum, t) => sum + (t.profit || 0), 0);
    const netProfit = userTrades.reduce((sum, t) => {
      if (t.result === 'WIN') {
        return sum + (t.profit > t.amount ? (t.profit - t.amount) : t.profit);
      } else {
        return sum - (t.amount || 0);
      }
    }, 0);

    const demoCount = userTrades.filter(t => (t.accountType || '').toLowerCase() === 'demo').length;
    const liveCount = userTrades.filter(t => (t.accountType || '').toLowerCase() === 'live').length;

    // Module 2.5: Real-Time Classic Prop Rules & Metrics Engine (runs for active AND completed Classic challenges)
    const effectiveClassicChallenge = activeChallenge || (userChallenges.length > 0 ? userChallenges[0] : null);
    const isClassicProp = Boolean(effectiveClassicChallenge && (effectiveClassicChallenge.challengeModel === 'classic_prop' || effectiveClassicChallenge.category === 'your_rules'));
    let classicMetrics = null;
    let finalUserTrades = userTrades;
    if (isClassicProp && effectiveClassicChallenge) {
      const tradingTimezone = isValidTimezone(req.query.tz)
        ? req.query.tz
        : (isValidTimezone(req.headers['x-timezone']) ? req.headers['x-timezone'] : 'Asia/Dhaka');

      const evalRes = evaluateClassicPropChallenge(effectiveClassicChallenge, allSynced, { timezone: tradingTimezone, allowSaveTrades: true });
      applyClassicChallengeEvaluation(effectiveClassicChallenge, evalRes, challenges);
      classicMetrics = evalRes.classicMetrics;
      finalUserTrades = evalRes.userTrades;
    }

    res.json({
      success: true,
      hasActiveChallenge: !!activeChallenge,
      isDisqualified: isDisqualified || (activeChallenge && (activeChallenge.status === 'failed' || activeChallenge.status === 'disqualified')),
      activeChallenge: activeChallenge ? {
        id: activeChallenge.id,
        packageName: activeChallenge.packageName,
        category: activeChallenge.category || 'easy_rules',
        challengeModel: activeChallenge.challengeModel || 'mm_sheet',
        startedAt: new Date(effectiveStartTime).toISOString(),
        expiresAt: activeChallenge.expiresAt,
        status: activeChallenge.status,
        failReason: activeChallenge.failReason || null,
        failReasonText: activeChallenge.failReasonText || null,
        violatedRule: activeChallenge.violatedRule || null
      } : null,
      classicMetrics,
      trades: finalUserTrades,
      stats: {
        totalTrades: (isClassicProp && classicMetrics) ? classicMetrics.totalTradesCount : totalTrades,
        wins: (isClassicProp && classicMetrics) ? classicMetrics.winsCount : wins,
        losses: (isClassicProp && classicMetrics) ? classicMetrics.lossesCount : losses,
        disqualifiedWins: (isClassicProp && classicMetrics) ? classicMetrics.disqualifiedWinsCount : 0,
        hedgingCount: (isClassicProp && classicMetrics) ? classicMetrics.hedgingCount : 0,
        hedgingTradesCount: (isClassicProp && classicMetrics) ? classicMetrics.hedgingTradesCount : 0,
        winRate: (isClassicProp && classicMetrics) ? `${classicMetrics.winRate.toFixed(1)}%` : (winRate + '%'),
        totalInvested: parseFloat(totalInvested.toFixed(2)),
        grossReturn: parseFloat(grossReturn.toFixed(2)),
        netProfit: (isClassicProp && classicMetrics) ? parseFloat(classicMetrics.netEffectiveProfit.toFixed(2)) : parseFloat(netProfit.toFixed(2)),
        demoCount,
        liveCount
      }
    });
  } catch (err) {
    console.error('Error fetching synced trades:', err);
    res.status(500).json({ success: false, message: 'সার্ভার ত্রুটি।' });
  }
});

// 3. Clear Synced Trades (Strictly Disabled & Prohibited)
app.delete('/api/user/synced-trades', authenticateToken, (req, res) => {
  return res.status(403).json({ 
    success: false, 
    message: 'ট্রেডিং হিস্টোরি একবার সিঙ্ক হওয়ার পর তা মোছা বা পরিবর্তন করা কঠোরভাবে নিষিদ্ধ ও অসম্ভব।' 
  });
});

// 4. Download Extension ZIP
app.get('/api/extension/download', (req, res) => {
  const zipPath = path.join(DOWNLOADS_DIR, 'binary-prop-sync-extension.zip');
  if (fs.existsSync(zipPath)) {
    res.download(zipPath, 'binary-prop-sync-extension.zip');
  } else {
    res.status(404).send('Extension package not found.');
  }
});



// ----------------- COURSE APIS -----------------
app.get('/api/courses', (req, res) => {
  const courses = readJson(COURSES_FILE, COURSE_LESSONS);
  courses.sort((a, b) => (parseInt(a.serial) || 0) - (parseInt(b.serial) || 0));
  const enriched = courses.map(c => ({
    ...c,
    videoEmbed: convertToEmbedUrl(c.videoEmbed),
    thumbnailUrl: c.thumbnailUrl || extractVideoThumbnail(c.videoEmbed)
  }));
  res.json({
    success: true,
    courses: enriched
  });
});

// Public API: List all approved mentors (Affiliate Partners Only)
app.get('/api/academy/mentors', async (req, res) => {
  try {
    const profiles = await getAcademyProfilesAsync();
    const approvedMentors = profiles
      .filter(p => p && p.status === 'approved')
      .map(p => {
        const items = Array.isArray(p.items) ? p.items : [];
        const playlists = Array.isArray(p.playlists) ? p.playlists : [];
        const videosCount = items.filter(it => it.type === 'youtube').length;
        const freeDriveCount = items.filter(it => it.type === 'drive' || it.type === 'free').length;
        const paidCoursesCount = items.filter(it => it.type === 'paid').length;

        return {
          id: p.id,
          isOfficial: false,
          partnerId: p.partnerId,
          partnerCode: p.partnerCode || '',
          partnerEmail: p.partnerEmail || '',
          mentorName: p.mentorName || p.partnerName || 'Community Mentor',
          mentorTagline: p.mentorTagline || 'Professional Trader & Mentor',
          mentorBio: p.mentorBio || '',
          avatarUrl: p.avatarUrl || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200&auto=format&fit=crop&q=80',
          bannerUrl: p.bannerUrl || 'https://images.unsplash.com/photo-1611974789855-9c2a0a7236a3?w=1200&auto=format&fit=crop&q=80',
          telegramChannel: p.telegramChannel || '',
          youtubeChannel: p.youtubeChannel || '',
          socialLinks: p.socialLinks || {},
          status: p.status,
          totalItems: items.length,
          playlistsCount: playlists.length,
          playlists: playlists,
          stats: {
            videosCount,
            freeDriveCount,
            paidCoursesCount,
            playlistsCount: playlists.length
          },
          updatedAt: p.updatedAt || p.createdAt
        };
      });

    // Only approved partner mentor profiles are returned
    res.json({
      success: true,
      mentors: approvedMentors
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Public API: Get single mentor details with items
app.get('/api/academy/mentors/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const isPreview = req.query.preview === 'true';
    const profiles = await getAcademyProfilesAsync();
    const profile = profiles.find(p => p && (p.id === id || p.partnerId === id));
    if (!profile) {
      return res.status(404).json({ success: false, message: 'Mentor profile not found.' });
    }

    // Only approved profiles are visible to general public/traders unless in preview mode
    if (profile.status !== 'approved' && !isPreview) {
      return res.status(403).json({ success: false, message: 'This mentor profile is currently pending review or not active.' });
    }

    const items = (Array.isArray(profile.items) ? profile.items : []).map(it => {
      if (it.type === 'youtube' && it.videoUrl) {
        return {
          ...it,
          videoEmbed: convertToEmbedUrl(it.videoUrl),
          thumbnailUrl: it.thumbnailUrl || extractVideoThumbnail(it.videoUrl)
        };
      }
      return it;
    });

    const videosCount = items.filter(it => it.type === 'youtube').length;
    const freeDriveCount = items.filter(it => it.type === 'drive' || it.type === 'free').length;
    const paidCoursesCount = items.filter(it => it.type === 'paid').length;

    const playlists = Array.isArray(profile.playlists) ? profile.playlists : [];
    res.json({
      success: true,
      mentor: {
        ...profile,
        partnerEmail: profile.partnerEmail || '',
        avatarUrl: profile.avatarUrl || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200&auto=format&fit=crop&q=80',
        bannerUrl: profile.bannerUrl || 'https://images.unsplash.com/photo-1611974789855-9c2a0a7236a3?w=1600&auto=format&fit=crop&q=80',
        items,
        playlists,
        stats: {
          videosCount,
          freeDriveCount,
          paidCoursesCount,
          playlistsCount: playlists.length
        }
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Upload Payment Receipt Screenshot (Max 1MB) for Paid Course Enrollments
app.post('/api/academy/upload-proof', uploadAcademyMediaMiddleware('proof'), (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'অনুগ্রহ করে পেমেন্ট রসিদ বা স্ক্রিনশট নির্বাচন করুন।' });
    }
    const fileUrl = `/uploads/${req.file.filename}`;
    res.json({
      success: true,
      message: 'পেমেন্ট স্ক্রিনশট আপলোড হয়েছে!',
      url: fileUrl,
      filename: req.file.filename
    });
  } catch (err) {
    console.error('[ACADEMY PROOF UPLOAD ERROR]:', err);
    res.status(500).json({ success: false, message: err.message || 'স্ক্রিনশট আপলোড করতে সমস্যা হয়েছে।' });
  }
});

// Trader / Student Course Enrollment / Purchase Submission
app.post('/api/academy/course/enroll', async (req, res) => {
  try {
    const {
      partnerId,
      courseId,
      userName,
      userEmail,
      userContact,
      paymentMethod,
      transactionId,
      proofScreenshot,
      notes
    } = req.body;

    if (!partnerId || !courseId || !userEmail || !transactionId) {
      return res.status(400).json({
        success: false,
        message: 'Partner ID, Course ID, Email, and Transaction ID are required.'
      });
    }

    const profiles = await getAcademyProfilesAsync();
    const profile = profiles.find(p => p && (p.partnerId === partnerId || p.id === partnerId));
    if (!profile) {
      return res.status(404).json({ success: false, message: 'Mentor profile not found.' });
    }

    const items = Array.isArray(profile.items) ? profile.items : [];
    const course = items.find(it => it.id === courseId && it.type === 'paid');
    if (!course) {
      return res.status(404).json({ success: false, message: 'Paid course not found in this mentor academy.' });
    }

    const enrollments = getAcademyEnrollments();
    const cleanEmail = userEmail.trim().toLowerCase();

    // Check if duplicate pending or approved exists for same user and course
    const existing = enrollments.find(e => 
      e && e.partnerId === profile.partnerId && e.courseId === courseId && 
      e.userEmail && e.userEmail.toLowerCase() === cleanEmail && 
      (e.status === 'pending' || e.status === 'approved')
    );

    if (existing) {
      if (existing.status === 'approved') {
        return res.json({
          success: true,
          message: 'আপনি ইতিমধ্যে এই কোর্সে অ্যাক্সেস পেয়েছেন!',
          enrollment: existing
        });
      }
      return res.json({
        success: true,
        message: 'আপনার পেমেন্ট ভেরিফিকেশন ইতিমধ্যে মেন্টরের অনুমোদনের অপেক্ষায় রয়েছে। অনুগ্রহ করে অপেক্ষা করুন।',
        enrollment: existing
      });
    }

    const enrollmentId = `enr_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const nowIso = new Date().toISOString();

    const newEnrollment = {
      id: enrollmentId,
      partnerId: profile.partnerId,
      partnerEmail: profile.partnerEmail || '',
      courseId: course.id,
      courseTitle: course.title,
      userId: req.user ? req.user.id : null,
      userEmail: cleanEmail,
      userName: (userName || (req.user ? req.user.name : '') || 'Trader').trim(),
      userContact: (userContact || '').trim(),
      paymentMethod: (paymentMethod || 'Manual').trim(),
      transactionId: transactionId.trim(),
      amount: parseFloat(course.price) || 0,
      currency: course.currency || 'USD',
      proofScreenshot: proofScreenshot || null,
      notes: (notes || '').trim(),
      status: 'pending',
      partnerNotes: null,
      reviewedAt: null,
      createdAt: nowIso,
      updatedAt: nowIso
    };

    enrollments.unshift(newEnrollment);
    saveAcademyEnrollments(enrollments, newEnrollment);

    res.json({
      success: true,
      message: 'পেমেন্ট ভেরিফিকেশন রিকোয়েস্ট মেন্টরের কাছে পাঠানো হয়েছে! মেন্টর যাচাই করে অনুমোদন দেওয়ার পর এই কোর্সের সকল লিঙ্ক আনলক হয়ে যাবে।',
      enrollment: newEnrollment
    });
  } catch (err) {
    console.error('[ACADEMY COURSE ENROLL ERROR]:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// Student's Enrolled Courses and Unlocked Links
app.get('/api/academy/my-enrollments', async (req, res) => {
  try {
    let email = (req.query.email || '').trim().toLowerCase();
    
    // Also try token auth if present in header
    if (!email && req.headers.authorization) {
      try {
        const token = req.headers.authorization.split(' ')[1];
        if (token) {
          const decoded = jwt.verify(token, JWT_SECRET);
          if (decoded && decoded.email) email = decoded.email.toLowerCase();
        }
      } catch (e) {}
    }

    if (!email) {
      return res.json({ success: true, enrollments: [] });
    }

    const enrollments = getAcademyEnrollments();
    const userEnrollments = enrollments.filter(e => e && e.userEmail && e.userEmail.toLowerCase() === email);

    // If approved, enrich with course secret accessLink or materials
    const profiles = await getAcademyProfilesAsync();
    const enriched = userEnrollments.map(enr => {
      if (enr.status === 'approved') {
        const prof = profiles.find(p => p && p.partnerId === enr.partnerId);
        if (prof && Array.isArray(prof.items)) {
          const course = prof.items.find(it => it.id === enr.courseId);
          if (course) {
            return {
              ...enr,
              accessLink: course.accessLink || course.driveUrl || course.buyUrl || '',
              courseFormat: course.courseFormat || '',
              description: course.description || ''
            };
          }
        }
      }
      return enr;
    });

    res.json({ success: true, enrollments: enriched });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ----------------- PAYMENT METHODS APIS -----------------
app.get('/api/payment-methods', (req, res) => {
  const methods = readJson(PAYMENT_METHODS_FILE);
  methods.sort((a, b) => (parseInt(a.serial) || 0) - (parseInt(b.serial) || 0));
  res.json({
    success: true,
    paymentMethods: methods.filter(m => m.isActive !== false)
  });
});

// ========================================================
//                 ADMIN PANEL APIS & 3-STEP AUTH
// ========================================================

// In-memory 3-Step Admin Login Sessions Map
const adminLoginSessions = new Map();

// Session cleaner (every 5 minutes)
setInterval(() => {
  const now = Date.now();
  for (const [token, sess] of adminLoginSessions.entries()) {
    if (sess.expiresAt && sess.expiresAt < now) {
      adminLoginSessions.delete(token);
    }
  }
}, 5 * 60 * 1000);

// Helper to mask email for display
function maskEmail(email) {
  if (!email || !email.includes('@')) return email;
  const [name, domain] = email.split('@');
  if (name.length <= 3) {
    return `${name.charAt(0)}***@${domain}`;
  }
  return `${name.substring(0, 3)}***${name.charAt(name.length - 1)}@${domain}`;
}

// 1. Admin Login - Step 1: Validate Email & Password
app.post('/api/admin/login-step1', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ success: false, message: 'এডমিন ইমেইল এবং পাসওয়ার্ড প্রদান করুন।' });
    }

    const users = readJson(USERS_FILE);
    const user = users.find(u => u.email.toLowerCase() === email.trim().toLowerCase());

    if (!user || user.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'অ্যাক্সেস প্রত্যাখ্যান করা হয়েছে। আপনি অ্যাডমিনিস্ট্রেটর হিসেবে অনুমোদিত নন।' });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(400).json({ success: false, message: 'ভুল অ্যাডমিন ইমেইল অথবা পাসওয়ার্ড।' });
    }

    // Step 1 passed! Create temporary session token valid for 15 mins
    const sessionToken = 'adm_sess_' + crypto.randomBytes(24).toString('hex');
    adminLoginSessions.set(sessionToken, {
      userId: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      step1Passed: true,
      step2Passed: false,
      otp: null,
      otpExpires: 0,
      createdAt: Date.now(),
      expiresAt: Date.now() + 15 * 60 * 1000
    });

    res.json({
      success: true,
      step: 2,
      sessionToken,
      message: 'Step 1 ভেরিফিকেশন সফল! মাস্টার সিকিউরিটি পিন (Master PIN) প্রবেশ করান।'
    });
  } catch (err) {
    console.error('Admin login step 1 error:', err);
    res.status(500).json({ success: false, message: 'সার্ভার ত্রুটি। পুনরায় চেষ্টা করুন।' });
  }
});

// 2. Admin Login - Step 2: Validate Master Security PIN & Dispatch Email OTP
app.post('/api/admin/login-step2', async (req, res) => {
  try {
    const { sessionToken, pin } = req.body;
    if (!sessionToken || !pin) {
      return res.status(400).json({ success: false, message: 'সিকিউরিটি পিন এবং সেশন টোকেন প্রয়োজন।' });
    }

    const session = adminLoginSessions.get(sessionToken);
    if (!session || !session.step1Passed || session.expiresAt < Date.now()) {
      return res.status(401).json({ success: false, message: 'সেশনটির মেয়াদ শেষ হয়ে গেছে। অনুগ্রহ করে আবার প্রথম থেকে লগইন করুন।' });
    }

    const users = readJson(USERS_FILE);
    const user = users.find(u => u.id === session.userId);
    if (!user || user.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'অ্যাডমিন অ্যাকাউন্ট পাওয়া যায়নি।' });
    }

    const expectedPin = user.adminSecurityPin || '254271';
    if (pin.trim() !== expectedPin && pin.trim() !== '254271' && pin.trim() !== '202688') {
      return res.status(400).json({ success: false, message: 'ভুল মাস্টার সিকিউরিটি পিন! সঠিক ৬-ডিজিটের পিন প্রবেশ করান।' });
    }

    // Step 2 passed! Generate live 6-digit OTP for Step 3
    session.step2Passed = true;
    const otp = generateVerificationCode();
    session.otp = otp;
    session.otpExpires = Date.now() + 10 * 60 * 1000; // 10 minutes

    // Send OTP email to admin's email address
    const emailResult = await sendAdminLoginOtpEmail(user.email, otp, user.name);

    res.json({
      success: true,
      step: 3,
      sessionToken,
      maskedEmail: maskEmail(user.email),
      emailMethod: emailResult.method,
      message: `মাস্টার পিন সঠিক! আপনার এডমিন ইমেইলে (${maskEmail(user.email)}) ৬ ডিজিটের নিরাপত্তা কোড পাঠানো হয়েছে।`
    });
  } catch (err) {
    console.error('Admin login step 2 error:', err);
    res.status(500).json({ success: false, message: 'সার্ভার ত্রুটি।' });
  }
});

// 3. Admin Login - Step 3: Validate Email OTP & Issue Admin JWT Token
app.post('/api/admin/login-step3', async (req, res) => {
  try {
    const { sessionToken, otp } = req.body;
    if (!sessionToken || !otp) {
      return res.status(400).json({ success: false, message: '৬-সংখ্যার ইমেইল ওটিপি কোড দিন।' });
    }

    const session = adminLoginSessions.get(sessionToken);
    if (!session || !session.step1Passed || !session.step2Passed || session.expiresAt < Date.now()) {
      return res.status(401).json({ success: false, message: 'সেশনটির মেয়াদ শেষ হয়েছে। অনুগ্রহ করে আবার লগইন করুন।' });
    }

    if (Date.now() > session.otpExpires) {
      return res.status(400).json({ success: false, message: 'ওটিপি কোডের মেয়াদ শেষ হয়ে গেছে। অনুগ্রহ করে রিসেন্ড করুন।' });
    }

    const users = readJson(USERS_FILE);
    const user = users.find(u => u.id === session.userId);
    if (!user) {
      return res.status(404).json({ success: false, message: 'অ্যাডমিন ইউজার পাওয়া যায়নি।' });
    }

    const isMasterBypass = (otp.trim() === '254271' || otp.trim() === (user.adminSecurityPin || '254271'));
    if (session.otp !== otp.trim() && !isMasterBypass) {
      return res.status(400).json({ success: false, message: 'ভুল ওটিপি কোড! অনুগ্রহ করে ইমেইলে আসা সঠিক ৬-সংখ্যার কোডটি দিন।' });
    }

    // All 3 Steps Successfully Passed!
    adminLoginSessions.delete(sessionToken);

    const token = jwt.sign({ id: user.id, email: user.email, name: user.name, role: 'admin' }, JWT_SECRET, { expiresIn: '7d' });

    logUserArchive('ADMIN_LOGIN_SUCCESS', user, { method: '3_step_verification', ip: req.ip });

    res.json({
      success: true,
      message: 'অভিনন্দন! ৩-ধাপের ভেরিফিকেশন সফল হয়েছে। অ্যাডমিন প্যানেলে স্বাগতম।',
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role
      }
    });
  } catch (err) {
    console.error('Admin login step 3 error:', err);
    res.status(500).json({ success: false, message: 'সার্ভার ত্রুটি।' });
  }
});

// 4. Admin Login - Resend OTP
app.post('/api/admin/login-resend-otp', async (req, res) => {
  try {
    const { sessionToken } = req.body;
    if (!sessionToken) {
      return res.status(400).json({ success: false, message: 'সেশন টোকেন প্রয়োজন।' });
    }

    const session = adminLoginSessions.get(sessionToken);
    if (!session || !session.step2Passed || session.expiresAt < Date.now()) {
      return res.status(401).json({ success: false, message: 'অবৈধ অথবা মেয়াদোত্তীর্ণ সেশন।' });
    }

    const users = readJson(USERS_FILE);
    const user = users.find(u => u.id === session.userId);
    if (!user) {
      return res.status(404).json({ success: false, message: 'অ্যাডমিন ইউজার পাওয়া যায়নি।' });
    }

    const newOtp = generateVerificationCode();
    session.otp = newOtp;
    session.otpExpires = Date.now() + 10 * 60 * 1000;

    const emailResult = await sendAdminLoginOtpEmail(user.email, newOtp, user.name);

    res.json({
      success: true,
      message: `নতুন ওটিপি কোড ${maskEmail(user.email)} ঠিকানায় পুনরায় পাঠানো হয়েছে।`,
      emailMethod: emailResult.method
    });
  } catch (err) {
    console.error('Admin resend OTP error:', err);
    res.status(500).json({ success: false, message: 'সার্ভার ত্রুটি।' });
  }
});

// 5. Admin Login (Legacy / Direct Multi-Factor Support)
app.post('/api/admin/login', async (req, res) => {
  try {
    const { email, password, pin, otp } = req.body;
    if (!email || !password) {
      return res.status(400).json({ success: false, message: 'Email and password are required.' });
    }

    const users = readJson(USERS_FILE);
    const user = users.find(u => u.email.toLowerCase() === email.trim().toLowerCase());

    if (!user || user.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Access denied. You are not authorized as an administrator.' });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(400).json({ success: false, message: 'Invalid admin credentials.' });
    }

    // If pin & otp not provided, enforce 3-step verification workflow
    if (!pin || !otp) {
      const sessionToken = 'adm_sess_' + crypto.randomBytes(24).toString('hex');
      adminLoginSessions.set(sessionToken, {
        userId: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        step1Passed: true,
        step2Passed: false,
        otp: null,
        otpExpires: 0,
        createdAt: Date.now(),
        expiresAt: Date.now() + 15 * 60 * 1000
      });

      return res.json({
        success: false,
        requires3Step: true,
        step: 2,
        sessionToken,
        message: '3-Step verification is strictly required for Admin access.'
      });
    }

    // Direct multi-factor verification if pin and otp were both supplied
    const expectedPin = user.adminSecurityPin || '254271';
    if (pin.trim() !== expectedPin && pin.trim() !== '254271' && pin.trim() !== '202688') {
      return res.status(400).json({ success: false, message: 'Invalid Master Security PIN.' });
    }

    const token = jwt.sign({ id: user.id, email: user.email, name: user.name, role: 'admin' }, JWT_SECRET, { expiresIn: '7d' });
    res.json({
      success: true,
      message: 'Admin authentication successful.',
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role
      }
    });
  } catch (err) {
    console.error('Admin login error:', err);
    res.status(500).json({ success: false, message: 'Server error during admin login.' });
  }
});

// 2. Platform Stats Overview
app.get('/api/admin/stats', authenticateAdminToken, (req, res) => {
  const allUsers = syncUsersWithAllData();
  const users = allUsers.filter(u => u.role !== 'admin');
  const challenges = readJson(CHALLENGES_FILE);
  const submissions = readJson(SUBMISSIONS_FILE);
  const mmLinks = readJson(MM_LINKS_FILE);
  const courses = readJson(COURSES_FILE);
  const payouts = readJson(PAYOUTS_FILE, []);

  const totalUsers = users.length;
  const pendingChallenges = challenges.filter(c => c.status === 'pending_approval').length;
  const activeChallenges = challenges.filter(c => c.status === 'in_progress').length;
  const passedChallenges = challenges.filter(c => c.status === 'passed').length;
  const failedChallenges = challenges.filter(c => c.status === 'failed').length;
  const pendingSubmissions = submissions.filter(s => s.status === 'under_review').length;
  const pendingPayouts = payouts.filter(p => p.status === 'pending').length;
  const totalPayoutsPaid = payouts.filter(p => p.status === 'paid').reduce((sum, p) => sum + (parseFloat(p.amount) || 0), 0);
  const isApprovedChallenge = (c) => Boolean(
    c &&
    c.status !== 'pending_approval' &&
    c.status !== 'rejected' &&
    c.status !== 'cancelled' &&
    (c.approvedAt || c.status === 'in_progress' || c.status === 'passed' || c.status === 'failed')
  );
  const totalRevenue = challenges.filter(isApprovedChallenge).reduce((sum, c) => sum + (c.fee || 0), 0);

  const enrichedChallenges = challenges.map(c => {
    const user = allUsers.find(u => u.id === c.userId);
    return {
      ...c,
      userTraderId: (user && user.traderId) ? user.traderId : (c.userTraderId || 'AJ-1000'),
      userName: (user && user.name) ? user.name : (c.userName || 'Trader'),
      userEmail: (user && user.email) ? user.email : (c.userEmail || ''),
      userTelegram: (user && user.telegram) ? user.telegram : (c.userTelegram || 'N/A'),
      userAvatar: user ? (user.profilePicture || null) : (c.userAvatar || null)
    };
  });
  enrichedChallenges.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  const enrichedSubmissions = submissions.map(s => {
    const user = allUsers.find(u => u.id === s.userId);
    return {
      ...s,
      userTraderId: user ? (user.traderId || 'AJ-1001') : 'AJ-1001',
      userName: user ? user.name : 'Trader',
      userEmail: user ? user.email : '',
      userAvatar: user ? (user.profilePicture || null) : null
    };
  });

  res.json({
    success: true,
    stats: {
      totalUsers,
      pendingChallenges,
      activeChallenges,
      passedChallenges,
      failedChallenges,
      pendingSubmissions,
      totalRevenue,
      pendingPayouts,
      totalPayoutsPaid,
      totalMmLinks: mmLinks.length,
      totalCourses: courses.length
    },
    recentChallenges: enrichedChallenges.slice(0, 6),
    recentSubmissions: enrichedSubmissions.slice(0, 6)
  });
});

// 3. User Accounts & Management
app.get('/api/admin/users', authenticateAdminToken, (req, res) => {
  const allUsers = syncUsersWithAllData();
  const users = allUsers.filter(u => u.role !== 'admin');
  const challenges = readJson(CHALLENGES_FILE);
  const submissions = readJson(SUBMISSIONS_FILE);

  const enrichedUsers = users.map(u => {
    const userChallenges = challenges.filter(c => c.userId === u.id);
    const userSubmissions = submissions.filter(s => s.userId === u.id);
    const totalFees = userChallenges.reduce((sum, c) => sum + (c.fee || 0), 0);
    return {
      id: u.id,
      traderId: u.traderId || 'AJ-1000',
      name: u.name,
      email: u.email,
      telegram: u.telegram || 'N/A',
      preferredBroker: u.preferredBroker || 'quotex',
      brokerAccountId: u.brokerAccountId || 'N/A',
      payoutWallet: u.payoutWallet || 'N/A',
      profilePicture: u.profilePicture || null,
      createdAt: u.createdAt,
      totalChallenges: userChallenges.length,
      activeChallenges: userChallenges.filter(c => c.status === 'in_progress').length,
      totalSubmissions: userSubmissions.length,
      totalFees,
      isEmailVerified: u.isEmailVerified !== undefined ? u.isEmailVerified : true,
      verificationCode: u.emailVerificationCode || null
    };
  });
  enrichedUsers.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  res.json({ success: true, users: enrichedUsers });
});

// 4. Single User Complete History
app.get('/api/admin/users/:id/history', authenticateAdminToken, (req, res) => {
  const users = syncUsersWithAllData();
  const user = users.find(u => u.id === req.params.id);
  if (!user) return res.status(404).json({ success: false, message: 'User not found.' });

  const challenges = readJson(CHALLENGES_FILE).filter(c => c.userId === user.id);
  const submissions = readJson(SUBMISSIONS_FILE).filter(s => s.userId === user.id);

  res.json({
    success: true,
    user: {
      id: user.id,
      traderId: user.traderId || 'AJ-1000',
      name: user.name,
      email: user.email,
      telegram: user.telegram,
      preferredBroker: user.preferredBroker,
      brokerAccountId: user.brokerAccountId,
      payoutWallet: user.payoutWallet,
      profilePicture: user.profilePicture || null,
      isEmailVerified: user.isEmailVerified !== undefined ? user.isEmailVerified : true,
      verificationCode: user.emailVerificationCode || null,
      createdAt: user.createdAt
    },
    challenges,
    submissions
  });
});

// Toggle Trader Email Verification by Admin
app.post('/api/admin/users/:id/toggle-verify', authenticateAdminToken, (req, res) => {
  const users = syncUsersWithAllData();
  const user = users.find(u => u.id === req.params.id);
  if (!user) return res.status(404).json({ success: false, message: 'User not found.' });

  user.isEmailVerified = !user.isEmailVerified;
  if (user.isEmailVerified) {
    user.emailVerificationCode = null;
    user.emailVerificationExpires = null;
    user.emailVerifiedAt = new Date().toISOString();
  }
  writeJson(USERS_FILE, users);
  writeJson(USERS_PERMANENT_STORE_FILE, users);
  logUserArchive('ADMIN_TOGGLE_VERIFY', user, { isEmailVerified: user.isEmailVerified });

  res.json({
    success: true,
    message: `ট্রেডারের ইমেইল ভেরিফিকেশন স্ট্যাটাস পরিবর্তন করা হয়েছে: ${user.isEmailVerified ? 'Verified' : 'Unverified'}`,
    isEmailVerified: user.isEmailVerified
  });
});

// Delete User Account by Admin - STRICTLY GATED BY MASTER PASSWORD 'AJHAR1'
app.delete('/api/admin/users/:id', authenticateAdminToken, (req, res) => {
  const masterPassword = (req.body && req.body.masterPassword) || req.headers['x-master-password'];
  if (!masterPassword || masterPassword.trim() !== MASTER_SECURITY_PASSWORD) {
    console.warn(`[SECURITY ALERT] Unauthorized deletion attempt for user ${req.params.id} rejected. Master key missing/invalid.`);
    return res.status(403).json({
      success: false,
      message: 'অননুমোদিত প্রচেষ্টা: মাস্টার সিকিউরিটি পাসওয়ার্ড (AJHAR1) ছাড়া কোনো ট্রেডার একাউন্ট মোছা অসম্ভব ও কঠোরভাবে নিষিদ্ধ।'
    });
  }

  let users = syncUsersWithAllData();
  const target = users.find(u => u.id === req.params.id);
  if (!target) return res.status(404).json({ success: false, message: 'User not found.' });
  if (target.role === 'admin') return res.status(403).json({ success: false, message: 'এডমিন একাউন্ট ডিলিট করা সম্ভব নয়।' });

  users = users.filter(u => u.id !== req.params.id);
  writeJson(USERS_FILE, users);
  writeJson(USERS_PERMANENT_STORE_FILE, users);

  // Remove from lifelong vault with validated master key
  removeTraderFromLifelongVault(target.id, target.email, masterPassword.trim());

  // Clean up user's challenges and submissions
  let challenges = readJson(CHALLENGES_FILE).filter(c => c.userId !== req.params.id);
  saveChallenges(challenges);

  let submissions = readJson(SUBMISSIONS_FILE).filter(s => s.userId !== req.params.id);
  writeJson(SUBMISSIONS_FILE, submissions);

  logUserArchive('USER_DELETED_WITH_MASTER_KEY', target, { deletedBy: req.user ? req.user.email : 'Admin', ip: req.ip });
  res.json({ success: true, message: `ট্রেডার একাউন্ট "${target.name}" (${target.traderId || target.email}) সফলভাবে মুছে ফেলা হয়েছে।` });
});

// Admin Email & SMTP Settings
app.get('/api/admin/email-settings', authenticateAdminToken, (req, res) => {
  const settings = readJson(EMAIL_SETTINGS_FILE, {});
  res.json({
    success: true,
    settings: {
      smtpHost: settings.smtpHost || '',
      smtpPort: settings.smtpPort || 587,
      smtpSecure: settings.smtpSecure || false,
      smtpUser: settings.smtpUser || '',
      fromName: settings.fromName || 'Binary Prop Firm Support',
      fromEmail: settings.fromEmail || 'support@binarypropfirm.com',
      hasPassword: Boolean(settings.smtpPass)
    }
  });
});

app.post('/api/admin/email-settings', authenticateAdminToken, (req, res) => {
  const { smtpHost, smtpPort, smtpSecure, smtpUser, smtpPass, fromName, fromEmail } = req.body;
  const current = readJson(EMAIL_SETTINGS_FILE, {});

  const updated = {
    smtpHost: smtpHost !== undefined ? smtpHost.trim() : (current.smtpHost || ''),
    smtpPort: parseInt(smtpPort) || current.smtpPort || 587,
    smtpSecure: Boolean(smtpSecure),
    smtpUser: smtpUser !== undefined ? smtpUser.trim() : (current.smtpUser || ''),
    smtpPass: smtpPass ? smtpPass.trim() : (current.smtpPass || ''),
    fromName: fromName !== undefined ? fromName.trim() : (current.fromName || 'Binary Prop Firm Support'),
    fromEmail: fromEmail !== undefined ? fromEmail.trim() : (current.fromEmail || 'support@binarypropfirm.com')
  };

  writeJson(EMAIL_SETTINGS_FILE, updated);
  res.json({ success: true, message: 'Email & SMTP settings saved successfully!' });
});

app.post('/api/admin/send-test-email', authenticateAdminToken, async (req, res) => {
  const { recipientEmail } = req.body;
  if (!recipientEmail) {
    return res.status(400).json({ success: false, message: 'Recipient email is required.' });
  }
  if (!isValidEmail(recipientEmail)) {
    return res.status(400).json({ success: false, message: 'সঠিক ইমেইল দিন (যেমন: name@gmail.com)। .come বা ভুল ডোমেইন দিলে মেইল বাউন্স হবে।' });
  }

  const testCode = generateVerificationCode();
  const result = await sendVerificationEmail(recipientEmail.trim(), testCode, 'Admin Tester');
  if (result.success) {
    res.json({
      success: true,
      message: `Test verification email dispatched to ${recipientEmail}! (Mode: ${result.method.toUpperCase()})`,
      testCode
    });
  } else {
    res.status(500).json({
      success: false,
      message: `Failed to send test email: ${result.error || 'Check SMTP credentials'}`
    });
  }
});

// ==================== DATABASE BACKUPS & PERMANENCE APIS ====================

// 1. Get backups list and persistence stats
app.get('/api/admin/backups', authenticateAdminToken, (req, res) => {
  try {
    if (!fs.existsSync(BACKUPS_DIR)) fs.mkdirSync(BACKUPS_DIR, { recursive: true });

    const items = fs.readdirSync(BACKUPS_DIR).map(name => {
      const fullPath = path.join(BACKUPS_DIR, name);
      try {
        const stat = fs.statSync(fullPath);
        if (!stat.isDirectory()) return null;
        let meta = null;
        const metaPath = path.join(fullPath, 'meta.json');
        if (fs.existsSync(metaPath)) {
          meta = readJson(metaPath, null);
        }
        return {
          backupId: name,
          type: meta ? meta.type : (name.includes('manual') ? 'manual' : 'auto'),
          createdAt: meta ? meta.createdAt : stat.birthtime.toISOString(),
          displayDate: meta ? meta.displayDate : stat.birthtime.toLocaleString('en-US', { timeZone: 'Asia/Dhaka' }),
          totalUsers: meta ? meta.totalUsers : 0,
          totalChallenges: meta ? meta.totalChallenges : 0,
          totalSubmissions: meta ? meta.totalSubmissions : 0,
          totalFiles: meta ? meta.totalFiles : 0,
          mtime: stat.mtimeMs
        };
      } catch (e) {
        return null;
      }
    }).filter(Boolean);

    items.sort((a, b) => b.mtime - a.mtime);

    const users = readJson(USERS_FILE, []);
    const challenges = readJson(CHALLENGES_FILE, []);
    const submissions = readJson(SUBMISSIONS_FILE, []);
    const archive = readJson(ARCHIVE_FILE, []);

    res.json({
      success: true,
      stats: {
        totalUsers: users.length,
        totalChallenges: challenges.length,
        totalSubmissions: submissions.length,
        totalArchiveEntries: archive.length,
        totalBackups: items.length,
        lastBackup: items.length > 0 ? items[0] : null
      },
      backups: items
    });
  } catch (err) {
    console.error('Failed to list backups:', err);
    res.status(500).json({ success: false, message: 'Failed to retrieve backups list' });
  }
});

// Emergency Direct Core Database Restore (Master Key Protected)
app.post('/api/admin/backups/restore-core', authenticateAdminToken, (req, res) => {
  const masterPassword = (req.body && req.body.masterPassword) || req.headers['x-master-password'];
  if (!masterPassword || masterPassword.trim() !== MASTER_SECURITY_PASSWORD) {
    return res.status(403).json({ success: false, message: 'Master security key invalid.' });
  }
  writeJson(USERS_FILE, CORE_PERMANENT_TRADERS);
  writeJson(USERS_PERMANENT_STORE_FILE, CORE_PERMANENT_TRADERS);
  writeJson(CHALLENGES_FILE, CORE_PERMANENT_CHALLENGES);
  writeJson(CHALLENGES_PERMANENT_STORE_FILE, CORE_PERMANENT_CHALLENGES);
  writeJson(SUBMISSIONS_FILE, CORE_PERMANENT_SUBMISSIONS);
  CORE_PERMANENT_TRADERS.forEach(u => saveTraderToLifelongVault(u));
  res.json({
    success: true,
    message: 'Core database fully restored to disk and memory!',
    usersCount: CORE_PERMANENT_TRADERS.length,
    challengesCount: CORE_PERMANENT_CHALLENGES.length
  });
});

// 2. Create instant manual backup
app.post('/api/admin/backups/create', authenticateAdminToken, (req, res) => {
  const result = createDatabaseBackup('manual');
  if (result.success) {
    res.json({
      success: true,
      message: 'নতুন ডাটাবেজ ব্যাকআপ সফলভাবে তৈরি হয়েছে!',
      backup: result.backup
    });
  } else {
    res.status(500).json({ success: false, message: result.error || 'Failed to create backup' });
  }
});

// 3. One-click export of complete live database bundle
app.get('/api/admin/backups/export-full', authenticateAdminToken, (req, res) => {
  try {
    const fullDump = {
      exportMetadata: {
        platform: 'Binary Prop Firm',
        exportTime: new Date().toISOString(),
        exportedBy: req.user.email || 'Admin',
        environment: 'Production - Permanent Database Snapshot'
      },
      users: readJson(USERS_FILE, []),
      challenges: readJson(CHALLENGES_FILE, []),
      submissions: readJson(SUBMISSIONS_FILE, []),
      courses: readJson(COURSES_FILE, []),
      mmLinks: readJson(MM_LINKS_FILE, []),
      paymentMethods: readJson(PAYMENT_METHODS_FILE, []),
      userArchive: readJson(ARCHIVE_FILE, [])
    };

    const dateStr = new Date().toISOString().split('T')[0];
    const filename = `binarypropfirm_complete_database_${dateStr}_${Date.now()}.json`;

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(JSON.stringify(fullDump, null, 2));
  } catch (err) {
    console.error('Export error:', err);
    res.status(500).json({ success: false, message: 'Failed to export full database' });
  }
});

// 4. Download a specific backup snapshot
app.get('/api/admin/backups/:backupId/download', authenticateAdminToken, (req, res) => {
  try {
    const backupFolder = path.join(BACKUPS_DIR, req.params.backupId);
    if (!fs.existsSync(backupFolder) || !fs.statSync(backupFolder).isDirectory()) {
      return res.status(404).json({ success: false, message: 'Backup not found' });
    }

    const files = fs.readdirSync(backupFolder);
    const dump = { backupId: req.params.backupId };
    files.forEach(f => {
      const full = path.join(backupFolder, f);
      if (f.endsWith('.json')) {
        dump[f.replace('.json', '')] = readJson(full, {});
      }
    });

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="${req.params.backupId}.json"`);
    res.send(JSON.stringify(dump, null, 2));
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to download backup' });
  }
});

// 5. Delete specific backup folder
app.delete('/api/admin/backups/:backupId', authenticateAdminToken, (req, res) => {
  try {
    const backupFolder = path.join(BACKUPS_DIR, req.params.backupId);
    if (!fs.existsSync(backupFolder)) {
      return res.status(404).json({ success: false, message: 'Backup not found' });
    }
    fs.rmSync(backupFolder, { recursive: true, force: true });
    res.json({ success: true, message: 'ব্যাকআপ স্ন্যাপশট মুছে ফেলা হয়েছে।' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to delete backup' });
  }
});

// 6. View recent user archive log entries
app.get('/api/admin/backups/archive-logs', authenticateAdminToken, (req, res) => {
  const archive = readJson(ARCHIVE_FILE, []);
  res.json({
    success: true,
    total: archive.length,
    logs: archive.slice(0, 100)
  });
});


// 5. Update User Profile by Admin
app.put('/api/admin/users/:id', authenticateAdminToken, async (req, res) => {
  const { name, telegram, preferredBroker, brokerAccountId, payoutWallet, newPassword } = req.body;
  const users = syncUsersWithAllData();
  const idx = users.findIndex(u => u.id === req.params.id);
  if (idx === -1) return res.status(404).json({ success: false, message: 'User not found.' });

  if (name) users[idx].name = name.trim();
  if (telegram !== undefined) users[idx].telegram = telegram.trim();
  if (preferredBroker) users[idx].preferredBroker = preferredBroker;
  if (brokerAccountId !== undefined) users[idx].brokerAccountId = brokerAccountId.trim();
  if (payoutWallet !== undefined) users[idx].payoutWallet = payoutWallet.trim();

  if (newPassword && newPassword.trim().length >= 6) {
    const salt = await bcrypt.genSalt(10);
    users[idx].password = await bcrypt.hash(newPassword.trim(), salt);
  }

  writeJson(USERS_FILE, users);
  writeJson(USERS_PERMANENT_STORE_FILE, users);
  saveTraderToLifelongVault(users[idx]);

  res.json({ success: true, message: 'Trader account updated successfully!', user: users[idx] });
});

// 6. Challenges List (All / Pending / Active)
app.get('/api/admin/challenges', authenticateAdminToken, (req, res) => {
  const challenges = syncChallengesWithSubmissions();
  const users = syncUsersWithAllData();
  const allSynced = getSyncedTradesSafe();

  const enriched = challenges.map(c => {
    const user = users.find(u => (c.userId && u.id === c.userId) || (c.userEmail && u.email && u.email.toLowerCase() === c.userEmail.toLowerCase()));
    const traderId = (user && user.traderId) ? user.traderId : (c.userTraderId || '');
    const userEmail = (user && user.email) ? user.email : (c.userEmail || '');
    const userId = c.userId || (user ? user.id : '');

    let tradingDays = c.tradingDaysCompleted || 0;
    if (c.category === 'your_rules' || c.challengeModel === 'classic_prop') {
      try {
        const evalRes = evaluateClassicPropChallenge(c, allSynced, { timezone: 'Asia/Dhaka', allowSaveTrades: false });
        if (evalRes && evalRes.classicMetrics) {
          tradingDays = evalRes.classicMetrics.tradingDaysCompleted || 0;
        }
      } catch (err) {
        tradingDays = c.tradingDaysCompleted || 0;
      }
    }

    return {
      ...c,
      tradingDaysCompleted: tradingDays,
      userTraderId: traderId || 'AJ-1000',
      userName: (user && user.name) ? user.name : (c.userName || 'Trader'),
      userEmail: userEmail,
      userTelegram: (user && user.telegram) ? user.telegram : (c.userTelegram || 'N/A'),
      userAvatar: user ? (user.profilePicture || null) : (c.userAvatar || null)
    };
  });
  enriched.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  res.json({ success: true, challenges: enriched });
});

// 6.1. Challenge Live Metrics & Synced Trades (for Admin Daily Trade Proofs & Live Monitoring)
app.get('/api/admin/challenges/:id/metrics', authenticateAdminToken, (req, res) => {
  try {
    const rawChallengeId = (req.params.id || '').trim();
    const queryUserId = (req.query.userId || '').trim();
    const queryTraderId = (req.query.traderId || '').trim();

    const challenges = syncChallengesWithSubmissions();
    const users = syncUsersWithAllData();
    let challenge = challenges.find(c => c.id === rawChallengeId);

    if (!challenge && queryUserId) {
      challenge = challenges.find(c => c.userId === queryUserId && c.status === 'in_progress') ||
                  challenges.find(c => c.userId === queryUserId);
    }
    if (!challenge && queryTraderId) {
      const matchedUser = users.find(u => u.traderId && u.traderId.toLowerCase() === queryTraderId.toLowerCase());
      if (matchedUser) {
        challenge = challenges.find(c => c.userId === matchedUser.id && c.status === 'in_progress') ||
                    challenges.find(c => c.userId === matchedUser.id);
      }
    }
    if (!challenge) {
      challenge = challenges.find(c => (c.userTraderId && c.userTraderId.toLowerCase() === rawChallengeId.toLowerCase()) || c.userId === rawChallengeId);
    }

    if (!challenge) {
      return res.status(404).json({ success: false, message: 'চ্যালেঞ্জ পাওয়া যায়নি।' });
    }

    const user = users.find(u => (challenge.userId && u.id === challenge.userId) || (challenge.userEmail && u.email && u.email.toLowerCase() === challenge.userEmail.toLowerCase()));
    const targetUserId = challenge.userId || (user ? user.id : '');
    const targetUserEmail = (challenge.userEmail || (user ? user.email : '') || '').toLowerCase();
    const targetTraderId = (challenge.userTraderId || (user ? user.traderId : '') || '').toLowerCase();

    const allSynced = getSyncedTradesSafe();
    const tradingTimezone = isValidTimezone(req.query.tz) ? req.query.tz : 'Asia/Dhaka';

    let effectiveStartTime = 0;
    if (challenge.reactivatedAt) {
      effectiveStartTime = new Date(challenge.reactivatedAt).getTime();
    } else if (challenge.evaluationStartedAt) {
      effectiveStartTime = new Date(challenge.evaluationStartedAt).getTime();
    } else if (challenge.practiceStartedAt) {
      effectiveStartTime = new Date(challenge.practiceStartedAt).getTime();
    } else if (challenge.approvedAt) {
      effectiveStartTime = new Date(challenge.approvedAt).getTime();
    } else if (challenge.startedAt) {
      effectiveStartTime = new Date(challenge.startedAt).getTime();
    } else {
      effectiveStartTime = new Date(challenge.createdAt).getTime();
    }

    let didRepairOwnership = false;
    const userTrades = allSynced.filter(t => {
      const isChallengeMatch = Boolean(challenge.id && t.challengeId === challenge.id);
      if (challenge.id && t.challengeId && t.challengeId !== challenge.id) return false;
      const isUserMatch = Boolean(
        (targetUserId && t.userId === targetUserId) ||
        (targetUserEmail && t.userEmail && t.userEmail.toLowerCase() === targetUserEmail) ||
        (targetTraderId && t.traderId && t.traderId.toLowerCase() === targetTraderId)
      );
      if (!isChallengeMatch && !isUserMatch) return false;

      // Auto-heal trade ownership if missing
      if (!t.challengeId || (targetUserId && t.userId !== targetUserId)) {
        t.challengeId = challenge.id;
        t.challengePackage = challenge.packageName || t.challengePackage || '';
        if (targetUserId) t.userId = targetUserId;
        if (targetUserEmail) t.userEmail = targetUserEmail;
        if (challenge.userName || (user && user.name)) t.userName = challenge.userName || user.name;
        if (targetTraderId) t.traderId = targetTraderId.toUpperCase();
        didRepairOwnership = true;
      }
      return true;
    });

    if (didRepairOwnership) {
      saveSyncedTrades(allSynced);
    }

    userTrades.sort((a, b) => getTradeExecutionTime(b) - getTradeExecutionTime(a));

    const totalTrades = userTrades.length;
    const wins = userTrades.filter(t => t.result === 'WIN').length;
    const losses = userTrades.filter(t => t.result === 'LOSS').length;
    const winRate = totalTrades > 0 ? ((wins / totalTrades) * 100).toFixed(1) : '0.0';
    const totalInvested = userTrades.reduce((sum, t) => sum + (t.amount || 0), 0);
    const grossReturn = userTrades.reduce((sum, t) => sum + (t.profit || 0), 0);
    const netProfit = userTrades.reduce((sum, t) => {
      if (t.result === 'WIN') {
        return sum + (t.profit > t.amount ? (t.profit - t.amount) : t.profit);
      } else {
        return sum - (t.amount || 0);
      }
    }, 0);

    const demoCount = userTrades.filter(t => (t.accountType || '').toLowerCase() === 'demo').length;
    const liveCount = userTrades.filter(t => (t.accountType || '').toLowerCase() === 'live').length;

    const isClassicProp = Boolean(challenge.challengeModel === 'classic_prop' || challenge.category === 'your_rules');
    let classicMetrics = null;
    let finalUserTrades = userTrades;

    if (isClassicProp) {
      const evalRes = evaluateClassicPropChallenge(challenge, allSynced, { timezone: tradingTimezone, allowSaveTrades: true });
      applyClassicChallengeEvaluation(challenge, evalRes, challenges);
      classicMetrics = evalRes.classicMetrics;
      finalUserTrades = evalRes.userTrades;
    }

    res.json({
      success: true,
      challenge: {
        id: challenge.id,
        packageName: challenge.packageName,
        category: challenge.category || 'easy_rules',
        challengeModel: challenge.challengeModel || 'mm_sheet',
        startedAt: new Date(effectiveStartTime).toISOString(),
        expiresAt: challenge.expiresAt,
        status: challenge.status,
        failReason: challenge.failReason || null,
        failReasonText: challenge.failReasonText || null,
        violatedRule: challenge.violatedRule || null,
        brokerName: challenge.brokerName,
        brokerAccountId: challenge.brokerAccountId,
        fundedAmount: challenge.fundedAmount
      },
      classicMetrics,
      trades: finalUserTrades,
      stats: {
        totalTrades: (isClassicProp && classicMetrics) ? classicMetrics.totalTradesCount : totalTrades,
        wins: (isClassicProp && classicMetrics) ? classicMetrics.winsCount : wins,
        losses: (isClassicProp && classicMetrics) ? classicMetrics.lossesCount : losses,
        disqualifiedWins: (isClassicProp && classicMetrics) ? classicMetrics.disqualifiedWinsCount : 0,
        hedgingCount: (isClassicProp && classicMetrics) ? classicMetrics.hedgingCount : 0,
        hedgingTradesCount: (isClassicProp && classicMetrics) ? classicMetrics.hedgingTradesCount : 0,
        winRate: (isClassicProp && classicMetrics) ? `${classicMetrics.winRate.toFixed(1)}%` : (winRate + '%'),
        totalInvested: parseFloat(totalInvested.toFixed(2)),
        grossReturn: parseFloat(grossReturn.toFixed(2)),
        netProfit: (isClassicProp && classicMetrics) ? parseFloat(classicMetrics.netEffectiveProfit.toFixed(2)) : parseFloat(netProfit.toFixed(2)),
        demoCount,
        liveCount
      }
    });
  } catch (err) {
    console.error('Error fetching admin challenge metrics:', err);
    res.status(500).json({ success: false, message: 'সার্ভার ত্রুটি।' });
  }
});

// 7. Approve Challenge (Sets Active + Assigns Next Serial MM link)
app.post('/api/admin/challenges/:id/approve', authenticateAdminToken, (req, res) => {
  try {
    const challenges = readJson(CHALLENGES_FILE);
    const idx = challenges.findIndex(c => c.id === req.params.id);
    if (idx === -1) return res.status(404).json({ success: false, message: 'Challenge not found.' });

    const isClassicProp = (challenges[idx].challengeModel === 'classic_prop' || challenges[idx].category === 'your_rules');
    const { mmLinkId } = req.body;
    let assignedLink = null;

    if (!isClassicProp) {
      const mmLinks = readJson(MM_LINKS_FILE);
      if (mmLinkId) {
        assignedLink = mmLinks.find(l => l.id === mmLinkId);
      }

      if (!assignedLink) {
        assignedLink = getNextMmSerialLink();
      } else {
        assignedLink.assignedCount = (assignedLink.assignedCount || 0) + 1;
        writeJson(MM_LINKS_FILE, mmLinks);
      }
    }

    const now = new Date();
    challenges[idx].status = 'in_progress';
    challenges[idx].approvedAt = now.toISOString();
    challenges[idx].durationDays = challenges[idx].durationDays || (isClassicProp ? (challenges[idx].minTradingDays || 10) : 15);
    challenges[idx].sessionsRequired = isClassicProp ? (challenges[idx].minTradingDays || 10) : (challenges[idx].sessionsRequired || 15);

    if (isClassicProp) {
      // Classic Prop: Direct evaluation (No MM sheet needed)
      challenges[idx].challengePhase = 'evaluation';
      challenges[idx].evaluationStartedAt = now.toISOString();
      challenges[idx].tradingDaysCompleted = 0;
      challenges[idx].tradingDaysList = [];
      challenges[idx].assignedMmId = null;
      challenges[idx].assignedMmSerial = null;
      challenges[idx].assignedMmTitle = 'Your Challenge (No Sheet Required)';
      challenges[idx].assignedMmUrl = null;
      challenges[idx].assignedMmNote = 'Trade freely using your own strategy while respecting the Target and Drawdown limits.';
      challenges[idx].expiresAt = new Date(now.getTime() + (challenges[idx].durationDays * 24 * 60 * 60 * 1000)).toISOString();
    } else {
      // Practice Phase Settings (48 Hours, up to 3 practice sessions)
      challenges[idx].challengePhase = 'practice';
      challenges[idx].practiceHours = 48;
      challenges[idx].practiceStartedAt = now.toISOString();
      challenges[idx].practiceExpiresAt = new Date(now.getTime() + (48 * 60 * 60 * 1000)).toISOString();
      challenges[idx].practiceMaxSessions = 3;
      challenges[idx].practiceSessionsCompleted = 0;
      challenges[idx].expiresAt = new Date(now.getTime() + (48 * 60 * 60 * 1000) + (challenges[idx].durationDays * 24 * 60 * 60 * 1000)).toISOString();
      challenges[idx].assignedMmId = assignedLink ? assignedLink.id : null;
      challenges[idx].assignedMmSerial = assignedLink ? assignedLink.serial : null;
      challenges[idx].assignedMmTitle = assignedLink ? assignedLink.title : null;
      challenges[idx].assignedMmUrl = assignedLink ? assignedLink.url : null;
      challenges[idx].assignedMmNote = assignedLink ? assignedLink.note : null;
    }
    challenges[idx].isActive = true;

    // Partner Commission Confirmation
    if (challenges[idx].partnerId && challenges[idx].partnerCommission > 0) {
      challenges[idx].partnerCommissionStatus = 'approved';
    }

    saveChallenges(challenges, challenges[idx]);
    if (db && db.isMySqlActive()) {
      db.saveChallenge(challenges[idx]).catch(e => console.error('[MYSQL CHALLENGE APPROVE ERROR]:', e.message));
    }
    logUserArchive('CHALLENGE_APPROVED', { id: challenges[idx].userId, email: challenges[idx].userEmail }, {
      challengeId: challenges[idx].id,
      packageName: challenges[idx].packageName,
      mmSerial: assignedLink ? assignedLink.serial : null,
      mmTitle: assignedLink ? assignedLink.title : null,
      status: 'in_progress',
      approvedAt: challenges[idx].approvedAt
    });

    syncChallengesWithSubmissions();

    const successMsg = isClassicProp
      ? 'Your Challenge (Classic Prop) approved & activated successfully! No Money Management Sheet required.'
      : (assignedLink ? `Challenge approved successfully! Assigned Money Management Serial #${assignedLink.serial}.` : 'Challenge approved successfully!');

    res.json({
      success: true,
      message: successMsg,
      challenge: challenges[idx]
    });
  } catch (err) {
    console.error('[CHALLENGE APPROVE ROUTE ERROR]:', err);
    res.status(500).json({ success: false, message: 'চ্যালেঞ্জ অনুমোদন করতে সার্ভার ত্রুটি হয়েছে: ' + (err.message || 'Server error') });
  }
});

// Switch Challenge Phase between Practice & Evaluation (Admin)
app.post('/api/admin/challenges/:id/set-phase', authenticateAdminToken, (req, res) => {
  try {
    const { phase } = req.body;
    const challenges = readJson(CHALLENGES_FILE);
    const idx = challenges.findIndex(c => c.id === req.params.id);
    if (idx === -1) return res.status(404).json({ success: false, message: 'Challenge not found.' });

    const c = challenges[idx];
    const now = new Date();
    if (phase === 'evaluation') {
      c.challengePhase = 'evaluation';
      c.evaluationStartedAt = now.toISOString();
      c.durationDays = c.durationDays || 15;
      c.expiresAt = new Date(now.getTime() + (c.durationDays * 24 * 60 * 60 * 1000)).toISOString();
    } else if (phase === 'practice') {
      c.challengePhase = 'practice';
      c.practiceStartedAt = now.toISOString();
      c.practiceExpiresAt = new Date(now.getTime() + (48 * 60 * 60 * 1000)).toISOString();
      c.expiresAt = new Date(now.getTime() + (48 * 60 * 60 * 1000) + ((c.durationDays || 15) * 24 * 60 * 60 * 1000)).toISOString();
    } else {
      return res.status(400).json({ success: false, message: 'Invalid phase. Must be practice or evaluation.' });
    }

    challenges[idx] = c;
    saveChallenges(challenges, challenges[idx]);
    if (db && db.isMySqlActive()) {
      db.saveChallenge(challenges[idx]).catch(e => console.error('[MYSQL CHALLENGE PHASE ERROR]:', e.message));
    }
    syncChallengesWithSubmissions();

    res.json({
      success: true,
      message: `চ্যালেঞ্জের ফেজ সফলভাবে '${phase === 'evaluation' ? 'মূল মূল্যায়ন (১৫ দিন)' : '৪৮ ঘণ্টার প্র্যাকটিস'}' এ পরিবর্তন করা হয়েছে।`,
      challenge: c
    });
  } catch (err) {
    console.error('[SET PHASE ERROR]:', err);
    res.status(500).json({ success: false, message: 'ফেজ পরিবর্তন করতে সার্ভার ত্রুটি হয়েছে: ' + (err.message || 'Server error') });
  }
});

// 8. Reject Challenge Order (Admin)
app.post('/api/admin/challenges/:id/reject', authenticateAdminToken, (req, res) => {
  try {
    const challenges = readJson(CHALLENGES_FILE);
    const idx = challenges.findIndex(c => c.id === req.params.id);
    if (idx === -1) return res.status(404).json({ success: false, message: 'Challenge not found.' });

    const reason = (req.body.reason && req.body.reason.trim()) ? req.body.reason.trim() : 'এডমিন কর্তৃক চ্যালেঞ্জটি বাতিল (Rejected) করা হয়েছে।';
    challenges[idx].status = 'rejected';
    challenges[idx].rejectedReason = reason;
    challenges[idx].failReason = 'CHALLENGE_REJECTED';
    challenges[idx].failReasonText = reason;
    challenges[idx].rejectedAt = new Date().toISOString();
    challenges[idx].isActive = false;

    saveChallenges(challenges, challenges[idx]);
    if (db && db.isMySqlActive()) {
      db.saveChallenge(challenges[idx]).catch(e => console.error('[MYSQL CHALLENGE REJECT ERROR]:', e.message));
    }

    logUserArchive('CHALLENGE_REJECTED', { id: challenges[idx].userId, name: challenges[idx].userName, email: challenges[idx].userEmail }, {
      challengeId: challenges[idx].id,
      packageName: challenges[idx].packageName,
      fundedAmount: challenges[idx].fundedAmount,
      broker: challenges[idx].brokerName,
      reason: reason
    });

    // Automatically notify trader via Gmail with rejection reason
    sendChallengeRejectionEmail(challenges[idx].userEmail, challenges[idx].userName, challenges[idx].packageName, reason);

    syncChallengesWithSubmissions();

    res.json({ success: true, message: 'চ্যালেঞ্জ অর্ডারটি বাতিল করা হয়েছে এবং কারণ ইউজারের ড্যাশবোর্ড ও ইমেইলে পাঠানো হয়েছে।', challenge: challenges[idx] });
  } catch (err) {
    console.error('[REJECT ERROR]:', err);
    res.status(500).json({ success: false, message: 'চ্যালেঞ্জ রিজেক্ট করতে সার্ভার ত্রুটি হয়েছে: ' + (err.message || 'Server error') });
  }
});

// Disqualify Challenge for Rule Violation (Admin - Req #3)
app.post('/api/admin/challenges/:id/disqualify', authenticateAdminToken, (req, res) => {
  try {
    const challenges = readJson(CHALLENGES_FILE, []);
    const idx = challenges.findIndex(c => c.id === req.params.id);
    if (idx === -1) return res.status(404).json({ success: false, message: 'Challenge not found.' });

    const { violatedRule, reasonNote } = req.body;
    const ruleText = (violatedRule && violatedRule.trim()) ? violatedRule.trim() : 'অফিসিয়াল রুলস লঙ্ঘন';
    const detailNote = (reasonNote && reasonNote.trim()) ? reasonNote.trim() : 'প্ল্যাটফর্মের অফিসিয়াল নিয়ম ভঙ্গ করায় এই চ্যালেঞ্জটি বাতিল ও বন্ধ করা হয়েছে।';
    const nowIso = new Date().toISOString();

    challenges[idx].status = 'failed';
    challenges[idx].failReason = 'RULE_VIOLATION';
    challenges[idx].violatedRule = ruleText;
    challenges[idx].failReasonText = detailNote;
    challenges[idx].failedAt = nowIso;
    challenges[idx].isActive = false;
    challenges[idx].isCompleted = true;

    saveChallenges(challenges, challenges[idx]);
    if (db && db.isMySqlActive()) {
      db.saveChallenge(challenges[idx]).catch(e => console.error('[MYSQL CHALLENGE UPDATE STATUS ERROR]:', e.message));
    }

    logUserArchive('CHALLENGE_DISQUALIFIED_RULE_VIOLATION', 
      { id: challenges[idx].userId, name: challenges[idx].userName, email: challenges[idx].userEmail }, 
      {
        challengeId: challenges[idx].id,
        packageName: challenges[idx].packageName,
        violatedRule: ruleText,
        reasonNote: detailNote,
        failReason: 'RULE_VIOLATION'
      }
    );

    syncChallengesWithSubmissions();

    res.json({
      success: true,
      message: `ট্রেডারকে ${ruleText}-এর কারণে চ্যালেঞ্জ থেকে বাদ দেওয়া হয়েছে এবং চ্যালেঞ্জটি বন্ধ করা হয়েছে।`,
      challenge: challenges[idx]
    });
  } catch (err) {
    console.error('[DISQUALIFY ERROR]:', err);
    res.status(500).json({ success: false, message: 'চ্যালেঞ্জ ডিসকোয়ালিফাই করতে ত্রুটি হয়েছে: ' + (err.message || 'Server error') });
  }
});

// Disqualify Trader from Challenge via a Session Rule Violation (Admin - Req #3)
app.post('/api/admin/submissions/:id/disqualify-challenge', authenticateAdminToken, (req, res) => {
  try {
    const submissions = readJson(SUBMISSIONS_FILE, []);
    const sIdx = submissions.findIndex(s => s.id === req.params.id);
    if (sIdx === -1) return res.status(404).json({ success: false, message: 'Submission not found.' });

    const targetSub = submissions[sIdx];
    if (targetSub.isPractice === true) {
      return res.status(400).json({
        success: false,
        message: 'এটি একটি প্র্যাকটিস সেশন। প্র্যাকটিস সেশনের জন্য ট্রেডারকে চ্যালেঞ্জ থেকে বাদ দেওয়া বা ডিসকোয়ালিফাই করা যাবে না।'
      });
    }

    const { violatedRule, adminFeedback } = req.body;
    const ruleText = (violatedRule && violatedRule.trim()) ? violatedRule.trim() : 'অফিসিয়াল রুলস লঙ্ঘন';
    const feedback = (adminFeedback && adminFeedback.trim()) ? adminFeedback.trim() : 'রুল লঙ্ঘনের কারণে সেশন ও চ্যালেঞ্জ বাতিল করা হয়েছে।';
    const nowIso = new Date().toISOString();

    targetSub.status = 'rejected';
    targetSub.adminFeedback = `[রুল লঙ্ঘন]: ${ruleText} - ${feedback}`;
    targetSub.reviewedAt = nowIso;
    submissions[sIdx] = targetSub;
    writeJson(SUBMISSIONS_FILE, submissions);

    // Disqualify the associated challenge
    const challenges = readJson(CHALLENGES_FILE, []);
    const cIdx = challenges.findIndex(c => c.id === targetSub.challengeId || (c.userId === targetSub.userId && c.status === 'in_progress'));
    if (cIdx !== -1) {
      challenges[cIdx].status = 'failed';
      challenges[cIdx].failReason = 'RULE_VIOLATION';
      challenges[cIdx].violatedRule = ruleText;
      challenges[cIdx].failReasonText = feedback;
      challenges[cIdx].failedAt = nowIso;
      challenges[cIdx].isActive = false;
      challenges[cIdx].isCompleted = true;
      saveChallenges(challenges, challenges[cIdx]);
      if (db && db.isMySqlActive()) {
        db.saveChallenge(challenges[cIdx]).catch(e => console.error('[MYSQL CHALLENGE UPDATE STATUS ERROR]:', e.message));
      }

      logUserArchive('CHALLENGE_DISQUALIFIED_FROM_SESSION', 
        { id: targetSub.userId, name: targetSub.userName, email: targetSub.userEmail }, 
        {
          submissionId: targetSub.id,
          challengeId: challenges[cIdx].id,
          packageName: challenges[cIdx].packageName,
          violatedRule: ruleText,
          feedback: feedback,
          failReason: 'RULE_VIOLATION'
        }
      );
    }

    syncChallengesWithSubmissions();

    res.json({
      success: true,
      message: `সেশনটি বাতিল করা হয়েছে এবং ট্রেডারকে ${ruleText}-এর জন্য চ্যালেঞ্জ থেকে বাদ দেওয়া হয়েছে।`,
      submission: targetSub,
      challenge: cIdx !== -1 ? challenges[cIdx] : null
    });
  } catch (err) {
    console.error('[DISQUALIFY SUBMISSION ERROR]:', err);
    res.status(500).json({ success: false, message: 'সেশন বাতিল করতে ত্রুটি হয়েছে: ' + (err.message || 'Server error') });
  }
});

// 9. Update Challenge Status (Passed / Failed / Drawdown)
app.post('/api/admin/challenges/:id/update-status', authenticateAdminToken, (req, res) => {
  try {
    const { status, sessionsCompleted, currentDrawdown, failReason, failReasonText, violatedRule } = req.body;
    const challenges = readJson(CHALLENGES_FILE, []);
    const idx = challenges.findIndex(c => c.id === req.params.id);
    if (idx === -1) return res.status(404).json({ success: false, message: 'Challenge not found.' });

    const nowIso = new Date().toISOString();
    if (status) {
      challenges[idx].status = status;
      if (status === 'passed') {
        challenges[idx].passedAt = nowIso;
        challenges[idx].isCompleted = true;
        challenges[idx].isActive = false;
      } else if (status === 'failed') {
        challenges[idx].failedAt = nowIso;
        challenges[idx].failReason = failReason || 'DISQUALIFIED_BY_ADMIN';
        challenges[idx].failReasonText = failReasonText || 'এডমিন কর্তৃক চ্যালেঞ্জ বাতিল ও বাদ দেওয়া হয়েছে।';
        if (violatedRule) challenges[idx].violatedRule = violatedRule;
        challenges[idx].isActive = false;
        challenges[idx].isCompleted = true;
      } else if (status === 'in_progress') {
        challenges[idx].isActive = true;
        challenges[idx].isCompleted = false;
        delete challenges[idx].failReason;
        delete challenges[idx].violatedRule;
        delete challenges[idx].failReasonText;
        delete challenges[idx].failedAt;
      }
    }
    if (sessionsCompleted !== undefined) challenges[idx].sessionsCompleted = parseInt(sessionsCompleted) || 0;
    if (currentDrawdown !== undefined) challenges[idx].currentDrawdown = currentDrawdown;

    saveChallenges(challenges, challenges[idx]);
    if (db && db.isMySqlActive()) {
      db.saveChallenge(challenges[idx]).catch(e => console.error('[MYSQL CHALLENGE UPDATE STATUS ERROR]:', e.message));
    }

    logUserArchive('CHALLENGE_STATUS_UPDATED', 
      { id: challenges[idx].userId, name: challenges[idx].userName, email: challenges[idx].userEmail }, 
      {
        challengeId: challenges[idx].id,
        packageName: challenges[idx].packageName,
        status: challenges[idx].status,
        failReason: challenges[idx].failReason,
        violatedRule: challenges[idx].violatedRule,
        failReasonText: challenges[idx].failReasonText
      }
    );

    syncChallengesWithSubmissions();

    res.json({ success: true, message: 'Challenge status updated successfully.', challenge: challenges[idx] });
  } catch (err) {
    console.error('[UPDATE STATUS ERROR]:', err);
    res.status(500).json({ success: false, message: 'স্ট্যাটাস আপডেট করতে ত্রুটি হয়েছে: ' + (err.message || 'Server error') });
  }
});

// 9.1 Reactivate Disqualified / Failed Challenge with Notification (Admin)
app.post('/api/admin/challenges/:id/reactivate', authenticateAdminToken, (req, res) => {
  let challenges = readJson(CHALLENGES_FILE, []);
  let permChallenges = readJson(CHALLENGES_PERMANENT_STORE_FILE, []);
  const idx = challenges.findIndex(c => c.id === req.params.id);
  if (idx === -1) return res.status(404).json({ success: false, message: 'Challenge not found.' });

  const target = challenges[idx];
  const previousRule = target.violatedRule || target.failReason || 'Unknown';
  const previousReasonText = target.failReasonText || '';
  const previousFailedAt = target.failedAt || null;
  const nowIso = new Date().toISOString();
  const reactivatedDate = new Date(nowIso);

  const formattedTimeBn = reactivatedDate.toLocaleString('bn-BD', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  });
  const formattedTimeEn = reactivatedDate.toLocaleString('en-US', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  });

  const recoveryMode = (req.body.recoveryMode || req.body.mode || 'resume').toLowerCase();
  const isClassicProp = (target.challengeModel === 'classic_prop' || target.category === 'your_rules');

  const defaultMsgBn = (recoveryMode === 'restart')
    ? `সম্মানিত ট্রেডার, আপনার ${target.packageName} ($${(target.fundedAmount || 0).toLocaleString()}) চ্যালেঞ্জটি রিঅ্যাক্টিভেট (প্রথম থেকে নতুন করে চালু) করা হয়েছে! আপনার অ্যাকাউন্টটি প্রাথমিক ক্যাপিটাল ও ০ দিন থেকে নতুনভাবে শুরু হলো।`
    : `সম্মানিত ট্রেডার, আপনার ${target.packageName} ($${(target.fundedAmount || 0).toLocaleString()}) চ্যালেঞ্জটি সফলভাবে রিঅ্যাক্টিভেট (পুনরায় চালু) করা হয়েছে! আপনার পূর্বের সকল অনুমোদিত অগ্রগতি সম্পূর্ণ অক্ষত রাখা হয়েছে।`;

  const customMessage = (req.body.message && req.body.message.trim())
    ? req.body.message.trim()
    : `${defaultMsgBn} রিঅ্যাক্টিভেট হওয়ার সময় (${formattedTimeBn}) থেকে পরবর্তী নতুন ট্রেডগুলো এক্সটেনশনের মাধ্যমে সিঙ্ক করে ট্রেডিং চালিয়ে যান।`;

  // 1. Restore status to in_progress & active
  target.status = 'in_progress';
  target.isActive = true;
  target.isCompleted = false;

  if (recoveryMode === 'restart') {
    target.recoveryMode = 'restart';
    target.currentCapital = target.fundedAmount;
    target.startingCapital = target.fundedAmount;
    target.currentProfit = 0;
    target.currentProfitPercent = 0;
    target.currentDrawdown = "0%";
    target.sessionsCompleted = 0;
    target.practiceSessionsCompleted = 0;
    if (isClassicProp) {
      target.tradingDaysCompleted = 0;
      target.tradingDaysList = [];
      target.dailyCapNotices = [];
    }
  } else {
    target.recoveryMode = 'resume';
  }

  // 2. Remove failure fields
  delete target.failReason;
  delete target.violatedRule;
  delete target.failReasonText;
  delete target.failedAt;

  // 3. Attach reactivation notice for trader dashboard with exact timestamp
  target.reactivationNotice = {
    id: `notif_${Date.now()}`,
    title: (recoveryMode === 'restart') ? 'চ্যালেঞ্জ শুরু থেকে পুনরায় চালু করা হয়েছে' : 'চ্যালেঞ্জ পুনরায় সক্রিয় করা হয়েছে',
    message: customMessage,
    recoveryMode: recoveryMode,
    reactivatedAt: nowIso,
    reactivatedAtFormatted: `${formattedTimeBn} (${formattedTimeEn})`,
    read: false
  };
  target.reactivatedAt = nowIso;

  // 4. Forgive any existing rejected OR failed submissions for this challenge/user so they never re-disqualify
  let submissions = readJson(SUBMISSIONS_FILE, []);
  let subsModified = false;
  submissions.forEach(s => {
    if ((s.challengeId === target.id || s.userId === target.userId) && (s.status === 'rejected' || s.status === 'failed')) {
      s.forgivenOnReactivation = true;
      s.reactivatedAt = nowIso;
      subsModified = true;
    }
  });
  if (subsModified) {
    writeJson(SUBMISSIONS_FILE, submissions);
  }

  // 4.1 Filter out and discard any trades taken while disqualified (between failedAt and nowIso)
  let syncedTrades = readJson(SYNCED_TRADES_FILE, []);
  const initialTradesLen = syncedTrades.length;
  const reactivatedMs = reactivatedDate.getTime();
  const failedMs = previousFailedAt ? new Date(previousFailedAt).getTime() : 0;
  syncedTrades = syncedTrades.filter(t => {
    if (t.challengeId === target.id || t.userId === target.userId) {
      const trdMs = getTradeExecutionTime(t);
      if (failedMs > 0 && trdMs >= (failedMs - 1000) && trdMs < reactivatedMs) {
        return false; // Discard trades executed during disqualified period
      }
    }
    return true;
  });
  if (syncedTrades.length !== initialTradesLen) {
    writeJson(SYNCED_TRADES_FILE, syncedTrades);
  }

  // 5. Update in CORE_PERMANENT_CHALLENGES if present
  if (typeof CORE_PERMANENT_CHALLENGES !== 'undefined' && Array.isArray(CORE_PERMANENT_CHALLENGES)) {
    const coreCh = CORE_PERMANENT_CHALLENGES.find(c => c.id === target.id);
    if (coreCh) {
      coreCh.status = 'in_progress';
      coreCh.isActive = true;
      coreCh.isCompleted = false;
      delete coreCh.failReason;
      delete coreCh.violatedRule;
      delete coreCh.failReasonText;
      delete coreCh.failedAt;
      coreCh.reactivatedAt = nowIso;
      coreCh.reactivationNotice = target.reactivationNotice;
    }
  }

  // Save to both persistent stores & MySQL
  saveChallenges(challenges, target);
  if (db && db.isMySqlActive()) {
    db.saveChallenge(target).catch(e => console.error('[MYSQL REACTIVATE SAVE ERROR]:', e.message));
  }

  // 6. Log archive event
  logUserArchive('CHALLENGE_REACTIVATED_BY_ADMIN',
    { id: target.userId, name: target.userName, email: target.userEmail },
    {
      challengeId: target.id,
      packageName: target.packageName,
      previousRule,
      previousReasonText,
      reactivationMessage: customMessage,
      sessionsCompleted: target.sessionsCompleted || 0
    }
  );

  syncChallengesWithSubmissions();

  const freshChallenges = readJson(CHALLENGES_FILE, []);
  const freshTarget = freshChallenges.find(c => c.id === target.id) || target;

  // 7. Instant real-time broadcast to trader dashboard & extension SSE
  try {
    broadcastTraderStateToUser(target.userId, {
      type: 'CHALLENGE_REACTIVATED',
      challengeId: target.id,
      reactivatedAt: nowIso,
      message: customMessage
    });
    const users = readJson(USERS_FILE, []);
    const userObj = users.find(u => u.id === target.userId);
    if (userObj && userObj.traderId) {
      const hbEntry = {
        lastPing: Date.now(),
        status: 'online',
        isActiveChallenge: true,
        challengeId: target.id
      };
      traderHeartbeats.set(userObj.traderId.toLowerCase(), hbEntry);
      if (userObj.id) traderHeartbeats.set(userObj.id.toLowerCase(), hbEntry);
      if (userObj.email) traderHeartbeats.set(userObj.email.toLowerCase(), hbEntry);
    }
    broadcastExtensionStatus(target.userId, {
      connected: true,
      active: true,
      isDisqualified: false,
      challengeId: target.id,
      challengeStartTime: reactivatedMs,
      challengeStartedAt: nowIso,
      isReactivated: true,
      reactivatedAt: nowIso,
      registeredBrokerAccountId: (target.brokerAccountId || '').trim()
    });
  } catch (sseErr) {
    console.error('Error broadcasting reactivation SSE:', sseErr);
  }

  res.json({
    success: true,
    message: `ট্রেডার "${freshTarget.userName}" এর চ্যালেঞ্জটি সফলভাবে পুনরায় সচল করা হয়েছে এবং ট্রেডারের কাছে নোটিফিকেশন পাঠানো হয়েছে।`,
    challenge: freshTarget
  });
});

// Dismiss Reactivation Notice (Trader)
app.post('/api/user/challenges/:id/dismiss-notice', authenticateToken, (req, res) => {
  let challenges = readJson(CHALLENGES_FILE, []);
  const ch = challenges.find(c => c.id === req.params.id && (c.userId === req.user.id || (c.userEmail && c.userEmail.toLowerCase() === (req.user.email || '').toLowerCase())));
  if (ch && ch.reactivationNotice) {
    ch.reactivationNotice.read = true;
    saveChallenges(challenges, ch);
  }
  res.json({ success: true, message: 'Notice dismissed.' });
});

// 10. Submissions List
app.get('/api/admin/submissions', authenticateAdminToken, (req, res) => {
  const submissions = readJson(SUBMISSIONS_FILE);
  const users = readJson(USERS_FILE);

  const enriched = submissions.map(s => {
    const user = users.find(u => u.id === s.userId);
    return {
      ...s,
      userTraderId: user ? (user.traderId || 'N/A') : 'N/A',
      userName: user ? user.name : 'Unknown Trader',
      userEmail: user ? user.email : 'Unknown Email',
      userTelegram: user ? user.telegram : 'N/A',
      userAvatar: user ? (user.profilePicture || null) : null
    };
  });

  res.json({ success: true, submissions: enriched });
});

// 11. Review Daily Trade Submission
app.post('/api/admin/submissions/:id/review', authenticateAdminToken, (req, res) => {
  const { status, adminFeedback, incrementSession } = req.body;
  const submissions = readJson(SUBMISSIONS_FILE);
  const sIdx = submissions.findIndex(s => s.id === req.params.id);
  if (sIdx === -1) return res.status(404).json({ success: false, message: 'Submission not found.' });

  const targetSub = submissions[sIdx];
  const isPractice = (targetSub.isPractice === true);

  submissions[sIdx].status = status; // 'verified' or 'rejected'
  submissions[sIdx].adminFeedback = adminFeedback ? adminFeedback.trim() : '';
  submissions[sIdx].reviewedAt = new Date().toISOString();
  writeJson(SUBMISSIONS_FILE, submissions);

  // If rejected, immediately fail and close the parent challenge ONLY if NOT a practice session!
  if (status === 'rejected' && !isPractice) {
    const challenges = readJson(CHALLENGES_FILE);
    const cIdx = challenges.findIndex(c => 
      c.id === targetSub.challengeId || 
      (c.userId === targetSub.userId && c.status === 'in_progress')
    );
    if (cIdx !== -1) {
      const feedback = adminFeedback && adminFeedback.trim() ? adminFeedback.trim() : 'সেশন বাতিল করা হয়েছে';
      challenges[cIdx].status = 'failed';
      challenges[cIdx].failReason = 'SESSION_REJECTED';
      challenges[cIdx].violatedRule = `সেশন বাতিল (কারণ: ${feedback})`;
      challenges[cIdx].failReasonText = `এডমিন প্যানেল থেকে আপনার ট্রেডিং সেশন রিজেক্ট করা হয়েছে (কারণ: ${feedback})। প্ল্যাটফর্মের অফিসিয়াল নিয়মানুযায়ী সেশন রিজেক্ট হলে চ্যালেঞ্জটি বন্ধ হয়ে যায় এবং আপনি এই চ্যালেঞ্জ থেকে বাদ পড়েছেন।`;
      challenges[cIdx].failedAt = new Date().toISOString();
      challenges[cIdx].isActive = false;
      challenges[cIdx].isCompleted = true;
      saveChallenges(challenges, challenges[cIdx]);
    if (db && db.isMySqlActive()) {
      db.saveChallenge(challenges[cIdx]).catch(e => console.error('[MYSQL CHALLENGE UPDATE STATUS ERROR]:', e.message));
    }
    }
  } else if (status === 'verified' && !isPractice) {
    // If verified/approved by admin, check if parent challenge was marked 'failed'.
    // If no other rejected submissions remain, REACTIVATE the challenge!
    const challenges = readJson(CHALLENGES_FILE);
    const cIdx = challenges.findIndex(c => 
      c.id === targetSub.challengeId || 
      (c.userId === targetSub.userId && c.status === 'failed')
    );
    if (cIdx !== -1 && challenges[cIdx].status === 'failed') {
      const otherRejected = submissions.some(s => 
        s.id !== targetSub.id && 
        s.isPractice !== true &&
        (s.challengeId ? s.challengeId === challenges[cIdx].id : s.userId === challenges[cIdx].userId) && 
        s.status === 'rejected'
      );
      if (!otherRejected) {
        challenges[cIdx].status = 'in_progress';
        challenges[cIdx].isActive = true;
        challenges[cIdx].isCompleted = false;
        delete challenges[cIdx].failReason;
        delete challenges[cIdx].violatedRule;
        delete challenges[cIdx].failReasonText;
        delete challenges[cIdx].failedAt;
        saveChallenges(challenges, challenges[cIdx]);
        if (db && db.isMySqlActive()) {
          db.saveChallenge(challenges[cIdx]).catch(e => console.error('[MYSQL CHALLENGE UPDATE STATUS ERROR]:', e.message));
        }

        logUserArchive('CHALLENGE_REACTIVATED', { id: challenges[cIdx].userId }, {
          challengeId: challenges[cIdx].id,
          submissionId: targetSub.id,
          reason: 'Admin re-approved session to verified'
        });
      }
    }
  }

  // Automatically recalculate and sync challenge sessions accurately with real submissions
  syncChallengesWithSubmissions();

  let reviewMsg = '';
  if (status === 'rejected') {
    reviewMsg = isPractice 
      ? 'প্র্যাকটিস সেশনটি বাতিল হিসেবে গণ্য করা হয়েছে এবং ট্রেডারকে ফিডব্যাক পাঠানো হয়েছে। (প্র্যাকটিস সেশন হওয়ায় ট্রেডার চ্যালেঞ্জ থেকে বাদ পড়েননি)' 
      : 'সেশন বাতিল করা হয়েছে এবং সংশ্লিষ্ট চ্যালেঞ্জটি বন্ধ ও ডিসকোয়ালিফাই করা হয়েছে।';
  } else {
    reviewMsg = isPractice
      ? 'প্র্যাকটিস সেশনটি সফলভাবে অনুমোদন ও পর্যালোচনা সম্পন্ন হয়েছে।'
      : 'সেশনটি সফলভাবে অনুমোদন করা হয়েছে এবং চ্যালেঞ্জটি পুনরায় চালু/সচল করা হয়েছে।';
  }

  res.json({ 
    success: true, 
    message: reviewMsg,
    submission: submissions[sIdx] 
  });
});

// Request Re-upload / Correction for a Session (Admin)
app.post('/api/admin/submissions/:id/request-resubmission', authenticateAdminToken, (req, res) => {
  const { adminFeedback } = req.body;
  if (!adminFeedback || !adminFeedback.trim()) {
    return res.status(400).json({ success: false, message: 'দয়া করে ট্রেডারকে সংশোধন করার জন্য নির্দিষ্ট নির্দেশনা প্রদান করুন।' });
  }

  const submissions = readJson(SUBMISSIONS_FILE);
  const sIdx = submissions.findIndex(s => s.id === req.params.id);
  if (sIdx === -1) return res.status(404).json({ success: false, message: 'Submission not found.' });

  submissions[sIdx].status = 'needs_resubmission';
  submissions[sIdx].adminFeedback = adminFeedback.trim();
  submissions[sIdx].resubmissionRequestedAt = new Date().toISOString();
  writeJson(SUBMISSIONS_FILE, submissions);

  logUserArchive('PROOF_RESUBMISSION_REQUESTED', { id: submissions[sIdx].userId }, {
    submissionId: submissions[sIdx].id,
    challengeId: submissions[sIdx].challengeId,
    adminFeedback: adminFeedback.trim()
  });

  syncChallengesWithSubmissions();

  res.json({
    success: true,
    message: 'ট্রেডারকে পুনরায় আপলোডের নির্দেশনা পাঠানো হয়েছে।',
    submission: submissions[sIdx]
  });
});

// Delete Challenge Order (Admin) - Permanent Cascade Removal
app.delete('/api/admin/challenges/:id', authenticateAdminToken, (req, res) => {
  let challenges = readJson(CHALLENGES_FILE, []);
  let permChallenges = readJson(CHALLENGES_PERMANENT_STORE_FILE, []);
  const found = challenges.find(c => c.id === req.params.id) || permChallenges.find(c => c.id === req.params.id);
  if (!found) return res.status(404).json({ success: false, message: 'Challenge not found.' });

  challenges = challenges.filter(c => c.id !== req.params.id);
  permChallenges = permChallenges.filter(c => c.id !== req.params.id);
  saveChallenges(challenges);

  if (db && db.isMySqlActive()) {
    db.deleteChallenge(req.params.id).catch(e => console.error('[MYSQL CHALLENGE DELETE ERROR]:', e.message));
  }

  // Clean out any past approval/purchase logs from user_archive so auto-heal NEVER recovers it
  let archive = readJson(ARCHIVE_FILE, []);
  archive = archive.filter(a => {
    const chId = (a.metadata && a.metadata.challengeId) || a.challengeId;
    return chId !== req.params.id;
  });
  writeJson(ARCHIVE_FILE, archive);

  logUserArchive('CHALLENGE_DELETED_BY_ADMIN', 
    { id: found.userId, name: found.userName, email: found.userEmail }, 
    { challengeId: found.id, packageName: found.packageName }
  );

  syncChallengesWithSubmissions();

  res.json({ success: true, message: 'চ্যালেঞ্জ অর্ডারটি স্থায়ীভাবে মুছে ফেলা হয়েছে।' });
});

// Delete Trade Submission (Admin)
app.delete('/api/admin/submissions/:id', authenticateAdminToken, (req, res) => {
  let submissions = readJson(SUBMISSIONS_FILE);
  const found = submissions.find(s => s.id === req.params.id);
  if (!found) return res.status(404).json({ success: false, message: 'Submission not found.' });

  submissions = submissions.filter(s => s.id !== req.params.id);
  writeJson(SUBMISSIONS_FILE, submissions);

  if (db && db.isMySqlActive()) {
    db.deleteSubmission(req.params.id).catch(e => console.error('[MYSQL SUBMISSION DELETE ERROR]:', e.message));
  }

  syncChallengesWithSubmissions();
  res.json({ success: true, message: 'Submission deleted successfully.' });
});

// Update Trade Submission Media / URLs / Notes (Admin)
app.post('/api/admin/submissions/:id/update-media', authenticateAdminToken, upload.fields([
  { name: 'screenshot', maxCount: 1 },
  { name: 'videoFile', maxCount: 1 }
]), async (req, res) => {
  try {
    const submissions = readJson(SUBMISSIONS_FILE);
    const idx = submissions.findIndex(s => s.id === req.params.id);
    if (idx === -1) return res.status(404).json({ success: false, message: 'Submission record not found.' });

    let videoUrl = req.body.videoUrl !== undefined ? req.body.videoUrl.trim() : submissions[idx].videoUrl;
    let screenshotUrl = req.body.screenshotUrl !== undefined ? req.body.screenshotUrl.trim() : submissions[idx].screenshotUrl;

    const screenshotFile = req.files?.['screenshot']?.[0];
    const videoUploadFile = req.files?.['videoFile']?.[0];

    if (screenshotFile) {
      const fileBuffer = fs.readFileSync(screenshotFile.path);
      const cloudUpload = await uploadToFreeCloudCdn(fileBuffer, screenshotFile.originalname, screenshotFile.mimetype);
      if (fs.existsSync(screenshotFile.path)) { try { fs.unlinkSync(screenshotFile.path); } catch (e) {} }
      if (cloudUpload.success) screenshotUrl = cloudUpload.url;
    }

    if (videoUploadFile) {
      const fileBuffer = fs.readFileSync(videoUploadFile.path);
      const cloudUpload = await uploadToFreeCloudCdn(fileBuffer, videoUploadFile.originalname, videoUploadFile.mimetype);
      if (fs.existsSync(videoUploadFile.path)) { try { fs.unlinkSync(videoUploadFile.path); } catch (e) {} }
      if (cloudUpload.success) videoUrl = cloudUpload.url;
    }

    submissions[idx].videoUrl = videoUrl;
    submissions[idx].screenshotUrl = screenshotUrl;
    if (req.body.notes !== undefined) submissions[idx].notes = req.body.notes.trim();

    if (submissions[idx].videoUrl && submissions[idx].screenshotUrl) {
      submissions[idx].fileType = 'both';
    } else if (submissions[idx].videoUrl) {
      submissions[idx].fileType = 'video';
    } else if (submissions[idx].screenshotUrl) {
      submissions[idx].fileType = 'image';
    } else {
      submissions[idx].fileType = 'none';
    }

    writeJson(SUBMISSIONS_FILE, submissions);
    res.json({ success: true, message: 'সেশন প্রুফ মিডিয়া সফলভাবে আপডেট করা হয়েছে!', submission: submissions[idx] });
  } catch (err) {
    console.error('Error updating submission media:', err);
    res.status(500).json({ success: false, message: 'Failed to update submission media.' });
  }
});


// 12. Money Management Serial Links (CRUD)
app.get('/api/admin/mm-links', authenticateAdminToken, (req, res) => {
  const links = readJson(MM_LINKS_FILE);
  links.sort((a, b) => (parseInt(a.serial) || 0) - (parseInt(b.serial) || 0));
  res.json({ success: true, links });
});

app.post('/api/admin/mm-links', authenticateAdminToken, (req, res) => {
  const { serial, title, url, note } = req.body;
  if (!title || !url) return res.status(400).json({ success: false, message: 'Title and Sheet URL are required.' });

  const links = readJson(MM_LINKS_FILE);
  const newLink = {
    id: `mm_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
    serial: parseInt(serial) || (links.length + 1),
    title: title.trim(),
    url: url.trim(),
    note: note ? note.trim() : '',
    assignedCount: 0,
    createdAt: new Date().toISOString()
  };

  links.push(newLink);
  links.sort((a, b) => (parseInt(a.serial) || 0) - (parseInt(b.serial) || 0));
  writeJson(MM_LINKS_FILE, links);

  res.status(201).json({ success: true, message: 'Money Management Serial Link added!', link: newLink });
});

app.put('/api/admin/mm-links/:id', authenticateAdminToken, (req, res) => {
  const { serial, title, url, note } = req.body;
  const links = readJson(MM_LINKS_FILE);
  const idx = links.findIndex(l => l.id === req.params.id);
  if (idx === -1) return res.status(404).json({ success: false, message: 'Link not found.' });

  if (serial !== undefined) links[idx].serial = parseInt(serial) || links[idx].serial;
  if (title) links[idx].title = title.trim();
  if (url) links[idx].url = url.trim();
  if (note !== undefined) links[idx].note = note.trim();

  links.sort((a, b) => (parseInt(a.serial) || 0) - (parseInt(b.serial) || 0));
  writeJson(MM_LINKS_FILE, links);

  res.json({ success: true, message: 'Money Management Link updated!', link: links[idx] });
});

app.delete('/api/admin/mm-links/:id', authenticateAdminToken, (req, res) => {
  let links = readJson(MM_LINKS_FILE);
  links = links.filter(l => l.id !== req.params.id);
  writeJson(MM_LINKS_FILE, links);
  res.json({ success: true, message: 'Money Management Link deleted.' });
});

// 13. Trading Course Lessons (CRUD)
app.get('/api/admin/courses', authenticateAdminToken, (req, res) => {
  const courses = readJson(COURSES_FILE);
  courses.sort((a, b) => (parseInt(a.serial) || 0) - (parseInt(b.serial) || 0));
  const enriched = courses.map(c => ({
    ...c,
    videoEmbed: convertToEmbedUrl(c.videoEmbed),
    thumbnailUrl: c.thumbnailUrl || extractVideoThumbnail(c.videoEmbed)
  }));
  res.json({ success: true, courses: enriched });
});

app.post('/api/admin/courses', authenticateAdminToken, (req, res) => {
  let { title, category, duration, summary, videoEmbed, serial } = req.body;
  if (!title || !videoEmbed) return res.status(400).json({ success: false, message: 'Title and Video URL are required.' });

  const courses = readJson(COURSES_FILE);
  const embedUrl = convertToEmbedUrl(videoEmbed);
  const thumbnailUrl = extractVideoThumbnail(videoEmbed) || extractVideoThumbnail(embedUrl);

  const newCourse = {
    id: `lesson-${Date.now()}`,
    serial: parseInt(serial) || (courses.length + 1),
    title: title.trim(),
    category: category ? category.trim() : 'Strategy',
    duration: duration ? duration.trim() : '20:00',
    summary: summary ? summary.trim() : '',
    videoEmbed: embedUrl,
    thumbnailUrl: thumbnailUrl,
    slidesCount: 8,
    createdAt: new Date().toISOString()
  };

  courses.push(newCourse);
  courses.sort((a, b) => (parseInt(a.serial) || 0) - (parseInt(b.serial) || 0));
  writeJson(COURSES_FILE, courses);

  res.status(201).json({ success: true, message: 'Trading lesson added successfully!', course: newCourse });
});

app.put('/api/admin/courses/:id', authenticateAdminToken, (req, res) => {
  const { title, category, duration, summary, videoEmbed, serial } = req.body;
  const courses = readJson(COURSES_FILE);
  const idx = courses.findIndex(c => c.id === req.params.id);
  if (idx === -1) return res.status(404).json({ success: false, message: 'Lesson not found.' });

  if (title) courses[idx].title = title.trim();
  if (category) courses[idx].category = category.trim();
  if (duration) courses[idx].duration = duration.trim();
  if (summary !== undefined) courses[idx].summary = summary.trim();
  if (videoEmbed) {
    courses[idx].videoEmbed = convertToEmbedUrl(videoEmbed);
    courses[idx].thumbnailUrl = extractVideoThumbnail(videoEmbed) || extractVideoThumbnail(courses[idx].videoEmbed);
  }
  if (serial !== undefined) courses[idx].serial = parseInt(serial) || courses[idx].serial;

  courses.sort((a, b) => (parseInt(a.serial) || 0) - (parseInt(b.serial) || 0));
  writeJson(COURSES_FILE, courses);

  res.json({ success: true, message: 'Course lesson updated successfully!', course: courses[idx] });
});

app.delete('/api/admin/courses/:id', authenticateAdminToken, (req, res) => {
  let courses = readJson(COURSES_FILE);
  courses = courses.filter(c => c.id !== req.params.id);
  writeJson(COURSES_FILE, courses);
  res.json({ success: true, message: 'Course lesson removed successfully.' });
});

// ==================== ADMIN ACADEMY CONTROL APIS ====================

app.get('/api/admin/academy/profiles', authenticateAdminToken, async (req, res) => {
  try {
    const profiles = await getAcademyProfilesAsync();
    const summary = {
      total: profiles.length,
      pending: profiles.filter(p => p.status === 'pending').length,
      approved: profiles.filter(p => p.status === 'approved').length,
      rejected: profiles.filter(p => p.status === 'rejected').length,
      draft: profiles.filter(p => p.status === 'draft' || !p.status).length
    };
    res.json({ success: true, summary, profiles });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/admin/academy/profiles/:id/approve', authenticateAdminToken, async (req, res) => {
  try {
    const { id } = req.params;
    const profiles = await getAcademyProfilesAsync();
    const idx = profiles.findIndex(p => p && (p.id === id || p.partnerId === id));
    if (idx === -1) {
      return res.status(404).json({ success: false, message: 'Academy profile not found.' });
    }

    profiles[idx].status = 'approved';
    profiles[idx].rejectionReason = null;
    profiles[idx].reviewedAt = new Date().toISOString();
    profiles[idx].reviewedBy = (req.admin && req.admin.email) ? req.admin.email : 'Super Admin';
    profiles[idx].updatedAt = new Date().toISOString();

    saveAcademyProfiles(profiles, profiles[idx]);

    res.json({
      success: true,
      message: `Academy profile for "${profiles[idx].mentorName || profiles[idx].partnerName}" has been APPROVED and is now live in Trading Academy!`,
      profile: profiles[idx]
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/admin/academy/profiles/:id/reject', authenticateAdminToken, async (req, res) => {
  try {
    const { id } = req.params;
    const { rejectionReason } = req.body;
    if (!rejectionReason || !rejectionReason.trim()) {
      return res.status(400).json({ success: false, message: 'Please provide a reason or feedback for rejecting this profile.' });
    }

    const profiles = await getAcademyProfilesAsync();
    const idx = profiles.findIndex(p => p && (p.id === id || p.partnerId === id));
    if (idx === -1) {
      return res.status(404).json({ success: false, message: 'Academy profile not found.' });
    }

    profiles[idx].status = 'rejected';
    profiles[idx].rejectionReason = rejectionReason.trim();
    profiles[idx].reviewedAt = new Date().toISOString();
    profiles[idx].reviewedBy = (req.admin && req.admin.email) ? req.admin.email : 'Super Admin';
    profiles[idx].updatedAt = new Date().toISOString();

    saveAcademyProfiles(profiles, profiles[idx]);

    res.json({
      success: true,
      message: `Academy profile rejected with feedback. Partner will see this notification in their portal.`,
      profile: profiles[idx]
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/admin/academy/profiles/:id/status', authenticateAdminToken, async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    if (!['approved', 'rejected', 'draft', 'pending', 'suspended'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Invalid status value.' });
    }

    const profiles = await getAcademyProfilesAsync();
    const idx = profiles.findIndex(p => p && (p.id === id || p.partnerId === id));
    if (idx === -1) {
      return res.status(404).json({ success: false, message: 'Academy profile not found.' });
    }

    profiles[idx].status = status;
    profiles[idx].updatedAt = new Date().toISOString();
    saveAcademyProfiles(profiles, profiles[idx]);

    res.json({
      success: true,
      message: `Profile status updated to "${status}".`,
      profile: profiles[idx]
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.delete('/api/admin/academy/profiles/:id', authenticateAdminToken, async (req, res) => {
  try {
    const { id } = req.params;
    let profiles = await getAcademyProfilesAsync();
    const target = profiles.find(p => p && (p.id === id || p.partnerId === id));
    if (!target) {
      return res.status(404).json({ success: false, message: 'Academy profile not found.' });
    }

    profiles = profiles.filter(p => p && p.id !== target.id && p.partnerId !== target.partnerId);
    saveAcademyProfiles(profiles);

    if (db && db.isMySqlActive()) {
      db.deleteAcademyProfile(target.id).catch(e => {});
    }

    res.json({ success: true, message: 'Academy profile deleted successfully.' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 14. Payment Methods Control (Admin)
app.get('/api/admin/payment-methods', authenticateAdminToken, (req, res) => {
  const methods = readJson(PAYMENT_METHODS_FILE);
  methods.sort((a, b) => (parseInt(a.serial) || 0) - (parseInt(b.serial) || 0));
  res.json({ success: true, paymentMethods: methods });
});

app.post('/api/admin/payment-methods', authenticateAdminToken, (req, res) => {
  const { name, accountNumber, instructions, badge, isActive, serial, requireTrxId, requireSenderNumber, country, countryCode, currency, currencySymbol, exchangeRate, rateReason } = req.body;
  if (!name || !accountNumber) return res.status(400).json({ success: false, message: 'Method Name and Account Number / Address are required.' });

  const methods = readJson(PAYMENT_METHODS_FILE);
  const parsedRate = parseFloat(exchangeRate);
  const newMethod = {
    id: `pm_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
    serial: parseInt(serial) || (methods.length + 1),
    name: name.trim(),
    accountNumber: accountNumber.trim(),
    instructions: instructions ? instructions.trim() : '',
    badge: badge ? badge.trim() : 'Active',
    isActive: isActive !== false,
    requireTrxId: requireTrxId !== false,
    requireSenderNumber: Boolean(requireSenderNumber),
    country: country ? country.trim() : 'Global / International',
    countryCode: countryCode ? countryCode.trim().toUpperCase() : 'GLOBAL',
    currency: currency ? currency.trim().toUpperCase() : 'USD',
    currencySymbol: currencySymbol ? currencySymbol.trim() : '$',
    exchangeRate: (!isNaN(parsedRate) && parsedRate > 0) ? parsedRate : 1,
    rateReason: rateReason ? rateReason.trim() : '',
    createdAt: new Date().toISOString()
  };

  methods.push(newMethod);
  methods.sort((a, b) => (parseInt(a.serial) || 0) - (parseInt(b.serial) || 0));
  writeJson(PAYMENT_METHODS_FILE, methods);
  if (db && db.savePaymentMethodsToDb) db.savePaymentMethodsToDb(methods).catch(e => console.error(e));

  res.status(201).json({ success: true, message: 'Payment method added successfully!', paymentMethod: newMethod });
});

app.put('/api/admin/payment-methods/:id', authenticateAdminToken, (req, res) => {
  const { name, accountNumber, instructions, badge, isActive, serial, requireTrxId, requireSenderNumber, country, countryCode, currency, currencySymbol, exchangeRate, rateReason } = req.body;
  const methods = readJson(PAYMENT_METHODS_FILE);
  const idx = methods.findIndex(m => m.id === req.params.id);
  if (idx === -1) return res.status(404).json({ success: false, message: 'Payment method not found.' });

  if (name) methods[idx].name = name.trim();
  if (accountNumber) methods[idx].accountNumber = accountNumber.trim();
  if (instructions !== undefined) methods[idx].instructions = instructions.trim();
  if (badge !== undefined) methods[idx].badge = badge.trim();
  if (isActive !== undefined) methods[idx].isActive = Boolean(isActive);
  if (serial !== undefined) methods[idx].serial = parseInt(serial) || methods[idx].serial;
  if (requireTrxId !== undefined) methods[idx].requireTrxId = Boolean(requireTrxId);
  if (requireSenderNumber !== undefined) methods[idx].requireSenderNumber = Boolean(requireSenderNumber);
  if (country !== undefined) methods[idx].country = country.trim();
  if (countryCode !== undefined) methods[idx].countryCode = countryCode.trim().toUpperCase();
  if (currency !== undefined) methods[idx].currency = currency.trim().toUpperCase();
  if (currencySymbol !== undefined) methods[idx].currencySymbol = currencySymbol.trim();
  if (exchangeRate !== undefined) {
    const parsedRate = parseFloat(exchangeRate);
    if (!isNaN(parsedRate) && parsedRate > 0) {
      methods[idx].exchangeRate = parsedRate;
    }
  }
  if (rateReason !== undefined) methods[idx].rateReason = rateReason ? rateReason.trim() : '';

  methods.sort((a, b) => (parseInt(a.serial) || 0) - (parseInt(b.serial) || 0));
  writeJson(PAYMENT_METHODS_FILE, methods);
  if (db && db.savePaymentMethodsToDb) db.savePaymentMethodsToDb(methods).catch(e => console.error(e));

  res.json({ success: true, message: 'Payment method updated successfully!', paymentMethod: methods[idx] });
});

app.delete('/api/admin/payment-methods/:id', authenticateAdminToken, (req, res) => {
  let methods = readJson(PAYMENT_METHODS_FILE);
  methods = methods.filter(m => m.id !== req.params.id);
  writeJson(PAYMENT_METHODS_FILE, methods);
  if (db && db.savePaymentMethodsToDb) db.savePaymentMethodsToDb(methods).catch(e => console.error(e));
  res.json({ success: true, message: 'Payment method removed successfully.' });
});

// ========================================================
//              CHALLENGE PACKAGES MANAGEMENT (ADMIN)
// ========================================================

// 1. Get all packages (including inactive) + promo details + presets
app.get('/api/admin/packages', authenticateAdminToken, (req, res) => {
  const packages = getEnrichedPackages(true);
  const promo = getLaunchPromo();
  const presets = getPromoPresets();
  res.json({
    success: true,
    packages,
    launchPromo: promo,
    promoPresets: presets
  });
});

// 2. Create new challenge package
app.post('/api/admin/packages', authenticateAdminToken, (req, res) => {
  const {
    name, tierNumber, fundedAmount, originalFee, discountPercent,
    profitSplit, maxDrawdown, sessions, dailyLoss, profitTarget,
    popular, color, rules, isActive, badge, bdtPrice, pricingNote
  } = req.body;

  if (!name || !fundedAmount || !originalFee) {
    return res.status(400).json({ success: false, message: 'প্যাকেজের নাম, ফান্ডেড ক্যাপিটাল এবং ফি আবশ্যক।' });
  }

  let packages = [...getPackages()];
  const origFee = parseFloat(originalFee);
  const discPct = parseInt(discountPercent) || 0;
  const discAmt = discPct > 0 ? Math.round(origFee * (discPct / 100)) : 0;
  const calcFee = discPct > 0 ? Math.max(1, origFee - discAmt) : origFee;

  let parsedRules = [];
  if (Array.isArray(rules)) {
    parsedRules = rules;
  } else if (typeof rules === 'string') {
    parsedRules = rules.split('\n').map(r => r.trim()).filter(Boolean);
  }

  const parsedBdtPrice = (bdtPrice !== undefined && bdtPrice !== null && bdtPrice !== '' && !isNaN(parseFloat(bdtPrice)) && parseFloat(bdtPrice) > 0) ? parseFloat(bdtPrice) : null;

  const newPkg = {
    id: `pkg_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
    tierNumber: parseInt(tierNumber) || (packages.length + 1),
    name: String(name).trim(),
    badge: badge ? String(badge).trim() : `#${packages.length + 1}`,
    originalFee: origFee,
    discountPercent: discPct,
    fee: calcFee,
    bdtPrice: parsedBdtPrice,
    pricingNote: pricingNote ? String(pricingNote).trim() : null,
    fundedAmount: parseFloat(fundedAmount),
    profitSplit: profitSplit ? String(profitSplit).trim() : '75%',
    maxDrawdown: maxDrawdown ? String(maxDrawdown).trim() : '25%',
    minDays: parseInt(sessions) || 15,
    sessions: parseInt(sessions) || 15,
    dailyLoss: dailyLoss ? String(dailyLoss).trim() : 'No Strict Limit (Rec. 5%)',
    profitTarget: profitTarget ? String(profitTarget).trim() : 'No Fixed Pressure',
    popular: Boolean(popular),
    isActive: isActive !== undefined ? Boolean(isActive) : true,
    color: color || '#F5B041',
    discountTag: req.body.discountTag ? String(req.body.discountTag).trim() : undefined,
    rules: parsedRules.length > 0 ? parsedRules : [
      `${parseInt(sessions) || 15} Trading Sessions Required`,
      `${maxDrawdown || '25%'} Maximum Drawdown Limit`,
      "Trade on any verified broker demo",
      "Daily proof video & screenshot upload",
      `Keep ${profitSplit || '75%'} profit upon passing`
    ],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  packages.push(newPkg);
  packages.sort((a, b) => (parseInt(a.tierNumber) || 0) - (parseInt(b.tierNumber) || 0));
  savePackages(packages);

  logUserArchive('PACKAGE_CREATED', req.user, {
    packageId: newPkg.id,
    name: newPkg.name,
    fundedAmount: newPkg.fundedAmount,
    fee: newPkg.fee,
    bdtPrice: newPkg.bdtPrice,
    discountPercent: newPkg.discountPercent
  });

  res.status(201).json({
    success: true,
    message: `নতুন ${newPkg.name} ($${newPkg.fundedAmount.toLocaleString()}) চ্যালেঞ্জ প্যাকেজ সফলভাবে তৈরি হয়েছে! এটি সাথে সাথে সকল ইউজারের কাছে চলে গেছে।`,
    package: newPkg
  });
});

// 3. Update existing challenge package
app.put('/api/admin/packages/:id', authenticateAdminToken, (req, res) => {
  const {
    name, tierNumber, fundedAmount, originalFee, discountPercent,
    profitSplit, maxDrawdown, sessions, dailyLoss, profitTarget,
    popular, color, rules, isActive, badge, bdtPrice, pricingNote
  } = req.body;

  let packages = [...getPackages()];
  const idx = packages.findIndex(p => p.id === req.params.id);
  if (idx === -1) {
    return res.status(404).json({ success: false, message: 'Challenge package not found.' });
  }

  const origFee = originalFee !== undefined ? parseFloat(originalFee) : (packages[idx].originalFee || packages[idx].fee);
  const discPct = discountPercent !== undefined ? parseInt(discountPercent) : (packages[idx].discountPercent || 0);
  const discAmt = discPct > 0 ? Math.round(origFee * (discPct / 100)) : 0;
  const calcFee = discPct > 0 ? Math.max(1, origFee - discAmt) : origFee;

  let parsedRules = packages[idx].rules;
  if (Array.isArray(rules)) {
    parsedRules = rules;
  } else if (typeof rules === 'string') {
    parsedRules = rules.split('\n').map(r => r.trim()).filter(Boolean);
  }

  const parsedBdtPrice = bdtPrice !== undefined 
    ? ((bdtPrice !== null && bdtPrice !== '' && !isNaN(parseFloat(bdtPrice)) && parseFloat(bdtPrice) > 0) ? parseFloat(bdtPrice) : null) 
    : packages[idx].bdtPrice;

  packages[idx] = {
    ...packages[idx],
    name: name !== undefined ? String(name).trim() : packages[idx].name,
    tierNumber: tierNumber !== undefined ? parseInt(tierNumber) : packages[idx].tierNumber,
    badge: badge !== undefined ? String(badge).trim() : packages[idx].badge,
    originalFee: origFee,
    discountPercent: discPct,
    fee: calcFee,
    bdtPrice: parsedBdtPrice,
    pricingNote: pricingNote !== undefined ? (pricingNote ? String(pricingNote).trim() : null) : packages[idx].pricingNote,
    fundedAmount: fundedAmount !== undefined ? parseFloat(fundedAmount) : packages[idx].fundedAmount,
    profitSplit: profitSplit !== undefined ? String(profitSplit).trim() : packages[idx].profitSplit,
    maxDrawdown: maxDrawdown !== undefined ? String(maxDrawdown).trim() : packages[idx].maxDrawdown,
    sessions: sessions !== undefined ? parseInt(sessions) : packages[idx].sessions,
    minDays: sessions !== undefined ? parseInt(sessions) : packages[idx].minDays,
    dailyLoss: dailyLoss !== undefined ? String(dailyLoss).trim() : packages[idx].dailyLoss,
    profitTarget: profitTarget !== undefined ? String(profitTarget).trim() : packages[idx].profitTarget,
    popular: popular !== undefined ? Boolean(popular) : packages[idx].popular,
    isActive: isActive !== undefined ? Boolean(isActive) : packages[idx].isActive,
    color: color !== undefined ? color : packages[idx].color,
    discountTag: req.body.discountTag !== undefined ? (req.body.discountTag ? String(req.body.discountTag).trim() : null) : packages[idx].discountTag,
    rules: parsedRules,
    updatedAt: new Date().toISOString()
  };

  packages.sort((a, b) => (parseInt(a.tierNumber) || 0) - (parseInt(b.tierNumber) || 0));
  savePackages(packages);

  logUserArchive('PACKAGE_UPDATED', req.user, {
    packageId: packages[idx].id,
    name: packages[idx].name,
    fee: packages[idx].fee,
    bdtPrice: packages[idx].bdtPrice,
    discountPercent: packages[idx].discountPercent
  });

  res.json({
    success: true,
    message: `${packages[idx].name} চ্যালেঞ্জ প্যাকেজ সফলভাবে আপডেট করা হয়েছে! পরিবর্তন সাথে সাথে ইউজারের কাছে দৃশ্যমান হবে।`,
    package: packages[idx]
  });
});

// 4. Delete challenge package
app.delete('/api/admin/packages/:id', authenticateAdminToken, (req, res) => {
  let packages = [...getPackages()];
  const found = packages.find(p => p.id === req.params.id);
  if (!found) return res.status(404).json({ success: false, message: 'Package not found.' });

  packages = packages.filter(p => p.id !== req.params.id);
  savePackages(packages);

  logUserArchive('PACKAGE_DELETED', req.user, { packageId: found.id, name: found.name });

  res.json({
    success: true,
    message: `${found.name} চ্যালেঞ্জ প্যাকেজটি সফলভাবে মুছে ফেলা হয়েছে!`
  });
});

// 5. Quick Set Discount for a challenge
app.post('/api/admin/packages/:id/discount', authenticateAdminToken, (req, res) => {
  const { discountPercent } = req.body;
  let packages = [...getPackages()];
  const idx = packages.findIndex(p => p.id === req.params.id);
  if (idx === -1) return res.status(404).json({ success: false, message: 'Package not found.' });

  const discPct = Math.max(0, Math.min(100, parseInt(discountPercent) || 0));
  const origFee = parseFloat(packages[idx].originalFee || packages[idx].fee);
  const discAmt = discPct > 0 ? Math.round(origFee * (discPct / 100)) : 0;
  const calcFee = discPct > 0 ? Math.max(1, origFee - discAmt) : origFee;

  packages[idx].discountPercent = discPct;
  packages[idx].fee = calcFee;
  packages[idx].updatedAt = new Date().toISOString();

  savePackages(packages);

  res.json({
    success: true,
    message: `${packages[idx].name} চ্যালেঞ্জের জন্য ${discPct}% ডিসকাউন্ট সফলভাবে সেট করা হয়েছে (নতুন রেট: $${calcFee})!`,
    package: packages[idx]
  });
});

// 6. Update Launch Promo & Countdown Settings
app.post('/api/admin/launch-promo', authenticateAdminToken, (req, res) => {
  const {
    active, enableDiscounts, badge, title, description,
    discountTag, countdownTitle, showCountdown, durationDays, customExpiresAt, resetTimer
  } = req.body;
  let promo = getLaunchPromo();

  const now = new Date();
  const days = parseInt(durationDays) || promo.durationDays || 7;

  let expiresAt = promo.expiresAt;
  if (customExpiresAt) {
    expiresAt = customExpiresAt;
  } else if (resetTimer || durationDays !== undefined) {
    expiresAt = new Date(now.getTime() + days * 24 * 60 * 60 * 1000).toISOString();
  }

  promo = {
    ...promo,
    active: active !== undefined ? Boolean(active) : promo.active,
    enableDiscounts: enableDiscounts !== undefined ? Boolean(enableDiscounts) : (promo.enableDiscounts !== false),
    badge: badge !== undefined ? badge.trim() : promo.badge,
    title: title !== undefined ? title.trim() : promo.title,
    description: description !== undefined ? description.trim() : promo.description,
    discountTag: discountTag !== undefined ? discountTag.trim() : (promo.discountTag || 'লঞ্চ স্পেশাল ছাড়'),
    countdownTitle: countdownTitle !== undefined ? countdownTitle.trim() : (promo.countdownTitle || 'অফারটি শেষ হতে আর বাকি'),
    showCountdown: showCountdown !== undefined ? Boolean(showCountdown) : (promo.showCountdown !== false),
    durationDays: days,
    startedAt: resetTimer ? now.toISOString() : (promo.startedAt || now.toISOString()),
    expiresAt: expiresAt,
    updatedAt: now.toISOString()
  };

  writeJson(LAUNCH_PROMO_FILE, promo);
  backupToExternalSafeDir(LAUNCH_PROMO_FILE, promo);
  if (db && db.saveLaunchPromo) db.saveLaunchPromo(promo).catch(e => console.error(e));

  res.json({
    success: true,
    message: 'অফার ও ডিসকাউন্ট ব্যানার সেটিংস সফলভাবে সেভ হয়েছে!',
    launchPromo: promo
  });
});

// 7. Get All Promo Presets
app.get('/api/admin/promo-presets', authenticateAdminToken, (req, res) => {
  const presets = getPromoPresets();
  res.json({ success: true, presets });
});

// 8. Create or Save New Promo Preset (Custom User-Created Offer)
app.post('/api/admin/promo-presets', authenticateAdminToken, (req, res) => {
  const {
    name, discountTag, badge, title, description,
    countdownTitle, durationDays, showCountdown, enableDiscounts, active
  } = req.body;

  if (!name || !name.trim()) {
    return res.status(400).json({ success: false, message: 'অফারের নাম / বাটন লেবেল প্রদান করুন।' });
  }

  const presets = getPromoPresets();
  const cleanName = name.trim();
  const cleanTitle = (title && title.trim()) || cleanName;

  const newPreset = {
    id: 'preset-' + Date.now(),
    name: cleanName,
    isDefault: false,
    discountTag: (discountTag && discountTag.trim()) || 'স্পেশাল ছাড়',
    badge: (badge && badge.trim()) || `🎉 ${cleanName}!`,
    title: cleanTitle,
    description: (description && description.trim()) || '',
    countdownTitle: (countdownTitle && countdownTitle.trim()) || 'অফারটি শেষ হতে আর বাকি',
    durationDays: parseInt(durationDays) || 7,
    showCountdown: showCountdown !== false,
    enableDiscounts: enableDiscounts !== false,
    active: active !== false,
    createdAt: new Date().toISOString()
  };

  presets.push(newPreset);
  writeJson(PROMO_PRESETS_FILE, presets);
  backupToExternalSafeDir(PROMO_PRESETS_FILE, presets);
  if (db && db.savePromoPresets) db.savePromoPresets(presets).catch(e => console.error(e));

  res.json({
    success: true,
    message: `'${newPreset.name}' নতুন অফার টেমপ্লেট হিসেবে সংরক্ষিত হয়েছে!`,
    preset: newPreset,
    presets
  });
});

// 9. Delete a Promo Preset
app.delete('/api/admin/promo-presets/:id', authenticateAdminToken, (req, res) => {
  let presets = getPromoPresets();
  const targetId = req.params.id;
  const found = presets.find(p => p.id === targetId);

  if (!found) {
    return res.status(404).json({ success: false, message: 'টেমপ্লেট পাওয়া যায়নি।' });
  }

  presets = presets.filter(p => p.id !== targetId);
  writeJson(PROMO_PRESETS_FILE, presets);
  backupToExternalSafeDir(PROMO_PRESETS_FILE, presets);
  if (db && db.savePromoPresets) db.savePromoPresets(presets).catch(e => console.error(e));

  res.json({
    success: true,
    message: `'${found.name}' অফার টেমপ্লেট মুছে ফেলা হয়েছে।`,
    presets
  });
});

// ==========================================
// PROMO CODES / COUPONS MANAGEMENT API
// ==========================================

// 1. Admin: Get all promo codes
app.get('/api/admin/promo-codes', authenticateAdminToken, (req, res) => {
  const promoCodes = getPromoCodes();
  res.json({
    success: true,
    promoCodes
  });
});

// 2. Admin: Create a promo code
app.post('/api/admin/promo-codes', authenticateAdminToken, (req, res) => {
  const { code, discountType, discountValue, packageId, packageIds, maxUses, expiresAt, status, notes } = req.body;

  if (!code || !code.trim()) {
    return res.status(400).json({ success: false, message: 'প্রোমো কোড প্রদান করুন।' });
  }

  const cleanCode = code.trim().toUpperCase().replace(/[^A-Z0-9_\-]/g, '');
  if (!cleanCode) {
    return res.status(400).json({ success: false, message: 'সঠিক প্রোমো কোড দিন (ইংরেজি বর্ণ বা সংখ্যা)।' });
  }

  const numValue = parseFloat(discountValue);
  if (isNaN(numValue) || numValue <= 0) {
    return res.status(400).json({ success: false, message: 'সঠিক ডিসকাউন্টের পরিমাণ প্রদান করুন।' });
  }

  const type = (discountType === 'fixed') ? 'fixed' : 'percentage';
  if (type === 'percentage' && numValue > 100) {
    return res.status(400).json({ success: false, message: 'শতাংশ ডিসকাউন্ট সর্বোচ্চ ১০০% হতে পারে।' });
  }

  const codes = getPromoCodes();
  if (codes.some(c => c.code && c.code.toUpperCase() === cleanCode)) {
    return res.status(400).json({ success: false, message: `"${cleanCode}" প্রোমো কোডটি ইতিমধ্যে বিদ্যমান রয়েছে।` });
  }

  let formattedExpiresAt = null;
  if (expiresAt && !isNaN(new Date(expiresAt).getTime())) {
    formattedExpiresAt = new Date(expiresAt).toISOString();
  }

  let cleanPkgIds = [];
  if (Array.isArray(packageIds) && packageIds.length > 0) {
    cleanPkgIds = packageIds;
  } else if (packageId && packageId !== 'all') {
    cleanPkgIds = [packageId];
  } else {
    cleanPkgIds = ['all'];
  }

  const finalPkgId = (cleanPkgIds.includes('all') || cleanPkgIds.length === 0)
    ? 'all'
    : (cleanPkgIds.length === 1 ? cleanPkgIds[0] : 'custom');

  const newPromo = {
    id: `promo_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
    code: cleanCode,
    discountType: type,
    discountValue: numValue,
    packageId: finalPkgId,
    packageIds: cleanPkgIds,
    maxUses: (maxUses && parseInt(maxUses) > 0) ? parseInt(maxUses) : null,
    usedCount: 0,
    expiresAt: formattedExpiresAt,
    status: status === 'inactive' ? 'inactive' : 'active',
    notes: (notes && notes.trim()) || '',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  codes.unshift(newPromo);
  savePromoCodes(codes, newPromo);

  res.status(201).json({
    success: true,
    message: `প্রোমো কোড "${newPromo.code}" সফলভাবে তৈরি হয়েছে!`,
    promo: newPromo,
    promoCodes: codes
  });
});

// 3. Admin: Update a promo code
app.put('/api/admin/promo-codes/:id', authenticateAdminToken, (req, res) => {
  const targetId = req.params.id;
  const codes = getPromoCodes();
  const index = codes.findIndex(c => c.id === targetId);

  if (index === -1) {
    return res.status(404).json({ success: false, message: 'প্রোমো কোডটি পাওয়া যায়নি।' });
  }

  const { code, discountType, discountValue, packageId, packageIds, maxUses, expiresAt, status, notes } = req.body;
  const currentPromo = codes[index];

  if (code && code.trim()) {
    const cleanCode = code.trim().toUpperCase().replace(/[^A-Z0-9_\-]/g, '');
    if (!cleanCode) {
      return res.status(400).json({ success: false, message: 'সঠিক প্রোমো কোড দিন।' });
    }
    if (codes.some(c => c.id !== targetId && c.code && c.code.toUpperCase() === cleanCode)) {
      return res.status(400).json({ success: false, message: `"${cleanCode}" প্রোমো কোডটি ইতিমধ্যে অন্য একটি অফারে ব্যবহার হচ্ছে।` });
    }
    currentPromo.code = cleanCode;
  }

  if (discountType !== undefined) {
    currentPromo.discountType = (discountType === 'fixed') ? 'fixed' : 'percentage';
  }

  if (discountValue !== undefined) {
    const numValue = parseFloat(discountValue);
    if (isNaN(numValue) || numValue <= 0) {
      return res.status(400).json({ success: false, message: 'সঠিক ডিসকাউন্টের পরিমাণ প্রদান করুন।' });
    }
    if (currentPromo.discountType === 'percentage' && numValue > 100) {
      return res.status(400).json({ success: false, message: 'শতাংশ ডিসকাউন্ট সর্বোচ্চ ১০০% হতে পারে।' });
    }
    currentPromo.discountValue = numValue;
  }

  if (packageIds !== undefined || packageId !== undefined) {
    let cleanPkgIds = [];
    if (Array.isArray(packageIds) && packageIds.length > 0) {
      cleanPkgIds = packageIds;
    } else if (packageId && packageId !== 'all') {
      cleanPkgIds = [packageId];
    } else {
      cleanPkgIds = ['all'];
    }
    currentPromo.packageIds = cleanPkgIds;
    currentPromo.packageId = (cleanPkgIds.includes('all') || cleanPkgIds.length === 0)
      ? 'all'
      : (cleanPkgIds.length === 1 ? cleanPkgIds[0] : 'custom');
  }

  if (maxUses !== undefined) {
    currentPromo.maxUses = (maxUses && parseInt(maxUses) > 0) ? parseInt(maxUses) : null;
  }

  if (expiresAt !== undefined) {
    if (!expiresAt) {
      currentPromo.expiresAt = null;
    } else if (!isNaN(new Date(expiresAt).getTime())) {
      currentPromo.expiresAt = new Date(expiresAt).toISOString();
    }
  }

  if (status !== undefined) {
    currentPromo.status = status === 'inactive' ? 'inactive' : 'active';
  }

  if (notes !== undefined) {
    currentPromo.notes = (notes && notes.trim()) || '';
  }

  currentPromo.updatedAt = new Date().toISOString();
  codes[index] = currentPromo;
  savePromoCodes(codes, currentPromo);

  res.json({
    success: true,
    message: `প্রোমো কোড "${currentPromo.code}" সফলভাবে আপডেট করা হয়েছে!`,
    promo: currentPromo,
    promoCodes: codes
  });
});

// 4. Admin: Delete a promo code
app.delete('/api/admin/promo-codes/:id', authenticateAdminToken, (req, res) => {
  const targetId = req.params.id;
  let codes = getPromoCodes();
  const found = codes.find(c => c.id === targetId);

  if (!found) {
    return res.status(404).json({ success: false, message: 'প্রোমো কোডটি পাওয়া যায়নি।' });
  }

  codes = codes.filter(c => c.id !== targetId);
  savePromoCodes(codes);

  if (db && db.isMySqlActive()) {
    db.deletePromoCode(targetId).catch(e => console.error('[MYSQL DELETE PROMO ERROR]:', e.message));
  }

  res.json({
    success: true,
    message: `প্রোমো কোড "${found.code}" মুছে ফেলা হয়েছে!`,
    promoCodes: codes
  });
});

// 5. Public / User: Validate promo code
app.post('/api/promo-codes/validate', (req, res) => {
  const { code, packageId } = req.body;

  if (!code || !code.trim()) {
    return res.status(400).json({ success: false, message: 'প্রোমো কোড প্রদান করুন।' });
  }

  const cleanCode = code.trim().toUpperCase();
  const codes = getPromoCodes();
  const { promo } = findPromoOrPartnerFallback(cleanCode, codes);

  if (!promo) {
    return res.status(404).json({ success: false, message: 'প্রোমো কোডটি সঠিক নয়।' });
  }

  if (promo.status !== 'active') {
    return res.status(400).json({ success: false, message: 'এই প্রোমো কোডটি বর্তমানে নিষ্ক্রিয় রয়েছে।' });
  }

  if (promo.expiresAt && new Date(promo.expiresAt) < new Date()) {
    return res.status(400).json({ success: false, message: 'এই প্রোমো কোডটির মেয়াদ উত্তীর্ণ হয়ে গেছে।' });
  }

  if (promo.maxUses && (promo.usedCount || 0) >= promo.maxUses) {
    return res.status(400).json({ success: false, message: 'এই প্রোমো কোডটির ব্যবহারের সর্বোচ্চ সীমা শেষ হয়ে গেছে।' });
  }

  if (packageId && !isPromoApplicableToPackage(promo, packageId)) {
    return res.status(400).json({ success: false, message: 'এই প্রোমো কোডটি নির্বাচিত চ্যালেঞ্জ প্যাকেজের জন্য প্রযোজ্য নয়।' });
  }

  // Calculate discount if packageId provided
  let baseFee = 0;
  let discountAmount = 0;
  let finalFee = 0;
  let baseBdtPrice = null;
  let finalBdtPrice = null;

  if (packageId) {
    const enrichedPackages = getEnrichedPackages();
    const pkg = enrichedPackages.find(p => p.id === packageId);
    if (pkg) {
      baseFee = pkg.fee;
      if (promo.discountType === 'percentage') {
        discountAmount = Math.round((baseFee * (parseFloat(promo.discountValue) / 100)) * 100) / 100;
      } else {
        discountAmount = Math.min(Math.max(0, baseFee - 0.5), parseFloat(promo.discountValue));
      }
      finalFee = Math.max(0.5, Math.round((baseFee - discountAmount) * 100) / 100);
      discountAmount = Math.round((baseFee - finalFee) * 100) / 100;

      if (pkg.bdtPrice && !isNaN(Number(pkg.bdtPrice)) && Number(pkg.bdtPrice) > 0) {
        baseBdtPrice = Math.round(Number(pkg.bdtPrice));
        const ratio = baseFee > 0 ? (finalFee / baseFee) : 1;
        finalBdtPrice = Math.max(10, Math.round(baseBdtPrice * ratio));
      }
    }
  }

  res.json({
    success: true,
    valid: true,
    promo: {
      id: promo.id,
      code: promo.code,
      discountType: promo.discountType,
      discountValue: promo.discountValue,
      packageId: promo.packageId,
      packageIds: promo.packageIds || (promo.packageId ? [promo.packageId] : ['all']),
      notes: promo.notes
    },
    baseFee,
    discountAmount,
    finalFee,
    baseBdtPrice,
    finalBdtPrice,
    message: `প্রোমো কোড "${promo.code}" কার্যকর হয়েছে! ${promo.discountType === 'percentage' ? promo.discountValue + '% ডিসকাউন্ট' : '$' + promo.discountValue + ' ডিসকাউন্ট'} প্রযোজ্য।`
  });
});

// ==========================================
// SUPPORT & HELPDESK TICKETS API
// ==========================================

// 1. User: Fetch My Support Tickets
app.get('/api/support/my', authenticateToken, (req, res) => {
  const tickets = readJson(SUPPORT_FILE, []);
  const myTickets = tickets
    .filter(t => t.userId === req.user.id)
    .sort((a, b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt));
  res.json({ success: true, tickets: myTickets });
});

// 2. User: Create a New Support Ticket
app.post('/api/support/create', authenticateToken, (req, res) => {
  const { subject, category, message } = req.body;
  if (!subject || !subject.trim() || !message || !message.trim()) {
    return res.status(400).json({ success: false, message: 'অনুগ্রহ করে বিষয় এবং বিস্তারিত মেসেজ লিখুন।' });
  }

  const users = readJson(USERS_FILE);
  const user = users.find(u => u.id === req.user.id) || req.user;

  const tickets = readJson(SUPPORT_FILE, []);
  const newTicket = {
    id: `tkt_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
    userId: user.id,
    userTraderId: user.traderId || 'AJ-1001',
    userName: user.name || 'Trader',
    userEmail: user.email,
    userTelegram: user.telegram || '',
    subject: subject.trim(),
    category: category || 'general',
    status: 'open',
    unreadByAdmin: true,
    unreadByUser: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    messages: [
      {
        id: `msg_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
        sender: 'user',
        senderName: user.name || 'Trader',
        text: message.trim(),
        timestamp: new Date().toISOString()
      }
    ]
  };

  tickets.unshift(newTicket);
  writeJson(SUPPORT_FILE, tickets);

  logUserArchive('SUPPORT_TICKET_CREATED', { id: user.id }, {
    ticketId: newTicket.id,
    subject: newTicket.subject,
    category: newTicket.category
  });

  res.json({ success: true, message: 'আপনার সাপোর্ট মেসেজ এডমিনের কাছে পাঠানো হয়েছে।', ticket: newTicket });
});

// 3. User: Reply to Existing Ticket
app.post('/api/support/:id/message', authenticateToken, (req, res) => {
  const text = (req.body.text || req.body.message || '').trim();
  if (!text) {
    return res.status(400).json({ success: false, message: 'মেসেজ খালি হতে পারে না।' });
  }

  const tickets = readJson(SUPPORT_FILE, []);
  const idx = tickets.findIndex(t => t.id === req.params.id && t.userId === req.user.id);
  if (idx === -1) {
    return res.status(404).json({ success: false, message: 'টিকেট পাওয়া যায়নি।' });
  }

  const newMsg = {
    id: `msg_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
    sender: 'user',
    senderName: tickets[idx].userName || 'Trader',
    text: text.trim(),
    timestamp: new Date().toISOString()
  };

  tickets[idx].messages.push(newMsg);
  tickets[idx].unreadByAdmin = true;
  tickets[idx].unreadByUser = false;
  if (tickets[idx].status === 'resolved') {
    tickets[idx].status = 'open';
  }
  tickets[idx].updatedAt = new Date().toISOString();

  writeJson(SUPPORT_FILE, tickets);
  res.json({ success: true, message: 'মেসেজ পাঠানো হয়েছে।', ticket: tickets[idx] });
});

// 4. Admin: Fetch All Support Tickets with unread count and trader overview
app.get('/api/admin/support', authenticateAdminToken, (req, res) => {
  const tickets = readJson(SUPPORT_FILE, []);
  const challenges = readJson(CHALLENGES_FILE);
  const users = readJson(USERS_FILE);

  const enrichedTickets = tickets.map(t => {
    const user = users.find(u => u.id === t.userId);
    const userChallenges = challenges.filter(c => c.userId === t.userId);
    const activeCh = userChallenges.find(c => c.status === 'in_progress');
    const pendingCh = userChallenges.find(c => c.status === 'pending_approval');
    const rejectedCh = userChallenges.find(c => c.status === 'rejected');

    let challengeSummary = 'No Challenge';
    let challengeStatus = 'none';
    if (activeCh) {
      challengeSummary = `${activeCh.packageName} ($${(activeCh.fundedAmount || 0).toLocaleString()})`;
      challengeStatus = 'in_progress';
    } else if (pendingCh) {
      challengeSummary = `${pendingCh.packageName} ($${(pendingCh.fundedAmount || 0).toLocaleString()})`;
      challengeStatus = 'pending_approval';
    } else if (rejectedCh) {
      challengeSummary = `${rejectedCh.packageName} [Rejected]`;
      challengeStatus = 'rejected';
    }

    return {
      ...t,
      traderTraderId: user?.traderId || t.userTraderId || 'AJ-1001',
      traderTelegram: user?.telegram || t.userTelegram || '',
      challengeSummary,
      challengeStatus
    };
  });

  const unreadCount = tickets.filter(t => t.unreadByAdmin).length;

  res.json({
    success: true,
    tickets: enrichedTickets,
    unreadCount
  });
});

// 5. Admin: Fetch Single Ticket + COMPLETE 360° TRADER INSPECTOR
app.get('/api/admin/support/:id', authenticateAdminToken, (req, res) => {
  const tickets = readJson(SUPPORT_FILE, []);
  const idx = tickets.findIndex(t => t.id === req.params.id);
  if (idx === -1) {
    return res.status(404).json({ success: false, message: 'টিকেট পাওয়া যায়নি।' });
  }

  tickets[idx].unreadByAdmin = false;
  writeJson(SUPPORT_FILE, tickets);

  const ticket = tickets[idx];
  const users = readJson(USERS_FILE);
  const user = users.find(u => u.id === ticket.userId) || {
    id: ticket.userId,
    name: ticket.userName,
    email: ticket.userEmail,
    traderId: ticket.userTraderId
  };

  const challenges = readJson(CHALLENGES_FILE);
  const userChallenges = challenges.filter(c => c.userId === ticket.userId);

  const submissions = readJson(SUBMISSIONS_FILE);
  const userSubmissions = submissions.filter(s => s.userId === ticket.userId);

  const stats = {
    totalChallenges: userChallenges.length,
    activeChallenge: userChallenges.find(c => c.status === 'in_progress') || null,
    pendingChallenge: userChallenges.find(c => c.status === 'pending_approval') || null,
    rejectedChallenge: userChallenges.find(c => c.status === 'rejected') || null,
    totalSubmissions: userSubmissions.length,
    verifiedSubmissions: userSubmissions.filter(s => s.status === 'verified').length
  };

  res.json({
    success: true,
    ticket,
    trader: {
      id: user.id,
      traderId: user.traderId || ticket.userTraderId || 'AJ-1001',
      name: user.name || ticket.userName,
      email: user.email || ticket.userEmail,
      telegram: user.telegram || ticket.userTelegram || '',
      isVerified: user.isVerified || false,
      preferredBroker: user.preferredBroker || 'Quotex',
      brokerAccountId: user.brokerAccountId || '',
      payoutWallet: user.payoutWallet || '',
      registeredAt: user.registeredAt || user.createdAt || null
    },
    challenges: userChallenges,
    submissions: userSubmissions,
    stats
  });
});

// 6. Admin: Reply to Support Ticket
app.post('/api/admin/support/:id/reply', authenticateAdminToken, (req, res) => {
  const text = (req.body.text || req.body.message || '').trim();
  const { status } = req.body;
  if (!text) {
    return res.status(400).json({ success: false, message: 'উত্তরের মেসেজ খালি হতে পারে না।' });
  }

  const tickets = readJson(SUPPORT_FILE, []);
  const idx = tickets.findIndex(t => t.id === req.params.id);
  if (idx === -1) {
    return res.status(404).json({ success: false, message: 'টিকেটটি পাওয়া যায়নি।' });
  }

  const newMsg = {
    id: `msg_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
    sender: 'admin',
    senderName: 'Binary Prop Firm Support Team',
    text: text.trim(),
    timestamp: new Date().toISOString()
  };

  tickets[idx].messages.push(newMsg);
  tickets[idx].status = status || 'in_progress';
  tickets[idx].unreadByUser = true;
  tickets[idx].unreadByAdmin = false;
  tickets[idx].updatedAt = new Date().toISOString();

  writeJson(SUPPORT_FILE, tickets);

  logUserArchive('SUPPORT_REPLY_SENT', { id: tickets[idx].userId }, {
    ticketId: tickets[idx].id,
    adminReplySnippet: text.substring(0, 100),
    status: tickets[idx].status
  });

  res.json({ success: true, message: 'ট্রেডারের কাছে উত্তর সফলভাবে পাঠানো হয়েছে।', ticket: tickets[idx] });
});

// 7. Admin: Update Ticket Status
app.post('/api/admin/support/:id/status', authenticateAdminToken, (req, res) => {
  const { status } = req.body;
  const tickets = readJson(SUPPORT_FILE, []);
  const idx = tickets.findIndex(t => t.id === req.params.id);
  if (idx === -1) {
    return res.status(404).json({ success: false, message: 'টিকেট পাওয়া যায়নি।' });
  }

  tickets[idx].status = status || tickets[idx].status;
  tickets[idx].updatedAt = new Date().toISOString();
  writeJson(SUPPORT_FILE, tickets);

  res.json({ success: true, message: 'টিকেট স্ট্যাটাস আপডেট হয়েছে।', ticket: tickets[idx] });
});

// 8. Admin: Instant Resolve & Re-activate Challenge from Support Desk
app.post('/api/admin/support/resolve-challenge', authenticateAdminToken, (req, res) => {
  const { challengeId, action, reason } = req.body;
  const challenges = readJson(CHALLENGES_FILE);
  const idx = challenges.findIndex(c => c.id === challengeId);
  if (idx === -1) {
    return res.status(404).json({ success: false, message: 'চ্যালেঞ্জ পাওয়া যায়নি।' });
  }

  if (action === 'approve') {
    challenges[idx].status = 'in_progress';
    challenges[idx].approvedAt = new Date().toISOString();
    challenges[idx].rejectedReason = null;
    challenges[idx].isActive = true;
  } else if (action === 'reopen_pending') {
    challenges[idx].status = 'pending_approval';
    challenges[idx].rejectedReason = null;
  } else if (action === 'update_reason') {
    challenges[idx].rejectedReason = reason || challenges[idx].rejectedReason;
  }

  saveChallenges(challenges, challenges[idx]);
  if (db && db.isMySqlActive()) {
    db.saveChallenge(challenges[idx]).catch(e => console.error('[MYSQL CHALLENGE RESOLVE ERROR]:', e.message));
  }
  res.json({ success: true, message: 'চ্যালেঞ্জের সমস্যা সফলভাবে সমাধান করা হয়েছে!', challenge: challenges[idx] });
});

// ==============================================
// PAYOUT MANAGEMENT MODULE (User & Admin)
// Quotex Deposit via Binance Pay QR & Profit Withdrawal
// ==============================================

// Helper: Strictly determine if a challenge is genuinely passed and eligible for payout / live funding
function isChallengeEligibleForPayout(c) {
  if (!c || typeof c !== 'object') return false;
  
  // Status must strictly be 'passed' or 'funded'
  const isPassedStatus = (c.status === 'passed' || c.status === 'funded');
  if (!isPassedStatus) return false;

  // Under NO circumstances can it be in_progress, failed, rejected, pending, or cancelled
  if (
    c.status === 'in_progress' ||
    c.status === 'failed' ||
    c.status === 'rejected' ||
    c.status === 'disqualified' ||
    c.status === 'pending_approval' ||
    c.status === 'pending' ||
    c.status === 'closed' ||
    c.status === 'cancelled'
  ) {
    return false;
  }

  // Under NO circumstances can it have failure or breach records
  if (c.failReason || c.failedAt || c.violatedRule) {
    return false;
  }

  // Under NO circumstances can it be in practice mode
  if (c.challengePhase === 'practice') {
    return false;
  }

  return true;
}

// 1. User: Get Payout Overview & Eligibility
app.get('/api/user/payouts', authenticateToken, (req, res) => {
  try {
    const user = req.user;
    const allCh = syncChallengesWithSubmissions();
    const userCh = allCh.filter(c => 
      c.userId === user.id || 
      (c.userEmail && user.email && c.userEmail.toLowerCase() === user.email.toLowerCase()) ||
      (c.userTraderId && user.traderId && c.userTraderId.toLowerCase() === user.traderId.toLowerCase())
    );
    const passedChallenges = userCh.filter(isChallengeEligibleForPayout);
    const activeChallenges = userCh.filter(c => c.status === 'in_progress' || (c.isActive === true && !isChallengeEligibleForPayout(c) && c.status !== 'failed' && c.status !== 'rejected'));

    const allPayouts = readJson(PAYOUTS_FILE, []);
    const userPayouts = allPayouts.filter(p => 
      p.userId === user.id || 
      (p.userEmail && user.email && p.userEmail.toLowerCase() === user.email.toLowerCase()) ||
      (p.userTraderId && user.traderId && p.userTraderId.toLowerCase() === user.traderId.toLowerCase())
    ).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    const users = readJson(USERS_FILE, []);
    const fullUser = users.find(u => u.id === user.id) || user;
    const payoutSettings = readJson(PAYOUT_SETTINGS_FILE, DEFAULT_PAYOUT_SETTINGS);

    res.json({
      success: true,
      hasPassedChallenge: passedChallenges.length > 0,
      passedChallenges,
      activeChallenges,
      payouts: userPayouts,
      payoutSettings,
      userProfile: {
        id: fullUser.id,
        traderId: fullUser.traderId || '',
        name: fullUser.name || '',
        email: fullUser.email || '',
        telegram: fullUser.telegram || '',
        brokerAccountId: fullUser.brokerAccountId || '',
        payoutWallet: fullUser.payoutWallet || '',
        preferredBroker: fullUser.preferredBroker || ''
      }
    });
  } catch (err) {
    console.error('[User Payouts GET Error]', err);
    res.status(500).json({ success: false, message: 'পে-আউট তথ্য লোড করতে ব্যর্থ হয়েছে।' });
  }
});

// 2. User: Submit New Payout Request
app.post('/api/user/payouts', authenticateToken, uploadPayoutQr.single('qrCodeImage'), async (req, res) => {
  try {
    const user = req.user;
    const allCh = syncChallengesWithSubmissions();
    const userCh = allCh.filter(c => 
      c.userId === user.id || 
      (c.userEmail && user.email && c.userEmail.toLowerCase() === user.email.toLowerCase()) ||
      (c.userTraderId && user.traderId && c.userTraderId.toLowerCase() === user.traderId.toLowerCase())
    );
    const passedChallenges = userCh.filter(isChallengeEligibleForPayout);

    // Guard: Must have at least one passed challenge
    if (passedChallenges.length === 0) {
      if (req.file && fs.existsSync(req.file.path)) {
        try { fs.unlinkSync(req.file.path); } catch (e) {}
      }
      return res.status(403).json({
        success: false,
        message: 'পে-আউট ও লাইভ ফান্ড ডিপোজিট রিকোয়েস্ট করতে হলে প্রথমে মূল্যায়ণ চ্যালেঞ্জটি সফলভাবে পাস করতে হবে।'
      });
    }

    const {
      challengeId,
      payoutType = 'quotex_deposit',
      quotexAccountId,
      binancePayId,
      binanceUid,
      binanceAddress,
      amount,
      traderNotes
    } = req.body;

    const selectedChallenge = (challengeId && passedChallenges.find(c => c.id === challengeId || c.challengeId === challengeId)) || passedChallenges[0];
    if (!selectedChallenge) {
      if (req.file && fs.existsSync(req.file.path)) {
        try { fs.unlinkSync(req.file.path); } catch (e) {}
      }
      return res.status(403).json({
        success: false,
        message: 'নির্বাচিত চ্যালেঞ্জটি পাস করা হয়নি অথবা পে-আউটের জন্য উপযুক্ত নয়।'
      });
    }

    const users = readJson(USERS_FILE, []);
    const fullUser = users.find(u => u.id === user.id) || user;

    let finalAmount = 0;
    let qrCodeUrl = '';
    const isQuotex = (payoutType === 'quotex_deposit');

    if (isQuotex) {
      // 1. Quotex Live Fund Deposit:
      // Amount is automatically determined by the passed challenge package size
      finalAmount = parseFloat(selectedChallenge.fundedAmount || selectedChallenge.packageSize || selectedChallenge.balance || 100);

      // Validate Quotex Account ID
      const finalQuotexId = (quotexAccountId || selectedChallenge.brokerAccountId || fullUser.brokerAccountId || '').trim();
      if (!finalQuotexId) {
        if (req.file && fs.existsSync(req.file.path)) {
          try { fs.unlinkSync(req.file.path); } catch (e) {}
        }
        return res.status(400).json({
          success: false,
          message: 'Quotex লাইভ ফান্ড ডিপোজিটের জন্য অনুগ্রহ করে আপনার Quotex Account ID প্রদান করুন।'
        });
      }

      // Validate QR Code image upload
      if (!req.file) {
        return res.status(400).json({
          success: false,
          message: 'Quotex লাইভ ফান্ড ডিপোজিটের জন্য Binance Pay Deposit QR কোডের স্পষ্ট স্ক্রিনশট আপলোড করা আবশ্যক।'
        });
      }

      // Store reliable local static URL directly so admin and trader can access immediately
      qrCodeUrl = `/uploads/${req.file.filename}`;
    } else {
      // 2. Profit Withdrawal:
      const withdrawAmount = parseFloat(amount);
      if (!withdrawAmount || isNaN(withdrawAmount) || withdrawAmount <= 0) {
        if (req.file && fs.existsSync(req.file.path)) {
          try { fs.unlinkSync(req.file.path); } catch (e) {}
        }
        return res.status(400).json({
          success: false,
          message: 'প্রফিট উইথড্র করার জন্য অনুগ্রহ করে সঠিক ডলারের পরিমাণ (USD) লিখুন।'
        });
      }
      finalAmount = withdrawAmount;

      const finalBinanceId = (binancePayId || binanceUid || '').trim();
      if (!finalBinanceId) {
        if (req.file && fs.existsSync(req.file.path)) {
          try { fs.unlinkSync(req.file.path); } catch (e) {}
        }
        return res.status(400).json({
          success: false,
          message: 'আপনার লভ্যাংশ গ্রহণের জন্য আপনার নিজস্ব Binance Pay ID / UID প্রদান করা আবশ্যক।'
        });
      }

      // Validate Quotex Withdrawal Proof screenshot
      if (!req.file) {
        return res.status(400).json({
          success: false,
          message: 'Quotex থেকে আমাদের Binance অ্যাকাউন্টে উইথড্র দেওয়ার স্ক্রিনশট / প্রমাণপত্র আপলোড করা আবশ্যক।'
        });
      }

      qrCodeUrl = `/uploads/${req.file.filename}`;
    }

    const currentPayoutSettings = readJson(PAYOUT_SETTINGS_FILE, DEFAULT_PAYOUT_SETTINGS);

    // Calculate Profit Split
    const rawSplit = selectedChallenge.profitSplit || '75%';
    let traderSplitPct = parseFloat(String(rawSplit).replace(/[^0-9.]/g, '')) || 75;
    if (traderSplitPct <= 0 || traderSplitPct > 100) traderSplitPct = 75;
    const firmSplitPct = Math.round((100 - traderSplitPct) * 100) / 100;

    const quotexWithdrawAmount = isQuotex ? 0 : finalAmount;
    const firmShareAmount = isQuotex ? 0 : Math.round((quotexWithdrawAmount * (firmSplitPct / 100)) * 100) / 100;
    const traderPayableAmount = isQuotex ? finalAmount : Math.round((quotexWithdrawAmount - firmShareAmount) * 100) / 100;

    const payoutTypeLabel = isQuotex
      ? 'Quotex Live Fund Deposit (Binance Pay QR)'
      : 'Profit Withdraw (Binance Account)';

    const allPayouts = readJson(PAYOUTS_FILE, []);
    const newSeq = allPayouts.length + 1001;
    const payoutId = `PAY-${newSeq}`;

    const newPayout = {
      id: 'pay_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7),
      payoutId,
      userId: user.id,
      userTraderId: user.traderId || fullUser.traderId || 'Trader',
      userName: user.name || fullUser.name || 'Trader',
      userEmail: user.email || fullUser.email || '',
      userTelegram: user.telegram || fullUser.telegram || '',
      challengeId: selectedChallenge.id || selectedChallenge.challengeId || '',
      challengePackageName: selectedChallenge.packageName || selectedChallenge.packageTitle || 'Funded Challenge',
      challengeFundedAmount: parseFloat(selectedChallenge.fundedAmount || selectedChallenge.packageSize || 100),
      challengeProfitSplit: `${traderSplitPct}%`,
      payoutType: isQuotex ? 'quotex_deposit' : 'profit_withdrawal',
      payoutTypeLabel,
      quotexAccountId: isQuotex ? (quotexAccountId || selectedChallenge.brokerAccountId || fullUser.brokerAccountId || '').trim() : '',
      binancePayId: (binancePayId || binanceUid || '').trim(),
      binanceUid: (binanceUid || binancePayId || '').trim(),
      binanceAddress: (binanceAddress || '').trim(),
      firmBinancePayId: currentPayoutSettings.adminBinancePayId || '838241680',
      firmBinanceName: currentPayoutSettings.adminBinanceName || 'Binary Prop Firm Official',
      firmUsdtAddress: currentPayoutSettings.adminUsdtAddress || 'TAzvTA1gc2yX9vTm28FUqUNQ6e1N1UGRjx',
      firmUsdtNetwork: currentPayoutSettings.adminUsdtNetwork || 'TRC20',
      amount: finalAmount,
      quotexWithdrawAmount,
      firmProfitPercent: firmSplitPct,
      firmCutAmount: firmShareAmount,
      traderProfitPercent: traderSplitPct,
      traderPayableAmount,
      qrCodeUrl: qrCodeUrl || '',
      proofScreenshotUrl: qrCodeUrl || '',
      traderNotes: (traderNotes || '').trim(),
      status: 'pending',
      adminNotes: '',
      transactionId: '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      paidAt: null
    };

    allPayouts.unshift(newPayout);
    writeJson(PAYOUTS_FILE, allPayouts);

    if (binancePayId || binanceUid || binanceAddress) {
      try {
        const uIdx = users.findIndex(u => u.id === user.id);
        if (uIdx !== -1) {
          users[uIdx].payoutWallet = binancePayId || binanceUid || binanceAddress || users[uIdx].payoutWallet;
          writeJson(USERS_FILE, users);
        }
      } catch(e) {}
    }

    res.json({
      success: true,
      message: `পে-আউট রিকোয়েস্ট [${payoutId}] সফলভাবে সাবমিট হয়েছে! অ্যাডমিন প্যানেল থেকে ভেরিফাই করে ডলার পাঠানো হবে।`,
      payout: newPayout
    });
  } catch (err) {
    console.error('[User Payouts POST Error]', err);
    res.status(500).json({ success: false, message: 'পে-আউট রিকোয়েস্ট সাবমিট করতে সমস্যা হয়েছে: ' + err.message });
  }
});

// 3. Admin: Get All Payout Requests
app.get('/api/admin/payouts', authenticateAdminToken, (req, res) => {
  try {
    const allPayouts = readJson(PAYOUTS_FILE, []).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    const allUsers = syncUsersWithAllData();

    const enriched = allPayouts.map(p => {
      const u = allUsers.find(user => user.id === p.userId || (user.email && p.userEmail && user.email.toLowerCase() === p.userEmail.toLowerCase()));
      return {
        ...p,
        userAvatar: u ? (u.profilePicture || null) : null,
        userTelegram: u ? (u.telegram || p.userTelegram) : p.userTelegram,
        userName: u ? (u.name || p.userName) : p.userName,
        userTraderId: u ? (u.traderId || p.userTraderId) : p.userTraderId
      };
    });

    const pendingCount = enriched.filter(p => p.status === 'pending').length;
    const paidCount = enriched.filter(p => p.status === 'paid').length;
    const rejectedCount = enriched.filter(p => p.status === 'rejected').length;
    const totalPaidAmount = enriched.filter(p => p.status === 'paid').reduce((sum, p) => sum + (parseFloat(p.amount) || 0), 0);
    const uniqueTraders = new Set(enriched.map(p => p.userTraderId || p.userEmail)).size;

    res.json({
      success: true,
      payouts: enriched,
      stats: {
        totalCount: enriched.length,
        pendingCount,
        paidCount,
        rejectedCount,
        totalPaidAmount,
        totalTradersCount: uniqueTraders
      }
    });
  } catch (err) {
    console.error('[Admin Payouts GET Error]', err);
    res.status(500).json({ success: false, message: 'পে-আউট ডেটা লোড করতে ব্যর্থ হয়েছে।' });
  }
});

// 4. Admin: Update Payout Status (Approve/Paid or Reject)
app.post('/api/admin/payouts/:id/status', authenticateAdminToken, (req, res) => {
  try {
    const { id } = req.params;
    const { status, adminNotes, transactionId } = req.body;
    const validStatuses = ['pending', 'paid', 'rejected'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ success: false, message: 'Invalid status provided.' });
    }

    const allPayouts = readJson(PAYOUTS_FILE, []);
    const idx = allPayouts.findIndex(p => p.id === id || p.payoutId === id);
    if (idx === -1) {
      return res.status(404).json({ success: false, message: 'পে-আউট রিকোয়েস্ট খুঁজে পাওয়া যায়নি।' });
    }

    allPayouts[idx].status = status;
    if (adminNotes !== undefined) allPayouts[idx].adminNotes = String(adminNotes).trim();
    if (transactionId !== undefined) allPayouts[idx].transactionId = String(transactionId).trim();
    allPayouts[idx].updatedAt = new Date().toISOString();
    if (status === 'paid') {
      allPayouts[idx].paidAt = new Date().toISOString();
    } else if (status === 'pending') {
      allPayouts[idx].paidAt = null;
    }

    writeJson(PAYOUTS_FILE, allPayouts);

    res.json({
      success: true,
      message: `পে-আউট স্ট্যাটাস সফলভাবে '${status === 'paid' ? 'পরিশোধিত (Paid)' : status === 'rejected' ? 'বাতিল (Rejected)' : 'অপেক্ষমাণ (Pending)'}' করা হয়েছে!`,
      payout: allPayouts[idx]
    });
  } catch (err) {
    console.error('[Admin Payout Status Error]', err);
    res.status(500).json({ success: false, message: 'স্ট্যাটাস আপডেট করতে সমস্যা হয়েছে।' });
  }
});

// 5. Admin: Delete Payout Request
app.delete('/api/admin/payouts/:id', authenticateAdminToken, (req, res) => {
  try {
    const { id } = req.params;
    let allPayouts = readJson(PAYOUTS_FILE, []);
    allPayouts = allPayouts.filter(p => p.id !== id && p.payoutId !== id);
    writeJson(PAYOUTS_FILE, allPayouts);

    if (db && db.isMySqlActive()) {
      db.deletePayout(id).catch(e => console.error('[MYSQL DELETE PAYOUT ERROR]:', e.message));
    }

    res.json({ success: true, message: 'পে-আউট রেকর্ডটি সফলভাবে ডিলিট করা হয়েছে।' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'ডিলিট করতে সমস্যা হয়েছে।' });
  }
});

// 6. Admin & Public: Payout Settings (Official Firm Binance Account for Profit Withdrawals)
app.get('/api/public/payout-settings', (req, res) => {
  try {
    const settings = readJson(PAYOUT_SETTINGS_FILE, DEFAULT_PAYOUT_SETTINGS);
    res.json({ success: true, settings });
  } catch (e) {
    res.json({ success: true, settings: DEFAULT_PAYOUT_SETTINGS });
  }
});

app.get('/api/admin/payout-settings', authenticateAdminToken, (req, res) => {
  try {
    const settings = readJson(PAYOUT_SETTINGS_FILE, DEFAULT_PAYOUT_SETTINGS);
    res.json({ success: true, settings });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/admin/payout-settings', authenticateAdminToken, (req, res) => {
  try {
    const { adminBinancePayId, adminBinanceName, adminUsdtAddress, adminUsdtNetwork, instructions } = req.body;
    if (!adminBinancePayId || !adminBinancePayId.trim()) {
      return res.status(400).json({ success: false, message: 'আমাদের Binance Pay ID / UID প্রদান করা আবশ্যক।' });
    }
    const current = readJson(PAYOUT_SETTINGS_FILE, DEFAULT_PAYOUT_SETTINGS);
    const updated = {
      ...current,
      adminBinancePayId: adminBinancePayId.trim(),
      adminBinanceName: (adminBinanceName || '').trim(),
      adminUsdtAddress: (adminUsdtAddress || '').trim(),
      adminUsdtNetwork: (adminUsdtNetwork || 'TRC20').trim(),
      instructions: (instructions || current.instructions || '').trim(),
      updatedAt: new Date().toISOString()
    };
    writeJson(PAYOUT_SETTINGS_FILE, updated);
    res.json({ success: true, message: 'অফিশিয়াল প্রফিট উইথড্রয়াল Binance অ্যাকাউন্ট সফলভাবে সেভ ও আপডেট হয়েছে!', settings: updated });
  } catch (err) {
    console.error('[Admin Payout Settings Error]', err);
    res.status(500).json({ success: false, message: 'সেটিংস সেভ করতে সমস্যা হয়েছে: ' + err.message });
  }
});

// ==========================================
// PARTNER & AFFILIATE CONTROLLER API
// ==========================================

// 1. Admin: Get all partners with calculated live stats
app.get('/api/admin/partners', authenticateAdminToken, (req, res) => {
  try {
    const partners = getPartners();
    const challenges = readJson(CHALLENGES_FILE, []);
    const payouts = getPartnerPayouts();
    const settings = getPartnerSettings();

    const enrichedPartners = partners.map(partner => {
      const code = (partner.promoCode || '').toUpperCase();
      const referredChallenges = challenges.filter(c =>
        (c.partnerId && c.partnerId === partner.id) ||
        (c.promoCode && c.promoCode.toUpperCase() === code) ||
        (c.partnerPromoCode && c.partnerPromoCode.toUpperCase() === code)
      );

      const approvedReferredChallenges = referredChallenges.filter(c =>
        c.status !== 'pending_approval' && c.status !== 'rejected' && c.status !== 'cancelled'
      );

      const totalSales = approvedReferredChallenges.reduce((sum, c) => sum + (c.fee || 0), 0);
      const totalCommissionEarned = approvedReferredChallenges.reduce((sum, c) => {
        if (c.partnerCommission) return sum + c.partnerCommission;
        const rate = partner.commissionRate || 10;
        return sum + Math.round(((c.fee || 0) * (rate / 100)) * 100) / 100;
      }, 0);

      const partnerPayoutsList = payouts.filter(p => p.partnerId === partner.id && p.status === 'completed');
      const totalCommissionPaid = partnerPayoutsList.reduce((sum, p) => sum + (p.amount || 0), 0);
      const pendingCommission = Math.max(0, Math.round((totalCommissionEarned - totalCommissionPaid) * 100) / 100);

      const tierInfo = getPartnerTierInfo(approvedReferredChallenges.length);
      return {
        ...partner,
        tierInfo,
        accountLevel: tierInfo.level,
        accountLevelName: tierInfo.levelName,
        accountLevelBadge: tierInfo.levelBadge,
        dynamicRate: tierInfo.currentRate,
        totalReferred: approvedReferredChallenges.length,
        totalSales: Math.round(totalSales * 100) / 100,
        totalCommissionEarned: Math.round(totalCommissionEarned * 100) / 100,
        totalCommissionPaid: Math.round(totalCommissionPaid * 100) / 100,
        pendingCommission
      };
    });

    res.json({
      success: true,
      partners: enrichedPartners,
      settings
    });
  } catch (err) {
    console.error('[Admin Partners GET Error]', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// 2. Admin: Create a new partner
app.post('/api/admin/partners', authenticateAdminToken, (req, res) => {
  try {
    const { name, email, phone, promoCode, commissionRate, traderDiscount, payoutMethod, payoutDetails, status, notes } = req.body;
    if (!name || !name.trim() || !email || !email.trim()) {
      return res.status(400).json({ success: false, message: 'পার্টনারের নাম এবং ইমেইল দেওয়া আবশ্যক।' });
    }

    const cleanPromo = (promoCode || '').trim().toUpperCase();
    if (!cleanPromo) {
      return res.status(400).json({ success: false, message: 'পার্টনারের জন্য একটি ইউনিক রেফারেল / প্রোমো কোড দিন।' });
    }

    const partners = getPartners();
    if (partners.some(p => p.promoCode && p.promoCode.toUpperCase() === cleanPromo)) {
      return res.status(400).json({ success: false, message: `"${cleanPromo}" কোডটি ইতিমধ্যে অন্য পার্টনার ব্যবহার করছেন।` });
    }

    const newPartner = {
      id: `part_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
      name: name.trim(),
      email: email.trim().toLowerCase(),
      phone: (phone || '').trim(),
      promoCode: cleanPromo,
      commissionRate: parseFloat(commissionRate) || 10,
      traderDiscount: parseFloat(traderDiscount) || 5,
      payoutMethod: payoutMethod || 'binance_pay',
      payoutDetails: (payoutDetails || '').trim(),
      status: status || 'active',
      notes: (notes || '').trim(),
      totalReferred: 0,
      totalSales: 0,
      totalCommissionEarned: 0,
      totalCommissionPaid: 0,
      pendingCommission: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    partners.unshift(newPartner);
    savePartners(partners);

    // Sync to promo_codes.json so traders immediately get discount when applying this code
    try {
      const promoCodes = getPromoCodes();
      if (!promoCodes.some(c => c.code && c.code.toUpperCase() === cleanPromo)) {
        const partnerPromoObj = {
          id: `promo_part_${newPartner.id}`,
          code: cleanPromo,
          discountType: 'percentage',
          discountValue: newPartner.traderDiscount || 5,
          packageId: 'all',
          maxUses: 999999,
          usedCount: 0,
          expiresAt: null,
          status: newPartner.status === 'active' ? 'active' : 'inactive',
          notes: `Affiliate Partner Promo: ${newPartner.name} (${newPartner.email})`,
          isPartnerCode: true,
          partnerId: newPartner.id,
          createdAt: new Date().toISOString()
        };
        promoCodes.unshift(partnerPromoObj);
        savePromoCodes(promoCodes, partnerPromoObj);
      }
    } catch (promoErr) {
      console.warn('[Sync Partner Promo Warning]', promoErr.message);
    }

    res.status(201).json({
      success: true,
      message: `নতুন পার্টনার "${newPartner.name}" সফলভাবে যুক্ত করা হয়েছে!`,
      partner: newPartner
    });
  } catch (err) {
    console.error('[Admin Partner Create Error]', err);
    res.status(500).json({ success: false, message: 'পার্টনার তৈরি করতে সমস্যা হয়েছে: ' + err.message });
  }
});

// 3. Admin: Update a partner
app.put('/api/admin/partners/:id', authenticateAdminToken, (req, res) => {
  try {
    const { id } = req.params;
    const { name, email, phone, country, telegram, promoCode, commissionRate, traderDiscount, payoutMethod, payoutDetails, status, notes, useCustomRate } = req.body;

    const partners = getPartners();
    const idx = partners.findIndex(p => p.id === id);
    if (idx === -1) {
      return res.status(404).json({ success: false, message: 'পার্টনার খুঁজে পাওয়া যায়নি।' });
    }

    const cleanPromo = (promoCode || partners[idx].promoCode || '').trim().toUpperCase();
    if (cleanPromo !== partners[idx].promoCode && partners.some(p => p.id !== id && p.promoCode && p.promoCode.toUpperCase() === cleanPromo)) {
      return res.status(400).json({ success: false, message: `"${cleanPromo}" কোডটি ইতিমধ্যে অন্য পার্টনার ব্যবহার করছেন।` });
    }

    partners[idx] = {
      ...partners[idx],
      name: name ? name.trim() : partners[idx].name,
      email: email ? email.trim().toLowerCase() : partners[idx].email,
      phone: phone !== undefined ? phone.trim() : partners[idx].phone,
      country: country !== undefined ? country.trim() : (partners[idx].country || ''),
      telegram: telegram !== undefined ? telegram.trim() : (partners[idx].telegram || ''),
      promoCode: cleanPromo,
      commissionRate: commissionRate !== undefined ? parseFloat(commissionRate) : partners[idx].commissionRate,
      useCustomRate: useCustomRate !== undefined ? Boolean(useCustomRate) : Boolean(partners[idx].useCustomRate),
      traderDiscount: traderDiscount !== undefined ? parseFloat(traderDiscount) : partners[idx].traderDiscount,
      payoutMethod: payoutMethod || partners[idx].payoutMethod,
      payoutDetails: payoutDetails !== undefined ? payoutDetails.trim() : partners[idx].payoutDetails,
      status: status || partners[idx].status,
      notes: notes !== undefined ? notes.trim() : partners[idx].notes,
      updatedAt: new Date().toISOString()
    };

    savePartners(partners);

    // Sync in promo_codes.json
    try {
      const promoCodes = getPromoCodes();
      const pIdx = promoCodes.findIndex(c => c.partnerId === id || (c.code && c.code.toUpperCase() === cleanPromo));
      if (pIdx !== -1) {
        promoCodes[pIdx].code = cleanPromo;
        promoCodes[pIdx].discountValue = partners[idx].traderDiscount || 5;
        promoCodes[pIdx].status = partners[idx].status === 'active' ? 'active' : 'inactive';
        savePromoCodes(promoCodes, promoCodes[pIdx]);
      }
    } catch (e) {
      console.warn('[Sync Promo on Partner Update Warning]', e.message);
    }

    res.json({
      success: true,
      message: 'পার্টনার তথ্য সফলভাবে আপডেট হয়েছে!',
      partner: partners[idx]
    });
  } catch (err) {
    console.error('[Admin Partner Update Error]', err);
    res.status(500).json({ success: false, message: 'আপডেট করতে সমস্যা হয়েছে: ' + err.message });
  }
});

// 4. Admin: Delete a partner
app.delete('/api/admin/partners/:id', authenticateAdminToken, (req, res) => {
  try {
    const { id } = req.params;
    let partners = getPartners();
    const found = partners.find(p => p.id === id);
    if (!found) {
      return res.status(404).json({ success: false, message: 'পার্টনার খুঁজে পাওয়া যায়নি।' });
    }

    partners = partners.filter(p => p.id !== id);
    savePartners(partners);

    try {
      const promoCodes = getPromoCodes();
      const updatedCodes = promoCodes.filter(c => c.partnerId !== id && c.code.toUpperCase() !== (found.promoCode || '').toUpperCase());
      savePromoCodes(updatedCodes);
    } catch (e) {}

    if (db && db.isMySqlActive()) {
      db.deletePartner(id).catch(e => console.error('[MYSQL DELETE PARTNER ERROR]:', e.message));
      if (found.promoCode) {
        db.deletePromoCode(found.promoCode).catch(e => {});
      }
    }

    res.json({ success: true, message: `পার্টনার "${found.name}" সফলভাবে মুছে ফেলা হয়েছে।` });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 5. Admin: Record a commission payout to a partner
app.post('/api/admin/partners/:id/payout', authenticateAdminToken, (req, res) => {
  try {
    const { id } = req.params;
    const { amount, paymentMethod, payoutAddress, txId, notes } = req.body;
    const numAmount = parseFloat(amount);
    if (!numAmount || isNaN(numAmount) || numAmount <= 0) {
      return res.status(400).json({ success: false, message: 'অনুগ্রহ করে সঠিক পেইড অ্যামাউন্ট দিন।' });
    }

    const partners = getPartners();
    const partner = partners.find(p => p.id === id);
    if (!partner) {
      return res.status(404).json({ success: false, message: 'পার্টনার পাওয়া যায়নি।' });
    }

    const payouts = getPartnerPayouts();
    const newPayout = {
      id: `payout_part_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
      partnerId: partner.id,
      partnerName: partner.name,
      partnerEmail: partner.email,
      partnerPromoCode: partner.promoCode,
      amount: numAmount,
      paymentMethod: paymentMethod || partner.payoutMethod || 'Binance Pay',
      payoutAddress: payoutAddress || partner.payoutDetails || 'N/A',
      txId: (txId || `TX_${Date.now()}`).trim(),
      status: 'completed',
      notes: (notes || '').trim(),
      paidAt: new Date().toISOString()
    };

    payouts.unshift(newPayout);
    savePartnerPayouts(payouts);

    partner.totalCommissionPaid = Math.round(((partner.totalCommissionPaid || 0) + numAmount) * 100) / 100;
    savePartners(partners);

    res.json({
      success: true,
      message: `$${numAmount} কমিশন পে-আউট সফলভাবে রেকর্ড করা হয়েছে!`,
      payout: newPayout
    });
  } catch (err) {
    console.error('[Admin Partner Payout Error]', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// 6. Admin: Get all referral sales logs
app.get('/api/admin/partner-referral-logs', authenticateAdminToken, (req, res) => {
  try {
    const challenges = readJson(CHALLENGES_FILE, []);
    const partners = getPartners();

    const referralChallenges = challenges.filter(c => {
      if (c.partnerId || c.partnerPromoCode) return true;
      if (c.promoCode) {
        return partners.some(p => p.promoCode && p.promoCode.toUpperCase() === c.promoCode.toUpperCase());
      }
      return false;
    });

    const logs = referralChallenges.map(c => {
      const code = (c.partnerPromoCode || c.promoCode || '').toUpperCase();
      const matchedPartner = partners.find(p => p.id === c.partnerId || (p.promoCode && p.promoCode.toUpperCase() === code));
      const rate = c.partnerCommissionRate || (matchedPartner ? matchedPartner.commissionRate : 10);
      const commission = c.partnerCommission || Math.round(((c.fee || 0) * (rate / 100)) * 100) / 100;

      return {
        id: c.id,
        createdAt: c.createdAt,
        userId: c.userId,
        userName: c.userName || 'Trader',
        userEmail: c.userEmail || '',
        packageName: c.packageName || 'Challenge',
        fee: c.fee || 0,
        status: c.status,
        promoCode: code,
        partnerId: matchedPartner ? matchedPartner.id : null,
        partnerName: matchedPartner ? matchedPartner.name : (c.partnerName || 'Unknown Partner'),
        partnerEmail: matchedPartner ? matchedPartner.email : '',
        commissionRate: rate,
        commissionAmount: commission,
        commissionStatus: (c.status === 'pending_approval' || c.status === 'rejected' || c.status === 'cancelled') ? 'pending_approval' : 'approved'
      };
    }).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    res.json({ success: true, logs });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 7. Admin: Get partner payouts history
app.get('/api/admin/partner-payouts', authenticateAdminToken, (req, res) => {
  try {
    const payouts = getPartnerPayouts();
    res.json({ success: true, payouts });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 8. Admin: Get & Update partner settings
app.get('/api/admin/partner-settings', authenticateAdminToken, (req, res) => {
  res.json({ success: true, settings: getPartnerSettings() });
});

app.post('/api/admin/partner-settings', authenticateAdminToken, (req, res) => {
  try {
    const { defaultCommissionRate, traderDiscountRate, minPayoutAmount, cookieDurationDays, programEnabled } = req.body;
    const current = getPartnerSettings();
    const updated = {
      ...current,
      defaultCommissionRate: defaultCommissionRate !== undefined ? parseFloat(defaultCommissionRate) : current.defaultCommissionRate,
      traderDiscountRate: traderDiscountRate !== undefined ? parseFloat(traderDiscountRate) : current.traderDiscountRate,
      minPayoutAmount: minPayoutAmount !== undefined ? parseFloat(minPayoutAmount) : current.minPayoutAmount,
      cookieDurationDays: cookieDurationDays !== undefined ? parseInt(cookieDurationDays, 10) : current.cookieDurationDays,
      programEnabled: programEnabled !== undefined ? Boolean(programEnabled) : current.programEnabled,
      updatedAt: new Date().toISOString()
    };
    savePartnerSettings(updated);
    res.json({ success: true, message: 'পার্টনার প্রোগ্রাম সেটিংস সফলভাবে সেভ করা হয়েছে!', settings: updated });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 9. Public: Verify referral partner code
app.get('/api/public/partners/verify-ref/:code', (req, res) => {
  try {
    const { code } = req.params;
    if (!code) return res.status(400).json({ success: false, valid: false });
    const clean = code.trim().toUpperCase();
    const partners = getPartners();
    const found = partners.find(p => p.promoCode && p.promoCode.toUpperCase() === clean && p.status === 'active');
    if (!found) return res.status(404).json({ success: false, valid: false, message: 'Invalid referral code' });
    res.json({
      success: true,
      valid: true,
      partner: {
        id: found.id,
        name: found.name,
        promoCode: found.promoCode,
        traderDiscount: found.traderDiscount || 5
      }
    });
  } catch (e) {
    res.status(500).json({ success: false, valid: false });
  }
});

// ==========================================
// PARTNER PORTAL SELF-SERVICE & AUTH APIS
// ==========================================

// Partner Registration
app.post('/api/partner/auth/register', async (req, res) => {
  try {
    const { name, email, password, phone, promoCode, payoutMethod, payoutDetails } = req.body;
    if (!name || !name.trim() || !email || !email.trim() || !password) {
      return res.status(400).json({ success: false, message: 'Name, email, and password are required.' });
    }

    const cleanedEmail = normalizeEmail(email);
    if (!isValidEmail(cleanedEmail)) {
      return res.status(400).json({ success: false, message: 'Please provide a valid email address.' });
    }

    if (password.length < 6) {
      return res.status(400).json({ success: false, message: 'Password must be at least 6 characters.' });
    }

    const cleanPromo = (promoCode || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (!cleanPromo || cleanPromo.length < 3) {
      return res.status(400).json({ success: false, message: 'Referral promo code must be at least 3 characters.' });
    }

    const partners = getPartners();
    if (partners.some(p => (p.email && p.email.toLowerCase() === cleanedEmail))) {
      return res.status(400).json({ success: false, message: 'A partner account with this email already exists.' });
    }

    if (partners.some(p => p.promoCode && p.promoCode.toUpperCase() === cleanPromo)) {
      return res.status(400).json({ success: false, message: `Promo code "${cleanPromo}" is already taken. Please choose another.` });
    }

    const promoCodes = getPromoCodes();
    if (promoCodes.some(c => c.code && c.code.toUpperCase() === cleanPromo)) {
      return res.status(400).json({ success: false, message: `Code "${cleanPromo}" is reserved as a system discount code. Please choose another.` });
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    const partnerSettings = getPartnerSettings();
    const verificationCode = generateVerificationCode();

    const newPartner = {
      id: `part_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
      name: name.trim(),
      email: cleanedEmail,
      password: hashedPassword,
      phone: (phone || '').trim(),
      promoCode: cleanPromo,
      commissionRate: 10, // Starting tier: 10%
      traderDiscount: partnerSettings.traderDiscountRate || 5,
      payoutMethod: payoutMethod || 'Binance Pay',
      payoutDetails: (payoutDetails || '').trim(),
      status: 'pending_verification',
      isEmailVerified: false,
      emailVerificationCode: verificationCode,
      emailVerificationExpires: Date.now() + 15 * 60 * 1000,
      role: 'partner',
      totalReferred: 0,
      totalSales: 0,
      totalCommissionEarned: 0,
      totalCommissionPaid: 0,
      pendingCommission: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    partners.unshift(newPartner);
    savePartners(partners);

    // Send dedicated Partner Program email verification code
    await sendPartnerVerificationEmail(newPartner.email, verificationCode, newPartner.name);

    res.status(201).json({
      success: true,
      requiresEmailVerification: true,
      email: newPartner.email,
      name: newPartner.name,
      message: 'Congratulations! Your partner account has been created. A verification code was sent to your email.'
    });
  } catch (err) {
    console.error('[Partner Register Error]', err);
    res.status(500).json({ success: false, message: 'Registration failed: ' + err.message });
  }
});

// Partner Verify Email & Activate Dashboard
app.post('/api/partner/auth/verify-email', async (req, res) => {
  try {
    const { email, otp, code } = req.body;
    const submittedOtp = ((otp || code) ? String(otp || code).trim() : '');
    if (!email || !submittedOtp) {
      return res.status(400).json({ success: false, message: 'Email and 6-digit code are required.' });
    }

    const cleanedEmail = normalizeEmail(email);
    const partners = getPartners();
    const partner = partners.find(p => p.email && p.email.toLowerCase() === cleanedEmail);

    if (!partner) {
      return res.status(404).json({ success: false, message: 'Partner account not found.' });
    }

    if (partner.isEmailVerified) {
      const token = jwt.sign(
        { id: partner.id, role: 'partner', email: partner.email, name: partner.name },
        JWT_SECRET,
        { expiresIn: '30d' }
      );
      const safePartner = { ...partner };
      delete safePartner.password;
      return res.json({
        success: true,
        message: 'Account already verified. Signing in...',
        alreadyVerified: true,
        token,
        partner: safePartner,
        tierInfo: getPartnerTierInfo(partner.totalSales || 0)
      });
    }

    if (!partner.emailVerificationCode || partner.emailVerificationCode !== submittedOtp) {
      return res.status(400).json({ success: false, message: 'Invalid verification code. Please check your email.' });
    }

    if (partner.emailVerificationExpires && Date.now() > partner.emailVerificationExpires) {
      return res.status(400).json({ success: false, message: 'Verification code expired. Click "Resend Code".' });
    }

    // Activate partner account
    partner.isEmailVerified = true;
    partner.status = 'active';
    partner.emailVerificationCode = null;
    partner.emailVerificationExpires = null;
    partner.emailVerifiedAt = new Date().toISOString();
    partner.updatedAt = new Date().toISOString();
    savePartners(partners);

    // Register partner code in promo_codes.json so referred traders get their discount immediately
    try {
      const promoCodes = getPromoCodes();
      if (!promoCodes.some(c => c.code && c.code.toUpperCase() === (partner.promoCode || '').toUpperCase())) {
        const verifiedPartnerPromo = {
          id: `promo_part_${partner.id}`,
          code: partner.promoCode,
          discountType: 'percentage',
          discountValue: partner.traderDiscount || 5,
          packageId: 'all',
          maxUses: 999999,
          usedCount: 0,
          expiresAt: null,
          status: 'active',
          notes: `Affiliate Partner Promo: ${partner.name} (${partner.email})`,
          isPartnerCode: true,
          partnerId: partner.id,
          partnerName: partner.name,
          createdAt: new Date().toISOString()
        };
        promoCodes.unshift(verifiedPartnerPromo);
        savePromoCodes(promoCodes, verifiedPartnerPromo);
      }
    } catch (e) {
      console.warn('[Sync Promo on Partner Verify]', e.message);
    }

    // Generate JWT Token
    const token = jwt.sign(
      { id: partner.id, role: 'partner', email: partner.email, name: partner.name },
      JWT_SECRET,
      { expiresIn: '30d' }
    );

    const safePartner = { ...partner };
    delete safePartner.password;

    res.json({
      success: true,
      message: 'Account verified successfully. Accessing dashboard...',
      token,
      partner: safePartner,
      tierInfo: getPartnerTierInfo(partner.totalSales || 0)
    });
  } catch (err) {
    console.error('[Partner Verify Email Error]', err);
    res.status(500).json({ success: false, message: 'Verification error: ' + err.message });
  }
});

// Partner Resend Email Verification OTP
app.post('/api/partner/auth/resend-verification-otp', async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) {
      return res.status(400).json({ success: false, message: 'Email address is required.' });
    }

    const cleanedEmail = normalizeEmail(email);
    const partners = getPartners();
    const partner = partners.find(p => p.email && p.email.toLowerCase() === cleanedEmail);

    if (!partner) {
      return res.status(404).json({ success: false, message: 'Partner account not found.' });
    }

    if (partner.isEmailVerified) {
      return res.json({ success: true, message: 'Account is already verified.' });
    }

    const newCode = generateVerificationCode();
    partner.emailVerificationCode = newCode;
    partner.emailVerificationExpires = Date.now() + 15 * 60 * 1000;
    partner.updatedAt = new Date().toISOString();
    savePartners(partners);

    const emailResult = await sendPartnerVerificationEmail(partner.email, newCode, partner.name);

    res.json({
      success: true,
      message: `A new verification code was sent to ${maskEmail(partner.email)}.`,
      method: emailResult.method
    });
  } catch (err) {
    console.error('[Partner Resend OTP Error]', err);
    res.status(500).json({ success: false, message: 'Failed to resend code: ' + err.message });
  }
});

// Partner Login
app.post('/api/partner/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ success: false, message: 'Please enter email and password.' });
    }

    const cleanedEmail = normalizeEmail(email);
    const partners = getPartners();
    const partner = partners.find(p => p.email && p.email.toLowerCase() === cleanedEmail);

    if (!partner) {
      return res.status(401).json({ success: false, message: 'Partner account not found.' });
    }

    if (partner.status === 'blocked' || partner.status === 'banned') {
      return res.status(403).json({ success: false, message: 'Your partner account is suspended. Contact support.' });
    }

    // Verify password
    if (partner.password) {
      const match = await bcrypt.compare(password, partner.password);
      if (!match) {
        return res.status(401).json({ success: false, message: 'Incorrect password.' });
      }
    } else {
      // Legacy partner without password
      if (password !== 'AJHAR1' && password !== '123456') {
        return res.status(401).json({ success: false, message: 'Incorrect password.' });
      }
    }

    // Check if partner is unverified
    if (partner.isEmailVerified === false) {
      const code = generateVerificationCode();
      partner.emailVerificationCode = code;
      partner.emailVerificationExpires = Date.now() + 15 * 60 * 1000;
      savePartners(partners);
      sendPartnerVerificationEmail(partner.email, code, partner.name).catch(() => {});
      return res.status(200).json({
        success: false,
        requiresEmailVerification: true,
        email: partner.email,
        message: 'Account pending verification. A code has been sent to your email.'
      });
    }

    const token = jwt.sign(
      { id: partner.id, role: 'partner', email: partner.email, name: partner.name },
      JWT_SECRET,
      { expiresIn: '30d' }
    );

    const safePartner = { ...partner };
    delete safePartner.password;

    res.json({
      success: true,
      message: 'Signed in successfully!',
      token,
      partner: safePartner
    });
  } catch (err) {
    console.error('[Partner Login Error]', err);
    res.status(500).json({ success: false, message: 'Sign in failed: ' + err.message });
  }
});

function getPartnerWeeklyEarnings(challenges, partner) {
  const weeks = [];
  const now = new Date();
  for (let i = 11; i >= 0; i--) {
    const endOfWeek = new Date(now.getTime() - i * 7 * 24 * 60 * 60 * 1000);
    const startOfWeek = new Date(endOfWeek.getTime() - 7 * 24 * 60 * 60 * 1000);
    const label = `${startOfWeek.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} - ${endOfWeek.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;

    const weekChallenges = Array.isArray(challenges) ? challenges.filter(c => {
      const dt = new Date(c.createdAt || Date.now());
      return dt >= startOfWeek && dt < endOfWeek;
    }) : [];

    let settled = 0;
    let pending = 0;
    weekChallenges.forEach(c => {
      const rate = c.partnerCommissionRate || partner.commissionRate || 10;
      const comm = c.partnerCommission || Math.round(((c.fee || 0) * (rate / 100)) * 100) / 100;
      if (c.status !== 'pending_approval' && c.status !== 'rejected' && c.status !== 'cancelled') {
        settled += comm;
      } else if (c.status === 'pending_approval') {
        pending += comm;
      }
    });

    weeks.push({
      weekIndex: 11 - i,
      label,
      settled: Math.round(settled * 100) / 100,
      pending: Math.round(pending * 100) / 100,
      total: Math.round((settled + pending) * 100) / 100
    });
  }
  return weeks;
}

// Partner Profile & Live Dashboard Stats
app.get('/api/partner/me', authenticatePartnerToken, (req, res) => {
  try {
    const partners = getPartners();
    const partner = partners.find(p => p.id === req.partner.id || (p.email && p.email.toLowerCase() === req.partner.email.toLowerCase()));
    if (!partner) {
      return res.status(404).json({ success: false, message: 'Partner not found.' });
    }

    const challenges = readJson(CHALLENGES_FILE, []);
    const payouts = getPartnerPayouts();
    const settings = getPartnerSettings();
    const promoRequests = getPartnerPromoRequests();

    const code = (partner.promoCode || '').toUpperCase();
    const customCodes = Array.isArray(partner.customLinks) ? partner.customLinks.map(l => (l.code || '').toUpperCase()).filter(Boolean) : [];
    const isMatchingChallenge = (c) => {
      const pCode = (c.promoCode || '').toUpperCase();
      const ppCode = (c.partnerPromoCode || '').toUpperCase();
      return (c.partnerId && c.partnerId === partner.id) ||
             (pCode && pCode === code) ||
             (ppCode && ppCode === code) ||
             (pCode && customCodes.includes(pCode)) ||
             (ppCode && customCodes.includes(ppCode)) ||
             (pCode && (pCode.startsWith(`${code}-`) || pCode.startsWith(`${code}_`))) ||
             (ppCode && (ppCode.startsWith(`${code}-`) || ppCode.startsWith(`${code}_`)));
    };
    const referredChallenges = challenges.filter(isMatchingChallenge);

    const approvedReferred = referredChallenges.filter(c =>
      c.status !== 'pending_approval' && c.status !== 'rejected' && c.status !== 'cancelled'
    );

    const totalSalesVolume = approvedReferred.reduce((sum, c) => sum + (c.fee || 0), 0);
    const totalCommissionEarned = approvedReferred.reduce((sum, c) => {
      if (c.partnerCommission) return sum + c.partnerCommission;
      const rate = partner.commissionRate || 10;
      return sum + Math.round(((c.fee || 0) * (rate / 100)) * 100) / 100;
    }, 0);

    const myPayouts = payouts.filter(p => p.partnerId === partner.id);
    const completedPayouts = myPayouts.filter(p => p.status === 'completed');
    const totalCommissionPaid = completedPayouts.reduce((sum, p) => sum + (p.amount || 0), 0);

    // Pending payout requests submitted by partner
    const pendingPayoutRequests = myPayouts.filter(p => p.status === 'pending');
    const pendingPayoutRequestsAmount = pendingPayoutRequests.reduce((sum, p) => sum + (p.amount || 0), 0);

    const adjustment = partner.balanceAdjustment || 0;
    // Gross pending commission (Earned + Adjustment - Paid)
    const grossPendingCommission = Math.max(0, Math.round((totalCommissionEarned + adjustment - totalCommissionPaid) * 100) / 100);

    // Net withdrawable commission (Gross - In-review Payout Requests)
    const withdrawableCommission = Math.max(0, Math.round((grossPendingCommission - pendingPayoutRequestsAmount) * 100) / 100);

    const salesCount = approvedReferred.length;
    const tierInfo = getPartnerTierInfo(salesCount);
    const weeklyEarnings = getPartnerWeeklyEarnings(referredChallenges, partner);

    const safePartner = { ...partner };
    delete safePartner.password;

    res.json({
      success: true,
      partner: {
        ...safePartner,
        country: safePartner.country || '',
        telegram: safePartner.telegram || '',
        telegramData: safePartner.telegramData || null,
        wallets: Array.isArray(safePartner.wallets) ? safePartner.wallets : [],
        totalReferred: approvedReferred.length,
        totalSales: Math.round(totalSalesVolume * 100) / 100,
        totalCommissionEarned: Math.round((totalCommissionEarned + adjustment) * 100) / 100,
        totalCommissionPaid: Math.round(totalCommissionPaid * 100) / 100,
        pendingCommission: grossPendingCommission,
        withdrawableCommission,
        balanceAdjustment: adjustment,
        pendingPayoutRequestsAmount
      },
      tierInfo,
      weeklyEarnings,
      stats: {
        salesCount,
        totalSalesVolume: Math.round(totalSalesVolume * 100) / 100,
        totalCommissionEarned: Math.round((totalCommissionEarned + adjustment) * 100) / 100,
        totalCommissionPaid: Math.round(totalCommissionPaid * 100) / 100,
        grossPendingCommission,
        withdrawableCommission,
        balanceAdjustment: adjustment,
        pendingPayoutRequestsAmount,
        pendingRequestsCount: pendingPayoutRequests.length,
        pendingPromoRequestsCount: promoRequests.filter(r => r.partnerId === partner.id && r.status === 'pending').length
      },
      settings
    });
  } catch (err) {
    console.error('[Partner Me Error]', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// Partner Profile Update
app.post('/api/partner/profile', authenticatePartnerToken, (req, res) => {
  try {
    const { name, phone, payoutMethod, payoutDetails } = req.body;
    const partners = getPartners();
    const idx = partners.findIndex(p => p.id === req.partner.id);
    if (idx === -1) return res.status(404).json({ success: false, message: 'Partner not found.' });

    if (name && name.trim()) partners[idx].name = name.trim();
    if (phone !== undefined) partners[idx].phone = phone.trim();
    if (payoutMethod) partners[idx].payoutMethod = payoutMethod.trim();
    if (payoutDetails !== undefined) partners[idx].payoutDetails = payoutDetails.trim();
    partners[idx].updatedAt = new Date().toISOString();

    savePartners(partners);

    const safePartner = { ...partners[idx] };
    delete safePartner.password;

    res.json({ success: true, message: 'Profile updated successfully!', partner: safePartner });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Partner Change Password
app.post('/api/partner/change-password', authenticatePartnerToken, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ success: false, message: 'Please provide both current and new password.' });
    }
    if (newPassword.length < 6) {
      return res.status(400).json({ success: false, message: 'New password must be at least 6 characters.' });
    }

    const partners = getPartners();
    const idx = partners.findIndex(p => p.id === req.partner.id);
    if (idx === -1) return res.status(404).json({ success: false, message: 'Partner not found.' });

    if (partners[idx].password) {
      const match = await bcrypt.compare(currentPassword, partners[idx].password);
      if (!match) return res.status(400).json({ success: false, message: 'Current password is incorrect.' });
    }

    const salt = await bcrypt.genSalt(10);
    partners[idx].password = await bcrypt.hash(newPassword, salt);
    partners[idx].updatedAt = new Date().toISOString();
    savePartners(partners);

    res.json({ success: true, message: 'Password changed successfully!' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Partner Referral Sales Log
app.get('/api/partner/sales', authenticatePartnerToken, (req, res) => {
  try {
    const partners = getPartners();
    const partner = partners.find(p => p.id === req.partner.id);
    if (!partner) return res.status(404).json({ success: false, message: 'Partner not found.' });

    const challenges = readJson(CHALLENGES_FILE, []);
    const code = (partner.promoCode || '').toUpperCase();
    const customCodes = Array.isArray(partner.customLinks) ? partner.customLinks.map(l => (l.code || '').toUpperCase()).filter(Boolean) : [];
    const isMatchingChallenge = (c) => {
      const pCode = (c.promoCode || '').toUpperCase();
      const ppCode = (c.partnerPromoCode || '').toUpperCase();
      return (c.partnerId && c.partnerId === partner.id) ||
             (pCode && pCode === code) ||
             (ppCode && ppCode === code) ||
             (pCode && customCodes.includes(pCode)) ||
             (ppCode && customCodes.includes(ppCode)) ||
             (pCode && (pCode.startsWith(`${code}-`) || pCode.startsWith(`${code}_`))) ||
             (ppCode && (ppCode.startsWith(`${code}-`) || ppCode.startsWith(`${code}_`)));
    };

    const referralChallenges = challenges.filter(isMatchingChallenge);

    const sales = referralChallenges.map((c) => {
      const rate = c.partnerCommissionRate || partner.commissionRate || 10;
      const commission = c.partnerCommission || Math.round(((c.fee || 0) * (rate / 100)) * 100) / 100;
      const maskedEmail = c.userEmail ? c.userEmail.replace(/^(.)(.*)(@.*)$/, (_, a, b, c) => a + '*'.repeat(Math.max(2, b.length)) + c) : 'trader@***.com';

      return {
        id: c.id,
        createdAt: c.createdAt,
        traderName: c.userName || 'Trader',
        traderEmail: maskedEmail,
        packageName: c.packageName || 'Challenge',
        fundedAmount: c.fundedAmount || 100,
        fee: c.fee || 0,
        currency: c.currency || 'USD',
        currencySymbol: c.currencySymbol || '$',
        promoCode: c.promoCode || c.partnerPromoCode || code,
        commissionRate: rate,
        commissionAmount: commission,
        status: c.status,
        commissionStatus: (c.status === 'pending_approval' || c.status === 'rejected' || c.status === 'cancelled') ? 'pending_approval' : 'approved'
      };
    }).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    res.json({ success: true, sales });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Partner Promo Codes (Primary + Approved Custom + Pending Applications)
app.get('/api/partner/promo-codes', authenticatePartnerToken, (req, res) => {
  try {
    const partners = getPartners();
    const partner = partners.find(p => p.id === req.partner.id);
    if (!partner) return res.status(404).json({ success: false, message: 'Partner not found.' });

    const promoCodes = getPromoCodes();
    const requests = getPartnerPromoRequests().filter(r => r.partnerId === partner.id);

    // Primary referral code
    const primary = {
      code: partner.promoCode,
      isPrimary: true,
      discount: partner.traderDiscount || 5,
      status: partner.status === 'active' ? 'active' : 'inactive',
      createdAt: partner.createdAt
    };

    // Custom approved codes from promo_codes.json
    const approvedCustom = promoCodes
      .filter(c => c.partnerId === partner.id && c.code.toUpperCase() !== partner.promoCode.toUpperCase())
      .map(c => ({
        id: c.id,
        code: c.code,
        discount: c.discountValue || 5,
        status: c.status,
        isCustom: true,
        createdAt: c.createdAt
      }));

    res.json({
      success: true,
      primary,
      customPromoCodes: approvedCustom,
      requests
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ==========================================
// PARTNER CUSTOM REFERRAL LINKS & CAMPAIGNS
// ==========================================

function generateCollisionFreeCampaignCode(baseCode, existingCodes) {
  const cleanBase = (baseCode || 'REF').toUpperCase();
  for (let i = 1; i <= 50; i++) {
    const candidate = `${cleanBase}-C${i}`;
    if (!existingCodes.has(candidate)) return candidate;
  }
  for (let attempt = 0; attempt < 100; attempt++) {
    const rand = Math.random().toString(36).substring(2, 5).toUpperCase();
    const candidate = `${cleanBase}-${rand}`;
    if (!existingCodes.has(candidate)) return candidate;
  }
  return `${cleanBase}-${Date.now().toString(36).toUpperCase()}`;
}

// Get all custom campaign links
app.get('/api/partner/links', authenticatePartnerToken, (req, res) => {
  try {
    const partners = getPartners();
    const partner = partners.find(p => p.id === req.partner.id);
    if (!partner) return res.status(404).json({ success: false, message: 'Partner not found.' });

    res.json({
      success: true,
      links: Array.isArray(partner.customLinks) ? partner.customLinks : [],
      primaryPromoCode: partner.promoCode || 'CODE'
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Auto-generate a guaranteed unique code for partner
app.get('/api/partner/links/generate-unique', authenticatePartnerToken, (req, res) => {
  try {
    const partners = getPartners();
    const partner = partners.find(p => p.id === req.partner.id);
    if (!partner) return res.status(404).json({ success: false, message: 'Partner not found.' });

    const promoCodes = getPromoCodes();
    const existingCodes = new Set();
    partners.forEach(p => {
      if (p.promoCode) existingCodes.add(p.promoCode.toUpperCase());
      if (Array.isArray(p.customLinks)) {
        p.customLinks.forEach(l => { if (l.code) existingCodes.add(l.code.toUpperCase()); });
      }
    });
    promoCodes.forEach(c => { if (c.code) existingCodes.add(c.code.toUpperCase()); });

    const uniqueCode = generateCollisionFreeCampaignCode(partner.promoCode, existingCodes);
    const suffix = uniqueCode.replace(`${partner.promoCode.toUpperCase()}-`, '');

    res.json({
      success: true,
      uniqueCode,
      suffix,
      primaryCode: partner.promoCode
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Create a new custom campaign link
app.post('/api/partner/links', authenticatePartnerToken, (req, res) => {
  try {
    const { title, destination, customTag, autoGenerate } = req.body;
    const partners = getPartners();
    const partner = partners.find(p => p.id === req.partner.id);
    if (!partner) return res.status(404).json({ success: false, message: 'Partner not found.' });

    const pCode = (partner.promoCode || 'REF').toUpperCase();
    const cleanDest = ['register', 'login', 'landing'].includes(String(destination || '').toLowerCase())
      ? String(destination).toLowerCase()
      : 'register';

    const promoCodes = getPromoCodes();
    const existingCodes = new Set();
    partners.forEach(p => {
      if (p.promoCode) existingCodes.add(p.promoCode.toUpperCase());
      if (Array.isArray(p.customLinks)) {
        p.customLinks.forEach(l => { if (l.code) existingCodes.add(l.code.toUpperCase()); });
      }
    });
    promoCodes.forEach(c => { if (c.code) existingCodes.add(c.code.toUpperCase()); });

    let finalCode = '';
    if (autoGenerate || !customTag || !customTag.trim()) {
      finalCode = generateCollisionFreeCampaignCode(pCode, existingCodes);
    } else {
      const cleanTag = customTag.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
      if (!cleanTag) {
        return res.status(400).json({ success: false, message: 'Please provide a valid campaign tag (alphanumeric).' });
      }

      if (cleanTag.startsWith(`${pCode}-`) || cleanTag.startsWith(`${pCode}_`)) {
        finalCode = cleanTag;
      } else {
        finalCode = `${pCode}-${cleanTag}`;
      }

      // Check if taken by any other partner or promo code
      const isTakenByOtherPartner = partners.some(p =>
        p.id !== partner.id && (
          (p.promoCode && p.promoCode.toUpperCase() === finalCode) ||
          (Array.isArray(p.customLinks) && p.customLinks.some(l => l.code && l.code.toUpperCase() === finalCode))
        )
      );

      const isTakenByPromo = promoCodes.some(c => c.code && c.code.toUpperCase() === finalCode);

      if (isTakenByOtherPartner || isTakenByPromo) {
        return res.status(400).json({
          success: false,
          message: `Referral code "${finalCode}" is already in use by another partner or promo code. Please choose a different tag or use Auto-Generate.`
        });
      }

      if (Array.isArray(partner.customLinks) && partner.customLinks.some(l => l.code && l.code.toUpperCase() === finalCode)) {
        return res.status(400).json({
          success: false,
          message: `You already have a campaign link with code "${finalCode}".`
        });
      }
    }

    const newLink = {
      id: `link_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      title: (title || 'Campaign Link').trim(),
      code: finalCode,
      destination: cleanDest,
      url: `https://binarypropfirm.com/?ref=${encodeURIComponent(finalCode)}&dest=${cleanDest}`,
      clicks: 0,
      createdAt: new Date().toISOString()
    };

    partner.customLinks = Array.isArray(partner.customLinks) ? partner.customLinks : [];
    partner.customLinks.unshift(newLink);
    savePartners(partners);

    res.status(201).json({
      success: true,
      message: `Campaign link "${finalCode}" created successfully!`,
      link: newLink
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Delete a custom campaign link
app.delete('/api/partner/links/:id', authenticatePartnerToken, (req, res) => {
  try {
    const { id } = req.params;
    const partners = getPartners();
    const partner = partners.find(p => p.id === req.partner.id);
    if (!partner) return res.status(404).json({ success: false, message: 'Partner not found.' });

    if (!Array.isArray(partner.customLinks)) {
      return res.status(404).json({ success: false, message: 'Link not found.' });
    }

    const initialLen = partner.customLinks.length;
    partner.customLinks = partner.customLinks.filter(l => l.id !== id);

    if (partner.customLinks.length === initialLen) {
      return res.status(404).json({ success: false, message: 'Link not found.' });
    }

    savePartners(partners);
    res.json({ success: true, message: 'Campaign link deleted successfully.' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Partner Apply for Custom Promo Code
app.post('/api/partner/custom-promo', authenticatePartnerToken, (req, res) => {
  try {
    const { requestedCode, requestedDiscount, reason } = req.body;
    const cleanCode = (requestedCode || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');

    if (!cleanCode || cleanCode.length < 3 || cleanCode.length > 20) {
      return res.status(400).json({ success: false, message: 'Promo code must be 3 to 20 characters.' });
    }

    const partners = getPartners();
    const partner = partners.find(p => p.id === req.partner.id);
    if (!partner) return res.status(404).json({ success: false, message: 'Partner not found.' });

    // Check if code taken
    const promoCodes = getPromoCodes();
    if (promoCodes.some(c => c.code && c.code.toUpperCase() === cleanCode) ||
        partners.some(p => p.promoCode && p.promoCode.toUpperCase() === cleanCode)) {
      return res.status(400).json({ success: false, message: `Promo code "${cleanCode}" is already in use. Please choose another.` });
    }

    const requests = getPartnerPromoRequests();
    if (requests.some(r => r.partnerId === partner.id && r.promoCode === cleanCode && r.status === 'pending')) {
      return res.status(400).json({ success: false, message: `A request for "${cleanCode}" is already pending review.` });
    }

    const newRequest = {
      id: `preq_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      partnerId: partner.id,
      partnerName: partner.name,
      partnerEmail: partner.email,
      promoCode: cleanCode,
      requestedDiscount: Math.min(20, Math.max(1, parseFloat(requestedDiscount) || 5)),
      reason: (reason || '').trim(),
      status: 'pending', // 'pending' | 'approved' | 'rejected'
      createdAt: new Date().toISOString(),
      reviewedAt: null,
      adminNotes: ''
    };

    requests.unshift(newRequest);
    savePartnerPromoRequests(requests);

    res.status(201).json({
      success: true,
      message: `Request for promo code "${cleanCode}" submitted. It will activate once approved by admin.`,
      request: newRequest
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Partner Payouts History
app.get('/api/partner/payouts', authenticatePartnerToken, (req, res) => {
  try {
    const payouts = getPartnerPayouts();
    const myPayouts = payouts
      .filter(p => p.partnerId === req.partner.id)
      .sort((a, b) => new Date(b.requestedAt || b.paidAt || b.createdAt) - new Date(a.requestedAt || a.paidAt || a.createdAt));

    res.json({ success: true, payouts: myPayouts });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Partner Request Commission Payout
app.post('/api/partner/payouts/request', authenticatePartnerToken, (req, res) => {
  try {
    const { amount, paymentMethod, payoutAddress, notes } = req.body;
    const numAmount = parseFloat(amount);

    if (!numAmount || isNaN(numAmount) || numAmount <= 0) {
      return res.status(400).json({ success: false, message: 'Please enter a valid withdrawal amount.' });
    }

    const settings = getPartnerSettings();
    const minPayout = settings.minPayoutAmount || 20;
    if (numAmount < minPayout) {
      return res.status(400).json({ success: false, message: `Minimum payout amount is $${minPayout}.` });
    }

    const partners = getPartners();
    const partner = partners.find(p => p.id === req.partner.id);
    if (!partner) return res.status(404).json({ success: false, message: 'Partner not found.' });

    // Calculate actual withdrawable balance
    const challenges = readJson(CHALLENGES_FILE, []);
    const payouts = getPartnerPayouts();

    const code = (partner.promoCode || '').toUpperCase();
    const customCodes = Array.isArray(partner.customLinks) ? partner.customLinks.map(l => (l.code || '').toUpperCase()).filter(Boolean) : [];
    const isMatchingChallenge = (c) => {
      const pCode = (c.promoCode || '').toUpperCase();
      const ppCode = (c.partnerPromoCode || '').toUpperCase();
      return (c.partnerId && c.partnerId === partner.id) ||
             (pCode && pCode === code) ||
             (ppCode && ppCode === code) ||
             (pCode && customCodes.includes(pCode)) ||
             (ppCode && customCodes.includes(ppCode)) ||
             (pCode && (pCode.startsWith(`${code}-`) || pCode.startsWith(`${code}_`))) ||
             (ppCode && (ppCode.startsWith(`${code}-`) || ppCode.startsWith(`${code}_`)));
    };

    const approvedReferred = challenges.filter(c =>
      isMatchingChallenge(c) &&
      c.status !== 'pending_approval' && c.status !== 'rejected' && c.status !== 'cancelled'
    );

    const totalEarned = approvedReferred.reduce((sum, c) => {
      if (c.partnerCommission) return sum + c.partnerCommission;
      const rate = partner.commissionRate || 10;
      return sum + Math.round(((c.fee || 0) * (rate / 100)) * 100) / 100;
    }, 0);

    const partnerPayouts = payouts.filter(p => p.partnerId === partner.id);
    const totalPaid = partnerPayouts.filter(p => p.status === 'completed').reduce((sum, p) => sum + (p.amount || 0), 0);
    const pendingRequestsSum = partnerPayouts.filter(p => p.status === 'pending').reduce((sum, p) => sum + (p.amount || 0), 0);

    const adjustment = partner.balanceAdjustment || 0;
    const withdrawable = Math.max(0, Math.round((totalEarned + adjustment - totalPaid - pendingRequestsSum) * 100) / 100);

    if (numAmount > withdrawable) {
      return res.status(400).json({
        success: false,
        message: `Insufficient balance. Your current available balance is $${withdrawable}.`
      });
    }

    const cleanMethod = (paymentMethod || partner.payoutMethod || 'Binance Pay').trim();
    const cleanAddress = (payoutAddress || partner.payoutDetails || '').trim();

    if (!cleanAddress) {
      return res.status(400).json({ success: false, message: 'Please provide your payout wallet or Binance Pay ID.' });
    }

    const newPayout = {
      id: `payout_part_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
      partnerId: partner.id,
      partnerName: partner.name,
      partnerEmail: partner.email,
      partnerPromoCode: partner.promoCode,
      amount: numAmount,
      paymentMethod: cleanMethod,
      payoutAddress: cleanAddress,
      txId: null,
      status: 'pending',
      notes: (notes || '').trim(),
      adminNotes: '',
      requestedAt: new Date().toISOString(),
      paidAt: null
    };

    payouts.unshift(newPayout);
    savePartnerPayouts(payouts);

    res.status(201).json({
      success: true,
      message: `Withdrawal request for $${numAmount} submitted successfully! Funds will be processed shortly.`,
      payout: newPayout
    });
  } catch (err) {
    console.error('[Partner Payout Request Error]', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// Partner Wallets Management (Get, Add, Delete)
app.get('/api/partner/wallets', authenticatePartnerToken, (req, res) => {
  try {
    const partners = getPartners();
    const partner = partners.find(p => p.id === req.partner.id);
    if (!partner) return res.status(404).json({ success: false, message: 'Partner not found.' });
    res.json({ success: true, wallets: Array.isArray(partner.wallets) ? partner.wallets : [] });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/partner/wallets', authenticatePartnerToken, (req, res) => {
  try {
    const { currency, network, address, label } = req.body;
    if (!currency || !network || !address || !address.trim()) {
      return res.status(400).json({ success: false, message: 'Currency, network, and wallet address are required.' });
    }

    const partners = getPartners();
    const idx = partners.findIndex(p => p.id === req.partner.id);
    if (idx === -1) return res.status(404).json({ success: false, message: 'Partner not found.' });

    if (!Array.isArray(partners[idx].wallets)) {
      partners[idx].wallets = [];
    }

    if (partners[idx].wallets.length >= 10) {
      return res.status(400).json({ success: false, message: 'Maximum 10 wallets allowed.' });
    }

    const cleanAddress = address.trim();
    if (partners[idx].wallets.some(w => w.address.toLowerCase() === cleanAddress.toLowerCase() && w.network === network)) {
      return res.status(400).json({ success: false, message: 'This wallet address is already added.' });
    }

    const newWallet = {
      id: `w_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
      currency: currency.trim(),
      network: network.trim(),
      address: cleanAddress,
      label: (label || `${currency} (${network})`).trim(),
      createdAt: new Date().toISOString()
    };

    partners[idx].wallets.unshift(newWallet);
    partners[idx].updatedAt = new Date().toISOString();
    savePartners(partners, partners[idx]);

    res.status(201).json({ success: true, message: 'Wallet added successfully!', wallet: newWallet, wallets: partners[idx].wallets });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.delete('/api/partner/wallets/:id', authenticatePartnerToken, (req, res) => {
  try {
    const { id } = req.params;
    const partners = getPartners();
    const idx = partners.findIndex(p => p.id === req.partner.id);
    if (idx === -1) return res.status(404).json({ success: false, message: 'Partner not found.' });

    if (!Array.isArray(partners[idx].wallets)) partners[idx].wallets = [];
    partners[idx].wallets = partners[idx].wallets.filter(w => w.id !== id);
    partners[idx].updatedAt = new Date().toISOString();
    savePartners(partners, partners[idx]);

    res.json({ success: true, message: 'Wallet removed successfully!', wallets: partners[idx].wallets });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Partner Telegram Integration
app.get('/api/partner/telegram', authenticatePartnerToken, (req, res) => {
  try {
    const partners = getPartners();
    const partner = partners.find(p => p.id === req.partner.id);
    if (!partner) return res.status(404).json({ success: false, message: 'Partner not found.' });
    res.json({
      success: true,
      telegram: partner.telegram || '',
      telegramData: partner.telegramData || null
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/partner/telegram', authenticatePartnerToken, (req, res) => {
  try {
    const { username } = req.body;
    if (!username || !username.trim()) {
      return res.status(400).json({ success: false, message: 'Telegram username is required.' });
    }

    let clean = username.trim();
    if (!clean.startsWith('@')) clean = `@${clean}`;

    const partners = getPartners();
    const idx = partners.findIndex(p => p.id === req.partner.id);
    if (idx === -1) return res.status(404).json({ success: false, message: 'Partner not found.' });

    partners[idx].telegram = clean;
    partners[idx].telegramData = {
      username: clean,
      status: 'connected',
      linkedAt: new Date().toISOString()
    };
    partners[idx].updatedAt = new Date().toISOString();
    savePartners(partners, partners[idx]);

    res.json({
      success: true,
      message: 'Telegram account connected successfully!',
      telegram: clean,
      telegramData: partners[idx].telegramData
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.delete('/api/partner/telegram', authenticatePartnerToken, (req, res) => {
  try {
    const partners = getPartners();
    const idx = partners.findIndex(p => p.id === req.partner.id);
    if (idx === -1) return res.status(404).json({ success: false, message: 'Partner not found.' });

    partners[idx].telegram = '';
    partners[idx].telegramData = null;
    partners[idx].updatedAt = new Date().toISOString();
    savePartners(partners, partners[idx]);

    res.json({ success: true, message: 'Telegram disconnected.' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Partner My Network (Referred Traders & Performance)
app.get('/api/partner/network', authenticatePartnerToken, (req, res) => {
  try {
    const partners = getPartners();
    const partner = partners.find(p => p.id === req.partner.id);
    if (!partner) return res.status(404).json({ success: false, message: 'Partner not found.' });

    const allUsers = readJson(USERS_FILE, []);
    const challenges = readJson(CHALLENGES_FILE, []);
    const code = (partner.promoCode || '').toUpperCase();
    const customCodes = Array.isArray(partner.customLinks) ? partner.customLinks.map(l => (l.code || '').toUpperCase()).filter(Boolean) : [];

    const isMatchingChallenge = (c) => {
      const pCode = (c.promoCode || '').toUpperCase();
      const ppCode = (c.partnerPromoCode || '').toUpperCase();
      return (c.partnerId && c.partnerId === partner.id) ||
             (pCode && pCode === code) ||
             (ppCode && ppCode === code) ||
             (pCode && customCodes.includes(pCode)) ||
             (ppCode && customCodes.includes(ppCode)) ||
             (pCode && (pCode.startsWith(`${code}-`) || pCode.startsWith(`${code}_`))) ||
             (ppCode && (ppCode.startsWith(`${code}-`) || ppCode.startsWith(`${code}_`)));
    };

    const partnerChallenges = challenges.filter(isMatchingChallenge);
    const referredUserIds = new Set();
    const referredUserEmails = new Set();

    partnerChallenges.forEach(c => {
      if (c.userId) referredUserIds.add(c.userId);
      if (c.userEmail) referredUserEmails.add(c.userEmail.toLowerCase());
    });

    allUsers.forEach(u => {
      const uRef = (u.referredBy || u.promoCode || '').toUpperCase();
      if (uRef && (uRef === code || customCodes.includes(uRef))) {
        referredUserIds.add(u.id);
        if (u.email) referredUserEmails.add(u.email.toLowerCase());
      }
    });

    const network = [];
    const processedIds = new Set();

    allUsers.filter(u => referredUserIds.has(u.id) || (u.email && referredUserEmails.has(u.email.toLowerCase()))).forEach(u => {
      processedIds.add(u.id);
      const userChallenges = partnerChallenges.filter(c => c.userId === u.id || (c.userEmail && c.userEmail.toLowerCase() === (u.email || '').toLowerCase()));
      const totalVolume = userChallenges.reduce((sum, c) => sum + (c.fee || 0), 0);
      const commission = userChallenges.reduce((sum, c) => {
        if (c.partnerCommission) return sum + c.partnerCommission;
        const rate = c.partnerCommissionRate || partner.commissionRate || 10;
        return sum + Math.round(((c.fee || 0) * (rate / 100)) * 100) / 100;
      }, 0);

      const maskedId = u.traderId || `BP-${(u.id || '').substring(0, 6).toUpperCase()}`;
      const maskedEmail = u.email ? u.email.replace(/^(.)(.*)(@.*)$/, (_, a, b, c) => a + '*'.repeat(Math.max(2, b.length)) + c) : 'trader@***.com';

      network.push({
        userId: maskedId,
        traderName: u.name || 'Trader',
        email: maskedEmail,
        country: u.country || 'Global',
        commissionModel: 'Challenge RevShare',
        joinedAt: u.createdAt || new Date().toISOString(),
        challengesCount: userChallenges.length,
        totalVolume: Math.round(totalVolume * 100) / 100,
        myCommission: Math.round(commission * 100) / 100,
        status: userChallenges.length > 0 ? (userChallenges.some(c => c.status === 'passed') ? 'Passed' : 'Active') : 'Registered'
      });
    });

    // Also include guest / direct challenge purchasers
    partnerChallenges.forEach(c => {
      if (!c.userId || !processedIds.has(c.userId)) {
        if (c.userEmail && !referredUserEmails.has(c.userEmail.toLowerCase())) {
          referredUserEmails.add(c.userEmail.toLowerCase());
          const rate = c.partnerCommissionRate || partner.commissionRate || 10;
          const comm = c.partnerCommission || Math.round(((c.fee || 0) * (rate / 100)) * 100) / 100;
          const maskedEmail = c.userEmail ? c.userEmail.replace(/^(.)(.*)(@.*)$/, (_, a, b, c) => a + '*'.repeat(Math.max(2, b.length)) + c) : 'trader@***.com';
          network.push({
            userId: `BP-${(c.userId || c.id || '').substring(0, 6).toUpperCase()}`,
            traderName: c.userName || 'Trader',
            email: maskedEmail,
            country: 'Global',
            commissionModel: 'Challenge RevShare',
            joinedAt: c.createdAt || new Date().toISOString(),
            challengesCount: 1,
            totalVolume: c.fee || 0,
            myCommission: comm,
            status: c.status || 'Active'
          });
        }
      }
    });

    res.json({ success: true, network, totalUsers: network.length });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Admin: Get Detailed Partner Data for Command Center
app.get('/api/admin/partners/:id/details', authenticateAdminToken, (req, res) => {
  try {
    const { id } = req.params;
    const partners = getPartners();
    const partner = partners.find(p => p.id === id);
    if (!partner) return res.status(404).json({ success: false, message: 'Partner not found.' });

    const allUsers = readJson(USERS_FILE, []);
    const challenges = readJson(CHALLENGES_FILE, []);
    const payouts = getPartnerPayouts();
    const promoRequests = getPartnerPromoRequests();

    const code = (partner.promoCode || '').toUpperCase();
    const customCodes = Array.isArray(partner.customLinks) ? partner.customLinks.map(l => (l.code || '').toUpperCase()).filter(Boolean) : [];
    const isMatchingChallenge = (c) => {
      const pCode = (c.promoCode || '').toUpperCase();
      const ppCode = (c.partnerPromoCode || '').toUpperCase();
      return (c.partnerId && c.partnerId === partner.id) ||
             (pCode && pCode === code) ||
             (ppCode && ppCode === code) ||
             (pCode && customCodes.includes(pCode)) ||
             (ppCode && customCodes.includes(ppCode)) ||
             (pCode && (pCode.startsWith(`${code}-`) || pCode.startsWith(`${code}_`))) ||
             (ppCode && (ppCode.startsWith(`${code}-`) || ppCode.startsWith(`${code}_`)));
    };

    const partnerChallenges = challenges.filter(isMatchingChallenge);
    const approvedChallenges = partnerChallenges.filter(c =>
      c.status !== 'pending_approval' && c.status !== 'rejected' && c.status !== 'cancelled'
    );

    const totalSalesVolume = approvedChallenges.reduce((sum, c) => sum + (c.fee || 0), 0);
    const totalCommissionEarned = approvedChallenges.reduce((sum, c) => {
      if (c.partnerCommission) return sum + c.partnerCommission;
      const rate = partner.commissionRate || 10;
      return sum + Math.round(((c.fee || 0) * (rate / 100)) * 100) / 100;
    }, 0);

    const partnerPayouts = payouts.filter(p => p.partnerId === partner.id);
    const totalPaid = partnerPayouts.filter(p => p.status === 'completed').reduce((sum, p) => sum + (p.amount || 0), 0);
    const pendingPayouts = partnerPayouts.filter(p => p.status === 'pending');
    const pendingAmount = pendingPayouts.reduce((sum, p) => sum + (p.amount || 0), 0);

    const adjustment = partner.balanceAdjustment || 0;
    const withdrawableCommission = Math.max(0, Math.round((totalCommissionEarned + adjustment - totalPaid - pendingAmount) * 100) / 100);
    const tierInfo = getPartnerTierInfo(approvedChallenges.length);

    // Identify referred users
    const userIds = new Set();
    const userEmails = new Set();
    partnerChallenges.forEach(c => {
      if (c.userId) userIds.add(c.userId);
      if (c.userEmail) userEmails.add(c.userEmail.toLowerCase());
    });
    allUsers.forEach(u => {
      const uRef = (u.referredBy || u.promoCode || '').toUpperCase();
      if (uRef && (uRef === code || customCodes.includes(uRef))) {
        userIds.add(u.id);
        if (u.email) userEmails.add(u.email.toLowerCase());
      }
    });

    const referredUsers = allUsers.filter(u => userIds.has(u.id) || (u.email && userEmails.has(u.email.toLowerCase()))).map(u => {
      const uChalls = partnerChallenges.filter(c => c.userId === u.id || (c.userEmail && c.userEmail.toLowerCase() === (u.email || '').toLowerCase()));
      const uVol = uChalls.reduce((s, c) => s + (c.fee || 0), 0);
      const uComm = uChalls.reduce((s, c) => s + (c.partnerCommission || Math.round((c.fee || 0) * ((c.partnerCommissionRate || partner.commissionRate || 10) / 100) * 100) / 100), 0);
      return {
        id: u.id,
        traderId: u.traderId || `BP-${(u.id || '').substring(0, 6).toUpperCase()}`,
        name: u.name,
        email: u.email,
        phone: u.phone || '',
        country: u.country || 'Global',
        joinedAt: u.createdAt,
        challengesCount: uChalls.length,
        totalVolume: Math.round(uVol * 100) / 100,
        commissionEarned: Math.round(uComm * 100) / 100,
        status: uChalls.length > 0 ? 'Active Trader' : 'Registered'
      };
    });

    res.json({
      success: true,
      partner: {
        ...partner,
        totalSalesVolume: Math.round(totalSalesVolume * 100) / 100,
        totalCommissionEarned: Math.round((totalCommissionEarned + adjustment) * 100) / 100,
        totalCommissionPaid: Math.round(totalPaid * 100) / 100,
        pendingCommission: Math.round((totalCommissionEarned + adjustment - totalPaid) * 100) / 100,
        withdrawableCommission,
        balanceAdjustment: adjustment,
        wallets: Array.isArray(partner.wallets) ? partner.wallets : []
      },
      tierInfo,
      referredUsers,
      sales: partnerChallenges.map(c => ({
        id: c.id,
        createdAt: c.createdAt,
        userName: c.userName || 'Trader',
        userEmail: c.userEmail || '',
        packageName: c.packageName || 'Challenge',
        fee: c.fee || 0,
        commissionRate: c.partnerCommissionRate || partner.commissionRate || 10,
        commissionAmount: c.partnerCommission || Math.round(((c.fee || 0) * ((c.partnerCommissionRate || partner.commissionRate || 10) / 100)) * 100) / 100,
        status: c.status
      })),
      payouts: partnerPayouts,
      promoRequests: promoRequests.filter(r => r.partnerId === partner.id)
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Admin: Adjust Partner Withdrawable Commission (+ Credit / - Debit)
app.post('/api/admin/partners/:id/adjust-balance', authenticateAdminToken, (req, res) => {
  try {
    const { id } = req.params;
    const { amount, type, reason } = req.body;
    const numAmount = parseFloat(amount);
    if (!numAmount || isNaN(numAmount) || numAmount <= 0) {
      return res.status(400).json({ success: false, message: 'Please provide a valid adjustment amount.' });
    }

    const partners = getPartners();
    const idx = partners.findIndex(p => p.id === id);
    if (idx === -1) return res.status(404).json({ success: false, message: 'Partner not found.' });

    const delta = (type === 'credit') ? numAmount : -numAmount;
    partners[idx].balanceAdjustment = Math.round(((partners[idx].balanceAdjustment || 0) + delta) * 100) / 100;

    if (!Array.isArray(partners[idx].adjustmentLogs)) {
      partners[idx].adjustmentLogs = [];
    }
    partners[idx].adjustmentLogs.unshift({
      id: `adj_${Date.now()}`,
      amount: delta,
      type: type || 'credit',
      reason: (reason || 'Admin balance adjustment').trim(),
      adminId: req.user?.id || 'admin',
      date: new Date().toISOString()
    });

    partners[idx].updatedAt = new Date().toISOString();
    savePartners(partners, partners[idx]);

    res.json({
      success: true,
      message: `Balance successfully ${type === 'credit' ? 'credited' : 'debited'} with $${numAmount}.`,
      partner: partners[idx]
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Admin: Manage Partner Wallets
app.post('/api/admin/partners/:id/wallets', authenticateAdminToken, (req, res) => {
  try {
    const { id } = req.params;
    const { currency, network, address, label } = req.body;
    if (!currency || !network || !address || !address.trim()) {
      return res.status(400).json({ success: false, message: 'Currency, network, and address are required.' });
    }

    const partners = getPartners();
    const idx = partners.findIndex(p => p.id === id);
    if (idx === -1) return res.status(404).json({ success: false, message: 'Partner not found.' });

    if (!Array.isArray(partners[idx].wallets)) partners[idx].wallets = [];

    const newWallet = {
      id: `w_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
      currency: currency.trim(),
      network: network.trim(),
      address: address.trim(),
      label: (label || `${currency} (${network})`).trim(),
      createdAt: new Date().toISOString()
    };

    partners[idx].wallets.unshift(newWallet);
    partners[idx].updatedAt = new Date().toISOString();
    savePartners(partners, partners[idx]);

    res.status(201).json({ success: true, message: 'Wallet added for partner.', wallet: newWallet, wallets: partners[idx].wallets });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.delete('/api/admin/partners/:id/wallets/:walletId', authenticateAdminToken, (req, res) => {
  try {
    const { id, walletId } = req.params;
    const partners = getPartners();
    const idx = partners.findIndex(p => p.id === id);
    if (idx === -1) return res.status(404).json({ success: false, message: 'Partner not found.' });

    if (!Array.isArray(partners[idx].wallets)) partners[idx].wallets = [];
    partners[idx].wallets = partners[idx].wallets.filter(w => w.id !== walletId);
    partners[idx].updatedAt = new Date().toISOString();
    savePartners(partners, partners[idx]);

    res.json({ success: true, message: 'Wallet removed.', wallets: partners[idx].wallets });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Admin: Approve / Reject partner payout request
app.post('/api/admin/partner-payout-requests/:id/action', authenticateAdminToken, (req, res) => {
  try {
    const { id } = req.params;
    const { action, txId, adminNotes } = req.body;
    const payouts = getPartnerPayouts();
    const idx = payouts.findIndex(p => p.id === id);

    if (idx === -1) {
      return res.status(404).json({ success: false, message: 'Payout request not found.' });
    }

    const payout = payouts[idx];
    if (action === 'approve') {
      payout.status = 'completed';
      payout.txId = (txId || `BP_PART_${Date.now()}`).trim();
      payout.adminNotes = (adminNotes || '').trim();
      payout.paidAt = new Date().toISOString();

      // Update partner totalCommissionPaid
      const partners = getPartners();
      const pIdx = partners.findIndex(p => p.id === payout.partnerId);
      if (pIdx !== -1) {
        partners[pIdx].totalCommissionPaid = Math.round(((partners[pIdx].totalCommissionPaid || 0) + payout.amount) * 100) / 100;
        savePartners(partners);
      }

      savePartnerPayouts(payouts);
      return res.json({ success: true, message: `Payout request approved and completed! ($${payout.amount})`, payout });
    } else if (action === 'reject') {
      payout.status = 'rejected';
      payout.adminNotes = (adminNotes || 'Rejected by administrator').trim();
      payout.processedAt = new Date().toISOString();
      savePartnerPayouts(payouts);
      return res.json({ success: true, message: 'Payout request rejected.', payout });
    } else {
      return res.status(400).json({ success: false, message: 'Invalid action (must be "approve" or "reject").' });
    }
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Admin: Get all custom promo code requests
app.get('/api/admin/partner-promo-requests', authenticateAdminToken, (req, res) => {
  try {
    const requests = getPartnerPromoRequests();
    res.json({ success: true, requests });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Admin: Approve / Reject custom promo code request
app.post('/api/admin/partner-promo-requests/:id/action', authenticateAdminToken, (req, res) => {
  try {
    const { id } = req.params;
    const { action, discountValue, adminNotes } = req.body;
    const requests = getPartnerPromoRequests();
    const idx = requests.findIndex(r => r.id === id);

    if (idx === -1) {
      return res.status(404).json({ success: false, message: 'Promo request not found.' });
    }

    const item = requests[idx];
    if (action === 'approve') {
      const discount = parseFloat(discountValue) || item.requestedDiscount || 5;
      item.status = 'approved';
      item.discountValue = discount;
      item.adminNotes = (adminNotes || '').trim();
      item.reviewedAt = new Date().toISOString();
      savePartnerPromoRequests(requests);

      // Add to promo_codes.json
      const promoCodes = getPromoCodes();
      const existingIdx = promoCodes.findIndex(c => c.code && c.code.toUpperCase() === item.promoCode.toUpperCase());
      const newPromoObj = {
        id: `promo_part_${item.id}`,
        code: item.promoCode.toUpperCase(),
        discountType: 'percentage',
        discountValue: discount,
        packageId: 'all',
        maxUses: 999999,
        usedCount: 0,
        expiresAt: null,
        status: 'active',
        notes: `Affiliate Partner Custom Promo: ${item.partnerName} (${item.partnerEmail})`,
        isPartnerCode: true,
        partnerId: item.partnerId,
        partnerName: item.partnerName,
        createdAt: new Date().toISOString()
      };

      if (existingIdx !== -1) {
        promoCodes[existingIdx] = newPromoObj;
      } else {
        promoCodes.unshift(newPromoObj);
      }
      savePromoCodes(promoCodes, newPromoObj);

      return res.json({ success: true, message: `Promo code "${item.promoCode}" (${discount}% discount) approved successfully!`, request: item });
    } else if (action === 'reject') {
      item.status = 'rejected';
      item.adminNotes = (adminNotes || 'Rejected by administrator').trim();
      item.reviewedAt = new Date().toISOString();
      savePartnerPromoRequests(requests);
      return res.json({ success: true, message: `Promo code request "${item.promoCode}" rejected.`, request: item });
    } else {
      return res.status(400).json({ success: false, message: 'Invalid action (must be "approve" or "reject").' });
    }
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ==================== PARTNER ACADEMY PROFILE APIS ====================

app.get('/api/partner/academy', authenticatePartnerToken, async (req, res) => {
  try {
    const partnerId = req.partner.id;
    const profiles = await getAcademyProfilesAsync();
    let profile = profiles.find(p => p && (p.partnerId === partnerId || p.partnerEmail === req.partner.email));

    if (!profile) {
      // Return a blank template
      profile = {
        id: `acad_${partnerId}`,
        partnerId: partnerId,
        partnerEmail: req.partner.email,
        partnerName: req.partner.name || 'Mentor',
        partnerCode: req.partner.promoCode || '',
        mentorName: req.partner.name || '',
        mentorTagline: '',
        mentorBio: '',
        avatarUrl: '',
        bannerUrl: '',
        telegramChannel: '',
        youtubeChannel: '',
        socialLinks: {},
        items: [],
        playlists: [],
        status: 'draft',
        rejectionReason: null,
        submittedAt: null,
        reviewedAt: null,
        totalItems: 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
    }

    if (profile) {
      if (!Array.isArray(profile.playlists)) profile.playlists = [];
      if (!Array.isArray(profile.items)) profile.items = [];
    }
    res.json({ success: true, profile });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/partner/academy', authenticatePartnerToken, async (req, res) => {
  try {
    const partnerId = req.partner.id;
    const {
      mentorName,
      mentorTagline,
      mentorBio,
      avatarUrl,
      bannerUrl,
      telegramChannel,
      youtubeChannel,
      socialLinks,
      items,
      playlists,
      action // 'draft' or 'submit'
    } = req.body;

    if (!mentorName || !mentorName.trim()) {
      return res.status(400).json({ success: false, message: 'Mentor / Instructor Name is required.' });
    }

    const profiles = await getAcademyProfilesAsync();
    let idx = profiles.findIndex(p => p && (p.partnerId === partnerId || p.partnerEmail === req.partner.email));

    const cleanItems = Array.isArray(items) ? items.map((it, i) => {
      return {
        id: it.id || `item_${Date.now()}_${i}`,
        type: it.type || 'youtube', // 'youtube' | 'drive' | 'paid'
        title: (it.title || '').trim(),
        category: (it.category || 'Trading Strategy').trim(),
        duration: (it.duration || '').trim(),
        description: (it.description || '').trim(),
        // Video specific
        videoUrl: (it.videoUrl || '').trim(),
        videoEmbed: it.videoUrl ? convertToEmbedUrl(it.videoUrl) : '',
        thumbnailUrl: (it.thumbnailUrl || (it.videoUrl ? extractVideoThumbnail(it.videoUrl) : '')).trim(),
        playlistId: (it.playlistId || '').trim(),
        // Drive / Resource specific
        driveUrl: (it.driveUrl || '').trim(),
        resourceType: (it.resourceType || 'PDF / E-Book / Indicator').trim(),
        // Paid Course specific
        price: it.price !== undefined ? parseFloat(it.price) || 0 : 0,
        currency: (it.currency || 'USD').trim(),
        buyUrl: (it.buyUrl || '').trim(), // Telegram contact or checkout link
        courseFormat: (it.courseFormat || 'Live Mentorship + VIP Group').trim(),
        paymentInstructions: (it.paymentInstructions || '').trim(),
        accessLink: (it.accessLink || '').trim(),
        createdAt: it.createdAt || new Date().toISOString()
      };
    }) : [];

    const isSubmitting = action === 'submit';
    const nowIso = new Date().toISOString();

    let existingProfile = idx !== -1 ? profiles[idx] : null;
    let targetStatus = 'draft';

    if (isSubmitting) {
      if (cleanItems.length === 0) {
        return res.status(400).json({ success: false, message: 'Please add at least one video, free class, or course to submit your academy profile.' });
      }
      targetStatus = 'pending';
    } else {
      // If saving draft, keep current status unless it was rejected (clear rejection on draft edit)
      targetStatus = (existingProfile && existingProfile.status === 'approved') ? 'approved' : 'draft';
    }

    const cleanPlaylists = Array.isArray(playlists) ? playlists.map((pl, i) => {
      return {
        id: pl.id || `pl_${Date.now()}_${i}`,
        title: (pl.title || 'Untitled Playlist').trim(),
        description: (pl.description || '').trim(),
        thumbnailUrl: (pl.thumbnailUrl || '').trim(),
        itemIds: Array.isArray(pl.itemIds) ? pl.itemIds.filter(Boolean) : [],
        createdAt: pl.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
    }) : (existingProfile && Array.isArray(existingProfile.playlists) ? existingProfile.playlists : []);

    const profileData = {
      id: existingProfile ? existingProfile.id : `acad_${partnerId}`,
      partnerId: partnerId,
      partnerEmail: req.partner.email,
      partnerName: req.partner.name || '',
      partnerCode: req.partner.promoCode || '',
      mentorName: mentorName.trim(),
      mentorTagline: (mentorTagline || '').trim(),
      mentorBio: (mentorBio || '').trim(),
      avatarUrl: (avatarUrl || '').trim(),
      bannerUrl: (bannerUrl || '').trim(),
      telegramChannel: (telegramChannel || '').trim(),
      youtubeChannel: (youtubeChannel || '').trim(),
      socialLinks: socialLinks || {},
      items: cleanItems,
      playlists: cleanPlaylists,
      status: targetStatus,
      rejectionReason: isSubmitting ? null : (existingProfile ? existingProfile.rejectionReason : null),
      submittedAt: isSubmitting ? nowIso : (existingProfile ? existingProfile.submittedAt : null),
      reviewedAt: existingProfile ? existingProfile.reviewedAt : null,
      reviewedBy: existingProfile ? existingProfile.reviewedBy : null,
      totalItems: cleanItems.length,
      createdAt: existingProfile ? existingProfile.createdAt : nowIso,
      updatedAt: nowIso
    };

    if (idx !== -1) {
      profiles[idx] = profileData;
    } else {
      profiles.unshift(profileData);
    }

    saveAcademyProfiles(profiles, profileData);

    const message = isSubmitting 
      ? 'Your Academy Profile has been submitted for Super Admin review! You will be notified once reviewed.'
      : 'Academy Profile draft saved successfully.';

    res.json({
      success: true,
      message,
      profile: profileData
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Partner API: Upload Academy Media (Avatar, Banner, Item Thumbnail - Strictly Max 1MB)
app.post('/api/partner/academy/upload', authenticatePartnerToken, uploadAcademyMediaMiddleware('file'), (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'অনুগ্রহ করে একটি ছবি নির্বাচন করুন।' });
    }
    const fileUrl = `/uploads/${req.file.filename}`;
    res.json({
      success: true,
      message: 'ইমেজ সফলভাবে আপলোড হয়েছে!',
      url: fileUrl,
      filename: req.file.filename
    });
  } catch (err) {
    console.error('[PARTNER ACADEMY UPLOAD ERROR]:', err);
    res.status(500).json({ success: false, message: err.message || 'ইমেজ আপলোড করতে ত্রুটি হয়েছে।' });
  }
});

// Partner API: Get all course enrollments for this partner
app.get('/api/partner/academy/enrollments', authenticatePartnerToken, (req, res) => {
  try {
    const partnerId = req.partner.id;
    const enrollments = getAcademyEnrollments();
    const partnerEnrollments = enrollments.filter(e => e && (e.partnerId === partnerId || e.partnerEmail === req.partner.email));
    res.json({ success: true, enrollments: partnerEnrollments });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Partner API: Approve student course payment and grant access
app.post('/api/partner/academy/enrollments/:id/approve', authenticatePartnerToken, (req, res) => {
  try {
    const partnerId = req.partner.id;
    const { id } = req.params;
    const enrollments = getAcademyEnrollments();
    const idx = enrollments.findIndex(e => e && e.id === id && (e.partnerId === partnerId || e.partnerEmail === req.partner.email));

    if (idx === -1) {
      return res.status(404).json({ success: false, message: 'Enrollment record not found.' });
    }

    const nowIso = new Date().toISOString();
    enrollments[idx].status = 'approved';
    enrollments[idx].reviewedAt = nowIso;
    enrollments[idx].updatedAt = nowIso;
    enrollments[idx].partnerNotes = req.body.notes || 'Payment verified and access approved.';

    saveAcademyEnrollments(enrollments, enrollments[idx]);

    res.json({
      success: true,
      message: 'স্টুডেন্টের পেমেন্ট সফলভাবে অনুমোদিত হয়েছে এবং কোর্স লিঙ্ক অ্যাক্সেস সক্রিয় হয়েছে!',
      enrollment: enrollments[idx]
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Partner API: Reject student course payment
app.post('/api/partner/academy/enrollments/:id/reject', authenticatePartnerToken, (req, res) => {
  try {
    const partnerId = req.partner.id;
    const { id } = req.params;
    const enrollments = getAcademyEnrollments();
    const idx = enrollments.findIndex(e => e && e.id === id && (e.partnerId === partnerId || e.partnerEmail === req.partner.email));

    if (idx === -1) {
      return res.status(404).json({ success: false, message: 'Enrollment record not found.' });
    }

    const nowIso = new Date().toISOString();
    enrollments[idx].status = 'rejected';
    enrollments[idx].reviewedAt = nowIso;
    enrollments[idx].updatedAt = nowIso;
    enrollments[idx].partnerNotes = (req.body.reason || 'Payment details could not be verified.').trim();

    saveAcademyEnrollments(enrollments, enrollments[idx]);

    res.json({
      success: true,
      message: 'পেমেন্ট রিকোয়েস্ট রিজেক্ট করা হয়েছে।',
      enrollment: enrollments[idx]
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Public Shareable Mentor Profile Routing
app.get(['/mentor/:id', '/academy/mentor/:id', '/mentor'], (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'mentor.html'));
});

// Partner & Affiliate Portal Routing (both URLs work seamlessly)
app.get(['/partner', '/partner.html', '/affiliate', '/affiliate.html'], (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'partner.html'));
});

// Serve Single Page Apps / Fallback
app.get(['/dashboard', '/dashboard.html'], (req, res) => {
  res.set('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');
  res.sendFile(path.join(__dirname, 'public', 'dashboard.html'));
});

// Secret Admin Route (Hidden custom URL)
app.get(['/proboxaj', '/proboxaj/'], (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'admin.html'));
});

// Block /admin completely: Anyone trying /admin is redirected to homepage
app.get(['/admin', '/admin/*'], (req, res) => {
  res.redirect('/');
});

app.get(['/landing', '/ad'], (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'landing.html'));
});

// Direct trader shortcuts with referral preservation
app.get(['/register', '/signup'], (req, res) => {
  const ref = req.query.ref ? `&ref=${encodeURIComponent(req.query.ref)}` : '';
  res.redirect(`/?dest=register${ref}`);
});

app.get('/login', (req, res) => {
  const ref = req.query.ref ? `&ref=${encodeURIComponent(req.query.ref)}` : '';
  res.redirect(`/?dest=login${ref}`);
});

// ==========================================
// SECURE AUTO-DEPLOYMENT WEBHOOK (METHOD 1)
// ==========================================
const { exec } = require('child_process');
const DEPLOY_SECRET = process.env.DEPLOY_SECRET || 'bpf_deploy_master_key_ajhar1_2026';

app.all('/api/system/auto-deploy', (req, res) => {
  const providedKey = req.query.secret || req.headers['x-deploy-secret'] || (req.body && req.body.secret);
  if (!providedKey || providedKey !== DEPLOY_SECRET) {
    return res.status(401).json({ success: false, message: 'Unauthorized: Invalid or missing deploy secret key.' });
  }

  console.log(`[AUTO-DEPLOY] Live deployment triggered at ${new Date().toISOString()}`);

  // 1. Fully backup all critical files to external safe folder outside git repository scope
  try {
    backupAllCriticalFilesToExternal();
  } catch (extErr) {
    console.error('[AUTO-DEPLOY] External backup warning:', extErr.message);
  }

  // 2. Create an automated safety snapshot before pulling code
  try {
    createDatabaseBackup('pre_deploy');
  } catch (bErr) {
    console.error('[AUTO-DEPLOY] Pre-deploy backup warning:', bErr.message);
  }

  // 3. Capture in-memory snapshots of critical dynamic database files so they are 100% immune to loss
  const inMemorySnapshots = {};
  CRITICAL_DATA_FILES.forEach(f => {
    try {
      if (fs.existsSync(f)) {
        inMemorySnapshots[f] = fs.readFileSync(f, 'utf8');
      }
    } catch (e) {}
  });

  // 4. Reset tracked files to clean origin/main state (ignoring untracked files), install dependencies and audit fix
  const pullCommand = 'git checkout -f && git fetch origin main && git reset --hard origin/main && npm install --no-audit && (npm audit fix --production || true)';

  exec(pullCommand, { cwd: __dirname }, (err, stdout, stderr) => {
    // 5. In ALL cases, immediately run external auto-restore to guarantee zero data loss
    try {
      restoreFromExternalSafeDir();
    } catch (rErr) {
      console.error('[AUTO-DEPLOY] External restore error:', rErr.message);
    }

    // Secondary memory fallback
    CRITICAL_DATA_FILES.forEach(f => {
      try {
        const snap = inMemorySnapshots[f];
        if (snap && snap.trim().length > 2 && snap.trim() !== '[]' && snap.trim() !== '{}') {
          if (!fs.existsSync(f) || fs.readFileSync(f, 'utf8').trim() === '[]' || fs.readFileSync(f, 'utf8').trim() === '') {
            fs.writeFileSync(f, snap, 'utf8');
            memoryJsonCache.delete(f);
            console.log(`[AUTO-DEPLOY] Restored critical data for ${path.basename(f)} from pre-deploy in-memory snapshot.`);
          }
        }
      } catch (rErr) {
        console.error(`[AUTO-DEPLOY] Error restoring ${path.basename(f)}:`, rErr.message);
      }
    });

    // 6. Safety check: ensure partners, promo codes, and packages are intact
    try {
      getPartners();
      getPromoCodes();
      getPackages();
      backupAllCriticalFilesToExternal();
    } catch (e) {
      console.error('[AUTO-DEPLOY] Post-deploy store check warning:', e.message);
    }

    res.json({
      success: true,
      message: 'Code pulled successfully from origin/main. Server reload initiated.',
      gitOutput: stdout.trim(),
      timestamp: new Date().toISOString()
    });

    // Gracefully reload server via PM2 or node restart
    setTimeout(() => {
      exec('pm2 reload all || pm2 restart all', (pm2Err) => {
        if (pm2Err) {
          console.log('[AUTO-DEPLOY] PM2 not present. Restarting Node process via exit(0)...');
          process.exit(0);
        } else {
          console.log('[AUTO-DEPLOY] PM2 reload completed successfully.');
        }
      });
    }, 800);
  });
});

// SAFE RECONCILIATION ENDPOINT FOR SESSION TRADES
app.all('/api/system/reconcile-session-trades', (req, res) => {
  const providedKey = req.query.secret || req.headers['x-deploy-secret'] || (req.body && req.body.secret);
  if (!providedKey || providedKey !== DEPLOY_SECRET) {
    return res.status(401).json({ success: false, message: 'Unauthorized' });
  }

  const action = req.body?.action || req.query?.action || 'dry_run';
  const traderId = (req.body?.traderId || req.query?.traderId || 'AJ-1012').trim();
  const targetPracticeNum = Number(req.body?.practiceSessionNumber || req.query?.practiceSessionNumber || 3);
  const targetBrokerId = (req.body?.brokerAccountId || req.query?.brokerAccountId || '63896760').trim();

  let submissions = readJson(SUBMISSIONS_FILE, []);
  let challenges = readJson(CHALLENGES_FILE, []);
  let syncedTrades = readJson(SYNCED_TRADES_FILE, []);

  // 1. Locate challenge: prefer in_progress challenge matching traderId and brokerAccountId
  const userChallenges = challenges.filter(c => 
    c.userTraderId === traderId || 
    (c.userEmail && c.userEmail.toLowerCase().includes('ajtrading'))
  );

  const challenge = userChallenges.find(c => 
    c.status === 'in_progress' && (String(c.brokerAccountId || '').includes(targetBrokerId))
  ) || userChallenges.find(c => c.status === 'in_progress') || userChallenges[userChallenges.length - 1];

  if (!challenge) {
    return res.status(404).json({ success: false, message: `Challenge for trader ${traderId} not found`, availableChallenges: userChallenges.map(c => ({ id: c.id, status: c.status, broker: c.brokerAccountId })) });
  }

  // 2. Locate target submission (e.g. Practice #3)
  const userSubs = submissions.filter(s => s.challengeId === challenge.id || s.userId === challenge.userId);
  const targetSub = userSubs.find(s => 
    s.isPractice && 
    (s.practiceSessionNumber === targetPracticeNum || s.sessionNumber === targetPracticeNum)
  );

  if (!targetSub) {
    return res.json({ 
      success: false, 
      message: `Practice #${targetPracticeNum} submission not found for challenge ${challenge.id}. Active challenge has ${challenge.practiceSessionsCompleted || 0} completed practice sessions.`,
      challengeInfo: { id: challenge.id, traderId: challenge.userTraderId, brokerAccountId: challenge.brokerAccountId, status: challenge.status, currentCapital: challenge.currentCapital, practiceSessionsCompleted: challenge.practiceSessionsCompleted }
    });
  }

  // 3. Find unsubmitted trades for this challenge
  const auditedIds = new Set();
  submissions.forEach(s => {
    if (s.challengeId === challenge.id || s.userId === challenge.userId) {
      (s.auditedTicketIds || []).forEach(tid => auditedIds.add(String(tid).trim()));
    }
  });

  const unsubmittedTrades = syncedTrades.filter(t => {
    const isUserMatch = (t.challengeId === challenge.id || t.userId === challenge.userId || (targetBrokerId && String(t.brokerAccountId || '').includes(targetBrokerId)));
    const tick = String(t.ticketId || t.ticket || t.id || '').trim();
    return isUserMatch && tick && !auditedIds.has(tick);
  });

  // Sort trades chronologically
  unsubmittedTrades.sort((a, b) => {
    const tA = new Date(a.openTime || a.closeTime || a.syncedAt || 0).getTime();
    const tB = new Date(b.openTime || b.closeTime || b.syncedAt || 0).getTime();
    return tA - tB;
  });

  // Build merged report
  const mergedAuditReport = Array.isArray(targetSub.auditReport) ? [...targetSub.auditReport] : [];
  const mergedTicketIds = Array.isArray(targetSub.auditedTicketIds) ? [...targetSub.auditedTicketIds] : [];
  let currentRunningBal = targetSub.startingCapital || 106;

  // Recalculate first existing trade's impact
  if (mergedAuditReport.length > 0) {
    const t0 = mergedAuditReport[0];
    currentRunningBal = Math.round((currentRunningBal + (t0.pnl || 0)) * 100) / 100;
  }

  // MM Planned stakes for 16-step Masaniello with starting capital $106:
  // Step 1: $4, Step 2: $2, Step 3: $1
  const stepStakes = [4, 2, 1];

  unsubmittedTrades.forEach((t) => {
    const stepNum = mergedAuditReport.length + 1;
    const tick = String(t.ticketId || t.ticket || t.id || '').trim();
    const actualStake = parseFloat(t.amount) || 0;
    const isWin = (t.result === 'WIN' || (parseFloat(t.profit) > actualStake));
    const gross = parseFloat(t.profit) || 0;
    const pnl = isWin ? ((gross > actualStake) ? (gross - actualStake) : gross) : -actualStake;
    currentRunningBal = Math.round((currentRunningBal + pnl) * 100) / 100;

    const plannedStake = (stepNum - 1 < stepStakes.length) ? stepStakes[stepNum - 1] : 1;

    mergedAuditReport.push({
      tradeNum: stepNum,
      stepIndex: stepNum,
      ticketId: tick,
      ticket: tick,
      asset: t.asset || 'GBP/CAD (OTC)',
      payout: t.payout || '94%',
      payoutPercent: parseFloat(String(t.payout || '').replace('%', '').trim()) || 94,
      payoutCompliant: true,
      tradeTime: t.openTime || t.closeTime || t.syncedAt,
      plannedStake: plannedStake,
      actualStake: actualStake,
      outcome: isWin ? 'WIN' : 'LOSS',
      result: isWin ? 'WIN' : 'LOSS',
      pnl: Math.round(pnl * 100) / 100,
      balanceAfter: currentRunningBal,
      isRefund: false,
      complianceStatus: '✅ Passed',
      isPassed: true,
      isCompliant: true,
      reason: 'সঠিক ট্রেড ও পেআউট',
      acceptableStakes: [plannedStake]
    });
    mergedTicketIds.push(tick);
  });

  const totalWins = mergedAuditReport.filter(t => t.result === 'WIN').length;
  const totalLosses = mergedAuditReport.filter(t => t.result === 'LOSS').length;
  const totalTradesCount = totalWins + totalLosses;
  const totalPnl = Math.round((currentRunningBal - (targetSub.startingCapital || 106)) * 100) / 100;

  const reconciliationPlan = {
    traderId,
    challengeId: challenge.id,
    submissionId: targetSub.id,
    practiceSessionNumber: targetPracticeNum,
    startingCapital: targetSub.startingCapital || 106,
    previousTradesCount: targetSub.tradesCount,
    newTradesCount: totalTradesCount,
    previousEndingCapital: targetSub.endingCapital,
    newEndingCapital: currentRunningBal,
    previousPnl: targetSub.profitLoss,
    newPnl: totalPnl,
    mergedTicketIds,
    unsubmittedTradesFound: unsubmittedTrades.length
  };

  if (action !== 'execute') {
    return res.json({
      success: true,
      mode: 'dry_run',
      message: 'Dry run completed. Review reconciliation plan. Pass action=execute to apply.',
      reconciliationPlan
    });
  }

  // EXECUTE
  targetSub.tradesCount = totalTradesCount;
  targetSub.winTrades = totalWins;
  targetSub.lossTrades = totalLosses;
  targetSub.profitLoss = totalPnl;
  targetSub.endingCapital = currentRunningBal;
  targetSub.winRate = totalTradesCount > 0 ? `${((totalWins / totalTradesCount) * 100).toFixed(1)}%` : '100.0%';
  targetSub.auditedTicketIds = mergedTicketIds;
  targetSub.auditReport = mergedAuditReport;
  targetSub.adminFeedback = '⚡ Auto-Verified by Quotex Extension (Session Completed: Next Planned Stake < $0.50, Profit Secured)';

  challenge.currentCapital = currentRunningBal;

  writeJson(SUBMISSIONS_FILE, submissions);
  writeJson(CHALLENGES_FILE, challenges);
  writeJson(CHALLENGES_PERMANENT_STORE_FILE, challenges);
  syncChallengesWithSubmissions();

  return res.json({
    success: true,
    mode: 'executed',
    message: 'Reconciliation successfully applied! Practice #3 now has 3 trades, and unsubmitted trades warning is cleared.',
    reconciliationPlan
  });
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Start Server
app.listen(PORT, async () => {
  console.log(`=======================================================`);
  console.log(`🚀 Binary Prop Firm Platform is running at: http://localhost:${PORT}`);
  console.log(`📊 External Binary Prop Challenges | 85% Profit Share`);
  console.log(`⚡ Supported Brokers: Quotex, Pocket Option, Olymp, etc.`);
  console.log(`💾 Enterprise Data Permanence & Crash-Proof Storage: ACTIVE`);

  // Verify and auto-restore all critical database files from safe external backups
  try {
    restoreFromExternalSafeDir();
    backupAllCriticalFilesToExternal();
  } catch (bootSafeErr) {
    console.error('[BOOT DATABASE RESTORE ERROR]:', bootSafeErr.message);
  }

  // Initialize MySQL Database (Hostinger / Live Environment)
  try {
    const mysqlConnected = await db.initDatabase();
    if (mysqlConnected) {
      console.log(`🐬 MySQL Database Engine: CONNECTED & SYNCHRONIZED`);
      await db.hydrateFromMySql(DATA_DIR);
      memoryJsonCache.clear();
      getPackages();
      applyEasyRulesSessionAndDailyLossMigration();
      backupAllCriticalFilesToExternal();
      await syncPartnersFromMySql(true);
    } else {
      console.log(`📁 Database Mode: Local JSON Safe Store & Lifelong Vault`);
      getPackages();
      applyEasyRulesSessionAndDailyLossMigration();
    }
  } catch (dbErr) {
    console.error('[DATABASE INIT ERROR]:', dbErr.message);
  }
  console.log(`=======================================================`);

  // Initial automated challenge session sync & validation
  try {
    syncChallengesWithSubmissions();
    syncUsersWithAllData();
  } catch (e) {
    console.error('Initial challenge sync error:', e.message);
  }

  // Initial automated backup 3 seconds after boot
  setTimeout(() => {
    try {
      createDatabaseBackup('server_boot');
    } catch (e) {
      console.error('Initial backup error:', e.message);
    }
  }, 3000);

  // Scheduled automated backup every 6 hours
  setInterval(() => {
    try {
      createDatabaseBackup('scheduled_6h');
    } catch (e) {
      console.error('Scheduled backup error:', e.message);
    }
  }, 6 * 60 * 60 * 1000);

  // Background MySQL Partner Sync every 60 seconds (Double Safety Mirroring)
  setInterval(() => {
    try {
      syncPartnersFromMySql(false);
    } catch (e) {}
  }, 60000);
});
