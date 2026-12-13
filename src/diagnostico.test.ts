import { describe, expect, it } from 'vitest';
import { armarDiagnostico, macSegunNavegador, nombreNavegador, type DatosDiagnostico } from './diagnostico';
import { VERSION } from './version';

// User agents reales de una Mac con Monterey.
const SAFARI_15_0 =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.0 Safari/605.1.15';
const SAFARI_15_6 =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.6.1 Safari/605.1.15';
const FIREFOX_115 = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:115.0) Gecko/20100101 Firefox/115.0';
const CHROME =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const EDGE = CHROME + ' Edg/120.0.2210.91';
const FIREFOX_LINUX = 'Mozilla/5.0 (X11; Linux x86_64; rv:115.0) Gecko/20100101 Firefox/115.0';
const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 15_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.0 Mobile/15E148 Safari/604.1';

/** Datos completos, con los campos de la Fase 5. */
function datos(): DatosDiagnostico {
  return {
    version: VERSION,
    fecha: new Date(2026, 11, 13, 9, 5),
    agenteUsuario: SAFARI_15_6,
    pantalla: { ancho: 1440, alto: 900, relacionPixeles: 2 },
    vista: { ancho: 1440, alto: 789 },
    pantallaCompleta: true,
    camara: {
      estado: 'encendida',
      simd: false,
      webgl2: true,
      procesadorPedido: 'CPU',
      procesadorActivo: 'CPU',
      resolucionPedida: 640,
      video: { ancho: 640, alto: 480 },
      cuadrosPorSegundo: 16.43,
      msPorCuadro: 47.6,
      distanciaCm: 57.2,
      parpadeoPorcentaje: 3.46,
      medianaApertura: 0.28,
      umbralParpadeo: 0.088,
      aperturaPorOjo: { a: 0.28, b: 0.265 },
    },
    parpadeo: { umbralPorFila: [0.12, 0.11, 0.07], descartadosCalibracion: [0, 0, 3, 0, 2, 0, 8, 12, 10] },
    calibracion: {
      fecha: new Date(2026, 11, 12, 18, 40).toISOString(),
      pantalla: { ancho: 1440, alto: 900 },
      errorEstimadoPx: 85.3,
      rehechos: 2,
    },
    modelo: { ojo: 'promedio', cuadratico: false, cabeza: false, lambda: 0.1 },
    mapa: {
      origen: 'medicion',
      fecha: new Date(2026, 11, 12, 18, 45).toISOString(),
      corrimiento: { x: 40, y: 60 },
      sigma: { x: 30, y: 45 },
      tamanoMinimo: { x: 200, y: 300 },
      celda: { ancho: 453, alto: 240 },
      veredicto: { x: 'bien', y: 'mal' },
      veredictoCelda: ['bien', 'bien', 'justo', 'bien', 'bien', 'bien', 'mal', null, 'justo'],
    },
    sigma: { cruda: { x: 50, y: 48 }, filtrada: { x: 30.4, y: 29.6 } },
    margen: { x: 36, y: 35 },
    umbralSaltoPx: 120,
    deriva: { base: { x: 12.4, y: -7.6 }, auto: { x: -0.3, y: 3 }, sugerirRecentrar: false, medianaErrorUltimas: 0.123 },
    ajustes: {
      tiempoMiradaMs: 1500,
      esperaMs: 1000,
      toleranciaMs: 300,
      confirmacion: 'despues',
      reforzar: true,
      tablero: 'completo',
      dwell: 'clasico',
      suavizado: 'agil',
      correccionAuto: false,
      pasoAPaso: true,
      sonido: true,
      sensibilidadSonido: 'media',
    },
    modoMouse: 'no',
    voz: { nombre: 'Diego', idioma: 'es-AR' },
    vocesLocales: 3,
    vocesEnLineaOcultas: 5,
    ajustesGuardados: true,
    contadores: {
      selecciones: 42, meEquivoque: 2, carasPerdidas: 5, recentrados: 3,
      minutosDeUso: 25, sugerenciasRecentrar: 1, correccionesDeshechas: 0, sonidosDetectados: 1,
    },
    ultimoError: null,
  };
}

