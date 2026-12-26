# 2D Radiance Cascades Lab

[日本語](README.md)

Signs, lanterns, crystals: whatever is painted as glowing becomes a light source.
This is a WebGL2 demo of 2D global illumination with **Radiance Cascades** that you can play with, and take apart one pass at a time.

### ▶ [Play in your browser](https://kumi0708.github.io/2d-radiance-cascades-lab/?lang=en)

[![A light moving through a rainy neon alley](docs/images/demo-alley.webp)](https://kumi0708.github.io/2d-radiance-cascades-lab/?lang=en)

There is nothing to install or build. Light, shadow, color mixing and bounce light are computed every frame, with nothing baked. All the art is drawn by code, so there are no image assets.

| Crystal cave | Light lab |
|---|---|
| [![Crystal cave](docs/images/hero-cave.jpg)](https://kumi0708.github.io/2d-radiance-cascades-lab/?scene=cave&lang=en) | [![Light lab](docs/images/demo-lab.webp)](https://kumi0708.github.io/2d-radiance-cascades-lab/?scene=lab&lang=en) |

## Controls

| Control | What it does |
|---|---|
| Touch `1` | The cursor carries a light. Click signs, lanterns and crystals to switch them; drag lamps to move them |
| Place lamp `2` | Adds a lamp in the color you pick |
| Paint light `3` / Paint wall `4` / Erase `5` | Your strokes become light sources and occluders |
| Passes and settings | Shows intermediate buffers. Compare them side by side with the final image, or overlay probes and rays |
| `P` / `H` | Pause / hide the UI |

---

## Why bother

A common 2D light is a round gradient added around a source, and it shines straight through walls. With Radiance Cascades, occluders block light, and shadow edges soften naturally with the size and distance of the source. The cost **does not depend on the number of lights**.

![Without occlusion vs. Radiance Cascades](docs/images/compare-occlusion.webp)

The left side ignores occlusion; the right side is Radiance Cascades. Compare the areas under the awnings, beyond the slits and behind the pillars.

## The pipeline

```mermaid
flowchart LR
  A[Art<br>color, emission, occlusion, normal] --> B[Input<br>emission + occlusion]
  B --> C[JFA] --> D[Distance field]
  D --> E[Cascades<br>C5 → C0]
  B --> E
  E --> F[Light from<br>4 directions] --> G[Lighting<br>normals, mist, rain]
  A --> G
  G --> H[Reflection] --> I[Bloom<br>tone mapping]
  F -. bounce light for the next frame .-> B
```

![Output of each pass](docs/images/pipeline.webp)

The numbers match the sections below. Every one of these images is available in the demo under "Passes and settings".

## How it works

### 1–2. G-buffer: color, normal, emission, occlusion

The 704×384 pixel art is drawn onto a canvas that stores color, emission, occlusion and height together ([painter.js](src/painter.js)). Normals come from the slope of the height, so mortar lines and rock cracks catch the light. The pedestrian, cat, fireflies and placed lamps are drawn on top each frame.

### 3. What the rays see

The light solver receives a single texture: RGB is emission and alpha is occlusion. There is no list of lights. Any glowing pixel is a source, which is why a sign casts light in the shape of its letters.

### 4–5. JFA and the distance field

Stepping a ray one pixel at a time is slow, so we first compute the distance to the nearest occluder.

- **Jump Flooding (JFA)**: each pixel checks eight neighbors at 512, 256, … , 1 px and keeps the coordinate of the closest occluder. At 704×384 this takes 10 passes.
- **Sphere tracing**: nothing lies within that distance, so the ray can jump that far. Distances are measured between pixel centers, so each jump is shortened by $\sqrt{2}$ px to avoid passing through anything.

### 6. Cascades: the core idea

Tracing long rays in every direction from every pixel would be accurate, but takes far too many rays. Radiance Cascades saves work with two observations.

- **Nearby light** changes a lot with position, but needs few directions
- **Distant light** barely changes with position, but needs many directions

So each level handles one distance band. Going up a level doubles the probe spacing, and multiplies both the direction count and the distance by four.

| Level $i$ | Probe spacing $2^i$ | Directions $4 \cdot 4^i$ | Distance band $\left[\frac{4^i-1}{3}, \frac{4^{i+1}-1}{3}\right]$ |
|:-:|--:|--:|--:|
| C0 | 1 px | 4 | 0–1 px |
| C1 | 2 px | 16 | 1–5 px |
| C2 | 4 px | 64 | 5–21 px |
| C3 | 8 px | 256 | 21–85 px |
| C4 | 16 px | 1,024 | 85–341 px |
| C5 | 32 px | 4,096 | 341–1,365 px |

Each level up has a quarter of the probes and four times the directions, so **every level stores the same amount of data**. The last level only has to reach past the screen diagonal $D$, which takes $\lceil \log_4(3D+1) \rceil$ levels: six at this resolution.

![Probe and ray layout](docs/images/probes.webp)

<sub>Rays around one point. Yellow is C2, green is C3 and blue is C4; squares mark the probes of each level. Only one in four rays is drawn from C4 up, for clarity.</sub>

Isolating the light carried by each level shows how they divide up the distance.

![Contribution of each level](docs/images/cascade-contribution.webp)

On the GPU, each tile of the texture holds one direction. More tiles means smaller tiles, and the total size never changes.

![Cascade textures](docs/images/cascade-atlas.webp)

### 7. Merging from far to near

Levels are combined from C5 down to C0. If a ray is blocked, it returns the light it hit. If not, it takes the light from the level above.

$$L_i = L_{\text{near}} + T_{\text{near}} \cdot \frac{1}{4}\sum_{k=0}^{3} L_{i+1,\,4r+k}$$

$T$ is transmittance and $r$ is the ray index. The level above has four times the directions, so the four matching rays are averaged. In space, the result is interpolated bilinearly between the four closest probes. Averaging the four directions of C0 gives the light reaching each pixel, its fluence.

**Bilinear fix**: with plain interpolation, the end of a lower ray does not line up with the start of the upper rays, and light leaks through the seam. Instead, we trace four rays, one toward the starting point of each of the four probes.

![Effect of the bilinear fix](docs/images/bilinear-fix.webp)

On the left, ring-shaped steps surround the blue light. In the middle they are gone, and the result is close to brute force on the right.

**Falloff**: ray transmittance is multiplied by $e^{-\sigma d}$. At zero, light floods the whole alley and the colors blend together, as in the top row of the atmosphere figure below.

### 8. Turning light into a picture

The rest is what this demo adds to make the image richer.

- **Directional lighting**: the four directions of C0 are kept separate and combined with the normals. With red light from the left and blue from the right, the two sides of a bump take different colors.
- **Occluder surfaces**: no light reaches the inside of a wall, so it would be pure black. Mipmaps gather light from nearby empty pixels and let it seep in, fading with depth.
- **Bounce light**: light landing on a surface is multiplied by its color and added to the emission of the next frame. Repeating this over frames approaches multiple bounces.

![Effect of bounce light and normals](docs/images/surface.webp)

- **Mist and rain**: mist scatters the local fluence, and raindrops glow with nearby light. Rain falling past a neon sign takes on its color.
- **Wet street and water**: the lit image is mirrored at the waterline and blurred according to gloss. Puddles reflect sharply; paving stones stretch the reflection vertically.
- **Bloom and tone mapping**: six levels of downsampling and upsampling spread the light. Tone mapping keeps saturation and lets only the brightest cores turn white.

![Effect of falloff and atmosphere](docs/images/atmosphere.webp)

## Accuracy and speed

The "Reference" view traces 1,024 rays per pixel by brute force. It runs inside the demo, which also reports the error.

![Comparison with the reference](docs/images/reference.webp)

| Scene | Mean error vs. reference |
|---|--:|
| Neon alley | 3.5% |
| Crystal cave | 3.7% |
| Light lab | 4.3% (7.4% without the bilinear fix) |

<sub>Σ\|difference\| ÷ Σreference over empty pixels, excluding the inside of occluders. Occluders show color in the RC image because of the seeping step described above.</sub>

| Setting (neon alley, Apple M2, Chrome) | Frame time |
|---|--:|
| Full 704×384 + bilinear fix (default) | about 17 ms |
| Full, no bilinear fix | about 10 ms |
| Half 352×192 + bilinear fix | about 6–10 ms |

<sub>Median at 1408×768 output, waiting for the GPU to finish each frame. The demo switches to half by itself when the frame rate drops.</sub>

## Limits

- Lights and occluders outside the screen are not part of the computation.
- Around tiny sources of 1–2 px, the low direction count can show up as a pattern.
- Bounce light uses the previous frame, so it takes a few frames to catch up with sudden changes.

## Run it locally

```bash
node tools/serve.mjs
```

Then open `http://localhost:8123/`. There are no dependencies. You need a browser with WebGL2 that can render to floating-point textures.

| File | Role |
|---|---|
| [src/shaders.js](src/shaders.js) | GLSL for every pass. `FS_CASCADE` is the core |
| [src/renderer.js](src/renderer.js) | Buffers, pass order and error measurement |
| [src/painter.js](src/painter.js) | Generates the pixel art and normals |
| [src/scenes/](src/scenes) | The three scenes. Draw art with emission `e` and occlusion `occ` to add your own |
| [src/overlay.js](src/overlay.js) | Probe and ray overlay |

## References

- [Radiance Cascades: 2D Global Illumination (SpriteCook)](https://www.spritecook.ai/blog/radiance-cascades-2d-global-illumination): the starting point for this project, including the cascade parameters, bilinear fix and falloff
- [Radiance Cascades: Building Real-Time Global Illumination (Jason McGhee)](https://jason.today/rc): an explanation full of interactive figures
- C. M. J. Osborne, A. Sannikov, [Radiance Cascades: A Novel High-Resolution Formal Solution for Multidimensional Non-LTE Radiative Transfer](https://arxiv.org/abs/2408.14425)
- R. Freeman, A. Sannikov, A. Margel, [Holographic Radiance Cascades for 2D Global Illumination](https://arxiv.org/abs/2505.02041)

The code and art were written from scratch for this repository.
