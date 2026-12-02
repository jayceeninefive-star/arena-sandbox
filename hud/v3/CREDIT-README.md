# Arena HUD v3 — bright stylized kit

**Created by xKronos.** Original work, no third-party game assets, logos, operators or maps.
Matches the ui-v3 lobby/logo look: saturated warm dusk palette, chunky chamfered bevels, gloss, rim light and a dark outline.
All names, tiers and copy are **EXAMPLE until J C approves them**. On-screen copy must never use the banned word; a depleted resource cell is a dim segment, not a caption.

Source: `src/generate.py` (numpy / PIL / cairo-free stylekit). Blender was available but this kit is vector/raster 2D chrome, so it was built with the same inflate-and-light shader as ui-v3. Fonts are referenced from `../hud-v2/fonts/` (Chakra Petch + Barlow Condensed, SIL OFL 1.1); they are not copied here.

## Drop-in geometry

v3 keeps the v2 card metrics so a build can swap frames without retuning the hand layout:

- Card body **72×92 dp**, canvas **92×112 dp** with a **10 dp** pad (2x PNGs are 184×224).
- Portrait window **64×64 dp at (4, 4)** in the body / **(14, 14)** in the canvas. Normal and selected windows are punched to **true alpha = 0**. Disabled and low-supply draw their veil, hatch, lock or power-cell *over* the portrait in that window.
- Cost badge **28×28 dp at (40.67, 70)** in the body, centre **(54.67, 84)**; in the canvas that is **(50.67, 80)** / centre **(64.67, 94)**.
- Sheet reference **245×344 dp**, minimum touch **48 dp**.

Geometry that *did* change (full list in `tokens.json → geometry_changes_from_v2`):

- Uniform **10 dp chamfer** (v2 used mixed angled cuts).
- Tier colours: Standard steel, Veteran bronze/orange, Spec Ops teal, Prototype gold with a purple accent (Veteran was green and Spec Ops purple in v2).
- Cost badge is a glossy hex gem with a recessed slot, not a square plate. Position is unchanged. **No baked digits** — draw them at runtime in Chakra Petch 700, **15 sp** for one digit or **13 sp** for two, colour `#0A0D11`, centred on the slot.
- Resource bar files are named `energy_*`. Height is **36 dp** (v2 was 40). Prefer the 9-slice track + fill; 10 segment cells at **28×22 dp** are also provided. The in-game resource *name* is still **Supply** (EXAMPLE).

## Draw order (cards)

1. Optional: a portrait background or the unit portrait, clipped to the window (64×64 at body (4,4), 6 dp chamfer).
2. `card_frame_<tier>_<state>` (normal/selected have a true hole; disabled/low_supply already include the overlay).
3. **Cost number** at the badge centre, runtime only. Or composite `cost_gem_<state>.png` and draw the number in its slot if you are not using the baked-in gem on the frame.
4. Selected: lift the card **5 dp** in code (glow is already in the 10 dp canvas pad).
5. Low-supply charge: fill teal 0–100% in the trench given by `geometry_dp.low_supply_charge_track_in_window_dp`.

## 9-slice insets (dp, from the image edge)

| Asset | left | top | right | bottom |
|---|---|---|---|---|
| `buttons/btn_*` (168×56 image) | 24 | 20 | 24 | 20 |
| `plates/*` (128×44 image) | 20 | 16 | 20 | 16 |
| `energy/energy_track` (300×36) | 16 | 14 | 16 | 14 |
| `energy/energy_fill` (80×20) | 12 | 10 | 12 | 10 |
| `zone/zone_*` (64×64) | 20 | 20 | 20 | 20 |

Button pressed art is already shifted down 2 dp; do not add a second offset. Stretch only the centre of plates and the energy fill — uniformly scaling the fill capsule pinches the caps.

## Placement zone

`zone_valid.png` (teal `#27D3C3`) and `zone_invalid.png` (red `#F03A4F`). RGB is the glow colour in every pixel; only alpha varies, so there is no dark fringe. Composite additively (`dst + src.rgb * src.a`) or as straight alpha over a dark field. Tile, or 9-slice with the insets above.

## Files

