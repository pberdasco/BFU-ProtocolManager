-- Modelo para incluir WFM en Protocol Manager

-- Diseño preliminar basado en matriz-formulario-excel-modelo.md.
-- No hay tablas propias para vueltas, recipientes, calculados o porcentajes.
-- Los tipos DECIMAL son provisionales: validar rango, escala y unidades por campo.
-- Los pares numero/texto representan estados de negocio como n.m., n.d. y Seco.
-- Numero y texto pueden coexistir: el numero es el valor normalizado y el
-- texto conserva el valor curado original cuando corresponda, por ejemplo PEL.
-- Ambos NULL indican ausencia no clasificada; no inventar texto en históricos.
-- No se crean pares por errores Excel: su resolución queda pendiente de negocio.
-- NULL y cero son distintos. Cómo preservar celda vacía frente a resultado ""
-- sigue pendiente, especialmente en columnas calculadas y gráficos.
-- Los históricos se leen desde la copia -input recalculada por Excel.
-- Los valores fijos históricos se importan igual que los resultados de fórmulas.
-- Los errores #VALUE! y #DIV/0! se resolverán por otro mecanismo a definir.
-- Pendientes antes de aprobar:
-- 1. Comparar campo por campo con formularios y varios libros históricos.
-- 2. Definir tipos, precisión, unidades, estados especiales, errores y ausencia.
-- 3. Validar factores variables, datos de cabecera, orden y diferencias N/AE,
--    O/AO y S/T con los valores generales, evitando duplicados innecesarios.
-- 4. Validar que visita, pozo de seguimiento y pozo Protocol correspondan al
--    mismo subproyecto. Las FK simples no garantizan esa condición.
-- 5. Decidir reglas de unicidad de nombres y orden, y correcciones históricas.
-- 6. Definir recuperación durable cuando Excel se graba y MySQL no crea visita.
-- 7. El log de importación y la reconstrucción de porcentajes no son tablas.
-- Origen: formulario curado WFM, libro histórico preparado o cálculo de alta.
-- Destino Excel: letras relativas a la fila del pozo o de Medidas contenedor.
-- Los datos sin escritura directa se conservan para reconstruir el formulario.
-- En WFM_VisitaPozos se usan DECIMAL(6,3) y (10,3) para datos habituales.
-- Se usan cuatro decimales para campos que admiten PEL y skimmer; tres para el resto.
-- La reducción de escala redondea y puede convertir valores pequeños en cero.
-- No se encontraron extracciones históricas 5 a 7 en los seis libros revisados.

