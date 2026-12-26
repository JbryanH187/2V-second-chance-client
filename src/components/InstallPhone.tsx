import type { ReactNode } from "react";
import { Mark } from "./Mark";

/*
 * The iPhone of the tutorial. Every position comes from a real recording on an iPhone 14 (390 x 844 points), so what
 * moves here is where the finger will find it. Labels follow the language of the phone, not the one of 2V.
 */
export const IOS_LABELS = {
  es: {
    more: "Ver más", less: "Ver menos", home: "Agregar a Inicio", add: "Agregar", web: "Abrir como app web", edit: "Editar acciones",
    options: "Opciones", apps: ["AirDrop", "Mensajes", "Mail", "Notas"], quick: ["Copiar", "Marcador", "Leer luego"],
    list: ["Agregar a lista de lectura", "Agregar a marcadores", "Buscar en la página"], rest: ["Marcación", "Imprimir", "Abrir en Safari"],
    note: "Se agregará un ícono a tu pantalla de inicio para que puedas acceder rápidamente a este sitio web.",
  },
  en: {
    more: "View More", less: "View Less", home: "Add to Home Screen", add: "Add", web: "Open as Web App", edit: "Edit Actions",
    options: "Options", apps: ["AirDrop", "Messages", "Mail", "Notes"], quick: ["Copy", "Bookmark", "Read Later"],
    list: ["Add to Reading List", "Add Bookmark to…", "Find on Page"], rest: ["Markup", "Print", "Open in Safari"],
    note: "An icon will be added to your Home Screen so you can quickly access this website.",
  },
};
export type IosLabels = (typeof IOS_LABELS)["es"];

const G = {
  share: <path d="M8 9.500H6.500V20.500h11V9.500H16M12 14.500V3.500M8.700 6.500 12 3.200l3.300 3.300" />,
  reload: <path d="M18.500 13a6.700 6.700 0 1 1-2.200-5.800L18 8.800M18.300 4.500v4.600h-4.600" />,
  compass: <><circle cx="12" cy="12" r="8.500" /><path d="m15.800 8.200-2.300 5.300-5.300 2.300 2.300-5.300z" /></>,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  back: <path d="m14.500 5-7 7 7 7" />,
  reader: <><rect x="5" y="4.500" width="14" height="10" rx="2" /><path d="M8 8h8M8 11h5M6 19h12" /></>,
  copy: <><path d="M9 7V4.500h6l4 4V17h-4" /><path d="M5 7.500h6l4 4v9H5z" /></>,
  book: <path d="M12 6.500C10 5 6.500 5 4 5.500v12.500c2.500-.500 6-.500 8 1 2-1.500 5.500-1.500 8-1V5.500c-2.500-.500-6-.500-8 1zM12 6.500V19" />,
  glasses: <><circle cx="6.500" cy="13" r="3.500" /><circle cx="17.500" cy="13" r="3.500" /><path d="M10 12.500c1.300-1 2.700-1 4 0" /></>,
  chev: <path d="m5 9 7 7 7-7" />,
  find: <><path d="M18 11V3.500H6v17h6" /><circle cx="15.500" cy="16" r="3" /><path d="m17.800 18.300 2.200 2.200M9 8h6M9 11h3" /></>,
  plus: <><rect x="4" y="4" width="16" height="16" rx="4" /><path d="M12 8v8M8 12h8" /></>,
  pen: <><circle cx="12" cy="12" r="8.500" /><path d="m9 16 3-9 3 9M10 13h4" /></>,
  print: <><path d="M7 9V4h10v5M7 17H4.500V9h15v8H17" /><rect x="7" y="13" width="10" height="7" /></>,
  phone: <path d="M7 4.500 10 8l-1.500 2.500c1 2 3 4 5 5L16 14l3.500 3c-1 2-2.500 3-4.500 2.500C9.500 18 6 14.500 4.500 9 4 7 5 5.500 7 4.500z" />,
  bubble: <path d="M12 5c5 0 8.500 2.800 8.500 6.500S17 18 12 18c-1 0-2-.100-3-.400L5 19.500l1-3.200c-1.600-1.200-2.500-2.800-2.500-4.800C3.500 7.800 7 5 12 5z" />,
  mail: <><rect x="3.500" y="6" width="17" height="12" rx="2" /><path d="m4 7.500 8 6 8-6" /></>,
  note: <path d="M9 17.500V6l9-1.500V16M9 17.500a2.500 2.500 0 1 1-2.500-2.300c1.500 0 2.500 1 2.500 2.300zM18 16a2.500 2.500 0 1 1-2.500-2.300c1.500 0 2.500 1 2.500 2.300z" />,
  photo: <><circle cx="12" cy="12" r="4" /><path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.600 5.600l2.900 2.900M15.500 15.500l2.900 2.900M5.600 18.400l2.900-2.900M15.500 8.500l2.900-2.900" /></>,
  clock: <><circle cx="12" cy="12" r="8.500" /><path d="M12 7v5l3.500 2" /></>,
  pin: <><path d="M12 21c4-5 6-8 6-11a6 6 0 1 0-12 0c0 3 2 6 6 11z" /><circle cx="12" cy="10" r="2" /></>,
  waves: <><circle cx="12" cy="12" r="1.800" fill="currentColor" /><path d="M8.500 15.500a5 5 0 1 1 7 0M6 18a8.500 8.500 0 1 1 12 0" /></>,
} satisfies Record<string, ReactNode>;

