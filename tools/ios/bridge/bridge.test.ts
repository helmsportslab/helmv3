// Runtime check for the bridge client. Compile with tsc, then run the output with node.
import { HelmBridge, BridgeError, isEnvelope, type Transport } from './helm-bridge';

const sent: string[] = [];
const transport: Transport = { post: (m) => sent.push(m) };
const bridge = new HelmBridge(transport, 200);

function assert(cond: unknown, msg: string): void {
  if (!cond) {
    console.error('FAIL', msg);
    process.exit(1);
  }
}

async function main(): Promise<void> {
  // handshake resolves capabilities
  const hello = bridge.hello('2026.12.12');
  const req = JSON.parse(sent[0] ?? '{}');
  assert(req.method === 'bridge.hello' && req.v === 1, 'hello request shape');
  bridge.receive(
    JSON.stringify({
      v: 1,
      kind: 'response',
      id: req.id,
      ok: true,
      result: { bridge: 1, build: 11, os: '27.2', capabilities: ['coreHapticsV1', 'nativeChromeV1'] },
    }),
  );
  const caps = await hello;
  assert(caps.has('nativeChromeV1') && !bridge.has('widgetsV1'), 'capabilities negotiated');

  // errors map to BridgeError
  const p = bridge.call('haptic.play', { name: 'success' });
  const r2 = JSON.parse(sent[1] ?? '{}');
  bridge.receive(
    JSON.stringify({ v: 1, kind: 'response', id: r2.id, ok: false, error: { code: 'unsupported', message: 'no engine' } }),
  );
  try {
    await p;
    assert(false, 'should have rejected');
  } catch (e) {
    assert(e instanceof BridgeError && e.code === 'unsupported', 'error mapped');
  }

  // events reach listeners; unsubscribe works
  let got = 0;
  const off = bridge.on('tab.selected', (e) => {
    got += e.reselect ? 10 : 1;
  });
  const ev = JSON.stringify({ v: 1, kind: 'event', name: 'tab.selected', payload: { tab: 'home', reselect: false } });
  bridge.receive(ev);
  off();
  bridge.receive(ev);
  assert(got === 1, 'event delivered once, then unsubscribed');

  // junk and foreign versions are dropped
  bridge.receive('not json');
  bridge.receive(JSON.stringify({ v: 2, kind: 'event', name: 'x', payload: {} }));
  assert(!isEnvelope({ v: 2, kind: 'event', name: 'x', payload: {} }), 'foreign version rejected');

  // timeouts reject
  try {
    await bridge.call('sheet.dismiss', { id: 'a' });
    assert(false, 'should time out');
  } catch (e) {
    assert(e instanceof BridgeError && e.code === 'timeout', 'timeout mapped');
  }

  // no transport -> unsupported
  try {
    await new HelmBridge(null).call('haptic.play', { name: 'tap' });
    assert(false, 'should be unsupported');
  } catch (e) {
    assert(e instanceof BridgeError && e.code === 'unsupported', 'browser fallback signalled');
  }
  console.log('bridge ok');
}

void main();