2x is the working set (px = dp×2). 1x is a Lanczos downsample. SVGs sit in `svg/` and do not depend on fonts (outlined / geometric paths only).

| File | Size | Weight | Use |
|---|---|---|---|
| `2x/cards/card_frame_standard_normal.png` | 184x224 RGBA | 14 KB | Card frame, standard normal, 2x. default frame. Portrait window is true alpha=0 on normal/selected. |
| `1x/cards/card_frame_standard_normal.png` | 92x112 RGBA | 6 KB | Card frame, standard normal, 1x. |
| `2x/cards/card_frame_standard_selected.png` | 184x224 RGBA | 14 KB | Card frame, standard selected, 2x. armed / selected frame, gold ring. Portrait window is true alpha=0 on normal/selected. |
| `1x/cards/card_frame_standard_selected.png` | 92x112 RGBA | 6 KB | Card frame, standard selected, 1x. |
| `2x/cards/card_frame_standard_disabled.png` | 184x224 RGBA | 18 KB | Card frame, standard disabled, 2x. locked; hatch + lock over the portrait. Portrait window is true alpha=0 on normal/selected. |
| `1x/cards/card_frame_standard_disabled.png` | 92x112 RGBA | 9 KB | Card frame, standard disabled, 1x. |
| `2x/cards/card_frame_standard_low_supply.png` | 184x224 RGBA | 16 KB | Card frame, standard low_supply, 2x. not enough resource; orange gem, power-cell, charge track. Portrait window is true alpha=0 on normal/selected. |
| `1x/cards/card_frame_standard_low_supply.png` | 92x112 RGBA | 7 KB | Card frame, standard low_supply, 1x. |
| `2x/cards/card_frame_veteran_normal.png` | 184x224 RGBA | 15 KB | Card frame, veteran normal, 2x. default frame. Portrait window is true alpha=0 on normal/selected. |
| `1x/cards/card_frame_veteran_normal.png` | 92x112 RGBA | 6 KB | Card frame, veteran normal, 1x. |
| `2x/cards/card_frame_veteran_selected.png` | 184x224 RGBA | 16 KB | Card frame, veteran selected, 2x. armed / selected frame, gold ring. Portrait window is true alpha=0 on normal/selected. |
| `1x/cards/card_frame_veteran_selected.png` | 92x112 RGBA | 7 KB | Card frame, veteran selected, 1x. |
| `2x/cards/card_frame_veteran_disabled.png` | 184x224 RGBA | 19 KB | Card frame, veteran disabled, 2x. locked; hatch + lock over the portrait. Portrait window is true alpha=0 on normal/selected. |
| `1x/cards/card_frame_veteran_disabled.png` | 92x112 RGBA | 9 KB | Card frame, veteran disabled, 1x. |
| `2x/cards/card_frame_veteran_low_supply.png` | 184x224 RGBA | 17 KB | Card frame, veteran low_supply, 2x. not enough resource; orange gem, power-cell, charge track. Portrait window is true alpha=0 on normal/selected. |
| `1x/cards/card_frame_veteran_low_supply.png` | 92x112 RGBA | 7 KB | Card frame, veteran low_supply, 1x. |
| `2x/cards/card_frame_specops_normal.png` | 184x224 RGBA | 15 KB | Card frame, specops normal, 2x. default frame. Portrait window is true alpha=0 on normal/selected. |
| `1x/cards/card_frame_specops_normal.png` | 92x112 RGBA | 6 KB | Card frame, specops normal, 1x. |
| `2x/cards/card_frame_specops_selected.png` | 184x224 RGBA | 16 KB | Card frame, specops selected, 2x. armed / selected frame, gold ring. Portrait window is true alpha=0 on normal/selected. |
| `1x/cards/card_frame_specops_selected.png` | 92x112 RGBA | 7 KB | Card frame, specops selected, 1x. |
| `2x/cards/card_frame_specops_disabled.png` | 184x224 RGBA | 20 KB | Card frame, specops disabled, 2x. locked; hatch + lock over the portrait. Portrait window is true alpha=0 on normal/selected. |
| `1x/cards/card_frame_specops_disabled.png` | 92x112 RGBA | 9 KB | Card frame, specops disabled, 1x. |
| `2x/cards/card_frame_specops_low_supply.png` | 184x224 RGBA | 17 KB | Card frame, specops low_supply, 2x. not enough resource; orange gem, power-cell, charge track. Portrait window is true alpha=0 on normal/selected. |
| `1x/cards/card_frame_specops_low_supply.png` | 92x112 RGBA | 8 KB | Card frame, specops low_supply, 1x. |
| `2x/cards/card_frame_prototype_normal.png` | 184x224 RGBA | 15 KB | Card frame, prototype normal, 2x. default frame. Portrait window is true alpha=0 on normal/selected. |
| `1x/cards/card_frame_prototype_normal.png` | 92x112 RGBA | 7 KB | Card frame, prototype normal, 1x. |
| `2x/cards/card_frame_prototype_selected.png` | 184x224 RGBA | 16 KB | Card frame, prototype selected, 2x. armed / selected frame, gold ring. Portrait window is true alpha=0 on normal/selected. |
| `1x/cards/card_frame_prototype_selected.png` | 92x112 RGBA | 7 KB | Card frame, prototype selected, 1x. |
| `2x/cards/card_frame_prototype_disabled.png` | 184x224 RGBA | 20 KB | Card frame, prototype disabled, 2x. locked; hatch + lock over the portrait. Portrait window is true alpha=0 on normal/selected. |
| `1x/cards/card_frame_prototype_disabled.png` | 92x112 RGBA | 10 KB | Card frame, prototype disabled, 1x. |
| `2x/cards/card_frame_prototype_low_supply.png` | 184x224 RGBA | 17 KB | Card frame, prototype low_supply, 2x. not enough resource; orange gem, power-cell, charge track. Portrait window is true alpha=0 on normal/selected. |
| `1x/cards/card_frame_prototype_low_supply.png` | 92x112 RGBA | 8 KB | Card frame, prototype low_supply, 1x. |
| `2x/cost/cost_gem_normal.png` | 64x64 RGBA | 5 KB | Standalone cost gem, teal gem, default, 2x (28dp + 2dp pad). Number slot in the centre; no baked digits. |
| `1x/cost/cost_gem_normal.png` | 32x32 RGBA | 2 KB | Standalone cost gem, normal, 1x. |
| `svg/cost_gem_normal.svg` | 64x64 viewBox | 1 KB | Cost gem normal, vector. |
| `2x/cost/cost_gem_low_supply.png` | 64x64 RGBA | 5 KB | Standalone cost gem, orange gem, 2x (28dp + 2dp pad). Number slot in the centre; no baked digits. |
| `1x/cost/cost_gem_low_supply.png` | 32x32 RGBA | 2 KB | Standalone cost gem, low_supply, 1x. |
| `svg/cost_gem_low_supply.svg` | 64x64 viewBox | 1 KB | Cost gem low_supply, vector. |
| `2x/cost/cost_gem_disabled.png` | 64x64 RGBA | 5 KB | Standalone cost gem, grey gem, 2x (28dp + 2dp pad). Number slot in the centre; no baked digits. |
| `1x/cost/cost_gem_disabled.png` | 32x32 RGBA | 2 KB | Standalone cost gem, disabled, 1x. |
| `svg/cost_gem_disabled.svg` | 64x64 viewBox | 1 KB | Cost gem disabled, vector. |
| `2x/energy/energy_track.png` | 600x72 RGBA | 5 KB | Resource bar track, 2x, 9-slice (insets in tokens). 300x36 dp. |
| `1x/energy/energy_track.png` | 300x36 RGBA | 2 KB | Resource bar track, 1x. |
| `2x/energy/energy_fill.png` | 160x40 RGBA | 3 KB | Resource bar fill capsule, 2x. 9-slice into energy_fill_rect; do not uniformly scale. |
| `1x/energy/energy_fill.png` | 80x20 RGBA | 1 KB | Resource bar fill, 1x. |
| `2x/energy/energy_sparkle.png` | 96x40 RGBA | 2 KB | Horizontal sheen overlay to sit on the fill, 2x. |
| `1x/energy/energy_sparkle.png` | 48x20 RGBA | 1 KB | Horizontal sheen overlay, 1x. |
| `2x/energy/energy_seg_full.png` | 56x44 RGBA | 3 KB | Resource segment cell, filled cell, 2x. 28x22 dp. |
| `1x/energy/energy_seg_full.png` | 28x22 RGBA | 1 KB | Resource segment cell, full, 1x. |
| `2x/energy/energy_seg_depleted.png` | 56x44 RGBA | 2 KB | Resource segment cell, used/unfilled cell (dim, no dash text), 2x. 28x22 dp. |
| `1x/energy/energy_seg_depleted.png` | 28x22 RGBA | 1 KB | Resource segment cell, depleted, 1x. |
| `2x/energy/energy_seg_25.png` | 56x44 RGBA | 2 KB | Resource segment cell, 25% filling, 2x. 28x22 dp. |
| `1x/energy/energy_seg_25.png` | 28x22 RGBA | 1 KB | Resource segment cell, 25, 1x. |
| `2x/energy/energy_seg_50.png` | 56x44 RGBA | 3 KB | Resource segment cell, 50% filling, 2x. 28x22 dp. |
| `1x/energy/energy_seg_50.png` | 28x22 RGBA | 1 KB | Resource segment cell, 50, 1x. |
| `2x/energy/energy_seg_75.png` | 56x44 RGBA | 3 KB | Resource segment cell, 75% filling, 2x. 28x22 dp. |
| `1x/energy/energy_seg_75.png` | 28x22 RGBA | 1 KB | Resource segment cell, 75, 1x. |
| `2x/energy/energy_sparkle_01.png` | 48x48 RGBA | 1 KB | Sparkle burst frame 1/4, 2x. 24x24 dp. |
| `1x/energy/energy_sparkle_01.png` | 24x24 RGBA | 0 KB | Sparkle burst frame 1/4, 1x. |
| `2x/energy/energy_sparkle_02.png` | 48x48 RGBA | 3 KB | Sparkle burst frame 2/4, 2x. 24x24 dp. |
| `1x/energy/energy_sparkle_02.png` | 24x24 RGBA | 1 KB | Sparkle burst frame 2/4, 1x. |
| `2x/energy/energy_sparkle_03.png` | 48x48 RGBA | 3 KB | Sparkle burst frame 3/4, 2x. 24x24 dp. |
| `1x/energy/energy_sparkle_03.png` | 24x24 RGBA | 1 KB | Sparkle burst frame 3/4, 1x. |
| `2x/energy/energy_sparkle_04.png` | 48x48 RGBA | 1 KB | Sparkle burst frame 4/4, 2x. 24x24 dp. |
| `1x/energy/energy_sparkle_04.png` | 24x24 RGBA | 0 KB | Sparkle burst frame 4/4, 1x. |
| `2x/crowns/crown_blue.png` | 64x64 RGBA | 5 KB | Crown icon, player / earned, 2x. 32x32 dp. |
| `1x/crowns/crown_blue.png` | 32x32 RGBA | 2 KB | Crown icon, blue, 1x. |
| `2x/crowns/crown_red.png` | 64x64 RGBA | 5 KB | Crown icon, enemy / earned, 2x. 32x32 dp. |
| `1x/crowns/crown_red.png` | 32x32 RGBA | 2 KB | Crown icon, red, 1x. |
| `2x/crowns/crown_grey.png` | 64x64 RGBA | 5 KB | Crown icon, unearned, 2x. 32x32 dp. |
| `1x/crowns/crown_grey.png` | 32x32 RGBA | 2 KB | Crown icon, grey, 1x. |
| `2x/plates/score_plate_player.png` | 256x88 RGBA | 6 KB | Top-bar player score plate, 2x, 9-slice, teal. Draw the score in the well at runtime. |
| `1x/plates/score_plate_player.png` | 128x44 RGBA | 3 KB | Player score plate, 1x. |
| `2x/plates/score_plate_enemy.png` | 256x88 RGBA | 6 KB | Top-bar enemy score plate, 2x, 9-slice, orange. Draw the score in the well at runtime. |
| `1x/plates/score_plate_enemy.png` | 128x44 RGBA | 3 KB | Enemy score plate, 1x. |
| `2x/plates/timer_plate.png` | 256x88 RGBA | 5 KB | Top-bar timer plate, 2x, 9-slice, gunmetal with a gold lip. Draw the time at runtime. |
| `1x/plates/timer_plate.png` | 128x44 RGBA | 2 KB | Timer plate, 1x. |
| `2x/buttons/btn_primary_normal.png` | 336x112 RGBA | 8 KB | Primary button, normal (default), 2x, 9-slice. No baked label. |
| `1x/buttons/btn_primary_normal.png` | 168x56 RGBA | 3 KB | Primary button, normal, 1x. |
| `svg/btn_primary_normal.svg` | 336x112 viewBox | 1 KB | Primary button, normal, vector (same viewBox as the 2x PNG). |
| `2x/buttons/btn_primary_pressed.png` | 336x112 RGBA | 7 KB | Primary button, pressed (pre-shifted down 2dp), 2x, 9-slice. No baked label. |
| `1x/buttons/btn_primary_pressed.png` | 168x56 RGBA | 3 KB | Primary button, pressed, 1x. |
| `svg/btn_primary_pressed.svg` | 336x112 viewBox | 1 KB | Primary button, pressed, vector (same viewBox as the 2x PNG). |
| `2x/buttons/btn_primary_disabled.png` | 336x112 RGBA | 7 KB | Primary button, disabled (desaturated), 2x, 9-slice. No baked label. |
| `1x/buttons/btn_primary_disabled.png` | 168x56 RGBA | 3 KB | Primary button, disabled, 1x. |
| `svg/btn_primary_disabled.svg` | 336x112 viewBox | 1 KB | Primary button, disabled, vector (same viewBox as the 2x PNG). |
| `2x/buttons/btn_secondary_normal.png` | 336x112 RGBA | 7 KB | Secondary button, normal (default), 2x, 9-slice. No baked label. |
| `1x/buttons/btn_secondary_normal.png` | 168x56 RGBA | 3 KB | Secondary button, normal, 1x. |
| `svg/btn_secondary_normal.svg` | 336x112 viewBox | 1 KB | Secondary button, normal, vector (same viewBox as the 2x PNG). |
| `2x/buttons/btn_secondary_pressed.png` | 336x112 RGBA | 6 KB | Secondary button, pressed (pre-shifted down 2dp), 2x, 9-slice. No baked label. |
| `1x/buttons/btn_secondary_pressed.png` | 168x56 RGBA | 3 KB | Secondary button, pressed, 1x. |
| `svg/btn_secondary_pressed.svg` | 336x112 viewBox | 1 KB | Secondary button, pressed, vector (same viewBox as the 2x PNG). |
| `2x/buttons/btn_secondary_disabled.png` | 336x112 RGBA | 6 KB | Secondary button, disabled (desaturated), 2x, 9-slice. No baked label. |
| `1x/buttons/btn_secondary_disabled.png` | 168x56 RGBA | 3 KB | Secondary button, disabled, 1x. |
| `svg/btn_secondary_disabled.svg` | 336x112 viewBox | 1 KB | Secondary button, disabled, vector (same viewBox as the 2x PNG). |
| `2x/zone/zone_valid.png` | 128x128 RGBA | 3 KB | Placement-zone glow, valid (teal), 2x, 64dp. Additive-friendly. Tile or 9-slice. |
| `1x/zone/zone_valid.png` | 64x64 RGBA | 2 KB | Placement-zone glow, valid, 1x. |
| `2x/zone/zone_invalid.png` | 128x128 RGBA | 3 KB | Placement-zone glow, invalid (red), 2x, 64dp. Additive-friendly. Tile or 9-slice. |
| `1x/zone/zone_invalid.png` | 64x64 RGBA | 2 KB | Placement-zone glow, invalid, 1x. |
| `preview.jpg` | 1600x2384 RGB | 514 KB | Contact sheet for review (checker = transparency). Example numbers and button labels are preview-only; they are not baked into the sprites. |
| `tokens.json` | text | 9 KB | Positions, slice insets, colours, typography. |
| `README.md` | text | 16 KB | This file. |

## Credits

Design: Created by xKronos. Fonts (referenced, not bundled): Chakra Petch and Barlow Condensed, SIL OFL 1.1, from the hud-v2 kit.
