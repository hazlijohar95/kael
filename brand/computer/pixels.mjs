// Hand-drawn pixel grids. Each row of a symmetric layer runs up to the centre.
const colors = {
  k: "#100D1B", w: "#FFF6EB", h: "#BAADCA", f: "#DE8D5D", s: "#A65337",
  l: "#E2C8FF", p: "#71305F", d: "#401533", b: "#594579", a: "#332446",
  m: "#444050", g: "#898098", e: "#FAFFFF", u: "#C0A5E2",
};

function draw(rows, x, y, palette = colors) {
  const paths = new Map();
  rows.forEach((row, i) => {
    for (const run of row.matchAll(/(.)\1*/g)) {
      const [pixels, key] = run;
      if (key === ".") continue;
      const fill = palette[key];
      if (!fill) throw new Error("Unknown pixel " + key);
      const segment = `M${x + run.index} ${i + y}h${pixels.length}v1h-${pixels.length}z`;
      paths.set(fill, (paths.get(fill) ?? "") + segment);
    }
  });
  return [...paths].map(([fill, path]) => `<path fill="${fill}" d="${path}"/>`).join("");
}

function mirror(rows, y, half = 16, palette = colors) {
  return draw(rows.map((row) => {
    if (row.length > half) throw new Error(row);
    const side = row.padStart(half, ".");
    return side + [...side].reverse().join("");
  }), 0, y, palette);
}

const hair = mirror([
  "..lw", "lwww", "lw..lwwhwww", "lwwllwwwhwww", "lwwwwwwhwwwww",
  "lwwwwwwwwhwwww", "lwwwhwwwhkkkhwww", "lhwwwwwhkffffhhw", "lhhhhwwksfffff",
  "lkkkkwkkkfffff", "lkffkwkkkkkkff", "lksfkwkffkkff", "lkskkwksfffff",
  "llkwksfffff", "llkwkssfff", "lkllkkksff", "lkppplkks", "lkppplkk",
], 8);
const collar = mirror([
  "lkkkkkkkkkkk", "lklppppppppk", "lkllppppppk", "lkllpppppk", "lkllppppk", "lkllpppk",
], 21);
const hood = draw([
  "..................llll........",
  ".................lbbbbll......",
  ".......llll....llbbbbbbbl.....",
  ".....llbbbbllllbbbaaabbbbl....",
  "....lbbbbbbbbaaabbbaaaabbbl...",
  "...lbbbaaabaabbbllllbbbbaabl..",
  "..lbbaakkkaabblluuuullbbaabl..",
  "..lbakk..kablluukkkkuullbaabl.",
  "..llbk..kalluukkkkkkkkuullaabl",
  "....l..lalluukkkkkkkkkkuullabl",
  "......laluukkkkkkkkkkkkkkuulal",
  ".....laluukkkkkkkkkkkkkkkkuulal",
  ".....lbbakkkkkkkkkkkkkkkkkkabbl",
  ".....lbaakkkkkkkkkkkkkkkkkkaabl",
  "......llaaakkkkkkkkkkkkkkaaall",
  "........llbbaakkkkkkkkaabbll",
  ".........llbbbaakkkkaabbbll",
], -2, 9);

const cubes = [
  ["#D4C8FF", "#A78BFA", "#6D4FD8"],
  ["#A5F3FC", "#22D3EE", "#0E8FA8"],
  ["#FDDC9A", "#F5B544", "#B97E14"],
];
function cube(index, x, y) {
  return draw(["..tt..", "tttttt", "llttss", "lllsss", "lllsss", "..ls.."], x, y,
    {t: cubes[index][0], l: cubes[index][1], s: cubes[index][2]});
}

