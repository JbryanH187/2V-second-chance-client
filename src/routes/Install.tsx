import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { InstallPhone, IOS_LABELS } from "../components/InstallPhone";
import { prefersReducedMotion } from "../hooks/use-reduced-motion";
import { install, isAndroid, isChrome, useInstall } from "../lib/install";
import "../styles/install.css";

/*
 * Android: one button that opens the system's own install dialog. iPhone: Safari has no such dialog, so the steps are
 * shown instead.
 *
 * The tutorial adds 2V to the iPhone home screen, played on a phone made of plain HTML: no video to download, sharp on any
 * screen, and it works offline. The steps follow a real recording on iOS 26 and Apple's guide:
 * https://support.apple.com/es-us/guide/iphone/iphea86e5236/ios
 *
 * `data-step` moves everything (install.css). The running segment of the progress bar is also the clock: when its
 * animation ends the next step starts, so pausing the animations pauses the whole tutorial.
 */
const lang = navigator.language.toLowerCase().startsWith("en") ? "en" : "es";
const t = IOS_LABELS[lang];
/** A label exactly as the phone shows it (it may be in English inside a Spanish sentence). */
const ios = (label: string) => <span lang={lang}>{label}</span>;

const STEPS: Array<{ name: string; title: ReactNode; hint: ReactNode; ms: number }> = [
  { name: "Toca Compartir", title: "Toca Compartir", hint: "El cuadro con la flecha, abajo. Si no lo ves, toca antes los tres puntos.", ms: 4600 },
  { name: `Toca ${t.more}`, title: <>Toca {ios(t.more)}</>, hint: "Es la flecha hacia abajo. Si ya ves la lista, sigue al próximo paso.", ms: 3800 },
  { name: `Elige ${t.home}`, title: <>Elige {ios(t.home)}</>, hint: <>¿No aparece? Al final de la lista, toca {ios(t.edit)}.</>, ms: 4000 },
  { name: `Toca ${t.add}`, title: <>Toca {ios(t.add)}</>, hint: <>Deja encendido {ios(t.web)}.</>, ms: 4000 },
  { name: "Listo, ya tienes 2V", title: "Listo, ya tienes 2V", hint: "Está junto a tus otras apps. Ábrela con un toque.", ms: 5400 },
];
const TITLE = "Instala 2V fácil y rápido";
const LAST = STEPS.length - 1;

export function Component() {
  return isAndroid() ? <Android /> : <Iphone />;
}

/** Same page in Chrome, where it can be installed. */
const chromeUrl = () =>
  `intent://${window.location.host}/instalar#Intent;scheme=${window.location.protocol.slice(0, -1)};package=com.android.chrome;end`;

function Android() {
  const state = useInstall();
  const still = prefersReducedMotion();
  const done = state === "installed" || state === "installing";
  // Chrome takes a moment to offer it; after that, not having it means something and the screen says what.
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    if (state !== "unavailable") return;
    setWaited(false);
    const timer = setTimeout(() => setWaited(true), 6000);
    return () => clearTimeout(timer);
  }, [state]);

  let action: ReactNode;
  if (state === "installed") action = <p className="hint">Si tu teléfono pide confirmar, acepta. Después búscala junto a tus otras apps.</p>;
  else if (state === "installing") action = <p className="hint">Tarda unos segundos.</p>;
  else if (state === "ready") {
    action = (
      <>
        <button type="button" className="btn" onClick={() => void install()}>Instalar 2V</button>
        <p className="hint">Se abre a pantalla completa, como cualquier app.</p>
      </>
    );
  } else if (!isChrome()) {
    action = (
      <>
        <a className="btn" href={chromeUrl()}>Abrir en Chrome</a>
        <p className="hint">Este navegador no permite instalarla desde aquí. En Chrome es un toque.</p>
      </>
    );
  } else if (!waited) action = <button type="button" className="btn" disabled>Un momento…</button>;
  else {
    action = (
      <>
        <button type="button" className="btn" onClick={() => window.location.reload()}>Intentar de nuevo</button>
        <p className="hint">Si ya la instalaste, está junto a tus otras apps.</p>
      </>
    );
  }

  return (
    <div className="pg install">
      <title>Instala 2V</title>
      <h1 tabIndex={-1}>{state === "installed" ? "Listo, ya tienes 2V" : state === "installing" ? "Instalando 2V…" : TITLE}</h1>
      {done ? null : <p className="hint">Es gratis y no pasa por la Play Store.</p>}
      <div className={`stage stage--tall${still ? " still" : ""}`} data-step="4" aria-hidden="true" style={{ "--ms": "5400ms" } as CSSProperties}>
        <InstallPhone key={state === "installed" ? "installed" : "idle"} t={t} run={0} android />
      </div>
      <div className="how how--one" aria-live="polite">{action}</div>
    </div>
  );
}

function Iphone() {
  const offer = useInstall(); // a computer with Chrome can install it too
  const [step, setStep] = useState(0);
  const [still] = useState(prefersReducedMotion);
  const [playing, setPlaying] = useState(!still);
  const [done, setDone] = useState(false);
  const [run, setRun] = useState(0); // the same step can start over: a new key restarts its animations

  const go = (to: number, play: boolean) => {
    setStep(to);
    setDone(false);
    setPlaying(play && !still);
    setRun((n) => n + 1);
  };
  const next = () => (step === LAST ? setDone(true) : go(step + 1, true));

  return (
    <div className="pg install">
      <title>Instala 2V</title>
      <h1 tabIndex={-1}>{TITLE}</h1>
      <p className="hint">Es gratis y no pasa por la App Store.</p>

      <div
        className={`stage${playing || done ? "" : " paused"}${still ? " still" : ""}`}
        data-step={step}
        aria-hidden="true"
        style={{ "--ms": `${STEPS[step]!.ms}ms` } as CSSProperties}
      >
        <InstallPhone key={step === 0 || step === LAST ? run : "same"} t={t} run={run} />
      </div>

      <div className="how">
        <div className="segs">
          {STEPS.map((s, i) => (
            <button
              key={s.name}
              type="button"
              aria-label={`Paso ${i + 1}: ${s.name}`}
              aria-current={i === step ? "step" : undefined}
              onClick={() => go(i, true)}
            >
              <span>
                {i === step && playing && !done ? (
                  <b key={run} className="run" style={{ animationDuration: `${s.ms}ms` }} onAnimationEnd={next} />
                ) : i <= step ? <b /> : null}
              </span>
            </button>
          ))}
        </div>
        <ol>
          {STEPS.map((s, i) => (
            <li key={s.name} className={i === step ? "now" : "visually-hidden"}>
              <h2>{s.title}</h2>
              <p className="hint">{s.hint}</p>
            </li>
          ))}
        </ol>
        <div className="ctl">
          {still ? (
            <button type="button" className="link" onClick={() => go(step === LAST ? 0 : step + 1, false)}>
              {step === LAST ? "Desde el principio" : "Siguiente"}
            </button>
          ) : done ? (
            <button type="button" className="link" onClick={() => go(0, true)}>Ver otra vez</button>
          ) : (
            <button type="button" className="link" onClick={() => (playing ? setPlaying(false) : go(step, true))}>
              {playing ? "Pausar" : "Seguir"}
            </button>
          )}
          {offer === "ready" ? <button type="button" className="link" onClick={() => void install()}>Instalar en esta computadora</button> : null}
        </div>
      </div>
    </div>
  );
}
