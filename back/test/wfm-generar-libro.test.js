import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import ExcelJS from 'exceljs';
import { generarLibroWfm } from '../scripts/wfm-generar-libro.js';

function datosPrueba () {
    return {
        subproyecto: { Id: 1, Codigo: '252276-278', NombreLocacion: 'Ejemplo' },
        visitas: [
            { Id: 10, Orden: 1, FechaExcel: '2026-07-07', Operador: 'Operador', RecipientesLlenos: '2', LitrosAguaDiaTambor: '0.000' },
            { Id: 11, Orden: 2, FechaExcel: '2026-07-07', Operador: 'Otro' }
        ],
        pozos: [
            { Id: 20, Nombre: 'PM1', FactorBalde: '0.572', EspesorInicialReferencia: '0.213', RadioAuxiliar: null },
            { Id: 21, Nombre: 'PM2', FactorBalde: null }
        ],
        mediciones: [
            { VisitaId: 10, WfmPozoId: 20, Vuelta1NivelAguaTexto: 'n.m.', Vuelta1NivelFlna: '0.0000', VolumenFlnaDia: '1.250', VolumenAguaDia: '0.000' },
            { VisitaId: 10, WfmPozoId: 21, VolumenFlnaDia: '3.750', VolumenAguaDia: '2.000' },
            { VisitaId: 11, WfmPozoId: 20, Vuelta1FlnaExtraida: '0.0001', Vuelta1FlnaExtraidaTexto: 'PEL' }
        ]
    };
}

test('genera datos, fechas repetidas y estados especiales desde valores persistidos', async () => {
    const { libro, incidencias } = generarLibroWfm(datosPrueba());
    const copia = new ExcelJS.Workbook();
    await copia.xlsx.load(await libro.xlsx.writeBuffer());
    assert.deepEqual(copia.worksheets.map(s => s.name), ['Medidas contenedor', 'PM1', 'PM2', '%FLNA recuperado', '%Agua Recuperada']);
    const medidas = copia.getWorksheet('Medidas contenedor');
    assert.equal(medidas.getCell('U5').value, 0);
    assert.equal(medidas.getCell('D5').value, '2');
    assert.equal(medidas.getCell('A5').value.toISOString(), medidas.getCell('A6').value.toISOString());
    const pozo = copia.getWorksheet('PM1');
    assert.equal(pozo.getCell('C5').value, 'n.m.');
    assert.equal(pozo.getCell('D5').value, 0);
    assert.equal(pozo.getCell('W6').value, 0.0001);
    assert.equal(pozo.getCell('AB2').value, 0.572);
    assert.equal(pozo.getCell('H3').value, 0.213);
    assert.equal(copia.getWorksheet('%FLNA recuperado').getCell('B3').value, 5);
    assert.equal(copia.getWorksheet('%FLNA recuperado').getCell('E3').value, 25);
    assert.ok(incidencias.some(i => i.includes('coexisten')));
});

test('rechaza orden duplicado y relaciones entre subproyectos', () => {
    const duplicados = datosPrueba();
    duplicados.visitas[1].Orden = 1;
    assert.throws(() => generarLibroWfm(duplicados), /mismo Orden/);
    const ajenos = datosPrueba();
    ajenos.mediciones.push({ VisitaId: 999, WfmPozoId: 20 });
    assert.throws(() => generarLibroWfm(ajenos), /distintos subproyectos/);
});
