# Syncro Tampermonkey

[![License · Community use](docs/badges/license.svg)](LICENSE.md) [![Userscripts · 22](docs/badges/userscripts.svg)](#available-scripts) [![Platform · Syncro](docs/badges/platform.svg)](#quick-start) [![Extension · Tampermonkey](docs/badges/extension.svg)](#installation) [![Last commit](https://img.shields.io/github/last-commit/texomans/Syncro-TamperMonkey?label=Last%20commit&labelColor=30343B&color=465766&style=flat)](https://github.com/texomans/Syncro-TamperMonkey/commits/main/)

A collection of independent Tampermonkey userscripts developed and maintained by Texoma Network Solutions to enhance the Syncro web interface. Install only the scripts you need.

These are community-developed enhancements and are not officially affiliated with, endorsed by, or supported by Syncro.

## Quick start

New to Syncro userscripts? [Install Tampermonkey](https://www.tampermonkey.net/) in your browser, then pick one script to try. These four use your existing Syncro session and require no API keys or custom fields.

| Script | What it does | Link |
| --- | --- | --- |
| **Associated Assets** | See linked devices in the Tickets list and open an asset in one click. | [Install](https://raw.githubusercontent.com/texomans/Syncro-TamperMonkey/main/Syncro%20Tickets%20-%20Associated%20Assets.user.js) |
| **Associated Appointments** | See the next appointment beside each ticket and open the badge for details. | [Install](https://raw.githubusercontent.com/texomans/Syncro-TamperMonkey/main/Syncro%20Tickets%20-%20Associated%20Appointments.user.js) |
| **My Ticket Timers** | Pause or resume a timer from the stopwatch menu and pin the menu open. | [Install](https://raw.githubusercontent.com/texomans/Syncro-TamperMonkey/main/Syncro%20Tickets%20-%20My%20Ticket%20Timers.user.js) |
| **Copy Toolbar and Sticky Header** | Copy ticket details and keep the header in view as you scroll on desktop. | [Install](https://raw.githubusercontent.com/texomans/Syncro-TamperMonkey/main/Syncro%20Tickets%20-%20Copy%20Toolbar%20and%20Sticky%20Header.user.js) |

Review the permissions, install the script and refresh Syncro. If a link opens raw JavaScript, follow the [installation steps](#installation).

[Browse all 22 scripts](#available-scripts) · [Setup notes](#configuration-and-prerequisites) · [License](#license)

## Installation

1. Install the [Tampermonkey browser extension](https://www.tampermonkey.net/) on a supported browser.
2. Choose an **Install** link below. Review the source and requested permissions before enabling it. If your browser displays the raw JavaScript rather than the install prompt, copy the entire file into a new Tampermonkey script and save it.
3. For scripts that require custom fields, external services or tenant configuration, follow the setup notes before use.
4. Refresh the relevant Syncro page. Most scripts activate only on the pages they support.

Each script maintains its own version and update/download URLs in its userscript header. Install from the repository you want to receive updates from; do not install both copies of the same script. If you customize a script for your MSP, maintain your own fork and adjust the namespace and update/download URLs so upstream updates do not overwrite your configuration.

## Available scripts

The version numbers below reflect the current versions in this repository. Each entry links to the corresponding raw userscript.

### Navigation and appearance

| Script | Version | Description and usage |
| --- | --- | --- |
| **All Reminders Menu Link** · [Install](https://raw.githubusercontent.com/texomans/Syncro-TamperMonkey/main/Syncro%20-%20All%20Reminders%20Menu%20Link.user.js) | 1.0.2 | Adds **All Reminders** immediately below **New Reminder** in the Syncro user menu. Opens the existing `/reminders` page; no configuration required. |
| **Custom Top Navigation Colors** · [Install](https://raw.githubusercontent.com/texomans/Syncro-TamperMonkey/main/Syncro%20-%20Custom%20Top%20Navigation%20Colors.user.js) | 1.1.10 | Recolors the upper and lower navigation bars, dividers, menus and hover states using a charcoal-gray palette. Includes responsive/mobile navigation behavior. Customize `TOP_BAR_COLOR`, `DIVIDER_COLOR` and `BOTTOM_BAR_COLOR` near the top of the script. Install only one navigation-color variant. |
| **Custom Top Navigation Colors (Dark Blue)** · [Install](https://raw.githubusercontent.com/texomans/Syncro-TamperMonkey/main/Syncro%20-%20Custom%20Top%20Navigation%20Colors%20%28Dark%20Blue%29.user.js) | 1.1.4 | Alternative dark-blue navigation palette, including dropdowns and hover states. Edit the five color constants at the top of the script if desired. Use instead of, not alongside, the standard navigation-color script. |
| **HTML Content Dark Mode** · [Install](https://raw.githubusercontent.com/texomans/Syncro-TamperMonkey/main/Syncro%20-%20HTML%20Content%20Dark%20Mode.user.js) | 1.0.4 | Makes incoming rich-text/HTML comments on Tickets and Leads readable when Syncro's dark theme is active. Restyles text, backgrounds, borders and links while preserving image content and leaving editable comments alone. |

<details>
<summary>Screenshot · All Reminders Menu Link</summary>

![User menu with All Reminders highlighted below New Reminder](docs/screenshots/all-reminders-01-menu.png)

*Open All Reminders from your profile menu.*

</details>

<details>
<summary>Screenshot · Custom Top Navigation Colors</summary>

![Charcoal upper toolbar and lower navigation bar on the Syncro dashboard](docs/screenshots/navigation-charcoal-01-desktop.png)

*Charcoal desktop navigation with Dashboard selected.*

</details>

<details>
<summary>Screenshot · Custom Top Navigation Colors (Dark Blue)</summary>

![Dark blue upper toolbar and lower navigation bar on the Syncro dashboard](docs/screenshots/navigation-dark-blue-01-desktop.png)

*Dark blue desktop navigation with Dashboard selected.*

</details>

<details>
<summary>Screenshots · HTML Content Dark Mode</summary>

![A white HTML message background contrasts with the dark ticket page](docs/screenshots/html-dark-mode-01-before.png)

*Before — the incoming message keeps its white background.*

![The same message on a dark background with the alert graphic intact](docs/screenshots/html-dark-mode-02-after.png)

*After — the message matches the dark ticket page.*

</details>

### Ticket workflow

| Script | Version | Description and usage |
| --- | --- | --- |
| **Associated Assets** · [Install](https://raw.githubusercontent.com/texomans/Syncro-TamperMonkey/main/Syncro%20Tickets%20-%20Associated%20Assets.user.js) | 1.0.2 | Adds a movable **Assets** column to the Tickets list. Click a linked asset to open it, or use `+N` to see the full list when a ticket has multiple assets. In the gear menu (**Adjust Table Columns**), toggle or drag Assets; its position is remembered locally. Grid-header dragging is not supported. The Tampermonkey menu includes visibility, reset-position and refresh controls. See [rate limiting and availability](#rate-limiting-and-availability-disclaimer). |
| **Associated Appointments** · [Install](https://raw.githubusercontent.com/texomans/Syncro-TamperMonkey/main/Syncro%20Tickets%20-%20Associated%20Appointments.user.js) | 1.0.3 | Adds a movable **Appointments** column with the next active or upcoming ticket appointment. Blue means upcoming, yellow means today, and red means starting within two hours or in progress. Click the badge or `+N` for details. Uses your signed-in Syncro session. See [Appointments setup](#appointments-setup). |
| **ChatGPT Ticket Helper** · [Install](https://raw.githubusercontent.com/texomans/Syncro-TamperMonkey/main/Syncro%20Tickets%20-%20ChatGPT%20Ticket%20Helper.user.js) | 1.3.2 | Adds a panel on ticket details with quick requests for summaries, next steps, troubleshooting and public-note drafting, plus a custom prompt. Can include a page snapshot, comments, private notes and a linked Syncro Chat transcript. Optionally asks ChatGPT to retrieve live data through `@Syncro` (requires a connected, authorized Syncro app in ChatGPT); the snapshot can serve as fallback. Copy the prompt or open a clean ChatGPT tab, then paste it yourself. Ready → Public Note / Private Note prepares and focuses the chosen Syncro editor; you paste, review and submit manually. Review the included context before sharing; private notes can be included by default. |
| **Copy Toolbar and Sticky Header** · [Install](https://raw.githubusercontent.com/texomans/Syncro-TamperMonkey/main/Syncro%20Tickets%20-%20Copy%20Toolbar%20and%20Sticky%20Header.user.js) | 1.2.2 | Adds Copy URL, Copy Ticket and Copy Details buttons, plus a dropdown for customer, contact, phone, mobile, email and address. Adds collapsible sticky desktop headers to ticket and asset detail pages, accounting for notifications/reminders and Guided Resolution. Sticky behavior is disabled at viewport widths of 900 px or less; ticket copy tools remain available. |
| **Customer Quick Links** · [Install](https://raw.githubusercontent.com/texomans/Syncro-TamperMonkey/main/Syncro%20Tickets%20-%20Customer%20Quick%20Links.user.js) | 1.0.5 | Adds a ticket-page menu with shortcuts to the current customer's Customer Page, All Tickets, Assets and End Users. Opens links in new tabs and tries to discover the customer's native links when needed. |
| **Duration Helper** · [Install](https://raw.githubusercontent.com/texomans/Syncro-TamperMonkey/main/Syncro%20Tickets%20-%20Duration%20Helper.user.js) | 2.0.1 | Adds customizable presets, custom durations, incremental adjustments and Undo to the Labor Log modal and ticket Comment form. **Keep start** or **Keep end** calculates the opposite time, including overnight entries and date adjustments. Supports light and dark themes. Settings are managed through the Tampermonkey menu. See [Duration Helper setup](#duration-helper-setup). |
| **My Ticket Timers** · [Install](https://raw.githubusercontent.com/texomans/Syncro-TamperMonkey/main/Syncro%20Tickets%20-%20My%20Ticket%20Timers.user.js) | 1.0.1 | Adds **Resume**, **Pause**, and **Pin** to Syncro’s existing stopwatch dropdown. See [My Ticket Timers setup](#my-ticket-timers-setup). |

<details>
<summary>Screenshots · Associated Assets</summary>

![Assets column with single devices and additional counts of four, two and one](docs/screenshots/associated-assets-01-grid.png)

*The number beside a device counts the other assets on that ticket.*

![Associated assets popup listing three masked device links for the row marked +2](docs/screenshots/associated-assets-02-list.png)

*Select +2 to see all three assets linked to the ticket.*

</details>

<details>
<summary>Screenshots · Associated Appointments</summary>

![Appointments column with a dated appointment, a Today badge and an In progress badge](docs/screenshots/associated-appointments-01-badges.png)

*Check the next appointment from the Tickets list. The labels distinguish today’s visits and work in progress.*

![Today’s appointment expanded to show its time, summary and Open ticket link](docs/screenshots/associated-appointments-02-details.png)

*Select a badge to review the appointment or open its ticket.*

</details>

<details>
<summary>Screenshot · ChatGPT Ticket Helper</summary>

![Ticket Helper with prompt shortcuts, data sources, a closed preview and Ready buttons for public and private notes](docs/screenshots/chatgpt-ticket-helper-01-requests.png)

*Choose what to share. When you return, select a note type, paste the response and review it before submitting.*

</details>

<details>
<summary>Screenshots · Copy Toolbar and Sticky Header</summary>

![Copy URL, Copy Ticket and Copy Details beside the expanded contact field menu](docs/screenshots/copy-toolbar-01-menu.png)

*Copy the ticket details together or choose one customer or contact field.*

![Ticket header and copy controls still visible above the scrolled ticket history](docs/screenshots/copy-toolbar-02-sticky.png)

*The desktop header stays within reach as you scroll through updates.*

</details>

<details>
<summary>Screenshot · Customer Quick Links</summary>

![Customer menu listing Customer Page, All Tickets, Assets and End Users](docs/screenshots/customer-quick-links-01-menu.png)

*Open related customer records in a new tab from the ticket.*

</details>

<details>
<summary>Screenshots · Duration Helper</summary>

![Labor Log showing Keep start and the selected 1.5h preset for an overnight entry](docs/screenshots/duration-helper-01-labor-log.png)

*Keep the start time fixed and select the 1.5h preset for an overnight entry; the end falls on the next day.*

![Ticket Comment form showing Keep start and a custom duration of 20 minutes](docs/screenshots/duration-helper-02-comment.png)

*Enter custom hours and minutes and select Apply; the start time remains unchanged.*

</details>

<details>
<summary>Screenshot · My Ticket Timers</summary>

![Stopwatch menu with Pin, Pause on a running timer and Resume on a paused timer](docs/screenshots/my-ticket-timers-01-stopwatch.png)

*Pause or resume a timer from the header. Select Pin to keep the menu open.*

</details>

### Chat and secure sharing

| Script | Version | Description and usage |
| --- | --- | --- |
| **Chat - Ticket Note Helper** · [Install](https://raw.githubusercontent.com/texomans/Syncro-TamperMonkey/main/Syncro%20Chat%20-%20Ticket%20Note%20Helper.user.js) | 1.0.3 | Adds **Copy Transcript** and **Ticket Note → ChatGPT** on Syncro Chat. Copies the selected conversation or prepares a structured Issue / Details / Actions / Status prompt and opens a clean ChatGPT tab. Paste the prompt manually, review the resulting note and add it to the ticket yourself. |
| **PWPush Password Generator** · [Install](https://raw.githubusercontent.com/texomans/Syncro-TamperMonkey/main/Syncro%20-%20PWPush%20Password%20Generator.user.js) | 1.0.12 | Adds **Generate Password** to the global and ticket New menus, with a Tampermonkey menu fallback. Generates a configurable password or shares an existing password unchanged using your Password Pusher instance. Creates an expiring, view-limited link; enforces retrieval confirmation and supports an optional unlock passphrase. Defaults: 24 characters (generated passwords), seven days and three views. Copy the link or insert a formatted ticket update without submitting it. **Requires [MSP-specific setup](#password-pusher-setup).** |

<details>
<summary>Screenshot · Chat - Ticket Note Helper</summary>

![Syncro Chat toolbar showing Copy Transcript and the Ticket Note to ChatGPT tooltip](docs/screenshots/chat-ticket-note-01-actions.png)

*Copy the transcript alone or include a ticket-note prompt for manual pasting into ChatGPT.*

</details>

<details>
<summary>Screenshots · PWPush Password Generator</summary>

![New menu with Generate Password highlighted beneath Intake Form](docs/screenshots/pwpush-01-menu.png)

*Open the password generator from the ticket’s New menu.*

![Secure Password Generator with seven-day and three-view limits, a masked password and a redacted sharing link](docs/screenshots/pwpush-02-options.png)

*The link expires after seven days or three views, whichever comes first. Review the customer message before sending.*

</details>

### Assets, remote access and RMM

| Script | Version | Description and usage |
| --- | --- | --- |
| **RustDesk Remote Access** · [Install](https://raw.githubusercontent.com/texomans/Syncro-TamperMonkey/main/Syncro%20-%20RustDesk%20Remote%20Access.user.js) | 2.0.7 | Adds RustDesk launch controls on asset details, Assets & RMM, tickets, chat, customer asset tables and RMM Alerts when the asset has a valid `RustDesk Link` custom field. Uses the configured URL (HTTP(S) or `rustdesk://`); requires working RustDesk infrastructure and the appropriate client/launch handler. On supported desktop clicks, the temporary launch tab closes automatically; mobile navigation uses normal browser behavior. |
| **Take Control Remote Access** · [Install](https://raw.githubusercontent.com/texomans/Syncro-TamperMonkey/main/Syncro%20-%20Take%20Control%20Remote%20Access.user.js) | 1.0.2 | Adds Take Control launch controls on the same Syncro surfaces as RustDesk. Requires an asset custom field named `Take Control Link` containing a valid `mspasp://` endpoint link and a working Take Control client/viewer registered to handle that protocol. Does not provision or install remote-access agents. |
| **Assets - Copy Fields** · [Install](https://raw.githubusercontent.com/texomans/Syncro-TamperMonkey/main/Syncro%20Assets%20-%20Copy%20Fields.user.js) | 1.0.4 | Adds a copy menu to the asset detail page for the `Administrator Password` and a configurable technician password custom field. Requires that the named fields exist and that the signed-in technician can read them. Copies the selected field to the clipboard using the current asset, with an authenticated Overview fetch if needed. Treat copied values as sensitive. See [Copy Fields setup](#copy-fields-setup). |
| **Assets - Online Filter and Select** · [Install](https://raw.githubusercontent.com/texomans/Syncro-TamperMonkey/main/Syncro%20Assets%20-%20Online%20Filter%20and%20Select.user.js) | 1.1.5 | Adds a live online/total count and Online Only / Show All and Select Online / Deselect Online controls on Assets & RMM. Works with the currently loaded asset rows and Syncro's actual checkboxes for native Bulk Actions. Review the selection before any bulk operation; it does not automatically execute actions. |
| **RMM Alerts - Hide Ticketed Alerts** · [Install](https://raw.githubusercontent.com/texomans/Syncro-TamperMonkey/main/Syncro%20RMM%20Alerts%20-%20Hide%20Ticketed%20Alerts.user.js) | 1.0.4 | Hides alert rows that already link to an existing ticket. **Show Ticketed Alerts** restores them; the script excludes hidden alert checkboxes from normal bulk selection while hidden. Does not close, delete or acknowledge alerts. |

<details>
<summary>Screenshot · RustDesk Remote Access</summary>

![RustDesk entry in the asset’s Remote Access menu](docs/screenshots/rustdesk-01-control.png)

*Choose RustDesk to connect to a configured asset.*

</details>

<details>
<summary>Screenshot · Take Control Remote Access</summary>

![Take Control entry in the asset’s Remote Access menu](docs/screenshots/take-control-01-control.png)

*Choose Take Control to launch the registered viewer.*

</details>

<details>
<summary>Screenshot · Assets - Copy Fields</summary>

![Asset Copy menu showing Administrator Password and a partially masked technician field label](docs/screenshots/copy-fields-01-menu.png)

*The second menu item uses your configured technician field name.*

</details>

<details>
<summary>Screenshots · Assets - Online Filter and Select</summary>

![Nine of ten assets online with Online Only and Select Online available](docs/screenshots/online-filter-select-01-all.png)

*Filter the list or select online assets from the loaded rows.*

![Checked online devices with Show All and Deselect Online controls](docs/screenshots/online-filter-select-02-selected.png)

*Review the checked devices before running a bulk action.*

</details>

<details>
<summary>Screenshots · RMM Alerts - Hide Ticketed Alerts</summary>

![Alerts list with Create links and the Show Ticketed Alerts button](docs/screenshots/hide-ticketed-alerts-01-hidden.png)

*Ticketed alerts are hidden. Select Show Ticketed Alerts to bring them back.*

![Alert rows with ticket links and Create actions under Hide Ticketed Alerts](docs/screenshots/hide-ticketed-alerts-02-shown.png)

*Ticketed alerts are visible alongside alerts that still offer Create.*

</details>

### Utilities and fixes

| Script | Version | Description and usage |
| --- | --- | --- |
| **Pendo Privacy Guard** · [Install](https://raw.githubusercontent.com/texomans/Syncro-TamperMonkey/main/Syncro%20-%20Pendo%20Privacy%20Guard.user.js) | 1.0.0 | Keeps Syncro’s **?** Resource Center available while limiting Pendo analytics and Session Replay. See [setup and DNS exceptions](#pendo-privacy-guard-and-dns-filtering). |
| **WAV Download Fix** · [Install](https://raw.githubusercontent.com/texomans/Syncro-TamperMonkey/main/Syncro%20-%20WAV%20Download%20Fix.user.js) | 1.1.5 | Intercepts Syncro attachment download links, validates WAV content and offers a **Save WAV** action with the correct file extension/audio type. Non-WAV links return to native handling; Tampermonkey also offers Save WAV from attachment link. Downloads use the authenticated browser session, not an external conversion service. **Requires [tenant configuration](#wav-download-setup).** |
| **Registry Editor Scroll Fix** · [Install](https://raw.githubusercontent.com/texomans/Syncro-TamperMonkey/main/Syncro%20Registry%20Editor%20Scroll%20Fix.user.js) | 1.2.5 | Restores independent vertical scrolling in Syncro Live's registry tree and values panes. Constrains their layout to the available viewport; does not edit registry values. |
| **Scripts - Expandable Descriptions** · [Install](https://raw.githubusercontent.com/texomans/Syncro-TamperMonkey/main/Syncro%20Scripts%20-%20Truncate%20Descriptions.user.js) | 1.0.3 | Collapses long script-library descriptions to one line and adds a per-row expand/collapse control when the description overflows. Keeps short descriptions unchanged; does not edit or truncate the saved script text. |

<details>
<summary>Screenshot · WAV Download Fix</summary>

![Voicemail attachment linked by an arrow to the WAV ready panel and Save WAV button](docs/screenshots/wav-download-01-ready.png)

*Select Save WAV when the audio file is ready.*

</details>

<details>
<summary>Screenshots · Registry Editor Scroll Fix</summary>

![Registry Editor with Fonts selected in the left tree and the first font values visible on the right](docs/screenshots/registry-scroll-01-tree.png)

*The left tree and the values pane each have a scrollbar.*

![Fonts still selected on the left while the right pane shows later entries in the font list](docs/screenshots/registry-scroll-02-values.png)

*Scrolling the values leaves the tree in place.*

</details>

<details>
<summary>Screenshot · Scripts - Expandable Descriptions</summary>

![Scripts table with one description collapsed and the next expanded across several lines](docs/screenshots/expandable-descriptions-01-rows.png)

*Use the arrow to expand a long description or return it to one line.*

</details>

## Configuration and prerequisites

### Duration Helper setup

No API keys, external services or source-code edits are required. Open a ticket with labor entry enabled, or open the Labor Log modal.

If upgrading from v1.1.6, disable or remove the old Duration Helper before installing v2.0.1; the standardized script name may be recognized as a different script by Tampermonkey.

- Choose **Keep start** to calculate the end time, or **Keep end** to calculate the start time. If only one valid time is entered, the direction is selected automatically; when both are filled, choose the time to preserve.
- Select a preset (15m, 30m, 45m, 1h, 1.5h, 2h), enter custom hours and minutes and select **Apply**, or adjust an existing duration with −15m, −5m, +5m and +15m.
- Overnight entries are supported. The labor date represents the start date when both times are populated; when only the end time is populated, the selected date is treated as the end date. A backward calculation can change the labor date to preserve the end timestamp. Durations must be between 1 and 1,439 minutes.
- **Undo** restores the previous labor date and times, including originally empty fields, provided the native date/time values have not subsequently changed. Wait for the native update to complete, then verify the date, time, billing details and any Syncro validation messages before saving. The helper never submits comments or labor entries and never changes billing settings.
- Open the Tampermonkey menu on a Syncro ticket and select **Duration Helper: Edit presets** to enter up to 12 comma-separated duration values in minutes. Menu commands also toggle incremental adjustments, custom inputs, Undo and debug logging, or restore the original configuration with **Reset defaults**. Settings persist locally per Syncro site. Debug logging is off by default.
- The controls automatically follow Syncro's light or dark theme. No network requests are made by the helper.

**Acknowledgment:** Inspired by [Nick F's Duration Helper](https://github.com/esperto/Syncro-TamperMonkey). Version 2.0.0 was independently developed by Texoma Network Solutions from native Syncro interface observations; it does not reuse the previous implementation.

### My Ticket Timers setup

1. [Install My Ticket Timers in Tampermonkey](https://raw.githubusercontent.com/texomans/Syncro-TamperMonkey/main/Syncro%20Tickets%20-%20My%20Ticket%20Timers.user.js) and reload Syncro.
2. Open Syncro’s stopwatch dropdown. Click **Resume** on a paused timer or **Pause** on a running timer.
3. Click **Pin** to keep the dropdown open across Syncro pages where the stopwatch appears. Use **Unpin** to return to normal dropdown behavior.

The script works with the timers Syncro already shows in its header and uses your signed-in session. You can resume a timer after closing its ticket tab. The pin setting is saved in the current browser. No API key or technician ID is required.

### Appointments setup

1. [Install Associated Appointments in Tampermonkey](https://raw.githubusercontent.com/texomans/Syncro-TamperMonkey/main/Syncro%20Tickets%20-%20Associated%20Appointments.user.js).
2. Sign in to Syncro and open the **Tickets** list. The script uses the current browser session to read the Calendar feed once per refresh.
3. Use **Edit Appointments colors** in Tampermonkey to enter three `#RRGGBB` values in this order: Upcoming, Today, Soon. Submit an empty value to restore the defaults.

Use **Adjust Table Columns** in the ticket-grid gear menu to toggle or move the column. Tampermonkey stores layout, colors and lookahead for the current Syncro site. **Edit Appointments lookahead** sets how many days ahead to check. The default is 90 days and can also be edited as `DEFAULT_LOOKAHEAD_DAYS` near the top of the script. The feed request also covers the previous seven days for appointments in progress. The column shows ticket-linked events returned by Syncro Calendar for the signed-in user. The script refreshes the feed about every 15 seconds on a visible Tickets tab. Edit `REFRESH_SECONDS` near the top of the script to change the interval. After an automatic refresh fails, the script keeps the previous result and waits at least 90 seconds or the server's longer retry delay before its next automatic attempt. Use **Refresh Appointments** to reload on demand.

### Password Pusher setup

This script is preconfigured for the author's MSP. **Configure your own instance before enabling or using it.**

1. Run Password Pusher (open-source edition with API v2) and obtain a valid API token for your authorized account.
2. Create a plain-text **customer** custom field in Syncro named `Secure Share API Key`, or choose your own name and update `FIELD_NAME`. If upgrading from an older version, rename your existing `TNS Secure Share API Key` field rather than creating a duplicate. The old label is supported as a migration fallback only when the generic field is absent; if the generic field exists but is empty, the script reports a missing/empty key.
3. On your MSP's own customer record, populate the field with your API token. Restrict who can view the field; it is plaintext. Never hardcode the token in the source, commit it to Git, or send it to a customer.
4. Edit `CUSTOMER_ID` (your own MSP customer record ID), `FIELD_NAME`, `PW_HOST` (your PWPush hostname only), and `COMPANY_NAME`.
5. Change the userscript's `@connect` permission to your own PWPush host. If using a customized fork, also change the update/download URLs and namespace as described above.
6. Test with a non-sensitive example. Keep generated passwords and existing passwords out of ticket notes; share the expiring link instead. If an unlock passphrase is configured, provide it to the recipient separately.

Syncro uses your current session to read the customer field. Requests to Password Pusher use only the Bearer token and reject redirects. Configure the final HTTPS hostname directly. If link creation times out, check the Password Pusher dashboard before retrying to avoid creating a duplicate link.

### Copy Fields setup

This script is especially useful for MSPs that run scheduled password rotation scripts on managed assets, such as rotating local administrator or technician account passwords. When the rotation script updates the corresponding Syncro asset custom field, the Copy menu lets authorized technicians quickly copy the current stored value without searching for it. Copy Fields does not perform password rotation itself.

1. Ensure the `Administrator Password` asset custom field exists if you want to copy it.
2. Near the top of the userscript, find the MSP configuration variable `TECH_PASSWORD_FIELD`:

   ```js
   const TECH_PASSWORD_FIELD = 'Tech Password';
   ```

3. Set it to the exact name (including capitalization) of your MSP's technician password **asset** custom field. Use an empty string (`''`) to omit that option. This is a field name, not a password; never enter the password itself in the script.
4. Save the script and refresh the Syncro asset detail page. The **Copy** menu uses the configured name as its label and copies that field only when the signed-in technician has access to its value.
5. If you customize the script, maintain your own fork and adjust the namespace and update/download URLs as described in Installation so upstream updates do not overwrite your configuration.

### Remote access setup

- RustDesk: create/populate the asset custom field `RustDesk Link` with the correct authorized device-specific launch URL.
- Take Control: create/populate the asset custom field `Take Control Link` with the valid device-specific Take Control protocol link.
- The scripts add browser launch controls only; configure and deploy the appropriate remote-access products, clients, permissions and security controls separately. Only launch sessions for devices you are authorized to support.
- Asset links may be retrieved from the authenticated Syncro asset page when not available in the current view.

### Pendo Privacy Guard and DNS filtering

We built this script when our DNS filter blocked Pendo and Syncro’s **?** button stopped opening **Help, Plans & Resources**. We wanted technicians to keep access to support and release notes while limiting the activity data sent to Pendo.

**Why use a browser script?** Syncro loads Pendo's JavaScript from `cdn.pendo.io`. Pendo can use `data.pendo.io` for [both the guide list and telemetry](https://support.pendo.io/hc/en-us/articles/360032209131-Content-Security-Policy-CSP). A DNS filter sees the hostname and cannot distinguish those requests. Privacy Guard runs at page start, asks Pendo to disable analytics and Session Replay, and blocks known telemetry requests such as `/data/ptm.gif/` while letting the Help menu load. It checks again when Pendo initializes or restarts.

**If Help already works, leave your DNS rules alone.** Otherwise, install the guard first, check your DNS query log and allow only the blocked hosts listed above. Limit exceptions to the devices or profiles that use Syncro where possible. Avoid allowing all of `pendo.io`.

| DNS filter | Where to add an exception |
| --- | --- |
| [AdGuard Home](https://adguard-dns.io/kb/general/dns-filtering-syntax/) | Under **Filters → Custom filtering rules**, add the applicable lines below. |
| [Pi-hole](https://docs.pi-hole.net/group_management/) | Under **Domains**, add each hostname as an exact allowlist entry. Assign the entry to the appropriate client group. |
| NextDNS | Add each hostname to the **Allowlist** of the profile used by your Syncro devices. |
| [Control D](https://docs.controld.com/docs/custom-rules) | Create a **Bypass** custom rule for each hostname in the relevant profile. |
| [ScoutDNS](https://www.scoutdns.com/docs/working-with-whitelist-and-blacklist/) | Add **Allow** rules with **Match (exact)** to a custom list attached to the relevant policy. |

For **AdGuard Home**, use one rule per hostname. These examples apply to every client using that resolver unless you restrict them with the `$client` modifier.

```text
@@|cdn.pendo.io^
@@|data.pendo.io^
```

**Verify the result.** Refresh Syncro, open **?**, and try it again after navigating to another page. In our tests, Help worked and the browser's Network panel showed no `ptm.gif` requests. We couldn’t independently verify Session Replay because its controls were unavailable in our test session.

**Privacy limits.** DNS exceptions also apply outside Syncro, where this script offers no protection. Keep your browser's other privacy controls enabled where compatible. The guard cannot guarantee that every telemetry request is blocked, particularly from separate workers or new endpoints.

<details>
<summary>Help still won't open after you allow the hosts?</summary>

Check for blocked guide requests in your browser. Once access is restored, Pendo may still skip guide loading because it saved a [blocked-guides flag](https://web-sdk.pendo.io/cookies/localstorage/). In the affected browser profile, open the Syncro page and run this in the developer console to remove only that site's Pendo guide-block flags.

```javascript
Object.keys(localStorage)
    .filter(key => key.startsWith('_pendo_guides_blocked'))
    .forEach(key => localStorage.removeItem(key));
```

Hard-refresh the page and try **?** again. This leaves your cookies and other local storage entries intact.

</details>

### WAV download setup

The current script is scoped to the author's specific Syncro account. Other MSPs must replace both the `@match` host and the `ORIGIN` constant with their own exact Syncro account origin (HTTPS). The script deliberately validates same-origin attachment download URLs. Do not broaden that validation to arbitrary third-party links.

### ChatGPT and clipboard privacy

The ChatGPT helpers copy prompts to the clipboard and can open ChatGPT; they do not automatically paste or submit prompts or publish ticket notes. The Ticket Helper's live-data option depends on a separately connected and authorized Syncro app in ChatGPT. Browser snapshots and chat transcripts can contain customer data, internal notes and other confidential information. Review/redact copied content, deselect sources you do not need, and follow your MSP's and customers' data-handling policies. Verify AI-generated notes before sharing or submitting them. Copy Fields, PWPush and ticket copy tools may also place sensitive content on the clipboard; use authorized access and avoid unintended disclosure through clipboard history or synchronization.

## Rate limiting and availability disclaimer

The Associated Assets script uses the existing signed-in Syncro browser session and read-only ticket JSON requests. No API token is required; it does not modify tickets or assets, and it keeps only associated asset IDs and names in a bounded in-memory cache. Some other scripts also retrieve data using the signed-in browser session. These are browser integrations rather than a supported public extension API, so future Syncro changes may require updates.

This userscript generates additional authenticated requests to Syncro when retrieving uncached associated assets. It uses viewport-based loading, a maximum of three concurrent requests, spacing between requests, a five-minute in-memory success cache, manual retry for individual failures, and honors HTTP 429 `Retry-After` instructions.

Syncro and/or its upstream Cloudflare infrastructure control their own rate-limiting, security challenge, and availability policies. Those thresholds, enforcement decisions, and any resulting temporary blocks are outside the control of this project and its maintainers. Using this script can contribute to request volume along with normal Syncro activity, other userscripts, and automations; multiple browser tabs or technicians using a shared public IP may increase that volume. No guarantee is made that rate limits or security challenges will never occur.

If you encounter a rate limit, challenge, or temporary block, stop issuing requests, allow the prescribed cooldown to expire, and disable the userscript if necessary. Contact Syncro Support if access problems persist. Do not attempt to bypass the vendor's rate limits or security controls.

Use third-party userscripts at your own discretion and test them in your environment before deploying them to other technicians.

## Support and feedback

If a script stops working, first check that you are on a supported page, have the required configuration and permissions, and are running the current version. Temporarily disable the script and refresh to isolate issues. Report reproducible problems with the script name/version, browser and Tampermonkey version, affected Syncro page, and sanitized screenshots or console output. Do not include API keys, passwords, secure sharing/remote-access links, customer records, or unredacted ticket/chat content in public reports.

## License

MSPs may use and customize the covered scripts in their own browsers while serving paying clients. You may also share standalone scripts free of charge under the [community license](LICENSE.md).

**Product integration requires prior express written permission from Texoma Network Solutions.** This includes building the code into Syncro or any other product, even as a free feature, and bundling it with a paid service.

Third-party code, trademarks, logos and interface artwork remain subject to their own terms.
