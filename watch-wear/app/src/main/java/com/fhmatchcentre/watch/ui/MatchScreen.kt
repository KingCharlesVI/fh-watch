package com.fhmatchcentre.watch.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.wear.compose.foundation.lazy.ScalingLazyListScope
import androidx.wear.compose.foundation.pager.HorizontalPager
import androidx.wear.compose.foundation.pager.rememberPagerState
import androidx.wear.compose.material3.AlertDialog
import androidx.wear.compose.material3.AlertDialogDefaults
import androidx.wear.compose.material3.AnimatedPage
import androidx.wear.compose.material3.Button
import androidx.wear.compose.material3.ButtonDefaults
import androidx.wear.compose.material3.HorizontalPagerScaffold
import androidx.wear.compose.material3.SwitchButton
import androidx.wear.compose.material3.Text
import com.fhmatchcentre.watch.Services
import com.fhmatchcentre.watch.engine.Card
import com.fhmatchcentre.watch.engine.CardColor
import com.fhmatchcentre.watch.engine.ClockState
import com.fhmatchcentre.watch.engine.Goal
import com.fhmatchcentre.watch.engine.GoalMethod
import com.fhmatchcentre.watch.engine.MatchRecord
import com.fhmatchcentre.watch.engine.Moment
import com.fhmatchcentre.watch.engine.Phase
import com.fhmatchcentre.watch.engine.Side
import com.fhmatchcentre.watch.engine.Suspension
import com.fhmatchcentre.watch.engine.activeEvents
import com.fhmatchcentre.watch.engine.breakRemainingMs
import com.fhmatchcentre.watch.engine.endMatch
import com.fhmatchcentre.watch.engine.endPeriod
import com.fhmatchcentre.watch.engine.isTimeUp
import com.fhmatchcentre.watch.engine.matchTimeMs
import com.fhmatchcentre.watch.engine.periodElapsedMs
import com.fhmatchcentre.watch.engine.score
import com.fhmatchcentre.watch.engine.startShootout
import com.fhmatchcentre.watch.engine.suspensions
import com.fhmatchcentre.watch.engine.toggleClock
import com.fhmatchcentre.watch.engine.undo
import com.fhmatchcentre.watch.match.MatchController
import com.fhmatchcentre.watch.match.moment
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** The match pages, swiped left and right. Timing comes first; swiping right from it goes back home. */
private enum class Page { TIMING, GOALS, CARDS, SETTINGS }

private val BRAND = Color(0xFF106C3E)
private val STOP_RED = Color(0xFF8A2B20)
private val MUTED = Color(0xFFB0B8B3)
private val SURFACE = Color(0xFF262626)
private val TABULAR = TextStyle(fontFeatureSettings = "tnum")

/**
 * The screen during a match: one page per kind of action, like MatchGear.
 * The physical button starts and stops the clock on every page (see MainActivity).
 */
@Composable
fun MatchScreen(
    services: Services,
    ambient: Boolean,
    onGoal: (Side) -> Unit,
    onCard: () -> Unit,
    onEvents: () -> Unit,
) {
    val controller = services.controller
    val record by controller.active.collectAsStateWithLifecycle()
    val m = record ?: return
    // Held here so the Settings page's switch changes the Timing page straight away.
    var countDown by remember { mutableStateOf(services.prefs.clockCountsDown) }
    var clockButton by remember { mutableStateOf(services.prefs.clockButtonOnScreen) }
    // Ending a period early, the match, or cancelling it can't be undone, so they ask first.
    var confirm by remember { mutableStateOf<Pair<String, () -> Unit>?>(null) }

    if (ambient) {
        AmbientMatch(m, countDown)
        return
    }
    val now = rememberNow(m.clock.secondsPhaseMs())

    val pager = rememberPagerState(pageCount = { Page.entries.size })
    HorizontalPagerScaffold(pagerState = pager) {
        HorizontalPager(state = pager) { index ->
            AnimatedPage(pageIndex = index, pagerState = pager) {
                when (Page.entries[index]) {
                    Page.TIMING -> TimingPage(m, now, countDown, clockButton, controller)
                    Page.GOALS -> GoalsPage(m, now, controller, onGoal)
                    Page.CARDS -> CardsPage(m, now, controller, onCard)
                    Page.SETTINGS -> SettingsPage(
                        services, m, now, countDown,
                        onCountDown = { countDown = it; services.prefs.clockCountsDown = it },
                        clockButton = clockButton,
                        onClockButton = { clockButton = it; services.prefs.clockButtonOnScreen = it },
                        onEvents = onEvents,
                        controller = controller,
                        onConfirm = { confirm = it },
                    )
                }
            }
        }
    }

    AlertDialog(
        visible = confirm != null,
        onDismissRequest = { confirm = null },
        title = { Text(confirm?.first ?: "") },
        confirmButton = {
            AlertDialogDefaults.ConfirmButton(onClick = {
                val action = confirm!!.second
                confirm = null
                action()
            })
        },
        dismissButton = { AlertDialogDefaults.DismissButton(onClick = { confirm = null }) },
    )
}

