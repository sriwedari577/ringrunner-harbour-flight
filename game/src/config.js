// Ringrunner Harbour — tuning constants shared by flight, world and rendering.
export const STEP = 1 / 60;
export const BEST_KEY = 'ringrunner-harbour-best';
export const TITLE = 'RINGRUNNER HARBOUR';
export const TAGLINE = 'Thread 8 rings · drop the cargo · land before the fuel dies';
export const RING_COUNT = 8;
export const RING_RADIUS = 46;
export const STALL_SPEED = 27;
export const OVERSPEED = 96;
export const MAX_SPEED = 112;
export const FUEL_START = 100;
export const WORLD_RADIUS = 5200;
export const RUNWAY = { x: 0, z0: -430, z1: 430, halfWidth: 30, heading: 0, label: '36' };
export const CARGO_TARGET = { x: 1350, z: -350, radius: 95 };
export const WIND = { x: 4.5, z: -1.5 };
export const PHASE_RINGS = 0, PHASE_CARGO = 1, PHASE_LANDING = 2, PHASE_DONE = 3;
export const PHASE_NAMES = ['THREAD THE GOLD RINGS', 'DROP THE CARGO ON THE TARGET', 'LAND ON RUNWAY 36', 'FLIGHT COMPLETE'];
