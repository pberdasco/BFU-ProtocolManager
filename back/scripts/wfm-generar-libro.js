import ExcelJS from 'exceljs';
import { pozos as columnasPozo, visitas as columnasVisita } from './importar-wfm.js';

const encabezadosPozo = {
    B: 'Fecha',
    C: 'Nivel freático (mbbp)',
    D: 'Nivel FLNA (mbbp)',
    E: 'Espesor FLNA (m)',
    F: 'Densidad FLNA (g/cm³)',
    G: 'Profundidad piezométrica corregida (m)',
    H: 'Recuperación espesor FLNA (%)',
    I: 'Tiempo (min)',
    J: 'Vacío promedio (bar)',
    K: 'Nivel freático final (mbbp)',
    L: 'Nivel FLNA final (mbbp)',
    M: 'Espesor FLNA final (m)',
    N: 'Volumen FLNA diario (l)',
    O: 'Volumen agua diario (l)',
    P: 'Volumen FLNA acumulado (l)',
    Q: 'Volumen agua acumulado (l)',
    R: 'Relación FLNA/agua',
    S: 'FLNA total diario (l)',
    T: 'Agua total diario (l)',
    V: 'Fecha',
    W: 'FLNA extracción 1',
    X: 'FLNA extracción 2',
    Y: 'FLNA extracción 3',
    Z: 'FLNA extracción 4',
    AA: 'FLNA extracción 5',
    AB: 'FLNA extracción 6',
    AC: 'FLNA extracción 7',
    AD: 'Skimmer (l)',
    AE: 'Volumen FLNA auxiliar (l)',
    AG: 'Fecha',
    AH: 'Agua extracción 1',
    AI: 'Agua extracción 2',
    AJ: 'Agua extracción 3',
    AK: 'Agua extracción 4',
    AL: 'Agua extracción 5',
    AM: 'Agua extracción 6',
    AN: 'Agua extracción 7',
    AO: 'Volumen agua auxiliar (l)'
};

