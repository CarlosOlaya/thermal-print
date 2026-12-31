import assert from 'node:assert/strict';
import {
  center,
  isFoodlyFooterLine,
  LOGO_SCALES,
  renderCierreCaja,
  renderComanda,
  renderCompra,
  renderCorreccion,
  renderDatosCliente,
  renderFactura,
  renderFacturasTurno,
  renderGastosTurno,
  renderPrecuenta,
  renderReciboAbono,
  renderReporteVentas,
  renderReservasDia,
  renderRetirosCaja,
  renderStickerEntrega,
  renderStickerPrueba,
  renderTomaInventario,
  renderVentasPLU,
  stickerBitmapDesdeRgba,
  tsplBeep,
  escBeep,
  escBold,
  escCashDrawerPulse,
  escCut,
  escFontSize,
  qrMarker,
  sanitizeText,
  textToEscPosBytes,
} from '../dist/index.mjs';

const now = new Date('2026-05-27T15:30:00Z');
const sinMarcas = text => text.replace(/\x1bE[\x00\x01]|\x1f/g, '');

for (const columns of [30, 32, 42, 48]) {
  for (const estado of ['pendiente', 'pagada', 'anulada', 'reversada']) {
    const texto = renderCompra({
      numero: 'C-0042', empresa_nombre: 'Recicladora', empresa_nit: '900123',
      empresa_telefono: '3001234567', empresa_direccion: 'Calle 20 con carrera 30 local 123',
      proveedor_nombre: 'Reciclador '.repeat(8), proveedor_nit: '1234567890',
      estado, registrado_en: now, registrado_por_nombre: 'José', total: 1500.25,
      lineas: [{ nombre: 'Material '.repeat(10), unidad: 'kg', cantidad: 1.2345, precio_unitario: 1215.27, subtotal: 1500.25 }],
    }, { columns, footer: '' });
    assert.ok(texto.includes('C-0042') && texto.includes('1,2345 kg') && texto.includes('$1.500,25'));
    assert.ok(texto.includes(estado === 'pendiente' ? 'TOTAL POR PAGAR' : estado.toUpperCase()));
    assert.ok(texto.includes('Proveedor:'));
    assert.ok(texto.includes('1234567890') && texto.includes('3001234567'));
    assert.ok(sinMarcas(texto).split('\n').every(l => l.length <= columns));
  }
  const grande = renderCompra({
    numero: 'C-9999', empresa_nombre: 'Recicladora', estado: 'pendiente',
    registrado_en: now, registrado_por_nombre: 'Ana', total: 9999999999999.99,
    lineas: [{nombre: 'Carton', unidad: 'kg', cantidad: 99999999999.9999, precio_unitario: 9999999999999.99, subtotal: 9999999999999.99}],
  }, {columns});
  assert.ok(grande.includes(escBold(true) + 'TOTAL POR PAGAR'));
  assert.ok(sinMarcas(grande).split('\n').every(l => l.length <= columns));
  const bytes = textToEscPosBytes(grande);
  assert.ok(Buffer.from(bytes).includes(Buffer.from([0x1d, 0x76, 0x30])), 'compra usa el pie gráfico de Foodly');
}

// El logo guardado se imprime al doble desde el inicio y deja un avance corto al nombre.
const logo = { widthBytes: 1, height: 2, data: Buffer.from([0x80, 0x1b]).toString('base64') };
const textoConNombre = '\n \r\nMI RESTAURANTE\n';
const sinLogo = textToEscPosBytes(textoConNombre, { cut: true });
assert.deepEqual(sinLogo, textToEscPosBytes('MI RESTAURANTE\n', { cut: true }));
assert.deepEqual(
  textToEscPosBytes('\r\n\t \n   NOMBRE CENTRADO\n', { cut: true }),
  textToEscPosBytes('   NOMBRE CENTRADO\n', { cut: true }),
);
const conLogo = textToEscPosBytes(textoConNombre, { cut: true, logo });
assert.deepEqual(Array.from(conLogo.slice(0, 25)), [
  0x1b, 0x40, 0x1b, 0x61, 1, 0x1d, 0x76, 0x30, 0,
  2, 0, 4, 0, 0xc0, 0, 0xc0, 0, 3, 0xcf, 3, 0xcf,
  0x1b, 0x61, 0, 0x0a,
]);
assert.deepEqual(conLogo.slice(25), textToEscPosBytes(textoConNombre.trimStart(), { cut: true }).slice(2));
assert.deepEqual(textToEscPosBytes(textoConNombre, { cut: true, logo: { ...logo, height: 3 } }), sinLogo);

const logoCompleto = { widthBytes: 18, height: 80, data: Buffer.alloc(18 * 80, 0xff).toString('base64') };
for (const columns of [30, 32, 42, 48]) {
  const receipts = [
    renderFactura({ nombre_negocio: 'BRASA', tenant_nombre: 'BRASA', items: [], total: 1000 }, { columns, now }),
    renderPrecuenta({ tenant_nombre: 'BRASA' }, { columns, now }),
    renderCierreCaja({ tenant_nombre: 'BRASA' }, { columns, now }),
  ];
  for (const escala of LOGO_SCALES) {
    for (const receipt of receipts) {
      const bytes = textToEscPosBytes(receipt, { logo: { ...logoCompleto, escala, columns }, leftMarginDots: 0 });
      const factor = Math.min(escala / 100, columns * 12 / 144);
      const ancho = Math.ceil(18 * factor);
      const alto = Math.round(80 * factor);
      assert.deepEqual(Array.from(bytes.slice(6, 17)), [
        0x1b, 0x61, 1, 0x1d, 0x76, 0x30, 0, ancho, 0, alto & 0xff, alto >> 8,
      ]);
      const inicio = 17 + ancho * alto;
      assert.deepEqual(Array.from(bytes.slice(inicio, inicio + 4)), [0x1b, 0x61, 0, 0x0a]);
      assert.deepEqual(bytes.slice(inicio + 4), textToEscPosBytes(receipt.replace(/^\n+/, '')).slice(2));
    }
  }
  for (const receipt of receipts) {
    assert.ok(receipt.split('\n').some(isFoodlyFooterLine));
    assert.match(receipt, /Desarrollado por foodly\.com\.co/);
    const bytes = Buffer.from(textToEscPosBytes(receipt, { cut: true }));
    const firmaRaster = Buffer.from([0x1b, 0x61, 1, 0x1d, 0x76, 0x30, 0]);
    const inicio = bytes.indexOf(firmaRaster);
    assert.ok(inicio > 0);
    const ancho = bytes.readUInt16LE(inicio + firmaRaster.length);
    const alto = bytes.readUInt16LE(inicio + firmaRaster.length + 2);
    assert.ok(ancho * 8 <= 32 * 12 && ancho * 8 > alto);
    const fin = inicio + firmaRaster.length + 4 + ancho * alto;
    assert.equal(bytes.indexOf(firmaRaster, fin), -1);
    assert.equal(bytes.includes('Desarrollado por'), false);
    assert.deepEqual(bytes.subarray(fin), Buffer.from([0x1b, 0x61, 0, 10, 10, 10, 10, 10, 0x1d, 0x56, 0]));
  }
}
assert.deepEqual(textToEscPosBytes('\x1f  Foodly\n'), textToEscPosBytes('\x1f  Desarrollado por foodly.com.co\n'));
const logoOriginal = textToEscPosBytes(textoConNombre, { logo: { ...logo, escala: 100 } });
assert.deepEqual(Array.from(logoOriginal.slice(8, 15)), [0, 1, 0, 2, 0, 0x80, 0x1b]);
assert.deepEqual(textToEscPosBytes(textoConNombre, { cut: true, logo: { ...logo, escala: 425 } }), conLogo);
const conBordesBlancos = { ...logo, height: 4, data: Buffer.from([0, 0x80, 0x1b, 0]).toString('base64') };
assert.deepEqual(textToEscPosBytes(textoConNombre, { cut: true, logo: conBordesBlancos }), conLogo);