/** Rutas de los campos de texto de unos datos (los demás son números, sí/no o fechas). */
function camposDeTexto(x: unknown, ruta = ''): string[] {
  if (typeof x === 'string') return [ruta];
  if (x !== null && typeof x === 'object' && !(x instanceof Date)) {
    return Object.entries(x).flatMap(([clave, valor]) => camposDeTexto(valor, ruta ? `${ruta}.${clave}` : clave));
  }
  return [];
}

describe('armarDiagnostico', () => {
  it('arma el texto por secciones, con los números en castellano', () => {
    expect(armarDiagnostico(datos())).toBe(
      [
        'Diagnóstico del comunicador por mirada',
        'Versión: 0.2.0',
        'Fecha: 13/12/2026 09:05',
        '',
        '[Navegador y pantalla]',
        'Navegador: Safari 15.6.1',
        'macOS: 10.15.7 según el navegador (puede no ser la real: mirar en Acerca de esta Mac)',
        'Pantalla: 1440 × 900 · relación de píxeles 2',
        'Vista: 1440 × 789',
        'Pantalla completa: sí',
        '',
        '[Cámara y rendimiento]',
        'Cámara: encendida',
        'SIMD: no',
        'WebGL2: sí',
        'Procesador: pedido CPU · activo CPU',
        'Resolución pedida: 640 px de ancho',
        'Video: 640 × 480',
        'Cuadros por segundo: 16,4',
        'Ms por cuadro: 48',
        'Distancia estimada: 57 cm',
        'Cuadros con parpadeo: 3,5 %',
        'Apertura de ojos: mediana 0,280 · umbral de parpadeo 0,088',
        'Apertura por ojo: A 0,280 · B 0,265',
        '',
        '[Parpadeo]',
        'Umbral por fila: 0,120 · 0,110 · 0,070',
        'Descartados al calibrar (%): 0 · 0 · 3 / 0 · 2 · 0 / 8 · 12 · 10',
        '',
        '[Precisión]',
        'Calibración: 12/12/2026 18:40 · error estimado 85 px · puntos rehechos 2 · pantalla 1440 × 900',
        'Modelo: promedio de los dos ojos · lineal · sin cabeza · λ 0,1',
        'Mapa (medido 12/12 18:45): horizontal corrimiento 40 · dispersión 30 · mínimo 200 de 453 px → bien',
        'Mapa (medido 12/12 18:45): vertical corrimiento 60 · dispersión 45 · mínimo 300 de 240 px → mal',
        'Celdas: bien bien justo / bien bien bien / mal — justo',
        'Dispersión: cruda 50 · 48 · filtrada 30 · 30 · margen 36 · 35 · salto 120 px',
        'Recentrado: x 12 px · y -8 px',
        'Corrección automática aprendida: x 0 px · y 3 px',
        'Sugerir recentrar: no (mediana de las últimas 3: 0,12 de celda)',
        '',
        '[Ajustes]',
        'Tiempo de mirada: 1,5 s',
        'Espera después de elegir: 1 s',
        'Tolerancia: 300 ms',
        'Confirmación: después de decirla',
        'Reforzar mirando de nuevo: sí',
        'Tablero: completo (3×3)',
        'Selección: clásica',
        'Suavizado: ágil',
        'Corrección automática: no',
        'Calibrar paso a paso: sí',
        'Mouse: no',
        'Confirmar con un sonido: sí',
        'Sensibilidad del sonido: media',
        'Voz: Diego (es-AR)',
        'Voces locales: 3 · ocultas en línea: 5',
        'Ajustes guardados en esta computadora: sí',
        '',
        '[Contadores]',
        'Selecciones: 42',
        '«No, me equivoqué»: 2',
        'Caras perdidas por más de 1 s: 5',
        'Recentrados: 3',
        'Minutos de uso: 25',
        'Sugerencias de recentrar: 1',
        'Correcciones deshechas: 0',
        'Sonidos detectados: 1',
        '',
        '[Errores]',
        'Último error: ninguno',
      ].join('\n'),
    );
  });

  it('decimales cortos para segundos y relación de píxeles', () => {
    const d = datos();
    d.pantalla.relacionPixeles = 1.25;
    d.ajustes.esperaMs = 1250;
    d.ajustes.confirmacion = 'antes';
    const texto = armarDiagnostico(d);
    expect(texto).toContain('relación de píxeles 1,25');
    expect(texto).toContain('Espera después de elegir: 1,25 s');
    expect(texto).toContain('Confirmación: antes de decirla');
  });

  it('lo que todavía no se sabe dice que falta', () => {
    const d = datos();
    d.agenteUsuario = FIREFOX_LINUX;
    d.camara = {
      ...d.camara,
      simd: null,
      procesadorActivo: null,
      video: null,
      cuadrosPorSegundo: null,
      msPorCuadro: null,
      distanciaCm: null,
      parpadeoPorcentaje: null,
      medianaApertura: null,
      umbralParpadeo: null,
      aperturaPorOjo: null,
    };
    d.parpadeo = { umbralPorFila: null, descartadosCalibracion: [] };
    d.calibracion = null;
    d.modelo = null;
    d.mapa = null;
    d.sigma = { cruda: null, filtrada: null };
    d.umbralSaltoPx = null;
    d.deriva.medianaErrorUltimas = null;
    d.voz = null;
    const texto = armarDiagnostico(d);
    for (const linea of [
      'macOS: sin dato',
      'SIMD: sin dato',
      'Procesador: pedido CPU · activo sin dato',
      'Video: sin dato',
      'Cuadros por segundo: sin dato',
      'Ms por cuadro: sin dato',
      'Cuadros con parpadeo: sin dato',
      'Apertura de ojos: mediana sin dato · umbral de parpadeo sin dato',
      'Distancia estimada: sin dato',
      'Apertura por ojo: sin dato',
      'Umbral por fila: sin dato',
      'Descartados al calibrar (%): sin dato',
      'Calibración: sin calibrar',
      'Modelo: sin calibrar',
      'Mapa: sin medir',
      'Dispersión: cruda sin dato · filtrada sin dato · margen 36 · 35 · salto sin dato',
      'Sugerir recentrar: no (mediana de las últimas 3: sin dato)',
      'Voz: ninguna',
    ]) {
      expect(texto.split('\n')).toContain(linea);
    }
  });

  it('con la cámara apagada lo dice en cada dato de la cámara, en lugar de «sin dato»', () => {
    const d = datos();
    d.camara = {
      ...d.camara,
      estado: 'apagada',
      simd: null,
      procesadorActivo: null,
      video: null,
      cuadrosPorSegundo: null,
      msPorCuadro: null,
      distanciaCm: null,
      parpadeoPorcentaje: null,
      medianaApertura: null,
      umbralParpadeo: null,
      aperturaPorOjo: null,
    };
    const lineas = armarDiagnostico(d).split('\n');
    for (const linea of [
      'Cámara: apagada',
      'SIMD: cámara apagada',
      'WebGL2: sí',
      'Procesador: pedido CPU · activo cámara apagada',
      'Video: cámara apagada',
      'Cuadros por segundo: cámara apagada',
      'Ms por cuadro: cámara apagada',
      'Distancia estimada: cámara apagada',
      'Cuadros con parpadeo: cámara apagada',
      'Apertura de ojos: cámara apagada',
      'Apertura por ojo: cámara apagada',
    ]) {
      expect(lineas).toContain(linea);
    }
  });

  it('el mapa de la calibración, la selección que acumula, «Solo Sí / No» y el mouse con ruido', () => {
    const d = datos();
    if (d.mapa) d.mapa.origen = 'calibracion';
    d.ajustes = { ...d.ajustes, dwell: 'acumula', tablero: 'sino', suavizado: 'ventana' };
    d.modoMouse = 'inestable';
    d.modelo = { ojo: 'b', cuadratico: true, cabeza: true, lambda: 1 };
    const lineas = armarDiagnostico(d).split('\n');
    expect(lineas).toContain('Celdas: bien bien justo / bien bien bien / mal — justo');
    expect(lineas.some((l) => l.startsWith('Mapa (de la calibración 12/12 18:45): horizontal'))).toBe(true);
    for (const linea of [
      'Selección: acumula',
      'Tablero: solo Sí / No',
      'Suavizado: para mirada inestable (ventana)',
      'Mouse con ruido: inestable',
      'Modelo: solo el ojo izquierdo (B) · cuadrático · con cabeza · λ 1',
    ]) {
      expect(lineas).toContain(linea);
    }
    expect(armarDiagnostico({ ...datos(), modoMouse: 'sin-ruido' })).toContain('Mouse: sin ruido');
  });

  it('sin los ajustes de la Fase 5, sus líneas no aparecen', () => {
    const d = datos();
    delete d.ajustes.sonido;
    delete d.ajustes.sensibilidadSonido;
    delete d.contadores.sonidosDetectados;
    const texto = armarDiagnostico(d);
    for (const etiqueta of ['Confirmar con un sonido', 'Sensibilidad', 'Sonidos detectados']) {
      expect(texto).not.toContain(etiqueta);
    }
    expect(texto).toContain('Corrección automática aprendida: x 0 px · y 3 px');
  });

  it('una fecha de calibración ilegible no rompe nada', () => {
    const d = datos();
    if (d.calibracion) d.calibracion.fecha = 'cualquier cosa';
    expect(armarDiagnostico(d)).toContain('Calibración: sin dato · error estimado 85 px');
  });

  it('el último error queda en una sola línea', () => {
    const texto = armarDiagnostico({ ...datos(), ultimoError: 'No se pudo\n   abrir la cámara ' });
    expect(texto.endsWith('Último error: No se pudo abrir la cámara')).toBe(true);
  });

  it('no tiene campos de frases: los únicos textos son nombres técnicos o valores fijos', () => {
    // Si hace falta otro campo de texto, que sea técnico: nunca lo que se dijo o se eligió.
    const conError = { ...datos(), ultimoError: 'NotAllowedError' };
    expect(camposDeTexto(conError).sort()).toEqual([
      'agenteUsuario',
      'ajustes.confirmacion',
      'ajustes.dwell',
      'ajustes.sensibilidadSonido',
      'ajustes.suavizado',
      'ajustes.tablero',
      'calibracion.fecha',
      'camara.estado',
      'camara.procesadorActivo',
      'camara.procesadorPedido',
      'mapa.fecha',
      'mapa.origen',
      'mapa.veredicto.x',
      'mapa.veredicto.y',
      ...[0, 1, 2, 3, 4, 5, 6, 8].map((n) => `mapa.veredictoCelda.${n}`),
      'modelo.ojo',
      'modoMouse',
      'ultimoError',
      'version',
      'voz.idioma',
      'voz.nombre',
    ]);
  });

  it('la versión es de la forma x.y.z', () => {
    expect(VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });
});

describe('nombreNavegador', () => {
  it('Safari 15 y Firefox 115', () => {
    expect(nombreNavegador(SAFARI_15_0)).toBe('Safari 15.0');
    expect(nombreNavegador(SAFARI_15_6)).toBe('Safari 15.6.1');
    expect(nombreNavegador(FIREFOX_115)).toBe('Firefox 115');
  });

  it('Chrome y Edge no se confunden con Safari', () => {
    expect(nombreNavegador(CHROME)).toBe('Chrome 120');
    expect(nombreNavegador(EDGE)).toBe('Edge 120');
  });

  it('si no lo reconoce devuelve el user agent entero', () => {
    expect(nombreNavegador('Navegador raro/1.0')).toBe('Navegador raro/1.0');
  });
});

describe('macSegunNavegador', () => {
  const aviso = 'según el navegador (puede no ser la real: mirar en Acerca de esta Mac)';

  it('Safari dice 10.15.7 y Firefox 10.15, con el aviso de que puede no ser la real', () => {
    expect(macSegunNavegador(SAFARI_15_0)).toBe(`10.15.7 ${aviso}`);
    expect(macSegunNavegador(FIREFOX_115)).toBe(`10.15 ${aviso}`);
  });

  it('fuera de una Mac devuelve null', () => {
    expect(macSegunNavegador(FIREFOX_LINUX)).toBeNull();
    expect(macSegunNavegador(IPHONE)).toBeNull();
  });
});
