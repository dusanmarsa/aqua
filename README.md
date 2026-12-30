# Aqua

A living 3D aquarium in the browser. Build a tank, stock it, look after the water, or just watch.

**[Open the live demo](https://dusanmarsa.github.io/aqua/)**

[![A planted aquarium with small fish swimming among driftwood, rocks and tall plants](docs/screenshot.jpg)](https://dusanmarsa.github.io/aqua/)

## Run it

```sh
npm install
npm run dev        # http://localhost:5173
```

For a production build, run `npm run build` and then `npm run preview`. The files in `dist/` can be
hosted on any static web server. There is no backend.

Every push to `main` builds the app and publishes it to GitHub Pages (`.github/workflows/pages.yml`).

The first start on a computer can take up to about half a minute while the browser compiles the
shaders. Later starts take a few seconds.

The first start also times a short drawing test and picks Low, Medium or High graphics from it, the screen
size and the device (`src/render/probe.ts`). The result is kept until the graphics card or screen changes. A quality chosen in the
Aquarium panel always wins.

WebGPU is used where the browser has it, otherwise WebGL2.

## Controls

| Input | Action |
| --- | --- |
| Drag / wheel / right-drag | Orbit / zoom / pan |
| Click an animal, plant, rock or piece of wood | Select it |
| `Space` | Pause |
| `1`–`5` | 1×, 2×, 5×, 10×, 50× |
| `O` | Observation mode (hides the interface) |
| `C` | Cinematic camera |
| `H` | Show the whole tank |
| `F` | Full screen |
| `Q` / `E` | Turn the selected or held item |
| `Delete` | Remove the selected item |
| `Esc` | Stop placing, deselect, close, or leave observation |

The aquarium is saved automatically in the browser. Named saves are in the Aquarium panel. Clearing
site data deletes them.

URL options: `?fresh` ignores the automatic save, `?fresh&r=stones` or `?fresh&r=empty` starts another
preset, `?webgl` forces the WebGL2 path, and
`?still` skips the opening shot. Starting with `?fresh` replaces the automatic save the next
time the aquarium saves itself.

## How it is built

- `sim/`: the simulation in [Blood](https://github.com/anomalyco/blood), compiled to WebAssembly and run
  in a Web Worker.
- `src/sim/playback.ts`: blends between simulation frames, so motion stays smooth at any frame rate.
- `src/sim/`: the worker, its client, and the compiled `aqua.wasm`. `layout.ts` is generated.
- `src/render/`: Three.js scene, procedural models and shaders. Shaders are written in TSL, which
  compiles to WGSL for WebGPU and GLSL for WebGL2.
- `scripts/fish/`: builds detailed fish in Blender. `blender -b --factory-startup --python scripts/fish/build.py -- cardinal src/assets/fish`
  writes the mesh and textures; add a folder at the end for preview renders. Species are described in
  `species.py`. Species without built files use
  the procedural models in `src/render/fishModels.ts`, which also hold the swimming style of every fish.
- `src/render/detail.ts`: mirrors, shadows and distant animals draw a lighter version of each mesh.
- `src/data/`: species, plants and compatibility rules.
- `src/ui/`: the interface, in Preact.
- `src/session.ts` and `src/aquarium.ts` connect these parts.

The compiled simulation is included, so Blood is needed only to change it. After editing `sim/`, run
`npm run build:sim`.

What the model covers and leaves out: [docs/MODEL.md](docs/MODEL.md).

## Tests

```sh
npm run typecheck
npm run test:sim                 # needs Blood
npm run dev                      # keep running, then in another terminal:
npm run test:ui                  # all parts, or: npm run test:ui -- build|care|time|save
```

The interface tests drive the installed Google Chrome with real input.
