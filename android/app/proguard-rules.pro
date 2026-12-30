# Add project specific ProGuard rules here.
# You can control the set of applied configuration files using the
# proguardFiles setting in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# Preserve WebView JavaScript bridges and Capacitor native plugin methods if R8/minify is enabled.
-keepclassmembers class com.digibill.app.PrintBridge {
    @android.webkit.JavascriptInterface <methods>;
}
-keepclassmembers class com.digibill.app.MainActivity$ThemeBridge {
    @android.webkit.JavascriptInterface <methods>;
}
-keepclassmembers class com.digibill.app.MainActivity$ShareBridge {
    @android.webkit.JavascriptInterface <methods>;
}
-keep class * extends com.getcapacitor.Plugin {
    @com.getcapacitor.PluginMethod <methods>;
}

# Uncomment this to preserve the line number information for
# debugging stack traces.
#-keepattributes SourceFile,LineNumberTable

# If you keep the line number information, uncomment this to
# hide the original source file name.
#-renamesourcefileattribute SourceFile