for (const columns of [30, 32, 42, 48]) {
  const datos = {
    tenant_nombre: 'BRASA', telefono: '+57 300 111 2233',
    direccion: 'Carrera 15 # 12-75, entrada por la Avenida Principal',
    mesa_nombre: 'Salon 12', mesero: 'Juan Ramirez', items: [],
    subtotal: 321100, total: 321100, propina_sugerida: 32110,
  };
  for (const render of [renderFactura, renderPrecuenta]) {
    const text = sinMarcas(render(datos, { columns, now }));
    const lines = text.split('\n');
    assert.ok(lines.every(line => line.length <= columns));
    assert.match(text, /Tel: \+57 300 111 2233/);
    assert.match(lines.map(line => line.trim()).join(' '), /Carrera 15 # 12-75, entrada por la Avenida Principal/);
    const hora = lines.find(line => line.includes('Hora:'));
    const mesa = lines.find(line => line.startsWith('Salon 12'));
    const columna = columns <= 32 ? columns - 20 : columns === 42 ? 19 : 25;
    assert.equal(hora?.indexOf('Hora:'), columna);
    assert.equal(mesa?.indexOf('Mesero:'), columna);
    assert.ok(mesa?.endsWith('Mesero: Juan Ramirez'));
    const largos = render({ ...datos, mesero: 'Juan Pablo Ramirez de la Torre', mesa_nombre: 'Salon terraza de las orquideas 12' }, { columns, now })
      .replace(/\x1bE[\x00\x01]|\x1f/g, '').split('\n');
    assert.ok(largos.every(line => line.length <= columns));
    assert.match(largos.map(line => line.trim()).join(' '), /Salon terraza de las orquideas 12 Mesero: Juan Pablo Ramirez de la Torre/);
  }
  const verificacion = renderPrecuenta(datos, { columns, now });
  assert.match(verificacion, /SUBTOTAL: +\$321\.100\n(?:SERVICIO|SERV\.) SUGERIDO \(10%\): +\$32\.110\n\x1bE\x01TOTAL \+ SERVICIO: +\$353\.210\x1bE\x00/);
}

for (const columns of [30, 32, 42, 48]) {
  const cliente = {
    nombre: 'Ana Maria Perez de la Torre',
    telefono: '3104567890',
    direccion: 'Carrera 15 # 12-75 entrada por porteria norte',
    barrio: 'Bosques de San Carlos',
  };
  const domicilio = { tenant_nombre: 'BRASA', mesa_nombre: 'Domicilio 3', cliente };
  const entregas = renderDatosCliente(domicilio, { columns, now });
  assert.ok(renderPrecuenta(domicilio, { columns, now }).endsWith(entregas));
  const pedido = renderFactura({
    ...domicilio,
    cliente: cliente.nombre,
    cliente_telefono: cliente.telefono,
    cliente_direccion: cliente.direccion,
    cliente_barrio: cliente.barrio,
    items: [],
  }, { columns, now });
  const lines = entregas.split(`\n${'-'.repeat(columns)}\n`)[0].split('\n').slice(5).filter(line => line.trim());
  const column = lines[0].indexOf('Tel:');
  assert.ok(column > 0);
  assert.equal(lines.find(line => line.startsWith('Dir:'))?.indexOf('Barrio:'), column);
  assert.ok(lines.every(line => line.length <= columns));
  assert.ok(pedido.includes(lines.join('\n')));
  for (const [start, end, expected] of [
    [0, column, `Cliente: ${cliente.nombre} Dir: ${cliente.direccion}`],
    [column, columns, `Tel: ${cliente.telefono} Barrio: ${cliente.barrio}`],
  ]) {
    assert.equal(lines.map(line => line.slice(start, end).trim()).filter(Boolean).join(' '), expected);
  }
  const sinNombre = renderDatosCliente({ ...domicilio, cliente: { telefono: cliente.telefono, barrio: cliente.barrio } }, { columns, now });
  assert.match(sinNombre, new RegExp(`^ {${column}}Tel: ${cliente.telefono}$`, 'm'));
  assert.match(sinNombre, new RegExp(`^ {${column}}Barrio:`, 'm'));
}

// QR del domiciliario: ruta en Maps y chat del cliente, los dos en la misma fila.
for (const columns of [30, 32, 42, 48]) {
  const base = {
    tenant_nombre: 'BRASA',
    mesa_nombre: 'Domicilio 3',
    cliente: { nombre: 'Ana Pérez', telefono: '310 456 7890', direccion: 'Cra 15 # 12-75', barrio: 'Ñuflo' },
  };
  const urls = (t) => t.split('\x1E').filter((_, i) => i % 2 === 1).map(s => s.slice(1));
  const imagenes = (bytes) => {
    const halladas = [];
    for (let i = 0; i < bytes.length - 8; i++) {
      if (bytes[i] !== 0x1d || bytes[i + 1] !== 0x76 || bytes[i + 2] !== 0x30) continue;
      const ancho = bytes[i + 4] + bytes[i + 5] * 256;
      const alto = bytes[i + 6] + bytes[i + 7] * 256;
      halladas.push({ ancho: ancho * 8, alto });
      i += 7 + ancho * alto;
    }
    return halladas;
  };
  const nativos = (bytes) => Buffer.from(bytes).toString('latin1').split('\x1d(k').length - 1;

  const completa = renderDatosCliente(base, { columns, now });
  assert.deepEqual(urls(completa), [
    'https://www.google.com/maps/dir/?api=1&destination=Cra+15+%23+12-75,+Nuflo',
    'https://wa.me/573104567890?text=Hola%20Ana,%20voy%20en%20camino%20con%20tu%20domicilio%20de%20BRASA',
  ]);
  const bytes = textToEscPosBytes(completa);
  const [fila, firma] = imagenes(bytes);
  assert.ok(fila.ancho <= columns * 12 && fila.alto < columns * 7, 'la fila cabe en el papel');
  assert.deepEqual(firma, { ancho: 312, alto: 30 }, 'la firma de Foodly sigue igual');
  assert.equal(nativos(bytes), 0, 'con los dos no va QR nativo: saldrían uno debajo del otro');
  const salida = Buffer.from(bytes).toString('latin1');
  const mitad = columns / 2;
  assert.ok(salida.includes(`${' '.repeat((mitad - 4) / 2)}RUTA`.padEnd(mitad) + `${' '.repeat((mitad - 8) / 2)}WHATSAPP\n=`));
  assert.ok(!salida.includes('wa.me'), 'la dirección del enlace no se imprime como texto');
  assert.ok(renderPrecuenta(base, { columns, now }).endsWith(completa));
  for (const linea of completa.split('\n')) {
    if (!linea.includes('\x1E') && !isFoodlyFooterLine(linea)) {
      assert.ok(sinMarcas(linea).replace(/\x1C/g, '').length <= columns);
    }
  }

  // Falta un dato: el otro sale solo, nativo y centrado. Sin ninguno, la tirilla de antes.
  const sinTelefono = renderDatosCliente({ ...base, cliente: { ...base.cliente, telefono: '' } }, { columns, now });
  assert.equal(urls(sinTelefono).length, 1);
  assert.match(sinTelefono, /^ +RUTA$/m);
  assert.doesNotMatch(sinTelefono, /WHATSAPP/);
  const sinDireccion = renderDatosCliente({ ...base, cliente: { ...base.cliente, direccion: ' ' } }, { columns, now });
  assert.match(urls(sinDireccion).join(), /^https:\/\/wa\.me\/573104567890/);
  assert.doesNotMatch(sinDireccion, /RUTA/);
  assert.equal(imagenes(textToEscPosBytes(sinDireccion)).length, 1, 'solo la firma');
  const vacia = renderDatosCliente({ ...base, cliente: { nombre: 'Ana' } }, { columns, now });
  assert.ok(!vacia.includes('\x1E'));

  // Domicilio de la carta: un código más, aparte y al final, para avisar que llegó.
  const entrega_url = 'https://carta.foodly.com.co/entrega/XwwfbnsOTDmaUw2KTBsudw';
  const conEntrega = renderDatosCliente({ ...base, entrega_url }, { columns, now });
  assert.deepEqual(urls(conEntrega), [...urls(completa), entrega_url]);
  assert.match(conEntrega, /WHATSAPP *\n-+\n\x1E.+\x1E\n +ENTREGADO *\n *Escanealo al entregar el\s+pedido *\n=+\n/);
  assert.equal(conEntrega.replace(/-+\n\x1E[^\n]+entrega\/[^=]+=/, '='), completa, 'lo demás no cambia');
  assert.equal(
    imagenes(textToEscPosBytes(conEntrega)).length, 2,
    'el de entrega va nativo: solo la fila y la firma son imagen',
  );
  assert.ok(nativos(textToEscPosBytes(conEntrega)) > 0);
  assert.ok(renderPrecuenta({ ...base, entrega_url }, { columns, now }).endsWith(conEntrega));
  for (const linea of conEntrega.split('\n')) {
    if (!linea.includes('\x1E') && !isFoodlyFooterLine(linea)) {
      assert.ok(sinMarcas(linea).replace(/\x1C/g, '').length <= columns);
    }
  }

  // Para llevar o una mesa: no hay recorrido.
  for (const mesa_nombre of ['Llevar 2', 'Terraza 1']) {
    assert.ok(!renderDatosCliente({ ...base, mesa_nombre }, { columns, now }).includes('\x1E'));
  }

  // Solo celulares: un fijo, un número incompleto o mal tecleado no tienen chat.
  for (const telefono of ['6052821234', '2821234', '31045678901', 'no tiene']) {
    assert.doesNotMatch(renderDatosCliente({ ...base, cliente: { ...base.cliente, telefono } }, { columns, now }), /wa\.me/, telefono);
  }
  for (const [telefono, numero] of [['573104567890', '573104567890'], ['+57 310 456 7890', '573104567890'], ['+13055551234', '13055551234'], ['3104567890 / 3001112233', '573104567890']]) {
    assert.ok(renderDatosCliente({ ...base, cliente: { ...base.cliente, telefono } }, { columns, now }).includes(`wa.me/${numero}?`), telefono);
  }

  // La ciudad, si llega, nunca se pierde; una dirección enorme se recorta y sigue en una fila.
  const larga = renderDatosCliente({
    ...base, ciudad: 'Sincelejo', tenant_nombre: 'Restaurante de nombre larguisimo para un mensaje',
    cliente: { ...base.cliente, direccion: 'Carrera 15 # 12-75 '.repeat(10) },
  }, { columns, now });
  assert.ok(urls(larga).every(u => u.length <= 213));
  assert.match(urls(larga)[0], /,\+Sincelejo$/);
  assert.doesNotMatch(urls(larga)[1], /larguisimo/);
  const largaBytes = textToEscPosBytes(larga);
  assert.equal(imagenes(largaBytes).length, columns === 30 ? 1 : 2);
  // Los QR largos se apilan en 30 columnas para conservar módulos legibles.
  assert.equal(nativos(largaBytes), columns === 30 ? 10 : 0);

  // Un valor con caracteres de control no abre otro QR ni manda comandos.
  const maliciosa = renderDatosCliente({ ...base, cliente: { ...base.cliente, direccion: 'Cra 1\x1E\x1C\x1d(k\n# 2' } }, { columns, now });
  assert.equal(urls(maliciosa).length, 2);
  assert.ok(urls(maliciosa)[0].endsWith('Cra+1(k+%23+2,+Nuflo'));
}

const comanda = renderComanda({
  comanda: 12,
  mesa_nombre: 'Terraza 1',
  mesero: 'Niria',
  cliente_nombre: 'Alfredo Payares',
  localizador: 'A12',
  area: 'cocina',
  hora: '10:30 AM',
  items: [
    { nombre: 'Hamburguesa doble', cantidad: 2, comentario: 'Sin cebolla' },
  ],
}, { now, columns: 48 });

assert.match(comanda, /COMANDA #12/);
assert.match(comanda, /TERRAZA 1/);
assert.match(comanda, /Cliente: Alfredo Payares/);
assert.ok(comanda.includes(`${escBold(true)}Cliente: Alfredo Payares${escBold(false)}`));
assert.match(comanda, /Localizador: A12/);
assert.ok(comanda.includes(`${escBold(true)}Localizador: A12${escBold(false)}`));
assert.match(comanda, /HAMBURGUESA DOBLE/);
assert.match(comanda, /Sin cebolla/);

const comandaSinCliente = renderComanda({
  comanda: 13,
  mesa_nombre: 'Llevar 1',
  mesero: 'Niria',
  area: 'cocina',
  items: [{ nombre: 'Ajiaco', cantidad: 1 }],
}, { now, columns: 32 });

assert.doesNotMatch(comandaSinCliente, /Cliente:/);

// Comanda unificada: secciones por área en un solo ticket
const comandaUnificada = renderComanda({
  comanda: 14,
  mesa_nombre: 'Mesa 3',
  mesero: 'Niria',
  secciones: [
    { area: 'cocina', items: [{ nombre: 'Burger', cantidad: 2 }] },
    { area: 'bar', items: [{ nombre: 'Cerveza', cantidad: 3, comentario: 'Bien fria' }] },
  ],
}, { now, columns: 48 });

assert.match(comandaUnificada, /COMANDA #14/);
assert.doesNotMatch(comandaUnificada, /COMANDA #14 \|/); // sin área en el título
assert.match(comandaUnificada, /\* COCINA \*/);
assert.match(comandaUnificada, /\* BAR \*/);
assert.match(comandaUnificada, /BURGER/);
assert.match(comandaUnificada, /CERVEZA/);
assert.match(comandaUnificada, /Bien fria/);

// Sin secciones → fallback a items planos (comportamiento por área)
const comandaFlat = renderComanda({
  comanda: 15, mesa_nombre: 'Mesa 9', mesero: 'Niria', area: 'cocina',
  items: [{ nombre: 'Ajiaco', cantidad: 1 }],
}, { now, columns: 48 });
assert.match(comandaFlat, /COMANDA #15 \| COCINA/);
assert.match(comandaFlat, /CANT  PRODUCTO/);

// Opciones del plato en lista, una línea por grupo; la nota al final con «NOTA:».
const conOpciones = {
  comanda: 16, mesa_nombre: 'Mesa 4', mesero: 'Laura', area: 'cocina',
  items: [
    {
      nombre: 'Baby beef', cantidad: 1, comentario: 'sin sal',
      modificadores: [{ grupo: 'Término', nombre: 'Medio' }, { grupo: 'Acompañante', nombre: 'Papa criolla' }],
    },
    {
      nombre: 'Hamburguesa clásica', cantidad: 2,
      modificadores: [
        { grupo: 'Término', nombre: 'Tres cuartos' },
        { grupo: 'Extras', nombre: 'Tocineta', precio_extra: 3000 },
        { grupo: 'Extras', nombre: 'Queso doble crema de la casa', precio_extra: 2500 },
      ],
    },
    { nombre: 'Papas', cantidad: 1 },
  ],
};
for (const columns of [30, 32, 42, 48]) {
  for (const [comandaFontSize, escSize] of [['normal', 1], ['grande', 2], ['extra_grande', 4]]) {
    const text = renderComanda(conOpciones, { columns, now, comandaFontSize });
    const plain = sinMarcas(text)
      .replaceAll(escFontSize(escSize), '').replaceAll(escFontSize(1), '');
    for (const line of plain.split('\n')) {
      assert.ok(line.length <= columns / (escSize === 4 ? 2 : 1), JSON.stringify(line));
    }
    const joined = plain.replace(/\s/g, '');
    assert.ok(joined.includes('-Termino:Medio'), 'la opción va en lista con su grupo');
    assert.ok(joined.includes('-Acompanante:Papacriolla'));
    assert.ok(joined.includes('-Extras:Tocineta,Quesodoblecremadelacasa'), 'las opciones del mismo grupo van juntas');
    assert.ok(!joined.includes('3.000'), 'la cocina no ve recargos');
    // Orden: el plato, sus opciones y al final la nota
    assert.ok(joined.indexOf('BABYBEEF') < joined.indexOf('-Termino:Medio'));
    assert.ok(joined.indexOf('-Acompanante:Papacriolla') < joined.indexOf('NOTA:sinsal'));
    assert.ok(joined.indexOf('NOTA:sinsal') < joined.indexOf('HAMBURGUESACLASICA'));
    assert.ok(text.includes(`${escBold(true)}NOTA:${escBold(false)} sin`), 'el rótulo de la nota va en negrilla');
  }
}
// Una opción larga se parte con sangría, sin confundirse con la siguiente
const angosta = renderComanda(conOpciones, { columns: 32, now }).split('\n');
const inicio = angosta.findIndex((l) => l.includes('- Extras: Tocineta'));
assert.ok(inicio > 0 && angosta[inicio + 1].startsWith('        '), JSON.stringify(angosta.slice(inicio, inicio + 2)));
// La primera línea de la opción usa todo el ancho: solo lo que sigue entra dos espacios
const justa = renderComanda({ comanda: 20, area: 'cocina', items: [{ nombre: 'Baby beef', cantidad: 1,
  modificadores: [{ grupo: 'Acompañante', nombre: 'Papa cocida' }] }] }, { columns: 32, now }).split('\n');
assert.ok(justa.includes('      - Acompanante: Papa cocida'), JSON.stringify(justa));
// (en la verificación solo sale una opción con recargo: esta llena justo las 32 columnas)
const precuentaJusta = renderPrecuenta({ tenant_nombre: 'Crokanza', mesa_nombre: 'Mesa 4', mesero: 'Laura',
  items: [{ nombre: 'Baby beef', cantidad: 1, precio_unitario: 44000, modificadores: [{ grupo: 'Acompañante', nombre: 'Patacón', precio_extra: 2000 }] }],
  subtotal: 44000, total: 44000 }, { columns: 32, now }).split('\n');
assert.ok(precuentaJusta.includes('   Acompanante: Patacon (+2.000)'), JSON.stringify(precuentaJusta));
// Comanda unificada: las opciones viajan dentro de cada sección
const unificadaConOpciones = renderComanda({
  comanda: 17, mesa_nombre: 'Mesa 4', mesero: 'Laura',
  secciones: [{ area: 'bar', items: [{ nombre: 'Jugo', cantidad: 2, modificadores: [{ grupo: 'Sabor', nombre: 'Maracuyá' }] }] }],
}, { now, columns: 48 });
assert.match(unificadaConOpciones, /\* BAR \*[\s\S]*JUGO[\s\S]*- Sabor: Maracuya/);
// La anulación conserva su motivo como antes, sin «NOTA:»
const anulacionConMotivo = renderComanda({
  comanda: 18, mesa_nombre: 'Mesa 4', mesero: 'Laura', area: 'cocina', tipo_comanda: 'anulacion', motivo: 'Se equivocaron',
  items: [{ nombre: 'Baby beef', cantidad: -1, comentario: 'ANULADO: Se equivocaron' }],
}, { now, columns: 48 });
assert.match(anulacionConMotivo, /> ANULADO: Se equivocaron/);
assert.doesNotMatch(anulacionConMotivo, /NOTA:/);
// Sin opciones ni nota, el plato sale igual que siempre
assert.ok(!renderComanda({ comanda: 19, area: 'cocina', items: [{ nombre: 'Papas', cantidad: 1 }] }, { now, columns: 48 }).includes('NOTA:'));

// Verificación del pedido: bajo el plato solo las opciones que cambian el precio, con su
// recargo entre paréntesis. Las demás opciones y la nota del mesero son para la cocina
// (Carlos, 2026-12-06).
for (const columns of [30, 32, 42, 48]) {
  const verificacion = renderPrecuenta({
    tenant_nombre: 'Crokanza', mesa_nombre: 'Mesa 4', mesero: 'Laura',
    items: [
      {
        nombre: 'Hamburguesa clásica', cantidad: 2, precio_unitario: 26000, comentario: 'sin cebolla',
        modificadores: [
          { grupo: 'Término', nombre: 'Tres cuartos', precio_extra: 0 },
          { grupo: 'Extras', nombre: 'Tocineta', precio_extra: 3000 },
          { grupo: 'Extras', nombre: 'Pepinillos', precio_extra: 0 },
          { grupo: 'Tamaño', nombre: 'Mediana', precio_extra: -2000 },
        ],
      },
      { nombre: 'Limonada', cantidad: 1, precio_unitario: 9000, modificadores: [{ grupo: 'Hielo', nombre: 'Sin hielo' }] },
    ],
    subtotal: 61000, total: 61000, propina_sugerida: 6100,
  }, { columns, now });
  const lineas = verificacion.split('\n');
  for (const line of lineas) assert.ok(sinMarcas(line).length <= columns, JSON.stringify(line));
  const plato = lineas.findIndex((l) => /Hamburguesa/.test(l));
  assert.match(lineas[plato + 1], /^ +Extras: Tocineta \(\+3\.000\)$/, `del grupo solo la que tiene recargo (${columns} col)`);
  assert.match(lineas[plato + 2], /^ +Tamano: Mediana \(-2\.000\)$/, `una rebaja tambien cambia el precio (${columns} col)`);
  assert.match(lineas[plato + 3], /Limonada/, `sin opciones con precio el plato no lleva renglones (${columns} col)`);
  assert.match(lineas[plato + 4], /^-+$/, `la opcion gratis de la limonada no sale (${columns} col)`);
  assert.doesNotMatch(verificacion, /Termino|Tres cuartos|Pepinillos|Hielo|sin cebolla/i);
}

const comandaLarga = {
  comanda: 128,
  area: 'Cocina terraza principal',
  mesa_nombre: 'Terraza mesa junto a la ventana',
  mesero: 'Camila Rodriguez',
  cliente_nombre: 'Laura Patricia Gomez',
  localizador: 'PATIO NORTE',
  hora: '12:45 pm',
  items: [{
    cantidad: 2,
    nombre: 'Hamburguesa doble de la casa con pan artesanal',
    comentario: 'Sin cebolla. Salsa aparte. ' + 'abcdefghijklmnopqrstuvxyz'.repeat(2),
  }],
};
for (const columns of [30, 32, 42, 48]) {
  for (const [comandaFontSize, escSize] of [['normal', 1], ['grande', 2], ['extra_grande', 4]]) {
    for (const pedido of [
      comandaLarga,
      { ...comandaLarga, secciones: [{ area: comandaLarga.area, items: comandaLarga.items }] },
      { ...comandaLarga, tipo_comanda: 'anulacion', motivo: 'Cambio solicitado por el cliente' },
    ]) {
      const text = renderComanda(pedido, { columns, now, comandaFontSize });
      assert.ok(!text.startsWith('\n'));
      assert.ok(text.endsWith('\n\n\n\n'));
      const bytes = Buffer.from(textToEscPosBytes(text, { cut: true })).toString('latin1');
      if (escSize === 1) {
        assert.ok(!bytes.includes('\x1d\x21'));
      } else {
        const sizeCommand = escFontSize(escSize);
        assert.equal(bytes.indexOf(sizeCommand), 2);
        assert.ok(bytes.indexOf(sizeCommand) < bytes.indexOf('COMANDA #128'));
        assert.ok(bytes.indexOf(escFontSize(1)) > bytes.indexOf('Salsa'));
        assert.ok(bytes.indexOf(escCut()) > bytes.indexOf(escFontSize(1)));
        assert.equal(bytes.split('\x1d\x21').length, 3);
      }
      const plain = sinMarcas(text)
        .replaceAll(escFontSize(escSize), '').replaceAll(escFontSize(1), '');
      for (const line of plain.split('\n')) {
        assert.ok(line.length <= columns / (escSize === 4 ? 2 : 1), JSON.stringify(line));
      }
      const joined = plain.replace(/\s/g, '');
      for (const field of [
        comandaLarga.area.toUpperCase(), comandaLarga.mesa_nombre.toUpperCase(),
        'Mesero: ' + comandaLarga.mesero, 'Cliente: ' + comandaLarga.cliente_nombre,
        comandaLarga.localizador, comandaLarga.hora, comandaLarga.items[0].nombre.toUpperCase(),
        comandaLarga.items[0].comentario,
      ]) assert.ok(joined.includes(field.replace(/\s/g, '')), field);
      if (pedido.tipo_comanda === 'anulacion') assert.ok(joined.includes('NOPREPARAR'));
    }
  }
}

const factura = renderFactura({
  tenant_nombre: 'Crokanza',
  nit: '64676604-3',
  numero_factura: 'PED-00012',
  mesa_nombre: 'Mesa 4',
  mesero: 'Niria',
  items: [
    { plato: 'Combo doble', cantidad: 1, precio_unitario: 25000, comentario: 'Sin cebolla' },
    { plato: 'Gaseosa', cantidad: 1, precio_unitario: 5000, descuento_monto: 1000, motivo_descuento: 'Promo' },
    { plato: 'Postre', cantidad: 1, precio_unitario: 6000, es_cortesia: true, comentario: 'Cumpleanos' },
  ],
  subtotal: 29000,
  descuento_monto: 2000,
  motivo_descuento_mesa: 'Cliente frecuente',
  propina: 3000,
  total: 32000,
  metodo_pago: 'nequi',
  pagos: [{ metodo: 'nequi', monto: 29000, propina: 3000 }],
  recaudo_domicilio_monto: 4000,
  total_cliente: 36000,
}, { now, columns: 48 });

assert.match(factura, /CROKANZA/);
assert.match(factura, /DESC. MESA/);
assert.match(factura, /Cliente frecuente/);
assert.match(factura, /\*\* CORTESIA \*\*/);
assert.doesNotMatch(factura, /Cumpleanos/, 'la nota del mesero no hace de motivo de la cortesia');
assert.match(factura, /Promo/);
assert.doesNotMatch(factura, /Sin cebolla/);
assert.match(factura, /DOMICILIO/);
assert.match(factura, /Nequi/);
assert.doesNotMatch(factura, /DATOS DE ENTREGA/);

const bytes = textToEscPosBytes(factura);
assert.ok(bytes instanceof Uint8Array);
assert.equal(bytes[0], 0x1b);
assert.equal(bytes[1], 0x40);
assert.deepEqual(Array.from(textToEscPosBytes(escBold(true)).slice(2)), [0x1b, 0x45, 0x01]);
assert.deepEqual(Array.from(textToEscPosBytes(escBold(false)).slice(2)), [0x1b, 0x45, 0x00]);
assert.deepEqual(Array.from(textToEscPosBytes('X', { openCashDrawer: true }).slice(2, 7)), Array.from(escCashDrawerPulse()).map(char => char.charCodeAt(0)));
assert.deepEqual(Array.from(textToEscPosBytes('X', { cut: true }).slice(-3)), Array.from(escCut()).map(char => char.charCodeAt(0)));
assert.deepEqual(Array.from(textToEscPosBytes('X', { beepAfterPrint: true }).slice(-4)), Array.from(escBeep()).map(char => char.charCodeAt(0)));
assert.notDeepEqual(Array.from(textToEscPosBytes('X').slice(2, 7)), Array.from(escCashDrawerPulse()).map(char => char.charCodeAt(0)));

// Un valor con ESC/GS no llega a la impresora como comando: "\x1Bp0dd" en una
// nota abría el cajón monedero y "\x1DV" cortaba el papel. Los comandos de los
// renderers (negrilla) siguen intactos.
assert.equal(sanitizeText('a\r\nb\rc\td\x1Be\x1Df\x00g\x7Fh'), 'a\nb\nc defgh');
assert.equal(sanitizeText('Ñandú con piña'), 'Nandu con pina');
const comandaSucia = renderComanda({
  comanda: 7,
  mesa_nombre: 'Mesa\x1B@ 4',
  mesero: 'Ana\x1DV\x00',
  cliente_nombre: 'Luis\x1Bp0dd',
  localizador: '\x1Bp0dd12',
  comensales: '2\x1Bp0dd',
  area: 'cocina\x1DV\x01',
  items: [{ nombre: 'Arepa\x1Bp0dd', cantidad: '1\x1Bp0dd', comentario: 'sin sal\x1DV\x00\x1Bp1dd' }],
}, { now, columns: 48 });
assert.ok(!/[\x1B\x1D][p@V]/.test(comandaSucia), 'ningun valor trae ESC p, ESC @ ni GS V');
assert.ok(comandaSucia.includes(`${escBold(true)}Cliente: Luisp0dd${escBold(false)}`), 'la negrilla del renderer sigue');
assert.ok(comandaSucia.includes(`${escBold(true)}NOTA:${escBold(false)} sin salVp1dd`), 'queda el texto imprimible; se van solo los controles');
const bytesSucios = Array.from(textToEscPosBytes(comandaSucia));
const secuencias = (a, b) => bytesSucios.filter((byte, i) => byte === a && bytesSucios[i + 1] === b).length;
assert.equal(secuencias(0x1b, 0x70), 0, 'sin pulso del cajon');
assert.equal(secuencias(0x1d, 0x56), 0, 'sin corte de papel');
assert.equal(secuencias(0x1b, 0x40), 1, 'un solo reset: el del comienzo');
assert.ok(secuencias(0x1b, 0x45) >= 2, 'la negrilla llega a la impresora');

const precuenta = renderPrecuenta({
  tenant_nombre: 'Crokanza',
  mesa_nombre: 'Mesa 4',
  mesero: 'Niria',
  items: [
    { nombre: 'Combo doble', cantidad: 1, precio_unitario: 25000, comentario: 'Sin cebolla' },
    { nombre: 'Gaseosa', cantidad: 1, precio_unitario: 5000, descuento_monto: 1000, motivo_descuento: 'Promo' },
    { nombre: 'Postre', cantidad: 1, precio_unitario: 6000, es_cortesia: true, comentario: 'Cumpleanos' },
  ],
  subtotal: 25000,
  total: 25000,
  propina_sugerida: 2500,
}, { now, columns: 32 });

assert.match(precuenta, /VERIFICACION DE PEDIDO/);
assert.match(precuenta, /Mesa 4/);
assert.match(precuenta, /SERVICIO SUGERIDO \(10%\):/);
assert.match(precuenta, /\*\* CORTESIA \*\*/);
assert.doesNotMatch(precuenta, /Cumpleanos/, 'la nota del mesero no hace de motivo de la cortesia');
assert.match(precuenta, /Promo/);
assert.doesNotMatch(precuenta, /Sin cebolla/);

const precuentaSinServicioSugerido = renderPrecuenta({
  tenant_nombre: 'Crokanza',
  mesa_nombre: 'Mesa 7',
  mesero: 'Niria',
  items: [
    { nombre: 'Jugo natural', cantidad: 1, precio_unitario: 7600 },
    { nombre: 'Hatsu soda', cantidad: 1, precio_unitario: 6000 },
    { nombre: 'Punta de anca', cantidad: 1, precio_unitario: 46900 },
  ],
  subtotal: 60400,
  total: 60400,
  propina_sugerida: 0,
  porcentaje_propina_sugerida: 0,
}, { now, columns: 32 });

assert.doesNotMatch(precuentaSinServicioSugerido, /SERVICIO SUGERIDO/);
assert.doesNotMatch(precuentaSinServicioSugerido, /TOTAL \+ SERVICIO/);
assert.match(precuentaSinServicioSugerido, /TOTAL A PAGAR:\s+\$60\.400/);

const precuentaDomicilio = renderPrecuenta({
  mesa_nombre: 'Domicilio 1',
  subtotal: 25000,
  total: 25000,
  recaudo_domicilio_monto: 4000,
  cliente: { nombre: 'Alfredo', direccion: 'Calle 1' },
}, { now, columns: 48 });

assert.match(precuentaDomicilio, /\x1D\x56\x00/);
assert.match(precuentaDomicilio, /DATOS PARA ENTREGA/);

// Con los datos en sticker aparte, la verificación del domicilio no los pega al final.
const precuentaSinDatos = renderPrecuenta({
  mesa_nombre: 'Domicilio 1',
  subtotal: 25000,
  total: 25000,
  recaudo_domicilio_monto: 4000,
  cliente: { nombre: 'Alfredo', direccion: 'Calle 1' },
}, { now, columns: 48, datosEntregaAparte: true });
assert.doesNotMatch(precuentaSinDatos, /DATOS PARA ENTREGA/);
assert.doesNotMatch(precuentaSinDatos, /\x1D\x56\x00/);
assert.match(precuentaSinDatos, /TOTAL A PAGAR/);

const cierre = renderCierreCaja({
  cajero: 'Niria',
  total_ventas: 144000,
  total_propinas: 5500,
  metodos_desglose: [
    { clave: 'efectivo', venta: 29900, servicio: 2100 },
    { clave: 'nequi', venta: 30000, servicio: 3000 },
    { clave: 'daviplata', venta: 4000, servicio: 400 },
  ],
  efectivo_inicial: 0,
  efectivo_esperado: 24000,
  efectivo_contado: 24000,
  diferencia: 0,
  domicilios: {
    total_recaudado: 7000,
    recaudado_efectivo: 7000,
    total_liquidado: 7000,
    liquidado_efectivo: 7000,
    pendiente: 0,
    num_pedidos: 1,
  },
}, { now, columns: 48 });

assert.match(cierre, /Nequi/);
assert.match(cierre, /Daviplata/);
assert.match(cierre, /DOMICILIOS/);
assert.match(cierre, /Liq. domicilio/);
// «Servicio», nunca «Propinas» (Carlos, 2026-12-06): hay restaurantes que cobran ahi el domicilio.
assert.match(sinMarcas(cierre).split('RESUMEN EFECTIVO')[1], /^\+ Servicio: +\$2\.100$/m, 'el servicio en efectivo del cierre');
assert.doesNotMatch(cierre, /propina/i);

for (const columns of [30, 32, 42, 48]) {
  for (const titulo of ['Resumen de jornada','Pedidos de la jornada','Ventas por producto','Egresos de la jornada']) {
    const datos = { tenant_nombre: 'Don Parrilla', jornada: { titulo, autor: 'Ana', confirmado: '31/05/2026 02:35',
      fecha: '2026-05-30', filas: [{ etiqueta: '7 x Bandeja con acompañamiento de la casa', monto: 175000 }] } };
    const ticket = sinMarcas(renderReporteVentas(datos, { columns }));
    assert.ok(ticket.includes(titulo));
    assert.ok(ticket.includes('2026-05-30'));
    assert.ok(ticket.includes('$175.000'));
    assert.ok(ticket.split('\n').every(line => line.length <= columns));
  }
}

// Reporte de ventas: el servicio sale en una sola cifra, lo del cajero (propina) mas el porcentual viejo (monto_servicio).
for (const columns of [30, 32, 42, 48]) {
  const reporte = sinMarcas(renderReporteVentas({
    desde: '2026-12-01',
    hasta: '2026-12-06',
    resumen: { total_facturas: 3, venta_bruta: 90000, venta_neta: 90000, total_propinas: 5000, total_servicio: 3000, ticket_promedio: 30000, total_comensales: 6 },
    metodos: [{ metodo: 'efectivo', total: 98000 }],
  }, { now, columns }));
  assert.match(reporte, /^  Servicio: +\$8\.000$/m, `servicio en una sola cifra (${columns} col)`);
  assert.doesNotMatch(reporte, /propina/i, `sin la palabra propina (${columns} col)`);
  for (const linea of reporte.split('\n')) assert.ok(linea.length <= columns, `reporte: linea de ${linea.length} > ${columns} col: "${linea}"`);
}
assert.doesNotMatch(
  renderReporteVentas({ resumen: { total_facturas: 1, venta_bruta: 10000, venta_neta: 10000, total_propinas: 0, total_servicio: 0 } }, { now, columns: 48 }),
  /Servicio:/,
  'sin servicio no sale la fila',
);

const facturasTurno = renderFacturasTurno({
  cajero: 'Niria',
  facturas: [{ numero_factura: 'PED-00001', metodo_pago: 'transferencia', total: 67000 }],
  total_ventas: 67000,
  total_propinas: 0,
}, { now, columns: 48 });

assert.match(facturasTurno, /PEDIDOS DEL TURNO/);
assert.match(facturasTurno, /Transferencia/);

const plu = renderVentasPLU({
  productos: [{ nombre: 'Combo doble', cantidad: 2, valor: 50000 }],
  total_items: 2,
  total_productos: 50000,
}, { now, columns: 32 });

assert.match(plu, /VENTAS POR PRODUCTO/);
assert.match(plu, /Combo doble/);

const correccion = renderCorreccion({
  numero_factura: 'PED-00005',
  motivo: 'Propina asignada al metodo correcto',
  cambios: [{
    campo: 'pagos',
    anterior: [{ metodo_pago: 'efectivo', monto: 30000, propina: 3000 }],
    nuevo: [{ metodo_pago: 'nequi', monto: 30000, propina: 3000 }],
  }],
}, { now, columns: 32 });

assert.match(correccion, /Pagos anteriores/);
assert.match(correccion, /Servicio/);
assert.match(correccion, /Nequi/);

const tomaInventario = renderTomaInventario({
  tenant_nombre: 'Crokanza',
  bodega: 'Principal',
  generado_por: 'Niria',
  items: [
    { nombre: 'Papas francesas', stock_actual: 12.5, unidad: 'kg' },
    { producto: 'Gaseosa personal', existencia: 8, unidad_medida: 'u' },
  ],
}, { now, columns: 48 });

assert.match(tomaInventario, /TOMA DE INVENTARIO/);
assert.match(tomaInventario, /Bodega:\s+Principal/);
assert.match(tomaInventario, /Papas francesas/);
assert.match(tomaInventario, /12.5 kg/);
assert.match(tomaInventario, /Total productos:\s+2/);

const tomaInventarioCiega = renderTomaInventario({
  tenant_nombre: 'Crokanza',
  modo_ciego: true,
  items: [{ nombre: 'Tomate', stock_actual: 3, unidad: 'kg' }],
}, { now, columns: 32 });

assert.match(tomaInventarioCiega, /TOMA DE INVENTARIO/);
// Modo ciego + una sola fila: el producto sale con las columnas SIST/FISICO en blanco.
assert.match(tomaInventarioCiega, /Tomate\s+_{4,}/);
assert.doesNotMatch(tomaInventarioCiega, /3 kg/);

// ── Agenda de reservas del día (hoja para reubicar mesas) ──────────────────
const reservasPayload = {
  tenant_nombre: 'Crokanza',
  fecha: '2026-08-01',
  // La API ya no lo manda; si un API viejo lo enviara, la hoja tampoco lo imprime.
  generado_por: 'niria@crokanza.com',
  reservas: [
    {
      hora: '19:30:00', nombre_cliente: 'Carlos Olaya', personas: 4,
      mesa: 'Terraza 2', zona_preferida: 'Salon principal',
      motivo: 'Cumpleaños',
      notas: 'Traer la torta cuando terminen el plato fuerte, por favor',
    },
    {
      hora: '08:00', nombre_cliente: 'Ana Maria Restrepo Villegas', personas: 2,
      zona_preferida: 'Terraza junto a la ventana principal',
    },
  ],
};

for (const w of [30, 32, 42, 48]) {
  const agenda = renderReservasDia(reservasPayload, { now, columns: w });
  const lineas = agenda.split('\n');

  assert.match(agenda, /RESERVAS DEL DIA/);
  assert.match(agenda, /Sabado 1 de agosto/);
  assert.match(agenda, /CARLOS OLAYA/);
  assert.match(agenda, / 7:30 PM/, `hora vespertina en 12h (${w} col)`);
  assert.match(agenda, / 8:00 AM/, `hora matutina en 12h (${w} col)`);
  assert.match(agenda, /4 pers/);
  // Quién imprime no sale en la hoja (Carlos, 2026-11-28).
  assert.doesNotMatch(agenda, /Genera:|niria@crokanza\.com/, `sin quien imprime (${w} col)`);
  // Con mesa: la mesa va en negrilla y la zona preferida ya no sale.
  assert.ok(
    lineas.includes(`${escBold(true)}  Mesa asignada: Terraza 2${escBold(false)}`),
    `mesa asignada en negrilla (${w} col)`,
  );
  assert.doesNotMatch(agenda, /Salon principal/, `sin zona cuando hay mesa (${w} col)`);
  assert.match(agenda, /Motivo: Cumpleanos/);
  assert.match(agenda, /Traer la torta/);
  // Sin mesa: la zona preferida orienta y la mesa es una raya en blanco, sin negrilla.
  assert.match(agenda, /Zona preferida: Terraza\s+junto\s+a\s+la\s+ventana\s+principal/);
  assert.match(agenda, /Mesa asignada:\s+_{10,}/, `raya de mesa ausente (${w} col)`);
  const iRaya = lineas.findIndex((l) => l === '  Mesa asignada:');
  assert.ok(iRaya > lineas.findIndex((l) => l.includes('Zona preferida:')), `la zona va antes de la raya (${w} col)`);
  assert.ok(/^ {4}_{10,}$/.test(lineas[iRaya + 1]), `la raya sale sin negrilla (${w} col)`);
  assert.match(agenda, /Total reservas:\s+2/);
  assert.match(agenda, /Total personas:\s+6/);

  // El cuerpo de la agenda no se sale del papel: si se saliera, la impresora
  // partiría las líneas a su antojo y el bloque de cada reserva dejaría de leerse.
  const cuerpoDesde = lineas.findIndex((l) => l.startsWith('Impreso:'));
  const cuerpoHasta = lineas.findIndex((l) => l.startsWith('Total personas:'));
  for (const linea of lineas.slice(cuerpoDesde, cuerpoHasta + 1)) {
    const limpia = linea.split(escBold(true)).join('').split(escBold(false)).join('');
    assert.ok(limpia.length <= w, `linea de ${limpia.length} > ${w} col: "${limpia}"`);
  }

  // Las notas largas se envuelven por palabras: el texto debe quedar completo.
  const desde = lineas.findIndex((l) => l.includes('Notas:'));
  const hasta = lineas.findIndex((l, i) => i > desde && l.startsWith('-'));
  const notas = lineas.slice(desde, hasta).join(' ').replace(/\s+/g, ' ').trim();
  assert.equal(notas, `Notas: ${reservasPayload.reservas[0].notas}`, `notas partidas en ${w} col`);
}

// Una mesa de nombre largo se envuelve y cada línea abre y cierra su negrilla.
const agendaMesaLarga = renderReservasDia({
  tenant_nombre: 'Crokanza',
  fecha: '2026-08-01',
  reservas: [{ hora: '20:00', nombre_cliente: 'Luis', personas: 2, mesa: 'Terraza cubierta del segundo piso 14' }],
}, { now, columns: 32 }).split('\n');
const lineasMesaLarga = agendaMesaLarga.filter((l) => /Mesa asignada:|segundo piso|piso 14/.test(l));
assert.ok(lineasMesaLarga.length > 1, 'la mesa larga se envuelve en 32 col');
for (const l of lineasMesaLarga) {
  assert.ok(l.startsWith(escBold(true)) && l.endsWith(escBold(false)), `negrilla cerrada en "${l}"`);
}

const agendaVacia = renderReservasDia({ tenant_nombre: 'Crokanza', fecha: '2026-08-01' }, { now, columns: 32 });
assert.match(agendaVacia, /Sin reservas para este dia/);
assert.doesNotMatch(agendaVacia, /Total reservas:/);

console.log('OK — agenda de reservas (32/48 col, mesa en negrilla, zona solo sin mesa, sin quien imprime)');

// ── Tirilla fiscal (documento electrónico DIAN): número, CUFE/CUDE y QR nativo ──
const feTicket = {
  tipo_label: 'DOCUMENTO EQUIVALENTE POS',
  numero: 'EPOS855848',
  es_cufe: false,
  cufe: '7b7f54d01d1dda9fef5f783f114cd2745c3e451844df2d37ed701eed3640a0457c9afeda2c609863a1cb2f2f3e0a2fc1',
  resolucion: 'Res 18760000001',
  adquirente: 'Carlos Olaya - NIT 1075317251-8',
  fecha_expedicion: '16/07/2026 11:48',
  qr: 'NumFac: EPOS855848\nQRCode: https://catalogo-vpfe-hab.dian.gov.co/document/searchqr?documentkey=abc',
  url: 'https://catalogo-vpfe-hab.dian.gov.co/document/searchqr?documentkey=abc',
};
for (const w of [30, 32, 42, 48]) {
  const fiscal = renderFactura({
    tenant_nombre: 'Restaurante Prueba', nit: '900559088-2', numero_factura: 'PED-00064',
    items: [{ cantidad: 1, nombre: 'Alitas', precio_unitario: 27900 }],
    subtotal: 27900, total: 27900, metodo_pago: 'efectivo', fe: feTicket,
  }, { now, columns: w });
  assert.match(fiscal, /DOCUMENTO EQUIVALENTE POS/);
  assert.doesNotMatch(
    fiscal,
    /^ *PED-00064 *$/m,
    `referencia interna PED impresa en tirilla fiscal (${w} col)`,
  );
  assert.match(
    fiscal,
    /^ *EPOS855848 *$/m,
    `numero DIAN ausente en tirilla fiscal (${w} col)`,
  );
  assert.match(fiscal, /CUDE:/);
  assert.match(fiscal.replace(/\s+/g, ' '), /Carlos Olaya - NIT 1075317251-8/);
  assert.match(fiscal, /Expedicion: 16\/07\/2026 11:48/);
  // El CUFE de 96 chars quedó ENVUELTO en fragmentos que caben en el ancho
  const fragmentosCufe = fiscal.split('\n').filter(l => /^[0-9a-f]{8,}$/.test(l.trim()));
  assert.ok(fragmentosCufe.length >= 2, `CUFE no se envolvió en ${w} col`);
  for (const frag of fragmentosCufe) assert.ok(frag.trim().length <= w, `fragmento CUFE excede ${w}`);
  // El QR NATIVO aparece como comando GS ( k en los bytes
  const bytes = textToEscPosBytes(fiscal, { cut: true });
  let hasQr = false;
  for (let i = 0; i < bytes.length - 2; i++) {
    if (bytes[i] === 0x1d && bytes[i + 1] === 0x28 && bytes[i + 2] === 0x6b) { hasQr = true; break; }
  }
  assert.ok(hasQr, `QR nativo ausente en ${w} col`);
}

// ── Desglose por tarifa (productos con impuestos distintos) ───────────────
// Con DOS o más filas en `fe.impuestos` la tirilla cambia el bloque «BASE
// GRAVABLE / IVA 19%» por una tabla y cada producto lleva la letra de su fila.
// Con una o ninguna, sale EXACTAMENTE como siempre.
{
  const itemsMixtos = [
    { cantidad: 1, nombre: 'Shampoo 400 ml', precio_unitario: 23700, codigo: '5f3a91c2', unidad: 'UND', letra_impuesto: 'A' },
    { cantidad: 1, nombre: 'Producto al 5 %', precio_unitario: 10700, codigo: '8b21d0aa', unidad: 'UND', letra_impuesto: 'B' },
    { cantidad: 2, nombre: 'Producto exento', precio_unitario: 8300, codigo: 'c07e44f1', unidad: 'UND', letra_impuesto: 'C' },
    { cantidad: 1, nombre: 'Ibuprofeno 400 mg x 10', precio_unitario: 6200, codigo: '19de7b30', unidad: 'UND', letra_impuesto: 'D' },
  ];
  const impuestos = [
    { letra: 'A', nombre: 'IVA 19%', base: 19915.97, monto: 3784.03 },
    { letra: 'B', nombre: 'IVA 5%', base: 10190.48, monto: 509.52 },
    { letra: 'C', nombre: 'Exento', base: 16600, monto: 0 },
    { letra: 'D', nombre: 'Excluido', base: 6200 },
  ];
  const venta = { tenant_nombre: 'Drogueria Prueba', numero_factura: 'PED-00128', items: itemsMixtos, subtotal: 57200, total: 57200, metodo_pago: 'efectivo' };
  const esperado = {
    32: [
      ' 1 1x Shampoo 400 ml   A $23.700',
      ' 4 1x Ibuprofeno 400 mg D $6.200',
      'SUBTOTAL:                $57.200',
      'IMPUESTOS        BASE      VALOR',
      'A IVA 19%   19.915,97   3.784,03',
      'B IVA 5%    10.190,48     509,52',
      'C Exento    16.600,00       0,00',
      'D Excluido   6.200,00',
      'TOTAL IMPUESTOS:       $4.293,55',
    ],
    48: [
      ' 1    1 Shampoo 400 ml       A   23.700   23.700',
      ' 4    1 Ibuprofeno 400 mg x  D    6.200    6.200',
      'SUBTOTAL:                                $57.200',
      'IMPUESTOS                   BASE           VALOR',
      'A IVA 19%              19.915,97        3.784,03',
      'D Excluido              6.200,00',
      'TOTAL IMPUESTOS:                       $4.293,55',
    ],
  };
  const sinControl = (texto) => texto.replace(/\x1b./g, '').replace(/[\x00-\x09\x0b-\x1f]/g, '');
  for (const w of [30, 32, 42, 48]) {
    const mixta = renderFactura({ ...venta, fe: { ...feTicket, impuestos } }, { now, columns: w });
    const filas = mixta.split('\n');
    for (const fila of esperado[w] ?? []) {
      assert.ok(filas.includes(fila), `falta la fila del desglose (${w} col): «${fila}»`);
    }
    // La tabla va pegada: subtotal, tabla, total de impuestos y total del pedido, sin rayas ni blancos.
    const desde = filas.findIndex(f => f.startsWith('SUBTOTAL'));
    assert.ok(desde >= 0);
    assert.match(filas[desde + 1], /^IMPUESTOS/, `la tabla no sigue al subtotal (${w} col)`);
    assert.match(filas[desde + 6], /^TOTAL IMPUESTOS:/, `el total de impuestos no cierra la tabla (${w} col)`);
    assert.match(filas[desde + 7], /TOTAL PEDIDO:/, `el total del pedido no sigue a la tabla (${w} col)`);
    assert.doesNotMatch(mixta, /BASE GRAVABLE/, `el bloque de una sola tarifa convive con la tabla (${w} col)`);
    // Ninguna fila del detalle ni de la tabla se pasa del ancho del papel.
    for (const fila of filas.slice(0, desde + 8)) {
      assert.ok(sinControl(fila).length <= w, `fila más ancha que el papel (${w} col): «${fila}»`);
    }
    // El total que paga el cliente no cambia: el impuesto se separa, no se suma.
    assert.match(mixta, /TOTAL PEDIDO: +\$ 57\.200/);

    // Un solo impuesto (o ninguno): la tirilla es la de siempre, letra por letra,
    // aunque los ítems traigan su letra.
    const unaTarifa = { label: 'IVA', tarifa: 19, base: 48067.23, monto: 9132.77 };
    const deSiempre = renderFactura({ ...venta, items: itemsMixtos.map(({ letra_impuesto, ...i }) => i), fe: { ...feTicket, impuesto: unaTarifa } }, { now, columns: w });
    const conUnaFila = renderFactura({ ...venta, fe: { ...feTicket, impuesto: unaTarifa, impuestos: [impuestos[0]] } }, { now, columns: w });
    assert.equal(conUnaFila, deSiempre, `una sola fila de impuestos cambió la tirilla de siempre (${w} col)`);
    assert.match(deSiempre, /BASE GRAVABLE:/);
    assert.doesNotMatch(deSiempre, /^IMPUESTOS/m);
  }

  // Bases que no caben con centavos en 58 mm: se imprimen en pesos, sin pasarse.
  const grande = renderFactura({
    ...venta,
    fe: { ...feTicket, impuestos: [
      { letra: 'A', nombre: 'IVA 19%', base: 12345678.9, monto: 2345678.99 },
      { letra: 'B', nombre: 'Excluido', base: 500000 },
    ] },
  }, { now, columns: 32 });
  const filaGrande = grande.split('\n').find(f => f.startsWith('A IVA 19%'));
  assert.ok(filaGrande && filaGrande.length <= 32, `la fila con valores grandes se pasa del papel: «${filaGrande}»`);
  assert.match(filaGrande, /12\.345\.679/);
}

// ── Impuesto discriminado (INC/IVA) ────────────────────────────────────────
// El precio de carta YA lo incluye (Art. 512-9 ET): la tirilla lo SEPARA, no
// lo suma. El total tiene que quedar igualito al que pagó el comensal.
for (const w of [30, 32, 42, 48]) {
  const conInc = renderFactura({
    tenant_nombre: 'Restaurante Prueba', numero_factura: 'PED-00065',
    items: [{ cantidad: 1, nombre: 'Alitas', precio_unitario: 27900 }],
    subtotal: 27900, total: 27900, metodo_pago: 'efectivo',
    fe: { ...feTicket, impuesto: { label: 'IMPOCONSUMO', tarifa: 8, base: 25833.33, monto: 2066.67 } },
  }, { now, columns: w });
  assert.match(conInc, /BASE GRAVABLE:/, `base ausente en ${w} col`);
  assert.match(conInc, /IMPOCONSUMO 8%:/, `INC ausente en ${w} col`);
  // Lo único que no puede moverse: el total sigue siendo el del POS
  assert.match(conInc, /TOTAL PEDIDO:\s+\$ ?27\.900/, `total alterado en ${w} col`);
}

// IVA 19% usa la misma ruta, solo cambia la etiqueta
const conIva = renderFactura({
  tenant_nombre: 'Restaurante Prueba', numero_factura: 'PED-00066',
  items: [{ cantidad: 1, nombre: 'Alitas', precio_unitario: 27900 }],
  subtotal: 27900, total: 27900, metodo_pago: 'efectivo',
  fe: { ...feTicket, impuesto: { label: 'IVA', tarifa: 19, base: 23445.38, monto: 4454.62 } },
}, { now, columns: 48 });
assert.match(conIva, /IVA 19%:/);
assert.doesNotMatch(conIva, /IMPOCONSUMO/);

// ── Documento del cliente (trazabilidad, con o sin FE) ─────────────────────
const conDocumento = renderFactura({
  tenant_nombre: 'Restaurante Prueba', numero_factura: 'PED-00068',
  cliente: 'Empresa ACME SAS', cliente_documento: '900123456', cliente_tipo_documento: '31',
  items: [{ cantidad: 1, nombre: 'Alitas', precio_unitario: 27900 }],
  subtotal: 27900, total: 27900, metodo_pago: 'efectivo',
}, { now, columns: 32 });
assert.match(conDocumento, /Cliente: Empresa ACME SAS/);
assert.match(conDocumento, /NIT: 900123456/);

const conCedula = renderFactura({
  tenant_nombre: 'Restaurante Prueba', numero_factura: 'PED-00069',
  cliente: 'Ana Perez', cliente_documento: '1020304050', cliente_tipo_documento: '13',
  items: [], subtotal: 0, total: 0, metodo_pago: 'efectivo',
}, { now, columns: 32 });
assert.match(conCedula, /CC: 1020304050/);

// Con FE no se duplica el mismo cliente ni el pie de marca cuando el bloque
// fiscal ya contiene adquirente e identificacion legal del software.
const fiscalSinDuplicados = renderFactura({
  tenant_nombre: 'Restaurante Prueba', numero_factura: 'PED-00071',
  cliente: 'Carlos Olaya', cliente_documento: '1075317251-8', cliente_tipo_documento: '13',
  items: [], subtotal: 0, total: 0, metodo_pago: 'efectivo',
  fe: {
    ...feTicket,
    software: 'Software: Foodly - Fabricante: Foodly NIT 1075317251-8',
  },
}, { now, columns: 32 });
assert.doesNotMatch(fiscalSinDuplicados, /Cliente: Carlos Olaya/);
assert.doesNotMatch(fiscalSinDuplicados, /CC: 1075317251-8/);
assert.ok(!fiscalSinDuplicados.split('\n').some(isFoodlyFooterLine));

// El cliente operativo se conserva cuando no coincide con el adquirente DIAN.
const fiscalClienteDiferente = renderFactura({
  tenant_nombre: 'Restaurante Prueba', numero_factura: 'PED-00072',
  cliente: 'Ana Perez', cliente_documento: '1020304050', cliente_tipo_documento: '13',
  items: [], subtotal: 0, total: 0, metodo_pago: 'efectivo',
  fe: {
    ...feTicket,
    software: 'Software: Foodly - Fabricante: Foodly NIT 1075317251-8',
  },
}, { now, columns: 48 });
assert.match(fiscalClienteDiferente, /Cliente: Ana Perez/);
assert.match(fiscalClienteDiferente, /CC: 1020304050/);

// Sin documento no se inventa la línea
const sinDocumento = renderFactura({
  tenant_nombre: 'Restaurante Prueba', numero_factura: 'PED-00070',
  cliente: 'Pedro', items: [], subtotal: 0, total: 0, metodo_pago: 'efectivo',
}, { now, columns: 32 });
assert.doesNotMatch(sinDocumento, /CC:|NIT:|Doc:/);

// Sin impuesto configurado: la tirilla no inventa líneas
const feSinImpuesto = renderFactura({
  tenant_nombre: 'Restaurante Prueba', numero_factura: 'PED-00067',
  items: [{ cantidad: 1, nombre: 'Alitas', precio_unitario: 27900 }],
  subtotal: 27900, total: 27900, metodo_pago: 'efectivo', fe: feTicket,
}, { now, columns: 48 });
assert.doesNotMatch(feSinImpuesto, /BASE GRAVABLE|IMPOCONSUMO/);

// Sin `fe`: la tirilla sigue siendo de control interno (retrocompatible)
for (const w of [30, 32, 42, 48]) {
  const noFiscal = renderFactura({
    tenant_nombre: 'Restaurante', numero_factura: 'PED-1', items: [], total: 0,
  }, { now, columns: w });
  assert.match(
    noFiscal,
    /^ *PED-1 *$/m,
    `identificador operativo ausente sin FE (${w} col)`,
  );
  assert.match(noFiscal, /SOLO PARA CONTROL INTERNO/);
  assert.ok(noFiscal.split('\n').some(isFoodlyFooterLine));
  assert.doesNotMatch(noFiscal, /CUDE:|CUFE:/);
}

// Pedido del restaurante que partía TOTAL, los separadores y el importe completo.
{
  const pedido = {
    tenant_nombre: 'Restaurante Foodly', numero_factura: 'PED-00012',
    mesa_nombre: 'Autoservicio 1', mesero: 'Nombre de prueba',
    items: [
      { cantidad: 200, nombre: 'Menu de Evento', precio_unitario: 26000 },
      { cantidad: 200, nombre: 'Bebida de Evento', precio_unitario: 2700 },
    ],
    total: 5740000, subtotal: 5740000, metodo_pago: 'credito',
  };
  for (const columns of [30, 42]) {
    for (const render of [renderFactura, renderPrecuenta]) {
      const tirilla = render(pedido, { now, columns });
      const plano = sinMarcas(tirilla);
      assert.ok(plano.split('\n').every(l => l.length <= columns));
      assert.match(plano, columns === 30 ? /^CANT PRODUCTO +TOTAL$/m : /^CANT +PRODUCTO +V\.UNI +TOTAL$/m);
      assert.match(plano, /^200 +Menu de Evento +(?:26\.000 +)?\$?5\.200\.000$/m);
      assert.match(plano, /^200 +Bebida de Evento +(?:2\.700 +)?\$?540\.000$/m);
      assert.match(plano, /^(TOTAL PEDIDO|SUBTOTAL): +\$ ?5\.740\.000$/m);
      assert.ok(plano.split('\n').includes('-'.repeat(columns)));
      if (render === renderFactura && columns === 30) {
        assert.match(plano, /^ *SOLO PARA CONTROL INTERNO$/m);
        assert.match(plano, /^Credito: +\$5\.740\.000$/m);
      }
      assert.match(tirilla, /\n{5}$/);
    }
    const anchoLogo = { widthBytes: 18, height: 1, data: Buffer.alloc(18, 255).toString('base64'), escala: 400, columns };
    const bytes = Buffer.from(textToEscPosBytes('Logo\n', { logo: anchoLogo }));
    const comando = bytes.indexOf(Buffer.from([0x1d, 0x76, 0x30, 0]));
    assert.ok(comando >= 0);
    assert.equal(bytes.readUInt16LE(comando + 4) * 8, columns * 12, `logo ajustado al cabezal de ${columns} columnas`);
  }
  const cierre = sinMarcas(renderCierreCaja({ total_ventas: 5740000, total_ingreso: 5740000 }, { now, columns: 30 }));
  assert.match(cierre, /^TOTAL VENTAS: +\$5\.740\.000$/m);
  assert.match(cierre, /^ *SOLO PARA CONTROL INTERNO$/m);
  assert.ok(cierre.split('\n').every(line => line.length <= 30));
}

// ── Denominación legal larga (art. 19 num. 1 Res. 000165/2023) ─────────────
// Son 86 caracteres: no cabe ni en 80mm. Debe envolverse por PALABRAS y quedar
// reconstruible letra por letra — si la impresora la parte a su antojo, el
// documento queda mal denominado.
const DENOMINACION_POS =
  'DOCUMENTO EQUIVALENTE ELECTRONICO TIQUETE DE MAQUINA REGISTRADORA CON SISTEMA P.O.S.';
for (const w of [30, 32, 42, 48]) {
  const largo = renderFactura({
    tenant_nombre: 'Restaurante Prueba', numero_factura: 'PED-00073',
    items: [], subtotal: 0, total: 0, metodo_pago: 'efectivo',
    fe: { ...feTicket, tipo_label: DENOMINACION_POS },
  }, { now, columns: w });

  const lineas = largo.split('\n').map((l) => l.trim());
  const desde = lineas.findIndex((l) => l.startsWith('DOCUMENTO EQUIVALENTE'));
  const hasta = lineas.findIndex((l) => l.includes('EPOS855848'));
  assert.ok(desde >= 0 && hasta > desde, `denominación ausente en ${w} col`);
  const reconstruida = lineas.slice(desde, hasta).join(' ').replace(/\s+/g, ' ').trim();
  assert.equal(reconstruida, DENOMINACION_POS, `denominación partida en ${w} col`);
  for (const l of lineas.slice(desde, hasta)) {
    assert.ok(l.length <= w, `línea de ${l.length} > ${w} col: "${l}"`);
  }
}

// ── Requisitos mínimos de la tirilla fiscal (art. 35 par. 1 Res. 000165/2023) ──
// Réplica de FELA5 (La Alejandría): el nombre en Foodly es el comercial, la
// razón social es otra, dos líneas con descuento y una cortesía.
const feRequisitos = {
  ...feTicket,
  tipo_label: 'FACTURA ELECTRONICA DE VENTA',
  numero: 'FELA5',
  es_cufe: true,
  software: 'Proveedor tecnologico: Soluciones Alegra S.A.S - Software: Alegra - NIT 900.559.088-2',
  emisor: { razon_social: 'SILGADO VILORIA ELKIN DAVID', nit: '1104869101-4' },
  fecha_generacion: '2026-07-16T16:48:00Z',
  forma_pago: 'CONTADO',
  responsabilidades: ['Régimen simple de tributación - SIMPLE'],
};
const itemsFela5 = [
  { cantidad: 6, nombre: 'Colombia 454 Gramos', precio_unitario: 38500, descuento_porcentaje: 14, descuento_monto: 33000, codigo: '124ef936', unidad: 'UND' },
  { cantidad: 5, nombre: 'Bolsa Para Maquila 500 Gr', precio_unitario: 2000, descuento_porcentaje: 100, descuento_monto: 10000, es_cortesia: true, codigo: '03b9bcc9', unidad: 'UND' },
  { cantidad: 7, nombre: 'Gesha 250 Gramos', precio_unitario: 45000, descuento_porcentaje: 22, descuento_monto: 70000, codigo: '5b35eb70', unidad: 'UND' },
];
const sinNegrilla = (texto) => texto.split(escBold(true)).join('').split(escBold(false)).join('');
for (const w of [30, 32, 42, 48]) {
  const t = renderFactura({
    tenant_nombre: 'Coffee Lab La Alejandría', nit: '1104869101', numero_factura: 'PED-00004',
    items: itemsFela5, subtotal: 443000, total: 443000,
    pagos: [{ metodo: 'efectivo', monto: 443000, propina: 0 }], fe: feRequisitos,
  }, { now, columns: w });

  // Num. 16: con el QR impreso la URL ya no va en texto (vive dentro del QR)
  assert.doesNotMatch(t, /Verifica en la DIAN/, `URL impresa junto al QR (${w} col)`);
  // Num. 2: marca comercial + razón social + NIT con DV
  assert.match(t, /COFFEE LAB LA ALEJANDRIA/, `marca ausente (${w} col)`);
  assert.match(t, /SILGADO VILORIA ELKIN DAVID/, `razon social ausente (${w} col)`);
  assert.match(t, /NIT: 1104869101-4/, `NIT con DV ausente (${w} col)`);
  // Num. 12: calidad tributaria declarada
  // En 58mm la calidad tributaria ocupa dos renglones: se valida sobre el texto corrido
  const corrido = t.split('\n').map((l) => l.trim()).join(' ');
  assert.match(corrido, /Regimen simple de tributacion - SIMPLE/, `regimen SIMPLE ausente (${w} col)`);
  // Num. 5: fecha de GENERACIÓN, no la de impresión (now = 27/05/2026)
  assert.match(t, /16\/0?7\/2026/, `fecha de generacion ausente (${w} col)`);
  assert.doesNotMatch(t, /27\/0?5\/2026/, `imprimio la hora de impresion (${w} col)`);
  // Num. 8: número de línea, código, unidad y total de líneas
  assert.match(t, /Cod 124ef936 UND/, `codigo de linea ausente (${w} col)`);
  assert.match(t, /Cod 03b9bcc9 UND/, `codigo de la cortesia ausente (${w} col)`);
  assert.match(t, /\*\* CORTESIA \*\*/);
  assert.match(t, /^Total items: 3$/m, `total de lineas ausente (${w} col)`);
  assert.match(t, /^ 3 /m, `numero de linea ausente (${w} col)`);
  // Num. 10: la forma de pago en el título, sin renglón extra
  assert.match(t, /FORMA DE PAGO: CONTADO/, `forma de pago ausente (${w} col)`);

  // Ninguna línea del encabezado ni del detalle más ancha que el rollo
  const lineas = sinNegrilla(t).split('\n');
  const finDetalle = lineas.findIndex((l) => l.startsWith('Total items:'));
  for (const l of lineas.slice(0, finDetalle + 1)) {
    assert.ok(l.length <= w, `linea de ${l.length} > ${w} col: "${l}"`);
  }
}

// Sin QR la URL sigue saliendo: la tirilla nunca pierde el numeral 16
const fiscalSinQr = renderFactura({
  tenant_nombre: 'Restaurante', items: [], total: 0, fe: { ...feRequisitos, qr: undefined },
}, { now, columns: 32 });
assert.match(fiscalSinQr, /Verifica en la DIAN:/);

// La marca no se repite cuando ya es la razón social
const mismoNombre = renderFactura({
  tenant_nombre: 'VELEZ HOYOS JULIAN DAVID', items: [], total: 0,
  fe: { ...feRequisitos, emisor: { razon_social: 'Velez Hoyos Julian David', nit: '1100335229-1' } },
}, { now, columns: 48 });
assert.equal((mismoNombre.match(/VELEZ HOYOS JULIAN DAVID/g) || []).length, 1);

// Sin documento electrónico la tirilla de control interno no cambia
const interno = renderFactura({
  tenant_nombre: 'Restaurante', numero_factura: 'PED-9', items: itemsFela5, total: 443000,
  pagos: [{ metodo: 'efectivo', monto: 443000, propina: 0 }],
}, { now, columns: 48 });
assert.match(interno, /CANT  PRODUCTO/);
assert.match(interno, /FORMAS DE PAGO/);
assert.doesNotMatch(interno, /Cod 124ef936|Total items|FORMA DE PAGO:/);

// Entre el QR y el bloque del software queda UN renglón en blanco, no dos
{
  const t = renderFactura({ tenant_nombre: 'Restaurante', items: [], total: 0, fe: feRequisitos }, { now, columns: 48 });
  const lineas = t.split('\n');
  const finQr = lineas.map((l, i) => (l.includes('\x1E') ? i : -1)).filter((i) => i >= 0).pop();
  assert.equal(lineas[finQr + 1], '', 'falta el renglon en blanco despues del QR');
  assert.match(lineas[finQr + 2], /Proveedor tecnologico/, 'doble renglon en blanco entre el QR y el software');
}
console.log('OK — requisitos minimos de la tirilla fiscal (num. 2, 5, 8, 10, 12 y 16)');

console.log('OK — tirilla fiscal DIAN (QR + CUFE + impuesto discriminado, 58mm y 80mm)');
console.log('OK — denominación legal larga envuelta por palabras (32 y 48 col)');

// ── Apoyo de vueltas: efectivo recibido y cambio ───────────────────────────
// El comensal ve en su tirilla cuánto entregó y cuánto le devuelven. Va después
// de las formas de pago (es un dato del efectivo, no del pedido) y antes del
// bloque fiscal o del aviso de control interno, que cierran la tirilla.
const pedidoEfectivo = {
  tenant_nombre: 'Restaurante Prueba', numero_factura: 'PED-00080',
  items: [{ cantidad: 1, nombre: 'Bandeja paisa', precio_unitario: 38000 }],
  subtotal: 38000, propina: 3800, total: 41800, metodo_pago: 'efectivo',
  pagos: [{ metodo: 'efectivo', monto: 38000, propina: 3800 }],
};
for (const w of [30, 32, 42, 48]) {
  const conCambio = renderFactura({ ...pedidoEfectivo, efectivo_recibido: 50000, cambio: 8200 }, { now, columns: w });
  const lineas = conCambio.split('\n');
  const recibido = lineas.findIndex((l) => /^EFECTIVO RECIBIDO: +\$50\.000$/.test(l));
  const cambio = lineas.findIndex((l) => /^CAMBIO: +\$8\.200$/.test(l));
  assert.ok(recibido >= 0, `efectivo recibido ausente (${w} col)`);
  assert.equal(cambio, recibido + 1, `el cambio va justo debajo de lo recibido (${w} col)`);
  assert.ok(recibido > lineas.findIndex((l) => l.includes('FORMAS DE PAGO')), `recibido antes de las formas de pago (${w} col)`);
  assert.ok(cambio < lineas.findIndex((l) => l.includes('SOLO PARA CONTROL INTERNO')), `cambio fuera del cuerpo de la tirilla (${w} col)`);
  for (const linea of [lineas[recibido], lineas[cambio]]) {
    assert.ok(linea.length <= w, `linea de ${linea.length} > ${w} col: "${linea}"`);
  }
}

// Pago exacto: cambio $0, que también se informa (confirma que no hay vueltas)
const exacto = renderFactura({ ...pedidoEfectivo, efectivo_recibido: 41800, cambio: 0 }, { now, columns: 32 });
assert.match(exacto, /EFECTIVO RECIBIDO: +\$41\.800/);
assert.match(exacto, /CAMBIO: +\$0$/m);

// Pago dividido: lo recibido es solo de la parte en efectivo y va tras el total cobrado
const dividido = renderFactura({
  ...pedidoEfectivo,
  metodo_pago: 'efectivo+tarjeta',
  pagos: [
    { metodo: 'efectivo', monto: 20000, propina: 2000 },
    { metodo: 'tarjeta', monto: 18000, propina: 1800 },
  ],
  efectivo_recibido: 30000, cambio: 8000,
}, { now, columns: 48 });
assert.ok(dividido.indexOf('TOTAL COBRADO:') < dividido.indexOf('EFECTIVO RECIBIDO:'));
assert.match(dividido, /CAMBIO: +\$8\.000/);

// Con documento electrónico, el cambio queda antes del bloque fiscal
const fiscalConCambio = renderFactura(
  { ...pedidoEfectivo, fe: feTicket, efectivo_recibido: 50000, cambio: 8200 },
  { now, columns: 48 },
);
assert.ok(fiscalConCambio.indexOf('CAMBIO:') < fiscalConCambio.indexOf('CUDE:'), 'el cambio va antes del bloque fiscal');

// Sin el dato completo y coherente la tirilla queda como siempre: caja sin
// apoyo de vueltas, reimpresión, o un cambio que no cuadra.
for (const payload of [
  pedidoEfectivo,
  { ...pedidoEfectivo, efectivo_recibido: 0, cambio: 0 },
  { ...pedidoEfectivo, efectivo_recibido: 50000 },
  { ...pedidoEfectivo, efectivo_recibido: 30000, cambio: -11800 },
  { ...pedidoEfectivo, efectivo_recibido: 50000, cambio: 60000 },
]) {
  assert.doesNotMatch(renderFactura(payload, { now, columns: 32 }), /EFECTIVO RECIBIDO|CAMBIO:/);
}

console.log('OK — efectivo recibido y cambio (32 y 48 col, exacto, dividido, fiscal y sin dato)');

// ── Rayas justas, total en negrilla y avance al corte (tirilla DJFE30) ─────
// Una raya ENTRE secciones y la doble solo para abrir el bloque fiscal: antes
// salían "----" y "====" pegadas, y dobles rayas encerrando el total.
const esRaya = (l) => /^(-+|=+)$/.test(l);
const feAlegra = {
  ...feTicket,
  tipo_label: 'FACTURA ELECTRONICA DE VENTA',
  es_cufe: true,
  software: 'Proveedor tecnologico: Soluciones Alegra S.A.S - Software: Alegra - NIT 900.559.088-2',
};
const tirillaFoto = {
  tenant_nombre: 'Ramirez Camargo Juan de Jesus', nit: '1140879485', numero_factura: 'PED-00030',
  mesa_nombre: 'Principal 1', mesero: 'Admin DJR',
  items: [{ cantidad: 1, nombre: 'Servicio Comedor', precio_unitario: 99800 }],
  subtotal: 99800, total: 99800, metodo_pago: 'tarjeta_credito',
  pagos: [{ metodo: 'tarjeta_credito', monto: 99800, propina: 0 }],
  fe: feAlegra,
};
const escenariosRayas = {
  'fiscal con tarjeta': tirillaFoto,
  'fiscal con servicio e impuesto': {
    ...pedidoEfectivo, fe: { ...feAlegra, impuesto: { label: 'IMPOCONSUMO', tarifa: 8, base: 35185.19, monto: 2814.81 } },
  },
  'control interno con servicio y cambio': { ...pedidoEfectivo, efectivo_recibido: 50000, cambio: 8200 },
  'descuento, domicilio y dividido': {
    ...pedidoEfectivo,
    descuento_monto: 2000, motivo_descuento_mesa: 'Cliente frecuente',
    recaudo_domicilio_monto: 4000, total_cliente: 45800, metodo_pago: 'efectivo+nequi',
    pagos: [{ metodo: 'efectivo', monto: 20000, propina: 2000 }, { metodo: 'nequi', monto: 16000, propina: 1800 }],
  },
  'sin items ni pagos': { tenant_nombre: 'Restaurante', numero_factura: 'PED-2', items: [], total: 0 },
};
for (const [nombre, payload] of Object.entries(escenariosRayas)) {
  for (const w of [30, 32, 42, 48]) {
    const lineas = renderFactura(payload, { now, columns: w }).split('\n');
    for (let i = 1; i < lineas.length; i++) {
      assert.ok(!(esRaya(lineas[i - 1]) && esRaya(lineas[i])), `rayas pegadas en "${nombre}" (${w} col), linea ${i}`);
    }
    const dobles = lineas.filter((l) => /^=+$/.test(l));
    if (payload.fe) {
      assert.equal(dobles.length, 1, `una sola doble raya en "${nombre}" (${w} col)`);
      const abre = lineas[lineas.findIndex((l) => /^=+$/.test(l)) + 1];
      assert.match(abre, /FACTURA ELECTRONICA DE VENTA/, `la doble raya abre el bloque fiscal en "${nombre}" (${w} col)`);
    } else {
      assert.equal(dobles.length, 0, `sin dobles rayas en "${nombre}" (${w} col)`);
    }
  }
}

const foto = renderFactura(tirillaFoto, { now, columns: 48 });
assert.match(foto, /^Tarjeta credito: +\$99\.800$/m, 'el metodo sale con su nombre, no con la clave del catalogo');
assert.doesNotMatch(foto, /Tarjeta_credito/i);
assert.doesNotMatch(foto, /SUBTOTAL/, 'sin ajustes el subtotal solo repetia el total');
assert.ok(foto.includes(`${escBold(true)}TOTAL PEDIDO:`), 'el total va en negrilla');
assert.match(renderFactura(pedidoEfectivo, { now, columns: 32 }), /SUBTOTAL: +\$38\.000/, 'con servicio el subtotal si informa');
assert.match(
  renderFactura({ ...pedidoEfectivo, pagos: [{ metodo: 'bono_regalo', monto: 38000, propina: 3800 }] }, { now, columns: 48 }),
  /^Bono regalo: +\$38\.000$/m,
  'una clave sin etiqueta tampoco sale con guion bajo',
);

// Dividido: sin servicio, una línea por método; con servicio conserva su desglose.
const divididoSinServicio = renderFactura({
  ...pedidoEfectivo, propina: 0, total: 38000, metodo_pago: 'efectivo+transferencia',
  pagos: [{ metodo: 'efectivo', monto: 20000, propina: 0 }, { metodo: 'transferencia', monto: 18000, propina: 0 }],
}, { now, columns: 32 });
assert.match(divididoSinServicio, /^Efectivo: +\$20\.000$/m);
assert.match(divididoSinServicio, /^Transferencia: +\$18\.000$/m);
assert.doesNotMatch(divididoSinServicio, /Total metodo/);
assert.match(dividido, /\+ Servicio: +\$2\.000/);
assert.match(dividido, /Total metodo: +\$22\.000/);

// El avance de papel va SIEMPRE al final: con FE el pie de marca se omite y sin
// su avance la cuchilla cortaba sobre el software, su NIT y el agradecimiento.
for (const payload of [tirillaFoto, pedidoEfectivo]) {
  for (const w of [30, 32, 42, 48]) {
    assert.match(renderFactura(payload, { now, columns: w }), /\n{5}$/, `sin avance al corte (${w} col)`);
  }
}
const cierreFiscal = foto.split('\n');
const iGracias = cierreFiscal.findIndex((l) => l.includes('Gracias por su visita!'));
assert.ok(cierreFiscal.slice(0, iGracias).some((l) => l.includes('NIT 900.559.088-2')), 'el software va completo antes del agradecimiento');
assert.deepEqual(cierreFiscal.slice(iGracias + 1), ['', '', '', '', ''], 'tras el agradecimiento solo queda el avance al corte');

// Nada se sale del papel: una línea más ancha que el rollo la parte la impresora
// donde quiera (en 58mm el pie dejaba "co" solo y el software salía "Solucione / s").
for (const [nombre, payload] of Object.entries(escenariosRayas)) {
  for (const w of [30, 32, 42, 48]) {
    for (const linea of sinMarcas(renderFactura(payload, { now, columns: w })).split('\n')) {
      if (linea.includes('\x1E')) continue; // el QR es un bloque nativo, no una línea de texto
      assert.ok(linea.length <= w, `linea de ${linea.length} > ${w} col en "${nombre}": "${linea}"`);
    }
  }
}
assert.match(
  renderFactura(tirillaFoto, { now, columns: 32 }),
  /^ *Soluciones Alegra S\.A\.S *$/m,
  'el proveedor tecnologico se envuelve por palabras en 58mm',
);

// Resolución y adquirente largos, también por palabras: en 58mm el rango
// autorizado salía partido ("DJFE 1-5000" / "000").
const fiscalLargo = renderFactura({
  ...tirillaFoto,
  fe: {
    ...feAlegra,
    resolucion: 'Res 18764115326150 - DJFE 1-5000000',
    adquirente: 'Distribuidora de Alimentos del Caribe SAS - NIT 900123456-7',
  },
}, { now, columns: 32 });
assert.match(fiscalLargo, /^ *1-5000000 *$/m, 'el rango de la resolucion no se parte a la mitad');
assert.match(fiscalLargo, /^ *Caribe SAS - NIT 900123456-7 *$/m, 'el adquirente largo se envuelve por palabras');
for (const linea of sinMarcas(fiscalLargo).split('\n')) {
  if (!linea.includes('\x1E')) assert.ok(linea.length <= 32, `linea de ${linea.length} > 32 col: "${linea}"`);
}

// ── Egresos del turno: concepto, categoria, metodo y valor por fila ─────────
// Quien recibe el arqueo revisa en que categoria y con que metodo se paso cada
// gasto. La fila vieja era 30+1+7+1+monto: con $1.000.000 sumaba 49 columnas en
// 80mm y el ultimo 0 caia solo en la linea siguiente.
const egresos = {
  cajero: 'Niria',
  fecha_cierre: '2026-09-30T23:10:00Z',
  gastos: {
    total: 1356500,
    por_metodo: [{ metodo: 'efectivo', total: 106500 }, { metodo: 'transferencia', total: 1250000 }],
    items: [
      { concepto: 'Hielo de la esquina', monto: 12000, metodo_pago: 'efectivo', categoria: 'Insumos / Materia prima' },
      { concepto: 'Pago arriendo local octubre', monto: 1250000, metodo_pago: 'transferencia', categoria: 'Arriendo', proveedor: { nombre: 'Inmobiliaria del Caribe SAS' } },
      { concepto: 'Bolsas y servilletas', monto: 94500, metodo_pago: 'efectivo', categoria: 'Suministros (aseo, desechables)', observacion: 'Se compraron en el D1 porque el proveedor no llego a tiempo' },
      { concepto: 'Propina domiciliario', monto: 5000, metodo_pago: 'nequi', categoria: null },
    ],
  },
};
const egresos80 = sinMarcas(renderGastosTurno(egresos, { now, columns: 48 })).split('\n');
// Sin encabezado de columnas: la primera fila va justo debajo de la raya del cierre.
assert.ok(!egresos80.some((l) => /^CONCEPTO\b/.test(l)), 'la tirilla de 80mm no imprime encabezado de columnas');
assert.ok(egresos80[egresos80.findIndex((l) => l.startsWith('Cierre:')) + 2].startsWith('Hielo'), 'tras la raya va el primer egreso');
const filaMillon = egresos80.find((l) => l.startsWith('Pago arriendo'));
assert.ok(filaMillon.endsWith('$1.250.000'), `el millon cierra la fila sin partirse: "${filaMillon}"`);
assert.match(filaMillon, /Arriendo +Transf\. +\$1\.250\.000$/);
const filaHielo = egresos80.find((l) => l.startsWith('Hielo'));
assert.equal(filaHielo.length, 48, 'el valor queda alineado a la derecha');
assert.match(filaHielo, / Insumos +Efectivo +\$12\.000$/, 'la categoria se recorta en una palabra, sin "/ M" colgando');
assert.match(egresos80.find((l) => l.startsWith('Bolsas')), / Suministros Efectivo /);
assert.match(egresos80.find((l) => l.startsWith('Propina')), / - +Nequi /, 'sin categoria queda un guion');
assert.ok(egresos80.includes('  Prov: Inmobiliaria del Caribe SAS'));

const egresos58 = sinMarcas(renderGastosTurno(egresos, { now, columns: 32 })).split('\n');
assert.ok(!egresos58.some((l) => /^CONCEPTO\b|Categoria - Metodo/.test(l)), 'la tirilla de 58mm tampoco imprime encabezado');
assert.ok(egresos58.includes('Pago arriendo local o $1.250.000'), 'en 58mm el concepto y el valor van arriba');
assert.ok(egresos58.includes('  Arriendo - Transferencia'), 'y la categoria con el metodo debajo');
assert.ok(egresos58.includes('  Suministros - Efectivo'), 'un parentesis que no cabe no queda abierto');
assert.ok(egresos58.includes('  Sin categoria - Nequi'));

for (const [w, lineas] of [[48, egresos80], [32, egresos58]]) {
  for (const linea of lineas) assert.ok(linea.length <= w, `egresos: linea de ${linea.length} > ${w} col: "${linea}"`);
}
assert.equal(renderGastosTurno({ gastos: { items: [] } }, { now, columns: 48 }), '', 'sin egresos no hay tirilla');

// ── Relevo de turno: el cierre con su acta de entrega ───────────────────────
// El acta (quien entrega, quien recibe, retiro y efectivo entregado, con firmas)
// solo existia en el texto que armaba el API, y el gateway lo pisaba al
// renderizar: en vivo nunca llegaba al papel. Ahora la dibuja renderCierreCaja:
// sale al ancho del rollo, con el resto del cierre y los egresos.
const relevoCierre = {
  tenant_nombre: 'Pan Comido',
  tipo_cierre: 'relevo',
  cajero: 'Ana Perez',
  fecha_apertura: '2026-07-05T13:00:00Z',
  fecha_cierre: '2026-07-05T19:00:00Z',
  total_ventas: 100000,
  total_propinas: 5000,
  efectivo_inicial: 20000,
  efectivo_esperado: 125000,
  efectivo_contado: 125000,
  diferencia: 0,
  metodos_desglose: [{ clave: 'efectivo', venta: 100000, servicio: 5000 }],
  num_facturas_cerradas: 4,
  relevo: { recibido_por_nombre: 'Luis Gomez', retiro_monto: 75000, retiro_concepto: 'Consignacion banco', efectivo_entregado: 50000 },
};
for (const w of [30, 32, 42, 48]) {
  const crudo = renderCierreCaja(relevoCierre, { now, columns: w });
  const plano = sinMarcas(crudo);
  const lineas = plano.split('\n');
  const donde = (patron) => lineas.findIndex((l) => patron.test(l));
  assert.match(crudo, /RELEVO DE TURNO/, `el cierre de un relevo se titula relevo (${w} col)`);
  assert.doesNotMatch(crudo, /CIERRE DE CAJA/, `y no dice cierre de caja (${w} col)`);
  assert.match(crudo, /^Relevo: +/m, `la hora lleva su etiqueta (${w} col)`);
  assert.doesNotMatch(crudo, /^Cierre:/m);
  const iTitulo = donde(/^ *ACTA DE ENTREGA DE CAJA$/);
  assert.ok(iTitulo > 0, `el acta tiene su titulo (${w} col)`);
  assert.equal(lineas[iTitulo].length - lineas[iTitulo].trimStart().length, Math.floor((w - 23) / 2), `y va centrado (${w} col)`);
  assert.match(crudo, /^Entrega: +Ana Perez$/m, `quien entrega (${w} col)`);
  assert.match(crudo, /^Recibe: +Luis Gomez$/m, `quien recibe (${w} col)`);
  assert.match(crudo, /^Efectivo contado: +\$125\.000$/m);
  assert.match(crudo, /^- Retiro: +-\$75\.000$/m);
  assert.ok(lineas.includes('  (Consignacion banco)'), `el concepto del retiro, entre parentesis (${w} col)`);
  assert.match(plano, /^EFECTIVO ENTREGADO: +\$50\.000$/m);
  assert.ok(crudo.includes(`${escBold(true)}EFECTIVO ENTREGADO:`), `lo que queda en la caja va en negrilla (${w} col)`);
  assert.match(crudo, w === 30 ? /^ +Entrega +Recibe$/m : /Firma entrega +Firma recibe/, `los rotulos de las dos firmas (${w} col)`);
  // Orden: pedidos, acta, aviso de control interno; y papel para firmar entre medio.
  assert.ok(donde(/^RESUMEN DE PEDIDOS/) < iTitulo, `el acta va despues del resumen de pedidos (${w} col)`);
  assert.ok(iTitulo < donde(/SOLO PARA CONTROL INTERNO/), `y antes del aviso final (${w} col)`);
  const iRaya = donde(/^ *_+ +_+$/);
  assert.ok(iRaya > 0, `hay rayas para firmar (${w} col)`);
  assert.deepEqual(lineas.slice(iRaya - 3, iRaya), ['', '', ''], `tres renglones libres para firmar (${w} col)`);
  // Una raya entre secciones: el acta no agrega rayas pegadas.
  for (let i = 1; i < lineas.length; i++) {
    assert.ok(!(esRaya(lineas[i - 1]) && esRaya(lineas[i])), `rayas pegadas en el relevo (${w} col), linea ${i}`);
  }
  for (const linea of lineas) assert.ok(linea.length <= w, `relevo: linea de ${linea.length} > ${w} col: "${linea}"`);
  assert.match(crudo, /\n{5}$/, `el relevo termina con el avance al corte (${w} col)`);
}

// Un nombre o un concepto que no caben en el rollo bajan a la linea siguiente.
// (El cajero mide 24: cabe en la fila "Cajero:" del encabezado, pero no en "Entrega:".)
const relevoLargo = renderCierreCaja({
  ...relevoCierre,
  cajero: 'Luis Fernando Castellano',
  relevo: {
    recibido_por_nombre: 'Maria Fernanda Rodriguez Gomez',
    retiro_monto: 75000,
    retiro_concepto: 'Consignacion en el banco Bancolombia a la cuenta de ahorros del restaurante',
    efectivo_entregado: 50000,
  },
}, { now, columns: 32 });
const lineasLargo = sinMarcas(relevoLargo).split('\n');
assert.ok(lineasLargo.includes('Entrega:') && lineasLargo.includes('  Luis Fernando Castellano'), 'quien entrega baja a su renglon');
assert.ok(lineasLargo.includes('Recibe:') && lineasLargo.includes('  Maria Fernanda Rodriguez Gomez'), 'quien recibe baja a su renglon');
const iConcepto = lineasLargo.findIndex((l) => l.startsWith('  (Consignacion'));
assert.deepEqual(
  lineasLargo.slice(iConcepto, iConcepto + 3),
  ['  (Consignacion en el banco', '   Bancolombia a la cuenta de', '   ahorros del restaurante)'],
  'el concepto se envuelve y su parentesis se cierra al final',
);
for (const linea of lineasLargo) assert.ok(linea.length <= 32, `relevo largo: linea de ${linea.length} > 32 col: "${linea}"`);

// Sin retiro no hay linea de retiro; sin el detalle del relevo, el titulo sin acta.
const relevoSinRetiro = renderCierreCaja({
  ...relevoCierre,
  relevo: { recibido_por_nombre: 'Luis Gomez', retiro_monto: 0, retiro_concepto: null, efectivo_entregado: 125000 },
}, { now, columns: 48 });
assert.doesNotMatch(relevoSinRetiro, /- Retiro:/);
assert.match(sinMarcas(relevoSinRetiro), /^EFECTIVO ENTREGADO: +\$125\.000$/m);
const relevoSinActa = renderCierreCaja({ ...relevoCierre, relevo: undefined }, { now, columns: 48 });
assert.match(relevoSinActa, /RELEVO DE TURNO/);
assert.doesNotMatch(relevoSinActa, /ACTA DE ENTREGA|Firma entrega/);

// El cierre normal no se contamina: ni titulo de relevo, ni acta, ni firmas,
// aunque el payload traiga el detalle de un relevo.
for (const tipo of [undefined, 'cierre']) {
  const normal = renderCierreCaja({ ...relevoCierre, tipo_cierre: tipo }, { now, columns: 48 });
  assert.match(normal, /CIERRE DE CAJA/);
  assert.doesNotMatch(normal, /RELEVO DE TURNO|ACTA DE ENTREGA|Firma entrega|^Relevo:/m, `el cierre normal (${tipo}) no lleva acta`);
}
assert.doesNotMatch(cierre, /ACTA DE ENTREGA|RELEVO DE TURNO/);

const retirosCaja = {
  total_efectivo: 25_000,
  items: [
    { concepto: 'Retiro por\n administración', monto: 20_000 },
    { concepto: 'Caja fuerte', monto: 5_000 },
  ],
  reversados: [{ concepto: 'Duplicado revertido', monto: 20_000, estado: 'reversado' }],
};
for (const columns of [30, 32, 42, 48]) {
  const options = { now, columns };
  const retiroManual = {
    retiros_caja: retirosCaja, efectivo_esperado: 100_000, efectivo_contado: 100_000,
  };
  const normal = { ...relevoCierre, tipo_cierre: 'cierre' };
  const ticket = sinMarcas(renderCierreCaja({ ...normal, ...retiroManual }, options));
  const section = ticket.split('RESUMEN EFECTIVO')[1].split('Contado:')[0];
  assert.match(section, /^- Retiros de caja: +-\$25\.000$/m);
  assert.match(section, /^  Retiro por(?: administracion)? +\$20\.000$/m);
  assert.match(section, /administracion/);
  assert.match(section, /^  Caja fuerte +\$5\.000$/m);
  assert.match(section, /^Esperado: +\$100\.000$/m);
  assert.doesNotMatch(ticket, /Duplicado revertido/);
  assert.ok(ticket.split('\n').every(line => line.length <= columns));
  assert.equal(
    renderCierreCaja({ ...normal, retiros_caja: { total_efectivo: 0, items: [], reversados: retirosCaja.reversados } }, options),
    renderCierreCaja(normal, options),
  );
  const [resumen, acta] = sinMarcas(renderCierreCaja({ ...relevoCierre, ...retiroManual }, options)).split('ACTA DE ENTREGA DE CAJA');
  assert.match(resumen, /Retiros de caja: +-\$25\.000/);
  assert.doesNotMatch(resumen, /Consignacion banco|\$75\.000/);
  assert.match(acta, /- Retiro: +-\$75\.000/);
  assert.doesNotMatch(acta, /Retiros de caja|Caja fuerte/);

  const monto = 9_999_999_999_999.99;
  const lines = renderRetirosCaja({
    total_efectivo: monto,
    items: [{ concepto: 'A'.repeat(100), monto }],
  }, columns);
  assert.ok(lines.every(line => line.length <= columns));
  assert.ok(lines.some(line => line.endsWith('$9.999.999.999.999,99')));
  assert.equal(lines.join('').match(/A/g)?.length, 100);
}

// ── Cartera (4.14.0): el pedido fiado y el recibo de abono ──
const fiado = {
  numero_factura: 'PED-00195',
  tenant_nombre: 'Clover Brew',
  mesa_nombre: 'Mesa 3',
  mesero: 'Ana',
  cliente: 'Juan Perez',
  items: [{ nombre: 'Latte', cantidad: 2, precio_unitario: 6000 }],
  subtotal: 12000,
  total: 12000,
  metodo_pago: 'credito',
  pagos: [{ metodo: 'credito', monto: 12000 }],
  credito: { monto: 12000, vencimiento: '2026-10-25', saldo_cliente: 1250000 },
};
for (const columns of [30, 32, 42, 48]) {
  const t = renderFactura(fiado, { now, columns });
  const plano = sinMarcas(t);
  assert.match(plano, /^A CREDITO: +\$12\.000$/m, `bloque de credito (${columns} col)`);
  assert.ok(t.includes(`${escBold(true)}${plano.split('\n').find((l) => l.startsWith('A CREDITO'))}${escBold(false)}`), 'el monto fiado va en negrilla');
  assert.match(plano, /^Vence: +25\/10\/2026$/m);
  assert.match(plano, /^Debe en total: +\$1\.250\.000$/m);
  assert.match(plano, /^Firma: _{10,}$/m);
  for (const linea of plano.split('\n')) assert.ok(linea.length <= columns, `linea de ${linea.length} > ${columns}: ${linea}`);
}
// Sin credito la tirilla no cambia: ni bloque ni firma; un credito en 0 tampoco se imprime
assert.doesNotMatch(sinMarcas(renderFactura({ ...fiado, credito: undefined }, { now, columns: 48 })), /A CREDITO|Firma:|Debe en total/);
assert.doesNotMatch(sinMarcas(renderFactura({ ...fiado, credito: { monto: 0 } }, { now, columns: 48 })), /A CREDITO/);

const recibo = {
  tenant_nombre: 'Clover Brew',
  nit: '900123456-7',
  numero: 'RC-000123',
  fecha: '2026-10-16T15:30:00Z',
  cliente: 'Juan Perez',
  cliente_telefono: '3001234567',
  monto: 50000,
  metodo: 'nequi',
  referencia: 'M123456',
  aplicaciones: [{ pedido: 'PED-00180', monto: 30000 }, { pedido: 'PED-00195', monto: 12000 }, { monto: 8000 }],
  saldo_pendiente: 0,
  saldo_a_favor: 0,
  recibido_por: 'Carlos',
};
for (const columns of [30, 32, 42, 48]) {
  const r = sinMarcas(renderReciboAbono(recibo, { now, columns }));
  assert.match(r, /RECIBO DE ABONO/);
  assert.match(r, /RC-000123/);
  assert.match(r, /^VALOR RECIBIDO: +\$50\.000$/m);
  assert.match(r, /^Metodo: +Nequi$/m);
  assert.match(r, /^ {2}PED-00180 +\$30\.000$/m);
  assert.match(r, /^ {2}Saldo anterior +\$8\.000$/m);
  assert.match(r, /^SALDO PENDIENTE: +\$0$/m);
  assert.doesNotMatch(r, /Saldo a favor/, 'sin saldo a favor no se imprime');
  assert.match(r, /^Recibio: Carlos$/m);
  assert.doesNotMatch(r, /={3,}/, 'compacto: sin dobles rayas');
  for (const linea of r.split('\n')) assert.ok(linea.length <= columns, `linea de ${linea.length} > ${columns}: ${linea}`);
}
const conFavor = sinMarcas(renderReciboAbono({ ...recibo, saldo_a_favor: 5000, reimpresion: true }, { now, columns: 48 }));
assert.match(conFavor, /^Saldo a favor: +\$5\.000$/m);
assert.match(conFavor, /\(REIMPRESION\)/);

// Devoluciones de días anteriores: el efectivo devuelto baja el esperado y ahora se ve
// en el papel. Sin devoluciones, la tirilla sale igual que siempre.
{
  const base = {
    metodos_desglose: [{ clave: 'efectivo', venta: 640000, servicio: 32000 }],
    total_ventas: 640000, total_propinas: 32000, efectivo_inicial: 200000,
  };
  const devoluciones = {
    total: 113300, efectivo: 48000, items: [{}, {}],
    por_metodo: [{ metodo: 'efectivo', total: 48000 }, { metodo: 'transferencia', total: 65300 }],
  };
  for (const columns of [30, 32, 42, 48]) {
    const con = { ...base, devoluciones, efectivo_esperado: 824000, efectivo_contado: 824000 };
    const t = sinMarcas(renderCierreCaja(con, { now, columns }));
    assert.match(t, columns < 31 ? /^DEVOL\. DE DIAS ANTERIORES$/m : /^DEVOLUCIONES DE DIAS ANTERIORES$/m);
    assert.match(t, /^  Efectivo: +-\$48\.000$/m);
    assert.match(t, /^  Transferencia: +-\$65\.300$/m);
    assert.match(t, /^TOTAL DEVUELTO \(2\): +-\$113\.300$/m);
    assert.match(t, /^- Devoluciones: +-\$48\.000$/m);
    assert.match(t, /^TOTAL VENTAS: +\$640\.000$/m);
    assert.ok(t.split('\n').filter(l => /devol|devuelto/i.test(l)).every(l => l.length <= columns));

    // Todo devuelto por transferencia: sale la sección, no la línea del efectivo.
    const sinEfectivo = sinMarcas(renderCierreCaja({
      ...base, devoluciones: { ...devoluciones, total: 65300, efectivo: 0, por_metodo: [devoluciones.por_metodo[1]] },
    }, { now, columns }));
    assert.match(sinEfectivo, /^TOTAL DEVUELTO/m);
    assert.doesNotMatch(sinEfectivo, /- Devoluciones/);

    const normal = renderCierreCaja(base, { now, columns });
    for (const vacio of [null, { total: 0, efectivo: 0, por_metodo: [], items: [] }]) {
      assert.equal(renderCierreCaja({ ...base, devoluciones: vacio }, { now, columns }), normal);
    }
    assert.doesNotMatch(normal, /devol|devuelto/i);
  }
}

// El cierre con abonos de cartera: sección propia (recaudo, no venta) y el
// efectivo abonado suma al esperado del resumen de efectivo.
const cierreConCartera = {
  ...relevoCierre,
  tipo_cierre: 'cierre',
  relevo: undefined,
  efectivo_esperado: 175000,
  cartera: {
    total: 70000,
    efectivo: 50000,
    por_metodo: [{ metodo: 'efectivo', total: 50000 }, { metodo: 'nequi', total: 20000 }],
    num_abonos: 3,
  },
};
for (const columns of [30, 32, 42, 48]) {
  const t = sinMarcas(renderCierreCaja(cierreConCartera, { now, columns }));
  assert.match(t, /^RECAUDO DE CARTERA$/m);
  assert.match(t, /^ {2}Nequi: +\$20\.000$/m);
  assert.match(t, /^TOTAL ABONOS \(3\): +\$70\.000$/m);
  assert.match(t, /^\+ Abonos cartera: +\$50\.000$/m);
  // Es recaudo: no aparece entre las ventas por método
  const ventas = t.split('VENTAS POR METODO DE PAGO')[1].split('TOTAL VENTAS')[0];
  assert.doesNotMatch(ventas, /Nequi/);
  for (const linea of t.split('\n')) assert.ok(linea.length <= columns, `linea de ${linea.length} > ${columns}: ${linea}`);
}
// Sin abonos el cierre no cambia
assert.doesNotMatch(sinMarcas(renderCierreCaja({ ...cierreConCartera, cartera: undefined }, { now, columns: 48 })), /CARTERA|Abonos/);

console.log('OK — rayas justas, total en negrilla, metodo legible y avance al corte (32 y 48 col)');

// ── Sticker de entrega en TSPL (4.15.0) ──────────────────────────────────────
const latin1 = (bytes) => Array.from(bytes, (b) => String.fromCharCode(b)).join('');
const comandosTspl = (bytes) => latin1(bytes).split('\r\n');
const FUENTE_TSPL = { 1: [8, 12], 2: [12, 20], 3: [16, 24], 4: [24, 32] };
const textosTspl = (bytes) => comandosTspl(bytes)
  .map((l) => l.match(/^TEXT (\d+),(\d+),"(\d)",0,1,1,"(.*)"$/))
  .filter(Boolean)
  .map(([, x, y, f, valor]) => ({ x: Number(x), y: Number(y), f, valor }));
const bitmapDe = (bytes) => {
  const s = latin1(bytes);
  const m = s.match(/BITMAP (\d+),(\d+),(\d+),(\d+),0,/);
  return m ? s.substr(m.index + m[0].length, Number(m[3]) * Number(m[4])) : null;
};

const domicilioSticker = {
  mesa_nombre: 'Domicilio 3',
  tenant_nombre: 'Restaurante Foodly',
  cliente: {
    nombre: 'Andrea Gómez',
    telefono: '310 456 7890',
    direccion: 'Cra 45 # 12-30 apto 402',
    barrio: 'Cedritos',
    notas: 'Timbre dañado, llamar al llegar',
  },
};
const llevarSticker = {
  mesa_nombre: 'Para llevar 2',
  tenant_nombre: 'Restaurante Foodly',
  cliente: { nombre: 'Julián Patiño', telefono: '315 220 1188', notas: 'Recoge a la 1:10 pm' },
};

// Los cuatro tamaños de Empresa: un solo PRINT, franja invertida con icono y ningún texto
// fuera del sticker (el cabezal imprime 384 puntos; un rollo angosto va centrado).
for (const [anchoMm, altoMm] of [[40, 30], [50, 30], [50, 40], [57, 40]]) {
  const derecha = Math.max(0, (384 - anchoMm * 8) / 2) + Math.min(anchoMm * 8, 384) - 8;
  for (const payload of [domicilioSticker, llevarSticker]) {
    const bytes = renderStickerEntrega(payload, { anchoMm, altoMm, now });
    const cmds = comandosTspl(bytes);
    assert.equal(cmds[0], `SIZE ${anchoMm} mm,${altoMm} mm`);
    assert.ok(cmds.includes('CLS'));
    assert.equal(cmds.filter((c) => c.startsWith('PRINT')).length, 1);
    assert.ok(cmds.some((c) => c.startsWith('REVERSE ')));
    assert.ok(bitmapDe(bytes), 'sin logo sale la moto o la bolsa');
    for (const t of textosTspl(bytes)) {
      const [w, h] = FUENTE_TSPL[t.f];
      assert.ok(t.x + t.valor.length * w <= derecha, `${anchoMm}x${altoMm}: TEXT se sale por la derecha ${JSON.stringify(t)}`);
      assert.ok(t.y + h <= altoMm * 8 - 8, `${anchoMm}x${altoMm}: TEXT se sale por abajo ${JSON.stringify(t)}`);
      assert.match(t.valor, /^[\x20-\x7E]*$/);
    }
  }
}

const d5030 = latin1(renderStickerEntrega(domicilioSticker, { now }));
assert.match(d5030, /^SIZE 50 mm,30 mm\r\n/);
assert.match(d5030, /"3",0,1,1,"DOMICILIO 3"/);
assert.match(d5030, /"2",0,1,1,"10:30 am"/);
assert.match(d5030, /"4",0,1,1,"ANDREA GOMEZ"/);
assert.match(d5030, /"3",0,1,1,"Tel 310 456 7890"/);
assert.match(d5030, /QRCODE \d+,\d+,L,3,A,0,"https:\/\/maps\.google\.com\/\?q=Cra\+45\+%23\+12-30\+apto\+402%2C\+Cedritos"/);
// Una dirección larga se recorta para que el QR no pase de la versión 4 (78 bytes).
const qrLargo = latin1(renderStickerEntrega({
  ...domicilioSticker,
  cliente: { ...domicilioSticker.cliente, direccion: 'Avenida Carrera 68 # 100-25 Torre 4 Apartamento 1203 Conjunto Los Pinos' },
}, { now })).match(/QRCODE [^\r]*"(.*)"/)[1];
assert.ok(qrLargo.length <= 78, `QR de ${qrLargo.length} bytes`);
assert.match(qrLargo, /^https:\/\/maps\.google\.com\/\?q=Avenida\+Carrera\+68/);
assert.match(d5030, /Nota: Timbre danado/);
assert.doesNotMatch(d5030, /BOX |BAR |Restaurante Foodly/, 'el pie y el recuadro son solo de los stickers altos');

const d5740 = latin1(renderStickerEntrega(domicilioSticker, { anchoMm: 57, altoMm: 40, now }));
assert.match(d5740, /BOX \d+,\d+,\d+,\d+,2/);
assert.match(d5740, /BAR \d+,\d+,\d+,2/);
assert.match(d5740, /"Restaurante Foodly"/);

const l5030 = latin1(renderStickerEntrega(llevarSticker, { now }));
assert.match(l5030, /"PARA LLEVAR 2"/);
assert.match(l5030, /"4",0,1,1,"JULIAN PATINO"/);
assert.doesNotMatch(l5030, /QRCODE/, 'para llevar no lleva QR');
assert.match(l5030, /Nota: Recoge a la 1:10 pm/);

assert.doesNotMatch(latin1(renderStickerEntrega(domicilioSticker, { anchoMm: 40, altoMm: 30, now })), /QRCODE/, 'el QR no cabe en 40 mm');
assert.doesNotMatch(latin1(renderStickerEntrega(domicilioSticker, { now, qr: false })), /QRCODE/);

// El número del pedido sale siempre: si el título no cabe se acorta la palabra, no el número.
const tituloSticker = (mesa_nombre, opciones) => textosTspl(renderStickerEntrega({ ...domicilioSticker, mesa_nombre }, { now, ...opciones }))
  .find((t) => t.f === '3').valor;
for (const [mesa, corto] of [
  ['Domicilio 3', 'DOMIC. 3'], ['Domicilio 12', 'DOMIC. 12'], ['Domicilio 123', 'DOM. 123'],
  ['Para llevar 2', 'LLEVAR 2'], ['Para llevar 12', 'LLEVAR 12'], ['Para llevar 123', 'LLEV. 123'],
]) {
  assert.equal(tituloSticker(mesa, { anchoMm: 40 }), corto);
}
for (const anchoMm of [50, 57]) {
  for (const mesa of ['Domicilio 3', 'Domicilio 123', 'Para llevar 2']) {
    assert.equal(tituloSticker(mesa, { anchoMm }), mesa.toUpperCase(), 'si cabe, el título va completo');
  }
  assert.equal(tituloSticker('Para llevar 12', { anchoMm }), 'LLEVAR 12');
}
for (const anchoMm of [40, 50, 57]) for (const icono of ['tipo', 'ninguno']) for (const hora of ['14:05', '17:45']) {
  for (const mesa of ['Domicilio', 'Para llevar', 'Llevar terraza']) for (const numero of [1, 27, 345, 6789]) {
    const titulo = tituloSticker(`${mesa} ${numero}`, { anchoMm, icono, now: new Date(`2026-05-27T${hora}:00Z`) });
    assert.ok(titulo.endsWith(` ${numero}`), `${anchoMm} ${icono}: ${titulo}`);
  }
}

// Icono: logo del restaurante, moto/bolsa o nada; sin logo cae a moto/bolsa.
const logoRgba = [];
for (let i = 0; i < 26 * 26; i++) logoRgba.push(0, 0, 0, i % 3 === 0 ? 255 : 0);
const logoSticker = stickerBitmapDesdeRgba(logoRgba, 26, 26);
const bitmapMoto = bitmapDe(renderStickerEntrega(domicilioSticker, { now, icono: 'tipo' }));
assert.notEqual(bitmapDe(renderStickerEntrega(domicilioSticker, { now, logo: logoSticker })), bitmapMoto);
assert.equal(bitmapDe(renderStickerEntrega(domicilioSticker, { now })), bitmapMoto);
assert.notEqual(bitmapDe(renderStickerEntrega(llevarSticker, { now, icono: 'tipo' })), bitmapMoto, 'para llevar va la bolsa');
assert.equal(bitmapDe(renderStickerEntrega(domicilioSticker, { now, icono: 'ninguno' })), null);

assert.deepEqual(
  Array.from(stickerBitmapDesdeRgba([0, 0, 0, 255, 255, 255, 255, 255, 0, 0, 0, 0, 6, 249, 249, 255], 4, 1).puntos),
  [true, false, false, true],
  'tinta = opaco y no casi blanco (el cian de Foodly sí marca)',
);

// Un dato del cliente nunca cierra el TEXT ni mete comandos: ni comillas, ni saltos, ni barra.
const malicioso = renderStickerEntrega({
  mesa_nombre: 'Domicilio "9"',
  cliente: { nombre: 'X"\r\nPRINT 50', direccion: 'Calle "1"\nCLS', notas: 'a\\["]b\nSOUND 9,9' },
}, { now });
const cmdsMaliciosos = comandosTspl(malicioso);
assert.equal(cmdsMaliciosos.filter((c) => c.startsWith('PRINT')).length, 1);
assert.equal(cmdsMaliciosos.filter((c) => c === 'CLS').length, 1);
assert.ok(!cmdsMaliciosos.some((c) => c.startsWith('SOUND')));
for (const t of textosTspl(malicioso)) assert.doesNotMatch(t.valor, /["\\]/);

assert.match(latin1(renderStickerPrueba({ empresa: 'Crokanza' })), /"PRUEBA DE STICKER"/);
assert.equal(latin1(tsplBeep()), 'SOUND 5,200\r\n');

console.log('OK — sticker de entrega TSPL (4 tamaños, QR, icono, nota, datos sin inyección)');

// ── Bonos (4.16.0): el QR para reclamar el bono que ganó el pedido ──
const bonoQr = {
  url: 'https://carta.foodly.com.co/b/Ab3dEf6hIjK7mNoPqRsTuv',
  terminos: 'carta.foodly.com.co/rutas/ruta-sincelejo',
  bonos: [{
    ruta: 'Ruta Sincelejo', porcentaje: 10, desde: '2026-11-06', hasta: '2026-12-03',
    tope: 86000, donde: ['Siracha', 'Diverso', 'Don Parrilla'],
  }],
};
for (const columns of [30, 32, 42, 48]) {
  const t = renderFactura({ ...pedidoEfectivo, bono_qr: bonoQr }, { now, columns });
  const plano = sinMarcas(t);
  assert.ok(t.includes(qrMarker(bonoQr.url, columns >= 42 ? 7 : 5)), `el QR lleva la pagina del bono (${columns} col)`);
  assert.match(plano, /BONO VUELVE - Ruta Sincelejo/);
  assert.match(plano, /Escanea y reclama tu bono/);
  assert.match(plano, /06\/11\/2026/);
  assert.match(plano, /03\/12\/2026/);
  const corrido = plano.replace(/\n\s*/g, ' ');
  assert.match(corrido, /Siracha, Diverso o Don Parrilla\./);
  assert.match(corrido, /Sobre max\. \$86\.000 de compra\./);
  assert.match(corrido, /Aplican terminos y condiciones:/);
  assert.match(plano.replace(/\n\s*/g, ''), /carta\.foodly\.com\.co\/rutas\/ruta-sincelejo/);
  assert.match(plano, /Bonos por Foodly/);
  assert.doesNotMatch(plano, /K7MQ|codigo/i, 'el codigo del bono no se imprime');
  // La tirilla del pedido sale IDÉNTICA a la de siempre (el restaurante se la guarda
  // para el cuadre); después un corte y el bono en su propio recorte.
  const sinBono = renderFactura(pedidoEfectivo, { now, columns });
  assert.ok(t.startsWith(`${sinBono}\n${escCut()}\n`), `la tirilla queda igual y el bono va despues de un corte (${columns} col)`);
  const recorte = sinMarcas(t.slice(sinBono.length));
  assert.match(recorte, /BONO VUELVE/);
  assert.doesNotMatch(recorte, /CONTROL INTERNO|TOTAL|Gracias/, `el recorte del bono no repite nada del pedido (${columns} col)`);
  assert.match(t, /\n{5}$/, 'el recorte deja el avance al corte');
  const lineas = plano.split('\n');
  for (let i = 1; i < lineas.length; i++) {
    assert.ok(!(esRaya(lineas[i - 1]) && esRaya(lineas[i])), `rayas pegadas con bono (${columns} col), linea ${i}`);
  }
  for (const linea of lineas) {
    if (linea.includes('\x1E')) continue;
    assert.ok(linea.length <= columns, `linea de ${linea.length} > ${columns}: ${linea}`);
  }
  assert.ok(t.includes(`${escBold(true)}${center('Escanea y reclama tu bono', columns)}${escBold(false)}`), 'la invitacion a escanear va en negrilla');
}

// Sin bono la tirilla no cambia; un bono sin direccion, sin porcentaje o sin fechas tampoco se imprime
const opts48 = { now, columns: 48 };
assert.equal(renderFactura({ ...pedidoEfectivo, bono_qr: undefined }, opts48), renderFactura(pedidoEfectivo, opts48));
assert.equal(renderFactura({ ...pedidoEfectivo, bono_qr: { ...bonoQr, url: '' } }, opts48), renderFactura(pedidoEfectivo, opts48));
assert.equal(
  renderFactura({ ...pedidoEfectivo, bono_qr: { ...bonoQr, bonos: [{ ...bonoQr.bonos[0], porcentaje: 0 }] } }, opts48),
  renderFactura(pedidoEfectivo, opts48),
);
assert.equal(
  renderFactura({ ...pedidoEfectivo, bono_qr: { ...bonoQr, bonos: [{ ...bonoQr.bonos[0], hasta: 'mañana' }] } }, opts48),
  renderFactura(pedidoEfectivo, opts48),
);

// Más de 4 restaurantes: el total, no la lista; sin términos, la frase corta
const rutaGrande = sinMarcas(renderFactura({
  ...pedidoEfectivo,
  bono_qr: { url: bonoQr.url, bonos: [{ ...bonoQr.bonos[0], donde: ['A', 'B', 'C', 'D'], total_restaurantes: 9 }] },
}, opts48));
assert.match(rutaGrande, /En los 9 restaurantes de la ruta\./);
assert.match(rutaGrande, /Aplican terminos y condiciones\./);

// Dos rutas: un solo QR y una línea por bono con sus fechas
const dosBonos = {
  url: bonoQr.url,
  terminos: 'carta.foodly.com.co/rutas',
  bonos: [
    bonoQr.bonos[0],
    { ruta: 'Ruta Foodly', porcentaje: 5, desde: '2026-11-06', hasta: '2026-11-19', tope: 86000, total_restaurantes: 18 },
  ],
};
for (const columns of [30, 32, 42, 48]) {
  const t = renderFactura({ ...pedidoEfectivo, bono_qr: dosBonos }, { now, columns });
  const plano = sinMarcas(t);
  assert.equal(t.split('\x1E').length, 3, `un solo QR para los dos bonos (${columns} col)`);
  assert.match(plano, /GANASTE 2 BONOS VUELVE/);
  assert.match(plano.replace(/\n\s*/g, ' '), /Ruta Sincelejo: 10% del 06\/11\/2026 al 03\/12\/2026/);
  assert.match(plano.replace(/\n\s*/g, ' '), /Ruta Foodly: 5% del 06\/11\/2026 al 19\/11\/2026/);
  assert.match(plano, /Escanea y reclama tus bonos/);
  for (const linea of plano.split('\n')) {
    if (linea.includes('\x1E')) continue;
    assert.ok(linea.length <= columns, `linea de ${linea.length} > ${columns}: ${linea}`);
  }
}

// Con documento electrónico el bono va DESPUÉS del bloque fiscal y su QR, que no se toca
const fiscalConBono = sinMarcas(renderFactura({ ...tirillaFoto, bono_qr: bonoQr }, opts48));
const lineasFiscal = fiscalConBono.split('\n');
const iDoble = lineasFiscal.findIndex((l) => /^=+$/.test(l));
const iBonoFiscal = lineasFiscal.findIndex((l) => l.includes('BONO VUELVE'));
assert.ok(iDoble > 0 && iBonoFiscal > iDoble, 'el bono sale despues del bloque fiscal');
assert.ok(renderFactura({ ...tirillaFoto, bono_qr: bonoQr }, opts48).startsWith(`${renderFactura(tirillaFoto, opts48)}\n${escCut()}\n`), 'con FE la tirilla fiscal queda igual y el bono va en su recorte');
assert.equal(fiscalConBono.split('\x1E').length, 5, 'dos QR: el fiscal y el del bono');
assert.match(renderFactura({ ...tirillaFoto, bono_qr: bonoQr }, opts48), /\n{5}$/, 'conserva el avance al corte');

console.log('OK — bono con QR en recorte aparte (1 y 2 rutas, 32/48 col, tirilla intacta, con y sin FE, sin el codigo)');

// ── Lo que ve el cliente: sin la nota del mesero (Carlos, 2026-12-06) ──
// La nota es una instruccion para la cocina. En la cuenta cobrada, con y sin
// documento electronico, una cortesia o un descuento solo llevan su motivo
// (`motivo_descuento`); antes, sin motivo, la nota salia como «Motivo:».
const itemsConNotas = [
  { plato: 'Limonada', cantidad: 2, precio_unitario: 9000, descuento_porcentaje: 10, descuento_monto: 1800, comentario: 'una sin hielo', codigo: 'a1', unidad: 'UND' },
  { plato: 'Postre', cantidad: 1, precio_unitario: 6000, descuento_porcentaje: 100, descuento_monto: 6000, es_cortesia: true, comentario: 'con dos cucharas', codigo: 'b2', unidad: 'UND' },
  { plato: 'Torta', cantidad: 1, precio_unitario: 7000, descuento_porcentaje: 100, descuento_monto: 7000, es_cortesia: true, motivo_descuento: 'Cumpleanos', comentario: 'con vela', codigo: 'c3', unidad: 'UND' },
  { plato: 'Bandeja', cantidad: 1, precio_unitario: 30000, comentario: 'sin frijol', codigo: 'd4', unidad: 'UND' },
];
for (const columns of [30, 32, 42, 48]) {
  for (const fe of [undefined, feRequisitos]) {
    const cuenta = sinMarcas(renderFactura({
      tenant_nombre: 'Crokanza', nit: '64676604-3', numero_factura: 'PED-00031', mesa_nombre: 'Mesa 4', mesero: 'Ana',
      items: itemsConNotas, subtotal: 46200, total: 46200,
      pagos: [{ metodo: 'efectivo', monto: 46200, propina: 0 }], ...(fe ? { fe } : {}),
    }, { now, columns }));
    const caso = `${columns} col, ${fe ? 'con' : 'sin'} FE`;
    assert.doesNotMatch(cuenta, /sin hielo|dos cucharas|con vela|sin frijol/, `sin notas del mesero (${caso})`);
    assert.match(cuenta, /Motivo: Cumpleanos/, `el motivo de la cortesia sigue (${caso})`);
    assert.equal(cuenta.match(/\*\* CORTESIA \*\*/g)?.length, 2, `las dos cortesias (${caso})`);
  }
}

// La comanda (cocina) sigue con todas las opciones y la nota
const comandaCompleta = renderComanda({
  comanda: 31, area: 'cocina', items: [{
    nombre: 'Hamburguesa', cantidad: 1, comentario: 'sin cebolla',
    modificadores: [{ grupo: 'Termino', nombre: 'Tres cuartos', precio_extra: 0 }, { grupo: 'Extras', nombre: 'Tocineta', precio_extra: 3000 }],
  }],
}, { now, columns: 48 });
assert.match(comandaCompleta, /Termino: Tres cuartos/);
assert.match(comandaCompleta, /Extras: Tocineta$/m, 'la cocina no ve el recargo');
assert.match(comandaCompleta, /sin cebolla/);

console.log('OK — el cliente no ve la nota del mesero ni las opciones sin precio (verificacion, cuenta y fiscal, 30/32/42/48 col); la comanda si');
