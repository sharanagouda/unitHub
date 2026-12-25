package com.unithub.app

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.view.View
import android.widget.RemoteViews
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

/**
 * Home-screen widget: this month's rent at a glance (DECISIONS #30). The
 * app works the text out — translated, in the chosen currency — each time
 * Home loads, and saves it here; the widget only shows it. Tapping opens
 * the app. Until the app has run once it says to open the app.
 */
class RentWidget : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    for (id in ids) manager.updateAppWidget(id, views(context))
  }

  companion object {
    private const val PREFS = "unithub_widget"

    fun save(context: Context, title: String, line1: String, line2: String) {
      context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
        .putString("title", title).putString("line1", line1).putString("line2", line2).apply()
      val manager = AppWidgetManager.getInstance(context)
      val ids = manager.getAppWidgetIds(ComponentName(context, RentWidget::class.java))
      for (id in ids) manager.updateAppWidget(id, views(context))
    }

    private fun views(context: Context): RemoteViews {
      val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
      val views = RemoteViews(context.packageName, R.layout.rent_widget)
      // Empty after sign-out: back to the "open the app" text.
      val title = prefs.getString("title", null).takeUnless { it.isNullOrEmpty() }
      val line1 = prefs.getString("line1", null).takeUnless { it.isNullOrEmpty() }
      views.setTextViewText(R.id.widget_title, title ?: context.getString(R.string.app_name))
      views.setTextViewText(R.id.widget_line1, line1 ?: context.getString(R.string.widget_open_app))
      val line2 = prefs.getString("line2", null).orEmpty()
      views.setTextViewText(R.id.widget_line2, line2)
      views.setViewVisibility(R.id.widget_line2, if (line2.isEmpty()) View.GONE else View.VISIBLE)
      context.packageManager.getLaunchIntentForPackage(context.packageName)?.let {
        val open = PendingIntent.getActivity(context, 0, it, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        views.setOnClickPendingIntent(R.id.widget_root, open)
      }
      return views
    }
  }
}

/** JS side: src/lib/rentWidget.ts. */
class RentWidgetModule(reactContext: ReactApplicationContext) : ReactContextBaseJavaModule(reactContext) {
  override fun getName() = "RentWidget"

  @ReactMethod
  fun update(title: String, line1: String, line2: String) = RentWidget.save(reactApplicationContext, title, line1, line2)
}
