/* storage.js — "base de datos" del vehículo.
   Guarda en localStorage (por dispositivo) salvo que la app esté corriendo
   como Artifact publicado con la capacidad "artifact" habilitada: en ese
   caso los datos se guardan en un archivo compartido (data/db.json) del
   propio Artifact, así que todos los dispositivos que abren el mismo link
   leen y escriben la misma base de datos. */
(function () {
  const KEY = 'ckv_data_v1';
  const SHARED_PATH = 'data/db.json';

  let artifactCap = null;   // namespace de window.claude.use('artifact'), si aplica
  let sharedMode = false;   // true = hay una sola base de datos compartida entre dispositivos

  function defaultData() {
    return {
      config: {
        vehicleName: '',
        plate: '',
        tankCapacity: 40,        // litros — capacidad de referencia del tanque
        oilIntervalKm: 5000,     // cada cuántos km toca cambio de aceite
        nextOilChangeKm: 0,      // kilometraje objetivo del próximo cambio
        currentKm: 0,            // último kilometraje conocido del vehículo
        currentFuel: 0,          // litros restantes actuales
        fuelYellowPct: 0.25,     // fracción del tanque consumida -> aviso amarillo
        fuelRedPct: 0.50,        // fracción del tanque consumida -> aviso rojo
        adminSalt: '',
        adminHash: '',
        firstRunDone: false,
      },
      drivers: [],   // {id, name, license, licenseExpiry}
      trips: [],     // {id, dateISO, driverId, driverName, startKm, endKm, distance,
                     //  startFuel, endFuel, fuelConsumed, consumption, fuelRemaining,
                     //  oilAlertAtStart, licenseAlertAtStart}
      oilChanges: [], // {id, dateISO, km, note}
      fuelRefills: [], // {id, dateISO, driverId, driverName, amountRequested, amountAdded,
                        //  fuelBefore, fuelAfter, capped, oilAlertAtStart, licenseAlertAtStart}
    };
  }

  function normalize(parsed) {
    const d = defaultData();
    parsed = parsed || {};
    return {
      config: Object.assign({}, d.config, parsed.config || {}),
      drivers: Array.isArray(parsed.drivers) ? parsed.drivers : [],
      trips: Array.isArray(parsed.trips) ? parsed.trips : [],
      oilChanges: Array.isArray(parsed.oilChanges) ? parsed.oilChanges : [],
      fuelRefills: Array.isArray(parsed.fuelRefills) ? parsed.fuelRefills : [],
    };
  }

  function readLocal() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return null;
      return normalize(JSON.parse(raw));
    } catch (e) {
      console.error('No se pudieron leer los datos guardados localmente.', e);
      return null;
    }
  }

  function cacheLocal(data) {
    try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { /* almacenamiento no disponible: se ignora */ }
  }

  async function fetchShared() {
    try {
      const res = await fetch(SHARED_PATH, { cache: 'no-store' });
      if (!res.ok) return null; // aún no existe (primera vez que se usa este link)
      return normalize(await res.json());
    } catch (e) {
      return null;
    }
  }

  // Detecta si esta página corre dentro de un Artifact publicado con la
  // capacidad "artifact" concedida. Si no, sigue funcionando 100% local
  // (localStorage), igual que siempre.
  async function detectSharedMode() {
    try {
      if (window.claude && typeof window.claude.use === 'function') {
        const cap = await window.claude.use('artifact');
        if (cap && typeof cap.publish === 'function') {
          artifactCap = cap;
          sharedMode = true;
        }
      }
    } catch (e) {
      // sin capacidad disponible: se sigue en modo local
    }
  }

  // Reemplaza a load(): ahora es async porque en modo compartido hay que
  // pedir el archivo de datos antes de poder mostrar la app.
  async function init() {
    await detectSharedMode();
    if (sharedMode) {
      const shared = await fetchShared();
      if (shared) { cacheLocal(shared); return shared; }
      // todavía no hay archivo compartido (primer uso desde cualquier
      // dispositivo): se arranca con lo último guardado en este navegador,
      // o con una base vacía, y el primer save() lo publica para todos.
      return readLocal() || defaultData();
    }
    return readLocal() || defaultData();
  }

  // Reemplaza a save(): siempre cachea localmente; en modo compartido además
  // publica el archivo compartido. Devuelve { ok } o, si falla, un motivo
  // que la interfaz puede mostrarle al usuario.
  async function save(data) {
    cacheLocal(data);
    if (!sharedMode) return { ok: true };

    try {
      await artifactCap.publish({ [SHARED_PATH]: JSON.stringify(data) });
      return { ok: true };
    } catch (err) {
      const code = err && err.code;
      if (code === 'conflict') {
        // otro dispositivo guardó primero: se trae la versión más reciente
        const latest = await fetchShared();
        return { ok: false, conflict: true, latest: latest || data };
      }
      if (code === 'not_writer' || code === 'not_granted') {
        return { ok: false, readOnly: true, code };
      }
      return { ok: false, code: code || 'error', message: (err && err.message) || 'Sin conexión.' };
    }
  }

  function isShared() { return sharedMode; }

  window.App = window.App || {};
  window.App.Storage = { init, save, defaultData, isShared, KEY };
})();
