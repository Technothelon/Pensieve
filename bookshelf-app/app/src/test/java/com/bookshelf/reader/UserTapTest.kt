package com.bookshelf.reader

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class UserTapTest {
    @Test fun aScriptedCallWithNoTapIsRefused() {
        assertFalse(UserTap().take(5_000))
    }

    @Test fun aCallRightAfterATapIsAllowed() {
        val tap = UserTap()
        tap.tapped(10_000)
        assertTrue(tap.take(10_120))
    }

    @Test fun theWindowEndsAfterOneSecond() {
        val tap = UserTap()
        tap.tapped(10_000)
        assertTrue("exactly at the edge", UserTap().also { it.tapped(10_000) }.take(11_000))
        assertFalse(tap.take(11_001))
    }

    @Test fun oneTapAllowsOneCall() {
        val tap = UserTap()
        tap.tapped(10_000)
        assertTrue(tap.take(10_050))
        assertFalse("a second call reuses nothing", tap.take(10_060))
    }

    @Test fun aRefusedCallStillUsesTheTapUp() {
        val tap = UserTap()
        tap.tapped(10_000)
        assertFalse(tap.take(12_000))
        tap.tapped(20_000)
        assertTrue(tap.take(20_010))
    }

    @Test fun aTapStampedAfterTheCallDoesNotCount() {
        val tap = UserTap()
        tap.tapped(10_500)
        assertFalse(tap.take(10_000))
    }
}
