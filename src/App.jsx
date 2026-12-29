import { preload } from 'react-dom';
import { Component, lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { animate, useMotionValue, motion, AnimatePresence, MotionConfig, useReducedMotion } from "framer-motion";
import CommissionPage from "./CommissionPage";
import { artworks } from "./artworks.js";
import { resolveArtworkReference } from "./catalog.js";
import { commissionLink, CONTACT_EMAIL, INSTAGRAM_URL, WHATSAPP_NUMBER, WHATSAPP_URL } from "./commissions";

const TAU = Math.PI * 2;
const landingArtworks = artworks;
const landingTitle = "sycophantic, prophetic, socratic junkie wannabe";
const MobiusGallery = lazy(() => import("./DesktopGallery"));
const StudioPage = lazy(() => import("./StudioPage"));

const privacy = { path: "/privacy", label: "Privacy & artwork use" };
const routes = [
  { path: "/", label: "Home" },
  { path: "/work", label: "Browse art" },
  { path: "/about", label: "About" },
  { path: "/commissions", label: "Get a quote" },
];

function readLocation() {
  const [hashPath, search = ""] = window.location.hash.slice(1).split("?");
  const legacyPath = "/" + (window.location.pathname.split("/").filter(Boolean).at(-1) ?? "");
  const requestedPath = hashPath.startsWith("/") ? hashPath.replace(/\/+$/, "") || "/" : legacyPath;
  const path = requestedPath === "/journal" ? "/about" : requestedPath;
  const params = new URLSearchParams(search);
  const isContact = path === "/contact";

  return {
    path: path === "/studio" || path === privacy.path ? path : isContact ? "/commissions" : routes.find((route) => route.path === path)?.path ?? "/",
    type: isContact ? "general" : params.get("type"),
    isContact,
    reference: params.get("reference"),
  };
}

function mod(n, m) {
  return ((n % m) + m) % m;
}

function useDocumentVisibility() {
  const [isVisible, setIsVisible] = useState(() => document.visibilityState !== "hidden");

  useEffect(() => {
    function syncVisibility() {
      setIsVisible(document.visibilityState !== "hidden");
    }

    document.addEventListener("visibilitychange", syncVisibility);
    return () => document.removeEventListener("visibilitychange", syncVisibility);
  }, []);

  return isVisible;
}

const mobileViewport = window.matchMedia("(width < 48rem)");

function subscribeToViewport(onChange) {
  mobileViewport.addEventListener("change", onChange);
  return () => mobileViewport.removeEventListener("change", onChange);
}

function getIsMobile() {
  return mobileViewport.matches;
}

function ArtworkImage({ art }) {
  const [imageState, setImageState] = useState("loading");

  return (
    <span className="artwork-image">
      {imageState !== "ready" && (
        <img src={art.thumbnail} alt={art.alt || art.title} className="absolute inset-0 h-full w-full object-contain" />
      )}
      <img
        src={art.image}
        alt={imageState === "ready" ? art.alt || art.title : ""}
        aria-hidden={imageState !== "ready"}
        decoding="async"
        data-artwork-image
        className={`absolute inset-0 h-full w-full object-contain ${imageState === "ready" ? "" : "opacity-0"}`}
        onLoad={() => setImageState("ready")}
        onError={() => setImageState("unavailable")}
      />
      {imageState === "unavailable" && (
        <span role="status" className="viewer-image-status">Showing the artwork preview.</span>
      )}
    </span>
  );
}

function ArtworkModal({ art, onClose, onInquire, onNavigate }) {
  const dialogRef = useRef(null);
  const isOpen = Boolean(art);

  useEffect(() => {
    if (!isOpen) return undefined;
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialogRef.current?.querySelector("button")?.focus({ preventScroll: true });

    function handleKeyDown(event) {
      if (event.key === "Escape") onClose();
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        onNavigate(event.key === "ArrowLeft" ? -1 : 1);
      }
      if (event.key !== "Tab") return;

      const buttons = dialogRef.current?.querySelectorAll("button, a[href]");
      if (!buttons?.length) return;
      const first = buttons[0];
      const last = buttons[buttons.length - 1];

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) {
        previousFocus.focus({ preventScroll: true });
      }
    };
  }, [isOpen, onClose, onNavigate]);

  return (
    <AnimatePresence>
      {art && (
        <motion.div
          className="viewer-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2, ease: "easeOut" }}
          onClick={onClose}
        >
          <motion.div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="artwork-title"
            className="artwork-viewer"
            initial={{ scale: 0.97, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.97, opacity: 0 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            onClick={(e) => e.stopPropagation()}
          >
            <button type="button" aria-label="Close artwork detail" onClick={onClose} className="icon-button viewer-control">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                <path d="m6 6 12 12M18 6 6 18" />
              </svg>
            </button>

            <div className="viewer-scroll">
              <SwipePrint art={art} move={onNavigate} />

              <div className="viewer-details">
                <div className="viewer-content">
                  <h2 id="artwork-title" aria-live="polite">{art.title}</h2>
                  <p className="viewer-medium">{[art.year, art.medium, art.availability === "unavailable" && "Unavailable"].filter(Boolean).join(" · ")}</p>
                  {art.description && <p className="viewer-description">{art.description}</p>}
                  <a href={art.image} target="_blank" rel="noopener noreferrer" className="text-link text-small">Full resolution</a>
                  <div className="viewer-actions">
                    <a href={commissionLink("portrait", art.id)}
                      onClick={(event) => {
                        if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) onInquire();
                      }} className="text-link">
                      Commission in this style
                    </a>
                    {art.availability !== "unavailable" && <a href={commissionLink("artwork", art.id)}
                      onClick={(event) => {
                        if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) onInquire();
                      }} className="text-link">
                      Ask to buy
                    </a>}
                  </div>
                </div>

              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

const siteIcons = {
  expand: <path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5" />,
  instagram: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.5" cy="6.5" r="0.75" fill="currentColor" stroke="none" />
    </>
  ),
  whatsapp: (
    <>
      <path d="M20.8 11.8A8.8 8.8 0 0 1 8 19.7L3 21l1.3-4.8a8.8 8.8 0 1 1 16.5-4.4Z" />
      <path d="m9.5 7.7 1.2 2.5-1 1.1a6.8 6.8 0 0 0 3 3l1.1-1 2.5 1.2v1.3c-3.5 1.6-9.7-4.6-8.1-8.1h1.3Z" />
    </>
  ),
  email: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="m4 7 8 6 8-6" />
    </>
  ),
  phone: <path d="M7 3H4.5C3.7 3 3 3.7 3 4.5A16.5 16.5 0 0 0 19.5 21c.8 0 1.5-.7 1.5-1.5V17l-5-2-1.6 2a13 13 0 0 1-7.4-7.4L9 8 7 3Z" />,
};

function SiteIcon({ name, className }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {siteIcons[name]}
    </svg>
  );
}

