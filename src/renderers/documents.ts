import { escBold, joinTicketLines, qrFilaMarker, qrMarker } from '../escpos';
import { lineasColgantes, lineasOpciones } from './opciones';
import { qrsDeEntrega } from './qr-entrega';
import { receiptContactLines, receiptCustomerLines, receiptDetailsLines } from './receipt-header';
import type {
  ThermalDocumentPayload,
  ThermalReciboAbonoPayload,
  ThermalRenderOptions,
  ThermalReservasDiaPayload,
  ThermalTomaInventarioPayload,
} from '../types';
import {
  center,
  clampColumns,
  controlInterno,
  footer,
  formatDate,
  formatMoney,
  formatTime,
  itemRow,
  labelMetodo,
  leftRight,
  pricedItemRow,
  rightPadMoney,
  sanitizeText,
  wrapWords,
} from '../utils';

type Row = Record<string, unknown>;

export function renderPrecuenta(data: ThermalDocumentPayload, options: ThermalRenderOptions = {}): string {
  const ctx = context(options);
  const lines = header(data, 'VERIFICACION DE PEDIDO', ctx);
  const subtotal = num(data.subtotal);
  const descuentoMesa = num(data.descuento_mesa ?? data.descuento_monto);
  const propinaPct = numOrDefault(data.porcentaje_propina_sugerida, 10);
  const propina = numOrDefault(data.propina_sugerida, Math.round(subtotal * propinaPct / 100));
  const total = num(data.total);
  const domicilio = num(data.recaudo_domicilio_monto);
  const mesaNombre = text(data.mesa_nombre || (data.mesa_numero ? `Mesa: ${data.mesa_numero}` : ''));
  const esDelivery = /domicilio|llevar/i.test(mesaNombre);

  lines.push(...receiptDetailsLines(mesaNombre, data.mesero, ctx.width, ctx.now, ctx.timezone));
  lines.push(ctx.sep);
  renderItemTable(lines, arr(data.items), ctx, 'nombre', true);

  lines.push(leftRight('SUBTOTAL:', money(subtotal + descuentoMesa), ctx.width));
  if (descuentoMesa > 0) {
    lines.push(leftRight('DESC. MESA:', `-${money(descuentoMesa)}`, ctx.width));
    renderReason(lines, data.motivo_descuento || data.motivo_descuento_mesa || data.justificacion_descuento || data.descuento_motivo);
    lines.push(leftRight('NETO:', money(subtotal), ctx.width));
  }
  if (num(data.monto_servicio) > 0 && !esDelivery) lines.push(leftRight('Servicio:', money(data.monto_servicio), ctx.width));
  if (num(data.monto_iva) > 0) lines.push(leftRight('IVA:', money(data.monto_iva), ctx.width));

  const totalEnNegrilla = (label: string, valor: number) =>
    escBold(true) + leftRight(label, money(valor), ctx.width) + escBold(false);
  if (propina > 0 && !esDelivery) {
    const label = `SERVICIO SUGERIDO (${propinaPct}%):`;
    const importe = money(propina);
    const rotulo = label.length + 1 + importe.length > ctx.width ? label.replace('SERVICIO', 'SERV.') : label;
    pushLabelValue(lines, rotulo, importe, ctx);
    lines.push(totalEnNegrilla('TOTAL + SERVICIO:', total + propina));
  } else if (domicilio > 0) {
    lines.push(leftRight('TOTAL PEDIDO:', money(total), ctx.width));
    lines.push(leftRight('DOMICILIO:', money(domicilio), ctx.width));
    lines.push(totalEnNegrilla('TOTAL A PAGAR:', num(data.total_cliente) || total + domicilio));
  } else {
    lines.push(totalEnNegrilla('TOTAL A PAGAR:', total));
  }

  lines.push(ctx.sep2);
  lines.push('');
  lines.push(center('Documento no fiscal', ctx.width));
  lines.push(center('Gracias por su visita!', ctx.width));
  lines.push(footer(ctx.width, options.footer));

  if (esDelivery && isRecord(data.cliente) && !options.datosEntregaAparte) {
    lines.push('');
    lines.push('');
    lines.push('\x1D\x56\x00');
    lines.push('\x1B\x40');
    lines.push('\x1D\x4C\x00\x00');
    lines.push(renderDatosCliente(data, options));
  }

  return joinTicketLines(lines, ctx.width);
}

export function renderDatosCliente(data: ThermalDocumentPayload, options: ThermalRenderOptions = {}): string {
  const ctx = context(options);
  const cliente = isRecord(data.cliente) ? data.cliente : undefined;
  const lines: string[] = [];

  if (!cliente) {
    lines.push(center('No hay datos de cliente.', ctx.width));
    lines.push(ctx.sep2);
    lines.push(footer(ctx.width, options.footer));
    return joinTicketLines(lines, ctx.width);
  }

  lines.push(ctx.sep2);
  lines.push(escBold(true) + center('DATOS PARA ENTREGA', ctx.width) + escBold(false));
  lines.push(center(text(data.mesa_nombre).toUpperCase(), ctx.width));
  lines.push(ctx.sep2);
  lines.push('');
  lines.push(...receiptCustomerLines(cliente, ctx.width));
  if (cliente.notas) {
    lines.push(ctx.sep);
    lines.push(escBold(true) + 'Notas:' + escBold(false));
    lines.push(text(cliente.notas));
  }
  // Ayuda al domiciliario: ruta y chat del cliente. Para llevar no hay recorrido.
  const qrs = /domicilio/i.test(text(data.mesa_nombre))
    ? qrsDeEntrega(cliente, data.ciudad, data.tenant_nombre)
    : [];
  if (qrs.length) lines.push(ctx.sep, qrFilaMarker(qrs, ctx.width));
  else lines.push('');
  // Pedido de la carta: el cliente lo sigue en su celular y este código le avisa que llegó.
  if (data.entrega_url) {
    lines.push(ctx.sep);
    lines.push(qrMarker(text(data.entrega_url), 5));
    lines.push(center('ENTREGADO', ctx.width));
    lines.push(...wrapWords('Escanealo al entregar el pedido', ctx.width).map(l => center(l, ctx.width)));
  }
  lines.push(ctx.sep2);
  lines.push(footer(ctx.width, options.footer));
  return joinTicketLines(lines, ctx.width);
}

