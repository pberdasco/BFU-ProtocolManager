// Una referencia directa identifica la fila de la visita incluso si la fecha se repite.
export function filaMedidas (formula) {
    if (typeof formula !== 'string') return null;
    const match = formula.trim().match(/^=?\s*(?:'Medidas contenedor'|Medidas contenedor)!\$?A\$?(\d+)\s*$/i);
    return match ? Number(match[1]) : null;
}
