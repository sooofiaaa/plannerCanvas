import type { CritterKey } from "../../shared/types";

const INK = "#4a3350";

const BASE: Record<string, string> = {
  K: INK, W: "#ffffff", P: "#ffb3d1", R: "#f272a8", T: "#8fdcd3", D: "#3fa79f", Y: "#ffe98a",
  O: "#f9a03f", L: "#cdb9f5", V: "#9a7fd6", G: "#a9e5a0", S: "#d9cfe0", B: "#c99a73", p: "#ffe3ee", y: "#fff7cf",
};

/** Draws rows of palette characters as crisp SVG rectangles. "." is transparent. */
function Sprite({ rows, palette, size, label, className }: {
  rows: string[]; palette: Record<string, string>; size: number; label?: string; className?: string;
}) {
  const w = Math.max(...rows.map((r) => r.length));
  const rects = [];
  for (let y = 0; y < rows.length; y++) {
    const row = rows[y];
    for (let x = 0; x < row.length;) {
      const ch = row[x];
      let run = 1;
      while (row[x + run] === ch) run++;
      if (ch !== "." && palette[ch]) {
        rects.push(<rect key={`${x}-${y}`} x={x} y={y} width={run} height={1} fill={palette[ch]} />);
      }
      x += run;
    }
  }
  return (
    <svg
      className={className}
      viewBox={`0 0 ${w} ${rows.length}`}
      width={size}
      height={(size * rows.length) / w}
      shapeRendering="crispEdges"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {rects}
    </svg>
  );
}

