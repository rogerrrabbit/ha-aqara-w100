const STORAGE_KEY = 'ha_funky_town_settings_v1';

export function loadBrowserSettings() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function saveBrowserSettings(cfg) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // ignore storage errors
  }
}

export class SettingsModal {
  constructor(root, { onApply, onTestConnection }) {
    this.root = root;
    this.onApply = onApply;
    this.onTestConnection = onTestConnection;
    this._render();
  }

  _render() {
    this.root.innerHTML = `
      <div class="modal-backdrop hidden" id="settings-backdrop" role="dialog" aria-modal="true" aria-labelledby="settings-title">
        <div class="modal-card">
          <div class="inspector-header">
            <div>
              <h2 id="settings-title">Connexion Home Assistant</h2>
              <div class="inspector-sub" id="settings-server-info">Mode Démo ou instance Home Assistant directe</div>
            </div>
            <button type="button" class="icon-close" id="btn-close-settings" aria-label="Fermer les réglages">✕</button>
          </div>
          <form id="settings-form" class="modal-form">
            <div class="form-row">
              <label for="cfg-mode">Source des données</label>
              <select id="cfg-mode">
                <option value="demo">Mode Démo (simulateur La Domaniale)</option>
                <option value="live">Home Assistant Live</option>
              </select>
            </div>
            <div class="form-row">
              <label for="cfg-url">URL Home Assistant (laisser vide sur ha.ladomaniale.ovh ou si config.toml serveur)</label>
              <input id="cfg-url" type="url" placeholder="https://ha.ladomaniale.ovh" />
            </div>
            <div class="form-row">
              <label for="cfg-token">Jeton d'accès longue durée</label>
              <input id="cfg-token" type="password" placeholder="eyJ... (laisser vide si config.toml serveur)" />
            </div>
            <div class="form-grid-2">
              <div class="form-row">
                <label for="cfg-billing">Jour renouvellement contrat</label>
                <input id="cfg-billing" type="number" min="1" max="28" value="10" />
              </div>
              <div class="form-row">
                <label for="cfg-price">Prix kWh TTC (€)</label>
                <input id="cfg-price" type="number" step="0.001" placeholder="0.25" />
              </div>
            </div>
            <div class="form-grid-2">
              <div class="form-row">
                <label for="cfg-poll">Rafraîchissement (s)</label>
                <input id="cfg-poll" type="number" min="2" max="120" value="5" />
              </div>
              <div class="form-row">
                <label for="cfg-admin">Comptes admin ignorés</label>
                <input id="cfg-admin" type="text" placeholder="admin_ha" />
              </div>
            </div>
            <div id="settings-test-result" class="test-status"></div>
            <div class="modal-actions">
              <button type="button" class="hud-btn" id="btn-test-ha">Tester la connexion</button>
              <button type="submit" class="hud-btn primary" id="btn-save-settings">Appliquer</button>
            </div>
          </form>
        </div>
      </div>
    `;

    this.backdrop = this.root.querySelector('#settings-backdrop');
    this.serverInfo = this.root.querySelector('#settings-server-info');
    this.form = this.root.querySelector('#settings-form');
    this.modeEl = this.root.querySelector('#cfg-mode');
    this.urlEl = this.root.querySelector('#cfg-url');
    this.tokenEl = this.root.querySelector('#cfg-token');
    this.billingEl = this.root.querySelector('#cfg-billing');
    this.priceEl = this.root.querySelector('#cfg-price');
    this.pollEl = this.root.querySelector('#cfg-poll');
    this.adminEl = this.root.querySelector('#cfg-admin');
    this.testResult = this.root.querySelector('#settings-test-result');

    this.root.querySelector('#btn-close-settings').addEventListener('click', () => this.close());
    this.backdrop.addEventListener('click', (e) => {
      if (e.target === this.backdrop) this.close();
    });

    this.root.querySelector('#btn-test-ha').addEventListener('click', async () => {
      this.testResult.textContent = 'Test en cours…';
      this.testResult.className = 'test-status';
      const draft = this._collect();
      try {
        const count = await this.onTestConnection(draft);
        this.testResult.textContent = `✓ Connexion réussie (${count} entités trouvées)`;
        this.testResult.className = 'test-status ok';
      } catch (err) {
        this.testResult.textContent = `✗ ${err.message}`;
        this.testResult.className = 'test-status err';
      }
    });

    this.form.addEventListener('submit', (e) => {
      e.preventDefault();
      const draft = this._collect();
      saveBrowserSettings(draft);
      this.close();
      this.onApply(draft);
    });
  }

  _collect() {
    const priceRaw = this.priceEl.value.trim();
    const adminRaw = this.adminEl.value.trim();
    return {
      mode: this.modeEl.value,
      url: this.urlEl.value.trim(),
      token: this.tokenEl.value.trim(),
      billingDay: Math.min(28, Math.max(1, Number(this.billingEl.value) || 1)),
      priceKwh: priceRaw !== '' && Number.isFinite(Number(priceRaw)) ? Number(priceRaw) : null,
      pollSecs: Math.max(2, Number(this.pollEl.value) || 5),
      adminPersons: adminRaw
        ? adminRaw.split(',').map((s) => s.trim()).filter(Boolean)
        : [],
    };
  }

  open(currentCfg, serverCfg) {
    this.modeEl.value = currentCfg.mode || 'demo';
    this.urlEl.value = currentCfg.url || '';
    this.tokenEl.value = currentCfg.token || '';
    this.billingEl.value = String(currentCfg.billingDay ?? 10);
    this.priceEl.value = currentCfg.priceKwh !== null && currentCfg.priceKwh !== undefined ? String(currentCfg.priceKwh) : '';
    this.pollEl.value = String(currentCfg.pollSecs ?? 5);
    this.adminEl.value = (currentCfg.adminPersons || []).join(', ');
    this.testResult.textContent = '';
    this.testResult.className = 'test-status';

    if (serverCfg?.proxy && serverCfg?.configured) {
      this.serverInfo.textContent = `Config serveur détectée (${serverCfg.loadedFrom || 'config.toml'}) → ${serverCfg.url}`;
    } else if (serverCfg?.proxy) {
      this.serverInfo.textContent = 'Proxy local actif — saisissez URL/jeton ou utilisez le mode Démo.';
    } else {
      this.serverInfo.textContent =
        'Hébergement statique (connexion directe navigateur → Home Assistant ; même origine sans CORS sur ha.ladomaniale.ovh)';
    }

    this.backdrop.classList.remove('hidden');
  }

  close() {
    this.backdrop.classList.add('hidden');
  }
}
