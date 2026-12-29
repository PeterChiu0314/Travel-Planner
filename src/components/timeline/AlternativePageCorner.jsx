import { useId, useLayoutEffect, useRef, useState } from "react";
import { Repeat2 } from "lucide-react";

// The SVG origin is the bottom right of the card. The tip leads the crease
// slightly as it lifts, so the exposed surface changes curvature as well as size.
function foldGeometry(lift, travel) {
  const roll = lift * Math.max(0, 1 - travel / 110);
  const x = 31 + 26 * roll + travel;
  const y = 31 + 19 * roll + travel;
  return { roll, x, y };
}

function PaperCurl({ lift, travel, growth = 1, available }) {
  const id = useId();
  const { roll, x, y } = foldGeometry(lift, travel);
  const iconSize = 13 + roll * 3;
  const iconOffset = -16.5 - roll * 6;
  const lead = roll * (1 - roll);
  const vx = x * (25 / 31 + .065 * roll) + lead * 6;
  const vy = y * (25 / 31 + .025 * roll) + lead * 2;
  const radius = 6 + roll * 4 + travel * .03;
  const outer = `M ${-x} 0 Q ${-x + 7 + roll * 5} ${-9 - roll * 5} ${-vx} ${-vy + radius}
    Q ${-vx} ${-vy} ${-vx + radius + 1} ${-vy}
    Q ${-6 - roll * 5} ${-y + 7 + roll * 9} 0 ${-y}`;
  const ridge = `Q ${-x * .35} ${-y * .55} ${-x} 0`;
  const surface = outer + " " + ridge + " Z";
  return (
    <svg className="visit-paper-curl" viewBox="-80 -80 80 80" aria-hidden="true"
      style={{ transformOrigin: "bottom right", transform: `scale(${growth})` }}>
      <defs>
        <linearGradient id={id + "paper"} gradientUnits="userSpaceOnUse"
          x1={-vx - 2} y1={-vy - 2} x2={-.47 * x} y2={-.47 * y}>
          <stop stopColor="#f3f5f4" />
          <stop offset=".31" stopColor="#fff" />
          <stop offset=".63" stopColor="#fff" />
          <stop offset=".88" stopColor="#f3f5f4" />
          <stop offset="1" stopColor="#bcc6c3" />
        </linearGradient>
        <linearGradient id={id + "back"} gradientUnits="userSpaceOnUse"
          x1={-.48 * x} y1={-.48 * y} x2="0" y2="0">
          <stop stopColor="#c3cdca" />
          <stop offset=".34" stopColor="#edf0ef" />
        </linearGradient>
      </defs>
      <path d={surface} fill="#303b38" opacity={.21 + roll * .1}
        transform={`translate(${-1 - roll * 2.4} ${-1 - roll * 2.1})`}
        style={{ filter: `blur(${2.1 + roll * 1.4}px)` }} />
      <path d={`M 0 ${-y} ${ridge} L 0 0 Z`} fill={`url(#${id}back)`} opacity={Math.max(0, 1 - travel / 75)} />
      {available && (
        <Repeat2 x={iconOffset} y={iconOffset} size={iconSize} strokeWidth={1.6} color="#576560"
          opacity={(.55 + roll * .16) * growth * Math.max(0, 1 - travel / 30)} />
      )}
      <path d={surface} fill={`url(#${id}paper)`} stroke="#bbc5c2" strokeWidth=".5" />
      <path d={outer} fill="none" stroke="#fff" strokeWidth=".7" />
    </svg>
  );
}

// Keep the outgoing face visible while the real card updates underneath.
function captureFace(card) {
  const backgroundColor = window.getComputedStyle(card).backgroundColor;
  const copy = card.cloneNode(true);
  copy.style.backgroundColor = backgroundColor;
  copy.querySelector(".visit-page-corner").remove();
  copy.removeAttribute("data-timeline-item-id");
  copy.querySelectorAll("[id]").forEach(node => node.removeAttribute("id"));
  copy.inert = true;
  copy.setAttribute("aria-hidden", "true");
  copy.classList.add("visit-page-copy");
  return copy;
}

