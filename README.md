# CRM Integration Lab

A CRM saves a contact but its response never arrives. Should the sender try again? This offline simulator shows how to retry without writing a second contact.

![AZ · Business Automation Playbooks · CRM Integration Lab](banner.svg)

**[Download Interactive Demo](https://github.com/Zamora0427/crm-integration-lab/raw/refs/heads/main/demo.zip)** · Unzip and open `crm-integration-lab.html`. Choose **Quick tour** to jump to each control. The sample runs locally with fictional data.

**[Download the lab](https://github.com/Zamora0427/crm-integration-lab/archive/refs/heads/main.zip)** · Extract the ZIP and open `index.html` in a modern browser. No installation, credentials or network required.

![Desktop simulator with markers on the selected GoHighLevel delivery, the virtual clock and its queued retry](preview.jpg)

## Reusable solution: reliable CRM handoffs

**When to use it:** A form, CRM or automation sends leads to another system. Retries create duplicates, records go missing after a timeout, or older updates overwrite newer data.

**What to adapt:** Reuse the field-normalization and retry/receipt patterns in [engine.js](engine.js) and the acceptance cases in [engine.test.js](engine.test.js). The lab demonstrates the logic against an in-memory destination; it is not itself a live CRM connector.

### Implementation worksheet

Fill in these values before building the real integration. Keep credentials in an approved secret store, never in this worksheet.

| Input | Example starting point |
| --- | --- |
| Source and destination | GoHighLevel form submission → HubSpot contact |
| Event identity | Source system + tenant + immutable webhook event ID |
| Contact identity | Source contact ID crosswalk; normalized email only if safe for the business |
| Field mapping | Email, first name, last name, original source; preserve existing owner and consent |
| Retry and recovery | Retry transient failures with provider-aware backoff; reconcile uncertain writes; hold exhausted attempts |
| Evidence | Event ID, sanitized trace, destination record ID, status, timestamps and attempt count |

### Implementation steps

1. Inventory current integrations, owner rules, consent requirements, field mappings and webhook signatures. Capture a redacted fixture and baseline counts.
2. Build a provider adapter that authenticates and validates inbound requests, maps fields, and stores event identity and payload hash in a durable transactional store. Reject conflicting replays.
3. Resolve contacts using an approved identity rule. Use the destination's supported idempotency or upsert mechanism; if a write result is uncertain, reconcile it before retrying. Preserve ownership and newer updates.
4. Implement bounded retries, honor provider rate-limit guidance, quarantine permanent failures, and create a review queue. Keep personally identifiable information and secrets out of logs.
5. Test using disposable contacts in a sandbox with outbound messaging disabled. Compare source events, destination records, retries and unresolved failures. Run a limited approved rollout with monitoring and a rollback switch.

### Copy-and-paste implementation prompt

Paste the following into your preferred coding assistant after downloading the lab. Replace bracketed placeholders. It is a standalone sample prompt, not a connected AI feature; no paid AI API is required by the lab.

```text
Help me build a reliable CRM lead handoff from [source CRM/form]
to [destination CRM] using [existing integration platform or stack].
The problem is lost leads, duplicate contacts and unclear retry outcomes.

Inspect this lab's engine and tests as a design reference. Start in
planning mode. Use current official provider documentation to confirm
webhook authentication, field names, event IDs, upserts, retry limits
and permission requirements. Ask for missing business rules rather than
guessing. Do not request or expose API keys or customer records.

Return a field mapping, event/contact identity strategy, architecture,
durable deduplication and receipt storage, bounded retry policy,
manual review flow, and a test plan. Clearly explain what must change
from the simulator for the selected production systems. Preserve
existing ownership and channel consent; prevent stale updates.

Build a sandbox-only implementation using redacted fixtures. Test
duplicate replay, timeout after a committed write, rate limit,
persistent outage, invalid payload and delayed updates. Show the
before/after record counts and unresolved events. Produce an install
guide, monitoring checklist and rollback plan. Do not enable live
webhooks, publish workflows, send messages or modify real records
until I approve the tested implementation.
```

### Acceptance checklist

- Same event is delivered twice: one logical write.
- Destination saves but response is lost: reconcile the existing record before retrying; no duplicate.
- A newer update arrives first: older intake cannot overwrite it.
- Invalid payload, identity conflict or exhausted retries: visible manual review without silent loss.
- A real test record is traceable end to end; synthetic tests alone do not establish production readiness.

## Trace a lost response

1. Open **GoHighLevel · gh-107**. Compare **Payload** with **Field map**. The response timed out, yet **Contacts** already shows Eli among three contacts.
2. Choose **Advance 2s**. The simulator retries two deliveries together.
3. Compare the traces. Salesforce recovers from a rate limit and creates Iris. GoHighLevel finds the receipt for Eli’s earlier write.
4. Open **Contacts** again. There are four contacts and four writes. The two retries added just one write.
5. Check the second attempt for **gh-107**, then choose **Replay event**. The duplicate counter increases and the write count stays at four.

![Mobile inspector highlighting four contacts, four writes and the confirmed earlier write](retry.jpg)

## Try a different failure

- **Send webhook** → **HubSpot** → **Persistent outage**. Advance twice. The third failed attempt stops delivery.
- Select **Missing email** to see validation block a webhook before the first attempt.
- Pick **Successful delivery** and update an existing contact from another source. A new event ID allows the update. The normalized email keeps the contact count steady.
- **Reset** restores the seven original deliveries.

## Edit a fictional delivery

1. Open **Send webhook** and turn on **Edit sample payload and mapping**. Select HubSpot, event 1 and contact 7. The number creates an address under `example.test`. Choose **Search** and **Summit**. Preview the source payload.
2. Map **Campaign** to the destination origin. Choose **Timeout after write** and send. Inspect the field map, advance the clock and check **Contacts**. The retry confirms the earlier write.
3. Resend the same source and event number with the original source mapping. The simulator blocks the conflicting data. Change the event number to 2 and resend to update the same contact.

The controls accept only numbered examples and preset values. The mapping applies to that delivery and its replays. Changing the simulated failure alone cannot bypass an existing receipt.

## How it works

```mermaid
flowchart LR
  A[Mock CRM webhook] --> B[Map and normalize fields]
  B --> C{Source and ID seen?}
  C -->|Yes| D[Skip replay or block conflict]
  C -->|No| E{Valid email?}
  E -->|No| F[Block before delivery]
  E -->|Yes| G[Simulate delivery]
  G -->|Accepted| H[Check receipt and upsert by email]
  H -->|Response lost| I{Attempts left?}
  G -->|429 or 503| I
  I -->|Yes| J[Wait 2 or 4 virtual seconds]
  J --> G
  I -->|No| K[Stop and show failure]
  H -->|Acknowledged| L[Mark synced]
```

`engine.js` separates event identity from contact identity. A repeated source and ID with changed mapped fields is blocked. A delayed write cannot replace a newer intake for the same email. The health strip counts delivery outcomes, while **Contacts** counts unique people and writes. Advancing the clock processes only the next due batch.

## Verify locally

Run `node --test engine.test.js` with Node.js 20 or newer. The tests cover all three mappings, replay, conflict, stale writes, validation, retry timing, lost responses and count reconciliation. No packages are required.

## Example scope

This is an independent portfolio exercise with fictional records and simplified Salesforce, HubSpot and GoHighLevel payloads. Responses, receipts and time are simulated in memory. Reloading clears all changes. An actual integration would need authenticated webhooks, persistent transactional storage, provider-specific retry rules and an identity policy for shared email addresses.

This example is inspired by real-world CRM integration challenges, including lost responses, duplicate records and failed webhook deliveries. The examples demonstrate the simulator’s behavior and make no claims about client outcomes.

## Check the download

In the full project folder, run `python -m unittest -v test_demo` with Python 3.10 or newer. It compares the single-file demo with the source and checks the tour links. After editing the included files, run `python test_demo.py --build` to refresh the ZIP. No dependencies or network connection are needed.

## Related playbooks

- [Follow the duplicate through ownership rules](https://github.com/Zamora0427/crm-lead-routing-engine) · CRM Lead Routing
- [See how a clean lead changes deal stage](https://github.com/Zamora0427/revops-automation-lab) · RevOps Automation Lab
