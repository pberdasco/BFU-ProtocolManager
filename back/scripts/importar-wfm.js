import fs from 'node:fs/promises';
import { constants } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import ExcelJS from 'exceljs';
import { filaMedidas } from './wfm-referencias.js';

// Ejecutar desde back/. La preparación no necesita conexión a MySQL.
const root = path.resolve('scripts');
const inputDir = path.join(root, 'input');
const logDir = path.join(root, 'logs');
const require = createRequire(import.meta.url);

export const reglasImportacion = Object.freeze({
    origenValores: 'Se importan valores de la copia -input recalculada y guardada por Excel, sean fijos o resultados de fórmulas',
    formulaCadenaVacia: 'Se guarda como NULL sin generar una incidencia por celda',
    formulaSinResultado: 'Se guarda como NULL y se informa la incidencia',
    erroresExcel: 'Se guardan como cero y se informa cada error',
    redondeos: 'Se ajustan a la escala de la columna sin generar alertas',
    recipientesLlenos: 'Se trunca a 15 caracteres y se informa cada truncamiento',
    fechasRepetidas: 'Se conserva el orden de las visitas; las asociaciones ambiguas detienen el libro',
    pozos: 'Una coincidencia única de nombre dentro del mismo subproyecto se vincula a Protocol, ignorando mayúsculas y espacios exteriores',
    pozoSinCoincidencia: 'Se crea el pozo de seguimiento sin vínculo a Protocol y se informa',
    pozoAmbiguo: 'Se detiene la conciliación y se informa la incidencia',
    datosNoRecuperables: 'Se dejan en NULL sin inventar mediciones',
    porcentajes: 'Las hojas auxiliares de porcentajes no se importan como tablas propias',
    vinculosExternos: 'La copia se abre sin actualizar vínculos externos; los detectados se informan'
});

