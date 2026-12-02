// input.js — keyboard controls.
//
// Arrow keys or WASD drive; the same keys navigate the menus. Enter or
// Space confirms, Escape pauses or goes back, M mutes, R restarts a race.

export function createInput() {
  const keys = new Set();
  const pressed = new Set(); // keys pressed since the last poll
  const state = {
    keys,
    pressed,
    // Driving input, recomputed each frame from the held keys.
    drive() {
      return {
        throttle: keys.has('ArrowUp') || keys.has('KeyW') ? 1 : 0,
        brake: keys.has('ArrowDown') || keys.has('KeyS') ? 1 : 0,
        steer:
          (keys.has('ArrowLeft') || keys.has('KeyA') ? -1 : 0) +
          (keys.has('ArrowRight') || keys.has('KeyD') ? 1 : 0),
      };
    },
    // True once for a key pressed since the last poll, then cleared.
    wasPressed(code) {
      return pressed.has(code);
    },
    poll() {
      pressed.clear();
    },
    attach() {
      window.addEventListener('keydown', (e) => {
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
          e.preventDefault();
        }
        if (!e.repeat) pressed.add(e.code);
        keys.add(e.code);
      });
      window.addEventListener('keyup', (e) => keys.delete(e.code));
      window.addEventListener('blur', () => keys.clear());
    },
  };
  return state;
}
