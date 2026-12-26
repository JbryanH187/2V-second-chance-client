<a id="top"></a>

<div align="center">

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/assets/banner.png">
  <img width="100%" alt="2V · Second Chance, cliente: la V se dibuja, su segundo trazo se enciende en brasa y aparece el lema «Lo bueno merece otra vida»" src="docs/assets/banner.webp">
</picture>

<h1>2V · Second Chance <sub>cliente</sub></h1>

<p><strong><em>Lo bueno merece otra vida, viejo.</em></strong><br/>
La app que se instala como cualquier otra: noche cálida por defecto, busca aunque escribas «samsumg» y sigue contigo sin señal.</p>

<p>
<img src="https://img.shields.io/badge/React-19%20%C2%B7%20Vite-b9a48e?style=for-the-badge&labelColor=16100c" alt="React 19 y Vite">
<img src="https://img.shields.io/badge/TypeScript-5.9-b9a48e?style=for-the-badge&labelColor=16100c" alt="TypeScript 5.9">
<img src="https://img.shields.io/badge/tests-Vitest%20%C2%B7%20Testing%20Library-b9a48e?style=for-the-badge&labelColor=16100c" alt="Tests con Vitest y Testing Library">
<img src="https://img.shields.io/badge/PWA-instalable%20y%20sin%20conexi%C3%B3n-b9a48e?style=for-the-badge&labelColor=16100c" alt="PWA instalable y con modo sin conexión">
<img src="https://img.shields.io/badge/Docker-imagen%20con%20nginx-b9a48e?style=for-the-badge&labelColor=16100c" alt="Docker: imagen con nginx">
</p>

<p>
<a href="https://github.com/JbryanH187/2V-second-chance-server"><strong>Servidor (API)</strong></a> &bull;
<a href="#arranque"><strong>Arranque</strong></a> &bull;
<a href="docs/arquitectura.md"><strong>Arquitectura</strong></a> &bull;
<a href="docs/pwa-y-sin-conexion.md"><strong>PWA y sin conexión</strong></a> &bull;
<a href="docs/diseno.md"><strong>Identidad</strong></a> &bull;
<a href="docs/"><strong>Todos los docs</strong></a>
</p>

</div>