export const visitas = {
    B: 'Operador',
    C: 'Observaciones',
    D: 'RecipientesLlenos',
    E: 'RecipientesRetirados',
    F: 'RecipientesUtilizados',
    G: 'Recipiente1NivelFondo',
    H: 'Recipiente1EspesorTotalLlegada',
    I: 'Recipiente1EspesorAguaLlegada',
    J: 'Recipiente1EspesorTotalRetiro',
    K: 'Recipiente1EspesorAguaRetiro',
    L: 'Recipiente2NivelFondo',
    M: 'Recipiente2EspesorTotalLlegada',
    N: 'Recipiente2EspesorAguaLlegada',
    O: 'Recipiente2EspesorTotalRetiro',
    P: 'Recipiente2EspesorAguaRetiro',
    Q: 'EspesorAguaDiaTambor',
    R: 'EspesorFlnaDiaTambor',
    S: 'EspesorFlnaAcumuladoTambor',
    T: 'LitrosFlnaDiaTambor',
    U: 'LitrosAguaDiaTambor',
    V: 'LitrosFlnaAcumuladosTambor',
    W: 'EspesorAguaAcumuladoTambor',
    X: 'ExtraccionAcumuladaAguaTambor',
    Y: 'ExtraccionTotalLiquidosTambor',
    Z: 'LitrosFlnaDiaBalde',
    AA: 'LitrosFlnaAcumuladosBalde',
    AB: 'LitrosAguaDiaBalde',
    AC: 'ExtraccionAcumuladaAguaBalde',
    AD: 'ExtraccionTotalLiquidosBalde',
    AE: 'CorreccionFlnaLitros',
    AF: 'FlnaAcumuladoCorregidoLitros',
    AG: 'DiasDesdeVisitaAnterior',
    AH: 'DiasDesdeInicio'
};
export const pozos = {
    C: 'Vuelta1NivelAgua',
    D: 'Vuelta1NivelFlna',
    E: 'EspesorFlnaInicial',
    F: 'DensidadFlnaAplicada',
    G: 'ProfundidadPiezometricaCorregida',
    H: 'RecuperacionEspesorPorcentaje',
    I: 'TiempoTotal',
    J: 'VacioPromedio',
    K: 'NivelAguaFinalExcel',
    L: 'NivelFlnaFinalExcel',
    M: 'EspesorFlnaFinal',
    N: 'VolumenFlnaDia',
    O: 'VolumenAguaDia',
    P: 'VolumenFlnaAcumulado',
    Q: 'VolumenAguaAcumulado',
    R: 'RelacionFlnaAgua',
    S: 'FlnaTotalTodosPozosDia',
    T: 'AguaTotalTodosPozosDia',
    W: 'Vuelta1FlnaExtraida',
    X: 'Vuelta2FlnaExtraida',
    Y: 'Vuelta3FlnaExtraida',
    Z: 'Vuelta4FlnaExtraida',
    AA: 'Extraccion5Flna',
    AB: 'Extraccion6Flna',
    AC: 'Extraccion7Flna',
    AD: 'SkimmerFlnaLitros',
    AE: 'VolumenFlnaTablaCalculo',
    AH: 'Vuelta1AguaExtraida',
    AI: 'Vuelta2AguaExtraida',
    AJ: 'Vuelta3AguaExtraida',
    AK: 'Vuelta4AguaExtraida',
    AL: 'Extraccion5Agua',
    AM: 'Extraccion6Agua',
    AN: 'Extraccion7Agua',
    AO: 'VolumenAguaTablaCalculo'
};
const textoPar = new Set([
    'Vuelta1NivelAgua', 'Vuelta1NivelFlna', 'EspesorFlnaInicial',
    'ProfundidadPiezometricaCorregida', 'TiempoTotal', 'VacioPromedio',
    'NivelAguaFinalExcel', 'NivelFlnaFinalExcel', 'EspesorFlnaFinal',
    'RelacionFlnaAgua', 'Vuelta1FlnaExtraida', 'Vuelta2FlnaExtraida',
    'Vuelta3FlnaExtraida', 'Vuelta4FlnaExtraida'
]);

function usage () {
    console.log(`Uso desde back/:
  node --expose-gc scripts/importar-wfm.js preparar <original.xlsx> [...]
  node --expose-gc scripts/importar-wfm.js diagnosticar [-v] <copia-input.xlsx> [...]
  node --expose-gc scripts/importar-wfm.js importar [-v] --destino HOST:PUERTO/BASE --confirmar <copia-input.xlsx> [...]

Preparar nunca sobrescribe una copia. Diagnosticar consulta MySQL sin escribir.
Importar exige la confirmación explícita del destino mostrado por diagnosticar.
Por defecto el log es resumido; -v incluye todas las visitas y mediciones.`);
}

async function hash (file) {
    return createHash('sha256').update(await fs.readFile(file)).digest('hex');
}

