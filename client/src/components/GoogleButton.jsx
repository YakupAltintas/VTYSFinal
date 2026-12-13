import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';

// Google Identity Services betiği bir kez yüklenir.
let gisPromise;
function loadGis() {
  gisPromise ??= new Promise((resolve, reject) => {
    if (window.google?.accounts?.id) return resolve(window.google);
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => resolve(window.google);
    s.onerror = () => { gisPromise = undefined; reject(new Error('Google betiği yüklenemedi')); };
    document.head.appendChild(s);
  });
  return gisPromise;
}

let configPromise;
const getClientId = () => (configPromise ??= api.get('/auth/config').then((r) => r.data.googleClientId).catch(() => null));

/**
 * "Google ile devam et" düğmesi. Sunucuda GOOGLE_CLIENT_ID tanımlı değilse hiçbir şey göstermez.
 * onCredential: Google'ın verdiği kimlik belirteciyle (ID token) çağrılır.
 */
export default function GoogleButton({ onCredential, text = 'continue_with' }) {
  const box = useRef(null);
  const cb = useRef(onCredential);
  cb.current = onCredential;
  const [clientId, setClientId] = useState(undefined);

  useEffect(() => { getClientId().then(setClientId); }, []);

  useEffect(() => {
    if (!clientId) return;
    let alive = true;
    loadGis().then((google) => {
      if (!alive || !box.current) return;
      google.accounts.id.initialize({
        client_id: clientId,
        callback: (resp) => cb.current(resp.credential),
        ux_mode: 'popup',
        context: 'signin',
      });
      box.current.innerHTML = '';
      google.accounts.id.renderButton(box.current, {
        type: 'standard', theme: 'outline', size: 'large', shape: 'pill', text, locale: 'tr',
        width: Math.min(box.current.clientWidth || 320, 400),
      });
    }).catch(() => {});
    return () => { alive = false; };
  }, [clientId, text]);

  if (!clientId) return null;
  return (
    <>
      <div className="google-btn" ref={box} />
      <div className="auth-divider"><span>veya e-posta ile</span></div>
    </>
  );
}
