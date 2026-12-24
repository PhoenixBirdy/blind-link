# Changelog

## 1.0.1

- Styles no longer use `!important`. Themes and CSS snippets can change blind links and embeds more easily.
- Styles no longer use `:has()`, which can slow Obsidian down.
- The deprecated `execCommand` is no longer used. In properties, use Backspace instead of Ctrl+Z to remove a `#`, `^` or `|` that you have just typed in a blind link.
- The plugin works and looks the same as before. Only a theme that forces its own style now has priority, for example the heading margins of the Things theme inside embeds.

## 1.0.0

First release.

- Links `((Note))` and embeds `!((Note))` that stay hidden from Graph view.
- Suggestions for notes, headings, blocks and aliases.
- Source mode, Live Preview, Reading view and properties.
- Blind links are updated when you rename or move a file, or change a heading.
- Blind backlinks panel.
- Settings for the link color, the underline and the side line of embeds.
- English and Russian interface.