async function preparar (original) {
    if (!/\.xlsx$/i.test(original)) throw new Error('Solo se admiten archivos .xlsx');
    await fs.mkdir(inputDir, { recursive: true });
    const destino = path.join(inputDir, `${path.basename(original, path.extname(original))}-input.xlsx`);
    await fs.copyFile(original, destino, constants.COPYFILE_EXCL);
    let excel, libro;
    try {
        const excelRequire = createRequire(require.resolve('exceljs'));
        const JSZip = excelRequire('jszip');
        const zip = await JSZip.loadAsync(await fs.readFile(destino));
        const vinculos = Object.keys(zip.files).filter(name => /^xl\/externalLinks\/externalLink\d+\.xml$/i.test(name));
        const { Object: ActiveXObject, release } = require('winax');
        excel = new ActiveXObject('Excel.Application');
        excel.Visible = false;
        excel.DisplayAlerts = false;
        excel.EnableEvents = false;
        excel.AskToUpdateLinks = false;
        excel.AutomationSecurity = 3;
        // UpdateLinks=0: nunca actualizar vínculos al abrir.
        libro = excel.Workbooks.Open(destino, 0, false);
        excel.CalculateFullRebuild();
        libro.Save();
        libro.Close(false);
        release(libro);
        libro = null;
        excel.Quit();
        release(excel);
        excel = null;
        const resumen = {
            original: path.resolve(original),
            originalSha256: await hash(original),
            copia: destino,
            copiaSha256: await hash(destino),
            preparado: new Date().toISOString(),
            vinculosActualizados: false,
            vinculosExternos: vinculos
        };
        await fs.writeFile(`${destino}.preparado.json`, JSON.stringify(resumen, null, 2), { flag: 'wx' });
        console.log(`Preparado: ${destino} SHA256=${resumen.copiaSha256} (vínculos externos sin actualizar)`);
    } catch (error) {
        throw new Error(`Falló la preparación de ${destino}; no usar la copia incompleta: ${error.message}`);
    } finally {
        if (libro) {
            try { libro.Close(false); } catch {}
            try { require('winax').release(libro); } catch {}
        }
        if (excel) {
            try { excel.Quit(); } catch {}
            try { require('winax').release(excel); } catch {}
        }
        if (global.gc) global.gc();
    }
}

function valor (cell, formulasVacias) {
    const v = cell.value;
    if (v && typeof v === 'object' && !(v instanceof Date)) {
        // ExcelJS omite resultados falsy en cell.value, pero cell.result conserva el cero.
        if ('formula' in v || 'sharedFormula' in v) {
            if (formulasVacias?.has(`${cell.worksheet.name}!${cell.address}`)) return '';
            return cell.result ?? null;
        }
        if ('error' in v) return v;
        if ('text' in v) return v.text;
        if ('richText' in v) return v.richText.map(x => x.text).join('');
    }
    return v;
}

function fecha (v) {
    if (!(v instanceof Date) || Number.isNaN(v.getTime())) return null;
    return v.toISOString().slice(0, 10);
}

function incidente (plan, tipo, hoja, celda, detalle) {
    plan.incidencias.push({ tipo, hoja, celda, detalle });
}

// Escalas y longitudes se toman de la migración vigente, no de inferencias de Excel.
export async function esquema () {
    const sql = await fs.readFile(path.resolve('sql/migraciones/2026-12-11-01-WFM-SeguimientoPozos.sql'), 'utf8');
    const result = {};
    for (const [, tabla, cuerpo] of sql.matchAll(/CREATE TABLE `([^`]+)` \(([\s\S]*?)\) ENGINE=/g)) {
        result[tabla] = {};
        for (const [, nombre, tipo, p, s] of cuerpo.matchAll(/^\s*`([^`]+)`\s+(decimal|varchar|int|tinyint)(?:\((\d+)(?:,(\d+))?\))?/gim)) {
            result[tabla][nombre] = { tipo: tipo.toLowerCase(), precision: Number(p), escala: Number(s || 0) };
        }
    }
    return result;
}