// ---- Timing ------------------------------------------------------------------

/**
 * The clock and score. Time is started and stopped with the side button; an
 * on-screen button can be turned on in Settings for watches without one.
 */
@Composable
private fun TimingPage(m: MatchRecord, now: Moment, countDown: Boolean, clockButton: Boolean, controller: MatchController) {
    // No undo offer here: it would push the clock controls off the screen. It's on the Cards and Goals pages.
    val (label, clock, clockColor) = clockDisplay(m, now, countDown)
    val toggle: () -> Unit = { controller.perform { toggleClock(it) } }
    // Not a list: the clock sits in the middle of the screen, with the score and timers just below.
    Box(Modifier.fillMaxSize().padding(horizontal = 16.dp), contentAlignment = Alignment.Center) {
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(4.dp)) {
            // The match minute (time played in all periods) sits beside the period, like a referee's second watch.
            val played = if (m.clock.phase == Phase.PLAYING) " · ${m.matchTimeMs(now) / 60_000}′" else ""
            Text(label + played, fontSize = 14.sp, color = MUTED)
            if (clock.isNotEmpty()) Text(clock, fontSize = 50.sp, fontWeight = FontWeight.Bold, color = clockColor, style = TABULAR)
            MiniScore(m)
            val suspensions = m.suspensions(now)
            if (suspensions.isNotEmpty() && m.clock.phase in setOf(Phase.PLAYING, Phase.BREAK, Phase.NEXT_PERIOD)) {
                SuspensionChips(m, suspensions)
            }
            when (m.clock.phase) {
                Phase.READY, Phase.NEXT_PERIOD -> {
                    val next = periodName(if (m.clock.phase == Phase.READY) 1 else m.clock.period, m.settings.periods)
                    if (clockButton) PillButton("Start $next", BRAND, onClick = toggle)
                }
                // Always on screen, button or no button: moving on from the break isn't a clock control.
                Phase.BREAK -> PillButton("Next: ${periodName(m.clock.period + 1, m.settings.periods)}", BRAND, onClick = toggle)
                Phase.PLAYING -> {
                    val timeUp = m.isTimeUp(now)
                    val period = periodName(m.clock.period, m.settings.periods)
                    if (clockButton) {
                        PillButton(
                            when {
                                timeUp -> "End $period"
                                m.clock.running -> "Stop"
                                else -> "Restart"
                            },
                            if (m.clock.running && !timeUp) STOP_RED else BRAND,
                            onClick = toggle,
                        )
                    }
                }
                Phase.FULL_TIME -> {
                    val s = m.score()
                    if (m.settings.shootoutIfDrawn && s.home == s.away) PillButton("Shootout", BRAND) { controller.perform { startShootout() }; Unit }
                    PillButton("End match", END_RED) { controller.perform { endMatch(it) }; Unit }
                }
                else -> {}
            }
        }
    }
}

/** When the clock on screen shows a new second, give or take whole seconds: a running period's, or the break's. */
private fun ClockState.secondsPhaseMs(): Long = when {
    phase == Phase.BREAK -> breakStartedAt?.elapsedMs ?: 0
    running -> runningSince?.let { it.elapsedMs - bankedMs } ?: 0
    else -> 0
}

