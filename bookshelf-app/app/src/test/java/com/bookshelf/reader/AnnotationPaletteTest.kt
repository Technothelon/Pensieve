package com.bookshelf.reader

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class AnnotationPaletteTest {
    @Test fun replacementRemainsValidWhenItsTargetIsRemovedAgain() {
        val first=AnnotationPalette.remove(AnnotationPalette.defaults().toString(),"hl-p","hl-t")
        val second=JSONObject(AnnotationPalette.remove(first,"hl-t","hl-b"))
        assertEquals("hl-b",second.getJSONObject("rules").getString("hl-p"))
        assertEquals("hl-b",second.getJSONObject("rules").getString("hl-t"))
        assertEquals(5,second.getJSONArray("colors").length())
    }
    @Test fun deletionAlsoCoversColoursPreviouslyReplacedByThisColour() {
        val first=AnnotationPalette.remove(AnnotationPalette.defaults().toString(),"hl-p","hl-t")
        val second=JSONObject(AnnotationPalette.remove(first,"hl-t",null))
        assertTrue(second.getJSONObject("rules").isNull("hl-p"))
        assertTrue(second.getJSONObject("rules").isNull("hl-t"))
    }
    @Test fun anInvalidReplacementDoesNotMutateTheInput() {
        val original=AnnotationPalette.defaults().toString()
        try { AnnotationPalette.remove(original,"hl-p","missing"); fail("Unknown replacement accepted") } catch (_: IllegalArgumentException) {}
        assertEquals(7,JSONObject(original).getJSONArray("colors").length())
        assertEquals(0,JSONObject(original).getJSONObject("rules").length())
    }
    @Test fun theLastColourCannotBeRemoved() {
        val one=AnnotationPalette.defaults().apply { put("colors",JSONArray().put(getJSONArray("colors").getJSONObject(0))) }
        try { AnnotationPalette.remove(one.toString(),"hl-y",null); fail("Removed last colour") } catch (_: IllegalArgumentException) {}
    }
    @Test fun invalidStoredRulesAndDuplicateIdsAreRejected() {
        val bad=AnnotationPalette.defaults().apply { getJSONObject("rules").put("hl-p","hl-t") }
        try { AnnotationPalette.validated(bad.toString());fail("Active colour accepted as removed") } catch (_: IllegalArgumentException) {}
        val duplicate=AnnotationPalette.defaults().apply { getJSONArray("colors").put(getJSONArray("colors").getJSONObject(0)) }
        try { AnnotationPalette.validated(duplicate.toString());fail("Duplicate ID accepted") } catch (_: IllegalArgumentException) {}
    }
    @Test fun arbitraryColourValuesKeepTheirStableEntryId() {
        val raw=AnnotationPalette.defaults();val c=raw.getJSONArray("colors").getJSONObject(6)
        c.put("name","Turquoise").put("hex","#54fcff")
        val restored=AnnotationPalette.validated(raw.toString()).getJSONArray("colors").getJSONObject(6)
        assertEquals("hl-p",restored.getString("id"));assertEquals("#54fcff",restored.getString("hex"))
    }
    @Test fun anImportCanAddAColourWithoutChangingExistingEntries() {
        val initial=AnnotationPalette.defaults().toString();val proposed=JSONObject(initial)
        proposed.getJSONArray("colors").put(JSONObject().put("id","hl-custom").put("name","Custom").put("hex","#123456"))
        val result=JSONObject(AnnotationPalette.appendImportedColours(initial,proposed.toString()))
        assertEquals(8,result.getJSONArray("colors").length())
        assertEquals("#f7ed7c",result.getJSONArray("colors").getJSONObject(0).getString("hex"))
    }
    @Test fun anImportCannotSwapOrDeleteExistingColoursOrTheirAnnotations() {
        val initial=AnnotationPalette.defaults().toString()
        val swap=JSONObject(initial);swap.getJSONArray("colors").getJSONObject(0).put("hex","#123456")
        try { AnnotationPalette.appendImportedColours(initial,swap.toString());fail("Swap allowed") } catch (_: IllegalArgumentException) {}
        val deletion=AnnotationPalette.remove(initial,"hl-p",null)
        try { AnnotationPalette.appendImportedColours(initial,deletion);fail("Deletion allowed") } catch (_: IllegalArgumentException) {}
    }
    @Test fun importedNamesAndHexValuesAreCanonicalForLaterImports() {
        val initial=AnnotationPalette.defaults().toString();val proposed=JSONObject(initial)
        proposed.getJSONArray("colors").put(JSONObject().put("id","hl-custom").put("name"," \uFEFF Custom ").put("hex","#ABCDEF"))
        val first=AnnotationPalette.appendImportedColours(initial,proposed.toString())
        val last=JSONObject(first).getJSONArray("colors").getJSONObject(7)
        assertEquals("Custom",last.getString("name"));assertEquals("#abcdef",last.getString("hex"))
        assertEquals(first,AnnotationPalette.appendImportedColours(first,first))
    }
}
