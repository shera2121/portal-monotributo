/* ============================================================================
 * SERVICE WORKER — WEB PUSH NATIVO + WEB SHARE TARGET (GR ESTUDIO DIGITAL)
 * ============================================================================
 * Importado automáticamente en el Service Worker generado por vite-plugin-pwa.
 * Maneja:
 *  - Evento 'fetch' para POST /share-target (Web Share Target API en Android):
 *    extrae el archivo compartido (PDF o imagen) desde formData(), lo guarda
 *    temporalmente en Cache API y redirige (303) a la pantalla de carga de gastos.
 *  - Evento 'push': muestra notificación nativa en Android con sonido, ícono,
 *    vibración [200, 100, 200], renotify y requireInteraction.
 *  - Evento 'notificationclick': abre directamente el PDF de la factura/documento
 *    (data.pdfUrl / data.url) o la sección "Mis Documentos" de la PWA.
 */

const SHARE_TARGET_CACHE_NAME = 'gr-share-target-v1';
const SHARE_TARGET_CACHE_URL = '/__gr_shared_file__';

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'POST') return;

  let reqUrl;
  try {
    reqUrl = new URL(request.url);
  } catch {
    return;
  }

  if (reqUrl.origin !== self.location.origin || reqUrl.pathname !== '/share-target') {
    return;
  }

  event.respondWith(
    (async () => {
      try {
        const formData = await request.formData();
        let sharedFile = formData.get('file');

        // Fallback por si el SO / app envía el archivo bajo otro nombre de campo
        if (!sharedFile || typeof sharedFile.arrayBuffer !== 'function') {
          sharedFile = null;
          for (const valor of formData.values()) {
            if (valor && typeof valor === 'object' && typeof valor.arrayBuffer === 'function') {
              sharedFile = valor;
              break;
            }
          }
        }

        const textoCompartido = String(
          formData.get('text') || formData.get('title') || formData.get('url') || ''
        ).trim();

        if (sharedFile) {
          const buffer = await sharedFile.arrayBuffer();
          const fileType = sharedFile.type || 'application/octet-stream';
          const fileName = sharedFile.name || 'comprobante_whatsapp';

          const cache = await caches.open(SHARE_TARGET_CACHE_NAME);
          const headers = new Headers({
            'Content-Type': fileType,
            'X-GR-File-Name': encodeURIComponent(fileName),
            'X-GR-File-Type': fileType,
            'X-GR-File-Size': String(buffer.byteLength || 0),
            'X-GR-Shared-At': String(Date.now())
          });
          if (textoCompartido) {
            headers.set('X-GR-Share-Text', encodeURIComponent(textoCompartido.slice(0, 300)));
          }

          await cache.put(
            SHARE_TARGET_CACHE_URL,
            new Response(buffer, { status: 200, headers })
          );

          return Response.redirect('/?seccion=cargar&shared=1', 303);
        }

        return Response.redirect('/?seccion=cargar&shared=empty', 303);
      } catch {
        return Response.redirect('/?seccion=cargar&shared=error', 303);
      }
    })()
  );
});

