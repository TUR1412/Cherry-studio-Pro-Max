<p align="center"><img src="assets/cherryplus.png" alt="CherryPlus · Cherry Studio Enhanced Edition by TUR1412" width="100%"></p>

<p align="center"><a href="README.md">简体中文</a>　·　<strong>English</strong>　·　<a href="CHANGELOG.md">Changelog</a>　·　<a href="BUILD.md">Build &amp; verification</a></p>

# CherryPlus 3.5.5 · Let the request finish.

**Enhancement author and maintainer: [TUR1412](https://github.com/TUR1412)** · [v3.5.5 source](https://github.com/TUR1412/CherryPlus/tree/v3.5.5) · [Source work in CherryProMax](https://github.com/TUR1412/CherryProMax)

An agent has completed ten steps. On the next one, the model stream cuts out. **You shouldn't have to resubmit the whole task for one missing answer.** Where replay is safe, CherryPlus withdraws the draft and retries the current model step from committed context. When a decision needs your input, it stops and tells you why.

**[Download CherryPlus.exe · Windows x64](https://github.com/TUR1412/CherryPlus/raw/refs/tags/v3.5.5/CherryPlus.exe)**　/　[SHA-256](SHA256SUMS)　/　[Installation](#installation-and-restore)　/　[Report a problem](https://github.com/TUR1412/CherryPlus/issues)

> [!IMPORTANT]
> Only the verified **Cherry Studio 2.2.8 · Windows x64** build is supported. This unofficial, unsigned launcher backs up and patches the installed `resources/app.asar`. It is not a plugin and does not include the full application. Other versions, platforms and unrecognized third-party modifications are unsupported.

## 3.5.5 · Model checks

Choose a model and a key directly in the dialog, then click **检查 #…** (Check). Search by list number, label or the last four characters. A successful single check leaves the dialog open with the check time and latency. Failures show a redacted explanation and troubleshooting tips. A generic 401 does not establish an account ban. A 429 indicates a rate limit, not whether a key is valid.

**Check all models** at the bottom left shows the number of eligible models, the key scope and the number of combinations. Confirm the scope before starting a check with multiple enabled keys. Checks send real requests and may incur charges. **Back** returns to the single check without losing the selection or result.

The local review tab and shortlist are gone. Multi-select deletion in key management is unchanged. [Read the full changelog](CHANGELOG.md)

## One model step, five attempts

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="assets/trace.png">
  <img src="assets/trace.gif" alt="Simulation: the first key receives 503, 522 and 502; the second loses the stream, then yields one complete answer" width="100%">
</picture>

**Illustration, not a speed or success-rate benchmark.** After three failures, the next enabled key takes over. Attempt four ends mid-sentence. The draft is withdrawn and attempt five delivers the answer. [Still image](assets/trace.png)

## Installation and restore

1. Install [official 2.2.8](https://github.com/CherryHQ/cherry-studio/releases/tag/v2.2.8) and .NET Framework 4.8. You need a writable installation directory and at least 1 GB free. Download just the EXE. Check its digest in PowerShell:

   ```powershell
   Get-FileHash .\CherryPlus.exe -Algorithm SHA256
   ```

   ```text
   f2deeec31006eed35dd41657b03494bae416c8579dfbdf85c606f83430b96d39
   ```

2. Save your work and **exit Cherry Studio from the system tray**. Open the EXE, check the version and select **一键安装并打开** (Install and open). The launcher checks the stock files or recognized older patch and its backup, then creates or reuses a desktop shortcut. Cancelling setup leaves the app unchanged.
3. Launch through **Cherry Studio 增强版**. In **Settings → General → Model call retries**, enable retries and check unlimited retries, fast recovery (PVP) and interrupted stream protection. No fallback model is needed.
4. To restore, exit the app and hold **Shift** while opening the enhanced shortcut. Select **还原并打开** (Restore and open). To reapply, use **重新检查** (Recheck). Keep the backup and receipts in `%LOCALAPPDATA%\CherryRetry\originals`.

**Restore before upgrading the official client.** Restoring the app does not undo key imports, deletions, enabled states or preferences. Never copy an older ASAR over a newer client. On unknown builds, choose direct launch to keep the official files.

## Recovery policy

| What happened | With the corresponding features enabled |
| :--- | :--- |
| Busy upstream, CPU overload, recoverable 5xx or broken connection | **Unlimited retries** control persistence. **PVP** controls pacing: about 1 s for the first three retries, then about 2 s. With exponential backoff, retry seven onward can reach 4 s. Provider cooldowns take precedence. |
| Multiple keys | For transient faults, try a key three times including the first attempt, then rotate serially within the same provider and route. Independent calls may still run concurrently. Skip a disabled, deleted or replaced key before dispatch when another eligible key can safely take over. |
| `429` | Rate limits alone never mark a key faulty. Ordinary throttling can rotate keys. Independent-account mode permits early switching only for an explicit per-key cooldown. Shared or uncertain cooldowns still apply. Shared quota or unscoped `insufficient_quota` waits at least 30 s before retrying. |
| Explicitly insufficient balance or invalid key | Mark an attributable balance failure and try the remaining enabled keys at most once each. Explicit invalid-key errors need three independent failures in one hour. Auto-disable is a separate switch. Hard billing refusals, account bans and permission denials stop rotation. |
| Interrupted, empty or stalled output | Withdraw unfinished Markdown and retry the model step. Choose 1, 3, 5 or 10 minutes without progress (default 5); heartbeats do not reset the clock. Empty-response recovery has its own switch. A length or safety stop is not an empty answer. |
| Missing model or incompatible tool protocol | Distinguish transient routing failures from invalid paths. On a recognized Responses tool capability mismatch, try other keys only when replay is safe on the same route and protocol. Never drop tools or silently change the default protocol. |

The retry card separates **waiting, planned switch and actual dispatch**. Expand it to see up to six recent attempts. Unverified pools are shown as unknown. Additional status codes and provider-specific text rules allow adjustments; stop rules take priority.

> [!WARNING]
> Unlimited does not mean guaranteed. A retry can cost more or yield different output. User cancellation, provider instructions not to retry, safety refusals, irreparable configuration errors and potentially executed, pending-approval or ambiguous tools stop replay. The client cannot undo remote actions.

## Key and protocol management

Open **Settings → Model services → Provider → API key management**. Use only authorized keys and respect your provider's policy on rotation.

- **一键导入 · Import**: paste one key per line or select a UTF-8 TXT file, up to 1,000 entries and 1 MB per batch. Input is masked. Review counts for new, duplicate and invalid entries and choose whether new keys start enabled. Import appends without overwriting labels, order or state. It does not contact a provider to test keys.
- **Search and navigation** support labels, last four characters, diagnoses, `#` list positions and `@` enabled-pool positions. Use the last-start bookmark to locate a key. Click its number and choose 从这里轮询 to set a new starting position.
- **Manage** handles flagged entries in the active filter. Manual selections can span pages and include unflagged entries. Changing a management filter clears the selection. Review the counts before confirming. Changed entries are skipped. **Deletion is irreversible.**
- **Authentication diagnostics** distinguish explicit account restrictions from unconfirmed 401 responses. A restriction can trigger a red flag and optional auto-disable only with reliable attribution to a stored entry. Diagnostics send no extra probes.
- **History**: re-enabling a key or observing recovery moves it to an amber historical badge, no longer a current fault. Clear the record manually without changing the key or its enabled state.
- **Protocols**: preview source and destination hosts and default changes for Chat Completions and Responses. Existing destination addresses are retained. Preset, model-bound and unverifiable endpoints are skipped on removal. A model-specific override can outrank the default. Avoid concurrent edits while saving.

<details>
<summary><strong>When might I still need to intervene?</strong></summary>

- **New settings missing**: check for an old process in the tray. Open the enhanced shortcut with Shift held to verify what is installed.
- **No immediate switch**: cooldowns, an unknown pool, explicit overrides or a route-bound tool continuation can prevent switching. Process-local deadlines can survive resubmission.
- **Disappearing draft**: only completed output is committed. Preview is capped at the latest 65,536 UTF-16 code units. The step buffer stops around 64 MiB or 120,000 events. Turning off protection restores native streaming, but already displayed output cannot safely be replayed automatically.
- **Reporting a bug**: send versions, error category, HTTP status, synthetic reproduction and switch states only. Do not post keys, full URLs, headers, raw logs, databases, chat content or unredacted screenshots.

</details>

## Which repository do I need?

| Goal | Repository | Ownership |
| :--- | :--- | :--- |
| Download the launcher, inspect the patch or run regression tests | [CherryPlus](https://github.com/TUR1412/CherryPlus) (this repository) | Independent enhancements by TUR1412 |
| Compare source with upstream and prepare reviewable changes | [CherryProMax](https://github.com/TUR1412/CherryProMax) | TUR1412's fork; `main` tracks upstream and feature branches hold individual changes |
| Download the official app or inspect its original code | [Cherry Studio](https://github.com/CherryHQ/cherry-studio) | CherryHQ and the original contributors |

**Use this repository's tags to see what shipped.** A branch name does not imply a completed source port, and a patch release does not imply upstream acceptance. Start with [the 3.5.5 retry wrapper](https://github.com/TUR1412/CherryPlus/blob/v3.5.5/modules/retry.cjs), [key import and management](https://github.com/TUR1412/CherryPlus/blob/v3.5.5/modules/key-batch.cjs) or [offline regressions](https://github.com/TUR1412/CherryPlus/blob/v3.5.5/verify-quick-review.cjs).

## Project and license

[Cherry Studio](https://github.com/CherryHQ/cherry-studio/tree/v2.2.8) is developed by CherryHQ and its contributors. The application icon and upstream integration code belong to their original authors. This independent project is not endorsed by CherryHQ. Modifications and redistribution are covered by [AGPL-3.0](LICENSE). [Build, verification limits and source](BUILD.md).
