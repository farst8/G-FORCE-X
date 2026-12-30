import { describe, expect, it } from 'vitest';
import { BASE_ART } from '../src/hud/baseArt';
import { BOARD_NAMES } from '../src/hud/boardArt';

describe('los dibujos que trae el juego', () => {
  it('sin pack no falta ningún rótulo, cifra, escudo ni cartel', () => {
    const signs = ['go', 'finish', 'final-lap', 'boost-power', 'lap-record', 'new-record', 'first-place', 'destroyed', 'game-over', 'wrong-way'];
    const pieces = [...'0123456789', 'st', 'nd', 'rd', 'th', 'lap', 'colon', 'point'].map((name) => `cifras/${name}`);
    const crests = ['titan', 'spade', 'jade', 'fourth', 'jack', 'queen', 'king', 'joker', 'x', 'maker'].map((name) => `${name}-cup`);
    const boards = ['gp-race', 'time-attack', 'death-race', 'vs-battle', 'online-race', 'practice', 'course-editor', 'ship-builder', 'options'];
    expect(BOARD_NAMES).toHaveLength(boards.length);
    expect([...BASE_ART].sort()).toEqual([...signs, ...pieces, ...crests, ...boards, 'select-mode', 'select-course', 'title'].sort());
  });
});
