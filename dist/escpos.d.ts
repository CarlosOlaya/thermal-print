export declare const ESC = "\u001B";
/** Ajusta los renglones largos en los perfiles de 30 y 42 sin desarmar importes ni QR. */
export declare function joinTicketLines(lines: string[], columns: number): string;
export interface EscPosByteOptions {
    cut?: boolean;
    openCashDrawer?: boolean;
    beepAfterPrint?: boolean;
    logo?: RasterLogo;
    leftMarginDots?: number;
}
export interface RasterLogo {
    widthBytes: number;
    height: number;
    data: string;
    escala?: LogoScale;
    /** Ancho del ticket que lleva este logo. Sin dato se usa el límite de 58 mm. */
    columns?: number;
}
export declare const MAX_LOGO_WIDTH_BYTES = 18;
export declare const MAX_LOGO_HEIGHT = 80;
export declare const LOGO_SCALES: readonly [75, 100, 125, 150, 175, 200, 225, 250, 275, 300, 325, 350, 375, 400];
export type LogoScale = (typeof LOGO_SCALES)[number];
export declare const DEFAULT_LOGO_SCALE: LogoScale;
export declare function escBold(active: boolean): string;
export declare function escFontSize(size: 1 | 2 | 3 | 4): string;
export declare function escCut(): string;
export declare function escLeftMargin(dots?: number): string;
export declare function escCashDrawerPulse(): string;
export declare function escBeep(count?: number, duration?: number): string;
/**
 * Marca un QR en el texto renderizado. El contenido (`data`) se imprime como
 * QR NATIVO de la impresora (comando GS ( k) al convertir a bytes — no como
 * texto. `moduleSize` (3–8) ajusta el tamaño del punto: 5 en 58mm, 7 en 80mm.
 */
export declare function qrMarker(data: string, moduleSize?: number): string;
export interface QrRotulado {
    data: string;
    /** Texto corto debajo del QR */
    rotulo: string;
}
/** Uno o dos QR con rótulo. El renglón del primer rótulo mide `columns`: de ahí sale el ancho. */
export declare function qrFilaMarker(qrs: QrRotulado[], columns: number): string;
export declare function textToEscPosBytes(text: string, options?: EscPosByteOptions): Uint8Array;
