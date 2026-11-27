package com.bookshelf.reader

import android.app.Activity
import android.content.Context
import android.graphics.Typeface
import android.graphics.drawable.ColorDrawable
import android.os.Build
import androidx.core.view.WindowCompat

/**
 * The look of the app's own screens: Home, Library, Shelves, Settings and their
 * dialogs. Classic is the original design, value for value; Ink and Paper are
 * the Round 1 mockups. Each colour is named for the job it does.
 */
class AppTheme private constructor(
    val id: String,
    val name: String,
    val summary: String,
    val dark: Boolean,
    /** Window and page background. */
    val ground: Int,
    val text: Int,
    /** Secondary text and inactive icons. */
    val sub: Int,
    /** Text between text and sub: a book's place, a sort label. */
    val quiet: Int,
    /** Inactive tabs and chevrons. */
    val faint: Int,
    /** Rules between list rows and under tabs. */
    val hairline: Int,
    /** Main buttons and the selected tab. */
    val accent: Int,
    val onAccent: Int,
    /** Text links, progress, selected chips and switches. */
    val link: Int,
    val onLink: Int,
    /** Destructive actions and form errors. */
    val danger: Int,
    /** Tab bar, search field, chips and the view switch. */
    val bar: Int,
    /** Settings cards and dialogs. */
    val card: Int,
    /** Outline around Settings cards, or none. */
    val cardEdge: Int?,
    /** Buttons that sit on a card: Reset, Export, Cancel. */
    val control: Int,
    /** Icon tiles and the close button in dialogs. */
    val tile: Int,
    /** Dialog outline and dividers. */
    val edge: Int,
    /** Outline of an unselected choice in Settings. */
    val choiceEdge: Int,
    /** Text-field outline and slider track. */
    val field: Int,
    /** An unticked box in a dialog. */
    val ring: Int,
    /** A ticked dialog row. */
    val picked: Int,
    /** Behind large covers. */
    val coverBlank: Int,
    /** Behind small covers and the placeholder icon. */
    val coverWash: Int,
    /** Progress-bar track. */
    val track: Int,
    val ripple: Int,
    /** Home's resume card, count tiles and book tiles. */
    val hero: Int,
    val stats: List<Int>,
    val tiles: List<Int>,
    /** Asset paths; null uses the phone's own fonts. */
    val titleFont: String?,
    val uiFont: String?,
    /** An italic cut of the title font, or none. */
    val titleItalicFont: String? = null,
) {
    /** Book titles, card headings and dialog titles. */
    fun title(context: Context): Typeface =
        titleFont?.let { UiFonts.get(context, it, 500) } ?: Typeface.create("serif", Typeface.NORMAL)
    /** Italic headings: Paper's wordmark and chapter lines. Falls back to the title font. */
    fun titleItalic(context: Context): Typeface = titleItalicFont?.let { UiFonts.get(context, it, 500) } ?: title(context)
    /** Everything else; null keeps the phone's default. */
    fun ui(context: Context): Typeface? = uiFont?.let { UiFonts.get(context, it, 400) }
    /** Tab labels and links. */
    fun medium(context: Context): Typeface =
        uiFont?.let { UiFonts.get(context, it, 500) } ?: Typeface.create("sans-serif-medium", Typeface.NORMAL)
    /** Button labels. */
    fun strong(context: Context): Typeface =
        uiFont?.let { UiFonts.get(context, it, 600) } ?: Typeface.create("sans-serif-medium", Typeface.NORMAL)

    /**
     * The toolbars and menus inside a book. Ink and Paper bring their own; Classic keeps
     * the Reader interface choice (Blue & mint, or White & green).
     */
    fun readerChrome(originalReader: Boolean): ReaderChrome = when (id) {
        INK -> ReaderChrome("ink", ground, lightBars = false)
        PAPER -> ReaderChrome("paper", ground, lightBars = true)
        else -> if (originalReader) ReaderChrome("original", 0xffffffff.toInt(), lightBars = true)
            else ReaderChrome("current", 0xff1c3254.toInt(), lightBars = false)
    }

    /** Window background and system-bar colours; call after setContentView or in onCreate. */
    fun applyTo(activity: Activity) {
        val window = activity.window
        window.setBackgroundDrawable(ColorDrawable(ground))
        window.statusBarColor = ground
        window.navigationBarColor = ground
        WindowCompat.getInsetsController(window, window.decorView).apply {
            isAppearanceLightStatusBars = !dark
            isAppearanceLightNavigationBars = !dark
        }
    }

    companion object {
        const val CLASSIC = "classic"
        const val INK = "ink"
        const val PAPER = "paper"
        private const val INTER = "ui-fonts/Inter.ttf"

        val classic = AppTheme(
            id = CLASSIC, name = "Classic", summary = "The original look: tinted tiles, coral and mint.", dark = true,
            ground = 0xff14151d.toInt(), text = 0xfff8f1e8.toInt(), sub = 0xffa9acc3.toInt(),
            quiet = 0xfff8f1e8.toInt(), faint = 0xffa9acc3.toInt(), hairline = 0xff414458.toInt(),
            accent = 0xffff9478.toInt(), onAccent = 0xff14151d.toInt(),
            link = 0xff93d5d5.toInt(), onLink = 0xff14151d.toInt(), danger = 0xffff9478.toInt(),
            bar = 0xff252738.toInt(), card = 0xff242637.toInt(), cardEdge = null,
            control = 0xff343749.toInt(), tile = 0xff303246.toInt(), edge = 0xff414458.toInt(),
            choiceEdge = 0xff45485d.toInt(), field = 0xff53566d.toInt(), ring = 0xff666a80.toInt(),
            picked = 0xff263d43.toInt(), coverBlank = 0xff20212c.toInt(), coverWash = 0x24ffffff,
            track = 0x36ffffff, ripple = 0x24ffffff, hero = 0xff183b3d.toInt(),
            stats = listOf(0xff202e36.toInt(), 0xff302639.toInt()),
            tiles = listOf(0xff292447.toInt(), 0xff352329.toInt(), 0xff302a20.toInt(), 0xff25313b.toInt()),
            titleFont = null, uiFont = null,
        )

        val ink = AppTheme(
            id = INK, name = "Ink", summary = "Dark and quiet, with one brass accent.", dark = true,
            ground = 0xff121318.toInt(), text = 0xffece8e1.toInt(), sub = 0xffa3a09a.toInt(),
            quiet = 0xffcfcac2.toInt(), faint = 0xff8e8b85.toInt(), hairline = 0xff24262f.toInt(),
            accent = 0xffe8b464.toInt(), onAccent = 0xff121318.toInt(),
            link = 0xffe8b464.toInt(), onLink = 0xff121318.toInt(), danger = 0xffe59a7e.toInt(),
            bar = 0xff1b1d24.toInt(), card = 0xff1b1d24.toInt(), cardEdge = null,
            control = 0xff24262f.toInt(), tile = 0xff24262f.toInt(), edge = 0xff2a2d36.toInt(),
            choiceEdge = 0xff3a3d48.toInt(), field = 0xff6e717b.toInt(), ring = 0xff6e717b.toInt(),
            picked = 0xff2b2a26.toInt(), coverBlank = 0xff1b1d24.toInt(), coverWash = 0x14ffffff,
            track = 0xff2e313b.toInt(), ripple = 0x24ffffff, hero = 0xff1b1d24.toInt(),
            stats = List(2) { 0xff1b1d24.toInt() }, tiles = List(4) { 0xff1b1d24.toInt() },
            titleFont = "ui-fonts/Literata.ttf", uiFont = INTER,
        )

        val paper = AppTheme(
            id = PAPER, name = "Paper", summary = "White and editorial, with deep green.", dark = false,
            ground = 0xffffffff.toInt(), text = 0xff1a1a18.toInt(), sub = 0xff5f5f5a.toInt(),
            quiet = 0xff3d3d39.toInt(), faint = 0xff5f5f5a.toInt(), hairline = 0xffe4e4df.toInt(),
            accent = 0xff356451.toInt(), onAccent = 0xffffffff.toInt(),
            link = 0xff356451.toInt(), onLink = 0xffffffff.toInt(), danger = 0xffa8372b.toInt(),
            bar = 0xfff4f4f1.toInt(), card = 0xffffffff.toInt(), cardEdge = 0xffe4e4df.toInt(),
            control = 0xfff4f4f1.toInt(), tile = 0xfff4f4f1.toInt(), edge = 0xffe4e4df.toInt(),
            choiceEdge = 0xffdadad4.toInt(), field = 0xff8f8f89.toInt(), ring = 0xff8f8f89.toInt(),
            picked = 0xffeaf1ec.toInt(), coverBlank = 0xfff0f0ec.toInt(), coverWash = 0x14000000,
            track = 0xffe4e4df.toInt(), ripple = 0x1f000000, hero = 0xfff4f4f1.toInt(),
            stats = List(2) { 0xfff4f4f1.toInt() }, tiles = List(4) { 0xfff4f4f1.toInt() },
            titleFont = "ui-fonts/Newsreader.ttf", uiFont = INTER, titleItalicFont = "ui-fonts/Newsreader-Italic.ttf",
        )

        val all = listOf(classic, ink, paper)
        fun byId(id: String?): AppTheme = all.firstOrNull { it.id == id } ?: classic
        fun of(context: Context): AppTheme = byId(AppSettings(context).theme)
    }
}

/**
 * How the reader page is dressed: [param] is its `chrome=` value, [bar] the system bars'
 * colour behind its toolbars, and [lightBars] asks for dark status and navigation icons.
 */
data class ReaderChrome(val param: String, val bar: Int, val lightBars: Boolean)

/** The bundled variable fonts, one Typeface per file and weight. */
object UiFonts {
    private val cache = HashMap<String, Typeface>()

    @Synchronized
    fun get(context: Context, path: String, weight: Int): Typeface = cache.getOrPut("$path@$weight") {
        val assets = context.applicationContext.assets
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O)
                Typeface.Builder(assets, path).setFontVariationSettings("'wght' $weight").build() ?: Typeface.DEFAULT
            // Older phones get the file's default instance; 600 and up becomes bold.
            else Typeface.create(Typeface.createFromAsset(assets, path), if (weight >= 600) Typeface.BOLD else Typeface.NORMAL)
        } catch (_: Exception) { Typeface.DEFAULT }
    }
}
