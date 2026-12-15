package com.fhmatchcentre.watch.engine

import com.fasterxml.jackson.databind.ObjectMapper
import com.networknt.schema.JsonSchemaFactory
import com.networknt.schema.SchemaValidatorsConfig
import com.networknt.schema.SpecVersion
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** The dugout display's snapshot, against schema/live.schema.json (generated from live.ts). */
class LiveStateTest {
    private val t = FakeTime()
    private val mapper = ObjectMapper()
    private val schema = run {
        val path = System.getProperty("liveSchema") ?: error("Run through Gradle, which passes the schema's path.")
        val config = SchemaValidatorsConfig.builder().formatAssertionsEnabled(true).build()
        JsonSchemaFactory.getInstance(SpecVersion.VersionFlag.V202012).getSchema(File(path).readText(), config)
    }

    private fun assertValid(state: LiveState) {
        val errors = schema.validate(mapper.readTree(state.toJson())).map { it.message }
        assertTrue(errors.joinToString("\n"), errors.isEmpty())
    }

    private fun newMatch() = Engine.newMatch(QUARTERS, TEAMS, "Pitch 1", t.now, competition = "South Men's Division 2")

    @Test
    fun `before the start, the snapshot is the setup`() {
        val s = newMatch().liveState(t.now)
        assertValid(s)
        assertEquals("ready", s.phase)
        assertEquals(15 * MIN, s.periodLengthMs)
        assertEquals(4, s.periods)
        assertFalse(s.running)
        assertNull(s.breakRemainingMs)
        assertNull(s.shootout)
        assertEquals("Oxford Hawks M1", s.teams.home.name)
    }

    @Test
    fun `in play, it has the clock, the score and the suspensions`() {
        var m = newMatch().startPeriod(t.now)
        t.advance(3 * MIN)
        m = m.goal(Side.HOME, 9, GoalMethod.FIELD, t.now).card(Side.AWAY, 4, CardKind.GREEN, t.now).card(Side.HOME, 3, CardKind.RED, t.now)
        t.advance(MIN)
        m = m.stopClock(t.now)
        t.advance(MIN) // stopped: no time passes on the clock
        val s = m.liveState(t.now)
        assertValid(s)
        assertEquals("playing", s.phase)
        assertFalse(s.running)
        assertEquals(4 * MIN, s.periodElapsedMs)
        assertEquals(LiveScore(1, 0), s.score)
        assertEquals(listOf(LiveGoal(Side.HOME, 9, 1, 3 * MIN)), s.goals)
        // The red card isn't a suspension that ends.
        assertEquals(listOf(LiveSuspension(Side.AWAY, 4, "green", MIN, 2 * MIN)), s.suspensions)
        assertEquals(t.now.iso, s.at)
    }

    @Test
    fun `in a break, it counts the break down`() {
        var m = newMatch().startPeriod(t.now)
        t.advance(15 * MIN)
        m = m.endPeriod(t.now)
        t.advance(30_000)
        val s = m.liveState(t.now)
        assertValid(s)
        assertEquals("break", s.phase)
        assertEquals(90_000L, s.breakRemainingMs)
        assertEquals(15 * MIN, s.periodElapsedMs)
    }

    @Test
    fun `a shootout is shown as it goes`() {
        var m = newMatch()
        for (p in 1..4) {
            m = m.startPeriod(t.now)
            t.advance(15 * MIN)
            m = m.endPeriod(t.now)
            if (p < 4) m = m.nextPeriod()
        }
        m = m.startShootout().shootoutAttempt(Side.HOME, 7, true, t.now).shootoutAttempt(Side.AWAY, 2, false, t.now)
        val s = m.liveState(t.now)
        assertValid(s)
        assertEquals("shootout", s.phase)
        assertEquals(LiveShootout(listOf(true), listOf(false)), s.shootout)
    }
}
