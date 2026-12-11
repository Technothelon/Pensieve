package com.bookshelf.reader

import org.junit.Assert.assertEquals
import org.junit.Test

/** Cases from the owner's dictations on chapter 5 of the test book. */
internal class NameFixerTest {
    private val names = listOf("Griphook", "Diagon", "Alley", "Diagon Alley", "Ollivander", "Leaky", "Tom", "Houses",
        "Madam", "Malkin", "Madam Malkin", "Muggle", "Jelly", "Hagrid", "Harry", "Dumbledore", "Quidditch", "Knuts")
    /** The offline dictionary's say, for the words these cases ask about. */
    private val english = setOf("like", "a", "to", "him", "he", "says", "in", "july", "grey", "hager", "higher",
        "harder", "grip", "hook", "nuts", "pook")
    private val fixer = NameFixer(names) { it.lowercase() in english }

    private fun fixes(heard: String, meant: String) = assertEquals(meant, fixer.fix(heard))
    private fun keeps(heard: String) = assertEquals(heard, fixer.fix(heard))

    @Test fun aWordThatIsNotEnglishBecomesTheNameItSoundsLike() {
        fixes("Gripook barely speaks.", "Griphook barely speaks.")
        fixes("the Greypook and", "the Griphook and")
        fixes("Then there is Olimander.", "Then there is Ollivander.")
    }

    @Test fun oneWordCanBecomeANameTheBookWritesAsTwo() {
        fixes("into Diagonali and for the first time", "into Diagon Alley and for the first time")
        fixes("the Diagonale chapter", "the Diagon Alley chapter")
    }

    @Test fun twoWordsBecomeOneNameWhenTheirLettersSpellIt() {
        fixes("Grip Hook barely speaks", "Griphook barely speaks")
        fixes("grip hook's cart", "Griphook's cart")
    }

    @Test fun marksAndPossessivesStay() {
        fixes("(Gripook's cart,", "(Griphook's cart,")
        keeps("Dumbledore's orders?")
    }

    @Test fun englishWordsThatSoundLikeNamesStay() {
        keeps("Like a real place")       // Leaky
        keeps("To him it was")           // Tom
        keeps("He says the wand")        // Houses
        keeps("In July we went")         // Jelly
        keeps("29 bronze nuts")          // Knuts
        keeps("Hager takes Harry")       // a surname, and as near to Harry as to Hagrid
        keeps("Higher and Harder")
        keeps("the Grey Pook barely")    // "Grey" is English
    }

    @Test fun namesFromOtherChaptersStay() {
        keeps("when he beats Malfoy in Quidditch")
    }

    @Test fun wordsWithoutACapitalStay() {
        keeps("gripook barely speaks")
    }

    @Test fun nothingChangesWithoutNames() {
        assertEquals("Gripook barely speaks.", NameFixer(emptyList()) { false }.fix("Gripook barely speaks."))
    }

    @Test fun soundsAlike() {
        assertEquals("grafak", NameFixer.sound("Griphook"))
        assertEquals("grapak", NameFixer.sound("Gripook"))
        assertEquals(NameFixer.sound("Knuts"), NameFixer.sound("nuts"))
        assertEquals(1, NameFixer.distance("grafak", "grapak"))
    }
}
