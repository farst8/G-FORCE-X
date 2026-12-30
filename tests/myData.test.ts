// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import type { MyData } from '../src/game/myData';
import { applyMerge, mergeData, myData, readData, tellNews, writeData } from '../src/game/myData';
import { ownText, plainOval, readOwn } from '../src/game/ownCourses';
import { loadSettings } from '../src/game/settings';
import { writeDesign } from '../src/shipyard/blueprint';
import { readShip } from '../src/shipyard/fleet';
import { FLEET } from '../src/race/roster';
import { randomPlan } from '../src/shipyard/drafts';
import { seededRandom } from '../src/math/random';

const random = seededRandom(11), SAMPLES = [randomPlan(random), randomPlan(random)].map(writeDesign);

type Items = Record<string, string>;
const from = (items: Items, phone = false): MyData => readData(writeData(new Map(Object.entries(items)), new Date(0), phone))!;
const join = (mine: Items, theirs: Items, phone = false): { all: Items; text: string; left: number } => {
  const before = new Map(Object.entries(mine)), { writes, news } = mergeData(before, from(theirs, phone), false);
  return { all: Object.fromEntries([...before, ...writes]), text: tellNews(news), left: news.left };
};
const course = (name: string, bank = 0.35, edited = 1): string => ownText({ id: 'x', sketch: { ...plainOval(name), bank }, edited, kmh: 900 });
const ship = (i: number, name: string): string => JSON.stringify({ code: SAMPLES[i], name });
const ghost = (steps: number): string => JSON.stringify({ format: 1, steps, laps: [steps], ship: 3, livery: 0, data: 'AAAA' });
const nameOf = (all: Items, id: string): string | undefined => readOwn(id, all[`pista-propia.${id}`] ?? '')?.sketch.name;

beforeEach(() => { localStorage.clear(); });

describe('guardar mis datos', () => {
  it('va todo lo del jugador, y nada del pack, del cartucho ni de su red', () => {
    const mine: Items = { eleccion: '{}', motores: '{}', 'pistas-favoritas': '[]', generador: '{}', campeonato: 'null', pista: 'ocho', musica: 'no', apodo: 'Ana', 'mejor-vuelta.ocho': '900', 'mejor-carrera.ocho.fantasma': ghost(9), 'copa.titan.novato': '{}', 'pista-propia.abc234': course('A'), 'nave-propia.0': ship(0, 'Uno') };
    for (const [key, text] of Object.entries({ ...mine, 'pistas-originales': 'secreto', 'pistas-elegidas': 'si', 'pack-fijo': 'si', 'pack-apagado': 'si', 'direccion-privada': '100.64.0.5', 'de-otra-pagina': 'x' })) localStorage.setItem(key, text);
    expect(Object.fromEntries(readData(writeData(myData()))!.items)).toEqual(mine);
    expect(writeData(myData())).not.toMatch(/secreto|100\.64|pack|originales/);
  });

  it('en un navegador vacío queda todo igual', () => {
    const mine: Items = { 'mejor-vuelta.ocho': '900', 'mejor-carrera.ocho.fantasma': ghost(9), 'copa.titan.novato': '{"rank":2,"points":500}', 'pista-propia.abc234': course('A'), 'nave-propia.3': JSON.stringify(readShip(ship(0, 'Uno'))), pista: 'p-abc234-zz' };
    const { all, text } = join({}, mine);
    expect(all).toEqual(mine);
    expect(text).toBe('1 course, 1 ship, 1 record, 1 ghost and 1 cup result');
  });

  it('un archivo que no es de estos no se abre, y de uno tocado solo se coge lo conocido', () => {
    for (const bad of ['', '[]', 'null', '{"format":"race-course"}', '{"format":"g-force-x-data","version":2,"items":{}}']) expect(readData(bad)).toBeNull();
    const { all } = join({}, { 'pistas-originales': 'x', 'mejor-vuelta.ocho': 'nada', 'mejor-vuelta.cinta': '-4', 'mejor-carrera.ocho.fantasma': '{', 'pista-propia.abc234': 'roto', 'nave-propia.0': 'rota', 'copa.titan.novato': '[]', 'pista-propia.../x': course('A') });
    expect(all).toEqual({});
  });
});