export function renderCierreCaja(data: ThermalDocumentPayload, options: ThermalRenderOptions = {}): string {
  const ctx = context(options);
  // Relevo de turno: el cajero entrega la caja a quien lo reemplaza sin detener la
  // operación. Es el mismo cierre, titulado como relevo y con su acta de entrega.
  const esRelevo = text(data.tipo_cierre) === 'relevo';
  const relevo = isRecord(data.relevo) ? data.relevo : undefined;
  const lines = header(data, esRelevo ? 'RELEVO DE TURNO' : 'CIERRE DE CAJA', ctx);
  const metodos = arr(data.metodos_desglose);
  const tieneDesglose = metodos.length > 0;
  const gastos = isRecord(data.gastos) ? data.gastos : undefined;
  const ingresosCaja = isRecord(data.ingresos_caja) ? data.ingresos_caja : undefined;
  const domicilios = isRecord(data.domicilios) ? data.domicilios : undefined;

  lines.push(leftRight('Cajero:', text(data.cajero), ctx.width));
  if (data.fecha_apertura) lines.push(leftRight('Apertura:', dateTime(data.fecha_apertura, ctx), ctx.width));
  lines.push(leftRight(esRelevo ? 'Relevo:' : 'Cierre:', dateTime(data.fecha_cierre || ctx.now, ctx), ctx.width));
  lines.push(ctx.sep);

  lines.push(escBold(true) + 'VENTAS POR METODO DE PAGO' + escBold(false));
  lines.push(ctx.sep);
  if (tieneDesglose) {
    for (const item of metodos) {
      if (num(item.venta) > 0) lines.push(leftRight(`  ${labelMetodo(item.clave)}:`, money(item.venta), ctx.width));
    }
  } else {
    lines.push(leftRight('  Efectivo:', money(data.total_efectivo), ctx.width));
    lines.push(leftRight('  Datafono:', money(data.total_datafono), ctx.width));
    lines.push(leftRight('  Transferencia:', money(data.total_transferencia), ctx.width));
    if (num(data.total_credito) > 0) lines.push(leftRight('  Credito:', money(data.total_credito), ctx.width));
  }
  lines.push(ctx.sep);
  lines.push(escBold(true) + leftRight('TOTAL VENTAS:', money(data.total_ventas), ctx.width) + escBold(false));
  lines.push('');

  lines.push(escBold(true) + 'SERVICIO' + escBold(false));
  lines.push(ctx.sep);
  if (tieneDesglose) {
    for (const item of metodos) {
      if (num(item.servicio) > 0) lines.push(leftRight(`  ${labelMetodo(item.clave)}:`, money(item.servicio), ctx.width));
    }
  } else {
    if (num(data.propina_efectivo) > 0) lines.push(leftRight('  Efectivo:', money(data.propina_efectivo), ctx.width));
    if (num(data.propina_datafono) > 0) lines.push(leftRight('  Datafono:', money(data.propina_datafono), ctx.width));
    if (num(data.propina_transferencia) > 0) lines.push(leftRight('  Transferencia:', money(data.propina_transferencia), ctx.width));
  }
  lines.push(ctx.sep);
  lines.push(escBold(true) + leftRight('TOTAL SERVICIO:', money(data.total_propinas), ctx.width) + escBold(false));
  lines.push('');

  if (num(data.num_anulaciones) > 0 || num(data.items_anulados) > 0) {
    lines.push(escBold(true) + 'ANULACIONES' + escBold(false));
    lines.push(ctx.sep);
    if (num(data.num_anulaciones) > 0) lines.push(leftRight('  Pedidos anulados:', data.num_anulaciones, ctx.width));
    if (num(data.monto_anulaciones) > 0) lines.push(leftRight('  Monto anulado:', money(data.monto_anulaciones), ctx.width));
    if (num(data.items_anulados) > 0) lines.push(leftRight('  Items anulados:', data.items_anulados, ctx.width));
    lines.push('');
  }

  const totalIngreso = num(data.total_ingreso) || num(data.total_ventas) + num(data.total_propinas);
  lines.push(ctx.sep2);
  lines.push(escBold(true) + leftRight('TOTAL INGRESO:', money(totalIngreso), ctx.width) + escBold(false));
  lines.push(ctx.sep2);
  lines.push('');

  renderDiscountSummary(lines, data, ctx);
  renderExpenseSummary(lines, gastos, ctx);
  renderCashIncomeSummary(lines, ingresosCaja, ctx);
  renderCarteraSummary(lines, isRecord(data.cartera) ? data.cartera : undefined, ctx);
  renderDevoluciones(lines, isRecord(data.devoluciones) ? data.devoluciones : undefined, ctx);
  renderCashSummary(lines, data, metodos, gastos, ingresosCaja, domicilios, ctx);
  renderOrderSummary(lines, data, ctx);
  renderDeliverySummary(lines, domicilios, ctx);
  if (esRelevo && relevo) renderActaEntrega(lines, data, relevo, ctx);

  if (data.observaciones) {
    lines.push(ctx.sep);
    lines.push(`Obs: ${text(data.observaciones)}`);
  }
  lines.push(ctx.sep2);
  lines.push('');
  lines.push(controlInterno(ctx.width));
  lines.push(footer(ctx.width, options.footer));
  return joinTicketLines(lines, ctx.width);
}

export function renderGastosTurno(data: ThermalDocumentPayload, options: ThermalRenderOptions = {}): string {
  const ctx = context(options);
  const gastos = isRecord(data.gastos) ? data.gastos : {};
  const items = arr(gastos.items);
  if (!items.length) return '';
  const lines = header(data, 'EGRESOS DEL TURNO', ctx);

  lines.push(leftRight('Cajero:', text(data.cajero), ctx.width));
  lines.push(leftRight('Cierre:', dateTime(data.fecha_cierre || ctx.now, ctx), ctx.width));
  lines.push(ctx.sep);
  renderExpenseRows(lines, items, ctx);
  lines.push(ctx.sep);

  renderExpenseSummary(lines, gastos, ctx);
  lines.push(ctx.sep2);
  lines.push(controlInterno(ctx.width));
  lines.push(footer(ctx.width, options.footer));
  return joinTicketLines(lines, ctx.width);
}

export function renderFacturasTurno(data: ThermalDocumentPayload, options: ThermalRenderOptions = {}): string {
  const ctx = context(options);
  const facturas = arr(data.facturas);
  const lines = header(data, 'PEDIDOS DEL TURNO', ctx);
  const cerradas = num(data.num_facturas_cerradas) || facturas.filter(f => text(f.tipo || 'cerrada').toLowerCase() === 'cerrada').length;
  const anuladas = num(data.num_facturas_anuladas) || facturas.filter(f => text(f.tipo).toLowerCase() === 'anulada').length;
  const notas = num(data.num_notas_credito) || facturas.filter(f => text(f.tipo).toLowerCase() === 'nc').length;
  const totalCons = num(data.num_facturas_total) || cerradas + anuladas;

  lines.push(leftRight('Cajero:', text(data.cajero), ctx.width));
  lines.push(leftRight('Cierre:', dateTime(data.fecha_cierre || ctx.now, ctx), ctx.width));
  lines.push(ctx.sep);
  lines.push(leftRight('Pedidos cobrados:', cerradas, ctx.width));
  if (anuladas > 0) lines.push(leftRight('Pedidos anulados:', anuladas, ctx.width));
  if (notas > 0) lines.push(leftRight('Notas de ajuste:', notas, ctx.width));
  if (totalCons !== cerradas) lines.push(leftRight('Total consecutivos:', totalCons, ctx.width));
  lines.push(ctx.sep);
  lines.push(escBold(true) + (ctx.width >= 42 ? 'PED       METODO              TOTAL' : 'PED       TOTAL') + escBold(false));
  lines.push(ctx.sep);

  for (const factura of facturas) {
    renderFacturaTurno(lines, factura, ctx);
  }

  lines.push(ctx.sep2);
  lines.push(leftRight('Total ventas:', money(data.total_ventas), ctx.width));
  lines.push(leftRight('Total servicio:', money(data.total_propinas), ctx.width));
  lines.push(ctx.sep);
  lines.push(escBold(true) + leftRight('TOTAL INGRESO:', money(num(data.total_ingreso) || num(data.total_ventas) + num(data.total_propinas)), ctx.width) + escBold(false));
  lines.push(ctx.sep2);
  lines.push('');
  lines.push(controlInterno(ctx.width));
  lines.push(footer(ctx.width, options.footer));
  return joinTicketLines(lines, ctx.width);
}

export function renderVentasPLU(data: ThermalDocumentPayload, options: ThermalRenderOptions = {}): string {
  const ctx = context(options);
  const lines = header(data, 'VENTAS POR PRODUCTO', ctx);
  const productos = arr(data.productos);

  lines.push(leftRight('Cajero:', text(data.cajero), ctx.width));
  lines.push(leftRight('Cierre:', dateTime(data.fecha_cierre || ctx.now, ctx), ctx.width));
  lines.push(ctx.sep);
  lines.push(escBold(true) + (ctx.width >= 42 ? 'PRODUCTO                  CANT    TOTAL' : 'PRODUCTO') + escBold(false));
  lines.push(ctx.sep);

  for (const item of productos) {
    if (ctx.width >= 42) {
      const nombre = text(item.nombre).substring(0, 24).padEnd(24, ' ');
      lines.push(`${nombre} ${String(item.cantidad || 0).padStart(4, ' ')} ${money(item.valor).padStart(10, ' ')}`);
    } else {
      lines.push(text(item.nombre).substring(0, ctx.width));
      lines.push(leftRight(`  Cant: ${item.cantidad || 0}`, money(item.valor), ctx.width));
    }
  }

  const totalProductos = num(data.total_productos ?? data.total_valor);
  const descuentoMesa = num(data.total_descuento_mesa);
  const totalCuadre = num(data.total_cuadre) || totalProductos - descuentoMesa;
  lines.push(ctx.sep2);
  lines.push(escBold(true) + leftRight('Unidades vendidas:', data.total_items || 0, ctx.width) + escBold(false));
  lines.push(leftRight('Total productos:', money(totalProductos), ctx.width));
  if (descuentoMesa > 0) lines.push(leftRight('Desc. mesa:', `-${money(descuentoMesa)}`, ctx.width));
  lines.push(escBold(true) + leftRight('Total cuadre:', money(totalCuadre), ctx.width) + escBold(false));
  lines.push(ctx.sep2);
  lines.push(controlInterno(ctx.width));
  lines.push(footer(ctx.width, options.footer));
  return joinTicketLines(lines, ctx.width);
}

