import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { finds, fold, searchText } from './search.ts';

describe('the search of a panel', () => {
  it('folds case and accents, however the accent is written', () => {
    assert.equal(fold('Ñandú PINGÜINO'), 'nandu pinguino');
    assert.equal(fold('Atu\u0301n'), fold('Atún'));
  });

  it('finds with accents what has none, and without them what has them', () => {
    for (const [field, text] of [['Atún', 'atun'], ['Atun', 'atún'], ['Piña', 'PINA'], ['Pina', 'PIÑA'], ['Pingüino', 'pinguino'], ['Pinguino', 'PINGÜINO']]) {
      assert.ok(finds(searchText([field]), text), `${text} in ${field}`);
    }
    assert.ok(!finds(searchText(['Atún']), 'atunes'));
  });

  it('finds anywhere in a field, whatever the spaces around, and everything with nothing to look for', () => {
    const text = searchText(['Aceite de oliva', 'Hacendado']);
    for (const wanted of ['oliva', '  de OLIVA ', 'cendado', '', '   ']) {
      assert.ok(finds(text, wanted), wanted);
    }
  });

  it('takes what is written as it is, not as a pattern', () => {
    const text = searchText(['Aceite (1 l)']);
    for (const [wanted, found] of [['.*', false], ['a.eite', false], ['(', true], ['(1 L)', true], ['[', false]] as const) {
      assert.equal(finds(text, wanted), found, wanted);
    }
  });

  it('does not run from one field into the next', () => {
    assert.ok(!finds(searchText(['Lucía', 'Peña']), 'lucia pena'));
    assert.ok(!finds(searchText(['Lucía', 'Peña']), 'luciapena'));
  });
});
