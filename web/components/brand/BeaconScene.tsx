import { Pause, Play } from "lucide-react";
import { useState } from "react";
import styles from "./BeaconScene.module.css";

// Repeatable positions keep the server and browser artwork identical.
function scatter(n: number) {
  return ((n * 7919 + 173) ** 2 % 10007) / 10007;
}

const stars = Array.from({ length: 145 }, (_, i) => (
  <circle key={i} cx={900 * scatter(i)} cy={415 * scatter(i + 200)}
    r={i % 9 ? 0.85 : 1.65} opacity={0.25 + scatter(i + 400) * 0.75} />
));

const glints = Array.from({ length: 105 }, (_, i) => {
  const depth = scatter(i + 600);
  const x = 550 + (scatter(i + 800) - 0.5) * (95 + depth * 300);
  return <path key={i} d={`M${x} ${492 + depth * 180}h${4 + scatter(i) * 42}`}
    strokeWidth={1 + depth * 2} opacity={scatter(i + 900) * 0.85} />;
});

export function BeaconScene({ compact = false }: { compact?: boolean } = {}) {
  const [paused, setPaused] = useState(false);
  return (
    <div className={compact ? `${styles.scene} ${styles.compact}` : styles.scene} data-paused={paused}>
      <svg viewBox="0 0 900 680" aria-hidden="true" className="block w-full">
        <defs>
          <radialGradient id="sky" cx=".63" cy=".69" r=".69">
            <stop stopColor="#72faff" />
            <stop offset=".21" stopColor="#088ed2" />
            <stop offset=".49" stopColor="var(--twilight, #104994)" />
            <stop offset="1" stopColor="var(--horizon, #06142e)" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="lamp">
            <stop stopColor="white" />
            <stop offset=".12" stopColor="#8fffff" stopOpacity=".94" />
            <stop offset=".48" stopColor="#22ceff" stopOpacity=".32" />
            <stop offset="1" stopColor="#00aaff" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="beam">
            <stop stopColor="#18ccff" stopOpacity="0" />
            <stop offset=".7" stopColor="#4fecff" stopOpacity=".35" />
            <stop offset="1" stopColor="white" />
          </linearGradient>
          <linearGradient id="tower">
            <stop stopColor="#ddffff" />
            <stop offset=".09" stopColor="#5defff" />
            <stop offset=".32" stopColor="#238cc5" />
            <stop offset=".55" stopColor="#11437c" />
            <stop offset=".88" stopColor="#071633" />
            <stop offset="1" stopColor="#2181a7" />
          </linearGradient>
          <linearGradient id="ocean" x2="0" y2="1">
            <stop stopColor="#188dc3" />
            <stop offset=".26" stopColor="var(--deep-water, #0a3b75)" />
            <stop offset="1" stopColor="var(--horizon, #030a18)" />
          </linearGradient>
          <pattern id="ripples" width="181" height="38" patternUnits="userSpaceOnUse">
            <path d="M4 2h82m42 3h25M63 11h40m-8 3h81M0 19h37m23 7h74m-107 5h37m71 4h45"
              stroke="#5dd9ff" strokeOpacity=".27" />
          </pattern>
        </defs>

        <rect width="900" height="680" fill="url(#sky)" />
        <g fill="#b0faff" className={styles.stars}>{stars}</g>
        <g fill="none" stroke="#88edff" strokeOpacity=".23">
          <circle cx="570" cy="189" r="123" />
          <circle cx="570" cy="189" r="162" strokeDasharray="2 8" />
          <path d="M225 363Q512 -62 866 141" />
          <path d="M290 328Q540 76 852 298" strokeDasharray="5 8" />
        </g>
        <g fill="#cfffff" className={styles.nodes}>
          <circle cx="447" cy="189" r="3" />
          <circle cx="693" cy="189" r="3" />
          <circle cx="570" cy="66" r="3" />
        </g>

        {/* Layered headlands and water */}
        <path fill="#1663a0" d="M0 390L216 346 332 418 411 402 485 442 645 440 742 395 770 406 900 326V480H0Z" />
        <path fill="#0a3366" d="M0 343L263 404 353 447 407 442 460 468H655L783 420 811 423 900 375V480H0Z" />
        <path fill="#071d42" d="M0 424L280 448 340 458 398 475H741L900 426V480H0Z" />
        <rect y="475" width="900" height="205" fill="url(#ocean)" />
        <rect y="475" width="900" height="205" fill="url(#ripples)" />
        <ellipse cx="570" cy="510" rx="160" ry="175" fill="url(#lamp)" opacity=".62" />
        <g stroke="#87faff" strokeLinecap="round" className={styles.water}>{glints}</g>

        {/* Lantern, tapered masonry and gallery */}
        <path fill="url(#tower)" d="M541 233H599L623 430H517Z" />
        <path fill="#071737" opacity=".86" d="M536 276Q570 286 604 276L609 316Q570 327 531 316ZM526 361Q570 372 614 361L619 401Q570 412 521 401Z" />
        <path stroke="#aaffff" strokeWidth="5" d="M558 251v13m-5 71v14m-5 58v13" />
        <g fill="#061530" stroke="#47c8ee" strokeWidth="1.5">
          <path d="M520 216H620L600 237H540Z" />
          <path d="M520 216V201H620V216M530 201V216M610 201V216" fill="none" />
          <path d="M540 216V165H600V216Z" />
          <path d="M528 165L564 140H576L612 165Z" />
          <path d="M570 140V119" />
          <circle cx="570" cy="119" r="3" fill="white" />
        </g>
        <rect x="545" y="170" width="50" height="38" fill="#57eaff" />
        <path stroke="#05375b" strokeWidth="3" d="M554 170V208M586 170V208" />
        <g className={styles.sweep}>
          <path fill="url(#beam)" d="M570 189L98 65V237Z" />
          <path fill="url(#beam)" d="M570 189L131 134V176Z" />
          <path transform="rotate(180 570 189)" fill="url(#beam)" d="M570 189L164 84V226Z" />
        </g>
        <circle className={styles.glow} cx="570" cy="189" r="105" fill="url(#lamp)" />
        <circle cx="570" cy="189" r="12" fill="white" />

        {/* Faceted basalt outcrop */}
        <path fill="#04122a" d="M340 491L404 469 432 442 475 435 505 410 548 416 587 400 641 417 657 444 712 452 768 489 687 497 510 493Z" />
        <path fill="#13518a" d="M340 491L404 469 432 442 475 435 505 410 548 416 499 428 473 469 460 450 433 455 423 479ZM548 416L587 400 641 417 594 411 542 457ZM657 444L712 452 768 489 697 463Z" />
        <path fill="#268fba" d="M404 469L432 442 475 435 439 448ZM475 435L505 410 548 416 507 418ZM548 416L587 400 601 405 583 406Z" />
        <path fill="#040e21" d="M215 536L286 506 323 515 359 538ZM735 554L785 523 831 518 900 490V559Z" />
      </svg>
      <button type="button" className="absolute bottom-[12%] right-[8%] rounded-full border border-white/25 bg-slate-950/65 p-2.5 text-white hover:bg-slate-800 motion-reduce:hidden"
        aria-label={paused ? "Play animation" : "Pause animation"} onClick={() => setPaused(!paused)}>
        {paused ? <Play size={15} /> : <Pause size={15} />}
      </button>
    </div>
  );
}
