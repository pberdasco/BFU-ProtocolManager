import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { filaMedidas } from '../scripts/wfm-referencias.js';

test('identifica solo referencias directas a la fecha de Medidas contenedor', () => {
    assert.equal(filaMedidas("'Medidas contenedor'!A307"), 307);
    assert.equal(filaMedidas("='Medidas contenedor'!$A$5"), 5);
    assert.equal(filaMedidas("'Otra hoja'!A307"), null);
    assert.equal(filaMedidas("'Medidas contenedor'!A307+1"), null);
    assert.equal(filaMedidas(null), null);
});