describe('cargarlos donde ya hay', () => {
  it('de cada tiempo, fantasma y copa se queda el mejor', () => {
    const { all, text } = join(
      { 'mejor-vuelta.a': '900', 'mejor-vuelta.b': '900', 'mejor-carrera.a.fantasma': ghost(50), 'mejor-carrera.b.fantasma': ghost(50), 'copa.titan.novato': '{"rank":1,"points":400}', 'copa.spade.1': '{"rank":3,"points":300}' },
      { 'mejor-vuelta.a': '800', 'mejor-vuelta.b': '950', 'mejor-carrera.a.fantasma': ghost(60), 'mejor-carrera.b.fantasma': ghost(40), 'copa.titan.novato': '{"rank":2,"points":500}', 'copa.spade.estandar': '{"rank":3,"points":310}' });
    expect([all['mejor-vuelta.a'], all['mejor-vuelta.b']]).toEqual(['800', '900']);
    expect([all['mejor-carrera.a.fantasma'], all['mejor-carrera.b.fantasma']]).toEqual([ghost(50), ghost(40)]);
    expect([all['copa.titan.novato'], all['copa.spade.estandar']]).toEqual(['{"rank":1,"points":400}', '{"rank":3,"points":310}']);
    expect(text).toBe('1 record, 1 ghost and 1 cup result');
  });

  it('dos pistas distintas con el mismo número se quedan las dos, con sus marcas, y repetirlo no añade nada', () => {
    const mine = { 'pista-propia.abc234': course('Mía') }, theirs = { 'pista-propia.abc234': course('Mía', 0.6), 'mejor-vuelta.p-abc234-hhh': '700', 'pistas-favoritas': '[{"id":"p-abc234","name":"Mía","neon":1}]', pista: 'p-abc234-ttt' };
    const { all, text } = join(mine, theirs), id = Object.keys(all).find((key) => key.startsWith('pista-propia.') && !key.endsWith('abc234'))!.slice(13);
    expect([nameOf(all, 'abc234'), nameOf(all, id)]).toEqual(['Mía', 'Mía 2']);
    expect(all['pista-propia.abc234']).toBe(mine['pista-propia.abc234']);
    expect([all[`mejor-vuelta.p-${id}-hhh`], all['mejor-vuelta.p-abc234-hhh'], all.pista]).toEqual(['700', undefined, `p-${id}-ttt`]);
    expect(all['pistas-favoritas']).toContain(`p-${id}`);
    expect(text).toBe('1 course, 1 record and 1 favourite');
    const again = join(all, theirs);
    expect([again.all, again.text]).toEqual([all, '']);
  });

  it('si a una pista solo se le ha cambiado el nombre, vale el último', () => {
    expect(nameOf(join({ 'pista-propia.abc234': course('Vieja') }, { 'pista-propia.abc234': course('Nueva', 0.35, 2) }).all, 'abc234')).toBe('Nueva');
    expect(nameOf(join({ 'pista-propia.abc234': course('Nueva', 0.35, 2) }, { 'pista-propia.abc234': course('Vieja') }).all, 'abc234')).toBe('Nueva');
  });

  it('no pasa de las pistas que caben, y lo dice', () => {
    const many = (n: number, bank: number): Items => Object.fromEntries(Array.from({ length: n }, (_, i) => [`pista-propia.${bank > 0.4 ? 'b' : 'a'}${i}`, course(`P${i}`, bank + i / 1000)]));
    const { all, left } = join(many(59, 0.3), many(3, 0.5));
    expect([Object.keys(all).length, left]).toEqual([60, 2]);
  });

  it('las naves van a un hueco libre, y los ajustes, los motores y la copa a medias las siguen', () => {
    const engines = (own: number): (number | null)[] => Array.from({ length: 124 }, (_, i) => (i === 100 ? own : 0.5));
    const mine = { 'nave-propia.0': ship(0, 'Mía'), eleccion: JSON.stringify({ graphics: 3, difficulty: 0, pilots: [{ ship: 100, engines: engines(0.1) }, {}] }), motores: '{"ocho":[{"100":0.1,"3":0.3}],"cinta":[{"3":0.4}]}' };
    const theirs = { 'nave-propia.0': ship(1, 'Suya'), eleccion: JSON.stringify({ graphics: 1, difficulty: 2, pilots: [{ ship: 100, engines: engines(0.9) }, { ship: FLEET[7] }] }), motores: '{"ocho":[{"100":0.9}]}', campeonato: '{"cup":"titan","mounts":[{"ship":100,"livery":1}]}' };
    const { all } = join(mine, theirs);
    expect([readShip(all['nave-propia.0'])?.name, readShip(all['nave-propia.1'])?.name]).toEqual(['Mía', 'Suya']);
    expect(JSON.parse(all.motores)).toEqual({ ocho: [{ 100: 0.1, 3: 0.3, 101: 0.9 }], cinta: [{ 3: 0.4 }] });
    expect(JSON.parse(all.campeonato).mounts).toEqual([{ ship: 101, livery: 1 }]);
    for (const [key, text] of Object.entries(all)) localStorage.setItem(key, text);
    const { pilots, difficulty, graphics } = loadSettings(8);
    expect([pilots[0].ship, pilots[0].engines[100], pilots[0].engines[101], pilots[1].ship, difficulty, graphics]).toEqual([101, 0.1, 0.9, FLEET[7], 2, 1]);
    // De un teléfono a un ordenador, lo del aparato se queda.
    expect(JSON.parse(join(mine, theirs, true).all.eleccion)).toMatchObject({ graphics: 3, difficulty: 2 });
  });

  it('si no cabe, lo que había sigue como estaba y se cuenta lo que falta', () => {
    const store = new Map([['mejor-carrera.a.fantasma', ghost(50)]]), storage = { setItem: (key: string, text: string) => { if (key.endsWith('.fantasma')) throw new Error('lleno'); store.set(key, text); } } as unknown as Storage;
    const merge = mergeData(new Map(store), from({ 'mejor-carrera.a.fantasma': ghost(40), 'mejor-vuelta.a': '800' }), false);
    expect([...merge.writes.keys()]).toEqual(['mejor-vuelta.a', 'mejor-carrera.a.fantasma']);
    expect([applyMerge(merge, storage), store.get('mejor-carrera.a.fantasma'), store.get('mejor-vuelta.a')]).toEqual([1, ghost(50), '800']);
  });
});
