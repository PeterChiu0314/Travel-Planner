import { memo, useEffect, useRef, useState } from "react";

// Each crown has a position, radius and the completion fraction at which it blooms.
const rear = [
  [14,54,6,.8], [23,51,8,.6], [32,50,6,.4], [41,50,7,1], [54,50,9,.75],
  [65,51,7,.5], [76,52,6,1], [99,54,6,.9], [117,57,6,.65], [131,58,7,1],
  [149,56,6,.15], [157,54,8,.33], [167,54,7,.55], [178,52,6,.75], [188,48,7,.45],
  [199,44,7,.22], [211,41,6,.68], [221,39,7,.88], [232,37,8,.5], [243,35,7,.28],
  [254,36,7,.42], [264,35,5,1], [313,41,6,.82], [323,40,7,.46], [333,38,7,.67],
  [343,38,7,1], [354,35,8,.54],
];
const front = [
  [3,59,8,1], [17,58,8,.7], [35,56,7,1], [45,57,9,.6], [59,55,9,.9],
  [72,54,10,.72], [87,53,8,.4], [98,53,9,1], [111,54,7,.84], [123,54,10,.6],
  [136,55,8,.36], [149,54,8,.75], [175,55,7,.9], [185,54,9,.6], [196,53,6,.48],
  [206,52,9,.3], [217,49,9,.58], [229,47,8,.2], [240,44,8,.4], [251,43,9,.6],
  [262,42,6,1], [307,43,7,.69], [318,44,8,.25], [328,45,9,.5], [339,44,8,1],
  [350,46,8,.78], [360,47,7,.64],
];

function Flowers({ points, progress }) {
  return points.map(([x, y, radius, stage], index) => (
    <g key={x} transform={`translate(${x} ${y}) scale(${radius / 8})`}>
      <g className="prep-flower" data-open={progress >= stage}
        style={{ transitionDelay: progress < stage ? "0ms" : `${stage === 1 ? 600 + index * 16 : index * 9}ms` }}>
        <path fill={["#e7aca9", "#edbcb3", "#e8a6aa", "#efc3bb"][index % 4]}
          d="M-8 2Q-10 -2 -6 -4Q-5 -7 -2 -6Q1 -10 5 -5Q10 -5 8 2Q2 7 -8 2Z" />
        <path fill="#ffded3" opacity=".72" d="M-7 -3Q-6 -6 -4 -5Q-2 -9 1 -6Q5 -7 6 -3Q4 -4 2 -3Q0 -4 -2 -2Q-5 -4 -7 -3" />
      </g>
    </g>
  ));
}

function Hills({ progress, luggage }) {
  return <>
    {!luggage && <circle className="prep-sun" cx="307" cy="36" r="18" fill="#f2d7a7"
      style={{ transform: `translateY(${-26 * (.77 * progress + .23 * progress ** 4) - 7 * progress ** 5}px)` }} />}
    <path fill="#e1ebe2" d={luggage
      ? "M0 19L33 28L54 21L99 38L151 26L187 35L220 28L244 34L293 21L310 27L345 12L360 19V72H0Z"
      : "M0 47L37 35L56 38L84 31L130 46L183 26L201 30L232 17L266 30L293 33L309 29L325 30L347 18L360 19V72H0Z"} />
    <path fill="#c9ddce" d={luggage
      ? "M0 32L34 40L64 31L125 48L177 38L211 42L258 29L298 34L341 22L360 27V72H0Z"
      : "M0 53L39 39L104 49L144 41L198 45L257 25L293 35L329 22L360 32V72H0Z"} />
    {!luggage && <Flowers points={rear} progress={progress} />}
    <path fill="#9fbfae" d={luggage ? "M0 35Q44 48 90 47T196 54T284 45L360 34V72H0Z"
      : "M0 61Q48 41 120 57Q174 60 214 42T315 43L360 35V72H0Z"} />
    {!luggage && <>
      <g fill="#50776a" transform="translate(286 9)"><path d="M0 -7L1 0Q7 6 14 5L11 8H8V11Q13 15 17 14L13 17H10V20Q16 24 19 23L14 26H11V29Q16 32 21 32L16 35H13V45H-13V35H-16L-21 32Q-16 32-11 29V26H-14L-19 23Q-16 24-10 20V17H-13L-17 14Q-13 15-8 11V8H-11L-14 5Q-7 6-1 0Z"/></g>
      <Flowers points={front} progress={progress} />
    </>}
    <path fill="#79a18a" d={luggage ? "M0 46Q108 71 176 60T295 52T360 43V72H0Z"
      : "M0 61Q119 46 175 55Q200 56 219 51T262 43Q276 40 288 42T322 45L360 46V72H0Z"} />
  </>;
}

