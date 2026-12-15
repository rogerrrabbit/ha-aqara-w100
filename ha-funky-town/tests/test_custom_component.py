"""Unit tests for custom_components/funky_town without requiring a full HA runtime."""

from __future__ import annotations

import asyncio
import json
import sys
import types
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
COMP_DIR = REPO_ROOT / "custom_components" / "funky_town"


def install_fake_homeassistant() -> dict:
    """Install lightweight stub modules for homeassistant + voluptuous."""
    calls: dict = {
        "static_paths": [],
        "extra_js": [],
        "panels_registered": [],
        "panels_removed": [],
        "reloads": [],
    }

    # Stub voluptuous if not installed in this VM
    if "voluptuous" not in sys.modules:
        vol = types.ModuleType("voluptuous")

        class _Marker:
            def __init__(self, key, default=None):
                self.key = key
                self.default = default

        vol.Required = lambda key, default=None: _Marker(key, default)
        vol.Optional = lambda key, default=None: _Marker(key, default)
        vol.Schema = lambda mapping: mapping
        vol.All = lambda *validators: validators
        vol.Coerce = lambda fn: fn
        vol.Range = lambda **kwargs: kwargs
        sys.modules["voluptuous"] = vol

    ha = types.ModuleType("homeassistant")
    ha_components = types.ModuleType("homeassistant.components")
    ha_frontend = types.ModuleType("homeassistant.components.frontend")
    ha_http = types.ModuleType("homeassistant.components.http")
    ha_panel_custom = types.ModuleType("homeassistant.components.panel_custom")
    ha_config_entries = types.ModuleType("homeassistant.config_entries")
    ha_core = types.ModuleType("homeassistant.core")

    class StaticPathConfig:
        def __init__(self, url_path: str, path: str, cache_headers: bool = True):
            self.url_path = url_path
            self.path = path
            self.cache_headers = cache_headers

    ha_http.StaticPathConfig = StaticPathConfig

    def add_extra_js_url(hass, url):
        calls["extra_js"].append(url)

    def async_remove_panel(hass, url_path):
        calls["panels_removed"].append(url_path)

    ha_frontend.add_extra_js_url = add_extra_js_url
    ha_frontend.async_remove_panel = async_remove_panel

    async def async_register_panel(hass, **kwargs):
        calls["panels_registered"].append(kwargs)

    ha_panel_custom.async_register_panel = async_register_panel

    class ConfigEntry:
        def __init__(self, entry_id="entry-1", data=None, options=None):
            self.entry_id = entry_id
            self.data = data or {}
            self.options = options or {}
            self.unload_callbacks = []
            self.update_listeners = []

        def add_update_listener(self, fn):
            self.update_listeners.append(fn)
            return lambda: None

        def async_on_unload(self, cb):
            self.unload_callbacks.append(cb)

    class AbortFlow(Exception):
        def __init__(self, reason: str):
            super().__init__(reason)
            self.reason = reason

    class ConfigFlow:
        _configured_ids: set[str] = set()

        def __init_subclass__(cls, domain=None, **kwargs):
            super().__init_subclass__(**kwargs)
            cls.domain = domain

        async def async_set_unique_id(self, uid):
            self._uid = uid

        def _abort_if_unique_id_configured(self):
            if getattr(self, "_uid", None) in self._configured_ids:
                raise AbortFlow("already_configured")

        def async_create_entry(self, title, data):
            if getattr(self, "_uid", None):
                self._configured_ids.add(self._uid)
            return {"type": "create_entry", "title": title, "data": data}

        def async_show_form(self, step_id, data_schema):
            return {"type": "form", "step_id": step_id, "data_schema": data_schema}

    class OptionsFlow:
        def async_create_entry(self, title, data):
            return {"type": "create_entry", "title": title, "data": data}

        def async_show_form(self, step_id, data_schema):
            return {"type": "form", "step_id": step_id, "data_schema": data_schema}

    ha_config_entries.ConfigEntry = ConfigEntry
    ha_config_entries.ConfigFlow = ConfigFlow
    ha_config_entries.OptionsFlow = OptionsFlow
    ha_config_entries.AbortFlow = AbortFlow

    class HomeAssistant:
        def __init__(self):
            self.data = {}
            self.http = types.SimpleNamespace(
                async_register_static_paths=self._reg_static
            )
            self.config_entries = types.SimpleNamespace(async_reload=self._reload)

        async def _reg_static(self, configs):
            calls["static_paths"].extend(configs)

        async def _reload(self, entry_id):
            calls["reloads"].append(entry_id)

    ha_core.HomeAssistant = HomeAssistant
    ha_core.callback = lambda fn: fn

    ha_components.frontend = ha_frontend
    ha_components.http = ha_http
    ha_components.panel_custom = ha_panel_custom

    sys.modules["homeassistant"] = ha
    sys.modules["homeassistant.components"] = ha_components
    sys.modules["homeassistant.components.frontend"] = ha_frontend
    sys.modules["homeassistant.components.http"] = ha_http
    sys.modules["homeassistant.components.panel_custom"] = ha_panel_custom
    sys.modules["homeassistant.config_entries"] = ha_config_entries
    sys.modules["homeassistant.core"] = ha_core

    if str(REPO_ROOT) not in sys.path:
        sys.path.insert(0, str(REPO_ROOT))

    return calls


