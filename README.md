# Khalilpura: Zindagi v5.0.0 (खलीलपुरा: ज़िंदगी)

**Open-World 3D Human Life Journey & Action Game** set in **Khalilpura village, Arwal district, Bihar, India (PIN 804426)** — built for **Android APK (Capacitor 7 + GitHub Actions)** and WebGL2!

![Khalilpura Title Art](public/splash.jpg)

## Direct Android APK Download

- **Latest Direct APK:** https://github.com/ryadav18/khalilpura-life/releases/download/latest/Khalilpura-Life-debug.apk
- **Releases Page:** https://github.com/ryadav18/khalilpura-life/releases/tag/latest

## What's New in v5.0.0

1. **Realistic Player Character & PBR Character Textures (`characterTextures.ts` + `humanoidRig.ts`)**:
   - Sculpted oval cranium (temples, cheekbones, brow ridge, recessed eye sockets, tapered jaw & chin), detailed nose bridge/tip/nostrils, outer/inner ears, sclera + brown iris + pupil + specular catchlight + smooth upper eyelids blinking, upper/lower lips framing the talking mouth cavity, layered swept hair with sideburns & nape volume, and life-stage facial aging (`Bachpan` clean → `Jawani` trimmed mustache → `Grihastha` stubble & beard → `Budhapa` white beard & smile lines).
   - Anatomical `LatheGeometry` pelvis, torso, sleeves, forearms, thighs & calves with `spinePivot` → `chestGroup` → `neckPivot` → `wristPivot` → `anklePivot` articulation, Mandarin collar kurta placket with buttons & chest pocket, curved draped **Bihar checkered gamcha**, leather belt & brass buckle, steel right-wrist **kada**, sculpted palm/thumb/fingers, **leather chappals/sandals**, segmented bamboo **lathi** with nodes, curved wooden cane, and grounded contact shadow blob!
   - All procedural canvas textures (zero external download bloat) cached & shared cleanly across player, talking villagers, and Badmash fighters.
2. **Smooth Blended Animation & Distance-Synced Footsteps (`playerController.ts`)**:
   - Damped state transitions across idle (breathing chest expansion, subtle weight shift, micro head-look), walk, run, turn banking/lean, jump takeoff anticipation, airborne tuck, landing squash + dust puff, block, combat combos, and smooth vehicle seat mount/dismount!
   - Stride phase driven by actual horizontal travel distance so feet stay planted with zero skating — audio footsteps fire on exact foot-ground contact!
