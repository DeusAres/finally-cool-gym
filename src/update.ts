// Aggiornamento della PWA (stesso schema di finally-compress-video):
// - il service worker (Workbox) fa skipWaiting + clientsClaim: appena installato prende il controllo;
// - all'avvio, al ritorno in primo piano e ogni 30 minuti si legge version.txt senza cache;
//   se l'id è diverso si forza l'update del SW e si ricarica la pagina, UNA volta per id (niente loop
//   se la CDN di Pages serve ancora la versione vecchia);
// - durante un allenamento o in esplora non si ricarica: compare un tasto "tocca per aggiornare".

const RELOAD_KEY = 'fcg.reloadFor';

/** Etichetta leggibile: "v0.3.0 · 10/12 19:03" (ora locale della build). */
export function versionLabel() {
  const m = __BUILD_ID__.match(/-(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/);
  if (!m) return `v${__APP_VERSION__}`;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]));
  const p = (n: number) => String(n).padStart(2, '0');
  return `v${__APP_VERSION__} · ${p(d.getDate())}/${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function setupUpdates(isBusy: () => boolean) {
  if (!__PWA__ || import.meta.env.DEV || !('serviceWorker' in navigator)) return;
  if (location.protocol !== 'https:' && location.hostname !== 'localhost') return;
  const sw = navigator.serviceWorker;
  const hadController = !!sw.controller;
  let reg: ServiceWorkerRegistration | undefined;
  let reloading = false;
  let offered = false;

  const reload = () => { if (!reloading) { reloading = true; location.reload(); } };
  const offer = () => {
    if (offered) return;
    offered = true;
    const b = document.createElement('button');
    b.className = 'btn go update-btn';
    b.textContent = 'Nuova versione — tocca per aggiornare';
    b.onclick = reload;
    document.body.appendChild(b);
  };
  const apply = () => (isBusy() ? offer() : reload());

  sw.register('sw.js').then((r) => (reg = r), () => {});
  // primo SW installato: non serve ricaricare; dopo, il cambio di controller = versione nuova
  sw.addEventListener('controllerchange', () => { if (hadController) apply(); });

  const check = async () => {
    if (reloading) return;
    try {
      const r = await fetch(`version.txt?t=${Date.now()}`, { cache: 'no-store' });
      if (!r.ok) return;
      const id = (await r.text()).trim();
      // solo un id valido (un 404 riscritto in index.html non deve sembrare una versione nuova)
      if (!/^\d+\.\d+\.\d+-\d{8}T\d{6}Z$/.test(id) || id === __BUILD_ID__) return;
      await reg?.update().catch(() => {});
      let tried: string | null = null;
      try { tried = sessionStorage.getItem(RELOAD_KEY); } catch { /* storage bloccato */ }
      if (tried === id) return offer();
      try { sessionStorage.setItem(RELOAD_KEY, id); } catch { /* */ }
      // il SW nuovo di solito prende il controllo da solo (controllerchange); se non succede entro 8 s si ricarica comunque
      setTimeout(apply, 8000);
    } catch { /* offline */ }
  };
  check();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
  addEventListener('pageshow', (e) => { if (e.persisted) check(); });
  setInterval(check, 30 * 60 * 1000);
}
