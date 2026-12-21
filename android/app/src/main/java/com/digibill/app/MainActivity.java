package com.digibill.app;

import android.content.res.Configuration;
import android.os.Bundle;
import android.webkit.JavascriptInterface;

import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private static final int DARK_BG_COLOR = 0xFF0C1019;
    private static final int LIGHT_BG_COLOR = 0xFFEAF0FD;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(SecureAuthStoragePlugin.class);
        registerPlugin(BluetoothPrinterPlugin.class);
        super.onCreate(savedInstanceState);

        int nightMask = getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        applySystemBarTheme(nightMask == Configuration.UI_MODE_NIGHT_YES);

        getBridge().getWebView().addJavascriptInterface(new PrintBridge(this), "AndroidPrintBridge");
        getBridge().getWebView().addJavascriptInterface(new ThemeBridge(), "AndroidThemeBridge");
    }

    private void applySystemBarTheme(final boolean isDark) {
        runOnUiThread(() -> {
            getWindow().getDecorView().setBackgroundColor(isDark ? DARK_BG_COLOR : LIGHT_BG_COLOR);
            WindowInsetsControllerCompat controller =
                WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
            if (controller != null) {
                controller.setAppearanceLightStatusBars(!isDark);
                controller.setAppearanceLightNavigationBars(!isDark);
            }
        });
    }

    public class ThemeBridge {
        @JavascriptInterface
        public void setDarkMode(final boolean isDark) {
            applySystemBarTheme(isDark);
        }
    }
}
