# Importación histórica WFM

Ejecutar desde `back/`, con la versión de Node del proyecto y Excel de escritorio en Windows. No usar los libros originales como entrada de diagnóstico o importación.

1. Preparar una o más copias:

   ```powershell
   node --expose-gc scripts/importar-wfm.js preparar "C:\ruta\SegMonPozos-201894-154.xlsx"
   ```

   Se crea la copia en `scripts/input/` y un manifiesto con hashes. No se sobrescriben copias existentes. Si falla Excel, la copia queda sin manifiesto válido y debe revisarse manualmente antes de volver a intentar. Los vínculos externos detectados se registran y no se actualizan; sus resultados pueden depender de valores almacenados.

2. Configurar el entorno local de `back/` y diagnosticar:

   ```powershell
   node --expose-gc scripts/importar-wfm.js diagnosticar "scripts/input/SegMonPozos-201894-154-input.xlsx"
   ```

   El log es resumido por defecto: incluye subproyecto, totales, pozos y vínculos, incidencias y resultado. Para incluir además todas las visitas y mediciones preparadas, agregar `-v`:

   ```powershell
   node --expose-gc scripts/importar-wfm.js diagnosticar -v "scripts/input/SegMonPozos-201894-154-input.xlsx"
   ```

   El comando consulta catálogos y muestra el destino, pero no modifica la base. Revisar el JSON de `scripts/logs/`, especialmente las incidencias. Una coincidencia única de nombre dentro del mismo subproyecto, ignorando mayúsculas y espacios exteriores, se prepara como vínculo a Protocol y se guardará al importar. Si no hay coincidencia, se informa y el pozo de seguimiento se creará sin vínculo; ante coincidencias ambiguas se detiene el libro. Si hay datos WFM previos para el subproyecto, no se continúa. Generar un diagnóstico nuevo después de actualizar el script: los logs anteriores no se modifican.

   Los valores se redondean a la escala de la columna sin generar alertas de redondeo. Los parámetros `Medidas contenedor!AI4` y `AK4` y la constante π en `AE3` de los pozos tampoco generan incidencias. La copia es la fuente de los valores. Un resultado de fórmula `0` se conserva como cero. Una fórmula con resultado `""` se guarda como `NULL` sin generar un aviso por celda; una fórmula realmente sin resultado también se guarda como `NULL`, pero se informa para revisión. El modelo no distingue esos dos casos; el diagnóstico los distingue mediante el XML de la copia.

3. Solo después de confirmar explícitamente que el destino es el correcto, importar:

   ```powershell
   node --expose-gc scripts/importar-wfm.js importar --destino "HOST:PUERTO/BASE" --confirmar "scripts/input/SegMonPozos-201894-154-input.xlsx"
   ```

   Sustituir `HOST:PUERTO/BASE` por el destino configurado mostrado en el diagnóstico. También se puede agregar `-v` para conservar el detalle completo en el log de importación. Se realiza una transacción por libro. Los errores de Excel se sustituyen por cero y se registran; los valores fuera de rango y textos no representables detienen el libro. Las fechas repetidas se identifican mediante referencia de celda o, si no existe, una fecha inequívoca.

El log contiene información del cliente: protegerlo y acordar su retención. El proceso compara campos insertados de visitas y mediciones antes de confirmar cada transacción, pero no valida la equivalencia visual ni funcional del Excel o del Word. Verificar también las hojas auxiliares de porcentajes: todavía no se comparan automáticamente.

## Generar un Excel de prueba desde la base

Después de importar datos y verificar la configuración de conexión local, ejecutar desde `back/`:

```powershell
node scripts/generar-excel-wfm.js --subproyecto 330
```

El argumento es el **ID numérico de `SubProyectos`**, no el código. El script realiza consultas de solo lectura, sin modificar tablas, y crea un archivo nuevo en `scripts/output/` sin sobrescribir otro archivo. No usa el `-input.xlsx` ni una plantilla como fuente: los formatos y encabezados son aproximados y se construyen en código.

El libro vuelca los datos persistidos para `Medidas contenedor` y cada pozo. Si un valor numérico y su par textual coexisten, muestra el número y avisa en consola; si solo hay texto, muestra el texto. Las hojas de porcentajes se reconstruyen con los volúmenes diarios guardados, por lo que pueden diferir de las hojas históricas. Se conserva la secuencia por `Orden`, incluso con fechas repetidas.

No se restauran fórmulas históricas, errores originales convertidos a cero, cadenas vacías distinguidas de `NULL`, parámetros no guardados, ni el formato exacto del Excel original. El libro generado contiene valores y no es equivalente al original como planilla editable. El script todavía **no compara automáticamente** la salida con la copia `-input.xlsx`; esa comparación y la revisión visual de Excel y Word siguen pendientes.
