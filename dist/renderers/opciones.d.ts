/**
 * Opciones de un plato en renglones, una por grupo y en el orden en que llegan:
 * «Término: Medio», «Extras: Tocineta, Queso». Con `conRecargo`, cada opción
 * que cambia el precio lo dice entre paréntesis («Tocineta (+3.000)»): es la
 * cuenta del cliente, donde el recargo ya va dentro del precio del plato.
 */
export declare function lineasOpciones(opciones: unknown, conRecargo?: boolean): string[];
/**
 * Parte una opción con sangría colgante: la primera línea usa todo el ancho y
 * las siguientes entran dos espacios, para no confundirse con la opción de
 * abajo. `partir` es el ajuste de líneas del documento que la imprime.
 */
export declare function lineasColgantes(texto: string, ancho: number, partir: (texto: string, ancho: number) => string[]): string[];