export function renderReporteVentas(data: ThermalDocumentPayload, options: ThermalRenderOptions = {}): string {
  const ctx = context(options);
  if (isRecord(data.jornada)) {
    const j = data.jornada;
    const lines = [...wrapWords(text(data.tenant_nombre), ctx.width), ctx.sep2,
      center('CIERRE DE JORNADA', ctx.width), center(text(j.titulo), ctx.width), ctx.sep];
    pushLabelValue(lines, 'Dia comercial:', j.fecha, ctx);
    pushLabelValue(lines, 'Cerro:', j.autor, ctx);
    pushLabelValue(lines, 'Confirmado:', j.confirmado, ctx);
    lines.push(ctx.sep);
    for (const fila of arr(j.filas)) {
      const etiqueta = text(fila.etiqueta).replace(/\s+/g, ' ');
      const valor = fila.monto == null ? text(fila.valor) : money(fila.monto);
      if (etiqueta.length + valor.length + 1 <= ctx.width) lines.push(leftRight(etiqueta, valor, ctx.width));
      else lines.push(...wrapWords(etiqueta, ctx.width), ...wrapWords(valor, ctx.width));
    }
    lines.push(ctx.sep, controlInterno(ctx.width), footer(ctx.width, options.footer));
    return joinTicketLines(lines, ctx.width);
  }
  const lines = header(data, 'REPORTE DE VENTAS', ctx);

  lines.push(leftRight('Periodo:', `${text(data.desde)} a ${text(data.hasta)}`, ctx.width));
  lines.push(leftRight('Generado:', dateTime(ctx.now, ctx), ctx.width));
  lines.push(ctx.sep);

  if (isRecord(data.resumen)) {
    const r = data.resumen;
    lines.push(escBold(true) + 'RESUMEN' + escBold(false));
    lines.push(ctx.sep);
    lines.push(leftRight('  Pedidos:', r.total_facturas || 0, ctx.width));
    lines.push(leftRight('  Venta bruta:', money(r.venta_bruta), ctx.width));
    if (num(r.total_descuentos) > 0) lines.push(leftRight('  Descuentos:', `-${money(r.total_descuentos)}`, ctx.width));
    lines.push(leftRight('  Venta neta:', money(r.venta_neta), ctx.width));
    // Servicio = lo que pone el cajero (propina) + el porcentual viejo (monto_servicio), en una sola cifra.
    const servicio = num(r.total_propinas) + num(r.total_servicio);
    if (servicio > 0) lines.push(leftRight('  Servicio:', money(servicio), ctx.width));
    lines.push(leftRight('  Ticket prom:', money(r.ticket_promedio), ctx.width));
    lines.push(leftRight('  Comensales:', r.total_comensales || 0, ctx.width));
    lines.push('');
  }

  const productos = arr(data.productos);
  if (productos.length) {
    lines.push(ctx.sep2);
    lines.push(escBold(true) + 'PRODUCTOS VENDIDOS' + escBold(false));
    lines.push(ctx.sep);
    let totalCant = 0;
    let totalIngreso = 0;
    for (const p of productos) {
      const cant = num(p.cantidad);
      const ingreso = num(p.ingreso_neto);
      totalCant += cant;
      totalIngreso += ingreso;
      if (ctx.width >= 42) {
        lines.push(`${String(cant).padStart(3, ' ')}   ${text(p.nombre).substring(0, 16).padEnd(16, ' ')} ${money(ingreso).padStart(12, ' ')}`);
      } else {
        lines.push(`${String(cant).padStart(3, ' ')} ${text(p.nombre).substring(0, ctx.width - 5)}`);
        lines.push(leftRight('  Ingreso:', money(ingreso), ctx.width));
      }
    }
    lines.push(ctx.sep);
    lines.push(escBold(true) + leftRight(`TOTAL (${totalCant})`, money(totalIngreso), ctx.width) + escBold(false));
    lines.push('');
  }

  const metodos = arr(data.metodos);
  if (metodos.length) {
    lines.push(ctx.sep2);
    lines.push(escBold(true) + 'METODOS DE PAGO' + escBold(false));
    lines.push(ctx.sep);
    for (const metodo of metodos) {
      lines.push(leftRight(`  ${labelMetodo(metodo.metodo)}:`, money(metodo.total), ctx.width));
    }
  }

  lines.push(ctx.sep2);
  lines.push(controlInterno(ctx.width));
  lines.push(footer(ctx.width, options.footer));
  return joinTicketLines(lines, ctx.width);
}

export function renderCorreccion(data: ThermalDocumentPayload, options: ThermalRenderOptions = {}): string {
  const ctx = context(options);
  const lines: string[] = [];

  lines.push(ctx.sep2);
  lines.push(escBold(true) + center('CORRECCION DE PEDIDO', ctx.width) + escBold(false));
  lines.push(ctx.sep2);
  lines.push(leftRight('Pedido:', data.numero_factura || 'N/A', ctx.width));
  if (data.mesa_numero) lines.push(leftRight('Mesa:', data.mesa_numero, ctx.width));
  if (data.mesero) lines.push(leftRight('Mesero:', text(data.mesero), ctx.width));
  lines.push(leftRight('Fecha:', formatDate(ctx.now, ctx.timezone), ctx.width));
  lines.push(leftRight('Hora:', formatTime(ctx.now, ctx.timezone), ctx.width));
  if (data.corregido_por) lines.push(leftRight('Corregido por:', text(data.corregido_por), ctx.width));
  lines.push(ctx.sep);
  lines.push(escBold(true) + 'CAMBIOS REALIZADOS' + escBold(false));
  lines.push(ctx.sep);

  for (const cambio of arr(data.cambios)) {
    const campo = text(cambio.campo);
    if (campo === 'metodo_pago') {
      lines.push(leftRight('  Metodo anterior:', text(cambio.anterior).toUpperCase(), ctx.width));
      lines.push(leftRight('  Metodo nuevo:', text(cambio.nuevo).toUpperCase(), ctx.width));
    } else if (campo === 'servicio') {
      lines.push(leftRight('  Servicio anterior:', money(cambio.anterior), ctx.width));
      lines.push(leftRight('  Servicio nuevo:', money(cambio.nuevo), ctx.width));
    } else if (campo === 'total') {
      lines.push(leftRight('  Total anterior:', money(cambio.anterior), ctx.width));
      lines.push(leftRight('  Total nuevo:', money(cambio.nuevo), ctx.width));
    } else if (campo === 'pagos') {
      lines.push('  Pagos anteriores:');
      renderCorrectionPayments(lines, arr(cambio.anterior), ctx);
      lines.push('  Pagos nuevos:');
      renderCorrectionPayments(lines, arr(cambio.nuevo), ctx);
    }
    lines.push('');
  }

  lines.push(ctx.sep);
  lines.push(escBold(true) + `Motivo: ${text(data.motivo || 'No especificado')}` + escBold(false));
  lines.push(ctx.sep2);
  lines.push(center('DOCUMENTO DE AUDITORIA', ctx.width));
  lines.push(center('Conservar para registros', ctx.width));
  lines.push(footer(ctx.width, options.footer));
  return joinTicketLines(lines, ctx.width);
}