export function convertir (plan, hoja, cell, campo, columnas, out) {
    const spec = columnas[campo];
    if (!spec) throw new Error(`Campo no encontrado en la migración: ${campo}`);
    let v = valor(cell, plan.formulasVacias);
    const loc = cell.address;
    if (cell.formula && v === null) {
        incidente(plan, 'formula_sin_valor_representable', hoja, loc, `${campo}: sin resultado → NULL`);
    }
    if (v === null || v === undefined || v === '') return;
    if (v && typeof v === 'object' && v.error) {
        incidente(plan, 'error_excel_convertido_a_cero', hoja, loc, `${v.error} → 0 (${campo})`);
        v = 0;
    }
    if (spec.tipo === 'varchar') {
        v = String(v);
        if ([...v].length > spec.precision) {
            if (campo !== 'RecipientesLlenos') throw new Error(`${hoja}!${loc}: ${campo} supera ${spec.precision} caracteres`);
            incidente(plan, 'truncamiento', hoja, loc, `${campo}: ${v} → ${[...v].slice(0, spec.precision).join('')}`);
            v = [...v].slice(0, spec.precision).join('');
        }
        out[campo] = v;
        return;
    }
    if (typeof v === 'string') {
        if (textoPar.has(campo)) {
            const textSpec = columnas[`${campo}Texto`];
            if ([...v].length > textSpec.precision) throw new Error(`${hoja}!${loc}: texto demasiado largo para ${campo}Texto`);
            out[`${campo}Texto`] = v;
            return;
        }
        throw new Error(`${hoja}!${loc}: texto ${JSON.stringify(v)} no representable en ${campo}`);
    }
    if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error(`${hoja}!${loc}: valor no numérico en ${campo}`);
    const scale = spec.escala;
    const redondeado = Number(v.toFixed(scale));
    if (spec.tipo === 'decimal' && Math.abs(redondeado) >= 10 ** (spec.precision - scale)) {
        throw new Error(`${hoja}!${loc}: ${campo} fuera de rango: ${v}`);
    }
    if ((spec.tipo === 'int' || spec.tipo === 'tinyint') && (redondeado < -2147483648 || redondeado > 2147483647)) {
        throw new Error(`${hoja}!${loc}: entero fuera de rango`);
    }
    out[campo] = redondeado;
}

function leerCampos (plan, sheet, row, mapa, columns) {
    const obj = {};
    for (const [col, campo] of Object.entries(mapa)) convertir(plan, sheet.name, sheet.getCell(`${col}${row}`), campo, columns, obj);
    return obj;
}

export function completarVisitasAnteriores (visitas, mediciones) {
    if (!mediciones.length) return [];
    const primeraFila = Math.min(...mediciones.map(medicion => medicion.filaVisita));
    return visitas.filter(visita => visita.fila < primeraFila)
        .map(visita => ({ fila: null, filaVisita: visita.fila, IncluidoEnSeguimiento: 1 }));
}

// ExcelJS no conserva el resultado "" de fórmulas serializado como <v/>.
export async function formulasConResultadoVacio (contenido) {
    const excelRequire = createRequire(require.resolve('exceljs'));
    const zip = await excelRequire('jszip').loadAsync(contenido);
    const { SaxesParser } = excelRequire('saxes');
    const parsear = async (nombre, onOpen) => {
        const entry = zip.file(nombre);
        if (!entry) throw new Error(`Archivo XLSX incompleto: falta ${nombre}`);
        const parser = new SaxesParser();
        parser.on('opentag', onOpen);
        parser.write(await entry.async('string')).close();
    };
    const hojas = [];
    const relaciones = new Map();
    await parsear('xl/workbook.xml', tag => {
        if (tag.name === 'sheet') hojas.push({ nombre: tag.attributes.name, relacion: tag.attributes['r:id'] });
    });
    await parsear('xl/_rels/workbook.xml.rels', tag => {
        if (tag.name === 'Relationship' && tag.attributes.TargetMode !== 'External') relaciones.set(tag.attributes.Id, tag.attributes.Target);
    });
    const resultado = new Set();
    for (const hoja of hojas) {
        const destino = relaciones.get(hoja.relacion);
        if (!destino) throw new Error(`No se encontró el archivo de la hoja ${hoja.nombre}`);
        const archivo = destino.startsWith('/') ? destino.slice(1) : path.posix.join('xl', destino);
        let celda;
        let enValor = false;
        const entry = zip.file(archivo);
        if (!entry) throw new Error(`Archivo XLSX incompleto: falta ${archivo}`);
        const parser = new SaxesParser();
        parser.on('opentag', tag => {
            if (tag.name === 'c') celda = { direccion: tag.attributes.r, tipo: tag.attributes.t, formula: false, tieneValor: false, texto: '' };
            else if (celda && tag.name === 'f') celda.formula = true;
            else if (celda && tag.name === 'v') { celda.tieneValor = true; enValor = true; }
        });
        parser.on('text', texto => { if (celda && enValor) celda.texto += texto; });
        parser.on('closetag', tag => {
            if (tag.name === 'v') enValor = false;
            if (tag.name === 'c' && celda) {
                if (celda.formula && celda.tipo === 'str' && celda.tieneValor && celda.texto === '') resultado.add(`${hoja.nombre}!${celda.direccion}`);
                celda = null;
            }
        });
        parser.write(await entry.async('string')).close();
    }
    return resultado;
}