export default function AlternativePageCorner({ available, disabled, onFlip }) {
  const snapshot = useRef(null);
  const resize = useRef(null);
  const frame = useRef(0);
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const amount = useRef(0);
  const [curl, setCurl] = useState({ lift: 0, travel: 0 });
  const label = available ? "切換原行程與備案" : "尚未建立備案";
  useLayoutEffect(() => () => {
    cancelAnimationFrame(frame.current);
    resize.current?.cancel();
    snapshot.current?.remove();
  }, []);

  function animate(duration, update, finish) {
    cancelAnimationFrame(frame.current);
    const start = performance.now();
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    function tick(now) {
      const progress = reduce ? 1 : Math.min(1, Math.max(0, (now - start) / duration));
      update(progress);
      if (progress < 1) frame.current = requestAnimationFrame(tick);
      else finish?.();
    }
    frame.current = requestAnimationFrame(tick);
  }

  function hover(button) {
    if (busy.current || button.disabled) return;
    const target = button.matches(":hover, :focus-visible") ? 1 : 0;
    const start = amount.current;
    animate((target ? 330 : 270) * Math.max(.4, Math.abs(target - start)), p => {
      const eased = 1 - (1 - p) ** 2 * (1 + (target ? -1.6 : .65) * p);
      amount.current = start + (target - start) * eased;
      setCurl({ lift: amount.current, travel: 0 });
    });
  }

  async function turn(event) {
    event.stopPropagation();
    if (busy.current || disabled) return;
    const button = event.currentTarget;
    const card = button.closest(".timeline-item");
    const oldHeight = card.getBoundingClientRect().height;
    const copy = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? null : captureFace(card);
    busy.current = true;
    setPending(true);
    cancelAnimationFrame(frame.current);
    function release() {
      busy.current = false;
      if (button.isConnected) {
        setPending(false);
        if (!applied) hover(button);
      }
    }
    let applied;
    try {
      applied = await onFlip();
    } finally {
      if (!applied || !copy) {
        if (applied) {
          amount.current = 0;
          setCurl({ lift: 0, travel: 0 });
        }
        release();
      }
    }
    if (!applied || !copy || !button.isConnected) return;
    snapshot.current = copy;
    copy.style.height = oldHeight + "px";
    card.after(copy);
    frame.current = requestAnimationFrame(() => {
      const height = card.getBoundingClientRect().height;
      const width = card.clientWidth;
      const duration = 540;
      if (height !== oldHeight) {
        const heights = [{ height: oldHeight + "px" }, { height: height + "px" }];
        const timing = { duration, easing: "ease-in-out" };
        resize.current = card.animate(heights, timing);
        copy.animate(heights, { ...timing, fill: "forwards" });
      }
      animate(duration, p => {
        const travel = (width + height) * p * p * (3 - 2 * p);
        const { x, y } = foldGeometry(amount.current, travel);
        const h = card.clientHeight;
        copy.style.clipPath = `path("M 0 0 H ${width + 1} V ${h + 1 - y} q ${-.35 * x} ${.45 * y} ${-x} ${y} H 0 Z")`;
        setCurl({ lift: amount.current, travel });
      }, () => {
        copy.remove();
        snapshot.current = null;
        // Start the incoming sheet flat even if the pointer is still on the button.
        amount.current = 0;
        setCurl({ lift: 0, travel: 0, growth: 0 });
        animate(520, p => {
          const t = Math.max(0, (p - .08) / .92);
          setCurl({ lift: 0, travel: 0, growth: t * t * (3 - 2 * t) });
        }, release);
      });
    });
  }

  return (
    <div className="visit-page-corner" data-timeline-page-turning={pending || undefined}>
      <PaperCurl {...curl} available={available} />
      <button className="alternative-flip-button" type="button" aria-label={label} title={label}
        disabled={disabled} aria-disabled={pending || disabled} onClick={turn}
        onPointerEnter={event => hover(event.currentTarget)}
        onPointerLeave={event => hover(event.currentTarget)}
        onFocus={event => hover(event.currentTarget)}
        onBlur={event => hover(event.currentTarget)}
      />
    </div>
  );
}
