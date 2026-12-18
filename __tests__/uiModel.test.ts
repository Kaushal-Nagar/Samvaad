import {avatarFor, generateName, NOUNS, ADJECTIVES, angleSeed, nameForDevice} from '../src/identity/names';
import {
  dayLabel,
  groupByDay,
  matchesFilter,
  outcomeFor,
  outcomeLabel,
  type HistoryEntry,
} from '../src/store/historyModel';
import {palettes} from '../src/theme/tokens';

describe('names', () => {
  test('deterministic with injected random', () => {
    expect(generateName(() => 0)).toBe('Divya Surya');
    expect(generateName(() => 0.9999)).toBe(`${ADJECTIVES[ADJECTIVES.length - 1]} ${NOUNS[NOUNS.length - 1]}`);
  });

  test('device id always maps to the same name', () => {
    const a = nameForDevice('9774d56d682e549c');
    expect(nameForDevice('9774d56d682e549c')).toBe(a);
    expect(a).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+$/);
    const names = new Set(['a1', 'b2', 'c3', 'd4', 'e5', 'f6'].map(nameForDevice));
    expect(names.size).toBeGreaterThan(3);
  });

  test('every generated name is two capitalised Sanskrit words', () => {
    for (let i = 0; i < 200; i++) {
      expect(generateName()).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+$/);
    }
  });

  test('avatar icon follows noun kind and is stable', () => {
    expect(avatarFor('Tejas Surya')).toMatchObject({icon: 'sun', kind: 'graha'});
    expect(avatarFor('Shant Chandra')).toMatchObject({icon: 'moon', kind: 'graha'});
    expect(avatarFor('Veer Shani')).toMatchObject({icon: 'orbit', kind: 'graha'});
    expect(avatarFor('Divya Rohini')).toMatchObject({icon: 'star', kind: 'nakshatra'});
    expect(avatarFor('Saumya Meena')).toMatchObject({icon: 'sparkles', kind: 'rashi'});
    expect(avatarFor('Custom Name')).toMatchObject({icon: 'star', kind: 'unknown'});
    expect(avatarFor('Divya Rohini').color).toBe(avatarFor('Divya Rohini').color);
    expect(angleSeed('Divya Rohini')).toBe(angleSeed('Divya Rohini'));
  });
});

describe('history model', () => {
  test('outcome mapping', () => {
    expect(outcomeFor('network_lost', true)).toBe('dropped');
    expect(outcomeFor('local_hangup', true)).toBe('completed');
    expect(outcomeFor('remote_hangup', true)).toBe('completed');
    expect(outcomeFor('missed', false)).toBe('missed');
    expect(outcomeFor('no_answer', false)).toBe('no_answer');
    expect(outcomeFor('rejected', false)).toBe('rejected');
    expect(outcomeFor('rejected_local', false)).toBe('rejected');
    expect(outcomeFor('busy', false)).toBe('busy');
    expect(outcomeFor('local_hangup', false)).toBe('cancelled');
    expect(outcomeFor('error', false)).toBe('failed');
    expect(outcomeFor('media_error', false)).toBe('failed');
  });

  const base: HistoryEntry = {
    id: '1',
    peerName: 'Tejas Surya',
    role: 'client',
    direction: 'outgoing',
    outcome: 'completed',
    startedAt: 0,
    endedAt: 0,
    durationSec: 252,
    endReason: 'local_hangup',
  };

  test('labels, filters and day grouping', () => {
    expect(outcomeLabel(base)).toBe('04:12');
    expect(outcomeLabel({...base, outcome: 'dropped', durationSec: 5})).toBe('00:05 · dropped (network)');
    expect(matchesFilter({...base, direction: 'incoming', outcome: 'missed'}, 'missed')).toBe(true);
    expect(matchesFilter(base, 'incoming')).toBe(false);

    const now = new Date(2026, 11, 18, 19, 0).getTime();
    const yesterday = new Date(2026, 11, 17, 9, 0).getTime();
    const old = new Date(2026, 10, 2, 9, 0).getTime();
    expect(dayLabel(now - 1000, now)).toBe('Today');
    expect(dayLabel(yesterday, now)).toBe('Yesterday');
    expect(dayLabel(old, now)).toBe('2 Nov 2026');
    const sections = groupByDay(
      [{...base, startedAt: now - 1000}, {...base, id: '2', startedAt: now - 2000}, {...base, id: '3', startedAt: yesterday}],
      now,
    );
    expect(sections.map(s => [s.title, s.data.length])).toEqual([
      ['Today', 2],
      ['Yesterday', 1],
    ]);
  });
});

describe('theme tokens', () => {
  test('light and dark palettes define the same keys with colour values', () => {
    expect(Object.keys(palettes.dark).sort()).toEqual(Object.keys(palettes.light).sort());
    for (const p of [palettes.light, palettes.dark]) {
      for (const v of Object.values(p)) {
        expect(v).toMatch(/^(#[0-9A-Fa-f]{6}|rgba\()/);
      }
    }
  });
});