**2V · Second Chance** es un lugar para comprar y vender cosas buenas que ya tuvieron una vida. Este repositorio es el **cliente**: una PWA hecha para el teléfono en una mano, muchas veces de noche. Necesita una API; la del [servidor](https://github.com/JbryanH187/2V-second-chance-server) se levanta con un comando.

<div align="center">
<img width="100%" alt="Cuatro pantallas de la app en teléfono: inicio, búsqueda con un error de tipeo, un artículo y un artículo apartado con su cita acordada" src="docs/assets/phones-1.webp">
<img width="100%" alt="Cuatro pantallas más: chat con una cita aceptada, vender, instalar la PWA y el tema día arena" src="docs/assets/phones-2.webp">
</div>

<div align="center">
<img width="100%" alt="La portada en una pantalla de escritorio: «Lo bueno merece otra vida» sobre una cámara, con la navegación arriba a la derecha" src="docs/assets/desktop.webp">
</div>

## Cómo está armado el jale

El navegador habla con **un solo origen**: nginx sirve la PWA y le pasa `/api` y `/media` a la API. El estado del servidor lo maneja TanStack Query; lo que se puede ver sin conexión se guarda en IndexedDB.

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

| Pieza | Con qué |
|---|---|
| Interfaz | React 19 y React Router 8, una ruta por módulo (carga perezosa: la portada no paga el formulario ni el chat) |
| Datos | TanStack Query con caché persistida en IndexedDB y una cola de anuncios sin enviar |
| PWA | `vite-plugin-pwa` (Workbox, `generateSW`), con aviso «Hay una versión nueva» y actualización solo cuando tú lo decides |
| Estilos | CSS propio con *tokens* (noche por defecto y día arena), fuentes autoalojadas |
| Pruebas | Vitest, Testing Library, MSW para simular la API y `axe-core` para accesibilidad |

### Por dónde te mueves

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

La búsqueda vive en la URL (`/buscar?q=samsumg&category=phones`), así que se puede compartir y «Atrás» no recorre cada tecla. Los enlaces viejos de `/?q=…` redirigen a `/buscar`. Las rutas con candado (`/vender`, `/mis-anuncios`, `/chat/:id`) piden sesión y regresan a donde ibas.

<a id="arranque"></a>

## Ámonos recio

Necesitas Node 22 y **una API andando** en `localhost:3000`. La forma más corta es el [servidor](https://github.com/JbryanH187/2V-second-chance-server):

```bash
# 1. La API, con su base y 1,000 artículos de muestra
git clone https://github.com/JbryanH187/2V-second-chance-server.git
cd 2V-second-chance-server && docker compose up --build -d db api

# 2. Este cliente, con recarga y con el proxy de Vite apuntando a la API
git clone https://github.com/JbryanH187/2V-second-chance-client.git
cd 2V-second-chance-client
npm ci
npm run dev
```

**Y ya quedó. Abre <http://localhost:5173>.** Entra con `comprador` / `comprador` (es la demo; todas las contraseñas de muestra son iguales al usuario).

Si la API está en otro lado: `VITE_API_PROXY=http://mi-api:3000 npm run dev`.

### O todo junto, desde el servidor

`docker compose up --build` en el [repositorio del servidor](https://github.com/JbryanH187/2V-second-chance-server) construye **esta** imagen (nginx con la PWA) y la pone junto a la API y la base: <http://localhost:8090>.

### La imagen de este repo

```bash
docker build -t 2v-web .
docker run --rm -p 8090:80 2v-web          # nginx resuelve «api» por el DNS de Docker
```

`nginx` sirve la PWA, le pasa `/api` y `/media` a un servicio llamado `api` (por eso funciona dentro del compose del servidor) y trata distinto lo que no debe quedarse en caché: `index.html`, `sw.js` y el manifiesto siempre se revalidan, y `/assets/*` (con hash) dura un año.

## Comandos

| Comando | Qué hace |
|---|---|
| `npm run dev` | Vite en `:5173`, con proxy a la API |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Vitest: no necesita API ni red (MSW responde por ella) |
| `npm run build` | Verifica tipos y construye en `dist/`, con el service worker |
| `npm run preview` | Sirve lo construido |
| `npm run icons` | Regenera los íconos de la PWA desde la V |

## Pa’ traerla en el teléfono

En Android (Chrome) la pantalla `/instalar` abre el diálogo del sistema con un toque. En iPhone, un teléfono animado te lleva de la mano: Compartir, Ver más, Agregar a Inicio y Agregar. Es gratis y no pasa por ninguna tienda. Cómo funciona por dentro, en [docs/pwa-y-sin-conexion.md](docs/pwa-y-sin-conexion.md).

## Variables

| Variable | Por defecto | Para qué |
|---|---|---|
| `VITE_API_PROXY` | `http://localhost:3000` | Solo en desarrollo: a dónde manda Vite `/api` y `/media` |

No hay más: en producción todo es el mismo origen. La versión de la app (`package.json`) es el *buster* de la caché persistida: súbela cuando cambie la forma de lo que se guarda y cada dispositivo empieza limpio.

## Más

- [Arquitectura del cliente](docs/arquitectura.md): carga, caché, sesión y chat.
- [PWA y modo sin conexión](docs/pwa-y-sin-conexion.md): qué se guarda, qué nunca, y qué pasa cuando el servidor rechaza algo que mandaste sin señal.
- [Identidad](docs/diseno.md): la V, el color 60-30-10 y por qué solo una cosa está encendida.

## Licencias

Las fotos de muestra son del [servidor](https://github.com/JbryanH187/2V-second-chance-server) y vienen de Wikimedia Commons con licencias libres; sus créditos están allá. Las tipografías (Bricolage Grotesque, Plus Jakarta Sans e Instrument Serif) se sirven desde paquetes de Fontsource.

---

<div align="center"><sub><strong>Hecho a lo sinaloense: con calma, con ganas y sin hacerle al cuento.</strong><br/>¿Algo no te quedó claro? Abre un <em>issue</em> y lo platicamos.</sub></div>