const ICONS = {
  home: [
    ".......KK.......",
    "......KRRK......",
    ".....KRRRRK.....",
    "....KRRRRRRK....",
    "...KRRRRRRRRK...",
    "..KRRRRRRRRRRK..",
    ".KKKKKKKKKKKKKK.",
    "...KyyyyyyyyK...",
    "...KyTTyyKKyK...",
    "...KyTTyyKWyK...",
    "...KyyyyyKWyK...",
    "...KyyyyyKWyK...",
    "...KKKKKKKKKK...",
  ],
  book: [
    "..KKKKKKKKKKKK..",
    ".KTTTTTTTTTTTTK.",
    ".KTWWWWWWWWTTTK.",
    ".KTTTTTTTTTTTTK.",
    ".KTWWWWWWTTTTTK.",
    ".KTTTTTTTTTTTTK.",
    ".KTTTTTTTTTTTTK.",
    ".KTTTTRRTRRTTTK.",
    ".KTTTTRRRRRTTTK.",
    ".KTTTTTRRRTTTTK.",
    ".KTTTTTTRTTTTTK.",
    ".KKKKKKKKKKKKKK.",
    ".KWWWWWWWWWWWWK.",
    ".KSSSSSSSSSSSSK.",
    "..KKKKKKKKKKKKK.",
  ],
  calendar: [
    "...KK......KK...",
    ".KKKKKKKKKKKKKK.",
    ".KRRRRRRRRRRRRK.",
    ".KRRRRRRRRRRRRK.",
    ".KKKKKKKKKKKKKK.",
    ".KWWWWWWWWWWWWK.",
    ".KWTTWYYWPPWTTK.",
    ".KWTTWYYWPPWTTK.",
    ".KWWWWWWWWWWWWK.",
    ".KWPPWTTWYYWPPK.",
    ".KWPPWTTWYYWPPK.",
    ".KWWWWWWWWWWWWK.",
    ".KKKKKKKKKKKKKK.",
  ],
  tasks: [
    ".....KKKKKK.....",
    "..KKKKYYYYKKKK..",
    ".KLLKKKKKKKKLLK.",
    ".KWWWWWWWWWWWWK.",
    ".KWWWWWWWWWDDWK.",
    ".KWKKKKWWWDDWWK.",
    ".KWWWWWDWDDWWWK.",
    ".KWKKKKWDDWWWWK.",
    ".KWWWWWWWWWWWWK.",
    ".KWKKKKKKKKWWWK.",
    ".KWWWWWWWWWWWWK.",
    ".KWKKKKKKWWWWWK.",
    ".KWWWWWWWWWWWWK.",
    ".KKKKKKKKKKKKKK.",
  ],
  note: [
    "..KKKKKKKKK.....",
    "..KyyyyyyyKK....",
    "..KyKKKKyyKyK...",
    "..KyyyyyyyKKKK..",
    "..KyKKKKKKyyyK..",
    "..KyyyyyyyyyyK..",
    "..KyKKKKKKKKyK..",
    "..KyyyyyyyyKRRK.",
    "..KyKKKKKyKRRRK.",
    "..KyyyyyyKTTRK..",
    "..KyKKKyKTTTK...",
    "..KyyyyKYYTK....",
    "..KKKKKKKKK.....",
  ],
  cards: [
    "....KKKKKKKKKK..",
    "....KLLLLLLLLK..",
    "..KKKKKKKKKKLK..",
    "..KPPPPPPPPKLK..",
    "KKKKKKKKKKPKLK..",
    "KWWWWWWWWKPKLK..",
    "KWWWKKWWWKPKLK..",
    "KWWKWWKWWKPKLK..",
    "KWWWWKWWWKPKKK..",
    "KWWWKWWWWKPK....",
    "KWWWWWWWWKKK....",
    "KWWWKWWWWK......",
    "KWWWWWWWWK......",
    "KKKKKKKKKK......",
  ],
  gear: [
    "......KKKK......",
    "..KK..KSSK..KK..",
    ".KSSKKKSSKKKSSK.",
    ".KSSSSSSSSSSSSK.",
    "..KSSSKKKKSSSK..",
    "KKKSSKWWWWKSSKKK",
    "KSSSSKWTTWKSSSSK",
    "KSSSSKWTTWKSSSSK",
    "KKKSSKWWWWKSSKKK",
    "..KSSSKKKKSSSK..",
    ".KSSSSSSSSSSSSK.",
    ".KSSKKKSSKKKSSK.",
    "..KK..KSSK..KK..",
    "......KKKK......",
  ],
  heart: [
    "..KKK....KKK....",
    ".KRRRK..KRRRK...",
    "KRWRRRKKRRRRRK..",
    "KRRRRRRRRRRRRK..",
    "KRRRRRRRRRRRRK..",
    ".KRRRRRRRRRRK...",
    "..KRRRRRRRRK....",
    "...KRRRRRRK.....",
    "....KRRRRK......",
    ".....KRRK.......",
    "......KK........",
  ],
  star: [
    ".......KK.......",
    "......KYYK......",
    "......KYYK......",
    ".....KYYYYK.....",
    "KKKKKKYYYYKKKKKK",
    ".KYYYYYYYYYYYYK.",
    "..KYYYYYYYYYYK..",
    "...KYYYYYYYYK...",
    "...KYYYYYYYYK...",
    "..KYYYKKKKYYYK..",
    "..KYKK....KKYK..",
    "..KK........KK..",
  ],
  mail: [
    "KKKKKKKKKKKKKKKK",
    "KKPPPPPPPPPPPPKK",
    "KPKPPPPPPPPPPKPK",
    "KPPKPPPPPPPPKPPK",
    "KPPPKPPPPPPKPPPK",
    "KPPPPKKRRKKPPPPK",
    "KPPPKPKRRKPKPPPK",
    "KPPKPPPKKPPPKPPK",
    "KPKPPPPPPPPPPKPK",
    "KKPPPPPPPPPPPPKK",
    "KKKKKKKKKKKKKKKK",
  ],
  sync: [
    ".....KKKKKK..K..",
    "...KKTTTTTTKKDK.",
    "..KTTKKKKKTTDDK.",
    ".KTTK....KDDDDK.",
    ".KTK.....KKKKKK.",
    ".KK.............",
    ".............KK.",
    ".KKKKKK.....KRK.",
    ".KRRRRK....KRRK.",
    ".KRRKRRKKKKRRK..",
    ".KRK.KKRRRRKK...",
    "..K..KKKKKK.....",
  ],
  plus: [
    "......KKKK......",
    "......KDDK......",
    "......KDDK......",
    "......KDDK......",
    "..KKKKKDDKKKKK..",
    "..KDDDDDDDDDDK..",
    "..KDDDDDDDDDDK..",
    "..KKKKKDDKKKKK..",
    "......KDDK......",
    "......KDDK......",
    "......KDDK......",
    "......KKKK......",
  ],
  trash: [
    "......KKKK......",
    "..KKKKKKKKKKKK..",
    "..KSSSSSSSSSSK..",
    "..KKKKKKKKKKKK..",
    "...KLLKLLKLLK...",
    "...KLLKLLKLLK...",
    "...KLLKLLKLLK...",
    "...KLLKLLKLLK...",
    "...KLLKLLKLLK...",
    "...KLLKLLKLLK...",
    "....KKKKKKKK....",
  ],
  upload: [
    ".......KK.......",
    "......KTTK......",
    ".....KTTTTK.....",
    "....KTTTTTTK....",
    "...KKKTTTTKKK...",
    ".....KTTTTK.....",
    ".....KTTTTK.....",
    ".....KTTTTK.....",
    ".K...KKKKKK...K.",
    ".KRK........KRK.",
    ".KRRKKKKKKKKRRK.",
    ".KRRRRRRRRRRRRK.",
    ".KKKKKKKKKKKKKK.",
  ],
  floppy: [
    "KKKKKKKKKKKKKK..",
    "KLLKWWWWWKLLLLK.",
    "KLLKWWWKWKLLLLLK",
    "KLLKWWWKWKLLLLLK",
    "KLLKKKKKKKLLLLLK",
    "KLLLLLLLLLLLLLLK",
    "KLLKKKKKKKKKKLLK",
    "KLLKWWWWWWWWKLLK",
    "KLLKWKKKKKKWKLLK",
    "KLLKWWWWWWWWKLLK",
    "KLLKWKKKKWWWKLLK",
    "KKKKKKKKKKKKKKKK",
  ],
  clock: [
    ".....KKKKKK.....",
    "...KKyyyyyyKK...",
    "..KyyyyKKyyyyK..",
    ".KyyyyyKKyyyyyK.",
    ".KyyyyyKKyyyyyK.",
    ".KyyyyyKKyyyyyK.",
    ".KyyyyyKKKKKyyK.",
    ".KyyyyyyyKKKyyK.",
    ".KyyyyyyyyyyyyK.",
    "..KyyyyyyyyyyK..",
    "...KKyyyyyyKK...",
    ".....KKKKKK.....",
  ],
  exam: [
    "..KKKKKKKKKKK...",
    "..KWWWWWWWWWK...",
    "..KWWWWWGWWWK...",
    "..KWGWWGWWWWK...",
    "..KWWGGWWKKKKKK.",
    "..KWWWWWWWKyyyK.",
    "..KWRWWRWWKyKyK.",
    "..KWWRRWWWKyyyK.",
    "..KWRWWRWWKyKyK.",
    "..KWWWWWWWKyyyK.",
    "..KWWWWWWWKKKKK.",
    "..KKKKKKKKKKK...",
  ],
  key: [
    "...KKKKK........",
    "..KYYYYYK.......",
    ".KYYKKKYYK......",
    ".KYK...KYK......",
    ".KYYKKKYYKKKKKKK",
    "..KYYYYYYYYYYYYK",
    "...KKKKKKKKYKYKK",
    "..........KK.K..",
  ],
};