export function renderNotaCredito(data: ThermalDocumentPayload, options: ThermalRenderOptions = {}): string {
  const ctx = context(options);
  const detalle = isRecord(data.detalle) ? data.detalle : {};
  const lines = header(data, '*** NOTA DE AJUSTE ***', ctx);

  if (data.numero_nota) lines.push(center(text(data.numero_nota), ctx.width));
  lines.push(ctx.sep2);
  lines.push(leftRight('Pedido anulado:', text(data.factura_original), ctx.width));
  pushDateTime(lines, ctx);
  lines.push(text(data.mesa_nombre || `Mesa: ${data.mesa_numero || ''}`));
  if (data.mesero) lines.push(`Mesero: ${text(data.mesero)}`);
  lines.push(ctx.sep);
  renderItemTable(lines, arr(detalle.items_anulados), ctx, 'plato_nombre');

  const subtotal = num(detalle.subtotal_original);
  const descMesa = num(detalle.descuento_monto_mesa);
  lines.push(leftRight('SUBTOTAL:', money(subtotal + descMesa), ctx.width));
  if (descMesa > 0) {
    const pct = num(detalle.descuento_porcentaje_mesa);
    lines.push(leftRight(pct > 0 ? `DESC. MESA (${pct}%):` : 'DESC. MESA:', `-${money(descMesa)}`, ctx.width));
    renderReason(lines, detalle.motivo_descuento);
    lines.push(leftRight('NETO:', money(subtotal), ctx.width));
  }
  if (num(detalle.monto_iva_original) > 0) lines.push(leftRight('IVA:', money(detalle.monto_iva_original), ctx.width));
  if (num(detalle.servicio_original) > 0) lines.push(leftRight('SERVICIO:', money(detalle.servicio_original), ctx.width));
  if (num(detalle.recaudo_domicilio_monto) > 0) lines.push(leftRight('DOMICILIO:', money(detalle.recaudo_domicilio_monto), ctx.width));
  lines.push(ctx.sep2);
  lines.push(escBold(true) + leftRight('TOTAL ANULADO:', money(data.monto_anulado), ctx.width) + escBold(false));
  lines.push(ctx.sep2);

  renderPayments(lines, arr(detalle.pagos), detalle.metodo_pago, data.monto_anulado, ctx);
  lines.push(ctx.sep2);
  lines.push('');
  lines.push(escBold(true) + 'MOTIVO DE ANULACION:' + escBold(false));
  lines.push(text(data.motivo || 'No especificado'));
  lines.push('');
  lines.push(ctx.sep2);
  lines.push(controlInterno(ctx.width));
  lines.push(center('Nota de Ajuste - Conservar', ctx.width));
  lines.push(footer(ctx.width, options.footer));
  return joinTicketLines(lines, ctx.width);
}

/**
 * Recibo de un abono a la cartera: cuánto entró, con qué método, a qué pedidos
 * se aplicó y cómo queda el cliente. Compacto: una raya entre secciones y
 * negrilla para lo que se busca primero (el valor y el saldo).
 */
export function renderReciboAbono(data: ThermalReciboAbonoPayload, options: ThermalRenderOptions = {}): string {
  const ctx = context(options);
  const fecha = data.fecha ? new Date(String(data.fecha)) : null;
  if (fecha && !Number.isNaN(fecha.getTime())) ctx.now = fecha;
  const bloques: string[][] = [];

  const encabezado: string[] = [];
  if (data.tenant_nombre) encabezado.push(center(text(data.tenant_nombre).toUpperCase(), ctx.width));
  if (data.nit) encabezado.push(center(`NIT: ${text(data.nit)}`, ctx.width));
  bloques.push(encabezado);

  const datos: string[] = [];
  datos.push(escBold(true) + center('RECIBO DE ABONO', ctx.width) + escBold(false));
  if (data.numero) datos.push(center(text(data.numero), ctx.width));
  if (data.reimpresion) datos.push(center('(REIMPRESION)', ctx.width));
  pushDateTime(datos, ctx);
  if (data.cliente) datos.push(`Cliente: ${text(data.cliente)}`);
  if (data.cliente_documento) datos.push(`Doc: ${text(data.cliente_documento)}`);
  if (data.cliente_telefono) datos.push(`Tel: ${text(data.cliente_telefono)}`);
  bloques.push(datos);

  const valor: string[] = [];
  valor.push(escBold(true) + leftRight('VALOR RECIBIDO:', money(data.monto), ctx.width) + escBold(false));
  if (data.metodo) valor.push(leftRight('Metodo:', labelMetodo(String(data.metodo)), ctx.width));
  if (data.referencia) valor.push(`Ref: ${text(data.referencia)}`);
  bloques.push(valor);

  const aplicaciones = arr(data.aplicaciones);
  if (aplicaciones.length) {
    const aplicado: string[] = ['APLICADO A:'];
    for (const a of aplicaciones) {
      aplicado.push(leftRight(`  ${text(a.pedido || 'Saldo anterior')}`, money(a.monto), ctx.width));
    }
    bloques.push(aplicado);
  }

  const saldos: string[] = [];
  saldos.push(escBold(true) + leftRight('SALDO PENDIENTE:', money(data.saldo_pendiente), ctx.width) + escBold(false));
  if (num(data.saldo_a_favor) > 0) saldos.push(leftRight('Saldo a favor:', money(data.saldo_a_favor), ctx.width));
  if (data.recibido_por) saldos.push(`Recibio: ${text(data.recibido_por)}`);
  saldos.push('');
  saldos.push(`Firma: ${'_'.repeat(Math.max(10, ctx.width - 8))}`);
  bloques.push(saldos);

  const lines: string[] = [];
  for (const bloque of bloques) {
    if (!bloque.length) continue;
    if (lines.length) lines.push(ctx.sep);
    lines.push(...bloque);
  }
  lines.push(footer(ctx.width, options.footer));
  return joinTicketLines(lines, ctx.width);
}

export function renderTomaInventario(data: ThermalTomaInventarioPayload, options: ThermalRenderOptions = {}): string {
  const ctx = context(options);
  const lines = header(data, 'TOMA DE INVENTARIO', ctx);
  const items = arr(data.items);
  const ciego = data.modo_ciego === true;
  const blank = '_'.repeat(ctx.width >= 42 ? 8 : 6);
  // Columnas 58mm (una sola fila): PRODUCTO · SIST · FISICO.
  const sistW = 8;
  const nameW = Math.max(8, ctx.width - blank.length - sistW - 2);

  if (data.bodega) lines.push(leftRight('Bodega:', text(data.bodega), ctx.width));
  if (data.generado_por) lines.push(leftRight('Genera:', text(data.generado_por), ctx.width));
  pushDateTime(lines, ctx);
  lines.push(ctx.sep);
  lines.push(escBold(true) + (ctx.width >= 42
    ? 'PRODUCTO              SISTEMA   FISICO'
    : `${'PRODUCTO'.padEnd(nameW)} ${'SIST'.padStart(sistW)} FISICO`) + escBold(false));
  lines.push(ctx.sep);

  if (!items.length) lines.push(center('Sin productos para tomar.', ctx.width));

  for (const item of items) {
    const nombre = text(item.nombre || item.producto);
    const unidad = text(item.unidad || item.unidad_medida || 'u');
    const sist = ciego ? blank : `${formatQty(item.stock_actual ?? item.stock ?? item.existencia)} ${unidad}`.trim();
    if (ctx.width >= 42) {
      lines.push(`${nombre.substring(0, 20).padEnd(20, ' ')} ${sist.padStart(8, ' ')}  ${blank}`);
    } else {
      // Una sola fila: PRODUCTO · SIST · FISICO (sin truncar el stock).
      lines.push(`${nombre.substring(0, nameW).padEnd(nameW, ' ')} ${sist.padStart(sistW, ' ')} ${blank}`);
    }
  }

  lines.push(ctx.sep2);
  lines.push(leftRight('Total productos:', items.length, ctx.width));
  lines.push('');
  lines.push(center('Cuente el fisico, anote en FISICO', ctx.width));
  lines.push(center('y registre la toma en el sistema.', ctx.width));
  lines.push('');
  lines.push(leftRight('Contado por:', '________________', ctx.width));
  lines.push(leftRight('Firma:', '________________', ctx.width));
  lines.push(ctx.sep2);
  lines.push(controlInterno(ctx.width));
  lines.push(footer(ctx.width, options.footer));
  return joinTicketLines(lines, ctx.width);
}

