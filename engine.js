/* Three deliberately simplified webhook shapes and one in-memory destination. */
(function (root) {
  'use strict';
  const layouts = {
    Salesforce: ['Email', 'FirstName', 'LastName', 'LeadSource'],
    HubSpot: ['email', 'firstname', 'lastname', 'hs_source'],
    GoHighLevel: ['email', 'firstName', 'lastName', 'source']
  };
  const columns = ['email', 'first_name', 'last_name', 'origin'];
  const faults = {
    ok: 'Successful delivery',
    limit: 'Rate limit once',
    lost: 'Timeout after write',
    outage: 'Persistent outage',
    invalid: 'Missing email'
  };
  const samples = [
    ['Mira', 'Vale', 'Webinar'], ['Theo', 'Reed', 'Referral'],
    ['Nell', 'Park', 'Event'], ['Sol', 'Grove', 'Trial'],
    ['Iris', 'Snow', 'Demo'], ['Eli', 'Finch', 'Search']
  ];
  function fixture(source, id, sample, fault = 'ok', tag = '') {
    if (!Object.hasOwn(layouts, source) || !Object.hasOwn(faults, fault)) {
      throw new Error('Choose a known source and scenario');
    }
    const [first, last, origin] = samples[sample];
    const email = fault === 'invalid' ? '' : first.toLowerCase() + tag + '@example.test';
    const fields = [email, first, last, origin];
    const row = Object.fromEntries(layouts[source].map((k, i) => [k, fields[i]]));
    const body = source === 'HubSpot' ? {properties: row} :
      source === 'Salesforce' ? {record: row} : {contact: row};
    return {source, id, body, fault};
  }

  const origins = ['Webinar', 'Referral', 'Event', 'Trial', 'Demo', 'Search'];
  const campaigns = ['Spring', 'Summit', 'Launch'];
  function custom({source, event, contact, origin, campaign, mapping, fault}) {
    const number = n => Number.isInteger(n) && n >= 1 && n <= 999;
    if (!number(event) || !number(contact) || !origins.includes(origin) ||
        !campaigns.includes(campaign) || !['native', 'campaign'].includes(mapping)) {
      throw new Error('Use sample numbers 1–999 and the listed fields.');
    }
    const input = fixture(source, 'test-' + event, (contact - 1) % samples.length, fault);
    const row = Object.values(input.body)[0];
    row[layouts[source][0]] = fault === 'invalid' ? '' : 'sample' + contact + '@example.test';
    row[layouts[source][3]] = origin;
    row.campaign = campaign;
    return {...input, mapping};
  }

  function mapFields({source, body, mapping = 'native'}) {
    if (!['native', 'campaign'].includes(mapping)) throw new Error('Unknown field map');
    const item = source === 'HubSpot' ? body?.properties :
      source === 'Salesforce' ? body?.record : body?.contact;
    const keys = [...layouts[source]];
    if (mapping === 'campaign') keys[3] = 'campaign';
    const pairs = keys.map((key, i) => {
      const raw = item?.[key];
      const clean = typeof raw === 'string' ? raw.trim() : '';
      return {key, column: columns[i], value: i === 0 ? clean.toLowerCase() : clean};
    });
    const data = Object.fromEntries(pairs.map(p => [p.column, p.value]));
    const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email);
    return {pairs, data, valid};
  }

  // Delay from the last failed attempt, in virtual seconds.
  const backoff = [2, 4];
  function lab() {
    const events = [];
    const contacts = new Map();
    const seen = new Map();
    const receipts = new Map();
    let clock = 0, sequence = 0, writes = 0;
    function save(event) {
      const {key, data, number} = event;
      if (receipts.has(key)) return 'Confirmed earlier write';
      const prior = contacts.get(data.email);
      if (prior && prior.number > number) return 'Kept newer contact';
      contacts.set(data.email, {...data, number, source: event.source});
      receipts.set(key, number);
      writes++;
      return prior ? 'Updated contact' : 'Created contact';
    }
    function deliver(event) {
      event.due = null;
      const n = event.trace.length + 1;
      const once = n === 1;
      let result;
      if (event.fault === 'outage') result = '503 · Service unavailable';
      else if (once && event.fault === 'limit') result = '429 · Rate limited';
      else if (once && event.fault === 'lost') {
        save(event);
        result = 'Timeout · Response lost after write';
      } else {
        result = '200 · ' + save(event);
        event.status = 'Synced';
      }
      event.trace.push({at: clock, result});
      if (event.status === 'Synced') return;
      if (n > backoff.length) event.status = 'Failed';
      else {
        event.status = 'Retry due';
        event.due = clock + backoff[n - 1];
      }
    }
    function receive(input) {
      const {source, id, body, fault = 'ok', mapping = 'native'} = structuredClone(input);
      if (!Object.hasOwn(layouts, source) || !Object.hasOwn(faults, fault) ||
          typeof id !== 'string' || !id.trim()) throw new Error('Invalid envelope');
      const key = JSON.stringify([source, id]);
      const mapped = mapFields({source, body, mapping});
      const event = {...mapped, source, id, body, key, fault, mapping, number: ++sequence,
        due: null, at: clock, trace: [], reason: ''};
      events.unshift(event);
      const original = seen.get(key);
      if (original) {
        const identical = JSON.stringify(original.data) === JSON.stringify(event.data);
        event.status = identical ? 'Duplicate' : 'Blocked';
        event.reason = (identical ? 'Same mapped fields as ' : 'ID reused with different fields from ') +
          'event ' + original.number + '. No write attempted.';
      } else {
        seen.set(key, event);
        if (!mapped.valid) {
          event.status = 'Blocked';
          event.reason = 'A valid email is required. Correct it at the source and send a new ID.';
        } else deliver(event);
      }
      return event;
    }
    function pending() {
      return events.filter(e => e.due !== null)
        .sort((a, b) => a.due - b.due || a.number - b.number);
    }
    function advance() {
      const queue = pending();
      if (!queue.length) return 0;
      clock = queue[0].due;
      const batch = queue.filter(event => event.due === clock);
      batch.forEach(deliver);
      return batch.length;
    }
    function send(source, fault, existingEmail = '') {
      const ordinal = sequence + 1;
      if (existingEmail && fault !== 'invalid') {
        const prior = contacts.get(existingEmail);
        if (!prior) throw new Error('Unknown contact');
        const payload = fixture(source, 'lab-' + ordinal, 0, fault);
        const row = Object.values(payload.body)[0];
        const fields = [prior.email, prior.first_name, prior.last_name, 'Return visit'];
        layouts[source].forEach((field, i) => { row[field] = fields[i]; });
        return receive(payload);
      }
      return receive(fixture(source, 'lab-' + ordinal, ordinal % samples.length, fault, '+' + ordinal));
    }
    function replay(event) {
      const {source, id, body, fault, mapping} = event;
      return receive({source, id, body, fault, mapping});
    }
    function health() {
      const count = status => events.filter(e => e.status === status).length;
      return {received: events.length, synced: count('Synced'), waiting: count('Retry due'),
        duplicates: count('Duplicate'), failed: count('Failed'), blocked: count('Blocked'),
        contacts: contacts.size, writes, clock, next: pending()[0]?.due ?? null};
    }
    return {events, contacts, health, receive, send, replay, advance};
  }

  function example() {
    const sim = lab();
    const first = sim.receive(fixture('Salesforce', 'sf-101', 0));
    sim.receive(fixture('HubSpot', 'hs-102', 1, 'outage'));
    sim.advance();
    sim.advance();
    sim.receive(fixture('GoHighLevel', 'gh-103', 2, 'invalid'));
    sim.replay(first);
    sim.receive(fixture('HubSpot', 'hs-105', 3));
    sim.receive(fixture('Salesforce', 'sf-106', 4, 'limit'));
    sim.receive(fixture('GoHighLevel', 'gh-107', 5, 'lost'));
    return sim;
  }
  const api = {lab, example, layouts, faults, fixture, mapFields, custom, origins, campaigns};
  if (typeof module !== 'undefined') module.exports = api;
  else root.Integration = api;
})(globalThis);
