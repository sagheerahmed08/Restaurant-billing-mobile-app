package com.digibill.app;

import android.content.Intent;
import android.content.res.Configuration;
import android.net.Uri;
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
        getBridge().getWebView().addJavascriptInterface(new ShareBridge(), "AndroidShareBridge");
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

    public class ShareBridge {
        @JavascriptInterface
        public void openWhatsAppOrShare(final String url, final String fallbackText, final String title) {
            runOnUiThread(() -> {
                if (url != null && !url.isEmpty()) {
                    try {
                        Intent viewIntent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                        viewIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        if (viewIntent.resolveActivity(getPackageManager()) != null) {
                            startActivity(viewIntent);
                            return;
                        }
                    } catch (Exception ignored) {
                        // Fall through to system share chooser.
                    }
                }
                Intent sendIntent = new Intent(Intent.ACTION_SEND);
                sendIntent.setType("text/plain");
                sendIntent.putExtra(Intent.EXTRA_SUBJECT, title != null && !title.isEmpty() ? title : "Invoice");
                sendIntent.putExtra(Intent.EXTRA_TEXT, fallbackText != null ? fallbackText : "");
                Intent chooser = Intent.createChooser(sendIntent, "Share invoice");
                chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(chooser);
            });
        }
    }
}
