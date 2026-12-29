'use strict';
const byId = id => document.getElementById(id);
const modes = [...document.querySelectorAll('.modes button')];
const filter = byId('filter');
const colors = {'Retry due': 'gold', Synced: 'green', Blocked: 'red', Failed: 'red', Duplicate: 'gray'};
const icons = {
  Salesforce: '<path fill="currentColor" d="M5 17a5 5 0 0 1 0-10 6 6 0 0 1 10-1 5 5 0 0 1 7 5 5 5 0 0 1-5 6 5 5 0 0 1-7 1 4 4 0 0 1-5-1"/>',
  HubSpot: '<path d="M4 5l11 8V4m0 9-7 7"/><g fill="currentColor"><circle cx="4" cy="5" r="1.6"/><circle cx="15" cy="4" r="1.5"/><circle cx="15" cy="13" r="4"/><circle cx="8" cy="20" r="1"/></g>',
  GoHighLevel: '<path stroke="#ffbc4c" d="M4 19V9M1 12l3-3 3 3"/><path stroke="#70daac" d="M12 19V3M9 6l3-3 3 3"/><path stroke="#79b9f2" d="M20 19v-7m-3 3 3-3 3 3"/>'
};
const escapeText = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const icon = source => '<span class="symbol ' + source +
  '"><svg viewBox="0 0 24 24" aria-hidden="true">' + icons[source] + '</svg></span>';
const badge = event => '<span class="badge ' + colors[event.status] + '">' + event.status + '</span>';
const label = event => event.source + ' · ' + event.id;
const stamp = seconds => 'T+' + String(seconds).padStart(2, '0') + 's';
let sim = Integration.example(), active = sim.events[0], mode = 0;
const matches = event => !filter.value || event.status === filter.value;

function paintHealth() {
  const h = sim.health();
  const stats = [['Received', h.received, ''], ['Synced', h.synced, 'green'],
    ['Queued', h.waiting, 'gold'], [h.duplicates === 1 ? 'Duplicate' : 'Duplicates', h.duplicates, 'gray'],
    ['Blocked', h.blocked, 'red'], ['Failed', h.failed, 'red']];
  byId('health').innerHTML = stats.map(([name, n, color]) =>
    '<div><b class="' + color + '">' + n + '</b><span>' + name + '</span></div>').join('');
  byId('time').textContent = stamp(h.clock);
  const due = sim.events.filter(e => e.due === h.next).length;
  byId('advance').textContent = h.next === null ? 'No retries due' :
    'Advance ' + (h.next - h.clock) + 's · Retry ' + due;
  byId('advance').disabled = h.next === null;
}

function paintList() {
  const list = byId('list');
  const items = sim.events.filter(matches);
  list.replaceChildren();
  if (!items.length) list.textContent = 'No matches. The inspector keeps your last selection.';
  for (const event of items) {
    const row = document.createElement('button');
    row.className = 'event';
    row.setAttribute('aria-pressed', event === active);
    row.innerHTML = icon(event.source) + '<span class="sender">' + event.source +
      '<small>' + escapeText(event.id) + ' · #' + event.number + '</small></span>' + badge(event);
    row.onclick = () => {
      active = event;
      for (const item of list.children) item.setAttribute('aria-pressed', item === row);
      inspect();
      reveal();
    };
    list.append(row);
  }
}

