package com.bookshelf.reader

import org.junit.Assert.assertEquals
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.pow

class TypesetCoverTest {
    private fun luminance(color: Int): Double {
        fun channel(shift: Int): Double {
            val c = (color shr shift and 0xff) / 255.0
            return if (c <= 0.03928) c / 12.92 else ((c + 0.055) / 1.055).pow(2.4)
        }
        return 0.2126 * channel(16) + 0.7152 * channel(8) + 0.0722 * channel(0)
    }

    @Test fun aBookKeepsItsToneWhereverItIsShown() {
        val tone = TypesetCover.toneFor("Morning Star")
        assertSame(tone, TypesetCover.toneFor("Morning Star"))
        assertSame(tone, TypesetCover.toneFor("  morning star "))
        // Different titles spread across the tones rather than all landing on one.
        val titles = listOf("Morning Star", "Child of Prophecy", "Engineering a Nation", "The Fork, the Witch, and the Worm",
            "Harry Potter and the Chamber of Secrets", "Sun Eater", "Red Rising", "Golden Son")
        assertTrue(titles.map { TypesetCover.toneFor(it) }.toSet().size >= 3)
    }

    @Test fun theTitleIsReadableOnEveryTone() {
        for (tone in TypesetCover.TONES) {
            val (hi, lo) = listOf(luminance(tone.ground), luminance(tone.ink)).sortedDescending()
            assertTrue(Integer.toHexString(tone.ground), (hi + 0.05) / (lo + 0.05) >= 7.0)
        }
    }

    @Test fun theFootCarriesTheSurname() {
        assertEquals("PAOLINI", TypesetCover.surnameOf("Christopher Paolini"))
        assertEquals("ROWLING", TypesetCover.surnameOf("J.K. Rowling"))
        assertEquals("ROWLING", TypesetCover.surnameOf("Rowling, J.K."))
        assertEquals("PRATCHETT", TypesetCover.surnameOf("Terry Pratchett & Neil Gaiman"))
        assertEquals("WURTS", TypesetCover.surnameOf("  Janny   Wurts "))
        assertEquals("", TypesetCover.surnameOf(""))
    }
}
