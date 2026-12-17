# Takeover Radar

**Subdomain takeover detection for [Caido](https://caido.io).**

Takeover Radar keeps a live list of the hostnames in your project and audits them for dangling DNS records and HTTP fingerprints that point to unclaimed third-party services — so you can spot a takeover before someone else does.

## Features

- **History import** — pull every unique hostname out of your Caido HTTP history in one click, optionally limited to your Caido scope.
- **Manual host lists** — paste one hostname or URL per line; entries are normalized, deduplicated and validated with a cap of 20,000 hosts.
- **DNS-over-HTTPS** — resolve CNAME chains up to five hops and distinguish NXDOMAIN, NODATA/no-address targets and DNS errors.
- **HTTP fingerprinting** — probe the root URL over HTTPS with an HTTP fallback and match body, title and status signatures against a bundled database of 78 third-party services.
- **Wildcard detection** — test random labels in each registrable zone so wildcard DNS entries lower confidence instead of flooding you with false positives.
- **Two-signal confirmation** — marks a host as **Confirmed** only when the DNS chain points at the matching service *and* a non-weak service fingerprint or unresolved no-address target agrees; single-signal and generic matches stay in **Review**.
- **Scan controls** — scan all hosts or just the selected rows, cancel a running scan at any time, rescan a single host, and watch live progress stream into the UI.
- **Hosts explorer** — search, status filter, severity sorting, pagination and a detail dialog with DNS/HTTP evidence, notes, remediation steps and reference links.
- **Findings integration** — turn any match into a deduplicated Caido finding backed by a saved request (an HTTPS root probe, or the saved DoH query when the target does not answer).
- **Exports** — download the visible hosts as CSV or JSON.
- **Caido integration** — sidebar page, context-menu actions on request rows/panes and response panes, plus command-palette actions.
- **Persistent** — hosts and settings are stored in Caido's local plugin SQLite database.

## Requirements

Developed and tested against Caido 0.60.0.

## Installation

### From a release

1. Download `plugin_package.zip` from the [latest release](https://github.com/1xPwn/takeover-radar/releases/latest).
2. In Caido, open **Plugins → Install plugin** and select the downloaded zip.

Every release also ships `plugin_package.zip.sig`. See [Verifying a release](#verifying-a-release) if you want to check the signature before installing.

### From source

```bash
pnpm install
pnpm build      # produces dist/plugin_package.zip
```

Then, in Caido: **Plugins → Install plugin** and select `dist/plugin_package.zip`.

## Verifying a release

Releases are signed with an Ed25519 key. The public key is committed as [`public_key.pem`](./public_key.pem); the private key is kept offline and used only by the release workflow.

```bash
curl -LO https://github.com/1xPwn/takeover-radar/releases/latest/download/plugin_package.zip
curl -LO https://github.com/1xPwn/takeover-radar/releases/latest/download/plugin_package.zip.sig
openssl pkeyutl -verify -pubin -inkey public_key.pem \
  -sigfile plugin_package.zip.sig -in plugin_package.zip -rawin
```

A successful check prints `Signature Verified Successfully`.

## Privacy and network activity

- Takeover Radar has no telemetry, analytics, accounts, ads, or auto-update mechanism.
- **DNS lookups** are sent over HTTPS to your chosen DNS-over-HTTPS resolver:
  - **Cloudflare** (default) — `https://cloudflare-dns.com/dns-query?name={name}&type={type}`
  - **Google Public DNS** — `https://dns.google/resolve?name={name}&type={type}`
  - **Custom** — any DoH endpoint you configure that accepts the `{name}` and `{type}` placeholders.
  DNS queries reveal the hostnames being scanned to that resolver. You can disable DNS lookups entirely in the settings; fingerprinting then relies on HTTP probes only.
- **HTTP probes** are root `GET` requests to `https://<host>/` (with an HTTP fallback) sent through Caido's request API and your project's upstream settings. They are not saved to HTTP history during a scan. A request is only saved to the project when you explicitly create a finding — either the root probe or the DoH query used as evidence.
- Takeover Radar **never** sends registration, signup, claim, or purchase requests to any service. It only performs DNS lookups and read-only GET probes.
- Fingerprint definitions are bundled with the plugin; nothing is downloaded at runtime.
- Hosts and settings are stored in Caido's local plugin storage. No data leaves your machine except the DNS queries and HTTP probes described above.

## Usage

1. Open **Takeover Radar** from the sidebar.
2. Add hosts manually in the left panel or press **Import from history** to collect hostnames from the current project's HTTP history.
3. Adjust scan settings if needed, then press **Scan all hosts** — or select rows and use **Scan selected**.
4. Watch live progress in the **Scan overview**: hosts needing attention are counted as **Confirmed** and **Review**.
5. Filter the table by status or search by hostname, service or CNAME target. Click a row to open the detail dialog with DNS evidence, HTTP probe results, matched fingerprints, remediation guidance and reference documentation.
6. Press the flag button on a matching host (or **Create finding** in the detail dialog) to report it through Caido's findings system.

Host statuses:

| Status | Meaning |
| --- | --- |
| `Unscanned` | Host has been added but not audited yet |
| `Clean` | Scan ran and found no takeover indicators |
| `Review` | A lead needs manual verification — a dangling CNAME, a strong fingerprint without a matching service CNAME, a weak/status-only fingerprint with a matching CNAME, or a wildcard-downgraded match |
| `Confirmed` | At least one high-confidence match was found: matching service CNAME plus a non-weak unclaimed-service fingerprint, or a matching CNAME whose target has no address (for services known to return NXDOMAIN for unclaimed hostnames). The API status identifier remains `vulnerable` |
| `Error` | No takeover match was found and the host could not be fully evaluated: DNS lookup failed, or every HTTP probe failed (including when DNS lookups are disabled) |

> **Ethics and authorization:** only scan hostnames you own or have explicit permission to test. Takeover Radar is a detection aid — every match should be verified manually before you act on it. Follow the responsible-disclosure rules of the bug bounty program or asset owner involved.

Shortcuts and context menus:

| Where | Action |
| --- | --- |
| Command palette | *Open Takeover Radar* |
| Command palette | *Add host to Takeover Radar* |
| HTTP history row (right-click) | *Add host to Takeover Radar* |
| Request pane (right-click) | *Add host to Takeover Radar* |
| Response pane (right-click) | *Add host to Takeover Radar* |

## Settings

| Option | Default | Description |
| --- | --- | --- |
| DNS lookups | On | Resolve CNAME chains and addresses over DoH. Turn off to run HTTP fingerprinting only. |
| DoH provider | Cloudflare | Resolver used for DNS queries: Cloudflare, Google Public DNS, or Custom endpoint. |
| Custom DoH URL | — | Endpoint URL for the Custom provider; must start with `https://` (or `http://` for local resolvers) and include `{name}` and `{type}`. |
| Wildcard check | On | Query a random label per registrable zone and downgrade confidence when wildcard DNS resolves. |
| Edge-case services | On | Include services whose fingerprints need extra verification. Disable to match only services listed as vulnerable. |
| Scope only | On | Limit history imports and scans to Caido's configured scope (allowlist/denylist). If no scope exists, all hosts are processed. |
| Concurrency | 6 | Hosts scanned at once (1–16). |
| Timeout | 8000 ms | Timeout per DNS/HTTP request (2000–30000 ms). |

### Scope handling

When **Scope only** is enabled, hostnames are checked against `sdk.scope.getAll()`:

- An allowlist entry matches the exact host and its subdomains (`*.example.com` matches subdomains only).
- Denylist entries exclude matching hostnames.
- Scheme, port and path segments are stripped before matching.
- When no scope is configured at all, imports and scans proceed across all hosts; history import notes that no scope was defined.

### Detection logic

1. If DNS is enabled, resolve the CNAME chain (up to 5 hops) and the final `A`/`AAAA` records over DoH. The scanner distinguishes:
   - **NXDOMAIN** — the lookup explicitly returned DNS status 3.
   - **No address / NODATA** — the lookup returned status 0 but no `A`/`AAAA` records (including a CNAME target that exists in DNS but has no address).
   - **DNS error** — timeout, HTTP error, malformed DoH response or an unexpected DNS status.
   The registrable zone is also tested for wildcard DNS.
2. If DNS succeeded and the hostname or final CNAME target has no `A`/`AAAA` records (NXDOMAIN or NODATA), HTTP probes are skipped and a clear note explains why. Nothing is requested from a name that has no address to connect to.
3. Otherwise, send a root `GET` over HTTPS and fall back to HTTP if the HTTPS probe fails.
4. Matches are produced only from these evidence combinations:
   - **Dangling CNAME (target does not resolve)** — the CNAME chain matches a service suffix for a service flagged as NXDOMAIN-prone (AWS Elastic Beanstalk, Discourse, Microsoft Azure) and the target has no `A`/`AAAA` records. **High** confidence, downgraded to **Medium** when wildcard DNS is present.
   - **HTTP fingerprint** — the response body/title matches a service marker.
     - Matching service CNAME + non-weak marker → **High** (Confirmed), downgraded by wildcard DNS.
     - Matching service CNAME + weak/collision-prone marker → **Medium** (Review).
     - Non-weak marker without a matching service CNAME → **Medium** (Review only; never Confirmed).
     - Weak/collision-prone markers, `requiresCname` markers and status-only fallbacks are ignored unless the CNAME chain matches that service. Status-only fallbacks are at most **Low** (Review).
   - **Dangling CNAME** — a non-weak service CNAME matches a service suffix and the target has no address, but the target does not qualify for the high-confidence NXDOMAIN rule. **Medium** (Review; **Low** with wildcard DNS).
   - Any dangling CNAME whose external target has no address but does not match a recognized service is flagged for **Review**. CNAME targets that stay inside the host's own registrable domain (for example `www.example.com → missing.example.com`) are noted but stay **Clean**, because they are internal DNS hygiene issues rather than external takeover leads.
5. Wildcard DNS downgrades confidence by one level, so high-confidence matches become Review rather than Confirmed.
6. Host status mapping:
   - `Confirmed` (internal status `vulnerable`) — top match has **High** confidence.
   - `Review` — any lower-confidence match or an unknown dangling CNAME.
   - `Error` — DNS lookup failed, or DNS was disabled and all HTTP probes failed, or the host resolved but all HTTP probes failed. HTTP failures never masquerade as `Clean`.
   - `Clean` — evaluation completed without takeover indicators (including hosts with NODATA/no address and no dangling service CNAME).

`Confirmed` means two independent read-only signals line up (service-specific DNS + a service-specific unclaimed-resource response or no-address target). It is still a detection aid, not proof that a claim can be completed — Takeover Radar never registers, claims or purchases the service. Verify high-confidence findings manually before reporting or acting on them.

### Findings

Creating a finding stores a Caido finding with:

- Reporter: `Takeover Radar`
- Title: `Potential subdomain takeover: <host> (<service>)`
- Dedupe key: `takeover-radar:<host>:<serviceId>` — one finding per host/service pair
- Request evidence: a saved HTTPS/HTTP root probe, falling back to the saved DoH query if the host did not answer

The description includes the service, confidence, detection method, evidence, CNAME chain, resolved addresses, HTTP probe details, remediation and reference link. Creating a finding for a match that already has one reports that the finding already exists instead of duplicating it.

## Fingerprint data and attribution

Service fingerprint definitions in `packages/backend/assets/services.json` are curated from two open sources:

- [`EdOverflow/can-i-take-over-xyz`](https://github.com/EdOverflow/can-i-take-over-xyz), used under the [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/) license. Changes were made: the upstream list was filtered, converted to JSON and extended with CNAME suffix patterns, evidence-strength hints, HTTP status hints and short remediation summaries.
- [`projectdiscovery/nuclei-templates`](https://github.com/projectdiscovery/nuclei-templates) takeover templates, used under the [MIT License](https://github.com/projectdiscovery/nuclei-templates/blob/main/LICENSE.md) (Copyright © 2025 ProjectDiscovery, Inc.). Changes were made: matched response phrases were extracted, weak/generic phrases were separated to require a matching CNAME, and short remediation summaries were added.

The bundled database covers 78 services, including AWS Elastic Beanstalk, AWS S3, Agile CRM, Airee.ru, Anima, Bitbucket, Campaign Monitor, Canny, DigitalOcean, Discourse, Gemfury, GetResponse, Ghost, Hatena Blog, Help Juice, Help Scout, Helprace, JetBrains YouTrack Cloud, LaunchRock, Microsoft Azure, Ngrok, Pantheon, Pingdom, ReadMe.io, Read the Docs, SmartJobBoard, Strikingly, Surge.sh, SurveySparrow, Uberflip, UptimeRobot, WordPress.com, Worksites, GitHub Pages, Heroku, Netlify, Vercel, Shopify, Webflow, Wix, Intercom, Tumblr, Tilda, Landingi, Frontify, Mashery, AfterShip, Aha!, AnnounceKit, Big Cartel, Cargo, Cargo Collective, Clever Cloud, Flexbe, Framer, GitBook, GoHire, GreatPages, HelpDocs, JazzHR, Leadpages, Meteor Galaxy, Pagewiz, Proposify, Redirect.pizza, Short.io, Simplebooklet, SmugMug, Softr, Sprintful, Squadcast, Tave, Teamwork, Better Stack Uptime, Vend, Wasabi, Wishpond and Wufoo — with links to upstream remediation notes where available.

Fingerprint databases change over time; a missing match does not guarantee a host is safe. Treat results as leads, not proof.

## Development

```bash
pnpm install
pnpm lint        # eslint with Caido design-token rules
pnpm typecheck   # tsc / vue-tsc for all packages
pnpm knip        # unused files, exports and dependencies
pnpm build       # shared + backend + frontend + package zip
pnpm watch       # rebuild on change
```

The toolchain versions are pinned in [`mise.toml`](./mise.toml); CI uses the same file.

### Project layout

```text
packages/
  shared/     # Spec contract: API types, events, Result helpers
  backend/    # QuickJS backend: DoH resolver, HTTP prober, scanner, SQLite persistence
  frontend/   # Vue 3 + PrimeVue UI registered as a Caido sidebar page
```

- `packages/shared` defines the `Spec` (`manifestId: "takeover-radar"`) shared by both sides: every RPC function returns a `Result<T>`, and `scan:progress`, `scan:result` and `hosts:changed` are streamed as events.
- `packages/backend` contains the DoH client, the service fingerprint matcher, the worker-pool scan engine, host storage and the findings integration.
- `packages/frontend` subscribes to backend events and renders the controls, scan overview, hosts explorer and detail dialog.

## License

[MIT](./LICENSE) © MNM

## Author

Built by MNM ([@1xPwn](https://github.com/1xPwn)).