/** Period label, clock text and colour: amber while stopped, red at time up. */
private fun clockDisplay(m: MatchRecord, now: Moment, countDown: Boolean): Triple<String, String, Color> {
    val periods = m.settings.periods
    return when (m.clock.phase) {
        Phase.READY -> Triple("Ready", formatClock(if (countDown) m.settings.periodLengthMs else 0), Color.White)
        Phase.PLAYING -> {
            val elapsed = m.periodElapsedMs(now)
            val shown = if (countDown) m.settings.periodLengthMs - elapsed else elapsed
            val label = periodName(m.clock.period, periods) + when {
                m.isTimeUp(now) -> " · time up"
                !m.clock.running -> " · stopped"
                else -> ""
            }
            val color = when {
                m.isTimeUp(now) -> Color(0xFFFF6B5B)
                !m.clock.running -> CARD_YELLOW
                else -> Color.White
            }
            Triple(label, formatClock(shown), color)
        }
        Phase.BREAK -> {
            val left = m.breakRemainingMs(now)
            Triple("Break after ${periodName(m.clock.period, periods)}", if (left >= 0) formatClock(left) else "+" + formatClock(-left), if (left >= 0) Color.White else Color(0xFFFF6B5B))
        }
        Phase.NEXT_PERIOD ->
            Triple(periodName(m.clock.period, periods) + " · ready", formatClock(if (countDown) m.settings.periodLengthMs else 0), Color.White)
        Phase.FULL_TIME -> Triple("Full time", "", Color.White)
        Phase.SHOOTOUT -> Triple("Shootout", "", Color.White)
        Phase.ENDED -> Triple("Ended", "", Color.White)
    }
}

/** "● 1 – 0 ●" in the teams' colours. */
@Composable
private fun MiniScore(m: MatchRecord, fontSize: Int = 22) {
    val s = m.score()
    val teams = m.document.teams
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically) {
        TeamDot(teams.home.color, (fontSize / 2.5).dp)
        Text(
            "${s.home} – ${s.away}",
            fontSize = fontSize.sp,
            fontWeight = FontWeight.Bold,
            style = TABULAR,
            modifier = Modifier.padding(horizontal = (fontSize / 3).dp),
        )
        TeamDot(teams.away.color, (fontSize / 2.5).dp)
    }
}

@Composable
private fun TeamDot(color: String, size: androidx.compose.ui.unit.Dp) {
    // A thin ring keeps a black team visible on the black screen.
    Box(Modifier.size(size).background(parseColor(color), CircleShape).border(1.dp, Color(0x66FFFFFF), CircleShape))
}

/** Each suspension's time left, in the card's colour, soonest first: "A10 1:47". */
@Composable
private fun SuspensionChips(m: MatchRecord, suspensions: List<Suspension>) {
    FlowRow(
        horizontalArrangement = Arrangement.spacedBy(4.dp, Alignment.CenterHorizontally),
        verticalArrangement = Arrangement.spacedBy(4.dp),
        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
    ) {
        suspensions.sortedBy { it.remainingMs }.forEach { s ->
            val side = if (s.team == Side.HOME) "H" else "A"
            Text(
                "$side${s.player ?: ""} ${formatClock(s.remainingMs)}",
                color = Color.Black,
                fontSize = 14.sp,
                fontWeight = FontWeight.SemiBold,
                style = TABULAR,
                modifier = Modifier
                    .background(if (s.color == CardColor.GREEN) CARD_GREEN else CARD_YELLOW, RoundedCornerShape(6.dp))
                    .padding(horizontal = 6.dp, vertical = 1.dp),
            )
        }
    }
}

// ---- Cards -------------------------------------------------------------------