/**
 * Agenda de reservas de un día: la hoja de trabajo con la que el encargado
 * organiza las mesas. Cada reserva ocupa un bloque con hora, nombre, personas y
 * mesa asignada, en negrilla porque es lo que se busca en la hoja. La zona
 * preferida solo sale mientras no hay mesa (con mesa ya no orienta a nadie) y,
 * en ese caso, la mesa se imprime como una raya para anotarla a mano. El motivo
 * y las notas solo salen si existen. Quién imprime no sale (Carlos, 2026-11-28).
 */
export function renderReservasDia(data: ThermalReservasDiaPayload, options: ThermalRenderOptions = {}): string {
  const ctx = context(options);
  const lines = header(data, 'RESERVAS DEL DIA', ctx);
  const reservas = arr(data.reservas);
  const personas = reservas.reduce((sum, reserva) => sum + num(reserva.personas), 0);
  // Raya para anotar a mano la mesa de quien aún no tiene una asignada.
  const rayaMesa = '_'.repeat(Math.max(10, ctx.width - 10));

  lines.push(escBold(true) + center(fechaAgenda(data, ctx), ctx.width) + escBold(false));
  lines.push(`Impreso: ${formatDate(ctx.now, ctx.timezone)} ${formatTime(ctx.now, ctx.timezone)}`);
  lines.push(ctx.sep2);

  if (!reservas.length) {
    lines.push('');
    lines.push(center('Sin reservas para este dia.', ctx.width));
    lines.push('');
    lines.push(ctx.sep2);
    lines.push(footer(ctx.width, options.footer));
    return joinTicketLines(lines, ctx.width);
  }

  for (const reserva of reservas) {
    const hora = hora12(reserva.hora);
    const pers = `${num(reserva.personas) || 1} pers`;
    // El nombre se trunca para que hora, nombre y personas quepan en una línea.
    const nombreMax = Math.max(6, ctx.width - hora.length - pers.length - 2);
    const nombre = text(reserva.nombre_cliente || reserva.nombre).toUpperCase().substring(0, nombreMax);

    lines.push(escBold(true) + leftRight(`${hora} ${nombre}`, pers, ctx.width) + escBold(false));
    const mesa = text(reserva.mesa || reserva.ubicacion);
    if (mesa) {
      pushWrapped(lines, 'Mesa asignada', mesa, ctx, true);
    } else {
      if (reserva.zona_preferida) pushWrapped(lines, 'Zona preferida', reserva.zona_preferida, ctx);
      pushWrapped(lines, 'Mesa asignada', rayaMesa, ctx);
    }
    if (reserva.motivo) pushWrapped(lines, 'Motivo', reserva.motivo, ctx);
    if (reserva.notas) pushWrapped(lines, 'Notas', reserva.notas, ctx);
    lines.push(ctx.sep);
  }

  lines.push(leftRight('Total reservas:', reservas.length, ctx.width));
  lines.push(leftRight('Total personas:', personas, ctx.width));
  lines.push(ctx.sep2);
  lines.push('');
  for (const linea of wrapWords('Organice las mesas segun esta agenda.', ctx.width)) {
    lines.push(center(linea, ctx.width));
  }
  lines.push(footer(ctx.width, options.footer));
  return joinTicketLines(lines, ctx.width);
}

/**
 * "Motivo: ..." indentado y envuelto por palabras para no perder texto largo.
 * Con `bold`, cada línea abre y cierra su negrilla: ninguna se corta a medias.
 */
function pushWrapped(lines: string[], label: string, value: unknown, ctx: Ctx, bold = false): void {
  // Se envuelve al ancho de la sangría MÁS profunda (la de continuación) para que
  // ninguna línea se pase del papel y no haya que truncar el texto.
  const partes = wrapWords(`${label}: ${text(value)}`, ctx.width - 4);
  const marcar = (linea: string) => (bold ? escBold(true) + linea + escBold(false) : linea);
  lines.push(marcar(`  ${partes[0]}`));
  for (const parte of partes.slice(1)) lines.push(marcar(`    ${parte}`));
}

/** 'HH:MM[:SS]' (24h) → ' 7:00 PM' — ancho fijo de 8 para que las horas alineen. */
function hora12(raw: unknown): string {
  const [h, m] = String(raw ?? '').split(':');
  const hora = Number(h);
  if (!Number.isFinite(hora)) return text(raw).substring(0, 8).padStart(8, ' ');
  const minutos = String(m ?? '00').padStart(2, '0').substring(0, 2);
  const sufijo = hora >= 12 ? 'PM' : 'AM';
  return `${String(hora % 12 || 12).padStart(2, ' ')}:${minutos} ${sufijo}`;
}

const DIAS_SEMANA = ['Domingo', 'Lunes', 'Martes', 'Miercoles', 'Jueves', 'Viernes', 'Sabado'];
const MESES = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];

/** Día de la agenda en texto legible; usa `fecha_legible` si la API la mandó. */
function fechaAgenda(data: ThermalReservasDiaPayload, ctx: Ctx): string {
  if (data.fecha_legible) return text(data.fecha_legible);
  const [y, m, d] = String(data.fecha || '').split('-').map(Number);
  if (!y || !m || !d) return formatDate(ctx.now, ctx.timezone);
  // Fecha "plana" (sin hora): se construye local para que no la corra la zona horaria.
  const fecha = new Date(y, m - 1, d);
  const dia = `${DIAS_SEMANA[fecha.getDay()]} ${d} de ${MESES[m - 1]}`;
  return ctx.width >= 42 ? `${dia} de ${y}` : dia;
}

/**
 * Tabla de productos. `paraCliente` (la verificación del pedido): bajo el plato
 * solo van las opciones que cambian su precio y nunca la nota del mesero; las
 * demás opciones y la nota son para preparar el pedido (Carlos, 2026-12-06).
 */
function renderItemTable(lines: string[], items: Row[], ctx: Ctx, nameKey = 'nombre', paraCliente = false): void {
  if (!items.length) return;

  lines.push(ctx.width >= 42 ? pricedItemRow('CANT  ', 'PRODUCTO', 'V.UNI', 'TOTAL', ctx.width, 22) : leftRight('CANT PRODUCTO', 'TOTAL', ctx.width));
  lines.push(ctx.sep);
  for (const item of items) renderItem(lines, item, ctx, nameKey, paraCliente);
  lines.push(ctx.sep);
}

function renderItem(lines: string[], item: Row, ctx: Ctx, nameKey: string, paraCliente: boolean): void {
  const qty = num(item.cantidad) || 1;
  const name = text(item[nameKey] || item.plato || item.producto || item.plato_nombre);
  const unit = num(item.precio_unitario);
  const descAmount = num(item.descuento_monto);
  const descPct = num(item.descuento_porcentaje);
  const gross = unit * qty;
  const net = item.es_cortesia ? 0 : gross - descAmount;

  if (ctx.width >= 42) {
    lines.push(pricedItemRow(`${String(qty).padStart(3, ' ')}  `, name, formatMoney(unit), money(net), ctx.width, 22));
  } else {
    // Una sola fila: cant · nombre · total (ahorra papel).
    lines.push(itemRow(qty, name, money(net), ctx.width));
  }
  // Opciones elegidas bajo el plato. Para el cliente, solo las que cambian el
  // precio, con su recargo entre paréntesis: el precio de la fila ya lo incluye.
  const sangria = ctx.width >= 42 ? '      ' : '   ';
  for (const opcion of lineasOpciones(item.modificadores, paraCliente)) {
    for (const linea of lineasColgantes(opcion, ctx.width - sangria.length, wrapWords)) lines.push(sangria + linea);
  }

  if (item.es_cortesia) lines.push('      ** CORTESIA **');
  if (descAmount > 0) lines.push(`      ${descPct > 0 ? `Dcto -${descPct}% (-${money(descAmount)})` : `Dcto (-${money(descAmount)})`}`);
  // El motivo de la cortesía o del descuento es `motivo_descuento`. La nota del
  // mesero no lo reemplaza ante el cliente: es una instrucción para la cocina.
  renderReason(lines, item.motivo_descuento || (!paraCliente && item.es_cortesia ? item.comentario : undefined));
  if (!paraCliente && item.comentario && !item.es_cortesia && !item.motivo_descuento) {
    lines.push(`      > ${text(item.comentario)}`);
  }
}