function createMobileMobiusVisual() {
  const uSegments = 72;
  const vSegments = 6;
  const radius = 1.72;
  const halfWidth = 0.72;
  const centerX = 195;
  const centerY = 248;
  const scale = 90;

  function project(u, v) {
    const x = (radius + v * Math.cos(u / 2)) * Math.cos(u);
    const y = v * Math.sin(u / 2);
    const z = (radius + v * Math.cos(u / 2)) * Math.sin(u);
    const depth = z * 0.9 + y * 0.34;

    return {
      x: centerX + x * scale,
      y: centerY + z * 34 - y * 78,
      depth,
    };
  }

  function fmt(value) {
    return Number(value.toFixed(2));
  }

  function pathFor(v, samples = 120, turns = 1) {
    return Array.from({ length: samples + 1 }, (_, index) => {
      const point = project((index / samples) * TAU * turns, v);
      return `${index === 0 ? "M" : "L"}${fmt(point.x)} ${fmt(point.y)}`;
    }).join(" ");
  }

  const patches = [];

  for (let i = 0; i < uSegments; i++) {
    const u0 = (i / uSegments) * TAU;
    const u1 = ((i + 1) / uSegments) * TAU;

    for (let j = 0; j < vSegments; j++) {
      const v0 = -halfWidth + (j / vSegments) * halfWidth * 2;
      const v1 = -halfWidth + ((j + 1) / vSegments) * halfWidth * 2;
      const corners = [project(u0, v0), project(u1, v0), project(u1, v1), project(u0, v1)];
      const depth = corners.reduce((sum, point) => sum + point.depth, 0) / corners.length;
      const depthLight = Math.min(1, Math.max(0, (depth + 1.8) / 3.6));
      const innerShade = 1 - Math.abs((j + 0.5) / vSegments - 0.5) * 1.25;
      const tone = Math.round(46 + depthLight * 88 + innerShade * 28);
      const alpha = 0.105 + depthLight * 0.19 + innerShade * 0.04;

      patches.push({
        key: `${i}-${j}`,
        depth,
        points: corners.map((point) => `${fmt(point.x)},${fmt(point.y)}`).join(" "),
        fill: `rgba(${tone}, ${tone + 13}, ${tone + 20}, ${alpha.toFixed(3)})`,
      });
    }
  }

  patches.sort((a, b) => a.depth - b.depth);

  const ribs = Array.from({ length: 18 }, (_, index) => {
    const u = (index / 18) * TAU;
    const samples = 10;

    return Array.from({ length: samples + 1 }, (_, ribIndex) => {
      const v = -halfWidth + (ribIndex / samples) * halfWidth * 2;
      const point = project(u, v);
      return `${ribIndex === 0 ? "M" : "L"}${fmt(point.x)} ${fmt(point.y)}`;
    }).join(" ");
  });

  return {
    patches,
    ribs,
    topEdge: pathFor(halfWidth),
    bottomEdge: pathFor(-halfWidth),
    centerPath: pathFor(0, 180),
    beadOuterPath: pathFor(halfWidth * 0.9, 240, 2),
    beadInnerPath: pathFor(halfWidth * 0.45, 240, 2),
    innerPath: pathFor(halfWidth * 0.34),
    outerPath: pathFor(-halfWidth * 0.34),
  };
}

