import type { ThermalDocumentPayload, ThermalReciboAbonoPayload, ThermalRenderOptions, ThermalReservasDiaPayload, ThermalTomaInventarioPayload } from '../types';
export declare function renderPrecuenta(data: ThermalDocumentPayload, options?: ThermalRenderOptions): string;
export declare function renderDatosCliente(data: ThermalDocumentPayload, options?: ThermalRenderOptions): string;
export declare function renderCierreCaja(data: ThermalDocumentPayload, options?: ThermalRenderOptions): string;
export declare function renderGastosTurno(data: ThermalDocumentPayload, options?: ThermalRenderOptions): string;
export declare function renderFacturasTurno(data: ThermalDocumentPayload, options?: ThermalRenderOptions): string;
export declare function renderVentasPLU(data: ThermalDocumentPayload, options?: ThermalRenderOptions): string;
export declare function renderReporteVentas(data: ThermalDocumentPayload, options?: ThermalRenderOptions): string;
export declare function renderCorreccion(data: ThermalDocumentPayload, options?: ThermalRenderOptions): string;
export declare function renderNotaCredito(data: ThermalDocumentPayload, options?: ThermalRenderOptions): string;
/**
 * Recibo de un abono a la cartera: cuánto entró, con qué método, a qué pedidos
 * se aplicó y cómo queda el cliente. Compacto: una raya entre secciones y
 * negrilla para lo que se busca primero (el valor y el saldo).
 */
export declare function renderReciboAbono(data: ThermalReciboAbonoPayload, options?: ThermalRenderOptions): string;
export declare function renderTomaInventario(data: ThermalTomaInventarioPayload, options?: ThermalRenderOptions): string;
/**
 * Agenda de reservas de un día: la hoja de trabajo con la que el encargado
 * organiza las mesas. Cada reserva ocupa un bloque con hora, nombre, personas y
 * mesa asignada, en negrilla porque es lo que se busca en la hoja. La zona
 * preferida solo sale mientras no hay mesa (con mesa ya no orienta a nadie) y,
 * en ese caso, la mesa se imprime como una raya para anotarla a mano. El motivo
 * y las notas solo salen si existen. Quién imprime no sale (Carlos, 2026-11-28).
 */
export declare function renderReservasDia(data: ThermalReservasDiaPayload, options?: ThermalRenderOptions): string;
/** Desglose de retiros vigentes para el resumen de efectivo del cierre. */
export declare function renderRetirosCaja(retiros: unknown, columns: number): string[];
