"""Constants for the La Domaniale — Funky Town Home Assistant integration."""

DOMAIN = "funky_town"
VERSION = "0.1.0"

PANEL_URL_PATH = "funky-town"
STATIC_URL_PATH = "/funky_town_static"
MODULE_FILENAME = "funky-town-panel.js"
WEBCOMPONENT_NAME = "funky-town-panel"

CONF_SIDEBAR_TITLE = "sidebar_title"
CONF_SIDEBAR_ICON = "sidebar_icon"
CONF_BILLING_DAY = "billing_day"
CONF_PRICE_KWH = "price_kwh"
CONF_ADMIN_PERSONS = "admin_persons"
CONF_REQUIRE_ADMIN = "require_admin"
CONF_HISTORY_SECS = "history_secs"

DEFAULT_SIDEBAR_TITLE = "Funky Town"
DEFAULT_SIDEBAR_ICON = "mdi:home-lightning-bolt"
DEFAULT_BILLING_DAY = 10
DEFAULT_PRICE_KWH = 0.25
DEFAULT_ADMIN_PERSONS = ""
DEFAULT_REQUIRE_ADMIN = False
DEFAULT_HISTORY_SECS = 600
