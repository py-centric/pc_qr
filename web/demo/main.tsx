import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  encodeQrPayload,
  parseQrPayload,
  QR_PAYLOAD_KINDS,
  QrCode,
  type QrErrorCorrectionLevel,
  type QrPayloadKind,
} from '../src/index';

function DemoApp() {
  const [kind, setKind] = useState<QrPayloadKind>('checkin');
  const [entityId, setEntityId] = useState('za-campus-gate-01');
  const [tenantId, setTenantId] = useState('kloofview-secondary');
  const [signature, setSignature] = useState('ed25519_demo_sig_01');
  const [size, setSize] = useState<number>(260);
  const [ecLevel, setEcLevel] = useState<QrErrorCorrectionLevel>('M');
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
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
            <label>QR Size (px)
              <select aria-label="QR Size" value={size} onChange={(e) => setSize(Number(e.target.value))}>
                {[160, 220, 260, 320].map((px) => <option key={px} value={px}>{px}px</option>)}
              </select>
            </label>
            <label>Error Correction (ECC)
              <select aria-label="Error Correction" value={ecLevel} onChange={(e) => setEcLevel(e.target.value as QrErrorCorrectionLevel)}>
                {(['L', 'M', 'Q', 'H'] as const).map((lvl) => <option key={lvl} value={lvl}>{lvl}</option>)}
              </select>
            </label>
          </div>
          <pre>{encoded.ok ? encoded.value : encoded.error.message}</pre>
          {parsed && <pre>{JSON.stringify(parsed, null, 2)}</pre>}
        </section>
        <section className="card" style={{ justifyItems: 'center', alignContent: 'center' }}>
          <h2 style={{ margin: 0, fontSize: '1rem' }}>Deterministic Vector QR ({size}px, ECC {ecLevel})</h2>
          <QrCode
            value={encoded.ok ? encoded.value : 'pcqr1.invalid'}
            size={size}
            ecLevel={ecLevel}
            fgColor="#0f172a"
            bgColor="#ffffff"
            showDownloadButton
            downloadFilename={`pycentric-${kind}.svg`}
          />
        </section>
      </main>
    </>
  );
}

createRoot(document.getElementById('root')!).render(<DemoApp />);
