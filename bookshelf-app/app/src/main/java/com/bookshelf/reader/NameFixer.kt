package com.bookshelf.reader

/**
 * Puts the book's names in for words Parakeet heard nearly right: "Gripook" for Griphook,
 * "Diagonali" for Diagon Alley, "Grip Hook" for Griphook.
 *
 * A word changes only when it isn't English ([isWord], from the offline dictionary, which also
 * lists surnames such as "Hager", so those stay), Parakeet gave it a capital, and it sounds like
 * exactly one of the names, closely enough for that name's length. Two words become one name when
 * their letters spell it, or when neither is English. English words that sound like a name stay:
 * on the owner's recordings every such swap was wrong ("like a" for Leaky, "July" for Jelly).
 *
 * [names] are the book's names, and the names it writes side by side ("Diagon Alley").
 */
internal class NameFixer(names: Collection<String>, private val isWord: (String) -> Boolean) {
    /** Each name, with how it sounds. */
    private val sounds: Map<String, String> = names.associateWith { sound(it) }.filterValues { it.isNotEmpty() }
    private val singleNames = names.filter { ' ' !in it }.map { it.lowercase() }.toSet()
    /** Each name by its letters run together: "diagonalley" for Diagon Alley. */
    private val spelled = names.associateBy { it.replace(" ", "").lowercase() }

    fun fix(text: String): String {
        val tokens = text.split(SPACES).filter { it.isNotEmpty() }
        val out = ArrayList<String>(tokens.size)
        var i = 0
        while (i < tokens.size) {
            val w = Token(tokens[i])
            if (!w.isFixed) {
                if (w.stem[0].isUpperCase()) {
                    val name = closest(w.stem)
                    if (name != null && !isWord(w.stem)) { out += w.with(name); i++; continue }
                }
                // Two words for one name, unless Parakeet put a mark between them.
                val next = tokens.getOrNull(i + 1)?.let(::Token)
                if (next != null && !next.isFixed && w.trail.isEmpty() && next.lead.isEmpty()) {
                    val joined = w.stem + next.stem
                    val name = spelled[joined.lowercase()]
                        ?: if (w.stem[0].isUpperCase()) closest(joined)?.takeIf { !isWord(w.stem) && !isWord(next.stem) } else null
                    if (name != null) { out += w.lead + name + next.possessive + next.trail; i += 2; continue }
                }
            }
            out += tokens[i]
            i++
        }
        return out.joinToString(" ")
    }

    /** A word as Parakeet wrote it: marks before, the word, "'s", marks after. */
    private inner class Token(token: String) {
        val lead: String
        val stem: String
        val possessive: String
        val trail: String
        init {
            val parts = PARTS.matchEntire(token)!!.groupValues
            lead = parts[1]
            trail = parts[3]
            possessive = POSSESSIVE.find(parts[2])?.value ?: ""
            stem = parts[2].dropLast(possessive.length)
        }
        /** A name already, a number, or no word: it stays as it is. */
        val isFixed get() = stem.isEmpty() || !stem[0].isLetter() || stem.lowercase() in singleNames
        fun with(name: String) = lead + name + possessive + trail
    }

    /** The one name that sounds like [heard], closely enough for that name's length; else null. */
    private fun closest(heard: String): String? {
        val key = sound(heard)
        if (key.isEmpty()) return null
        var best: String? = null
        var bestDistance = Int.MAX_VALUE
        var tied = false
        for ((name, nameKey) in sounds) {
            if (nameKey[0] != key[0]) continue
            val d = distance(key, nameKey)
            if (d < bestDistance) { best = name; bestDistance = d; tied = false } else if (d == bestDistance) tied = true
        }
        val name = best ?: return null
        // Short names must match closely: "Hager" sounds as near to Harry as to Hagrid.
        val length = sounds.getValue(name).length
        val allowed = if (length < 5) 0 else if (length < 8) 1 else 2
        return name.takeIf { bestDistance <= allowed && !tied }
    }

    companion object {
        private val SPACES = Regex("\\s+")
        private val PARTS = Regex("^([^\\p{L}\\p{N}]*)(.*?)([^\\p{L}\\p{N}]*)$")
        private val POSSESSIVE = Regex("['’]s$")
        private val SPELLINGS = listOf("^kn" to "n", "^wr" to "r", "^ps" to "s", "ph" to "f", "ck" to "k", "dg" to "j",
            "c(?=[eiy])" to "s", "c" to "k", "q" to "k", "x" to "ks", "z" to "s", "wh" to "w").map { Regex(it.first) to it.second }
        private val DOUBLED = Regex("(.)\\1+")
        private val VOWELS = Regex("[aeiouy]+")

        /**
         * Roughly how a word sounds: letters that sound alike spelled one way, doubled letters single,
         * and after the first letter, no h and each run of vowels one "a". "Griphook" and "Gripook"
         * come out "grafak" and "grapak".
         */
        fun sound(word: String): String {
            var w = word.lowercase().filter { it in 'a'..'z' }
            for ((spelling, sound) in SPELLINGS) w = spelling.replace(w, sound)
            w = DOUBLED.replace(w, "$1")
            if (w.isEmpty()) return w
            return w[0] + VOWELS.replace(w.substring(1).replace("h", ""), "a")
        }

        /** Letters to add, drop or change to make [a] into [b]. */
        fun distance(a: String, b: String): Int {
            var previous = IntArray(b.length + 1) { it }
            for (i in 1..a.length) {
                val current = IntArray(b.length + 1)
                current[0] = i
                for (j in 1..b.length) {
                    current[j] = minOf(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + if (a[i - 1] == b[j - 1]) 0 else 1)
                }
                previous = current
            }
            return previous[b.length]
        }
    }
}
