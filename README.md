# Control de Kilometraje de Vehículos

App web para controlar el kilometraje, el consumo de combustible y el mantenimiento
(cambio de aceite) de un vehículo, con registro de conductores autorizados y
exportación a Excel para seguimiento.

No requiere instalación, servidor ni conexión a internet: es HTML/CSS/JavaScript
puro y guarda todo en el navegador (localStorage), en tu propio equipo.

## Cómo abrir la app

**Opción 1 — la más simple:** doble clic en `index.html` y se abre en tu navegador.

**Opción 2 — si tu navegador bloquea algo al abrir el archivo directamente:**
levanta un servidor local desde esta carpeta y abre la URL que indique:

```bash
python3 -m http.server 8000
# luego abre http://localhost:8000 en el navegador
```

## Primer uso

La primera vez que se abre, la app te guía con un asistente para:
1. Crear la contraseña de administrador.
2. Registrar los datos del vehículo (kilometraje inicial, próximo cambio de
   aceite, intervalo de cambio, capacidad del tanque y combustible actual).
3. Agregar conductores autorizados (opcional, se puede hacer después).

Después puedes reabrir la guía de uso en cualquier momento con el botón
**❓ Ayuda** en la parte superior.

## Qué controla la app

- **Kilometraje y viajes:** cada viaje se registra con conductor, kilometraje
  inicial/final y combustible inicial/final. La app calcula automáticamente el
  kilometraje recorrido, el combustible consumido y el combustible restante.
- **Cambio de aceite:** avisa 500 km antes, luego 250 km antes, y si el cambio
  está vencido muestra **"Su motor corre peligro"** antes de iniciar el viaje.
- **Combustible:** antes de cada viaje indica cuántos km se pueden recorrer con
  el combustible restante (según el rendimiento real de los últimos viajes). La
  barra se pone en **amarillo** al consumirse 25% del tanque y en **rojo** al
  consumirse 50% (ambos umbrales son ajustables en Configuración).
- **Conductores:** cada conductor tiene su número de licencia y fecha de
  vencimiento. Al seleccionarlo en un viaje, la app avisa cuánto falta para que
  venza su licencia (o si ya venció).
- **Administrador:** solo con la contraseña de administrador se pueden agregar o
  editar conductores, cambiar la configuración del vehículo y exportar a Excel.
  El resto de la app (registrar viajes, ver historial) está disponible sin
  contraseña.
- **Exportar a Excel:** el administrador puede descargar toda la base de datos
  (resumen del vehículo, historial de viajes, conductores y cambios de aceite)
  en un archivo `.xls` para darle seguimiento fuera de la app.

## Nota sobre la seguridad de la base de datos

Como es una app 100% local (sin servidor), la contraseña de administrador
protege el acceso *dentro de la app* en el mismo equipo, pero cualquiera con
acceso directo a los archivos del navegador podría, en teoría, ver los datos
guardados. Es adecuado para uso interno en un equipo compartido de confianza;
si se necesita una protección más fuerte (varios equipos, usuarios remotos),
se debe migrar a una versión con servidor y base de datos real.

## Estructura del proyecto

```
index.html          Página principal
css/styles.css       Estilos
js/util.js            Utilidades (fechas, formato, hash de contraseña)
js/storage.js         Lectura/escritura de la base de datos local
js/logic.js           Reglas de negocio (aceite, combustible, licencias)
js/export.js          Generación del archivo Excel
js/app.js             Interfaz y navegación
```
