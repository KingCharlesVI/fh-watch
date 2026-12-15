package com.fhmatchcentre.watch.engine

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/**
 * The match as it stands, for the dugout display: the same contract as LiveState in
 * packages/shared/src/live.ts. The watch sends one to the API (sync/LiveSender.kt) whenever something changes
 * (and every few seconds besides); the display counts on from `at` by itself in between.
 */
@Serializable
data class LiveState(
    val matchId: String,
    val at: String,
    val phase: String,
    val period: Int,
    val periods: Int,
    val periodLengthMs: Long,
    val running: Boolean,
    val periodElapsedMs: Long,
    val breakRemainingMs: Long?,
    val teams: LiveTeams,
    val score: LiveScore,
    val suspensions: List<LiveSuspension>,
    val goals: List<LiveGoal>,
    val shootout: LiveShootout?,
    val venue: String?,
    val competition: String?,
)

@Serializable
data class LiveTeam(val name: String, val color: String)

@Serializable
data class LiveTeams(val home: LiveTeam, val away: LiveTeam)

@Serializable
data class LiveScore(val home: Int, val away: Int)

@Serializable
data class LiveSuspension(val team: Side, val player: Int?, val color: String, val remainingMs: Long, val totalMs: Long)

@Serializable
data class LiveGoal(val team: Side, val player: Int?, val period: Int, val clockMs: Long)

@Serializable
data class LiveShootout(val home: List<Boolean>, val away: List<Boolean>)

/** Every field written, nulls included: the API's schema wants them all. */
val LiveJson = Json {
    encodeDefaults = true
    explicitNulls = true
}

/** The limits of the API's schema (live.ts). */
private const val MAX_MS = 24L * 60 * 60 * 1000
private const val MAX_GOALS = 60
private const val MAX_SUSPENSIONS = 24
private const val MAX_SHOOTOUTS = 40

private fun ms(value: Long) = value.coerceIn(0, MAX_MS)

private fun text(value: String?, max: Int) = value?.trim()?.take(max)?.takeIf { it.isNotEmpty() }

private fun Team.live() = LiveTeam(text(name, 80) ?: "Team", color)

fun MatchRecord.liveState(now: Moment): LiveState {
    val c = clock
    val goals = activeEvents().filterIsInstance<Goal>()
    val shootout = shootout()
    val inShootout = c.phase == Phase.SHOOTOUT || shootout.home.isNotEmpty() || shootout.away.isNotEmpty()
    val score = score()
    return LiveState(
        matchId = id,
        at = now.iso,
        // The display's phases are the engine's, in lower case (ready, playing, next_period, ...).
        phase = c.phase.name.lowercase(),
        period = c.period,
        periods = settings.periods,
        periodLengthMs = ms(settings.periodLengthMs),
        running = c.running,
        periodElapsedMs = ms(periodElapsedMs(now)),
        breakRemainingMs = if (c.phase == Phase.BREAK) ms(breakRemainingMs(now)) else null,
        teams = LiveTeams(document.teams.home.live(), document.teams.away.live()),
        score = LiveScore(score.home, score.away),
        suspensions = suspensions(now).takeLast(MAX_SUSPENSIONS).map {
            LiveSuspension(it.team, it.player, if (it.color == CardColor.GREEN) "green" else "yellow", ms(it.remainingMs), ms(it.totalMs))
        },
        goals = goals.takeLast(MAX_GOALS).map { LiveGoal(it.team, it.player, it.period, ms(it.clockMs)) },
        shootout = if (inShootout) LiveShootout(shootout.home.take(MAX_SHOOTOUTS), shootout.away.take(MAX_SHOOTOUTS)) else null,
        venue = text(document.venue, 120),
        competition = text(document.competition, 120),
    )
}

fun LiveState.toJson(): String = LiveJson.encodeToString(LiveState.serializer(), this)