function fechaExcel (fecha) {
    const texto = fecha instanceof Date ? fecha.toISOString().slice(0, 10) : String(fecha ?? '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(texto)) throw new Error(`Fecha inválida: ${fecha}`);
    const valor = new Date(`${texto}T00:00:00.000Z`);
    if (Number.isNaN(valor.getTime()) || valor.toISOString().slice(0, 10) !== texto) throw new Error(`Fecha inválida: ${fecha}`);
    return valor;
}

function valorNumerico (valor, campo) {
    if (valor === null || valor === undefined) return null;
    const numero = Number(valor);
    if (!Number.isFinite(numero)) throw new Error(`Valor numérico inválido en ${campo}`);
    return numero;
}

function valorCelda (objeto, campo, esTexto) {
    const numero = objeto[campo];
    const texto = objeto[`${campo}Texto`];
    if (esTexto) return numero ?? null;
    // Si coexisten, el número es el valor normalizado aceptado; no inventar texto.
    if (numero !== null && numero !== undefined) return valorNumerico(numero, campo);
    return texto ?? null;
}

function ponerFecha (hoja, direccion, fecha) {
    hoja.getCell(direccion).value = fechaExcel(fecha);
    hoja.getCell(direccion).numFmt = 'dd/mm/yyyy';
}

function configurarHoja (hoja, ultimaColumna) {
    hoja.views = [{ state: 'frozen', ySplit: 4 }];
    hoja.properties.defaultRowHeight = 18;
    for (let col = 1; col <= ultimaColumna; col++) hoja.getColumn(col).width = col === 1 ? 15 : 18;
    hoja.getRow(4).height = 54;
    for (let col = 1; col <= ultimaColumna; col++) {
        const celda = hoja.getRow(4).getCell(col);
        celda.font = { bold: true, size: 10 };
        celda.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFE699' } };
        celda.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
        celda.border = { bottom: { style: 'thin', color: { argb: 'FF888888' } } };
    }
}

function llenarMapa (hoja, fila, objeto, mapa, textos) {
    for (const [columna, campo] of Object.entries(mapa)) {
        const value = valorCelda(objeto, campo, textos.has(campo));
        if (value !== null) hoja.getCell(`${columna}${fila}`).value = value;
    }
}

function validarDatos (datos) {
    if (!datos.subproyecto) throw new Error('Subproyecto inexistente');
    if (!datos.visitas.length) throw new Error('El subproyecto no tiene visitas WFM');
    if (!datos.pozos.length) throw new Error('El subproyecto no tiene pozos WFM');
    const visitas = new Set();
    const ordenes = new Set();
    for (const visita of datos.visitas) {
        if (visitas.has(visita.Id) || ordenes.has(visita.Orden)) throw new Error('Hay visitas duplicadas o con el mismo Orden');
        fechaExcel(visita.FechaExcel);
        visitas.add(visita.Id);
        ordenes.add(visita.Orden);
    }
    const nombres = new Set(['medidas contenedor', '%flna recuperado', '%agua recuperada']);
    const pozos = new Set();
    for (const pozo of datos.pozos) {
        const nombre = pozo.Nombre?.trim();
        if (!nombre || nombre !== pozo.Nombre || nombre.length > 31 || /[\\/*?:[\]]/.test(nombre) || nombres.has(nombre.toLocaleLowerCase('es'))) throw new Error(`Nombre de hoja inválido o repetido: ${pozo.Nombre}`);
        nombres.add(nombre.toLocaleLowerCase('es'));
        pozos.add(pozo.Id);
    }
    const pares = new Set();
    for (const medicion of datos.mediciones) {
        if (!visitas.has(medicion.VisitaId) || !pozos.has(medicion.WfmPozoId)) throw new Error('Una medición relaciona pozo y visita de distintos subproyectos o inexistentes');
        const par = `${medicion.VisitaId}:${medicion.WfmPozoId}`;
        if (pares.has(par)) throw new Error(`Medición duplicada: ${par}`);
        pares.add(par);
    }
}

function crearPorcentajes (libro, datos, porPar, nombre, campo) {
    const hoja = libro.addWorksheet(nombre);
    hoja.views = [{ state: 'frozen', ySplit: 2, xSplit: 3 }];
    hoja.getColumn(1).width = 15;
    hoja.getColumn(2).width = 20;
    hoja.getColumn(3).width = 20;
    hoja.getCell('A1').value = 'Fecha';
    hoja.getCell('B1').value = 'Total diario (l)';
    hoja.getCell('C1').value = 'Porcentaje total';
    datos.pozos.forEach((pozo, i) => {
        hoja.getCell(1, 4 + i * 2).value = pozo.Nombre;
        hoja.getCell(2, 4 + i * 2).value = 'Litros';
        hoja.getCell(2, 5 + i * 2).value = '%';
        hoja.getColumn(4 + i * 2).width = 16;
        hoja.getColumn(5 + i * 2).width = 16;
    });
    for (const fila of [1, 2]) {
        hoja.getRow(fila).font = { bold: true };
        hoja.getRow(fila).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFE699' } };
    }
    datos.visitas.forEach((visita, index) => {
        const fila = index + 3;
        ponerFecha(hoja, `A${fila}`, visita.FechaExcel);
        const valores = datos.pozos.map(pozo => {
            const medicion = porPar.get(`${visita.Id}:${pozo.Id}`);
            return valorNumerico(medicion?.[campo], campo);
        });
        const disponibles = valores.filter(v => v !== null);
        if (!disponibles.length) return;
        const total = disponibles.reduce((suma, valor) => suma + valor, 0);
        hoja.getCell(fila, 2).value = total;
        hoja.getCell(fila, 3).value = total === 0 ? 0 : 100;
        valores.forEach((valor, i) => {
            if (valor === null) return;
            hoja.getCell(fila, 4 + i * 2).value = valor;
            hoja.getCell(fila, 5 + i * 2).value = total === 0 ? 0 : valor * 100 / total;
        });
    });
}

// Genera un libro nuevo solamente con datos persistidos; no usa el Excel de entrada.
export function generarLibroWfm (datos) {
    validarDatos(datos);
    const libro = new ExcelJS.Workbook();
    const incidencias = [
        'Los formatos y encabezados son aproximados y se crean en código.',
        'Las hojas de porcentajes son auxiliares reconstruidas desde los volúmenes guardados; no son valores históricos conservados.',
        'Las fórmulas históricas, errores originales, cadenas vacías, parámetros no guardados y formatos originales no pueden reconstruirse completamente desde la base.'
    ];
    const porPar = new Map(datos.mediciones.map(m => [`${m.VisitaId}:${m.WfmPozoId}`, m]));
    for (const pozo of datos.pozos) {
        const mediciones = datos.mediciones.filter(m => m.WfmPozoId === pozo.Id);
        if (!mediciones.some(m => Number(m.IncluidoEnSeguimiento) === 1)) {
            incidencias.push(`${pozo.Nombre}: no hay una medición marcada como incluida en seguimiento; se generó la hoja para revisión.`);
        }
    }
    const medidas = libro.addWorksheet('Medidas contenedor');
    configurarHoja(medidas, 34);
    medidas.getCell('A1').value = 'Proyecto Nº';
    medidas.getCell('B1').value = datos.subproyecto.Codigo;
    medidas.getCell('C1').value = datos.subproyecto.NombreLocacion ?? null;
    medidas.getCell('A4').value = 'Fecha';
    for (const [col, campo] of Object.entries(columnasVisita)) medidas.getCell(`${col}4`).value = campo;
    const camposTextoVisita = new Set(['Operador', 'Observaciones', 'RecipientesLlenos', 'RecipientesRetirados', 'RecipientesUtilizados']);
    datos.visitas.forEach((visita, i) => {
        const fila = i + 5;
        ponerFecha(medidas, `A${fila}`, visita.FechaExcel);
        llenarMapa(medidas, fila, visita, columnasVisita, camposTextoVisita);
    });
    for (const pozo of datos.pozos) {
        const hoja = libro.addWorksheet(pozo.Nombre);
        configurarHoja(hoja, 41);
        hoja.getCell('B1').value = `Seguimiento: ${pozo.Nombre}`;
        hoja.getCell('B2').value = datos.subproyecto.Codigo;
        hoja.getCell('AD3').value = 'π';
        hoja.getCell('AE3').value = Math.PI;
        for (const [col, nombre] of Object.entries(encabezadosPozo)) hoja.getCell(`${col}4`).value = nombre;
        for (const [celda, campo] of Object.entries({ AB2: 'FactorBalde', H3: 'EspesorInicialReferencia', AE2: 'RadioAuxiliar' })) {
            const valor = valorNumerico(pozo[campo], campo);
            if (valor !== null) hoja.getCell(celda).value = valor;
        }
        datos.visitas.forEach((visita, index) => {
            const fila = index + 5;
            for (const col of ['B', 'V', 'AG']) ponerFecha(hoja, `${col}${fila}`, visita.FechaExcel);
            const medicion = porPar.get(`${visita.Id}:${pozo.Id}`);
            if (!medicion) return;
            llenarMapa(hoja, fila, medicion, columnasPozo, new Set());
            if (Object.keys(columnasPozo).some(col => {
                const campo = columnasPozo[col];
                return medicion[campo] != null && medicion[`${campo}Texto`] != null;
            })) incidencias.push(`${pozo.Nombre}, visita ${visita.Orden}: coexisten valor numérico y texto; se muestra el número.`);
        });
    }
    crearPorcentajes(libro, datos, porPar, '%FLNA recuperado', 'VolumenFlnaDia');
    crearPorcentajes(libro, datos, porPar, '%Agua Recuperada', 'VolumenAguaDia');
    return { libro, incidencias };
}
