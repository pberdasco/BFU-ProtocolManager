import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import ExcelJS from 'exceljs';
import { argumentosVerbosos, completarVisitasAnteriores, conciliarPozos, convertir, crearLog, formulasConResultadoVacio, reglasImportacion } from '../scripts/importar-wfm.js';

test('conserva cero y textos, redondea y registra errores de Excel', () => {
    const sheet = new ExcelJS.Workbook().addWorksheet('PM1');
    const plan = { incidencias: [] };
    const columns = {
        Vuelta1NivelAgua: { tipo: 'decimal', precision: 6, escala: 3 },
        Vuelta1NivelAguaTexto: { tipo: 'varchar', precision: 15 },
        TiempoTotal: { tipo: 'decimal', precision: 6, escala: 3 }
    };
    const out = {};
    sheet.getCell('C5').value = 0;
    convertir(plan, sheet.name, sheet.getCell('C5'), 'Vuelta1NivelAgua', columns, out);
    assert.equal(out.Vuelta1NivelAgua, 0);
    sheet.getCell('C6').value = 'n.m.';
    convertir(plan, sheet.name, sheet.getCell('C6'), 'Vuelta1NivelAgua', columns, out);
    assert.equal(out.Vuelta1NivelAguaTexto, 'n.m.');
    sheet.getCell('I5').value = { error: '#DIV/0!' };
    convertir(plan, sheet.name, sheet.getCell('I5'), 'TiempoTotal', columns, out);
    assert.equal(out.TiempoTotal, 0);
    sheet.getCell('I6').value = 1.2346;
    convertir(plan, sheet.name, sheet.getCell('I6'), 'TiempoTotal', columns, out);
    assert.equal(out.TiempoTotal, 1.235);
    assert.deepEqual(plan.incidencias.map(i => i.tipo), ['error_excel_convertido_a_cero']);
});

test('lee ceros en fórmulas normales y compartidas después de abrir un XLSX', async () => {
    const original = new ExcelJS.Workbook();
    const sheet = original.addWorksheet('PM1');
    sheet.getCell('I5').value = { formula: '1-1', result: 0, shareType: 'shared', ref: 'I5:I6' };
    sheet.getCell('I6').value = { sharedFormula: 'I5', result: 0 };
    const buffer = await original.xlsx.writeBuffer();
    const libro = new ExcelJS.Workbook();
    await libro.xlsx.load(buffer);
    const plan = { incidencias: [] };
    const columns = { TiempoTotal: { tipo: 'decimal', precision: 6, escala: 3 } };
    for (const direccion of ['I5', 'I6']) {
        const out = {};
        convertir(plan, 'PM1', libro.getWorksheet('PM1').getCell(direccion), 'TiempoTotal', columns, out);
        assert.equal(out.TiempoTotal, 0);
    }
    assert.deepEqual(plan.incidencias, []);
});

test('redondea según la escala sin generar alertas', () => {
    const sheet = new ExcelJS.Workbook().addWorksheet('PM1');
    const plan = { incidencias: [] };
    const columns = { TiempoTotal: { tipo: 'decimal', precision: 6, escala: 3 } };
    for (const [direccion, value, esperado] of [['I5', 7.800000000000001, 7.8], ['I6', 64.30424, 64.304], ['I7', 0.000000000000001, 0]]) {
        sheet.getCell(direccion).value = value;
        const out = {};
        convertir(plan, 'PM1', sheet.getCell(direccion), 'TiempoTotal', columns, out);
        assert.equal(out.TiempoTotal, esperado);
    }
    assert.deepEqual(plan.incidencias, []);
});

test('distingue fórmula con cadena vacía de fórmula sin resultado', () => {
    const sheet = new ExcelJS.Workbook().addWorksheet('PM1');
    sheet.getCell('I5').value = { formula: 'IF(1,"",0)' };
    sheet.getCell('I6').value = { formula: '1+1' };
    const plan = { incidencias: [], formulasVacias: new Set(['PM1!I5']) };
    const columns = { TiempoTotal: { tipo: 'decimal', precision: 6, escala: 3 } };
    for (const direccion of ['I5', 'I6']) convertir(plan, 'PM1', sheet.getCell(direccion), 'TiempoTotal', columns, {});
    assert.equal(plan.incidencias.length, 1);
    assert.equal(plan.incidencias[0].celda, 'I6');
    assert.match(plan.incidencias[0].detalle, /sin resultado/);
});

test('reconoce cadenas vacías en el XML de fórmulas compartidas sin confundir resultados ausentes', async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('PM1');
    sheet.getCell('I5').value = { formula: 'IF(1,"",0)', result: 'x' };
    sheet.getCell('I6').value = { formula: '1+1' };
    const require = createRequire(import.meta.url);
    const excelRequire = createRequire(require.resolve('exceljs'));
    const zip = await excelRequire('jszip').loadAsync(await workbook.xlsx.writeBuffer());
    const ruta = 'xl/worksheets/sheet1.xml';
    const xml = await zip.file(ruta).async('string');
    zip.file(ruta, xml.replace('<v>x</v>', '<v/>'));
    const vacias = await formulasConResultadoVacio(await zip.generateAsync({ type: 'nodebuffer' }));
    assert.deepEqual([...vacias], ['PM1!I5']);
});

