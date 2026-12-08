// Keyboard + mouse state for STORMBREAK CUP v3. One shared object: the
// simulation reads it, the game loop clears the edge-triggered keys each
// frame. Keys held down stay in `keys`, so the world can measure how long X
// (shot charge) or Space (through-ball) has been held, and `pressed` carries
// the one-frame edges (T for tactics, R to replay, Space to take a set piece).
export function newInput() {
  return {
    keys: new Set(), // currently held, lowercased e.key
    pressed: new Set(), // pressed since the last clear, edge-triggered
    mouse: { x: 0, y: 0, down: false, clicked: false, clickX: 0, clickY: 0 },
  };
}

export function bindInput(input, canvas) {
  const keyName = (e) => {
    const k = e.key.toLowerCase();
    return k === ' ' ? 'space' : k;
  };
  window.addEventListener('keydown', (e) => {
    const k = keyName(e);
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
    if (!e.repeat) input.pressed.add(k);
    input.keys.add(k);
  });
  window.addEventListener('keyup', (e) => input.keys.delete(keyName(e)));
  window.addEventListener('blur', () => input.keys.clear());
  canvas.addEventListener('mousemove', (e) => {
    const r = canvas.getBoundingClientRect();
    input.mouse.x = (e.clientX - r.left) * (canvas.width / r.width);
    input.mouse.y = (e.clientY - r.top) * (canvas.height / r.height);
  });
  canvas.addEventListener('mousedown', (e) => {
    const r = canvas.getBoundingClientRect();
    const x = (e.clientX - r.left) * (canvas.width / r.width);
    const y = (e.clientY - r.top) * (canvas.height / r.height);
    input.mouse.down = true;
    input.mouse.clicked = true;
    input.mouse.clickX = x;
    input.mouse.clickY = y;
  });
  window.addEventListener('mouseup', () => { input.mouse.down = false; });
}

// Movement direction from WASD / arrow keys, normalised to length 1.
export function moveDir(input) {
  let x = 0, y = 0;
  const k = input.keys;
  if (k.has('a') || k.has('arrowleft')) x -= 1;
  if (k.has('d') || k.has('arrowright')) x += 1;
  if (k.has('w') || k.has('arrowup')) y -= 1;
  if (k.has('s') || k.has('arrowdown')) y += 1;
  if (x !== 0 && y !== 0) { x *= Math.SQRT1_2; y *= Math.SQRT1_2; }
  return { x, y };
}

export function clearEdges(input) {
  input.pressed.clear();
  input.mouse.clicked = false;
}
