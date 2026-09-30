# Reading interface specification

Owner: Astra (design and integration). Implementation: Sol/Luna on bounded areas.

## Intent
The page is the product. Reading should feel quiet, deliberate and finished. Replace the brown/gold ornamental controls with a coherent neutral interface. Preserve publisher typography and layout; the controls use system sans-serif. No new book typography or blanket heading alignment overrides.

## Visual system
Day: page #fff, surface #fff, secondary surface #f3f4f2, ink #202522, secondary ink #67706a, divider #e3e6e2. Accent #356451, selected tint #e8f0eb. Sepia: page #f5ead6, surface #fbf5e9, ink #382e22. Night: page #171a18, surface #222723, secondary surface #2d342e, ink #e7ebe6, secondary ink #a9b3aa, accent #a1cbb1. Theme applies to every reader control and reading canvas; no media inversion. 14px control text, 18px sheet titles, 12px secondary labels; 44px minimum interactive targets. Restrained 1px borders, 12px control corners, 20px sheet top corners, subtle shadows. No decorative gradients, emoji icons or gold/brown chrome.

## Reading chrome
Full-bleed page when hidden. Top toolbar 56px: library back, truncated left-aligned book title, search, Aa. Bottom bar: chapter title and page fraction on one line, a thin progress scrubber with adequate touch area, then three equally spaced labeled buttons Contents / Bookmark / Notes. Avoid an overflowing icon row. More menu retained only if necessary for old engine compatibility, visually hidden if all actions are directly accessible. Bars use current theme surfaces and subtle borders, not solid black in day mode. Hide/show opacity/translate transition 160–200ms and reduced-motion support.

## Appearance sheet
Phone bottom sheet, maximum 58vh (scroll internally only on very small screens), centered max-width 480px on wide screens. Outside scrim and explicit close button. Title Appearance. Two tabs Text / Page; no giant all-options form.
Text: font select (Original by default), text size compact minus/value/plus, line spacing three choices Tight 1.3 / Normal 1.5 / Airy 1.8. Alignment Original / Left / Justified in compact select. Page: three labeled theme swatches Day / Paper / Night, flow Auto / Pages / Scroll, margins Narrow .6 / Normal 1 / Wide 1.5, brightness the only settings slider. Remove reading-speed row. Existing exact line/margin values must remain selected sensibly if between presets; don't reset on opening.
All controls apply immediately, preserve text position, show selected/pressed state, persist across reopen. Switching themes MUST visibly recolor both canvas and controls, including newly loaded and prefetched chapters.

## Contents, notes, bookmarks, search
Shared themed surfaces and typography. Contents panel has heading, explicit close, labeled Contents / Highlights / Bookmarks tabs. Current chapter uses accent/tinted row, long titles wrap. Search has explicit close, clear input focus, result count/status, comfortable result rows. Notes editor has title, Cancel / Save text buttons. Empty states in plain text, not blank panels. Footnote cards use themed surface and clear close, max 65vh. No raw white buttons or browser default blue text.

## Highlight flow
Selection toolbar starts with Highlight action using the last chosen color, followed by a Color action, Note and Delete (Delete shown only for existing highlight). Color action reveals four labeled/accessible swatches. Choosing a color applies it and remembers it globally for subsequent highlights and notes, including after app restart. Merely selecting text must not permanently highlight it (copying text must remain possible). Existing highlight keeps its own color until explicitly changed. Selection bar fits 320px, no overflow; dismiss palette with overlay. Color preference default yellow, persisted under a global reader key.

## Acceptance
Capture phone-sized day/text sheet, page sheet, night sheet, contents, search, highlight toolbar/palette. At 360×740 controls fit without horizontal overflow; main sheet occupies <=58vh. All four themes/views use consistent tokens (three themes). Keyboard, Back, scrim and explicit close work. Preserve existing renderer/gesture/widget tests. Cover repair must handle existing imported books without deletion/reimport and must not overwrite EPUB assets. New sample's Prologue must be checked against authored CSS and Lithium's renderer, not arbitrarily centered.
