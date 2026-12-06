export declare const COMANDA_FONT_SIZES: readonly ["normal", "grande", "extra_grande"];
export type ComandaFontSize = (typeof COMANDA_FONT_SIZES)[number];
export interface ThermalRenderOptions {
    columns?: number;
    timezone?: string;
    now?: Date;
    footer?: string;
    comandaFontSize?: ComandaFontSize;
    /**
     * La precuenta de domicilio o para llevar no pega al final los datos de entrega
     * porque salen aparte, en sticker (`renderStickerEntrega`).
     */
    datosEntregaAparte?: boolean;
}
/**
 * Opción de modificador elegida para un plato (ej. «Término: Medio»). Viaja
 * aparte de la nota: la cocina la lee en lista y la nota queda al final.
 */
export interface ThermalOpcionItem {
    grupo?: string | null;
    nombre: string;
    /**
     * Recargo por unidad. La verificación del cliente solo muestra las opciones
     * que lo tienen, entre paréntesis: ya va dentro del precio del plato.
     */
    precio_extra?: number;
}
export interface ThermalComandaItem {
    nombre?: string;
    producto?: string;
    cantidad?: number;
    /** Nota escrita a mano para el plato (sin cebolla, bien caliente…). */
    comentario?: string;
    /** Opciones elegidas, en el orden del selector. Se imprimen antes de la nota. */
    modificadores?: ThermalOpcionItem[];
}
export interface ThermalComandaSeccion {
    area?: string;
    items?: ThermalComandaItem[];
}
export interface ThermalComandaPayload {
    comanda?: number | string;
    mesa?: number | string;
    mesa_nombre?: string;
    mesero?: string;
    cliente_nombre?: string;
    localizador?: string;
    area?: string;
    items?: ThermalComandaItem[];
    /**
     * Comanda unificada: ítems agrupados por área en un solo ticket. Cuando viene
     * presente, el renderer imprime un encabezado por sección y omite el área única
     * del título. Si está ausente, se usa `items` (comportamiento por área).
     */
    secciones?: ThermalComandaSeccion[];
    hora?: string;
    comensales?: number;
    tipo_comanda?: string;
    motivo?: string;
}
export interface PagoEventoItem {
    metodo: string;
    metodo_pago?: string;
    monto: number;
    propina: number;
}
export interface ItemEvento {
    nombre?: string;
    plato?: string;
    cantidad: number;
    precio_unitario: number;
    descuento_porcentaje?: number;
    descuento_monto?: number;
    es_cortesia?: boolean;
    /** Nota del mesero para la cocina: la cuenta del cliente no la imprime. */
    comentario?: string;
    motivo_descuento?: string;
    /**
     * Código del ítem EXACTAMENTE como viajó en el documento electrónico
     * (art. 11 num. 8: «códigos inequívocos»). La tirilla fiscal lo imprime.
     */
    codigo?: string;
    /** Unidad de medida corta, ej. "UND" (art. 11 num. 8) */
    unidad?: string;
    /**
     * Letra de la fila de `fe.impuestos` que le corresponde al ítem. Solo se
     * imprime cuando el documento trae el desglose por tarifa (v4.17.0+).
     */
    letra_impuesto?: string;
}
export interface FacturaCerradaPayload {
    id?: string;
    factura_id?: string;
    mesa_id?: string;
    numero_factura?: string;
    tenant_nombre?: string;
    nit?: string;
    telefono?: string;
    direccion?: string;
    mesa_numero?: number;
    mesa_nombre?: string;
    localizador?: string;
    mesero?: string;
    cliente?: string;
    /** Documento del cliente (cédula/NIT) — trazabilidad en papel */
    cliente_documento?: string;
    /** Código DIAN del tipo de documento ('13' CC · '31' NIT · '22' CE · '41' pasaporte) */
    cliente_tipo_documento?: string;
    cliente_telefono?: string;
    cliente_direccion?: string;
    cliente_barrio?: string;
    items?: ItemEvento[];
    subtotal?: number;
    bruto?: number;
    descuento_items?: number;
    monto_servicio?: number;
    monto_iva?: number;
    descuento_monto?: number;
    motivo_descuento?: string;
    motivo_descuento_mesa?: string;
    justificacion_descuento?: string;
    descuento_motivo?: string;
    propina?: number;
    total?: number;
    metodo_pago?: string;
    pagos?: PagoEventoItem[];
    recaudo_domicilio_monto?: number;
    total_cliente?: number;
    /**
     * Efectivo que entregó el cliente, tal como lo registró la caja con el apoyo
     * de vueltas. La API solo lo envía cuando alcanza para lo que el pedido cobra
     * en efectivo; sin él, la tirilla no imprime el bloque de cambio.
     */
    efectivo_recibido?: number;
    /** Cambio que se le devuelve al cliente: efectivo_recibido − efectivo a cobrar */
    cambio?: number;
    entrega?: {
        nombre?: string;
        telefono?: string;
        barrio?: string;
        direccion?: string;
    };
    /**
     * Datos fiscales del documento electrónico DIAN. Solo presente cuando el
     * pedido ya tiene un documento ACEPTADO: convierte la tirilla de "control
     * interno" en la representación gráfica fiscal (número DIAN, CUFE/CUDE, QR).
     */
    fe?: FacturaElectronicaTicket;
    /**
     * Cartera: la parte del pedido que quedó a crédito. Solo viene cuando el
     * restaurante tiene la cartera encendida y el pedido abrió una cuenta.
     */
    credito?: CreditoTicket;
    /**
     * Bonos: el QR para reclamar los bonos que ganó el pedido. Solo viene cuando
     * el restaurante entrega bonos y el pedido pasó la compra mínima de alguna
     * ruta. El código del bono NO viaja: el comensal lo ve al escanear.
     */
    bono_qr?: BonoQrTicket;
    [key: string]: unknown;
}
/** Un bono que ganó el pedido, con las condiciones que se imprimen. */
export interface BonoQrItem {
    /** Nombre de la ruta («Ruta Sincelejo») */
    ruta: string;
    /** Porcentaje de descuento */
    porcentaje: number;
    /** Primer día en que se puede usar, YYYY-MM-DD (zona del restaurante) */
    desde: string;
    /** Último día en que se puede usar, YYYY-MM-DD */
    hasta: string;
    /** Tope de la base del descuento en pesos: lo que consumió, con el techo de la ruta */
    tope?: number;
    /** Restaurantes donde se usa (hasta 4 nombres) */
    donde?: string[];
    /** Cuántos restaurantes hay en total cuando no caben los nombres */
    total_restaurantes?: number;
}
/** El QR del pedido: uno solo aunque gane en varias rutas. */
export interface BonoQrTicket {
    /** Lo que lleva el QR: la página pública del bono */
    url: string;
    /** Dirección corta de los términos que se imprime en texto */
    terminos?: string;
    bonos: BonoQrItem[];
}
/** La parte del pedido que el cliente quedó debiendo (cuenta por cobrar). */
export interface CreditoTicket {
    monto: number;
    /** YYYY-MM-DD, en la zona del restaurante */
    vencimiento?: string;
    /** Lo que el cliente debe en total después de esta venta */
    saldo_cliente?: number;
    /** Quién debe, cuando no es el cliente que ya sale en la tirilla */
    cliente?: string;
}
/** Recibo de un abono a la cartera (plata que entró a la caja para pagar deudas). */
export interface ThermalReciboAbonoPayload extends Record<string, unknown> {
    tenant_nombre?: string;
    nit?: string;
    telefono?: string;
    direccion?: string;
    /** Número del recibo, ej. "RC-000123" */
    numero?: string;
    /** Fecha y hora del abono (ISO); sin ella, la hora de impresión */
    fecha?: string;
    cliente?: string;
    cliente_documento?: string;
    cliente_telefono?: string;
    monto?: number;
    /** Clave del método de pago ('efectivo', 'nequi', …) */
    metodo?: string;
    referencia?: string;
    /** A qué pedidos se aplicó el abono */
    aplicaciones?: {
        pedido?: string;
        monto?: number;
    }[];
    /** Lo que el cliente sigue debiendo después del abono */
    saldo_pendiente?: number;
    /** Lo que sobró del abono y queda para compras futuras */
    saldo_a_favor?: number;
    recibido_por?: string;
    /** Copia impresa después: lo dice el encabezado */
    reimpresion?: boolean;
}
/** Una fila del desglose de impuestos de la tirilla fiscal. */
export interface ImpuestoTarifaTicket {
    /** Letra que la une con sus productos: "A", "B"… */
    letra: string;
    /** Texto corto de la fila: "IVA 19%", "INC 8%", "Exento", "Excluido" */
    nombre: string;
    /** Base declarada en esa tarifa (para el excluido, su valor) */
    base: number;
    /** Impuesto. Ausente = excluido: no se declara impuesto, la celda va vacía. */
    monto?: number;
}
export interface FacturaElectronicaTicket {
    /** Ej. "FACTURA ELECTRONICA DE VENTA" / "DOCUMENTO EQUIVALENTE POS" */
    tipo_label: string;
    /** Número completo con prefijo, ej. "SETP992468936" */
    numero: string;
    /** true = CUFE (factura) · false = CUDE (POS/otros) */
    es_cufe?: boolean;
    cufe?: string;
    /** Línea de resolución de numeración autorizada */
    resolucion?: string;
    /** Adquirente identificado, ej. "Carlos Olaya - NIT 1075317251-8" */
    adquirente?: string;
    /**
     * Fecha y hora de EXPEDICIÓN — la validación por la DIAN (art. 11 num. 6 de
     * la Res. 000042/2020). Es distinta de la fecha de generación que ya va
     * arriba en la tirilla (num. 5), aunque suelan coincidir al segundo.
     * Ej. "16/07/2026 11:48".
     */
    fecha_expedicion?: string;
    /** Contenido oficial del QR de la DIAN (qrCodeContent) */
    qr?: string;
    /** URL pública de verificación del documento */
    url?: string;
    /**
     * Identificación del software y del proveedor tecnológico, exigida por el
     * artículo 11 numeral 18 de la Res. 000042 de 2020:
     * «Apellidos y nombre o razón social y NIT, del fabricante del software, el
     * nombre del software y del proveedor tecnológico si lo tuviere.»
     * La arma la API (única fuente de esos datos) y la tirilla solo la imprime.
     * Ej. "Software: Foodly · Fabricante: Foodly NIT 1075317251-8 ·
     *      Proveedor tecnológico: Soluciones Alegra SAS NIT 900000000-0"
     */
    software?: string;
    /**
     * Impuesto discriminado tal como lo declara el documento ante la DIAN.
     * En Colombia el precio de la carta ya lo incluye (Art. 512-9 ET), así que
     * NO se suma al total: se separa. La tirilla es la representación gráfica del
     * documento, y debe mostrar lo MISMO que se le declaró a la DIAN.
     */
    impuesto?: {
        /** Ej. "IMPOCONSUMO" / "IVA" */
        label: string;
        /** Tarifa declarada, ej. 8 */
        tarifa: number;
        /** Base gravable */
        base: number;
        /** Monto del impuesto */
        monto: number;
    };
    /**
     * Desglose por tarifa cuando el documento tiene productos con impuestos
     * distintos (IVA 19 %, IVA 5 %, exentos, excluidos). Con DOS o más filas
     * reemplaza al bloque de `impuesto` por una tabla y cada ítem imprime su
     * letra; con una o ninguna la tirilla sale como siempre. v4.17.0+.
     */
    impuestos?: ImpuestoTarifaTicket[];
    /**
     * Emisor tal como se declaró a la DIAN (art. 11 num. 2 Res. 000165/2023). El
     * nombre del restaurante en Foodly suele ser el comercial; la norma pide la
     * razón social y el NIT, así que con esto la tirilla imprime los dos.
     */
    emisor?: {
        razon_social: string;
        nombre_comercial?: string;
        /** NIT con dígito de verificación, ej. "1104869101-4" */
        nit: string;
    };
    /**
     * Fecha y hora de GENERACIÓN del documento en ISO 8601 (art. 11 num. 5). La
     * tirilla fiscal la imprime en vez de la hora de impresión: en una
     * reimpresión esa hora sería la de hoy, no la del documento.
     */
    fecha_generacion?: string;
    /** Forma de pago declarada (art. 11 num. 10), ej. "CONTADO" */
    forma_pago?: string;
    /**
     * Calidades tributarias del emisor que la norma pide «cuando corresponda»
     * (art. 11 num. 12): gran contribuyente, autorretenedor, agente retenedor de
     * IVA, régimen SIMPLE. Vacío o ausente = no aplica ninguna.
     */
    responsabilidades?: string[];
}
export type ThermalDocumentPayload = Record<string, unknown>;
export interface ThermalInventarioItem {
    nombre?: string;
    producto?: string;
    unidad?: string;
    unidad_medida?: string;
    stock_actual?: number;
    stock?: number;
    existencia?: number;
}
/** Una reserva de la agenda del día, tal como se imprime en la tirilla. */
export interface ThermalReservaItem {
    /** Hora de llegada, 'HH:MM' o 'HH:MM:SS' (24h) — la tirilla la muestra en 12h */
    hora?: string;
    nombre_cliente?: string;
    nombre?: string;
    personas?: number;
    /**
     * Mesa asignada; sale en negrilla. Si falta, la tirilla deja una raya para
     * completarla a mano.
     */
    ubicacion?: string;
    mesa?: string;
    /**
     * Zona solicitada por el cliente; es una preferencia, no una asignación.
     * Solo se imprime mientras la reserva no tiene mesa.
     */
    zona_preferida?: string;
    /** Ocasión especial ya en texto legible ("Cumpleaños", "Aniversario", …) */
    motivo?: string;
    notas?: string;
}
/**
 * Agenda de reservas de UN día: la hoja que el encargado imprime para que el
 * personal organice las mesas. Qué reservas entran y en qué orden lo decide
 * quien arma el payload (la API las envía por hora ascendente y, si el día es
 * hoy, sin las que ya pasaron); el renderer no filtra ni reordena. Quién
 * imprime no viaja ni se imprime.
 */
export interface ThermalReservasDiaPayload extends Record<string, unknown> {
    tenant_nombre?: string;
    nit?: string;
    telefono?: string;
    direccion?: string;
    /** Día de la agenda impresa (YYYY-MM-DD) */
    fecha?: string;
    /** Etiqueta legible del día; si falta, el renderer la arma desde `fecha` */
    fecha_legible?: string;
    reservas?: ThermalReservaItem[];
}
/**
 * Toma de inventario: tirilla para imprimir el stock actual y que el personal
 * anote el conteo físico, antes de registrar la toma en el sistema.
 */
export interface ThermalTomaInventarioPayload extends Record<string, unknown> {
    tenant_nombre?: string;
    nit?: string;
    telefono?: string;
    direccion?: string;
    bodega?: string;
    generado_por?: string;
    /** Conteo ciego: oculta el stock del sistema para no sesgar el conteo. */
    modo_ciego?: boolean;
    items?: ThermalInventarioItem[];
}
