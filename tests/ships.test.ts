import { afterEach, describe, expect, it } from 'vitest';
import { FLEET, RIVALS, SHIPS, inService, rivalsBeside } from '../src/race/roster';
import { LIVERY_NAMES, designOf, dressClassics, keyOf, liveryOf, shipGeometry } from '../src/rendering/shipModel';
import { isKept, isShip } from '../src/shipyard/fleet';
import { CLASSICS } from '../src/rendering/ships/classics';

/** Las que se eligen y las guardadas, que tienen que seguir valiendo por si vuelven. */
const ALL = Object.keys(SHIPS).map(Number);

describe('naves', () => {
  it.each(ALL.map((ship) => ({ name: SHIPS[ship].name, ship })))('$name tiene un modelo de su tamaño, con las toberas a popa y ligero de triángulos', ({ ship }) => {
    const geometry = shipGeometry({ ship, livery: 0 });
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox!;
    for (const value of [...min.toArray(), ...max.toArray()]) expect(Number.isFinite(value)).toBe(true);
    // Todas ocupan más o menos lo mismo que la caja con la que chocan; el Zorro es la más estrecha y el Cuervo, la más ancha.
    expect(max.x - min.x).toBeGreaterThan(30);
    expect(max.x - min.x).toBeLessThan(59);
    expect(max.x + min.x).toBeCloseTo(0, 0);
    expect(max.z - min.z).toBeLessThan(105);
    expect(geometry.index!.count / 3).toBeLessThan(3700);
    for (const { x, z } of designOf({ ship, livery: 0 }).nozzles.slice(0, 2)) {
      expect(z).toBeGreaterThan(0);
      expect(Math.abs(x)).toBeLessThan(max.x);
    }
  });

  it.each(FLEET.map((ship) => ({ name: SHIPS[ship].name, ship })))('$name, de cerca, lleva mucho más detalle y sigue siendo la misma', ({ ship }) => {
    const plain = shipGeometry({ ship, livery: 0 }), fine = shipGeometry({ ship, livery: 0 }, true);
    expect(fine.index!.count).toBeGreaterThan(plain.index!.count * 2.5);
    expect(fine.index!.count / 3).toBeLessThan(26000);
    for (const name of ['position', 'normal', 'color', 'uv']) for (const value of fine.getAttribute(name).array) if (!Number.isFinite(value)) throw new Error(`${name}: ${value}`);
    // El cambio de una a otra no se nota: la silueta es la misma, salvo lo que sobresalen las piezas en relieve.
    plain.computeBoundingBox();
    fine.computeBoundingBox();
    const [a, b] = [plain.boundingBox!, fine.boundingBox!];
    for (const [p, q] of [[a.min, b.min], [a.max, b.max]]) p.toArray().forEach((value, k) => expect(Math.abs(value - q.toArray()[k])).toBeLessThan(1.4));
  });

  it('cada una sale de fábrica con su propia pintura y admite las demás', () => {
    const own = FLEET.map((ship) => liveryOf({ ship, livery: 0 }).hull);
    expect(new Set(own).size).toBe(FLEET.length);
    LIVERY_NAMES.forEach((_, livery) => expect(liveryOf({ ship: 0, livery }).hull).toBeTypeOf('number'));
  });

  it('se eligen las 30 del original, en el orden de su pantalla de selección', () => {
    // racer.c, sDefaultMachines, por el orden de kMachineSelectCharacterList (common.c): de Captain Falcon a The Skull.
    expect(FLEET.map((ship) => `${SHIPS[ship].body}${SHIPS[ship].boost}${SHIPS[ship].grip}${SHIPS[ship].weight}`)).toEqual([
      'BCB1260', 'DAD1420', 'BBC1620', 'ADB1960', 'CCA1150', 'EAC1330', 'BDA1780', 'BBC990', 'ABE2220', 'EAD1870', 'BDA1520', 'BBC1490', 'BAE1530', 'EAC780', 'DAD900',
      'EBB1140', 'BAE1170', 'BDA1050', 'EBB1390', 'EAC1620', 'ACC2110', 'EBB860', 'BCB1010', 'EBB1780', 'CCA910', 'CAD950', 'CCA1460', 'ABD2060', 'AEA2340', 'CAD1010',
    ]);
    expect([...FLEET].sort((a, b) => a - b)).toEqual(Object.keys(CLASSICS).map(Number));
  });

  it('las que se quitaron no salen en ningún sitio, y lo que se guardó con ellas pasa a otra', () => {
    const shelved = ALL.filter((ship) => !FLEET.includes(ship));
    expect(shelved).toHaveLength(20);
    for (const ship of [2, 3, 4, 6, 8, ...shelved]) {
      expect(FLEET).not.toContain(ship);
      expect([isShip(ship), isKept(ship), inService(ship)]).toEqual([false, false, 9]);
      expect(SHIPS[inService(ship)]).toBeDefined();
    }
    for (const ship of FLEET) expect(inService(ship)).toBe(ship);
  });

  it('los rivales las usan todas y no hay dos iguales en la parrilla', () => {
    expect(new Set(RIVALS.map((r) => r.ship)).size).toBe(Math.min(FLEET.length, RIVALS.length));
    expect(new Set(RIVALS.map((r) => `${r.ship}.${r.livery}`)).size).toBe(RIVALS.length);
    for (const { ship, livery } of RIVALS) {
      expect(SHIPS[ship]).toBeDefined();
      expect(LIVERY_NAMES[livery]).toBeDefined();
    }
  });
});