function SwipePrint({ art, move, enlarge }) {
  const x = useMotionValue(0);
  const reduce = useReducedMotion();
  const gesture = useRef(null);
  const suppressClick = useRef(false);
  const pending = useRef(0);
  const index = artworks.indexOf(art);
  const previous = useRef(index);
  const track = useRef(null);
  const Container = enlarge ? "button" : "div";

  // Rebase the track before paint so the incoming neighbour continues
  // from its exact position under the pointer after the index changes.
  useLayoutEffect(() => {
    x.stop();
    const step = mod(index - previous.current, artworks.length);
    previous.current = index;
    if (!pending.current && (step === 1 || step === artworks.length - 1) && !reduce) {
      pending.current = (step <= artworks.length / 2 ? 1 : -1) * (track.current?.clientWidth || 0);
      x.set(0);
    }
    if (!pending.current || reduce) x.set(0);
    else {
      x.set(x.get() + pending.current);
      animate(x, 0, { type: "spring", stiffness: 350, damping: 36 });
    }
    pending.current = 0;
    gesture.current = null;
    return () => x.stop();
  }, [index, x, reduce]);

  function settle(event, cancelled = false) {
    const drag = gesture.current;
    if (!drag || drag.id !== event.pointerId) return;
    gesture.current = null;
    if (!drag.active) return;
    const dx = event.clientX - drag.start;
    const speed = drag.speed * Math.exp(-(event.timeStamp - drag.time) / 80);
    const projected = dx + speed * 120;
    if (!cancelled && Math.abs(projected) > Math.min(74, drag.width * .24)) {
      const direction = projected < 0 ? 1 : -1;
      pending.current = direction * drag.width;
      move(direction);
    } else if (!reduce) {
      animate(x, 0, { type: "spring", stiffness: 390, damping: 36 });
    }
  }

  return <Container className={enlarge ? "print swipe-print" : "viewer-image-panel swipe-print"}
    type={enlarge ? "button" : undefined}
    aria-label={enlarge ? `Enlarge ${art.title}` : undefined}
    onClick={event => {
      if (event.detail && suppressClick.current) return;
      enlarge?.(art);
    }}
    onPointerDown={event => {
      if (!event.isPrimary || event.button !== 0 || window.visualViewport?.scale > 1) return;
      suppressClick.current = false;
      event.currentTarget.setPointerCapture(event.pointerId);
      gesture.current = {
        id: event.pointerId, start: event.clientX, y: event.clientY, last: event.clientX,
        width: event.currentTarget.clientWidth, speed: 0, time: event.timeStamp,
      };
    }}
    onPointerMove={event => {
      const drag = gesture.current;
      if (!drag || drag.id !== event.pointerId) return;
      const dx = event.clientX - drag.start;
      if (!drag.active) {
        if (Math.abs(dx) < Math.max(5, Math.abs(event.clientY - drag.y))) return;
        x.stop();
        drag.base = x.get();
        drag.active = true;
        suppressClick.current = true;
      }
      const dt = Math.max(1, event.timeStamp - drag.time);
      drag.speed += ((event.clientX - drag.last) / dt - drag.speed) * (1 - Math.exp(-dt / 45));
      drag.last = event.clientX;
      drag.time = event.timeStamp;
      if (!reduce) x.set(Math.max(-drag.width, Math.min(drag.width, drag.base + dx)));
    }}
    onPointerUp={event => settle(event)}
    onPointerCancel={event => settle(event, true)}
    onLostPointerCapture={event => settle(event, true)}>
    <motion.span ref={track} className="swipe-track" style={{ x }}>
      {[-1,0,1].map(offset => {
        const piece = artworks[mod(index + offset, artworks.length)];
        return <span className="swipe-frame" key={offset} style={{ left: offset * 100 + "%" }}>
          {!offset && !enlarge ? <ArtworkImage key={piece.id} art={piece} /> :
            <img src={piece.thumbnail} alt="" draggable="false" decoding="async" />}
        </span>;
      })}
    </motion.span>
  </Container>;
}

