package com.unithub.app

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import org.json.JSONObject

/**
 * Local reminders (a note's "Remind me", DECISIONS #30): no server, no push.
 * Each reminder is kept in SharedPreferences so it survives a reboot, and an
 * inexact AlarmManager alarm fires ReminderReceiver, which posts the
 * notification. Inexact on purpose: exact alarms need a permission Play only
 * grants to alarm and calendar apps; Android may deliver a few minutes late.
 */
object ReminderScheduler {
  private const val PREFS = "unithub_reminders"
  const val CHANNEL_ID = "reminders"
  const val ACTION_FIRE = "com.unithub.app.REMINDER"
  const val EXTRA_ID = "id"

  private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  private fun pendingIntent(context: Context, id: String): PendingIntent {
    val intent = Intent(context, ReminderReceiver::class.java).setAction(ACTION_FIRE).putExtra(EXTRA_ID, id)
    return PendingIntent.getBroadcast(
      context,
      id.hashCode(),
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }

  fun schedule(context: Context, id: String, atMs: Long, title: String, body: String) {
    val json = JSONObject().put("at", atMs).put("title", title).put("body", body)
    prefs(context).edit().putString(id, json.toString()).apply()
    setAlarm(context, id, atMs)
  }

  fun cancel(context: Context, id: String) {
    prefs(context).edit().remove(id).apply()
    val alarms = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    alarms.cancel(pendingIntent(context, id))
  }

  /** Ids of reminders still waiting to fire. */
  fun scheduledIds(context: Context): Set<String> = prefs(context).all.keys

  private fun setAlarm(context: Context, id: String, atMs: Long) {
    val alarms = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, atMs, pendingIntent(context, id))
  }

  /** After a reboot or app update alarms are gone: set them again. A missed one fires now. */
  fun rescheduleAll(context: Context) {
    val now = System.currentTimeMillis()
    for ((id, raw) in prefs(context).all) {
      val at = runCatching { JSONObject(raw as String).getLong("at") }.getOrNull() ?: continue
      setAlarm(context, id, maxOf(at, now + 5_000))
    }
  }

  fun fire(context: Context, id: String) {
    val raw = prefs(context).getString(id, null) ?: return
    prefs(context).edit().remove(id).apply()
    val json = runCatching { JSONObject(raw) }.getOrNull() ?: return
    ensureChannel(context)
    val launch = context.packageManager.getLaunchIntentForPackage(context.packageName)
    val open = launch?.let {
      PendingIntent.getActivity(context, id.hashCode(), it, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }
    val notification = NotificationCompat.Builder(context, CHANNEL_ID)
      .setSmallIcon(android.R.drawable.ic_popup_reminder)
      .setContentTitle(json.optString("title"))
      .setContentText(json.optString("body"))
      .setStyle(NotificationCompat.BigTextStyle().bigText(json.optString("body")))
      .setPriority(NotificationCompat.PRIORITY_DEFAULT)
      .setAutoCancel(true)
      .apply { if (open != null) setContentIntent(open) }
      .build()
    // Without the notification permission (Android 13+) this is a no-op.
    runCatching { NotificationManagerCompat.from(context).notify(id.hashCode(), notification) }
  }

  fun ensureChannel(context: Context, name: String? = null) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val manager = context.getSystemService(NotificationManager::class.java)
    val existing = manager.getNotificationChannel(CHANNEL_ID)
    if (existing != null && name == null) return
    manager.createNotificationChannel(
      NotificationChannel(CHANNEL_ID, name ?: existing?.name ?: "Reminders", NotificationManager.IMPORTANCE_DEFAULT),
    )
  }
}

class ReminderReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    when (intent.action) {
      ReminderScheduler.ACTION_FIRE -> intent.getStringExtra(ReminderScheduler.EXTRA_ID)?.let { ReminderScheduler.fire(context, it) }
      Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_MY_PACKAGE_REPLACED -> ReminderScheduler.rescheduleAll(context)
    }
  }
}
