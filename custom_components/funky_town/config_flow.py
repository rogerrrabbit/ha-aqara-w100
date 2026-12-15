"""Config flow and options flow for La Domaniale — Funky Town."""

from __future__ import annotations

from typing import Any

import voluptuous as vol

from homeassistant import config_entries
from homeassistant.core import callback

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
)


def _build_schema(defaults: dict[str, Any]) -> vol.Schema:
    return vol.Schema(
        {
            vol.Required(
                CONF_SIDEBAR_TITLE,
                default=str(defaults.get(CONF_SIDEBAR_TITLE, DEFAULT_SIDEBAR_TITLE)),
            ): str,
            vol.Required(
                CONF_SIDEBAR_ICON,
                default=str(defaults.get(CONF_SIDEBAR_ICON, DEFAULT_SIDEBAR_ICON)),
            ): str,
            vol.Required(
                CONF_BILLING_DAY,
                default=int(defaults.get(CONF_BILLING_DAY, DEFAULT_BILLING_DAY)),
            ): vol.All(vol.Coerce(int), vol.Range(min=1, max=28)),
            vol.Optional(
                CONF_PRICE_KWH,
                default=float(
                    defaults.get(CONF_PRICE_KWH)
                    if defaults.get(CONF_PRICE_KWH) is not None
                    else DEFAULT_PRICE_KWH
                ),
            ): vol.All(vol.Coerce(float), vol.Range(min=0.0, max=5.0)),
            vol.Optional(
                CONF_ADMIN_PERSONS,
                default=str(defaults.get(CONF_ADMIN_PERSONS, DEFAULT_ADMIN_PERSONS)),
            ): str,
            vol.Optional(
                CONF_HISTORY_SECS,
                default=int(defaults.get(CONF_HISTORY_SECS, DEFAULT_HISTORY_SECS)),
            ): vol.All(vol.Coerce(int), vol.Range(min=60, max=3600)),
            vol.Optional(
                CONF_REQUIRE_ADMIN,
                default=bool(defaults.get(CONF_REQUIRE_ADMIN, DEFAULT_REQUIRE_ADMIN)),
            ): bool,
        }
    )


class FunkyTownConfigFlow(config_entries.ConfigFlow, domain=DOMAIN):
    """Handle the initial UI configuration flow for Funky Town."""

    VERSION = 1

    async def async_step_user(self, user_input: dict[str, Any] | None = None):
        """Handle the user step."""
        await self.async_set_unique_id(DOMAIN)
        self._abort_if_unique_id_configured()

        if user_input is not None:
            return self.async_create_entry(
                title=user_input.get(CONF_SIDEBAR_TITLE, DEFAULT_SIDEBAR_TITLE),
                data=user_input,
            )

        return self.async_show_form(
            step_id="user",
            data_schema=_build_schema({}),
        )

    @staticmethod
    @callback
    def async_get_options_flow(config_entry: config_entries.ConfigEntry):
        """Return the options flow handler."""
        return FunkyTownOptionsFlow(config_entry)


class FunkyTownOptionsFlow(config_entries.OptionsFlow):
    """Handle runtime options updates for Funky Town."""

    def __init__(self, config_entry: config_entries.ConfigEntry) -> None:
        self._entry = config_entry

    async def async_step_init(self, user_input: dict[str, Any] | None = None):
        """Manage the Funky Town options."""
        entry = getattr(self, "config_entry", None) or self._entry
        if user_input is not None:
            return self.async_create_entry(title="", data=user_input)

        current = {**entry.data, **entry.options}
        return self.async_show_form(
            step_id="init",
            data_schema=_build_schema(current),
        )