function renderPayments(lines: string[], pagos: Row[], metodoPago: unknown, total: unknown, ctx: Ctx): void {
  if (pagos.length > 1) {
    lines.push(center('FORMAS DE PAGO (DIVIDIDO)', ctx.width));
    lines.push(ctx.sep);
    for (const pago of pagos) {
      const metodo = labelMetodo(pago.metodo || pago.metodo_pago);
      const monto = num(pago.monto);
      const propina = num(pago.propina);
      lines.push(`${metodo}:`);
      lines.push(leftRight('  Subtotal:', money(monto), ctx.width));
      if (propina > 0) lines.push(leftRight('  + Servicio:', money(propina), ctx.width));
      lines.push(leftRight('  Total metodo:', money(monto + propina), ctx.width));
      lines.push(ctx.sep);
    }
  } else if (pagos.length === 1) {
    const pago = pagos[0];
    lines.push(center('FORMA DE PAGO', ctx.width));
    lines.push(ctx.sep);
    lines.push(leftRight(`${labelMetodo(pago.metodo || pago.metodo_pago)}:`, money(pago.monto), ctx.width));
    if (num(pago.propina) > 0) lines.push(leftRight('  + Servicio:', money(pago.propina), ctx.width));
  } else if (metodoPago) {
    lines.push(center('FORMA DE PAGO', ctx.width));
    lines.push(ctx.sep);
    lines.push(leftRight(`${labelMetodo(metodoPago)}:`, money(total), ctx.width));
  }
}

function renderFacturaTurno(lines: string[], factura: Row, ctx: Ctx): void {
  const tipo = text(factura.tipo || 'cerrada').toLowerCase();
  const numero = text(factura.numero_factura).padEnd(8, ' ');
  if (tipo === 'anulada') {
    lines.push(`${numero}  ANULADA ${money(factura.total).padStart(Math.max(10, ctx.width - 18), ' ')}`);
    const nota = isRecord(factura.nota_credito) ? factura.nota_credito : undefined;
    if (nota?.numero) lines.push(`  >> Anulada por ${text(nota.numero)}`);
    if (nota?.motivo) lines.push(`     Motivo: ${text(nota.motivo)}`);
    if (!nota && factura.motivo_anulacion) lines.push(`  >> ${text(factura.motivo_anulacion)}`);
    return;
  }
  if (tipo === 'nc') {
    lines.push(`[NA]      Nota de Ajuste ${money(factura.total).padStart(10, ' ')}`);
    const nota = isRecord(factura.nota_credito) ? factura.nota_credito : undefined;
    if (nota?.numero) lines.push(`  >> ${text(nota.numero)}: ${text(nota.motivo || 'ajuste')}`);
    return;
  }

  if (ctx.width >= 42) {
    const metodo = text(labelMetodo(factura.metodo_pago)).substring(0, 18).padEnd(18, ' ');
    lines.push(`${numero}  ${metodo}  ${money(factura.total).padStart(14, ' ')}`);
  } else {
    lines.push(`${numero} ${money(factura.total)}`);
    lines.push(`  ${labelMetodo(factura.metodo_pago)}`);
  }
  if (factura.factura_origen_nc) lines.push('  >> Refactura (origen NA)');
  for (const pago of arr(factura.pagos)) {
    const prop = num(pago.propina) > 0 ? ` +serv ${money(pago.propina)}` : '';
    lines.push(`          ${labelMetodo(pago.metodo)}: ${money(pago.monto)}${prop}`);
  }
}

function renderDiscountSummary(lines: string[], data: ThermalDocumentPayload, ctx: Ctx): void {
  const totalDesc = num(data.total_descuentos);
  const totalCort = num(data.total_cortesias);
  if (totalDesc <= 0 && totalCort <= 0) return;
  lines.push(escBold(true) + 'DESCUENTOS Y CORTESIAS' + escBold(false));
  lines.push(ctx.sep);
  if (num(data.total_descuentos_mesa) > 0) lines.push(leftRight('  Dcto Mesa:', `-${money(data.total_descuentos_mesa)}`, ctx.width));
  if (num(data.total_descuentos_items) > 0) lines.push(leftRight('  Dcto Items:', `-${money(data.total_descuentos_items)}`, ctx.width));
  if (totalCort > 0) lines.push(leftRight('  Cortesias:', `-${money(totalCort)}`, ctx.width));
  lines.push(ctx.sep);
  lines.push(escBold(true) + leftRight('TOTAL DCTOS:', `-${money(totalDesc + totalCort)}`, ctx.width) + escBold(false));
  lines.push('');
}

/**
 * Un egreso por fila para que quien recibe el arqueo revise de un vistazo el
 * concepto, en qué categoría lo metieron, con qué método salió y cuánto.
 *
 * 80mm: concepto, categoría, método y valor en una sola línea. El valor va a
 * la derecha con el ancho del monto más largo: antes la fila era 30+1+7+1+monto
 * y un $1.000.000 sumaba 49 columnas, así que el último 0 caía solo en la línea
 * siguiente.
 * 58mm: cuatro columnas no caben legibles (la categoría quedaría en 7 letras):
 * concepto y valor arriba, categoría y método debajo.
 *
 * Sin encabezado de columnas (pedido de Carlos): el valor lleva su $ y el
 * método se lee solo; el encabezado era papel sin información.
 */
function renderExpenseRows(lines: string[], items: Row[], ctx: Ctx): void {
  const valores = items.map(item => money(item.monto));
  const valorW = Math.max(...valores.map(valor => valor.length));

  if (ctx.width >= 42) {
    const metodoW = 8;
    const categoriaW = 11;
    const conceptoW = Math.max(8, ctx.width - valorW - metodoW - categoriaW - 3);
    const fila = (concepto: string, categoria: string, metodo: string, valor: string) =>
      `${concepto.padEnd(conceptoW)} ${categoria.padEnd(categoriaW)} ${metodo.padEnd(metodoW)} ${valor.padStart(valorW)}`;
    items.forEach((item, i) => {
      lines.push(fila(
        text(item.concepto).trim().substring(0, conceptoW),
        recortarPalabras(text(item.categoria).trim() || '-', categoriaW),
        metodoCorto(item.metodo_pago, metodoW),
        valores[i],
      ));
      renderExpenseNotes(lines, item, ctx);
    });
    return;
  }

  const conceptoW = ctx.width - valorW - 1;
  items.forEach((item, i) => {
    lines.push(`${text(item.concepto).trim().substring(0, conceptoW).padEnd(conceptoW)} ${valores[i].padStart(valorW)}`);
    const metodo = labelMetodo(item.metodo_pago);
    const categoriaW = Math.max(6, ctx.width - 5 - metodo.length);
    const categoria = recortarPalabras(text(item.categoria).trim() || 'Sin categoria', categoriaW);
    lines.push(`  ${categoria} - ${metodo}`.substring(0, ctx.width));
    renderExpenseNotes(lines, item, ctx);
  });
}

/** Proveedor y observación debajo del egreso, envueltos por palabras (nunca más anchos que el rollo). */
function renderExpenseNotes(lines: string[], item: Row, ctx: Ctx): void {
  const proveedor = isRecord(item.proveedor) ? item.proveedor : undefined;
  if (proveedor?.nombre) pushWrapped(lines, 'Prov', proveedor.nombre, ctx);
  if (item.observacion) pushWrapped(lines, 'Obs', item.observacion, ctx);
}

/** El método en `width` columnas: "Transferencia" pasa a "Transf.", "Tarjeta debito" a "Tarjeta". */
function metodoCorto(raw: unknown, width: number): string {
  const label = labelMetodo(raw);
  if (label.length <= width) return label;
  if (label.toLowerCase() === 'transferencia') return 'Transf.';
  const primera = label.split(' ')[0];
  return primera.length <= width ? primera : `${label.substring(0, width - 1)}.`;
}

/**
 * Recorta en un límite de palabra si puede ("Insumos / Materia prima" a 11 →
 * "Insumos", no "Insumos / M") y sin dejar separadores colgando al final.
 */
