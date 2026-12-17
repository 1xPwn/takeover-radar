# Takeover Radar

**Subdomain takeover detection for [Caido](https://caido.io).**

Takeover Radar keeps a live list of the hostnames in your project and audits them for dangling DNS records and HTTP fingerprints that point to unclaimed third-party services — so you can spot a takeover before someone else does.

## Features

- **History import** — pull every unique hostname out of your Caido HTTP history in one click, optionally limited to your Caido scope.
- **Manual host lists** — paste one hostname or URL per line; entries are normalized, deduplicated and validated with a cap of 20,000 hosts.
- **DNS-over-HTTPS** — resolve CNAME chains up to five hops and detect NXDOMAIN on the hostname or on the final CNAME target.
- **HTTP fingerprinting** — probe the root URL over HTTPS with an HTTP fallback and match status, title, server and body signatures against a bundled database of 46 third-party services.
- **Wildcard detection** — test random labels in each registrable zone so wildcard DNS entries lower confidence instead of flooding you with false positives.
- **Confidence model** — combines dangling CNAMEs, service CNAME suffixes, fingerprint matches and wildcard results into `high`, `medium` and `low` confidence matches.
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
4. Watch live progress in the **Scan overview**: hosts needing attention are counted as **Vulnerable** and **Review**.
5. Filter the table by status or search by hostname, service or CNAME target. Click a row to open the detail dialog with DNS evidence, HTTP probe results, matched fingerprints, remediation guidance and reference documentation.
6. Press the flag button on a matching host (or **Create finding** in the detail dialog) to report it through Caido's findings system.

Host statuses:

| Status | Meaning |
| --- | --- |
| `Unscanned` | Host has been added but not audited yet |
| `Clean` | Scan ran and found no takeover indicators |
| `Review` | A match needs manual verification — typically a dangling CNAME without a known service signature or a low-confidence match |
| `Vulnerable` | At least one high-confidence takeover match was found |
| `Error` | DNS failed and every HTTP probe failed, so the host could not be evaluated |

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

1. If DNS is enabled, resolve the CNAME chain (up to 5 hops) and the final address records. NXDOMAIN on the hostname or on the final CNAME target is recorded, and the registrable zone is tested for wildcard DNS.
2. If the host or CNAME target is NXDOMAIN, HTTP probes are skipped to avoid pointless requests.
3. Otherwise, send a root `GET` over HTTPS and fall back to HTTP if the HTTPS probe fails.
4. Matches are produced by:
   - **Dangling CNAME (NXDOMAIN)** — the service is a known NXDOMAIN-prone service (or has an empty response fingerprint) and the final CNAME target returns NXDOMAIN. High confidence when the CNAME matches the service suffix; wildcard DNS downgrades it one level.
   - **HTTP fingerprint** — the response body/title matches a service signature. High confidence when the CNAME target also matches the service; medium when only the fingerprint matches; weak or status-only fingerprints are rated lower.
   - **Dangling CNAME** — a CNAME points at a known service suffix but the target is not NXDOMAIN. Rated medium (low with wildcard DNS).
5. Wildcard DNS downgrades confidence by one level. A dangling CNAME with no recognized service is flagged for **Review**.
6. The host status is `Vulnerable` when the top match has high confidence, `Review` when there are matches or a dangling CNAME, `Error` when DNS and all HTTP probes fail, and `Clean` otherwise.

### Findings

Creating a finding stores a Caido finding with:

- Reporter: `Takeover Radar`
- Title: `Potential subdomain takeover: <host> (<service>)`
- Dedupe key: `takeover-radar:<host>:<serviceId>` — one finding per host/service pair
- Request evidence: a saved HTTPS/HTTP root probe, falling back to the saved DoH query if the host did not answer

The description includes the service, confidence, detection method, evidence, CNAME chain, resolved addresses, HTTP probe details, remediation and reference link. Creating a finding for a match that already has one reports that the finding already exists instead of duplicating it.

## Fingerprint data and attribution

Service fingerprint definitions in `packages/backend/assets/services.json` are curated from [`EdOverflow/can-i-take-over-xyz`](https://github.com/EdOverflow/can-i-take-over-xyz), used under the [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/) license. Changes were made: the upstream list was filtered, converted to JSON and extended with CNAME suffix patterns, confidence hints, HTTP status hints and short remediation summaries. The bundled database covers 46 services — AWS Elastic Beanstalk, AWS S3, Agile CRM, Airee.ru, Anima, Bitbucket, Campaign Monitor, Canny, DigitalOcean, Discourse, Gemfury, GetResponse, Ghost, Hatena Blog, Help Juice, Help Scout, Helprace, JetBrains YouTrack Cloud, LaunchRock, Microsoft Azure, Ngrok, Pantheon, Pingdom, ReadMe.io, Read the Docs, SmartJobBoard, Strikingly, Surge.sh, SurveySparrow, Uberflip, UptimeRobot, WordPress.com, Worksites, GitHub Pages, Heroku, Netlify, Vercel, Shopify, Webflow, Wix, Intercom, Tumblr, Tilda, Landingi, Frontify and Mashery — with links to the upstream remediation notes where available.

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