export async function analizar (file, schema, plan) {
    if (!file.toLowerCase().endsWith('-input.xlsx')) throw new Error('Solo se analizan copias -input.xlsx preparadas');
    const manifiesto = JSON.parse(await fs.readFile(`${file}.preparado.json`, 'utf8'));
    if (manifiesto.copiaSha256 !== await hash(file)) throw new Error('La copia no coincide con el hash registrado al prepararla');
    const libro = new ExcelJS.Workbook();
    await libro.xlsx.readFile(file);
    Object.defineProperty(plan, 'formulasVacias', { value: await formulasConResultadoVacio(await fs.readFile(file)), configurable: true });
    const medidas = libro.worksheets.filter(s => /^medidas contenedor$/i.test(s.name.trim()));
    if (medidas.length !== 1) throw new Error('No se encontró una única hoja Medidas contenedor');
    const sheet = medidas[0];
    Object.assign(plan, {
        sha256: await hash(file),
        cabecera: valor(sheet.getCell('B1')),
        reglas: reglasImportacion,
        visitas: [],
        pozos: []
    });
    for (const vinculo of manifiesto.vinculosExternos || []) incidente(plan, 'vinculo_externo_no_actualizado', '', '', vinculo);
    const m = path.basename(file).match(/SegMonPozos-(\d+)-(\d+)-input\.xlsx$/i);
    if (!m) throw new Error('El nombre de la copia debe ser SegMonPozos-PROYECTO-SUBPROYECTO-input.xlsx');
    plan.codigoArchivo = `${m[1]}-${m[2]}`;
    plan.codigos = [plan.codigoArchivo];
    if (m[1] === '252276') plan.codigos.push(`201894-${m[2]}`);
    const porFila = new Map();
    for (let row = 5; row <= sheet.rowCount; row++) {
        const f = fecha(valor(sheet.getCell(`A${row}`)));
        if (!f) continue;
        const visita = { fila: row, Fecha: f, Orden: plan.visitas.length + 1, Origen: 'historico', ...leerCampos(plan, sheet, row, visitas, schema.WFM_Visitas) };
        porFila.set(row, visita);
        plan.visitas.push(visita);
    }
    if (!plan.visitas.length) throw new Error('No se encontraron visitas con fecha');
    const fechas = new Map();
    for (const v of plan.visitas) fechas.set(v.Fecha, [...(fechas.get(v.Fecha) || []), v]);
    for (const [f, list] of fechas) if (list.length > 1) incidente(plan, 'fecha_repetida', sheet.name, '', `${f}: filas ${list.map(x => x.fila).join(', ')}`);
    const auxiliares = new Set(['%flna recuperado', '%agua recuperada', 'proceso']);
    for (const s of libro.worksheets) {
        if (s === sheet || auxiliares.has(s.name.toLowerCase().trim())) continue;
        if (s.name.length > 20) throw new Error(`Nombre de hoja no representable: ${s.name}`);
        const pozo = { Nombre: s.name, OrdenPresentacion: plan.pozos.length + 1, mediciones: [] };
        for (const [cell, campo] of Object.entries({ AB2: 'FactorBalde', H3: 'EspesorInicialReferencia', AE2: 'RadioAuxiliar' })) {
            convertir(plan, s.name, s.getCell(cell), campo, schema.WFM_Pozos, pozo);
        }
        const usados = new Set();
        for (let row = 5; row <= s.rowCount; row++) {
            const cell = s.getCell(`B${row}`);
            const f = fecha(valor(cell));
            if (!f) continue;
            const referencia = filaMedidas(cell.formula);
            let visita = referencia ? porFila.get(referencia) : null;
            if (referencia && (!visita || visita.Fecha !== f)) throw new Error(`${s.name}!B${row}: referencia a visita inexistente o fecha distinta`);
            if (!referencia) {
                const candidatas = fechas.get(f) || [];
                if (candidatas.length !== 1) throw new Error(`${s.name}!B${row}: fecha ${f} sin referencia inequívoca`);
                visita = candidatas[0];
            }
            if (usados.has(visita.fila)) throw new Error(`${s.name}!B${row}: visita duplicada para el mismo pozo`);
            usados.add(visita.fila);
            const datos = leerCampos(plan, s, row, pozos, schema.WFM_VisitaPozos);
            // Fecha y fórmulas de arrastre por sí solas no demuestran medición.
            if (!Object.keys(datos).length) continue;
            pozo.mediciones.push({ fila: row, filaVisita: visita.fila, IncluidoEnSeguimiento: 1, ...datos });
        }
        if (pozo.mediciones.length) {
            const primeraFila = Math.min(...pozo.mediciones.map(medicion => medicion.filaVisita));
            const anteriores = completarVisitasAnteriores(plan.visitas, pozo.mediciones);
            pozo.mediciones.unshift(...anteriores);
            if (anteriores.length) incidente(plan, 'visitas_anteriores_sin_datos', s.name, '', `${anteriores.length} visitas anteriores a la fila ${primeraFila}: campos NULL`);
        }
        plan.pozos.push(pozo);
    }
    return plan;
}