function recortarPalabras(value: string, width: number): string {
  if (value.length <= width) return value;
  const corte = value.substring(0, width);
  const espacio = value.charAt(width) === ' ' ? width : corte.lastIndexOf(' ');
  const base = espacio >= Math.ceil(width / 2) ? corte.substring(0, espacio) : corte;
  // "Suministros (aseo" no: un paréntesis que no alcanza a cerrarse sale entero.
  return base.replace(/\s*\([^)]*$/, '').replace(/[\s/,;:(.-]+$/, '') || corte;
}

function renderExpenseSummary(lines: string[], gastos: Row | undefined, ctx: Ctx): void {
  if (!gastos || num(gastos.total) <= 0) return;
  lines.push(escBold(true) + 'EGRESOS DEL TURNO' + escBold(false));
  lines.push(ctx.sep);
  for (const metodo of arr(gastos.por_metodo)) {
    lines.push(leftRight(`  ${labelMetodo(metodo.metodo)}:`, `-${money(metodo.total)}`, ctx.width));
  }
  lines.push(ctx.sep);
  lines.push(escBold(true) + leftRight('TOTAL EGRESOS:', `-${money(gastos.total)}`, ctx.width) + escBold(false));
  lines.push('');
}

function renderCashIncomeSummary(lines: string[], ingresosCaja: Row | undefined, ctx: Ctx): void {
  if (!ingresosCaja || num(ingresosCaja.total_efectivo) <= 0) return;
  lines.push(escBold(true) + 'INGRESOS DE CAJA' + escBold(false));
  lines.push(ctx.sep);
  for (const ingreso of arr(ingresosCaja.items)) {
    lines.push(leftRight(`  ${text(ingreso.concepto || 'Ingreso').substring(0, 28)}:`, money(ingreso.monto), ctx.width));
  }
  lines.push(ctx.sep);
  lines.push(escBold(true) + leftRight('TOTAL INGRESOS:', money(ingresosCaja.total_efectivo), ctx.width) + escBold(false));
  lines.push('');
}

/** Desglose de retiros vigentes para el resumen de efectivo del cierre. */
export function renderRetirosCaja(retiros: unknown, columns: number): string[] {
  if (!isRecord(retiros) || num(retiros.total_efectivo) <= 0) return [];

  const width = clampColumns(columns);
  const label = '- Retiros de caja:';
  const total = `-${money(retiros.total_efectivo)}`;
  const lines = label.length + total.length < width
    ? [leftRight(label, total, width)]
    : [label, rightPadMoney(total, width)];
  for (const retiro of arr(retiros.items)) {
    if (retiro.estado === 'reversado' || num(retiro.monto) <= 0) continue;
    const amount = money(retiro.monto);
    const concepto = text(retiro.concepto).replace(/\s+/g, ' ').trim() || 'Retiro';
    const espacioConcepto = width - amount.length - 3;
    if (espacioConcepto < 4) {
      for (const line of wrapWords(concepto, width - 2)) lines.push(`  ${line}`);
      lines.push(rightPadMoney(amount, width));
      continue;
    }
    const [first, ...rest] = wrapWords(concepto, espacioConcepto);
    lines.push(leftRight(`  ${first}`, amount, width));
    for (const line of rest) lines.push(`    ${line}`);
  }
  return lines;
}

/**
 * Cartera: abonos que entraron a la caja del turno. Es recaudo, no venta (la
 * venta a crédito ya contó el día en que se hizo), por eso va aparte.
 */
function renderCarteraSummary(lines: string[], cartera: Row | undefined, ctx: Ctx): void {
  if (!cartera || num(cartera.total) <= 0) return;
  lines.push(escBold(true) + 'RECAUDO DE CARTERA' + escBold(false));
  lines.push(ctx.sep);
  for (const metodo of arr(cartera.por_metodo)) {
    if (num(metodo.total) > 0) lines.push(leftRight(`  ${labelMetodo(text(metodo.metodo))}:`, money(metodo.total), ctx.width));
  }
  lines.push(ctx.sep);
  const abonos = num(cartera.num_abonos);
  lines.push(escBold(true) + leftRight(abonos > 0 ? `TOTAL ABONOS (${abonos}):` : 'TOTAL ABONOS:', money(cartera.total), ctx.width) + escBold(false));
  lines.push('');
}

/**
 * Devoluciones de días anteriores: notas de ajuste hechas en este turno sobre pedidos
 * de un turno ya cerrado. No bajan las ventas de hoy, pero el efectivo devuelto sí baja
 * el esperado. Sin devoluciones no se imprime nada.
 */
function renderDevoluciones(lines: string[], devoluciones: Row | undefined, ctx: Ctx): void {
  if (!devoluciones || num(devoluciones.total) <= 0) return;
  const titulo = 'DEVOLUCIONES DE DIAS ANTERIORES';
  lines.push(escBold(true) + (titulo.length <= ctx.width ? titulo : 'DEVOL. DE DIAS ANTERIORES') + escBold(false));
  lines.push(ctx.sep);
  for (const metodo of arr(devoluciones.por_metodo)) {
    if (num(metodo.total) > 0) lines.push(leftRight(`  ${labelMetodo(text(metodo.metodo))}:`, `-${money(metodo.total)}`, ctx.width));
  }
  lines.push(ctx.sep);
  const pedidos = arr(devoluciones.items).length;
  lines.push(escBold(true) + leftRight(pedidos > 0 ? `TOTAL DEVUELTO (${pedidos}):` : 'TOTAL DEVUELTO:', `-${money(devoluciones.total)}`, ctx.width) + escBold(false));
  lines.push('');
}

function renderCashSummary(lines: string[], data: ThermalDocumentPayload, metodos: Row[], gastos: Row | undefined, ingresosCaja: Row | undefined, domicilios: Row | undefined, ctx: Ctx): void {
  const efectivo = metodos.length ? metodos.find(m => text(m.clave) === 'efectivo') : undefined;
  const ventaEf = efectivo ? num(efectivo.venta) : num(data.total_efectivo);
  const servicioEf = efectivo ? num(efectivo.servicio) : num(data.propina_efectivo);
  const gastosEf = arr(gastos?.por_metodo).find(m => text(m.metodo) === 'efectivo');

  lines.push(ctx.sep2);
  lines.push(escBold(true) + 'RESUMEN EFECTIVO' + escBold(false));
  lines.push(ctx.sep);
  lines.push(leftRight('Inicial:', money(data.efectivo_inicial), ctx.width));
  lines.push(leftRight('+ Ventas:', money(ventaEf), ctx.width));
  lines.push(leftRight('+ Servicio:', money(servicioEf), ctx.width));
  if (num(ingresosCaja?.total_efectivo) > 0) lines.push(leftRight('+ Ingresos caja:', money(ingresosCaja?.total_efectivo), ctx.width));
  const cartera = isRecord(data.cartera) ? data.cartera : undefined;
  if (num(cartera?.efectivo) > 0) lines.push(leftRight('+ Abonos cartera:', money(cartera?.efectivo), ctx.width));
  if (num(gastosEf?.total) > 0) lines.push(leftRight('- Egresos:', `-${money(gastosEf?.total)}`, ctx.width));
  if (num(domicilios?.recaudado_efectivo) > 0) lines.push(leftRight('+ Domicilio:', money(domicilios?.recaudado_efectivo), ctx.width));
  if (num(domicilios?.liquidado_efectivo) > 0) lines.push(leftRight('- Liq. domicilio:', `-${money(domicilios?.liquidado_efectivo)}`, ctx.width));
  const devoluciones = isRecord(data.devoluciones) ? data.devoluciones : undefined;
  if (num(devoluciones?.efectivo) > 0) lines.push(leftRight('- Devoluciones:', `-${money(devoluciones?.efectivo)}`, ctx.width));
  lines.push(...renderRetirosCaja(data.retiros_caja, ctx.width));
  lines.push(ctx.sep);
  lines.push(escBold(true) + leftRight('Esperado:', money(data.efectivo_esperado), ctx.width) + escBold(false));
  lines.push(leftRight('Contado:', money(data.efectivo_contado), ctx.width));
  const diff = num(data.diferencia);
  lines.push(escBold(true) + leftRight('DIFERENCIA:', `${diff >= 0 ? '+' : '-'}${money(Math.abs(diff))} ${diff === 0 ? 'OK' : diff > 0 ? '(sobrante)' : '(faltante)'}`, ctx.width) + escBold(false));
  lines.push(ctx.sep2);
  lines.push('');
}

function renderOrderSummary(lines: string[], data: ThermalDocumentPayload, ctx: Ctx): void {
  lines.push(escBold(true) + 'RESUMEN DE PEDIDOS' + escBold(false));
  lines.push(ctx.sep);
  lines.push(leftRight('Pedidos cobrados:', data.num_facturas_cerradas || data.num_facturas || 0, ctx.width));
  if (num(data.num_facturas_anuladas) > 0) lines.push(leftRight('Pedidos anulados:', data.num_facturas_anuladas, ctx.width));
  if (num(data.num_notas_credito) > 0) lines.push(leftRight('Notas de ajuste:', data.num_notas_credito, ctx.width));
  if (num(data.num_facturas_total) > 0) lines.push(leftRight('Total consecutivos:', data.num_facturas_total, ctx.width));
}

function renderDeliverySummary(lines: string[], dom: Row | undefined, ctx: Ctx): void {
  if (!dom || num(dom.total_recaudado) <= 0) return;
  lines.push(ctx.sep2);
  lines.push(escBold(true) + 'DOMICILIOS' + escBold(false));
  lines.push(ctx.sep);
  lines.push(leftRight('Pedidos:', dom.num_pedidos || 0, ctx.width));
  lines.push(leftRight('Recaudado:', money(dom.total_recaudado), ctx.width));
  if (num(dom.total_liquidado) > 0) lines.push(leftRight('Liquidado:', `-${money(dom.total_liquidado)}`, ctx.width));
  lines.push(ctx.sep);
  lines.push(escBold(true) + leftRight('PENDIENTE:', money(dom.pendiente), ctx.width) + escBold(false));
  const liquidaciones = arr(dom.liquidaciones);
  if (liquidaciones.length) {
    lines.push('');
    for (const liq of liquidaciones) {
      lines.push(leftRight(`  ${text(liq.nombre)}`, money(liq.monto), ctx.width));
      lines.push(`  (${text(liq.metodo_salida)})`);
    }
  }
}

/**
 * Acta de entrega de caja del relevo: quién entrega, quién recibe, el efectivo
 * contado, el retiro (alivio o consignación) y lo que queda en la caja, con el
 * espacio para las dos firmas. Va al ancho del rollo: un nombre o un concepto que
 * no cabe baja a la línea siguiente en vez de salirse del papel.
 */
function renderActaEntrega(lines: string[], data: ThermalDocumentPayload, relevo: Row, ctx: Ctx): void {
  lines.push(ctx.sep2);
  lines.push(escBold(true) + center('ACTA DE ENTREGA DE CAJA', ctx.width) + escBold(false));
  lines.push(ctx.sep);
  pushLabelValue(lines, 'Entrega:', data.cajero, ctx);
  pushLabelValue(lines, 'Recibe:', relevo.recibido_por_nombre, ctx);
  lines.push(leftRight('Efectivo contado:', money(data.efectivo_contado), ctx.width));
  if (num(relevo.retiro_monto) > 0) {
    lines.push(leftRight('- Retiro:', `-${money(relevo.retiro_monto)}`, ctx.width));
    const concepto = text(relevo.retiro_concepto).replace(/\s+/g, ' ').trim();
    if (concepto) {
      // El concepto va entre paréntesis y, si no cabe, sigue en los renglones de abajo.
      const partes = wrapWords(concepto, ctx.width - 4);
      partes.forEach((parte, i) => {
        lines.push(`${i === 0 ? '  (' : '   '}${parte}${i === partes.length - 1 ? ')' : ''}`);
      });
    }
  }
  lines.push(ctx.sep);
  lines.push(escBold(true) + leftRight('EFECTIVO ENTREGADO:', money(relevo.efectivo_entregado), ctx.width) + escBold(false));
  pushFirmas(lines, ctx);
}

/** "Etiqueta:      valor" en una línea; si no cabe, el valor baja con sangría. */
function pushLabelValue(lines: string[], label: string, value: unknown, ctx: Ctx): void {
  const limpio = text(value).replace(/\s+/g, ' ').trim();
  if (label.length + 1 + limpio.length <= ctx.width) {
    lines.push(leftRight(label, limpio, ctx.width));
    return;
  }
  lines.push(label);
  for (const parte of wrapWords(limpio, ctx.width - 2)) lines.push(`  ${parte}`);
}

/** Espacio para firmar y dos rayas con su rótulo, repartidas en el ancho del rollo. */
function pushFirmas(lines: string[], ctx: Ctx): void {
  const ancho = Math.floor((ctx.width - 6) / 2);
  const [entrega, recibe] = ancho >= 13 ? ['Firma entrega', 'Firma recibe'] : ['Entrega', 'Recibe'];
  const centrar = (rotulo: string) => (' '.repeat(Math.max(0, Math.floor((ancho - rotulo.length) / 2))) + rotulo).padEnd(ancho);
  lines.push('', '', '');
  lines.push(`  ${'_'.repeat(ancho)}  ${'_'.repeat(ancho)}`);
  lines.push(`  ${centrar(entrega)}  ${centrar(recibe)}`.trimEnd());
}

function header(data: ThermalDocumentPayload, title: string, ctx: Ctx): string[] {
  const lines: string[] = [];
  if (data.tenant_nombre) lines.push(center(text(data.tenant_nombre).toUpperCase(), ctx.width));
  if (data.nit) lines.push(center(`NIT: ${text(data.nit)}`, ctx.width));
  lines.push(...receiptContactLines(data.telefono, data.direccion, ctx.width));
  lines.push(ctx.sep2);
  lines.push(escBold(true) + center(title, ctx.width) + escBold(false));
  lines.push(ctx.sep2);
  return lines;
}

function renderReason(lines: string[], reason: unknown): void {
  if (reason) lines.push(`      Motivo: ${text(reason)}`);
}

function renderCorrectionPayments(lines: string[], pagos: Row[], ctx: Ctx): void {
  if (!pagos.length) {
    lines.push('    Sin pagos');
    return;
  }

  for (const pago of pagos) {
    const metodo = labelMetodo(pago.metodo_pago || pago.metodo);
    const total = num(pago.monto) + num(pago.propina);
    lines.push(leftRight(`    ${metodo}:`, money(total), ctx.width));
    if (num(pago.monto) > 0) lines.push(leftRight('      Base:', money(pago.monto), ctx.width));
    if (num(pago.propina) > 0) lines.push(leftRight('      Servicio:', money(pago.propina), ctx.width));
  }
}

function pushDateTime(lines: string[], ctx: Ctx): void {
  if (ctx.width >= 42) {
    lines.push(`Fecha: ${formatDate(ctx.now, ctx.timezone)}        Hora: ${formatTime(ctx.now, ctx.timezone)}`);
    return;
  }

  lines.push(`Fecha: ${formatDate(ctx.now, ctx.timezone)}`);
  lines.push(`Hora:  ${formatTime(ctx.now, ctx.timezone)}`);
}

interface Ctx {
  width: number;
  sep: string;
  sep2: string;
  now: Date;
  timezone: string;
}

function context(options: ThermalRenderOptions): Ctx {
  const width = clampColumns(options.columns);
  return {
    width,
    sep: '-'.repeat(width),
    sep2: '='.repeat(width),
    now: options.now || new Date(),
    timezone: options.timezone || 'America/Bogota',
  };
}

function dateTime(value: unknown, ctx: Ctx): string {
  const date = value instanceof Date ? value : new Date(String(value || Date.now()));
  return `${formatDate(date, ctx.timezone)}, ${formatTime(date, ctx.timezone)}`;
}

function money(value: unknown): string {
  return `$${formatMoney(value)}`;
}

function text(value: unknown): string {
  return sanitizeText(value);
}

function num(value: unknown): number {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : 0;
}

function formatQty(value: unknown): string {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return '0';
  return Number.isInteger(numeric) ? String(numeric) : String(Math.round(numeric * 100) / 100);
}

function numOrDefault(value: unknown, fallback: number): number {
  if (value === undefined || value === null || value === '') return fallback;
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : fallback;
}

function arr(value: unknown): Row[] {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

function isRecord(value: unknown): value is Row {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