test('marca el pozo incluido en visitas anteriores sin inventar mediciones', () => {
    const anteriores = completarVisitasAnteriores(
        [{ fila: 5 }, { fila: 6 }, { fila: 7 }],
        [{ filaVisita: 7 }]
    );
    assert.deepEqual(anteriores, [
        { fila: null, filaVisita: 5, IncluidoEnSeguimiento: 1 },
        { fila: null, filaVisita: 6, IncluidoEnSeguimiento: 1 }
    ]);
    assert.deepEqual(completarVisitasAnteriores([{ fila: 5 }], []), []);
});

test('vincula coincidencias únicas y avisa solo por pozos sin coincidencia', () => {
    const plan = { incidencias: [], pozos: [{ Nombre: 'PM1' }, { Nombre: 'PM25' }] };
    const catalogo = [{ Id: 3454, Nombre: 'pm1' }, { Id: 3455, Nombre: 'PM2' }];
    conciliarPozos(plan, catalogo);
    assert.equal(plan.pozos[0].PozoProtocolId, 3454);
    assert.equal(plan.pozos[1].PozoProtocolId, undefined);
    assert.deepEqual(plan.incidencias.map(i => [i.tipo, i.hoja]), [['pozo_protocol_sin_coincidencia', 'PM25']]);
    conciliarPozos(plan, catalogo);
    assert.equal(plan.incidencias.length, 1);
});

test('detiene la conciliación si hay coincidencias ambiguas', () => {
    const plan = { incidencias: [], pozos: [{ Nombre: 'PM1' }] };
    assert.throws(() => conciliarPozos(plan, [{ Id: 1, Nombre: 'PM1' }, { Id: 2, Nombre: 'pm1' }]), /ambiguo/);
    assert.equal(plan.incidencias[0].tipo, 'pozo_protocol_ambiguo');
    const duplicados = { incidencias: [], pozos: [{ Nombre: 'PM1' }, { Nombre: 'pm1' }] };
    assert.throws(() => conciliarPozos(duplicados, [{ Id: 1, Nombre: 'PM1' }]), /Varias hojas/);
});

test('el log resumido conserva incidencias y totales; -v agrega el detalle sin cambiar el plan', () => {
    const plan = {
        archivo: 'entrada.xlsx',
        sha256: 'hash',
        estado: 'diagnosticado',
        incidencias: [{ tipo: 'fecha_repetida' }],
        visitas: [{ fila: 5, Fecha: '2026-07-07' }],
        pozos: [
            { Nombre: 'PM1', PozoProtocolId: 10, mediciones: [{ fila: 5, Vuelta1NivelAgua: 0 }] },
            { Nombre: 'PM25', mediciones: [] }
        ]
    };
    const resumido = crearLog(plan, 'diagnosticar', false);
    assert.equal(resumido.visitas, undefined);
    assert.equal(resumido.pozos, undefined);
    assert.deepEqual(resumido.incidencias, plan.incidencias);
    assert.deepEqual(resumido.resumen, {
        conteosCompletos: true,
        visitas: 1,
        pozos: 2,
        mediciones: 1,
        pozosConVinculoPreparado: 1,
        pozosSinVinculo: 1
    });
    assert.match(resumido.comparacion, /No realizada/);
    const detallado = crearLog(plan, 'diagnosticar', true);
    assert.deepEqual(detallado.visitas, plan.visitas);
    assert.deepEqual(detallado.pozos, plan.pozos);
    assert.deepEqual(plan.visitas, [{ fila: 5, Fecha: '2026-07-07' }]);
    assert.deepEqual(argumentosVerbosos(['archivo.xlsx', '-v']), { verbose: true, restantes: ['archivo.xlsx'] });
    assert.deepEqual(argumentosVerbosos(['archivo.xlsx']), { verbose: false, restantes: ['archivo.xlsx'] });
});

test('el log de error identifica que los conteos pueden ser parciales', () => {
    const log = crearLog({ estado: 'error', incidencias: [], error: 'Error de lectura' }, 'importar', false);
    assert.equal(log.resumen.conteosCompletos, false);
    assert.equal(log.error, 'Error de lectura');
    assert.match(log.comparacion, /No completada/);
});

test('las reglas fijas se conservan tanto en el log resumido como en el detallado', () => {
    const plan = { estado: 'diagnosticado', incidencias: [], reglas: reglasImportacion };
    for (const verbose of [false, true]) {
        const log = crearLog(plan, 'diagnosticar', verbose);
        assert.equal(log.reglas, reglasImportacion);
        assert.match(log.reglas.erroresExcel, /cero/);
        assert.match(log.reglas.pozoAmbiguo, /detiene/);
    }
});