class FunkyTownCustomComponentTests(unittest.TestCase):
    def test_json_manifests_and_bundle_exist(self):
        for rel in [
            REPO_ROOT / "hacs.json",
            COMP_DIR / "manifest.json",
            COMP_DIR / "strings.json",
            COMP_DIR / "translations" / "fr.json",
            COMP_DIR / "translations" / "en.json",
        ]:
            data = json.loads(rel.read_text(encoding="utf-8"))
            self.assertIsInstance(data, dict, str(rel))

        manifest = json.loads((COMP_DIR / "manifest.json").read_text(encoding="utf-8"))
        self.assertEqual(manifest["domain"], "funky_town")
        self.assertTrue(manifest["config_flow"])
        self.assertIn("panel_custom", manifest["dependencies"])

        bundle = COMP_DIR / "www" / "funky-town-panel.js"
        self.assertTrue(bundle.exists(), "Compiled HA bundle must exist")
        self.assertGreater(bundle.stat().st_size, 50_000)

    def test_setup_unload_and_config_flow(self):
        calls = install_fake_homeassistant()
        from homeassistant.config_entries import AbortFlow, ConfigEntry, ConfigFlow
        from homeassistant.core import HomeAssistant
        from custom_components.funky_town import (
            async_setup_entry,
            async_unload_entry,
            parse_admin_persons,
            parse_price_kwh,
        )
        from custom_components.funky_town.config_flow import FunkyTownConfigFlow

        ConfigFlow._configured_ids.clear()

        self.assertEqual(parse_admin_persons("admin_ha, bot , "), ["admin_ha", "bot"])
        self.assertEqual(parse_price_kwh(0.25), 0.25)
        self.assertIsNone(parse_price_kwh(0))
        self.assertIsNone(parse_price_kwh(""))

        # Config flow: initial form -> create -> duplicate aborts
        flow = FunkyTownConfigFlow()
        form = asyncio.run(flow.async_step_user(None))
        self.assertEqual(form["type"], "form")

        created = asyncio.run(
            flow.async_step_user(
                {
                    "sidebar_title": "La Domaniale 3D",
                    "sidebar_icon": "mdi:home-lightning-bolt",
                    "billing_day": 10,
                    "price_kwh": 0.25,
                    "admin_persons": "admin_ha",
                    "history_secs": 600,
                    "require_admin": False,
                }
            )
        )
        self.assertEqual(created["type"], "create_entry")
        self.assertEqual(created["title"], "La Domaniale 3D")

        flow_dup = FunkyTownConfigFlow()
        with self.assertRaises(AbortFlow):
            asyncio.run(flow_dup.async_step_user(None))

        # Setup entry -> registers static dir, extra JS URL, and sidebar panel
        hass = HomeAssistant()
        entry = ConfigEntry(data=created["data"])
        ok = asyncio.run(async_setup_entry(hass, entry))
        self.assertTrue(ok)
        self.assertEqual(len(calls["static_paths"]), 1)
        self.assertEqual(calls["static_paths"][0].url_path, "/funky_town_static")
        self.assertEqual(len(calls["extra_js"]), 1)
        self.assertIn("funky-town-panel.js", calls["extra_js"][0])
        self.assertEqual(len(calls["panels_registered"]), 1)
        panel = calls["panels_registered"][0]
        self.assertEqual(panel["frontend_url_path"], "funky-town")
        self.assertEqual(panel["webcomponent_name"], "funky-town-panel")
        self.assertEqual(panel["sidebar_title"], "La Domaniale 3D")
        self.assertEqual(panel["config"]["billing_day"], 10)
        self.assertEqual(panel["config"]["price_kwh"], 0.25)
        self.assertEqual(panel["config"]["admin_persons"], ["admin_ha"])

        # Options flow reads existing data cleanly
        opt_flow = FunkyTownConfigFlow.async_get_options_flow(entry)
        opt_form = asyncio.run(opt_flow.async_step_init(None))
        self.assertEqual(opt_form["type"], "form")

        # Unload removes panel
        unloaded = asyncio.run(async_unload_entry(hass, entry))
        self.assertTrue(unloaded)
        self.assertEqual(calls["panels_removed"], ["funky-town"])


if __name__ == "__main__":
    unittest.main()