function showFields() {
  const rows = active.pairs.map(({key, column, value}) =>
    '<tr><td>' + key + '</td><td aria-hidden="true">→</td><td>' + column +
    '</td><td>' + (value ? escapeText(value) : '<em class="red">Missing</em>') + '</td></tr>');
  return '<table><thead><tr><th>Source</th><th></th><th>Target</th><th>Value</th></tr></thead><tbody>' +
    rows.join('') + '</tbody></table>';
}
function showContacts() {
  const {contacts, writes} = sim.health();
  const rows = Array.from(sim.contacts.values(), c => '<tr><td>' + escapeText(c.email) +
    '</td><td>' + c.source + '</td><td>#' + c.number + '</td></tr>');
  return '<p>' + contacts + ' unique contacts · ' + writes + ' writes across all events</p>' +
    '<table><thead><tr><th>Email</th><th>Last source</th><th>Event</th></tr></thead><tbody>' +
    rows.join('') + '</tbody></table>';
}
function inspect() {
  const event = active;
  byId('identity').innerHTML = icon(event.source) + '<div><strong>' + escapeText(label(event)) +
    '</strong><small>Event #' + event.number + ' · Arrived ' + stamp(event.at) + '</small></div>' + badge(event);
  modes.forEach((el, i) => el.setAttribute('aria-pressed', mode === i));
  const {source, id, body} = event;
  byId('detail').innerHTML = mode === 0 ? showFields() : mode === 1 ?
    '<pre>' + escapeText(JSON.stringify({source, id, body}, null, 2)) + '</pre>' : showContacts();
  let trace = event.trace.map(step => '<li><time>' + stamp(step.at) + '</time>' + step.result + '</li>').join('');
  if (event.reason) trace += '<li>' + event.reason + '</li>';
  if (event.due !== null) trace += '<li class="gold"><time>' + stamp(event.due) +
    '</time>Retry queued · Advance the clock to run it.</li>';
  if (event.status === 'Failed') trace += '<li class="red">Retry limit reached. Investigate the outage.</li>';
  byId('attempts').innerHTML = '<h3>Delivery trace <small>' + event.trace.length +
    ' of 3 attempts</small></h3><ol>' + trace + '</ol>';
  byId('message').textContent = 'Event ' + event.number + ', ' + event.status +
    '. ' + sim.health().waiting + ' waiting to retry.';
}
function reveal() {
  if (matchMedia('(max-width: 820px)').matches) {
    byId('inspector').focus({preventScroll: true});
    byId('inspector').scrollIntoView({block: 'start'});
  }
}
function paint() {
  paintHealth();
  paintList();
  inspect();
}
function select(event) {
  active = event;
  mode = 0;
  filter.value = '';
  byId('list').scrollTop = 0;
  paint();
  reveal();
}

for (const name of Object.keys(Integration.layouts)) byId('source').add(new Option(name, name));
for (const [value, label] of Object.entries(Integration.faults)) byId('fault').add(new Option(label, value));
for (const value of Integration.origins) byId('origin').add(new Option(value, value));
for (const value of Integration.campaigns) byId('campaign').add(new Option(value, value));
function sampleInput() {
  return Integration.custom({
    source: byId('source').value, event: byId('eventNumber').valueAsNumber,
    contact: byId('sampleNumber').valueAsNumber, origin: byId('origin').value,
    campaign: byId('campaign').value, mapping: byId('mapping').value, fault: byId('fault').value
  });
}
function preview() {
  const edit = byId('custom').checked;
  byId('editor').hidden = byId('editor').disabled = !edit;
  byId('quick').hidden = edit;
  byId('contact').disabled = edit || byId('fault').value === 'invalid';
  if (byId('contact').disabled) byId('contact').value = '';
  if (!edit) return;
  try {
    const {source, id, body, mapping} = sampleInput();
    const origin = Integration.mapFields({source, body, mapping}).pairs[3];
    byId('mapPreview').textContent = id + ' · ' + origin.key + ' → origin · ' + origin.value;
    byId('rawPreview').textContent = JSON.stringify({source, id, body}, null, 2);
  } catch (error) {
    byId('mapPreview').textContent = error.message;
    byId('rawPreview').textContent = '';
  }
}
byId('sender').oninput = byId('sender').onchange = preview;
byId('new').onclick = () => {
  byId('contact').replaceChildren(new Option('New fictional contact', ''));
  for (const email of sim.contacts.keys()) byId('contact').add(new Option('Update ' + email, email));
  preview();
  byId('compose').showModal();
};
byId('cancel').onclick = () => byId('compose').close();
byId('sender').onsubmit = event => {
  event.preventDefault();
  const selected = byId('custom').checked ? sim.receive(sampleInput()) :
    sim.send(byId('source').value, byId('fault').value, byId('contact').value);
  byId('compose').close();
  select(selected);
};
filter.onchange = () => {
  active = sim.events.find(matches) || active;
  paintList();
  inspect();
};
modes.forEach((button, i) => button.onclick = () => { mode = i; inspect(); });
byId('replay').onclick = () => select(sim.replay(active));
byId('reset').onclick = () => {
  sim = Integration.example();
  byId('sender').reset();
  select(sim.events[0]);
};
byId('advance').onclick = () => {
  const now = sim.health().next;
  const batch = sim.events.filter(e => e.due === now);
  sim.advance();
  if (!batch.includes(active)) active = batch[0] || active;
  if (!matches(active)) filter.value = '';
  paint();
};
paint();
