# PWA y modo sin conexión

[← Volver al README](../README.md)

La app es **primero en línea**, no *offline-first*: lo que ya viste sigue ahí cuando se va la señal, y lo que publicaste sin señal se manda solo cuando vuelve. Lo que decide el servidor (como **apartar**, con stock de uno) exige conexión, y si hay un choque gana el servidor.

## Qué se guarda y qué no

```mermaid
%%{init: {"theme":"base","fontFamily":"Helvetica, Arial, sans-serif","themeVariables":{"background":"#231913","primaryColor":"#231913","primaryTextColor":"#f0e2d0","primaryBorderColor":"#8a7461","lineColor":"#8a7461","secondaryColor":"#3a2b21","tertiaryColor":"#231913","tertiaryTextColor":"#f0e2d0","textColor":"#8a7461","fontFamily":"Helvetica, Arial, sans-serif","fontSize":"15px","edgeLabelBackground":"#231913","labelBackground":"#231913","noteBkgColor":"#3a2b21","noteTextColor":"#f0e2d0","noteBorderColor":"#8a7461","actorBkg":"#231913","actorTextColor":"#f0e2d0","actorBorder":"#8a7461","actorLineColor":"#8a7461","signalColor":"#8a7461","signalTextColor":"#8a7461","labelBoxBkgColor":"#231913","labelBoxBorderColor":"#8a7461","labelTextColor":"#f0e2d0","loopTextColor":"#8a7461","activationBkgColor":"#3a2b21","activationBorderColor":"#8a7461","stateBkg":"#231913","stateLabelColor":"#f0e2d0","altBackground":"#231913","compositeBackground":"#231913","labelColor":"#f0e2d0","transitionColor":"#8a7461","transitionLabelColor":"#f0e2d0","rowOdd":"#231913","rowEven":"#2c2018","attributeBackgroundColorOdd":"#231913","attributeBackgroundColorEven":"#2c2018"},"flowchart":{"curve":"basis","padding":10},"sequence":{"mirrorActors":false,"wrap":true,"width":96,"actorMargin":18,"boxMargin":6,"messageMargin":26,"noteMargin":8,"diagramMarginX":8}}}%%
flowchart TB
  pub["Catálogo y detalle públicos"] -->|"24 h"| cache[("IndexedDB<br/>caché de lectura")]
  priv["Sesión, chat y<br/>mis anuncios"] -.->|"nunca a disco"| mem["Solo memoria"]
  form["Publicar o editar<br/>sin conexión"] -->|"Idempotency-Key"| queue[("IndexedDB<br/>cola")]
  queue -->|"vuelve la red"| api["API"]
  api -->|"409 o 403"| prob["Pendientes<br/>con problema"]
  classDef lit fill:#ff7a30,stroke:#ff7a30,color:#16100c,font-weight:bold
  class queue lit
```

| Qué | Dónde | Cuánto dura |
|---|---|---|
| Búsquedas, facetas y detalles **públicos** | IndexedDB (`relevo.query-cache`) | 24 horas; una versión nueva de la app la vacía |
| Anuncios por enviar (crear o editar) | IndexedDB (`relevo.offline-queue`) | Hasta que se envían o los descartas: una ordinaria no los borra |
| «Pendientes con problema» | IndexedDB (`relevo.problems`) | Hasta que los abres o los descartas |
| Fuentes, íconos, JS y CSS | Service worker (precaché) | Hasta la siguiente versión |
| Fotos de `/media/items/` | Service worker, caché primero | 30 días, hasta 300 |
| `GET /api/items` y `/api/items/:id` sin sesión | Service worker, red primero (4 s) | 24 horas, hasta 80 |
| Sesión, chat, `/api/me/*`, apartados, detalles con sesión | **Nunca a disco** | — |

Un detalle pedido con sesión puede ser tu propio borrador o llevar quién apartó, así que solo lo que un visitante anónimo también podría ver llega a IndexedDB. Una conversación o un plazo de apartado existen solo para las dos personas de ese apartado: tampoco se guardan.

## Publicar sin señal

1. Llenas **Vender** y tocas **Publicar**. Sin conexión, el anuncio queda en **Pendientes** (en *Lo mío*), con su `Idempotency-Key` ya generada.
2. Al volver la red (o al abrir la pestaña, o al iniciar sesión), se manda **con la misma llave**: si la primera vez sí llegó, el servidor repite su respuesta en vez de duplicar el anuncio.
3. Si el servidor lo rechaza, no se reintenta a ciegas ni se pierde: pasa a **Pendientes con problema**, con la razón en español.

| Respuesta del servidor | Qué te dice la app |
|---|---|
| `409 version_conflict` | «Alguien editó este anuncio antes de que se enviara tu cambio. Se quedó la versión del servidor» (con **Abrir anuncio**) |
| `409 invalid_state` | El anuncio cambió de estado (por ejemplo, alguien lo apartó) y ya no se puede editar |
| `403` | Ya no tienes permiso para modificar o publicar este anuncio |
| `404` | Este anuncio ya no existe |
| `400` | El servidor no aceptó los datos: descártalo y vuelve a capturarlo |
| `429` | Va más despacio de lo que permite el servidor: se reintenta luego, el anuncio sigue en espera |
| `5xx` o sin red | Sigue en espera; se reintenta |

## El service worker

Generado por Workbox (`generateSW`): no hay código de worker que mantener. Precachea el cascarón y las fuentes, responde las navegaciones con `index.html` (menos `/api/` y `/media/`) y solo cachea tres cosas en ejecución: las fotos del catálogo, las siluetas de apoyo y las lecturas públicas del catálogo. **Nada autenticado** coincide con una regla: ni `/api/me/*`, ni `/api/auth/*`, ni nada con token o que use un método de escritura.

**Actualización con tu permiso.** La versión nueva espera hasta que toques **Actualizar** en «Hay una versión nueva», para no recargar un formulario abierto bajo tus manos. Una app instalada rara vez se recarga, así que busca versión nueva cada hora.

## Instalar

| Dónde | Cómo |
|---|---|
| Android (Chrome) | `/instalar` guarda el evento `beforeinstallprompt` y abre el diálogo con **Instalar 2V**. En otro navegador, ofrece **Abrir en Chrome** |
| iPhone (Safari) | `/instalar` guía paso a paso: Compartir, Ver más, Agregar a Inicio y Agregar |
| Escritorio (Chrome) | También se puede instalar |

El manifiesto declara `display: standalone`, orientación vertical, fondo y color de tema de la noche (`#16100c`), íconos de 192 y 512 px (uno *maskable*) y dos capturas reales para el diálogo de Android.

## Lo que no se ha verificado

La instalación en iOS y Android reales, un ciclo real de «versión nueva» del service worker y el contraste (se cuidó por *tokens*, pero `axe` no lo mide en jsdom). Está dicho en los límites del ADR del servidor.
