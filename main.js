const statusText = document.getElementById('status');
const btnConnect = document.getElementById('btn-connect');

// --- BLUETOOTH (NORDIC UART) ---
const UART_SERVICE_UUID = '6e400001-b5a3-f393-e0a9-e50e24dcca9e';
const UART_TX_CHAR_UUID = '6e400002-b5a3-f393-e0a9-e50e24dcca9e';

let bleDevice = null;
let txCharacteristic = null;
const encoder = new TextEncoder();

// --- PANTALLA COMPLETA Y HORIZONTAL AUTOMÁTICOS ---
async function enterLandscapeFullscreen() {
  try {
    // 1. Pedir pantalla completa si no lo está ya
    if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
      await document.documentElement.requestFullscreen();
    }
    // 2. Bloquear orientación en horizontal (funciona en Chrome Android)
    if (screen.orientation && screen.orientation.lock) {
      await screen.orientation.lock('landscape');
    }
  } catch (err) {
    // Si el navegador o iOS lo bloquea, lo ignora sin dar error
    console.log('Fullscreen/orientación no soportada:', err);
  }
}

// Se activa solo con el primer toque en cualquier parte de la web
document.addEventListener('pointerdown', enterLandscapeFullscreen, { once: true });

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

// --- JOYSTICK VIRTUAL FLOTANTE (CON POINTER EVENTS) ---
const joyZone = document.getElementById('joystick-zone');
const joyBase = document.getElementById('joystick-base');
const joyStick = document.getElementById('joystick-stick');

let activePointerId = null;
let originX = 0;
let originY = 0;

const MAX_RADIUS = 45;
const DEADZONE_X = 20;
const DEADZONE_DOWN = 26;
const THRESHOLD_UP = 40;

let currentDirX = null;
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
    sendCommand(dir, 18);
    repeatTimeout = setTimeout(() => {
      repeatInterval = setInterval(() => {
        sendCommand(dir, 12);
      }, 95);
    }, 220);
  }
}

function resetJoystick() {
  activePointerId = null;
  joyBase.style.display = 'none';
  joyStick.style.transform = 'translate(-50%, -50%)';

  setHorizontalDir(null);
  if (isDownActive) {
    isDownActive = false;
    sendCommand('d', 0);
  }
  upTriggered = false;
}

joyZone.addEventListener('pointerdown', (e) => {
  if (activePointerId !== null) return;
  
  // Captura el dedo al instante para que el navegador no robe el gesto
  joyZone.setPointerCapture(e.pointerId);
  activePointerId = e.pointerId;

  const rect = joyZone.getBoundingClientRect();
  originX = e.clientX;
  originY = e.clientY;

  joyBase.style.left = `${originX - rect.left}px`;
  joyBase.style.top = `${originY - rect.top}px`;
  joyBase.style.display = 'block';
});

joyZone.addEventListener('pointermove', (e) => {
  if (e.pointerId !== activePointerId) return;

  const dx = e.clientX - originX;
  const dy = e.clientY - originY;

  const dist = Math.hypot(dx, dy);
  const clampedDist = Math.min(dist, MAX_RADIUS);
  const angle = Math.atan2(dy, dx);
  const stickX = Math.cos(angle) * clampedDist;
  const stickY = Math.sin(angle) * clampedDist;
  joyStick.style.transform = `translate(calc(-50% + ${stickX}px), calc(-50% + ${stickY}px))`;

  // 1. Eje Horizontal
  if (dx < -DEADZONE_X) {
    setHorizontalDir('L');
  } else if (dx > DEADZONE_X) {
    setHorizontalDir('R');
  } else {
    setHorizontalDir(null);
  }

  // 2. Eje Vertical Abajo
  if (dy > DEADZONE_DOWN && Math.abs(dy) > Math.abs(dx) * 0.8) {
    if (!isDownActive) {
      isDownActive = true;
      sendCommand('D', 15);
    }
  } else if (isDownActive) {
    isDownActive = false;
    sendCommand('d', 0);
  }

  // 3. Eje Vertical Arriba
  if (dy < -THRESHOLD_UP && Math.abs(dy) > Math.abs(dx) * 1.2) {
    if (!upTriggered) {
      upTriggered = true;
      sendCommand('U', 35);
    }
  } else if (dy > -THRESHOLD_UP * 0.6) {
    upTriggered = false;
  }
});

joyZone.addEventListener('pointerup', (e) => {
  if (e.pointerId === activePointerId) resetJoystick();
});

joyZone.addEventListener('pointercancel', (e) => {
  if (e.pointerId === activePointerId) resetJoystick();
});

// --- BOTONES DERECHOS (HOLD Y ROTACIONES) ---
document.querySelectorAll('button[data-cmd]').forEach(btn => {
  const cmd = btn.getAttribute('data-cmd');
  btn.addEventListener('touchstart', (e) => {
    e.preventDefault();
    sendCommand(cmd, 25);
  });
  btn.addEventListener('mousedown', () => sendCommand(cmd, 25));
});