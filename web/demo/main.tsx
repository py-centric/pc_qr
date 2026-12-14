import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  encodeQrPayload,
  parseQrPayload,
  QR_PAYLOAD_KINDS,
  QrCode,
  type QrPayloadKind,
} from '../src/index';

function DemoApp() {
  const [kind, setKind] = useState<QrPayloadKind>('checkin');
  const [entityId, setEntityId] = useState('za-campus-gate-01');
  const [tenantId, setTenantId] = useState('kloofview-secondary');
  const [signature, setSignature] = useState('ed25519_demo_sig_01');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [calm, setCalm] = useState<boolean>(() => {
    try { return window.localStorage.getItem('pycentric_calm_mode') === 'true'; } catch { return false; }
  });

  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  useEffect(() => {
    document.documentElement.dataset.calm = calm ? 'true' : 'false';
    try { window.localStorage.setItem('pycentric_calm_mode', String(calm)); } catch {}
  }, [calm]);

  const encoded = useMemo(() => {
    return encodeQrPayload(
      { kind, id: entityId.trim() || 'demo', iat: Math.floor(Date.now() / 1000), tenantId },
      signature.trim() || 'sig_demo',
    );
  }, [kind, entityId, tenantId, signature]);

  const parsed = useMemo(() => (encoded.ok ? parseQrPayload(encoded.value) : null), [encoded]);

  return (
    <>
      <header className="demo-bar">
        <div>
          <strong style={{ fontSize: '1.1rem' }}>@pycentric/qr</strong>
          <div style={{ fontSize: '0.82rem', color: 'var(--muted)' }}>
            Signed Compact Payload Codec (`pcqr1`), SVG Generator &amp; Verifier
          </div>
        </div>
        <div className="demo-controls">
          <button type="button" className="demo-btn" onClick={() => setCalm((c) => !c)} aria-pressed={calm}>
            {calm ? 'Calm: On' : 'Calm'}
          </button>
          <button type="button" className="demo-btn" onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}>
            {theme === 'dark' ? 'Light Mode' : 'Obsidian Dark'}
          </button>
        </div>
      </header>
      <main>
        <section className="card">
          <h2 style={{ margin: 0, fontSize: '1rem' }}>Payload Builder</h2>
          <label>Kind
            <select value={kind} onChange={(e) => setKind(e.target.value as QrPayloadKind)}>
              {QR_PAYLOAD_KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
            </select>
          </label>
          <label>Entity ID
            <input value={entityId} onChange={(e) => setEntityId(e.target.value)} />
          </label>
          <label>Tenant ID
            <input value={tenantId} onChange={(e) => setTenantId(e.target.value)} />
          </label>
          <label>Signature Token
            <input value={signature} onChange={(e) => setSignature(e.target.value)} />
          </label>
          <pre>{encoded.ok ? encoded.value : encoded.error.message}</pre>
          {parsed && <pre>{JSON.stringify(parsed, null, 2)}</pre>}
        </section>
        <section className="card" style={{ justifyItems: 'center', alignContent: 'center' }}>
          <h2 style={{ margin: 0, fontSize: '1rem' }}>Deterministic Vector QR</h2>
          <QrCode
            value={encoded.ok ? encoded.value : 'pcqr1.invalid'}
            size={260}
            showDownloadButton
            downloadFilename={`pycentric-${kind}.svg`}
          />
        </section>
      </main>
    </>
  );
}

createRoot(document.getElementById('root')!).render(<DemoApp />);
