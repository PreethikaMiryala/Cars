// The page around the hall: loader, header, the model panel, controls, the car switcher and the menu.
// React draws it once; the showroom (src/showroom) fills in the live parts by id and runs the 3D hall.
import { useEffect } from "react";
import { BRAND, CARS, CHANGES, CREDITS } from "./content";
import { startShowroom } from "./showroom/showroom";

function Burger({ label, id, close }: { label: string; id: string; close?: boolean }) {
  return (
    <button className={close ? "burger burger--close" : "burger"} id={id} aria-expanded={close ? undefined : false} aria-controls={close ? undefined : "menu"}>
      <span className="burger__txt">{label}</span>
      <span className="burger__icon"><i /><i /></span>
    </button>
  );
}

export function App() {
  useEffect(() => startShowroom(), []);
  return (
    <>
      <canvas id="stage" aria-label="3D showroom with the selected car on a round platform" />

      <div className="loader" id="loader" role="status" aria-live="polite">
        <div className="loader__ring">
          <svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="54" /><circle className="loader__arc" id="loaderArc" cx="60" cy="60" r="54" /></svg>
          <span id="loaderPct">0</span>
        </div>
        <p className="label">Preparing the hall</p>
      </div>

      <header className="top">
        <a className="brand" href="#" aria-label={BRAND.hall}>
          <svg className="brand__logo" width="126" height="22" viewBox="0 0 126 22" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M56.4229 14.225C56.4229 15.5411 56.7894 16.59 57.5224 17.3716C58.2755 18.1533 59.3955 18.5445 60.8819 18.5445C62.3682 18.5445 63.4777 18.1533 64.2109 17.3716C64.9639 16.59 65.3409 15.5413 65.3409 14.225V0H68.7592V14.4404C68.7592 16.7443 68.026 18.5855 66.5594 19.9638C65.0929 21.3214 63.2005 22 60.8819 22C58.5633 22 56.6708 21.3213 55.2043 19.9638C53.7378 18.5855 53.0039 16.7443 53.0039 14.4404V0H56.4229V14.225Z" fill="white"/><path d="M8.32365 0C10.1865 0 11.7623 0.678563 13.0505 2.03623C14.3585 3.37332 15.0122 5.00897 15.0122 6.94261C15.0122 8.32077 14.626 9.58594 13.8532 10.7378C13.1001 11.8692 12.1091 12.6922 10.8805 13.2065L15.6066 21.5992H11.861L7.46146 13.7308H3.41902V21.5992H0V0H8.32365ZM3.41902 10.5525H8.32365C9.23524 10.5525 10.0083 10.2033 10.6424 9.5039C11.2766 8.8045 11.5939 7.95057 11.5939 6.94261C11.5939 5.93465 11.2766 5.08072 10.6424 4.38132C10.0083 3.68197 9.23524 3.33269 8.32365 3.33269H3.41902V10.5525Z" fillRule="evenodd" clipRule="evenodd" fill="white"/><path d="M20.5961 13.1138C21.5144 15.8101 23.9908 17.7422 26.9029 17.7422C29.815 17.7422 32.2914 15.8101 33.2097 13.1138H37.0671C36.0464 17.9661 31.8837 21.5992 26.9029 21.5992C21.9221 21.5992 17.7594 17.9661 16.7387 13.1138H20.5961Z" fill="white"/><path d="M52.1707 3.39447H46.3146V21.5992H42.8956V3.39447H37.0097V0H52.1707V3.39447Z" fill="white"/><path d="M83.6901 14.6566V0H87.1091V21.5992H84.4333L74.624 6.94261V21.5992H71.205V0H73.8808L83.6901 14.6566Z" fill="white"/><path d="M97.9533 0C100.807 0 103.176 1.03885 105.058 3.11649C106.961 5.1941 107.912 7.75523 107.912 10.7996C107.912 13.8234 106.961 16.3846 105.058 18.4827C103.176 20.5604 100.807 21.5992 97.9533 21.5992H89.7784V0H97.9533ZM93.1975 18.2048H97.9533C99.9153 18.2048 101.511 17.5056 102.74 16.1068C103.988 14.708 104.612 12.9389 104.612 10.7996C104.612 8.63976 103.988 6.87068 102.74 5.49247C101.511 4.09366 99.9153 3.39447 97.9533 3.39447H93.1975V18.2048Z" fillRule="evenodd" clipRule="evenodd" fill="white"/><path d="M126 21.5992H122.314L120.857 17.2488H111.999L110.542 21.5992H106.826L114.377 0H118.479L126 21.5992ZM113.128 13.9161H119.727L116.428 4.16587L113.128 13.9161Z" fillRule="evenodd" clipRule="evenodd" fill="white"/><path d="M30.6804 7.96261L28.9111 9.79921C29.0515 10.1023 29.1324 10.4408 29.1324 10.7996C29.1324 12.0777 28.1342 13.1138 26.9029 13.1138C25.6716 13.1138 24.6734 12.0777 24.6734 10.7996C24.6734 9.52152 25.6716 8.48541 26.9029 8.48541C27.2813 8.48541 27.6373 8.58397 27.9494 8.75661L29.6978 6.94261L30.6804 7.96261Z" fill="white"/><path d="M26.9029 0C32.1444 0 36.4801 4.02322 37.2013 9.25681H33.4238C32.7478 6.16527 30.0859 3.85701 26.9029 3.85701C23.7199 3.85701 21.0581 6.16527 20.382 9.25681H16.6045C17.3257 4.02322 21.6614 1.45073e-06 26.9029 0Z" fill="white"/></svg>
        </a>
        <Burger label="Menu" id="menuBtn" />
      </header>

      <section className="model" id="model" aria-live="polite">
        <h1 className="model__name">
          <span className="line"><span id="mMake">{BRAND.marque}</span></span>
          <span className="line"><span id="mName">{CARS[0].name}</span></span>
        </h1>
        <p className="model__tag line"><span id="mTag" /></p>
        <dl className="specs" id="specs" />
      </section>

      <section className="controls" id="controls" aria-label="Car controls">
        <p className="label hint" id="hint">Scroll to change car. Drag to turn. Click a door or lid.</p>
        <div className="swatches" id="swatches" role="radiogroup" aria-label="Paint color" />
        <div className="toggles" id="toggles" />
      </section>

      <nav className="nav" aria-label="Switch car">
        <button className="nav__btn" id="prevBtn" aria-label="Previous car"><svg viewBox="0 0 24 24"><path d="M14.5 5 7.5 12l7 7" /></svg></button>
        <div className="nav__next"><span className="label">Next model</span><b id="nextName">{CARS[1].name}</b></div>
        <button className="nav__btn" id="nextBtn" aria-label="Next car"><svg viewBox="0 0 24 24"><path d="m9.5 5 7 7-7 7" /></svg></button>
      </nav>

      <p className="reveal" id="reveal"><i /><span>Scroll or click to reveal</span></p>
      <div className="tip label" id="tip" />

      <aside className="menu" id="menu" aria-hidden="true">
        <div className="menu__scrim" id="menuScrim" />
        <div className="menu__panel" role="dialog" aria-label="Menu">
          <div className="menu__head"><span className="menu__title">Menu</span><Burger label="Close" id="menuClose" close /></div>
          <div className="menu__body">
            <p className="label menu__sec">Collection</p>
            <ul className="menu__models" id="menuModels" />

            <details className="acc">
              <summary><span>About the concept</span><i /></summary>
              <div className="acc__body">
                <p>{BRAND.hall} is a showroom study: a round hall, a ring of arches and a single halo lamp over a turning platform. Walk behind a pillar and a different car is waiting on the other side.</p>
                <p>{BRAND.marque} and its models are made up for this concept.</p>
              </div>
            </details>

            <details className="acc">
              <summary><span>Controls</span><i /></summary>
              <div className="acc__body">
                <ul className="keys">
                  <li><kbd>Scroll</kbd><span>Previous / next car</span></li>
                  <li><kbd>←</kbd><kbd>→</kbd><span>Previous / next car</span></li>
                  <li><kbd>Drag</kbd><span>Turn the platform</span></li>
                  <li><kbd>L</kbd><span>Lights</span></li>
                  <li><kbd>D</kbd><span>Doors</span></li>
                  <li><kbd>Click</kbd><span>Open a single door or lid</span></li>
                </ul>
              </div>
            </details>

            <details className="acc">
              <summary><span>Credits</span><i /></summary>
              <div className="acc__body credits">
                <p className="label">3D models</p>
                <ul>
                  {CREDITS.map((c) => (
                    <li key={c.car}>
                      {c.car}: <a href={c.source} target="_blank" rel="noopener">“{c.title}”</a> by{" "}
                      <a href={c.authorUrl} target="_blank" rel="noopener">{c.author}</a>,{" "}
                      <a href={c.licenseUrl} target="_blank" rel="noopener">{c.license}</a>
                    </li>
                  ))}
                </ul>
                <p className="fine">{CHANGES}</p>
              </div>
            </details>
          </div>
        </div>
      </aside>

      <noscript><p style={{ position: "fixed", inset: 0, display: "grid", placeItems: "center", color: "#eee" }}>This experience needs JavaScript and WebGL.</p></noscript>
    </>
  );
}