3. **Smoothed Third-Person Camera & Sensitivity Setting**:
   - Smooth damped follow with subtle heading look-ahead, vertical jump damping, and collision detection against **both building walls AND large tree trunks** (no high bird's-eye angle, no zoom controls).
   - New **Camera Sensitivity (`0.5x – 1.8x`)** slider in `Settings → Controls` (persisted in save data).
4. **Upgraded Bihar Environment, Sky, Clouds & Golden-Hour Lighting**:
   - Enlarged **540m sky dome** with multi-layer drifting **cumulus + wispy cirrus clouds**, golden-hour silver-lining scattering, Rayleigh horizon glow, Milky Way stars, and fixed **Pokhar ghat diya shimmer** at `(60, -38)`.
   - Richer procedural **meadow grass** (blade texture + wildflowers), weathered **asphalt** (tire tracks + fissures), gnarled **tree bark diffuse/bump maps**, and **feathered radial headlight glow** decal faded gently in bright daylight.
   - Branching **Banyan/Peepal/Mango/Neem trees** (flared root buttresses, spreading limbs, layered multi-tone crowns, hanging banyan aerial roots), curved ringed **Taar Palms** with drooping fronds, leaning node-ringed **Bamboo groves**, `1,350` instanced swaying **grass tufts & wild shrubs**, golden **bhusa haystacks**, brick roof **parapet rims**, and roadside **Bazar** props (bamboo shed posts, steel chai kettle, biscuit jars, wooden customer bench, ration sacks, Apni Dukan crate & matka).
5. **Authentic Village Ambience Audio & Distance-Tiered LOD**:
   - Added morning **koel song**, distant **crow caw**, gentle wind breeze swells, and soft morning/dusk **temple bell** chimes (auto-attenuated indoors).
   - Distance-tiered **`updateLOD()`** culling for fine tree branches, aerial roots, haystacks, and instanced grass tufts respecting `Smooth` / `Balanced` / `Ultra` / `Ultra Extreme` presets — preserving the full **640×640** map and every existing vehicle, NPC, shop, mission, and control!

## Earlier Updates (v4.0.0)

### User-Requested Upgrades
1. **Graphics, FPS & 5 Colour Modes (Live Settings)**:
   - **Graphics**: `Smooth` | `Balanced` | `Ultra` | `Ultra Extreme` (scales pixel ratio, shadow maps, frustum, rain density, hero rigs & exposure live).
   - **FPS Cap**: `Battery Saving (24)` | `Medium (30)` | `High (45)` | `Ultra (60)` | `Extreme (90)` | `Extreme Plus (105)` | `Ultra Extreme (120)`.
   - **5 Colour Modes**: `Classic`, `Colorful`, `Realistic`, `Soft`, `Movie`.
2. **Realistic Fight Scene + Distress Rescue Events + Laat & Jump-Slam**:
   - Villagers dynamically sprint to you waving with voice alert when a Badmash harasses gaon walon, placing a red alert beacon & waypoint for big rescue rewards (`+₹220–400`, `+120 XP`, `+25 Karma`)!
   - Full multi-move combat: **3-hit Mukka combo**, **Laat (Kick)**, **Lathi slash/smash**, **mid-air Jump-Kick / Jump-Slam** (`Space + Attack`), **Block (`Bachao`)**, and smooth **KO backward fall animation**.
3. **Customizable Button Layout Editor + 640m Expanded Village**:
   - Live drag-and-drop HUD layout customizer (`Settings → Controls → Customize Buttons`) with per-control **Size (`70%–140%`)**, **Opacity (`40%–100%`)**, **Save** & **Reset**.
   - Expanded village to **640m × 640m** (`WORLD_HALF = 320`) with outer bypass roads, wider house spacing, 145 orchard trees, 14 farm plots & wider NPC dispersion!
4. **Fixed Vehicle Seating, Headlight Aim & Dedicated Driving Panel**:
   - Exact per-vehicle seating alignment for Cycle, Splendor Bike, Auto-Rickshaw (with new front driver seat, handlebar & taller roof canopy!) and Kisan Tractor — scales cleanly for both `Bachpan` & `Jawani`!
   - Dedicated Driving Panel with **Left/Right steer**, **Race (Gas)**, **Brake/Reverse**, **Nitro Boost**, **Horn**, **Headlight (`AUTO`/`LOW`/`HIGH`/`OFF`)**, **Exit**, steering style toggle & sensitivity slider!

### 5 Bonus Graphics & Open-UI Polish Features
1. **Real Dynamic Vehicle Headlight SpotLight + Road Light Splash Decal** (`AUTO`/`LOW`/`HIGH`/`OFF`).
2. **Boost Speed-Lines Vignette + Rear Tire Dust & Turbo Exhaust Flame Trails**.
3. **Sleek Open-UI Tabbed Settings Drawer + Live Preset/FPS Badge** (`Ultra • 60 FPS`).
4. **3D Pulsing Overhead Distress & Messenger Beacon Rings** visible across the 640m village.
5. **Smooth Enemy KO Fall Tumble + Android `versionCode 4 / versionName "4.0.0"`**.

## Earlier Updates (v3.0.0)

### User-Requested Upgrades
1. **Close Shoulder-Level Camera + Zoom Removed**: Camera now stays locked close behind player height (`camDist = 4.65m`, `camPitch` clamped `[-0.05, 0.34]`, max height `3.0m`) — zero high overhead view, pinch-zoom & wheel-zoom completely removed!
2. **Realistic BR-56 Vehicle Rendering + Ear-Friendly Audio**: Rebuilt Hero Cycle, Splendor Bike, Auto-Rickshaw & Kisan Tractor with sculpted tanks, chrome forks/mirrors, mudguards, exhausts, canopies, spoked/lug tires, painted `BR-56` license plates & working rear brake lights. Engine oscillators softened from harsh sawtooth to warm low-passed triangle/sine purr + pleasant dual-tone triangle horns!
3. **12-Chapter Dramatic Story + Full Farming + Aggressive Enemies & Boss Fight**: Full start-to-end kheti missions (**Plow → Sow → Water → Harvest**), plus **5 attacking fighters** (`Kallu Badmash`, `Bittu Dada`, `Munna Rangbaaz`, `Tinku Chhapra`) and **Boss `Sheru Pehalwan`** who chase, taunt, telegraph overhead swings, and actually hit back!
4. **Real Physical Collisions & Knockback Physics**: Solid collisions for player ↔ villagers, Badmash, parked vehicles, cows, dogs, Apna Ghar furniture & walls; driving vehicles rebound solidly off walls and ram Badmash for damage; Badmash & NPCs collide solidly with building walls.

### 8 Bonus v3.0.0 Features Added
1. **Red Damage Vignette + Boss Banner + Knockout Recovery** (wake up on Apna Ghar charpai at 72 HP if knocked out).
2. **Dynamic Camera Wall-Occlusion Guard** (pulls camera closer so walls never block your view).
3. **Pooled 3D Dust/Spark Burst FX + Impact Ring** on combat hits & collisions.
4. **Painted `BR-56` Number Plates + Working Rear Brake Lights** on braking.
5. **Dramatic Story Chapter Cut-In Banner** with auto-spoken narrator line when unlocking chapters.
6. **NPC Dodge / Panic Reaction** when player sprints into them or swings nearby.
7. **Road-Clearing Horn** (`scatterNPCsOnHorn` scatters villagers & street dogs off the road ahead!).
8. **Block / Guard (`Bachao`) Stance** (-70% enemy damage!) + **Quick Heal Pill** (`Litti/Sattu/₹25 Chai`) when HP < 75% + Android `versionCode 3 / versionName "3.0.0"`.

## Earlier Updates (v2.0.0)

### User-Requested Upgrades
1. **Realistic 3D Sculpted Characters + Smart Chase Camera + True Multi-Touch + Drivable Vehicles**:
   - Sculpted multi-joint `HumanoidRig` (neck, sculpted head, ears, nose, brows, blinking eyes, **animated lip-sync talking mouth**, gamcha scarf, articulated arms/elbows/legs/knees/shoes) for player, 6 closest villagers, and Badmash fighters.
   - True independent multi-touch (`joyTouchId` + `camTouchId` + 2-finger pinch zoom) so left-thumb joystick and right-thumb camera orbit work simultaneously!
   - Smooth auto-follow chase camera with dynamic FOV kick & interior elevation.
   - **4 Drivable BR-56 Vehicles**: **Hero Cycle**, **Splendor Bike (`BR-56 D 4426`)**, **Auto-Rickshaw (`BR-56 PA 0248`)**, and **Kisan Tractor (`BR-56 T 8044`)** with horns, leaning turns, suspension bounce & night headlight beams!
2. **10-Level Story & Missions (`Khalilpura Ki Kahani`)**:
   - Level-by-level storyline with live Mission Tracker card, progress counter, GPS waypoints, XP/Level-Up & ₹ rewards (`Subah Ki Shuruat` → `Khalilpura Se Pehchan` → `Chai` → `Apna Ghar Darwaza` → `BR-56 Safar` → `Vidya Aur Khel` → `Kisan Ki Mehnat` → `Apni Dukan` → `Khalilpura Ki Raksha` → `Gaon Ka Gaurav`).
3. **Openable Doors, Windows & Walkable Furnished Interior**:
   - `Apna Ghar` has hollow walls, a real hinged swinging front **Darwaza** & twin wooden **Khidki** shutters, cutaway roof when inside, terracotta floor, charpai bed + quilt, kitchen chulha + brass matka, wooden table, steel trunk, glowing bulb & spinning ceiling fan!
4. **Action / Fight System (`Mukka` & `Danda`)**:
   - 3-hit **Mukka (Punch)** combo & wide **Bamboo Danda (Lathi)** sweep with hit-stop freeze, camera shake, impact ring, floating damage popups, **Akhara training punching sack**, and **3 Badmash fighters** (`Kallu Badmash`, `Bittu Dada`, `Munna Rangbaaz`) with HP bars & victory ₹ drops!
5. **Talking Voice Dialogue + 5-Surface Realistic Footsteps**:
   - Villagers speak aloud using device Web Speech TTS (`hi-IN`/`en-IN` preferred!) synced with typewriter text streaming, lip-sync jaw movement & a mute/voice toggle.
   - Distinct realistic footstep audio for **pakki concrete road**, **brick kharanja gali**, **alluvial soil**, **grass**, **water puddles/ghat splash**, and **home interior echo** — plus vehicle engine synthesis!

### Bonus v2.0.0 Features Added
6. **Dynamic Vehicle Headlight Beams** (automatically light up road/fog at Shaam/Raat/Barish/Kohra) + **Spinning Ceiling Fan & Interior Ambient Glow**.
7. **Realistic Physics Upgrades**: Vehicle acceleration/coasting/braking, cycle/bike lean into turns, terrain suspension bob, dynamic FOV kick when speeding, hit-stop micro-freeze & screen shake.
8. **Akhara Training, Stamina System & Floating 3D-Projected Popups** (`-32 DANDA!`, `+8 XP`, `MISSION DONE! +₹80`).
9. **Living Village Fauna**: 4 roaming street dogs (`Moti`, `Shiro`, `Kali`, `Sheru`) with wagging tails & barking, plus close-up villagers waving & turning to look at you!
10. **Upgraded v2.0.0 Mobile HUD & Android Versioning**: Speedometer pill, Badmash HP bar, Vehicle/Badmash markers on Minimap & Full Map, Voice toggle, and `versionCode 2 / versionName "2.0.0"`.