async function destinoActual (conn) {
    const [rows] = await conn.query('SELECT @@hostname AS hostServidor, @@port AS puertoServidor, DATABASE() AS base');
    return rows[0];
}

export function conciliarPozos (plan, catalogo) {
    // La conciliación se repite al importar; no duplicar los avisos del diagnóstico.
    plan.incidencias = plan.incidencias.filter(i => !['pozo_protocol_sin_coincidencia', 'pozo_protocol_ambiguo'].includes(i.tipo));
    const utilizados = new Map();
    for (const pozo of plan.pozos) {
        delete pozo.PozoProtocolId;
        const matches = catalogo.filter(p => p.Nombre?.trim().toLocaleLowerCase('es') === pozo.Nombre.trim().toLocaleLowerCase('es'));
        if (matches.length > 1) {
            incidente(plan, 'pozo_protocol_ambiguo', pozo.Nombre, '', `IDs coincidentes: ${matches.map(p => p.Id).join(', ')}`);
            throw new Error(`Pozo ambiguo en Protocol: ${pozo.Nombre}`);
        }
        if (!matches.length) {
            incidente(plan, 'pozo_protocol_sin_coincidencia', pozo.Nombre, '', 'Se creará el pozo de seguimiento sin vínculo a Protocol');
            continue;
        }
        const id = matches[0].Id;
        if (utilizados.has(id)) {
            incidente(plan, 'pozo_protocol_ambiguo', pozo.Nombre, '', `Coincide con el mismo pozo Protocol ${id} que la hoja ${utilizados.get(id)}`);
            throw new Error(`Varias hojas coinciden con el pozo Protocol ${id}`);
        }
        utilizados.set(id, pozo.Nombre);
        pozo.PozoProtocolId = id;
    }
}