// Frame positions are shared by the animated SVG and the GIF export.
const lift = [0, -1, -1, -2, -2, -1, -1, 0, 0, 0, 0, 0];
const keys = [0, -1, 0, 0, 0, 0];
const blink = Array.from({length: 24}, (_, i) => i === 20 ? 0 : 1);
const cursor = [1, 1, 1, 1, 0, 0, 0, 0];
const movement = {
  left: lift, center: lift.slice(-3).concat(lift.slice(0, -3)).map(n => Math.max(-1, n)),
  right: lift.slice(-6).concat(lift.slice(0, -6)),
  tap: keys, type: keys.slice(3).concat(keys.slice(0, 3)), blink, cursor,
};
function animated(frame) {
  return (key, body) => {
    const series = movement[key];
    const opacity = key === "blink" || key === "cursor";
    if (frame === "svg") return `<g class="${key}">${body}</g>`;
    if (frame === undefined) return body;
    const value = series[frame % series.length];
    if (opacity) return value ? body : "";
    return `<g transform="translate(0 ${value})">${body}</g>`;
  };
}
function css() {
  const rules = Object.entries(movement).map(([name, series]) => {
    const frames = series.map((v, i) => {
      const style = name === "blink" || name === "cursor" ? "opacity:" + v : `transform:translateY(${v}px)`;
      return `${(i * 100 / series.length).toFixed(3)}%{${style}}`;
    });
    return `@keyframes ${name}{${frames.join("")}}.${name}{animation:${name} ${series.length * 100}ms steps(1,end) infinite}`;
  });
  return `<style>@media (prefers-reduced-motion:no-preference){${rules.join("")}}</style>`;
}
export function sprite(variant, frame) {
  const move = animated(frame);
  const mage = variant === "white-hair";
  const sleeves = mirror([
    "lkkkkkkkkkkkk", "lkppppppppppk", "lkpppkkkkkkkkk", "lkppkkkkkkkkkk", "lkpkkkkkkkkkkk", "lkkkkkkkkkkkkkk", "lkkkkkkkkkkkkkk",
  ], 24, 16, { ...colors, p: mage ? colors.p : colors.b });
  const hand = mage ? ["..fff", ".ffff", "ffkff"] : ["..www", ".wwww", "wwkww"];
  const laptop = mirror([
    "kkkkkkkkk", "kggggggg", "kgmmmmmm", "kmmmmmmm", "kmmmmmmm", "kmmmmmmm", "kmmmmmmm",
    "kkkkkkkkkkkkkk", "kggggggggggggg",
  ], 23, 16, { ...colors, m: mage ? colors.m : colors.w });
  const prompt = mage ? colors.e : colors.k;
  const eyes = mage ? mirror(["ee...", ".ee.."], 18) : mirror(["ee..", "ee.."], 19);
  const body = [
    move("left", cube(0, 5, 3)), move("center", cube(1, 13, 1)), move("right", cube(2, 21, 3)),
    mage ? collar + hair + draw(["...k","kkk."], 16, 20) : hood,
    move("blink", eyes), sleeves, move("tap", draw(hand, 3, 27)),
    move("type", draw(hand.map(row => [...row].reverse().join("")), 24, 27)),
    laptop, draw(["xx", ".xx", "xx"], 12, 26, {x: prompt}),
    move("cursor", draw(["xxxx"], 16, 28, {x: prompt})),
  ].join("");
  return (frame === "svg" ? css() : "") + body;
}

export function icon(variant) {
  const face = variant === "white-hair" ? mirror([
    "..w", "wwww", "w.wwwww", "wwwwwhww", "wwhwwkkw", "hhwkfffk", "kwkkkff", "fwkeef", "sfkfff", "lpksf", "lppkk",
  ], 4, 8) : mirror([
    "ll", "lllllb", "lbbbbba", "lbbaabb", "lballll", "blukkk", "lukkkk", "lkeek", "lkeek", "lbakk", "lbba",
  ], 4, 8);
  return '<rect width="16" height="16" rx="3" fill="#0B0B0F"/>' + face
    + draw(["vv..cc..aa", "vv..cc..aa"], 3, 1, {v:cubes[0][1], c:cubes[1][1], a:cubes[2][1]});
}

export function loader(frame) {
  const move = animated(frame);
  return (frame === "svg" ? css() : "") +
    move("left", cube(0, 1, 3)) + move("center", cube(1, 9, 3)) + move("right", cube(2, 17, 3));
}