@Composable
private fun CardsPage(m: MatchRecord, now: Moment, controller: MatchController, onCard: () -> Unit) {
    val undo by controller.undoOffer.collectAsStateWithLifecycle()
    val playing = m.clock.phase == Phase.PLAYING
    val suspensions = m.suspensions(now)
    val suspended = suspensions.map { it.cardSeq }.toSet()
    // Everything else: red cards, and suspensions that are over.
    val earlier = m.activeEvents().filterIsInstance<Card>().filter { it.seq !in suspended }.reversed()
    val teams = m.document.teams
    val reasons = m.activeEvents().filterIsInstance<Card>().associate { it.seq to it.reason?.let(CARD_REASON_LABELS::getValue) }
    ListScreen(title = null, fromTop = true) {
        item {
            Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.fillMaxWidth()) {
                PageTitle("Cards")
                Button(
                    onClick = onCard,
                    enabled = playing,
                    shape = CircleShape,
                    colors = ButtonDefaults.buttonColors(containerColor = BRAND, contentColor = Color.White),
                    modifier = Modifier.size(52.dp),
                ) { Text("+", fontSize = 28.sp, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth()) }
            }
        }
        if (!playing && m.clock.phase != Phase.BREAK) item { Hint("Cards can be given while a period is on.") }
        undoItem(undo, now, controller)
        if (suspensions.isEmpty()) item { Hint("No one is suspended.") }
        suspensions.sortedBy { it.remainingMs }.forEach { s ->
            item {
                val paused = !(playing && m.clock.running)
                CardRow(
                    color = if (s.color == CardColor.GREEN) CARD_GREEN else CARD_YELLOW,
                    title = teams[s.team].name + (s.player?.let { " #$it" } ?: ""),
                    detail = formatClock(s.remainingMs) + if (paused) " · paused" else " left",
                    reason = reasons[s.cardSeq],
                )
            }
        }
        if (earlier.isNotEmpty()) {
            item { Text("Earlier", fontSize = 12.sp, color = MUTED, modifier = Modifier.padding(top = 6.dp)) }
            earlier.forEach { c ->
                item {
                    CardRow(
                        color = when (c.color) { CardColor.GREEN -> CARD_GREEN; CardColor.YELLOW -> CARD_YELLOW; CardColor.RED -> CARD_RED },
                        title = teams[c.team].name + (c.player?.let { " #$it" } ?: ""),
                        detail = matchMinute(c.period, c.clockMs, m.settings) + if (c.color == CardColor.RED) " · sent off" else " · served",
                        reason = c.reason?.let(CARD_REASON_LABELS::getValue),
                        dim = c.color != CardColor.RED,
                    )
                }
            }
        }
    }
}

