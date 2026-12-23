# Syncro Tampermonkey

Independent userscripts that enhance the Syncro MSP web interface. Browse the repository for additional scripts; these are not official Syncro or Cloudflare products.

## Syncro Tickets - Associated Assets

[Install the Associated Assets userscript](https://raw.githubusercontent.com/texomans/Syncro-TamperMonkey/main/Syncro%20Tickets%20-%20Associated%20Assets.js) (requires Tampermonkey).

Adds an Assets column to the Tickets list. Select an asset name to open its record in a new tab, or select the `+N` count to view all assets linked to a ticket. Open the Tickets list gear icon (**Adjust Table Columns**) to show or hide Assets and drag its handle to move it relative to other columns. The script remembers its position locally in your browser; dragging the grid header is not supported. The Tampermonkey menu also provides a column visibility toggle, a reset-column-position option, and a manual refresh option.

The script uses the existing signed-in Syncro browser session and read-only ticket JSON requests. No API token is required; it does not modify tickets or assets, and it keeps only the associated asset IDs and names in a bounded in-memory cache. Because it integrates with Syncro's web interface rather than a supported public extension API, future Syncro changes may require updates to the script.

### Rate limiting and availability disclaimer

This userscript generates additional authenticated requests to Syncro when retrieving uncached associated assets. It uses viewport-based loading, a maximum of three concurrent requests, spacing between requests, a five-minute in-memory success cache, manual retry for individual failures, and honors HTTP 429 `Retry-After` instructions.

Syncro and/or its upstream Cloudflare infrastructure control their own rate-limiting, security challenge, and availability policies. Those thresholds, enforcement decisions, and any resulting temporary blocks are outside the control of this project and its maintainers. Using this script can contribute to request volume along with normal Syncro activity, other userscripts, and automations; multiple browser tabs or technicians using a shared public IP may increase that volume. No guarantee is made that rate limits or security challenges will never occur.

If you encounter a rate limit, challenge, or temporary block, stop issuing requests, allow the prescribed cooldown to expire, and disable the userscript if necessary. Contact Syncro Support if access problems persist. Do not attempt to bypass the vendor's rate limits or security controls.

Use third-party userscripts at your own discretion and test them in your environment before deploying them to other technicians.
