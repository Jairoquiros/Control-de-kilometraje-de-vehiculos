/* storage.js — "base de datos" local del vehículo (persistida en localStorage) */
(function () {
  const KEY = 'ckv_data_v1';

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

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return defaultData();
      const parsed = JSON.parse(raw);
      const d = defaultData();
      return {
        config: Object.assign({}, d.config, parsed.config || {}),
        drivers: Array.isArray(parsed.drivers) ? parsed.drivers : [],
        trips: Array.isArray(parsed.trips) ? parsed.trips : [],
        oilChanges: Array.isArray(parsed.oilChanges) ? parsed.oilChanges : [],
        fuelRefills: Array.isArray(parsed.fuelRefills) ? parsed.fuelRefills : [],
      };
    } catch (e) {
      console.error('No se pudieron leer los datos guardados, se usará una base vacía.', e);
      return defaultData();
    }
  }

  function save(data) {
    localStorage.setItem(KEY, JSON.stringify(data));
  }

  window.App = window.App || {};
  window.App.Storage = { load, save, defaultData, KEY };
})();