function ArcCarousel({ artworks, navigate, onSelect, inner, spin, position, move }) {
  const activeIndex = mod(position, artworks.length);
  const touchRef = useRef({ active: false, startX: 0, startY: 0 });
  const pointerRef = useRef({ active: false, startX: 0, startY: 0 });
  const suppressClick = useRef(0);
  const stageRef = useRef(null);
  const [stageScale, setStageScale] = useState(1);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return undefined;
    const resize = () => setStageScale(stage.clientHeight / 500);
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);
  const count = artworks.length;
  const reduceMotion = useReducedMotion();
  const mobileMobius = useMemo(() => createMobileMobiusVisual(), []);

  const advance = inner ? () => {} : move;
  if (!count) return null;

  const activeArtwork = artworks[activeIndex];
  const dotIndices = artworks.map((_, index) => index);
  const cardStyles = {
    "-3": { angle: 28, width: 78, height: 106, opacity: 0.24, zIndex: 2, x: -186, top: 292 },
    "-2": { angle: -24, width: 96, height: 130, opacity: 0.44, zIndex: 3, x: -146, top: 172 },
    "-1": { angle: 10, width: 122, height: 164, opacity: 0.76, zIndex: 4, x: -84, top: 66 },
    0: { angle: 0, width: 178, height: 238, opacity: 1, zIndex: 8, x: 0, top: 118 },
    1: { angle: -10, width: 122, height: 164, opacity: 0.76, zIndex: 4, x: 84, top: 66 },
    2: { angle: 24, width: 96, height: 130, opacity: 0.44, zIndex: 3, x: 146, top: 172 },
    3: { angle: -28, width: 78, height: 106, opacity: 0.24, zIndex: 2, x: 186, top: 292 },
  };

  return (
    <div
      className="mobile-gallery relative overflow-x-clip bg-[#02040a] px-5 text-white"
      tabIndex={inner ? -1 : 0}
      data-open={inner}
      aria-label="Artwork carousel"
      onKeyDown={(event) => {
        if (inner) return;
        if (event.key === "ArrowRight") advance(1);
        if (event.key === "ArrowLeft") advance(-1);
      }}
      onTouchStart={(event) => {
        const touch = event.touches[0];
        touchRef.current = { active: true, startX: touch.clientX, startY: touch.clientY };
      }}
      onTouchEnd={(event) => {
        if (!touchRef.current.active) return;

        const touch = event.changedTouches[0];
        const dx = touch.clientX - touchRef.current.startX;
        const dy = touch.clientY - touchRef.current.startY;
        touchRef.current.active = false;

        if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 30) {
          suppressClick.current = performance.now() + 250;
          advance(dx < 0 ? 1 : -1);
        }
      }}
      onPointerDown={(event) => {
        if (event.pointerType === "touch" || event.target.closest("button")) return;
        pointerRef.current = { active: true, startX: event.clientX, startY: event.clientY };
      }}
      onPointerUp={(event) => {
        if (!pointerRef.current.active) return;

        const dx = event.clientX - pointerRef.current.startX;
        const dy = event.clientY - pointerRef.current.startY;
        pointerRef.current.active = false;

        if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 30) {
          suppressClick.current = performance.now() + 250;
          advance(dx < 0 ? 1 : -1);
        }
      }}
      onPointerLeave={() => {
        pointerRef.current.active = false;
      }}
    >
      <div ref={stageRef} className="mobile-gallery-stage">
        <div className="mobile-gallery-scene" style={{ "--scene-scale": stageScale }}>
        <div className="pointer-events-none absolute left-1/2 top-[112px] h-72 w-[124vw] max-w-[560px] -translate-x-1/2 rounded-[50%] bg-[radial-gradient(ellipse_at_center,rgba(137,195,230,0.07),rgba(56,84,105,0.034)_38%,transparent_72%)] blur-2xl" />

        <svg
          className="pointer-events-none absolute inset-x-1/2 top-0 h-full w-[138vw] max-w-[590px] -translate-x-1/2 overflow-visible"
          viewBox="0 0 390 470"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="mobileMobiusRim" x1="42" y1="176" x2="356" y2="282" gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor="rgba(255,255,255,0.13)" />
              <stop offset="0.3" stopColor="rgba(255,255,255,0.62)" />
              <stop offset="0.58" stopColor="rgba(116,177,205,0.26)" />
              <stop offset="1" stopColor="rgba(255,255,255,0.12)" />
            </linearGradient>
            <filter id="mobileMobiusGlow" x="-20%" y="-35%" width="140%" height="170%">
              <feGaussianBlur stdDeviation="4.1" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          <g opacity="0.92">
            <ellipse cx="195" cy="312" rx="164" ry="58" fill="none" stroke="rgba(170,214,236,0.035)" strokeWidth="0.8" />
            <ellipse cx="195" cy="321" rx="110" ry="38" fill="none" stroke="rgba(255,255,255,0.022)" strokeWidth="0.8" />

            {mobileMobius.patches.map((patch) => (
              <polygon key={patch.key} points={patch.points} fill={patch.fill} />
            ))}

            <path
              d={mobileMobius.bottomEdge}
              fill="none"
              filter="url(#mobileMobiusGlow)"
              stroke="url(#mobileMobiusRim)"
              strokeLinecap="round"
              strokeWidth="1.6"
            />
            <path
              d={mobileMobius.topEdge}
              fill="none"
              stroke="rgba(255,255,255,0.28)"
              strokeLinecap="round"
              strokeWidth="1.25"
            />
            <path
              d={mobileMobius.centerPath}
              fill="none"
              stroke="rgba(255,255,255,0.11)"
              strokeDasharray="1 12"
              strokeLinecap="round"
              strokeWidth="0.9"
            />
            <path
              d={mobileMobius.innerPath}
              fill="none"
              stroke="rgba(255,255,255,0.055)"
              strokeLinecap="round"
              strokeWidth="0.9"
            />
            <path
              d={mobileMobius.outerPath}
              fill="none"
              stroke="rgba(255,255,255,0.045)"
              strokeDasharray="5 10"
              strokeLinecap="round"
              strokeWidth="0.9"
            />

            {mobileMobius.ribs.map((rib, index) => (
              <path
                key={index}
                d={rib}
                fill="none"
                stroke="rgba(255,255,255,0.13)"
                strokeLinecap="round"
                strokeWidth="0.62"
              />
            ))}

            {!inner && !reduceMotion && [
              [mobileMobius.beadOuterPath, "21s", "0s", 3],
              [mobileMobius.beadOuterPath, "21s", "-10.5s", 2],
              [mobileMobius.beadInnerPath, "24s", "-5s", 2.4],
              [mobileMobius.beadInnerPath, "24s", "-17s", 1.6],
              [mobileMobius.centerPath, "13s", "-3s", 1.5],
            ].map(([path, duration, begin, radius]) => (
              <circle key={begin} r={radius} fill="#def7ff" filter="url(#mobileMobiusGlow)">
                <animateMotion dur={duration} begin={begin} repeatCount="indefinite" path={path} />
              </circle>
            ))}
          </g>
        </svg>

        </div>
      </div>

      <div className="mobile-prints">
        {artworks.map((art, i) => {
          const offset = mod(i - activeIndex + Math.floor(count / 2), count) - Math.floor(count / 2);
          const card = cardStyles[offset] ?? cardStyles[Math.sign(offset) * 3];
          const hidden = !inner && !cardStyles[offset];
          const angle = TAU * (i + .5) / count + spin;
          const x = Math.sin(angle);
          const y = Math.cos(angle);
          // Keep each print mounted. Its centre moves from the projected
          // strip to the ellipse while the paper rolls on its own axis.
          const pose = inner ? {
            left: 50 + 40 * x + 2 * y + "%",
            top: 50 - 42 * y + 1.3 * x + "%",
            transform: `translate(-50%, -50%) perspective(500px) matrix(${y},${x},${-x},${y},0,0) rotateX(${-28 + 23*x}deg) scale(${1 - .13*y})`,
          } : {
            left: `calc(50% + ${card.x * stageScale}px)`,
            top: (card.top + card.height / 2) * stageScale,
            width: card.width * stageScale,
            height: card.height * stageScale,
            transform: `translate(-50%, -50%) perspective(500px) rotate(${card.angle}deg) rotateX(0deg)`,
            opacity: hidden ? 0 : card.opacity,
            zIndex: card.zIndex,
          };
          return <button type="button" key={art.id} aria-label={art.title}
            inert={hidden} className="mobile-print"
            onClick={() => { if (performance.now() >= suppressClick.current) onSelect(art); }}
            style={{ ...pose, "--phase": -i * 1.71 + "s", "--lag": Math.abs(offset) * 24 + "ms" }}>
            <img src={art.thumbnail} alt="" draggable="false" />
          </button>;
        })}
      </div>

      <AnimatePresence initial={false}>
      {!inner && <motion.div className="mobile-caption"
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
        transition={{ duration: .24 }}>
      <div className="relative z-20 text-center">
        <div className="mx-auto flex max-w-sm items-center justify-center gap-4">
          <h2 className="mobile-gallery-title">{activeArtwork.title}</h2>
        </div>
        <div className="mt-4 flex items-center justify-center gap-1.5" aria-hidden="true">
          {dotIndices.map((index) => (
            <span
              key={index}
              className="block transition-all duration-300"
              style={{
                width: 1,
                height: index === activeIndex ? 13 : 5,
                background: index === activeIndex ? "#ffffff" : "rgba(255,255,255,0.2)",
              }}
            />
          ))}
        </div>
      </div>

      <div className="relative z-20 mt-5">
        <h1 className="max-w-sm text-[clamp(1.35rem,5.8vw,1.8rem)] font-semibold leading-[1.08] tracking-[-0.02em] text-white">
          {landingTitle}
        </h1>
        <div className="mt-1 flex flex-wrap gap-x-5">
          <button
            type="button"
            onClick={() => navigate("/work")}
            className="landing-link"
          >
            Browse art
          </button>
          <button
            type="button"
            onClick={() => navigate("/commissions")}
            className="landing-link"
          >
            Commission a piece
          </button>
        </div>
      </div>
      </motion.div>}
      </AnimatePresence>
    </div>
  );
}

class GalleryBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    this.props.onFailure();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

function supportsWebGL() {
  try {
    const context = document.createElement("canvas").getContext("webgl2");
    if (!context) return false;
    context.getExtension("WEBGL_lose_context")?.loseContext();
    return true;
  } catch {
    return false;
  }
}

function DesktopGalleryPreview({ onSelect }) {
  const featured = landingArtworks[Math.floor(landingArtworks.length / 2)];

  return (
    <div className="desktop-gallery-preview">
      <div className="desktop-gallery-orbit" aria-hidden="true" />
      <button type="button" className="desktop-gallery-art" onClick={() => onSelect(featured)} aria-label={`Open ${featured.title}`}>
        <img src={featured.thumbnail} alt="" decoding="async" />
      </button>
      <div className="absolute inset-x-0 bottom-0 px-5 pb-8 md:px-10 md:pb-10">
        <h1 className="max-w-3xl text-3xl font-semibold leading-[1.08] tracking-tight text-white md:text-5xl">{landingTitle}</h1>
        <div className="mt-2 flex w-fit flex-wrap gap-x-5">
          <a href="#/work" className="landing-link">Browse art</a>
          <a href={commissionLink()} className="landing-link">Commission a piece</a>
        </div>
      </div>
    </div>
  );
}

function HomePage({ onSelect, page, position, move, paused }) {
  const isMobile = useSyncExternalStore(subscribeToViewport, getIsMobile);
  const isVisible = useDocumentVisibility();
  const reduceMotion = useReducedMotion();
  const [activeIndex, setActiveIndex] = useState(null);
  const [failed, setFailed] = useState(false);
  const canUseWebGL = useMemo(() => !reduceMotion && supportsWebGL(), [reduceMotion]);
  const motionRef = useRef({ progress: 0, velocity: 0 });
  const inner = page !== "/";
  const browsing = page === "/work";
  const turn = ["/", "/about", "/contact", "/commissions", "/work", "/privacy"].indexOf(page);
  const spin = browsing ? -(position + .5) * TAU / landingArtworks.length : turn * .43;
  const drag = useRef(null);

  const showFallback = useCallback(() => setFailed(true), []);
  const use3D = canUseWebGL && !failed;
  const ready = use3D && activeIndex !== null;
  if (use3D) {
    for (const art of landingArtworks) preload(art.panel, { as: "image", crossOrigin: "anonymous" });
  }

  function navigate(path) {
    window.location.assign(`#${path}`);
  }

  return (
    <section className={inner ? "landing-page orbit-stage" : "landing-page relative min-h-svh overflow-x-clip md:min-h-[max(100svh,680px)]"} data-browsing={browsing} aria-label="Möbius artwork gallery">
      {inner && !isMobile && !use3D && (
        <div className="paper-ring">
          {landingArtworks.map((art, i) => {
            const angle = TAU * (i + .5) / landingArtworks.length + spin;
            return <button type="button" key={art.id} aria-label={art.title} onClick={() => onSelect(art)} style={{
              left: 50 + 40 * Math.sin(angle) + "%",
              top: 50 - 42 * Math.cos(angle) + "%",
              transform: `translate(-50%,-50%) rotate(${angle}rad) perspective(400px) rotateX(-32deg)`
            }}><img alt="" src={art.thumbnail} /></button>;
          })}
        </div>
      )}
      {isMobile && !use3D && <ArcCarousel inner={inner} spin={spin} position={position} move={move} artworks={landingArtworks} onSelect={onSelect} navigate={navigate} />}
      {!inner && !isMobile && !use3D && <DesktopGalleryPreview onSelect={onSelect} />}
      {use3D && !ready && (
        <div className="desktop-gallery-loading" role="status" aria-label="Loading gallery">
          <MobiusMark animated />
        </div>
      )}

      {use3D && (
        <div
          data-gallery="3d"
          className={`desktop-gallery-canvas absolute inset-0 transition-opacity duration-500 ${ready ? "opacity-100" : "pointer-events-none opacity-0"}`}
          onWheel={(event) => {
            if (inner || event.ctrlKey || !event.deltaY) return;
            motionRef.current.rest = null;
            motionRef.current.velocity = Math.min(1.15, Math.max(-1.15, motionRef.current.velocity + event.deltaY * 0.00128));
          }}
          onPointerDown={(event) => {
            if (!event.isPrimary || event.button !== 0) return;
            const motion = motionRef.current;
            motion.rest = null;
            motion.velocity = 0;
            motion.held = !inner;
            motion.moved = false;
            drag.current = {
              startX: event.clientX, startY: event.clientY, lastX: event.clientX,
              time: event.timeStamp, speed: 0,
            };
          }}
          onPointerMove={(event) => {
            const current = drag.current;
            if (!current || (event.buttons & 1) === 0) return;
            const motion = motionRef.current;
            if (!motion.moved && Math.hypot(event.clientX - current.startX, event.clientY - current.startY) < 5) return;
            motion.moved = true;
            const delta = event.clientX - current.lastX;
            if (inner) {
              if (browsing) {
                motion.scrub = Math.tanh((event.clientX - current.startX) / 110) * TAU / artworks.length;
              }
              return;
            }
            // Only filter the release speed.
            const angle = -delta * 2.4 / event.currentTarget.clientWidth;
            const elapsed = Math.max(1, event.timeStamp - current.time);
            motion.progress += angle;
            current.speed += (angle * 1000 / elapsed - current.speed) * (1 - Math.exp(-elapsed / 48));
            current.time = event.timeStamp;
            current.lastX = event.clientX;
          }}
          onPointerUp={event => {
            const current = drag.current;
            drag.current = null;
            const motion = motionRef.current;
            motion.held = false;
            motion.scrub = 0;
            if (current && !inner) {
              const release = current.speed * Math.exp(-(event.timeStamp - current.time) / 65);
              motion.velocity = 3.8 * Math.tanh(release / 3.8);
              if (isMobile && motion.moved) motion.rest = { elapsed: 0 };
            }
            if (!current || !browsing) return;
            const dx = event.clientX - current.startX;
            if (Math.abs(dx) > Math.max(35, Math.abs(event.clientY - current.startY))) move(dx < 0 ? 1 : -1);
          }}
          onPointerLeave={() => { drag.current = null; motionRef.current.held = false; motionRef.current.scrub = 0; }}
          onPointerCancel={() => { drag.current = null; motionRef.current.held = false; motionRef.current.scrub = 0; }}
        >
          <GalleryBoundary onFailure={showFallback}>
            <Suspense fallback={null}>
              <MobiusGallery mobile={isMobile} spin={spin} turn={turn} artworks={landingArtworks} isVisible={isVisible && !paused} motionRef={motionRef} onSelect={onSelect} onProgress={setActiveIndex} onFailure={showFallback} />
            </Suspense>
          </GalleryBoundary>
        </div>
      )}

      {ready && !inner && (
        <>
          <div className="pointer-events-none hidden md:block absolute left-1/2 top-[55%] -translate-x-1/2 text-center">
            <div className="flex items-center gap-1.5" aria-hidden="true">
              {landingArtworks.map((art, index) => (
                <span key={art.id} className={`h-1 rounded-full transition-all ${index === activeIndex ? "w-7 bg-sky-100/80" : "w-1.5 bg-sky-100/22"}`} />
              ))}
            </div>
          </div>

          <div className="landing-copy pointer-events-none absolute inset-x-0 bottom-0 z-20 px-5 pb-8 md:px-10 md:pb-10">
            <h1 className="max-w-3xl text-3xl font-semibold leading-[1.08] tracking-tight text-white md:text-5xl">{landingTitle}</h1>
            <div className="pointer-events-auto mt-2 flex w-fit flex-wrap gap-x-5">
              <a href="#/work" className="landing-link">Browse art</a>
              <a href={commissionLink()} className="landing-link">Commission a piece</a>
            </div>
          </div>
        </>
      )}
    </section>
  );
}

