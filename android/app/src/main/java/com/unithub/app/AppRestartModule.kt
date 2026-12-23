package com.unithub.app

import android.content.Intent
import android.os.Handler
import android.os.Looper
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

/**
 * Restarts the whole app process. Switching to or from a right-to-left
 * language (Urdu, Arabic) needs this: I18nManager.forceRTL is only read when
 * the process starts, and BackHandler.exitApp() leaves the process alive, so
 * "close and reopen" kept the old layout direction.
 */
class AppRestartModule(reactContext: ReactApplicationContext) : ReactContextBaseJavaModule(reactContext) {
  override fun getName() = "AppRestart"

  @ReactMethod
  fun restart() {
    val context = reactApplicationContext
    val launch = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: return
    val component = launch.component ?: return
    // forceRTL saves with SharedPreferences.apply(), which writes in the
    // background. Give it a moment before the process goes away.
    Handler(Looper.getMainLooper()).postDelayed({
      context.startActivity(Intent.makeRestartActivityTask(component))
      Runtime.getRuntime().exit(0)
    }, 300)
  }
}