describe('la parrilla', () => {
  const grid = (ships: readonly number[]): number[] => [...ships, ...rivalsBeside(ships).slice(ships.length - 1).map(({ ship }) => ship)];

  it('no repite nave, corra quien corra: con una del juego salen las 30', () => {
    for (const ship of FLEET) expect([...grid([ship])].sort((a, b) => a - b)).toEqual([...FLEET].sort((a, b) => a - b));
    for (const ships of [[9, 10], [35, 30, 29], FLEET.slice(0, 12), FLEET.slice(0, 30)]) expect(new Set(grid(ships)).size).toBe(30);
  });

  it('con una nave propia, cada rival va con la de siempre, y con dos jugadores iguales tampoco falta ninguna', () => {
    expect(rivalsBeside([100])).toEqual(RIVALS);
    expect(new Set(grid([9, 9])).size).toBe(29);
    // Solo cambia de nave a quien se la quitan, y nadie cambia de sitio.
    const own = RIVALS[4].ship, beside = rivalsBeside([own]);
    expect(beside.filter((rival, i) => rival !== RIVALS[i])).toHaveLength(1);
    expect(beside.map(({ name }) => name)).toEqual(RIVALS.map(({ name }) => name));
  });
});

describe('las 30 del original, en Mk II o como en él', () => {
  const classics = Object.keys(CLASSICS).map(Number);
  afterEach(() => dressClassics(() => false));

  const sizeOf = (ship: number): readonly number[] => {
    const geometry = shipGeometry({ ship, livery: 0 });
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox!;
    return [max.x - min.x, max.y - min.y, max.z - min.z];
  };

  it('son 30, y las otras 20 no cambian al pedir las del original', () => {
    expect(classics).toHaveLength(30);
    const others = ALL.filter((ship) => !(ship in CLASSICS)), before = others.map((ship) => keyOf(ship));
    expect(others).toHaveLength(20);
    dressClassics(() => true);
    others.forEach((ship, i) => expect(keyOf(ship)).toBe(before[i]));
  });

  it.each(classics.map((ship) => ({ name: SHIPS[ship].name, ship })))('$name es otra en Mk II, con las cotas de la original', ({ ship }) => {
    const look = { ship, livery: 0 }, second = shipGeometry(look), key = keyOf(ship), size = sizeOf(ship);
    dressClassics(() => true);
    expect(keyOf(ship)).not.toBe(key);
    expect(liveryOf(look)).toBe(CLASSICS[ship].paint);
    expect(shipGeometry(look)).not.toBe(second);
    // Ninguna medida se aparta más de un 5 %, salvo el alto de Hawksbill: el jugador prefiere su arco bajo, como lo dibujó.
    sizeOf(ship).forEach((own, k) => { if (SHIPS[ship].name !== 'Hawksbill' || k !== 1) expect(Math.abs(size[k] / own - 1)).toBeLessThan(0.0505); });
    // Pidiendo una de las dos, sale esa, esté como esté la opción.
    const classic = shipGeometry(look);
    expect(shipGeometry({ ...look, classic: false })).toBe(second);
    dressClassics(() => false);
    expect(shipGeometry(look)).toBe(second);
    expect(shipGeometry({ ...look, classic: true })).toBe(classic);
  });
});
