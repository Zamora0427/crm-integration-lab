'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {lab, fixture, layouts, example} = require('./engine.js');
const {custom} = require('./engine.js');
const edit = {source:'HubSpot', event:1, contact:7, origin:'Search', campaign:'Summit',
  mapping:'campaign', fault:'lost'};
test('custom payloads retain their mapping through retry and replay on every source', () => {
  for (const source of Object.keys(layouts)) {
    const sim=lab();
    const first=sim.receive(custom({...edit,source}));
    assert.equal(first.pairs[3].key,'campaign');
    assert.equal(first.data.origin,'Summit');
    assert.equal(first.data.email,'sample7@example.test');
    assert.equal(first.status,'Retry due');
    sim.advance();
    assert.equal(first.status,'Synced');
    assert.equal(sim.replay(first).status,'Duplicate');
    assert.equal(sim.health().writes,1);
    const change={...edit,source,mapping:'native',fault:'ok'};
    assert.equal(sim.receive(custom(change)).status,'Blocked');
    sim.receive(custom({...change,event:2}));
    assert.equal(sim.contacts.get(first.data.email).origin,'Search');
    assert.equal(sim.health().contacts,1);
    assert.equal(sim.health().writes,2);
  }
});
test('sample controls reject arbitrary data, unsafe IDs and unlisted mapping options', () => {
  for(const patch of [{event:0},{event:1000},{contact:1.1},{contact:'7'}, {source:'other'},
    {origin:'user@example.test'}, {campaign:'unlisted'}, {mapping:'__proto__'}, {fault:'other'}]) {
    assert.throws(()=>custom({...edit,...patch}));
  }
});
test('same ID across sources stays independent and exhausted retries never write',()=>{
  const sim=lab();
  sim.receive(custom({...edit,fault:'outage'}));
  sim.receive(custom({...edit,source:'Salesforce',fault:'invalid'}));
  sim.advance();sim.advance();
  assert.deepEqual(sim.events.map(e=>e.status),['Blocked','Failed']);
  assert.equal(sim.health().writes,0);
});

