import fs from 'node:fs/promises';
import path from 'node:path';
import { generarLibroWfm } from './wfm-generar-libro.js';

async function main () {
    const args = process.argv.slice(2);
    if (args.includes('--help')) {
        console.log('Uso desde back/: node scripts/generar-excel-wfm.js --subproyecto <ID>');
        return;
    }
    if (args.length !== 2 || args[0] !== '--subproyecto' || !/^[1-9]\d*$/.test(args[1])) {
        throw new Error('Uso: node scripts/generar-excel-wfm.js --subproyecto <ID numérico>');
    }
    const id = Number(args[1]);
    if (!Number.isSafeInteger(id) || id > 2147483647) throw new Error('ID de subproyecto fuera de rango');
    const { pool } = await import('../src/database/db.js');
    let conn;
    let datos;
    try {
        console.log(`Conexión configurada: ${process.env.DB_HOST}:${process.env.DB_PORT || '3306'}/${process.env.DB_DATABASE}`);
        conn = await pool.getConnection();
        await conn.query('SET TRANSACTION READ ONLY');
        await conn.query('START TRANSACTION WITH CONSISTENT SNAPSHOT');
        try {
            const [subproyectos] = await conn.execute('SELECT Id, Codigo, NombreLocacion FROM SubProyectos WHERE Id = ?', [id]);
            if (subproyectos.length !== 1) throw new Error(`Subproyecto no encontrado: ${id}`);
            const [visitas] = await conn.execute("SELECT v.*, DATE_FORMAT(v.Fecha, '%Y-%m-%d') AS FechaExcel FROM WFM_Visitas v WHERE v.SubProyectoId = ? ORDER BY v.Orden, v.Id", [id]);
            const [pozos] = await conn.execute('SELECT * FROM WFM_Pozos WHERE SubProyectoId = ? ORDER BY OrdenPresentacion IS NULL, OrdenPresentacion, Id', [id]);
            const [mediciones] = await conn.execute('SELECT vp.* FROM WFM_VisitaPozos vp JOIN WFM_Visitas v ON v.Id = vp.VisitaId JOIN WFM_Pozos p ON p.Id = vp.WfmPozoId WHERE v.SubProyectoId = ? OR p.SubProyectoId = ?', [id, id]);
            datos = { subproyecto: subproyectos[0], visitas, pozos, mediciones };
            await conn.commit();
        } catch (error) {
            await conn.rollback();
            throw error;
        }
    } finally {
        if (conn) conn.release();
        await pool.end();
    }
    const { libro, incidencias } = generarLibroWfm(datos);
    const directorio = path.resolve('scripts/output');
    await fs.mkdir(directorio, { recursive: true });
    const archivo = path.join(directorio, `WFM-subproyecto-${id}-${Date.now()}.xlsx`);
    await fs.writeFile(archivo, await libro.xlsx.writeBuffer(), { flag: 'wx' });
    console.log(`Generado: ${archivo}`);
    console.log(`Subproyecto ${datos.subproyecto.Codigo}: ${datos.visitas.length} visitas, ${datos.pozos.length} pozos, ${datos.mediciones.length} mediciones.`);
    for (const aviso of incidencias) console.warn(`AVISO: ${aviso}`);
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
