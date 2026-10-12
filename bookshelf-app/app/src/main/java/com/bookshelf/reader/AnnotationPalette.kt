package com.bookshelf.reader

import org.json.JSONArray
import org.json.JSONObject

/** Stable entries: changing a swatch changes its annotations in every book. */
object AnnotationPalette {
    fun defaults(): JSONObject = JSONObject().put("version", 1).put("rules", JSONObject()).put("colors", JSONArray().apply {
        listOf(Triple("hl-y", "Yellow", "#f7ed7c"), Triple("hl-g", "Green", "#adf77c"),
            Triple("hl-t", "Turquoise", "#44ffc7"), Triple("hl-b", "Blue", "#7cc6f7"),
            Triple("hl-r", "Coral", "#f77c7c"), Triple("hl-v", "Lavender", "#b699ff"),
            Triple("hl-p", "Pink", "#ff75b7")).forEach { (id, name, hex) ->
            put(JSONObject().put("id", id).put("name", name).put("hex", hex))
        }
    })
    fun validated(raw: String): JSONObject {
        val value = JSONObject(raw)
        require(value.getInt("version") == 1)
        val colors = value.getJSONArray("colors")
        require(colors.length() in 1..64)
        val ids = mutableSetOf<String>()
        repeat(colors.length()) { i ->
            val c = colors.getJSONObject(i)
            require(c.getString("id").matches(Regex("hl-[a-z0-9-]{1,80}")) && ids.add(c.getString("id")))
            val name=c.getString("name").trim { it.isWhitespace() || it=='\uFEFF' }
            require(name.length in 1..80)
            require(c.getString("hex").matches(Regex("#[0-9a-fA-F]{6}")))
            c.put("name",name).put("hex",c.getString("hex").lowercase())
        }
        val rules = value.optJSONObject("rules") ?: JSONObject().also { value.put("rules", it) }
        for (from in rules.keys()) {
            require(from.matches(Regex("hl-[a-z0-9-]{1,80}")) && from !in ids)
            require(rules.isNull(from) || rules.getString(from) in ids)
        }
        return value
    }
    fun remove(raw: String, id: String, replacement: String?): String {
        val config = validated(raw)
        val colors = config.getJSONArray("colors")
        require(colors.length() > 1)
        val remaining = JSONArray()
        var found = false
        repeat(colors.length()) { i ->
            val c = colors.getJSONObject(i)
            if (c.getString("id") == id) found = true else remaining.put(c)
        }
        require(found)
        require(replacement == null || (0 until remaining.length()).any { remaining.getJSONObject(it).getString("id") == replacement })
        val rules = config.getJSONObject("rules")
        for (from in rules.keys().asSequence().toList()) {
            if (!rules.isNull(from) && rules.getString(from) == id) rules.put(from, replacement ?: JSONObject.NULL)
        }
        rules.put(id, replacement ?: JSONObject.NULL)
        config.put("colors", remaining)
        return validated(config.toString()).toString()
    }
    /** The reader's import bridge can add missing colours, but cannot perform
     * Settings' app-wide swaps/removals or change deletion rules. */
    fun appendImportedColours(current: String, proposed: String): String {
        val old=validated(current); val incoming=validated(proposed)
        val rules=old.getJSONObject("rules");val otherRules=incoming.getJSONObject("rules")
        val keys=rules.keys().asSequence().toSet()
        require(keys==otherRules.keys().asSequence().toSet() && keys.all { rules.get(it)==otherRules.get(it) })
        val colors=old.getJSONArray("colors");val other=incoming.getJSONArray("colors")
        val byId=(0 until other.length()).map { other.getJSONObject(it) }.associateBy { it.getString("id") }
        val existing=mutableSetOf<String>()
        repeat(colors.length()) { i ->
            val c=colors.getJSONObject(i);val id=c.getString("id");existing.add(id)
            val checked=byId[id] ?: error("An existing colour cannot be removed during import")
            require(c.getString("name")==checked.getString("name") && c.getString("hex").equals(checked.getString("hex"),true))
        }
        byId.forEach { (id,c) -> if(id !in existing)colors.put(c) }
        return validated(old.toString()).toString()
    }
}
