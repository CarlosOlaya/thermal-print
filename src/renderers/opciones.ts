import type { ThermalOpcionItem } from '../types';
import { formatMoney, sanitizeText } from '../utils';

/**
 * Opciones de un plato en renglones, una por grupo y en el orden en que llegan:
 * «Término: Medio», «Extras: Tocineta, Queso». Con `conRecargo`, cada opción
 * que cambia el precio lo dice entre paréntesis («Tocineta (+3.000)»): es la
 * cuenta del cliente, donde el recargo ya va dentro del precio del plato.
 */
export function lineasOpciones(opciones: unknown, conRecargo = false): string[] {
  if (!Array.isArray(opciones)) return [];
  const grupos: Array<{ grupo: string; nombres: string[] }> = [];
  for (const opcion of opciones) {
    if (!opcion || typeof opcion !== 'object') continue;
    const { grupo, nombre, precio_extra } = opcion as ThermalOpcionItem;
    const limpio = sanitizeText(nombre ?? '').trim();
    if (!limpio) continue;
    const extra = Number(precio_extra) || 0;
    const texto = conRecargo && extra !== 0
      ? `${limpio} (${extra > 0 ? '+' : '-'}${formatMoney(Math.abs(extra))})`
      : limpio;
    const nombreGrupo = sanitizeText(grupo ?? '').trim();
    const ultimo = grupos[grupos.length - 1];
    if (ultimo && ultimo.grupo === nombreGrupo) ultimo.nombres.push(texto);
    else grupos.push({ grupo: nombreGrupo, nombres: [texto] });
  }
  return grupos.map((g) => (g.grupo ? `${g.grupo}: ` : '') + g.nombres.join(', '));
}

/**
 * Parte una opción con sangría colgante: la primera línea usa todo el ancho y
 * las siguientes entran dos espacios, para no confundirse con la opción de
 * abajo. `partir` es el ajuste de líneas del documento que la imprime.
 */
export function lineasColgantes(
  texto: string,
  ancho: number,
  partir: (texto: string, ancho: number) => string[],
): string[] {
  const limpio = texto.replace(/\s+/g, ' ').trim();
  const primera = partir(limpio, ancho)[0] ?? '';
  const resto = limpio.slice(primera.length).trim();
  return resto ? [primera, ...partir(resto, ancho - 2).map((linea) => '  ' + linea)] : [primera];
}