self.addEventListener('push', (event) => {
  let payload = {};
  if (event.data) {
    try {
      payload = event.data.json();
    } catch {
      payload = { body: event.data.text() };
    }
  }

  const title = payload.title || payload.titulo || 'GR Estudio Impositivo Digital';
  const body =
    payload.body ||
    payload.mensaje ||
    payload.cuerpo ||
    'Tenés una nueva factura o documento PDF disponible para descargar.';

  const esBroadcast =
    String(payload.data?.tipo || '').toUpperCase() === 'BROADCAST' ||
    Boolean(payload.data?.tab);

  const esFacturaONc =
    !esBroadcast &&
    (Boolean(payload.data?.nroFactura || payload.data?.cae) ||
      /factura|nota\s*de\s*cr[eé]dito|\bnc\b/i.test(`${title} ${body}`));

  const mapaTabUrl = {
    inicio: '/?seccion=inicio',
    ventas: '/?seccion=ventas',
    gastos: '/?seccion=gastos',
    monotributo: '/?seccion=monotributo',
    planes: '/?seccion=planes',
    documentos: '/?seccion=documentos'
  };

  // Para Facturas y Notas de Crédito nunca abrir el PDF plano de Google Drive.
  // Para Broadcasts respetar data.tab o data.url enviados desde Novedades y Banners.
  const tabBroadcast = String(payload.data?.tab || '').trim().toLowerCase();
  const targetUrl = esBroadcast
    ? (mapaTabUrl[tabBroadcast] || payload.data?.url || payload.url || '/?seccion=inicio')
    : esFacturaONc
      ? '/?seccion=documentos'
      : payload.data?.pdfUrl ||
        payload.pdfUrl ||
        payload.data?.url ||
        payload.url ||
        '/?seccion=documentos';

  const options = {
    body,
    icon: payload.icon || '/icons/icon-192.png',
    badge: payload.badge || '/icons/icon-192.png',
    vibrate: [200, 100, 200],
    requireInteraction: true,
    silent: false,
    renotify: true,
    tag: payload.tag || payload.data?.tag || `gr-estudio-doc-${Date.now()}`,
    actions: esBroadcast
      ? [{ action: 'open_app', title: 'Abrir en GR Estudio' }]
      : [
          { action: 'open_pdf', title: 'Ver / Descargar PDF' },
          { action: 'open_app', title: 'Abrir Mis Documentos' }
        ],
    data: {
      ...(payload.data || {}),
      tipo: esBroadcast ? 'BROADCAST' : payload.data?.tipo || 'DOCUMENTO',
      tab: tabBroadcast || payload.data?.tab || '',
      url: targetUrl,
      pdfUrl: targetUrl
    }
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const notifData = event.notification?.data || {};
  const notifTexto = `${event.notification?.title || ''} ${event.notification?.body || ''}`;
  const esBroadcast =
    String(notifData.tipo || '').toUpperCase() === 'BROADCAST' ||
    Boolean(notifData.tab);
  const mapaTabUrl = {
    inicio: '/?seccion=inicio',
    ventas: '/?seccion=ventas',
    gastos: '/?seccion=gastos',
    monotributo: '/?seccion=monotributo',
    planes: '/?seccion=planes',
    documentos: '/?seccion=documentos'
  };
  const tabDest = String(notifData.tab || '').trim().toLowerCase();
  const esFacturaONc =
    !esBroadcast &&
    (Boolean(notifData.nroFactura || notifData.cae) ||
      /factura|nota\s*de\s*cr[eé]dito|\bnc\b/i.test(notifTexto));
  const rawUrl = esBroadcast
    ? (mapaTabUrl[tabDest] || notifData.url || '/?seccion=inicio')
    : event.action === 'open_app' || esFacturaONc
      ? '/?seccion=documentos'
      : notifData.pdfUrl || notifData.url || '/?seccion=documentos';

  event.waitUntil(
    (async () => {
      let targetFullUrl;
      let seccionDest = tabDest || '';
      try {
        targetFullUrl = new URL(rawUrl, self.location.origin).href;
        if (!seccionDest) {
          const parsedTarget = new URL(targetFullUrl);
          seccionDest = (parsedTarget.searchParams.get('seccion') || '').toLowerCase();
        }
      } catch {
        targetFullUrl = new URL('/?seccion=inicio', self.location.origin).href;
        seccionDest = 'inicio';
      }

      const esMismoOrigen = targetFullUrl.startsWith(self.location.origin);

      // Si es un enlace externo (ej. Google Drive / enlace de banner), abrirlo directamente
      if (!esMismoOrigen) {
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetFullUrl);
        }
        return undefined;
      }

      // Si es una ruta interna, enfocar la PWA abierta y navegar vía postMessage (+ fallback navigate)
      const windowClients = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true
      });

      for (const client of windowClients) {
        if (client.url.startsWith(self.location.origin) && 'focus' in client) {
          await client.focus();
          try {
            client.postMessage({
              type: 'GR_PUSH_NAVIGATE',
              url: targetFullUrl,
              tab: seccionDest,
              seccion: seccionDest
            });
          } catch {
            // Ignorar si no soporta postMessage
          }
          if ('navigate' in client) {
            try {
              await client.navigate(targetFullUrl);
            } catch {
              // Ignorar si el navegador restringe navigate
            }
          }
          return client;
        }
      }

      if (self.clients.openWindow) {
        return self.clients.openWindow(targetFullUrl);
      }
      return undefined;
    })()
  );
});
