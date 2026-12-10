import test from 'node:test';
import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';
import { createTreeLoader } from '../dist/index.js';

const branch = id => ({ id, label: id, hasChildren: true });
const children = node => node.children;
const turn = () => new Promise(resolve => setImmediate(resolve));
function observed(promise) {
  const result = { status: 'pending' };
  promise.then(value => Object.assign(result, { status: 'resolved', value }), error => Object.assign(result, { status: 'rejected', error }));
  return result;
}

test('loader validates initial and returned node identities before exposing any new nodes', async () => {
  const invalid = [new Set([branch('iterable')]), [null], [{ id: 1, label: 'numeric' }], [{ id: 'missing-label' }], [branch('duplicate'), branch('duplicate')]];
  for (const nodes of invalid) assert.throws(() => createTreeLoader({ nodes, children }), TypeError);
  const parent = branch('parent');
  let response;
  const loader = createTreeLoader({ nodes: [parent], children, loadChildren: async () => response });
  try {
    for (const nodes of invalid) {
      response = Array.isArray(nodes) ? [{ id: 'candidate', label: 'Candidate' }, ...nodes] : nodes;
      assert.equal(await loader.load(parent), false);
      assert.equal(loader.state(parent), 'error');
      assert.equal(loader.has('candidate'), false);
      assert.equal(loader.children(parent), undefined);
    }
    response = [];
    assert.equal(await loader.load(parent), true);
    assert.equal(loader.state(parent), 'loaded');
    assert.deepEqual(loader.children(parent), []);
  } finally { loader.destroy(); }
});

test('a missing provider is silent and requests for pending or loaded nodes settle without another call', async () => {
  const node = branch('root'), events = [];
  const absent = createTreeLoader({ nodes: [node], children, onChange: (_, state) => events.push(state), onError: () => assert.fail('No request was started') });
  try {
    assert.equal(await absent.load(node), false);
    assert.equal(absent.state(node), 'idle');
    assert.deepEqual(events, []);
  } finally { absent.destroy(); }
  const requests = [];
  const loader = createTreeLoader({ nodes: [node], children, loadChildren: (_, { signal }) => new Promise(resolve => requests.push({ signal, resolve })) });
  try {
    const first = loader.load(node);
    const duplicate = observed(loader.load(node));
    await turn();
    assert.deepEqual(duplicate, { status: 'resolved', value: false });
    assert.equal(requests.length, 1);
    requests[0].resolve([]);
    assert.equal(await first, true);
    const cached = observed(loader.load(node));
    await turn();
    assert.deepEqual(cached, { status: 'resolved', value: false });
    assert.equal(requests.length, 1);
    assert.deepEqual(getEventListeners(requests[0].signal, 'abort'), []);
    assert.equal(loader.state(node), 'loaded');
  } finally { loader.destroy(); }
});

test('successful and rejected requests release abort subscriptions and destroy clears cached and failed branches', async () => {
  const a = branch('a'), b = branch('b'), requests = [];
  const failure = new Error('offline');
  const loader = createTreeLoader({ nodes: [a, b], children, loadChildren: (node, { signal }) => { requests.push([node, signal]); return node === a ? Promise.resolve([{ id: 'child', label: 'Child' }]) : Promise.reject(failure); } });
  try {
    assert.equal(await loader.load(a), true);
    assert.equal(await loader.load(b), false);
    assert.equal(loader.state(a), 'loaded');
    assert.equal(loader.state(b), 'error');
    assert.ok(loader.get('child'));
    assert.deepEqual(requests.map(([, signal]) => getEventListeners(signal, 'abort').length), [0, 0]);
    loader.destroy();
    assert.equal(loader.state(a), 'idle');
    assert.equal(loader.state(b), 'idle');
    assert.equal(loader.children(a), undefined);
    assert.equal(loader.get('child'), undefined);
  } finally { loader.destroy(); }
});

test('destruction during validation or an error notification cannot publish obsolete children or errors', async () => {
  for (const phase of ['validation', 'error']) {
    const parent = branch('parent'), child = { id: 'child', label: 'Child' }, events = [], errors = [];
    let loader;
    loader = createTreeLoader({ nodes: [parent],
      children: node => { if (node === child && phase === 'validation') loader.destroy(); return node.children; },
      loadChildren: async () => { if (phase === 'error') throw new Error('offline'); return [child]; },
      onChange: (node, state) => { events.push([node.id, state]); if (state === 'error') loader.destroy(); },
      onError: (_, error) => errors.push(error),
    });
    try {
      assert.equal(await loader.load(parent), false);
      assert.deepEqual(events, phase === 'error' ? [['parent', 'loading'], ['parent', 'error']] : [['parent', 'loading']]);
      assert.deepEqual(errors, []);
      assert.equal(loader.has('child'), false);
      assert.equal(loader.children(parent), undefined);
      assert.equal(loader.state(parent), 'idle');
    } finally { loader.destroy(); }
  }
});

test('observer error reporting cannot interrupt a retry and successful commit', async () => {
  const parent = branch('parent'), child = { id: 'child', label: 'Child' }, seen = [];
  let attempt = 0;
  const loader = createTreeLoader({ nodes: [parent], children,
    loadChildren: async () => { if (++attempt === 1) throw new Error('offline'); return [child]; },
    onChange: (_, state) => { seen.push(state); throw new Error('render'); },
    onError: () => { throw new Error('report'); },
    onObserverError: () => { throw new Error('observer report'); },
  });
  try {
    assert.equal(await loader.load(parent), false);
    assert.equal(await loader.load(parent), true);
    assert.deepEqual(seen, ['loading', 'error', 'loading', 'loaded']);
    assert.equal(loader.get('child'), child);
    assert.deepEqual(loader.children(parent), [child]);
  } finally { loader.destroy(); }
});