CREATE TABLE `WFM_Pozos` (
  `Id` int NOT NULL AUTO_INCREMENT COMMENT 'Identificador del pozo de seguimiento',
  `SubProyectoId` int NOT NULL COMMENT 'Subproyecto propietario del pozo de seguimiento',
  `PozoProtocolId` int DEFAULT NULL COMMENT 'Vinculo opcional al catalogo principal',
  `Nombre` varchar(20) NOT NULL COMMENT 'Origen: pozo del formulario o nombre de hoja historica; identifica la hoja Excel',
  -- Auxiliar para buscar variantes de escritura y proponer coincidencias.
  -- No reemplaza el nombre original ni confirma por sí solo una vinculación.
  `NombreNormalizado` varchar(20) DEFAULT NULL COMMENT 'Nombre auxiliar para buscar variantes; no confirma identidad ni vinculacion',
  `OrdenPresentacion` int DEFAULT NULL COMMENT 'Orden del pozo en el libro de seguimiento',
  -- Parámetros de cabecera observados en hojas de pozo, sujetos a validación.
  -- AB2 es factor de balde, H3 referencia inicial y AE2/AE3 auxiliares.
  `FactorBalde` decimal(6,3) DEFAULT NULL COMMENT 'Factor de conversion de balde de la cabecera del pozo; Excel AB2',
  `EspesorInicialReferencia` decimal(6,3) DEFAULT NULL COMMENT 'Espesor de referencia de la cabecera del pozo; Excel H3',
  `RadioAuxiliar` decimal(10,3) DEFAULT NULL COMMENT 'Valor auxiliar de radio observado en Excel AE2; uso y redondeo a validar',
  PRIMARY KEY (`Id`),
  KEY `WFM_Pozos_SubProyecto_idx` (`SubProyectoId`),
  KEY `WFM_Pozos_PozoProtocol_idx` (`PozoProtocolId`),
  CONSTRAINT `WFM_Pozos_SubProyecto_fk` FOREIGN KEY (`SubProyectoId`) REFERENCES `SubProyectos` (`Id`),
  CONSTRAINT `WFM_Pozos_PozoProtocol_fk` FOREIGN KEY (`PozoProtocolId`) REFERENCES `Pozos` (`Id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `WFM_Visitas` (
  `Id` int NOT NULL AUTO_INCREMENT COMMENT 'Identificador de la visita de seguimiento',
  `SubProyectoId` int NOT NULL COMMENT 'Subproyecto al que pertenece la visita',
  `Fecha` date NOT NULL COMMENT 'Origen: cabecera.fecha o historico; destino: Medidas A; puede repetirse',
  `Orden` int NOT NULL COMMENT 'Secuencia de la visita dentro del seguimiento',
  `Operador` varchar(50) DEFAULT NULL COMMENT 'Origen: cabecera.operador o historico; destino: Medidas B, tecnico',
  `Responsable` varchar(50) DEFAULT NULL COMMENT 'Origen: cabecera.responsable; sin escritura directa en Excel actual',
  `HoraLlegada` time DEFAULT NULL COMMENT 'Origen: cabecera.hora_llegada; sin escritura directa en Excel actual',
  `HoraSalida` time DEFAULT NULL COMMENT 'Origen: cabecera.hora_salida; sin escritura directa en Excel actual',
  `Observaciones` varchar(80) COMMENT 'Origen: historico Medidas C; el formulario actual no escribe este campo',
  `Origen` varchar(20) NOT NULL COMMENT 'WFM o historico',
  -- Medidas contenedor D:F: pueden ser números, guiones o listas históricas.
  -- Conservar el texto evita interpretar una lista como una cantidad.
  `RecipientesLlenos` varchar(15) DEFAULT NULL COMMENT 'Origen: recipientes_b.recipientes_llenos o historico; destino: Medidas D',
  `RecipientesRetirados` varchar(15) DEFAULT NULL COMMENT 'Origen: historico Medidas E; sin campo de formulario actual identificado',
  `RecipientesUtilizados` varchar(15) DEFAULT NULL COMMENT 'Origen: historico Medidas F; sin campo de formulario actual identificado',
  -- Primer recipiente: G:K, nivel de fondo y espesores al llegar y al retirarse.
  `Recipiente1NivelFondo` decimal(6,2) DEFAULT NULL COMMENT 'Origen: recipientes_b.nivel_fondo_1 o historico; destino: Medidas G',
  `Recipiente1EspesorTotalLlegada` decimal(6,3) DEFAULT NULL COMMENT 'Origen: recipiente 1 espesor_liquido_al_llegar; destino: Medidas H',
  `Recipiente1EspesorAguaLlegada` decimal(6,3) DEFAULT NULL COMMENT 'Origen: recipiente 1 espesor_agua_al_llegar; destino: Medidas I',
  `Recipiente1EspesorTotalRetiro` decimal(6,3) DEFAULT NULL COMMENT 'Origen: recipiente 1 espesor_liquido_al_retirarse; destino: Medidas J',
  `Recipiente1EspesorAguaRetiro` decimal(6,3) DEFAULT NULL COMMENT 'Origen: recipiente 1 espesor_agua_al_retirarse; destino: Medidas K',
  -- Segundo recipiente: L:P.
  `Recipiente2NivelFondo` decimal(6,2) DEFAULT NULL COMMENT 'Origen: recipientes_b.nivel_fondo_2 o historico; destino: Medidas L',
  `Recipiente2EspesorTotalLlegada` decimal(6,3) DEFAULT NULL COMMENT 'Origen: recipiente 2 espesor_liquido_al_llegar; destino: Medidas M',
  `Recipiente2EspesorAguaLlegada` decimal(6,3) DEFAULT NULL COMMENT 'Origen: recipiente 2 espesor_agua_al_llegar; destino: Medidas N',
  `Recipiente2EspesorTotalRetiro` decimal(6,3) DEFAULT NULL COMMENT 'Origen: recipiente 2 espesor_liquido_al_retirarse; destino: Medidas O',
  `Recipiente2EspesorAguaRetiro` decimal(6,3) DEFAULT NULL COMMENT 'Origen: recipiente 2 espesor_agua_al_retirarse; destino: Medidas P',
  -- Calculados aceptados de Medidas contenedor Q:AH, en orden de columnas.
  -- Los totales de recipientes y de pozos son circuitos distintos.
  `EspesorAguaDiaTambor` decimal(8,3) DEFAULT NULL COMMENT 'Calculado o historico: variacion diaria de agua en recipientes; Medidas Q',
  `EspesorFlnaDiaTambor` decimal(8,3) DEFAULT NULL COMMENT 'Calculado o historico: variacion diaria de FLNA en recipientes; Medidas R',
  `EspesorFlnaAcumuladoTambor` decimal(8,3) DEFAULT NULL COMMENT 'Calculado o historico: espesor acumulado FLNA de recipientes; Medidas S',
  `LitrosFlnaDiaTambor` decimal(8,3) DEFAULT NULL COMMENT 'Calculado o historico: litros diarios FLNA de recipientes; Medidas T',
  `LitrosAguaDiaTambor` decimal(8,3) DEFAULT NULL COMMENT 'Calculado o historico: litros diarios agua de recipientes; Medidas U',
  `LitrosFlnaAcumuladosTambor` decimal(8,3) DEFAULT NULL COMMENT 'Calculado o historico: litros acumulados FLNA de recipientes; Medidas V',
  `EspesorAguaAcumuladoTambor` decimal(8,3) DEFAULT NULL COMMENT 'Calculado o historico: espesor acumulado agua de recipientes; Medidas W',
  `ExtraccionAcumuladaAguaTambor` decimal(10,3) DEFAULT NULL COMMENT 'Calculado o historico: litros acumulados agua de recipientes; Medidas X',
  `ExtraccionTotalLiquidosTambor` decimal(10,3) DEFAULT NULL COMMENT 'Calculado o historico: litros totales acumulados recipientes; Medidas Y',
  `LitrosFlnaDiaBalde` decimal(8,3) DEFAULT NULL COMMENT 'Calculado o historico: litros diarios FLNA de pozos; Medidas Z',
  `LitrosFlnaAcumuladosBalde` decimal(8,3) DEFAULT NULL COMMENT 'Calculado o historico: litros acumulados FLNA de pozos; Medidas AA',
  `LitrosAguaDiaBalde` decimal(8,3) DEFAULT NULL COMMENT 'Calculado o historico: litros diarios agua de pozos; Medidas AB',
  `ExtraccionAcumuladaAguaBalde` decimal(10,3) DEFAULT NULL COMMENT 'Calculado o historico: litros acumulados agua de pozos; Medidas AC',
  `ExtraccionTotalLiquidosBalde` decimal(10,3) DEFAULT NULL COMMENT 'Calculado o historico: litros totales acumulados pozos; Medidas AD',
  `CorreccionFlnaLitros` decimal(10,3) DEFAULT NULL COMMENT 'Origen: correccion historica; destino: Medidas AE; no viene del formulario',
  `FlnaAcumuladoCorregidoLitros` decimal(10,3) DEFAULT NULL COMMENT 'Calculado o historico: acumulado FLNA corregido; Medidas AF',
  `DiasDesdeVisitaAnterior` int DEFAULT NULL COMMENT 'Calculado o historico: dias desde visita anterior; Medidas AG',
  `DiasDesdeInicio` int DEFAULT NULL COMMENT 'Calculado o historico: dias desde inicio; Medidas AH',
  PRIMARY KEY (`Id`),
  KEY `WFM_Visitas_SubProyectoOrden_idx` (`SubProyectoId`, `Orden`),
  CONSTRAINT `WFM_Visitas_SubProyecto_fk` FOREIGN KEY (`SubProyectoId`) REFERENCES `SubProyectos` (`Id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `WFM_VisitaPozos` (
  `Id` int NOT NULL AUTO_INCREMENT COMMENT 'Identificador de la informacion del pozo en la visita',
  `VisitaId` int NOT NULL COMMENT 'Visita a la que corresponden los datos',
  `WfmPozoId` int NOT NULL COMMENT 'Pozo del catalogo de seguimiento',
  `IncluidoEnSeguimiento` tinyint(1) DEFAULT NULL COMMENT 'Indica si el pozo se incorporo al seguimiento Excel',
  -- Vuelta 1: las dos primeras páginas del formulario son la misma vuelta.
  -- Una columna Texto conserva el estado original, por ejemplo n.m. o Pelicula.
  -- Número normalizado y texto original pueden coexistir cuando corresponda.
  `Vuelta1NivelAgua` decimal(6,3) DEFAULT NULL COMMENT 'Origen: medicion1 o 1_b profundidad_agua; destino: pozo C',
  `Vuelta1NivelAguaTexto` varchar(15) DEFAULT NULL COMMENT 'Origen: profundidad_agua textual vuelta 1 o historico; destino: pozo C',
  `Vuelta1NivelFlna` decimal(10,4) DEFAULT NULL COMMENT 'Origen: medicion1 o 1_b profundidad_FLNA; destino: pozo D',
  `Vuelta1NivelFlnaTexto` varchar(15) DEFAULT NULL COMMENT 'Origen: profundidad_FLNA textual vuelta 1 o historico; destino: pozo D',
  `Vuelta1EspesorFaseInformado` decimal(10,4) DEFAULT NULL COMMENT 'Origen: espesor_fase vuelta 1; decide alta de hoja, no se copia a Excel',
  `Vuelta1Vacio` decimal(6,3) DEFAULT NULL COMMENT 'Origen: vacio vuelta 1 en bar; contribuye al promedio de pozo J',
  `Vuelta1Tiempo` decimal(6,3) DEFAULT NULL COMMENT 'Origen: tiempo vuelta 1 en minutos; contribuye al total de pozo I',
  `Vuelta1LiquidoExtraido` decimal(10,3) DEFAULT NULL COMMENT 'Origen: liquido_extraido vuelta 1; sin escritura directa en Excel',
  `Vuelta1AguaExtraida` decimal(10,3) DEFAULT NULL COMMENT 'Origen: agua_extraida vuelta 1 o historico; destino: pozo AH',
  `Vuelta1FlnaExtraida` decimal(10,4) DEFAULT NULL COMMENT 'Origen: flna_extraida vuelta 1 o historico; destino: pozo W',
  `Vuelta1FlnaExtraidaTexto` varchar(15) DEFAULT NULL COMMENT 'Estado textual de FLNA extraida en vuelta 1',
  -- Vuelta 2.
  `Vuelta2NivelAgua` decimal(6,3) DEFAULT NULL COMMENT 'Origen: medicion2.profundidad_agua; puede aportar nivel final pozo K',
  `Vuelta2NivelAguaTexto` varchar(15) DEFAULT NULL COMMENT 'Estado textual del nivel de agua de vuelta 2',
  `Vuelta2NivelFlna` decimal(10,4) DEFAULT NULL COMMENT 'Origen: medicion2.profundidad_FLNA; puede aportar nivel final pozo L',
  `Vuelta2NivelFlnaTexto` varchar(15) DEFAULT NULL COMMENT 'Estado textual del nivel de FLNA de vuelta 2',
  `Vuelta2EspesorFaseInformado` decimal(10,4) DEFAULT NULL COMMENT 'Origen: medicion2.espesor_fase; sin escritura directa en Excel',
  `Vuelta2Vacio` decimal(6,3) DEFAULT NULL COMMENT 'Origen: vacio vuelta 2 en bar; contribuye al promedio de pozo J',
  `Vuelta2Tiempo` decimal(6,3) DEFAULT NULL COMMENT 'Origen: tiempo vuelta 2 en minutos; contribuye al total de pozo I',
  `Vuelta2LiquidoExtraido` decimal(10,3) DEFAULT NULL COMMENT 'Origen: liquido_extraido vuelta 2; sin escritura directa en Excel',
  `Vuelta2AguaExtraida` decimal(10,3) DEFAULT NULL COMMENT 'Agua extraida en vuelta 2; Excel AI; unidad a validar',
  `Vuelta2FlnaExtraida` decimal(10,4) DEFAULT NULL COMMENT 'FLNA extraida en vuelta 2; Excel X; unidad a validar',
  `Vuelta2FlnaExtraidaTexto` varchar(15) DEFAULT NULL COMMENT 'Estado textual de FLNA extraida en vuelta 2',
  -- Vuelta 3.
  `Vuelta3NivelAgua` decimal(6,3) DEFAULT NULL COMMENT 'Origen: medicion3.profundidad_agua; puede aportar nivel final pozo K',
  `Vuelta3NivelAguaTexto` varchar(15) DEFAULT NULL COMMENT 'Estado textual del nivel de agua de vuelta 3',
  `Vuelta3NivelFlna` decimal(10,4) DEFAULT NULL COMMENT 'Origen: medicion3.profundidad_FLNA; puede aportar nivel final pozo L',
  `Vuelta3NivelFlnaTexto` varchar(15) DEFAULT NULL COMMENT 'Estado textual del nivel de FLNA de vuelta 3',
  `Vuelta3EspesorFaseInformado` decimal(10,4) DEFAULT NULL COMMENT 'Origen: medicion3.espesor_fase; sin escritura directa en Excel',
  `Vuelta3Vacio` decimal(6,3) DEFAULT NULL COMMENT 'Origen: vacio vuelta 3 en bar; contribuye al promedio de pozo J',
  `Vuelta3Tiempo` decimal(6,3) DEFAULT NULL COMMENT 'Origen: tiempo vuelta 3 en minutos; contribuye al total de pozo I',
  `Vuelta3LiquidoExtraido` decimal(10,3) DEFAULT NULL COMMENT 'Origen: liquido_extraido vuelta 3; sin escritura directa en Excel',
  `Vuelta3AguaExtraida` decimal(10,3) DEFAULT NULL COMMENT 'Agua extraida en vuelta 3; Excel AJ; unidad a validar',
  `Vuelta3FlnaExtraida` decimal(10,4) DEFAULT NULL COMMENT 'FLNA extraida en vuelta 3; Excel Y; unidad a validar',
  `Vuelta3FlnaExtraidaTexto` varchar(15) DEFAULT NULL COMMENT 'Estado textual de FLNA extraida en vuelta 3',
  -- Vuelta 4.
  `Vuelta4NivelAgua` decimal(6,3) DEFAULT NULL COMMENT 'Origen: medicion4.profundidad_agua; puede aportar nivel final pozo K',
  `Vuelta4NivelAguaTexto` varchar(15) DEFAULT NULL COMMENT 'Estado textual del nivel de agua de vuelta 4',
  `Vuelta4NivelFlna` decimal(10,4) DEFAULT NULL COMMENT 'Origen: medicion4.profundidad_FLNA; puede aportar nivel final pozo L',
  `Vuelta4NivelFlnaTexto` varchar(15) DEFAULT NULL COMMENT 'Estado textual del nivel de FLNA de vuelta 4',
  `Vuelta4EspesorFaseInformado` decimal(10,4) DEFAULT NULL COMMENT 'Origen: medicion4.espesor_fase; sin escritura directa en Excel',
  `Vuelta4Vacio` decimal(6,3) DEFAULT NULL COMMENT 'Origen: vacio vuelta 4 en bar; contribuye al promedio de pozo J',
  `Vuelta4Tiempo` decimal(6,3) DEFAULT NULL COMMENT 'Origen: tiempo vuelta 4 en minutos; contribuye al total de pozo I',
  `Vuelta4LiquidoExtraido` decimal(10,3) DEFAULT NULL COMMENT 'Origen: liquido_extraido vuelta 4; sin escritura directa en Excel',
  `Vuelta4AguaExtraida` decimal(10,3) DEFAULT NULL COMMENT 'Agua extraida en vuelta 4; Excel AK; unidad a validar',
  `Vuelta4FlnaExtraida` decimal(10,4) DEFAULT NULL COMMENT 'FLNA extraida en vuelta 4; Excel Z; unidad a validar',
  `Vuelta4FlnaExtraidaTexto` varchar(15) DEFAULT NULL COMMENT 'Estado textual de FLNA extraida en vuelta 4',
  -- Solo cantidades adicionales de históricos, no vueltas completas.
  -- En la hoja de pozo corresponden a AA:AC (FLNA) y AL:AN (agua).
  -- Su unidad y contenido deben verificarse con libros antiguos representativos.
  `Extraccion5Agua` decimal(10,3) DEFAULT NULL COMMENT 'Extraccion historica adicional 5 de agua; Excel AL',
  `Extraccion5Flna` decimal(10,4) DEFAULT NULL COMMENT 'Extraccion historica adicional 5 de FLNA; Excel AA',
  `Extraccion6Agua` decimal(10,3) DEFAULT NULL COMMENT 'Extraccion historica adicional 6 de agua; Excel AM',
  `Extraccion6Flna` decimal(10,4) DEFAULT NULL COMMENT 'Extraccion historica adicional 6 de FLNA; Excel AB',
  `Extraccion7Agua` decimal(10,3) DEFAULT NULL COMMENT 'Extraccion historica adicional 7 de agua; Excel AN',
  `Extraccion7Flna` decimal(10,4) DEFAULT NULL COMMENT 'Extraccion historica adicional 7 de FLNA; Excel AC',
  -- Skimmer: cantidad en litros, conversión desde cm3 del formulario.
  `SkimmerUtilizado` tinyint(1) DEFAULT NULL COMMENT 'Origen: skimmer.si_no vuelta 1; sin escritura directa en Excel',
  `SkimmerFlnaLitros` decimal(10,4) DEFAULT NULL COMMENT 'Origen: skimmer.flna_extraida vuelta 1 en cm3; destino: pozo AD en litros',
  `SkimmerCambio` tinyint(1) DEFAULT NULL COMMENT 'Origen: skimmer.cambio vuelta 1; sin escritura directa en Excel',
  `SkimmerRetiro` tinyint(1) DEFAULT NULL COMMENT 'Origen: skimmer.retiro vuelta 1; sin escritura directa en Excel',
  -- Dato explícito de formulario, distinto del valor consolidado K/L.
  -- En históricos K/L puede ser conocido aunque su origen sea desconocido.
  `MedicionFinalNivelAgua` decimal(6,3) DEFAULT NULL COMMENT 'Origen: medicion_final.profundidad_agua; destino: pozo K si existe fila',
  `MedicionFinalNivelAguaTexto` varchar(15) DEFAULT NULL COMMENT 'Estado textual del nivel de agua de medicion final',
  `MedicionFinalNivelFlna` decimal(10,4) DEFAULT NULL COMMENT 'Origen: medicion_final.profundidad_FLNA; destino: pozo L si existe fila',
  `MedicionFinalNivelFlnaTexto` varchar(15) DEFAULT NULL COMMENT 'Estado textual del nivel de FLNA de medicion final',
  `MedicionFinalEspesorFase` decimal(10,4) DEFAULT NULL COMMENT 'Origen: medicion_final.espesor_fase; sin escritura directa en Excel',
  `OrigenNivelFinal` varchar(30) DEFAULT NULL COMMENT 'Origen del nivel final consolidado; puede ser desconocido',
  `NivelAguaFinalExcel` decimal(6,3) DEFAULT NULL COMMENT 'Nivel final de agua aceptado para Excel; columna K',
  `NivelAguaFinalExcelTexto` varchar(15) DEFAULT NULL COMMENT 'Estado textual del nivel final de agua aceptado; Excel K',
  `NivelFlnaFinalExcel` decimal(10,4) DEFAULT NULL COMMENT 'Nivel final de FLNA aceptado para Excel; columna L',
  `NivelFlnaFinalExcelTexto` varchar(15) DEFAULT NULL COMMENT 'Estado textual del nivel final de FLNA aceptado; Excel L',
  `DensidadFlnaAplicada` decimal(10,3) DEFAULT NULL COMMENT 'Origen: fila anterior del Excel o historico; destino: pozo F',
  -- Factor y referencia aplicados: revisar si se necesitan por visita.
  `FactorBaldeAplicado` decimal(10,3) DEFAULT NULL COMMENT 'Factor de balde usado para el calculo del pozo en la visita',
  `EspesorReferenciaAplicado` decimal(10,3) DEFAULT NULL COMMENT 'Espesor de referencia usado para el calculo en la visita',
  -- Calculados aceptados de la hoja de pozo E y G:T.
  -- En visitas nuevas se calculan al alta; en históricos se importa el valor
  -- de la copia preparada con Excel, sin aplicar las reglas nuevas.
  `EspesorFlnaInicial` decimal(10,4) DEFAULT NULL COMMENT 'Calculado o historico: espesor inicial de FLNA; destino: pozo E',
  `EspesorFlnaInicialTexto` varchar(15) DEFAULT NULL COMMENT 'Estado textual del espesor inicial de FLNA; Excel E',
  `ProfundidadPiezometricaCorregida` decimal(10,3) DEFAULT NULL COMMENT 'Calculado o historico: profundidad piezometrica corregida; pozo G',
  `ProfundidadPiezometricaCorregidaTexto` varchar(15) DEFAULT NULL COMMENT 'Estado textual de la profundidad corregida; Excel G',
  `RecuperacionEspesorPorcentaje` decimal(10,3) DEFAULT NULL COMMENT 'Calculado o historico: recuperacion de espesor porcentual; pozo H',
  `TiempoTotal` decimal(6,3) DEFAULT NULL COMMENT 'Origen: suma de tiempos de vueltas o historico; destino: pozo I',
  `TiempoTotalTexto` varchar(15) DEFAULT NULL COMMENT 'Valor textual historico del tiempo total; Excel I',
  `VacioPromedio` decimal(6,3) DEFAULT NULL COMMENT 'Origen: promedio de vacio de vueltas o historico; destino: pozo J',
  `VacioPromedioTexto` varchar(15) DEFAULT NULL COMMENT 'Valor textual historico del vacio promedio; Excel J',
  `EspesorFlnaFinal` decimal(10,4) DEFAULT NULL COMMENT 'Calculado o historico: espesor final de FLNA; destino: pozo M',
  `EspesorFlnaFinalTexto` varchar(15) DEFAULT NULL COMMENT 'Estado textual del espesor final de FLNA; Excel M',
  `VolumenFlnaDia` decimal(10,3) DEFAULT NULL COMMENT 'Calculado o historico: volumen diario FLNA principal; destino: pozo N',
  `VolumenAguaDia` decimal(10,3) DEFAULT NULL COMMENT 'Calculado o historico: volumen diario agua principal; destino: pozo O',
  `VolumenFlnaAcumulado` decimal(10,3) DEFAULT NULL COMMENT 'Calculado o historico: volumen acumulado FLNA; destino: pozo P',
  `VolumenAguaAcumulado` decimal(10,3) DEFAULT NULL COMMENT 'Calculado o historico: volumen acumulado agua; destino: pozo Q',
  `RelacionFlnaAgua` decimal(10,3) DEFAULT NULL COMMENT 'Calculado o historico: relacion FLNA agua; destino: pozo R',
  `RelacionFlnaAguaTexto` varchar(15) DEFAULT NULL COMMENT 'Valor textual historico de la relacion FLNA y agua; Excel R',
  -- S/T son totales generales repetidos en la hoja del pozo.
  -- N/O (valores principales) y AE/AO (tabla auxiliar) se guardan por separado:
  -- pueden diferir sin que ninguno de los valores sea necesariamente incorrecto.
  `FlnaTotalTodosPozosDia` decimal(10,3) DEFAULT NULL COMMENT 'Calculado o historico: total diario FLNA todos los pozos; pozo S',
  `AguaTotalTodosPozosDia` decimal(10,3) DEFAULT NULL COMMENT 'Calculado o historico: total diario agua todos los pozos; pozo T',
  `VolumenFlnaTablaCalculo` decimal(10,3) DEFAULT NULL COMMENT 'Calculado o historico: volumen auxiliar FLNA; pozo AE; puede diferir de N',
  `VolumenAguaTablaCalculo` decimal(10,3) DEFAULT NULL COMMENT 'Calculado o historico: volumen auxiliar agua; pozo AO; puede diferir de O',
  PRIMARY KEY (`Id`),
  UNIQUE KEY `WFM_VisitaPozos_VisitaPozo_uq` (`VisitaId`, `WfmPozoId`),
  KEY `WFM_VisitaPozos_Pozo_idx` (`WfmPozoId`),
  CONSTRAINT `WFM_VisitaPozos_Visita_fk` FOREIGN KEY (`VisitaId`) REFERENCES `WFM_Visitas` (`Id`),
  CONSTRAINT `WFM_VisitaPozos_Pozo_fk` FOREIGN KEY (`WfmPozoId`) REFERENCES `WFM_Pozos` (`Id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