export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 20, label, className }: { name: IconName; size?: number; label?: string; className?: string }) {
  return <Sprite rows={ICONS[name]} palette={BASE} size={size} label={label} className={className} />;
}

const EARS: Record<CritterKey, string[]> = {
  bunny: [
    "..KKKK....KKKK..",
    ".KFFFFK..KFFFFK.",
    ".KFIIFK..KFIIFK.",
    ".KFIIFK..KFIIFK.",
    ".KFIIFK..KFIIFK.",
    "...KFFK..KFFK...",
  ],
  cat: [
    "................",
    "................",
    ".KK..........KK.",
    ".KFK........KFK.",
    ".KIFK......KFIK.",
    ".KIIFK....KFIIK.",
  ],
  bear: [
    "................",
    "................",
    "..KKKK....KKKK..",
    ".KFFFFK..KFFFFK.",
    ".KFIIFK..KFIIFK.",
    ".KFIIFK..KFIIFK.",
  ],
  frog: [
    "................",
    "................",
    "..KKKK....KKKK..",
    ".KFWWFK..KFWWFK.",
    ".KFWKFK..KFKWFK.",
    ".KFFFFK..KFFFFK.",
  ],
  chick: [
    "................",
    "................",
    ".......KK.......",
    "......KFFK......",
    ".......KFFK.....",
    "........KK......",
  ],
  hamster: [
    "................",
    "................",
    "................",
    "..KKK......KKK..",
    ".KFIFK....KFIFK.",
    ".KFIFK....KFIFK.",
  ],
};

