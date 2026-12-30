package com.digibill.app;

import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.drawable.ColorDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.util.Base64;
import android.view.View;
import android.webkit.JavascriptInterface;

import androidx.core.content.FileProvider;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.BridgeActivity;

import java.io.File;
import java.io.FileOutputStream;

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
            int bg = isDark ? DARK_BG_COLOR : LIGHT_BG_COLOR;
            getWindow().setBackgroundDrawable(new ColorDrawable(bg));
            getWindow().getDecorView().setBackgroundColor(bg);
            if (getBridge() != null && getBridge().getWebView() != null) {
                getBridge().getWebView().setBackgroundColor(bg);
                if (getBridge().getWebView().getParent() instanceof View) {
                    ((View) getBridge().getWebView().getParent()).setBackgroundColor(bg);
                }
            }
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
        private boolean isAllowedShareUrl(String url) {
            if (url == null || url.isEmpty()) return false;
            try {
                String scheme = Uri.parse(url).getScheme();
                return "whatsapp".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme);
            } catch (Exception e) {
                return false;
            }
        }

        private String sanitizePhoneDigits(String phoneDigits) {
            if (phoneDigits == null) return "";
            return phoneDigits.replaceAll("[^0-9]", "");
        }

        private void pruneStaleSharedInvoices(File dir) {
            File[] files = dir.listFiles();
            if (files == null) return;
            long cutoffMs = System.currentTimeMillis() - 24L * 60L * 60L * 1000L;
            for (File f : files) {
                if (f.isFile() && f.lastModified() < cutoffMs) {
                    // Best-effort cleanup of stale invoice PNGs
                    f.delete();
                }
            }
        }

        private Intent buildImageShareIntent(Uri contentUri, String caption, String cleanDigits, String packageName) {
            Intent sendIntent = new Intent(Intent.ACTION_SEND);
            sendIntent.setType("image/png");
            sendIntent.putExtra(Intent.EXTRA_STREAM, contentUri);
            if (caption != null && !caption.isEmpty()) {
                sendIntent.putExtra(Intent.EXTRA_TEXT, caption);
            }
            sendIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            if (packageName != null) {
                sendIntent.setPackage(packageName);
                if (cleanDigits != null && !cleanDigits.isEmpty()) {
                    sendIntent.putExtra("jid", cleanDigits + "@s.whatsapp.net");
                }
            }
            return sendIntent;
        }

        @JavascriptInterface
        public void shareImageToWhatsApp(
            final String base64Png,
            final String phoneDigits,
            final String caption,
            final String title
        ) {
            final String cleanDigits = sanitizePhoneDigits(phoneDigits);
            final String fallbackUrl = !cleanDigits.isEmpty()
                ? "whatsapp://send?phone=" + cleanDigits + "&text=" + Uri.encode(caption != null ? caption : "")
                : "whatsapp://send?text=" + Uri.encode(caption != null ? caption : "");

            if (base64Png == null || base64Png.isEmpty()) {
                openWhatsAppOrShare(fallbackUrl, caption, title);
                return;
            }

            try {
                // Perform Base64 decoding and file I/O on the WebView bridge background thread
                // rather than blocking the UI thread.
                String pureBase64 = base64Png;
                int commaIdx = base64Png.indexOf(',');
                if (commaIdx >= 0) {
                    pureBase64 = base64Png.substring(commaIdx + 1);
                }
                byte[] pngBytes = Base64.decode(pureBase64, Base64.DEFAULT);

                File dir = new File(getCacheDir(), "shared_invoices");
                if (!dir.exists()) {
                    dir.mkdirs();
                }
                pruneStaleSharedInvoices(dir);

                String safeName = (title != null && !title.isEmpty() ? title : "invoice")
                    .replaceAll("[^a-zA-Z0-9_-]", "_");
                File outFile = new File(dir, safeName + ".png");
                try (FileOutputStream fos = new FileOutputStream(outFile)) {
                    fos.write(pngBytes);
                    fos.flush();
                }

                final Uri contentUri = FileProvider.getUriForFile(
                    MainActivity.this,
                    getPackageName() + ".fileprovider",
                    outFile
                );

                runOnUiThread(() -> {
                    for (String pkg : new String[]{"com.whatsapp", "com.whatsapp.w4b"}) {
                        Intent waIntent = buildImageShareIntent(contentUri, caption, cleanDigits, pkg);
                        if (waIntent.resolveActivity(getPackageManager()) != null) {
                            try {
                                startActivity(waIntent);
                                return;
                            } catch (Exception ignored) {
                                // Try the next WhatsApp package or system chooser.
                            }
                        }
                    }

                    Intent chooserTarget = buildImageShareIntent(contentUri, caption, null, null);
                    chooserTarget.putExtra(
                        Intent.EXTRA_SUBJECT,
                        title != null && !title.isEmpty() ? title : "Invoice"
                    );
                    Intent chooser = Intent.createChooser(chooserTarget, "Share invoice");
                    chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(chooser);
                });
            } catch (Exception e) {
                openWhatsAppOrShare(fallbackUrl, caption, title);
            }
        }

        @JavascriptInterface
        public void openWhatsAppOrShare(final String url, final String fallbackText, final String title) {
            runOnUiThread(() -> {
                if (isAllowedShareUrl(url)) {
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
