package com.digibill.app;

import android.app.Activity;
import android.content.Context;
import android.graphics.Color;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.ParcelFileDescriptor;
import android.print.PageRange;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.webkit.WebViewClient;

public class PrintBridge {
    // Custom MediaSize dimensions in mils (1 mm = 39.3701 mils).
    private static final PrintAttributes.MediaSize MEDIA_58MM =
        new PrintAttributes.MediaSize("POS_58MM", "POS 58mm Roll", 2283, 11693);
    private static final PrintAttributes.MediaSize MEDIA_80MM =
        new PrintAttributes.MediaSize("POS_80MM", "POS 80mm Roll", 3150, 11693);

    private final Activity activity;

    public PrintBridge(Activity activity) {
        this.activity = activity;
    }

    @JavascriptInterface
    public void printHtml(final String html, final String baseUrl) {
        printHtml(html, baseUrl, "80mm");
    }

    @JavascriptInterface
    public void printHtml(final String html, final String baseUrl, final String paperSize) {
        activity.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                final WebView printWebView = new WebView(activity);
                printWebView.setBackgroundColor(Color.WHITE);
                printWebView.setWebViewClient(new WebViewClient() {
                    @Override
                    public void onPageFinished(final WebView view, String url) {
                        PrintManager printManager = (PrintManager) activity.getSystemService(Context.PRINT_SERVICE);
                        if (printManager == null) {
                            view.destroy();
                            return;
                        }
                        String jobName = activity.getString(R.string.app_name) + " Receipt";
                        final PrintDocumentAdapter inner = view.createPrintDocumentAdapter(jobName);
                        PrintDocumentAdapter printAdapter = new PrintDocumentAdapter() {
                            @Override
                            public void onStart() {
                                inner.onStart();
                            }

                            @Override
                            public void onLayout(
                                PrintAttributes oldAttributes,
                                PrintAttributes newAttributes,
                                CancellationSignal cancellationSignal,
                                LayoutResultCallback callback,
                                Bundle extras
                            ) {
                                inner.onLayout(oldAttributes, newAttributes, cancellationSignal, callback, extras);
                            }

                            @Override
                            public void onWrite(
                                PageRange[] pages,
                                ParcelFileDescriptor destination,
                                CancellationSignal cancellationSignal,
                                WriteResultCallback callback
                            ) {
                                inner.onWrite(pages, destination, cancellationSignal, callback);
                            }

                            @Override
                            public void onFinish() {
                                try {
                                    inner.onFinish();
                                } finally {
                                    activity.runOnUiThread(view::destroy);
                                }
                            }
                        };
                        PrintAttributes.Builder builder = new PrintAttributes.Builder();
                        if ("58mm".equals(paperSize)) {
                            builder.setMediaSize(MEDIA_58MM)
                                .setMinMargins(PrintAttributes.Margins.NO_MARGINS);
                        } else if ("a4".equals(paperSize)) {
                            builder.setMediaSize(PrintAttributes.MediaSize.ISO_A4);
                        } else {
                            builder.setMediaSize(MEDIA_80MM)
                                .setMinMargins(PrintAttributes.Margins.NO_MARGINS);
                        }
                        printManager.print(jobName, printAdapter, builder.build());
                    }
                });
                printWebView.loadDataWithBaseURL(baseUrl, html, "text/html", "UTF-8", null);
            }
        });
    }
}