const FACE = {
  normal: ["KFFWEFFFFFFWEFFK", "KFFEEFFFFFFEEFFK", "KFFEEFFFFFFEEFFK"],
  happy: ["KFFFEEFFFFEEFFFK", "KFFEFFEFFEFFEFFK", "KFFFFFFFFFFFFFFK"],
  sleepy: ["KFFFFFFFFFFFFFFK", "KFEEEEFFFFEEEEFK", "KFFFFFFFFFFFFFFK"],
};

export type Mood = keyof typeof FACE;

const CRITTER_COLORS: Record<CritterKey, { F: string; I: string; N: string }> = {
  bunny: { F: "#ffe6f0", I: "#ff9fc6", N: "#f272a8" },
  cat: { F: "#ffd9a8", I: "#ffb3d1", N: "#f272a8" },
  bear: { F: "#dcb592", I: "#f6dfc8", N: "#7d5a4a" },
  frog: { F: "#a9e5a0", I: "#a9e5a0", N: "#a9e5a0" },
  chick: { F: "#ffe98a", I: "#ffe98a", N: "#f9a03f" },
  hamster: { F: "#f7c9a0", I: "#ffb8cf", N: "#f272a8" },
};

export const CRITTER_NAMES: Record<CritterKey, string> = {
  bunny: "Bunny", cat: "Cat", bear: "Bear", frog: "Frog", chick: "Chick", hamster: "Hamster",
};

export function Critter({ kind, mood = "normal", size = 40, full = false, label, className }: {
  kind: CritterKey; mood?: Mood; size?: number; full?: boolean; label?: string; className?: string;
}) {
  const rows = [
    ...EARS[kind],
    "....KKKKKKKK....",
    "..KKFFFFFFFFKK..",
    ".KFFFFFFFFFFFFK.",
    ...FACE[mood],
    "KFCCFFFNNFFFCCFK",
    "KFCCFFEFFEFFCCFK",
    ".KFFFFFEEFFFFFK.",
    "..KKFFFFFFFFKK..",
    ...(full
      ? ["..KFFFFFFFFFFK..", ".KFFKFFFFFFKFFK.", ".KFFKFFFFFFKFFK.", "..KKFFFFFFFFKK..", "...KFFFKKFFFK...", "...KKKKKKKKKK..."]
      : ["....KKKKKKKK...."]),
  ];
  const c = CRITTER_COLORS[kind];
  return (
    <Sprite
      rows={rows}
      palette={{ K: INK, W: "#fff", E: INK, C: "#ffb8cf", F: c.F, I: c.I, N: c.N }}
      size={size}
      label={label}
      className={className}
    />
  );
}