async function conciliar (conn, plan) {
    let sub;
    for (const codigo of plan.codigos) {
        const [rows] = await conn.execute('SELECT S.Id, S.Codigo, P.Codigo AS Proyecto FROM SubProyectos S JOIN Proyectos P ON P.Id = S.ProyectoId WHERE S.Codigo = ?', [codigo]);
        if (rows.length > 1) throw new Error(`Subproyecto ambiguo: ${codigo}`);
        if (rows.length === 1) { sub = rows[0]; break; }
    }
    if (!sub) throw new Error(`Subproyecto no encontrado: ${plan.codigos.join(', ')}`);
    plan.subproyecto = sub;
    const [existentes] = await conn.execute('SELECT COUNT(*) AS total FROM WFM_Visitas WHERE SubProyectoId = ?', [sub.Id]);
    const [pozosExistentes] = await conn.execute('SELECT Id, Nombre FROM WFM_Pozos WHERE SubProyectoId = ?', [sub.Id]);
    if (Number(existentes[0].total) || pozosExistentes.length) throw new Error(`El subproyecto ${sub.Id} ya tiene datos WFM; requiere revisión para evitar duplicados`);
    const [catalogo] = await conn.execute('SELECT Id, Nombre FROM Pozos WHERE SubProyectoId = ?', [sub.Id]);
    conciliarPozos(plan, catalogo);
}

async function insertar (conn, tabla, valores) {
    const keys = Object.keys(valores);
    const [result] = await conn.execute(`INSERT INTO \`${tabla}\` (${keys.map(k => `\`${k}\``).join(',')}) VALUES (${keys.map(() => '?').join(',')})`, keys.map(k => valores[k]));
    return result.insertId;
}

async function comparar (conn, tabla, id, campos, ubicacion) {
    const [rows] = await conn.execute(`SELECT * FROM \`${tabla}\` WHERE Id = ?`, [id]);
    for (const [campo, esperado] of Object.entries(campos)) {
        const real = rows[0][campo];
        const iguales = typeof esperado === 'number' ? real !== null && Number(real) === esperado : real === esperado;
        if (!iguales) throw new Error(`Comparación fallida ${ubicacion}, ${campo}: ${esperado} != ${real}`);
    }
}

async function importar (conn, plan) {
    await conn.beginTransaction();
    try {
        await conciliar(conn, plan);
        const ids = new Map();
        for (const visita of plan.visitas) {
            const { fila, ...datos } = visita;
            const id = await insertar(conn, 'WFM_Visitas', { SubProyectoId: plan.subproyecto.Id, ...datos });
            ids.set(fila, id);
            const verificables = { ...datos };
            delete verificables.Fecha;
            await comparar(conn, 'WFM_Visitas', id, verificables, `Medidas contenedor!fila ${fila}`);
        }
        for (const pozo of plan.pozos) {
            const { mediciones, ...datos } = pozo;
            const pozoId = await insertar(conn, 'WFM_Pozos', { SubProyectoId: plan.subproyecto.Id, ...datos });
            for (const medicion of mediciones) {
                const { fila, filaVisita, ...campos } = medicion;
                const visitaId = ids.get(filaVisita);
                const id = await insertar(conn, 'WFM_VisitaPozos', { VisitaId: visitaId, WfmPozoId: pozoId, ...campos });
                // Comparación de todos los campos insertados, no solo una muestra.
                await comparar(conn, 'WFM_VisitaPozos', id, campos, `${pozo.Nombre}!fila ${fila}`);
            }
        }
        await conn.commit();
    } catch (error) {
        await conn.rollback();
        throw error;
    }
}

export function argumentosVerbosos (args) {
    return { verbose: args.includes('-v'), restantes: args.filter(arg => arg !== '-v') };
}

