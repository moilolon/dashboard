import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { finds, fold, searchText } from './search.ts';

describe('the search of a panel', () => {
  it('folds case and accents, however the accent is written', () => {
    assert.equal(fold('Ñandú PINGÜINO'), 'ñandu pinguino');
    assert.equal(fold('Atu\u0301n'), fold('Atún'));
  });

  it('keeps "ñ" as a letter of its own', () => {
    for (const [field, text, found] of [
      ['Pañal', 'pañal', true],
      ['Pañal', 'PAÑAL', true],
      ['Pañal', 'panal', false],
      ['Pañal', 'pan', false],
      ['Año', 'ano', false],
      ['Baño', 'bano', false],
      ['Piña', 'pina', false],
      ['Pina', 'piña', false],
    ] as const) {
      assert.equal(finds(searchText([field]), text), found, `${text} in ${field}`);
    }
  });

  it('takes "ñ" the same as one character and as "n" with its tilde', () => {
    const forms = ['\u00f1', '\u00d1', 'n\u0303', 'N\u0303'];
    for (const field of forms) {
      for (const text of forms) {
        assert.ok(finds(searchText([`pi${field}a`]), `PI${text}A`), `${encodeURI(text)} in ${encodeURI(field)}`);
      }
      assert.ok(!finds(searchText([`pi${field}a`]), 'pin'), `n in ${encodeURI(field)}`);
    }
  });

  it('finds with accents what has none, and without them what has them', () => {
    for (const [field, text] of [['Atún', 'atun'], ['Atun', 'atún'], ['Jamón', 'jamon'], ['Café', 'CAFE'], ['Pingüino', 'pinguino'], ['Pinguino', 'PINGÜINO']]) {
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
    assert.ok(!finds(searchText(['Lucía', 'Peña']), 'lucia peña'));
    assert.ok(!finds(searchText(['Lucía', 'Peña']), 'luciapeña'));
  });
});
