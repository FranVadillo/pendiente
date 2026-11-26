const statusText = document.getElementById('status');

// Función central que enviará la letra (de momento solo la muestra en pantalla)
function sendCommand(cmd) {
  statusText.innerText = `Enviado: '${cmd}'`;
  if (navigator.vibrate) {
    navigator.vibrate(25);
  }
}

// Asignar evento táctil rápido a todos los botones normales (con atributo data-cmd)
document.querySelectorAll('button[data-cmd]').forEach(btn => {
  const cmd = btn.getAttribute('data-cmd');

  // touchstart responde al instante en móvil sin esperar a levantar el dedo
  btn.addEventListener('touchstart', (e) => {
    e.preventDefault();
    sendCommand(cmd);
  });

  // Fallback para probar con ratón en el ordenador
  btn.addEventListener('mousedown', () => {
    sendCommand(cmd);
  });
});

// Comportamiento especial para el botón ABAJO ('D' al pulsar, 'd' al soltar)
const btnDown = document.getElementById('btn-down');

btnDown.addEventListener('touchstart', (e) => {
  e.preventDefault();
  sendCommand('D');
});
btnDown.addEventListener('touchend', (e) => {
  e.preventDefault();
  sendCommand('d');
});

// Fallback ratón en PC para ABAJO
btnDown.addEventListener('mousedown', () => sendCommand('D'));
btnDown.addEventListener('mouseup', () => sendCommand('d'));