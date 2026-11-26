const statusText = document.getElementById('status');
const btnConnect = document.getElementById('btn-connect');

// --- BLUETOOTH (NORDIC UART) ---
const UART_SERVICE_UUID = '6e400001-b5a3-f393-e0a9-e50e24dcca9e';
const UART_TX_CHAR_UUID = '6e400002-b5a3-f393-e0a9-e50e24dcca9e';

let bleDevice = null;
let txCharacteristic = null;
const encoder = new TextEncoder();

btnConnect.addEventListener('click', async () => {
  if (bleDevice && bleDevice.gatt.connected) {
    bleDevice.gatt.disconnect();
    return;
  }

  try {
    statusText.innerText = 'Buscando...';
    bleDevice = await navigator.bluetooth.requestDevice({
      filters: [{ services: [UART_SERVICE_UUID] }]
    });

    bleDevice.addEventListener('gattserverdisconnected', onDisconnected);

    statusText.innerText = 'Conectando...';
    const server = await bleDevice.gatt.connect();
    const service = await server.getPrimaryService(UART_SERVICE_UUID);
    txCharacteristic = await service.getCharacteristic(UART_TX_CHAR_UUID);

    btnConnect.innerText = '🟢 Conectado';
    btnConnect.style.backgroundColor = '#4caf50';
    statusText.innerText = 'Listo para jugar';
  } catch (error) {
    console.error(error);
    statusText.innerText = 'Error / Cancelado';
  }
});

function onDisconnected() {
  txCharacteristic = null;
  btnConnect.innerText = '🔵 Conectar';
  btnConnect.style.backgroundColor = '#2196f3';
  statusText.innerText = 'Desconectado';
}

async function sendCommand(cmd, vibDuration = 20) {
  statusText.innerText = `Cmd: '${cmd}'`;
  if (vibDuration > 0 && navigator.vibrate) {
    navigator.vibrate(vibDuration);
  }

  if (txCharacteristic) {
    try {
      await txCharacteristic.writeValueWithoutResponse(encoder.encode(cmd));
    } catch (err) {
      console.error(err);
    }
  }
}

// --- JOYSTICK VIRTUAL FLOTANTE ---
const joyZone = document.getElementById('joystick-zone');
const joyBase = document.getElementById('joystick-base');
const joyStick = document.getElementById('joystick-stick');

let activeTouchId = null;
let originX = 0;
let originY = 0;

const MAX_RADIUS = 45;     // Recorrido visual máximo del stick
const DEADZONE_X = 22;     // Píxeles para activar izquierda/derecha
const DEADZONE_DOWN = 28;  // Píxeles para activar bajada rápida
const THRESHOLD_UP = 42;   // Píxeles para hard drop (más alto para evitar accidentes)

let currentDirX = null;    // 'L', 'R' o null
let isDownActive = false;
let upTriggered = false;

let repeatTimeout = null;
let repeatInterval = null;

function stopHorizontalRepeat() {
  clearTimeout(repeatTimeout);
  clearInterval(repeatInterval);
  repeatTimeout = null;
  repeatInterval = null;
}

function setHorizontalDir(dir) {
  if (currentDirX === dir) return;
  currentDirX = dir;
  stopHorizontalRepeat();

  if (dir) {
    sendCommand(dir, 18); // Primer paso inmediato
    // Repetición automática tras mantener 220ms (estilo DAS/ARR de Tetris)
    repeatTimeout = setTimeout(() => {
      repeatInterval = setInterval(() => {
        sendCommand(dir, 12);
      }, 95);
    }, 220);
  }
}

function resetJoystick() {
  activeTouchId = null;
  joyBase.style.display = 'none';
  joyStick.style.transform = 'translate(-50%, -50%)';

  setHorizontalDir(null);
  if (isDownActive) {
    isDownActive = false;
    sendCommand('d', 0);
  }
  upTriggered = false;
}

joyZone.addEventListener('touchstart', (e) => {
  e.preventDefault();
  if (activeTouchId !== null) return;

  const touch = e.changedTouches[0];
  activeTouchId = touch.identifier;

  const rect = joyZone.getBoundingClientRect();
  originX = touch.clientX;
  originY = touch.clientY;

  joyBase.style.left = `${originX - rect.left}px`;
  joyBase.style.top = `${originY - rect.top}px`;
  joyBase.style.display = 'block';
});

joyZone.addEventListener('touchmove', (e) => {
  e.preventDefault();
  if (activeTouchId === null) return;

  // Buscar el dedo asignado al joystick (por si pulsas botones con la otra mano a la vez)
  let touch = null;
  for (let i = 0; i < e.changedTouches.length; i++) {
    if (e.changedTouches[i].identifier === activeTouchId) {
      touch = e.changedTouches[i];
      break;
    }
  }
  if (!touch) return;

  const dx = touch.clientX - originX;
  const dy = touch.clientY - originY;

  // Limitar visualmente el stick dentro del círculo
  const dist = Math.hypot(dx, dy);
  const clampedDist = Math.min(dist, MAX_RADIUS);
  const angle = Math.atan2(dy, dx);
  const stickX = Math.cos(angle) * clampedDist;
  const stickY = Math.sin(angle) * clampedDist;
  joyStick.style.transform = `translate(calc(-50% + ${stickX}px), calc(-50% + ${stickY}px))`;

  // 1. Eje Horizontal (Izquierda / Derecha)
  if (dx < -DEADZONE_X) {
    setHorizontalDir('L');
  } else if (dx > DEADZONE_X) {
    setHorizontalDir('R');
  } else {
    setHorizontalDir(null);
  }

  // 2. Eje Vertical Abajo (Soft Drop continuo)
  if (dy > DEADZONE_DOWN && Math.abs(dy) > Math.abs(dx) * 0.8) {
    if (!isDownActive) {
      isDownActive = true;
      sendCommand('D', 15);
    }
  } else if (isDownActive) {
    isDownActive = false;
    sendCommand('d', 0);
  }

  // 3. Eje Vertical Arriba (Hard Drop único por tirón)
  if (dy < -THRESHOLD_UP && Math.abs(dy) > Math.abs(dx) * 1.2) {
    if (!upTriggered) {
      upTriggered = true;
      sendCommand('U', 35);
    }
  } else if (dy > -THRESHOLD_UP * 0.6) {
    upTriggered = false; // Rearma al volver al centro
  }
});

joyZone.addEventListener('touchend', (e) => {
  for (let i = 0; i < e.changedTouches.length; i++) {
    if (e.changedTouches[i].identifier === activeTouchId) {
      resetJoystick();
      break;
    }
  }
});

joyZone.addEventListener('touchcancel', resetJoystick);

// --- BOTONES DERECHOS (HOLD Y ROTACIONES) ---
document.querySelectorAll('button[data-cmd]').forEach(btn => {
  const cmd = btn.getAttribute('data-cmd');
  btn.addEventListener('touchstart', (e) => {
    e.preventDefault();
    sendCommand(cmd, 25);
  });
  btn.addEventListener('mousedown', () => sendCommand(cmd, 25));
});