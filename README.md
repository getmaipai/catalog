<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/getmaipai/.github/main/brand/maipai-brand-logo-dark.png">
    <img src="https://raw.githubusercontent.com/getmaipai/.github/main/brand/maipai-brand-logo-light.png" alt="MaiPai" width="360">
  </picture>
</p>

<h3 align="center">The MaiPai package catalog.</h3>

<p align="center">

[Documentation](docs/dev.md) · [Releases](https://github.com/getmaipai/catalog/releases) · [Sponsor](https://github.com/sponsors/JesseWebDotCom)

</p>

Every plugin, skill, app, companion, integration, model, wake word,
voice, and theme for your hub and robot, in one signed catalog you review
and install with one click.

Nothing here phones home. Every package is public source, and a hub installs only what the signed index lists.

![Diagram: a package goes from pull request through the check and scorecard, is packed and hashed, the index is signed offline with two root keys, published to GitHub Pages, and verified by the hub against the two public keys it pins.](docs/images/signing.svg)

## Status

Pre-1.0. The tooling is built and the first release, v0.1.0, is signed and published. Packages in `plugins/`, `skills/`, `apps/`, `voices/` and the other kind folders each have one manifest format.

## What lives here

- One directory per package under `plugins/`, `skills/`, `apps/`, `companions/`, `integrations/`, `models/`, `wakewords/` and `voices/`.
- `tools/`: lint, pack, sign, index and scorecard, and the `check` command a contributor runs before proposing a package.

## Contributing

This is the one repo in the org that accepts pull requests. Every merge needs a signed copyright assignment (`ASSIGNMENT.md`) and a green CI run. Read [CONTRIBUTING.md](CONTRIBUTING.md) first, then [AGENTS.md](AGENTS.md) for the layout and how to scaffold a package that reaches bronze.

## Documentation

- [Contributing](CONTRIBUTING.md): the assignment, then the gate every pull request passes.
- [Developer docs](docs/dev.md): the design record, root keys and signing.
- [Tools](tools/README.md): every tool and its flags.
- Found a bug? Open an issue on this repo.

## How it was built

MaiPai Catalog was built with the help of AI. All code is tested and scanned before release.

## Sponsor

MaiPai is free and open source. Sponsorships pay for the hardware and time it takes to build and test it. [Sponsor on GitHub](https://github.com/sponsors/JesseWebDotCom).

<details>
<summary>Legal notice</summary>

MaiPai is open-source software for personal, self-hosted, non-commercial use by you and your household. It is not affiliated with, endorsed by, or sponsored by any platform it can connect to. All product names and trademarks belong to their respective owners. You are responsible for complying with the terms and laws that apply to you and the services you access.

</details>

Code and documentation are licensed under [AGPL-3.0](LICENSE).