function WorkPage({ onSelect, position, move, blocked }) {
  const index = mod(position, artworks.length);
  const art = artworks[index];

  const folio = useRef(null);
  const reduced = useReducedMotion();
  const visible = useDocumentVisibility();
  const [interacting, setInteracting] = useState(false);
  useEffect(() => {
    if (blocked || reduced || !visible || interacting || artworks.length < 2) return;
    const main = folio.current.closest("main");
    let timer;
    function schedule() {
      clearTimeout(timer);
      timer = window.setTimeout(() => move(1), 8000);
    }
    function hold() { clearTimeout(timer); }
    schedule();
    main.addEventListener("pointerdown", hold);
    window.addEventListener("pointerup", schedule);
    window.addEventListener("pointercancel", schedule);
    return () => {
      hold();
      main.removeEventListener("pointerdown", hold);
      window.removeEventListener("pointerup", schedule);
      window.removeEventListener("pointercancel", schedule);
    };
  }, [blocked, reduced, visible, interacting, position, move]);
  const wheel = useRef({ last: -Infinity, distance: 0, switched: -Infinity });
  useEffect(() => {
    if (blocked) return;
    const main = folio.current.closest("main");
    function browse(event) {
      if (event.ctrlKey || event.metaKey || event.shiftKey || (window.scrollY > 1 && event.deltaY < 0)) return;
      const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
      if (!delta) return;
      const dir = Math.sign(delta);
      const track = wheel.current;
      const now = performance.now();
      const newGesture = now - track.last > 155 || track.distance * dir < 0;
      track.last = now;
      if (newGesture) track.distance = 0;
      // Leave the document scrollable at the ends of the collection.
      if (index + dir < 0 || index + dir >= artworks.length) return;
      event.preventDefault();
      if (!newGesture && now - track.switched < 420) return;
      track.distance += delta * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? window.innerHeight : 1);
      if (Math.abs(track.distance) < 36) return;
      track.distance = 0;
      track.switched = now;
      move(dir);
    }
    main.addEventListener("wheel", browse, { passive: false });
    return () => main.removeEventListener("wheel", browse);
  }, [index, blocked, move]);
  useEffect(() => {
    if (blocked) return;
    function keys(event) {
      if (event.altKey || event.metaKey || event.ctrlKey) return;
      if (event.key === "ArrowLeft") move(-1);
      if (event.key === "ArrowRight") move(1);
    }
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [blocked, move]);

  return (
    <section ref={folio} className="folio" aria-label="Artwork archive">
      <div className="print-view"
        onPointerEnter={event => { if (event.pointerType === "mouse") setInteracting(true); }}
        onPointerLeave={() => setInteracting(false)}
        onFocus={event => { if (event.target.matches(":focus-visible")) setInteracting(true); }}
        onBlur={() => setInteracting(false)}>
        <SwipePrint art={art} move={move} enlarge={onSelect} />
        <div className="plate">
          <div className="plate-description" key={art.id}>
            <h1 data-long={art.title.length > 22}>
              <button type="button" onClick={() => onSelect(art)}>{art.title}</button>
            </h1>
          </div>
        </div>
      </div>
    </section>
  );
}