const Glyph = ({ n }: { n: keyof typeof G }) => <svg className="gl" viewBox="0 0 24 24">{G[n]}</svg>;

/** The home of 2V as it looks in the phone. */
function MiniHome({ app = false }: { app?: boolean }) {
  return (
    <div className={`mini${app ? " mini--app" : ""}`}>
      <img src="/media/items/leica-q2-1-800.webp" alt="" />
      <div className="mini-bar"><Mark /><span className="voz">Second Chance</span></div>
      <p className="voz mini-h">Lo bueno merece<br />otra vida.</p>
      <p className="mini-t"><b>Leica Q2</b><b>$72,999</b></p>
      <div className="mini-tabs">{["Inicio", "Buscar", "Vender", "Lo mío"].map((t) => <span key={t}>{t}</span>)}</div>
    </div>
  );
}

const HOME_TILES: Array<[keyof typeof G, string]> = [
  ["mail", "#3b8ef0,#1c56c8"], ["photo", "#f6b04a,#e0523f"], ["clock", "#3a3a3d,#151517"], ["pin", "#58c47a,#23884c"], ["note", "#ef5b78,#b4264f"],
];
const DOCK: Array<[keyof typeof G, string]> = [
  ["phone", "#5fdc6e,#22a83c"], ["compass", "#5cb4ff,#1b68e0"], ["bubble", "#67e077,#1fae3f"], ["note", "#3a3a3d,#151517"],
];
const Tile = ({ g, c }: { g: keyof typeof G; c: string }) => <i className="tile" style={{ background: `linear-gradient(${c})` }}><Glyph n={g} /></i>;

/** Everything before the home screen: the browser, its share sheet and the "add" card. */
function Safari({ t }: { t: IosLabels }) {
  const host = window.location.hostname;
  return (
    <>
      <div className="ly">
        <MiniHome />
        <div className="top-ios"><i className="rd"><Glyph n="close" /></i><span>{host}</span><i className="rd"><Glyph n="reader" /></i></div>
        <div className="bot-ios">
          <i className="rd"><Glyph n="back" /></i>
          <span className="tools"><i className="hit-0"><Glyph n="share" /></i><Glyph n="reload" /><Glyph n="compass" /></span>
        </div>
      </div>
      <div className="ly dim" />

      <div className="sheet-ios">
        <div className="sh-head">
          <img src="/media/items/leica-q2-1-400.webp" alt="" />
          <p><b>2V · Second Chance</b><small>{host}</small><span className="sh-opt">{t.options} ›</span></p>
          <i className="rd x"><Glyph n="close" /></i>
        </div>
        <ul className="apps">
          {(["waves", "bubble", "mail", "note"] as const).map((g, i) => (
            <li key={g}><i className={`app app-${i}`}>{i < 3 ? <Glyph n={g} /> : null}</i>{t.apps[i]}</li>
          ))}
        </ul>
        <ul className="apps quick">
          {(["copy", "book", "glasses"] as const).map((g, i) => <li key={g}><i><Glyph n={g} /></i>{t.quick[i]}</li>)}
          <li className="view"><i className="hit-1"><Glyph n="chev" /></i><span className="v-more">{t.more}</span><span className="v-less">{t.less}</span></li>
        </ul>
        <ul className="list">
          {(["glasses", "book", "find"] as const).map((g, i) => <li key={g}><Glyph n={g} />{t.list[i]}</li>)}
          <li className="hit-2"><Glyph n="plus" />{t.home}</li>
        </ul>
        <ul className="list">
          {(["pen", "print", "compass"] as const).map((g, i) => <li key={g}><Glyph n={g} />{t.rest[i]}</li>)}
        </ul>
      </div>

      <div className="card-ios">
        <div className="card-top"><i className="rd"><Glyph n="close" /></i><b>{t.home}</b><em className="hit-3">{t.add}</em></div>
        <div className="card-name"><img src="/icons/apple-touch-icon.png" alt="" /><p>2V<small>https://{host}</small></p></div>
        <div className="card-web">{t.web}<u /></div>
        <p className="card-note">{t.note}</p>
      </div>
    </>
  );
}

/** `step` moves the scene through CSS (install.css); `run` restarts the finger. */
export function InstallPhone({ t, run, android = false }: { t: IosLabels; run: number; android?: boolean }) {
  return (
    <div className={`phone${android ? " phone--android" : ""}`}>
      {android ? null : <Safari t={t} />}
      <div className="ly springboard">
        <div className="tiles">
          {HOME_TILES.map(([g, c], i) => <Tile key={i} g={g} c={c} />)}
          <span className="ours"><img src="/icons/apple-touch-icon.png" alt="" /><small>2V</small></span>
        </div>
        <div className="dock">{DOCK.map(([g, c], i) => <Tile key={i} g={g} c={c} />)}</div>
      </div>
      <div className="ly opened"><MiniHome app /></div>

      <div className="status"><b>9:41</b><span><i /><i /><i /><i /><em /></span></div>
      <div key={run} className="finger" />
    </div>
  );
}
