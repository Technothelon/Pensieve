package com.bookshelf.reader

import org.junit.Assert.assertEquals
import org.junit.Test

class AppSettingsTest {
    @Test fun textSizeKeepsTheReaderSteps() {
        for (n in 80..250 step 10) assertEquals(n, AppSettings.textSize(n))
    }

    @Test fun textSizeRoundsToTheNearestStep() {
        assertEquals(100, AppSettings.textSize(104))
        assertEquals(110, AppSettings.textSize(105))
        assertEquals(130, AppSettings.textSize(126))
    }

    @Test fun textSizeStaysInsideTheReaderRange() {
        assertEquals(80, AppSettings.textSize(0))
        assertEquals(80, AppSettings.textSize(-40))
        assertEquals(80, AppSettings.textSize(79))
        assertEquals(250, AppSettings.textSize(251))
        assertEquals(250, AppSettings.textSize(1000))
    }

    @Test fun everyStepMatchesASliderPosition() {
        for (progress in 0..17) {
            val n = 80 + progress * 10
            assertEquals(n, AppSettings.textSize(n))
            assertEquals(progress, (AppSettings.textSize(n) - 80) / 10)
        }
    }
}
