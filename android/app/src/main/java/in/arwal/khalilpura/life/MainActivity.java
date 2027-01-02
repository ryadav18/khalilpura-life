package in.arwal.khalilpura.life;

import android.os.Build;
import android.os.Bundle;
import android.view.Display;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // Keep screen awake during gameplay
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        // Unlock highest supported display refresh rate (144Hz / 120Hz / 90Hz) for smooth PUBG-like FPS
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                Display display = getDisplayCompat();
                if (display != null) {
                    Display.Mode current = display.getMode();
                    Display.Mode bestMode = current;
                    float bestRate = current.getRefreshRate();
                    for (Display.Mode mode : display.getSupportedModes()) {
                        boolean sameRes = mode.getPhysicalWidth() == current.getPhysicalWidth()
                                && mode.getPhysicalHeight() == current.getPhysicalHeight();
                        if (sameRes && mode.getRefreshRate() > bestRate + 1f) {
                            bestRate = mode.getRefreshRate();
                            bestMode = mode;
                        }
                    }
                    WindowManager.LayoutParams lp = getWindow().getAttributes();
                    lp.preferredDisplayModeId = bestMode.getModeId();
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                        lp.preferredRefreshRate = bestRate;
                    }
                    getWindow().setAttributes(lp);
                }
            }
        } catch (Exception ignored) {
        }

        // Full immersive edge-to-edge gameplay
        try {
            WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
            WindowInsetsControllerCompat ctrl = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
            ctrl.hide(WindowInsetsCompat.Type.systemBars());
            ctrl.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        } catch (Exception ignored) {
        }

        // Hardware-accelerate WebView rendering path for WebGL2 high FPS
        try {
            WebView wv = getBridge() != null ? getBridge().getWebView() : null;
            if (wv != null) {
                wv.setLayerType(View.LAYER_TYPE_HARDWARE, null);
                WebSettings ws = wv.getSettings();
                ws.setCacheMode(WebSettings.LOAD_DEFAULT);
                ws.setMediaPlaybackRequiresUserGesture(false);
            }
        } catch (Exception ignored) {
        }
    }

    private Display getDisplayCompat() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            return getDisplay();
        }
        return getWindowManager().getDefaultDisplay();
    }
}