export function crearLog (plan, modo, verbose) {
    const { visitas, pozos, ...cabecera } = plan;
    const resumen = {
        conteosCompletos: plan.estado !== 'error',
        visitas: visitas?.length ?? 0,
        pozos: pozos?.length ?? 0,
        mediciones: pozos?.reduce((total, pozo) => total + (pozo.mediciones?.length ?? 0), 0) ?? 0,
        pozosConVinculoPreparado: pozos?.filter(pozo => pozo.PozoProtocolId != null).length ?? 0,
        pozosSinVinculo: pozos?.filter(pozo => pozo.PozoProtocolId == null).length ?? 0
    };
    const comparacion = modo !== 'importar'
        ? 'No realizada durante el diagnóstico'
        : plan.estado === 'importado'
            ? 'Completada antes del commit: campos insertados de visitas excepto Fecha y de mediciones; no incluye pozos ni equivalencia visual'
            : 'No completada o importación fallida; consultar el error';
    const salida = {
        ...cabecera,
        modo,
        resumen,
        pozosResumen: pozos?.map(pozo => ({
            Nombre: pozo.Nombre,
            PozoProtocolId: pozo.PozoProtocolId ?? null,
            mediciones: pozo.mediciones?.length ?? 0
        })) ?? [],
        comparacion
    };
    if (verbose) {
        salida.visitas = visitas;
        salida.pozos = pozos;
    }
    return salida;
}

async function main () {
    const [modo, ...rawArgs] = process.argv.slice(2);
    if (!modo || modo === '--help') return usage();
    if (modo === 'preparar') {
        if (!rawArgs.length) throw new Error('Faltan archivos originales');
        for (const archivo of rawArgs) await preparar(path.resolve(archivo));
        return;
    }
    if (!['diagnosticar', 'importar'].includes(modo)) throw new Error('Modo desconocido');
    const { verbose, restantes: args } = argumentosVerbosos(rawArgs);
    const destIndex = args.indexOf('--destino');
    const destino = destIndex >= 0 ? args.splice(destIndex, 2)[1] : null;
    const confirmIndex = args.indexOf('--confirmar');
    const confirmar = confirmIndex >= 0;
    if (confirmar) args.splice(confirmIndex, 1);
    if (!args.length) throw new Error('Faltan copias -input.xlsx');
    if (modo === 'importar' && (!destino || !confirmar)) throw new Error('Importar requiere --destino HOST:PUERTO/BASE y --confirmar');
    const schema = await esquema();
    const { pool } = await import('../src/database/db.js');
    let conn;
    try {
        conn = await pool.getConnection();
        const actual = await destinoActual(conn);
        const configurado = `${process.env.DB_HOST}:${process.env.DB_PORT || '3306'}/${actual.base}`;
        console.log(`Destino configurado: ${configurado}; servidor MySQL: ${actual.hostServidor}:${actual.puertoServidor}/${actual.base}`);
        if (modo === 'importar' && destino !== configurado) throw new Error('El destino confirmado no coincide con la configuración efectiva');
        await fs.mkdir(logDir, { recursive: true });
        for (const archivo of args) {
            let plan = { archivo: path.resolve(archivo), incidencias: [] };
            try {
                plan = await analizar(archivo, schema, plan);
                await conciliar(conn, plan);
                if (modo === 'importar') await importar(conn, plan);
                plan.estado = modo === 'importar' ? 'importado' : 'diagnosticado';
            } catch (error) {
                plan.estado = 'error';
                plan.error = error.message;
                process.exitCode = 1;
            }
            const nombre = `${path.basename(archivo, '.xlsx')}-${Date.now()}-${Math.random().toString(16).slice(2)}.json`;
            const log = path.join(logDir, nombre);
            await fs.writeFile(log, JSON.stringify(crearLog(plan, modo, verbose), null, 2), { flag: 'wx' });
            console.log(`${plan.archivo}: ${plan.estado}; visitas=${plan.visitas?.length ?? 0}; pozos=${plan.pozos?.length ?? 0}; incidencias=${plan.incidencias.length}; log=${log}${plan.error ? `; error=${plan.error}` : ''}`);
        }
    } finally {
        if (conn) conn.release();
        await pool.end();
    }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
