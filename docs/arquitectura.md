# Arquitectura del cliente

[← Volver al README](../README.md) · Hermano: [servidor](https://github.com/JbryanH187/2V-second-chance-server)

## Carga

```mermaid
%%{init: {"theme":"base","fontFamily":"Helvetica, Arial, sans-serif","themeVariables":{"background":"#231913","primaryColor":"#231913","primaryTextColor":"#f0e2d0","primaryBorderColor":"#8a7461","lineColor":"#8a7461","secondaryColor":"#3a2b21","tertiaryColor":"#231913","tertiaryTextColor":"#f0e2d0","textColor":"#8a7461","fontFamily":"Helvetica, Arial, sans-serif","fontSize":"15px","edgeLabelBackground":"#231913","labelBackground":"#231913","noteBkgColor":"#3a2b21","noteTextColor":"#f0e2d0","noteBorderColor":"#8a7461","actorBkg":"#231913","actorTextColor":"#f0e2d0","actorBorder":"#8a7461","actorLineColor":"#8a7461","signalColor":"#8a7461","signalTextColor":"#8a7461","labelBoxBkgColor":"#231913","labelBoxBorderColor":"#8a7461","labelTextColor":"#f0e2d0","loopTextColor":"#8a7461","activationBkgColor":"#3a2b21","activationBorderColor":"#8a7461","stateBkg":"#231913","stateLabelColor":"#f0e2d0","altBackground":"#231913","compositeBackground":"#231913","labelColor":"#f0e2d0","transitionColor":"#8a7461","transitionLabelColor":"#f0e2d0","rowOdd":"#231913","rowEven":"#2c2018","attributeBackgroundColorOdd":"#231913","attributeBackgroundColorEven":"#2c2018"},"flowchart":{"curve":"basis","padding":10},"sequence":{"mirrorActors":false,"wrap":true,"width":96,"actorMargin":18,"boxMargin":6,"messageMargin":26,"noteMargin":8,"diagramMarginX":8}}}%%
flowchart TB
  tel["Teléfono o navegador"] --> sw["Service worker<br/>fuentes, íconos y fotos"]
  tel --> app["React 19 y React Router"]
  app -->|"/api y /media"| nginx["nginx del contenedor"]
  nginx --> api["API del servidor"]
  app --> idb[("IndexedDB<br/>caché y cola")]
  classDef lit fill:#ff7a30,stroke:#ff7a30,color:#16100c,font-weight:bold
  class app lit
```

Cada pantalla es un módulo con carga perezosa (`lazy: () => import(…)` en `src/app/routes.tsx`): Vite emite un *chunk* por ruta, así que la portada no paga el formulario de venta ni el chat. El HTML pinta el fondo antes que el JavaScript, y un guion mínimo en `index.html` aplica el tema recordado antes del primer pintado para que el día nunca parpadee en noche.

## Mapa de rutas

```mermaid
%%{init: {"theme":"base","fontFamily":"Helvetica, Arial, sans-serif","themeVariables":{"background":"#231913","primaryColor":"#231913","primaryTextColor":"#f0e2d0","primaryBorderColor":"#8a7461","lineColor":"#8a7461","secondaryColor":"#3a2b21","tertiaryColor":"#231913","tertiaryTextColor":"#f0e2d0","textColor":"#8a7461","fontFamily":"Helvetica, Arial, sans-serif","fontSize":"15px","edgeLabelBackground":"#231913","labelBackground":"#231913","noteBkgColor":"#3a2b21","noteTextColor":"#f0e2d0","noteBorderColor":"#8a7461","actorBkg":"#231913","actorTextColor":"#f0e2d0","actorBorder":"#8a7461","actorLineColor":"#8a7461","signalColor":"#8a7461","signalTextColor":"#8a7461","labelBoxBkgColor":"#231913","labelBoxBorderColor":"#8a7461","labelTextColor":"#f0e2d0","loopTextColor":"#8a7461","activationBkgColor":"#3a2b21","activationBorderColor":"#8a7461","stateBkg":"#231913","stateLabelColor":"#f0e2d0","altBackground":"#231913","compositeBackground":"#231913","labelColor":"#f0e2d0","transitionColor":"#8a7461","transitionLabelColor":"#f0e2d0","rowOdd":"#231913","rowEven":"#2c2018","attributeBackgroundColorOdd":"#231913","attributeBackgroundColorEven":"#2c2018"},"flowchart":{"curve":"basis","padding":10},"sequence":{"mirrorActors":false,"wrap":true,"width":96,"actorMargin":18,"boxMargin":6,"messageMargin":26,"noteMargin":8,"diagramMarginX":8}}}%%
flowchart TB
  home["/"] --> buscar["/buscar"]
  buscar --> art["/articulo/:id"]
  home --> art
  art -->|"Apartar"| chat["/chat/:id"]
  art -.->|"sin sesión"| entrar["/entrar"]
  vender["/vender"] --> mine["/mis-anuncios"]
  mine --> chat
  mine --> editar["…/:id/editar"]
  classDef lit fill:#ff7a30,stroke:#ff7a30,color:#16100c,font-weight:bold
  class chat lit
```

| Ruta | Pantalla | Pide sesión |
|---|---|---|
| `/` | Portada: piezas destacadas y «Acaban de llegar» | no |
| `/buscar` | Catálogo con búsqueda, filtros y «Quizá quisiste decir…» | no |
| `/articulo/:id` | El artículo, su historia y **Apartar** | no (apartar pide entrar) |
| `/instalar` | Cómo instalar la PWA | no |
| `/entrar` | Entrar | no |
| `/vender` | Publicar: una pregunta por pantalla, empieza con la foto | sí |
| `/mis-anuncios` | Lo mío: lo que vendo y lo que aparté (`?ver=aparte`) | sí |
| `/mis-anuncios/:id/editar` | Editar un anuncio | sí |
| `/chat/:conversationId` | Chat y cita con la otra persona | sí |

## Datos del servidor

Todo pasa por un solo cliente HTTP (`src/api/client.ts`): pone el *Bearer*, tipa los errores (`ApiError` con `status`, `code` y `retryAfter`) y trata la sesión vencida (`401`) en un solo lugar. Un `429` no se lee como un rechazo del dato: la pantalla lo dice con palabras y el mensaje queda ahí para reintentar con la misma `Idempotency-Key`.

- **Búsqueda.** La URL es el único almacén de los filtros (`useSearchState`). El texto espera 300 ms antes de buscar; cada cambio reemplaza la entrada del historial, así que «Atrás» sale del catálogo en vez de recorrer cada tecla.
- **Sesión.** El token vive en memoria y se copia a `sessionStorage`: recargar conserva la sesión de la pestaña, y cerrarla la termina. Nunca va a `localStorage`. Al terminar una sesión, `clearSessionCache` olvida lo privado.
- **Chat.** Se consulta cada 4 s, solo con la pestaña visible y con conexión, pidiendo únicamente lo posterior al último mensaje. Los mensajes viven en la memoria del componente: **nada de una conversación se escribe a disco**. Un mensaje que no salió muestra «No se envió. Tocar para reintentar» y reintenta con la misma llave, así que el servidor nunca lo publica dos veces.
- **Lo mío.** La lista de conversaciones se refresca cada 15 s mientras hay conexión y la pestaña está a la vista; el punto junto a «Lo mío» avisa de lo no leído.
- **Apartar.** Es la única acción que exige red: con stock de uno, decide el servidor. Si responde `409`, la pantalla se actualiza y dice «El apartado ya no está vigente».

## Pantalla por pantalla, con intención

- **Una cosa por pantalla.** La portada convence; buscar, vender y conversar son herramientas y no estorban.
- **Vender** pregunta una cosa a la vez (foto, qué es, cómo está, cuánto pides y, si es ropa, los datos de la prenda). La foto se reduce en el navegador (lado más largo de 1600 px, bajo 4 MB) antes de subirla.
- **Apartar** es la única escena con autoría de movimiento: la pieza se apaga un instante, el trazo de la V la cruza y queda encendida detrás; el botón se comprime hasta volverse la cuenta regresiva. Con movimiento reducido, todo queda en su estado final.

## Pruebas

`npm test` corre Vitest con jsdom y MSW. No necesita API, base ni red. Cubre la portada, la búsqueda y su URL, el artículo y el apartado, el chat (lectura, cursor, envío, cita, cierre y que nada privado llega al disco), vender y editar, la cola sin conexión y sus conflictos, la caché persistida, la actualización de la PWA, el tema y las respuestas `429`; varias pantallas pasan además un recorrido con `axe-core`. Lo que **no** mide jsdom (contraste, foco real del `<dialog>`, instalación en iOS y Android) está dicho con honestidad en el [ADR del servidor](https://github.com/JbryanH187/2V-second-chance-server/blob/main/ADR.md#límites-conocidos-y-lo-que-no-se-verificó).