function Train({ progress }) {
  return <>
    <path d="M0 62H360" stroke="#f7faf5" strokeWidth="4" />
    <path d="M0 62H360" stroke="#92a69d" strokeWidth="2" strokeDasharray="5 4" />
    <path d="M0 62H360" stroke="#527968" strokeWidth="3" pathLength="100" strokeDasharray="100"
      strokeDashoffset={(1 - progress) * 100 * 320 / 360} />
    <g className="prep-train" style={{ transform: `translateX(${progress === 1 ? 870 : 36 + 320 * progress}px)` }}>
      {[0, 1, 2, 3, 4].map(index => <g key={index} transform={`translate(${-93 - 80 * index} 0)`}>
        <rect x="-77" y="42" width="78" height="18" rx="3" fill="#fafbf7" stroke="#839e93" />
        <path d="M-69 49H-6" stroke="#698a81" strokeWidth="5" strokeDasharray="8 3" />
        <path d="M-77 55H1" stroke="#769b98" strokeWidth="2" />
      </g>)}
      <path d="M-87 42H-48C-31 42 -28 49 -18 51Q3 55 -1 59Q-3 61 -89 60V44Z" fill="#fafbf7" stroke="#79958c"/>
    <path d="M-81 49H-49" stroke="#698a81" strokeWidth="5" strokeDasharray="8 3"/>
    <path fill="#46675f" d="M-45 44Q-36 44-24 51H-37Q-41 50-45 44Z"/>
    <path d="M-89 55H-32L-12 57H-89Z" fill="#769b98"/>
    </g>
  </>;
}

// x, ground level, width, height, colour. Keep reveal order independent of paint order.
const colors = ["#527b71", "#d3a36c", "#849caa", "#e1c79f", "#74937e", "#ae7c65", "#5f8089", "#bdad80"];
const cases = [
  [332,52,25,32,0], [314,60,28,18,1], [293,53,22,28,2], [277,60,19,16,3], [258,51,26,35,4],
  [234,58,26,24,5], [213,54,23,31,6], [195,61,27,16,7], [175,52,26,29,1], [155,58,24,33,0],
  [132,53,22,24,7], [113,58,22,31,5], [92,51,26,33,2], [74,60,19,18,3], [55,52,24,29,4],
  [34,59,27,20,6],
];
const pile = [
  [278,32,30,35,6], [223,35,29,28,2], [309,30,35,24,5], [249,31,27,36,1], [196,38,26,22,0],
  [330,35,22,29,7], [265,2,32,23,4], [296,9,27,33,2], [232,9,27,32,0], [213,15,21,17,3],
  [318,8,22,17,3], [245,-19,29,23,5], [278,-19,32,33,1], [300,-17,22,20,4], [261,-41,28,31,6],
  [287,-48,23,17,3], [262,-68,29,19,7],
];
const byDepth = cases.map((_, i) => i).sort((a, b) => cases[a][1] - cases[b][1]);
const backToFront = pile.map((_, i) => i).reverse();

