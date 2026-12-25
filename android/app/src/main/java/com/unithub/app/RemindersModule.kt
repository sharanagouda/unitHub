package com.unithub.app

import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

/** JS side: src/lib/localReminders.ts. */
class RemindersModule(reactContext: ReactApplicationContext) : ReactContextBaseJavaModule(reactContext) {
  override fun getName() = "Reminders"

  @ReactMethod
  fun schedule(id: String, atMs: Double, title: String, body: String, channelName: String) {
    ReminderScheduler.ensureChannel(reactApplicationContext, channelName)
    ReminderScheduler.schedule(reactApplicationContext, id, atMs.toLong(), title, body)
  }

  @ReactMethod
  fun cancel(id: String) = ReminderScheduler.cancel(reactApplicationContext, id)

  @ReactMethod
  fun scheduledIds(promise: Promise) {
    val ids = Arguments.createArray()
    ReminderScheduler.scheduledIds(reactApplicationContext).forEach { ids.pushString(it) }
    promise.resolve(ids)
  }
}
