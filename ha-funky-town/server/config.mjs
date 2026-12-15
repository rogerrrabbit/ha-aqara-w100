import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_ROOT = path.resolve(__dirname, '..');

function stripInlineComment(line) {
  let inSingle = false;
  let inDouble = false;
  let escaped = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (inDouble && ch === '\\') {
      escaped = true;
      continue;
    }
    if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
      continue;
    }
    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
      continue;
    }
    if (ch === '#' && !inSingle && !inDouble) {
      return line.slice(0, i);
    }
  }
  return line;
}

function parseTomlValue(rawValue) {
  const v = rawValue.trim();
  if (!v) return '';
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
    const inner = v.slice(1, -1);
    if (v.startsWith('"')) {
      return inner
        .replace(/\\"/g, '"')
        .replace(/\\\\/g, '\\')
        .replace(/\\n/g, '\n')
        .replace(/\\t/g, '\t');
    }
    return inner;
  }
  if (v === 'true') return true;
  if (v === 'false') return false;
  if (v.startsWith('[') && v.endsWith(']')) {
    const inner = v.slice(1, -1).trim();
    if (!inner) return [];
    const items = [];
    let cur = '';
    let inSingle = false;
    let inDouble = false;
    let escaped = false;
    for (let i = 0; i < inner.length; i++) {
      const ch = inner[i];
      if (escaped) {
        cur += ch;
        escaped = false;
        continue;
      }
      if (inDouble && ch === '\\') {
        cur += ch;
        escaped = true;
        continue;
      }
      if (ch === '"' && !inSingle) inDouble = !inDouble;
      else if (ch === "'" && !inDouble) inSingle = !inSingle;
      if (ch === ',' && !inSingle && !inDouble) {
        if (cur.trim()) items.push(parseTomlValue(cur));
        cur = '';
      } else {
        cur += ch;
      }
    }
    if (cur.trim()) items.push(parseTomlValue(cur));
    return items;
  }
  if (/^[+-]?\d+(\.\d+)?$/.test(v)) {
    return Number(v);
  }
  return v;
}

/**
 * Minimal dependency-free TOML parser supporting keys, strings, numbers,
 * booleans, arrays of strings, and # comments.
 */
export function parseToml(raw) {
  const result = {};
  const lines = raw.split(/\r?\n/);
  let pendingKey = null;
  let pendingValue = '';

  for (const rawLine of lines) {
    const cleaned = stripInlineComment(rawLine).trim();
    if (!cleaned) continue;

    if (pendingKey !== null) {
      pendingValue += ' ' + cleaned;
      if (cleaned.includes(']')) {
        result[pendingKey] = parseTomlValue(pendingValue);
        pendingKey = null;
        pendingValue = '';
      }
      continue;
    }

    const eqIdx = cleaned.indexOf('=');
    if (eqIdx === -1) continue;
    const key = cleaned.slice(0, eqIdx).trim();
    const val = cleaned.slice(eqIdx + 1).trim();
    if (!key) continue;

    if (val.startsWith('[') && !val.endsWith(']')) {
      pendingKey = key;
      pendingValue = val;
      continue;
    }

    result[key] = parseTomlValue(val);
  }

  return result;
}

export function loadServerConfig({ appRoot = APP_ROOT, env = process.env } = {}) {
  const candidates = [
    path.join(appRoot, 'config.toml'),
    path.resolve(appRoot, '..', 'ha-tui', 'config.toml'),
    path.join(os.homedir(), '.config', 'ha-tui', 'config.toml'),
  ];

  let loadedFrom = null;
  let parsed = {};
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      try {
        const content = fs.readFileSync(candidate, 'utf8');
        parsed = parseToml(content);
        loadedFrom = candidate;
        break;
      } catch {
        // Ignore unreadable candidate and continue fallback chain
      }
    }
  }

  const url = String(env.HA_URL || parsed.url || '').trim().replace(/\/+$/, '');
  const token = String(env.HA_TOKEN || parsed.token || '').trim();
  const adminPersons = Array.isArray(parsed.admin_persons)
    ? parsed.admin_persons.map((x) => String(x))
    : [];

  const pollSecs = Number.isFinite(Number(parsed.poll_secs)) && Number(parsed.poll_secs) > 0
    ? Number(parsed.poll_secs)
    : 5;
  const historySecs = Number.isFinite(Number(parsed.history_secs)) && Number(parsed.history_secs) > 0
    ? Number(parsed.history_secs)
    : 600;
  const billingDay = Number.isFinite(Number(parsed.billing_day))
    ? Math.min(28, Math.max(1, Math.round(Number(parsed.billing_day))))
    : 1;
  const priceKwh = parsed.price_kwh !== undefined && parsed.price_kwh !== '' && Number.isFinite(Number(parsed.price_kwh))
    ? Number(parsed.price_kwh)
    : null;

  return {
    url,
    token,
    configured: Boolean(url && token),
    loadedFrom,
    admin_persons: adminPersons,
    poll_secs: pollSecs,
    history_secs: historySecs,
    billing_day: billingDay,
    price_kwh: priceKwh,
  };
}

export function publicServerConfig(cfg) {
  return {
    configured: Boolean(cfg.url && cfg.token),
    url: cfg.url || '',
    loadedFrom: cfg.loadedFrom ? path.basename(path.dirname(cfg.loadedFrom)) + '/' + path.basename(cfg.loadedFrom) : null,
    admin_persons: cfg.admin_persons || [],
    poll_secs: cfg.poll_secs ?? 5,
    history_secs: cfg.history_secs ?? 600,
    billing_day: cfg.billing_day ?? 1,
    price_kwh: cfg.price_kwh ?? null,
  };
}
