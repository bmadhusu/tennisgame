// On-screen joystick and swing button. Produces the same -1/0/1 directions as the keyboard.
const DEAD_ZONE = 0.25; // Ignore tiny thumb movements near the centre.
const DIAGONAL = Math.sin(Math.PI / 8); // Splits the circle into eight equal directions.
export function stickDirection(dx, dy, radius) {
  const length = Math.hypot(dx, dy);
  if (length < radius * DEAD_ZONE) return { x: 0, y: 0 };
  const axis = v => Math.abs(v / length) > DIAGONAL ? Math.sign(v) : 0;
  return { x: axis(dx), y: axis(dy) };
}
export function createTouchControls({ stick, knob, swing, onChange }) {
  const state = { x: 0, y: 0, swing: false };
  // Remember which finger owns each control, so two thumbs can work at once.
  let stickPointer = null, swingPointer = null;
  function update(next) {
    if (Object.keys(next).every(key => state[key] === next[key])) return;
    Object.assign(state, next); onChange();
  }
  function moveStick(event) {
    const box = stick.getBoundingClientRect(), radius = box.width / 2;
    const dx = event.clientX - box.left - radius, dy = event.clientY - box.top - radius;
    const limit = Math.min(1, radius * .6 / (Math.hypot(dx, dy) || 1));
    knob.style.transform = `translate(${dx * limit}px, ${dy * limit}px)`;
    update(stickDirection(dx, dy, radius));
  }
  function releaseStick() { stickPointer = null; knob.style.transform = ''; update({ x: 0, y: 0 }); }
  function releaseSwing() { swingPointer = null; swing.classList.remove('pressed'); update({ swing: false }); }
  stick.addEventListener('pointerdown', event => {
    event.preventDefault(); if (stickPointer !== null) return;
    stickPointer = event.pointerId; stick.setPointerCapture(event.pointerId); moveStick(event);
  });
  stick.addEventListener('pointermove', event => { if (event.pointerId === stickPointer) moveStick(event); });
  swing.addEventListener('pointerdown', event => {
    event.preventDefault(); if (swingPointer !== null) return;
    swingPointer = event.pointerId; swing.setPointerCapture(event.pointerId);
    swing.classList.add('pressed'); update({ swing: true });
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    stick.addEventListener(type, event => { if (event.pointerId === stickPointer) releaseStick(); });
    swing.addEventListener(type, event => { if (event.pointerId === swingPointer) releaseSwing(); });
  }
  // A long press must not open the browser's context menu mid-rally.
  [stick, swing].forEach(el => el.addEventListener('contextmenu', event => event.preventDefault()));
  return { state, reset() { releaseStick(); releaseSwing(); } };
}