function AboutPage() {
  return (
    <section className="about-page page-section">
      <div className="container">
        <div className="about-hero">
          <div className="about-essay">
            <h1>Hellooo, I'm dion.</h1>
            <div className="about-copy text-lead">
              <p>I've been drawing my entire life, but in 2026 I decided that it's time for me to put myself out there. I am based in Sri Lanka and I'm trying to make a name for myself while doing the one thing I've genuinely been in love with my whole life. Whoever you are reading this, I hope you love doing your thing just as much as I love doing mine &lt;3.</p>
              <p>Pls don't hesitate to reach out to me through <a href="#/contact" className="text-link">this site</a>, or <a href={INSTAGRAM_URL} className="text-link">my socials</a>, if you want to talk to me about anything, from the process, finding inspiration, staying consistent to just maybe even just talking about Jojos or just talking at all.</p>
              <p>This whole site is actually a jojo reference lol.</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

// Trace the single edge through two turns of a projected Möbius strip.
const markEdge = Array.from({ length: 129 }, (_, index) => {
  const u = index / 128 * TAU * 2;
  const radius = 45 + 10 * Math.cos(u / 2);
  const x = 66 + radius * Math.cos(u);
  const y = 35 + radius * Math.sin(u) * .35 - 10 * Math.sin(u / 2) + (x - 66) * .1;
  return `${index === 0 ? "M" : "L"}${x.toFixed(2)} ${y.toFixed(2)}`;
}).join(" ");

function MobiusMark({ animated = false }) {
  return (
    <svg className="mobius-mark" viewBox="0 0 132 70" fill="none" aria-hidden="true">
      <path d={markEdge} className="mobius-edge" pathLength="100" />
      {animated && <path d={markEdge} className="mobius-trace" pathLength="100" />}
    </svg>
  );
}

const footerContacts = [
  { label: "Instagram", href: INSTAGRAM_URL, icon: "instagram" },
  { label: "WhatsApp", href: WHATSAPP_URL, icon: "whatsapp" },
  { label: "Email", href: `mailto:${CONTACT_EMAIL}`, icon: "email" },
  { label: "Call +94 76 770 2100", href: `tel:+${WHATSAPP_NUMBER}`, icon: "phone" },
];

function PrivacyPage() {
  return <section className="page-section policies">
    <div className="policy-heading">
      <h1>Privacy &amp; cookies</h1>
      <article>
      <details name="policy"><summary>Visiting the archive</summary>
      <p>I’m Dion, an artist in Sri Lanka. The public gallery uses no analytics or advertising cookies. Like any web request, loading a page sends your IP address and browser details to the host, which may keep technical logs.</p>
      <p>Private Studio sign-in uses two secure cookies. The GitHub sign-in check lasts up to ten minutes and the Studio session lasts up to seven hours. You can clear them in your browser to end the session on this device.</p>
      </details>
      <details name="policy"><summary>Sending a note</summary>
      <p>When you submit a form, <a className="text-link" href="https://formsubmit.co/">FormSubmit</a> forwards your email address, message, request type and any selected artwork title to my Gmail inbox. I use these details to reply, prepare quotes and manage agreed work. Please leave out payment details and sensitive information.</p>
      <p>Messages may remain in my inbox and service providers’ records. Providers may process data outside your country. Instagram and WhatsApp apply their own privacy policies when you follow their links.</p>
      <p>For questions or to request a copy, correction or deletion of your information, email <a className="text-link" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> from the address you used.</p>
      </details>
      <details name="policy"><summary>Artwork &amp; commissions</summary>
      <p>Please ask before reproducing, selling or publishing my work. For commercial use, tell me where and how you’d like to use the piece.</p>
      <p>An inquiry doesn’t place an order or take payment. Confirm the price, usage rights, revisions, delivery and cancellation arrangements with me in writing before committing.</p>
      </details>
      </article>
      <a className="text-link" href={`mailto:${CONTACT_EMAIL}`}>Email Dion</a>
    </div>
  </section>;
}

function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="container footer-bar">
        <div className="footer-brand">
          <a href="#/" className="footer-signature">
            <MobiusMark />
            <span className="footer-wordmark text-small">The Chinese Satellite Archive</span>
          </a>
          <p className="footer-credit text-small">© {new Date().getFullYear()} Dion · Sri Lanka <a className="text-link" href="#/privacy">Privacy &amp; artwork use</a></p>
        </div>
        <nav className="footer-contact" aria-label="Contact and socials">
          <ul>
            {footerContacts.map(({ href, label, icon }) => (
              <li key={href}>
                <a href={href} className="footer-icon-link" aria-label={label} title={label}>
                  <SiteIcon name={icon} className="footer-icon" />
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </footer>
  );
}

export default function MobiusPortfolio() {
  const [location, setLocation] = useState(readLocation);
  const [modalArt, setModalArt] = useState(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [position, setPosition] = useState(0);
  const move = useCallback(step => setPosition(current => current + step), []);
  const selectPrint = useCallback(art => {
    const step = mod(artworks.indexOf(art) - position, artworks.length);
    if (!step) setModalArt(art);
    else move(step > artworks.length / 2 ? step - artworks.length : step);
  }, [position, move]);
  const isStudio = location.path === "/studio";
  const activeRoute = location.path === privacy.path ? privacy : routes.find((item) => item.path === location.path) ?? routes[0];
  const inquiryArt = resolveArtworkReference(artworks, location.reference);

  useEffect(() => {
    function syncRoute() {
      setLocation(readLocation());
      setModalArt(null);
      setMenuOpen(false);
    }

    window.addEventListener("hashchange", syncRoute);
    window.addEventListener("popstate", syncRoute);
    return () => {
      window.removeEventListener("hashchange", syncRoute);
      window.removeEventListener("popstate", syncRoute);
    };
  }, []);

  useEffect(() => {
    const pageTitle = isStudio ? "Studio" : location.isContact ? "Contact" : activeRoute.label;
    document.title = !isStudio && activeRoute.path === "/" ? "The Chinese Satellite Archive | Art by Dion" : `${pageTitle} | The Chinese Satellite Archive`;
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, [activeRoute, isStudio, location.isContact]);

  const closeModal = useCallback(() => setModalArt(null), []);

  const navigateModal = useCallback((direction) => {
    if (location.path === "/work") move(direction);
    setModalArt((currentArt) => {
      if (!currentArt) return currentArt;

      const currentIndex = artworks.findIndex((art) => art.id === currentArt.id);
      return artworks[mod(currentIndex + direction, artworks.length)];
    });
  }, [location.path, move]);

  if (isStudio) {
    return <Suspense fallback={<div className="desktop-gallery-loading" role="status" aria-label="Loading studio"><MobiusMark animated /></div>}><StudioPage /></Suspense>;
  }

  return (
    <MotionConfig reducedMotion="user">
    <div className="portfolio relative min-h-screen overflow-x-clip">
      <div className="pointer-events-none absolute inset-0 z-0 bg-[linear-gradient(180deg,rgba(5,10,18,0)_0%,rgba(5,10,18,0.36)_100%)]" />

      <div className="pointer-events-none absolute inset-0 z-0 opacity-[0.04] [background-image:linear-gradient(90deg,rgba(255,255,255,.7)_1px,transparent_1px)] [background-size:72px_72px]" />

      <div className="pointer-events-none absolute inset-x-0 top-0 z-0 h-40 bg-gradient-to-b from-sky-200/10 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-0 h-28 bg-gradient-to-t from-sky-400/[0.045] to-transparent" />

      <header className="site-header">
        <div className="container site-header-inner">
          <a className="site-brand" href="#/" onClick={() => setMenuOpen(false)}>
            <MobiusMark />
            <div className="label">Art by Dion</div>
            <div className="site-wordmark">The Chinese Satellite Archive</div>
          </a>

          <nav aria-label="Main navigation" className="site-nav desktop-nav">
            {routes.slice(1).map((item) => (
              <a
                key={item.path}
                href={`#${item.path}`}
                aria-current={!location.isContact && activeRoute.path === item.path ? "page" : undefined}
              >
                {item.label}
              </a>
            ))}
            <a href="/atlas/">Atlas</a>
          </nav>

          <div className="header-actions">
            <a
              href="#/contact"
              onClick={() => setMenuOpen(false)}
              aria-current={location.isContact ? "page" : undefined}
              className="btn btn--primary"
            >
              Contact
            </a>

            <button
              type="button"
              onClick={() => setMenuOpen((open) => !open)}
              className="btn btn--secondary menu-toggle"
              aria-expanded={menuOpen}
              aria-controls="mobile-navigation"
            >
              {menuOpen ? "Close" : "Menu"}
            </button>
          </div>
        </div>
      </header>

      <AnimatePresence>
        {menuOpen && (
          <motion.nav
            id="mobile-navigation"
            aria-label="Mobile navigation"
            className="site-nav mobile-nav"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
          >
            <div className="container">
              {routes.map((item) => (
                <a
                  key={item.path}
                  href={`#${item.path}`}
                  onClick={() => setMenuOpen(false)}
                  aria-current={!location.isContact && activeRoute.path === item.path ? "page" : undefined}
                >
                  {item.label}
                </a>
              ))}
              <a href="/atlas/">Atlas</a>
            </div>
          </motion.nav>
        )}
      </AnimatePresence>

      <main className="relative" data-route={activeRoute.path}>
        <HomePage paused={!!modalArt || menuOpen} move={move} position={position} onSelect={activeRoute.path === "/work" ? selectPrint : setModalArt} page={location.isContact ? "/contact" : activeRoute.path} />
        <AnimatePresence mode="wait">
          <motion.div
            className="destination"
            key={location.isContact ? "/contact" : activeRoute.path}
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.32, ease: "easeOut" }}
          >
            {activeRoute === privacy && <PrivacyPage />}
            {activeRoute.path === "/work" && <WorkPage onSelect={setModalArt} position={position} move={move} blocked={!!modalArt || menuOpen} />}
            {activeRoute.path === "/about" && <AboutPage />}
            {activeRoute.path === "/commissions" && (
              <CommissionPage type={location.type} artwork={inquiryArt} isContact={location.isContact} />
            )}
          </motion.div>
        </AnimatePresence>
      </main>

      <SiteFooter />

      <ArtworkModal
        art={modalArt}
        onClose={closeModal}
        onInquire={closeModal}
        onNavigate={navigateModal}
      />
    </div>
    </MotionConfig>
  );
}