for (const source of Object.keys(layouts)) {
  test(source + ' maps its own field names into a shared contact', () => {
    const sim = lab();
    const event = sim.receive(fixture(source, 'event', 0));
    assert.deepEqual(event.data, {
      email: 'mira@example.test', first_name: 'Mira', last_name: 'Vale', origin: 'Webinar'
    });
    assert.equal(sim.contacts.get(event.data.email).source, source);
    assert.equal(event.status, 'Synced');
  });
}
test('bad envelopes are rejected before intake', () => {
  const sim = lab();
  for (const bad of [{source: 'Other'}, {source: 'HubSpot', id: ''},
    {source: 'HubSpot', id: 'hs', fault: 'other'}]) {
    assert.throws(() => sim.receive(bad), /Invalid envelope/);
  }
  assert.equal(sim.health().received, 0);
});
test('a missing or malformed email never reaches the destination', () => {
  const sim = lab();
  for (const [i, email] of [null, '', 'broken', 'a b@example.test', 1].entries()) {
    const e = fixture('Salesforce', 'e' + i, 0);
    e.body.record.Email = email;
    const result = sim.receive(e);
    assert.equal(result.status, 'Blocked');
    assert.equal(result.trace.length, 0);
  }
  assert.equal(sim.advance(), 0);
  assert.equal(sim.health().writes, 0);
});
test('replaying an event does not advance a pending delivery', () => {
  const sim = lab();
  const first = sim.send('GoHighLevel', 'limit');
  const replay = sim.replay(first);
  assert.equal(replay.status, 'Duplicate');
  assert.equal(sim.health().writes, 0);
  assert.equal(sim.advance(), 1);
  assert.deepEqual(first.trace.map(t => t.at), [0, 2]);
  assert.equal(first.status, 'Synced');
  assert.equal(sim.health().writes, 1);
});
test('a changed payload for a known source and ID is quarantined', () => {
  const sim = lab();
  const input = fixture('HubSpot', 'same', 1);
  const first = sim.receive(input);
  input.body.properties.firstname = 'Changed';
  assert.equal(first.body.properties.firstname, 'Theo');
  assert.equal(sim.receive(input).status, 'Blocked');
  assert.equal(sim.health().writes, 1);
});
test('source scopes the ID, normalized email scopes the contact', () => {
  const sim = lab();
  const first = fixture('Salesforce', 'same', 0);
  first.body.record.Email = ' MIRA@EXAMPLE.TEST ';
  sim.receive(first);
  const changed = fixture('HubSpot', 'same', 0);
  changed.body.properties.hs_source = 'Event';
  const second = sim.receive(changed);
  assert.equal(second.status, 'Synced');
  assert.equal(sim.contacts.size, 1);
  assert.equal(sim.contacts.get('mira@example.test').origin, 'Event');
  assert.equal(sim.health().writes, 2);
});
test('a lost acknowledgement is retried without a second write', () => {
  const sim = lab();
  const first = sim.send('HubSpot', 'lost');
  assert.equal(sim.health().writes, 1);
  assert.equal(first.status, 'Retry due');
  sim.advance();
  assert.match(first.trace[1].result, /Confirmed earlier write/);
  assert.equal(sim.health().writes, 1);
  assert.equal(sim.contacts.size, 1);
  assert.equal(sim.replay(first).status, 'Duplicate');
});
test('a delayed request cannot overwrite a newer intake', () => {
  const sim = lab();
  const first = sim.receive(fixture('HubSpot', 'old', 0, 'limit'));
  const next = sim.receive(fixture('GoHighLevel', 'new', 0));
  sim.advance();
  assert.match(first.trace[1].result, /Kept newer/);
  assert.equal(sim.contacts.get(next.data.email).source, 'GoHighLevel');
  assert.equal(sim.health().writes, 1);
});
test('a return visit updates a known contact', () => {
  const sim = lab();
  const first = sim.send('HubSpot', 'ok');
  sim.send('Salesforce', 'ok', first.data.email);
  assert.equal(sim.contacts.get(first.data.email).origin, 'Return visit');
  assert.equal(sim.health().writes, 2);
  assert.equal(sim.contacts.size, 1);
});
test('503 stops after three attempts, including when replayed', () => {
  const sim = lab();
  const e = sim.send('Salesforce', 'outage');
  sim.advance();
  sim.advance();
  assert.equal(sim.advance(), 0);
  assert.equal(sim.replay(e).status, 'Duplicate');
  assert.deepEqual(e.trace.map(t => t.at), [0, 2, 6]);
  assert.equal(e.status, 'Failed');
  assert.equal(sim.health().next, null);
  assert.equal(sim.health().writes, 0);
});
test('the clock processes only the earliest due batch', () => {
  const sim = lab();
  const down = sim.send('Salesforce', 'outage');
  sim.advance();
  sim.send('HubSpot', 'limit');
  sim.send('GoHighLevel', 'lost');
  assert.equal(sim.advance(), 2);
  assert.equal(down.trace.length, 2);
  assert.equal(sim.health().next, 6);
  assert.equal(sim.advance(), 1);
  assert.equal(sim.health().synced, 2);
});
test('the opening ledger reconciles before and after advancing', () => {
  const sim = example();
  assert.deepEqual(sim.health(), {
    received: 7, synced: 2, waiting: 2, duplicates: 1, failed: 1, blocked: 1,
    contacts: 3, writes: 3, clock: 6, next: 8
  });
  sim.advance();
  const h = sim.health();
  assert.equal(h.synced, 4);
  assert.equal(h.contacts, 4);
  assert.equal(h.writes, 4);
  assert.equal(h.received, h.synced + h.waiting + h.duplicates + h.failed + h.blocked);
});