function Suitcase({ position, index, falling = false, visible = true }) {
  const [x, y, w, h, color] = position;
  const wide = h <= 24;
  const faceRight = !wide && [0, 1, 4, 7, 9, 12, 14].includes(index);
  const height = wide ? h : h - 2;
  return <g transform={`translate(${x} ${y}) scale(${faceRight ? -1 : 1} 1)`}>
    <g className={falling ? "prep-fall" : "prep-case"} data-visible={visible}
      style={falling ? { animationDelay: `${index * 77}ms`, "--drop": `${-153 - y}px` } : undefined}>
      <ellipse rx={w * .57} ry="1.6" cy="1" fill="#234635" opacity=".2" />
      <g transform={`translate(${-w / 2} ${-h})`}>
        {color === 3 ? <>
          <path d="M5 2Q9 -16 14 2" stroke="#81694f" strokeWidth="1.8" fill="none" />
          <path d="M2 0H17L20 17H0Z" fill="#eed9b7" />
          <path d="M2 0L5 17H0Z" fill="#ba9876" />
        </> : <>
          <path d={`M${w / 2 - (wide ? 4 : 6)} 1v-${wide ? 4 : 8}h8V1`} stroke="#4b6057" strokeWidth="1.6" fill="none" />
          {!wide && <path d={`M4 ${h - 3}v3m${w - 10} -3v3`} stroke="#3d554c" strokeWidth="3" strokeLinecap="round" />}
          <rect width={w} height={height} rx="4" fill={colors[color]} />
          <rect x={w - 6} width="6" height={height} rx="3" fill="#253932" opacity=".13" />
          {wide ? <>
            <path d={`M0 7H${w}`} stroke="#4b4032" opacity=".32" />
            <rect x={w / 2 - 3} y="5" width="6" height="4" rx="1" fill="#f9e5bd" />
          </> : <path d={`M5 5V${h - 7}M10 5V${h - 7}M15 5V${h - 7}`} stroke="white" strokeWidth="1.5" strokeLinecap="round" opacity=".28" />}
        </>}
      </g>
    </g>
  </g>;
}

function Baggage({ progress }) {
  const count = progress ? Math.max(1, Math.floor(progress * cases.length)) : 0;
  return <>
    {progress === 1 && backToFront.map(i => <Suitcase key={i} position={pile[i]} index={i} falling />)}
    <path d="M0 62H360" stroke="#f7faf5" strokeWidth="4" />
    <path d="M360 62H0" stroke="#4a715e" strokeWidth="3.5" pathLength="100" strokeDasharray="100"
      strokeDashoffset={100 * (1 - progress)} />
    {byDepth.map(i => <Suitcase key={i} position={cases[i]} index={i} visible={i < count} />)}
  </>;
}

function Petals() {
  const layer = useRef(null);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const { clientWidth: width, clientHeight: height, children } = layer.current;
    const animations = Array.from(children, petal => {
      const phase = Math.random() * 6;
      const x = .52 + Math.random() * .57;
      const y = .08 + Math.random() * .35;
      const travel = .32 + Math.random() * .56;
      const frames = Array.from({ length: 41 }, (_, i) => {
        const t = i / 40;
        const dx = width * (x - t * travel + .043 * Math.sin(t * 10 + phase));
        const dy = height * (y + t * (1.06 - y) + .023 * Math.sin(12 * t + phase));
        return {
          transform: `translate(${dx}px,${dy}px) rotate(${phase * 90 + t * 310}deg) scaleX(${.2 + .8 * Math.abs(Math.sin(8 * t + phase))})`,
          opacity: Math.min(.88, t * 6, (1 - t) * 6),
        };
      });
      return petal.animate(frames, { duration: 1450 + Math.random() * 900, delay: 690 + Math.random() * 670 });
    });
    return () => animations.forEach(animation => animation.cancel());
  }, []);
  return <div className="prep-petals" ref={layer} aria-hidden="true">
    {Array.from({ length: 36 }, (_, i) => <svg key={i} width={4 + i % 7} viewBox="0 0 10 10">
      <path fill={["#df9198", "#e8a2a4", "#f2b9b2", "#f3c1bd"][i % 4]} d="M1 1Q8 0 9 6L7 6L8 8Q1 10 1 1" />
    </svg>)}
  </div>;
}

export default memo(function PreparationScene({ luggage, progress }) {
  // Returning to a finished trip shows the final illustration without replaying it.
  const [armed, setArmed] = useState(progress < 1);
  useEffect(() => {
    if (progress < 1) setArmed(true);
  }, [progress]);
  return <>
    <svg className="prep-scene" data-armed={armed} viewBox="0 0 360 72" preserveAspectRatio="none" aria-hidden="true">
      <Hills progress={progress} luggage={luggage} />
      {luggage ? <Baggage progress={progress} /> : <Train progress={progress} />}
    </svg>
    {armed && !luggage && progress === 1 && <Petals />}
  </>;
});
