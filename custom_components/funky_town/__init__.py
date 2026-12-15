"""La Domaniale — Funky Town native Home Assistant integration.

Registers:
- Static frontend bundle at `/funky_town_static/funky-town-panel.js`
- Full-screen sidebar panel (`panel_custom` -> `<funky-town-panel>`)
- Automatic Lovelace card resource (`custom:funky-town-card`) via `add_extra_js_url`
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

from homeassistant.components import frontend, panel_custom
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant

from .const import (
    CONF_ADMIN_PERSONS,
    CONF_BILLING_DAY,
    CONF_HISTORY_SECS,
    CONF_PRICE_KWH,
    CONF_REQUIRE_ADMIN,
    CONF_SIDEBAR_ICON,
    CONF_SIDEBAR_TITLE,
    DEFAULT_ADMIN_PERSONS,
    DEFAULT_BILLING_DAY,
    DEFAULT_HISTORY_SECS,
    DEFAULT_PRICE_KWH,
    DEFAULT_REQUIRE_ADMIN,
    DEFAULT_SIDEBAR_ICON,
    DEFAULT_SIDEBAR_TITLE,
    DOMAIN,
    MODULE_FILENAME,
    PANEL_URL_PATH,
    STATIC_URL_PATH,
    VERSION,
    WEBCOMPONENT_NAME,
)


def parse_admin_persons(raw: Any) -> list[str]:
    """Normalize admin_persons from a comma-separated string or iterable."""
    if isinstance(raw, str):
        return [item.strip() for item in raw.split(",") if item.strip()]
    if isinstance(raw, (list, tuple, set)):
        return [str(item).strip() for item in raw if str(item).strip()]
    return []


def parse_price_kwh(raw: Any) -> float | None:
    """Return positive kWh price or None when disabled (0 / empty)."""
    if raw is None or raw == "":
        return None
    try:
        val = float(raw)
    except (TypeError, ValueError):
        return None
    return val if val > 0 else None


async def _async_register_static_assets(hass: HomeAssistant, module_url: str) -> None:
    """Register the static JS directory and extra Lovelace JS URL once per HA boot."""
    domain_data = hass.data.setdefault(DOMAIN, {})
    if not domain_data.get("static_registered"):
        www_dir = Path(__file__).parent / "www"
        if hasattr(hass.http, "async_register_static_paths"):
            from homeassistant.components.http import StaticPathConfig

            await hass.http.async_register_static_paths(
                [StaticPathConfig(STATIC_URL_PATH, str(www_dir), cache_headers=False)]
            )
        else:
            hass.http.register_static_path(STATIC_URL_PATH, str(www_dir), cache_headers=False)
        domain_data["static_registered"] = True

    if not domain_data.get("extra_js_registered") and hasattr(frontend, "add_extra_js_url"):
        frontend.add_extra_js_url(hass, module_url)
        domain_data["extra_js_registered"] = True


async def async_setup(hass: HomeAssistant, config: dict[str, Any]) -> bool:
    """Set up the Funky Town integration domain."""
    hass.data.setdefault(DOMAIN, {})
    return True


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Set up La Domaniale — Funky Town from a config entry."""
    merged = {**entry.data, **entry.options}
    module_url = f"{STATIC_URL_PATH}/{MODULE_FILENAME}?v={VERSION}"

    await _async_register_static_assets(hass, module_url)

    panel_config = {
        CONF_BILLING_DAY: int(merged.get(CONF_BILLING_DAY, DEFAULT_BILLING_DAY)),
        CONF_PRICE_KWH: parse_price_kwh(merged.get(CONF_PRICE_KWH, DEFAULT_PRICE_KWH)),
        CONF_ADMIN_PERSONS: parse_admin_persons(
            merged.get(CONF_ADMIN_PERSONS, DEFAULT_ADMIN_PERSONS)
        ),
        CONF_HISTORY_SECS: int(merged.get(CONF_HISTORY_SECS, DEFAULT_HISTORY_SECS)),
    }

    await panel_custom.async_register_panel(
        hass,
        frontend_url_path=PANEL_URL_PATH,
        webcomponent_name=WEBCOMPONENT_NAME,
        sidebar_title=str(merged.get(CONF_SIDEBAR_TITLE, DEFAULT_SIDEBAR_TITLE)),
        sidebar_icon=str(merged.get(CONF_SIDEBAR_ICON, DEFAULT_SIDEBAR_ICON)),
        module_url=module_url,
        config=panel_config,
        require_admin=bool(merged.get(CONF_REQUIRE_ADMIN, DEFAULT_REQUIRE_ADMIN)),
        embed_iframe=False,
    )

    entry.async_on_unload(entry.add_update_listener(_async_update_listener))
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Unload the Funky Town sidebar panel."""
    if hasattr(frontend, "async_remove_panel"):
        frontend.async_remove_panel(hass, PANEL_URL_PATH)
    return True


async def _async_update_listener(hass: HomeAssistant, entry: ConfigEntry) -> None:
    """Reload the panel when integration options are updated."""
    await hass.config_entries.async_reload(entry.entry_id)
