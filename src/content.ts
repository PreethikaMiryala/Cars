// Everything the showroom says, and the cars it shows. The marque (Arvane) and the model names are made up.
// The three 3D models are other people's work under Creative Commons: their credits are in CREDITS below,
// shown in the menu, and kept inside each .glb (asset.extras). Keep them with the models wherever they go.

export const BRAND = { marque: "Arvane", hall: "Rotunda" };

export interface Paint { name: string; hex: string; metal: number; rough: number }
export const PAINTS = {
  silver: { name: "Dot Grey", hex: "#a8a8ae", metal: 0.8, rough: 0.34 },
  chalk: { name: "Cell White", hex: "#f2f2f3", metal: 0.05, rough: 0.34 },
  red: { name: "Surplus", hex: "#f2542d", metal: 0.15, rough: 0.32 },
  ruby: { name: "Peak", hex: "#c23e1c", metal: 0.2, rough: 0.3 },
  yellow: { name: "Ember", hex: "#ff7a55", metal: 0.1, rough: 0.34 },
  blue: { name: "Graphite", hex: "#3a3a3e", metal: 0.3, rough: 0.32 },
  green: { name: "Well Grey", hex: "#8e8e93", metal: 0.25, rough: 0.32 },
  black: { name: "Ink", hex: "#111111", metal: 0.45, rough: 0.28 },
} satisfies Record<string, Paint>;
export type PaintKey = keyof typeof PAINTS;

export type PartName = "doorL" | "doorR" | "hood" | "trunk" | "wing";
export type ToggleKey = "lights" | "doors" | "hood" | "trunk" | "wing";

export interface CarConfig {
  id: string;
  file: string;
  name: string;
  year: string;
  tag: string;
  specs: [string, string][];
  paint: RegExp; // material names that take the paint
  paints: PaintKey[];
  rim?: number; // rim-light strength in the dark
  half: [number, number]; // half width and half length (m)
  axles: [number, number]; // front and rear axle z (m)
  lights: {
    head: [number, number, number];
    tail: [number, number, number];
    emissive: { re: RegExp; color: number; k: number; map?: boolean }[];
  };
  parts: {
    door: { angle: number };
    hood?: { angle: number };
    trunk?: { angle: number };
    wing?: { lift: number; back: number; tilt: number };
  };
  toggles: [ToggleKey, string][];
}

export const CARS: CarConfig[] = [
  {
    id: "halvard", file: "models/halvard.glb", name: "Halvard", year: "2014", tag: "Plug-in hybrid V8 · two electric motors",
    specs: [["880", "hp"], ["2.6 s", "0–60 mph"], ["212", "mph top"]],
    paint: /Body_Paint/, paints: ["silver", "black", "red", "yellow", "blue", "chalk"],
    half: [1.0, 2.25], axles: [1.27, -1.46],
    lights: {
      head: [0.71, 0.63, 1.9], tail: [0.63, 0.73, -1.98],
      emissive: [{ re: /^Glass_Bumped/, color: 0xdfeaff, k: 5 }, { re: /Tail_Light_Base/, color: 0xff1a08, k: 3.2 }],
    },
    parts: { door: { angle: 58 }, wing: { lift: 0.13, back: 0.05, tilt: 9 } },
    toggles: [["lights", "Lights"], ["doors", "Doors"], ["wing", "Rear wing"]],
  },
  {
    id: "sella", file: "models/sella.glb", name: "Sella", year: "2020", tag: "Naturally aspirated 4.0 flat-six",
    specs: [["410", "hp"], ["4.3 s", "0–60 mph"], ["186", "mph top"]],
    paint: /Carpaint/, paints: ["chalk", "silver", "red", "blue", "green", "black"], rim: 1.9,
    half: [0.98, 2.15], axles: [1.19, -1.29],
    lights: {
      head: [0.67, 0.64, 1.9], tail: [0.66, 0.79, -1.82],
      emissive: [{ re: /phong8SG1/, color: 0xffffff, k: 5, map: true }, { re: /phong12SG1/, color: 0xff1a08, k: 4 }],
    },
    parts: { door: { angle: 60 }, hood: { angle: 46 } },
    toggles: [["lights", "Lights"], ["doors", "Doors"], ["hood", "Front trunk"]],
  },
  {
    id: "sella-r", file: "models/sella-r.glb", name: "Sella R", year: "2024", tag: "Track-bred flat-six · 9,000 rpm",
    specs: [["490", "hp"], ["3.3 s", "0–60 mph"], ["190", "mph top"]],
    paint: /Paint_Material/, paints: ["ruby", "yellow", "blue", "green", "chalk", "black"], rim: 1.7,
    half: [0.98, 2.15], axles: [1.19, -1.29],
    lights: {
      head: [0.68, 0.63, 1.95], tail: [0.66, 0.78, -1.84],
      emissive: [{ re: /LightA_Material/, color: 0xffffff, k: 5, map: true }, { re: /RED_GLASS/, color: 0xff1a08, k: 4 }],
    },
    parts: { door: { angle: 60 }, hood: { angle: 46 }, trunk: { angle: 34 } },
    toggles: [["lights", "Lights"], ["doors", "Doors"], ["hood", "Front trunk"], ["trunk", "Rear lid"]],
  },
];

export const PART_LABEL: Record<PartName, string> = { doorL: "door", doorR: "door", hood: "front trunk", trunk: "rear lid", wing: "rear wing" };

/** The 3D models' credits, exactly as their licences ask: title, author, source and licence. */
export const CREDITS = [
  {
    car: "Halvard", title: "Porche 918 Spyder 2014", author: "fritgfs", authorUrl: "https://sketchfab.com/fritgfs",
    source: "https://sketchfab.com/3d-models/porche-918-spyder-2014-33ec8529a3e84cf1a3284a769221cc41",
    license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
  },
  {
    car: "Sella", title: "2020_porsche_718_spyder", author: "007 (tangwang920)", authorUrl: "https://sketchfab.com/tangwang920",
    source: "https://sketchfab.com/3d-models/2020-porsche-718-spyder-433c9de37b8a46e18fccfa1c90b5ac27",
    license: "CC BY 4.0", licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
  },
  {
    car: "Sella R", title: "2024 Porsche 718 Spyder RS", author: "007 (tangwang920)", authorUrl: "https://sketchfab.com/tangwang920",
    source: "https://sketchfab.com/3d-models/2024-porsche-718-spyder-rs-a87857f4099642ea870d955c2c2d19e8",
    license: "CC BY 4.0", licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
  },
];
export const CHANGES =
  "The models were modified for this page: meshes merged and compressed, doors and lids split into movable parts, " +
  "paint and glass materials replaced, maker badges, logos and model lettering removed from the textures, materials " +
  "and nodes renamed. The modified Halvard model (from fritgfs's work) is shared under the same CC BY-SA 4.0 licence. " +
  "Studio HDRI: Poly Haven, CC0. Arvane, Halvard and Sella are made-up names for this design concept.";
