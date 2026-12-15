package com.fhmatchcentre.watch.sync

import android.content.Context
import android.net.Uri
import android.util.Log
import com.google.android.gms.wearable.DataClient
import com.google.android.gms.wearable.DataMapItem
import com.google.android.gms.wearable.Wearable
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runInterruptible
import kotlinx.coroutines.tasks.await
import java.net.HttpURLConnection
import java.net.URL

/**
 * Sends the match as it stands straight to the API, for the dugout display (see docs/design.md),
 * so the phone app needn't be open. The watch goes online through the phone's connection when
 * it's in Bluetooth reach, or its own Wi-Fi or LTE.
 *
 * The phone puts what it needs as a DataItem at `/live-config` when the umpire turns the display
 * on: the API's address and a send token that can do nothing but this. The Data Layer keeps it
 * on the watch, so it's there for every match until the umpire turns the display off.
 */
class LiveSender(private val context: Context) {
    data class Config(val apiUrl: String, val token: String)

    enum class Result {
        SENT,

        /** The display is off, or the phone hasn't set it up. */
        OFF,

        /** No connection, or the server had a problem: worth trying again soon. */
        RETRY,

        /** The server said no (the token was replaced, say): trying again soon won't help. */
        REFUSED,
    }

    suspend fun config(): Config? {
        val items = runCatching {
            Wearable.getDataClient(context).getDataItems(Uri.Builder().scheme("wear").path(CONFIG_PATH).build(), DataClient.FILTER_PREFIX).await()
        }.getOrNull() ?: return null
        try {
            // One per phone that set it up; the most recent wins.
            return items.map { DataMapItem.fromDataItem(it).dataMap }
                .filter { it.getBoolean("enabled") }
                .maxByOrNull { it.getLong("updatedAt") }
                ?.let { map ->
                    val url = map.getString("apiUrl")?.trimEnd('/')
                    val token = map.getString("token")
                    if (url != null && token != null && (url.startsWith("https://") || url.startsWith("http://"))) Config(url, token) else null
                }
        } finally {
            items.release()
        }
    }

    suspend fun send(matchId: String, json: String): Result {
        val config = config() ?: return Result.OFF
        return try {
            val code = runInterruptible(Dispatchers.IO) {
                val conn = URL("${config.apiUrl}/v1/live/matches/$matchId").openConnection() as HttpURLConnection
                try {
                    conn.requestMethod = "PUT"
                    conn.connectTimeout = TIMEOUT_MS
                    conn.readTimeout = TIMEOUT_MS
                    conn.doOutput = true
                    conn.setRequestProperty("content-type", "application/json")
                    conn.setRequestProperty("x-live-token", config.token)
                    conn.outputStream.use { it.write(json.toByteArray()) }
                    conn.responseCode
                } finally {
                    conn.disconnect()
                }
            }
            when {
                code in 200..299 -> Result.SENT
                code == 408 || code == 429 || code >= 500 -> Result.RETRY
                else -> {
                    Log.w(WatchSync.TAG, "The server refused the live match ($code)")
                    Result.REFUSED
                }
            }
        } catch (e: java.io.IOException) {
            Result.RETRY
        }
    }

    companion object {
        const val CONFIG_PATH = "/live-config"
        private const val TIMEOUT_MS = 10_000
    }
}
