# Khalilpura: Zindagi (खलीलपुरा: ज़िंदगी)

**An Open-World 3D Human Life Journey Game** set in **Khalilpura village, Arwal district, Bihar, India (PIN 804426)** — built for **Android (APK via Capacitor + GitHub Actions)** and mobile/desktop WebGL2!

![Khalilpura Title Art](public/splash.jpg)

## Features

- **Authentic Khalilpura (Arwal, Bihar) 3D Village**:
  - **108 houses** across `Purab Tola`, `Paschim Tola`, `Mandir Gali`, `Masjid Gali`, `Kisan Gali`, `Pokhar Gali`, `Dakshin Tola Gali`, `Main Pakki Sadak`, and `Vidyalaya Marg`
  - **Real landmarks**: **Samudayik Bhawan Khalilpura (Booth 024)**, **Prathamik Vidyalaya** (+ Gully Cricket pitch!), **Devi Asthan Mandir**, **Khalilpura Masjid**, **Chai & Kirana Bazar**, **Apni Dukan**, **Bhagwati Petroleum (NH Link • BR-56 Auto)**, **Khalilpura Pokhar (Pond Ghat)**, **Swachh Shauchalaya**, **Khet Kinara**, **8 Handpumps (Chapa-kal)**, and **Peepal Chabutra**
- **340 Living Villagers (Instanced 3D Crowd)**:
  - Daily schedules: kids → school, farmers → khet, shopkeepers → bazar, elders → chowk/peepal, evening gatherings at Pokhar/Mandir/Masjid, returning home at night or monsoon rain!
  - Walk up and talk (`Baat Karo`) to make friends & unlock memories!
- **Full Human Life Journey (Bachpan → Jawani → Grihastha → Budhapa)**:
  - **Bachpan (6–15 yrs)**: Study at Vidyalaya, play Gully Cricket, eat Maa ka Litti-Chokha
  - **Jawani (16–28 yrs)**: Farm khet, ride **Hero Cycle** (`Tring-Tring!` bell), work at Bhagwati Petroleum, run Apni Dukan, **Shaadi** milestone
  - **Grihastha (29–55 yrs)**: Expand farming & auto-earning Dukan business, raise kids, care for **Desi Gaay**, upgrade **Apna Ghar** (`Level 1 Brick-Khaprail → Level 2 Pakka Terrace → Level 3 2-Story Solar Villa`)
  - **Budhapa (56–80+ yrs)**: Silver hair & walking cane, share wisdom at Peepal Chabutra, complete life summary & launch **Next Generation (`Nayi Peedhi`)**!
- **All Daily Human Survival Needs**:
  - **Khana (Hunger)**: Litti-Chokha, Dal-Bhaat, Samosa, Kulhad Chai, Sattu Sharbat, Jalebi
  - **Sona (Sleep)**: Charpai at home advances to next morning + rooster crow + crops grow + age progresses
  - **Pyaas / Safai (Water & Hygiene)**: Drink & wash at 8 Chapa-kal handpumps or bathe at Pokhar Ghat
  - **Shauch / Hagna (Toilet)**: Home Shauchalaya, Community Shauchalaya (`Booth 024`), or open **Khet Kinara** (wash hands at Chapa-kal after!)
- **Dynamic Lighting, Reflections, Collisions & Weather (Mausam)**:
  - **Custom GLSL Sky Dome**: Subah (dawn), Dopahar (noon), Shaam (fiery golden hour), Raat (moonlight, twinkling stars, glowing house windows, street bulbs, fireflies/jugnu!)
  - **Custom GLSL Pokhar Water Reflections**: Live ripples, Fresnel sky/cloud reflection, sun/moon glint, warm night ghat diya shimmer
  - **5 Weather Modes**: **Dhoop (Sunny)**, **Badal (Cloudy)**, **Barish (Monsoon Rain with wet-ground specular reflections, lightning & thunder!)**, **Kohra (Winter Fog)**, **Aandhi (Dust Breeze)**
  - **Solid Collisions** against all 108 houses, landmarks, walls, trees, poles, handpumps, and deep pond water
- **Mobile-First Controls & Offline Web Audio**:
  - Left thumb **Virtual Joystick**, right screen **Touch Orbit Camera + Pinch Zoom**, dynamic **Context Action Button**, **Cycle / Bell / Jump**, interactive **Mini-Map & Full Village Map** (tap-to-waypoint GPS beam or Fast Travel!)
  - **100% Offline** procedural PBR textures & synthesized ambient audio (birds, crickets, rain, thunder, footsteps, cycle bell, temple bell, rooster, coins, water splash!)

## Mobile se GitHub Repo se APK Kaise Banayein / Download Karein

1. Open this repository on GitHub → go to the **Actions** tab.
2. Click the latest **Build Android APK** workflow run (or tap **Run workflow** manually).
3. Scroll down to **Artifacts** and download **`Khalilpura-Life-Android-APK`**.
4. Unzip it on your phone → tap **`Khalilpura-Life-debug.apk`** → allow "Install unknown apps" → install & play offline!

## Local Development

```bash
npm install
npm run dev        # local browser preview
npm run build      # production TypeScript + Vite build
npm run cap:sync   # copy dist/ into android/
npm run cap:apk    # build android/app/build/outputs/apk/debug/app-debug.apk
```
