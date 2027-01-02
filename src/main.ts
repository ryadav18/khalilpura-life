import { App as CapApp } from '@capacitor/app';
import { ScreenOrientation } from '@capacitor/screen-orientation';
import { StatusBar } from '@capacitor/status-bar';
import './style.css';
import { GameEngine } from './game/gameEngine';
import { VillageHUD } from './ui/hud';

async function initNative(): Promise<void> {
  try {
    await StatusBar.hide();
  } catch {
    // Web browser fallback
  }
  try {
    await ScreenOrientation.lock({ orientation: 'landscape' });
  } catch {
    // Web browser fallback
  }
  window.addEventListener('orientationchange', () => {
    setTimeout(() => window.dispatchEvent(new Event('resize')), 120);
  });
  try {
    CapApp.addListener('backButton', () => {
      if (hudRef) {
        engineRef?.setShopMode(null);
        engineRef?.setPaused(true);
      }
    });
  } catch {
    // Web fallback
  }
}

let engineRef: GameEngine | null = null;
let hudRef: VillageHUD | null = null;

function bootstrap(): void {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  const uiRoot = document.getElementById('ui-root') as HTMLElement;
  if (!canvas || !uiRoot) return;

  engineRef = new GameEngine(canvas, (snap) => {
    hudRef?.update(snap);
  });
  hudRef = new VillageHUD(uiRoot, engineRef);
  void initNative();

  // Expose debug handle for automated browser verification screenshots
  (window as unknown as { __khalilpura: GameEngine }).__khalilpura = engineRef;
}

bootstrap();