@Composable
private fun CardRow(color: Color, title: String, detail: String, reason: String? = null, dim: Boolean = false) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier.fillMaxWidth().background(SURFACE, RoundedCornerShape(16.dp)).padding(horizontal = 12.dp, vertical = 8.dp),
    ) {
        // A card shape: taller than wide.
        Box(Modifier.width(12.dp).height(16.dp).background(if (dim) color.copy(alpha = 0.5f) else color, RoundedCornerShape(2.dp)))
        Spacer(Modifier.width(10.dp))
        Column {
            Text(title, fontSize = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, color = if (dim) MUTED else Color.White)
            Text(detail, fontSize = 12.sp, color = MUTED, style = TABULAR)
            if (reason != null) Text(reason, fontSize = 12.sp, color = MUTED, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

// ---- Goals -------------------------------------------------------------------

@Composable
private fun GoalsPage(m: MatchRecord, now: Moment, controller: MatchController, onGoal: (Side) -> Unit) {
    val undo by controller.undoOffer.collectAsStateWithLifecycle()
    val playing = m.clock.phase == Phase.PLAYING
    val teams = m.document.teams
    val goals = m.activeEvents().filterIsInstance<Goal>().reversed()
    var cancel by remember { mutableStateOf<Goal?>(null) }
    ListScreen(title = null, fromTop = true) {
        item { PageTitle("Goals") }
        item { MiniScore(m, fontSize = 34) }
        item {
            Row(Modifier.fillMaxWidth().padding(horizontal = 4.dp)) {
                Text(teams.home.name, fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                Spacer(Modifier.width(8.dp))
                Text(teams.away.name, fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, textAlign = TextAlign.End, modifier = Modifier.weight(1f))
            }
        }
        if (!playing) item { Hint("Goals can be recorded while a period is on.") }
        undoItem(undo, now, controller)
        item {
            ButtonPair(
                { mod -> TeamActionButton(teams.home.color, "+1", mod, playing, big = true) { onGoal(Side.HOME) } },
                { mod -> TeamActionButton(teams.away.color, "+1", mod, playing, big = true) { onGoal(Side.AWAY) } },
            )
        }
        // The goals so far, newest first. Tapping one cancels it: entered by mistake, or disallowed after all.
        goals.forEach { g ->
            item {
                Button(
                    onClick = { cancel = g },
                    modifier = Modifier.fillMaxWidth(),
                    colors = ButtonDefaults.filledTonalButtonColors(),
                    icon = { Box(Modifier.size(12.dp).background(parseColor(teams[g.team].color), CircleShape)) },
                    label = { Text(goalScorer(m, g), fontSize = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                    secondaryLabel = { Text(goalDetail(m, g), fontSize = 12.sp, style = TABULAR) },
                )
            }
        }
    }
    val target = cancel
    AlertDialog(
        visible = target != null,
        onDismissRequest = { cancel = null },
        title = { Text("Cancel this goal?") },
        text = { Text(target?.let { goalScorer(m, it) + ", " + goalDetail(m, it) } ?: "") },
        confirmButton = {
            AlertDialogDefaults.ConfirmButton(onClick = {
                val seq = target!!.seq
                cancel = null
                controller.perform { undo(seq, it) }
            })
        },
        dismissButton = { AlertDialogDefaults.DismissButton(onClick = { cancel = null }) },
    )
}

private fun goalScorer(m: MatchRecord, g: Goal) = m.document.teams[g.team].name + (g.player?.let { " #$it" } ?: "")

private fun goalDetail(m: MatchRecord, g: Goal) =
    matchMinute(g.period, g.clockMs, m.settings) + when (g.method) { GoalMethod.PC -> " · PC"; GoalMethod.PS -> " · PS"; else -> "" }

@Composable
private fun TeamActionButton(color: String, label: String, modifier: Modifier, enabled: Boolean, big: Boolean, onClick: () -> Unit) {
    Button(
        onClick = onClick,
        enabled = enabled,
        modifier = modifier.height(if (big) 56.dp else 44.dp),
        colors = ButtonDefaults.buttonColors(containerColor = parseColor(color), contentColor = onColor(color)),
    ) { Text(label, fontSize = if (big) 22.sp else 14.sp, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth()) }
}

// ---- Settings ----------------------------------------------------------------

@Composable
private fun SettingsPage(
    services: Services,
    m: MatchRecord,
    now: Moment,
    countDown: Boolean,
    onCountDown: (Boolean) -> Unit,
    clockButton: Boolean,
    onClockButton: (Boolean) -> Unit,
    onEvents: () -> Unit,
    controller: MatchController,
    onConfirm: (Pair<String, () -> Unit>) -> Unit,
) {
    val s = m.settings
    val period = periodName(m.clock.period, s.periods)
    var phones by remember { mutableStateOf<List<String>?>(null) }
    var pending by remember { mutableIntStateOf(0) }
    var sent by remember { mutableStateOf<Int?>(null) }
    val scope = rememberCoroutineScope()
    // The phone comes and goes as the umpire moves about, so keep checking.
    LaunchedEffect(Unit) {
        while (true) {
            phones = services.sync.connectedPhones()
            pending = runCatching { services.db.matches().pending().size }.getOrDefault(0)
            delay(10_000)
        }
    }
    ListScreen(title = null, fromTop = true) {
        item { PageTitle("Settings") }
        item {
            Hint(
                "${s.periods} × ${s.periodLengthSec / 60} min · " +
                    "${m.document.teams.home.name} v ${m.document.teams.away.name}",
            )
        }
        item {
            SwitchButton(
                checked = countDown,
                onCheckedChange = onCountDown,
                modifier = Modifier.fillMaxWidth(),
                label = { Text("Clock counts down") },
            )
        }
        item { ClockButtonSwitch(clockButton, onClockButton) }
        item { ChoiceButton("Events", "Everything so far; cancel mistakes") { onEvents() } }
        item { PhoneStatus(phones) }
        if (pending > 0) {
            item {
                ChoiceButton("Send $pending to phone", sent?.let { "$it sent" } ?: "Earlier matches not sent yet") {
                    scope.launch { sent = runCatching { services.sync.resendPending() }.getOrDefault(0) }
                }
            }
        }
        when (m.clock.phase) {
            Phase.READY -> item { ChoiceButton("Cancel match") { onConfirm("Cancel this match? Nothing is kept." to { controller.discard() }) } }
            Phase.PLAYING -> if (!m.isTimeUp(now)) item { ChoiceButton("End $period early") { onConfirm("End $period now?" to { controller.perform { endPeriod(it) } }) } }
            else -> {}
        }
        if (m.clock.phase in setOf(Phase.PLAYING, Phase.BREAK, Phase.NEXT_PERIOD)) {
            item { ChoiceButton("End match", color = END_RED) { onConfirm("End the match now?" to { controller.perform { endMatch(it) } }) } }
        }
    }
}

// ---- Shared ------------------------------------------------------------------

/** Whether the phone is in reach: matches go to it when they end. */
@Composable
private fun PhoneStatus(phones: List<String>?) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.Center, modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp)) {
        Box(Modifier.size(10.dp).background(if (phones == null) MUTED else if (phones.isNotEmpty()) CARD_GREEN else CARD_RED, CircleShape))
        Spacer(Modifier.width(8.dp))
        Text(
            when {
                phones == null -> "Looking for your phone…"
                phones.isEmpty() -> "No phone in reach"
                else -> "Phone: " + phones.joinToString()
            },
            fontSize = 13.sp,
            maxLines = 2,
        )
    }
}

@Composable
private fun PageTitle(text: String) {
    Text(text, fontSize = 13.sp, color = MUTED, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth())
}

@Composable
private fun Hint(text: String) {
    Text(text, fontSize = 12.sp, color = MUTED, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth().padding(horizontal = 8.dp))
}

@Composable
private fun PillButton(label: String, color: Color, onClick: () -> Unit) {
    Button(
        onClick = onClick,
        modifier = Modifier.fillMaxWidth().height(52.dp),
        colors = ButtonDefaults.buttonColors(containerColor = color, contentColor = Color.White),
    ) { Text(label, fontSize = 18.sp, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth()) }
}

/** For a few seconds after a goal, card or corner, a way to take it back. */
private fun ScalingLazyListScope.undoItem(offer: com.fhmatchcentre.watch.match.UndoOffer?, now: Moment, controller: MatchController) {
    if (offer == null || now.elapsedMs >= offer.untilElapsedMs) return
    item {
        Button(
            onClick = { controller.undo(offer) },
            modifier = Modifier.fillMaxWidth(),
            colors = ButtonDefaults.outlinedButtonColors(),
            border = ButtonDefaults.outlinedButtonBorder(enabled = true),
            label = { Text("Undo ${offer.label}") },
            secondaryLabel = { Text("${(offer.untilElapsedMs - now.elapsedMs + 999) / 1000} s") },
        )
    }
}

/** Low-power display: updated about once a minute, so whole minutes only. */
@Composable
private fun AmbientMatch(m: MatchRecord, countDown: Boolean) {
    val context = LocalContext.current
    var now by remember { mutableStateOf(moment(context)) }
    // Ambient shows whole minutes, so it wakes only when what it shows next changes,
    // not several times a second. A change to the match (a goal, the clock) starts it again.
    LaunchedEffect(m, countDown) {
        while (true) {
            now = moment(context)
            delay(untilAmbientChange(m, now, countDown))
        }
    }
    val (label, minutes, score) = ambientLines(m, now, countDown)
    Box(Modifier.fillMaxSize().background(Color.Black), contentAlignment = Alignment.Center) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Text(label, color = Color.Gray, fontSize = 13.sp)
            Text(minutes, color = Color.White, fontSize = 40.sp)
            Text(score, color = Color.White, fontSize = 22.sp)
        }
    }
}

/** What the ambient screen shows: the clock's label, its minutes and the score. */
internal fun ambientLines(m: MatchRecord, now: Moment, countDown: Boolean): Triple<String, String, String> {
    val (label, clock, _) = clockDisplay(m, now, countDown)
    val s = m.score()
    return Triple(label, clock.substringBefore(":") + "′", "${s.home} – ${s.away}")
}

/**
 * Milliseconds until the ambient screen would show something different, or a minute if
 * nothing changes before then. Looks ahead a second at a time for the second it changes
 * in, then narrows that down to the millisecond.
 */
internal fun untilAmbientChange(m: MatchRecord, now: Moment, countDown: Boolean): Long {
    val shown = ambientLines(m, now, countDown)
    fun changedAfter(ms: Long) =
        ambientLines(m, now.copy(elapsedMs = now.elapsedMs + ms, wallMs = now.wallMs + ms), countDown) != shown
    var changed = (1..60).map { it * 1000L }.firstOrNull(::changedAfter) ?: return 60_000
    var same = changed - 1000
    while (changed - same > 1) {
        val mid = (same + changed) / 2
        if (changedAfter(mid)) changed = mid else same = mid
    }
    return changed
}
