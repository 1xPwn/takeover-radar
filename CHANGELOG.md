# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.1] - 2026-12-30

### Added

- Initial public release of Takeover Radar: subdomain takeover detection for Caido
- Compact two-panel workspace with separate cards, a tighter gap, slimmer panel padding and a condensed scan overview
- Host management for manual entry and one-click import of unique hostnames from project HTTP history
- Caido scope filtering for imports and scans, with an option to disable scope-only mode
- DNS-over-HTTPS resolution of CNAME chains up to five hops, including NXDOMAIN detection on the hostname and on the final CNAME target
- Wildcard DNS detection per registrable zone to downgrade false positives
- HTTP root probing over HTTPS with HTTP fallback, capturing status, title, server and content type
- 78 service fingerprint definitions curated from `can-i-take-over-xyz` and `nuclei-templates`, covering 57 vulnerable services and 21 edge-case services
- Confidence model combining dangling CNAME detection, service fingerprint matching, CNAME target matching and wildcard signals
- Background scan engine with configurable concurrency, request timeout and live progress events
- Scan controls for scanning all hosts or only selected hosts, cancelling an active scan and rescanning individual hosts
- Hosts explorer with search, status filter, pagination, selection, sorting by severity and detail dialog with DNS/HTTP evidence, notes and remediation guidance
- Findings integration with one deduplicated finding per host/service pair and a saved request as evidence
- CSV and JSON export of the visible hosts
- Configurable DoH provider: Cloudflare, Google Public DNS or a custom endpoint URL
- Persistent host list and settings stored in Caido's local plugin database
- Caido context-menu actions for adding hosts from request rows, request panes and response panes, plus command-palette actions
- Dark-theme UI built with Vue 3, PrimeVue and Caido design tokens

### Notes

- Initial public version. Earlier development builds are not part of the public release history.
- Fingerprint data is derived from [`EdOverflow/can-i-take-over-xyz`](https://github.com/EdOverflow/can-i-take-over-xyz) under CC BY 4.0 and [`projectdiscovery/nuclei-templates`](https://github.com/projectdiscovery/nuclei-templates) under the MIT License. See the README for attribution details.
