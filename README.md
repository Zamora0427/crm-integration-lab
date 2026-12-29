# CRM Integration Lab

A CRM saves a contact but its response never arrives. Should the sender try again? This offline simulator shows how to retry without writing a second contact.

**[Download the lab](https://github.com/Zamora0427/crm-integration-lab/archive/refs/heads/main.zip)** · Extract the ZIP and open `index.html` in a modern browser. No installation, credentials or network required.

![Desktop simulator with markers on the selected GoHighLevel delivery, the virtual clock and its queued retry](preview.jpg)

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

## Project scope

This is an independent portfolio exercise with fictional records and simplified Salesforce, HubSpot and GoHighLevel payloads. Responses, receipts and time are simulated in memory. Reloading clears all changes. An actual integration would need authenticated webhooks, persistent transactional storage, provider-specific retry rules and an identity policy for shared email addresses.

This project is inspired by real-world CRM integration challenges, including lost responses, duplicate records and failed webhook deliveries. The examples demonstrate the simulator’s behavior and make no claims about client outcomes.
