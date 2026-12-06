/**
 * Opciones de un plato en renglones, una por grupo y en el orden en que llegan:
 * «Término: Medio», «Extras: Tocineta, Queso». La cocina las ve todas.
 * Con `paraCliente` (la verificación del pedido) solo salen las que cambian el
 * precio, con el recargo entre paréntesis («Tocineta (+3.000)»): el precio del
 * plato ya lo incluye y así el cliente ve por qué cambió. Las demás son
 * instrucciones para preparar el pedido (Carlos, 2026-12-06).
 */
export declare function lineasOpciones(opciones: unknown, paraCliente?: boolean): string[];
/**
 * Parte una opción con sangría colgante: la primera línea usa todo el ancho y
 * las siguientes entran dos espacios, para no confundirse con la opción de
 * abajo. `partir` es el ajuste de líneas del documento que la imprime.
 */
export declare function lineasColgantes(texto: string, ancho: number, partir: (texto: string, ancho: number) => string[]): string[];
