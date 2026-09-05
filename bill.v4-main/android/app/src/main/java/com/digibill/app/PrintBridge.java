package com.digibill.app;

import android.app.Activity;
import android.content.Context;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.webkit.WebViewClient;

public class PrintBridge {
    private final Activity activity;

    public PrintBridge(Activity activity) {
        this.activity = activity;
    }

    @JavascriptInterface
    public void printHtml(final String html, final String baseUrl) {
        activity.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                final WebView printWebView = new WebView(activity);
                printWebView.setWebViewClient(new WebViewClient() {
                    @Override
                    public void onPageFinished(WebView view, String url) {
                        PrintManager printManager = (PrintManager) activity.getSystemService(Context.PRINT_SERVICE);
                        if (printManager != null) {
                            String jobName = activity.getString(R.string.app_name) + " Document";
                            PrintDocumentAdapter printAdapter = view.createPrintDocumentAdapter(jobName);
                            printManager.print(jobName, printAdapter, new PrintAttributes.Builder().build());
                        }
                    }
                });
                printWebView.loadDataWithBaseURL(baseUrl, html, "text/html", "UTF-8", null);
            }
        });
    }
}
