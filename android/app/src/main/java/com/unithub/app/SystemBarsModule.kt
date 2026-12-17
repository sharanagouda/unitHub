package com.unithub.app

import android.os.Build
import androidx.core.view.WindowCompat
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

/**
 * Lets JS match Android's navigation bar (the gesture / 3-button bar) to the
 * in-app theme. The app is edge-to-edge, so the bar is drawn over app content;
 * what JS controls is the button colour (dark icons on a light theme, light
 * icons on a dark one), plus turning off the system's translucent contrast
 * scrim, which otherwise paints a light band there regardless of theme.
 */
class SystemBarsModule(reactContext: ReactApplicationContext) : ReactContextBaseJavaModule(reactContext) {
  override fun getName() = "SystemBars"

  @ReactMethod
  fun setNavigationBarStyle(dark: Boolean) {
    val activity = reactApplicationContext.currentActivity ?: return
    activity.runOnUiThread {
      val window = activity.window
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        window.isNavigationBarContrastEnforced = false
      }
      WindowCompat.getInsetsController(window, window.decorView).isAppearanceLightNavigationBars = !dark
    }
  }
}
